# Build instructions

OpenGate Levi Edition is a **web app only** (PWA). The Electron desktop app, Flatpak and Windows installer were dropped on 2026-12-13; older release notes (`docs/RELEASE-*.md`) still describe them as history.

From the source root, use Node.js 22 LTS (22.12 or newer within 22.x) and npm:

```sh
npm ci
npm run typecheck
npm test
npm run build
```

`dist/` is the whole site. Publish it with [DEPLOY_WEB.md](DEPLOY_WEB.md). For development with hot reload, use `npm run dev`; to try the built site locally, `npm run preview`.

The Vite bundle includes a wall-clock-generated service worker cache version, so repeat builds are not byte-identical.
