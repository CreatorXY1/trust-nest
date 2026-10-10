# Job 2.10 — Delivery Actor Architecture and Decision Record
## Correction / Reconciliation Pass

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Status:** Corrected architecture decision record; implementation intentionally deferred  
**Source baseline:** Current repository implementation, Job 2.9, Job 2.9.1, and the original Job 2.10 report

## 1. Executive Summary

This correction pass preserves the original Job 2.10 direction and closes seven ambiguities.

The selected architecture is:

- An **Internal Delivery Actor MUST be an authenticated TrustNest seller user** (`users.role = seller`) with an active `business_memberships` relationship to the seller business.
- Delivery authority is added through a separate business-scoped **Delivery Capability**. It is not implied by the seller role, membership role, or profile existence.
- A separate **Delivery Profile** stores only required operational metadata. It is not an authorization source.
- An external courier is a distinct provider-owned subject with an authorized provider relationship. It is not forced into seller membership and is not an admin user.
- A **Delivery Assignment** allocates and authorizes one actor for an order/task. Its state describes allocation authority, not physical delivery execution.
- A separate **Delivery Task** records operational execution. Its state describes what is happening to the delivery.
- The actor records completion through a dedicated delivery command. A server-side Order State Service validates the request and synchronously performs an eligible `DELIVERED` transition in the same transaction. The actor never receives generic order-status authority.
- Buyer-bound QR handover remains buyer-authenticated and unchanged. Delivery completion does not establish `HANDOVER_VERIFIED`.
- Delivery has no direct wallet, ledger, escrow, refund, dispute, or settlement authority.
- Seller workforce management remains in the seller portal. Delivery execution uses a restricted delivery surface. Admin intervention remains within the existing Governed Model A Fulfillment & Logistics boundary.

The architecture is sufficiently decided for a later implementation specification. Exact schema names, route names, permission identifiers, DTOs, evidence fields, and tests are implementation preconditions, not competing architecture choices.

## 2. Verified Baseline

Job 2.9.1 and the current repository establish:

- `users.role` currently contains `buyer`, `seller`, and `admin`; there is no delivery role.
- Seller business affiliation uses `business_memberships` with `OWNER`, `MANAGER`, and `STAFF` roles and active, suspended, or revoked lifecycle states.
- Seller resource ownership remains represented by the preserved business owner and existing seller-owned order data.
- Seller access is business-context access, not order-assignment access. Seller confirmation is narrower than admin fulfillment/logistics mutation.
- Admin logistics uses Governed Model A and `admin_assignments`; this is not a delivery assignment model.
- `orders` contains fulfillment and external carrier metadata, including `courier_partner`, `courier_tracking_id`, and `courier_label_url`.
- `order_tracking` and `order_tracking_locations` are order-oriented and do not identify a physical delivery worker or assignment.
- Socket.IO order updates are notifications, not authorization evidence.
- Existing buyer QR handover is signed, buyer-bound, order-bound, expiring, one-time, and transactionally consumed.
- Escrow release and financial mutations are separate buyer, admin, finance, and scheduled-job boundaries.
- No dedicated delivery identity, capability, profile, assignment, task lifecycle, delivery authorization boundary, delivery client, or delivery actor audit attribution exists.

These boundaries remain unchanged by this document.

## 3. Architecture Goals

- Establish a precise user/business/capability/assignment/task chain.
- Preserve seller ownership and business isolation.
- Enforce least privilege on the server at every delivery operation.
- Allow one internal worker to serve multiple businesses through separate affiliations.
- Make capability suspension, assignment revocation, reassignment, failure, and completion auditable.
- Keep allocation state separate from execution state and both separate from global order state.
- Integrate with existing tracking, Socket.IO, buyer handover, and escrow without transferring their authority.
- Minimize buyer data exposed to an assigned actor.
- Distinguish seller-owned workers from external providers.
- Preserve Governed Model A for administration.

## 4. Non-Goals

This correction pass does not modify:

- source code, schema, migrations, routes, middleware, services, or UI;
- seller roles, seller ownership, business membership, or admin roles;
- global order-state behavior, QR handover, or escrow logic;
- existing tracking tables or Socket.IO implementation;
- external courier integrations;
- GPS/location implementation;
- native mobile implementation;
- a new admin department or delivery-specific admin role;
- the original architecture into an unrelated design.

## 5. Identity Model

### 5.1 Selected internal identity rule

**Internal Delivery Actors MUST be authenticated TrustNest seller users.** Their identity is the existing `users` identity with `users.role = seller`; their business relationship is an active `business_memberships` row. Delivery authority is an additional business-scoped capability and does not replace or redefine the seller identity.

A seller membership role of `STAFF` is the normal least-privilege starting point, but `STAFF` alone is not delivery authority. `OWNER` or `MANAGER` members may also be delivery-capable if the business explicitly enables them, but their management role does not automatically authorize delivery execution on an order.

A delivery capability does not automatically grant seller-management authority. A delivery client must receive only delivery permissions even though its authenticated subject is a seller user.

