# OpenGateLE roadmap
Owner decisions are marked **Decided** with their date. Change them here, not in chat.

## Feature freeze (web app) — 2026-12-11

Owner: "Honestly, I think it's pretty much feature locked for a webapp." From here the web app gets **fixes, not features**: bugs, things that break or annoy in real use, iPad/touch polish, and anything the owner asks for. Sessions should not propose new features unprompted. Scrapped by the owner (2026-12-12): Google Drive backup (built, then removed before release at the owner's request; don't re-propose). Parked (only if the owner brings them back): the shoot-day screen (owner had no answer for what it should show), the BTS / Google Drive section, OpenPlot milestones 2–3, OpenSet milestones 4–5, the lined-script Plan view.

## Platform targets: Decided 2026-12-02, revised later the same day
**The web app (PWA) comes first** (owner: "Focus on the PWA from this point forward").

| Form factor | Status | Meaning |
|---|---|---|
| Web app / PWA in a wide browser window | **Primary** | Every feature is designed, tested and shipped here first. Published at dimapple.github.io/PWAOPENGATELE (see `docs/DEPLOY_WEB.md`). |
| Tablet (iPad / Android, in the browser) | **Secondary** | Must be usable with touch: targets ≥ 44px, no hover-only controls, no tiny drag handles. Tablets get the full (Levi) layout in both orientations: 761px+ wide and 600px+ tall (2026-12-08; before that, upright iPads fell back to the old narrow layout). The owner has no iPad: test upright-iPad layout in a desktop browser window 761–900px wide, and get a crew member's iPad for touch. |
| Desktop (Electron, Linux/Windows) | **Maintained, not the focus** | Keep it building (`.github/workflows/windows-build.yml`, `packaging/`), but don't spend milestone time on desktop-only features. Same code as the web app. |
| Phone (< 760px) | **Not supported for new work** | The existing phone layout stays and keeps working, but is not extended, tested or designed for. Don't delete phone code. |

What "PWA first" means in practice:
- **Data lives in the browser** (IndexedDB) on each device. Anything that touches saving, migrations or storage must be safe for a browser that may clear data. Back up as `.opengate` files and test migrations on real saved projects.
- **Updates are deliberate:** a new version waits until all windows are closed (service worker). Never force-reload a user mid-edit.
- **Offline must keep working:** check "Ready for offline use" and an offline reload in every release check.
- Features must work in Chrome/Edge and Safari (iPad) without desktop-only APIs. Where the File System Access API is missing, fall back to download/upload.

Why: the owner uses machines they can't install software on; the web app needs no install. Tablet on set is still a real use case. Owner (2026-12-11): the tablet is a priority "because it's portable and common on sets" — it's the device most likely to be in someone's hand on the shoot day.

## Design track: Decided 2026-12-02
Design runs **alongside** the feature milestones, not after them. If the new workspaces are built first and styled later, the design work becomes a retrofit.

**D0: Design audit** (before Milestone 1, no code)
- Screenshot every workspace and major dialog at desktop width and tablet width.
- The owner marks what works, what doesn't, and why, in their own words. That list sets the direction, not a borrowed style guide.
- Inventory what exists: colours, type sizes, spacing, buttons, panels, inspectors.

**Design direction: Decided 2026-12-02** (from `docs/design/D1/shotlist-directions.html`, option D)
- Brief: "modern, like Apple designed it, without being soulless." Owner's choice: a mix of B (Production Office) and C (Lined Script), **keeping the violet accent, "that's what makes it Levi."**
- **Colour rules:** violet = what you're touching or what's active (selection, the main action, the active item). Cream = physical film materials only (script paper, slate tags, slate cards), never a button. Stripboard colours = day/night, nowhere else. Everything else is neutral grey.
- **Layout rules:** space instead of boxes; column headers once; empty things collapse; values read as text until clicked; one primary action per screen; a quiet top bar.
- **Shot List + Screenplay:** the lined script (tramlines on the page) becomes the main Plan view, with the table one click away. This is a new interaction, not a restyle, so it needs its own milestone. The visual rules above can land first.
- Phone layout keeps its current look (not supported for new work).

