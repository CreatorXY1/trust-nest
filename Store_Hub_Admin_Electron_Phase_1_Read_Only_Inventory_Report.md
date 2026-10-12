# Store Hub / Admin Electron — Phase 1 Read-Only Implementation Inventory

**Date:** 2026-10-10  
**Status:** Source inventory complete; account/business data classification BLOCKED  
**Scope:** Read-only inspection of the TrustNest source tree, root schema, Store Hub/Admin routes and services, Admin Electron renderer/IPC, listed reconciliation/rollout documents, and supplied screenshots. No source, schema, database, test, hosted service, or runtime-gate changes were made.

## 1. Executive summary

The implementation has two distinct operational concepts but has not completed the identity and Admin permission bridge between them:

1. Seller Management acts on legacy seller-account state (`role`, seller verification/onboarding, `seller_can_sell`). Store Hub access is resolved from business membership, delivery-worker membership, business state, and a Store Hub session context. Approving a seller therefore does not approve a business registration or create a Manager relationship. The screenshot outcome is consistent with this separation.
2. Store Hub business registration currently creates a Buyer-role identity, then separately creates a pending business, a Manager membership, and a pending registration. The root schema only accepts `buyer`, `seller`, and `admin`; the agreed `store_hub` global identity is not representable there. This contradicts the approved role model: `buyer` is reserved for Buyer Website shoppers, while Store Hub-only accounts use `store_hub`; MANAGER/SELLER/DELIVERY_WORKER remain relationship-scoped roles. :codex-annotation{index="1"}
3. New workforce redemption inserts `role='seller'` for both Seller and Delivery Worker invitations. Existing-account redemption creates the relationship without changing global role. These divergent creation paths violate the same Store Hub-only account boundary.
4. Store Hub business-document review, payout review, and Manager recovery have backend endpoints, but they reuse unrelated Admin permissions. The recovery owner/decision scope is approved as Trust, Safety & Resolution, with both Team Members and Team Leaders deciding; canonical policy has no such permission. Electron has no Store Hub registration/document, payout-destination, or recovery screens/IPC methods.
5. Code inspection establishes architecture and workflow conflicts, but the exact account/business/membership links behind the screenshots remain UNKNOWN. `TEST_DATABASE_URL` and `DATABASE_URL` are absent, `pg_isready` is unavailable, and no database was queried. Docker being installed is not evidence of a safe disposable database. No hosted Neon access was attempted.

The highest-priority blockers are the schema/auth/registration role mismatch; legacy Seller writers that can reclassify users; missing Admin Store Hub workflows and dedicated authorization; and the absence of reviewed row-level account/business/membership disposition before migration.

## 2. Evidence boundary and inspected surfaces

### Source and contracts inspected

- Root `schema.sql`; Store Hub and Admin assignment migrations, including `scripts/migrations/20260927_store_hub_workforce_foundation.sql`, `scripts/migrations/20261007_job262_gate1a_admin_enrollments.sql`, and `scripts/migrations/20261008_job262_enrollment_authorization.sql`.
- `backend/middleware/adminPolicy.cjs`, `backend/middleware/auth.cjs`, `backend/src/services/AuthService.cjs`, Store Hub registration/workforce services and repositories, `backend/src/routes/storeHub.routes.cjs`, Admin analytics/seller/dispute/order routes, and `backend/src/bootstrap/registerRoutes.cjs`.
- `src/utils/authSession.js`, Store Hub business-registration and workspace UI, and Admin Electron `AdminShell.tsx`, relevant views, preload, IPC handlers, API client, and user IPC contracts.
- The supplied Job 2.6.2 preflight/gate/reconciliation documents and Store Hub Alpha, revised implementation, startup-boundary, payout-workflow, and Stage 6 control documents. The Store Hub Alpha contract is local contract/readiness evidence; it does not establish current hosted data or production behavior.
- All three supplied screenshots. They are point-in-time visual evidence and do not establish a database join, current deployment revision, or causality between a particular seller record and Store Hub session.

### Runtime and repository limits

