/**
 * WSDL 1.1 parser — converts a WSDL document into the validated IR.
 *
 * Requirements: 2.1, 2.2, 2.4, 1.5
 *
 * Design decisions:
 * - Uses fast-xml-parser with ignoreAttributes:false in attribute-first mode
 *   (preserveOrder:false).  The preserveOrder mode is reserved for envelope
 *   building (codec layer), not here.
 * - Namespace prefixes (xs:, xsd:, s:, …) vary across WSDLs; we resolve them
 *   from the document root declarations rather than hard-coding.
 * - Cycle detection: a type seen in its own resolution path becomes
 *   { kind:'unsupported', reason:'recursive type' } after depth 8.
 * - Unsupported XSD constructs yield { kind:'unsupported', reason:'...' }
 *   rather than a thrown error (Requirement 2.2).
 * - Operations are sorted by name for determinism (Requirement 2.4).
 * - Fatal errors (no wsdl:service, etc.) are thrown as WsdlParseError (Req 1.5).
 */

import { XMLParser } from "fast-xml-parser";
import { createHash } from "crypto";
import {
  ServiceIRSchema,
  type ServiceIR,
  type OperationIR,
  type ElementRef,
  type SchemaNode,
  type ObjectProperty,
} from "../ir/types";

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export type WsdlParseErrorCode =
  | "NOT_WSDL"
  | "NO_SERVICE"
  | "NO_BINDING"
  | "NO_PORT_TYPE"
  | "NO_ENDPOINT"
  | "PARSE_FAILED";

export class WsdlParseError extends Error {
  constructor(
    public readonly code: WsdlParseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WsdlParseError";
  }
}

// ---------------------------------------------------------------------------
// Generator version (bumped on breaking IR changes)
// ---------------------------------------------------------------------------

export const GENERATOR_VERSION = "1.0.0";

// ---------------------------------------------------------------------------
// Well-known namespace URIs
// ---------------------------------------------------------------------------

const NS_WSDL = "http://schemas.xmlsoap.org/wsdl/";
const NS_XSD = "http://www.w3.org/2001/XMLSchema";
const NS_SOAP11 = "http://schemas.xmlsoap.org/wsdl/soap/";
const NS_SOAP12 = "http://schemas.xmlsoap.org/wsdl/soap12/";

// ---------------------------------------------------------------------------
// Internal parsed-XML helpers
// ---------------------------------------------------------------------------

// fast-xml-parser returns attribute keys with the prefix we set.
const ATTR_PREFIX = "@_";

function attr(node: Record<string, unknown>, name: string): string {
  return (node[`${ATTR_PREFIX}${name}`] as string | undefined) ?? "";
}

function attrOpt(
  node: Record<string, unknown>,
  name: string,
): string | undefined {
  const v = node[`${ATTR_PREFIX}${name}`] as string | undefined;
  return v === undefined || v === "" ? undefined : v;
}

// Collect all child elements with a given local name, namespace-aware.
// When the WSDL uses the default namespace xmlns="http://schemas.xmlsoap.org/wsdl/"
// fast-xml-parser stores them without a prefix; when it uses xmlns:wsdl=... they
// come through with the prefix.  We handle both by looking up the prefix
// that maps to the target namespace.
function children(
  parent: Record<string, unknown>,
  localName: string,
  nsPrefixes: string[],
): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  for (const prefix of nsPrefixes) {
    const key = prefix ? `${prefix}:${localName}` : localName;
    const val = parent[key];
    if (Array.isArray(val)) {
      result.push(...(val as Array<Record<string, unknown>>));
    } else if (val && typeof val === "object") {
      result.push(val as Record<string, unknown>);
    }
  }
  return result;
}

function firstChild(
  parent: Record<string, unknown>,
  localName: string,
  nsPrefixes: string[],
): Record<string, unknown> | undefined {
  return children(parent, localName, nsPrefixes)[0];
}

// ---------------------------------------------------------------------------
// Namespace prefix resolver
// ---------------------------------------------------------------------------

/**
 * Walk a parsed XML node and collect all xmlns:prefix → URI mappings.
 * fast-xml-parser exposes them as @_xmlns:prefix attributes.
 */
function collectNamespaces(
  node: Record<string, unknown>,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith(`${ATTR_PREFIX}xmlns:`)) {
      const prefix = k.slice(`${ATTR_PREFIX}xmlns:`.length);
      map.set(prefix, v as string);
    } else if (k === `${ATTR_PREFIX}xmlns`) {
      map.set("", v as string); // default namespace
    }
  }
  return map;
}

/**
 * Given a URI, return all prefixes in the map that resolve to it.
 * Most commonly returns one item; can be empty.
 */
