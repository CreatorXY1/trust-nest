# Job 2.11 — Delivery Worker Architecture and Implementation Supplement

**Status:** Controlled supplement to the completed historical Job 2.11 package. This supplement supersedes conflicting identity, role, management, assignment-response, and decline-contact details in the prior Final Specification and Implementation Plan for the Delivery Worker design. It does not claim Job 2.11 completion verification, implementation authorization, source implementation, or runtime gate passage.  
**Controlling architecture:** `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md`  
**Roadmap:** Frozen; unchanged.

> **Later planning precedence:** This is the earlier Seller Employee supplement. The user-directed `Store_Hub_and_Workforce_Architecture_Revision.md` supersedes its Seller Employee / Seller Portal workforce assumptions for current post-closure planning. This historical supplement remains unchanged as a record of the earlier decision; the frozen roadmap and Delivery invariants are not reopened by that revision.

## 1. Reconciliation rule

The existing Job 2.11 Final Specification and Implementation Plan remain historical detailed design for all unaffected delivery invariants. If they conflict with this supplement or its controlling Job 2.10 amendment on worker identity, seller management, decline, or post-decline assignment, this supplement controls. A conflicting old role table or endpoint policy is superseded; it must not be implemented by reference to the old text. `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` controls the narrow Store Hub-versus-legacy technical derivation for business identity and preserves the closed Outcome B safeguards. The original I-01–I-32 issue ledger and historical completion/authorization records are preserved as issued and are not rewritten by this supplement.

## 2. Identity and account lifecycle contract

### Delivery Worker

- A worker is invited for a specific verified business by an authorized Seller Employee.
- The account uses the existing TrustNest identity/security stack; use a business-scoped Delivery Worker relationship and Delivery-only authorization context, not a global role claim as business authority.
- Invitation state: `PENDING`, `ACCEPTED/ACTIVE`, `EXPIRED`, `SUSPENDED`, or `REVOKED`. Only active verified relationships may receive a new assignment or execute.
- The invitee sets credentials through the approved identity flow. The inviter never sets, sees, or transmits the password.
- Verify at least one contact method required for account recovery and seller follow-up. The server owns its verification status and binds the worker's verified contact to decline records.
- Suspension/revocation blocks new offers and worker commands immediately. Existing accepted/in-progress work remains auditable and requires a governed Seller Employee disposition; it is not silently erased.
- A user associated with multiple businesses must select an authorized context; every query and mutation is scoped and revalidated. Browser-selected context is not authority.

### Seller Employee prerequisite

Seller Employee authority is a server-verified active relationship with the business. Its registration, verified-business search, and employment-proof process is outside this Delivery design and deferred. Current `business_memberships` or a legacy OWNER/MANAGER/STAFF value is not assumed to prove the new Seller Employee relationship. Until the separate approved system flow provides an authoritative relationship, Seller Employee Delivery management fails closed.

### Capability gate

The prior per-seller-user `delivery_capabilities` model does not grant Delivery Worker authority under the amended architecture. A business-scoped active worker relationship plus an eligible current assignment is the identity/assignment chain. The `CAPABILITY_MANAGEMENT` runtime gate remains CLOSED and must fail closed for worker invitation/activation and associated management until its revised gate criteria are independently specified, implemented, and verified. No existing data or code is deleted or repurposed by this design.

## 3. Authorization predicates and operation matrix

Keep execution and management authority separate. The old Owner/Manager/Staff predicates and capability-owner rule are superseded for this Delivery Worker model.

| Operation | Required authority | Additional condition |
|---|---|---|
| Invite, suspend, or revoke a worker | Seller Employee Management Predicate | Active verified business relationship; same business; management gate open |
| Read business task queue/details and worker roster | Seller Employee Management Predicate | Task/worker belongs to active business context |
| Assign/reassign a task | Seller Employee Management Predicate | Existing eligible task, active eligible worker from same business; no new task |
| Read worker offer | Delivery Worker Assignment-Response Predicate | Active worker relationship; own current `ASSIGNED` offer; limited offer projection |
| Accept/decline own offer | Delivery Worker Assignment-Response Predicate | Own current offer, valid versions/idempotency; acceptance does not grant execution until state is accepted |
| Start, execution outcome, execution retry, completion | Assigned Actor Task Execution Predicate | Active worker relationship, own current accepted assignment, eligible task state, relevant gate OPEN |
| Governed return, cancellation, management retry, disposition | Seller Employee Management Predicate or existing governed intervention authority where applicable | Explicit operation-specific policy, same-business scope, relevant gate/state, audit; does not grant worker execution |
| Buyer QR, escrow/payment, dispute, global order-state mutation | Never granted by Delivery Worker or Seller Employee status | Existing separate authorities and Application Transition Boundary remain controlling |

The Seller Employee-to-business predicate must not be implemented by treating an old Owner/Manager/Staff label as an alias. The precise trusted relationship source must be supplied by the deferred seller architecture before management routes can become available.

## 4. Task and assignment lifecycle

