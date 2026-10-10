# Delivery Worker Account and Assignment Plan

**Status:** Historical supporting draft for the earlier Seller Employee account model. Current workforce planning is controlled by `Store_Hub_and_Workforce_Architecture_Revision.md`; this plan is superseded where it conflicts. It is not implementation authorization and does not open a runtime gate.

## 1. Confirmed product requirements

- A seller creates or provisions a Delivery Worker account from the Seller Portal.
- The Seller Portal's operational business user is a **Seller Employee**. Owner, Manager, and Staff are not Delivery operating roles; Owners and Managers are not to perform Seller Portal activity under this model.
- The worker uses a worker-focused Delivery Portal and handles only delivery work assigned to that worker.
- The worker may accept or decline an offer. A decline requires a reason and the worker's contact information.
- After a decline, the same delivery task must be made available for another worker to take.
- Seller-side task assignment and oversight remain separate from worker execution.

## 2. Current repository and architecture baseline

These findings describe the current checkout, not a hosted deployment:

- The refined Job 2.10 decision record closes internal Delivery Actor identity as a TrustNest seller user with an active business membership, Delivery Capability, and active assignment. It allows an Owner or Manager to execute if separately authorized. This conflicts with treating a Delivery Worker as a separate account type.
- The same Job 2.10 record assigns routine task creation/assignment authority to Owner and Manager and distinguishes Staff. This conflicts with the user's direction that Seller Employees are the only operational seller-side users and those three labels must not govern Delivery work.
- `users.role` currently permits `buyer`, `seller`, and `admin`. `business_memberships` permits `OWNER`, `MANAGER`, and `STAFF`. There is no Delivery Worker account or worker-specific business membership in the schema.
- Existing seller invitations create ordinary seller memberships (`MANAGER` or `STAFF`) and direct invitees to seller registration. Reusing that flow unchanged could grant a worker seller-portal access beyond delivery work.
- The current worker decline route accepts a reason, but does not accept or attach worker contact information to the decline record.
- A declined assignment leaves the task available for reassignment in the current lifecycle contract. The repository does not establish automatic distribution to other workers or worker self-claim.
- The task assignment path currently depends on a business Delivery Capability. `CAPABILITY_MANAGEMENT` and the other runtime gates remain closed; creating an account must not silently grant gated execution authority.

Relevant sources: `Delivery/Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`, `Delivery/Delivery_Worker_Portal_Blueprint.md`, `schema.sql`, `backend/src/services/AuthService.cjs`, `backend/src/routes/auth.routes.cjs`, and `backend/src/routes/deliveryTask.routes.cjs`.

## 3. Recommended account model

Treat **Seller Employee** and **Delivery Worker** as the two operational account types for this workflow. Do not use `OWNER`, `MANAGER`, or `STAFF` as Delivery permissions or worker positions. Seller Employees perform authorized Seller Portal operations, including provisioning Delivery Worker accounts and assigning delivery work. Delivery Workers execute only their own assigned work through the Delivery Portal.

The business Owner may remain recorded as legal/registration information, but has no Seller Portal operational authority under this direction. The business Owner's role in onboarding, verifying, or initially provisioning a Seller Employee is not yet defined.

The accounts should reuse TrustNest's authentication and security services while receiving distinct Seller Employee or Delivery Worker authorization contexts. A Delivery Worker must not gain access to seller catalog, inventory, settlement, business-wide order management, or seller administration merely because a seller invited them. The worker may be associated with more than one business only through a separate, explicit business invitation and authorization for each business.

Before implementation, Job 2.10 must be formally reconciled on these points:

1. Whether “Delivery Worker account” is a new global identity role or a business-scoped worker relationship/session scope. **Recommendation:** use a business-scoped worker relationship and a Delivery-only session authorization context rather than making a global user role the source of business access.
2. How Seller Employee accounts are initially provisioned for a registered business, and how their specific Seller Portal permissions are granted. Do not restore Owner/Manager/Staff as implicit Delivery authorities.
3. How a Delivery Worker relationship interacts with the existing Delivery Capability and closed `CAPABILITY_MANAGEMENT` gate. Account activation must not bypass that gate.
4. Whether a Delivery Worker account can also be used as a buyer or seller account. The account/session model must specify this instead of relying on a single global role assumption.