**Hard rule: Decided 2026-12-02.** Redesigns keep **every existing feature**. A screen is not done until each item on its checklist works in the new design. The checklists come from the code, not from memory.

**Shot List / Plan: retention checklist** (source: `ShotsTab.tsx`, `PlanWorkspace.tsx`, `ShotImportDialog.tsx`, `io/reports.ts`)
- Views: Shot List (script + shots), Split (shots + storyboard), scene filter (All / one scene / No scene). ~~Inspector open/close~~: **removed at the owner's request, 2026-12-02**. Its functions live elsewhere: shot details in the row; panel captions, reorder (◀ ▶) and shot reassignment (SHOT # field) on each storyboard panel; "Add storyboard panel" moved to the shot's row button (⊞) and right-click / long-press menu.
- Shots: add (button, double-click), delete, reorder (drag, move up/down), search, filters + clear filters, "All fields" column view.
- All shot fields stay editable: number, setup, name, subject, size/type, angle, lens, move, equipment, focus, lighting, sound, VFX, action, duration, priority, notes, quote, colour.
- Lining: select script text → Mark as Shot; Line existing shot…; remove a selected line.
- Storyboard links: add a panel to a shot (row ⊞ / menu), earlier/later panel (panel ◀ ▶), selecting a shot scrolls the storyboard to it (Split).
- **Import shots…** with column mapping (CSV/Excel).
- **Export CSV**, **Export Excel**, **Export PDF** (new), **Export lined script PDF**; shot list in Deliver → Exports and in Project Folders.
- Respect share-link permissions (`canWrite('shots')`).

**Done 2026-12-02:** **Export shot list as PDF** (`src/pdf/shotListPdf.ts`, tests in `src/shotListPdf.test.ts`). Originally: none existed. It needs a print layout with scene groups, day/night strip colours, and a column choice, and it lives alongside CSV/Excel.

