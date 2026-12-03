/**
 * Tests for GET/POST /api/mcp route handler.
 *
 * Requirements: 3.4
 *
 * Tests:
 * - Missing wsdl param → 400
 * - Both GET and POST handlers are exported
 * - getOrParse is called with the wsdl URL
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET, POST } from "@/app/api/mcp/route";
import type { ServiceIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@/core/cache", () => ({
  getOrParse: vi.fn(),
}));

// We mock createServer + the transport so no actual MCP protocol runs
vi.mock("@/runtime/mcp-server", () => ({
  createServer: vi.fn().mockReturnValue({
    connect: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js", () => {
  const handleRequest = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ jsonrpc: "2.0", result: {}, id: 1 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const MockTransport = vi.fn().mockImplementation(function (this: { handleRequest: ReturnType<typeof vi.fn> }) {
    this.handleRequest = handleRequest;
  });
  return {
    WebStandardStreamableHTTPServerTransport: MockTransport,
  };
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const MINIMAL_IR: ServiceIR = {
  name: "Calculator",
  endpoint: "http://www.dneonline.com/calculator.asmx",
  soapVersion: "1.1",
  targetNamespace: "http://tempuri.org/",
  operations: [],
  source: { sha256: "deadbeef", generatorVersion: "1.0.0" },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GET /api/mcp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 400 when ?wsdl param is missing", async () => {
    const req = new Request("http://localhost/api/mcp");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  it("returns 400 when ?wsdl param is an empty string", async () => {
    const req = new Request("http://localhost/api/mcp?wsdl=");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  it("calls getOrParse with the decoded wsdl URL", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(MINIMAL_IR);

    const wsdlUrl = "https://example.com/service.wsdl";
    const req = new Request(`http://localhost/api/mcp?wsdl=${encodeURIComponent(wsdlUrl)}`);
    await GET(req);

    expect(vi.mocked(getOrParse)).toHaveBeenCalledOnce();
    expect(vi.mocked(getOrParse)).toHaveBeenCalledWith(wsdlUrl);
  });

  it("returns 400 URL_NOT_ALLOWED for SSRF-blocked URL", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { FetchSafeError } = await import("@/runtime/fetch-safe");
    vi.mocked(getOrParse).mockRejectedValue(
      new FetchSafeError("URL_NOT_ALLOWED", "Private address not allowed"),
    );

    const req = new Request("http://localhost/api/mcp?wsdl=https://192.168.1.1/service.wsdl");
    const res = await GET(req);

    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("URL_NOT_ALLOWED");
  });

  it("returns 422 for a WSDL parse error", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { WsdlParseError } = await import("@/core/wsdl/parse");
    vi.mocked(getOrParse).mockRejectedValue(
      new WsdlParseError("NO_SERVICE", "No wsdl:service element found"),
    );

    const req = new Request("http://localhost/api/mcp?wsdl=https://example.com/broken.wsdl");
    const res = await GET(req);

    expect(res.status).toBe(422);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("WSDL_PARSE_ERROR");
  });
});

describe("POST /api/mcp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when ?wsdl param is missing on POST", async () => {
    const req = new Request("http://localhost/api/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
      headers: { "Content-Type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("delegates to WebStandardStreamableHTTPServerTransport.handleRequest", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(MINIMAL_IR);

    const { WebStandardStreamableHTTPServerTransport } = await import(
      "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
    );

    const wsdlUrl = "https://example.com/service.wsdl";
    const req = new Request(`http://localhost/api/mcp?wsdl=${encodeURIComponent(wsdlUrl)}`, {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req);

    // The mock transport returns 200; verify it was actually called
    const transportInstance = vi.mocked(WebStandardStreamableHTTPServerTransport).mock
      .results[0]?.value as { handleRequest: ReturnType<typeof vi.fn> } | undefined;
    expect(transportInstance?.handleRequest).toHaveBeenCalled();
    expect(res.status).toBe(200);
  });
});
