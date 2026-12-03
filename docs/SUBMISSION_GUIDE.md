# Final Submission Guide

**Deadline: Thu Dec 4 by noon ET**

---

## Final Submission Steps

### Before 11:00 AM ET

1. [ ] Run: `npm run typecheck && npm run lint && npm test && npm run build`
2. [ ] Record demo video if not done; upload to YouTube; copy the URL
3. [ ] Record GIF (see RECORDING_CHECKLIST.md); add to `docs/demo.gif`; update `README.md`
4. [ ] `git add docs/demo.gif README.md && git commit -m "docs: add demo GIF" && git push`
5. [ ] Verify GitHub Actions CI is green on `main`
6. [ ] Verify live URL works: `npx tsx scripts/smoke-test.ts https://wsdl-necromancer.vercel.app`
7. [ ] Update `README.md` YouTube placeholder with real URL; push

### 11:00–11:30 AM ET — Devpost

8. [ ] Log into Devpost
9. [ ] Fill in all fields from `docs/DEVPOST_SUBMISSION.md`
10. [ ] Upload demo GIF as cover image
11. [ ] Add YouTube video URL
12. [ ] Add GitHub repo URL and live app URL
13. [ ] Review the submission preview
14. [ ] Click **Submit**

### 11:30 AM – Noon ET — LinkedIn

15. [ ] Copy the post from `docs/LINKEDIN_POST.md`
16. [ ] Update all placeholder URLs with real ones (live app, GitHub, YouTube)
17. [ ] Post on LinkedIn
18. [ ] Done ✓

---

## URL Placeholders to Replace

| Placeholder | Where to update |
|---|---|
| `https://wsdl-necromancer.vercel.app` | Verify after deploy; update README + LINKEDIN_POST.md |
| `https://github.com/goodlak13/wsdl-necromancer` | Confirm repo is public; update LINKEDIN_POST.md |
| `https://youtu.be/PLACEHOLDER` | Replace after YouTube upload; update README + LINKEDIN_POST.md |

---

## Quick Health Check Commands

```bash
# Full preflight
npm run typecheck && npm run lint && npm test && npm run build

# Smoke test against live URL (once deployed)
npx tsx scripts/smoke-test.ts https://wsdl-necromancer.vercel.app

# Confirm CI status
gh run list --branch main --limit 5
```
