# Phase 0A Backend Decomposition Audit

Recorded: 2026-06-22

## Remaining `server.cjs` Inventory

### Extracted Before Phase 0A

- Database bootstrap: `backend/db.cjs`
- App/bootstrap factory: `backend/src/app.cjs`
- Authentication/RBAC middleware: `backend/middleware/auth.cjs`
- Socket infrastructure: `backend/sockets/index.cjs`
- Upload middleware: `backend/src/middleware/uploads.cjs`
- System routes: `backend/src/routes/system.routes.cjs`
- Optional third-party integrations: `backend/src/config/integrations.cjs`
- Escrow release job factory: `backend/jobs/escrowRelease.cjs`

### Extracted In Phase 0A Batch 1

- Product routes: `backend/src/routes/product.routes.cjs`
- Product controller: `backend/src/controllers/ProductController.cjs`
- Product service: `backend/src/services/ProductService.cjs`
- Product SQL repository: `backend/src/repositories/ProductRepository.cjs`
- Notification routes: `backend/src/routes/notification.routes.cjs`
- Notification controller: `backend/src/controllers/NotificationController.cjs`
- Notification service: `backend/src/services/NotificationService.cjs`
- Notification SQL repository: `backend/src/repositories/NotificationRepository.cjs`

### Extracted In Phase 0A Batch 2

- Buyer routes: `backend/src/routes/buyer.routes.cjs`
- Buyer controller: `backend/src/controllers/BuyerController.cjs`
- Buyer service: `backend/src/services/BuyerService.cjs`
- Buyer SQL repository: `backend/src/repositories/BuyerRepository.cjs`

### Extracted In Phase 0A Batch 3

- Order routes: `backend/src/routes/order.routes.cjs`
- Order controller: `backend/src/controllers/OrderController.cjs`
- Order service: `backend/src/services/OrderService.cjs`
- Order SQL repository: `backend/src/repositories/OrderRepository.cjs`
- Shared order tracking helpers: `backend/src/utils/orderTracking.cjs`

### Extracted In Phase 0A Batch 4

- Seller routes: `backend/src/routes/seller.routes.cjs`
- Seller controller: `backend/src/controllers/SellerController.cjs`
- Seller service: `backend/src/services/SellerService.cjs`
- Seller SQL repository: `backend/src/repositories/SellerRepository.cjs`
- Seller helpers: `backend/src/utils/sellerHelpers.cjs`

### Extracted In Phase 0A Batch 5

- Escrow routes: `backend/src/routes/escrow.routes.cjs`
- Escrow controller: `backend/src/controllers/EscrowController.cjs`
- Escrow service: `backend/src/services/EscrowService.cjs`
- Escrow SQL repository: `backend/src/repositories/EscrowRepository.cjs`
- Escrow helpers: `backend/src/utils/escrowHelpers.cjs`

### Extracted In Phase 0A Batch 6

- Wallet routes: `backend/src/routes/wallet.routes.cjs`
- Wallet controller: `backend/src/controllers/WalletController.cjs`
- Wallet service: `backend/src/services/WalletService.cjs`
- Wallet SQL repository: `backend/src/repositories/WalletRepository.cjs`
- Wallet helpers: `backend/src/utils/walletHelpers.cjs`

### Extracted In Phase 0A Batch 7

- Dispute routes: `backend/src/routes/dispute.routes.cjs`
- Dispute controller: `backend/src/controllers/DisputeController.cjs`
- Dispute service: `backend/src/services/DisputeService.cjs`
- Dispute SQL repository: `backend/src/repositories/DisputeRepository.cjs`
- Dispute helpers: `backend/src/utils/disputeHelpers.cjs`

### Extracted In Phase 0A Batch 8

- Analytics routes: `backend/src/routes/analytics.routes.cjs`
- Analytics controller: `backend/src/controllers/AnalyticsController.cjs`
- Analytics service: `backend/src/services/AnalyticsService.cjs`
- Analytics SQL repository: `backend/src/repositories/AnalyticsRepository.cjs`
- Analytics helpers: `backend/src/utils/analyticsHelpers.cjs`

### Still Inline In `server.cjs`

- Auth routes: Google OAuth, register, login, admin bootstrap/register, password reset, profile, avatar, account deletion, seller onboarding, password update.
- Admin routes: admin verification review/suspend/reinstate (Verification domain).
- Messaging/chat routes: buyer conversation list/create/detail/reply/attachments, message edit/delete, seller conversation list/detail/reply.
- Trading routes: posts, media, comments, P2P chat, offers, contract generation, inspection branch selection, payment method, fulfillment, inspection result, payment intent, payment receipt confirmation, trading orders.
- Verification/trust routes: seller verification submit/status/detail/resubmit, trust score, seller profile.
- Startup helpers: idempotent `ensure*` database bootstraps, scheduled account deletion/archive checks, OAuth helpers, trust scoring helpers, trading helpers.

## Extraction Order

1. Product routes - complete in Batch 1.
2. Notification routes - complete in Batch 1.
3. Buyer routes - complete in Batch 2.
4. Orders - shared seller/admin order workflows and tracking helpers - complete in Batch 3.
5. Seller routes - activation, dashboard, catalog management, customers, reviews, seller messaging - complete in Batch 4.
6. Escrow - seller/admin/buyer escrow views and mutation workflows - complete in Batch 5.
7. Wallet - seller wallet reads - complete in Batch 6.
8. Disputes - buyer/seller/admin dispute lifecycle - complete in Batch 7.
9. Analytics - admin overview, finance, buyer support, product-category, risk/trust analytics - complete in Batch 8.
10. Remaining helpers - auth, verification/trust, trading, scheduled jobs, database ensure functions.

## Files Created In Batch 1

- `backend/src/routes/product.routes.cjs`
- `backend/src/controllers/ProductController.cjs`
- `backend/src/services/ProductService.cjs`
- `backend/src/repositories/ProductRepository.cjs`
- `backend/src/routes/notification.routes.cjs`
- `backend/src/controllers/NotificationController.cjs`
- `backend/src/services/NotificationService.cjs`
- `backend/src/repositories/NotificationRepository.cjs`

## Files Created In Batch 2

- `backend/src/routes/buyer.routes.cjs`
- `backend/src/controllers/BuyerController.cjs`
- `backend/src/services/BuyerService.cjs`
- `backend/src/repositories/BuyerRepository.cjs`

## Files Created In Batch 3

