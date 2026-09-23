> **SUPERSEDED — Job 2.11 Post-Re-Examination Correction (2026-09-24).** This historical artifact remains for traceability only. It is not governing authority where it conflicts with the Business Identity Architecture Decision, canonical I-01–I-32 ledger, corrected Implementation Plan, or Final Reconciled Specification.

# Job 2.11 — Delivery Actor Implementation Specification and Technical Design

## Final Implementation Specification Reconciliation

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Final documentation-only reconciliation for Job 2.11 Completion Verification.  
**Supersedes:** `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Refined.md` for implementation detail.  
**Implementation status:** No delivery functionality has been implemented.

## 1. Executive Summary

Job 2.10 remains architecturally closed. This final Job 2.11 specification removes the remaining implementation alternatives and assigns one authoritative owner to each concern.

```text
seller user
  -> active business membership
  -> internal Delivery Capability
  -> operational Delivery Assignment
  -> Delivery Task
  -> Delivery Service
  -> Order State Service
  -> downstream escrow eligibility
```

The external path remains separate:

```text
external provider subject
  -> provider relationship/authorization
  -> operational Delivery Assignment
  -> Delivery Task
```

Canonical decisions:

- All mutations acquire locks in this order: **Task -> current/active Assignment(s) -> Order -> attempt/idempotency/audit -> dependent side effects**.
- Delivery Service owns command-level idempotency. Order State Service owns only order row locking, order version validation, eligibility, and the committed order transition result.
- Delivery Service owns task/assignment/attempt operational history. Order State Service alone appends the approved `order_tracking` effect for a global order transition. Delivery Service does not duplicate it.
- `POST /api/delivery/tasks/:id/complete` is the only successful-completion API. `POST /api/delivery/tasks/:id/outcome` accepts only `FAILED`, `RETURNED`, or `CANCELLED`.
- `DELIVERY_ATTEMPTED` is a transactional intermediate, not a persisted task status or client-visible state. The finalized attempt row is immutable.
- `PROPOSED` is allocation state and does not grant ordinary order/task projection access. `ASSIGNED` permits offer receipt and accept/decline; `ACCEPTED` permits task execution.
- `delivery_tasks` has no `current_assignment_id`; active assignment is derived from `delivery_assignments`. Assignment history uses `predecessor_assignment_id` only.
- Capability `ACTIVE <-> SUSPENDED`; `REVOKED` is terminal. A revoked worker receives a new capability record, never restoration of the old record or assignment reopening.
- Seller APIs are for seller authorities only. Admin uses only `/api/admin/delivery/interventions` under Governed Model A.
- `DELIVERY_COMPLETION_POLICY` and `MULTI_SELLER_DELIVERY_POLICY` remain explicit fail-closed implementation gates because repository evidence does not establish either policy.

## 2. Source and Evidence Hierarchy

1. Current repository implementation, schema, routes, services, middleware, clients, and tests.
2. `Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md`.
3. `Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`.
4. `Job_2.9.1_Delivery_Actor_Architecture_and_Boundary_Investigation.md`.
5. `Job_2.9_Seller_Owned_Delivery_and_Fulfillment_Architecture_Audit.md`.
6. Older documentation only as historical context.

The current repository is authoritative for existing behavior. Job 2.10 is authoritative for target architecture. This document does not redesign Job 2.10.

## 3. Repository Baseline

The repository provides `users` with only buyer/seller/admin roles; `businesses`; `business_memberships` with `OWNER`, `MANAGER`, and `STAFF`; live business checks in `BusinessRepository` and `SellerMembershipService`; Governed Model A through `admin_assignments`, `adminPolicy.cjs`, and module/permission middleware; transactional order and escrow repositories; buyer-bound QR handover; order tracking and Socket.IO projections; and seller web/admin Electron clients.

The repository does not provide delivery capability, profile, provider authorization, assignment, task, attempt, delivery audit, delivery service, Order State Service, or worker APIs.

Existing idempotency evidence is limited to checkout-key uniqueness in `orders` and payment-intent reuse handling. No reusable generic command-idempotency entity exists. Therefore this specification selects a new delivery-scoped idempotency entity in Section 9.

The current admin status route is broad and may invoke financial side effects. It is not a delivery actor route and must not be reused by Delivery Service.

Repository-backed gates are:

- `SELLER_CAPABILITY_MANAGEMENT_POLICY`: exact Owner/Manager mapping.
- `DELIVERY_COMPLETION_POLICY`: exact source states and conditions for delivery-originated `DELIVERED`.
- `MULTI_SELLER_DELIVERY_POLICY`: treatment of orders with multiple seller IDs.
- `EXTERNAL_PROVIDER_AUTHENTICATION`: provider execution prerequisite.
- `DELIVERY_EVIDENCE_RETENTION`: bounded evidence and retention policy.

## 4. Job 2.10 Architecture Traceability

