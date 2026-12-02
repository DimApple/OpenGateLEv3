# 1.0 Beta 2 — personal release candidate development

- Remove native print UI, Ctrl+P dispatcher, print renderer, preload bridge, IPC handler and packaging reference. Existing PDF exports remain.
- Include the Beta 1 annotation discriminant type correction for sticky notes and signatures.
- Continue UI 2.0 polish across Home, Write, Plan, Storyboard, Office, PDF and Deliver. No document geometry or storage changes.
- Version 1.0.0-beta.2. Dependency versions unchanged; install pdf-lib 1.17.1 as in Beta 1 (not in supplied lockfile).
- Saved free-text and signature repositioning is deferred: existing flattened content cannot be reliably identified and moved. Draft movement remains.
- Personal LACC template archive retained; redistribution permission unverified.
- Syntax and CSS checks only; npm offline install failed with ENOTCACHED for zustand. Full typecheck, tests, build and platform runtime verification outstanding.
