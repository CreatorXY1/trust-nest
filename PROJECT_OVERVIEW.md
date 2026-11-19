# HET Portal — Project Overview

> **Brand identity:** HET Portal is the current product brand. TrustNest is the former brand and remains in repository, domain, package, database, email, and compatibility identifiers unless a separate migration explicitly changes them.

> **Document Version:** 1.9.0
> **Created:** 2025-06-12
> **Last Updated:** 2026-11-19
> **Status:** Active Development

---

## Table of Contents

1. [Project Summary](#1-project-summary)
2. [Vision & Goals](#2-vision--goals)
3. [User Personas & Portals](#3-user-personas--portals)
4. [Core Features](#4-core-features)
5. [Technology Stack](#5-technology-stack)
6. [Project Structure](#6-project-structure)
7. [Environment Configuration](#7-environment-configuration)
8. [Development Setup](#8-development-setup)
9. [Deployment](#9-deployment)
10. [Admin System (Desktop App)](#10-admin-system-desktop-app)
11. [Chatbot System](#11-chatbot-system)
12. [Known TODOs & Work In Progress](#12-known-todos--work-in-progress)
13. [Changelog / Development History](#13-changelog--development-history)
14. [Architecture Documentation (Source of Truth)](#14-architecture-documentation-source-of-truth)

---

## 1. Project Summary

**Current order and delivery ownership (2026-11-19):** Sellers manage order confirmation and initiate delivery handoff from the existing Seller Orders module, then assign delivery workers using its embedded assignment panel. The Fulfillment & Logistics admin team, Admin Orders and Logistics screens, and associated admin order/delivery evidence endpoints have been retired in the current source. Delivery task assignment, worker execution, retry, evidence, completion, and governed disposition are implemented and locally verified through the Job 2.12–2.19 chain, while all five Delivery runtime gates remain fail-closed in the verified local runtime. Delivery initiation remains limited to a single-business order and eligible confirmed/processing states; multi-business task creation, external-provider execution, capability mutation, and retention disposition remain unavailable or unverified. The retirement migration and Delivery verification evidence are local only; hosted/production state is not established by them.

**HET Portal (formerly TrustNest)** is a full-stack, escrow-protected buy-and-sell marketplace platform focused on home essentials and tools, designed primarily for the Philippine market. It provides a secure transactional environment for buyers and business sellers — backed by an escrow payment system, real-time messaging, and dispute resolution.

The platform is composed of:

| Component | Description |
|---|---|
| **Buyer Portal** | React SPA for browsing, purchasing, and tracking orders |
| **Seller Portal** | React SPA for managing listings, orders, inventory, and analytics |
| **Store Hub** | Business registration and a shared employee sign-in boundary for business-scoped Manager, Seller, and Delivery workspaces |
| **Admin Desktop App** | Modern Electron + React + TypeScript desktop app (`admin_electron`) with OS-level credential encryption (safeStorage/DPAPI), strict IPC isolation, and Governed Model A assignment and module enforcement |
| **Dispute Center** | Phase 4 complete: full dispute workflow, evidence, escrow freeze, and resolution engine |
| **Chatbot** | Python + Flask microservice powered by Google Gemini (with auto-reply fallback) |

---

## Curated Commerce Boundary

TrustNest supports catalog browsing, cart, checkout, order tracking, disputes, reviews, and buyer-seller messaging only through approved local-business sellers. Sellers manage products, inventory, fulfillment, orders, and settlements. Department-scoped administration governs seller verification, financial operations, and RBAC. Private buyer-to-buyer commerce is not part of the product architecture.

### Seller Portal identity boundary

Seller authentication is served from the dedicated `/seller/*` portal entry points. The backend resolves a seller employee through `users → business_memberships → businesses`; the browser may request a business context only after the server returns that membership. One active membership is selected automatically, while multiple memberships are presented as a server-provided selection list. Missing, revoked, suspended, inactive, deleted, or cross-business memberships are rejected.

The new `businesses`, `business_memberships`, and `seller_invitations` tables add organization identity without replacing the validated commerce and financial `seller_id` relationships. Each business keeps the existing seller owner as `seller_account_id`, so products, orders, order items, conversations, wallets, escrow, settlements, disputes, and analytics continue to use the same seller resource owner. Existing seller accounts are backfilled deterministically; incomplete legacy store identity is marked `migration_status = 'REVIEW_REQUIRED'` for controlled review.

### Seller Portal navigation and account transition boundary

The buyer footer separates seller information from seller authentication: `Register my business shop` and `Seller registration process` open the public `/seller/register-guide` page (the latter targets `#registration-process`), `Seller onboarding` remains `/seller/onboarding`, and `Seller sign in` targets `/seller/login`. The guide explains the five-step Davao seller registration journey before exposing the account form.

The reusable `BuyerSellerTransitionGuard` protects seller authentication and actual seller registration from an active buyer session. A buyer must explicitly choose `Logout` before the existing `AuthContext.logout()` flow clears/revokes the session and navigates to the requested seller entry point; `Cancel` leaves the buyer on the current page and authenticated. Public seller information remains accessible without logout. Admin authentication is not part of this boundary.

## 2. Vision & Goals

- **Trust through escrow:** Payments are held in escrow and released only after confirmed delivery, protecting both buyer and seller.
- **Verified sellers:** Sellers go through an identity and document verification process before being permitted to list products.
- **Dispute resolution:** A structured dispute workflow allows buyers and sellers to submit evidence; admin staff make resolution decisions.
- **Multi-portal architecture:** Buyers, sellers, and admins each have a dedicated interface and set of permissions.
- **Scalable deployment:** Designed for free-tier cloud deployment (Render + Neon Postgres) with a path to paid/enterprise-scale infrastructure.

---

## 3. User Personas & Portals

### 3.1 Buyer

- Browses and searches products across categories
- Adds items to cart and checks out through Xendit's hosted card/e-wallet payment flows; legacy Stripe PaymentIntents remain supported only for reconciliation
- Tracks order status with real-time updates and GPS map
- Views "Protected by TrustNest Escrow" status on each order — funds secured, awaiting delivery, or released *(Phase 3)*
- Files disputes and submits evidence
- Messages sellers directly
- Manages saved addresses and profile

### 3.2 Business Seller (`seller_type = 'business'`)

- Signs in through the dedicated Seller Portal using a company email and an active business membership
- Business owners can invite `MANAGER` and `STAFF` employees; employees inherit access only to the invited/active business context
- Seller Google Sign-in requires the entered company email to exactly match Google's verified email and an existing membership or verified-business invitation
- Completes the five-step seller registration: Account Setup, Business Identity, Ownership & Authorization, Verification & Compliance, and Payout Setup
- Uses PHP as the server-enforced marketplace and seller payout currency; seller registration has no currency selector
- Lists products with images, specs, variants, pricing, stock
- Manages inventory and archives listings
- Views analytics (revenue, orders, ratings)
- Processes orders and updates statuses (CONFIRMED → SHIPPED → DELIVERED)
- Manages buyer conversations
- Views wallet balances (available, held, released, refunded), escrow activity ledger, pending settlements, and monthly financial reports via the **Escrow dashboard** *(Phase 3)*

### 3.3 Admin (Desktop Application)
Admin accounts operate under **Governed Model A (Assignment-Governed Unified Admin Authorization)**:

**Admin Authorization Architecture:**
- **Unified Identity (`users.role = 'admin'`):** Coarse platform authentication boundary. All administrative accounts share `role = 'admin'`, eliminating fragmented login gates.
- **Operational Assignment Layer (`admin_assignments`):** Operating authority is not granted by `users.role = 'admin'` alone. Administrative capability requires an active record in `admin_assignments` binding the administrator to a functional team and role. Admins without an active assignment enter `ASSIGNMENT_REQUIRED` and are blocked from invoking operational endpoints or rendering module screens.
- **Five active Functional Teams (current canonical structure):** `FULFILLMENT_AND_LOGISTICS` is retained only as a historical team identity; its operational modules and case access are retired in the current source.
  1. `TRUST_SAFETY_AND_RESOLUTION` — Customer disputes, buyer support, investigations, and Manager-recovery adjudication.
  2. `MARKETPLACE_AND_CATALOG` — Legacy Seller approval and marketplace Products.
  3. `STORE_HUB_AND_ACCOUNT_OPERATIONS` — Store Hub business verification, Manager provisioning, Buyer/Manager account administration, and its governed case participation.
  4. `FINANCE_AND_ESCROW` — Fiduciary operations, Store Hub payout-destination review, escrow release, refund, and adjustments.
  5. `PLATFORM_GOVERNANCE` — Internal Admin governance, assignments, and policy oversight; it does not receive the operational cases module.
- **Three Functional Roles:**
  - `TEAM_MEMBER` — Operational viewing and task execution within assigned canonical modules. Cannot generate invitations or manage assignments.
  - `TEAM_LEADER` — Operational authority plus own-team roster visibility (`admin_team.view`) and invitation generation (`admin.invite.generate`) strictly scoped to `TEAM_MEMBER` invites on their own active team.
  - `PLATFORM_ADMINISTRATOR` — Privileged governance authority within `PLATFORM_GOVERNANCE` holding `admin.assignment.manage` to assign staff, designate administrators, and oversee platform security.
- **Five-Layer Validation Pipeline:** Every administrative request must satisfy:
  1. *Authentication* (`users.role = 'admin'` + valid JWT signature)
  2. *Active Assignment* (`admin_assignments.status = 'ACTIVE'`)
  3. *Canonical Team Policy* (Team membership in canonical teams)
  4. *Valid Module Scope* (`moduleId ∈ Assigned Modules ∩ Canonical Team Modules`)
  5. *Explicit Permission* (`permission ∈ Granted Permissions ∩ Canonical Team/Role Policy`)
- **Canonical Intersection Invariant:** Stored permissions and modules represent grants, not authority:
  - `Effective Permissions = Granted Permissions ∩ CanonicalPolicy(team, functional_role)`
  - `Effective Modules = Assigned Modules ∩ CANONICAL_MODULES[team]`
- **Delegation and Anti-Escalation:** Team Leaders cannot invite Team Leaders or Platform Administrators. Initial Platform Administrator bootstrap is strictly server-side CLI (`scripts/designate-platform-admin.cjs`).
- **Audit Attribution:** Actions record full actor context (`admin_id`, `resolved_by`, `reviewed_by`, `assigned_by`), preserving non-repudiation.

In addition to the Electron desktop application, a web-based **Admin Escrow Center** (`/admin/escrow`) is available in the React frontend for escrow overview, ledger browsing, settlement tracking, monitoring, audit trail review, and escrow actions.

### 3.4 Store Hub business and workforce users

- A legal business Owner submits the business application and evidence, verifies the Owner email, and designates the employee who will operate as Manager. The Owner is not automatically given a Store Hub operating account.
- Admin reviews business evidence separately from legacy Seller selling approval, payout-destination review, and existing-account transition decisions.
- After business verification and Owner-email verification, an authorized Admin can provision the designated Manager. The Manager receives a single-use setup invitation, sets their own password, and uses the assigned Store Hub Employee ID to sign in.
- The Manager controls the business-scoped Store Hub catalog and invites/manages Seller and Delivery workforce relationships. Store Hub membership does not grant Admin access, and Admin teams do not have Store Hub catalog or workforce override permissions.
- Manager, Seller, and Delivery users enter through the Store Hub authentication boundary and receive role-specific business interfaces. Delivery authority is scoped to assigned delivery relationships and tasks.

---

## 4. Core Features

### 4.1 Authentication & Security

- **JWT-based authentication** with `Bearer` token in `Authorization` header
- **Google OAuth 2.0** — Buyer Portal login remains separate; Seller Portal login requires an authorized company email, exact verified Google email matching, and an active membership or invitation
- **Forgot/Reset Password** — token-based email flow with explicit Alpha console/allowlist controls
- **CSRF protection** — state parameter validation in OAuth flow
- **Helmet security headers** — CSP, HSTS in production, X-Frame-Options, X-Content-Type-Options, and Referrer-Policy
- **Per-endpoint brute-force throttling** — auth, password reset, OAuth, admin bootstrap, and IT access-code routes
- **Global API rate limiting** — `/api/*` limiter with `API_RATE_LIMIT_PER_MINUTE`
- **bcrypt password hashing** (rounds: 10)
- **Role-based access control** — middleware enforces `buyer`, `seller`, `admin` roles and sub-roles
- **Account deletion** — soft-delete with 30-day recovery window; scheduled background cleanup
- **Session token stored in** `sessionStorage` via `authSession.js` utility; legacy `localStorage` tokens are migrated and removed on first load
- **Admin authentication & session engine (Job 2.4)** — Direct administrative login (no OTP requirement, separate from buyer/seller OTP challenge flows); tokens stored encrypted in the Electron main process via `safeStorage` (Windows DPAPI / macOS Keychain); zero raw tokens in the renderer process; server-authoritative session revalidation via `GET /api/auth/me`.
- **Governed Model A authorization (Jobs 2.5.1, 2.6.1, 2.6)** — `users.role = 'admin'` establishes admin platform identity, but operational rights require an `ACTIVE` assignment in `admin_assignments`. Unassigned admins enter `ASSIGNMENT_REQUIRED` and cannot invoke operational endpoints. Access is validated through 5 concurrent layers: Authentication, Active Assignment, Canonical Team/Role Policy, Valid Module Scope, and Explicit Permission.
- **Canonical policy & module isolation (Job 2.6)** — Permissions and module access are constrained by canonical intersection (`Effective Permissions = Granted ∩ Canonical Policy(team, role)`; `Effective Modules = Assigned ∩ CANONICAL_MODULES[team]`). Team Leaders are strictly scoped to their own team; cross-team access is blocked with HTTP 403 `FORBIDDEN_TEAM_BOUNDARY`.
- **Production JWT guardrails** — startup rejects the development JWT secret fallback; optional `JWT_ISSUER` and `JWT_AUDIENCE` are enforced when configured
- **Registration recovery hardening** — buyer signup now lands on `/buyer/dashboard`, seller signup validates every required onboarding field client-side before submit, backend registration persists `users.verification_status = 'UNVERIFIED'`, and the startup/schema reconciliation resets the `users_verification_status_check` constraint so new buyer/seller rows can be inserted safely
- **Registration regression coverage** — `src/test/integration/registerFlow.test.jsx` now exercises buyer signup redirect, seller step validation, and the successful seller-to-onboarding handoff so the repaired flow stays covered
- **Seller Portal boundary** — `/seller/login`, `/seller/register`, `/seller/forgot-password`, and `/seller/auth/callback` are separate seller entry points. Seller sessions carry a selected membership/business context, and every protected seller resource revalidates that context against live membership/business state.
- **Store Hub authentication boundary** — Store Hub Manager/Seller/Delivery access is resolved from Store Hub relationships and scoped employee identity, not inferred from a Buyer or legacy Seller label. Protected Buyer routes reject Store Hub relationships; recognized Store Hub roles route to the Store Hub interface, and unknown roles do not silently become Buyer access.
- **Business membership migration** — `businesses`, `business_memberships`, and `seller_invitations` are defined in `schema.sql`, reconciled by `ensureSellerBusinessTables()`, and available as the idempotent `scripts/migrations/20260826_seller_business_memberships.sql` migration. Existing `seller_id` commerce/finance ownership is preserved.

### 4.2 Product Catalog

- Products have: name, description, category, condition (NEW/USED), price, original price, discount %, stock, images (up to 15), specs (JSONB), variants (JSONB), escrow fee, and server-enforced PHP seller pricing
- Buyer display conversion remains available through the existing currency context/rates endpoint, but seller listings, payouts, orders, and escrow calculations remain PHP in this Davao-only deployment
- Product images stored on AWS S3 (falls back to local storage if AWS not configured)
- Products can be archived (soft-deleted with expiry) and restored
- Admin product category management dashboard

### 4.3 Escrow & Payments

- **Xendit card checkout:** card buyers are redirected to Xendit's hosted Payment Session restricted to the `CARDS` channel; raw card details stay with Xendit.
- **Two-step buyer checkout:** order creation reserves inventory in `PENDING`; escrow is recorded only after a matching Xendit payment-session completion or supported GCash/Maya payment callback moves the order to `PAYMENT_HELD`.
- **Checkout idempotency:** buyer-scoped `checkoutKey` values prevent repeated checkout submissions from creating duplicate orders; payment-session reuse validates its order, amount, currency, country, and allowed channel.
- **Legacy Stripe reconciliation:** Stripe routes and credentials remain optional for previously created PaymentIntents and webhook events; new card orders use Xendit.
- **Financial arithmetic integrity:** escrow wallet, release, refund, adjustment, and ledger balance mutations use exact cent-based decimal operations before PostgreSQL `NUMERIC(14,2)` persistence; PostgreSQL numeric values are never concatenated as JavaScript strings.
- **PaymentIntent lifecycle reuse:** valid stored intents are reused through `requires_payment_method`, `requires_confirmation`, `requires_action`, `processing`, and `succeeded`; a new intent is created only when the stored intent is `canceled`, while ownership, amount, currency, and metadata checks remain enforced.
- **Xendit webhooks** (`/api/webhooks/xendit`) for completed card Payment Sessions and captured e-wallet payments; webhook callback token validation remains server-side.
- Payment flow: `PENDING` → `PAYMENT_HELD` → order confirmed → `COMPLETED` after buyer confirmation or verified delivery
- QR code generation for delivery handover verification (`/api/orders/:id/qr`)
- Order receipts confirmation endpoint

#### 4.3.1 Escrow Settlement & Financial Management *(Phase 3)*

A fully auditable financial ledger sits alongside the order/payment lifecycle above, answering "how much money is held, per seller, released, refunded, and what's pending settlement?" at any time:

- **Seller Wallets** — one wallet per business seller (`available_balance`, `held_balance`, `released_balance`, `refunded_balance`), updated atomically with every order/escrow event.
- **Escrow Ledger** — an immutable, append-only record of every fund movement (`PAYMENT_HELD`, `RELEASE`, `REFUND`, `PARTIAL_REFUND`, `ADJUSTMENT`, `REVERSAL`), each entry capturing before/after balances, the performing user, IP address, and user agent.
- **Settlement Tracking** — every release of escrowed funds creates a `settlement_releases` record (`AUTO` / `MANUAL` / `ADMIN_OVERRIDE`), preventing duplicate releases via a database-level partial unique index constraint.
- **Finance-controlled release** — buyer confirmation and QR handover move eligible non-COD orders to `HANDOVER_VERIFIED` without releasing funds. The 72-hour job moves eligible delivered non-COD orders to the Finance review queue; only authorized Finance & Escrow release moves the order to `COMPLETED` after all escrow payments are released. COD follows buyer receipt confirmation without escrow settlement.
- **Refund Accounting** — full and partial refunds reduce a seller's held balance and increase their refunded balance, with `escrow_payments.financial_state` tracking `REFUNDED` vs `PARTIALLY_REFUNDED` independently of the order status.
- **Escrow Freeze & Adjustment** — admins can freeze escrow tied to an order under dispute/investigation (blocking release until resolved) and issue CREDIT/DEBIT adjustments with a documented reason.
- **Seller Escrow Dashboard** (`/seller/escrow`) — wallet balance cards, a filterable escrow activity ledger, and a pending-settlements list with expected release dates.
- **Admin Escrow Center** (`/admin/escrow`) — platform-wide overview, global ledger, settlement history, monitoring (large transactions, suspicious refund rates, repeated seller issues, high-risk accounts), and a global audit trail, plus force-release/freeze/refund/adjustment actions.
- **Financial Reporting** — monthly seller reports (revenue/released/held/refund totals) and admin reports (gross marketplace volume, total held/released funds, refund volume, settlement metrics).
- **Audit Trail** — every escrow-affecting action (payment held, fund released, refund issued, settlement override, escrow frozen/adjusted) is logged with user, action, order, amount, timestamp, and IP address.

These six financial states (`HELD`, `PENDING_RELEASE`, `RELEASED`, `REFUNDED`, `PARTIALLY_REFUNDED`, `FROZEN`) are tracked per `(order, seller)` pair in `escrow_payments`, separately from the order status lifecycle below — see `TECHNICAL_ARCHITECTURE.md` §10.3–10.9 for full detail on the data model, release flows, concurrency guarantees, and reporting queries.

### 4.4 Order Management

Order status lifecycle:
```
PENDING → PAYMENT_HELD → CONFIRMED → PROCESSING → SHIPPED → OUT_FOR_DELIVERY → DELIVERED → HANDOVER_VERIFIED → COMPLETED
                                                                                           → DISPUTED
                                                                             → CANCELLED
                                                                             → REFUNDED
```

- Real-time status updates via Socket.IO (`order:updated` events)
- Checkout-created orders emit their actual status (`PENDING` before payment, `PAYMENT_HELD` after confirmation) rather than assuming payment is already secured.
- GPS-based tracking map (latitude/longitude waypoints stored in `order_tracking_locations`)
- Courier partner integration fields (tracking ID, label URL, pickup request)
- Evidence file upload for disputes

### 4.5 Dispute Resolution (Phase 4)

- Buyers open disputes tied to an order with categories (e.g., WRONG_ITEM, DAMAGED_PRODUCT).
- Escrow integration: When a dispute is opened, related escrow funds are frozen automatically.
- Status workflow: `OPEN → UNDER_REVIEW → WAITING_FOR_SELLER_RESPONSE → INVESTIGATION → RESOLUTION_PENDING → RESOLVED → CLOSED`.
- Evidence Management: Secure evidence storage for images/videos with size and type validation.
- Seller Response System: Sellers have a configurable window to respond, submit evidence, or offer refunds.
- Admin Investigation Center: Admins review cases, request info, escalate, or finalize resolutions.
- Resolution Engine: Standardized resolution types (BUYER_WINS, SELLER_WINS, PARTIAL_SETTLEMENT, etc.) triggering automated escrow refunds or releases.
- Appeals System: Users can appeal decisions with new evidence.
- Communication Center: Internal dispute messaging between buyer, seller, and admins.
- Fraud Detection: Risk flags for repeated claims or suspicious patterns.
- Analytics: Dashboards tracking dispute volume, resolution time, and win rates.

### 4.6 Messaging System

- Buyer–Seller conversations (1-to-1)
- Real-time via Socket.IO (`message:received`, `typing` events)
- Attachment support: images, videos, documents, ZIP (up to 20 MB)
- Buyer attachments use `/api/messages/conversations/:id/attachments`; business sellers use `/api/seller/messages/conversations/:id/attachments`. Both routes require authentication, the matching portal RBAC middleware, and service-level conversation participation authorization before storage.
- Attachment upload returns storage metadata to the portal, which then persists the rich attachment message through the existing participant-checked text-message endpoint.
- Message edit and delete (soft with tombstone)
- Seller message panel mirrors the buyer panel

### 4.7 Real-Time (Socket.IO)

Socket rooms:
| Room | Purpose |
|---|---|
| `user:{id}` | Personal user notifications |
| `conv:{id}` | Buyer-seller conversation |
| `order:{id}` | Order status updates |

Client events: `conversation:join`, `conversation:leave`, `message:send`, `typing`, `order:join`

Authenticated notifications are loaded through `/api/notifications` and `/api/notifications/unread-count`, with read state persisted through the existing read endpoints. `NotificationProvider` owns the user-scoped state at the application root and consumes `notification_received` from the authenticated personal room, deduplicating by persisted notification ID and rejecting payloads for another user. The event retains `type`, `title`, `message`, and `data`, and now also carries `id`, `userId`, `isRead`, `readAt`, and `createdAt` so the buyer and seller notification bells can render and mark the exact persisted row.

### 4.8 Seller Onboarding

The Seller Portal uses a recoverable, server-persisted five-step flow for the Davao City-only marketplace:

1. **Account Setup** — first/middle/last name, normalized email, phone, password policy, and separate email/phone verification states.
2. **Business Identity** — legal name, store/brand name, business type, Davao City address, and Philippines defaults. Legal identity is stored in `businesses`, not only in `users`.
3. **Ownership & Authorization** — owner/representative relationship, encrypted ID number, authorization document for non-owners, and applicable beneficial owners. The backend creates a temporary membership for the business step, then assigns the existing OWNER/MANAGER/STAFF membership role from the submitted relationship; client business IDs cannot grant access.
4. **Verification & Compliance** — ID, business registration, tax applicability, proof of address, and risk-based documents uploaded to private storage. Documents and the seller verification record use explicit `NOT_STARTED`, `INCOMPLETE`, `SUBMITTED`, `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, `NEEDS_RESUBMISSION`, and `SUSPENDED` states with review reasons.
5. **Payout Setup** — structured bank-account details with admin verification. TrustNest currently enables only the existing supported bank payout path; future processor/e-wallet methods require a real provider integration. Currency is always PHP and is assigned/rejected server-side; sellers never select a currency.

The process distinguishes `ACCOUNT_CREATED → BUSINESS_CREATED → OWNERSHIP_VERIFIED → COMPLIANCE_SUBMITTED → COMPLIANCE_APPROVED → PAYOUT_VERIFIED → SELLER_ACTIVATED`. A submitted form is not approval. The existing seller qualification guard still requires the backend to set `seller_can_sell = true` and `verification_status = 'VERIFIED'`; the new activation sync additionally requires verified business, ownership/compliance review, and payout. Employee membership does not bypass the business-level listing gate.

### 4.9 Store Hub Registration and Workforce

Store Hub uses a separate Owner/business-verification workflow from the legacy Seller onboarding flow. The public registration captures the legal Owner, Owner email verification, the designated Manager, business identity, compliance data, and private evidence. A registration remains `PENDING` until the application is complete and submitted; Admin review is restricted to `SUBMITTED` or `UNDER_REVIEW` registrations. Business verification is independent from Seller selling eligibility.

After verification, Admin can issue a one-time Manager setup invitation tied to the designated Manager and business. The invited Manager establishes a password and receives an Employee ID. The Manager controls business catalog records (business-scoped SKU; optional barcode/GTIN) and Seller/Delivery workforce invitations and relationship lifecycle. Payout-change requests follow a separate Manager-to-Finance review workflow; business verification does not itself approve a payout destination.

Store Hub business registration, document review/download, Manager setup, document removal/purge, payout review, and Manager recovery have dedicated backend services/routes and typed Admin Electron IPC/view surfaces. Existing-account transition cases are separately modeled, but their runtime route remains fail-closed until the required authorization is enabled. See the implementation record at the end of this document and `TECHNICAL_ARCHITECTURE.md` for as-built details and open limits.

### 4.10 Feedback System

- Users submit platform feedback with text
- Admin feedback dashboard for review
- Feedback entries stored in `feedback_entries` table

### 4.11 Address Management

- Buyers can save multiple shipping addresses
- Default address flagging
- Addresses prefilled at checkout

---

## 5. Technology Stack

### Frontend

| Layer | Technology |
|---|---|
| Framework | React 19 |
| Build Tool | Vite 7 |
| Routing | React Router DOM v7 |
| Styling | Tailwind CSS v4 |
| State | React Context API (Auth, Cart, Socket, Currency, Theme) |
| Real-time | Socket.IO Client v4 |
| HTTP Client | Native `fetch` via custom `api.js` service layer |
| Testing | Vitest + @testing-library/react + MSW + fast-check |
| Linting | ESLint 9 |

The buyer-facing marketplace homepage is composed from reusable React sections in `src/components/home/`: an announcement/value bar, full-bleed editorial product hero, data-backed popular-category rail, separate featured/new/trending product collections, marketplace value story, purchase-flow explanation, trust-signal summary, seller CTA, and support section. Featured Products and New Arrivals expose the existing catalog rows through accessible horizontal rails with previous/next controls instead of forcing an immediate Products-page jump. It consumes the existing public `productsAPI.list()` contract with `popular` and `newest` sorting; it does not introduce new business or payment APIs. Seller verification remains an emerald trust signal, while protected checkout remains a distinct teal transaction signal. The public buyer shell keeps existing authentication, cart, theme, notification, messaging, and role portal controls intact.

### Backend

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 |
| Framework | Express 5 |
| Real-time | Socket.IO 4 |
| Auth | JWT (`jsonwebtoken`) + bcryptjs |
| Database ORM | Raw SQL via `pg` (node-postgres) |
| File Uploads | Multer (memory storage) |
| Cloud Storage | AWS S3 (via `aws-sdk`) |
| Caching / Sessions | Redis (ioredis) with in-memory fallback |
| Payment Processing | Xendit for new card/e-wallet checkout; legacy Stripe reconciliation |
| PDF Generation | PDFKit |
| File Upload Protocol | tus-js-client (resumable uploads) |
| Validation | express-validator |
| Task Scheduling | `setInterval`-based background jobs (deletion, archive cleanup) |

### Database

| Layer | Technology |
|---|---|
| Primary DB | PostgreSQL (Neon for production) |
| Schema | `schema.sql` — plain SQL migrations |
| Extensions | `pgcrypto` (UUID generation) |
| Triggers | `set_updated_at` trigger on all mutable tables |

### Chatbot Microservice

| Layer | Technology |
|---|---|
| Framework | Flask 3.0 |
| AI Provider | Google Gemini 2.0 Flash (`google-generativeai`) |
| Fallback | Keyword-based auto-reply dictionary |
| CORS | Flask-CORS |
| Production Server | Gunicorn |

### Admin Desktop Application (Electron)

| Layer | Technology |
|---|---|
| Runtime / Shell | Electron 34+ with Context Isolation & Sandboxing |
| UI Framework | React 18 + TypeScript |
| Build Tool | Vite 6 + Tailwind CSS |
| Secure Storage | Electron `safeStorage` (Windows DPAPI, macOS Keychain, Linux Secret Service) |
| IPC Validation | Zod 4 Schema Validation across all IPC channels |
| Session Engine | Server-authoritative session via `/api/auth/me` with zero-token renderer exposure |
| Packaging | Electron Builder / Vite packaging scripts |
| Historical Note | Legacy Python + Tkinter client (`admin_system/admin_app.py`) is deprecated and archived |

### DevOps / Infrastructure

| Layer | Technology |
|---|---|
| Containerization | Docker (multi-stage build) |
| Cloud Platform | Render (free tier) |
| Database Cloud | Neon (free tier PostgreSQL) |
| Email | SendGrid (optional; console fallback) |
| CI/CD | GitHub Actions quality gates; Render deployment remains explicit and is not triggered by CI |
| Config | `.env` + `render.yaml` |

---

## 6. Project Structure

```
trust-nest-main/
├── src/                            # React frontend source
│   ├── main.jsx                    # Application entry point
│   ├── App.jsx                     # Root router and provider tree
│   ├── App.css / index.css         # Global styles
│   ├── assets/                     # Static assets (icons, SVGs)
│   ├── components/
│   │   ├── auth/                   # GoogleSignInButton
│   │   ├── buyer/                  # ProductCard, EscrowBadge
│   │   ├── home/                   # Marketplace hero, categories, product sections, trust, seller CTA, support
│   │   ├── layout/                 # Navbar, Footer, Layout, SellerLayout, BrandLogo
│   │   ├── messages/               # PortalMessagesPage (shared)
│   │   └── ui/                     # Avatar, Badge, Button, Input, Modal, Spinner, ThemeToggle, ComingSoonPanel
│   ├── context/
│   │   ├── AuthContext.jsx         # JWT auth state + Google OAuth
│   │   ├── CartContext.jsx         # Shopping cart state
│   │   ├── CurrencyContext.jsx     # Live FX rates + currency conversion
│   │   ├── SocketContext.jsx       # Socket.IO connection lifecycle
│   │   └── ThemeContext.jsx        # Dark/light mode toggle
│   ├── pages/
│   │   ├── auth/                   # Login, Register, ForgotPassword, ResetPassword, OAuthCallback
│   │   ├── cart/                   # CartPage
│   │   ├── checkout/               # CheckoutPage
│   │   ├── disputes/               # DisputesPage
│   │   ├── feedback/               # FeedbackPage
│   │   ├── messages/               # MessagesPage
│   │   ├── orders/                 # OrderListPage, OrderDetailPage
│   │   ├── products/               # ProductListPage, ProductDetailPage
│   │   ├── profile/                # ProfilePage (shared buyer/seller)
│   │   ├── admin/                  # AdminEscrowCenterPage, AdminDisputesPage (Phase 4)
│   │   └── seller/                 # Dashboard, Products, Listings, Orders, Messages, Analytics, Inventory, Appearance, Feedback, Onboarding, Escrow, Disputes (Phase 4)
│   ├── services/
│   │   ├── api.js                  # Typed fetch wrapper + all API call functions (incl. sellerAPI wallet/escrow, adminEscrowAPI)
│   │   └── socket.js               # Socket.IO client init/disconnect
│   ├── styles/                     # Buyer marketplace presentation tokens and responsive composition styles
│   ├── constants/                  # productCategories, countryCurrency, chatEmojis, sellerCompanies
│   ├── utils/
│   │   ├── authSession.js          # sessionStorage token helpers with legacy migration
│   │   ├── formatters.js           # Currency, date, number formatters
│   │   ├── googleAuthErrors.js     # OAuth error message mapper
│   │   ├── location.js             # Geolocation utilities
│   │   └── messages.js             # Message formatting helpers
│   └── test/
│       ├── unit/                   # Avatar, oauthService, reviewsEndpoint
│       ├── integration/            # avatarUrls, checkoutLocationAutofill, oauthFlow, registerFlow, sellerBusinessDisplayName
│       ├── properties/             # Property-based tests (adminAccessCode, backwardCompatibility, csrf, dataMinimization, errorMessages, logout, profilePicture, sessionManagement, socketInit)
│       ├── visual/                 # AvatarDemo
│       └── setup.js                # Vitest global setup
|-- server.cjs                      # Backend bootstrap, configuration, database initialization, dependency composition, static serving, and graceful shutdown
|-- backend/
|   |-- db.cjs                      # PostgreSQL pool and query diagnostics
|   |-- utils.cjs                   # Shared backend utility helpers
|   |-- middleware/                 # Extracted auth/RBAC middleware
|   |-- sockets/                    # Extracted Socket.IO connection/event registration
|   |-- jobs/                       # Extracted injectable scheduled job factories
|   `-- src/                        # Phase 0 Milestone 1 modular backend target
|       |-- app.cjs                 # Express/CORS/HTTP/Socket.IO construction
|       |-- config/integrations.cjs # Stripe/AWS/Redis optional integration initialization
|       |-- middleware/uploads.cjs  # Multer upload middleware and upload constants
|       |-- routes/                 # Route modules (system/product/notification/buyer/order/seller/escrow/wallet/dispute/analytics/verification extracted)
|       |-- controllers/            # Request controllers (product/notification/buyer/order/seller/escrow/wallet/dispute/analytics/verification extracted)
|       |-- services/               # Business services (product/notification/buyer/order/seller/escrow/wallet/dispute/analytics/verification extracted)
|       |-- repositories/           # SQL/data access repositories (product/notification/buyer/order/seller/escrow/wallet/dispute/analytics/verification extracted)
|       |-- middleware/             # Planned middleware home
|       |-- sockets/                # Planned socket modules
|       |-- jobs/                   # Planned job modules
|       |-- config/                 # Planned configuration modules
|       |-- database/               # Planned database boot/migration modules
|       |-- validation/             # Planned validation modules
|       |-- utils/                  # Backend utilities (verificationHelpers.cjs for verification/trust logic)
|       |-- constants/              # Planned constants
|       `-- errors/                 # Planned error helpers
├── schema.sql                      # PostgreSQL schema (incl. escrow, trust, seller onboarding, and admin_assignments)
├── admin_electron/                 # Modern Admin Desktop Application (Electron + React + TypeScript)
│   ├── main/                       # Main process (index.ts, window.ts, security.ts, secureStore.ts, apiClient.ts, ipcHandlers.ts)
│   ├── preload/                    # Preload script (index.ts) with contextBridge and zero-token exposure
│   ├── renderer/                   # React renderer (src/App.tsx, src/views/, src/styles/admin.css)
│   │   └── src/views/              # AdminShell, DashboardView, OrdersView, DisputesView, UsersView, AssignmentRequiredView, LoginView, RegisterModal
│   ├── shared/                     # IPC contract schemas (ipc-contracts.ts with Zod validation)
│   └── tests/                      # Electron integration, IPC, security, and view tests
├── admin_system/                   # Deprecated legacy Python Tkinter desktop app (archived reference)
│   ├── admin_app.py                # Legacy desktop source
│   └── TrustNestAdminSystem.spec   # Legacy PyInstaller build spec
├── trustnest_chatbot/
│   ├── app.py                      # Flask chatbot microservice
│   └── requirements.txt            # Python dependencies
├── scripts/
│   ├── designate-platform-admin.cjs # Out-of-band Platform Administrator bootstrap CLI
│   ├── preflight-assignment-migration.cjs # Preflight verification for admin_assignments DDL
│   ├── test-assignment-migration.cjs # Automated migration verification test
│   ├── test-backend-authorization.cjs # Comprehensive backend authorization test suite
│   ├── financial-http-rbac-smoke.cjs # HTTP financial/RBAC integration smoke test
│   ├── init-test-db.cjs              # Isolated PostgreSQL schema initializer
│   ├── production-smoke.cjs          # Mode-aware safe/full smoke checks
│   ├── check-secret-leaks.cjs        # Tracked-file secret-pattern scan, including Google OAuth client secrets
│   ├── validate-production-config.cjs # Secret-safe config validation
│   ├── verify-production-build.cjs   # Static artifact and backend syntax checks
│   ├── promote-admin.cjs           # CLI: promote user to admin by email
│   ├── query_user.cjs              # CLI: query user by email
│   └── migrations/
│       ├── 20260907_model_a_unified_admin.sql
│       ├── 20260907_model_a_unified_admin_rollback.sql
│       └── 20260915_admin_assignments.sql # Governed Model A assignment DDL & constraints
├── public/                         # Static frontend assets (images, etc.)
├── index.html                      # Vite entry HTML
├── package.json                    # Node.js dependencies + scripts
├── vite.config.js                  # Vite + Tailwind + proxy config
├── vitest.config.js                # Test runner configuration
├── eslint.config.js                # ESLint flat config
├── Dockerfile                      # Multi-stage Docker build
├── docker-compose.test.yml          # Disposable PostgreSQL (port 15432) + Redis test services
├── render.yaml                     # Render.com blueprint
├── .github/workflows/ci.yml         # CI quality gates and deployment gate
├── aws.env                         # AWS environment variable template
├── README.md                       # Developer setup and API reference
├── TODO.md                         # Task tracking (in-progress)
├── ADMIN_REGISTRATION_FIX.md       # Fix notes for admin registration
├── GOOGLE_OAUTH_SETUP.md           # Google OAuth configuration guide
└── verify-task-2.3.md              # Verification notes for task 2.3
```

---

## 7. Environment Configuration

### Required `.env` Variables

```env
# Database
DATABASE_URL=postgresql://user:pass@host/db

# Auth
JWT_SECRET=your-secret-key

# Admin System
ADMIN_COMPANY_EMAIL_DOMAIN=yourcompany.com    # Restrict admin email domain
ADMIN_INVITE_TTL_HOURS=168                    # Invite expiry (default: 7 days)
ADMIN_BOOTSTRAP_KEY=...                        # Legacy bootstrap (optional)
IT_MASTER_PASSWORD=...                         # IT panel unlock password
IT_SERVICE_EMAIL=...                           # Auto-login for IT service account
IT_SERVICE_PASSWORD=...                        # Active administrator account with role = admin

# Google OAuth (optional)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SERVER_URL=http://localhost:4000               # OAuth redirect base URL

# Frontend / CORS
CLIENT_ORIGIN=http://localhost:5173
SELLER_CLIENT_ORIGIN=http://localhost:5173       # separate Seller Portal origin when deployed independently

# AWS S3 public media (optional — falls back to local public-media storage)
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_REGION=ap-southeast-1
AWS_BUCKET_NAME=trustnest-media

# Sensitive evidence storage (disabled unless a private target is explicitly configured)
SENSITIVE_EVIDENCE_STORAGE_MODE=disabled  # or "s3-private"
SENSITIVE_EVIDENCE_S3_BUCKET=...
SENSITIVE_DATA_ENCRYPTION_KEY=...          # dedicated encryption secret; do not reuse JWT_SECRET in production
EMAIL_VERIFICATION_TTL_SECONDS=86400

# Legacy Stripe reconciliation (optional; new checkout uses Xendit)
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Redis (optional — falls back to in-memory)
REDIS_URL=redis://...

# Email (Alpha-safe default is console-only)
ALPHA_EMAIL_MODE=console                      # console, allowlist, or disabled
ALPHA_EMAIL_ALLOWLIST=approved@example.test   # only used by allowlist mode
PASSWORD_RESET_EMAIL_PROVIDER=console         # external providers require allowlist mode
SENDGRID_API_KEY=...
PASSWORD_RESET_EMAIL_FROM=no-reply@trustnest.com
PASSWORD_RESET_EMAIL_FROM_NAME=TrustNest

# Chatbot (optional — for standalone Flask service)
GOOGLE_API_KEY=...
CHATBOT_PORT=5000

# Escrow Settlement & Financial Management (optional — sensible defaults provided)
ESCROW_AUTO_RELEASE_HOURS=72                   # Review-window hours after DELIVERED before Finance review
ESCROW_RELEASE_JOB_INTERVAL_MS=300000          # How often releaseEscrowFundsJob checks for Finance review (default: 5 minutes)
ESCROW_LARGE_TRANSACTION_THRESHOLD=50000       # Ledger amount (PHP) flagged in Admin Escrow Center monitoring

# Server
PORT=4000
NODE_ENV=development
```

---

## 8. Development Setup

### Prerequisites

- Node.js 20+
- PostgreSQL (or Neon account)
- Python 3.9+ (for admin app and chatbot)
- Git

### Steps

```bash
# 1. Install Node dependencies
npm install

# 2. Configure environment
cp aws.env .env      # Add all required variables

# 3. Initialize database
# Run schema.sql in your PostgreSQL instance

# 4. Start full dev stack (client + server concurrently)
npm run dev

# Frontend: http://localhost:5173
# Backend API: http://localhost:4000

# 5. (Optional) Start chatbot service
cd trustnest_chatbot
pip install -r requirements.txt
python app.py

# 6. (Optional) Start admin desktop app
npm run admin:app
```

### NPM Scripts Reference

| Script | Description |
|---|---|
| `npm run dev` | Start frontend (Vite) + backend (Express) concurrently |
| `npm run dev:client` | Start Vite dev server only |
| `npm run dev:server` | Start Express server only |
| `npm run build` | Production build (Vite) |
| `npm run test` | Run all tests (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:ui` | Vitest UI mode |
| `npm run test:coverage` | Coverage report |
| `npm run lint` | ESLint check |
| `npm run admin:app` | Launch admin Python app |
| `npm run admin:build` | Package admin app as Windows .exe |
| `npm run admin:promote` | CLI: promote user to admin |

---

## 9. Deployment

### Render + Neon (Free Tier)

1. Create a Neon PostgreSQL project and run `schema.sql`
2. Push repo to GitHub
3. In Render: **New → Blueprint** → connect repo
4. Render reads `render.yaml` → creates `trustnest` web service
5. Set environment variables in Render dashboard (see section 7)
6. Redeploy

### Docker

```bash
docker build \
  --build-arg VITE_API_BASE=/api \
  -t trustnest .

docker run -p 3000:3000 --env-file .env trustnest
```

The Docker image uses a **multi-stage build**:
- Stage 1 (`build`): Installs all deps + runs `vite build`
- Stage 2 (production): Copies `dist/`, `server.cjs`, the required `backend/` runtime tree, and production deps

### Production Considerations

| Concern | Current State | Recommendation |
|---|---|---|
| Static file serving | Express serves Vite `dist/` | OK for small scale; use CDN for larger scale |
| Process manager | `node server.cjs` directly | Use PM2 or supervisor |
| Redis | In-memory fallback | Configure real Redis for session/rate-limit persistence |
| File uploads | AWS S3 (optional) | Always configure S3 in production |
| Email | Console fallback | Configure SendGrid for production |
| CI/CD | GitHub Actions quality gates; Render deployment remains explicit | Configure CI secrets and require green gates before deployment |
| HTTPS | Render handles TLS | OK |
| Health check | `GET /api/health` | Configured in `render.yaml` |

---

## 10. Admin System (Desktop App)

> **Detailed reference:** [`docs/Job_2.6.1_Admin_Authorization_Model.md`](docs/Job_2.6.1_Admin_Authorization_Model.md) · [`docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md`](docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md) · [`docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md`](docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md) · [`docs/TrustNest_Admin_Module_Role_Architecture.md`](docs/TrustNest_Admin_Module_Role_Architecture.md)

### Overview

The Admin System is a standalone **desktop application** built with **Electron + React 18 + TypeScript + Vite**, located in `admin_electron/`. It replaces the legacy Python/Tkinter application (`admin_system/admin_app.py`) with a modern, high-security multi-process desktop architecture communicating with the TrustNest backend API over HTTPS.

### Directory Structure

```
admin_electron/
├── main/
│   ├── index.ts                  # App lifecycle and window initialization
│   ├── window.ts                 # BrowserWindow creation with security settings
│   ├── security.ts               # WebPreferences hardening, CSP, navigation locks
│   ├── secureStore.ts            # safeStorage DPAPI encrypted token vault
│   ├── apiClient.ts              # Backend HTTPS client with token injection & error mapping
│   ├── ipcHandlers.ts            # IPC channel handlers with Zod schema validation
│   └── challengeStore.ts         # In-memory opaque challenge token store
├── preload/
│   └── index.ts                  # ContextBridge exposing window.adminApi (zero-token boundary)
├── renderer/
│   ├── src/
│   │   ├── main.tsx              # React mounting root
│   │   ├── App.tsx               # View state machine (CHECKING_SESSION, LOGIN, REGISTER, ASSIGNMENT_REQUIRED, ADMIN_SHELL)
│   │   ├── styles/admin.css      # Dark-theme desktop design system
│   │   └── views/
│   │       ├── SplashScreen.tsx  # Startup session validation view
│   │       ├── LoginView.tsx     # Direct email/password admin login
│   │       ├── RegisterModal.tsx # Employee registration modal with code validation
│   │       ├── AssignmentRequiredView.tsx # Assignment code redemption view
│   │       ├── AdminShell.tsx    # Dynamic module navigation shell
│   │       ├── DashboardView.tsx # Overview KPIs and system pulse
│   │       ├── OrdersView.tsx    # Order list & operational status progression
│   │       ├── DisputesView.tsx  # Dispute investigation & evidence review
│   │       ├── UsersView.tsx     # User directory & verification management
│       ├── AdminTeamView.tsx # Canonical-team assignment, invitation, enrollment, and lifecycle controls
│       ├── StoreHubRegistrationsView.tsx # Registration queue, verified/all filters, evidence, Manager setup
│       ├── StoreHubPayoutsView.tsx # Finance review of masked Store Hub destinations
│       ├── StoreHubManagerRecoveryView.tsx # Trust & Safety recovery decisions
├── shared/
│   └── ipc-contracts.ts          # ADMIN_CHANNELS registry, Zod schemas, sanitized renderer types
└── tests/                        # Vitest test suite for IPC, auth, views, and security controls
```

### Security Architecture & Zero-Token Boundary

The Electron application implements strict defense-in-depth isolation:
1. **Renderer Isolation:** `webPreferences` specifies `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`. The renderer process has no direct Node.js access or network sockets.
2. **Zero-Token Exposure:** JWT tokens are stored exclusively in the main process, encrypted at rest using Electron `safeStorage` (backed by Windows DPAPI, macOS Keychain, or Linux Secret Service). The renderer never receives, handles, or stores JWT tokens.
3. **Zod-Validated IPC Contracts:** Every IPC communication crossing the preload barrier is validated by strict Zod schemas defined in `shared/ipc-contracts.ts`.
4. **Navigation Locks & CSP:** Renderer window navigation is permanently locked to local bundle files; external URL requests are blocked or dispatched via `shell.openExternal`.

### View State Machine (`App.tsx`)

The application lifecycle follows a strict Finite State Machine:
- `CHECKING_SESSION` — Evaluates stored credentials on boot via `GET /api/auth/me` and `GET /api/admin/assignment/me`.
- `LOGIN` — Direct admin authentication. 401 errors evict stored sessions; 403 errors preserve the session. If the backend is offline, credentials are kept intact and a non-destructive connectivity warning is displayed.
- `REGISTER` — Admin employee registration requiring an authorized invite/access code, employee ID, age verification, and personal profile details.
- `ASSIGNMENT_REQUIRED` — Displayed when an administrator possesses valid platform credentials (`users.role = 'admin'`) but has no active record in `admin_assignments`. Provides an activation code redemption UI.
- `ADMIN_SHELL` — Main operational workspace. Functional teams and module tabs are dynamically filtered to display only modules that match the user's active canonical assignments (`user.assignmentContext.modules`).

### Implemented Core Modules

| View | Module ID | Primary Endpoint | Description & Safety Boundaries |
|---|---|---|---|
| **Dashboard** | `dashboard` | `GET /api/admin/overview` | Platform-wide KPIs: buyers, sellers, orders, disputes, account deletion queue, and health pulse. |
| **Orders** | `orders` | `GET /api/admin/orders`<br>`PATCH /api/admin/orders/:id/status` | Order listing, search, status filters, and operational status progression (`PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).<br>**Job 2.5 Order-Team Safety Rule:** Fiduciary financial transitions (`COMPLETED` / escrow release, `REFUNDED`) are omitted from ordinary order operations to prevent accidental fund movements. |
| **Disputes** | `disputes` | `GET /api/admin/disputes`<br>`GET /api/admin/disputes/:id`<br>`PATCH /api/admin/disputes/:id` | Dispute case inspection, evidence file review, dispute status updates (`UNDER_REVIEW`, `INVESTIGATION`, `RESOLUTION_PENDING`). Financial resolution is deferred to authorized dispute/finance specialist flows. |
| **Users** | `users` | `GET /api/admin/users`<br>`PATCH /api/admin/users/:id/verify` | Comprehensive user directory, filter by role/verification status, and user verification toggling. |
| **Assignment Required** | N/A | `POST /api/admin/assignment/accept` | Code redemption interface allowing unassigned administrators to enter their 10-digit assignment code to atomically activate their operational role. |
| **Admin Team** | `admin_team` | `/api/admin/assignments/*`, `/api/admin/enrollments/*` | Six canonical teams; assignment-aware roster, email-bound invitations, enrollment credentials, suspension, and revocation under team-scoped authorization. |
| **Store Hub Management** | `store_hub` | `/api/admin/store-hub/business-registrations/*` | Registration queue, verified/all filters, detail and evidence review, document removal/purge controls, and eligible designated-Manager provisioning. |
| **Store Hub Payout Review** | `payments` | `/api/admin/store-hub/payout-destinations/*` | Finance-authorized review of masked Store Hub payout destinations, separate from Manager requests and escrow execution. |
| **Manager Recovery** | `store_hub_recovery` | `/api/admin/store-hub/business-registrations/*/recovery-code`, recovery routes | Trust & Safety recovery review with explicit decision authority and audit trail. |

### Governed Model A Authorization Invariants

1. **INV-A (Single Active Assignment):** Each administrator may hold at most one `ACTIVE` assignment row in `admin_assignments`, enforced by partial unique index `idx_one_active_per_admin`.
2. **INV-M (Single Team Leader):** Each functional team may have at most one active `TEAM_LEADER`, enforced by partial unique index `idx_one_active_team_leader_per_team`.
3. **INV-N (Canonical Intersection):** Effective capabilities are always computed via canonical intersection:
   `Effective Permissions = Granted ∩ CanonicalPolicy(team, role)`
   `Effective Modules = Assigned ∩ CANONICAL_MODULES[team]`
4. **INV-P / INV-Q (Mandatory Email Binding):** Newly generated invitation codes must be bound to the intended user's email address. Legacy un-bound codes cannot activate `TEAM_LEADER` or `PLATFORM_ADMINISTRATOR` roles.
5. **INV-T (Platform Administrator Bootstrap):** Initial Platform Administrator designation is executed exclusively through the server-side CLI tool (`node scripts/designate-platform-admin.cjs <email>`). It is not exposed via HTTP or Electron self-service.

### Running & Building the Electron App

```bash
# Run in development mode (starts Vite renderer and launches Electron main process)
npm run admin:dev

# Run tests
npm run admin:test

# Build production executable
npm run admin:build
```

---

## 11. Chatbot System

### Architecture

The chatbot is a separate **Flask microservice** (`trustnest_chatbot/app.py`) with two response modes:

1. **Gemini Mode** (when `GOOGLE_API_KEY` is set): Uses Google Gemini 2.0 Flash with a TrustNest-specific system prompt. The AI persona is named **Kiana**.
2. **Auto-Reply Fallback**: Keyword-based response dictionary (~100+ entries) covering orders, payments, disputes, escrow, seller onboarding, and account management.

### System Prompt (Kiana Persona)

> *"You are Kiana, the official Customer Assistant of TrustNest, a secure buy-and-sell platform for home essentials and tools in the Philippines..."*

Kiana provides internal app links, explains escrow, guides dispute workflows, and directs users to `support@trustnest.com` for unresolved issues.

### Integration

The backend (`server.cjs`) also handles chatbot requests at `POST /api/chatbot` / `POST /chatbot` as a passthrough or fallback. The standalone Flask service is optional — the Express server can serve the auto-reply logic directly.

---

## 12. Known TODOs & Work In Progress

Based on internal `TODO.md` and project files:

- [x] *(Phase 0D)* GitHub Actions CI defines scoped lint, unit/property/frontend tests, service and PostgreSQL financial tests, configuration validation, production build verification, Docker build/runtime/health, security audit, smoke tests, and diagnostic artifact upload. It does not trigger Render deployment automatically; live execution remains a Phase 0D-V release gate.
- [x] Seller dashboard and analytics pages consume live `GET /api/seller/dashboard` data (mock seller analytics removed)
- [x] *(Job 2.4/2.5/2.6)* Admin system migrated from Python/Tkinter to Electron + React + TypeScript with Windows DPAPI/safeStorage credential isolation and Governed Model A assignment enforcement.
- [x] `SellerDashboardPage.jsx` had syntax/style bugs (resolved per TODO.md)
- [ ] Redis is using in-memory fallback in development (rate limiting not persistent)
- [ ] Email is using console fallback in development (no real emails sent)
- [ ] `ComingSoonPage.jsx` and `ComingSoonPanel.jsx` suggest some features are still being built
- [x] *(Phase 0B/0D)* Financial verification covers service-level and isolated PostgreSQL paths; HTTP/RBAC coverage is provided by `scripts/financial-http-rbac-smoke.cjs`. Real PostgreSQL execution requires the disposable test database.
- [ ] *(Phase 3)* `EscrowBardge.jsx` filename typo — exports are correctly named, but the file itself should be renamed to `EscrowBadge.jsx` (3 import sites + 1 test mock to update)
- [ ] *(Phase 3)* `releaseEscrowFundsJob` runs on a single in-process `setInterval`; a multi-instance deployment would run it redundantly on every instance (safe due to idempotency, but wasteful — consider a leader-election or external scheduler for horizontal scaling)
- [x] *(Phase 0C)* Security hardening complete: Helmet headers, endpoint rate limiting, sessionStorage token migration, IT_MASTER_PASSWORD env-only, production JWT secret validation, Socket.IO claim binding, structured SecurityAudit logging, and malformed-payload error handling.
- [ ] *(Phase 0C remaining)* Bearer JWT is still accessible to JavaScript; future phase should evaluate httpOnly SameSite cookies plus CSRF protection.
- [ ] *(Phase 0C remaining)* Rate-limit state is in-memory; configure persistent Redis in production for multi-instance correctness.
- [ ] *(Phase 0C remaining)* Security logs are console-only; forward to a centralized log drain or SIEM.
- [ ] *(Historical Update 86 / legacy Stripe path)* Stripe Elements requires `VITE_STRIPE_PUBLISHABLE_KEY` only for the retained legacy Stripe checkout/reconciliation path; new card checkout uses Xendit and hosted payment configuration still requires direct deployment verification.
- [x] *(2026-08-25 homepage redesign)* Removed the placeholder social-icon row from `Footer.jsx`; public footer links now point to supported marketplace, seller, support, and account routes.
- [x] *(2026-08-27 seller portal UX remediation)* Added the public `/seller/register-guide`, distinct seller footer destinations, buyer-to-seller logout confirmation using the existing logout flow, accessible dialog semantics, and TrustNest-consistent seller authentication/registration surfaces. Existing seller membership, company-email Google OAuth, onboarding, verification, and buyer authentication contracts remain unchanged.
- [x] *(Job 2.8, 2026-09-21)* Added Governed Case Dockets & RFIs: four qualified case types, six `cases.*` permissions, 18 explicitly guarded backend routes, read-only minimized docket projections, time-bounded/revocable contextual grants, participant-scoped RFI lifecycle, private attachment validation/storage, and typed Electron IPC/UI integration. Local disposable verification passed all 46 frozen assertions; hosted provider behavior remains unverified.
- [x] *(2026-10-17, superseded by 2026-10-18 local coordination update)* Case Dockets & RFIs were first narrowed to Trust, Safety & Resolution, Marketplace & Catalog, and Finance & Escrow. The later local coordination change restored Store Hub & Account Operations participation for governed dispute referrals; Platform Governance remains excluded. The current source and the 2026-10-18 record are authoritative for this local scope; hosted behavior remains unverified.

---

## Current As-Built Record — Admin Electron, Store Hub, and Delivery (2026-11-19)

This record summarizes implemented repository behavior and local verification evidence, not every recommendation in the architecture plans. Hosted evidence cited in prior release work is historical and does not establish current deployment, hosted schema, account, provider, or gate state. Source plans and reconciliation references include [`Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`](Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md), [`Delivery/Store_Hub_Account_Migration_and_Release_Plan.md`](Delivery/Store_Hub_Account_Migration_and_Release_Plan.md), [`Delivery/Store_Hub_and_Workforce_Architecture_Revision.md`](Delivery/Store_Hub_and_Workforce_Architecture_Revision.md), [`docs/TrustNest_Admin_Module_Role_Architecture.md`](docs/TrustNest_Admin_Module_Role_Architecture.md), [`docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md`](docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md), [`docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md`](docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md), and the Job 2.10/2.16–2.19 Delivery records.

### HET Portal brand rename

- The active user-facing product brand is **HET Portal**, renamed from **TrustNest**. This is evidenced by the SPA document title, footer, chatbot copy, authentication shells, delivery portal, and Admin Electron surfaces.
- TrustNest remains the historical/repository identity and is intentionally retained in technical identifiers such as `trustnest.me`, `trustnest.com`, `trustnest-admin`, `trustnest_test`, package/app IDs, asset names, and compatibility text. This record does not claim a full namespace, domain, database, or hosted-configuration migration.

### Store Hub changes

- Added a business-registration flow for the legal Owner to submit business identity, ownership/compliance information, private evidence, Owner email verification, and the designated Manager identity. The Owner application is separate from legacy Seller onboarding and does not itself create an operating Manager account.
- Added registration states and Admin review. An application is reviewable only after submission (`SUBMITTED`/`UNDER_REVIEW`); an incomplete `PENDING` application is not eligible for approval or rejection. Business verification, Owner email verification, Seller eligibility, and account activation remain separate facts.
- Added authorized Manager provisioning after eligibility checks. A single-use setup invitation lets the designated Manager establish credentials; Store Hub Employee IDs are used for Store Hub sign-in. The Manager then manages business-scoped Seller/Delivery relationships and the Store Hub catalog.
- Added business-scoped catalog, payout-destination/change-request workflows, Manager recovery, and existing-account transition case records. Store Hub relationships determine the Store Hub portal boundary; a legacy `users.role` value alone does not grant Store Hub or Admin authority. Buyer routes reject Store Hub relationships.
- Added sensitive-document review, authenticated download, soft removal, audit history, and a separately guarded permanent purge path. Purge is not a general delete operation; production purge is not claimed by this documentation.
- Added registration service-readiness checks and fail-closed route gating. Missing/incompatible schema dependencies keep registration unavailable rather than allowing a partial write.

### Admin Electron changes

- Expanded governed administrative workforce policy with the `STORE_HUB_AND_ACCOUNT_OPERATIONS` team and the `MARKETPLACE_AND_CATALOG` label; the historical `FULFILLMENT_AND_LOGISTICS` operational team is now retired, leaving five active canonical teams in the current policy.
- Replaced the canonical `MERCHANT_AND_CATALOG` team label with `MARKETPLACE_AND_CATALOG` and added `STORE_HUB_AND_ACCOUNT_OPERATIONS`. The team-structure migration relabels assignment/enrollment/case metadata; it does not delete the assigned staff accounts. Store Hub registration and workforce administration moved to its own team. Trust & Safety owns Manager recovery, while Finance owns payout destination review.
- Added Admin Team assignment/invitation/enrollment/lifecycle views, Store Hub registration queue and detail views, verified/all registration filters, evidence and document actions, designated-Manager provisioning, payout review, Manager recovery, and account-transition case views. Typed Electron IPC and main-process API handlers mediate these views; the renderer does not hold backend tokens.
- Backend authorization remains authoritative: active assignment, canonical team/module policy, explicit permission, and business/record scope are checked server-side. Navigation visibility is not an authorization grant.

### Delivery changes and local verification

- Implemented the Delivery foundation and domain boundaries: immutable order-item business identity, Delivery task/assignment/attempt/evidence persistence, the Application Transition Boundary, Order State ownership, separate execution versus seller-management authorization, reservation-first idempotency with fencing, and guards for the legacy `DELIVERED` writers.
- Implemented seller-owned handoff from Seller Orders, single-business task creation, assignment response/start/outcome/retry behavior, assigned-actor completion at `POST /api/delivery/tasks/:taskId/complete`, bounded evidence and retention metadata, idempotent replay, and owner/governed-admin disposition controls.
- Jobs 2.12–2.19 passed within the local repository/disposable-PostgreSQL boundary, including integration/security and final recovered-delivery verification. The completion success path was exercised only in a disposable database with the gate temporarily opened and then reset; the configured local runtime remains `CLOSED` for all five gates.
- The current Delivery role direction is Store Hub `MANAGER` workforce provisioning, `SELLER` task assignment/reassignment, and `DELIVERY_WORKER` execution. Historical Job 2.10 Seller Employee wording remains a superseded architecture record for the affected Delivery design and is not evidence of a separate implemented Seller Employee system.

### Later local policy and coordination changes

- The Store Hub Delivery Worker eligibility reconciliation removed the redundant legacy `delivery_capabilities` prerequisite for Store Hub assignment/execution while retaining active same-business `DELIVERY_WORKER` membership, live identity, verified business state, assignment state, and action checks. The legacy capability service and `CAPABILITY_MANAGEMENT` gate remain unchanged and closed.
- Non-COD buyer confirmation/QR handover no longer releases escrow. The 72-hour job escalates eligible delivered orders to Finance review; Finance is the release authority. COD completion remains outside escrow settlement.
- Local Case Dockets/RFIs coordination now includes Trust, Safety & Resolution, Marketplace & Catalog, Store Hub & Account Operations, and Finance & Escrow; Platform Governance remains outside the cases module. The local additions for SHAO referrals, dispute-linked product flags, escrow-review timer pause/resume, and business-status coordination are not hosted-verified.
- Business map-coordinate editing was removed from registration, seller onboarding, Store Hub settings, directory, and Admin registration detail. The rollback migration is repository history and has not been applied to production.

### Planning records that remain non-implementation

- `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md` is the corrected implementation plan for future Admin enrollment/Employee-ID architecture. Its `READY FOR IMPLEMENTATION AUTHORIZATION` conclusion does not mean `admin_enrollments`, the target registration flow, or legacy retirement has been implemented.
- Store Hub Stage 4 and Stage 5 are local PASS records; Stage 6 account migration/legacy retirement remains blocked by recovery, identity-reconciliation, cohort, authorization-comparison, approval, and hosted-evidence requirements. No local preflight SQL or plan authorizes a hosted migration.

### Database and migration record

The implementation is represented by `schema.sql` and the Store Hub migration chain, including workforce foundation/lifecycle, business registration and verification, business data/catalog, Owner/Manager intake, Store Hub role and employee IDs, account-transition cases, sensitive-document purge controls, `20261011_admin_team_structure.sql`, and `20261014_admin_finance_payout_permission_backfill.sql`. The latter adds Finance payout view/review grants. Apply status is environment-specific; a migration file in the repository is not proof that a given database ran it.

### Removed, replaced, and still open

- Replaced the old Admin team key/label `MERCHANT_AND_CATALOG` with `MARKETPLACE_AND_CATALOG`; this is a team identity/assignment migration, not deletion of team members or their user accounts.
- Removed the Store Hub flow's reliance on generic Seller onboarding and role-column-only portal selection. No legacy Owner/Seller account is automatically converted by these changes; existing-account transition decisions are held behind a fail-closed Phase C gate.
- Added document removal and purge capabilities with separate audit and authorization controls. No production document purge is asserted here.
- The Admin registration UI currently shows review decision controls on a `PENDING` record even though the backend correctly rejects review until submission. That UI state mismatch should be fixed by disabling/hiding decision controls and explaining the required submission state.
- A verified business may disappear from the default review queue because the queue is state-filtered; the verified/all-registration views provide discovery. Manager provisioning remains a distinct action and must be confirmed from its resulting invitation/account record; verification alone is not proof that the Manager redeemed setup or can sign in.

## 13. Changelog / Development History

### HET Portal brand rename (2026-11-19)

- Recorded HET Portal as the current product brand and TrustNest as the former brand.
- Preserved TrustNest technical namespaces, domains, package identifiers, database names, and legacy compatibility paths as implementation identifiers rather than silently rewriting them.
- Source evidence includes `src/App.jsx`, `src/components/layout/Footer.jsx`, `src/components/Chatbot.jsx`, `src/components/auth/AuthExperienceShell.jsx`, `src/components/layout/DeliveryPortalLayout.jsx`, and the Admin Electron auth/shell views.

### Delivery implementation and local closure (Jobs 2.12–2.19, 2026-09-25)

- Added the Delivery persistence and transaction foundation: immutable order-item `business_id`, Delivery task/assignment/attempt/evidence/audit structures, migration-history/checksum controls, shared order locking, and fail-closed protections for the existing `DELIVERED` writers.
- Added the Application Transition Boundary, Order State Service ownership, separate assigned-actor versus seller-management predicates, provider isolation, reservation-first idempotency/fencing, assignment/task lifecycle, retries on the same task, bounded evidence, and the sole successful completion route.
- Added local verification for task creation, assignment acceptance/start/outcomes, retries, completion, evidence rollback, idempotent replay, legacy/financial regressions, business isolation, concurrency, and all five runtime gates. Jobs 2.17, 2.18, and 2.19 closed within the local/disposable-PostgreSQL boundary; hosted infrastructure, provider authentication, retention execution, and production gate state remain UNKNOWN or unavailable, and all five gates remain CLOSED in the verified local runtime.

### Delivery and escrow policy reconciliation (2026-10-16 to 2026-10-17)

- Store Hub Delivery Worker eligibility now relies on an active same-business `DELIVERY_WORKER` relationship, live identity, active/verified business, and assignment/action state; the redundant legacy `delivery_capabilities` prerequisite was removed from Store Hub worker eligibility and execution. The legacy capability service and `CAPABILITY_MANAGEMENT` gate remain unchanged and CLOSED.
- Buyer confirmation and QR handover now verify delivery without releasing non-COD escrow. The 72-hour job moves eligible delivered non-COD orders into Finance review; only Finance & Escrow releases funds and completes the order after all escrow payments are released. COD completion remains outside escrow settlement. These are local source/reconciliation records, not hosted deployment proof.

### Dispute coordination and business-map rollback (2026-10-18)

- Added local dispute coordination across TSR, MC, SHAO, and FE: governed SHAO participation through referrals, dispute-linked Marketplace product flags, persisted escrow-review timer pause/resume, and reasoned SHAO business-status coordination with audit outcomes. Platform Governance remains outside the cases module; the additive migrations are not hosted-verified.
- Removed business map pins and coordinate editing from registration, seller onboarding, Store Hub settings, public directory, and Admin registration detail. Business address/barangay remain text fields; the rollback migration is not claimed as applied to production.

### Notification schema release-control preflight (2026-10-25)

- Added an exact-candidate release preflight for the notification type constraint that preserves the observed five Delivery gate IDs and their state/version pairs before and after the additive schema repair. This is a release-control safeguard, not a gate transition, deployment authorization, or feature-readiness claim.

### Xendit checkout provider migration (current payment boundary)

- Xendit is the replacement provider for new card checkout through hosted Payment Sessions restricted to `CARDS`, and it also handles the supported GCash/Maya flows.
- Stripe remains only as a legacy reconciliation path for previously created PaymentIntents and webhook events. This record does not claim Stripe has been fully removed or that hosted provider configuration has been verified.

### Cross-Portal Authentication & Store Hub Buyer Isolation Fix (2026-10-06)

- Closed the critical cross-portal vulnerability where a Store Hub Manager/Seller/Delivery session that manually changed its URL from `/manager` to `/` rendered the Buyer Portal (profile displayed `Role: buyer`): business registration binds an existing TrustNest account without changing `users.role`, so portal ownership had to move from the role column to the server-resolved relationship in `business_memberships` / `delivery_worker_memberships`.
- Backend enforcement: `auth` resolves `req.hasStoreHubRelationship` per request from both Store Hub relationship tables (fail-safe to the `storeHub` JWT claim); `requireBuyerAccount` returns HTTP 403 `STORE_HUB_ACCOUNT_BLOCKED` and the `requireRoles('buyer')` branch skips Store Hub identities; `/api/feedback` routes gained the previously missing `requireBuyerAccount` gate, so direct API calls with a Manager/Seller/Delivery session are rejected independently of the frontend.
- Frontend guards: `Layout`, `ProtectedLayout`, and `BuyerProtectedLayout` redirect any `storeHubContext` session to `/manager`, `/seller/dashboard`, or `/delivery`; `authSession` portal helpers (`getUserPortal`, `getPortalHome`, `isBuyerUser`) are Store Hub-aware; `ProfilePage` self-redirects and labels the Account Snapshot `Manager/Seller/Delivery Worker (Store Hub)` instead of the raw role column; cart, product-detail, product-card, buyer-seller-transition, and login call sites pass `storeHubContext`.
- No database or schema changes; existing Manager, Seller, Delivery, Buyer accounts and business memberships are untouched; legitimate Buyer registration, login, and Buyer Portal browsing remain unaffected.
- Verified: 14 new backend authorization tests (`src/test/unit/storeHubBuyerPortalIsolation.test.js`), 10 new cross-portal integration tests SH-1–SH-10 (`src/test/integration/crossPortalAuth.test.jsx`); full suite passes at 58 files / 548 tests including live PostgreSQL integration; `npm run lint` clean.

### Job 2.6 — Admin Assignment & Module Access Enforcement (2026-09-16)

- Implemented database schema migration `scripts/migrations/20260915_admin_assignments.sql` creating the `admin_assignments` table with partial unique indexes `idx_one_active_per_admin` (INV-A) and `idx_one_active_team_leader_per_team` (INV-M). Added `target_team`, `target_functional_role`, `target_modules`, `target_permissions`, `intended_email`, and `created_by_*` provenance columns to `admin_invites` and `admin_codes`.
- Added preflight script `scripts/preflight-assignment-migration.cjs` and automated migration verification test `scripts/test-assignment-migration.cjs`.
- Implemented backend authorization engine in `backend/middleware/auth.cjs`: `CANONICAL_MODULES`, `CANONICAL_POLICY`, `computeEffectivePermissions`, `computeEffectiveModules`, `getActiveAdminAssignment`, `requireActiveAssignment`, `requireModuleAccess(moduleId)`, and `requirePermissionCheck(permission, serverRequiredTeam)`.
- Created route module `backend/src/routes/adminAssignment.routes.cjs` providing `GET /api/admin/assignment/me`, transactional `POST /api/admin/assignment/accept` with row locks and email binding validation, and privileged assignment management endpoints guarded by `admin.assignment.manage`.
- Protected existing operational routes with assignment and permission checks:
  - `orders.routes.cjs`: `requireModuleAccess('orders')`, `requirePermissionCheck('orders.update_status', 'FULFILLMENT_AND_LOGISTICS')`.
  - `dispute.routes.cjs`: `requireModuleAccess('disputes')`, `requirePermissionCheck('disputes.resolve', 'TRUST_SAFETY_AND_RESOLUTION')`, and appeal resolution checks.
  - `escrow.routes.cjs`: `requireModuleAccess('payments')`, `requirePermissionCheck('escrow.freeze', 'FINANCE_AND_ESCROW')`, release, refund, and adjustment checks.
  - `analytics.routes.cjs`: `requireModuleAccess('users')`, `requirePermissionCheck('users.verify', 'PLATFORM_GOVERNANCE')`, invite generation/revocation checks, and team-scoped directory enforcement for Team Leaders (HTTP 403 `FORBIDDEN_TEAM_BOUNDARY` on cross-team queries).
  - `verification.routes.cjs`: `requireModuleAccess('sellers')`, verification review, suspension, and reinstatement checks.
  - `seller.routes.cjs`: `requireModuleAccess('products')`, product category review checks.
- Implemented server-side bootstrap script `scripts/designate-platform-admin.cjs` for trusted out-of-band Platform Administrator provisioning (INV-T).
- Implemented Electron client enforcement: added assignment IPC channels (`ASSIGNMENT_GET`, `ASSIGNMENT_ACCEPT`), `AssignmentRequiredView.tsx` activation gate, and dynamic navigation filtering in `AdminShell.tsx`.
- Added comprehensive integration test suite `scripts/test-backend-authorization.cjs` (655 lines) verifying end-to-end authorization across all 5 functional teams, 3 roles, negative access cases, and anti-escalation boundaries.

### Job 2.6.1 — Governed Model A Authorization Architecture (2026-09-14)

- Authored comprehensive authorization architecture specification in `docs/Job_2.6.1_Admin_Authorization_Model.md` defining Governed Model A to resolve critical vulnerabilities C-01 (unrestricted admin operational access) and C-02 (unrestricted invitation generation).
- Defined 5-layer authorization validation pipeline: Authentication → Active Assignment → Canonical Team Policy → Valid Module Scope → Explicit Permission.
- Established canonical policy mapping across 5 functional teams (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) and 3 functional roles (`TEAM_MEMBER`, `TEAM_LEADER`, `PLATFORM_ADMINISTRATOR`).
- Established canonical intersection invariants (INV-N): stored permissions and module lists cannot override canonical boundaries.
- Formulated anti-escalation rules (INV-O, INV-V), mandatory email binding (INV-P, INV-Q), and out-of-band bootstrap requirements (INV-T).

### Job 2.5.1 — Admin Authentication, Registration & Assignment Architecture Review (2026-09-13)

- Executed exhaustive repository audit of admin authentication, registration, and module boundaries, published in `docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md`.
- Uncovered critical security vulnerability C-01: unconstrained Model A allowed any user with `role = 'admin'` to access all operational modules and execute financial mutations (escrow release, refund, freeze, dispute resolution).
- Uncovered critical security vulnerability C-02: `canGenerateAdminInvites()` defaulted to any admin, allowing unconstrained admin invite creation.
- Discovered absence of an operational assignment layer between admin identity and module execution, establishing the necessity of Governed Model A.

### Job 2.5 — Core Admin Modules (2026-09-13)

- Implemented Wave-1 core operational modules in `admin_electron/renderer/src/views/`:
  - `DashboardView.tsx`: Real-time KPI cards (buyers, sellers, orders, disputes, deletion queue) and system pulse via `GET /api/admin/overview`.
  - `OrdersView.tsx`: Order table, search, status filtering, order details drawer, and operational status transitions via `GET /api/admin/orders` and `PATCH /api/admin/orders/:id/status`.
  - `DisputesView.tsx`: Dispute queue, evidence inspector, dispute messages, and investigation status updates via `GET /api/admin/disputes` and `PATCH /api/admin/disputes/:id`.
  - `UsersView.tsx`: Platform user directory, search, role filters, and verification toggling via `GET /api/admin/users` and `PATCH /api/admin/users/:id/verify`.
- Enforced the **Job 2.5 Order-Team Safety Rule (Defense-in-Depth)**: restricted order status updates to operational fulfillment transitions (`PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`), deliberately omitting fiduciary financial transitions (`COMPLETED` / escrow release, `REFUNDED`) from ordinary order operations.
- Added 8 operational IPC channels in `admin_electron/shared/ipc-contracts.ts` and `admin_electron/main/ipcHandlers.ts` with strict Zod validation.
- Added unit and view integration test suites: `admin_electron/tests/dashboard.test.ts`, `orders.test.ts`, `disputes.test.ts`, `users.test.ts`, and `apiClient25.test.ts`.

### Job 2.4 — Authentication, Session Engine & Core (2026-09-11)

- Built modern Electron desktop application in `admin_electron/` (Electron, React 18, TypeScript, Vite, Tailwind CSS), superseding the legacy Python/Tkinter client.
- Implemented secure session engine in `admin_electron/main/secureStore.ts` using Electron `safeStorage` (Windows DPAPI / macOS Keychain) with a zero-token renderer boundary.
- Implemented direct admin authentication flow (no OTP requirement, separate from buyer/seller OTP sessions).
- Added finite state machine in `App.tsx`: `CHECKING_SESSION` → `LOGIN` / `OTP_CHALLENGE` / `REGISTER` / `ADMIN_SHELL`.
- Built employee registration modal (`RegisterModal.tsx`) requiring 10-digit access code, 6-digit employee ID, and personal details.
- Implemented server-authoritative session revalidation via `GET /api/auth/me` with non-destructive offline warning handling.
- Added IPC security isolation in `security.ts` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP headers, navigation locks).

### Seller Portal Membership Boundary (2026-08-26)

- Added dedicated Seller Portal authentication and routing, including seller-specific password reset and OAuth callback entry points.
- Added backend-authoritative `businesses`, `business_memberships`, and `seller_invitations` persistence with active membership/business revalidation, single-business auto-selection, and authorized multi-business selection.
- Added owner/manager invitation support and invitation-only employee password/Google onboarding. Seller Google OAuth requires a pre-authorized company email and exact match with Google's verified email; `login_hint` is advisory only.
- Preserved `seller_id` ownership for existing products, orders, wallets, escrow, settlements, disputes, analytics, and messaging by resolving each employee session to the business owner's seller account.
- Added idempotent schema/runtime backfill and focused membership/company-email OAuth regression coverage. Local tests do not prove hosted OAuth/provider, deployment, or restart behavior.

### Seller Registration and Verification (2026-08-27)

- Replaced the old seller registration/onboarding contract with the five-step Davao City flow: account, business identity, ownership/authorization, evidence-backed compliance, and structured payout.
- Added normalized `seller_onboarding_applications`, `business_ownership`, `beneficial_owners`, and `seller_payout_accounts` tables, encrypted sensitive identifiers, masked seller responses, optimistic version checks, private document uploads, protected admin document retrieval, payout review, and audit events.
- Extended the existing `seller_verifications` workflow and admin review boundary; verification approval alone cannot activate a five-step seller until the PHP payout is verified. Existing `seller_id` commerce, wallet, escrow, and settlement ownership remains unchanged.
- Added Davao City/Philippines server validation, fixed PHP payout/listing defaults, and regression tests for unauthorized documents, non-PHP currency, out-of-scope addresses, secure response minimization, and the new account setup UI.
- Release assessment remains unchanged: local implementation does not prove hosted S3/email/Redis/restart behavior, and the documented high/critical dependency audit findings remain release blockers.

### Seller Portal UX and Navigation Remediation (2026-08-27)

- Added the public `/seller/register-guide` with business eligibility, required information, verification expectations, post-registration status, and the five-step seller registration process.
- Renamed the buyer-facing seller CTA to `Register my business shop`; seller registration process, onboarding, and sign-in now have distinct destinations and purposes, with no seller registration link using the buyer `#how-it-works` section.
- Added `BuyerSellerTransitionGuard` for `/seller/login` and actual `/seller/register` transitions. It requires an authenticated buyer to confirm logout, reuses `AuthContext.logout()`, preserves the buyer session on cancel, and keeps informational seller pages public.
- Reused TrustNest buyer tokens/components and added responsive seller-public styles for Seller Portal login, registration, guide, dark mode, and accessible transition dialogs. Seller company-email/password/Google and backend membership authorization remain unchanged.

### Homepage Reference Refinement (2026-08-26)

- Refined the buyer introduction into a shorter, landscape full-bleed editorial hero using a locally bundled family-in-kitchen image sourced from the [Pexels free-use photo license](https://www.pexels.com/license/) (Pavel Danilyuk's [Father and his Kids in the Kitchen](https://www.pexels.com/photo/father-with-his-kids-in-the-kitchen-8763154/)), with overlaid customer-intent copy and the requested `Shop Now` CTA. The asset is stored at `public/trustnest-family-kitchen-hero.jpg`, so the page does not depend on a third-party image host at runtime; the existing catalog image remains an error fallback.
- Replaced the static category grid treatment with a `Most popular categories` rail ordered from the `sort=popular` product feed, while preserving every existing category filter link and the category unit test contract.
- Replaced `View all` controls in Featured Products and New Arrivals with accessible horizontal rails and previous/next controls so shoppers can inspect more current listings in place. Added the reusable `useHorizontalRail` and `RailControls` components; no API, route, cart, authentication, payment, escrow, messaging, dispute, or role behavior changed.

### P1.3 — Frontend Notifications (2026-08-19)

- Added the shared root-level `NotificationProvider` and `NotificationBell` used by the buyer `Navbar` and seller `SellerLayout`.
- Wired initial notification retrieval, server unread counts, realtime `notification_received`, duplicate prevention, user-identity filtering, and persisted read/read-all actions through the existing notification API and authenticated Socket.IO client.
- Added the buyer-side notification path for seller messages and included `MESSAGE` in the notification type constraint; message delivery and realtime message behavior remain unchanged when notification persistence fails.
- Extended the persisted event payload with row identity/read/timestamp fields needed for safe client deduplication and read-state presentation.
- Focused notification, Socket.IO regression, and message-notification tests pass; browser/runtime verification is reported separately.

### P1.3-FIX — MESSAGE Notification Sender Identity (2026-08-19)

- Corrected the active JWT authentication context to retain the persisted `users.name` needed by the server-side messaging service.
- MESSAGE notifications now use the authenticated sender identity for both buyer-to-seller and seller-to-buyer flows; a missing identity is rejected before message persistence instead of producing malformed `undefined` content.
- Preserved conversation participant authorization, notification recipient scoping, persisted notification row identity, personal Socket.IO rooms, and client deduplication by notification ID.
- Added focused sender-identity and persistence-contract regression coverage; full P1.3-R runtime verification remains a separate follow-up.

### P1.4 — Realtime Recovery / Resilience (2026-08-20)

- The active Socket.IO implementation is classified as **reconnect plus API resynchronization**:
  the authenticated socket reconnects, the personal `user:{id}` room is assigned by the server, and
  the client restores its currently requested `conv:{id}` and `order:{id}` rooms after each new
  connection.
- Socket.IO `connectionStateRecovery` is not enabled. Notifications and messages are not treated as
  a durable Socket.IO event queue. After reconnect, `NotificationProvider` reloads the authenticated
  notification list and exact unread count, while both buyer and seller messaging portals reload
  conversation summaries and the active conversation's persisted messages.
- Realtime notifications and message updates remain deduplicated by persisted IDs. Socket server
  middleware verifies JWTs before the personal room is joined, and conversation/order join handlers
  re-check participant or order ownership on every connection.
- A message or notification emitted while a user is disconnected is therefore **not automatically
  replayed** by Socket.IO; it is recoverable only when its durable PostgreSQL-backed state is
  resynchronized through the authenticated APIs. No financial, escrow, wallet, ledger, payment,
  refund, or payout logic was changed.

### P1.1-FIX — Financial Wallet and PaymentIntent Correctness (2026-08-19)

- Corrected seller wallet and escrow balance arithmetic by using exact cent-based operations for consecutive holds, releases, refunds, freeze/unfreeze ledger entries, adjustments, and audit/ledger before/after values.
- Added regression coverage for first/second/third holds, decimal amounts, multiple sellers, release/refund after multiple holds, rollback, and concurrent holds. The PostgreSQL suite includes the required `100.00 + 100.00 = 200.00` runtime scenario and remains gated on `TEST_DATABASE_URL`.
- Corrected Stripe PaymentIntent reuse so a valid existing intent is returned for reusable non-canceled states; canceled intents receive a new retry intent. Existing ownership, amount, currency, metadata, and confirmation validation remains active.
- Added payment lifecycle regression coverage for reusable states, failed retry, canceled retry, succeeded reuse, duplicate confirmation, ownership, amount, and currency validation. Stripe TEST MODE execution is environment-dependent and is not inferred from local tests.

### P1.2 — Seller Attachment Messaging Authorization (2026-08-19)

- Added the seller attachment endpoint at `POST /api/seller/messages/conversations/:id/attachments` and changed the seller API helper to call that route.
- Reused the existing buyer/seller conversation ownership queries in `MessagingService.uploadAttachment()`, so only the buyer or seller stored on the conversation can upload; unrelated participants are rejected before storage.
- Restored the seller middleware's admin-role predicate using the existing `ACCESS_ADMIN` permission model, keeping seller text and attachment routes operational without broadening seller access.
- Restored the seller middleware's parameterized live-user lookup used to validate business seller access and qualification data.
- Restored the upload response contract consumed by both portals (`url`, `fileName`, `mimeType`, `size`, `kind`) and preserved the existing 20 MB, single-file, MIME allowlist controls.
- Added focused authorization, route, seller-text regression, buyer-attachment regression, and upload-validation tests. Runtime/browser verification remains environment-dependent and is reported separately from source/unit evidence.

### Update 86 — Buyer Checkout and Payment Boundary (2026-08-18)

- Changed checkout order creation to produce `PENDING` orders and reserve product stock before payment confirmation; escrow wallet/ledger entries are created only after a matching successful payment is confirmed.
- Added buyer-scoped `checkout_key` idempotency with a partial unique index, duplicate/invalid-cart validation, UUID-suffixed order IDs, and row locks on the buyer order and active products during transactional checkout work.
- Added Stripe Payment Element mounting, publishable-key configuration, payment-intent ownership/amount/currency/metadata validation, idempotent confirmation, repeated webhook protection, and a buyer payment-cancellation flow that restores reserved stock.
- Added `POST /api/payments/cancel`, `paymentsAPI.cancel()`, and focused regression coverage in `src/test/integration/buyerPaymentFlow.test.js` plus the checkout integration test. This records coverage added by the commit; hosted CI execution is not inferred here.
- Added `VITE_STRIPE_PUBLISHABLE_KEY` to `.env.example` and the Render blueprint, and added the Stripe.js browser script to `index.html`.
- Remote record basis: commit `941e71e4d15544de2d8486f9118d1ed21ac40023` (`Update 86`). The commit also adds a `trust-nest` gitlink entry pointing at an older repository commit; this is retained as a repository-integrity follow-up rather than treated as application functionality.

### P1 — Seller Analytics Live Data (2026-08-15)

- Wired `SellerDashboardPage.jsx` and `SellerAnalyticsPage.jsx` to `GET /api/seller/dashboard` via `sellerAPI.dashboard()` instead of `sellerMockData.js`.
- Added `src/utils/sellerDashboard.js` for chart normalization, currency formatting, and dashboard summary helpers.
- Dashboard shows live KPIs, revenue chart, and recent orders; analytics supports `7D` / `30D` / `1Y` ranges with order completion and inventory panels from real API data.
- Removed mock conversion-rate and best-seller tables; best-seller reporting remains a deferred alpha follow-up.
- Added `src/test/unit/sellerDashboard.test.js` for dashboard helper coverage; `npm run build` and `npm run test:unit` pass locally.

### Phase 0D - Production CI/CD & Deployment Readiness (2026-08-09)

- Added `.github/workflows/ci.yml` with push, pull-request, manual, and main/production deployment-gate behavior. CI never deploys Render automatically.
- Added `docker-compose.test.yml` for disposable PostgreSQL 16 and Redis 7 services with health checks, test-only credentials, and deterministic `schema.sql` initialization.
- Added PostgreSQL financial integration coverage for holds, partial/multiple/full refunds, manual/QR/admin/automatic release, idempotency, row-lock concurrency, dispute freeze/unfreeze/refund, ledger/audit/wallet integrity, and rollback.
- Added HTTP financial and RBAC smoke coverage, production configuration validation with `MISSING`/`INVALID`/`CONFIGURED` output, production artifact/syntax verification, safe read-only smoke tests, npm audit gating, and CI artifact publication.
- Added `TEST_DATABASE_URL` guards that reject development/production database reuse and never print secret values.
- Phase 0D is not declared production-ready until CI has passed with configured repository secrets, Docker, isolated PostgreSQL, and dependency-audit results.

### Phase 0D-V - Production Readiness Verification & Release Audit (2026-08-10)

- Local production-source lint, unit/property/OAuth tests (145/145), security tests (37/37), financial service regression tests (24/24), frontend build, backend syntax verification (97 files), and tracked-file secret scanning passed.
- Full Vitest remains non-hermetic: 15 legacy live-integration tests fail without an API/database environment, and the PostgreSQL integration file skips when `TEST_DATABASE_URL` is absent.
- Docker Compose configuration parses, but the local Docker engine is unavailable; PostgreSQL/Redis integration, Docker build/runtime/health, HTTP/RBAC, and production smoke execution remain unverified locally.
- `npm audit --audit-level=high` reports 21 vulnerabilities (11 high, 2 critical) and remains a release blocker. GitHub Actions has not been executed from this environment.
- The Docker final stage now includes the active `backend/` runtime tree, uses `npm ci`, and CI now exercises the actual production container, health endpoint, smoke suite, and graceful shutdown. These changes require live CI re-verification.
- Current verdict: **NOT PRODUCTION READY** pending dependency remediation and execution evidence for the isolated service, Docker, smoke, CI, and real production configuration gates. See [`docs/phase0d-v-production-readiness-verification-report.md`](docs/phase0d-v-production-readiness-verification-report.md).

### Priority 1 - Financial Correctness Bug Fixes (2026-08-04)

- Fixed partial-refund release math so `releaseEscrowPayment()` releases only `escrow_payments.amount - escrow_payments.refunded_amount`, preserving held, released, refunded, settlement, ledger, and audit balances after one or more partial refunds.
- Fixed targeted admin force-release so single-seller overrides reuse shared release logic without passing `amount = 0`; the service derives the releasable escrow balance from the locked payment row.
- Fixed dispute-open freezes so `DisputeService.createDispute()` calls `EscrowService.freezeEscrowPayment()` inside the dispute transaction, creating the freeze row plus ledger and audit markers atomically.
- Fixed seller-wins dispute resolution so frozen escrow is restored to `HELD`, the active freeze row is resolved, an unfreeze ledger/audit marker is recorded, and normal/manual/auto release can continue.
- Financial regression suite now covers 24 passing checks across full refund, partial refund, multiple partial refunds, seller win, buyer win, admin release, automatic release, manual release, concurrent release, and duplicate refund retry paths.

### Phase 0C Milestone 1-7 - Security Hardening & Information Security Assurance (2026-07-28)

- Installed `helmet` and configured Helmet at the Express edge with CSP, HSTS in production, X-Frame-Options DENY, X-Content-Type-Options, and Referrer-Policy.
- Added per-endpoint brute-force throttles for login, registration, password reset, OAuth, admin bootstrap, and IT access-code generation.
- Added a global `/api/*` rate limiter, configurable via `API_RATE_LIMIT_PER_MINUTE`.
- Migrated browser token storage from persistent `localStorage` to session-scoped `sessionStorage`; one-time migration removes legacy tokens on load.
- Removed the hardcoded IT_MASTER_PASSWORD fallback from the backend and Python admin desktop app.
- Production startup now rejects the development JWT secret fallback (`dev-secret-change-in-prod`) and halts with a clear error.
- Added optional `JWT_ISSUER` and `JWT_AUDIENCE` claim binding enforced by both HTTP auth middleware and Socket.IO.
- Added structured `[SecurityAudit]` logging with sensitive field redaction for auth failures, permission denials, admin actions, IT code generation, rate-limit events, and malformed payloads.
- Added JSON and URL-encoded body limits with safe 400/413 responses while preserving Stripe webhook raw-body handling.
- See `docs/phase0c-security-hardening-report.md` for full findings, changes, and validation evidence.

### Phase 0B Milestone 1 - Financial Test & Verification Hardening (2026-07-24)

- Added a dedicated financial verification suite under `src/test/financial/` using the real `EscrowService`, `BuyerService`, `DisputeService`, and `releaseEscrowFundsJob` with isolated in-memory financial repositories.
- Added transaction rollback, deterministic financial fixtures, duplicate release/refund retry checks, auto-release job checks, ledger/audit traceability assertions, and Vitest V8 coverage support without touching production or shared database data.
- Captured four then-current financial risks as expected-failing tests: partial-refund remainder release, targeted admin force-release amount handling, dispute-open audit/ledger bypass, and seller-wins unfreeze behavior. These were resolved in the 2026-08-04 Priority 1 financial correctness phase.
- See `docs/phase0b-financial-verification-report.md` for the coverage report, verification evidence, risk findings, and final assessment.

### v1.3.0 — Architecture Source-of-Truth Documentation

> Recorded on: 2026-07-21

**Added:**
- Five canonical architecture documents under `docs/` covering the admin system, department structure, production workflow, department responsibilities, and business/operational flow
- §14 Architecture Documentation index in this document

---

### v1.1.0 — Phase 3: Escrow Settlement & Financial Management System

> Recorded on: 2026-06-14

**Established:**
- **Seller Wallets** (`seller_wallets`) — per-seller `available_balance`, `held_balance`, `released_balance`, `refunded_balance`, all DB-constrained to `>= 0`
- **Escrow Ledger** (`escrow_ledger`) — immutable, append-only record of every fund movement (`PAYMENT_HELD`, `RELEASE`, `REFUND`, `PARTIAL_REFUND`, `ADJUSTMENT`, `REVERSAL`) with before/after balances, performer, IP, and user agent
- **Escrow Payments** (`escrow_payments`) — per `(order, seller)` financial state tracking (`HELD`, `PENDING_RELEASE`, `RELEASED`, `REFUNDED`, `PARTIALLY_REFUNDED`, `FROZEN`), independent of `orders.status`
- **Settlement Releases** (`settlement_releases`) — `AUTO`/`MANUAL`/`ADMIN_OVERRIDE` release records with a unique-completed constraint preventing double release
- **Escrow Refunds, Freezes, and Adjustments** (`escrow_refunds`, `escrow_freezes`, `escrow_adjustments`) — full/partial refund accounting, admin freeze/unfreeze, and CREDIT/DEBIT corrections, each with full ledger + audit trail entries
- **Audit Trail** (`audit_trail`) — platform-wide action log (`PAYMENT_HELD`, `FUND_RELEASED`, `REFUND_ISSUED`, `ESCROW_FROZEN`, `ESCROW_ADJUSTED`) with user, action, order, amount, timestamp, IP, and metadata
- **Historical Automatic Fund Release Job** (`releaseEscrowFundsJob`, pre-2026-10-17 behavior) — the then-current job auto-released `HELD`, `PENDING_RELEASE`, and `PARTIALLY_REFUNDED` escrow for orders past `ESCROW_AUTO_RELEASE_HOURS` (default 72h) in `DELIVERED`/`HANDOVER_VERIFIED` status; the current policy is the Finance-controlled review flow recorded above.
- **Seller Escrow Dashboard** (`/seller/escrow`, `SellerEscrowPage.jsx`) — wallet summary cards, filterable escrow activity ledger, pending settlements list
- **Admin Escrow Center** (`/admin/escrow`, `AdminEscrowCenterPage.jsx`) — Overview / Ledger / Settlements / Monitoring / Audit tabs with Force Release, Freeze, Issue Refund, and Create Adjustment actions, RBAC-gated per `admin_role`
- **Buyer Escrow Transparency** — `GET /api/orders/:id/escrow` + "Protected by TrustNest Escrow" panel on the Order Detail page
- **Financial Reporting** — `GET /api/seller/reports/escrow` and `GET /api/admin/reports/escrow`, both supporting an optional `?month=YYYY-MM` filter
- 12 new/extended API endpoints across seller, buyer, and admin routes (see `TECHNICAL_ARCHITECTURE.md` §17.6, §17.8, and buyer escrow row in §17.5)
- New environment variables: `ESCROW_AUTO_RELEASE_HOURS`, `ESCROW_RELEASE_JOB_INTERVAL_MS`, `ESCROW_LARGE_TRANSACTION_THRESHOLD`

**Fixed:**
- `POST /api/orders/verify-qr` (QR delivery handover verification) previously called the escrow release logic outside of a database transaction, using the connection pool directly. This bypassed the `SELECT ... FOR UPDATE` row locks the rest of the financial system relies on, creating a risk of double-release or partial-failure inconsistency under concurrent QR scans. The endpoint now wraps the order lookup, status transition, escrow release, and tracking event in a single `BEGIN`/`COMMIT` transaction with `FOR UPDATE` locking on the order row, matching the pattern used by every other escrow mutation.

**Notes:**
- `server.cjs` grew from 10,771 → 13,269 lines; `schema.sql` grew to 889 lines
- All financial mutations (`recordPaymentHeld`, `releaseEscrowPayment`, `refundEscrowPayment`, `freezeEscrowPayment`, `adjustEscrowPayment`) run inside `BEGIN`/`COMMIT` transactions with `FOR UPDATE` row locking on both `escrow_payments` and `seller_wallets`
- See `TECHNICAL_ARCHITECTURE.md` §10.3–10.9 for the full financial architecture (state machine, ledger semantics, release flows, refund accounting, concurrency guarantees, and reporting queries) and §22 for newly identified technical debt (untested escrow code paths, outstanding escrow test coverage, `EscrowBardge.jsx` filename typo)

---

### v1.0.0 — Initial Production Build (Baseline)

> Recorded on: 2025-06-12

**Established:**
- Full monolithic backend (`server.cjs`, 10,771 lines) covering auth, products, orders, disputes, messages, payments, administration, and feedback APIs (since decomposed in Phase 0A)
- React 19 frontend with buyer and seller portals
- PostgreSQL schema with 16 tables, UUID primary keys, auto-updated timestamps
- Google OAuth 2.0 integration (buyer/seller portal-scoped)
- Stripe escrow payment integration with webhook support
- Socket.IO real-time messaging and order updates
- Admin desktop application (Python + Tkinter, 5,437 lines)
- Chatbot microservice (Flask + Gemini 2.0 Flash with auto-reply fallback)
- AWS S3 integration for media uploads (with local fallback)
- Redis integration with in-memory fallback
- Docker + Render deployment configuration
- Vitest test suite (unit, integration, property-based)
- Five-step seller registration and evidence-backed onboarding flow
- Admin invite-based registration system with department/role enforcement

**Documentation added:**
- `ADMIN_REGISTRATION_FIX.md` — admin registration troubleshooting
- `GOOGLE_OAUTH_SETUP.md` — Google OAuth setup guide
- `README.md` — developer setup and full API reference
- `TODO.md` — task tracking file
- `PROJECT_OVERVIEW.md` — this document *(new)*
- `TECHNICAL_ARCHITECTURE.md` — technical deep-dive *(new)* — contains 22 sections including:
  - **§2 Data Flow & Architecture Diagram** — Mermaid graph + ASCII fallback covering all system tiers
  - **§3 Database ER Diagram** — Mermaid `erDiagram` + ASCII fallback covering all 16+ tables
  - **§4 Key Components** — Frontend pages, React contexts, backend route groups, utility helpers, admin desktop modules, chatbot modules

---

### v1.1.1 — Phase 2: Deployment & DB fixes

> Recorded on: 2026-06-15

**Summary:**
- Fixed PostgreSQL connection handling for production (Neon) by honoring `sslmode` in `DATABASE_URL` and using appropriate `ssl` config in `backend/db.cjs`.
- Added query diagnostics and an initial `SELECT 1` check to log failing SQL statements during startup.
- Replaced inline partial unique constraints in `CREATE TABLE` statements with separate `CREATE UNIQUE INDEX IF NOT EXISTS ... WHERE ...` statements to avoid SQL syntax errors on startup.
- Swapped long-running index creation to use `CREATE INDEX CONCURRENTLY` with a fallback to non-concurrent creation and protected these operations with try/catch to avoid startup termination.
- Converted a long-running CommonJS job to `.cjs` and required it explicitly from `server.cjs` to avoid ES module parsing errors when `package.json` sets `type: "module"`.

**Files changed (high level):**
- `backend/db.cjs` — SSL handling, query wrapper, initial health check
- `server.cjs` — partial-unique index fixes, concurrent index creation fallback, improved DB error logging, `.cjs` require updates
- `backend/jobs/escrowRelease.cjs` — added CommonJS job file and switched require

**Notes:**
- These changes address Render deployment startup failures (syntax errors from partial indexes, ES module errors for CommonJS files, and connection diagnostics). They are non-destructive and do not change runtime feature behavior.

### Phase 0 Addendum — Modularization & Reseller Removal (2026-06-15)

- Performed Phase 0 refactor to improve maintainability and remove residual `reseller` references.
- Key backend modularization:
  - `backend/db.js` — centralized DB `Pool` for Postgres connections.
  - `backend/utils.js` — shared utility helpers (date parsing, account deletion flow, role helpers, error formatting).
  - `backend/middleware/auth.js` — JWT auth middleware and centralized RBAC helpers (exposes `auth`, `requireRoles`, etc.).
  - `backend/sockets/index.js` — Socket.IO initialization and event handlers (moved out of `server.cjs`).
  - `backend/jobs/escrowRelease.js` — injectable escrow release job factory wired into startup via `setInterval`.
- `server.cjs` was rewired to use these modules; API endpoints and database behavior were preserved to maintain backward compatibility.
- Generated `Phase0_Completion_Report.md` describing completed items, remaining debt, and recommended next steps (route extraction, services extraction, and tests).

Notes: The heavy lifting to extract route handlers (`backend/routes/`) and business services (`backend/services/`) remains as follow-up work to fully complete Phase 0.

### Phase 0 Milestone 1 Addendum - Backend Decomposition Scaffold (2026-06-22)

- Added `docs/phase0-milestone1-backend-decomposition.md` with the required dependency analysis, extraction order, risk assessment, regression checklist, and suggested commit sequence.
- Added the tracked `backend/src/` target structure for future route/controller/service/repository/middleware/socket/job/config/database/validation/util/constant/error extraction.
- Extracted Express app construction, CORS configuration, HTTP server creation, Socket.IO construction, and base JSON/urlencoded middleware into `backend/src/app.cjs`.
- Extracted optional Stripe/AWS/Redis initialization into `backend/src/config/integrations.cjs`.
- Extracted Multer upload middleware and upload constants into `backend/src/middleware/uploads.cjs`.
- Extracted system route registration for `/api/chatbot`, `/chatbot`, `/api/health`, and `/api/currency/rates` into `backend/src/routes/system.routes.cjs`.
- Preserved all existing routes, route order, handlers, SQL, middleware behavior, Socket.IO event names, scheduled jobs, and API response shapes for this checkpoint.

### Phase 0A Batch 1 - Product and Notification Decomposition (2026-06-22)

- Added `docs/phase0a-backend-decomposition-audit.md` with the remaining `server.cjs` inventory, extraction order, dependency map, route/controller/service/repository migration plan, and final target backend folder structure.
- Extracted public product catalog routes into `backend/src/routes/product.routes.cjs`, with `ProductController`, `ProductService`, and `ProductRepository` layers.
- Extracted notification routes into `backend/src/routes/notification.routes.cjs`, with `NotificationController`, `NotificationService`, and `NotificationRepository` layers.
- Removed product and notification SQL from `server.cjs`; those queries now live in repository modules while preserving existing paths, response shapes, and middleware behavior.

### Phase 0A Batch 2 - Buyer Domain Decomposition (2026-06-22)

- Extracted buyer-facing marketplace routes into `backend/src/routes/buyer.routes.cjs`, with `BuyerController`, `BuyerService`, and `BuyerRepository` layers.
- Moved cart, buyer orders, order escrow detail, tracking map, checkout/payment, Stripe webhook, address management, feedback, evidence, QR handover verification, and order review submission out of inline `server.cjs` handlers.
- Preserved route paths, HTTP verbs, middleware order, response shapes, Socket.IO order update events, escrow helper integration, and existing SQL semantics while keeping buyer SQL in `BuyerRepository`; QR handover now uses the P1.5 signed one-time token boundary described below.

### Phase 0A Batch 3 - Order Domain Decomposition (2026-06-22)

- Extracted shared admin/seller marketplace order routes into `backend/src/routes/order.routes.cjs`, with `OrderController`, `OrderService`, and `OrderRepository` layers.
- Moved admin order list/status updates, admin logistics summary/actions, seller order list, and seller order confirmation out of inline `server.cjs` handlers.
- Extracted reusable order tracking helpers into `backend/src/utils/orderTracking.cjs`, preserving tracking timeline/location inserts and `order:updated` Socket.IO broadcasts.
- Preserved route order, authentication/RBAC middleware order, response shapes, escrow helper side effects, seller ownership rules, logistics status transitions, and existing SQL semantics while keeping extracted Order SQL in `OrderRepository`.

### Phase 0A Batch 4 - Seller Domain Decomposition (2026-06-23)

- Extracted 17 seller-facing marketplace routes into `backend/src/routes/seller.routes.cjs`, with `SellerController`, `SellerService`, and `SellerRepository` layers.
- Moved seller activation, dashboard, product CRUD (create/update/active/archive/restore), product photo upload, customer list, review list, seller messaging (conversations list/detail/reply with Socket.IO `message:received` event), five-step seller onboarding (`/api/seller/onboarding`), and public seller profile (`GET /api/sellers/:id/profile`) out of inline `server.cjs` handlers.
- Extracted shared seller product helpers into `backend/src/utils/sellerHelpers.cjs` (`calculateDiscountedSellerPrice`, `getProductArchiveExpiryDate`, `normalizeSellerProduct`).
- Seller onboarding uses transactional, server-persisted application state, existing `seller_verifications`/`verification_logs`, private evidence storage, ownership/membership checks, payout review, and seller activation synchronization; the retired legacy onboarding endpoints return HTTP 410 and cannot bypass the five-step contract.
- Preserved route paths, HTTP verbs, middleware order (auth, `requireSellerType`, `requireQualifiedSeller`), response shapes, and existing SQL semantics while keeping seller SQL in `SellerRepository`.

### Phase 0A Batch 5 - Escrow Domain Decomposition (2026-06-23)

- Extracted all escrow-related route handlers, business logic, SQL, and financial utilities from `server.cjs` into dedicated modules:
  - `backend/src/routes/escrow.routes.cjs` — `registerAdminEscrowRoutes()` and `registerSellerEscrowRoutes()` wiring
  - `backend/src/controllers/EscrowController.cjs` — 13 request handler methods (6 admin GET, 5 admin POST, 4 seller GET)
  - `backend/src/services/EscrowService.cjs` — all escrow orchestration (record/release/refund/freeze/adjust, ledger reads, reports, admin mutations with `withTransaction`)
  - `backend/src/repositories/EscrowRepository.cjs` — all escrow SQL (wallets, payments, ledger, settlements, refunds, freezes, adjustments, audit trail)
  - `backend/src/utils/escrowHelpers.cjs` — `normalizeMoney`, `normalizeEscrowLedgerRow`, `normalizeEscrowPaymentRow`
- Removed ~280 lines of inline admin and seller escrow route handlers from `server.cjs`; replaced with `registerAdminEscrowRoutes(app, escrowDeps)` and `registerSellerEscrowRoutes(app, escrowDeps)`.
- `server.cjs` retains bound escrow service methods (`recordPaymentHeld`, `releaseOrderEscrow`, `freezeOrderEscrow`, `refundOrderPayments`, `refundEscrowPayment`) as bridge references for non-escrow consumers (order flows, dispute service, background jobs).
- Preserved exact route paths, HTTP verbs, middleware order, RBAC checks, response shapes, status codes, logging prefixes, and audit/ledger side effects.

### Phase 0A Batch 6 - Wallet Domain Decomposition (2026-06-23)

- Extracted the seller wallet route into `backend/src/routes/wallet.routes.cjs`, with `WalletController`, `WalletService`, and `WalletRepository` layers.
- Moved `GET /api/seller/wallet` out of inline `server.cjs` handler; replaced with `registerWalletRoutes(app, walletDeps)`.
- Extracted reusable wallet utility helpers into `backend/src/utils/walletHelpers.cjs` (`normalizeWalletBalance`, `buildDefaultWallet`, `calculateWithdrawableBalance`, `buildWalletSummary`).
- Removed the `loadSellerWallet` bridge binding from `server.cjs` (was only used by the inline wallet route).
- `EscrowRepository.loadSellerWallet` and `EscrowService.loadSellerWallet` remain intact for escrow domain internal use.
- Preserved route path, HTTP verb, middleware order (`auth`, `requireSellerType('business')`), response shape (`{ wallet }`), and existing fallback behavior.

### Phase 0A Batch 7 - Dispute Domain Decomposition (2026-06-23)

- Extracted 13 dispute-related routes (8 user-facing, 5 admin) from inline `server.cjs` handlers into `backend/src/routes/dispute.routes.cjs`.
- Implemented a clean Controller-Service-Repository architecture with dependency injection:
  - `backend/src/controllers/DisputeController.cjs` — handles transportation, parameter parsing, and serialization.
  - `backend/src/services/DisputeService.cjs` — handles dispute lifecycle state transitions, appeals, resolutions, evidence, and coordinates with `EscrowService` and `appendOrderTrackingEvent`.
  - `backend/src/repositories/DisputeRepository.cjs` — owns database persistence and SQL query execution.
  - `backend/src/utils/disputeHelpers.cjs` — contains domain mapping helpers (`normalizeDispute`, `normalizeEvidence`, etc.).
- Fixed a bug in S3 evidence uploading by changing the undefined `uploadToS3` method to `uploadFile` inside `DisputeService`.
- Preserved route order, authentication/RBAC middleware checks, and socket events (`order:updated`).

### Phase 0A Batch 8 - Analytics & Admin Domain Extraction (2026-06-23)

- Extracted 20 admin analytics, reporting, user administration, team management, and risk monitoring routes from inline `server.cjs` handlers into `backend/src/routes/analytics.routes.cjs`.
- Implemented a clean Controller-Service-Repository architecture with dependency injection:
  - `backend/src/controllers/AnalyticsController.cjs` — handles HTTP transportation, parameter parsing, and serialization.
  - `backend/src/services/AnalyticsService.cjs` — handles business logic mapping, department authorization checks, role generation rules, and invite creation.
  - `backend/src/repositories/AnalyticsRepository.cjs` — owns database persistence and SQL query execution.
  - `backend/src/utils/analyticsHelpers.cjs` — contains data normalization helpers (`normalizeAdminOverview`, `normalizeSupportTicket`, etc.).
- Registered routes via two clean entrypoints: `registerAnalyticsAdminRoutes` (16 routes) and `registerAnalyticsRiskRoutes` (4 routes) at their original locations inside `server.cjs`.
- Cleaned up the monolithic `server.cjs` file, removing over 1,500 lines of legacy inline analytics and admin reporting logic.
- Preserved route order, authentication/RBAC checks, and database transaction structures.

### Phase 0A Batch 9 - Verification & Trust Domain Extraction (2026-06-24)

- Extracted all verification and trust-related route handlers, business logic, SQL, and utilities from `server.cjs` into dedicated modules:
  - `backend/src/routes/verification.routes.cjs` — `registerVerificationRoutes()` wiring (12 routes total)
  - `backend/src/controllers/VerificationController.cjs` — request handlers for verification, trust score, and admin trust score endpoints
  - `backend/src/services/VerificationService.cjs` — verification lifecycle (submit/resubmit/review/suspend/reinstate), trust score calculation, badge evaluation, risk flag checks
  - `backend/src/repositories/VerificationRepository.cjs` — SQL for verifications, trust scores, badges, risk flags, and related tables
  - `backend/src/utils/verificationHelpers.cjs` — normalization functions for verification, trust score, trust badge, and verification timeline
- All 12 routes are registered at their original positions in `server.cjs` via `registerVerificationRoutes(app, deps)`, preserving route precedence.
- `updateTrustScoreOnEvent` is exposed on `deps` for other domains to trigger trust score recalculation.
- Preserved all existing API behavior, error handling, notifications, and database semantics.
- `server.cjs` now delegates all verification/trust logic to the modularized layers, removing the last major inline domain logic block.

### Phase 0A Batch 10 - Messaging & Communication Domain Extraction (2026-06-25)

- Extracted all messaging and communication-related route handlers, business logic, SQL, and utilities from `server.cjs` into dedicated modules:
  - `backend/src/utils/chatHelpers.cjs` — normalization functions (`normalizeConversation`, `normalizeMessage`, `normalizeAttachment`, `normalizeParticipant`, `buildConversationSummary`, `mapUnreadCounts`)
  - `backend/src/repositories/ChatRepository.cjs` — all SQL for conversations, messages, participants, and unread counts
  - `backend/src/services/MessagingService.cjs` — business logic, Socket.IO event broadcasting, and message lifecycle (create, edit, delete)
  - `backend/src/controllers/ChatController.cjs` — HTTP request handlers for both buyer and seller messaging endpoints
  - `backend/src/routes/chat.routes.cjs` — `registerChatRoutes()` wiring (all messaging endpoints in one place)
- Updated `SellerService.cjs`, `SellerRepository.cjs`, `SellerController.cjs`, and `seller.routes.cjs` to remove all messaging-related code
- Registered routes in `server.cjs` via `registerChatRoutes(app, chatDeps)` at the original positions of buyer and seller messaging routes
- Cleaned up `server.cjs` by removing ~1,000 lines of inline messaging code
- Removed duplicate functions `formatError` and `resolveSenderRole` from `server.cjs` (now using the centralized versions from `backend/utils.cjs`)
- Removed duplicate `normalizeAdminRole` and `ensureAdminRole` from `server.cjs`
- Preserved all existing API behavior, Socket.IO events (`message:received`, `message:updated`), attachment upload flow, and database semantics

### Phase 0A Batch 11 - Authentication & Account Management Extraction (2026-07-02)

- Extracted all authentication, identity, profile, and account lifecycle route handlers, business logic, SQL, and utilities from `server.cjs` into dedicated modules:
  - `backend/src/utils/authHelpers.cjs` — shared auth utilities (`categorizeGoogleOAuthError`, `logGoogleOAuthError`, `createGoogleOAuthErrorResponse`, `extractPortalSuggestion`, `mapAvatarUploadError`, `sanitizeAvatarUrl`, `normalizeAccountType`, `normalizeAdminDepartment`, `isAllowedAdminCompanyEmail`, `hashInviteCode`, `evaluateSellerQualification`, `buildPasswordResetEmail`, `buildGoogleAuthUrl`, `verifyDataMinimizationCompliance`, `validateOAuthCorsConfiguration`, portal/role helpers, profile picture helpers)
  - `backend/src/repositories/UserRepository.cjs` — all SQL for user CRUD, Google OAuth linking, profile updates, password reset, account deletion, seller onboarding, and admin registration
  - `backend/src/services/AuthService.cjs` — business logic for registration, login, Google OAuth flow (initiation, callback, token exchange, profile fetch, state validation), password reset (forgot/reset), profile management, avatar upload/delete, account deletion lifecycle, seller onboarding, admin bootstrap/invite registration, and password change
  - `backend/src/controllers/AuthController.cjs` — HTTP request handlers mapping `AuthServiceError` to appropriate HTTP status codes via `mapDbError`
  - `backend/src/routes/auth.routes.cjs` — `registerAuthRoutes()` wiring (19 auth endpoints)
- Registered routes in `server.cjs` via `registerAuthRoutes(app, authDeps)` before `registerChatRoutes`
- Removed ~2,300 lines of inline authentication code from `server.cjs` (12,925 → 10,600 lines)
- Preserved thin wrapper functions in `server.cjs` for `evaluateSellerQualification`, `normalizeAdminDepartment`, and other helpers still referenced by non-auth domains
- Preserved all existing API behavior, Google OAuth flow, password reset email delivery, profile photo upload, and account deletion semantics

--- 

### Phase 8 - Mobile First Upgrade

> Recorded on: 2026-06-15

**Summary:**
- Audited all pages for mobile responsiveness
- Found most pages already had mobile support via Tailwind responsive classes
- Made targeted improvements for mobile usability:
  - Increased Button touch targets from `py-1.5` to `py-2.5` for 44px minimum
  - Increased Input padding from `0.75rem` to `0.875rem` for better touch targets
  - Added `overflow-x: hidden` to html to prevent horizontal scroll

**Already responsive:**
- Navbar with mobile hamburger menu
- HomePage: `grid-cols-2` on mobile, `lg:grid-cols-4` on desktop
- ProductListPage: Mobile filters toggle, responsive product grid
- CartPage: Single-column on mobile, two-column on desktop
- CheckoutPage: Responsive grid layout
- MessagesPage: PortalMessagesPage has isMobile state (1024px breakpoint)
- SellerLayout: Mobile drawer navigation with hamburger menu
- SellerOrdersPage: Card-based layout (not tables)
- DisputesPage: Responsive form layout
- material-dark.css: Media queries at 768px and 1024px

**Files changed:**
- `src/components/ui/Button.jsx` - increased touch target padding
- `src/index.css` - increased form-input padding, added overflow-x: hidden

**Success Criteria Met:**
- All major TrustNest pages are usable on mobile devices
- No critical horizontal scrolling exists (overflow-x: hidden)
- Navigation works on mobile (SellerLayout has mobile drawer)
- Touch targets meet 44px minimum
- Desktop functionality unchanged

### Integration Test Optimizations & Execution Speedups (2026-07-02)

- **Optimized Hashing in Tests:** Optimized user creation helpers in integration test suites ([sellerBusinessDisplayName.test.js](file:///c:/Users/Jeffrey%20Autentico/trust-nest/src/test/integration/sellerBusinessDisplayName.test.js), [avatarUrls.test.js](file:///c:/Users/Jeffrey%20Autentico/trust-nest/src/test/integration/avatarUrls.test.js)) to use a static `PRECOMPUTED_HASH` instead of doing runtime bcrypt hashing (12 rounds) for every mock user. This prevents 10-second `beforeAll` hook timeouts on parallel test workers.
- **Connection Limits Tuning:** Configured PostgreSQL connection pools in integration tests with `max: 1` concurrency limits. Since test cases run sequentially per file, this ensures parallel Vitest workers do not deplete serverless PostgreSQL connection slots and cause Express API server connection deadlock timeouts.
- **Robust Database Cleanup:** Hardened database cleanup teardown logic (`afterAll`) in [sellerBusinessDisplayName.test.js](file:///c:/Users/Jeffrey%20Autentico/trust-nest/src/test/integration/sellerBusinessDisplayName.test.js) to delete order items referencing sellers' products first, preventing foreign key constraint violations if the test suite is aborted or fails partway.
- **Verification:** Verified test suite executes successfully with 156/156 passing tests in under 26 seconds.

### Phase 0A Runtime Integration (2026-07-21)

- Added backend/src/bootstrap/registerRoutes.cjs as the active composition root for the extracted system, auth, product, buyer, order, seller, wallet, escrow, dispute, verification, analytics, notification, and messaging HTTP domains.
- The composition root creates one EscrowService instance and injects its transactional methods into buyer, order, dispute, admin, and escrow routes; payment holds, releases, refunds, and freezes no longer use route-local financial implementations.
- Restored the established verification HTTP contracts before activation: seller resubmission remains POST, review/suspend remain PATCH, and the original role boundaries remain enforced.
- Moved account-deletion/archive maintenance work and interval lifecycle management into backend/jobs/maintenance.cjs and backend/jobs/index.cjs; server shutdown now stops jobs and closes Socket.IO, Redis, and PostgreSQL connections.
- Socket.IO now verifies conversation and order ownership before joining rooms, sending messages, or broadcasting typing events.
- Verified with CommonJS syntax checks, startup plus GET /api/health (200) against an isolated unavailable database, and focused checkout/review tests (4 passing).

### Phase 0A Milestone 3 - Legacy Cleanup & Final Validation (2026-07-23)

- Removed the remaining unreachable inline HTTP handlers from `server.cjs`. All API endpoints are now declared once by the extracted route modules registered through `backend/src/bootstrap/registerRoutes.cjs`.
- Removed the unreferenced legacy messaging, escrow/wallet/settlement, reporting, and admin-route helper implementations that remained after route extraction; the shared `EscrowService` is the sole active financial orchestration path.
- Preserved the storage adapter required by modular services and retained static SPA/public-upload serving after API registration.
- Validation confirmed 139 unique endpoint declarations with no duplicate route declarations, backend syntax and lint success, a live `/api/health` and chatbot smoke test (both HTTP 200), a Vite production build, and Python Admin System compilation.
- See `docs/phase0a-milestone3-legacy-cleanup-validation.md` for the audit evidence, residual non-blocking risks, and completion assessment.

---

## 14. Architecture Documentation (Source of Truth)

Canonical organizational, operational, and business architecture lives in `docs/`. These documents supplement this overview and `TECHNICAL_ARCHITECTURE.md` with department structure, admin workflows, and marketplace operations — they should be updated whenever admin RBAC, order/escrow lifecycle, or deployment topology changes.

| Document | Scope |
|---|---|
| [`docs/Job_2.6.1_Admin_Authorization_Model.md`](docs/Job_2.6.1_Admin_Authorization_Model.md) | **Source of Truth:** Governed Model A authorization specification, canonical policies, 5-layer pipeline, invariants, threat model |
| [`docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md`](docs/Job_2.6_Admin_Assignment_and_Module_Access_Enforcement_Implementation_Plan.md) | Implementation blueprint for `admin_assignments`, backend middleware, and Electron module access enforcement |
| [`docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md`](docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md) | Job 2.5.1 architecture review: identification of vulnerabilities C-01/C-02 and assignment layer necessity |
| [`docs/TrustNest_Admin_Module_Role_Architecture.md`](docs/TrustNest_Admin_Module_Role_Architecture.md) | Job 2.5 core module architecture, functional team model, and Order-Team Safety Rule |
| [`docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md`](docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md) | Admin Team directory, invitation, assignment lifecycle, Electron IPC/UI, and local verification boundaries |
| [`Delivery/Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md`](Delivery/Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md) | Closed Delivery Actor architecture baseline; historical architecture verification, not implementation evidence |
| [`Delivery/Job_2.16_Delivery_Completion_Governed_Management_Report.md`](Delivery/Job_2.16_Delivery_Completion_Governed_Management_Report.md) | Assigned-actor completion, evidence, idempotency, Order State boundary, and governed disposition implementation evidence |
| [`Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`](Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md) | Store Hub workforce/catalog/delivery implementation stages and local-versus-hosted rollout boundaries |
| [`Delivery/Store_Hub_Account_Migration_and_Release_Plan.md`](Delivery/Store_Hub_Account_Migration_and_Release_Plan.md) | Review-only legacy account transition and controlled release sequence; not a migration authorization |
| [`docs/admin-system.md`](docs/admin-system.md) | Historical Python desktop admin app — preserved for reference |
| [`docs/department-structure.md`](docs/department-structure.md) | Historical Phase 1 department structure (consolidated into Model A and Governed Model A) |
| [`docs/department-roles-and-responsibilities.md`](docs/department-roles-and-responsibilities.md) | Historical Phase 1 roles and responsibilities (superseded by Governed Model A functional teams) |
| [`docs/production-workflow.md`](docs/production-workflow.md) | Marketplace order/escrow lifecycle and Render/Neon platform deployment workflow |
| [`docs/business-model-and-operational-flow.md`](docs/business-model-and-operational-flow.md) | B2C marketplace model, revenue flow, buyer/seller/admin operational journeys |

**How the documents relate:**

```mermaid
graph LR
    BM["business-model-and-operational-flow.md\nWhy & who"]
    PW["production-workflow.md\nWhat happens end-to-end"]
    DS["department-structure.md\nOrg chart & roles"]
    DR["department-roles-and-responsibilities.md\nWho does what"]
    AS["admin-system.md\nHow staff operate the platform"]

    BM --> PW
    DS --> DR
    DR --> AS
    PW --> DR
```

Also see §10 (Admin System) and `TECHNICAL_ARCHITECTURE.md` §13 (Admin System Architecture) and §24 (Architecture Documentation index) for technical RBAC constants and API route groups.

---

*This document should be updated every time a new feature, portal, or significant architectural decision is introduced. See `TECHNICAL_ARCHITECTURE.md` for implementation-level detail.*

## Phase 0D-R - Production Blocker Remediation (2026-08-10)

- Targeted dependency remediation reduced `npm audit` from 21 findings (11 high, 2 critical) to 2 moderate AWS SDK v2 findings; no high or critical findings remain.
- The historical IT credential value was redacted from `artifacts/technical_debt_report.md`; Git history was not rewritten.
- Isolated Docker Compose PostgreSQL 16 and Redis 7 services passed health checks. The actual production image passed build, runtime, `/api/health`, production smoke, Redis-backed rate-limit, and graceful-shutdown checks.
- Real PostgreSQL financial integration passed 6/6 tests, including refunds, releases, disputes, ledger/audit/wallet invariants, rollback, concurrency, and row locking. HTTP/RBAC financial checks passed against the actual container.
- `backend/db.cjs` preserves production PostgreSQL TLS by default and accepts `DB_SSL=false` only for disposable local non-TLS test services; CI supplies that test-only override.
- `scripts/validate-production-config.cjs` now reports status-only coverage for reset-email sender settings, Google OAuth credentials, the IT master password, and the optional IT service-account pair; it validates paired credentials without exposing values, and a production validation context enforces production flags even when `NODE_ENV` is missing.
- Live GitHub Actions execution and actual Render/CI secret validation remain unavailable. Current release status is **BLOCKED**, not production-ready. See [`docs/phase0d-r-production-blocker-remediation-report.md`](docs/phase0d-r-production-blocker-remediation-report.md).

## Phase 0D-G.1 - CI Docker Smoke & Production Smoke Gate Correction (2026-08-10)

- CI now waits for the production image's Docker `HEALTHCHECK`, records container identity/network/port evidence, and executes `scripts/production-smoke.cjs` with `docker exec` inside `trustnest-ci` against `http://127.0.0.1:4000`.
- Smoke mode is explicit: `SMOKE_MODE=full` is for local/CI controlled environments and retains the Stripe webhook probe; `SMOKE_MODE=production-safe` performs read-only checks and reports `NOT RUN — MUTATING PRODUCTION OPERATION` for the webhook.
- Full mode refuses to run against a recognized production target, while production-safe mode is selected automatically for Render hosts when no mode is supplied. No production deployment or webhook request is performed by this phase.

## Phase 0D-G.2 - GitHub Actions PostgreSQL Initialization Failure Diagnosis (2026-08-10)

- The isolated-service start command now uses Docker Compose `--wait --wait-timeout 60`, so the declared PostgreSQL and Redis healthchecks complete before `npm run test:db:reset` runs.
- Local reproduction confirmed the prior immediate-start sequence could hit PostgreSQL during the image entrypoint bootstrap shutdown/restart and fail with `Connection terminated unexpectedly`; the exact reset command then passed after the deterministic wait.
- The correction does not change `schema.sql`, financial services, test database guards, or any database URL. Live GitHub Actions rerun evidence remains pending authenticated repository access; the release status remains **BLOCKED**, not production-ready.

## Phase 0D-G.3 - Google OAuth Credential Remediation (2026-08-11)

- Removed the Google OAuth client-secret-shaped value from `GOOGLE_OAUTH_SETUP.md` and documented environment-based secret delivery.
- Extended `scripts/check-secret-leaks.cjs` to detect Google OAuth client-secret-shaped values without printing secret values; synthetic regression coverage is in `src/test/unit/secretScanner.test.js`.
- Reachable Git history still contains the historical credential-shaped value. The credential was rotated outside the repository; history rewriting is intentionally out of scope and requires a separate controlled owner-authorized operation.

## Phase 0D-G.4-D.1 - CI Diagnostics Artifact Remediation (2026-08-12)

- CI diagnostics now use the normal `ci-artifacts/` directory through the shared `CI_ARTIFACT_DIR` workflow variable, avoiding hidden-directory exclusion by `actions/upload-artifact@v4`.
- The diagnostics directory is initialized immediately after checkout, and dependency installation, service startup, schema initialization, and CI configuration validation now retain command output for early-failure analysis.
- PostgreSQL, Redis, and safe Docker/container status diagnostics are collected on every workflow exit path. Upload now uses `if-no-files-found: error`, while the initialization record ensures legitimate early failures still produce an explicit artifact rather than a false missing-file condition.
- Existing quality/security gates, application behavior, financial logic, production configuration, and Render deployment boundaries are unchanged.
- Full remediation evidence is recorded in [`docs/phase0d-g4d1-ci-diagnostics-artifact-remediation-report.md`](docs/phase0d-g4d1-ci-diagnostics-artifact-remediation-report.md); hosted GitHub Actions artifact verification remains pending authenticated rerun access.

## P1.5 Security & Financial Authorization Remediation (2026-08-20)

- QR handover verification now uses a short-lived HMAC-signed payload containing the order and buyer binding, plus a server-side SHA-256 token record in `order_handover_tokens`. The token is issued only for the authenticated buyer's order and consumed under the locked order transaction before the handover transition and escrow release. Forged identities, forged order IDs, malformed tokens, cross-user scans, expired tokens, and replayed tokens cannot authorize a financial mutation.
- Admin dispute reads remain available to authenticated administrators, while dispute resolution and appeal resolution require `ACCESS_CONTROL_ADMIN` or `DISPUTE_RESOLUTION_SPECIALIST`. The same role check is enforced in `DisputeService`; administrative refund/status updates are checked before the transaction can mutate order, escrow, refund, settlement, or ledger state. `AUDIT_VIEWER` is read-only for these financial actions.
- Logout now revokes the current bearer credential by its one-way hash in the existing Redis-backed (or process-local fallback) store until JWT expiry. Auth middleware and Socket.IO reject the revoked credential. TrustNest has no refresh-token flow; logout semantics are current-token revocation only, and a failed revocation store returns an error rather than claiming success.
- `disputes.resolution_note` and `disputes.resolved_by` are now declared in `schema.sql`, reconciled during startup, and covered by `scripts/migrations/20260820_p15_security_authorization.sql`, matching the admin dispute repository and controller contract.

## P1.5.1 Alpha Gate Closure Remediation (2026-08-21)

- Fixed the blocking `GET /api/admin/disputes` 500: `DisputeController.listAdminDisputes` is now bound in the constructor before Express receives the handler. The focused regression suite covers administrator and `AUDIT_VIEWER` reads, invalid query normalization, and buyer denial.
- The disposable end-to-end dispute workflow passed: buyer dispute creation froze escrow, authorized resolution produced one refund and the expected ledger state, duplicate resolution was rejected, and unauthorized resolution did not mutate financial state. PostgreSQL restart persistence and the browser login/reload/logout/re-login path also passed.
- The real Stripe test-mode matrix passed for successful payment, declined payment safety, signed webhook acceptance, invalid signature rejection, duplicate webhook idempotency, and unrelated-order isolation. This is test-mode/local-fixture evidence only; it is not production-provider or live webhook delivery evidence.
- Alpha storage is restricted pending direct verification. The AWS/S3 target, bucket policy, and credential environment were not verified; the no-AWS fallback writes to publicly mounted `public_uploads`, so dispute evidence must use a dedicated private non-production S3 target or uploads must fail closed. External email delivery was not exercised; Alpha must use console-only or an allowlisted sandbox destination.
- JWT logout revocation, Socket.IO rejection, and Redis fail-closed behavior were exercised. Revocation durability across a full backend/Redis restart remains `NOT VERIFIED`; this is current-token revocation, not refresh-token/session management.
- Historical escrow auto-release and duplicate-job idempotence remain covered by the financial suite. Current Finance-review job execution/restart behavior, centralized alerting, and automatic commerce-lifecycle notifications are not claimed. Notifications are explicitly outside the current Alpha scope; order/dispute operation relies on the in-product pages and messaging paths.
- Final remediation evidence and the exact remaining restrictions are recorded in [`docs/p1511-alpha-gate-closure-remediation-report.md`](docs/p1511-alpha-gate-closure-remediation-report.md). Current status is **READY FOR FINAL P1.5 RERUN**, not Controlled Alpha readiness.

## P1.5.2 Alpha Safety Boundary Remediation (2026-08-21)

- Sensitive evidence and conversation attachments now use a separate private-storage adapter. The default `SENSITIVE_EVIDENCE_STORAGE_MODE=disabled` fails closed with HTTP 503 when private storage is unavailable; it never writes sensitive files to the public-media fallback. Production configuration validation requires `s3-private`, a dedicated encryption key, and the private S3 credentials/bucket before seller verification evidence can be released.
- Public local media remains limited to product photos and profile avatars. The `/public_uploads` mount serves only `products_*` and `avatars_*` filenames; legacy sensitive prefixes are not served.
- Buyer and dispute evidence responses now expose authenticated API paths rather than raw object URLs. Retrieval checks the authenticated buyer, dispute participant, or administrator before reading the private object and sends `Cache-Control: private, no-store`.
- Alpha email delivery is explicitly controlled by `ALPHA_EMAIL_MODE`. Render configuration is console-only by default; external provider delivery requires `allowlist` mode and a non-empty `ALPHA_EMAIL_ALLOWLIST`. Unknown, disabled, missing-list, malformed, and non-allowlisted destinations fail closed without provider calls.
- Regression coverage is in `src/test/unit/p152SafetyBoundaries.test.js`; it uses synthetic storage/provider doubles and sends no external email. The final P1.5 gate has not been run.
- Full evidence is recorded in [`docs/p152-alpha-safety-boundary-remediation-report.md`](docs/p152-alpha-safety-boundary-remediation-report.md). Remediation status is **READY FOR FINAL P1.5 RERUN**, not Controlled Alpha readiness.

## P1.5.3 Infrastructure & Operational Evidence Closure (2026-08-21)

- Docker Desktop control-plane commands initially timed out because the Docker Desktop update-recovery state had left the WSL2 Linux engine stopped; logs reported insufficient staging space. After host-space remediation and a process-safe Docker Desktop reinitialization, `docker desktop status`, `docker version`, `docker info`, `docker ps`, and `docker compose version` returned normally against the `desktop-linux` context.
- The disposable `docker-compose.test.yml` PostgreSQL 16 and Redis 7 services started healthy on ports `55432` and `56379`. A PostgreSQL marker survived a restart of only the disposable PostgreSQL container, and the test database was initialized through the guarded `TEST_DATABASE_URL` boundary.
- The real TrustNest server was started twice against the disposable database. A due account-deletion probe was processed during startup, then a second due probe inserted while the server was stopped was processed after process restart. The restarted server returned `/api/health` with `db:true`.
- The focused PostgreSQL financial suite exposed and corrected a test-teardown ordering defect: `dispute_resolutions.resolved_by` is `ON DELETE RESTRICT`, so fixture resolution rows are now removed before fixture users. This is test cleanup only; application financial behavior and production schema constraints were not weakened.
- Direct local evidence now covers Docker responsiveness, disposable PostgreSQL restart persistence, and scheduled maintenance recovery after process restart. Actual hosted Render, S3 target/policy acceptance, external email delivery, hosted Redis, centralized monitoring/retention, and provider configuration remain **NOT VERIFIED**. This workstream does not run or replace the final P1.5 Controlled Alpha Gate.

See [`docs/p153-infrastructure-operational-evidence-closure-report.md`](docs/p153-infrastructure-operational-evidence-closure-report.md) for the command-level evidence and remaining external boundaries.

## P1.6 — Homepage UX & Trust-Signal Hierarchy Remediation (2026-08-22)

- `HomePage.jsx` hero copy changed from a security-led opening ("Secure Home Essentials" / "Shop home essentials from trusted local stores") to a customer-intent-led opening ("Verified Local Deals on Home Essentials" / "Appliances, furniture, and tools — at prices worth comparing"). The escrow/payment-protection message is retained verbatim in the existing hero infobox, now positioned as reassurance after the value proposition rather than as the opening claim. No routing, data-fetch, or layout structure changed.
- `Navbar.jsx`: added `flex-shrink-0` to the right-action button cluster (theme toggle, notification bell, cart, avatar/login, hamburger) to prevent icon/button compression on narrow authenticated viewports, where all elements are present simultaneously. Added `aria-label` and `aria-expanded` to the mobile hamburger `<button>`, which previously had neither. No navigation links, routes, or auth logic changed.
- `TrustBadge.jsx`: removed the fallback path that rendered a gray "Trust" badge with no underlying verification data (`isVerified` false, no `category`, no `score`). The component now returns `null` in that case. Sellers with real verification status, category, or score are unaffected. This is a scope reduction (fewer badges render), not a new data dependency — no API contract change.
- `index.css`: recolored `.trust-badge` (the per-product "Escrow" pill in `ProductCard.jsx`) from emerald to an info-teal identity (`#007185` light / `#38bdf8` dark), so it no longer shares a color with `TrustBadge.jsx`'s emerald "Verified"/"Excellent" seller badge. The two badges answer different questions (transaction protection vs. seller standing) and previously rendered in the same color with no visual hierarchy between them.
- Scope of this pass: `HomePage.jsx`, `Navbar.jsx`, `TrustBadge.jsx`, `index.css` only, based on a design review of those files plus `App.jsx`, `Layout.jsx`, `Footer.jsx`, `ProductCard.jsx`, `Button.jsx`, `BrandLogo.jsx`. `Footer.jsx`'s placeholder social-icon links (`href="#"`, single-letter glyphs) were flagged in review but **not changed** — pending a decision on real social URLs vs. removing the row. Not yet verified against a live build or the Render deployment; the live site screenshot reviewed earlier in this workstream did not match the rating-display logic already present in the uploaded `ProductCard.jsx`, suggesting the deployed build may lag the current source — worth confirming as part of the existing CI/Render release blocker.

## Job 2.7 — Admin Team & Administrative Governance (2026-09-18)

- Added the governed Electron Admin Team module for assignment-aware directory visibility, email-bound invitations, invite revocation, and Platform Governance assignment lifecycle actions.
- Preserved Job 2.6 authorization: backend module and permission gates remain authoritative, canonical permission/module intersections remain enforced, Team Leaders remain own-team scoped, and revoked/suspended assignments preserve authentication while removing operational authority.
- Implementation and validation evidence is recorded in [`docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md`](docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md). Local Electron tests/build pass; disposable PostgreSQL HTTP and manual account verification remain BLOCKED/UNKNOWN because the test runtime was unavailable.
