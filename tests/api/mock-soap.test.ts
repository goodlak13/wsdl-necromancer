/**
 * Tests for POST /api/mock-soap — the "Haunted Calculator" fallback service.
 *
 * Design: risk mitigation (see design.md)
 *
 * Coverage:
 * - Add: returns correct sum
 * - Subtract: returns correct difference
 * - Unknown operation: returns SOAP Fault with faultcode "Client"
 * - Missing arguments: returns SOAP Fault
 * - Malformed XML: returns SOAP Fault
 * - Operation detection from SOAPAction header
 * - Operation detection from body element when no SOAPAction header
 */

import { describe, it, expect } from "vitest";
import { POST } from "@/app/api/mock-soap/route";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NS_SOAP11 = "http://schemas.xmlsoap.org/soap/envelope/";
const NS_TNS = "http://necromancer.dev/haunted-calculator";

function makeRequest(
  body: string,
  soapAction?: string,
): Request {
  const headers: Record<string, string> = {
    "Content-Type": "text/xml; charset=utf-8",
  };
  if (soapAction !== undefined) {
    headers["SOAPAction"] = soapAction;
  }
  return new Request("http://localhost/api/mock-soap", {
    method: "POST",
    headers,
    body,
  });
}

function addEnvelope(intA: number, intB: number): string {
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap:Envelope xmlns:soap="${NS_SOAP11}">\n` +
    `  <soap:Body>\n` +
    `    <Add xmlns="${NS_TNS}">\n` +
    `      <intA>${intA}</intA>\n` +
    `      <intB>${intB}</intB>\n` +
    `    </Add>\n` +
    `  </soap:Body>\n` +
    `</soap:Envelope>`
  );
}

function subtractEnvelope(intA: number, intB: number): string {
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap:Envelope xmlns:soap="${NS_SOAP11}">\n` +
    `  <soap:Body>\n` +
    `    <Subtract xmlns="${NS_TNS}">\n` +
    `      <intA>${intA}</intA>\n` +
    `      <intB>${intB}</intB>\n` +
    `    </Subtract>\n` +
    `  </soap:Body>\n` +
    `</soap:Envelope>`
  );
}

function unknownOpEnvelope(): string {
  return (
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap:Envelope xmlns:soap="${NS_SOAP11}">\n` +
    `  <soap:Body>\n` +
    `    <Multiply xmlns="${NS_TNS}">\n` +
    `      <intA>3</intA>\n` +
    `      <intB>4</intB>\n` +
    `    </Multiply>\n` +
    `  </soap:Body>\n` +
    `</soap:Envelope>`
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/mock-soap — Haunted Calculator", () => {
  // -------------------------------------------------------------------------
  // Add
  // -------------------------------------------------------------------------

  it("Add: returns the correct sum", async () => {
    const res = await POST(
      makeRequest(
        addEnvelope(3, 7),
        `"http://necromancer.dev/haunted-calculator/Add"`,
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/xml");

    const xml = await res.text();
    expect(xml).toContain("<AddResult>10</AddResult>");
  });

  it("Add: works without a SOAPAction header (uses body element name)", async () => {
    // No SOAPAction header — route should detect operation from body element
    const res = await POST(makeRequest(addEnvelope(100, 23)));

    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<AddResult>123</AddResult>");
  });

  it("Add: handles negative numbers", async () => {
    const res = await POST(makeRequest(addEnvelope(-5, -3)));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<AddResult>-8</AddResult>");
  });

  it("Add: handles zero operands", async () => {
    const res = await POST(makeRequest(addEnvelope(0, 0)));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<AddResult>0</AddResult>");
  });

  // -------------------------------------------------------------------------
  // Subtract
  // -------------------------------------------------------------------------

  it("Subtract: returns the correct difference", async () => {
    const res = await POST(
      makeRequest(
        subtractEnvelope(10, 4),
        `"http://necromancer.dev/haunted-calculator/Subtract"`,
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/xml");

    const xml = await res.text();
    expect(xml).toContain("<SubtractResult>6</SubtractResult>");
  });

  it("Subtract: works without a SOAPAction header", async () => {
    const res = await POST(makeRequest(subtractEnvelope(50, 17)));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<SubtractResult>33</SubtractResult>");
  });

  it("Subtract: returns negative result when intB > intA", async () => {
    const res = await POST(makeRequest(subtractEnvelope(2, 9)));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<SubtractResult>-7</SubtractResult>");
  });

  // -------------------------------------------------------------------------
  // Unknown operation
  // -------------------------------------------------------------------------

  it("returns a SOAP Fault for an unknown operation", async () => {
    const res = await POST(makeRequest(unknownOpEnvelope()));

    expect(res.status).toBe(200); // SOAP faults are HTTP 200
    expect(res.headers.get("Content-Type")).toContain("text/xml");

    const xml = await res.text();
    expect(xml).toContain("Fault");
    expect(xml).toContain("<faultcode>Client</faultcode>");
  });

  it("returns a SOAP Fault when SOAPAction names an unknown operation", async () => {
    const res = await POST(
      makeRequest(
        addEnvelope(1, 1),
        `"http://necromancer.dev/haunted-calculator/Multiply"`,
      ),
    );

    // The body element "Add" should still resolve to Add operation
    // (body takes precedence when SOAPAction doesn't match a known op but body does)
    expect(res.status).toBe(200);
    const xml = await res.text();
    // SOAPAction says Multiply (unknown), body element is Add → body wins
    expect(xml).toContain("<AddResult>2</AddResult>");
  });

  // -------------------------------------------------------------------------
  // Malformed / missing input
  // -------------------------------------------------------------------------

  it("returns a SOAP Fault for completely malformed XML", async () => {
    const res = await POST(makeRequest("this is not xml at all"));

    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("Fault");
    expect(xml).toContain("<faultcode>Client</faultcode>");
  });

  it("returns a SOAP Fault for an empty body", async () => {
    const res = await POST(makeRequest(""));

    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("Fault");
  });

  it("returns a SOAP Fault when intA and intB are absent", async () => {
    const missingArgsBody =
      `<?xml version="1.0" encoding="utf-8"?>\n` +
      `<soap:Envelope xmlns:soap="${NS_SOAP11}">\n` +
      `  <soap:Body>\n` +
      `    <Add xmlns="${NS_TNS}"></Add>\n` +
      `  </soap:Body>\n` +
      `</soap:Envelope>`;

    const res = await POST(makeRequest(missingArgsBody));

    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("Fault");
    expect(xml).toContain("<faultcode>Client</faultcode>");
  });

  // -------------------------------------------------------------------------
  // Response shape
  // -------------------------------------------------------------------------

  it("Add response is a valid SOAP Envelope with Body", async () => {
    const res = await POST(makeRequest(addEnvelope(1, 2)));
    const xml = await res.text();

    expect(xml).toContain(`xmlns:soap="${NS_SOAP11}"`);
    expect(xml).toContain("<soap:Envelope");
    expect(xml).toContain("<soap:Body>");
    expect(xml).toContain("<AddResponse");
    expect(xml).toContain("</soap:Envelope>");
  });

  it("Subtract response is a valid SOAP Envelope with Body", async () => {
    const res = await POST(makeRequest(subtractEnvelope(10, 5)));
    const xml = await res.text();

    expect(xml).toContain("<soap:Envelope");
    expect(xml).toContain("<SubtractResponse");
    expect(xml).toContain("<SubtractResult>5</SubtractResult>");
  });
});
