# Job 2.11 — Delivery Actor Implementation Specification and Technical Design

## Final Specification Reconciliation

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Historical Final Specification for the prior seller-user architecture. Its identity, Owner/Manager/Staff permission, and per-user Delivery Capability provisions are superseded for the Delivery Worker design by `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md` and `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md`. The old Job 2.12 authorization does not authorize changes under the amended model. Runtime gates remain closed.
**Implementation status:** No source code, schema, migration, route, service, middleware, UI, test, order, QR, escrow, or admin implementation was changed.

## 1. Executive Summary

This document remains the historical detailed specification for the former seller-user design. For the amended Delivery Worker design, apply the controlling Job 2.10 amendment and Job 2.11 supplement; retain this document only for unaffected domain invariants and historical implementation detail.

```text
seller user
  -> active membership
  -> internal Delivery Capability
  -> accepted Delivery Assignment
  -> Delivery Task
    -> Application Transition Boundary
      -> Delivery Service
      -> Order State Service
  -> downstream escrow eligibility
```

External providers remain separate:

```text
external provider subject
  -> provider relationship/authorization
  -> accepted Delivery Assignment
  -> Delivery Task
```

Canonical corrections:

- Idempotency scope is authenticated subject + command type + idempotency key. Fingerprint detects reuse within that scope. A different subject or command type is a different scope.
- The authoritative idempotency uniqueness invariant is `(actor_subject_type, actor_user_id/provider_subject_id, command_type, idempotency_key_hash)`, enforced by a database unique constraint/index over the subject-type discriminator, the subject reference, command type, and key hash. The internal-user and external-provider subject types are mutually exclusive and therefore cannot collide on the same textual key.
- Delivery Service alone owns delivery-command idempotency. Order State Service owns order locking, order version, eligibility, transition, and committed transition result.
- Order State Service alone writes approved `order_tracking`. Delivery Service writes delivery operational audit and never duplicates the order milestone.
- `/api/delivery/tasks/:id/complete` is the only delivery-originated successful completion path. `/outcome` accepts only `FAILED`, `RETURNED`, or `CANCELLED`. The three existing administrative writers (`PATCH /api/admin/orders/:id/status`, seller-wins dispute resolution, and `PATCH /api/admin/disputes/:id`) are separate legacy administrative/dispute correction authorities only for orders with no Job 2.11 Delivery Task; none is a delivery-task completion mechanism.
- `PROPOSED` is allocation only. `ASSIGNED` permits accept/decline only. `ACCEPTED` permits task execution.
- Task creation has one internal-only entry point invoked by an approved fulfillment/order transition through Delivery Service.
- Delivery authorization separates execution from management: the Assigned Actor Task Execution Predicate governs `StartDeliveryTask`, actor execution outcomes, execution retry, and delivery completion by the actor holding the `ACCEPTED` assignment; the Seller Management / Governed Intervention Predicate governs management retry, return/disposition, cancellation, reassignment, and governed Model A intervention, which do not require the initiator to own an `ACCEPTED` execution assignment. Management/intervention authority is never inferred from an accepted delivery assignment, and completion remains execution-only.
- Job 2.10 `DELIVERY_ATTEMPTED` remains a closed lifecycle concept; Job 2.11 represents it as a transactional intermediate followed by an immutable finalized attempt and persisted resulting task state.
- Capability `ACTIVE <-> SUSPENDED`; `REVOKED` is terminal. Re-enabling a revoked worker creates a new capability record.
- Provider and profile records use concrete nullable foreign-key columns with subject-type XOR checks; no unrestricted polymorphic subject ID is used.
- `DELIVERY_COMPLETION` is resolved to `IN_PROGRESS` task completion from order state `SHIPPED` or `OUT_FOR_DELIVERY`, with no QR requirement and no direct escrow mutation. `MULTI_SELLER_DELIVERY` is resolved fail-closed: Job 2.11 creates no task for an order containing more than one distinct seller business.
- Capability management is owner-only until a narrower existing seller permission is encoded; managers and staff cannot grant, suspend, revoke, or restore delivery capability.
- External execution uses a TrustNest-issued, short-lived provider session bound to a concrete provider subject; provider execution remains disabled until that authentication gate is implemented and tested.
- Successful completion requires a bounded evidence manifest persisted with the immutable attempt; evidence is private, access-audited, and retained for 180 days after terminal delivery-task disposition unless a legal hold applies.

## 2. Source and Evidence Hierarchy

Canonical documentation authority for this Job 2.11 package, in descending authority for the amended Delivery Worker design:

1. `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md` for the changed Job 2.10 actor and management architecture.
2. `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md` for the changed Job 2.11 worker identity, authorization, management, assignment-response, decline-contact, and verification requirements.
3. `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` for the narrow Store Hub/legacy business identity derivation and order-item snapshot contract.
4. The unaffected Job 2.10 closed constraints and `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`; the latter remains the legacy-product derivation and historical-proof baseline, subject to the scoped Store Hub reconciliation above.
5. This Final Reconciled Specification, for unaffected detailed domain contracts and historical implementation design.
6. `Job_2.11_Delivery_Actor_Implementation_Plan.md`, for unaffected historical sequencing and existing technical phase coverage, subject to the Store Hub identity plan additions recorded in the reconciliation.
7. `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md` and `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md`, retained as historical records with original IDs/dispositions; the correction report carries the later reconciliation record.
8. Other historical/superseded Job 2.11 artifacts.

Repository implementation, schema, routes, services, middleware, clients, and tests remain the source of current-runtime facts. They do not authorize implementation or open runtime gates. Job 2.10 closed architecture remains architecturally closed. Older Job 2.9 / superseded Job 2.11 documents are historical context only.

## 3. Repository Baseline

The repository provides seller users, businesses, active business memberships, Governed Model A admin assignments, transactional order/escrow repositories, buyer-bound QR handover, order tracking, Socket.IO notifications, seller web, and admin Electron clients.

It does not provide delivery capabilities, provider authorization, profiles, tasks, assignments, attempts, delivery audit, Delivery Service, Order State Service, or delivery APIs. Existing idempotency evidence consists of checkout-key uniqueness and payment-intent reuse; no generic command-idempotency entity exists.

Repository baseline recorded before the Stage 4 provenance work: `products` had `seller_id` but no `business_id`; `order_items` had nullable `business_id`, a restrictive business FK, and an immutability trigger. Checkout then used only the legacy seller-account derivation. The 2026-09-28 Stage 4/independent-verification updates record current product-provenance and checkout implementation status; see the controlling reconciliation and its independent verification report. Schema presence in this worktree does not prove hosted-database parity.

Multi-seller orders can be identified from distinct seller/business bindings once those bindings exist. Job 2.11 resolves them fail-closed: no delivery task is created for an order containing more than one distinct seller business. The completion and multi-seller rules remain runtime implementation gates until encoded and tested, not architecture alternatives.

## 4. Job 2.10 Architecture Traceability

| Job 2.10 invariant | Final implementation design | Anchor | Status |
|---|---|---|---|
| Seller user | `users.role = seller`; no delivery role | `schema.sql`, `auth.cjs` | CLOSED |
| Active membership | Live business/member validation | `BusinessRepository` | CLOSED |
| Internal capability | Separate business/user authorization | Membership pattern | CLOSED |
| External provider | Separate provider subject path | Courier metadata is not identity | CLOSED |
| Profile metadata | Never authorization | No current profile | CLOSED |
| One task per obligation | `UNIQUE(order_id, obligation_key)` with `obligation_key = standard_delivery`; `business_id` is identity/comparison only | `orders`, `order_items` | CLOSED |
| Assignment/task separation | Separate records and states | `admin_assignments` not reused | CLOSED |
| One active primary | Partial unique active-primary index | Existing index pattern | CLOSED |
| Reassignment | Same task; predecessor-only successor history | Job 2.10 refined ADR | CLOSED |
| Attempts | Immutable finalized rows | No conflicting current model | CLOSED |
| Completion | Gated controlled transition | No current delivery policy | IMPLEMENTATION GATE |
| QR/escrow | Existing authorities unchanged | `BuyerService`, `EscrowService` | CLOSED |
| Admin | Governed intervention only | `admin_assignments`, `adminPolicy.cjs` | CLOSED |

## 5. Identity and Authorization Design

### 5.1 Assignment Response Checks — Operation-Specific Preconditions

Accept and decline use operation-specific assignment-state and subject checks inherited from the closed Job 2.10 assignment lifecycle. These checks are not a third predicate class or an independent authority. They permit only the actor already assigned to respond to that actor's own `ASSIGNED` offer; they grant no execution authority, management authority, or ordinary order projection.

```text
authenticated actor
AND valid internal seller identity OR authenticated provider identity
AND active membership/business OR active provider relationship
AND active capability/provider authorization
AND assignment.status = ASSIGNED
AND assignment belongs to authenticated actor
```

These preconditions grant no ordinary order projection.

### 5.2 Assigned Actor Task Execution Predicate

This predicate applies only to operations performed by the actor executing an accepted delivery assignment. The Assigned Actor Task Execution Predicate is used by `StartDeliveryTask`, actor execution outcomes (`RecordDeliveryOutcome`), execution retry, and delivery completion:

```text
authenticated actor
AND valid internal seller identity OR authenticated provider identity
AND active membership/business OR active provider relationship
AND active capability/provider authorization
AND assignment.status = ACCEPTED
AND assignment belongs to authenticated actor
AND task state permits the operation
```

For retry, execution retry means the assigned actor retries its own failed task under the same accepted assignment when the retry state and authorization conditions permit it. For completion, the additional `DELIVERY_COMPLETION` gate and the completion-specific order/evidence predicates in Section 16 continue to apply.

Seller-management retry, return/disposition, cancellation, reassignment, and administrative intervention use the separate Seller Management / Governed Intervention Predicate and do not require the initiating principal to own an `ACCEPTED` execution assignment unless the specific operation explicitly requires execution ownership. This predicate does not authorize seller-management disposition or administrative intervention merely because the actor is a seller user.

`PROPOSED` creates allocation only. `ASSIGNED` permits accept/decline only. `ACCEPTED` permits task execution. Request actor IDs and business IDs never establish authority. Successful completion requires the task to be `IN_PROGRESS`; `ACCEPTED` cannot complete directly and `ASSIGNED` can never complete.

### 5.3 Seller Management / Governed Intervention Predicate

This predicate applies to operations that are not execution by the assigned actor:

```text
authenticated principal
AND valid authority for the applicable business/task scope
AND applicable seller-management policy OR governed Model A intervention scope
AND task/assignment state permits the operation
AND required reason/version/idempotency/audit conditions hold
```

For seller-management operations, the authority must come from the existing seller-management policy for the target business/task. For administrative operations, the authority must come from Governed Model A:

