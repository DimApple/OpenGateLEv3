# OpenGate 1.0 RC2 (final candidate)
- Restore lined screenplay visibility by default in Plan / Shot List; explicit hide/show choice persists under a new preference key. Existing coverage marks, editor, export and project format unchanged. Split remains shot list + storyboard.
- Scope Vitest to src, avoiding Flatpak build tree permissions on repeated builds.
- Keep RC1 packaging manifest and runtime unchanged. Package separately with `bash packaging/build-release.sh linux` and `bash packaging/build-release.sh win32`.
- Packaging bootstraps pinned pdf-lib 1.17.1 into the manifest and lockfile before npm ci; installed Electron packages need no external npm setup.
- Personal templates remain private; redistribution permission unresolved.
- Verify shot lines on an existing lined project, edit coverage, hide/show, export lined PDF, and test both installed packages before declaring 1.0 final.
