/**
 * Tests for src/runtime/soap-client.ts
 *
 * Requirements: 3.2, 3.3
 *
 * We mock the global `fetch` so no real network calls are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { invoke } from "@/runtime/soap-client";
import type { ServiceIR, OperationIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeIR(overrides: Partial<ServiceIR> = {}): ServiceIR {
  return {
    name: "Calculator",
    endpoint: "http://example.com/soap",
    soapVersion: "1.1",
    targetNamespace: "http://example.com/ns",
    operations: [],
    source: { sha256: "abc", generatorVersion: "1.0.0" },
    ...overrides,
  };
}

const addOperation: OperationIR = {
  name: "Add",
  soapAction: "http://example.com/Add",
  style: "document-wrapped",
  input: {
    name: "Add",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object",
      properties: [
        {
          name: "intA",
          schema: { kind: "primitive", type: "integer" },
          required: true,
        },
        {
          name: "intB",
          schema: { kind: "primitive", type: "integer" },
          required: true,
        },
      ],
    },
  },
  output: {
    name: "AddResponse",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object",
      properties: [
        {
          name: "AddResult",
          schema: { kind: "primitive", type: "integer" },
          required: true,
        },
      ],
    },
  },
};

// ---------------------------------------------------------------------------
// Helpers for mocking fetch
// ---------------------------------------------------------------------------

function mockFetch(xml: string, status = 200) {
  return vi.fn().mockResolvedValue({
    status,
    text: () => Promise.resolve(xml),
  });
}

function soap11Response(bodyXml: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    ${bodyXml}
  </soap:Body>
</soap:Envelope>`;
}

function soap11Fault(code: string, message: string): string {
  return soap11Response(
    `<soap:Fault>
      <faultcode>${code}</faultcode>
      <faultstring>${message}</faultstring>
    </soap:Fault>`,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("invoke", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("POSTs to the IR endpoint", async () => {
    const fetchMock = mockFetch(
      soap11Response("<AddResponse><AddResult>5</AddResult></AddResponse>"),
    );
    global.fetch = fetchMock;

    const ir = makeIR();
    await invoke(ir, addOperation, { intA: 2, intB: 3 });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe("http://example.com/soap");
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
  });

  it("sets SOAP 1.1 Content-Type and SOAPAction headers", async () => {
    const fetchMock = mockFetch(
      soap11Response("<AddResponse><AddResult>5</AddResult></AddResponse>"),
    );
    global.fetch = fetchMock;

    await invoke(makeIR(), addOperation, { intA: 2, intB: 3 });

    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("text/xml; charset=utf-8");
    expect(headers["SOAPAction"]).toBe(`"http://example.com/Add"`);
  });

  it("sets SOAP 1.2 Content-Type header", async () => {
    const soap12ResponseXml = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <AddResponse><AddResult>5</AddResult></AddResponse>
  </soap12:Body>
</soap12:Envelope>`;
    const fetchMock = mockFetch(soap12ResponseXml);
    global.fetch = fetchMock;

    const ir = makeIR({ soapVersion: "1.2" });
    await invoke(ir, addOperation, { intA: 2, intB: 3 });

    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toMatch(/application\/soap\+xml/);
  });

  it("returns JSON-decoded response on success", async () => {
    const fetchMock = mockFetch(
      soap11Response("<AddResponse><AddResult>42</AddResult></AddResponse>"),
    );
    global.fetch = fetchMock;

    const result = await invoke(makeIR(), addOperation, { intA: 40, intB: 2 });

    expect(result).toEqual({ AddResult: 42 });
  });

  it("returns SOAP_FAULT error shape on SOAP fault", async () => {
    const fetchMock = mockFetch(soap11Fault("soap:Server", "Internal error"));
    global.fetch = fetchMock;

    const result = await invoke(makeIR(), addOperation, { intA: 1, intB: 2 });

    expect(result).toMatchObject({
      error: {
        code: "SOAP_FAULT",
        faultCode: "soap:Server",
        faultString: "Internal error",
      },
    });
  });

  it("includes fault detail when present", async () => {
    const fetchMock = mockFetch(
      soap11Response(
        `<soap:Fault>
          <faultcode>soap:Client</faultcode>
          <faultstring>Bad input</faultstring>
          <detail>intA must be positive</detail>
        </soap:Fault>`,
      ),
    );
    global.fetch = fetchMock;

    const result = (await invoke(makeIR(), addOperation, { intA: -1, intB: 2 })) as {
      error: { detail: string };
    };

    expect(result.error.detail).toBeDefined();
  });

  it("includes args in the SOAP envelope body", async () => {
    const fetchMock = mockFetch(
      soap11Response("<AddResponse><AddResult>7</AddResult></AddResponse>"),
    );
    global.fetch = fetchMock;

    await invoke(makeIR(), addOperation, { intA: 3, intB: 4 });

    const body = fetchMock.mock.calls[0][1]?.body as string;
    expect(body).toContain("<intA");
    expect(body).toContain("3");
    expect(body).toContain("<intB");
    expect(body).toContain("4");
  });

  it("wraps the body in a SOAP envelope", async () => {
    const fetchMock = mockFetch(
      soap11Response("<AddResponse><AddResult>5</AddResult></AddResponse>"),
    );
    global.fetch = fetchMock;

    await invoke(makeIR(), addOperation, { intA: 2, intB: 3 });

    const body = fetchMock.mock.calls[0][1]?.body as string;
    expect(body).toContain("soap:Envelope");
    expect(body).toContain("soap:Body");
  });

  it("does not throw when the response body is empty XML", async () => {
    // A completely empty response string (not a SOAP envelope at all) triggers
    // a SOAP fault detection from parseResponse — this is correct behaviour,
    // not a code error.  Verify invoke returns without throwing.
    const fetchMock = mockFetch("");
    global.fetch = fetchMock;

    // Should not throw; must return either a fault payload or an empty object
    const result = await invoke(makeIR(), addOperation, { intA: 0, intB: 0 });
    expect(result).toBeDefined();
  });
});