```text
active admin identity
AND active admin_assignment
AND required team/module/permission
AND target scope
AND required reason/audit
```

This predicate does not require `assignment.status = ACCEPTED` and assignment ownership by the authenticated actor unless the specific operation explicitly requires execution ownership. Management/intervention authority must never be inferred from an accepted delivery assignment, and an accepted delivery assignment never grants management or intervention authority.

### 5.4 Management and admin authority

Owner has seller-management authority. For delivery capability specifically, `CAPABILITY_MANAGEMENT` is resolved to owner-only management: an active business owner may grant, suspend, revoke, or restore a suspended capability for that business. Manager and Staff cannot change capability state. Managers may receive separately encoded assignment/profile/disposition permissions later, but no unspecified role inference grants capability management. Admin uses only the dedicated Governed Model A intervention API.

## 6. Delivery Capability Design

`delivery_capabilities` is a current record with UUID `id`, `business_id` FK, `user_id` FK, `status`, `created_by`, `status_reason`, effective dates, `version`, and timestamps. Statuses are `ACTIVE`, `SUSPENDED`, and `REVOKED`.

```text
ACTIVE <-> SUSPENDED
ACTIVE -> REVOKED
SUSPENDED -> REVOKED
```

`REVOKED` is terminal. `SUSPENDED -> ACTIVE` restores the same record. Re-enabling a revoked worker creates a new capability record after live membership/business validation. It never reopens the revoked record or historical assignments. Capability restoration is not assignment restoration.

Use one non-revoked current record per `(business_id, user_id)` with a partial unique index. Suspension/revocation requires a reason and audit event. Membership, user, business, seller-owner, or verification suspension fails delivery authorization closed.

## 7. Delivery Profile Design

`delivery_profiles` uses concrete references:

| Field | Requirement |
|---|---|
| `id` | UUID PK |
| `business_id` | Required FK to `businesses` |
| `subject_type` | `INTERNAL_USER` or `EXTERNAL_PROVIDER_SUBJECT` |
| `user_id` | Nullable FK to `users`; required for internal profile |
| `provider_subject_id` | Nullable FK to `delivery_provider_subjects`; required for external profile |
| `display_name` | Required operational name |
| `dispatch_identifier` | Optional bounded identifier |
| `operational_metadata` | Bounded JSONB, no credentials/finance/GPS |
| `version`, timestamps | Required |

A check constraint enforces the subject XOR. Profile existence never grants authorization.

## 8. External Provider Authorization Design

The persistence model is concrete and referentially safe:

### `delivery_providers`

`id` UUID PK; `display_name`; `status` (`ACTIVE`, `SUSPENDED`, `REVOKED`); bounded `provider_metadata`; creator; timestamps. No carrier API is implied.

### `delivery_provider_relationships`

`id` UUID PK; `business_id` FK; `provider_id` FK; `status` (`ACTIVE`, `SUSPENDED`, `REVOKED`); effective dates; creator/revoker; reason; version; timestamps. Unique current relationship per business/provider.

### `delivery_provider_subjects`

`id` UUID PK; `provider_id` FK; opaque `provider_subject_key`; optional display name; `status` (`ACTIVE`, `SUSPENDED`, `REVOKED`); provider metadata; timestamps. Unique `(provider_id, provider_subject_key)`. This is a provider-owned subject, not a TrustNest user.

### `delivery_provider_authorizations`

`id` UUID PK; `relationship_id` FK; `provider_subject_id` FK; status; valid-from/until; delivery-only scope; creator/revoker; reason; version; timestamps. Unique current authorization per relationship/subject.

The authorization FK pair is valid only when the authorization's `provider_subject_id.provider_id` equals `relationship_id.provider_id`; the relationship must also match the task business. Assignment persistence repeats this concrete provider/subject relationship check. External execution requires active provider, active business/provider relationship, active provider subject, and active authorization for that exact relationship and subject. A subject belonging to another provider or business fails closed.

External infrastructure before `EXTERNAL_PROVIDER_AUTHENTICATION` opens is limited to these records, server-side relationship validation, and disabled execution paths. The resolved authentication design is a TrustNest-issued short-lived provider session token whose server-derived subject claim references exactly one `delivery_provider_subjects.id`; the token is never a seller JWT, never accepts a client-supplied subject as authority, and is rejected when the provider, relationship, subject, authorization, or session is inactive. Provider sessions are revocable and replay-protected by session identifier and expiry. External profiles reference `provider_subject_id`, never an unrestricted polymorphic ID. Provider execution remains disabled until this design is implemented and tested.

## 9. Canonical Task, Assignment, Attempt, and Idempotency Persistence

### 9.1 `delivery_tasks`

Fields: UUID `id`; `business_id` FK; `order_id` FK; `obligation_key`; persisted status; version; lifecycle timestamps; terminal reason; creator; timestamps. The uniqueness contract is `UNIQUE(order_id, obligation_key)` with `obligation_key = standard_delivery`. `business_id` is required immutable identity and a duplicate-comparison attribute; it is not a replacement uniqueness key.

Persisted task statuses:

```text
NOT_STARTED, IN_PROGRESS, FAILED, COMPLETED, RETURNED, CANCELLED
```

There is no `current_assignment_id`. Active assignment is derived from `delivery_assignments`. Tasks are never created per assignment, actor, attempt, or retry.

### 9.2 `delivery_assignments`

Fields: UUID `id`; `task_id` FK; `business_id` FK; `actor_subject_type`; `actor_user_id` nullable FK; `provider_id` nullable FK; `provider_subject_id` nullable FK; `is_primary`; status; creator; lifecycle timestamps; reason; `predecessor_assignment_id` self-FK; version; timestamps.

Subject XOR constraint:

```text
INTERNAL_USER -> actor_user_id required; provider fields null
EXTERNAL_PROVIDER -> provider_id and provider_subject_id required; actor_user_id null
```

No `successor_assignment_id` is stored. A successor is queried by `predecessor_assignment_id`. Partial unique index:

```text
UNIQUE (task_id)
WHERE is_primary = TRUE
AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED')
```

This enforces allocation/cardinality, not operational access. Only `ACCEPTED` grants ordinary task/order access.

A separate authoritative uniqueness constraint/index enforces at most one execution-authorized assignment:

```text
UNIQUE (task_id)
WHERE status = 'ACCEPTED'
```

The database constraint is complemented by a transaction rule: every assignment state transition locks the task and all current assignment rows, rejects an `ASSIGNED -> ACCEPTED` transition when another `ACCEPTED` row exists, and closes/revokes the predecessor before inserting or accepting a successor. `PROPOSED` and `ASSIGNED` never grant execution authority. Reassignment cannot commit an accepted successor while the predecessor remains accepted.

### 9.3 `delivery_attempts`

Fields: UUID `id`; task/assignment/business FKs; actor snapshot; positive unique attempt number per task; finalized outcome; failure reason; bounded evidence reference; correlation ID; timestamps. Outcomes are exactly `SUCCEEDED`, `FAILED`, `RETURNED`, and `CANCELLED`. Rows are immutable and append-only.

### 9.4 `delivery_command_idempotency`

No existing reusable generic mechanism exists. Add this delivery-scoped entity:

| Field | Requirement |
|---|---|
| `id` | UUID PK |
| `actor_subject_type` | Internal user or external provider subject |
| `actor_user_id` | Nullable FK to `users` |
| `provider_subject_id` | Nullable FK to `delivery_provider_subjects` |
| `command_type` | Bounded delivery command |
| `idempotency_key_hash` | Hash; raw key never stored |
| `task_id`, `assignment_id`, `business_id` | FKs as applicable |
| `request_fingerprint` | Hash of canonical non-secret payload; detects same-key reuse only |
| `replay_command_data` | Bounded, normalized, non-secret JSON required to replay this command; excludes credentials, raw keys, and unrestricted evidence |
| `reservation_owner_token_hash` | Hash of the current owner/recovery claim token; raw token never stored |
| `reservation_version` | Monotonic compare-and-set version for ownership fencing |
| `lease_expires_at` | Required stale-recovery deadline |
| `updated_at` | Required heartbeat/finalization timestamp |
| `status` | `PROCESSING`, `SUCCEEDED`, `FAILED_RETRYABLE`, `FAILED_FINAL` |
| `result_reference` | Task/order/attempt reference |
| `result_payload` | Minimal safe response JSON |
| `created_at`, `completed_at`, `expires_at` | Required timestamps |

Subject XOR is enforced for actor references. The canonical uniqueness scope is:

```text
authenticated subject + command_type + idempotency_key_hash
```

The database enforces one row for each `(actor_subject_type, actor_user_id/provider_subject_id, command_type, idempotency_key_hash)` scope. The subject-type discriminator is part of the invariant: an `INTERNAL_USER` subject and an `EXTERNAL_PROVIDER_SUBJECT` subject using the same textual key remain separate records. This is the authoritative duplicate-prevention mechanism; application lookup alone is insufficient.

Same subject + same command + same key + same fingerprint returns the original result. Same subject + same command + same key + different fingerprint returns `409 IDEMPOTENCY_KEY_REUSED`. Different subject or command type is a separate scope.

The request fingerprint is a canonical hash of every authoritative replay input: target task ID; target assignment ID where applicable; expected task, assignment, and order versions; command parameters; bounded reason/evidence references; and every other command field that affects the result. Actor identity, provider subject, business scope, and authorization context are derived from the authenticated session and persisted references; a client cannot supply them as authority claims.

The authoritative phases are, in order:

