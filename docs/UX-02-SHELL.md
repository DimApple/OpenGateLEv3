# UX-02 — Stage-independent desktop shell

Baseline: accepted UX-01. Removed production-stage selection and stage-specific workspace preferences from the runtime navigation. Old stored stage keys are ignored, not erased. The existing `slateline.tab` and `slateline.sections` preferences continue to remember navigation. Collaboration restrictions remain effective; Office appears when at least one Office tool is allowed. All specialist tools remain accessible from the existing Tools sidebar. Added compact bottom navigation icons and a direct Settings action. Existing focus mode and panel preferences remain unchanged. Header wraps on narrow windows rather than hiding actions. Workspace-specific layout redesign and templates are deferred to their own UX stages.

No dependency, project schema, or storage changes. `pdf-lib` still requires the pinned installation used by the previous source archive. Local verification requires the user's normal npm installation and desktop smoke tests.