- Environment-variable presence check found neither `TEST_DATABASE_URL` nor `DATABASE_URL`; `pg_isready` was not on PATH. PostgreSQL 18 `psql` and `pg_restore` executables are installed under `C:\Program Files\PostgreSQL\18\bin`. After a read-only elevated check, Docker engine access was confirmed; `docker ps` showed zero running containers and local `127.0.0.1:15432` refused TCP. No `.env`/secret values were read, no database connection was attempted, and no test was run.
- Preflight documentation identifies `gate0_backup_2026-10-07.dump` as a production backup and records expected size 448,743 bytes, SHA-256 `731F7D54D99F434FEDFF085A63B4537E2ED602E1E919F978AC2EEDD5F11981FB`, and 815 catalog entries. The current checkout copy is 444,832 bytes, SHA-256 `7860579A43DE8DA85F5450DF24220FAA29348C39E9DFE820B4A3AA147A02D777`, and has 810 catalog entries from `pg_restore --list`. This mismatch means the available copy is not the documented evidence artifact; it was not restored or used for identity classification.
- `_gate0_mechanism_check_local_testdb.dump` is 382,846 bytes and has 738 catalog entries, matching the documented local disposable mechanism-check artifact. It is not a current production-data copy and cannot establish the screenshot users' production account/business relationships; it was not restored.
- The supplied Neon screenshot appears to show one Jeffrey-named account with global role `buyer` and Inuzawa Grimmoper with role `seller`; the screenshot text is truncated and does not prove a relationship row. The Admin screenshot shows a different-looking Jeffrey seller row (`jeffreyl...gmail`) and Inuzawa approved for seller activity while unverified for the business. Treat those identities as distinct unless a database join proves otherwise.
- `git status` could not identify a working-tree revision in the populated `D:\TrustNest Project\trust-nest` directory (`fatal: this operation must be run in a work tree`). Source findings apply to the inspected files, not to a verified deployed revision.

## 3. Confirmed findings