1. **Command and non-mutation gate validation:** authenticate the subject, validate DTO shape and bounds, derive the canonical command scope and target references, and evaluate only safety gates that must precede reservation. For `/complete`, a closed `DELIVERY_COMPLETION` gate returns `409 DELIVERY_COMPLETION_NOT_ENABLED` before an idempotency row is created and performs no mutation. Volatile task, assignment, order state, version, and execution-authorization predicates are deliberately deferred.
2. **Idempotency resolution and reservation:** resolve the subject-scoped record using the canonical fingerprint. `SUCCEEDED` replays the stored original safe result; `FAILED_FINAL` replays the stored terminal error; `PROCESSING` returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`; and an existing key with a different fingerprint returns `409 IDEMPOTENCY_KEY_REUSED`. Only when no record exists, after request-identity and pre-reservation non-mutation gate validation, insert the row as `PROCESSING` in a short reservation transaction, including the canonical fingerprint, authoritative target references, bounded `replay_command_data`, an owner-token hash, `reservation_version`, `lease_expires_at`, and `updated_at`. Volatile task, assignment, order state, expected-version, and execution-authorization predicates are revalidated in the mutation transaction after reservation commit, according to the command-specific lock and validation sequence. The unique constraint makes this insert-or-observe atomic. This is deliberately before the domain lock hierarchy.
3. **Reservation commit and visibility:** commit the reservation transaction. Only after this commit may the reservation owner execute. Concurrent requests can now observe the committed row; matching `PROCESSING` requests return `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` and do not acquire mutation authority. A finalized replay does not perform current volatile state/version validation and does not reserve or mutate again; its stored result is authoritative for that idempotency scope.
4. **Domain mutation transaction:** for a new reservation, begin the mutation transaction, revalidate reservation ownership, acquire and validate the command's normal domain locks and operation-specific authorization/state/version predicates in the specified order, execute the command, and finalize the idempotency row in the same transaction as the delivery mutation. The `StartDeliveryTask` command-specific sequence revalidates reservation ownership and execution authorization/expected versions before locking Task then the current/active Assignment. For completion, the transaction includes the Order State Service order transition and tracking effect. A mutation transaction never trusts a client-supplied actor identity or an unverified reservation.
5. **Idempotency finalization:** atomically commit `SUCCEEDED`, `FAILED_RETRYABLE`, or `FAILED_FINAL` with the original safe result/error. Finalization is conditional on the executing owner still holding the reservation: `status = PROCESSING AND reservation_version = owner_version AND reservation_owner_token_hash = owner_token_hash`. The ownership check, domain mutation, required delivery audit, and final idempotency result commit together; a failed ownership check rolls back the mutation transaction.

Reservation ordering and domain lock ordering are separate rules. Idempotency reservation is before `Task -> Assignment -> Order`; domain mutation locks remain `Task -> Assignment -> Order` for existing-task commands.

`PROCESSING` is not a lease-free permission. A row is stale only when `lease_expires_at` has passed, `updated_at` is beyond the documented recovery timeout, and the owning transaction is no longer active. Delivery Service recovery claims it with a compare-and-set on row identity, status, `reservation_version`, and lease, replacing the owner-token hash with a new cryptographically random owner token hash, incrementing `reservation_version`, and establishing a new lease. This is authoritative execution ownership, not merely a lease extension. The owner version and raw owner token are carried into domain execution but only the token hash is persisted. Finalization must atomically satisfy `status = PROCESSING AND reservation_version = owner_version AND reservation_owner_token_hash = owner_token_hash`; if that check fails, the domain mutation transaction rolls back. Recovery therefore fences the old owner: its ownership condition fails after the compare-and-set, it cannot finalize, and its mutation cannot commit. Recovery then uses the persisted authoritative target references and bounded `replay_command_data`, not the fingerprint hash, and reacquires the normal domain locks. If replay data is absent, invalid, or the command is not safely replayable, recovery finalizes `FAILED_FINAL` without executing. Recovery never blindly deletes or releases the row. If the prior domain commit cannot be established safely, recovery fails closed to `FAILED_FINAL` rather than risk duplicate execution. Only the current owner can finalize, so two owners cannot both commit the same command.

`PROCESSING -> SUCCEEDED` stores the original safe response; later matching requests replay it. `PROCESSING -> FAILED_RETRYABLE` stores the retryable error; a later matching request may atomically claim a new execution lease, then rerun the same command under the same fingerprint and scope. It does not execute concurrently with an active owner. `PROCESSING -> FAILED_FINAL` stores the terminal error; later matching requests replay that error and cannot retry under the same key. Delivery Service alone reads/writes these records. Retention is bounded to the replay window; raw evidence and sensitive payloads are not stored.


## 10. Assignment Access Rules

| State | Allocation meaning | Actor access |
|---|---|---|
| `PROPOSED` | Primary allocation exists | Assignment metadata only; no ordinary task/order projection |
| `ASSIGNED` | Actor may respond | Accept/decline only; no operational order/task access |
| `ACCEPTED` | Actor accepted | Task list/detail, order projection, and permitted execution |
| Terminal/history | No active authority | No ordinary access |

Task list/detail/order projection for an assigned actor requires `ACCEPTED`. Accept/decline requires `ASSIGNED`.

Assigned-actor execution operations — `StartDeliveryTask`, actor execution outcomes, execution retry, and delivery completion — require `ACCEPTED` plus the applicable execution-predicate and task-state conditions.

Seller-management retry, return/disposition, cancellation, and reassignment use the Seller Management / Governed Intervention Predicate and do not require the initiating management principal to own an `ACCEPTED` execution assignment unless the individual operation explicitly requires execution ownership.

Governed admin intervention uses its Model A intervention scope and does not require worker assignment ownership.

Management views remain governed by seller policy; admin views remain governed by Model A intervention scope.

## 11. Assignment State Machine

| Current | Action | Initiating surface | Preconditions | Next |
|---|---|---|---|---|
| none | create/propose | Seller management API | Business and target authorization valid; no primary conflict | `PROPOSED` |
| `PROPOSED` | activate | Seller management API | Existing seller policy; task non-terminal | `ASSIGNED` |
| `ASSIGNED` | accept | Assigned actor API | Operation-specific response checks: authenticated assignee, live actor authorization, and current `ASSIGNED` state | `ACCEPTED` |
| `ASSIGNED` | decline | Assigned actor API | Same operation-specific response checks + reason | `DECLINED` |
| `ASSIGNED`/`ACCEPTED` | revoke | Seller management API or admin intervention API | Seller Management / Governed Intervention Predicate + reason | `REVOKED` |
| `ASSIGNED`/`ACCEPTED` | reassign | Seller management API or admin intervention API | Seller Management / Governed Intervention Predicate; successor authorization + reason | `REASSIGNED` |
| `ASSIGNED`/`ACCEPTED` | cancel | Seller management API or admin intervention API | Seller Management / Governed Intervention Predicate + reason | `CANCELLED` |
| active | close | Internal Delivery Service call | Task disposition | `CLOSED` |

No accept-on-behalf operation exists. Admin never calls seller routes.

When a task becomes `COMPLETED`, `RETURNED`, or `CANCELLED`, Delivery Service closes the current operational assignment in the same transaction (`ACCEPTED -> CLOSED`, or the already-recorded revocation/reassignment/cancellation terminal state). A terminal task cannot retain an assignment in `PROPOSED`, `ASSIGNED`, or `ACCEPTED`.

There is one active primary execution assignment per task. The partial unique constraint and transactional state-transition validation together prevent two assignments from simultaneously holding ordinary execution authority. `predecessor_assignment_id` is a single successor chain: a predecessor may have at most one successor, enforced by a unique constraint on non-null predecessor IDs and the reassignment transaction. Branching is not supported.

If an `ACCEPTED` assignment is revoked, reassigned, or cancelled while the task is `IN_PROGRESS`, the assignment immediately loses execution authority, the actor's in-flight command is rejected by the assignment/version check, and the task remains `IN_PROGRESS` until an authorized disposition occurs. The task may temporarily have no active assignment; a successor may be assigned only through the governed reassignment flow. A revoked or suspended capability likewise invalidates authorization immediately, but does not itself silently change task state or restore a prior assignment. A later capability replacement requires an explicit new assignment.

## 12. Task State and `DELIVERY_ATTEMPTED`

Job 2.10 `DELIVERY_ATTEMPTED` is a closed architectural lifecycle transition. Job 2.11 represents it transactionally between `IN_PROGRESS` and the finalized immutable attempt outcome. This is an implementation representation choice, not a change to Job 2.10.

It is not persisted as a task status, not client-visible, and not queryable as a separate state. Within one transaction, the service observes `DELIVERY_ATTEMPTED`, inserts the immutable finalized attempt, and commits the resulting persisted task status. Audit records the finalized outcome. Tests assert resulting persisted task state plus one immutable attempt row.

| Persisted current | Action | Initiating surface | Persisted result | Attempt |
|---|---|---|---|---|
| `NOT_STARTED` | start | Assigned actor API | `IN_PROGRESS` | `TASK_STARTED` audit only |
| `IN_PROGRESS` | success | Assigned actor `/complete` | `COMPLETED` | Immutable `SUCCEEDED` |
| `IN_PROGRESS` | failure | Assigned actor `/outcome` | `FAILED` | Immutable `FAILED` |
| `IN_PROGRESS` | return | Assigned actor `/outcome` | `RETURNED` | Immutable `RETURNED` |
| `IN_PROGRESS` | cancel outcome | Assigned actor `/outcome` | `CANCELLED` | Immutable `CANCELLED` |
| `FAILED` | retry | `RetryFailedDeliveryTask` internal-only; no public retry route; execution retry uses the Assigned Actor Task Execution Predicate; management retry uses the Seller Management / Governed Intervention Predicate | `IN_PROGRESS` | New attempt later; `TASK_RETRIED` audit |
| `FAILED` | return disposition | Authorized seller-management/admin surface; Seller Management / Governed Intervention Predicate | `RETURNED` | Prior attempts immutable; `TASK_RETURNED` audit |
| `FAILED` | cancel disposition | Authorized seller-management/admin surface; Seller Management / Governed Intervention Predicate | `CANCELLED` | Prior attempts immutable; `TASK_CANCELLED` audit |
| `NOT_STARTED`/`IN_PROGRESS`/`FAILED` | task cancellation | Seller management API or admin intervention API; Seller Management / Governed Intervention Predicate | `CANCELLED` | Task audit; attempt only when finalizing an outcome |

The `/outcome` endpoint rejects `SUCCEEDED`; `/complete` is the sole success path.

## 13. Authoritative Task Creation Entry Point

There is exactly one application transition boundary for both approved fulfillment task creation and delivery completion:

```text
Approved application transition boundary
  -> begin one database transaction
  -> Order State Service acquires the actual Order FOR UPDATE lock
  -> reread Order state/version
  -> derive/validate business identity
  -> reread task existence
  -> Delivery Service.createTaskForObligation()
  -> one Delivery Task and task-created audit
  -> COMMIT