**Budget: retention checklist** (rebuilt 2026-12-03, owner: "rebuild the budget, make it a simple thing. But it needs to be comprehensive too"; source: `BudgetTab.tsx`). One column: Budget / Spent / Left, categories that open to their lines in words, the totals block; everything below lives in ⋯ unless noted. ✅ = checked in the browser.
- ✅ Categories (accounts) grouped Above the line / Production / Post / Other; open to see lines; empty ones hidden behind "Show empty categories"; ＋ Category per group; rename / delete (category's ⋯); drop a line on a category to move it. Account codes stay in the data, PDF and Excel, not on screen.
- ✅ Lines: what, how long + units (incl. rental days and the rental-week billing), how many, cost of one, total; formulas with named numbers in how long / how many; ⛓ linked lines follow the schedule, "Follow it again" after typing a number; source link (deal memo, schedule…); fringes per line; prep / wrap days, overtime hours, 6th / 7th days, parts (sub-items), notes under "Prep, overtime, parts and notes"; move to category; delete. Each line's sum is written out, fringes and overtime included, so it adds up as shown.
- ✅ Entry row per category (what + amount + Enter); each line is an amount or rate × time, switchable, total kept; deal-memo lines are read-only with a link to the memo (added 2026-12-03 at the owner's request).
- ✅ Planned vs spent per category (was the "Actual spending" view) and the category's expenses; Spent / Left at the top from Expenses; to raise (Funding); over / under the target.
- ✅ Totals: subtotal, fringes, contingency (editable in place), insurance / fees / credits, total, per shoot day / per page / above-the-line share.
- ✅ ⋯: Guided setup, Example, Templates, Import spreadsheet, Update from breakdown (with its result panel), Marketing & festival lines, New version, Top-down targets (target total, typical split / by estimates, per-category targets; clicking a category opens it in the budget), Compare versions (rename / duplicate / delete / shoot days; clicking a name opens it), Cost report (lock / unlock, estimate to complete), How much to raise, PDF, Excel, Budget settings (named numbers, notes, contingency groups, added percentages, rental week, overtime basis, fringes).
- ✅ Version picker (shown once a version exists); edits in a version stay in it. Warnings: still-needed upstream items, 0 shoot days, estimated days. Plan's "Budget → category" links open that category. Budget privacy and view-only links respected.


**Deliver: retention checklist** (redesigned 2026-12-11 at the owner's request; source: `ShootTab.tsx`, `reports/ExportEverything.tsx`). One column: Export everything at the top (the screen's one violet button), then rows grouped On set / Script / Planning / Money / Post with plain format buttons. Empty rows say why instead of a dead button. ✅ = clicked in the browser (each file downloaded or screen opened).
- ✅ Export everything: folder layout + preview, Choose what's included (51 items on the sample) with likely size, privacy and size warnings, progress with Cancel, result summary, Project Folders link (inside "Choose what's included").
- ✅ Open →: Call sheets, Day Out of Days, End credits (each comes back with "← Deliver").
- ✅ Downloads: Script sides PDF (day picker, cross out other scenes), Shooting schedule PDF, Stripboard PDF, Calendar .ics, Screenplay PDF, Character profiles PDF, Breakdown sheets PDF, Breakdown report CSV, Shot list PDF + CSV (one row), Storyboard PDF, Budget PDF + Excel (one row, only when the budget is visible).
**D1: Design foundation** (before Milestone 2, i.e. before OpenPlot's canvas)
- Turn the Levi look from an override layer into named tokens: colours (charcoal, cream, violet), type scale, spacing, radii, focus states. Today `ui2.css` (≈280 lines) overrides `styles.css` (≈2,900 lines, inherited) with hardcoded values.
- Shared components the new workspaces need: panel, inspector, toolbar, dialog, data table, empty state.
- Tablet rules: touch target size, `pointer: coarse` behaviour, inspector as an overlay on narrow tablets.
- Acceptance: existing screens look the same or better (screenshot comparison), and new screens use only tokens.

**D2: Workspace design** (with Milestones 2–5)
- Each new workspace gets a layout sketch and the owner's sign-off **before** it's built.
- OpenPlot: canvas first, chrome out of the way. OpenSet: dense, scannable tables.

**D3: Consistency pass** (Milestone 6)
- One review across every workspace: spacing, wording, shortcuts, dialogs, dark/light.

## Navigation: Decided 2026-12-02
- Bottom bar: Write · Plan · Storyboard · Office · Deliver · **More (⋯)**. More holds **OpenSet** and **OpenPlot** first, then every other tool grouped Story · Prep · Shoot · Money & release, with search (Ctrl/⌘K). Owner: "exactly the way I think a good app should group it."
- **No redundant navigation:** the Tools sidebar (grid icon) is retired. New tools go into More's groups (`src/ui/ToolsMenu.tsx`), not into a second menu.
- OpenSet and OpenPlot become real workspaces in Milestones 2–5; until then their entries open the Stripboard and the Shot Designer.

## Feature milestones (from the master brief, adjusted)
0. **Audit + source recovery.** Done. See `PWAOPENGATELE/docs/M0-*.md`. Branch `claude/quirky-johnson-j09lmr` reconstructs 1.1.0-alpha.2.
1. **Shared production data** (Phase 1, started 2026-12-02):
   - ✅ Step 1: ordered, one-time upgrade steps (`MIGRATIONS` in `src/store/migrate.ts`); untouched copy kept before upgrading a stored project (Settings → Data & backups); projects from newer versions keep their version and unknown data. Tests in `src/migrate.test.ts` (incl. an optional private real-project check).
   - Step 2: location time zones (first real upgrade step, schema 6; fixes call-sheet sun times). **Done** (1.1.0-alpha.5): stored per call sheet, next to the coordinates the sun times use, set by hand.
   - ✅ Step 3 (format 7): scene-reference safety and daily report data.
     - **Scene references:** `src/model/sceneRefs.ts` lists everything that points at a scene (13 kinds). `src/store/sceneGuard.ts` warns, with Undo, the moment a script edit removes a scene something points at; Sync issues lists all kinds. Nothing is auto-deleted. New data that points at scenes must be added to `sceneRefIndex`.
     - **Daily production report data** (`DailyReport`, `project.dailyReports` per shoot day; numbers in `src/schedule/dailyReport.ts`). Owner decisions, 2026-12-02, from a film-school DPR they supplied: digital, so **storage instead of film footage** (cards, GB, running time, backed up); add **notes** (delays, injuries, damage), **partial scenes**, and **crew call / wrap**. Cast in/out, meals and (new) makeup come from the time cards, not a second copy. "Minutes" means screen time (1 page ≈ 1 min), not the shooting estimate. The screen comes with OpenSet (Milestones 4–5).
     - **Deliberately not added yet:** a separate shape for camera setups (shots already have a setup label, which the report counts) and for script-supervisor continuity notes (wardrobe/hair continuity photos already exist on characters). Their shape depends on the OpenPlot and OpenSet screens, which need the owner's sign-off first (D2). Adding fields later is one more upgrade step.
     - Open question for OpenSet: the stripboard's "completed" tick and the report's "complete" scenes are separate today; the report screen should keep them in step.
2. **OpenPlot MVP:** extend the existing Shot Designer. Don't replace it.
   - **Owner feedback on the Shot Designer, 2026-12-02** (input for the D2 sketch):
     - "It only allows 1 setup per scene. That's a major no no." Confirmed in code: one `ScenePlan` per scene (`plans.find(x => x.sceneId === …)`), so every camera position and lighting state of a scene is drawn on top of each other. **Several setups per scene moves into the MVP** (it was listed under Milestone 3). Shots already carry a free-text setup label; a real setup should replace or link to it.
     - "Not sure if it can import an overhead floor diagram." It can, but it's hard to find (⋯ Plan options → Add set drawing…), images only (no PDF), scaled by a width slider rather than a measured distance, and stored per scene, so a location used in five scenes needs the drawing added five times. The floor plan should belong to the location/set and be shared by its scenes and setups.
     - **Decided: one diagram per shot** (owner: "a separate field for every shot in the scene"; by "setup" they mean the shot, 1A, 1B…, with its camera, lights, actors and everything else). Proposed shape for the sketch: the set's floor plan (walls, doors, furniture, imported drawing) is shared; each shot has its own layer of cameras, lights, actors and props; a new shot's diagram starts as a copy of the previous one. Note: the existing shot "setup" label (shots sharing a camera position) and the daily report's setup count use the industry meaning, so they stay as they are. Migration: an existing scene plan must be kept, not lost (e.g. becomes the scene's starting diagram).
     - **Sketch answers, 2026-12-02** (`docs/design/D2/openplot-sketch.html`): furniture can move in any shot ("anything can be moved at any time"), so the Set holds walls/doors/windows plus furniture's *starting* place, and a shot's move applies to that shot only; a location has several sets ("sub-locations"); **no onion skin** (other shots never shown on a shot); the owner rarely uses today's Shot Designer because of the one-diagram-per-scene hassle. **Signed off 2026-12-02 ("yes, implement those features"); built** (format 8): Set tab, shot tabs from the Shot List, ＋ Shot copying another shot, furniture moves per shot, floor plans from pictures or PDFs scaled by measuring and movable, labels kept apart. Next for OpenPlot: the owner blocks a real scene with it and reports what's missing.
     - **Owner feedback after blocking, 2026-12-03, built (format 9–10):** furniture shapes, door hinges/double doors/flip, drag to resize; a room tool and walls drawn corner by corner ("tedious, I had to do it manually"); labels and actor bubbles too big (bubbles resizable, e.g. on furniture or in a car); a colour per character from a hex/RGB mixer; camera frames as two dotted lines, not shaded; a printable PDF of a scene's shot plans; prev/next scene, camera-to-actor distance, bigger touch handles. Also: theme switching restored (the redesign had blocked it) and the leftover Plan inspector width button removed.
3. **OpenPlot advanced:** floor plans, setups, revisions, comparison, SVG/PDF export.
4. **OpenSet MVP:** dashboard, crew, breakdown, schedule, equipment (most exist; extend).
5. **OpenSet advanced:** call sheets, daily reports, continuity, OpenPlot links.
6. **Integration and release:** PWA release checks (offline, update, install), migration testing on real projects, D3. Desktop builds kept green but secondary.

## Open questions for the owner
- ~~Are OpenSet and OpenPlot new workspaces on the bottom bar, or regroupings of existing tabs?~~ Answered: entries at the top of the More (⋯) menu (see Navigation).
- ~~D0: what about the current design should change?~~ Answered: it feels cluttered and needs polish. Direction decided above.
