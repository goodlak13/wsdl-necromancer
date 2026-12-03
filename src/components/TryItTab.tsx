"use client";

/**
 * TryItTab — auto-generated form from the input schema, invokes via POST /api/invoke.
 *
 * Requirements: 6.1–6.3
 */

import { useState } from "react";
import type { OperationIR, SchemaNode } from "@/core/ir/types";

interface TryItTabProps {
  operations: OperationIR[];
  wsdlText?: string;
  wsdlUrl?: string;
  sample?: string;
}

type InvokeResult =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; data: unknown; latencyMs: number }
  | { status: "fault"; data: unknown; latencyMs: number }
  | { status: "error"; message: string };

export default function TryItTab({ operations, wsdlText, wsdlUrl, sample }: TryItTabProps) {
  const [selectedOp, setSelectedOp] = useState<string>(operations[0]?.name ?? "");
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<InvokeResult>({ status: "idle" });

  const operation = operations.find((op) => op.name === selectedOp);

  function handleOperationChange(name: string) {
    setSelectedOp(name);
    setFormValues({});
    setResult({ status: "idle" });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!operation) return;

    setResult({ status: "loading" });

    const payload: Record<string, unknown> = {
      operationName: operation.name,
      args: formValues,
    };
    if (wsdlText) payload.wsdlText = wsdlText;
    else if (wsdlUrl) payload.wsdlUrl = wsdlUrl;
    else if (sample) payload.sample = sample;

    try {
      const res = await fetch("/api/invoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json() as Record<string, unknown>;

      if (!res.ok) {
        const err = data.error as { message?: string } | undefined;
        setResult({ status: "error", message: err?.message ?? `HTTP ${res.status}` });
        return;
      }

      const { result: invokeResult, latencyMs } = data as {
        result: unknown;
        latencyMs: number;
      };

      // Detect SOAP fault payload
      const isFault =
        invokeResult !== null &&
        typeof invokeResult === "object" &&
        "error" in (invokeResult as object) &&
        (invokeResult as { error: { code?: string } }).error?.code === "SOAP_FAULT";

      if (isFault) {
        setResult({ status: "fault", data: invokeResult, latencyMs });
      } else {
        setResult({ status: "ok", data: invokeResult, latencyMs });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setResult({ status: "error", message: msg });
    }
  }

  if (operations.length === 0) {
    return (
      <p className="text-stone-500 text-sm py-8 text-center">
        No operations found in this service.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {/* Operation selector */}
      <div>
        <label
          htmlFor="operation-select"
          className="block text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2"
        >
          Operation
        </label>
        <select
          id="operation-select"
          value={selectedOp}
          onChange={(e) => handleOperationChange(e.target.value)}
          className="w-full rounded bg-stone-900 border border-stone-700 text-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
        >
          {operations.map((op) => (
            <option key={op.name} value={op.name}>
              {op.name}
            </option>
          ))}
        </select>
        {operation?.documentation && (
          <p className="mt-1 text-xs text-stone-500 italic">{operation.documentation}</p>
        )}
      </div>

      {/* Auto-generated form */}
      {operation && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">
              Input
            </legend>
            <SchemaFormFields
              schema={operation.input.schema}
              values={formValues}
              onChange={setFormValues}
              path=""
            />
          </fieldset>

          <button
            type="submit"
            disabled={result.status === "loading"}
            className="w-full sm:w-auto px-6 py-2 rounded bg-amber-700 hover:bg-amber-600 disabled:bg-stone-700 text-white font-semibold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            {result.status === "loading" ? "🕯️ Invoking…" : "🕯️ Invoke"}
          </button>
        </form>
      )}

      {/* Result */}
      <ResultPanel result={result} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schema-driven form fields
// ---------------------------------------------------------------------------

interface SchemaFormFieldsProps {
  schema: SchemaNode;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  path: string;
}

function SchemaFormFields({ schema, values, onChange, path }: SchemaFormFieldsProps) {
  if (schema.kind === "unsupported") {
    return (
      <div>
        <label className="block text-xs text-stone-500 mb-1">
          {path || "args"}{" "}
          <span className="text-yellow-600">(unsupported: {schema.reason})</span>
        </label>
        <JsonTextarea
          value={values}
          label={path || "args (JSON)"}
          onChange={(v) => onChange(v as Record<string, unknown>)}
        />
      </div>
    );
  }

  if (schema.kind === "primitive") {
    return null; // top-level primitive — handled below as JSON textarea
  }

  if (schema.kind === "object") {
    if (schema.properties.length === 0) {
      return (
        <p className="text-xs text-stone-500">This operation takes no input.</p>
      );
    }

    return (
      <>
        {schema.properties.map((prop) => (
          <PropertyField
            key={prop.name}
            prop={prop}
            values={values}
            onChange={onChange}
            parentPath={path}
          />
        ))}
      </>
    );
  }

  if (schema.kind === "array" || schema.kind === "choice") {
    return (
      <JsonTextarea
        value={values}
        label={path || "args (JSON)"}
        onChange={(v) => onChange(v as Record<string, unknown>)}
      />
    );
  }

  return null;
}

interface PropertyFieldProps {
  prop: { name: string; schema: SchemaNode; required: boolean };
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  parentPath: string;
}

function PropertyField({ prop, values, onChange, parentPath }: PropertyFieldProps) {
  const fieldId = `field-${parentPath ? parentPath + "-" : ""}${prop.name}`;
  const label = prop.name + (prop.required ? "" : " (optional)");

  function update(val: unknown) {
    onChange({ ...values, [prop.name]: val });
  }

  if (prop.schema.kind === "primitive") {
    const inputType =
      prop.schema.type === "integer" || prop.schema.type === "number"
        ? "number"
        : prop.schema.type === "boolean"
        ? "checkbox"
        : "text";

    if (prop.schema.enum && prop.schema.enum.length > 0) {
      return (
        <div>
          <label htmlFor={fieldId} className="block text-xs text-stone-400 mb-1">
            {label}
          </label>
          <select
            id={fieldId}
            value={(values[prop.name] as string) ?? ""}
            onChange={(e) => update(e.target.value)}
            className="w-full rounded bg-stone-900 border border-stone-700 text-stone-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="">— select —</option>
            {prop.schema.enum.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>
      );
    }

    if (inputType === "checkbox") {
      return (
        <div className="flex items-center gap-3">
          <input
            id={fieldId}
            type="checkbox"
            checked={!!(values[prop.name])}
            onChange={(e) => update(e.target.checked)}
            className="rounded border-stone-600 text-amber-500 focus:ring-amber-500"
          />
          <label htmlFor={fieldId} className="text-sm text-stone-300">
            {label}
          </label>
        </div>
      );
    }

    return (
      <div>
        <label htmlFor={fieldId} className="block text-xs text-stone-400 mb-1">
          {label}
          {prop.schema.format && (
            <span className="text-stone-600 ml-1">({prop.schema.format})</span>
          )}
        </label>
        <input
          id={fieldId}
          type={inputType}
          value={
            inputType === "number"
              ? ((values[prop.name] as number) ?? "")
              : ((values[prop.name] as string) ?? "")
          }
          onChange={(e) =>
            update(
              inputType === "number"
                ? e.target.value === "" ? undefined : Number(e.target.value)
                : e.target.value,
            )
          }
          placeholder={prop.required ? "required" : "optional"}
          className="w-full rounded bg-stone-900 border border-stone-700 text-stone-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-stone-700"
        />
      </div>
    );
  }

  if (prop.schema.kind === "object" && prop.schema.properties.length > 0) {
    const nested = (values[prop.name] as Record<string, unknown>) ?? {};
    return (
      <fieldset className="rounded border border-stone-700/50 p-3">
        <legend className="text-xs text-stone-400 px-1">{label}</legend>
        <div className="space-y-3 mt-2">
          {prop.schema.properties.map((childProp) => (
            <PropertyField
              key={childProp.name}
              prop={childProp}
              values={nested}
              onChange={(v) => update(v)}
              parentPath={fieldId}
            />
          ))}
        </div>
      </fieldset>
    );
  }

  // Fall back to a JSON textarea for arrays, choices, deeply nested objects
  return (
    <div>
      <label htmlFor={fieldId} className="block text-xs text-stone-400 mb-1">
        {label} (JSON)
      </label>
      <textarea
        id={fieldId}
        rows={3}
        value={
          values[prop.name] !== undefined
            ? JSON.stringify(values[prop.name], null, 2)
            : ""
        }
        onChange={(e) => {
          try {
            update(JSON.parse(e.target.value) as unknown);
          } catch {
            // keep raw string while user is typing
            update(e.target.value);
          }
        }}
        placeholder="[]"
        className="w-full rounded bg-stone-900 border border-stone-700 text-stone-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-stone-700"
      />
    </div>
  );
}

function JsonTextarea({
  value,
  label,
  onChange,
}: {
  value: unknown;
  label: string;
  onChange: (v: unknown) => void;
}) {
  const [raw, setRaw] = useState(JSON.stringify(value, null, 2) || "{}");

  return (
    <div>
      <label className="block text-xs text-stone-400 mb-1">{label}</label>
      <textarea
        rows={6}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          try {
            onChange(JSON.parse(e.target.value) as unknown);
          } catch {
            // keep typing
          }
        }}
        className="w-full rounded bg-stone-900 border border-stone-700 text-stone-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Result panel
// ---------------------------------------------------------------------------

function ResultPanel({ result }: { result: InvokeResult }) {
  if (result.status === "idle") return null;

  if (result.status === "loading") {
    return (
      <div className="flex items-center gap-2 text-stone-500 text-sm py-4">
        <span className="animate-candle-flicker">🕯️</span>
        <span>Waiting for the spirits&hellip;</span>
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div className="rounded bg-red-950/30 border border-red-800/40 p-4">
        <p className="text-red-400 text-sm font-semibold mb-1">⚠️ Error</p>
        <p className="text-red-300 text-xs font-mono">{result.message}</p>
      </div>
    );
  }

  if (result.status === "fault") {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-red-400 text-sm font-semibold">⚡ SOAP Fault</span>
          <LatencyBadge latencyMs={result.latencyMs} />
        </div>
        <pre className="rounded bg-red-950/20 border border-red-800/30 p-4 text-xs text-red-300 overflow-auto max-h-72">
          {JSON.stringify(result.data, null, 2)}
        </pre>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-green-400 text-sm font-semibold">✓ Result</span>
        <LatencyBadge latencyMs={result.latencyMs} />
      </div>
      <pre className="rounded bg-stone-950 border border-stone-700/40 p-4 text-xs text-stone-300 overflow-auto max-h-72">
        {JSON.stringify(result.data, null, 2)}
      </pre>
    </div>
  );
}

function LatencyBadge({ latencyMs }: { latencyMs: number }) {
  const color =
    latencyMs < 500
      ? "text-green-500"
      : latencyMs < 2000
      ? "text-yellow-500"
      : "text-red-500";
  return (
    <span className={`text-xs font-mono ${color}`}>
      {latencyMs.toLocaleString()} ms
    </span>
  );
}