- `backend/src/routes/order.routes.cjs`
- `backend/src/controllers/OrderController.cjs`
- `backend/src/services/OrderService.cjs`
- `backend/src/repositories/OrderRepository.cjs`
- `backend/src/utils/orderTracking.cjs`

## Files Created In Batch 4

- `backend/src/routes/seller.routes.cjs`
- `backend/src/controllers/SellerController.cjs`
- `backend/src/services/SellerService.cjs`
- `backend/src/repositories/SellerRepository.cjs`
- `backend/src/utils/sellerHelpers.cjs`

## Files Created In Batch 5

- `backend/src/routes/escrow.routes.cjs`
- `backend/src/controllers/EscrowController.cjs`
- `backend/src/services/EscrowService.cjs`
- `backend/src/repositories/EscrowRepository.cjs`
- `backend/src/utils/escrowHelpers.cjs`

## Files Modified In Batch 1

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Files Modified In Batch 2

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Files Modified In Batch 3

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Files Modified In Batch 4

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Files Modified In Batch 5

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Buyer Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/cart` | `auth`, `requireBuyerAccount` | `BuyerController.listCart` | Static cart placeholder response |
| 2 | GET | `/api/orders` | `auth`, `requireBuyerAccount` | `BuyerController.listOrders` | `BuyerRepository.listOrders` |
| 3 | GET | `/api/orders/:id` | `auth`, `requireBuyerAccount` | `BuyerController.getOrderDetail` | `BuyerRepository.getOrderDetail` |
| 4 | GET | `/api/orders/:id/escrow` | `auth`, `requireBuyerAccount` | `BuyerController.getOrderEscrow` | `normalizeMoney`, escrow payment/settlement queries |
| 5 | GET | `/api/orders/:id/tracking-map` | `auth`, `requireBuyerAccount` | `BuyerController.getTrackingMap` | `buildSyntheticTrackingPoint`, tracking location/event queries |
| 6 | POST | `/api/orders` | `auth`, `requireBuyerAccount` | `BuyerController.createOrder` | `normalizeOrderPaymentMethod`, `appendOrderTrackingEvent`, `recordPaymentHeld`, `io.to('order:*')` |
| 7 | POST | `/api/orders/:id/confirm-receipt` | `auth`, `requireBuyerAccount` | `BuyerController.confirmReceipt` | `releaseOrderEscrow`, `appendOrderTrackingEvent`, `io.to('order:*')` |
| 8 | POST | `/api/feedback` | `auth` | `BuyerController.createFeedback` | `sanitizeText`, `resolveSenderRole`, `mapDbError` |
| 9 | GET | `/api/feedback/mine` | `auth` | `BuyerController.listMyFeedback` | `mapDbError` |
| 10 | GET | `/api/addresses` | `auth`, `requireBuyerAccount` | `BuyerController.listAddresses` | Address list query |
| 11 | POST | `/api/addresses` | `auth`, `requireBuyerAccount` | `BuyerController.createAddress` | `uuid`, default-address clearing |
| 12 | PUT | `/api/addresses/:id` | `auth`, `requireBuyerAccount` | `BuyerController.updateAddress` | Address update query |
| 13 | DELETE | `/api/addresses/:id` | `auth`, `requireBuyerAccount` | `BuyerController.deleteAddress` | Address delete query |
| 14 | POST | `/api/payments/intent` | `auth`, `requireBuyerAccount` | `BuyerController.createPaymentIntent` | `stripe`, `uuid`, order payment-intent update |
| 15 | POST | `/api/payments/confirm` | `auth`, `requireBuyerAccount` | `BuyerController.confirmPayment` | `recordPaymentHeld`, `appendOrderTrackingEvent` |
| 16 | POST | `/api/webhooks/stripe` | `express.raw({ type: 'application/json' })` | `BuyerController.handleStripeWebhook` | `stripe.webhooks.constructEvent`, `STRIPE_WEBHOOK_SECRET`, `recordPaymentHeld` |
| 17 | POST | `/api/orders/:id/evidence` | `auth`, `requireBuyerAccount`, `upload.single('file')` | `BuyerController.uploadEvidence` | `uploadFile`, `uuid` |
| 18 | GET | `/api/evidence/:orderId` | `auth`, `requireBuyerAccount` | `BuyerController.listEvidence` | Evidence list query |
| 19 | GET | `/api/orders/:id/qr` | `auth`, `requireBuyerAccount` | `BuyerController.getQr` | `redis.get`, `redis.setex`, `Buffer` |
| 20 | POST | `/api/orders/verify-qr` | `auth`, `requireBuyerAccount` | `BuyerController.verifyQr` | `redis.del`, `releaseOrderEscrow`, `appendOrderTrackingEvent`, `io.to('order:*')` |
| 21 | PATCH | `/api/addresses/:id/default` | `auth`, `requireBuyerAccount` | `BuyerController.setDefaultAddress` | Address default transaction |
| 22 | POST | `/api/orders/:orderId/review` | `auth`, `requireBuyerAccount` | `BuyerController.createReview` | `updateTrustScoreOnEvent`, product/seller rating refresh |

Route order was preserved by registering buyer route clusters from `server.cjs` at the original anchors: order/cart before disputes, feedback before messages, address/payment before the upload helper, evidence/QR before static uploads, and order review after trading orders.

## Batch 2 Extracted Route Count

- 22 buyer-facing routes moved from inline `server.cjs` handlers into `backend/src/routes/buyer.routes.cjs`.

## Batch 2 Repository Methods Created

- Transaction/util: `withTransaction`
- Orders/tracking/escrow/payments: `listOrders`, `getOrderDetail`, `findBuyerOrder`, `findBuyerOrderOnClient`, `findOrderForUpdate`, `listEscrowPayments`, `listSettlementReleases`, `getOrderForTrackingMap`, `listTrackingLocations`, `listTrackingEvents`, `findActiveProductsForOrder`, `createOrder`, `createOrderItem`, `decrementProductStock`, `updateOrderStatus`, `updateOrderPaymentIntent`, `markPaymentHeld`, `findOrderByIdOnClient`, `markPendingOrderPaymentHeld`
- Addresses: `listAddresses`, `clearDefaultAddresses`, `createAddress`, `updateAddress`, `deleteAddress`, `setDefaultAddress`
- Evidence/feedback/reviews: `insertEvidenceFile`, `listEvidenceFiles`, `createFeedback`, `listFeedback`, `createReview`, `refreshProductRating`, `findProductSeller`, `refreshSellerRating`

## Batch 2 Service Methods Created

- Orders/tracking/escrow: `listCart`, `listOrders`, `getOrderDetail`, `getOrderEscrow`, `getTrackingMap`, `createOrder`, `confirmReceipt`
- Addresses/payments/evidence/QR: `listAddresses`, `createAddress`, `updateAddress`, `deleteAddress`, `setDefaultAddress`, `createPaymentIntent`, `confirmPayment`, `handleStripeWebhook`, `uploadEvidence`, `listEvidence`, `getQr`, `verifyQr`
- Feedback/reviews: `createFeedback`, `listMyFeedback`, `createReview`

## Batch 2 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/buyer.routes.cjs`
- [x] `node --check backend/src/controllers/BuyerController.cjs`
- [x] `node --check backend/src/services/BuyerService.cjs`
- [x] `node --check backend/src/repositories/BuyerRepository.cjs`
- [x] Targeted scan confirms no inline buyer route registrations remain in `server.cjs`.
- [x] Targeted scan confirms no SQL remains in buyer routes, controller, or service files.
- [x] `npx vitest run src/test/unit/reviewsEndpoint.test.js`
- [x] `npx vitest run src/test/integration/checkoutLocationAutofill.test.jsx`
- [ ] `npm test` full suite: blocked by Node/Vitest out-of-memory in this workspace before assertion results.
- [ ] `npm run lint`: blocked by pre-existing broad lint configuration failures across `.kilo` worktrees, legacy CommonJS `.js` files, tests, and existing frontend unused-variable issues; no reported lint errors targeted the new buyer modules.
- [ ] Runtime workflow verification against a populated database: create order, view orders, order detail, tracking map, checkout/payment, receipt confirmation, address CRUD, review submission/view, evidence upload/view, QR handover verification.

