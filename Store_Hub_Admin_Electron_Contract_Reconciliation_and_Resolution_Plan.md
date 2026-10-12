# Store Hub and Admin Electron Contract Reconciliation and Resolution Plan

> **Local implementation update (2026-10-12):** The working tree now contains the backend sensitive-document lifecycle and Admin Electron business-registration/document workflow, plus the Store Hub Manager-recovery queue, detail, conflict display, and decision path. Document list/detail reads and recovery queue/detail reads are attributed in `store_hub_audit_events`; document downloads and lifecycle mutations are also audited without filenames in audit metadata. The canonical `schema.sql`, readiness contract, and dated migration are being kept aligned. This is source-level implementation only: no migration was applied to a database and no hosted/runtime behavior was verified. Removal from active review is a soft delete; stored objects remain in private storage because no retention period or purge authority/workflow is defined. Phase C existing-account transitions remain separate and unauthorized. The older inventory statements below describe the earlier inspected state and are superseded only for the workflows described here.

> **Team ownership amendment (2026-10-11):** The user approved six functional teams. Team 3 is **Marketplace & Catalog** (legacy Seller approval and Products); the new **Store Hub & Account Operations** team owns Store Hub business management and Buyer/Manager account administration; **Platform Governance** is reserved for internal Admin governance. Current source modules/routes/policies and the pending `20261011_admin_team_structure.sql` migration implement this split. Existing Admin personnel are not reassigned automatically. The earlier team ownership descriptions below document the prior architecture and are superseded where they conflict with this amendment. Store Hub manager-recovery case adjudication remains with Trust, Safety & Resolution.

**Status:** Planning baseline — migration target and accountless legacy Owner intake design selected; existing-business intake implementation and case-specific account transitions BLOCKED  
**Prepared:** 2026-10-10  
**Scope:** Reconcile identity, business lifecycle, Admin authorization, and Store Hub workflows across the web application, backend, database contracts, and Electron Admin. This document records a target contract and a sequenced resolution plan. It does not modify source, schema, migrations, data, runtime gates, hosted services, or release controls.

## 1. Executive Summary

Store Hub and Admin Electron currently have related workflows but no complete shared business-review contract. The most visible symptom is that Merchant & Catalog can approve a seller's ability to sell, while Store Hub business verification and its submitted documents are separate state and are not reviewed by that action. Consequently, seller approval can succeed without making the business operational in Store Hub.

The identity contracts also conflict. Existing Store Hub documents and tests preserve `buyer` for a Store Hub registrant or describe a global `seller` role plus scoped memberships. The user has now approved a distinct global `store_hub` role. The approved model is:

- `buyer` means a shopper using the Buyer Website.
- `store_hub` means an account that uses Store Hub and is not a Buyer Website shopper.
- `admin` means an Admin Electron identity. Admin assignments and canonical team permissions remain a separate authorization layer.
- A Store Hub account must have a valid, server-resolved business relationship. Its business-scoped relationship determines whether it is a `MANAGER`, `SELLER`, or `DELIVERY_WORKER`; global role alone grants no business or operational authority.
- Business legal ownership is verification/recovery evidence, not an operational Store Hub role. It does not confer Manager access.

The fix must be coordinated across database constraints, registration and invitation transitions, authentication/session claims, route guards, Admin permission policy, review queues, and existing-user reconciliation. A global role change by itself will not close the workflow gap. Seller approval, business legal verification, Store Hub membership, and payout-destination approval are distinct decisions and must remain distinct.

## 2. Decision Record and Contract Precedence

### 2.1 Approved target role model

This plan records the user's approval in the current conversation (2026-10-10) of the `store_hub` global account role and the clarification that Store Hub managers should use Store Hub only, not the Buyer Website.

| Global account role | Product boundary | Required authorization context |
|---|---|---|
| `buyer` | Buyer Website shopper | Buyer account/session policy; no Store Hub operational relationship |
| `store_hub` | Store Hub account | Exactly one valid active business relationship for requested work; relationship type and business status authorize each operation |
| `seller` | Existing legacy seller compatibility role during reconciliation only | Existing legacy seller contracts; no automatic inference of Store Hub Manager, Seller, or Delivery Worker membership |
| `admin` | Electron Admin identity | Valid Admin identity plus active governed assignment and canonical team/action permissions |

The `store_hub` role is an account-classification and portal boundary, not role inheritance. It does not imply that an account is a Manager, is legally a business owner, is verified, may sell, may manage payouts, or may execute delivery. No Admin assignment grants Store Hub membership, and no Store Hub membership grants Admin permissions.

Under this mutually exclusive global-role model, a Buyer Website account that completes Store Hub business registration or redeems a Store Hub workforce invitation becomes a Store Hub-only account on successful completion of that flow. Preserve the identity ID, credential hash, and historical orders; deny Buyer Website access after the transition. Existing users must not be converted in bulk based solely on email, display name, global role, or seller approval. Legacy sellers and ambiguous memberships require a reviewed disposition before any transition.

### 2.2 Superseded assumptions that require explicit document amendments

The following prior statements conflict with the approved role model and must be amended in the authoritative Store Hub planning record and any dependent test/implementation contracts:

