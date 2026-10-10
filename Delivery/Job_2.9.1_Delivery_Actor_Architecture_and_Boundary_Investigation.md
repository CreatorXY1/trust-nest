# Job 2.9.1 — Delivery Actor Architecture & Boundary Investigation

**Date:** 2026-09-22  
**Author:** GitHub Copilot  
**Evidence priority:** live implementation, schema/migrations, executable tests, job reports, architecture documentation, assumptions

## 1. Executive Summary

TrustNest has a working order/fulfillment substrate, buyer-facing tracking and QR handover verification, escrow release paths, seller business membership, and governed admin logistics access. It does not have a dedicated seller-owned Delivery Actor architecture.

The missing boundary is not basic delivery metadata. It is the identity-to-business-to-order relationship and its operational authorization: no delivery workforce identity, delivery assignment record, delivery-specific permission boundary, delivery task lifecycle, or delivery portal/client exists. Existing `business_memberships` can identify seller employees as `OWNER`, `MANAGER`, or `STAFF`, but current seller authorization resolves those users to the preserved business owner's `seller_id` and grants business-scope access, not assigned-delivery access.

Current responsibility is split as follows:

- Seller users can list seller-owned orders and confirm only `CONFIRMED`.
- Admin users assigned to `FULFILLMENT_AND_LOGISTICS` can view orders, mutate logistics metadata, and invoke the admin order-status endpoint.
- Buyers can view their own tracking, generate a QR handover token, verify their own QR handover, and confirm receipt.
- Escrow release remains in `BuyerService`, `OrderService`, and the scheduled release job; it is not a Delivery Actor capability.

**State summary:** assignment `MISSING`; delivery identity `PARTIAL` at the generic seller-employee level but `MISSING` as a delivery identity; delivery-specific authorization `MISSING`; delivery portal/client `MISSING`.

## 2. Repository Evidence

### Identity, membership, and authorization

- [schema.sql](schema.sql) defines `users.role` as `buyer`, `seller`, or `admin`; no delivery role is defined.
- [schema.sql](schema.sql) defines `businesses.seller_account_id` and `business_memberships.business_role` as `OWNER`, `MANAGER`, or `STAFF`, with active/suspended/revoked membership state.
- [backend/src/repositories/BusinessRepository.cjs](backend/src/repositories/BusinessRepository.cjs) resolves active seller memberships by joining the member, business, and preserved seller owner. It requires active business/member state, valid company email, and non-suspended business/owner state.
- [backend/src/services/SellerMembershipService.cjs](backend/src/services/SellerMembershipService.cjs) exposes membership/business context and requires selection when a seller belongs to multiple businesses.
- [server.cjs](server.cjs) `requireSellerType()` revalidates live membership state and sets `req.sellerResourceOwnerId` to `businesses.seller_account_id`. `requireSellerMembershipRole()` only checks `OWNER`, `MANAGER`, or `STAFF` for explicitly guarded routes.
- [backend/middleware/auth.cjs](backend/middleware/auth.cjs) authenticates JWTs, supports seller business/membership claims, and separately resolves governed admin assignments with team/module/permission checks.
- [backend/middleware/adminPolicy.cjs](backend/middleware/adminPolicy.cjs) defines the canonical `FULFILLMENT_AND_LOGISTICS` team, including `orders`, `logistics`, and `orders.update_status` / `logistics.update` permissions.

### Orders, fulfillment, and tracking

- [schema.sql](schema.sql) `orders` has lifecycle status, `courier_partner`, `courier_tracking_id`, `courier_label_url`, `pickup_requested_at`, `estimated_delivery_date`, and `delivery_proof_url` fields.
- [schema.sql](schema.sql) `order_tracking` and `order_tracking_locations` store status events and coordinates. These tables reference orders only; neither stores a delivery actor or assignment.
- [backend/src/services/OrderService.cjs](backend/src/services/OrderService.cjs) implements seller confirmation, admin order-status mutation, admin logistics actions (`pickup_request`, `shipping_label`), and tracking-event insertion.
- [backend/src/routes/order.routes.cjs](backend/src/routes/order.routes.cjs) registers admin order routes, admin logistics routes, and seller order list/confirmation routes. There is no delivery route namespace.
- [backend/src/utils/orderTracking.cjs](backend/src/utils/orderTracking.cjs) creates order tracking events and synthetic map points from order status; it does not receive an actor or assignment identifier.