function prefixesForNs(nsMap: Map<string, string>, uri: string): string[] {
  const result: string[] = [];
  for (const [prefix, u] of Array.from(nsMap)) {
    if (u === uri) result.push(prefix);
  }
  return result;
}

// ---------------------------------------------------------------------------
// XSD type name → IR SchemaNode
// ---------------------------------------------------------------------------

/** Primitive XSD type to IR type mapping. */
const XSD_PRIMITIVE_MAP: Record<
  string,
  { type: "string" | "integer" | "number" | "boolean"; format?: string }
> = {
  string: { type: "string" },
  normalizedString: { type: "string" },
  token: { type: "string" },
  language: { type: "string" },
  Name: { type: "string" },
  NCName: { type: "string" },
  anyURI: { type: "string", format: "uri" },
  anyType: { type: "string" },
  base64Binary: { type: "string", format: "byte" },
  hexBinary: { type: "string" },
  date: { type: "string", format: "date" },
  dateTime: { type: "string", format: "date-time" },
  time: { type: "string", format: "time" },
  duration: { type: "string", format: "duration" },
  gYear: { type: "string" },
  gYearMonth: { type: "string" },
  gMonth: { type: "string" },
  gMonthDay: { type: "string" },
  gDay: { type: "string" },
  boolean: { type: "boolean" },
  decimal: { type: "number" },
  float: { type: "number", format: "float" },
  double: { type: "number", format: "double" },
  integer: { type: "integer" },
  nonNegativeInteger: { type: "integer" },
  nonPositiveInteger: { type: "integer" },
  positiveInteger: { type: "integer" },
  negativeInteger: { type: "integer" },
  long: { type: "integer", format: "int64" },
  int: { type: "integer", format: "int32" },
  short: { type: "integer", format: "int16" },
  byte: { type: "integer", format: "int8" },
  unsignedLong: { type: "integer", format: "int64" },
  unsignedInt: { type: "integer", format: "int32" },
  unsignedShort: { type: "integer", format: "int16" },
  unsignedByte: { type: "integer", format: "int8" },
};

// ---------------------------------------------------------------------------
// Parser context — shared state threaded through resolution
// ---------------------------------------------------------------------------

interface ParserContext {
  /** Namespace map from the root definitions element. */
  nsMap: Map<string, string>;
  /** Prefixes that map to the WSDL namespace. */
  wsdlPrefixes: string[];
  /** Prefixes that map to any XSD namespace. */
  xsdPrefixes: string[];
  /** targetNamespace of the XSD schema block(s). */
  targetNamespace: string;
  /** Named complex/simple types: localName → parsed element node. */
  namedTypes: Map<string, Record<string, unknown>>;
  /** Global elements: localName → parsed element node. */
  globalElements: Map<string, Record<string, unknown>>;
  /** Currently-resolving type names (cycle detection). */
  resolvingStack: Set<string>;
}

// ---------------------------------------------------------------------------
// XSD type/element resolution
// ---------------------------------------------------------------------------

const MAX_DEPTH = 8;

/**
 * Strip a namespace prefix from a QName and return only the local part.
 * e.g. "tns:Foo" → "Foo", "xs:string" → "string", "Foo" → "Foo"
 */
function localName(qname: string): string {
  const idx = qname.indexOf(":");
  return idx >= 0 ? qname.slice(idx + 1) : qname;
}

/**
 * Given the prefix of a QName, resolve it to a URI using the context nsMap.
 */
function resolvePrefix(
  prefix: string,
  nsMap: Map<string, string>,
): string {
  return nsMap.get(prefix) ?? "";
}

/**
 * Returns the namespace URI for a QName like "tns:Foo" or just "Foo".
 */
function qnameNs(qname: string, nsMap: Map<string, string>): string {
  const idx = qname.indexOf(":");
  if (idx < 0) return nsMap.get("") ?? "";
  return resolvePrefix(qname.slice(0, idx), nsMap);
}

/**
 * Is this QName an XSD built-in type?
 */
function isXsdType(qname: string, ctx: ParserContext): boolean {
  if (!qname) return false;
  const idx = qname.indexOf(":");
  if (idx < 0) return false;
  const prefix = qname.slice(0, idx);
  const ns = ctx.nsMap.get(prefix) ?? "";
  return ns === NS_XSD;
}

/**
 * Resolve an XSD built-in type name to a SchemaNode, or return undefined.
 */
function resolveBuiltin(typeName: string): SchemaNode | undefined {
  const local = localName(typeName);
  const p = XSD_PRIMITIVE_MAP[local];
  if (!p) return undefined;
  const node: SchemaNode = { kind: "primitive", type: p.type };
  if (p.format) (node as { format?: string }).format = p.format;
  return node;
}

/**
 * Resolve a type reference QName to a SchemaNode.
 * Returns an unsupported node rather than throwing on unknowns.
 */
