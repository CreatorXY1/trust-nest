> **SUPERSEDED — Job 2.11 Post-Re-Examination Correction (2026-09-24).** This historical artifact remains for traceability only. It is not governing authority where it conflicts with the Business Identity Architecture Decision, canonical I-01–I-32 ledger, corrected Implementation Plan, or Final Reconciled Specification.

# Job 2.11 — Delivery Actor Implementation Specification and Technical Design

## Correction / Final Reconciliation Pass

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Infrastructure specification ready; delivery completion is explicitly gated where repository evidence is insufficient.  
**Scope:** Documentation-only correction. No source, schema, migration, route, middleware, service, client, test, order, QR, escrow, or admin implementation was changed.

## 1. Executive Summary

Job 2.10 remains architecturally closed. This refinement corrects implementation-level contradictions in the original Job 2.11 specification without changing its architecture.

The canonical implementation chain is:

```text
seller user
  -> active business membership
  -> internal Delivery Capability
  -> active Delivery Assignment
  -> Delivery Task
  -> Delivery Service
  -> controlled Order State transition
  -> existing downstream escrow eligibility
```

The external path remains separate:

```text
external provider subject
  -> provider relationship/authorization
  -> active Delivery Assignment
  -> Delivery Task
```

The following decisions are now canonical:

- Every mutating command locks records in one order: **Task -> current/active Assignment(s) -> Order -> Attempt/idempotency/audit -> dependent side effects**.
- A Delivery Attempt is an immutable finalized outcome. Start activity is audit/history, not a mutable attempt row.
- Capability `ACTIVE <-> SUSPENDED`; `REVOKED` is terminal. Re-enabling a revoked worker creates a new capability authorization record and never reopens old capability or assignment history.
- `delivery_tasks` does not persist `current_assignment_id`. The active primary assignment is derived from `delivery_assignments`.
- `predecessor_assignment_id` is the sole successor-history reference. No successor pointer is stored.
- Ordinary seller APIs are never admin APIs. Admin uses only `/api/admin/delivery/interventions` for governed intervention.
- `DELIVERED` eligibility is an explicit fail-closed implementation gate because the repository does not define a dedicated delivery completion policy.
- Multi-seller delivery is an explicit implementation gate, not an established business rule. The initial implementation must reject it with `DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` until policy is decided.
- No `accept-on-behalf` authority is assumed. Acceptance is performed by the assigned actor only unless a future repository-backed policy explicitly adds another operation.

Infrastructure can be implemented against this document. Delivery-originated `DELIVERED` must remain disabled until `DELIVERY_COMPLETION_POLICY` is decided, encoded, and tested.

## 2. Source and Evidence Hierarchy

1. Current repository implementation, schema, routes, services, middleware, clients, and tests.
2. `Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md`.
3. `Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`.
4. `Job_2.9.1_Delivery_Actor_Architecture_and_Boundary_Investigation.md`.
5. `Job_2.9_Seller_Owned_Delivery_and_Fulfillment_Architecture_Audit.md`.
6. Older documentation only as historical context.

Job 2.10 decisions are not reopened. A missing repository implementation is treated as an implementation prerequisite, not as permission to redesign the architecture.

## 3. Repository Baseline

The repository provides:

- `users.role` values `buyer`, `seller`, and `admin`; no delivery role.
- `businesses`, `business_memberships`, and live business/member checks in `BusinessRepository` and `SellerMembershipService`.
- Seller membership roles `OWNER`, `MANAGER`, and `STAFF`; no delivery capability.
- Governed Model A through `admin_assignments`, `adminPolicy.cjs`, `requireModuleAccess`, and `requirePermissionCheck`.
- `orders` with statuses through `COMPLETED`, legacy courier metadata, and order items keyed by seller.
- `OrderRepository.withTransaction`, `FOR UPDATE` patterns, and `OrderService` status/logistics boundaries.
- Buyer-bound signed, expiring, one-time, transactional QR handover in `BuyerService` and `qrToken.cjs`.
- `order_tracking`, synthetic location projections, Socket.IO notifications, and separate escrow/ledger/audit services.
- Seller web and governed admin Electron clients, but no delivery execution or assignment client.

The repository does **not** provide delivery capability, profile, provider authorization, task, assignment, attempt, delivery audit, delivery service, order-state service, or worker API tables/routes.

The current broad admin status endpoint is not a delivery actor endpoint. It may perform financial side effects and remains governed by the existing admin policy. Delivery actors must never use it.

Repository evidence does not establish:

- exact seller Owner/Manager capability-management permission mapping;
- a dedicated source-state and condition policy for delivery-originated `DELIVERED`;
- a multi-seller delivery obligation policy;
- external provider authentication;
- completion evidence retention.

## 4. Job 2.10 Architecture Traceability