```
The Application Transition Boundary is the sole orchestrator and transaction owner for this cross-domain flow. Order State Service owns the actual Order `FOR UPDATE` lock; callers request that lock through its contract rather than issuing a competing raw lock. The boundary invokes Order State Service for order locking, eligibility, approved fulfillment/order transition, and `order_tracking`, then invokes Delivery Service for the delivery task operation. Order State Service and Delivery Service do not call each other; there is no literal service dependency cycle. No other application path may create a delivery task. The only delivery-task trigger is `POST /api/admin/orders/:id/logistics` with `action = pickup_request`. Eligible source states are `PENDING`, `PAYMENT_HELD`, `CONFIRMED`, and `PROCESSING`; the successful eligible transition is to `SHIPPED`.
No public task-creation endpoint exists. Order State Service remains the global order-state owner; Delivery Service remains the delivery task/assignment/attempt and delivery-idempotency owner. The same boundary coordinates completion: it invokes Delivery Service for delivery authorization/task mutation and Order State Service for the approved global order transition and tracking effect within the same transaction.
Neither domain service starts or commits a nested transaction for this workflow. The application transition boundary owns `BEGIN`, `COMMIT`, and rollback; both services participate through the shared transaction context. A service failure rolls back the entire order transition, delivery-obligation validation, task insertion, and task-created audit together.
Before insertion, that authoritative transaction must verify: (1) an approved delivery obligation exists; (2) the order exists; (3) the order is locked by Order State Service `FOR UPDATE` in this shared transaction; (4) business identity was derived and snapshotted under `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` and the immutable `order_items.business_id` binding is present for every item; (5) the business is supported for delivery; (6) the multi-seller policy permits task creation; (7) a server-derived obligation key exists; and (8) no existing task satisfies the obligation. Task creation remains fail-closed if any item identity is null, ambiguous, or unsupported. Historical orders without authoritative proof remain unresolved.
Prerequisites: approved `pickup_request` transition identifies a delivery obligation; order exists and is locked through Order State Service; order has one supported seller business from immutable `order_items.business_id`; order is not already assigned a task; `MULTI_SELLER_DELIVERY` is open or the order is single-business; obligation key is derived server-side as `standard_delivery`.
The task uniqueness invariant is `UNIQUE(order_id, obligation_key)`, enforced by a database unique constraint/index. `business_id` is used for identity/comparison and never replaces that uniqueness key. An existing task for that order and obligation key is returned when the server-derived obligation data, including business identity, is identical. Conflicting obligation data fails closed; it never creates a second task or silently changes the existing task. Task-creation fingerprint inputs are the canonical server-derived business ID, order ID, obligation key, approved transition type/version, and delivery-obligation data. Client-controlled actor identity, business ID, order ID, and obligation key are excluded and cannot manufacture or alter the obligation. This internal path is delivery-obligation uniqueness, not actor idempotency: it does not create a third actor subject type or a row in the actor-subject idempotency schema.
Delivery Service validates business/order ownership, supported order condition, uniqueness, and gate status; inserts one task and task-created audit in the same authoritative fulfillment transaction. Concurrent attempts for the same `(order_id, obligation_key)` serialize on the unique constraint: the first inserts, the loser reloads and returns the existing task only if all server-derived obligation fields match; conflicting data fails closed. No task is created per assignment, actor, retry, or attempt.
`createTaskForObligation()` is the sole application-level creation entry point. There is no `POST /api/delivery/tasks`; no client-supplied arbitrary `business_id`, `order_id`, or obligation key is accepted. Assignment creation, retry, attempt creation, seller management, admin intervention, external-provider APIs, and the delivery execution surface cannot create tasks. Seller management may manage an existing task but is not a task factory. No task is created per assignment, actor, retry, or attempt.

This directly implements Job 2.10’s one-task-per-delivery-obligation invariant.

## 14. Delivery Service Design

Delivery Service owns command validation, subject-scoped command idempotency, assignment/task authorization, task creation from the internal obligation command, assignment/task/attempt writes, and delivery operational audit. The approved application transition boundary invokes it; Delivery Service does not invoke Order State Service.

It does not own global order status, order version/row locks, approved `order_tracking`, QR, escrow, or admin policy.

Order State Service owns order locking, order version, eligibility, approved fulfillment/order transition, and authoritative `order_tracking`. Delivery Service owns delivery-command idempotency, delivery assignment mutations, delivery task mutations, delivery attempt mutations, and delivery operational audit. Delivery Service does not become the owner of global order idempotency or global order state.

## 15. Order State Service Design

Order State Service owns order row locking, order version validation, the `DELIVERY_COMPLETION` gate, global order transition, committed transition result, approved `order_tracking`, and post-commit notifications. It does not read/write `delivery_command_idempotency` and does not own delivery command replay behavior.

## 16. Completion and API Authority

### Resolved completion eligibility

Delivery-originated completion is valid only when all predicates hold in one transaction:

```text
task.status = IN_PROGRESS
AND assignment.status = ACCEPTED
AND authenticated subject owns that assignment
AND capability/provider authorization is active
AND order.status IN (SHIPPED, OUT_FOR_DELIVERY)
AND order is not cancelled, disputed, refunded, or already terminal
AND task.order_id and task.business_id match the locked order and derived obligation
AND one new immutable SUCCEEDED attempt can be persisted with its evidence manifest
```

`ACCEPTED -> COMPLETED` is rejected; the actor must start the task first. `ASSIGNED` and all other task states cannot complete. `HANDOVER_VERIFIED` is not required and is never produced by delivery completion. An already `DELIVERED` order with an incomplete task is a task/order integrity conflict and fails closed; it is not converted into a successful attempt. A cancelled, disputed, refunded, or otherwise ineligible order returns a deterministic conflict and performs no mutation. Completion has no direct financial side effect: escrow may observe the committed order state through its existing authority, but Delivery Service does not release, refund, freeze, or adjust funds. Completion is execution-only under the Assigned Actor Task Execution Predicate: Owner/Manager seller-management authority does not become completion authority, and governed admin intervention is not an alternate delivery-completion mechanism; only the assigned execution actor can perform ordinary delivery completion.

The three existing administrative writers are separate Governed Model A legacy corrections, not delivery-originated completion. Writer A is the fulfillment admin route; Writer B is seller-wins dispute resolution; Writer C is the authenticated, dispute-permissioned `PATCH /api/admin/disputes/:id` status mutation. Each may set `DELIVERED` only for an order with no Job 2.11 Delivery Task, with a mandatory bounded reason and administrative/dispute audit attribution. Each must reject any task state, including `NOT_STARTED`, `IN_PROGRESS`, `FAILED`, or terminal tasks. None may create a task, assignment, attempt, evidence, delivery idempotency record, or direct delivery escrow effect; none may complete a task or invoke delivery completion. Writer C's current implementation lacks the reason/task/audit guards and therefore remains a required runtime correction before this contract is enabled. These routes remain unavailable to seller and delivery-actor identities.

Canonical success flow:

```text
POST /api/delivery/tasks/:id/complete
  -> application transition boundary
  -> committed Delivery Service subject-scoped idempotency reservation
  -> Task lock
  -> Assignment lock
  -> Order State Service Order lock/version/eligibility
  -> immutable SUCCEEDED attempt
  -> task COMPLETED
  -> Order State Service approved DELIVERED + order_tracking
  -> delivery audit
  -> commit
```

The application transition boundary coordinates these sibling calls; Delivery Service does not call Order State Service, and Order State Service does not call Delivery Service. Completion mutates the existing task only and cannot create a task or bypass `createTaskForObligation()`.

Same subject/command/key while `PROCESSING` returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`. A matching `SUCCEEDED` or `FAILED_FINAL` record is resolved and replayed before current task, assignment, order, or version validation; the stored result/error is authoritative and no mutation reruns. Different fingerprint returns `409 IDEMPOTENCY_KEY_REUSED`. No other API can initiate delivery-originated `DELIVERED`; the narrowly bounded legacy admin correction described above is not a delivery completion and cannot operate on a Job 2.11 task.

Until the `DELIVERY_COMPLETION` gate opens, `/complete` returns `409 DELIVERY_COMPLETION_NOT_ENABLED` and does not mutate task, attempt, order, tracking, escrow, or a successful idempotency result.

## 17. Tracking Integration

Delivery Service writes task/assignment/attempt operational audit only. Order State Service writes the approved `order_tracking` effect for a committed global order transition. Delivery Service never duplicates that milestone. Socket.IO emits only after commit.

## 18. QR Handover Boundary

Existing buyer-only signed, expiring, one-time QR generation and verification remain unchanged. Delivery completion is not `HANDOVER_VERIFIED`; delivery actors cannot mint, consume, verify, or bypass QR.

## 19. Escrow/Finance Boundary

Delivery Service cannot mutate wallet, escrow, ledger, settlement, refund, freeze, adjustment, or dispute state. Existing finance logic may observe a committed eligible order state. Delivery completion does not directly release escrow.

## 20. Seller Portal, Execution, and Admin Surfaces

Seller management APIs are business-scoped. Capability mutation is owner-only; profile, assignment, history, and disposition operations use their separately encoded seller policy. Staff executes accepted assigned work only by default.

Assigned actors discover work through `GET /api/delivery/assignments` and `GET /api/delivery/assignments/:id`, which expose only assignment ID, task ID, business display name, bounded dispatch/profile metadata, assignment status, and response deadline/reason needed to accept or decline. These endpoints do not expose ordinary order data before acceptance.

Seller management reads use `GET /api/seller/delivery/tasks` and `GET /api/seller/delivery/tasks/:taskId`, scoped to the server-derived active business. Canonical seller-management mutation routes are enumerated in the API matrix (Section 21); no client-supplied business ID establishes scope.

Delivery profiles are seller-management HTTP resources under `/api/seller/delivery/profiles`; Delivery Service remains the domain owner. Profile CRUD is business-scoped and audited, and profile existence never grants capability, provider authorization, assignment, or execution authority.

External provider records, relationships, subjects, and authorizations are provisioned only by governed admin provisioning, seller management where an explicit seller policy grants it, or migration/seed. Until `EXTERNAL_PROVIDER_AUTHENTICATION` opens, they may remain intentionally unavailable for execution. No uncontrolled public provider-provisioning API exists.

Assigned actors use operation-specific subject/state checks to accept or decline their own `ASSIGNED` offer, then use the Assigned Actor Task Execution Predicate for execution of their accepted assignment. The response checks are not a third predicate class or independent authority. Seller-management and governed admin operations use the Seller Management / Governed Intervention Predicate and do not gain execution authority from it. `PROPOSED` and `ASSIGNED` actors do not receive ordinary order projections.

Admin uses only:

```text
POST /api/admin/delivery/interventions
```

It requires active admin identity, active `admin_assignments`, `FULFILLMENT_AND_LOGISTICS`, required module/permission, reason, and audit attribution. Admin does not use seller APIs or execute as a worker.

Seller management is limited to the existing seller capability-management policy and business scope. Owner may perform capability mutation; Manager and Staff may not grant, suspend, revoke, or restore capability. Manager assignment/profile/disposition authority must be separately encoded per operation; no role inference grants it. Staff may execute accepted work but has no management authority merely from that access. The seller-management HTTP surface is authoritative only for the explicitly defined seller-management operations. Failed-task retry is excluded from the seller-management HTTP surface. Retry is performed exclusively through the internal `RetryFailedDeliveryTask` application/domain command; the authorization predicate is selected by the initiating authority context — the Assigned Actor Task Execution Predicate for the assigned actor's execution retry, or the Seller Management / Governed Intervention Predicate for an Owner/authorized Manager management retry that seller policy explicitly grants. The internal command may be shared by both contexts, but management retry does not require the initiating manager to own an `ACCEPTED` execution assignment.

