# How Kiro was used to build WSDL Necromancer

This log feeds the Devpost "How I used Kiro" write-up. A hook appends entries as tasks are completed; add your own notes too.

## Specs (spec-driven development)
- **Nov 27 — Spec review before any code.** Seeded the spec (EARS requirements, IR-based design, day-by-day tasks), then asked Kiro to review it against the steering docs and a 5-day timeline. It found 12 issues and I applied all of them:
  - 2 contradictions — e.g. requirements promised xsd:import support while the cut list said it could be dropped; now marked as a stretch goal
  - 5 gaps/ambiguities — e.g. no default for unknown SOAP fault codes (now HTTP 502), and the PBT "schema agreement" property didn't define "equivalent"
  - 3 missing pieces — e.g. the CLI `bin` registration and the fallback "Haunted Calculator" mock service were never specified
  - 3 timeline risks — re-sequenced so the Apigee generator lands on Day 3 and Day 5 is free for the demo video
  - Takeaway: the same review I'd expect from a senior engineer on my team, done in minutes and before a single line of code. 

## Steering docs
- `product.md`, `tech.md`, `structure.md` — project context included in every session
- `integration-standards.md` — 22 years of integration conventions (naming, XSD→JSON type mapping, SOAP fault mapping) encoded so every generator follows them
- `testing.md` — loaded only when editing tests; defines the 6 required properties
- Notes:
  - 

## Agent hooks
- Regenerate golden outputs when a WSDL fixture changes
- Run related unit + property tests when core logic changes
- Review generators against integration standards
- Keep this usage log current
- Notes:
  - 

## MCP
- The product itself is an MCP server; Kiro was the first client used to test it (`.kiro/settings/mcp.json`)
- Notes:
  - 

## Property-based testing
- 

## Agent chat / vibe coding
- 

## What surprised me / what I'd tell another integration engineer
- 
