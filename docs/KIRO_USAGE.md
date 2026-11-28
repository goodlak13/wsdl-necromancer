# How Kiro was used to build WSDL Necromancer

This log feeds the Devpost "How I used Kiro" write-up. A hook appends entries as tasks are completed; add your own notes too.

## Specs (spec-driven development)
- 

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
