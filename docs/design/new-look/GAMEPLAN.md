# New look: game plan

Checked against `main` at `5f26f20` (1.1.0-alpha.33) on 2026-12-29; status updated at alpha.41. The code wins if it has moved since.

## Rules for every session

These are the owner's decisions from 2026-12-29. **Inside `.film-look` only**, they replace the violet, cream, bottom bar and More menu rules in `CLAUDE.md` and `docs/ROADMAP.md`. Outside it, the old rules stand.

- Light, dark and system all work (owner, 2026-12-29). The target pictures show dark; build and check both.
- Black, white and grey interface. Colour comes only from pictures and stripboard colours, through `stripColor(p, scene)`.
- Five words across the top: Script, Shots, Shoot, Office, Deliver. No bottom bar, no More menu.
- Fewer things on screen, bigger, in plain words. If it looks like software for engineers, it's wrong.
- The new look is **on by default** (owner, 2026-12-29; it was off before). The old look stays available in Settings → Appearance (`prefs.oldLook`) and has to keep working.
- A real film is in production on this app. No project format changes. No publishing or merging to `main` without the owner's yes.
- New styles go in `src/ui/film.css`, under `.film-look`.
- Restyle and rearrange. Don't rewrite how anything saves or calculates.
- Every feature keeps a home. If one doesn't fit, stop and ask.
- One session, one branch, one job. Branch from the latest `main`.

**Done means:** typecheck, tests and build pass, **and** you clicked through it in a browser at 1440x900, 1080x810 and 810x1080, with the new look on and off. Show before and after screenshots. Say plainly what you didn't test.

## Where it stands

| Piece | State |
|---|---|
| Expenses back under Office | Done, in alpha.33 |
| Five-word nav, black theme, on/off switch | Done, in alpha.33 |
| Shots > Picture (`src/tabs/FilmShots.tsx`) | Done, in alpha.33. Owner hasn't tried it with real shots yet |
| Shot List header | Done. Headings line up and no Subject is cut at 1200, 1440 and 1920 wide |
| Home restyle (Session 4) | Done, in alpha.41. Last film first, Continue button, compact footer (keeps warnings visible) |
| Top bar (Session 4) | Done, in alpha.41. One menu under the film name, single status, loud failed save; OGLE logo kept |
| Shoot (Session 2, `src/tabs/FilmDay.tsx`) | Done, in alpha.41. One day at a time, black text on every strip, Full board button |
| Budget (Session 3) | Done, in alpha.41. Plain-words layout; automatic math untouched for now |
| Script frames (Session 5) | Skipped by owner (2027-01-01) |
| Session 1: rules, Home switch, audit | Done, in alpha.34. What's still wrong is at the end of `docs/KNOWN_ISSUES.md` |
| New look is the default; Old look in Settings | Done, in alpha.35 |
| Delete a picture in Shots > Picture | Done, in alpha.35 |
| Ctrl/Cmd+K pop-up to go to any screen | Done, in alpha.36 |
| Light, dark and system modes | Done, in alpha.34. Not yet tried on a real iPad |

## Session 1. Clean up the ground

Small and safe. Do it first.

1. **Update `CLAUDE.md`.** Add the rules above next to the old design and navigation rules, so the two don't fight. "Where we left off" still says alpha.32; bring it to alpha.33. Link to this file.
2. **Fix the Home switch.** In `src/tabs/HomeScreen.tsx`, "New look (preview)" only sets `filmLook`. The switch in `src/components/ProjectMenu.tsx` also calls `setMode('dark')`. Someone in light mode who uses the Home button gets the new look with the light theme still running underneath. Use one shared function for both, with a test. *(Done. Later the same day the new look got its own light mode, so neither switch changes the mode any more.)*
3. **Report, don't fix:** open every screen in the new look and list anything still violet, hard to read, or cut off.

**Done when:** starting in light mode, both switches give the same result.

## Owner homework, before Session 2

