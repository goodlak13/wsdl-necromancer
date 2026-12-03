/**
 * Unit tests for IR types and zod schemas.
 * Requirements: 2.1, 2.3
 */

import { describe, it, expect } from "vitest";
import {
  SchemaNodeSchema,
  ServiceIRSchema,
  type SchemaNode,
  type ServiceIR,
} from "./types";

// ---------------------------------------------------------------------------
// SchemaNode — round-trip validation
// ---------------------------------------------------------------------------

describe("SchemaNodeSchema", () => {
  it("accepts a primitive node", () => {
    const node: SchemaNode = { kind: "primitive", type: "string" };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts a primitive node with all optional fields", () => {
    const node: SchemaNode = {
      kind: "primitive",
      type: "integer",
      format: "int32",
      enum: ["1", "2", "3"],
      nullable: true,
    };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts an unsupported node", () => {
    const node: SchemaNode = { kind: "unsupported", reason: "recursive type" };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts a flat object node", () => {
    const node: SchemaNode = {
      kind: "object",
      properties: [
        {
          name: "firstName",
          schema: { kind: "primitive", type: "string" },
          required: true,
        },
        {
          name: "age",
          namespace: "http://example.com",
          schema: { kind: "primitive", type: "integer" },
          required: false,
          attribute: false,
        },
      ],
    };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts an array node", () => {
    const node: SchemaNode = {
      kind: "array",
      items: { kind: "primitive", type: "string" },
      itemName: "item",
    };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts a choice node", () => {
    const node: SchemaNode = {
      kind: "choice",
      options: [
        { kind: "primitive", type: "string" },
        { kind: "primitive", type: "integer" },
      ],
    };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("accepts a deeply nested recursive structure", () => {
    const node: SchemaNode = {
      kind: "object",
      properties: [
        {
          name: "items",
          schema: {
            kind: "array",
            itemName: "item",
            items: {
              kind: "object",
              properties: [
                {
                  name: "value",
                  schema: { kind: "primitive", type: "number" },
                  required: true,
                },
              ],
            },
          },
          required: true,
        },
      ],
    };
    expect(SchemaNodeSchema.parse(node)).toEqual(node);
  });

  it("rejects a node with an unknown kind", () => {
    const result = SchemaNodeSchema.safeParse({ kind: "unknown", foo: "bar" });
    expect(result.success).toBe(false);
  });

  it("rejects a primitive node with an unsupported type", () => {
    const result = SchemaNodeSchema.safeParse({
      kind: "primitive",
      type: "object",
    });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ServiceIRSchema — full IR validation
// ---------------------------------------------------------------------------

const minimalServiceIR: ServiceIR = {
  name: "CalculatorService",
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
            {
              name: "intA",
              schema: { kind: "primitive", type: "integer" },
              required: true,
            },
            {
              name: "intB",
              schema: { kind: "primitive", type: "integer" },
              required: true,
            },
          ],
        },
      },
      output: {
        name: "AddResponse",
        namespace: "http://tempuri.org/",
        schema: {
          kind: "object",
          properties: [
            {
              name: "AddResult",
              schema: { kind: "primitive", type: "integer" },
              required: true,
            },
          ],
        },
      },
    },
  ],
  source: {
    sha256: "abc123",
    generatorVersion: "1.0.0",
  },
};

describe("ServiceIRSchema", () => {
  it("accepts a minimal valid ServiceIR", () => {
    expect(ServiceIRSchema.parse(minimalServiceIR)).toEqual(minimalServiceIR);
  });

  it("accepts optional documentation fields", () => {
    const ir: ServiceIR = {
      ...minimalServiceIR,
      documentation: "A simple calculator.",
      operations: [
        {
          ...minimalServiceIR.operations[0],
          documentation: "Adds two integers.",
        },
      ],
    };
    expect(ServiceIRSchema.parse(ir)).toEqual(ir);
  });

  it("accepts source with optional wsdlUrl", () => {
    const ir: ServiceIR = {
      ...minimalServiceIR,
      source: {
        wsdlUrl: "http://www.dneonline.com/calculator.asmx?wsdl",
        sha256: "abc123",
        generatorVersion: "1.0.0",
      },
    };
    expect(ServiceIRSchema.parse(ir)).toEqual(ir);
  });

  it("accepts both SOAP versions", () => {
    const ir12: ServiceIR = { ...minimalServiceIR, soapVersion: "1.2" };
    expect(ServiceIRSchema.parse(ir12).soapVersion).toBe("1.2");
  });

  it("rejects an invalid SOAP version", () => {
    const result = ServiceIRSchema.safeParse({
      ...minimalServiceIR,
      soapVersion: "2.0",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing required field (name)", () => {
    const { name: _name, ...withoutName } = minimalServiceIR;
    const result = ServiceIRSchema.safeParse(withoutName);
    expect(result.success).toBe(false);
  });

  it("rejects an invalid operation style", () => {
    const result = ServiceIRSchema.safeParse({
      ...minimalServiceIR,
      operations: [
        { ...minimalServiceIR.operations[0], style: "rpc-literal" },
      ],
    });
    expect(result.success).toBe(false);
  });
});
