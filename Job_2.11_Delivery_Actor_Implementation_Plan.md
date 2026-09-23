# Job 2.11 - Delivery Actor Implementation Plan

**Status:** POST-RE-EXAMINATION CORRECTED; implementation remains unauthorized and all runtime gates remain closed.
**Date:** 2026-09-23
**Scope:** Execution planning only. This document does not implement Job 2.11 and must not be used as evidence that any runtime gate is open.
**Authority documents:** `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`, `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`, `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md`, and `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md`.

## 1. Objective

Implement Job 2.11 only after the repository, database, authorization, transaction, concurrency, security, and regression evidence required by this plan exists. Preserve Governed Model A, existing buyer QR and escrow authorities, seller membership rules, and the reconciled model of three pre-existing legacy/correction writers (A, B, C) plus one future Job 2.11 delivery-originated writer (D); target total = four, while current repository total = three.

The only delivery-originated successful completion path is:

```text
POST /api/delivery/tasks/:id/complete
```

No public task-create endpoint, generic delivery mutation endpoint, delivery-owned global order-status endpoint, or alternate completion path may be added.

## 2. Repository Baseline

The reconciled repository evidence states that seller users, businesses, active memberships, Governed Model A administration, order/escrow repositories, buyer-bound QR handover, order tracking, notifications, seller web, and the admin Electron client exist. Delivery capabilities, profiles, provider authorization, tasks, assignments, attempts, delivery audit, Delivery Service, Order State Service, and delivery APIs are not currently implemented. Existing idempotency evidence is checkout/payment-specific; no generic delivery command-idempotency entity exists.

The repository evidence establishes three current production `DELIVERED` writers (A/B/C). Writer D is future Job 2.11 delivery authority. The target is exactly four writers A/B/C/D; the source scan must be repeated before any implementation authorization.

Repository facts that remain UNKNOWN until implementation verification include exact index expressions, token/session library configuration, private object-store configuration, concrete admin permission names, and the available disposable PostgreSQL environment. Unknown mechanics must be verified or recorded as blockers; they must not be invented.

## 3. Safety / Dirty Worktree Procedure

Before any implementation edit:

1. Inspect current `git status --short` and the full status.
2. Record the baseline timestamp, branch/commit, modified paths, untracked paths, and target-file status.
3. Identify which files are already modified and which are untracked. Do not infer authorship from status alone.
4. Categorize only from observed evidence:

```text
PRE-EXISTING CHANGE       observed modified path before implementation
JOB 2.11 CHANGE           change explicitly made for this implementation
UNTRACKED BUT RELATED DOCUMENTATION  untracked Job 2.11/architecture documentation
UNRELATED USER WORK      observed work outside this task's implementation scope
```

5. Preserve all pre-existing, untracked, and unrelated work. Never use destructive `reset`, `checkout`, `restore`, or `clean` operations against it.
6. Recheck whether each target file is already modified immediately before editing it. If a required edit conflicts with unrelated user work and cannot be reconciled safely, stop and report the blocker.
7. Record the baseline before implementation begins and attach it to the implementation report.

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

Writer D is not an unexpected fourth writer. Delivery Service and delivery routes never write global `orders.status` directly; the Application Transition Boundary orchestrates the cross-domain transaction and Order State Service owns the approved delivery-originated transition. The final production inventory must therefore contain the three existing legacy/correction writers A, B, and C plus the explicitly authorized Job 2.11 delivery-originated Writer D, with no additional writer. This is the four-writer reconciled production model.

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
- Seller/business identity and multi-seller classification are derived server-side.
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

## 7. Phase 1 - Database Persistence

Implement only additive persistence required by the final specification: capabilities, profiles, providers, provider relationships, provider subjects, provider authorizations, provider sessions, delivery tasks, assignments, attempts, delivery command idempotency, evidence, evidence audit, operational audit, and legal-hold/retention metadata.

This phase establishes `delivery_tasks` and its task-state persistence before any legacy writer performs a Job 2.11 task-existence check. Schema creation is a prerequisite for that guard but is not database verification.

Database definitions must include and executable tests must verify foreign keys, subject XOR checks, composite-reference consistency, uniqueness, partial unique indexes, state constraints, immutable-finalized-attempt protections, bounded fields, idempotency uniqueness, and retention/legal-hold fields. Include positive attempt numbers, one task per supported obligation, one active primary assignment, one accepted execution-authorized assignment, one successor per predecessor, and all required status transition constraints.

Schema text or migration presence is not database verification. No runtime gate opens from inspection alone.

Migration execution contract is: order migrations by dependency and immutable version; run preflight validation for database version, required extensions, ownership, and compatible existing data; apply additive schema in a transaction where supported; initialize and verify schema objects, constraints, indexes, and seed-independent defaults; on failure record the migration failure and stop without activating delivery. Rollback means deactivate delivery commands/gates and preserve additive schema and immutable delivery history. It must never require destructive deletion of delivery history. Before activation, a forward corrective migration is preferred; any reversible metadata/configuration change must be versioned and audited.

## 8. Phase 2 - Data Access

Add repository/data-access modules for capabilities, profiles, providers, provider subjects, provider authorizations, delivery tasks, assignments, attempts, idempotency, evidence, evidence audit, operational audit, and provider sessions. Keep query ownership explicit: Delivery Service owns delivery records and delivery idempotency; Order State Service owns order locking/version/eligibility/transition/tracking; evidence access is authorized and audited.

The delivery-task repository must expose task-existence and task-state lookup for the three legacy writers. It must participate in the existing administrative/dispute transaction context and must not hide an independent nested commit that breaks transaction atomicity.

All repositories must accept the shared transaction context where the application boundary owns the transaction. No repository may hide a nested commit that breaks cross-domain atomicity.

## 9. Phase 3 - Required Administrative / Dispute Audit Foundation

