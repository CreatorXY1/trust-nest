# Store Hub Account Transition — Read-Only Inventory Specification

**Date:** 2026-10-10 (Asia/Manila)  
**Status:** Planning specification; approved transition policy applies. Phase B local inventory is complete; Phase C authorization remains `INCOMPLETE / BLOCKED`. The target legacy Owner intake is an accountless Existing Business Transition Request through the public Store Hub Owner application, but that path and its verification controls are not implemented. No human case adjudication has begun.  
**Scope:** Static local schema/source contract and a future read-only account/business inventory. This document authorizes no database connection, account change, schema/source change, hosted access, migration, or release.

## 1. Purpose and decision boundary

Produce a reproducible, read-only list of account/business candidates and evidence gaps for authorized human review under the approved policy in [the Store Hub revised technical plan](Store_Hub_Revised_Technical_Implementation_Plan.md). The inventory reports what repository-backed records say; it does not decide legal ownership, verify identity, approve a transition, or make an account eligible by inference.

### 1.1 Integrated Legacy-Business Reconciliation Package

Existing eligible businesses are in scope for migration to Store Hub because the target requires all Seller and Delivery work to use Store Hub memberships under the designated Manager. Reconcile each historical business as one package containing the linked outcomes below; no partial outcome completes the business migration. Existing Buyer or legacy Seller account-role changes still require the approved case-specific review and authorization policy.

1. **Linked outcome 1 — Mapping Legacy Seller Registrant to the Legal Owner Record (Metadata Migration):**
   - Under confirmed architecture rules, a historical legacy Seller registrant maps to the business’s legal **Owner** record in database metadata (`businesses.legacy_source_user_id`, `store_hub_business_registrations`), **not** to the operational Manager account.
   - The legal Owner is external to operating accounts and has **no Store Hub operating account** (no Manager, Seller, or Delivery interface).
   - This mapping is strictly a **one-time data migration rule**, not a live, automatic role-conversion rule.
2. **Linked outcome 2 — Legacy Seller Account Role and Login Access Handling:**
   - Mapping a legacy Seller registrant to the legal Owner record does **not** modify that individual's user account (`users.role = 'seller'`) or login access.
   - Any change to that person's user account role or login access is a separate decision governed strictly by existing case-review and authorization gates (Phase C readiness, authorization, primary decision, single senior appeal).
   - **The legacy Seller login must NEVER be treated as Owner access.** Legacy Seller credentials confer no Store Hub access, no Admin access, and no authority to submit Manager information or approve business modifications.
3. **Linked outcome 3 — Provisioning the Designated Manager through the Selected Accountless Intake Design:**
   - The legal Owner supplies the designated Manager employee's information to TrustNest Admin.
   - Admin (**Store Hub & Account Operations**) provisions the Manager account by issuing a single-use setup code with a unique Store Hub Employee ID (`SH-XXXXXXXXX`).
   - The designated Manager redeems the setup code and receives global `users.role = 'store_hub'` and the sole active `MANAGER` relationship.
   - **Selected target channel (2026-10-12):** an accountless Existing Business Transition Request through the public Store Hub Owner application, with Owner contact verification and Admin evidence review. A candidate business reference in the request is not authoritative ownership; Admin must match evidence before creating an authoritative Owner/business link or Manager invitation. The Owner receives no operating account, and the legacy Seller login is not Owner access.
   - **Implementation/security blocker:** the current public flow creates a new business and does not safely intake existing-business requests. Exact matching, evidence review, correction/escalation, access/retention, and audit controls remain to be implemented and verified before any Manager invitation or cutover.

The transition policy remains:

- New Store Hub registration and newly created workforce identities are `ELIGIBLE_AT_CREATION` only when account creation, the initial business relationship, and registration/invitation completion can be committed atomically.
- An existing `store_hub` identity with no conflicting binding may be considered only against a valid, recipient-bound invitation.
- Existing `buyer` and legacy `seller` identities are never automatically converted. Case-specific transition requires the approved Admin business-verification review, evidence, decision record, one appeal to a different senior reviewer, and the explicit end of Buyer Website/legacy Seller access.
- Conflicting, unsupported, deleted/locked, or ambiguous identities stay unchanged and blocked or unresolved until separately resolved.

## 2. Static sources and evidence mapping

The future inventory must bind to canonical local schema and service sources before query implementation. At minimum, inspect:

| Evidence domain | Repository source | Inventory attributes |
|---|---|---|
| Account identity, role, and lifecycle | `users` | `id`, `role`, `account_status`, `account_status_reason`, `account_status_changed_at`, `store_hub_employee_id`, `deleted_at`, `deletion_scheduled_for`, `email`, `email_verification_status`, `email_verified_at`, and `auth_token_version`. Use email only for restricted normalized matching; never export `password_hash`, reset tokens, or authentication secrets. |
| Business and legacy identity | `businesses` | `id`, `seller_account_id`, `legacy_source_user_id`, `display_name`, `status`, `verification_status`, `migration_status`, `created_at`, and `updated_at`. These are candidate links, not proof of who should become Manager. |
| Business relationships | `business_memberships` | `id`, `business_id`, `user_id`, `company_email`, `authority_model`, `business_role`, `status`, `invited_by`, `joined_at`, and timestamps. Keep `LEGACY` and `STORE_HUB` rows distinct. |
| Store Hub registration & Owner intake | `store_hub_business_registrations` | `id`, `business_id`, `registrant_id`, `designated_manager_name`, `designated_manager_email`, `designated_manager_phone`, `status`, `reviewed_by`, `reviewed_at`, `review_reason`, `legal_owner_email_verified_at`, and timestamps; encrypted legal identifiers are not inventory output. Join registration to business by `business_id` and candidate identity by `registrant_id`. |
| Legal verification evidence | `store_hub_business_verification_documents` | `id`, `business_id`, `uploaded_by`, `document_type`, `status`, and `created_at` as metadata/evidence references. Do not read `storage_key`, file contents, or personal document values for the inventory. |
| Workforce invitation & Employee ID | `store_hub_setup_invitations` | `id`, `business_id`, `account_type` (`MANAGER`, `SELLER`, `DELIVERY_WORKER`), `employee_id`, `employee_name`, `email`, `status`, `invited_by`, `redeemed_by`, `expires_at`, `redeemed_at`, `revoked_at`, and timestamps. Match normalized recipient only in restricted output. The invitation is not proof of contact control. |
| Seller relationship | `business_memberships` rows with `authority_model='STORE_HUB'` | `business_id`, `user_id`, `business_role='SELLER'`, `status`, `company_email`, `invited_by`, `joined_at`. This table also contains legacy relationships; always filter by `authority_model`. |
| Delivery Worker relationship | `delivery_worker_memberships` | `id`, `business_id`, `user_id`, `email`, `status`, `created_by`, `activated_at`, `revoked_at`, and timestamps. `contact_phone` is not needed in the inventory output. This relation is separate from `business_memberships`. |
| Session invalidation impact | `users.auth_token_version` and auth/session source | Report the current version or a safe changed/not-changed indicator only. Never read or export bearer tokens. |

### 2.1 Verified local source mapping and contract conflicts (2026-10-10)

The following is static repository evidence only; no database was queried:

- `schema.sql` constrains `users.role` to `buyer`, `seller`, or `admin`. The approved target `store_hub` value is not currently accepted by that constraint.
- `business_memberships` supports `authority_model IN ('LEGACY','STORE_HUB')`; legacy roles are `OWNER`/`MANAGER`/`STAFF`, while Store Hub roles are `MANAGER`/`SELLER`. It has `UNIQUE (business_id,user_id)` and a partial unique index for one active Store Hub Manager per business. These do not enforce the target one-business-per-user rule across businesses.
- `delivery_worker_memberships` is separate and has `UNIQUE (business_id,user_id)`. The workforce repository checks for an existing Store Hub relationship before invitation acceptance, but the schema itself has no cross-business unique constraint spanning Seller and Delivery relationships.
- `store_hub_setup_invitations` has explicit `account_type`, normalized-recipient uniqueness for pending invitations per business/account type, one-time token hash, status/expiry, inviter, and redemption identity. `delivery_worker_memberships` does not store an invitation ID, so relationship-to-invitation linkage is established by the redemption transaction/audit rather than a foreign key.
- `store_hub_business_registrations` links `business_id` to `registrant_id`, with review status/actor/reason. Legal-owner verification timestamp and encrypted government/registration/tax identifiers are stored there; verification documents have metadata/status and private storage keys. The inventory uses IDs/status/evidence references only, not document contents or decrypted values.
- `StoreHubRegistrationService.register` runs a transaction that validates the existing registrant identity/email, creates the business, initial Manager membership, registration row, and audit event. Under the 2026-10-11 Owner/Manager intake amendment, the unauthenticated registration flow captures the external Owner and designated Manager employee, with Admin provisioning the Manager setup code.
- `StoreHubWorkforceRepository.createUser` previously inserted workers with `role='seller'`. Prepared migrations `20261011_store_hub_global_account_role.sql` and `20261011_store_hub_employee_ids.sql` establish `users.role='store_hub'` and sequential Employee IDs (`SH-XXXXXXXXX`).
- `users.auth_token_version` is used for session/token fencing across Store Hub revocation, Manager transfer, and Admin Buyer/Manager account status changes (`20261011_admin_account_lifecycle.sql`).
- `authHelpers.cjs` and `AuthService` have been updated locally to support `store_hub` and reject unrecognized roles to neutral routes rather than Buyer fallbacks. End-to-end compatibility and release sequencing are governed by [Store Hub Account Migration and Release Plan](Store_Hub_Account_Migration_and_Release_Plan.md).

