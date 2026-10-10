# Job 2.10 — Delivery Worker and Seller Employee Architecture Amendment

**Decision date:** 2026-09-27  
**Status:** Architecture direction reconciled by the user's direct instructions. This amendment supersedes conflicting Job 2.10 identity, role, and seller-management statements for the Delivery Worker design only. It does not change the frozen Master Job Roadmap or authorize implementation.  
**Scope:** Delivery Worker accounts, Delivery execution, Seller Employee Delivery management, assignment response, decline handling, and their business boundary.

> **Later planning precedence:** This is the earlier Seller Employee amendment. The user-directed `Store_Hub_and_Workforce_Architecture_Revision.md` supersedes its Seller Employee / Seller Portal workforce assumptions for current post-closure planning. This historical amendment remains unchanged as a record of the earlier decision; the frozen roadmap and Delivery invariants are not reopened by that revision.

## 1. Authority and precedence

The original Job 2.10 decision record is retained as the historical decision baseline. For the Delivery Worker design, this amendment is the controlling Job 2.10 decision wherever it conflicts with that baseline. All unrelated Job 2.10 constraints remain in force. Job 2.11's current specification and implementation plan are superseded on the affected subjects by `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md` until a package-wide completion verification records their consistent combined reading.

This is a documentation reconciliation only. It does not amend Job 2.12–2.19 responsibilities, authorize source/schema changes, open runtime gates, or establish implementation status.

## 2. Actor decisions

### 2.1 Seller Employee

A Seller Employee is the only seller-side operational actor for the Delivery features in this design. A Seller Employee may:

- view that business's delivery tasks and assignment history;
- provision and maintain Delivery Worker invitations/accounts for that business;
- assign or reassign a task to an eligible worker of the same business; and
- review a decline reason and the declining worker's verified contact details for follow-up.

These Delivery powers belong to the Seller Employee authorization context, not to labels such as `OWNER`, `MANAGER`, or `STAFF`.

The user's broader target for the future Seller Portal is that business activity is performed by Seller Employees, not Owners or Managers. The registration/employment-verification flow and permissions for non-Delivery modules (dashboard, products, orders, escrow, customers, messages, analytics, settings, and other seller activity) remain deferred to the separate Seller Portal architecture update. This Delivery amendment does not claim that broader target already exists in the current application.

The Seller Employee must have a server-verified active relationship with the registered business. The currently proposed employee registration, verified-business search, and employment-proof process is deferred to a separate Seller Portal architecture update and is not represented as existing. Until an approved source establishes that relationship, the Seller Employee management operations fail closed.

### 2.2 Delivery Worker

A Delivery Worker is a person invited by a Seller Employee for one business and authenticated through the existing TrustNest identity/security stack. Worker access is business-scoped and Delivery-only. Use a worker relationship/authorization context associated with the identity; do not make a global `users.role` value by itself the source of business access.

The Delivery Worker may see their own current offer and assigned task; accept or decline their own offer; and execute only the operations authorized by the task/assignment states and open runtime gates. The worker does not receive Seller Portal management, seller-wide order access, worker provisioning, assignment or self-assignment, catalog/inventory, buyer QR, payment/escrow, or dispute authority.

Invitation acceptance, identity verification, verified contact, session refresh/logout/recovery, multi-business context, suspension/revocation, and session revocation must be specified and server-enforced. A seller-created invitation does not reveal or set the worker's password. Pending, expired, suspended, or revoked relationships are not eligible for new assignment or execution.

### 2.3 Removed Delivery role semantics

`OWNER`, `MANAGER`, and `STAFF` do not grant, deny, or distinguish Delivery management or execution authority in this design. They are removed from the Delivery actor/permission model. This decision does not delete existing enum values, memberships, or business registration/legal-owner data and does not redesign permissions for non-Delivery Seller Portal features.

External-provider identity, if used by a separately authorized and gated provider integration, remains a separate provider subject path. This worker account design does not turn a provider into a Seller Employee or Delivery Worker.

## 3. Assignment and decline decisions

1. Task creation remains exclusively governed by `createTaskForObligation()`. Seller Employees and Delivery Workers do not create tasks.
2. A Seller Employee assigns an existing task to one eligible Delivery Worker in the same business. Assignment never creates a new task.
3. The assigned worker may accept or decline only their own current offer. Acceptance is not task execution; execution begins only under the existing accepted-assignment/task-state rules.
4. A decline requires a reason. The server binds the declining worker's verified contact on file to the decline event (or a verified update confirmed through the approved contact flow). Client-supplied identity/contact is not trusted as proof. The contact is visible to authorized Seller Employees of that same business for follow-up and is excluded from broad logs.
5. A decline closes the current assignment, preserves it in history, leaves the task `NOT_STARTED`, creates no attempt, and causes no global order-state transition.
6. **Post-decline availability means seller-managed reassignment:** the task appears in that business's unassigned/needs-assignment management queue, where a Seller Employee may assign it to another eligible worker. No automatic broadcast, timer-based dispatch, or worker self-claim is included. The new assignment is a successor for the same task; only one active primary assignment remains allowed.
7. If no eligible worker exists, the task remains visibly awaiting seller-side assignment. It is not silently discarded, marked assigned, or recreated.

