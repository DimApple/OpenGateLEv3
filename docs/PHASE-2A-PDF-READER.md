# Phase 2A — PDF reader candidate

Baseline: Phase 1C Project Portability. No package or lockfile modifications.

Open Office (home) or Office > Documents > Attachments (project), import a PDF, then choose Open PDF. The lazy-loaded reader uses the existing PDF.js worker with isEvalSupported disabled, provides page navigation, thumbnail batches, zoom, fit width, view rotation, password entry and case-insensitive page-level text search. Export original returns the stored bytes unchanged. No annotations, page edits, OCR, text-selection overlay or PDF writes are implemented. Search locates matching pages, not individual highlighted occurrences. Viewer settings are session-local.

Verification: four helper tests added. Offline npm ci failed because zustand 4.5.5 is not cached. Typecheck, full suite, build and runtime remain unverified. Existing PDF.js security advisories remain deferred; use trusted PDFs. Test Linux and Windows with text PDFs, scanned PDFs, password-protected files, invalid files and project archive round trips. Keep Phase 1C untouched.