**Phase A status: COMPLETE (audit and schema contract mapping).** Exact core table fields, join keys, and additive migrations above are source-verified. The database portion of the inventory remains unrun on hosted data. The completed consumer audit and its blockers are recorded below; no hosted schema change, account mutation, or migration is authorized by this document.

### 2.2 Initial role-consumer scan (2026-10-10)

An `rg` scan of the current checkout found role-dependent code in these areas. This discovery index is retained as the audit's search provenance; the classified route/query and UI results are recorded in sections 2.3 and 2.4.

| Surface | Initial consumer groups found | Required follow-up classification |
|---|---|---|
| Backend identity and portal access | `authHelpers.cjs`, `AuthService`, `UserRepository` | Token/session role serialization, portal selection, login denial, stale-claim handling, and global-role assumptions. |
| Backend business and seller operations | `BusinessRepository`, `SellerOnboardingService`, `SellerRepository`, `SellerService`, `BuyerService` | Queries and mutations that currently equate global `seller` role with seller eligibility; preserve legacy Seller behavior only under explicit relationship predicates. |
| Delivery and workforce authorization | `DeliveryAuthorizationService`, `DeliveryCapabilityRepository` | Delivery worker membership authority, business scoping, cross-business checks, and role/session revocation interactions. |
| Admin and review workflows | `adminAssignment.routes`, `DisputeRepository`/`Service`, `VerificationRepository`/`Service`, `CollaborationRepository`/`Service` | Keep platform Admin authority independent of Store Hub business roles; identify reviewer authorization and case audit boundaries. |
| Analytics and derived data | `AnalyticsRepository`, `AnalyticsService` | Role-filtered counts and attribution; ensure `store_hub` does not silently change historical seller metrics. |
| Buyer Website | `authSession.js`, `AuthContext.jsx`, `Layout.jsx`, `Navbar.jsx`, `LoginPage.jsx`, `OAuthCallbackPage.jsx`, `VerifyEmailPage.jsx`, `ProfilePage.jsx`, `CurrencyContext.jsx`, `Chatbot.jsx`, dispute/feedback views | Enumerate every route, UI action, and API call that assumes buyer/seller role; define server-denied and client-navigation behavior for Store Hub identities. |
| Seller Website | `SellerAuthLayout.jsx`, `SellerLayout.jsx` | Determine which legacy Seller accounts retain access and how explicit Store Hub context prevents Seller portal access. |
| Admin Electron | Admin login/main API/IPC identity assertions and `UsersView` role filters/actions | Preserve `admin` as platform authority; establish how Store Hub users appear in user management without granting Admin access or mislabeling business membership as platform role. |

The scan surfaced approximately 54 backend role-related matches and about 20 frontend matches; these are search-hit counts, not unique routes or authorization checks. Admin Electron had additional identity checks and role-based UI filters. Counts are approximate and should not be used as completeness evidence. The unrelated dirty/untracked Admin Electron artifacts were observed and left untouched; their presence still requires source ownership/relevance review before any implementation work.

### 2.3 Verified consumer matrix (2026-10-10)

The following entries are source-verified from the current checkout. They describe existing predicates and the compatibility work required; they do not authorize changing those predicates.

| Consumer | Current predicate or source behavior | Protected operation / observed effect | Required compatibility behavior |
|---|---|---|---|
| `backend/src/services/AuthService.cjs` login/session portal checks | `store_hub` context is handled separately; `admin` is rejected from Store Hub; Seller portal requires global `seller`; Buyer portal accepts global `buyer` or `admin`. | Login/session portal selection and denial; existing Buyer/Seller claims remain role-driven. | Introduce a canonical Store Hub portal decision from server-authorized relationship context. Do not let `store_hub` fall through to Buyer or legacy Seller. Preserve Admin denial and legacy portal behavior until an explicit transition is complete. |
| `backend/src/utils/authHelpers.cjs` (`getCorrectPortal`, `validatePortalAccess`) | Global role mapping contains only `buyer`, `seller`, and `admin`; unknown roles fall back to Buyer. | Generic portal mismatch messages and access decisions. | Remove the unsafe success-shaped fallback for a future `store_hub` identity. Require an explicit Store Hub context/portal result and fail closed for unsupported combinations. |
| `backend/src/controllers/AuthController.cjs` (`initiateGoogleOAuth`, `saveDevice`) | OAuth redirect normalizes only Buyer/Seller; device persistence accepts only `buyer` and `seller`. | OAuth entry/error redirect and remembered-device token storage. | Add Store Hub only through a server-approved portal contract, including interface/context where needed. Never infer Store Hub from email or a legacy role. |
| `backend/src/repositories/DeliveryCapabilityRepository.cjs` | Seller capability queries require `u.role = 'seller'` and active business state. | Seller capability visibility/management. | Keep legacy Seller queries explicitly legacy-scoped. Store Hub Seller/Delivery Worker capability must use active Store Hub membership and business scope, not global `seller`. |
| `backend/src/services/DeliveryAuthorizationService.cjs` | Store Hub membership accepts relationship roles through `authority_model='STORE_HUB'`; legacy path additionally requires global `seller`. | Seller management and business-scoped authorization. | Preserve the split: Store Hub relationship authority is independent of global role; legacy Seller access remains globally seller-gated. Reject cross-business and mixed active bindings. |
| `backend/src/services/SellerService.cjs` and `AuthService.cjs` seller onboarding paths | Existing-user handling branches on global `buyer`/`seller`/`admin`; seller onboarding derives account type from that role. | Seller onboarding and existing-account role decisions. | Do not treat `store_hub` as Buyer or legacy Seller. Require an explicit legacy Seller path or Store Hub invitation/registration path, with conflict blocking. |
| `backend/src/services/VerificationService.cjs` | Verification action rejects users unless `user.role === 'seller'`. | Seller/business verification workflow. | Classify whether the action is legacy Seller verification or Store Hub business verification. Store Hub Manager evidence must use registration/review records, not a global seller role. |
| `backend/src/services/BuyerService.cjs` | Seller attribution/message behavior checks `seller.role === 'seller'`. | Buyer-facing seller attribution and messaging. | Preserve historical legacy Seller attribution; use Store Hub Seller membership/business scope for new Store Hub attribution without changing historical records. |
| `backend/src/services/DisputeService.cjs`/`DisputeRepository.cjs` and frontend Admin disputes | Admin branches on global `admin`; non-admin access is user-scoped. Buyer Website admin page also checks `user.role === 'admin'`. | Dispute reads/actions and Admin dispute UI. | Store Hub roles must never satisfy platform Admin predicates. Keep user/business scope explicit for Store Hub disputes and retain Admin-only intervention. |
| `src/context/AuthContext.jsx`, `src/utils/authSession.js`, `src/components/layout/Layout.jsx` | `storeHubContext` takes precedence for routing; absent context maps global `seller`/`admin` to Seller behavior and otherwise Buyer. | Session restoration, portal home, Buyer/Seller redirects. | Treat server-supplied Store Hub context as authoritative, but make missing/unsupported context fail closed rather than defaulting to Buyer. Preserve legacy Seller redirect only without Store Hub context. |
| `src/components/layout/Navbar.jsx`, `src/components/Chatbot.jsx`, `src/context/CurrencyContext.jsx` | UI actions inspect global role; Chatbot treats Seller/Admin as operational; currency logic treats only Buyer as buyer. | Navigation, chatbot scope, and buyer preferences. | Gate Store Hub interfaces from Buyer Website actions using interface/context, not only global role. Do not grant Admin controls to Store Hub users. |
| `src/pages/cart/CartPage.jsx`, `src/components/buyer/ProductCard.jsx`, `src/components/auth/BuyerSellerTransitionGuard.jsx` | `isBuyerUser` denies authenticated Store Hub context and redirects to portal home. | Cart/product actions and buyer/seller transition protection. | Retain server and client denial for Store Hub identities; ensure every redirect has a valid interface-specific Store Hub destination and no Buyer fallback. |
| `src/components/layout/DeliveryPortalLayout.jsx` | Requires Store Hub `delivery` interface and `OPERATIONAL` access mode. | Delivery portal rendering and worker operation access. | Keep relationship-derived interface/access mode authoritative and business-scoped; revoked/suspended workers must not render operational UI. |
| `admin_electron/main/apiClient.ts` (`extractAdminUser`) and `main/ipcHandlers.ts` | Normalized role must equal `admin`; non-admin responses are rejected. | Admin login/session IPC and privileged API calls. | Preserve the strict platform Admin boundary. A Store Hub role or relationship may appear as user data only, never as an Admin identity or IPC authorization grant. |
| `admin_electron/renderer/src/views/UsersView.tsx` and admin user filters | UI labels are based on global `admin`/`seller`/other role and API filters accept role/seller type. | User-management display, filtering, and actions. | Display global role separately from Store Hub relationship; avoid labeling Store Hub membership as legacy Seller or exposing Admin actions. |

