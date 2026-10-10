# Job 2.10 — Delivery Role Boundary Amendment (Draft)

**Status:** Historical draft, superseded by `Job_2.10_Delivery_Worker_and_Seller_Employee_Architecture_Amendment.md`, which records the reconciled Delivery direction. Not implementation authorization. The Master Job Roadmap remains frozen and unchanged.

## 1. Purpose and scope

This draft captures a directed change to the Delivery actor model. It supersedes the Job 2.10 use of `OWNER`, `MANAGER`, and `STAFF` as Delivery operating roles and replaces it with two operational account categories:

- **Seller Employee** — the business-side Seller Portal actor who performs authorized seller operations, provisions Delivery Worker accounts, and assigns delivery work.
- **Delivery Worker** — the worker-side Delivery Portal actor who handles only delivery work assigned to them.

This amendment is limited to the Delivery architecture and its seller-side integration. It does not redesign the full Seller Portal, business registration, or employment-verification system. The user's proposed Seller Employee registration/search/employment-proof flow is explicitly deferred to a later Seller Portal architecture update because the current repository does not establish that flow.

## 2. User-directed decisions

1. The Seller Portal's business-side operational users are Seller Employees. Business Owners and Managers are not involved in Seller Portal activity under this model.
2. `OWNER`, `MANAGER`, and `STAFF` must not be used to decide who manages Delivery work or who executes a delivery.
3. A Seller Employee provisions a Delivery Worker account from the Seller Portal and assigns delivery tasks to eligible Delivery Workers.
4. A Delivery Worker can view and act only on their own assigned offers/tasks. They may accept or decline an offer; they may not assign work to themselves or others.
5. Declining requires a reason and the Delivery Worker's verified contact information. Contact details come from the authenticated worker's account, not arbitrary client-supplied identity data.
6. After a decline, the same task must become available for another eligible Delivery Worker. The declined assignment and reason remain in history; the task is not recreated.
7. The business Owner may remain in legal or registration records when required, but has no Seller Portal operational authority under this direction.

## 3. Proposed authority model

| Actor | Delivery authority | Explicit boundary |
|---|---|---|
| Seller Employee | Manage business Delivery work; provision or maintain Delivery Worker accounts; assign/reassign a task to an eligible worker | No authority over another business; being a Seller Employee does not itself permit worker execution |
| Delivery Worker | Read own current offer/task; accept or decline own offer; start and report allowed outcomes for own valid assignment | No seller-wide task list, account provisioning, assignment, self-assignment, catalog/inventory, QR, payment, escrow, or dispute authority |
| Business Owner / Manager / Staff labels | No Delivery authority is derived from these labels | These labels must not be used as the Delivery permission model |

Fine-grained grants among Seller Employees are not settled by this draft. The user has established Seller Employee as the seller-side actor; before implementation, decide whether every active Seller Employee may provision workers and assign work or whether those actions are explicitly granted to selected Seller Employees. Do not use Owner/Manager/Staff as a shortcut for that decision.

## 4. Delivery Worker account boundary

- The Seller Employee initiates account provisioning for one registered business.
- The Delivery Worker completes secure account activation and verifies their own contact details; the Seller Employee never sets or sees the worker's password.
- The account is business-scoped. A worker's access to another business requires a separate explicit relationship and authorization.
- The account/session must be restricted to the Delivery Portal and worker APIs. An invitation must not silently create a general Seller Portal membership.
- An invited, unverified, suspended, expired, or revoked worker is not eligible for a new assignment.
- The technical identity choice (new global `users.role` versus a business-scoped worker relationship and Delivery session scope) remains an implementation design decision. The permission boundary must be business-scoped either way.
- Account invitation must not silently bypass or open `CAPABILITY_MANAGEMENT`. The relationship between worker activation and the existing Delivery Capability/gate must be resolved before implementation.

## 5. Decline and redistribution contract

1. The assigned worker submits a mandatory decline reason. The server associates the worker's verified contact information with the decline and restricts its display to authorized Seller Employees who need it for follow-up.
2. Decline changes the assignment history, not the task's identity. The task remains `NOT_STARTED`; no execution attempt or global order-state transition is created by the decline.
3. The same task becomes eligible to be offered to another eligible Delivery Worker. Each actor and offer outcome remains auditable. No new task is created.
4. The current Job 2.10 baseline allows one active primary assignment per task and does not authorize worker self-claim. Recommended behavior is a server-controlled, one-worker-at-a-time offer sequence. If there are no eligible workers or offers are exhausted, the task returns to an authorized Seller Employee's attention queue.
5. A broadcast offer or an open pool where a worker claims an unassigned task is not approved by this draft. It would require a separate decision on multi-offer concurrency and would revise the no-self-assignment boundary.

## 6. Preserved Delivery boundaries

This role amendment does not change:

- the single governed task creation authority `createTaskForObligation()`;
- task uniqueness on `(order_id, obligation_key)` and the `standard_delivery` obligation key;
- the canonical `pickup_request` trigger;
- Delivery Service ownership of task, assignment, attempt, execution audit, idempotency, and evidence lifecycle;
- Order State Service ownership of global order state and the Application Transition Boundary for cross-domain transitions;
- separate buyer QR, escrow/payment, dispute, and external-provider authorities;
- canonical lock order, idempotency reservation/fencing, task lifecycle, or evidence limits;
- the frozen roadmap's numbering and Job 2.12–2.19 boundaries; or
- the CLOSED state of all five runtime gates.

Documentation must continue to distinguish intended design from repository implementation. This draft does not establish that Seller Employee verification, Delivery Worker account provisioning, contact attachment on decline, or automatic redispatch exists in code or production.

## 7. Deferred Seller Portal architecture dependency

The user described a future flow in which a business first completes registration and verification and is saved in TrustNest; a Seller Employee then uses a seller registration portal to find that verified business and submit information proving employment. That flow is not established by the current Seller Portal implementation.

The Delivery work may depend on an already-active, verified Seller Employee/business relationship, but it must not design or implement the broader employee registration and verification system in this amendment. That work remains deferred as a separate Seller Portal architecture update.

## 8. Items to resolve before this amendment can authorize implementation

1. Finalize how Seller Employee accounts are initially established for a verified shop; use the future Seller Portal architecture work for the user-described employment-verification flow.
2. Decide which Seller Employees may provision Delivery Worker accounts and assign/reassign tasks.
3. Select the Delivery identity/session implementation while preserving the business-scoped authorization boundary.
4. Define required verified worker contact fields and which Seller Employees may view them after a decline.
5. Approve the sequential redistribution algorithm, eligibility rules, offer expiry, notification behavior, and exhausted-pool handling.
6. Reconcile worker activation with `CAPABILITY_MANAGEMENT` and any other closed runtime gates; do not open gates as part of this documentation draft.
7. Reconcile all active Job 2.10/2.11 specifications and reports so they consistently distinguish this proposed amendment from the historical closed record.

**Draft conclusion:** This document records the requested Delivery role direction and preserves the frozen roadmap. It is a controlled architecture amendment draft, not a completed Job 2.10 re-verification, implementation authorization, or claim of implemented functionality.