| Job 2.10 invariant | Final implementation design | Repository anchor | Status |
|---|---|---|---|
| Seller user identity | `users.role = seller`; no delivery role. | `schema.sql`, `auth.cjs` | CLOSED |
| Business affiliation | Live active membership/business checks. | `BusinessRepository` | CLOSED |
| Internal capability | Separate business/user authorization record. | Membership pattern | CLOSED |
| External authorization | Separate provider subject path. | Courier fields are not identity | CLOSED |
| Profile metadata | Never an authorization source. | No current profile | CLOSED |
| One task per obligation | Unique business/order obligation task by default. | `orders`, `order_items` | CLOSED |
| Assignment/task separation | Separate records and state machines. | `admin_assignments` not reused | CLOSED |
| One active primary assignment | Partial unique index on active primary assignment. | Existing partial-index pattern | CLOSED |
| Reassignment continuity | Same task; predecessor-only successor history. | Job 2.10 refined ADR | CLOSED |
| Immutable attempts | Finalized outcome rows; retry creates a new row. | No conflicting current model | CLOSED |
| Delivery Service | Commands, assignment/task authorization, command idempotency, operational audit. | Existing DI service pattern | CLOSED |
| Order State Service | Order lock/version/eligibility/transition/tracking authority. | `OrderService`/`OrderRepository` | CLOSED |
| Completion | Fail-closed until formal policy gate opens. | No current delivery policy | IMPLEMENTATION GATE |
| QR and escrow separation | Existing authorities remain unchanged. | `BuyerService`, `EscrowService` | CLOSED |
| Governed Model A | Admin intervention only through governed surface. | `admin_assignments`, `adminPolicy.cjs` | CLOSED |

## 5. Identity and Authorization Design

Internal authorization requires authenticated seller identity, active business membership, active capability, and an assignment in an operational state:

```text
users.role = seller
AND active membership for business
AND capability.status = ACTIVE
AND assignment.subject = authenticated user
AND assignment.status = ACCEPTED
AND task state permits operation
```

External authorization requires authenticated provider subject, active provider relationship/authorization, matching external assignment, `assignment.status = ACCEPTED`, and a permitted task operation.

`PROPOSED` assignments do not authorize ordinary task detail, order projection, or task commands. `ASSIGNED` permits the assigned actor to receive the assignment and accept or decline it, but does not grant ordinary order data access before acceptance. `ACCEPTED` grants operational task access subject to task state. Business IDs and actor IDs in requests are never authoritative.

## 6. Delivery Capability Design

`delivery_capabilities` is a current authorization record with UUID primary key, business/user foreign keys, status, creator, reason, effective dates, version, and timestamps. Statuses are `ACTIVE`, `SUSPENDED`, and `REVOKED`.

```text
ACTIVE <-> SUSPENDED
ACTIVE -> REVOKED
SUSPENDED -> REVOKED
```

`REVOKED` is terminal. `SUSPENDED -> ACTIVE` restores the same capability record. Re-enabling a revoked worker inserts a new capability record after live membership/business validation. The old record and its audit history remain immutable. Capability restoration never restores an assignment; assignment restoration is not a supported operation.

Use one non-revoked current capability per `(business_id, user_id)` with a partial unique index. A new record is permitted only after the previous record is terminally revoked. Capability suspension/revocation requires a reason and audit event. User, membership, business, seller-owner, or verification suspension fails delivery authorization immediately.

Owner authority and any Manager authority must be mapped to existing seller authorization under `SELLER_CAPABILITY_MANAGEMENT_POLICY`. Staff receives no management power by default. Admin uses governed intervention only.

## 7. Delivery Profile Design

`delivery_profiles` is optional operational metadata: business, subject type/reference, display name, optional dispatch identifier, bounded operational metadata, version, and timestamps. Profile existence never grants authorization and cannot restore capability or assignment.

Profiles exclude credentials, payment, wallet, escrow, unnecessary buyer PII, GPS, and device tracking.

## 8. External Provider Authorization Design

Use separate provider, business-provider relationship, provider subject, and provider authorization records. External subjects do not enter `business_memberships`. Provider authorization has status, validity, delivery-only scope, reason, and audit attribution. Every provider command revalidates it.

External execution is disabled until `EXTERNAL_PROVIDER_AUTHENTICATION` supplies authenticated subject binding, replay protection, and provider-scoped projections. No carrier API is introduced.

## 9. Canonical Persistence Model

### 9.1 Delivery task

`delivery_tasks` contains `id`, `business_id`, `order_id`, `obligation_key`, persisted task status, version, lifecycle timestamps, terminal reason, creator, and timestamps. Unique `(business_id, obligation_key)` and `(business_id, order_id)` enforce the default one-task-per-obligation model.

Persisted task statuses are:

```text
NOT_STARTED
IN_PROGRESS
FAILED
COMPLETED
RETURNED
CANCELLED
```

