# Known issues and verification gaps

- Windows installer launch was reported to fail. This baseline does not include the installer recipe or a Windows test environment. Root cause is undetermined.
- Flatpak manifest and published Flatpak were unavailable in the baseline source. Flatpak installation and launch remain unverified.
- The debounced IndexedDB autosave and manual flush both call the database save path without explicit write serialization. Manual flush can mark the store saved after a newer edit. The error path returns to dirty state and the UI has no separate Save Failed state. Asynchronous before-unload flushing needs exit/recovery testing.
- The current shell exposes Write and Plan on the bottom bar. The stage selector, independent Storyboard and Deliver workspaces, Focus Mode and hybrid layout persistence remain planned.
- Existing automated tests leave interactive drawing, desktop print/PDF, older production project migration, installed-app launch and workspace timings unverified.
- Call-sheet sunrise/sunset are computed for the location's coordinates but displayed in the computer's time zone (`sunriseSunset` in `src/schedule/callsheet.ts`). Locations have no time-zone field, so a sheet prepared in a different zone from the shoot shows wrong sun times. Tests pin `TZ=America/Toronto` to stay deterministic. Fix: add an IANA time zone to locations (schema change, Milestone 1).