function resolveTypeRef(
  typeQname: string,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  if (depth > MAX_DEPTH) {
    return { kind: "unsupported", reason: "max resolution depth exceeded" };
  }

  if (isXsdType(typeQname, ctx)) {
    return resolveBuiltin(typeQname) ?? { kind: "unsupported", reason: `unknown XSD type: ${typeQname}` };
  }

  const local = localName(typeQname);

  // Cycle detection
  if (ctx.resolvingStack.has(local)) {
    return { kind: "unsupported", reason: "recursive type" };
  }

  const typeDef = ctx.namedTypes.get(local);
  if (!typeDef) {
    return {
      kind: "unsupported",
      reason: `unknown type: ${typeQname}`,
    };
  }

  ctx.resolvingStack.add(local);
  const result = resolveComplexOrSimpleType(typeDef, ctx, depth + 1);
  ctx.resolvingStack.delete(local);
  return result;
}

/**
 * Resolve a complexType or simpleType element node to a SchemaNode.
 */
function resolveComplexOrSimpleType(
  typeDef: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  if (depth > MAX_DEPTH) {
    return { kind: "unsupported", reason: "max resolution depth exceeded" };
  }

  // simpleType with restriction (enums)
  const restrictionNode = findXsdChild(typeDef, "restriction", ctx);
  if (restrictionNode) {
    return resolveRestriction(restrictionNode, ctx, depth);
  }

  // complexType with sequence
  const sequenceNode = findXsdChild(typeDef, "sequence", ctx);
  if (sequenceNode) {
    return resolveSequence(sequenceNode, ctx, depth);
  }

  // complexType with all
  const allNode = findXsdChild(typeDef, "all", ctx);
  if (allNode) {
    return resolveAll(allNode, ctx, depth);
  }

  // complexType with choice
  const choiceNode = findXsdChild(typeDef, "choice", ctx);
  if (choiceNode) {
    return resolveChoice(choiceNode, ctx, depth);
  }

  // complexContent with extension/restriction
  const complexContentNode = findXsdChild(typeDef, "complexContent", ctx);
  if (complexContentNode) {
    return resolveComplexContent(complexContentNode, ctx, depth);
  }

  // simpleContent with extension/restriction
  const simpleContentNode = findXsdChild(typeDef, "simpleContent", ctx);
  if (simpleContentNode) {
    return resolveSimpleContent(simpleContentNode, ctx, depth);
  }

  // Empty complexType → empty object
  return { kind: "object", properties: [] };
}

function resolveRestriction(
  node: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const baseQname = attr(node, "base");
  const enumerations = findXsdChildren(node, "enumeration", ctx);

  if (enumerations.length > 0) {
    const values = enumerations
      .map((e) => attr(e, "value"))
      .filter((v) => v !== "");
    // Base may be a string type
    const base = baseQname ? resolveTypeRef(baseQname, ctx, depth + 1) : ({ kind: "primitive", type: "string" } as SchemaNode);
    if (base.kind === "primitive" && base.type === "string") {
      return { kind: "primitive", type: "string", enum: values };
    }
    return { kind: "primitive", type: "string", enum: values };
  }

  if (baseQname) {
    return resolveTypeRef(baseQname, ctx, depth + 1);
  }

  return { kind: "unsupported", reason: "restriction with no base or enumerations" };
}

function resolveSequence(
  seq: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const elementNodes = findXsdChildren(seq, "element", ctx);

  if (elementNodes.length === 0) {
    return { kind: "object", properties: [] };
  }

  // Array detection: single element with maxOccurs="unbounded" (or > 1)
  if (elementNodes.length === 1) {
    const el = elementNodes[0];
    const maxOccurs = attr(el, "maxOccurs");
    if (maxOccurs === "unbounded" || (Number(maxOccurs) > 1)) {
      return resolveElementAsArray(el, ctx, depth);
    }
  }

  const properties: ObjectProperty[] = [];
  for (const el of elementNodes) {
    const prop = resolveElementAsProperty(el, ctx, depth);
    if (prop) properties.push(prop);
  }
  return { kind: "object", properties };
}

function resolveAll(
  allNode: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  // xs:all behaves like a sequence but all elements are optional
  const elementNodes = findXsdChildren(allNode, "element", ctx);
  const properties: ObjectProperty[] = [];
  for (const el of elementNodes) {
    const prop = resolveElementAsProperty(el, ctx, depth);
    if (prop) {
      properties.push({ ...prop, required: false });
    }
  }
  return { kind: "object", properties };
}

