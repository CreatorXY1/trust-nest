# TrustNest Admin Module & Role Architecture

> **Document Version:** 2.2.0 (Frozen Architecture Specification)  
> **Date:** September 13, 2026  
> **Status:** Authoritative Architectural Blueprint & Contract for Job 2.5  
> **Scope:** Electron Admin System Architecture, Functional Team Model, Role-Based Access Control, Cross-Team Collaboration, Backend Compatibility & Migration Roadmap  
> **Governing Identity Boundary:** Unified Admin Identity (`users.role = 'admin'`)  
> **Authentication Reference:** Job 2.4 Closed/Verified Contract (Direct Admin Login, Server-Authoritative Session via `/api/auth/me`, No Admin OTP)  

---

## 1. Purpose and Scope

### 1.1 Purpose
This document establishes the definitive operational structure, module responsibilities, functional team groupings, role permissions, and cross-team collaboration mechanisms for the **TrustNest Admin Electron Application** prior to the implementation of **Job 2.5**.

Historically, TrustNest shifted from an over-complex 8-department, 9-specialized-role system to **Model A (Unified Admin)** on September 7, 2026 (`scripts/migrations/20260907_model_a_unified_admin.sql`). Under Model A, any user with `users.role = 'admin'` gained unrestricted operational access across all platform modules. While Model A successfully simplified authentication and eliminated fragmented login barriers, treating "ADMIN" as unrestricted operational power violates the principle of **least privilege**, increases the blast radius of operational errors, and creates severe risks around irreversible escrow releases, merchant approvals, and catalog delistings.

This architecture review establishes **Governed Model A**: preserving unified admin authentication while structuring operational authority into a clean, four-tier governance hierarchy:

```
[Tier 1: Admin Identity]      users.role = 'admin'  (Coarse platform authentication boundary)
                                     ↓
[Tier 2: Functional Team]      Assigned operational domain (e.g., Fulfillment, Trust & Disputes)
                                     ↓
[Tier 3: Functional Role]      Specific job responsibility (e.g., Logistics Specialist, Dispute Specialist)
                                     ↓
[Tier 4: Module Permissions]   Granular operational rights: VIEW, OPERATE, MANAGE
```

### 1.2 Scope
- **In Scope:**
  - Determination of active operational modules in the Electron application.
  - Definition of module boundaries, ownership, and functional team groupings.
  - Definition of functional admin roles and the `VIEW / OPERATE / MANAGE` permission hierarchy.
  - Separation of operational order management from fiduciary financial authority.
  - Definition of the **Job 2.5 Order-Team Safety Rule** (defense-in-depth omission of financially consequential transitions).
  - Definition of Team Leader authority and Platform Administrator boundaries.
  - Platform Administrator bootstrap and privilege-escalation governance (fail-closed rule).
  - Conceptual architecture for case-scoped cross-team collaboration (Case Dockets and RFIs).
  - Clarification of administrative messaging as a collaboration tool, not an authorization mechanism.
  - Audit and accountability attribution requirements.
  - Assessment of existing backend compatibility and identification of required future changes.
  - Definition of the explicit implementation boundaries and exclusions for **Job 2.5**.

- **Out of Scope (Strict Guardrails):**
  - No implementation of Job 2.5 features in this task.
  - No modifications to the Express backend routes, controllers, services, or middleware.
  - No database migrations or schema modifications on PostgreSQL/Neon.
  - No modifications to the Python/Tkinter Admin System (`admin_system/admin_app.py`).
  - No alterations to buyer or seller authentication, OTP challenges, or web portals.
  - No modifications to third-party integrations (Stripe, AWS S3, Redis, Render).

---

## 2. Repository Evidence Basis

All architectural conclusions in this document are grounded in direct inspection of the TrustNest repository:

### 2.1 Audited Codebases
1. **Python Admin Reference Client:** [`admin_system/admin_app.py`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/admin_system/admin_app.py) (5,570 lines; inspects mounted tabs, `ApiClient` HTTP calls, and UI workarounds).
2. **Electron Admin Desktop Foundation:**
   - [`admin_electron/shared/ipc-contracts.ts`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/admin_electron/shared/ipc-contracts.ts) (IPC channels, Zod request schemas, renderer-safe types).
   - [`admin_electron/main/ipcHandlers.ts`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/admin_electron/main/ipcHandlers.ts) and [`admin_electron/main/secureStore.ts`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/admin_electron/main/secureStore.ts) (safeStorage credential encryption, session lifecycle).
   - [`admin_electron/renderer/src/views/AdminShell.tsx`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/admin_electron/renderer/src/views/AdminShell.tsx) (Navigation shell and candidate module buttons).
3. **Backend Routing & Middleware:**
   - [`backend/middleware/auth.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/middleware/auth.cjs) (JWT validation, `requireAdmin`, deprecated `requireAdminRoles`).
   - [`backend/src/routes/`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/routes/) (`analytics.routes.cjs`, `order.routes.cjs`, `dispute.routes.cjs`, `escrow.routes.cjs`, `verification.routes.cjs`, `chat.routes.cjs`).
4. **Backend Controllers & Services:**
   - [`backend/src/controllers/`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/controllers/) (`OrderController.cjs`, `DisputeController.cjs`, `EscrowController.cjs`, `AnalyticsController.cjs`, `VerificationController.cjs`).
   - [`backend/src/services/`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/services/) (`OrderService.cjs`, `DisputeService.cjs`, `EscrowService.cjs`, `AnalyticsService.cjs`, `VerificationService.cjs`).
5. **Real-Time Sockets:** [`backend/sockets/index.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/sockets/index.cjs) (Inspects room join rules and conversation participant constraints).
6. **Database Schema & Migrations:**
   - [`schema.sql`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/schema.sql) (PostgreSQL schema definition).
   - [`scripts/migrations/20260907_model_a_unified_admin.sql`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/scripts/migrations/20260907_model_a_unified_admin.sql) (Model A consolidation).

### 2.2 Endpoint Tracing & Verification

