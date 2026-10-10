# Job 2.10 — Delivery Actor Architecture and Decision Record
## Refinement / Final Reconciliation Pass

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** PASS — Ready for Job 2.10 Completion Verification  
**Source baseline:** Current repository implementation, Job 2.9, Job 2.9.1, and the corrected Job 2.10 report  
**Scope:** Documentation-only refinement; no implementation is authorized by this document

## 1. Executive Summary

This refinement preserves the corrected Job 2.10 architecture and closes its remaining terminology and lifecycle ambiguities.

The final target is a hybrid model with two explicitly different authorization paths:

```text
Internal Delivery Actor
TrustNest seller user
  -> active seller business membership
  -> internal Delivery Capability
  -> active Delivery Assignment
  -> Delivery Task

External Courier
external provider subject
  -> Provider Relationship / Provider Authorization
  -> active Delivery Assignment
  -> Delivery Task
```

A Delivery Capability is internal seller-worker authorization. Provider Authorization is external-courier authorization. They are not the same mechanism.

A delivery obligation creates one Delivery Task by default. The task owns operational execution history. Assignments allocate and authorize actors for that task. A reassignment closes the prior assignment and creates a successor assignment for the same task; it does not create a new task. Only one active primary assignment exists per task by default.

A failed delivery attempt does not destroy the task. `FAILED` is an attempt outcome. The same task may return to `IN_PROGRESS` for a retry, or proceed to `RETURNED` or `CANCELLED` when the delivery obligation terminates. A retry may use the same or a newly assigned actor, but all assignment and attempt history remains attributable.

The Delivery Actor submits a completion command. The Delivery Service validates it. The Order State Service synchronously performs an eligible `DELIVERED` transition in the same transaction. The actor never directly mutates global order status, `HANDOVER_VERIFIED`, or escrow.

Seller Owner/Manager authority remains the seller-management boundary. The architecture establishes seller-side capability management as the boundary but does not decide whether the existing seller authorization policy grants every capability-management operation to Manager. That exact mapping is an **OPEN IMPLEMENTATION DETAIL**; no new seller role or permission model is introduced.

## 2. Verified Baseline

The repository and Job 2.9.1 establish:

- `users.role` contains `buyer`, `seller`, and `admin`; no delivery role exists.
- Seller affiliation uses `business_memberships` with `OWNER`, `MANAGER`, and `STAFF` roles and active, suspended, or revoked states.
- Seller resource ownership remains represented by the preserved business owner and existing seller-owned order data.
- Seller access is business-context access, not assigned-order access. Seller confirmation is narrower than admin fulfillment/logistics mutation.
- Admin logistics uses Governed Model A and `admin_assignments`; it is not a delivery assignment model.
- `orders` contains external carrier metadata such as `courier_partner`, `courier_tracking_id`, and `courier_label_url`.
- `order_tracking` and `order_tracking_locations` are order-oriented and do not identify a physical worker or assignment.
- Socket.IO updates are notifications, not authorization evidence.
- Buyer QR handover is signed, buyer-bound, order-bound, expiring, one-time, and transactionally consumed.
- Escrow release and financial mutations are separate buyer, admin, finance, and scheduled-job boundaries.
- No delivery identity, capability, profile, assignment, task lifecycle, delivery client, or delivery actor audit attribution currently exists.

Historical documentation is secondary and does not override these verified boundaries.

## 3. Architecture Goals

- Establish a precise subject/business/authorization/assignment/task chain.
- Preserve seller business isolation and seller ownership.
- Enforce delivery authorization server-side and least-privilege.
- Support one internal seller user serving multiple businesses through separate affiliations.
- Keep assignment allocation, task execution, order state, tracking, handover, admin, and escrow responsibilities distinct.
- Preserve assignment and attempt history through failure and reassignment.
- Minimize buyer data exposed to the assigned actor.
- Distinguish seller-owned workers from external providers.

## 4. Non-Goals

This refinement does not modify source code, schema, migrations, routes, middleware, services, authentication, seller roles, membership semantics, QR handover, escrow, order behavior, admin architecture, UI, mobile functionality, GPS, offline workflows, external integrations, or multi-leg delivery.