| Job 2.10 invariant | Canonical implementation design | Repository anchor | Status |
|---|---|---|---|
| Seller user identity | Internal subject is `users.id` with `role = seller`; no new role. | `schema.sql`, `auth.cjs` | CLOSED |
| Active business membership | Live membership/business checks precede capability and assignment checks. | `BusinessRepository`, `business_memberships` | CLOSED |
| Internal Delivery Capability | Separate business/user authorization record. | Existing membership pattern | CLOSED |
| External authorization | Separate provider relationship/subject path. | Courier metadata is not identity | CLOSED |
| Profile metadata | Optional profile cannot authorize delivery. | No current profile | CLOSED |
| One task per obligation | Unique business/order obligation task by default. | `orders`, `order_items` | CLOSED |
| Assignment separation | Assignment is separate from task and `admin_assignments`. | `admin_assignments` is admin-only | CLOSED |
| One active primary assignment | Partial unique index on active primary assignment per task. | Existing partial-index pattern | CLOSED |
| Reassignment continuity | Close old assignment; create successor with predecessor pointer; same task. | Job 2.10 refined ADR | CLOSED |
| Immutable attempts | Finalized outcome row; retry creates a new row. | No conflicting current model | CLOSED |
| Delivery Service | New bounded command/authorization service. | Existing DI service pattern | CLOSED |
| Order State Service | Sole owner of controlled global status transition. | `OrderService`/`OrderRepository` boundary | CLOSED |
| Completion gate | `DELIVERED` disabled until formal eligibility policy is decided/tested. | No current delivery policy | IMPLEMENTATION GATE |
| QR isolation | Delivery cannot mint, consume, verify, or bypass buyer QR. | `BuyerService`, `qrToken.cjs` | CLOSED |
| Escrow separation | Delivery has no financial authority. | `EscrowService`, release job | CLOSED |
| Seller/admin boundary | Seller APIs for seller authorities; admin intervention API for Model A. | Seller guards/admin policy | CLOSED |
| No expansion | No delivery role, department, multi-leg, GPS, offline, mobile, or concurrent workers. | Job 2.10 non-goals | CLOSED |

## 5. Identity and Authorization Design

### 5.1 Internal actor

```text
Authenticated seller user
AND active business membership
AND active internal Delivery Capability
AND active primary assignment for the task
AND assignment actor_user_id = authenticated user
AND operation/state predicate passes
```

User, membership, business, seller-owner, capability, assignment, task, and order data are re-read server-side. Token business claims and request actor/business IDs are never authoritative.

### 5.2 External actor

```text
Authenticated provider subject
AND active provider relationship/authorization
AND active primary assignment for the task
AND assignment subject matches authenticated provider subject
AND operation/state predicate passes
```

External execution is disabled until a provider authentication and replay-protection prerequisite exists.

### 5.3 Authority rule

```text
Identity
  -> affiliation
  -> delivery authorization
  -> assignment
  -> task execution
  -> order state
  -> escrow eligibility
```

Capability/profile, assignment/task, delivery/order-state, QR, and escrow authorities are never collapsed into one permission.

## 6. Delivery Capability Design

### 6.1 Canonical record

`delivery_capabilities` is one current authorization record per `(business_id, user_id)` with immutable lifecycle history in delivery audit records.

Required fields: UUID `id`; `business_id` FK; `user_id` FK; `status`; `created_by`; `status_reason`; `effective_from`; optional `effective_until`; `version`; `created_at`; `updated_at`.

Statuses are exactly `ACTIVE`, `SUSPENDED`, and `REVOKED`. Hard deletion is prohibited for historical capability records.

Use a partial unique index enforcing one non-revoked current capability row per `(business_id, user_id)`. A new row is permitted only after the prior row is `REVOKED`; it must not be treated as reopening the prior row.

### 6.2 Canonical lifecycle

```text
ACTIVE <-> SUSPENDED
ACTIVE -> REVOKED
SUSPENDED -> REVOKED
```

`REVOKED` is terminal. `SUSPENDED -> ACTIVE` is capability restoration. `ACTIVE -> REVOKED` or `SUSPENDED -> REVOKED` ends that record permanently. Re-enabling a revoked worker creates a new capability authorization record with new identity/history, subject to active membership and business checks.

Capability restoration is not assignment restoration. Restoring a suspended capability does not reopen revoked, reassigned, declined, cancelled, or closed assignments. A new capability record never silently reopens historical assignments.

Capability status is effective only when the user is an active seller, the membership and business are active, the seller owner is valid, and the business is not suspended. A membership or user suspension fails delivery authorization immediately.

### 6.3 Authority

Owner has seller-management authority. Manager receives only capability operations explicitly supported by the existing seller authorization policy; this mapping remains an implementation gate, not a new power. Staff receives no capability-management authority by default. Admin may intervene only through Model A intervention.

## 7. Delivery Profile Design

`delivery_profiles` is optional operational metadata, not authorization. It has a business, subject type, subject reference, display name, optional dispatch identifier, bounded operational metadata, version, and timestamps.

Profile creation or update never creates, restores, or activates capability/provider authorization. It must not store payment, wallet, escrow, unnecessary buyer PII, credentials, GPS, or device tracking data.

## 8. External Provider Authorization Design

Use separate provider, provider-business relationship, provider-subject, and provider-authorization records. External subjects never enter `business_memberships` by implication. Assignment stores the external subject type and provider references.

Provider authorization has status, validity window, scopes limited to delivery, creator/revoker, reason, and audit attribution. Every external command revalidates it. Carrier APIs are out of scope. Execution remains disabled until provider authentication, subject binding, replay protection, and provider-scoped projections exist.

## 9. Delivery Task Data Model

Canonical table: `delivery_tasks`.

| Field | Requirement |
|---|---|
| `id` | UUID primary key. |
| `business_id` | Required FK to `businesses`; one task belongs to one business. |
| `order_id` | Required FK to `orders`. |
| `obligation_key` | Required stable obligation key. |
| `status` | `NOT_STARTED`, `IN_PROGRESS`, `DELIVERY_ATTEMPTED`, `FAILED`, `COMPLETED`, `RETURNED`, `CANCELLED`. |
| `version` | Required optimistic version. |
| lifecycle timestamps | Start/completed/returned/cancelled timestamps as applicable. |
| `terminal_reason` | Required when return/cancel policy requires it. |
| creator/timestamps | Audit creator plus created/updated timestamps. |