| Domain | Route & Method | Existing Guards | Implementation Method | Affected Tables | Repository Classification |
|---|---|---|---|---|---|
| **Overview** | `GET /api/admin/overview` | `auth`, `requireAdmin` | `AnalyticsController.getAdminOverview` | `users`, `orders`, `disputes` | `CURRENT / VERIFIED` |
| **Orders** | `GET /api/admin/orders` | `auth`, `requireAdmin` | `OrderController.listAdminOrders` | `orders`, `users`, `order_items` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/orders/:id/status` | `auth`, `requireAdmin` | `OrderController.updateAdminOrderStatus` | `orders`, `order_tracking`, `seller_wallets`, `escrow_payments` | `CURRENT / VERIFIED` |
| **Logistics** | `GET /api/admin/logistics/summary` | `auth`, `requireAdmin` | `OrderController.getLogisticsSummary` | `orders`, `products` | `CURRENT / VERIFIED` |
| | `POST /api/admin/orders/:id/logistics` | `auth`, `requireAdmin` | `OrderController.updateOrderLogistics` | `orders`, `order_tracking` | `CURRENT / VERIFIED` |
| **Disputes** | `GET /api/admin/disputes` | `auth`, `requireAdmin` | `DisputeController.listAdminDisputes` | `disputes`, `orders`, `users` | `CURRENT / VERIFIED` |
| | `GET /api/admin/disputes/:id` | `auth`, `requireAdmin` | `DisputeController.getDisputeDetails` | `disputes`, `dispute_evidence`, `dispute_messages`, `dispute_appeals` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/disputes/:id` | `auth`, `requireAdmin` | `DisputeController.updateDisputeAdminStatus` | `disputes`, `dispute_status_logs` | `CURRENT / VERIFIED` |
| | `POST /api/admin/disputes/:id/resolve` | `auth`, `requireAdmin` | `DisputeController.resolveDispute` | `disputes`, `dispute_resolutions`, `seller_wallets`, `escrow_payments` | `CURRENT / VERIFIED` |
| | `POST /api/admin/disputes/:id/appeal/resolve` | `auth`, `requireAdmin` | `DisputeController.resolveAppeal` | `disputes`, `dispute_appeals`, `dispute_resolutions` | `CURRENT / VERIFIED` |
| **Users** | `GET /api/admin/users` | `auth`, `requireAdmin` | `AnalyticsController.listAdminUsers` | `users` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/users/:id/verify` | `auth`, `requireAdmin` | `AnalyticsController.updateUserVerification` | `users` | `CURRENT / VERIFIED` |
| **Sellers** | `GET /api/admin/verifications` | `auth`, `requireAdmin` | `VerificationController.listAdminVerifications` | `seller_verifications`, `verification_documents` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/verifications/:id/review` | `auth`, `requireAdmin` | `VerificationController.reviewVerification` | `seller_verifications`, `verification_logs` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/sellers/:id/approval` | `auth`, `requireAdmin` | `AnalyticsController.updateSellerApproval` | `users` (`seller_can_sell`, `is_verified`) | `CURRENT / VERIFIED` |
| | `POST /api/admin/sellers/:id/actions` | `auth`, `requireAdmin` | `AnalyticsController.recordSellerAction` | `admin_seller_actions` | `CURRENT / VERIFIED` |
| **Products** | `GET /api/admin/product-category/products` | `auth`, `requireAdmin` | `AnalyticsController.getProductCategoryProducts` | `products`, `users` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/product-category/products/:id/review` | `auth`, `requireAdmin` | `AnalyticsController.reviewProduct` | `products` | `CURRENT / VERIFIED` |
| **Escrow / Payments** | `GET /api/admin/escrow` | `auth`, `requireAdmin` | `EscrowController.getAdminEscrowOverview` | `seller_wallets`, `escrow_payments` | `CURRENT / VERIFIED` |
| | `GET /api/admin/escrow/ledger` | `auth`, `requireAdmin` | `EscrowController.getAdminEscrowLedger` | `escrow_ledger` | `CURRENT / VERIFIED` |
| | `POST /api/admin/escrow/release` | `auth`, `requireAdmin` | `EscrowController.postAdminEscrowRelease` | `escrow_payments`, `seller_wallets`, `settlement_releases`, `escrow_ledger` | `CURRENT / VERIFIED` |
| | `POST /api/admin/escrow/refund` | `auth`, `requireAdmin` | `EscrowController.postAdminEscrowRefund` | `escrow_payments`, `seller_wallets`, `escrow_refunds`, `escrow_ledger` | `CURRENT / VERIFIED` |
| | `POST /api/admin/escrow/freeze` | `auth`, `requireAdmin` | `EscrowController.postAdminEscrowFreeze` | `escrow_payments`, `escrow_freezes` | `CURRENT / VERIFIED` |
| | `POST /api/admin/escrow/adjustment` | `auth`, `requireAdmin` | `EscrowController.postAdminEscrowAdjustment` | `seller_wallets`, `escrow_adjustments`, `escrow_ledger` | `CURRENT / VERIFIED` |
| **Buyer Support** | `GET /api/admin/buyer-support/summary` | `auth`, `requireAdmin` | `AnalyticsController.getBuyerSupportSummary` | `feedback_entries`, `orders`, `disputes` | `CURRENT / VERIFIED` |
| **Admin Team** | `GET /api/admin/team/members` | `auth`, `requireAdmin` | `AnalyticsController.listTeamMembers` | `users` (`role = 'admin'`) | `CURRENT / VERIFIED` |
| | `GET /api/admin/team/invites` | `auth`, `requireAdmin` | `AnalyticsController.listTeamInvites` | `admin_invites` | `CURRENT / VERIFIED` |
| | `POST /api/admin/team/invites` | `auth`, `requireAdmin` | `AnalyticsController.createTeamInvite` | `admin_invites` | `CURRENT / VERIFIED` |
| | `PATCH /api/admin/team/invites/:id/revoke` | `auth`, `requireAdmin` | `AnalyticsController.revokeTeamInvite` | `admin_invites` | `CURRENT / VERIFIED` |
| | `POST /api/admin/team/generate-code` | `auth`, `requireAdmin` | `AnalyticsController.generateAccessCode` | `admin_codes` | `CURRENT / VERIFIED` |
| | `POST /api/admin/team/generate-code-it` | `itAccessCodeLimiter` | `AnalyticsController.generateAccessCodeIT` | `admin_codes` | `CURRENT / VERIFIED` |

---

## 3. Current vs. Proposed Architecture

### 3.1 The Three Architectural Eras

```
┌───────────────────────────────────────┐
│        Phase 1: Legacy RBAC           │
│  8 Departments, 9 Specialized Roles   │
│  (Over-engineered, rigid deadlocks)   │
└───────────────────┬───────────────────┘
                    │ Migration: 20260907_model_a_unified_admin.sql
                    ▼
┌───────────────────────────────────────┐
│          Phase 2: Model A             │
│   users.role = 'admin' unrestricted   │
│ (Excessive privilege, high risk)      │
└───────────────────┬───────────────────┘
                    │ Architectural Review (Job 2.3 Revision)
                    ▼
┌───────────────────────────────────────┐
│      Phase 3: Governed Model A        │
│ Unified Identity + Scoped Teams/Roles │
│   (Target Architecture for Future)    │
└───────────────────────────────────────┘
```

### 3.2 Comparison of Architectures

