# Job 2.11 - Delivery Actor Implementation Plan

**Status:** Historical implementation plan for the prior seller-user architecture. For Delivery Worker identity, Seller Employee management, assignment response, decline contact, and post-decline assignment, it is superseded by `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md` and `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md`. The old Job 2.12 authorization does not authorize changes under the amended model. Runtime gates remain closed.
**Date:** 2026-09-23
**Scope:** Execution planning only. This document does not implement Job 2.11 and must not be used as evidence that any runtime gate is open.
**Authority documents:** For the amended Delivery Worker design, `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md` and `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md` control affected decisions. `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` controls the narrow Store Hub/legacy identity derivation. This plan, the earlier `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`, the I-01–I-32 ledger, and earlier correction records remain historical or apply only to unaffected constraints until package-wide completion verification is recorded.

## 1. Objective

Implement Job 2.11 only after the repository, database, authorization, transaction, concurrency, security, and regression evidence required by this plan exists. Preserve Governed Model A, existing buyer QR and escrow authorities, seller membership rules, and the reconciled model of three existing legacy/correction writers (A, B, C) plus one explicitly authorized Job 2.11 delivery-originated writer (D).

The only delivery-originated successful completion path is:

```text
POST /api/delivery/tasks/:id/complete
```

No public task-create endpoint, generic delivery mutation endpoint, delivery-owned global order-status endpoint, or alternate completion path may be added.

## 2. Repository Baseline

The reconciled repository evidence states that seller users, businesses, active memberships, Governed Model A administration, order/escrow repositories, buyer-bound QR handover, order tracking, notifications, seller web, and the admin Electron client exist. Delivery capabilities, profiles, provider authorization, tasks, assignments, attempts, delivery audit, Delivery Service, Order State Service, and delivery APIs are not currently implemented. Existing idempotency evidence is checkout/payment-specific; no generic delivery command-idempotency entity exists.

The repository evidence also establishes three existing production `DELIVERED` writers. That documented inventory is a baseline claim to be rerun in Phase 0, not permission to skip source inspection.

Repository facts that remain UNKNOWN until implementation verification include exact index expressions, token/session library configuration, private object-store configuration, concrete admin permission names, and the available disposable PostgreSQL environment. Unknown mechanics must be verified or recorded as blockers; they must not be invented.

## 3. Safety / Dirty Worktree Procedure

Immediately before implementation begins, capture a fresh baseline containing:

1. UTC/local timestamp and timezone;
2. branch and commit;
3. `git status --short` and full status, distinguishing tracked modifications from untracked paths;
4. target-file status for every file the implementation may modify; and
5. baseline location in the implementation report.

Repeat the target-file check immediately before each edit. Preserve every pre-existing change. Do not infer authorship from status alone, and do not use destructive Git operations (`reset`, `checkout`, `restore`, or `clean`) against existing work. This is a reusable procedure; no historical correction-session worktree state is an implementation baseline.

## 4. Canonical `DELIVERED` Writer Inventory

The inventory must search repository-wide for `orders.status`, `DELIVERED`, `updateOrderStatus`, and all status mutation paths. Inspect controllers, services, repositories, routes, scheduled jobs, scripts, workers, administrative paths, dispute paths, and indirect repository abstractions. Classify each result as a true production writer, reader, test, fixture, or documentation.

The reconciled baseline inventory is:

| Writer | Path | Authority and boundary |
|---|---|---|
| A | `PATCH /api/admin/orders/:id/status` -> `OrderService.updateAdminOrderStatus` | Governed Model A fulfillment/admin legacy correction; repository order mutation |
| B | Governed seller-wins dispute resolution -> `DisputeService.resolveDispute` | Governed dispute-resolution legacy correction; dispute transaction |
| C | `PATCH /api/admin/disputes/:id` -> `DisputeController.updateDisputeAdminStatus` -> `DisputeService.updateDisputeAdminStatus` -> `DisputeRepository.updateOrderStatus` | Governed Model A dispute/administrative legacy correction; dispute transaction |

The authorized Job 2.11 target-state writer is also explicit:

| Writer | Path | Authority and boundary |
|---|---|---|
| D | Application Transition Boundary -> Order State Service | Approved delivery-originated order-state transition; sole Job 2.11 writer of global `orders.status` and approved `order_tracking` |

Writers A, B, and C are baseline administrative/dispute corrections, never delivery-originated completion. Each must require the applicable governed authorization, bounded reason, actor attribution, audit, and absence of any Job 2.11 task in every task state. Each must reject rather than mutate when a task exists. None may create a task, assignment, attempt, evidence, delivery idempotency record, or direct delivery escrow effect.

The target production model contains exactly four writers: existing legacy/correction writers A, B, and C, plus future authorized delivery-originated Writer D. The current production model contains only the existing A/B/C paths. Delivery Service and delivery routes never write global `orders.status` directly; the Application Transition Boundary coordinates the transaction and Order State Service owns the approved order transition. No fifth writer is authorized.

The inventory gate remains:

```text
all production writers identified
        |
all writers classified
        |
task-existence behavior defined
        |
reason/audit behavior defined
        |
authority documentation reconciled
        |
inventory rerun
        |
no unrecognized production writers remain beyond explicitly authorized Writer D
```

If another production writer is found that is not Writer A, B, C, or the explicitly authorized Order State Service Writer D, stop implementation.

## 5. Implementation Invariants

- Delivery completion mutates an existing task only and requires an accepted execution assignment and `IN_PROGRESS` task.
- Successful completion creates one immutable `SUCCEEDED` attempt and bounded private evidence atomically with the order transition.
- `PROPOSED` is allocation only; `ASSIGNED` permits accept/decline only; `ACCEPTED` authorizes execution; `ACCEPTED` cannot complete successfully.
- `DELIVERY_ATTEMPTED` is a transactional Job 2.10 concept, not a separately persisted/queryable Job 2.11 task state unless the final specification changes.
- Delivery does not own QR, escrow, dispute state, global order status, or approved `order_tracking`.
- No delivery-specific global role is introduced.
- Seller/business identity and multi-seller classification are derived server-side. Apply the Store Hub direct product-business snapshot and exact-one legacy seller-account fallback in `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`; do not use membership history or client identity values, and keep unresolved historical orders blocked.
- Provider execution is closed until the complete provider session and authorization model is implemented and tested.
- Sensitive evidence is private, bounded, access-authorized, audited, and retained for 180 days after terminal disposition unless legal hold applies.
- `IMPLEMENTED` is not `VERIFIED`; `VERIFIED` is not `RUNTIME GATE OPEN`; an open gate is not `JOB 2.11 COMPLETE`.

## 6. Phase 0A - Pre-Implementation Authority / Repository Gate

Before implementation, execute the safety procedure in Section 3 and the complete inventory in Section 4. Confirm the three existing legacy/correction writers A, B, and C plus the explicitly authorized Job 2.11 Order State Service Writer D. Confirm that current source behavior, not documentation alone, determines what exists. Keep implementation closed until no unrecognized writer exists and all four writer contracts are specified for task existence where applicable, reason, attribution, audit, rollback, and delivery isolation.

### Phase 0A deliverables

- recorded worktree baseline;
- source search output and writer classification;
- current-vs-target behavior matrix;
- explicit unknowns and blockers;
- pre-implementation authority decision with no unrecognized production writers.

## 7. Phase 0B - Post-Legacy-Protection Writer Re-Scan

After Phases 1-4 implement the persistence, data-access, audit, and legacy protections, rerun the repository-wide writer inventory and all task-existence guards. Phase 0B is a verification checkpoint, not the initial authorization gate. It occurs before Phase 10 task creation and before delivery completion work proceeds. Any new or unclassified writer, missing guard, or non-transactional correction audit blocks progression.

### Phase 0B deliverables

- post-protection source search and writer classification;
- regression evidence for A, B, and C;
- confirmation that task creation and legacy correction share the order serialization rule;
- explicit checkpoint decision with no unrecognized production writers.

## 8. Phase 1 - Database Persistence

Implement only additive persistence required by the final specification: capabilities, profiles, providers, provider relationships, provider subjects, provider authorizations, provider sessions, delivery tasks, assignments, attempts, delivery command idempotency, evidence, evidence audit, operational audit, legal-hold/retention metadata, and the server-side `delivery_runtime_gates` registry defined in Section 32.

**This phase must also establish the approved order-item business binding:**
- confirm the existing `order_items.business_id -> businesses.id` root-schema and repository-migration definitions are correct and verify them against a disposable database; do not infer database parity from these files;
- add the Store Hub product-to-business provenance required by the controlled identity reconciliation; bind it server-side and prevent ungoverned product business reassignment;
- for Store Hub products, read the server-bound `business_id` from the locked product and validate business eligibility;
- for products explicitly marked `product_origin = 'LEGACY_SELLER'` with null `business_id`, derive seller from locked `products.seller_id`, query all businesses where `seller_account_id = seller_id`, and require exactly one candidate; `UNRESOLVED` products never enter this fallback;
- fail closed for missing Store Hub identity, zero/multiple legacy candidates, or ineligible business/seller;
- insert `seller_id + business_id` into `order_items`, taking Store Hub business identity from the locked product and using the legacy fallback only for eligible legacy products;
- never accept client-supplied business identity;
- keep business binding immutable;
- use restrictive FK semantics;
- leave historically unprovable orders unresolved (`UNRESOLVED / DELIVERY BLOCKED`);
- do not infer historical identity from current membership.