Canonical constraints:

- Unique `(business_id, obligation_key)`.
- Unique `(business_id, order_id)` for the default one-obligation model.
- **No `current_assignment_id` column.**
- Active assignment is derived only from `delivery_assignments`.
- Terminal task states cannot be retried.
- Tasks are not created per actor, assignment, retry, or attempt.

Task creation is synchronous in the delivery-obligation command. Event-driven creation is not an alternative in this specification. For the initial one-business model, multi-seller orders are fail-closed under the explicit gate in Section 36.

## 10. Delivery Assignment Data Model

Canonical table: `delivery_assignments`.

Required fields: UUID `id`; `task_id` FK; `business_id` FK; `actor_subject_type`; exactly one internal user or external provider subject identity; `is_primary` boolean; assignment `status`; creator; acceptance/closure timestamps; reason; `predecessor_assignment_id`; `version`; created/updated timestamps.

There is **no `successor_assignment_id`**. The successor is queried by `predecessor_assignment_id`.

Use a check constraint for identity XOR:

```text
INTERNAL_USER  => actor_user_id is present and provider fields are null
EXTERNAL_PROVIDER => provider_id and provider_subject_id are present and actor_user_id is null
```

Use the canonical partial unique index:

```text
UNIQUE (task_id)
WHERE is_primary = TRUE
  AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED')
```

The active assignment is always queried as:

```text
WHERE task_id = $1
  AND is_primary = TRUE
  AND status IN ('PROPOSED', 'ASSIGNED', 'ACCEPTED')
```

Reassignment sets the old row to `REASSIGNED` and inserts one successor row with `predecessor_assignment_id = old.id` in the same transaction. The task ID does not change.

## 11. Delivery Attempt Model

Canonical table: `delivery_attempts` contains finalized, immutable outcomes only.

| Field | Requirement |
|---|---|
| `id` | UUID primary key. |
| `task_id` | Required FK. |
| `assignment_id` | Required FK. |
| `business_id` | Required FK matching task and assignment. |
| actor snapshot | Subject type and authenticated actor/provider reference. |
| `attempt_number` | Positive, unique per task. |
| `outcome` | Exactly `SUCCEEDED`, `FAILED`, `RETURNED`, or `CANCELLED`. |
| `failure_reason` | Required for `FAILED`; bounded. |
| evidence | Optional bounded metadata/reference. |
| correlation | Required correlation/request ID. |
| timestamps | Occurred and created timestamps. |

Attempt rows are append-only in normal operation. They are never changed from one outcome to another and never deleted to enable a retry. Start activity is recorded in delivery audit/history, not in `delivery_attempts`.

A retry on the same task creates a new attempt number and immutable finalized outcome. No attempt has a mutable `STARTED` state.

## 12. Assignment State Machine

| Current | Action | Actor | Preconditions | Next | Task effect | Audit |
|---|---|---|---|---|---|---|
| none | create/propose | Owner or policy-authorized Manager | Same business; capability/provider active; no active primary | `PROPOSED` | None | Required |
| `PROPOSED` | assign/activate | Seller management policy only | Same checks; task non-terminal | `ASSIGNED` | None | Required |
| `ASSIGNED` | accept | Assigned actor only | Own row; live authorization; version matches | `ACCEPTED` | None; not task start | Required |
| `ASSIGNED` | decline | Assigned actor only | Own row; reason required | `DECLINED` | Task remains `NOT_STARTED` | Required |
| `ASSIGNED` | revoke | Seller management or governed admin intervention | Reason; task lock first | `REVOKED` | Same task remains traceable | Required |
| `ASSIGNED` | reassign | Seller management or governed admin intervention | Reason; successor independently authorized | `REASSIGNED` | Same task; successor row | Required |
| `ACCEPTED` | reassign | Seller management or governed admin intervention | Same | `REASSIGNED` | Same task; successor row | Required |
| `ASSIGNED`/`ACCEPTED` | cancel | Seller management or governed admin intervention | Reason; policy allows | `CANCELLED` | Task cancellation is separate | Required |
| active assignment | close | Delivery Service after task disposition | Task outcome no longer requires assignment | `CLOSED` | None | Required |

No actor accepts on behalf of another actor. No Staff management authority is inferred from execution capability. Admin never uses seller routes; admin intervention is recorded through the dedicated Model A path.

## 13. Task State Machine

| Current | Action | Actor | Preconditions | Next | Order effect | Attempt/audit effect |
|---|---|---|---|---|---|---|
| `NOT_STARTED` | start | Assigned actor | Accepted active assignment | `IN_PROGRESS` | None | Audit start event only |
| `IN_PROGRESS` | finalize success | Assigned actor | Delivery-stage outcome; completion gate open | `DELIVERY_ATTEMPTED`, then `COMPLETED` in one transaction | Order State Service may set eligible `DELIVERED` | Immutable `SUCCEEDED` attempt + audit |
| `IN_PROGRESS` | finalize failure | Assigned actor | Failure reason | `DELIVERY_ATTEMPTED`, then `FAILED` | No `DELIVERED` | Immutable `FAILED` attempt + audit |
| `IN_PROGRESS` | finalize return | Assigned actor or authorized disposition | Return reason/evidence | `DELIVERY_ATTEMPTED`, then `RETURNED` | Separate order policy; not implied | Immutable `RETURNED` attempt + audit |
| `IN_PROGRESS` | finalize cancellation | Authorized seller/admin path | Cancellation reason | `DELIVERY_ATTEMPTED`, then `CANCELLED` | Separate order policy | Immutable `CANCELLED` attempt + audit |
| `FAILED` | retry | Valid current/successor actor | Non-terminal task; valid assignment | `IN_PROGRESS` | None | Audit retry event; later new attempt |
| `NOT_STARTED`/`IN_PROGRESS`/`FAILED` | cancel task | Seller management or governed admin | Reason; state valid | `CANCELLED` | Separate Order State command if approved | Audit |
| terminal | any ordinary command | Any | Never valid | unchanged | None | Rejection/duplicate telemetry |