## 5. Identity Model

### 5.1 Internal Delivery Actor

An Internal Delivery Actor **MUST** be an authenticated TrustNest seller user with `users.role = seller` and an active `business_memberships` relationship to the relevant seller business.

Delivery authority is added by an internal, business-scoped Delivery Capability. It does not replace or redefine the seller identity and does not automatically grant seller-management authority.

`STAFF` is the normal least-privilege membership starting point, but `STAFF` alone is not delivery authorization. An `OWNER` or `MANAGER` may also be delivery-capable if explicitly enabled, but management role and delivery execution are separate authorities.

### 5.2 External Courier

An External Courier is an external provider-owned subject authorized through a Provider Relationship / Provider Authorization. It is not required to be a seller user, is not inserted into `business_memberships` by implication, and is never an admin user merely because it transports an order.

### 5.3 Preserved identity decision

The corrected decision that internal actors remain seller users is closed. This refinement does not reopen it.

## 6. Delivery Capability and Profile Model

### Delivery Capability

Delivery Capability is the internal seller-worker authorization state that answers:

```text
Is this seller user currently authorized to perform delivery operations for this business?
```

It is distinct from `users.role`, membership role, profile existence, and order assignment. It may be suspended or revoked independently of ordinary seller membership. User, business, owner, or membership suspension invalidates it; restoring membership does not automatically restore a separately suspended capability.

### Provider Relationship / Provider Authorization

Provider Relationship / Provider Authorization is the external authorization path that answers:

```text
Is this external provider subject currently authorized to perform delivery operations for this business?
```

It is not an internal Delivery Capability and does not use the internal seller membership path.

### Delivery Profile

A Delivery Profile contains only required operational metadata. It may describe an actor for dispatch or audit purposes, but it is never an authorization source.

```text
delivery_profile.exists != delivery_authorized
```

### Selected model

The selected model is **internal Delivery Capability plus optional separate Delivery Profile**, alongside a distinct external Provider Relationship / Provider Authorization model. No new object, role, or permission is prescribed by this refinement.

## 7. Business Affiliation

Internal affiliation:

```text
TrustNest seller user
    -> active business_memberships row
    -> active internal Delivery Capability
    -> active Delivery Assignment
```

External affiliation:

```text
External courier/provider subject
    -> active Provider Relationship / Provider Authorization
    -> active Delivery Assignment
```

A common higher-level phrase, **actor authorization**, may refer to either valid path, but it does not erase the distinction between internal Delivery Capability and external Provider Authorization.

One internal seller user may serve multiple businesses through separate active memberships and capabilities. Each business is evaluated independently. A client-supplied business ID cannot select an unrelated business.

An external provider relationship is not a `business_memberships` row unless a separate business decision deliberately converts the person into an internal seller user.

## 8. Authorization Model

The internal authorization predicate is:

```text
Authenticated TrustNest seller user
AND active seller business membership
AND active internal Delivery Capability
AND active Delivery Assignment for the order/task
AND allowed operation for current assignment/task states
AND transactionally valid transition
```

The external authorization predicate is:

```text
Authenticated external provider subject
AND active Provider Relationship / Provider Authorization
AND active Delivery Assignment for the order/task
AND allowed operation for current assignment/task states
AND transactionally valid transition
```

Authentication resolves identity. Business authorization resolves membership or provider relationship. Capability or Provider Authorization resolves delivery eligibility. Assignment resolves order scope. Delivery Service validates commands and task transitions. Order State Service owns global order transitions.

Assignment grants order scope; it does not grant business-wide access. Profile data never substitutes for authorization. All checks are server-enforced. Assignment acceptance, decline, revocation, reassignment, task commands, completion, and coupled order/tracking mutations re-read authoritative state transactionally and reject stale or duplicate commands.

## 9. Delivery Assignment Model

A Delivery Assignment is the common allocation/authorization relationship between an already-authorized actor and an order's Delivery Task.

It answers:

```text
Which authorized actor is allocated to perform this delivery obligation now?
```

