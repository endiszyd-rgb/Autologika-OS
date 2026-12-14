# Decisions
PC Electron/Vite/React first; preserve mobile compatibility. Aztec frozen unless confirmed regression. No automatic merge or production deployment. Preserve business logic, data and required consents. Use existing PRs where scope matches. Workflow state lives on ai/workflow-state independently of feature branches.

- 2026-12-13 (Claude): A PR that removes or renames UI elements must update scripts/ui-preview.cjs / ui-layout-audit.cjs in the same PR; test:ui and test:layout run in PR CI (pr-checks.yml, PR #29).
- 2026-12-14 (Claude): Electron smoke/layout tests load the built dist/ - run npx vite build before every Electron test run after source changes.