The canonical failed retry is:

```text
IN_PROGRESS -> DELIVERY_ATTEMPTED + immutable FAILED attempt -> FAILED
FAILED -> IN_PROGRESS
```

A successful attempt is finalized as `SUCCEEDED` before the task becomes `COMPLETED`. A return or cancellation finalizes its own immutable outcome. Prior attempts remain unchanged.

## 14. Delivery Service Design

Delivery Service owns capability/provider checks, assignments, tasks, immutable attempts, delivery audit, projections, commands, and idempotency. It does not replace authentication, seller authorization, Model A admin policy, Order State Service, QR, Escrow, or disputes.

Every mutating operation uses one transaction and the canonical lock order in Section 28. Socket.IO is emitted only after commit. Delivery SQL remains in delivery repositories and does not move into BuyerService, EscrowService, or clients.

## 15. Order State Service Design

Order State Service is the only future delivery caller allowed to perform a delivery-originated global order transition. It owns order locking, status transition validation, the eligibility gate, idempotency/version result, approved tracking, and post-commit notification.

Delivery Service must not call `/api/admin/orders/:id/status`. Delivery actors never write `orders.status`. QR and escrow remain separate.

## 16. Delivery Completion Design

### 16.1 Completion command

```text
completeDelivery({
  taskId,
  assignmentId,
  expectedTaskVersion,
  expectedAssignmentVersion,
  idempotencyKey,
  boundedEvidence,
  correlationId
})
```

Authenticated actor identity is session-derived. Business and order are task-derived. The command is rejected while `DELIVERY_COMPLETION_POLICY = IMPLEMENTATION GATE`.

When enabled, the transaction locks Task, active/current Assignment(s), Order, then idempotency/attempt/audit records. It verifies authorization, assignment ownership, task state, versions, evidence, and the exact eligibility policy. It atomically finalizes a `SUCCEEDED` attempt, completes the task, calls Order State Service for eligible `DELIVERED`, records audit/tracking, and commits.

Duplicate exact commands return the original result. Reused keys with different payloads return `409 IDEMPOTENCY_KEY_REUSED`. Stale or reassigned commands return `409 STALE_ASSIGNMENT` or `403 ASSIGNMENT_NOT_ACTIVE`. Concurrent completion produces one committed result and no duplicate tracking or financial effect.

### 16.2 `DELIVERED` eligibility gate

Repository inspection establishes order states and current admin/buyer transitions but does not establish a dedicated delivery-originated completion policy. Therefore:

```text
DELIVERY_COMPLETION_POLICY = IMPLEMENTATION GATE
```

Until the gate is decided and tested:

- task, assignment, attempt, audit, and fail-closed command infrastructure may be implemented;
- completion endpoint may exist but must return `409 DELIVERY_COMPLETION_NOT_ENABLED`;
- Delivery Service must not mutate `orders.status`;
- no delivery-originated `DELIVERED`, tracking milestone, or financial downstream effect is enabled.

The gate must define source order states, payment/order conditions, disallowed states, multi-seller behavior, transaction tests, and downstream escrow regression tests. No source state is guessed in this document.

## 17. Tracking Integration

Task/assignment/attempt history is durable internal operational history. Existing `order_tracking` receives delivery milestones only after the completion gate is opened and the Order State Service commits an approved transition. Synthetic locations and Socket.IO remain projections/notifications, not worker identity or authority.

Start, failure, return, cancellation, duplicate, stale, and authorization events remain internal unless a separately approved buyer-visible milestone exists. Worker/provider identity is not exposed in buyer tracking by default.

## 18. QR Handover Boundary

The existing buyer-bound signed, expiring, one-time, transactionally consumed QR flow remains unchanged. Delivery actors cannot mint, consume, verify as buyer, or bypass QR. Delivery completion is not `HANDOVER_VERIFIED`; QR verification is not assignment evidence.

## 19. Escrow/Finance Boundary

```text
Delivery authority != Order State authority != Escrow authority
```

Delivery Service has no wallet, escrow, ledger, settlement, refund, freeze, adjustment, or dispute authority. Existing escrow logic may observe a committed eligible order state only through its existing downstream rules. Duplicate task completion cannot duplicate settlement.

## 20. Seller Portal Design

Seller APIs are restricted to seller-side authorities. Owner has seller management authority. Manager receives only existing explicitly granted seller authority; no delivery-specific Manager power is assumed. Staff executes own assigned tasks only unless existing policy explicitly grants another operation.

Seller management includes business-scoped capability/profile views, assignment creation/revocation/reassignment/cancellation where policy permits, and history. There is no `accept-on-behalf` operation. Capability restoration does not reopen assignments; revoked capability re-enablement creates a new capability record.

Payment, wallet, escrow, unrelated buyer PII, and unrelated business data are excluded.

## 21. Delivery Execution Surface

The restricted execution surface supports authenticated assigned-task retrieval, minimal order projection, own assignment accept/decline, start, finalized attempt outcome, retry, return/cancellation requests where allowed, and completion only after the completion gate opens.

