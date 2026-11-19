# HET Portal — Technical Architecture

> **Brand identity:** The current product brand is HET Portal, renamed from TrustNest in the active user-facing workflows. TrustNest remains the historical/repository identity and is intentionally retained in technical namespaces, domains, package names, database identifiers, email domains, and legacy compatibility paths until separately migrated.

## 2026-11-19 — Canonical current-state reconciliation

This document now records the repository state through the current `main` checkout (`c3c191e`, 2026-11-07) and the dated local verification records supplied for this reconciliation. The active user-facing product identity is **HET Portal**, formerly **TrustNest**; this is a brand-layer change, not evidence that the technical TrustNest namespaces or hosted deployment identifiers were migrated. The active Admin policy has five operational teams: Trust, Safety & Resolution; Marketplace & Catalog; Store Hub & Account Operations; Finance & Escrow; and Platform Governance. `FULFILLMENT_AND_LOGISTICS` is retained only as a historical identity after its operational modules and case access were retired. Case Dockets/RFIs currently include SHAO participation in the local source, while Platform Governance remains outside the cases module.

Delivery Jobs 2.12–2.19 establish and locally verify the Delivery foundation, task/assignment/attempt lifecycle, idempotency/fencing, evidence, assigned-actor completion, Order State boundary, retry, integration/security controls, and final recovered-delivery path. This is local/disposable-PostgreSQL evidence only: the five runtime gates remain closed in the verified local runtime, and hosted/production gate state, provider execution, retention workers, and private cloud storage remain unverified or unavailable.

Store Hub Stage 4 and Stage 5 are local implementation passes; Stage 6 account migration and legacy retirement remain blocked by recovery, identity reconciliation, cohort authorization, approvals, and hosted evidence. The Admin registration Corrected(5) document remains an implementation plan, not an as-built enrollment implementation. These distinctions are preserved throughout this document.

The current payment-provider boundary is also explicit: Xendit is the provider for new card checkout and the supported GCash/Maya flows; Stripe is retained only for previously created PaymentIntents and legacy webhook reconciliation. This is a repository-level contract and does not prove hosted provider configuration or production traffic behavior.

## 2026-10-15 — Store Hub delivery readiness reconciliation
The local readiness contract now recognizes the schema-generated `delivery_attempts_task_id_attempt_number_key` constraint and checks trigger operation/timing bits independently from `pg_get_triggerdef` event ordering. On reusable local `trustnest_test`, delivery management (189/189), execution (189/189), and evidence (253/253) pass. A fresh isolated PostgreSQL/API rehearsal passed seller confirmation, seller delivery start/task creation, assignment activation, worker acceptance, and worker start; the database was dropped afterward. All five Delivery runtime gates remain CLOSED; successful completion remains blocked by `DELIVERY_COMPLETION`.
The maintained Job 2.14 verification command now delegates to scripts/verify-seller-delivery-handoff.cjs, which provisions and drops a fresh local schema database and exercises seller-owned task creation and worker assignment without the retired admin logistics team.
**Document Version:** 1.10.0
> **Created:** 2025-06-12
> **Last Updated:** 2026-11-19
> **Companion Document:** `PROJECT_OVERVIEW.md`

**Current seller-owned order delivery implementation (2026-10-15):** The current backend exposes seller order listing, confirmation, and delivery initiation under `/api/seller/orders`; the initiation transition and delivery task creation share one transaction and validate the active business owns the order. Only `CONFIRMED` and `PROCESSING` orders with exactly one business can begin handoff. Seller assignment and worker execution/evidence remain on the existing delivery APIs, surfaced from the Seller Orders page. Admin Orders, Logistics, admin order status/logistics mutations, and admin delivery-evidence reads were removed alongside the Fulfillment & Logistics team policy. The retirement migration was applied to local `trustnest_test` after a verified preflight and backup: four active F&L assignments were revoked, five consumed/revoked enrollment records were preserved, and no F&L RFI or attachment records existed. Hosted database state is not verified by the local rehearsal. Store Hub readiness gates remain closed unless independently opened by existing readiness policy. Older entries below describe historical architecture and are superseded where they conflict with this current-state note.

**Admin Authentication and Startup Schema Coverage Correction (2026-10-08):** Restored the intended admin email/password compatibility path so existing admin accounts can receive an immediate admin session through the buyer portal without OTP, while the dedicated employee-ID admin portal remains unchanged. The service still enforces the existing seller and Store Hub portal restrictions before this branch. The fail-closed startup coverage inventory now checks only the operational `admin_seller_actions` table and its index; the retired `admin_invites` and `admin_codes` tables and role checks are intentionally excluded, matching the current runtime apply chain and preventing CI startup verification from rejecting a compliant database.

**Cross-Portal Authentication & Store Hub Buyer Isolation Fix (2026-10-06):** Closed the critical cross-portal authorization vulnerability where a Store Hub Manager/Seller/Delivery session that manually changed its URL from `/manager` to `/` was rendered as a Buyer Portal session (profile showing `Role: buyer`). Root cause: a business Manager registers a business from an existing TrustNest account, so `users.role` retains its original `buyer` value while portal ownership lives in `business_memberships` / `delivery_worker_memberships`; the frontend `Layout.getAuthenticatedUserPortal()` ignored `storeHubContext` and defaulted every non-seller/admin role to `buyer`, and backend `requireBuyerAccount` was a pure `users.role` permission check with no relationship check. (1) **Backend enforcement:** `auth` now resolves `req.hasStoreHubRelationship` per request from both Store Hub relationship tables (fail-safe to the `storeHub` JWT claim if the probe fails), `requireBuyerAccount` rejects Store Hub identities with HTTP 403 `STORE_HUB_ACCOUNT_BLOCKED`, the `requireRoles('buyer')` branch skips them, and `/api/feedback` gained the previously missing `requireBuyerAccount` gate. (2) **Frontend guards:** `Layout`, `ProtectedLayout`, and `BuyerProtectedLayout` redirect any `storeHubContext` session to `/manager`, `/seller/dashboard`, or `/delivery`; `authSession.getUserPortal` / `getPortalHome` / `isBuyerUser` are Store Hub-aware; `ProfilePage` self-redirects and labels the Account Snapshot `Manager/Seller/Delivery Worker (Store Hub)` instead of the raw role column; cart, product-detail, product-card, buyer-seller-transition, and login call sites pass `storeHubContext`. (3) **No schema changes** — relationship checks are read-only, existing accounts/memberships are untouched, and legitimate Buyer registration/login/`/` browsing remain unaffected. Verified by 14 new backend authorization tests (`src/test/unit/storeHubBuyerPortalIsolation.test.js`) and 10 new cross-portal integration tests (SH-1–SH-10 in `src/test/integration/crossPortalAuth.test.jsx`); full suite passes at 58 files / 548 tests including live PostgreSQL integration, and `npm run lint` is clean.

**Store Hub Business Registration — Complete 5-Step Portal Implementation (2026-10-05):** Corrected the Store Hub Business Registration portal (`StoreHubBusinessRegistrationPage.jsx`) to represent the complete 5-step business registration journey under the revised Store Hub authority model. (1) **Eliminated duplicate login / buyer redirect:** Replaced the misleading sign-in-first / create-account gateway cards with the true Step 1: Account Setup embedded directly within the Business Shop Registration page. Applicants are not redirected to generic Buyer Registration (`/register`) or asked to become Sellers. (2) **Unified 5-Step Stepper & Flow:** Implemented the full five-step progression: Step 1 Account Setup (first/middle/last name, normalized email, phone, password security rules, and OTP/email verification), Step 2 Business Identity (store/brand name, legal business name, entity type, fixed Davao City/Philippines address), Step 3 Ownership & Authorization (legal Owner vs. operational initial Manager distinction, beneficial owners), Step 4 Verification & Compliance (government ID, business registration, TIN, proof of address, private document uploads, and review states: NOT_STARTED → SUBMITTED → UNDER_REVIEW → VERIFIED), and Step 5 Payout Setup & Submission (bank account details, server-enforced PHP currency with no currency selector, Manager payout destination administration, and legal review acknowledgment). (3) **Initial Manager Binding & Pending State:** Atomically binds the registrant as the business's sole initial `MANAGER` while placing the business in `PENDING` legal verification (`SETUP_ONLY`), locking operational selling and delivery workforce capabilities until review approval. (4) **Theme & Accessibility:** Full high-contrast hierarchy in both dark mode and light mode across headings, inputs, helper text, labels, steppers, and alert banners, with responsive mobile/tablet layout.

**Store Hub Business Registration — Auth Deduplication & Dark Mode Fix (2026-10-05):** Corrected two verified problems in the Store Hub Business Registration portal. (1) **Duplicate authentication UI:** The `SignedOutAuthView` component was a full two-tab (Sign In / Create Account) authentication portal embedded inside `StoreHubBusinessRegistrationPage`, making it appear as a second login portal. This was replaced with `SignInRequired` — a lightweight notice card that explains the requirement and redirects to `/store-hub/login` via `navigate('/store-hub/login', { state: { from: '/store-hub/register-business' } })`, preserving the return destination. `StoreHubLoginPage.continueToInterface` was patched to honour `/store-hub/register-business` as a valid return path regardless of the user's portal interface, so successful login returns the applicant directly to the registration form. The `OtpVerificationModal` import and `OTP_EXPIRES_IN_SECONDS` constant were removed from the registration page as they are no longer needed there. (2) **Dark mode contrast/accessibility:** Multiple foreground colours were below readable contrast on the dark page background. Labels upgraded from `#cbd5e1` → `#e2e8f0`; hint text from `#64748b` → `#94a3b8`; section subtitles from `#64748b` → `#94a3b8`; acknowledgment text from `#94a3b8` → `#cbd5e1`; success-card metadata labels from `#64748b` → `#94a3b8`; user email in success card from `#94a3b8` → `#cbd5e1`; SETUP_ONLY badge text from `#64748b` → `#94a3b8`; loading spinner text from `#64748b` → `#94a3b8`; input border opacity increased (0.15→0.22) and background opacity increased (0.07→0.10) for clearer field definition. All 17 tests pass (7 new + 10 regression). ESLint clean, production build verified.

**Store Hub Alpha readiness gate (2026-10-04):** Added a read-only `StoreHubReadiness` checker and route-level fail-closed gates for Store Hub registration, workforce, catalog, payout, and compatibility Seller read/write flows. The gate keeps legacy traffic on the prior flow while requiring Store Hub requests to pass explicit dependency-group checks, with safe allow-listed logging and a generic `FEATURE_NOT_READY` response. This is a local repository guard and test addition; it does not authorize hosted schema changes or production deployment readiness.

**Store Hub Alpha payout interface (2026-10-01):** The Manager and Seller UIs consume the existing server-authorized Store Hub payout API. Seller requests a change; Manager reviews and submits a replacement only after approval; Admin/Finance retains destination verification. The UI displays the masked account suffix only and does not add escrow or transfer authority. This interface increment was locally tested and built; it is not evidence of hosted API/schema parity or payout-provider behavior. See `Delivery/Store_Hub_Alpha_Payout_Workflow_UI_Report.md`.

**Merge conflict resolution (2026-09-24):** The five Job 2.11 implementation-plan and specification documents were reconciled from the merge state using their existing working-tree content; all conflict markers were absent and all five paths are staged as resolved. No runtime architecture or implementation behavior was changed.

**2026-10-17 local change note:** Buyer confirmation and QR handover verification now move non-COD orders to `HANDOVER_VERIFIED` without releasing money. The 72-hour job moves eligible delivered non-COD orders into the Finance review queue; Finance & Escrow is the sole release flow and moves an order to `COMPLETED` after all escrow payments are released. COD completes after buyer receipt confirmation without escrow. These are local source changes only; they have not been deployed or validated against hosted state.

**2026-10-18 local dispute-coordination change:** Case Dockets & RFIs now include Trust, Safety & Resolution (TSR), Marketplace & Catalog (MC), Store Hub & Account Operations (SHAO), and Finance & Escrow (FE). A buyer dispute continues to freeze escrow in the dispute-opening transaction; while any escrow freeze remains active, its persisted `escrow_review_timers` record preserves remaining seconds and pauses the review clock. Unfreezing the final freeze resumes that remainder. The 72-hour job only transitions an eligible delivered order into `HANDOVER_VERIFIED`/Finance review; it never releases funds. MC product flags require a valid linked dispute and are projected into that dispute docket. A live TSR-to-SHAO RFI referral grants SHAO participation; only a SHAO Team Leader can suspend/reactivate the single unambiguous business represented by the dispute order, with reason and an explicit contact outcome (`NO_RESPONSE`, `IGNORED`, or `ISSUE_RESOLVED`) written to `audit_trail`. Manager contacts are projected only to SHAO while the TSR referral is active. Suspending a business also excludes its products from public listing, detail, and checkout queries. This local code includes additive migrations `20261018_enable_shao_case_dockets.sql`, `20261018_product_flag_dispute_context.sql`, and `20261018_escrow_review_timer_pause_resume.sql`; they have not been applied to any database, and the feature is not deployed or hosted-verified. External manager contact delivery is manual; the status action does not send email/SMS.

**Job 2.9 architecture audit (2026-09-22):** The repository’s current live implementation includes order fulfillment metadata, buyer QR-based handover verification, and escrow release logic, but it does not include a seller-owned delivery workforce identity, assignment model, authorization boundary, or dedicated portal. The new audit report captures the repo-grounded distinction between implemented logistics infrastructure and the missing delivery-actor architecture.

**Job 2.9.1 boundary investigation (2026-09-22):** The repository investigation report records the verified split between seller membership, admin logistics, buyer handover, order tracking, and escrow. It classifies seller-owned delivery assignment, delivery identity, delivery-specific authorization, and delivery client functionality as missing, and records documentation drift without rewriting historical statements.

**Job 2.10 Delivery Actor architecture (2026-09-22):** The decision record establishes a hybrid target architecture: internal workers use seller identity plus business membership and a separately governed delivery capability/profile; external couriers use a distinct provider subject boundary. Explicit business-owned order assignments, a separate delivery-task lifecycle, assignment-scoped privacy projection, dedicated delivery commands, and correlated operational/security audit are required. Buyer-bound QR verification, Governed Model A admin authorization, existing tracking boundaries, and escrow authority remain separate. Implementation is deferred until the listed preconditions and open decisions are resolved.

**Job 2.10 correction/reconciliation (2026-09-22):** The corrected decision record closes the internal identity rule: internal Delivery Actors must be authenticated seller users with active seller membership. It separates Delivery Capability authorization from optional Delivery Profile metadata, separates assignment allocation state from delivery-task execution state, assigns the controlled synchronous `DELIVERED` transition to the Order State Service, distinguishes provider relationships from seller membership, and places admin intervention within the existing Governed Model A `FULFILLMENT_AND_LOGISTICS` orders/logistics boundary. Remaining items are classified as implementation details or deferred capabilities rather than alternate core architecture.

**Job 2.10 refinement/final reconciliation (2026-09-22):** The refined record normalizes internal Delivery Capability versus external Provider Relationship/Provider Authorization terminology, defines one Delivery Task per delivery obligation by default with historical/successor assignments attached to the same task, explicitly permits retry from `FAILED` without task destruction, distinguishes assignment revocation from task failure/cancellation, clarifies that Owner/Manager capability-management mapping follows existing seller authorization policy, and preserves the synchronous Delivery Service to Order State Service `DELIVERED` boundary. The record is marked ready for Job 2.10 completion verification.

**Job 2.11 refined implementation specification (2026-09-22):** The refined design canonicalizes the Task -> Assignment -> Order -> Attempt/idempotency/audit lock order, makes attempts immutable finalized outcomes with task-start audit events, makes capability revocation terminal while allowing only suspended restoration, removes redundant task/current-assignment and successor pointers, separates seller APIs from the governed admin intervention route, removes unsupported accept-on-behalf authority, and gates delivery-originated `DELIVERED` and multi-seller task creation fail-closed pending repository-backed policy decisions. No implementation is claimed.

**Job 2.11 final implementation specification reconciliation (2026-09-22):** The final specification assigns delivery-command idempotency solely to Delivery Service, assigns order locking/version/transition and approved `order_tracking` solely to Order State Service, makes `/api/delivery/tasks/:id/complete` the only successful completion path, defines `/outcome` for finalized non-success outcomes, makes `DELIVERY_ATTEMPTED` transactional-only, defines the new `delivery_command_idempotency` persistence model, and preserves explicit fail-closed completion and multi-seller gates. The report is ready for Job 2.11 Completion Verification; no implementation is claimed.

**Job 2.11 final specification reconciliation (2026-09-22):** The final reconciled report narrows idempotency to authenticated subject + command type + key with fingerprint reuse detection and explicit `PROCESSING` conflict behavior; separates `ASSIGNED` assignment-response authorization from `ACCEPTED` task execution; defines one internal fulfillment-transition-to-Delivery-Service task creation path; preserves Job 2.10 `DELIVERY_ATTEMPTED` as a lifecycle concept with transactional implementation representation; and replaces abstract provider/profile subject references with concrete foreign-key/XOR persistence. The report is ready for Completion Verification; no implementation is claimed.

**Job 2.11 Final Reconciliation Packages 1–4 (2026-09-22):** The final specification establishes five authoritative idempotency phases: gate validation, committed actor-subject reservation before domain locks, reservation visibility, domain mutation, and finalization; defines fenced stale recovery and `SUCCEEDED`/`FAILED_RETRYABLE`/`FAILED_FINAL` replay behavior; keeps internal task creation on server-derived `(business_id, obligation_key)` uniqueness without a `SYSTEM/FULFILLMENT` actor; preserves same-transaction Order State Service/application-boundary orchestration into Delivery Service without a domain cycle; synchronizes terminal tasks and assignments, prevents assignment branching, and fails closed on capability/provider mismatch; and defines assignment discovery, profile/provider provisioning ownership, execution versus management outcomes, cancellation authority, and API boundaries. No implementation is claimed and Job 2.10 remains unchanged.

**Job 2.11 Final Four Remaining Issues Closure (2026-09-23):** The final reconciled specification removes the stale post-lock reservation wording, separates the fingerprint hash from bounded persisted replay command data, defines owner-token/version/lease/updated-time recovery fields and safe stale-claim behavior, makes one application transition boundary the sole cross-domain orchestrator for task creation and completion, and enforces one execution-authorized `ACCEPTED` assignment per task through database uniqueness plus locked transition validation. The four-state closure evidence records cross-section reconciliation and adversarial verification. No implementation is claimed and Job 2.10 remains unchanged.

**Job 2.11 Final Two-Blocker Reconciliation (2026-09-23):** The final specification freezes the five-phase idempotency reservation/recovery contract, including committed pre-lock visibility, owner fencing, bounded persisted replay data, deterministic failure states, and atomic domain-mutation finalization. It also freezes the application transition boundary as the sole transaction owner coordinating sibling Order State Service and Delivery Service calls for task creation and completion, with no nested partial commits, direct service cycle, alternate task factory, or weakened pre-task lock exception. Contradiction-focused four-state evidence is recorded. No implementation is claimed and Job 2.10 remains unchanged.

**Job 2.11 Idempotency Replay/Fencing Refinement (2026-09-23):** The final specification now resolves finalized idempotency records before volatile task/assignment/order state and version validation, while preserving current validation for new reservations. It defines persisted bounded replay command data separately from the reuse-detection fingerprint and requires finalization ownership to match `PROCESSING`, `reservation_version`, and `reservation_owner_token_hash`; stale recovery changes ownership atomically, and a failed ownership check rolls back the domain mutation. No implementation is claimed and Job 2.10 remains unchanged.

**Job 2.11 third `DELIVERED` writer reconciliation (2026-09-23):** Repository inspection confirmed three production writers: the admin order-status route, seller-wins dispute resolution, and the active admin dispute-status PATCH route. The third writer is classified as a Governed Model A dispute/administrative legacy correction, not delivery completion. All three require a taskless boundary, bounded reason, administrative/dispute attribution, and audit before runtime delivery gates open. Phase 0 inventory passes; `/api/delivery/tasks/:id/complete` and all delivery runtime gates remain closed, and no implementation is claimed.

**Governed Model A Authorization Architecture (2026-09-16):** Fully operationalized Governed Model A via `scripts/migrations/20260915_admin_assignments.sql` and `backend/middleware/auth.cjs`. Administrative identity (`users.role = 'admin'`) is governed by the `admin_assignments` table binding users to one of 5 functional teams (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) and 3 functional roles (`TEAM_MEMBER`, `TEAM_LEADER`, `PLATFORM_ADMINISTRATOR`). Five concurrent validation layers ensure every operational action satisfies authentication, active assignment, canonical policy, valid module scope, and explicit permission. Database constraints `idx_one_active_per_admin` (INV-A) and `idx_one_active_team_leader_per_team` (INV-M) enforce single active assignment and single Team Leader per team.

**Admin Electron Desktop Client & Wave-1 Modules (2026-09-13 to 2026-09-16):** The legacy Python/Tkinter client is superseded by `admin_electron/` (Electron 34 + React 18 + TypeScript + Vite). Tokens are encrypted in the main process via `safeStorage` (Windows DPAPI / macOS Keychain) with a zero-token renderer boundary. Implemented Wave-1 modules: Dashboard (`DashboardView.tsx`), Orders (`OrdersView.tsx` with the Job 2.5 Order-Team Safety Rule prohibiting financial mutations from operational orders), Disputes (`DisputesView.tsx`), Users (`UsersView.tsx`), and the `AssignmentRequiredView.tsx` activation gate with dynamic navigation filtering in `AdminShell.tsx`.

**Seller document-upload surface correction (2026-09-18):** Seller onboarding document-upload cards use `--md-surface` for their background and `--md-border` for their border. They therefore render as dark surfaces in dark mode and white surfaces in light mode without fixed Tailwind theme utilities overriding the active website theme.

**Seller document-upload border update (2026-09-18):** Seller onboarding document-upload cards use the shared `--md-border` theme token instead of a hard-coded light border utility, keeping their borders synchronized with light and dark seller portal backgrounds.

**Seller onboarding border theme update (2026-09-18):** Seller onboarding progress bars use the `--seller-onboarding-step-border` token. Light mode defaults to a white border, while the dark seller theme sets a dark slate border so the border changes with the active background theme.

**Location sharing resilience (2026-09-16):** `GET /api/location/reverse-geocode` tries the configured BigDataCloud provider and independently falls back to OpenStreetMap Nominatim with a descriptive user agent. The response normalizes city, region, country, postal code, locality, and street address fields for checkout and profile autofill; profile address forms now apply both street and ZIP values. Checkout preserves geolocation coordinates and the embedded live map even when both geocoders are temporarily unavailable.

**Legacy email-verification consistency repair (2026-09-17):** The seller onboarding gate and activation sync now treat a persisted `email_verification_status = 'VERIFIED'` as valid verification evidence even when `email_verified_at` is still null from a legacy or partially upgraded row. This prevents a status/timestamp drift from blocking onboarding or seller activation while preserving the strict fail-closed behavior for truly unverified accounts.

**Admin Electron IPC contract update (2026-09-16):** The registration, safe-order-status, and safe-dispute-status enum schemas in `admin_electron/shared/ipc-contracts.ts` use Zod 4's `error` option instead of the removed `errorMap` option. Existing validation messages and the mutation allowlists are unchanged.

**Governed Case Dockets & RFIs (Job 2.8, 2026-09-21):** Added `case_access_grants`, `case_rfis`, and `case_rfi_attachments` through the idempotent `scripts/migrations/20260921_job28_collaboration.sql` migration. `backend/src/routes/collaboration.routes.cjs` registers exactly 18 routes through the established `auth -> requireActiveAssignment -> requireModuleAccess('cases') -> requirePermissionCheck(...)` pipeline. `CollaborationService` performs case qualification, read-only/minimized docket projection, 14-day maximum grant issuance/revocation, participant-scoped RFI transitions, endpoint-derived attachment phases, magic-byte/10 MB/five-file validation, and private storage streaming. Electron exposes only typed collaboration channels; storage keys, signed URLs, JWTs, and generic request capabilities remain outside the renderer boundary. Disposable verification passed 46/46 assertions; external storage/provider behavior is not verified locally.

**Historical collaboration scope (2026-10-17):** Case Dockets & RFIs were available only to Trust, Safety & Resolution, Marketplace & Catalog, and Finance & Escrow. The 2026-10-18 local change above supersedes that team-scope statement by restoring operational participation for Store Hub & Account Operations. Platform Governance remains outside this operational module; case types are unchanged.

**Local test infrastructure update (2026-09-16):** The disposable PostgreSQL service in `docker-compose.test.yml` publishes container port `5432` on host port `15432`. The previous host port `55432` falls within a Windows excluded port range on the development machine. Local `TEST_DATABASE_URL` defaults and test helpers use the new port; the test runner also normalizes a stale local `55432` override, while CI continues to connect to PostgreSQL on its service-network port `5432`.

**ERD workflow review (2026-09-14):** Section 3 updated from `schema.sql` plus spec review of all merged changes since 2026-09-13. §3.1 Core marketplace ERD now reflects the full `trusted_devices` column set (`portal`, `last_used_at`) and the complete `notifications` shape. A new §3.4 Auth Session ERD captures the as-built OTP session model across all five purposes (`login_2fa`, `registration`, `google_registration`, `google_login_2fa`, `password_reset`), the trusted-device bypass flow (Google OAuth round-trip via Redis state), and the `POST /api/auth/save-device` endpoint added by the Google save-device spec. §8.2 Google OAuth 2.0 Flow is updated to show the OTP gate for existing users, the trusted-device short-circuit, and the save-device prompt. New §8.4 documents the full OTP Authentication Flow with all purpose variants.

**ERD workflow review (2026-09-16):** Section 3 updated from `schema.sql` and migration `20260915_admin_assignments.sql`. Governed Model A assignment (`admin_assignments`) is now migrated and fully operational as-built, including partial unique indexes for single active assignment (INV-A) and single Team Leader per team (INV-M), as well as target and provenance columns on `admin_invites` and `admin_codes`.

**Seller onboarding theme correction (2026-09-06):** Ownership radio labels now use the seller material theme's primary text token, keeping Yes and No dark in light mode and readable light in dark mode.

**Seller onboarding sequence enforcement (2026-09-06):** Step access now uses per-step completion statuses rather than reached-step position alone. The frontend redirects direct future-step URLs and disables future stepper entries; the onboarding service rejects Step 3, 4, or 5 saves until the preceding step status is complete enough to proceed. Regression coverage exists for both UI navigation and backend save attempts.

**Product media normalization (2026-09-06):** Product responses normalize legacy image strings and JSON-encoded image arrays into a deduplicated array of non-empty URLs. Buyer cards use the first normalized image and display the existing initial placeholder only when media is absent or fails to load. Regression coverage exists in `backend/src/services/__tests__/ProductService.images.test.cjs`.

---

## Table of Contents

