---
inclusion: always
---

# Product: WSDL Necromancer

## One-liner
Raise any legacy SOAP/WSDL service from the dead as (1) an MCP server AI agents can call, (2) an OpenAPI 3 spec, and (3) an importable Google Apigee proxy bundle.

## Why it exists
Enterprises still run critical business logic behind SOAP services (Oracle OSB/SOA, webMethods, .NET WCF, Axis). These services are stable and trusted but invisible to AI agents. Rewriting them is expensive and risky. WSDL Necromancer wraps them instead of replacing them.

## Hackathon context
- Event: Kiroween 2026 (Devpost). Category: **Resurrection** — revive an obsolete technology with modern approaches.
- Hard deadline: Thu Dec 4, 2026, 2:00 pm PT. Scope must fit ~5 build days.
- Judged on: Potential Impact, Technological Implementation, Design, Innovation, Presentation (equal weight).
- Must visibly use Kiro: specs, steering, hooks, MCP, property-based testing.

## Target users
- Integration engineers and API platform teams (Apigee, OSB, MuleSoft, webMethods).
- AI/agent builders who need to reach legacy back-office systems.

## Demo story (3-minute video)
1. Paste a public WSDL (e.g. CountryInfoService) → click **Summon**.
2. Operations appear as tombstones that "rise" one by one.
3. Copy the MCP config → paste into Kiro → ask the agent in plain English ("What's the capital and currency of Peru?") → agent calls the 20-year-old SOAP service and answers.
4. Download the OpenAPI spec and the Apigee proxy zip.
5. Show the Kiro spec, hooks, and property-based tests that built it.

## Non-goals (for the hackathon)
- WS-Security, MTOM attachments, RPC/encoded style, external XSD imports beyond one level.
- Persisting user data or accounts. The app is stateless.
- Using any employer (Travel + Leisure Co.) code, WSDLs or data. Public demo services only.

## Tone
Spooky-fun on the surface (séance, tombstones, "raised from the dead"), enterprise-serious underneath. Never let the theme hide information an engineer needs.
