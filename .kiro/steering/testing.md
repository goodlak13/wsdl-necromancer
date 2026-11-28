---
inclusion: fileMatch
fileMatchPattern: "tests/**/*.ts"
---

# Testing standards

## Unit tests (vitest)
- One test file per source file. Arrange / Act / Assert.
- Snapshot ("golden") tests for each generator against every WSDL in `fixtures/wsdl`. Golden files live in `fixtures/golden/<fixture>/`.

## Property-based tests (fast-check) — the heart of the correctness story
Name files `*.pbt.test.ts`. Default 200 runs; `npm run test:pbt` uses 2,000.

Required properties:
1. **Round-trip:** for any IR schema `S` and any JSON value `v` valid against `S`, `xmlToJson(S, jsonToXml(S, v))` deep-equals `v`.
2. **Escaping:** any unicode string (including `<`, `&`, `]]>`, quotes, emoji) survives the round-trip unchanged and the XML is well-formed.
3. **Tool names:** for any list of operation names, generated MCP tool names are unique, stable, and match `^[a-zA-Z0-9_-]{1,64}$`.
4. **Determinism:** generating OpenAPI / MCP tools / Apigee bundle twice from the same IR produces identical bytes.
5. **Schema agreement:** for any IR operation, `JSON.stringify(openApiRequestSchema)` and `JSON.stringify(mcpInputSchema)` are identical after both are produced by the same schema-serialisation helper (i.e., they are generated from the same code path, not independently).
6. **Never crash:** the WSDL parser, given arbitrary (fuzzed) XML, either returns an IR or throws a typed `WsdlParseError` — never anything else.

Write arbitraries (`fc.Arbitrary`) for IR schemas in `tests/arbitraries.ts` and reuse them.

## Live tests
Tests that hit real public SOAP services are tagged `@live` and excluded from the default run (`npm run test:live`). Never make the default test run depend on the network.