Backend checks are authoritative for identity, affiliation, capability/provider authorization, assignment, task, order, QR, and escrow. Client claims and navigation never authorize operations.

## 22. External Provider Boundary

External provider execution remains disabled until authentication, provider subject binding, validity checks, replay protection, and provider-scoped projection exist. Courier tracking metadata is not provider identity. External subjects never become seller members by implication.

## 23. Admin Intervention Design

Admin intervention uses only:

```text
POST /api/admin/delivery/interventions
```

It requires an authenticated admin, active `admin_assignments`, `FULFILLMENT_AND_LOGISTICS`, required module and permission, a reason, and audit attribution. It may perform only explicitly governed exceptional intervention such as emergency reassignment, force cancellation, investigation, or correction.

Admin does not execute seller commands through `/api/seller/delivery/*`, does not accept assignments as a worker, and does not turn `admin_assignments` into `delivery_assignments`. Internal service calls from this route must carry an explicit `GOVERNED_ADMIN_INTERVENTION` context and cannot bypass task/order locks or state validation.

## 24. API Specification

All routes authenticate first. Request actor IDs and authoritative business IDs are not accepted from clients.

### 24.1 API matrix

| Method | Route | Actor | Purpose | Auth | Transaction | Idempotency |
|---|---|---|---|---|---|---|
| `GET` | `/api/seller/delivery/capabilities` | Owner/Manager per existing policy | Business capability list | Seller membership + policy | Read | N/A |
| `POST` | `/api/seller/delivery/capabilities` | Owner/Manager per existing policy | Create capability | Seller policy; no admin | Yes | Required |
| `PATCH` | `/api/seller/delivery/capabilities/:id` | Owner/Manager per existing policy | Suspend/revoke/restore suspended capability | Seller policy; revoked cannot restore | Yes | Required |
| `GET` | `/api/seller/delivery/profiles` | Owner/Manager per existing policy | Business profile list | Seller management scope | Read | N/A |
| `PUT` | `/api/seller/delivery/profiles/:subjectId` | Owner/Manager per existing policy | Metadata update | Seller management scope | Yes | Required |
| `GET` | `/api/seller/delivery/assignments` | Seller management or assigned actor | Business/own assignments | Scope-specific seller predicate | Read | N/A |
| `POST` | `/api/seller/delivery/assignments` | Owner/Manager per existing policy | Create assignment | Same business + active capability/provider | Yes | Required |
| `POST` | `/api/delivery/assignments/:id/accept` | Assigned actor only | Accept own assignment | Own active assignment | Yes | Required |
| `POST` | `/api/delivery/assignments/:id/decline` | Assigned actor only | Decline own assignment | Own assignment + reason | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/revoke` | Owner/Manager per existing policy | Revoke assignment | Seller management only | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/reassign` | Owner/Manager per existing policy | Reassign same task | Seller management only | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/cancel` | Owner/Manager per existing policy | Cancel assignment | Seller management only | Yes | Required |
| `GET` | `/api/delivery/tasks` | Assigned actor | Own task list | Assignment predicate | Read | N/A |
| `GET` | `/api/delivery/tasks/:id` | Assigned actor; seller management for business projection | Task projection | Scope-specific predicate | Read | N/A |
| `POST` | `/api/delivery/tasks/:id/start` | Assigned actor | Start task | Accepted active assignment | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/outcome` | Assigned actor | Finalize immutable success/failure/return/cancel attempt | Active assignment; completion gate for success | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/retry` | Assigned actor only, or seller management only if existing policy grants it | Retry same task | `FAILED` + valid assignment | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/complete` | Assigned actor | Completion command | Gate open + active assignment | Yes | Required |
| `GET` | `/api/seller/delivery/history` | Owner/Manager per existing policy | Business history | Seller management scope | Read | N/A |
| `POST` | `/api/admin/delivery/interventions` | Governed admin | Exceptional intervention | Model A team/module/permission/reason | Yes | Required |

There is no admin authorization on ordinary seller routes. There is no seller authorization on the admin intervention route.

### 24.2 DTOs

Capability: `{ id, businessId, userId, status, effectiveFrom, effectiveUntil, statusReason, version }`.

Assignment: `{ id, taskId, businessId, subjectType, subjectDisplayName, status, predecessorAssignmentId, createdAt, acceptedAt, closedAt, reason, version }`.

Task: `{ id, businessId, orderId, status, version, activeAssignment, createdAt, updatedAt, lastFinalizedAttempt }`. `activeAssignment` is query-derived; no task pointer is returned as authoritative state.

Attempt: `{ id, taskId, assignmentId, attemptNumber, outcome, failureReason, occurredAt, correlationId }`. No `STARTED` outcome.

Completion/outcome/retry/reassign request: `{ expectedTaskVersion, expectedAssignmentVersion, idempotencyKey, reason?, boundedEvidence?, correlationId }`. Authenticated actor is never a body field.

### 24.3 Error matrix

