# Delivery Worker Portal Blueprint

**Status:** Historical design reference for the prior Seller Employee model. Current workforce planning is controlled by `Store_Hub_and_Workforce_Architecture_Revision.md`; this blueprint is superseded where Seller Employee / Seller Portal assumptions conflict. It does not authorize implementation, change the frozen roadmap, or open runtime gates.

## 1. Purpose and product boundary

Create a mobile-first worker portal at `delivery.trustnest.me` for Delivery Workers who deliver orders on behalf of a registered business. The portal is a focused work surface for a worker to see and execute only delivery work assigned to that worker.

For Delivery features, a Seller Employee uses the Seller Portal to provision Delivery Worker accounts and assign or reassign delivery work. Business Owners, Managers, and Staff are not the Delivery role model under the new direction. This Delivery design says nothing about permissions for non-Delivery Seller Portal modules; broader Seller Portal architecture work is deferred.

The Delivery Portal should reuse TrustNest's approved identity and security infrastructure, with a Delivery-only authorization context and no Seller Portal access for a Delivery Worker by implication. The exact identity/session implementation remains to be reconciled before implementation. Server-side authorization remains authoritative on every request.

### User-directed role boundary

The reconciled architecture uses two operational actors: **Seller Employee** for seller-side Delivery management and **Delivery Worker** for assigned-task execution. Owner, Manager, and Staff do not authorize these Delivery actions. See the controlling Job 2.10 amendment and Job 2.11 supplement.

The original refined Job 2.10 record assigns Delivery operations to seller users and Owners/Managers. That is the historical decision and is superseded for the Delivery Worker design by the controlling Job 2.10 amendment and Job 2.11 supplement. The future Seller Portal-wide employee-only architecture remains deferred. This blueprint is not implementation authorization.

## 2. Actors and permission boundary

| Actor | Proposed portal access | Permitted work | Excluded authority |
|---|---|---|---|
| Seller Employee | Seller Portal Delivery workspace | Provision Delivery Worker accounts; view delivery tasks for their verified business; assign/reassign tasks to eligible workers | Executing a task merely because they are a Seller Employee; access to another business's Delivery work |
| Delivery Worker | Delivery Portal | View own offers and assigned tasks; accept or decline own offer; start assigned work; submit an allowed outcome and evidence; provide a decline reason and verified contact information | Self-assignment; assigning/reassigning others; business-wide task list; catalog/inventory management; raw buyer phone; buyer QR confirmation; order-state, payment, escrow, or dispute mutation |
| Business Owner | May remain in legal/registration records; no Delivery-specific authority | None for Delivery operations | Seller Employee and Delivery Worker operational actions |
| External provider courier | Separate provider boundary | Only provider-authorized work through the provider flow | Internal Delivery account or implicit business membership |
| Admin | Admin Desktop under Governed Model A | Governed intervention within existing scope | Routine worker execution or bypass of seller/business authorization |

### Access decision

The intended server-side Delivery Worker checks are:

- authenticated Delivery Worker account/session under the reconciled identity model;
- active, verified business relationship for the task's business;
- active, verified business;
- active Delivery Worker status and any separately approved authorization condition;
- assignment belongs to the authenticated Delivery Worker and is in the state required for that command;
- task and business are in an eligible state; and
- relevant runtime gate is open for any gated operation.

The Seller Employee management path separately requires an active, verified Seller Employee-to-business relationship and permission to perform the requested management action. The future Seller Employee registration/employment-verification flow that establishes that relationship is not part of this Delivery job and is not implemented in the current repository.

The browser's selected business, route guard, hidden controls, or account claims do not replace these server checks. If a worker is linked to multiple eligible businesses, every task query and mutation must be scoped and revalidated server-side.

## 3. Product surfaces

### Delivery Portal (`delivery.trustnest.me`)

Separate worker login and worker navigation. The experience is optimized for a phone, large touch targets, readable task status, short forms, and one primary action at a time. The app has no seller management navigation.

### Seller Portal

For Delivery features, it is the place where Seller Employees manage delivery tasks and worker accounts. This blueprint does not define access to other Seller Portal modules. It can link to the Delivery Portal login for workers, but does not turn a worker session into a seller management session.

The existing `/seller/delivery` workspace in the current checkout is not proof that the proposed Seller Employee authority model or Delivery Worker account/session model is implemented. Current local routes and services still use the earlier seller-user and Owner/Manager policy in places.

## 4. Worker screen and flow blueprint