1. `Delivery/Store_Hub_and_Workforce_Architecture_Revision.md`: global `users.role='seller'` is described as the current account role, and the target is described as business-scoped roles without a `store_hub` global role.
2. `Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`: existing TrustNest identities are reused, while previous Store Hub plans/tests assume buyer or seller role persistence. The plan needs a stated, safe global-role transition rule and mutually exclusive Buyer Website access.
3. Store Hub source comments/tests cited in the investigation encode Manager-as-buyer behavior. They must be updated only after the replacement contract and migration path are agreed.
4. Earlier architecture decisions that say global role alone does not authorize Store Hub still apply as an authorization principle; the new `store_hub` role identifies the portal, while business membership and business state authorize work.

This plan supersedes only the global account-role assumptions above. It retains the previously confirmed common Store Hub login, isolated role interfaces, single active Manager per business, Manager-provisioned workforce, pending-verification setup boundary, ownership-versus-operational-access distinction, and escrow separation unless explicitly changed through a later decision.

## 3. Target Identity, Membership, and Lifecycle Contract

### 3.1 Identity and relationship rules

1. `users.role` is a mutually exclusive global product/account boundary: `buyer`, `store_hub`, `seller` (legacy during migration), or `admin`.
2. Registration or invitation redemption establishes `store_hub` only as part of the same successful, auditable transaction that establishes the applicable Store Hub relationship. An incomplete registration may hold a restricted setup state, but it cannot fall through to Buyer or Seller authorization.
3. For new registrations, the flow captures the external legal Owner and designated Manager employee; Admin reviews evidence and issues a single-use setup code for the Manager. For historical legacy businesses, the legacy Seller registrant maps to the legal Owner record (not Manager), while the Manager is provisioned separately upon authorized submission of Manager details. In all cases, exactly one active `MANAGER` relationship exists per business.
4. Manager-created workforce accounts receive the `store_hub` global role and exactly one permitted business-scoped relationship on successful setup redemption: `SELLER` or `DELIVERY_WORKER`. No role or business chooser is exposed.
5. Store Hub access requires a server-side lookup of the active relationship, business, lifecycle state, and requested action. Conflicting or multiple active business bindings fail closed and enter reviewed account resolution.
6. Global role does not inherit permissions from a relationship or team. Admin effective permissions remain the intersection of explicit grants and canonical policy for the active Admin team/functional role.
7. Business pending verification may permit account/setup preparation according to the Store Hub contract, but selling, payouts, delivery assignment/execution, and other operations remain gated by the applicable business state and feature/runtime readiness.
8. Delivery execution and evidence remain unavailable while their contracts are empty/UNKNOWN or runtime gates are closed. A role-model change must not open those gates.

### 3.2 Separate state machines and decisions

| Decision/state | Subject | Authority / record | Does not imply |
|---|---|---|---|
| Store Hub account role | Person/account | Auth/identity lifecycle | Business relationship or approved operations |
| Manager/Seller/Delivery relationship | User-to-business membership | Store Hub workforce/registration workflow | Legal business verification or selling approval |
| Business registration and legal verification | Business and its submitted evidence | Store Hub business verification workflow, reviewed by explicitly authorized Admin staff | Seller account approval or payout destination approval |
| Seller selling approval | Seller account's ability to sell under the applicable legacy/business contract | Existing seller approval workflow | Store Hub business legal verification, Manager status, or workforce membership |
| Payout destination review | Business payout destination/request | Finance decision with explicit review permission and audit | Escrow release/refund authority or Store Hub business verification |
| Admin team assignment | Admin identity | `admin_assignments` lifecycle and canonical Admin policy | Store Hub business membership |
| Delivery feature readiness | Route group/schema/runtime prerequisites | Store Hub readiness contracts and separately controlled runtime gates | Role authorization or business verification |

Business verification, seller approval, and payout review must expose independent state, actor, timestamp, evidence/reason, and audit event. A review action must not silently mutate another state machine.

### 3.3 Three Separate Decisions for Legacy-Account Reconciliation

Handle each historical legacy business as **one linked reconciliation package** covering Owner mapping, designated Manager submission/provisioning, legacy Seller identity/access disposition, and historical commerce attribution. These outcomes are not independent migrations: partial completion leaves the business package open. Account-role mutation still follows its required case-review and execution controls inside that package.

**Migration scope decision:** existing eligible businesses are required to transition to Store Hub because the target assigns all Seller and Delivery work to Store Hub business memberships under the Owner-designated Manager. Permanent legacy Seller operation is not the target. Transition is staged per business; unresolved or disputed packages stay on the current legacy path unchanged until the Owner, Manager, account-review, capability-handoff, and historical-attribution conditions are satisfied.

1. **Linked outcome 1 — Mapping Legacy Seller Registrant to the Legal Owner Record (Metadata Migration):**
   - A historical legacy Seller registrant maps to the business’s legal **Owner** record in database metadata (`businesses.legacy_source_user_id`, `store_hub_business_registrations`), **not** to the operational Manager account.
   - The legal Owner is external to operating accounts and has **no Store Hub operating account** (no Manager, Seller, or Delivery interface).
   - This mapping is strictly a **one-time data migration rule**, not a live, automatic role-conversion rule.
2. **Linked outcome 2 — Legacy Seller Account Role and Login Access Handling:**
   - Mapping a legacy Seller registrant to the legal Owner record does **not** change that individual's user account (`users.role = 'seller'`) or login access.
   - Any change to that person's user account role or login access is a separate decision governed strictly by existing case-review and authorization gates (Phase C readiness, authorization, primary decision, single senior appeal).
   - **The legacy Seller login must NEVER be treated as Owner access.** Legacy Seller credentials confer no Store Hub access, no Admin access, and no authority to submit Manager information or approve business modifications.
