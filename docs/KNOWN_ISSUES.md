# Known issues and verification gaps

- ~~Windows installer launch was reported to fail.~~ **Resolved in 1.1.0-alpha.2:** the installer installs and launches from the Start menu on Windows 11. Verified by the owner in a VM on 2026-12-02 (docs/RELEASE-1.1.0-alpha.2-TEST.md). Root cause in earlier builds is still unknown; the RC2 executable-name fix is the likely one.
- **Desktop builds dropped (2026-12-13).** The Electron app, Flatpak and Windows installer are gone; OpenGate is a web app only. Projects saved in an old desktop install stay in that app's profile: open it once and use Save As to export `.opengate` files, then open them in the web app.
- ~~Autosave / manual flush race, no Save Failed state~~ **Resolved (2026-12-11):** browser saves go through one queue (`enqueueSave`), a failed save shows "Save Failed" (also on upright iPad) and retries by itself (2s → 30s); work is saved when the page is hidden or closed (`visibilitychange`/`pagehide`, not just `beforeunload`, which iPad Safari often skips); file writes (Save, Save As, file autosave) share one queue so none are dropped. **Not tested end to end:** writing to a real file through Chrome's save picker (it can't be driven headless) and a real iPad suspending the page.
- **Asking the browser to keep projects ("Keep my projects safe") is the browser's decision.** Chrome usually says yes only once the app is installed or used a lot; headless Chromium said no. The home page explains that and offers backups.
- The current shell exposes Write and Plan on the bottom bar. The stage selector, independent Storyboard and Deliver workspaces, Focus Mode and hybrid layout persistence remain planned.
- Existing automated tests leave interactive drawing, desktop print/PDF, older production project migration, installed-app launch and workspace timings unverified.
- Call-sheet sun times use the call sheet's time zone (schema 6). Since 2026-12-11 a zone is filled in from the computer as soon as coordinates are typed (or Sun is pressed), and a zone that's more than 2.5 hours off the coordinates' sun clock gets a "check the time zone" note. **It can't catch a zone that's an hour or two off** (Toronto vs Chicago): the zone isn't looked up from the coordinates (that needs time-zone boundary data the app doesn't ship), and Locations don't have one. Older sheets with coordinates and no zone keep following the computer until someone presses **Use <zone>** or picks one. Known false alarm: far-western China (Beijing time). Tests pin `TZ=America/Toronto`.
- ~~Office text documents export only as HTML~~ **Fixed 2026-12-11:** Export PDF in the editor and the library ⋯ menu (`src/pdf/docPdf.ts`). The PDF uses jsPDF's built-in Times, so non-Western-European letters don't print (same as every other PDF here). .docx export still doesn't exist. ~~Design note for D0 still stands: PDF and DOCUMENT cards in the library look nearly identical.~~ **Fixed 2026-12-13:** Editable Docs show a cream miniature paper preview with live opening lines and a violet pill; PDFs show their rendered page with a terracotta PDF badge.
- ~~Call sheet PDF may save as "download"~~ **Fixed 2026-12-11:** `safeName()` maps typographic dashes to "-", and call sheet PDFs are named with the ISO date first (`datedFileName`).
- **Daily reports have data but no screen yet** (format 7). They arrive with OpenSet. Until then, nothing in the app writes them.
- **The report's cast times come from the time cards, which live in the budget** (private under share-link permissions). A crew member who can see reports but not the budget will see no cast times. Decide when the report screen is built.
- **The scene-removal warning's Undo** undoes the latest script edit. It is offered right after the removal, so that is the removal; if you keep typing first, Undo (Ctrl+Z) needs pressing more than once. In a shared project no Undo button is shown, since the removal may have been a collaborator's.
- **OpenPlot (format 8), not yet checked:** the upgrade was tested on the owner's real project as data (the project-upgrade test, and a look at what it makes: two sets, three shot diagrams, one "Scene drawing" kept because its camera's shot no longer exists), but that project hasn't been opened in the new screen in a browser. Only the sample was driven there.
- **OpenPlot: printed plans and storyboard set-plan pictures include the floor plan since 2026-12-11.** On shot pages and storyboard pictures it shows only as far as the frame around the shot reaches; the Set page shows all of it.
- **OpenPlot: label placement is a best effort.** In a crowded room labels end up stacked close together; they no longer overlap each other, but a label can still cross a camera cone or a wall.
- **OpenPlot: walls drawn before alpha.7 don't join at corners** (they keep their old ends). Drag one near the other's corner and it snaps into place.
- **OpenPlot: the colour mixer's undo** records one step per choice; while the system colour picker is open, changes are live and become one undo step only when you click elsewhere.
- **OpenPlot: on touch screens,** the new room and wall tools and bigger handles were checked in an emulated iPad (Chromium), not on a real iPad in Safari.
- **OpenPlot: measuring scales the floor plan only.** If walls were traced before measuring, they keep their size; measure first, then trace (the hint says so).
- **OpenPlot: sets are matched to scenes by name.** A scene without a set uses one whose name matches the location in its heading ("Projection Booth"); a scene can be moved to another set from the Set tab. Removing a set isn't offered yet (an unused set is harmless).

