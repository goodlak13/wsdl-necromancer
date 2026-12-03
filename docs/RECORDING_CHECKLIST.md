# Recording Checklist

Work through this list top to bottom before you press Record.

---

## 1. Software

Choose one recorder:

| Tool | Platform | Notes |
|------|----------|-------|
| **Loom** | macOS / Windows / web | Easiest upload; free tier is fine for < 5 min |
| **Kap** | macOS only | Great for GIF export; outputs MP4 too |
| **OBS Studio** | macOS / Windows / Linux | Most control; use "Recording" mode, not streaming |

Target settings regardless of tool:
- Resolution: **1920 × 1080** (1080p)
- Frame rate: **60 fps**
- Capture: **screen + system audio + microphone**
- Microphone: use a headset or external mic; built-in laptop mic picks up fan noise

---

## 2. Pre-recording setup

### App

- [ ] Decide: local dev server (`npm run dev` → http://localhost:3000) or live Vercel URL (`https://wsdl-necromancer.vercel.app`)
  - Use the **Vercel URL** if possible — it looks more polished and avoids `localhost` in the recording
  - If using local: run `npm run dev` and confirm the page loads before anything else
- [ ] Verify CountryInfoService loads and all four tabs render correctly with no console errors

### Browser

- [ ] Use a **clean browser profile** (no personal bookmarks, extensions, or saved passwords visible in the toolbar)
  - Chrome: `google-chrome --user-data-dir=/tmp/demo-profile`
  - Firefox: `firefox -P demo` (create a new profile)
- [ ] Turn off **notifications**: macOS → System Settings → Notifications → Do Not Disturb on
- [ ] Set browser to **dark mode** (matches the séance theme)
- [ ] Set browser zoom to **90%** so all tabs fit without horizontal scrolling
- [ ] Close all other browser tabs
- [ ] Clear the WSDL input field so it starts empty for the recording

### Desktop

- [ ] Close or hide all unrelated apps (Slack, email, etc.)
- [ ] Hide the Dock / Taskbar or move it off screen
- [ ] Set a neutral desktop wallpaper (plain dark is best)
- [ ] Plug in power — fans ramp up on battery under screen-capture load

### Kiro (for the MCP section)

- [ ] Confirm `.kiro/settings/mcp.json` points at the correct WSDL URL and the server connects
- [ ] Pre-stage the Kiro chat tab so you can switch to it in one click during the 0:50–1:20 segment
- [ ] Do a dry-run of the CountryInfoService `GetCountryInfo` call to make sure it succeeds

---

## 3. Recording

- [ ] Do a **30-second test recording** and play it back — check audio levels and that the full browser window is captured
- [ ] Read through [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) one final time
- [ ] Do one **full dry run** at real speed (don't pause; simulate the actual recording)
- [ ] Record for real
- [ ] Watch the full recording back before exporting

---

## 4. Post-recording

### Export

- [ ] Export as **MP4, H.264, AAC** — this is universally compatible
- [ ] File name: `wsdl-necromancer-demo.mp4`

### Create the README GIF

Pick the best 15-second clip (the tombstone-rise animation at ~0:20–0:50 works well).

Using **ffmpeg** (replace timestamps as needed):
```bash
# Extract the clip
ffmpeg -i wsdl-necromancer-demo.mp4 -ss 00:00:20 -t 15 -vf "fps=15,scale=960:-1:flags=lanczos" -c:v gif docs/demo.gif

# Optimise with gifsicle (optional but recommended)
gifsicle -O3 --lossy=80 docs/demo.gif -o docs/demo.gif
```

Target GIF size: **under 5 MB** so GitHub renders it inline.

- [ ] Place the GIF at `docs/demo.gif`
- [ ] Update `README.md` line `![Demo](docs/demo.gif)` to confirm the path is correct

---

## 5. Upload to YouTube

- [ ] Sign in to the YouTube account you want to use for the submission
- [ ] Click **Create → Upload video** and select `wsdl-necromancer-demo.mp4`

**Suggested metadata:**

| Field | Value |
|-------|-------|
| **Title** | WSDL Necromancer — Resurrect SOAP services as MCP tools, OpenAPI specs & Apigee bundles |
| **Description** | (see block below) |
| **Tags** | SOAP, WSDL, MCP, OpenAPI, Apigee, AI agents, Kiro, hackathon, Kiroween |
| **Visibility** | **Public** |
| **Category** | Science & Technology |

**Description template:**
```
WSDL Necromancer converts any legacy SOAP service into three modern artifacts:
• An MCP server so AI agents (Kiro, Claude) can call SOAP operations as tools
• An OpenAPI 3.1 spec for documentation and REST gateways
• An importable Google Apigee proxy bundle

Built for the Kiroween 2026 hackathon (Resurrection category), spec-first with Kiro.

🔗 Live app: https://wsdl-necromancer.vercel.app
🔗 GitHub: https://github.com/goodlak13/wsdl-necromancer
🔗 Devpost: <paste Devpost URL>

#KiroweenHackathon26
```

- [ ] Set visibility to **Public** before saving
- [ ] Copy the YouTube URL (format: `https://youtu.be/<id>`)

---

## 6. After upload

- [ ] Update `README.md`: replace `https://youtu.be/PLACEHOLDER` with the real YouTube URL
- [ ] Paste the YouTube URL into the Devpost submission's "Video demo URL" field
- [ ] Add the demo GIF to the Devpost project gallery if the submission form supports it
- [ ] Commit and push:
  ```bash
  git add docs/demo.gif README.md
  git commit -m "docs: add demo GIF and YouTube link"
  git push
  ```
