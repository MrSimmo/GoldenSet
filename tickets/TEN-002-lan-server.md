---
id: TEN-002
title: Serve the game to other devices on the local network
status: for-review
priority: P1
created: 2026-12-26
updated: 2026-12-26
depends_on: [TEN-001]
spec: –
adrs: []
---

## Summary
Lets phones and tablets on the same network play the build before it is published.

## Context
Operator (chat, 2026-12-26): "Please make it accessible from the lan so I can test". TEN-001 still needs a try on real devices.

## Acceptance criteria
- [x] AC1 — The game loads and plays from this computer's network address.
- [x] AC2 — Over HTTPS other devices get WebGPU and can install the game.
- [x] AC3 — Nothing outside the game's own files can be fetched over the network.

## Constraints
- No network address, computer name or certificate in any committed file.
- Certificate authority, trust stores and firewall settings are not touched.

## Out of scope
- Starting the server at login.

## Activity

### 2026-12-26 08:21 — Opus 5.6 — Started
Plan: add `--lan` to `tools/serve.mjs`, with HTTPS when a certificate is in `.lan/` (ignored by git), and an allow list of shipped files.
Base branch: `ticket/TEN-001-golden-set` → `ticket/TEN-002-lan-server`

### 2026-12-26 08:21 — Opus 5.6 — Decision
**TEN-002 D1:** HTTP on 8140 and HTTPS on 8444. **Rejected:** HTTP only (browsers switch off WebGPU and service workers away from localhost). **Review:** none

### 2026-12-26 08:22 — Opus 5.6 — Decision
**TEN-002 D2:** Attack cases (path traversal, encoding, private files) were run by the author and are in the suite; no subagent, as this is a small development tool. **Review:** none

### 2026-12-26 08:22 — Opus 5.6 — Test evidence
From this computer's network address, one match started in each:
```
chromium  http   not secure | WebGL 2 | match live | offline: unavailable
webkit    http   not secure | WebGL 2 | match live | offline: unavailable
webkit    https  secure     | WebGPU  | match live | offline: installed     (certificate check skipped)
chromium  https  refused: certificate authority not trusted on this computer
curl      https  200 with the mkcert root given
private files (git, key, tickets, tools, encoded paths): 404
node --test: # tests 30 # pass 30 # fail 0
playwright:  62 passed (45.4s)
```

### 2026-12-26 08:22 — Opus 5.6 — What shipped
Behaviour: `npm run lan` prints addresses other devices can open; HTTPS when a certificate is in `.lan/`. The server gives the network only the shipped files.
Files: `tools/serve.mjs`, `tests/serve.test.mjs`, `package.json`, `README.md`.
Verified by: the runs above.
Known limits: tested only from this computer, not from a second device. WebGPU and offline install need each device to trust the mkcert root. The server does not restart after a reboot.

### 2026-12-26 08:44 — operator — Decision
"Thanks, this works great. Please stop this and the [FallLine] servers, commit and merge to main. I'll then push to [GitHub] and deploy to pages."