function resolveChoice(
  node: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const elementNodes = findXsdChildren(node, "element", ctx);
  if (elementNodes.length === 0) {
    return { kind: "unsupported", reason: "empty xs:choice" };
  }
  const options: SchemaNode[] = elementNodes.map((el) => {
    const typeQname = attr(el, "type");
    const refQname = attr(el, "ref");
    if (typeQname) return resolveTypeRef(typeQname, ctx, depth + 1);
    if (refQname) return resolveGlobalElement(localName(refQname), ctx, depth + 1)?.schema ?? { kind: "unsupported", reason: `unresolved ref: ${refQname}` };
    const inlineType = getInlineComplexOrSimpleType(el, ctx);
    if (inlineType) return resolveComplexOrSimpleType(inlineType, ctx, depth + 1);
    return { kind: "unsupported", reason: "choice element has no type or ref" };
  });
  return { kind: "choice", options };
}

function resolveComplexContent(
  node: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const extensionNode = findXsdChild(node, "extension", ctx);
  if (extensionNode) {
    return resolveExtension(extensionNode, ctx, depth);
  }
  const restrictionNode = findXsdChild(node, "restriction", ctx);
  if (restrictionNode) {
    return resolveComplexOrSimpleType(restrictionNode, ctx, depth);
  }
  return { kind: "unsupported", reason: "complexContent with no extension or restriction" };
}

function resolveSimpleContent(
  node: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const extensionNode = findXsdChild(node, "extension", ctx);
  if (extensionNode) {
    const baseQname = attr(extensionNode, "base");
    if (baseQname) return resolveTypeRef(baseQname, ctx, depth + 1);
  }
  return { kind: "primitive", type: "string" };
}

function resolveExtension(
  node: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const baseQname = attr(node, "base");
  const baseSchema = baseQname
    ? resolveTypeRef(baseQname, ctx, depth + 1)
    : ({ kind: "object", properties: [] } as SchemaNode);

  const sequenceNode = findXsdChild(node, "sequence", ctx);
  const addedSchema = sequenceNode
    ? resolveSequence(sequenceNode, ctx, depth + 1)
    : ({ kind: "object", properties: [] } as SchemaNode);

  if (
    baseSchema.kind === "object" &&
    addedSchema.kind === "object"
  ) {
    return {
      kind: "object",
      properties: [...baseSchema.properties, ...addedSchema.properties],
    };
  }
  // Can't merge non-object base; return the base
  return baseSchema;
}

/**
 * Resolve a global element by name, returning an ElementRef (or undefined).
 */
function resolveGlobalElement(
  name: string,
  ctx: ParserContext,
  depth: number,
): ElementRef | undefined {
  const el = ctx.globalElements.get(name);
  if (!el) return undefined;
  const schema = resolveElementSchema(el, ctx, depth);
  return { name, namespace: ctx.targetNamespace, schema };
}

/**
 * Resolve the schema for an xs:element node (which may have an inline
 * complexType, a type= attribute, or a ref= attribute).
 */
function resolveElementSchema(
  el: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const typeQname = attr(el, "type");
  const refQname = attr(el, "ref");
  const nillable = attr(el, "nillable") === "true";

  let schema: SchemaNode;

  if (refQname) {
    const refLocal = localName(refQname);
    const resolved = resolveGlobalElement(refLocal, ctx, depth + 1);
    schema = resolved?.schema ?? {
      kind: "unsupported",
      reason: `unresolved ref: ${refQname}`,
    };
  } else if (typeQname) {
    if (isXsdType(typeQname, ctx)) {
      schema = resolveBuiltin(typeQname) ?? {
        kind: "unsupported",
        reason: `unknown XSD type: ${typeQname}`,
      };
    } else {
      schema = resolveTypeRef(typeQname, ctx, depth + 1);
    }
  } else {
    // Inline complexType or simpleType
    const inline = getInlineComplexOrSimpleType(el, ctx);
    if (inline) {
      schema = resolveComplexOrSimpleType(inline, ctx, depth + 1);
    } else {
      schema = { kind: "unsupported", reason: "element with no type, ref, or inline type" };
    }
  }

  if (nillable && schema.kind !== "unsupported") {
    return { ...schema, nullable: true } as SchemaNode;
  }
  return schema;
}

function resolveElementAsProperty(
  el: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): ObjectProperty | null {
  const name = attr(el, "name");
  if (!name) return null;

  const minOccurs = attr(el, "minOccurs");
  const maxOccurs = attr(el, "maxOccurs");
  const nillable = attr(el, "nillable") === "true";

  // If maxOccurs > 1 or unbounded, treat as array
  const isArrayProp =
    maxOccurs === "unbounded" || (maxOccurs !== "" && Number(maxOccurs) > 1);
  const required = minOccurs !== "0" && !nillable;

  let schema: SchemaNode;
  if (isArrayProp) {
    schema = resolveElementAsArraySchema(el, ctx, depth);
  } else {
    schema = resolveElementSchema(el, ctx, depth);
    if (nillable && schema.kind !== "unsupported") {
      schema = { ...schema, nullable: true } as SchemaNode;
    }
  }

  return { name, schema, required };
}

