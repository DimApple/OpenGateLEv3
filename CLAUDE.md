# OpenGate Levi Edition: guide for Claude sessions

Read this first. It is the hand-off between sessions; the previous conversation is not available to you.

## The project and the owner
- **OpenGateLE** is a filmmaking production app (screenplay, breakdown, shot list, storyboard, stripboard, call sheets, budget…). It's a personal fork of Open Gate (GPL-3.0). React + TypeScript + Vite; one codebase ships as a **web app (PWA)** and an **Electron desktop app** (Linux Flatpak, Windows NSIS).
- **The owner is a filmmaker, not a programmer.** Explain in plain language, say what a change *does*, and keep code detail out of the summary. Be honest about uncertainty and mistakes; say "not tested" rather than implying a pass.
- **They want to see changes:** send before/after screenshots of anything visual (see "Checking visual work").

## Where things are
- `docs/ROADMAP.md`: **the plan and the owner's decisions. Read it.** Platform targets, design rules, feature-retention checklists, milestones, open questions.
- `CHANGELOG.md`: what changed and why ("Unreleased" is the current work).
- `docs/KNOWN_ISSUES.md`: open bugs and limitations, including ones found and not yet fixed.
- `docs/design/`: `D0/` is the screenshot baseline from before the redesign; `D0-audit.md` is the review worksheet; `D1/shotlist-directions.html` holds the design mockups (the owner chose **D**).
- `docs/RELEASE-*-TEST.md`: what was tested on real installs, with installer SHA-256s.
- `docs/DEPLOY_WEB.md`: how the web app is published. **`DimApple/PWAOPENGATELE` is build output only.** Never put source there. Its `docs/M0-*.md` (on that repo's `claude/quirky-johnson-j09lmr` branch, not its `main`) record how this source was recovered and reconciled with the deployed 1.1.0-alpha.2.
- Styling: `src/styles.css` (inherited), `src/ui/ui2.css` (older Levi layer), **`src/ui/levi.css` (current design system: put new styling here)**.

## Decisions that are already made (don't relitigate; ask if they seem wrong)
- **The web app (PWA) comes first**; tablet (in the browser) second; desktop (Electron) is maintained but not the focus; phone frozen (keep it working, don't extend it). Details and what "PWA first" means: `docs/ROADMAP.md` → Platform targets.
- **Design rules** (owner: "modern, like Apple designed it, without being soulless"; "the violet is what makes it Levi"):
  - **Violet = what you're touching or what's active.** One primary action per screen. Active states use `--accent-tint` with violet text.
  - **Cream = film materials only** (script page, call sheet page, slates), never a button.
  - **Stripboard colours = day/night only.** Use `stripColor(p, scene)` so custom colours are respected. Dusk is magenta (`#F05AB4` / `#FBCFE8`).
  - Space instead of boxes; headers once; empty things collapse; values read as text until hovered; quiet chrome; no hover-only affordance on touch.
- **Navigation:** bottom bar plus **More (⋯)**, which holds OpenSet, OpenPlot and all other tools (`src/ui/ToolsMenu.tsx`). The old Tools sidebar is retired. Don't add a second way to navigate; add new tools to More's groups.
- **Every existing feature is kept.** A redesign is done only when its retention checklist (in the roadmap) works. Removals need the owner's explicit OK, and their functions must be rehomed. Example: the Plan inspector was removed at the owner's request, and "add storyboard panel" moved to the shot row (⊞ and right-click menu).
- **Changing the project format** (any new or reshaped field in `Project`): bump `SCHEMA_VERSION` (`src/model/defaults.ts`) and add one step to `MIGRATIONS` (`src/store/migrate.ts`). Never edit, reorder or remove a released step. Add a fixture test in `src/migrate.test.ts` that runs **that step alone** (`step(n).up(copy)`) and checks it changes only what it should, so later steps never break it. Projects live in users' browsers (PWA), so an upgrade bug can lose real work.
- **The owner's real project** is private and is never committed. Ask them for it if needed, keep it in the scratchpad, and run `OPENGATE_REAL_PROJECT=/path/project.json npm test` (the test is skipped without it). Screenshots of it stay out of the repo, and so does its title.
- New control styles use `:where(.ui2-shell, .ui2-home) …` (lowest priority) so elements with their own class keep their look. An earlier, broader rule made the call-sheet PDF buttons invisible.

## Build, test, check
```bash
npm ci                 # Node 22.12+ within 22.x (packaging requires 22)
npm run typecheck
npm test               # vitest; TZ is pinned in vite.config.ts
npm run build
```
- **Checking visual work** (do this before saying a visual change works):
  ```bash
  npx vite preview --port 4173 --strictPort &
  node tools/screens/capture.cjs /tmp/after
  node tools/screens/compare.cjs docs/design/D0 /tmp/after /tmp/cmp
  ```
  Look at the images yourself and check screens you didn't intend to change. Then drive the real feature in the browser (Playwright is preinstalled in cloud sessions) with real clicks. Unit tests alone have missed invisible and off-screen buttons.
- **Sample data:** Home → More options → "Try the sample production". Scene 17 has the Shot Designer plan. Storyboard panels: the storyboard shows **one empty placeholder panel per shot without drawings**, so adding the first panel to such a shot doesn't change the total. Count panels on shots that already have one (3A, 7A, 7B, 12A, 18A, 21A).
- **Building Windows from a cloud session:** Wine crashes in the cloud build machine and GitHub Releases are blocked for these sessions, so use `.github/workflows/windows-build.yml`: it builds the installer and a portable zip on GitHub's Windows runners. Pushes from a session don't start it; start it with `gh api -X POST repos/DimApple/OpenGateLEv3/actions/workflows/windows-build.yml/dispatches -f ref=main`, then download the artifacts from the run page. First successful run: 1.1.0-alpha.3 (2026-12-02). Desktop is secondary now (PWA first).
- **Desktop installers:** `bash packaging/build-release.sh all` on the owner's CachyOS machine (needs flatpak-builder and wine). Windows must be tested on Windows or in a Windows VM, **never Wine**. A rebuild changes the hashes, so a rebuilt installer is untested until re-checked (`docs/RELEASE-*-TEST.md`).

## Working conventions
- Develop on a branch; the owner decides when to merge to `main`.
- Commit messages say what changed, why, and how it was verified. Update `CHANGELOG.md` (Unreleased) for user-visible changes, and `docs/KNOWN_ISSUES.md` for bugs you find but don't fix.
- Don't fix things the owner said to leave ("note it, don't fix it yet"). Log them.
- The LACC templates (`src/office/lacc-personal.zip`) have unverified redistribution permission. The owner chose to publish the repo with them; don't add more third-party assets without asking.

## Where we left off (2026-12-03)
- **Feature freeze (owner, 2026-12-11): the web app is "pretty much feature locked".** Fixes, not features: bugs, real-use annoyances, iPad/touch polish, and whatever the owner asks for. Don't propose new features unprompted; parked items are listed in `docs/ROADMAP.md` → Feature freeze.
- **On the branch, not published yet (2026-12-11):** call-sheet time zone pinned from the computer when coordinates are typed + mismatch note (`zoneMismatchHours` in schedule/callsheet.ts); Office documents → PDF (`src/pdf/docPdf.ts`, editor and library); OpenPlot prints the floor plan (`floorUnder`/`fitFloor` in visualize/planImage.ts; Set page fits the whole floor plan, shot pages stay on the shot).
- **Live web app: 1.1.0-alpha.19** (PWAOPENGATELE `main`, published 2026-12-11): Deliver redesigned (`dl2-*`), every export gets today's ISO date in front via `download()`/`dated()` in io/files.ts (`{ asIs: true }` for scripts, project files and user-uploaded files). Source `main` matches the live app (merged 2026-12-11). 1.1.0-alpha.18 (2026-12-11): saving hardened (save on visibilitychange/pagehide, failed saves retry, one queue for file writes, Save Failed always visible), home-page `ProjectSafety` panel (persist request, Back up all projects, last-backup age; `io/backup.ts`), Chrome file linking (top-bar "Save to a file…", "Keep saving to <file>" reconnect chip, dropped files linked). Owner uses Chrome/Chromium on a laptop. 1.1.0-alpha.17 (2026-12-11): call sheet PDFs named with the ISO date first (`datedFileName` in io/files.ts), `safeName` maps typographic dashes to "-" (fixes the "download" name). 1.1.0-alpha.16 (2026-12-11): touch-only (`pointer: coarse`) finger-sized controls (end of levi.css), no iOS zoom-on-tap (index.html, Apple devices only), hold menus no longer close on finger lift (`ActionSheet.tsx`, 500ms guard). Next set-screen job: the shoot-day screen (ask the owner what they want in hand on the day). 1.1.0-alpha.15 (2026-12-11): upright iPad gets the full Levi layout (`useTabletUp`, `leviShellFor(..., tablet)`), one-line bars, scene drawer on Screenplay/Breakdown (`DRAWER_TABS` in App.tsx), card layout for Contacts/Gear/Expenses, Tasks wrap (CSS at the end of levi.css). Owner: tablet matters because it's what's on set; next is making set screens (Shot List, Stripboard, Call Sheet, Sides) finger-friendly. 1.1.0-alpha.14 (2026-12-08): revision PDFs fill each script page with the revision colour (paper shade). 1.1.0-alpha.13 (2026-12-05): autocomplete puts an exact name first (LEWIS vs LEWIS'S VOICE), one Enter keeps it. 1.1.0-alpha.12 (2026-12-04): script page zoom (− % + Fit, per device), blank storyboard buttons fixed, iPad side-list gap fixed. Cramped iPad tables logged in KNOWN_ISSUES (next job). 1.1.0-alpha.11: shot-list dropdown arrows tiled on focus. 1.1.0-alpha.10: budget amounts typed straight in (entry row; amount or rate × time; deal-memo lines read-only). 1.1.0-alpha.9: budget rebuilt. 1.1.0-alpha.8: format 12, Cast & crew add/edit people. 1.1.0-alpha.7: format 11, OpenPlot doors/shapes/resize/shot-plans PDF, readable strip times, Cast & crew. Before that, 1.1.0-alpha.6: Phase 1 (format 7) and OpenPlot's first piece (format 8). Publish with `docs/DEPLOY_WEB.md`, and test the update path (an open window keeps the old version and shows "Update downloaded"; reopening gives the new one).
- **Redesigned:** Screenplay, Plan · Shot List (and Split's shot side), Call Sheet, the shared scene list (Screenplay and Breakdown), the bottom workspace bar, iPad behaviour (one-line element bar, no sticky hover, pinned row actions). **New:** shot list PDF export. **Removed:** Plan inspector; Tools sidebar (replaced by More ⋯).
- **Budget rebuilt (2026-12-03, published in 1.1.0-alpha.9):** one column (`PlanView` / `CategoryLines` / `LineRow` in `BudgetTab.tsx`, styles `.bg2-*` in levi.css), everything else in ⋯; retention checklist in the roadmap. No format change. Owner: expenses and the other Money & release screens stay.
- **Deliver redesigned (2026-12-11, owner asked):** one column, `dl2-*` styles in levi.css, retention checklist in the roadmap. **Not redesigned yet:** Storyboard, Office, Release tabs, Settings.
- **Call-sheet PDF "download" name: fixed in 1.1.0-alpha.17** (ISO-dated names). A real film is in production with the app: publish only fixes, between shoot days. (Call-sheet sun times were fixed in 1.1.0-alpha.5 with a per-call-sheet time zone, schema 6.)
- **Phase 1 is done** (format 7): ordered upgrades, call-sheet time zones, scene-reference safety (warning with Undo when a script edit removes a scene things point at), daily report data (no screen yet). Published in 1.1.0-alpha.6.
- **OpenPlot, first piece (format 8, published in 1.1.0-alpha.6; the owner will block a real scene with it):** the owner approved the D2 sketch (`docs/design/D2/openplot-sketch.html`) and it's built: sets (rooms at locations, `Project.sets`) plus a diagram per shot (`ScenePlan.shots`), furniture movable per shot, PDF floor plans scaled by measuring. Shapes and helpers: `src/visualize/openplot.ts`; screen: `src/tabs/designer/ShotDesignerTab.tsx`. No onion skin (owner). Published in 1.1.0-alpha.7 (format 11): furniture shapes, door hinges, open/closed doors (per shot via `ShotDiagram.doors`; shut doors stop light, see `lightStops`), resize, room/wall drawing with snapping, character colours (`Project.characterColors`), screen-sized labels, dotted camera lines stopped by walls, shot plans PDF (`src/pdf/shotPlansPdf.ts`), theme switching fixed (`src/theme.ts` must also target `.ui2-shell`).
- **Paperwork → Cast & crew (2026-12-03, published in 1.1.0-alpha.7):** the `paperwork` tab is a list of people; a name opens their page of uploaded signed documents. The owner removed in-app document writing/signing, Clearances and Time cards screens (data kept). Published in 1.1.0-alpha.8 (format 12): ＋ Cast / ＋ Crew on the list, and name/role/phone/email editable on each person's page (crew gained `email`); Contacts is in More → Prep. Owner also wants a BTS section linked to Google Drive (waiting on what it's for). Money & release: only the budget was to be rebuilt (done); expenses and the rest stay.
- **Bigger next steps:** the rest of Milestone 2/3 (OpenPlot: revisions, comparison, SVG/PDF export; ask the owner what they miss after they've blocked a real scene with it) and OpenSet (Milestones 4–5, where the daily report screen lives); the lined-script Plan view (direction D) still needs its own milestone.
