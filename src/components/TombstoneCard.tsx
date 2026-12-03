"use client";

/**
 * TombstoneCard — displays a single SOAP operation as a tombstone.
 *
 * Requirements: 7.2 — staggered "rise" animation, disabled under
 * prefers-reduced-motion.
 */

import type { OperationIR } from "@/core/ir/types";

interface TombstoneCardProps {
  operation: OperationIR;
  /** Zero-based index used to stagger the entrance animation. */
  index: number;
}

export default function TombstoneCard({ operation, index }: TombstoneCardProps) {
  const delay = `${index * 0.08}s`;

  return (
    <article
      className="relative rounded-t-[40%] rounded-b-sm border border-stone-700/60 bg-gradient-to-b from-stone-900 to-stone-950 p-4 pt-6 shadow-lg animate-rise-up"
      style={{
        animationDelay: delay,
        opacity: 0, // initial — animation fills to 1
        boxShadow:
          "0 4px 24px rgba(0,0,0,0.6), 0 0 8px rgba(245,158,11,0.08), inset 0 1px 0 rgba(255,255,255,0.05)",
      }}
      aria-label={`Operation: ${operation.name}`}
    >
      {/* Carved cross at top */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 opacity-30">
        <div className="relative mx-auto" style={{ width: "10px", height: "14px" }}>
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-full bg-stone-400" />
          <div className="absolute top-1/3 left-0 w-full h-px bg-stone-400" />
        </div>
      </div>

      {/* Operation name */}
      <h3 className="text-center font-serif font-semibold text-amber-300 text-sm tracking-wide mb-3 mt-1 leading-tight">
        {operation.name}
      </h3>

      {/* Divider */}
      <div className="border-t border-stone-700/50 my-2" />

      {/* Metadata */}
      <dl className="space-y-1 text-xs">
        <div className="flex gap-2">
          <dt className="text-stone-500 w-14 shrink-0">Style</dt>
          <dd className="text-stone-300">
            <span className="inline-block rounded bg-stone-800 px-1.5 py-0.5 font-mono text-xs text-amber-400/80">
              {operation.style === "document-wrapped" ? "wrapped" : "bare"}
            </span>
          </dd>
        </div>

        {operation.soapAction && (
          <div className="flex gap-2">
            <dt className="text-stone-500 w-14 shrink-0">Action</dt>
            <dd className="text-stone-400 font-mono truncate max-w-[180px]" title={operation.soapAction}>
              {operation.soapAction}
            </dd>
          </div>
        )}

        <div className="flex gap-2">
          <dt className="text-stone-500 w-14 shrink-0">Input</dt>
          <dd className="text-stone-300">{fieldSummary(operation.input.schema)}</dd>
        </div>

        <div className="flex gap-2">
          <dt className="text-stone-500 w-14 shrink-0">Output</dt>
          <dd className="text-stone-300">{fieldSummary(operation.output.schema)}</dd>
        </div>
      </dl>

      {/* Documentation */}
      {operation.documentation && (
        <p className="mt-2 pt-2 border-t border-stone-800 text-xs text-stone-500 italic line-clamp-2">
          {operation.documentation}
        </p>
      )}

      {/* Candle glow at base */}
      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-24 h-2 bg-amber-500/5 blur-md rounded-full" />
    </article>
  );
}

/** Returns a compact human-readable summary of a SchemaNode. */
function fieldSummary(schema: OperationIR["input"]["schema"]): string {
  switch (schema.kind) {
    case "object": {
      const count = schema.properties.length;
      return count === 0 ? "empty object" : `${count} field${count === 1 ? "" : "s"}`;
    }
    case "array":
      return `array of ${fieldSummary(schema.items)}`;
    case "primitive":
      return schema.type;
    case "choice":
      return `choice (${schema.options.length})`;
    case "unsupported":
      return "unsupported";
  }
}