| Condition | HTTP/domain error | Safe message | Audit | Retryable |
|---|---|---|---|---|
| Missing/invalid auth | `401 AUTH_REQUIRED` | Authentication required | Security | After re-auth |
| Wrong subject type | `403 SUBJECT_NOT_ELIGIBLE` | This account cannot perform delivery operations | Security | No |
| Cross-business/forged ID | `404 RESOURCE_NOT_FOUND` or `403 SCOPE_DENIED` | Delivery resource not found | Security | No |
| Inactive membership/capability/provider | `403 AUTHORIZATION_REVOKED` | Delivery authorization is no longer active | Security + delivery | No until restored |
| No active assignment | `403 ASSIGNMENT_NOT_ACTIVE` | This task is not assigned to you | Security | No |
| Invalid state | `409 INVALID_STATE` | This action is not available now | Delivery | After state change |
| Stale version | `409 STALE_ASSIGNMENT` | The task changed; refresh and try again | Concurrency | Yes after refresh |
| Duplicate key | Prior `200` or `409 IDEMPOTENCY_KEY_REUSED` | Request already processed / key already used | Duplicate telemetry | Exact duplicate only |
| Completion gate closed | `409 DELIVERY_COMPLETION_NOT_ENABLED` | Delivery completion is not enabled for this order | Delivery | No until gate opens |
| Multi-seller order | `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` | This delivery order requires supported fulfillment handling | Delivery | No until policy/support exists |
| Ineligible order after gate | `409 DELIVERY_NOT_ELIGIBLE` | Delivery cannot be completed in the current order state | Delivery | After disposition |
| Invalid outcome/evidence | `422 VALIDATION_ERROR` | Check the submitted delivery details | Validation | After correction |
| DB/transient failure | `503 DELIVERY_TEMPORARILY_UNAVAILABLE` | Delivery service is temporarily unavailable | Operational | Bounded retry |
| QR/escrow operation | `403 OPERATION_NOT_PERMITTED` | This action is not part of delivery execution | Security | No |

## 25. DTO and Privacy Projection Specification

Repository queries must scope by assignment/business relationship before mapping. Assigned actors receive only minimum buyer display name, required delivery address, masked/relay contact if justified, limited item summary, seller display name, filtered notes, task/assignment state, and their attempt history.

Exclude payment, wallet, escrow, ledger, settlement, full buyer email, unrelated orders, unrelated sellers, private dispute data, and unnecessary PII. Admin receives only Model A intervention scope. External providers receive provider-scoped projections.

## 26. Authorization Predicate Matrix

| Operation | Internal Seller Actor | External Courier | Seller Owner | Seller Manager | Seller Staff | Admin |
|---|---|---|---|---|---|---|
| View own task/order | Active membership + capability + own assignment | Active provider auth + own assignment | Only own assignment or existing management scope | Only existing management scope | Own assignment | Governed intervention scope only |
| Accept/decline | Own assignment only | Own assignment only | Only if assigned | Only if assigned | Only if assigned | Never ordinary acceptance |
| Start/outcome/retry/complete | Own valid assignment and task state | Own valid assignment and task state | Only if assigned | Only if assigned | Own assignment | Intervention only, not worker execution |
| Manage capability/profile | No | Provider controls provider authorization | Existing seller authority | Existing seller authority only | No by default | Governed intervention only |
| Create/revoke/reassign/cancel assignment | No | No | Existing seller authority | Existing seller authority only | No by default | Dedicated intervention only |
| View business history | Own history only | Own provider history | Existing seller authority | Existing seller authority only | No by default | Governed scope |
| Direct order/QR/escrow mutation | Never | Never | Never through delivery API | Never through delivery API | Never | Existing separate governed authorities only |

Every predicate is server-side and transactionally revalidated.

## 27. Audit Design

Delivery operational audit records capability lifecycle, profile changes, assignment transitions, task starts, immutable outcomes, retries, completion-gate rejections, stale/duplicate commands, and authorization denials. Each record carries subject type/identity, business, order, task, assignment, prior/result state, reason, bounded evidence reference, correlation ID, idempotency hash, timestamp, and justified session metadata.

Capability events are `CAPABILITY_CREATED`, `CAPABILITY_ACTIVATED`, `CAPABILITY_SUSPENDED`, `CAPABILITY_RESTORED`, and `CAPABILITY_REVOKED`. There is no capability restore event for `REVOKED`; a new capability record emits `CAPABILITY_CREATED` with reference to prior history.

Attempt events distinguish `TASK_STARTED` from finalized `ATTEMPT_SUCCEEDED`, `ATTEMPT_FAILED`, `ATTEMPT_RETURNED`, and `ATTEMPT_CANCELLED`. No audit event implies mutation of an immutable attempt row.

Operational delivery history, security audit, order tracking, financial audit, and case/dispute history remain separate but correlated.

## 28. Transaction and Concurrency Design

### 28.1 One canonical lock hierarchy

Every mutating command uses this exact order, with no exception:

```text
1. Delivery Task
2. Current/active Delivery Assignment(s)
3. Order
4. Attempt / idempotency / audit records
5. Dependent side-effect records where required
```

If a command does not need a level, it skips it; it never acquires a later level before an earlier required level. This ordering prevents one command from waiting on Assignment while another holds Assignment and waits on Task, reducing cyclic waits and deadlock risk. It is the only lock hierarchy in this specification.

### 28.2 Command transaction table

