# 1.1.0-alpha.2 desktop build: test record
Tested by the owner on 2026-12-02. Builds were made by the owner on CachyOS with `bash packaging/build-release.sh all`, from `main` at `2f95d45`.

Artifacts: `OpenGate-Levi-Edition-1.1.0-alpha.2-x86_64.flatpak` and `OpenGate-Levi-Edition-1.1.0-alpha.2-Windows-x64-Setup.exe`. **SHA-256: not yet recorded.** Add the lines the build printed.

| # | Check | Flatpak (Linux) | Windows installer |
|---|---|---|---|
| 1 | Installs; launches from app menu / Start menu | ✅ | not tested on Windows (ran under Wine) |
| 2 | Relaunches after full quit | ✅ | not tested on Windows (ran under Wine) |
| 3 | New project survives quit and relaunch | ✅ | not tested on Windows (ran under Wine) |
| 4 | Opens a `.opengate` file exported from the previous version | ✅ | not tested on Windows (ran under Wine) |
| 5 | Save As to home folder | ✅ | not tested on Windows (ran under Wine) |
| 5b | Save to removable or second disk (Flatpak sandbox) | not tested (no device available) | n/a |
| 6 | No web-app status panel in the desktop app | ✅ | not tested on Windows (ran under Wine) |
| 7 | Ctrl-based shortcut labels | ✅ | not tested on Windows (ran under Wine) |
| 8 | Narrow window keeps the desktop shell | ✅ | not tested on Windows (ran under Wine) |
| 9 | Office PDF edit and export (edit a real PDF, save, verify in an external viewer) | ✅ | not tested on Windows (ran under Wine) |
| 10 | Call sheet PDF from the sample production | ✅ | not tested on Windows (ran under Wine) |
| 11 | Excel export opens | ✅ | not tested on Windows (ran under Wine) |
| 12 | Uninstall and reinstall keeps projects | n/a | not tested on Windows (ran under Wine) |

Notes
- **The Windows installer has not been tested on Windows.** The owner ran it under Wine on CachyOS, where it made the laptop unstable. Electron under Wine is not representative, so the Windows column records no result. The earlier Windows launch failure (KNOWN_ISSUES.md) is **unresolved, not disproven**. An earlier claim in this session that it was fixed was wrong.
- Item 9 passes on Flatpak: a real PDF was edited, saved and verified. This is the only feature that uses the pdf-lib dependency changed in this release.
- Windows needs a real Windows 10/11 machine or virtual machine. Do not use Wine.
