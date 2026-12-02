# Screenshot tools

Visual checks for design work. Use them before claiming a visual change is done: tests don't catch a button that became invisible.

```bash
npm run build
npx vite preview --port 4173 --strictPort &   # serve the built app
node tools/screens/capture.cjs /tmp/after       # every tab, desktop + iPad, using the sample production
node tools/screens/compare.cjs docs/design/D0 /tmp/after /tmp/cmp   # Before | After images
```

- **capture.cjs**: 64 images (Home + 31 tabs × desktop 1440×900 and iPad landscape). It dismisses the sample tour, parks the mouse so there are no false hover states, and opens scene 17 in the Shot Designer, which is the scene that has a plan. It exits non-zero if any tab crashed or threw an error. Add `--scale 2` for sharp images meant for people.
- **compare.cjs**: side-by-side Before/After PNGs, for every image in both folders, or only the ones you name.
- **Baseline:** `docs/design/D0/` is the app *before* the redesign (1.1.0-alpha.2, 2026-12-02). Compare against it, or against a capture from `main`.
- Needs Playwright with Chromium. It's preinstalled in Claude Code cloud sessions. Elsewhere: `npm i -D playwright && npx playwright install chromium`.
- The map on the call sheet is blank in captures made offline. That's expected.