### 5.2 Why the existing seller identity is retained

- **Current `users` model:** There is no delivery role, and adding a new global role would broaden identity/schema change without evidence that delivery is a separate account class.
- **Seller authentication:** Reusing the existing seller authentication and session lifecycle avoids a parallel login, recovery, MFA, suspension, and audit identity.
- **`business_memberships`:** The existing model already supports business isolation, active/suspended/revoked membership, and multiple-business membership.
- **Seller portal authorization:** Existing seller authorization resolves business context and preserved seller ownership. Delivery capability is additive and must be checked separately; it does not inherit all seller operations.
- **Role semantics:** `OWNER`, `MANAGER`, and `STAFF` remain business-management roles. Delivery is a capability, not a fourth seller role.
- **Future delivery client:** A dedicated delivery client can authenticate the same seller user while receiving a restricted route/API surface. Client navigation is not the authorization control.
- **Suspension/revocation:** Existing user, business, and membership suspension remains an upstream fail-closed condition; delivery capability can also be suspended independently.
- **Audit attribution:** Delivery actions identify the existing user plus business, capability, assignment, and task, avoiding duplicate-person identities.

A separate identity is reserved for external courier/provider subjects, not internal seller workers.

### 5.3 Identity decision matrix

| Model | Assessment | Decision |
|---|---|---|
| Seller `STAFF` plus capability | Compatible with existing identity and membership; requires explicit capability and assignment. | Selected as the normal internal pattern. |
| Seller user plus profile | Useful operational record but not sufficient authorization by itself. | Selected only as a separate profile concept alongside capability. |
| Separate delivery identity | Duplicates authentication and business lifecycle and conflicts with the current coarse identity model. | Rejected for internal workers. |
| External courier identity | Correct for a provider-owned subject that is not a seller employee/member. | Selected for external courier compatibility. |
| Hybrid | Supports both internal seller users and external provider subjects without conflating them. | Selected overall. |

## 6. Delivery Capability/Profile Model

### 6.1 Delivery Capability

A **Delivery Capability** is the business-scoped authorization state that answers:

```text
Is this subject currently authorized to perform delivery operations for this seller business?
```

It is separate from:

- `users.role`;
- `business_memberships.business_role`;
- the existence of an operational profile;
- assignment to a particular order.

Capability is valid only when the internal seller user, seller business, membership, and capability are all active. Capability may be suspended or revoked independently of ordinary seller membership. A suspended membership or business always invalidates delivery capability; restoring membership does not automatically restore a separately suspended capability.

Capability alone does not authorize access to an order. An active assignment is also required.

### 6.2 Delivery Profile

A **Delivery Profile** is a separate operational metadata record for an internal Delivery Actor or, where needed, an external courier subject. It exists only to hold delivery-specific operational data that the product actually needs, such as a delivery display identity or operational contact data. Vehicle, provider, or other fields are not assumed until a concrete requirement exists.

Profile data can support worker presentation, dispatch operations, and audit context. It does not grant permission, select a business, authorize an order, or override suspension.

The invariant is:

```text
delivery_profile.exists
!=
 delivery_authorized
```

### 6.3 Selected option

**Option B — Delivery Capability plus separate Delivery Profile** is selected.

The capability is the authorization concept; the profile is the operational-data concept. Separating them prevents a populated profile from becoming an accidental permission grant and permits capability suspension without deleting useful operational history. A profile may be minimal and may contain no fields beyond those justified by an approved operational requirement.

## 7. Business Affiliation

Internal affiliation is:

```text
TrustNest seller user
    -> active business_memberships row
    -> active Delivery Capability for that business
    -> active Delivery Assignment for an order/task
```

External affiliation is:

```text
External courier subject/provider
    -> active authorized provider relationship with seller business
    -> active Delivery Capability or provider authorization for that relationship
    -> active Delivery Assignment for an order/task
```

The two paths are not interchangeable.

Rules:

- One internal seller user may serve multiple businesses through separate memberships and capabilities.
- Capability state is evaluated per business.
- A client-supplied business ID cannot select an unrelated business context.
- User, business, owner, or membership suspension fails closed for internal delivery access.
- An external provider relationship is not a `business_memberships` row unless the person is deliberately converted into an internal seller member through a separate business decision.
- Delivery affiliation does not rewrite seller ownership or make the actor a co-owner of orders.

## 8. Authorization Model

The server-enforced condition is:

```text
Authenticated subject
AND valid subject type
AND active seller affiliation or provider relationship
AND active Delivery Capability/authorization for that business
AND active Delivery Assignment for that order/task
AND operation allowed for the actor and current states
AND transactionally valid transition
```

Authentication resolves the subject. Business authorization resolves the seller relationship. The capability guard resolves delivery authority. The assignment guard resolves order scope. The delivery service validates command/state rules. The Order State Service owns global order transitions.

Assignment grants order scope; it does not grant business-wide order access. A seller role is not a substitute for a delivery capability. A profile is never a substitute for either. All checks are server-enforced; frontend restrictions are advisory.

