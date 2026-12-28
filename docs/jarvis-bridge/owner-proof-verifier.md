# GPT-104 — owner proof verifier (isolated first increment)

Base: accepted AutoLogika contract #114, 06d6182a2387b889d04743fbf9657d69ec7ca5c8.
Interoperability fixture: JARVIS-OS #18, 11d202a458ada0d767a07f7bd5e57f843a5106db,
`docs/contracts/owner-proof-vectors.json` (public synthetic seed, NEVER use it for an actual pairing).
This is a pure CommonJS module, NOT connected to an HTTP endpoint, database, model tool or production route.

## Integration boundary
- Build `expected` from authenticated principal and persisted preview (all six contract bindings, plus owner_id from the authorized pairing). Supply trusted session_id/turn_id when independently known; otherwise they are signed assertions from the trusted JARVIS backend, not independent human identity proof. Never take expected bindings or keys from the request.
- The server's pinned key record binds kid to owner, workshop, provider and principal. Only accept raw public Ed25519 key from authorized pairing; no key ingestion from the proof; do not generate or store private signing keys here.
- Supply current trusted time and stored preview expiry in epoch seconds, operationType = intake; voice is explicitly enabled only in the server's intake policy. The default is panel only. Even voice confirmation requires a verified owner session and explicit approval event on JARVIS. No device, financial, or other action uses this verifier.
- Restricted claims schema in OpenAPI describes *decoded* claims, not a valid signature. Strict UTF-8, canonical base64url and sorted compact JSON ensure duplicate fields, alternate encodings and noncanonical number syntax are rejected, even when signed.
- Error reasons are internal categories for isolated tests; external API must map to contract errors, omit raw claims/token, not disclose pairing details, and rate-limit. Authentication and scopes remain server responsibility. No proof in model arguments, UI logs or audit payload.

## Required next increment (not implemented)
Inside the same SQLite transaction, recheck scope, recovery gate, generation, persisted preview, policy revision, domain conflicts and expiry; verify the new proof, insert unique proof_id, write customer/vehicle/order/appointment, sync queue, redacted audit and receipt or roll back all. For COMMITTED same binding/hash return original receipt without reconsuming proof; never regard a repeated call to this pure verifier as consumption. A restored/uncertain ledger must fail closed. Keep server READ_ONLY until native and synthetic integration tests prove all of the above.

## Verification
`node --test tests/bridge-owner-proof.test.cjs` — 16 pinned upstream vectors and local adversarial cases.
Run this test without dependencies or real data; full Electron, HTTP, native transaction, replay ledger, end-to-end voice, production and restore remain NOT_RUN.
