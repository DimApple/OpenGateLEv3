# 1.0.2 desktop maintenance

- Normal Shot List always displays the lined screenplay, ignoring legacy hidden preferences. The existing Shot List + Storyboard Split layout remains separate. Coverage measurement now runs in a passive effect after the earlier effect constructs the editor view. Existing coverage marks, labels, project format and exports are unchanged.
- Call Sheets uses the canonical www.google.com map host and an always-available external Google Maps link when the embed is visible. This avoids relying exclusively on the iframe. The exact Flatpak embed failure is not proven and the embed remains unverified. Electron navigation and permission restrictions are unchanged.
- Node 22 LTS (22.12 or newer, below 23) is the supported build version. The package manifest and packaging script enforce/document this range; the script checks before npm installation. Existing pinned npm dependencies and the local pdf-lib lockfile bootstrap are unchanged.
- Web/Android platform expansion is deferred. Existing PWA and mobile code are unchanged.

Build: see [packaging/README.md](../packaging/README.md). Use a separate extracted source directory and back up projects before installing. Run both packaging targets separately. Test opening Shot List with existing coverage, switching away and returning, toggling storyboard Split, modifying lines, exporting lined PDF, and the map link on Flatpak and Windows. The new coverage mount test uses deterministic coordinates in jsdom, not a real browser layout.

Authoring verification: 319 TypeScript/TSX source files parsed without syntax errors, CSS and packaging shell syntax passed, and source archive inventory was compared against 1.0.1. Registry lookup failed EAI_AGAIN and offline npm ci failed ENOTCACHED (zustand 4.5.5), so full compilation, regression suite, live map rendering and both package builds remain unverified. No runtime dependency versions changed.
