# Shared live state
2026-12-13. No verified active claims yet. Assignments in BACKLOG.md are not evidence of execution.
## Claims
| Task | Agent | Status | Branch/PR | Paths | Lease expiry UTC | Last SHA | Next action |
|---|---|---|---|---|---|---|---|
| UI-01 | ChatGPT | REVIEW | ui/desktop-navigation-dashboard-clarity / #26 | src/design-system/shell.css | — | ea8372ef5b7e282fb4d67d718229fe04ecc7ffe9 | QA-01 Codex: run layout/build and inspect desktop/mobile; no active claim |
| UI-02 | Codex | TODO | PR #27 | src/main.jsx, src/workshop-ergonomics.css | — | unverified | Check overlap with #21 |
| UI-03 | Claude | REVIEW | feature/vehicle-intake-quick-search / #28 | src/quick-intake-screen.jsx, src/quick-intake-model.js, src/quick-intake.css, tests/quick-intake-model.test.mjs | — | 2b9a9847ab09d9a0db6debb978012f7efc3c91e7 | QA-01 Codex: test:ui/test:layout + visual check of intake desktop/mobile; no active claim |
| UI-04 | Codex | TODO | not selected | verify | — | — | Calendar UX |
| QA-01 | Codex | TODO | feature branches | tests/build | — | — | Verify available build/test commands |
## Blockers / handoffs
None recorded. For each: task ID, agent, UTC date, exact error, attempts, evidence, remaining action, backup, released claim. Update with current blob SHA; re-read on conflict. agent-status.json is authoritative for live claims; reconcile BACKLOG after updates. No secrets or customer data. Aztec frozen; full build unconfirmed.

UI-01: PR #26 diff verified, no pull_request workflow runs returned; build/visual tests pending. Next: Codex QA-01; UI-02 remains Codex-owned.

UI-03 (2026-12-13, Claude): PR #28. vite build OK, tests/*.mjs 244/244, audit-ui-connections OK. Not run here: 3 .cjs suites (cloud-sync, database-migration, remote-approval-sync) fail only because the Electron binary is not installed in the Claude environment; test:ui/test:layout need Electron. Claim released (REVIEW).