## Order Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/admin/orders` | `auth`, `requireRoles('admin')` | `OrderController.listAdminOrders` | Admin order list filters (`status`, `q`, `limit`), buyer/seller aggregation SQL |
| 2 | PATCH | `/api/admin/orders/:id/status` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'ESCROW_RELEASE_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'CUSTOMER_SUPPORT_SPECIALIST')` | `OrderController.updateAdminOrderStatus` | `ensureAdminRole`, `releaseOrderEscrow`, `freezeOrderEscrow`, `refundOrderPayments`, `appendOrderTrackingEvent`, `io.to('order:*')` |
| 3 | GET | `/api/admin/logistics/summary` | `auth`, `requireRoles('admin')` | `OrderController.getLogisticsSummary` | Order logistics metrics, low-stock count, recent logistics order aggregation |
| 4 | POST | `/api/admin/orders/:id/logistics` | `auth`, `requireRoles('admin')` | `OrderController.updateOrderLogistics` | Logistics action rules, courier metadata, generated tracking IDs, `appendOrderTrackingEvent`, `io.to('order:*')` |
| 5 | GET | `/api/seller/orders` | `auth`, `requireSellerType('business')` | `OrderController.listSellerOrders` | Seller ownership filter, buyer/item aggregation SQL |
| 6 | PATCH | `/api/seller/orders/:id/status` | `auth`, `requireSellerType('business')` | `OrderController.updateSellerOrderStatus` | Seller-only `CONFIRMED` transition, single-seller ownership rule, `appendOrderTrackingEvent`, `io.to('order:*')` |

Route order was preserved by registering Order route clusters from `server.cjs` at the original anchors: admin order list/status before admin escrow routes, logistics summary/actions after admin escrow reports, and seller order list/status between seller product management and seller wallet/escrow routes.

## Batch 3 Extracted Route Count

- 6 shared admin/seller order routes moved from inline `server.cjs` handlers into `backend/src/routes/order.routes.cjs`.

## Batch 3 Repository Methods Created

- Transaction/util: `withTransaction`
- Admin orders/logistics: `listAdminOrders`, `findOrderById`, `findOrderLogisticsForUpdate`, `updateOrderStatus`, `getLogisticsSummary`, `updateOrderLogistics`
- Seller orders: `listSellerOrders`, `getSellerOrderOwnership`, `findOrderStatus`

## Batch 3 Service Methods Created

- Admin orders/logistics: `listAdminOrders`, `updateAdminOrderStatus`, `getLogisticsSummary`, `updateOrderLogistics`
- Seller orders: `listSellerOrders`, `updateSellerOrderStatus`

## Batch 3 Shared Helpers Extracted

- `backend/src/utils/orderTracking.cjs`: `createOrderTrackingHelpers`, `appendOrderTrackingEvent`, `buildSyntheticTrackingPoint`, `getTrackingBasePoint`, `getTrackingProgress`, `hashToUnitInterval`, `DELIVERY_TRACKING_ROUTE_STEPS`.
- `server.cjs` now imports the tracking helper factory and preserves the previous local helper names for remaining buyer/dispute/trading integrations.

## Batch 3 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/order.routes.cjs`
- [x] `node --check backend/src/controllers/OrderController.cjs`
- [x] `node --check backend/src/services/OrderService.cjs`
- [x] `node --check backend/src/repositories/OrderRepository.cjs`
- [x] `node --check backend/src/utils/orderTracking.cjs`
- [x] Targeted scan confirms no inline `/api/admin/orders`, `/api/admin/logistics/summary`, or `/api/seller/orders` route registrations remain in `server.cjs`.
- [x] Targeted scan confirms SQL for extracted Order routes is confined to `OrderRepository.cjs`.
- [x] `npx vitest run src/test/unit/reviewsEndpoint.test.js`
- [x] `npx vitest run src/test/integration/checkoutLocationAutofill.test.jsx`
- [ ] Runtime workflow verification against a populated database: admin order list/status update, logistics summary/action, seller order list/confirmation, Socket.IO order update event, escrow release/freeze/refund side effects, tracking timeline/map updates, buyer receipt/review dependencies.

## Seller Route Inventory Before Extraction

In-scope Batch 4 route order was preserved with two registration anchors: `registerSellerCoreRoutes(app, sellerRouteDeps)` remains before `registerSellerOrderRoutes(app, orderRouteDeps)`, and `registerSellerEngagementRoutes(app, sellerRouteDeps)` remains after the out-of-scope seller wallet/escrow routes.

