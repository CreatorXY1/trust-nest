# Job 2.14 — Delivery Task & Assignment Lifecycle

## Current Result

**Status: PASS — Job 2.14 exit criteria verified.** The frozen roadmap was not changed, and all five runtime gates remain `CLOSED`.

## Implemented in this phase

- Refactored `pickup_request` to run through `ApplicationTransitionBoundary`, with `OrderStateService` acquiring the Order lock and owning the `SHIPPED` transition/tracking write. Task creation and its audit commit in the same transaction. The task is derived only from immutable `order_items.business_id` values, fails closed on unresolved or multi-business orders, and uses the sole `createTaskForObligation()` application operation with `(order_id, obligation_key)` uniqueness. Repeated requests for an already-shipped order return the verified existing task and do not create another.
- Kept `shipping_label` separate from task creation and routed its Order mutation through `ApplicationTransitionBoundary` and `OrderStateService`.
- Added seller-scoped task list/detail reads and assignment-offer reads. Offer views and task views write delivery operational audit.
- Added owner-authorized internal assignment proposal, activation, revocation, cancellation, and reassignment. Reassignment locks the same task and predecessor, records the predecessor as `REASSIGNED`, and links one proposed successor. The task identity remains unchanged. Manager authority is not inferred; current mutation routes allow the business `OWNER` only.
- Added authenticated actor accept/decline and `StartDeliveryTask`. Actor identity comes from the authenticated session. Start reserves idempotency before domain locks, revalidates execution authority/version, locks Task then Assignment, updates the same task, and writes `TASK_STARTED` audit.
- Added the bounded failed-outcome path required by the Job 2.14 exit criteria. It records an immutable `FAILED` attempt and transitions the same task to `FAILED` atomically under Task then Assignment locks. Attempt number allocation occurs while holding the Task lock. Retry, other outcomes, completion, evidence, and task disposition remain later-job scope.
- Added strict request-field validation and positive version checks on the new mutation routes. No public task-creation endpoint was added.

## Verification evidence

- `npm run verify:job212:postgres` — **PASS** on the local disposable `trustnest_test` database.
- `npm run verify:job213:postgres` — **PASS** on the same local disposable database.
- `node scripts/verify-job214-http.cjs` — **PASS**. It starts the actual API server against `TEST_DATABASE_URL`, sends authenticated HTTP requests through the registered routes and middleware, and verifies resulting PostgreSQL state.
- Job 2.14 coverage passed for all four eligible pickup source states; sequential and concurrent duplicate pickup converging on one task; unresolved and multi-seller identity rejection; seller isolation; owner-only management; no public task-creation route; actor offer access; capability revocation; accept, decline, assignment revoke and cancel; successor linkage; reassignment retaining the same task with one successor and safe replay; concurrent StartDeliveryTask serialization and idempotent replay; stale-version rejection; failed attempt persistence and audit; shipping-label separation; and all runtime gates remaining closed.
- PostgreSQL assertions confirmed the task, assignment, attempt, and lifecycle audit records for the primary successful-to-failed execution path.
- `node --check` — **PASS** for the 12 changed Job 2.14 CommonJS modules and the new verifier. `git diff --check` reported no whitespace errors; Git emitted existing LF/CRLF conversion warnings for dirty repository files.
- The verifier leaves fixtures in the disposable database because delivery audit and attempt records are append-only. No hosted database was accessed, and the test database was not reset during this verification run.

## Scope limits

- External-provider assignment/authentication remains unavailable while its runtime gate is closed.
- Capability management remains gated. Assignment eligibility requires an already-active capability and does not bypass that gate.
- Multi-seller orders remain delivery-blocked. No runtime gate was opened.
- No Job 2.15 retry/evidence implementation or Job 2.16 completion/management implementation was added.

## Next roadmap step

Job 2.14 is complete. The next roadmap job is **Job 2.15 — Delivery Execution, Retry & Evidence**. This verification did not implement retry, evidence, successful completion, provider authentication, or open any runtime gate; those remain within their later frozen Job boundaries.
