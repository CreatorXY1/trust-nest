# Job 2.10 — Delivery Actor Architecture and Decision Record

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Architecture decision record; implementation intentionally deferred  
**Baseline:** Job 2.9.1 — Delivery Actor Architecture & Boundary Investigation

## 1. Executive Summary

TrustNest should introduce Delivery Actor as an assignment-scoped operational capability, not as a new global replacement for seller, admin, buyer, or finance identities.

The selected target is a **hybrid identity architecture**:

- Seller-owned workers remain authenticated TrustNest seller users and retain an active `business_memberships` relationship to each seller business they serve.
- A separate, business-scoped delivery capability/profile states that the member is enabled for delivery operations. This capability is independently suspendable and auditable.
- A worker may serve multiple businesses through separate active business affiliations and capabilities. One business cannot authorize access to another business's orders.
- External courier providers/workers are represented through a separate external-courier subject/credential boundary. They are not seller members and are not converted into admin users.
- A delivery assignment grants order scope. Capability alone never grants access to arbitrary seller orders.
- A separate delivery task lifecycle records operational progress. It does not replace or redefine the global order lifecycle.
- Delivery completion may emit a narrowly defined delivery-completed event and a permitted order transition, but it never directly mutates wallets, ledgers, escrow, refunds, disputes, or buyer verification.
- Buyer-bound QR verification remains buyer-authenticated, buyer/order-bound, expiring, one-time, and transactional. A delivery worker may support the physical handover and record a delivery attempt, but cannot verify the buyer token or acquire escrow authority.
- Seller delivery management belongs in the existing seller portal boundary; execution should use a dedicated, least-privilege delivery surface that may later become mobile-oriented.

This design preserves existing seller ownership, Governed Model A admin authorization, buyer-scoped access, tracking infrastructure, QR security, and escrow separation.

## 2. Verified Baseline from Job 2.9.1

The following are treated as established repository facts:

- `users.role` currently distinguishes `buyer`, `seller`, and `admin`; it has no delivery role.
- Seller affiliation uses `business_memberships` with `OWNER`, `MANAGER`, and `STAFF` membership roles and active/suspended/revoked lifecycle states.
- Seller resource ownership remains represented by the preserved business owner (`businesses.seller_account_id` and seller-owned order data).
- Existing seller access is business-context access, not assigned-order access. Seller confirmation is narrower than administrative fulfillment/logistics mutation.
- Admin logistics uses Governed Model A and `admin_assignments`. That is an administrative authorization model, not a delivery assignment model.
- `orders` already contains fulfillment and external-courier metadata, including `courier_partner`, `courier_tracking_id`, and `courier_label_url`.
- `order_tracking` and `order_tracking_locations` provide order tracking/location infrastructure but do not identify a physical worker or assignment.
- Socket.IO order updates exist, but current events do not prove worker identity or assignment scope.
- Buyer QR handover is signed, buyer-bound, order-bound, expiring, one-time, and transactionally consumed. It does not identify a courier.
- Escrow release and financial mutations remain separate services and paths, including buyer, admin, and scheduled-job behavior.
- No dedicated delivery identity, delivery capability, order assignment, delivery authorization boundary, delivery task lifecycle, delivery portal, or delivery audit attribution currently exists.

These facts constrain the target architecture. This document does not redesign the existing systems merely to make delivery easier to implement.

## 3. Architecture Goals

- Establish an explicit person/business/order chain for seller-owned delivery.
- Enforce least privilege server-side at authentication, business, capability, assignment, operation, and state-transition boundaries.
- Preserve seller business isolation and existing seller ownership semantics.
- Support a worker serving multiple businesses without merging those businesses.
- Make suspension, revocation, reassignment, and failure auditable and immediately enforceable.
- Separate delivery-task state from global order state.
- Integrate with existing tracking, Socket.IO, buyer handover, and escrow without transferring their authority.
- Minimize buyer data exposed to a worker and support operational privacy controls.
- Distinguish seller-owned workforce from external couriers.
- Preserve Governed Model A as the admin boundary.
- Leave a credible path to a mobile-oriented execution client without prematurely committing to native mobile implementation.

## 4. Non-Goals

This job does not implement or change:

- source code, routes, middleware, services, UI, schema, migrations, or roles;
- existing seller membership or seller ownership semantics;
- existing admin roles, `admin_assignments`, or Governed Model A;
- global order states or the existing buyer QR security model;
- wallet, ledger, escrow, refund, settlement, or dispute logic;
- GPS tracking implementation;
- external courier API integrations;
- a native mobile application;
- a new admin department or delivery-specific admin role.

## 5. Candidate Delivery Identity Models

| Model | Identity ownership and affiliation | Strengths | Trade-offs and risks | Compatibility conclusion |
|---|---|---|---|---|
| **A — Seller `STAFF` + delivery capability** | A seller user remains an active business member, normally `STAFF`, with an additional delivery capability. | Reuses authentication, membership lifecycle, multi-business selection, seller ownership, and existing suspension controls. Makes delivery capability additive and least disruptive. | A generic `STAFF` role cannot itself express delivery authority; capability and assignment must be explicit. Existing seller portal access may be broader than a delivery worker needs unless the client boundary is tightened. | Strong internal-worker foundation, but capability must be modeled separately from role. |
| **B — Seller user + delivery profile** | A seller user and active business member receives a dedicated delivery profile/entity containing delivery status and operational settings. | Separates operational delivery lifecycle from generic membership; supports vehicle, training, consent, and worker-specific settings without changing `users.role`. | Adds a profile relation and lifecycle to govern; profile cannot replace business membership or assignment. | Best internal shape when used together with Model A's identity and membership. |
| **C — Separate delivery identity** | Delivery workers have a new global account class independent of seller users. | Strong client and permission isolation; useful if workers are never ordinary seller users. | Duplicates identity, login, recovery, membership, suspension, privacy, and multi-business mechanisms; conflicts with the current three-role model and makes internal workers harder to govern. | Not selected as the default seller-owned model. |
| **D — External courier identity** | A courier provider or worker is represented independently from seller membership, usually through an integration subject or invited external account. | Correctly models third-party carrier ownership and avoids pretending a carrier worker is a seller employee. | Requires provider trust, invitation/credential lifecycle, contract scope, revocation, and integration-specific privacy controls. | Required as a separate compatibility boundary, not a replacement for internal workers. |
| **E — Hybrid** | Internal workers use seller user + membership + delivery capability/profile; external providers use a distinct external-courier subject. | Preserves current compatibility while supporting contractor/provider relationships and future carrier integrations. Keeps the source of business authorization explicit for each relationship type. | More than one subject type must be handled consistently in assignment, audit, privacy, and revocation code. The subject type must never be inferred only from display metadata. | **Selected.** It matches current constraints and future scalability. |