| Command | Canonical transaction behavior |
|---|---|
| Assignment creation | Lock Task; verify non-terminal/task business; lock active Assignment(s); verify no active primary; verify target auth; lock Order if order conditions are checked; insert assignment/idempotency/audit. |
| Acceptance | Lock Task first; lock current Assignment; verify own status/version/live auth; lock Order only if task/order condition is required; write assignment/audit. |
| Decline | Lock Task first; lock current Assignment; verify own row/reason; write assignment/audit. |
| Revocation | Lock Task first; lock current Assignment; verify seller/admin authority; lock Order only if order disposition is part of the command; write assignment/audit. |
| Reassignment | Lock Task; lock current active Assignment(s); verify state and successor authorization; lock Order if required; set old `REASSIGNED`, insert successor with predecessor ID, write audit. |
| Start | Lock Task; lock current Assignment; verify accepted actor/version; write task version and `TASK_STARTED` audit. |
| Finalized attempt outcome | Lock Task; lock current Assignment; lock Order only when order effect is required; allocate attempt number; insert immutable finalized attempt; update task; write audit. |
| Failure | Same finalized-outcome transaction; `FAILED` attempt and task state are committed together. |
| Retry | Lock Task; lock current Assignment; verify `FAILED`, non-terminal, and actor; write task `IN_PROGRESS`, new version, and retry audit. |
| Completion | Lock Task; lock current Assignment(s); lock Order; check idempotency/versions; enforce completion gate and eligibility; insert immutable `SUCCEEDED` attempt; call Order State Service; update task; write audit/tracking; commit. |
| Return | Lock Task; lock current Assignment; lock Order if approved order effect exists; insert immutable `RETURNED` attempt; update task; write audit. |
| Cancellation | Lock Task; lock current Assignment; lock Order if approved order effect exists; insert immutable `CANCELLED` attempt when an attempt is being finalized, otherwise task cancellation audit; commit. |
| Admin intervention | Same Task -> Assignment -> Order -> audit hierarchy, plus Model A revalidation before mutation; never bypasses ordinary state constraints. |

Two simultaneous assignments serialize on Task and the partial unique index. Acceptance after revocation sees the locked current assignment and fails. Completion after reassignment fails its assignment/version check. Duplicate completion returns the prior idempotent result. Terminal retry fails under the Task lock. No command locks Assignment before Task.

## 29. Security Threat Model

| Threat | Control |
|---|---|
| Cross-business access | Live membership/provider relationship, capability, assignment, task, and order joins. |
| Unassigned IDOR | Assignment-scoped queries and commands. |
| Revoked/suspended actor | Live status checks on every request and transaction. |
| Forged actor/business IDs | Identity from session; business/task-derived scope. |
| Direct order status mutation | Only Order State Service can perform gated delivery transition. |
| QR bypass | Existing buyer-only QR route/service remains isolated. |
| Replay/duplicate | Idempotency key, version, immutable command/outcome records, terminal checks. |
| Race conditions | Canonical lock order, task lock, active-primary partial unique index. |
| Provider spoofing | Provider authentication/subject binding prerequisite and replay protection. |
| PII exposure | Allowlisted SQL projections and DTOs. |
| Client bypass | Backend authorization is authoritative. |

## 30. Test Strategy

| Area | Scenario | Expected result | Layer |
|---|---|---|---|
| Identity | Seller without capability, suspended membership, revoked capability | Fail closed | Unit/integration |
| Capability | Active/suspend/restore; revoke; attempt to restore revoked | Restore only suspended; revoked requires new row; history retained | Service/DB |
| Assignment | Create/accept/decline/revoke/reassign/cancel | Exact matrix; no admin on seller routes | Service/API |
| Assignment | Concurrent create/reassign; stale accept | One primary; safe conflict | Concurrency/Postgres |
| Task | One task per obligation; no pointer drift | Unique task; active assignment query-derived | DB/service |
| Attempt | Start audit; finalized success/failure/return/cancel | No `STARTED`; immutable outcome | Service/DB |
| Attempt | Retry same task | New immutable attempt number; prior row unchanged | Integration |
| Completion | Gate closed | `DELIVERY_COMPLETION_NOT_ENABLED`; no order/task/financial mutation | Integration |
| Completion | Gate later enabled with eligible/ineligible order | Exact policy behavior; one transaction | Integration/Postgres |
| Completion | Duplicate/stale/concurrent | One result; no duplicate tracking/settlement | Concurrency/financial |
| Multi-seller | Task creation for multi-seller order | Explicit `DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER` | Integration |
| Admin boundary | Admin calls seller route | Rejected; intervention route required | Security/API |
| Seller boundary | Staff attempts management; manager beyond existing policy | Rejected | Authorization |
| QR | Delivery actor attempts QR operation | Rejected; buyer QR regression passes | Security/regression |
| Escrow | Delivery actor attempts financial operation | Rejected; downstream settlement remains idempotent | Financial |
| Privacy | Projection includes no payment/escrow/unnecessary PII | Exact allowlist | Unit/API |
| Regression | Buyer, seller, admin, order, QR, escrow, dispute, authentication | Existing tests pass | Full regression |

## 31. Migration and Rollout Strategy

Additive delivery tables and indexes are deployed without changing existing order, QR, escrow, or admin tables. Capability rows are never inferred for all members. Existing courier metadata is not converted into actor identity.

Task creation is feature-gated and rejects multi-seller orders under the explicit implementation gate. Existing in-flight orders remain under current admin handling until a reviewed backfill/reconciliation policy exists. Completion remains disabled until the eligibility gate is opened and tested.

Rollback disables delivery commands and navigation without deleting immutable delivery history. Existing buyer, seller, admin, QR, escrow, and dispute paths remain governed by their existing boundaries.

## 32. Observability

Use existing structured security/service logging. Include correlation ID, task ID, assignment ID, order ID, business ID, subject type, transition, result, error code, lock/concurrency result, and latency. Never log QR payloads, tokens, payment data, full addresses, or unmasked PII.

Monitor authorization denials, capability revocation, race conflicts, stale versions, duplicate commands, completion-gate rejections, multi-seller rejections, deadlocks/rollbacks, task/order mismatches, missing tasks, and governed admin intervention. Socket.IO is post-commit notification only.

## 33. Implementation Dependencies

### Existing reusable infrastructure

