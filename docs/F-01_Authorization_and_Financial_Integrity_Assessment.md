# F-01 — Authorization and Financial-Integrity Assessment

**Assessment date:** 2026-10-09  
**Repository baseline:** `main`, `98ff4568559c4fc9574e16db6193ae6550fd57c6`  
**Scope:** Documentation and read-only source inspection only  
**Decision status:** Containment pending; implementation not authorized  
**Deployed exposure:** UNKNOWN  
**Related record:** [Admin-Team Conflict Register and Remediation Plan](./ADMIN_TEAM_CONFLICT_REGISTER_AND_REMEDIATION_PLAN.md), F-01 and the P0 containment-decision section

## 1. Executive decision summary

**CONFIRMED — source:** `PATCH /api/admin/orders/:id/status` requires an active admin assignment, the assigned `orders` module, the `orders.update_status` permission, and the `FULFILLMENT_AND_LOGISTICS` team boundary. The canonical policy grants `orders.update_status` to both Fulfillment & Logistics team members and team leaders. The service accepts `HANDOVER_VERIFIED`, `COMPLETED`, `DISPUTED`, and `REFUNDED`; those targets cause release, freeze, or refund work, as applicable to the payment method and escrow state. The service does not enforce a second, transition-specific permission or lifecycle policy.

**CONFIRMED — client:** The Electron schema and typed API method exclude these four targets. The same contract explicitly says that exclusion is defense-in-depth and that the backend is the security boundary. It cannot prevent direct HTTP requests.

**UNKNOWN — deployed runtime:** No hosted route, runtime assignment, deployed build, database, order, escrow record, feature/configuration state, or production access log was inspected. The source path does not prove the endpoint is enabled, reachable, or exposed in a deployed environment. No production request or data access was performed.

**Decision:** Do not infer an approved policy or apply containment. An authorized incident/change decision-maker must be designated and record whether a bounded containment is necessary, with operational impact and reversal criteria. Application implementation remains separately unauthorized.

## 2. Repository baseline and preservation

Before source inspection, the repository root was confirmed as `C:\Users\Jeffrey Autentico\trust-nest`; branch `main`; HEAD `98ff4568559c4fc9574e16db6193ae6550fd57c6`; status `main...origin/main`. There were numerous pre-existing untracked documents and artifacts, including the related conflict register. They were not modified, moved, cleaned, reset, or stashed. No tracked changes were present at baseline.

No `AGENTS.md` was found in the repository. Governing/relevant documentation read:

- [Admin-Team Conflict Register and Remediation Plan](./ADMIN_TEAM_CONFLICT_REGISTER_AND_REMEDIATION_PLAN.md) — already untracked at baseline; F-01 is P0/CRITICAL, source CONFIRMED, deployed exposure UNKNOWN, containment decision not made, and implementation not authorized.
- [Final Master Job Roadmap](../TrustNest_Delivery_Final_Master_Job_Roadmap.md) — tracked roadmap records Job 2.11 in progress, implementation authorization closed, and runtime gates closed. This assessment does not open or advance those gates.
- [Admin Authorization Model](./Job_2.6.1_Admin_Authorization_Model.md) — finalized architecture specification with implementation authorization closed.
- [Admin Module & Role Architecture](./TrustNest_Admin_Module_Role_Architecture.md) — role architecture and operational/financial separation principle. Its dated historical implementation observations were not treated as current source evidence.

The new companion report preserves the pre-existing untracked register and other user work. No application source, test, schema, migration, database, configuration, deployment, permission, or runtime file was changed. No tests or builds were run.

## 3. Evidence and classification convention

- **CONFIRMED:** directly established by inspected repository source or governing documentation. This is not a claim of deployed behavior.
- **SUSPECTED:** credible concern whose material policy/runtime evidence remains unresolved.
- **UNKNOWN:** evidence was not available or not authorized.
- **NOT_REPRODUCED:** the investigated evidence did not reproduce a suspected behavior; not proof that it cannot happen.

Every status below identifies whether it is source evidence or runtime evidence. Source citations give the path, symbol, and line range observed.

## 4. Full request path and authorization boundary

### 4.1 Request path

