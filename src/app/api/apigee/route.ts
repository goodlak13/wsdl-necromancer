/**
 * POST /api/apigee
 *
 * Lazy Apigee bundle generator. Called by the UI when the Apigee tab is first
 * opened or when the user clicks "Download".
 *
 * Requirements: 5.1–5.4
 *
 * Request body (JSON):
 *   { wsdlUrl?: string; wsdlText?: string; sample?: string }
 *
 * Success response:
 *   application/zip with Content-Disposition: attachment; filename="<service>-apigee.zip"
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
import { toApigeeBundle, packToZip } from "@/generators/apigee/index";
import { toKebabCase } from "@/core/naming";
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

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request): Promise<Response> {
  let requestBody: unknown;
  try {
    requestBody = await req.json();
  } catch {
    return errorResponse(400, "BAD_REQUEST", "Request body must be valid JSON.");
  }

  if (!requestBody || typeof requestBody !== "object") {
    return errorResponse(400, "BAD_REQUEST", "Request body must be an object.");
  }

  const { wsdlText, wsdlUrl, sample } = requestBody as {
    wsdlText?: unknown;
    wsdlUrl?: unknown;
    sample?: unknown;
  };

  let ir: ServiceIR;

  // --- Branch: raw WSDL text ---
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
  }

  // --- Branch: WSDL URL ---
  else if (typeof wsdlUrl === "string" && wsdlUrl.trim().length > 0) {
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
  }

  // --- No input provided ---
  else {
    return errorResponse(
      400,
      "BAD_REQUEST",
      "Provide one of: 'wsdlText' (raw text), 'wsdlUrl' (WSDL URL), or 'sample' (built-in fixture name).",
    );
  }

  // -------------------------------------------------------------------------
  // Generate bundle and zip
  // -------------------------------------------------------------------------
  const files = toApigeeBundle(ir);
  const zipBuffer = await packToZip(files);
  const filename = `${toKebabCase(ir.name)}-apigee.zip`;

  // Convert Buffer to ArrayBuffer for Web API compatibility (BodyInit → BufferSource)
  const zipArrayBuffer = zipBuffer.buffer.slice(
    zipBuffer.byteOffset,
    zipBuffer.byteOffset + zipBuffer.byteLength,
  ) as ArrayBuffer;

  return new Response(zipArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(zipBuffer.length),
    },
  });
}