## 4. Business and data isolation

- Every Seller Employee management query/command must validate the employee's active business relationship against the task business on the server.
- Every worker query/command must validate the worker's active business-scoped relationship, current assignment ownership, task state, expected versions, and applicable gate on the server.
- A worker receives an assignment-scoped minimum projection: destination and delivery instructions, limited read-only item manifest, task/assignment status, and minimum buyer display information needed for delivery.
- Raw buyer phone/email is not exposed. A contact relay may only be used if separately designed and authorized; a masked suffix is not a contact channel.
- Worker decline contact details are shown only to the authorized Seller Employee business context. Evidence, credentials, invitation tokens, and raw contact are not emitted in general logs.
- Historical order/business identity remains authoritative only when derived and persisted under the already closed Outcome B rule. Unknown historical identity remains delivery-blocked; membership history is not ownership proof.

## 5. Preserved closed decisions

No change is made to:

- the frozen roadmap and its Job 2.9–2.19 numbering or responsibilities;
- four-writer model A/B/C plus the single future Delivery writer D; no fifth delivery-success authority;
- Delivery ownership of tasks, assignments, attempts, execution state/audit, Delivery idempotency, and evidence lifecycle;
- Order State Service ownership of global order state and the Application Transition Boundary;
- separate buyer QR, escrow/payment, and dispute authority;
- governed task creation, `(order_id, obligation_key)` uniqueness, and `standard_delivery`;
- canonical pickup trigger and `shipping_label` exclusion;
- Outcome B immutable order-item business identity and historical unresolved-order blocking;
- assignment/task lifecycle and the same-task retry model;
- Task → current/active Assignment(s) → Order lock order;
- reservation-first idempotency, owner/version fencing, audit, and transaction rules;
- evidence kinds, MIME/size/count/aggregate limits; or
- the five canonical runtime gates and their CLOSED status.

`CAPABILITY_MANAGEMENT` remains CLOSED. The previous user-specific `delivery_capabilities` model is no longer the authority model for Delivery Worker access; however, existing capability data/code must not be removed or repurposed in this documentation step. Job 2.11 must specify how the CLOSED gate fail-closes worker invitation/activation and seller-side worker management until its gate criteria are satisfied. No gate is opened by this amendment.

## 6. Runtime/API consequences for Job 2.11

The reconciled design requires Job 2.11 to specify, without claiming implementation:

- worker account invitation, acceptance, verified contact, session scope, revocation, and recovery;
- seller-side worker roster and business-scoped assignment management;
- server authorization for a verified Seller Employee business relationship and a Delivery Worker relationship;
- task projections and privacy restrictions;
- decline reason/contact binding and audited seller-only visibility;
- same-task manual reassignment after decline, assignment-history retention, concurrency/idempotency, and no self-claim;
- treatment of the legacy capability records and CLOSED `CAPABILITY_MANAGEMENT` gate;
- the deferred Seller Employee/business-verification dependency; and
- tests and observable evidence needed to verify each control before runtime gates can open.

Existing route names or current service behavior are not proof that these contracts are implemented. Any mismatch with repository code must remain explicitly classified as planned, missing, or unverified.

## 7. Implementation authorization

This amendment does **not** grant implementation authorization. The prior Job 2.12 authorization applies to the prior active Job 2.11 package and cannot be silently extended to a different account/authorization model. The reconciled supplement must pass Job 2.11 package-wide completion verification. Any subsequent authorization must name the existing frozen roadmap boundary it covers and must not invent a new job number or move roadmap responsibilities.

## 8. Approval trace

This amendment records the user's direct decisions that:

- Delivery operations use Seller Employee and Delivery Worker actors rather than Owner/Manager/Staff Delivery roles;
- Seller Employees provision worker accounts and assign work;
- Delivery Workers handle only the work assigned to them and can accept or decline;
- decline includes the worker's contact information and reason; and
- a declined task becomes available for another worker.

The manual seller-managed reassignment interpretation follows the user's seller-assignment workflow and the preserved no-self-assignment/single-active-assignment constraints. It intentionally excludes automatic dispatch and first-worker-claim semantics.
