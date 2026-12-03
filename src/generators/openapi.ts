/**
 * openapi.ts — converts a ServiceIR into an OpenAPI 3.1 specification.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4
 *
 * Public API:
 *   toOpenApi(ir)       → plain JS object (OpenAPI 3.1 document)
 *   toOpenApiYaml(ir)   → YAML string with stable key ordering
 *   toOpenApiJson(ir)   → JSON string with stable key ordering
 */

import { stringify as yamlStringify } from "yaml";
import type { ServiceIR } from "@/core/ir/types";
import { schemaNodeToJsonSchema } from "@/generators/mcp-tools";
import { toMcpTools } from "@/generators/mcp-tools";

// ---------------------------------------------------------------------------
// Key-ordering helpers
// ---------------------------------------------------------------------------

/**
 * Deep-sort all object keys alphabetically.  This guarantees stable
 * serialisation output regardless of property insertion order (PBT #4).
 */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Shared components (Error schema + standard error responses)
// ---------------------------------------------------------------------------

const SHARED_COMPONENTS = {
  schemas: {
    Error: {
      type: "object",
      required: ["error"],
      properties: {
        error: {
          type: "object",
          required: ["code", "message"],
          properties: {
            code: { type: "string" },
            message: { type: "string" },
            detail: { type: "string" },
          },
        },
      },
    },
  },
  responses: {
    BadRequest: {
      description: "Bad request",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/Error" },
        },
      },
    },
    BadGateway: {
      description: "SOAP backend error or fault",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/Error" },
        },
      },
    },
    GatewayTimeout: {
      description: "SOAP backend timed out",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/Error" },
        },
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Core generator
// ---------------------------------------------------------------------------

/**
 * Convert a validated ServiceIR into an OpenAPI 3.1 document object.
 *
 * - One POST path per operation (Requirement 4.1).
 * - requestBody schema equals MCP inputSchema (Requirement 4.2).
 * - Shared Error schema + 400/502/504 error responses.
 */
export function toOpenApi(ir: ServiceIR): Record<string, unknown> {
  const mcpTools = toMcpTools(ir);

  const paths: Record<string, unknown> = {};

  for (let i = 0; i < ir.operations.length; i++) {
    const op = ir.operations[i];
    const tool = mcpTools[i];

    // inputSchema is the same as the MCP inputSchema (Requirement 4.2).
    const inputSchema = tool.inputSchema;
    // outputSchema from the operation's output SchemaNode.
    const outputSchema = schemaNodeToJsonSchema(op.output.schema);

    const summary = op.documentation?.trim() || op.name;

    paths[`/${op.name}`] = {
      post: {
        operationId: op.name,
        summary,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: inputSchema,
            },
          },
        },
        responses: {
          "200": {
            description: "Success",
            content: {
              "application/json": {
                schema: outputSchema,
              },
            },
          },
          "400": {
            $ref: "#/components/responses/BadRequest",
          },
          "502": {
            $ref: "#/components/responses/BadGateway",
          },
          "504": {
            $ref: "#/components/responses/GatewayTimeout",
          },
        },
      },
    };
  }

  const doc: Record<string, unknown> = {
    openapi: "3.1.0",
    info: {
      title: ir.name,
      description: ir.documentation ?? "",
      version: "1.0.0",
    },
    servers: [
      {
        url: ir.endpoint,
      },
    ],
    paths,
    components: SHARED_COMPONENTS,
  };

  return doc;
}

/**
 * Serialise the OpenAPI document to a YAML string with stable key ordering.
 *
 * Requirements: 4.3
 */
export function toOpenApiYaml(ir: ServiceIR): string {
  const doc = toOpenApi(ir);
  // Sort keys before YAML serialisation for determinism.
  const sorted = sortKeys(doc);
  return yamlStringify(sorted, { indent: 2 });
}

/**
 * Serialise the OpenAPI document to a JSON string with stable key ordering.
 *
 * Requirements: 4.3
 */
export function toOpenApiJson(ir: ServiceIR): string {
  const doc = toOpenApi(ir);
  const sorted = sortKeys(doc);
  return JSON.stringify(sorted, null, 2);
}