### Handover and escrow

- [backend/src/services/BuyerService.cjs](backend/src/services/BuyerService.cjs) creates buyer-bound QR payloads, persists one-time handover token hashes, verifies the buyer identity, consumes the token transactionally, changes the order to `HANDOVER_VERIFIED`, and releases non-COD escrow.
- The same service lets the authenticated buyer confirm receipt from `DELIVERED` or `HANDOVER_VERIFIED`; this releases non-COD escrow and changes the order to `COMPLETED`.
- [backend/src/services/EscrowService.cjs](backend/src/services/EscrowService.cjs) performs seller-wallet, settlement, ledger, and escrow-audit mutations. Release methods are `AUTO`, `MANUAL`, and `ADMIN_OVERRIDE`.
- [backend/jobs/escrowRelease.cjs](backend/jobs/escrowRelease.cjs) automatically releases eligible escrow after the configured grace period for `DELIVERED` and `HANDOVER_VERIFIED` orders.
- `audit_trail`, `escrow_ledger`, and `order_tracking` provide relevant audit/event records. No delivery-actor audit record exists because no delivery actor exists.

### Portals and admin client

- [src/pages/seller/SellerOrdersPage.jsx](src/pages/seller/SellerOrdersPage.jsx) exposes seller order viewing and confirmation UI and explicitly states that Logistics & Fulfillment handles later statuses.
- [src/services/api.js](src/services/api.js) exposes buyer order/tracking/receipt/QR APIs and seller order/business APIs; it contains no delivery-worker client.
- [admin_electron/renderer/src/views/AdminShell.tsx](admin_electron/renderer/src/views/AdminShell.tsx) exposes the admin `orders` and `logistics` modules subject to the user's governed assignment.
- [admin_electron/renderer/src/views/OrdersView.tsx](admin_electron/renderer/src/views/OrdersView.tsx) provides admin order status operations. [admin_electron/main/apiClient.ts](admin_electron/main/apiClient.ts) type-restricts the Electron caller to safe statuses, but this is not equivalent to a separate delivery actor boundary.
- No delivery-specific React page, route group, API client, Electron module, or mobile/client surface was found.

## 3. Current Delivery/Fulfillment Architecture

The repository-supported flow is more accurately represented as:

```text
Buyer creates order
  -> PENDING (card) or CONFIRMED (COD)
  -> PAYMENT_HELD for successful card payment
  -> Seller confirms order to CONFIRMED when eligible
  -> Admin Fulfillment & Logistics updates logistics metadata and/or order status
  -> SHIPPED / OUT_FOR_DELIVERY / DELIVERED
  -> Buyer confirms receipt OR buyer verifies a buyer-bound QR token
  -> HANDOVER_VERIFIED and/or COMPLETED
  -> escrow is released manually, automatically after grace period, or by admin-side release side effects
```

Important corrections to a simplified `Seller -> Order -> Fulfillment -> Tracking -> Handover -> Escrow` description:

- Seller ownership is represented by `order_items.seller_id`, not by a delivery owner.
- The seller route only confirms an order; later logistics mutations are admin-routed in the live modular backend.
- Tracking is an event/location projection derived from status changes. It does not prove who physically transported the order.
- QR handover is buyer-authenticated. It verifies the buyer/order token and does not identify, authorize, or assign a courier.
- Escrow release is downstream financial logic. It is triggered by buyer receipt/QR, admin status-side effects, or the scheduled job.

## 4. Existing Actor Model

| Actor | Repository identity | Delivery-adjacent capability actually verified |
|---|---|---|
| Buyer | `users.role = 'buyer'`, authenticated JWT | Own-order view, tracking map, QR generation, QR verification, receipt confirmation, dispute/evidence flows |
| Seller owner | `users.role = 'seller'`, preserved as `businesses.seller_account_id`, usually `OWNER` membership | Seller-owned order visibility and confirmation; business/product/settlement operations through seller portal |
| Seller manager/staff | `users.role = 'seller'` plus active `business_memberships` row with `MANAGER` or `STAFF` | Generic seller business-context access where route guards permit it; no delivery-specific permission or assignment |
| Admin Fulfillment & Logistics | `users.role = 'admin'` plus active `admin_assignments` row | Admin order viewing/status mutation and logistics metadata actions when assignment/module/permission checks pass |
| Finance/admin | Governed admin assignment under finance policy where applicable | Escrow operations exposed by finance/admin routes; not a delivery actor |
| Platform governance admin | Governed admin assignment under platform policy | Oversight and assignment governance; not a seller delivery actor |
| Dedicated Delivery Actor | No repository identity | **MISSING** |

