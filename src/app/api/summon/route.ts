/**
 * POST /api/summon
 *
 * Accepts a WSDL by URL, raw text, or sample name and returns the IR plus
 * all generated artifacts in a single response.
 *
 * Requirements: 1.1–1.5, 3.4, 6.2
 *
 * Request body (JSON):
 *   { wsdl?: string; url?: string; sample?: 'calculator' | 'countryinfo' | 'numberconversion' }
 *
 * Response (JSON):
 *   { ir, openapi: { yaml, json }, mcpTools, mcpConfig: { kiro, claude } }
 *
 * Error responses follow:
 *   { error: { code, message, detail? } }
 */

import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";
import { parseWsdl, WsdlParseError } from "@/core/wsdl/parse";
import { getOrParse } from "@/core/cache";
import { FetchSafeError } from "@/runtime/fetch-safe";
import { toMcpTools } from "@/generators/mcp-tools";
import { toOpenApiYaml, toOpenApiJson } from "@/generators/openapi";
import type { ServiceIR } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Sample name → fixture file mapping
// ---------------------------------------------------------------------------

const SAMPLE_FILES: Record<string, string> = {
  calculator: "Calculator.wsdl",
  countryinfo: "CountryInfoService.wsdl",
  numberconversion: "NumberConversion.wsdl",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function errorResponse(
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

function buildMcpConfig(
  ir: ServiceIR,
  wsdlUrl?: string,
): { kiro: Record<string, unknown>; claude: Record<string, unknown> } {
  // If no URL is known we can't build a useful hosted config; use a placeholder.
  const url = wsdlUrl ?? "<your-wsdl-url>";
  const serverName = ir.name.toLowerCase().replace(/[^a-z0-9-]/g, "-");

  const serverEntry = {
    command: "npx",
    args: ["wsdl-necromancer", "mcp", url],
  };

  const config = {
    mcpServers: {
      [serverName]: serverEntry,
    },
  };

  return { kiro: config, claude: config };
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }

  if (!body || typeof body !== "object") {
    return errorResponse(400, "BAD_REQUEST", "Request body must be an object.");
  }

  const { wsdl, url, sample } = body as {
    wsdl?: unknown;
    url?: unknown;
    sample?: unknown;
  };

  let ir: ServiceIR;
  let resolvedUrl: string | undefined;

  // --- Branch: raw WSDL text ---
  if (typeof wsdl === "string" && wsdl.trim().length > 0) {
    try {
      ir = parseWsdl(wsdl);
    } catch (err) {
      if (err instanceof WsdlParseError) {
        return errorResponse(422, "WSDL_PARSE_ERROR", err.message, err.code);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errorResponse(422, "WSDL_PARSE_ERROR", msg);
    }
  }

  // --- Branch: sample name ---
  else if (typeof sample === "string") {
    const filename = SAMPLE_FILES[sample.toLowerCase()];
    if (!filename) {
      return errorResponse(
        400,
        "BAD_REQUEST",
        `Unknown sample '${sample}'. Valid values: ${Object.keys(SAMPLE_FILES).join(", ")}.`,
      );
    }

    // fixtures/wsdl/ is at project root; __dirname is in .next/ at runtime so
    // we resolve relative to process.cwd() which Next.js always sets to the
    // project root.
    const fixturePath = path.join(process.cwd(), "fixtures", "wsdl", filename);
    let wsdlText: string;
    try {
      wsdlText = fs.readFileSync(fixturePath, "utf-8");
    } catch {
      return errorResponse(
        500,
        "INTERNAL_ERROR",
        `Could not read fixture file: ${filename}`,
      );
    }

    try {
      ir = parseWsdl(wsdlText);
    } catch (err) {
      if (err instanceof WsdlParseError) {
        return errorResponse(422, "WSDL_PARSE_ERROR", err.message, err.code);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errorResponse(422, "WSDL_PARSE_ERROR", msg);
    }
  }

  // --- Branch: WSDL URL ---
  else if (typeof url === "string" && url.trim().length > 0) {
    resolvedUrl = url.trim();
    try {
      ir = await getOrParse(resolvedUrl);
    } catch (err) {
      if (err instanceof FetchSafeError) {
        switch (err.code) {
          case "URL_NOT_ALLOWED":
            return errorResponse(400, "URL_NOT_ALLOWED", err.message);
          case "TIMEOUT":
            return errorResponse(408, "FETCH_TIMEOUT", err.message);
          case "SIZE_EXCEEDED":
            return errorResponse(400, "URL_NOT_ALLOWED", err.message);
          case "FETCH_ERROR":
            return errorResponse(502, "FETCH_ERROR", err.message);
        }
      }
      if (err instanceof WsdlParseError) {
        return errorResponse(422, "WSDL_PARSE_ERROR", err.message, err.code);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errorResponse(502, "FETCH_ERROR", msg);
    }
  }

  // --- No input provided ---
  else {
    return errorResponse(
      400,
      "BAD_REQUEST",
      "Provide one of: 'wsdl' (raw text), 'url' (WSDL URL), or 'sample' (built-in fixture name).",
    );
  }

  // -------------------------------------------------------------------------
  // Build response payload
  // -------------------------------------------------------------------------
  const mcpTools = toMcpTools(ir).map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }));

  const openapi = {
    yaml: toOpenApiYaml(ir),
    json: toOpenApiJson(ir),
  };

  const mcpConfig = buildMcpConfig(ir, resolvedUrl);

  return NextResponse.json({ ir, openapi, mcpTools, mcpConfig });
}
