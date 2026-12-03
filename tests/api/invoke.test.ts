/**
 * Tests for POST /api/invoke route handler.
 *
 * Requirements: 3.4, 6.2
 *
 * Mocks the WSDL cache and soap client so no real network calls are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "@/app/api/invoke/route";
import type { ServiceIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@/core/cache", () => ({
  getOrParse: vi.fn(),
}));

vi.mock("@/runtime/soap-client", () => ({
  invoke: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const SAMPLE_IR: ServiceIR = {
  name: "Calculator",
  endpoint: "http://www.dneonline.com/calculator.asmx",
  soapVersion: "1.1",
  targetNamespace: "http://tempuri.org/",
  operations: [
    {
      name: "Add",
      soapAction: "http://tempuri.org/Add",
      style: "document-wrapped",
      input: {
        name: "Add",
        namespace: "http://tempuri.org/",
        schema: {
          kind: "object",
          properties: [
            { name: "intA", schema: { kind: "primitive", type: "integer" }, required: true },
            { name: "intB", schema: { kind: "primitive", type: "integer" }, required: true },
          ],
        },
      },
      output: {
        name: "AddResponse",
        namespace: "http://tempuri.org/",
        schema: {
          kind: "object",
          properties: [
            { name: "AddResult", schema: { kind: "primitive", type: "integer" }, required: true },
          ],
        },
      },
    },
  ],
  source: { sha256: "deadbeef", generatorVersion: "1.0.0" },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/invoke", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/invoke", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // --- success ---

  it("returns result and latencyMs on success via wsdlUrl", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { invoke } = await import("@/runtime/soap-client");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);
    vi.mocked(invoke).mockResolvedValue({ AddResult: 5 });

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        operationName: "Add",
        args: { intA: 2, intB: 3 },
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json() as { result: { AddResult: number }; latencyMs: number };
    expect(json.result).toEqual({ AddResult: 5 });
    expect(typeof json.latencyMs).toBe("number");
    expect(json.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("parses inline wsdlText without calling getOrParse", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { invoke } = await import("@/runtime/soap-client");
    vi.mocked(invoke).mockResolvedValue({ AddResult: 10 });

    const fs = await import("fs");
    const path = await import("path");
    const wsdlText = fs.readFileSync(
      path.join(process.cwd(), "fixtures/wsdl/Calculator.wsdl"),
      "utf-8",
    );

    const res = await POST(
      makeRequest({
        wsdlText,
        operationName: "Add",
        args: { intA: 5, intB: 5 },
      }),
    );

    expect(res.status).toBe(200);
    expect(vi.mocked(getOrParse)).not.toHaveBeenCalled();
  });

  it("includes SOAP fault in result at status 200", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { invoke } = await import("@/runtime/soap-client");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);
    vi.mocked(invoke).mockResolvedValue({
      error: {
        code: "SOAP_FAULT",
        faultCode: "soap:Server",
        faultString: "Internal error",
      },
    });

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        operationName: "Add",
        args: { intA: 1, intB: 2 },
      }),
    );

    // Faults are payload-level, not HTTP errors
    expect(res.status).toBe(200);
    const json = await res.json() as { result: { error: { code: string } } };
    expect(json.result.error.code).toBe("SOAP_FAULT");
  });

  // --- validation errors ---

  it("returns 400 when operationName is missing", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        args: { intA: 1, intB: 2 },
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  it("returns 400 when args is not an object", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        operationName: "Add",
        args: "not an object",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 OPERATION_NOT_FOUND when operation does not exist in IR", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        operationName: "NonExistentOp",
        args: {},
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("OPERATION_NOT_FOUND");
  });

  it("returns 400 when neither wsdlUrl nor wsdlText is provided", async () => {
    const res = await POST(
      makeRequest({ operationName: "Add", args: { intA: 1, intB: 2 } }),
    );
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  // --- fetch errors propagated from getOrParse ---

  it("returns 400 URL_NOT_ALLOWED for SSRF-blocked URLs", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { FetchSafeError } = await import("@/runtime/fetch-safe");
    vi.mocked(getOrParse).mockRejectedValue(
      new FetchSafeError("URL_NOT_ALLOWED", "Private address"),
    );

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://192.168.1.1/service.wsdl",
        operationName: "Add",
        args: {},
      }),
    );
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("URL_NOT_ALLOWED");
  });

  it("returns 422 WSDL_PARSE_ERROR for invalid WSDL text", async () => {
    const res = await POST(
      makeRequest({
        wsdlText: "<garbage>not wsdl</garbage>",
        operationName: "Add",
        args: {},
      }),
    );
    expect(res.status).toBe(422);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("WSDL_PARSE_ERROR");
  });

  it("returns 502 when invoke throws", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { invoke } = await import("@/runtime/soap-client");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);
    vi.mocked(invoke).mockRejectedValue(new Error("Connection refused"));

    const res = await POST(
      makeRequest({
        wsdlUrl: "https://example.com/service.wsdl",
        operationName: "Add",
        args: { intA: 1, intB: 2 },
      }),
    );
    expect(res.status).toBe(502);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("FETCH_ERROR");
  });

  it("returns 400 for non-JSON body", async () => {
    const req = new Request("http://localhost/api/invoke", {
      method: "POST",
      body: "not json",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