The generic seller employee model is reusable identity substrate only. It does not establish that a staff member is a courier, which orders they may access, whether they are active for delivery work, or whether that delivery authority can be independently revoked.

## 5. Current Authority Matrix

`N/A` means the capability has no dedicated actor surface in the current system. `UNKNOWN` is used where the repository does not establish a capability rather than proving a negative through a specific route.

| Action | Buyer | Seller | Admin | Dedicated Delivery Actor | Current state |
|---|---:|---:|---:|---:|---|
| View own/owned orders | YES, own orders | YES, business-owned orders | YES, admin orders module | N/A | Implemented for existing actors; no assigned-order view |
| View assigned order | N/A | NO assignment view | NO delivery assignment view | MISSING | No assignment relation or route |
| Confirm order | NO | YES, only `PENDING`/`PAYMENT_HELD` to `CONFIRMED` | YES through admin status endpoint | MISSING | Seller confirmation exists; actor-specific confirmation absent |
| Update processing/fulfillment state | NO | NO after confirmation | YES via admin order-status service | MISSING | Admin-controlled in live backend |
| Update logistics metadata | NO | NO | YES: pickup request/shipping label, courier metadata | MISSING | Admin logistics route only |
| Update delivery state | NO direct route | NO | YES through admin status endpoint | MISSING | No delivery-specific route or permission |
| Access buyer tracking data | Own order/tracking | No dedicated seller tracking endpoint verified | Admin order/logistics data | MISSING | Buyer tracking is implemented; seller delivery view absent |
| Generate handover QR | YES for own order | NO | NO | N/A | Buyer-specific QR endpoint |
| Perform handover verification | YES, verifies own buyer-bound QR | NO | Admin can status-update through admin endpoint, but this is not QR handover | MISSING | Buyer QR verification exists; no delivery actor operation |
| Complete delivery / receipt | YES, buyer receipt confirmation can set `COMPLETED` | NO | Admin endpoint accepts `COMPLETED` and may release escrow | MISSING | No courier completion action |
| Release escrow directly | NO dedicated direct release | No seller route established for release mutation | Finance/admin routes and admin status side effects; automatic job also exists | MUST NOT be assumed | Financial boundary is separate from delivery |
| Audit delivery action | Buyer and admin effects may produce tracking/escrow audit records | Seller status produces tracking event | Escrow side effects produce financial audit | MISSING | No actor/assignment attribution for delivery actions |

## 6. Assignment State

**Classification: MISSING.**

The repository contains an admin assignment mechanism, but it is not an order-delivery assignment mechanism. `admin_assignments` relates an admin user to a platform team, functional role, modules, and permissions. It does not relate a seller business or seller member to an order.

No current table, column, route, service, or client surface establishes:

```text
Seller Business -> Delivery Actor -> Order
```

`courier_partner` and `courier_tracking_id` are order metadata, not assignment references. `order_tracking` and `order_tracking_locations` also contain no actor or assignment foreign key. Reuse is therefore limited to order IDs, existing status/event persistence, and business membership context; the relationship itself is absent.

## 7. Delivery Identity State

**Classification: PARTIAL for generic seller employees; MISSING for a delivery identity.**

The repository can identify a seller owner, manager, or staff member through a `users` row plus active business membership. It can identify the business and preserved resource owner, enforce active/revoked/suspended membership state, and revoke seller access by membership/account state.

It cannot establish from current data:

- that the person is an operational delivery worker;
- the worker's delivery-specific active/inactive state independent of seller membership;
- the worker's permitted delivery scope;
- whether the worker is an employee, contractor, or external courier;
- whether the worker can be independently assigned/reassigned/revoked for a specific order;
- delivery-specific audit attribution.

The current `users.role` enum also has no delivery role. Introducing a role or repurposing `STAFF` is not established by repository evidence and must remain an open design decision.

## 8. Delivery Authorization State

**Classification: MISSING.**

Existing authorization has these boundaries:

- authentication through JWT and live user lookup;
- coarse buyer/seller/admin role access;
- seller business/membership context and preserved seller-owner resource scope;
- seller membership role checks for selected owner/manager actions;
- admin active assignment, canonical team, module, and explicit permission checks.

