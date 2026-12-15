# Known paths (from prior reports; verify when needed)
- src/main.jsx: order center and repair scope.
- src/workshop-ergonomics.css: workshop UI.
- src/design-system/shell.css: navigation/dashboard styles.
- src/quick-intake-screen.jsx (QuickIntake screen, lazy-loaded from main.jsx page 'intake'), src/quick-intake-model.js (pure intake logic, tested in tests/quick-intake-model.test.mjs), src/quick-intake.css. VehicleIntakePanel is still defined in src/main.jsx (shared with UI-02 scope).
- src/format.mjs: shared number/money formatting + pluralPl/countPl (Polish plural after numerals; UI-05, PR #32).
- Tests: npm test = .cjs (need Electron binary) + .mjs + scripts/audit-ui-connections.cjs; npx vite build works without Electron.
- CI: .github/workflows/pr-checks.yml (PR #29, not yet on main). Electron smoke tests: scripts/run-electron-smoke.cjs <script>; test:layout = ui-layout-audit.cjs (artifacts/layout), test:ui = ui-preview.cjs (artifacts/ui); need `npm run rebuild` and a display (xvfb-run).
Expand only when a task requires new paths; record verified component names.

- Pulpit (start screen) = src/hala/HalaPage.jsx + hala-model.mjs. LEGACY/UNUSED (do not edit): src/dashboard.jsx (old WorkshopDashboard), src/order-workspace.jsx/.css. tests/src-reachability.test.mjs (QA-04, PR #33) lists them in KNOWN_UNREACHABLE.

- Workflow (Kanban) = Kanban in src/operations-screens.jsx (page 'kanban'); stage-move helpers src/workflow-model.mjs (UI-08, PR #35). Stages = statuses without WYDANE (release only via QC/wydanie, enforced in electron/order-lifecycle.cjs).

- Autologika Care = src/care.jsx (page 'Autologika Care', lazy from main.jsx) + src/care-model.mjs (UI-09, PR #36: vehicle search, draft validation, presets, relative due); backend electron/service-reminders.cjs (urgency, days_remaining).

- Cennik Autologiki (page 'pricing') = CatalogPricingV2 in src/work-catalog-ui.jsx; filter/search helpers src/catalog-price-book-model.mjs (UI-10, PR #37). src/quote-item-editor.jsx is imported by main.jsx but never rendered (dead code, do not edit).

- Technika > Diagnostyka / Baza wiedzy / Asystent wiedzy / VIN-AZTEC = src/diagnostic-screens.jsx (lazy from main.jsx); helpers src/diagnostic-screens-model.mjs (UI-12, PR #39). Styles in src/android-parity.css (.diagnosticsOrderPicker, .knowledgeToolbar, .askrow). VinScanner part = Aztec-related, frozen.
- SQLite CURRENT_TIMESTAMP columns are UTC text; parse with ...'T'+'Z' (see hala-model.mjs toDate) before display - BUG-01. Shared helper: src/db-time.mjs parseDbTime/formatDbDateTime/dbTimeIso (PR #40); used by QuoteHistory in src/repair-pricing.jsx; main.jsx timeline = BUG-02.
- Ustawienia > Organizacja warsztatu = DesktopSettings in src/settings-screen.jsx; draft/validation helpers src/workshop-layout-model.mjs (UI-13, PR #41); storage electron/workshop-settings.cjs (app_settings workshop_layout_v1). appointments.bay and Hala assignments (shared/hala-settings.cjs) reference bays by name text.
- Technika > Dokumentacja techniczna = src/technical-manual.jsx (lazy from main.jsx); helpers src/technical-manual-model.mjs (UI-14, PR #42: word search, latest-response guard, plurals). IPC technicalManual:* in electron/main.cjs l.~1193 (list LIKE is not diacritic-insensitive, LIMIT 500).
- Centrum zlecenia widgets = src/order-hub.jsx (OrderFinanceSummary, OrderPhotoDocs, OrderPreview 'Podgląd zlecenia', OrderSectionTiles) imported by main.jsx l.63; model src/order-hub-model.mjs (orderFinance: balance clamps at 0, overpaid separate). UI-15 PR #43: balanceSummary() = single Nadpłata/Do zapłaty rule, pluralForm/countLabel/PL_FORMS/documentationLabel. main.jsx order header still own 'rozliczone' logic = BUG-03.
- Obsługa > Należności (page 'debtors') = DebtorsScreen in src/debtors-screen.jsx, lazy via Debtors wrapper in main.jsx; helpers src/debtors-model.mjs (UI-16, PR #44: search, aging from closed_at UTC, filters, sums). Backend electron/debtors.cjs listDebtors (GOTOWE/WYDANE incl. archived, balance>0.01); PWA api.debtors.list in src/platform/pwa-api.js. Pattern for editing screens in main.jsx without conflicts: move to lazy file, keep wrapper.
- Paleta Ctrl+K (CommandPalette) = wrapper w src/main.jsx -> lazy src/command-palette.jsx + logika src/command-palette-model.mjs (UI-23, PR #51); prop pages z navSections; ui-preview używa .commandLauncher/.commandPalette input/.paletteKind/.paletteResults button.
- Centrum zlecenia › Wycena i wydanie › Płatność / wynik = SettlementPanel + PaymentPanel + FinalPriceEditor w src/main.jsx (~l.570-625); logika src/payment-panel-model.mjs (UI-24, PR #52: paymentState z nadpłatą, moneyExact, storedTimeText UTC). IPC payments:add/remove, salesRefs:add w electron/main.cjs ~l.1000-1060 (paymentEntry w electron/financial-entry.cjs). ui-preview używa tekstu 'Zapisz płatność' i .settlementSummary[data-paid]. Okna potwierdzeń: confirmAction() -> ConfirmationHost (src/confirmation-dialog.jsx, kolejka confirmation-queue.mjs).
- Pulpit (page dashboard/hala) = src/hala/HalaPage.jsx + model src/hala/hala-model.mjs + dane src/hala/use-hala.js (src/dashboard.jsx = stary, nieużywany pulpit). Spóźnienia stanowisk: bayDeadline/lateLabel (UI-25, PR #53).
- Części / magazyn (page 'inventory') = src/parts-workspace.jsx (zakładki); zakładka „Części do zleceń” = Inventory (+ MarkPartsOrdered, NewSupplier, EditJobPart, NewJobPart) w src/main.jsx (~l.417-433), logika src/parts-orders-model.mjs (UI-26, PR #54). Electron nie obsługuje window.prompt() – nie używać w rendererze. PWA: jobParts w src/platform/pwa-api.js (BUG-08).