No numerical ranking is used. Model E is selected because no single identity relationship accurately represents both a seller's own workforce and an independent carrier.

## 6. Selected Identity Model

A **Delivery Actor** is a delivery-capable subject authorized to perform a limited delivery operation for a specific seller business and a specific active delivery assignment.

For seller-owned delivery, the subject is:

```text
users (authenticated person, role=seller)
  + active business_memberships row
  + active delivery capability/profile for that business
  + active delivery assignment for the order/task
```

The capability/profile is not a new global `users.role`. It records delivery-specific status and policy attributes, such as activation, suspension, revocation, eligibility, and optional operational metadata. It must not become a second owner of seller orders.

For an external courier, the subject is an independently governed external-courier identity or provider-scoped credential. It is linked to a seller business and assignment through an explicit relationship and is never treated as a seller member or admin user by implication.

Consequences:

- One person may serve multiple businesses through separate memberships and separate capabilities.
- Suspending capability for Business A does not automatically suspend the person's Business B capability.
- Suspending or revoking the underlying user or business membership immediately invalidates delivery authorization for the affected business.
- Delivery capability is independently suspendable, so a worker can lose delivery authority while retaining only whatever ordinary seller access the business policy permits.
- The target authorization contract can support a delivery-only execution surface even when ordinary seller portal permissions are not granted. Existing seller routes must not be assumed to provide this isolation until separately reviewed.

## 7. Business Affiliation Architecture

The relationship is:

```text
User / External Courier Subject
        |
        v
Business Affiliation
        |
        v
Delivery Capability/Profile
        |
        v
Delivery Assignment
```

For internal workers, `business_memberships` remains the source of business affiliation. The delivery capability/profile is a subordinate business-scoped relationship, not a replacement membership and not a duplicate seller owner.

Rules:

- A worker may belong to multiple seller businesses. Each business affiliation is evaluated independently.
- A capability is valid only while the underlying user, business, and membership are active and the capability itself is active.
- Business suspension, owner suspension, membership suspension, membership revocation, account lock, or business deletion makes delivery authorization fail closed for that business.
- Capability suspension/revocation is independently enforceable and should not require changing generic membership role.
- Membership suspension automatically removes delivery access because membership is a prerequisite. Restoring membership does not automatically restore a separately suspended capability.
- A delivery capability may be used by a dedicated delivery client without granting generic seller-management permissions. This is a target authorization property, not a claim that current seller routes already provide it.
- An external-courier relationship must carry its own provider/business status and cannot be satisfied by `business_memberships` unless the provider worker is deliberately converted into an internal seller member.

## 8. Delivery Authorization Architecture

The server-enforced authorization predicate is:

```text
Authenticated subject
AND active seller business affiliation
AND active delivery capability for that business
AND active delivery assignment for this order/task
AND operation permitted by capability and assignment state
AND requested transition permitted by the delivery service
```

For external couriers, replace the internal membership condition with a valid provider/business affiliation and active external-courier credential, while retaining capability, assignment, operation, and state checks.

Authorization layers:

- **Authentication middleware:** validates the session/token and resolves the subject. It must not authorize an order merely from client-provided business or order IDs.
- **Business-context middleware/service:** resolves the active business affiliation from server-side membership or external relationship state and rejects suspended, revoked, deleted, or mismatched businesses.
- **Capability guard:** verifies delivery capability status, operation grants, and any worker restrictions.
- **Assignment guard:** loads the authoritative assignment/task for the business and order, verifies the actor is the active assignee, and checks assignment state.
- **Delivery service:** validates the state machine, task preconditions, idempotency, reason requirements, and allowed side effects.
- **Transaction boundary:** assignment acceptance, start, completion, cancellation, revocation, and any coupled order/tracking event must lock and re-read the assignment/task/order rows in one transaction. The transaction must reject stale versions and duplicate terminal actions.

Role-based access is insufficient by itself. Seller `OWNER`, `MANAGER`, and `STAFF` may control business-management authority, but delivery execution requires capability plus assignment. Assignment grants order scope; it does not grant business-wide delivery access. Frontend restrictions are advisory only.

## 9. Delivery Assignment Architecture

An assignment is an explicit seller-business-to-delivery-subject-to-order relationship. It is owned operationally by the seller business and references the business, order, delivery subject, task, creator, and lifecycle history.

Target rules:

- Seller Owner and authorized Seller Manager create routine assignments.
- Seller Staff cannot create or reassign assignments by virtue of `STAFF`; a separately granted delivery-management capability may allow limited management if the business policy explicitly permits it.
- The Delivery Actor may accept or reject an offered assignment, but cannot assign an order to themselves.
- The assigning seller authority may cancel, revoke, or reassign before completion. Reassignment closes the prior active assignment and creates a new historical assignment; it does not erase history.
- Admin Fulfillment & Logistics may intervene only under governed administrative permission and an auditable operational reason, primarily for emergency reassignment, investigation, or failure handling. Admin action remains distinct from seller ownership.
- At most one active primary delivery assignment exists for a delivery task at a time. Multiple workers may be associated over time through history. Concurrent active workers require an explicit future multi-leg/relay design and are excluded from the default model.
- Acceptance is required before the actor may start the task. A seller may cancel an unaccepted assignment; a rejected assignment becomes available for reassignment and is retained in history.
- Assignment state is independent from global order state. A task can be cancelled or reassigned while the order remains `SHIPPED`, and an order can be `DELIVERED` while the task is awaiting administrative reconciliation only under an explicitly permitted transition.

Minimum assignment lifecycle:

```text
ASSIGNED -> ACCEPTED -> IN_PROGRESS -> COMPLETED
     |          |             |
     v          v             v
 CANCELLED  REVOKED       DELIVERY_ATTEMPTED -> FAILED -> RETURNED
```