No current middleware checks the combined condition needed for delivery operations, such as:

```text
authenticated person
AND active seller-business affiliation
AND delivery authority
AND explicit assignment to this order
AND allowed delivery operation/state transition
```

The eventual boundary must preserve business isolation and resource ownership while adding a least-privilege order scope. The repository does not establish whether that should be a delivery-specific membership capability, a separate delivery profile, an explicit assignment, or a combination. **UNKNOWN — REQUIRES ARCHITECTURE DECISION.**

## 9. Delivery Portal/Client State

**Classification: MISSING.**

Existing surfaces are buyer React pages, seller React pages, and the governed admin Electron application. The seller portal has order list/confirmation UI but no delivery workforce management or assigned-delivery view. The admin Electron app has fulfillment/logistics modules, but those are administrative modules governed by `admin_assignments`, not seller-owned delivery operations.

No delivery-specific login flow, route guard, API namespace, React page, Electron module, mobile surface, or delivery API client was found.

## 10. Tracking/Handover Boundary

### Existing tracking

Tracking infrastructure is reusable as order history and buyer visibility:

- each status mutation can append an `order_tracking` row;
- the helper also inserts a location row in `order_tracking_locations`;
- the buyer tracking map reads stored locations and falls back to deterministic synthetic points;
- Socket.IO broadcasts `order:updated` for relevant order mutations.

This is status/location infrastructure, not proof of a delivery actor. The current locations are generated from order status and synthetic coordinates; no worker device, actor, GPS session, or assignment is recorded.

### Existing handover

QR infrastructure provides:

- a signed payload bound to `orderId` and `buyerId`;
- a server-side hashed, expiring, one-time token;
- locked-order verification inside a database transaction;
- buyer identity checks;
- transition to `HANDOVER_VERIFIED`;
- escrow release for non-COD orders;
- tracking event insertion.

It does not provide:

- courier identity;
- proof that the scanner is a delivery worker;
- seller-business assignment;
- worker permission to initiate or finalize the handover;
- a delivery task record.

Therefore tracking and QR handover are reusable downstream infrastructure that a future Delivery Actor may use, not an existing Delivery Actor implementation.

## 11. Escrow Boundary

Current release paths are:

1. Buyer confirms receipt from `DELIVERED` or `HANDOVER_VERIFIED`; non-COD orders call `releaseOrderEscrow(..., 'MANUAL', performedBy: buyerId)` and then move to `COMPLETED`.
2. Buyer verifies a valid QR token; the order becomes `HANDOVER_VERIFIED`, and non-COD escrow is released with `MANUAL` attribution to the buyer.
3. The scheduled job finds aged `DELIVERED`/`HANDOVER_VERIFIED` orders and releases remaining escrow with `AUTO` and no user actor.
4. The admin order-status service calls `ADMIN_OVERRIDE` release when an admin sets `HANDOVER_VERIFIED` or `COMPLETED`; it can also freeze on `DISPUTED` and refund on `REFUNDED`.
5. Dedicated finance/admin routes provide separate escrow operations under the governed admin policy.

A future Delivery Actor must not receive direct escrow authority merely because delivery completion is an upstream business event. The existing financial service, wallet/ledger/settlement tables, release idempotency, freeze behavior, and audit records are outside the delivery identity boundary unless a later architecture decision explicitly changes them.

## 12. Admin Boundary

Admin logistics is a platform responsibility in the current implementation:

- `FULFILLMENT_AND_LOGISTICS` is a canonical admin team with `orders` and `logistics` modules.
- `GET /api/admin/orders` and `PATCH /api/admin/orders/:id/status` require active assignment, module access, and `orders.view`/`orders.update_status` permission.
- `GET /api/admin/logistics/summary` and `POST /api/admin/orders/:id/logistics` require the logistics module and `logistics.view`/`logistics.update` permission.
- the admin logistics service records courier partner/tracking/label metadata and changes eligible order states.
- admin collaboration/case infrastructure includes `HANDOVER_FAILURE` and supports governed docket/RFI workflows.

This must remain distinct from seller-owned delivery workforce authority. Admin assignment is an internal platform workforce model, not a reusable seller courier assignment model. The repository does not establish that admins assign individual seller workers; the current logistics route writes order metadata only.

## 13. Historical Documentation Reconciliation

