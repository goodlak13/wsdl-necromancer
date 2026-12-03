/**
 * Tests for src/generators/mcp-tools.ts
 *
 * Requirements: 3.1
 */

import { describe, it, expect } from "vitest";
import { toMcpTools, schemaNodeToJsonSchema } from "@/generators/mcp-tools";
import type {
  ServiceIR,
  SchemaNode,
  PrimitiveNode,
  ObjectNode,
  ArrayNode,
} from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeIR(overrides: Partial<ServiceIR> = {}): ServiceIR {
  return {
    name: "Calculator",
    endpoint: "http://example.com/soap",
    soapVersion: "1.1",
    targetNamespace: "http://example.com/ns",
    operations: [],
    source: { sha256: "abc", generatorVersion: "1.0.0" },
    ...overrides,
  };
}

const stringSchema: PrimitiveNode = { kind: "primitive", type: "string" };
const intSchema: PrimitiveNode = { kind: "primitive", type: "integer" };

const addOperation = {
  name: "Add",
  soapAction: "http://example.com/Add",
  style: "document-wrapped" as const,
  input: {
    name: "Add",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object" as const,
      properties: [
        { name: "a", schema: intSchema, required: true },
        { name: "b", schema: intSchema, required: true },
      ],
    } as ObjectNode,
  },
  output: {
    name: "AddResponse",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object" as const,
      properties: [{ name: "result", schema: intSchema, required: true }],
    } as ObjectNode,
  },
};

const subtractOperation = {
  name: "Subtract",
  soapAction: "http://example.com/Subtract",
  style: "document-wrapped" as const,
  input: {
    name: "Subtract",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object" as const,
      properties: [
        { name: "a", schema: intSchema, required: true },
        { name: "b", schema: intSchema, required: true },
      ],
    } as ObjectNode,
  },
  output: {
    name: "SubtractResponse",
    namespace: "http://example.com/ns",
    schema: {
      kind: "object" as const,
      properties: [{ name: "result", schema: intSchema, required: true }],
    } as ObjectNode,
  },
};

// ---------------------------------------------------------------------------
// schemaNodeToJsonSchema
// ---------------------------------------------------------------------------

describe("schemaNodeToJsonSchema", () => {
  it("converts a string primitive", () => {
    const result = schemaNodeToJsonSchema({ kind: "primitive", type: "string" });
    expect(result).toEqual({ type: "string" });
  });

  it("converts an integer primitive", () => {
    expect(schemaNodeToJsonSchema({ kind: "primitive", type: "integer" })).toEqual({ type: "integer" });
  });

  it("converts a number primitive", () => {
    expect(schemaNodeToJsonSchema({ kind: "primitive", type: "number" })).toEqual({ type: "number" });
  });

  it("converts a boolean primitive", () => {
    expect(schemaNodeToJsonSchema({ kind: "primitive", type: "boolean" })).toEqual({ type: "boolean" });
  });

  it("includes format when present", () => {
    const node: PrimitiveNode = { kind: "primitive", type: "string", format: "date" };
    expect(schemaNodeToJsonSchema(node)).toEqual({ type: "string", format: "date" });
  });

  it("includes enum when present", () => {
    const node: PrimitiveNode = { kind: "primitive", type: "string", enum: ["A", "B"] };
    expect(schemaNodeToJsonSchema(node)).toEqual({ type: "string", enum: ["A", "B"] });
  });

  it("includes nullable when present", () => {
    const node: PrimitiveNode = { kind: "primitive", type: "string", nullable: true };
    expect(schemaNodeToJsonSchema(node)).toEqual({ type: "string", nullable: true });
  });

  it("converts an object node with required fields", () => {
    const node: ObjectNode = {
      kind: "object",
      properties: [
        { name: "a", schema: intSchema, required: true },
        { name: "b", schema: stringSchema, required: false },
      ],
    };
    const result = schemaNodeToJsonSchema(node);
    expect(result).toEqual({
      type: "object",
      properties: {
        a: { type: "integer" },
        b: { type: "string" },
      },
      required: ["a"],
    });
  });

  it("omits required array when no required properties", () => {
    const node: ObjectNode = {
      kind: "object",
      properties: [
        { name: "x", schema: stringSchema, required: false },
      ],
    };
    const result = schemaNodeToJsonSchema(node);
    expect(result).not.toHaveProperty("required");
  });

  it("converts an array node", () => {
    const node: ArrayNode = { kind: "array", items: intSchema, itemName: "item" };
    expect(schemaNodeToJsonSchema(node)).toEqual({
      type: "array",
      items: { type: "integer" },
    });
  });

  it("converts a choice node", () => {
    const node: SchemaNode = {
      kind: "choice",
      options: [intSchema, stringSchema],
    };
    expect(schemaNodeToJsonSchema(node)).toEqual({
      oneOf: [{ type: "integer" }, { type: "string" }],
    });
  });

  it("converts an unsupported node", () => {
    const node: SchemaNode = { kind: "unsupported", reason: "recursive type" };
    expect(schemaNodeToJsonSchema(node)).toEqual({
      "x-necromancer-unsupported": "recursive type",
    });
  });

  it("handles empty object (no properties)", () => {
    const node: ObjectNode = { kind: "object", properties: [] };
    expect(schemaNodeToJsonSchema(node)).toEqual({
      type: "object",
      properties: {},
    });
  });
});

