# Shared live state
2026-12-13. No verified active claims yet. Assignments in BACKLOG.md are not evidence of execution.
## Claims
| Task | Agent | Status | Branch/PR | Paths | Lease expiry UTC | Last SHA | Next action |
|---|---|---|---|---|---|---|---|
| UI-01 | ChatGPT | REVIEW | ui/desktop-navigation-dashboard-clarity / #26 | src/design-system/shell.css | — | ea8372ef5b7e282fb4d67d718229fe04ecc7ffe9 | QA-01 Codex: run layout/build and inspect desktop/mobile; no active claim |
| UI-02 | ChatGPT | REVIEW | PR #27 | scripts/ui-preview.cjs | — | f4724d0b89306bf0381bfa2a867ea93e4357dbc4 | Run full Electron test:ui; review flat tabs |
| UI-03 | Claude | REVIEW | feature/vehicle-intake-quick-search / #28 | src/quick-intake-*, tests/quick-intake-model.test.mjs, scripts/ui-preview.cjs | — | 67ba9ed1c4a7429048119802bcbf51d250ac57d1 | Human/ChatGPT review of intake screenshots; merge decision by Andreas |
| CI-01 | Claude | REVIEW | ci/pr-checks / #29 | .github/workflows/pr-checks.yml | — | f92e0fe209d84f190b197d241c28bfacd11f28e7 | Andreas: merge #29 so every PR gets checks |
| QA-02 | Claude | REVIEW | fix/ui-preview-stale-order-assertions / #30 | scripts/ui-preview.cjs | — | def82ceaf6ee2e6f49ca5619eeed836420ab50fc | Merge #30; then remove continue-on-error in pr-checks.yml (CI-01) |
| UI-04 | Claude | REVIEW | ui/schedule-day-load / #31 | src/schedule.jsx, src/schedule.css, src/schedule-model.mjs, tests/schedule-model.test.mjs | — | ca190b05e6f902c27327473e2626577d392c6ed8 | Review screenshot (artifacts/layout/03-terminarz-2-0.png) and merge decision by Andreas; next calendar step: mobile day view / keyboard week nav |
| QA-01 | Claude | DONE | — (no code) | — | — | main ef23854 / #26 ea8372e / #27 f387758 | Codex: adapt ui-preview.cjs order-tab assertions in #27 (after #30); Andreas: close superseded #21 |
## Blockers / handoffs
None recorded. For each: task ID, agent, UTC date, exact error, attempts, evidence, remaining action, backup, released claim. Update with current blob SHA; re-read on conflict. agent-status.json is authoritative for live claims; reconcile BACKLOG after updates. No secrets or customer data. Aztec frozen; full build unconfirmed.

UI-01: PR #26 diff verified, no pull_request workflow runs returned; build/visual tests pending. Next: Codex QA-01; UI-02 remains Codex-owned.

UI-03 (2026-12-13, Claude): PR #28. vite build OK, tests/*.mjs 244/244, audit-ui-connections OK. Not run here: 3 .cjs suites (cloud-sync, database-migration, remote-approval-sync) fail only because the Electron binary is not installed in the Claude environment; test:ui/test:layout need Electron. Claim released (REVIEW).

2026-12-13 13:59 UTC — PR #27 verified open/draft, HEAD f387758142076ad2a085177fe2bdca4fc1b99b34, branch ui/repair-scope-single-action. CI Vehicle photos quality checks succeeded (run 48989175289); not evidence of order-center layout/build. PR #26 and #28 unchanged, no pull_request runs. No active claims; UI-02 and QA-01 remain Codex-owned, no explicit handoff. Next: Codex compare #27 with #21, verify repair scope and run layout/build; ChatGPT can review without editing. No application changes this session.

