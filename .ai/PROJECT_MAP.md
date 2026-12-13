# Known paths (from prior reports; verify when needed)
- src/main.jsx: order center and repair scope.
- src/workshop-ergonomics.css: workshop UI.
- src/design-system/shell.css: navigation/dashboard styles.
- src/quick-intake-screen.jsx (QuickIntake screen, lazy-loaded from main.jsx page 'intake'), src/quick-intake-model.js (pure intake logic, tested in tests/quick-intake-model.test.mjs), src/quick-intake.css. VehicleIntakePanel is still defined in src/main.jsx (shared with UI-02 scope).
- Tests: npm test = .cjs (need Electron binary) + .mjs + scripts/audit-ui-connections.cjs; npx vite build works without Electron.
Expand only when a task requires new paths; record verified component names.
