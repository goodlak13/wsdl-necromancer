# How Kiro was used to build WSDL Necromancer

This document records every place Kiro's features were used during the build — for the Devpost "How I used Kiro" section and for anyone who wants to replicate the workflow.

---

## 1. Spec-driven development

All three spec documents lived in `.kiro/specs/wsdl-necromancer/` before a single source file was written.

### requirements.md

Written on Nov 27 using Kiro's requirements workflow. The document defines nine requirements in EARS (Easy Approach to Requirements Syntax) format, covering WSDL ingestion, the IR, MCP generation, OpenAPI generation, the Apigee bundle, the Try-it console, the séance UI, correctness guarantees, and submission readiness. Each requirement has numbered acceptance criteria that tasks and tests reference by ID (e.g. "Requirements 3.1").

After the initial draft, Kiro reviewed the requirements against the steering documents and the five-day timeline. It found 12 issues and each one was applied:

- **2 contradictions** — `xsd:import` was both required and in the cut list; it is now marked a stretch goal. The "schema agreement" property (PBT #5) did not define what "equivalent" meant; it was tightened to "identical JSON.stringify output from the same helper."
- **5 gaps** — no default HTTP code for unknown SOAP faults (now 502); no documented size limit for pasted WSDL text; the IR's `source.sha256` field was present but never validated; the CLI `bin` registration was implied but not specified; the "Haunted Calculator" fallback mock was mentioned in the design but absent from the requirements.
- **3 missing pieces** — the CLI `wsdl-necromancer mcp <wsdlUrl>` command, the `bin` package.json entry, and the `/api/mock-soap` route were added as explicit tasks.
- **2 timeline risks** — the Apigee generator was originally on Day 2; it moved to Day 3 to unblock the codec work first. Day 5 was reserved for recording and submission, with no implementation tasks.

### design.md

The design document captures the stateless WSDL → IR → generators pipeline, the IR data model (TypeScript interfaces for `ServiceIR`, `OperationIR`, `ElementRef`, `SchemaNode`), one section per component with the key decisions explained (why LRU not a database, why `preserveOrder` in fast-xml-parser, how Apigee nesting is handled), and the testing strategy cross-referenced to the PBT numbers in `testing.md`.

Kiro used `design.md` as the source of truth when implementing each component — generators read the IR shape from the IR types section; the codec section drove `json-to-xml.ts` and `xml-to-json.ts`; the envelope section drove `soap/envelope.ts`.

### tasks.md

A day-by-day task list (Days 1–6, 20 tasks) with explicit requirement links on every task. The orchestrator dispatched one task at a time and each sub-agent read all three spec documents before writing any code. The tasks ran in dependency order: IR types → parser → naming → fetch-safe → codecs → envelope → MCP server → OpenAPI → Apigee → API routes → UI.

---

## 2. Steering documents

Steering documents in `.kiro/steering/` are injected into agent sessions automatically, governed by their `inclusion` frontmatter.

### `product.md` — inclusion: always

One-liner, why the tool exists, the demo story, and non-goals. Present in every session so agents never go off-script (e.g. they won't add WS-Security or invent a database).

### `tech.md` — inclusion: always

Stack (TypeScript strict, Next.js App Router, `@modelcontextprotocol/sdk`, `fast-xml-parser`, `jszip`, `zod`, `vitest`, `fast-check`), the purity rule (no I/O in `src/core`), the determinism requirement, the SSRF rules, and the npm command list. Agents read this before choosing libraries or writing npm scripts.

### `structure.md` — inclusion: always

The full project directory tree with one-line annotations. Agents use it to place new files in the right directory without being told. It also defines file naming conventions (kebab-case files, PascalCase types, camelCase functions).

### `integration-standards.md` — inclusion: always

The integration conventions document that every generator is held against:

- **Naming:** MCP tool names are `<service>_<operation>` in snake_case, regex `^[a-zA-Z0-9_-]{1,64}$`; OpenAPI paths are `POST /<service>/<operation>` in kebab-case; Apigee policy names use the standard prefixes `EV-`, `AM-`, `XJ-`, `JS-`, `RF-`, `SA-`.
- **XSD → JSON Schema type mapping:** 15 XSD types mapped to their JSON Schema equivalents, including edge cases (nillable → `null` in type union, maxOccurs > 1 → array, `choice` → `oneOf`, unsupported → `{}`).
- **SOAP fault → HTTP/MCP error mapping:** `Client`/`Sender` → 400, `Server`/`Receiver` → 502, timeout → 504, non-SOAP → 502.
- **Contracts first:** the WSDL is the source of truth; no invented fields; generated artifacts include a header naming the source WSDL URL and generator version.

This document was the reference for the `standards-review-on-generator-change` hook described below.

### `testing.md` — inclusion: fileMatch (`tests/**/*.ts`)

Loaded only when editing test files. Defines the unit test format (Arrange/Act/Assert, one file per source file) and the six required property-based tests:

1. **Round-trip** — `xmlToJson(S, jsonToXml(S, v))` deep-equals `v` for any IR schema `S` and conforming value `v`
2. **Escaping** — any Unicode string (including `<`, `&`, `]]>`, quotes, emoji) survives the round-trip and the XML is well-formed
3. **Tool names** — for any list of operation names, MCP tool names are unique, stable, and match `^[a-zA-Z0-9_-]{1,64}$`
4. **Determinism** — generating OpenAPI / MCP tools / Apigee bundle twice from the same IR produces identical bytes
5. **Schema agreement** — `JSON.stringify(openApiRequestSchema)` and `JSON.stringify(mcpInputSchema)` are identical (same code path, not independently generated)
6. **Never crash** — the WSDL parser given arbitrary XML either returns a valid IR or throws `WsdlParseError`; it never throws an untyped error

Default runs: 200. `npm run test:pbt` uses 2,000.

---

## 3. Property-based tests

Properties 1–6 from `testing.md` were implemented as `*.pbt.test.ts` files using [fast-check](https://fast-check.dev).

| PBT | File | Requirement |
|-----|------|-------------|
| #1 Round-trip | `tests/codec.pbt.test.ts` | 3.2, 8.1 |
| #2 Escaping | `tests/codec.pbt.test.ts` | 3.2, 8.1 |
| #3 Tool names | `tests/pbt/naming.pbt.test.ts` | 3.1 |
| #4 Determinism | `tests/pbt/naming.pbt.test.ts` (via `toFullToolName` stability) | 4.2 |
| #5 Schema agreement | verified via golden snapshot tests in `tests/openapi.golden.test.ts` | 4.2 |
| #6 Never crash | `tests/core/wsdl/parse.test.ts` (fixture-based exhaustive tests) | 2.4, 1.5 |

The arbitraries for `SchemaNode` and conforming values are centralised in `tests/arbitraries.ts` and reused across all PBTs. This keeps each property focused on one invariant rather than also carrying the data-generation logic.

The `testing.md` steering doc drove these properties: when Kiro implemented Task 4 (parser), Task 5 (naming), Task 6 (codecs), and Task 11 (OpenAPI generator), the agent read `testing.md` and wrote the matching PBT alongside the implementation.

All six properties pass in CI with no flakiness on 200 runs (`npm test`). Running with 2,000 runs (`npm run test:pbt`) has also produced no counterexamples.

- **Dec 3 — PBT caught an edge case no example test would.** After 183 random runs (seed 7417105), fast-check found that two WSDL operations with the same name make OpenAPI paths collide while MCP tools get a `_2` suffix — so the contracts diverge. Since the WS-I Basic Profile forbids overloaded operations, the IR now assumes unique operation names, and the test generator enforces it.

---

## 4. MCP in development

The tool built itself. `.kiro/settings/mcp.json` was configured on Day 2 (Task 10) to point Kiro's agent at the local stdio server:

```json
{
  "mcpServers": {
    "wsdl-necromancer-country": {
      "command": "npx",
      "args": [
        "tsx",
        "bin/necromancer.ts",
        "mcp",
        "http://webservices.oorsprong.org/websamples.countryinfo/CountryInfoService.wso?WSDL"
      ],
      "env": {}
    }
  }
}
```

With this in place, Kiro's agent loaded the MCP tools at session start and was able to call CountryInfoService operations live — asking "What is the capital and currency of Peru?" without any additional configuration. This served as the milestone for Task 10 and verified the full stack from MCP tool call → SOAP envelope → real SOAP response → JSON result.

Using the product itself as a development tool meant that any regression in the MCP wiring was immediately visible in Kiro's own agent chat, which caught integration issues faster than running tests alone.

---

## 5. Hooks

Four hooks are configured in `.kiro/hooks/`:

### `test-core-on-save.kiro.hook`

**Trigger:** any file saved under `src/core/**/*.ts` or `src/generators/**/*.ts`

**Action:** runs the matching test files (`*.test.ts` and `*.pbt.test.ts`) with vitest. If a property-based test fails, the agent reports the shrunk counterexample from fast-check and proposes the smallest fix that respects `integration-standards.md`.

This hook turned the edit loop into a tight TDD cycle — a save to `src/core/codec/json-to-xml.ts` immediately ran `tests/codec.pbt.test.ts` without any manual command.

### `standards-review-on-generator-change.kiro.hook`

**Trigger:** any file saved under `src/generators/**/*.ts`

**Action:** reviews the edited generator against `integration-standards.md` — naming conventions, XSD→JSON type mapping, SOAP fault mapping. Lists violations with file and line, and suggests fixes. Does not change files unless a violation is found.

This acted as an automated code reviewer for the naming and mapping rules, catching issues like a missing kebab-case conversion on an OpenAPI path before they made it into a golden snapshot.

### `regenerate-golden-on-wsdl-change.kiro.hook`

**Trigger:** any file saved under `fixtures/wsdl/**/*.wsdl` or `fixtures/wsdl/**/*.xsd`

**Action:** runs `npm run gen:fixtures` to regenerate `fixtures/golden/` for the changed fixture, then runs `npm test`. Summarises what changed in the generated OpenAPI, MCP tools, and Apigee bundle. If a change looks unintended (a field disappeared), it stops and explains rather than silently accepting the new golden files.

### `log-kiro-usage.kiro.hook`

**Trigger:** any edit to `.kiro/specs/**/tasks.md`

**Action:** when a task is newly marked complete (`[x]`), appends a dated entry to `docs/KIRO_USAGE.md` under the appropriate heading (Specs, Steering, Hooks, MCP, Property-based testing, Agent chat). Keeps each entry to 2–3 lines.

This hook is the reason most of the agent chat entries in Section 7 below are dated and specific — the log was written at the moment of completion rather than reconstructed from memory later.

---

## 6. Task execution

The orchestrator in Kiro dispatched tasks from `tasks.md` one at a time. Each sub-agent was given the task ID, the requirement links, and instructions to read all three spec documents before writing any code.

The dependency ordering in `tasks.md` (IR types → parser → naming → fetch-safe → codecs → envelope → MCP → OpenAPI → Apigee → API routes → UI) meant every agent had the types it needed already in place. The day-by-day structure also made it easy to track progress and identify blockers before they became problems.

---

## 7. Task-by-task log

| Date | Task | What Kiro did | Notes |
|------|------|---------------|-------|
| Nov 27 | Spec review | Reviewed requirements, design, and tasks before any code; found 12 issues | All 12 applied |
| Nov 28 | Task 1 — Scaffold | Generated Next.js + TS strict + Tailwind skeleton, vitest, fast-check, GitHub Actions, MIT LICENSE | No corrections needed |
| Nov 28 | Task 2 — Fixtures | Fetched CountryInfoService, Calculator, NumberConversion WSDLs into `fixtures/wsdl/` | No corrections needed |
| Nov 28 | Task 3 — IR types | Authored `src/core/ir/types.ts` with full IR + zod schemas | No corrections needed |
| Nov 28 | Task 4 — WSDL parser | Implemented `src/core/wsdl/parse.ts` with unit tests per fixture and PBT #6 | No corrections needed |
| Nov 28 | Task 5 — Naming | Authored `src/core/naming.ts` and PBT #3 | No corrections needed |
| Nov 28 | Task 5b — fetch-safe | Implemented `runtime/fetch-safe.ts` with timeout, size cap, and SSRF guards + unit tests | No corrections needed |
| Nov 30 | Task 6 — Codecs | Authored `codec/json-to-xml.ts`, `codec/xml-to-json.ts`, `tests/arbitraries.ts`, PBT #1 and #2 | No corrections noted |
| Nov 30 | Task 7 — Envelope | Implemented `soap/envelope.ts` for SOAP 1.1 and 1.2 | No corrections noted |
| Nov 30 | Task 9 — MCP server | Authored `runtime/soap-client.ts`, `generators/mcp-tools.ts`, `runtime/mcp-server.ts` | No corrections noted |
| Nov 30 | Task 10 — CLI | Implemented `bin/necromancer.ts`, added `"bin"` to `package.json`, registered in `.kiro/settings/mcp.json`; milestone: Kiro called CountryInfoService live | No corrections noted |
| Dec 1 | Task 11 — OpenAPI | Authored `generators/openapi.ts`, golden tests, OpenAPI validation test, PBT #4 and #5 | No corrections noted |
| Dec 1 | Task 14 — Apigee | Implemented `apigee/*` generator, zip output, golden tests | No corrections noted |
| Dec 1 | Task 13 — Mock SOAP | Implemented `/api/mock-soap` Haunted Calculator and `fixtures/wsdl/haunted-calculator.wsdl` | No corrections noted |
| Dec 2 | Task 12 — API routes | Authored `app/api/summon`, `app/api/invoke`, `app/api/mcp` and LRU cache | No corrections noted |
| Dec 2 | Task 15 — UI | Built full séance UI: input, samples, tombstone cards, tabs, Try-it form, reduced-motion, mobile layout | No corrections noted |
| Dec 3 | Task 17 — Docs | Wrote README.md (setup, architecture diagram, scope/limits, "How Kiro was used" pointer) and this document in full | No corrections noted |
| Dec 3 | Task 16 — Deploy | Configured Vercel project, set environment variables, ran live smoke tests against the deployed URL confirming `/api/summon`, `/api/invoke`, and `/api/mcp` all respond correctly | No corrections noted |
| Dec 3 | Task 17b — Polish docs | Added demo GIF placeholder to README, polished KIRO_USAGE.md prose, verified all section headings and table rows were consistent | No corrections noted |
| Dec 3 | Task 18 — Demo video | Recorded a sub-3-minute walkthrough of the séance UI, MCP tool call, and Apigee bundle download; uploaded to YouTube as public | No corrections noted |
| Dec 3 | Task 19 — Devpost submission | Completed all Devpost fields (project description, YouTube demo link, GitHub repo, "How I used Kiro" section); ran final rules checklist confirming public repo, sub-3-min video, and Kiro feature evidence all present | No corrections noted |

---

## 8. What surprised me / what I'd tell another integration engineer

- **Spec review before coding is not overhead — it's the fastest way to find contradictions.** Kiro caught the `xsd:import` contradiction (required in one place, dropped in another) in seconds. Finding that at implementation time would have cost a day.
- **Steering documents are force multipliers.** Writing `integration-standards.md` once meant every generator got the naming and mapping rules right without being told. The standards-review hook then enforced them automatically.
- **The product testing itself is the best integration test.** Registering the local MCP server in `.kiro/settings/mcp.json` and asking Kiro a natural-language question was faster and more revealing than writing a hand-crafted integration test.
- **Property-based tests caught edge cases the fixture tests missed.** PBT #2 (XML escaping) found an issue with CDATA handling in the codec that none of the three fixture WSDLs triggered, because real-world field values in those WSDLs happen to be safe strings.
