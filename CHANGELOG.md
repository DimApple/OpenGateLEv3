# Changelog

## Levi Edition 1.1.0-alpha.41

- **Shoot: one day at a time.** Day 1, Day 2 and so on across the top, full date headline, call/wrap/scenes/pages in one sentence, and full-colour strips with black text (including dusk pink) and banners in the same list. **Full board** opens the full stripboard whenever you need the boneyard, dates, locking or PDFs.
- **Budget: say it in plain words.** One large **Left to spend** number, one plain sentence, **Log an expense**, and categories sorted largest first (still opening to their lines). The duplicate cap bar is hidden on Budget in the new look and kept on Gear and Expenses.
- **Home and top bar.** Your last film comes first on Home with a **Continue** button, and healthy storage/backup notices shrink to one footer line (missing or overdue backups stay visible). In the top bar, File, Edit, View and Help fold into one menu under the film's name, status is unified, and a failed save shows a loud red retry bar.

## Levi Edition 1.1.0-alpha.40

- **Shots → Picture: type any focal length**, the same way as in the shot list.

## Levi Edition 1.1.0-alpha.39

- **Shot list: type any focal length.** Click the lens, type 32, and it saves as 32mm. Ranges (24-70) and names (50mm macro) work too, and the arrow still lists the common lenses.

## Levi Edition 1.1.0-alpha.38

- **All shots: the script and the shot list each get half the screen**, so the script is readable. Drag the line between them to change it (double-click for half and half); this device remembers it. On an upright iPad the script is on top and the line drags up and down. When the list gets narrow, each shot shows as a small card instead of a table row that runs off the side.

## Levi Edition 1.1.0-alpha.37

- **New logo: OGLE.** On Home, in the top bar, in the browser tab and as the app icon, in both looks. Black on light, white on dark. The app's name in text and in files hasn't changed.

## Levi Edition 1.1.0-alpha.36

- **Ctrl/Cmd+K is back in the new look**, as a small window over the page: type part of a screen's name and press Enter to go there. Old names work too (Stripboard, Take Logger). Without a keyboard: **View → Go to…**

## Levi Edition 1.1.0-alpha.35

- **The new look is now the normal look**, for everyone, on computers and tablets. To go back: **Settings → Appearance → Old look**. The preview switches on Home and in the View menu are gone. Phones keep their own layout. Color themes and custom colors are kept, and show in Settings when you're in the old look.
- **Shots → Picture: Delete picture.** Takes away the image, the drawing and its ghost poses. The shot, its notes and its set plan stay, and Undo brings the picture back.

## Levi Edition 1.1.0-alpha.34

- **New look: light and dark.** Light, Dark and System now all work in the new look (View menu, Home, Settings → Appearance). Light is white with black type; stripboard colours, pictures and paper are the same in both. Turning the new look on or off no longer changes your mode.
- **New look: both switches now do the same thing.** The button on Home used to leave light-mode colours running under the black theme, which could hide text (white on white on a button in Office → Documents).

## Levi Edition 1.1.0-alpha.33

- **Homepage & site-wide New look restyle:** Added a **New look (preview)** toggle right on the homepage sidebar and extended the pure black, white, and grey monochrome aesthetic across Home, Script, Shots, Shoot, Office, Deliver, Settings, modals, menus, and toasts (still off by default).
- **Shot List header & Subject column fix:** Removed the sticky empty header patch covering **Subject** / **Dur.**, aligned all headings with their columns across both looks at 1200–1920px wide, and expanded **Subject** automatically when **Description** is empty.
- **New look (preview), off by default:** View → New look (preview). Black, five words across the top (Script, Shots, Shoot, Office, Deliver), and a picture-first Shots screen. The current layout is unchanged while it's off.
- **Expenses is back** (Office → Money → Expenses, and a link under Spent on the Budget). alpha.32 removed the only screen that could log spending, so Spent and Left could no longer change.

## Levi Edition 1.1.0-alpha.32

- **Lean 14-screen indie studio layout (Option 3):** Streamlined OpenGateLE from 32 screens down to 14 focused filmmaking screens while keeping existing `.opengate` project files 100% backward-compatible (old saved tabs redirect cleanly and no project data is dropped):
  - **Bottom bar (5):** **Write** (Screenplay), **Plan** (Shot Lists), **Storyboard**, **Office**, and **Deliver** (Exports).
  - **Office sidebar (3 groups):** **Documents** (*Document library*, *Production templates*), **Production** (*Cast & crew*, *Locations*, *Gear*), and **Money** (*Budget*).
  - **`More ⋯` menu:** **OpenSet** & **OpenPlot** hero cards, **Prep** (*Script Breakdown*, *Stripboard*), **Shoot** (*Take Logger*, *Call Sheets*, *Script Sides*), and **Settings**.
  - **Retired from the UI (18 screens):** Characters, Story Bible, A/V Scripts, Mood Boards, duplicate Contacts, standalone Calendar tab (`.ics` export remains in Deliver), Tasks, standalone DOOD tab, Funding, Expenses, Licenses, Festivals, Press Kit, Social & BTS, Distribution, and Reference. **Help → FAQ** now opens directly in a modal dialog.
  - Cleaned up dead cross-tab links in Budget, Settings, Deliver, Help/FAQ, and the sample tour; shrank the core JS bundle by ~324 KB (~103 KB gzipped).

## Levi Edition 1.1.0-alpha.31

- **Simplified Take Logger:** Streamlined **Take Logger** (`ScriptyTab.tsx`) into a single-column, indie-friendly on-set flow: **Scene → Shot → Take → Audio (`Sync` / `MOS`) → Notes → ★ Circle / Good / Bad / Hold / False Start / Incomplete**, with matching clean columns and one-tap `Sync`/`MOS` toggling in the log table. Tucked camera/sound rolls, stopwatch, lens/T-stop/FPS, quick note chips, and NLE Markers CSV behind a collapsed **More details ▸** drawer so they stay out of the way until needed. Updated Take Log PDF and CSV exports to adapt cleanly to the simplified columns (`src/schedule/scripty.ts`, `src/pdf/scriptyPdf.ts`, `src/ui/levi.css`).

## Levi Edition 1.1.0-alpha.30

- **Take Logger & Scripty Paperwork (schema v14):**
  - Added a dedicated **Take Logger & Scripty** workspace under **More → Shoot** (`ScriptyTab.tsx`) with three on-set sub-views:
    - **Take Logger:** Day/All scenes rail, live slate & clapperboard console (auto-incrementing camera/sound rolls, clip codes, sound files, and next slate letters skipping `I`/`O`; skips sound file bumps on `MOS` takes), built-in stopwatch with `Space` start/stop shortcut, one-tap quick note chips, reference photo attachment, verdict buttons (**Print / Circle**, **Good**, **Hold**, **NG**, **FS**, **Inc**, **Alt**, **Pick-Up**), day summary bar, and inline-editable take log table.
    - **Continuity & Facing Pages:** Per-scene wardrobe, hair & makeup, props, set dressing, lighting/time, action/matching, eyeline/screen direction, and script/line changes fields, plus a reference photo grid and **Facing Page PDF** export with embedded reference images.
    - **Daily Progress Report (DPR):** Full on-set DPR UI with live progress grid (scheduled vs. shot scenes, pages, setups, minutes), 9 actual production timestamps with one-tap `Now` stamps, scene status checkboxes synced directly to Stripboard `SceneStrip.completed`, digital media / roll tracking with **Fill from today's Take Log**, extras/background count, and production notes.
  - Added PDF & NLE exports accessible from Scripty, **Deliver → On set**, and **Export everything** ZIPs: landscape **Editor's Daily Continuity & Take Log PDF**, portrait **Daily Progress Report (DPR) PDF**, portrait **Scene Continuity & Facing Page PDF**, **Take Log CSV**, and **NLE Markers CSV** (DaVinci Resolve / Premiere / Avid) (`src/schedule/scripty.ts`, `src/pdf/scriptyPdf.ts`; `src/scripty.test.ts`).
  - Wired `takes`, `sceneContinuity`, and `scriptSupervisor` into schema v14 migration, `.opengate` media bundling/remapping, scene-deletion safety guards, live collaboration sync channels, and the sample production (Day 2 / Scene 17).

## Levi Edition 1.1.0-alpha.29