| Order | Method | Path | Original Middleware | RBAC Rules | Dependencies | Database Access | Socket Usage | Helper Functions |
|---:|---|---|---|---|---|---|---|---|
| 1 | GET | `/api/auth/seller-onboarding` | `auth` | Authenticated user | `signToken`, `mapDbError` | Read `users` | None | `getUserById`, `evaluateSellerQualification`, `USER_PUBLIC_SELECT` |
| 2 | PUT | `/api/auth/seller-onboarding` | `auth` | Authenticated user; seller role promotion on first onboarding | `signToken`, `mapDbError`, `normalizeAccountType`, `updateTrustScoreOnEvent`, `uuid`, `sanitizeText` | Transaction: update `users`, insert `seller_verifications`/`verification_logs` | None | `evaluateSellerQualification`, `normalizeAccountType`, `withTransaction` |
| 3 | POST | `/api/seller/activate` | `auth` | Authenticated user; admins are returned unchanged | `signToken`, `mapDbError` | Read/update `users` | None | `getUserById`, `evaluateSellerQualification`, `USER_PUBLIC_SELECT` |
| 4 | GET | `/api/seller/dashboard` | `auth`, `requireSellerType('business')` | Business seller portal access; admin bypass via guard | Dashboard aggregation deps | Products/orders/order_items/users aggregate queries | None | Range normalization, numeric row mapping |
| 5 | GET | `/api/seller/products` | `auth`, `requireSellerType('business')` | Business seller portal access | Product listing normalizer | `products` by `seller_id`, not purged | None | `normalizeSellerProduct` |
| 6 | POST | `/api/seller/products/photos` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business seller and completed seller qualification; admin bypass via guards | `productImageUpload`, `uploadFile`, `uuid` | None | None | Multer error mapper, S3 product key generation |
| 7 | POST | `/api/seller/products` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business qualified seller | Currency rates, `uuid` | Insert `products` | None | `normalizeImageUrls`, `normalizeProductTextList`, `calculateDiscountedSellerPrice`, `convertAmountToBase` |
| 8 | PUT | `/api/seller/products/:id` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business qualified seller and product ownership | Currency rates | Select/update owned active product | None | Existing-value merge, price conversion, product normalizer |
| 9 | PATCH | `/api/seller/products/:id/active` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business qualified seller and product ownership | `toBoolean` | Update owned active product visibility | None | Product normalizer |
| 10 | DELETE | `/api/seller/products/:id` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business qualified seller and product ownership | `PRODUCT_ARCHIVE_GRACE_DAYS` | Soft-archive owned active product | None | Archive expiry calculation, product normalizer |
| 11 | POST | `/api/seller/products/:id/restore` | `auth`, `requireSellerType('business')`, `requireQualifiedSeller` | Business qualified seller and product ownership | Restore window rule | Restore owned archived product | None | Product normalizer |
| 12 | GET | `/api/sellers/:id/profile` | None (public) | None — unauthenticated public endpoint | None | Read `users`, `seller_badges`, `products` | None | Public profile/badge/product mapping |
| 13 | GET | `/api/seller/customers` | `auth`, `requireSellerType('business')` | Business seller portal access | Customer response mapper | Orders/order_items/users customer aggregation | None | Numeric field mapping |
| 14 | GET | `/api/seller/reviews` | `auth`, `requireSellerType('business')` | Business seller portal access | Review response mapper | Reviews/products/users joins | None | Rating/date field mapping |
| 15 | GET | `/api/seller/messages/conversations` | `auth`, `requireSellerType('business')` | Business seller portal access | Conversation list response | Conversations/users/products plus message subqueries | None | Existing row shape preserved |
| 16 | GET | `/api/seller/messages/conversations/:id` | `auth`, `requireSellerType('business')` | Business seller and conversation ownership | Message detail response | Conversation ownership check, messages/users join, mark read | None | Sender role SQL case |
| 17 | POST | `/api/seller/messages/conversations/:id` | `auth`, `requireSellerType('business')` | Business seller and conversation ownership | `uuid`, `resolveSenderRole`, `io` | Conversation ownership check, insert message, update conversation timestamp | Emits `message:received` to `conv:{id}` | Content trim/empty validation |

Out-of-scope seller routes intentionally left inline for later wallet/escrow batches: `/api/seller/wallet`, `/api/seller/escrow`, `/api/seller/escrow/transactions`, `/api/seller/escrow/settlements`, and `/api/seller/reports/escrow`.

## Batch 4 Extracted Route Count

- 17 seller-facing marketplace routes moved from inline `server.cjs` handlers into `backend/src/routes/seller.routes.cjs`.
  - 14 seller portal routes (activate, dashboard, products CRUD, customers, reviews, messaging).
  - 2 seller onboarding routes (`GET`/`PUT /api/auth/seller-onboarding`).
  - 1 public seller profile route (`GET /api/sellers/:id/profile`).
- 5 seller wallet/escrow routes remain inline by scope constraint.

## Batch 4 Repository Methods Created

- Transaction: `withTransaction`
- User/activation: `getUserById`, `activateBusinessSeller`
- Dashboard: `loadDashboard`
- Product management: `listProducts`, `findEditableProduct`, `createProduct`, `updateProduct`, `updateProductActive`, `archiveProduct`, `restoreProduct`
- Customers/reviews: `listCustomers`, `listReviews`
- Seller messaging: `listMessageConversations`, `findSellerConversation`, `listConversationMessages`, `markConversationRead`, `createMessage`, `touchConversation`
- Onboarding: `updateSellerOnboarding`, `findExistingVerification`, `createSellerVerification`, `createVerificationLog`
- Public profile: `getPublicSellerProfile`, `getSellerActiveBadges`, `getSellerRecentProducts`

## Batch 4 Service Methods Created

- Seller activation/dashboard: `activateSeller`, `getDashboard`
- Product management: `listProducts`, `uploadProductPhotos`, `normalizeProductInput`, `validateProductInput`, `convertProductPrices`, `createProduct`, `updateProduct`, `updateProductActive`, `archiveProduct`, `restoreProduct`
- Customers/reviews: `listCustomers`, `listReviews`
- Seller messaging: `listMessageConversations`, `getConversationMessages`, `sendConversationMessage`
- Onboarding: `getSellerOnboarding`, `updateSellerOnboarding`
- Public profile: `getPublicProfile`

## Batch 4 Shared Helpers Extracted

- `backend/src/utils/sellerHelpers.cjs`: `calculateDiscountedSellerPrice`, `getProductArchiveExpiryDate`, `normalizeSellerProduct`.
- `server.cjs` keeps a bound `normalizeSellerProduct` wrapper for remaining admin moderation code that already emits the same seller product shape.