`DELIVERY_ATTEMPTED` is **not persisted**. It is the transactionally observed intermediate between `IN_PROGRESS` and a finalized attempt outcome. Clients see the committed final task status and attempt record, never an intermediate status.

There is no `current_assignment_id`. Active assignment is derived from `delivery_assignments`.

### 9.2 Delivery assignment

`delivery_assignments` contains `id`, `task_id`, `business_id`, subject type and exactly one subject identity path, `is_primary`, status, creator, lifecycle timestamps, reason, `predecessor_assignment_id`, version, and timestamps.

Statuses are `PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, and `CLOSED`. There is no `successor_assignment_id`.

The active primary assignment is derived by:

```sql
WHERE task_id = $1
  AND is_primary = TRUE
  AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED')
```

A partial unique index enforces one active primary assignment per task. This index enforces allocation/cardinality only; it does not mean all active statuses grant operational access. Reassignment sets the old row to `REASSIGNED` and inserts one successor with `predecessor_assignment_id = old.id` in the same transaction.

### 9.3 Immutable delivery attempt

`delivery_attempts` contains task, assignment, business, actor snapshot, positive unique attempt number per task, finalized outcome, failure reason where required, bounded evidence reference, correlation ID, and timestamps.

Outcomes are exactly `SUCCEEDED`, `FAILED`, `RETURNED`, and `CANCELLED`. Attempt rows are append-only and never changed or deleted for retry. Start is a delivery audit event, not an attempt row.

### 9.4 Delivery command idempotency

Because the repository has no generic reusable command-idempotency entity, add a delivery-scoped `delivery_command_idempotency` entity in the future migration.

Required fields:

| Field | Requirement |
|---|---|
| `id` | UUID primary key. |
| `command_type` | Bounded command identifier, including `TASK_COMPLETE`, `TASK_OUTCOME`, `TASK_RETRY`, and assignment commands. |
| `idempotency_key_hash` | SHA-256/hash of normalized client key; never store raw key. |
| `actor_subject_type` and actor reference | Authenticated internal user or external provider subject. |
| `task_id`, `assignment_id`, `business_id` | Nullable where command is not task-scoped, required where applicable. |
| `request_fingerprint` | Hash of canonical non-secret command payload. |
| `status` | `PROCESSING`, `SUCCEEDED`, `FAILED_RETRYABLE`, `FAILED_FINAL`. |
| `result_reference` | Domain result identifier, such as task/order/attempt IDs. |
| `result_payload` | Minimal safe response JSON only; no raw evidence or PII. |
| timestamps | `created_at`, `completed_at`, `expires_at`. |

Uniqueness is `(actor_subject_type, actor reference, command_type, idempotency_key_hash)`. Retention is bounded and must be long enough to cover the command replay window; expired records may be pruned only after the selected retention period. The table is written and read only by Delivery Service for delivery command idempotency.

Same key plus same command fingerprint returns the original committed result. Same key plus a different command type, task, assignment, actor, or payload returns `409 IDEMPOTENCY_KEY_REUSED`. Order State Service does not read or write this entity.

## 10. Delivery Assignment Access Rules

| Assignment state | Allocation meaning | Ordinary task/order access |
|---|---|---|
| `PROPOSED` | Primary allocation record exists | No ordinary projection or task commands; only assignment offer/metadata needed to accept or decline |
| `ASSIGNED` | Actor has been allocated and may respond | Accept/decline only; no operational order/task execution |
| `ACCEPTED` | Actor accepted allocation | Assigned task/order projection and permitted task commands |
| `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, `CLOSED` | Historical/non-operational | No ordinary access; management history only |

Exact predicates:

- Task list: internal actor sees tasks only through an `ACCEPTED` assignment; seller management sees business-scoped tasks under existing seller policy.
- Task detail/order projection: assigned actor requires `ACCEPTED`; `PROPOSED` and `ASSIGNED` receive no order projection.
- Accept/decline: assigned actor may act on own `ASSIGNED` row only.
- Start, attempt, failure, retry, return, and complete: assigned actor requires own `ACCEPTED` assignment, live capability/provider authorization, and a task state permitting the command.
- Seller management may view/manage only under existing seller authorization; Staff has no management access by default.
- Admin uses only governed intervention.

## 11. Assignment State Machine