- **Screenplay paste keeps the line type you're on:** pasting plain text, text from other apps (Google Docs, Word, web pages), or part of a single copied line no longer turns the line into a Scene Heading — it takes the type of the line the cursor is on (multi-line pastes become lines of that type). Copying several whole lines inside Open Gate still keeps each line's own type (`src/script/paste.ts`, `ScriptEditor.tsx`; `src/scriptPaste.test.ts`).

## Levi Edition 1.1.0-alpha.28

- **OpenPlot Lighting Studio overhaul (Shot Designer):**
  - Redesigned the Shot Designer into a collapsible 3-pane studio with an **Add | Layers** left rail, interactive top-down canvas with zoom/Fit, View options, bottom status bar, and contextual right inspector across all 6 built-in OpenGate themes.
  - Added a curated film lighting fixture library (COB/Monolight, LED Panels & Mats, RGB/Pixel Tubes, Tungsten Fresnels & HMIs, Practicals & Bounce) with Beam Modifiers (`Dome / Softbox`, `Octabox`, `Lantern`, `Fresnel Lens`, `Strip Bank`, `Barndoors`, `Snoot`, `Parabolic`), Diffusion steps, Eggcrate/Grid, Mount/Stand presets, Dimmer %, and Kelvin/gel tinting.
  - Upgraded floor-plan light beams to feathered radial gradients with real-time shadow clipping from walls, shut doors, **Blackout** windows, and **Grip & Ragging** blockers (Neg Fill, Solid Flags, Bounce Boards) plus **Camera Support** rigs synced automatically into the Gear Manifest.
  - Added architectural top-down SVG symbols (fixtures + modifiers, grip flags/silks/C-stands, dollies/tracks/jibs, 18 room furniture presets), a **Day / Night** canvas ambience toggle for low-key lighting setups, Layer visibility eye controls, Wall Length dimensions, Compass overlay, Quick Room builder (`R`), interactive Measure tool (`M`), and schema v13 backward-compatible project fields.
- **OpenPlot Power Distribution & Interactive Light Meter:**
  - Added **Power & Distro** tools (`15A Wall Outlet`, `20A Circuit`, `Lunchbox / Quad Box`, `60A Distro Box`, `Battery Station`, `2.2kW Inverter Gen`, `6.5kW Studio Gen`), an interactive **Cable (`C`)** mode to wire lights and daisy-chained distros directly on the canvas, live active/peak wattage and amperage load bars with 80% caution & `>100%` red overload alerts, automatic cable estimation (`25ft Stinger (12/3)`) and generator/distro sync into the Gear Manifest (excluding built-in Set outlets), and circuit load summaries in Shot Plans PDFs.
  - Added an interactive incident **Light Meter (`L`)** with live floating HUD exposure readout (`fc`, `lux`, 1/3-stop cine `T-stop`, blended Kelvin, Key:Fill ratio), pinnable Meter Probes with per-light breakdown (`Hit` / `Diffused` / `Blocked` / `Out of cone`) reacting accurately to inverse-square falloff, walls, Neg Fill shadow blockers, and Silk/frost attenuation.
- **OpenPlot Bug Fixes:**
  - Fixed Set furniture moves/rotations in Shot view so they record per-shot overrides (`ShotDiagram.moved`) instead of mutating shared Set coordinates, added single-step drag undo/redo via `hasDraggedRef`, enabled per-shot rotation handles for Set furniture, locked non-positional Set element fields in Shot view, cleaned up dangling `powerSourceId` references on delete, allowed clicking directly inside light cones when placing Light Meter probes, and ensured high-contrast Night scale bars across both Light and Dark app themes.

## Levi Edition 1.1.0-alpha.27

