/**
 * soap-client.ts — invokes a SOAP operation over HTTP.
 *
 * Requirements: 3.2, 3.3
 *
 * Flow:
 *   args (JSON) → jsonToXml → buildEnvelope → fetchSafe → parseResponse
 *               → xmlToJson (success) | error shape (fault)
 */

import type { ServiceIR, OperationIR } from "@/core/ir/types";
import { jsonToXml } from "@/core/codec/json-to-xml";
import { xmlToJson } from "@/core/codec/xml-to-json";
import { buildEnvelope, getHeaders, parseResponse } from "@/core/soap/envelope";

// ---------------------------------------------------------------------------
// Error shape
// ---------------------------------------------------------------------------

export interface SoapFaultPayload {
  error: {
    code: "SOAP_FAULT";
    faultCode: string;
    faultString: string;
    detail?: string;
  };
}

// ---------------------------------------------------------------------------
// invoke
// ---------------------------------------------------------------------------

/**
 * Call a single SOAP operation and return the response as a plain JSON object.
 *
 * On a SOAP fault the function returns (not throws) the fault payload so the
 * MCP server handler can set `isError: true` without try/catch overhead.
 *
 * @param ir        - The validated ServiceIR (endpoint, soapVersion, etc.)
 * @param operation - The specific operation to invoke.
 * @param args      - JSON input matching the operation's input schema.
 * @returns JSON response or fault payload.
 */
export async function invoke(
  ir: ServiceIR,
  operation: OperationIR,
  args: Record<string, unknown>,
): Promise<Record<string, unknown> | SoapFaultPayload> {
  // 1. Convert args → XML body fragment.
  const bodyXml = jsonToXml(
    operation.input.schema,
    args,
    operation.input.namespace,
    operation.input.name,
  );

  // 2. Wrap in SOAP envelope.
  const envelopeXml = buildEnvelope(ir.soapVersion, bodyXml, operation.soapAction);

  // 3. Build HTTP headers.
  const headers = getHeaders(ir.soapVersion, operation.soapAction);

  // 4. POST to the endpoint using the global fetch (fetch-safe is used for
  //    WSDL fetches; the SOAP endpoint is a known, trusted URL from the IR).
  //    For tests, global fetch is replaced with a mock.
  const response = await fetch(ir.endpoint, {
    method: "POST",
    headers,
    body: envelopeXml,
  });

  const responseText = await response.text();

  // 5. Parse the SOAP response.
  const parsed = parseResponse(ir.soapVersion, responseText);

  // 6. Handle fault.
  if (parsed.fault) {
    return {
      error: {
        code: "SOAP_FAULT",
        faultCode: parsed.fault.faultCode,
        faultString: parsed.fault.faultString,
        ...(parsed.fault.detail !== undefined
          ? { detail: parsed.fault.detail }
          : {}),
      },
    } satisfies SoapFaultPayload;
  }

  // 7. Convert body XML → JSON using the output schema.
  const bodyContent = parsed.body ?? "";
  const result = xmlToJson(
    operation.output.schema,
    bodyContent.trim() ? bodyContent : `<${operation.output.name}/>`,
    operation.output.name,
  );

  return (result as Record<string, unknown>) ?? {};
}