| Current | Action | Initiating surface | Preconditions | Next | Task effect | Audit |
|---|---|---|---|---|---|---|
| none | create/propose | Seller management API | Same business; target authorization active; no primary conflict | `PROPOSED` | None | Required |
| `PROPOSED` | assign/activate | Seller management API | Existing seller policy; task non-terminal | `ASSIGNED` | None | Required |
| `ASSIGNED` | accept | Assigned actor API | Own row; live auth/version | `ACCEPTED` | None; not start | Required |
| `ASSIGNED` | decline | Assigned actor API | Own row; reason | `DECLINED` | Task remains `NOT_STARTED` | Required |
| `ASSIGNED` or `ACCEPTED` | revoke | Seller management API or admin intervention API | Reason; governed scope | `REVOKED` | Same task remains traceable | Required |
| `ASSIGNED` or `ACCEPTED` | reassign | Seller management API or admin intervention API | Reason; successor authorization | `REASSIGNED` | Same task; successor inserted | Required |
| `ASSIGNED` or `ACCEPTED` | cancel assignment | Seller management API or admin intervention API | Reason; policy | `CANCELLED` | Task cancellation separate | Required |
| active assignment | close | Internal Delivery Service call | Task disposition no longer requires it | `CLOSED` | None | Required |

Admin never calls seller routes. No accept-on-behalf operation exists.

## 12. Task State Machine and Attempt Semantics

`DELIVERY_ATTEMPTED` is a transactional intermediate only:

```text
IN_PROGRESS
  -> transactionally observe DELIVERY_ATTEMPTED
  -> insert immutable finalized attempt
  -> commit FAILED, RETURNED, CANCELLED, or COMPLETED
```

The intermediate is not persisted, returned by APIs, or visible to clients. Audit records the finalized outcome and may record an `ATTEMPT_FINALIZATION_STARTED` event only if needed for diagnostics; the immutable attempt row is inserted once with its final outcome.

| Persisted current | Action | Initiating surface | Persisted next | Attempt effect | Order effect |
|---|---|---|---|---|---|
| `NOT_STARTED` | start | Assigned actor API | `IN_PROGRESS` | `TASK_STARTED` audit only | None |
| `IN_PROGRESS` | successful complete | Assigned actor `/complete` API | `COMPLETED` | Immutable `SUCCEEDED` row | Gated Order State transition |
| `IN_PROGRESS` | failure outcome | Assigned actor `/outcome` API | `FAILED` | Immutable `FAILED` row | None |
| `IN_PROGRESS` | return outcome | Assigned actor `/outcome` API | `RETURNED` | Immutable `RETURNED` row | Separate policy only |
| `IN_PROGRESS` | cancellation outcome | Assigned actor `/outcome` API | `CANCELLED` | Immutable `CANCELLED` row | Separate policy only |
| `FAILED` | retry | Assigned actor API; seller/admin only if separately authorized | `IN_PROGRESS` | Retry audit; later new attempt | None |
| `FAILED` | return disposition | Internal domain call from seller management API or admin intervention API | `RETURNED` | Immutable `RETURNED` row if no prior finalized return exists; otherwise disposition audit | Separate policy only |
| `FAILED` | cancel disposition | Internal domain call from seller management API or admin intervention API | `CANCELLED` | Immutable `CANCELLED` row if required; otherwise disposition audit | Separate policy only |
| `NOT_STARTED`/`IN_PROGRESS`/`FAILED` | task cancellation | Seller management API or admin intervention API | `CANCELLED` | Task cancellation audit; attempt only if an attempt is being finalized | Separate Order State policy only |
| terminal | ordinary command | None | Unchanged | Rejection or exact idempotent duplicate | None |

The `/outcome` endpoint accepts only `FAILED`, `RETURNED`, or `CANCELLED`; it cannot produce `SUCCEEDED`. `/complete` is the sole success path.

## 13. Delivery Service Design

Delivery Service owns:

- delivery command validation and command-level idempotency;
- capability/provider, assignment, and task authorization;
- assignment/task/attempt writes;
- delivery operational audit;
- command duplicate lookup and request-fingerprint comparison;
- state-machine orchestration;
- invoking Order State Service for an approved order transition.

Delivery Service does not own global order status, order version, order row locks, approved `order_tracking`, QR, escrow, or admin policy.

## 14. Order State Service Design

Order State Service owns:

- order row locking;
- order version validation;
- eligible source-state and condition policy once `DELIVERY_COMPLETION_POLICY` opens;
- the global order transition;
- the committed order transition result;
- the approved `order_tracking` effect for that transition;
- post-commit order notifications.

Order State Service does not own delivery command idempotency records. It receives a validated command context from Delivery Service and returns a committed transition result. Delivery Service must not append the same `order_tracking` event.

## 15. Completion Design and API Authority

Canonical success path:

```text
POST /api/delivery/tasks/:id/complete
  -> Delivery Service command-idempotency check
  -> Task lock
  -> Assignment lock
  -> Order State Service order lock/version/eligibility
  -> immutable SUCCEEDED attempt
  -> task COMPLETED
  -> Order State Service approved DELIVERED + order_tracking
  -> delivery audit
  -> commit
```

The exact transaction order is Task -> Assignment -> Order -> idempotency/attempt/audit. Delivery Service owns the idempotency record; Order State Service owns the order transition result.

