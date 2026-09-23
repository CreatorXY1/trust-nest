> **SUPERSEDED — Job 2.11 Post-Re-Examination Correction (2026-09-24).** This historical artifact remains for traceability only. It is not governing authority where it conflicts with the Business Identity Architecture Decision, canonical I-01–I-32 ledger, corrected Implementation Plan, or Final Reconciled Specification.

# Job 2.11 — Delivery Actor Implementation Specification and Technical Design

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Specification/design only. No implementation is authorized by this document.

## 1. Executive Summary

Job 2.10 is closed and is the architectural baseline. The repository currently implements seller users, seller businesses and memberships, governed admin assignments, order lifecycle, buyer QR handover, order tracking, escrow, disputes, and authentication. It does not yet implement Delivery Capability, Provider Authorization, Delivery Profile, Delivery Task, Delivery Assignment, attempts, a Delivery Service, an Order State Service, or a delivery execution client.

This specification defines an additive implementation model:

```text
Identity
  -> Business Affiliation
  -> Delivery Authorization
  -> Assignment
  -> Task Execution
  -> Order-State Transition
  -> Downstream Escrow Eligibility
```

Internal actors remain `users.role = seller` users with an active `business_memberships` row, an active internal Delivery Capability, and an active assignment. External couriers use a separate provider subject and Provider Relationship / Provider Authorization path; they are not placed in `business_memberships` by implication. Profile data is metadata only.

There is one Delivery Task per delivery obligation by default. Assignments allocate and authorize actors for that task. Reassignment closes the current assignment and creates a successor assignment for the same task. Failed attempts append history and may return the same task to `IN_PROGRESS`; a retry is not a new task.

The delivery actor submits a narrow completion command to Delivery Service. Delivery Service validates identity, business scope, authorization, assignment, task state, evidence, and idempotency. Order State Service owns the controlled, transactional, eligible `DELIVERED` transition. Delivery actors never directly mutate `orders.status`, buyer QR state, escrow, wallet, ledger, settlement, refund, freeze, or dispute state.

## 2. Source and Evidence Hierarchy

Evidence is applied in this order:

1. Current repository implementation, schema, routes, services, middleware, clients, and tests.
2. `Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md`.
3. `Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`.
4. `Job_2.9.1_Delivery_Actor_Architecture_and_Boundary_Investigation.md`.
5. `Job_2.9_Seller_Owned_Delivery_and_Fulfillment_Architecture_Audit.md`.
6. Older documentation only as historical context.

The closed Job 2.10 decisions are not redesigned here. Where the repository does not yet decide a concrete implementation detail, this report says so explicitly and assigns the item to implementation follow-up.

## 3. Repository Baseline

### 3.1 Database and ownership

- `users.role` is limited to `buyer`, `seller`, and `admin`; no delivery role exists.
- `businesses.seller_account_id` preserves the existing seller resource owner.
- `business_memberships` is unique per `(business_id, user_id)` and uses `OWNER`, `MANAGER`, and `STAFF` with `INVITED`, `ACTIVE`, `SUSPENDED`, and `REVOKED` states.
- Commerce and finance rows remain keyed by seller user IDs, especially `order_items.seller_id`, escrow rows, wallets, and seller resources.
- `orders` contains lifecycle status and legacy external carrier metadata (`courier_partner`, `courier_tracking_id`, `courier_label_url`, `delivery_proof_url`), but no actor or assignment reference.
- `order_tracking` and `order_tracking_locations` are order projections and contain no worker identity.
- `admin_assignments` is Governed Model A: admin user, team, functional role, modules, permissions, and status. It is not a delivery assignment.
- `audit_trail` is user/order/financial-oriented. Delivery operational history will need a separate delivery record, with correlation into security audit where appropriate.

### 3.2 Backend patterns to reuse

| New concern | Closest existing pattern | Required reuse or boundary |
|---|---|---|
| Internal business scope | `BusinessRepository.findActiveMembershipsForUser`, `findActiveMembershipForUserAndBusiness`, `SellerMembershipService`, `requireSellerType` | Extend with a live capability predicate; do not trust token business IDs alone. |
| Admin authority | `auth.cjs`, `adminPolicy.cjs`, `admin_assignments`, `requireModuleAccess`, `requirePermissionCheck` | Reuse for exceptional Model A intervention only. |
| Transaction wrapper | `OrderRepository.withTransaction`, `BusinessRepository.withTransaction`, `EscrowRepository.withTransaction` | Use one PostgreSQL transaction for each state-changing command. |
| Row locking | `FOR UPDATE` in order, QR, and escrow repositories | Lock task, active assignment, and order in a consistent order. |
| Order mutation | `OrderService`, `OrderRepository.updateOrderStatus` | Extend behind an Order State Service; do not expose the broad admin status path to actors. |
| Tracking | `createOrderTrackingHelpers`, `appendOrderTrackingEvent` | Reuse for approved buyer-visible milestones only; task history remains separate. |
| QR | `BuyerService`, `BuyerRepository`, `qrToken.cjs` | Preserve buyer-only, signed, expiring, one-time, transactional flow unchanged. |
| Escrow | `EscrowService`, `EscrowRepository`, scheduled release job | Delivery emits no financial command; existing downstream eligibility observes order state. |
| Errors | Service error classes with `status`, controller mapping | Add stable delivery domain error codes and safe messages. |
| Client auth | Web auth session and Electron main-process JWT handling | Delivery client may reuse authentication but must have a distinct restricted API surface. |

### 3.3 Current behavior that constrains the design

`OrderService.updateSellerOrderStatus` permits seller confirmation only. The admin route currently permits a broad status set, including financial side effects, under the fulfillment policy. This existing path is not a delivery actor path. The future Delivery Service must not delegate actor completion to it.

`BuyerService.verifyQr` binds QR to buyer and order, stores a hash, checks expiry and one-time use, locks the order/token, changes the order to `HANDOVER_VERIFIED`, and may release escrow. Delivery completion must remain separate.

`orderTracking.cjs` writes both order tracking and synthetic location rows. These rows do not identify a worker and cannot authorize a command. Socket.IO is notification-only.

### 3.4 Repository-backed unknowns

- Exact Owner/Manager permission mapping for capability management is not implemented. It must follow existing seller authorization and must not add a role.
- The exact order-state eligibility policy for delivery-originated `DELIVERED` is not implemented. The Order State Service must encode it from the existing order lifecycle and product requirements before implementation begins.
- External provider authentication and subject identity do not exist. A provider authentication prerequisite is required before external execution is enabled.
- Exact completion evidence fields and retention are not established. The initial design uses bounded JSON metadata and a correlation ID, not an unbounded proof-of-delivery subsystem.
- Existing orders do not have delivery tasks. Backfill eligibility and handling of in-flight orders require a rollout decision.

## 4. Job 2.10 Architecture Traceability

