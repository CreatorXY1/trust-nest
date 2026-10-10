# Job 2.13 — Delivery Domain & Authorization Foundation

## Result

**Job 2.13 result: PASS.** The implementation meets the Job 2.13 boundary and exit criteria: capability authorization, Order State authority, the Application Transition Boundary and shared transaction context, idempotency reservation/finalization and fencing, audit, and transaction ownership are implemented and locally verified.

**Completion evidence: PASS.** The Job 2.13 verification suite passed on a fresh disposable PostgreSQL database initialized from the current `schema.sql`. After explicit authorization, the repository's disposable `trustnest_test` PostgreSQL volume was refreshed and both Job 2.12 and Job 2.13 PostgreSQL verifiers passed against it. No hosted database was accessed.

No Job 2.14 task-creation, assignment-lifecycle, or `StartDeliveryTask` behavior was implemented. All five runtime gates remain `CLOSED`.

## Implemented foundations

- Added the additive Job 2.13 migration `20260925_job213_delivery_domain.sql` and its checksum-verified runner. It adds a positive, versioned Order field, verifies the recorded Job 2.12 checksum and required actor-reference constraint, and rejects any state where the canonical five runtime gates are not exactly present and `CLOSED`.
- Added `TransactionContext` and `ApplicationTransitionBoundary`. Domain services receive a query-only context; transaction lifecycle statements are rejected. The boundary owns the client, `BEGIN`, `COMMIT`, rollback, and release.
- Expanded `OrderStateService` and its repository for versioned Order locks, pickup transition and obligation result, completion eligibility, approved status/tracking writes, and committed transition results. Existing legacy callers retain their full-row lock result. Existing Order update repositories now increment `orders.version` so version checks remain meaningful across the current writers.
- Added `DeliveryAuthorizationService` with separate `assignedActorTaskExecution` and `sellerManagementIntervention` predicates. Internal execution requires a live accepted assignment, active membership and business, and active capability. Provider execution checks the concrete provider relationship, subject, authorization, session, assignment, and gate. Management membership does not confer execution authority.
- Added owner-only capability grant, suspend, restore, and revoke commands with server-derived business scope, active target-membership checks, optimistic versions, terminal revocation, idempotency, and transaction-coupled operational audit. The seller routes return `503 CAPABILITY_MANAGEMENT_GATE_CLOSED` while the gate is closed.
- Added the delivery idempotency service and repository. The service hashes keys and fingerprints, commits reservations before domain work, returns safe finalized replays, rejects conflicting/in-progress requests, recovers only after lease and timeout using a transaction advisory lock, and fences old owners by reservation version and token hash. Successful and denied outcomes are audited with finalization.
- Wired the new services through the modular route composition root. No public task-creation route was added.

## Verification evidence

- `node --test backend/src/services/__tests__/DeliveryDomainFoundation.test.cjs` — **6/6 passed**.
- `node scripts/verify-job212-postgres.cjs` on a fresh disposable database — **PASS**.
- `node scripts/verify-job213-postgres.cjs` on the same fresh disposable database — **PASS**. It covered migration/reapply, versioned pickup and tracking, successful completion and closed-gate rejection, both authorization predicates, provider authorization with the authentication gate closed, capability lifecycle and audit through a test-only gate-policy adapter, idempotency replay/denial/in-progress/recovery/fencing, and transaction ownership. The persistent gate rows remained `CLOSED` throughout.
- Refreshed repository test database identity check — **PASS** (`trustnest_test`, local PostgreSQL service from `docker-compose.test.yml`; 71 public tables initialized from `schema.sql`).
- `node -r dotenv/config scripts/verify-job212-postgres.cjs` against refreshed `localhost:15432/trustnest_test` — **PASS**.
- `node -r dotenv/config scripts/verify-job213-postgres.cjs` against the same refreshed database — **PASS**. The migration prerequisite check succeeded and the persistent runtime gate rows remained `CLOSED` throughout.
- `npm run test:financial:postgres` — **18/18 passed**.
- `node --check` passed for changed backend modules and verification scripts; `git diff --check` found no whitespace errors in Job 2.13 files.

The PostgreSQL verifier uses append-only operational audit, so run it only against a disposable `trustnest_test` database. It does not delete its audit fixtures.

## Refreshed local test database

The prior `localhost:15432/trustnest_test` volume had stale schema state and failed the Job 2.12 `attempt assignment/actor composite reference` verifier. After the user authorized refreshing the disposable test database, only the repository-owned PostgreSQL container and its `trust-nest_trustnest_test_pgdata` volume were replaced; Redis and other volumes were left untouched. The service initialized from the current root `schema.sql`, and both Job 2.12 and Job 2.13 PostgreSQL verifiers passed against it. The Job 2.13 migration prerequisite check now passes on the refreshed schema. The hosted database was not accessed.

## Limits and next step

Hosted database state was not accessed. Runtime provider authentication and completion remain gated; this phase established and locally verified their authorization/Order State foundations without opening either gate. Task creation, assignment lifecycle, and execution start remain Job 2.14 scope.

**Job 2.13 is closed as PASS and unlocks Job 2.14 — Delivery Task & Assignment Lifecycle.** The five runtime gates remain `CLOSED`; no gate was opened as part of this refresh or verification.