## 4. Seller-created account flow

**Prerequisite:** this plan assumes an active Seller Employee account already has a verified relationship to the registered business. The current seller system does not yet provide the employee self-registration and employment-verification flow described in Section 9. That separate Seller Portal architecture change is deferred.

1. An authorized Seller Employee opens **Delivery Workers** in the Seller Portal and selects **Invite worker**.
2. The seller enters the worker's name, email, and contact phone. The account invitation is scoped to the seller's business and identifies the permitted Delivery Worker position. Seller-side permissions for this action must be decided in Job 2.10 reconciliation.
3. The server creates a pending, expiring, single-use invitation. Store only a hash of its token. Do not let the seller set or view the worker's password.
4. The worker follows the invitation, verifies the account's contact channels, sets their own credentials through the existing approved authentication stack, and accepts the business-specific worker relationship.
5. The account becomes eligible to receive work only when identity, business relationship, worker status, and the separately approved Delivery authorization conditions are all active. Pending, expired, suspended, and revoked accounts are not assignable.
6. Seller-side users can view the business's worker roster and invitation status, resend or revoke pending invitations, and suspend or revoke a worker under a permission policy approved in Job 2.10.
7. Suspending a worker blocks new offers and execution. Existing accepted or in-progress tasks must be surfaced to authorized seller management for an explicit, audited disposition or reassignment; do not silently erase assignment history.

At least one verified worker contact method must be available before the worker can receive an assignment. The exact required fields and verification channel must match the authentication provider and the worker-contact requirement below.

## 5. Permission boundary

| Actor | Planned permissions | Must not receive |
|---|---|---|
| Seller Employee | **For Delivery features only:** provision Delivery Worker accounts; view the business's delivery tasks; assign or reassign those tasks to eligible workers | Delivery execution authority merely from seller employment; authority over another business |
| Delivery Worker | View own offers and assigned tasks; accept or decline own offer; start and report outcomes only for own valid assignment; maintain their own contact details | Seller management, self-assignment, other workers' tasks, catalog/inventory editing, buyer QR authority, payment/escrow, or dispute authority |
| Business Owner | Remain recorded for legal/registration purposes if required by business onboarding | Seller Portal operational activity under the user's stated direction |

Owner, Manager, and Staff must not be used as the Delivery authorization vocabulary. This table says nothing about access to the Seller Portal dashboard, products, orders, escrow, customers, messages, analytics, settings, or other non-Delivery modules. Their roles and access remain outside this Delivery plan; any Seller Portal-wide change is deferred to the separate seller architecture work. This plan does not remove existing role values from unrelated seller features or the global schema.

## 6. Offer, decline, and redistribution flow

1. A seller-side authorized user assigns the existing task to one eligible Delivery Worker. Assignment does not create a new task.
2. The worker sees the offer in their private queue and may accept or decline it. A worker can act only on their own current offer.
3. A decline requires a reason. The server snapshots the authenticated worker's phone from their active business Delivery Worker membership; the worker cannot submit or override contact details in the decline request. The Worker sees the phone on file before submitting. The same-business Seller responsible for assignment can see the reason and phone snapshot to follow up. Contact data must not be copied into broad audit/log output. This is the business-recorded contact value; the current membership model does not assert that the phone was independently verified.
4. The decline is recorded against the assignment with actor, reason, contact reference, and time. The task remains `NOT_STARTED`; no delivery attempt is created and no order-state transition occurs.
5. Per the user's requirement, the declined task must proceed to another eligible worker. The same task is retained, the declined assignment remains in history, and a successor assignment is created only for an eligible worker. Existing assignment/version/idempotency and audit controls remain required.
6. If no eligible worker can take the task, surface an exception to authorized seller-side management; never leave the task falsely marked assigned or silently discard it.

**Reconciled rule:** After decline, the task returns to the same-business Seller Employee needs-assignment queue for manual reassignment. There is no automatic dispatch or worker self-claim pool. See the controlling Job 2.10 amendment.

## 7. Data, privacy, and audit requirements