Assignment acceptance, decline, revocation, reassignment, task start, task completion, and any coupled order/tracking mutation must re-read authoritative state inside a transaction, use row locking or an equivalent version check, and reject stale or duplicate commands.

## 9. Assignment Model

A **Delivery Assignment** is the allocation and authorization relationship that answers:

```text
Which authorized Delivery Actor is allocated to perform delivery for this seller business and order/task?
```

It is owned operationally by the seller business and references the order, task, actor subject/type, business, creator, current state, timestamps, predecessor/successor history, and audit identity.

Rules:

- Owner and Manager create routine assignments.
- Staff cannot create or reassign assignments by virtue of `STAFF`; a separately granted management capability may be introduced later.
- The assigned actor accepts or declines their own proposed/assigned work and cannot self-assign.
- Owner or Manager may revoke, cancel, and reassign within seller authority.
- Admin may force-cancel or intervene only inside the existing Governed Model A boundary described in Section 21.
- One active primary assignment exists per delivery task by default. Multiple workers over time are represented by assignment history.
- Reassignment closes the prior assignment and creates a successor; it does not rewrite history.

## 10. Assignment Lifecycle

Assignment state represents **allocation and assignment authority only**. It does not represent whether the package is in transit or whether delivery was attempted.

Selected minimum assignment states:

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

Meanings:

- `PROPOSED`: seller has prepared an assignment offer but it is not yet allocated as active work.
- `ASSIGNED`: an actor has been allocated the assignment and may accept or decline it.
- `ACCEPTED`: the actor accepted allocation; execution remains represented by the task.
- `DECLINED`: the actor declined; the assignment cannot execute and may be replaced.
- `REVOKED`: an authorized party withdrew the actor's authority before task completion.
- `REASSIGNED`: this assignment was closed in favor of a successor assignment.
- `CANCELLED`: the seller or governed admin cancelled allocation.
- `CLOSED`: assignment history is closed after the task reaches a terminal outcome.

`REASSIGNED` is a historical terminal outcome, not a concurrent active state. Assignment acceptance does not mean delivery started. Assignment completion does not mean the order became `DELIVERED`.

## 11. Delivery Task Model

A **Delivery Task** is the operational execution record for the delivery obligation associated with an order. It answers:

```text
What is happening operationally with the delivery allocated through an assignment?
```

The task is distinct from assignment:

```text
Assignment State = allocation/authorization relationship
Delivery Task State = operational execution state
```

The task may reference the current assignment and retain links to prior assignments. It is not a copy of assignment state and does not decide who is authorized.

A task can exist before a worker accepts an assignment. A task can remain operationally unresolved while an assignment is revoked and a successor is created. Global order state remains a separate lifecycle.

## 12. Delivery Task Lifecycle

Selected minimum task states:

```text
NOT_STARTED -> IN_PROGRESS -> DELIVERY_ATTEMPTED -> COMPLETED
                              |                 |
                              v                 v
                            FAILED            RETURNED

NOT_STARTED or IN_PROGRESS -> CANCELLED
```

Meanings:

- `NOT_STARTED`: delivery execution has not begun. This includes an unaccepted assignment.
- `IN_PROGRESS`: pickup/transit/execution has begun.
- `DELIVERY_ATTEMPTED`: an attempt reached the delivery stage and has a recorded outcome.
- `COMPLETED`: the operational delivery obligation was successfully completed and accepted by the delivery service.
- `FAILED`: the attempt did not complete delivery and needs retry, disposition, or return handling.
- `RETURNED`: the package was returned to the seller/designated return point.
- `CANCELLED`: the task was cancelled before successful completion.

Pickup is an event within task execution, not a duplicated assignment state. A worker rejection is an assignment `DECLINED` outcome; it does not create a task `DECLINED` state. Reassignment changes assignment history while the delivery obligation/task remains traceable.

## 13. Order-State Authority

### 13.1 Completion decision

**Option C is selected:** the Delivery Actor submits a completion command/event to a dedicated delivery service; the delivery service validates task completion, then calls the authoritative Order State Service synchronously inside the same transaction. The actor does not directly change global order state.

The sequence is:

1. The assigned actor submits a completion command for the active task.
2. The Delivery Service revalidates identity, business affiliation, capability, assignment state, task state, order ownership, required evidence/reason, and idempotency/version data.
3. The Delivery Service records the operational completion request and invokes the Order State Service.
4. The Order State Service locks/re-reads the order and evaluates whether the current order is eligible for the allowlisted `DELIVERED` transition.
5. If eligible, the Order State Service changes the order to `DELIVERED` and writes the approved tracking event in the same transaction. The task becomes `COMPLETED`.
6. If not eligible, no global order transition occurs. The completion request is rejected or retained as a non-terminal reconciliation exception according to the implementation contract; the actor cannot retry by issuing an arbitrary status mutation. The seller/admin disposition path must resolve the exception.