| Operation | Required state and authority | Result | Authoritative surface and audit |
|---|---|---|---|
| Assignment creation/proposal | Existing task, non-terminal; Owner/authorized Manager; Seller Management / Governed Intervention Predicate | `PROPOSED` | Seller management HTTP; `ASSIGNMENT_CREATED` |
| Assignment activation | `PROPOSED`; Owner/authorized Manager; Seller Management / Governed Intervention Predicate | `ASSIGNED` | Seller management HTTP; `ASSIGNMENT_ACTIVATED` |
| Assignment revocation | `ASSIGNED` or `ACCEPTED`, reason required; Owner/authorized Manager; Seller Management / Governed Intervention Predicate | `REVOKED` | Seller management HTTP; `ASSIGNMENT_REVOKED` |
| Reassignment | Active assignment, authorized successor, reason required; Owner/authorized Manager; Seller Management / Governed Intervention Predicate | predecessor history plus new assignment | Seller management HTTP; `ASSIGNMENT_REASSIGNED` |
| Failed-task retry | `FAILED`; Owner/authorized Manager only when policy grants it; Seller Management / Governed Intervention Predicate (management retry; no assignment-ownership requirement) | `IN_PROGRESS`, same task and obligation | Internal `RetryFailedDeliveryTask` application/domain command only; `TASK_RETRIED` |
| Failed-task return disposition | `FAILED`, reason required; Owner/authorized Manager only when policy grants it; Seller Management / Governed Intervention Predicate | `RETURNED` | Seller management HTTP or internal Delivery Service domain command; `TASK_RETURNED` |
| Task cancellation | `NOT_STARTED`, `IN_PROGRESS`, or `FAILED`, reason required; Owner/authorized Manager only when policy grants it; Seller Management / Governed Intervention Predicate | `CANCELLED` | Seller management HTTP or internal Delivery Service domain command; `TASK_CANCELLED` |

Admin intervention through `POST /api/admin/delivery/interventions` may perform only explicitly approved Model A operations, including reassignment, cancellation, return/disposition, and exceptional recovery. It must revalidate delivery invariants, assignment subject binding, task ownership, order-state authority, QR restrictions, escrow restrictions, and audit requirements. It is never a generic delivery command tunnel and never creates a task. Admin intervention uses the Seller Management / Governed Intervention Predicate with Governed Model A scope; it does not require the worker's assignment ownership and is never performed as the worker.

Retry is `FAILED -> IN_PROGRESS` on an existing task. It does not create a task or assignment, and no new attempt is created at retry initiation. The next execution creates one new immutable attempt with the next attempt number; task identity, obligation key, and prior attempts remain unchanged. Return disposition is not an attempt: it validates `FAILED`, preserves immutable attempts, transitions to `RETURNED`, closes any operational assignment, and writes disposition audit. Actor execution cancellation is only `IN_PROGRESS -> CANCELLED` through `/outcome`, requires the assigned actor's live execution predicate, finalizes an immutable `CANCELLED` attempt, closes the assignment, and audits the execution outcome. Seller management cancellation is permitted from `NOT_STARTED`, `IN_PROGRESS`, or `FAILED` only under seller policy; it revokes/reassigns an active assignment first, closes it, transitions the task to `CANCELLED`, and audits the disposition. Admin cancellation is exceptional Model A intervention with the same state and assignment effects plus governance reason/audit. None directly mutates global order state; any order effect is an approved Order State Service operation. Stale or reassigned actors are rejected by assignment/version checks and cannot continue execution. Execution retry requires `task.status = FAILED`, a valid active assignment owned by the authenticated actor, live execution authorization, matching expected task/assignment versions, and idempotency. Management retry enforces the same task-state, version, and idempotency conditions under the Seller Management / Governed Intervention Predicate, does not require the management actor to own the assignment, must preserve the actual assignment subject, task identity, business identity, prior attempts, and audit provenance, and must not impersonate the assigned delivery actor. Selecting a predicate does not change the canonical idempotency scope (authenticated subject + command type + idempotency key); a management retry and an assigned-actor retry remain separate subject-scoped authorization contexts, and management initiation never transforms the management actor into the execution actor.

## 21. API Matrix

| Method | Route | Actor | Purpose | Authorization | Idempotency |
|---|---|---|---|---|---|
| `GET` | `/api/seller/delivery/capabilities` | Owner/Manager policy | List capabilities | Seller management | N/A |
| `POST` | `/api/seller/delivery/capabilities` | Owner only | `GrantDeliveryCapability`: create capability | Owner-only capability policy | Delivery record |
| `POST` | `/api/seller/delivery/capabilities/:id/suspend` | Owner only | `SuspendDeliveryCapability`: `ACTIVE -> SUSPENDED` | Owner-only capability policy | Delivery record |
| `POST` | `/api/seller/delivery/capabilities/:id/restore` | Owner only | `RestoreDeliveryCapability`: `SUSPENDED -> ACTIVE` on the same record | Owner-only capability policy; never restores an assignment | Delivery record |
| `POST` | `/api/seller/delivery/capabilities/:id/revoke` | Owner only | `RevokeDeliveryCapability`: `ACTIVE`/`SUSPENDED -> REVOKED`; terminal | Owner-only capability policy; revoked cannot be restored | Delivery record |
| `GET` | `/api/seller/delivery/profiles` | Owner/Manager policy | List business delivery profiles | Seller management | N/A |
| `POST` | `/api/seller/delivery/profiles` | Owner/Manager policy | Create delivery profile metadata | Seller management; profile never grants authorization | Delivery record |
| `PATCH` | `/api/seller/delivery/profiles/:id` | Owner/Manager policy | Update delivery profile metadata | Seller management; profile never grants authorization | Delivery record |
| `POST` | `/api/seller/delivery/tasks/:taskId/assignments` | Owner/authorized Manager | `ProposeAssignment`: create/propose assignment | Seller Management / Governed Intervention Predicate (seller policy) | Delivery record |
| `POST` | `/api/seller/delivery/assignments/:assignmentId/activate` | Owner/authorized Manager | `ActivateAssignment`: `PROPOSED -> ASSIGNED` | Seller Management / Governed Intervention Predicate (seller policy) | Delivery record |
| `GET` | `/api/delivery/assignments` | Assigned actor | Discover own assignment offers | Authenticated subject; response metadata only | N/A |
| `GET` | `/api/delivery/assignments/:id` | Assigned actor | Read own assignment offer | Authenticated subject; response metadata only | N/A |
| `POST` | `/api/delivery/tasks/:id/accept` | Assigned actor | `AcceptDeliveryAssignment` | Operation-specific response checks: authenticated assignee, live actor authorization, current `ASSIGNED` state | Delivery record |
| `POST` | `/api/delivery/tasks/:id/decline` | Assigned actor | `DeclineDeliveryAssignment`; reason required | Same operation-specific response checks | Delivery record |
| `POST` | `/api/seller/delivery/assignments/:assignmentId/revoke` | Seller management | `RevokeAssignment` | Seller Management / Governed Intervention Predicate (seller policy only) | Delivery record |
| `POST` | `/api/seller/delivery/tasks/:taskId/reassign` | Seller management | `ReassignAssignment`: predecessor `REASSIGNED` plus exactly one successor | Seller Management / Governed Intervention Predicate (seller policy only) | Delivery record |
| internal | `CloseAssignment` (internal-only command from the terminal task transition; no standalone route) | Delivery Service/system transition | Close the active assignment in the owning terminal transaction | Task terminal; assignment locked; versions match | Delivery record |
| internal | `CreateSuccessorAssignment` (internal subcommand of `ReassignAssignment`; no standalone route) | Owner/authorized Manager via the `ReassignAssignment` context | Create exactly one successor linked to the locked predecessor | Parent reassignment checks pass; unique predecessor successor | Delivery record |
| `GET` | `/api/delivery/tasks` | Assigned actor | List accepted tasks | Assigned Actor Task Execution Predicate | N/A |
| `GET` | `/api/delivery/tasks/:id` | Assigned actor | Task/order projection | Assigned Actor Task Execution Predicate | N/A |
| `POST` | `/api/delivery/tasks/:id/start` | Assigned actor | Start | Assigned Actor Task Execution Predicate | Delivery record |
| `POST` | `/api/delivery/tasks/:id/outcome` | Assigned actor | Execution outcome: `IN_PROGRESS -> FAILED`, `RETURNED`, or `CANCELLED` | Assigned Actor Task Execution Predicate | Delivery record |
| internal | `RetryFailedDeliveryTask` (internal application-boundary command only; no public HTTP route) | Assigned actor | Execution retry of own `FAILED` task | Assigned Actor Task Execution Predicate | Delivery record |
| internal | `RetryFailedDeliveryTask` (internal application-boundary command only; no public HTTP route) | Owner/authorized Manager | Management retry of existing `FAILED` task | Seller Management / Governed Intervention Predicate (management retry; seller policy only when explicitly granted) | Delivery record |
| `POST` | `/api/seller/delivery/tasks/:taskId/return` | Owner/authorized Manager | Management disposition: `FAILED -> RETURNED` | Seller Management / Governed Intervention Predicate (seller policy) | Delivery record |
| `POST` | `/api/seller/delivery/tasks/:taskId/cancel` | Owner/authorized Manager | `CancelDeliveryTask`: cancel permitted task state; closes/revokes the assignment first | Seller Management / Governed Intervention Predicate (seller policy) | Delivery record |
| `POST` | `/api/delivery/tasks/:id/complete` | Assigned actor only | Successful completion | Assigned Actor Task Execution Predicate + `DELIVERY_COMPLETION` gate | Delivery record |
| `GET` | `/api/seller/delivery/tasks` | Owner/Manager policy | List business delivery tasks (server-derived business scope) | Seller management | N/A |
| `GET` | `/api/seller/delivery/tasks/:taskId` | Owner/Manager policy | Business task detail and state/version projection | Seller management | N/A |
| `GET` | `/api/seller/delivery/history` | Owner/Manager policy | Business history | Seller management | N/A |
| `GET` | `/api/delivery/evidence/:evidenceId` | Provider / seller-owner / governed admin (scoped) | Scoped evidence retrieval; one-object opaque retrieval token where object retrieval is required | Provider own accepted assignment; seller-owner authorized business; governed Model A intervention scope | N/A |
| `GET` | `/api/orders/:orderId/delivery/evidence-summary` | Buyer (bounded projection) | Allowlisted evidence metadata summary; no object locator | Buyer order authority; bounded projection only | N/A |
| `POST` | `/api/admin/delivery/interventions` | Governed admin | Explicitly authorized reassignment, cancellation, return/disposition, or recovery | Seller Management / Governed Intervention Predicate with Governed Model A scope | Delivery record |