- Worker task data is returned only after checking the Delivery account, active business relationship, task's business, current assignment, task state, and relevant gate on the server.
- Worker contact information is access-controlled membership data. A decline references a narrowly scoped snapshot of the active membership phone, not arbitrary client-submitted contact data. The current Stage 3 membership record does not include independent phone-verification evidence.
- Do not display worker phone/email to customers by default. The confirmed requirement is that the worker's contact accompanies the decline for seller-side follow-up; a customer contact relay is a separate feature and is not authorized by this plan.
- Keep a reason and attributable actor in the operational audit. Do not write raw phone/email, invitation tokens, passwords, or evidence content into application logs.
- The worker sees only the assigned task, necessary item manifest, and delivery details. The worker cannot browse an unassigned business-wide pool under the recommended no-self-assignment model.

## 8. Planned application and API work (future phases only)

### Seller Portal

- Add a business-scoped Delivery Workers roster and invitation lifecycle.
- Keep task creation governed by `createTaskForObligation()` and existing order-trigger rules.
- Add or refine assignment selection so it lists only active, eligible worker accounts for the task's business.
- Show declined reason/contact only to authorized seller-side users and provide a clear redispatch state.

### Delivery Portal and backend

- Add secure worker invitation acceptance and Delivery-scoped session authorization using the approved shared identity stack.
- Add server-side worker-account lifecycle checks to every worker list/detail/command endpoint.
- Extend decline handling to bind the required reason and verified worker contact reference to the authenticated actor.
- Define a successor-assignment/redispatch operation with atomic concurrency protection, idempotency, authorization, version fencing, and audit.
- Keep no public task-creation route, no worker self-assignment unless separately approved, and no direct worker mutation of global order state.

## 9. Sequencing and gates

1. **Architecture reconciliation:** amend the Job 2.10 decision record for Delivery Worker identity, seller-side account/assignment permissions, decline data, and post-decline redistribution. Keep the Master Roadmap numbering and boundaries frozen.
2. **Authentication and account design:** decide shared identity/session behavior, invite acceptance, contact verification, recovery, logout, and business-specific revocation.
3. **Domain/schema/API design:** define worker-to-business lifecycle, decline data contract, and redispatch semantics while preserving one task per obligation and assignment history.
4. **Seller and worker UI design:** specify the roster, invitation, offer, decline, contact, and no-worker-available states.
5. **Implementation authorization and verification:** only after the architecture and Job 2.11 documents agree. Add targeted authorization, invitation-token, contact privacy, concurrency, and redispatch verification before enabling the workflow.

### Deferred Seller Portal architecture dependency

The user has proposed this future seller-system flow: a business completes registration and verification; TrustNest saves the verified shop; then a Seller Employee uses the Seller Registration Portal to find that verified business and submit information proving employment. The current repository does not establish that flow. It is recorded here only as a deferred dependency for a later Seller Portal architecture update; this Delivery plan does not design, implement, or claim it exists.

For the current Delivery planning work, treat the verified business-to-Seller-Employee relationship as a prerequisite that must be supplied by an approved system flow before a Seller Employee can invite Delivery Workers or assign delivery tasks. Do not infer that current `business_memberships` or seller invitations already satisfy the proposed employee verification requirement.

All five existing runtime gates remain closed. Account creation, Delivery authorization, successful completion, evidence retention, multi-seller work, and provider authentication must continue to fail closed wherever their respective gate applies. This plan does not authorize production or hosted changes.

## 10. Decisions recorded by the controlling amendment

1. The business-scoped Delivery Worker account/session model and Delivery-only authorization context are specified in the controlling supplement.
2. The active, verified Seller Employee/business relationship remains a prerequisite; its registration/employment-proof flow is deferred to separate Seller Portal architecture work.
3. Seller Employees manage Delivery worker accounts and assignments; Owner/Manager/Staff labels do not grant Delivery authority.
4. The server snapshots the worker's business-recorded membership phone on a decline and limits visibility to same-business Seller Employees.
5. Declined tasks return to the Seller Employee queue for manual reassignment; automatic dispatch and worker self-claim are excluded.
6. `CAPABILITY_MANAGEMENT` remains CLOSED and worker-management operations fail closed until its revised gate criteria are independently implemented and verified.

**Plan conclusion:** This supporting plan describes the target only. The current repository does not implement the reconciled account flow or decline handling. The controlling amendment and supplement define the architecture; package-wide Job 2.11 verification is currently BLOCKED, and applicable implementation authorization has not been recorded.
