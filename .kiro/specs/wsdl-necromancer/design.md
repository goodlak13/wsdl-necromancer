# Design Document

## Overview
A stateless pipeline: **WSDL → IR → generators**, with a shared **runtime** that calls SOAP backends for both the hosted MCP endpoint and the "Try it" console.

```mermaid
flowchart LR
  A[WSDL URL / text / sample] --> B[fetch-safe]
  B --> C[wsdl/parse.ts]
  C --> D[(IR — zod validated)]
  D --> E[openapi.ts]
  D --> F[mcp-tools.ts]
  D --> G[apigee/*]
  F --> H[mcp-server.ts]
  H --> I[/api/mcp — Streamable HTTP/]
  H --> J[bin/necromancer — stdio]
  D --> K[soap-client.ts]
  K --> H
  K --> L[/api/invoke — Try it/]
  E --> M[Download YAML/JSON]
  G --> N[Download zip]
```

## Key decisions
| Decision | Choice | Why |
|---|---|---|
| State | None; re-parse the WSDL per request, with an in-memory LRU cache (TTL 10 min) keyed by the URL's SHA-256. On Vercel, the cache is per-instance (no shared memory); cache hits only occur within a warm instance. This is acceptable — correctness does not depend on cache hits. | Works on Vercel serverless; no database to secure |
| Hosted MCP identity | `/api/mcp?wsdl=<encoded url>` | Shareable, stateless, easy to paste into Kiro |
| Schema model | The IR uses a JSON-Schema-like `SchemaNode` that also keeps XML facts (namespace, element vs attribute, order) | One model drives both the JSON Schema output and XML (de)serialisation |
| XML library | fast-xml-parser with `preserveOrder` for envelopes | Order matters in `xsd:sequence` |
| Apigee response transform | XMLToJSON policy plus a small JS policy that unwraps the Envelope/Body/Response wrapper | A built-in policy keeps the bundle familiar to Apigee engineers |

## Data model (IR)
```ts
type SoapVersion = '1.1' | '1.2';

interface ServiceIR {
  name: string;               // wsdl:service/@name
  endpoint: string;           // soap:address/@location
  soapVersion: SoapVersion;
  targetNamespace: string;
  documentation?: string;
  operations: OperationIR[];  // sorted by name for determinism
  source: { wsdlUrl?: string; sha256: string; generatorVersion: string };
}

interface OperationIR {
  name: string;
  soapAction: string;
  style: 'document-wrapped' | 'document-bare';
  input: ElementRef;          // root element of the SOAP body
  output: ElementRef;
  documentation?: string;
}

interface ElementRef { name: string; namespace: string; schema: SchemaNode; }

type SchemaNode =
  | { kind: 'primitive'; type: 'string'|'integer'|'number'|'boolean'; format?: string; enum?: string[]; nullable?: boolean }
  | { kind: 'object'; properties: Array<{ name: string; namespace?: string; schema: SchemaNode; required: boolean; attribute?: boolean }>; nullable?: boolean }
  | { kind: 'array'; items: SchemaNode; itemName: string }
  | { kind: 'choice'; options: SchemaNode[] }
  | { kind: 'unsupported'; reason: string };
```

## Components

### `src/core/wsdl/parse.ts`
- Resolves messages → parts → elements → types.
- Builds a symbol table of named complex/simple types, then resolves them recursively with cycle detection (a recursive type becomes `unsupported: "recursive type"` after a depth of 8).
- Throws `WsdlParseError` (typed `code` + `message`) for fatal problems only.
- When a generator encounters a `SchemaNode` with `kind: 'unsupported'`, it emits `{}` and adds `x-necromancer-unsupported: "<reason>"` as a sibling key (JSON Schema) or extension field (OpenAPI), matching the type mapping table in integration-standards.md.

### `src/core/codec`
- `jsonToXml(schema, value, ns)` walks the schema (not the value), so element order follows `xsd:sequence`; escapes text; omits optional absent fields; writes `xsi:nil="true"` for null when nullable.
- `xmlToJson(schema, xml)` walks the schema; coerces primitives; wraps a single element as an array when the schema says array (the classic SOAP→JSON pitfall).