No public task-creation route exists. `POST /api/delivery/tasks` is rejected/not registered. Task creation is internal to the approved application transition boundary. `/outcome` does not accept `SUCCEEDED`. Internal Delivery Service domain commands are used only where the matrix identifies an internal disposition or task-creation boundary; they are not alternate public creation paths. Completion mutates an existing task and cannot act as a task factory.

## 22. DTO and Privacy Specification

Task DTO exposes persisted task state, query-derived active assignment for authorized callers, version, and last finalized attempt. Attempt DTO exposes only finalized outcomes. Completion/outcome requests contain expected versions, idempotency key, bounded evidence/reason, and correlation ID; actor identity is session-derived.

Assigned projections exclude payment, wallet, escrow, settlement, full buyer email, unnecessary PII, unrelated seller data, and dispute internals.

### Evidence Retrieval Surface

Evidence retrieval has four scoped operations: provider own accepted assignment, seller-owner authorized-business evidence, governed admin evidence, and bounded buyer projection. Provider/seller/admin use authenticated `GET /api/delivery/evidence/:evidenceId` or their governed seller/admin surface; buyers receive only `GET /api/orders/:orderId/delivery/evidence-summary`, which returns an allowlisted metadata projection and no object locator. Raw objects are never publicly addressable. Where object retrieval is needed, the API issues a one-object opaque retrieval token valid for 60 seconds and one redemption, bound to actor, task, assignment/business scope, and evidence ID. Redemption is proxied through the application, reauthorizes current scope, writes an access-audit event, then streams the private object; reusable storage URLs are never exposed. Denials return `403 EVIDENCE_ACCESS_DENIED` or `404 EVIDENCE_NOT_FOUND` without revealing cross-scope existence. Responses omit object keys, raw credentials, QR, GPS, payment, full address, and unrelated evidence. Evidence visibility is never broadened by this contract.

## 23. Authorization Matrix

| Operation | Internal actor | External courier | Owner | Manager | Staff | Admin |
|---|---|---|---|---|---|---|
| Accept/decline | Own `ASSIGNED` offer; operation-specific subject/state checks | Own `ASSIGNED` offer; operation-specific subject/state checks | Only if assigned | Only if assigned | Only if assigned | Never ordinary |
| Task/order projection | Own `ACCEPTED` | Own `ACCEPTED` | Existing management scope | Existing management scope | Own `ACCEPTED` | Intervention scope only |
| Start | Own accepted assignment (Assigned Actor Task Execution Predicate) | Own accepted assignment | No execution authority merely from management role | No execution authority merely from management role | Own accepted assignment | Intervention only |
| Actor outcome | Own accepted assignment | Own accepted assignment | No arbitrary execution outcome | No arbitrary execution outcome | Own accepted assignment | Intervention only |
| Execution retry | Own accepted assignment | Own accepted assignment | Not via the execution predicate | Not via the execution predicate | Own accepted assignment | Not ordinary execution |
| Management retry | N/A | N/A | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | No management authority | Governed Model A intervention scope when explicitly granted |
| Return disposition | N/A | N/A | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | No | Governed Model A intervention scope |
| Cancellation disposition | N/A | N/A | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | No | Governed Model A intervention scope |
| Reassignment | N/A | N/A | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | Seller Management / Governed Intervention Predicate when seller policy explicitly grants it | No by default | Governed Model A intervention scope |
| Complete | Own accepted assignment + `DELIVERY_COMPLETION` gate | Own accepted assignment + `DELIVERY_COMPLETION` gate | Not from management role alone | Not from management role alone | Own accepted assignment + gate | Never ordinary |
| Assignment management | No | No | Existing seller authority | Existing seller authority only | No by default | Dedicated intervention only |
| Task creation | No | No | No public API | No public API | No | Internal governed transition only |
| Finance/QR/order direct mutation | Never | Never | Never through delivery APIs | Never through delivery APIs | Never | Separate existing authority |

Role membership alone never creates an execution assignment or substitutes for assignment ownership. Management/intervention authority is never inferred from an accepted delivery assignment; an accepted delivery assignment never grants management authority; and completion remains execution-only.

## 24. Error Matrix

| Condition | Error | Safe response | Retryable |
|---|---|---|---|
| `PROPOSED`/`ASSIGNED` actor requests order projection | `403 ASSIGNMENT_NOT_OPERATIONAL` | Accept the assignment before operational access | No |
| Assignment response with non-`ASSIGNED` state | `409 INVALID_ASSIGNMENT_STATE` | Assignment response is no longer available | No |
| Task command with non-`ACCEPTED` state | `403 ASSIGNMENT_NOT_OPERATIONAL` | Accept the assignment before execution | No |
| Same subject/key/fingerprint while `PROCESSING` | `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` | The original request is still processing | Retry later |
| Same subject/key with finalized result but changed volatile state/version | Stored `SUCCEEDED` or `FAILED_FINAL` result | Replay stored result; do not rerun volatile validation or mutation | No |
| Same subject/command/key/different fingerprint | `409 IDEMPOTENCY_KEY_REUSED` | This command key was already used | No |
| Different subject or command type | Separate idempotency scope | No collision claim | As normal |
| Completion gate closed | `409 DELIVERY_COMPLETION_NOT_ENABLED` | Delivery completion is not enabled | No until gate opens |
| Multi-seller task creation | `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` | Supported fulfillment handling is required | No until policy opens |
| Inactive capability/provider | `403 AUTHORIZATION_REVOKED` | Delivery authorization is no longer active | After restoration/new auth |
| Admin on seller route | `403 SELLER_SCOPE_REQUIRED` | Seller management context required | No |
| Seller on admin route | `403 ADMIN_INTERVENTION_REQUIRED` | Governed admin intervention required | No |
| Stale/reassigned command | `409 STALE_ASSIGNMENT` | Refresh before retrying | Yes after refresh |
| Lost reservation ownership during finalization | `409 IDEMPOTENCY_RESERVATION_LOST` internally; mutation transaction rolls back | Recovery owner or later retry resolves the record | Yes only through safe recovery |

## 25. Audit Design

Delivery Service records capability, assignment, task, immutable attempt, command-idempotency, authorization-denial, stale, duplicate, and seller disposition events. Lifecycle audit must distinguish `ASSIGNMENT_CREATED`, `ASSIGNMENT_ACTIVATED`, `ASSIGNMENT_ACCEPTED`, `ASSIGNMENT_DECLINED`, `ASSIGNMENT_REVOKED`, `ASSIGNMENT_REASSIGNED`, `TASK_STARTED`, `TASK_COMPLETED`, `TASK_FAILED`, `TASK_RETURNED`, `TASK_CANCELLED`, `TASK_RETRIED`, and `ADMIN_INTERVENTION`. Order State Service records global order transition and approved tracking. Security, order tracking, financial, and case audit remain separate.

Audit contains subject type/reference, business, task, assignment, order, command type, idempotency key hash, fingerprint hash, prior/result state, reason, bounded evidence reference, correlation ID, timestamp, and admin governance context where applicable. `TASK_STARTED` is separate from finalized attempt outcomes. Audit preserves the initiating subject and authority class separately from the delivery assignment subject; a management retry or intervention records the initiating principal's authority class but never rewrites the delivery assignment subject, which remains the actual assignment subject.

## 26. Transaction and Concurrency Design

Existing-task commands use this hierarchy:

```text
Task
-> current/active Assignment(s)
-> Order
-> dependent side effects
```

Idempotency reservation is not a level in this hierarchy. Every idempotent mutation first completes and commits the subject-scoped reservation phase, then begins the domain mutation transaction and acquires `Task -> current/active Assignment(s) -> Order` as applicable. Audit and final idempotency update occur within the mutation transaction after the required domain locks.

Task creation is the deliberate pre-task exception because no Task row exists to lock:

```text
Order
-> delivery-obligation validation
-> task uniqueness check
-> Task insertion
```

This is not an accidental inconsistency. The approved fulfillment/order transition, order lock, obligation establishment and validation, uniqueness validation, task insertion, and delivery task-creation audit all belong to one transaction. A transaction failure cannot leave task creation as an independently committed side effect.

Every command skips unused levels but never acquires a later required lock first.

| Operation | Transaction |
|---|---|
| Task creation | The application transition boundary begins one transaction, invokes Order State Service to lock/approve the order transition, then invokes `Delivery Service.createTaskForObligation()`; Delivery Service checks supported business, multi-seller gate, server-derived obligation key, and database uniqueness, inserts task and creation audit. Neither service begins a nested committing transaction. No public command path. |
| Assignment creation | Commit idempotency reservation first; then lock Task; active assignments; Order if required; then assignment and final idempotency/audit. |
| Accept/decline/revoke/reassign | Commit idempotency reservation first; then lock Task; current assignment(s); Order only if required; then assignment and final idempotency/audit. |
| Start | Commit idempotency reservation first; then begin the domain mutation transaction, revalidate reservation ownership and execution authorization/version, lock Task, lock the current/active Assignment, transition `NOT_STARTED -> IN_PROGRESS`, write `TASK_STARTED` audit, finalize idempotency conditionally under the owner/version fencing predicate, and commit. |
| Finalized failure/return/cancel | Commit idempotency reservation first; then lock Task; current assignment; Order only for approved order effect; then immutable attempt and final idempotency/audit. |
| Retry | Commit idempotency reservation first; then lock Task; current assignment; then final idempotency/audit; no new task. |
| Completion | The application transition boundary commits the reservation first, then Delivery Service locks Task and Assignment; Order State Service locks/validates Order and performs the approved transition/tracking; Delivery Service inserts immutable success attempt, completes task, finalizes idempotency, audits, and commits. |
| Admin intervention | Same hierarchy after Model A revalidation. |

