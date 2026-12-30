# GPT-104-2b — isolated operation ledger and atomic apply

Base: draft #117 39fa9b0d04a2ee408eb201f5c549aa7bb8bfccdb.
Addresses Claude review 8174048555 (P1 and remaining P2).
The ledger is **not wired to any HTTP route or desktop database**. It is tested only with synthetic SQLite.

## Invariants and API

- `preview(ctx, {plan, display}, expiresAt)` accepts the server-normalized plan/display, computes SHA-256 from compact canonical JSON, stores that exact JSON and returns a fresh operation ID + digest. It does not write business rows. Domain validation and normalization occur before this boundary; this function is not a full OpenAPI validator. The test reproduces the #114 example hash exactly.
- `commit(ctx, id, hash, proof, {keys, channels, apply})` retrieves and verifies the stored bytes; the client cannot supply a replacement plan or prebuilt receipt. In one BEGIN IMMEDIATE transaction: check operation binding and expiry, verify signed proof, record unique proof ID, call trusted synchronous `apply({plan, display, operation_id, plan_sha256})`, persist receipt and terminal COMMITTED state. Same ID/hash/binding returns the original receipt with replayed=true, without invoking apply or reconsuming a proof. Expired operations remain terminal.
- `apply` must be trusted, synchronous business code using the SAME SQLite connection, no nested transaction ownership, async jobs, network calls or external irreversible effects. Async functions are rejected before invocation; Promise/thenable or invalid/empty results fail and DB effects roll back. A callback is not a sandbox: code that deliberately commits, schedules work, or writes externally cannot be made atomic by this module. Actual domain adapter must prove these restrictions and produce a schema-valid receipt read from written records.
- Expired and committed terminal rows retain ID, binding, digest and state/receipt, but discard stored plan/display (`plan_json=NULL`); this is logical minimization, NOT physical secure erase. Future retention/cleanup, WAL, backup and recent duplicate detection need explicit policy. No data removed from production. Old 2a experimental layout fails closed, no migration (never invent a plan).
- Error categories here are internal. Future 2c maps them to contract codes and requires authenticated scopes, same provider/generation, recovery gate, policy revision, domain version/identity/slot conflict checks, explicit voice policy and redacted audit. Unknown operation or restored ledger MUST remain unresolved; do not generate a new operation automatically. Never activate write route before native testing and review.

## Evidence

Node 24.24: `node --test tests/bridge-operation-ledger.test.cjs tests/bridge-owner-proof.test.cjs` — 73/73 PASS. Existing proof vectors 51 tests, 22 ledger tests including restart before commit, restart/replay, wrong hash/tenant, stored plan tampering, malformed canonical inputs, Promise/thenable/async defense, business-write rollback and retry; injections after proof insert, receipt update and just before COMMIT, original rollback error preservation, fail-closed old test schema. Actual Electron/better-sqlite3, real domain transaction, restore, HTTP and production NOT_RUN. No changes to application database schema.

## Zmiany po recenzji RV-GPT-104-2B i dla 2c

- Transakcja zakończona wewnątrz `apply` (także przez samo SQLite) daje `APPLY_ENDED_TRANSACTION`, nigdy `COMMITTED`. Wykrywa to SAVEPOINT założony przed `apply`.
- Każdy nowy podgląd wygasza porzucone podglądy i usuwa z nich plan z danymi klienta.
- Nowe kolumny rejestru: `policy_revision`, `intent_sha256` i `committed_at`. Starszy układ próbny nadal jest odrzucany bez migracji.
- `status` zwraca plan i opis ważnego podglądu, a `recent` znajduje świeżo zapisane powtórzenie. Domenę opisuje [intake.md](intake.md).
