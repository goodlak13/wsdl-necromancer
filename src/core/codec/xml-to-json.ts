/**
 * xmlToJson — converts an XML string back to a JSON value using the
 * SchemaNode as the guide.
 *
 * Requirements: 3.2, 8.1
 *
 * Rules:
 * - Walks the *schema*, not the XML node tree, so it is resilient to extra
 *   wrapper elements (SOAP Envelope / Body handling is done by envelope.ts).
 * - Coerces primitive text content to the declared type (integer, number,
 *   boolean, string).
 * - Wraps a single element as an array when the schema says `kind: "array"`
 *   (the classic SOAP→JSON pitfall).
 * - Returns null for elements with xsi:nil="true".
 * - Returns null / undefined for absent optional fields.
 */

import { XMLParser } from "fast-xml-parser";
import type { SchemaNode } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// XML parser configuration
// ---------------------------------------------------------------------------

/**
 * Build an XMLParser instance configured for robust round-tripping.
 *
 * We deliberately do NOT use `preserveOrder` here because we are walking the
 * schema rather than the DOM tree, so order is provided by the schema.
 */
function makeParser(): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true, // SOAP responses use prefixed tags like <m:CapitalCityResult>
    attributeNamePrefix: "@_",
    // Parse attribute and text values as strings; we coerce types ourselves.
    parseAttributeValue: false,
    parseTagValue: false,
    // Keep the structure intact even for single-child arrays.
    isArray: () => false,
    trimValues: false,
    // Preserve CDATA.
    cdataPropName: "__cdata",
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const XSI_NIL = "@_nil"; // removeNSPrefix turns xsi:nil into nil
const XSI_NIL_ALT = "@_nil"; // some parsers flatten the prefix

function isNil(node: Record<string, unknown>): boolean {
  const v = node[XSI_NIL] ?? node[XSI_NIL_ALT];
  return v === "true" || v === true;
}

/**
 * Coerce a raw string value to the target primitive type.
 */
function coercePrimitive(
  raw: unknown,
  type: "string" | "integer" | "number" | "boolean",
): string | number | boolean | null {
  if (raw === undefined || raw === null) return null;

  const str = String(raw);

  switch (type) {
    case "integer": {
      const n = parseInt(str, 10);
      return isNaN(n) ? null : n;
    }
    case "number": {
      const n = parseFloat(str);
      return isNaN(n) ? null : n;
    }
    case "boolean":
      return str === "true" || str === "1";
    default:
      return str;
  }
}

/**
 * Extract the text content of a parsed node.
 * fast-xml-parser puts text content into `#text` when mixed with attributes.
 */
function getText(node: unknown): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string") return node;
  if (typeof node === "number" || typeof node === "boolean")
    return String(node);
  if (typeof node === "object") {
    const o = node as Record<string, unknown>;
    if ("#text" in o) return String(o["#text"] ?? "");
    if ("__cdata" in o) return String(o["__cdata"] ?? "");
  }
  return "";
}

// ---------------------------------------------------------------------------
// Core deserialiser
// ---------------------------------------------------------------------------

/**
 * Walk `schema` and extract the matching value from `node` (a parsed XML
 * element, which may be an object, string, number, or array).
 */
function deserialise(schema: SchemaNode, node: unknown): unknown {
  if (schema.kind === "unsupported") {
    // Return raw string best-effort.
    return getText(node);
  }

  if (schema.kind === "primitive") {
    // Check xsi:nil.
    if (
      node !== null &&
      node !== undefined &&
      typeof node === "object" &&
      !Array.isArray(node)
    ) {
      const o = node as Record<string, unknown>;
      if (isNil(o)) return null;
      return coercePrimitive(getText(o), schema.type);
    }
    if (node === undefined || node === null) return null;
    return coercePrimitive(getText(node), schema.type);
  }

  if (schema.kind === "array") {
    if (node === undefined || node === null) return [];
    if (typeof node !== "object") return [];

    const o = node as Record<string, unknown>;
    const raw = o[schema.itemName];

    if (raw === undefined || raw === null) return [];

    // fast-xml-parser returns either an object (single element) or an array.
    const items = Array.isArray(raw) ? raw : [raw];
    return items.map((item) => deserialise(schema.items, item));
  }

  if (schema.kind === "choice") {
    // We cannot reliably determine which branch was chosen; return raw.
    return getText(node);
  }

  if (schema.kind === "object") {
    if (node === undefined || node === null) return null;

    // An empty element (<Foo/>) parses as "" once xmlns attributes are stripped — treat it as an empty object.
    const objNode: unknown = node === "" ? {} : node;
    if (typeof objNode !== "object" || objNode === null || Array.isArray(objNode)) {
      return null;
    }

    const o = objNode as Record<string, unknown>;
    
    // Handle xsi:nil at the object level.
    if (isNil(o)) return null;

    const result: Record<string, unknown> = {};

    for (const prop of schema.properties) {
      if (prop.attribute) {
        // Attributes are stored with the @_ prefix by the parser.
        const attrKey = `@_${prop.name}`;
        const rawAttr = o[attrKey];
        if (rawAttr !== undefined) {
          if (prop.schema.kind === "primitive") {
            result[prop.name] = coercePrimitive(rawAttr, prop.schema.type);
          } else {
            result[prop.name] = String(rawAttr);
          }
        }
        continue;
      }

      const raw = o[prop.name];

      if (raw === undefined || raw === null) {
        if (prop.required) {
          // Required field absent — set default or null.
          result[prop.name] = prop.schema.kind === "array" ? [] : null;
        }
        // Optional absent fields are simply omitted.
        continue;
      }

      result[prop.name] = deserialise(prop.schema, raw);
    }

    return result;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse `xml` and extract a JSON value according to `schema`.
 *
 * The `xml` string should be a complete XML fragment whose root element
 * corresponds to the top-level value described by `schema`.
 *
 * @param schema      - SchemaNode describing the expected shape.
 * @param xml         - XML string to parse (must be well-formed).
 * @param rootElement - Name of the root element to descend into. Defaults to
 *                      the first element in the document.
 * @returns The deserialised JSON value.
 */
export function xmlToJson(
  schema: SchemaNode,
  xml: string,
  rootElement?: string,
): unknown {
  const parser = makeParser();
  const doc = parser.parse(xml) as Record<string, unknown>;

  // If rootElement is provided, descend into it; otherwise use the first key
  // that is not an XML declaration or processing instruction.
  let node: unknown;
  if (rootElement) {
    node = doc[rootElement];
  } else {
    const keys = Object.keys(doc).filter(
      (k) => !k.startsWith("?") && !k.startsWith("@"),
    );
    node = keys.length > 0 ? doc[keys[0]] : doc;
  }

  return deserialise(schema, node);
}