While `DELIVERY_COMPLETION_POLICY = IMPLEMENTATION GATE`, `/complete` returns `409 DELIVERY_COMPLETION_NOT_ENABLED` without changing task, attempt, order, tracking, escrow, or idempotency result state except a bounded rejected-command record if policy requires telemetry.

Exact duplicate success returns the Delivery Service idempotent result. A different fingerprint under the same key returns `409 IDEMPOTENCY_KEY_REUSED`. A stale/reassigned command returns `409 STALE_ASSIGNMENT` or `403 ASSIGNMENT_NOT_ACTIVE`. No other endpoint may initiate `DELIVERED`.

## 16. Tracking Integration

Delivery Service writes delivery task/assignment/attempt operational audit only. Order State Service writes the approved `order_tracking` row for a committed global order transition. Delivery Service never duplicates that milestone.

Socket.IO emits only after commit. `order_tracking_locations` remains a projection and is not worker identity or authorization evidence. GPS remains deferred. Buyer-visible tracking must not expose worker identity by default.

## 17. QR Handover Boundary

Existing buyer-bound signed, expiring, one-time QR generation and verification remain unchanged. Delivery actors cannot mint, consume, verify as buyer, or bypass QR. Delivery completion is not `HANDOVER_VERIFIED`.

## 18. Escrow/Finance Boundary

Delivery authority, Order State authority, and escrow authority remain distinct. Delivery Service cannot mutate wallet, escrow, ledger, settlement, refund, freeze, adjustment, or dispute records. Existing finance logic may observe a committed eligible order state. Delivery completion cannot directly release escrow.

## 19. Seller Portal and Delivery Execution Surface

Seller management APIs are business-scoped and limited to existing Owner/Manager authorization. They cover capability/profile management, assignment creation, revocation, reassignment, cancellation, task history, and gated internal disposition where the existing policy explicitly permits it. No `accept-on-behalf` operation exists.

Assigned actors use the restricted delivery APIs for assignment accept/decline, task list/detail after `ACCEPTED`, start, finalized non-success outcome, retry, and `/complete` only when the completion gate opens. A `PROPOSED` or merely `ASSIGNED` actor cannot read the ordinary order projection.

Staff executes assigned work only unless existing seller policy explicitly says otherwise. Clients are never authoritative for role, capability, assignment, task, order state, QR, or escrow.

## 20. Admin Intervention

Admin uses only:

```text
POST /api/admin/delivery/interventions
```

The route requires authenticated admin identity, active `admin_assignments`, `FULFILLMENT_AND_LOGISTICS`, required module and permission, reason, and audit attribution. It is the entry point for exceptional reassignment, force cancellation, investigation, and governed disposition. It is not an ordinary worker command and does not use seller APIs.

## 21. API Matrix

| Method | Route | Actor | Purpose | Authorization | Idempotency |
|---|---|---|---|---|---|
| `GET` | `/api/seller/delivery/capabilities` | Owner/Manager per existing policy | List capabilities | Seller membership + policy | N/A |
| `POST` | `/api/seller/delivery/capabilities` | Owner/Manager per existing policy | Create capability | Seller policy; no admin | Delivery command record |
| `PATCH` | `/api/seller/delivery/capabilities/:id` | Owner/Manager per existing policy | Suspend/revoke/restore suspended | Revoked cannot restore | Delivery command record |
| `POST` | `/api/seller/delivery/assignments` | Owner/Manager per existing policy | Create/propose assignment | Seller management | Delivery command record |
| `POST` | `/api/delivery/assignments/:id/accept` | Assigned actor | Accept own assignment | Own `ASSIGNED` row | Delivery command record |
| `POST` | `/api/delivery/assignments/:id/decline` | Assigned actor | Decline own assignment | Own `ASSIGNED` row + reason | Delivery command record |
| `POST` | `/api/seller/delivery/assignments/:id/revoke` | Owner/Manager policy | Revoke assignment | Seller management only | Delivery command record |
| `POST` | `/api/seller/delivery/assignments/:id/reassign` | Owner/Manager policy | Reassign same task | Seller management only | Delivery command record |
| `POST` | `/api/seller/delivery/assignments/:id/cancel` | Owner/Manager policy | Cancel assignment | Seller management only | Delivery command record |
| `GET` | `/api/delivery/tasks` | Assigned actor | List accepted own tasks | `ACCEPTED` assignment | N/A |
| `GET` | `/api/delivery/tasks/:id` | Assigned actor | Own task/order projection | `ACCEPTED` assignment | N/A |
| `POST` | `/api/delivery/tasks/:id/start` | Assigned actor | Start task | `ACCEPTED` assignment | Delivery command record |
| `POST` | `/api/delivery/tasks/:id/outcome` | Assigned actor | Finalize `FAILED`, `RETURNED`, or `CANCELLED` | `ACCEPTED` assignment; state valid | Delivery command record |
| `POST` | `/api/delivery/tasks/:id/retry` | Assigned actor; seller/admin only through their surfaces if policy permits | `FAILED` to `IN_PROGRESS` | State + existing authority | Delivery command record |
| `POST` | `/api/delivery/tasks/:id/complete` | Assigned actor only | Successful delivery | Gate open; `ACCEPTED` assignment | Delivery command record |
| `GET` | `/api/seller/delivery/history` | Owner/Manager policy | Business history | Seller management | N/A |
| `POST` | `/api/admin/delivery/interventions` | Governed admin | Exceptional disposition/intervention | Model A | Delivery command record |