PostgreSQL transactions and locks; UUID/check/partial-index patterns; users/businesses/memberships; seller context and auth; Model A admin policy; order repository; tracking/Socket.IO; buyer QR; escrow/ledger/audit; existing clients and tests.

### Extensions required

Capability/provider predicates; delivery repositories/service/controllers; Order State Service; seller management and execution projections; delivery operational audit; post-commit notifications; concurrency/idempotency harness.

### New components required

Delivery capability/profile/provider/task/assignment/attempt/idempotency/audit records; delivery routes and DTOs; restricted execution surface; reconciliation telemetry.

### Formal implementation gates

- `SELLER_CAPABILITY_MANAGEMENT_POLICY`: exact Owner/Manager mapping.
- `DELIVERY_COMPLETION_POLICY`: exact eligible source states and conditions for `DELIVERED`.
- `MULTI_SELLER_DELIVERY_POLICY`: whether and how multi-seller obligations are supported.
- `EXTERNAL_PROVIDER_AUTHENTICATION`: provider execution prerequisite.
- `DELIVERY_EVIDENCE_RETENTION`: bounded evidence and retention decision.

## 34. Explicit Non-Goals

No delivery role, delivery department, courier-admin role, multi-leg delivery, concurrent active workers, GPS, offline support, native mobile implementation, advanced proof-of-delivery, carrier integration, new escrow mechanism, new QR mechanism, unrelated order-state redesign, or direct financial/dispute authority.

## 35. Traceability Matrix

| Decision | Canonical design | Repository anchor | Result |
|---|---|---|---|
| Identity | Seller user or external provider subject | `users`, auth, Job 2.10 | CLOSED |
| Capability | `ACTIVE <-> SUSPENDED`; `REVOKED` terminal; new row to re-enable | Membership lifecycle pattern | CLOSED |
| Assignment active state | Derived query; no task pointer | Partial unique-index pattern | CLOSED |
| Successor history | `predecessor_assignment_id` only | New immutable history design | CLOSED |
| Attempts | Immutable finalized outcomes; start audit only | Existing audit/transaction patterns | CLOSED |
| Lock order | Task -> Assignment -> Order -> attempt/idempotency/audit -> effects | Existing `FOR UPDATE` patterns | CLOSED |
| Seller/admin API | Seller routes for seller authorities; admin intervention route only | Seller guards and Model A | CLOSED |
| Completion | Fail-closed until `DELIVERY_COMPLETION_POLICY` | No current delivery policy | IMPLEMENTATION GATE |
| Multi-seller | Fail-closed until `MULTI_SELLER_DELIVERY_POLICY` | Existing order items can identify multiple sellers; no delivery policy | IMPLEMENTATION GATE |
| Retry | Same task, new immutable attempt | Job 2.10 | CLOSED |
| QR | Buyer-only unchanged | `BuyerService`, `qrToken.cjs` | CLOSED |
| Escrow | Separate downstream finance authority | `EscrowService` | CLOSED |
| Admin | Governed Model A intervention, not delivery actor | `admin_assignments`, `adminPolicy.cjs` | CLOSED |

## 36. Implementation Readiness Gate

### Infrastructure specification

The following are closed and implementation-ready: canonical lock hierarchy; immutable attempt model; capability lifecycle; assignment/task foreign-key representation; predecessor-only history; seller/admin API separation; authorization predicates; privacy projections; audit separation; state machines; transaction/concurrency controls; threat controls; test coverage; migration sequencing; and observability.

**Infrastructure Specification Ready**

### Full delivery completion specification

`DELIVERY_COMPLETION_POLICY` remains an **IMPLEMENTATION GATE** because the repository does not define a dedicated delivery-originated `DELIVERED` policy. `MULTI_SELLER_DELIVERY_POLICY` also remains an **IMPLEMENTATION GATE** because repository evidence identifies multi-seller order structure but does not establish the delivery business rule.

Until both gates are decided and tested, completion remains fail-closed and multi-seller task creation is rejected with `DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`.

**Full Delivery Completion Specification: GATED — not enabled**

This is not a Job 2.10 architecture failure. It is an explicit implementation boundary.

## 37. Findings Requiring Follow-Up

1. Decide and test `DELIVERY_COMPLETION_POLICY` before enabling any delivery-originated `DELIVERED` transition.
2. Decide and test `MULTI_SELLER_DELIVERY_POLICY`; retain fail-closed rejection until then.
3. Map Owner/Manager capability and seller-management operations to existing seller authorization without adding authority.
4. Implement external provider authentication before provider execution.
5. Define bounded completion evidence and retention.
6. Keep admin intervention on the dedicated Model A route and never reuse seller APIs for admin commands.

## Final Reconciliation Table

| Correction | Result | Blocking? |
|---|---|---|
| Canonical lock order | CLOSED | No |
| Immutable attempt model | CLOSED | No |
| Capability restoration semantics | CLOSED | No |
| Assignment reference representation | CLOSED | No |
| Successor representation | CLOSED | No |
| Seller/Admin API separation | CLOSED | No |
| `DELIVERED` eligibility | IMPLEMENTATION GATE | Yes for completion only |
| Multi-seller policy | IMPLEMENTATION GATE | Yes for multi-seller task creation only |
| Unsupported authority expansion | CLOSED | No |

## FINAL RESULT

```text
Job 2.10 Architecture Closed
        ->
Job 2.11 Infrastructure Specification Ready
        ->
Formal implementation gates remain for completion eligibility and multi-seller delivery
        ->
Next Job: Controlled implementation with gates enforced fail-closed
```

`Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Refined.md` is a documentation-only correction. Delivery functionality has not been implemented.