Repository inspection does not verify an adequate existing audit mechanism for Writers A, B, and C. `schema.sql` defines `audit_trail`, but the inspected writer paths do not insert administrative/dispute correction records into it. Writer A records `order_tracking` only; Writer B records a dispute resolution and tracking event but no dedicated administrative correction audit; Writer C stores `resolution_note`, dispute fields, and tracking but no dedicated correction audit. The automatic `dispute_status_logs` trigger records status changes with `changed_by = NULL` and does not preserve the required reason, so it is not sufficient attribution/audit for this boundary.

Implement the minimum administrative/dispute audit foundation required before the legacy guard: a transaction-participating correction audit record with authenticated actor attribution, governed administrative/dispute context, bounded reason, writer identity, order/dispute references, request metadata, and rollback with the existing mutation. The implementation must use the existing repository transaction client and must not introduce an independent nested commit. This phase does not implement delivery-domain audit or open any runtime gate.

Required evidence for this phase is source/test evidence that the audit row is written for Writers A, B, and C, includes actor and reason, participates in the same transaction, and rolls back with the order/dispute correction.

## 10. Phase 4 - Legacy `DELIVERED` Boundary

Implement and test the three governed administrative/dispute protections only after Phases 1-3 provide `delivery_tasks` persistence, task data access, and the required correction audit. Writer A, B, and C remain valid only for taskless legacy/in-flight corrections. A Job 2.11 task in `NOT_STARTED`, `IN_PROGRESS`, `FAILED`, `COMPLETED`, `RETURNED`, or `CANCELLED` causes rejection.

Require mandatory bounded reason, authenticated Governed Model A attribution, dedicated administrative/dispute audit, and atomic existing transaction behavior. Writer C additionally requires non-blank `resolutionNote`, remains dispute-governed, and must not be reachable by buyers, sellers, or delivery actors. None may invoke delivery completion or mutate delivery records.

The task-existence lookup joins the existing administrative/dispute transaction through the repository transaction context; it does not create a second commit boundary. Do not open the delivery completion gate in this phase.

Legacy correction and task creation use one shared Order serialization rule and lock hierarchy:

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

Both operations participate in their owning transaction using the same Order lock and never perform a task-existence check outside that serialization boundary.

Writer C uses `reason` as the canonical correction-audit reason and independently requires its dispute-domain `resolutionNote`. The same human rationale may populate both only when the caller supplies both accepted fields; the implementation must not silently derive one from the other. The audit record always contains the canonical correction `reason`.

## 11. Phase 5 - Capability / Identity Foundations

Implement internal delivery capability as a separate authorization record for seller users with live active business membership. Capability management is owner-only until an existing narrower permission is explicitly verified and encoded. Require reason, version, attribution, and audit for management.

Preserve these transitions:

```text
ACTIVE <-> SUSPENDED
ACTIVE/SUSPENDED -> REVOKED
REVOKED = terminal
```

Restoring `SUSPENDED` reactivates the same record. Re-enabling `REVOKED` creates a new capability record after live validation. Do not create a delivery global role. Profile metadata never grants authorization. External provider identity uses concrete provider subject references and authorization records, not polymorphic authority.

## 12. Phase 6 - Order State Service Foundations

Establish the Order State Service before any phase that invokes it. Its concrete internal contract is `validateDeliveryCompletion(order, expectedVersion, transactionContext)`, `lockOrder(orderId, transactionContext)`, `transitionToDelivered(orderId, expectedVersion, transactionContext)`, `writeTrackingEvent(orderId, event, transactionContext)`, and `returnCommittedTransition(transitionResult)`. It owns order-state semantics, the approved order-state transition, order version, eligibility, committed transition result, and approved `order_tracking` writes; it receives the shared transaction context from the Application Transition Boundary and does not begin or commit it. It validates completion against `SHIPPED` or `OUT_FOR_DELIVERY`, rejects cancelled, disputed, refunded, terminal, and invalid-source states, and never owns delivery-command idempotency. Errors are distinct for invalid source state, cancelled, disputed, refunded, terminal, version conflict, and lock/transaction failure.

It remains the sole writer of approved `order_tracking`. Delivery Service must not duplicate the order milestone, write global order status directly, mutate QR, or mutate escrow. This phase provides the order-state contract and shared transaction participation required by task creation and completion; it does not open a runtime gate by itself.

## 13. Phase 7 - Application Transition Boundary

Establish the sole cross-domain transaction owner before task creation:

```text
Application Transition Boundary
                                |
                                +----> Delivery Service
                                |
                                +----> Order State Service
```

The boundary owns `BEGIN`, `COMMIT`, rollback, shared transaction context, and sibling-service orchestration for coordinated order transition, task creation/completion, audit, and related atomic state changes. Both services participate through that context and never start nested committing transactions.

Delivery Service owns delivery commands, task/assignment/attempt/evidence mutations, and delivery-command idempotency. Order State Service owns order locks/version/eligibility/transition/result/tracking. Neither service may call the other when that creates cyclic ownership: `Delivery Service -> Order State Service` and `Order State Service -> Delivery Service` are prohibited as service dependencies. This boundary must exist before Phase 10 task creation.

## 14. Phase 8 - Delivery Idempotency / Recovery / Fencing

Delivery Service alone owns delivery-command idempotency. Scope is:

```text
authenticated subject + command type + idempotency key
```

The database uniqueness model is `(actor_subject_type, actor_user_id/provider_subject_id, command_type, idempotency_key_hash)` with subject XOR enforcement. Store only a hash of the raw key and fingerprint. Store bounded normalized replay command data separately from the fingerprint.

Use one authoritative two-transaction protocol for every delivery command:

```text
Transaction 1
        validate request identity/non-mutation gates
        reserve idempotency
        COMMIT reservation

Transaction 2
        revalidate ownership/version
        acquire domain locks
        perform domain mutation
        finalize idempotency
        COMMIT
```

