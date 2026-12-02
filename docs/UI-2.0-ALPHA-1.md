# OpenGate Levi Edition — UI 2.0 Alpha 1

Base: UX-10 Application Polish Personal Source. This is a source candidate, not a compiled release.

Implemented: Home project grid/list and project count, shared desktop shell styling, screenplay scene search, Plan inspector close control, standalone storyboard scene sidebar and dark editing cards, collapsible Office sidebar, compact template selection grid with selected original PDF preview, single Create copy action that uses the existing PDF-copy path for paired forms and the native document path for text templates, PDF panel restyling, Deliver heading and card treatment. No schema or dependency changes. LACC bundle retained unchanged for personal use only pending redistribution clearance.

Not implemented in this candidate: fully unified PDF canvas, new screenplay inspector, storyboard metadata inspector, mockup-only functionality and project artwork, comprehensive component migration. Runtime appearance and regression tests remain unverified. Existing custom DOCX text imports still do not preserve layout; paired LACC forms bypass that conversion on copy.

Build on a machine with the dependencies available: npm ci; npm install --save-exact pdf-lib@1.17.1; npm run typecheck; npm test; npm run build; npm run desktop. The baseline does not declare pdf-lib in its lockfile; the local pinned install is still required.