function resolveElementAsArray(
  el: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const name = attr(el, "name");
  const itemSchema = resolveElementSchema(el, ctx, depth);
  return { kind: "array", items: itemSchema, itemName: name || "item" };
}

function resolveElementAsArraySchema(
  el: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const name = attr(el, "name");
  const itemSchema = resolveElementSchemaForArrayItem(el, ctx, depth);
  return { kind: "array", items: itemSchema, itemName: name || "item" };
}

/** Like resolveElementSchema but strips nillable (nillable applies to items). */
function resolveElementSchemaForArrayItem(
  el: Record<string, unknown>,
  ctx: ParserContext,
  depth: number,
): SchemaNode {
  const typeQname = attr(el, "type");
  const refQname = attr(el, "ref");
  const nillable = attr(el, "nillable") === "true";

  let schema: SchemaNode;
  if (refQname) {
    const refLocal = localName(refQname);
    const resolved = resolveGlobalElement(refLocal, ctx, depth + 1);
    schema = resolved?.schema ?? { kind: "unsupported", reason: `unresolved ref: ${refQname}` };
  } else if (typeQname) {
    schema = isXsdType(typeQname, ctx)
      ? (resolveBuiltin(typeQname) ?? { kind: "unsupported", reason: `unknown XSD type: ${typeQname}` })
      : resolveTypeRef(typeQname, ctx, depth + 1);
  } else {
    const inline = getInlineComplexOrSimpleType(el, ctx);
    schema = inline
      ? resolveComplexOrSimpleType(inline, ctx, depth + 1)
      : { kind: "unsupported", reason: "array item element with no type" };
  }

  if (nillable && schema.kind !== "unsupported") {
    return { ...schema, nullable: true } as SchemaNode;
  }
  return schema;
}

// ---------------------------------------------------------------------------
// XSD child-element finders (namespace-aware)
// ---------------------------------------------------------------------------

function findXsdChild(
  parent: Record<string, unknown>,
  localTagName: string,
  ctx: ParserContext,
): Record<string, unknown> | undefined {
  return findXsdChildren(parent, localTagName, ctx)[0];
}

function findXsdChildren(
  parent: Record<string, unknown>,
  localTagName: string,
  ctx: ParserContext,
): Array<Record<string, unknown>> {
  return children(parent, localTagName, ctx.xsdPrefixes);
}

function getInlineComplexOrSimpleType(
  el: Record<string, unknown>,
  ctx: ParserContext,
): Record<string, unknown> | undefined {
  return (
    findXsdChild(el, "complexType", ctx) ??
    findXsdChild(el, "simpleType", ctx)
  );
}

// ---------------------------------------------------------------------------
// Message / part / element resolution (WSDL layer)
// ---------------------------------------------------------------------------

interface MessagePart {
  elementQname?: string; // element="tns:Foo"
  typeQname?: string; // type="xs:string"
}

function extractMessagePart(
  messageName: string,
  messages: Map<string, MessagePart>,
): MessagePart | undefined {
  return messages.get(messageName);
}

// ---------------------------------------------------------------------------
// Main parse function
// ---------------------------------------------------------------------------

/**
 * Parse a WSDL 1.1 string and return a validated ServiceIR.
 *
 * Always returns either a ServiceIR or throws a WsdlParseError.
 * Never throws any other kind of error (Requirement PBT-6, 1.5).
 */