Implement `PROCESSING`, `SUCCEEDED`, `FAILED_RETRYABLE`, and `FAILED_FINAL`; committed reservation visibility; owner token hash; lease; reservation version; replay data; stale `PROCESSING` detection; CAS owner transfer; fencing; safe replay; and old-owner finalization rejection. A matching finalized record replays its stored safe result before volatile state/version validation. A matching `PROCESSING` record returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`. A different fingerprint returns `409 IDEMPOTENCY_KEY_REUSED`.

Stale recovery requires an expired lease, recovery timeout, and no active owning transaction. CAS changes owner token/version before execution. Finalization is conditional on `status = PROCESSING`, matching reservation version, and matching owner-token hash. If ownership is lost, the mutation transaction rolls back. Never blindly delete or release a reservation. If safe replay data is absent, fail closed to `FAILED_FINAL` or the specified safe error without attempting mutation.

## 15. Phase 9 - Job 2.11 Delivery Audit / Attribution Foundation

Implement the new Job 2.11 delivery-domain audit and attribution foundation after the administrative/dispute prerequisite in Phase 3. This includes delivery operational audit storage, delivery actor attribution, correlation/request ID support, idempotency correlation, and task/assignment/order references. Audit records required for a delivery command's atomic correctness are written in that command's transaction and roll back with it.

Task creation requires task/business/order actor attribution and creation audit. Delivery commands require lifecycle, authorization-denial, idempotency, and outcome audit as specified. This foundation is distinct from the Phase 3 administrative/dispute correction audit and from later observability enhancements.

## 16. Phase 10 - Task Creation

Create tasks only through the approved internal application transition path, after Phases 1-9 exist. There is no public task-create endpoint. Within the application-owned transaction:

```text
Order
        -> obligation validation
        -> server-derived seller/business identity
        -> distinct seller-business count
        -> task uniqueness check
        -> task insert and creation audit
```

The boundary locks and approves the order transition, validates the supported obligation, derives `(order_id, obligation_key)` with `business_id` as a comparison attribute, verifies no existing task, and invokes Delivery Service through the shared transaction context. A concurrent duplicate is resolved by database uniqueness and server-derived-field comparison. Count distinct seller businesses from trusted order-item/business relationships; never trust client-supplied seller or business IDs. More than one distinct seller business fails closed at this boundary with `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` and creates no task.

## 17. Phase 11 - Assignment Lifecycle

Implement:

```text
PROPOSED -> ASSIGNED -> ACCEPTED
                                                                                                 |
DECLINED / REVOKED / REASSIGNED / CANCELLED / CLOSED
```

The complete allowed lifecycle must support `PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, and `CLOSED` with explicit transition validation. Enforce one active primary assignment, at most one accepted execution-authorized assignment, predecessor integrity, one successor per predecessor, task locking, assignment-row locking, and partial unique indexes. Reassignment closes or revokes the predecessor before inserting or accepting its successor in one transaction.

## 18. Phase 12 - Task Lifecycle

Implement:

```text
NOT_STARTED -> IN_PROGRESS -> COMPLETED
                                                                                         |-> FAILED
                                                                                         |-> RETURNED
                                                                                         |-> CANCELLED
```

Preserve the separation between allocation and execution authorization. `PROPOSED` cannot execute; `ASSIGNED` can only accept or decline; `ACCEPTED` authorizes execution but cannot directly complete; successful completion requires `IN_PROGRESS`. Terminal tasks close the active assignment in the same transaction. Global order effects remain Order State Service-owned.

## 19. Phase 13 - Attempt Lifecycle

Implement immutable, append-only attempts with positive attempt numbers and outcomes exactly:

```text
SUCCEEDED
FAILED
RETURNED
CANCELLED
```

Each attempt is associated with its task and assignment, includes bounded reason/evidence references and correlation data, and cannot be edited after finalization. Retry reuses the same task and creates a new positive attempt number; it does not create a new task. Treat `DELIVERY_ATTEMPTED` as the established transactional intermediate between task mutation and finalized attempt persistence.

## 20. Phase 14 - Provider Authentication Foundations

Provider execution gate is closed until the full sequence exists: provider subject, provider authorization, TrustNest-issued short-lived provider session, exact provider-subject binding, expiry, replay prevention, revocation, per-command authorization revalidation, and provider-route security tests.

Sessions must use a server-derived concrete provider subject, unique session identifier, short expiration, revocation state, and replay protection. Every command revalidates provider, relationship, subject, authorization, assignment, and task state. Persistence alone never opens provider execution.

```text
PROVIDER EXECUTION GATE = CLOSED
```

## 21. Phase 15 - Evidence / Private Storage / Retention Foundations

Implement the completion prerequisite in order: private evidence storage; bounded evidence manifest; evidence reference persistence; evidence access authorization; evidence-access audit; legal hold metadata; retention/disposition metadata; and fail-closed storage-unavailable behavior. The retention worker/process may follow completion, but the data model, private storage, access controls, and atomic persistence mechanism must exist before completion.

Evidence must exclude credentials, QR payloads, GPS, unrestricted uploads, payment data, raw secrets, and uncontrolled sensitive storage. Before completion opens, private storage, the bounded manifest, evidence references, access authorization, evidence-access audit, legal-hold metadata, atomic persistence, and fail-closed storage-unavailable behavior must be implemented and verified. The retention worker/process, terminal disposition processing, retention execution, and disposition execution audit may follow successful completion and are governed by the separate Evidence Retention Gate. Retain evidence for 180 days after terminal disposition unless legal hold applies.

If evidence capture or manifest persistence fails during completion, task mutation, attempt mutation, order mutation, `order_tracking` mutation, and delivery-audit mutation roll back with the domain transaction. The committed idempotency reservation does not roll back with that later transaction; it remains persisted and is governed by the finalized `FAILED_RETRYABLE`/`FAILED_FINAL` state machine, replay data, lease, recovery, CAS owner transfer, and fencing rules. Never blindly delete the reservation or release ownership.

## 22. Phase 16 - Delivery Completion

Open no completion behavior until the Phase 1 database persistence, Phase 2 data access, Phase 3 administrative/dispute audit prerequisite, Phase 4 legacy boundary, Phase 5 capability/identity, Phase 6 Order State Service, Phase 7 Application Transition Boundary, Phase 8 idempotency/recovery/fencing, Phase 9 Job 2.11 delivery audit, Phase 10 task creation, Phase 11 assignment, Phase 12 task lifecycle, Phase 13 attempts, Phase 14 provider foundations where applicable, and Phase 15 private evidence capture foundations exist. The only successful delivery route is `POST /api/delivery/tasks/:id/complete`. It requires authenticated subject, live capability/provider authorization, accepted assignment owned by that subject, `IN_PROGRESS` task, valid order eligibility, bounded private evidence, expected versions, and idempotency.

