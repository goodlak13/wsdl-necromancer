/**
 * mcp-tools.ts — converts a ServiceIR into an array of MCP tool descriptors.
 *
 * Requirements: 3.1
 *
 * Each SOAP operation becomes one MCP tool. The tool name follows the naming
 * convention from `src/core/naming.ts`. The `inputSchema` is a JSON Schema
 * object derived from the operation's input SchemaNode.
 */

import type { ServiceIR, OperationIR, SchemaNode } from "@/core/ir/types";
import {
  toFullToolName,
  deduplicateToolNames,
} from "@/core/naming";

// ---------------------------------------------------------------------------
// SchemaNode → JSON Schema conversion
// ---------------------------------------------------------------------------

/**
 * Convert a SchemaNode to a JSON Schema object.
 *
 * Rules (from design.md):
 * - primitive → `{ type: 'string'|'integer'|'number'|'boolean', ... }`
 * - object    → `{ type: 'object', properties: {...}, required: [...] }`
 * - array     → `{ type: 'array', items: ... }`
 * - choice    → `{ oneOf: [...] }`
 * - unsupported → `{}` with `x-necromancer-unsupported: reason`
 */
export function schemaNodeToJsonSchema(node: SchemaNode): Record<string, unknown> {
  switch (node.kind) {
    case "primitive": {
      const schema: Record<string, unknown> = { type: node.type };
      if (node.format) schema["format"] = node.format;
      if (node.enum) schema["enum"] = node.enum;
      if (node.nullable) schema["nullable"] = true;
      return schema;
    }

    case "object": {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];

      for (const prop of node.properties) {
        properties[prop.name] = schemaNodeToJsonSchema(prop.schema);
        if (prop.required) required.push(prop.name);
      }

      const schema: Record<string, unknown> = {
        type: "object",
        properties,
      };
      if (required.length > 0) schema["required"] = required;
      if (node.nullable) schema["nullable"] = true;
      return schema;
    }

    case "array": {
      return {
        type: "array",
        items: schemaNodeToJsonSchema(node.items),
      };
    }

    case "choice": {
      return {
        oneOf: node.options.map(schemaNodeToJsonSchema),
      };
    }

    case "unsupported": {
      return {
        "x-necromancer-unsupported": node.reason,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// MCP tool descriptor
// ---------------------------------------------------------------------------

export interface McpToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Back-reference to the original operation (not sent to MCP clients). */
  _operation: OperationIR;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert a validated ServiceIR to an array of MCP tool descriptors — one per
 * operation.
 *
 * Tool names are built as `<service>_<operation>` in snake_case with
 * collisions resolved by `deduplicateToolNames`.
 */
export function toMcpTools(ir: ServiceIR): McpToolDescriptor[] {
  // Build all raw names first so deduplication can process them together.
  const rawNames = ir.operations.map((op) =>
    toFullToolName(ir.name, op.name),
  );
  const deduplicated = deduplicateToolNames(rawNames);

  return ir.operations.map((op, idx) => {
    const description =
      op.documentation?.trim() ||
      `Call the ${op.name} operation`;

    return {
      name: deduplicated[idx],
      description,
      inputSchema: schemaNodeToJsonSchema(op.input.schema),
      _operation: op,
    };
  });
}
