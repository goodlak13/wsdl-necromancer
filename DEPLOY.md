# Deployment guide

This project is a Next.js App Router application. The recommended hosting target is Vercel.

---

## First-time Vercel setup

1. **Install the Vercel CLI globally** (once):
   ```bash
   npm install -g vercel
   ```

2. **Log in**:
   ```bash
   vercel login
   ```

3. **Link the project to Vercel** (run once at the repo root):
   ```bash
   vercel link
   ```
   Accept the prompts. This creates `.vercel/project.json` with `orgId` and `projectId`.
   The `.vercel/` directory is gitignored — these values must be added as repository secrets
   for CI to work (see below).

4. **Deploy to production**:
   ```bash
   vercel --prod --yes
   ```
   The CLI prints the production URL (e.g. `https://wsdl-necromancer.vercel.app`).

---

## Automated deployment via GitHub Actions

The workflow at `.github/workflows/deploy.yml` deploys every push to `main`.

### Required repository secrets

Add these in **Settings → Secrets and variables → Actions**:

| Secret name        | Where to find it                                                                            |
|--------------------|---------------------------------------------------------------------------------------------|
| `VERCEL_TOKEN`     | Vercel dashboard → Account settings → Tokens                                                |
| `VERCEL_ORG_ID`    | `.vercel/project.json` → `orgId` (after `vercel link`)                                     |
| `VERCEL_PROJECT_ID`| `.vercel/project.json` → `projectId` (after `vercel link`)                                 |

### Workflow behaviour

- Runs `typecheck`, `lint`, and `test` before deploying, so a failing build never reaches production.
- After deploying, runs `scripts/smoke-test.ts` against the live URL.

---

## Function timeout

`vercel.json` at the repo root raises the default 10-second function timeout to 30 seconds for all API routes. This covers slow SOAP backends and large WSDLs.

---

## Smoke tests

Run the smoke tests against any deployed URL (local dev server, preview, or production):

```bash
# Against the production URL:
npx tsx scripts/smoke-test.ts https://wsdl-necromancer.vercel.app

# Against a local dev server:
npm run dev &
npx tsx scripts/smoke-test.ts http://localhost:3000
```

The script exits with code 0 when all checks pass, or 1 if any fail.

Checks performed:
- `GET /` — UI loads (HTTP 200)
- `POST /api/summon` with each built-in sample (calculator, countryinfo, numberconversion)
- `POST /api/summon` with an unknown sample → 400
- `POST /api/summon` with a loopback URL → 400 (SSRF guard)
- `POST /api/invoke` with missing WSDL fields → 400 (endpoint is reachable)
- `GET /api/mcp` — route exists (not 404)

---

## Environment variables

No environment variables are required for the basic deployment. All configuration is derived at runtime from the WSDL input. If you add secrets (API keys, monitoring tokens) in the future, store them in Vercel's Environment Variables UI — never in source code.
