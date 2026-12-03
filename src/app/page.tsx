"use client";

/**
 * WSDL Necromancer — main séance page.
 *
 * Requirements: 6.1–6.3, 7.1–7.4
 *
 * State machine:
 *   idle → summoning → risen | error
 */

import { useState } from "react";
import type { ServiceIR, OperationIR } from "@/core/ir/types";
import type { McpToolDescriptor } from "@/generators/mcp-tools";
import CandleLoader from "@/components/CandleLoader";
import TombstoneCard from "@/components/TombstoneCard";
import TabPanel from "@/components/TabPanel";
import McpTab from "@/components/McpTab";
import OpenApiTab from "@/components/OpenApiTab";
import ApigeeTab from "@/components/ApigeeTab";
import TryItTab from "@/components/TryItTab";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SummonResponse {
  ir: ServiceIR;
  openapi: { yaml: string; json: string };
  mcpTools: Pick<McpToolDescriptor, "name" | "description" | "inputSchema">[];
  mcpConfig: {
    kiro: Record<string, unknown>;
    claude: Record<string, unknown>;
  };
}

type PageState =
  | { status: "idle" }
  | { status: "summoning" }
  | { status: "risen"; data: SummonResponse; source: InputSource }
  | { status: "error"; message: string; detail?: string };

interface InputSource {
  kind: "url" | "text" | "sample";
  value: string; // url or sample name; empty for text
  wsdlText?: string; // only when kind === "text" or kind === "sample"
  wsdlUrl?: string;  // only when kind === "url"
  sample?: string;   // only when kind === "sample"
}

// ---------------------------------------------------------------------------
// Sample definitions
// ---------------------------------------------------------------------------

const SAMPLES = [
  {
    id: "calculator",
    label: "🔮 Haunted Calculator",
    description: "Add and Subtract — powered by a local mock SOAP endpoint",
  },
  {
    id: "countryinfo",
    label: "🌍 CountryInfo",
    description: "Currency, capital, language lookup by country code",
  },
  {
    id: "numberconversion",
    label: "🔢 NumberConversion",
    description: "Convert numbers to words and Dollar amounts",
  },
] as const;

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------

