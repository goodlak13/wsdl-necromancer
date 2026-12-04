# How Kiro was used to build WSDL Necromancer

This document records where Kiro's features were used during the build — for the Devpost "How I used Kiro" section and for anyone who wants to replicate the workflow. It also records what went wrong and how it was fixed, because that is where most of the learning happened.

**Live app:** https://wsdl-necromancer.vercel.app

---

## 1. Spec-driven development

All three spec documents lived in `.kiro/specs/wsdl-necromancer/` before a single source file was written.

### requirements.md

Nine requirements in EARS format, covering WSDL ingestion, the intermediate representation (IR), MCP generation, OpenAPI generation, the Apigee bundle, the Try-it console, the séance UI, correctness guarantees, and submission readiness. Each requirement has numbered acceptance criteria that tasks and tests reference by ID (e.g. "Requirements 3.1").

On Nov 27, before any code, I asked Kiro to review the requirements, design and tasks against the steering documents and a five-day timeline. It found 12 issues and I applied all of them:

- **Contradictions** — `xsd:import` was both required and in the cut list (now a stretch goal); the "schema agreement" property (PBT #5) did not define "equivalent" (now: identical serialised output from the same helper).
- **Gaps** — no default HTTP code for unknown SOAP faults (now 502); the CLI `bin` registration was implied but not specified; the "Haunted Calculator" fallback mock was in the design but not the requirements.
- **Missing pieces** — the `wsdl-necromancer mcp <wsdlUrl>` CLI, the `bin` entry in `package.json`, and the `/api/mock-soap` route became explicit tasks.
- **Timeline risks** — the Apigee generator moved from Day 2 to Day 3 to unblock the codec work, and the last day was reserved for recording and submission.

### design.md

The stateless WSDL → IR → generators pipeline, the IR data model (`ServiceIR`, `OperationIR`, `ElementRef`, `SchemaNode`), one section per component with key decisions explained, and the testing strategy cross-referenced to the property numbers in `testing.md`. Kiro used it as the source of truth when implementing each component.

### tasks.md

A day-by-day task list with requirement links on every task, executed one task at a time in dependency order: IR types → parser → naming → fetch-safe → codecs → envelope → MCP server → OpenAPI → Apigee → API routes → UI.

---

## 2. Steering documents

Steering documents in `.kiro/steering/` are injected into agent sessions automatically, governed by their `inclusion` frontmatter.

- **`product.md`** (always) — one-liner, why the tool exists, the demo story, and non-goals, so agents don't drift (no WS-Security, no database).
- **`tech.md`** (always) — stack, the purity rule (no I/O in `src/core`), the determinism requirement, SSRF rules, npm commands.
- **`structure.md`** (always) — the project tree and naming conventions, so new files land in the right place.
- **`integration-standards.md`** (always) — the conventions from my enterprise-integration work, encoded once so every generator follows them:
  - **Naming:** MCP tools `<service>_<operation>`; OpenAPI `POST /<service>/<operation>`; Apigee policy prefixes `EV-`, `AM-`, `XJ-`, `JS-`, `RF-`, `SA-`.
  - **XSD → JSON Schema type mapping**, including nillable, arrays, `choice` → `oneOf`, and a never-crash fallback for unsupported constructs.
  - **SOAP fault → HTTP/MCP error mapping:** `Client`/`Sender` → 400, `Server`/`Receiver` → 502, timeout → 504.
  - **Contracts first:** the WSDL is the source of truth; no invented fields.
- **`testing.md`** (fileMatch `tests/**/*.ts`) — loaded only when editing tests; defines the six required property-based tests.

---

## 3. Property-based tests

Six properties from `testing.md`, implemented with [fast-check](https://fast-check.dev), with shared arbitraries in `tests/arbitraries.ts`:

| PBT | Property | Where |
|-----|----------|-------|
| #1 | Round-trip: `xmlToJson(S, jsonToXml(S, v))` deep-equals `v` | `tests/codec.pbt.test.ts` |
| #2 | Escaping: any Unicode string survives the round-trip | `tests/codec.pbt.test.ts` |
| #3 | Tool names are unique, stable and valid | `tests/pbt/naming.pbt.test.ts` |
| #4 | Determinism: same IR → identical output | `tests/openapi.test.ts` |
| #5 | Schema agreement: OpenAPI request schema = MCP inputSchema | `tests/openapi.test.ts` |
| #6 | Never crash: parser returns an IR or a typed `WsdlParseError` | `tests/core/wsdl/parse.test.ts` |

**The properties found two real issues that example-based tests missed:**

- **Dec 3 — duplicate operation names.** PBT #5 failed intermittently. After 183 random runs (seed 7417105), fast-check shrank the failure to two operations both named `P`: OpenAPI paths collided while MCP tools got a `_2` suffix, so the two contracts diverged. Since the WS-I Basic Profile forbids overloaded operations, the IR now assumes unique operation names and the test generator enforces it.
- **Dec 3 — empty elements.** While fixing a live bug (see Section 6), PBT #1 immediately caught that my fix broke round-tripping of empty objects (`<Foo/>` parsed as `""` instead of `{}`). One more line fixed it.

Final state: 398 tests across 18 files, all passing, and green in GitHub Actions CI.

---

## 4. MCP — the product is an MCP server, and Kiro was its first client

- **Local (stdio):** `.kiro/settings/mcp.json` points Kiro at `bin/necromancer.ts` running against the public CountryInfoService WSDL.
- **Hosted (Streamable HTTP):** after deploying, I pointed Kiro at the live endpoint instead:

```json
{
  "mcpServers": {
    "countryinfo": {
      "url": "https://wsdl-necromancer.vercel.app/api/mcp?wsdl=http%3A%2F%2Fwebservices.oorsprong.org%2Fwebsamples.countryinfo%2FCountryInfoService.wso%3FWSDL"
    }
  }
}
```

Asking Kiro "What is the capital city and currency of Peru?" made the agent call the SOAP service through the hosted MCP server and answer: **Lima, Nuevos Soles (PEN)**. (Peru renamed its currency to just "Sol" in 2016 — the legacy service still doesn't know. That's the kind of system this tool brings back to life.)

---

## 5. Hooks

Four hooks in `.kiro/hooks/`:

- **`test-core-on-save`** — on save under `src/core` or `src/generators`, run the matching unit and property tests and report any shrunk counterexample.
- **`standards-review-on-generator-change`** — on generator changes, review against `integration-standards.md`.
- **`regenerate-golden-on-wsdl-change`** — when a fixture WSDL changes, regenerate golden outputs and stop if a field disappears unexpectedly.
- **`log-kiro-usage`** — when a task is checked off, append an entry to this log.

**Lesson learned — hooks cost credits.** Every hook that asks the agent something consumes credits, and the logging hook fired on every task-status change. I built this on the free tier (50 credits/month), so on the final days I switched all four hooks off and ran tests manually. The hook files remain in the repo as the workflow I'd use with a paid plan. Also, the logging hook's entries had to be corrected by hand: it recorded some final tasks (video, Devpost, deployment) as done by Kiro when I actually did them myself, later.

---

## 6. What went wrong after "all tasks complete" — and how it was fixed

Kiro marked every task complete, and the local tests passed. Deploying for real surfaced four problems:

| # | Problem | Root cause | Fix |
|---|---------|------------|-----|
| 1 | CI failed at `npm ci` | `@eslint/js` 10 required eslint 10; the project used eslint 9. A local `npm install` tolerated it; CI's strict `npm ci` didn't | Aligned `@eslint/js` to v9; downgraded unused-variable lint rules to warnings |
| 2 | Kiro's "Deploy to Vercel" workflow failed | Needed Vercel API secrets that were never configured | Removed it; used Vercel's GitHub integration instead (deploys on every push, no secrets) |
| 3 | Live SOAP call returned `{}` | The real service replies with namespace-prefixed tags (`<m:CapitalCityResult>`); the response parser didn't strip prefixes. The test fixtures had no prefixes, so 398 green tests didn't catch it | Added `removeNSPrefix` to the parser, plus the empty-element fix caught by PBT #1 |
| 4 | "Try it" failed for built-in samples | The UI passed a sample ID to the Apigee tab but not to Try it, and the invoke API didn't accept samples | One precise prompt to Kiro (~1.2 credits): shared sample module, API and UI updated, tests and lint green |

---

## 7. Timeline

| Date | What happened |
|------|---------------|
| Nov 27 | Spec, steering and hooks written; Kiro spec review found 12 issues, all applied |
| Nov 28 – Dec 2 | Kiro executed the tasks: scaffold, fixtures, IR, parser, naming, fetch-safe, codecs, envelope, MCP server, CLI, OpenAPI, Apigee, mock SOAP, API routes, UI, docs |
| Dec 3 | Fixed the intermittent PBT #5 failure; fixed CI; deployed to Vercel; fixed live SOAP parsing and the samples bug |
| Dec 4 | Connected Kiro to the hosted MCP endpoint; Kiro answered a question via the live SOAP service; recorded the demo; submitted |

---

## 8. What I'd tell another integration engineer

- **Spec review before coding is the cheapest bug-finding there is.** Kiro found 12 issues in the spec in minutes, before a line of code existed.
- **Write your standards down once as steering.** Naming, type mapping and fault mapping came out consistent across MCP, OpenAPI and Apigee because every agent session read the same document.
- **Property-based tests find what you didn't think to test.** Both real bugs they caught were edge cases no hand-written fixture covered.
- **Green tests are not the same as working against a real legacy system.** The namespace-prefix bug only appeared against the live SOAP service. Test against the real thing early.
- **"Task complete" from an agent still needs an engineer's verification.** The agent marked everything done; deploying it for real exposed four issues. Reviewing and fixing those is where experience mattered.