Seller routes have no admin authorization. The admin route has no ordinary seller authorization. No `/outcome` success value is accepted.

## 22. DTO and Privacy Specification

Task DTO exposes persisted task status, query-derived active assignment only when the caller has operational or management scope, version, and last finalized attempt. Attempt DTO exposes only finalized outcomes and never `STARTED`. Completion DTO contains task/assignment versions, idempotency key, bounded evidence, and correlation ID; actor identity is session-derived.

Assigned projections exclude payment, wallet, escrow, settlement, full buyer email, unnecessary PII, unrelated seller data, and dispute internals.

## 23. Authorization Matrix

| Operation | Internal actor | External courier | Owner | Manager | Staff | Admin |
|---|---|---|---|---|---|---|
| View proposed assignment metadata | No ordinary order data | No ordinary order data | Existing seller scope | Existing seller scope | No by default | Governed scope |
| Accept/decline | Own `ASSIGNED` only | Own `ASSIGNED` only | Only if assigned | Only if assigned | Only if assigned | Never ordinary |
| Task list/detail/order projection | Own `ACCEPTED` assignment | Own `ACCEPTED` assignment | Existing management scope | Existing management scope | Own `ACCEPTED` assignment | Intervention scope only |
| Start/outcome/retry | Own `ACCEPTED` assignment | Own `ACCEPTED` assignment | Only if assigned | Only if assigned | Own assignment | Intervention only |
| Complete | Own `ACCEPTED` assignment and open gate | Same provider path and open gate | Only if assigned | Only if assigned | Own assignment | Never ordinary completion |
| Assignment management | No | No | Existing seller authority | Existing seller authority only | No by default | Dedicated intervention only |
| Finance/QR/order direct mutation | Never | Never | Never through delivery APIs | Never through delivery APIs | Never | Separate existing authority only |

## 24. Error Matrix

| Condition | Error | Safe response | Retryable |
|---|---|---|---|
| `PROPOSED` actor requests order projection | `403 ASSIGNMENT_NOT_OPERATIONAL` | Accept the assignment before operational access | No |
| Inactive/revoked capability/provider | `403 AUTHORIZATION_REVOKED` | Delivery authorization is no longer active | After restoration/new authorization |
| Invalid state | `409 INVALID_STATE` | This action is not available now | After valid transition |
| Same key/different fingerprint | `409 IDEMPOTENCY_KEY_REUSED` | This command key was already used | No |
| Exact duplicate | Prior committed result | Request already processed | Exact retry only |
| Completion gate closed | `409 DELIVERY_COMPLETION_NOT_ENABLED` | Delivery completion is not enabled | No until gate opens |
| Multi-seller task creation | `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` | This order requires supported fulfillment handling | No until policy opens |
| Ineligible order after gate | `409 DELIVERY_NOT_ELIGIBLE` | Delivery cannot be completed in the current order state | After disposition |
| Admin on seller route | `403 SELLER_SCOPE_REQUIRED` | Use an authorized seller management context | No |
| Seller on admin intervention | `403 ADMIN_INTERVENTION_REQUIRED` | Governed admin intervention is required | No |
| Stale version/reassignment | `409 STALE_ASSIGNMENT` | Refresh the task before retrying | Yes after refresh |

## 25. Audit Design

Delivery Service records assignment/task/attempt operational history, command idempotency outcomes, capability lifecycle, authorization denials, stale/duplicate commands, and seller/admin disposition. Order State Service records the global order transition and approved tracking effect. Security audit, order tracking, financial audit, and case history remain separate.

Audit includes actor subject type, business, task, assignment, order, command type, idempotency hash, prior/result state, reason, bounded evidence reference, correlation ID, timestamp, and governed admin attribution where applicable. `TASK_STARTED` is distinct from finalized `ATTEMPT_SUCCEEDED`, `ATTEMPT_FAILED`, `ATTEMPT_RETURNED`, and `ATTEMPT_CANCELLED`.

## 26. Transaction and Concurrency Design

The only lock hierarchy is:

```text
Task
-> current/active Assignment(s)
-> Order
-> attempt/idempotency/audit
-> dependent side effects
```

A command skips unnecessary levels but never acquires a later level first. This prevents cyclic Task/Assignment waits and reduces deadlock risk.

