#!/usr/bin/env node
/**
 * bin/necromancer.ts — CLI entry point for WSDL Necromancer.
 *
 * Usage:
 *   wsdl-necromancer mcp <wsdlUrl>
 *
 * Fetches a WSDL from <wsdlUrl>, parses it into the IR, and serves
 * the resulting MCP server over stdio.
 *
 * Requirements: 3.5
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fetchSafe } from "../src/runtime/fetch-safe.js";
import { parseWsdl } from "../src/core/wsdl/parse.js";
import { createServer } from "../src/runtime/mcp-server.js";

// ---------------------------------------------------------------------------
// Usage
// ---------------------------------------------------------------------------

const USAGE = `
Usage: wsdl-necromancer mcp <wsdlUrl>

Commands:
  mcp <wsdlUrl>   Fetch and parse <wsdlUrl>, then serve MCP tools over stdio.

Examples:
  wsdl-necromancer mcp http://webservices.oorsprong.org/websamples.countryinfo/CountryInfoService.wso?WSDL
  npx tsx bin/necromancer.ts mcp https://example.com/service.wsdl
`.trim();

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const [command, wsdlUrl] = argv;

  if (!command || command !== "mcp") {
    process.stderr.write(USAGE + "\n");
    process.exit(1);
  }

  if (!wsdlUrl) {
    process.stderr.write("Error: missing <wsdlUrl> argument.\n\n" + USAGE + "\n");
    process.exit(1);
  }

  // --- Fetch the WSDL -----------------------------------------------------
  let wsdlText: string;
  try {
    process.stderr.write(`[wsdl-necromancer] Fetching WSDL from ${wsdlUrl} ...\n`);
    wsdlText = await fetchSafe(wsdlUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: could not fetch WSDL: ${msg}\n`);
    process.exit(1);
  }

  // --- Parse into IR -------------------------------------------------------
  let ir;
  try {
    ir = parseWsdl(wsdlText, { wsdlUrl });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: could not parse WSDL: ${msg}\n`);
    process.exit(1);
  }

  process.stderr.write(
    `[wsdl-necromancer] Parsed "${ir.name}" — ${ir.operations.length} operation(s). Starting MCP server over stdio.\n`,
  );

  // --- Create and start the MCP server ------------------------------------
  const server = createServer(ir);
  const transport = new StdioServerTransport();

  server.onerror = (err) => {
    process.stderr.write(`[wsdl-necromancer] MCP server error: ${err.message}\n`);
  };

  try {
    await server.connect(transport);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: MCP server failed to start: ${msg}\n`);
    process.exit(1);
  }

  // Keep the process alive — the StdioServerTransport runs until stdin closes.
}

// Run when invoked directly (not when imported in tests)
// Using a URL comparison works in both CJS and ESM contexts.
if (
  typeof process !== "undefined" &&
  process.argv[1] &&
  (process.argv[1].endsWith("necromancer.ts") ||
    process.argv[1].endsWith("necromancer.js"))
) {
  main().catch((err) => {
    process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