Within the application-owned transaction, reserve idempotency first, lock Task/Assignment/Order, validate through Order State Service, persist the private evidence manifest and immutable successful attempt, set the task `COMPLETED`, write approved `DELIVERED` and `order_tracking` through Order State Service, write required delivery audit, finalize idempotency, and commit. Socket or other notifications occur only after commit.

`/outcome` accepts only `FAILED`, `RETURNED`, or `CANCELLED`; it never accepts `SUCCEEDED`. No completion path may create a task, bypass start, touch QR, directly mutate escrow, or create duplicate order milestones.

## 23. Phase 17 - Audit / Observability Completion

Complete the observability layer after core commands exist: expanded correlation propagation, idempotency correlation, post-commit notifications, structured event coverage, operational diagnostics, latency/lock-result reporting, and safe event projections. The Phase 3 administrative/dispute audit and Phase 9 Job 2.11 delivery audit remain the sources of transactionally required records; this phase must not defer or replace them.

Delivery Service must never duplicate the approved order milestone. Order State Service remains the sole writer of approved `order_tracking`. Logs must not contain raw keys, tokens, QR payloads, payment data, full addresses, or unmasked sensitive PII.

## 24. Phase 18 - Admin Intervention

Use only explicitly governed Model A administrative intervention operations for reassignment, cancellation, return/disposition, or exceptional recovery. Revalidate task, assignment, capability/provider, order-state, QR, escrow, and audit boundaries. Admin intervention is not a generic delivery command tunnel, does not create tasks, and does not directly mutate global order state outside Order State Service.

| Intervention | Authorized actor | Target state | Task/assignment effect | Order-state effect | Transaction owner | Audit/idempotency | Prohibited |
|---|---|---|---|---|---|---|---|
| reassignment | existing governed owner/manager/admin policy | predecessor `REASSIGNED`, successor governed | lock predecessor, create successor path | none unless approved transition is required | Application Transition Boundary | required; replay-safe | client-selected authority or bypassing predecessor lock |
| cancellation | existing governed owner/manager/admin policy | task/assignment `CANCELLED` | close affected assignment and preserve traceability | no direct global mutation; request approved service operation | Application Transition Boundary | required; idempotent | deleting task/history or touching escrow directly |
| return/disposition | governed admin intervention policy | governed `RETURNED`/disposition state | record outcome/attempt and close or reassign | only Order State Service approved transition | Application Transition Boundary | required; idempotent | treating return as successful delivery |
| exceptional recovery | governed admin intervention policy with explicit reason | only specified recoverable state | controlled reassignment/disposition; no arbitrary mutation | only named approved transition | Application Transition Boundary | required; idempotent and fenced | generic state mutation tunnel |

Each operation requires authenticated authority, server-derived target scope, expected versions, bounded reason, transaction-participating audit, and explicit state/conflict errors. Admin intervention is delivery/task administration. Writers A/B/C remain pre-existing administrative/dispute correction authorities for taskless legacy paths and are not reclassified or routed through this layer.

The three legacy `DELIVERED` writers remain separate correction authorities. They require taskless operation, reason, attribution, audit, and delivery isolation; they never create delivery attempts/evidence or invoke completion. Job 2.11 Admin Intervention means governed delivery/task administrative operations. Legacy Writers A/B/C mean pre-existing administrative/dispute correction authorities. The prohibition on direct global order-state mutation applies to the Job 2.11 delivery intervention layer; A/B/C remain the explicitly authorized exception for their existing taskless legacy correction paths. This phase does not alter their authority class.

## 25. Normative Capability, Assignment, and Access Contracts

### Capability-management commands

The internal capability-management surface is `grant`, `suspend`, `restore suspended`, and `revoke`. The authorized actor is the existing seller owner/authorized manager or governed admin intervention policy; the target is a seller user, and the target business is server-derived from the actor's governed authority. Client-supplied actor or business authority identifiers are prohibited. Each command requires the expected capability version, a bounded non-blank reason, authenticated attribution, and a transaction-owned audit row. Preconditions are: `grant` requires no active capability and live seller membership; `suspend` requires `ACTIVE`; `restore suspended` requires `SUSPENDED`; `revoke` requires `ACTIVE` or `SUSPENDED`. `REVOKED` is terminal. Version mismatch, missing membership, unauthorized scope, invalid state, missing reason, and nonexistent target return explicit conflict/authorization/state errors. The same transaction owns the capability mutation and audit. Re-enabling after `REVOKED` creates a new capability record; restoration never restores an assignment.

Capability effects are authoritative: no capability means no new assignment or execution; `ASSIGNED` cannot accept and may only decline or await governed reassignment; `ACCEPTED` loses execution authority and requires explicit reassignment/disposition; `IN_PROGRESS` commands fail closed while the task remains traceable and requires authorized disposition/reassignment. Capability restoration does not restore any assignment.

### Assignment-management commands

The internal/admin/seller management surface is `propose`, `assign/activate`, `reassign`, `revoke`, `cancel`, `close`, and `create successor`. Acceptance and decline remain assigned-actor execution commands. Existing seller/admin authorization policy determines the actor mapping; no new permission model is introduced. Every command receives a server-derived task/assignment target, expected version, bounded reason where required, and request/idempotency identity where exposed. The command transaction locks the task and affected assignment rows, performs the transition, writes an audit record, and commits or rolls back as one unit. State failures, authorization failures, version conflicts, predecessor/successor conflicts, and task-terminal conflicts are explicit errors.

