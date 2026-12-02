# 1.1.0-alpha.2 desktop build: test record
Tested by the owner on 2026-12-02. Builds were made by the owner on CachyOS with `bash packaging/build-release.sh all`, from `main` at `2f95d45`.

Artifacts: `OpenGate-Levi-Edition-1.1.0-alpha.2-x86_64.flatpak` and `OpenGate-Levi-Edition-1.1.0-alpha.2-Windows-x64-Setup.exe`. SHA-256, as reported by the owner from `sha256sum` in `release/`:

```
cee181a3744a04e1092e383d6f0c3a2f32978c239d389f0ef201edb586d115bb  OpenGate-Levi-Edition-1.1.0-alpha.2-Windows-x64-Setup.exe
16f722a6810603b9e3012d7033c470bb7cc64e446c4559b052a9b5db3cd8927f  OpenGate-Levi-Edition-1.1.0-alpha.2-x86_64.flatpak
```

These are the files the results below apply to. A rebuild produces different hashes (build timestamps), so a rebuilt installer is untested until it is checked again.

| # | Check | Flatpak (Linux) | Windows 11 (VM) |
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
| 9 | Office PDF edit and export (edit a real PDF, save, verify in an external viewer) | ✅ | ✅ |
| 10 | Call sheet PDF from the sample production | ✅ | ✅ |
| 11 | Excel export opens | ✅ | ✅ |
| 12 | Uninstall and reinstall keeps projects | n/a | ✅ |

Notes
- Windows: the owner ran all 12 checks on Windows 11 in a quickemu/QEMU virtual machine. An earlier run under Wine made the laptop unstable and is discarded as unrepresentative. An interim claim that the launch failure was fixed, based on the Wine run, was wrong; it is now confirmed by the VM run.
- **The Windows launch failure recorded for earlier releases does not occur in this build.**
- Item 9 passes on Flatpak: a real PDF was edited, saved and verified. This is the only feature that uses the pdf-lib dependency changed in this release.
- For future Windows testing, use a Windows machine or VM, never Wine.
