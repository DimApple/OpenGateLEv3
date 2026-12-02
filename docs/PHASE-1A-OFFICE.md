# Phase 1A — Office foundation candidate
Based on user-verified Candidate C. No package or lockfile changes.
- Office bottom navigation across all stages, with existing tool IDs and permission filtering retained.
- Docs, Contacts, Paperwork, Budget, Funding, Expenses and Licenses moved to Office; Gear remains in its original section.
- Standalone home-screen library stores managed copies in a separate IndexedDB database. Export original bytes; removal only affects the local copy. No editor or project attachment support yet.
- Existing project document format, sync channels and project export unchanged. Project-linked managed attachments, portable native Office format, file IPC, complete code splitting and performance verification remain pending. Some administrative modules are still statically imported by other features.
- npm ci --offline failed (uncached zustand). No typecheck, test, build or runtime results for this candidate. Run npm ci, npm run typecheck, npm test, npm run build, npm run desktop locally. Verify every Office tab, restricted shared project visibility, existing project export/reopen, standalone import/export byte equality and persistence after restart. Use copies of projects.