This matrix covers the verified high-impact consumers found in the current scan. The route and query inventory below closes the remaining high-impact consumer classes; unsupported/null states and dirty-source ownership are recorded as explicit implementation blockers rather than silently treated as compatible. No source or database mutation is part of this step.

### 2.4 Route, query, analytics, and test coverage matrix (2026-10-10)

| Surface / route group | Guard or query evidence | Current compatibility result |
|---|---|---|
| Buyer routes: `/api/cart`, `/api/orders*`, `/api/feedback*`, `/api/addresses*`, `/api/payments/*`, `/api/evidence/*`, `/api/orders/*/qr`, and reviews | `auth` plus `requireBuyerAccount`; the guard rejects a Store Hub token or server-resolved Store Hub relationship before the legacy Buyer predicate. | Buyer access is explicitly isolated. A future global `store_hub` role must remain denied even when relationship context is absent or lookup is unavailable; additive-schema error handling currently preserves legacy behavior only for missing tables/columns. |
| Buyer messaging: `/api/messages/conversations*` | `auth` plus `requireBuyerAccount`. | Store Hub users are denied as Buyer participants. Store Hub Seller messaging is a separate Seller route group and must remain business-scoped. |
| Legacy Seller orders, catalog, customers, chat, escrow, and delivery capabilities | `requireSellerType('business')`; selected escrow/capability routes also use `requireLegacySellerOnly`. | Legacy Seller access is global-role and seller-type based, with active single-business membership checks. Store Hub tokens/relationships are denied. Historical Seller behavior must not be widened to all Store Hub relationships. |
| Store Hub catalog, payouts, registration, workforce, verification, recovery, and admin review | Store Hub routes use `requireStoreHubRole('MANAGER'|'SELLER')` or explicit Admin/module guards; controllers consume `req.storeHubContext.businessId` and relationship type. | Relationship-derived and business-scoped. Manager setup may be `SETUP_ONLY`; operational Seller/Delivery actions require `OPERATIONAL`. Global role is not a sufficient authorization input. |
| Delivery Worker execution: `/api/delivery/assignments*`, `/api/delivery/tasks*` | `requireStoreHubRole('DELIVERY_WORKER')` plus `DELIVERY_EXECUTION` readiness. | Correctly relationship-scoped in the observed routes. Revoke/suspend, missing context, non-operational state, and cross-business assignment behavior must remain denial cases. |
| Seller delivery management: `/api/seller/delivery/tasks`, `/api/seller/delivery/eligible-workers` | `requireSellerType('business')` plus Store Hub Seller readiness; legacy capabilities separately require `requireLegacySellerOnly`. | Store Hub Seller management and legacy Seller capability paths are distinct. A global Seller role must not grant Store Hub management without the relationship; a Store Hub relationship must not grant legacy capability routes. |
| Delivery evidence: Seller, Delivery Worker, and Buyer summary routes | Seller routes use business Seller guard; worker routes use `requireStoreHubRole('DELIVERY_WORKER')`; Buyer summary uses `requireBuyerAccount`. | Three-way separation is explicit. Evidence ownership and order/business joins must be retained when role values change. |
| Disputes: Buyer creation, Seller response/read/evidence/appeal, Admin analytics/status/resolve | Buyer creation uses `requireBuyerAccount`; Seller access uses legacy/Store Hub Seller context guards; Admin routes use Admin/module/permission guards. Repository behavior branches Admin vs user-scoped access. | Platform Admin remains independent. Store Hub Seller disputes need relationship business scope; Buyer and legacy Seller denial behavior is explicit. |
| Admin assignment, collaboration, verification, and review | Admin routes use `requireAdmin`, module access, active assignment, and permission checks; collaboration queries require `u.role='admin'`; verification includes legacy Seller-only checks. | Store Hub users cannot satisfy platform Admin predicates. Verification must be split between legacy Seller verification and Store Hub registration/business evidence before implementation. |
| Analytics overview, user lists, seller-risk/verification counts, and admin assignment data | `AnalyticsRepository` counts/filter queries use global `users.role` and `seller_type`; Admin service authorization checks global `admin`. | Historical/global-role metrics are not Store Hub-aware. Do not reinterpret existing Seller counts or mutate attribution; add a separately defined Store Hub dimension only after metric ownership and joins are approved. |
| Buyer Website routing and actions | `AuthContext`, `authSession`, `Layout`, `StoreHubRoleLayout`, `SellerLayout`, cart/product guards, Navbar, Chatbot, CurrencyContext, and Delivery layout use `storeHubContext` first in portal routing, with global-role fallbacks when absent. | Store Hub context is authoritative for active staff sessions. Unsupported or missing server context must not fall through to Buyer/Seller UI for a Store Hub identity. |
| Admin Electron login, IPC, user list, seller list, and tests | `extractAdminUser` and IPC handlers require normalized global `admin`; the Admin Users API carries global role plus a separate Store Hub relationship summary, and the UI has a `store_hub` global-role filter. | Platform Admin boundary is preserved. Relationship data is display-only and grants no Admin privilege. Add regression coverage for this split in the refreshed audit. |
| Regression tests and readiness tests | Existing tests cover Store Hub access rejection, role routing, Buyer isolation, Seller navigation/authorization, Admin extraction, and readiness boundaries. | Tests establish intended isolation for current context-based behavior, but do not prove a future `users.role='store_hub'` value, complete analytics semantics, or all null/error branches. Those are required implementation test additions, not reasons to infer compatibility now. |

### 2.5 Phase A disposition and ownership reconciliation

The Phase A role-consumer audit is **complete for the 2026-10-10 source baseline**, not for the post-implementation checkout. It classified the then-current consumers and blockers. The local 2026-10-11 implementation superseded some baseline findings, including the global `store_hub` role schema/authentication contract and Admin Users display. Refresh the matrix against current source before claiming end-to-end compatibility.

Items remaining for that refreshed audit include:

- Confirm legacy Seller queries and routes remain restricted to legacy global `seller` accounts and are not widened by shared role helpers.
- Verify Buyer Website, Seller, and Store Hub portal routing and API denials across missing, failed, and stale Store Hub context/session states.
- Reconcile analytics and Admin reporting semantics for global roles versus Store Hub business relationships. The Admin Users list now has a distinct relationship display; aggregate metric scope still needs a decision and verification.
- Confirm additive migration/release ordering and safe behavior when a target deployment has not yet applied the `store_hub` role/membership schema.
- Preserve unrelated dirty/untracked files and confirm ownership before editing them.

This audit records findings from its dated baseline. It does not override the project owner's later authorization for local schema/application implementation, and it does not authorize hosted access, real-case review, account mutation, deployment, or release.

Before query construction, produce a source-to-field mapping that records the exact table/column, join predicate, semantic meaning, null behavior, and evidence limitations. If a required source is absent, ambiguous, or not linked deterministically, the affected candidate is `UNRESOLVED`; do not substitute a similarly named legacy field.

## 3. Inventory grain and output contract

The primary output has one row per candidate `(user_id, business_id, proposed_relationship)`; account-level exceptions without a determinable business use a null business reference and a reason code. Deduplicate identical candidates without merging separate businesses or relationships.

