# TrustNest Phase 0 Milestone 1 - Backend Decomposition

Status: Step 1 dependency analysis complete; Step 2 target structure created; Step 3 app/CORS/server construction extracted; Step 4 partially complete for upload middleware; Step 5 started with system routes (`/api/chatbot`, `/chatbot`, `/api/health`, `/api/currency/rates`) extracted. Optional Stripe/AWS/Redis integration initialization was also extracted as configuration. Business logic, SQL behavior, Socket.IO event names, scheduled jobs, and API response shapes remain unchanged.

## Dependency Analysis

### Runtime and Initialization Order

1. `server.cjs` loads `.env`, core dependencies, extracted optional integrations, extracted upload middleware, constants, shared DB/util/auth modules, and `backend/src/app.cjs`.
2. `backend/src/config/integrations.cjs` initializes Stripe, AWS S3, and Redis with the same in-memory fallback behavior.
3. `createApplication()` builds allowed CORS origins, CORS options, Express app, HTTP server, Socket.IO server, and JSON/urlencoded middleware.
4. Helper functions and boot-time table guards are defined.
5. Route registrations are attached to the shared Express `app`.
6. `backend/sockets/index.cjs` registers Socket.IO auth and event handlers against the shared `io`.
7. `server.listen()` starts the HTTP server, validates OAuth CORS, verifies DB connectivity, runs idempotent schema guards, runs due cleanup tasks once, then registers scheduled intervals.

### Route Groups

`server.cjs` currently owns 170 Express registrations, including middleware/static handlers:

| Group | Count | Primary dependencies |
| --- | ---: | --- |
| Admin | 40 | `auth`, `requireRoles`, `requireAdminRoles`, `db`, escrow helpers, audit helpers, `io` order emits |
| Trading | 24 | `auth`, `db`, `io`, Stripe, upload middleware, PDFKit, trading serializers/helpers |
| Seller | 21 | `auth`, `requireSellerType`, `requireQualifiedSeller`, product upload middleware, escrow loaders, `io` |
| Auth | 17 | `db`, `bcrypt`, `jwt`, Redis reset/OAuth state keys, Google OAuth helpers, profile avatar upload |
| Order | 10 | `auth`, `requireBuyerAccount`, `db`, Stripe, escrow helpers, tracking helpers, `io` |
| Message | 7 | `auth`, `requireBuyerAccount`, message upload middleware, `db`, `io` conversation emits |
| Dispute | 7 | `auth`, buyer/seller/admin guards, dispute evidence upload, escrow freeze/refund/release helpers |
| Address | 5 | `auth`, `requireBuyerAccount`, `db` |
| Verification | 4 | seller/admin guards, verification documents/logs, trust score update helpers |
| Notification | 4 | `auth`, `db`, `createNotification`, Socket.IO user-room emits |
| Product | 3 | product normalizers, currency conversion helpers, `db` |
| Payment | 3 | `auth`, Stripe, raw webhook body, `db`, order status updates |
| Trust | 3 | trust score, badges, risk flags, verification status |
| Feedback | 2 | `auth`, `db`, trust score event helpers |
| Health/Currency/Chatbot | extracted | `backend/src/routes/system.routes.cjs`; calls existing `dbOk`, `getBaseExchangeRates`, `getChatbotAutoReply`, `toBoolean`, and `formatError` helpers |
| Cart/Evidence/Static | 1 each | app config, upload/static paths, small inline handlers |
| Multiline admin/seller upload routes | 13 | Route definitions span multiple lines and should be classified during route extraction by exact endpoint and middleware chain |

### Middleware Chain

- Global middleware: CORS, `express.json()`, `express.urlencoded({ extended: true })`; now created by `backend/src/app.cjs`.
- Auth/RBAC middleware already extracted to `backend/middleware/auth.cjs`: `auth`, `requireRoles`, `requireBuyerAccount`, `requireSellerAccount`, `requireAdminRoles`, `signToken`.
- Extracted upload middleware: `backend/src/middleware/uploads.cjs` exports `upload`, `productImageUpload`, `messageAttachmentUpload`, `profileAvatarUpload`, `disputeEvidenceUpload`, `tradingMediaUpload`, and their existing file limit/MIME constants.
- Inline middleware still in `server.cjs`: `requireSellerType`, `requireQualifiedSeller`, Stripe raw webhook parser, static upload hosting, and SPA static catch-all.

### Shared Utilities

- Already external: `backend/utils.cjs` for date parsing, account deletion finalization, role helpers, error formatting, and sender-role resolution.
- Still inline: Google OAuth helpers, currency conversion, product/message normalization, escrow financial helpers, trading serializers, trust score/badge/risk helpers, PDF contract generation, upload error mapping, and admin invite helpers.

### Database Dependencies

- Shared pool: `backend/db.cjs`.
- Startup schema guards in `server.cjs`: user profile, admin system, escrow financial, trading, Google OAuth, product, message, order tracking, feedback, and trust system tables.
- Data access is still mixed into helpers and route handlers. Repository extraction must preserve SQL text, transaction boundaries, row locks, status transitions, and audit writes exactly.