| Operation | Transaction |
|---|---|
| Assignment creation | Lock Task; active assignments; Order if needed; then command record/audit. |
| Accept/decline/revoke/reassign | Lock Task; current assignment(s); Order only if required; then assignment/audit records. |
| Start | Lock Task; current accepted assignment; then task/audit. |
| Finalized failure/return/cancel | Lock Task; current assignment; Order only for approved order effect; then immutable attempt, command record, audit. |
| Retry | Lock Task; current assignment; then command/audit; no new task. |
| Completion | Lock Task; current assignment(s); lock Order; Delivery Service checks its idempotency record and versions; evidence/eligibility; Order State Service performs order transition and tracking; insert immutable success attempt; complete task; audit; commit. |
| Admin intervention | Same hierarchy after Model A revalidation; no bypass. |

Delivery Service is the only reader/writer of `delivery_command_idempotency`. Order State Service does not create a second delivery-command idempotency record. Order State Service owns order version and committed transition result.

Concurrent assignment creation is controlled by the task lock and active-primary unique index. Acceptance after revocation fails. Completion after reassignment fails. Duplicate completion returns one prior result. Terminal retry fails. Only Order State Service writes the approved `order_tracking` effect.

## 27. Security Threat Model

Cross-business access is blocked by live membership/provider, capability, assignment, task, and order joins. IDOR is blocked by assignment-scoped queries. Forged actors come from neither request bodies nor client claims. Revoked/suspended subjects fail closed. QR and escrow remain separate. Replay is controlled by hashed idempotency key, fingerprint, versions, and immutable command/outcome records. PII is projection-allowlisted. Admin intervention is Model A governed.

## 28. Test Strategy

| Area | Scenario | Expected result | Layer |
|---|---|---|---|
| Idempotency | Same key/same fingerprint | Original committed Delivery Service result | Service/integration |
| Idempotency | Same key/different fingerprint | `409 IDEMPOTENCY_KEY_REUSED`; no mutation | Service/integration |
| Ownership | Order State Service receives no command-idempotency responsibility | Boundary test confirms singular owner | Unit |
| Tracking | Completion creates one approved tracking effect | Only Order State Service writes it | Integration |
| API | `/outcome` with `SUCCEEDED` | `422 VALIDATION_ERROR` | API |
| API | `/complete` | Sole success path; gate error until enabled | API/integration |
| Access | Proposed/assigned actor reads order | Rejected; accepted actor succeeds | Authorization |
| Attempts | Start then finalized outcome | Start audit only; immutable final row | Service/DB |
| Attempts | Retry | New attempt row; old row unchanged | Integration |
| State | Failed return/cancel and task cancel | One defined seller/admin/internal entry path | Service/API |
| Locks | All mutations | Task -> Assignment -> Order -> records | Concurrency/Postgres |
| Capability | Restore suspended; restore revoked | First succeeds; second rejected, new record required | Service/DB |
| Multi-seller | Task creation | Explicit fail-closed domain error | Integration |
| Completion gate | Before policy opens | No order/task/attempt/tracking/finance mutation | Integration |
| Security/regression | QR, escrow, buyer, seller, admin, disputes, auth | Existing behavior remains intact | Full regression |

## 29. Migration and Rollout Strategy

Additive delivery tables include tasks, assignments, capabilities, profiles, attempts, provider authorization, delivery audit, and `delivery_command_idempotency`. No existing order, QR, escrow, or admin table is altered by this specification.

Infrastructure may be deployed before gates open: schema, repositories, authorization predicates, assignment/task lifecycle, immutable attempts, audit, command idempotency, fail-closed completion, and multi-seller rejection. Completion opens only after `DELIVERY_COMPLETION_POLICY` is decided, encoded, and tested. Multi-seller creation opens only after `MULTI_SELLER_DELIVERY_POLICY` is decided and tested. External execution opens only after provider authentication. Capability management opens only after its seller-policy gate.

Existing orders with courier metadata remain unchanged. In-flight orders remain under existing admin handling until a reviewed backfill policy exists. Rollback disables delivery commands without deleting immutable history.

## 30. Observability

Use existing security/service logging with correlation ID, task, assignment, order, business, subject type, command type, idempotency outcome, state transition, lock/concurrency result, error code, and latency. Do not log raw idempotency keys, QR payloads, tokens, payment data, full addresses, or unmasked PII.

Monitor duplicate/reuse conflicts, authorization denial, proposed-access denial, completion-gate rejection, multi-seller rejection, stale versions, race conflicts, deadlocks, task/order mismatch, missing tasks, and admin intervention. Socket.IO is post-commit notification only.

## 31. Implementation Dependencies and Gates

Reusable now: PostgreSQL transactions/locks/indexes; user/business/membership auth; Model A admin policy; order repository; existing tracking/Socket.IO; QR; escrow; audit/security logging; client/test conventions.

