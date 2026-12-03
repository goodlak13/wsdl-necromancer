# LinkedIn Post Draft

---

#KiroweenHackathon26 — I just shipped **WSDL Necromancer** 🧟, and yes, it does exactly what it sounds like.

WSDL Necromancer raises legacy SOAP web services from the dead and hands them to modern AI agents. You drop in a WSDL URL, and it generates a live MCP server, an OpenAPI 3.1 spec, and an Apigee bundle — in one shot. Any AI agent that speaks MCP can now call 30-year-old SOAP services without knowing a single XML namespace.

**The technical highlight:** the bridge goes WSDL → Intermediate Representation → MCP tool definitions + JSON↔XML codec + SOAP envelope builder. The AI sees clean JSON tool calls; the SOAP service sees nothing has changed. It works against real, production SOAP services right now.

**How Kiro helped:** Kiro drove the entire spec-first workflow — requirements → design → task breakdown → implementation. Each day's work started from a generated task checklist, and Kiro's agents wrote the IR types, the round-trip codec PBTs, the OpenAPI generator, and the API routes while I focused on architecture decisions and integration testing. This project would have taken three weeks solo; with Kiro it shipped in five days.

🔗 Live app: https://wsdl-necromancer.vercel.app *(update before posting)*
🐙 GitHub: https://github.com/goodlak13/wsdl-necromancer *(update before posting)*
🎬 Demo: https://youtu.be/PLACEHOLDER *(update before posting)*

#Kiro #MCP #SOAP #OpenAPI #Hackathon
