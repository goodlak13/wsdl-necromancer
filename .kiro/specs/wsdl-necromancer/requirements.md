# Requirements Document

## Introduction
WSDL Necromancer converts a legacy SOAP service, described by a WSDL 1.1 document, into three modern artifacts: a callable MCP server for AI agents, an OpenAPI 3.1 specification, and an importable Google Apigee proxy bundle. It is delivered as a stateless web app with a spooky "séance" UI, a hosted MCP endpoint, and a CLI for running the MCP server locally over stdio.

Scope for the hackathon: SOAP 1.1 and 1.2, document/literal (wrapped and bare) binding style, inline XSD in `wsdl:types`, and one level of `xsd:import`/`xsd:include`.

## Requirements

### Requirement 1: Summon a WSDL
**User Story:** As an integration engineer, I want to provide a WSDL by URL or by pasting it, so that I can resurrect any SOAP service I have access to.

#### Acceptance Criteria
1. WHEN the user submits a WSDL URL THEN the system SHALL fetch it with a 10-second timeout and a 2 MB size cap.
2. WHEN the user pastes WSDL text THEN the system SHALL parse it without any network fetch, except for a single level of XSD imports referenced by absolute URL *(stretch goal — may be absent in the initial release; inline schemas are always supported)*.
3. IF the URL resolves to a private, loopback or link-local address, or uses a scheme other than http/https, THEN the system SHALL reject the request with a clear error message.
4. WHEN the user chooses a built-in sample THEN the system SHALL load it from the bundled fixtures.
5. IF the document is not a valid WSDL 1.1 THEN the system SHALL show a human-readable error naming the problem (for example, "No wsdl:service element found").

### Requirement 2: Build an Intermediate Representation (IR)
**User Story:** As a developer of this tool, I want a single validated IR of the service, so that every generator works from the same model.

#### Acceptance Criteria
1. WHEN a WSDL is parsed THEN the system SHALL produce an IR containing the service name, endpoint URL, SOAP version, target namespace and one entry per operation, with the operation name, SOAPAction, input schema, output schema and documentation.
2. WHEN an XSD construct is unsupported THEN the system SHALL represent it as an open schema with an `x-necromancer-unsupported` reason and SHALL NOT fail the whole parse.
3. The IR SHALL be validated with a zod schema before it is passed to any generator.
4. WHEN the same WSDL is parsed twice THEN the system SHALL produce identical IR.

### Requirement 3: Generate the MCP server
**User Story:** As an AI agent builder, I want every SOAP operation exposed as an MCP tool, so that agents like Kiro and Claude can call legacy services in plain English.

#### Acceptance Criteria
1. WHEN an IR is available THEN the system SHALL expose one MCP tool per operation, with the name, description and JSON `inputSchema` following integration-standards.md.
2. WHEN an agent calls a tool THEN the system SHALL build the SOAP envelope, call the endpoint with the correct SOAPAction and Content-Type, and return the response converted to JSON as the tool result.
3. IF the backend returns a SOAP fault THEN the tool result SHALL have `isError: true` and contain the fault code and fault string.
4. The system SHALL serve a hosted MCP endpoint over Streamable HTTP at `/api/mcp?wsdl=<url>`.
5. The system SHALL provide a CLI, `wsdl-necromancer mcp <wsdlUrl>`, that runs the same server over stdio.
6. WHEN the results are shown THEN the UI SHALL display a copy-ready MCP config snippet for Kiro (`.kiro/settings/mcp.json`) and for Claude.

### Requirement 4: Generate the OpenAPI specification
**User Story:** As an API platform engineer, I want an OpenAPI 3.1 spec of the SOAP service, so that I can document and govern it like a REST API.

#### Acceptance Criteria
1. WHEN an IR is available THEN the system SHALL generate OpenAPI 3.1 with one `POST` path per operation, request and response schemas, and error responses following the fault mapping.
2. The OpenAPI request schema for an operation SHALL be equivalent to that operation's MCP `inputSchema`.
3. The user SHALL be able to download the spec as YAML and as JSON.
4. The generated spec SHALL pass validation with an OpenAPI 3.1 validator.

### Requirement 5: Generate the Apigee proxy bundle
**User Story:** As an Apigee developer, I want a ready-to-import proxy bundle, so that I can put a REST/JSON façade in front of the SOAP backend in minutes.

#### Acceptance Criteria
1. WHEN an IR is available THEN the system SHALL generate a zip with the standard `apiproxy/` layout: the proxy descriptor, `proxies/default.xml`, `targets/default.xml`, `policies/`, and `resources/jsc/`.
2. For each operation the bundle SHALL include a conditional flow on `POST /<operation>` that extracts JSON fields, builds the SOAP envelope, sets SOAPAction, and converts the XML response back to JSON.
3. The bundle SHALL include a FaultRule that maps SOAP faults to the HTTP codes in integration-standards.md, and a SpikeArrest policy in the proxy PreFlow.
4. The policy and proxy names SHALL follow the naming conventions in integration-standards.md.

### Requirement 6: "Try it" console
**User Story:** As a user evaluating the tool, I want to invoke an operation from the browser, so that I can see the resurrection work without configuring an agent.

#### Acceptance Criteria
1. WHEN the user selects an operation THEN the UI SHALL render a form generated from the input schema.
2. WHEN the user submits the form THEN the system SHALL call the operation through the same runtime the MCP server uses and show the JSON result and the latency.
3. IF a fault occurs THEN the UI SHALL show the mapped error without crashing.

### Requirement 7: Séance user interface
**User Story:** As a judge or a first-time visitor, I want a polished, themed experience that is still clear, so that the demo is memorable and easy to follow.

#### Acceptance Criteria
1. The UI SHALL use a dark séance theme (candlelight, fog, tombstones) that meets WCAG AA contrast for all text.
2. WHEN operations are generated THEN each SHALL appear as a tombstone card with a staggered "rise" animation, and the animation SHALL be disabled when `prefers-reduced-motion` is set.
3. The results area SHALL have tabs: MCP, OpenAPI, Apigee, Try it.
4. The page SHALL work on desktop and mobile widths.

### Requirement 8: Correctness and quality
**User Story:** As a maintainer, I want strong automated guarantees, so that generated contracts can be trusted in an enterprise.

#### Acceptance Criteria
1. The system SHALL include the property-based tests listed in `.kiro/steering/testing.md`, and they SHALL pass in CI.
2. Every generator SHALL have golden snapshot tests for every WSDL in `fixtures/wsdl`.
3. The default test run SHALL NOT require network access.
4. GitHub Actions SHALL run typecheck, lint and tests on every push.

### Requirement 9: Submission readiness
**User Story:** As the hackathon entrant, I want the repo and app ready for judging, so that the submission is not disqualified.

#### Acceptance Criteria
1. The repository SHALL be public with an MIT license, and the `/.kiro` directory SHALL be committed.
2. The README SHALL include setup steps, the architecture diagram, a demo GIF and a "How Kiro was used" section.
3. The app SHALL be deployed at a public URL that stays available through Jan 29, 2027.
4. `docs/KIRO_USAGE.md` SHALL record how specs, steering, hooks, MCP and property-based tests were used during the build.