| Statement/source | Classification | Repository reconciliation |
|---|---|---|
| `PROJECT_OVERVIEW.md` says sellers manage “fulfillment” and describes seller status progression through `SHIPPED` and `DELIVERED`. | **CONTRADICTORY / STALE** | Live seller service accepts only `CONFIRMED`; later status updates are directed to Logistics & Fulfillment/admin routes. Seller portal text confirms this boundary. |
| `PROJECT_OVERVIEW.md` describes courier partner fields, GPS tracking, and QR handover. | **CONSISTENT, with scope limitation** | Those fields/events and buyer QR flow exist, but they do not identify or assign a seller delivery worker. |
| `TECHNICAL_ARCHITECTURE.md` says admin Electron Orders uses a Job 2.5 safety rule that prevents financial mutations from operational order operations. | **PARTIAL / CONTRADICTORY at backend boundary** | Electron TypeScript caller excludes `COMPLETED`, `REFUNDED`, `DISPUTED`, and `HANDOVER_VERIFIED`, but the live backend order-status service accepts all `ADMIN_ORDER_STATUSES` and performs escrow/refund/freeze side effects for those states. |
| `TECHNICAL_ARCHITECTURE.md` describes `admin_assignments` as operational admin authorization. | **CURRENT / CONSISTENT** | Schema, middleware, routes, and Electron assignment gate implement the governed admin assignment model. It remains admin-only. |
| `TECHNICAL_ARCHITECTURE.md` and the existing Job 2.9 report describe missing seller-owned delivery identity, assignment, authorization, and portal. | **CONSISTENT in conclusion** | The conclusion is supported by the live schema/routes/services. Some older evidence links and broad lifecycle wording should be treated as documentation, not controlling implementation. |
| Historical reports that describe current admin behavior without the live assignment layer. | **HISTORICAL or CONTRADICTORY** | The current `admin_assignments` schema/middleware is authoritative for admin access; older reports must not be used as current authorization evidence. |

This report does not rewrite those documents or silently normalize their historical statements.

## 14. Architectural Gap Definition

The missing Delivery Actor architecture is the following set of absent boundaries:

| Gap | Current evidence | Required boundary to define later |
|---|---|---|
| Identity | Generic seller users only; no delivery identity | A person identity and lifecycle suitable for a delivery worker, without assuming a new role prematurely |
| Business affiliation | Active seller membership and preserved seller owner exist | Explicit proof of which seller business authorizes the worker for delivery operations |
| Delivery authorization | Seller/admin authorization exists; no delivery permission | Least-privilege delivery permission distinct from generic business access and admin logistics authority |
| Assignment | No seller-business-to-worker-to-order relation | Explicit order assignment, assignment status, scope, and reassignment/revocation behavior |
| Operational lifecycle | Order statuses exist, but no worker task lifecycle | Worker-visible pickup, transit, attempt, failure, and completion operations mapped to allowed order transitions |
| Portal/client surface | Buyer, seller, and admin clients only | Dedicated delivery surface or deliberately bounded existing surface, with session and navigation rules |
| Auditability | Tracking and financial audit exist; no delivery actor attribution | Actor, assignment, action, order, timestamp, and outcome audit records |
| Tracking integration | Order tracking/location projection exists, mostly synthetic | Decide how worker-generated tracking relates to existing order events and location rows |
| Handover integration | Buyer-bound QR verification exists | Decide whether a worker participates in handover without transferring buyer verification or escrow authority |

## 15. Architectural Invariants

The following are existing repository-backed invariants the next architecture must preserve:

- `users.role` remains a coarse identity boundary for buyer, seller, and admin unless a deliberate schema decision changes it.
- Seller business access is revalidated against live active membership, business status, owner status, deletion state, and company-email identity.
- Existing commerce and financial rows remain keyed by the preserved seller resource owner (`seller_id`); business membership currently maps employee sessions to that owner rather than rewriting order ownership.
- A seller employee must not gain cross-business access from a client-supplied business ID, JWT claim, or arbitrary frontend value.
- Seller order access is constrained to the business's seller-owned order data; seller confirmation is currently narrower than admin logistics mutation.
- Admin operational access requires a valid admin identity, active assignment, canonical team/module scope, and explicit permission.
- Admin assignment remains separate from seller-owned workforce affiliation.
- Order status history/tracking events and escrow financial records must remain transactionally coherent for mutations that affect escrow.
- Handover tokens are signed, buyer/order-bound, expiring, one-time, and consumed transactionally.
- Escrow release remains idempotent and auditable, with seller wallet/ledger/settlement consistency and freeze protection.
- Delivery operations must not directly become escrow operations without an explicit financial-boundary decision.
- Buyer order/tracking visibility remains buyer-scoped; a future worker surface must not inherit buyer access or expose unrelated orders.
- Existing admin logistics supervision and governed case handling must remain available independently of seller delivery workforce operations.