`REASSIGNED` is a historical outcome/event that closes one assignment and points to a successor assignment, rather than a long-lived active state. A worker rejection is recorded as an assignment outcome and returns the task to an assignable state. Terminal states are immutable except through a new assignment or governed correction workflow.

Required assignment data conceptually includes: business, order, task, subject type/id, state, created/accepted/started/completed/cancelled/revoked timestamps, actor attribution, creator, reason, predecessor/successor links, optimistic version, and audit references.

## 10. Assignment Authority Matrix

Legend: **Yes** means normal authority; **Conditional** means only with a separately granted capability or governed exception; **No** means the actor must not perform the operation.

| Operation | Seller Owner | Seller Manager | Seller Staff | Delivery Actor | Admin |
|---|---:|---:|---:|---:|---:|
| View delivery workers | Yes, own business | Yes, own business | No by default | No, except self and assignment context | Conditional, governed scope |
| Create assignment | Yes | Yes | No by default | No | Conditional, emergency/operational intervention |
| Accept assignment | No, unless also the assigned actor | No, unless also the assigned actor | No, unless also the assigned actor | Yes, own assignment | No, except governed correction |
| Cancel assignment | Yes | Yes | No by default | Conditional, self-rejection before start or failure request | Conditional, governed intervention |
| Reassign | Yes | Yes | Conditional only with explicit management capability | No | Conditional, emergency intervention |
| Revoke worker access | Yes, own business capability | Conditional, delegated business-management capability | No | No | Conditional, suspend platform access only within admin governance; not seller membership ownership |
| Start delivery | No, unless assigned actor | No, unless assigned actor | No, unless assigned actor | Yes, own accepted assignment | No as a delivery actor; may correct under governed process |
| Complete delivery | No, unless assigned actor and policy explicitly permits operational completion | No, unless assigned actor and policy explicitly permits operational completion | No, unless assigned actor and policy explicitly permits operational completion | Yes, own active assignment, subject to completion evidence and state checks | Conditional, operational override/investigation; never direct escrow authority |

Rationale:

- Owner and Manager manage the seller workforce because they represent the business, but their management rights do not turn them into delivery actors.
- Staff is intentionally not a delivery manager merely because it is a seller role. A separate management capability may be delegated later.
- The worker controls only execution of their own accepted task. This prevents self-assignment and cross-order access.
- Admin authority is intervention and oversight under Governed Model A, not ownership of seller workers. Administrative actions require explicit permission, reason, audit attribution, and should be visibly distinguished from seller actions.

## 11. Delivery Task Lifecycle

The delivery task lifecycle is the operational lifecycle for a particular delivery obligation. It is separate from order state.

Selected minimum states:

- `ASSIGNED`: an active assignment exists but the worker has not accepted it.
- `ACCEPTED`: the worker accepted the assignment and may prepare for pickup.
- `IN_PROGRESS`: the worker has started execution, including pickup/transit.
- `DELIVERY_ATTEMPTED`: the worker reached the delivery stage and recorded a successful or unsuccessful attempt with a required outcome reason.
- `COMPLETED`: the delivery obligation is completed operationally, subject to any separate buyer handover/receipt boundary.
- `FAILED`: the attempt did not complete delivery and requires disposition, retry, or return handling.
- `RETURNED`: the package was returned to the seller or designated return point.
- `CANCELLED`: the task was cancelled before completion by an authorized party.
- `REVOKED`: the current assignment was withdrawn because the actor or assignment is no longer valid.

Pickup is represented by the transition into `IN_PROGRESS` plus a pickup event/evidence record; a separate `PICKED_UP` state is deferred unless operational evidence proves it is needed. Transit is an activity within `IN_PROGRESS`, not a new global order state. Reassignment creates a new assignment/task history link rather than mutating prior history.

Failure outcomes include customer unavailable, incorrect address, damaged package, lost package, refused delivery, safety issue, and other controlled reasons. `FAILED` does not itself change escrow or mark the order delivered. `RETURNED` requires a seller/admin disposition and may lead to a new assignment.

Illustrative order mapping, subject to implementation preconditions:

- Assignment accepted: no required global order mutation.
- Task starts/pickup: may cause a narrowly permitted operational order event where the existing order is eligible; it must not bypass seller/admin status rules.
- Delivery attempt: records task/tracking activity; does not mean `DELIVERED`.
- Successful task completion: may request or trigger only the specifically approved `DELIVERED` transition, with transaction and policy checks.
- Buyer QR verification and buyer receipt remain separate events and may lead to `HANDOVER_VERIFIED` or `COMPLETED` only through existing buyer/financial boundaries.

## 12. Order Status Authority

A Delivery Actor must not receive unrestricted access to `PATCH /api/admin/orders/:id/status`.

The target design gives the actor a dedicated delivery operation boundary:

- The actor may mutate delivery-task state: accept, start, record attempt, record failure, and complete the task when permitted.
- The actor may request or cause a narrowly defined operational transition to `OUT_FOR_DELIVERY` or `DELIVERED` only through a delivery service that validates task state, assignment ownership, evidence, idempotency, and the allowed order transition.
- The actor may never set arbitrary order statuses, bypass seller ownership, or mutate administrative/financial states.
- `HANDOVER_VERIFIED`, `COMPLETED`, `REFUNDED`, `DISPUTED`, financial holds, and administrative overrides remain outside actor authority. `HANDOVER_VERIFIED` is established only by the existing buyer-bound handover verification path unless a future ADR explicitly changes it.
- A delivery task completion event may be consumed by existing order logic as a controlled operational input, but the consumer must preserve existing escrow predicates and audit rules.

This preserves a narrow command boundary rather than exposing a generic status patch endpoint.

## 13. Tracking Integration

Worker activity produces two distinct categories of records:

1. **Delivery task events:** assignment acceptance, start, pickup, attempt, failure, completion, return, and reassignment, each attributed to actor, business, assignment, and task.
2. **Order tracking events:** only approved milestones that are meaningful to buyer-facing order history, such as `OUT_FOR_DELIVERY`, delivery attempt, or `DELIVERED`.

