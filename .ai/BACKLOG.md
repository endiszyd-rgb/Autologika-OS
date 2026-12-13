# Shared task queue
Assignments are proposed work ownership, not proof an agent is running. Status: TODO, IN_PROGRESS, BLOCKED, REVIEW, DONE. Only owner edits assigned scope unless explicit handoff. Claim via agent-status.json with blob SHA compare-and-swap before editing; on conflict re-read. Record branch, PR, paths, lease expiry (UTC), last SHA, next action. No overlapping file edits without coordination.
| ID | Priority | Owner | Backup | Status | Scope |
|---|---|---|---|---|---|
| UI-01 | P0 | ChatGPT | Codex | REVIEW | PR #26 dashboard/navigation; shell.css |
| UI-02 | P0 | Codex | Claude | TODO | PR #27 order center; check #21 overlap; main.jsx and workshop-ergonomics.css |
| UI-03 | P1 | Claude | Codex | REVIEW | PR #28 vehicle intake: unified customer/vehicle search, explicit save blockers, Ctrl+Enter; quick-intake files + scripts/ui-preview.cjs intake steps |
| UI-04 | P1 | Codex | Claude | TODO | Calendar desktop/mobile UX; wait for conflicting tasks |
| QA-01 | P1 | Codex | ChatGPT | TODO | Build, tests and visual regression; review feature branches |
| CI-01 | P0 | Claude | Codex | REVIEW | PR #29. PR CI workflow (.github/workflows/pr-checks.yml): npm ci, npm test (.cjs+.mjs+UI audit), vite build, Electron layout audit under xvfb with artifacts. Deps: none. Done: workflow runs on a PR and results recorded. |
| QA-02 | P1 | Codex | Claude | TODO | Fix pre-existing `npm run test:ui` failure on main: scripts/ui-preview.cjs expects `.pendingbox` containing 'po akceptacji zakresu' in order center (null). Decide app regression (src/main.jsx / order workspace, UI-02 area) vs stale test. Done: test:ui green locally/CI, then remove continue-on-error from ui-preview job in pr-checks.yml. |
ChatGPT coordinates queue and reviews UX; Claude handles complex logic and architecture; Codex implements and tests. Backup may claim BLOCKED task after owner releases it or lease expires and branch/PR is checked. DONE requires commit and verification evidence. Aztec frozen.

## Dynamic ownership
Owner is preferred, not exclusive. Current ownership/status in agent-status.json overrides this table. Any agent may atomically claim unclaimed TODO/BLOCKED work after checking dependencies and existing PRs. Never take active or unresolved expired claims. REVIEW does not block unrelated work. Add distinct tasks when queue is exhausted.
