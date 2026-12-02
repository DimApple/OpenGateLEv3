# Beta 4 — personal release candidate preparation

- Ordinary launch starts on Home instead of automatically reopening a previous project. Explicit project opening and invitation handling remain intact. Existing tab and layout preferences are retained.
- Home's unfinished Resources page is replaced with Reference: 29 StudioBinder links (individual videos, guides containing videos, courses and a channel). Search and category filters operate locally. No media, remote thumbnails, API or automatic requests are added. External links open via the existing desktop browser handler. The original in-project reference tools remain intact.
- Incorporates the two Beta 3 local fixes: unused storyboard PDF import and updated Paperwork navigation test expectation.
- Version 1.0.0-beta.4; dependency versions unchanged. The inherited lockfile does not include pdf-lib; install pdf-lib@1.17.1 after npm ci as in prior builds.
- Validation: 313 TypeScript files parsed with zero syntax diagnostics; CSS parsed; catalog smoke checks passed. Full typecheck, tests, runtime and packaging not verified: offline npm ci failed ENOTCACHED for zustand. Added two catalog tests and updated the Home test. No public redistribution permission established for the embedded LACC forms; this remains a personal build.
