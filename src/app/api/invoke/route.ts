/**
 * POST /api/invoke
 *
 * Calls a single SOAP operation and returns the result as JSON.
 * Uses the same SOAP runtime as the MCP server.
 *
 * Requirements: 3.4, 6.2
 *
 * Request body (JSON):
 *   {
 *     wsdlUrl?:   string;              // fetch+cache via getOrParse
 *     wsdlText?:  string;              // parse inline, no network
 *     operationName: string;
 *     args: Record<string, unknown>;
 *   }
 *
 * Success response (200):
 *   { result: unknown; latencyMs: number }
 *
 * SOAP fault response (200 — fault is payload-level, not HTTP-level):
 *   { result: { error: { code: "SOAP_FAULT", ... } }; latencyMs: number }
 *
 * Infrastructure error responses (4xx / 5xx):
 *   { error: { code, message, detail? } }
 */

import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";
import { parseWsdl, WsdlParseError } from "@/core/wsdl/parse";
import { getOrParse } from "@/core/cache";
import { FetchSafeError } from "@/runtime/fetch-safe";
import { invoke } from "@/runtime/soap-client";
import type { ServiceIR } from "@/core/ir/types";
import { SAMPLE_FILES } from "@/lib/sample-files";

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

  const {
    wsdlUrl,
    wsdlText,
    sample,
    operationName,
    args,
  } = body as {
    wsdlUrl?: unknown;
    wsdlText?: unknown;
    sample?: unknown;
    operationName?: unknown;
    args?: unknown;
  };

  // Validate operationName
  if (typeof operationName !== "string" || operationName.trim() === "") {
    return errorResponse(400, "BAD_REQUEST", "'operationName' is required and must be a non-empty string.");
  }

  // Validate args
  if (args === undefined || args === null || typeof args !== "object" || Array.isArray(args)) {
    return errorResponse(400, "BAD_REQUEST", "'args' is required and must be a plain object.");
  }

  // -------------------------------------------------------------------------
  // Resolve IR
  // -------------------------------------------------------------------------
  let ir: ServiceIR;

  if (typeof wsdlText === "string" && wsdlText.trim().length > 0) {
    try {
      ir = parseWsdl(wsdlText);
    } catch (err) {
      if (err instanceof WsdlParseError) {
        return errorResponse(422, "WSDL_PARSE_ERROR", err.message, err.code);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errorResponse(422, "WSDL_PARSE_ERROR", msg);
    }
  } else if (typeof sample === "string") {
    const filename = SAMPLE_FILES[sample.toLowerCase()];
    if (!filename) {
      return errorResponse(
        400,
        "BAD_REQUEST",
        `Unknown sample '${sample}'. Valid values: ${Object.keys(SAMPLE_FILES).join(", ")}.`,
      );
    }
    const fixturePath = path.join(process.cwd(), "fixtures", "wsdl", filename);
    let wsdlContent: string;
    try {
      wsdlContent = fs.readFileSync(fixturePath, "utf-8");
    } catch {
      return errorResponse(
        500,
        "INTERNAL_ERROR",
        `Could not read fixture file: ${filename}`,
      );
    }
    try {
      ir = parseWsdl(wsdlContent);
    } catch (err) {
      if (err instanceof WsdlParseError) {
        return errorResponse(422, "WSDL_PARSE_ERROR", err.message, err.code);
      }
      const msg = err instanceof Error ? err.message : String(err);
      return errorResponse(422, "WSDL_PARSE_ERROR", msg);
    }
  } else if (typeof wsdlUrl === "string" && wsdlUrl.trim().length > 0) {
    try {
      ir = await getOrParse(wsdlUrl.trim());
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
  } else {
    return errorResponse(
      400,
      "BAD_REQUEST",
      "Provide one of: 'wsdlText' (raw text), 'wsdlUrl' (WSDL URL), or 'sample' (built-in fixture name).",
    );
  }

  // -------------------------------------------------------------------------
  // Find operation
  // -------------------------------------------------------------------------
  const operation = ir.operations.find((op) => op.name === operationName.trim());
  if (!operation) {
    const available = ir.operations.map((op) => op.name).join(", ");
    return errorResponse(
      400,
      "OPERATION_NOT_FOUND",
      `Operation '${operationName}' not found. Available: ${available || "(none)"}`,
    );
  }

  // -------------------------------------------------------------------------
  // Invoke
  // -------------------------------------------------------------------------
  const startMs = Date.now();
  let result: unknown;
  try {
    result = await invoke(ir, operation, args as Record<string, unknown>);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return errorResponse(502, "FETCH_ERROR", `SOAP call failed: ${msg}`);
  }
  const latencyMs = Date.now() - startMs;

  // SOAP faults are returned as payload (200), not as HTTP errors.
  return NextResponse.json({ result, latencyMs });
}
