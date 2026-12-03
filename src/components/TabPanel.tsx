"use client";

/**
 * TabPanel — a simple accessible tab switcher.
 *
 * Requirements: 7.3 — MCP, OpenAPI, Apigee, Try it tabs.
 */

import { useState } from "react";

export type TabId = "mcp" | "openapi" | "apigee" | "tryit";

interface Tab {
  id: TabId;
  label: string;
  emoji: string;
}

const TABS: Tab[] = [
  { id: "mcp",     label: "MCP",     emoji: "🔮" },
  { id: "openapi", label: "OpenAPI", emoji: "📜" },
  { id: "apigee",  label: "Apigee",  emoji: "⚗️"  },
  { id: "tryit",   label: "Try it",  emoji: "🕯️"  },
];

interface TabPanelProps {
  children: (activeTab: TabId, onTabOpen: (id: TabId) => void) => React.ReactNode;
  defaultTab?: TabId;
}

export default function TabPanel({ children, defaultTab = "mcp" }: TabPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>(defaultTab);

  return (
    <div className="flex flex-col">
      {/* Tab bar */}
      <div
        className="flex border-b border-stone-700/60 overflow-x-auto"
        role="tablist"
        aria-label="Result tabs"
      >
        {TABS.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={[
                "flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-950",
                isActive
                  ? "text-amber-400 border-b-2 border-amber-500 -mb-px"
                  : "text-stone-400 hover:text-stone-200 border-b-2 border-transparent",
              ].join(" ")}
            >
              <span aria-hidden="true">{tab.emoji}</span>
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="mt-4">
        {TABS.map((tab) => (
          <div
            key={tab.id}
            role="tabpanel"
            id={`tabpanel-${tab.id}`}
            aria-labelledby={`tab-${tab.id}`}
            hidden={tab.id !== activeTab}
          >
            {tab.id === activeTab && children(activeTab, setActiveTab)}
          </div>
        ))}
      </div>
    </div>
  );
}