The seller business owns internal allocation. Owner and Manager create routine assignments. Staff cannot create or reassign by virtue of `STAFF`; any later Staff delegation must be an explicit seller authorization mapping. The assigned actor accepts or declines their own allocation and cannot self-assign.

Admin may intervene only within the existing Governed Model A boundary in Section 21.

One active primary assignment exists per task by default. Multiple assignments may exist historically for one task. Reassignment closes the prior assignment and creates a successor assignment for the same task. It never creates a new task merely because the actor changes.

## 10. Assignment Lifecycle

Assignment state represents allocation and assignment authority, not delivery execution:

```text
PROPOSED -> ASSIGNED -> ACCEPTED
    |          |          |
    v          v          v
DECLINED   REVOKED    REASSIGNED
    |
    v
CANCELLED

ACCEPTED -> CLOSED
```

- `PROPOSED`: an assignment offer is prepared.
- `ASSIGNED`: an actor is allocated and may accept or decline.
- `ACCEPTED`: the actor accepted allocation; execution remains a task concern.
- `DECLINED`: the actor refused the allocation; a successor may be created.
- `REVOKED`: an authorized party removed that actor's assignment authority.
- `REASSIGNED`: the assignment closed in favor of a successor assignment.
- `CANCELLED`: allocation was cancelled by seller or governed admin authority.
- `CLOSED`: assignment history is closed after the task reaches an appropriate terminal outcome.

`REASSIGNED` is historical, not concurrent. Assignment acceptance does not mean delivery started. Assignment revocation is not task cancellation and is not delivery failure.

## 11. Delivery Task Creation and Cardinality

A Delivery Task exists when the seller or an authorized upstream fulfillment process creates a delivery obligation for an order. The task is the single operational record for that obligation.

Default relationship:

```text
Order / Delivery Obligation
        |
        v
One Delivery Task by default
        |
        +-- current active Assignment
        +-- historical Assignment 1
        +-- historical Assignment 2
        +-- successor Assignment 3
```

The architecture does not prescribe table names or migrations, but it does prescribe these semantics:

1. There is one Delivery Task per delivery obligation/order by default.
2. A task may exist before an actor is selected or accepts an assignment.
3. An assignment is created against the existing task; task creation does not require an actor to have accepted.
4. An assignment may be proposed before it becomes active, but no assignment grants access until its state and actor authorization are valid.
5. Multiple assignments may exist historically for one task.
6. Reassignment creates only a successor assignment for the same task.
7. Assignment decline leaves the task `NOT_STARTED` and available for reassignment.
8. Assignment revocation removes that actor's authority; the task remains traceable and awaiting reassignment or disposition.
9. A replacement actor must independently satisfy the appropriate internal or external authorization chain.
10. Task history and assignment history preserve all prior actors, attempts, reasons, and timestamps.

An implementation must not create a new Delivery Task for every reassignment. Multi-leg delivery and concurrent active workers remain deferred.

## 12. Delivery Task Model and Lifecycle

A Delivery Task represents operational execution, not allocation:

```text
Assignment State = allocation/authorization relationship
Delivery Task State = operational execution state
```

Selected task states:

```text
NOT_STARTED -> IN_PROGRESS -> DELIVERY_ATTEMPTED -> COMPLETED
                              |                 |
                              v                 v
                            FAILED            RETURNED
                              |
                 +------------+------------+
                 v            v            v
             IN_PROGRESS   RETURNED      CANCELLED

NOT_STARTED or IN_PROGRESS -> CANCELLED
```

- `NOT_STARTED`: execution has not begun, including an unaccepted or replacement-assignment period.
- `IN_PROGRESS`: pickup, transit, or execution has begun.
- `DELIVERY_ATTEMPTED`: an attempt reached the delivery stage and has a recorded outcome.
- `COMPLETED`: the operational delivery obligation was successfully completed and accepted by Delivery Service.
- `FAILED`: the latest attempt failed; the overall obligation is not yet necessarily terminated.
- `RETURNED`: the package was returned and the delivery obligation has reached a return outcome.
- `CANCELLED`: the delivery obligation was terminated without successful completion.

### Failed-attempt retry semantics

`FAILED` is an attempt outcome, not automatic task destruction and not automatic return/cancellation.