Existing `order_tracking` remains the buyer-visible order history projection. Existing `order_tracking_locations` remains usable for approved location points, but a row must not be interpreted as proof of worker identity unless actor/assignment attribution is added in a future schema decision. Socket.IO `order:updated` may notify authorized subscribers after a committed task/order event; it is not an authorization mechanism.

GPS is explicitly deferred. If worker location is introduced later, the design must require:

- explicit worker notice and consent where legally/operationally required;
- purpose limitation to active delivery tasks;
- sampling/frequency limits rather than continuous collection by default;
- short retention and deletion rules;
- access limited to the assigned business and governed admin investigation;
- encryption, auditability, and correction/deletion handling;
- no use as a covert productivity monitor or buyer-wide location feed.

## 14. Handover Integration

**Selected option: Option B.** A Delivery Actor may participate in the physical handover and record a delivery attempt or task completion, while buyer verification remains unchanged.

The actor must not scan, verify, consume, mint, or bypass the existing buyer-bound QR token. The buyer remains the authenticated verifier of the token. The existing guarantees remain mandatory:

- token is bound to buyer and order;
- token is signed and server-validated;
- token expires;
- token is one-time and consumed transactionally;
- order locking and eligible-state checks remain in the existing handover service.

A worker may display an instruction to ask the buyer to complete verification, but the worker's task completion does not establish `HANDOVER_VERIFIED`. A delivery completion event can coexist with buyer QR verification and may be reconciled by existing order rules. No delivery worker authority is granted over buyer verification or the resulting escrow side effect.

## 15. Escrow Boundary

```text
Delivery operation != escrow authority
```

Delivery completion records an operational outcome and, where explicitly approved, emits a controlled event that may make an order eligible for existing downstream behavior. It does not directly:

- mutate wallet balances;
- write escrow ledger or settlement rows;
- release escrow;
- issue a refund;
- freeze or override financial state;
- resolve a dispute;
- verify buyer QR handover.

If the existing scheduled escrow release consumes `DELIVERED` or `HANDOVER_VERIFIED`, the delivery service may indirectly satisfy an existing order eligibility condition only through an approved, transactional order transition. The escrow service remains the owner of release, idempotency, ledger mutation, and financial audit. Any change to that contract requires a separate finance ADR and explicit implementation review.

## 16. Delivery Portal/Client Architecture

**Selected option: Option D — Hybrid.**

- Seller workforce management lives in the existing seller React portal: invite/enable a worker, view capability status, assign/reassign tasks, revoke capability, and review operational history.
- Delivery execution lives in a dedicated delivery route/surface with a restricted navigation model, order-scoped APIs, and a session policy appropriate for field work. It may initially be web-based and later become a mobile client without changing the authorization contract.
- The delivery surface must not expose seller catalog, settlement, wallet, escrow, admin, or unrelated buyer routes.
- Authentication may reuse TrustNest identity infrastructure, but client navigation and token/session claims must not be treated as authorization. Every delivery API repeats server-side checks.
- External courier access, when implemented, uses a distinct provider/external-courier login or credential boundary and never the admin Electron app.

This approach keeps business management where seller operators already work while making delivery execution intentionally narrow and future-mobile-friendly. A full native mobile application is deferred until field usability, offline needs, device security, and location policy are proven.

## 17. Privacy and Data Minimization

The delivery API should expose an order-scoped projection, not the full buyer or order record.

| Data | Default delivery access | Rationale |
|---|---|---|
| Buyer name | Yes, minimum display name | Needed to identify the recipient at handover. |
| Delivery address | Yes, only for the active task and only to the required precision | Required to deliver; access expires with assignment/task. |
| Phone number | Conditional, masked or relay number preferred | Needed only when delivery coordination requires it. |
| Email | No by default | Not needed for physical delivery. |
| Order contents | Conditional, item/category summary only | Expose only what is needed for handling, safety, or identification. |
| Payment information | No | Financial data is outside delivery need. |
| Seller information | Minimum business/display identity | Needed to identify the dispatching business, not its private account data. |
| Delivery notes | Yes, filtered and safety-reviewed | Operationally relevant notes only; no unrestricted internal notes. |

The projection must enforce business and assignment scope server-side, redact sensitive fields, log access where justified, expire access after task closure/revocation, and avoid embedding buyer data in long-lived client storage or push payloads.

## 18. Audit Architecture

The architecture keeps four records conceptually distinct:

- **Operational delivery history:** task and assignment timeline used to operate and reconcile delivery.
- **Security audit:** authentication, authorization decisions, capability changes, assignment creation/revocation, denied access, and administrative intervention.
- **Order tracking:** buyer-facing order milestones and approved location/event projection.
- **Financial audit:** escrow, wallet, ledger, settlement, refund, and release records owned by finance/escrow services.

Every delivery mutation should record, at minimum:

- actor subject and subject type;
- seller business;
- order and delivery task;
- assignment identifier;
- operation/command;
- previous state and resulting state;
- server timestamp;
- reason/outcome code where applicable;
- request/idempotency or correlation identifier;
- device/session metadata only where necessary for security and dispute investigation.

Audit records are append-only from the actor's perspective. Corrections use a new governed event; history is not rewritten. External courier provider identity, internal user identity, and admin identity must remain distinguishable in attribution.

## 19. External Courier Compatibility

Seller-owned delivery and external courier metadata are separate concepts:

```text
Seller-Owned Delivery Actor
  = TrustNest subject authorized by seller business + capability + assignment

External Courier / Carrier
  = provider-owned subject or carrier integration + provider reference + assignment context
```

`courier_partner`, `courier_tracking_id`, and `courier_label_url` remain carrier/order metadata. They do not prove that a named internal worker carried the package and must not be treated as a delivery assignment.

A seller may use either a seller-owned task or an external-carrier task, but the task type and source of operational truth must be explicit. External carrier webhooks or API updates must be authenticated, replay-protected, mapped to the correct seller/order, and prevented from acquiring seller portal or admin permissions. A provider worker can be introduced later as an external-courier subject without changing internal membership semantics.

## 20. Admin Boundary

Governed Model A remains the admin authorization system. Admin Fulfillment & Logistics may:

- view delivery operations within assigned module and permission scope;
- investigate delivery failures and disputes;
- perform emergency reassignment, cancellation, or operational correction when explicitly permitted;
- coordinate carrier or seller escalation;
- review delivery audit history and task evidence;
- intervene when a seller is unavailable or a safety/fraud issue requires platform action.