The normal target is a successful synchronous transaction: task completion and `DELIVERED` transition commit together. An event queue is not the authority for this transition. Notifications such as Socket.IO occur only after commit and are not authorization or state authority.

### 13.2 Boundaries

- **Delivery Actor authority:** submit an allowed task command for the actor's own active assignment.
- **Delivery Service authority:** validate delivery evidence, assignment/task state, idempotency, and delivery-specific policy.
- **Order State Service authority:** decide and perform the allowlisted global `DELIVERED` transition.
- **Escrow authority:** existing escrow/finance services decide and perform financial effects.
- **Buyer handover authority:** existing buyer-bound QR verification service decides `HANDOVER_VERIFIED`.

`HANDOVER_VERIFIED` is not required for the Delivery Actor's task completion or for the controlled `DELIVERED` transition. It remains a separate buyer action. A delivery task cannot establish it.

Duplicate completion is prevented by transactionally locking the task/order, checking terminal state and version/idempotency key, and allowing at most one committed transition. A duplicate request returns the prior outcome or a safe conflict; it cannot create a second tracking event or financial effect.

A failed or ineligible order transition does not grant the actor broader rights. The task/order exception is routed to authorized seller or admin operations.

## 14. Tracking Integration

Delivery task history records assignment acceptance, start, attempt, failure, return, completion, and reassignment context. Existing `order_tracking` receives only approved buyer-meaningful milestones, including an eligible `OUT_FOR_DELIVERY`, delivery attempt, or `DELIVERED` event.

`order_tracking_locations` remains existing order/location infrastructure. It is not treated as proof of worker identity. GPS collection is not part of this architecture correction. If later introduced, consent/notice, sampling, retention, deletion, access, and audit must be separately approved.

Socket.IO may publish committed order/task updates to already-authorized subscribers. It is a notification channel, not an authorization mechanism and not a substitute for durable task or audit records.

## 15. Handover Integration

Option B remains selected: the Delivery Actor may participate in physical handover and record a delivery attempt, while buyer verification remains unchanged.

The worker cannot mint, scan as verifier, verify, consume, or bypass the existing buyer/order-bound QR token. The token remains signed, expiring, one-time, buyer-bound, order-bound, and transactionally consumed. Worker task completion does not establish `HANDOVER_VERIFIED`, and QR verification does not establish worker assignment by itself.

## 16. Escrow Boundary

```text
Delivery authority != Order-state authority != Escrow authority
```

The actor cannot mutate wallets, escrow ledger, settlement, refunds, disputes, financial holds, or release controls. A successful Order State Service transition to `DELIVERED` may make an order eligible for an existing scheduled or governed escrow path, but the escrow service remains the only authority that evaluates and performs release. Any new delivery-to-escrow event contract requires a separate finance decision.

## 17. Internal vs External Courier Model

### 17.1 Internal seller Delivery Actor

```text
TrustNest User (users.role=seller)
    -> Seller Business Membership
    -> Delivery Capability
    -> Delivery Assignment
    -> Delivery Task
```

The internal actor is attributed by TrustNest user ID, business membership, capability, assignment, and task.

### 17.2 External courier

```text
External Courier Subject/Provider
    -> Authorized Provider Relationship
    -> Delivery Assignment
    -> Delivery Task
```

An external courier is attributed by provider/subject identity and provider relationship. External carrier metadata (`courier_partner`, `courier_tracking_id`, `courier_label_url`) is not proof of a TrustNest worker assignment. A provider subject is not inserted into seller membership merely because it transports an order, and is never an admin user by implication.

The common assignment/task abstractions may support both subject types, but subject type and authorization source are mandatory audit distinctions.

## 18. Delivery Client Architecture

The selected client architecture remains hybrid:

- Seller management occurs in the existing seller React portal: enable/suspend capability, manage profiles, create assignments, reassign, revoke, and inspect history within business scope.
- Execution occurs in a restricted delivery surface with assigned-task navigation and order-scoped APIs. It may initially be web-based and later support mobile without changing the authorization contract.
- The delivery surface does not expose seller settlement/catalog management, admin modules, buyer account access, or unrelated orders.
- Authentication may reuse seller identity infrastructure, but navigation and session claims are not authorization. Every delivery request repeats server-side checks.
- External providers use a separate provider/external-subject client or integration boundary, never the admin Electron client.

## 19. Privacy and Data Projection

The actor receives an assignment-scoped projection only:

| Data | Default access |
|---|---|
| Buyer name | Minimum display name needed for identification. |
| Delivery address | Required address data for the active task only. |
| Phone number | Conditional, masked or relay contact where needed. |
| Email | Not provided by default. |
| Order contents | Only item/category summary needed for handling or identification. |
| Payment information | Never provided. |
| Seller information | Minimum business/display identity. |
| Delivery notes | Operational notes only, filtered for relevance and safety. |

Access expires with assignment/task closure or revocation where possible. Buyer data is not placed in long-lived client storage or unrestricted push payloads. Profile and audit data do not expand the order projection.

## 20. Audit Architecture

The following remain distinct and correlated by order/assignment/task identifiers:

- **Operational delivery history:** assignment and task actions.
- **Security audit:** authentication, authorization decisions, capability changes, denied access, revocation, and admin intervention.
- **Order tracking:** buyer-facing order milestones and approved location/event projections.
- **Financial audit:** escrow, wallet, ledger, settlement, refund, and release records.

Delivery mutations record actor subject/type, business, order, assignment, task, operation, previous state, resulting state, timestamp, reason/outcome, correlation/idempotency data, and justified session/device metadata. External provider, internal user, and admin attribution remain distinguishable. Delivery actors cannot rewrite prior history.

## 21. Admin Intervention Boundary

### 21.1 Decided authority boundary

Normal delivery execution is seller-owned Delivery Actor work. Seller delivery management is performed by seller Owner/Manager authority, with any future Staff delegation requiring an explicit capability. Administrative intervention is performed by the existing **Governed Model A `FULFILLMENT_AND_LOGISTICS` team** through its existing orders/logistics module boundary and explicit permission checks.

No new admin role, department, or seller membership is introduced. Admin intervention is exceptional platform action for oversight, investigation, emergency reassignment, force-cancellation, delivery failure handling, or governed correction. It does not make the admin the seller worker owner and does not turn `admin_assignments` into a delivery assignment.

### 21.2 Permission detail

The architecture decides the responsible team/module boundary: `FULFILLMENT_AND_LOGISTICS` with existing `orders` and/or `logistics` module scope, subject to the current Governed Model A pipeline. The exact permission identifiers for delivery-specific intervention are an **OPEN IMPLEMENTATION DETAIL**, not a new architecture choice. They must be mapped to existing canonical policy without inventing a new team or role.

### 21.3 Authority matrix

| Operation | Seller Owner | Seller Manager | Seller Staff | Internal Delivery Actor | External Courier | Admin Fulfillment & Logistics |
|---|---:|---:|---:|---:|---:|---:|
| View delivery workers/subjects | Yes, own business | Yes, own business | No by default | Self/assignment context only | Own provider context only | Yes, governed scope |
| Create assignment | Yes | Yes | No by default | No | No | Conditional emergency intervention |
| Accept assignment | No unless assigned actor | No unless assigned actor | No unless assigned actor | Yes, own assignment | Yes, own assignment | No, except governed correction |
| Decline assignment | No unless assigned actor | No unless assigned actor | No unless assigned actor | Yes, own assignment | Yes, own assignment | No, except governed correction |
| Revoke capability/worker access | Yes, own business | Conditional delegated seller authority | No | No | Provider controls own subject; seller can revoke relationship | Conditional platform/admin intervention within Governed Model A |
| Revoke assignment | Yes | Yes | No by default | No | No | Conditional governed intervention |
| Cancel assignment | Yes | Yes | No by default | Self-decline/failure request only | Self-decline/failure request only | Conditional force-cancel |
| Reassign | Yes | Yes | No by default | No | No | Conditional emergency reassignment |
| Force-cancel task | No | No | No | No | No | Conditional governed intervention |
| Start delivery task | No unless assigned actor | No unless assigned actor | No unless assigned actor | Yes, own accepted assignment | Yes, own accepted assignment | No as worker; may correct under intervention |
| Complete delivery task | No unless assigned actor | No unless assigned actor | No unless assigned actor | Yes, own active assignment | Yes, own active assignment | Conditional operational correction; not direct financial action |
| Emergency intervention | No | No | No | No | No | Yes only with active Governed Model A assignment, module scope, permission, and reason |
| Inspect historical assignments | Yes, own business | Yes, own business | No by default | Own assignments only | Own provider assignments only | Yes, governed investigation scope |

Admin actions require active admin identity, active `admin_assignments`, canonical team/module scope, explicit permission, reason, and audit attribution. Exact permission strings remain implementation detail; the authority boundary is closed.

## 22. Failure/Exception Architecture

- **Declined assignment:** assignment becomes `DECLINED`; the task remains unstarted and may receive a successor assignment.
- **Assignment revocation or capability suspension:** execution commands fail closed; the task is held for reassignment.
- **Business/member suspension:** all internal delivery authorization for that business fails closed.
- **Customer unavailable or incorrect address:** task records `DELIVERY_ATTEMPTED` and a controlled failure reason; no `DELIVERED` transition occurs.
- **Damaged or lost package:** task failure evidence is routed to seller/admin case or dispute handling; delivery cannot refund or alter escrow.
- **Return to seller:** task becomes `RETURNED` after controlled evidence/acceptance; seller/admin disposition determines the next order operation.
- **Reassignment:** prior assignment closes as `REASSIGNED`; successor assignment retains continuity.
- **Duplicate completion:** task/order lock plus idempotency/version check produces one result and at most one order tracking event.
- **Concurrent workers:** the default unique active-primary rule rejects a second active worker; relay/multi-leg is deferred.
- **Stale assignment:** authoritative re-read rejects the stale command and produces no state mutation.

## 23. Security Model