- Governed task creation and task uniqueness remain unchanged.
- Seller Employee chooses one eligible worker for an existing task. No worker self-claim or unassigned pool is added.
- Worker response is allowed only for the worker's own current offer. Decline requires a non-empty bounded reason and uses authenticated worker identity/contact.
- On decline, close the assignment as `DECLINED`, retain its history and audit, leave the task `NOT_STARTED`, create no attempt, and make the task visible in the Seller Employee's same-business needs-assignment queue.
- Seller Employee may create a successor assignment for another eligible worker under existing task/assignment lock order, idempotency, version-fencing, authorization, and audit requirements. The prior assignment remains immutable history; the same task is retained; only one active primary assignment is allowed.
- No automatic dispatch ordering, timeout, broadcast, or first-worker-to-claim behavior is specified or permitted by this design.
- Failed execution/retry semantics otherwise remain as specified in the original package. Retry does not create a task; retry initiation does not create an attempt or assignment unless an independently specified reassignment operation requires it.

## 5. Decline contact and privacy contract

The decline request supplies the reason and required command/version/idempotency fields. It does not accept an arbitrary phone/email as proof of identity. The service binds the actor's verified contact record (or a contact newly verified through the approved account flow) to the decline event. Seller Employees with same-business management authority can retrieve it for follow-up. Other businesses, workers, buyers, and general logs cannot.

The worker projection remains assignment-scoped and minimized. No raw buyer phone/email is exposed; no masked value may be represented as a call/relay function. Contact relay, if later wanted, is a separate design and authorization decision.

## 6. API and UI contract deltas

The prior endpoint names are not proof of the amended authorization. Job 2.12+ implementation must map each operation to server-enforced account/relationship checks; no client-only guard counts.

| Surface | Required behavior under this supplement | Current-state note |
|---|---|---|
| Seller Portal — worker roster/invite | List same-business workers, invite, show pending/active/suspended/revoked state, suspend/revoke under Seller Employee authority | New authority/session contract not established by prior Job 2.11 API policy |
| Seller Portal — task queue/detail/assignment | Business tasks only; assign/reassign to same-business active eligible Delivery Worker; show decline history/contact to authorized Seller Employees | Existing Owner/Manager policies are superseded; code must be reconciled |
| Delivery Portal — sign-in/context | Worker-specific experience using approved shared identity stack; worker-only access and explicit eligible business context | Existing seller sign-in is not proof of Delivery Worker authentication |
| Delivery Portal — offers/tasks | Only worker's own offers and accepted work; minimum destination/item projection | Verify every route's projection and cross-business denial |
| Delivery Portal — decline | Require reason, associate server-verified worker contact, preserve task and assignment history | Prior reason-only route contract is incomplete for this design |
| Delivery Portal — retry | No visible active worker retry until an authorized HTTP route and gate/policy are specified | Existing internal function alone is not a public API |

## 7. Preserved contracts and gates

Retain all unaffected Job 2.10/2.11 rules: one internal task creator; Outcome B's server-derived, immutable, historically authoritative business-identity safeguards, with the Store Hub/legacy source split defined by `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`; task/order-state authority separation; four-writer model; no fifth successful-delivery writer; application transition boundary; execution-vs-management separation; lock order; reservation-first idempotency and fencing; audit and optimistic versions; evidence kinds and limits; historical unresolved identity remains blocked; and the canonical runtime gate IDs.

All five runtime gates remain CLOSED. `CAPABILITY_MANAGEMENT` must be re-evaluated against the amended worker-account authority before it can open. No documentation, account design, local route, or test opens a gate. Job 2.18 and hosted runtime verification remain separate evidence boundaries.

## 8. Requirement-to-plan coverage additions

The Implementation Plan must add coverage for:

1. business-scoped worker relation, invitation-token security, acceptance, verified contact, session scope/revocation, and account-state transitions;
2. an authoritative Seller Employee-to-business identity dependency and explicit fail-closed behavior while unavailable;
3. Seller Employee-only Delivery management checks, without Owner/Manager/Staff aliases;
4. same-business worker eligibility, assignment projection, decline reason/contact binding, and contact privacy;
5. decline-to-needs-assignment behavior and seller-managed successor assignment with the same-task invariant;
6. concurrency races between decline, reassignment, suspension/revocation, execution, and duplicate commands;
7. role-boundary tests proving workers cannot see/manage other workers and Seller Employees cannot execute solely by management authority;
8. closed-gate enforcement and no claim of production behavior; and
9. UI states for pending invite, unavailable business context, no assignments, decline, needs reassignment, no eligible workers, stale assignment, revoked session, and gated actions.

These are requirements for a future implementation plan and verification. They are not claims that a route, table, test, or runtime behavior already exists.

## 9. Job status and next verification

This supplement reconciles the changed architecture direction but does not satisfy the existing Job 2.11 completion-verification or implementation-authorization records. The old completion report and authorization remain historical evidence for the prior package. Before implementation, perform a new package-wide Job 2.11 completion verification that examines this supplement together with the active specification/plan and current repository, resolves every contradictory old policy, preserves the original I-01–I-32 ledger IDs/dispositions, and records all implementation gaps as planned/unknown rather than implemented.

The package-wide verification was performed on 2026-09-27 and is recorded in `Job_2.11_Delivery_Worker_Package_Completion_Verification.md`. Its result is **BLOCKED**, so the requirements below remain unmet.

Until that verification passes and an applicable implementation authorization is recorded within the frozen roadmap, the changed account, authorization, schema, API, redistribution, and UI behavior is not authorized for implementation.