3. **Linked outcome 3 — Provisioning the Designated Manager Account & The Selected Intake Design:**
   - The legal Owner supplies the designated Manager employee's information to TrustNest Admin.
   - Admin (**Store Hub & Account Operations**) provisions the Manager account by issuing an expiring, single-use setup code with a unique Store Hub Employee ID (`SH-XXXXXXXXX`).
   - The designated Manager redeems the setup code and receives global `users.role = 'store_hub'` and the sole active `MANAGER` relationship.
   - **Selected target channel:** an accountless Existing Business Transition Request in the public Store Hub Owner application, routed to an Admin review queue. The Owner supplies exact business-identification/legal evidence, contact details, and designated Manager information; verifies control of the submitted Owner contact channel; and receives no TrustNest operating account. The request may record a candidate business reference, but Admin must match the evidence and approve before the candidate becomes an authoritative Owner/business link or a Manager setup invitation is created. The legacy Seller login is never used as Owner access.
   - **Implementation blocker:** the current public registration flow creates a new business. It does not safely submit or review an existing-business request. No duplicate creation, fuzzy matching, existing-record link, or Manager invitation may be driven by public input alone. Mismatched/ambiguous submissions stay blocked without mutation.

## 4. Reconciled Cross-System Workflow

### 4.1 Business registration and activation

1. A legal Owner submits either a **new-business application** or an **Existing Business Transition Request** through the public accountless Owner flow and verifies control of the Owner contact channel. The existing-business request must identify a candidate business and provide the Owner-designated Manager details; it must not create a duplicate business.
2. Backend stores the request as pending evidence and exposes it only to the authorized Admin review queue. A candidate business reference in the request is not an authoritative ownership or membership link. Do not attach it using name/email similarity or public identifiers alone. Admin checks exact identifiers and documentary evidence; ambiguous/conflicting matches are held.
3. Admin reviews Owner authority and business evidence, then approves/rejects/requests correction with a durable reason and audit trail. Approval links the request to the exact existing business but does not itself transition the legacy Seller account.
4. After business review and all required legacy account-review gates pass, Admin issues a single-use Manager setup invitation. The designated Manager establishes credentials and Employee ID and receives the sole active `MANAGER` relationship.
5. Legacy Seller capability cutoff and Store Hub Manager activation occur as the authorized per-business cutover. Before this point, the business stays on its legacy path unchanged. Account-role changes remain case-specific and separately authorized; historical product/order/payout actor attribution is preserved.
6. Store Hub APIs enforce Manager relationship, business verification, and feature readiness server-side. A UI badge or Admin approval action does not grant access by itself.

### 4.2 Seller selling approval

Keep legacy Seller Management approval separate from business legal verification. Its current fields (`seller_can_sell`, `is_verified`, onboarding state) must not be treated as proof that Store Hub business documents were reviewed. If a future rule makes both approvals necessary for a specific seller, define the conjunction explicitly and enforce it server-side.

### 4.3 Workforce and identity transitions

On successful Store Hub invitation redemption, the server atomically consumes the one-time invitation, verifies the bound recipient, applies the `store_hub` global role where policy allows, creates the single business-scoped relationship, and invalidates sessions/tokens carrying stale portal claims. Preserve the user's account ID and credential history. Reject ambiguous legacy identities and any attempt to bind a second business; do not auto-convert every `buyer` or `seller` row with matching profile/email clues.

### 4.4 Payout and escrow

Store Hub payout-destination setup/change and payout status/history are separate from escrow. Finance's payout-destination review needs its own decision permission and Electron queue. The existing route's use of `payments.view` is insufficient for a state-changing review action. Store Hub Managers/Sellers may have only the payout capabilities defined in the Store Hub financial contract; none receives Admin escrow release, refund, freeze, or adjustment authority.

### 4.5 Manager recovery

Manager recovery and sole-Manager transfer are high-risk membership changes. They require strong identity and business evidence, a single active Manager invariant, revocation of affected sessions/invitations, code rotation where applicable, and immutable audit attribution. The existing route's Merchant seller permission is not a sufficient long-term authorization contract.

**Approved ownership and role scope (ownership approved 2026-10-10; role scope approved 2026-10-10):** `TRUST_SAFETY_AND_RESOLUTION` owns Manager-recovery case adjudication. Both Trust, Safety & Resolution Team Members and Team Leaders may review assigned cases and approve or reject Manager transfers through the dedicated `storehub.manager_recovery.view` and `storehub.manager_recovery.decide` permissions. The final decision requires a reason and auditable actor/time; the decision maker must be independent from the applicant and the business-evidence reviewer. Apply case/business scope consistently to both roles; do not impose a Team-Leader-only approval rule or an implicit second approval. Merchant & Catalog remains the authority for business-verification evidence and supplies only the minimum necessary verified status/documents to the case. Keep Buyer Support summary permissions separate. Platform Governance oversees Admin policy integrity and does not directly exercise Store Hub business membership transfers. The owner and both-role decision authority are approved, but these permissions and workflows are not implemented or granted. No Customer Support team exists in the canonical policy.

## 5. Admin Electron Team-by-Team Reconciliation

The canonical Admin authorization source uses team identifiers that do not map one-to-one to colloquial team names. Customer Support is not currently a standalone canonical team; Buyer Support is a module under Trust, Safety & Resolution.