Each restricted review row contains:

- Stable account and business references, with email masked or replaced by a stable pseudonymous key in general exports.
- Current global role, account availability, and any active or historical legacy/Store Hub relationships relevant to the candidate.
- Proposed relationship (`MANAGER`, `SELLER`, or `DELIVERY_WORKER`) only when a source record supports the proposal; otherwise null.
- Registration/invitation reference and status, business lifecycle/verification status, evidence-source references, and source timestamps where available.
- Disposition, stable reason code(s), and data gaps. A separate adjudication record adds reviewer decisions; the inventory itself must not include or imply an approval.

Provide aggregate totals by disposition and reason code. Store the restricted row-level artifact only in an access-controlled review location with retention and access rules set by the project owner. Do not emit raw email, legal documents, phone numbers, credentials, setup codes, or tokens to shell logs or ordinary reports.

## 4. Deterministic classification and precedence

Apply the following order. Record every applicable reason code, but emit one primary disposition using this precedence:

1. **`BLOCKED_CONFLICT`** — deleted/locked identity; `admin` global role; multiple active Store Hub business bindings; conflicting active legacy membership; conflicting registration/recipient/business references; revoked/suspended relationship; or business/account state disallowed by current policy. Do not propose a role change.
2. **`UNRESOLVED`** — missing or ambiguous identity/business evidence; unavailable registration proof; missing deterministic join; unsupported role/relationship state; or a schema/source gap. Do not infer from role, email, business name, seller approval, or `seller_account_id` alone.
3. **`ELIGIBLE_AT_CREATION`** — only for a new Store Hub registration identity or newly created workforce identity whose registration/invitation and target relationship are explicitly linked and whose atomic create flow is the intended path. This classification does not mean the account has been created.
4. **`REVIEWED_INVITATION_REQUIRED`** — an existing `store_hub` identity has no conflicting active/historical binding and has a current invitation addressed to the verified identity. The inventory can identify the case for review; it cannot prove contact control or redeem the invitation.
5. **`REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION`** — current `buyer` or legacy `seller` identity with a possible Store Hub registration/workforce link. Requires the approved case-specific review; no automatic transition.
6. **`NO_STORE_HUB_CANDIDACY`** — no repository record indicates a Store Hub registration, invitation, or relationship. Exclude from the transition queue but include in aggregate counts so the query scope is auditable.

Missing verification is not a pass. Pending, rejected, or suspended business state must be reported separately and may not be treated as operationally eligible. An active legacy membership is not proof of Manager authority. `businesses.seller_account_id`, `legacy_source_user_id`, and a registration candidate are references for manual review only; the existing read-only [`Store Hub legacy migration preflight`](Store_Hub_Legacy_Migration_Preflight.sql) already warns that a candidate still requires registration proof.

## 5. Review handoff

The restricted inventory is an evidence packet, not an approval record. An authorized reviewer must independently:

1. Verify account control using the approved authentication/contact proof process.
2. Review the business registration and legal-owner/authorized-representative evidence for a Manager, or the valid Manager invitation and bound-contact proof for Seller/Delivery Worker.
3. Confirm no conflicting business relationship and confirm that the person acknowledges the loss of Buyer Website/legacy Seller access on an approved transition.
4. Record `KEEP_LEGACY`, `APPROVE_STORE_HUB_TRANSITION`, or `REJECT_TRANSITION`, rationale, evidence references, reviewer identity/time, and any appeal. Appeals go once to a different, more senior reviewer; disputed/conflicting evidence keeps the account unchanged and escalates to the senior business-verification authority.

The approval record must be maintained separately from query output. No account row may be updated by inventory or review tooling. A future migration must consume only explicitly approved case records and must have its own transaction, rollback, authorization, and release plan.

## 6. Phase C case-review readiness

Human adjudication may not begin until every required item below is explicitly marked `READY` by the accountable authority. `UNKNOWN`, `BLOCKED`, or `NOT APPLICABLE` requires a written rationale; none is a basis to infer approval.

### 6.1 Readiness checklist

- [ ] **Review dataset authorized:** The dataset identifier, immutable export/snapshot reference, extraction timestamp, query/source/schema revisions, intended cohort, and operator are recorded. The dataset owner confirms whether it is synthetic, local, a redacted review copy, or an authorized real-case export.
- [ ] **Provenance and scope confirmed:** Every row can be traced to the inventory run and source evidence references. The review scope states whether it includes Buyer, legacy Seller, existing Store Hub, invitation, registration, and Delivery relationships. The local Admin-only and synthetic-fixture runs are explicitly labeled non-production evidence.
- [ ] **Evidence limitations accepted:** Reviewers acknowledge that repository/database metadata does not prove legal ownership, identity control, contact control, document authenticity, or hosted parity. Missing, conflicting, expired, rejected, or inaccessible evidence is recorded rather than inferred.
- [ ] **Review authority named:** A primary reviewer with current business-verification authority is named, along with an independent, more senior reviewer for the single appeal. Neither reviewer may adjudicate their own account or an account where they supplied the decisive evidence.
- [ ] **Restricted access approved:** Row-level inventory, evidence references, and case records are limited to named reviewers and the case owner through least-privilege access. Access grants, review activity, exports, and revocations are auditable.
- [ ] **Handling and retention approved:** The redaction rules, approved storage location, encryption/access controls, retention period, deletion owner, and incident/escalation contact are recorded before any real-case dataset is opened.
- [ ] **Decision procedure approved:** The five allowed outcomes, evidence sufficiency rules, conflict handling, one-appeal limit, senior-review requirement, and no-change rule are acknowledged by the reviewers.
- [ ] **Reconciliation method tested:** Each case has a stable inventory case key and source-row references. A reconciliation ledger can show every in-scope row exactly once, every decision exactly once, and every excluded/unresolved row with a reason, without issuing an account mutation.
- [ ] **Change boundary confirmed:** Review tooling is read-only and cannot approve, migrate, alter sessions, change roles, redeem invitations, or update audit/account records. Any later migration consumes only separately authorized, immutable approval records.

### 6.2 Current readiness state and unknowns

| Control | Current state | Required resolution |
|---|---|---|
| Local inventory evidence | `READY` for method verification only | Synthetic and Admin-only results are not real-case evidence. |
| Authorized real-case dataset | `UNKNOWN` | Name the dataset owner, provenance, scope, snapshot/export, and authorization before review. |
| Phase C decision owner | `UNKNOWN` | The authority empowered to appoint this role is not established in the inspected records. Obtain and record a separate designation. |
| Phase C coordinator | `UNKNOWN` | The authority empowered to appoint this role is not established in the inspected records. Obtain and record a separate designation. |
| Primary business-verification reviewer | `UNKNOWN` | Name the accountable reviewer and verify authority/access. |
| Senior appeal reviewer | `UNKNOWN` | Name a different, more senior reviewer and confirm one-appeal availability. |
| Secure case storage/retention | `UNKNOWN` | Approve location, access list, encryption, retention, deletion, and incident contact. |
| Hosted/production parity | `UNKNOWN` | Must not be inferred from local runs; obtain separately authorized evidence if needed. |
| Target `store_hub` global-role branch | `BLOCKED` | Current schema rejects it; no design or schema change is authorized in Phase C. |

### 6.3 Case-record template

The following is a planning template only. A blank record is not an approval and must not be used to authorize a change.

```yaml
case_id: "CASE-<immutable-id>"
dataset:
  dataset_id: "<authorized-dataset-id>"
  inventory_run_id: "<run-id>"
  inventory_query_sha256: "<sha256>"
  source_revision: "<commit-or-export-revision>"
  schema_revision: "<schema-revision>"
  provenance: "synthetic | local-redacted | authorized-real-case"
  scope: "<cohort and business scope>"
subject:
  account_key: "<restricted-inventory-account-key>"
  source_user_id_reference: "<restricted-reference>"
  business_id_reference: "<restricted-reference-or-null>"
  inventory_disposition: "BLOCKED_CONFLICT | UNRESOLVED | ELIGIBLE_AT_CREATION | REVIEWED_INVITATION_REQUIRED | REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION | NO_STORE_HUB_CANDIDACY"
  inventory_reason_codes: []
evidence:
  account_control: "<reference only; no secret or raw credential>"
  identity_or_contact_control: "<reference only>"
  business_registration: "<reference only>"
  legal_owner_or_authorized_representative: "<reference only>"
  relationship_or_invitation: "<reference only>"
  verification_documents_metadata: "<reference only; no file contents or storage key>"
  conflicts_and_gaps: []
decision:
  outcome: "KEEP_LEGACY | APPROVE_STORE_HUB_TRANSITION | REJECT_TRANSITION | BLOCKED_CONFLICT | UNRESOLVED"
  rationale: "<fact-based rationale; no inference from role/email/name alone>"
  reviewer_id: "<named reviewer>"
  reviewer_authority_verified: false
  decided_at: "<timestamp>"
  account_unchanged: true
appeal:
  requested: false
  reason: "<required when requested>"
  reviewer_id: "<different senior reviewer or null>"
  senior_authority_verified: false
  decided_at: "<timestamp-or-null>"
  outcome: "<same allowed outcomes or null>"
reconciliation:
  inventory_case_key: "<stable key>"
  reconciled_at: "<timestamp-or-null>"
  reconciled_by: "<reviewer-or-owner>"
  source_state_rechecked: false
  migration_authorized: false
  migration_record_reference: null
```

