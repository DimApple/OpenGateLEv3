# OpenGate Levi Edition 1.0 RC1 (personal)

Status: source candidate, not a certified final release. Based on user-accepted Beta 4. Feature freeze: no new editors, print functionality, project schema changes or dependency upgrades. Preserve the previous archive and export a backup of each important project before testing.

## Build on Linux or Windows

Use Node 22 LTS (prefer the official binary if the system Node has exhibited segmentation faults) and npm. Run from the source root:

```
npm ci
npm install --save-exact pdf-lib@1.17.1
npm run typecheck
npm test
npm run build
npm run desktop
```

Stop if any command fails. The inherited lockfile does not yet include pdf-lib; the pinned installation step updates it locally. After successful testing, retain the resulting package.json and package-lock.json in the verified release source. No `npm audit fix --force`. The dependencies could not be resolved in the authoring environment, so full compilation and test execution are outstanding. Expected test count inherited from Beta 4: 332 (not verified).

## Package after successful tests

```
npm run desktop:package -- linux
npm run desktop:package -- win32
```

These produce portable x64 directories in desktop-build. Test them on actual Linux and Windows installations. The existing icon is provided as an ICO for Windows packaging. Installer and Flatpak are still separate unverified deliverables; do not label a portable directory as an installer. For Windows NSIS packaging, after the portable build, run from the source directory (Fish):

```
env npm_config_allow_git=all npx --yes electron-builder@26.0.12 --win nsis --x64 --prepackaged desktop-build/OpenGate-Levi-Edition-win32-x64 -c.productName="OpenGate Levi Edition" -c.appId=opengate-levi-edition -c.directories.output=windows-installer
```

This uses a temporary permission for Git-hosted build-tool dependencies. Check that the setup EXE actually exists and test installation and launch. No trusted code-signing certificate is configured. Flatpak packaging is outstanding. The personal archive must not be publicly deployed until LACC redistribution rights are resolved; the former automatic GitHub Pages deployment is disabled and replaced with manual validation on Linux and Windows.

## Release acceptance gates

- Clean launch always goes to Home; recent projects and settings persist.
- Open a backup of a real older project, edit the screenplay and page breaks, verify undo/redo and save/reopen.
- Open Plan from selected screenplay text; all scenes remain accessible; edit shots and test export.
- Edit storyboards, export sheets, test split layout and workspace navigation.
- Create template copies; PDFs retain layout; verify notes, text, signatures, forms and page manipulation, Save/Save As and external PDF rendering.
- Export a project with attachments from Linux; import on Windows, verify file bytes and project content; repeat in reverse.
- Verify Office navigation, Paperwork in Tools, Reference links in default browser, offline core functionality.
- Verify UI at normal and reduced window sizes; measure startup and scrolling against Beta 4.
- Verify installer launch, data persistence and uninstall on disposable Windows VM; verify Linux package installation and launch.

## Known release blockers and deferred work

Full compilation/tests, runtime visual review, cross-platform regression and packaging remain unverified. Intermittent Node segmentation faults and IndexedDB backing-store errors have not been root-caused. No data reset or Electron profile path change is part of RC1. Saved flattened PDF text/signatures are not movable after reopening; printing is deliberately removed. Security remediation was deferred by the user; rerun npm audit on the locally resolved lockfile before distribution. LACC redistribution permission is unverified. This candidate is not a pixel-for-pixel recreation of the design mockups.
