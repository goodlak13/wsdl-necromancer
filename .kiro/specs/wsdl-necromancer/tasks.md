# Implementation Plan

Target schedule (ET): Sat Nov 28 → Wed Dec 3. Submit Thu Dec 4 by noon ET.

## Day 1 — Sat: foundation + parser
- [ ] 1. Scaffold the project
  - Next.js (App Router, TS strict, Tailwind), vitest, fast-check, eslint, prettier
  - npm scripts from tech.md; GitHub Actions workflow (typecheck, lint, test)
  - Add the MIT LICENSE and README skeleton; confirm `/.kiro` is not gitignored
  - _Requirements: 8.4, 9.1_
- [ ] 2. Download the fixture WSDLs (CountryInfoService, Calculator, NumberConversion) into `fixtures/wsdl/`
  - _Requirements: 1.4, 8.2_
- [ ] 3. Define the IR types and zod schemas in `src/core/ir/types.ts`
  - _Requirements: 2.1, 2.3_
- [ ] 4. Implement `src/core/wsdl/parse.ts` (messages, parts, elements, named types, sequences, arrays, enums, optional, nillable, unsupported fallback)
  - Unit tests per fixture; PBT #6 (never crash)
  - _Requirements: 2.1, 2.2, 2.4, 1.5_
- [ ] 5. Implement `src/core/naming.ts` + PBT #3 (tool names)
  - _Requirements: 3.1_
- [ ] 5b. Implement `runtime/fetch-safe.ts` (timeout, size cap, SSRF checks) with unit tests
  - Moving here from Day 2 — it is independent and unblocks nothing that can't wait
  - _Requirements: 1.1, 1.3_

## Day 2 — Sun: codec + SOAP runtime + MCP server
- [ ] 6. Implement `codec/json-to-xml.ts` and `codec/xml-to-json.ts`
  - Write `tests/arbitraries.ts` (SchemaNode + matching value arbitraries)
  - PBT #1 (round-trip) and PBT #2 (escaping)
  - _Requirements: 3.2, 8.1_
- [ ] 7. Implement `soap/envelope.ts` (build, parse, fault detection for 1.1 and 1.2)
  - _Requirements: 3.2, 3.3_
- [ ] 9. Implement `runtime/soap-client.ts` and `generators/mcp-tools.ts`, `runtime/mcp-server.ts`
  - _Requirements: 3.1, 3.2, 3.3_
- [ ] 10. Implement `bin/necromancer.ts` (stdio) and test it in Kiro via `.kiro/settings/mcp.json`
  - Add `"bin": { "wsdl-necromancer": "./bin/necromancer.js" }` to `package.json` and confirm `npx wsdl-necromancer` resolves locally
  - **Milestone: a Kiro agent answers a question by calling CountryInfoService**
  - _Requirements: 3.5_

## Day 3 — Mon: OpenAPI + Apigee + API routes
- [ ] 11. Implement `generators/openapi.ts` + golden tests + OpenAPI validation test
  - PBT #4 (determinism), PBT #5 (schema agreement)
  - _Requirements: 4.1, 4.2, 4.3, 4.4_
- [ ] 14. Implement the Apigee generator (`apigee/*`) + zip + golden tests
  - Import the generated zip into an Apigee evaluation org if available; otherwise validate structure in tests
  - _Requirements: 5.1–5.4_
- [ ] 12. Implement `app/api/summon`, `app/api/invoke`, `app/api/mcp` (Streamable HTTP), plus the LRU cache
  - _Requirements: 1.1–1.5, 3.4, 6.2_
- [ ] 13. Add the `/api/mock-soap` "Haunted Calculator" fallback service + fixture (`fixtures/wsdl/haunted-calculator.wsdl`)
  - _Requirements: design risk mitigation_

## Day 4 — Tue: UI + docs
- [ ] 15. Build the séance UI: input, samples, summoning state, tombstone cards, tabs, Try-it form generated from schema, reduced-motion support, mobile layout
  - Apigee tab calls `POST /api/apigee` lazily on first open; all other tabs use the `summon` response
  - _Requirements: 6.1–6.3, 7.1–7.4_
- [ ] 17. Draft README (setup, architecture diagram, scope/limits, "How Kiro was used") and `docs/KIRO_USAGE.md`
  - Writing in parallel with UI build keeps Day 5 clear for video and submission
  - _Requirements: 9.2, 9.4_

## Day 5 — Wed: ship
- [ ] 16. Deploy to Vercel; run the live tests against the deployed URL
  - _Requirements: 9.3_
- [ ] 17b. Finish and polish README (add demo GIF after recording) and `docs/KIRO_USAGE.md`
  - _Requirements: 9.2, 9.4_
- [ ] 18. Record the demo video (under 3 min), upload it to YouTube as public
- [ ] 19. Complete the Devpost submission fields; final check of the rules checklist

## Day 6 — Thu (before noon ET)
- [ ] 20. Submit on Devpost. Publish the LinkedIn post starting with `#KiroweenHackathon26`.

## Cut list (drop in this order if behind schedule)
1. `xsd:import` support → fixtures with inline schemas only
2. Apigee deep-nesting JS builder → flat/one-level only
3. SOAP 1.2 → 1.1 only
4. Try-it form generation → raw JSON textarea