The default allowed retry transition is:

```text
DELIVERY_ATTEMPTED -> FAILED -> IN_PROGRESS
```

A retry keeps the same Delivery Task and appends a new attempt record. A new assignment is required when the prior actor cannot or should not retry, including after reassignment. The same actor may retry only if the assignment remains valid and an authorized policy permits it. A new actor may retry only through a successor assignment and the full authorization checks.

The task may instead transition from `FAILED` to `RETURNED` when the package is returned, or to `CANCELLED` when the obligation is terminated. Those are termination outcomes and are not synonymous with an attempt failure.

Every failed attempt preserves actor, assignment, task, reason, timestamp, and evidence attribution. No concurrent workers or multi-leg delivery are introduced.

## 13. Order-State Authority and Completion

The accepted completion chain is:

```text
Delivery Actor
    | completion command
    v
Delivery Service
    | validates assignment/task/evidence/idempotency
    v
Order State Service
    | eligible controlled transition
    v
DELIVERED
    |
    v
Existing Escrow/Finance Boundary
```

The actor submits completion only for the actor's own active assignment. Delivery Service validates identity, internal or external authorization path, assignment, task state, order scope, evidence/reason, and idempotency/version data.

Order State Service locks and re-reads the order and evaluates eligibility for `DELIVERED`. If eligible, it synchronously changes the order to `DELIVERED`, writes approved tracking effects, and commits task completion in the same transaction. The actor does not directly mutate `orders.status` and does not call the generic admin order-status mutation.

If the order is not eligible, no global transition occurs. The completion request becomes a controlled rejection or reconciliation exception; the actor receives no broader status authority. Seller/admin disposition resolves the exception.

Duplicate completion is prevented by transactional task/order locking, terminal-state checks, version/idempotency checks, and one committed transition. A duplicate returns the prior result or a safe conflict and cannot create a second tracking or financial effect.

`HANDOVER_VERIFIED` is not required for worker task completion and cannot be established by it. Buyer QR verification remains buyer-controlled. Escrow remains finance-owned and can only be influenced indirectly through approved downstream order eligibility.

## 14. Tracking Integration

Delivery Task history records assignment and execution activity. Existing `order_tracking` receives only approved buyer-meaningful milestones, such as delivery attempt or eligible `DELIVERED`. Existing location infrastructure is not proof of worker identity. Socket.IO publishes committed updates only and is not authorization or durable task history.

GPS is deferred and cannot be introduced by this document.

## 15. Handover Integration

The Delivery Actor may participate in physical handover, but cannot mint, verify, consume, or bypass the existing buyer/order-bound QR token.

The QR token remains signed, expiring, one-time, buyer-bound, order-bound, and transactionally consumed. Worker task completion does not establish `HANDOVER_VERIFIED`, and QR verification does not establish worker assignment.

## 16. Escrow Boundary

```text
Delivery authority != Order State authority != Escrow authority
```

The actor cannot mutate wallets, ledger, escrow, settlement, refunds, disputes, holds, or releases. A committed `DELIVERED` order may satisfy an existing escrow eligibility condition, but existing finance/escrow services remain the only authority for financial effects.

## 17. Internal vs External Courier Model

### Internal seller-owned workforce

```text
TrustNest seller user
    -> Seller Business Membership
    -> internal Delivery Capability
    -> Delivery Assignment
    -> Delivery Task
```

### External courier/provider workforce

```text
External Courier Subject/Provider
    -> Provider Relationship / Provider Authorization
    -> Delivery Assignment
    -> Delivery Task
```

The paths converge only at the common assignment/task abstraction. External carrier metadata such as `courier_partner` is not an internal worker identity. Subject type and authorization source remain distinct in audit records.

## 18. Delivery Client Architecture

Seller management remains in the seller portal: capability/profile management, assignment, reassignment, revocation, and history within business scope. Execution occurs in a restricted delivery surface with assigned-task navigation and order-scoped APIs. External providers use a separate provider/integration boundary, not the admin client.

The client may reuse authentication infrastructure, but UI navigation and claims are not authorization. Every request repeats server-side checks.

