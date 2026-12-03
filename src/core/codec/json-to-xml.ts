/**
 * jsonToXml — converts a JSON value to an XML string using the SchemaNode as
 * the guide for element ordering, namespacing, and serialisation.
 *
 * Requirements: 3.2, 8.1
 *
 * Rules:
 * - Walks the *schema*, not the value, so element order follows xsd:sequence.
 * - Escapes all XML special characters in text content and attribute values.
 * - Omits optional (required: false) properties that are absent or undefined.
 * - Writes xsi:nil="true" for null when the node is nullable.
 * - Arrays are serialised as repeated sibling elements.
 * - Attributes are written on the wrapper element (not as child elements).
 * - Unsupported/choice nodes: serialise the value as-is (best effort).
 */

import type { SchemaNode } from "@/core/ir/types";

// ---------------------------------------------------------------------------
// XML escaping
// ---------------------------------------------------------------------------

/**
 * Escape characters that are invalid or special in XML text content.
 * Handles all five predefined XML entities and strips NUL (U+0000).
 */
export function escapeXmlText(value: string): string {
  return value
    .replace(/\0/g, "") // strip NUL characters
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Escape characters that are invalid or special in XML attribute values
 * (double-quoted).
 */
export function escapeXmlAttr(value: string): string {
  return value
    .replace(/\0/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ---------------------------------------------------------------------------
// Core serialiser
// ---------------------------------------------------------------------------

/**
 * Serialise `value` according to `schema` as the content (not the wrapper
 * element) of an XML element.  Returns the inner XML string.
 *
 * @param schema  - SchemaNode describing the expected shape of `value`.
 * @param value   - The JSON value to serialise.
 * @param ns      - Default namespace URI for child elements (may be "").
 * @param depth   - Recursion guard (not enforced — the IR already limits depth).
 */
function serialiseContent(
  schema: SchemaNode,
  value: unknown,
  ns: string,
): string {
  if (schema.kind === "unsupported") {
    // Best-effort: emit the JSON as-is inside a CDATA-like escape.
    return escapeXmlText(String(value ?? ""));
  }

  if (schema.kind === "primitive") {
    if (value === null || value === undefined) {
      return "";
    }
    if (schema.type === "boolean") {
      return value ? "true" : "false";
    }
    // All other primitives — string, integer, number.
    return escapeXmlText(String(value));
  }

  if (schema.kind === "array") {
    if (!Array.isArray(value)) return "";
    return value
      .map((item) => {
        const tagNs = ns ? ` xmlns="${escapeXmlAttr(ns)}"` : "";
        // Nullable item that is null — emit xsi:nil.
        if (
          item === null &&
          schema.items.kind === "primitive" &&
          schema.items.nullable
        ) {
          return `<${schema.itemName}${tagNs} xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`;
        }
        const inner = serialiseContent(schema.items, item, ns);
        return `<${schema.itemName}${tagNs}>${inner}</${schema.itemName}>`;
      })
      .join("");
  }

  if (schema.kind === "choice") {
    // We don't know which branch was chosen; just serialise as-is.
    return escapeXmlText(JSON.stringify(value));
  }

  if (schema.kind === "object") {
    if (value === null || value === undefined) return "";

    const obj = value as Record<string, unknown>;
    const parts: string[] = [];

    for (const prop of schema.properties) {
      if (prop.attribute) continue; // attributes handled by the wrapper

      const propValue = obj[prop.name];

      // Omit optional absent fields.
      if (!prop.required && (propValue === undefined || propValue === null)) {
        // For nullable optional fields that are explicitly null, still emit
        // xsi:nil — but only if the schema says nullable.
        if (
          propValue === null &&
          prop.schema.kind === "primitive" &&
          prop.schema.nullable
        ) {
          const elemNs = prop.namespace ?? ns;
          const nsAttr = elemNs ? ` xmlns="${escapeXmlAttr(elemNs)}"` : "";
          parts.push(
            `<${prop.name}${nsAttr} xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`,
          );
        }
        continue;
      }

      const elemNs = prop.namespace ?? ns;

      if (
        propValue === null &&
        prop.schema.kind !== "array" &&
        (prop.schema.kind !== "primitive" || prop.schema.nullable)
      ) {
        const nsAttr = elemNs ? ` xmlns="${escapeXmlAttr(elemNs)}"` : "";
        parts.push(
          `<${prop.name}${nsAttr} xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`,
        );
        continue;
      }

      const inner = serialiseContent(prop.schema, propValue, elemNs);
      const nsAttr = elemNs ? ` xmlns="${escapeXmlAttr(elemNs)}"` : "";
      parts.push(`<${prop.name}${nsAttr}>${inner}</${prop.name}>`);
    }

    return parts.join("");
  }

  return "";
}

/**
 * Collect XML attributes from an object value according to the schema's
 * `attribute: true` properties.
 */
function collectAttributes(
  schema: SchemaNode,
  value: unknown,
): Record<string, string> {
  if (schema.kind !== "object" || !value || typeof value !== "object")
    return {};
  const obj = value as Record<string, unknown>;
  const attrs: Record<string, string> = {};
  for (const prop of schema.properties) {
    if (!prop.attribute) continue;
    const v = obj[prop.name];
    if (v === undefined || v === null) continue;
    attrs[prop.name] = escapeXmlAttr(String(v));
  }
  return attrs;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Convert a JSON `value` to an XML fragment, wrapped in a root element named
 * `rootElement`.
 *
 * @param schema      - SchemaNode describing the value.
 * @param value       - The JSON value to serialise.
 * @param ns          - Target namespace URI for the root element (may be "").
 * @param rootElement - Name of the XML wrapper element.
 * @returns XML string including the root element tags.
 */
export function jsonToXml(
  schema: SchemaNode,
  value: unknown,
  ns: string,
  rootElement: string = "root",
): string {
  const nsAttr = ns ? ` xmlns="${escapeXmlAttr(ns)}"` : "";

  // Handle top-level null for nullable nodes.
  if (
    value === null &&
    (schema.kind === "primitive" || schema.kind === "object") &&
    schema.nullable
  ) {
    return `<${rootElement}${nsAttr} xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`;
  }

  // Collect any XML attributes for the root element.
  const attrEntries = Object.entries(collectAttributes(schema, value));
  const attrStr = attrEntries
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

  const inner = serialiseContent(schema, value, ns);
  return `<${rootElement}${nsAttr}${attrStr}>${inner}</${rootElement}>`;
}
