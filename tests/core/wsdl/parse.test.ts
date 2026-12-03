/**
 * Tests for src/core/wsdl/parse.ts
 *
 * Covers:
 * - Unit tests per fixture (Calculator, NumberConversion, CountryInfoService)
 * - PBT #6: parseWsdl never throws for arbitrary string input
 *
 * Requirements: 2.1, 2.2, 2.4, 1.5
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { parseWsdl, WsdlParseError } from "@/core/wsdl/parse";
import { ServiceIRSchema } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURES_DIR = path.resolve(
  import.meta.dirname,
  "../../../fixtures/wsdl",
);

function loadFixture(filename: string): string {
  return readFileSync(path.join(FIXTURES_DIR, filename), "utf-8");
}

// ---------------------------------------------------------------------------
// Calculator fixture
// ---------------------------------------------------------------------------

describe("parseWsdl — Calculator.wsdl", () => {
  const wsdlText = loadFixture("Calculator.wsdl");
  let ir: ReturnType<typeof parseWsdl>;

  it("parses without throwing", () => {
    expect(() => {
      ir = parseWsdl(wsdlText);
    }).not.toThrow();
  });

  it("produces a valid ServiceIR (passes zod schema)", () => {
    ir ??= parseWsdl(wsdlText);
    const result = ServiceIRSchema.safeParse(ir);
    expect(result.success).toBe(true);
  });

  it("has the correct service name", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.name).toBe("Calculator");
  });

  it("has SOAP 1.1", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.soapVersion).toBe("1.1");
  });

  it("has the correct endpoint", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.endpoint).toBe("http://www.dneonline.com/calculator.asmx");
  });

  it("contains all four operations sorted by name", () => {
    ir ??= parseWsdl(wsdlText);
    const names = ir.operations.map((op) => op.name);
    expect(names).toEqual(["Add", "Divide", "Multiply", "Subtract"]);
  });

  it("Add operation has correct SOAPAction", () => {
    ir ??= parseWsdl(wsdlText);
    const add = ir.operations.find((op) => op.name === "Add");
    expect(add?.soapAction).toBe("http://tempuri.org/Add");
  });

  it("Add operation input schema has intA and intB as integer properties", () => {
    ir ??= parseWsdl(wsdlText);
    const add = ir.operations.find((op) => op.name === "Add")!;
    const schema = add.input.schema;
    expect(schema.kind).toBe("object");
    if (schema.kind === "object") {
      const propNames = schema.properties.map((p) => p.name);
      expect(propNames).toContain("intA");
      expect(propNames).toContain("intB");
      const intA = schema.properties.find((p) => p.name === "intA")!;
      expect(intA.schema.kind).toBe("primitive");
      if (intA.schema.kind === "primitive") {
        expect(intA.schema.type).toBe("integer");
      }
    }
  });

  it("Add operation output schema has AddResult as integer", () => {
    ir ??= parseWsdl(wsdlText);
    const add = ir.operations.find((op) => op.name === "Add")!;
    const schema = add.output.schema;
    expect(schema.kind).toBe("object");
    if (schema.kind === "object") {
      const result = schema.properties.find((p) => p.name === "AddResult")!;
      expect(result.schema.kind).toBe("primitive");
      if (result.schema.kind === "primitive") {
        expect(result.schema.type).toBe("integer");
      }
    }
  });

  it("Add input element is document-wrapped style", () => {
    ir ??= parseWsdl(wsdlText);
    const add = ir.operations.find((op) => op.name === "Add")!;
    expect(add.style).toBe("document-wrapped");
  });

  it("includes sha256 and generatorVersion in source", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(ir.source.generatorVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("includes documentation for the Add operation", () => {
    ir ??= parseWsdl(wsdlText);
    const add = ir.operations.find((op) => op.name === "Add")!;
    expect(add.documentation).toContain("Adds two integers");
  });

  it("produces identical IR when parsed twice (determinism, Req 2.4)", () => {
    const ir1 = parseWsdl(wsdlText);
    const ir2 = parseWsdl(wsdlText);
    expect(JSON.stringify(ir1)).toBe(JSON.stringify(ir2));
  });
});

// ---------------------------------------------------------------------------
// NumberConversion fixture
// ---------------------------------------------------------------------------

describe("parseWsdl — NumberConversion.wsdl", () => {
  const wsdlText = loadFixture("NumberConversion.wsdl");
  let ir: ReturnType<typeof parseWsdl>;

  it("parses without throwing", () => {
    expect(() => {
      ir = parseWsdl(wsdlText);
    }).not.toThrow();
  });

  it("produces a valid ServiceIR (passes zod schema)", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ServiceIRSchema.safeParse(ir).success).toBe(true);
  });

  it("has the correct service name", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.name).toBe("NumberConversion");
  });

  it("contains NumberToWords and NumberToDollars operations (sorted)", () => {
    ir ??= parseWsdl(wsdlText);
    const names = ir.operations.map((op) => op.name);
    expect(names).toEqual(["NumberToDollars", "NumberToWords"]);
  });

  it("NumberToWords input has ubiNum field", () => {
    ir ??= parseWsdl(wsdlText);
    const op = ir.operations.find((o) => o.name === "NumberToWords")!;
    const schema = op.input.schema;
    expect(schema.kind).toBe("object");
    if (schema.kind === "object") {
      const ubiNum = schema.properties.find((p) => p.name === "ubiNum");
      expect(ubiNum).toBeDefined();
      // unsignedLong → integer
      expect(ubiNum?.schema.kind).toBe("primitive");
      if (ubiNum?.schema.kind === "primitive") {
        expect(ubiNum.schema.type).toBe("integer");
      }
    }
  });

  it("NumberToDollars input has dNum field (decimal → number)", () => {
    ir ??= parseWsdl(wsdlText);
    const op = ir.operations.find((o) => o.name === "NumberToDollars")!;
    const schema = op.input.schema;
    expect(schema.kind).toBe("object");
    if (schema.kind === "object") {
      const dNum = schema.properties.find((p) => p.name === "dNum");
      expect(dNum).toBeDefined();
      expect(dNum?.schema.kind).toBe("primitive");
      if (dNum?.schema.kind === "primitive") {
        expect(dNum.schema.type).toBe("number");
      }
    }
  });

  it("produces identical IR when parsed twice (determinism, Req 2.4)", () => {
    const ir1 = parseWsdl(wsdlText);
    const ir2 = parseWsdl(wsdlText);
    expect(JSON.stringify(ir1)).toBe(JSON.stringify(ir2));
  });
});

// ---------------------------------------------------------------------------
// CountryInfoService fixture
// ---------------------------------------------------------------------------

describe("parseWsdl — CountryInfoService.wsdl", () => {
  const wsdlText = loadFixture("CountryInfoService.wsdl");
  let ir: ReturnType<typeof parseWsdl>;

  it("parses without throwing", () => {
    expect(() => {
      ir = parseWsdl(wsdlText);
    }).not.toThrow();
  });

  it("produces a valid ServiceIR (passes zod schema)", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ServiceIRSchema.safeParse(ir).success).toBe(true);
  });

  it("has the correct service name", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.name).toBe("CountryInfoService");
  });

  it("has the correct target namespace", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.targetNamespace).toBe(
      "http://www.oorsprong.org/websamples.countryinfo",
    );
  });

  it("has SOAP 1.1", () => {
    ir ??= parseWsdl(wsdlText);
    expect(ir.soapVersion).toBe("1.1");
  });

  it("contains a CapitalCity operation", () => {
    ir ??= parseWsdl(wsdlText);
    const names = ir.operations.map((o) => o.name);
    expect(names).toContain("CapitalCity");
  });

  it("operations are sorted alphabetically (Req 2.4)", () => {
    ir ??= parseWsdl(wsdlText);
    const names = ir.operations.map((o) => o.name);
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
  });

  it("CapitalCity input schema has sCountryISOCode string property", () => {
    ir ??= parseWsdl(wsdlText);
    const op = ir.operations.find((o) => o.name === "CapitalCity")!;
    const schema = op.input.schema;
    expect(schema.kind).toBe("object");
    if (schema.kind === "object") {
      const prop = schema.properties.find((p) => p.name === "sCountryISOCode");
      expect(prop).toBeDefined();
      if (prop?.schema.kind === "primitive") {
        expect(prop.schema.type).toBe("string");
      }
    }
  });

  it("resolves array types (ArrayOftContinent → array schema)", () => {
    ir ??= parseWsdl(wsdlText);
    const op = ir.operations.find((o) => o.name === "ListOfContinentsByName")!;
    const outputSchema = op.output.schema;
    // Output is ListOfContinentsByNameResponse with one property
    // ListOfContinentsByNameResult → ArrayOftContinent → array
    expect(outputSchema.kind).toBe("object");
    if (outputSchema.kind === "object") {
      const resultProp = outputSchema.properties.find(
        (p) => p.name === "ListOfContinentsByNameResult",
      );
      expect(resultProp).toBeDefined();
      expect(resultProp?.schema.kind).toBe("array");
    }
  });

  it("resolves nested object types (tContinent has sCode + sName)", () => {
    ir ??= parseWsdl(wsdlText);
    const op = ir.operations.find((o) => o.name === "ListOfContinentsByName")!;
    const outputSchema = op.output.schema;
    if (outputSchema.kind === "object") {
      const resultProp = outputSchema.properties.find(
        (p) => p.name === "ListOfContinentsByNameResult",
      );
      if (resultProp?.schema.kind === "array") {
        const items = resultProp.schema.items;
        expect(items.kind).toBe("object");
        if (items.kind === "object") {
          const propNames = items.properties.map((p) => p.name);
          expect(propNames).toContain("sCode");
          expect(propNames).toContain("sName");
        }
      }
    }
  });

  it("produces identical IR when parsed twice (determinism, Req 2.4)", () => {
    const ir1 = parseWsdl(wsdlText);
    const ir2 = parseWsdl(wsdlText);
    expect(JSON.stringify(ir1)).toBe(JSON.stringify(ir2));
  });
});

// ---------------------------------------------------------------------------
// Error handling (Requirement 1.5)
// ---------------------------------------------------------------------------

describe("parseWsdl — error handling", () => {
  it("throws WsdlParseError for empty string", () => {
    expect(() => parseWsdl("")).toThrow(WsdlParseError);
  });

  it("throws WsdlParseError with code NOT_WSDL for plain XML without definitions", () => {
    const xml = `<?xml version="1.0"?><root><child/></root>`;
    let err: WsdlParseError | undefined;
    try {
      parseWsdl(xml);
    } catch (e) {
      if (e instanceof WsdlParseError) err = e;
    }
    expect(err).toBeInstanceOf(WsdlParseError);
    expect(err?.code).toBe("NOT_WSDL");
  });

  it("throws WsdlParseError with code NO_SERVICE for a WSDL with definitions but no service", () => {
    const noServiceWsdl = `<?xml version="1.0"?>
<definitions xmlns="http://schemas.xmlsoap.org/wsdl/"
             xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/"
             targetNamespace="http://example.com/"
             name="EmptyService">
  <types/>
</definitions>`;
    let err: WsdlParseError | undefined;
    try {
      parseWsdl(noServiceWsdl);
    } catch (e) {
      if (e instanceof WsdlParseError) err = e;
    }
    expect(err).toBeInstanceOf(WsdlParseError);
    expect(err?.code).toBe("NO_SERVICE");
  });

  it("WsdlParseError message is human-readable", () => {
    try {
      parseWsdl("<notXml>><<");
    } catch (e) {
      if (e instanceof WsdlParseError) {
        expect(typeof e.message).toBe("string");
        expect(e.message.length).toBeGreaterThan(0);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// PBT #6 — parseWsdl never throws for any string input
//
// **Validates: Requirements 2.1 (IR always produced or error), 1.5 (errors
//   are WsdlParseError)**
// ---------------------------------------------------------------------------

describe("PBT #6 — parseWsdl never throws for any string input", () => {
  it("always returns ServiceIR or throws WsdlParseError, never anything else", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        try {
          const ir = parseWsdl(input);
          // If it returns, the result must be a valid ServiceIR
          const validation = ServiceIRSchema.safeParse(ir);
          if (!validation.success) {
            throw new Error(
              `parseWsdl returned an invalid IR: ${JSON.stringify(validation.error.issues)}`,
            );
          }
          return true;
        } catch (err) {
          // The only allowed throw is WsdlParseError
          if (err instanceof WsdlParseError) return true;
          // Re-throw to let fast-check record the counter-example
          throw err;
        }
      }),
      { numRuns: 500, verbose: false },
    );
  });
});