## 19. Privacy and Data Projection

The assigned actor receives only the order-scoped data needed for the active task: minimum buyer name, required delivery address, conditional masked/relay contact, limited item summary, minimum seller identity, and filtered delivery notes. Email and payment data are excluded by default and payment data is never exposed. Access expires or is rejected after assignment/task closure or revocation where possible.

## 20. Audit Architecture

Operational delivery history, security audit, order tracking, and financial audit remain separate and correlated by order, assignment, and task identifiers.

Delivery records attribute subject type, actor/provider identity, business, order, assignment, task, operation, prior/resulting state, timestamp, reason/outcome, evidence/correlation data, and justified session/device metadata. Revocation and reassignment append history; they do not rewrite it.

## 21. Admin Intervention Boundary

Normal delivery execution is performed by the authorized Delivery Actor. Seller delivery management is performed within the seller-side Owner/Manager boundary. Administrative intervention remains the existing Governed Model A `FULFILLMENT_AND_LOGISTICS` team using existing `orders` and/or `logistics` module scope and explicit policy checks.

Admin intervention may cover oversight, investigation, emergency reassignment, force-cancellation, delivery-failure handling, and governed correction. It does not make admin the seller worker owner and does not turn `admin_assignments` into a delivery assignment.

### Capability-management authority clarification

The architecture establishes seller-side capability management as the authority boundary. It does **not** decide that Manager definitely has every capability-management operation, and it does **not** require that Manager be excluded. The existing seller authorization model may determine whether Manager receives enable/suspend/revoke authority within the business. That exact Owner/Manager mapping is an **OPEN IMPLEMENTATION DETAIL**. No new seller role or delivery-management role is introduced.

### Authority matrix

| Operation | Seller Owner | Seller Manager | Seller Staff | Internal Delivery Actor | External Courier | Admin Fulfillment & Logistics |
|---|---:|---:|---:|---:|---:|---:|
| View workers/subjects | Yes, own business | Yes, own business policy | No by default | Self/assignment only | Provider context only | Governed scope |
| Create assignment | Yes | Yes, subject to seller policy | No by default | No | No | Conditional emergency intervention |
| Accept/decline assignment | Only if also assigned | Only if also assigned | Only if also assigned | Own assignment | Own assignment | No, except correction |
| Manage Delivery Capability | Yes | Existing seller authorization mapping | No by default | No | Provider controls Provider Authorization; seller may revoke relationship | Conditional platform intervention |
| Revoke assignment | Yes | Yes, subject to seller policy | No by default | No | No | Conditional governed intervention |
| Cancel assignment | Yes | Yes, subject to seller policy | No by default | Self-decline/failure request only | Self-decline/failure request only | Conditional force-cancel |
| Reassign | Yes | Yes, subject to seller policy | No by default | No | No | Conditional emergency reassignment |
| Start task | No unless assigned actor | No unless assigned actor | No unless assigned actor | Own accepted assignment | Own accepted assignment | No as worker; correction only |
| Complete task | No unless assigned actor | No unless assigned actor | No unless assigned actor | Own active assignment | Own active assignment | Conditional operational correction |
| Inspect history | Own business | Own business policy | No by default | Own assignments | Own provider assignments | Governed investigation scope |

Exact permission identifiers are implementation detail. Admin action always requires active Governed Model A assignment, team/module scope, permission, reason, and audit attribution.

## 22. Failure and Exception Architecture

- Declined assignment: assignment becomes `DECLINED`; task remains `NOT_STARTED` and may receive a successor.
- Revoked assignment: actor authority ends immediately; task remains traceable and may be reassigned. Revocation does not mean failure.
- Capability/provider authorization suspension: commands fail closed; task awaits reassignment or disposition.
- Failed attempt: task remains intact and may retry through `IN_PROGRESS`, return, or cancellation.
- Customer unavailable/incorrect address: record attempt and failure reason; no `DELIVERED` transition.
- Damaged/lost package: preserve evidence and route to seller/admin dispute handling; no financial mutation by delivery.
- Returned package: task reaches `RETURNED`; seller/admin determines the next order operation.
- Duplicate or stale completion: transaction/version/idempotency checks produce one result.
- Concurrent worker attempt: default active-primary rule rejects it.