export function parseWsdl(
  wsdlText: string,
  options?: { wsdlUrl?: string },
): ServiceIR {
  // Wrap everything so we can convert unexpected errors to WsdlParseError
  try {
    return _parseWsdlInternal(wsdlText, options);
  } catch (err) {
    if (err instanceof WsdlParseError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new WsdlParseError("PARSE_FAILED", `Unexpected parse error: ${msg}`);
  }
}

function _parseWsdlInternal(
  wsdlText: string,
  options?: { wsdlUrl?: string },
): ServiceIR {
  const sha256 = createHash("sha256").update(wsdlText).digest("hex");

  // -------------------------------------------------------------------------
  // 1. XML parse
  // -------------------------------------------------------------------------
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: ATTR_PREFIX,
    parseAttributeValue: false,
    trimValues: true,
    // Don't throw on invalid XML; we do our own error reporting
    allowBooleanAttributes: true,
  });

  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(wsdlText) as Record<string, unknown>;
  } catch {
    throw new WsdlParseError("PARSE_FAILED", "Could not parse XML: document is not well-formed.");
  }

  // -------------------------------------------------------------------------
  // 2. Find the root definitions element (may be "definitions" or "wsdl:definitions")
  // -------------------------------------------------------------------------
  const rootKey = Object.keys(doc).find(
    (k) => k === "definitions" || k.endsWith(":definitions"),
  );
  if (!rootKey) {
    throw new WsdlParseError(
      "NOT_WSDL",
      "Not a WSDL document: no <definitions> root element found.",
    );
  }

  const root = doc[rootKey] as Record<string, unknown>;

  // -------------------------------------------------------------------------
  // 3. Build namespace map from root element's xmlns attributes
  // -------------------------------------------------------------------------
  const nsMap = collectNamespaces(root);
  const wsdlPrefixes = prefixesForNs(nsMap, NS_WSDL);
  // The root element itself might be the default namespace element
  if (!rootKey.includes(":")) wsdlPrefixes.push("");
  // Deduplicate
  const uniqueWsdlPrefixes = Array.from(new Set(wsdlPrefixes));

  const xsdPrefixes = prefixesForNs(nsMap, NS_XSD);

  const targetNamespace = attr(root, "targetNamespace");

  // -------------------------------------------------------------------------
  // 4. Find wsdl:types → xs:schema → build symbol tables
  // -------------------------------------------------------------------------
  const namedTypes = new Map<string, Record<string, unknown>>();
  const globalElements = new Map<string, Record<string, unknown>>();

  const typesNodes = children(root, "types", uniqueWsdlPrefixes);
  for (const typesNode of typesNodes) {
    // May have one or more xs:schema children
    const schemaNodes = children(typesNode, "schema", xsdPrefixes);
    for (const schemaNode of schemaNodes) {
      indexSchema(schemaNode, namedTypes, globalElements, xsdPrefixes);
    }
  }

  const ctx: ParserContext = {
    nsMap,
    wsdlPrefixes: uniqueWsdlPrefixes,
    xsdPrefixes,
    targetNamespace,
    namedTypes,
    globalElements,
    resolvingStack: new Set(),
  };

  // -------------------------------------------------------------------------
  // 5. Build messages map
  // -------------------------------------------------------------------------
  const messages = new Map<string, MessagePart>();
  const messageNodes = children(root, "message", uniqueWsdlPrefixes);
  for (const msgNode of messageNodes) {
    const msgName = attr(msgNode, "name");
    if (!msgName) continue;
    const partNodes = children(msgNode, "part", uniqueWsdlPrefixes);
    for (const part of partNodes) {
      const elementRef = attrOpt(part, "element");
      const typeRef = attrOpt(part, "type");
      messages.set(msgName, { elementQname: elementRef, typeQname: typeRef });
      break; // document/literal uses one part per message
    }
  }

  // -------------------------------------------------------------------------
  // 6. Find portTypes → operation input/output message names
  // -------------------------------------------------------------------------
  const portTypeOpDocs = new Map<string, string | undefined>();
  const portTypeOps = new Map<
    string,
    { inputMsg: string; outputMsg: string; doc?: string }
  >();

  const portTypeNodes = children(root, "portType", uniqueWsdlPrefixes);
  for (const pt of portTypeNodes) {
    const opNodes = children(pt, "operation", uniqueWsdlPrefixes);
    for (const op of opNodes) {
      const opName = attr(op, "name");
      if (!opName) continue;
      const docNode = firstChild(op, "documentation", uniqueWsdlPrefixes);
      const docText = docNode
        ? extractTextContent(docNode)
        : undefined;

      const inputNode = firstChild(op, "input", uniqueWsdlPrefixes);
      const outputNode = firstChild(op, "output", uniqueWsdlPrefixes);

      const inputMsgQname = inputNode ? attr(inputNode, "message") : "";
      const outputMsgQname = outputNode ? attr(outputNode, "message") : "";

      portTypeOps.set(opName, {
        inputMsg: localName(inputMsgQname),
        outputMsg: localName(outputMsgQname),
        doc: docText,
      });
      portTypeOpDocs.set(opName, docText);
    }
  }

  // -------------------------------------------------------------------------
  // 7. Find bindings — determine SOAP version + SOAPAction per operation
  // -------------------------------------------------------------------------
  // We use the first binding that has either soap:binding or soap12:binding.
  const soap11Prefixes = prefixesForNs(nsMap, NS_SOAP11);
  const soap12Prefixes = prefixesForNs(nsMap, NS_SOAP12);

  interface BindingOpInfo {
    soapAction: string;
    style: "document-wrapped" | "document-bare";
  }

  let soapVersion: "1.1" | "1.2" = "1.1";
  let endpoint = "";
  const bindingOpMap = new Map<string, BindingOpInfo>();
  let chosenBindingName = "";

  const bindingNodes = children(root, "binding", uniqueWsdlPrefixes);
  for (const binding of bindingNodes) {
    // Check for soap11 or soap12 binding child
    const soap11BindingEl = firstChild(binding, "binding", soap11Prefixes);
    const soap12BindingEl = firstChild(binding, "binding", soap12Prefixes);

    if (!soap11BindingEl && !soap12BindingEl) continue;

    const isSoap12 = !soap11BindingEl && !!soap12BindingEl;
    const thisSoapVersion: "1.1" | "1.2" = isSoap12 ? "1.2" : "1.1";
    const thisSoapPrefixes = isSoap12 ? soap12Prefixes : soap11Prefixes;

    // Prefer SOAP 1.1; if we already found a 1.1 binding, skip 1.2
    if (chosenBindingName && thisSoapVersion === "1.2" && soapVersion === "1.1") {
      continue;
    }
    // But if we have no binding yet, take whatever we find
    if (!chosenBindingName) {
      chosenBindingName = attr(binding, "name");
      soapVersion = thisSoapVersion;
    } else if (chosenBindingName !== attr(binding, "name")) {
      continue; // already found one
    }

    const opNodes = children(binding, "operation", uniqueWsdlPrefixes);
    for (const op of opNodes) {
      const opName = attr(op, "name");
      if (!opName) continue;

      const soapOpEl = firstChild(op, "operation", thisSoapPrefixes);
      const soapAction = soapOpEl ? attr(soapOpEl, "soapAction") : "";
      const styleAttr = soapOpEl ? attr(soapOpEl, "style") : "";

      // style: document-wrapped vs document-bare
      // wrapped means the message part references a global element whose name
      // matches the operation name; bare means it references a type directly.
      let style: "document-wrapped" | "document-bare" = "document-wrapped";
      const ptOp = portTypeOps.get(opName);
      if (ptOp) {
        const inPart = messages.get(ptOp.inputMsg);
        if (inPart?.typeQname && !inPart.elementQname) {
          style = "document-bare";
        } else if (styleAttr === "rpc") {
          style = "document-bare";
        }
      }

      bindingOpMap.set(opName, { soapAction, style });
    }
  }

  // -------------------------------------------------------------------------
  // 8. Find wsdl:service → endpoint
  // -------------------------------------------------------------------------
  const serviceNodes = children(root, "service", uniqueWsdlPrefixes);
  if (serviceNodes.length === 0) {
    throw new WsdlParseError(
      "NO_SERVICE",
      "No wsdl:service element found.",
    );
  }

  const serviceNode = serviceNodes[0];
  const serviceName = attr(serviceNode, "name");
  const serviceDocNode = firstChild(serviceNode, "documentation", uniqueWsdlPrefixes);
  const serviceDoc = serviceDocNode ? extractTextContent(serviceDocNode) : undefined;

  // Find port that matches the chosen binding
  const portNodes = children(serviceNode, "port", uniqueWsdlPrefixes);
  if (portNodes.length === 0) {
    throw new WsdlParseError(
      "NO_ENDPOINT",
      "No wsdl:port element found in the service.",
    );
  }

  // Find the port for the chosen binding (or first SOAP port)
  for (const port of portNodes) {
    const bindingQname = attr(port, "binding");
    const bindingLocal = localName(bindingQname);

    // Address can be soap:address or soap12:address
    const soap11AddrEl = firstChild(port, "address", soap11Prefixes);
    const soap12AddrEl = firstChild(port, "address", soap12Prefixes);
    const addrEl = soap11AddrEl ?? soap12AddrEl;
    if (!addrEl) continue;

    const loc = attr(addrEl, "location");
    if (!loc) continue;

    if (!chosenBindingName || bindingLocal === chosenBindingName) {
      endpoint = loc;
      break;
    }
  }

  if (!endpoint) {
    // Fallback: use the first port with an address
    for (const port of portNodes) {
      const soap11AddrEl = firstChild(port, "address", soap11Prefixes);
      const soap12AddrEl = firstChild(port, "address", soap12Prefixes);
      const addrEl = soap11AddrEl ?? soap12AddrEl;
      if (addrEl) {
        const loc = attr(addrEl, "location");
        if (loc) {
          endpoint = loc;
          break;
        }
      }
    }
  }

  if (!endpoint) {
    throw new WsdlParseError(
      "NO_ENDPOINT",
      "No SOAP address (soap:address/@location) found.",
    );
  }

  // -------------------------------------------------------------------------
  // 9. Build operations
  // -------------------------------------------------------------------------
  const operations: OperationIR[] = [];

  for (const [opName, ptOp] of Array.from(portTypeOps)) {
    const bindingInfo = bindingOpMap.get(opName) ?? {
      soapAction: "",
      style: "document-wrapped" as const,
    };

    const inputRef = resolveMessageAsElementRef(
      ptOp.inputMsg,
      messages,
      ctx,
      opName,
    );
    const outputRef = resolveMessageAsElementRef(
      ptOp.outputMsg,
      messages,
      ctx,
      opName + "Response",
    );

    const op: OperationIR = {
      name: opName,
      soapAction: bindingInfo.soapAction,
      style: bindingInfo.style,
      input: inputRef,
      output: outputRef,
    };
    if (ptOp.doc) op.documentation = ptOp.doc;

    operations.push(op);
  }

  // Sort by name for determinism (Requirement 2.4)
  operations.sort((a, b) => a.name.localeCompare(b.name));

  // -------------------------------------------------------------------------
  // 10. Assemble and validate IR
  // -------------------------------------------------------------------------
  const rawIR = {
    name: serviceName || "UnknownService",
    endpoint,
    soapVersion,
    targetNamespace: targetNamespace || "",
    operations,
    source: {
      wsdlUrl: options?.wsdlUrl,
      sha256,
      generatorVersion: GENERATOR_VERSION,
    },
    ...(serviceDoc ? { documentation: serviceDoc } : {}),
  };

  return ServiceIRSchema.parse(rawIR);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Resolve a message name to an ElementRef.
 */