## Batch 4 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/seller.routes.cjs`
- [x] `node --check backend/src/controllers/SellerController.cjs`
- [x] `node --check backend/src/services/SellerService.cjs`
- [x] `node --check backend/src/repositories/SellerRepository.cjs`
- [x] `node --check backend/src/utils/sellerHelpers.cjs`
- [x] Targeted scan confirms extracted seller route SQL is confined to `SellerRepository.cjs`.
- [x] Targeted scan confirms in-scope `/api/seller/*` route registrations no longer exist inline in `server.cjs`.
- [x] Targeted scan confirms `/api/auth/seller-onboarding` and `/api/sellers/:id/profile` route registrations no longer exist inline in `server.cjs`.
- [x] Out-of-scope seller wallet routes remain inline.
- [x] Runtime workflow verification against a populated database: seller activation, dashboard load, product photo upload, product create/update/active/archive/restore/list, customer list, review list, seller conversation list/detail/reply, `message:received` socket event, seller onboarding GET/PUT, and public seller profile.

## Escrow Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/seller/escrow` | `auth`, `requireSellerType('business')` | `EscrowController.getSellerEscrow` | `EscrowService.loadSellerEscrow` |
| 2 | GET | `/api/seller/escrow/transactions` | `auth`, `requireSellerType('business')` | `EscrowController.getSellerEscrowTransactions` | `EscrowService.loadSellerEscrowTransactions` |
| 3 | GET | `/api/seller/escrow/settlements` | `auth`, `requireSellerType('business')` | `EscrowController.getSellerEscrowSettlements` | `EscrowService.loadSellerEscrowSettlements` |
| 4 | GET | `/api/seller/reports/escrow` | `auth`, `requireSellerType('business')` | `EscrowController.getSellerEscrowReports` | `EscrowService.loadSellerEscrowReports` |
| 5 | GET | `/api/admin/escrow` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowOverview` | `EscrowService.loadAdminEscrowOverview` |
| 6 | GET | `/api/admin/escrow/ledger` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowLedger` | `EscrowService.loadAdminEscrowLedger` |
| 7 | GET | `/api/admin/escrow/settlements` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowSettlements` | `EscrowService.loadAdminEscrowSettlements` |
| 8 | GET | `/api/admin/escrow/monitoring` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowMonitoring` | `EscrowService.loadAdminEscrowMonitoring` |
| 9 | GET | `/api/admin/escrow/audit` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowAudit` | `EscrowService.loadAdminEscrowAudit` |
| 10 | GET | `/api/admin/reports/escrow` | `auth`, `requireRoles('admin')` | `EscrowController.getAdminEscrowReports` | `EscrowService.loadAdminEscrowReports` |
| 11 | POST | `/api/admin/escrow/release` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `EscrowController.postAdminEscrowRelease` | `EscrowService.releaseOrderEscrowFromAdmin` |
| 12 | POST | `/api/admin/escrow/refund` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `EscrowController.postAdminEscrowRefund` | `EscrowService.refundEscrowFromAdmin` |
| 13 | POST | `/api/admin/escrow/partial-refund` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `EscrowController.postAdminEscrowPartialRefund` | `EscrowService.partialRefundEscrowFromAdmin` |
| 14 | POST | `/api/admin/escrow/freeze` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `EscrowController.postAdminEscrowFreeze` | `EscrowService.freezeEscrowFromAdmin` |
| 15 | POST | `/api/admin/escrow/adjustment` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `EscrowController.postAdminEscrowAdjustment` | `EscrowService.adjustEscrowFromAdmin` |

## Batch 5 Extracted Route Count

- 15 escrow routes (4 seller, 11 admin) moved from inline `server.cjs` handlers into `backend/src/routes/escrow.routes.cjs`.

## Batch 5 Repository Methods Created

- `ensureSellerWallet`
- `getWalletForUpdate`
- `getEscrowPaymentForUpdate`
- `getOrderSellers`
- `appendEscrowAudit`
- `appendEscrowLedger`
- `insertSettlementRelease`
- `insertEscrowRefund`
- `insertEscrowFreeze`
- `insertEscrowAdjustment`
- `updateSellerWalletHeldBalance`
- `updateSellerWalletReleased`
- `updateSellerWalletRefunded`
- `updateSellerWalletHeld`
- `insertEscrowPayment`
- `updateEscrowPaymentState`
- `updateEscrowPaymentAmount`
- `getUnreleasedPaymentsCount`
- `getUnsettledPaymentsCount`
- `updateOrderStatus`
- `findOrderById`
- `loadSellerWallet`
- `loadSellerEscrowActivity`
- `loadSellerPendingSettlements`
- `loadAdminEscrowOverviewBalances`
- `loadAdminEscrowOverviewPending`
- `loadAdminEscrowOverviewFrozen`
- `loadAdminEscrowOverviewBreakdown`
- `loadAdminEscrowLedger`
- `loadAdminSettlements`
- `loadAdminEscrowMonitoringLargeTransactions`
- `loadAdminEscrowMonitoringRefundRates`
- `loadAdminEscrowMonitoringSellerIssues`
- `loadAdminEscrowMonitoringHighRiskAccounts`
- `loadSellerEscrowReportsActivity`
- `loadAdminEscrowReportsMetrics`
- `loadAdminEscrowReportsSettlementMetrics`

## Batch 5 Service Methods Created

- `recordPaymentHeld`
- `releaseEscrowPayment`
- `releaseOrderEscrow`
- `refundEscrowPayment`
- `refundOrderPayments`
- `freezeEscrowPayment`
- `freezeOrderEscrow`
- `adjustEscrowPayment`
- `loadSellerWallet`
- `loadSellerEscrow`
- `loadSellerEscrowTransactions`
- `loadSellerEscrowSettlements`
- `loadSellerEscrowReports`
- `loadAdminEscrowOverview`
- `loadAdminEscrowLedger`
- `loadAdminSettlements`
- `loadAdminEscrowMonitoring`
- `loadAdminEscrowAudit`
- `loadAdminEscrowReports`
- `releaseOrderEscrowFromAdmin`
- `refundEscrowFromAdmin`
- `partialRefundEscrowFromAdmin`
- `freezeEscrowFromAdmin`
- `adjustEscrowFromAdmin`

## Batch 5 Shared Helpers Extracted

- `backend/src/utils/escrowHelpers.cjs`: `normalizeMoney`, `normalizeEscrowLedgerRow`, `normalizeEscrowPaymentRow`, `normalizeAuditIp`, `getAuditContext`, `calculateSettlementAmount`, `calculateEscrowBalance`, `buildEscrowSummary`.

## Batch 5 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/escrow.routes.cjs`
- [x] `node --check backend/src/controllers/EscrowController.cjs`
- [x] `node --check backend/src/services/EscrowService.cjs`
- [x] `node --check backend/src/repositories/EscrowRepository.cjs`
- [x] `node --check backend/src/utils/escrowHelpers.cjs`
- [x] Targeted scan confirms extracted escrow route SQL is confined to `EscrowRepository.cjs`.
- [x] Targeted scan confirms in-scope escrow route registrations no longer exist inline in `server.cjs`.
- [x] Full automated test suite passes (`npm run test`).
- [x] Verification of `sellerBusinessDisplayName.test.js` and `avatarUrls.test.js` integration tests passing after startup check constraint fix.