For idempotency, Delivery Service atomically reserves its scoped record before required domain locks and commits that reservation before mutation begins. A matching `PROCESSING` row returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`; it never starts a second mutation. Only the successful reservation owner or a safely claimed recovery owner may execute and finalize the mutation. Only Delivery Service owns these records. Only Order State Service writes approved `order_tracking`.

## 27. Security Threat Model

Cross-business access uses live membership/provider, capability, assignment, task, and order joins for new execution. Assignment response, assigned-actor task execution, and seller-management/governed intervention use separate predicates; management/intervention authority is never inferred from an accepted delivery assignment. Subject-scoped idempotency resolves finalized replay before volatile state/version checks and prevents duplicate same-scope mutation without claiming global collisions. Forged actors and business IDs are ignored. `PROCESSING` replay cannot duplicate mutation. Proposed/assigned actors cannot access ordinary order data. Provider/profile FKs prevent ambiguous subject references. Client claims are never authoritative. QR and escrow remain separate.

## 28. Test Strategy

| Area | Scenario | Expected result | Layer |
|---|---|---|---|
| Idempotency | Same subject/command/key/fingerprint after volatile state changed | Original stored result; no current state/version rejection or mutation rerun | Service/integration |
| Idempotency | Same subject/command/key/different fingerprint | `409 IDEMPOTENCY_KEY_REUSED` | Service/integration |
| Idempotency | Same key while `PROCESSING` | `409 IDEMPOTENCY_REQUEST_IN_PROGRESS`; no duplicate mutation | Concurrency |
| Idempotency | Stale `PROCESSING` with replay data | Compare-and-set claim fences old owner; reacquire locks; deterministic finalization | Recovery/integration |
| Idempotency | Stale `PROCESSING` without safe replay data | `FAILED_FINAL`; no mutation attempt | Recovery |
| Idempotency | Old owner finalizes after recovery claim | Ownership predicate fails; domain mutation rolls back; old owner cannot commit | Concurrency/recovery |
| Idempotency | Different subject or command type | Separate scope; no claimed global collision | Unit |
| Authorization | Accept/decline from `ASSIGNED` | Allowed only for own assignment | API/security |
| Authorization | Task command from `ASSIGNED` | Rejected | API/security |
| Authorization | Task command from `ACCEPTED` | State-specific behavior | Integration |
| Assignment concurrency | Two assignments attempt `ACCEPTED` concurrently | Database uniqueness and locked transition permit only one; loser is rejected | Concurrency/DB |
| Task creation | Approved internal fulfillment transition | One task, same transaction, audit | Integration |
| Task creation | Public task-create attempt | No route / rejected | API |
| Task creation | Duplicate obligation | Existing task returned; no second task | DB/service |
| Attempts | Start then outcome | Start audit; one immutable final attempt | Service/DB |
| Attempts | Retry | New attempt; prior unchanged | Integration |
| `DELIVERY_ATTEMPTED` | Assert representation | No persisted intermediate; resulting task/outcome persisted | DB/service |
| APIs | `/outcome` with `SUCCEEDED` | Validation error | API |
| APIs | `/complete` | Sole success path; gate error until enabled | API/integration |
| Tracking | Completion | One Order State tracking effect; no Delivery duplicate | Integration |
| Provider/profile | Internal/external XOR | FK and check constraints reject invalid references | DB |
| Gates | Multi-seller and completion | Explicit fail-closed errors/no mutation | Integration |
| Regression | Buyer, seller, admin, order, QR, escrow, dispute, auth | Existing behavior intact | Full regression |

## 29. Migration and Rollout Strategy

Additive persistence includes capabilities, profiles, provider records, tasks, assignments, attempts, delivery audit, and `delivery_command_idempotency`. Existing order, QR, escrow, and admin records are not altered by this specification.

Infrastructure may be deployed before gates: internal task creation, assignment/task lifecycle, immutable attempts, audit, scoped idempotency, fail-closed completion, and multi-seller rejection. Completion opens only after `DELIVERY_COMPLETION` is decided/encoded/tested. Multi-seller creation opens only after `MULTI_SELLER_DELIVERY` is decided/tested. External execution opens only after authentication. Capability mutations open only after seller-policy mapping.

Existing courier metadata is not converted into worker identity. In-flight orders remain under existing admin handling until a reviewed backfill policy exists. Rollback disables delivery commands without deleting immutable history.

## 30. Observability

Use existing logging conventions with correlation ID, task, assignment, order, business, subject type, command type, idempotency scope/result, transition, lock result, error code, and latency. Do not log raw keys, QR payloads, tokens, payment data, full addresses, or unmasked PII.

Monitor `PROCESSING` conflicts, finalized replay, key reuse, reservation-ownership loss, recovery claims, authorization denial, proposed-access denial, task-creation duplicates, completion-gate rejection, multi-seller rejection, stale versions, races, deadlocks, task/order mismatch, and admin intervention. Socket.IO is post-commit only.

### Resolved policy decisions

**Seller capability management.** Only an active `OWNER` membership may create, suspend, revoke, or restore a delivery capability for that owner's business. `MANAGER` and `STAFF` are denied capability mutation unless a later explicit policy amendment is approved; no implicit delegation is permitted. The acting owner must remain an active seller member of the same business. Every change records actor, target, prior/new state, reason, and correlation ID. Revocation or suspension immediately invalidates execution authorization: an unassigned worker receives no new assignment; an `ASSIGNED` worker can only decline and cannot accept; an `ACCEPTED` worker loses execution access and requires reassignment; an `IN_PROGRESS` task remains in progress but all commands from that actor fail closed until an authorized disposition or reassignment. Restoring a suspended capability never restores assignment authority.

**Multi-seller orders.** Job 2.11 supports one delivery task for one order only when all order items belong to one seller business. An order containing items from more than one distinct seller business receives no Job 2.11 delivery task, assignment, provider execution, or partial delivery state. It returns `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` at task creation and remains under existing order/admin handling. No seller may fulfill another seller's obligation, and no delivery actor may access another business's items. Partial readiness is not represented by Job 2.11; there is no delivery-originated `DELIVERED` or escrow effect for a multi-seller order. Any future multi-seller model requires a separate architecture decision.

**External provider authentication.** External actors authenticate only through a TrustNest-issued, short-lived provider session bound to one concrete provider subject. The session is issued only after provider relationship and subject authorization, contains a server-derived provider-subject reference and session identifier, is replay-protected and revocable, and is rejected when provider, relationship, subject, authorization, assignment, or session status is inactive. Provider sessions are never seller sessions and cannot select a business or assignment from client input. Provider access is limited to the assigned task projection and accepted-task commands; buyer/payment/escrow/dispute data and unrelated business data are excluded. Until this session mechanism is implemented, `EXTERNAL_PROVIDER_AUTHENTICATION` remains closed and every provider command fails closed.

**Delivery evidence retention.** Evidence consists only of bounded private object references or bounded structured metadata attached to a finalized delivery attempt: evidence kind (`PHOTO`, `SIGNATURE_REFERENCE`, or `NOTE`), storage reference or normalized note, content hash where an object exists, size/type metadata, and capture timestamp. Raw credentials, QR payloads, GPS, full addresses, and unrestricted uploads are prohibited. A successful completion requires at least one valid evidence item and the evidence manifest must persist atomically with the immutable `SUCCEEDED` attempt; unavailable storage or failed manifest persistence rejects completion and commits no task/order/attempt mutation. Evidence is immutable after attempt finalization, retained for 180 days after terminal task disposition, then deleted or cryptographically expired unless a legal hold exists. The assigned actor/provider may submit and view its own attempt evidence; the seller owner and governed admin may view it within business/intervention scope; buyers receive only an approved bounded projection; all access is audited. Evidence retention remains private-storage controlled and does not change QR or escrow authority.

**Business identity (Outcome B).** Apply `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`: Store Hub products use the server-bound `products.business_id` from the locked product row. Only products explicitly marked `product_origin = 'LEGACY_SELLER'` may use the locked row's `products.seller_id` to require exactly one eligible `businesses.seller_account_id` match; `UNRESOLVED` products fail closed and never enter that fallback. Both valid paths validate eligibility and persist the server-derived ID in immutable `order_items.business_id`. Historical items without authoritative proof remain unresolved, and task creation fails closed until every order item's immutable binding exists. Repository, disposable-database, and hosted status are distinguished in the dated implementation/verification updates.

**Task uniqueness contract.** The canonical primary task uniqueness invariant is `UNIQUE(order_id, obligation_key)` with `obligation_key = standard_delivery`. The `business_id` is a comparison/identity attribute only and never replaces `order_id` in the uniqueness key.

**Retry contract.** The canonical retry command is `RetryFailedDeliveryTask`, internal-only. No public HTTP retry endpoint exists or is authorized by Job 2.11. Retry has two authorization contexts: execution retry by the assigned delivery actor under the Assigned Actor Task Execution Predicate, and management retry by Owner/authorized Manager under the Seller Management / Governed Intervention Predicate only when the existing seller policy explicitly grants it. Management retry does not require the initiating manager to own an `ACCEPTED` execution assignment and never impersonates the assigned delivery actor; the actual assignment subject, task identity, business identity, prior attempts, and audit provenance are preserved. Retry returns the same task to execution according to the canonical task state machine and never creates another task.

**Pickup trigger.** The only delivery-task trigger is `POST /api/admin/orders/:id/logistics` with `action = pickup_request`. Eligible current source states are `PENDING`, `PAYMENT_HELD`, `CONFIRMED`, and `PROCESSING`; the transition is evaluated atomically with business derivation and task creation to `SHIPPED`. `shipping_label` never creates a task.

**Transaction and lock ownership.** The Application Transition Boundary owns the transaction lifecycle. Order State Service owns the actual Order `FOR UPDATE` lock. The shared sequence is: lock Order → reread Order → derive/validate business identity → reread task existence → mutate → commit. Legacy writers A/B/C must serialize through the same Order-first boundary before task-existence checks. No fifth `DELIVERED` writer is authorized.

## 31. Implementation Dependencies and Gates

Reusable: PostgreSQL transactions/locks/indexes; user/business/membership auth; Model A policy; order repository; tracking/Socket.IO; QR; escrow; audit/security logging; client/test conventions.

New: concrete delivery capability/profile/provider/task/assignment/attempt/audit/idempotency persistence; Delivery Service; Order State Service; internal task-creation command; routes/controllers/DTOs; restricted execution surface.

| Gate | Before opening | Disabled until opening | Opening tests |
|---|---|---|---|
| `CAPABILITY_MANAGEMENT` | Owner-only capability mutation and audited predicates | Manager/staff capability mutation | Owner authorization and revocation tests |
| `DELIVERY_COMPLETION` | `IN_PROGRESS` task, `SHIPPED`/`OUT_FOR_DELIVERY` order, evidence, and atomic transition | Ineligible completion and direct finance mutation | Eligibility/concurrency/tracking/escrow regression tests |
| `MULTI_SELLER_DELIVERY` | Single-business task only and explicit rejection | Any Job 2.11 multi-seller task | Business isolation and rejection tests |
| `EXTERNAL_PROVIDER_AUTHENTICATION` | TrustNest-issued subject-bound provider session | All provider execution | Auth/binding/replay/revocation/projection tests |
| `EVIDENCE_RETENTION` | Bounded private manifest, atomic persistence, 180-day retention | Unbounded or unavailable evidence | Privacy, size, retention, access, and failure tests |

## 32. Explicit Non-Goals

No delivery role, department, courier-admin role, multi-leg delivery, concurrent active workers, GPS, offline support, native mobile implementation, advanced proof-of-delivery, carrier integration, new escrow mechanism, new QR mechanism, unrelated order-state redesign, or direct financial/dispute authority.

## 33. Final Traceability Matrix

| Rule | Final canonical design | Status |
|---|---|---|
| Identity | Seller/member/capability or provider authorization | CLOSED |
| Assignment response | `ASSIGNED` predicate | CLOSED |
| Assigned actor task execution | Assigned Actor Task Execution Predicate (`ACCEPTED` predicate owned by the actor) | CLOSED |
| Seller management / governed intervention | Separate Seller Management / Governed Intervention Predicate; no execution-ownership requirement unless the operation explicitly requires it | CLOSED |
| Task creation | Internal approved-transition -> Delivery Service command | CLOSED |
| One task | `UNIQUE(order_id, obligation_key)` with `standard_delivery`; `business_id` comparison only | CLOSED |
| Attempt | Immutable finalized outcome | CLOSED |
| `DELIVERY_ATTEMPTED` | Transactional representation of Job 2.10 lifecycle transition | CLOSED |
| Idempotency | Subject + command type + key; fingerprint scoped reuse | CLOSED |
| Idempotency reservation ordering | Committed pre-domain-lock reservation; domain locks remain Task -> Assignment -> Order | CLOSED |
| Idempotency recovery | Persisted replay data, target references, owner fencing, lease, version, and conditional finalization | CLOSED |
| Idempotency processing | `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` | CLOSED |
| Service orchestration | One application transition boundary; no direct service-to-service dependency | CLOSED |
| Active execution assignment | Database uniqueness plus locked transition validation for one `ACCEPTED` assignment | CLOSED |
| Tracking | Order State Service only for approved `order_tracking` | CLOSED |
| Completion | `/complete` only; policy-gated | CLOSED / GATE |
| Provider/profile references | Concrete FKs and XOR checks | CLOSED |
| Admin | Dedicated governed intervention API | CLOSED |
| Multi-seller | Single-business task only; multi-seller orders fail closed | CLOSED / IMPLEMENTATION GATE |

## 34. Final Two-Blocker Four-State Closure Evidence

The two remaining blockers were evaluated using the required closure sequence. `CORRECTION APPLIED` records that the rule exists; `CROSS-SECTION RECONCILED` records that stale formulations and related artifacts were checked; `ADVERSARIAL VERIFICATION PASSED` records that negative checks found no contradiction or unsupported behavior. Only after those checks is the blocker `CLOSED`. The five previously closed correction areas were not reopened.

| Issue | CORRECTION APPLIED | CROSS-SECTION RECONCILED | ADVERSARIAL VERIFICATION PASSED | Final state |
|---|---|---|---|---|
| Idempotency reservation/recovery transaction contract | Replay-before-volatile-validation, committed pre-lock reservation, persisted replay data, owner fencing predicate, and atomic finalization stated | Sections 9, 16, 24-31, 33, 34, 35, and 36 agree; stale post-lock/hash-only/later-finalization wording absent | Negative search rejected post-lock reservation, volatile rejection of finalized replay, immediate `PROCESSING` execution, unfenced recovery, stale deletion/release, concurrent retry, and mutation-before-finalization | CLOSED |
| Task-creation orchestration, transaction ownership, and lock order | Application transition boundary owns one transaction and coordinates sibling service calls; creation lock exception stated | Sections 1, 9, 13-16, 20-21, 26-29, 31, 33-36 agree; no alternate factory or direct service cycle | Negative search rejected direct service calls, nested partial commits, public/secondary task factories, pre-task Task locks, and client-authoritative obligation identity | CLOSED |

## 35. Implementation Readiness Gate

Every previously unresolved contract decision is explicitly closed. The existing admin `DELIVERED` route is classified as a legacy Governed Model A correction limited to orders without a Job 2.11 task and is not a second delivery-success authority. Completion source states and predicates, owner-only capability management, single-business task policy, provider session identity, and evidence retention are deterministic. Idempotency scope and processing behavior are singular. The two authorization predicate classes remain assigned-actor task execution and seller-management/governed intervention. Accept/decline use only operation-specific checks on the actor's own `ASSIGNED` offer; these checks are not a third predicate class or an independent authority. Completion remains execution-only. Task creation has one internal entry point. `DELIVERY_ATTEMPTED` representation is explicit and preserves Job 2.10. Provider/profile references are concrete and referentially safe. All matrices and transaction flows agree. Runtime gates remain fail-closed until implementation and tests are complete. Job 2.10 architecture is unchanged.

**IMPLEMENTATION AUTHORIZED FOR JOB 2.12 ONLY — Independent Re-Examination #2 and package-wide Completion Verification PASSED; runtime gates remain closed. See `Job_2.11_Delivery_Actor_Implementation_Authorization.md`.**

## 36. Final Reconciliation Table

| Issue | Final canonical resolution | Status |
|---|---|---|
| Idempotency scope | Subject + command type + key; fingerprint detects reuse | CLOSED |
| Concurrent same-key command | `PROCESSING` returns `409 IDEMPOTENCY_REQUEST_IN_PROGRESS` | CLOSED |
| Acceptance authorization | `ASSIGNED` predicate | CLOSED |
| Assigned actor task execution authorization | Assigned Actor Task Execution Predicate (`ACCEPTED` predicate owned by the actor) | CLOSED |
| Seller management / governed intervention authorization | Seller Management / Governed Intervention Predicate; never inferred from an accepted assignment | CLOSED |
| Delivery task creation | One internal authoritative creation path | CLOSED |
| `DELIVERY_ATTEMPTED` representation | Transactional implementation of Job 2.10 lifecycle transition | CLOSED |
| Provider/profile references | Concrete persistence with FK/XOR representation | CLOSED |
| Tracking ownership | Order State Service only | CLOSED |
| Completion API | `/complete` sole delivery-originated success path; legacy admin correction is taskless and governed | CLOSED |
| Formal implementation gates | Explicitly preserved and fail-closed | CLOSED |

## FINAL RESULT

```text
Job 2.10 Architecture
-> CLOSED