| Current | Action | Actor | Preconditions | Next | Task effect | Audit |
|---|---|---|---|---|---|---|
| none | propose | owner / authorized manager / governed admin intervention | target authorized | `PROPOSED` | none | required |
| `PROPOSED` | assign | authorized manager / system | active task/target | `ASSIGNED` | none | required |
| `ASSIGNED` | accept | assigned actor | own assignment + live authorization | `ACCEPTED` | none | required |
| `ASSIGNED` | decline | assigned actor | own assignment + reason | `DECLINED` | remains `NOT_STARTED` | required |
| `ASSIGNED` | revoke | authorized manager/owner/admin | reason + locks | `REVOKED` | traceable | required |
| `ASSIGNED` | cancel | authorized manager/owner/admin | task policy + reason | `CANCELLED` | governed task effect | required |
| `ASSIGNED`/`ACCEPTED` | reassign | authorized manager/owner/admin | predecessor locked | `REASSIGNED` | successor path | required |
| `ACCEPTED` | cancel | authorized manager/owner/admin | cancellation policy | `CANCELLED` | separate task cancellation | required |
| terminal/no longer needed | close | system/delivery service | terminal condition | `CLOSED` | none | required |

The failed-task retry command is `retry`. It is authorized by the assigned actor with live capability/provider authorization or by the resolved governed manager/admin policy. It requires `FAILED`, a non-terminal task, a valid assignment, expected task/assignment versions, capability/provider revalidation, and a reason where the governing policy requires one. It keeps the same task, creates the next positive attempt number, transitions to `IN_PROGRESS`, and writes an audit row in the command transaction. A matching idempotency key replays the committed result; a mismatched fingerprint conflicts. The internal command exposure is delivery-service/application-boundary only; it is not a public task-creation or global order-status API.

### Internal actors and task creation

Every operational audit actor has exactly one provenance: `HUMAN_ACTOR`, `PROVIDER_SUBJECT`, or `SYSTEM_ACTOR`. Application Transition Boundary task creation uses `SYSTEM_ACTOR` with a stable application actor identifier and correlation/request provenance; it must never masquerade as a seller or admin user. The authoritative trigger is the approved internal order transition path: source command/event reaches the existing workflow's delivery-obligation creation point -> the order is eligible for the supported delivery obligation -> the boundary validates the obligation and derives business identity -> the boundary invokes task creation. No public route or client command may create a task.

`obligation_key` is a server-derived immutable vocabulary value, initially limited to the obligation keys explicitly supported by the reconciled specification and repository order workflow. It is normalized to lowercase canonical form, never accepted from the client, and is immutable after task creation. Uniqueness is `(order_id, obligation_key)` together with the server-derived business identity required by the schema. An unsupported or missing obligation fails closed with an explicit unsupported-obligation error; implementation may not invent a new key.

Concurrent task creation has deterministic behavior: Transaction A wins uniqueness and creates the task; Transaction B loses uniqueness, reloads the committed existing task, and returns the canonical existing-task result. If the existing task is incompatible with the server-derived obligation or business identity, B fails closed with an explicit task-identity conflict rather than returning a generic database error.

### Provider sessions and read surfaces

Provider session commands are `issue session`, `revoke session`, `expire session`, and `invalidate session`. Issuance is authorized by the verified provider relationship and live assignment/command policy. The server binds a unique session identifier to the provider subject, sets an expiration, stores revocation/invalidation state, prevents replay, and revalidates the binding, expiry, revocation, assignment, capability, and task on every command. No client field selects a provider subject.

Minimum actor-scoped reads are `task list / eligible work query`, `task detail`, `assignment detail`, and `execution projection`. Provider reads expose only the provider's own assignment/task projection; seller-owner reads are limited to the authorized business scope; admin reads use governed administrative scope. Responses exclude unauthorized buyer, payment, escrow, dispute, and unrelated seller data. Every read is authorized and audited where the evidence policy requires it.

Evidence reads expose provider own-assignment/task evidence, seller-owner authorized-business evidence, governed admin evidence, and a bounded approved buyer projection only. Retrieval uses expiring authorization, non-public object access or short-lived server-issued retrieval, and audit. Evidence is never publicly addressable.

### Evidence, retention, and disposition bounds

Evidence is staged as a private object -> manifest is validated -> references participate in the domain transaction -> the domain transaction commits -> object visibility is finalized. Database rollback never claims to roll back an external object. Staged/orphaned objects are marked and reconciled by a bounded cleanup process after a failed database transaction; cleanup never deletes a committed referenced object. Completion fails closed if storage finalization cannot be reconciled.

Enforce at DTO, service, database where practical, and private storage boundaries: maximum 10 evidence items per attempt; maximum 10 MiB per object; maximum 1,024 characters per note; permitted media types `image/jpeg`, `image/png`, `application/pdf`; maximum 25 MiB total manifest/object size; allowed evidence kinds `PHOTO`, `SIGNATURE_REFERENCE`, and `NOTE`; permitted metadata fields are bounded `kind`, `contentType`, `sizeBytes`, `sha256`, `objectKey`, and `capturedAt`, with no credentials, QR payload, GPS, payment, or raw secret. Values outside these bounds fail closed.

Retention is separate from completion. The operational sequence is eligible evidence selection -> legal-hold check -> 180-day retention expiration -> disposition action -> verification -> disposition audit -> retry/failure handling. Legal hold takes precedence and prevents disposition. Terminal disposition states are `RETAINED`, `DISPOSITION_PENDING`, `DISPOSED`, and `DISPOSITION_FAILED`; failures are retryable with bounded attempts and audit.

## 26. API / DTO Contracts

Define and validate DTOs beside each command. Actor identity, seller/business identity, and provider subject are session/server-derived; client identifiers cannot establish authority. Every command contract must name its exposure as `public execution API`, `internal-only application command`, or `governed admin operation`, and must define request DTO, response DTO, required and optional fields, maximum lengths, allowed enumerations, expected-version semantics, idempotency requirements, authorization failures, state failures, and conflict errors. All unknown fields and client-supplied authority identifiers are rejected.

Authorized public delivery surface:

```text
POST /api/delivery/tasks/:id/accept
POST /api/delivery/tasks/:id/decline
POST /api/delivery/tasks/:id/start
POST /api/delivery/tasks/:id/complete
POST /api/delivery/tasks/:id/outcome
```