| Characteristic | Phase 1: Legacy RBAC | Phase 2: Model A (Current) | Phase 3: Governed Model A (Target) |
|---|---|---|---|
| **Identity Boundary** | Specialized roles (`ACCESS_CONTROL_ADMIN`, etc.) | Unified `users.role = 'admin'` | Unified `users.role = 'admin'` |
| **Operational Access** | Department-siloed, locked out of cross-data | Unrestricted full operational access for all admins | Scoped to assigned Functional Team & Role |
| **Module Visibility** | Fixed per department | All 10 tabs unconditionally mounted | Scoped to assigned functional modules |
| **Cross-Team Access** | Impossible; caused deadlocks | Permanent unrestricted access to everything | Controlled via case-scoped context (Case Dockets) |
| **Financial Safeguard** | Isolated to Finance roles | **None:** Any admin can trigger escrow release/refund | Strict separation of Order ops from Financial authority |
| **Backend Authorization** | `requireAdminRoles` with specialized checks | Coarse `requireAdmin` check only | Module & action level authorization guards |

---

## 4. Admin Identity Boundary

### 4.1 Reconciliation With Closed Job 2.4 Architecture
The Admin Electron authentication architecture was implemented, tested, and closed in **Job 2.4** (`CLOSED / PASS`). This architecture review preserves that verified foundation without alteration:

1. **Direct Admin Login (No Admin OTP):**
   - In Job 2.4, the Admin Electron application authenticates administrators directly via `POST /api/auth/login`.
   - **Admin Electron does NOT require email OTP.** Email OTP challenge flows (`POST /api/auth/verify-otp`) exist in TrustNest for public buyer and seller web portals, but are intentionally not part of the local administrator desktop authentication flow.
   - All references implying that Admin Electron requires an OTP challenge are factually incorrect and removed.
2. **Server-Authoritative Identity Validation:**
   - After receiving a JWT from `POST /api/auth/login`, the Electron main process invokes `GET /api/auth/me`.
   - The Admin Shell unlocks **only** after the backend confirms that the token belongs to an active user with `users.role = 'admin'`.
3. **Renderer Process Security:**
   - The authenticated JWT is stored strictly in the main process using Electron's native `safeStorage` via `secureStore.ts`.
   - The raw JWT, decryption keys, and backend session tokens are **never** passed to the renderer process (`containsForbiddenProperty` asserts this boundary).
4. **Session Termination:**
   - Logout clears local encrypted credentials and sends a revocation request to the backend.
   - Invalid, expired, or revoked sessions cannot unlock the administrative shell.

### 4.2 The Identity vs. Authorization Distinction
The primary conceptual correction of this architecture review is the distinction between identity and operational authorization:

```
[Identity Check]          "Is this account an authenticated TrustNest administrator?"
                          Answered by: users.role = 'admin' and /api/auth/me

[Authorization Check]     "Is this administrator authorized to mutate this specific resource?"
                          Answered by: Functional Team, Functional Role, and Module Permission
```

Possessing `users.role = 'admin'` confirms identity. It does **not** grant automatic, unrestricted operational authority across every module.

---

## 5. Functional Team Architecture