| Requested team / canonical mapping | Intended responsibility | Current contract/implementation finding | Store Hub dependency and gap | Severity |
|---|---|---|---|---|
| Merchant & Catalog (`MERCHANT_CATALOG`) | Seller/catalog operations and business-registration/document review | Seller Management supports seller approve/suspend and seller verification concepts. Store Hub business/document list/review APIs are not surfaced as a complete Electron workflow; seller approval updates seller-level state, not business verification or membership. | Needs business-review queue, document access, explicit business verification permission, state separation, and audit. Existing Store Hub manager-recovery endpoints also rely on Merchant seller permissions. | **Critical** for onboarding correctness; **High** for recovery authorization |
| Finance (`FINANCE_AND_ESCROW`) | Payout destination review plus separately governed escrow/payment actions | Store Hub payout UI and backend endpoints exist. Payout-destination decision route is currently guarded by `payments.view`, a view permission, and Electron Payments lacks a corresponding Store Hub review queue. Canonical escrow permissions remain separately team/role constrained. | Add explicit payout-destination review action permission/UI and audit. Do not conflate with escrow permissions or let Store Hub role authorize Admin financial actions. | **High** |
| Disputes (`TRUST_SAFETY_AND_RESOLUTION`) | Dispute investigation/resolution and currently Buyer Support summary | Canonical permissions cover dispute actions; Buyer Support is summary-oriented. No defined Store Hub business-registration or Manager-recovery case workflow. | **Approved owner and role scope:** both Team Members and Team Leaders may use narrowly scoped Manager-recovery view/decision permissions; keep document verification in Merchant & Catalog and distinguish evidence reviewer from transfer decider. No recovery permission currently exists. | **High** for recovery; **Medium** for registration workflow |
| Logistics (`FULFILLMENT_AND_LOGISTICS`) | Platform logistics oversight and delivery workflows | Store Hub Seller assignment and Delivery Worker execution are distinct. Delivery execution/evidence readiness contracts are empty/UNKNOWN; runtime gates remain closed. | Define Admin oversight boundaries separately from worker task execution; complete/verify readiness contracts and explicit gates before enabling worker execution/evidence. | **Critical** for any attempt to activate Delivery; **High** for Admin operational visibility |
| Customer Support (no standalone canonical team) | Customer/business assistance and account recovery intake | No Customer Support team/permission set exists in the Admin canonical contract; `buyer_support` is a module in Trust & Safety & Resolution, currently summary-focused. | Must decide owner, view/evidence scope, escalation, and who can authorize recovery/Manager transfer. Do not treat the UI label or Seller permission as authority. | **High** for account recovery; **Medium** for general support handoff |

### Admin-wide identity boundary

Admin Electron remains `users.role='admin'` plus a valid active Admin assignment. Teams, functional roles, modules, and effective permissions come from governed Admin assignment policy. `store_hub` users must not enter Admin Electron, and Admin staff must not gain Store Hub business access from their Admin assignment. Admin user-management screens may display/filter `store_hub` as a distinct account class without allowing team assignment or seller approval to mutate it.

## 6. Findings and Priority Order

### F-01 — Store Hub registrants are classified as Buyer

**Severity: Critical.** Registration flow and tests submit/use `accountType: 'buyer'` for Store Hub business registration. This contradicts the approved Store Hub-only role and creates Buyer Website routing/authorization ambiguity. Correct the auth/session/schema contract before cohort migration; Store Hub relationship remains independently required.

### F-02 — Workforce global role differs by account-creation path

**Severity: Critical.** Workforce creation paths can create `seller` accounts while existing-account invitation redemption preserves the prior global role. A Delivery Worker can therefore arrive with an unrelated role. Make successful redemption establish the Store Hub account boundary atomically and reject unresolved legacy collisions.

### F-03 — Seller approval is disconnected from business verification

**Severity: Critical.** Seller `can sell` approval changes seller-level fields and does not verify Store Hub business documents or business status. Treating it as Store Hub activation is incorrect. Add an independent business-verification review workflow and server-side activation checks.

### F-04 — Admin cannot complete Store Hub document review in Electron

**Severity: High.** Backend Store Hub verification endpoints are not backed by a complete Merchant & Catalog Electron queue, document inspection surface, and explicit decision permission. This leaves the review responsibility operationally unavailable to the intended team.

### F-05 — Business and membership keys/identity transitions need migration reconciliation

**Severity: Critical.** Existing users/businesses may have legacy Seller/Owner/Manager/Staff labels, ambiguous registrant links, or multiple relationships. Role-name-only conversion and email-based guessing are unsafe. Preserve history; inventory identity, business, membership, document, order/product-origin, and session relationships before a reviewed migration cohort.

### F-06 — Payout decision is guarded by a view permission and lacks Electron workflow

**Severity: High.** A state-changing payout destination review is authorized with `payments.view`; the Electron Payments screen lacks the corresponding Store Hub review queue. Add explicit Finance review authority and audit without expanding escrow permissions.

### F-07 — Manager recovery lacks its approved Admin permission bridge

**Severity: High.** Recovery routes use Merchant seller permissions, while canonical Customer Support is absent and Buyer Support is summary-only. Trust, Safety & Resolution ownership and decision authority for both Team Members and Team Leaders are approved, but no matching canonical permission set, Electron case workflow, or backend enforcement exists. Implement case intake, scoped evidence access, the agreed decision permission, one-Manager concurrency, session revocation, and audit before enabling transfers.

### F-08 — Global-role consumers and token/session claims are incomplete for `store_hub`