| Threat | Mitigation |
|---|---|
| Cross-business order access | Live business affiliation and assignment match; client IDs are never authority. |
| Unassigned-order access | Assignment guard required for every order-scoped read/command. |
| Access after revocation/suspension | Live user, business, membership, capability, assignment, and task checks fail closed. |
| Status manipulation | Dedicated allowlisted commands; no generic admin status endpoint for delivery actors. |
| False completion | Accepted active assignment, task state, evidence/reason policy, transaction, idempotency, and audit. |
| QR replay or impersonation | Existing buyer-bound signed, expiring, one-time transactional QR flow remains unchanged; worker cannot consume it. |
| PII exposure | Minimized assignment projection, masked contact, no payment/email by default, expiry and audited access. |
| Staff escalation | Seller role does not grant assignment-management capability. |
| Assignment race | Transaction locks/version checks, active-primary uniqueness, stale rejection, and idempotency. |
| External provider spoofing | Provider-scoped credentials/signatures, replay protection, explicit provider/order mapping, and subject-type audit. |
| Client bypass | Server-side middleware and service checks are authoritative. |

## 24. Architecture Decision Records

### ADR-2.10-C1 — Internal identity

**Original Decision**  
Internal workers used seller user + membership + capability/profile, but the report left open whether `users.role = seller` was mandatory.

**Correction**  
Internal Delivery Actors MUST be authenticated TrustNest seller users with `users.role = seller` and active seller business membership. External courier subjects are the separate identity category.

**Reason**  
The current identity, authentication, membership, business-isolation, suspension, and audit architecture supports seller users and does not establish a separate internal delivery account class.

**Architectural Consequence**  
Delivery clients must implement least privilege on top of seller identity; a delivery capability never grants seller-management authority.

### ADR-2.10-C2 — Capability versus profile

**Original Decision**  
The report used capability/profile as an ambiguous combined term.

**Correction**  
Select capability plus separate profile. Capability is authorization; profile is operational metadata. Profile existence never grants delivery authority.

**Reason**  
Authorization and data representation have different lifecycle and security meanings.

**Architectural Consequence**  
Capability suspension can be independent, and profile fields must be minimized and requirement-driven.

### ADR-2.10-C3 — Assignment versus task

**Original Decision**  
Assignment and task shared states such as `ASSIGNED`, `ACCEPTED`, and `IN_PROGRESS`.