export default function Home() {
  const [pageState, setPageState] = useState<PageState>({ status: "idle" });
  const [urlInput, setUrlInput] = useState("");
  const [wsdlText, setWsdlText] = useState("");
  const [inputMode, setInputMode] = useState<"url" | "text">("url");

  async function summon(payload: Record<string, unknown>, source: InputSource) {
    setPageState({ status: "summoning" });
    try {
      const res = await fetch("/api/summon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json() as Record<string, unknown>;
      if (!res.ok) {
        const err = data.error as { message?: string; detail?: string } | undefined;
        setPageState({
          status: "error",
          message: err?.message ?? `HTTP ${res.status}`,
          detail: err?.detail,
        });
        return;
      }
      setPageState({ status: "risen", data: data as unknown as SummonResponse, source });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPageState({ status: "error", message: msg });
    }
  }

  function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault();
    const url = urlInput.trim();
    if (!url) return;
    summon(
      { url },
      { kind: "url", value: url, wsdlUrl: url },
    );
  }

  function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = wsdlText.trim();
    if (!text) return;
    summon(
      { wsdl: text },
      { kind: "text", value: "", wsdlText: text },
    );
  }

  function handleSample(sampleId: string) {
    summon(
      { sample: sampleId },
      { kind: "sample", value: sampleId, sample: sampleId },
    );
  }

  function reset() {
    setPageState({ status: "idle" });
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#0d0d0f", color: "#e5e1d8" }}>
      {/* Background fog layers */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div
          className="absolute -bottom-16 left-1/4 w-96 h-32 rounded-full bg-blue-950/30 blur-3xl animate-mist-drift"
          style={{ animationDelay: "0s" }}
        />
        <div
          className="absolute -bottom-8 right-1/4 w-72 h-24 rounded-full bg-slate-900/40 blur-3xl animate-mist-drift"
          style={{ animationDelay: "2s" }}
        />
        <div
          className="absolute top-1/3 -left-16 w-48 h-48 rounded-full bg-amber-950/10 blur-3xl animate-mist-drift"
          style={{ animationDelay: "4s" }}
        />
      </div>

      <div className="relative z-10 max-w-5xl mx-auto px-4 py-10 sm:py-16">
        {/* Header */}
        <Header />

        {/* Content by state */}
        {pageState.status === "idle" && (
          <InputSection
            urlInput={urlInput}
            setUrlInput={setUrlInput}
            wsdlText={wsdlText}
            setWsdlText={setWsdlText}
            inputMode={inputMode}
            setInputMode={setInputMode}
            onUrlSubmit={handleUrlSubmit}
            onTextSubmit={handleTextSubmit}
            onSample={handleSample}
          />
        )}

        {pageState.status === "summoning" && (
          <div className="mt-16">
            <CandleLoader />
          </div>
        )}

        {pageState.status === "risen" && (
          <RisenSection
            data={pageState.data}
            source={pageState.source}
            onReset={reset}
          />
        )}

        {pageState.status === "error" && (
          <ErrorSection
            message={pageState.message}
            detail={pageState.detail}
            onReset={reset}
          />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

function Header() {
  return (
    <header className="text-center mb-12">
      {/* Candles */}
      <div className="flex justify-center gap-8 mb-6" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <MiniCandle key={i} delay={i * 0.5} />
        ))}
      </div>

      <h1 className="text-4xl sm:text-5xl font-serif font-bold tracking-tight mb-3"
          style={{ color: "#f59e0b", textShadow: "0 0 40px rgba(245,158,11,0.3)" }}>
        WSDL Necromancer
      </h1>
      <p className="text-stone-400 text-lg sm:text-xl font-serif italic">
        Raise legacy SOAP services from the dead
      </p>
      <p className="mt-2 text-stone-600 text-sm">
        → MCP server &nbsp;·&nbsp; OpenAPI 3.1 &nbsp;·&nbsp; Apigee proxy bundle
      </p>
    </header>
  );
}

function MiniCandle({ delay }: { delay: number }) {
  return (
    <div
      className="flex flex-col items-center animate-candle-flicker"
      style={{ animationDelay: `${delay}s` }}
    >
      <div
        className="rounded-full bg-amber-300/80"
        style={{ width: "4px", height: "8px", boxShadow: "0 0 6px 2px rgba(251,191,36,0.6)" }}
      />
      <div
        className="rounded-sm"
        style={{ width: "8px", height: "28px", background: "linear-gradient(to bottom, #f5f0e8, #e5e0d0)" }}
      />
      <div className="rounded-sm bg-stone-600" style={{ width: "12px", height: "3px" }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Input section
// ---------------------------------------------------------------------------

interface InputSectionProps {
  urlInput: string;
  setUrlInput: (v: string) => void;
  wsdlText: string;
  setWsdlText: (v: string) => void;
  inputMode: "url" | "text";
  setInputMode: (v: "url" | "text") => void;
  onUrlSubmit: (e: React.FormEvent) => void;
  onTextSubmit: (e: React.FormEvent) => void;
  onSample: (id: string) => void;
}

function InputSection({
  urlInput,
  setUrlInput,
  wsdlText,
  setWsdlText,
  inputMode,
  setInputMode,
  onUrlSubmit,
  onTextSubmit,
  onSample,
}: InputSectionProps) {
  return (
    <main className="space-y-8">
      {/* Input card */}
      <div className="rounded-lg border border-stone-700/50 bg-stone-900/60 p-6 shadow-xl backdrop-blur-sm">
        {/* Mode toggle */}
        <div className="flex gap-1 mb-5 rounded border border-stone-700 w-fit overflow-hidden">
          {(["url", "text"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setInputMode(mode)}
              className={[
                "px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                inputMode === mode
                  ? "bg-stone-700 text-amber-400"
                  : "text-stone-400 hover:text-stone-200",
              ].join(" ")}
            >
              {mode === "url" ? "🔗 URL" : "📋 Paste WSDL"}
            </button>
          ))}
        </div>

        {inputMode === "url" ? (
          <form onSubmit={onUrlSubmit} className="space-y-3">
            <label htmlFor="wsdl-url" className="block text-sm text-stone-400">
              WSDL URL
            </label>
            <div className="flex gap-2">
              <input
                id="wsdl-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/service.wsdl"
                className="flex-1 rounded bg-stone-950 border border-stone-700 text-stone-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-stone-700"
                autoComplete="url"
              />
              <SummonButton disabled={!urlInput.trim()} />
            </div>
          </form>
        ) : (
          <form onSubmit={onTextSubmit} className="space-y-3">
            <label htmlFor="wsdl-text" className="block text-sm text-stone-400">
              Paste your WSDL
            </label>
            <textarea
              id="wsdl-text"
              value={wsdlText}
              onChange={(e) => setWsdlText(e.target.value)}
              placeholder={'<?xml version="1.0" encoding="UTF-8"?>\n<definitions ...>'}
              rows={8}
              className="w-full rounded bg-stone-950 border border-stone-700 text-stone-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-stone-700"
              spellCheck={false}
            />
            <div className="flex justify-end">
              <SummonButton disabled={!wsdlText.trim()} />
            </div>
          </form>
        )}
      </div>

      {/* Sample buttons */}
      <div>
        <p className="text-xs text-stone-600 uppercase tracking-wider mb-3 text-center">
          — or choose a haunted sample —
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              onClick={() => onSample(sample.id)}
              className="rounded-lg border border-stone-700/50 bg-stone-900/40 hover:bg-stone-800/60 hover:border-amber-700/50 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 group"
            >
              <div className="text-sm font-semibold text-stone-200 group-hover:text-amber-300 transition-colors mb-1">
                {sample.label}
              </div>
              <div className="text-xs text-stone-500">{sample.description}</div>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}

function SummonButton({ disabled }: { disabled: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="px-5 py-2 rounded bg-amber-700 hover:bg-amber-600 disabled:bg-stone-800 disabled:text-stone-600 text-white font-semibold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 whitespace-nowrap"
      style={{ boxShadow: disabled ? "none" : "0 0 16px rgba(180,83,9,0.4)" }}
    >
      🕯️ Summon
    </button>
  );
}

// ---------------------------------------------------------------------------
// Risen section
// ---------------------------------------------------------------------------

interface RisenSectionProps {
  data: SummonResponse;
  source: InputSource;
  onReset: () => void;
}

function RisenSection({ data, source, onReset }: RisenSectionProps) {
  const { ir, openapi, mcpTools, mcpConfig } = data;
  const ops: OperationIR[] = ir.operations;

  return (
    <main className="space-y-8 animate-fade-in mt-6">
      {/* Service info bar */}
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h2 className="text-xl font-serif font-semibold text-amber-300">{ir.name}</h2>
          <p className="text-xs text-stone-500 mt-0.5 font-mono truncate max-w-xs" title={ir.endpoint}>
            {ir.endpoint}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-stone-600">
            SOAP {ir.soapVersion} &middot; {ops.length} operation{ops.length === 1 ? "" : "s"}
          </span>
          <button
            onClick={onReset}
            className="text-xs px-3 py-1.5 rounded border border-stone-700 text-stone-400 hover:text-stone-200 hover:border-stone-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            ← New summon
          </button>
        </div>
      </div>

      {/* Tombstone grid */}
      {ops.length > 0 && (
        <section aria-label="Operations">
          <h3 className="text-xs font-semibold text-stone-500 uppercase tracking-wider mb-4">
            ⚰️ Operations risen ({ops.length})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {ops.map((op, i) => (
              <TombstoneCard key={op.name} operation={op} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      <section className="rounded-lg border border-stone-700/50 bg-stone-900/50 p-5 shadow-xl backdrop-blur-sm">
        <TabPanel defaultTab="mcp">
          {(activeTab) => {
            if (activeTab === "mcp") {
              return (
                <McpTab mcpConfig={mcpConfig} mcpTools={mcpTools} />
              );
            }
            if (activeTab === "openapi") {
              return (
                <OpenApiTab openapi={openapi} serviceName={ir.name} />
              );
            }
            if (activeTab === "apigee") {
              return (
                <ApigeeTab
                  ir={ir}
                  wsdlText={source.wsdlText}
                  wsdlUrl={source.wsdlUrl}
                  sample={source.sample}
                />
              );
            }
            if (activeTab === "tryit") {
              return (
                <TryItTab
                  operations={ops}
                  wsdlText={source.wsdlText}
                  wsdlUrl={source.wsdlUrl}
                  sample={source.sample}
                />
              );
            }
            return null;
          }}
        </TabPanel>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Error section
// ---------------------------------------------------------------------------

function ErrorSection({
  message,
  detail,
  onReset,
}: {
  message: string;
  detail?: string;
  onReset: () => void;
}) {
  return (
    <main
      className="mt-16 flex flex-col items-center gap-6 text-center"
      role="alert"
      aria-live="assertive"
    >
      <div className="text-5xl animate-candle-flicker" aria-hidden="true">💀</div>
      <div>
        <h2 className="text-xl font-serif text-red-400 mb-2">
          The spirits are silent
        </h2>
        <p className="text-stone-300 text-sm max-w-md">{message}</p>
        {detail && (
          <p className="mt-2 text-xs text-stone-600 font-mono max-w-md">
            Code: {detail}
          </p>
        )}
      </div>
      <button
        onClick={onReset}
        className="px-5 py-2 rounded border border-stone-700 text-stone-300 hover:text-amber-400 hover:border-amber-500/50 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
      >
        ← Try again
      </button>
    </main>
  );
}
