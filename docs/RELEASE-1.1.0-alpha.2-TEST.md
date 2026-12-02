# 1.1.0-alpha.2 desktop build: test record
Tested by the owner on 2026-12-02. Builds were made by the owner on CachyOS with `bash packaging/build-release.sh all`, from `main` at `2f95d45`.

Artifacts: `OpenGate-Levi-Edition-1.1.0-alpha.2-x86_64.flatpak` and `OpenGate-Levi-Edition-1.1.0-alpha.2-Windows-x64-Setup.exe`. **SHA-256: not yet recorded.** Add the lines the build printed.

| # | Check | Flatpak (Linux) | Windows |
|---|---|---|---|
| 1 | Installs; launches from app menu / Start menu | ✅ | ✅ |
| 2 | Relaunches after full quit | ✅ | ✅ |
| 3 | New project survives quit and relaunch | ✅ | ✅ |
| 4 | Opens a `.opengate` file exported from the previous version | ✅ | ✅ |
| 5 | Save As to home folder | ✅ | ✅ |
| 5b | Save to removable or second disk (Flatpak sandbox) | not tested (no device available) | n/a |
| 6 | No web-app status panel in the desktop app | ✅ | ✅ |
| 7 | Ctrl-based shortcut labels | ✅ | ✅ |
| 8 | Narrow window keeps the desktop shell | ✅ | ✅ |
| 9 | Office PDF edit and export (edit a real PDF, save, verify in an external viewer) | ✅ | not tested |
| 10 | Call sheet PDF from the sample production | ✅ | ✅ |
| 11 | Excel export opens | ✅ | ✅ |
| 12 | Uninstall and reinstall keeps projects | n/a | ✅ |

Notes
- The Windows installer launches. Earlier releases recorded a launch failure (KNOWN_ISSUES.md), and that is not reproduced in this build.
- Item 9 passes on Flatpak: a real PDF was edited, saved and verified. This is the only feature that uses the pdf-lib dependency changed in this release.
- **Windows column unconfirmed.** After testing, the owner reported that "the Windows program makes my laptop wig out". Still to establish: whether it ran on real Windows or under Wine, what the symptom is, and when it happens. Until then, treat every Windows ✅ above as provisional.