Task creation remains dependent on this Phase 1 prerequisite. No delivery task may be created until every order item has a valid immutable business binding. Missing Store Hub product identity, zero/multiple legacy candidates, or historical null bindings fail closed. Required transaction rollback, no-stock-decrement, immutability, mixed-business, and disposable-database parity checks are specified in `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`.

This phase establishes `delivery_tasks` and its task-state persistence before any legacy writer performs a Job 2.11 task-existence check. Schema creation is a prerequisite for that guard but is not database verification.

Database definitions must include and executable tests must verify foreign keys, subject XOR checks, composite-reference consistency, uniqueness, partial unique indexes, state constraints, immutable-finalized-attempt protections, bounded fields, idempotency uniqueness, and retention/legal-hold fields. Include positive attempt numbers, one task per supported obligation, one active primary assignment, one accepted execution-authorized assignment, one successor per predecessor, and all required status transition constraints.

Schema text or migration presence is not database verification. No runtime gate opens from inspection alone.

Migration execution contract is: acquire a deployment/migration advisory lock; order migrations by dependency and immutable monotonically increasing version with stored checksums; preflight server/database version, required extensions, ownership, permissions, migration-history/checksum consistency, and compatibility of existing data; apply additive DDL/data changes transactionally where PostgreSQL supports it; verify schema objects, constraints, indexes, registry seed rows (all gates closed), and seed-independent defaults before recording success. On any failure, record migration version/checksum, phase, sanitized error, and timestamp in deployment logs, stop the deployment, and leave every delivery command/gate inactive. Do not mark the migration applied when any step failed. Recovery preserves additive schema/history and uses a corrective forward migration; deactivation closes commands/gates while preserving immutable history. Never delete delivery history or claim an external object-store effect was rolled back. Any reversible configuration change is versioned and audited.

## 9. Phase 2 - Data Access

Add repository/data-access modules for capabilities, profiles, providers, provider subjects, provider authorizations, delivery tasks, assignments, attempts, idempotency, evidence, evidence audit, operational audit, and provider sessions. Keep query ownership explicit: Delivery Service owns delivery records and delivery idempotency; Order State Service owns order locking/version/eligibility/transition/tracking; evidence access is authorized and audited.

The delivery-task repository must expose task-existence and task-state lookup for the three legacy writers. It must participate in the existing administrative/dispute transaction context and must not hide an independent nested commit that breaks transaction atomicity.

All repositories must accept the shared transaction context where the application boundary owns the transaction. No repository may hide a nested commit that breaks cross-domain atomicity.

## 10. Phase 3 - Required Administrative / Dispute Audit Foundation

Repository inspection does not verify an adequate existing audit mechanism for Writers A, B, and C. `schema.sql` defines `audit_trail`, but the inspected writer paths do not insert administrative/dispute correction records into it. Writer A records `order_tracking` only; Writer B records a dispute resolution and tracking event but no dedicated administrative correction audit; Writer C stores `resolution_note`, dispute fields, and tracking but no dedicated correction audit. The automatic `dispute_status_logs` trigger records status changes with `changed_by = NULL` and does not preserve the required reason, so it is not sufficient attribution/audit for this boundary.

Use the existing `audit_trail` table for a dedicated correction-audit event; do not add a new table for this purpose. Each correction writes one row with `action = ORDER_DELIVERED_CORRECTION`, authenticated human actor in `user_id`, `order_id`, `ip_address`, `user_agent`, and schema-versioned bounded metadata containing `writer` (`A`, `B`, or `C`), `reason` (1–1,024 non-whitespace characters), `dispute_id` for B/C where applicable, and request/correlation ID. Writer C's `resolutionNote` remains separate from `reason`. The audit insert uses the exact transaction client used by the order/dispute mutation and rolls back with it. This choice uses existing columns for all required fields while preserving writer/dispute identity in a stable metadata contract. It does not implement delivery-domain audit or open any runtime gate.

Required implementation evidence for this phase is source/test evidence that the audit row is written for Writers A, B, and C, includes actor, writer, reason, references and request context, participates in the same transaction, and rolls back with the order/dispute correction. The stable metadata contract is version 1; unsupported fields are rejected and sensitive values are excluded.

## 11. Phase 4 - Legacy `DELIVERED` Boundary

Implement and test the three governed administrative/dispute protections only after Phases 1-3 provide `delivery_tasks` persistence, task data access, and the required correction audit. Writer A, B, and C remain valid only for taskless legacy/in-flight corrections. A Job 2.11 task in `NOT_STARTED`, `IN_PROGRESS`, `FAILED`, `COMPLETED`, `RETURNED`, or `CANCELLED` causes rejection.

Require mandatory bounded reason, authenticated Governed Model A attribution, dedicated administrative/dispute audit, and atomic existing transaction behavior. Writer C additionally requires non-blank `resolutionNote`, remains dispute-governed, and must not be reachable by buyers, sellers, or delivery actors. None may invoke delivery completion or mutate delivery records.

The task-existence lookup joins the existing administrative/dispute transaction through the repository transaction context; it does not create a second commit boundary. Do not open the delivery completion gate in this phase.

Order State Service owns the only actual Order lock operation. The Application Transition Boundary owns the cross-domain transaction lifecycle and asks Order State Service to acquire that lock through the shared client; it must not implement a competing lock. Legacy correction and task creation use this same Order serialization rule:

```text
Legacy DELIVERED correction
        -> acquire Order serialization lock
        -> check delivery task existence
        -> perform correction if taskless

Task creation
        -> acquire same Order serialization lock
        -> validate obligation
        -> check task uniqueness
        -> create task
```

Both operations reread the order after acquiring the lock, participate in their owning transaction using the same Order lock, and never perform a task-existence check outside that serialization boundary. Writer B/C may first lock their dispute row in the existing dispute transaction; they then request the canonical Order lock before task lookup or order mutation. Task creation never locks a dispute row, and no path may reacquire a dispute row after obtaining the Order lock.

Serialization outcomes are deterministic:

| Winner | Winner action | Waiting operation |
|---|---|---|
| Legacy correction acquires Order first | Under the lock it checks task absence, validates the still-current order and governed correction, writes correction plus audit, and commits. | Task creation rereads the committed order; it creates only if the approved obligation remains eligible and business identity can be derived. Otherwise it fails closed without a task. |
| Task creation acquires Order first | Under the lock it validates the approved obligation/business identity, checks `(order_id, obligation_key)` uniqueness, inserts the canonical task and audit, and commits. | A/B/C reread task existence under the same lock and reject every existing task state without mutating order/dispute status. |

If required lock acquisition fails, either operation rolls back and returns a safe conflict/retryable error. Neither operation proceeds from a pre-lock read.

Writer C uses `reason` as the canonical correction-audit reason and independently requires its dispute-domain `resolutionNote`. The same human rationale may populate both only when the caller supplies both accepted fields; the implementation must not silently derive one from the other. The audit record always contains the canonical correction `reason`.

## 12. Phase 5 - Capability / Identity Foundations

Implement internal delivery capability as a separate authorization record for seller users with live active business membership. Capability management is owner-only; Manager and Staff cannot mutate capabilities unless a later explicit policy amendment is approved. The four commands and initiating surfaces are specified in Section 26. Business scope is derived from the authenticated owner's active business context, never request `business_id`. Require target user, expected version, reason, attribution, and audit for every mutation.

Preserve these transitions:

```text
ACTIVE <-> SUSPENDED
ACTIVE/SUSPENDED -> REVOKED
REVOKED = terminal
```

Restoring `SUSPENDED` reactivates the same record but never restores an assignment. Re-enabling `REVOKED` creates a new capability record after live validation; the prior record and assignments remain terminal/history. A suspended capability with no assignment cannot receive new work; `ASSIGNED` cannot accept and may only decline or await governed reassignment; `ACCEPTED` loses execution permission and requires explicit reassignment/disposition; `IN_PROGRESS` remains traceable while commands from that actor fail closed and governed disposition/reassignment is required. Revocation has the same immediate execution effect. Do not create a delivery global role. Profile metadata never grants authorization. External provider identity uses concrete provider subject references and authorization records, not polymorphic authority.

## 13. Phase 6 - Order State Service Foundations

Establish the Order State Service before any phase that invokes it. It owns the actual Order row-lock operation and all approved global order state/tracking writes. Its concrete internal contract is:

```ts
lockOrder(orderId: string, tx: TransactionContext): Promise<LockedOrderSnapshot>
validateDeliveryCompletion(orderId: string, expectedVersion: number, tx: TransactionContext): Promise<CompletionEligibility>
transitionToDelivered(orderId: string, expectedVersion: number, tx: TransactionContext): Promise<CommittedTransitionResult>
applyPickupRequest(orderId: string, input: PickupRequestInput, expectedVersion: number, tx: TransactionContext): Promise<ApprovedDeliveryObligation | null>
writeTrackingEvent(orderId: string, event: ApprovedTrackingEvent, tx: TransactionContext): Promise<void>
returnCommittedTransition(result: CommittedTransitionResult): PublicOrderTransitionResult
```

`TransactionContext` is the single checked-out PostgreSQL client owned by the Application Transition Boundary and cannot begin/commit/release itself. `LockedOrderSnapshot` contains only the authoritative order ID, current status, version, payment method, and fields required by the logistics/delivery predicate. `CompletionEligibility` returns an eligible decision plus the locked version or a typed failure. `applyPickupRequest` may return an obligation only when the existing logistics command successfully changes an eligible source state to `SHIPPED`; it does not create the task. `CommittedTransitionResult` contains the committed order state/version and approved tracking result. The Order State Service owns order-state semantics, version checks, eligibility, approved transitions, committed result, and `order_tracking`; it never owns delivery-command idempotency or the cross-domain transaction lifecycle.

Completion is eligible only from `SHIPPED` or `OUT_FOR_DELIVERY`; cancelled, disputed, refunded, terminal, invalid-source, stale-version, not-found, and lock/transaction failures are distinct typed errors. The Order State Service acquires the actual order lock using the supplied transaction client. The boundary requests the lock and must not issue a competing order `FOR UPDATE` query of its own.

It remains the sole writer of approved `order_tracking`. Delivery Service must not duplicate the order milestone, write global order status directly, mutate QR, or mutate escrow. This phase provides the order-state contract and shared transaction participation required by task creation and completion; it does not open a runtime gate by itself.

## 14. Phase 7 - Application Transition Boundary

Establish the sole cross-domain transaction owner before task creation:

```text
Application Transition Boundary
                                |
                                +----> Delivery Service
                                |
                                +----> Order State Service
```

The boundary checks out one client, owns `BEGIN`, `COMMIT`, rollback, release, shared transaction context, and sibling-service orchestration for coordinated logistics transition/task creation, completion, audit, and related atomic state changes. It passes the same context to Order State Service and Delivery Service; neither service nor repository starts a nested committing transaction. The Order State Service owns actual Order row-lock acquisition and order semantics; the boundary owns no separate order-lock mechanism.

Delivery Service owns delivery commands, task/assignment/attempt/evidence mutations, and delivery-command idempotency. Order State Service owns the actual order lock, version, eligibility, transition/result/tracking. The boundary coordinates these sibling services and passes the one transaction context. Neither service calls the other; `Delivery Service -> Order State Service` and `Order State Service -> Delivery Service` are prohibited service dependencies. This boundary must exist before Phase 10 task creation.

## 15. Phase 8 - Delivery Idempotency / Recovery / Fencing

Delivery Service alone owns delivery-command idempotency. Scope is:

```text
authenticated subject + command type + idempotency key
```

The database uniqueness model is `(actor_subject_type, actor_user_id/provider_subject_id, command_type, idempotency_key_hash)` with subject XOR enforcement. Store only a hash of the raw key and fingerprint. Store bounded normalized replay command data separately from the fingerprint.

Use one authoritative two-transaction protocol for every delivery command:

```text
Transaction 1
        validate request identity and pre-reservation non-mutation gates
        reserve idempotency
        COMMIT reservation

Transaction 2
        revalidate reservation ownership/version
        follow the command-specific ordering for volatile authorization/state/version checks and domain locks
        perform domain mutation
        finalize idempotency
        COMMIT
```

Implement `PROCESSING`, `SUCCEEDED`, `FAILED_RETRYABLE`, and `FAILED_FINAL`; committed reservation visibility; owner token hash; lease; reservation version; replay data; stale `PROCESSING` detection; CAS owner transfer; fencing; safe replay; and old-owner finalization rejection. A matching finalized record replays its stored safe result before volatile state/version validation. A matching `PROCESSING` record returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`. A different fingerprint returns `409 IDEMPOTENCY_KEY_REUSED`.

Stale recovery requires an expired lease, recovery timeout, and no active owning transaction. CAS changes owner token/version before execution. Finalization is conditional on `status = PROCESSING`, matching reservation version, and matching owner-token hash. If ownership is lost, the mutation transaction rolls back. Never blindly delete or release a reservation. If safe replay data is absent, fail closed to `FAILED_FINAL` or the specified safe error without attempting mutation.

## 16. Phase 9 - Job 2.11 Delivery Audit / Attribution Foundation

Implement the new Job 2.11 delivery-domain audit and attribution foundation after the administrative/dispute prerequisite in Phase 3. This includes delivery operational audit storage, delivery actor attribution, correlation/request ID support, idempotency correlation, and task/assignment/order references. Audit records required for a delivery command's atomic correctness are written in that command's transaction and roll back with it.

Task creation requires task/business/order actor attribution and creation audit. Delivery commands require lifecycle, authorization-denial, idempotency, and outcome audit as specified. This foundation is distinct from the Phase 3 administrative/dispute correction audit and from later observability enhancements.

## 17. Phase 10 - Task Creation

Create tasks only through the existing approved logistics transition, after Phases 1-9 exist and after the Phase 1 order-item business binding is implemented as defined by `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`. Task creation remains fail-closed until that binding exists for every item in the order. Historically unprovable orders remain `UNRESOLVED / DELIVERY BLOCKED`. The exact source is `POST /api/admin/orders/:id/logistics` with `action = pickup_request`, protected by the existing logistics module guard and `logistics.update` permission. The trigger is only the successful transition from `PENDING`, `PAYMENT_HELD`, `CONFIRMED`, or `PROCESSING` to `SHIPPED`; `shipping_label`, generic admin status updates, seller confirmation, and repeated no-op status requests do not establish a new obligation. Refactor the existing route/service to delegate the cross-domain transaction to the Application Transition Boundary; preserve the existing authorization and request semantics. There is no public task-create endpoint. Within the boundary-owned transaction:

```text
Order
        -> obligation validation
        -> server-derived seller/business identity
        -> distinct seller-business count
        -> task uniqueness check
        -> task insert and creation audit
```

The Application Transition Boundary owns the transaction lifecycle and requests the Order State Service order-lock/transition operation. Order State Service owns the actual Order `FOR UPDATE` lock. The boundary then validates the supported obligation, derives identity using `business_id` for comparison with `obligation_key = standard_delivery`, verifies no existing task against `UNIQUE(order_id, obligation_key)`, and invokes Delivery Service through the shared transaction context. A concurrent duplicate is resolved by database uniqueness and server-derived-field comparison. Count distinct seller businesses from trusted order-item/business relationships; never trust client-supplied seller or business IDs. More than one distinct seller business fails closed at this boundary with `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` and creates no task.

## 18. Phase 11 - Assignment Lifecycle

Implement:

```text
PROPOSED -> ASSIGNED -> ACCEPTED
                                                                                                 |
DECLINED / REVOKED / REASSIGNED / CANCELLED / CLOSED
```

The complete allowed lifecycle must support `PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, and `CLOSED` with explicit transition validation. Enforce one active primary assignment, at most one accepted execution-authorized assignment, predecessor integrity, one successor per predecessor, task locking, assignment-row locking, and partial unique indexes. Reassignment closes or revokes the predecessor before inserting or accepting its successor in one transaction.

## 19. Phase 12 - Task Lifecycle

Implement:

```text
NOT_STARTED -> IN_PROGRESS -> COMPLETED
                                                                                         |-> FAILED
                                                                                         |-> RETURNED
                                                                                         |-> CANCELLED
```

Preserve the separation between allocation and execution authorization. `PROPOSED` cannot execute; `ASSIGNED` can only accept or decline; `ACCEPTED` authorizes execution but cannot directly complete; successful completion requires `IN_PROGRESS`. Terminal tasks close the active assignment in the same transaction. Global order effects remain Order State Service-owned.

`StartDeliveryTask` is an idempotent delivery mutation and therefore follows:

```text
Transaction 1
        -> subject-scoped idempotency reservation
        -> COMMIT

Transaction 2
        -> reservation ownership revalidation
        -> execution authorization/version revalidation
        -> Task lock
        -> Assignment lock
        -> NOT_STARTED -> IN_PROGRESS
        -> TASK_STARTED audit
        -> idempotency finalization
        -> COMMIT
```