## Wallet Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/seller/wallet` | `auth`, `requireSellerType('business')` | `WalletController.getSellerWallet` | `WalletService.loadSellerWallet` |

Route order was preserved by registering the wallet route at the original anchor: after `registerSellerOrderRoutes` and before `registerSellerEscrowRoutes`.

## Batch 6 Extracted Route Count

- 1 seller wallet route moved from inline `server.cjs` handler into `backend/src/routes/wallet.routes.cjs`.
- The `loadSellerWallet` bridge binding was removed from `server.cjs` (previously only used by this inline route).

## Files Created In Batch 6

- `backend/src/routes/wallet.routes.cjs`
- `backend/src/controllers/WalletController.cjs`
- `backend/src/services/WalletService.cjs`
- `backend/src/repositories/WalletRepository.cjs`
- `backend/src/utils/walletHelpers.cjs`

## Files Modified In Batch 6

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Batch 6 Repository Methods Created

- `loadSellerWallet`

## Batch 6 Service Methods Created

- `loadSellerWallet`

## Batch 6 Shared Helpers Extracted

- `backend/src/utils/walletHelpers.cjs`: `normalizeWalletBalance`, `buildDefaultWallet`, `calculateWithdrawableBalance`, `buildWalletSummary`.

## Batch 6 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/wallet.routes.cjs`
- [x] `node --check backend/src/controllers/WalletController.cjs`
- [x] `node --check backend/src/services/WalletService.cjs`
- [x] `node --check backend/src/repositories/WalletRepository.cjs`
- [x] `node --check backend/src/utils/walletHelpers.cjs`
- [x] Targeted scan confirms no inline `/api/seller/wallet` route registrations remain in `server.cjs`.
- [x] Targeted scan confirms `loadSellerWallet` bridge binding removed from `server.cjs`.
- [x] Targeted scan confirms `EscrowRepository.loadSellerWallet` and `EscrowService.loadSellerWallet` remain intact.
- [x] Route ordering preserved: wallet registration sits between seller orders and seller escrow registrations.

## Dispute Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/admin/disputes/analytics` | `auth`, `requireRoles('admin')` | `DisputeController.getDisputeAnalytics` | `DisputeService.getDisputeAnalytics` |
| 2 | GET | `/api/admin/disputes` | `auth`, `requireRoles('admin')` | `DisputeController.listAdminDisputes` | `DisputeService.listAdminDisputes` |
| 3 | GET | `/api/admin/disputes/:id` | `auth`, `requireRoles('admin')` | `DisputeController.getDisputeDetails` | `DisputeService.getDisputeDetails` |
| 4 | PATCH | `/api/admin/disputes/:id` | `auth`, `requireRoles('admin')`, `requireAdminRoles(...)` | `DisputeController.updateDisputeAdminStatus` | `DisputeService.updateDisputeAdminStatus` |
| 5 | GET | `/api/disputes` | `auth` | `DisputeController.listDisputes` | `DisputeService.listDisputes` |
| 6 | POST | `/api/disputes` | `auth`, `requireBuyerAccount` | `DisputeController.createDispute` | `DisputeService.createDispute` |
| 7 | GET | `/api/disputes/:id` | `auth` | `DisputeController.getDisputeDetails` | `DisputeService.getDisputeDetails` |
| 8 | POST | `/api/disputes/:id/evidence` | `auth`, `disputeEvidenceUpload.single('file')` | `DisputeController.uploadEvidence` | `DisputeService.uploadEvidence` |
| 9 | POST | `/api/disputes/:id/response` | `auth`, `requireSellerAccount` | `DisputeController.submitSellerResponse` | `DisputeService.submitSellerResponse` |
| 10 | POST | `/api/disputes/:id/messages` | `auth` | `DisputeController.sendDisputeMessage` | `DisputeService.sendDisputeMessage` |
| 11 | POST | `/api/admin/disputes/:id/resolve` | `auth`, `requireRoles('admin')` | `DisputeController.resolveDispute` | `DisputeService.resolveDispute` |
| 12 | POST | `/api/disputes/:id/appeal` | `auth` | `DisputeController.submitAppeal` | `DisputeService.submitAppeal` |
| 13 | POST | `/api/admin/disputes/:id/appeal/resolve` | `auth`, `requireRoles('admin')` | `DisputeController.resolveAppeal` | `DisputeService.resolveAppeal` |

## Batch 7 Extracted Route Count

- 13 dispute-related routes (8 user-facing, 5 admin) moved from inline `server.cjs` handlers into `backend/src/routes/dispute.routes.cjs`.

## Files Created In Batch 7

- `backend/src/routes/dispute.routes.cjs`
- `backend/src/controllers/DisputeController.cjs`
- `backend/src/services/DisputeService.cjs`
- `backend/src/repositories/DisputeRepository.cjs`
- `backend/src/utils/disputeHelpers.cjs`

## Files Modified In Batch 7

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Batch 7 Repository Methods Created

- `withTransaction`
- `findDisputeAccess`
- `listDisputes`
- `getDisputeById`
- `getDisputeByIdForUpdate`
- `getEvidenceByDisputeId`
- `getMessagesByDisputeId`
- `getStatusLogsByDisputeId`
- `getResolutionsByDisputeId`
- `getAppealsByDisputeId`
- `countBuyerDisputes`
- `getOrderById`
- `getOrderBuyerId`
- `getOrderSellerId`
- `getDisputeAnalytics`
- `getResolutionWinRates`
- `getDisputeFraudRiskFlags`
- `listAdminDisputes`
- `insertDispute`
- `updateOrderStatus`
- `insertEscrowFreeze`
- `updateEscrowPaymentState`
- `insertBuyerRiskFlag`
- `updateDisputeSellerResponse`
- `insertDisputeEvidence`
- `insertDisputeMessage`
- `insertDisputeResolution`
- `updateDisputeStatusAndResolver`
- `updateEscrowFreezeStatus`
- `adjustSellerTrustScore`
- `insertDisputeAppeal`
- `updateDisputeAppealStatus`
- `updateDisputeAdminFields`