The accept, decline, start, complete, outcome, and retry commands use the public execution API only for authenticated assigned actors; management and capability commands are internal-only or governed admin operations. Requests require the route task ID, expected task/assignment version, and idempotency key; `decline`, `outcome`, and applicable management commands require a bounded reason. `/complete` additionally requires a bounded evidence manifest and permits no client actor/business/provider subject. `/outcome` accepts only `FAILED`, `RETURNED`, or `CANCELLED`; retry accepts no outcome field. Responses contain command result, canonical task/assignment state, committed version, attempt number where applicable, correlation ID, and replay indicator. Maximum lengths and enumerations are the DTO bounds in Section 25. Explicit errors include `DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`, `DELIVERY_COMPLETION_NOT_ENABLED`, `INVALID_SOURCE_STATE`, `ORDER_CANCELLED`, `ORDER_DISPUTED`, `ORDER_REFUNDED`, `ORDER_TERMINAL`, `VERSION_CONFLICT`, `ORDER_LOCK_FAILED`, `AUTHORIZATION_DENIED`, `VALIDATION_FAILED`, `IDEMPOTENCY_KEY_REUSED`, and `IDEMPOTENCY_REQUEST_IN_PROGRESS`. Do not add public task creation, generic delivery mutation, generic delivery order-status, or alternate completion routes.

## 27. Transaction Ownership

Use this ownership model throughout implementation:

```text
Application Transition Boundary
        -> Delivery Service
        -> Order State Service
```

The boundary owns cross-domain transactions and shared transaction context. Delivery Service owns delivery-domain commands and idempotency but must not become the global order-state writer. Order State Service owns order locks, order version, eligibility, transition result, and `order_tracking`. The services do not call each other; sibling orchestration occurs only at the boundary.

## 28. Lock Ordering

For existing-task mutation flows, reserve and commit idempotency before domain locks, then acquire:

```text
Task -> Assignment/current active assignment rows -> Order
```

Acquire locks in this order at the named transaction boundary. Lock Task first to serialize completion and task state; lock assignment rows next to prevent concurrent acceptance/reassignment; lock Order last for version/eligibility and the approved transition. Skip unused levels but never acquire a later required lock first.

This ordering prevents concurrent completion, prevents an accepted successor from racing an accepted predecessor, and avoids lock inversion/deadlocks between task and order operations. Reassignment locks Task and current assignments before changing predecessor/successor state. Idempotency reservation is a committed phase before these locks, so it is not part of the domain lock hierarchy. On any validation, storage, ownership, or service failure, the transaction rolls back all domain mutation and finalization together; the committed reservation remains governed by its retry/recovery state.

Task creation is the explicit no-Task exception: the boundary owns the transaction lifecycle and requests the Order State Service order-lock/transition operation; it does not independently own the domain lock semantics. The Order State Service owns approved order-state semantics and the order lock/transition operation. The boundary locks through that service, validates the obligation and server-derived business, checks uniqueness, inserts the Task and creation audit, and commits as one transaction.

## 29. Phase 19 - Integration / Concurrency / Security / Regression Verification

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

## 30. Database Verification

Database verification requires executable PostgreSQL behavior, not schema inspection. Before constraint verification:

```text
TEST_DATABASE_URL configured
        -> disposable PostgreSQL environment available
        -> schema initialization succeeds
        -> constraint tests execute
        -> results recorded
```

The previous absence of `TEST_DATABASE_URL` is a prerequisite to resolve, not a passed verification. If the configured environment or disposable PostgreSQL service is unavailable:

```text
DATABASE VERIFICATION = BLOCKED
```

Do not report constraints as verified from a schema file, migration file, or successful application import alone.

## 31. Runtime Gates

Keep all gates closed initially:

```text
RUNTIME DELIVERY GATES = CLOSED
CAPABILITY MANAGEMENT = CLOSED
DELIVERY COMPLETION = CLOSED
MULTI-SELLER DELIVERY = CLOSED
PROVIDER AUTHENTICATION = CLOSED
EVIDENCE RETENTION = CLOSED
```

### Capability Management Gate

Open only after authorization exists, owner-only management is enforced, status transitions pass, and revocation behavior passes.

### Delivery Completion Gate

Open only after completion-prerequisite evidence exists for capability authorization, server-derived multi-seller validation, provider authorization where applicable, private evidence capture/storage, database verification, transaction ownership, task/assignment/attempt invariants, idempotency/fencing, isolation of legacy Writers A/B/C plus authorized delivery-originated Writer D, concurrency verification, security verification, and completion-specific regression evidence. This evaluates the completion gate; it does not require the completion gate itself or a later retention worker.

### Multi-Seller Delivery Gate

Open only after server-derived seller-business validation, explicit `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`, and integration tests pass.

### Provider Authentication Gate

Open only after the complete provider session/security model and provider-route tests pass.

### Evidence Retention Gate

This is a separate later operational gate. Open only after the retention worker/process, terminal disposition processing, retention execution, disposition execution audit, private storage, atomic persistence, access authorization, access auditing, legal hold, retention/disposition, and failure behavior pass. The retention worker is not a prerequisite for the Delivery Completion Gate; the dependency is `Private Evidence Foundation -> Delivery Completion -> Retention / Disposition Worker`.

No gate may be opened by documentation, schema presence, route registration, or partial implementation.

The authoritative gate source is the server-side persisted/configured runtime gate registry, loaded and validated at command-boundary startup and rechecked at each gated command. Gate state is stored with version, owner, change reason, evidence reference, and audit metadata; route registration and schema presence are not gate state. The enforcement layer is the application command boundary before mutation or idempotency-domain execution. A closed, missing, stale, or malformed gate fails closed with a diagnostic gate-closed error and an audit/structured diagnostic record. An open gate requires the named prerequisites and evidence references in this plan, a valid configuration version, and governed authorization to change it. Documentation cannot open a gate.

## 32. Stop Conditions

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

## 33. Documentation / Change Control