Admin must not:

- become the owner of seller workers;
- use `admin_assignments` as a seller delivery assignment;
- automatically gain seller membership or seller portal rights;
- release escrow through delivery tooling;
- use a broad admin status patch as a substitute for a delivery task command.

All intervention needs explicit Governed Model A permission, reason, actor attribution, and a visible administrative audit classification. Finance and dispute operations remain governed by their existing boundaries.

## 21. Failure and Exception Model

| Event | Delivery-task response | Order/tracking response | Handover/escrow response |
|---|---|---|---|
| Worker rejects assignment | Record rejection; return task to assignable state | No automatic delivered transition; optional operational event | No effect |
| Seller cancels assignment | Close assignment as cancelled | Preserve current order state; emit reconciliation event if needed | No effect |
| Worker capability suspended/revoked | Immediately block new commands; revoke active assignment or place it in reassignment-required state | No automatic order completion; notify seller/admin | No effect |
| Business/member suspended | Fail authorization; active task requires governed reassignment | Preserve order; expose operational exception to authorized seller/admin | No effect |
| Customer unavailable | Record `DELIVERY_ATTEMPTED` with reason, then `FAILED` if no retry | Buyer-visible attempt event may be emitted; no `DELIVERED` | No escrow release |
| Incorrect address | Record failed attempt and exception evidence | Hold for seller/admin disposition; no automatic completion | No effect |
| Damaged package | Record failure/evidence; route to seller/admin case/dispute process | Do not mark delivered unless separately accepted under policy | Escrow remains under existing dispute/hold rules |
| Lost package | Record failure and security/dispute escalation | Admin/seller disposition required | No worker financial authority; existing dispute/refund boundary decides |
| Return-to-seller | Task becomes `RETURNED` after evidence/acceptance | Order remains subject to seller/admin return disposition | No automatic release or refund from task event |
| Reassignment | Close prior assignment; create successor; retain predecessor history | Keep order/task continuity | No effect |
| Duplicate completion | Transactional state/version/idempotency check returns one committed result | One tracking/order event maximum | No duplicate financial effect |
| Concurrent workers | Default policy rejects a second active primary assignment | No ambiguous status authority | No effect |
| Stale assignment | Re-read and lock assignment/task/order; reject stale version | No mutation from stale client | No effect |

Disputes, refunds, and escrow holds are referrals/events into existing governed systems, not delivery operations.

## 22. Security Threat Model

| Threat | Architectural mitigation |
|---|---|
| Accessing another seller's order | Resolve business affiliation server-side; require matching business and active assignment; never trust client business/order claims. |
| Accessing an unassigned order | Assignment guard is mandatory for every execution/read operation; capability alone grants no order scope. |
| Retaining access after revocation | Revalidate live membership, capability, assignment state, and subject status on every command; invalidate/reject cached sessions and active tasks. |
| Retaining access after business suspension | Business status is a prerequisite and is checked live; suspension fails closed across all assignments for that business. |
| Manipulating delivery status | Dedicated command/state machine; no generic admin status endpoint; transaction locks and allowlisted transitions. |
| Falsely completing delivery | Require accepted active assignment, completion evidence/reason, optional policy-required proof, idempotency, and audit; completion does not equal buyer verification. |
| Replaying handover operations | Preserve existing signed, expiring, one-time, transactional buyer QR flow; delivery actor cannot consume the token. |
| Exposing buyer PII | Assignment-scoped minimized projection, masked contact, no payment/email by default, short-lived access, redacted logs/push data. |
| Staff privilege escalation to delivery management | Separate capability for management operations; `STAFF` alone cannot assign/reassign/revoke. |
| Delivery actor impersonation | Strong existing authentication, session/device controls, subject attribution, step-up authentication for sensitive management, and anomaly/security audit. |
| Assignment race conditions | Database transaction, row locks or optimistic version, unique active-primary constraint, idempotency key, and stale-command rejection. |
| Client-side authorization bypass | Backend middleware and service checks are authoritative; UI only reflects allowed actions. |
| External courier spoofing | Provider-scoped credentials/webhook signatures, replay protection, explicit provider/order mapping, and no implicit seller/admin identity conversion. |
| Audit tampering | Append-only delivery/security audit, immutable prior states, governed corrections, and separate financial audit ownership. |

## 23. Architecture Decision Records

### ADR-2.10.1 — Delivery identity model

**Decision**  
Adopt the hybrid model: seller user + business membership + delivery capability/profile for internal workers, with a separate external-courier subject boundary.

**Context**  
The repository has seller users and business memberships but no delivery identity, while external carriers are represented only by order metadata.

**Options Considered**  
Seller staff capability, seller delivery profile, separate delivery identity, external courier identity, and hybrid.

**Chosen Direction**  
Hybrid, with the seller-affiliated profile as the default internal model.

**Rationale**  
It preserves existing identity and ownership boundaries while accurately modeling independent carriers.

**Consequences**  
Authorization and audit must support internal and external subject types. No new global delivery role is required.

**Constraints**  
Do not repurpose `admin_assignments` or create a second seller owner.

**Open Follow-up**  
Define the exact profile attributes, invitation/verification flow, and provider credential model before schema work.

### ADR-2.10.2 — Business affiliation and capability

**Decision**  
Keep `business_memberships` as internal business affiliation and add a separate business-scoped delivery capability/profile.

**Context**  
Membership expresses business relationship but not delivery eligibility or least privilege.

**Options Considered**  
Use membership role alone; create a new global delivery role; use a separate profile; use an external-only identity.

**Chosen Direction**  
Membership is necessary but insufficient; active capability is independently suspendable.

**Rationale**  
It supports multiple businesses, independent revocation, and additive authorization without duplicating ownership.

**Consequences**  
Every delivery request has two business checks: membership/relationship and capability.

**Constraints**  
Business or membership suspension always removes delivery access; capability restoration is not automatic.

**Open Follow-up**  
Decide whether delivery-only users may be invited without exposing existing generic seller routes.

### ADR-2.10.3 — Delivery authorization

**Decision**  
Use capability-plus-assignment authorization enforced in middleware and services, with transactional state checks.

