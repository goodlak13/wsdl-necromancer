---
inclusion: always
---

# Integration standards (encode these in every generator)

These are the conventions an experienced enterprise integration team would expect. Treat them as non-negotiable unless the spec says otherwise.

## Naming
- MCP tool name: `<service>_<operation>` in snake_case, matching `^[a-zA-Z0-9_-]{1,64}$`. Collisions get a numeric suffix (`_2`). Must be stable across runs.
- OpenAPI path: `POST /<service>/<operation>` in kebab-case. `operationId` = camelCase of the operation name.
- Apigee: proxy name `<service>-v1` in kebab-case; base path `/legacy/<service>/v1`; policy names `<Type>-<Operation>` with the standard prefixes `EV-` (ExtractVariables), `AM-` (AssignMessage), `XJ-` (XMLToJSON), `JS-` (JavaScript), `RF-` (RaiseFault), `SA-` (SpikeArrest).
- JSON property names keep the XSD element local name exactly (no case changes) so engineers can trace fields back to the contract.

## Type mapping (XSD → JSON Schema)
| XSD | JSON Schema |
|---|---|
| string, token, normalizedString, anyURI | string |
| int, integer, long, short, byte (and unsigned variants) | integer |
| decimal, double, float | number (decimal may also be string when precision matters — document it) |
| boolean | boolean |
| date | string, format: date |
| dateTime | string, format: date-time |
| base64Binary | string, contentEncoding: base64 |
| enumeration restriction | enum |
| minOccurs="0" | property not in `required` |
| maxOccurs > 1 or "unbounded" | array of the item type |
| nillable="true" | type includes null |
| complexType/sequence or all | object with properties in declared order |
| choice | oneOf |
| anything unsupported | `{}` plus `x-necromancer-unsupported: "<reason>"` — never crash |

## SOAP fault → error mapping
| Fault | HTTP (OpenAPI/Apigee) | MCP tool result |
|---|---|---|
| SOAP 1.1 `Client` / SOAP 1.2 `Sender` | 400 | `isError: true` |
| SOAP 1.1 `Server` / SOAP 1.2 `Receiver` | 502 | `isError: true` |
| Timeout calling backend | 504 | `isError: true` |
| Non-SOAP / unparseable response | 502 | `isError: true` |
| Any other / unknown fault code | 502 | `isError: true` |

The error body always looks like:
```json
{ "error": { "code": "SOAP_FAULT", "faultCode": "...", "faultString": "...", "detail": "..." } }
```

## Contracts first
- The WSDL is the source of truth. Never invent fields that are not in the XSD.
- Every generated artifact includes a header comment/`info.description` naming the source WSDL URL and the generator version.
- Descriptions: use `xsd:documentation`/`wsdl:documentation` when present; otherwise generate a plain sentence from the operation name ("Calls the CapitalCity operation of CountryInfoService").

## Safety
- SSRF protection on every outbound call (see tech.md).
- Do not log full SOAP payloads; log operation name, duration and status only.