function resolveMessageAsElementRef(
  messageName: string,
  messages: Map<string, MessagePart>,
  ctx: ParserContext,
  fallbackName: string,
): ElementRef {
  const part = extractMessagePart(messageName, messages);
  if (!part) {
    return {
      name: fallbackName,
      namespace: ctx.targetNamespace,
      schema: {
        kind: "unsupported",
        reason: `message not found: ${messageName}`,
      },
    };
  }

  if (part.elementQname) {
    const local = localName(part.elementQname);
    const ns = qnameNs(part.elementQname, ctx.nsMap) || ctx.targetNamespace;
    const globalEl = ctx.globalElements.get(local);
    if (globalEl) {
      const schema = resolveElementSchema(globalEl, ctx, 0);
      return { name: local, namespace: ns, schema };
    }
    // Not in global elements — try named types
    const schema = resolveTypeRef(part.elementQname, ctx, 0);
    return { name: local, namespace: ns, schema };
  }

  if (part.typeQname) {
    const local = localName(part.typeQname);
    const ns = qnameNs(part.typeQname, ctx.nsMap) || ctx.targetNamespace;
    const schema = resolveTypeRef(part.typeQname, ctx, 0);
    return { name: local, namespace: ns, schema };
  }

  return {
    name: fallbackName,
    namespace: ctx.targetNamespace,
    schema: { kind: "unsupported", reason: "message part has no element or type" },
  };
}