**Context**  
Current seller and admin authorization does not provide order-scoped worker access.

**Options Considered**  
Role-only, capability-only, assignment-only, or the combined predicate.

**Chosen Direction**  
Authenticated subject + active business affiliation + active capability + active assignment + allowed operation/state.

**Rationale**  
No single factor answers both “may this person deliver for this business?” and “may they act on this order now?”

**Consequences**  
The client cannot safely cache authorization as a permanent fact; the server revalidates live state.

**Constraints**  
No frontend-only restriction and no generic status endpoint.

**Open Follow-up**  
Define permission names and the exact middleware/service contract.

### ADR-2.10.4 — Assignment model

**Decision**  
Use explicit, business-owned, order-scoped assignments with one active primary worker and immutable assignment history.

**Context**  
No existing relationship connects a seller business, worker, and order.

**Options Considered**  
Implicit worker access from seller membership, order metadata only, a reusable admin assignment, or explicit delivery assignment.

**Chosen Direction**  
Explicit assignment/task relationship with acceptance, state, timestamps, reason, and predecessor/successor history.

**Rationale**  
Explicit assignment is required for least privilege, reassignment, audit, and concurrency control.

**Consequences**  
Assignment data and lifecycle become a new operational boundary; `admin_assignments` remains separate.

**Constraints**  
At most one active primary assignment by default; concurrent relay is deferred.

**Open Follow-up**  
Confirm whether multi-leg deliveries are a near-term requirement.

### ADR-2.10.5 — Assignment authority

**Decision**  
Owner and Manager manage routine assignments; Staff and Delivery Actor do not manage assignments by default; Admin may intervene only through governed permissions.

**Context**  
Existing seller roles have unequal business authority and admin logistics is separately governed.

**Options Considered**  
All seller roles equal, worker self-assignment, owner-only management, or differentiated authority.

**Chosen Direction**  
Differentiated authority with optional explicit staff management capability.

**Rationale**  
It avoids privilege escalation while allowing businesses to delegate later.

**Consequences**  
Business policy and capability grants require explicit review and audit.

**Constraints**  
Admin intervention never makes an admin the seller worker owner.

**Open Follow-up**  
Define whether Manager can revoke capability or whether that remains Owner-only.

### ADR-2.10.6 — Delivery lifecycle

**Decision**  
Use a separate delivery-task lifecycle: `ASSIGNED`, `ACCEPTED`, `IN_PROGRESS`, `DELIVERY_ATTEMPTED`, `COMPLETED`, `FAILED`, `RETURNED`, `CANCELLED`, and `REVOKED`; treat reassignment as a historical transition creating a successor assignment.

**Context**  
Global order statuses do not capture worker acceptance, attempts, failure, or return.

**Options Considered**  
Reuse order status, add only assignment status, or add a separate task lifecycle.

**Chosen Direction**  
Separate task lifecycle with narrow order-status integration.

**Rationale**  
Operational delivery facts and commerce lifecycle facts change at different authorities and times.

**Consequences**  
Reconciliation rules and idempotency are required between task and order state.

**Constraints**  
No automatic escrow or buyer verification side effect from task state alone.

**Open Follow-up**  
Finalize evidence requirements for completion and failed attempts.

### ADR-2.10.7 — Order-status authority

**Decision**  
Delivery actors use dedicated delivery commands and may influence only explicitly allowlisted operational transitions; they cannot call the admin status mutation boundary.

**Context**  
The admin status endpoint is broader than delivery needs and includes sensitive states.

**Options Considered**  
No order influence, unrestricted status mutation, or narrow transition requests.

**Chosen Direction**  
Narrow transition requests mediated by the delivery service; sensitive states remain excluded.

**Rationale**  
The actor needs operational integration but not global order authority.

**Consequences**  
The service must coordinate task/order transaction behavior and define eligible transitions.

**Constraints**  
No `HANDOVER_VERIFIED`, `COMPLETED`, refund, dispute, or financial override authority.

**Open Follow-up**  
Resolve the exact allowed transition set against current backend status behavior before implementation.

### ADR-2.10.8 — Tracking integration

**Decision**  
Record delivery task events separately and publish only approved milestones into existing order tracking; defer GPS.

**Context**  
Existing tracking is order/status-oriented and does not prove worker identity.

**Options Considered**  
Task events only, tracking events only, both, or worker GPS-first.

**Chosen Direction**  
Both task history and selected order events, with no GPS implementation in the first delivery slice.

**Rationale**  
Operations require detailed task history while buyers need a stable order timeline.

**Consequences**  
Event classification and attribution must remain clear; Socket.IO remains notification only.

**Constraints**  
Location data cannot imply worker identity without an explicit data model decision.

**Open Follow-up**  
Define location consent, retention, and evidence policy before collecting worker coordinates.

### ADR-2.10.9 — Handover integration

**Decision**  
Choose Option B: worker participates in physical handover, but buyer remains the only verifier of the existing buyer-bound QR token.

**Context**  
The QR flow is already buyer-bound, one-time, expiring, and transactional.

**Options Considered**  
Buyer-only physical flow, separate worker-assisted flow, worker scanner/verifier, or replacement handover mechanism.

**Chosen Direction**  
Worker-assisted delivery with unchanged buyer verification.

**Rationale**  
It preserves the security purpose of buyer authentication and avoids turning a courier into a buyer or financial authority.

**Consequences**  
Physical delivery completion and QR verification may be separate events requiring reconciliation.

**Constraints**  
Delivery actor cannot mint, verify, consume, or bypass buyer QR tokens.

**Open Follow-up**  
Define whether delivery evidence may be stored alongside, but not inside, the QR verification record.

### ADR-2.10.10 — Escrow boundary

**Decision**  
Delivery may produce a controlled operational event; only existing escrow services and approved downstream mechanisms may release or mutate funds.

**Context**  
Current release paths are buyer, admin, finance, and scheduled-job boundaries.

**Options Considered**  
Direct worker release, delivery-triggered release, controlled order eligibility, or no integration.

**Chosen Direction**  
Controlled order transition/event only; no direct financial authority.

**Rationale**  
Delivery is evidence about fulfillment, not authorization to move money.

**Consequences**  
Downstream release eligibility must be documented and tested separately.

