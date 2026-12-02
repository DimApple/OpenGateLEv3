# 1.0 Beta 1 — personal development candidate

Based on UI 2.0 Alpha 1. Feature freeze target: finish PDF free text and printing, then stabilize.

## New in this candidate
- PDF annotation mode: Type text, click page, enter text, choose font size and color. Select mode: click draft text to edit; drag to reposition. Undo and redo use the annotation draft history. Save embeds text in the page using Helvetica, not an editable saved annotation. Standard font character coverage is limited; unsupported characters may fail to save. Existing PDF page text is not editable.
- Desktop printing: PDF reader, current annotation/page-organizer draft, screenplay, native documents, visible shot-list groups, complete storyboard, current call sheet, sides and day-out-of-days. Ctrl+P and File > Print active document route to a visible print button. Split workspaces may have multiple printable views; use their explicit Print buttons. Other reports still use existing export workflows.
- Print jobs render PDFs as page images, capped at 250 pages and 160 MiB of encoded images. Native documents and shot lists use restricted formatted HTML; images and unsupported markup are omitted. PDF output fits the selected printer paper rather than preserving exact physical page dimensions. Actual print dialogs and printer output need Linux and Windows verification.
- Desktop preload exposes one print-only IPC method. Main validates the caller and payload, creates an isolated print window, and removes temporary files when done.

## Build
npm ci
npm install --save-exact pdf-lib@1.17.1
npm run typecheck
npm test
npm run build
npm run desktop

## Release gates
- Verify existing projects, autosave/recovery, portable archives and PDF text placement/printing.
- Verify native printing on Linux and Windows, including cancellation, multipage, landscape, page ranges and annotated output. Confirm no extra blank pages.
- Confirm UI 2.0 across both platforms and complete missing inspector/layout polish.
- Document deferred security advisories, intermittent Node/IndexedDB failures and any remaining issues. Resolve LACC template redistribution permission or remove the bundled archive before public distribution. This personal archive includes the LACC source files.
- Produce and test Windows installer and Linux package only after regression checks.

Validation here: TypeScript syntax transpilation and Node syntax checks only; full dependency install, typecheck, tests, build and runtime remain unverified. New free-text test is included but not run.