### `src/core/soap/envelope.ts`
- `buildEnvelope(version, bodyXml)` and `parseResponse(version, xml) → { body } | { fault }`.
- Content-Type: 1.1 → `text/xml; charset=utf-8` + `SOAPAction` header; 1.2 → `application/soap+xml; charset=utf-8; action="..."`.

### `src/generators/mcp-tools.ts` and `src/runtime/mcp-server.ts`
- `toMcpTools(ir)` → `[{ name, description, inputSchema }]`.
- `createServer(ir)` registers each tool; the handler calls `soapClient.invoke(ir, op, args)` and returns `{ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result }`, or an error result on fault.
- On fault, the handler returns `{ isError: true, content: [{ type: 'text', text: JSON.stringify(faultPayload) }] }` with no `structuredContent` field. `faultPayload` follows the error body format in integration-standards.md: `{ "error": { "code": "SOAP_FAULT", "faultCode": "...", "faultString": "...", "detail": "..." } }`.

### `src/generators/openapi.ts`
- `toOpenApi(ir)` → an object; serialised with stable key ordering to YAML and JSON.
- Includes the shared `Error` schema and the 400/502/504 responses.

### `src/generators/apigee/`
```
apiproxy/
  <service>-v1.xml
  proxies/default.xml        PreFlow: SA-SpikeArrest; Flows: one per operation (POST /<op>)
  targets/default.xml        HTTPTargetConnection → ir.endpoint
  policies/
    EV-<Op>.xml              ExtractVariables from JSONPayload
    AM-<Op>-Envelope.xml     AssignMessage: SOAP envelope template + SOAPAction + Content-Type
    XJ-Response.xml          XMLToJSON
    JS-Unwrap.xml            JavaScript → resources/jsc/unwrap.js
    RF-SoapFault.xml         RaiseFault with the mapped status
  resources/jsc/unwrap.js
```
- Arrays and nested objects in the request: the AssignMessage template supports flat and one-level nested fields; deeper structures use a generated `JS-Build-<Op>` policy instead. Document this limit in the README.

### UI (`app/page.tsx`)
- States: idle → summoning (candle-flicker loader) → risen (tabs) → error (a "the spirits are silent" message plus the technical detail).
- Tabs: **MCP** (copy config for Kiro/Claude, tool list), **OpenAPI** (syntax-highlighted, download), **Apigee** (file tree preview, download zip), **Try it** (auto-generated form).
- The `summon` route returns `{ ir, openapi, mcpTools, mcpConfig }`. The Apigee zip is not included; the Apigee tab triggers a separate `POST /api/apigee` on first open (lazy load) or on download click.
- Samples: CountryInfoService, Calculator, NumberConversion (public services; also bundled as fixtures).

## Error handling
All API routes return `{ error: { code, message, detail? } }` with the HTTP status codes from integration-standards.md. Parser errors → 422. SSRF rejection → 400 with code `URL_NOT_ALLOWED`.

## Testing strategy
See `.kiro/steering/testing.md`. Property tests 1–6 map to Requirements 2.4, 3.1, 4.2 and 8.1. Golden snapshots cover all three generators for all fixtures.

## Risks
| Risk | Mitigation |
|---|---|
| Public demo SOAP services go down during judging | Bundle fixture WSDLs, and include a tiny mock SOAP responder (`/api/mock-soap`) used as a fallback "Haunted Calculator" service. The Haunted Calculator exposes two operations: `Add(a, b)` and `Subtract(a, b)`, both returning an integer. Its WSDL is bundled at `fixtures/wsdl/haunted-calculator.wsdl` and is the target endpoint when the Calculator sample is selected. |
| Vercel function time limits | 10 s backend timeout; keep cold-start small |
| Complex real-world WSDLs | Graceful `unsupported` nodes and a clear scope statement in the README |