### Socket.IO Dependencies

- Connection/event registration is already external in `backend/sockets/index.cjs`.
- HTTP handlers still emit through the global `io` for notification, order, conversation, and trading events.
- Event names to preserve include `notification_received`, `order:updated`, `message:received`, `message:updated`, `trading:transaction_updated`, `trading:comment_new`, `trading:message_new`, `trading:offer_received`, `trading:offer_accepted`, `trading:offer_declined`, `trading:payment_held`, and `trading:payment_released`.

### Scheduled Job Dependencies

- Account deletion purge: `processDueAccountDeletions()` uses `db` and `finalizeAccountDeletion`.
- Product archive purge: `processExpiredArchivedProducts()` updates archived products after the grace window.
- Escrow release: `backend/jobs/escrowRelease.cjs` creates an injectable job using `db`, `releaseOrderEscrow`, `formatError`, and `ESCROW_AUTO_RELEASE_HOURS`.

### Circular Dependencies

No hard `require()` cycle was found in the current extracted modules. The main architectural cycle is runtime coupling: route handlers, helpers, scheduled jobs, and notification emitters all close over `db`, `io`, constants, and locally defined helpers inside `server.cjs`.

### Global/Module-Level State

- Optional integrations: `stripe`, `AWS`, `redis` are now created by `backend/src/config/integrations.cjs` and consumed by `server.cjs` under the same variable names.
- Caches and maps: `currencyRatesCache`, `trustScoreDebounceMap`, in-memory Redis fallback store.
- Constants and sets: admin roles/departments, trading methods, verification statuses, escrow methods, order/payment/status values, environment-derived TTLs/intervals. Upload limits moved to `backend/src/middleware/uploads.cjs`.

## Extraction Order

1. Document dependencies and target boundaries.
2. Create `backend/src` target structure.
3. Extract app/server/CORS construction.
4. Extract remaining configuration constants and integration factories.
5. Extract upload and authorization middleware that still lives in `server.cjs`.
6. Extract route files by domain while handlers still call existing functions. Started with `backend/src/routes/system.routes.cjs`.
7. Extract controllers without changing response shapes.
8. Extract services without changing business rules.
9. Extract repositories without changing SQL behavior.
10. Move remaining Socket.IO emit helpers and scheduled jobs behind injectable modules.
11. Reduce `server.cjs` to bootstrap only.

## Risk Assessment

| Step | Risk | Primary regression risk | Mitigation |
| --- | --- | --- | --- |
| Structure creation | Low | Import path confusion if files are prematurely used | Track empty folders with `.gitkeep`; no runtime imports except explicit config extraction |
| Config extraction | Low/Medium | CORS/body parser/integration initialization behavior changes | Move code verbatim into factories; run syntax and health validation |
| Middleware extraction | Medium | Auth/RBAC/upload error payload changes | Move one middleware family at a time and compare endpoint responses; upload middleware completed in this checkpoint |
| Route extraction | High | Registration order changes, static catch-all shadowing API routes | Preserve exact ordering and run route inventory before/after |
| Controller extraction | High | Response/status/error drift | Move handlers verbatim first, then test critical flows |
| Service extraction | High | Transaction or side-effect drift | Preserve client transaction scope and emitted events |
| Repository extraction | High | SQL, lock, or row-shape drift | Move SQL unchanged and add contract tests around representative queries |
| Socket extraction | Medium | Room/event payload drift | Snapshot event names/payload fields; use Socket.IO integration checks |
| Job extraction | Medium | Interval timing or transaction behavior drift | Keep dependency injection and run jobs manually in test mode |

## Regression Checklist

- `GET /api/health` returns the same JSON shape.
- Public catalog, product detail, and reviews still load.
- Register/login/me/logout and Google OAuth redirects still work.
- Buyer, seller, and admin RBAC boundaries return the same status codes/messages.
- Marketplace order creation, payment hold, confirm receipt, QR handover, escrow release/refund/freeze/adjustment flows still work.
- Wallet, escrow ledger, settlement, and admin escrow reports return identical fields.
- Buyer/seller/admin dispute flows still preserve status and audit behavior.
- Messages, attachments, edits, deletes, and Socket.IO message events still fire.
- Trading post/chat/offer/contract/payment flows preserve event names and payloads.
- Verification, trust score, badges, risk dashboard, and notifications remain compatible.
- Account deletion, product archive, and escrow release jobs still execute after DB startup.

## Suggested Commits

1. `refactor(backend): document decomposition dependencies`
2. `refactor(backend): add modular backend source scaffold`
3. `refactor(backend): extract app and cors initialization`
4. `refactor(backend): extract optional integration configuration`
5. `refactor(backend): extract upload middleware modules`
6. `refactor(backend): extract system route registration`
7. `refactor(backend): extract controllers without behavior changes`
8. `refactor(backend): extract services and repositories`
9. `refactor(backend): modularize sockets and scheduled jobs`
