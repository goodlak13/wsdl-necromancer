# Submission Rules Checklist

Final pre-submission check for the Kiroween 2026 hackathon.
Tick each item before clicking Submit on Devpost.

---

## Repository

- [ ] Repository is public on GitHub (`https://github.com/goodlak13/wsdl-necromancer`)
- [ ] MIT `LICENSE` file is at repo root ✓ *(file exists; © LakshmiKanth ChinnaSelvaraj)*
- [ ] `/.kiro` directory is committed and **not** in `.gitignore` ✓ *(`.gitignore` explicitly notes "never ignore `/.kiro`")*
- [ ] `README.md` has setup steps, the architecture (Mermaid diagram), demo GIF, and "How Kiro was used" section ✓ *(all present; replace `docs/demo.gif` placeholder with actual GIF)*
- [ ] `docs/KIRO_USAGE.md` documents spec, steering, hooks, MCP, and PBT use ✓ *(complete)*

---

## App

- [ ] Live URL is public and accessible: `https://wsdl-necromancer.vercel.app`
- [ ] App stays available through **Jan 29, 2027** (Vercel hobby plan — confirm project is not on a trial that expires sooner)
- [ ] `/api/mcp?wsdl=<url>` endpoint responds correctly (Streamable HTTP MCP)
- [ ] `/api/summon` and `/api/invoke` endpoints respond correctly
- [ ] `npx wsdl-necromancer mcp <url>` works from a clean machine (test with `npx tsx bin/necromancer.ts mcp <url>` locally first)
- [ ] Apigee bundle downloads as a valid zip from the UI

---

## Hackathon requirements

- [ ] Uses **Kiro** throughout the build (specs, steering, MCP self-testing, PBTs) — documented in `docs/KIRO_USAGE.md`
- [ ] Demo video is **under 3 minutes** and published as **public** on YouTube
- [ ] Devpost submission is complete — all fields filled (`docs/DEVPOST_SUBMISSION.md` is the draft)
- [ ] LinkedIn post starts with `#KiroweenHackathon26` — draft and schedule before noon ET on the submission day

---

## Code quality

- [ ] `npm run typecheck` passes (zero TypeScript errors)
- [ ] `npm run lint` passes (zero ESLint errors)
- [ ] `npm test` passes — all tests green, no skipped property tests
- [ ] `npm run build` produces a clean production build (zero Next.js build errors)
- [ ] GitHub Actions CI is **green on `main`** (typecheck + lint + test workflow)

---

## Content final review

- [ ] `README.md` demo GIF is a real recording, not the placeholder comment
- [ ] YouTube video URL in README and Devpost is the live link, not `PLACEHOLDER`
- [ ] GitHub source-code URL in Devpost matches the actual public repo URL
- [ ] Architecture diagram in README renders correctly on GitHub (Mermaid)
- [ ] "How Kiro was used" section in README links to `docs/KIRO_USAGE.md`

---

## Quick verification commands

Run these locally immediately before submitting:

```bash
# Full quality gate
npm run typecheck && npm run lint && npm test && npm run build

# Smoke test against the live deployment (replace URL if different)
npx tsx scripts/smoke-test.ts https://wsdl-necromancer.vercel.app

# Verify .kiro is not gitignored
git ls-files .kiro | head -5   # should print tracked files, not empty
```

If any command fails, fix it before submitting. A broken CI on the main branch at submission time is a disqualifier.
