/**
 * Tests for src/generators/openapi.ts
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4
 *
 * Covers:
 * - Unit tests for toOpenApi, toOpenApiYaml, toOpenApiJson
 * - PBT #4 — Determinism: toOpenApi(ir) called twice returns identical output
 * - PBT #5 — Schema agreement: OpenAPI requestBody schema equals MCP inputSchema
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, it, expect, beforeEach } from "vitest";
import * as fc from "fast-check";
import { toOpenApi, toOpenApiYaml, toOpenApiJson } from "@/generators/openapi";
import { toMcpTools } from "@/generators/mcp-tools";
import { parseWsdl } from "@/core/wsdl/parse";
import type { ServiceIR, OperationIR, ObjectNode, PrimitiveNode } from "@/core/ir/types";
import OpenAPISchemaValidator from "openapi-schema-validator";
import { schemaNodeArb } from "./arbitraries";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURES_DIR = path.resolve(
  import.meta.dirname,
  "../fixtures/wsdl",
);

function loadFixture(filename: string): string {
  return readFileSync(path.join(FIXTURES_DIR, filename), "utf-8");
}

function makeIR(overrides: Partial<ServiceIR> = {}): ServiceIR {
  return {
    name: "Calculator",
    endpoint: "http://www.dneonline.com/calculator.asmx",
    soapVersion: "1.1",
    targetNamespace: "http://tempuri.org/",
    operations: [],
    source: { sha256: "abc123", generatorVersion: "1.0.0" },
    ...overrides,
  };
}

const intSchema: PrimitiveNode = { kind: "primitive", type: "integer" };

const addOperation: OperationIR = {
  name: "Add",
  soapAction: "http://tempuri.org/Add",
  style: "document-wrapped",
  documentation: "Adds two integers",
  input: {
    name: "Add",
    namespace: "http://tempuri.org/",
    schema: {
      kind: "object",
      properties: [
        { name: "intA", schema: intSchema, required: true },
        { name: "intB", schema: intSchema, required: true },
      ],
    } as ObjectNode,
  },
  output: {
    name: "AddResponse",
    namespace: "http://tempuri.org/",
    schema: {
      kind: "object",
      properties: [{ name: "AddResult", schema: intSchema, required: true }],
    } as ObjectNode,
  },
};

// ---------------------------------------------------------------------------
// Unit tests — toOpenApi
// ---------------------------------------------------------------------------

describe("toOpenApi — document structure", () => {
  it("produces openapi 3.1.0", () => {
    const ir = makeIR();
    const doc = toOpenApi(ir);
    expect(doc["openapi"]).toBe("3.1.0");
  });

  it("sets info.title to the service name", () => {
    const ir = makeIR({ name: "MyService" });
    const doc = toOpenApi(ir);
    expect((doc["info"] as Record<string, unknown>)["title"]).toBe("MyService");
  });

  it("sets info.version to 1.0.0", () => {
    const ir = makeIR();
    const doc = toOpenApi(ir);
    expect((doc["info"] as Record<string, unknown>)["version"]).toBe("1.0.0");
  });

  it("sets info.description from IR.documentation", () => {
    const ir = makeIR({ documentation: "A calculator service" });
    const doc = toOpenApi(ir);
    expect((doc["info"] as Record<string, unknown>)["description"]).toBe(
      "A calculator service",
    );
  });

  it("sets info.description to empty string when IR.documentation is absent", () => {
    const ir = makeIR({ documentation: undefined });
    const doc = toOpenApi(ir);
    expect((doc["info"] as Record<string, unknown>)["description"]).toBe("");
  });

  it("sets servers[0].url to the IR endpoint", () => {
    const ir = makeIR({ endpoint: "http://example.com/service" });
    const doc = toOpenApi(ir);
    const servers = doc["servers"] as Array<Record<string, unknown>>;
    expect(servers[0]["url"]).toBe("http://example.com/service");
  });

  it("produces paths for each operation", () => {
    const ir = makeIR({ operations: [addOperation] });
    const doc = toOpenApi(ir);
    const paths = doc["paths"] as Record<string, unknown>;
    expect(paths).toHaveProperty("/Add");
  });

  it("produces empty paths when there are no operations", () => {
    const ir = makeIR({ operations: [] });
    const doc = toOpenApi(ir);
    expect(doc["paths"]).toEqual({});
  });
});

describe("toOpenApi — path/operation structure", () => {
  let doc: Record<string, unknown>;

  beforeEach(() => {
    const ir = makeIR({ operations: [addOperation] });
    doc = toOpenApi(ir);
  });

  it("generates a POST entry for each operation", () => {
    const paths = doc["paths"] as Record<string, unknown>;
    const addPath = paths["/Add"] as Record<string, unknown>;
    expect(addPath).toHaveProperty("post");
  });

  it("sets operationId to the operation name", () => {
    const post = getPost(doc, "/Add");
    expect(post["operationId"]).toBe("Add");
  });

  it("sets summary from documentation when present", () => {
    const post = getPost(doc, "/Add");
    expect(post["summary"]).toBe("Adds two integers");
  });

  it("falls back to operation name as summary when no documentation", () => {
    const op = { ...addOperation, documentation: undefined };
    const ir = makeIR({ operations: [op] });
    const d = toOpenApi(ir);
    const post = getPost(d, "/Add");
    expect(post["summary"]).toBe("Add");
  });

  it("requestBody is required", () => {
    const post = getPost(doc, "/Add");
    const rb = post["requestBody"] as Record<string, unknown>;
    expect(rb["required"]).toBe(true);
  });

  it("requestBody content type is application/json", () => {
    const post = getPost(doc, "/Add");
    const rb = post["requestBody"] as Record<string, unknown>;
    const content = rb["content"] as Record<string, unknown>;
    expect(content).toHaveProperty("application/json");
  });

  it("responses include 200, 400, 502, 504", () => {
    const post = getPost(doc, "/Add");
    const responses = post["responses"] as Record<string, unknown>;
    expect(responses).toHaveProperty("200");
    expect(responses).toHaveProperty("400");
    expect(responses).toHaveProperty("502");
    expect(responses).toHaveProperty("504");
  });

  it("400 uses $ref to BadRequest component", () => {
    const post = getPost(doc, "/Add");
    const responses = post["responses"] as Record<string, unknown>;
    expect(responses["400"]).toEqual({ $ref: "#/components/responses/BadRequest" });
  });

  it("502 uses $ref to BadGateway component", () => {
    const post = getPost(doc, "/Add");
    const responses = post["responses"] as Record<string, unknown>;
    expect(responses["502"]).toEqual({ $ref: "#/components/responses/BadGateway" });
  });

  it("504 uses $ref to GatewayTimeout component", () => {
    const post = getPost(doc, "/Add");
    const responses = post["responses"] as Record<string, unknown>;
    expect(responses["504"]).toEqual({ $ref: "#/components/responses/GatewayTimeout" });
  });
});

describe("toOpenApi — components", () => {
  let doc: Record<string, unknown>;

  beforeEach(() => {
    doc = toOpenApi(makeIR());
  });

  it("includes components.schemas.Error", () => {
    const components = doc["components"] as Record<string, unknown>;
    const schemas = components["schemas"] as Record<string, unknown>;
    expect(schemas).toHaveProperty("Error");
  });

  it("Error schema has required [error]", () => {
    const components = doc["components"] as Record<string, unknown>;
    const schemas = components["schemas"] as Record<string, unknown>;
    const errorSchema = schemas["Error"] as Record<string, unknown>;
    expect(errorSchema["required"]).toEqual(["error"]);
  });

  it("includes components.responses.BadRequest", () => {
    const components = doc["components"] as Record<string, unknown>;
    const responses = components["responses"] as Record<string, unknown>;
    expect(responses).toHaveProperty("BadRequest");
  });

  it("includes components.responses.BadGateway", () => {
    const components = doc["components"] as Record<string, unknown>;
    const responses = components["responses"] as Record<string, unknown>;
    expect(responses).toHaveProperty("BadGateway");
  });

  it("includes components.responses.GatewayTimeout", () => {
    const components = doc["components"] as Record<string, unknown>;
    const responses = components["responses"] as Record<string, unknown>;
    expect(responses).toHaveProperty("GatewayTimeout");
  });
});

// ---------------------------------------------------------------------------
// Unit tests — toOpenApiYaml / toOpenApiJson
// ---------------------------------------------------------------------------

describe("toOpenApiYaml", () => {
  it("produces a string", () => {
    const ir = makeIR({ operations: [addOperation] });
    const yaml = toOpenApiYaml(ir);
    expect(typeof yaml).toBe("string");
  });

  it("contains openapi: 3.1.0", () => {
    const ir = makeIR();
    const yaml = toOpenApiYaml(ir);
    expect(yaml).toContain("3.1.0");
  });
});

describe("toOpenApiJson", () => {
  it("produces valid JSON", () => {
    const ir = makeIR({ operations: [addOperation] });
    const json = toOpenApiJson(ir);
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it("contains openapi 3.1.0 in the JSON", () => {
    const ir = makeIR();
    const json = toOpenApiJson(ir);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed["openapi"]).toBe("3.1.0");
  });
});

// ---------------------------------------------------------------------------
// PBT #4 — Determinism
//
// **Validates: Requirements 4.1, 2.4**
// ---------------------------------------------------------------------------

describe("PBT #4 — toOpenApi determinism", () => {
  it("toOpenApi(ir) produces identical output on repeated calls", () => {
    // Build a few representative IRs from fixture WSDLs.
    const fixtureNames = ["Calculator.wsdl", "NumberConversion.wsdl"];
    for (const name of fixtureNames) {
      const wsdl = loadFixture(name);
      const ir = parseWsdl(wsdl);
      const result1 = toOpenApi(ir);
      const result2 = toOpenApi(ir);
      expect(JSON.stringify(result1)).toBe(JSON.stringify(result2));
    }
  });

  it("toOpenApiYaml(ir) produces identical output on repeated calls", () => {
    const wsdl = loadFixture("Calculator.wsdl");
    const ir = parseWsdl(wsdl);
    expect(toOpenApiYaml(ir)).toBe(toOpenApiYaml(ir));
  });

  it("toOpenApiJson(ir) produces identical output on repeated calls", () => {
    const wsdl = loadFixture("Calculator.wsdl");
    const ir = parseWsdl(wsdl);
    expect(toOpenApiJson(ir)).toBe(toOpenApiJson(ir));
  });

  it("property: toOpenApi is deterministic for arbitrary operation sets", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            name: fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,15}$/),
            schema: schemaNodeArb(2),
          }),
          { minLength: 0, maxLength: 5 },
        ),
        (ops) => {
          // Build a minimal ServiceIR with the generated operation names/schemas.
          const operations: OperationIR[] = ops.map((op) => ({
            name: op.name,
            soapAction: `http://example.com/${op.name}`,
            style: "document-wrapped" as const,
            input: { name: op.name, namespace: "http://example.com/", schema: op.schema },
            output: { name: `${op.name}Response`, namespace: "http://example.com/", schema: op.schema },
          }));

          const ir = makeIR({ operations });
          const r1 = JSON.stringify(toOpenApi(ir));
          const r2 = JSON.stringify(toOpenApi(ir));
          return r1 === r2;
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT #5 — Schema agreement: requestBody schema equals MCP inputSchema
//
// **Validates: Requirements 4.2**
// ---------------------------------------------------------------------------

describe("PBT #5 — OpenAPI requestBody schema agrees with MCP inputSchema", () => {
  it("holds for all operations in Calculator.wsdl", () => {
    const ir = parseWsdl(loadFixture("Calculator.wsdl"));
    assertSchemaAgreement(ir);
  });

  it("holds for all operations in NumberConversion.wsdl", () => {
    const ir = parseWsdl(loadFixture("NumberConversion.wsdl"));
    assertSchemaAgreement(ir);
  });

  it("holds for all operations in CountryInfoService.wsdl", () => {
    const ir = parseWsdl(loadFixture("CountryInfoService.wsdl"));
    assertSchemaAgreement(ir);
  });

  it("property: requestBody schema always equals MCP inputSchema for arbitrary IRs", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.record({
            name: fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,15}$/),
            schema: schemaNodeArb(2),
          }),
          { minLength: 1, maxLength: 5, selector: (op) => op.name },
        ),
                (ops) => {
          const operations: OperationIR[] = ops.map((op) => ({
            name: op.name,
            soapAction: `http://example.com/${op.name}`,
            style: "document-wrapped" as const,
            input: { name: op.name, namespace: "http://example.com/", schema: op.schema },
            output: { name: `${op.name}Response`, namespace: "http://example.com/", schema: op.schema },
          }));

          const ir = makeIR({ operations });
          const mcpTools = toMcpTools(ir);
          const openApiDoc = toOpenApi(ir);
          const paths = openApiDoc["paths"] as Record<string, unknown>;

          return operations.every((op, i) => {
            const pathEntry = paths[`/${op.name}`] as Record<string, unknown>;
            const post = pathEntry["post"] as Record<string, unknown>;
            const rb = post["requestBody"] as Record<string, unknown>;
            const content = rb["content"] as Record<string, unknown>;
            const schema = (content["application/json"] as Record<string, unknown>)["schema"];
            const mcpInputSchema = mcpTools[i].inputSchema;
            return JSON.stringify(schema) === JSON.stringify(mcpInputSchema);
          });
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// OpenAPI 3.1 validation test
//
// **Validates: Requirement 4.4**
// ---------------------------------------------------------------------------

describe("OpenAPI 3.1 validation — all fixtures", () => {
  const validator = new OpenAPISchemaValidator({ version: "3.1" });

  it("Calculator.wsdl generates a valid OpenAPI 3.1 spec", () => {
    const ir = parseWsdl(loadFixture("Calculator.wsdl"));
    const doc = toOpenApi(ir);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = validator.validate(doc as any);
    expect(result.errors).toHaveLength(0);
  });

  it("NumberConversion.wsdl generates a valid OpenAPI 3.1 spec", () => {
    const ir = parseWsdl(loadFixture("NumberConversion.wsdl"));
    const doc = toOpenApi(ir);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = validator.validate(doc as any);
    expect(result.errors).toHaveLength(0);
  });

  it("CountryInfoService.wsdl generates a valid OpenAPI 3.1 spec", () => {
    const ir = parseWsdl(loadFixture("CountryInfoService.wsdl"));
    const doc = toOpenApi(ir);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = validator.validate(doc as any);
    expect(result.errors).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPost(doc: Record<string, unknown>, pathKey: string): Record<string, unknown> {
  const paths = doc["paths"] as Record<string, unknown>;
  const pathEntry = paths[pathKey] as Record<string, unknown>;
  return pathEntry["post"] as Record<string, unknown>;
}

function assertSchemaAgreement(ir: ServiceIR): void {
  const mcpTools = toMcpTools(ir);
  const doc = toOpenApi(ir);
  const paths = doc["paths"] as Record<string, unknown>;

  for (let i = 0; i < ir.operations.length; i++) {
    const op = ir.operations[i];
    const pathEntry = paths[`/${op.name}`] as Record<string, unknown>;
    const post = pathEntry["post"] as Record<string, unknown>;
    const rb = post["requestBody"] as Record<string, unknown>;
    const content = rb["content"] as Record<string, unknown>;
    const schema = (content["application/json"] as Record<string, unknown>)["schema"];
    const mcpInputSchema = mcpTools[i].inputSchema;
    expect(JSON.stringify(schema)).toBe(JSON.stringify(mcpInputSchema));
  }
}
