# Delivery Worker Portal — Post-Closure Scope Decision Proposal

**Status:** Historical scope approval for the earlier Seller Employee authority-provider design. Superseded for current planning by `Store_Hub_and_Workforce_Architecture_Revision.md`; do not use the former Stage A/B PASS to authorize implementation of the revised Store Hub architecture.  
**Date:** 2026-09-27  
**Related verification:** `Job_2.11_Delivery_Worker_Package_Completion_Verification.md` — BLOCKED.  
**Roadmap:** The Master Job Roadmap stays FROZEN and unchanged. This proposal creates no Job 2.20, changes no job number/boundary, and does not reopen completed Job reports.

## 1. Recommended decision

Approve one bounded **post-closure Delivery Worker change package** to implement the amended Seller Employee / Delivery Worker design described in:

- `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md`
- `Job_2.11_Delivery_Worker_Architecture_and_Implementation_Supplement.md`

Treat the work as a direct, user-authorized change request outside the completed Job 2.12–2.19 sequence. Keep the frozen roadmap as the historical delivery progression; do not claim that the old Job 2.12 authorization applies. Before code begins, approve this scope and its plan explicitly, then record that approval in a separate change-control record. This proposal itself grants no authority.

This is the only recommended route because the worker-account redesign crosses identity, authorization, schema, APIs, Seller Portal management, worker UI, and runtime verification, while all frozen implementation/verification Jobs are already recorded complete under the previous seller-user architecture.

## 2. Proposed scope

### Included

- Business-scoped Delivery Worker invitation and account lifecycle using the existing TrustNest identity/security stack.
- Delivery-only session/authorization context; the worker receives no Seller Portal access by implication.
- Seller Employee Delivery management: worker roster/invitation lifecycle, same-business task visibility, assignment and reassignment, and decline follow-up.
- Worker-only offer/task views, acceptance, decline with required reason and server-bound verified worker contact, task start, allowed outcomes, and supported evidence flow.
- After decline, return the same task to the same-business Seller Employee needs-assignment queue for manual assignment to another eligible worker. Preserve assignment history and one active primary assignment. No broadcast, automatic dispatch, or worker self-claim.
- Server-side privacy, business isolation, authorization, audit, idempotency, expected-version, concurrency, and revocation controls for the new relationships and commands.
- Contract adaptation for `CAPABILITY_MANAGEMENT` while retaining its canonical ID and CLOSED state until a separate verification/authorization decision.

### Excluded

- Redesigning Seller Portal access or permissions for dashboard, products, orders, escrow, customers, messages, analytics, settings, or other non-Delivery modules.
- Designing or implementing the separate Seller Employee registration, verified-business search, and employment-proof workflow in this change package. Its trusted relationship is a hard integration prerequisite; no Owner/Manager/Staff fallback is allowed.
- Public task creation, worker self-assignment, automatic/broadcast dispatch, buyer QR authority, escrow/payment, dispute authority, direct global order-state writes, or another delivery-success writer.
- Opening runtime gates, production database changes, or deployment. Those require their own explicit evidence and authorization.

## 3. Preserved constraints

The approved change must preserve:

- Frozen roadmap numbering, boundaries, dependencies, and Job 2.12–2.19 historical reports.
- `createTaskForObligation()` as the single internal governed task-creation authority; `(order_id, obligation_key)` uniqueness and `standard_delivery`.
- Outcome B immutable business identity and fail-closed treatment of unresolved historical orders.
- Order State Service ownership and Application Transition Boundary use for cross-domain transitions.
- Four-writer model A/B/C plus one future Delivery writer D; no fifth successful-completion authority.
- Separate buyer QR, escrow/payment, and dispute authority.
- Task → active Assignment(s) → Order lock order, subject-scoped reservation-first idempotency, owner/version fencing, transactional audit, expected versions, and evidence limits.
- All five canonical runtime gates remain CLOSED unless and until each is separately verified and authorized.

## 4. Hard dependencies and stop conditions

1. **Seller Employee authority source:** The separate Seller Portal architecture must provide a server-verifiable active Seller Employee-to-business relationship. Existing OWNER/MANAGER/STAFF memberships and seller invitations are not silently treated as that authority. Until this prerequisite exists, Seller Employee management APIs remain unavailable and fail closed.
2. **Authentication boundary:** Confirm the current cookie/session and CORS behavior supports the Delivery host, account recovery, session revocation, and context isolation without introducing a second credential store.
3. **Capability gate:** Define which worker lifecycle actions are controlled by `CAPABILITY_MANAGEMENT`; implement them fail-closed while the gate is CLOSED. Do not rename or open the gate in this scope proposal.
4. **Existing worktree changes:** Before implementation, inventory and preserve current modified/untracked source and UI files. Do not overwrite them or assume they implement this design.
5. Stop if a required contract would change order state, QR, escrow, dispute, task creation, a closed Job 2.10 invariant, or the writer model beyond this approved scope.

## 5. Complete proposed execution plan

Each stage ends with recorded evidence and a PASS/BLOCKED decision. A later stage cannot begin if its prerequisite fails.

### Stage A — Scope approval and implementation baseline

