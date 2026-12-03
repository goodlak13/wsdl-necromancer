/**
 * GET/POST /api/mcp?wsdl=<encodedUrl>
 *
 * Streamable HTTP MCP endpoint. Each request is stateless — a fresh MCP
 * server and transport are created per request.
 *
 * Requirements: 3.4
 *
 * Uses WebStandardStreamableHTTPServerTransport which works with Next.js App
 * Router Web Standard Request/Response objects directly.
 */

import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getOrParse } from "@/core/cache";
import { createServer } from "@/runtime/mcp-server";
import { FetchSafeError } from "@/runtime/fetch-safe";
import { WsdlParseError } from "@/core/wsdl/parse";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function errorJson(
  status: number,
  code: string,
  message: string,
  detail?: string,
): NextResponse {
  const body: { error: { code: string; message: string; detail?: string } } = {
    error: { code, message },
  };
  if (detail !== undefined) body.error.detail = detail;
  return NextResponse.json(body, { status });
}

async function handleMcpRequest(req: Request): Promise<Response> {
  const { searchParams } = new URL(req.url);
  const wsdlUrl = searchParams.get("wsdl");

  if (!wsdlUrl || wsdlUrl.trim() === "") {
    return errorJson(
      400,
      "BAD_REQUEST",
      "Missing required query parameter: 'wsdl'. Example: /api/mcp?wsdl=https://example.com/service.wsdl",
    );
  }

  // Resolve/parse the WSDL (cached)
  let ir;
  try {
    ir = await getOrParse(wsdlUrl.trim());
  } catch (err) {
    if (err instanceof FetchSafeError) {
      switch (err.code) {
        case "URL_NOT_ALLOWED":
          return errorJson(400, "URL_NOT_ALLOWED", err.message);
        case "TIMEOUT":
          return errorJson(408, "FETCH_TIMEOUT", err.message);
        case "SIZE_EXCEEDED":
          return errorJson(400, "URL_NOT_ALLOWED", err.message);
        case "FETCH_ERROR":
          return errorJson(502, "FETCH_ERROR", err.message);
      }
    }
    if (err instanceof WsdlParseError) {
      return errorJson(422, "WSDL_PARSE_ERROR", err.message, err.code);
    }
    const msg = err instanceof Error ? err.message : String(err);
    return errorJson(502, "FETCH_ERROR", msg);
  }

  // Create a stateless MCP server + transport per request
  const server = createServer(ir);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
  });

  await server.connect(transport);

  // handleRequest returns a Web Standard Response
  return transport.handleRequest(req);
}

// ---------------------------------------------------------------------------
// Route exports (Next.js App Router)
// ---------------------------------------------------------------------------

export async function GET(req: Request): Promise<Response> {
  return handleMcpRequest(req);
}

export async function POST(req: Request): Promise<Response> {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request): Promise<Response> {
  return handleMcpRequest(req);
}