Not for Claude. Levi lists 20 real shots in Shots > Picture, then answers: did one picture at a time help or slow you down? If it slowed him down, All shots becomes the default view in Shots, and that gets fixed before anything new is built.

## Session 2. Shoot: one day at a time

**Target:** `target-shoot.png`. This is the screen that matters most on set, so it comes before the prettier ones.

- New `src/tabs/FilmDay.tsx`, shown for `stripboard` when `film` is on, wired in `src/App.tsx` the way `FilmShots` is.
- Day 1, Day 2 and so on across the top. The date is the headline. Call, wrap, scenes and pages in one sentence under it.
- Full-colour strips, at least 58px tall: start time, scene number, set, inside or outside and time of day, length.
- Black text on every strip, pink included. The current board puts white text on dusk pink, which is hard to read outdoors.
- Banners sit in the same list as dark grey strips.
- Times and totals come from `cascade()` and `dayTotals()` in `src/schedule/engine.ts`. Don't calculate them again.
- Reordering within a day works by drag and by touch. Reuse `moveScenes`, `moveBanner` and the strip's existing action menu.
- A "Full board" button opens the existing `ScheduleTab` for the boneyard, dates, locking, conflicts and PDFs. Same idea as "Storyboard page" in `FilmShots.tsx`.

**Done when:** every time and total matches the old stripboard for all four sample days, including Day 2, which runs past midnight. One tap opens a different day. Usable on an upright iPad with a thumb.

## Session 3. Budget: say it in plain words

**Target:** `target-office-budget.png`

- One huge number: Left to spend. Under it, one sentence with planned, spent, and under or over the limit. Write the over-budget and no-limit-set versions too.
- One main button: Log an expense. It opens Expenses.
- Categories largest first, still opening to their lines.
- Only `PlanView` in `src/tabs/budget/BudgetTab.tsx` and its styles. Leave `src/budget/calc.ts` alone. Everything in the menu stays.
- The cap bar above the page repeats the same facts. Hide it on Budget in the new look, keep it on Gear and Expenses.

**Done when:** every number matches the old Budget, and adding an expense changes Spent and Left.

## Session 4. Home and the top bar

There's no approved picture for this one. **Draw it first and get a yes before writing code.**

- **Home:** the last film you worked on comes first, large, with one button to carry on. Other projects sit under it. The storage and backup notices shrink to one line at the bottom, unless something is actually wrong. **Never hide a failed or missing backup.**
- **Top bar:** File, Edit, View and Help fold into one menu under the film's name. "In sync" and "Saved locally" become one status. **A failed save must stay loud.**

**Done when:** every item from the four menus is still reachable in two clicks or fewer, and a forced save failure is impossible to miss.

## Session 5. Script: frames beside the lines

**Target:** `target-script.png`. Hardest and riskiest, so it goes last.

- Scene list in plain words with the strip colour behind the number: "Drive-in theater", not "EXT. DRIVE-IN THEATE...". Use `scene.set`.
- Each shot's frame sits level with the script line it covers. Clicking it opens that shot in Shots > Picture.
- `src/components/ScriptEditor.tsx` already measures where covered text sits, using `coverageRanges`, to draw coverage lines. Reuse that. Don't build a second one.
- Shots that don't cover a line don't appear. Hide the frames under 1200px wide.
- Don't touch the page, its fonts, or the typing rules in `src/script/commands.ts`.

**Done when:** typing in the sample script feels the same with frames on and off, measured, not guessed. If it gets slower, stop and report.

## Questions for the owner

Ask when the session reaches them. Don't decide them.

1. ~~Ctrl/Cmd+K tool search disappeared with the More menu. Bring it back, or let it go?~~ Answered 2026-12-29: back, as a small pop-up window (`src/ui/Finder.tsx`).
2. ~~The new look is dark only. Is that fine for paperwork in daylight?~~ Answered 2026-12-29: it has light and dark.
3. ~~When does the new look become the default?~~ Answered 2026-12-29: now, with the old look in Settings.

## Stop there

After Session 5, no more redesign. Use it on the film and fix what gets in the way.