1. **Delivery sign-in** — dedicated host and clear worker-facing identity. Reuse existing authentication/security services, but establish the approved Delivery account/session rules before implementation. Show account help and session-expiry errors without exposing whether a different user's account exists.
2. **Business context** — show only businesses explicitly linked to the active Delivery Worker account and eligible under the reconciled authorization policy. If there is one, enter it directly; if there are several, require an explicit selection. No eligible business produces a clear access-unavailable state with a support path.
3. **Assigned work queue** — show only assignments for the signed-in worker, grouped by actionable state (offer awaiting response, accepted/not started, in progress, failed/retry decision). Provide task reference, minimum delivery area/address preview, assigned time, and status. No search across a business's tasks and no unassigned task pool.
4. **Task detail and item manifest** — show only the order-scoped minimum needed to deliver: task/order reference, delivery address, buyer display name if required, conditional masked/relay contact action, limited read-only item summary/quantities, and filtered delivery instructions. The manifest is not an inventory or product-management surface. No raw customer phone, email, payment, or unrelated order data.
5. **Accept or decline** — show for a valid assigned offer. Decline requires a reason and associates the authenticated worker's verified contact information. The worker cannot select themselves or change the assignment target.
6. **Start delivery** — show for an accepted assignment and eligible `NOT_STARTED` task. Confirm the task reference and destination before the irreversible start action. Use the server command's expected task/assignment versions and idempotency fields.
7. **Record outcome** — for an in-progress task, allow only server-supported outcomes and required reason fields. Failed attempt, return, and cancellation are distinct states. Do not present successful completion as available while `DELIVERY_COMPLETION` is closed.
8. **Retry / next action** — when task state is `FAILED`, show an explanatory unavailable state unless an authorized retry route and policy are available. A retry keeps the same task; the existing internal operation does not create a new assignment or attempt at initiation. New attempt creation happens only on subsequent execution. A worker must not see a retry control that calls a nonexistent public endpoint; show the approved Seller Employee support path instead.
9. **Evidence capture** — attach evidence to the active attempt/outcome. Explain accepted evidence types, limits, upload progress, and retryable upload errors. Do not claim long-term retention or deletion behavior while its runtime gate is closed.
10. **Finished / unavailable states** — display server-confirmed task state, not locally inferred success. Closed gates, revoked business relationship/worker authorization, stale assignment, expired session, and connectivity failures each have explicit recovery messaging.

No offline execution, GPS tracking, route optimization, native app, or location collection is included in this blueprint.

## 5. Seller management flow

For Delivery only, the Seller Portal provides a business-scoped task list and task detail to an authorized Seller Employee. Management screens may:

- see task state and assignment history for their business;
- choose an eligible worker and propose/activate an assignment;
- revoke, cancel, or reassign through governed server operations;
- see whether the task is awaiting worker response, accepted, in progress, failed, completed, returned, or cancelled; and
- provision Delivery Worker accounts through the separately authorized account lifecycle;
- reassign a declined task to another eligible Delivery Worker while preserving the same task and assignment history.

The existing Job 2.10 record and local source use Owner/Manager seller-management checks. Those checks do not implement the user-directed Seller Employee policy. Any relationship between worker account activation and `CAPABILITY_MANAGEMENT` must be resolved without opening that gate as part of this documentation work.

## 6. Task and assignment states

Task lifecycle and assignment lifecycle are separate. The worker UI must label each separately and render only actions that match both current states.

| Domain | States relevant to the portal | Worker-facing meaning |
|---|---|---|
| Assignment | `PROPOSED`, `ASSIGNED`, `ACCEPTED`, `DECLINED`, `REVOKED`, `REASSIGNED`, `CANCELLED`, `CLOSED` | An offer can be accepted or declined; only the currently accepted assignment authorizes execution |
| Task | `NOT_STARTED`, `IN_PROGRESS`, `FAILED`, `COMPLETED`, `RETURNED`, `CANCELLED` | `FAILED` is an attempt outcome and does not automatically end the obligation; retry, return, and cancellation are distinct next paths |
| Attempt | Created during execution; outcome may be success/failure/return/cancellation as supported by the domain | Evidence and outcome are attached to the relevant attempt; the worker cannot rewrite prior history |

The existing Job 2.10 task and assignment lifecycle remains the source for state semantics while the role amendment is reconciled. The UI must not infer that assignment acceptance completes a task, or that a failed attempt destroys it.

## 7. Data visibility and privacy

The worker receives an assignment-scoped projection, not the general order or seller record. The projection should contain only what is needed for the active delivery: task reference, delivery address, minimum buyer name, limited item summary and quantities, conditional masked/relay contact, minimum seller identity, and filtered delivery instructions.

Explicitly excluded from worker responses and client storage:

- raw buyer phone number or email;
- payment credentials, payment details, escrow, wallet, or settlement data;
- unrelated order history or other workers' assignments;
- product/catalog editing fields, inventory controls, seller-wide reporting, and capability controls;
- QR confirmation authority and dispute controls.