| ID | Severity | Finding and evidence | Consequence |
|---|---|---|---|
| F-01 | **Critical** | `src/pages/storeHub/StoreHubBusinessRegistrationPage.jsx` sends `accountType: 'buyer'` with `portal: 'store_hub'`. `AuthService.register()` normalizes identity from `accountType`, assigns `accountRole='buyer'`, and OTP registration persists that role. `StoreHubRegistrationService.register()` later binds that user as the initial Manager. | A Store Hub-only business manager is persisted as a Buyer Website shopper. Registration and membership are separate identity transitions; buyer classification exists before and after the Manager relationship. |
| F-02 | **Critical** | `schema.sql` constrains `users.role` to `buyer`, `seller`, or `admin`; no inspected active Store Hub migration extends that constraint. | The approved `store_hub` account class cannot be represented in the authoritative schema. Schema and application contract disagree. |
| F-03 | **Critical** | `StoreHubWorkforceRepository.createUser()` writes global `seller` regardless of invitation type. It then creates either a Store Hub SELLER membership or a Delivery Worker membership. Existing-account redemption adds the relationship without changing global role. | New Seller and Delivery Worker accounts are Seller-classified; existing accounts can remain Buyer-classified. Creation path changes portal role independently of the Store Hub relationship. |
| F-04 | **High** | `AuthService.login()` accepts `store_hub`, but relationship lookup for non-Store-Hub portals tolerates missing-table/column errors (`42P01`/`42703`). `auth.cjs` also tolerates those errors in its Store Hub relationship lookup. `getUserPortal()` chooses Store Hub only when a context is passed; otherwise an unknown role falls through to Buyer. | During partial/misapplied schema or missing context, identity exclusion/routing can fail open or misroute. This is a compatibility risk that needs reconciliation with verify-only startup and auth/session gates. |
| F-05 | **High** | Legacy `SellerRepository`/`UserRepository` code still writes `users.role='seller'`; analytics and legacy `BusinessRepository` seller paths require seller global roles and `businesses.seller_account_id`. | Unreviewed legacy onboarding/invitation or direct repository writers can reclassify a future `store_hub` account or bypass the intended one-portal boundary. Store Hub-created businesses set `seller_account_id=NULL`, so legacy Seller flows do not naturally own/resolve them. |
| F-06 | **Critical** | Seller approval endpoint/UI operates on seller approval state (`seller_can_sell` and associated legacy seller fields). Store Hub registration review updates `store_hub_business_registrations` and `businesses.verification_status`; Store Hub route context independently requires active membership. | Seller approval is not legal business verification, Manager creation, or Store Hub activation. Approving Inuzawa’s seller record should not unlock a Manager/business registration; the UI shows separate states by design. |
| F-07 | **Critical** | Admin Store Hub registration/document list/detail routes use `sellers.view`; review uses `sellers.review_verification`. Recovery-case listing also uses Merchant `sellers.view`; recovery-code issuance, Admin recovery intake, and transfer decisions use Merchant `sellers.review_verification`. Canonical Trust/Safety policy has dispute/Buyer Support permissions only. | Business evidence, recovery and high-risk membership transfer authority are attached to Merchant seller permissions rather than explicit Store Hub actions. This conflicts with the approved Trust/Safety recovery owner and both-role decision authority. |
| F-08 | **High** | Payout-destination review is a state-changing `PATCH` guarded by Finance `payments.view`. Finance Team Members and Leaders have this view permission; their additional escrow mutations differ. The Electron Payments view/IPC exposes escrow/payment operations but no Store Hub destination review queue. | A read permission authorizes a mutation, while the intended Finance workflow is missing in Electron. Destination verification is disconnected from the Store Hub payout submission UI. |
| F-09 | **Critical** | Electron `AdminShell` exposes fixed team modules; Sellers, Payments, Disputes, Logistics, Buyer Support and Users screens have no Store Hub registration/document, payout review, or Manager recovery screens. No matching Store Hub APIs exist in preload/IPC contracts. | Backend endpoints are not operationally reachable through the reviewed Admin Electron workflow. Merchant & Catalog cannot inspect submitted business documents in the current Electron UI; Trust/Safety cannot adjudicate recovery there. |
| F-10 | **High** | Admin `UsersView` role filter offers only Buyer, Seller, Admin. It omits `store_hub`; admin user verification changes `users.is_verified`, which is explicitly distinct from seller eligibility and business legal verification. | Admin cannot accurately search/filter the approved Store Hub account class and risks conflating identity verification, seller approval and business verification. |
| F-11 | **High** | Businesses have nullable `seller_account_id`; Store Hub registration creates a business with it `NULL`. Initial Manager is a separate `business_memberships` row; registration stores `registrant_id`. The DB FKs do not composite-enforce that the registrant is the active Manager. Legal Owner data is stored separately in registration fields; legacy `business_ownership` and seller onboarding state also exist. | Multiple owner/registrant/Manager/seller-account concepts can diverge. App transaction logic, not relational constraints, ties registrant to Manager. Migration needs an explicit identity/business reconciliation instead of inferring from creator, seller role or email. |
| F-12 | **High** | Store Hub Seller/Manager use `business_memberships`; Delivery Worker uses separate `delivery_worker_memberships`. The schema has one active Manager per business, but no cross-table unique constraint enforcing one Store Hub business binding per user across the two relationship tables. Services check relationships before insertion. | Concurrent or alternate writers can create duplicate/cross-role business bindings unless every path shares the application guard/transaction/lock. Query consumers may join only one relationship source. |
| F-13 | **High** | Business status is represented in `businesses.verification_status`, registration status, and document status; seller verification/onboarding/`seller_can_sell` are additional independent state machines. Pending Manager setup is distinct from operational access; Store Hub worker/selling flows gate on business state/readiness. | “Approved,” “verified,” and “complete” labels across the Admin Seller table do not identify which state machine was changed. Business review must propagate only the intended business/document states and leave seller approval distinct. |
| F-14 | **High** | The current Admin assignment model is separate and soundly distinct in concept: `users.role='admin'` plus active assignment, team, functional role, modules and effective permissions; backend checks active assignment, team and permission. No Store Hub action permission bridge exists in canonical policy. | Admin assignment is not a Store Hub relationship, but the required cross-system Store Hub review actions have not been added as team-scoped permissions. UI module visibility cannot substitute for route authorization. |
| F-15 | **Medium** | Electron `SellersView` renders seller approval/actions without receiving the active Admin user's action permissions. The backend correctly gates approval with `sellers.update_approval` (Team Leader only) while Team Members have seller view/review/record-action permissions. | A Team Member can see an approval action that backend authorization rejects. This is an authorization-contract/UI usability mismatch, not a backend privilege escalation; render actions according to effective permissions after implementing the matching workflow contracts. |
| F-16 | **High for migration/data classification** | Preflight documentation records `gate0_backup_2026-10-07.dump` as a production backup of 448,743 bytes, SHA-256 `731F7D54D99F434FEDFF085A63B4537E2ED602E1E919F978AC2EEDD5F11981FB`, and 815 catalog entries. The file currently in this checkout is 444,832 bytes, has a different SHA-256, and `pg_restore --list` returns 810 entries. | The available artifact does not match the documented production backup evidence. Do not restore it or use it to disposition identities until the exact verified artifact is recovered. |