**Severity: High.** Schema constraints, auth registration/login/OTP/OAuth/recovery paths, Buyer guards, route defaults, Electron user filtering, and client portal inference may only understand buyer/seller/admin. Add explicit mapping and fail-closed behavior; never default `store_hub` to Buyer or Seller.

### F-09 — Readiness and authorization can be confused during migration

**Severity: Critical.** Feature-readiness metadata is not authorization, and some Delivery groups remain UNKNOWN with runtime gates closed. A successful business review or `store_hub` role assignment must not bypass relationship checks, business state, readiness, or runtime gates.

### F-10 — Admin canonical roles are independent, but Store Hub actions are not fully bridged

**Severity: High.** Admin assignment controls team/module/action authority and should remain independent. Store Hub business verification, payout review, and recovery require explicit action permissions and routes scoped to Admin policy; UI visibility alone is not sufficient authorization.

### F-11 — Relationship integrity is split across independent keys/tables

**Severity: High.** `store_hub_business_registrations.registrant_id`, `business_memberships.user_id`, `delivery_worker_memberships.user_id`, and `businesses.seller_account_id`/`legacy_source_user_id` are independent foreign-key paths. Registration service code creates the registration and initial Manager relationship together, but the schema does not declaratively require `registrant_id` to equal the active Manager's `user_id`. Seller/Manager and Delivery Worker memberships live in separate tables, so cross-table uniqueness and the single-business binding depend on application checks and transaction/locking behavior. Keep conflict detection fail-closed and include cross-table duplicate, registration-to-manager mismatch, legacy-plus-Store-Hub, and orphaned-business checks in the read-only reconciliation.

### F-12 — Store Hub role consumers silently classify unknown roles as Buyer

**Severity: High.** `src/utils/authSession.js` maps Seller/Admin to the seller portal and defaults every other role to Buyer when no Store Hub context is present. Admin Users role options also enumerate only buyer/seller/admin. Once `store_hub` is introduced, every role-to-portal consumer must handle it explicitly and must never fall through to Buyer. Server session and route checks remain authoritative.

### F-13 — Legacy Buyer/Seller portal exclusion tolerates missing relationship schema

**Severity: High during migration; runtime exploitability depends on the startup schema gate.** `AuthService.login` and `/auth/me` catch PostgreSQL missing-relation/column errors for Store Hub relationship lookup and continue through legacy portal role handling. Auth middleware also treats missing Store Hub relation objects as compatible and proceeds; a Buyer-role token without a Store Hub claim can therefore lack the relationship-based exclusion signal on that path. Store Hub readiness protects Store Hub feature routes, not Buyer Website routes. The verify-only startup boundary may prevent serving against an incomplete production schema, but it does not remove the legacy code-path dependency. The target must classify `store_hub` explicitly, preserve fail-closed Buyer denial for Store Hub accounts, and verify migration ordering/error behavior before enabling the transition cohort.

### F-14 — Legacy seller writers can overwrite the new Store Hub global role

**Severity: High.** Seller activation/onboarding and invitation-promotion repositories write `users.role='seller'` (including generic onboarding updates that accept a role value). These are separate from Store Hub workforce redemption. Before introducing `store_hub`, inventory every writer and ensure legacy seller onboarding/invitation flows cannot downgrade or reclassify a Store Hub-only identity; route/middleware boundaries alone do not protect direct service/repository calls or stale concurrent requests.

## 7. Affected Contract and Module Inventory

The following are the primary documents/modules to reconcile in later authorized implementation work. This plan does not claim every current line has been re-audited against the active deployed revision.

### Store Hub and backend

- `schema.sql` and `scripts/migrations/*store_hub*`: global role constraints, business/membership relations, verification state, workforce invitations, uniqueness and audit constraints.
- `backend/src/services/AuthService.cjs`, auth middleware, Store Hub access middleware, session/JWT serialization, login/registration/OTP/OAuth/recovery paths.
- Store Hub registration, workforce invitation redemption, business verification, payout, and Manager recovery routes/controllers/services/repositories.
- `src/utils/authSession.js`, Store Hub login/role routing/layout, Buyer Website guards and user-facing role consumers.
- Store Hub readiness contracts and `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`.
- `Delivery/Store_Hub_and_Workforce_Architecture_Revision.md`, `Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`, `Delivery/Store_Hub_Alpha_Feature_Readiness_Contract_Plan.md`, `Delivery/Store_Hub_Alpha_Payout_Workflow_UI_Report.md`, Stage 6 runbook and release-control definition.

### Admin Electron and authorization

- `docs/Job_2.6.1_Admin_Authorization_Model.md`, `docs/TrustNest_Admin_Module_Role_Architecture.md`, Job 2.6.2 corrected plan and Gate 0/Gate 1 records, Job 2.7 governance implementation report.
- Admin canonical policy, backend Admin route guards/controllers/services, Store Hub API permission bridge, and audit events.
- Electron `AdminShell`, Seller Management, Users, Payments, Admin Team/assignment UI, IPC contracts, preload/API client, and typed DTOs.
- Team/module policy for Merchant & Catalog, Finance & Escrow, Trust, Safety & Resolution, Fulfillment & Logistics; no separate Customer Support team is currently specified.

### Static implementation inventory completed 2026-10-10