- **Google Drive cloud backup & restore:** Users can connect their own Google Drive account (using Google's narrow `drive.file` permission, direct from the browser with zero OpenGate server) from the Home screen, **Settings → Data & backups**, or **File → Back up to Google Drive…**. Saves `.opengate` project bundles and a standalone Office archive into `My Drive / OpenGate Backups`, skips unchanged projects, warns before overwriting newer Drive or local copies, supports **Restore as copy** / **Replace local**, and offers optional background auto-backup (15s after saving) while signed in.
- **Privacy policy:** Added `public/privacy.html` (linked from Home and offline-cached) explaining local browser storage and direct Google Drive backup.

## Levi Edition 1.1.0-alpha.26

- **Web app only:** dropped the Electron desktop app, Flatpak and Windows installer (owner: "This only exists as a web app"). Removed `desktop/`, `packaging/`, the Windows build workflow, the `electron` and `@electron/packager` dev dependencies and the desktop-only code paths (`opengate:` protocol checks, the PDF.js custom-scheme worker workaround, the Tauri check in feedback reports). The web app itself is unchanged. The "Is there a desktop app?" FAQ now says no, and the docs, `.gitignore` and validate workflow are web-only.
- **Security & housekeeping:** updated `mammoth` (`1.8.0` → `1.13.1`), `vite` (`5.4.9` → `5.4.21`), `vitest` (`2.1.3` → `2.1.9`, resolving `tinypool`), and `ws` via `npm audit fix`; fixed `.gitignore` (`release/` no longer ignores `src/tabs/release/`); updated `docs/KNOWN_ISSUES.md` to reflect the Wandering Rose blank deal memos & releases added in alpha.25.

## Levi Edition 1.1.0-alpha.25

- **Office → Production templates:** Added the 18 blank fillable **Wandering Rose Production Forms** PDFs (1st AD Breakdown Sheet, Call Sheet, Cast & Crew Sign-In Sheets, Location Agreement, Setup Schedule, Walkie Sign-Out Sheet, AC Camera Report, Field Mixer Sound Report, Actor Performance Agreement, Crew Deal Memo, Daily Production Report, Minor Release, Music Release, On-Camera Release, Waiver of Liability, Daily Continuity Log, and Daily Progress Report) with live PDF preview, Create copy directly into the PDF filler/annotator, and original PDF download.

## Levi Edition 1.1.0-alpha.24

- **Levi UI polish across Storyboard, Office, Release & Settings:**
  - **Office:** Document library cards now clearly distinguish **Editable Docs** (cream miniature paper sheet with a live preview of the document's opening lines + violet pill) from **PDFs** (rendered page preview + terracotta `PDF` badge), spreadsheets, and other files; List view uses clean hairline rows; Template Library and Document Editor share a single quiet Levi toolbar.
  - **Storyboard:** Scene headers carry Levi day/night strip bars and quiet empty-scene styling; panel cards adapt cleanly to both dark and light themes with hairline dividers, hover-revealed image upload controls (always visible on touch), and tactile violet pill toggles for shot types.
  - **Release (Festivals, Press kit, Distribution, Social & BTS):** Unified Levi workspace headers, open typographic summary strips (matching Budget), hairline tables, and refined master-detail panels.
  - **Settings:** Pill-rail sidebar navigation with centered readable content columns, clean hairline headers, and a single primary action per list section across all 17 settings panels.
  - **Built-in themes:** Removed leftover hardcoded dark backgrounds on `.script-editor` and `.office-pdf-scroll` so all 6 built-in themes (*Open Gate*, *Midnight blue*, *Warm paper*, *Forest*, *Studio purple*, *High contrast*) apply cleanly in both Dark and Light modes.

## Levi Edition 1.1.0-alpha.23

- **Fixed: pressing Enter from Character or Dialogue sometimes failed to switch to the next element.** `Shift+Enter` (common when Shift is still held after typing ALL CAPS names, `(V.O.)`, `?`, `!`, or `"`) now switches just like `Enter`; invisible trailing spaces, whitespace-only lines, and end-of-line selections no longer trap Enter on the same element; and character autocomplete no longer holds stale state across rapid Enter presses or silently reopens on background pagination updates.

## Levi Edition 1.1.0-alpha.22

- **Budget & Expenses fixes:**
  - Typing a decimal number like `1.5` in a budget quantity or multiplier box no longer freezes the app or resets the cursor mid-entry.
  - Editing a budget scenario (version) no longer alters the main budget when a line uses a formula, scenario numbers now override formulas and sub-item sums as expected, and scenario formula math (`SHOOT_DAYS`, `SHOOT_WEEKS`, `PREP_WEEKS`, etc.) uses the full budget facts instead of partial ones.
  - Applying the AICP Commercial budget template now switches the budget to AICP letter accounts (A–M) and keeps them across reloads instead of silently re-adding a `4600` account.
  - Expense CSV import now reads European decimal commas (`45,00`, `1.234,50`), skips `-` / `N/A` placeholders instead of logging `$0`, and keeps dates in your local timezone. Undoing a deleted expense now brings back its receipt image or PDF too.
- **Screenplay, Breakdown & Import fixes:**
  - Importing a revised screenplay into a shared project now syncs to everyone instead of silently snapping back to the old draft.
  - Changing a scene heading to Action (or another type) sticks instead of jumping back to a scene heading, and typing elsewhere no longer turns forced Action lines starting with `INT.` / `EXT.` into scene headings.
  - Autocomplete no longer echoes the partial name you are currently typing, keeps your arrow-key choice steady when the page reflows, lines up properly when script zoom is changed, and honors the multi-tab read-only lock so a second tab cannot edit the script.
  - Find & Replace now tracks edits as you type, stops getting stuck in a loop when replacing text with something that contains the search word, and updates immediately when toggling Match Case.
  - Final Draft (`.fdx`) export no longer swallows preceding scene headings or action lines when a stray Dual Dialogue mark appears without a preceding speaker; Fountain import/export now handles UTF-8 BOM headers, blank lines inside dialogue (`  `), and uppercase character cues cleanly; Breakdown tagging handles accented/non-Latin names and shows accurate per-scene element counts.
- **Call Sheets, Schedule & Privacy fixes:**
  - Autofilling a call sheet now copies (and backfills) daily crew emails from Contacts.
  - Sunrise and sunset times are now accurate on Daylight Saving Time changeover days and in UTC+12 to UTC+14 time zones (e.g., New Zealand, Tonga, Kiribati).
  - Copying a call sheet's layout to all days now keeps each day's own left and right Production Notes instead of overwriting them.
  - Swapping two shoot days now moves their call sheets and daily production reports along with the scenes; overnight shoot days and calendar events export past midnight properly in `.ics` calendars; moving a banner to the end of its own day lands at the bottom.
  - Gear CSV and Locations CSV exports now hide daily/rental rates and location fees for crew members whose budget view is restricted.
- **OpenPlot, Shots, Storyboard, Boards & Office PDF fixes:**
  - OpenPlot drags (moving, rotating, resizing, paths, furniture, floor plans) now undo in a single step instead of flooding Undo history, two-finger pinch zoom on touch screens stays responsive without triggering long-press menus, printed plans include text labels, PNG exports hide selection handles and guides, and deleting a shot or its last storyboard frame cleans up orphaned shot marks and shot-diagram gear.
  - Storyboard frame drawings now finish saving before stepping to the previous/next frame, use a fresh media ID per save so Undo and live collaboration never overwrite older sketches, and merge ghost poses in a single undoable step.
  - Mood-board shapes no longer get stuck in text-edit mode on double-click, switching boards resets selection/editing state cleanly, and `Escape` exits editing.
  - Office PDF annotations now save cleanly with checkmarks, smart quotes, or non-Latin characters, place text/signatures/notes accurately on rotated PDFs, align correctly at any UI zoom level, and `Ctrl/⌘S` inside a PDF saves only the PDF instead of also saving the whole project file.
- **Sharing, Multi-Tab & Saving fixes:**
  - Switching projects mid-sync can no longer leak data or overwrite the newly opened project; failed photo/file syncs now retry automatically instead of giving up permanently; deleting optional project details now syncs to collaborators; hiding Settings in a share link now actually hides the Settings tab; and format upgrades keep budget privacy rules intact.
  - Opening a `.opengate` file directly from the OS (when installed as an app) now loads it, read-only duplicate tabs can no longer overwrite your linked project file, and switching projects or joining a shared project flushes pending file saves first.

## Levi Edition 1.1.0-alpha.21

- **Shot List fits an upright iPad** (no more sideways swipe to reach Duration and Priority). Each shot is a two-line card: number, description and the row buttons on top; Type, Angle, Lens, Move, Subject, Duration and Priority underneath, each labelled. In Split (script beside the shots) the details wrap into two columns. Hold a shot for its menu as before. Laptops and the sideways iPad keep the table.
- **Contacts on a laptop: names, phones and emails no longer cut off.** The Rate box was taking a third of the table; it's now a normal-size box with its budget link wrapped underneath, and the text columns get the room (in full from 1366 px wide; the table now also fits a 901 px window, which used to scroll sideways). Long crew roles show in full from 1360 px and on hover below that.
- **Dropdowns that showed only their arrow or half a word:** Gear's per day / per week box (showed just ⌄ on a sideways iPad), expense account, festival tier, status and premiere. Gear's Qty and Days boxes were slimmed so the table still fits a sideways iPad.
- **Fixed: on an upright iPad, "/day" and "$" spilled out of their box** on Contacts' Rate and Expenses' Amount cards.

- **Fixed: a scene heading typed after dialogue stayed a character name.** After a line of dialogue, Enter puts you on a character line; typing "EXT. ROOF - DAWN" there now turns into a scene heading, the same as it already did on an action line. Only the line you're typing changes; no existing line in a script is touched.

## Levi Edition 1.1.0-alpha.20

- **Call sheet sun times can't drift between computers** (owner asked for the time zone fix). Typing the location's coordinates (or pressing Sun) now fills in a time zone when the sheet has none, so the sunrise and sunset on that sheet stay the same whoever opens it. If the zone looks wrong for the coordinates (LA coordinates with a Toronto zone: "these coordinates are about 3 hours away from America/Toronto"), the sheet says so. A sheet that still has no zone says its times follow whichever computer opens it, with a one-tap **Use <zone>** button. It can only spot a zone that's hours off; a one-hour mistake (Toronto vs Chicago) still needs your eye. Far-western China gets a harmless false warning (it runs on Beijing time).
- **Office documents export as PDF** (owner asked for the HTML-to-PDF fix). In the document editor and in the document library's ⋯ menu, **Export PDF** makes a Letter page PDF with headings, bold, italic, underline, links, lists, quotes, code, dividers and pictures; long documents flow onto more pages with page numbers. Export .html and .md are still there. Export everything now puts both a PDF and the HTML of each document in the ZIP. The PDF uses the standard built-in fonts (Times), so letters outside Western European languages won't print correctly, the same as the app's other PDFs.
- **OpenPlot prints the set's floor plan** (owner: "open plot needs to print the set"). The printed shot plans now show the floor plan you added under everything else: the Set page shows the whole floor plan, and each shot page stays zoomed on the shot with the floor plan underneath. A set with only a floor plan (nothing traced yet) now gets its Set page too. Storyboard set-plan pictures made from the Shot Designer also include it now.

## Levi Edition 1.1.0-alpha.19

- **Every exported file starts with the ISO date** (owner: "every file should export with the ISO in front except for script"): `2026-12-11 The Last Reel - stripboard.pdf`, so versions sort by date and don't overwrite each other. Applies to everything the app makes: PDFs, spreadsheets, CSVs, calendars, ZIPs, images, credits files. **Not dated:** the script (screenplay PDF, lined script, Fountain, Final Draft, A/V scripts), the project file itself (.opengate, the working file the app keeps saving into), and files you uploaded yourself (they keep their own names). Call sheets keep their shoot date.

- **Deliver, redesigned** (owner: "let's now work on the UI again"). One calm column instead of a grid of boxes with fifteen violet buttons: **Export everything** on top (its Export ZIP is the page's one violet button, the details fold away under "Choose what's included"), then rows grouped by when you need them (On set, Script, Planning, Money, Post), each with plain format buttons: PDF, CSV, Excel, .ics or Open →. Shot list and Budget are one row each with both formats. Something with nothing to export yet says why ("Put scenes on shoot days in the Stripboard first") instead of showing a dead button. Nothing was removed. The way back from Call sheets, Day Out of Days and End credits now says "← Deliver".

## Levi Edition 1.1.0-alpha.18

- **Saving you can trust** (owner: "save timing bug is a big one"). Your work is now saved the moment the app goes into the background (switching apps, locking the iPad, closing the tab), not only on a "closing" signal iPads often never send. A failed save shows **Save Failed** (now also on an upright iPad) and keeps retrying by itself instead of waiting for your next edit. Saving to a project file and its autosave no longer drop or skip each other.
- **Keep your work safe, on the home page** (owner: "should be on the home page"). One tap asks the browser never to clear your projects to free up space, **Back up all projects** saves everything as one dated .zip, and **Last backup: 3 days ago** (amber when it's been a while) shows when you're overdue.
- **Autosave to your project file, made visible** (owner: "automatically save to the file, wherever they downloaded it"). In Chrome and Edge, Export saves the project to a file you choose and keeps that file updated as you work. After reopening the app the browser needs one click to keep writing to it: that's now a **Keep saving to <file>** button in the top bar instead of a hidden File-menu item. Safari, Firefox and iPad can't write to a file by themselves; there the home page says to back up after each day's work.
- **Chrome: Save to a file… in the top bar** for a project that isn't linked to a file yet. Pick where it lives once and every change is saved into it from then on. A project file **dragged onto the home page** is now linked too (before, only "Open project file" linked it), so it saves back to that file wherever it is.

## Levi Edition 1.1.0-alpha.17

- **Fixed: call sheet PDFs saved as "download"** in Chrome (the en dash in "Call sheet – Day 1" made the browser throw the name away). Downloaded files now use plain hyphens everywhere.
- **Call sheet files carry the shoot date, ISO style** (owner: "make sure it includes the date in the ISO standard"): `2027-01-04 Call sheet - Day 1.pdf`, date first so they sort in shoot order. "Download all" is named with the date range, `2027-01-04--2027-01-11 <film> - call sheets.pdf`. The call sheet shows "Saves as …" under its file name.

## Levi Edition 1.1.0-alpha.16

- **Set screens on touch (iPad on set).** On touch screens only (desktop with a mouse is unchanged): controls on every screen get a fingertip-sized tap area (36px; 32px on the call sheet paper and stripboard strips to keep them compact), close/icon buttons become square tap targets, checkboxes grow to 22px. iPad and iPhone Safari no longer zoom the whole page every time you tap into a field.
- **Fixed: press-and-hold menus vanished on touch.** Holding a strip (or any item with a hold menu) opened its menu, but lifting your finger counted as a tap and closed it again — or could trigger the item under your finger. The menu now ignores taps for half a second after it opens. This is how you move strips on a touch screen: hold → Move earlier / Move later / Move to day….

## Levi Edition 1.1.0-alpha.15

- **iPad held upright gets the real app.** Below 900 px wide (every iPad in portrait) the app used to fall back to the old inherited phone-style layout (☰ menu, sub-tab pills). Tablets now get the same redesigned app as desktop and iPad landscape; phones are unchanged. On an upright iPad: the top bar is one line (icons only), the bottom bar fits every workspace and More, and Screenplay and Breakdown give the page the full width, with the scene list in a drawer (panel button; picking a scene or tapping outside closes it). Breakdown puts the scene's breakdown under the script.
- **Upright iPad: tables you can read.** Contacts, Gear and Expenses show each row as a labelled card (four fields across) instead of a squeezed spreadsheet where names were cut to four letters; Tasks put the task on its own line with date, owner, department and priority under it; the Office menu starts folded to icons so the page gets the width.

## Levi Edition 1.1.0-alpha.14

- **Coloured revision pages** (owner: "it should make the whole page that colour not just a stripe on the top"). Screenplay PDFs of a coloured revision now fill each script page with the revision colour, like the coloured paper it would be printed on, in a paper-strength shade so the text stays readable. The title page stays white.

## Levi Edition 1.1.0-alpha.13

- **Fixed: character autocomplete picked the longer name** (owner: "when you have 2 names like lewis and lewis's voice, it'll always auto complete to the longer one" / "I have to quickly hit enter twice"). When what you typed is already a full name, it's now first in the list and one Enter keeps it and moves on to dialogue; arrow down still picks the longer one. Same for locations in scene headings and transitions.

## Levi Edition 1.1.0-alpha.12

- **Script page size** (owner: "The script should be resizeable, it's a bit small on the page"). A small − 100% + Fit control in the bottom-right corner of the screenplay page makes the page bigger or smaller (50% to 200%). Fit (the default) follows the window like before. The size is remembered on this device and used wherever the script page appears (Screenplay, Breakdown, the lined script in Shot Lists).

- **Fixed (from an audit of every screen on desktop, iPad and light mode):**
  - Storyboard panels showed two blank black buttons ("Image URL…"): dark text on a dark button. They're now readable white chips like the upload button, always visible on touch screens.
  - On iPad, Settings, Story Bible and other screens with a side list left a big empty gap between the list and the page.

## Levi Edition 1.1.0-alpha.11

- **Fixed: shot list dropdowns filled with a zigzag when clicked.** The little ▾ arrow was being repeated across the whole box instead of drawn once at the right, because an older style reset it on focus. Checked every dropdown on the main screens: none tile now.

## Levi Edition 1.1.0-alpha.10

- **Budget: type amounts straight in** (owner: "I should be able to punch in numbers for the whole thing, not just the rate of"). Every category ends with an entry row: what it is, the amount, Enter. A line can be **an amount** (just the total) or **rate × time** (how long × how many × cost of one); switch in the line's editor and the total stays the same. New lines start as amounts, and amount lines show only their total (plus fringes if any). Lines set by a signed **deal memo** (a person's rate, a kit fee) say so and link to the deal memo instead of taking typing, because the deal memo would put its number back. Also fixed: a flat line counted more than once now shows the count in its sum.

## Levi Edition 1.1.0-alpha.9

- **Budget, rebuilt to be simple** (owner: "rebuild the budget, make it a simple thing. But it needs to be comprehensive too"). One column instead of a top sheet beside a cut-off table, and one ⋯ menu instead of eleven buttons and a five-way View menu.
  - **At the top:** what the budget comes to, what's been spent (from Expenses) and what's left, with a bar; under/over your target and what's still to raise.
  - **Categories** (Cast, Camera, Locations…) show their total and, once money is spent in them, how much. Click one to open its lines, written out in words: "4 days × $257/day + $350 fringes = $1,378", so every sum adds up on screen. Click a line to edit it: what, how long, how many, cost of one. Prep, overtime, parts and notes sit one click further in. Empty categories are tucked away; ＋ Category and ＋ Line add your own.
  - **At the bottom:** categories, contingency (change the % right there), insurance and credits, total.
  - **Nothing was removed.** Templates, the guided setup, importing, update from the breakdown, versions, top-down targets, the cost report, PDF / Excel and budget settings are all in ⋯. Account numbers are no longer shown on screen (still in the PDF and Excel). The separate "Actual spending" view is gone because planned-vs-spent is now on the main screen.

## Levi Edition 1.1.0-alpha.8

- **Cast & crew: add and edit people right there** (owner: "I need to be able to edit the names, the roles, and stuff like that"). The list has **＋ Cast** and **＋ Crew**; a new person's page opens with the name box ready. Every cast or crew page now starts with their **name, role (the character an actor plays, or a crew job from the role list), phone and email**, edited in place. These are the same records Contacts, call sheets and the schedule use, so a change shows everywhere. **Remove … from the production** sits at the bottom of the page and asks first (Undo brings them back; their documents stay in the file). Crew members can now have an **email** (format 12; the upgrade changes nothing), which also shows in Contacts and fills in when you add them to a call sheet. **Contacts** is back in More (⋯) → Prep; before, only search found it.

## Levi Edition 1.1.0-alpha.7

- **Paperwork is now Cast & crew: signed copies, not generated documents** (owner: replace the tab with a list of cast and crew whose names open their documents; use real signed PDFs instead of documents made in the software). More (⋯) → **Cast & crew** is a plain list, Cast then Crew (Locations folded underneath), each name with one line of status ("Needs Release, I-9", "All done"). **Click a name** for that person's page: rate, union, societies and their documents. **＋ Add document**: pick what it is, then the signed PDF or photo. What's still missing is listed with **Upload signed copy…**, and for W-4, W-9 and I-9 a **Blank form ↗** link to the official IRS / USCIS PDF. Each document shows its state in words ("✓ Signed copy", "Waiting for the signed copy") with **Open**; a deal memo keeps its terms (rate, kit fee, overtime) because they set the budget. Dropping a file on a name asks what it is and files it. **Removed (owner's call):** writing and signing documents in the app, the Documents, Clearances and Time cards views, and the time-card step of the sample tour. Data already saved for them stays in the project file; documents already signed in the app show "✓ Signed in the app" and can still be printed.

- **Stripboard: fixed start times are readable** (owner: "I can't read the text"). The time box on a strip was dark text on a dark box; it now sits on the strip's own colour with an outline, like the duration box. A strip with a fixed time also shows ◷ and its time in bold, without hovering.
- **OpenPlot: open and closed doors** (owner request; format 11). A door now has **Open / Closed**. On the Set tab it says how the door starts; in a shot, click a set door and switch it for **that shot only** (or right-click it), the same way a shot can move furniture. A closed door is drawn as a solid leaf across the opening with no swing, and it **stops light beams and the camera's frame lines** like a wall, even with no wall behind it. Open doors and windows still let light through. The scene's shot-plans PDF lists doors a shot opened or closed. Upgrade step 11 changes nothing (no setting = open, as before).
- **OpenPlot: furniture shapes, real doors, drag to resize** (owner feedback while blocking).
  - Furniture and props can be **rectangular, round or L-shaped** (turn an L to face any way).
  - Doors: **hinge on the left or right, or double doors**, and **Flip swing** to open them to the other side of the wall, so a pair of doors opening outward is possible. The swing is drawn as a standard plan symbol (open leaf and arc).
  - Select a wall, door, window or piece of furniture and **drag the small squares** to change its length and depth; the opposite edge stays put. The turn handle for these moved above them so it doesn't sit on the length handle.
  - Storyboard set-plan pictures draw the same shapes and door swings.
  - Project format 9: these are new optional settings, nothing to convert (not set = rectangle, single door hinged on the left).
- **OpenPlot: the owner's second round of feedback.**
  - **Drawing rooms:** on the Set tab, **▭ Room** drags out four walls joined at the corners, and **⌐ Walls** draws walls corner by corner (click the first corner again to close the room, Enter or Done to stop). Corners snap to walls already there; Shift draws freely. A wall dragged near another wall's corner joins it, and stretching a wall stops where it meets one. **Doors and windows dragged or dropped onto a wall go into it**, turned with it and as thick as it.
  - **Labels, handles and lines keep one size on screen** at any zoom (they were sized in feet, so they shouted when zoomed in). Handles are bigger on touch screens, and the length and depth squares sit just outside the edges.
  - **Actors are resizable:** drag the square on the circle or type a size, to fit someone on a sofa or in a car seat. People now start 1.5 ft across (was 1.8).
  - **A colour per character, the same in every shot**, picked from swatches or mixed by hex code or red/green/blue sliders. Characters get different colours as they're placed. Project format 10 (a new optional list of colours; nothing to convert).
  - **A camera's frame is two dotted lines**, no shading, and they stop at walls (they pass through doors and windows).
  - **Light beams stop at walls too** (still shaded; they pass through doors and windows), on screen and on paper.
  - **Select a camera to see how far each actor is from it** (on the plan and in the side panel), for focus marks.
  - **Print this scene's shot plans (PDF)** (Plan options ⋯): the set, then a page per shot with its plan and a list of cameras, actors with their distance from the camera, lights, props and furniture moved. Printed plans place labels clear of each other, like the screen.
  - ‹ › buttons step to the previous or next scene; Plan options is a ⋯ menu so the toolbar stays on one row.
- **Fixed:** grabbing a plan item at its exact middle turned it instead of moving it (the dotted guide to the turn handle caught the click), and on thin walls and doors the depth square covered the middle.
- **Colour themes work again** (Settings → Appearance): the redesign set its own colours under the theme's, so picking Forest, Warm paper and so on changed almost nothing. Custom colours and saved themes reach the whole app again.
- **Removed:** the Plan tab's "Workspace layout" button. Its one setting was the width of the Plan inspector, which was removed earlier at the owner's request.
## Levi Edition 1.1.0-alpha.6

- **OpenPlot, first piece: a diagram for every shot (Milestone 2).** The Shot Designer used to hold one drawing per scene, so every camera position and lighting change of a scene was piled on top of each other. Now:
  - **Every shot has its own diagram.** Pick the scene, then a shot tab (17A, 17B…). A shot shows only its own camera, lights, actors and props. The tabs are the Shot List's shots: change the description, size, lens or movement beside the diagram and it changes in the Shot List.
  - **＋ Shot** adds a shot to the scene (and the Shot List), starting as a copy of another shot's diagram (or empty), so you only move what changed.
  - **The Set tab: the room, drawn once.** Walls, doors, windows and labels are the same in every shot and can't be grabbed while you place lights. Furniture starts where the set puts it, and **any shot can move it for itself** ("Put back" returns it). A set belongs to a location, and a location can have several (the drive-in's booth, screen, lot…). Other scenes in a room of the same name use the same set.
  - **Floor plans:** bring in a picture **or a PDF** (its first page), click both ends of a wall and type its real length to put it **to scale**, and drag it into place under the walls (**Move floor plan**).
  - Labels sit beside things instead of on top of each other; angle-of-view cones and light beams no longer get in the way of clicking what's under them.
  - Storyboard "Fill set plans" draws each panel's own shot. The gear list counts as many lights of a type as a scene's busiest shot uses.
  - **Your existing drawings are kept** (project format 8; OpenGate 1.0.2 keeps the new data but only shows a scene's leftover "Scene drawing"): each scene drawing becomes a set (walls, doors, windows, props, labels, floor plan) plus a diagram for every shot of the scene (the actors, lights and that shot's camera). Anything no shot could take (a camera whose shot is gone, or a scene with no shots) stays as the scene's "Scene drawing" tab. No onion skin: other shots are never shown on a shot (owner's decision).
- **Removing a scene no longer goes unnoticed (Phase 1, step 3).** Scenes live in the screenplay, so deleting a scene heading, or turning it into another kind of line, removes the scene, and its shots, Shot Designer plan, strips, breakdown, notes, gear, clearances and so on were left pointing at nothing without a word. Now a message says so right away ("Scene 17 was removed from the script. 2 shots, 1 Shot Designer plan and 10 other items still point to it…") with **Undo**, which brings the scene back with everything attached. Nothing is ever deleted automatically. The **sync issues** button in the top bar now lists every kind of thing left behind (before: only shots and strips). Moving a scene by cut and paste keeps it intact and doesn't warn.
- **Room for daily production reports (Phase 1, step 3).** Project format version 7 adds a daily report per shoot day: actual times (crew call to last person out), scenes completed or partly shot, setups, what was recorded (cards, size, running time, backed up or not), extras, crew call and wrap, and notes (delays, injuries, damage). The progress numbers (scenes, pages, screen minutes and setups, in script / previous / today / to date / remaining, and the percentage shot) are worked out by the app. Cast times come from the time cards, which gain a makeup time. There is no screen for it yet: it arrives with OpenSet.
- Call sheet: the **Sun** button under Weather & sun… was nearly invisible (dark button on the paper page). It now reads as a quiet violet outline button.
- Tests: the private real-project upgrade check now allows exactly the changes the listed upgrade steps make (it failed once the format moved to 6, although the upgrade itself was right).

## Levi Edition 1.1.0-alpha.5

- **Call sheets: sunrise and sunset in the shoot location's time (Phase 1, step 2).** Under **Weather & sun…**, each call sheet now has a **time zone** next to the coordinates (pick from the list, e.g. America/Los_Angeles). Sun times, on screen and in the PDF, are shown on that clock. Before, they used the clock of the computer the sheet was made on, so a sheet prepared in Toronto for a shoot in Los Angeles showed sunrise three hours late. With no time zone set, sun times still use this computer's clock, and the editor says so. A time zone the browser doesn't recognise gets a warning.
- Project format version 6: call sheets get a time zone (blank on existing sheets). Projects stay compatible with OpenGate 1.0.2, which keeps the field.

## Levi Edition 1.1.0-alpha.4

- **Safer updates for saved projects (Phase 1, step 1).** Changes to how projects are stored now run as numbered, one-time upgrade steps. Before a project stored in this browser is upgraded, the app keeps an untouched copy; **Settings → Data & backups → Copies kept before updates** lists them with Download and Delete. A project saved by a newer version of the app keeps its version and the data this version doesn't understand, and opening it shows a warning to update first.
- **More (⋯) on the bottom bar replaces the Tools sidebar.** One menu with **OpenSet** and **OpenPlot** at the top, then every other tool grouped by stage (Story · Prep · Shoot · Money & release), Reference and Settings at the foot, and a search box (Ctrl/⌘K from anywhere; type, then Enter). Only tools your share link allows are listed. When you're in a tool reached from the menu, More is highlighted. Until OpenSet and OpenPlot are built, OpenSet opens the Stripboard and OpenPlot opens the Shot Designer.
- The grid "Tools" button, the Tools sidebar and the View menu's "Collapse/Expand sidebar" item are removed. Everything they reached is in More, on the bar, or in Office.

## Levi Edition 1.1.0-alpha.3

- **Design system v1 (desktop and tablet):** calmer controls; violet only for primary or active items. Shot List: one pinned header row, empty scenes collapsed, day/night strips, no zebra rows, row actions on hover (always shown on touch). The Plan inspector starts closed on tablets.
- **Screenplay clean-up:** the sidebar is now a Scenes | Characters switch with Title · Drafts · Notes beneath (all tabs kept). The scene list uses Inter (fits more of each heading) with day/night strips, matching the Shot List and Breakdown, and the full heading on hover. The current element and scene are clearly violet. The element bar stays on one line on tablets.
- **Touchscreens:** no leftover hover highlight after a tap.
- **Plan: the inspector panel is gone** (owner's request); the shot list and storyboard get the full width. Everything it did is still available: "Add storyboard panel" is on each shot row (⊞) and in its right-click / long-press menu; captions, panel order and shot reassignment are on the panels themselves. Row buttons (add panel · all fields · delete) are pinned to the right edge, so they stay reachable when the table scrolls sideways (before, All fields and Delete could end up off-screen). Typing hints such as "m:ss" show only on the row you're working on.
- **New: shot list as PDF.** In the Shot List under Actions → PDF…, in Deliver → Exports, and in Project Folders. Landscape, grouped by scene with stripboard colours, column headers on every page, long text wrapped, page numbers and totals. You choose the columns, and the choice is remembered.
- **Strip text colour in PDFs** now uses whichever of black or white reads better. Only the new magenta dusk changes (black text instead of white); every other colour is as before.
- **Call sheet:** the sheet is shown as paper (cream page, black ink), matching what the crew receives. Download PDF is the one main button; Send PDF and the menu are quiet. The logo slot is a neutral placeholder. The PDF itself is unchanged.
- **Dusk strip colours are now magenta:** exterior dusk `#F05AB4`, interior dusk `#FBCFE8` (were purple and lavender, which looked like selection). Applies to the Stripboard, the Shot List and printed schedules for every project that hasn't set its own strip colours. Custom colours are unchanged.

## 1.0.2

- Shot List: always show the lined screenplay in the normal layout; initialize coverage measurement after the editor mounts.
- Call Sheets: use the canonical Google Maps host and provide an external browser fallback. Embedded rendering is not yet verified.
- Packaging: require Node 22 LTS (22.12+ within major 22), retain Windows and Flatpak recipes.

## 1.0.1

- Shot Designer: export a PNG fitted to artwork, with optional grid.
- Breakdown: keep revision and element count badges on one row.
- Stripboard: edit scene shooting estimates in hours/minutes; reset to automatic. Existing schedule totals and timeline use the same scene metadata.

## OpenGate Levi Edition — 1.0 RC1

- Feature freeze: preserve Beta 4 tools, project data and Home startup.
- Refine workspace hierarchy, control spacing and selection states.
- Show release version on Home; add Windows icon and missing-build diagnostic.
- Disable automatic public deployment for the personal edition; add release verification instructions.

## 1.0 Beta 4

- Always start on Home; add StudioBinder Reference library.
- Correct Paperwork navigation test and unused storyboard import.

## OpenGate Levi Edition — 1.0 Beta 3

- Paperwork moved out of Office into Tools → Plan; existing records, exports and access restrictions are unchanged.
- Refined application chrome, navigation, document cards, screenplay controls, planning tables, storyboards and export cards.
- Native printing remains removed; PDF export remains available.

## OpenGate Levi Edition — Milestone 1 preview

- Added stage-based desktop navigation with Write, Plan, Storyboard, and Deliver.
- Added persistent navigator and inspector widths, Reset Layout, and Focus Mode.
- Serialized local saves and added a retryable Save Failed status.

## v0.9.0 — 2026-11-03

- **A sidebar inside projects:** sections and tabs now live in a sidebar on the left, like the Home page, with Reference, Exports and Settings at the bottom.
  - **Every tab in view:** open any section to see its tabs, without hovering.
  - **More room when you need it:** collapse it to icons with ⇤; hover an icon to jump to a tab. It starts as icons on smaller windows and remembers your choice.
- **Classic menus:** File, Edit, View and Help now sit next to the project title. File holds saving, importing and exports; View has Light, Dark and System, and hides the sidebar or side panel. The ↶ ↷ buttons, Share and the save status stay in the bar.
- **The logo goes Home:** click it to save and go to the Home page. It replaces "All projects…". If saving fails, the project stays open.
- **Phones and iPad portrait:** the ☰ menu starts with ← Home, then the sections, Reference, Exports, File, Settings and Help. ⋯ no longer repeats Exports, Settings and Help.

## v0.8.0 — 2026-11-03

- **A new Home page:** a sidebar with Open Gate, Project Folders and Resources. On phones it becomes a compact bar at the top.
  - **Open Gate:** the ways to start a project are now cards, with Recent projects and the credits below.
  - **Drop a project file** anywhere in that section to open it.
  - **Project Folders:** what the free tool does, and a link to its new page.
  - **Resources:** coming soon, with what it will be and why it isn't open yet.
- **Project Folders has its own page:** build a folder layout and add it to your right-click menu on Mac or Windows, with nothing to download: https://opengateapp.github.io/projectfolders/
- **Export everything:** now links to Project Folders.

## v0.7.0 — 2026-11-03

- **Export everything:** one button on Shoot → Exports saves the whole project into one ZIP named after it, sorted into folders.
  - **Folder layouts:** General Video, Resolve Cloud Team or Classic, with their empty folders ready for the shoot. Open Gate remembers your choice on this device.
  - **What's inside:** scripts and drafts, documents, characters, storyboards and frame images, shot lists, breakdown, schedule, call sheets, contacts, locations and photos, budget, paperwork and signed files, mood board images, end credits, press kit, festivals and the social calendar, plus a separate copy of the project file and a `READ ME.txt`.
  - **Choose what's included:** untick anything; items with nothing in them are greyed out with the reason. Large deliverable files start unticked if they'd push the ZIP past 500 MB.
  - **While it builds:** progress and Cancel. If one part fails, the rest still build, and it tells you what was skipped.
  - **Privacy:** the project file has no sharing access. If your access to a shared project is limited, you only get what you can see, with no fees and no project file.
- **Docs:** the exported web page now escapes its title, so characters like `<` and `&` show correctly.

## v0.6.2 — 2026-10-24

- **Help & FAQ:** the FAQ page keeps one width. It no longer widens when you open an answer.

## v0.6.1 — 2026-10-24

- **Release tabs on desktop:** wider screens now get desktop layouts instead of stretched phone ones.
  - **Press Kit:** the film's text, its pictures and the details side by side.
  - **Distribution:** summary cards, deliverables as a table, and the sales & distribution list beside it.
  - **Festivals:** sort, filter and CSV import in the toolbar.
  - **Social & BTS:** the post beside its details in the editor.
- Phones and iPads in portrait keep the cards.

## v0.6.0 — 2026-10-24

A new Release section, money and units in every number box, help built in, and a tour of the sample.

- **Release**, a new section after Shoot:
  - **Festivals** moved here and are shared with the budget: anyone with Release sees the list, deadlines and status; fees, waivers, paid and travel show only to people with the budget. Accepted festivals get laurels.
  - **Press Kit (EPK):** logline, synopsis, director's statement, stills, poster, cast and key crew with bios and headshots, laurel images (PNG/SVG kept as sent, light and dark), tech specs filled from the project. Export a PDF or a one-page website to host anywhere.
  - **Social & BTS:** a content calendar from your milestones (desktop: list and editor side by side), photos and clips, and a check that everyone shown has signed a release. **Share** with your phone's share sheet, **Post to X / Threads / Bluesky** with the caption filled in, copy and download for the rest, then mark it posted. Export the calendar for Buffer or another scheduling tool; type in views and likes.
  - **Distribution:** a deliverables checklist (DCP, masters, mixes, captions, cue sheet, E&O, chain of title…), the sales agents, distributors and platforms you're talking to, and a warning when a licence doesn't cover a planned release.
  - Call sheets can list **BTS & stills** to get that day.
  - A **Marketing / festivals** sharing preset: Release without the budget.
- **Units & currency:**
  - every money box shows the currency, locked inside (**$ [387] /day**, **[20] €**), and other boxes their unit (%, ×, h, min, days, mm, ft or m…);
  - typing "1,200.50" or a pasted "$1,200" both work;
  - **Settings → Units & currency** (shared): any currency, short or clear symbol (CA$), number format, feet or metres, or your region's defaults. Amounts are never converted;
  - location fees are amounts per day or flat;
  - the Shot List lens takes any focal length, and duration is m:ss.
- **Plan ↔ Budget:**
  - budget lines say where their rate comes from (the deal memo, the location);
  - Contacts, Paperwork and Locations show rates with a link to their budget account;
  - a checklist on top of Budget shows what's missing upstream;
  - Plan screens show the budget so far (only for people who can see the budget).
- **Help (?):**
  - an **FAQ** on why Open Gate works the way it does, what happens to your data, and what it doesn't do (also on the GitHub page);
  - **Send feedback** and **Report a bug** open a GitHub form filled in with your app version, never your project;
  - **What's new**.
- **Tour of the sample production:** offered when the sample opens, it walks every section and stops at each problem left in on purpose.
- **One tab at a time:** a second tab with the same project opens it read only, with "Use it here", so tabs can't overwrite each other.
- **Storyboards:** Clear drawing also clears ghost poses, and Ghost pose can't add the same pose twice.
- **Sharing:** the relay was updated for the new Release section; Release edits sync for everyone on this version.

## v0.5.0 — 2026-10-23

Budget help for first-timers, writing to a budget, a desktop Festivals table, and onion-skin poses in storyboards.

- **Budget, explained:**
  - lines tied to the schedule no longer sit at $0 without a word: a notice says why, with **Go to Stripboard** and **Set days by hand**;
  - **Update from breakdown** says what it added and where (click to jump), or what's already there and why, and it's in every view;
  - columns read **How long × How many × Cost of one = Total**, with a "?" on each and on budget words (above/below the line, fringe, contingency, kit fee, rental week).
- **Set up my budget:** a guided setup, one question at a time (your money, shoot days, SAG-AFTRA agreement, cast and crew rates, gear, starter rates, contingency). It's offered on an empty budget and in Budget actions.
- **Your cap on every Budget screen:** "$212 over your $11,000 cap", a warning when the total outgrows your SAG-AFTRA agreement (e.g. Micro-Budget past $20,000), and **ways to cut** ranked by money saved, each one you can **try as a version**.
- **See an example:** a $10,000, 3-day short with one SAG-AFTRA Ultra Low actor, every line explained (rates checked October 2026).
- **Start from a budget** (Home): tell it your money and what you have (gear, free locations, helpers, a union actor) and it suggests how many shoot days, locations, speaking roles and pages that buys. **Write → Limits** then tracks them as you write, flags things that cost money (crowds, cars, rain, kids, animals, stunts, VFX), notes the scene that goes past a limit, and offers story ideas from what you have. Existing scripts: Script tools → Writing to a budget….
- **Reference → Writing to a budget:** what costs money on the page, *El Mariachi* and the Blumhouse model, with sources.
- **Festivals on desktop:** a sortable table; click a row to open its deadlines and details. Phones keep the cards.
- **Storyboards:**
  - **ghost poses:** onion-skin earlier poses inside the same frame to show movement (add, edit, merge or delete them; undo brings them back);
  - on desktop, Image, Clear drawing, Onion skin and Frame guides sit on the toolbar until the frame gets narrow.

## v0.4.1 — 2026-10-23

- **One sample:** Home now has a single **"Try the sample production"** button, which opens "The Last Reel" filled in across every section. The script-only sample is gone.

## v0.4.0 — 2026-10-23

Paperwork and unions, funding and festivals, a filled-in sample production, and a storyboard toolbar made for artists.

- **Paperwork** (Plan → Paperwork), private like the budget:
  - deal memos whose rates feed the budget;
  - releases you can **sign on a phone or iPad**;
  - start forms (recording only that they were received, never SSNs or bank details);
  - a **clearances log** with **Scan script** (phone numbers, addresses, websites, brands, names, tagged props, and now every location);
  - **time cards** with overtime and meal penalties, and payroll CSVs.
- **Unions:** union, status and local for every cast, crew and contact row; the production's agreement (SAG-AFTRA tiers checked October 2026); Taft-Hartley warnings; union fringes; and a call-sheet warning when someone hasn't signed.
- **Reference:**
  - **Guilds & Unions:** researched pages for every major union and honorary society, with sources;
  - **Budget & Funding:** how budgets work, fringes and payroll, crowdfunding (Kickstarter, Indiegogo, Seed&Spark and more), perks and fulfilment, grants and fiscal sponsorship, investors, and tax incentives for the US, UK, Canada, Australia and the EU, plus marketing, festivals, distribution and a money glossary;
  - **Legal & Insurance:** production insurance, E&O, chain of title, releases, music licensing, drones and minors.
  - Every page states when it was checked.
- **Budget → Funding: "How much do I need to raise?"**
  - From your breakdown to a goal: shoot days estimated from page count before you schedule (so the budget isn't $0);
  - a quick estimate with starter rates (it never overwrites your numbers);
  - a checklist of what people forget;
  - your funding sources;
  - what's left to raise before and after the shoot;
  - a **crowdfunding goal that pays for its own fees, perks and postage**.
- **Budget → Festivals:**
  - your festival list with every deadline, fee, festival date, tier, premiere rule and status;
  - **paste a festival's dates and fees** from FilmFreeway or its website (Open Gate reads them on your device; it never scrapes);
  - fees and travel go into the budget, and deadlines show on the Calendar.
- **Marketing:**
  - a Festivals & Marketing block for budgets: stills, EPK, key art, trailer, web, ads, press kit, festival fees, DCP, travel and publicist;
  - a **marketing & festival checklist** in Tasks, timed from your shoot and picture lock.
- **Sample production:**
  - Home now offers **Sample script** or **Sample production**;
  - the production is an original 11-page "The Last Reel" filled in across every section, with **two stunts and their stunt performers**, code-drawn storyboards, a budget at real Ultra Low rates, funding and festivals;
  - a few deliberate problems (Taft-Hartley, an unsigned release, a meal penalty, an uncleared song) show what the warnings are for.
- **Storyboards:**
  - **framing formats** (vertical 9:16 to scope 2.39 and IMAX) and colour-coded frame guides;
  - a **grid** on the toolbar (rule of thirds or N × M, centre mark, safe areas);
  - a simpler toolbar with one colour palette and size previews;
  - **"+ Frame" inside the editor** with onion skin for drawing motion;
  - PDFs that keep the frame's shape.
- **Layout:**
  - sections follow the production pipeline (Shot Lists in Breakdown; Contacts, Locations, Paperwork, Calendar and Tasks in Plan);
  - Reports are now the ⤓ Exports button;
  - the Reference hover menu shows categories and jumps to the page in the sidebar.
- **Contacts:**
  - crew roles are a department dropdown;
  - locations show their clearance status and link to their release;
  - honorary societies add their letters after names in the end credits.
- **Fixes:** menus, dialogs and labels wrap instead of running off; many phone and iPad layout fixes.

## v0.3.0 — 2026-10-19

End credits, and a home for music and footage licenses.

- **End credits** (Shoot → Reports → End credits):
  - **Built from your project as you go:** opening cards, cast, crew sorted into departments, music, stock footage, filming locations, vendors, special thanks, copyright and legal lines.
  - **Arrange them your way:**
    - reorder sections (drag them, or use ↑↓ on touch);
    - rename headings;
    - leave out a section or a single name;
    - add your own sections;
    - choose each section's style: title cards, two-column roll, centred, or names only.
  - **Live preview:** watch the roll scroll at your chosen speed and runtime.
  - **Export for any editor:**
    - text, as two columns or centred, to paste into a scrolling title in Premiere, Resolve, Final Cut, Avid or Vegas;
    - CSV;
    - an **After Effects script** that builds the finished scrolling comp;
    - **Final Cut XML**, which is new and not yet tested in Final Cut itself;
    - a PDF for checking spelling with cast and crew.
- **Licenses** (Budget → Licenses):
  - **What it tracks:** music, stock and archival footage, photos, fonts, software and other clearances.
  - **Details for each license:**
    - terms, territory, media, dates and fee;
    - status, from Needed to Licensed;
    - the scenes it's used in and its timecodes;
    - the license file itself.
  - **Budget:** fees appear automatically as budget lines, in 4200 Music or the new 4600 Licensing & Clearances account.
  - **Credits:** each license suggests its credit line ("Song" Written by… Performed by… Courtesy of…), which goes straight into the end credits.
  - **Exports:** a music cue sheet and a clearance log (CSV).
  - **Warnings:** music or footage that's in the credits but not yet cleared, and licenses about to expire.

## v0.2.1 — 2026-10-19

Polish from the first round of notes on v0.2.0.

- **More room to work:**
  - **Hide the side panel** on any tab with the ⇤ button or ⌘\ (Ctrl+\), remembered per tab.
  - **The top bar fits at every width:** Share, theme, Edit and Settings stay visible down to iPad size, and the section names shorten as it gets tight.
  - **Phone menu:** Write, Breakdown, Budget and the other sections are dropdowns, so the list isn't crowded.
- **Boards:** one "＋ New board" menu (mood board, whiteboard, story map) that fits the sidebar.
- **Storyboards:** put the Shot Designer's top-down plan in a panel's **set plan** box, with that shot's camera highlighted (at the start, a move point or the end for moving cameras). "Fill set plans from Shot Designer" does every panel at once, and the plans print in the storyboard PDF.
- **Character builder:** your species packs live in the same grid as the built-in ones. Click "Create your own pack" (or drop an `.ogspecies` file on it), and use the ⋯ menu to edit, export, delete or import.
- **Reference:**
  - **Hover menu:** hover "Reference" in the top bar for every topic and page.
  - **Sidebar:** categories collapse.
  - **Crew & departments:** new pages on roles and responsibilities, from producer and 1st AD to 2nd AC, best boy, gaffer and colourist.
  - **Smartphone cinematography:** a new page on sensors, codecs, Apple Log and ProRes, storage and rigging, with a phone recording calculator.
  - **Lens pages:** "f-stops & T-stops" and "Lens mounts & adapters" are now separate pages.
  - **Library:** added DCP-o-matic (free DCP creation) and the Blackmagic Camera app (iOS and Android).
  - **Story structures:** they show where each beat falls on short scripts too, and which scene it currently lands on.

## v0.2.0 — 2026-10-19

A big one: new tools for writing, planning the shoot and sharing, and everything works on phones and iPads.

### Write
- **Screenplay drafts.** Save named drafts, or let Open Gate save one a day while you write and before imports. Read any draft, compare two of them (what was added, cut, changed or moved, and how the page count changed), restore a draft, or copy a single scene back.
- **Scene variants.** Keep alternate versions of a scene ("Ending B") and switch between them.
- **Production revisions.** Lock the White draft and work through Blue, Pink, Yellow and the rest of the colours. Changed lines get a * in the margin, pages that grow become 12A and 12B, and the PDF prints the revision colour and date. Breakdown and Stripboard flag scenes changed since the last draft.
- **Story Bible** (Write → Story Bible): a logline, synopsis, tone and themes, plus:
  - **story days** for every scene, filled in from the scene headings; they feed continuity and the breakdown;
  - places linked to real shooting locations;
  - groups and factions;
  - a glossary;
  - genre-aware rules of the world.
- **Character builder:**
  - relationships, with a relationship map;
  - species packs, plus your own packs, which you can export and import as `.ogspecies` files;
  - archetypes, arcs and custom profile fields.

### Visualize
- **Shot Designer** (Visualize → Shot Designer):
  - a top-down plan for each scene, with actors, cameras, lights, walls and props;
  - each camera's field of view is drawn accurately for its lens and sensor;
  - each camera becomes a Shot List row; a moving camera gets a storyboard panel at its start, at each move point and at its end;
  - pinch, pan and long-press on touch screens.
- **Story maps on the board canvas:**
  - connectors that follow the items they join, with labels, colours, dashes and arrowheads;
  - live cards for characters, places, scenes, locations and shots;
  - `[[links]]` in notes, and character sheets show which boards mention them;
  - templates: relationship map, beat board, story-day timeline, investigation board and places map;
  - auto-arrange as a grid, circle, tree or timeline.

### Budget
- **Gear manifest** (Budget → Gear): mark each item Own, Rent, Borrow or Buy.
  - Rented and bought items become budget lines.
  - It shows how much the gear you own saves you, with an optional insurance and upkeep line.
  - Exports a PDF and a CSV.
- **Budget:**
  - prep and wrap days, rental weeks, overtime and 6th/7th days;
  - named numbers and formulas, and sub-items;
  - flat and per-person fringes, and catering per head;
  - insurance, bond, fee and tax-credit lines;
  - a locked approved budget with a cost report;
  - templates and spreadsheet import;
  - stats per account, per shoot day and per page.

### Reference (new section)
- Plain-language guides to story, camera, lenses, lighting, audio, video and data, grip and power, production and post.
- **Calculators:**
  - depth of field and field of view;
  - crop factor;
  - exposure, ND and shutter angle;
  - gels and colour temperature;
  - light falloff;
  - storage;
  - audio;
  - batteries and power load.
- **Story structures** (Three-Act, Save the Cat, Hero's Journey, Story Circle and more). "Use this structure" adds a beat sheet and puts beat markers in the screenplay's Scenes list.
- A **learn-more library** of channels, websites, books, podcasts and free tools.
- "?" links from the tabs to the right Reference page.

### Sharing
- **Per-tab access.** For every tab, an invite can Edit, View, or not see it at all (Hidden).
  - Presets: Co-writer, AD / scheduling, Department head and Investor view.
  - Hidden tabs are never sent to that person.
  - Older shared projects keep working; the owner can update them for per-tab access from Share.
- Open Gate's own relay is used by default; you can still set your own relay under Advanced.

### Settings
- Settings are now split into **This project** (shared) and **This device**:
  - date style, 12/24-hour clock, week start and units;
  - your name and colour;
  - interface size and reduced motion;
  - storage used and "export all projects";
  - a list of keyboard shortcuts.

### Phones, tablets and stylus
- Every new screen works on phones and iPads.
- Apple Pencil and stylus support where you draw.
- Touch alternatives to drag and drop.
- Tabs recover from errors on their own.

## Levi Edition 1.1.0-alpha.1

- Wide web client uses Levi Edition workspaces; compact web layout uses inherited phone navigation with workspace shortcuts and Office template access.
- PWA offline readiness and installation controls on Home; scoped, versioned build-asset caches and non-forced updates.
- Pinned pdf-lib 1.17.1 and its transitive dependencies in the manifest and lockfile; clean builds no longer need a separate install command.
- Added web-only build target, deployment guide and focused tests. No Android APK yet. Desktop packaging retained.

## Levi Edition 1.1.0-alpha.2

- Phone workspace shortcuts and Reference/Exports entries now follow the displayed Lite tab list; Show all tabs still exposes authorized tools.
- Settings and phone-layout shortcuts are hidden when the project's access rules prohibit Setup. Device settings remain reachable for users authorized to open Setup.
- Increased screenplay text size on narrow screens; corrected platform-specific screenplay and File menu shortcut hints.
- Added regression assertions for mobile workspace routing. No project schema, dependency version, service worker or desktop packaging configuration changes.

## Levi Edition 1.1.0-alpha.2 — source reconstruction

- The source for the two entries above was lost; this tree rebuilds them from the 1.0.2 source and the deployed web build. Its stylesheet is byte-identical to the deployed one.
- Restored: Levi shell in wide web windows, Home offline/install panel, scoped service worker, phone workspace shortcuts, access-aware phone drawer (it previously listed tabs a share link hides), shortcut hints, narrow-screen screenplay text, pdf-lib in the manifest. New tests: src/webapp.test.tsx.
- Not restored: the original web-only build target and its tests (the normal build is the web build; see docs/DEPLOY_WEB.md). Phone access to Office templates is unverified.
- Test runs pin the time zone; call-sheet sun times use the computer's zone (see KNOWN_ISSUES.md).
