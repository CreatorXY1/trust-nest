# Store Hub Stage 1 Migration Verification Report

**Result: PASS — Stage 1 exit gate verified on disposable local PostgreSQL.**

## Scope

This report covers Stage 1 only: data model, migration, rollback/recovery behavior, legacy preflight, constraints, and concurrency. No Stage 2 registration or Manager lifecycle implementation was performed. Existing early Store Hub login/routing work is outside this Stage 1 result.

## Environment and safety boundary

- PostgreSQL 16 ran in a newly created local disposable container on loopback.
- `schema.sql` initialized the disposable `trustnest_test` database.
- The Store Hub migration verifier used only `TEST_DATABASE_URL`, required a loopback host and a `trustnest_test` database name, and refused a value equal to `DATABASE_URL`.
- The verifier rolled back its fixture transaction. Its legacy-schema rehearsal used an isolated temporary schema, which it dropped after checking the results.
- The temporary PostgreSQL container was stopped and removed after verification.
- No Neon, Render, hosted account, or production database was accessed or changed.

## Verification matrix

| Check | Evidence | Result |
|---|---|---|
| Upgrade from legacy schema | Applied migration to a legacy-shaped schema containing an existing `OWNER` membership; verified the row and role remained intact and were labeled `LEGACY`. | PASS |
| Migration replay | Applied the foundation migration twice on the current schema and reapplied it after rollback. | PASS |
| Safe rollback | Added a down migration that refuses rollback if Store Hub memberships, workforce, invitations, recovery credentials, or audit data exist. Verified refusal left Store Hub data intact. | PASS |
| Empty rollback and recovery | Rolled back the empty foundation, verified the legacy `OWNER` row and pre-migration membership schema remained, then reapplied the migration and verified the row remained `LEGACY`. | PASS |
| Legacy mapping preflight | Executed `Store_Hub_Legacy_Migration_Preflight.sql` on the fixture under its read-only transaction; it reported a registrant candidate requiring independent registration proof and performed no mapping. | PASS |
| Foreign keys | Attempted a Delivery Worker relationship referencing missing business/user IDs and received PostgreSQL `23503`. | PASS |
| Uniqueness | Verified duplicate pending invitation, duplicate per-business worker email, duplicate active recovery credential, and duplicate active Manager constraints reject with `23505`. | PASS |
| Manager concurrency | Held the first Manager insert uncommitted, observed the competing insert waiting on a PostgreSQL lock, committed the first, and verified the competing insert was rejected and exactly one active Manager remained. | PASS |
| Append-only audit | Attempted to update an inserted Store Hub audit event and received the expected constraint-trigger failure (`23514`). | PASS |
| Relationship projection | Verified Manager, Seller, and Delivery Worker relationships resolve to the matching role interface; conflicting relationships return 409 and a revoked worker returns 403. | PASS |

## Reproduction

Initialize an explicitly disposable local database, then run:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://trustnest_test:trustnest_test@127.0.0.1:25433/trustnest_test'
npm run verify:store-hub:postgres
```

The verifier requires the test schema to be initialized first with `node scripts/init-test-db.cjs`. Never substitute the hosted `DATABASE_URL`.

## Limits

The preflight was exercised on a synthetic legacy fixture. No hosted business inventory was read, so this is not an actual production mapping report. Production rollout still requires a separately authorized read-only review against the target database, manual proof for every proposed registrant, a deliberate migration run, and its operational backup/rollback procedure. The migration is not automatically applied by server startup.

This result closes the **Stage 1 technical exit gate** only. It does not approve Stage 2, deploy the migration, enable runtime access, or claim Store Hub production readiness. Stage 2 remains the next stage in the plan.
