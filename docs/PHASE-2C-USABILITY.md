Phase 2C usability revision
- Sticky note and typed signature: choose tool, click page, enter text in modal, confirm. Draft note markers and saved note list open readable dialogs. Reader has page notes button.
- Save As in page organizer and annotation editor uses a named destination dialog. Disk option uses existing download helper; library option preserves existing managed-copy behavior. Export does not clear draft or overwrite managed copy.
- No dependency changes. Install pinned pdf-lib@1.17.1 after npm ci as in prior build.
- Syntax transpilation passed. Full typecheck/build/runtime not executed: offline npm ci failed ENOTCACHED. Verify persistence and external reader compatibility with disposable PDFs.