### 5.1 The Five-Team Model (Recommended Architecture)
To eliminate Model A's unrestricted access while avoiding the bureaucratic deadlocks of Phase 1, operational modules are grouped into **Five Functional Teams**:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                 Recommended Five-Team Structure                             │
├──────────────────────────┬──────────────────────────────────────────────────┤
│ Team 1: Fulfillment &    │ Orders · Logistics                               │
│         Logistics        │ (Fulfillment tracking, dispatch & handover)      │
├──────────────────────────┼──────────────────────────────────────────────────┤
│ Team 2: Trust, Safety &  │ Disputes · Customer Care / Buyer Support         │
│         Resolution       │ (Buyer inquiries, claim investigation & mediation│
├──────────────────────────┼──────────────────────────────────────────────────┤
│ Team 3: Merchant &       │ Sellers · Products                               │
│         Catalog          │ (KYB/KYC vetting, catalog hygiene & compliance)  │
├──────────────────────────┼──────────────────────────────────────────────────┤
│ Team 4: Finance & Escrow │ Payments / Escrow                                │
│         Settlement       │ (Escrow ledger, settlements & payout governance) │
├──────────────────────────┼──────────────────────────────────────────────────┤
│ Team 5: Platform         │ Admin Team · Users / Account Security            │
│         Governance       │ (Staff access, identity governance & auditing)   │
└──────────────────────────┴──────────────────────────────────────────────────┘
```

### 5.2 Workflow-Based Grouping Rationale

1. **Orders ↔ Logistics (Team 1):**
   - *Codebase Evidence:* In [`OrderService.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/services/OrderService.cjs#L147-L195), `updateOrderLogistics` and `updateAdminOrderStatus` mutate the exact same table (`orders`), tracking events (`order_tracking`), and courier fields (`courier_partner`, `courier_tracking_id`, `courier_label_url`).
   - *Operational Rationale:* Fulfillment exceptions (e.g. missed pickups, broken tracking numbers) require simultaneous inspection of order items and courier dispatch data.
2. **Disputes ↔ Customer Care / Buyer Support (Team 2):**
   - *Codebase Evidence:* In [`AnalyticsController.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/controllers/AnalyticsController.cjs#L47-L60), `getBuyerSupportSummary` aggregates `feedback_entries`, active buyer orders, and disputes. In the Python app (`admin_app.py` lines 3685–3692), resolving a support case called `update_dispute` or `update_order_status`.
   - *Operational Rationale:* Pre-dispute buyer complaints and formal claims form a continuous continuum. Unresolved complaints naturally transition into formal disputes handled by the same trust personnel.
3. **Sellers ↔ Products (Team 3):**
   - *Codebase Evidence:* A merchant's ability to publish listings is gated by `users.seller_can_sell` ([`AnalyticsController.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/controllers/AnalyticsController.cjs#L192-L215)). Product policy reviews update catalog visibility via [`AnalyticsController.reviewProduct`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/controllers/AnalyticsController.cjs#L94-L115).
   - *Operational Rationale:* Merchant verification (KYB/KYC) and catalog listing quality control are mutually dependent. Counterfeit product listings trigger merchant penalties; suspended merchants have their products deactivated.
4. **Payments / Escrow (Team 4 - Dedicated Boundary):**
   - *Codebase Evidence:* [`EscrowService.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/services/EscrowService.cjs) governs the financial ledger (`escrow_ledger`), seller wallets (`seller_wallets`), and escrow payments (`escrow_payments`).
   - *Operational Rationale:* **Fiduciary segregation of duties.** Personnel authorized to execute financial adjustments, force-release funds, or process settlement batches must not have operational roles in order dispatch or merchant onboarding.
5. **Users ↔ Admin Team (Team 5):**
   - *Codebase Evidence:* Both modules operate on identity tables ([`schema.sql`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/schema.sql#L22) `users`, `admin_invites`, `admin_codes`).
   - *Operational Rationale:* Internal administrative workforce onboarding and external user account lifecycle/deletion management share identity governance tooling and compliance requirements.

---

## 6. Module Ownership & Audit

Each candidate module is classified by current capability and proposed target architecture:

### 6.1 Dashboard
- **Disposition:** `MODIFY` (Evolve from static global counter to role-scoped operational view).
- **Primary Owner:** Cross-cutting module rendered dynamically for all functional teams.
- **Data Entities:** Aggregates metrics from `orders`, `disputes`, `seller_verifications`, `feedback_entries`.
- **Allowed Actions:** Read queue metrics, view operational alerts, trigger data refresh.
- **Classification:** `PROPOSED` (Backend currently returns a single global overview via `GET /api/admin/overview`; role-scoped filtering is a proposed enhancement).

### 6.2 Orders
- **Disposition:** `KEEP` (First-class module; operational fulfillment anchor).
- **Primary Owner:** Team 1 (Marketplace Fulfillment & Logistics Operations).
- **Data Entities:** `orders`, `order_items`, `order_tracking`, `users`.
- **Allowed Actions:**
  - *Read:* Filter and inspect order details, items, customer shipping addresses, delivery tracking milestones.
  - *Operational Update:* Update operational fulfillment status (`PROCESSING`, `SHIPPED`, `OUT_FOR_DELIVERY`, `DELIVERED`).
  - *Explicit Exclusion (Job 2.5 Order-Team Safety Rule):* Operational order administrators MUST NOT be exposed to status transitions that trigger automated financial escrow side-effects (`COMPLETED`, `REFUNDED`). In Job 2.5, omitting/disabling these actions in the Electron UI is defense-in-depth only, not a server authorization boundary.
- **Classification:** `CURRENT / VERIFIED` (Supported by `GET /api/admin/orders` and `PATCH /api/admin/orders/:id/status`).

### 6.3 Disputes
- **Disposition:** `KEEP / ENHANCE` (First-class module; core trust pillar).
- **Primary Owner:** Team 2 (Trust, Safety & Dispute Resolution).
- **Data Entities:** `disputes`, `dispute_evidence`, `dispute_messages`, `dispute_status_logs`, `dispute_resolutions`, `dispute_appeals`.
- **Allowed Actions:** Inspect claims and evidence files, communicate with claim participants, log investigation findings, adjudicate standard dispute claims, resolve dispute appeals.
- **Classification:** `CURRENT / VERIFIED` (Supported by `GET /api/admin/disputes`, `GET /api/admin/disputes/:id`, `PATCH /api/admin/disputes/:id`, `POST /api/admin/disputes/:id/resolve`, and `POST /api/admin/disputes/:id/appeal/resolve`).

### 6.4 Users
- **Disposition:** `MODIFY` (Refocused strictly on user identity and account lifecycle).
- **Primary Owner:** Team 5 (Platform Governance & System Administration).
- **Data Entities:** `users`, `addresses`, `buyer_risk_flags`, `trusted_devices`.
- **Allowed Actions:** Inspect user directory, audit account status, verify/unverify email/identity flags, manage 30-day account deletion grace recovery.
- **Classification:** `CURRENT / VERIFIED` (Supported by `GET /api/admin/users` and `PATCH /api/admin/users/:id/verify`).

### 6.5 Sellers / Shop Businesses
- **Disposition:** `KEEP` (First-class module; commercial merchant anchor).
- **Primary Owner:** Team 3 (Merchant Onboarding & Catalog Compliance).
- **Data Entities:** `businesses`, `business_memberships`, `seller_verifications`, `verification_documents`, `seller_onboarding_applications`, `trust_scores`, `admin_seller_actions`.
- **Allowed Actions:** Audit KYB/KYC documents, request document resubmissions, grant store selling authority (`can_sell = true`), issue vendor warnings, recalculate trust scores.
- **Classification:** `CURRENT / VERIFIED` (Supported by `/api/admin/verifications/*`, `/api/admin/sellers/:id/approval`, and `/api/admin/sellers/:id/actions`).

### 6.6 Products
- **Disposition:** `KEEP` (First-class module; catalog governance anchor).
- **Primary Owner:** Team 3 (Merchant Onboarding & Catalog Compliance).
- **Data Entities:** `products`, `reviews`, `order_items`.
- **Allowed Actions:** Search catalog, review pending listings, flag listings (`STANDARD`, `MISLEADING`, `INCOMPLETE`), delist/hide non-compliant items.
- **Classification:** `CURRENT / VERIFIED` (Supported by `GET /api/admin/product-category/products` and `PATCH /api/admin/product-category/products/:id/review`).

### 6.7 Logistics
- **Disposition:** `KEEP` (First-class module; fulfillment dispatch anchor).
- **Primary Owner:** Team 1 (Marketplace Fulfillment & Logistics Operations).
- **Data Entities:** `orders`, `order_tracking`, `order_tracking_locations`, `order_handover_tokens`.
- **Allowed Actions:** Monitor dispatch backlog, issue carrier pickup requests, generate PDF shipping labels, log transit checkpoints.
- **Classification:** `CURRENT / VERIFIED` (Supported by `GET /api/admin/logistics/summary` and `POST /api/admin/orders/:id/logistics`).

### 6.8 Payments / Finance
- **Disposition:** `KEEP / EXPAND` (First-class module; fiduciary financial anchor).
- **Primary Owner:** Team 4 (Financial Operations & Escrow Settlement).
- **Data Entities:** `seller_wallets`, `escrow_payments`, `escrow_ledger`, `settlement_releases`, `escrow_refunds`, `escrow_freezes`, `escrow_adjustments`, `seller_payout_accounts`.
- **Allowed Actions:** Audit immutable escrow ledger, monitor held/released funds, verify seller payout bank details, execute manual escrow releases, process refunds, execute adjustments.
- **Explicit Principle:** Financial disbursements and balance adjustments belong exclusively to Team 4. General order administrators do not possess financial authority.
- **Classification:** `CURRENT / VERIFIED` (Supported by `/api/admin/escrow/*` routes).

### 6.9 Buyer Support
- **Disposition:** `MERGE / REPLACE` (Merged into Team 2 Customer Care intake).
- **Primary Owner:** Team 2 (Trust, Safety & Dispute Resolution).
- **Data Entities:** `feedback_entries`, `orders`, `disputes`.
- **Allowed Actions:** Triage incoming inquiries, review buyer feedback, facilitate pre-dispute resolution.
- **Classification:** `CURRENT / VERIFIED` (Backend summary supported by `GET /api/admin/buyer-support/summary`; UI intake merged into Team 2).

### 6.10 Admin Team
- **Disposition:** `KEEP` (First-class module; administrative workforce governance).
- **Primary Owner:** Team 5 (Platform Governance & System Administration).
- **Data Entities:** `users` (`role = 'admin'`), `admin_invites`, `admin_codes`, `audit_trail`.
- **Allowed Actions:** View staff directory, view team rosters, create email-bound admin invites, revoke invites, audit administrative logs.
- **Classification:** `CURRENT / VERIFIED` (Supported by `/api/admin/team/*` routes).

---

## 7. Permission Levels & Separation of Authority

### 7.1 The Permission Tiers
TrustNest defines three functional permission levels within assigned modules:

1. **`VIEW` (Level 1):**
   - Read-only access to permitted queues, details, metrics, and logs within the module.
   - Cannot execute state mutations or data changes.
2. **`OPERATE` (Level 2):**
   - Standard operational authority to perform routine tasks within the module (e.g. dispatch shipments, record seller notes, review product listings, adjudicate routine disputes).
3. **`MANAGE` (Level 3):**
   - Supervisory authority within the module (e.g. reassign cases, review dispute appeals, approve merchant selling privileges, manage team rosters), subject to explicit financial and security boundaries.
   - `MANAGE` authority within an operational module does **NOT** grant financial release authority or cross-module administrative privileges.

### 7.2 Strict Separation of Operational Order Authority From Financial Authority

An inspection of [`OrderService.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/services/OrderService.cjs#L91-L113) reveals that order status updates carry automated financial side-effects:
- Setting status to `HANDOVER_VERIFIED` or `COMPLETED` calls `releaseOrderEscrow` (disburses funds to seller).
- Setting status to `REFUNDED` calls `refundOrderPayments` (refunds funds to buyer).
- Setting status to `DISPUTED` calls `freezeOrderEscrow` (freezes escrow funds).

To prevent operational staff from bypassing financial controls:

```
┌─────────────────────────────────────────────────────────────┐
│             SEPARATION OF ORDER & FINANCE AUTHORITY         │
├────────────────────────────┬────────────────────────────────┤
│ Operational Order Authority│ Financial Authority            │
│ (Team 1: Fulfillment)      │ (Team 4: Finance & Escrow)     │
├────────────────────────────┼────────────────────────────────┤
│ - View orders & items      │ - Escrow force-release         │
│ - Review tracking status   │ - Full / partial refunds       │
│ - Update PROCESSING        │ - Manual escrow adjustments    │
│ - Update SHIPPED           │ - Escrow freezes               │
│ - Update OUT_FOR_DELIVERY  │ - Wallet balance management    │
│ - Update DELIVERED         │ - Payout account verification  │
└────────────────────────────┴────────────────────────────────┘
```

#### Job 2.5 Order-Team Safety Rule
Because the current Express backend enforces only the coarse `requireAdmin` boundary, any authenticated admin calling `PATCH /api/admin/orders/:id/status` can technically invoke financial side-effects on the server. Furthermore, Job 2.5 is explicitly prohibited from modifying backend authorization. Therefore, the following strict architectural rules apply:

1. **No Exposure of Financially Consequential Transitions:** The Electron Orders module MUST NOT expose `COMPLETED`, `REFUNDED`, or any other order transition known to produce financially consequential side effects to Order/Operations administrators unless the existing backend independently guarantees that the transition is safe for that administrator.
2. **Defense-in-Depth Only:** Hiding, disabling, or omitting these transitions in the Electron UI is strictly **defense-in-depth**. UI restrictions MUST NOT be described or relied upon as an authorization boundary.
3. **Backend Remains Authoritative:** The backend remains the sole authoritative security boundary. Because Job 2.5 cannot modify backend authorization, it MUST NOT create the false appearance that Finance-only authorization has already been enforced server-side.
4. **Treat Unsafe Transitions as Unexposed:** If the existing backend permits any admin to invoke a financially consequential transition, Electron Job 2.5 must treat that transition as **UNSAFE for the Order Team** and not expose it through the Order Team workflow.
5. **Future Backend Authorization:** Financially consequential order actions may be revisited in a future backend authorization phase when explicit Finance and module-level authorization middleware exists on the server.

### 7.3 Financial Escalation Thresholds (Policy Clarification)
Previous proposals suggested hardcoded numeric thresholds (such as ₱20,000 for disputes or ₱50,000 for escrow dual-authorization).
- **Policy Correction:** The repository backend currently defines `ESCROW_LARGE_TRANSACTION_THRESHOLD` defaulting to `50000` in [`server.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/server.cjs#L264), but general operational dispute thresholds have not been formally established by project policy.
- **Architectural Decision:** Any specific numeric threshold for dual-authorization or escalation is **PROPOSED POLICY** and requires explicit project-owner approval before implementation. Numeric limits are not treated as frozen requirements in this review.

---

## 8. Team Leader Model

### 8.1 Principles of Team Leadership
1. **One Primary Leader Per Team:** Each functional team has exactly one designated Team Leader.
2. **Team Leader ≠ Full Admin:** A Team Leader possesses Level 3 `MANAGE` authority **strictly within their team's assigned modules**. A Fulfillment Team Leader cannot release escrow funds; a Disputes Team Leader cannot delist products.
3. **Internal Team Authority:**
   - Review and manage team work queues.
   - Rebalance caseloads and assign cases among team specialists.
   - Handle operational escalations and review dispute appeals within the team's domain.
4. **Approval Gate for Cross-Team Collaboration:** Team Leaders review and approve outgoing Requests for Information (RFIs) and incoming contextual access requests.
5. **Distinct From Identity:** Team leadership is an operational designation (`is_team_leader: true`), separate from base administrative identity.

---

## 9. Platform Administrator Definition

### 9.1 Boundary of the Platform Administrator
The Platform Administrator is a specialized functional role within **Team 5 (Platform Governance & System Administration)**. It is **not** an unrestricted super-admin:

```
┌─────────────────────────────────────────────────────────────┐
│              Platform Administrator Authority               │
├────────────────────────────┬────────────────────────────────┤
│ Permitted Governance Powers│ Prohibited Operational Powers  │
├────────────────────────────┼────────────────────────────────┤
│ - Manage staff directory   │ - Cannot release escrow funds  │
│ - Create admin invites     │ - Cannot adjudicate disputes   │
│ - Assign teams and roles   │ - Cannot dispatch shipments    │
│ - Manage emergency IT codes│ - Cannot alter merchant status │
│ - User deletion queue mgmt │ - Cannot delist products       │
│ - System-wide audit review │   without cross-team protocol  │
└────────────────────────────┴────────────────────────────────┘
```

1. **Governance Scope:** Operates `Admin Team` and `Users / Account Security`. Manages staff invites, role assignments, user identity verification, and deletion recovery windows.
2. **Operational Constraint:** The Platform Administrator does **not** possess daily operational write permissions inside commercial modules (`Orders`, `Disputes`, `Sellers`, `Products`, `Payments`). Operational actions must be performed by the appropriate functional team.
3. **Distinction from Team Leader:** A Team Leader supervises a specific operational team; the Platform Administrator governs administrative workforce access and platform-wide user security.

### 9.2 Bootstrap and Privilege-Escalation Governance Rule
To prevent privilege escalation and close the administrative bootstrap gap, the following governance rules are established:

1. **Not a Super-Admin:** Platform Administrator is a bounded governance role, not an unrestricted super-admin. Platform Administrators may manage staff, team, and role governance only within the permissions explicitly defined by the architecture.
2. **No Self-Appointment:** The first Platform Administrator MUST NOT be self-appointed through any future self-service role-management UI. Ordinary administrators must never have the ability to elevate their own accounts.
3. **Controlled Bootstrap Path:** The initial/bootstrap Platform Administrator must be established through a controlled administrative bootstrap process outside ordinary self-service role assignment (e.g., initial environment provisioning or secure administrative bootstrap key).
   - *Classification:* `FUTURE GOVERNANCE DECISION / BACKEND IMPLEMENTATION`.
4. **Fail-Closed Security Posture:** Until that authorized bootstrap authority exists, the system MUST **fail closed** rather than allow an ordinary admin to escalate themselves into Platform Administrator.
5. **Subsequent Role Grants:** Subsequent Platform Administrator assignments must require explicit authorization from the existing designated governance authority according to the future backend governance implementation.

---

## 10. Cross-Team Collaboration Model

### 10.1 The Collaboration Principle
Cross-team collaboration is structured around:
$$\text{Assigned Module Access} + \text{Case-Scoped Context} + \text{Controlled Information Requests}$$

Administrators never receive permanent broad access to other modules simply because a case touches multiple domains.

### 10.2 Workflow Analysis Summary

```
                       Cross-Module Workflows
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
   Order Exception        Dispute Adjudication    Merchant & Catalog
  (Orders+Logistics)      (Disputes+Context)     (Sellers+Products)
```

1. **Workflow 1 (Order Exception):** Handled internally by Team 1 (`Orders` + `Logistics`).
2. **Workflow 2 (Dispute Claim):** Handled by Team 2 (`Disputes`), which accesses read-only contextual snapshots of order items, courier tracking proof, and seller ratings.
3. **Workflow 3 (Merchant Onboarding):** Handled internally by Team 3 (`Sellers` + `Products`).
4. **Workflow 4 (Buyer Inquiries):** Handled by Team 2 Customer Care intake.
5. **Workflow 5 (Prohibited Products):** Handled by Team 3 (`Products` delisting + `Sellers` sanction).
6. **Workflow 6 (Escrow Reconciliation):** Handled by Team 4 (`Payments / Escrow`).
7. **Workflow 7 (Handover Failure):** Handled by Team 1 (`Logistics` tracking + `Orders`).

---

## 11. Case Docket & RFI Target Architecture

### 11.1 Status Classification
- **Existing Capability:** `NOT CURRENTLY SUPPORTED` (The Express backend currently lacks composite Case Docket endpoints and RFI tables).
- **Target Status:** `PROPOSED / FUTURE BACKEND CAPABILITY` (Architectural design for post-Job 2.5 backend work).
- **Job 2.5 Rule:** **Job 2.5 MUST NOT implement fake Case Dockets in the Electron renderer.** No mock data or client-side authorization bypasses may be presented as production functionality.

### 11.2 Conceptual Case Docket Design (Future Capability)
A Case Docket is a server-assembled, read-only composite bundle providing contextual data bound to a specific case ID:
- Linked order details (items, price, buyer verification status).
- Linked fulfillment details (courier partner, tracking milestones, proof of delivery).
- Linked merchant summary (store name, trust score category, dispute history).
- Linked escrow status (payment state, held amount).

### 11.3 Conceptual RFI Pipeline (Future Capability)
When an investigation requires evidence not present in the standard docket (e.g. warehouse packaging footage or tax registration permits), the investigator submits a formal **Request for Information (RFI)** to the owning team. The owning team reviews and attaches the verified documentation.

### 11.4 Docket Audit Logging (Clarification)
Previous proposals mentioned an `admin_docket_access` table. Inspection of `schema.sql` confirms this table does **not** currently exist. It is classified as a **PROPOSED FUTURE AUDIT MECHANISM** to be implemented alongside the Case Docket backend API.

---

## 12. Messaging Boundary

### 12.1 Security Guardrail
> **CRITICAL SECURITY REQUIREMENT:** Administrative messaging is strictly a communication tool and must **NEVER** grant authorization or execute system mutations.

1. **Zero Authorization:** A chat message cannot grant access, modify permissions, or authorize financial disbursements.
2. **Separation of Channels:** Administrative messaging is conceptualized as future team channels and case-bound discussion threads.
3. **Backend Status:** `FUTURE BACKEND CAPABILITY — NOT CURRENTLY SUPPORTED`. Existing sockets in [`backend/sockets/index.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/sockets/index.cjs#L17-L26) strictly enforce buyer and seller participation. No admin chat infrastructure exists in the backend.
4. **Job 2.5 Scope:** Excluded from Job 2.5.

---

## 13. Dashboard Architecture

### 13.1 Role-Scoped Operational Command Center
The Dashboard must not serve as a disguised global platform monitor. It renders operational decks tailored to the signed-in admin's assigned team:

- **Fulfillment & Logistics:** Awaiting pickup queue, delivery exceptions, transit milestone backlog.
- **Trust & Disputes:** Open dispute queue, unreviewed evidence uploads, expiring response deadlines.
- **Merchant & Catalog:** Pending onboarding applications, flagged listings, document verification queue.
- **Finance & Escrow:** Settlement release backlog, frozen dispute balances, payout verification queue.
- **Platform Governance:** Active administrative sessions, pending staff invites, deletion grace queue.

---

## 14. Admin Team Architecture

The `Admin Team` module governs the administrative workforce:
1. **Staff Directory:** Read-only listing of active administrators, teams, roles, and contacts (accessible to all admins).
2. **Team Rostering:** Case queue balancing and shift assignments (accessible to Team Leaders for their own team).
3. **Workforce Governance:** Email-bound admin invites, role assignments, and account suspensions (restricted to Platform Administrators).

---

## 15. Audit and Accountability Model

### 15.1 Factual State of Repository Audit
- **Current Capability:** The database contains an `audit_trail` table ([`schema.sql`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/schema.sql#L447-L460)), but it is currently populated almost exclusively by [`EscrowService.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/src/services/EscrowService.cjs). Other admin actions log to localized tables (`dispute_status_logs`, `admin_seller_actions`, `order_tracking`, `verification_logs`).
- **Target Unified Audit Model:** A centralized administrative audit logging system that records:
  - Admin identity (`user_id`, email)
  - Functional team and role
  - Module and action type
  - Target resource ID and type
  - Timestamp (UTC)
  - Mandatory reason note for high-value mutations
  - Client IP address and user-agent

*Note: Claims of "cryptographic attribution", "tamper-resistant", or enterprise compliance guarantees are unsupported by existing repository code and are removed.*

---

## 16. Historical-Role Cleanup

The Phase 1 departments and specialized roles are permanently retired:
- `PRODUCT_AND_CATEGORY_MANAGEMENT` → Absorbed by **Merchant & Catalog Team**.
- `SELLER_MANAGEMENT_AND_VENDOR_RELATIONS` → Absorbed by **Merchant & Catalog Team**.
- `BUYER_SUPPORT_AND_CUSTOMER_SERVICE` → Absorbed by **Trust & Disputes Team**.
- `LOGISTICS_AND_FULFILLMENT` → Absorbed by **Fulfillment & Logistics Team**.
- `PAYMENTS_AND_FINANCE` → Absorbed by **Finance & Escrow Team**.
- `TECHNOLOGY_AND_DEVELOPMENT` → Absorbed by **Platform Governance Team**.
- `MARKETING_AND_GROWTH` & `LEGAL_AND_COMPLIANCE` → Retired from core operational scope.
- Specialized roles (`PAYMENT_SETTLEMENT_OFFICER`, `DISPUTE_RESOLUTION_SPECIALIST`, etc.) → Replaced by the 5 functional roles.

---

## 17. Backend Compatibility Matrix

| Capability / Requirement | Status | Repository Evidence | Required Future Backend Work |
|---|---|---|---|
| **Admin Identity Gate** | `CURRENT / VERIFIED` | `backend/middleware/auth.cjs` (`requireAdmin` checks `role === 'admin'`) | None. Identity gate operational. |
| **Existing requireAdmin Auth** | `CURRENT / VERIFIED` | All `/api/admin/*` routes enforce `auth` and `adminGuard` | None. Enforces admin identity. |
| **Functional Module Auth** | `NOT SUPPORTED` | `requireAdminRoles` passthrough to `requireAdmin` (`auth.cjs:205`) | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Implement `requireModuleAccess` guard. |
| **Team & Role Schema** | `PARTIALLY SUPPORTED` | `schema.sql:33` has `admin_role`, but constrained to `'ADMIN'` by migration | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Schema migration to allow functional roles and `admin_team`. |
| **Team Leader Flag** | `NOT SUPPORTED` | `schema.sql` lacks `is_team_leader` column | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Add `is_team_leader BOOLEAN` to `users`. |
| **Platform Admin Bootstrap** | `NOT SUPPORTED` | No bootstrap role gate exists | `FUTURE GOVERNANCE DECISION / BACKEND IMPLEMENTATION`: Controlled bootstrap process; fail closed. |
| **Case Docket API** | `NOT SUPPORTED` | No composite docket endpoints exist | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Create `GET /api/admin/cases/:id/docket`. |
| **Cross-Team RFI Pipeline** | `NOT SUPPORTED` | No RFI tables or routes exist | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Create `admin_information_requests` table and routes. |
| **Admin Messaging** | `NOT SUPPORTED` | `backend/sockets/index.cjs` strictly limits to buyer/seller | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Create admin socket namespace and channels. |
| **Unified Audit Logging** | `PARTIALLY SUPPORTED` | `audit_trail` exists, but only used by `EscrowService.cjs` | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Create centralized `logAdminAction` utility. |
| **Admin Invites & Codes** | `CURRENT / VERIFIED` | `admin_invites`, `admin_codes` operational in `AnalyticsService.cjs` | Update invite creation to accept functional team and role. |
| **Financial Authority Boundary**| `NOT SUPPORTED` | Order updates in `OrderService.cjs` trigger escrow releases | `PROPOSED / FUTURE BACKEND IMPLEMENTATION`: Decouple order status from automated escrow release. |

---

## 18. Electron Information Architecture Implications

### 18.1 Shell Structure
- The Electron navigation sidebar (`AdminShell.tsx`) will be updated to display modules corresponding to the five-team structure.
- Topbar will display user identity, assigned team, functional role title, and Team Leader status.
- Modules outside an admin's role are hidden from navigation. Direct navigation attempts trigger a standard Access Denied view.

### 18.2 Process Isolation & Security
- The renderer process remains untrusted. UI permission checks and disabled controls are for user experience and defense-in-depth only; backend APIs remain the sole security authority.
- The UI MUST NOT create the illusion that client-side hiding or disablement constitutes server-side security.
- All IPC channels in `shared/ipc-contracts.ts` enforce strict Zod validation.
- The authenticated JWT remains protected in main-process `safeStorage`.

---

## 19. Job 2.5 Scope and Explicit Exclusions

### 19.1 Permitted Scope for Job 2.5
1. **Shell Navigation Realignment:** Update `admin_electron/renderer/src/views/AdminShell.tsx` to reflect the 5-team Governed Model A structure.
2. **First Wave UI Implementation:** Implement client-side views and data fetching for operational modules supported by existing backend routes:
   - **Dashboard** (Operational command center foundation consuming `GET /api/admin/overview`).
   - **Orders** (Fulfillment queue consuming `GET /api/admin/orders` and operational `PATCH /api/admin/orders/:id/status`). In accordance with the **Job 2.5 Order-Team Safety Rule**, status dropdowns are restricted to non-financial operational statuses (`PROCESSING`, `SHIPPED`, `OUT_FOR_DELIVERY`, `DELIVERED`); financially consequential transitions (`COMPLETED`, `REFUNDED`) are omitted as defense-in-depth pending backend decoupling.
   - **Disputes** (Dispute investigation consuming `GET /api/admin/disputes` and `PATCH /api/admin/disputes/:id`).
   - **Users** (User directory consuming `GET /api/admin/users` and `PATCH /api/admin/users/:id/verify`).
3. **IPC Contract Extensions:** Add typed request/response contracts in `shared/ipc-contracts.ts` for wave-1 modules.
4. **Main-Process API Client Methods:** Add typed methods in `admin_electron/main/apiClient.ts` consuming existing backend routes.

### 19.2 Explicit Exclusions (Guardrails for Job 2.5)
1. **NO Production Backend Changes:** Do not modify Express routes, controllers, services, or middleware.
2. **NO Database Migrations:** Do not alter PostgreSQL schema or constraints.
3. **NO Exposure of Financially Consequential Order Transitions:** Because Job 2.5 cannot modify backend authorization, it must not expose `COMPLETED` or `REFUNDED` in the Order Team workflow, nor pretend that backend authorization has already been decoupled.
4. **NO Fake Case Dockets:** Do not create mock docket APIs or fake cross-team data in the renderer.
5. **NO Fake Admin Messaging:** Do not implement mock chat or unauthorized communication channels.
6. **NO Weakening of Authentication:** Preserve the verified Job 2.4 login, session, and safeStorage foundation.
7. **NO Modification of Buyer/Seller OTP:** Portal OTP flows remain untouched.
8. **NO Changes to Python Admin:** `admin_system/admin_app.py` remains completely untouched.

---

## 20. Risks and Open Decisions

### 20.1 Identified Architecture Risks
1. **Order Status Escrow Side-Effects:** Because `OrderService.cjs` currently executes escrow releases when orders transition to `COMPLETED` or `HANDOVER_VERIFIED`, Order administrators using `PATCH /api/admin/orders/:id/status` can cause financial disbursements.
   - *Mitigation for Job 2.5:* Apply the **Job 2.5 Order-Team Safety Rule**: restrict the Order UI status dropdown strictly to non-financial operational statuses (`PROCESSING`, `SHIPPED`, `OUT_FOR_DELIVERY`, `DELIVERED`). Transitions carrying escrow side-effects are omitted as defense-in-depth pending backend authorization decoupling.

### 20.2 Open Architectural Decisions
1. **Platform Administrator Bootstrap Mechanism:** Establishing the controlled mechanism (outside the UI) for designating the initial Platform Administrator is classified as `FUTURE GOVERNANCE DECISION / BACKEND IMPLEMENTATION`. The system must fail closed until this authority exists.
2. **Financial Escalation Thresholds:** Exact numeric thresholds for dual-authorization require explicit project-owner approval.
3. **Team Assignment Schema Representation:** Deciding whether functional team assignment is stored as an `admin_team` column on `users` or in a dedicated `admin_team_memberships` table is deferred to the future backend migration task.

---

## 21. Final Recommended Architecture

| Architectural Area | Decision | Core Rationale | Current Evidence | Future Requirement |
|---|---|---|---|---|
| **Admin Identity** | Preserve `users.role = 'admin'` | Clear, verified authentication boundary | `backend/middleware/auth.cjs` | None |
| **Admin Authentication** | Direct Login (No OTP) | Controlled desktop environment; closed Job 2.4 contract | `admin_electron/main/ipcHandlers.ts` | None |
| **Team Structure** | 5 Functional Teams | Optimal workflow cohesion and duty segregation | Workflow analysis (§5) | `admin_team` schema migration |
| **Orders Module** | KEEP (Fulfillment Anchor) | Core transactional record of the marketplace; Job 2.5 Safety Rule applied | `order.routes.cjs` | Decouple escrow side-effects |
| **Disputes Module** | KEEP / ENHANCE | Essential trust pillar; needs full adjudication in desktop | `dispute.routes.cjs` | Wire resolve routes to Electron |
| **Users Module** | MODIFY (Identity Lifecycle) | Separated from commercial merchant auditing | `schema.sql:22` | Refined filter endpoints |
| **Sellers Module** | KEEP (Merchant Anchor) | Curated marketplace requires deep KYB inspection | `verification.routes.cjs` | Document streaming in Electron |
| **Products Module** | KEEP (Catalog Anchor) | Essential catalog hygiene and compliance | `analytics.routes.cjs` | Moderation UI in Electron |
| **Logistics Module** | KEEP (Fulfillment Anchor) | Physical dispatch and tracking oversight | `OrderService.cjs` | Label PDF handling in Electron |
| **Payments Module** | KEEP / EXPAND | Consolidates web Escrow Center into desktop | `escrow.routes.cjs` | Escrow ledger UI in Electron |
| **Buyer Support** | MERGE into Team 2 | Intake pipeline leading to disputes | `AnalyticsController.cjs` | Unified customer care intake |
| **Admin Team** | KEEP (Governance Anchor) | Workforce directory, invites, and audit logging | `analytics.routes.cjs` | Team rostering UI in Electron |
| **Team Leaders** | Designated Supervisor (MANAGE) | Bounded by team modules; not full admin | Team Leader analysis (§8) | `is_team_leader` schema flag |
| **Platform Administrator**| Governance Specialist (Fail-Closed) | Manages staff access and user security; cannot self-appoint | Governance analysis (§9) | Controlled bootstrap implementation |
| **Cross-Team Access** | Case Dockets & RFIs | Scoped, read-only context without broad write access | Collaboration analysis (§10–§11)| Backend Case Docket endpoint |
| **Messaging** | Communication Only | Chat never grants authorization or mutates data | Socket inspection (§12) | Future admin socket namespace |
| **Audit Logging** | Centralized Attribution | Attribute every mutation to admin, team, role, and reason | `schema.sql:447` | Centralized `logAdminAction` |

---

## 22. Acceptance Criteria Checklist

- [x] Repository was inspected before architectural conclusions were made.
- [x] Admin identity boundary `users.role = 'admin'` is preserved.
- [x] Incorrect Admin OTP requirement is removed; verified Job 2.4 direct login contract is preserved.
- [x] Case Dockets are classified as a proposed future capability, not faked in Job 2.5.
- [x] Operational Order authority is strictly separated from financial escrow authority.
- [x] Job 2.5 Order-Team Safety Rule is explicitly defined (financially consequential transitions omitted as defense-in-depth, not presented as backend authorization).
- [x] Platform Administrator bootstrap and privilege-escalation gap is closed (cannot self-appoint; fails closed).
- [x] Arbitrary financial thresholds (₱20k / ₱50k) are removed as policy and labeled as proposed.
- [x] Capabilities are clearly classified as `CURRENT / VERIFIED`, `PARTIALLY SUPPORTED`, `PROPOSED`, `FUTURE IMPLEMENTATION`, or `UNKNOWN`.
- [x] Platform Administrator is explicitly defined as a scoped governance role, not an unrestricted super-admin.
- [x] Team Leader authority is defined as bounded by team modules (Team Leader ≠ Full Admin).
- [x] Recommended 5-team model is justified using workflow cohesion and duty segregation.
- [x] Orders and Admin Team are preserved as first-class modules (`KEEP`).
- [x] Cross-team collaboration is established as case-scoped, not permanent broad access.
- [x] Messaging is strictly separated from authorization (chat cannot grant permissions).
- [x] Dashboard access is defined as role/team scoped.
- [x] Permission tiers `VIEW`, `OPERATE`, `MANAGE` are defined without overriding security bounds.
- [x] Unsupported audit claims (cryptographic/tamper-resistant/SOX) are removed.
- [x] Backend compatibility matrix correctly reflects actual repository state.
- [x] Job 2.5 scope and explicit exclusions are bounded.
- [x] Python Admin reference application is left completely untouched.
- [x] `docs/TrustNest_Admin_Module_Role_Architecture.md` is updated and internally consistent.
