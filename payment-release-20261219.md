# Supabase payment release completed

Final status check on 19 December 2026 at 05:20 UTC confirmed both functions active and all seven triggers enabled.

The central source files are under `client-platform/template/supabase/`.

- `migrations/20261219042025_atomic_party_payment_postings.sql`
- `functions/create-customer-receipt/index.ts`
- `functions/create-supplier-payment/index.ts`

The scoped backup and rollback notes are in `client-platform/private/shared-releases/swxbydfypyojcerentsz/20261219-atomic-party-payments/`.

Project swxbydfypyojcerentsz verified 2026-12-19 05:18:12.622556+00. This supersedes the earlier paused release report. The user applied SQL manually. No migration replay or migration history changes by the assistant.

Verified the stored bodies of all six payment functions against 20261219042025_atomic_party_payment_postings.sql, seven enabled triggers including four deferred checks, RLS on private.party_payment_requests and restricted RPC access. Counts before and after were 238 and 238 receipts, 82 and 82 payments, 242 and 242 receipt ledger entries, 85 and 85 supplier payment entries. Counts do not establish row-level equivalence.

Both deployed Edge bundles match the canonical sources including _shared/project-secret-key.ts. Both returned HTTP 200 to OPTIONS. JWT verification remains enabled.
- create-customer-receipt version 205 ACTIVE
- create-supplier-payment version 135 ACTIVE

No live financial test writes or historical data repairs performed. The local database tests and mocked handler tests passed. No settings or secrets changed. See before.json and rollback.md for previous definitions and reversal procedure. Updated Sales and GRM Cash Ledger clients require separate web releases and Android rebuilds for frontend changes. Multi-product sales editing is outside this release.