| Job 2.10 invariant | Implementation design | Repository anchor | Status |
|---|---|---|---|
| Seller user identity | Internal subject references `users.id`; require `role = seller`; no new role. | `schema.sql.users`, `auth.cjs` | CLOSED |
| Business membership | Capability and assignment are business-scoped and must join live membership/business state. | `business_memberships`, `BusinessRepository` | CLOSED |
| Internal Delivery Capability | Separate business/user authorization row with lifecycle and history. | Existing membership authorization pattern | CLOSED |
| External Provider Authorization | Separate provider/subject relationship; never inferred from membership. | Current courier metadata is not identity | CLOSED |
| Profile is metadata | Optional operational profile cannot authorize a command. | No current delivery profile | CLOSED |
| One task per obligation | Unique task for the delivery obligation/order by default. | `orders`, `order_items`; no task exists | CLOSED |
| One active assignment | Partial unique index on active primary assignment per task. | Comparable partial index in `admin_assignments` | CLOSED |
| Reassignment continuity | Close prior assignment and create successor for same task. | Job 2.10 refined ADR | CLOSED |
| Retry same task | Attempt row records failure; task returns to `IN_PROGRESS`. | No conflicting current task model | CLOSED |
| Assignment/task separation | Separate state columns and tables. | `admin_assignments` is not reused | CLOSED |
| Delivery Service | New bounded service owns delivery commands and validation. | Existing service/repository/controller composition | CLOSED |
| Order State Service | New narrow owner of global order transitions, called by Delivery Service. | Existing `OrderService` is current status boundary | CLOSED |
| Controlled `DELIVERED` | Actor never writes `orders.status`; Order State Service does. | `OrderRepository` transaction pattern | CLOSED |
| Buyer QR isolation | Delivery actor cannot mint, consume, or verify QR. | `BuyerService`, `qrToken.cjs` | CLOSED |
| Escrow separation | Delivery has no financial authority. | `EscrowService`, `escrowRelease` job | CLOSED |
| Seller management | Owner/Manager boundary; Staff execution does not imply management. | `business_memberships`, seller guards | CLOSED |
| Governed Model A admin | Exceptional admin intervention requires team/module/permission/reason/audit. | `adminPolicy.cjs`, `admin_assignments` | CLOSED |
| No GPS/offline/mobile/multi-leg | No schema, routes, or client expansion for these concerns. | Job 2.10 non-goals | CLOSED |

## 5. Identity and Authorization Design

### 5.1 Internal actor predicate

```text
Authenticated session
AND users.role = 'seller'
AND user is not deleted or suspended by existing account rules
AND business.status = 'ACTIVE'
AND business verification is not suspended
AND business_memberships.status = 'ACTIVE'
AND membership.user_id = authenticated user
AND delivery_capabilities.status = 'ACTIVE'
AND capability.business_id = membership.business_id
AND active primary assignment belongs to the same business
AND assignment.actor_subject_type = INTERNAL_USER
AND assignment.actor_user_id = authenticated user
AND operation is allowed by assignment/task state
```

The token may carry a selected business context for routing, but every command must re-query the business, membership, capability, assignment, task, and order relationship. A client-supplied business ID is only a lookup hint and cannot establish authority.

### 5.2 External actor predicate

```text
Authenticated provider subject
AND provider relationship is ACTIVE
AND provider authorization is ACTIVE and within validity window
AND active primary assignment belongs to the same business/provider relationship
AND assignment subject type = EXTERNAL_PROVIDER
AND assignment subject ID matches the authenticated provider subject
AND operation is allowed by assignment/task state
```

The provider subject must be authenticated by an existing TrustNest-compatible mechanism before this path is enabled. Until then, external assignments may be stored for planning/admin visibility but must not expose execution commands.

### 5.3 Authority levels

Authentication identifies a subject. Membership or provider relationship establishes affiliation. Capability or Provider Authorization establishes delivery eligibility. Assignment grants order/task scope. Delivery Service authorizes commands. Order State Service owns global state. Escrow remains finance-owned.

## 6. Delivery Capability Design

### 6.1 Target entity

Proposed table: `delivery_capabilities`.

| Field | Type/requirement | Design |
|---|---|---|
| `id` | UUID PK | Server-generated `gen_random_uuid()`. |
| `business_id` | UUID NOT NULL FK | References `businesses(id)`; `ON DELETE RESTRICT` or controlled archival. |
| `user_id` | UUID NOT NULL FK | References `users(id)`; must be a seller; `ON DELETE RESTRICT`. |
| `status` | Enum/check | `ACTIVE`, `SUSPENDED`, `REVOKED`. No hard delete for history. |
| `created_by` | UUID FK nullable | Seller manager/owner or governed admin actor. |
| `status_reason` | TEXT nullable | Required for suspension/revocation; bounded length. |
| `effective_from` | TIMESTAMPTZ NOT NULL | Defaults to creation time. |
| `effective_until` | TIMESTAMPTZ nullable | Required for planned expiry only. |
| `created_at`, `updated_at` | TIMESTAMPTZ NOT NULL | Standard timestamps and update trigger. |
| `version` | INTEGER NOT NULL | Optimistic concurrency version. |

Unique constraint: one current capability per `(business_id, user_id)`, implemented as a unique index over the non-terminal/current row if history is split into a current table and history table. The simpler target is one current row with status history in `delivery_audit_records`; no second active capability is permitted.

The database cannot fully encode all cross-table status rules in a simple check. Backend predicates must verify `users.role = seller`, active membership, active business, non-suspended seller owner, and capability status in one transaction.

### 6.2 Lifecycle

- Create: authorized seller Owner or the exact existing seller-policy mapping for Manager; audit required.
- Activate: requires active membership and business; audit required.
- Suspend: immediate fail-closed delivery authorization; reason required; existing assignments are not silently deleted and commands fail until reassignment or restoration.
- Revoke: terminal authorization state; reason required; current assignments become unusable and require explicit seller/admin disposition.
- Restore: explicit authorized action; does not automatically reopen revoked assignments or restore a separately revoked assignment.

Capability status is invalid if the membership, user, business, seller owner, or seller verification state is invalid. Membership restoration does not automatically restore a capability that was independently suspended or revoked.

### 6.3 No delivery role

Do not alter `users.role`, add a delivery role, or reinterpret `STAFF` as authorization. `OWNER`, `MANAGER`, and `STAFF` remain membership roles. A user may be both manager and delivery-capable, but the authorities are evaluated independently.

## 7. Delivery Profile Design

Proposed table: `delivery_profiles`.

Minimum fields: `id`, `business_id`, `subject_type`, `user_id` or provider subject reference, `display_name`, optional `dispatch_identifier`, bounded `operational_metadata` JSONB, `created_at`, `updated_at`, and `version`.

Profile is optional and may be created after capability/provider authorization, but profile existence never authorizes delivery. It may be required by a seller UI for dispatch usability only after the exact product requirement is confirmed. Assignment creation must not infer authorization from a profile.

Do not store buyer payment, wallet, escrow, full account credentials, unnecessary buyer PII, or GPS data in this profile. Profile access is business-management scoped; an actor sees only the minimum self/assignment display data.

## 8. External Provider Authorization Design

Use separate entities:

- `delivery_providers`: provider organization identity, status, display name, and integration metadata.
- `delivery_provider_relationships`: `(business_id, provider_id)`, status, effective validity, created/revoked attribution, and reason.
- `delivery_provider_subjects`: provider-owned subject identifier, provider ID, optional display name, status, and no assumption of a TrustNest user account.
- `delivery_provider_authorizations`: relationship-to-subject authorization, status, validity window, scopes limited to delivery execution, and audit attribution.

All provider keys must be opaque provider subject identifiers. Do not use `business_memberships` for external subjects. Assignment must store both provider/subject identity and subject type. Provider authorization must be live-checked on every command.

