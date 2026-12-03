# 🕯️ WSDL Necromancer

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/ci.yml/badge.svg)](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/ci.yml)
[![Deploy](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/deploy.yml/badge.svg)](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/deploy.yml)

**Live app:** https://wsdl-necromancer.vercel.app

WSDL Necromancer resurrects legacy SOAP services into MCP tools, OpenAPI specs, and Apigee proxy bundles.

Built for the **Kiroween 2026** hackathon (Resurrection category), spec-first with [Kiro](https://kiro.dev).

![Demo](docs/demo.gif)
<!-- Record the demo with Kap or similar; replace this line with the actual GIF path -->

**Demo video:** [Watch on YouTube](https://youtu.be/PLACEHOLDER) *(update after recording)*

---

## Features

- **MCP server** — every SOAP operation becomes an MCP tool callable by Kiro, Claude, and any MCP-compatible agent; runs over stdio (CLI) or Streamable HTTP (hosted at `/api/mcp`)
- **OpenAPI 3.1 generation** — one `POST` path per operation with request/response schemas derived from the XSD; downloadable as YAML or JSON
- **Apigee proxy bundle** — a ready-to-import zip with conditional flows, ExtractVariables/AssignMessage/XMLToJSON policies, SpikeArrest, and a SOAP-fault FaultRule; downloadable from the UI
- **"Try it" console** — invoke any operation from the browser using a schema-generated form; see the JSON result and latency without touching an agent or terminal
- **Séance-themed UI** — operations appear as tombstone cards that "rise" one by one; respects `prefers-reduced-motion`; works on desktop and mobile

---

## Architecture

```mermaid
flowchart LR
  A[WSDL URL / text / sample] --> B[fetch-safe]
  B --> C[wsdl/parse.ts]
  C --> D[(IR — zod validated)]
  D --> E[openapi.ts]
  D --> F[mcp-tools.ts]
  D --> G[apigee/*]
  F --> H[mcp-server.ts]
  H --> I[/api/mcp — Streamable HTTP]
  H --> J[bin/necromancer — stdio]
  D --> K[soap-client.ts]
  K --> H
  K --> L[/api/invoke — Try it]
  E --> M[Download YAML/JSON]
  G --> N[Download zip]
```

The pipeline is stateless: WSDL → IR → generators. The IR is validated with a [zod](https://zod.dev) schema before any generator sees it, so every output (MCP tools, OpenAPI spec, Apigee bundle) is built from the same validated model. An in-memory LRU cache (SHA-256 key, 10-minute TTL) avoids re-parsing the same WSDL within a warm Vercel instance.

---

## Quick start

**Prerequisites:** Node.js 20+

```bash
git clone https://github.com/goodlak13/wsdl-necromancer.git
cd wsdl-necromancer
npm install
npm run dev        # http://localhost:3000
```

For deployment instructions see [DEPLOY.md](./DEPLOY.md).

Open http://localhost:3000, paste a WSDL URL (or choose one of the built-in samples), and click **Summon**.

### CLI — stdio MCP server

```bash
npx wsdl-necromancer mcp <wsdlUrl>
```

This starts an MCP server over stdio that exposes every operation from the WSDL as a tool. Use it anywhere MCP over stdio is supported.

### Add to Kiro

Create or update `.kiro/settings/mcp.json`:

```json
{
  "mcpServers": {
    "wsdl-necromancer": {
      "command": "npx",
      "args": ["wsdl-necromancer", "mcp", "<wsdlUrl>"]
    }
  }
}
```

Replace `<wsdlUrl>` with the WSDL you want to expose. Restart Kiro and the operations are available as agent tools immediately.

### Add to Claude Desktop

Add the same block under `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or the equivalent path on your platform.

### Other commands

```bash
npm test               # unit + property-based tests (no network)
npm run test:pbt       # property tests only, 2,000 runs
npm run gen:fixtures   # regenerate golden outputs for all fixture WSDLs
npm run lint
npm run typecheck
```

---

## Testing

```bash
npm test                                        # unit + property-based tests
npm run typecheck                               # TypeScript check
npm run lint                                    # ESLint
npx tsx scripts/smoke-test.ts <liveUrl>         # live smoke tests against deployed URL
```

The test suite runs entirely offline. Property-based tests use [fast-check](https://fast-check.dev) with 200 runs by default; `npm run test:pbt` runs the PBT suite alone with 2,000 runs.

---

## Scope and limits

### Supported
- SOAP 1.1 and 1.2
- Document/literal binding style — wrapped and bare
- Inline XSD in `wsdl:types`
- One level of `xsd:import` / `xsd:include` referenced by absolute URL *(stretch goal — may be absent in the initial release)*
- All XSD primitives in the type-mapping table (string, integer, decimal, boolean, date, dateTime, base64Binary, enum, minOccurs/maxOccurs, nillable)

### Not supported
- RPC-style bindings (`use="encoded"`)
- `xsd:import` chains deeper than one level
- MTOM attachments
- WS-Security / WS-Addressing headers
- Recursive XSD types (represented as `unsupported` nodes with an `x-necromancer-unsupported` annotation)

### Apigee bundle limits
Flat and one-level nested request fields are handled by an AssignMessage template. Requests with deeper nesting use a generated `JS-Build-<Op>` JavaScript policy instead of a template.

### Unsupported XSD constructs
When the parser encounters an XSD construct it cannot represent, it emits an open schema (`{}`) with an `x-necromancer-unsupported: "<reason>"` annotation rather than failing. The generator still produces valid output — only that field is untyped.

---

## How Kiro was used

This project was built spec-first using Kiro's full workflow:

- **Spec-driven development** — requirements, design, and a day-by-day task list lived in `.kiro/specs/wsdl-necromancer/` before any code was written. Kiro's spec review caught 12 issues (contradictions, gaps, missing pieces, timeline risks) before implementation started.
- **Steering documents** — `integration-standards.md` encoded 22 years of enterprise integration conventions (naming, XSD→JSON mapping, fault mapping) and was included in every agent session that touched a generator.
- **Property-based tests** — `testing.md` defined 6 required fast-check properties (round-trip, escaping, tool names, determinism, schema agreement, never-crash), driven by the steering system into every test session.
- **MCP in development** — the tool tested itself: `.kiro/settings/mcp.json` pointed Kiro at the local `bin/necromancer.ts`, and Kiro's agent called CountryInfoService live to verify the full stack.

Full details in [`docs/KIRO_USAGE.md`](./docs/KIRO_USAGE.md).

---

## Contributing

Bug reports and pull requests are welcome. Before submitting a PR:

1. Run `npm test && npm run typecheck && npm run lint` — all must pass.
2. Add or update tests for any changed behaviour.
3. Keep the generated golden fixtures consistent (`npm run gen:fixtures`).

---

## License

[MIT](./LICENSE) © LakshmiKanth ChinnaSelvaraj