Start acquires no Task or Assignment lock before the committed reservation. In Transaction 2, it revalidates reservation ownership and the execution authorization/expected versions before locking Task and then the current/active Assignment. It transitions `NOT_STARTED -> IN_PROGRESS`, writes the `TASK_STARTED` audit, and conditionally finalizes idempotency in the same transaction under the `status = PROCESSING`, matching-reservation-version, matching-owner-token-hash predicate. Lost reservation ownership rolls back the mutation transaction. Start remains execution-only under the Assigned Actor Task Execution Predicate and does not acquire an Order lock unless a concrete implementation adds an approved order-state effect. This is the same authoritative two-transaction protocol as every other idempotent delivery command; no second transaction model exists.

## 20. Phase 13 - Attempt Lifecycle

Implement immutable, append-only attempts with positive attempt numbers and outcomes exactly:

```text
SUCCEEDED
FAILED
RETURNED
CANCELLED
```

Each attempt is associated with its task and assignment, includes bounded reason/evidence references and correlation data, and cannot be edited after finalization. Retry is `FAILED -> IN_PROGRESS` on the same task, creates no task, assignment, or attempt, and writes `TASK_RETRIED`. The next positive attempt number is allocated atomically only when the subsequent attempt is recorded/finalized. Treat `DELIVERY_ATTEMPTED` as the established transactional intermediate between task mutation and finalized attempt persistence.

## 21. Phase 14 - Provider Authentication Foundations

Provider execution gate is closed until the full sequence exists: provider subject, provider authorization, TrustNest-issued short-lived provider session, exact provider-subject binding, expiry, replay prevention, revocation, per-command authorization revalidation, and provider-route security tests.

Sessions use a server-derived concrete provider subject, unique session identifier, maximum 15-minute absolute lifetime, hashed-at-rest random opaque credential, revocation state, and replay protection. Replacement/rotation atomically invalidates the predecessor; no refresh extends the absolute lifetime. Every command revalidates provider, relationship, subject, authorization, assignment, and task state. Persistence alone never opens provider execution.

```text
PROVIDER EXECUTION GATE = CLOSED
```

## 22. Phase 15 - Evidence / Private Storage / Retention Foundations

Implement the completion prerequisite in order: private evidence storage; bounded evidence manifest; evidence reference persistence; evidence access authorization; evidence-access audit; legal hold metadata; retention/disposition metadata; and fail-closed storage-unavailable behavior. The storage staging/finalization order is specified in Section 26. The retention worker/process may follow completion, but the data model, private storage, access controls, and atomic persistence mechanism must exist before completion.

Evidence must exclude credentials, QR payloads, GPS, unrestricted uploads, payment data, raw secrets, and uncontrolled sensitive storage. Before completion opens, private storage, the bounded manifest, evidence references, access authorization, evidence-access audit, legal-hold metadata, atomic persistence, and fail-closed storage-unavailable behavior must be implemented and verified. The retention worker/process, terminal disposition processing, retention execution, and disposition execution audit may follow successful completion and are governed by the separate Evidence Retention Gate. Retain evidence for 180 days after terminal disposition unless legal hold applies.

If evidence capture or manifest persistence fails during completion, task mutation, attempt mutation, order mutation, `order_tracking` mutation, and delivery-audit mutation roll back with the domain transaction. The committed idempotency reservation does not roll back with that later transaction; it remains persisted and is governed by the finalized `FAILED_RETRYABLE`/`FAILED_FINAL` state machine, replay data, lease, recovery, CAS owner transfer, and fencing rules. Never blindly delete the reservation or release ownership.

## 23. Phase 16 - Delivery Completion

Open no completion behavior until the Phase 1 database persistence, Phase 2 data access, Phase 3 administrative/dispute audit prerequisite, Phase 4 legacy boundary, Phase 5 capability/identity, Phase 6 Order State Service, Phase 7 Application Transition Boundary, Phase 8 idempotency/recovery/fencing, Phase 9 Job 2.11 delivery audit, Phase 10 task creation, Phase 11 assignment, Phase 12 task lifecycle, Phase 13 attempts, Phase 14 provider foundations where applicable, and Phase 15 private evidence capture foundations exist. The only successful delivery route is `POST /api/delivery/tasks/:id/complete`. It requires authenticated subject, live capability/provider authorization, accepted assignment owned by that subject, `IN_PROGRESS` task, valid order eligibility, bounded private evidence, expected versions, and idempotency. Completion is execution-only under the Assigned Actor Task Execution Predicate; Owner/Manager management authority and governed admin intervention do not become completion authority and cannot perform ordinary delivery completion.

For actor-scoped completion, Transaction 1 has already committed the idempotency reservation before the mutation transaction begins. In Transaction 2, revalidate reservation ownership and current actor/version, lock Task then Assignment, request the Order State Service Order lock, validate eligibility, verify finalized private evidence is readable, persist evidence references and immutable successful attempt, set task `COMPLETED`, write approved `DELIVERED` and `order_tracking` through Order State Service, write required delivery audit, conditionally finalize idempotency under the current owner token/version, and commit. If reservation ownership is lost, roll back every mutation. Socket or other notifications occur only after commit.

`/outcome` accepts only `FAILED`, `RETURNED`, or `CANCELLED`; it never accepts `SUCCEEDED`. No completion path may create a task, bypass start, touch QR, directly mutate escrow, or create duplicate order milestones.

## 24. Phase 17 - Audit / Observability Completion

Complete the observability layer after core commands exist: expanded correlation propagation, idempotency correlation, post-commit notifications, structured event coverage, operational diagnostics, latency/lock-result reporting, and safe event projections. The Phase 3 administrative/dispute audit and Phase 9 Job 2.11 delivery audit remain the sources of transactionally required records; this phase must not defer or replace them.

Delivery Service must never duplicate the approved order milestone. Order State Service remains the sole writer of approved `order_tracking`. Logs must not contain raw keys, tokens, QR payloads, payment data, full addresses, or unmasked sensitive PII.

## 25. Phase 18 - Admin Intervention

Use only explicitly governed Model A administrative intervention operations for reassignment, cancellation, return/disposition, or exceptional recovery. Revalidate task, assignment, capability/provider, order-state, QR, escrow, and audit boundaries. Admin intervention is not a generic delivery command tunnel, does not create tasks, and does not directly mutate global order state outside Order State Service.

| Intervention | Authorized actor and scope | Target state | Task/assignment effect | Order-state effect | Transaction owner | Audit/idempotency | Prohibited |
|---|---|---|---|---|---|---|---|
| reassignment / successor | authenticated admin with active Model A team/module/permission assignment for the target order, or active business owner / Manager only when exact existing seller policy grants the operation | predecessor `REASSIGNED`, one successor `PROPOSED` | lock Task then predecessor Assignment; validate target subject against same business; close predecessor and create one successor atomically | none | Application Transition Boundary | bounded reason, idempotency, both assignment audits | client-selected business/authority, parallel successor, bypassing predecessor lock |
| cancellation | same governed admin or verified seller-management scope | task/assignment `CANCELLED`/closed | validate allowed source; revoke/close active assignment first; preserve task/attempt history | no direct global mutation; any separately approved order effect must go through Order State Service | Application Transition Boundary | bounded reason, idempotency, task/assignment audit | deleting history, generic status write, touching escrow directly |
| return/disposition | authenticated admin with active Model A assignment and explicit intervention scope; seller actor only if existing seller policy explicitly grants disposition | task `RETURNED` or specified disposition state | finalize the correct immutable `RETURNED` attempt or disposition record; close assignment | no inferred order mutation; named Order State Service transition only | Application Transition Boundary | bounded reason/evidence, idempotency, disposition audit | treating return as successful delivery or changing QR/escrow |
| exceptional recovery | authenticated admin with active Model A assignment, team/module/permission scope, target-order scope, and explicit reason | only named recoverable state in the recovery matrix | reassign/disposition through normal locked commands; never rewrite history | only named Order State Service operation | Application Transition Boundary | reason, correlation, idempotency/fencing, intervention audit | generic state-mutation tunnel, bypassing recovery ownership, impersonating actor |

Each operation requires authenticated authority, server-derived target scope, expected versions, bounded reason, transaction-participating audit, and explicit state/conflict errors. Admin intervention is delivery/task administration. Writers A/B/C remain pre-existing administrative/dispute correction authorities for taskless legacy paths and are not reclassified or routed through this layer. Admin intervention uses the Seller Management / Governed Intervention Predicate with Governed Model A scope; it does not require the worker's assignment ownership and is never performed as the worker.

The three legacy `DELIVERED` writers remain separate correction authorities. They require taskless operation, reason, attribution, audit, and delivery isolation; they never create delivery attempts/evidence or invoke completion. Job 2.11 Admin Intervention means governed delivery/task administrative operations. Legacy Writers A/B/C mean pre-existing administrative/dispute correction authorities. The prohibition on direct global order-state mutation applies to the Job 2.11 delivery intervention layer; A/B/C remain the explicitly authorized exception for their existing taskless legacy correction paths. This phase does not alter their authority class.

## 26. Normative Capability, Assignment, and Access Contracts

### Capability-management commands

