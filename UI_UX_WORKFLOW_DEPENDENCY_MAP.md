# TrustNest UI/UX Workflow Dependency Map

## 1. Control and scope

| Field | Value |
|---|---|
| Repository | [CreatorXY1/trust-nest](https://github.com/CreatorXY1/trust-nest) |
| Source baseline | [6ecedb69f211513ada8764b2d84210f8554b1f30](https://github.com/CreatorXY1/trust-nest/commit/6ecedb69f211513ada8764b2d84210f8554b1f30) |
| Purpose | Map consequential UI actions to frontend services, backend routes and permission/readiness boundaries |
| Status | Source cross-reference; runtime verification not performed |
| Code changes | None |

This is a UI preservation map, not a full backend security audit. It records what current source wires together. A source-only review cannot prove live authorization, deployment state, rendered behavior or end-to-end operation.

Evidence labels: **VERIFIED-SOURCE** means the file, handler, route or guard exists at the pinned revision. **PARTIAL** means one or more links in the chain or runtime outcome remain unverified. **UNKNOWN-RUNTIME** means source inspection alone cannot establish the live result.

## 2. Top-level trust boundaries

| Surface | Source path | Redesign constraint | State |
|---|---|---|---|
| Buyer and Store Hub web application | src/main.jsx → src/App.jsx → layout/guard → page → src/services/api.js → /api backend | Preserve route behavior and portal/role redirects; keep endpoint contracts and failure states intact. | VERIFIED-SOURCE; runtime PARTIAL |
| Browser identity/session | src/context/AuthContext.jsx → authAPI → /auth/*; stores user, sellerContext and storeHubContext separately | Preserve OTP, trusted-device/Remember Me, context resolution, session cleanup and socket lifecycle. | VERIFIED-SOURCE; runtime PARTIAL |
| Seller orders and delivery | Seller page handler → sellerAPI/deliveryAPI → backend route → seller/business/worker middleware + readiness → service/boundary | Keep ownership, permitted states, version/idempotency data and fail-closed readiness responses. | VERIFIED-SOURCE; runtime PARTIAL |
| Manager/workforce/catalog/payout | Store Hub panels → authAPI → /api/store-hub/* → Manager/business-context checks + readiness | Keep Manager, Seller and Delivery Worker distinct; preserve business scoping and role-specific actions. | VERIFIED-SOURCE; runtime PARTIAL |
| Admin Electron | Renderer → window.adminApi → preload typed IPC → main-process ipcHandlers and payload schemas → main-process apiClient → protected backend routes | Do not bypass IPC, expose main-process credentials to renderer or weaken server-side authority. | VERIFIED-SOURCE; end-to-end runtime PARTIAL |

## 3. Buyer purchase and order workflows

| Visible action | UI/service path | Backend route and guard | Visual-only preservation requirements | State |
|---|---|---|---|---|
| Browse/search products | HomePage/product pages → productsAPI | Product routes; public reads | Keep product identity, stock, price/discount, seller attribution, filter behavior, image fallback and empty/error/retry state. | PARTIAL |
| Add to cart | ProductCard → CartContext | Client-side cart; order validation remains server-side | Preserve out-of-stock state, add-success feedback and quantity semantics. | PARTIAL |
| Place order | CheckoutPage → ordersAPI.create → POST /api/orders | backend/src/routes/buyer.routes.cjs: auth + requireBuyerAccount → BuyerController/BuyerService | Preserve address selection, order payload, payment method, busy/disabled state, duplicate-submit prevention and failure feedback. | VERIFIED-SOURCE |
| Checkout idempotency | CheckoutPage stores checkoutKey and a fingerprint in session storage, then sends the key in the order payload | Order service is authoritative for duplicate order handling | Do not remove or rename checkout key/fingerprint behavior during styling. Preserve retry/reset semantics. | VERIFIED-SOURCE; runtime replay UNKNOWN |
| Card payment | Create order → paymentsAPI.createIntent (POST /api/payments/intent) → Stripe confirmation → paymentsAPI.confirm (POST /api/payments/confirm) | Buyer routes use auth + requireBuyerAccount; BuyerController/BuyerService and escrow integration handle the server operation | Checkout currently expects PAYMENT_HELD before its card flow reports protected-payment success. Preserve this condition and provider errors. | VERIFIED-SOURCE |
| GCash/Maya payment | CheckoutPage → paymentsAPI.createXendit (POST /api/payments/xendit) → browser redirect | Buyer route auth/requireBuyerAccount and Xendit flow/webhook | Preserve the external redirect and failure/return behavior. Do not substitute mock visual success. | VERIFIED-SOURCE; provider runtime UNKNOWN |
| Cash on delivery | Order creation with paymentMethod COD; UI finishes after order-creation response | Buyer order service COD branch | Keep COD distinct from card/Xendit escrow setup. | VERIFIED-SOURCE |
| Confirm receipt | OrderPages → ordersAPI.confirmReceipt → POST /api/orders/:id/confirm-receipt | Buyer route: auth + requireBuyerAccount → BuyerController/BuyerService | Consequential action. Preserve eligibility, busy state, server outcome and clear wording. Current UI success copy says the order completes and escrow is released. | VERIFIED-SOURCE; runtime transaction UNKNOWN |
| Open dispute | OrderPages → disputesAPI.create → POST /api/disputes | backend/src/routes/dispute.routes.cjs → authenticated-user routes → DisputeController/DisputeService | Preserve description validation, feedback, evidence options and clear wording about the hold/review workflow. | VERIFIED-SOURCE |
| Upload order evidence | OrderPages → ordersAPI.uploadEvidence → POST /api/orders/:id/evidence | Buyer evidence route: auth + requireBuyerAccount + upload middleware | Preserve progress, file errors/retry and evidence refresh. | VERIFIED-SOURCE |
| Submit review | OrderPages → ordersAPI.submitReview → POST /api/orders/:orderId/review | Buyer review route: auth + requireBuyerAccount | Preserve selected product, rating/body validation and success/error states. | VERIFIED-SOURCE |

Primary sources: [CheckoutPage.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/checkout/CheckoutPage.jsx), [OrderPages.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/orders/OrderPages.jsx), [api.js](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/services/api.js), [buyer.routes.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/routes/buyer.routes.cjs), [dispute.routes.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/routes/dispute.routes.cjs).

## 4. Store Hub Manager, Seller and Delivery Worker workflows

| Visible action | UI/service path | Backend boundary | Redesign constraint | State |
|---|---|---|---|---|
| Store Hub login | StoreHubLoginPage → AuthContext.login → authAPI.login | /auth/login; employee ID/password UI plus OTP/trusted-device logic | Preserve employee ID casing, password reveal, Remember Me, OTP, reset, recovery and invited-account links. | VERIFIED-SOURCE |
| Business registration | StoreHubBusinessRegistrationPage → authAPI registration methods | POST /api/store-hub/business-registration; owner verification and per-business legal-details/document/submit routes; registration/workforce readiness | Preserve wizard steps, owner/business distinction, file upload, validation, review status and readiness errors. | VERIFIED-SOURCE |
| Manager workforce | ManagerWorkforcePanel → workforce/invitation/status/revoke methods | /api/store-hub/workforce*; authenticated manager setup and WORKFORCE readiness | Preserve active business scope, invitation/status actions, confirmation and unavailable/error states. | VERIFIED-SOURCE |
| Manager catalog | ManagerProductCatalogPanel → catalog list/create/update/image/status methods | /api/store-hub/catalog*; source route lets MANAGER and SELLER read, while mutation routes require MANAGER plus readiness | Keep Manager edit controls distinct from Seller read/display capabilities. Preserve SKU, price, stock, images and specs/variants validation. | VERIFIED-SOURCE |
| Store Hub payout | Manager/Seller panel → payout overview/change request/destination methods | GET /api/store-hub/payout permits MANAGER/SELLER; Seller requests changes; Manager reviews requests/submits destination; PAYOUT readiness | Payout destination/configuration is not escrow movement. Keep these actions visually distinct. | VERIFIED-SOURCE |
| Seller order confirmation | SellerOrdersPage sets status CONFIRMED → sellerAPI.updateOrderStatus → PATCH /api/seller/orders/:id/status | auth + requireSellerType('business') + commerce/order-mutation readiness; OrderService uses application transition boundary/order-state validation and verifies business ownership | Preserve allowed-state button logic, note, busy state and server-returned status. Do not invent generic status controls. | VERIFIED-SOURCE |
| Seller starts delivery | SellerOrdersPage → sellerAPI.startOrderDelivery → POST /api/seller/orders/:id/delivery | auth + business seller + commerce/order-mutation/delivery readiness; service requires business/actor context, validates ownership and rejects multi-business orders with 409 | Preserve eligible states and single-business restriction; never imply every order can start delivery. | VERIFIED-SOURCE |
| Seller assigns delivery worker | DeliveryWorkspacePage is imported into SellerOrdersPage as an assignment panel → deliveryAPI | deliveryTask.routes.cjs applies business-seller scope, readiness, version/idempotency validation | This is a nested order/workspace surface, not a route inferred from filename. Preserve assignment versions and action feedback. | VERIFIED-SOURCE |
| Delivery worker task lifecycle | DeliveryWorkerPortalPage + DeliveryTaskViews → list/accept/decline/start/outcome/complete API calls | deliveryTask.routes.cjs: auth + requireStoreHubRole('DELIVERY_WORKER') + DELIVERY_EXECUTION readiness; evidence routes separately scoped | Preserve task ownership, legal sequence, evidence, idempotency and completion endpoint. Do not substitute generic order-status editing. | VERIFIED-SOURCE |
| Seller escrow legacy route | /seller/escrow route exists, but operational Store Hub seller context is redirected away; legacy backend endpoints use requireLegacySellerOnly | Context-sensitive frontend guard + backend legacy-seller guard | Test a legacy seller and current Store Hub seller separately before cleanup or redesigning the route. | VERIFIED-SOURCE; reachability runtime UNKNOWN |

Primary sources: [StoreHubRoleLayout.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/layout/StoreHubRoleLayout.jsx), [SellerLayout.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/layout/SellerLayout.jsx), [SellerOrdersPage.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/seller/SellerOrdersPage.jsx), [DeliveryWorkerPortalPage.jsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/delivery/DeliveryWorkerPortalPage.jsx), [OrderService.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/services/OrderService.cjs), [order.routes.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/routes/order.routes.cjs), [deliveryTask.routes.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/routes/deliveryTask.routes.cjs), [storeHub.routes.cjs](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/backend/src/routes/storeHub.routes.cjs).

## 5. Admin Electron trust boundary

### 5.1 IPC path

1. Renderer uses the typed window.adminApi surface.
2. admin_electron/preload/index.ts maps methods to enumerated ADMIN_CHANNELS through ipcRenderer.invoke.
3. admin_electron/main/ipcHandlers.ts applies payload schemas and a shared authenticated wrapper for protected operations. Credentials remain in main-process secure storage rather than being handed to renderer.
4. admin_electron/main/apiClient.ts issues backend requests and rejects insecure non-loopback backend URLs.
5. Backend route middleware remains authoritative for assignment, module, permission, role/business readiness and action-specific checks.

Source links: [App.tsx](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/App.tsx), [preload/index.ts](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/preload/index.ts), [ipcHandlers.ts](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/main/ipcHandlers.ts), [apiClient.ts](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/main/apiClient.ts), [ipc-contracts.ts](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/shared/ipc-contracts.ts).

### 5.2 Admin workflow mapping

| Module/view | IPC/API mapping | Backend boundary | Design constraint | State |
|---|---|---|---|---|
| Dashboard | DashboardView → dashboard IPC → GET /api/admin/overview | Governed Admin assignment/module middleware | Current view describes global metrics and says role-scoped team command centers are planned; do not imply team-scoped figures without evidence. | VERIFIED-SOURCE |
| Disputes | DisputesView → list/detail/update channels → /api/admin/disputes* | disputes module + separate permission checks; formal resolution endpoints differ from operational status update | Distinguish investigation/status edit from resolution. Preserve evidence, notes, confirmation and forbidden/error results. | VERIFIED-SOURCE |
| Legacy Seller Approval | SellersView → seller IPC → /api/admin/sellers* | Seller view/action/approval permission gates | This is explicitly legacy seller approval, not Store Hub owner document review. Keep these workflows distinct. | VERIFIED-SOURCE |
| Products | ProductsView → product review/fee policy IPC → /api/admin/product-category/* and escrow fee-policy routes | Marketplace & Catalog module/permission checks | Product moderation and fee-policy management are separate actions; preserve required notes and action results. | VERIFIED-SOURCE |
| Store Hub registration/documents | StoreHubRegistrationsView → registration/document IPC → /api/admin/store-hub/business-registrations* | store_hub module + business verification view/review permissions + readiness | Document review, business review, Manager provisioning, deletion and permanent purge are separate actions. Keep reason fields and typed purge confirmation. | VERIFIED-SOURCE |
| Store Hub payout destination | StoreHubPayoutsView nested under Payments → payout review IPC → /api/admin/store-hub/payout-destinations* | payments module + store_hub.payout_destinations.view/review + PAYOUT readiness | Reviewing a destination is not releasing/refunding escrow. Make the boundary explicit in labels and layout. | VERIFIED-SOURCE |
| Manager recovery | StoreHubManagerRecoveryView → recovery IPC → /api/admin/store-hub/manager-recovery* | store_hub_recovery module + Trust/Safety view/decision permission and readiness | Distinguish intake, review and decision; do not imply the request itself changes ownership. | VERIFIED-SOURCE |
| Existing-account transitions | StoreHubAccountTransitionsView → case intake/decision/recusal/appeal/closeout IPC → /api/admin/store-hub/account-transition-cases* | View/intake/decision permissions plus Phase C authorization and readiness; the source describes a closed default when no explicit Phase C authority provider exists | Keep unavailable/blocked/UNRESOLVED explicit. Do not imply success for fail-closed 503 outcomes. | VERIFIED-SOURCE; runtime UNKNOWN |
| Collaboration | CollaborationView → typed docket/RFI/grant/attachment IPC → /api/admin/cases/* and /api/admin/rfis/* | Active assignment + cases module + distinct cases.* permissions | Case collaboration does not grant operational order/payment/dispute authority. | VERIFIED-SOURCE |
| Payments & Escrow | PaymentsView → typed IPC → /api/admin/escrow*, /api/admin/reports/escrow; POST action channels | payments module + per-action FINANCE_AND_ESCROW permission + EscrowController/Service | Release, full refund, partial refund, freeze and adjustment are distinct high-consequence actions; preserve reason, submitting, success, failure and denial. | VERIFIED-SOURCE |

## 6. Confirmed source/UI discrepancies for design review

### A. Admin Orders / Fulfillment & Logistics is not an active screen in this source baseline

At the pinned revision, backend/src/bootstrap/registerRoutes.cjs calls registerOrderRoutes, and backend/src/routes/order.routes.cjs registers Seller order list/status/delivery routes only. server.cjs has no matching /api/admin/orders or /api/admin/logistics route registration strings. Current AdminShell has no OrdersView or Logistics module. Some older project reports and architecture docs still describe these historic surfaces.

**Stitch decision:** do not design an Admin Orders/Fulfillment screen as current functionality unless the owner explicitly approves restoration. This is a finding about current source reachability, not proof that the historical F-01 investigation or deployment exposure is resolved. Reconcile historic F-01 records separately.

### B. Payments has API/IPC surfaces without visible tab controls

PaymentsView declares monitoring, audit and reports as possible Tab values, and preload/ipcHandlers/apiClient expose corresponding methods. However, the rendered TABS list only offers Overview, Escrow Ledger, Settlements and Store Hub Payout Review, with no render branches for monitoring/audit/reports in the inspected view. Treat monitoring/audit/reports as API/IPC-present but UI-unreachable here; do not generate them as current screens without owner decision.

### C. Payments action buttons are not filtered by individual permission in the current renderer

AdminShell passes api, onAuthError and onForbidden to PaymentsView but does not pass effectivePermissions. PaymentsView renders Release, Full Refund, Partial Refund and Freeze buttons without per-action permission checks. The backend still checks each action separately.

backend/middleware/adminPolicy.cjs grants Finance TEAM_MEMBER escrow.release and escrow.freeze; refund, partial refund and adjustment appear in Finance TEAM_LEADER grants. A module-authorized team member can therefore see actions they do not have authority to execute and discover the denial only after the request. This is an apparent UI affordance/feedback mismatch, not evidence of a backend bypass. During redesign, either render only actions allowed by verified permission context or show a clear disabled explanation while retaining server-side enforcement.

### D. Payout destination review differs from escrow movement

StoreHubPayoutsView is nested under the Payments module but uses store_hub.payout_destinations.view/review permissions; these are distinct from escrow.release/refund permissions. Do not combine the actions or use ambiguous labels such as a generic “Approve payment”.

## 7. Component reachability findings

| File/surface | Source linkage | Classification |
|---|---|---|
| src/pages/seller/SellerInventoryPage.jsx | Imported by SellerProductsPage.jsx | Embedded inventory subview; not an independent route in App.jsx. |
| src/pages/seller/DeliveryWorkspacePage.jsx | Imported in SellerOrdersPage.jsx as an assignment panel | Nested seller-order delivery surface, not a standalone route inferred from its filename. |
| src/pages/seller/SellerLoginPage.jsx | Not rendered by App.jsx route table; /seller/login redirects to Store Hub login; found in tests/docs | Legacy/test-only candidate; complete production import check is still required before any deletion. |
| src/pages/seller/SellerRegistrationPage.jsx | Not rendered by current App.jsx route table; seller registration path redirects to Store Hub business registration | Legacy/test-only candidate; do not design as a live workflow without approval. |
| DeliveryPortalAuthLayout export | Defined in DeliveryPortalLayout.jsx but not used as a wrapper by the current App.jsx route tree | Possibly unused shell; preserve until whole-repo reference/test search is complete. |
| ComingSoonPage.jsx | Present in tree, not in current App.jsx route table | Not a separately routed screen in this baseline; indirect use still requires search. |
| src/App.css | Exists, but src/main.jsx imports index.css, marketplace.css and seller-public.css rather than App.css | Potential orphan stylesheet; indirect references are not fully reconciled. |
| SellerEscrowPage.jsx | Route exists; operational Store Hub seller context redirects away, while legacy backend escrow routes use requireLegacySellerOnly | Context-dependent legacy surface; test both account models before changes. |

## 8. Runtime and test verification backlog

- [ ] Exercise cross-portal routing, seller portal authorization, Store Hub registration/guest layout and Admin IPC tests.
- [ ] Test Finance TEAM_MEMBER and TEAM_LEADER accounts; record which action buttons render and actual server response for each disallowed action.
- [ ] Decide whether monitoring/audit/reports should be exposed, deferred or removed from typed APIs.
- [ ] Obtain runtime evidence for the Admin transition fail-closed state.
- [ ] Complete whole-repository import/reference searches before classifying candidate legacy components as dead.
- [ ] Render Buyer desktop/tablet/mobile states; render Store Hub manager/seller/delivery roles; render Admin Electron at its actual desktop viewport.
- [ ] Capture loading, empty, error, success, disabled, forbidden, open/submitting/closed modal and keyboard-focus states for consequential flows.
- [ ] Run existing targeted tests and record results. No tests were run in this source-only pass.

## 9. Exit decision

**Source mapping: improved but PARTIAL.** The consequential Buyer, Store Hub Seller/Delivery and Admin payments/registration paths are mapped to their backend boundaries. The source also reveals UI/API mismatches that should be resolved during design review. Rendered appearance, complete import usage, end-to-end behavior and test status remain UNKNOWN. Keep work at planning/prototype stage until unresolved items are closed or explicitly accepted as unknown.


## 10. Targeted regression evidence to collect

The repository contains tests directly related to the route and action boundaries mapped above. These tests were **not executed during this review**; the commands below are a proposed targeted verification sequence for the local checkout at the pinned source revision.

### Web portal routing, auth and buyer payments

From the repository root:

\`\`\`bash
npx vitest --run src/test/unit/storeHubRoleRouting.test.jsx src/test/unit/storeHubGuestLayout.test.jsx src/test/unit/storeHubAuthEntryPoints.test.jsx src/test/unit/sellerPortalAuthorization.test.js src/test/unit/sellerPortalNavigation.test.jsx src/test/unit/StoreHubPayoutPanel.test.jsx src/test/integration/buyerPaymentFlow.test.js src/test/integration/crossPortalAuth.test.jsx
\`\`\`

Relevant existing coverage includes role-specific Manager/Seller/Delivery routing, portal conflict behavior, buyer-session exclusion from Store Hub entry points, Employee ID login/reset wiring, trusted-device/OTP boundaries, seller membership scoping, Store Hub payout controls and buyer payment/idempotency/provider validation.

### Backend order, payout and readiness boundaries

\`\`\`bash
node --test backend/src/services/__tests__/SellerOrderStateTransition.test.cjs backend/src/services/__tests__/StoreHubPayoutService.test.cjs backend/src/routes/__tests__/storeHubReadinessRouteMapping.test.cjs
\`\`\`

This is targeted Node test coverage for version-fenced Seller order confirmation, transition-boundary usage/idempotency, payout tenant scope and credential masking, and route readiness group mapping.

### Admin Electron IPC and module navigation

\`\`\`bash
npm run admin:electron:test
\`\`\`

The configured Admin test suite includes \`admin_electron/tests/ipc.test.ts\` and \`admin_electron/tests/operationalTeamsSmoke.test.tsx\`. Those tests exercise allowlisted IPC, input validation/sanitization and navigation by role/team. The suite command does not prove every live backend permission or production behavior.

### Financial integration

\`\`\`bash
npm run test:financial:service
\`\`\`

For PostgreSQL/HTTP integration only, run the repository's dedicated financial integration scripts against an explicitly approved disposable non-production test database. Do **not** point destructive/reset-oriented tests at production or a shared capstone dataset. \`npm run test:financial\` includes service, PostgreSQL and HTTP/RBAC stages and may require local DB/provider configuration.

### Known test gap to address before implementation

- The inspected Admin test set includes IPC and team-navigation checks, but the source search did not identify a dedicated PaymentsView assertion that action visibility matches the active assignment's per-action permissions, or an assertion explaining the undeclared-in-renderer monitoring/audit/reports tabs.
- Add or nominate targeted tests for a Finance TEAM_MEMBER versus TEAM_LEADER: visible/disabled states for Release, Freeze, Refund and Partial Refund; server-authoritative 403 response; and whether monitoring/audit/reports are intentionally deferred or should be surfaced.
- Tests must assert workflow semantics and access outcomes, not just CSS classes.

## 11. Runtime screenshot evidence matrix

Capture screenshots from a running local/test instance after confirming the database is non-production. Mask all personal/business documents, emails, addresses, order IDs, account identifiers and sensitive financial data before sharing.

| Interface/role | Minimum evidence | Viewports/states |
|---|---|---|
| Buyer/public | Homepage, product listing/detail, cart, checkout/payment selection, order detail, dispute/evidence UI | Desktop; narrow/mobile for public discovery, cart and checkout; include loading/empty/error/success where safe |
| Store Hub login/registration | Login, employee ID validation, business registration wizard (at least one intermediate step + validation error), owner verification/recovery/setup | Desktop and narrow web; do not include real OTPs, tokens or business documents |
| Manager | Manager workspace with business context, verification/document status, workforce panel, catalog/payout view | Desktop and narrow web; show role-appropriate actions; mask tenant/customer information |
| Seller | Seller dashboard, product/inventory view, order list with one eligible and one ineligible state if safe, embedded delivery-assignment panel | Desktop and narrow web; show role-specific navigation and disabled/blocked/error states |
| Delivery Worker | Task list and task details including allowed next action/evidence state; empty/unavailable or error state if reproducible | Desktop and narrow web; no customer address or private evidence shown |
| Admin — role/assignment | Startup/login or assignment-required state, dashboard shell/navigation with one representative assigned role | Native Admin window at its normal desktop size; include no-access and connectivity states if reproducible |
| Admin — finance | Payments overview and action dialog with each relevant Finance role; payout destination review as a distinct screen | Native desktop; mask order/account identifiers; capture team-member and team-leader permission-visible differences |
| Admin — operations/governance | Store Hub registration/document review, disputes detail/action dialog, account-transition blocked/unavailable state, collaboration case/RFI | Native desktop; scrub document contents, emails and case data |

Each image should be labelled with route/view, role/assignment, viewport size, theme, relevant seed scenario, and whether the state was reproduced or mocked. Mocked visual states are useful for UI design but are not production/runtime verification.

## 12. CI/runtime evidence available in this pass

The GitHub combined commit-status endpoint returned an empty status list for the inspected \`main\` head and the documentation branch head. This means no individual status checks were reported by that endpoint; it does **not** establish that tests passed or that required CI jobs were successful. No local tests, browser session, role-specific runtime checks or screenshot capture were executed here.