**Repository reconciliation:** The assigned-task API now returns only the final four digits of a sufficiently long phone value as a masked display field; the raw phone is not selected into the result or returned to the client. No calling or messaging relay exists, and the masked suffix is not an actionable contact method. The item projection remains limited to product name and quantity. This documents local source behavior; it does not prove hosted deployment.

## 8. API and backend reconciliation

The routes below are found in the current checkout at `backend/src/routes/deliveryTask.routes.cjs` and `backend/src/routes/deliveryCapability.routes.cjs`. “Exists” means a local route/service is present; it does not establish production deployment or that a proposed policy is enforced.

| Screen/operation | Current API or service evidence | Blueprint disposition |
|---|---|---|
| Worker assigned queue | `GET /api/delivery/assignments`, `GET /api/delivery/tasks` | Route exists. Verify its returned projection is strictly assignment-scoped and excludes prohibited PII before UI integration. |
| Assignment offer detail | `GET /api/delivery/assignments/:assignmentId` | Route exists; confirm projection and cross-business denial behavior during implementation verification. |
| Accept / decline / start | `POST /api/delivery/tasks/:taskId/accept`, `/decline`, `/start` | Routes exist. Current authorization is based on the earlier seller-user model; Delivery Worker account authorization and decline contact attachment are not established. |
| Outcome and evidence upload | `POST /api/delivery/tasks/:taskId/outcome` | Route exists. Outcome contract, attempt binding, evidence gates, and accepted upload behavior must remain server-authoritative. |
| Delivery completion | `POST /api/delivery/tasks/:taskId/complete` | Route exists, but successful completion is unavailable while `DELIVERY_COMPLETION` is closed. Never show a usable success action under the closed gate. |
| Worker retry | `DeliveryTaskService.retryFailedDeliveryTask(...)` internal operation | No corresponding worker retry HTTP route was found. Define and authorize an API only after policy and gate review; until then show retry as unavailable or direct the worker to the manager. |
| Seller task queue/detail | `GET /api/seller/delivery/tasks`, `GET /api/seller/delivery/tasks/:taskId` | Routes exist. Current local service authorization uses the earlier Owner/Manager policy, not the Seller Employee policy in this blueprint. |
| Assignment management | `POST /api/seller/delivery/tasks/:taskId/assignments`, assignment activate/revoke/cancel, and task reassign routes | Routes exist under seller business middleware. Current role checks conflict with the user-directed amendment; redispatch after decline is not established. |
| Capability management | Seller capability list/grant/suspend/restore/revoke routes | Existing service is gated and Owner-only. That mapping conflicts with this target and must be reconciled; capability changes remain unavailable while the gate is closed. |
| Delivery login/session | Existing `/api/auth/login` and seller authentication flow | No dedicated Delivery Worker account/session policy was found. Reconcile worker account invitation, login, session refresh, logout, recovery, CORS/cookies, and middleware before implementation. Reuse approved identity/security services; do not create an unreviewed second credential store. |
| Masked/relay contact and manifest projection | `GET /api/delivery/tasks` returns a masked phone suffix plus the minimized item list | Masked-only phone projection is present in local source. A private contact relay is not implemented or available; never substitute a raw phone number. |

### Domain boundaries to preserve

- Keep exactly one internal governed task-creation operation, `createTaskForObligation()`. Do not add a public task-creation endpoint or let a worker create or self-assign tasks.
- Preserve task uniqueness on `(order_id, obligation_key)` and canonical `standard_delivery` obligation key.
- Preserve pickup initiation through `POST /api/admin/orders/:id/logistics` with `action=pickup_request`; `shipping_label` is not the task-creation trigger.
- Delivery Service owns task, assignment, attempt, execution state, execution audit, delivery-specific idempotency, and evidence lifecycle.
- Order State Service remains the sole owner of global order state. Cross-domain transitions use the Application Transition Boundary.
- Buyer QR, escrow/payment, and dispute authorities remain separate.

## 9. Evidence behavior

The current evidence service/schema contract supports `PHOTO`, `SIGNATURE_REFERENCE`, and `NOTE`, with at most 10 evidence items per attempt, 10 MiB per object, a 1,024-character NOTE limit, JPEG/PNG/PDF file content types, and 25 MiB aggregate payload. The upload endpoint accepts up to 10 files and validates the manifest through the evidence service.

The worker flow must show per-file progress and validation failures, preserve the user's unsent note on retry where safe, and avoid presenting an upload as committed until the server confirms it. Evidence is associated to a task attempt and audit trail. The `EVIDENCE_RETENTION` gate is closed; metadata and stored evidence do not prove a retention worker, legal-hold enforcement, disposition, or deletion is available.

## 10. Runtime gates and unavailable functions