### 6.4 Dispute, escalation, and reconciliation procedure

1. Freeze the case at its inventory state; do not select another account or business to resolve a mismatch.
2. Record each missing, contradictory, expired, or inaccessible evidence reference as a gap and set the outcome to `BLOCKED_CONFLICT` or `UNRESOLVED`.
3. Escalate the unchanged case to the named business-verification authority. A single appeal may be decided only by the different, more senior reviewer; no further appeal is assumed.
4. Reconcile by matching `dataset_id`, `inventory_run_id`, `case_id`, and stable account/business references. Mark one final case outcome, or leave it pending/unresolved; never overwrite the inventory row.
5. Produce a completeness report: every in-scope candidate appears once, every case has one decision state, every appeal links to its original case, and every blocked/unresolved case remains unchanged.
6. Stop the review if dataset provenance, reviewer authority, access controls, or reconciliation integrity cannot be demonstrated.

### 6.5 Exact authorization still required

Before actual cases are opened, the accountable business-verification authority must issue written, scoped authorization that names: the authorized real-case dataset/export and provenance; the review cohort and date range; primary and senior appeal reviewers; permitted evidence fields and redaction rules; secure storage and retention; the case-system owner; and the review start/stop conditions. This authorization starts human review only. It does **not** authorize schema/authentication changes, account updates, migration, session invalidation, hosted access, or release.

### 6.6 Phase C authorization and intake packet

This packet is a planning instrument for the project owner and accountable business-verification authority. It is not an authorization, dataset, case decision, or permission to access real account records. Every unresolved field must remain unresolved until the responsible authority supplies and records the value.

#### 6.6.1 Authorization record required before review

The project owner must obtain one written authorization from the accountable business-verification authority, with a durable reference and approval timestamp. The authorization must:

- identify the approving authority by role and organization; a named person is still required before review starts;
- identify the authorized dataset/export, owner, provenance, immutable snapshot or export reference, extraction time, source/query/schema revisions, and operator;
- define the exact cohort, business scope, account types, date range, inclusion/exclusion rules, and maximum review volume;
- name the primary reviewer(s) who have current business-verification authority and the case-system owner;
- name one different, more senior reviewer with authority to decide the single permitted appeal;
- approve only the listed evidence fields, references, and redaction rules;
- specify approved storage, access list, least-privilege roles, encryption, export restrictions, access logging, incident contact, retention duration, deletion owner, and deletion evidence;
- define the review start condition, stop conditions, escalation path, and review closeout/completeness report;
- explicitly state that review outcomes do not authorize account changes, schema/authentication work, session invalidation, migration, hosted access, or release.

The approving authority must not authorize review from the local Admin-only run or synthetic fixture. Those outputs are method evidence only and cannot supply real-case provenance, scope, or legal/business evidence.

#### 6.6.2 Authorization form

```yaml
phase_c_authorization:
  authorization_id: "<unresolved>"
  status: "NOT_ISSUED"
  approving_authority:
    organization: "<unresolved>"
    role: "<accountable business-verification authority role>"
    named_person: "<unresolved>"
    authority_basis_reference: "<unresolved>"
    approved_at: null
    approval_reference: "<unresolved>"
  scope:
    dataset_id: "<unresolved>"
    dataset_owner: "<unresolved>"
    provenance: "unresolved"
    immutable_snapshot_or_export_reference: "<unresolved>"
    extracted_at: null
    source_revision: "<unresolved>"
    inventory_query_sha256: "<unresolved>"
    schema_revision: "<unresolved>"
    operator: "<unresolved>"
    cohort: "<unresolved>"
    business_scope: "<unresolved>"
    account_types: []
    date_range: "<unresolved>"
    inclusion_rules: []
    exclusion_rules: []
    maximum_review_volume: null
  reviewers:
    primary:
      - name: "<unresolved>"
        authority_basis_reference: "<unresolved>"
        access_role: "<unresolved>"
    senior_appeal:
      name: "<unresolved>"
      authority_basis_reference: "<unresolved>"
      access_role: "<unresolved>"
      more_senior_than_primary_confirmed: false
      different_from_primary_confirmed: false
    self_review_prohibited: true
    decisive_evidence_conflict_check_required: true
  evidence_and_redaction:
    permitted_fields: []
    permitted_reference_types: []
    prohibited_values: ["password_hash", "reset_token", "bearer_token", "document_contents", "private_storage_key"]
    redaction_rules: "<unresolved>"
    evidence_limitations_acknowledged: false
  secure_handling:
    storage_system: "<unresolved>"
    access_list: []
    least_privilege_roles: []
    encryption_at_rest: "<unresolved>"
    encryption_in_transit: "<unresolved>"
    export_and_download_controls: "<unresolved>"
    access_and_activity_logging: "<unresolved>"
    incident_contact: "<unresolved>"
    retention_period: "<unresolved>"
    deletion_owner: "<unresolved>"
    deletion_evidence_reference: "<unresolved>"
  procedure:
    start_condition: "<unresolved>"
    stop_conditions: ["UNRESOLVED"]
    escalation_path: "<unresolved>"
    closeout_report_reference: "<unresolved>"
    one_appeal_only: true
    unchanged_on_conflict_or_unresolved: true
  boundary:
    human_review_only: true
    permits_account_changes: false
    permits_schema_or_authentication_changes: false
    permits_session_invalidation: false
    permits_migration: false
    permits_hosted_or_production_access: false
    permits_release: false
```

#### 6.6.3 Intake and one-to-one reconciliation procedure

1. The case-system owner records the authorization reference and imports or registers the immutable dataset manifest before any row-level case is opened.
2. The intake manifest records one `dataset_id`, one `inventory_run_id`, query/source/schema revisions, snapshot/export checksum, extraction timestamp, owner, operator, scope, and evidence limitations. A local Admin-only or synthetic-fixture result must be labeled `method-evidence-only` and cannot be registered as a real-case dataset.
3. Create exactly one case record for each in-scope inventory row using an immutable `inventory_case_key`. Do not merge rows, substitute subjects, or create a case from an email/name match without the source inventory key.
4. Record restricted evidence references and gaps without copying prohibited secrets, document contents, private storage keys, or unnecessary raw PII into the case record.
5. Verify reviewer authority and conflict-of-interest checks before assignment. The primary reviewer records one allowed outcome or `UNRESOLVED`; no outcome authorizes an account change.
6. If evidence is disputed, conflicting, missing, expired, inaccessible, or provenance cannot be established, leave the account unchanged, record the gap, and set `BLOCKED_CONFLICT` or `UNRESOLVED`. Escalate; do not resolve by selecting a different row or business.
7. If an appeal is requested, link it to the original `case_id`; only the named, different, more senior reviewer may decide the single appeal. No second appeal is assumed.
8. Reconcile using `dataset_id`, `inventory_run_id`, `inventory_case_key`, restricted account/business references, and case status. Produce a completeness report showing every in-scope row exactly once, every case exactly once, every appeal linkage, and every excluded/unresolved row with its reason.
9. Freeze the dataset and stop intake if authorization, provenance, access logging, reviewer authority, redaction, or one-to-one reconciliation cannot be demonstrated. No account, relationship, role, token/session, audit, or release record is updated by this procedure.

**Local implementation note (2026-10-11):** Buyer Profile and Seller Settings provide a self-scoped case-status check and one-appeal submission form. The subject API lists only cases for the authenticated user and returns a reduced case DTO; Phase C authorization and `ACCOUNT_TRANSITIONS` readiness remain required. The Admin Electron case view can request and export a read-only closeout report. It reports `COMPLETE` only when its trusted authorization context supplies an integrity-checked inventory manifest and appeal-window closeout evidence, every in-scope key maps to exactly one settled case, dispositions agree, and excluded rows carry reasons. Missing authorization evidence keeps the report `INCOMPLETE`. These interfaces do not change account or relationship state, and no real case was opened or reviewed.