## 4. Identity, membership, ownership and lifecycle trace

### Business applicant / initial Manager

1. Registration UI creates an account through the ordinary registration/OTP path using Buyer account type plus Store Hub portal selector.
2. Auth role normalization uses account type, not portal, to persist `buyer`.
3. The authenticated account submits the business registration. In one Store Hub repository transaction, code creates the business (seller account is `NULL`), active `STORE_HUB/MANAGER` business membership, and `store_hub_business_registrations` row referencing the registrant.
4. Business starts with pending verification. Manager may continue permitted setup; seller selling and delivery execution are gated separately.
5. No global role transition to `store_hub` occurs in the inspected registration transaction. There is no migration permitting the value in root schema.

### Workforce invitations

- Manager invitation creates a pending invitation after application-level checks for existing Store Hub/legacy membership and pending invitations.
- New-account redemption creates `role='seller'` for either account type, then creates the relevant membership.
- Existing-account redemption preserves current role and creates a membership; it rejects an existing Store Hub relationship and requires manual handling for a legacy business relationship.
- Revocation revokes the relationship and increments `auth_token_version`. This is a useful invalidation control, but it does not cure global-role mismatches.

### Seller approval vs Store Hub business approval

- Seller Management lists/approves legacy seller accounts and seller-level fields. Its actions do not create a business membership or mutate Store Hub registration/business verification.
- Store Hub Admin registration/document endpoints exist, but are hidden from Electron and authorized under Merchant Seller permissions.
- Store Hub Manager workspace reads business registration and documents through Manager relationship context; status page reflects business verification, not `seller_can_sell`.
- Therefore “approved seller, business still pending” is an expected result under current state separation. Whether Inuzawa has an active Manager/Seller relationship with the business in the screenshot is not known.

### Recovery and payout

- Recovery case schema supports owner-code or Admin-verified-owner paths, a single OPEN case per business, decision reason/actor/time, and audit events. Endpoints exist, but current decision authorization is Merchant seller-review. Canonical policy must be changed to grant `storehub.manager_recovery.view` and `storehub.manager_recovery.decide` to both Trust/Safety Team Members and Team Leaders, scoped to cases/businesses; no Team-Leader-only rule is intended.
- Payout data is business-scoped and destination review is separate from escrow. Its current Admin route incorrectly uses `payments.view` to mutate a destination; no Electron queue exists.

## 5. Admin team-by-team reconciliation