The capability-management surface has exactly four mutation operations. Grant, suspend, restore, and revoke are governed seller-management operations at the proposed routes below; no global delivery role or new authority model is introduced. Only an active `OWNER` membership may mutate capability. Manager/Staff mutations are denied unless a later explicit policy amendment is approved. The active business ID is derived from the authenticated seller context and revalidated in the transaction; no client `business_id` is accepted.

| Command | Exposure / initiating surface | Request | Preconditions / transition | Response | Errors |
|---|---|---|---|---|---|
| `GrantDeliveryCapability` | `POST /api/seller/delivery/capabilities` | `{targetUserId, expectedCapabilityVersion: 0, reason, idempotencyKey, correlationId}` | Active owner of server-derived business; target is a live seller user with active membership; no current capability -> `ACTIVE` new record | `{capabilityId, targetUserId, status, version: 1, auditId, correlationId, replayed}` | `403 CAPABILITY_MANAGEMENT_DENIED`, `404 TARGET_MEMBERSHIP_NOT_FOUND`, `409 ACTIVE_CAPABILITY_EXISTS`, `409 IDEMPOTENCY_KEY_REUSED`, `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`, `422 REASON_REQUIRED` |
| `SuspendDeliveryCapability` | `POST /api/seller/delivery/capabilities/:id/suspend` | `{expectedCapabilityVersion, reason, idempotencyKey, correlationId}` | `ACTIVE -> SUSPENDED` | canonical capability state/version and audit/correlation/replay fields | `403 CAPABILITY_MANAGEMENT_DENIED`, `404 CAPABILITY_NOT_FOUND`, `409 VERSION_CONFLICT`, `409 INVALID_CAPABILITY_STATE`, idempotency conflicts, `422 REASON_REQUIRED` |
| `RestoreDeliveryCapability` | `POST /api/seller/delivery/capabilities/:id/restore` | same mutation DTO | `SUSPENDED -> ACTIVE` on the same record after membership/business revalidation; assignment authority is not restored | canonical capability state/version and audit/correlation/replay fields | same errors as suspend |
| `RevokeDeliveryCapability` | `POST /api/seller/delivery/capabilities/:id/revoke` | same mutation DTO | `ACTIVE` or `SUSPENDED -> REVOKED`; terminal | canonical capability state/version and audit/correlation/replay fields | same errors as suspend |

All request strings are bounded by the DTO contract: reason 1–1,024 characters after trim; idempotency key 16–128 characters; correlation ID 1–128 characters. Actor/business identity never comes from request fields. Expected version is checked under lock. Every operation writes authenticated actor, target, business, prior/new state, reason, and correlation ID in the same transaction as the mutation. The transaction owner is the capability command boundary; repositories receive its transaction context and never open nested transactions. `REVOKED` is terminal; re-enabling requires a new capability after live validation.

Capability effects are authoritative: `SUSPENDED` with no assignment permits no new execution assignment; `SUSPENDED` with `ASSIGNED` cannot accept and may only decline or await governed reassignment; `SUSPENDED` with `ACCEPTED` loses execution authority and requires explicit reassignment/disposition; `SUSPENDED` with `IN_PROGRESS` remains traceable while commands from that actor fail closed and authorized disposition/reassignment is required. `REVOKED` immediately invalidates execution in all states. Restoring a suspended capability never restores an assignment; a new record after revocation never reopens old assignments/history.

### Assignment-management commands

Assignment management is separate from execution. Seller operations use the active business context; the actor must be its active `OWNER` or pass the existing seller policy's specific assignment-management check. If the current code has no exact Manager mapping, Manager access is denied until one is explicitly verified; no permission is invented. Admin operations use an active governed Model A assignment. Assignment management, management retry, return/disposition, and cancellation disposition are management operations under the Seller Management / Governed Intervention Predicate; they do not require the initiating principal to own an `ACCEPTED` execution assignment and they never grant execution authority. The API contract is:

| Command | Exposure / initiating surface | Actor and target | Request | Result / errors |
|---|---|---|---|---|
| `ProposeAssignment` | `POST /api/seller/delivery/tasks/:taskId/assignments` or governed admin intervention | authorized owner/existing-policy manager/admin; server derives task business; `targetSubjectId` is a requested assignee and is revalidated against that business/provider | `{targetSubjectId, expectedTaskVersion, reason, idempotencyKey, correlationId}` | creates `PROPOSED`; returns assignment/task IDs and versions; errors include `403 AUTHORIZATION_DENIED`, `404 TASK_NOT_FOUND`, `409 VERSION_CONFLICT`, `409 TASK_TERMINAL`, `409 IDEMPOTENCY_*`, `422 REASON_REQUIRED` |
| `ActivateAssignment` | `POST /api/seller/delivery/assignments/:assignmentId/activate` or governed admin intervention | same policy actor; target is path assignment | `{expectedTaskVersion, expectedAssignmentVersion, reason, idempotencyKey, correlationId}` | `PROPOSED -> ASSIGNED`; returns canonical assignment/task states and versions; errors include authorization/not-found/version/state/active-assignment/idempotency conflicts |
| `RevokeAssignment` | `POST /api/seller/delivery/assignments/:assignmentId/revoke` or governed admin intervention | same policy actor; target is path assignment | same versioned reason/idempotency DTO | closes execution authority with `REVOKED`; returns prior/new versions; errors include authorization/not-found/version/state/idempotency conflicts |
| `ReassignAssignment` | `POST /api/seller/delivery/tasks/:taskId/reassign` or governed admin intervention | same policy actor; target subject is revalidated for server-derived task business | `{predecessorAssignmentId, targetSubjectId, expectedTaskVersion, expectedAssignmentVersion, reason, idempotencyKey, correlationId}` | one transaction marks predecessor `REASSIGNED`, creates exactly one successor and returns both IDs/states/versions; errors include authorization, stale predecessor, invalid successor, `409 SUCCESSOR_EXISTS`, version/state/idempotency conflicts |
| `CancelDeliveryTask` | `POST /api/seller/delivery/tasks/:taskId/cancel` or governed admin intervention | same policy actor; server-scoped task | `{expectedTaskVersion, expectedAssignmentVersion?, reason, idempotencyKey, correlationId}` | closes/revokes assignment then sets permitted task state `CANCELLED`; no direct order effect; explicit version/state/assignment/idempotency errors |
| `CloseAssignment` | Internal-only `CloseAssignment` command from terminal task transition | Delivery Service/system actor, never a standalone seller/API mutation | task/assignment IDs, expected versions and terminal cause from owning transaction | closes the active assignment in the same transaction; fails closed on mismatch or non-terminal cause |
| `CreateSuccessorAssignment` | Internal-only subcommand of `ReassignAssignment`; no standalone route | same authorized manager/admin command context | predecessor, validated target subject, expected versions, reason and idempotency scope inherited from parent | exactly one successor linked to predecessor; unique successor constraint; conflict if predecessor already has successor |

Each public mutation requires an idempotency key (16–128 characters), 1–1,024-character reason where shown, correlation ID (1–128 characters), and expected task/assignment versions. Responses contain command result, canonical task/assignment state, committed versions, affected assignment IDs, correlation ID, and replay indicator. All operations lock Task before affected Assignment rows, write transaction-participating audit, and use the Application Transition Boundary as transaction owner. No manager permission is inferred from job title alone.

| Current | Action | Actor | Preconditions | Next | Task effect | Audit |
|---|---|---|---|---|---|---|
| none | propose | active business owner / existing-policy manager / governed admin | live target capability/provider in task business; task non-terminal | `PROPOSED` | none | assignment-created audit |
| `PROPOSED` | activate | active business owner / existing-policy manager / governed admin | task and assignment versions match; one active primary | `ASSIGNED` | none | assignment-activated audit |
| `ASSIGNED` | accept | target assigned actor | own assignment; live membership/capability/provider; current versions | `ACCEPTED` | none | assignment-accepted audit |
| `ASSIGNED` | decline | target assigned actor | own assignment; reason; current versions | `DECLINED` | task remains `NOT_STARTED` | assignment-declined audit |
| `PROPOSED`/`ASSIGNED`/`ACCEPTED` | revoke | authorized owner/existing-policy manager/governed admin | reason; Task then Assignment locks; current versions | `REVOKED` | task unchanged unless terminal policy requires disposition | assignment-revoked audit |
| `ASSIGNED`/`ACCEPTED` | reassign | authorized owner/existing-policy manager/governed admin | predecessor locked; successor target validated; reason | predecessor `REASSIGNED`, one successor `PROPOSED` | task remains non-terminal; no order effect | predecessor + successor audit |
| `NOT_STARTED`/`IN_PROGRESS`/`FAILED` | cancel | authorized owner/existing-policy manager/governed admin | policy permits source state; reason; assignment revoked/closed first | task and assignment `CANCELLED`/closed | none | task-cancelled audit |
| terminal task | close | internal Delivery Service/system transition | task terminal; assignment lock and versions match | assignment `CLOSED` | none | assignment-closed audit |
| reassign operation | create successor | internal subcommand only | parent reassign checks pass; unique predecessor successor | exactly one successor assignment | none | assignment-created/reassigned audit |
| `FAILED` | retry | `RetryFailedDeliveryTask` internal command; execution retry by the assigned actor uses the Assigned Actor Task Execution Predicate; management retry by Owner/authorized Manager uses the Seller Management / Governed Intervention Predicate when seller policy explicitly grants it; no public retry route | task `FAILED`, non-terminal; valid active assignment; execution retry requires assignment owned by the authenticated actor and live capability/provider authorization; expected task/assignment versions; idempotency | same task `IN_PROGRESS` | no order effect; next immutable attempt is allocated only by subsequent attempt finalization | `TASK_RETRIED` audit |