#### 6.6.4 Exact project-owner inputs still needed

The project owner must supply or obtain each item below; no value is assumed:

| Required input | Current state | Required owner action |
|---|---|---|
| Written authorization and approving authority | `UNRESOLVED` | Obtain the signed/scoped authorization and durable approval reference. |
| Real-case dataset/export and owner | `UNRESOLVED` | Name the dataset owner and identify the immutable snapshot/export. |
| Provenance, source/query/schema revisions, and scope | `UNRESOLVED` | Record extraction metadata, cohort, date range, inclusion/exclusion rules, and evidence limitations. |
| Primary reviewer(s) | `UNRESOLVED` | Name reviewer(s) and provide business-verification authority references. |
| Different, more senior appeal reviewer | `UNRESOLVED` | Name one senior reviewer and verify independence and authority for the single appeal. |
| Case-system owner | `UNRESOLVED` | Name the owner responsible for intake, immutable records, reconciliation, and closeout. |
| Permitted evidence and redaction rules | `UNRESOLVED` | Approve fields/reference types and prohibit secrets, document contents, private keys, and unnecessary PII. |
| Secure storage and access controls | `UNRESOLVED` | Approve system, named access list, least privilege, encryption, export controls, and audit logging. |
| Retention and deletion | `UNRESOLVED` | Set the retention period, deletion owner, and required deletion evidence; do not infer a duration. |
| Incident contact and escalation path | `UNRESOLVED` | Name the operational contact and escalation authority. |
| Review start/stop conditions and volume | `UNRESOLVED` | Define when review may begin, when it must stop, and any review-volume limit. |
| Reconciliation closeout owner | `UNRESOLVED` | Name who certifies one-to-one completeness without authorizing changes. |
| Legacy Owner-to-Admin designated Manager intake | `TARGET DESIGN SELECTED; IMPLEMENTATION/CONTROLS UNRESOLVED` | Implement the accountless Existing Business Transition Request through the public Store Hub Owner application, with verified Owner contact, exact business matching, Admin evidence review, and no Owner operating account or legacy Seller login access. |

#### 6.6.5 Project-owner intake response template

Copy and complete this response using `UNRESOLVED` for any value not yet established. This template records project-owner inputs only. It does **not** issue written authorization, open case review, approve a transition, or authorize an account, schema, authentication, session, migration, hosted, or release change. Attach the completed response to the separate written authorization and check it against §6.1 and §6.6.2 before review can begin.

```yaml
phase_c_project_owner_intake_response:
  response_status: "INCOMPLETE"
  owner_confirmation_received: false
  response_basis: "No owner-confirmed Phase C intake values were supplied or established."
  readiness_reassessment: "BLOCKED — Phase C readiness cannot be reassessed as ready."
  prepared_by: "UNRESOLVED"
  prepared_at: "UNRESOLVED"
  written_authorization:
    authorization_exists: false
    authorization_id: "UNRESOLVED"
    approval_reference: "UNRESOLVED"
    approving_organization: "UNRESOLVED"
    approving_authority_role: "UNRESOLVED"
    approving_authority_name: "UNRESOLVED"
    approved_at: "UNRESOLVED"
    scope_and_boundaries: "UNRESOLVED"
    start_condition: "UNRESOLVED"
    stop_conditions: ["UNRESOLVED"]
    maximum_review_volume: "UNRESOLVED"
  review_dataset:
    dataset_id: "UNRESOLVED"
    dataset_owner: "UNRESOLVED"
    dataset_type: "UNRESOLVED"
    provenance: "UNRESOLVED"
    immutable_snapshot_or_export_reference: "UNRESOLVED"
    extracted_at: "UNRESOLVED"
    inventory_run_id: "UNRESOLVED"
    query_sha256: "UNRESOLVED"
    source_revision: "UNRESOLVED"
    schema_revision: "UNRESOLVED"
    operator: "UNRESOLVED"
    cohort_and_business_scope: "UNRESOLVED"
    account_types: ["UNRESOLVED"]
    date_range: "UNRESOLVED"
    inclusion_rules: ["UNRESOLVED"]
    exclusion_rules: ["UNRESOLVED"]
    evidence_limitations: "UNRESOLVED"
    local_synthetic_or_admin_only_output_used: "UNRESOLVED"
  reviewers:
    primary_business_verification_reviewers:
      - name: "UNRESOLVED"
        authority_basis_reference: "UNRESOLVED"
        access_role: "UNRESOLVED"
    senior_appeal_reviewer:
      name: "UNRESOLVED"
      authority_basis_reference: "UNRESOLVED"
      access_role: "UNRESOLVED"
      different_from_primary_confirmed: "UNRESOLVED"
      more_senior_than_primary_confirmed: "UNRESOLVED"
    conflict_of_interest_check: "UNRESOLVED"
  access_and_secure_handling:
    approved_storage_system: "UNRESOLVED"
    named_access_list: ["UNRESOLVED"]
    least_privilege_roles: ["UNRESOLVED"]
    encryption_at_rest: "UNRESOLVED"
    encryption_in_transit: "UNRESOLVED"
    export_download_controls: "UNRESOLVED"
    access_activity_logging: "UNRESOLVED"
    retention_period: "UNRESOLVED"
    deletion_owner: "UNRESOLVED"
    deletion_evidence_reference: "UNRESOLVED"
    incident_contact: "UNRESOLVED"
    redaction_rules: "UNRESOLVED"
    permitted_evidence_fields_and_reference_types: ["UNRESOLVED"]
    prohibited_values: ["password_hash", "reset_token", "bearer_token", "document_contents", "private_storage_key"]
  case_intake_and_escalation:
    case_system_owner: "UNRESOLVED"
    intake_contact: "UNRESOLVED"
    reconciliation_owner: "UNRESOLVED"
    escalation_contact: "UNRESOLVED"
    escalation_path: "UNRESOLVED"
    one_case_per_inventory_row_confirmed: "UNRESOLVED"
    disputed_conflicting_unresolved_cases_remain_unchanged: true
    appeal_limit: "ONE_APPEAL"
    reconciliation_closeout_report_reference: "UNRESOLVED"
  owner_attestation:
    inputs_only_not_authorization: true
    human_case_review_authorized: false
    account_transitions_authorized: false
    schema_authentication_or_code_changes_authorized: false
    migration_runtime_gate_or_release_authorized: false
    unresolved_items_remaining:
      - "1.authorization: authorization_id, approval_reference, approving_organization, approving_authority_role, approving_authority_name, approved_at, scope_and_boundaries, start_condition, stop_conditions, and maximum review volume"
      - "2.review_dataset: dataset_id, dataset_owner, dataset_type, provenance, immutable_snapshot_or_export_reference, extracted_at, inventory_run_id, query_sha256, source_revision, schema_revision, operator, cohort_and_business_scope, account_types, date_range, inclusion_rules, exclusion_rules, evidence_limitations, and local_synthetic_or_admin_only_output_used"
      - "3.reviewers.primary_business_verification_reviewers: reviewer name(s), authority_basis_reference(s), and access_role(s)"
      - "4.reviewers.senior_appeal_reviewer: name, authority_basis_reference, access_role, different_from_primary_confirmed, more_senior_than_primary_confirmed, and conflict_of_interest_check"
      - "5.case_intake_and_escalation: case_system_owner, intake_contact, reconciliation_owner, escalation_contact, escalation_path, one_case_per_inventory_row_confirmed, and reconciliation_closeout_report_reference"
      - "6.access_and_secure_handling: approved_storage_system, named_access_list, least_privilege_roles, encryption_at_rest, encryption_in_transit, export_download_controls, access_activity_logging, retention_period, deletion_owner, deletion_evidence_reference, incident_contact, redaction_rules, and permitted_evidence_fields_and_reference_types"
      - "7.review volume and stop rules: maximum review volume, explicit start condition, and explicit stop conditions"
      - "8.legacy_owner_intake: target is an accountless Existing Business Transition Request through the public Store Hub Owner application; implementation, exact-match/proofing controls, Admin workflow, and process owner remain unresolved (legacy Seller login is not Owner access)"
      - "response metadata: prepared_by and prepared_at"
    known_current_values_not_owner_inputs:
      - "authorization_exists: false"
      - "owner_confirmation_received: false"
      - "response_status: INCOMPLETE"
      - "readiness_reassessment: BLOCKED"
      - "inputs_only_not_authorization: true"
      - "human_case_review_authorized: false"
      - "account_transitions_authorized: false"
      - "schema_authentication_or_code_changes_authorized: false"
      - "migration_runtime_gate_or_release_authorized: false"
      - "disputed_conflicting_unresolved_cases_remain_unchanged: true"
      - "appeal_limit: ONE_APPEAL"
```