| Team | Intended responsibility | Current implementation | Store Hub dependency / gap | Authorization and migration conflict | Severity |
|---|---|---|---|---|---|
| Merchant & Catalog (`MERCHANT_AND_CATALOG`) | Seller/catalog operations; business registration and submitted-document verification | Electron has Sellers and Products. Backend Store Hub business registration/document APIs exist. Both team roles have seller view/review; Team Leader has additional seller approval/suspend actions. | No Electron document queue, evidence viewer or business-state history; Store Hub routes are the only current API surface. Seller approval remains a separate legacy state. | Business legal review and recovery code administration reuse `sellers.review_verification`; no distinct `storehub.business_verification.*` permission. The Seller UI does not receive action grants and exposes approval controls that a Team Member's API request will have denied. | **Critical** onboarding; **High** recovery bridge; **Medium** action visibility |
| Finance & Escrow (`FINANCE_AND_ESCROW`) | Payout destination verification and escrow/payment governance | Electron Payments handles payment ledger/settlements/escrow actions. Store Hub payout destination API exists. Both roles have `payments.view`; Team Members can freeze escrow; Team Leaders have more escrow decisions. | No Store Hub destination queue in Electron and no Admin API/IPC for it. | `payments.view` authorizes payout destination mutation. Payout destination approval is distinct from escrow release/refund/freeze; team boundaries exist but action permission is missing. | **High** |
| Trust, Safety & Resolution (`TRUST_SAFETY_AND_RESOLUTION`) | Disputes, appeals, Buyer Support summary, approved Manager recovery adjudication | Electron has Disputes and Buyer Support summary. Members can view/update dispute status; Leaders have resolve/appeal and Admin Team capabilities. Current recovery API lists under Merchant view and mutates under Merchant seller review. | No recovery case/evidence/decision UI or IPC. | Canonical policy has no Manager recovery permissions. Approved policy: both Team Members and Team Leaders receive dedicated view and decide permissions; Merchant verifies business documents and must not own the membership transfer decision. | **High**; recovery is release-blocking |
| Fulfillment & Logistics (`FULFILLMENT_AND_LOGISTICS`) | Admin order/logistics oversight | Electron has Orders and Logistics; both roles have logistics view/update, with Leader governance capabilities. Store Hub separately has Manager/Seller workforce and Delivery Worker execution APIs. | Delivery contracts/readiness and runtime gates are separate from Admin oversight; they remain UNKNOWN/CLOSED in prior baselined evidence. | Do not let Admin logistics authority provision Store Hub membership or imply worker execution permission. Avoid opening delivery gates via Admin UI changes. | **Critical** before delivery activation; otherwise **Medium/High** operational split |
| Customer Support | User/business assistance and recovery intake | No standalone canonical team or Admin team assignment exists. Buyer Support is a summary module under Trust/Safety & Resolution. | No business account-support intake/escalation workflow or Store Hub-aware support context. | Must not treat “Buyer Support,” seller-review permission or a UI label as transfer authority. Manager recovery decision owner has now been approved as Trust/Safety, both roles. | **High** recovery intake; **Medium** general handoff |

Platform Governance is an additional dependency: Electron Users/Admin Team manages Admin identity and assignments. It must be able to identify/filter `store_hub` accounts for governance without granting Store Hub membership; Users currently omits that role. Admin team membership remains separate from all business memberships.

## 6. Root causes and downstream effects

1. **Role identity was not implemented end-to-end.** Store Hub was initially layered onto Buyer/Seller global roles. Portal selectors and relationship-based guards partially compensate, but database constraints, OTP registration, workforce account creation, UI role inference and legacy writers remain inconsistent.
2. **Seller and business state machines are coupled in UI language but not in code.** Seller approval changes seller-level selling eligibility; Store Hub business verification is a separate record and guard. This explains why the approval had no Store Hub effect.
3. **The API surface preceded its Admin consumer.** Store Hub review/payout/recovery backend work exists without matching Electron IPC/API contracts and screens, so teams cannot perform their intended operational work in Admin.
4. **Authorization was borrowed from adjacent modules.** Merchant seller verification protects business/recovery endpoints; Finance payment view protects payout mutation. These grants are not semantically equivalent to the approved Store Hub actions.
5. **Relational constraints do not fully bind the identities.** The database stores business resource owner, registrant, legal owner, Manager, workforce and legacy owner in different places. Some one-to-one rules are service-guarded, not DB-enforced.
6. **Migration reconciliation is not ready.** There is no active schema migration for `store_hub`; no safe row classification was possible; legacy role writers and dependent consumers remain active. Account migration cannot safely infer a role from seller approval, creator attribution, email domain, or ownership record alone.

## 7. Immediate implementation blockers

