"use client";

/**
 * ApigeeTab — lazy-loads the Apigee bundle via POST /api/apigee on first
 * render, shows a file tree derived from the zip, and provides a download.
 *
 * Requirements: 5.1–5.4
 */

import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import type { ServiceIR } from "@/core/ir/types";

interface ApigeeTabProps {
  ir: ServiceIR;
  /** Raw WSDL text (available when pasted or loaded from sample). */
  wsdlText?: string;
  /** WSDL URL (available when fetched by URL). */
  wsdlUrl?: string;
  /** Sample name, if applicable. */
  sample?: string;
}

interface ApigeeFile {
  path: string;
  size: number;
}

type ApigeeState =
  | { status: "loading" }
  | { status: "ready"; files: ApigeeFile[]; blob: Blob }
  | { status: "error"; message: string };

export default function ApigeeTab({ ir, wsdlText, wsdlUrl, sample }: ApigeeTabProps) {
  const [state, setState] = useState<ApigeeState>({ status: "loading" });
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    const payload: Record<string, unknown> = {};
    if (sample) payload.sample = sample;
    else if (wsdlText) payload.wsdlText = wsdlText;
    else if (wsdlUrl) payload.wsdlUrl = wsdlUrl;
    else {
      // No WSDL source available — show a helpful message
      setState({ status: "error", message: "No WSDL source available to generate bundle." });
      return;
    }

    fetch("/api/apigee", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json() as Record<string, unknown>;
          const err = data.error as { message?: string } | undefined;
          throw new Error(err?.message ?? `HTTP ${res.status}`);
        }
        return res.blob();
      })
      .then(async (blob) => {
        // Parse the zip to extract file names and sizes
        const zip = await JSZip.loadAsync(blob);
        const files: ApigeeFile[] = [];
        for (const [path, entry] of Object.entries(zip.files)) {
          if (!entry.dir) {
            const content = await entry.async("uint8array");
            files.push({ path, size: content.byteLength });
          }
        }
        files.sort((a, b) => a.path.localeCompare(b.path));
        setState({ status: "ready", files, blob });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        setState({ status: "error", message: msg });
      });
  }, []); // intentional: run once on mount only

  function downloadZip() {
    if (state.status !== "ready") return;
    const url = URL.createObjectURL(state.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ir.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-apigee.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (state.status === "loading") {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-stone-500">
        <div className="text-2xl animate-candle-flicker">⚗️</div>
        <p className="text-sm">Brewing the Apigee bundle&hellip;</p>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded bg-red-950/30 border border-red-800/40 p-4 text-sm text-red-300">
        <p className="font-semibold mb-1">⚠️ The bundle could not be conjured</p>
        <p className="text-red-400 font-mono text-xs">{state.message}</p>
      </div>
    );
  }

  const { files } = state;
  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs text-stone-500">
          {files.length} file{files.length === 1 ? "" : "s"} &middot;{" "}
          {(totalSize / 1024).toFixed(1)} KB total
        </p>
        <button
          onClick={downloadZip}
          className="text-sm px-4 py-1.5 rounded border border-stone-600 text-stone-300 hover:text-amber-400 hover:border-amber-500/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          ↓ Download zip
        </button>
      </div>

      {/* File tree */}
      <div className="rounded bg-stone-950 border border-stone-700/40 p-4 font-mono text-xs text-stone-300 overflow-auto max-h-[420px] leading-relaxed">
        <FileTree files={files} />
      </div>

      {/* Explanation */}
      <div className="rounded bg-amber-950/20 border border-amber-800/20 p-3 text-xs text-amber-200/70">
        <p className="font-semibold mb-1">📦 Bundle structure</p>
        <ul className="space-y-0.5 text-amber-200/50 list-disc list-inside">
          <li><code>proxies/default.xml</code> — proxy descriptor with one flow per operation</li>
          <li><code>targets/default.xml</code> — routes to the SOAP backend</li>
          <li><code>policies/</code> — ExtractVariables, AssignMessage, XMLToJSON, RaiseFault, SpikeArrest</li>
          <li><code>resources/jsc/unwrap.js</code> — unwraps SOAP envelope to plain JSON</li>
        </ul>
      </div>
    </div>
  );
}

/** Renders a list of paths as a simple indented tree. */
function FileTree({ files }: { files: ApigeeFile[] }) {
  return (
    <ul className="space-y-px" aria-label="Bundle file tree">
      {files.map((file) => {
        const parts = file.path.split("/");
        const depth = parts.length - 1;
        const name = parts[parts.length - 1];
        const isPolicy = file.path.includes("policies/");
        const isJs = name.endsWith(".js");
        const isXml = name.endsWith(".xml");

        const icon = isJs ? "📜" : isXml ? "📄" : isPolicy ? "⚙️" : "📦";

        return (
          <li key={file.path} className="flex items-baseline gap-1">
            <span className="text-stone-700 select-none whitespace-pre">
              {"  ".repeat(depth)}
              {depth > 0 ? "└ " : ""}
            </span>
            <span>
              <span className="mr-1" aria-hidden="true">{icon}</span>
              <span className={depth === 0 ? "text-amber-400/80 font-semibold" : "text-stone-300"}>
                {name}
              </span>
              <span className="text-stone-700 ml-2 text-[10px]">
                {file.size > 1024
                  ? `${(file.size / 1024).toFixed(1)}KB`
                  : `${file.size}B`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