- `schema.sql:31-32` constrains `users.role` to `buyer`, `seller`, or `admin`; `store_hub` is not an allowed global role.
- `AuthService.register` normalizes registrations to buyer/seller. The Store Hub registration page currently registers the person through the Buyer identity flow, then business registration creates the business, the active initial `MANAGER` membership, and the registration row in one transaction. That transaction does not change `users.role`.
- New workforce redemption inserts a new account with global `role='seller'` for either invitation account type. Existing-account redemption only creates the relevant Seller/Delivery relationship and leaves the existing global role untouched. This is the direct role inconsistency across creation paths.
- Store Hub login accepts the `store_hub` portal but rejects only Admin role at the portal boundary, then derives usable context from active business relationships. Buyer/Seller login and `/auth/me` paths block identities with Store Hub relationships. This current membership-based fence is useful but does not satisfy the approved explicit global-role contract.
- `AuthService.login`, `/auth/me`, and auth middleware tolerate missing Store Hub relationship schema for legacy compatibility. Because Buyer routes do not use Store Hub feature readiness, role migration and schema startup ordering must prove Buyer denial remains fail-closed for converted accounts.
- Legacy Seller onboarding/invitation writers (`SellerRepository` and `UserRepository`) still set/promote `users.role='seller'`; those paths must be guarded against Store Hub-only accounts as part of the role-writer inventory.
- Frontend `getUserPortal()` maps Store Hub interfaces only when `storeHubContext` is present; otherwise `store_hub` currently falls through to Buyer. Admin Electron Users role choices omit `store_hub`.
- Contract-bearing tests include Store Hub registration, buyer isolation, role routing, guest layout, cross-portal auth, workforce redemption, and Admin Users/API behavior. Existing buyer-isolation/guest-layout fixtures explicitly preserve the old Manager-as-buyer assumption and must be reviewed against the new role contract; auth OTP/OAuth tests also need Store Hub portal coverage.
- Admin backend routes already exist for business registration/document list/detail/review, payout destination review, recovery cases, and Owner recovery-code issuance. The checked Electron renderer has no corresponding Store Hub registration/document, payout review, or Manager-recovery UI workflow. Business review/recovery routes reuse `sellers.review_verification`; payout destination review uses `payments.view` for a mutation.
- Trust/Safety canonical policy currently has dispute and Buyer Support summary permissions, not Store Hub recovery permissions. Platform Governance's canonical policy covers Admin users/assignments/enrollment; no Store Hub business-transfer permission exists. The approved §4.5 policy places narrowly scoped recovery adjudication with both Trust/Safety Team Members and Team Leaders, separate from business-document verification.
- Schema has a one-active-Manager-per-business partial unique index, registration registrant FK, audit references, and separate Seller/Manager versus Delivery Worker membership tables. It does not have a single cross-table unique constraint that guarantees one Store Hub business relationship per user or a composite constraint tying registration registrant to the active Manager. Application guards currently provide those checks.

This is a static code/schema inventory, not a runtime or database-row audit. Git status/revision could not be collected from the populated `D:\TrustNest Project\trust-nest` checkout due access denial.

## 8. Sequenced Resolution Plan and Gates

### Phase 0 — Contract amendment and decision freeze

- Adopt §2-§4 as the shared cross-system role and lifecycle contract.
- **Completed 2026-10-10:** added a dated supersession amendment to `Delivery/Store_Hub_and_Workforce_Architecture_Revision.md` and `Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`. Both now define `store_hub` as the global Store Hub-only account role and retain scoped membership as the authority source.
- Reconcile dependent tests/fixtures and Admin-facing terminology to the amended contract during implementation planning; no code or tests were changed in this documentation pass.
- The agreed model is mutually exclusive: Store Hub-only accounts do not retain Buyer Website access. Any future dual-persona requirement would need a separate multi-role data model and policy decision.
- Add the approved Manager-recovery owner and both-role decision permission to canonical Admin policy; reconcile dependent contracts and tests.

**Exit:** the primary Store Hub role contracts are amended, but Phase 0 remains OPEN until dependent contracts/tests and the approved Manager-recovery permission contract are reconciled into canonical policy; no contradictory normative statement should remain in the active plans.

### Phase 1 — Read-only implementation and data inventory

- Inventory all active role readers/writers, JWT/session claims, login portal selectors, OAuth/OTP/recovery flows, and Admin DTO/filter types.
- Build a read-only account/business/membership classification: buyers with Store Hub registration/invitation history; legacy sellers; Store Hub business applicants; active and duplicate memberships; unverified/rejected/suspended businesses; outstanding invitations; Admin identities; references from products/orders/documents/payouts/audits.
- Record per-row evidence source and unresolved identity links; do not include unnecessary personal data in broad reports.
- Confirm uniqueness/integrity needs and migration compatibility with `release_migration_history` and startup verify-only controls.

**Gate:** no migration cohort until every target business/account has a review disposition and backup/rehearsal/release prerequisites are independently satisfied.

### Phase 2 — Identity and authorization contract implementation

- Extend schema and validation to allow `store_hub`; model legacy `seller` compatibility deliberately rather than deleting it prematurely.
- Update registration and workforce redemption to set `store_hub` atomically with relationship creation; invalidate stale tokens/sessions and preserve account IDs/history.
- Update login, OTP, OAuth, password reset/recovery, `/auth/me`, role inference, route guards, and Buyer Website APIs so `store_hub` has explicit routing and cannot fall through to `buyer` or legacy seller.
- Keep business-scoped Manager/Seller/Delivery authority, one-business binding, pending/verified lifecycle checks, and readiness checks server-side.
- Ensure all non-Store Hub and Admin identity contracts stay separate; no Admin assignment grants Store Hub membership.

