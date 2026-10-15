# TrustNest UI/UX Baseline Inventory

## Document control

| Field | Value |
|---|---|
| Repository | [CreatorXY1/trust-nest](https://github.com/CreatorXY1/trust-nest) |
| Baseline branch | `main` |
| Baseline commit | [`6ecedb69f211513ada8764b2d84210f8554b1f30`](https://github.com/CreatorXY1/trust-nest/commit/6ecedb69f211513ada8764b2d84210f8554b1f30) |
| Baseline commit timestamp | 2026-10-15 15:07:13 UTC |
| Inventory state | Initial source pass; reconciliation incomplete |
| Code changes | None |
| Runtime/browser validation | Not performed in this inventory pass |

All source links in this document are pinned to the baseline commit where practical. Do not replace the baseline with the current branch tip without recording the new SHA and rechecking changed files.

## 1. Status and evidence rules

- **VERIFIED-SOURCE** — the named file, route declaration, import, or behavior is present in the pinned source.
- **PARTIAL** — source evidence exists, but its full usage, dependencies, authorization contract, or all states have not been traced.
- **UNKNOWN-RUNTIME** — source inspection alone cannot establish the rendered appearance, browser behavior, responsive result, live backend result, or production authorization outcome.
- **NOT-FOUND-IN-SCAN** — no matching item was found in the scanned tree/search; this is not proof that no indirect use exists.

This document is an inventory, not a security certification. A frontend route guard or hidden button is not proof of backend authorization.

## 2. Application topology

| Interface | Source root | Entry point / routing | View and style boundaries | State |
|---|---|---|---|---|
| Buyer Website | `src/` | [`src/main.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/main.jsx), [`src/App.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/App.jsx) | Shared `Layout`, Navbar/Footer, pages, reusable UI, marketplace CSS | VERIFIED-SOURCE |
| Store Hub | Same `src/` React/Vite app | Routes and context/role guards in `src/App.jsx`, `StoreHubRoleLayout.jsx`, `SellerLayout.jsx`, `DeliveryPortalLayout.jsx` | Manager panels, seller workspace, delivery workspace, shared auth/context | VERIFIED-SOURCE; end-to-end boundary audit PARTIAL |
| TrustNest Admin | `admin_electron/` | [`admin_electron/renderer/src/main.tsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/main.tsx), [`App.tsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/App.tsx) | Electron main/preload/shared IPC contracts; React renderer views; separate `admin.css` | VERIFIED-SOURCE; IPC-to-backend mapping PARTIAL |

**Architecture implication:** Buyer and Store Hub are distinct portal experiences inside one web app. Do not count each portal as a separate deployable frontend. Admin is a separate Electron app.

## 3. Route and screen register

Routes below are derived from [`src/App.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/App.jsx). The source contains 57 route declarations and 56 distinct path strings because `/login` is declared in two host-conditional branches. This is not, by itself, evidence of a runtime collision.

### 3.1 Public marketplace and shared account routes

| Path | Source view | Layout / boundary | State |
|---|---|---|---|
| `/` | `HomePage` on marketplace host; redirects to `/delivery` on delivery host | `Layout` | VERIFIED-SOURCE |
| `/about` | `AboutPage` | `Layout` | VERIFIED-SOURCE |
| `/products` | `ProductListPage` | `Layout` | VERIFIED-SOURCE |
| `/products/:id` | `ProductDetailPage` | `Layout` | VERIFIED-SOURCE |
| `/stores` | `StoreSearchPage` | `Layout` | VERIFIED-SOURCE |
| `/cart` | `CartPage` | `Layout` | VERIFIED-SOURCE |
| `/login` | `LoginPage` on the ordinary host; `StoreHubLoginPage` in the delivery-host branch | Host-conditional route branch | VERIFIED-SOURCE; runtime host behavior UNKNOWN-RUNTIME |
| `/register` | `RegisterPage` | `Layout` | VERIFIED-SOURCE |
| `/forgot-password` | `ForgotPasswordPage` | `Layout` | VERIFIED-SOURCE |
| `/reset-password` | `ResetPasswordPage` | `Layout` | VERIFIED-SOURCE |
| `/verify-email` | `VerifyEmailPage` | `Layout` | VERIFIED-SOURCE |
| `/auth/callback` | `OAuthCallbackPage` | `Layout` | VERIFIED-SOURCE |
| `*` | local `NotFound` route component | `Layout` route group | VERIFIED-SOURCE |

### 3.2 Buyer-authenticated routes

| Path | Source view | Guard | State |
|---|---|---|---|
| `/buyer` | Redirect to `/buyer/dashboard` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/buyer/dashboard` | `HomePage` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/checkout` | `CheckoutPage` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/orders` | `OrderListPage` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/orders/:id` | `OrderDetailPage` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/disputes` | `DisputesPage` | `BuyerProtectedLayout` | VERIFIED-SOURCE |
| `/messages` | `MessagesPage` | `ProtectedLayout` | VERIFIED-SOURCE |
| `/profile` | `ProfilePage` | `ProtectedLayout` | VERIFIED-SOURCE |
| `/feedback` | `FeedbackPage` | `ProtectedLayout` | VERIFIED-SOURCE |

### 3.3 Store Hub authentication, registration, and recovery

| Path | Source view | Layout / boundary | State |
|---|---|---|---|
| `/store-hub/login` | `StoreHubLoginPage` | `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/forgot-password` | `StoreHubForgotPasswordPage` | `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/reset-password` | `StoreHubResetPasswordPage` | `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/register-business` | `StoreHubBusinessRegistrationPage` | `StoreHubGuestLayout` with `allowBuyerRegistration` | VERIFIED-SOURCE |
| `/store-hub/verify-owner` | `StoreHubOwnerEmailConfirmationPage` | `Layout` + `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/manager-recovery` | `StoreHubManagerRecoveryPage` | `Layout` + `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/setup-account` | `StoreHubSetupAccountPage` | `Layout` + `StoreHubGuestLayout` | VERIFIED-SOURCE |
| `/store-hub/status` | `StoreHubStatusPage` | `StoreHubAuthenticatedLayout` | VERIFIED-SOURCE |
| `/manager` | `ManagerPortalPage` | `StoreHubRoleLayout role="manager"` | VERIFIED-SOURCE |

### 3.4 Seller workspace and legacy-path redirects

| Path | Source view / behavior | Guard | State |
|---|---|---|---|
| `/seller/onboarding` | `SellerOnboardingPage` | `SellerLayout` | VERIFIED-SOURCE |
| `/seller` | Redirect to `/seller/dashboard` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/dashboard` | `SellerDashboardPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/analytics` | `SellerAnalyticsPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/products` | `SellerProductsPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/orders` | `SellerOrdersPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/customers` | `SellerCustomersPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/messages` | `SellerMessagesPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/escrow` | `SellerEscrowPage` in route definition; current Store Hub context guard redirects away from this path | `SellerProtectedLayout` | VERIFIED-SOURCE; effective reachability requires route/runtime test |
| `/seller/disputes` | `SellerDisputesPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/settings` | `SellerSettingsPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/feedback` | `SellerFeedbackPage` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/listings` | Redirect to `/seller/products?tab=listings` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/inventory` | Redirect to `/seller/products?tab=inventory` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/appearance` | Redirect to `/seller/settings?tab=appearance` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/profile` | Redirect to `/seller/settings?tab=profile` | `SellerProtectedLayout` | VERIFIED-SOURCE |
| `/seller/login` | Redirect to `/store-hub/login` | Public route branch | VERIFIED-SOURCE |
| `/seller/register` | Redirect to `/store-hub/register-business` | `SellerAuthLayout` route group | VERIFIED-SOURCE |
| `/seller/register-business` | Redirect to `/store-hub/register-business` | `SellerAuthLayout` route group | VERIFIED-SOURCE |
| `/seller/forgot-password` | `ForgotPasswordPage portal="seller"` | `SellerAuthLayout` | VERIFIED-SOURCE |
| `/seller/reset-password` | `ResetPasswordPage portal="seller"` | `SellerAuthLayout` | VERIFIED-SOURCE |
| `/seller/auth/callback` | `OAuthCallbackPage` | `SellerAuthLayout` | VERIFIED-SOURCE |
| `/seller/register-guide` | `SellerRegistrationGuidePage` | `Layout` | VERIFIED-SOURCE |

### 3.5 Delivery routes

| Path | Source view / behavior | Guard | State |
|---|---|---|---|
| `/delivery` | `DeliveryWorkerPortalPage` | `DeliveryPortalProtectedLayout` | VERIFIED-SOURCE |
| `/delivery/login` | Redirect to `/store-hub/login` | Public route branch | VERIFIED-SOURCE |
| Delivery-host `/` | Redirect to `/delivery` | Host check in `App.jsx` | VERIFIED-SOURCE; runtime host behavior UNKNOWN-RUNTIME |

**Route caveats:** `DeliveryPortalAuthLayout` is exported from the delivery layout file but is not used as a route wrapper in the scanned `App.jsx`. That is an inventory observation, not an instruction to remove it. Test route behavior before any cleanup.

## 4. Web page and reusable component inventory

The following tree entries were present at the baseline. Route linkage and every internal component use are not all fully traced yet.

### 4.1 Reusable UI components

- [`src/components/ui/Avatar.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Avatar.jsx)
- [`Badge.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Badge.jsx)
- [`Button.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Button.jsx)
- [`ComingSoonPanel.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/ComingSoonPanel.jsx)
- [`Input.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Input.jsx)
- [`Modal.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Modal.jsx)
- [`Spinner.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/Spinner.jsx)
- [`ThemeToggle.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/ThemeToggle.jsx)
- [`TrustBadge.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/components/ui/TrustBadge.jsx)

### 4.2 Layouts, shell and navigation

- `src/components/layout/AnnouncementBar.jsx`
- `BrandLogo.jsx`
- `DeliveryPortalLayout.jsx`
- `Footer.jsx`
- `Layout.jsx`
- `Navbar.jsx`
- `SellerAuthLayout.jsx`
- `SellerLayout.jsx`
- `StoreHubRoleLayout.jsx`

### 4.3 Marketplace, home and cross-cutting components

- `src/components/Chatbot.jsx`
- `src/components/TusUploader.jsx`
- `src/components/account/AccountTransitionAppeals.jsx`
- `src/components/auth/BuyerSellerTransitionGuard.jsx`
- `src/components/auth/GoogleSignInButton.jsx`
- `src/components/auth/OtpVerificationModal.jsx`
- `src/components/auth/SaveDeviceModal.jsx`
- `src/components/buyer/EscrowBardge.jsx` (filename spelling as committed)
- `src/components/buyer/ProductCard.jsx`
- `src/components/delivery/DeliveryTaskViews.jsx`
- `src/components/home/CategoryQuickLinks.jsx`
- `HowItWorksSection.jsx`, `ProductSection.jsx`, `RailControls.jsx`, `SellerCTASection.jsx`, `SellerSpotlight.jsx`, `SocialProofStrip.jsx`, `SupportSection.jsx`, `TrustSignalsSection.jsx`, `WhyTrustNestSection.jsx`, `useHorizontalRail.js`
- `src/components/messages/PortalMessagesPage.jsx`
- `src/components/notifications/NotificationBell.jsx` and its CSS file

### 4.4 Page files

Buyer/public/auth page files present under `src/pages/` include `AboutPage.jsx`, `ComingSoonPage.jsx`, `HomePage.jsx`, auth pages (`ForgotPasswordPage`, `LoginPage`, `OAuthCallbackPage`, `RegisterPage`, `ResetPasswordPage`, `StoreHubForgotPasswordPage`, `StoreHubLoginPage`, `StoreHubResetPasswordPage`, `VerifyEmailPage`), `CartPage.jsx`, `CheckoutPage.jsx`, `DisputesPage.jsx`, `FeedbackPage.jsx`, `MessagesPage.jsx`, `OrderPages.jsx`, `ProductDetailPage.jsx`, `ProductListPage.jsx`, `ProfilePage.jsx`, and `StoreSearchPage.jsx`.

Seller page files present under `src/pages/seller/` include `DeliveryWorkspacePage.jsx`, `SellerAnalyticsPage.jsx`, `SellerCustomersPage.jsx`, `SellerDashboardPage.jsx`, `SellerDisputesPage.jsx`, `SellerEscrowPage.jsx`, `SellerFeedbackPage.jsx`, `SellerInventoryPage.jsx`, `SellerLoginPage.jsx`, `SellerMessagesPage.jsx`, `SellerOnboardingPage.jsx`, `SellerOrdersPage.jsx`, `SellerProductsPage.jsx`, `SellerRegistrationGuidePage.jsx`, `SellerRegistrationPage.jsx`, and `SellerSettingsPage.jsx`.

Store Hub page/panel files present under `src/pages/storeHub/` include `ManagerProductCatalogPanel.jsx`, `ManagerWorkforcePanel.jsx`, `StoreHubBusinessRegistrationPage.jsx`, `StoreHubManagerRecoveryPage.jsx`, `StoreHubOwnerEmailConfirmationPage.jsx`, `StoreHubPayoutPanel.jsx`, `StoreHubSetupAccountPage.jsx`, and `StoreHubVerificationPanel.jsx`. Delivery has `src/pages/delivery/DeliveryWorkerPortalPage.jsx` and `delivery-portal.css`.

**Not every page file above is an independent route.** Examples visible in source include a delivery-assignment workspace rendered from the seller order flow and a seller inventory view integrated into product management. These must be inventoried as nested/embedded screens, not blindly added as new routes.

## 5. Styling and theme inventory

| File | Observed role | State |
|---|---|---|
| [`src/index.css`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/index.css) | Tailwind theme, global CSS and shared base styles | VERIFIED-SOURCE |
| [`src/styles/marketplace.css`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/styles/marketplace.css) | Marketplace and home/product visual patterns; light/dark tokens and responsive media queries | VERIFIED-SOURCE |
| [`src/styles/seller-public.css`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/styles/seller-public.css) | Seller public/auth styling and theme variants | VERIFIED-SOURCE |
| `src/pages/seller/styles/material-dark.css` | Seller/delivery workspace design tokens, many component styles, breakpoints | VERIFIED-SOURCE |
| `src/pages/seller/delivery-workspace.css` | Delivery workspace styling | VERIFIED-SOURCE |
| `src/pages/delivery/delivery-portal.css` | Delivery worker portal styling | VERIFIED-SOURCE |
| `src/components/notifications/NotificationBell.css` | Notification bell styles | VERIFIED-SOURCE |
| `src/App.css` | Exists; not imported from the inspected `src/main.jsx` | PARTIAL; search for indirect import before classifying as unused |
| `admin_electron/renderer/src/styles/admin.css` | Separate Admin Electron theme, tokens and components | VERIFIED-SOURCE |

**Initial visual-system issue:** The buyer marketplace, public seller/auth pages, seller/delivery workspace, manager pages, and Admin Electron use different token namespaces, colors, spacing conventions, and sometimes embedded styles. Consolidation should be performed through a controlled token/component layer, not a blind global CSS replacement.

## 6. Admin Electron view inventory

Admin renderer entry: [`admin_electron/renderer/src/main.tsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/main.tsx). The renderer's view state machine is in [`App.tsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/App.tsx).

| View file | Purpose inferred from component name/source | State |
|---|---|---|
| `SplashScreen.tsx` | Startup/session-check state | VERIFIED-SOURCE |
| `LoginView.tsx` | Login | VERIFIED-SOURCE |
| `OtpChallengeView.tsx` | OTP challenge state | VERIFIED-SOURCE |
| `RegisterModal.tsx` | Enrollment-based registration modal | VERIFIED-SOURCE |
| `AssignmentRequiredView.tsx` | Authenticated account requiring a valid assignment | VERIFIED-SOURCE |
| `AdminShell.tsx` | Persistent sidebar, module navigation and view host | VERIFIED-SOURCE |
| `DashboardView.tsx` | Platform overview metrics, loading/error and refresh | VERIFIED-SOURCE |
| `DisputesView.tsx` | Dispute list/detail/status modal | VERIFIED-SOURCE |
| `UsersView.tsx` | User list, role filter and account/verification modals | VERIFIED-SOURCE |
| `AdminTeamView.tsx` | Team/member/assignment administration | VERIFIED-SOURCE |
| `CollaborationView.tsx` | Case dockets and requests for information | VERIFIED-SOURCE |
| `SellersView.tsx` | Legacy seller records/action workflow | VERIFIED-SOURCE |
| `ProductsView.tsx` | Product review and platform fee-related controls | VERIFIED-SOURCE |
| `PaymentsView.tsx` | Payments/escrow sections, actions and nested payout screen | VERIFIED-SOURCE |
| `StoreHubRegistrationsView.tsx` | Business registration/document review and verification | VERIFIED-SOURCE |
| `StoreHubAccountTransitionsView.tsx` | Existing-account transition case intake/decision | VERIFIED-SOURCE |
| `StoreHubManagerRecoveryView.tsx` | Manager recovery workflow | VERIFIED-SOURCE |
| `StoreHubPayoutsView.tsx` | Store Hub payout view embedded into Payments | VERIFIED-SOURCE |
| `BuyerSupportView.tsx` | Buyer support view | VERIFIED-SOURCE |

The visible shell contains six navigation group labels, one of which is Cross-Team Collaboration. A navigation group is not automatically an organizational team. Several views are nested tabs or conditional modules, so screen counts need a separate state/surface inventory.

## 7. High-risk workflow and integration map

These boundaries are visual-redesign constraints. Their underlying logic must remain unchanged in a UI-only task.

| Workflow | Source evidence | Redesign guardrail | State |
|---|---|---|---|
| Browser authentication/session | `src/context/AuthContext.jsx`, `src/utils/authSession.js`, `src/services/api.js` | Preserve OTP/remembered-device behavior, loading and expired-session redirects; validate host and role variants | PARTIAL |
| Buyer/Store Hub/seller/delivery routing | `src/App.jsx`, `Layout.jsx`, `StoreHubRoleLayout.jsx`, `SellerLayout.jsx`, `DeliveryPortalLayout.jsx` | Preserve interface-specific routes, access modes, redirects, and portal-conflict handling | PARTIAL |
| Product discovery/cart | `HomePage.jsx`, `ProductCard.jsx`, `CartPage.jsx`, `CartContext.jsx` | Preserve price/stock/product identity and add-to-cart feedback | PARTIAL |
| Checkout and payment | [`CheckoutPage.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/checkout/CheckoutPage.jsx), `src/services/api.js` | Preserve checkout-key/idempotency behavior, selected address, payment method, Stripe/Xendit/COD paths, and error handling. Successful card confirmation expects `PAYMENT_HELD` before completion | PARTIAL |
| Buyer order receipt/dispute/evidence | [`OrderPages.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/orders/OrderPages.jsx) | Receipt confirmation releases escrow in the reported UI message; opening a dispute freezes funds. These actions need explicit labels, confirmation, progress, error and success states | PARTIAL |
| Seller order confirmation/delivery | [`SellerOrdersPage.jsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/src/pages/seller/SellerOrdersPage.jsx) | Confirmation eligibility currently includes `PENDING` and `PAYMENT_HELD`. Delivery initiation is restricted in the UI to `CONFIRMED`/`PROCESSING` and a single seller count; preserve this and verify backend authority separately | PARTIAL |
| Delivery worker task workflow | `DeliveryWorkerPortalPage.jsx`, `DeliveryTaskViews.jsx`, `src/services/api.js` | Preserve task ownership, evidence, status, validation, loading and terminal states | PARTIAL |
| Admin authentication/assignment | `admin_electron/renderer/src/App.tsx`, `main/secureStore.ts`, `preload/index.ts`, `shared/ipc-contracts.ts` | Do not move credentials into the renderer or bypass assignment-required/session handling | PARTIAL |
| Admin payments/escrow | [`PaymentsView.tsx`](https://github.com/CreatorXY1/trust-nest/blob/6ecedb69f211513ada8764b2d84210f8554b1f30/admin_electron/renderer/src/views/PaymentsView.tsx) | Source exposes release/refund/partial-refund/freeze action types. Keep action scope, confirmation, permission failure, backend result and audit feedback visible; do not redesign semantics | PARTIAL |
| Admin registrations and account transitions | `StoreHubRegistrationsView.tsx`, `StoreHubAccountTransitionsView.tsx` | Preserve document review, rejection reasons, deletion/purge safeguards, decision rationale and conflict acknowledgement | PARTIAL |
| Admin IPC/backend boundary | `admin_electron/main/ipcHandlers.ts`, `preload/index.ts`, `shared/ipc-contracts.ts` | Renderer visuals may change; do not rename IPC operations, alter DTOs, move privileged calls into renderer, or weaken validation as part of UI work | PARTIAL |

## 8. Required runtime verification still outstanding

The following are **UNKNOWN-RUNTIME** until directly checked:

1. Rendered screenshot and viewport behavior for each route and important modal/expanded panel.
2. Actual role-specific visibility with representative buyer, manager, seller, delivery worker and Admin assignments.
3. Loading, empty, error, success, disabled, permission-denied, and retry states for each major screen.
4. Keyboard access, focus order/return, focus visibility, reduced-motion behavior and contrast in light/dark themes.
5. Whether stale/unrouted components are used indirectly and whether apparently duplicated layouts are still required.
6. End-to-end API/authorization behavior behind all visually exposed actions.
7. Existing unit/integration/e2e test baseline on the same revision. Tests were not run during this source inspection.

## 9. Exit criteria for completing this baseline

- [ ] All route declarations mapped to the correct layout, page component, role boundary, and redirects.
- [ ] Embedded subviews distinguished from actual routes.
- [ ] Each reusable component recorded with its consumers and styling source.
- [ ] Buyer, manager, seller, delivery and Admin role visibility mapped separately.
- [ ] Critical UI actions tied to handlers/API/IPC and authorization owner.
- [ ] Each important screen has an inventory of loading/empty/error/success/disabled/denied states.
- [ ] Visual and responsive behavior confirmed with runtime screenshots.
- [ ] Baseline tests and accessible interaction checks run or explicitly marked UNKNOWN.
- [ ] Proposed design system and Stitch plan reviewed before implementation.

**Current conclusion:** source topology and the principal route/component sets are identified. This is a useful initial source inventory, but it is not yet a complete visual/interaction baseline. No application files were changed and no tests were run.


## 10. Second-pass source reconciliation

The first route/component map has now been cross-referenced with the frontend service layer, current modular backend route registrations, Admin preload/IPC client and selected authorization policy.

**Detailed source map:** [UI_UX_WORKFLOW_DEPENDENCY_MAP.md](https://github.com/CreatorXY1/trust-nest/blob/docs/ui-ux-baseline-inventory/UI_UX_WORKFLOW_DEPENDENCY_MAP.md).

Confirmed findings at the pinned source revision:

1. **Embedded screens:** SellerInventoryPage is imported into SellerProductsPage, and DeliveryWorkspacePage is imported into SellerOrdersPage as a delivery-assignment panel. They must be inventoried as nested views, not additional routes solely because they are files.
2. **Redirected legacy auth pages:** current App.jsx redirects /seller/login to /store-hub/login and /seller/register to /store-hub/register-business. SellerLoginPage and SellerRegistrationPage are not rendered by the current route table; preserve the current redirects unless restoration is explicitly approved.
3. **Admin Orders screen/route is absent from current source assembly:** registerModularRoutes calls registerOrderRoutes, and backend/src/routes/order.routes.cjs registers seller order routes only. The current AdminShell has no OrdersView/Logistics module. Historic documents describing an Admin Orders/Fulfillment view must be reconciled separately and must not be treated as proof of current functionality or as evidence that the historic F-01 investigation is closed.
4. **Admin Payments tabs do not match all declared API/IPC methods:** monitoring, audit and reports methods exist in preload/IPC/apiClient, but the current PaymentsView only renders Overview, Escrow Ledger, Settlements and Store Hub Payout Review tabs. The three additional surfaces are not reachable through that view's tab list/render branches at this revision.
5. **Admin payment action visibility does not reflect each action permission:** PaymentsView exposes Release, Full Refund, Partial Refund and Freeze buttons without receiving effectivePermissions. Backend routes enforce distinct permissions, and current policy gives Finance TEAM_MEMBER escrow.release/freeze while refund/partial-refund/adjustment are TEAM_LEADER grants. Treat this as a UI affordance/permission-feedback mismatch; it is not evidence of a backend bypass.
6. **Payout-destination review is not escrow movement:** Store Hub payout review is nested under Admin Payments but uses store_hub payout-destination permissions, separate from escrow release/refund permissions.
7. **Runtime proof remains outstanding:** none of these source findings proves appearance, focus behavior, responsive behavior, production authorization or whether the expected live API outcomes occur. No tests were run as part of this pass.

A complete importer/reference audit, screenshot capture across role-specific live views and targeted test execution are still required before this inventory can be marked complete.
