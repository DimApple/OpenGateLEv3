# UX-04 — Plan navigation and toolbar correction

Based on UX-03. Open in Plan previously wrote the selected screenplay scene ID into `planScene`, which both shot list and storyboard treated as a filter. It now clears the filter and passes a separate jump request to the relevant scene group. Explicit scene filtering remains available, with a clear All scenes action. The visible/total shot counter reflects filters.

Shot list actions and exports are grouped in a menu, search remains visible, and type/priority filters have a clear action. Desktop shot descriptions have a minimum width; other columns remain horizontally scrollable. The Focus Mode toolbar button is removed; the existing Ctrl+Shift+F shortcut is retained. No project model, dependency, or storage changes.

Manual regression: select screenplay text in a later scene, Open in Plan, confirm all scenes are present and the selected scene is scrolled into view. Repeat in split and storyboard layouts. Explicitly filter one scene and clear via All scenes. Verify import, new scene, all three exports, shot editing and existing annotations. Full compilation and runtime verification outstanding; offline npm ci failed because zustand was not cached.