## 23. Security Model

| Threat | Mitigation |
|---|---|
| Cross-business access | Live membership/provider relationship plus assignment matching. |
| Unassigned-order access | Assignment required for every order-scoped operation. |
| Access after revocation | Live capability/provider, assignment, task, business, and user checks fail closed. |
| False status/completion | Dedicated commands, task/evidence validation, Order State Service, transaction, and audit. |
| QR replay/bypass | Existing buyer-bound signed, expiring, one-time transactional flow; actor cannot consume it. |
| PII exposure | Assignment-scoped minimized projection and masked contact. |
| Assignment races | Transaction locking/versioning, active-primary rule, stale rejection, idempotency. |
| Provider spoofing | Provider-scoped authentication/signatures and explicit subject/order mapping. |
| Client bypass | Backend authorization is authoritative. |

## 24. Architecture Decision Records

### ADR-2.10-R1 — Authorization terminology

**Original Decision:** Hybrid internal/external actor model, but one section used “Delivery Capability or provider authorization.”  
**Correction:** Delivery Capability means internal seller authorization only; Provider Relationship / Provider Authorization means external authorization only.  
**Reason:** The two subject categories have different ownership and lifecycle boundaries.  
**Architectural Consequence:** Common assignment/task abstractions must preserve subject type and authorization source.

### ADR-2.10-R2 — Task cardinality and assignment continuity

**Original Decision:** One active primary assignment per task and reassignment history were selected, but task creation/cardinality was implicit.  
**Correction:** One Delivery Task exists per delivery obligation by default; assignments, including successor assignments, attach to that same task.  
**Reason:** Reassignment changes the authorized actor, not the delivery obligation.  
**Architectural Consequence:** Assignment history grows without creating a new task for every reassignment.

### ADR-2.10-R3 — Failed-attempt retry

**Original Decision:** `FAILED` could require retry, return, or disposition without an explicit next transition.  
**Correction:** `FAILED` is an attempt outcome. The same task may return to `IN_PROGRESS` for retry, or terminate as `RETURNED`/`CANCELLED`. A new actor requires a successor assignment.  
**Reason:** Attempt failure and obligation termination are different facts.  
**Architectural Consequence:** Task and assignment history remain continuous and auditable.

### ADR-2.10-R4 — Capability-management authority

**Original Decision:** Seller Owner/Manager management was stated while Manager's exact capability-revocation authority remained conditional.  
**Correction:** Seller-side capability management is the closed architecture boundary; exact Owner/Manager mapping follows existing seller authorization policy and is an implementation detail.  
**Reason:** This avoids inventing a role or asserting a permission not established by the repository.  
**Architectural Consequence:** No new seller role is needed; implementation must map existing seller authorization explicitly.

### ADR-2.10-R5 — Revocation and reassignment continuity

**Original Decision:** Revocation and reassignment closed prior assignments but their distinction from failure/cancellation needed emphasis.  
**Correction:** Revocation removes actor authority, does not mean task failure, preserves task/history, and permits a separately authorized successor assignment.  
**Reason:** Authority withdrawal and delivery outcome are independent facts.  
**Architectural Consequence:** The revoked actor cannot continue commands, while the obligation remains traceable.

### Preserved decisions

The following remain closed and unchanged: internal seller-user identity; membership affiliation; internal capability/profile separation; external provider distinction; capability/assignment authorization; separate assignment/task state; one active primary assignment; seller Owner/Manager routine assignment boundary; Delivery Service validation; Order State Service synchronous `DELIVERED`; buyer-controlled QR; escrow separation; tracking/task-history separation; hybrid client architecture; Governed Model A admin boundary; and no implementation in this job.

## 25. Architecture Decisions — CLOSED

The following are closed target decisions:

1. Internal Delivery Actors are authenticated seller users with `users.role = seller`.
2. Internal affiliation uses active `business_memberships` and internal Delivery Capability.
3. External affiliation uses Provider Relationship / Provider Authorization, never internal Delivery Capability by implication.
4. Delivery Profile is operational metadata only.
5. Capability/Provider Authorization plus active assignment and allowed operation is required.
6. Assignment is allocation/authorization; task is operational execution.
7. One Delivery Task exists per delivery obligation by default; assignment history attaches to it.
8. One active primary assignment exists per task by default.
9. Reassignment creates a successor assignment, not a new task.
10. `FAILED` permits retry on the same task or termination as return/cancellation.
11. Seller management and admin intervention remain bounded as described above.
12. Delivery completion flows through Delivery Service to the synchronous Order State Service `DELIVERED` transition.
13. Tracking, QR handover, escrow, client, privacy, audit, and internal/external distinctions remain separate as defined.

## 26. Terminology Reconciliation

| Term | Meaning |
|---|---|
| Delivery Actor | Subject authorized to perform delivery operations for a business and active assignment. |
| Internal Delivery Actor | Authenticated TrustNest seller user with active seller membership, internal Delivery Capability, and active assignment. |
| External Courier | External provider-owned subject authorized through Provider Relationship / Provider Authorization and active assignment. |
| Delivery Capability | Internal business-scoped authorization for a seller Delivery Actor. |
| Provider Authorization | External provider/subject authorization for an External Courier. |
| Delivery Profile | Operational metadata; never authorization. |
| Delivery Assignment | Allocation/authorization relationship between an authorized actor and an order/task. |
| Delivery Task | Operational execution state for the delivery obligation. |
| Order State | Global commerce lifecycle state. |
| Tracking Event | Durable delivery/order operational event or approved buyer-facing milestone. |
| Handover Verification | Existing buyer/order-bound QR verification. |
| Admin Intervention | Exceptional Governed Model A Fulfillment & Logistics action. |

## 27. Implementation Preconditions — OPEN

These remain implementation details and do not reopen architecture:

- exact entity/table, migration, foreign-key, and constraint names;
- route, service, middleware, controller, and DTO names;
- exact permission identifiers and Owner/Manager policy mapping;
- exact capability/profile fields and completion evidence fields;
- exact order eligibility checks encoded by Order State Service;
- idempotency/version implementation;
- UI/component structure and session claim shape;
- audit retention/export format;
- test fixtures and rollout sequencing.

## 28. Deferred/Future Capabilities

These are intentionally deferred and do not block core architecture:

- multi-leg or relay delivery;
- advanced or continuous GPS;
- offline operation;
- native mobile client;
- additional carrier integrations;
- advanced provider metadata;
- advanced proof-of-delivery modalities.

Any future capability that changes identity, affiliation, task cardinality, concurrent assignment, or financial authority requires a new ADR.

## 29. Remaining Open Decisions

No core architecture decision addressed by this refinement remains open. Remaining items are implementation details or deferred capabilities as classified in Sections 27 and 28.

The exact Owner/Manager capability-management mapping is an **OPEN IMPLEMENTATION DETAIL**, not an alternate architecture decision. It must use the existing seller authorization model and must not create a new seller role.

## 30. Required Reconciliation Table

| Previous Issue | Resolution | Final Status |
|---|---|---|
| Internal identity ambiguity | Internal actor permanently defined as seller user plus membership. | CLOSED |
| Capability/profile ambiguity | Capability is authorization; Profile is metadata. | CLOSED |
| Assignment/task overlap | Separate allocation and execution state machines. | CLOSED |
| `DELIVERED` authority ambiguity | Delivery Service validates; Order State Service performs the eligible transition. | CLOSED |
| Internal/external actor overlap | Seller membership/capability versus provider relationship/authorization. | CLOSED |
| Admin intervention ambiguity | Governed Model A Fulfillment & Logistics boundary. | CLOSED |
| Decision/open-item classification | Closed architecture versus implementation versus deferred. | CLOSED |
| External authorization terminology | Internal Capability versus external Provider Authorization. | CLOSED |
| Task relationship/cardinality ambiguity | One task per delivery obligation by default; assignment continuity retained. | CLOSED |
| Failed-attempt retry semantics | `FAILED` retries on the same task or terminates as return/cancellation. | CLOSED |
| Capability management authority wording | Seller boundary closed; Owner/Manager mapping follows existing policy as implementation detail. | CLOSED |
| Revocation/reassignment continuity | Revocation removes authority without destroying task/history; successor assignment may be created. | CLOSED |

