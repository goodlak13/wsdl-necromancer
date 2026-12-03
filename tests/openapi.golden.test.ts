/**
 * Golden snapshot tests for src/generators/openapi.ts
 *
 * Requirements: 4.1, 4.3, 8.2
 *
 * Parses each fixture WSDL and compares the generated OpenAPI YAML and JSON
 * against snapshots stored by Vitest's toMatchSnapshot().
 *
 * Run `vitest run --update-snapshots` to regenerate snapshots after intentional
 * output changes.
 */

import { readFileSync } from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { parseWsdl } from "@/core/wsdl/parse";
import { toOpenApiYaml, toOpenApiJson } from "@/generators/openapi";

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

// ---------------------------------------------------------------------------
// Calculator
// ---------------------------------------------------------------------------

describe("golden snapshot — Calculator.wsdl", () => {
  const ir = parseWsdl(loadFixture("Calculator.wsdl"));

  it("YAML output matches snapshot", () => {
    const yaml = toOpenApiYaml(ir);
    expect(yaml).toMatchSnapshot();
  });

  it("JSON output matches snapshot", () => {
    const json = toOpenApiJson(ir);
    expect(json).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------
// NumberConversion
// ---------------------------------------------------------------------------

describe("golden snapshot — NumberConversion.wsdl", () => {
  const ir = parseWsdl(loadFixture("NumberConversion.wsdl"));

  it("YAML output matches snapshot", () => {
    const yaml = toOpenApiYaml(ir);
    expect(yaml).toMatchSnapshot();
  });

  it("JSON output matches snapshot", () => {
    const json = toOpenApiJson(ir);
    expect(json).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------
// CountryInfoService
// ---------------------------------------------------------------------------

describe("golden snapshot — CountryInfoService.wsdl", () => {
  const ir = parseWsdl(loadFixture("CountryInfoService.wsdl"));

  it("YAML output matches snapshot", () => {
    const yaml = toOpenApiYaml(ir);
    expect(yaml).toMatchSnapshot();
  });

  it("JSON output matches snapshot", () => {
    const json = toOpenApiJson(ir);
    expect(json).toMatchSnapshot();
  });
});
