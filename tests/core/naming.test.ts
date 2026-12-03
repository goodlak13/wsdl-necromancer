/**
 * Unit tests for src/core/naming.ts
 *
 * Covers: toToolName, toFullToolName, deduplicateToolNames, toKebabCase, toCamelCase
 * Integration standards: integration-standards.md § Naming
 */

import { describe, it, expect } from "vitest";
import {
  toToolName,
  toFullToolName,
  deduplicateToolNames,
  toKebabCase,
  toCamelCase,
} from "@/core/naming";

// ---------------------------------------------------------------------------
// toToolName
// ---------------------------------------------------------------------------

describe("toToolName", () => {
  it("converts PascalCase to snake_case", () => {
    expect(toToolName("GetCountryInfo")).toBe("get_country_info");
  });

  it("converts camelCase to snake_case", () => {
    expect(toToolName("getCapitalCity")).toBe("get_capital_city");
  });

  it("handles single word", () => {
    expect(toToolName("Add")).toBe("add");
  });

  it("converts NumberToWords", () => {
    expect(toToolName("NumberToWords")).toBe("number_to_words");
  });

  it("handles acronym followed by Pascal word (XMLParser)", () => {
    expect(toToolName("XMLParser")).toBe("xml_parser");
  });

  it("handles underscore-delimited input", () => {
    expect(toToolName("get_country_info")).toBe("get_country_info");
  });

  it("handles hyphen-delimited input", () => {
    expect(toToolName("get-country-info")).toBe("get_country_info");
  });

  it("strips non-alphanumeric characters (no word boundaries → single word)", () => {
    // "#" and "!" are not camelCase boundaries, so "Get#Country!Info" is
    // treated as one word after the split and sanitised to "getcountryinfo".
    expect(toToolName("Get#Country!Info")).toBe("getcountryinfo");
  });

  it("prefixes with underscore when result starts with digit", () => {
    expect(toToolName("123abc")).toBe("_123abc");
  });

  it("returns _op for empty string", () => {
    expect(toToolName("")).toBe("_op");
  });

  it("returns _op for string of only non-alphanumeric characters", () => {
    expect(toToolName("!!!")).toBe("_op");
  });

  it("produces output matching ^[a-z_][a-z0-9_]*$", () => {
    const result = toToolName("GetCapitalCity");
    expect(result).toMatch(/^[a-z_][a-z0-9_]*$/);
  });

  it("matches integration-standards tool name pattern ^[a-zA-Z0-9_-]{1,64}$", () => {
    const result = toToolName("GetCountryInfo");
    expect(result).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});

// ---------------------------------------------------------------------------
// toFullToolName
// ---------------------------------------------------------------------------

describe("toFullToolName", () => {
  it("combines service and operation in snake_case", () => {
    expect(toFullToolName("CountryInfoService", "GetCapitalCity")).toBe(
      "country_info_service_get_capital_city",
    );
  });

  it("matches integration-standards pattern ^[a-zA-Z0-9_-]{1,64}$", () => {
    const result = toFullToolName("Calculator", "Add");
    expect(result).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});

// ---------------------------------------------------------------------------
// deduplicateToolNames
// ---------------------------------------------------------------------------

describe("deduplicateToolNames", () => {
  it("leaves unique names unchanged", () => {
    expect(deduplicateToolNames(["a", "b", "c"])).toEqual(["a", "b", "c"]);
  });

  it("appends _2 to the second occurrence", () => {
    expect(deduplicateToolNames(["foo", "foo"])).toEqual(["foo", "foo_2"]);
  });

  it("appends _3 to the third occurrence", () => {
    expect(deduplicateToolNames(["foo", "foo", "foo"])).toEqual([
      "foo",
      "foo_2",
      "foo_3",
    ]);
  });

  it("handles multiple distinct duplicates independently", () => {
    expect(deduplicateToolNames(["a", "b", "a", "b"])).toEqual([
      "a",
      "b",
      "a_2",
      "b_2",
    ]);
  });

  it("returns empty array for empty input", () => {
    expect(deduplicateToolNames([])).toEqual([]);
  });

  it("produces all-unique output for any input", () => {
    const input = ["x", "x", "y", "x", "y"];
    const output = deduplicateToolNames(input);
    expect(new Set(output).size).toBe(output.length);
  });
});

// ---------------------------------------------------------------------------
// toKebabCase
// ---------------------------------------------------------------------------

describe("toKebabCase", () => {
  it("converts PascalCase to kebab-case", () => {
    expect(toKebabCase("GetCountryInfo")).toBe("get-country-info");
  });

  it("handles single word", () => {
    expect(toKebabCase("Add")).toBe("add");
  });

  it("handles camelCase", () => {
    expect(toKebabCase("getCapitalCity")).toBe("get-capital-city");
  });

  it("returns empty string for empty input", () => {
    expect(toKebabCase("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// toCamelCase
// ---------------------------------------------------------------------------

describe("toCamelCase", () => {
  it("converts PascalCase to camelCase", () => {
    expect(toCamelCase("GetCountryInfo")).toBe("getCountryInfo");
  });

  it("handles single word lowercased", () => {
    expect(toCamelCase("Add")).toBe("add");
  });

  it("converts underscore-delimited to camelCase", () => {
    expect(toCamelCase("get_country_info")).toBe("getCountryInfo");
  });

  it("returns empty string for empty input", () => {
    expect(toCamelCase("")).toBe("");
  });
});