1. Add `store_hub` to root schema and define the additive, reversible migration/verification contract before any role transition. Reconcile base schema and release/startup verification manifests together.
2. Make Store Hub registration establish its identity as Store Hub-only while preserving the authenticated account ID and making the identity+Manager binding atomic under an explicit eligibility contract.
3. Make new and existing Seller/Delivery workforce redemption converge to the approved Store Hub global role and relationship transaction; address one-user/one-business across both membership tables.
4. Inventory and guard every legacy Seller role writer and every reader/router/analytics/buyer consumer, including OAuth, OTP, reset, `/auth/me`, sessions, and Admin Users DTOs.
5. Add canonical, team-specific Store Hub permissions and backend route checks: Merchant business verification; Finance payout destination decision; Trust/Safety recovery view/decide for both Team Members and Team Leaders. Require scoped evidence, reasons and audit. Remove permission borrowing.
6. Implement matching Electron workflows and IPC/API contract types for business/document review, payout destinations, and recovery cases; clarify labels so seller approval, business verification and identity verification are distinct.
7. Obtain read-only, least-privilege database evidence to classify the screenshot identities and all affected account/business relationships before migrating any row.

## 8. Data-dependent questions that remain UNKNOWN

The following cannot be answered from source or screenshots:

- Is the account referred to as `jeffrey_autentico@sjp2cd.edu.ph` the registrant, active Manager, legal Owner, creator/inviter, or merely a Buyer? Does it join to Inuzawa or a specific business?
- Does Inuzawa have an active Store Hub SELLER membership, legacy membership, seller account ownership, or only a seller user row? What business owns the screenshot's pending verification state?
- Are there duplicate, suspended, revoked or cross-business memberships; outstanding setup invitations; matching delivery relationships; or products/orders/payout/audit references that block migration?
- Which source revision and deployed schema produced the captures? Are hosted schema, release ledger and authorization policy aligned with this inspected source?

Required next evidence: recover the exact Gate 0 backup matching the documented checksum/size/catalog count, then restore only that verified artifact into a newly created isolated local PostgreSQL instance and run a restricted read-only account/business/membership/invitation/ownership join. Alternatively, obtain explicit authorization for a narrowly scoped hosted read-only query. Include account IDs and relationship state but do not return sensitive document contents. Reconcile registration `registrant_id`, active Manager membership, `businesses.seller_account_id`, legal Owner fields/`business_ownership`, Seller membership, Delivery membership, invitation history, and downstream product/order/payout/audit references. Each target identity/business needs a human-reviewed disposition before migration. Docker and PostgreSQL tools are available, but the local service is not running; a test container can be started only after a trustworthy data artifact is available.

## 9. Recommended next phase

Phase 1 source inventory is complete, but its data-classification exit is not. Do not start migration or implementation from screenshot assumptions. The next safe action is to prepare and execute an approved read-only disposable-data classification (or request only the missing approved database artifact/access). After that, Phase 2 should implement the role/schema/session contract and guard every writer/consumer; Phase 3 should implement the Admin permission bridge and team workflows. Keep Delivery runtime gates closed and production/hosted writes blocked by their separate controls.

## 10. Principal source references

- `schema.sql:31-42, 1142-1209, 1276-1296, 1364-1469, 2299-2412`
- `src/pages/storeHub/StoreHubBusinessRegistrationPage.jsx:636-646`
- `backend/src/services/AuthService.cjs:604-675, 796-818, 1039-1118`
- `backend/src/services/StoreHubRegistrationService.cjs:138-165, 356-380`
- `backend/src/repositories/StoreHubRegistrationRepository.cjs:65-105, 463-510`
- `backend/src/services/StoreHubWorkforceService.cjs:102-177`
- `backend/src/repositories/StoreHubWorkforceRepository.cjs:119-154`
- `backend/src/routes/storeHub.routes.cjs:127-139`
- `backend/middleware/adminPolicy.cjs:20-190`; `backend/middleware/auth.cjs:134-157, 354-418`
- `src/utils/authSession.js:165-195`
- `admin_electron/renderer/src/views/AdminShell.tsx:46-88, 112-122, 300-344`
- `backend/src/routes/analytics.routes.cjs:126-144`; `admin_electron/renderer/src/views/SellersView.tsx:6-24, 52-77`
- `admin_electron/renderer/src/views/UsersView.tsx:12-13`; `admin_electron/preload/index.ts:123-181, 272-296`; `admin_electron/main/ipcHandlers.ts:740-788`