**Correction**  
Assignment state is allocation/authorization (`PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, `CLOSED`). Task state is execution (`NOT_STARTED`, `IN_PROGRESS`, `DELIVERY_ATTEMPTED`, `COMPLETED`, `FAILED`, `RETURNED`, `CANCELLED`).

**Reason**  
The actor allocated to a task and the physical progress of the delivery are different facts.

**Architectural Consequence**  
A worker can decline an assignment without a task decline state; reassignment preserves task continuity and assignment history.

### ADR-2.10-C4 — Completion and `DELIVERED`

**Original Decision**  
The actor could request or cause a narrowly controlled `DELIVERED` transition, but the owner and timing were underspecified.

**Correction**  
The actor submits completion to the Delivery Service. The Order State Service synchronously validates and performs an eligible `DELIVERED` transition in the same transaction. The actor never mutates global order state directly.

**Reason**  
The repository already separates order status authority from buyer handover and escrow authority; a dedicated order-state owner preserves that separation.

**Architectural Consequence**  
Task completion and `DELIVERED` normally commit together; ineligible orders produce a controlled reconciliation exception and no arbitrary retry/status mutation.

### ADR-2.10-C5 — Internal/external affiliation

**Original Decision**  
The hybrid model supported internal and external actors but displayed similar affiliation paths.

**Correction**  
Internal actors use seller membership; external couriers use an authorized provider relationship. They may share assignment/task abstractions but not affiliation or subject type.

**Reason**  
Provider ownership, credential lifecycle, and contractual responsibility differ from seller employment/business membership.

**Architectural Consequence**  
Every authorization and audit record must preserve subject type and authorization source.

### ADR-2.10-C6 — Admin intervention

**Original Decision**  
Admin intervention was allowed under Governed Model A but exact responsibility and permission boundary were open.

**Correction**  
Admin intervention belongs to the existing `FULFILLMENT_AND_LOGISTICS` team and existing `orders`/`logistics` module boundary with Governed Model A checks. Exact permission identifiers are an open implementation detail, not a new role/team decision.

**Reason**  
The repository already has the governing team/module/permission architecture and explicitly prohibits creating a new admin department.

**Architectural Consequence**  
Admin can oversee and intervene exceptionally, but cannot become a seller worker or use admin assignment as delivery assignment.

### ADR-2.10-C7 — Decision classification

**Original Decision**  
The report mixed architecture decisions, implementation preconditions, and future capabilities in its open questions.

**Correction**  
Closed architecture decisions are listed in Section 25; implementation preconditions are listed in Section 27; deferred capabilities are listed in Section 28. Only genuinely unresolved architecture blockers remain in Section 29.

**Reason**  
A later engineer must be able to distinguish the chosen target from implementation naming and optional future scope.

**Architectural Consequence**  
The core architecture is closed for specification, while implementation detail and future capability work remain appropriately bounded.

### Preserved decisions

The following original decisions remain unchanged: business membership remains the internal affiliation source; capability plus assignment is required; assignment is business-owned and order-scoped; seller Owner/Manager manage routine assignment; seller Staff is not a manager by default; task state is separate from order state; buyer remains the QR verifier; delivery has no direct escrow authority; task history and order tracking remain distinct; the client architecture is hybrid; buyer data is minimized; external carrier metadata is not an internal worker identity; and Governed Model A remains the admin boundary.

## 25. Architecture Decisions — MUST BE CLOSED

The following are closed target-architecture decisions:

1. Internal Delivery Actor identity is necessarily an authenticated seller user (`users.role = seller`).
2. Internal business affiliation uses active `business_memberships`; external affiliation uses a provider relationship.
3. Delivery Capability is authorization; Delivery Profile is separate operational metadata; profile existence does not authorize.
4. Capability plus active assignment plus allowed operation is required for delivery access.
5. One internal actor may serve multiple businesses through separate valid affiliations/capabilities.
6. Assignment is allocation/authorization; task is operational execution; states are not duplicated.
7. One active primary assignment exists by default; reassignment retains history.
8. Owner/Manager create and manage routine assignments; Staff and Delivery Actor do not manage assignments by default.
9. Delivery completion is submitted by the actor, validated by Delivery Service, and committed with an eligible `DELIVERED` transition by Order State Service.
10. `HANDOVER_VERIFIED` remains buyer-controlled and is not required for worker task completion or established by it.
11. Escrow remains finance-owned; delivery can only supply a controlled upstream order event.
12. Tracking receives selected committed milestones; task history remains distinct; GPS is deferred.
13. Seller management uses the seller portal; execution uses a restricted delivery client; external providers use a separate provider boundary.
14. Admin intervention belongs to Governed Model A `FULFILLMENT_AND_LOGISTICS` orders/logistics scope and is exceptional, audited, and not seller workforce ownership.
15. Internal and external actor categories remain distinct in authorization and audit.

## 26. Terminology Reconciliation

| Term | Meaning |
|---|---|
| Delivery Actor | A subject authorized to perform delivery operations for a business and active assignment. |
| Internal Delivery Actor | An authenticated TrustNest seller user with active seller membership, capability, and assignment. |
| External Courier | A provider-owned external subject authorized through a provider relationship and assignment. |
| Delivery Capability | Business-scoped authorization to perform delivery operations. |
| Delivery Profile | Operational metadata; never an authorization source. |
| Delivery Assignment | Allocation/authorization relationship between an authorized actor and an order/task. |
| Delivery Task | Operational execution state for the delivery obligation. |
| Order State | Global commerce lifecycle state owned by the Order State Service and existing order authorities. |
| Tracking Event | Durable order/task operational history event or approved buyer-facing order milestone. |
| Handover Verification | Existing buyer/order-bound, expiring, one-time QR verification mechanism. |
| Admin Intervention | Exceptional action by Governed Model A Fulfillment & Logistics within existing module/permission scope. |

## 27. Implementation Preconditions — OPEN FOR IMPLEMENTATION PLANNING

These do not reopen the architecture:

- exact table/entity names, migration names, foreign keys, and constraints;
- exact route, service, controller, middleware, and DTO names;
- exact canonical permission identifiers for the already-decided admin team/module boundary (**OPEN IMPLEMENTATION DETAIL**);
- exact capability/profile field set, limited to approved operational requirements;
- completion evidence fields and retention values;
- exact order eligibility checks encoded by the Order State Service;
- API idempotency/version contract and transaction implementation;
- seller and delivery client component/navigation structure;
- session/token claim shape, provided it cannot replace live authorization;
- audit retention and export format;
- unit, integration, authorization, concurrency, privacy, and end-to-end test fixtures;
- rollout and migration sequencing that preserves existing seller, admin, QR, tracking, and escrow semantics.

## 28. Deferred/Future Capabilities

These are intentionally deferred and are not blockers to the core architecture:

- multi-leg or relay delivery with more than one active primary worker;
- advanced or continuous worker GPS tracking;
- offline completion and device-bound recovery workflows;
- sophisticated masked contact/telephony relay;
- additional external carrier API and webhook integrations;
- native mobile application;
- expanded vehicle, training, or provider metadata beyond an approved requirement;
- automated proof-of-delivery modalities beyond the initial completion contract.

If a future capability changes subject identity, business affiliation, active-assignment cardinality, or financial authority, it requires a new ADR rather than silently extending this one.

## 29. Remaining Open Decisions

No core architecture decision from the seven correction findings remains open. The following are explicitly implementation or future-scope items, not alternate architecture selections:

- **OPEN IMPLEMENTATION DETAIL:** exact canonical permission identifiers within the existing Fulfillment & Logistics orders/logistics boundary.
- **OPEN IMPLEMENTATION DETAIL:** exact capability/profile data fields and completion evidence schema.
- **OPEN IMPLEMENTATION DETAIL:** exact order eligibility rules encoded by the Order State Service, subject to existing repository order behavior.
- **OPEN IMPLEMENTATION DETAIL:** exact privacy retention periods and contact-relay mechanics.
- **DEFERRED:** multi-leg delivery, advanced location, offline operation, native mobile, and additional carrier integrations.

Any proposal to make internal workers non-seller users, make profile existence authoritative, collapse assignment and task, grant direct worker `DELIVERED` mutation, merge external couriers into seller membership, create a new admin role, or grant delivery escrow authority requires a separate architecture decision and is outside this corrected report.

## 30. Recommendation for Next Job

The next job should be **Job 2.10 completion verification and architecture approval**, not implementation planning. It should verify that Sections 25 through 28 correctly classify what is decided, what is an implementation precondition, and what is deferred. Any later implementation-specification job must not redesign identity, affiliation, assignment/task separation, completion authority, external courier distinction, admin boundary, QR handover, or escrow merely to simplify implementation.

Implementation remains outside this correction pass.

## Target Architecture Diagram

```mermaid
graph TD
    BUSINESS[Seller Business]

    subgraph INTERNAL[Internal Seller-Owned Workforce]
        USER[TrustNest User\nusers.role = seller]
        MEMBERSHIP[Seller Business Membership\nbusiness_memberships]
        CAPABILITY[Delivery Capability\nauthorization only]
        PROFILE[Delivery Profile\noperational metadata only]
        USER --> MEMBERSHIP --> CAPABILITY
        USER -. optional operational data .-> PROFILE
    end

    subgraph EXTERNAL[External Courier Workforce]
        PROVIDER[External Courier Subject/Provider]
        RELATION[Authorized Provider Relationship]
        PROVIDER --> RELATION
    end

    BUSINESS --> MEMBERSHIP
    BUSINESS --> RELATION
    CAPABILITY --> ASSIGN
    RELATION --> ASSIGN
    ASSIGN[Delivery Assignment\nallocation/authorization state]
    ASSIGN --> TASK[Delivery Task\noperational execution state]
    TASK --> ORDER[Order State Service\ncontrolled DELIVERED transition]
    TASK --> TRACK[Order Tracking / Task History]
    BUYER[Buyer] --> QR[Existing buyer-bound QR verification]
    QR --> ORDER
    ADMIN[Admin Fulfillment & Logistics\nGoverned Model A oversight/intervention] -. exceptional governed action .-> ASSIGN
    ADMIN -. exceptional governed action .-> TASK
    ORDER --> ESCROW[Existing Escrow Boundary\nfinance-owned; no worker authority]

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

The internal and external paths converge only at the common assignment/task abstraction. Admin is an oversight/intervention boundary, not a normal Delivery Actor. The Order State Service owns global order transition; the existing escrow boundary remains downstream and financially authoritative.

## Architectural Invariants

- Internal Delivery Actors are always authenticated TrustNest seller users.
- Active seller business membership is mandatory for internal delivery authorization.
- External courier subjects use provider relationships and are not implicitly seller members or admins.
- Delivery Capability is authorization; Delivery Profile is operational metadata.
- Profile existence never implies authorization.
- Capability alone never grants order access; active assignment is mandatory.
- One actor may serve multiple businesses only through independent valid business affiliations and capabilities.
- Assignment state never substitutes for task execution state.
- Task state never decides who is authorized.
- One active primary assignment exists per task by default.
- Assignment and task history is auditable and not silently rewritten.
- Delivery actors submit completion; the Order State Service owns `DELIVERED`.
- Delivery actors do not call generic admin order-status mutation.
- `HANDOVER_VERIFIED` remains buyer-controlled and unchanged.
- Delivery actors have no direct escrow, wallet, ledger, refund, dispute, or settlement authority.
- Existing tracking and financial audit remain distinct from delivery operational history.
- Admin intervention remains Governed Model A Fulfillment & Logistics action and never seller workforce ownership.
- All delivery authorization is server-enforced and transactionally checked.
- Buyer data is assignment-scoped and minimized.
- Any future capability that changes these invariants requires a new ADR.

## Reconciliation Completion Gate

The corrected report answers the required review questions:

- Internal identity is unambiguously `users.role = seller` plus active membership.
- Delivery authority is an independent business-scoped capability.
- Delivery profile is separate operational metadata and does not authorize.
- Assignment is allocation/authorization; task is execution.
- The actor submits completion; Delivery Service validates; Order State Service owns synchronous eligible `DELIVERED`; escrow remains separate.
- Buyer QR security and `HANDOVER_VERIFIED` remain unchanged.
- External couriers use provider relationships, not seller membership by implication.
- Admin intervention is existing Governed Model A Fulfillment & Logistics oversight/intervention with permission identifiers left as implementation detail.
- Architecture decisions, implementation preconditions, and deferred capabilities are separated.