`RetryFailedDeliveryTask` is an internal-only application-boundary command and has no public route. The authorization predicate is selected by the initiating authority context. Execution retry is performed by the assigned execution subject under the Assigned Actor Task Execution Predicate and requires `task.status = FAILED`, a valid active assignment owned by the authenticated actor, live capability/provider execution authorization, expected task and assignment versions, and idempotency. Management retry is performed by an explicitly authorized Owner/authorized Manager operation under the Seller Management / Governed Intervention Predicate; it does not require the initiating principal to own the `ACCEPTED` execution assignment, must preserve the actual assignment subject, task identity, business identity, prior attempts, and audit provenance, and must not impersonate the assigned delivery actor. Both contexts require `FAILED`, a non-terminal task, a valid active assignment, expected task and assignment versions, idempotency, and a bounded policy reason where required. The command transitions the same task to `IN_PROGRESS`, creates no task, assignment, or attempt, and writes `TASK_RETRIED` in the mutation transaction. The next positive attempt number is allocated only when the subsequent attempt is recorded/finalized. Matching idempotency replays the canonical response; key/fingerprint mismatch, active processing, stale versions, invalid task/assignment state, or revoked authorization returns explicit safe conflicts. Selecting the management context never transforms the management actor into the execution actor, and idempotency scope remains authenticated subject + command type + idempotency key.

### Internal actors and task creation

Every operational audit actor has exactly one provenance: `HUMAN_ACTOR`, `PROVIDER_SUBJECT`, or `SYSTEM_ACTOR`. Task creation triggered by `POST /api/admin/orders/:id/logistics` with `action = pickup_request` uses `SYSTEM_ACTOR` with stable identifier `trustnest.order-fulfillment` plus the authenticated initiating command's actor reference, request/correlation provenance, route permission evidence, and source/target order versions. The audit must not impersonate the initiating admin as the delivery actor. No public route or client command may create a task.

The sole supported initial obligation vocabulary is lowercase `standard_delivery`, derived from the successful existing `pickup_request` transition to `SHIPPED`. It is immutable and never accepted from the client. A future delivery type requires a separate explicit specification revision. The unique key is `(order_id, obligation_key)`; `business_id` is required immutable task identity and part of canonical duplicate comparison, but not part of the unique key. Missing obligation fails with `409 DELIVERY_OBLIGATION_UNSUPPORTED`; missing/ambiguous seller-business provenance fails closed with `409 DELIVERY_BUSINESS_IDENTITY_UNRESOLVED`; multiple distinct businesses fail with `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`.

Concurrent creation is serialized by the Order State Service order lock and protected by the unique constraint. Transaction A claims `(order_id, standard_delivery)`, inserts one canonical task and creation audit, and commits. Transaction B, after acquiring the same Order lock or losing the unique claim, reloads the committed task and compares order ID, obligation key, authoritative business ID, triggering transition/version, and canonical obligation data. A full match returns the canonical existing-task result. A mismatch returns `409 DELIVERY_TASK_IDENTITY_CONFLICT`; raw PostgreSQL uniqueness errors are never the domain response.

### Provider sessions and read surfaces

Provider session lifecycle has one trusted initiating surface. `IssueProviderSession` is internal to the verified provider-authentication adapter and runs only after external credentials, provider relationship, concrete provider subject, authorization, and eligible assignment have been verified. `RevokeProviderSession` is initiated by the authenticated provider for its own session or by a governed system/admin revocation event. `ExpireProviderSession` is an internal scheduler action at `expires_at`; every command also rejects expired sessions without waiting for the scheduler. `ReplaceProviderSession` atomically issues a new session for the same verified provider subject and invalidates the predecessor; it cannot change subject or business. `InvalidateProviderSession` is internal and is triggered by provider/subject/relationship revocation, security response, or authorization invalidation. Client input never selects provider subject, provider, business, assignment, expiry, or scopes.

Session request data is limited to externally authenticated credential proof at the authentication adapter; session-control DTOs contain the current server-issued session credential, expected session version where applicable, bounded reason for governed invalidation, idempotency key, and correlation ID. Responses expose a one-time opaque session token, session ID, concrete subject reference, issued/expiry times, and scope at issuance; later control responses expose only session ID/state/version/expiry and correlation/replay fields. Errors are `401 PROVIDER_AUTHENTICATION_FAILED`, `403 PROVIDER_AUTHORIZATION_DENIED`, `404 PROVIDER_SESSION_NOT_FOUND`, `409 PROVIDER_SESSION_REVOKED`, `409 PROVIDER_SESSION_EXPIRED`, `409 VERSION_CONFLICT`, and standard idempotency conflicts. Every command revalidates provider, relationship, subject, authorization, assignment, and task state. Persistence alone never opens provider execution.

Minimum read model consists of eligible assignment offers, task list, task detail, assignment detail, and execution projection. Eligible work is returned by `GET /api/delivery/assignments` and `GET /api/delivery/assignments/:id`, limited to proposals addressed to the authenticated subject and a minimal response projection. `GET /api/delivery/tasks` lists only tasks for which the subject has an `ACCEPTED` assignment; `GET /api/delivery/tasks/:id` returns task detail and the execution projection only while that same accepted assignment and live authorization remain valid. Seller management reads use `GET /api/seller/delivery/tasks` and `GET /api/seller/delivery/tasks/:taskId`, scoped to the server-derived active business. Admin reads use the existing governed Model A delivery-intervention surface. Provider projections contain only the provider's own assignment/task data; seller projections expose only authorized business scope; admin projections require active team/module/permission assignment. All projections exclude unrelated buyer, payment, escrow, dispute, and seller data. Query IDs are selectors only and never establish authority. Responses include canonical state/version, authorized projection fields, and correlation ID; errors are `401`, `403 AUTHORIZATION_DENIED`, `404 NOT_FOUND`, and `409 STALE_ASSIGNMENT` as applicable. Every read is audited according to the evidence policy. The canonical route definitions for capability listing, delivery profile read/write, seller delivery history, and seller return/disposition are enumerated in the Final Reconciled Specification API matrix; this Plan defines the command-level contracts for capability mutation, assignment management, the public execution surface, seller/execution reads, and scoped evidence retrieval, and it defines no competing route.

Evidence retrieval has four scoped operations: provider own accepted assignment, seller-owner authorized-business evidence, governed admin evidence, and bounded buyer projection. Provider/seller/admin use authenticated `GET /api/delivery/evidence/:evidenceId` or their governed seller/admin surface; buyers receive only `GET /api/orders/:orderId/delivery/evidence-summary`, which returns an allowlisted metadata projection and no object locator. Raw objects are never publicly addressable. Where object retrieval is needed, the API issues a one-object opaque retrieval token valid for 60 seconds and one redemption, bound to actor, task, assignment/business scope, and evidence ID. Redemption is proxied through the application, reauthorizes current scope, writes an access-audit event, then streams the private object; do not expose reusable storage URLs. Denials return `403 EVIDENCE_ACCESS_DENIED` or `404 EVIDENCE_NOT_FOUND` without revealing cross-scope existence. Responses omit object keys, raw credentials, QR, GPS, payment, full address, and unrelated evidence.

### Evidence, retention, and disposition bounds

Storage uses a private staging object that is finalized into an immutable but still private object before the database mutation transaction. The sequence is: stage private bytes -> validate size/type/hash and manifest -> finalize the object as private and non-addressable -> begin/execute the domain transaction -> persist object references with the immutable attempt -> commit. If object finalization fails, do not begin completion mutation. If the database transaction fails after the external object was finalized, the database rolls back while the object remains private and unreferenced; mark it orphan/staged for bounded reconciliation. Reconciliation checks authoritative committed manifest references before deletion and never deletes a referenced object. No database transaction claims to undo an external object operation. If a committed reference is missing/unreadable, completion fails closed before commit; after commit, storage-health reconciliation raises an intervention event and never rewrites completion history.

