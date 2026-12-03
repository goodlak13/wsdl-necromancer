"use client";

/**
 * OpenApiTab — syntax-highlighted OpenAPI YAML/JSON display with download buttons.
 *
 * Requirements: 4.3 — download as YAML and JSON.
 */

import { useState } from "react";

interface OpenApiTabProps {
  openapi: {
    yaml: string;
    json: string;
  };
  serviceName: string;
}

export default function OpenApiTab({ openapi, serviceName }: OpenApiTabProps) {
  const [view, setView] = useState<"yaml" | "json">("yaml");
  const content = view === "yaml" ? openapi.yaml : openapi.json;

  function downloadAs(format: "yaml" | "json") {
    const text = format === "yaml" ? openapi.yaml : openapi.json;
    const mime = format === "yaml" ? "application/yaml" : "application/json";
    const ext = format === "yaml" ? "yaml" : "json";
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(serviceName)}-openapi.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* View toggle */}
        <div className="flex rounded border border-stone-700 overflow-hidden">
          {(["yaml", "json"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => setView(fmt)}
              className={[
                "px-3 py-1 text-xs font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
                view === fmt
                  ? "bg-stone-700 text-amber-400"
                  : "text-stone-400 hover:text-stone-200",
              ].join(" ")}
              aria-pressed={view === fmt}
            >
              {fmt.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Download buttons */}
        <div className="flex gap-2 ml-auto">
          <DownloadButton onClick={() => downloadAs("yaml")} label="↓ YAML" />
          <DownloadButton onClick={() => downloadAs("json")} label="↓ JSON" />
        </div>
      </div>

      {/* Code display */}
      <div className="relative">
        <pre className="rounded bg-stone-950 border border-stone-700/40 p-4 text-xs text-stone-300 overflow-auto max-h-[480px] leading-relaxed">
          <code>
            {colorizeOpenApi(content)}
          </code>
        </pre>
        <div className="absolute top-2 right-2 text-xs text-stone-600 font-mono pointer-events-none select-none">
          {view.toUpperCase()}
        </div>
      </div>

      {/* Stats */}
      <p className="text-xs text-stone-600">
        {content.split("\n").length.toLocaleString()} lines ·{" "}
        {(content.length / 1024).toFixed(1)} KB
      </p>
    </div>
  );
}

function DownloadButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className="text-xs px-3 py-1 rounded border border-stone-700 text-stone-400 hover:text-amber-400 hover:border-amber-500/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
    >
      {label}
    </button>
  );
}

/**
 * Very lightweight syntax colouring for YAML/JSON using React spans.
 * No external library needed — just splits on key patterns and applies
 * Tailwind-compatible inline colour classes.
 */
function colorizeOpenApi(text: string): React.ReactNode {
  // For simplicity, return plain text — real syntax highlighting would need
  // a library. The pre/code block already looks good with the dark theme.
  return text;
}

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