## Batch 7 Service Methods Created

- `getDisputeAnalytics`
- `listDisputes`
- `getDisputeDetails`
- `createDispute`
- `uploadEvidence`
- `submitSellerResponse`
- `sendDisputeMessage`
- `resolveDispute`
- `submitAppeal`
- `resolveAppeal`
- `updateDisputeAdminStatus`
- `listAdminDisputes`

## Batch 7 Shared Helpers Extracted

- `backend/src/utils/disputeHelpers.cjs`: `normalizeDispute`, `normalizeEvidence`, `normalizeAppeal`, `normalizeResolution`, `calculateDisputeAge`, `mapDisputeStatus`.

## Batch 7 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/dispute.routes.cjs`
- [x] `node --check backend/src/controllers/DisputeController.cjs`
- [x] `node --check backend/src/services/DisputeService.cjs`
- [x] `node --check backend/src/repositories/DisputeRepository.cjs`
- [x] `node --check backend/src/utils/disputeHelpers.cjs`
- [x] Targeted scan confirms no inline dispute route registrations remain in `server.cjs`.
- [x] Full automated test suite passes (`npm run test`).

## Analytics & Admin Route Inventory Before Extraction

| Order | Method | Path | Original Middleware | Extracted Handler | Dependencies / Helpers |
|---:|---|---|---|---|---|
| 1 | GET | `/api/admin/overview` | `auth`, `requireRoles('admin')` | `AnalyticsController.getAdminOverview` | Counts, recent orders, recent disputes |
| 2 | GET | `/api/admin/finance/summary` | `auth`, `requireRoles('admin')`, `requireAdminRoles('PAYMENT_SETTLEMENT_OFFICER', 'COMPLIANCE_AUDITOR', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.getFinanceSummary` | Payments, settlements, earnings, escrow |
| 3 | GET | `/api/admin/support/buyer-detail` | `auth`, `requireRoles('admin')`, `requireAdminRoles('CUSTOMER_SUPPORT_SPECIALIST', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.getSupportBuyerDetail` | Buyer details, orders, support tickets |
| 4 | GET | `/api/admin/product-categories` | `auth`, `requireRoles('admin')` | `AnalyticsController.getProductCategories` | Category list |
| 5 | POST | `/api/admin/product-categories` | `auth`, `requireRoles('admin')`, `requireAdminRoles('PRODUCT_AND_CATEGORY_MANAGEMENT', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.createProductCategory` | `sanitizeText`, `uuid` |
| 6 | PUT | `/api/admin/product-categories/:id` | `auth`, `requireRoles('admin')`, `requireAdminRoles('PRODUCT_AND_CATEGORY_MANAGEMENT', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.updateProductCategory` | `sanitizeText` |
| 7 | DELETE | `/api/admin/product-categories/:id` | `auth`, `requireRoles('admin')`, `requireAdminRoles('PRODUCT_AND_CATEGORY_MANAGEMENT', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.deleteProductCategory` | Category removal |
| 8 | POST | `/api/admin/product-categories/products/:id/review` | `auth`, `requireRoles('admin')`, `requireAdminRoles('PRODUCT_AND_CATEGORY_MANAGEMENT', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.updateProductReviewStatus` | `toBoolean`, `sanitizeText`, `normalizeSellerProduct` |
| 9 | POST | `/api/admin/generate-code` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN')` | `AnalyticsController.generateAdminInvite` | `canGenerateAdminInvites`, `normalizeAdminRole`, `normalizeAdminDepartment`, `toInteger`, `hashInviteCode` |
| 10 | POST | `/api/admin/generate-code-it` | `auth`, `requireRoles('admin')` | `AnalyticsController.generateITInvite` | IT Master Password check, access code hashing |
| 11 | GET | `/api/admin/users` | `auth`, `requireRoles('admin')`, `requireAdminRoles('SELLER_MANAGEMENT_AND_VENDOR_RELATIONS', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.listUsers` | User list filter |
| 12 | GET | `/api/admin/sellers` | `auth`, `requireRoles('admin')`, `requireAdminRoles('SELLER_MANAGEMENT_AND_VENDOR_RELATIONS', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.listSellers` | Seller list filter |
| 13 | GET | `/api/admin/team` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN')` | `AnalyticsController.listTeamInvites` | Invite list filter |
| 14 | POST | `/api/admin/team/invites` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN')` | `AnalyticsController.generateAdminInvite` | Invite creation |
| 15 | DELETE | `/api/admin/team/invites/:id` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN')` | `AnalyticsController.revokeTeamInvite` | Invite deletion |
| 16 | GET | `/api/admin/team/members` | `auth`, `requireRoles('admin')`, `requireAdminRoles('ACCESS_CONTROL_ADMIN')` | `AnalyticsController.listTeamMembers` | Admin member list |
| 17 | GET | `/api/admin/risk/overview` | `auth`, `requireRoles('admin')`, `requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.getRiskDashboard` | Risk counts |
| 18 | GET | `/api/admin/risk/flags` | `auth`, `requireRoles('admin')`, `requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.listRiskFlags` | Risk flag filter |
| 19 | PATCH | `/api/admin/risk/flags/:id` | `auth`, `requireRoles('admin')`, `requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.updateRiskFlag` | Flag status update |
| 20 | GET | `/api/admin/trust/analytics` | `auth`, `requireRoles('admin')`, `requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'COMPLIANCE_AUDITOR', 'ACCESS_CONTROL_ADMIN')` | `AnalyticsController.getTrustAnalytics` | Trust statistics |

## Batch 8 Extracted Route Count

- 20 analytics and administrative dashboard/operation routes moved from inline `server.cjs` handlers into `backend/src/routes/analytics.routes.cjs`.

## Files Created In Batch 8

- `backend/src/routes/analytics.routes.cjs`
- `backend/src/controllers/AnalyticsController.cjs`
- `backend/src/services/AnalyticsService.cjs`
- `backend/src/repositories/AnalyticsRepository.cjs`
- `backend/src/utils/analyticsHelpers.cjs`

## Files Modified In Batch 8