- Obtain explicit approval of this bounded post-closure scope and record its authorization separately from the old Job 2.12 authorization.
- Capture current Git/worktree status and exact base revision; list and preserve all existing dirty and untracked work.
- Inventory active routes, services, schema, UI entry points, authentication/session behavior, current Delivery gates, and all `DELIVERED` writers.
- Acceptance: approved scope record exists; baseline and protected changes are recorded; no conflict with frozen roadmap invariants is hidden.

### Stage B — Technical contract completion

- Define the worker/business relationship schema and lifecycle, invitation hash/expiry/replay behavior, verified contact fields, session claims/cookies, logout/revocation, and multi-business context behavior.
- Define Seller Employee authorization as a dependency on the trusted employee/business relationship source; explicitly specify fail-closed behavior until it exists.
- Specify management and worker API DTOs, response projections, validation bounds, errors, audit events, idempotency scope, expected versions, locks, and transaction boundaries.
- Specify the decline/contact record and same-task manual reassignment transition, including concurrent decline/reassignment/revocation behavior.
- Specify how the closed capability gate applies to each worker invite/activate/suspend/revoke operation.
- Acceptance: one reviewed technical contract covers database, services, routes, UI behavior, audit/security, and test evidence; no old role matrix remains authoritative for Delivery.

### Stage C — Worker identity and authorization foundation

- Add only the approved additive persistence and repository support for a business-scoped worker relationship and invitations.
- Implement invitation issuance/acceptance with high-entropy one-time tokens stored hashed, expiry, email/contact verification, safe retry, and audit.
- Reuse the current identity provider and establish a worker-only Delivery authorization context; do not grant seller-wide capabilities.
- Enforce worker status, business scope, current assignment ownership, task state, gate state, and session revocation server-side.
- Acceptance: integration verification covers invitation expiry/replay/identity mismatch, account status, session revocation, cross-business denial, and fail-closed employee authority dependency.

### Stage D — Seller Employee Delivery management and assignment lifecycle

- Implement the Seller Employee management adapter only after Stage B's authority contract exists; never map OWNER/MANAGER/STAFF to Seller Employee implicitly.
- Add business-scoped worker roster and invite-state projections, and same-business task and assignment views.
- Allow Seller Employees to assign eligible workers and manually reassign tasks returned to the needs-assignment queue after a decline.
- Preserve the same task, immutable assignment history, one active primary assignment, lock order, idempotency, expected-version checks, and transactional audit.
- Acceptance: authorized employee sees only their business; a worker cannot manage; unauthorized/missing employee identity fails closed; concurrent commands cannot create parallel active assignments.

### Stage E — Delivery Worker portal and execution integration

- Implement the separate worker login/navigation and assigned-offer/task queue using the approved session context.
- Show only minimum destination/instruction/item data needed for delivery; do not expose raw buyer contact, payment, escrow, QR, or other workers' data.
- Provide accept/decline; require decline reason; bind verified worker contact server-side and show it only to authorized same-business Seller Employees.
- Reuse existing server-authoritative start/outcome/evidence operations only after they authorize the new worker relationship. Hide or disable any completion/retry action whose route/policy/gate is unavailable.
- Acceptance: worker sees only own assignments; no self-assignment; decline preserves task and returns it to seller queue; stale state, closed gates, revoked relationship, and missing business identity have clear fail-closed states.

### Stage F — Integration, security, and concurrency verification

- Run targeted unit/API/PostgreSQL verification for account lifecycle, business isolation, management/execution separation, contact privacy, decline, successor reassignment, idempotency replay/fencing, revocation races, and existing task/order/writer invariants.
- Verify A/B/C remain protected and no fifth writer or public task-creation surface was introduced.
- Review UI accessibility and mobile worker flows, including pending invite, empty queue, no eligible workers, failed connectivity, expired session, and stale assignment.
- Acceptance: no material FAIL/UNKNOWN/BLOCKED item is represented as PASS; required database tests use a disposable database; hosted state is not inferred from local tests.

### Stage G — Runtime and release authorization

- Re-evaluate each canonical gate against the changed account/authorization design. Keep every gate CLOSED unless its own criteria pass.
- Obtain separate explicit authorization before changing hosted data, opening a gate, or deploying.
- Acceptance: gate-by-gate evidence, limitations, and authorization are recorded; deployment is independently approved and verifiable.

## 6. Approval statement

The following statement is proposed for the project owner to approve or revise:

> I approve a bounded post-closure change package for the Delivery Worker Portal and Seller Employee Delivery management as defined in this proposal. This approval does not alter the frozen Master Job Roadmap, create a new Job number, reopen or rewrite historical Job 2.12–2.19 completion records, authorize the deferred Seller Portal-wide employee-registration redesign, open any runtime gate, or authorize production deployment. Implementation may begin only after Stage A is recorded and Stage B's technical contract passes review. Seller Employee management must remain fail-closed until its separately approved authoritative business relationship exists.

The user approved this bounded scope on 2026-09-27. That historical approval is recorded in `Delivery_Worker_Stage_A_Scope_Approval_and_Baseline.md`. Subsequent Store Hub and workforce decisions supersede the scope exclusions and entry path above for current planning; use `Store_Hub_and_Workforce_Architecture_Revision.md` as the current planning record. No implementation or deployment is authorized by that later planning revision alone.