Enforce at DTO, service, database where practical, and private storage boundaries: maximum 10 evidence items per attempt; maximum 10 MiB per object; maximum 1,024 characters per note; permitted media types `image/jpeg`, `image/png`, `application/pdf`; maximum 25 MiB total manifest/object size; allowed evidence kinds `PHOTO`, `SIGNATURE_REFERENCE`, and `NOTE`; permitted metadata fields are bounded `kind`, `contentType`, `sizeBytes`, `sha256`, `objectKey`, and `capturedAt`, with no credentials, QR payload, GPS, payment, or raw secret. Values outside these bounds fail closed.

Retention is a distinct operational state machine and gate: `RETAINED -> DISPOSITION_PENDING -> DISPOSED`; processing errors enter `DISPOSITION_FAILED -> DISPOSITION_PENDING` on an eligible retry. Each manifest begins `RETAINED` with `retain_until = terminal_task_disposition_at + 180 days` unless legal hold applies. A daily bounded scheduler selects due `RETAINED` or retry-eligible `DISPOSITION_FAILED` records with `FOR UPDATE SKIP LOCKED`, rereads legal hold, and moves eligible records to `DISPOSITION_PENDING`. The worker deletes or cryptographically expires the private object, verifies it is inaccessible, writes an append-only disposition audit, and then marks `DISPOSED`. Any failure increments a bounded attempt count, records error class/correlation, and moves to `DISPOSITION_FAILED`; exponential retry is capped at 8 attempts and 24 hours between attempts, after which governed manual intervention is required. A newly asserted legal hold prevents pending work and pauses disposition; it cannot restore a completed deletion. No worker deletes an object referenced by an active/non-disposed manifest. Retention execution is not a prerequisite for `DELIVERY_COMPLETION`, but legal-hold and retention metadata are required before completion.

## 27. API / DTO Contracts

Actor identity, seller/business identity, and provider subject are session/server-derived; client identifiers cannot establish authority. Every command names its exposure, initiating surface, DTO, response, versions, idempotency, validation, authorization, state and concurrency errors. Unknown fields and client-controlled authority identifiers are rejected.

Accept/decline validate that the authenticated actor has live actor authorization and owns the current `ASSIGNED` offer. These are operation-specific assignment-state checks inherited from Job 2.10, not a third predicate class or independent authority. The only predicate classes are the Assigned Actor Task Execution Predicate and the Seller Management / Governed Intervention Predicate; accept/decline do not grant task execution or management authority.

The complete public execution surface is:

| Command / method | Request contract | Success response | Principal errors |
|---|---|---|---|
| `AcceptDeliveryAssignment` `POST /api/delivery/tasks/:id/accept` | `{expectedTaskVersion, expectedAssignmentVersion, idempotencyKey, correlationId}`; IDs from route/session | `{taskId, assignmentId, taskState: NOT_STARTED, assignmentState: ACCEPTED, taskVersion, assignmentVersion, replayed, correlationId}` | `401`, `403 AUTHORIZATION_DENIED`, `404`, `409 VERSION_CONFLICT`, `409 INVALID_STATE`, idempotency conflicts |
| `DeclineDeliveryAssignment` `POST /api/delivery/tasks/:id/decline` | same plus required `reason` | canonical task/assignment state/version, replay and correlation | above plus `422 REASON_REQUIRED` |
| `StartDeliveryTask` `POST /api/delivery/tasks/:id/start` | versioned idempotent DTO | task `IN_PROGRESS`, committed versions, replay/correlation | `403`, `404`, `409 VERSION_CONFLICT`, `409 INVALID_STATE`, idempotency conflicts |
| `CompleteDeliveryTask` `POST /api/delivery/tasks/:id/complete` | versioned idempotent DTO plus `evidence[]` (1–10 items; each bounded by Section 26); no actor/business/provider IDs | task `COMPLETED`, order `DELIVERED`, new versions, success attempt number, replay/correlation | `403`, `404`, `409 DELIVERY_COMPLETION_NOT_ENABLED`, `409 ORDER_CANCELLED/DISPUTED/REFUNDED/TERMINAL`, `409 VERSION_CONFLICT`, `409 IDEMPOTENCY_*`, `422 EVIDENCE_INVALID`, `503 EVIDENCE_STORAGE_UNAVAILABLE` |
| `RecordDeliveryOutcome` `POST /api/delivery/tasks/:id/outcome` | versioned DTO `{outcome: FAILED\|RETURNED\|CANCELLED, reason, evidence?, idempotencyKey, correlationId}`; `SUCCEEDED` is rejected | canonical task/assignment state, finalized attempt number when applicable, versions, replay/correlation | `403`, `404`, `409 INVALID_STATE`, `409 VERSION_CONFLICT`, `409 IDEMPOTENCY_*`, `422 VALIDATION_FAILED` |

`RetryFailedDeliveryTask` is an internal-only application-boundary command, with input `{taskId, assignmentId, expectedTaskVersion, expectedAssignmentVersion, subjectContext, reason?, idempotencyKey, correlationId}` and no HTTP method/path. It returns the same canonical command response shape; it enforces `FAILED -> IN_PROGRESS` on the same task and allocates no attempt until the next attempt is recorded. There is no public `/retry` route for any actor.

Task creation is an internal command emitted only from the approved pickup-request transition specified in Phase 10; its request is server-generated `{orderId, obligationKey: standard_delivery, triggeringTransitionVersion, transactionContext}`. It uses `(order_id, obligation_key)` uniqueness, not actor idempotency, and returns the canonical task or one of `DELIVERY_OBLIGATION_UNSUPPORTED`, `DELIVERY_BUSINESS_IDENTITY_UNRESOLVED`, `DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`, or `DELIVERY_TASK_IDENTITY_CONFLICT`.

Mutation DTO bounds: `expectedTaskVersion` and `expectedAssignmentVersion` are positive integers; reason is 1–1,024 trimmed characters; idempotency key is 16–128 characters; correlation ID is 1–128 characters; outcome is exactly `FAILED`, `RETURNED`, or `CANCELLED`; evidence bounds and canonical values are in Section 26. All mutating actor-scoped delivery commands require idempotency. Actor-scoped read APIs do not accept mutation keys. Responses never return raw idempotency/owner tokens, private object keys, or authority claims.

HTTP mapping is stable: unauthenticated `401`; unauthorized or out-of-scope `403`; unavailable/unknown scoped resource `404`; state, version, assignment, gate, or idempotency conflicts `409`; malformed/unknown/out-of-bounds DTO `422`; private storage unavailable before mutation `503`. `IDEMPOTENCY_REQUEST_IN_PROGRESS`, `IDEMPOTENCY_KEY_REUSED`, `VERSION_CONFLICT`, `STALE_ASSIGNMENT`, `DELIVERY_TASK_IDENTITY_CONFLICT`, and `ORDER_LOCK_FAILED` have distinct machine-readable codes. A matching finalized request replays the original safe response before volatile state/version checks and sets `replayed: true`.

## 28. Transaction Ownership

Use this ownership model throughout implementation:

```text
Application Transition Boundary
        -> Delivery Service
        -> Order State Service
```

The boundary owns cross-domain transactions and shared transaction context. Delivery Service owns delivery-domain commands and idempotency but must not become the global order-state writer. Order State Service owns order locks, order version, eligibility, transition result, and `order_tracking`. The services do not call each other; sibling orchestration occurs only at the boundary.

## 29. Lock Ordering

For existing-task mutation flows, reserve and commit idempotency before domain locks, then acquire:

```text
Task -> Assignment/current active assignment rows -> Order
```

Acquire locks in this order at the named transaction boundary. Lock Task first to serialize completion and task state; lock assignment rows next to prevent concurrent acceptance/reassignment; lock Order last for version/eligibility and the approved transition. Skip unused levels but never acquire a later required lock first.

This ordering prevents concurrent completion, prevents an accepted successor from racing an accepted predecessor, and avoids lock inversion/deadlocks between task and order operations. Reassignment locks Task and current assignments before changing predecessor/successor state. Idempotency reservation is a committed phase before these locks, so it is not part of the domain lock hierarchy. On any validation, storage, ownership, or service failure, the transaction rolls back all domain mutation and finalization together; the committed reservation remains governed by its retry/recovery state.

Task creation is the explicit no-Task exception: the boundary owns the transaction lifecycle and requests the Order State Service order-lock/transition operation; it does not independently own the domain lock semantics. The Order State Service owns approved order-state semantics and the order lock/transition operation. The boundary locks through that service, validates the obligation and server-derived business, checks uniqueness, inserts the Task and creation audit, and commits as one transaction.

## 30. Phase 19 - Integration / Concurrency / Security / Regression Verification

Every phase from Phase 0A through Phase 19 uses this acceptance template, including the two Phase 0 controls:

```text
Implementation Evidence:
        concrete files, migrations, command handlers, and configuration changed
Verification Evidence:
        focused tests, source inspection, database/concurrency/security results
Acceptance Criteria:
        every phase-specific invariant and required contract passes
Blocked Criteria:
        any missing evidence, failed invariant, unknown authority, unavailable test dependency, or closed prerequisite gate
Phase Exit Condition:
        the evidence is recorded, acceptance criteria pass, no blocked criterion remains, and the next phase is authorized
```