- `server.cjs`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0a-backend-decomposition-audit.md`

## Batch 8 Repository Methods Created

- `getAdminOverviewCounts`
- `getAdminOverviewRecentOrders`
- `getAdminOverviewRecentDisputes`
- `getFinanceSummaryOverview`
- `getFinanceSummaryRecentTransactions`
- `getFinanceSummaryRecentSettlements`
- `getFinanceSummaryMonthlyEarnings`
- `getFinanceSummaryMonthlyEscrow`
- `getSupportBuyerDetail`
- `getSupportBuyerOrders`
- `getSupportBuyerTickets`
- `getProductCategories`
- `createProductCategory`
- `updateProductCategory`
- `deleteProductCategory`
- `updateProductReviewStatus`
- `insertAdminCode`
- `listAdminUsers`
- `listAdminSellers`
- `listAdminTeamInvites`
- `deleteAdminTeamInvite`
- `listAdminTeamMembers`
- `getRiskDashboardOverview`
- `listRiskFlags`
- `updateRiskFlag`
- `getTrustAnalytics`

## Batch 8 Service Methods Created

- `getAdminOverview`
- `getFinanceSummary`
- `getSupportBuyerDetail`
- `getProductCategories`
- `createProductCategory`
- `updateProductCategory`
- `deleteProductCategory`
- `updateProductReviewStatus`
- `generateAdminInvite`
- `generateITInvite`
- `listUsers`
- `listSellers`
- `listTeamInvites`
- `revokeTeamInvite`
- `listTeamMembers`
- `getRiskDashboard`
- `listRiskFlags`
- `updateRiskFlag`
- `getTrustAnalytics`

## Batch 8 Shared Helpers Extracted

- `backend/src/utils/analyticsHelpers.cjs`: Data normalization helpers.

## Batch 8 Verification Checklist

- [x] `node --check server.cjs`
- [x] `node --check backend/src/routes/analytics.routes.cjs`
- [x] `node --check backend/src/controllers/AnalyticsController.cjs`
- [x] `node --check backend/src/services/AnalyticsService.cjs`
- [x] `node --check backend/src/repositories/AnalyticsRepository.cjs`
- [x] `node --check backend/src/utils/analyticsHelpers.cjs`
- [x] Targeted scan confirms no inline analytics/admin routes remain in `server.cjs`.
- [x] Test suite checks pass for admin validation logic (`npx vitest run src/test/properties/adminAccessCodeValidation.test.js`).

## Dependency Map

```text
server.cjs
  -> registerProductRoutes(app, deps)
     -> ProductController
        -> ProductService
           -> ProductRepository
              -> db

server.cjs
  -> registerNotificationRoutes(app, deps)
     -> NotificationController
        -> NotificationService
           -> NotificationRepository
              -> db

server.cjs
  -> registerBuyer*Routes(app, deps)
     -> BuyerController
        -> BuyerService
           -> BuyerRepository
              -> db

server.cjs
  -> registerAdminOrderRoutes/registerAdminLogisticsRoutes/registerSellerOrderRoutes(app, deps)
     -> OrderController
        -> OrderService
           -> OrderRepository
              -> db
        -> orderTracking helpers
           -> order_tracking + order_tracking_locations

server.cjs
  -> registerSellerCoreRoutes/registerSellerEngagementRoutes(app, deps)
     -> SellerController
        -> SellerService
           -> SellerRepository
              -> db
        -> sellerHelpers

server.cjs
  -> registerAdminEscrowRoutes/registerSellerEscrowRoutes(app, deps)
     -> EscrowController
        -> EscrowService
           -> EscrowRepository
              -> db
        -> escrowHelpers

server.cjs
  -> registerWalletRoutes(app, deps)
     -> WalletController
        -> WalletService
           -> WalletRepository
              -> db
        -> walletHelpers

server.cjs
  -> registerAdminDisputeRoutes/registerUserDisputeRoutes(app, deps)
     -> DisputeController
        -> DisputeService
           -> DisputeRepository
              -> db
        -> disputeHelpers
```

Route modules own Express route registration and middleware order. Controllers receive `req`/`res`, call one service method, and serialize the existing response shape. Services contain request-independent business mapping and normalization. Repositories contain SQL and database access.

## Route Migration Plan

- Move each route group into `backend/src/routes/*.routes.cjs`.
- Register routes from `server.cjs` at the same location where inline routes previously existed.
- Preserve path strings, HTTP verbs, middleware order, and RBAC middleware.
- Avoid `app.use('/prefix', router)` for migrated groups unless path ordering is proven unchanged.

## Controller Migration Plan

- Create one controller per domain group.
- Keep controllers transport-focused: read request state, call service, return the original JSON/status response.
- Preserve current log tags and error messages to avoid hidden contract changes.

## Service Migration Plan

- Move normalization, branching rules, amount calculations, state transitions, and orchestration out of route handlers.
- Pass infrastructure dependencies through constructors.
- Keep service methods independent of Express where practical.

## Repository Migration Plan

- Move SQL strings and `db.query`/`client.query` access into repositories.
- Preserve parameterized queries and transaction boundaries.
- Keep repository methods focused on persistence operations used by services.

## Final Target Folder Structure

```text
backend/src/
  app.cjs
  config/
  constants/
  controllers/
    ProductController.cjs
    BuyerController.cjs
    SellerController.cjs
    OrderController.cjs
    EscrowController.cjs
    WalletController.cjs
    DisputeController.cjs
    VerificationController.cjs
    AnalyticsController.cjs
    NotificationController.cjs
  repositories/
    UserRepository.cjs
    ProductRepository.cjs
    OrderRepository.cjs
    EscrowRepository.cjs
    WalletRepository.cjs
    DisputeRepository.cjs
    VerificationRepository.cjs
    AnalyticsRepository.cjs
    NotificationRepository.cjs
  routes/
    product.routes.cjs
    buyer.routes.cjs
    seller.routes.cjs
    order.routes.cjs
    escrow.routes.cjs
    wallet.routes.cjs
    dispute.routes.cjs
    verification.routes.cjs
    analytics.routes.cjs
    chat.routes.cjs
    notification.routes.cjs
    system.routes.cjs
  services/
    ProductService.cjs
    BuyerService.cjs
    SellerService.cjs
    OrderService.cjs
    EscrowService.cjs
    WalletService.cjs
    DisputeService.cjs
    VerificationService.cjs
    AnalyticsService.cjs
    MessagingService.cjs
    NotificationService.cjs
```
