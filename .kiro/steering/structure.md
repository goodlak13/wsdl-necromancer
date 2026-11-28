---
inclusion: always
---

# Project structure

```
/.kiro/                     Kiro specs, steering, hooks (NEVER gitignore)
/app/                       Next.js App Router
  page.tsx                  Séance UI: input WSDL → summon → results
  api/summon/route.ts       POST { wsdlUrl | wsdlText } → { ir, openapi, mcpConfig }
  api/apigee/route.ts       POST { wsdlUrl | wsdlText } → application/zip
  api/mcp/route.ts          Hosted MCP endpoint (Streamable HTTP), ?wsdl=<url>
  api/invoke/route.ts       POST { wsdlUrl, operation, args } → JSON result ("Try it" console)
/src/core/                  Pure logic, no I/O
  wsdl/parse.ts             WSDL 1.1 + inline XSD → IR
  ir/types.ts               IR types + zod schemas
  naming.ts                 Name sanitising (tool names, paths, Apigee policy names)
  codec/json-to-xml.ts      JSON args → SOAP body XML (schema-driven)
  codec/xml-to-json.ts      SOAP response XML → JSON (schema-driven)
  soap/envelope.ts          Build SOAP 1.1/1.2 envelopes; parse faults
/src/generators/
  openapi.ts                IR → OpenAPI 3.1 (YAML + JSON)
  mcp-tools.ts              IR → MCP tool definitions (name, description, inputSchema)
  apigee/                   IR → Apigee proxy bundle files → zip
/src/runtime/
  fetch-safe.ts             SSRF-safe fetch with timeout + size cap
  soap-client.ts            Call a SOAP operation using IR + codec
  mcp-server.ts             Build an McpServer from IR (shared by hosted + stdio)
/bin/necromancer.ts         CLI: `npx wsdl-necromancer mcp <wsdlUrl>` (stdio MCP)
/fixtures/wsdl/             Public WSDLs used for tests (checked in)
/fixtures/golden/           Golden generator outputs per fixture
/tests/                     *.test.ts (unit), *.pbt.test.ts (property-based)
/docs/                      Screenshots, architecture diagram, KIRO_USAGE.md
```

## Conventions
- File names: kebab-case. Types: PascalCase. Functions: camelCase.
- One exported responsibility per file in `src/core`.
- Tests live in `/tests`, mirroring the `src` path (`tests/core/codec/json-to-xml.pbt.test.ts`).