## 31. Target Architecture Diagram

```mermaid
graph TD
    BUSINESS[Seller Business]

    subgraph INTERNAL[Internal Seller-Owned Workforce]
        USER[TrustNest seller user\nusers.role = seller]
        MEMBERSHIP[Seller Business Membership\nbusiness_memberships]
        CAPABILITY[Internal Delivery Capability\nauthorization only]
        PROFILE[Delivery Profile\nmetadata only]
        USER --> MEMBERSHIP --> CAPABILITY
        USER -. optional operational data .-> PROFILE
    end

    subgraph EXTERNAL[External Courier Workforce]
        PROVIDER[External Courier Subject/Provider]
        RELATION[Provider Relationship / Provider Authorization]
        PROVIDER --> RELATION
    end

    BUSINESS --> MEMBERSHIP
    BUSINESS --> RELATION
    CAPABILITY --> ASSIGN
    RELATION --> ASSIGN
    ASSIGN[Delivery Assignment\nallocation/authorization]
    ASSIGN --> TASK[Delivery Task\noperational execution]
    TASK --> ORDER[Order State Service\ncontrolled DELIVERED transition]
    TASK --> TRACK[Order Tracking / Task History]
    BUYER[Buyer] --> QR[Existing buyer-bound QR verification]
    QR --> ORDER
    ADMIN[Admin Fulfillment & Logistics\nGoverned Model A] -. exceptional governed intervention .-> ASSIGN
    ADMIN -. exceptional governed intervention .-> TASK
    ORDER --> ESCROW[Existing Escrow Boundary\nfinance-owned]

    classDef internal fill:#e8f0ff,stroke:#315b9b,color:#10233f
    classDef external fill:#e9f7ef,stroke:#2d7a4f,color:#12351f
    classDef delivery fill:#fff4dc,stroke:#a66a00,color:#4d3100
    classDef admin fill:#f2e8ff,stroke:#6b3da3,color:#2e174e
    classDef finance fill:#ffe8e8,stroke:#a33a3a,color:#4f1616
    class USER,MEMBERSHIP,CAPABILITY,PROFILE internal
    class PROVIDER,RELATION external
    class ASSIGN,TASK,ORDER,TRACK,BUYER,QR delivery
    class ADMIN admin
    class ESCROW finance
```

Internal and external paths converge only at the common assignment/task abstraction. External couriers do not pass through seller membership or internal Delivery Capability. Admin is exceptional oversight/intervention, not a normal Delivery Actor.

## 32. Architectural Invariants

- Internal Delivery Actor authorization equals seller identity + active membership + internal Delivery Capability + active assignment.
- External Courier authorization equals external subject/provider relationship + Provider Authorization + active assignment.
- Delivery Profile is not authorization.
- Assignment is not task execution.
- Assignment revocation is not delivery failure.
- Delivery attempt failure does not automatically destroy the task.
- One delivery obligation has one Delivery Task by default.
- Reassignment preserves the same task and creates assignment history, not a new task.
- One active primary assignment exists per task by default.
- A replacement actor independently satisfies its internal or external authorization path.
- Delivery Actor authority is not Order State authority.
- Order State authority is not Escrow authority.
- Delivery Actor does not directly mutate `orders.status`, `HANDOVER_VERIFIED`, or financial state.
- Buyer QR remains buyer-controlled, signed, expiring, one-time, and transactional.
- Tracking events and task history remain distinct.
- Admin intervention remains Governed Model A Fulfillment & Logistics action.
- All delivery authorization is server-enforced and transactionally checked.
- Any change to these invariants requires a new ADR.

## 33. Refinement Status

**PASS — Ready for Job 2.10 Completion Verification**

The next stage is:

```text
Job 2.10 Completion Verification
        ↓
Final Architecture Closure
        ↓
Next Job / Implementation Specification
```

This refinement does not proceed to implementation planning automatically and does not authorize delivery functionality implementation.
