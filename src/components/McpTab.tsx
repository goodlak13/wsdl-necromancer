"use client";

/**
 * McpTab — shows copy-ready MCP config for Kiro and Claude, plus the tool list.
 *
 * Requirements: 3.6 — copy-ready MCP config snippet.
 */

import { useState } from "react";
import type { McpToolDescriptor } from "@/generators/mcp-tools";

interface McpTabProps {
  mcpConfig: {
    kiro: Record<string, unknown>;
    claude: Record<string, unknown>;
  };
  mcpTools: Pick<McpToolDescriptor, "name" | "description" | "inputSchema">[];
}

export default function McpTab({ mcpConfig, mcpTools }: McpTabProps) {
  return (
    <div className="space-y-6">
      {/* Kiro config */}
      <ConfigBlock
        title="Kiro (.kiro/settings/mcp.json)"
        filename=".kiro/settings/mcp.json"
        value={JSON.stringify(mcpConfig.kiro, null, 2)}
        icon="🔮"
      />

      {/* Claude config */}
      <ConfigBlock
        title="Claude (claude_desktop_config.json)"
        filename="claude_desktop_config.json"
        value={JSON.stringify(mcpConfig.claude, null, 2)}
        icon="🤖"
      />

      {/* Tool list */}
      <section>
        <h3 className="text-sm font-semibold text-stone-400 uppercase tracking-wider mb-3">
          🛠️ Tools ({mcpTools.length})
        </h3>
        <div className="space-y-2">
          {mcpTools.map((tool) => (
            <div
              key={tool.name}
              className="rounded bg-stone-900/60 border border-stone-700/40 p-3"
            >
              <div className="flex items-start gap-3">
                <code className="text-amber-400 font-mono text-sm shrink-0">{tool.name}</code>
                <p className="text-stone-400 text-sm">{tool.description}</p>
              </div>
              {/* Show top-level input fields */}
              {tool.inputSchema && typeof tool.inputSchema === "object" &&
               "properties" in tool.inputSchema &&
               tool.inputSchema.properties !== null &&
               typeof tool.inputSchema.properties === "object" && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {Object.keys(tool.inputSchema.properties as object).map((field) => (
                    <span
                      key={field}
                      className="inline-block rounded bg-stone-800 px-1.5 py-0.5 text-xs text-stone-400 font-mono"
                    >
                      {field}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ConfigBlock({
  title,
  value,
  icon,
}: {
  title: string;
  filename: string;
  value: string;
  icon: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback: select text
    }
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-stone-300">
          {icon} {title}
        </h3>
        <button
          onClick={handleCopy}
          className="text-xs px-2.5 py-1 rounded border border-stone-700 text-stone-400 hover:text-amber-400 hover:border-amber-500/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          aria-label={`Copy ${title}`}
        >
          {copied ? "✓ Copied!" : "Copy"}
        </button>
      </div>
      <pre className="rounded bg-stone-950 border border-stone-700/40 p-4 text-xs text-stone-300 overflow-auto max-h-56 leading-relaxed">
        <code>{value}</code>
      </pre>
    </section>
  );
}
