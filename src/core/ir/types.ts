/**
 * Intermediate Representation (IR) types and zod validation schemas.
 *
 * Requirements: 2.1, 2.3
 *
 * Every generator receives a `ServiceIR` that has already been validated with
 * `ServiceIRSchema.parse()`.  The `SchemaNode` discriminated union is
 * recursive (objects hold arrays of child SchemaNodes, arrays hold an items
 * SchemaNode, choices hold option SchemaNodes), so we use `z.lazy()` for
 * those branches and explicit TypeScript interfaces for the type definitions.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// SoapVersion
// ---------------------------------------------------------------------------

export const SoapVersionSchema = z.enum(["1.1", "1.2"]);
export type SoapVersion = z.infer<typeof SoapVersionSchema>;

// ---------------------------------------------------------------------------
// SchemaNode — recursive discriminated union
//
// Because SchemaNode is self-referential, TypeScript cannot derive the type
// from the zod schema alone.  We define the TypeScript interfaces explicitly
// and declare the schema with a cast.
// ---------------------------------------------------------------------------

export type SchemaNode =
  | PrimitiveNode
  | ObjectNode
  | ArrayNode
  | ChoiceNode
  | UnsupportedNode;

export interface PrimitiveNode {
  kind: "primitive";
  type: "string" | "integer" | "number" | "boolean";
  format?: string;
  enum?: string[];
  nullable?: boolean;
}

export interface ObjectProperty {
  name: string;
  namespace?: string;
  schema: SchemaNode;
  required: boolean;
  attribute?: boolean;
}

export interface ObjectNode {
  kind: "object";
  properties: ObjectProperty[];
  nullable?: boolean;
}

export interface ArrayNode {
  kind: "array";
  items: SchemaNode;
  itemName: string;
}

export interface ChoiceNode {
  kind: "choice";
  options: SchemaNode[];
}

export interface UnsupportedNode {
  kind: "unsupported";
  reason: string;
}

// --- Non-recursive leaf schemas ---

export const PrimitiveNodeSchema = z.object({
  kind: z.literal("primitive"),
  type: z.enum(["string", "integer", "number", "boolean"]),
  format: z.string().optional(),
  enum: z.array(z.string()).optional(),
  nullable: z.boolean().optional(),
}) satisfies z.ZodType<PrimitiveNode>;

export const UnsupportedNodeSchema = z.object({
  kind: z.literal("unsupported"),
  reason: z.string(),
}) satisfies z.ZodType<UnsupportedNode>;

// --- Recursive schema via z.lazy() ---
//
// z.lazy() defers evaluation, breaking the circular reference.  We cast the
// result to `z.ZodType<SchemaNode>` so that callers have the correct inferred
// output type even though TypeScript cannot prove it structurally.

// eslint-disable-next-line prefer-const
export let SchemaNodeSchema: z.ZodType<SchemaNode> = z.lazy(
  () =>
    z.discriminatedUnion("kind", [
      PrimitiveNodeSchema,
      ObjectNodeSchema,
      ArrayNodeSchema,
      ChoiceNodeSchema,
      UnsupportedNodeSchema,
    ]) as z.ZodType<SchemaNode>,
);

// --- Recursive branches (reference SchemaNodeSchema above) ---

export const ObjectPropertySchema = z.object({
  name: z.string(),
  namespace: z.string().optional(),
  schema: SchemaNodeSchema,
  required: z.boolean(),
  attribute: z.boolean().optional(),
});

export const ObjectNodeSchema = z.object({
  kind: z.literal("object"),
  properties: z.array(ObjectPropertySchema),
  nullable: z.boolean().optional(),
}) satisfies z.ZodType<ObjectNode>;

export const ArrayNodeSchema = z.object({
  kind: z.literal("array"),
  items: SchemaNodeSchema,
  itemName: z.string(),
}) satisfies z.ZodType<ArrayNode>;

export const ChoiceNodeSchema = z.object({
  kind: z.literal("choice"),
  options: z.array(SchemaNodeSchema),
}) satisfies z.ZodType<ChoiceNode>;

// ---------------------------------------------------------------------------
// ElementRef
// ---------------------------------------------------------------------------

export const ElementRefSchema = z.object({
  name: z.string(),
  namespace: z.string(),
  schema: SchemaNodeSchema,
});
export type ElementRef = z.infer<typeof ElementRefSchema>;

// ---------------------------------------------------------------------------
// OperationIR
// ---------------------------------------------------------------------------

export const OperationIRSchema = z.object({
  name: z.string(),
  soapAction: z.string(),
  style: z.enum(["document-wrapped", "document-bare"]),
  input: ElementRefSchema,
  output: ElementRefSchema,
  documentation: z.string().optional(),
});
export type OperationIR = z.infer<typeof OperationIRSchema>;

// ---------------------------------------------------------------------------
// ServiceIR
// ---------------------------------------------------------------------------

export const ServiceIRSourceSchema = z.object({
  wsdlUrl: z.string().optional(),
  sha256: z.string(),
  generatorVersion: z.string(),
});
export type ServiceIRSource = z.infer<typeof ServiceIRSourceSchema>;

export const ServiceIRSchema = z.object({
  name: z.string(),
  endpoint: z.string(),
  soapVersion: SoapVersionSchema,
  targetNamespace: z.string(),
  documentation: z.string().optional(),
  /** Sorted by name for determinism (Requirement 2.4). */
  operations: z.array(OperationIRSchema),
  source: ServiceIRSourceSchema,
});
export type ServiceIR = z.infer<typeof ServiceIRSchema>;