No carrier API or integration is introduced. External execution remains disabled until provider authentication, signature verification or token exchange, subject lookup, replay protection, and provider-scoped session infrastructure are available.

## 9. Delivery Task Data Model

Proposed table: `delivery_tasks`.

| Field | Requirement |
|---|---|
| `id` | UUID PK. |
| `business_id` | UUID NOT NULL FK to `businesses`; task belongs to one seller business. |
| `order_id` | TEXT NOT NULL FK to `orders`; one task per delivery obligation by default. |
| `status` | `NOT_STARTED`, `IN_PROGRESS`, `DELIVERY_ATTEMPTED`, `FAILED`, `COMPLETED`, `RETURNED`, `CANCELLED`. |
| `obligation_key` | TEXT NOT NULL; stable delivery-obligation identity. Initially order-scoped, e.g. `ORDER:<order_id>:PRIMARY_DELIVERY`. |
| `current_assignment_id` | UUID nullable FK to current assignment, or resolved by active unique index. |
| `version` | INTEGER NOT NULL DEFAULT 0. |
| `started_at`, `completed_at`, `returned_at`, `cancelled_at` | Nullable timestamps consistent with status. |
| `terminal_reason` | Nullable TEXT; required for return/cancel where applicable. |
| `created_by` | UUID nullable FK to user/provider audit subject representation. |
| `created_at`, `updated_at` | Required timestamps. |

Constraints:

- Unique `(business_id, obligation_key)` and unique `(business_id, order_id)` for the default one-obligation model.
- `business_id` must match the seller business owning all order items for a task. Since existing orders can be multi-seller, creation must reject multi-business orders until a repository-backed multi-seller delivery policy exists.
- Terminal states cannot transition through ordinary retry commands.
- `COMPLETED`, `RETURNED`, and `CANCELLED` are terminal.
- Do not create tasks per assignment, actor, attempt, or retry.

Task creation occurs synchronously inside the command that creates/declares a delivery obligation, or in a single transactional fulfillment event handler if event infrastructure is later adopted. The initial implementation should be synchronous to avoid a visible order/task gap and to match existing transaction patterns.

Every eligible order need not automatically create a task until the precise delivery-obligation eligibility policy is confirmed. The initial implementation must define a single explicit creation command/policy and backfill separately.

## 10. Delivery Assignment Data Model

Proposed table: `delivery_assignments`.

| Field | Requirement |
|---|---|
| `id` | UUID PK. |
| `task_id` | UUID NOT NULL FK to `delivery_tasks` `ON DELETE RESTRICT`. |
| `business_id` | UUID NOT NULL FK; must match task business. |
| `actor_subject_type` | `INTERNAL_USER` or `EXTERNAL_PROVIDER`. |
| `actor_user_id` | Nullable FK to `users`; required for internal. |
| `provider_id` | Nullable FK; required for external. |
| `provider_subject_id` | Nullable FK; required for external. |
| `status` | `PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, `CLOSED`. |
| `created_by_user_id` | Nullable FK; command initiator. |
| `accepted_at`, `declined_at`, `revoked_at`, `closed_at` | Nullable timestamps. |
| `reason` | Nullable TEXT; required for decline/revoke/reassign/cancel. |
| `predecessor_assignment_id` | Nullable self-FK; successor chain. |
| `successor_assignment_id` | Nullable self-FK, or resolved by predecessor link. |
| `version` | Integer for stale-command detection. |
| `created_at`, `updated_at` | Required timestamps. |

Exactly one actor identity path is permitted: internal requires `actor_user_id` and no provider fields; external requires provider and provider subject fields and no internal user. Add a check constraint for this XOR. Assignment creation revalidates capability/provider authorization and same-business scope.

Add a partial unique index for one active primary assignment:

```text
UNIQUE (task_id) WHERE status IN ('PROPOSED','ASSIGNED','ACCEPTED') AND is_primary = TRUE
```

The exact active-state policy must ensure an assignment closed as `REASSIGNED` is not active. If an offer must coexist with an accepted assignment, that is a new concurrency decision and is prohibited by the default one-active-primary rule.

Assignment history is append-preserving. Reassignment does not update the actor of the old row; it closes the old row and inserts a successor row for the same task.

## 11. Delivery Attempt Model

Proposed table: `delivery_attempts`.

| Field | Requirement |
|---|---|
| `id` | UUID PK. |
| `task_id` | Required FK. |
| `assignment_id` | Required FK. |
| `business_id` | Required FK matching task/assignment. |
| `actor_subject_type`, actor identity fields | Snapshot of authenticated actor identity. |
| `attempt_number` | Positive integer, unique per task. |
| `outcome` | `STARTED`, `SUCCEEDED`, `FAILED`, `RETURNED`, `CANCELLED` as bounded domain values. |
| `failure_reason` | Required for failed outcome; bounded controlled value plus optional note. |
| `evidence_metadata` | Optional bounded JSONB; no unrestricted PII/files by default. |
| `correlation_id` | Required request/command correlation ID. |
| `occurred_at`, `created_at` | Required timestamps. |

Unique `(task_id, attempt_number)` prevents duplicate numbering. An attempt is never overwritten or deleted during normal operation. `DELIVERY_ATTEMPTED` records the delivery-stage event; `FAILED` records its result. The task, attempt, assignment, and order states remain separate facts.

## 12. Assignment State Machine

### 12.1 Authoritative transitions

| Current | Action | Actor | Preconditions | Next | Task effect | Audit |
|---|---|---|---|---|---|---|
| none | create/propose | Owner/authorized Manager; governed admin only for intervention | Same business; target capability/provider active; no active primary | `PROPOSED` | None | Required |
| `PROPOSED` | activate assignment | Seller manager or system | Same checks; task non-terminal | `ASSIGNED` | None | Required |
| `ASSIGNED` | accept | Assigned actor | Live auth; version matches; task non-terminal | `ACCEPTED` | None; acceptance is not start | Required |
| `ASSIGNED` | decline | Assigned actor | Own assignment; reason required | `DECLINED` | Task remains `NOT_STARTED` | Required |
| `ASSIGNED` | revoke | Owner/authorized Manager/admin intervention | Reason; lock assignment/task | `REVOKED` | Task remains traceable and awaiting disposition | Required |
| `ASSIGNED` | cancel | Owner/authorized Manager/admin intervention | Reason; task non-terminal | `CANCELLED` | Task may be cancelled only by task command/policy | Required |
| `ACCEPTED` | reassign | Owner/authorized Manager/admin intervention | Reason; lock current; successor independently authorized | `REASSIGNED` | Same task; successor may be created in same transaction | Required |
| `ASSIGNED` | reassign | Owner/authorized Manager/admin intervention | Same | `REASSIGNED` | Same task | Required |
| `ACCEPTED` | cancel | Owner/authorized Manager/admin intervention | Reason; task policy allows | `CANCELLED` | Separate task cancellation command required | Required |
| `ACCEPTED` | close | Delivery Service/system | Task terminal or assignment no longer needed | `CLOSED` | None | Required |
| `DECLINED`/`REVOKED`/`CANCELLED` | successor | Seller manager/owner/admin intervention | New actor fully revalidated | `PROPOSED` or `ASSIGNED` | Same task | Required |

No transition from assignment acceptance directly changes task state. Assignment revocation is not task failure. Reassignment is not a new task. Staff cannot create/reassign/revoke assignments merely because Staff can execute delivery.

### 12.2 Initiating authority

The exact Manager permission identifier is an open implementation mapping under existing seller policy. Owner has the seller-business management boundary. Manager has only the operations explicitly granted by that existing policy. Admin intervention requires active Model A assignment, team/module/permission scope, reason, and audit attribution.

## 13. Task State Machine

| Current | Action | Actor | Preconditions | Next | Order effect | Audit |
|---|---|---|---|---|---|---|
| `NOT_STARTED` | start | Accepted assigned actor | Live auth; accepted active assignment; task version matches | `IN_PROGRESS` | None | Task audit; no order status unless approved policy records milestone |
| `IN_PROGRESS` | record attempt | Accepted assigned actor | Same assignment; attempt number allocated transactionally | `DELIVERY_ATTEMPTED` | Optional approved tracking event only | Attempt and task audit |
| `DELIVERY_ATTEMPTED` | mark failed | Assigned actor or authorized seller/admin disposition | Failure reason required; attempt exists | `FAILED` | No `DELIVERED` | Attempt, task, security audit |
| `FAILED` | retry | Same valid actor or successor assigned actor | Task non-terminal; valid assignment; no stale version | `IN_PROGRESS` | No order status mutation | Audit; new attempt later |
| `FAILED` | return | Seller/admin policy or authorized execution command | Return evidence/reason | `RETURNED` | Order state handled by Order State Service policy; not implied here | Audit |
| `NOT_STARTED`/`IN_PROGRESS`/`FAILED` | cancel | Seller/admin governed authority | Reason; no terminal conflict | `CANCELLED` | Order cancellation is separate Order State command | Audit |
| `DELIVERY_ATTEMPTED` | complete | Assigned actor via completion command | Eligibility, evidence, task/assignment valid | `COMPLETED` | Order State Service may set eligible `DELIVERED` in same transaction | Audit and tracking |
| terminal | any ordinary command | Any | Never valid | unchanged | None | Rejection telemetry; no duplicate effect |

The default retry is `DELIVERY_ATTEMPTED -> FAILED -> IN_PROGRESS` on the same task. Completion is not QR verification and does not set `HANDOVER_VERIFIED`.

## 14. Delivery Service Design

Delivery Service is a new bounded service composed through the existing `registerRoutes` dependency-injection pattern. It owns:

- capability/profile/provider authorization lookups through repositories;
- assignment creation, acceptance, decline, revoke, cancel, and reassign commands;
- task retrieval and minimal projections;
- task start, attempt, failure, retry, return, and cancellation commands;
- completion command validation;
- delivery operational audit and attempt persistence;
- approved order tracking calls;
- transaction-scoped revalidation and idempotency.

It depends on, but does not replace:

- authentication middleware;
- existing seller membership/business authorization;
- admin Model A policy;
- Order State Service;
- existing QR verification authority;
- Escrow Service;
- dispute/case services.

Repository boundaries should be separate for capability/provider/profile, tasks/assignments/attempts, and delivery audit, with a shared transaction client. Do not put delivery SQL in `BuyerService`, `EscrowService`, or the Electron client.

Every mutating command uses one transaction: validate request, lock/re-read authoritative rows, enforce predicate and transition, insert history/audit, call Order State Service where required, append approved tracking, and commit. Socket.IO emits only after commit.

## 15. Order State Service Design

Order State Service is a new narrow authority for global order status transitions. It owns:

- current order read and row lock;
- allowed transition matrix;
- delivery eligibility policy;
- optimistic version or locked re-read validation;
- idempotent transition result;
- order tracking side effects for approved transitions;
- downstream event/notification emission after commit.

It must not own delivery assignment authorization, capability management, QR verification, escrow release, or admin policy.

The future delivery completion call is:

```text
Delivery Actor
  -> Delivery Service.completeTask()
  -> Order State Service.transitionFromDelivery()
  -> eligible orders.status = DELIVERED
