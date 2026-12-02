# UX-07: Contextual Undo / Redo and storyboard toolbar

- Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y route to the active local editor, native text field or matching project history. In-app Edit menu and top-bar arrows use the same routing. Hidden editors and unrelated modals cannot claim shortcuts.
- Explicit page-break inserts/deletes are isolated in ProseMirror history. Insert at end includes an empty action paragraph so writing can continue. Select the break rule to delete it.
- Project history entries retain tool scope; shots/storyboards share a scope, as do budget/expenses. Disjoint tracked project fields can undo independently; overlapping newer changes block out-of-order undo. New project edits still clear redo history. Native text-field changes and unlabeled automatic updates are not converted into persistent project history. Saved PDF edits are not undoable after closing the draft editor. Shared Yjs history still uses its own manager.
- Linux/Windows native Electron default menu removed to prevent competing Edit accelerators; in-app File/Edit/View/Help menus stay available. Ctrl+Shift+I opens developer tools.
- Storyboard secondary options grouped under Options; export and visible/total count remain prominent.
- No dependency or project schema changes. Existing pdf-lib installation remains required. Full compile/test and Windows runtime checks pending; npm offline cache missing dependencies in build environment.