// ---------------------------------------------------------------------------
// toMcpTools
// ---------------------------------------------------------------------------

describe("toMcpTools", () => {
  it("returns an empty array when the IR has no operations", () => {
    const ir = makeIR({ operations: [] });
    expect(toMcpTools(ir)).toEqual([]);
  });

  it("produces one tool per operation", () => {
    const ir = makeIR({ operations: [addOperation, subtractOperation] });
    const tools = toMcpTools(ir);
    expect(tools).toHaveLength(2);
  });

  it("tool name follows service_operation snake_case convention", () => {
    const ir = makeIR({ operations: [addOperation] });
    const [tool] = toMcpTools(ir);
    expect(tool.name).toBe("calculator_add");
  });

  it("deduplicate tool names when two operations map to the same name", () => {
    const duplicateOp = { ...addOperation, name: "ADD" }; // also becomes 'calculator_add'
    const ir = makeIR({ operations: [addOperation, duplicateOp] });
    const tools = toMcpTools(ir);
    const names = tools.map((t) => t.name);
    expect(names[0]).toBe("calculator_add");
    expect(names[1]).toBe("calculator_add_2");
  });

  it("uses documentation as description when available", () => {
    const op = { ...addOperation, documentation: "Adds two numbers together" };
    const ir = makeIR({ operations: [op] });
    const [tool] = toMcpTools(ir);
    expect(tool.description).toBe("Adds two numbers together");
  });

  it("falls back to default description when no documentation", () => {
    const ir = makeIR({ operations: [addOperation] });
    const [tool] = toMcpTools(ir);
    expect(tool.description).toBe("Call the Add operation");
  });

  it("generates inputSchema from the operation input schema", () => {
    const ir = makeIR({ operations: [addOperation] });
    const [tool] = toMcpTools(ir);
    expect(tool.inputSchema).toEqual({
      type: "object",
      properties: {
        a: { type: "integer" },
        b: { type: "integer" },
      },
      required: ["a", "b"],
    });
  });

  it("includes _operation back-reference", () => {
    const ir = makeIR({ operations: [addOperation] });
    const [tool] = toMcpTools(ir);
    expect(tool._operation).toBe(addOperation);
  });

  it("handles operations with primitive input schema", () => {
    const op = {
      ...addOperation,
      input: {
        name: "NumberToWords",
        namespace: "http://example.com/ns",
        schema: intSchema,
      },
    };
    const ir = makeIR({ operations: [op] });
    const [tool] = toMcpTools(ir);
    expect(tool.inputSchema).toEqual({ type: "integer" });
  });
});