**Constraints**  
No wallet, ledger, escrow, refund, settlement, or financial override access.

**Open Follow-up**  
A finance-owned ADR must approve any new delivery-to-escrow event contract.

### ADR-2.10.11 — Portal/client architecture

**Decision**  
Use the seller portal for workforce management and a dedicated restricted delivery surface for execution, initially web-based and mobile-ready.

**Context**  
No delivery client exists; seller and admin clients serve different responsibilities.

**Options Considered**  
Seller portal extension only, dedicated web portal only, native mobile first, or hybrid.

**Chosen Direction**  
Hybrid.

**Rationale**  
It keeps governance with sellers while giving field workers a narrow usable surface and preserves future mobile options.

**Consequences**  
Two UI surfaces share backend contracts but must not share broad navigation/authorization assumptions.

**Constraints**  
No admin Electron reuse for seller workers.

**Open Follow-up**  
Confirm offline requirements, device security, and authentication/session policy.

### ADR-2.10.12 — Privacy projection

**Decision**  
Expose an assignment-scoped minimized order projection with required address/name and conditional masked contact, excluding payment and unrelated account data.

**Context**  
Assignment does not justify unrestricted buyer access.

**Options Considered**  
Full order access, seller-equivalent access, or purpose-limited projection.

**Chosen Direction**  
Purpose-limited projection with expiry and access audit.

**Rationale**  
The worker needs delivery data, not buyer account or financial data.

**Consequences**  
The projection contract must be versioned and reviewed for each new field.

**Constraints**  
No payment information; email off by default; contact data minimized.

**Open Follow-up**  
Resolve jurisdictional retention and masked calling requirements.

### ADR-2.10.13 — Audit architecture

**Decision**  
Keep operational delivery history, security audit, order tracking, and financial audit distinct but correlated by assignment/order identifiers.

**Context**  
Existing tracking and financial audit cannot alone attribute a worker's operational actions.

**Options Considered**  
One generic event stream, tracking-only, or distinct correlated records.

**Chosen Direction**  
Distinct records with actor, subject type, business, assignment, operation, state, time, reason, and correlation data.

**Rationale**  
Different consumers have different retention, privacy, integrity, and authority requirements.

**Consequences**  
More explicit event contracts are required; generic event reuse must be resisted.

**Constraints**  
Financial audit remains finance-owned and immutable.

**Open Follow-up**  
Finalize retention, access, and evidence export rules.

### ADR-2.10.14 — External courier compatibility

**Decision**  
Keep external courier/provider subjects and carrier metadata distinct from seller-owned Delivery Actors.

**Context**  
Existing courier fields identify carrier metadata but not a TrustNest worker.

**Options Considered**  
Treat carriers as seller members, treat carriers as admins, or maintain a distinct external boundary.

**Chosen Direction**  
Distinct external-courier subject/integration boundary.

**Rationale**  
Ownership, credentials, contracts, and revocation belong to the provider relationship.

**Consequences**  
Provider identity mapping and webhook security become separate implementation work.

**Constraints**  
No implicit authorization from `courier_partner` text or tracking ID.

**Open Follow-up**  
Determine provider invitation, API/webhook, and liability evidence requirements.

### ADR-2.10.15 — Admin boundary

**Decision**  
Preserve Governed Model A; admin provides oversight and controlled intervention, not seller workforce affiliation.

**Context**  
Admin logistics already has canonical teams, modules, and permissions.

**Options Considered**  
Make admin the delivery owner, add a delivery admin department, or retain governed intervention.

**Chosen Direction**  
Retain the existing admin boundary with explicit delivery intervention permissions where necessary.

**Rationale**  
It preserves established governance and avoids converting seller workers into platform staff.

**Consequences**  
Emergency action needs stronger audit/reason controls and careful UI labeling.

**Constraints**  
No new admin department or specialized role in this job.

**Open Follow-up**  
Map delivery intervention operations to existing canonical admin modules/permissions.

## 24. Target Architecture Diagram

```mermaid
graph TD
    USER[Authenticated internal seller user]
    EXT[External courier subject/provider]
    AFF[Seller business affiliation\nactive business_memberships or provider relationship]
    CAP[Delivery capability/profile\nbusiness-scoped and independently suspendable]
    ASSIGN[Delivery assignment\norder-scoped, one active primary]
    TASK[Delivery task lifecycle\nassigned -> accepted -> in progress -> attempt -> completed/failed/returned]
    ORDER[Existing order and fulfillment state]
    TRACK[Existing order_tracking / locations\nselected worker events and buyer timeline]
    QR[Existing buyer-bound QR handover\nbuyer verifies, one-time, transactional]
    BUYER[Buyer]
    ADMIN[Admin Fulfillment & Logistics\nGoverned Model A oversight/intervention]
    ESCROW[Existing escrow / wallet / ledger boundary\nfinance-owned]

    USER --> AFF
    EXT --> AFF
    AFF --> CAP
    CAP --> ASSIGN
    ASSIGN --> TASK
    TASK --> ORDER
    TASK --> TRACK
    BUYER --> QR
    QR --> ORDER
    TASK -. worker assists physical handover .-> BUYER
    ADMIN -. governed oversight / emergency intervention .-> ASSIGN
    ADMIN -. governed operational intervention .-> TASK
    ORDER -->|approved eligibility/event only| ESCROW
    QR -->|existing buyer-controlled path| ESCROW

    classDef seller fill:#e8f0ff,stroke:#315b9b,color:#10233f
    classDef delivery fill:#e9f7ef,stroke:#2d7a4f,color:#12351f
    classDef buyer fill:#fff4dc,stroke:#a66a00,color:#4d3100
    classDef admin fill:#f2e8ff,stroke:#6b3da3,color:#2e174e
    classDef finance fill:#ffe8e8,stroke:#a33a3a,color:#4f1616
    class USER,AFF seller
    class EXT,CAP,ASSIGN,TASK delivery
    class BUYER,QR buyer
    class ADMIN admin
    class ESCROW finance
```

The dotted arrows are oversight or controlled event relationships, not identity inheritance. The escrow boundary is downstream and financially authoritative; it is not part of the Delivery Actor permission set.

## 25. Architectural Invariants