A phase is not complete because code exists; its exit condition requires the evidence and acceptance decision above.

### Unit tests

Cover authorization predicates, assignment/task/attempt transitions, DTO bounds and error rules, multi-seller predicate, provider-session validation, evidence policy, and idempotency state transitions.

### Integration tests

Cover task creation, assignment lifecycle, attempt lifecycle, Order State Service integration, application transition boundary, completion, rollback, notifications-after-commit, and admin/dispute correction isolation.

### Database tests

Against actual PostgreSQL verify foreign keys, XOR checks, composite foreign-key consistency, uniqueness, partial unique indexes, immutable finalized attempts, bounded constraints, and subject/command/key idempotency uniqueness.

### Concurrency tests

Cover concurrent completion, concurrent assignment acceptance, concurrent reassignment, duplicate idempotency requests, stale recovery, owner fencing, stale-owner finalization rejection, and deadlock-sensitive transaction ordering. Add deterministic legacy-correction-vs-task-creation tests for Writer A, Writer B, and Writer C, with both orderings: legacy correction acquires the Order serialization lock first, and task creation acquires it first. Exactly one authoritative action proceeds where required; the conflicting action fails closed; neither path bypasses task existence or legacy authority; and audit rows remain transactionally correct.

### Security tests

Cover unauthorized seller, wrong seller membership, inactive/revoked capability, unauthorized/expired/revoked provider session, provider subject mismatch, evidence-access denial, admin-boundary violations, direct delivery-to-escrow attempts, and QR/escrow/dispute authority isolation.

### Regression tests

Run all three `DELIVERED` writer regressions. Verify taskless governed correction, reason enforcement, task-existence protection for every task state, attribution/audit, no task completion, no attempt creation, no evidence mutation, no delivery idempotency record, and no direct escrow mutation. Writer C must additionally verify dispute permission, non-blank `resolutionNote`, and atomic dispute/order behavior.

## 31. Database Verification

Database verification requires executable PostgreSQL behavior, not schema inspection. Before constraint verification:

```text
TEST_DATABASE_URL configured
        -> disposable PostgreSQL environment available
        -> schema initialization succeeds
        -> constraint tests execute
        -> results recorded
```

At implementation time, verify that `TEST_DATABASE_URL` points to a disposable PostgreSQL database and that the configured service is available. Infrastructure availability is only a prerequisite, not feature verification. If the configured environment or disposable PostgreSQL service is unavailable:

```text
DATABASE VERIFICATION = BLOCKED
```

Do not report constraints as verified from a schema file, migration file, or successful application import alone.

## 32. Runtime Gates

Keep all gates closed initially:

```text
RUNTIME DELIVERY GATES = CLOSED
CAPABILITY_MANAGEMENT = CLOSED
DELIVERY_COMPLETION = CLOSED
MULTI_SELLER_DELIVERY = CLOSED
EXTERNAL_PROVIDER_AUTHENTICATION = CLOSED
EVIDENCE_RETENTION = CLOSED
```

These five identifiers are the entire gate vocabulary. No aliases such as `DELIVERY_COMPLETION_POLICY` or `DELIVERY_EVIDENCE_RETENTION` are gate IDs; policy predicates are stored separately from gate state.

### Authoritative runtime gate registry

Persist gate state in the primary PostgreSQL database in `delivery_runtime_gates`, one row per canonical gate ID. Fields are `gate_id` (primary key/check-constrained to the five IDs), `state` (`CLOSED` or `OPEN`), positive `version`, `owner_subject_type`, `owner_subject_id`, bounded `change_reason`, bounded `evidence_reference`, schema-versioned `audit_metadata`, `changed_by`, and `changed_at`. A migration seeds all five rows as `CLOSED`; a missing or duplicate row is a startup error and fails every gated command closed. This registry is authoritative; environment variables, cache state, route registration, schema presence, and documentation cannot override it.

On startup validate database reachability, exact gate IDs/cardinality, schema/version, allowed states, owner/reason/evidence fields for open gates, audit fields, and that every `OPEN` gate has its linked prerequisite evidence and valid configuration version. Every gated command boundary rereads the row under the current committed version before idempotency reservation or mutation; no stale process cache may authorize a command. Gate changes are dedicated governed Model A operations under an existing verified team/module/permission assignment, with compare-and-set expected version, bounded reason, evidence reference, and an append-only `audit_trail` event in the same transaction. A gate-change request cannot open a gate unless every named prerequisite has implementation and verification evidence. Missing, closed, stale, malformed, unavailable, or unauthorized gate state fails closed with `409 DELIVERY_GATE_CLOSED` (or service-unavailable when the authoritative database cannot be read) and a structured diagnostic/audit record. No gate is activated in this plan-correction cycle.

### Gate-specific opening evidence

| Gate ID | Open only after |
|---|---|
| `CAPABILITY_MANAGEMENT` | owner-only grant/suspend/restore/revoke authorization, membership revalidation, versions, audit rollback and task/assignment revocation effects pass |
| `DELIVERY_COMPLETION` | all completion predicates, stable server-derived business identity, approved evidence foundation, DB verification, transaction ownership, task/assignment/attempt state, idempotency/fencing, A/B/C/D isolation, concurrency, security, and regression evidence pass |
| `MULTI_SELLER_DELIVERY` | an explicit multi-business obligation architecture and server-derived business-per-obligation proof exists; otherwise it remains closed and multi-business orders reject with `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` |
| `EXTERNAL_PROVIDER_AUTHENTICATION` | subject-bound provider session issuance/revocation/expiry/rotation, replay prevention, command revalidation, scoped projection, and security tests pass |
| `EVIDENCE_RETENTION` | the bounded scheduler/worker, legal-hold precedence, private object disposition, verification, audit, retry limits, and failure/intervention behavior pass |

The retention worker is not a prerequisite for `DELIVERY_COMPLETION`; the required sequence is `Private Evidence Foundation -> DELIVERY_COMPLETION -> EVIDENCE_RETENTION`. `MULTI_SELLER_DELIVERY` gates future multi-business task creation and does not disable the fail-closed single-business predicate. No gate opens from documentation, schema presence, route registration, or partial implementation.

## 33. Stop Conditions

Stop implementation and report the blocker when:

- an unrecognized `DELIVERED` writer or unexpected order-state writer is found;
- source evidence conflicts with an assumption in this plan;
- an unresolved architectural decision appears;
- unrelated dirty work could be overwritten;
- transaction ownership cannot be preserved;
- lock ordering creates a safety conflict or deadlock risk;
- a required database constraint cannot be established and tested;
- a required security invariant cannot be enforced;
- provider execution would require premature activation;
- sensitive evidence cannot remain private;
- required test infrastructure is unavailable for a gate-dependent check.

The implementation agent must report the blocker rather than improvise a new architecture or weaken a gate.

## 34. Documentation / Change Control

After each completed implementation phase, update only documentation supported by the evidence obtained. Account for `PROJECT_REVIEW.md`, `TECHNICAL_ARCHITECTURE.md`, `Job_2.11_Delivery_Actor_Implementation_Report.md`, phase verification evidence, and final completion/closure documentation as appropriate.

Do not modify those documents during this plan-correction task. Do not mark `IMPLEMENTED`, `VERIFIED`, `PASS`, or `COMPLETE` without corresponding source/test evidence. Documentation must never declare a runtime gate open before implementation evidence exists. Record file paths, date, author, evidence, blockers, and gate state for each phase.

## 35. Implementation Exit Criteria

Job 2.11 is complete only when evidence exists for all required services, repositories, routes, authorization predicates, task/assignment/attempt state machines, idempotency/recovery/fencing, order-state integration, application transition transaction, multi-seller rejection, provider authentication, private evidence storage, retention/legal hold, audit/observability, PostgreSQL constraints, unit tests, integration tests, concurrency tests, security tests, regression tests, and runtime-gate verification.

The final report must preserve:

```text
IMPLEMENTED
        != VERIFIED
        != RUNTIME GATE OPEN
        != JOB 2.11 COMPLETE
```

The implementation agent must state which evidence supports each claim and identify remaining unknowns. A plan is execution-ready only when another agent can follow these phases without rediscovering the reconciled architecture, and when the required evidence—not code presence alone—supports completion.

## Final Status

```text
PLAN CORRECTIONS COMPLETE
-> CONSISTENT WITH FINAL SPECIFICATION

Implementation Authorization
-> GRANTED — JOB 2.12 ONLY

Runtime Gates
-> CLOSED

Independent Re-Examination #2
-> PASS; PACKAGE-WIDE COMPLETION VERIFICATION PASS

Job 2.11 Implementation Authorization
-> GRANTED — JOB 2.12 ONLY

Runtime Gates
-> CLOSED
```

Implementation is authorized for Job 2.12 only; no runtime gate opens from this document.