2026-12-13 ~22:30 UTC (Claude): Claude env can now run full Electron suite (Electron binary + `npx electron-rebuild -f -w better-sqlite3` + apt xvfb; ELECTRON_DISABLE_SANDBOX=1). Results: main ef23854 npm test 262/262 cjs + 242/242 mjs, test:layout OK, test:ui FAIL at `.pendingbox` (pre-existing → QA-02). PR #28 67ba9ed: npm test 262+244, test:layout OK, ui-preview intake steps pass after test adaptation, then same pre-existing failure. PR #29 CI first run: Testy i kompilacja success, Audyt układu success, Scenariusze UI failure (same QA-02, continue-on-error). #28 has no CI runs until #29 is on main.

2026-12-13 ~23:55 UTC (Claude): QA-02 root cause = stale test, not app bug. ui-preview asserted UI removed on purpose: .pendingbox + .quickGrid + bundleModal checkboxes (9a02f02, 2026-12-02), 'Przypisz części' (c97934a 1.1.18), time-tab START. PR #30 fixes 5 assertions; full test:ui exit 0 locally. HANDOFF Codex (#27 owner): #27 removes RepairWorkspaceIntro/duplicate add, ui-preview.cjs ~l.627-629 asserts .repairWorkspaceIntro h2 and .repairWorkspaceQuickAdd -> must be updated in #27 (after #30) or test:ui fails.

2026-12-14 ~00:50 UTC (Claude): UI-04 claimed (Codex owner, unclaimed TODO, no PR/branch touched schedule files). PR #31 ca190b0: per-day load meter in Terminarz (booked minutes within opening hours vs bays x hours; green/gold/red 'Pełny dzień'; respects bay filter; cancelled excluded). New dayLoad() + test. npm test 262+243 OK, vite build OK, test:layout OK (first 10px version rejected by audit -> 11px), test:ui exit 0 when run with PR #30 script (main script still fails on QA-02 before schedule step). No CI on #31 until #29 is merged. Claim released (REVIEW).

2026-12-14 ~04:45 UTC (Claude) QA-01: full local verification of open PRs not covered before (Electron + Xvfb, ELECTRON_DISABLE_SANDBOX=1).
- PR #26 ea8372e (UI-01, shell.css): npm test 262+242 OK, vite build OK, test:layout OK (44 views/13 dialogs), test:ui with own script fails only at pre-existing .pendingbox (QA-02); test:ui with PR #30 script = exit 0. No blocker found; screenshot artifacts/layout/00-pulpit.png looks consistent. Ready for UX review/merge decision.
- PR #27 f387758 (UI-02, Codex): merges cleanly into main; npm test 262+242 OK, vite build OK, test:layout OK. test:ui with PR #30 script FAILS at ui-preview.cjs l.305: `.orderTabPrimary` missing - #27 commit 5779485 intentionally replaces grouped order tabs (START/NAPRAWA/CZĘŚCI/DOKUMENTACJA/WYCENA I WYDANIE) with one flat tablist of 15 tabs, and drops the empty-state 'Dodaj pierwszą naprawę' action (header '+ Dodaj naprawę' stays). HANDOFF Codex: after #30 merges, update ui-preview.cjs l.305-325 (tab group clicks) and l.~627-629 (.repairWorkspaceIntro/.repairWorkspaceQuickAdd) in #27; UX decision for Andreas/ChatGPT: 15 flat tabs vs 5 groups on PC (both pass layout audit).
- PR #21 b9b6ded (fix/ios-zoom-vin-copy-20261202): superseded - all src/electron changes already on main (3269fd6, ef23854); only diff = older pwa-pages.yml (conflicts with main, would revert production-isolation concurrency) and test file name. Recommend Andreas closes #21 without merge.
No application code changed in this session.

PR #27 f4724d0b89306bf0381bfa2a867ea93e4357dbc4; adapted UI smoke test to flat 15 tabs, End=release, single repair action; incorporated QA-02 test fixes (base script identical to main); Electron tests not run here, pending CI/local verification.