#### 6.6.5a Recorded response status and unresolved fields

The completed response above records no owner-confirmed values because none are present in the
available project record. The seven requested input groups therefore remain unresolved as follows:
The read-only audit reviewed the project files cited for this intake, but did not change those
files or obtain owner confirmation.

1. **Written authorization:** authorization reference, approving organization and authority,
   scope, approval time, start condition, stop conditions, and maximum review volume.
2. **Real-case dataset:** dataset ID and owner, provenance, immutable export/snapshot, extraction
   and run metadata, source/query/schema revisions, operator, cohort/business scope, date range,
   inclusion/exclusion rules, evidence limitations, dataset type, account types, and whether
   synthetic or Admin-only output was used.
3. **Primary business-verification reviewers:** each name, authority reference, and access role.
4. **Appeal reviewer:** a different, more senior reviewer, authority reference, access role,
   independence/conflict-of-interest confirmation, and seniority confirmation.
5. **Case ownership and escalation:** case-system owner, intake contact, reconciliation owner,
   escalation contact, escalation path, one-case-per-row confirmation, and reconciliation closeout
   report reference.
6. **Secure handling:** approved storage, named access list, least-privilege rules, encryption
   at rest/in transit, export controls, activity logging, redaction, permitted evidence references,
   retention period, deletion owner/evidence, and incident contact.
7. **Review volume and conditions:** maximum review volume, explicit start condition, and explicit
   stop conditions.

Phase C readiness remains **BLOCKED** and cannot be reassessed as ready. The response captures
inputs only and **does not itself authorize human review or account transitions**. No request
recipient, reviewer, dataset, approval, storage control, retention value, or contact is inferred
from local synthetic-fixture, Admin-only, or other method evidence.

#### 6.6.6 Phase C owner-input collection request

Use the response template in §6.6.5 to provide the following inputs. Do not infer, backfill, or
replace unknown values; enter `UNRESOLVED` until the project owner supplies an authoritative value.
This request is for documentation and intake only. The completed response records owner-provided
inputs and **does not itself authorize human case review or account transitions**.

1. **Authorization and review conditions:** authorization ID and written approval reference; approving organization
   and authority; authorized scope and boundaries; approval time; review start condition; review
   stop conditions; and any maximum review volume.
2. **Authorized real-case dataset:** dataset ID and owner; provenance; immutable export or snapshot
   reference; extraction/run metadata; source, query, and schema revisions; operator; cohort and
   business scope; dataset type; account types; date range; inclusion and exclusion rules; evidence
   limitations; and whether synthetic or Admin-only output was used.
3. **Primary reviewers:** names of the primary business-verification reviewers, each authority
   basis reference, and each access role.
4. **Appeal reviewer:** name of a different, more senior reviewer for the single appeal; authority
   basis reference; access role; confirmation of independence from the primary reviewer(s); and
   conflict-of-interest check.
5. **Case ownership and escalation:** case-system owner; intake contact; reconciliation owner;
   escalation contact; escalation path; one-case-per-inventory-row confirmation; and reconciliation
   closeout report reference.
6. **Secure handling:** approved storage system; named access list; least-privilege roles; encryption
   at rest and in transit; export/download controls; activity logging; redaction rules; permitted
   evidence fields and reference types; retention period; deletion owner and deletion evidence; and
   incident contact.
7. **Volume and stop rules:** maximum review volume, if any, plus explicit start and stop conditions
   consistent with item 1.
8. **Legacy business intake design:** the target is an accountless Existing Business Transition Request through the public Store Hub Owner application. The Owner does not receive a TrustNest operating account, and the legacy Seller login is not used as Owner access. The existing public registration flow currently creates new businesses; it does not implement this request type. Exact matching, Owner proofing, Admin review, audit, correction, security, and retention controls remain unresolved for implementation.
9. **Response metadata:** preparer and preparation timestamp (`prepared_by` and `prepared_at`).

The owner must also confirm that each disputed, conflicting, or unresolved case remains unchanged,
that reconciliation is one case per in-scope inventory row, and that no local synthetic-fixture or
Admin-only output is being represented as real-case evidence. No request recipient, reviewer,
dataset, approval, storage control, retention value, or contact is supplied by this document.

#### 6.6.7 Designation and provider-confirmation evidence register

**Collection status (2026-10-11, Asia/Manila): NOT OBTAINED.** No people or external systems
were contacted for this task. The inspected repository records do not contain an authoritative
appointment instrument for the Phase C decision owner or coordinator, nor owner-confirmed
provider inputs for the review packet. The F-01 record designates the TrustNest developer only
for project-level policy and containment decisions; its own rules state that authority for a
separate decision must not be inferred from a name, title, team membership, technical role, or
UI permission. Therefore the F-01 designation is not used as a Phase C appointment or provider
confirmation.

The register below is the current intake record. `UNRESOLVED` means that no authoritative value
was found or obtained; it is not an empty approval. The evidence source is retained to explain
the status and must not be treated as confirmation.

| Required value / role | Accountable provider | Authority basis | Evidence source | Evidence date | Scope | Status |
|---|---|---|---|---|---|---|
| Authority to appoint Phase C decision owner | `UNRESOLVED` | `UNRESOLVED` | No appointment instrument in inspected Phase C, F-01, or Store Hub records; F-01 §1.1/§1.3 limits its authority | 2026-10-11 | Store Hub account-transition Phase C | `UNRESOLVED` |
| Phase C decision owner: name, role, effective date | `UNRESOLVED` | `UNRESOLVED` | No authoritative designation located or obtained | 2026-10-11 | Decision authority for human case review only | `UNRESOLVED` |
| Authority to appoint Phase C coordinator | `UNRESOLVED` | `UNRESOLVED` | No appointment instrument in inspected Phase C, F-01, or Store Hub records; F-01 §1.1/§1.3 limits its authority | 2026-10-11 | Store Hub account-transition Phase C | `UNRESOLVED` |
| Phase C coordinator: name, role, effective date | `UNRESOLVED` | `UNRESOLVED` | No authoritative designation located or obtained | 2026-10-11 | Intake coordination and provider-confirmation collection | `UNRESOLVED` |
| Decision authority: written authorization, scope, limits, start/stop conditions | `UNRESOLVED` | `UNRESOLVED` | §6.6.2 is a blank planning form; no issued authorization reference exists | 2026-10-11 | Authorized human review cohort | `UNRESOLVED` |
| Dataset owner/operator and authorized real-case dataset identity/type | `UNRESOLVED` | `UNRESOLVED` | Local Admin-only and synthetic-fixture reports are method evidence only; no real-case owner confirmation exists | 2026-10-11 | Authorized real-case dataset | `UNRESOLVED` |
| Dataset provenance, immutable snapshot/export, run metadata, cohort, account types, date range, inclusion/exclusion, limitations | `UNRESOLVED` | `UNRESOLVED` | No real-case export, snapshot manifest, or provider confirmation exists | 2026-10-11 | Authorized real-case dataset | `UNRESOLVED` |
| Primary reviewers and separate senior appeal reviewer | `UNRESOLVED` | `UNRESOLVED` | No named reviewer designation or authority/access evidence exists | 2026-10-11 | Business-verification review and one appeal | `UNRESOLVED` |
| Reviewer independence, seniority, and conflict-of-interest checks | `UNRESOLVED` | `UNRESOLVED` | No completed reviewer attestations or conflict checks exist | 2026-10-11 | Named reviewers and appeal reviewer | `UNRESOLVED` |
| Case-system, intake, reconciliation, escalation, and closeout owners/contacts | `UNRESOLVED` | `UNRESOLVED` | No owner/contact designation or closeout reference exists | 2026-10-11 | One-case-per-inventory-row workflow | `UNRESOLVED` |
| Storage, access list, least privilege, encryption, export controls, logging, redaction, evidence references, retention, deletion, incident contacts | `UNRESOLVED` | `UNRESOLVED` | No approved handling decision or control-owner confirmation exists | 2026-10-11 | Restricted case and evidence handling | `UNRESOLVED` |
| Response preparer and preparation date | `UNRESOLVED` | `UNRESOLVED` | This intake was updated as a documentation record; it is not a provider response or authorization | 2026-10-11 | Phase C intake packet | `UNRESOLVED` |

