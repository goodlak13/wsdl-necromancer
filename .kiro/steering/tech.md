---
inclusion: always
---

# Tech stack and constraints

## Stack
- Language: **TypeScript** (strict mode) on Node.js 20+.
- Web app: **Next.js** (App Router) deployed to **Vercel** (free tier). Stateless; no database.
- MCP: official **@modelcontextprotocol/sdk** (TypeScript). Hosted transport: Streamable HTTP via a Next.js route handler. Local transport: stdio CLI.
- XML: **fast-xml-parser** for parsing WSDL/XSD and SOAP responses, and for building SOAP envelopes.
- Zip: **jszip** for the Apigee bundle.
- Validation: **zod** for runtime validation of inputs and of the intermediate representation.
- Testing: **vitest** for unit tests, **fast-check** for property-based tests.
- Styling: Tailwind CSS.

## Rules
- Pure functions in `src/core` — no network, no filesystem, no framework imports. All I/O lives at the edges (`src/runtime`, `app/`).
- Every generator takes the Intermediate Representation (IR) as input and returns strings/bytes. Generators never re-read the WSDL.
- Deterministic output: same WSDL → byte-identical OpenAPI, MCP tool list and Apigee bundle (stable key order, no timestamps). This keeps snapshot tests meaningful.
- Network fetches (WSDL download, SOAP calls) must have: 10 s timeout, 2 MB response cap, http/https only, and must reject private/loopback/link-local IPs (SSRF protection).
- No secrets in the repo. No telemetry.
- Prefer small dependencies. Ask before adding a new one.

## Commands
- `npm run dev` — local Next.js
- `npm test` — vitest (unit + property tests)
- `npm run test:pbt` — property tests only, with higher run counts
- `npm run gen:fixtures` — regenerate golden outputs for every WSDL in `fixtures/wsdl`
- `npm run lint` / `npm run typecheck`
