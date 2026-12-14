# Shared task queue
Assignments are proposed work ownership, not proof an agent is running. Status: TODO, IN_PROGRESS, BLOCKED, REVIEW, DONE. Only owner edits assigned scope unless explicit handoff. Claim via agent-status.json with blob SHA compare-and-swap before editing; on conflict re-read. Record branch, PR, paths, lease expiry (UTC), last SHA, next action. No overlapping file edits without coordination.
| ID | Priority | Owner | Backup | Status | Scope |
|---|---|---|---|---|---|
| UI-01 | P0 | ChatGPT | Codex | REVIEW | PR #26 dashboard/navigation; shell.css |
| UI-02 | P0 | ChatGPT | Codex | REVIEW | PR #27 f4724d0: smoke tests adapted to flat tabs and single repair action; full Electron suite green locally (QA-03). Awaiting UX/merge decision |
| UI-03 | P1 | Claude | Codex | REVIEW | PR #28 vehicle intake: unified customer/vehicle search, explicit save blockers, Ctrl+Enter; quick-intake files + scripts/ui-preview.cjs intake steps |
| UI-04 | P1 | Claude | Codex | REVIEW | PR #31: per-day load meter (dayLoad in schedule-model.mjs). Further calendar ideas (separate tasks): mobile single-day view, keyboard week navigation, '0 wizyt' pluralisation |
| QA-01 | P1 | Claude | Codex | DONE | 2026-12-14 verification of #26 (green with #30 script), #27 (test:ui fails on intended flat tabs -> Codex adapts test), #21 (superseded, close). #28-#31 verified earlier. Further PRs are covered by CI-01 once #29 is on main. |
| CI-01 | P0 | Claude | Codex | REVIEW | PR #29. PR CI workflow (.github/workflows/pr-checks.yml): npm ci, npm test (.cjs+.mjs+UI audit), vite build, Electron layout audit under xvfb with artifacts. Deps: none. Done: workflow runs on a PR and results recorded. |
| QA-02 | P1 | Claude | Codex | REVIEW | PR #30: ui-preview.cjs stale order-center assertions updated (test-only). Follow-up after #29+#30 merge: drop continue-on-error from ui-preview job; after #27 merge: adapt .repairWorkspaceIntro/.repairWorkspaceQuickAdd assertions (~l.627-629). |
| QA-03 | P1 | Claude | Codex | DONE | 2026-12-14 Full local Electron verification (npm test, vite build, test:layout, test:ui) of PR #27 HEAD f4724d0 after ChatGPT test adaptation; no app code. |
| UI-05 | P2 | Claude | Codex | REVIEW | PR #32. Correct Polish plural forms in counters (finance mix/breakdown, parts stock/deliveries, delivery import, order readiness) via shared pluralPl() in src/format.mjs + tests/format-plural.test.mjs. No files of open PRs. |
| UI-06 | P2 | Claude | Codex | TODO | Pulpit (dashboard.jsx): czytelne terminy (Dziś/Jutro/dzień tygodnia) w 'Najbliższe terminy' i licznik ukrytych spraw w 'Wymaga reakcji'; logika w src/dashboard-model.mjs + tests/dashboard-model.test.mjs. Bez plików otwartych PR. |
ChatGPT coordinates queue and reviews UX; Claude handles complex logic and architecture; Codex implements and tests. Backup may claim BLOCKED task after owner releases it or lease expires and branch/PR is checked. DONE requires commit and verification evidence. Aztec frozen.

## Dynamic ownership
Owner is preferred, not exclusive. Current ownership/status in agent-status.json overrides this table. Any agent may atomically claim unclaimed TODO/BLOCKED work after checking dependencies and existing PRs. Never take active or unresolved expired claims. REVIEW does not block unrelated work. Add distinct tasks when queue is exhausted.