**Gate:** allow/deny matrix passes for Buyer, Store Hub Manager/Seller/Delivery Worker, legacy Seller, Admin, unbound Store Hub account, cross-business identity, pending/rejected business, and stale session.

### Phase 3 — Admin permission bridge and review workflows

- Add Merchant & Catalog business/document review queue with separate verify/reject/request-resubmission/suspend transitions, permission checks, evidence visibility rules, reason capture, and audit.
- Keep Seller approval separate and accurately label its account-level effect.
- Add Finance payout destination review queue and a dedicated mutation permission; retain distinct escrow authorization.
- Implement the approved Trust, Safety & Resolution Manager-recovery ownership and both-role decision authority, including evidence intake, membership transfer, session/invitation revocation, and audit.
- Keep Logistics/Admin delivery oversight distinct from Store Hub Delivery Worker execution; do not open execution/evidence gates as a side effect.
- Update Admin users and IPC/API schemas for `store_hub`; role labels and filters must not make it assignable as an Admin identity.

**Gate:** each mutation is denied without its explicit canonical permission and granted only to its approved team/role; UI controls and backend policy agree.

### Phase 4 — Reviewed data migration and compatibility window

- Rehearse additive migration and selected cohort on disposable PostgreSQL from the current authoritative schema/migration set.
- Migrate only identities/businesses with reviewed registration, legal verification, and membership evidence. Preserve existing IDs/history and record source-to-target mapping and operator/reviewer.
- Do not infer Manager from business ownership, seller approval, email domain, creator attribution, or global role alone.
- Compare old/new authorization outcomes and maintain legacy Seller paths only for explicitly unmigrated users during the compatibility window.
- Capture before/after row and authorization evidence; prepare rollback/forward-recovery according to the separate release-control plan.

**Gate:** no hosted/production changes until an independently approved release plan, backup/restore evidence, migration manifest, environment/revision identity, and rollback authority meet their own controls. Local or screenshot evidence is not production proof.

### Phase 5 — Operational verification and legacy retirement

- Verify complete business registration through document review, activation, Manager/Seller onboarding, payout-destination review, support recovery, and Buyer Website denial for Store Hub identities.
- Verify seller approval cannot substitute for business verification; Store Hub role cannot bypass business state; Admin team boundaries hold; cross-business and stale-session requests fail closed.
- Keep Delivery execution/evidence unavailable until contracts are populated, verified, and runtime gates are separately authorized/opened.
- Retire legacy role and Seller paths only after migrated cohort reconciliation, monitoring, support readiness, and rollback window completion.

**Gate:** signed acceptance and evidence for each state machine and consumer; no blanket PASS from schema-only or UI-only evidence.

## 9. Immediate Blockers

**Core identity-boundary implementation increment (2026-10-11):** The Admin Electron Users view now filters and labels global `store_hub` separately and displays only the linked Store Hub business name, scoped role, and relationship status as informational data; Store Hub membership does not create Admin access. The backend user-list DTO and IPC contract carry that relationship projection. Portal selection now sends unrecognized roles to a neutral public route instead of Buyer, and the OAuth Buyer path rejects unrecognized global roles. Authentication middleware returns `503` when the Store Hub relationship lookup fails operationally instead of authorizing from a possibly stale JWT/global role alone. Password and Google OTP sessions bind the challenge to the captured global role and `auth_token_version`; OTP redemption reloads the account and checks that the role, token version, requested portal, and current Store Hub relationship still agree before issuing a session. Legacy Seller onboarding, activation, and invitation-promotion writes now refuse Store Hub roles or any Store Hub membership, and successful global-role changes increment the auth token version so prior sessions are invalidated. These changes address the highest-risk global-role/relationship confusion, stale-OTP portal mismatch, and cross-flow role overwrite. They do not complete the full auth-path matrix, business verification/recovery/payout Admin workflows, reviewed identity migration, hosted parity, or runtime readiness; the remaining blockers below still apply where not explicitly superseded by this increment. No case decision or account transition was applied to any account.

