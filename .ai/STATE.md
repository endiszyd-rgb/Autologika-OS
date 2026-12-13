# Shared live state
2026-12-13. No verified active claims yet. Assignments in BACKLOG.md are not evidence of execution.
## Claims
| Task | Agent | Status | Branch/PR | Paths | Lease expiry UTC | Last SHA | Next action |
|---|---|---|---|---|---|---|---|
| UI-01 | ChatGPT | REVIEW | ui/desktop-navigation-dashboard-clarity / #26 | src/design-system/shell.css | — | ea8372ef5b7e282fb4d67d718229fe04ecc7ffe9 | QA-01 Codex: run layout/build and inspect desktop/mobile; no active claim |
| UI-02 | Codex | TODO | PR #27 | src/main.jsx, src/workshop-ergonomics.css | — | f387758142076ad2a085177fe2bdca4fc1b99b34 | Check overlap with #21; existing scope simplification already committed; test empty/populated/locked orders |
| UI-03 | Claude | REVIEW | feature/vehicle-intake-quick-search / #28 | src/quick-intake-screen.jsx, src/quick-intake-model.js, src/quick-intake.css, tests/quick-intake-model.test.mjs | — | 2b9a9847ab09d9a0db6debb978012f7efc3c91e7 | QA-01 Codex: test:ui/test:layout + visual check of intake desktop/mobile; no active claim |
| UI-04 | Codex | TODO | not selected | verify | — | — | Calendar UX |
| QA-01 | Codex | TODO | feature branches | tests/build | — | — | Verify available build/test commands |
## Blockers / handoffs
None recorded. For each: task ID, agent, UTC date, exact error, attempts, evidence, remaining action, backup, released claim. Update with current blob SHA; re-read on conflict. agent-status.json is authoritative for live claims; reconcile BACKLOG after updates. No secrets or customer data. Aztec frozen; full build unconfirmed.

UI-01: PR #26 diff verified, no pull_request workflow runs returned; build/visual tests pending. Next: Codex QA-01; UI-02 remains Codex-owned.

UI-03 (2026-12-13, Claude): PR #28. vite build OK, tests/*.mjs 244/244, audit-ui-connections OK. Not run here: 3 .cjs suites (cloud-sync, database-migration, remote-approval-sync) fail only because the Electron binary is not installed in the Claude environment; test:ui/test:layout need Electron. Claim released (REVIEW).

2026-12-13 13:59 UTC — PR #27 verified open/draft, HEAD f387758142076ad2a085177fe2bdca4fc1b99b34, branch ui/repair-scope-single-action. CI Vehicle photos quality checks succeeded (run 48989175289); not evidence of order-center layout/build. PR #26 and #28 unchanged, no pull_request runs. No active claims; UI-02 and QA-01 remain Codex-owned, no explicit handoff. Next: Codex compare #27 with #21, verify repair scope and run layout/build; ChatGPT can review without editing. No application changes this session.
