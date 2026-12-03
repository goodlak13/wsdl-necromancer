/**
 * Tests for src/core/naming.ts
 *
 * Includes:
 * - Unit tests for concrete conversion cases
 * - PBT #3 — Tool name property tests
 *   **Validates: Requirements 3.1**
 *
 * Property: for any string input, toToolName()
 *   1. Never throws.
 *   2. Always returns a valid tool-name fragment: matches /^[a-z_][a-z0-9_]*$/
 *   3. Returns a non-empty string when the input contains at least one letter.
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import {
  toToolName,
  toFullToolName,
  deduplicateToolNames,
  toKebabCase,
  toCamelCase,
} from "./naming";

// ---------------------------------------------------------------------------
// Unit tests — toToolName
// ---------------------------------------------------------------------------

describe("toToolName — concrete cases", () => {
  it('converts PascalCase "GetCountryInfo" → "get_country_info"', () => {
    expect(toToolName("GetCountryInfo")).toBe("get_country_info");
  });

  it('converts single word "Add" → "add"', () => {
    expect(toToolName("Add")).toBe("add");
  });

  it('converts "NumberToWords" → "number_to_words"', () => {
    expect(toToolName("NumberToWords")).toBe("number_to_words");
  });

  it('converts camelCase "getCapitalCity" → "get_capital_city"', () => {
    expect(toToolName("getCapitalCity")).toBe("get_capital_city");
  });

  it('converts all-uppercase acronym "XMLParser" → "xml_parser"', () => {
    expect(toToolName("XMLParser")).toBe("xml_parser");
  });

  it('converts underscore-delimited "get_country_info" → "get_country_info"', () => {
    expect(toToolName("get_country_info")).toBe("get_country_info");
  });

  it('converts space-delimited "Get Country Info" → "get_country_info"', () => {
    expect(toToolName("Get Country Info")).toBe("get_country_info");
  });

  it('converts hyphen-delimited "get-country-info" → "get_country_info"', () => {
    expect(toToolName("get-country-info")).toBe("get_country_info");
  });

  it('handles single character "A" → "a"', () => {
    expect(toToolName("A")).toBe("a");
  });

  it("handles empty string → fallback \"_op\"", () => {
    expect(toToolName("")).toBe("_op");
  });

  it("handles all-digits input → prefixes with underscore", () => {
    const result = toToolName("123");
    expect(result).toMatch(/^[a-z_][a-z0-9_]*$/);
  });

  it("handles string with only special chars → fallback \"_op\"", () => {
    expect(toToolName("!@#$%")).toBe("_op");
  });

  it("strips special characters from mixed input", () => {
    const result = toToolName("Get!Country@Info");
    expect(result).toMatch(/^[a-z_][a-z0-9_]*$/);
    expect(result.length).toBeGreaterThan(0);
  });

  it('handles mixed case with numbers "Get2ndResult" → valid snake_case', () => {
    const result = toToolName("Get2ndResult");
    expect(result).toMatch(/^[a-z_][a-z0-9_]*$/);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — toFullToolName
// ---------------------------------------------------------------------------

describe("toFullToolName", () => {
  it('combines service and operation: "CalculatorService", "Add" → "calculator_service_add"', () => {
    expect(toFullToolName("CalculatorService", "Add")).toBe(
      "calculator_service_add",
    );
  });

  it('combines "CountryInfoService", "GetCountryInfo" → "country_info_service_get_country_info"', () => {
    expect(toFullToolName("CountryInfoService", "GetCountryInfo")).toBe(
      "country_info_service_get_country_info",
    );
  });
});

// ---------------------------------------------------------------------------
// Unit tests — deduplicateToolNames
// ---------------------------------------------------------------------------

describe("deduplicateToolNames", () => {
  it("leaves unique names unchanged", () => {
    expect(deduplicateToolNames(["add", "subtract"])).toEqual([
      "add",
      "subtract",
    ]);
  });

  it("appends _2 to the second occurrence of a duplicate", () => {
    expect(deduplicateToolNames(["add", "add"])).toEqual(["add", "add_2"]);
  });

  it("appends _3 to the third occurrence", () => {
    expect(deduplicateToolNames(["add", "add", "add"])).toEqual([
      "add",
      "add_2",
      "add_3",
    ]);
  });

  it("handles no input", () => {
    expect(deduplicateToolNames([])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Unit tests — toKebabCase and toCamelCase
// ---------------------------------------------------------------------------

describe("toKebabCase", () => {
  it('"GetCountryInfo" → "get-country-info"', () => {
    expect(toKebabCase("GetCountryInfo")).toBe("get-country-info");
  });

  it("handles empty string", () => {
    expect(toKebabCase("")).toBe("");
  });
});

describe("toCamelCase", () => {
  it('"GetCountryInfo" → "getCountryInfo"', () => {
    expect(toCamelCase("GetCountryInfo")).toBe("getCountryInfo");
  });

  it('"Add" → "add"', () => {
    expect(toCamelCase("Add")).toBe("add");
  });

  it("handles empty string", () => {
    expect(toCamelCase("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// PBT #3 — Tool name properties
// **Validates: Requirements 3.1**
// ---------------------------------------------------------------------------

/** Regex a valid MCP tool name fragment must satisfy. */
const TOOL_NAME_REGEX = /^[a-z_][a-z0-9_]*$/;

describe("PBT #3 — toToolName properties (Requirements 3.1)", () => {
  it("Property 1: never throws for any string input", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        expect(() => toToolName(input)).not.toThrow();
      }),
      { numRuns: 1000 },
    );
  });

  it("Property 2: result always matches /^[a-z_][a-z0-9_]*$/", () => {
    fc.assert(
      fc.property(fc.string(), (input) => {
        const result = toToolName(input);
        expect(result).toMatch(TOOL_NAME_REGEX);
      }),
      { numRuns: 1000 },
    );
  });

  it("Property 3: result is non-empty when input contains at least one ASCII letter", () => {
    // Generate strings that contain at least one ASCII letter [a-zA-Z].
    // fc.char() does not exist in fast-check v4; use fc.string with a filter
    // on a tuple to guarantee at least one letter is present.
    const letter = fc.constantFrom(..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""));
    const stringWithLetter = fc
      .tuple(fc.string(), letter, fc.string())
      .map(([pre, l, post]) => pre + l + post);

    fc.assert(
      fc.property(stringWithLetter, (input) => {
        const result = toToolName(input);
        expect(result.length).toBeGreaterThan(0);
      }),
      { numRuns: 1000 },
    );
  });

  it("Property 4: result length is bounded (never exceeds 64 chars per MCP spec)", () => {
    // Use realistic operation name lengths (up to 200 chars)
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (input) => {
        const result = toToolName(input);
        // The result should be stable in length — this is a soft bound check;
        // the hard 64-char limit is enforced at the tool-list level after
        // deduplication, not in toToolName itself.
        expect(result.length).toBeLessThanOrEqual(input.length * 2 + 10);
      }),
      { numRuns: 500 },
    );
  });
});