No row in this register authorizes access, human adjudication, account transition, schema or
authentication work, session invalidation, migration, hosted/production access, or release.
The designated coordinator, once authoritatively appointed, must obtain each confirmation
directly from the accountable provider and preserve the provider's authority reference, source,
date, and scope. Conflicting or partial evidence must remain labeled as such; it must not be
silently normalized into a confirmed value.

#### 6.6.8 Phase C designation request — prepared, not sent

**Request status (2026-10-11, Asia/Manila): BLOCKED — appointing authority not identified.**
This request is documentation-only. It has not been sent, and no person or body has been
contacted. The inspected records identify the TrustNest developer as having F-01 project-level
policy and containment authority, but expressly do not establish authority for Phase C case
review authorization or coordination. That general authority is not used to infer an appointing
authority.

**Evidence checked:** the Phase C readiness and intake sections in this specification (§§6.1–6.6);
the Store Hub Account Migration and Release Plan (§§1–3 and §6); the F-01 Authorization,
Lifecycle Policy, and Containment Decision Record (§§1.1, 1.3, 2, and 16.1); and the Admin Team
Conflict Register and Remediation Plan (authority and gate-status entries). These records
contain planning requirements, unresolved/`UNASSIGNED` authority fields, or F-01 policy/
containment authority. None names an authorized Phase C appointing authority or provides a
delegation/change-control reference that would permit one to be selected.

**Formal direction required before this request can be addressed:** an authoritative project
governance, delegation, or change-control record must identify the person or body empowered to
appoint Phase C roles. That direction must include the appointing authority's name or body,
role/organization, authority basis and durable source reference, effective date, and scope.
It must also state whether the authority covers only role designation or additionally covers
review-authorization decisions. Until that direction exists, the appointing authority remains
`UNRESOLVED`, and this request must not be routed based on project title, technical role, F-01
authority, team membership, or UI permission.

**Prepared request text (to be sent only after separate authorization):**

> **Subject:** Request for formal Phase C appointing-authority direction and role designations  
>  
> Please identify the TrustNest person or governing body authorized to appoint the Phase C
> decision owner and Phase C coordinator for the Store Hub account-transition review. Please
> provide the authority basis, durable source/record reference, effective date, and scope of
> that appointing authority. If the appointing authority is delegated, please identify the
> delegator, delegation reference, limits, and expiry/review date. Please also confirm whether
> the appointing authority may designate the decision owner and coordinator directly, and
> whether it may authorize case-specific human review or only appoint the roles.
>
> After the appointing authority is identified, please designate:
>
> 1. **Phase C decision owner** — the person authorized to approve or reject case-specific
>    review authorization. Record the person's name, role, authority basis, exact scope,
>    effective date, and source/record reference.
> 2. **Phase C coordinator** — the person authorized to collect and track accountable-provider
>    confirmations. Record the person's name, role, authority basis, exact scope, effective
>    date, and source/record reference.
>
> Please explicitly decide and record whether the decision owner and coordinator may be the
> same person. If they may be the same person, record any separation-of-duties limits and
> which decisions or confirmations remain independently accountable. If they must be
> different, record that requirement and its authority basis.
>
> This request does not authorize access to databases, case evidence, hosted/production
> systems, or any account transition. It does not authorize human case review, schema or
> authentication changes, migration, session invalidation, runtime-gate changes, or release.

**Request response fields (remain unresolved until an authoritative response is received):**

```yaml
phase_c_designation_request:
  prepared_at: "2026-10-11T09:36:08+08:00"
  sent: false
  appointing_authority:
    name_or_body: "UNRESOLVED"
    role_or_organization: "UNRESOLVED"
    authority_basis: "UNRESOLVED"
    source_reference: "UNRESOLVED"
    effective_date: "UNRESOLVED"
    scope: "UNRESOLVED"
    covers_role_designation: "UNRESOLVED"
    covers_case_review_authorization: "UNRESOLVED"
  decision_owner:
    name: "UNRESOLVED"
    role: "UNRESOLVED"
    authority_basis: "UNRESOLVED"
    scope: "UNRESOLVED"
    effective_date: "UNRESOLVED"
    source_reference: "UNRESOLVED"
  coordinator:
    name: "UNRESOLVED"
    role: "UNRESOLVED"
    authority_basis: "UNRESOLVED"
    scope: "UNRESOLVED"
    effective_date: "UNRESOLVED"
    source_reference: "UNRESOLVED"
  same_person_permitted: "UNRESOLVED"
  separation_of_duties_or_limits: "UNRESOLVED"
  response_status: "UNRESOLVED"
```

The request and response fields do not change the evidence register, do not establish readiness,
and do not authorize human case review or account transitions.

## 7. Read-only execution safeguards

Any later implementation/run requires a separate explicit authorization and must:

- Review `schema.sql`, active migrations, registration/workforce repositories, and the existing preflight again; pin the exact source revision and schema prerequisites.
- Connect only to an explicitly disposable local database via `TEST_DATABASE_URL`, or a separately authorized review copy. Do not use `DATABASE_URL` as a fallback. No hosted Neon/Render contact is included.
- Begin a PostgreSQL `READ ONLY` transaction with a consistent snapshot; use bounded statement and lock timeouts and deterministic ordering. The query must contain no DDL/DML, helper function with side effects, temp-table writes, or external calls.
- Verify required relations/columns before execution and fail closed if any are absent. Return the database identity and source/schema revision in the run manifest without exposing credentials.
- Separate row-level restricted output from aggregate output, capture counts by disposition/reason, and record query checksum, start/end time, database identity, source revision, and operator.
- Re-run on the same immutable snapshot to confirm deterministic counts. A database inventory does not prove hosted parity, legal truth, reviewer approval, or runtime authorization.

## 8. Acceptance criteria for the future inventory implementation

- Every candidate row has a deterministic source trace or is marked `UNRESOLVED`.
- Competing business/role bindings classify as `BLOCKED_CONFLICT`; they never produce an arbitrary selected business.
- Buyer/legacy Seller identities never classify as automatically transitionable.
- New-account eligibility is distinct from existing-account transition review.
- Business status, registration/invitation status, relationship lifecycle, and missing evidence remain visible in reason codes.
- No credentials, tokens, or unnecessary PII appear in output or logs.
- Static verification proves no writes or hosted database targets; a disposable-database run proves repeatability and accurate disposition counts only.
- Inventory output cannot approve or execute a transition.

## 9. Current completion state

Phase A is complete as a source-verified role-consumer audit with explicit blockers and non-goals. Phase B was verified on 2026-10-10 using two local-only inputs:

- The existing Compose `trustnest_test` database passed required-relation/column checks. Two repeatable-read, read-only runs with 30-second statement and 5-second lock timeouts returned zero candidate rows because its users were excluded Platform Admin seed rows. Both runs used query SHA-256 `4d178d008bd0a1284963b0e60bfc5f8419c5b83ce080ebf19d29fd4022a8bc72` and matched rows/counts.
- A separate uniquely named database on the same local Compose PostgreSQL service was initialized from root `schema.sql`, populated only with synthetic fixtures, inventoried twice, and dropped after verification. The fixture covered 12 accounts across 17 businesses: 4 `BLOCKED_CONFLICT`, 1 `NO_STORE_HUB_CANDIDACY`, 6 `REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION`, and 1 `UNRESOLVED`. All 12 expected classifications, 7 composite relationship counts, row/count repeatability, and absence of fixture email addresses in output were verified.

The synthetic fixture exposed join multiplication in inactive relationship counts when evidence tables had multiple rows per account; the read-only query now aggregates each relationship source independently before combining results. The policy check also caught that Buyer/legacy Seller invitations must remain case-review-only; `REVIEWED_INVITATION_REQUIRED` is reserved for the target global role `store_hub`. Its stable account key derives from the random account UUID, not the email value. The inventory SQL itself contains no mutation statements; fixture writes occurred only in the isolated synthetic database, whose cleanup was verified before dropping it. **At the time of the 2026-10-10 inventory runs**, root `schema.sql` rejected `users.role='store_hub'`; the 2026-10-11 local migration and schema updates supersede that finding, but the inventory was not rerun against the new schema. No real account was reviewed or changed and no hosted or production system was contacted. These local results do not establish current-schema parity, hosted parity, real-account evidence completeness, or transition authorization.

Phase C readiness and authorization/intake planning is complete as a documentation-only gate definition. No authorized real-case dataset, named reviewers, secure retention decision, authorization record, or human adjudication record exists yet. Human case review remains blocked until the authorization packet in §6.6 is completed, the exact authorization in §6.5 is issued, and the checklist in §6.1 is complete.