## Cast & crew (was Paperwork), 2026-12-03
- The **Blank form ↗** links (IRS W-4 and W-9, USCIS I-9) were not opened from the cloud session (those sites are blocked there). They are the official long-standing addresses; check them once on a real device.
- Clearances, time cards and in-app document text/signing no longer have a screen (owner removed them). Their data is still read and kept in projects, and the code behind them (`src/paperwork/clearanceScan.ts`, `timecards.ts`, `templates.ts`, `SignaturePad`) is still used elsewhere (call sheet, locations' clearance status, budget) or unused. Decide later whether to delete what's unused.
- ~~No blank forms are offered for deal memos, releases or NDAs~~ **Since 1.1.0-alpha.25** Office → Templates includes the owner's blank Wandering Rose forms: crew deal memo, actor performance agreement, on-camera, minor and music releases, location agreement and waiver of liability. There is still no NDA.



## iPad: dense tables are cramped (found in the 2026-12-04 audit; Contacts, Gear, Tasks and Expenses fixed for upright iPad on 2026-12-08, touch-target sizes still open)
- Contacts: names cut to a few letters, crew role dropdowns show "Direc", "Produ"; email column tiny.
- Gear: item names cut; the cost column is off the right edge (reachable by scrolling sideways, but not obvious).
- Tasks: task names cut to a few words.
- Expenses: vendor and description cut.
- Many buttons are smaller than a comfortable finger target (under 24 px), most on Storyboard, Shot Lists, Stripboard and Contacts.
- **2026-12-11 sweep:** Shot List on an upright iPad is now two-line cards (no sideways swipe; Split view wraps the details into two columns). Contacts, Gear and Expenses tables fit their screen at every width checked (901–1920; Contacts at 901 used to scroll sideways). Still open, on purpose: on a sideways iPad (1024) long values stay cut where the table has no more room (crew roles like "1st assistant director (1st AD)", gear category "Power & cables", long scene headings in the storyboard's scene box); role and scene boxes show the full text on hover. Gear below ~960 px wide still scrolls sideways (as before). Phone layouts weren't touched (phone is frozen).

## New look: what's still wrong (audit of 1.1.0-alpha.33, 2026-12-29; found, not fixed)

Every screen, plus most pages behind them, opened in the new look with the sample production at 1440x900, 1080x810 and 810x1080 in Chromium. Not checked on a real iPad. Not compared with the old look, so some of the cut-off items probably exist there too.

**Broken**
- **Light mode can still get underneath the new look.** View → Light (also System on a light computer, and Settings → Appearance) works while the new look is on. The "Grid" button in Office → Documents goes white on white again. Anyone who used the Home button in light mode before the fix is already in this state until they turn the new look off and on. Ask the owner: hide those choices in the new look, or keep it dark whatever is picked?
- Turning the new look off leaves you in dark mode even if you started in light. Both switches do this.

**Still violet or blue**
- Links: Deliver ("Get Project Folders"), Settings → Unions & societies and About & help.
- Union badges (SAG-AFTRA, IATSE) on Cast & crew, a person's page and the call sheet.
- The dashed 16:9 frame on the Storyboard page and in Split is blue.
- Breakdown's Props and Visual Effects tags are violet. They're category colours the user can change, not leftovers, but they aren't pictures or strip colours either.

**Other colour outside pictures and strips**
- Green "In sync"; orange, green, red and blue Take log buttons and ratings; orange "Needs W-4" and "deal memos missing"; green money lines on Gear and Budget; status dots on Locations; red PDF labels on Production templates. Ask the owner whether good/bad/warning colours are allowed.
- Cream document previews in Documents and Production templates.

**Hard to read**
- Stripboard: white on dusk pink (contrast 3.1; 4.5 is the usual minimum). Session 2 covers it. Start times on the other strips are small and grey.
- Take log: white on the orange Circle button (3.2), and "Bad" in the list (3.4).
- Storyboard page and Split: "Click to draw" is pale grey on white (2.4).
- Office on an upright iPad shows icons with no words. Cast & crew, Locations and Gear share one icon; Budget and Expenses share another.

**Cut off**
- The film's name on both iPad sizes: "The Last ..." for The Last Reel.
- Scene names in the Script and Tag lists: "EXT. DRIVE-IN THEATE..." (Session 5 covers it).
- Gear on a sideways iPad: item and category names ("Came", "Lighti"), and the table scrolls sideways.
- Shots → All shots on a sideways iPad: the right side of the script page is hidden behind the list.
- Split at laptop and sideways iPad size: the lens box is squeezed to nothing. The Storyboard page's lens box is cut on both iPad sizes.
- Call sheet: contact phone numbers at every size, some names on iPad.
- Expenses on a sideways iPad: vendor and description. Take log notes on an upright iPad.