- `business_memberships` remains the internal source of seller-business affiliation.
- Seller `OWNER`, `MANAGER`, and `STAFF` roles remain distinct; `STAFF` alone is not delivery management authority.
- A delivery capability is business-scoped, independently suspendable, and never a replacement for membership.
- One actor may serve multiple businesses only through separately valid business relationships.
- An active assignment is required for order access and execution; capability alone is insufficient.
- A business cannot access another business's order through a client-supplied ID, stale token, or assignment guess.
- There is at most one active primary worker assignment per task unless a future relay decision explicitly changes this invariant.
- Assignment history is append-only from the worker/client perspective; reassignment does not erase prior attribution.
- Delivery-task state is independent from global order state.
- Delivery workers do not call the admin order-status authority.
- Delivery actors cannot mutate wallet, escrow, ledger, settlement, refund, dispute, or financial override state.
- Buyer QR tokens remain buyer-bound, order-bound, expiring, one-time, and transactionally consumed by the buyer flow.
- Worker participation in physical handover does not establish `HANDOVER_VERIFIED`.
- Existing tracking remains an order projection; task history remains operational delivery history.
- Worker location is not introduced without consent, minimization, retention, access, deletion, and audit decisions.
- External courier subjects are not seller members or admins by implication.
- Admin intervention remains governed by Governed Model A and does not establish seller workforce ownership.
- All delivery authorization is server-enforced; client restrictions are not security controls.

## 26. Remaining Open Decisions

The target boundary is resolved sufficiently for implementation planning, but these decisions require explicit resolution before implementation:

- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** exact delivery capability/profile fields, invitation and identity-verification requirements, and whether an internal worker must have `users.role = seller` in every case.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** whether delivery-only execution access can be enabled for a seller member without exposing existing generic seller portal routes, and which current route guards need separation.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** exact Owner versus Manager authority for capability revocation and worker suspension.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** exact allowed order transitions from task events, especially `OUT_FOR_DELIVERY` and `DELIVERED`, reconciled with current backend behavior.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** completion evidence requirements, including proof-of-delivery policy and whether evidence is mandatory by seller/order type.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** whether multi-leg/relay delivery is needed; default architecture supports one active primary worker only.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** contact relay, privacy jurisdiction, retention, and deletion requirements.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** whether and when worker location is collected; no GPS implementation is authorized by this ADR.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** exact admin module/permission mapping for emergency delivery intervention within Governed Model A.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** external courier provider onboarding, webhook trust, worker identity mapping, and contractual evidence requirements.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** finance-owned contract for any delivery-completed event that may affect existing escrow eligibility.
- **OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION:** offline field-client behavior, device binding, and recovery from disconnected completion attempts.

## 27. Implementation Preconditions

Before implementation begins, the following must be approved and specified:

1. The capability/profile and assignment data contract, including uniqueness, lifecycle, foreign-key ownership, and immutable history rules.
2. The exact permission vocabulary for execution, workforce management, and admin intervention.
3. The delivery task state machine and allowed transitions, including retry, return, cancellation, and stale-command behavior.
4. The allowlisted order transitions and their transaction boundaries with existing tracking helpers and Socket.IO notifications.
5. The minimized order projection and privacy/retention policy.
6. The completion/failure evidence model and dispute escalation contract.
7. The handover contract confirming the worker cannot verify or consume buyer QR tokens.
8. The finance review confirming delivery cannot directly mutate escrow and documenting any downstream event consumer.
9. The seller portal management and dedicated delivery-client session/navigation boundary.
10. Admin Governed Model A permission mapping and emergency intervention audit policy.
11. Internal worker lifecycle, external courier lifecycle, and revocation behavior.
12. Unit, integration, authorization, concurrency, privacy, audit, and end-to-end test cases for the threat model.
13. A migration and rollout plan that does not alter existing seller ownership, admin assignment, buyer QR, or escrow data semantics.

## 28. Recommendation for Next Job

**Job 2.11 should produce the implementation contract and pre-migration specification.** It should translate this ADR into:

- an approved conceptual data model and invariants;
- permission and state-transition tables;
- API command/query contracts;
- order/tracking/handover/escrow integration contracts;
- privacy projection and retention specification;
- audit event taxonomy;
- admin intervention mapping;
- client/session boundary specification;
- threat-focused test plan;
- migration and rollout prerequisites.

Job 2.11 should remain design/specification work until the open decisions in Section 26 are closed. Only after that gate should a later job implement schema, services, routes, clients, and tests.

## Completion Gate

This ADR resolves the required architectural questions:

1. A Delivery Actor is an authenticated delivery-capable subject with business affiliation and active order assignment.
2. Internal workers use a seller user plus business membership and delivery capability; external couriers use a distinct external subject boundary.
3. The seller business authorizes the worker through active affiliation and capability.
4. One actor may serve multiple businesses through separate affiliations/capabilities.
5. Delivery capability plus a valid active assignment grants delivery authority for the order.
6. Owner/Manager create routine assignments; the worker accepts; authorized business management or governed admin intervention may cancel/reassign/revoke.
7. The task lifecycle is separate from order state and includes assignment, acceptance, execution, attempt, completion, failure, return, cancellation, and revocation.
8. The worker influences only allowlisted operational order transitions through a dedicated delivery service.
9. The worker receives an order-scoped minimized projection, not unrestricted buyer data.
10. Worker activity produces task history and selected order tracking events; GPS is deferred.
11. The worker assists physical handover but cannot verify buyer QR or establish `HANDOVER_VERIFIED`.
12. Delivery can provide a controlled downstream operational event, but escrow remains finance-owned and the worker has no financial authority.
13. Workforce management remains in the seller portal; execution uses a restricted dedicated delivery surface.
14. Delivery actions are separately audited and correlated to order tracking without collapsing security or financial audit.
15. Seller-owned workers and external couriers are distinct subject models.
16. Admin retains Governed Model A oversight and controlled intervention, not seller workforce ownership.
17. Failure, revocation, stale assignment, duplicate completion, and reassignment have explicit task-first handling and do not automatically mutate escrow.
18. Cross-business, unassigned-order, replay, PII, race, impersonation, and client-bypass threats have server-side mitigations.
19. The remaining unresolved items are explicitly marked `OPEN DECISION — REQUIRES RESOLUTION BEFORE IMPLEMENTATION`.