Job 2.11 Implementation Specification
-> DOCUMENTATION-ONLY; CONSISTENT WITH BUSINESS IDENTITY OUTCOME B

Implementation Authorization
-> GRANTED — JOB 2.12 ONLY

Runtime Gates
-> CLOSED

Independent Re-Examination #2
→ NEXT REQUIRED STEP
```

`Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md` is documentation-only. Delivery functionality has not been implemented.

## POST-RE-EXAMINATION #2 CORRECTION ADDENDUM

This addendum is authoritative over any earlier contradictory sentence in this document.

### 1. Business identity

Use `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` as the controlling technical business-identity artifact. The earlier `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md` remains authoritative for the legacy seller-account fallback and historical-proof safeguards, subject to the narrow Store Hub extension.

For Store Hub products, the server reads `business_id` from the locked product; only products explicitly marked `LEGACY_SELLER` with no business ID use the locked product's `seller_id` and require exactly one eligible `businesses.seller_account_id` candidate. `UNRESOLVED` products fail closed and cannot fall through to the legacy derivation. Both valid paths persist identity in immutable `order_items.business_id`. Historical orders without authoritative proof remain unresolved. Task creation remains fail-closed until every item has the immutable binding. Current membership or OWNER role is not historical truth. See the dated independent verification report for repository and disposable-database evidence; hosted parity remains outside its scope.

### 2. Historical identity

A current membership query is never historical proof. Existing orders lacking immutable/temporally authoritative business evidence remain unresolved and cannot create a Job 2.11 delivery task.

### 3. Retry

The canonical retry contract is `RetryFailedDeliveryTask`, internal-only. No public HTTP retry endpoint exists or is authorized by Job 2.11. Retry has two authorization contexts: execution retry by the assigned delivery actor under the Assigned Actor Task Execution Predicate, and management retry by Owner/authorized Manager under the Seller Management / Governed Intervention Predicate when seller policy explicitly grants it. Management retry does not require the initiating manager to own an `ACCEPTED` execution assignment. Retry returns the same task to execution according to the canonical task state machine and never creates another task.

### 4. Evidence

Canonical kinds are exactly `PHOTO`, `SIGNATURE_REFERENCE`, and `NOTE`. Canonical bounds are 10 items/attempt, 10 MiB/object, 1,024-character NOTE, JPEG/PNG/PDF, and 25 MiB aggregate. These are design requirements, not current runtime enforcement.

### 5. Task uniqueness

The canonical primary task uniqueness invariant is `UNIQUE(order_id, obligation_key)` with `standard_delivery` as the obligation key. `business_id` is a comparison/identity attribute only.

### 6. Pickup binding

The only delivery-task trigger is `POST /api/admin/orders/:id/logistics` with `action = pickup_request`. Eligible current source states are PENDING, PAYMENT_HELD, CONFIRMED, and PROCESSING; the successful eligible transition is to `SHIPPED`. The transition is evaluated atomically with business derivation and task creation. `shipping_label` never creates a task.

### 7. Transaction and lock contract

The Application Transition Boundary owns the transaction lifecycle. Order State Service owns the actual Order `FOR UPDATE` lock. The shared sequence is lock Order -> reread Order -> derive/validate business -> reread task -> mutate -> commit. A/B/C legacy corrections must serialize through the same Order-first boundary before task-existence checks.

### 8. Runtime gates

The future authoritative persistence location is a server-side database-backed gate registry. It does not exist yet. All five canonical gates remain closed; documentation is not gate state. The canonical gate IDs are `CAPABILITY_MANAGEMENT`, `DELIVERY_COMPLETION`, `MULTI_SELLER_DELIVERY`, `EXTERNAL_PROVIDER_AUTHENTICATION`, and `EVIDENCE_RETENTION`; no other identifier is a runtime gate ID, and policy predicates are stored separately from gate state.

### 9. Writer model

Current repository writers remain A/B/C. Future Job 2.11 Writer D makes the target four-writer model A/B/C/D. No fifth writer is authorized.

### 10. Implementation boundary

This document is a design specification, not implementation evidence. Any future schema, trigger, route, service, transaction adapter, runtime gate registry, or test remains IMPLEMENTATION REQUIRED / VERIFICATION REQUIRED until separately evidenced.

### 11. Authorization predicates

Delivery authorization has exactly two predicate classes. The Assigned Actor Task Execution Predicate applies only to the actor executing its own accepted assignment: `StartDeliveryTask`, actor execution outcomes, execution retry, and delivery completion; it continues to require `assignment.status = ACCEPTED` and assignment ownership by the authenticated actor and is not weakened by this correction. The Seller Management / Governed Intervention Predicate applies to management retry, return/disposition, cancellation, reassignment, and governed Model A intervention; it requires applicable seller-management authority or Model A intervention scope and does not require the initiating principal to own an `ACCEPTED` execution assignment. Accept/decline use only operation-specific checks on the actor's own `ASSIGNED` offer as required by the Job 2.10 assignment lifecycle; those checks are not a third predicate class or an independent authority. Management/intervention authority is never inferred from an accepted delivery assignment, an accepted delivery assignment never grants management authority, and completion remains execution-only.
