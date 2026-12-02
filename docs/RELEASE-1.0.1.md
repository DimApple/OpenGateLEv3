# 1.0.1 patch

- Shot Designer > Plan options > Export PNG — fit to content / Export PNG with grid. The SVG clone omits selection handles, viewport grid and viewport scale bar, includes set drawings, labels, movement paths and shapes, and measures its geometry with padding. PNG longest dimension is capped at 4096 pixels. The original diagram is not edited.
- Breakdown navigation uses a single badge group for revision and element count.
- Stripboard: select a duration on the strip, or use its context menu, enter hours and minutes, and save or reset to automatic. Existing per-scene metadata and timeline cascade are reused; fixed starts and wraps are preserved. Editing requires breakdown metadata write permission.
- Both packaging targets retained; version and Flatpak output filename updated. No data schema change. Keep a project export backup before updating.

Verification in authoring environment: TS syntax parsing and standalone PNG helper typecheck; dependency installation blocked (uncached npm dependencies), so full typecheck, regression suite, installer and in-app rendering not verified. Added three regression tests for framing, input validation and schedule totals. A browser smoke test was attempted but timed out.
