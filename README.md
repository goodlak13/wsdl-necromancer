# 🕯️ WSDL Necromancer

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/ci.yml/badge.svg)](https://github.com/goodlak13/wsdl-necromancer/actions/workflows/ci.yml)

> Legacy SOAP services aren't dead — they're just waiting.

**Live app:** https://wsdl-necromancer.vercel.app
**Demo video:** [Watch on YouTube](https://youtu.be/PLACEHOLDER) *(link added after recording)*

WSDL Necromancer takes any SOAP/WSDL service and raises it as:

- **An MCP server** — every SOAP operation becomes a tool AI agents (Kiro, Claude, any MCP client) can call
- **An OpenAPI 3.1 spec** — JSON contracts mirroring the original XSD
- **A Google Apigee proxy bundle** — a ready-to-import REST façade over the SOAP backend

Built for the **Kiroween 2026** hackathon (Resurrection category), spec-first with [Kiro](https://kiro.dev).

---

## See it work

Ask an AI agent a plain-English question, and it answers by calling a decades-old SOAP service through the hosted MCP endpoint:

> **Q:** What is the capital city and currency of Peru?
> **A:** The capital city of Peru is Lima and the currency is Nuevos Soles (PEN).

Peru renamed its currency to just "Sol" in 2016. The legacy service still doesn't know — which is exactly the kind of system this tool brings back to life.

Or try it in the browser: open the [live app](https://wsdl-necromancer.vercel.app), pick a sample, and use the **Try it** tab.

---

## Features

- **MCP server** — over Streamable HTTP (hosted at `/api/mcp`) or stdio (local CLI)
- **OpenAPI 3.1 generation** — one `POST` path per operation; download as YAML or JSON
- **Apigee proxy bundle** — zip with conditional flows, ExtractVariables / AssignMessage / XMLToJSON policies, SpikeArrest, and a SOAP-fault FaultRule
- **"Try it" console** — invoke any operation from the browser with a schema-generated form; see the JSON result and latency
- **Séance-themed UI** — operations rise as tombstone cards; three built-in samples (CountryInfo, NumberConversion, and a self-hosted "Haunted Calculator")

---

## Architecture

```mermaid
flowchart LR
  A["WSDL URL / text / sample"] --> B["fetch-safe"]
  B --> C["wsdl/parse.ts"]
  C --> D[("IR (zod-validated)")]
  D --> E["openapi.ts"]
  D --> F["mcp-tools.ts"]
  D --> G["apigee/*"]
  F --> H["mcp-server.ts"]
  H --> I["/api/mcp (Streamable HTTP)"]
  H --> J["bin/necromancer (stdio)"]
  D --> K["soap-client.ts"]
  K --> H
  K --> L["/api/invoke (Try it)"]
  E --> M["Download YAML / JSON"]
  G --> N["Download zip"]
```

The pipeline is stateless: WSDL → IR → generators. The IR is validated with [zod](https://zod.dev) before any generator sees it, so MCP tools, the OpenAPI spec and the Apigee bundle are all built from the same model. An in-memory LRU cache avoids re-parsing the same WSDL within a warm instance.

---

## Use it with an AI agent

### Hosted (no install)

Add to `.kiro/settings/mcp.json` in Kiro (or the equivalent in any MCP client that supports remote servers), with your WSDL URL URL-encoded after `?wsdl=`:

```json
{
  "mcpServers": {
    "countryinfo": {
      "url": "https://wsdl-necromancer.vercel.app/api/mcp?wsdl=http%3A%2F%2Fwebservices.oorsprong.org%2Fwebsamples.countryinfo%2FCountryInfoService.wso%3FWSDL"
    }
  }
}
```

### Local (stdio)

From a clone of this repo:

```bash
npx tsx bin/necromancer.ts mcp <wsdlUrl>
```

Kiro config for the local server:

```json
{
  "mcpServers": {
    "wsdl-necromancer": {
      "command": "npx",
      "args": ["tsx", "bin/necromancer.ts", "mcp", "<wsdlUrl>"]
    }
  }
}
```

---

## Run it locally

**Prerequisites:** Node.js 20+

```bash
git clone https://github.com/goodlak13/wsdl-necromancer.git
cd wsdl-necromancer
npm install
npm run dev        # http://localhost:3000
```

### Tests

```bash
npm test               # 398 unit + property-based tests, fully offline
npm run test:pbt       # property tests only, 2,000 runs
npm run typecheck
npm run lint
```

Property-based tests use [fast-check](https://fast-check.dev). They caught two real edge cases during the build — see [`docs/KIRO_USAGE.md`](./docs/KIRO_USAGE.md#3-property-based-tests).

### Deploy

Deployed on Vercel via its GitHub integration: import the repo at vercel.com/new and deploy with the defaults. No environment variables are needed, and every push to `main` redeploys.

---

## Scope and limits

**Supported**
- SOAP 1.1 and 1.2, document/literal (wrapped and bare)
- Inline XSD in `wsdl:types`
- XSD primitives, enums, minOccurs/maxOccurs, nillable

**Not supported (yet)**
- RPC/encoded bindings, MTOM attachments, WS-Security / WS-Addressing
- External `xsd:import` chains
- Recursive XSD types — represented as open schemas with an `x-necromancer-unsupported` annotation rather than failing

**Apigee bundle**
- Generated and structure-tested (golden tests), but not yet imported into a live Apigee org. Treat it as a strong starting point, not a production proxy.

**Hosted demo**
- Outbound calls are SSRF-protected (no private/loopback addresses), time out after 10 seconds, and cap responses at 2 MB.

---

## How Kiro was used

- **Spec-driven development** — requirements, design and tasks in `.kiro/specs/` before any code; Kiro's spec review found 12 issues up front.
- **Steering** — `integration-standards.md` encodes enterprise integration conventions (naming, XSD→JSON mapping, SOAP fault mapping) used by every agent session.
- **Property-based testing** — six fast-check properties defined in `testing.md`.
- **Hooks** — test-on-save, standards review, golden regeneration and a usage log (in `.kiro/hooks/`).
- **MCP** — Kiro was the product's first client, locally and against the hosted endpoint.

The full story — including what broke after "all tasks complete" and how it was fixed — is in [`docs/KIRO_USAGE.md`](./docs/KIRO_USAGE.md).

---

## License

[MIT](./LICENSE) © LakshmiKanth ChinnaSelvaraj