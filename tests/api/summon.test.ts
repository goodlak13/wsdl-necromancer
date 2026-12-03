/**
 * Tests for POST /api/summon route handler.
 *
 * Requirements: 1.1–1.5, 3.4, 6.2
 *
 * We mock the WSDL parser and cache so no real network calls are made.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "@/app/api/summon/route";
import type { ServiceIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Mock the cache module so we don't hit the network
// ---------------------------------------------------------------------------
vi.mock("@/core/cache", () => ({
  getOrParse: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Minimal valid IR fixture (matches ServiceIR shape)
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
  return new Request("http://localhost/api/summon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/summon", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // --- sample ---

  it("returns ir, openapi, mcpTools, mcpConfig for the 'calculator' sample", async () => {
    const res = await POST(makeRequest({ sample: "calculator" }));
    expect(res.status).toBe(200);

    const json = await res.json() as {
      ir: ServiceIR;
      openapi: { yaml: string; json: string };
      mcpTools: unknown[];
      mcpConfig: { kiro: unknown; claude: unknown };
    };

    expect(json.ir).toBeDefined();
    expect(json.ir.name).toBe("Calculator");
    expect(json.openapi.yaml).toContain("openapi");
    expect(json.openapi.json).toContain("openapi");
    expect(Array.isArray(json.mcpTools)).toBe(true);
    expect(json.mcpTools.length).toBeGreaterThan(0);
    expect(json.mcpConfig.kiro).toBeDefined();
    expect(json.mcpConfig.claude).toBeDefined();
  });

  it("returns 400 for an unknown sample name", async () => {
    const res = await POST(makeRequest({ sample: "unknown-service" }));
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  // --- raw wsdl text ---

  it("parses a raw WSDL text input", async () => {
    // Use the real calculator fixture to test the wsdl= branch
    const fs = await import("fs");
    const path = await import("path");
    const wsdl = fs.readFileSync(
      path.join(process.cwd(), "fixtures/wsdl/Calculator.wsdl"),
      "utf-8",
    );
    const res = await POST(makeRequest({ wsdl }));
    expect(res.status).toBe(200);
    const json = await res.json() as { ir: ServiceIR };
    expect(json.ir.operations.length).toBeGreaterThan(0);
  });

  it("returns 422 WSDL_PARSE_ERROR for invalid WSDL text", async () => {
    const res = await POST(makeRequest({ wsdl: "<not-a-wsdl>garbage</not-a-wsdl>" }));
    expect(res.status).toBe(422);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("WSDL_PARSE_ERROR");
  });

  // --- URL ---

  it("calls getOrParse for a URL input", async () => {
    const { getOrParse } = await import("@/core/cache");
    vi.mocked(getOrParse).mockResolvedValue(SAMPLE_IR);

    const res = await POST(makeRequest({ url: "https://example.com/service.wsdl" }));
    expect(res.status).toBe(200);
    expect(vi.mocked(getOrParse)).toHaveBeenCalledOnce();
    expect(vi.mocked(getOrParse)).toHaveBeenCalledWith("https://example.com/service.wsdl");
  });

  it("returns 400 URL_NOT_ALLOWED when getOrParse throws FetchSafeError URL_NOT_ALLOWED", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { FetchSafeError } = await import("@/runtime/fetch-safe");
    vi.mocked(getOrParse).mockRejectedValue(
      new FetchSafeError("URL_NOT_ALLOWED", "Private address not allowed"),
    );

    const res = await POST(makeRequest({ url: "https://192.168.1.1/service.wsdl" }));
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("URL_NOT_ALLOWED");
  });

  it("returns 408 FETCH_TIMEOUT when getOrParse throws FetchSafeError TIMEOUT", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { FetchSafeError } = await import("@/runtime/fetch-safe");
    vi.mocked(getOrParse).mockRejectedValue(
      new FetchSafeError("TIMEOUT", "Request timed out"),
    );

    const res = await POST(makeRequest({ url: "https://slow.example.com/service.wsdl" }));
    expect(res.status).toBe(408);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("FETCH_TIMEOUT");
  });

  it("returns 502 FETCH_ERROR when getOrParse throws FetchSafeError FETCH_ERROR", async () => {
    const { getOrParse } = await import("@/core/cache");
    const { FetchSafeError } = await import("@/runtime/fetch-safe");
    vi.mocked(getOrParse).mockRejectedValue(
      new FetchSafeError("FETCH_ERROR", "Network failure"),
    );

    const res = await POST(makeRequest({ url: "https://down.example.com/service.wsdl" }));
    expect(res.status).toBe(502);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("FETCH_ERROR");
  });

  // --- no input ---

  it("returns 400 when no input is provided", async () => {
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(400);
    const json = await res.json() as { error: { code: string } };
    expect(json.error.code).toBe("BAD_REQUEST");
  });

  it("returns 400 for non-JSON body", async () => {
    const req = new Request("http://localhost/api/summon", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "not json",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  // --- response shape ---

  it("mcpConfig has mcpServers key in both kiro and claude", async () => {
    const res = await POST(makeRequest({ sample: "calculator" }));
    const json = await res.json() as {
      mcpConfig: { kiro: { mcpServers: Record<string, unknown> }; claude: { mcpServers: Record<string, unknown> } };
    };

    expect(json.mcpConfig.kiro.mcpServers).toBeDefined();
    expect(json.mcpConfig.claude.mcpServers).toBeDefined();

    // Each server entry has command + args
    const servers = Object.values(json.mcpConfig.kiro.mcpServers);
    expect(servers.length).toBeGreaterThan(0);
    const entry = servers[0] as { command: string; args: string[] };
    expect(entry.command).toBe("npx");
    expect(entry.args).toContain("wsdl-necromancer");
  });

  it("mcpTools have name, description, inputSchema fields", async () => {
    const res = await POST(makeRequest({ sample: "calculator" }));
    const json = await res.json() as {
      mcpTools: Array<{ name: string; description: string; inputSchema: unknown }>;
    };

    for (const tool of json.mcpTools) {
      expect(typeof tool.name).toBe("string");
      expect(typeof tool.description).toBe("string");
      expect(tool.inputSchema).toBeDefined();
    }
  });
});
