/**
 * fast-check arbitraries for SchemaNode trees and matching JSON values.
 *
 * Used by PBT tests in tests/codec.pbt.test.ts (and potentially others).
 *
 * Reuse as:
 *   import { schemaNodeArb, matchingValueArb } from '../tests/arbitraries';
 */

import * as fc from "fast-check";
import type {
  SchemaNode,
  PrimitiveNode,
  ObjectNode,
  ArrayNode,
} from "@/core/ir/types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** XML NCName-safe identifiers (no colons, start with letter or underscore). */
export const xmlNameArb: fc.Arbitrary<string> = fc
  .stringMatching(/^[a-zA-Z_][a-zA-Z0-9_]{0,15}$/)
  .filter((s) => s.length > 0);

/** Namespace URI arbitrary (simple http URLs). */
export const namespaceArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.stringMatching(/^[a-z][a-z0-9]{1,8}$/),
    fc.stringMatching(/^[a-zA-Z0-9_]{1,10}$/),
  )
  .map(([host, path]) => `http://${host}.example.com/${path}`);

// ---------------------------------------------------------------------------
// PrimitiveNode arbitrary
// ---------------------------------------------------------------------------

export const primitiveNodeArb: fc.Arbitrary<PrimitiveNode> = fc.record({
  kind: fc.constant("primitive" as const),
  type: fc.constantFrom(
    "string" as const,
    "integer" as const,
    "number" as const,
    "boolean" as const,
  ),
  nullable: fc.option(fc.boolean(), { nil: undefined }),
});

// ---------------------------------------------------------------------------
// SchemaNode arbitrary (bounded depth)
// ---------------------------------------------------------------------------

/**
 * Generate a SchemaNode tree.  `maxDepth` controls recursion; at depth 0 only
 * leaf nodes (primitive, unsupported) are generated.
 */
export function schemaNodeArb(maxDepth = 3): fc.Arbitrary<SchemaNode> {
  if (maxDepth <= 0) {
    // Leaf: only primitives to keep generation simple.
    return primitiveNodeArb as fc.Arbitrary<SchemaNode>;
  }

  const childArb = schemaNodeArb(maxDepth - 1);

  const objectNodeArb: fc.Arbitrary<ObjectNode> = fc
    .array(
      fc.record({
        name: xmlNameArb,
        schema: childArb,
        required: fc.boolean(),
        attribute: fc.option(fc.boolean(), { nil: undefined }),
      }),
      { minLength: 0, maxLength: 4 },
    )
    .chain((rawProps) => {
      // Deduplicate property names.
      const seen = new Set<string>();
      const props = rawProps.filter((p) => {
        if (seen.has(p.name)) return false;
        seen.add(p.name);
        return true;
      });
      return fc.constant({
        kind: "object" as const,
        properties: props,
        nullable: undefined as boolean | undefined,
      });
    });

  const arrayNodeArb: fc.Arbitrary<ArrayNode> = fc
    .tuple(childArb, xmlNameArb)
    .map(([items, itemName]) => ({
      kind: "array" as const,
      items,
      itemName,
    }));

  return fc.oneof(
    { arbitrary: primitiveNodeArb as fc.Arbitrary<SchemaNode>, weight: 4 },
    { arbitrary: objectNodeArb as fc.Arbitrary<SchemaNode>, weight: 2 },
    { arbitrary: arrayNodeArb as fc.Arbitrary<SchemaNode>, weight: 2 },
  );
}

// ---------------------------------------------------------------------------
// Matching value arbitrary
// ---------------------------------------------------------------------------

/**
 * Given a SchemaNode, produce a fast-check Arbitrary that generates a JSON
 * value that is valid against that schema.
 */
export function matchingValueArb(schema: SchemaNode): fc.Arbitrary<unknown> {
  switch (schema.kind) {
    case "primitive": {
      const base = (() => {
        switch (schema.type) {
          case "string":
            // Allow full unicode including XML-special characters.
            return fc.string({ minLength: 0, maxLength: 40 });
          case "integer":
            return fc.integer({ min: -1_000_000, max: 1_000_000 });
          case "number":
            return fc.double({
              noNaN: true,
              noDefaultInfinity: true,
              min: -1e9,
              max: 1e9,
            });
          case "boolean":
            return fc.boolean();
        }
      })();
      if (schema.nullable) {
        return fc.oneof(base, fc.constant(null));
      }
      return base;
    }

    case "object": {
      if (schema.properties.length === 0) {
        return fc.constant({});
      }
      // Build an object whose keys match the schema's properties.
      const propArbs: Array<fc.Arbitrary<[string, unknown]>> =
        schema.properties
          // Skip attribute properties for simplicity in round-trip tests
          // (attributes are on the wrapper element and may not survive a
          // rootElement-agnostic parse).
          .filter((p) => !p.attribute)
          .map((prop) => {
            const valueArb = matchingValueArb(prop.schema);
            if (!prop.required) {
              // Optional: may be absent or present.
              return fc
                .oneof(valueArb, fc.constant(undefined))
                .map((v) => [prop.name, v] as [string, unknown]);
            }
            return valueArb.map(
              (v) => [prop.name, v] as [string, unknown],
            );
          });

      return fc
        .tuple(...(propArbs as [fc.Arbitrary<[string, unknown]>]))
        .map((entries) => {
          const obj: Record<string, unknown> = {};
          for (const [k, v] of entries) {
            if (v !== undefined) obj[k] = v;
          }
          return obj;
        });
    }

    case "array": {
      return fc.array(matchingValueArb(schema.items), {
        minLength: 0,
        maxLength: 5,
      });
    }

    case "choice": {
      if (schema.options.length === 0) return fc.constant(null);
      // Pick the first option (choice serialisation is best-effort anyway).
      return matchingValueArb(schema.options[0]);
    }

    case "unsupported":
      return fc.constant(null);
  }
}

// ---------------------------------------------------------------------------
// Paired arbitrary: (schema, value)
// ---------------------------------------------------------------------------

/**
 * Generates a `[SchemaNode, value]` pair where `value` is always compatible
 * with `SchemaNode`.
 */
export function schemaWithValueArb(
  maxDepth = 2,
): fc.Arbitrary<[SchemaNode, unknown]> {
  return schemaNodeArb(maxDepth).chain((schema) =>
    matchingValueArb(schema).map((value) => [schema, value] as [SchemaNode, unknown]),
  );
}

// ---------------------------------------------------------------------------
// String with XML-special characters arbitrary
// ---------------------------------------------------------------------------

/**
 * Generates strings that include XML special characters: `<`, `>`, `&`, `"`,
 * `'`, and also emoji and other unicode to exercise escaping thoroughly.
 */
export const xmlSpecialStringArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.string({ minLength: 0, maxLength: 20 }),
    fc.constantFrom("<", ">", "&", '"', "'", "]]>", "🎃", "☠️", "\u00A0"),
    fc.string({ minLength: 0, maxLength: 20 }),
  )
  .map(([a, special, b]) => `${a}${special}${b}`);