After each completed implementation phase, update only documentation supported by the evidence obtained. Account for `PROJECT_REVIEW.md`, `TECHNICAL_ARCHITECTURE.md`, `Job_2.11_Delivery_Actor_Implementation_Report.md`, phase verification evidence, and final completion/closure documentation as appropriate.

Do not modify those documents during this plan-correction task. Do not mark `IMPLEMENTED`, `VERIFIED`, `PASS`, or `COMPLETE` without corresponding source/test evidence. Documentation must never declare a runtime gate open before implementation evidence exists. Record file paths, date, author, evidence, blockers, and gate state for each phase.

## 34. Implementation Exit Criteria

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

PLAN CORRECTIONS COMPLETE — READY FOR RE-EXAMINATION

## POST-RE-EXAMINATION CORRECTION — AUTHORITATIVE BINDINGS

**Planning state:** ARCHITECTURE RESOLVED / PLAN CORRECTED / IMPLEMENTATION REQUIRED / VERIFICATION REQUIRED. No statement in this section constitutes implementation evidence.

### A. Canonical business identity

The authoritative seller-to-business derivation is defined by `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.

```
locked product
  -> product.seller_id
  -> businesses.seller_account_id
  -> require exactly one business
  -> bind immutable order-item business_id
```

The current repository does not enforce exact-one `businesses.seller_account_id` cardinality. Therefore the future implementation must fail closed on zero or multiple business candidates. Current membership role is authorization context only; it is not historical identity. No client-supplied `business_id` or `seller_id` is authoritative.

### B. Historical orders

Current membership, current OWNER role, current product ownership, profile metadata, and onboarding metadata cannot prove historical business identity. Orders without immutable historical business evidence remain `UNRESOLVED`; delivery-task creation and the `pickup_request` transition fail closed for them.

### C. Exact pickup trigger

The sole Job 2.11 task-creation trigger is the existing:

`POST /api/admin/orders/:id/logistics` with `action = pickup_request`.

The existing `shipping_label` action is not a delivery-task trigger. The authoritative flow is:

```
pickup_request
  -> lock Order
  -> reread Order state/version
  -> eligible source state: PENDING | PAYMENT_HELD | CONFIRMED | PROCESSING
  -> derive/validate exactly one business
  -> transition to SHIPPED
  -> evaluate standard_delivery
  -> create/compare one task
  -> commit atomically
```

There is no generic task factory, client task creation, secondary task route, or `shipping_label` task.

### D. Canonical task uniqueness

The primary uniqueness key is exactly:

`UNIQUE(order_id, obligation_key)`

Canonical obligation key: `standard_delivery`.

`business_id` is an identity/comparison attribute and never replaces `order_id` in the primary uniqueness key. Duplicate comparison uses `order_id`, `obligation_key`, `business_id`, triggering transition/version, and bounded obligation identity.

### E. Canonical retry contract

`RetryFailedDeliveryTask` is an **internal application-boundary command only**.

There is no public retry route. 
Retry operates on the same task and never creates a new task. The exact task transition is `FAILED -> IN_PROGRESS` under the canonical retry authorization and transaction protocol. This is an implementation contract, not runtime evidence.

### F. Canonical evidence vocabulary and bounds

Exactly three evidence kinds exist:

```
PHOTO
SIGNATURE_REFERENCE
NOTE
```

Canonical bounds:

- maximum 10 evidence items per attempt;
- maximum 10 MiB per object;
- maximum 1,024-character NOTE;
- allowed object types: JPEG / PNG / PDF;
- maximum aggregate evidence size: 25 MiB.

These are design requirements only. Runtime enforcement remains implementation/verification work.

### G. Transaction ownership and lock ordering

The Application Transition Boundary owns `BEGIN`, `COMMIT`, `ROLLBACK`, and client release. Participating repositories/services receive one shared transaction context. Nested transaction wrappers are prohibited for Job 2.11 cross-domain transitions.

Canonical order serialization:

```
Application Transition Boundary
  -> Order State Service acquires Order FOR UPDATE
  -> reread Order state/version
  -> derive/validate business identity
  -> reread task existence
  -> permitted mutation
  -> commit
```

Legacy Writers A/B/C must use the same canonical Order serialization before task-existence checks. Writer-specific dispute locks must not invert the Order-first rule; any existing dispute-first behavior must be refactored behind the shared transition contract before delivery-task coexistence is enabled.

### H. I-27 concurrency model

- Race A: legacy correction locks Order first -> task creation waits -> task creation rereads Order/task state and fails closed if the legacy correction committed `DELIVERED`.
- Race B: task creation locks Order first -> legacy correction waits -> legacy correction rereads Order/task state and rejects because the task/transition is now authoritative.
- Race C: membership/business changes after immutable order binding -> they do not alter `order_items.business_id`.
- Race D: two task-creation requests -> Order serialization plus `UNIQUE(order_id, obligation_key)` yields one authoritative task; the loser reloads and compares server-derived obligation identity.

### I. Runtime gate authority

The future authoritative gate registry is server-side and database-backed, with one row per canonical gate identifier, version, state, owner, change reason, evidence reference, and audit reference. Command boundaries read the registry and fail closed unless the required state is explicitly enabled. Configuration/documentation alone is not gate state. No registry exists yet and no gate is activated by this plan.

Canonical gates:

`CAPABILITY_MANAGEMENT`, `DELIVERY_COMPLETION`, `MULTI_SELLER_DELIVERY`, `EXTERNAL_PROVIDER_AUTHENTICATION`, `EVIDENCE_RETENTION`.

### J. Documentation hierarchy

The governing hierarchy for this correction cycle is:

1. Job 2.10 Architecture.
2. `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.
3. `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md`.
4. `Job_2.11_Delivery_Actor_Implementation_Plan.md`.
5. `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`.
6. `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md`.
7. Historical/superseded Job 2.11 documents.

Where an older Job 2.11 document conflicts with these active contracts, it is superseded and must not be used as implementation authority.

### K. Status semantics

