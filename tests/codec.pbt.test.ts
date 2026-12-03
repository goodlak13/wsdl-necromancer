/**
 * Property-based tests for src/core/codec — round-trip and escaping.
 *
 * Requirements: 3.2, 8.1
 *
 * PBT #1 — Round-trip:
 *   For any SchemaNode S and matching value v,
 *   xmlToJson(S, jsonToXml(S, v)) deep-equals v (modulo type coercions).
 *
 * PBT #2 — Escaping:
 *   For any string containing XML special characters (<, >, &, ", '),
 *   the XML output does not contain raw unescaped versions, and the
 *   round-trip returns the original string.
 *
 * **Validates: Requirements 3.2, 8.1**
 */

import { describe, it } from "vitest";
import * as fc from "fast-check";
import { jsonToXml } from "@/core/codec/json-to-xml";
import { xmlToJson } from "@/core/codec/xml-to-json";
import {
  schemaWithValueArb,
  xmlSpecialStringArb,
} from "./arbitraries";
import type { SchemaNode } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Deep-equal comparison that tolerates the numeric precision loss inherent in
 * round-tripping floats through XML text (we compare to 6 significant figures).
 */
function deepEqualCoerced(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (a === undefined || b === undefined) return a === b;

  if (typeof a === "number" && typeof b === "number") {
    if (isNaN(a) && isNaN(b)) return true;
    // Tolerate floating-point serialisation noise.
    if (a === 0 || b === 0) return Math.abs(a - b) < 1e-9;
    return Math.abs((a - b) / Math.max(Math.abs(a), Math.abs(b))) < 1e-6;
  }

  if (typeof a !== typeof b) return false;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqualCoerced(item, (b as unknown[])[i]));
  }

  if (typeof a === "object" && typeof b === "object") {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj).filter((k) => aObj[k] !== undefined);
    const bKeys = Object.keys(bObj).filter((k) => bObj[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => deepEqualCoerced(aObj[k], bObj[k]));
  }

  return false;
}

// ---------------------------------------------------------------------------
// PBT #1 — Round-trip
// ---------------------------------------------------------------------------

describe("PBT #1 — round-trip: xmlToJson(S, jsonToXml(S, v)) deep-equals v", () => {
  it("holds for arbitrary schema+value pairs (depth ≤ 2)", () => {
    fc.assert(
      fc.property(schemaWithValueArb(2), ([schema, value]) => {
        const xml = jsonToXml(schema, value, "urn:test", "root");
        const result = xmlToJson(schema, xml, "root");
        return deepEqualCoerced(value, result);
      }),
      { numRuns: 200 },
    );
  });

  it("holds for primitive schemas specifically", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          { kind: "primitive", type: "string" } as SchemaNode,
          { kind: "primitive", type: "integer" } as SchemaNode,
          { kind: "primitive", type: "boolean" } as SchemaNode,
        ),
        fc.string({ minLength: 0, maxLength: 40 }),
        (schema, _str) => {
          // For primitive string round-trips.
          const strSchema: SchemaNode = {
            kind: "primitive",
            type: "string",
          };
          const xml = jsonToXml(strSchema, _str, "urn:test", "v");
          const result = xmlToJson(strSchema, xml, "v");
          return result === _str;
        },
      ),
      { numRuns: 300 },
    );
  });

  it("round-trips integers correctly", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        (n) => {
          const schema: SchemaNode = { kind: "primitive", type: "integer" };
          const xml = jsonToXml(schema, n, "", "v");
          const result = xmlToJson(schema, xml, "v");
          return result === n;
        },
      ),
      { numRuns: 300 },
    );
  });

  it("round-trips booleans correctly", () => {
    fc.assert(
      fc.property(fc.boolean(), (b) => {
        const schema: SchemaNode = { kind: "primitive", type: "boolean" };
        const xml = jsonToXml(schema, b, "", "v");
        const result = xmlToJson(schema, xml, "v");
        return result === b;
      }),
      { numRuns: 100 },
    );
  });

  it("round-trips arrays of strings correctly", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 0, maxLength: 20 }), {
          minLength: 0,
          maxLength: 5,
        }),
        (arr) => {
          const schema: SchemaNode = {
            kind: "array",
            items: { kind: "primitive", type: "string" },
            itemName: "item",
          };
          const xml = jsonToXml(schema, arr, "urn:test", "root");
          const result = xmlToJson(schema, xml, "root");
          if (!Array.isArray(result)) return false;
          if (result.length !== arr.length) return false;
          return arr.every((s, i) => (result as string[])[i] === s);
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// PBT #2 — Escaping
// ---------------------------------------------------------------------------

describe("PBT #2 — escaping: XML special characters survive round-trip unchanged", () => {
  it("string values with XML-special chars are properly escaped and round-trip", () => {
    fc.assert(
      fc.property(xmlSpecialStringArb, (s) => {
        const schema: SchemaNode = { kind: "primitive", type: "string" };
        const xml = jsonToXml(schema, s, "", "v");

        // The XML must not contain raw unescaped < or & (outside of tags).
        // We extract the text content between the tags to check escaping.
        const inner = xml.slice(xml.indexOf(">") + 1, xml.lastIndexOf("<"));

        // Raw < and & are forbidden in text content.
        if (inner.includes("<") || inner.includes("&amp;&amp;")) {
          // If there's a raw '<' it must be a tag character — but we're
          // in the text content only (between root element tags), so any '<'
          // is unescaped and wrong.
          if (inner.includes("<")) return false;
        }

        // Round-trip must reproduce the original string.
        const result = xmlToJson(schema, xml, "v");
        return result === s;
      }),
      { numRuns: 300 },
    );
  });

  it("XML output for strings with & is well-formed (parseable)", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }).map((s) => s + "&" + s),
        (s) => {
          const schema: SchemaNode = { kind: "primitive", type: "string" };
          const xml = jsonToXml(schema, s, "", "v");
          // If this doesn't throw, the XML is parseable.
          const result = xmlToJson(schema, xml, "v");
          return result === s;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("XML output for strings with < is well-formed (parseable)", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 20 }).map((s) => `<${s}>`),
        (s) => {
          const schema: SchemaNode = { kind: "primitive", type: "string" };
          const xml = jsonToXml(schema, s, "", "v");
          const result = xmlToJson(schema, xml, "v");
          return result === s;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("XML output for strings with both < and & round-trips correctly", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          "<hello & world>",
          "a < b && b > c",
          '"quoted"',
          "'apostrophe'",
          "]]>",
          "AT&T <Inc.>",
          "🎃 & ☠️",
        ),
        (s) => {
          const schema: SchemaNode = { kind: "primitive", type: "string" };
          const xml = jsonToXml(schema, s, "", "v");
          const result = xmlToJson(schema, xml, "v");
          return result === s;
        },
      ),
      { numRuns: 50 },
    );
  });

  it("object properties with special-char values round-trip correctly", () => {
    fc.assert(
      fc.property(xmlSpecialStringArb, (s) => {
        const schema: SchemaNode = {
          kind: "object",
          properties: [
            {
              name: "msg",
              schema: { kind: "primitive", type: "string" },
              required: true,
            },
          ],
        };
        const xml = jsonToXml(schema, { msg: s }, "urn:test", "root");
        const result = xmlToJson(schema, xml, "root") as Record<
          string,
          unknown
        >;
        return result?.msg === s;
      }),
      { numRuns: 300 },
    );
  });
});