1. [System Architecture Overview](#1-system-architecture-overview)
2. [Data Flow & Architecture Diagram](#2-data-flow--architecture-diagram)
3. [Database ER Diagram](#3-database-er-diagram)
4. [Key Components](#4-key-components)
5. [Frontend Architecture](#5-frontend-architecture)
6. [Backend Architecture](#6-backend-architecture)
7. [Database Schema](#7-database-schema)
8. [Authentication & Authorization](#8-authentication--authorization)
9. [Real-Time Communication (Socket.IO)](#9-real-time-communication-socketio)
10. [Payment & Escrow System](#10-payment--escrow-system)
11. [File Upload Architecture](#11-file-upload-architecture)
13. [Admin System Architecture](#13-admin-system-architecture)
14. [Chatbot Architecture](#14-chatbot-architecture)
15. [Background Jobs](#15-background-jobs)
16. [Caching Strategy (Redis)](#16-caching-strategy-redis)
17. [API Contract Reference](#17-api-contract-reference)
18. [Security Architecture](#18-security-architecture)
19. [Testing Architecture](#19-testing-architecture)
20. [Deployment Architecture](#20-deployment-architecture)
21. [Environment Variables Reference](#21-environment-variables-reference)
22. [Known Technical Debt](#22-known-technical-debt)

---

**About page theme correction (2026-08-31):** The `/about` page now forces the dark-panel heading and eyebrow copy to stay white regardless of the site’s theme state, and the orange/gold CTA accent has been replaced with an off-white white-smoke palette so the TrustNest branding remains neutral in the public storefront.

**Password reset fail-closed fix (2026-08-31):** The safety gate for password-reset email delivery now defaults to `console` mode rather than `disabled`, which prevents valid registered users from being rejected when the app is running without a configured Alpha allowlist. This preserves the secure fail-closed policy for production while avoiding the misleading “Failed to process password reset request” message in local development and safe testing environments.

**Development API proxy correction (2026-08-31):** Vite now uses the shared `VITE_API_PROXY_TARGET` value for both `/api` and Socket.IO development proxy traffic. It defaults to `http://localhost:4000`, while local test servers on another port, such as `4010`, can be selected without changing frontend code.

**About page implementation (2026-08-29):** A dedicated `/about` route now renders a TrustNest mission-first About page with trust pillars, seller/buyer protection messaging, and CTA sections aligned to the public marketplace branding. The buyer navbar routes the “About us” item to this dedicated page instead of the home-page anchor.

**Davao shop directory dark-theme update (2026-08-29):** The `/stores` route now uses dark-mode-safe surfaces for its map and stat cards, with white foreground text in dark mode. The empty Featured picks section was removed so the storefront remains visually clean in both themes.

**Davao shop directory update (2026-08-29):** A dedicated `/stores` route now exposes a Davao City storefront search experience. The public listing stays restricted to TrustNest-verified sellers only, with a real city map, and it intentionally remains empty until approved seller addresses are confirmed. This prevents fake or unregistered shops from being displayed while preserving the future verified-shop flow.

**Buyer navigation update (2026-08-29):** The shared marketplace navbar now labels the catalog entry as “Stores” and points it to `/products`; the former “How it works” entry is now “About us” and points to the homepage’s `#why-trustnest` information section.

**OAuth navigation correction (2026-08-29):** `LoginPage` now registers all hooks before conditional loading/auth redirects. This preserves React hook order when the auth provider finishes bootstrapping after a Google OAuth cancellation or browser back navigation, preventing the login portal from becoming an empty `#root`. The transition is covered by `src/test/unit/loginPage.test.jsx`.

**Public auth UI update (2026-08-29):** The buyer login page now uses the simplified title “Sign In,” includes a minimal segmented control for customer and seller sign-in options, removes the announcement bar from the shell, and changes the TrustNest logo pulsing highlight from gold to blue. This keeps the buyer entry flow focused while preserving the seller portal route switch.

**Theme architecture update (2026-08-28):** Seller theme state remains event/state based in `src/context/ThemeContext.jsx`, with `data-theme` and `data-seller-theme` attributes applied once per selected theme. The Seller Portal consumes semantic `--sv-*` and `--md-*` tokens from `src/pages/seller/styles/material-dark.css` and the shell styles in `src/components/layout/SellerLayout.jsx`; the sidebar now has theme-aware tokens rather than a fixed dark background. Recurring seller notification, system-status, and chatbot floating-button pulse animations were removed from the UI.

**Seller escrow visual consistency update (2026-08-28):** Escrow summary cards use the shared monochrome foreground token for their value text and top rule. Per-metric green, blue, amber, red, and purple colors were removed so the cards follow the portal's consistent white-and-black visual treatment.

**Escrow query correction (2026-08-28):** Seller escrow activity filters now qualify `seller_id` with the `escrow_ledger` alias (`el.seller_id`) because the activity query joins both `escrow_ledger` and `escrow_payments`, each of which contains that column. This prevents PostgreSQL ambiguity errors and restores successful responses from `/api/seller/escrow` and `/api/seller/escrow/transactions`.

**Seller UI correction update (2026-08-28):** The original three-line menu button now controls mobile navigation or desktop sidebar collapse based on viewport, while the duplicate desktop collapse button was removed. Seller notifications use `--sv-*` surface, text, border, and warning tokens. Dashboard onboarding banners and the Live Products ring use semantic theme tokens, and Settings > Appearance retains only the Color Theme selector.

**Seller readability update (2026-08-28):** Seller shell status and onboarding eyebrow text now use the theme-aware `--ink-soft` token, the dashboard revenue eyebrow omits the redundant verification word, and the seller search field reserves additional left padding for its search icon.

**Seller search correction update (2026-08-28):** The material theme's later search-input override now reserves additional space on the right so the keyboard hint cannot crowd the placeholder.

**Seller search cascade correction update (2026-08-28):** The seller search input now explicitly outranks the shared form-input selector, preventing its icon spacing from being reset, and the header preserves a usable search width at constrained desktop/tablet sizes.

**Seller dashboard theme correction update (2026-08-28):** Chatbot-only status and link selectors are namespaced to prevent cross-component leakage. Seller registration alerts and resume controls use red danger tokens, the revenue mark uses a wallet icon, the TrustNest wordmark uses green gradient text, and KPI ring indicators appear on Active orders, Low stock, and Live products.

**Seller search sizing update (2026-08-28):** The desktop seller header search field now has a 320px minimum width, while the existing tablet breakpoint reduces it to 240px and hides the shortcut hint when space is constrained.

## 1. System Architecture Overview

**Phase 0A update (2026-07-02):** `server.cjs` now composes a staged modular monolith. Product, notification, buyer, shared order, seller, escrow, wallet, dispute, analytics, verification/trust, messaging/communication, and authentication/account management domains have route/controller/service/repository slices under `backend/src/`.

TrustNest is a **modular monolith** — all backend logic is organized into clearly defined route groups, with extracted domains modularized under `backend/src/`. The frontend is a single React SPA that hosts both portals (buyer, seller) under route-based guards.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          CLIENT TIER                                    │
│                                                                         │
│   ┌────────────────────────────────────────┐   ┌─────────────────────┐ │
│   │         React SPA (Vite)               │   │  Admin Desktop App  │ │
│   │  Buyer / Seller Portals                │   │  Electron + React   │ │
│   │  Port 5173 (dev) / Static (prod)       │   │  (TypeScript/DPAPI) │ │
│   └───────────────┬───────────────────┬────┘   └──────────┬──────────┘ │
└───────────────────│───────────────────│──────────────────│─────────────┘
                    │ HTTP/REST         │ WebSocket        │ HTTP/REST
                    │ /api/*            │ /socket.io       │ /api/admin/*
┌───────────────────▼───────────────────▼──────────────────▼─────────────┐
│                        APPLICATION TIER                                  │
│                                                                         │
│   ┌─────────────────────────────────────────────────────────────────┐  │
│   │              server.cjs — Express 5 + Socket.IO 4               │  │
│   │              Port 4000 (dev) / PORT env (prod)                   │  │
│   │                                                                  │  │
│   │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │  │
│   │  │   Auth   │ │ Products │ │  Orders  │ │   Escrow &       │  │  │
│   │  │  Routes  │ │  Routes  │ │  Routes  │ │   Payments       │  │  │
│   │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │  │
│   │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │  │
│   │  │ Disputes │ │ Messages │ │  Seller  │ │  Admin Routes    │  │  │
│   │  │  Routes  │ │  Routes  │ │  Routes  │ │                  │  │  │
│   │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │  │
│   └─────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│   ┌────────────────────────────────────────┐                           │
│   │   Chatbot Microservice (Optional)       │                           │
│   │   Flask + Gemini 2.0 Flash             │                           │
│   │   Port 5000                             │                           │
│   └────────────────────────────────────────┘                           │
└──────────────┬──────────────────┬──────────────────┬───────────────────┘
               │ SQL/TCP          │ Redis Protocol   │ HTTPS
               │                  │                  │
┌──────────────▼───┐  ┌──────────▼──────┐  ┌────────▼──────────────────┐
│   PostgreSQL DB  │  │  Redis Cache     │  │  External Services        │
│   (Neon in prod) │  │  (In-memory      │  │  - Stripe (Payments)      │
│                  │  │   fallback)      │  │  - AWS S3 (Media)         │
│  Tables: 48      │  │                 │  │  - Google OAuth           │
│  Schema: schema  │  │  Keys:          │  │  - SendGrid (Email)       │
│  .sql + runtime  │  │  pwdreset:*     │  │  - Google Gemini (AI)     │
│  ensure fns      │  │  currency:*     │  │  - ui-avatars.com         │
└──────────────────┘  └─────────────────┘  └───────────────────────────┘
```

---

## 2. Data Flow & Architecture Diagram

### 2.1 Mermaid Architecture Diagram

```mermaid
graph TB
    subgraph ClientTier["Client Tier"]
        BUYER["Buyer Portal\n(React 19 SPA)"]
        SELLER["Seller Portal\n(React 19 SPA)"]
        ADMIN_APP["Admin Desktop App\n(Python + Tkinter .exe)"]
    end

    subgraph BackendTier["Backend — server.cjs (Express 5 + Socket.IO 4)"]
        AUTH_R["/api/auth/*\nJWT + Google OAuth"]
        PRODUCTS_R["/api/products/*\nProduct Catalog"]
        ORDERS_R["/api/orders/*\nOrder Management"]
        SELLER_R["/api/seller/*\nSeller Operations"]
        DISPUTES_R["/api/disputes/*\nDispute Resolution"]
        MESSAGES_R["/api/messages/*\nMessaging"]
        ADMIN_R["/api/admin/*\nAdmin Operations"]
        PAYMENTS_R["/api/payments/*\nEscrow & Payments"]
        CHATBOT_R["/api/chatbot\nChatbot Auto-reply"]
        SOCKET_IO["Socket.IO Server\nReal-time Events"]
        WEBHOOKS_R["/api/webhooks/stripe\nStripe Webhooks"]
        BG_JOBS["Background Jobs\nsetInterval workers"]
    end

    subgraph ChatbotService["Chatbot Microservice (Optional — Flask)"]
        FLASK["Flask API\n(Python 3)"]
        GEMINI_SVC["Google Gemini\n2.0 Flash"]
        FLASK --> GEMINI_SVC
    end

    subgraph DataLayer["Data Layer"]
        PG[("PostgreSQL\nNeon in production\n48 tables")]
        REDIS_DB[("Redis\nIn-memory fallback\nin development")]
    end

    subgraph ExternalServices["External Services"]
        STRIPE_EXT["Stripe\nPayment Processing\n+ Webhooks"]
        S3_EXT["AWS S3\nMedia Storage\n(local fallback)"]
        GOOGLE_EXT["Google OAuth 2.0\nIdentity Provider"]
        SENDGRID_EXT["SendGrid\nTransactional Email\n(console fallback)"]
        AVATARS_EXT["ui-avatars.com\nFallback Avatars"]
        FX_EXT["FX Rate Provider\nCurrency Conversion"]
    end

    BUYER -- "REST /api/*" --> BackendTier
    BUYER -- "WebSocket /socket.io" --> SOCKET_IO
    SELLER -- "REST /api/*" --> BackendTier
    SELLER -- "WebSocket /socket.io" --> SOCKET_IO
    ADMIN_APP -- "REST /api/admin/*\n(urllib, no ext libs)" --> ADMIN_R

    AUTH_R --> PG
    AUTH_R --> REDIS_DB
    AUTH_R --> GOOGLE_EXT
    AUTH_R --> SENDGRID_EXT
    AUTH_R --> AVATARS_EXT

    PRODUCTS_R --> PG
    PRODUCTS_R --> S3_EXT

    ORDERS_R --> PG
    ORDERS_R --> STRIPE_EXT

    PAYMENTS_R --> STRIPE_EXT
    WEBHOOKS_R --> STRIPE_EXT

    MESSAGES_R --> PG
    MESSAGES_R --> S3_EXT

    SELLER_R --> PG
    SELLER_R --> S3_EXT

    DISPUTES_R --> PG
    DISPUTES_R --> S3_EXT

    ADMIN_R --> PG

    SOCKET_IO --> REDIS_DB
    SOCKET_IO --> PG

    CHATBOT_R --> FLASK

    BG_JOBS --> PG

    PRODUCTS_R --> FX_EXT
    AUTH_R --> FX_EXT
    REDIS_DB -- "Rate cache\nOAuth state\nReset tokens" --> BackendTier
```

### 2.2 Fallback Text Diagram

```
┌────────────────────────────────────────────────────────────────────────────┐
│                               CLIENT TIER                                   │
│                                                                             │
│  ┌──────────────────────┐  ┌──────────────────────┐  ┌───────────────────────┐ │
│  │     Buyer Portal     │  │     Seller Portal    │  │   Admin Desktop App   │ │
│  │      React SPA       │  │      React SPA       │  │    Python + Tkinter   │ │
│  └──────────┬───────────┘  └──────────┬───────────┘  └──────────┬────────────┘ │
└─────────┼─────────────────┼─────────────────┼─────────────────┼──────────┘
          │ REST + WS                  │ REST + WS                  │ REST only
          │ /api/* /socket.io          │ /api/* /socket.io          │ /api/admin/*
┌─────────▼─────────────────▼─────────────────▼─────────────────▼──────────┐
│                      BACKEND — server.cjs (Express 5)                       │
│                                                                             │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────────┐ │
│  │/api/auth │ │/api/     │ │/api/     │ │/api/     │ │ /api/admin/*   │ │
│  │JWT/OAuth │ │products  │ │orders    │ │payments  │ │ Admin Ops      │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────────────┘ │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────────┐ │
│  │/api/     │ │/api/     │ │/api/     │ │/api/     │ │ Socket.IO      │ │
│  │seller    │ │disputes  │ │messages  │ │admin     │ │ Real-time      │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────────────┘ │
│  ┌──────────┐ ┌──────────────────┐ ┌─────────────────────────────────┐  │
│  │ Background Jobs  │ │  Chatbot Microservice (Flask)   │  │
│  │ Deletion/Archive │ │  Gemini 2.0 Flash + Auto-reply  │  │
│  └──────────────────┘ └─────────────────────────────────┘  │
└──────────────────────┬──────────────────────────┬─────────────────────────┘
                       │                           │
         ┌─────────────▼──────────┐   ┌───────────▼──────────────────────┐
         │     PostgreSQL (Neon)  │   │        Redis                     │
         │                        │   │  · OAuth state (10-min TTL)      │
         │  users / products      │   │  · Password reset tokens         │
         │  orders / order_items  │   │  · Currency rate cache           │
         │  tracking / handover   │   │  · In-memory fallback if no URL  │
         │  disputes* / reviews   │   └──────────────────────────────────┘
         │  conversations /       │
         │    messages            │           External Services
         │  businesses /          │   ┌──────────────────────────────────┐
         │    memberships         │   │  · Stripe  — Payments/Webhooks   │
         │  escrow / wallets      │   │  · AWS S3  — Media Storage       │
         │  admin_codes /         │   │  · Google  — OAuth 2.0           │
         │    admin_invites       │   │  · SendGrid — Email              │
         │  verifications /       │   │  · ui-avatars.com — Avatars      │
         │    trust / payouts     │   │  · FX Provider — Currency Rates  │
         └────────────────────────┘   └──────────────────────────────────┘
```

---

## 3. Database ER Diagram

Source of truth: [`schema.sql`](schema.sql). Diagrams below are split by workflow domain so they stay readable. They reflect the **as-built** PostgreSQL model (48 tables) after Model A unified admin (`admin_role = 'ADMIN'` only) plus seller business membership and the dispute center.

**Workflow review (2026-09-13):** marketplace production still runs seller onboarding → listing → checkout → escrow hold → fulfillment/handover → release, with disputes freezing funds. Admin operations currently authenticate as unified `users.role = 'admin'` with no assignment table. Job 2.5.1 selected a future `admin_assignments` table for Governed Model A; that schema is drawn in §3.4 and is **not** in the live database.

### 3.1 Core marketplace ERD (as-built)

Buyer catalog, checkout, messaging, and account surfaces.

```mermaid
erDiagram
    users ||--o{ products : sells
    users ||--o{ orders : places
    users ||--o{ conversations : buyer_in
    users ||--o{ conversations : seller_in
    users ||--o{ reviews : writes
    users ||--o{ messages : sends
    users ||--o{ feedback_entries : submits
    users ||--o{ addresses : has
    users ||--o{ notifications : receives
    users ||--o{ trusted_devices : remembers
    products ||--o{ order_items : contained_in
    products ||--o{ reviews : reviewed_in
    products ||--o{ conversations : discussed_in
    orders ||--o{ order_items : contains
    orders ||--o{ reviews : reviewed_after
    conversations ||--o{ messages : has

    users {
        UUID id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TEXT role
        TEXT admin_role
        TEXT seller_type
        BOOLEAN seller_can_sell
        BOOLEAN seller_onboarding_completed
        TEXT store_name
        BOOLEAN is_verified
        TEXT google_id UK
        INTEGER trust_score
        TEXT verification_status
        TIMESTAMPTZ deleted_at
    }

    products {
        UUID id PK
        UUID seller_id FK
        TEXT name
        TEXT category
        TEXT condition
        NUMERIC price
        INTEGER stock
        NUMERIC escrow_fee
        BOOLEAN is_active
    }

    orders {
        TEXT id PK
        UUID buyer_id FK
        TEXT status
        NUMERIC subtotal
        NUMERIC shipping
        NUMERIC escrow_fee
        NUMERIC total
        TEXT payment_intent_id
        TEXT courier_tracking_id
    }

    order_items {
        UUID id PK
        TEXT order_id FK
        UUID product_id FK
        UUID seller_id FK
        INTEGER quantity
        NUMERIC price
    }

    reviews {
        UUID id PK
        UUID product_id FK
        TEXT order_id FK
        UUID buyer_id FK
        SMALLINT rating
        TEXT body
    }

    conversations {
        UUID id PK
        UUID buyer_id FK
        UUID seller_id FK
        UUID product_id FK
    }

    messages {
        UUID id PK
        UUID conversation_id FK
        UUID sender_id FK
        TEXT content
        TEXT attachment_url
        BOOLEAN is_read
        TIMESTAMPTZ deleted_at
    }

    addresses {
        UUID id PK
        UUID user_id FK
        TEXT line1
        TEXT city
        TEXT province
        BOOLEAN is_default
    }

    feedback_entries {
        UUID id PK
        UUID user_id FK
        TEXT title
        TEXT message
        TEXT status
    }

    notifications {
        UUID id PK
        UUID user_id FK
        TEXT type
        TEXT title
        TEXT message
        JSONB data
        BOOLEAN is_read
        TIMESTAMPTZ read_at
    }

    trusted_devices {
        UUID id PK
        UUID user_id FK
        TEXT portal
        TEXT device_token_hash
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ last_used_at
    }
```

### 3.1.1 Fulfillment and escrow ERD (as-built)

The historical Fulfillment & Logistics and Finance & Escrow teams shared `orders` but must not share write authority. In the current source, seller-owned Delivery handoff/task paths and Finance-controlled escrow settlement are separate: buyer confirmation, QR handover, and the 72-hour review transition do not release non-COD funds; authorized Finance release performs the settlement transition. Historical order/escrow entries below remain architectural history where they conflict with this current-state note.

```mermaid
erDiagram
    users ||--o| seller_wallets : owns
    users ||--o{ orders : places
    users ||--o{ escrow_payments : seller_of
    users ||--o{ escrow_payments : buyer_of
    orders ||--o{ order_items : contains
    orders ||--o{ order_tracking : tracked_by
    orders ||--o{ order_tracking_locations : located_at
    orders ||--o{ order_handover_tokens : issued_for
    orders ||--o{ evidence_files : has_evidence
    orders ||--o{ escrow_payments : secures
    orders ||--o{ escrow_ledger : ledger_for
    orders ||--o{ settlement_releases : released_via
    orders ||--o{ escrow_refunds : refunded_via
    orders ||--o{ escrow_freezes : frozen_via
    orders ||--o{ escrow_adjustments : adjusted_via
    orders ||--o{ audit_trail : audited_via
    users ||--o{ audit_trail : acted_by
    users ||--o{ seller_payout_accounts : payout_to

    orders {
        TEXT id PK
        UUID buyer_id FK
        TEXT status
        TEXT courier_partner
        TEXT courier_tracking_id
        TEXT courier_label_url
        TEXT delivery_proof_url
    }

    order_tracking {
        UUID id PK
        TEXT order_id FK
        TEXT status
        TEXT note
    }

    order_tracking_locations {
        UUID id PK
        TEXT order_id FK
        NUMERIC latitude
        NUMERIC longitude
        TEXT label
    }

    order_handover_tokens {
        UUID id PK
        TEXT order_id FK
        UUID buyer_id FK
        TEXT token_hash UK
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ consumed_at
    }

    evidence_files {
        UUID id PK
        TEXT order_id FK
        UUID uploader_id FK
        TEXT file_url
        TEXT file_type
        TEXT s3_key
    }

    seller_wallets {
        UUID id PK
        UUID seller_id FK
        NUMERIC available_balance
        NUMERIC held_balance
        NUMERIC released_balance
        NUMERIC refunded_balance
    }

    escrow_payments {
        UUID id PK
        TEXT order_id FK
        UUID seller_id FK
        UUID buyer_id FK
        NUMERIC amount
        NUMERIC refunded_amount
        TEXT financial_state
    }

    escrow_ledger {
        UUID id PK
        TEXT order_id FK
        UUID seller_id FK
        TEXT transaction_type
        NUMERIC amount
        UUID performed_by FK
    }

    settlement_releases {
        UUID id PK
        TEXT order_id FK
        UUID seller_id FK
        NUMERIC amount
        TEXT release_method
        TEXT status
    }

    escrow_refunds {
        UUID id PK
        TEXT order_id FK
        NUMERIC amount
        TEXT refund_type
        UUID performed_by FK
    }

    escrow_freezes {
        UUID id PK
        TEXT order_id FK
        TEXT status
        UUID performed_by FK
    }

    escrow_adjustments {
        UUID id PK
        TEXT order_id FK
        NUMERIC amount
        TEXT direction
        UUID performed_by FK
    }

    audit_trail {
        UUID id PK
        UUID user_id FK
        TEXT action
        TEXT order_id FK
        JSONB metadata
    }

    seller_payout_accounts {
        UUID id PK
        UUID seller_id FK
        UUID business_id FK
        TEXT method
        TEXT currency
        TEXT verification_status
        BOOLEAN is_active
    }
```

### 3.1.2 Dispute center ERD (as-built)

Team 2 (Trust, Safety & Resolution). `disputes.id` is UUID. Opening a dispute freezes escrow; resolution types map to refund/release paths.

```mermaid
erDiagram
    orders ||--o{ disputes : disputed_in
    users ||--o{ disputes : buyer_files
    users ||--o{ disputes : seller_of
    disputes ||--o{ dispute_evidence : has
    disputes ||--o{ dispute_messages : has
    disputes ||--o{ dispute_status_logs : logs
    disputes ||--o| dispute_resolutions : resolved_by
    disputes ||--o{ dispute_appeals : appealed_in
    disputes ||--o{ dispute_notifications : notifies
    users ||--o{ buyer_risk_flags : flagged_as_buyer
    users ||--o{ seller_risk_flags : flagged_as_seller

    disputes {
        UUID id PK
        TEXT order_id FK
        UUID buyer_id FK
        UUID seller_id FK
        TEXT status
        TEXT category
        TEXT requested_resolution
        UUID admin_id FK
        UUID resolved_by FK
    }

    dispute_evidence {
        UUID id PK
        UUID dispute_id FK
        UUID uploaded_by FK
        TEXT file_url
        TEXT file_type
        INTEGER file_size
    }

    dispute_messages {
        UUID id PK
        UUID dispute_id FK
        UUID sender_id FK
        TEXT message
        BOOLEAN is_internal_note
    }

    dispute_status_logs {
        UUID id PK
        UUID dispute_id FK
        TEXT old_status
        TEXT new_status
        UUID changed_by FK
    }

    dispute_resolutions {
        UUID id PK
        UUID dispute_id FK
        TEXT resolution_type
        NUMERIC refund_amount
        UUID resolved_by FK
    }

    dispute_appeals {
        UUID id PK
        UUID dispute_id FK
        UUID submitted_by FK
        TEXT status
        UUID reviewed_by FK
    }

    dispute_notifications {
        UUID id PK
        UUID dispute_id FK
        UUID user_id FK
        TEXT type
        BOOLEAN is_read
    }

    buyer_risk_flags {
        UUID id PK
        UUID buyer_id FK
        TEXT flag_type
        TEXT severity
        TEXT status
    }

    seller_risk_flags {
        UUID id PK
        UUID seller_id FK
        TEXT flag_type
        TEXT severity
        TEXT status
    }
```

### 3.1.3 Seller identity, KYB, and trust ERD (as-built)

Team 3 (Merchant & Catalog). Commerce rows stay keyed by `seller_id` on `users`; `businesses.seller_account_id` is the preserved resource owner.

```mermaid
erDiagram
    users ||--o{ businesses : owns_account
    users ||--o{ business_memberships : member_of
    users ||--o{ seller_onboarding_applications : onboards
    users ||--o{ seller_verifications : submits
    users ||--o| trust_scores : scored_as
    users ||--o{ trust_score_history : history_for
    users ||--o{ seller_badges : earns
    users ||--o{ admin_seller_actions : acted_on
    businesses ||--o{ business_memberships : has
    businesses ||--o{ seller_invitations : invites
    businesses ||--o| business_ownership : ownership_of
    businesses ||--o{ beneficial_owners : beneficial
    businesses ||--o{ seller_payout_accounts : payouts
    businesses ||--o{ seller_onboarding_applications : application_for
    seller_verifications ||--o{ verification_documents : documents
    seller_verifications ||--o{ verification_logs : logs

    businesses {
        UUID id PK
        UUID seller_account_id FK
        TEXT display_name
        TEXT verification_status
        TEXT status
        TEXT migration_status
    }

    business_memberships {
        UUID id PK
        UUID business_id FK
        UUID user_id FK
        TEXT company_email
        TEXT business_role
        TEXT status
    }

    seller_invitations {
        UUID id PK
        UUID business_id FK
        TEXT email
        TEXT token_hash UK
        TEXT business_role
        TEXT status
        TIMESTAMPTZ expires_at
    }

    seller_onboarding_applications {
        UUID id PK
        UUID seller_id FK
        UUID business_id FK
        INTEGER current_step
        TEXT overall_status
        BOOLEAN seller_activated
    }

    business_ownership {
        UUID id PK
        UUID business_id FK
        UUID registrant_id FK
        BOOLEAN is_owner
        TEXT status
    }

    beneficial_owners {
        UUID id PK
        UUID business_id FK
        TEXT full_name
        NUMERIC ownership_percentage
        TEXT status
    }

    seller_verifications {
        UUID id PK
        UUID seller_id FK
        TEXT status
        UUID reviewed_by FK
    }

    verification_documents {
        UUID id PK
        UUID verification_id FK
        TEXT document_type
        TEXT storage_key
        TEXT status
    }

    verification_logs {
        UUID id PK
        UUID verification_id FK
        TEXT action
        UUID performed_by FK
    }

    trust_scores {
        UUID id PK
        UUID seller_id FK
        INTEGER score
        TEXT category
    }

    trust_score_history {
        UUID id PK
        UUID seller_id FK
        INTEGER previous_score
        INTEGER new_score
        TEXT change_reason
    }

    seller_badges {
        UUID id PK
        UUID seller_id FK
        TEXT badge_type
        BOOLEAN is_active
    }

    admin_seller_actions {
        UUID id PK
        UUID seller_id FK
        UUID admin_id FK
        TEXT action_type
        TEXT note
    }
```

### 3.1.4 Governed Model A Admin Architecture ERD (as-built)

Admin authorization operates under **Governed Model A**: `users.role = 'admin'` establishes identity, while operational capability is governed by `admin_assignments` binding users to a functional team and role. Stored grants are constrained by canonical team/role policies. Database constraints enforce at most one `ACTIVE` assignment per admin (`idx_one_active_per_admin`) and at most one active `TEAM_LEADER` per team (`idx_one_active_team_leader_per_team`).

```mermaid
erDiagram
    users ||--o{ admin_assignments : assigned
    users ||--o{ admin_assignments : assigned_by
    users ||--o{ admin_codes : created
    users ||--o{ admin_codes : used
    users ||--o{ admin_invites : created
    users ||--o{ admin_invites : used
    admin_invites ||--o| admin_assignments : creates
    admin_codes ||--o| admin_assignments : creates
    users ||--o{ admin_seller_actions : performed
    users ||--o{ audit_trail : recorded

    users {
        UUID id PK
        TEXT email UK
        TEXT role
        TEXT admin_role
        TEXT admin_employee_id
        TEXT admin_department
    }

    admin_assignments {
        UUID id PK
        UUID user_id FK
        TEXT team
        TEXT functional_role
        TEXT_ARRAY modules
        JSONB permissions
        TEXT status
        UUID assigned_by FK
        UUID invite_id FK
        UUID code_id FK
        TIMESTAMPTZ assigned_at
        TIMESTAMPTZ suspended_at
        TIMESTAMPTZ revoked_at
    }

    admin_codes {
        UUID id PK
        TEXT access_code_hash
        TEXT target_team
        TEXT target_functional_role
        TEXT_ARRAY target_modules
        JSONB target_permissions
        TEXT intended_email
        TEXT created_by_team
        TEXT created_by_role
        UUID created_by FK
        UUID used_by FK
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ revoked_at
    }

    admin_invites {
        UUID id PK
        TEXT email
        TEXT invite_code_hash
        TEXT target_team
        TEXT target_functional_role
        TEXT_ARRAY target_modules
        JSONB target_permissions
        TEXT created_by_team
        TEXT created_by_role
        UUID created_by FK
        UUID used_by FK
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ revoked_at
    }

    admin_seller_actions {
        UUID id PK
        UUID seller_id FK
        UUID admin_id FK
        TEXT action_type
    }

    audit_trail {
        UUID id PK
        UUID user_id FK
        TEXT action
        TEXT order_id FK
        JSONB metadata
    }
```

### 3.2 Seller business identity boundary

Seller authorization adds an organization layer without rewriting validated commerce or financial ownership:

| Entity | Purpose |
|---|---|
| `businesses` | Business display/legal identity, business details, verification/status, migration status, and the preserved `seller_account_id` resource owner |
| `business_memberships` | User-to-business relationship, normalized company email, `OWNER`/`MANAGER`/`STAFF` role, active/revoked status, and invitation metadata |
| `seller_invitations` | Hashed, expiring pre-authorization for manager/staff employee onboarding; raw invitation tokens are never persisted |

`BusinessRepository.findActiveMembershipsForUser()` joins the authenticated member and preserved owner, requires normalized member/company-email equality, rejects deleted/non-seller members and suspended owners/businesses, and permits non-owner memberships only for verified businesses. `SellerMembershipService` performs single-business auto-selection or returns only the user's authorized businesses for multi-business selection. The selected context is carried in the seller JWT (`businessId`, `membershipId`, `membershipRole`, `sellerAccountId`) and is revalidated by protected HTTP and Socket.IO seller paths.

Existing `seller_id` columns remain authoritative for products, order items, conversations, wallets, escrow, settlements, disputes, and seller analytics. Controllers resolve an employee request to `sellerAccountId` before querying those rows, preserving the existing financial and commerce transaction boundaries.

### 3.2.1 Five-step seller registration boundary

Direct seller registration creates only an authenticated seller account (`ACCOUNT_CREATED`). The account can resume onboarding without a membership, but Step 2 creates the dedicated business record and a temporary active `STAFF` membership transactionally. Step 3 revalidates that membership and assigns only the server-derived `OWNER`, `MANAGER`, or `STAFF` role from the submitted relationship. Later steps re-resolve that membership from the authenticated user; frontend business IDs, roles, completion flags, JWT claims, and currency values are not authorization inputs.

The normalized state is stored in `seller_onboarding_applications` and separates `business_ownership`, applicable `beneficial_owners`, and `seller_payout_accounts`. Government ID, ownership ID, registration/TIN, and payout account identifiers are encrypted at rest; seller responses expose masks and document metadata only. `verification_documents` stores private object-storage keys and review state, never a public sensitive URL. Every save, upload, submission, payout review, verification decision, suspension/reinstatement, and activation change is auditable with actor, target metadata, timestamp, result, and request context.

The application statuses are `NOT_STARTED`, `INCOMPLETE`, `SUBMITTED`, `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, `NEEDS_RESUBMISSION`, and `SUSPENDED`. Selling is activated only when the existing seller qualification guard still passes and the backend has verified the business, ownership/compliance review, and PHP payout. A rejection or upload interruption preserves earlier valid server state and can be corrected/resubmitted without restarting the account.

### 3.3 Fallback Text ER Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                               USERS (Central Entity)                         │
│  id · name · email · password_hash · role (buyer|seller|admin)              │
│  seller_type · seller_can_sell · google_id · avatar_url · is_verified        │
└──────┬──────────────┬──────────────┬────────────────┬────────────────┬──────┘
       │1:N           │1:N           │1:N             │1:N             │1:N
       ▼              ▼              ▼                ▼                ▼
┌─────────────┐ ┌──────────┐ ┌───────────────┐ ┌──────────┐ ┌──────────────┐
│  PRODUCTS   │ │  ORDERS  │ │ CONVERSATIONS │ │ TRADING  │ │  ADDRESSES   │
│ seller_id   │ │ buyer_id │ │ buyer_id      │ │  user_id     │
│ name/price  │ │ status   │ │ seller_id     │ │  label       │
│ images/specs│ │ subtotal │ │ product_id    │ │  is_default  │
│ stock/rating│ │ total    │ │ order_id      │ └──────────────┘
└──────┬──────┘ └────┬─────┘ └──────┬────────┘
       │1:N          │1:N           │1:N
       ▼             ▼              ▼
┌────────────┐ ┌───────────────┐ ┌──────────┐
│ ORDER_ITEMS│ │ORDER_TRACKING │ │ MESSAGES │
│ order_id   │ │   + LOCATIONS │ │conv_id   │
│ product_id │ │ order_id      │ │sender_id │
│ seller_id  │ │ status/note   │ │content   │
│ qty/price  │ │ lat/lng       │ │attachment│
└────────────┘ └───────────────┘ └──────────┘
                     ▼
              ┌─────────────┐   ┌──────────────┐   ┌──────────────────────┐
              │  DISPUTES   │   │   REVIEWS    │   │   EVIDENCE_FILES     │
              │ order_id    │   │ product_id   │   │ order_id             │
              │ buyer_id    │   │ order_id     │   │ uploader_id          │
              │ status      │   │ buyer_id     │   │ file_url / type      │
              │ description │   │ rating / body│   └──────────────────────┘
              └─────────────┘   └──────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                  ESCROW FINANCIAL MANAGEMENT (Phase 3)                       │
└───────────────────────────────────────────────────────────────────────────-┘
       users (1) ──── (1) seller_wallets
         │ available_balance · held_balance
         │ released_balance · refunded_balance
         │
         │           orders (1) ──── (N) escrow_payments
         │                              seller_id · buyer_id · amount
         │                              refunded_amount · financial_state
         │                              (HELD|PENDING_RELEASE|RELEASED|
         │                               REFUNDED|PARTIALLY_REFUNDED|FROZEN)
         │                                  │
         │                                  ├──< escrow_ledger (immutable)
         │                                  │     transaction_type, amount,
         │                                  │     balance_before/after,
         │                                  │     reference_id, performed_by
         │                                  │
         │                                  ├──< settlement_releases
         │                                  │     amount, release_method
         │                                  │     (AUTO|MANUAL|ADMIN_OVERRIDE)
         │                                  │     status, released_at
         │                                  │
         │                                  ├──< escrow_refunds
         │                                  │     amount, refund_type (FULL|PARTIAL)
         │                                  │
         │                                  ├──< escrow_freezes
         │                                  │     status (FROZEN|UNFROZEN|RESOLVED)
         │                                  │
         │                                  └──< escrow_adjustments
         │                                        amount, direction (CREDIT|DEBIT)
         │
         └──< audit_trail
               user_id · action · order_id · amount · ip_address · metadata
```

---

### 3.4 Auth session ERD (as-built)

Covers the OTP/MFA layer, trusted-device bypass, and Google OAuth round-trip state. All session data is Redis-resident (never PostgreSQL) except `trusted_devices`, which is the only persisted row that survives beyond a single request. `POST /api/auth/save-device` (added by the Google save-device spec) is the sole endpoint that creates a `trusted_devices` row outside of the password-login OTP+RememberMe path.

**Redis key patterns (as-built):**

| Key pattern | TTL | Purpose |
|---|---|---|
| `auth:otp:session:<otpSessionId>` | 300 s (5 min) | Active OTP session — all purposes |
| `auth:otp_cooldown:<normalizedEmail>` | 60 s | Rate-limit guard; prevents OTP spam |
| `auth:email-verification:token:<hashedToken>` | 86 400 s | Email verification link token |
| `auth:email-verification:user:<userId>` | 86 400 s | Reverse lookup: userId → token |
| `auth:google:state:<stateId>` | 600 s | OAuth CSRF state + portal/email/deviceToken |
| `auth:pwdreset:<hashedToken>` | varies | Password reset token |

**OTP session payload shape (all purposes):**

```json
{
  "purpose": "login_2fa | registration | google_registration | google_login_2fa | password_reset",
  "userId": "uuid",
  "email": "user@example.com",
  "portal": "buyer | seller",
  "otpHash": "<bcrypt hash of 6-digit code>",
  "resendCount": 0,
  "failedAttempts": 0,
  "sellerContext": {}
}
```

The `google_login_2fa` purpose is identical to `login_2fa` in shape. `sellerContext` is populated only for seller-portal sessions and carries the same claims embedded in the seller JWT.

```mermaid
erDiagram
    users ||--o{ trusted_devices : remembers
    users ||--o{ trusted_devices : "save-device (Google)"

    users {
        UUID id PK
        TEXT email UK
        TEXT role
        TEXT email_verification_status
        TEXT verification_status
    }

    trusted_devices {
        UUID id PK
        UUID user_id FK
        TEXT portal
        TEXT device_token_hash
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ last_used_at
    }

    OTP_Session["OTP Session (Redis)"] {
        TEXT key "auth:otp:session:<id>"
        TEXT purpose "login_2fa | registration | google_registration | google_login_2fa"
        UUID userId
        TEXT email
        TEXT portal
        TEXT otpHash
        INT resendCount
        INT failedAttempts
        JSONB sellerContext
        INT ttl "300 s"
    }

    OTP_Cooldown["OTP Cooldown (Redis)"] {
        TEXT key "auth:otp_cooldown:<email>"
        INT ttl "60 s"
    }

    Google_OAuth_State["Google OAuth State (Redis)"] {
        TEXT key "auth:google:state:<stateId>"
        TEXT portal
        TEXT intendedEmail
        TEXT deviceToken "forwarded from GoogleSignInButton"
        TEXT nonce
        INT ttl "600 s"
    }

    Email_Verification["Email Verification Token (Redis)"] {
        TEXT key "auth:email-verification:token:<hash>"
        TEXT reverseKey "auth:email-verification:user:<userId>"
        INT ttl "86400 s"
    }
```

**Trusted-device bypass paths (as-built):**

| Login method | Device token source | Bypass point | Result |
|---|---|---|---|
| Password login (`login()`) | `req.body.deviceToken` | Before OTP generation in `login()` | `{ token, trustedDevice: true }` — OTP skipped |
| Google Sign-In (`_handleGoogleUser()`) | `stateData.deviceToken` forwarded from `GoogleSignInButton` → `initiateGoogleOAuth` → Redis OAuth state → callback | Before OTP cooldown check in `_handleGoogleUser()` | `{ token, trustedDevice: true }` — OTP skipped |

**Save-device paths (as-built):**

| Trigger | Endpoint | Storage |
|---|---|---|
| Password login + OTP + "Remember me" checked | `verifyOtp()` internal — `_createTrustedDevice(userId, portal)` | `trusted_devices` row; plaintext token returned in `{ deviceToken }` |
| Google Sign-In + OTP verified → `SaveDeviceModal` "Yes" | `POST /api/auth/save-device` (`auth` middleware required) | `trusted_devices` row via `AuthService.saveDevice(userId, portal)` → `_createTrustedDevice()` |

The `device_token_hash` stored in `trusted_devices` is a SHA-256 hash of the plaintext token. The plaintext is returned to the client exactly once and stored in `localStorage` under the key `tn_dt_<portal>_<userId>` (managed by `utils/authSession.js`). A DB breach of `trusted_devices` cannot be used to bypass OTP because only the hash is persisted.

---

## 4. Key Components

### 4.1 Frontend Pages & Components

| Component / Page | Location | Purpose |
|---|---|---|
| `App.jsx` | `src/App.jsx` | Root router, all context providers, floating `<Chatbot />` |
| `HomePage.jsx` | `src/pages/` | Landing page — featured products, hero section |
| `ProductListPage.jsx` | `src/pages/products/` | Browse and filter the PHP product catalog; existing buyer display conversion remains UI-only |
| `ProductDetailPage.jsx` | `src/pages/products/` | Full product view — images, specs, variants, reviews, Add to Cart |
| `CartPage.jsx` | `src/pages/cart/` | Shopping cart — quantity management, totals |
| `CheckoutPage.jsx` | `src/pages/checkout/` | Address selection, checkout fingerprint/idempotency key, Stripe Payment Element, payment confirmation/cancellation, and order summary |
| `OrderListPage.jsx` | `src/pages/orders/` | Buyer order history with status badges |
| `OrderDetailPage.jsx` | `src/pages/orders/` | Order detail — tracking map, QR, evidence upload |
| `DisputesPage.jsx` | `src/pages/disputes/` | Open and track disputes; evidence upload |
| `MessagesPage.jsx` | `src/pages/messages/` | Buyer messaging hub (uses `PortalMessagesPage`) |
| `ProfilePage.jsx` | `src/pages/profile/` | Shared profile — account, password, avatar, seller qualification |
| `FeedbackPage.jsx` | `src/pages/feedback/` | Platform feedback submission |
| `LoginPage.jsx` | `src/pages/auth/` | Email/password + Google Sign-In login |
| `RegisterPage.jsx` | `src/pages/auth/` | Buyer registration plus Seller Step 1 account setup; seller business/compliance/payout data is collected only in the protected onboarding flow |
| `ForgotPasswordPage.jsx` | `src/pages/auth/` | Initiate password reset |
| `ResetPasswordPage.jsx` | `src/pages/auth/` | Complete password reset |
| `OAuthCallbackPage.jsx` | `src/pages/auth/` | Google OAuth token ingestion + role redirect |
| `SellerOnboardingPage.jsx` | `src/pages/seller/` | Seller Steps 2–5 wizard with server-resume state, private evidence uploads, review statuses, and PHP-only payout setup |
| `SellerDashboardPage.jsx` | `src/pages/seller/` | Seller home — live KPIs, revenue chart, and recent orders from `GET /api/seller/dashboard` |
| `SellerProductsPage.jsx` | `src/pages/seller/` | Product management (My Listings, Add/Edit Product, Inventory) |
| `SellerListingsPage.jsx` | `src/pages/seller/` | Legacy active/archived listing management (wrapper for SellerProductsPage) |
| `SellerOrdersPage.jsx` | `src/pages/seller/` | Seller order queue + status updates |
| `SellerInventoryPage.jsx` | `src/pages/seller/` | Legacy stock/inventory management |
| `SellerCustomersPage.jsx` | `src/pages/seller/` | Seller CRM — customer directory and ratings feed |
| `SellerAnalyticsPage.jsx` | `src/pages/seller/` | Live performance charts from `GET /api/seller/dashboard` (revenue, orders, inventory, categories) |
| `SellerMessagesPage.jsx` | `src/pages/seller/` | Seller messaging hub (uses `PortalMessagesPage`) |
| `SellerFeedbackPage.jsx` | `src/pages/seller/` | Legacy seller-received feedback view |
| `SellerAppearancePage.jsx` | `src/pages/seller/` | Legacy dark/light theme toggle for seller portal |
| `SellerSettingsPage.jsx` | `src/pages/seller/` | Consolidated seller settings (Business Profile, Payout Setup, Personal Settings, Portal Theme) |
| `SellerEscrowPage.jsx` | `src/pages/seller/` | Seller Escrow dashboard — wallet balances, escrow activity ledger (filterable), pending settlements |
| `AdminEscrowCenterPage.jsx` | `src/pages/admin/` | Admin Escrow Center — overview, ledger, settlements, monitoring, audit trail, and force-release/freeze/refund/adjustment actions |
| `Chatbot.jsx` | `src/components/` | Floating AI assistant widget (calls `/api/chatbot`) |
| `TusUploader.jsx` | `src/components/` | Resumable file upload using tus-js-client protocol |
| `Navbar.jsx` | `src/components/layout/` | Top navigation — logo, links, auth controls, theme toggle |
| `NotificationBell.jsx` | `src/components/notifications/` | Shared buyer/seller notification trigger, unread badge, notification content, and read actions |
| `Footer.jsx` | `src/components/layout/` | Site footer |
| `Layout.jsx` | `src/components/layout/` | Public layout + `BuyerProtectedLayout` + `ProtectedLayout` guards |
| `SellerLayout.jsx` | `src/components/layout/` | Seller sidebar layout + `SellerProtectedLayout` guard |
| `PortalMessagesPage.jsx` | `src/components/messages/` | Shared real-time messaging UI (buyer & seller portals) |
| `GoogleSignInButton.jsx` | `src/components/auth/` | Google OAuth initiation button |
| `ProductCard.jsx` | `src/components/buyer/` | Product card with escrow badge, price, rating |
| `EscrowBardge.jsx` | `src/components/buyer/` | Exports `EscrowBadge` and `TrustRow`; visual "Protected by TrustNest Escrow" indicator shown on product, checkout, and order detail pages (filename retains a historical typo) |
| `Avatar.jsx` | `src/components/ui/` | User avatar with S3/Google/ui-avatars fallback chain |
| `Badge.jsx` | `src/components/ui/` | Status, role, and verification badges |
| `Button.jsx` | `src/components/ui/` | Design system button variants |
| `Input.jsx` | `src/components/ui/` | Design system input field |
| `Modal.jsx` | `src/components/ui/` | Reusable modal dialog |
| `Spinner.jsx` | `src/components/ui/` | Loading spinner |
| `ThemeToggle.jsx` | `src/components/ui/` | Dark/light mode switch |
| `ComingSoonPanel.jsx` | `src/components/ui/` | Placeholder for unreleased features |

### 4.1.1 Frontend Utility Modules

| Module | Path | Purpose |
|---|---|---|
| `formatters.js` | `src/utils/` | Currency, date/time, order status labels, initials |
| `authSession.js` | `src/utils/` | Session-scoped JWT storage and legacy localStorage migration |
| `sellerDashboard.js` | `src/utils/` | Seller dashboard/analytics chart normalization, currency formatting, KPI summaries (`buildRevenueSummary`, `buildCompletionRate`, `buildCategoryBars`) consumed by `SellerDashboardPage` and `SellerAnalyticsPage` |

### 4.2 React Context Providers

| Context | File | State Managed | Key Methods |
|---|---|---|---|
| `AuthContext` | `src/context/AuthContext.jsx` | `user`, `sellerContext`, `loading`, `error` | `login`, `register`, `logout`, `updateUser`, `refreshUser`, `handleGoogleCallback`, `selectSellerBusiness` |
| `CartContext` | `src/context/CartContext.jsx` | `items[]` (localStorage persisted) | `addItem`, `removeItem`, `updateQty`, `clearCart` |
| `CurrencyContext` | `src/context/CurrencyContext.jsx` | `currency`, `rates`, `loading` | `convertPrice(amount, fromCurrency)`, `setCurrency` |
| `SocketContext` | `src/context/SocketContext.jsx` | Socket.IO client instance | `socket` (exposed via `useContext`) |
| `NotificationContext` | `src/context/NotificationContext.jsx` | Current authenticated user's notifications and unread count | `markRead`, `markAllRead` |
| `ThemeContext` | `src/context/ThemeContext.jsx` | `theme` (localStorage persisted) | `toggleTheme`, `setTheme` |

### 4.3 Backend Route Groups & Middleware

> **Note:** `server.cjs` grew from 10,771 to 13,242 lines in Phase 3 (escrow ledger, wallets, settlements, audit trail, and admin/seller/buyer escrow routes). Line numbers below are approximate and reflect relative ordering, not exact offsets.

| File / Group | Lines (approx.) | Responsibilities |
|---|---|---|
| `server.cjs` — Config & Init | 1–254 | Environment, DB pool, CORS, Stripe/S3/Redis setup, constants (incl. `ESCROW_AUTO_RELEASE_HOURS`, `ESCROW_RELEASE_JOB_INTERVAL_MS`, `ESCROW_LARGE_TRANSACTION_THRESHOLD`) |
| `server.cjs` — Middleware | 318–440 | `auth` JWT middleware, `requireRoles`, `requireBuyerAccount`, `requireSellerType`, `requireSellerContextIfSeller`, `requireSellerMembershipRole`, `requireQualifiedSeller`, `requireAdminRoles` |
| `server.cjs` — Ensure Fns | 836–1800 | Idempotent `ALTER TABLE` / `CREATE TABLE IF NOT EXISTS` migrations run on boot, incl. `ensureEscrowFinancialTables()` and `ensureSellerBusinessTables()` |
| `server.cjs` — Background Jobs | 539–835, 13218–13220 | `processDueAccountDeletions`, `processExpiredArchivedProducts`, `releaseEscrowFundsJob` (registered via `setInterval`) |
| `server.cjs` — Currency | ~1830–2400 | FX rate fetch, Redis cache, conversion helpers |
| `server.cjs` — Chatbot | 2661–2668 | Inline auto-reply; mirrors Flask chatbot logic |
| `backend/src/routes/auth.routes.cjs` | Registered via `registerAuthRoutes(app, deps)` | Buyer auth remains compatible; dedicated Seller Portal login/register/context/invitation endpoints, seller password reset, seller onboarding, and portal-aware Google OAuth are composed through the existing auth service |
| `server.cjs` — Escrow Init | ~155–174 | Creates `EscrowRepository` and `EscrowService` singletons; binds `recordPaymentHeld`, `releaseOrderEscrow`, `freezeOrderEscrow`, `refundOrderPayments`, `refundEscrowPayment`, `loadSellerWallet` as bridge references for non-escrow consumers |
| `backend/src/routes/escrow.routes.cjs` | Registered via `registerAdminEscrowRoutes(app, escrowDeps)` and `registerSellerEscrowRoutes(app, escrowDeps)` | Admin Escrow Center routes (`/api/admin/escrow/*`, `/api/admin/reports/escrow`) and Seller Escrow routes (`/api/seller/escrow*`, `/api/seller/reports/escrow`) — 11 admin + 4 seller escrow endpoints |
| `backend/src/routes/verification.routes.cjs` | Registered via `registerVerificationRoutes(app, deps)` | Verification lifecycle routes (submit, resubmit, status, detail), protected admin document retrieval/review/suspend/reinstate, and trust score routes |
| `backend/src/routes/product.routes.cjs` | Registered via `registerProductRoutes(app, deps)` | Public catalog browse, detail, reviews |
| `backend/src/routes/wallet.routes.cjs` | Registered via `registerWalletRoutes(app, walletDeps)` | Seller wallet route (`/api/seller/wallet`) |
| `backend/src/routes/seller.routes.cjs` | Registered from the modular route composition | Five-step seller onboarding/account resume, private document upload, payout review, seller dashboard, products CRUD, photo upload, customers, reviews, and public seller profile; protected operations resolve the preserved seller resource owner from the active business context |
| `backend/src/routes/chat.routes.cjs` | Registered via `registerChatRoutes(app, chatDeps)` | All buyer and seller messaging endpoints: buyer conversations/list/detail/send/attachments/edit/delete, seller conversations/list/detail/send — 10 routes total |
| `backend/src/routes/buyer.routes.cjs` | Registered from the original buyer route anchors in `server.cjs` | Cart, buyer marketplace orders, addresses, payments, evidence, feedback, **order escrow detail** (`/api/orders/:id/escrow`), order creation (records `PAYMENT_HELD`), buyer confirmation (non-COD handover verification; COD completion), QR handover verification (no release), and order review submission |
| `backend/src/routes/dispute.routes.cjs` | Registered via `registerAdminDisputeRoutes(app, disputeDeps)` and `registerUserDisputeRoutes(app, disputeDeps)` | Dispute lifecycle endpoints, including file disputes, seller responses, evidence uploads, dispute messages, resolutions, and appeals — 8 user-facing + 5 admin routes |
| `backend/src/routes/analytics.routes.cjs` | Registered via `registerAnalyticsAdminRoutes(app, analyticsDeps)` and `registerAnalyticsRiskRoutes(app, analyticsDeps)` | Admin dashboards (overview, finance, buyer-support, product-category), user administration, team management, invites, and risk dashboard/trust analytics — 16 admin + 4 risk analytics routes |
| `server.cjs` — Socket.IO | 10600–10680 | JWT/revocation plus active seller membership/business revalidation, owner resource context, personal/business rooms, conversation/order authorization, message send, typing, order:join |

### 4.4 Backend Utility Helpers

Phase 0A extracted backend slices currently include:

| Domain | Route Module | Controller | Service | Repository / Utility |
|---|---|---|---|---|
| Product | `backend/src/routes/product.routes.cjs` | `ProductController.cjs` | `ProductService.cjs` | `ProductRepository.cjs` |
| Notification | `backend/src/routes/notification.routes.cjs` | `NotificationController.cjs` | `NotificationService.cjs` | `NotificationRepository.cjs` |
| Buyer | `backend/src/routes/buyer.routes.cjs` | `BuyerController.cjs` | `BuyerService.cjs` | `BuyerRepository.cjs` |
| Order | `backend/src/routes/order.routes.cjs` | `OrderController.cjs` | `OrderService.cjs` | `OrderRepository.cjs`, `utils/orderTracking.cjs` |
| Seller | `backend/src/routes/seller.routes.cjs` | `SellerController.cjs` | `SellerService.cjs` | `SellerRepository.cjs`, `utils/sellerHelpers.cjs` |
| Escrow | `backend/src/routes/escrow.routes.cjs` | `EscrowController.cjs` | `EscrowService.cjs` | `EscrowRepository.cjs`, `utils/escrowHelpers.cjs` |
| Wallet | `backend/src/routes/wallet.routes.cjs` | `WalletController.cjs` | `WalletService.cjs` | `WalletRepository.cjs`, `utils/walletHelpers.cjs` |
| Dispute | `backend/src/routes/dispute.routes.cjs` | `DisputeController.cjs` | `DisputeService.cjs` | `DisputeRepository.cjs`, `utils/disputeHelpers.cjs` |
| Analytics | `backend/src/routes/analytics.routes.cjs` | `AnalyticsController.cjs` | `AnalyticsService.cjs` | `AnalyticsRepository.cjs`, `utils/analyticsHelpers.cjs` |
| Verification & Trust | `backend/src/routes/verification.routes.cjs` | `VerificationController.cjs` | `VerificationService.cjs` | `VerificationRepository.cjs`, `utils/verificationHelpers.cjs` |
| Messaging & Communication | `backend/src/routes/chat.routes.cjs` | `ChatController.cjs` | `MessagingService.cjs` | `ChatRepository.cjs`, `utils/chatHelpers.cjs` |

| Utility / Helper | Purpose |
|---|---|
| `auth(req, res, next)` | JWT Bearer verification + live DB account check; attaches `req.user` |
| `requireRoles(...roles)` | Route guard — checks `req.user.role` against allowed roles |
| `requireSellerType(...types)` | Route guard — checks live seller type plus active business membership, status, verification boundary, and authorized JWT business context |
| `requireSellerContextIfSeller` | Conditional guard for shared buyer/seller endpoints; seller requests must resolve an active business context while buyer/Admin behavior remains unchanged |
| `requireSellerMembershipRole(...roles)` | Route guard for owner/manager/staff business actions |
| `requireQualifiedSeller` | Route guard — checks existing onboarding qualification, `seller_can_sell`, verified owner status, and non-deleted owner |
| `signToken(user, sellerContext)` | Creates JWT with 7-day expiry; encodes id, email, role, adminRole, sellerType, sellerCanSell, and optional membership/business/resource-owner claims |
| `normalizeEmail(email)` | Lowercase + trim — applied consistently before DB queries |
| `hashResetToken(token)` | SHA-256 hash for password reset token storage |
| `normalize(row)` | Normalizes a product DB row to API response shape |
| `normalizeDetail(row)` | Extends `normalize()` with specs, variants, seller stats |
| `getChatbotAutoReply(msg)` | Keyword-based chatbot reply; priority-sorted by longest-match keyword |
| `formatError(err)` | Normalizes error objects for structured console logging |
| `getBaseExchangeRates({ force })` | Fetches FX rates from external provider; caches in Redis |
| `createMemoryRedisFallback()` | Returns a Map-backed object with `get/set/setex/del/exists` interface |
| `processDueAccountDeletions()` | Background: anonymizes and hard-deletes due accounts |
| `processExpiredArchivedProducts()` | Background: purges products past their archive grace period |
| `ensureSellerWallet(client, sellerId)` | Idempotently creates a `seller_wallets` row for a seller (`ON CONFLICT DO NOTHING`) |
| `getWalletForUpdate(client, sellerId)` | Reads a seller's wallet with `FOR UPDATE` row lock for safe balance mutation |
| `getEscrowPaymentForUpdate(client, orderId, sellerId)` | Reads an `escrow_payments` row with `FOR UPDATE` row lock |
| `getOrderSellers(client, orderId)` | Aggregates `order_items` by seller to compute each seller's share of an order |
| `appendEscrowLedger(client, entry)` | Appends an immutable row to `escrow_ledger` (balance before/after, reference, performer, IP/UA) |
| `appendEscrowAudit(client, entry)` | Appends a row to `audit_trail` (user, action, order, amount, IP, metadata) |
| `recordPaymentHeld(client, order, ctx)` | On order creation: increments each seller's `held_balance`, creates `escrow_payments` (HELD), logs `PAYMENT_HELD` ledger + audit entries |
| `releaseEscrowPayment(client, order, sellerId, amount, method, ctx)` | Moves the remaining releasable balance (`amount - refunded_amount`) from `held` to available/released, creates `settlement_releases` row, logs `RELEASE` ledger entry; guards against double release, frozen/refunded states, negative balances, and insufficient balance |
| `releaseOrderEscrow(client, order, method, ctx)` | Releases escrow for each seller on an order; the governed Finance caller separately marks the order `COMPLETED` after all payments are released |
| `refundEscrowPayment(client, order, sellerId, amount, type, ctx)` | Processes FULL/PARTIAL refunds: reduces `held_balance`, increases `refunded_balance`, updates `financial_state`, logs `REFUND`/`PARTIAL_REFUND` ledger + audit entries |
| `refundOrderPayments(client, order, type, ctx)` | Refunds escrow for every seller on an order; marks order `REFUNDED` once all payments are refunded |
| `freezeEscrowPayment(client, order, sellerId, ctx)` / `freezeOrderEscrow(...)` | Sets `financial_state = FROZEN`, creates `escrow_freezes` row, logs an `ADJUSTMENT`-type ledger entry with zero amount delta |
| `unfreezeEscrowPayment(client, order, sellerId, ctx)` | Resolves the active `escrow_freezes` row, restores `financial_state = HELD`, and logs zero-amount ledger/audit markers so seller-wins dispute resolution remains traceable and releasable |
| `adjustEscrowPayment(client, order, sellerId, amount, direction, ctx)` | Admin-only CREDIT/DEBIT correction to an escrow payment's held amount; creates `escrow_adjustments` row; rejects negative-balance or zero-out results |
| `releaseEscrowFundsJob()` | Every five minutes by default: finds non-COD `DELIVERED` orders past the configured window from their `DELIVERED` tracking event and moves them to `HANDOVER_VERIFIED` for Finance review; it does not release funds |
| `loadSellerWallet(sellerId)` | Returns the seller's `seller_wallets` row |
| `loadSellerEscrowActivity(sellerId, filters)` | Returns filtered/limited `escrow_ledger` rows joined with payment/settlement status for a seller |
| `loadSellerPendingSettlements(sellerId)` | Returns escrow payments awaiting Finance release with the expected Finance-review time |
| `loadAdminEscrowOverview()` | Aggregates escrow balances and returns verified orders awaiting Finance review in the Payments release queue |
| `loadAdminEscrowLedger(filters)` | Returns filtered/limited ledger rows (by order, type, seller) with performer name and current financial state |
| `loadAdminSettlements(filters)` | Returns `settlement_releases` rows with seller display name, optionally filtered by seller (reused by seller settlements endpoint) |
| `loadAdminEscrowMonitoring()` | Returns large transactions (≥ `ESCROW_LARGE_TRANSACTION_THRESHOLD`), per-seller refund rates, open `seller_risk_flags`, and high-risk/suspended accounts |
| `loadSellerEscrowReports(sellerId, month)` / `loadAdminEscrowReports(month)` | Monthly financial report aggregates (released funds, refund totals, gross volume, settlement metrics) |

### 4.5 Admin Desktop App — Key Modules (`admin_electron/`)

| Module / Component | File | Purpose |
|---|---|---|
| `secureStore` | `admin_electron/main/secureStore.ts` | OS-level token encryption via Electron `safeStorage` (Windows DPAPI, macOS Keychain). Zero raw tokens exposed to renderer. |
| `apiClient` | `admin_electron/main/apiClient.ts` | Main-process HTTPS client injecting credentials, handling proxy/retries, and mapping errors to sanitized renderer types. |
| `ipcHandlers` | `admin_electron/main/ipcHandlers.ts` | Main-process IPC dispatch with Zod 4 schema validation across all `ADMIN_CHANNELS`. |
| `contextBridge` | `admin_electron/preload/index.ts` | Preload bridge exposing `window.adminApi` safely with context isolation and sandboxing; includes authorized enrollment provisioning, list, detail, and revoke methods. |
| `App` (State Machine) | `admin_electron/renderer/src/App.tsx` | View state machine managing `CHECKING_SESSION`, `LOGIN`, `REGISTER`, `ASSIGNMENT_REQUIRED`, and `ADMIN_SHELL`. |
| `AdminShell` | `admin_electron/renderer/src/views/AdminShell.tsx` | Main shell with dynamic navigation filtering: renders only teams/modules matching `user.assignmentContext.modules`. |
| `AdminTeamView` | `admin_electron/renderer/src/views/AdminTeamView.tsx` | Governed administrative workforce view with assignment lifecycle controls, invitation management, and permission-scoped enrollment credential analytics. |
| `DashboardView` | `admin_electron/renderer/src/views/DashboardView.tsx` | Platform pulse, KPI metric cards (buyers, sellers, orders, disputes, deletion queue) via `GET /api/admin/overview`. |
| `OrdersView` | `admin_electron/renderer/src/views/OrdersView.tsx` | Order list, search, status filters, order detail drawer, and status transitions under the **Job 2.5 Order-Team Safety Rule**. |
| `DisputesView` | `admin_electron/renderer/src/views/DisputesView.tsx` | Dispute queue, evidence inspector, case notes, and admin investigation status updates. |
| `UsersView` | `admin_electron/renderer/src/views/UsersView.tsx` | Platform user directory, search, role filters, and verification toggling. |
| `AssignmentRequiredView` | `admin_electron/renderer/src/views/AssignmentRequiredView.tsx` | Code redemption view for unassigned administrators to enter their invitation/access code and activate their assignment. |
| `LogisticsTab` | `admin_app.py` | Logistics summary + courier assignment form |

### 4.5.1 Current Store Hub and Admin integration surface

The Store Hub is implemented as a business-scoped workforce and operations portal, while Admin Electron is an authorized review/control client. They share backend and database contracts but not authority. The Electron renderer calls typed preload IPC; main-process handlers validate requests and use the authenticated backend client. Backend middleware recomputes assignment, module, permission, and business scope for every protected operation.

| Concern | Implementation | Authority boundary |
|---|---|---|
| Owner registration and review | `backend/src/routes/storeHub.routes.cjs`, `StoreHubRegistrationController`, `StoreHubRegistrationService`, `StoreHubRegistrationRepository`; Electron `StoreHubRegistrationsView.tsx` | Owner submits; Store Hub & Account Operations reviews only submitted/in-review records. Readiness checks fail closed. |
| Manager provisioning and workforce | `StoreHubWorkforceController/Service/Repository`; `/api/store-hub/setup/redeem*`, workforce routes; `StoreHubRegistrationsView.tsx` | Authorized Admin provisions the designated Manager after approval; one-time setup flow establishes credentials and employee identity. Manager controls business-scoped workforce. |
| Business catalog | `StoreHubCatalogController/Service/Repository`; `/api/store-hub/catalog`; Manager/Seller Store Hub UI | Manager owns business catalog operations; Seller access is bounded by business membership and route policy. |
| Payout destination | `StoreHubPayoutController/Service/Repository`; Store Hub payout routes and Admin payout review routes; `StoreHubPayoutsView.tsx` | Manager submits/maintains business destination; Finance view/review permission is explicit and does not authorize escrow movement. |
| Manager recovery | Recovery routes and `StoreHubManagerRecoveryView.tsx` | Trust & Safety has explicit view/decision permissions; recovery is audited and bounded to a business. |
| Existing-account transition | `StoreHubAccountTransitionController/Service/Repository`; account-transition case routes and view | Phase C authorization provider is absent by default; routes remain closed. Existing accounts are not silently migrated. |
| Evidence documents | Registration document routes and repository/service | Private authenticated access, review status, soft removal/audit, and separately gated permanent purge. |

Admin team policy is defined in `backend/middleware/adminPolicy.cjs`; Electron team IDs and typed channels are in `admin_electron/shared/ipc-contracts.ts`. Canonical team rename/addition is recorded by `scripts/migrations/20261011_admin_team_structure.sql`; Finance payout grants by `scripts/migrations/20261014_admin_finance_payout_permission_backfill.sql`. Other relevant Store Hub schema evolution is tracked in `scripts/migrations/20260927_store_hub_*`, `20260928_store_hub_business_data_stage4.sql`, `20260929_store_hub_product_catalog_stage4.sql`, and the `20261011_store_hub_*` / `20261012_store_hub_document_permanent_purge.sql` migrations. A committed migration is not proof of application to a particular environment.

Known UI/backend state mismatch: the registration detail UI can expose approval/rejection controls for `PENDING`, while `StoreHubRegistrationService.reviewRegistration()` permits only `SUBMITTED` or `UNDER_REVIEW`. The backend guard is intentional; the UI should reflect the eligibility state. Verified records must remain discoverable through the verified/all filters and must not be mistaken for an unsubmitted review item. A verified registration also does not prove Manager setup invitation redemption.

### 4.6 Chatbot Microservice — Key Modules

| Module / Function | File | Purpose |
|---|---|---|
| `gemini_model` | `trustnest_chatbot/app.py` | Gemini 2.0 Flash model instance (initialized if `GOOGLE_API_KEY` set) |
| `get_chatbot_reply(message)` | `trustnest_chatbot/app.py` | Primary dispatch — Gemini if available, else auto-reply |
| `get_auto_reply(message)` | `trustnest_chatbot/app.py` | Keyword fallback — priority-sorted by longest matching keyword |
| `LINK_FALLBACK_RESPONSES` | `trustnest_chatbot/app.py` | 14 route-aware responses (login, register, orders, disputes, etc.) |
| `FALLBACK_RESPONSES` | `trustnest_chatbot/app.py` | ~100-entry keyword dict covering shopping, payments, disputes, security |
| `POST /chatbot` | `trustnest_chatbot/app.py` | Main chatbot endpoint — accepts `{ message }`, returns `{ reply }` |
| `GET /` | `trustnest_chatbot/app.py` | Health check — returns `"TrustNest Backend is Active"` |

---

## 5. Frontend Architecture

### 5.1 Application Entry & Provider Tree

```
main.jsx
  └── App.jsx
        └── BrowserRouter
              └── AuthProvider          ← JWT state, Google OAuth, session bootstrap
                    └── ThemeProvider   ← dark/light mode (localStorage)
                          └── CurrencyProvider  ← live FX rates + conversion
                                └── CartProvider  ← shopping cart (in-memory)
                                       └── SocketProvider  ← Socket.IO lifecycle
                                             └── NotificationProvider  ← user-scoped API + realtime state
                                                   └── Routes
                                                         └── ... page components
                                                   └── <Chatbot />  ← floating widget
```

### 5.2 Routing Architecture

| Route Pattern | Layout | Guard | Description |
|---|---|---|---|
| `/` | `Layout` | Public | Home page |
| `/products` | `Layout` | Public | Product catalog |
| `/products/:id` | `Layout` | Public | Product detail |
| `/cart` | `Layout` | Public | Shopping cart |
| `/login` | `Layout` | Public | Login page |
| `/register` | `Layout` | Public | Registration |
| `/forgot-password` | `Layout` | Public | Password reset request |
| `/reset-password` | `Layout` | Public | Password reset form |
| `/auth/callback` | `Layout` | Public | Google OAuth callback |
| `/seller/register-guide` | `Layout` | Public | Seller business-shop registration guide and process information; accessible while a buyer is authenticated |
| `/seller/login` | `SellerAuthLayout` | Public seller entry | Company-email/password and Google seller sign-in; buyer sessions require explicit logout confirmation |
| `/seller/register` | `SellerAuthLayout` | Public seller entry | Seller account creation and existing registration wizard; buyer sessions require explicit logout confirmation |
| `/seller/forgot-password` | `SellerAuthLayout` | Public seller entry | Seller password reset request |
| `/seller/reset-password` | `SellerAuthLayout` | Public seller entry | Seller password reset form |
| `/seller/auth/callback` | `SellerAuthLayout` | Public seller entry | Seller Google OAuth callback |
| `/buyer/dashboard` | `BuyerProtectedLayout` | `buyer` role | Authenticated buyer landing page (renders the buyer home experience after login/registration) |
| `/checkout` | `BuyerProtectedLayout` | `buyer` role | Checkout page |
| `/orders` | `BuyerProtectedLayout` | `buyer` role | Order list |
| `/orders/:id` | `BuyerProtectedLayout` | `buyer` role | Order detail |
| `/disputes` | `BuyerProtectedLayout` | `buyer` role | Dispute management |
| `/messages` | `ProtectedLayout` | Any auth | Messaging |
| `/profile` | `ProtectedLayout` | Any auth | Profile (shared buyer/seller) |
| `/feedback` | `ProtectedLayout` | Any auth | Feedback submission |
| `/seller/onboarding` | `SellerLayout` | Authenticated seller account | Five-step seller registration Steps 2–5; membership is created by Step 2 and sensitive actions are revalidated server-side |
| `/seller/dashboard` | `SellerProtectedLayout` | `seller` + onboarding complete | Seller home dashboard |
| `/seller/products` | `SellerProtectedLayout` | `seller` + onboarding complete | Product management (My Listings, Add/Edit Product, Inventory) |
| `/seller/orders` | `SellerProtectedLayout` | `seller` + onboarding complete | Order management |
| `/seller/customers` | `SellerProtectedLayout` | `seller` + onboarding complete | Customer management and ratings feed |
| `/seller/messages` | `SellerProtectedLayout` | `seller` + onboarding complete | Messaging |
| `/seller/analytics` | `SellerProtectedLayout` | `seller` + onboarding complete | Analytics |
| `/seller/settings` | `SellerProtectedLayout` | `seller` + onboarding complete | Settings center (Business Profile, Payout Setup, Personal Settings, Portal Theme) |
| `/seller/listings` | `SellerProtectedLayout` | `seller` + onboarding complete | Redirects to /seller/products?tab=listings |
| `/seller/inventory` | `SellerProtectedLayout` | `seller` + onboarding complete | Redirects to /seller/products?tab=inventory |
| `/seller/appearance` | `SellerProtectedLayout` | `seller` + onboarding complete | Redirects to /seller/settings?tab=appearance |
| `/seller/profile` | `SellerProtectedLayout` | `seller` + onboarding complete | Redirects to /seller/settings?tab=profile |

### 5.3 Context Architecture

#### `AuthContext`
- **State:** `user`, `loading`, `error`
- **Bootstrap:** On mount, reads token from `localStorage` → calls `GET /api/auth/me` → populates user state → initializes Socket.IO
- **Methods:** `login`, `register`, `logout`, `updateUser`, `refreshUser`, `handleGoogleCallback`
- **Token storage:** `localStorage` key: `authToken` (managed by `utils/authSession.js`)

#### `CurrencyContext`
- **State:** `currency` (selected ISO code), `rates` (FX rates object), `loading`
- **Data source:** `GET /api/currency/rates` — cached server-side via Redis with stale-aware response
- **Methods:** `convertPrice(amount, fromCurrency)` — converts to currently selected display currency
- **Persistence:** Selected currency stored in `localStorage`

#### `CartContext`
- **State:** `items[]` — `{ product, quantity, selectedVariant }`
- **Storage:** `localStorage` (persisted across sessions)
- **Note:** Cart is client-side only; server creates the order at checkout

#### `SocketContext`
- **Manages** Socket.IO client lifecycle — connects on login, disconnects on logout
- **Exposes** `socket` instance for child components to `useContext` and attach listeners

#### `NotificationContext`
- **Bootstrap:** For the authenticated `user.id`, requests `GET /api/notifications` and `GET /api/notifications/unread-count`.
- **Realtime:** Subscribes to `notification_received` on the existing authenticated socket; the payload's `userId` must equal the current authenticated user before it is displayed.
- **State:** Keeps notifications above layout/component remounts, merges by persisted notification `id`, and maintains unread count without duplicating repeated deliveries.
- **Read state:** `markRead()` calls `PATCH /api/notifications/:id/read`; `markAllRead()` calls `PATCH /api/notifications/read-all` and updates the local presentation optimistically.

#### `ThemeContext`
- 2026-09-04 — Authentication UX now uses a five-minute OTP TTL across registration, password login, Google login, and resend responses. Seller public auth styling now has explicit light/dark surfaces, mobile link visibility, stronger prompts, green completed onboarding progress, and dark ownership labels. (Author: GitHub Copilot; `backend/src/services/AuthService.cjs`, `src/components/auth/OtpVerificationModal.jsx`, `src/pages/auth/LoginPage.jsx`, `src/pages/auth/OAuthCallbackPage.jsx`, `src/pages/auth/RegisterPage.jsx`, `src/pages/seller/SellerLoginPage.jsx`, `src/pages/seller/SellerOnboardingPage.jsx`, `src/styles/seller-public.css`)

- **State:** `theme` — `'light'` | `'dark'`
- **Persistence:** `localStorage`

### 5.4 API Service Layer (`src/services/api.js`)

Centralized typed fetch wrapper with:
- Base URL resolution (`VITE_API_BASE` env → default `/api`)
- Automatic `Authorization: Bearer <token>` injection on authenticated calls
- JSON body serialization / FormData passthrough
- Error throwing on non-2xx status with JSON error body extraction

API modules exported:
- `authAPI` — login, register, me, updateProfile, updatePassword, OAuth
- `sellerOnboardingAPI` — get/resume state, save a versioned step, private document upload, and submit for review
- `productsAPI` — list, detail, reviews
- `sellerAPI` — dashboard, products (CRUD), orders, messages, analytics, listings
- `ordersAPI` — list, detail, create, confirm receipt, tracking
- `disputesAPI` — list, get, create, evidence
- `notificationsAPI` — list, unread count, mark one read, mark all read
- `messagesAPI` — conversations, send, attachments
- `paymentsAPI` — payment intent, confirm
- `addressesAPI` — CRUD, set default
- `feedbackAPI` — submit, mine

### 5.5 Component Hierarchy

```
Layout
├── Navbar
│   ├── BrandLogo
│   ├── Navigation links
│   ├── ThemeToggle
│   └── Auth controls (Avatar, logout)
├── <Outlet /> (page content)
└── Footer

Seller public transition boundary
├── SellerRegistrationGuidePage       (public information)
├── BuyerSellerTransitionGuard         (buyer logout confirmation)
├── SellerAuthLayout                   (dedicated seller shell)
└── SellerLoginPage / SellerRegistrationPage

SellerLayout
├── SellerNavbar (sidebar)
└── <Outlet />

Page Components
├── Shared UI: Button, Input, Modal, Avatar, Badge, Spinner
├── Buyer: ProductCard, EscrowBadge
├── Auth: GoogleSignInButton
└── Messages: PortalMessagesPage (shared buyer/seller)
```

### 5.6 UI/UX Design System & Component Conventions

**Design tokens** (`src/index.css`, Tailwind v4 `@theme`): an Amazon-style palette — `navy-950`→`navy-100` for text/surfaces, `gold-600`→`gold-100` for the primary accent/CTA color, plus semantic tokens `trust-green`, `danger`, `warning`, `info`. Typography is `font-display: "Poppins"` for headings and `font-body: "Inter"` for body text. Dark mode is a parallel override layer keyed on `[data-theme="dark"]` (not a separate token set), toggled by `ThemeContext` and persisted to `localStorage`.

**Trust-signal color convention (established P1.6):** the platform renders two distinct badge types that must never share a color, because they answer different questions:
- `TrustBadge.jsx` (seller-level — "is this seller good?"): emerald (`bg-emerald-100 text-emerald-800`) for verified/excellent/good, yellow for moderate, red for risky. Renders `null` when there is no real `isVerified`, `category`, or `score` behind it — the component does not render a placeholder trust signal.
- `.trust-badge` in `index.css` (transaction-level — "is this purchase protected?"), used by the shared `EscrowBardge.jsx` transaction surfaces: info-teal (`#007185` light / `#38bdf8` dark). The homepage `ProductCard.jsx` uses the same semantic distinction through its dedicated teal `tn-protection-badge`, while `TrustBadge.jsx` remains the emerald seller-level signal.

**Hero/marketing copy convention (established P1.6):** homepage and landing copy leads with customer intent (product category, price, comparison value) rather than platform security messaging. Escrow/payment-protection claims are retained as supporting reassurance positioned after the primary value proposition (e.g., the hero infobox beneath the CTA row in `HomePage.jsx`), not as the opening headline.

**Responsive nav-cluster convention (established P1.6):** any group of fixed-size interactive elements in the navbar (icon buttons, avatar, hamburger) carries `flex-shrink-0` so the browser reflows rather than compresses them when the group's authenticated-state width (theme toggle + notification bell + cart + avatar) approaches the viewport width. Only intentionally fluid elements (the search input) are allowed to shrink.

**Interactive-toggle accessibility convention (established P1.6):** buttons that toggle a panel's visibility (mobile hamburger, dropdown triggers) require both `aria-label` (or equivalent accessible name) and `aria-expanded` reflecting current state — `Navbar.jsx`'s hamburger button is the reference implementation.

**Seller account-transition convention (2026-08-27):** `BuyerSellerTransitionGuard` is the shared navigation boundary for actions that enter seller authentication or actual seller registration. It detects an authenticated buyer, prevents immediate route transfer, presents a semantic modal with visible focus and Escape/cancel behavior, and calls the existing `AuthContext.logout()` before navigating after confirmation. Informational seller routes, including `/seller/register-guide`, remain public. The guard is a client-side session transition control only; seller membership, company-email matching, Google verified-email matching, and seller-resource authorization remain backend-authoritative.

**Seller public visual convention (2026-08-27):** `SellerAuthLayout`, Seller Login, Seller Registration, and `SellerRegistrationGuidePage` use the existing TrustNest navy, gold, teal, emerald, Poppins, Inter, rounded-surface, form, and light/dark theme tokens through `src/styles/seller-public.css`; they do not create a second seller authorization or design-system contract.

**Seller registration guide layout convention (2026-08-27):** the public `/seller/register-guide` route opts into the `page-container--wide-guide` shell modifier, allowing the guide sections to use a 1440px desktop frame with responsive side gutters while the shared marketplace pages retain the standard 1280px container.

**Reference mockup:** a standalone `trustnest-ui-mockup.html` (dark-theme exploratory pass, produced during design review) documents an alternate card anatomy — rating/sold-count line, seller row, escrow-seal corner treatment — not yet implemented in `ProductCard.jsx`. Treat it as a design reference, not a shipped pattern; the shipped light/dark theme in `index.css` remains the source of truth for production styling.

---

## 6. Backend Architecture

### 6.1 Server Bootstrap Sequence

```
1. Load environment (.env via dotenv)
2. Initialize optional integrations (Stripe, AWS S3, Redis)
   └── Each fails gracefully with console warning + fallback mode
3. Create Express app + HTTP server + Socket.IO server
4. Register middleware: CORS, express.json(), express.urlencoded()
5. Register all routes (auth, products, orders, disputes, messages,
   seller, admin, payments, webhooks)
6. Configure Socket.IO authentication middleware (JWT)
7. Register Socket.IO connection handler
8. Start HTTP server on PORT
9. On server ready:
   ├── Run DB health check (SELECT 1)
   ├── Run all ensure*() migration functions (idempotent)
   ├── Process due account deletions
   ├── Process expired archived products
   └── Start background interval timers
```

### 6.2 Middleware Stack

| Middleware | Purpose |
|---|---|
| `cors(corsOptions)` | Whitelist-based CORS with OAuth-aware configuration |
| `express.json()` | Parse JSON request bodies |
| `express.urlencoded()` | Parse form-encoded bodies |
| `auth` (custom) | JWT verification + DB account lookup; attaches `req.user`; resolves `req.hasStoreHubRelationship` from `business_memberships` / `delivery_worker_memberships` (falls back to the `storeHub` JWT claim) |
| `requireRoles(...roles)` | Role-based route guard (`buyer`, `seller`, `admin`); the `buyer` branch skips Store Hub identities |
| `requireBuyerAccount` | Grants Buyer Portal API access only to non-Store-Hub accounts holding the buyer permission; returns 403 `STORE_HUB_ACCOUNT_BLOCKED` for Store Hub identities even when `users.role = 'buyer'` |
| `requireSellerType(...types)` | Enforces `seller_type` (`business`) |
| `requireQualifiedSeller` | Enforces `req.user.seller_can_sell === true` |
| `requireAdmin` | Enforces `req.user.role === 'admin'` |
| `requireActiveAssignment` | Enforces `admin_assignments.status === 'ACTIVE'`; returns 403 `ASSIGNMENT_REQUIRED` if unassigned |
| `requireModuleAccess(mod)` | Validates module is within assigned modules, canonical team modules, and canonical role modules |
| `requirePermissionCheck(perm, team)` | Validates specific permission in effective canonical permissions, optionally enforcing team boundary |
| `multer` variants | File upload parsing (product images, avatars, attachments, dispute evidence) |

### 6.3 Route Group Organization

```
server.cjs (10,600 lines)
│
├── Config & Initialization
├── Constants & Connection Pools
├── CORS Configuration
├── App & Server Setup
├── Auth Middleware & Governed Model A Engine
├── Helpers & Utilities
├── Database Ensure Functions / Migrations
│   ├── ensureUserProfileColumns()
│   ├── ensureAdminSystemTables()
│   └── ensureFeedbackTable()
├── Background Job Functions
│   ├── processDueAccountDeletions()
│   └── processExpiredArchivedProducts()
├── Currency Exchange Rate System
├── Seller Middleware & Helpers
├── ROUTES BLOCK
│   ├── Chatbot
│   ├── Health
│   ├── Currency Rates
│   ├── registerAuthRoutes(app, authDeps)
│   ├── registerAdminAssignmentRoutes(app)
│   ├── registerChatRoutes(app, chatDeps)
│   ├── registerVerificationRoutes(app, verificationDeps)
│   ├── registerAnalyticsAdminRoutes / registerAnalyticsRiskRoutes
│   ├── registerProductRoutes(app, productDeps)
│   ├── registerSellerCoreRoutes / registerSellerEngagementRoutes
│   └── registerBuyerRoutes(app, buyerDeps)
├── Socket.IO Setup
└── Server Listen + Startup
```

### 6.4 Database Connection

```javascript
// Connection pool configuration
const db = new Pool({
  connectionString: DATABASE_URL,  // or individual PG* env vars
  host, port, database, user, password,
  ssl: { rejectUnauthorized: false }  // required for Neon/cloud postgres
});
```

All queries use parameterized `$1, $2, ...` placeholders — protected against SQL injection.

### 6.5 Error Handling Pattern

```javascript
// Standard route error pattern
try {
  // ... business logic
  return res.json({ result });
} catch (err) {
  console.error('[RouteName]', formatError(err));
  return res.status(500).json({ message: 'User-friendly error message' });
}
```

The `formatError(err)` helper normalizes error objects for structured logging.

---

## 7. Database Schema

### 7.1 Entity Relationship Overview

```
users ──────────────────────────────────────────────────────────────────┐
  │                                                                       │
  ├─< products (seller_id)                                                │
  │     └─< order_items (product_id)                                     │
  │     └─< reviews (product_id)                                         │
  │                                                                       │
  ├─< orders (buyer_id)                                                   │
  │     ├─< order_items (order_id)                                       │
  │     ├─< order_tracking (order_id)                                    │
  │     ├─< order_tracking_locations (order_id)                          │
  │     ├─< disputes (order_id)                                          │
  │     │     └── evidence_files (order_id)                              │
  │     └─< reviews (order_id)                                           │
  │                                                                       │
  ├─< conversations (buyer_id, seller_id)                                │
  │     └─< messages (conversation_id, sender_id)                        │
  │                                                                       │
  ├─< feedback_entries (user_id)                                         │
  ├─< addresses (user_id)                                                │
  ├─< admin_assignments (user_id, assigned_by, invite_id, code_id)       │
  ├─< admin_codes (created_by, used_by, revoked_by)                      │
  ├─< admin_invites (created_by, used_by, revoked_by)                    │
  ├─< admin_seller_actions (seller_id, admin_id)                        │
  │                                                                       │
  └─< seller_wallets (seller_id)                                         │
```

### 7.2 Table Definitions

#### `users`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID | PK, DEFAULT gen_random_uuid() | |
| `name` | TEXT | NOT NULL | |
| `first_name`, `middle_name`, `last_name` | TEXT | First/last required for seller Step 1; middle optional | Account identity is distinct from business identity |
| `email` | TEXT | NOT NULL UNIQUE | |
| `password_hash` | TEXT | NOT NULL | bcrypt |
| `role` | TEXT | CHECK (buyer\|seller\|admin) | Default: buyer |
| `admin_role` | TEXT | CHECK (9 values) | NULL for non-admins |
| `admin_department` | TEXT | | |
| `seller_type` | TEXT | CHECK (business) | NULL for buyers |
| `seller_onboarding_completed` | BOOLEAN | NOT NULL | Default: false |
| `seller_can_sell` | BOOLEAN | NOT NULL | Default: false |
| `store_name` | TEXT | | |
| `avatar_url` | TEXT | | S3 URL or ui-avatars fallback |
| `google_id` | TEXT | UNIQUE | Google OAuth ID |
| `deletion_scheduled_for` | TIMESTAMPTZ | | +30 days from request |
| `deleted_at` | TIMESTAMPTZ | | Permanent deletion timestamp |
| `is_verified` | BOOLEAN | NOT NULL | Default: false |
| `avg_rating` | NUMERIC(3,2) | NOT NULL | Default: 0 |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | Auto-updated by trigger |

Seller account contact verification is tracked separately with `email_verification_status`/`email_verified_at` and `phone_verification_status`/`phone_verified_at`; an unverified phone is never treated as trusted onboarding evidence.

#### Seller onboarding tables

| Table | Responsibility |
|---|---|
| `seller_onboarding_applications` | Versioned five-step state, encrypted compliance identifiers, status transitions, rejection reason, and activation flag per seller |
| `business_ownership` | Owner/authorized-representative relationship, encrypted government ID, authorization type/document, and review status per business |
| `beneficial_owners` | Normalized full name, ownership percentage, and review state for applicable businesses |
| `seller_payout_accounts` | Structured bank-account method currently enabled for manual review, encrypted account identifier, last-four mask, PHP constraint, verification actor/status, and active-account uniqueness |

**Indexes:** `role`, `admin_role`, `google_id` (unique partial)

#### `products`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `seller_id` | UUID FK → users | |
| `name` | TEXT NOT NULL | |
| `category` | TEXT NOT NULL | Default: 'Furniture' |
| `condition` | TEXT | CHECK (NEW\|USED) |
| `price` | NUMERIC(12,2) | PHP marketplace price |
| `seller_currency` | TEXT | Server-enforced PHP for this Davao deployment |
| `seller_price` | NUMERIC(12,2) | Seller-entered price in PHP |
| `discount` | INTEGER | 0–100% |
| `stock` | INTEGER | >= 0 |
| `images` | TEXT[] | Array of S3 URLs |
| `specs` | JSONB | Array of spec objects |
| `variants` | JSONB | Array of variant objects |
| `is_active` | BOOLEAN | Default: true |
| `archived_at` | TIMESTAMPTZ | Soft delete timestamp |
| `archive_expires_at` | TIMESTAMPTZ | Purge deadline |

**Indexes:** `seller_id`, `(is_active, category)`, `created_at DESC`, `price`, `avg_rating DESC`

#### `orders`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | Human-readable order ID |
| `buyer_id` | UUID FK → users | |
| `status` | TEXT | 12-value lifecycle enum |
| `subtotal` | NUMERIC(12,2) | |
| `total` | NUMERIC(12,2) | |
| `payment_intent_id` | TEXT | Stripe PI ID |
| `created_at` | TIMESTAMPTZ | |

#### `disputes` (Phase 4)
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `order_id` | TEXT FK → orders | |
| `buyer_id` | UUID FK → users | |
| `seller_id` | UUID FK → users | |
| `status` | TEXT | OPEN, UNDER_REVIEW, WAITING_FOR_SELLER_RESPONSE, INVESTIGATION, RESOLUTION_PENDING, RESOLVED, CLOSED, APPEALED |
| `category` | TEXT | WRONG_ITEM, DAMAGED_PRODUCT, etc. |
| `requested_resolution` | TEXT | |
| `seller_response` | TEXT | |

#### `dispute_evidence` (Phase 4)
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `dispute_id` | UUID FK → disputes | |
| `uploaded_by` | UUID FK → users | |
| `file_url` | TEXT | |
| `file_type` | TEXT | |

#### `dispute_messages` (Phase 4)
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `dispute_id` | UUID FK → disputes | |
| `sender_id` | UUID FK → users | |
| `message` | TEXT | |
| `is_internal_note` | BOOLEAN | |

#### `dispute_resolutions` (Phase 4)
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `dispute_id` | UUID FK → disputes | |
| `resolution_type` | TEXT | BUYER_WINS, SELLER_WINS, PARTIAL_SETTLEMENT, etc. |
| `refund_amount` | NUMERIC | |

#### `dispute_appeals` (Phase 4)
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `dispute_id` | UUID FK → disputes | |
| `status` | TEXT | SUBMITTED, IN_REVIEW, APPROVED, REJECTED, CLOSED |

#### `conversations`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `buyer_id` | UUID FK → users | |
| `seller_id` | UUID FK → users | |
| `product_id` | UUID FK → products | Context product |
| `updated_at` | TIMESTAMPTZ | Used for inbox sorting |

#### `messages`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `conversation_id` | UUID FK → conversations | |
| `sender_id` | UUID FK → users | |
| `content` | TEXT | |
| `attachment_url` | TEXT | S3 URL |
| `deleted_at` | TIMESTAMPTZ | Soft delete |

#### `seller_wallets` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `seller_id` | UUID FK → users | NOT NULL UNIQUE | one wallet per seller |
| `available_balance` | NUMERIC(14,2) | NOT NULL DEFAULT 0, CHECK >= 0 | withdrawable funds |
| `held_balance` | NUMERIC(14,2) | NOT NULL DEFAULT 0, CHECK >= 0 | funds in active escrow |
| `released_balance` | NUMERIC(14,2) | NOT NULL DEFAULT 0, CHECK >= 0 | lifetime released total |
| `refunded_balance` | NUMERIC(14,2) | NOT NULL DEFAULT 0, CHECK >= 0 | lifetime refunded total |
| `created_at` / `updated_at` | TIMESTAMPTZ | NOT NULL | `updated_at` auto-set by trigger |

**Indexes:** `seller_id`. **Invariant:** `CHECK` constraints on every balance column make negative balances impossible at the DB layer; all mutations go through `getWalletForUpdate()` (`SELECT ... FOR UPDATE`) inside a transaction.

#### `escrow_payments` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | NOT NULL, ON DELETE CASCADE | |
| `seller_id` | UUID FK → users | NOT NULL | |
| `buyer_id` | UUID FK → users | NOT NULL | |
| `amount` | NUMERIC(14,2) | NOT NULL, CHECK >= 0 | this seller's share of the order total |
| `refunded_amount` | NUMERIC(14,2) | NOT NULL DEFAULT 0, CHECK >= 0 | cumulative refunded |
| `financial_state` | TEXT | CHECK IN (`HELD`, `PENDING_RELEASE`, `RELEASED`, `REFUNDED`, `PARTIALLY_REFUNDED`, `FROZEN`) | financial state — independent of `orders.status` |
| `created_at` / `updated_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** UNIQUE `(order_id, seller_id)`, `(order_id, seller_id)`, `(seller_id, financial_state)`, `(financial_state, order_id)`.

#### `escrow_ledger` *(Phase 3 — immutable accounting history)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | ON DELETE SET NULL | |
| `seller_id` / `buyer_id` | UUID FK → users | ON DELETE SET NULL | |
| `transaction_type` | TEXT | CHECK IN (`PAYMENT_HELD`, `RELEASE`, `REFUND`, `PARTIAL_REFUND`, `ADJUSTMENT`, `REVERSAL`) | |
| `amount` | NUMERIC(14,2) | NOT NULL, CHECK >= 0 | |
| `balance_before` / `balance_after` | NUMERIC(14,2) | NOT NULL, CHECK >= 0 | seller's `held_balance` before/after this entry |
| `reference_id` | TEXT | | links to `settlement_releases.id`, `escrow_refunds.id`, `escrow_adjustments.id`, `escrow_freezes.id`, or `order_id` |
| `notes` | TEXT | | human-readable description |
| `performed_by` | UUID FK → users | ON DELETE SET NULL | NULL for system/automated entries |
| `ip_address` | INET | | |
| `user_agent` | TEXT | | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(order_id, created_at DESC)`, `(seller_id, created_at DESC)`, `(transaction_type, created_at DESC)`, `reference_id`. **No `updated_at` and no UPDATE/DELETE paths exist in application code** — rows are append-only by design.

#### `settlement_releases` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | NOT NULL, ON DELETE CASCADE | |
| `seller_id` | UUID FK → users | NOT NULL | |
| `amount` | NUMERIC(14,2) | NOT NULL, CHECK > 0 | |
| `release_method` | TEXT | CHECK IN (`AUTO`, `MANUAL`, `ADMIN_OVERRIDE`) | Legacy values remain schema-valid; active manual release uses `MANUAL` for Finance & Escrow. The scheduled 72-hour job does not release funds. |
| `status` | TEXT | CHECK IN (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), DEFAULT `COMPLETED` | |
| `released_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `created_at` / `updated_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(seller_id, created_at DESC)`, `order_id`, `status`. **Unique partial index** `(order_id, seller_id) WHERE status = 'COMPLETED'` prevents double release for the same order/seller pair (bootstrapped dynamically as a separate unique index in `server.cjs`).

#### `escrow_refunds` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | NOT NULL, ON DELETE CASCADE | |
| `seller_id` | UUID FK → users | NOT NULL | |
| `amount` | NUMERIC(14,2) | NOT NULL, CHECK > 0 | |
| `refund_type` | TEXT | CHECK IN (`FULL`, `PARTIAL`) | |
| `status` | TEXT | CHECK IN (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), DEFAULT `COMPLETED` | |
| `reason` | TEXT | | |
| `performed_by` | UUID FK → users | ON DELETE SET NULL | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(order_id, seller_id)`, `created_at DESC`. **Unique partial indexes:** one `FULL` refund per `(order_id, seller_id)` and `PARTIAL` refunds unique by `(order_id, seller_id, amount)` (both bootstrapped dynamically in `server.cjs`) — prevents accidental duplicate refund submissions.

#### `escrow_freezes` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | NOT NULL, ON DELETE CASCADE | |
| `seller_id` | UUID FK → users | NOT NULL | |
| `status` | TEXT | CHECK IN (`FROZEN`, `UNFROZEN`, `RESOLVED`), DEFAULT `FROZEN` | |
| `reason` | TEXT | | |
| `performed_by` | UUID FK → users | ON DELETE SET NULL | |
| `resolved_at` / `resolved_by` | TIMESTAMPTZ / UUID FK → users | | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(order_id, seller_id)`, `status`. **Unique partial index** `(order_id, seller_id) WHERE status = 'FROZEN'` (bootstrapped dynamically in `server.cjs`) — only one active freeze per escrow payment.

#### `escrow_adjustments` *(Phase 3)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `order_id` | TEXT FK → orders | NOT NULL, ON DELETE CASCADE | |
| `seller_id` | UUID FK → users | NOT NULL | |
| `amount` | NUMERIC(14,2) | NOT NULL, CHECK > 0 | |
| `direction` | TEXT | CHECK IN (`CREDIT`, `DEBIT`) | |
| `reason` | TEXT | | |
| `performed_by` | UUID FK → users | ON DELETE SET NULL | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(order_id, seller_id)`, `created_at DESC`.

#### `audit_trail` *(Phase 3 — platform-wide action log)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `user_id` | UUID FK → users | ON DELETE SET NULL | actor (NULL = system) |
| `action` | TEXT | NOT NULL | e.g. `PAYMENT_HELD`, `FUND_RELEASED`, `REFUND_ISSUED`, `ESCROW_FROZEN`, `ESCROW_ADJUSTED` |
| `order_id` | TEXT FK → orders | ON DELETE SET NULL | |
| `amount` | NUMERIC(14,2) | | nullable |
| `ip_address` | INET | | |
| `user_agent` | TEXT | | |
| `metadata` | JSONB | NOT NULL DEFAULT '{}' | action-specific context (e.g. `sellerId`, `releaseMethod`, `settlementId`) |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**Indexes:** `(user_id, created_at DESC)`, `(order_id, created_at DESC)`, `(action, created_at DESC)`.

#### `admin_assignments` *(Job 2.6 — Governed Model A)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `user_id` | UUID FK → users | NOT NULL, ON DELETE CASCADE | |
| `team` | TEXT | NOT NULL, CHECK IN (`TRUST_SAFETY_AND_RESOLUTION`, `MARKETPLACE_AND_CATALOG`, `STORE_HUB_AND_ACCOUNT_OPERATIONS`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) | Assigned operational domain; historical F&L/Merchant labels are not current assignment values |
| `functional_role` | TEXT | NOT NULL, CHECK IN (`TEAM_MEMBER`, `TEAM_LEADER`, `PLATFORM_ADMINISTRATOR`) | Operational authority tier |
| `modules` | TEXT[] | NOT NULL DEFAULT '{}' | Granted module capabilities |
| `permissions` | JSONB | NOT NULL DEFAULT '[]'::JSONB | Granted permission capabilities |
| `status` | TEXT | NOT NULL DEFAULT 'ACTIVE', CHECK IN (`ACTIVE`, `SUSPENDED`, `REVOKED`) | Assignment lifecycle status |
| `assigned_by` | UUID FK → users | ON DELETE SET NULL | Creator provenance (NULL = system bootstrap) |
| `invite_id` | UUID FK → admin_invites | ON DELETE SET NULL | Source invite if redeemed via email invite |
| `code_id` | UUID FK → admin_codes | ON DELETE SET NULL | Source access code if redeemed via break-glass code |
| `assigned_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `suspended_at` / `suspended_by` | TIMESTAMPTZ / UUID | ON DELETE SET NULL | Suspension metadata |
| `revoked_at` / `revoked_by` | TIMESTAMPTZ / UUID | ON DELETE SET NULL | Revocation metadata |

**Indexes & Invariants:**
- `idx_one_active_per_admin`: UNIQUE partial index on `(user_id) WHERE status = 'ACTIVE'` (enforces **INV-A**: exactly one active assignment per administrator).
- `idx_one_active_team_leader_per_team`: UNIQUE partial index on `(team, functional_role) WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER'` (enforces **INV-M**: exactly one active Team Leader per functional team).
- `idx_admin_assignments_user_active`, `idx_admin_assignments_team_active`, `idx_admin_assignments_team_role_active`.

#### `admin_invites` *(Updated Job 2.6)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `email` | TEXT | NOT NULL | Invitee company email |
| `invite_code_hash` | TEXT | NOT NULL UNIQUE | SHA-256 hash of 10-digit invite code |
| `admin_role` | TEXT | NOT NULL DEFAULT 'ADMIN' | Canonical Model A identity |
| `target_team` | TEXT | CHECK IN canonical teams | Destination team assignment |
| `target_functional_role` | TEXT | CHECK IN canonical roles | Destination functional role |
| `target_modules` | TEXT[] | DEFAULT '{}' | Pre-assigned module list |
| `target_permissions` | JSONB | DEFAULT '[]'::JSONB | Pre-assigned permission list |
| `created_by_team` | TEXT | | Inviter's team provenance |
| `created_by_role` | TEXT | | Inviter's role provenance |
| `created_by` / `used_by` | UUID FK → users | ON DELETE SET NULL | Provenance tracking |
| `expires_at` / `revoked_at` | TIMESTAMPTZ | | Expiry and revocation tracking |

#### `admin_codes` *(Updated Job 2.6)*
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID PK | DEFAULT gen_random_uuid() | |
| `access_code_hash` | TEXT | NOT NULL UNIQUE | SHA-256 hash of access code |
| `admin_role` | TEXT | NOT NULL DEFAULT 'ADMIN' | Canonical Model A identity |
| `target_team` | TEXT | CHECK IN canonical teams | Destination team assignment |
| `target_functional_role` | TEXT | CHECK IN canonical roles | Destination functional role |
| `target_modules` | TEXT[] | DEFAULT '{}' | Pre-assigned module list |
| `target_permissions` | JSONB | DEFAULT '[]'::JSONB | Pre-assigned permission list |
| `intended_email` | TEXT | Nullable for legacy; required for new | Mandatory email binding (**INV-P**) |
| `created_by_team` | TEXT | | Creator's team provenance |
| `created_by_role` | TEXT | | Creator's role provenance |
| `created_by` / `used_by` | UUID FK → users | ON DELETE SET NULL | Provenance tracking |
| `expires_at` / `revoked_at` | TIMESTAMPTZ | | Expiry and revocation tracking |

### 7.3 Runtime Schema Migrations

The `ensure*()` functions run on server startup (idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`).

| Function | Manages |
|---|---|
| `ensureUserProfileColumns()` | Extended profile fields, deletion tracking, OAuth columns |
| `ensureAdminSystemTables()` | `admin_codes`, `admin_invites`, `admin_seller_actions` schema updates |
| `ensureGoogleOAuthColumns()` | Adds `google_id` to users |
| `ensureProductColumns()` | PHP seller-pricing columns, currency constraint, archive columns |
| `ensureMessageColumns()` | Attachment fields, edit/delete fields |
| `ensureOrderCheckoutKeyColumn()` | Adds `orders.checkout_key` and the buyer-scoped partial unique index used for checkout idempotency |
| `ensureEscrowFinancialTables()` *(Phase 3)* | Creates `seller_wallets`, `escrow_payments`, `escrow_ledger`, `settlement_releases`, `escrow_refunds`, `escrow_freezes`, `escrow_adjustments`, `audit_trail`, the `escrow_records` view, their indexes, and the `seller_wallets` `updated_at` trigger — idempotent, safe to run even if `schema.sql` already created these tables |
| `ensureSellerBusinessTables()` *(2026-08-26)* | Creates/reconciles `businesses`, `business_memberships`, and `seller_invitations`, then deterministically backfills existing seller users as owner memberships; incomplete legacy store identity is marked `REVIEW_REQUIRED` |
| `ensureSellerOnboardingTables()` *(2026-08-27)* | Creates the versioned five-step application, ownership/beneficial-owner records, and PHP-only payout accounts used by the new seller registration flow |

---

## 8. Authentication & Authorization

### 8.1 Standard Auth Flow

```
Client                           Server
  │                                │
  │── POST /api/auth/login ────────►│
  │   { email, password }          │
  │                                 │── SELECT user WHERE email = $1
  │                                 │── bcrypt.compare(password, hash)
  │                                 │── jwt.sign({ id, email, role, ... }, JWT_SECRET, { expiresIn: '7d' })
  │◄─ { token, user } ─────────────│
  │                                 │
  │── GET /api/auth/me ────────────►│
  │   Authorization: Bearer <token> │
  │                                 │── jwt.verify(token, JWT_SECRET)
  │                                 │── SELECT user FROM db (live DB check)
  │◄─ { user } ─────────────────── │
```

**JWT Payload:**
```json
{
  "id": "uuid",
  "email": "user@example.com",
  "role": "buyer|seller|admin",
  "adminRole": "ADMIN|null",
  "jti": "unique-token-id",
  "sellerType": "business|null",
  "sellerCanSell": true,
  "businessId": "uuid|null",
  "membershipId": "uuid|null",
  "membershipRole": "OWNER|MANAGER|STAFF|null",
  "sellerAccountId": "uuid|null",
  "iat": 1234567890,
  "exp": 1235172690
}
```

**Auth middleware** performs a live DB lookup on every authenticated request to check if account exists and is not deleted. Under **Governed Model A (Assignment-Governed Unified Admin Authorization)**, `users.role = 'admin'` establishes identity, while operational capability is governed by `admin_assignments` binding users to a functional team and role. An unassigned admin enters `ASSIGNMENT_REQUIRED` and is denied operational access.

### 8.1.1 Seller Portal session flow

The Seller Portal uses `/seller/login`, `/seller/register`, `/seller/forgot-password`, and `/seller/auth/callback` as its normal entry points. A seller password login authenticates the user first, then resolves active membership rows from PostgreSQL. One active membership is embedded in the session context automatically; multiple memberships return a server-generated list and require `POST /api/auth/seller/context`. That endpoint accepts a requested business ID only after matching it to the authenticated user's active memberships.

Seller requests are revalidated against live membership/business state by `requireSellerType()`. The selected membership must remain active, the business must remain active and non-suspended, the preserved owner must remain a seller and non-suspended, and the member email must still exactly match the normalized membership company email. Existing seller resource queries receive the business owner's `seller_account_id`, preserving `seller_id` ownership and financial semantics. Owner-only actions include onboarding, verification submission, and employee invitations; managers may invite staff/managers, while staff cannot create invitations.

### 8.2 Google OAuth 2.0 Flow

Three outcomes are possible from `_handleGoogleUser()`: new-user registration ticket, OTP gate (existing user without a valid trusted device), or direct session (existing user with a valid trusted device). The save-device prompt is shown by `OAuthCallbackPage` after OTP is verified.

```
Browser                        Express Server                      Google
  │                                 │                                 │
  │── GET /api/auth/google ─────────►                                 │
  │   ?portal=buyer                 │── Read deviceToken from query   │
  │   &deviceToken=<stored|absent>  │── Generate state nonce          │
  │                                 │── Store stateData in Redis      │
  │                                 │   { portal, deviceToken,        │
  │                                 │     intendedEmail, nonce, ... } │
  │◄─ 302 Redirect ─────────────────│                                 │
  │                                 │                                 │
  │── (follow redirect) ────────────────────────────────────────────►│
  │                                 │                                 │── Auth prompt
  │◄─ (OAuth code + state) ──────────────────────────────────────────│
  │                                 │                                 │
  │── GET /api/auth/google/callback ►                                 │
  │   ?code=...&state=...           │── Validate state (CSRF + nonce) │
  │                                 │── Exchange code for Google token│
  │                                 │── Load stateData from Redis     │
  │                                 │                                 │
  │                                 │── _handleGoogleUser():          │
  │                                 │                                 │
  │                                 │   ┌─ NEW USER? ────────────────┐│
  │                                 │   │ return googleTicket redirect││
  │                                 │   └────────────────────────────┘│
  │                                 │                                  │
  │                                 │   ┌─ EXISTING USER ────────────┐│
  │                                 │   │                            ││
  │                                 │   │ stateData.deviceToken?     ││
  │                                 │   │   └─ _verifyTrustedDevice()││
  │                                 │   │        ├─ VALID ──────────►│ return { token,
  │                                 │   │        │                   ││         trustedDevice: true }
  │                                 │   │        └─ INVALID/ABSENT   ││
  │                                 │   │             │              ││
  │                                 │   │         Generate OTP       ││
  │                                 │   │         Store Redis session ││
  │                                 │   │         purpose:           ││
  │                                 │   │          google_login_2fa  ││
  │                                 │   │         _sendOtpEmail()    ││
  │                                 │   │         return {           ││
  │                                 │   │           otpRequired:true ││
  │                                 │   │           otpSessionId     ││
  │                                 │   │         }                  ││
  │                                 │   └────────────────────────────┘│
  │                                 │                                  │
  │   ┌── Trusted device path ──────────────────────────────────────┐ │
  │◄──┤ 302 → /auth/callback?token=...&trustedDevice=true           │ │
  │   │ OAuthCallbackPage: handleGoogleCallback(token) → dashboard  │ │
  │   └─────────────────────────────────────────────────────────────┘ │
  │                                                                    │
  │   ┌── New user path ────────────────────────────────────────────┐ │
  │◄──┤ 302 → /auth/callback?googleTicket=...                       │ │
  │   │ OAuthCallbackPage: navigate to /register?googleTicket=...   │ │
  │   └─────────────────────────────────────────────────────────────┘ │
  │                                                                    │
  │   ┌── OTP gate path ────────────────────────────────────────────┐ │
  │◄──┤ 302 → /auth/callback?otpRequired=true&otpSessionId=...      │ │
  │   │ OAuthCallbackPage: render <OtpVerificationModal>            │ │
  │   │                                                             │ │
  │   │  User enters OTP code                                       │ │
  │   │  POST /api/auth/verify-otp                                  │ │
  │   │    purpose: google_login_2fa                                │ │
  │   │    → { token, user }                                        │ │
  │   │                                                             │ │
  │   │  handleGoogleCallback(token)                                │ │
  │   │                                                             │ │
  │   │  Render <SaveDeviceModal>                                   │ │
  │   │    "Yes" → POST /api/auth/save-device                       │ │
  │   │              { userId, portal }                             │ │
  │   │            → { deviceToken }                                │ │
  │   │            setDeviceToken(userId, portal, deviceToken)      │ │
  │   │            stored in localStorage: tn_dt_<portal>_<userId>  │ │
  │   │    "No"  → navigate to dashboard (no token stored)          │ │
  │   └─────────────────────────────────────────────────────────────┘ │
```

For Seller Portal OAuth, the initial request must include the entered company email. The server verifies that this email already belongs to an active seller membership or a verified-business invitation, stores it in the short-lived Redis OAuth state, and sends it as an advisory `login_hint`. The callback requires Google's verified profile email to exactly match the state email, then rechecks the membership/invitation before linking or creating the employee account. A seller cannot create a business from a frontend company name, `login_hint`, hosted-domain claim, or arbitrary business ID.

**Google OAuth paths summary (as-built):**

| Scenario | Callback redirect params | `OAuthCallbackPage` action |
|---|---|---|
| New user | `?googleTicket=<id>&portal=buyer` | Navigate to `/register?googleTicket=…` |
| Existing user — valid trusted device | `?token=<jwt>&trustedDevice=true` | `handleGoogleCallback(token)` → dashboard |
| Existing user — no/invalid device token | `?otpRequired=true&otpSessionId=<id>&maskedEmail=…` | Show `<OtpVerificationModal>`, then `<SaveDeviceModal>` after OTP verified |
| Error | `?error=<message>` | Show error UI |

### 8.3 Authorization Matrix

| Resource | Buyer | Seller (business) | Admin (Model A) | Public |
|---|---|---|---|---|
| Browse products | ✓ | ✓ | ✓ | ✓ |
| Checkout / create order | ✓ | ✗ | ✗ | ✗ |
| View own orders | ✓ | ✗ | ✗ | ✗ |
| File dispute | ✓ | ✗ | ✗ | ✗ |
| Manage own products | ✗ | ✓ | ✗ | ✗ |
| Seller dashboard | ✗ | ✓ | ✗ | ✗ |
| Admin dashboard | ✗ | ✗ | ✓ | ✗ |
| Resolve disputes | ✗ | ✗ | ✓ | ✗ |
| Verify sellers | ✗ | ✗ | ✓ | ✗ |
| Create admin invites | ✗ | ✗ | ✓ | ✗ |
| Escrow release/refund/freeze | ✗ | ✗ | ✓ | ✗ |

---

### 8.4 OTP Authentication Flow

All one-time-password challenges use a single `verifyOtp()` endpoint dispatching on `session.purpose`. The TTL for all OTP sessions is **300 seconds (5 minutes)**. A resend is rate-limited by a 60-second cooldown key.

#### 8.4.1 Purpose dispatch table

| Purpose | Trigger | Portal | On verified | Trusted-device eligible |
|---|---|---|---|---|
| `login_2fa` | Password login — existing user | buyer or seller | Return `{ token, user }` | Yes — `rememberMe: true` creates `trusted_devices` row |
| `registration` | Buyer registration — new account | buyer | Return `{ token, user }` (account activated) | No |
| `google_registration` | Google Sign-In — new user completing registration | buyer or seller | Return `{ token, user }` (account linked) | No |
| `google_login_2fa` | Google Sign-In — existing user, no valid trusted device | buyer or seller | Return `{ token, user }` | Yes — `SaveDeviceModal` shown; `POST /api/auth/save-device` on "Yes" |
| `password_reset` | Forgot-password flow | buyer or seller | Password updated, session invalidated | No |

#### 8.4.2 Password login OTP flow (as-built)

```
Client                              Server (AuthService)
  │                                      │
  │── POST /api/auth/login ──────────────►│
  │   { email, password, portal,         │── bcrypt.compare()
  │     deviceToken? }                   │
  │                                      │── deviceToken present?
  │                                      │     └─ _verifyTrustedDevice()
  │                                      │          VALID → return { token, trustedDevice: true }
  │                                      │          INVALID → continue ↓
  │                                      │
  │                                      │── Check otp_cooldown key (60 s)
  │                                      │── _generateOtpCode() + _hashOtp()
  │                                      │── redis.setex('auth:otp:session:<id>', 300, payload)
  │                                      │      purpose: 'login_2fa'
  │                                      │── _sendOtpEmail()
  │◄─ { otpRequired: true,               │
  │     otpSessionId, maskedEmail,       │
  │     expiresIn: 60 }                  │
  │                                      │
  │  <OtpVerificationModal shown>        │
  │                                      │
  │── POST /api/auth/verify-otp ─────────►│
  │   { otpSessionId, code,              │── Load session from Redis
  │     rememberMe? }                    │── bcrypt.compare(code, session.otpHash)
  │                                      │── rememberMe?
  │                                      │     └─ _createTrustedDevice(userId, portal)
  │                                      │          → trusted_devices row
  │                                      │          → plaintext token returned once
  │◄─ { token, user, deviceToken? } ─────│
```

#### 8.4.3 Google Sign-In OTP flow (as-built, existing user)

```
Client                              Server (AuthService)
  │                                      │
  │  GoogleSignInButton reads            │
  │  localStorage tn_dt_<portal>_<uid>   │
  │  appends deviceToken to OAuth URL    │
  │                                      │
  │── GET /api/auth/google ──────────────►│── stateData.deviceToken = sanitized token
  │   ?portal=buyer                      │── redis.setex('auth:google:state:<id>', 600, stateData)
  │   &deviceToken=<stored>              │
  │                                      │
  │  [ Google OAuth round-trip ]         │
  │                                      │
  │── GET /api/auth/google/callback ─────►│── Load stateData from Redis
  │   ?code=...&state=...                │── _handleGoogleUser(profile, portal, stateData)
  │                                      │
  │                                      │   stateData.deviceToken present?
  │                                      │     └─ _verifyTrustedDevice()
  │                                      │          VALID → { token, trustedDevice: true }
  │                                      │                   ↓ redirect ?token=...
  │                                      │          INVALID/ABSENT → continue ↓
  │                                      │
  │                                      │   Check otp_cooldown key
  │                                      │   _generateOtpCode() + _hashOtp()
  │                                      │   redis.setex('auth:otp:session:<id>', 300, {
  │                                      │     purpose: 'google_login_2fa', ... })
  │                                      │   _sendOtpEmail()
  │◄─ 302 ?otpRequired=true              │
  │        &otpSessionId=...             │
  │        &maskedEmail=...              │
  │                                      │
  │  OAuthCallbackPage renders           │
  │  <OtpVerificationModal>              │
  │                                      │
  │── POST /api/auth/verify-otp ─────────►│── purpose matches 'google_login_2fa'
  │   { otpSessionId, code }             │── return { token, user }
  │◄─ { token, user } ───────────────────│
  │                                      │
  │  handleGoogleCallback(token)         │
  │                                      │
  │  <SaveDeviceModal shown>             │
  │    "Yes" ──► POST /api/auth/save-device
  │              { userId, portal }      │── AuthService.saveDevice()
  │              ◄── { deviceToken }     │── _createTrustedDevice(userId, portal)
  │    setDeviceToken(uid, portal, tok)  │── trusted_devices row created
  │    navigate → dashboard              │
  │    "No"  ──► navigate → dashboard   │
```

#### 8.4.4 OTP resend behavior

- Resend increments `session.resendCount` in the existing Redis session (same `otpSessionId`).
- A new OTP code is generated and the session TTL is reset to 300 s.
- The 60-second cooldown key (`auth:otp_cooldown:<email>`) is re-set on every send/resend to prevent spam.
- `session.failedAttempts` increments on each wrong code; the session is deleted after excessive failures, forcing the user to restart.

### 8.5 Governed Model A Admin Authorization & Assignment Engine

#### 8.5.1 Admin Authentication vs Buyer/Seller Flow

Admin authentication operates under dedicated direct credentials:
- **Direct Login (No OTP):** Admins authenticate directly via email and password (or initial invite registration). OTP is not required for admin sessions, isolating admin access from external email delivery risks.
- **SafeStorage DPAPI Encryption:** The Electron desktop client receives the authentication token exclusively in the main process, where it is encrypted via Electron `safeStorage` (Windows DPAPI / macOS Keychain). Raw tokens never cross into the renderer.
- **Server-Authoritative Session Revalidation:** On startup, window focus, or resume, the client queries `GET /api/auth/me` and `GET /api/admin/assignment/me`. 401 unauthenticated errors trigger session clearance; 403 errors preserve the session; backend network failure keeps stored credentials intact while showing a connectivity warning.

#### 8.5.2 Five-Layer Authorization Sequence

Every operational administrative request must traverse five concurrent validation layers:

```
1. Authentication (valid JWT signature, live DB user check, users.role === 'admin')
         ↓
2. Active Assignment (admin_assignments.status === 'ACTIVE')
         ↓
3. Canonical Team Policy (team ∈ VALID_TEAMS)
         ↓
4. Valid Module Scope (moduleId ∈ Assigned Modules ∩ Canonical Team Modules)
         ↓
5. Explicit Permission (permission ∈ Granted Permissions ∩ Canonical Team/Role Policy)
         ↓
ALLOW / DENY
```

#### 8.5.3 Canonical Functional Teams & Modules

| Functional Team | Canonical Modules | Scope Description |
|---|---|---|
| `FULFILLMENT_AND_LOGISTICS` | Retired | Historical team; it has no current canonical module or case access |
| `TRUST_SAFETY_AND_RESOLUTION` | `disputes`, `buyer_support`, `store_hub_recovery`, `dashboard`, `admin_team`, `cases` | Dispute investigation, buyer support, Store Hub Manager recovery, workforce management, case collaboration |
| `MARKETPLACE_AND_CATALOG` | `sellers`, `products`, `dashboard`, `admin_team`, `cases` | Seller verification review, marketplace compliance, product catalog review, workforce management, case collaboration |
| `STORE_HUB_AND_ACCOUNT_OPERATIONS` | `store_hub`, `users`, `dashboard`, `admin_team`, `cases` | Store Hub business verification, designated-Manager provisioning, account operations, and governed case participation; transition decisions remain separately gated |
| `FINANCE_AND_ESCROW` | `payments`, `dashboard`, `admin_team`, `cases` | Payment monitoring, escrow actions, payout-destination review, and authorized case collaboration |
| `PLATFORM_GOVERNANCE` | `admin_team`, `dashboard`, `platform_governance`, `risk_review` | Platform/team governance and risk oversight; no implicit Store Hub business, financial, or case access |

#### 8.5.4 Canonical Policy Matrix (`CANONICAL_POLICY`)

```javascript
const CANONICAL_POLICY = {
    TRUST_SAFETY_AND_RESOLUTION: {
        TEAM_MEMBER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'disputes.view',
            'disputes.update_status',
            'buyer_support.view',
            'disputes.resolve',
            'disputes.resolve_appeal',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
        ],
    },
    MARKETPLACE_AND_CATALOG: {
        TEAM_MEMBER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'sellers.view',
            'sellers.review_verification',
            'sellers.record_action',
            'products.view',
            'products.review',
            'sellers.suspend_verification',
            'sellers.reinstate_verification',
            'sellers.update_approval',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
        ],
    },
    FINANCE_AND_ESCROW: {
        TEAM_MEMBER: [
            'dashboard.view',
            'payments.view',
            'escrow.freeze',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'payments.view',
            'escrow.freeze',
            'escrow.release',
            'escrow.refund',
            'escrow.partial_refund',
            'escrow.adjustment',
            'cases.docket.view',
            'cases.rfi.create',
            'cases.rfi.view',
            'cases.rfi.respond',
            'cases.rfi.resolve',
            'cases.grant.manage',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
    },
    PLATFORM_GOVERNANCE: {
        TEAM_MEMBER: [
            'dashboard.view',
            'users.view',
            'users.verify',
        ],
        TEAM_LEADER: [
            'dashboard.view',
            'users.view',
            'users.verify',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
        ],
        PLATFORM_ADMINISTRATOR: [
            'dashboard.view',
            'users.view',
            'users.verify',
            'admin_team.view',
            'admin.invite.generate',
            'admin.invite.revoke',
            'admin.assignment.manage',
        ],
    },
};
```

#### 8.5.5 Delegation Authority Matrix

| Role | May Generate Invites? | Target Teams | Target Roles | Required Permission |
|---|---|---|---|---|
| `TEAM_MEMBER` | **NO** | None | None | None (attempt → HTTP 403) |
| `TEAM_LEADER` | **YES** | **Own active team only** | `TEAM_MEMBER` **only** | `admin.invite.generate` (scoped to own team) |
| `PLATFORM_ADMINISTRATOR` | **YES** | Any approved admin team | `TEAM_MEMBER`, `TEAM_LEADER` | `admin.invite.generate` (broad admin scope) |
| `PLATFORM_ADMINISTRATOR` | **YES (Privileged)** | `PLATFORM_GOVERNANCE` | `PLATFORM_ADMINISTRATOR` | `admin.assignment.manage` |

#### 8.5.6 Invariants & Security Controls

- **INV-A (Single Active Assignment):** Unique partial index `idx_one_active_per_admin` on `admin_assignments (user_id) WHERE status = 'ACTIVE'`.
- **INV-M (Single Team Leader):** Unique partial index `idx_one_active_team_leader_per_team` on `admin_assignments (team, functional_role) WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER'`.
- **INV-N (Canonical Intersection):** Grants stored in database rows represent capabilities, never ultimate authority. Effective permissions and modules are always computed as:
  `effectivePermissions = grantedPermissions ∩ CanonicalPolicy(assignment.team, assignment.functional_role)`
  `effectiveModules = assignment.modules ∩ CANONICAL_MODULES[assignment.team]`
- **INV-O / INV-V (Privilege Escalation Prevention):** Team Leaders cannot create Team Leaders or Platform Administrators. Attempting cross-role or cross-team creation fails closed with HTTP 403.
- **INV-P / INV-Q (Mandatory Email Binding):** Newly generated invitation codes must specify `intended_email`. Un-bound legacy codes cannot activate `TEAM_LEADER` or `PLATFORM_ADMINISTRATOR` roles.
- **INV-T (Platform Administrator Bootstrap):** The initial Platform Administrator bootstrap is executed strictly through the server-side CLI tool (`node scripts/designate-platform-admin.cjs <email>`). It is never exposed via HTTP API or renderer IPC.
- **INV-W (Runtime Module Authorization Contract):** `requireModuleAccess(moduleId)` validates active assignment, module in assigned list, module in canonical team modules, and module in canonical role modules.

#### 8.5.7 Governed Case Dockets & Information Requests (Job 2.8 — Closed; local scope reconciled 2026-10-18)

- **Closure Status:** `CLOSED_WITH_EXTERNAL_BOUNDARIES_UNVERIFIED`
- **Eligible teams:** Trust, Safety & Resolution, Marketplace & Catalog, Store Hub & Account Operations, and Finance & Escrow. Platform Governance remains excluded from the `cases` module, docket access, RFI participation, and contextual grants. SHAO participation is limited to the governed dispute referrals and business-status coordination implemented in the local source.
- **Docket access:** Owning operational team receives read-only access; other eligible teams require an active, unexpired, unrevoked, case-specific contextual grant (maximum 14 days). All other teams are denied with anti-enumeration behavior (404 `CASE_NOT_FOUND`).
- **Grant management:** Only the owning operational Team Leader may issue, list, or revoke contextual grants. Recipients must be active administrators in an eligible operational team with canonical docket-view authority.
- **RFI Lifecycle & Concurrency:** Team-to-team RFIs (`case_rfis`) follow `OPEN` → `ACKNOWLEDGED` → `RESPONDED` → `RESOLVED` (or `REJECTED` / `CANCELLED`) with PostgreSQL transaction-level compare-and-set (CAS) status validation.
- **RFI / Grant Decoupling:** RFI participation does not grant docket access; contextual docket grants do not confer RFI participant rights.
- **Attachment Security:** Enforces magic-byte validation, 10 MB per-file limit, max 5 attachments per RFI, endpoint-derived phase, backend-proxied streaming, private storage cleanup on failure, zero key/signed-URL leakage in DTOs, and operational-participant-only access.
- **Platform Governance boundary:** No Case Dockets & RFIs access or oversight is provided. Its separate governance modules and authorities are unchanged.
- **Electron Desktop IPC:** 18 typed channels (`collaboration:*`) mapped to dedicated preload `adminApi` methods without arbitrary HTTP tunneling.

---

## 9. Real-Time Communication (Socket.IO)

### 9.1 Connection Authentication

Socket.IO connections are authenticated via JWT in the handshake. Seller connections additionally revalidate the active membership/business context before joining rooms; stale, revoked, suspended, deleted, or multi-business-without-selection sessions are rejected.

```javascript
// Client
const socket = io(SERVER_URL, {
  auth: { token: localStorage.getItem('authToken') }
});

// Server middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  socket.user = jwt.verify(token, JWT_SECRET); // throws if invalid
  next();
});
```

### 9.2 Room Architecture

```
Rooms:
  user:{userId}           → Personal notifications (all auth users)
  conv:{conversationId}   → Buyer-seller conversation
  order:{orderId}         → Order status updates
```

Seller employees join their own personal room and the preserved business owner's resource room so existing seller-targeted notifications and messaging continue to reach the authorized workspace. Legacy conversation/order ownership checks still use the resolved seller owner ID; the active membership is revalidated during the socket handshake.

### 9.3 Event Catalog

**Server → Client (emit):**
| Event | Room | Payload | Description |
|---|---|---|---|
| `message:received` | `conv:{id}` | Message object | New message |
| `order:updated` | `order:{id}` | `{ orderId, status }` | Order status change |
| `notification_received` | `user:{userId}` | `{ id, userId, type, title, message, data, isRead, readAt, createdAt }` | Persisted notification for the authenticated room user |

Notification persistence is owned by `notifications.user_id`; verification/trust events target sellers, and buyer/seller messaging can target the other conversation participant with `type = MESSAGE`. The active JWT middleware hydrates the persisted `users.name` into the authenticated server-side request context, and `MessagingService` uses that value for MESSAGE notification content in both directions, rejecting an absent identity before message persistence. The notification repository applies `user_id` to list, unread-count, and read mutations, so a user cannot read another user's row through the API. Socket.IO authentication verifies the JWT before joining `user:{id}`; the client identity check is an additional display guard.

---

## 10. Payment & Escrow System

### 10.1 Standard Marketplace Payment Flow

```
Buyer selects items
  │
  ▼
POST /api/orders
  │ → Validate CARD payment, checkout key, unique products, and positive quantities
  │ → BEGIN transaction; lock active product rows
  │ → Reserve stock and create order with status = PENDING
  │ → Append PENDING tracking event; COMMIT
  │
  ▼
POST /api/payments/xendit
  │ → Validate buyer ownership and PENDING status
  │ → Create/reuse a Xendit hosted Payment Session restricted to CARDS
  │ → Return { paymentIntentId: sessionId, redirectUrl, provider: XENDIT }
  │
  ▼
Client completes Xendit's hosted checkout
  │
  ▼
POST /api/webhooks/xendit
  │ → Validate callback token, session ID, order reference, amount, currency, and channel
  │ → Accept only a completed Xendit Payment Session
  │ → BEGIN transaction and lock the order row
  │ → Transition PENDING → PAYMENT_HELD
  │ → recordPaymentHeld(): for each seller on the order —
  │     • seller_wallets.held_balance += seller's share
  │     • escrow_payments row created (financial_state = HELD)
  │     • escrow_ledger entry (PAYMENT_HELD) + audit_trail entry
  │ → Append PAYMENT_HELD tracking event; COMMIT
  │ → Emit order:updated with the actual status
  │
  ▼
Seller: PATCH /api/seller/orders/:id/status
  │ → Update processing/shipping/delivery status
  │   (escrow financial_state is independent of order.status)
```

`POST /api/payments/cancel` cancels a buyer-owned pending checkout and restores the quantities reserved in `order_items`; it cannot cancel an order already in `PAYMENT_HELD` or beyond.

> **Historical Update 86 note:** The original Stripe PaymentIntent flow separated inventory reservation (`PENDING`) from secured funds (`PAYMENT_HELD`). That flow remains available only for legacy Stripe records; the current new-card path uses Xendit hosted sessions and the Xendit webhook boundary.

### 10.2 Card and Xendit Integration Notes

- **New card checkout:** `BuyerService.createXenditPayment()` creates a Xendit Payment Session in `PAYMENT_LINK` mode, restricts the hosted checkout to `CARDS`, and stores the session ID while payment is pending. TrustNest never receives raw card details.
- **Session verification:** the `payment_session.completed` webhook must pass Xendit's callback token and match the stored session ID, order reference, amount, PHP currency, Philippines country, and `PAYMENT_HELD` transition before escrow is recorded.
- **Xendit e-wallets:** GCash and Maya continue through the Xendit Payments API v3 channel-specific redirect requests and the `payment.capture` webhook.
- **Replacement boundary:** Xendit replaces Stripe for new card checkout and remains the payment provider for the supported GCash/Maya flows. `/api/payments/intent` and `/api/webhooks/stripe` remain available for previously created Stripe PaymentIntents; Stripe is not claimed to be fully removed from the repository or historical data.
- **Hosted checkout URL validation:** card session redirects are accepted only for Xendit's documented hosted checkout and short-link hosts.

---

### 10.3 Escrow Financial Architecture (Phase 3)

Phase 3 introduces a **financial state machine** that is intentionally decoupled from `orders.status`. An order can be `DELIVERED` while its escrow payment is still `HELD`; the financial state only changes when money actually moves.

```
escrow_payments.financial_state:

   HELD ──────────────┬──────────────► PENDING_RELEASE ───► RELEASED
     │                │                                         ▲
     │                └──────────────► FROZEN ──(admin)─────────┘
     │
     ├──(full refund)────► REFUNDED
     └──(partial refund)─► PARTIALLY_REFUNDED
```

| State | Meaning | Seller wallet effect |
|---|---|---|
| `HELD` | Funds secured at order creation, awaiting delivery confirmation | `held_balance` includes this amount |
| `PENDING_RELEASE` | Reserved for future use (e.g. release queued but not yet settled) | `held_balance` includes this amount |
| `RELEASED` | Funds moved to seller | `held_balance -=`, `available_balance +=`, `released_balance +=` |
| `REFUNDED` | Full refund issued to buyer | `held_balance -=`, `refunded_balance +=` |
| `PARTIALLY_REFUNDED` | Partial refund issued; remainder still held | `held_balance -=` (by refund amount), `refunded_balance +=` |
| `FROZEN` | Escrow locked pending dispute/investigation; only `ADMIN_OVERRIDE` can release | no balance change on freeze itself |

#### Seller Wallet Model (`seller_wallets`)

Each business seller has exactly one wallet row (created lazily by `ensureSellerWallet()`), with four running totals:

Escrow service mutations use exact cent-based decimal helpers backed by `BigInt` minor units, then pass canonical decimal strings to PostgreSQL `NUMERIC(14,2)` columns. The locked wallet row remains the transaction boundary for balance changes, and the same computed before/after values are written to `escrow_ledger`; this prevents PostgreSQL numeric strings from producing JavaScript concatenation such as `100100.00`.

```
available_balance   → withdrawable funds (released + not yet paid out)
held_balance        → funds currently in escrow across all open orders
released_balance    → lifetime total ever released to this seller
refunded_balance    → lifetime total ever refunded from this seller's escrow
```

All four columns have `CHECK (... >= 0)` constraints — the database itself rejects any update that would drive a balance negative, as a last line of defense behind the application-level checks in each helper function.

### 10.4 Escrow Ledger — Immutable Accounting History

Every fund movement writes exactly one row to `escrow_ledger` via `appendEscrowLedger()`. Each row captures:

- `transaction_type`: `PAYMENT_HELD` | `RELEASE` | `REFUND` | `PARTIAL_REFUND` | `ADJUSTMENT` | `REVERSAL`
- `amount`, `balance_before`, `balance_after` (the seller's `held_balance` before/after the entry)
- `reference_id` — points to the related `settlement_releases`, `escrow_refunds`, `escrow_adjustments`, or `escrow_freezes` row
- `performed_by`, `ip_address`, `user_agent` — who/what triggered it (NULL `performed_by` = automated job)

**No code path updates or deletes `escrow_ledger` rows.** Corrections are made by inserting a new `ADJUSTMENT` or `REVERSAL` entry, preserving a complete, append-only history — this is what makes "every peso traceable" possible: summing `escrow_ledger` for any seller or order reconstructs the entire financial history independent of the current wallet snapshot.

Every ledger-affecting action also writes a parallel `audit_trail` entry (via `appendEscrowAudit()`) with the actor, IP address, user agent, and a JSON `metadata` blob — this powers the Admin Escrow Center's **Audit** tab and satisfies the "every action must be logged" requirement.

### 10.5 Fund Release and Verification Flows

For non-COD orders, buyer confirmation and the 72-hour review transition verify delivery; **only Finance & Escrow releases the held funds**:

| Trigger | Endpoint / Job | `release_method` | Notes |
|---|---|---|---|
| Buyer confirms receipt on a delivered non-COD order | `POST /api/orders/:id/confirm-receipt` | No financial release | Transitions `DELIVERED` to `HANDOVER_VERIFIED` |
| Buyer verifies handover by QR | `POST /api/orders/verify-qr` | No financial release | Transitions eligible order to `HANDOVER_VERIFIED`; escrow remains held |
| 72-hour Finance-review window expires | `releaseEscrowFundsJob()` | No financial release | Transitions eligible non-COD `DELIVERED` orders to `HANDOVER_VERIFIED` |
| Finance releases a verified order | `POST /api/admin/escrow/release` | `MANUAL` | Requires `HANDOVER_VERIFIED`, non-COD escrow, unfrozen payments, and a reason; completes order after all payments release |
| Buyer confirms COD receipt | `POST /api/orders/:id/confirm-receipt` | No escrow release | Records `HANDOVER_VERIFIED` then `COMPLETED` in one transaction |

Each release path is **idempotent**: `releaseEscrowPayment()` checks for an existing `settlement_releases` row with `status = 'COMPLETED'` for the `(order_id, seller_id)` pair (also enforced by a unique partial index) and returns `null` (no-op) if one already exists — this is the primary defense against **double release**.

**Priority 1 financial correctness update (2026-08-04):** `releaseEscrowPayment()` derives the release amount from the locked payment row as `escrow_payments.amount - escrow_payments.refunded_amount`. Finance release still uses that remaining amount after partial refunds, while completed settlement rows prevent duplicate release.

#### 10.5.1 Automatic Finance-review Transition

```javascript
releaseEscrowFundsJob()   // registered via setInterval(..., ESCROW_RELEASE_JOB_INTERVAL_MS)
```

- **Schedule:** every `ESCROW_RELEASE_JOB_INTERVAL_MS` (default five minutes)
- **Selection:** non-COD orders currently `DELIVERED` whose `order_tracking` `DELIVERED` event is at least `ESCROW_AUTO_RELEASE_HOURS` (default 72 hours) old and which still have escrow awaiting disposition — up to 200 per run, oldest first
- **Execution:** runs inside one `BEGIN`/`COMMIT` transaction, locks eligible orders with `SKIP LOCKED`, transitions them to `HANDOVER_VERIFIED`, and appends a tracking event. No wallet or settlement balance is changed.
- **Finance visibility:** `loadAdminEscrowOverview()` exposes these and buyer-verified orders in the verified release queue; the Finance Payments overview refreshes the queue every 30 seconds while open.
- **Buyer visibility:** after commit, the job emits `order:updated` with `HANDOVER_VERIFIED` to the order room.
- **Failure handling:** the batch rolls back and logs `[EscrowReviewJob]`; later runs retry orders that remain eligible.

### 10.6 Refund Accounting

`refundEscrowPayment()` (called for both **FULL** and **PARTIAL** refunds) enforces:

1. Released escrow can never be refunded (`financial_state === 'RELEASED'` → error).
2. **FULL** refund amount = `payment.amount - payment.refunded_amount` (refunds whatever remains).
3. **PARTIAL** refund amount must be > 0 and ≤ remaining held amount.
4. Wallet `held_balance -= refundAmount`, `refunded_balance += refundAmount`.
5. `escrow_payments.refunded_amount` accumulates; `financial_state` becomes `REFUNDED` once `refunded_amount >= amount`, otherwise `PARTIALLY_REFUNDED`.
6. An `escrow_refunds` row is created (unique-constrained to prevent duplicate FULL refunds, or duplicate PARTIAL refunds of the exact same amount for the same order/seller).
7. `appendEscrowLedger()` writes `REFUND` or `PARTIAL_REFUND`, and `appendEscrowAudit()` writes `REFUND_ISSUED`.

**Example (from the Phase 3 spec):** Order total ₱1,000, partial refund ₱300 → seller's `escrow_payments.refunded_amount = 300`, `financial_state = PARTIALLY_REFUNDED`, wallet `held_balance -= 300`, `refunded_balance += 300`. The seller still has ₱700 held, which can later be released (full release amount is capped by `payment.amount`, i.e. the original ₱1,000 — release logic and refund logic both operate against the same `escrow_payments.amount`, so the remaining ₱700 is what eventually moves to `released_balance`).

`refundOrderPayments()` refunds every seller on the order and sets `orders.status = 'REFUNDED'` once **all** sellers' payments are `REFUNDED`/`PARTIALLY_REFUNDED`.

### 10.7 Freeze & Adjustment Operations (Admin-only)

| Operation | Function | Effect |
|---|---|---|
| **Freeze** | `freezeEscrowPayment()` | Sets `financial_state = FROZEN`; creates `escrow_freezes` row (unique partial index — only one active freeze per escrow payment); logs a zero-amount `ADJUSTMENT` ledger entry as an audit marker. Ordinary Finance release rejects frozen payments until the freeze is resolved. |
| **Unfreeze** | `unfreezeEscrowPayment()` | Resolves the active freeze row, restores `financial_state = HELD`, and logs zero-amount `ADJUSTMENT`/`ESCROW_UNFROZEN` markers. Seller-wins dispute resolution uses this path so the order can again enter the Finance review and release flow. |
| **Adjustment** | `adjustEscrowPayment()` | CREDIT (+) or DEBIT (−) correction to `escrow_payments.amount` and the seller's `held_balance`. Rejects adjustments that would: (a) drive `held_balance` negative, or (b) DEBIT the escrow payment to zero (use a refund instead). Creates an `escrow_adjustments` row and an `ADJUSTMENT` ledger entry. |

Legacy architecture note: the prior Admin status flow description below no longer describes the active escrow-release path. Current Finance release is guarded by `HANDOVER_VERIFIED`, a non-COD payment method, a required reason, and unfrozen escrow in `releaseOrderEscrowFromAdmin()`.

The previous Admin order-status transition behavior was documented as:
- → `DISPUTED`: calls `freezeOrderEscrow()` for every seller on the order.
- → `REFUNDED`: calls `refundOrderPayments(..., 'FULL', ...)`.
- → `HANDOVER_VERIFIED` / `COMPLETED`: calls `releaseOrderEscrow(..., 'ADMIN_OVERRIDE', ...)`.

### 10.8 Escrow Monitoring & Risk Signals

`loadAdminEscrowMonitoring()` (powers the Admin Escrow Center "Monitoring" tab) surfaces four signals:

| Signal | Source | Threshold |
|---|---|---|
| Large Transactions | `escrow_ledger` entries ≥ `ESCROW_LARGE_TRANSACTION_THRESHOLD` (default ₱50,000) | configurable via env |
| Suspicious Refund Rates | per-seller `SUM(REFUND + PARTIAL_REFUND) / SUM(PAYMENT_HELD + RELEASE)`; UI flags > 20% | `ESCROW_LARGE_TRANSACTION_THRESHOLD` n/a — UI-side 20% cutoff |
| Repeated Seller Issues | open/investigating rows in `seller_risk_flags` (from Phase 2 trust system), ordered by severity | — |
| High Risk Accounts | `users` where `trust_category = 'HIGH_RISK'` or `verification_status = 'SUSPENDED'` | — |

### 10.9 Financial Reporting

| Endpoint | Aggregates |
|---|---|
| `GET /api/seller/reports/escrow?month=YYYY-MM` | `monthlyRevenue`/`releasedFunds`, `heldFunds` (current wallet snapshot), `refundTotals`, `grossVolume` (sum of `PAYMENT_HELD`), `transactionCount` — for the seller, optionally scoped to a calendar month |
| `GET /api/admin/reports/escrow?month=YYYY-MM` | `grossMarketplaceVolume`, `totalHeldFunds` (current snapshot), `totalReleasedFunds`, `refundVolume`, `transactionCount`, `settlementMetrics` (`settlementCount`, `avgReleaseHours` — average time between an order's last `updated_at` before release and its `settlement_releases.released_at`) |

Both endpoints reuse the same `escrow_ledger`/`settlement_releases` aggregation queries described in §10.4–10.5, ensuring reports are always derivable from the immutable ledger rather than a separately-maintained summary table.

---

## 11. File Upload Architecture

### 11.1 Multer Instances

| Instance | Used For |
|---|---|
| `upload` | Generic (evidence) |
| `productImageUpload` | Product photos |
| `messageAttachmentUpload` | Message attachments |
| `profileAvatarUpload` | Avatar upload |

All use `multer.memoryStorage()` — files buffered in memory, then streamed to S3 or local directory.

---

## 13. Admin System Architecture

### 13.1 Desktop Application Structure

The admin desktop app (`admin_app.py`, 5,437 lines) is a Python Tkinter application providing management tools for:
- Metrics/Dashboards
- Order/Dispute Management
- User/Seller Verification
- Admin Team Management
- Finance/Support/Logistics

### 13.2 API Client

```python
class ApiClient:
    def request(method, path, data=None, token=None) -> dict:
        # Uses urllib.request.urlopen — no external HTTP libs
```

---

## 14. Chatbot Architecture

### 14.1 Dual-Mode Design

- **Gemini API:** Used if `GOOGLE_API_KEY` is provided.
- **Auto-reply:** Fallback mechanism using keyword dictionary to guide users through platform workflows.

---

## 15. Background Jobs

### 15.1 Account Deletion Processor
Runs hourly to anonymize data of accounts with passed deletion dates.

### 15.2 Product Archive Processor
Runs hourly to purge products past their 30-day archive grace period.

### 15.3 Escrow Finance-review Transition *(updated 2026-10-17)*

`releaseEscrowFundsJob()` — registered via `setInterval` using `ESCROW_RELEASE_JOB_INTERVAL_MS` (default: every five minutes). After 72 hours from the `DELIVERED` tracking event, eligible non-COD orders move to `HANDOVER_VERIFIED`; funds remain held until Finance & Escrow releases them. The Finance release queue surfaces pending orders. See §10.5.1 for full detail.

---

## 16. Caching Strategy (Redis)

### 16.1 Key Patterns

| Key Pattern | TTL | Purpose |
|---|---|---|
| `pwdreset:*` | 1 hour | Password reset logic |
| `currency:*` | 1 hour | FX rate cache |
| `oauth:*` | 10 minutes | OAuth CSRF state |

---

## 17. API Contract Reference

### 17.5 Buyer Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/orders` | JWT + buyer | Order list |
| GET | `/api/orders/:id` | JWT + buyer | Order detail |
| GET | `/api/orders/:id/tracking-map` | JWT + buyer | GPS tracking data |
| GET | `/api/orders/:id/escrow` | JWT + buyer | Escrow payment + settlement detail for "Protected by TrustNest Escrow" panel *(Phase 3)* |
| POST | `/api/orders` | JWT + buyer | Create order |
| POST | `/api/orders/:id/confirm-receipt` | JWT + buyer | Confirm delivery |
| GET | `/api/orders/:id/qr` | JWT + buyer | Get delivery QR code |
| POST | `/api/orders/verify-qr` | JWT + buyer | Verify QR handover |
| POST | `/api/orders/:orderId/review` | JWT + buyer | Submit product review |
| GET | `/api/disputes` | JWT + buyer | List disputes |
| GET | `/api/disputes/:id` | JWT + buyer | Dispute detail |
| POST | `/api/disputes` | JWT + buyer | Open dispute |
| POST | `/api/orders/:id/evidence` | JWT + buyer | Upload evidence file |
| GET | `/api/evidence/:orderId` | JWT + buyer | Get evidence files |
| GET | `/api/messages/conversations` | JWT + buyer | Conversation list |
| POST | `/api/messages/conversations` | JWT + buyer | Start conversation |
| GET | `/api/messages/conversations/:id` | JWT + buyer | Conversation detail |
| POST | `/api/messages/conversations/:id` | JWT + buyer | Send message |
| POST | `/api/messages/conversations/:id/attachments` | JWT + buyer | Send attachment |
| PATCH | `/api/messages/:id` | JWT | Edit message |
| DELETE | `/api/messages/:id` | JWT | Delete message |
| GET | `/api/addresses` | JWT + buyer | List addresses |
| POST | `/api/addresses` | JWT + buyer | Add address |
| PUT | `/api/addresses/:id` | JWT + buyer | Update address |
| DELETE | `/api/addresses/:id` | JWT + buyer | Delete address |
| PATCH | `/api/addresses/:id/default` | JWT + buyer | Set default address |
| POST | `/api/payments/intent` | JWT + buyer | Create payment intent |
| POST | `/api/payments/confirm` | JWT + buyer | Confirm payment |
| POST | `/api/payments/cancel` | JWT + buyer | Cancel a pending payment and restore reserved stock |
| POST | `/api/feedback` | JWT | Submit feedback |
| GET | `/api/feedback/mine` | JWT | My feedback |

### 17.5.1 Notification Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/notifications` | JWT | List the authenticated user's latest 50 notifications |
| GET | `/api/notifications/unread-count` | JWT | Count unread notifications for the authenticated user |
| PATCH | `/api/notifications/:id/read` | JWT | Mark one notification read when its `id` and `user_id` match |
| PATCH | `/api/notifications/read-all` | JWT | Mark all unread notifications for the authenticated user read |

### 17.6 Admin Endpoints

| Method | Path | Auth & Guard | Description |
|---|---|---|---|
| POST | `/api/admin/bootstrap-register` | Bootstrap key | First admin (legacy bootstrap) |
| POST | `/api/admin/register` | None (invite code required) | Register via invite/access code |
| GET | `/api/admin/assignment/me` | JWT + admin | Retrieve authenticated admin assignment context and status |
| POST | `/api/admin/assignment/accept` | JWT + admin | Transactionally accept assignment code and activate operational role |
| GET | `/api/admin/assignments` | JWT + admin (`admin.assignment.manage`) | List all admin assignments across teams |
| POST | `/api/admin/assignments` | JWT + admin (`admin.assignment.manage`) | Explicitly assign administrator to team/role |
| GET | `/api/admin/overview` | JWT + admin (`dashboard` module) | Platform metrics overview |
| GET | `/api/admin/disputes` | JWT + admin (`disputes` module) | All disputes |
| PATCH | `/api/admin/disputes/:id` | JWT + admin (`disputes` module) | Update dispute investigation status |
| POST | `/api/admin/disputes/:id/resolve` | JWT + admin (`disputes.resolve`, `TRUST_SAFETY_AND_RESOLUTION`) | Formally resolve dispute with escrow release/refund |
| POST | `/api/admin/disputes/:id/appeal/resolve` | JWT + admin (`disputes.resolve_appeal`, `TRUST_SAFETY_AND_RESOLUTION`) | Formally resolve dispute appeal |
| GET | `/api/admin/users` | JWT + admin (`users` module) | All platform users |
| PATCH | `/api/admin/users/:id/verify` | JWT + admin (`users.verify`, `PLATFORM_GOVERNANCE`) | Toggle user verification status |
| GET | `/api/admin/team/members` | JWT + admin (`admin_team.view`) | Admin team list (Team Leaders scoped strictly to own team) |
| GET | `/api/admin/team/invites` | JWT + admin (`admin_team.view`) | Admin invite list (Team Leaders scoped strictly to own team) |
| POST | `/api/admin/team/invites` | JWT + admin (`admin.invite.generate`) | Create admin invite (Team Leaders scoped to own team + TEAM_MEMBER) |
| PATCH | `/api/admin/team/invites/:id/revoke` | JWT + admin (`admin.invite.revoke`) | Revoke pending admin invite |
| POST | `/api/admin/team/generate-code-it` | IT_MASTER_PASSWORD | Generate emergency break-glass code |
| GET | `/api/admin/payments-finance/summary` | JWT + admin (`payments` module) | Payment/finance summary dashboard |
| GET | `/api/admin/buyer-support/summary` | JWT + admin (`buyer_support` module) | Buyer support summary dashboard |
| GET | `/api/admin/product-category/products` | JWT + admin (`products` module) | Paginated product review |
| PATCH | `/api/admin/product-category/products/:id/review` | JWT + admin (`products.review`, `MARKETPLACE_AND_CATALOG`) | Review and approve/reject product |
| GET | `/api/admin/escrow` | JWT + admin (`payments` module) | Escrow overview *(Phase 3)* |
| GET | `/api/admin/escrow/ledger` | JWT + admin (`payments` module) | Global escrow ledger *(Phase 3)* |
| GET | `/api/admin/escrow/settlements` | JWT + admin (`payments` module) | Settlement releases *(Phase 3)* |
| GET | `/api/admin/escrow/monitoring` | JWT + admin (`payments` module) | Large transactions and risk flags *(Phase 3)* |
| GET | `/api/admin/escrow/audit` | JWT + admin (`payments` module) | Global escrow audit trail *(Phase 3)* |
| POST | `/api/admin/escrow/release` | JWT + admin (`escrow.release`, `FINANCE_AND_ESCROW`) | Force-release escrow for an order |
| POST | `/api/admin/escrow/refund` | JWT + admin (`escrow.refund`, `FINANCE_AND_ESCROW`) | Issue full refund for an order |
| POST | `/api/admin/escrow/partial-refund` | JWT + admin (`escrow.partial_refund`, `FINANCE_AND_ESCROW`) | Issue partial refund for an order |
| POST | `/api/admin/escrow/freeze` | JWT + admin (`escrow.freeze`, `FINANCE_AND_ESCROW`) | Freeze escrow on an order |
| POST | `/api/admin/escrow/adjustment` | JWT + admin (`escrow.adjustment`, `FINANCE_AND_ESCROW`) | Credit/debit escrow adjustment |
| GET | `/api/admin/reports/escrow` | JWT + admin (`payments` module) | Monthly escrow report *(Phase 3)* |

The historical Admin Orders/Logistics route group is retired in the current source. Seller Orders owns confirmation and delivery handoff; Delivery task/assignment execution uses the Delivery routes and the Finance team owns escrow settlement. Older route tables and historical changelog entries that show the retired group are preserved as history, not current API availability.

### 17.7 Seller Operations Endpoints

Seller authentication and membership endpoints:

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/seller/context` | JWT seller | Select an active business membership returned by the server |
| POST | `/api/auth/seller/invitations` | JWT seller business, OWNER/MANAGER | Create a hashed, expiring MANAGER/STAFF invitation |
| POST | `/api/auth/seller/invitations/accept` | JWT | Accept an invitation after exact account-email matching |
| GET | `/api/seller/onboarding` | JWT seller account | Return masked, server-persisted five-step state for the authenticated seller |
| PUT | `/api/seller/onboarding` | JWT seller account; backend resolves OWNER membership for Steps 2–5 | Validate and persist one onboarding step transactionally; client business IDs and status claims are ignored |
| POST | `/api/seller/onboarding/documents` | JWT seller account; private storage required | Upload an evidence document and return metadata/status only; raw URLs/keys are not returned to sellers |
| POST | `/api/seller/onboarding/submit` | JWT seller account; verified email required | Submit complete compliance evidence for existing admin verification review; idempotent for an already submitted application |
| PATCH | `/api/admin/seller-payouts/:id/review` | JWT admin + payment/verification role | Review a PHP-only payout account and run seller activation synchronization |

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/seller/dashboard` | JWT + seller (business) | Seller KPIs, recent orders, and chart series (`?range=7|14|30|365`) |
| GET | `/api/seller/messages/conversations` | JWT + seller (business) | Seller conversation list |
| GET | `/api/seller/messages/conversations/:id` | JWT + seller (business) | Seller conversation detail; service checks `conversations.seller_id` |
| POST | `/api/seller/messages/conversations/:id` | JWT + seller (business) | Send seller message; service checks `conversations.seller_id` |
| POST | `/api/seller/messages/conversations/:id/attachments` | JWT + seller (business) | Upload attachment after seller ownership check; returns storage metadata for the rich message POST |

Seller messaging routes retain the existing `requireSellerType('business')` middleware. Its parameterized live-user lookup validates seller type, its administrator bypass is evaluated through the shared `ACCESS_ADMIN` permission model, and the messaging service still requires the authenticated sender to match the conversation's stored buyer or seller participant before any attachment storage occurs.

### 17.8 Seller Wallet & Escrow Endpoints *(Phase 3)*

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/seller/wallet` | JWT + seller (business) | Wallet balances (available/held/released/refunded) |
| GET | `/api/seller/escrow` | JWT + seller (business) | Wallet + pending settlements + recent ledger activity (combined dashboard payload) |
| GET | `/api/seller/escrow/transactions` | JWT + seller (business) | Filterable/limit-bounded escrow ledger for this seller |
| GET | `/api/seller/escrow/settlements` | JWT + seller (business) | Settlement releases for this seller |
| GET | `/api/seller/reports/escrow` | JWT + seller (business) | Monthly financial report (`?month=YYYY-MM`) |

---

## 18. Security Architecture

### 18.1 Authentication Security

| Control | Implementation |
|---|---|
| Password hashing | bcrypt (default rounds: 10) |
| Token signing | JWT HS256, `JWT_SECRET` env var |
| Token expiry | 7 days |
| Token storage | `localStorage` (client-side) |
| OAuth CSRF | State parameter stored in Redis (10-min TTL), validated on callback |
| Live DB check | Auth middleware queries DB on every request — no stale JWT data |
| Admin domain restriction | `ADMIN_COMPANY_EMAIL_DOMAIN` env — invite emails must match |
| Seller business authorization | Live active membership joins the authenticated member to the preserved business owner; suspended/inactive/deleted/cross-business contexts are rejected |
| Seller Google identity | Entered company email is stored in OAuth state and must exactly match Google's verified email plus an authorized membership or invitation |
| Invitation security | Only a SHA-256 token hash is persisted; invitations expire, are transactionally consumed once, and cannot create an arbitrary business |

### 18.2 Input Validation

- `express-validator` used on critical routes (registration, product creation)
- Parameterized SQL queries on all DB operations (no string interpolation)
- File type validation in Multer `fileFilter` (MIME type whitelist)
- File size limits per upload type

### 18.3 CORS Configuration

- Explicit origin whitelist (`CLIENT_ORIGIN`, `SELLER_CLIENT_ORIGIN`, `RENDER_EXTERNAL_URL`, `SERVER_URL`)
- Development: localhost pattern allowed (`/^https?:\/\/localhost:\d+$/`)
- Production: strict whitelist only
- `credentials: true` required for cookie-based flows
- Preflight cached for 24 hours (`maxAge: 86400`)

### 18.4 Security Hardening Status

Phase 0C (2026-07-28) completed the practical production hardening pass:

- Helmet headers at the Express edge, including CSP, X-Frame-Options DENY, X-Content-Type-Options, Referrer-Policy, and production HSTS.
- Per-endpoint brute-force throttles for auth, password reset, OAuth, admin bootstrap, and IT access-code generation.
- Global `/api/*` rate limiting via `API_RATE_LIMIT_PER_MINUTE`.
- Browser token storage migrated from `localStorage` to `sessionStorage` with one-time legacy-token cleanup.
- Production startup rejects the development JWT secret fallback.
- Optional `JWT_ISSUER` and `JWT_AUDIENCE` claim binding is enforced by HTTP auth and Socket.IO when configured.
- Structured `[SecurityAudit]` logging with sensitive field redaction.
- JSON and URL-encoded body limits with safe error responses, while preserving Stripe webhook raw-body handling.

### 18.5 Known Security Gaps (Technical Debt)

| Gap | Risk | Mitigation Needed |
|---|---|---|
| Bearer JWT still accessible to JavaScript | XSS could read sessionStorage | Future architecture phase should evaluate httpOnly SameSite cookies plus CSRF protections |
| In-memory rate-limit state | Multi-instance and restart resets | Configure persistent Redis in production |
| Security logs are console-only | Harder production audit correlation | Forward to centralized log drain or SIEM |
| No input sanitization library | Potential XSS in stored content | Add DOMPurify or similar |
| Single server file (10K+ lines) | Maintainability | Gradual route extraction |

---

## 19. Testing Architecture

### 19.1 Test Stack

| Tool | Role |
|---|---|
| Vitest 4 | Test runner + assertion library |
| @testing-library/react | Component testing |
| @testing-library/jest-dom | DOM matchers |
| MSW (Mock Service Worker) | API mocking |
| fast-check | Property-based testing |
| jsdom | Browser environment simulation |

### 19.2 Test Categories

```
src/test/
├── unit/                   # Isolated unit tests
│   ├── Avatar.test.jsx         → Avatar component rendering
│   ├── oauthService.test.js    → Google OAuth service functions
│   └── reviewsEndpoint.test.js → Review API endpoint logic
│
├── integration/            # Cross-component / API integration
│   ├── avatarUrls.test.js          → Avatar URL resolution chain
│   ├── checkoutLocationAutofill.test.jsx → Autofill behavior
│   ├── oauthFlow.test.jsx          → Full OAuth flow simulation
│   ├── registerFlow.test.jsx       → Buyer/seller registration redirect and validation coverage
│   └── sellerBusinessDisplayName.test.js → Display name logic
│
├── properties/             # Property-based / invariant tests
│   ├── adminAccessCodeValidation.test.js → Admin code validation invariants
│   ├── backwardCompatibility.test.js     → API contract backward compat
│   ├── csrfProtection.test.js            → CSRF protection properties
│   ├── dataMinimization.test.js          → PII data minimization
│   ├── errorMessageAppropriateness.test.js → Error message quality
│   ├── logoutCompleteness.test.js        → Logout cleans all state
│   ├── profilePictureValidation.test.js  → Avatar upload validation
│   ├── sessionManagement.test.js         → Session lifecycle properties
│   └── socketInitialization.test.js      → Socket init invariants
│
└── visual/
    └── AvatarDemo.jsx       → Visual regression reference
```

### 19.3 Test Configuration

```javascript
// vitest.config.js
{
  environment: 'jsdom',
  globals: true,
  setupFiles: ['./src/test/setup.js'],
  include: ['src/**/*.{test,spec}.{js,jsx}']
}
```

**Setup (`setup.js`):**
- `@testing-library/jest-dom` matchers
- `localStorage` mock
- `crypto.getRandomValues` polyfill
- `window.location` mock

### 19.4 Database Test Optimization

To prevent resource exhaustion and timeout failures when executing integration tests concurrently against PostgreSQL:
- **Pre-computed Password Hashing:** Integration tests bypass runtime bcrypt CPU cost by using a `PRECOMPUTED_HASH` constant instead of computing slow bcrypt hashes on the fly during `beforeAll` setups. This resolves 10,000ms hook timeout errors under high parallel load.
- **Database Connection Limits:** Postgres pools (`Pool` from `pg`) inside test files are configured with `max: 1` since integration test suites run test cases sequentially. This prevents Vitest worker processes from depleting PostgreSQL connection slots and deadlocking the API server.
- **Robust Teardown:** The `afterAll` hooks clean up dependency chains robustly (e.g., deleting `order_items` referencing test products or sellers first) to prevent foreign key constraint violations if the test suite is interrupted or fails partway.
- **Buyer payment boundary coverage:** `src/test/integration/buyerPaymentFlow.test.js` covers pending order creation, checkout-key idempotency, mock/Stripe payment confirmation, repeated webhook delivery, invalid payment attempts, and invalid cart quantities. `checkoutLocationAutofill.test.jsx` also covers the pending-order → payment-confirmation UI flow.

### 19.5 Phase 0D Integration and Release Gates

Phase 0D adds a dedicated PostgreSQL integration boundary without changing the financial domain services:

- `docker-compose.test.yml` starts disposable PostgreSQL 16 and Redis 7 services with health checks and test-only credentials.
- `scripts/init-test-db.cjs` initializes `schema.sql` and refuses non-local or non-`trustnest_test` URLs. Reset mode is limited to that disposable database.
- `src/test/integration/financialPostgres.integration.test.js` uses the existing `EscrowService`, `DisputeService`, `BuyerService`, repositories, and real PostgreSQL transactions/row locks.
- `scripts/financial-http-rbac-smoke.cjs` validates login, finance-admin release authorization, buyer/audit-viewer denials, and settlement uniqueness over HTTP.
- `.github/workflows/ci.yml` gates lint, unit/property/frontend tests, financial service tests, PostgreSQL integration tests, build, Docker, configuration validation, security audit, and read-only smoke tests.

The PostgreSQL suite is intentionally skipped when `TEST_DATABASE_URL` is absent; it never falls back to `DATABASE_URL` or a development database.

---

## 20. Deployment Architecture

### 20.1 Production Topology (Render + Neon)

```
Internet
  │
  ▼
Render Web Service (trustnest)
  ├── Express serves Vite dist/ as static files (SPA fallback to index.html)
  ├── Express handles /api/* requests
  └── Socket.IO handles /socket.io/*
         │
         ▼
Neon PostgreSQL (serverless, persistent)
         │
         ▼
Redis (not provisioned in free tier — in-memory fallback active)
         │
         ▼
External: Xendit (new checkout), Stripe (legacy reconciliation), AWS S3, Google OAuth, SendGrid (configured via env vars)
```

### 20.2 Docker Multi-Stage Build

```dockerfile
# Stage 1: Build
FROM node:20-slim AS build
ARG VITE_CHATBOT_API_URL
ARG VITE_API_BASE
ENV VITE_CHATBOT_API_URL=$VITE_CHATBOT_API_URL
ENV VITE_API_BASE=$VITE_API_BASE
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

# Stage 2: Production
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.cjs ./
COPY --from=build /app/backend ./backend
EXPOSE 4000
CMD ["node", "server.cjs"]
```

Build args `VITE_API_BASE` and `VITE_CHATBOT_API_URL` are baked into the frontend bundle at build time.

### 20.3 Static File Serving

In production (`NODE_ENV=production` or `SERVE_STATIC_BUILD=true`):
```javascript
// server.cjs serves the Vite build
app.use(express.static(path.join(__dirname, 'dist')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});
```

This enables SPA client-side routing — all non-API paths return `index.html`.

### 20.4 Health Check

```
GET /api/health
Response: {
  "status": "ok",
  "db": true,
  "timestamp": "2025-01-01T00:00:00.000Z",
  "googleOAuth": { "configured": true, "status": "ready" }
}
```

Used by Render's health check (`healthCheckPath: /api/health` in `render.yaml`).

### 20.5 Phase 2 (2026-06-15) — Deployment & Database Fixes

Summary of deployment and database related fixes applied during Phase 2 (deployed 2026-06-15):

- `backend/db.cjs`: improved SSL handling for production by honoring `sslmode` in `DATABASE_URL` and applying an appropriate `ssl` config; added an initial `SELECT 1` connection check and a diagnostic wrapper that logs failing SQL text and parameters to aid startup troubleshooting.
- `server.cjs`: removed inline partial-unique constraints from `CREATE TABLE` statements (which caused syntax errors during startup) and replaced them with separate `CREATE UNIQUE INDEX IF NOT EXISTS ... WHERE ...` statements; added safer index creation using `CREATE INDEX CONCURRENTLY` with a fallback and wrapped index operations in try/catch to prevent startup termination.
- `backend/jobs/escrowRelease.cjs`: provided a CommonJS `.cjs` job file and updated `server.cjs` to require the `.cjs` module explicitly to avoid ES module parsing errors when `package.json` specifies `type: "module"`.
- Added improved startup DB error logging in `server.cjs` to surface non-sensitive error details (message and code) to simplify debugging on platforms like Render.

These changes were made to resolve Render deployment failures caused by SQL syntax errors (partial indexes), ES module/CommonJS conflicts, and to provide clearer diagnostics for database connection/authentication issues.

---

### 20.6 Phase 0D CI/CD and Deployment Verification

The deployment target remains Render, as defined in `render.yaml`. CI and CD are separated:

1. GitHub Actions installs with `npm ci`, starts the disposable Compose test services, and initializes the test schema.
2. Required gates run in order: safe configuration validation, scoped lint, unit/property/frontend tests, financial service and PostgreSQL integration tests, HTTP/RBAC checks, frontend build, backend syntax verification, Docker build, Docker runtime/health/graceful-shutdown checks, npm audit, and read-only smoke tests.
3. CI publishes test/audit/server diagnostics without `.env` files or secret values.
4. The main/production job is a deployment gate only. It does not call Render or trigger production deployment; an explicit, separately authorized Render action is required after green CI.

Production smoke checks cover `/api/health` with database status, authentication availability, core products API availability, escrow authorization boundary, Socket.IO handshake, and frontend static serving. The mode-aware `scripts/production-smoke.cjs` runs the Stripe webhook POST only in controlled `SMOKE_MODE=full` local/CI targets; `SMOKE_MODE=production-safe` reports `NOT RUN — MUTATING PRODUCTION OPERATION`, and full mode refuses recognized production targets. CI executes the smoke script inside the built Docker container against its internal port 4000.

## 21. Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection string |
| `TEST_DATABASE_URL` | CI/local only | — | Disposable `trustnest_test` PostgreSQL URL; never use for production |
| `JWT_SECRET` | ✅ | — | JWT signing secret |
| `CLIENT_ORIGIN` | ✅ | — | Frontend URL (for CORS + OAuth redirect) |
| `SELLER_CLIENT_ORIGIN` | ❌ | `CLIENT_ORIGIN` | Dedicated Seller Portal origin (CORS, seller OAuth redirects, password reset links) |
| `PORT` | ❌ | 4000 | Server port |
| `NODE_ENV` | ❌ | development | Environment mode |
| `SERVER_URL` | ❌ | `http://localhost:{PORT}` | Backend URL (for OAuth callback) |
| `SERVE_STATIC_BUILD` | ❌ | — | Serve Vite dist/ as static files |
| `GOOGLE_CLIENT_ID` | ❌ | — | Google OAuth app client ID |
| `GOOGLE_CLIENT_SECRET` | ❌ | — | Google OAuth app client secret |
| `STRIPE_SECRET_KEY` | ❌ | — | Legacy Stripe reconciliation secret (mock/legacy mode if absent) |
| `STRIPE_WEBHOOK_SECRET` | ❌ | — | Legacy Stripe webhook signing secret |
| `AWS_ACCESS_KEY_ID` | ❌ | — | AWS credentials |
| `AWS_SECRET_ACCESS_KEY` | ❌ | — | AWS credentials |
| `AWS_REGION` | ❌ | ap-southeast-1 | AWS region |
| `AWS_BUCKET_NAME` | ❌ | — | S3 bucket name |
| `REDIS_URL` | ❌ | — | Redis connection URL (in-memory fallback if absent) |
| `ADMIN_COMPANY_EMAIL_DOMAIN` | ❌ | — | Restrict admin email domain |
| `ADMIN_INVITE_TTL_HOURS` | ❌ | 168 | Admin invite expiry window |
| `ADMIN_BOOTSTRAP_KEY` | ❌ | — | Legacy bootstrap admin key |
| `IT_MASTER_PASSWORD` | ❌ | — | IT department panel password; environment-only, no production fallback |
| `IT_SERVICE_EMAIL` | ❌ | — | Auto-login IT service account email |
| `IT_SERVICE_PASSWORD` | ❌ | — | Auto-login IT service account password |
| `PASSWORD_RESET_EMAIL_PROVIDER` | ❌ | console | `sendgrid` or `console` |
| `ALPHA_EMAIL_MODE` | ❌ | disabled | `console`, `allowlist`, or `disabled`; external delivery requires `allowlist` |
| `ALPHA_EMAIL_ALLOWLIST` | ❌ | — | Comma-separated normalized recipients for Alpha allowlist mode |
| `SENDGRID_API_KEY` | ❌ | — | SendGrid API key |
| `PASSWORD_RESET_EMAIL_FROM` | ❌ | — | From address for reset emails |
| `PASSWORD_RESET_EMAIL_FROM_NAME` | ❌ | TrustNest | From name for reset emails |
| `ACCOUNT_DELETION_GRACE_DAYS` | ❌ | 30 | Days before permanent deletion |
| `ACCOUNT_DELETION_CHECK_INTERVAL_MS` | ❌ | 3600000 | Deletion check interval |
| `PRODUCT_ARCHIVE_GRACE_DAYS` | ❌ | 30 | Days before archived product purge |
| `PRODUCT_ARCHIVE_CHECK_INTERVAL_MS` | ❌ | 3600000 | Archive check interval |
| `VITE_API_BASE` | ❌ | /api | Frontend API base URL (build-time) |
| `VITE_STRIPE_PUBLISHABLE_KEY` | ❌ | — | Legacy Stripe.js publishable key; new card checkout uses Xendit hosted sessions |
| `VITE_CHATBOT_API_URL` | ❌ | — | Chatbot service URL (build-time) |
| `REQUIRE_STRIPE_IN_PRODUCTION` | ❌ | true in CI/production validation | Require legacy Stripe reconciliation secret/webhook configuration when that path is retained |
| `REQUIRE_S3_IN_PRODUCTION` | ❌ | false | Require S3 credentials/bucket during production validation |
| `SENSITIVE_EVIDENCE_STORAGE_MODE` | ❌ | disabled | `s3-private` is required to enable sensitive evidence storage; production validation fails closed otherwise |
| `SENSITIVE_EVIDENCE_S3_BUCKET` | ❌ | — | Dedicated private S3 bucket for sensitive evidence |
| `SENSITIVE_DATA_ENCRYPTION_KEY` | ❌ | — | Dedicated key for encrypted seller identifiers and payout account identifiers; required as a separate production secret |
| `EMAIL_VERIFICATION_TTL_SECONDS` | ❌ | 86400 | Redis TTL for single-use account email verification links |
| `REQUIRE_REDIS_IN_PRODUCTION` | ❌ | false | Require Redis URL during production validation |
| `REQUIRE_GOOGLE_OAUTH_IN_PRODUCTION` | ❌ | false | Require both Google OAuth credentials during production validation when OAuth is a release requirement |
| `REQUIRE_IT_SERVICE_CREDENTIALS_IN_PRODUCTION` | ❌ | false | Require the optional IT service-account email/password pair during production validation |
| `GOOGLE_API_KEY` | ❌ | — | Gemini AI key for chatbot |
| `CHATBOT_PORT` | ❌ | 5000 | Flask chatbot service port |
| `ESCROW_AUTO_RELEASE_HOURS` | ❌ | 72 | Legacy-named Finance-review delay measured from the `DELIVERED` tracking event; the job verifies the order but does not release funds |
| `ESCROW_RELEASE_JOB_INTERVAL_MS` | ❌ | 300000 (5 minutes) | Interval between `releaseEscrowFundsJob()` runs; minimum 60000 |
| `ESCROW_LARGE_TRANSACTION_THRESHOLD` | ❌ | 50000 | Ledger amount (₱) at/above which a transaction is surfaced in the Admin Escrow Center "Monitoring" tab *(Phase 3)* |

---

## 22. Known Technical Debt

| Item | Category | Priority | Description |
|---|---|---|---|
| `server.cjs` still owns bootstrap/runtime lifecycle | Architecture | Medium | Phase 0A Milestone 3 removed duplicate inline API declarations; remaining `server.cjs` responsibilities are bootstrap/configuration, static serving, Socket.IO/job lifecycle, and graceful shutdown |
| Bearer JWT still accessible to JavaScript | Security | Medium | Token storage moved from `localStorage` to `sessionStorage`; future architecture phase should evaluate httpOnly SameSite cookies plus CSRF protections |
| Rate-limit state is in-memory | Infrastructure | Medium | Phase 0C added endpoint/global limiters; configure persistent Redis for multi-instance production correctness |
| Security logs are console-only | Observability | Medium | Phase 0C added structured `[SecurityAudit]` logs; forward them to a centralized log drain or SIEM |
| CI/CD pipeline | DevOps | Medium | GitHub Actions quality gates and an explicit non-deploying Render gate are implemented, but live CI execution and configured CI/prod secrets remain unverified |
| Redis in-memory fallback | Infrastructure | Medium | Rate limits and sessions not persistent |
| No database migrations tool | Database | Medium | Schema changes managed by ensure*() functions; no versioned migrations (e.g., Flyway, node-pg-migrate) |
| `trading_routes_temp.js` | Architecture | Low | Temp file suggests in-progress route refactoring |
| Single background job timer | Scalability | Low | `setInterval` is not suitable for multi-instance deployment — the Finance-review job may be redundantly polled; row locks and status transitions are idempotent, but a single scheduler/worker would be more efficient |
| Limited structured logging outside security events | Observability | Medium | General application logs still need broader structured logging conventions |
| No APM/monitoring | Observability | Medium | No error tracking (e.g., Sentry) |
| Windows-only admin .exe | Platform | Low | Cross-platform packaging not implemented |
| `EscrowBardge.jsx` filename typo | Code Quality | Low | Component file is misspelled (`Bardge` vs `Badge`); exports are correctly named `EscrowBadge`/`TrustRow` and all imports are consistent, but the filename should eventually be corrected across `CheckoutPage.jsx`, `ProductDetailPage.jsx`, and the test mock in `checkoutLocationAutofill.test.jsx` |
| Isolated PostgreSQL execution evidence | QA/Release | High | Must pass in GitHub Actions or a local Docker-enabled environment before declaring Phase 0D production-ready |
| Full repository lint baseline | Code Quality | Medium | `lint:full` still reports legacy/test-tree findings; CI uses the documented scoped production-source lint command |
| Dependency audit findings | Security | High | High/critical `npm audit` results block CI and require remediation before release |
| Update 86 `trust-nest` gitlink | Repository Integrity | Medium | The remote commit adds a nested-repository gitlink pointing to an older TrustNest commit; confirm whether it was intentional and remove or document it before treating the repository tree as canonical |

The status-only production configuration validator also checks `PASSWORD_RESET_EMAIL_FROM`, `PASSWORD_RESET_EMAIL_FROM_NAME`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `IT_MASTER_PASSWORD`, `IT_SERVICE_EMAIL`, and `IT_SERVICE_PASSWORD`. Incomplete OAuth or IT service-account pairs are reported as invalid; the optional pairs become blocking only when their corresponding `REQUIRE_*_IN_PRODUCTION` policy is enabled. `CONFIG_VALIDATION_CONTEXT=production` activates production-required checks even if `NODE_ENV` is absent, so a context-only validation cannot silently downgrade the policy.

---

*This document should be updated every time a new feature, architectural decision, API endpoint, table, or significant code change is introduced. See `PROJECT_OVERVIEW.md` for the product-level history and changelog.*

## Frontend Root Layout Correction (2026-08-27)

`src/App.css` no longer constrains `#root` to a centered 1280px box or adds starter padding. The root now spans the viewport, allowing the application shell and full-width surfaces to use the available left and right space; intentional content widths remain controlled by their own layout containers.

- Changed: `src/App.css`

## P1.3-FIX — MESSAGE Notification Sender Identity (2026-08-19)

- `backend/middleware/auth.cjs` and the legacy-compatible `auth.js` path now include the persisted `users.name` in `req.user`, closing the identity gap between JWT authentication and messaging.
- `MessagingService.sendBuyerMessage()` and `sendSellerMessage()` validate and reuse that server-side identity for the MESSAGE notification message while retaining the existing conversation ownership checks, recipient IDs, notification persistence, personal Socket.IO room, and event payload contract.
- Focused tests cover both directions, missing-identity rejection, recipient isolation, persistence shape, realtime notification consumption, and notification deduplication. Broader P1.3-R runtime verification remains outside this fix.

## P1.4 — Realtime Recovery / Resilience (2026-08-20)

The active runtime is `server.cjs` plus `backend/sockets/index.cjs`; the legacy-compatible
`backend/sockets/index.js` is not the active bootstrap path. The current recovery model is
**reconnect plus application-state synchronization**, not durable offline replay:

- Socket.IO uses JWT handshake middleware. Each connection is assigned only to its authenticated
  `user:{userId}` room. `conversation:join` checks `conversations.buyer_id` or `seller_id`, and
  `order:join` checks buyer/order-item seller ownership (with the existing admin exception).
- The active `new Server(server, ...)` configuration does not set `connectionStateRecovery`. A
  disconnected socket therefore loses server-side conversation/order room membership and does not
  receive events emitted while it is offline.
- `src/services/socket.js` tracks only the currently requested conversation/order rooms and emits
  their validated join requests on each `connect`. It clears those intents when replacing or
  deliberately disconnecting the authenticated session.
- On reconnect, `NotificationContext` reloads `/api/notifications` and
  `/api/notifications/unread-count`, treating the persisted unread count as authoritative so stale
  over-counts are corrected. `PortalMessagesPage` and `SellerMessagesPage` reload conversation
  summaries and active persisted message history. Existing persisted-ID upserts prevent duplicate
  notification/message presentation when API synchronization overlaps with realtime delivery.
- Notification rows and messages remain PostgreSQL-backed application state. An event emitted while
  a user is offline is **lost from the Socket.IO stream**, but the corresponding notification or
  message can be found by authenticated API synchronization if it was persisted successfully. This
  is not classified as durable offline replay or Socket.IO connection-state recovery.
- P1.4 verification coverage is in `src/test/unit/socketRecovery.test.js`,
  `src/test/integration/socketRecovery.test.js`, and the reconnect case in
  `src/test/integration/notifications.test.jsx`. No escrow settlement, wallet calculation, ledger,
  payment confirmation, refund, or seller payout path is part of this change.

## P1.1-FIX — Financial Wallet and PaymentIntent Correctness (2026-08-19)

- `backend/src/utils/escrowHelpers.cjs` provides exact cent-based decimal operations for financial service calculations while retaining numeric read-model normalization for API compatibility.
- `EscrowService` normalizes PostgreSQL `NUMERIC` seller amounts before hold arithmetic and applies the same exact operations to release, refund, adjustment, and ledger before/after calculations without changing row locks or transaction boundaries.
- `BuyerService.createPaymentIntent()` reuses validated existing intents in reusable states and creates a new intent only for `canceled`; Stripe amount checks use exact minor-unit conversion.
- `src/test/financial/financialSystemVerification.test.js` and `src/test/integration/financialPostgres.integration.test.js` cover consecutive holds, decimals, multiple sellers, release/refund, rollback, concurrency, ledger/audit values, and the PostgreSQL runtime reproduction. `src/test/integration/buyerPaymentFlow.test.js` covers PaymentIntent lifecycle reuse/retry and validation boundaries. PostgreSQL and Stripe TEST MODE execution remain environment-gated.

## Update 86 — Buyer Checkout and Payment Boundary (2026-08-18)

Commit `941e71e4d15544de2d8486f9118d1ed21ac40023` changes the buyer checkout boundary as follows:

- `BuyerService.createOrder()` now requires a 16–200 character checkout idempotency key, accepts only normalized `CARD` payment, rejects duplicate products and non-positive quantities, locks active product rows, decrements stock, and creates an order in `PENDING` without creating escrow financial rows.
- `orders.checkout_key` is added to `schema.sql` with a unique partial index on `(buyer_id, checkout_key)`; `server.cjs` bootstraps the same column/index through `ensureOrderCheckoutKeyColumn()` for existing databases.
- `createPaymentIntent()` validates the buyer-owned order and payment method, reuses or validates stored Stripe intents, returns payment metadata/status, and supports a deterministic mock intent when Stripe is not configured.
- `confirmPayment()` verifies intent ownership, buyer/order metadata, amount, currency, and success status before locking the order and transitioning `PENDING` to `PAYMENT_HELD`. Escrow wallet, payment, ledger, and audit mutations remain behind the shared `recordPaymentHeld()` boundary and are idempotent under repeated confirmation/webhook delivery.
- `cancelPayment()` and `POST /api/payments/cancel` cancel only pending orders and restore reserved `order_items` quantities. Buyer controller errors now consistently return `BuyerServiceError.status` for payment endpoints.
- `CheckoutPage.jsx` persists a checkout fingerprint/key in `sessionStorage`, starts payment after order creation, mounts Stripe Elements through the Stripe.js browser script and `VITE_STRIPE_PUBLISHABLE_KEY`, confirms payment before clearing the cart, and offers payment cancellation. `render.yaml` and `.env.example` expose the new publishable-key configuration.
- Regression coverage was added in `src/test/integration/buyerPaymentFlow.test.js` and `src/test/integration/checkoutLocationAutofill.test.jsx`. The commit’s test additions are recorded here; no hosted CI result is inferred from the commit alone.

The same remote commit also adds a `trust-nest` mode-160000 gitlink pointing at an older repository commit. This is recorded as a repository-integrity follow-up, not as an application dependency or runtime component.

## Phase 0A Runtime Integration and Legacy Cleanup (2026-07-21 to 2026-07-23)

`backend/src/bootstrap/registerRoutes.cjs` is the active composition root for the extracted system, auth, product, buyer, order, seller, wallet, escrow, dispute, verification, analytics, notification, and messaging HTTP domains. It creates the shared `EscrowService` instance and injects transactional payment-hold, release, refund, and freeze methods into buyer, order, dispute, admin, escrow, and scheduled-job flows.

Phase 0A Milestone 3 removed the remaining unreachable inline HTTP handlers from `server.cjs`, leaving all API endpoints declared once by extracted route modules. `server.cjs` now owns bootstrap/configuration, database initialization, static serving, Socket.IO and job lifecycle, and graceful shutdown.

## Phase 0B Milestone 1 - Financial Test & Verification Hardening (2026-07-24)

Added `src/test/financial/financialTestHarness.cjs`, `src/test/financial/financialSystemVerification.test.js`, and Vitest V8 coverage support to verify the financial architecture with isolated, repeatable automation. The suite exercises the real `EscrowService`, `BuyerService`, `DisputeService`, and `releaseEscrowFundsJob` using deterministic in-memory repositories, transaction rollback snapshots, and a fake database client for job selection.

Verified paths include payment holds, wallet balance movements, manual/QR/admin/auto releases, refunds, duplicate release/refund prevention, freezes, dispute refunds, appeals, and ledger/audit attribution. The initial suite intentionally marked four financial defects as expected-failing validations: partial-refund remainder release, targeted admin force-release amount handling, buyer dispute-open ledger/audit bypass, and seller-wins unfreeze behavior. See `docs/phase0b-financial-verification-report.md`.

## Priority 1 - Financial Correctness Bug Fixes (2026-08-04)

The four Phase 0B financial correctness risks are fixed in the shared escrow/dispute service boundary. `releaseEscrowPayment()` computes the remaining releasable amount from locked escrow state, targeted admin force-release no longer passes zero, dispute creation freezes escrow through `EscrowService.freezeEscrowPayment()` with ledger/audit markers inside the dispute transaction, and seller-wins resolution calls `unfreezeEscrowPayment()` so the active freeze is resolved and escrow returns to `HELD` for the governed review/release path. The focused financial regression suite now passes 24/24 tests.

## Phase 0C Milestone 1-7 - Security Hardening & Information Security Assurance (2026-07-28)

Phase 0C added Helmet headers, endpoint-specific brute-force throttles, global API rate limiting, sessionStorage token migration, production JWT secret validation, optional issuer/audience claim binding, Socket.IO auth alignment, structured security logging, sensitive field redaction, body limits, and safe malformed-payload responses. See `docs/phase0c-security-hardening-report.md` for the full security findings and validation evidence.

## Phase 0D - Production CI/CD & Deployment Readiness (2026-08-09)

- Added isolated PostgreSQL/Redis Compose infrastructure and test database safety guards.
- Added real PostgreSQL financial integration coverage for financial state transitions, ledger/audit/wallet invariants, transaction rollback, disputes, and row-lock concurrency.
- Added HTTP/RBAC financial smoke checks, safe production configuration validation, build/syntax verification, production smoke tests, npm audit gating, CI artifacts, and a main/production deployment gate that does not auto-deploy Render.
- Added `TEST_DATABASE_URL`, `REQUIRE_STRIPE_IN_PRODUCTION`, `REQUIRE_S3_IN_PRODUCTION`, and `REQUIRE_REDIS_IN_PRODUCTION` to the operational configuration model.
- Phase 0D is implemented but is not assessed as production-ready until CI executes with configured secrets and the required PostgreSQL, Docker, smoke, and dependency-audit gates pass.

## Phase 0D-V - Production Readiness Verification & Release Audit (2026-08-10)

- Verified locally: scoped production lint; 145 unit/property/OAuth tests; 37 focused security tests; 24 financial service regression tests; Vite production build; 97 CommonJS syntax checks; Compose YAML parsing; and tracked-file secret scanning.
- Not verified locally: real PostgreSQL/Redis integration, HTTP/RBAC financial smoke, Docker build/runtime/health, Socket.IO production smoke, live CI, and Render environment validation, because the Docker engine is unavailable and production/CI credentials are not present.
- Full repository lint has 64 legacy/test-tree errors. The complete Vitest run has 170 passing, 15 failing, and 6 skipped tests; the failures are legacy live integration tests requiring an API server plus an existing teardown foreign-key defect.
- `npm audit --audit-level=high` fails with 21 vulnerabilities (11 high and 2 critical). This is a release-blocking dependency/security finding.
- The Docker final image now copies the active `backend/` runtime tree and uses locked `npm ci` installation. CI now runs the built image, verifies `/api/health`, executes production smoke checks against that image, and validates graceful shutdown. These workflow changes still require live CI evidence.
- Release verdict: **NOT PRODUCTION READY**. See `docs/phase0d-v-production-readiness-verification-report.md` for the command evidence and gate matrix.
---

## Current As-Built Record — Admin Electron, Store Hub, and Delivery (2026-11-19)

### HET Portal brand rename

- The active user-facing product identity is **HET Portal**, formerly **TrustNest**. Current source evidence appears in `src/App.jsx`, `src/components/layout/Footer.jsx`, `src/components/Chatbot.jsx`, `src/components/auth/AuthExperienceShell.jsx`, `src/components/layout/DeliveryPortalLayout.jsx`, and Admin Electron authentication/shell components.
- This is a brand-layer rename. `trustnest.me`, `trustnest.com`, `trustnest_test`, `trustnest-admin`, package/app identifiers, asset names, and TrustNest compatibility strings remain technical or historical identifiers. No full domain, database, package, or hosted-environment migration is inferred from the user-facing rename.

- **Added:** governed Admin Team controls, canonical modules/permissions, the `STORE_HUB_AND_ACCOUNT_OPERATIONS` team, and dedicated Store Hub review, payout, recovery, and transition-case views. The current active policy has five operational teams; historical `FULFILLMENT_AND_LOGISTICS` operations are retired.
- **Replaced:** canonical `MERCHANT_AND_CATALOG` with `MARKETPLACE_AND_CATALOG`; existing assignment and related team labels are migrated rather than staff accounts being deleted. Store Hub management is assigned to its own team. Store Hub Manager/Seller/Delivery portal routing now respects server-resolved business relationships rather than relying only on `users.role`.
- **Added:** Owner/business registration and evidence workflow, Owner-email verification, review states, Manager provisioning and single-use setup invitations, Store Hub employee IDs, business-scoped workforce/catalog/payout flows, Manager recovery, account-transition case records, and sensitive-document audit/removal/purge lifecycle.
- **Added:** read-only readiness checks and fail-closed feature gates for Store Hub dependencies. Electron views communicate over typed IPC and the main-process API client; backend assignment/module/permission and business-scope checks remain authoritative.
- **Added:** the local Delivery implementation chain from Jobs 2.12–2.19: immutable business identity, task/assignment/attempt/evidence persistence, Order State/Application Transition Boundary ownership, distinct execution and management predicates, idempotency/fencing, retry, assigned-actor completion, bounded evidence, and governed disposition. Local disposable-PostgreSQL verification passed within the documented boundaries; all five runtime gates remain CLOSED in the verified local runtime.
- **Added:** Finance-controlled non-COD settlement behavior. Buyer confirmation/QR handover and the 72-hour review job do not release escrow; Finance & Escrow releases eligible held funds and completes the order. COD remains outside escrow settlement.
- **Added:** local case-coordination, product-flag, and escrow-review-timer changes for TSR/MC/SHAO/FE collaboration, plus the business-map-coordinate rollback. These are repository changes with additive migrations/release records; they are not hosted deployment proof.
- **Not implemented/authorized by these records:** automatic conversion of legacy Seller/Buyer identities into Store Hub accounts; Phase C account-transition decisions remain fail-closed; production document purge or Manager invitation redemption for a particular registration is not implied by code presence or business verification.
- **Known defect:** Admin registration review controls should be disabled for `PENDING` records because the backend accepts decisions only in `SUBMITTED`/`UNDER_REVIEW`.
- **Migration evidence:** migration files define changes, but database state is environment-specific. Do not infer that every hosted or local database has applied every migration from CI success or a live web deployment alone.

## 23. Mobile-First Design

## Changelog

- 2026-11-19 — Recorded the active product brand rename from TrustNest to HET Portal. User-facing workflows use HET Portal, while TrustNest technical namespaces, domains, package/database identifiers, and compatibility paths remain intentionally preserved; no hosted rename or namespace migration is claimed.

- 2026-11-19 — Reconciled the canonical architecture record with the current source and supplied implementation reports. Corrected the active Admin team/case scope, recorded the local Delivery Jobs 2.12–2.19 implementation and verification boundary, documented Finance-controlled non-COD escrow release, and preserved Store Hub Stage 6 and hosted/production evidence as separate unresolved gates.
- 2026-10-25 — Added candidate-specific notification-constraint release controls that pin all five Delivery runtime gate IDs and observed state/version pairs before and after the schema-only repair. This is a release safeguard, not a gate transition or deployment authorization.
- 2026-10-18 — Recorded local dispute coordination for TSR, MC, SHAO, and FE: dispute-linked Marketplace product flags, SHAO referrals and business-status coordination, persisted escrow-review timer pause/resume, and removal of business map-coordinate editing. Platform Governance remains outside the cases module; the related migrations and hosted behavior remain unverified.
- 2026-10-17 — Recorded the Finance-controlled delivery settlement correction: non-COD buyer confirmation and QR handover stop at `HANDOVER_VERIFIED`, the 72-hour job queues eligible orders for Finance review, Finance releases escrow and completes the order, and COD bypasses escrow review. No hosted deployment or production state is claimed by this local record.
- 2026-09-25 — Recorded local PASS closure for Delivery Jobs 2.12–2.19: foundation, authorization, task/assignment lifecycle, execution/retry/evidence, completion, integration/security, runtime-gate verification, and final recovered-delivery demonstration. The five canonical gates remain CLOSED; hosted/provider/retention state remains outside the evidence boundary.
- 2026-11-19 — Clarified the payment-provider replacement boundary: Xendit is used for new card hosted sessions and supported GCash/Maya checkout; Stripe remains only for legacy PaymentIntent/webhook reconciliation. Hosted provider configuration and production traffic remain unverified.

- 2026-10-06 — Fixed the critical cross-portal authentication bug where a Store Hub Manager/Seller/Delivery session that changed its URL to `/` was treated as a Buyer Portal session (profile showing `Role: buyer`). Root cause: business Managers bind to `business_memberships` from an existing account so `users.role` keeps its original `buyer` value; `Layout.getAuthenticatedUserPortal()` ignored `storeHubContext` and defaulted non-seller/admin roles to `buyer`; and `requireBuyerAccount` was a pure role-column check. `auth` now resolves `req.hasStoreHubRelationship` from both Store Hub relationship tables per request (claim-based fail-safe), `requireBuyerAccount` and the `requireRoles('buyer')` branch reject Store Hub identities with 403 `STORE_HUB_ACCOUNT_BLOCKED`, `/api/feedback` gained the missing `requireBuyerAccount` gate, and the frontend Layout/ProfilePage/authSession/cart/product/transition/login guards redirect Store Hub sessions to `/manager`, `/seller/dashboard`, or `/delivery`. No schema changes; legitimate Buyer registration/login unaffected. Verified by 14 new backend tests (`src/test/unit/storeHubBuyerPortalIsolation.test.js`) and 10 new cross-portal integration tests (SH-1–SH-10); full suite 58 files / 548 tests pass, `npm run lint` clean. (Author: GitHub Copilot; `backend/middleware/auth.cjs`, `backend/src/routes/buyer.routes.cjs`, `src/components/layout/Layout.jsx`, `src/utils/authSession.js`, `src/pages/profile/ProfilePage.jsx`, `src/pages/cart/CartPage.jsx`, `src/pages/products/ProductDetailPage.jsx`, `src/components/buyer/ProductCard.jsx`, `src/components/auth/BuyerSellerTransitionGuard.jsx`, `src/pages/auth/LoginPage.jsx`, `src/test/unit/storeHubBuyerPortalIsolation.test.js`, `src/test/integration/crossPortalAuth.test.jsx`)
- 2026-10-05 — Corrected local Google OAuth callback configuration: removed the duplicate production `SERVER_URL` override in `.env`, aligned `PORT` and the Vite proxy on 4010, and verified the running backend returns the local callback URI. (Author: GitHub Copilot; `.env`, `PROJECT_REVIEW.md`, `TECHNICAL_ARCHITECTURE.md`)
- 2026-10-01 — Recorded the reproducible local Store Hub S6-03 rollback control rehearsal. A disposable PostgreSQL custom dump restored the fresh 82-table T0 exactly; release verification failed closed before reapply; the frozen manifest reapplied and verified 10 artifacts/40 checks; controlled-source health returned 200; and the Store Hub authorization/legacy-flow verifier passed. Exact previous build `0e35db7` returned health 200 but failed rollback acceptance because its Delivery migration checksum/history mismatch was logged while the listener still opened. Hosted restore evidence, named approvals, Render plan confirmation, and S6-03 advancement remain separate gated concerns. (Author: GitHub Copilot; `Delivery/Store_Hub_Stage_6_S6-03_Release_Control_Definition.md`, `Delivery/Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md`, `_s603_rollback_command_evidence_2026-10-01.md`, `_s603_rollback_t0.json`, `_s603_rollback_applied.json`, `_s603_rollback_restored.json`, `_s603_rollback_restore-report.md`)

- 2026-09-06 — Seller onboarding progress bars now derive semantic states from persisted progress and status: completed is green, the next uncompleted step is white, and future is gray. Scoped colors avoid dark-theme utility overrides, disabled opacity no longer changes bar appearance, rejected/resubmission states remain incomplete, and semantic regression tests cover repeated navigation. (Author: GitHub Copilot; `src/pages/seller/SellerOnboardingPage.jsx`, `src/styles/seller-public.css`, `src/test/unit/SellerOnboardingPage.stepBar.test.jsx`)
- 2026-09-06 — Added a shared 1px slate edge to every seller onboarding progress bar, preserving the semantic colors while maintaining visibility across light and dark seller themes. (Author: GitHub Copilot; `src/styles/seller-public.css`, `src/test/unit/SellerOnboardingPage.stepBar.test.jsx`)

- 2026-08-31 — Restored OAuth/auth startup compatibility by passing both legacy and canonical client-origin config names into the modular route setup, preventing `CLIENT_URL` undefined crashes while preserving the current `CLIENT_ORIGIN`/`SELLER_CLIENT_ORIGIN` contract. (Author: Jeffrey Autentico; `server.cjs`, `backend/src/routes/auth.routes.cjs`)

- 2026-08-29 — Normalized the buyer/seller theme font stacks so light/dark switching keeps the same typography instead of swapping families mid-theme transition; the app uses consistent Inter/Poppins CSS variables for both modes. (Author: Jeffrey Autentico; `src/components/layout/SellerLayout.jsx`, `src/pages/seller/styles/material-dark.css`)

- 2026-08-27 — Updated the avatar URL integration fixture to create the active seller business membership required by seller messaging authorization, restoring coverage for all 15 HTTP integration tests. (Author: GitHub Copilot; `src/test/integration/avatarUrls.test.js`)
- 2026-08-27 — Widened the public seller registration guide shell to a 1440px responsive content frame so section borders, cards, process steps, and CTAs use the available desktop width consistently. (Author: GitHub Copilot; `src/components/layout/Layout.jsx`, `src/index.css`)
- 2026-08-26 — Refined the homepage against the supplied editorial-commerce reference: the hero now uses a shorter landscape frame and a locally bundled family-in-kitchen image cleared for website/e-commerce use under the [Pexels free-use photo license](https://www.pexels.com/license/), with a catalog-image fallback; `CategoryQuickLinks` now presents a `Most popular categories` horizontal rail ordered from the popular catalog feed; Featured Products and New Arrivals now expose accessible previous/next rails instead of direct `View all` jumps. Added `RailControls.jsx` and `useHorizontalRail.js`; existing API, route, cart/auth, payment, escrow, messaging, dispute, seller, admin, and role contracts remain unchanged. (Author: Codex)
- 2026-08-25 — Recomposed the public buyer marketplace homepage around product discovery: added the shared announcement bar, editorial hero, real-category explorer, separate popular/newest product sections, buyer-value story, purchase-flow explanation, distributed trust signals, seller CTA, and support section. Reused `productsAPI.list()` and the existing `ProductCard` auth/cart behavior; no backend, payment, escrow, messaging, dispute, or role contracts changed. Added responsive buyer styles in `src/styles/marketplace.css` and corrected hash navigation to use native document anchors. (Author: Codex)
- 2026-08-24 — Self-hosted the Tabler icon webfont through the frontend dependency graph instead of loading its stylesheet from jsDelivr, keeping production style requests compatible with the existing CSP (`index.html`, `src/main.jsx`, `package.json`, `package-lock.json`). (Author: GitHub Copilot)
- 2026-08-23 — Hardened local integration-test setup by loading `.env` for disposable database initialization, corrected seller registration expectations, and fixed avatar-test cleanup ordering for `order_items` foreign keys. Full `npm test` passes: 35 test files and 277 tests. (Author: GitHub Copilot; `scripts/init-test-db.cjs`, `src/test/integration/registerFlow.test.jsx`, `src/test/integration/avatarUrls.test.js`)
- 2026-06-24 — Added optional `GOOGLE_REDIRECT_URI` environment variable and updated server to use it when present to avoid `redirect_uri_mismatch` errors. See `server.cjs` and `GOOGLE_OAUTH_SETUP.md` for details. (Author: Jeffrey Autentico)

TrustNest uses a mobile-first approach with responsive TailwindCSS classes. Key design decisions:

### 23.1 Breakpoints

| Breakpoint | Width | Usage |
|---|---|---|
| Default | 0-639px | Mobile phones (primary design target) |
| sm | 640px | Large phones, small tablets |
| md | 768px | Tablets |
| lg | 1024px | Desktop, SellerLayout mobile drawer trigger |
| xl | 1280px | Large desktop |

### 23.2 Touch Targets

All interactive elements use minimum 44px touch targets per WCAG accessibility guidelines:
- Button: `py-2.5` padding ensures 44px minimum height
- Input: `0.875rem` vertical padding for comfortable touch input
- Form controls: Properly sized for finger tap

### 23.3 Mobile Navigation

- **Buyer portal**: Navbar.jsx with hamburger menu at `< md` breakpoint
- **Seller portal**: SellerLayout.jsx with mobile drawer at `< 1024px`
- **Messages**: PortalMessagesPage.jsx has isMobile state (1024px breakpoint)

### 23.4 Responsive Patterns

- **Grids**: `grid-cols-2` on mobile, `lg:grid-cols-4` on desktop
- **Forms**: Stack vertically on mobile, side-by-side on desktop
- **Tables**: Card-based alternatives on mobile (SellerOrdersPage)
- **Horizontal scroll prevention**:
  - `overflow-x: hidden` on html selector
  - Responsive tables with overflow wrappers where needed

### 23.5 SellerPortal Mobile

The SellerLayout component includes:
- Desktop sidebar: `md-sidebar` at lg+ breakpoint
- Mobile drawer: `md-mobile-nav` with backdrop at < 1024px
- Hamburger toggle: `md-header__menu` button in header
- Card-based order list instead of wide tables

### 23.6 Accessibility

- Touch targets = 44px
- Readable font sizes (14px base, 12px-13px secondary)
- Proper focus states on all interactive elements
- Keyboard navigable menus

### 23.7 Buyer Marketplace Homepage

The public buyer homepage follows an editorial commerce sequence: announcement/value bar → full-bleed discovery-led hero → popular-category rail → popular products → marketplace value story → newest-products rail → simple purchase flow → trending products → context-specific trust signals → approved business seller CTA → support. Product collections call the existing `GET /api/products` endpoint with `sort=popular` or `sort=newest` and render only returned rows; loading, partial API failure, and empty states remain explicit. The hero uses the local `public/trustnest-family-kitchen-hero.jpg` editorial asset (with a returned catalog image as an error fallback) and keeps a shorter landscape frame on desktop while preserving a readable mobile crop. `useHorizontalRail` and `RailControls` provide keyboard-focusable, touch-scrollable, previous/next rails for popular categories, Featured Products, and New Arrivals; direct Products-page links remain available elsewhere in the shell.

The buyer `Navbar` keeps search, cart, theme, notification, auth, and role-portal controls while adding native document anchors for homepage Categories and How it works navigation. `ProductCard` remains compatible with the existing cart/auth redirect rules, but now uses an article/link/button structure for keyboard semantics. Seller verification continues through `TrustBadge` (emerald/green semantic), while the card-level protected transaction label uses a separate teal semantic style.

## Phase 0D-R - Production Blocker Remediation (2026-08-10)

The current release-remediation state supersedes the Phase 0D-V release verdict without rewriting that historical report:

- `package.json` and `package-lock.json` use targeted patched dependency versions and compatible npm overrides. The current audit has 0 high, 0 critical, 0 low, and 2 moderate findings; the remaining advisory is the active AWS SDK v2 line and its nested UUID 8 dependency.
- `backend/db.cjs` defaults to PostgreSQL TLS in production. `DB_SSL=false` is an explicit disposable local-test override used by the CI Docker container against the non-TLS Compose PostgreSQL service.
- The active production Docker image contains `dist/`, `server.cjs`, `backend/`, and production dependencies, exposes port 4000, connects to isolated PostgreSQL/Redis, passes health and smoke checks, and exits 0 after Docker SIGTERM shutdown.
- The real PostgreSQL suite passed 6/6 financial integration tests, and the HTTP/RBAC harness passed against the running image. Redis connectivity, namespaced isolation, live rate limiting, and fallback failure behavior were verified.
- GitHub Actions and actual Render environment values remain unverified due to missing authenticated access. The release verdict is **BLOCKED** until those external gates produce direct evidence.

See `docs/phase0d-r-production-blocker-remediation-report.md` for the current evidence matrix, failure classifications, residual debt, and next required action.

## Phase 0D-G.1 - CI Docker Smoke & Production Smoke Gate Correction (2026-08-10)

The Docker verification boundary is explicit: CI builds the production image, starts `trustnest-ci`, waits for its Docker healthcheck to report `healthy`, records its network/port identity, and runs `/app/scripts/production-smoke.cjs` via `docker exec` with `SMOKE_BASE_URL=http://127.0.0.1:4000`. The in-container target removes ambiguity between the runner and the application process; the host-published port remains available for diagnostics.

The smoke CLI has two modes. `full` is restricted to local/CI controlled targets and retains the existing Stripe webhook POST probe. `production-safe` performs only read-only GET/handshake/frontend/Redis checks and explicitly reports the webhook as `NOT RUN — MUTATING PRODUCTION OPERATION`. Render hosts are recognized as production by default, and an explicit production target cannot use full mode.

## Phase 0D-G.2 - GitHub Actions PostgreSQL Initialization Failure Diagnosis (2026-08-10)

The CI service lifecycle now runs `docker compose -f docker-compose.test.yml up -d --wait --wait-timeout 60 postgres redis` before the existing `npm run test:db:reset` command. This makes the Compose healthchecks an explicit workflow barrier rather than relying on detached startup timing. Local PostgreSQL 16 reproduction showed that the previous sequence could overlap the Postgres image's bootstrap server shutdown/final-server restart; the reset then received `Connection terminated unexpectedly`. After the wait barrier, the unchanged `scripts/init-test-db.cjs` command initialized `schema.sql` successfully against the disposable `trustnest_test` database.

No financial service, schema, repository, database guard, Redis implementation, or production deployment behavior changed. The workflow still uses the isolated `TEST_DATABASE_URL` boundary; `CI_DATABASE_URL` remains limited to the later production-configuration validation step. The live GitHub Actions rerun is still required before this gate can be called fixed.

## Phase 0D-G.3 - Google OAuth Credential Remediation (2026-08-11)

The tracked-file secret scanner now detects the Google OAuth client-secret format found during the release evidence audit (`GOCSPX-...`) and non-placeholder `GOOGLE_CLIENT_SECRET` assignments wherever they occur in tracked files. Findings report only file, line, and category; secret values are never emitted. Existing private-key, Stripe, webhook, and AWS patterns remain active.

`GOOGLE_OAUTH_SETUP.md` contains only non-secret examples and instructs operators to supply the real value through the local/deployment environment. The remediation does not change runtime configuration, production data, or deployment behavior. The credential-shaped value remains in reachable Git history; the credential was rotated outside the repository, while history remediation requires a separate controlled owner-authorized operation.

## Phase 0D-G.4-D.1 - CI Diagnostics Artifact Remediation (2026-08-12)

The CI workflow now declares `CI_ARTIFACT_DIR=ci-artifacts` and uses that variable for all diagnostic producers and the `actions/upload-artifact@v4` path. The directory is created immediately after checkout, before Node setup and dependency installation, so failures in dependency installation, isolated PostgreSQL/Redis startup, schema initialization, or CI configuration validation retain an initialization record and stage output where available.

The workflow continues to execute the existing lint, unit/property, frontend, financial/PostgreSQL, build, Docker, smoke, secret-scan, npm-audit, graceful-shutdown, cleanup, and deployment-gate boundaries. On every quality-gate exit path it additionally captures PostgreSQL and Redis Compose logs plus a constrained Docker/container record containing only identity, status, health, network, and port metadata; unrestricted Docker inspection and environment dumps are not used. Artifact upload now fails visibly when the configured path has no files (`if-no-files-found: error`), while the early initialization file makes that requirement safe for legitimate failures before later producers run.

The phase report is [`docs/phase0d-g4d1-ci-diagnostics-artifact-remediation-report.md`](docs/phase0d-g4d1-ci-diagnostics-artifact-remediation-report.md). Local static and synthetic lifecycle checks passed; hosted GitHub Actions artifact availability remains unverified until an authenticated rerun is performed on a new commit.

## P1.5 Security & Financial Authorization Remediation (2026-08-20)

### QR handover trust boundary

`BuyerService.getQr()` issues a short-lived HMAC-signed compact payload using `QR_SIGNING_SECRET` (falling back to the existing JWT secret unless explicitly configured). The payload is not an authorization grant by itself: its SHA-256 hash, authenticated buyer ID, order ID, expiry, and consumption state are stored in `order_handover_tokens`. `verifyQr()` verifies the signature and expiry, compares the signed buyer ID with the authenticated server identity and locked order owner, locks and consumes the token, then records `HANDOVER_VERIFIED`; it never releases escrow. A consumed token cannot be replayed; tampering with buyer or order identity invalidates the signature.

### Dispute authorization matrix

| Operation | Allowed actors |
|---|---|
| View admin dispute analytics/list/detail | Any authenticated `admin` (`users.role = 'admin'`) |
| Resolve dispute / resolve appeal / issue resolution refund | Any authenticated `admin` (`users.role = 'admin'`) |
| Freeze escrow through the admin dispute update path | Any authenticated `admin` (`users.role = 'admin'`) |
| View/respond as buyer or seller | Existing resource-owner and portal rules |
| Non-admin actors accessing admin dispute endpoints | Denied (HTTP 401/403) |

The route middleware (`requireAdmin`) and `DisputeService` enforce the administrative boundary (`users.role = 'admin'`). Financial writes occur inside the shared `EscrowService` transaction. Audit attribution (`resolved_by`, `admin_id`) is faithfully recorded for every dispute resolution action.

### Logout and credential lifecycle

TrustNest uses stateless JWT access tokens and has no refresh-token endpoint. `POST /api/auth/logout` hashes and stores only the current bearer credential in the existing Redis-backed or process-local fallback store until its JWT expiry; API and Socket.IO authentication reject that credential thereafter. This is current-token revocation, not global account-session invalidation. If the revocation store cannot accept the record, logout returns an error and does not claim revocation.

### Dispute schema reconciliation

The active dispute admin update contract requires `disputes.resolution_note` and `disputes.resolved_by`. Both columns are now present in `schema.sql`, added idempotently by startup reconciliation, and included in `scripts/migrations/20260820_p15_security_authorization.sql`; this removes the repository/schema drift that caused admin dispute listing and updates to fail with SQL errors.

## P1.5.1 Alpha Gate Closure Remediation (2026-08-21)

### Admin dispute handler binding

`DisputeController.listAdminDisputes` normalizes query parameters through an instance helper before entering its `try` block. Because Express passes the method as a route callback, the method is explicitly bound in the controller constructor. The regression test at `src/test/unit/adminDisputeList.test.js` calls the route-style handler and verifies the returned mapping, `AUDIT_VIEWER` read access, invalid-query defaults, and non-admin denial. This closes the observed `Cannot read properties of undefined (reading 'toInteger')` failure without changing the dispute authorization matrix.

### Validation boundary and financial state

The disposable HTTP workflow verified the following state transitions against PostgreSQL: `PENDING` order creation, payment-held escrow, buyer-created dispute, `DISPUTED`/`FROZEN` state, authorized resolution to refund, idempotent duplicate resolution rejection, one refund, no settlement, and the expected ledger records. PostgreSQL restart preserved the order, dispute, escrow, and ledger state. The real Stripe test-mode run verified payment-intent confirmation, declined-payment safety, cryptographically signed local test webhook handling, invalid-signature rejection, duplicate webhook idempotency, and metadata/order isolation. A generated local signed fixture is not evidence of external webhook delivery.

### Runtime safety restrictions

- **Object storage — `NOT VERIFIED`:** runtime initialization checks AWS credentials but does not verify the bucket target or policy. Without AWS, `server.cjs` writes uploads to `public_uploads`, and that directory is mounted through `express.static`. Controlled Alpha must provide a dedicated private non-production S3 bucket, verified target and least-privilege policy, or disable/fail closed on evidence uploads before enabling the flow.
- **Email — `NOT VERIFIED`:** a SendGrid provider is present in the local configuration, but no external delivery or destination safety was exercised. Controlled Alpha must use the console provider or an allowlisted sandbox sink until sender, provider, and recipient controls are directly verified.
- **Credential lifecycle:** logout stores a hash of the current JWT in Redis when available and rejects the token through API and Socket.IO middleware. Redis outage behavior is fail-closed for protected authentication; durability of the revocation record after a full backend/Redis restart remains `NOT VERIFIED`. There is no refresh-token flow.
- **Notifications:** the notification API and UI exist, but automatic order/payment/delivery/dispute lifecycle notifications are outside the current Alpha scope. The scope uses in-product order/dispute pages and messaging; this is a documented restriction, not a claimed delivery guarantee.
- **Jobs and monitoring:** escrow review/release scheduling and duplicate execution are covered by financial tests. Job startup/scheduling and structured security/application logs are present, and `/api/health` checks database reachability; maintenance-job execution after restart, centralized metrics, alerting, and log-retention controls remain `NOT VERIFIED`.

See [`docs/p1511-alpha-gate-closure-remediation-report.md`](docs/p1511-alpha-gate-closure-remediation-report.md) for the evidence matrix and the final-rerun boundary. The remediation status is **READY FOR FINAL P1.5 RERUN**; it is not a Controlled Alpha readiness declaration.

## P1.5.2 Alpha Safety Boundary Remediation (2026-08-21)

### Private evidence storage boundary

`server.cjs` retains the local `public_uploads` fallback only for public product/avatar media and serves only the `products_*` and `avatars_*` filename classes. Buyer order evidence, dispute evidence, and conversation attachments use `backend/src/storage/privateEvidenceStorage.cjs`. That adapter requires explicit `SENSITIVE_EVIDENCE_STORAGE_MODE=s3-private` and `SENSITIVE_EVIDENCE_S3_BUCKET`; otherwise it throws a controlled 503 before any file is written or database evidence row is inserted. The S3 upload requests `ACL=private` and server-side AES256 encryption.

Evidence rows expose authenticated API retrieval paths instead of direct object URLs. Buyer retrieval verifies order ownership; dispute retrieval verifies buyer/seller participation or administrator read access; both return private, non-cacheable responses. Existing legacy sensitive filenames under `public_uploads` are denied by the public-media allowlist.

### Alpha email boundary

Password-reset delivery is controlled by `ALPHA_EMAIL_MODE`. `console` never invokes a provider, `allowlist` requires a non-empty normalized `ALPHA_EMAIL_ALLOWLIST` and an exact recipient match before SendGrid/Resend delivery, and any other mode fails closed. Render configuration explicitly selects `ALPHA_EMAIL_MODE=console` and `PASSWORD_RESET_EMAIL_PROVIDER=console`; provider credentials alone cannot bypass the Alpha restriction. Password-reset logs do not emit recipient addresses or reset URLs.

Regression coverage is in `src/test/unit/p152SafetyBoundaries.test.js`. This remediation does not authorize a Controlled Alpha declaration or replace the final P1.5 gate.

The complete remediation evidence matrix is recorded in [`docs/p152-alpha-safety-boundary-remediation-report.md`](docs/p152-alpha-safety-boundary-remediation-report.md). Current status is **READY FOR FINAL P1.5 RERUN**.

## P1.5.3 Infrastructure & Operational Evidence Closure (2026-08-21)

### Docker and disposable infrastructure

The local Docker boundary uses Docker Desktop's `desktop-linux` context with WSL2. The prior CLI hang was isolated to the Docker Desktop control plane: the Linux engine was stopped, its named pipe was absent, and Docker logs recorded an update-recovery staging-space failure. After freeing host space and reinitializing only Docker Desktop processes, the backend and Linux engine pipes returned; Docker Engine 29.4.3, Compose v5.1.4, `docker info`, and `docker ps` were directly responsive.

`docker-compose.test.yml` remains the disposable integration boundary: PostgreSQL 16 is published on host port `15432` (container port `5432`), Redis 7 on `6479`, and PostgreSQL data remains in the named `trustnest_test_pgdata` volume. A marker row survived a PostgreSQL container restart. No Docker prune, factory reset, volume deletion, or unrelated-project container teardown was used.

### Scheduled-job restart evidence

`server.cjs` constructs `createJobRegistry()` after database initialization. `runStartup()` executes account deletion, archive cleanup, and escrow release once before `start()` installs the recurring intervals; `shutdown()` stops those timers before closing Redis, PostgreSQL, Socket.IO, and HTTP resources. Against the disposable database, a due account-deletion record was finalized during initial startup and a second due record inserted while the process was stopped was finalized during the restarted process startup. The restarted `/api/health` response reported `db:true`.

### Test teardown integrity

The PostgreSQL financial integration teardown now deletes fixture `dispute_resolutions` rows before fixture users because `dispute_resolutions.resolved_by` intentionally uses `ON DELETE RESTRICT`. This preserves the production referential-integrity constraint and fixes only test-fixture cleanup ordering.

Local evidence is complete for the Docker control plane, disposable PostgreSQL restart persistence, and scheduled maintenance recovery after process restart. Hosted Render behavior/configuration, private S3 target and policy acceptance, external email delivery, hosted Redis durability, and centralized monitoring/alerting/retention remain **NOT VERIFIED** and require separate owner/provider evidence. This section is not a Controlled Alpha readiness decision and does not replace the final P1.5 gate.

See [`docs/p153-infrastructure-operational-evidence-closure-report.md`](docs/p153-infrastructure-operational-evidence-closure-report.md).

## Job 2.4 — Authentication, Session Engine & Core (2026-09-11)

- Superseded the legacy Python Tkinter desktop client by introducing `admin_electron/`, a modern multi-process desktop application built with Electron 34, React 18, TypeScript, and Vite.
- Implemented secure session engine in `admin_electron/main/secureStore.ts` using Electron `safeStorage` (backed by Windows DPAPI, macOS Keychain, or Linux Secret Service) to ensure raw JWT bearer tokens never leak to the renderer process.
- Implemented direct administrator login flow without OTP requirements, establishing an isolated authentication lifecycle from buyer/seller OTP sessions.
- Created `shared/ipc-contracts.ts` defining `ADMIN_CHANNELS`, Zod 4 request validation schemas, and sanitized renderer types (`AdminUser`).
- Added robust session lifecycle management in `renderer/src/App.tsx`: `CHECKING_SESSION` → `LOGIN` / `OTP_CHALLENGE` / `REGISTER` / `ADMIN_SHELL`. 401 status clears the session; 403 preserves the session; backend connectivity failure maintains stored credentials while displaying a non-destructive offline warning.

## Job 2.5 — Core Admin Modules (2026-09-13)

- Implemented Wave-1 core operational module views in `admin_electron/renderer/src/views/`:
  - `DashboardView.tsx`: Real-time system pulse, platform overview KPIs (buyers, sellers, orders, disputes, deletion queue) via `GET /api/admin/overview`.
  - `OrdersView.tsx`: Order listing, pagination, search, status filtering, order detail drawer, and status progression via `GET /api/admin/orders` and `PATCH /api/admin/orders/:id/status`.
  - `DisputesView.tsx`: Dispute list, detail inspection (evidence, messages, order context), admin investigation status updates via `GET /api/admin/disputes`, `GET /api/admin/disputes/:id`, and `PATCH /api/admin/disputes/:id`.
  - `UsersView.tsx`: Platform user directory, search by name/email/role, verification toggling via `GET /api/admin/users` and `PATCH /api/admin/users/:id/verify`.
- Enforced the **Job 2.5 Order-Team Safety Rule (Defense-in-Depth)**: restricted order status updates in the orders view to operational fulfillment steps (`PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`). Fiduciary financial transitions (`COMPLETED` / escrow release, `REFUNDED`) are omitted from ordinary order operations to prevent accidental fund movements.
- Added 8 operational IPC channels with Zod schema validation in `admin_electron/shared/ipc-contracts.ts` and `admin_electron/main/ipcHandlers.ts`.

## Job 2.5.1 — Admin Authentication, Registration & Assignment Architecture Review (2026-09-13)

- Conducted exhaustive repository audit published in `docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md`.
- Identified critical security gap **C-01 — Unrestricted Admin Operational Access**: under unconstrained Model A, any user with `role = 'admin'` gained global access to all 5 functional teams and 10 modules, able to trigger sensitive escrow release/refund/freeze and dispute resolution actions without verification.
- Identified critical security gap **C-02 — Unrestricted Admin Invitation Generation**: `canGenerateAdminInvites()` defaulted to any admin, allowing unconstrained invite creation.
- Confirmed that `requireAdminRoles()` had become a deprecated no-op and designed the structural requirement for an operational assignment layer.

## Job 2.6.1 — Governed Model A Authorization Architecture (2026-09-14)

- Authored comprehensive authorization architecture specification in `docs/Job_2.6.1_Admin_Authorization_Model.md` defining Governed Model A.
- Formulated the 5-layer authorization pipeline: Authentication (`users.role === 'admin'`) → Active Assignment (`admin_assignments.status === 'ACTIVE'`) → Canonical Team Policy → Valid Module Scope → Explicit Permission.
- Defined 5 functional teams (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) and 3 functional roles (`TEAM_MEMBER`, `TEAM_LEADER`, `PLATFORM_ADMINISTRATOR`).
- Established the canonical intersection formula: `Effective Permissions = Granted ∩ CanonicalPolicy(team, role)`; `Effective Modules = Assigned ∩ CANONICAL_MODULES[team]`.
- Defined security invariants: INV-A (single active assignment per admin), INV-M (single active Team Leader per team), INV-N (canonical intersection authority), INV-O/INV-V (anti-escalation boundaries), INV-P/INV-Q (mandatory email binding for new codes), and INV-T (out-of-band CLI bootstrap).

## Job 2.6 — Admin Assignment & Module Access Enforcement (2026-09-16)

- Created database migration `scripts/migrations/20260915_admin_assignments.sql` defining table `admin_assignments` with partial unique indexes `idx_one_active_per_admin` and `idx_one_active_team_leader_per_team`. Added target attributes and email binding to `admin_invites` and `admin_codes`.
- Built preflight audit script `scripts/preflight-assignment-migration.cjs` and automated migration verification test `scripts/test-assignment-migration.cjs`.
- Implemented backend authorization engine in `backend/middleware/auth.cjs`: `CANONICAL_MODULES`, `CANONICAL_POLICY`, `computeEffectivePermissions`, `computeEffectiveModules`, `getActiveAdminAssignment`, `requireActiveAssignment`, `requireModuleAccess(moduleId)`, and `requirePermissionCheck(permission, serverRequiredTeam)`.
- Created route module `backend/src/routes/adminAssignment.routes.cjs` providing `GET /api/admin/assignment/me`, transactional `POST /api/admin/assignment/accept` with row locks and email binding validation, and privileged assignment management endpoints guarded by `admin.assignment.manage`.
- Protected existing operational routes across Orders, Disputes, Escrow, Users, Verifications, and Seller Products with module access and permission checks. Enforced team-scoped directory queries for Team Leaders with HTTP 403 `FORBIDDEN_TEAM_BOUNDARY` on cross-team queries.
- Built server-side bootstrap script `scripts/designate-platform-admin.cjs` for trusted out-of-band Platform Administrator provisioning (INV-T).
- Implemented Electron client enforcement: added IPC channels (`ASSIGNMENT_GET`, `ASSIGNMENT_ACCEPT`), `AssignmentRequiredView.tsx` code redemption UI, and dynamic navigation filtering in `AdminShell.tsx`.
- Developed comprehensive integration test suite `scripts/test-backend-authorization.cjs` (655 lines) verifying all teams, roles, positive permissions, cross-team denials, unassigned 403s, and anti-escalation boundaries.

## Job 2.7 — Admin Team & Administrative Governance (2026-09-18)

- Extended the existing Governed Model A composition with typed Electron IPC channels and a renderer Admin Team workflow for directory, invitation, revocation, and assignment-state operations.
- Added `PATCH /api/admin/assignments/:id/status` for Platform Governance lifecycle control with terminal revocation, Team Leader conflict checks, canonical serialization, and existing security-audit attribution.
- Team roster queries now expose latest assignment state, including suspended/revoked states, while recomputing canonical effective permissions/modules before serialization. No new database migration was required.
- Full evidence and remaining validation boundaries are recorded in [`docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md`](docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md).
# Store directory map rollback (2026-10-18)

Business map pins and business-coordinate editing have been removed from the TrustNest registration, seller onboarding, Manager settings, public store directory, and admin registration detail views. Business address and barangay remain manually supplied text fields. The current `schema.sql` no longer defines business latitude/longitude columns. `scripts/migrations/20261018_remove_business_map_coordinates.sql` removes the previously added columns and constraints from an environment where the earlier `20261017_store_business_map_coordinates.sql` migration was applied.

The rollback migration has not been applied to production. Deploy the application code that no longer queries those columns before applying it; the migration permanently discards any coordinates in those fields. The earlier migration remains as an immutable record of the schema change that was applied.

# Notification constraint release preflight (2026-10-25)

The notifications type-check candidate has an exact candidate-only release gate profile. It verifies all five canonical Delivery runtime gate IDs and pins their observed state/version values (`DELIVERY_COMPLETION` OPEN v4; the other four CLOSED v1) both before and after its schema-only migration. This allows the missing notification constraint to be repaired while the Electron admin login is unavailable and the delivery gate remains open. It does not mutate gates, weaken startup schema verification, or authorize a hosted write/deployment. The existing backup, isolated replay, CI, bounded-window, T0, and candidate-specific risk controls remain required.