1. **Dependent role consumers remain unreconciled.** Admin Users filtering/DTO/IPC support, identified portal fallbacks, and the current legacy Seller onboarding/invitation role writers have been updated. The full auth path matrix, tests/fixtures, remaining role consumers, and historical plans have not yet been reconciled. Some legacy auth guards intentionally support pre-Store-Hub schemas; their compatibility behavior still needs to be proven against the migration/startup sequence. The database/startup sequence and every remaining role writer remain part of the fail-closed proof.
2. **Legacy-business reconciliation is one linked package:** Owner mapping, Manager designation/provisioning, legacy Seller identity/access disposition, and historical commerce attribution must be reconciled together; no partial result closes the business migration. Existing eligible businesses are in migration scope; permanent legacy Seller operation is not the target. The selected Owner intake design is an accountless Existing Business Transition Request through the public Store Hub Owner application with Admin evidence review; this is not implemented. Any account-role/access mutation remains subject to Phase C case-review and authorization gates, and the legacy Seller login is not Owner access. **Source conflict remains:** current schema/repository behavior may preserve legacy Seller operations through `seller_account_id` and an active `LEGACY/OWNER` relationship after a Store Hub Manager is provisioned. The business-level capability cutoff must occur at the authorized per-business cutover. Exact-match, evidence, Admin review, audit, correction, and security contracts are in the [Store Hub Account Migration and Release Plan](Delivery/Store_Hub_Account_Migration_and_Release_Plan.md); data migration execution and Phase C adjudication remain unauthorized.
3. **No read-only account/business/membership join has been performed for the screenshot identities.** The screenshots show `jeffrey_autentico@sjp2cd.edu.ph` as `buyer` and Inuzawa as `seller` in the pictured database view, and show a seller row with `can sell: approved` while Store Hub reports pending verification. They do not prove the relationship between Jeffrey and a specific business or the current deployed revision.
4. **Electron business-document review is not complete as an end-to-end workflow.** Seller Management approval is not sufficient evidence of legal business verification.
5. **Finance payout review uses an overly broad view permission and lacks the matching Electron queue.** Fix requires explicit canonical action permission, route enforcement, UI, and audit.
6. **Manager-recovery ownership and both-role decision authority are approved but not implemented.** Both Trust/Safety Team Members and Team Leaders must receive the dedicated `storehub.manager_recovery.view` and `storehub.manager_recovery.decide` permissions with case/business scope, reason capture, and audit attribution. No recovery transfer mutation should be enabled under the current `sellers.review_verification` permission until canonical policy, backend enforcement, Electron workflow, and audit controls implement the approved contract.
7. **Delivery execution and evidence remain blocked/UNKNOWN.** Do not activate worker operations while readiness groups/gates remain incomplete.
8. **Hosted rollout remains governed by separate release controls.** This planning reconciliation does not authorize any production query, data change, migration, or deployment.

## 10. Additional Evidence Required Before Implementation

The listed planning files establish intended behavior but cannot establish all current runtime/data facts. Before Phases 1-4, collect:

- Current active source, `schema.sql`, every active migration, migration ledger contract, and startup release-control configuration from the checkout/revision intended for implementation.
- Current route/controller/service/repository and permission-policy code for Store Hub registration, workforce, business verification/documents, payout, recovery, Admin seller approval, Admin users, and Electron IPC/API calls.
- Read-only schema definitions and a restricted account/business/membership join for the affected identities, including creator/inviter/registrant references and membership history. Use an approved disposable copy for rehearsal; do not infer this join from screenshots.
- Auth path inventory covering password, OTP, Google/OAuth, reset/recovery, session refresh, logout/revocation, Buyer Website guards, and Admin Electron identity extraction.
- Canonical Admin permission policy and assignment state for the actual Merchant, Finance, Trust/Safety, Logistics, and Platform Governance cohorts.
- Evidence-access/storage contract for submitted business documents, retention, audit trail, and rejection/resubmission lifecycle.
- Implementable Manager-recovery policy details: reviewer separation, evidence standard, escalation, and transfer/revocation controls. Ownership by Trust, Safety & Resolution and decision authority for both Team Members and Team Leaders are approved.
- Current Delivery readiness contract and runtime-gate state before any execution workflow is considered.

Hosted identity/schema status must be labeled UNKNOWN unless freshly verified through an explicitly authorized read-only operation. No hosted verification was performed as part of this document.

### Existing account relationship inventory status

The schema and service code identify the relationships that must be joined, but no account rows were queried. The current execution environment had no `TEST_DATABASE_URL`, no `pg_isready` executable, and no authorized disposable PostgreSQL connection. `DATABASE_URL` was absent from the process environment. Docker availability alone is not proof of a running/approved test database, so no container was started and no database connection attempted. Therefore Jeffrey's exact registrant/Manager/membership link and Inuzawa's business membership remain **UNKNOWN** from this investigation; the screenshots only establish their displayed global roles and seller UI states at capture time.

## 11. Evidence Boundaries and Non-Goals

- The screenshots are user-provided observations, not a complete database or deployed-source audit.
- The reviewed plans/reports are design and historical evidence; status/date-specific claims in them do not prove current runtime state.
- No live Neon, Render, or production query was performed for this reconciliation.
- No source code, schema, migration, data, tests, release gate, or hosted setting was changed.
- This plan does not grant implementation or deployment authorization, open any Store Hub runtime gate, or unpause any separate Stage 6 workstream.

## 12. Primary Source Documents Reviewed

- `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md`
- `Job_2.6.2_Gate_0_Preflight_Baseline_and_Verification_Report.md`
- `Job_2.6.2_Gate_1_Baseline_Repin_and_Entry_Record.md`
- `Job_2.6.2_Preflight_Inventory_Items_3-4_Reconciliation_and_Gate_Readiness_Assessment.md`
- `Job_2.6.2_Reconciliation_Chat_History_2026-10-07.md`
- `docs/TrustNest_Admin_Module_Role_Architecture.md`
- `docs/Job_2.6.1_Admin_Authorization_Model.md`
- `docs/Job_2.7_Admin_Team_and_Administrative_Governance_Implementation_Report.md`
- `Delivery/Store_Hub_and_Workforce_Architecture_Revision.md`
- `Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`
- `Delivery/Store_Hub_Account_Migration_and_Release_Plan.md`
- `Delivery/Store_Hub_Account_Transition_Read_Only_Inventory_Specification.md`
- `Delivery/Store_Hub_Alpha_Feature_Readiness_Contract_Plan.md`
- `Delivery/Store_Hub_Alpha_Payout_Workflow_UI_Report.md`
- `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`
- `Delivery/Store_Hub_Stage_6_S6-03_Release_Control_Definition.md`
- `Delivery/Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md`