Use only the required planning status vocabulary:
`ARCHITECTURE RESOLVED`, `PLAN CORRECTED`, `REPOSITORY COMPATIBLE`, `IMPLEMENTATION REQUIRED`, `VERIFICATION REQUIRED`, `UNKNOWN`, `BLOCKED`, `SUPERSEDED`.

No documentation change is evidence of implementation, runtime verification, gate activation, or production readiness.

## POST-RE-EXAMINATION #2 CORRECTION — IMPLEMENTATION CONTRACT DETAIL

This section resolves the remaining I-01–I-32 planning ambiguities. It is subordinate only to Job 2.10 and the Business Identity Architecture Decision, and it does not authorize implementation.

### 1. Capability-management surface

The future seller management surface is server-authorized and business-scoped. The planned operations are:

| Operation | Authority | Core result |
|---|---|---|
| Grant capability | business OWNER only | create ACTIVE capability or deterministic conflict |
| Suspend capability | business OWNER only | SUSPENDED capability; execution becomes fail-closed |
| Revoke capability | business OWNER only | terminal REVOKED capability |
| Restore capability | business OWNER only, SUSPENDED only | ACTIVE capability |
| Re-enable revoked worker | OWNER | create a new capability record; never mutate REVOKED back to ACTIVE |

All commands require server-derived business context, bounded reason, audit attribution, and the shared transaction context. Exact HTTP exposure remains implementation detail; no public execution route may bypass these predicates.

### 2. Capability effects on assignments

`SUSPENDED` or `REVOKED` capability cannot execute an accepted assignment. Existing `IN_PROGRESS` work is dispositioned fail-closed and requires a governed reassignment/recovery path. Revocation is terminal for the capability record; a new capability record is required for later enablement.

### 3. Order State Service contract

Internal contract:

`transitionDeliveryCompletion(tx, { orderId, expectedVersion, taskId, triggeringTransitionVersion }) -> committed transition result`

The service owns Order `FOR UPDATE`, rereads status/version after locking, validates `DELIVERY_COMPLETION_POLICY`, performs the approved `DELIVERED` transition, writes approved `order_tracking`, and returns the committed order version/result. It does not own delivery idempotency.

### 4. System actor attribution

Task creation initiated by an application transition uses a fixed server-owned system subject, not a human delivery actor. The audit record must distinguish `subject_type = SYSTEM`, a stable application actor identifier, source transition, correlation ID, and initiating authenticated administrator when one exists. Client identity is never accepted as system attribution.

### 5. Assignment command surface

The future seller/admin management commands are internal domain operations for propose, assign, reassign, revoke, cancel, close, and successor creation. Actor execution commands are accept, decline, start, complete, and outcome. Each command has server-derived scope, explicit authorization, expected-version checks, bounded reason fields where applicable, and audit participation. No assignment command creates a task.

### 6. Retry contract

Only `RetryFailedDeliveryTask` exists. It is internal-only, authorized for the governed execution/management actor defined by the task policy, requires the task to be `FAILED`, and transitions the same task to `IN_PROGRESS` with a new attempt lifecycle. It is idempotent under the command-idempotency contract and never inserts another task.

### 7. Provider session lifecycle

Future provider authentication uses TrustNest-issued short-lived sessions bound to one provider subject. Internal operations are issue, revoke, expire, rotate, and invalidate. Provider execution remains closed until authentication is implemented and verified. No client-supplied provider subject establishes authority.

### 8. Evidence retrieval

Evidence reads use private server-authorized projections or short-lived server-issued retrieval references. Buyer, seller owner, admin, and provider visibility is separately evaluated. Every retrieval is access-audited. Public object URLs are prohibited.

### 9. Task/query surfaces

The minimum future read model includes actor-scoped task list, task detail, assignment projection, and execution-context projection. Every query is server-filtered by business/assignment authority and excludes unauthorized buyer/payment data. These are read surfaces only; they cannot create or mutate tasks.

### 10. Retention/disposition

Retention execution is a separate operational process. It selects eligible terminal evidence by retention expiry, checks legal hold, moves the disposition state through `DISPOSITION_PENDING` to `DISPOSED` on success or `DISPOSITION_FAILED` on bounded failure, records an audit event, and retries bounded failures. Retention does not open delivery completion.

### 11. Admin intervention vs legacy writers

Job 2.11 administrative intervention means task/assignment intervention only. Writers A/B/C are pre-existing legacy correction authorities and are the explicit exception for legacy `DELIVERED` corrections. They are not delivery completion and must reject any order with a Job 2.11 task.

### 12. Idempotency protocol

One authoritative protocol applies:
1. Reserve a command-idempotency row in a reservation transaction.
2. Commit the reservation before domain locks.
3. Execute the command in a new transaction with canonical domain lock ordering.
4. Finalize the idempotency row conditionally with the same domain mutation transaction.
5. Replay stored results for completed terminal idempotency records.
6. Recover stale reservations only through compare-and-set ownership transfer and fencing.

The reservation transaction never performs the domain mutation. The mutation transaction never creates a second reservation for the same scope/key.

### 13. DTO/error contract

Every command must define server-derived identity, required/optional fields, bounds, allowed enumerations, expected-version semantics, idempotency requirements, and canonical domain errors. Unknown fields and client-supplied authoritative identity fields fail validation.

### 14. Phase acceptance template

Every implementation phase must publish:
- implementation evidence required;
- verification evidence required;
- acceptance condition;
- blocker condition;
- phase completion criterion;
- status using the approved vocabulary.

No phase is considered closed merely because its files exist.

### 15. Migration safety

Future Job 2.11 migrations are additive and ordered by dependency. Preflight validates required extensions/constraints and detects conflicting existing objects. A failed migration stops deployment before dependent gates open. Rollback means disabling the dependent gate and reverting only uncommitted/non-required artifacts; historical records and immutable evidence are never destructively removed as an emergency rollback technique. Exact migration files and commands remain implementation prerequisites.

### 16. Writer re-scan gate

The initial writer inventory establishes current A/B/C. After legacy protections and before any delivery gate opens, a fresh repository-wide source scan must prove exactly A/B/C plus future D, with no fifth `DELIVERED` writer.
