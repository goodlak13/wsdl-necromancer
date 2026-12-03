/**
 * mcp-server.ts — creates an MCP server for a ServiceIR.
 *
 * Requirements: 3.1, 3.2, 3.3
 *
 * Uses the low-level `Server` from `@modelcontextprotocol/sdk` so we can
 * supply raw JSON Schema objects for `inputSchema` (the high-level `McpServer`
 * only accepts Zod schemas).
 *
 * Each SOAP operation becomes one MCP tool. The handler:
 *   - calls `soapClient.invoke()` with the tool arguments
 *   - returns a success result on success
 *   - returns `isError: true` with the fault payload on SOAP fault
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { ServiceIR, OperationIR } from "@/core/ir/types";
import { toMcpTools } from "@/generators/mcp-tools";
import { invoke } from "@/runtime/soap-client";
import type { SoapFaultPayload } from "@/runtime/soap-client";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isFault(result: unknown): result is SoapFaultPayload {
  if (!result || typeof result !== "object") return false;
  const r = result as Record<string, unknown>;
  if (!r.error || typeof r.error !== "object") return false;
  const e = r.error as Record<string, unknown>;
  return e.code === "SOAP_FAULT";
}

// ---------------------------------------------------------------------------
// createServer
// ---------------------------------------------------------------------------

/**
 * Build and return an MCP `Server` instance with one tool per SOAP operation.
 *
 * The returned server is not yet connected to a transport; callers must call
 * `server.connect(transport)` after creating it.
 *
 * @param ir - The validated ServiceIR.
 */
export function createServer(ir: ServiceIR): Server {
  const mcpToolDescriptors = toMcpTools(ir);

  // Build a map from tool name → OperationIR for the call handler.
  const operationByToolName = new Map<string, OperationIR>(
    mcpToolDescriptors.map((t) => [t.name, t._operation]),
  );

  const server = new Server(
    {
      name: ir.name,
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  // --- tools/list ---
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: mcpToolDescriptors.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    };
  });

  // --- tools/call ---
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;

    const operation = operationByToolName.get(name);
    if (!operation) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({
              error: {
                code: "UNKNOWN_TOOL",
                message: `No tool named '${name}'`,
              },
            }),
          },
        ],
      };
    }

    const result = await invoke(ir, operation, args as Record<string, unknown>);

    if (isFault(result)) {
      const faultPayload: SoapFaultPayload = result;
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(faultPayload),
          },
        ],
      };
    }

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
      structuredContent: result,
    };
  });

  return server;
}
