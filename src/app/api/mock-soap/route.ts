/**
 * POST /api/mock-soap
 *
 * A minimal mock SOAP 1.1 server that acts as the "Haunted Calculator" fallback
 * service. This mitigates the risk of public demo SOAP services going down
 * during judging.
 *
 * Supported operations (document/literal wrapped, SOAP 1.1):
 *   - Add(intA, intB)      → AddResult = intA + intB
 *   - Subtract(intA, intB) → SubtractResult = intA - intB
 *
 * Unknown operations return a SOAP Fault with faultcode "Client".
 *
 * Design: risk mitigation (see design.md)
 */

import { XMLParser } from "fast-xml-parser";
import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NS_SOAP11 = "http://schemas.xmlsoap.org/soap/envelope/";
const NS_TNS = "http://necromancer.dev/haunted-calculator";
const CONTENT_TYPE = "text/xml; charset=utf-8";

// ---------------------------------------------------------------------------
// XML parser (shared, stateless)
// ---------------------------------------------------------------------------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
});

// ---------------------------------------------------------------------------
// Response builders
// ---------------------------------------------------------------------------

function soapResponse(bodyXml: string): NextResponse {
  const xml =
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap:Envelope xmlns:soap="${NS_SOAP11}">\n` +
    `  <soap:Body>\n` +
    `    ${bodyXml}\n` +
    `  </soap:Body>\n` +
    `</soap:Envelope>`;

  return new NextResponse(xml, {
    status: 200,
    headers: { "Content-Type": CONTENT_TYPE },
  });
}

function soapFault(faultCode: string, faultString: string): NextResponse {
  const bodyXml =
    `<soap:Fault>\n` +
    `      <faultcode>${escapeXml(faultCode)}</faultcode>\n` +
    `      <faultstring>${escapeXml(faultString)}</faultstring>\n` +
    `    </soap:Fault>`;

  return soapResponse(bodyXml);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---------------------------------------------------------------------------
// Operation detection
// ---------------------------------------------------------------------------

/**
 * Determine which operation is being called.
 * We check the SOAPAction header first (stripped of surrounding quotes),
 * then fall back to the first element name inside the SOAP Body.
 */
function detectOperation(
  soapAction: string | null,
  bodyNode: Record<string, unknown>,
): string | null {
  // Try SOAPAction header (may be quoted: "http://...namespace/Add")
  if (soapAction) {
    const stripped = soapAction.replace(/^"|"$/g, "");
    if (stripped.endsWith("/Add")) return "Add";
    if (stripped.endsWith("/Subtract")) return "Subtract";
  }

  // Fall back to the first child element name in the Body
  for (const key of Object.keys(bodyNode)) {
    if (key.startsWith("@")) continue;
    const local = key.includes(":") ? key.split(":").pop()! : key;
    if (local === "Add" || local === "Subtract") return local;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Argument extraction
// ---------------------------------------------------------------------------

/**
 * Extract intA and intB from the parsed Body node.
 * Handles both namespaced and plain element names.
 */
function extractArgs(
  bodyNode: Record<string, unknown>,
  operationName: string,
): { intA: number; intB: number } | null {
  // Find the wrapper element (may be "Add", "tns:Add", etc.)
  let wrapper: Record<string, unknown> | null = null;

  for (const key of Object.keys(bodyNode)) {
    if (key.startsWith("@")) continue;
    const local = key.includes(":") ? key.split(":").pop()! : key;
    if (local === operationName) {
      wrapper = bodyNode[key] as Record<string, unknown>;
      break;
    }
  }

  if (!wrapper || typeof wrapper !== "object") return null;

  const rawA = wrapper["intA"];
  const rawB = wrapper["intB"];

  if (rawA === undefined || rawA === null) return null;
  if (rawB === undefined || rawB === null) return null;

  const intA = parseInt(String(rawA), 10);
  const intB = parseInt(String(rawB), 10);

  if (isNaN(intA) || isNaN(intB)) return null;

  return { intA, intB };
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request): Promise<NextResponse> {
  const soapAction = req.headers.get("SOAPAction") ?? req.headers.get("soapaction");

  let body: string;
  try {
    body = await req.text();
  } catch {
    return soapFault("Client", "Could not read request body");
  }

  if (!body.trim()) {
    return soapFault("Client", "Empty request body");
  }

  // Parse the incoming SOAP envelope
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(body) as Record<string, unknown>;
  } catch {
    return soapFault("Client", "Request is not well-formed XML");
  }

  // Locate the Body (removeNSPrefix strips envelope namespace prefixes)
  const envelope = (doc["Envelope"] ?? doc["soap:Envelope"]) as
    | Record<string, unknown>
    | undefined;

  if (!envelope) {
    return soapFault("Client", "Request is not a SOAP Envelope");
  }

  const bodyNode = (envelope["Body"] ?? envelope["soap:Body"]) as
    | Record<string, unknown>
    | undefined;

  if (!bodyNode || typeof bodyNode !== "object") {
    return soapFault("Client", "SOAP Envelope contains no Body element");
  }

  // Detect operation
  const operation = detectOperation(soapAction, bodyNode);

  if (!operation) {
    return soapFault(
      "Client",
      "Unknown operation. Supported: Add, Subtract",
    );
  }

  // Extract arguments
  const args = extractArgs(bodyNode, operation);

  if (!args) {
    return soapFault(
      "Client",
      `Missing or invalid arguments for ${operation}. Expected: intA (integer), intB (integer)`,
    );
  }

  const { intA, intB } = args;

  // Execute
  if (operation === "Add") {
    const result = intA + intB;
    return soapResponse(
      `<AddResponse xmlns="${NS_TNS}">\n` +
      `      <AddResult>${result}</AddResult>\n` +
      `    </AddResponse>`,
    );
  }

  if (operation === "Subtract") {
    const result = intA - intB;
    return soapResponse(
      `<SubtractResponse xmlns="${NS_TNS}">\n` +
      `      <SubtractResult>${result}</SubtractResult>\n` +
      `    </SubtractResponse>`,
    );
  }

  // Should never be reached
  return soapFault("Client", `Unhandled operation: ${operation}`);
}