1. `registerModularRoutes` composes a shared `EscrowService`, binds its release/freeze/refund methods into `routeDeps`, and registers order, escrow, buyer, dispute, and other routes. **CONFIRMED — source:** [`registerModularRoutes` and `createEscrowService`](../backend/src/bootstrap/registerRoutes.cjs#L39-L139).
2. `registerAdminOrderRoutes` registers `PATCH /api/admin/orders/:id/status` with middleware in this order: `auth`, `requireModuleAccess('orders')`, `requirePermissionCheck('orders.update_status', 'FULFILLMENT_AND_LOGISTICS')`, then `OrderController.updateAdminOrderStatus`. **CONFIRMED — source:** [`registerAdminOrderRoutes`](../backend/src/routes/order.routes.cjs#L35-L55).
3. `auth` requires a signed JWT in the Authorization header, verifies it, checks revocation and current user/session state, then sets `req.user`. The assignment middleware additionally rejects missing identities and non-admin `req.user.role`. **CONFIRMED — source:** [`auth`](../backend/middleware/auth.cjs#L54-L129); [`requireActiveAssignment`](../backend/middleware/auth.cjs#L344-L383).
4. The assignment loader reads an admin's current assignment, computes effective modules/permissions, and requires status `ACTIVE`. Module access requires `orders` in effective modules. Permission access requires the specified server-side team and membership in `req.effectivePermissions`. **CONFIRMED — source:** [`getActiveAdminAssignment`](../backend/middleware/auth.cjs#L307-L342), [`requireModuleAccess`](../backend/middleware/auth.cjs#L385-L399), and [`requirePermissionCheck`](../backend/middleware/auth.cjs#L401-L421).
5. `OrderController.updateAdminOrderStatus` passes the URL order ID, body `status`/`note`, authenticated user, IP, user agent, and request ID to `OrderService`. It then emits `order:updated` using the requested service result status. **CONFIRMED — source:** [`updateAdminOrderStatus`](../backend/src/controllers/OrderController.cjs#L21-L35).
6. `OrderService.updateAdminOrderStatus` validates only the target status allowlist (and a special `DELIVERED` correction reason/task rule), reads the order, updates its status, performs the corresponding escrow operation, writes tracking, and returns success. It contains no active-assignment, team, permission, or per-transition authorization call. **CONFIRMED — source:** [`ADMIN_ORDER_STATUSES` and `updateAdminOrderStatus`](../backend/src/services/OrderService.cjs#L3-L18) and [`updateAdminOrderStatus`](../backend/src/services/OrderService.cjs#L86-L151).

### 4.2 How `orders.update_status` is granted and evaluated

- **CONFIRMED — source:** `CANONICAL_POLICY.FULFILLMENT_AND_LOGISTICS.TEAM_MEMBER` and `.TEAM_LEADER` both list `orders.update_status`; the team owns the `orders` module. **Source:** [`CANONICAL_MODULES` and `CANONICAL_POLICY`](../backend/middleware/adminPolicy.cjs#L6-L53).
- **CONFIRMED — source:** effective permissions are the intersection of the stored assignment grants and canonical policy. Effective modules are the intersection of stored module assignments and canonical ownership. The route's module guard also requires the authenticated active admin assignment to have effective `orders` access. **Source:** [`computeEffectivePermissions` and `computeEffectiveModules`](../backend/middleware/adminPolicy.cjs#L194-L240), and auth middleware cited above.
- **CONFIRMED — source:** the governed `POST /api/admin/assignments` path requires `admin.assignment.manage` in Platform Governance, bounds requested modules/permissions through canonical policy, and inserts the active assignment. **Source:** [`registerAdminAssignmentRoutes`](../backend/src/routes/adminAssignment.routes.cjs#L21-L60) and assignment creation/grant normalization [`effectiveModules` / `effectivePermissions`](../backend/src/routes/adminAssignment.routes.cjs#L120-L174). This source does not establish which assignments currently exist in any deployed environment.
- **CONFIRMED — source:** service authorization is not repeated for these transitions. `ensureAdminRole` is accepted/stored by `OrderService` but is not invoked by `updateAdminOrderStatus`; `applicationTransitionBoundary` likewise is not consulted by that method. Do not treat the route guard as protection for direct internal calls to the service.
- **CONFIRMED — source:** Electron restricts status targets to `PROCESSING`, `SHIPPED`, `OUT_FOR_DELIVERY`, and `DELIVERED`; its comment labels this restriction defense-in-depth. **Source:** [`SAFE_ORDER_STATUSES` and request schema](../admin_electron/shared/ipc-contracts.ts#L641-L682), [`updateAdminOrderStatus`](../admin_electron/main/apiClient.ts#L621-L641), and IPC handler [`orders:updateStatus`](../admin_electron/main/ipcHandlers.ts#L558-L568). It is an additional client safeguard, not the effective HTTP authorization boundary.

### 4.3 Actors that can reach this endpoint in current source

The following describes the exact endpoint only. It is conditional on the active assignment record actually carrying effective module/permission grants; deployed assignment facts are UNKNOWN.

| Actor | Current source outcome | Evidence / classification |
|---|---|---|
| Fulfillment & Logistics team member | **Can pass** if authenticated as admin with an ACTIVE assignment, effective `orders` module, and effective `orders.update_status`. All four sensitive targets are accepted after route authorization. | **CONFIRMED — source**, policy and middleware above. Actual assignment population is **UNKNOWN — runtime**. |
| Fulfillment & Logistics team leader | **Can pass** under the same conditions; the canonical policy includes the permission. | **CONFIRMED — source**; actual assignment population **UNKNOWN — runtime**. |
| Finance team member | **Denied by team boundary** on this route, even though the role has a separate `escrow.freeze` permission. | **CONFIRMED — source**, team check in `requirePermissionCheck`; policy at [`FINANCE_AND_ESCROW`](../backend/middleware/adminPolicy.cjs#L125-L155). |
| Finance team leader | **Denied by team boundary** on this route, even though the role has separate release/refund permissions usable through escrow routes. | **CONFIRMED — source**, same citations. |
| Trust, Safety & Resolution member or leader | **Denied by team boundary** on this route. Separate dispute endpoints exist. | **CONFIRMED — source**, team check and [`registerAdminDisputeRoutes`](../backend/src/routes/dispute.routes.cjs#L37-L130). |
| Merchant & Catalog, Platform Governance, or any other admin team | **Denied by team boundary** on this route. | **CONFIRMED — source**, team check; canonical policies at [`CANONICAL_POLICY`](../backend/middleware/adminPolicy.cjs#L23-L191). |
| Unauthenticated caller | **401** when no valid signed JWT identity is supplied. | **CONFIRMED — source**, [`auth`](../backend/middleware/auth.cjs#L54-L129). |
| Authenticated non-admin, unassigned/suspended/revoked admin, or admin missing effective module/permission | **403** at the identity/assignment/module/permission gates. | **CONFIRMED — source**, [`requireActiveAssignment`](../backend/middleware/auth.cjs#L344-L383), module and permission guards [`385-421`](../backend/middleware/auth.cjs#L385-L421). |

These are source-level outcomes only. They do not establish production assignment records, credentials, reachability, traffic, or funds affected.

## 5. Per-transition lifecycle and financial-integrity findings

The admin service's status allowlist contains all four targets. For each target below, the service first fetches an existing order and then sets the requested status. For these targets it does not check the current status, a legal transition graph, an order version, a dispute/case association, buyer receipt, delivery proof, or a transition-specific permission. Thus any extant source state can be requested as the target, subject to the financial helper succeeding; repeating the same target is also accepted. Missing orders return 404. `DELIVERED` has a separate correction reason/task rule, but that does not apply to these four targets.

### 5.1 `HANDOVER_VERIFIED`

- **Accepted transition:** any extant order status → `HANDOVER_VERIFIED`; there is no source-state check in this handler. **CONFIRMED — source:** [`updateAdminOrderStatus`](../backend/src/services/OrderService.cjs#L86-L120).
- **Preconditions/ownership:** order existence only in this path; no buyer ownership, handover token, delivery task, proof, or assignment-specific condition is checked by the service.
- **Permission:** same route-level F&L member/leader permission described above; no `escrow.release` permission is checked here.
- **Financial effect:** for non-COD orders, calls `releaseOrderEscrow` with `ADMIN_OVERRIDE`. COD skips this release. **CONFIRMED — source:** [`OrderService`](../backend/src/services/OrderService.cjs#L120-L127), [`releaseEscrowPayment` / `releaseOrderEscrow`](../backend/src/services/EscrowService.cjs#L101-L193). Admin override can release frozen payment state; released/refunded records are treated as already settled/no-op; the helper locks escrow payment and wallet rows.
- **Status/reporting edge:** `releaseOrderEscrow` may itself change the order to `COMPLETED` after newly releasing all unsettled payments. The outer handler then tracks/returns `HANDOVER_VERIFIED`, and the controller broadcasts that returned status. Thus source permits a committed database status of `COMPLETED` while tracking/response/socket describe `HANDOVER_VERIFIED` in that successful branch. **CONFIRMED — source:** [`releaseOrderEscrow`](../backend/src/services/EscrowService.cjs#L180-L193), [`OrderService`](../backend/src/services/OrderService.cjs#L120-L151), [`OrderController`](../backend/src/controllers/OrderController.cjs#L21-L35).
- **Idempotency:** escrow release has row locks, released-state and completed-settlement checks; repeated status requests still update order `version`/`updated_at` and append tracking/location rows. There is no request-level idempotency key for these targets. **CONFIRMED — source:** [`releaseEscrowPayment`](../backend/src/services/EscrowService.cjs#L101-L178), [`updateOrderStatus`](../backend/src/repositories/OrderRepository.cjs#L71-L85), and [`appendOrderTrackingEvent`](../backend/src/utils/orderTracking.cjs#L61-L75).

### 5.2 `COMPLETED`

- **Accepted transition:** any extant source status → `COMPLETED`, with no lifecycle validation.
- **Preconditions/ownership and permission:** same as `HANDOVER_VERIFIED`; no separate finance permission, release approval, seller ownership check, proof, or source-state gate in this method.
- **Financial effect:** non-COD orders call `releaseOrderEscrow(..., 'ADMIN_OVERRIDE')`; COD skips escrow release. Release transfers held wallet balance to available/released wallet balances, inserts settlement release, changes escrow payment state, and adds ledger/audit records. The release helper sets order status `COMPLETED` when all payments are released. **CONFIRMED — source:** [`OrderService`](../backend/src/services/OrderService.cjs#L120-L127), [`EscrowService`](../backend/src/services/EscrowService.cjs#L101-L193), and [`EscrowRepository`](../backend/src/repositories/EscrowRepository.cjs#L72-L90).
- **Failure/idempotency:** missing escrow payment, insufficient held balance, or other helper/database error throws and rolls back the order transaction. Already released or refunded payments generally no-op, but the order version and tracking are still updated for repeat requests. No request-level idempotency key exists in this path.

### 5.3 `DISPUTED`

- **Accepted transition:** any extant source status → `DISPUTED`; no case/dispute existence or source-state check is required here.
- **Preconditions/permission:** order existence and the common F&L order-status permission only. No Trust/Safety permission or `escrow.freeze` permission is checked by this endpoint/service.
- **Financial effect:** attempts to freeze escrow for each order seller. The freeze records a freeze, sets escrow state to `FROZEN`, appends a zero-value adjustment ledger event, and creates `ESCROW_FROZEN` audit evidence; it does not itself debit/release/refund the wallet. **CONFIRMED — source:** [`OrderService`](../backend/src/services/OrderService.cjs#L128-L135), [`freezeOrderEscrow` / `freezeEscrowPayment`](../backend/src/services/EscrowService.cjs#L296-L355).
- **Failure/idempotency:** released, refunded, or partially refunded escrow cannot be frozen; missing payment rows or another failure throws. An already frozen payment no-ops. The transaction rollback should also undo the preceding order update. Repeat status calls still increment version and append tracking.

### 5.4 `REFUNDED`

- **Accepted transition:** any extant source status → `REFUNDED`; no transition graph or dispute-resolution prerequisite is checked by this endpoint/service.
- **Preconditions/permission:** order existence and the common F&L order-status permission only. No `escrow.refund` permission, finance approval, amount-specific approval, or case association is checked here.
- **Financial effect:** non-COD orders call `refundOrderPayments(..., 'FULL')`; COD skips the financial refund call. The helper iterates order sellers and refunds each payment's remaining held amount, updates wallet and payment state, inserts refund/ledger/audit records, and updates order status when all payments are settled. **CONFIRMED — source:** [`OrderService`](../backend/src/services/OrderService.cjs#L136-L143), [`refundEscrowPayment` / `refundOrderPayments`](../backend/src/services/EscrowService.cjs#L200-L294).
- **Failure/idempotency:** released escrow cannot be refunded and a missing payment fails; the transaction rolls back. Fully refunded payment records are skipped, but partially refunded records can be refunded for the remaining amount by a repeated full-refund command. There is no request-level idempotency key; retry outcomes depend on persisted payment state.

### 5.5 Transactions, partial failure, audit, and retention

- **CONFIRMED — source:** `OrderRepository.withTransaction` issues `BEGIN`, executes the service callback, commits on success, rolls back on thrown failure, and releases the client. The composed route dependencies bind all three financial helpers from the shared `EscrowService`; service methods accept and use the caller's same transaction client. The order update, escrow DB writes, and order tracking writes are therefore within one transaction in the normal composition path. **Source:** [`registerModularRoutes`](../backend/src/bootstrap/registerRoutes.cjs#L39-L112), [`withTransaction`](../backend/src/repositories/OrderRepository.cjs#L8-L20), and methods cited above.
- **LIMIT:** this is atomicity of source-level PostgreSQL calls on the shared client, not proof of deployed wiring or settlement through an external payment rail. The traced release/refund methods perform wallet, escrow, settlement/refund, ledger, and audit-table writes; external provider settlement/finality was not established.
- **CONFIRMED — source:** `audit_trail` inserts for escrow actions include actor user ID (`performedBy`), action, order ID, amount, IP, user-agent, and metadata. Release, freeze, and refund each write relevant audit events. **Source:** [`appendEscrowAudit`](../backend/src/repositories/EscrowRepository.cjs#L72-L89), [`EscrowService` release/freeze/refund](../backend/src/services/EscrowService.cjs#L101-L178), [`200-294`](../backend/src/services/EscrowService.cjs#L200-L294), and [`296-355`](../backend/src/services/EscrowService.cjs#L296-L355).
- **CONFIRMED — source:** `order_tracking`/`order_tracking_locations` are written by the generic tracker, but it accepts no actor field; the admin status event records status/note rather than authenticated actor, permission decision, or request ID. `requestId` is passed to the service but is only used by the separate `DELIVERED` correction audit. Tracking is not equivalent to actor-attributed financial audit. **Source:** [`OrderService`](../backend/src/services/OrderService.cjs#L86-L151), [`appendOrderTrackingEvent`](../backend/src/utils/orderTracking.cjs#L61-L82).
- **CONFIRMED — source:** schema makes `audit_trail.user_id` and `order_id` nullable on referenced-record deletion (`ON DELETE SET NULL`); no retention duration is defined in that table definition. **Source:** [`audit_trail` schema](../schema.sql#L483-L497).
- **UNKNOWN:** operational retention policy, deletion/purge behavior outside inspected definitions, immutability/tamper protection, backup retention, deployed audit completeness, and actual state consistency were not verified.
- **SUSPECTED:** concurrent requests can race on the order row because these status transitions use `findOrderById` without `FOR UPDATE` and unconditional status update/version increment. Escrow payment/wallet operations lock their rows, but no order version precondition or target-transition compare-and-set is used here. **Source:** [`OrderRepository`](../backend/src/repositories/OrderRepository.cjs#L71-L85); this is a source race concern, not a reproduced runtime race.

## 6. Other source paths and callers

These paths demonstrate that sensitive transitions are not unique to this endpoint. They are separate workflows and do not prove deployed reachability.

| Path/caller | Source behavior and boundary |
|---|---|
| Admin escrow API | Separate `/api/admin/escrow/release`, `/refund`, `/partial-refund`, `/freeze`, and `/adjustment` routes require `FINANCE_AND_ESCROW` plus action-specific permissions. Finance members receive `escrow.freeze`; leaders receive release/refund/partial-refund/adjustment. The service has transaction-wrapped admin mutation methods but does not itself evaluate a team permission. **CONFIRMED — source:** [`registerAdminEscrowRoutes`](../backend/src/routes/escrow.routes.cjs#L37-L82), [`CANONICAL_POLICY`](../backend/middleware/adminPolicy.cjs#L125-L155), and [`EscrowService` admin methods](../backend/src/services/EscrowService.cjs#L713-L795). |
| Admin dispute status / resolution | Trust/Safety routes use `disputes.update_status` for PATCH and `disputes.resolve` for resolution. The service's dispute status handler can update order status and freeze/refund escrow; resolution has a service-level admin-role allowlist and can refund or unfreeze/release according to resolution. This is an additional policy surface requiring review, not a justification for the order endpoint's broad transition access. **CONFIRMED — source:** [`registerAdminDisputeRoutes`](../backend/src/routes/dispute.routes.cjs#L37-L130), [`updateDisputeAdminStatus`](../backend/src/services/DisputeService.cjs#L493-L590), and [`resolveDispute`](../backend/src/services/DisputeService.cjs#L294-L410). |
| Buyer receipt | `/api/orders/:id/confirm-receipt` requires authenticated buyer account; service checks the order belongs to the buyer and is `DELIVERED` or `HANDOVER_VERIFIED`, then completes COD or releases non-COD escrow. **CONFIRMED — source:** [`registerBuyerOrderRoutes`](../backend/src/routes/buyer.routes.cjs#L46-L57), [`confirmReceipt`](../backend/src/services/BuyerService.cjs#L350-L380). |
| Buyer QR verification | `/api/orders/verify-qr` requires authenticated buyer account; service verifies token, consumes it, updates to `HANDOVER_VERIFIED`, and may release escrow. **CONFIRMED — source:** [`registerBuyerEvidenceQrRoutes`](../backend/src/routes/buyer.routes.cjs#L81-L90), [`verifyQr`](../backend/src/services/BuyerService.cjs#L701-L752). |
| Scheduled escrow release | `createReleaseEscrowJob` selects aged `DELIVERED`/`HANDOVER_VERIFIED` orders with held/pending/partially-refunded payments and calls the same release service within a transaction. It supplies `performedBy: null`. Whether/how often the job is enabled in any deployment is **UNKNOWN**. **CONFIRMED — source:** [`createReleaseEscrowJob`](../backend/jobs/escrowRelease.cjs#L1-L43). |
| Internal service callers | `EscrowService` exposes transaction-taking release, freeze, refund, and unfreeze methods. They rely on callers to establish authority; no role/permission check is performed inside the financial methods. Composition shares the service among route and job callers. **CONFIRMED — source:** [`registerModularRoutes`](../backend/src/bootstrap/registerRoutes.cjs#L39-L112) and relevant service methods above. Internal reachability beyond inspected registrations is **UNKNOWN**. |

## 7. Actor-to-transition matrix

The first table is observed source behavior for the exact admin order-status endpoint. `ALLOW*` is conditional on authentication, ACTIVE assignment, effective `orders` module and effective permission; it is not a statement about current deployed assignments. `DENY` is a route policy outcome, not a global inability to invoke other workflows.

### 7.1 Current observed behavior — source only

| Actor | `HANDOVER_VERIFIED` | `COMPLETED` | `DISPUTED` | `REFUNDED` |
|---|---|---|---|---|
| Fulfillment & Logistics team member | ALLOW* | ALLOW* | ALLOW* | ALLOW* |
| Fulfillment & Logistics team leader | ALLOW* | ALLOW* | ALLOW* | ALLOW* |
| Finance team member | DENY — team boundary | DENY — team boundary | DENY — team boundary | DENY — team boundary |
| Finance team leader | DENY — team boundary | DENY — team boundary | DENY — team boundary | DENY — team boundary |
| Other admin teams | DENY — team boundary | DENY — team boundary | DENY — team boundary | DENY — team boundary |
| Unauthenticated caller | DENY — 401 | DENY — 401 | DENY — 401 | DENY — 401 |
| Authenticated caller without admin identity, active assignment, module, or required permission | DENY — 403 | DENY — 403 | DENY — 403 | DENY — 403 |

### 7.2 Proposed policy — every cell REQUIRES OWNER DECISION

**PROPOSED — REQUIRES OWNER DECISION:** Separate ordinary operational order updates from these four lifecycle/financial events. Do not permit any actor to invoke these four targets through the generic `orders.update_status` endpoint. Keep explicit, distinct workflows for proof-based handover, policy-based completion/release, dispute-case hold/resolution, and refund execution. The following minimum-authority sketch is not approved policy:

| Actor | `HANDOVER_VERIFIED` | `COMPLETED` | `DISPUTED` | `REFUNDED` |
|---|---|---|---|---|
| Fulfillment & Logistics team member | Deny generic mutation; verified handover evidence workflow only | Deny; no financial authority | Deny; refer to Trust/Safety dispute process | Deny; refer to authorized refund workflow |
| Fulfillment & Logistics team leader | Deny generic mutation; evidence-based exception review does not itself release funds | Deny; no financial authority | Deny; refer to Trust/Safety | Deny; refer to authorized refund workflow |
| Finance team member | No operational order mutation; no completion | No order-status mutation; perform only separately authorized hold/freeze action if policy permits | Do not create dispute status; separately permissioned freeze only if case/criteria are satisfied | Deny refund execution unless separately approved authority is established |
| Finance team leader | No operational order mutation; no handover attestation | Separate release action only after approved lifecycle/evidence criteria and approvals | Separate escrow hold action coordinated with an authorized dispute case | Separate refund action only with approved case, amount, reason, and any dual-control approval |
| Trust, Safety & Resolution member/leader | No handover attestation or direct financial mutation | No escrow release through generic status; resolve only via approved dispute workflow | Case-based dispute authority; coordinate distinct escrow freeze permission | Case decision and distinct authorized refund execution; approval/segregation rules need owner decision |
| Merchant & Catalog / Platform Governance / other teams | Deny | Deny | Deny except narrowly approved case referrals | Deny |
| Unauthenticated / insufficient authority | Deny | Deny | Deny | Deny |

The proposed lifecycle minimums to decide are: handover requires buyer/courier evidence and eligible source state; completion/release requires eligible order and held escrow, settlement evidence, idempotent release, and independent finance authority; dispute hold requires a valid dispute/case and timely freeze; refund requires an eligible unresolved held balance, case/reason/amount, approval model, and no prior release. Decide whether freeze, release, and refund require dual control, leader approval, amount thresholds, or appeals. No current owner decision on those details is evidenced here.

## 8. Containment decision brief — pending

No option is selected or executed. Evaluation below is source-informed, not impact-verified.

| Option | Security / financial-risk reduction | Legitimate operational impact / existing orders | Reversibility and recovery | Decision / authorization |
|---|---|---|---|---|
| A. Do not change access pending authorized deployed evidence | No immediate reduction; avoids blind operational disruption. Leaves source path intact. | Lowest immediate disruption; current exposure remains unknown. | No rollback needed; risk remains until a decision. | Authorized incident/change decision-maker must accept the interim risk or explicitly request another option. |
| B. Temporarily narrow/remove F&L `orders.update_status` grants | Reduces the number of eligible actors or blocks this endpoint if grants are removed; does **not** remove sensitive targets for any remaining authorized leader and does not address other callers. | Can block ordinary order operations for affected staff; may delay legitimate order corrections, fulfillment, dispute coordination, and support. Existing records are not rewritten, but new transitions may be blocked. | Reversible by restoring approved grants; verify exact prior assignment state and audit changes. No production records were inspected. | Requires owner-approved, environment-specific permission/change procedure and named authority. No such action performed. |
| C. Temporarily block only the four sensitive targets server-side while preserving operational targets | Strong targeted reduction on this route; does not close separate dispute, buyer, job, admin escrow, or internal paths. Requires server enforcement, not Electron-only controls. | Lower than disabling all order status updates; operational exception/reconciliation paths still need coverage. Could affect orders awaiting completion or dispute/refund work. | Reversible through a reviewed release and tests; establish queue/reconciliation plan for deferred transitions. | Requires explicit containment approval plus implementation authorization for the bounded code/config change; neither is granted here. |
| D. Disable the admin order-status mutation route/permission | Blocks all writes through this endpoint and therefore the F&L path under review; alternative routes/callers still need assessed. | Highest operational disruption: no routine admin status correction through this route; existing cases/orders may require approved alternative workflow. | Re-enable only after decision, verification, and backlog reconciliation; establish order-state inventory through authorized process before acting. | Requires explicit incident/change approval, operational communications, alternate workflow, and rollback owner. Not executed. |

**Containment outcome:** `PENDING / UNDETERMINED`. The conflict register records decision owner `UNASSIGNED`; no authorized containment response owner was established by inspected evidence. The accountable authority must be designated under the applicable incident/change process. Consult the F&L operational owner, Finance control owner, and Trust/Safety dispute owner before choosing an option. Do not infer a person or authority from team name or UI visibility.

### Deployed evidence gap

To change `UNKNOWN`, an authorized evidence collection must identify the exact environment and deployment/build, confirm route registration/configuration/reachability, inspect effective admin assignments and grants, and establish whether any relevant traffic/order/escrow/audit records exist. Any direct request or inspection of production data requires separate explicit scope, actors, read/write controls, monitoring, and approval. No production requests or data access were performed or are authorized by this report. If approval/evidence is unavailable, retain `UNKNOWN`.

## 9. Remediation specification — proposed, not authorized

**PROPOSED — REQUIRES OWNER DECISION AND SEPARATE IMPLEMENTATION AUTHORIZATION.** The minimum design should:

1. Replace the mixed status mutation with explicit server-side command boundaries: operational status updates; handover verification; dispute creation/hold; escrow release/completion; refund. Do not use an Electron allowlist as the policy boundary.
2. Define distinct permissions for operational status correction, dispute decision/hold, escrow release, and refund execution. Evaluate the active admin assignment, team/functional role, module, and required action permission in the backend. Enforce authority again at the service/domain operation so internal callers cannot bypass the HTTP route.
3. Define an owner-approved lifecycle transition graph for each command. Require expected source state/version, qualifying evidence/case, ownership/assignment where applicable, and financial-state eligibility. Prevent generic F&L status authority from being treated as finance authority.
4. Preserve financial/order atomicity with a single transaction and row-lock/compare-and-set strategy. If external provider actions are involved, use an approved idempotent/outbox/reconciliation design rather than implying a database transaction rolls back an external payment.
5. Make command retries safe using a persisted idempotency key or equivalent uniqueness contract. Ensure a repeated full-refund command cannot silently consume a different residual amount without explicit intended semantics.
6. Emit actor-attributed audit events for every decision/denial and mutation: authenticated actor, effective permission and team/role snapshot, action, source/target status, before/after financial state, amount/currency, reason, case/evidence reference, request/correlation ID, approval(s), and timestamp. Define approved retention, access, integrity, and deletion rules.
7. Keep denied requests state-preserving, return explicit authorization/lifecycle errors, and expose a reconciliation path for orders blocked by containment or partial/ambiguous outcomes.

### Testable acceptance criteria

- Each of the four commands is tested with permitted and denied actor types, including F&L member/leader, Finance member/leader, Trust/Safety member/leader, other team, unassigned/suspended/revoked admin, authenticated non-admin, and unauthenticated caller.
- Direct HTTP requests with forged Electron payloads cannot bypass the server allowlist, permissions, assignment, lifecycle, or approval rules.
- Every invalid source → target transition and unmet evidence/case/financial precondition is rejected before mutation.
- Denied requests leave order state/version, escrow payment, wallet balances, settlement/refund/freeze rows, ledger, and tracking unchanged.
- Injected failures at every order/escrow/audit/tracking write prove transaction rollback; external effects, if any, have explicit retry/reconciliation coverage.
- Concurrent requests are serialized or rejected using order/escrow row locks and version conditions.
- Same-key and repeated requests are deterministic and do not duplicate disbursements, refunds, freeze records, or audit outcomes; distinct intentional requests remain distinguishable.
- Audit assertions cover actor, permission decision, request ID, rationale, amount, before/after states, case/approval, and denial; retention/integrity controls are separately verified.
- Legitimate fulfillment, buyer confirmation, dispute hold/resolution, COD handling, and finance release/refund workflows retain their owner-approved behavior.

### Test authorization boundary

No tests were executed. The existing project evidence inspected does not grant a specific test execution scope/environment for F-01, and the task explicitly limits execution to tests for which that exact authorization exists. The Electron `orders.test.ts` schema tests are existing client-only tests, not backend authorization tests. A search found no dedicated backend test for `OrderService.updateAdminOrderStatus` or the direct admin route; `DeliveryLegacyCorrection.test.cjs` covers the separate `DELIVERED` correction path. Static reading of those test files is within this assessment; execution, new tests, database fixtures, or simulated financial actions require explicit non-production environment and test authorization. Production tests are outside scope and require separate explicit production-test approval.

## 10. Authorization checklist

| Gate | Current status | Required evidence/authorization |
|---|---|---|
| Source assessment | **COMPLETE — source only** | Baseline, request path, policy, side effects, tests inventory, and cited code recorded here. This does not approve runtime access or implementation. |
| Deployed/runtime verification | **NOT PERFORMED; UNKNOWN** | Separate written authorization naming environment, evidence sources, read-only/direct-request scope, actors, data handling, and reviewer. No production request/data access included. |
| Non-production test execution | **NOT PERFORMED; no exact authorization identified** | Separate approval naming environment, fixtures, test cases, and confirmation no real funds/records can be affected. |
| Production test execution | **NOT AUTHORIZED / NOT PERFORMED** | Separate explicit written approval for exact requests, actors, records, monitoring, state-safety, and rollback; not inferred from investigation authorization. |
| Containment | **PENDING / UNDETERMINED** | Designate authorized incident/change decision-maker; record selected action, rationale, scope, impacted workflows/orders, communication, verification, rollback/recovery, and date. |
| Application remediation | **NOT AUTHORIZED** | Separate bounded implementation authorization, named owner/reviewer, accepted policy, test environment, migration/config/deployment boundaries, and release approval. Existing Job 2.11 authorization/runtime gates remain closed. |
| Closure | **OPEN** | Approved policy, test evidence, independent review, authorized runtime evidence or explicit UNKNOWN disposition, and authorized closure reviewer/date. |

## 11. Conflict-register update proposal

No edit was made to the already-untracked register. Preserve its existing record and consider incorporating this companion report only through the register's normal review/decision process.

| Register field | Proposed update |
|---|---|
| F-01 source classification / severity | Retain **CONFIRMED / P0 / CRITICAL** for the source-level authorization boundary. Add the precise middleware requirements and clarify both F&L members and leaders are canonically eligible when their active stored assignment grants effective module/permission. |
| Affected transitions | Explicitly enumerate `HANDOVER_VERIFIED`, `COMPLETED`, `DISPUTED`, and `REFUNDED`; capture status-report mismatch on handover release and separate buyer/dispute/finance/job callers. |
| Runtime classification | Retain **UNKNOWN**. No deployed route, assignment, traffic, financial record, or audit record was checked. |
| Containment | Retain **PENDING / UNDETERMINED**; decision owner remains **UNASSIGNED** until a qualified person is formally designated. Do not record an option as selected or executed. |
| Remediation | Retain **NOT AUTHORIZED** until bounded owner-approved policy, implementation authorization, and required project gates are supplied. |
| Closure | Do not mark closed. Require the acceptance criteria in this report, authorized tests/review, and a recorded closure reviewer/date. |

## 12. Exact inspection inventory

Read-only inspection included:

- Governing/context: `docs/ADMIN_TEAM_CONFLICT_REGISTER_AND_REMEDIATION_PLAN.md`; `TrustNest_Delivery_Final_Master_Job_Roadmap.md`; `docs/Job_2.6.1_Admin_Authorization_Model.md`; `docs/TrustNest_Admin_Module_Role_Architecture.md`.
- Route/composition: `backend/src/bootstrap/registerRoutes.cjs` — `createEscrowService`, `registerModularRoutes`; `backend/src/routes/order.routes.cjs` — `createOrderController`, `registerAdminOrderRoutes`; `backend/src/routes/escrow.routes.cjs` — `registerAdminEscrowRoutes`; `backend/src/routes/dispute.routes.cjs` — `registerAdminDisputeRoutes`; `backend/src/routes/buyer.routes.cjs` — buyer order and evidence/QR route registration.
- Authentication/permission: `backend/middleware/auth.cjs` — `auth`, `getActiveAdminAssignment`, `requireActiveAssignment`, `requireModuleAccess`, `requirePermissionCheck`; `backend/middleware/adminPolicy.cjs` — `CANONICAL_MODULES`, `CANONICAL_POLICY`, `computeEffectivePermissions`, `computeEffectiveModules`; `backend/src/routes/adminAssignment.routes.cjs` — assignment create/grant normalization and lifecycle.
- Request/service/repository: `backend/src/controllers/OrderController.cjs` — `updateAdminOrderStatus`; `backend/src/services/OrderService.cjs` — `ADMIN_ORDER_STATUSES`, `updateAdminOrderStatus`; `backend/src/repositories/OrderRepository.cjs` — `withTransaction`, `findOrderById`, `updateOrderStatus`; `backend/src/services/OrderStateService.cjs` — lifecycle checks in separate delivery workflows.
- Finance/audit/callers: `backend/src/services/EscrowService.cjs` — release, refund, freeze/unfreeze, admin mutation methods; `backend/src/repositories/EscrowRepository.cjs` — transaction, escrow audit, wallet/settlement/refund methods; `backend/src/utils/orderTracking.cjs` — `appendOrderTrackingEvent`; `backend/src/services/DisputeService.cjs` — `updateDisputeAdminStatus`, `resolveDispute`; `backend/src/services/BuyerService.cjs` — `confirmReceipt`, `verifyQr`; `backend/jobs/escrowRelease.cjs` — `createReleaseEscrowJob`; `schema.sql` — audit and order-tracking table definitions.
- Client and tests: `admin_electron/shared/ipc-contracts.ts` — `SAFE_ORDER_STATUSES`, request schema; `admin_electron/main/apiClient.ts` — `updateAdminOrderStatus`; `admin_electron/main/ipcHandlers.ts` — status-update IPC handler; `admin_electron/renderer/src/views/OrdersView.tsx`; `admin_electron/tests/orders.test.ts`; `backend/src/services/__tests__/DeliveryLegacyCorrection.test.cjs`; `backend/src/services/__tests__/SellerOrderStateTransition.test.cjs`.

## 13. Completion and remaining blockers

**Evidence obtained:** repository baseline, source request/authorization path, canonical team grants, four target behaviors, source transaction and side-effect mechanics, other relevant callers, source-level actor matrix, Electron guard, test inventory, and governing documentation.

**Evidence not obtained:** deployed build/config/route exposure, live assignments/effective grants, affected orders/funds/disputes, event history, actual transaction/runtime behavior, audit retention/integrity, job activation, or production test results. All remain **UNKNOWN** where material.

**Highest-risk gaps:** F&L operational permission reaches release, freeze, and refund service branches without an action-specific server permission; transition source state and case/evidence checks are absent in this service; no service-boundary permission prevents internal bypass; request-level idempotency and actor-attributed order-status audit are absent; handover release can leave source-visible status/reporting divergence.

**Required next decision:** a formally designated incident/change authority must decide whether a bounded containment is necessary and document its rationale, affected workflows, owner, execution authorization, monitoring, recovery, and date. Finance, F&L, and Trust/Safety control owners should provide impact and workflow input. Their identities and final decision authority are not established in the inspected evidence.

**Implementation authorization still required:** a separate written approval of the server-side authority/lifecycle policy and bounded source changes, including who may implement/review, which non-production fixture environment and tests may run, and what release/runtime gates apply. This assessment grants none and does not close any project gate.