/**
 * Index all named complexTypes, simpleTypes, and global elements in a schema node.
 */
function indexSchema(
  schemaNode: Record<string, unknown>,
  namedTypes: Map<string, Record<string, unknown>>,
  globalElements: Map<string, Record<string, unknown>>,
  xsdPrefixes: string[],
): void {
  for (const prefix of xsdPrefixes) {
    indexSchemaForPrefix(schemaNode, namedTypes, globalElements, prefix, xsdPrefixes);
  }
  // Also try empty prefix (default namespace)
  indexSchemaForPrefix(schemaNode, namedTypes, globalElements, "", xsdPrefixes);
}

function indexSchemaForPrefix(
  schemaNode: Record<string, unknown>,
  namedTypes: Map<string, Record<string, unknown>>,
  globalElements: Map<string, Record<string, unknown>>,
  prefix: string,
  xsdPrefixes: string[],
): void {
  // complexType
  const ctKey = prefix ? `${prefix}:complexType` : "complexType";
  const ctVal = schemaNode[ctKey];
  const ctArr = Array.isArray(ctVal) ? ctVal : ctVal ? [ctVal] : [];
  for (const ct of ctArr as Array<Record<string, unknown>>) {
    const name = attr(ct, "name");
    if (name) namedTypes.set(name, ct);
  }

  // simpleType
  const stKey = prefix ? `${prefix}:simpleType` : "simpleType";
  const stVal = schemaNode[stKey];
  const stArr = Array.isArray(stVal) ? stVal : stVal ? [stVal] : [];
  for (const st of stArr as Array<Record<string, unknown>>) {
    const name = attr(st, "name");
    if (name) namedTypes.set(name, st);
  }

  // element (global)
  const elKey = prefix ? `${prefix}:element` : "element";
  const elVal = schemaNode[elKey];
  const elArr = Array.isArray(elVal) ? elVal : elVal ? [elVal] : [];
  for (const el of elArr as Array<Record<string, unknown>>) {
    const name = attr(el, "name");
    if (name) globalElements.set(name, el);
  }
}

/**
 * Extract the text content of a documentation/text node.
 * fast-xml-parser stores text as the `#text` key.
 */
function extractTextContent(node: Record<string, unknown>): string | undefined {
  const text = node["#text"];
  if (typeof text === "string") return text.trim() || undefined;
  if (typeof text === "number") return String(text);
  return undefined;
}
