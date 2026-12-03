# WSDL Necromancer — Demo Script

Target length: ≤ 3 minutes. Each section has a hard time cap; trim pauses if running long.

---

## 0:00–0:20 — Hook (20 s)

**On screen:** séance landing page at the live Vercel URL.

**Say:**
> "SOAP services aren't dead. They're just waiting to be resurrected.
> WSDL Necromancer takes any legacy WSDL and conjures it into an MCP server,
> an OpenAPI spec, and an Apigee proxy bundle — in seconds.
> Let me show you."

**Action:** slowly scroll the landing page so the tombstone motif, the fog,
and the WSDL input box are all visible. No interaction yet.

---

## 0:20–0:50 — Summon (30 s)

**Say:**
> "I'll use the built-in CountryInfoService sample — a classic SOAP service
> that tells you the capital, currency, and flag of any country."

**Actions:**
1. Click **"CountryInfoService"** in the sample list (or paste the URL if samples are listed differently).
2. Click **Summon**.
3. Let the candlelight loader play — keep the camera on it for a beat.
4. Watch the tombstone cards rise one by one.

**Say (while cards are rising):**
> "Each card is one SOAP operation. The parser turned the XSD schemas
> into a validated IR, and every generator is working from the same model."

---

## 0:50–1:20 — MCP tab (30 s)

**Actions:**
1. Click the **MCP** tab.
2. Show the `.kiro/settings/mcp.json` config snippet on screen (zoom in if needed).
3. Switch to Kiro (or a recording of Kiro) where the `wsdl-necromancer` server is already connected.
4. Type: *"Use the CountryInfoService tool to look up Germany."*
5. Show Kiro calling `GetCountryInfo` and returning the JSON result (capital, currency, flag URL).

**Say:**
> "One config block in `.kiro/settings/mcp.json` and Kiro can call every
> operation as a first-class tool — no code, no glue layer."

---

## 1:20–1:50 — OpenAPI tab (30 s)

**Actions:**
1. Click the **OpenAPI** tab.
2. Scroll the spec preview to show a couple of paths — `POST /GetCountryInfo`, request schema, response schema.
3. Click **Download YAML**.
4. Briefly flash the downloaded file open in a text editor (optional — only if it doesn't cost time).

**Say:**
> "The same IR generates a full OpenAPI 3.1 spec — one POST path per operation,
> request and response schemas directly from the XSD.
> Download it as YAML or JSON and drop it into Swagger UI, Postman, or your gateway."

---

## 1:50–2:20 — Apigee tab (30 s)

**Actions:**
1. Click the **Apigee** tab.
2. Show the file-tree preview of the proxy bundle: `apiproxy/`, `proxies/default.xml`,
   `targets/default.xml`, `policies/`, `resources/jsc/`.
3. Click **Download zip**.

**Say:**
> "For teams already on Google Apigee, the bundle is ready to import.
> Every operation gets a conditional flow that handles JSON-to-SOAP conversion,
> sets the SOAPAction header, and maps SOAP faults back to HTTP status codes."

---

## 2:20–2:50 — Try it tab (30 s)

**Actions:**
1. Click the **Try it** tab.
2. Select the **GetCountryByName** (or similar) operation from the dropdown.
3. The form renders — fill in the `sCountryName` field with `"Germany"`.
4. Click **Submit**.
5. Show the JSON result panel with the response and the latency badge.

**Say:**
> "No agent required. The Try-it console calls the live SOAP endpoint through
> the same runtime the MCP server uses, so you can verify the resurrection
> right here in the browser."

---

## 2:50–3:00 — Outro (10 s)

**Actions:**
1. Quick cut to the GitHub repo page — show the name, stars, and the `.kiro/specs` directory in the file tree.
2. Quick cut to the Devpost submission page.

**Say:**
> "WSDL Necromancer — open source, MIT licensed, built spec-first with Kiro.
> Links in the description."

---

## Notes for the recording

- Keep cursor movement slow and deliberate; fast jumps are hard to follow at 1× speed.
- Zoom the browser to 90% before starting so all tabs are visible without horizontal scroll.
- If a live network call adds unexpected latency, narrate it: "The SOAP endpoint is real — this is a live call."
- The whole script is tight. Run through it once at full speed before recording for real.