New components: delivery capability/profile/provider/task/assignment/attempt/audit/idempotency persistence; Delivery Service; Order State Service; routes/controllers/DTOs; restricted execution surface.

Formal gates:

| Gate | Infrastructure before opening | Disabled until opening | Opening condition and tests |
|---|---|---|---|
| `SELLER_CAPABILITY_MANAGEMENT_POLICY` | Tables/repositories/predicates | Capability mutations | Existing Owner/Manager policy mapped and authorization tests pass |
| `DELIVERY_COMPLETION_POLICY` | Task/attempt/audit/idempotency and fail-closed `/complete` | Any delivery `DELIVERED`, approved tracking, downstream completion | Source states/conditions encoded; eligibility, concurrency, tracking, escrow regressions pass |
| `MULTI_SELLER_DELIVERY_POLICY` | Single-business tasks and explicit rejection | Multi-seller task creation | Business/product rule encoded and tests pass |
| `EXTERNAL_PROVIDER_AUTHENTICATION` | Provider records and disabled execution | Provider task commands | Auth, binding, replay, projection, audit tests pass |
| `DELIVERY_EVIDENCE_RETENTION` | Bounded metadata validation | Unapproved evidence storage/retention | Privacy, size, retention, access tests pass |

## 32. Explicit Non-Goals

No delivery role, department, courier-admin role, multi-leg delivery, concurrent active workers, GPS, offline support, native mobile implementation, advanced proof-of-delivery, carrier integration, new escrow mechanism, new QR mechanism, unrelated order-state redesign, or direct financial/dispute authority.

## 33. Final Traceability Matrix

| Rule | Final canonical design | Status |
|---|---|---|
| Identity chain | Seller user -> membership -> capability -> accepted assignment -> task | CLOSED |
| External chain | Provider subject -> provider authorization -> accepted assignment -> task | CLOSED |
| Assignment != task | Separate records and state | CLOSED |
| Attempt != task/assignment | Immutable finalized attempt with separate audit | CLOSED |
| Idempotency ownership | Delivery Service only | CLOSED |
| Order transition authority | Order State Service only | CLOSED |
| Tracking ownership | Order State Service only for approved `order_tracking` | CLOSED |
| Success API | `/api/delivery/tasks/:id/complete` only | CLOSED |
| Non-success API | `/api/delivery/tasks/:id/outcome` only for failure/return/cancel | CLOSED |
| Proposed access | Allocation only; no ordinary order/task access | CLOSED |
| Attempted semantics | Transactional intermediate, not persisted/client-visible | CLOSED |
| Lock order | Task -> Assignment -> Order -> records -> effects | CLOSED |
| Capability lifecycle | Suspended restorable; revoked terminal/new record | CLOSED |
| Admin boundary | Dedicated governed intervention API | CLOSED |
| Completion eligibility | Fail-closed formal gate | IMPLEMENTATION GATE |
| Multi-seller policy | Fail-closed formal gate | IMPLEMENTATION GATE |

## 34. Implementation Readiness Gate

All remaining implementation contradictions are resolved. Every state-changing operation has one initiating surface or is explicitly internal-only. Idempotency and tracking ownership are singular. Assignment access is explicit. Attempts and transactional intermediate semantics are explicit. Lock ordering is canonical. Formal gates remain fail-closed. Job 2.10 architecture is unchanged.

**PASS — Implementation Specification Ready for Completion Verification**

This PASS means the specification is deterministic for infrastructure implementation. It does not enable delivery-originated `DELIVERED` or multi-seller task creation before their formal gates open.

## 35. Final Reconciliation Table

| Issue | Correction | Status |
|---|---|---|
| Idempotency ownership | Delivery Service owns command idempotency; Order State Service owns transition/version authority | CLOSED |
| Tracking ownership | Order State Service owns approved order tracking effect | CLOSED |
| Duplicate completion APIs | `/complete` is sole success path | CLOSED |
| Domain/API authority mismatch | Every operation has one API or explicit internal-service entry | CLOSED |
| Proposed access ambiguity | Allocation state separated from operational access | CLOSED |
| `DELIVERY_ATTEMPTED` semantics | Transactional intermediate; finalized attempt is persisted | CLOSED |
| Idempotency persistence | New `delivery_command_idempotency` entity | CLOSED |
| Transaction consistency | All commands use canonical lock hierarchy | CLOSED |
| Formal implementation gates | Preserved and sequenced fail-closed | CLOSED |

## FINAL RESULT

```text
Job 2.10 Architecture Closed
        ->
Job 2.11 Final Implementation Specification Reconciled
        ->
Job 2.11 Completion Verification
        ->
Controlled implementation with formal gates enforced fail-closed
```

`Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final.md` is documentation-only. No source code, migration, route, service, middleware, UI, test, order lifecycle, QR, escrow, or admin architecture was changed.