The Job 2.18 report records these five gates as **CLOSED in the examined local runtime**. It does not establish hosted or production state. This blueprint does not open or change gates.

| Gate | Worker/business-visible consequence while closed |
|---|---|
| `CAPABILITY_MANAGEMENT` | Worker invitation/activation and associated management must fail closed while the gate remains closed; the amended gate criteria require separate implementation and verification. |
| `DELIVERY_COMPLETION` | Successful delivery completion / order transition is unavailable. Do not expose an enabled “Delivered” success flow. |
| `MULTI_SELLER_DELIVERY` | Multi-business delivery task creation remains rejected; merely changing the registry row would not implement support. |
| `EXTERNAL_PROVIDER_AUTHENTICATION` | External-provider assignment activation/execution remains unavailable. |
| `EVIDENCE_RETENTION` | Retention disposition/deletion execution is unavailable; do not promise retention completion or deletion timing. |

Other actions also remain unavailable unless their corresponding route, policy, and server-side verification exist, including worker retry over HTTP and the proposed Delivery-account login/session model.

## 11. Security and operational requirements for a future implementation

- Enforce the verified business relationship, business eligibility, Delivery Worker status, assignment ownership, task state, expected versions, and gate state on the server for every command.
- Keep assignment response authority separate from execution authority, and execution separate from seller management authority.
- Use existing idempotency, audit, fencing/version, and lock-order contracts for mutations. The UI must send required versions/keys and handle stale-state responses by refreshing from the server.
- Bind uploads to the authenticated actor, active task, current attempt, accepted MIME types, and size limits; reject unauthorized object access and avoid public evidence URLs.
- Do not persist buyer address/contact or evidence in browser storage beyond the minimum needed for the active session; use secure session cookies and the existing approved security stack after its Delivery-host behavior is designed.
- Log and audit server decisions without putting raw contact data or evidence content into application logs.
- Keep the UI fail-closed for missing policy, unresolved business context, closed gates, or incomplete projections.

## 12. Approval and implementation prerequisites

Before implementation is separately authorized:

1. Resolve the blockers in `Job_2.11_Delivery_Worker_Package_Completion_Verification.md` and repeat package-wide verification against the controlling Job 2.10 amendment and Job 2.11 supplement.
2. Supply the separately deferred authoritative Seller Employee/business relationship flow before enabling seller-side management.
3. Keep the account/session, decline-contact, and manual reassignment contracts aligned with the controlling supplement.
4. Treat the future Seller Employee registration/employment-verification system as a prerequisite supplied by a separate Seller Portal architecture update; do not design that wider system here.
5. Define a private relay only if functional worker-to-customer contact is separately required; the current masked suffix does not enable contact.
6. Define an authorized retry surface only after its policy review; worker UI must not imply a missing API exists.
7. Preserve task creation, order-state, buyer QR, escrow, dispute, audit, idempotency, lock, and evidence contracts, and keep all runtime gates closed until separately authorized and verified.

## 13. Repository sources checked

- `Delivery/Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md` — closed identity, role, assignment, lifecycle, data minimization, and domain boundaries.
- `Delivery/Job_2.18_Delivery_Runtime_Gate_Verification_Report.md` — local gate states, enforcement status, and environment limitations.
- `Delivery/Job_2.19_Delivery_Final_Verification_and_Closure_Report.md` — final closure evidence and remaining hosted/runtime boundaries.
- `backend/src/routes/auth.routes.cjs` and `backend/src/services/AuthService.cjs` — current authentication and seller identity pathways.
- `backend/src/routes/deliveryTask.routes.cjs` and `backend/src/services/DeliveryTaskService.cjs` — current actor, seller management, outcome, completion, and retry operations.
- `backend/src/services/DeliveryAuthorizationService.cjs` and `backend/src/services/DeliveryCapabilityService.cjs` — server-side actor and capability checks.
- `backend/src/routes/deliveryCapability.routes.cjs` — current capability API surface.
- `backend/src/services/DeliveryEvidenceService.cjs` and root `schema.sql` — evidence validation and persistence constraints.

**Verification boundary:** The Job 2.16–2.19 reports are historical records and were not amended or rerun for these local changes. The current checkout's front-end production build, targeted lint, backend syntax checks, and whitespace check passed. Backend integration tests and hosted/runtime verification were not run, so these checks do not establish database behavior or deployment.

**Blueprint conclusion:** This document records the reconciled Seller Employee/Delivery Worker target for Delivery features. Current local code still contains the earlier seller-user and Owner/Manager authorization in relevant paths; it does not implement the target worker account model or decline-contact behavior. The broader Seller Employee registration/employment-verification redesign remains deferred. This document does not establish deployment or runtime behavior, authorize implementation, or alter the frozen roadmap.