## 16. Open Questions

The repository cannot answer these without a deliberate architecture decision:

1. Is a delivery worker an existing seller `STAFF` member with an additional capability, a separate profile linked to a seller user, an external courier identity, or a new account class?
2. Can one worker belong to multiple businesses, and can one order have multiple delivery actors over time?
3. Who may create, accept, cancel, reassign, and revoke an order assignment: seller owner, manager, staff with a capability, admin, or a combination?
4. Is assignment required before `SHIPPED`, `OUT_FOR_DELIVERY`, or only before handover?
5. Which order statuses may a delivery actor mutate, and which transitions remain admin-only?
6. Does the worker see full buyer address/contact data, and what minimization/privacy rules apply?
7. Is worker location tracking real, opt-in, sampled, synthetic fallback, or external-carrier supplied?
8. Does the delivery actor scan the buyer QR, or does the buyer remain the only actor who verifies the buyer-bound token?
9. Does a delivery completion event only produce an order/tracking event, or may it trigger a separate handover workflow? It must not directly release escrow without a financial decision.
10. What delivery failure, retry, return-to-seller, and re-delivery states are required?
11. Should delivery worker suspension/revocation be independent of seller membership suspension/revocation?
12. What retention, audit, and dispute evidence is required for worker actions and location data?
13. Should seller-owned delivery operations live in the seller portal, a new delivery portal, or a dedicated mobile client?
14. How should third-party `courier_partner` metadata coexist with seller-owned worker assignment?
15. Should the backend admin status endpoint enforce the same non-financial status restriction currently enforced by the Electron client type contract?

## 17. Recommendation for Next Job

**Recommendation: architecture design, preceded by a short decision record for the open identity and assignment questions.**

The current repository state is sufficiently established to design the boundary without rediscovering the existing implementation. The next job should design candidate identity/affiliation/assignment models and compare their authorization, privacy, audit, tracking, handover, and escrow implications. It should not begin schema or route implementation until the questions above are resolved.

A further broad investigation is not necessary unless a decision-maker cannot answer the identity, employment/contractor, assignment ownership, or handover-participation questions. The implementation boundary should remain unchanged during that design job: seller business membership, admin Governed Model A, buyer QR verification, and escrow services are existing components to integrate with, not interchangeable Delivery Actor models.

## Completion Criteria Check

| Required question | Result |
|---|---|
| What currently performs fulfillment? | Seller confirmation plus admin Fulfillment & Logistics services; no seller delivery workforce |
| What performs delivery-adjacent operations? | Admin logistics/status services, order tracking helpers, buyer tracking/QR/receipt services, and escrow job |
| What identity represents the person performing those operations? | Admin identity for admin operations; buyer identity for buyer handover; no delivery-worker identity |
| Does seller-owned delivery workforce identity exist? | **NO — MISSING** |
| Does delivery assignment exist? | **NO — MISSING** |
| Does delivery-specific authorization exist? | **NO — MISSING** |
| Does a delivery-specific portal/client exist? | **NO — MISSING** |
| What tracking can be reused? | `order_tracking`, `order_tracking_locations`, status broadcasts, buyer tracking map |
| What QR handover can be reused? | Signed, expiring, one-time buyer/order-bound handover token flow |
| What escrow boundaries remain unchanged? | `EscrowService`, wallet/ledger/settlements, buyer/admin release paths, automatic release job, freeze/refund controls |
| What belongs to seller? | Seller-owned order visibility and confirmation; business/member governance |
| What belongs to a future Delivery Actor? | Not yet defined; must be assignment-scoped delivery operations, not assumed from current metadata |
| What belongs to Admin? | Platform logistics supervision, governed order/logistics operations, cases, and platform/financial oversight according to assignment |
| Which documentation is stale or contradictory? | Seller lifecycle wording and the backend-vs-Electron admin status boundary, as classified in Section 13 |
| What remains unresolved? | Identity type, affiliation, assignment ownership/scope, lifecycle, privacy, portal, tracking, handover participation, and status authority |