```

Delivery Service must not call the current broad `/api/admin/orders/:id/status` endpoint. The current admin route remains a governed administrative surface until separately reconciled.

Order State Service must lock the order, re-read status and relevant order items, validate business/task association, validate the expected version or idempotency record, perform one status update, append tracking in the same transaction, and return the committed result. No direct client status mutation is permitted.

## 16. Delivery Completion Design

### 16.1 Command contract

Conceptual command:

```text
completeDelivery({
  taskId,
  assignmentId,
  expectedTaskVersion,
  expectedAssignmentVersion,
  idempotencyKey,
  outcome: "DELIVERED",
  evidence: bounded metadata,
  note: bounded reason/note,
  correlationId
})
```

Authenticated actor identity is taken from the session/provider subject, never from a request actor ID. Business ID is resolved from the task and live authorization chain, never trusted from the body.

Validation order:

1. Authenticate session.
2. Resolve internal or external subject type.
3. Lock task and active assignment.
4. Revalidate business, capability/provider authorization, assignment ownership, and versions.
5. Lock and re-read order.
6. Check task state and duplicate idempotency command.
7. Validate completion evidence and exact delivery eligibility policy.
8. Ask Order State Service to perform the controlled transition.
9. Mark task completed, append attempt/result history and audit, and commit.
10. Emit committed Socket.IO update after commit.

### 16.2 Duplicate, stale, and concurrent behavior

- Same idempotency key and same command returns the original committed result.
- Same key with different task/assignment/payload returns `409 IDEMPOTENCY_KEY_REUSED`.
- Terminal completed task returns the prior successful result only when the command is an exact recognized duplicate; otherwise `409 TASK_TERMINAL`.
- Stale task/assignment version returns `409 STALE_ASSIGNMENT` and does not mutate order/task.
- Completion after reassignment returns `403 ASSIGNMENT_NOT_ACTIVE` or `409 STALE_ASSIGNMENT` and does not mutate order.
- Concurrent completion serializes on task and order locks. One transaction commits; the other receives the prior result or a safe conflict. Only one tracking event and one task completion are produced.

### 16.3 Eligibility

The repository proves order statuses and existing buyer/escrow transitions but does not define a dedicated delivery eligibility policy. Implementation must explicitly decide and test the allowed source states, likely from the existing fulfillment path such as `OUT_FOR_DELIVERY`, without assuming that any status is eligible. The policy must account for payment/order conditions and multi-seller orders. Until that policy is encoded, delivery-originated `DELIVERED` is `UNKNOWN` and must fail closed.

When eligibility fails, no order/task/tracking/financial mutation occurs. The response is a controlled domain error and the order is routed to seller/admin disposition rather than broadening actor authority.

## 17. Tracking Integration

Durable delivery history belongs in task, assignment, attempt, and delivery audit tables. Existing `order_tracking` should receive only approved buyer-meaningful milestones, initially:

- a delivery attempt milestone if product requirements require buyer visibility;
- eligible `DELIVERED` after the Order State Service commits;
- return/cancellation only if the existing order lifecycle policy approves the corresponding order event.

Do not write worker identity, assignment IDs, or provider subject IDs into buyer-visible notes by default. If correlation is needed, store it in internal audit/task history and use a non-sensitive tracking note.

`order_tracking_locations` and synthetic points remain projections. GPS, worker device location, offline capture, and continuous location are non-goals. Socket.IO emits only committed order/task updates and is never authorization evidence or durable state.

## 18. QR Handover Boundary

The existing QR contract remains unchanged:

- buyer-only generation;
- signed payload bound to order and buyer;
- server-side hash;
- expiry;
- one-time consumption;
- transactional order/token locking;
- `HANDOVER_VERIFIED` controlled by the buyer QR service.

Delivery actors cannot mint QR, consume QR, verify QR as the buyer, or bypass QR. Delivery completion is not `HANDOVER_VERIFIED`; QR verification is not proof of worker assignment. A buyer may complete the existing handover flow independently of task assignment history.

## 19. Escrow/Finance Boundary

```text
Delivery authority != Order State authority != Escrow authority
```

Delivery Service must not call wallet, escrow, ledger, settlement, refund, freeze, adjustment, or dispute mutation methods. It does not receive financial permissions. Existing `EscrowService` and the scheduled release job may observe an eligible `DELIVERED` state through their existing rules. Idempotent order transition and existing settlement uniqueness prevent duplicate financial effects.

The implementation must preserve the existing finance audit and ledger. Delivery audit may reference an order/task/correlation ID but must not masquerade as a financial audit entry. A delivery actor cannot release escrow merely by completing a task.

## 20. Seller Portal Design

Seller portal management is business-scoped and uses the existing seller session/business selection infrastructure.

Owner and the exact policy-authorized Manager may:

- list internal worker subjects for their business;
- view capability status and profile metadata;
- activate, suspend, revoke, or restore capability according to policy;
- create, accept-on-behalf only where policy explicitly permits, revoke, cancel, and reassign assignments;
- view delivery history and exceptions for their business.

Staff has no management authority by default. A Staff member may execute only own assigned tasks after the full capability and assignment predicate succeeds.

Seller views must not expose payment, wallet, escrow internals, unnecessary buyer PII, or unrelated businesses. Existing seller order ownership keyed to `seller_id` must not be treated as assigned-task access.

## 21. Delivery Execution Surface

The restricted execution client may be a seller web surface initially; native mobile is deferred. It must provide only:

- authenticated session and logout;
- assigned-task list/detail;
- minimal assigned-order projection;
- accept/decline where applicable;
- start, attempt, fail, retry, return, and complete commands permitted by state;
- own task/attempt history.

Backend controls remain authoritative for user type, capability, assignment, business, order state, QR, and escrow. Session revocation, capability suspension, membership suspension, business suspension, assignment revocation, and task closure must cause subsequent commands to fail closed. The client should clear cached assignment data after a `401`, `403`, or revocation response.

## 22. External Provider Boundary

The current repository supports provider metadata only, not an authenticated provider subject. The external surface is therefore a future prerequisite, not an implementation claim.

Required before enabling external execution:

- provider subject authentication or signed provider session;
- provider/business relationship lookup;
- provider authorization and expiry checks;
- provider-scoped task projection;
- replay protection and request correlation;
- provider audit attribution.

Do not create carrier APIs, force provider subjects into seller users, or use courier tracking IDs as identity.

## 23. Admin Intervention Design

Admin remains exceptional Model A intervention, not an ordinary Delivery Actor. Each admin command requires:

```text
active admin user
+ active admin_assignments row
+ FULFILLMENT_AND_LOGISTICS team
+ required orders/logistics/cases permission
+ operation-specific reason
+ audit attribution
```

Permitted exceptional operations may include investigation, emergency reassignment, force cancellation, governed failure/return disposition, or correction of a delivery record. The exact operation-to-permission mapping must use `adminPolicy.cjs` and existing team/module/permission conventions.

Admin intervention must not reuse `admin_assignments` as a delivery assignment, create a delivery role/department, or make an admin the normal seller worker. Admin action must identify the governed assignment in security audit and the affected delivery task/assignment in operational audit.

## 24. API Specification

All routes use `auth` first. Delivery routes use a dedicated controller/service and never accept a client actor ID or authoritative business ID. DTOs are versioned through stable fields and domain error codes.

### 24.1 API matrix

| Method | Route | Actor | Purpose | Auth | Transaction | Idempotency |
|---|---|---|---|---|---|---|
| `GET` | `/api/seller/delivery/capabilities` | Owner/Manager | List business capabilities | Seller + business + management policy | Read | N/A |
| `POST` | `/api/seller/delivery/capabilities` | Owner/authorized Manager | Create/activate capability | Seller + business + policy | Yes | Required for mutation key |
| `PATCH` | `/api/seller/delivery/capabilities/:id` | Owner/authorized Manager | Suspend/revoke/restore | Same; live row check | Yes | Required |
| `GET` | `/api/seller/delivery/profiles` | Owner/Manager | List operational profiles | Business management | Read | N/A |
| `PUT` | `/api/seller/delivery/profiles/:subjectId` | Owner/authorized Manager | Upsert metadata | Business management | Yes | Required |
| `GET` | `/api/seller/delivery/assignments` | Seller manager / assigned actor | Business or own assignments | Scope-specific predicate | Read | N/A |
| `POST` | `/api/seller/delivery/assignments` | Owner/authorized Manager | Create assignment | Capability/provider + task + business | Yes | Required |
| `POST` | `/api/delivery/assignments/:id/accept` | Assigned actor | Accept | Own active assignment | Yes | Required |
| `POST` | `/api/delivery/assignments/:id/decline` | Assigned actor | Decline | Own assignment; reason | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/revoke` | Owner/Manager/admin | Revoke | Management or Model A intervention | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/reassign` | Owner/Manager/admin | Successor assignment | Same task; new subject fully checked | Yes | Required |
| `POST` | `/api/seller/delivery/assignments/:id/cancel` | Owner/Manager/admin | Cancel allocation | Policy + reason | Yes | Required |
| `GET` | `/api/delivery/tasks` | Assigned actor | Own active/history tasks | Assignment scope | Read | N/A |
| `GET` | `/api/delivery/tasks/:id` | Assigned actor/seller manager | Minimal task/order projection | Task predicate | Read | N/A |
| `POST` | `/api/delivery/tasks/:id/start` | Assigned actor | Start task | Accepted active assignment | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/attempts` | Assigned actor | Record attempt | Active assignment/task | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/fail` | Assigned actor/authorized manager | Record failed attempt | Attempt + reason | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/retry` | Assigned actor/manager | Retry same task | `FAILED`, valid assignment | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/return` | Assigned actor/manager/admin | Record return | Policy + evidence | Yes | Required |
| `POST` | `/api/delivery/tasks/:id/complete` | Assigned actor | Complete delivery | Active assignment + eligibility | Yes | Required |
| `GET` | `/api/seller/delivery/history` | Owner/Manager | Business history | Business management | Read | N/A |
| `POST` | `/api/admin/delivery/interventions` | Governed admin | Exceptional correction/intervention | Model A | Yes | Required |

### 24.2 DTOs

Capability: `{ id, businessId, userId, status, effectiveFrom, effectiveUntil, statusReason, profileSummary }`.

Profile: `{ subjectId, displayName, dispatchIdentifier, operationalMetadata }`; omit credentials, financial information, and unnecessary PII.

Assignment: `{ id, taskId, businessId, subjectType, subjectDisplayName, status, predecessorAssignmentId, createdAt, acceptedAt, closedAt, reason }`.

Task: `{ id, businessId, orderId, status, assignment, version, createdAt, updatedAt, lastAttemptSummary }`.

Attempt: `{ id, taskId, assignmentId, attemptNumber, outcome, failureReason, occurredAt, correlationId }`; evidence is returned only to authorized management or the assigned actor as required.

Assigned order projection: `{ orderId, status, buyer: { displayName, maskedContact? }, deliveryAddress, limitedItems, seller: { displayName }, deliveryNotes, taskId }`. Exclude email by default, payment, wallet, escrow, full dispute data, unrelated seller data, and unnecessary buyer PII.

Completion/failure/retry/reassign request: `{ assignmentId?, expectedTaskVersion, expectedAssignmentVersion, idempotencyKey, reason?, evidence?, correlationId }`. The authenticated actor is never a request field.

### 24.3 Error matrix

| Condition | HTTP/domain error | Safe client message | Audit | Retryable |
|---|---|---|---|---|
| Missing/invalid session | `401 AUTH_REQUIRED` | Authentication required | Security event | After re-auth |
| User not seller/provider | `403 SUBJECT_NOT_ELIGIBLE` | This account cannot perform delivery operations | Security event | No |
| Business not active | `403 BUSINESS_INACTIVE` | Delivery access is unavailable for this business | Security event | After restoration |
| Membership/capability/provider inactive | `403 AUTHORIZATION_REVOKED` | Delivery authorization is no longer active | Security + delivery audit | No until restored |
| No active assignment | `403 ASSIGNMENT_NOT_ACTIVE` | This task is not assigned to you | Security event | No |
| Cross-business or forged ID | `404 RESOURCE_NOT_FOUND` or `403 SCOPE_DENIED` | Delivery resource not found | Security event | No |
| Invalid transition | `409 INVALID_STATE` | This delivery action is not available now | Delivery audit | After state change |
| Stale version | `409 STALE_ASSIGNMENT` | The task changed; refresh and try again | Concurrency event | Yes after refresh |
| Duplicate idempotency | `200 prior result` or `409 IDEMPOTENCY_KEY_REUSED` | Request already processed / key already used | Duplicate telemetry | Exact duplicate only |
| Ineligible `DELIVERED` | `409 DELIVERY_NOT_ELIGIBLE` | Delivery cannot be completed in the current order state | Delivery audit | After disposition |
| Invalid evidence/reason | `422 VALIDATION_ERROR` | Check the submitted delivery details | Validation event | After correction |
| Lock/deadlock/transient DB failure | `503 DELIVERY_TEMPORARILY_UNAVAILABLE` | Delivery service is temporarily unavailable | Operational log | Yes with bounded backoff |
| Forbidden QR/escrow operation | `403 OPERATION_NOT_PERMITTED` | This action is not part of delivery execution | Security event | No |

## 25. DTO and Privacy Projection Specification

Projection rules are enforced in repository queries and service mappers, not only in UI code. Order access is an assignment join, not an order-ID lookup. Business membership and task business must match before projection.

The assigned actor may receive the minimum name, delivery address, masked or relay contact if operationally necessary, limited item summary, seller display name, filtered notes, task status, assignment status, and attempt instructions. Payment, escrow, wallet, settlement, financial ledger, full buyer email, unrelated orders, unrelated sellers, dispute internals, and private evidence files are excluded by default.

Seller managers may receive business-scoped worker/assignment/history information and necessary order projections. Admin receives only the scope authorized by Model A intervention and case grants. External providers receive provider-scoped data and never internal membership details.

## 26. Authorization Predicate Matrix

| Operation | Internal Seller Actor | External Courier | Seller Owner | Seller Manager | Seller Staff | Admin |
|---|---|---|---|---|---|---|
| View own assigned task | Active membership + capability + own assignment | Active provider auth + own assignment | Only if also assigned, or management projection | Management projection | Same as internal actor | Governed intervention scope |
| View assigned order projection | Own active assignment | Own provider assignment | Business management or own assignment | Business management | Own assignment | Governed scope |
| Accept/decline | Own `ASSIGNED` row | Own `ASSIGNED` row | Only if assigned | Only if assigned | Only if assigned | No ordinary acceptance |
| Start/attempt/fail/retry/complete | Own accepted/valid assignment and task state | Same provider path | Only if also assigned | Only if also assigned | Own assignment | Correction/intervention only |
| Manage capability/profile | No | Provider controls provider authorization | Yes | Existing policy mapping; not assumed | No by default | Governed exceptional action only |
| Create assignment | No | No | Yes | Existing policy mapping | No | Exceptional intervention |
| Revoke/reassign/cancel | No | No | Yes | Existing policy mapping | No | Exceptional intervention |
| View business history | No, own history only | Provider own history | Yes | Yes by policy | No by default | Governed scope |
| Update order status directly | Never | Never | Never via delivery API | Never via delivery API | Never | Existing admin path only, governed |
| Mint/consume/verify QR | No | No | No | No | No | No as delivery operation |
| Mutate escrow/finance | No | No | No | No | No | Finance policy only |

Every row is enforced server-side and revalidated inside the mutating transaction.

## 27. Audit Design

### 27.1 Operational delivery history

`delivery_audit_records` should store: event ID, event type, actor subject type, actor user/provider/subject ID, business ID, order ID, task ID, assignment ID, prior state, resulting state, operation, reason, evidence reference/metadata, correlation/request ID, idempotency key hash, session/device metadata where justified, IP/user agent where existing security conventions permit, and timestamp.

Event types include capability created/activated/suspended/revoked/restored; profile changed; assignment proposed/assigned/accepted/declined/revoked/reassigned/cancelled/closed; task started/attempted/failed/retried/returned/cancelled/completed; completion rejected; stale command; duplicate command; and authorization denied.

### 27.2 Separation

- Delivery operational history explains task/assignment behavior.
- Security audit explains authentication, authorization denial, IDOR, replay, and policy events.
- `order_tracking` explains buyer-visible order milestones.
- `audit_trail` and escrow ledger explain financial effects.
- Case/dispute records explain governed exceptions.

These records may share correlation IDs but must not be collapsed into one generic event or financial audit row.

## 28. Transaction and Concurrency Design

All state changes use a PostgreSQL transaction and a stable lock order: task, active assignment(s), order, then dependent attempt/idempotency/audit records. Use `SELECT ... FOR UPDATE` for authoritative rows. Use optimistic versions in API requests to reject stale clients before mutation.

| Command | Transaction behavior |
|---|---|
| Assignment creation | Lock task; verify non-terminal task and no active primary; verify actor authorization and business; insert assignment, idempotency record, audit. Partial unique index is final race protection. |
| Acceptance | Lock assignment then task; verify status/version and live authorization; set accepted; audit. Acceptance after revoke returns conflict. |
| Decline | Lock assignment/task; require own assigned actor and reason; set declined; audit. |
| Revocation | Lock assignment/task; verify management/admin policy; set revoked with reason; invalidate subsequent commands; audit. |
| Reassignment | Lock task and current assignment; verify current active state; verify successor authorization; close old assignment and insert successor in one transaction; preserve predecessor; audit both. |
| Start | Lock task/assignment; require accepted active assignment; increment task version; audit. |
| Attempt/failure | Lock task/assignment; allocate `attempt_number` under lock; insert immutable attempt; update task; audit. |
| Retry | Lock task/assignment; require `FAILED`, non-terminal task, valid actor/successor; set `IN_PROGRESS`; audit. |
| Completion | Lock task, assignment, order; idempotency lookup; revalidate all predicates and eligibility; Order State Service updates order and tracking; update task and attempt; write audit; commit. |
| Cancellation/return | Lock task/assignment/order when order policy requires; validate terminal rules; update task/history; invoke Order State Service only for approved order effect. |

Race cases:

- Two sellers assign simultaneously: unique active-primary index plus task lock yields one winner; loser receives `409 ASSIGNMENT_ALREADY_ACTIVE`.
- Accept after revocation: locked assignment state fails; no task mutation.
- Complete after reassignment: assignment ID/version no longer active; reject.
- Duplicate completion: idempotency key and terminal task check return one result; no second tracking/financial effect.
- Retry after terminal state: reject under task lock.
- Stale client version: reject before mutation; client must re-fetch.
- Concurrent seller reassignment: serialized task lock; only one successor may be active.
- Concurrent admin intervention: same locks plus Model A revalidation; admin action cannot bypass transaction state.
- Deadlock/transient failure: rollback, structured telemetry, safe retry response; never partially commit task/order changes.

## 29. Security Threat Model

| Threat | Server-side control |
|---|---|
| Cross-business access | Join task, assignment, capability/provider relationship, membership, business, and order ownership in live predicates; reject client business IDs. |
| Unassigned-order IDOR | Every task/order projection and command requires active assignment or management scope. |
| Revoked actor | Re-read capability/provider authorization, membership, user, business, and assignment status on every command. |
| Suspended business/member/user | Existing live account/business checks plus delivery predicate fail closed. |
| Forged assignment/task IDs | UUID format validation is not enough; authorization is relation-based and query-scoped. |
| Forged actor IDs | Actor comes from authenticated session/provider subject, never body. |
| Direct order-status mutation | No delivery route accepts status; only Order State Service can perform delivery transition. |
| QR bypass | Keep buyer-bound QR service and route guards; no delivery service dependency that consumes QR. |
| Duplicate/replayed commands | Idempotency key, version, immutable command record, terminal checks, transaction locks. |
| Concurrent assignments/completion | Partial unique index and row locks. |
| Provider spoofing | Provider authentication, subject relationship, authorization validity, signature/replay controls before external enablement. |
| PII overexposure | SQL projections and DTO allowlists; no payment/escrow/email by default. |
| Client-side authorization bypass | Backend predicates are authoritative; UI claims are advisory only. |
| Audit tampering | Append-only delivery history in normal operation; restricted admin correction with reason and audit trail. |

## 30. Test Strategy

Tests must be added in the future implementation job; this report creates no tests.

| Area | Scenario | Expected result | Layer |
|---|---|---|---|
| Identity | Seller without capability | `403`, no task access | Unit/integration |
| Identity | Seller with active capability and assignment | Assigned projection/commands succeed | Integration |
| Identity | Inactive/suspended membership | Fail closed | Authorization/integration |
| Identity | External provider subject | Provider path only; no membership assumption | Integration |
| Identity | Unauthorized subject type | Rejected | Unit/security |
| Isolation | Correct business | Access succeeds | Integration |
| Isolation | Wrong/forged business ID | Rejected; no data leak | Security/integration |
| Isolation | Cross-business reassignment | Rejected | Integration |
| Capability | Create/activate/suspend/revoke/restore | Correct state/history and authorization | Service/integration |
| Assignment | Create, accept, decline, revoke, reassign, cancel | Exact state transitions | Service/integration |
| Assignment | Duplicate assignment | Unique conflict; one active primary | DB/integration |
| Assignment | Concurrent assignment race | One winner | Concurrency/integration |
| Assignment | Stale assignment | `409`; no mutation | Integration |
| Task | Create one task per obligation | Unique order/obligation task | DB/service |
| Task | Start/attempt/fail/retry/return/cancel | Exact state matrix | Service |
| Task | Retry same task | Same task ID, appended attempt | Integration |
| Task | Terminal command | Rejected/idempotent duplicate only | Service |
| Completion | Eligible `DELIVERED` | One order/task/tracking commit | Integration/Postgres |
| Completion | Ineligible order | No mutation; controlled error | Integration |
| Completion | Duplicate/stale/concurrent completion | One effect, safe result/conflict | Concurrency/integration |
| Completion | Tracking consistency | Tracking only after committed transition | Integration |
| QR | Delivery actor cannot consume QR | Rejected; QR unchanged | Security/regression |
| QR | Buyer QR remains buyer-controlled | Existing tests continue to pass | Regression |
| Escrow | Delivery cannot mutate finance | No financial method/route access | Authorization/service |
| Escrow | `DELIVERED` downstream eligibility | Existing escrow job behavior preserved | Financial integration |
| Escrow | Duplicate completion | No duplicate settlement | Financial/concurrency |
| Security | IDOR, cross-business, revoked actor, provider spoofing | Fail closed | Security/integration |
| Privacy | Projection excludes payment, wallet, escrow, unnecessary PII | Exact allowlist | Unit/API |
| Regression | Buyer, seller, admin, order, QR, escrow, dispute, auth | Existing suites pass | Full regression |

Existing anchors include `sellerPortalAuthorization.test.js`, `p15SecurityAuthorization.test.js`, admin Electron `auth.test.ts`, `assignment.test.ts`, `orders.test.ts`, `ipc.test.ts`, `preloadExposure.test.ts`, and financial QR/escrow integration suites. New delivery tests should mirror their repository/service harness patterns rather than creating a parallel framework.

## 31. Migration and Rollout Strategy

No migration is implemented here. The controlled sequence is:

1. Add additive tables, indexes, constraints, audit types, and repository migrations without changing existing order status or QR/escrow tables.
2. Deploy repository/service code that can read absent delivery rows and preserves existing buyer/seller/admin behavior.
3. Seed or backfill businesses only from existing verified membership/business rows; do not infer capability for every seller employee without an explicit seller decision.
4. Add task creation behind a feature flag or explicit obligation command. Pre-existing orders require a reviewed backfill policy by status and seller business; do not silently mutate order lifecycle records.
5. Enable seller capability/profile management for a pilot business scope.
6. Enable assignment and restricted execution with completion disabled until the exact eligibility policy is tested.
7. Enable delivery-originated `DELIVERED` only after Order State Service and downstream financial regression tests pass.
8. Enable external provider execution only after provider authentication prerequisites are deployed.
9. Monitor and expand business scope gradually.

Rollback must disable new commands and client navigation while preserving immutable delivery history. Do not delete tasks/attempts/assignments during rollback. Existing order, QR, escrow, dispute, and admin behavior remains available through its existing governed paths during a controlled rollback, subject to an explicitly documented operational policy.

Orders already in fulfillment require one of: explicit task creation and reconciliation, or continued existing admin handling. Orders with legacy courier metadata must retain those fields; metadata is not converted into actor identity or assignment without verified evidence.

## 32. Observability

Reuse current structured security logging and service logging conventions. Every delivery request should carry or generate a correlation/request ID. Logs should include event type, task ID, assignment ID, order ID, business ID, actor subject type and opaque actor ID, transition, result, latency, and error code. Do not log tokens, QR payloads, payment data, full addresses, or unmasked PII.

Required telemetry:

- authorization denials by reason and business scope;
- capability/provider revocation command results;
- assignment race conflicts and stale versions;
- duplicate/idempotency commands;
- completion eligibility failures;
- task/order transaction rollback and deadlock events;
- tracking reconciliation exceptions;
- missing task for eligible obligation;
- task/order status mismatch;
- external provider authentication failures;
- admin intervention with Model A assignment context.

Socket.IO delivery notifications are emitted after commit and are not the source of truth. A reconciliation job may compare task terminal state, assignment state, order status, tracking, and financial downstream state without changing authority boundaries.

## 33. Implementation Dependencies

### Existing reusable infrastructure

- PostgreSQL, UUIDs, check/partial unique indexes, triggers, and transaction wrappers.
- `users`, `businesses`, `business_memberships`, seller context selection, and live membership checks.
- JWT auth, token revocation, seller/admin route guards, and Model A admin policy.
- Order repository locking and existing order lifecycle persistence.
- Order tracking and Socket.IO notification plumbing.
- Buyer QR and escrow services, including idempotent settlement constraints.
- Existing security logging, error mapping, API client conventions, and test harnesses.

### Extensions required

- Extend business authorization with capability/provider predicates.
- Extend order lifecycle through a narrow Order State Service, without exposing broad admin mutation.
- Extend tracking invocation for approved delivery milestones.
- Extend seller portal navigation/API client with business-scoped management.
- Add delivery audit correlation while preserving existing financial/security audit records.
- Add admin Model A delivery intervention handlers only within existing policy.

### New components required

- Capability, profile, provider relationship/authorization, task, assignment, attempt, idempotency, and delivery audit persistence.
- Delivery repositories, Delivery Service, Order State Service, controllers/routes, validators, DTO mappers, and authorization predicates.
- Restricted execution surface and seller management views.
- Internal/provider task projections and concurrency/reconciliation telemetry.

### Decisions requiring repository-backed implementation design

- Exact Owner/Manager capability permission mapping.
- Exact eligible source states and order conditions for delivery-originated `DELIVERED`.
- Multi-seller order policy before task creation.
- External provider authentication mechanism.
- Completion evidence schema and retention policy.
- Delivery audit retention/export policy.
- Pre-existing order/task backfill policy.

These are implementation decisions, not alternate Job 2.10 architectures.

## 34. Explicit Non-Goals

This specification does not introduce:

- a delivery user role;
- a delivery department;
- a courier-admin role;
- multi-leg or relay delivery;
- concurrent active workers;
- GPS, continuous location, or device tracking;
- offline support;
- native mobile implementation;
- advanced proof-of-delivery;
- a new escrow mechanism;
- a new QR mechanism;
- unrelated order-state redesign;
- a carrier integration;
- direct delivery access to financial or dispute mutation.

## 35. Traceability Matrix

| Decision | Concrete design | Existing anchor | Job 2.10 link |
|---|---|---|---|
| Identity | `users.id`, seller role, provider subject type | `schema.sql`, `auth.cjs` | Internal/external identity |
| Affiliation | Active membership or provider relationship | `BusinessRepository`, membership schema | Business isolation |
| Authorization | Capability/provider authorization plus assignment | New predicates extending membership | Capability/provider distinction |
| Profile | Optional metadata-only profile | No current profile; DTO allowlist | Profile != authorization |
| Task cardinality | Unique task per business/order obligation | `orders`, `order_items` | One task per obligation |
| Assignment | Separate table with subject XOR and successor chain | `admin_assignments` pattern only | Assignment != admin assignment |
| Active primary | Partial unique index and task lock | Partial unique admin index | One active assignment |
| Attempts | Immutable task/assignment attempt rows | Existing audit/transaction patterns | Retry same task |
| Assignment lifecycle | State matrix with reasons/timestamps | Existing status patterns | Allocation vs execution |
| Task lifecycle | State matrix and terminal checks | `orders.status` is separate | Task state separation |
| Delivery Service | New bounded service | Existing service/repository/controller DI | Delivery Service boundary |
| Order State Service | Narrow transactional status authority | `OrderService`/`OrderRepository` | Controlled `DELIVERED` |
| Completion | Idempotent command through both services | Existing row locks/settlement uniqueness | Completion chain |
| Tracking | Approved order milestones plus internal task history | `orderTracking.cjs` | Tracking is projection |
| QR | No delivery access to QR | `BuyerService`, `qrToken.cjs` | Buyer-controlled QR |
| Escrow | Downstream observation only | `EscrowService`, release job | Financial separation |
| Seller portal | Owner/Manager business management; Staff execution only | seller membership/guards | Seller management |
| Execution surface | Assigned-task-only API and navigation | buyer/seller auth session patterns | Restricted execution |
| Admin | Model A intervention with reason/audit | `adminPolicy.cjs`, `admin_assignments` | Governed Model A |
| Audit | Separate delivery operational record, correlated IDs | `audit_trail`, tracking, escrow audit | Audit separation |
| Privacy | Assignment-scoped allowlist | Existing buyer/seller projections | Minimum data |
| Concurrency | Locks, versions, unique indexes, idempotency | Existing `FOR UPDATE`, transactions | Race prevention |
| Rollout | Additive migration, explicit backfill, feature gating | Existing schema migration style | No silent lifecycle changes |

## 36. Implementation Readiness Gate

The specification defines concrete target data entities, foreign keys, lifecycle/status fields, actor references, business/order/task/assignment references, reasons, evidence, correlation IDs, indexes, uniqueness, check constraints, concurrency controls, referential behavior, authorization predicates, service boundaries, API routes and DTOs, privacy projections, audit separation, transaction behavior, threat controls, test coverage, and rollout dependencies.

Two items are intentionally marked `UNKNOWN` until implementation evidence is produced: the exact eligible source states for delivery-originated `DELIVERED`, and the external provider authentication mechanism. Both are fail-closed prerequisites and do not reopen Job 2.10 architecture. Owner/Manager capability permission mapping is an explicit implementation detail under the existing seller authorization model.

**PASS — Implementation Specification Ready**

## 37. Findings Requiring Follow-Up

1. The next implementation job must decide and encode delivery eligibility from repository-supported order lifecycle evidence before enabling `DELIVERED`.
2. The next implementation job must map capability-management operations to the existing Owner/Manager seller authorization model without adding a role.
3. Multi-seller orders must be explicitly rejected or given a repository-backed policy before task creation; this document selects rejection for the initial one-business task model.
4. External provider execution must remain disabled until authenticated provider subjects and replay protection exist.
5. Completion evidence and retention must be bounded and privacy-reviewed before any file or advanced proof-of-delivery surface is added.
6. Existing broad admin status mutation must not be reused as the delivery actor command path.

## FINAL RESULT

```text
Job 2.10 Architecture Closed
        ->
Job 2.11 Implementation Specification Closed
        ->
Next Job: Controlled Delivery Actor Infrastructure Implementation
```

`Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design.md` is a design deliverable only. No source files, migrations, routes, services, middleware, client components, tests, database schema, order lifecycle, QR logic, escrow logic, or admin architecture were changed by this job.
