# Store Hub and Delivery Workforce — Revised Technical Implementation Plan

**Date:** 2026-09-27 (Asia/Manila)  
**Status:** User-approved technical plan; implementation authorization was separately granted and progress is recorded in §10 and §12.  

## Amendment — 2026-10-11 Owner/Manager provisioning and Employee ID clarification

Apply the 2026-10-11 clarification in [Store Hub and Business Workforce Architecture Revision](Store_Hub_and_Workforce_Architecture_Revision.md): the legal Owner is external to TrustNest's operating accounts, is captured for Admin review, and submits the designated Manager employee's information to Admin; Admin creates/manages the Manager account; Managers provision and control Seller/Delivery accounts.

To eliminate internal ambiguity, the legacy-account reconciliation model is separated into **three independent decisions**:
1. **Decision 1 — Mapping Legacy Seller Registrant to the Legal Owner Record (Metadata Migration):** A historical legacy Seller registrant maps to the business's legal **Owner** record in database metadata (`businesses.legacy_source_user_id`, `store_hub_business_registrations`), **not** to the operational Manager account. The Owner has **no Store Hub operating account** (no Manager, Seller, or Delivery interface). This mapping is strictly a **one-time data migration rule**, not a live, automatic role-conversion rule.
2. **Decision 2 — Legacy Seller Account Role and Login Access Handling (Separate Gate):** Mapping a legacy Seller to the legal Owner record does **not** alter that individual's user account (`users.role = 'seller'`) or login access. Any change to that person's user account role or login access is a separate decision governed strictly by existing case-review and authorization gates (Phase C readiness, authorization, primary decision, single senior appeal). **The legacy Seller login must NEVER be treated as Owner access.** Legacy Seller credentials confer no Store Hub access, no Admin access, and no authority to submit Manager information or approve business modifications.
3. **Decision 3 — Provisioning the Designated Manager Account & The Unresolved Intake Channel:** The legal Owner supplies the designated Manager employee's information to TrustNest Admin. Admin (**Store Hub & Account Operations**) provisions the Manager account by issuing an expiring, single-use setup code with a unique Store Hub Employee ID (`SH-XXXXXXXXX`). The designated Manager redeems the code and receives global `users.role = 'store_hub'` and the sole active `MANAGER` relationship.
   - **CRITICAL OPEN BLOCKER:** Repository documentation does **not** establish how an external Owner with no TrustNest operating account submits designated Manager information to Admin for a historical business. There is no documented, approved intake method or submission channel. This submission mechanism is recorded as **`UNRESOLVED`**; it cannot be invented, and the legacy Seller login must not be repurposed as Owner access.

The earlier plan language that the registrant becomes the initial Manager and the transition amendment that forbids this one-time legacy Seller-to-Owner mapping are superseded for these decisions.

All Store Hub account types use a distinct Store Hub Employee ID for sign-in; email is contact/recovery data. Exactly one business workforce role is assigned per employee account. `business_id` remains the authorization/tenant boundary and `seller_id` remains attribution where required. Admin business review must expose the recorded Owner identity and contact details. This amendment records the target contract; current implementation gaps below remain open until their corresponding flows are implemented and verified. It does not authorize production migration, hosted changes, case review, or release.

**Implementation reconciliation — 2026-10-11 (local source; schema/runtime not applied or verified):** The current source now includes an unauthenticated legal-Owner application intake with private document uploads and Owner-email verification, captures the Owner-designated Manager, exposes the Owner/business evidence to Admin review, and adds an Admin action to issue a one-time Manager setup code with a Store Hub Employee ID after business and Owner-email verification. Manager account creation and its `MANAGER` business relationship occur atomically when the designated employee redeems that code. The Manager workforce form records the employee name, role, generated Employee ID, and contact email/phone before the employee sets their own password. Employee ID sign-in and Manager workforce activation, suspension, and revocation controls are present in source. This is implementation evidence only: the new schema migrations have not been applied, the flows have not been runtime-verified, Admin-wide Buyer/Manager lifecycle parity remains incomplete, the one-time legacy Seller-to-Owner mapping has not been implemented or run as a data migration, and the intake channel for legacy Owners with no operating account remains **UNRESOLVED / BLOCKED**. Keep those items open as primary Admin/Store Hub conflicts. Do not migrate existing accounts or change hosted/production state through this implementation step.

## Amendment — 2026-10-10 account-role decision

This amendment supersedes the global account-role assumptions in this technical plan that preserve `buyer` for Store Hub registrants or describe Store Hub workforce only through global `seller`. Store Hub-only accounts use `users.role = 'store_hub'`; `buyer` is for Buyer Website shoppers; `admin` remains the separate Electron Admin identity. `MANAGER`, `SELLER`, and `DELIVERY_WORKER` remain business-scoped relationships. The server must require the appropriate active relationship, business state, and action permission; the global role alone is not Store Hub authorization.

On successful business registration or workforce invitation redemption, establish the Store Hub global role and applicable business relationship atomically, preserve account identity/history, and invalidate stale portal claims/sessions. Store Hub-only accounts do not retain Buyer Website access. Existing Buyer/legacy Seller records are not bulk-converted; ambiguous or conflicting memberships require reviewed disposition. Keep legacy Seller behavior only for explicitly unmigrated records under a compatibility policy. This amendment does not authorize code/schema/data changes, hosted rollout, or runtime-gate changes. It does not alter the common login, sole-Manager invariant, legal verification lifecycle, payout/escrow boundary, or closed Delivery gates.
**Roadmap:** The frozen Delivery Master Job Roadmap remains unchanged. No job is added, renumbered, reopened, or moved. Runtime gates remain CLOSED.  
**Related decision record:** [Store Hub and Business Workforce Architecture Revision](Store_Hub_and_Workforce_Architecture_Revision.md)

**Current execution boundary (2026-10-01):** Store Hub development proceeds as Alpha work using local or currently available no-cost resources. Do not make paid subscriptions or plan-restricted provider features prerequisites for local development. Subscription-dependent hosted rollout/recovery work remains on hold where noted in §10; production readiness remains BLOCKED. This boundary changes execution sequencing only: it does not change the approved architecture, stage acceptance criteria, frozen roadmap, or runtime-gate states.

## 1. Purpose and approval boundary

This plan translates the user's Store Hub and workforce decisions into an implementable sequence, server-side contracts, data constraints, migration approach, and acceptance criteria. It replaces the previous Seller Employee / Delivery Worker implementation assumptions for future planning. Existing implementation and historical Job 2.11 results are not evidence that this revised design has been implemented or verified.

The role and lifecycle decisions in the related revision record are user-confirmed. Sections marked **Recommended default — approval required** settle technical details that have not yet been explicitly decided. They are recommendations for approval, not silently adopted policy.

The plan itself did not authorize implementation. The user approved the plan and separately authorized implementation on 2026-09-27. Stage changes and their evidence are recorded under the corresponding stages below. Delivery functionality governed by the frozen roadmap remains subject to its existing job sequence and closed runtime gates.

## 2. Confirmed target decisions

| Area | Target |
|---|---|
| Business portal | The existing Seller Portal becomes **Store Hub** in product language and navigation. |
| Initial Manager | The verified identity of the person submitting shop registration is bound to the business as its one initial Manager when registration succeeds. No later access request is required. |
| Manager count | Exactly one active Manager per business. A Manager cannot create another Manager. |
| Manager actions | Create/provision Seller and Delivery Worker accounts; perform approved business administration and account recovery actions. Account setup may happen during legal verification review. |
| Verification gate | Selling and delivery operations are unavailable until the business is legally verified. Pending verification does not grant operational access. |
| Seller actions | Sellers perform approved day-to-day shop work, assign/reassign delivery tasks, and have access to payout functions. Sellers do not execute deliveries. |
| Delivery Worker | A business-scoped worker identity signs in through the common Store Hub login and is routed to the Delivery interface. The worker executes only work assigned to them. A decline includes a required reason and contact information and makes the work available to other workers through Seller reassignment. |
| Credentials | Manager-issued setup is a single-use setup code/link. The recipient establishes their own durable password. The Manager never sees or sets a worker's durable password. |
| Owner | Legal ownership is recorded for verification and recovery. Ownership alone does not grant daily Store Hub access. |
| Recovery | Manager recovery starts with TrustNest Administration and business-relationship proof. The legal Owner can use a business recovery code as the alternate authorization path. If the code is lost, the Owner proves legal ownership to TrustNest Administration. |
| Escrow | Escrow review and movement of held funds remain within authorized TrustNest Finance/Admin workflows. Store Hub receives no escrow control authority. |

## 3. Recommended defaults requiring approval

These defaults close the remaining technical and operational decisions for this plan. The user should approve or amend them before implementation authorization.

### 3.1 Seller module permissions

Recommended default: Sellers may use the operational areas needed to run the shop: dashboard, products/catalog, orders, customers, messages, and business analytics. They may assign/reassign existing governed delivery work to active Delivery Workers in their same business. Sellers cannot create or disable accounts, change legal/business settings, alter verification data, manage recovery, or enter escrow controls.

For payouts, **Seller access** should mean view payout readiness, payout status, and business payout history; Sellers may submit a payout-destination change request but cannot replace the verified destination or initiate a cash transfer. The Manager reviews/submits destination changes. Any actual payout execution remains subject to current provider and finance controls. This keeps the user's requested Seller payout access while separating sensitive account control from routine shop work.

The Seller's exact catalog/order permissions follow the existing product business rules unless a later Store Hub policy explicitly changes them. Day-to-day Seller authority does not grant unrestricted order-state authority; all existing Order State Service ownership and Application Transition Boundary rules remain in force.

### 3.2 Common login and role-specific interface

Confirmed portal model: All Manager, Seller, and Delivery Worker accounts use one Store Hub login portal. After successful authentication, the server resolves the account's active business relationship and routes it to the matching interface: Manager, Seller, or Delivery. These are distinct interfaces within Store Hub. A Manager cannot open Seller or Delivery features; a Seller cannot open Manager or Delivery features; and a Delivery Worker cannot open Seller or Manager features. They do not receive separate login portals.

Confirmed workforce flow: Employees do not self-register through Store Hub. The existing public Seller registration entry is to become the **Business Shop Registration** path: the verified registrant submits the shop registration and is bound as its initial Manager. The Manager creates Seller and Delivery Worker accounts from the Manager interface. Each account is bound to that one business and one relationship type during provisioning/redemption. After login, Store Hub automatically recognizes that binding and routes to the matching interface; there is no business or role chooser. If an identity is already bound to a different Store Hub business, reject the new binding and require a reviewed account-resolution process rather than offering a chooser or silently adding another shop.

Recommended identity default: Reuse the existing TrustNest identity (`users`) when the invited person already has an account that is not bound to a different Store Hub business; otherwise create a pending identity through the Manager-issued setup flow. The recipient proves control of the bound email and sets their own password using the single-use setup link/code. The client cannot switch roles or businesses by editing a URL, request body, or local state. The server checks the single business relationship, business, and action on every protected request. Use the existing secure Store Hub authentication/session mechanism; separate role interfaces do not require separate login systems or token audiences.

Use verified email as the canonical login/recovery identifier. A setup invitation is bound to the normalized email and intended business/relationship. Do not create duplicate users simply because a person receives multiple invitations. If an invited email already belongs to a TrustNest identity, prove control of that identity and reuse it only when its account/business state is eligible under the reviewed compatibility policy and it has no existing Store Hub business binding. If it is already bound to another Store Hub business, reject the new binding and require reviewed account resolution; do not silently add a second business or present a business chooser. Preserve the existing user ID, password, and history. Under the 2026-10-10 account-role decision, atomically transition an eligible Store Hub-only registrant or invited identity to global `users.role = 'store_hub'` together with creation of the applicable initial Manager or workforce relationship and registration/invitation consumption. Invalidate pre-transition sessions and stale portal claims. If any step fails, roll back the full transition. Buyer Website access is not retained for Store Hub-only accounts. Existing Buyer and legacy Seller identities are not automatically transitioned; ambiguous legacy business bindings remain blocked for reviewed disposition. This supersedes the earlier recommendation not to change the global identity during invitation redemption, but does not authorize implementation or data migration.

### 3.2.1 Account-transition and legacy-compatibility contract — approved review procedure

This section operationalizes the 2026-10-10 target without authorizing account changes. Apply these dispositions in a future read-only inventory and review; never infer a transition from a role label, email domain, business name, seller approval, legacy `OWNER`/`MANAGER`/`STAFF` label, or `businesses.seller_account_id` alone.

| Account cohort | Default disposition | Required handling |
|---|---|---|
| New identity created by Store Hub business registration | `ELIGIBLE_AT_CREATION` | In one transaction create the user as `store_hub`, create the sole initial `MANAGER` relationship tied to the registration, and finalize the registration. On failure, roll back all three. |
| New workforce identity created by a Manager-issued invitation | `ELIGIBLE_AT_CREATION` | In one transaction create the user as `store_hub`, create the invited `SELLER` or `DELIVERY_WORKER` relationship, and consume the matching invitation. |
| Existing `store_hub` identity with no active/conflicting business relationship | `REVIEWED_INVITATION_REQUIRED` | Prove control of the existing identity and verify account status, invitation recipient, business eligibility, and relationship uniqueness. Preserve user ID, password, and history; atomically add only the invited relationship and consume the invitation. |
| Existing `buyer` or legacy `seller` identity | `REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION` | Keep the current role and access unchanged until an authorized, case-specific decision is recorded. Do not redeem a Store Hub invitation by silently converting the account. A future approved transition must explicitly end Buyer Website/legacy Seller access, preserve the user ID and history, and satisfy the full atomic transition and session-revocation contract. |
| Existing `admin` identity, deleted/locked identity, multiple Store Hub bindings, conflicting legacy membership, or identity/business evidence mismatch | `BLOCKED_CONFLICT` | Do not attach, convert, or route the account. Refer for separately governed resolution; preserve existing records and access pending the decision unless an existing security suspension policy requires otherwise. |
| No reliable identity/business binding evidence | `UNRESOLVED` | Do not propose a target relationship. Retain the legacy state or quarantine from new Store Hub operations under an approved policy; record the missing evidence. |

The review outcome for an existing Buyer/legacy Seller must be one of `KEEP_LEGACY`, `APPROVE_STORE_HUB_TRANSITION`, or `REJECT_TRANSITION`. The user approved this review policy on 2026-10-10:

1. **Initial decision:** A TrustNest Admin reviewer with business-verification authority decides the case. The requester, the invited Manager, and the person whose account would change must not approve that case.
2. **Evidence:** Reviewers require proof that the person controls the account and records tying that person to the specific business and proposed relationship. For a Manager transition, review the business registration and verified legal-owner/authorized-representative evidence supporting the registrant's Manager relationship. For a Seller or Delivery Worker transition, require a valid Manager-issued invitation and proof that the invitee controls its bound contact channel. Existing role labels, email domains, seller approval, or business names alone are insufficient.
3. **Decision record:** Record account and business references, evidence reviewed, proposed relationship, decision and rationale, reviewer identity and time. Keep the record access-controlled. Do not include credentials, setup tokens, or unnecessary contact data.
4. **Appeal and escalation:** Permit one appeal to a different, more senior reviewer with new or corrected evidence. If evidence conflicts, business ownership is disputed, or reviewers disagree, leave the account unchanged and escalate to the designated senior business-verification authority. No transition occurs while review or appeal is pending.
5. **Approved transition:** Preserve the user ID, password, and history; atomically change the global role and create the approved business relationship; end Buyer Website/legacy Seller access; revoke pre-transition sessions and stale claims; and record the result. A failure rolls back the complete transition. The person cannot approve their own transition.

`APPROVE_STORE_HUB_TRANSITION` is available only after these checks pass and the account explicitly acknowledges that it will no longer use Buyer Website or legacy Seller access. A reviewer must also confirm that no conflicting Store Hub or legacy business binding exists. A transition review decision does not itself authorize implementation or data migration.

Every reviewed case must retain a private, access-controlled record containing a stable account/business reference, source evidence references, observed current role and relationships, proposed disposition, decision and rationale, reviewer identity/time, resulting role/relationship if later applied, and session invalidation evidence. General reports should use aggregates or pseudonymous identifiers; do not place raw credentials, setup tokens, or unnecessary contact data in the report. A review record is not itself authorization to mutate the account.

The future inventory is read-only and must distinguish `ELIGIBLE_AT_CREATION`, `REVIEWED_INVITATION_REQUIRED`, `REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION`, `BLOCKED_CONFLICT`, and `UNRESOLVED`; report counts and reason codes, with evidence references for restricted review. Extend the existing [`Store Hub legacy migration preflight`](Store_Hub_Legacy_Migration_Preflight.sql) only after a separately authorized planning/code task confirms the required account-level schema and evidence sources. Run any eventual inventory only against an explicitly disposable or separately authorized review database; hosted/production status remains unknown unless separately authorized and verified. The implementation-ready inventory contract is in [Store Hub Account Transition — Read-Only Inventory Specification](Store_Hub_Account_Transition_Read_Only_Inventory_Specification.md). The subsequent planning gates for account migration and release are in [Store Hub Account Migration and Release Plan](Store_Hub_Account_Migration_and_Release_Plan.md). No inventory was run in this step.

### 3.3 Business verification and rejection

Recommended default: A business has explicit `PENDING`, `VERIFIED`, `REJECTED`, and `SUSPENDED` eligibility states for operational use. Manager account setup is allowed while `PENDING`; Seller and Delivery Worker accounts may be invited or prepared but cannot perform operational API mutations until the business is `VERIFIED`. On `REJECTED` or `SUSPENDED`, all operational Store Hub and Delivery access is denied; pending invitations are revoked; existing identities and audit history are retained. Re-submission and appeal are governed by the existing business-verification process, not by employee accounts.

### 3.4 Sole Manager recovery controls

Recommended default: A recovery code is high entropy, shown only when first issued or rotated, stored only as a cryptographic hash, bound to one business and the Manager-recovery purpose, rate-limited, and single-use. The code authorizes a recovery case/Manager transfer; it is never a password or direct login credential. TrustNest Administration verifies the request, records evidence and decision, performs an atomic transfer preserving one active Manager, revokes prior Manager sessions and pending setup tokens where applicable, and requires code rotation. A lost code requires Owner identity/legal-business proof and administrative approval. No self-service path can create a second active Manager.

### 3.5 Existing-business migration

Recommended default: No automatic conversion of legacy OWNER/MANAGER/STAFF data. Under the 2026-10-11 amendment and the three-decision reconciliation model:
1. A historical legacy Seller registrant maps to the business's legal **Owner** record in database metadata (one-time data migration), **not** to the operational Manager account. The Owner has no Store Hub operating account.
2. The legacy Seller individual's user account role (`users.role = 'seller'`) and login access remain unchanged, subject to separate Phase C case-review and authorization gates; the legacy Seller login is never treated as Owner access.
3. The designated Manager account is provisioned by Admin (Store Hub & Account Operations) issuing a distinct Store Hub Employee ID setup code upon authorized submission of Manager details by the Owner.
4. **Intake channel blocker:** The submission channel and intake method for how an external Owner with no TrustNest operating account submits designated Manager information to Admin is **UNRESOLVED**; no unapproved channel may be invented, and legacy Seller login must not be treated as Owner access.

Ambiguous, conflicting, or unsupported businesses remain on the legacy path or are quarantined from Store Hub until a reviewed resolution is recorded. No legacy user is made Manager merely because they have the old `OWNER` or `MANAGER` label. Detailed execution and gating are governed by [Store Hub Account Migration and Release Plan](Store_Hub_Account_Migration_and_Release_Plan.md).

### 3.6 Store Hub path and role routing

Confirmed: Manager, Seller, and Delivery Worker all start at the common Store Hub login. After authentication, route each account to its one pre-bound role interface. The public Seller registration entry becomes Business Shop Registration for the registrant/initial Manager; employee accounts are created only by the Manager's workforce setup flow. Recommended default: Keep the current deployment origin initially and use role-specific internal routes/layouts; a new subdomain is not required. The application must prevent cross-role interface and API access through server authorization, not route hiding alone.

### 3.7 Business data and payout ownership contract

**Approved direction (2026-09-27):** The Store Hub `business_id` resolved from the authenticated person's active relationship is the canonical tenant scope and owner key for Store Hub business operations. The account's user ID identifies the acting employee for authorization and audit; it does not select which business catalog, orders, customers, analytics, delivery-management records, or payout records the employee can access. No request body, URL parameter, global role, email domain, or client-selected context may override the server-resolved `business_id`.

1. **Seller business records and provenance:** Store Hub Seller reads and writes are scoped by the active `business_id`. `products.business_id` is nullable for compatibility and required for every `STORE_HUB_BUSINESS` product; it is bound from `req.storeHubContext` on the server. `product_origin` distinguishes `STORE_HUB_BUSINESS`, `LEGACY_SELLER`, and `UNRESOLVED`. Existing rows are initialized as `UNRESOLVED`; absence of a business ID is not proof of legacy ownership. New legacy creates explicitly use `LEGACY_SELLER`. Product origin and business ownership are immutable after creation. Keep `products.seller_id` values intact for legacy/marketplace attribution; never use that column alone to authorize a Store Hub business query or rewrite it to a Manager account. Record the acting Seller separately in Store Hub audit metadata. Orders, customer summaries, reviews, analytics, and delivery-management projections use the same business scope where their source records support it.
2. **Order-item snapshot:** At checkout, copy the locked product's authoritative business ID into the existing immutable `order_items.business_id`. Reject checkout if the product has no provable business identity or its business is ineligible. Never accept client-supplied business identity. Do not backfill old `order_items.business_id` from current membership or current product ownership; historical rows without authoritative proof remain unresolved and unavailable to Store Hub delivery flows.
3. **Legacy product compatibility:** Only products explicitly marked `LEGACY_SELLER` use the existing legacy identity path, and then only where the active legacy contract proves exactly one business from the locked product's seller account. Existing/unclassified rows remain `UNRESOLVED`; ambiguous or unsupported rows are not guessed or silently attached. Store Hub APIs do not expose unresolved rows as business-owned data until a separately audited, evidence-backed mapping is approved.
4. **Business payout aggregate:** A payout destination, its review status/version history, payout-change requests, and payout-status history belong to `business_id`, not an individual Manager or Seller user. Preserve `seller_payout_accounts` and legacy seller onboarding behavior for legacy accounts; do not overload its required `seller_id` to represent a Store Hub business or employee.
5. **Payout roles:** Manager and Seller may read business payout readiness/status/history through masked DTOs. A Seller may submit a change request containing intent and a bounded reason, but cannot submit or replace destination credentials. The Manager reviews requests and submits a new business destination. A verified destination is not edited in place: a replacement is a new version that remains pending until the existing TrustNest Admin/Finance verification authority approves it. Only the Manager can submit/change a destination; only authorized Admin/Finance reviewers can verify/reject it; no Store Hub role can release, refund, freeze, adjust, or otherwise control escrow.
6. **Payout security:** Encrypt destination identifiers at rest, retain only the last four digits for masked projections, never return or log plaintext credentials, and audit request/submission/review/activation events with business, actor, target version, reason, and request ID but no secret. Existing provider transfer mechanics remain unchanged and are not enabled by this Stage 4 contract.
7. **API surface target:** `GET /api/store-hub/payout` is available to that business's Manager and Sellers and returns readiness, current masked destination, review state, and permitted history. `POST /api/store-hub/payout-change-requests` is Seller-only and records a request without destination credentials. Manager-only endpoints list/review requests and submit a new destination version. Admin review is business-targeted under existing Finance/Admin module and permission checks. Every endpoint obtains `business_id` from the server-resolved relationship.

**Delivery reconciliation prerequisite:** The technical source split is recorded in [`Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`](Job_2.11_Store_Hub_Business_Identity_Reconciliation.md): Store Hub products use server-bound product provenance and `business_id`; only explicitly classified eligible legacy products use the exact-one `products.seller_id → businesses.seller_account_id` fallback. Both paths snapshot into immutable `order_items.business_id`; historical unproven rows remain unresolved. The scoped Job 2.11 identity reconciliation passed independent verification after correction. Checkout now implements and locally verifies both paths. Its financial recipient integration remains blocked: the existing escrow path uses `order_items.seller_id` (the acting Store Hub Seller employee) rather than the business identity snapshot, while payout destinations are business-keyed. Resolve that financial ownership contract before Stage 4 closure or any Store Hub financial rollout. The frozen roadmap and all other Job 2.10 decisions remain unchanged; runtime gates remain CLOSED.

## 4. Authority model

### 4.1 Business-scoped relationships

The global `users.role = 'store_hub'` identifies the Store Hub-only account/portal boundary; it is not business authorization. An active `MANAGER`, `SELLER`, or `DELIVERY_WORKER` relationship scoped to one business, that business's current lifecycle eligibility, and the action policy together authorize Store Hub operations. The common Store Hub login authenticates identity; the server then resolves the single eligible relationship, routes to its matching interface, and checks relationship, business state, and action on every protected request. A user cannot gain another role or business by requesting a different interface URL. `buyer` remains for Buyer Website shoppers, while `admin` remains the separate Admin Electron identity. Legacy Seller behavior is compatibility-only for explicitly unmigrated records under an approved policy; it does not establish Store Hub access.

Target relationship types:

| Relationship | Count | Store Hub interface | Authority |
|---|---:|---|---|
| `MANAGER` | Exactly one active per business | Manager interface | Account provisioning, business-level administration, approved payout-destination administration, Manager recovery handling. Does not enter Seller or Delivery interfaces, execute delivery, or assign delivery tasks under the confirmed policy. |
| `SELLER` | Zero or more active per business | Seller interface | Day-to-day shop operations, Seller payout view/request scope, assignment/reassignment of existing delivery tasks. Cannot enter Manager or Delivery interfaces, administer accounts, or execute delivery. |
| `DELIVERY_WORKER` | Zero or more active per business | Delivery interface | See and respond to own assignments and execute assigned work under Delivery policy and gates. Cannot enter Seller or Manager interfaces. |
| Legal `OWNER` | As established by legal verification | No Store Hub interface from ownership alone | Supply legal proof and recovery authorization/code through governed TrustNest Administration workflow. |

`MANAGER` and `SELLER` are new Store Hub business membership types. They are not aliases for legacy OWNER/MANAGER/STAFF. Delivery Worker remains a separate relationship and authorization predicate.

### 4.2 Server authorization predicates

Implement separate server predicates; do not infer one from another:

1. **Store Hub business actor predicate**: authenticated identity + active Store Hub session + active `MANAGER` or `SELLER` membership for the selected business + business operational status `VERIFIED` for operational actions.
2. **Manager administration predicate**: Store Hub business actor predicate + membership type `MANAGER` + action-specific permission.
3. **Seller operation predicate**: Store Hub business actor predicate + membership type `SELLER` + action-specific permission.
4. **Assigned Delivery Worker execution predicate**: authenticated Store Hub identity + active Delivery Worker relationship + active assignment to that worker + task/business consistency + action- and state-specific policy. The Delivery interface is only the role-specific UI; the backend predicate is the authority. Preserve the established execution predicate scope.
5. **TrustNest Finance/Admin predicate**: existing governed Admin authentication, module, and permission checks for escrow operations.
6. **Recovery predicate**: governed TrustNest Administration case plus verified identity/business evidence, or valid business-bound recovery code followed by required administrative workflow. This never becomes ordinary Store Hub access by itself.

The UI may hide unavailable actions but server enforcement is authoritative. All identifiers from requests are revalidated against the actor's business and relationship; never trust `business_id`, role, assignment, or user IDs supplied by the client without database authorization.

## 5. Data and schema plan

The current `schema.sql` defines `business_memberships.business_role` as `OWNER`, `MANAGER`, or `STAFF`; `seller_invitations` supports `MANAGER`/`STAFF`; and current business and delivery authorization code relies on these values. The plan therefore treats this as a coordinated compatibility migration, not a label-only rename.

### 5.1 Target records and constraints

1. **Business membership**: retain/refactor `business_memberships` as the authoritative Store Hub relationship table, with `MANAGER` and `SELLER` values, active/suspended/revoked lifecycle, inviter/activation timestamps, and audit references. Add an explicit authority-model discriminator (`LEGACY` or `STORE_HUB`); all existing rows remain `LEGACY` by default. Store Hub authorization accepts only rows marked `STORE_HUB`. Preserve history rather than deleting or reinterpreting legacy rows.
2. **One active Manager**: add a database-enforced unique partial index on `business_id` for active `MANAGER` memberships. Manager creation/transfer must be transactional; the system must never temporarily expose two active Managers.
3. **Delivery Worker relationship**: retain or create a distinct Delivery Worker business relationship linked to identity and business. Assignments must reference the worker relationship (or enforce equivalent composite business consistency), not merely a global user ID. No Store Hub role grants execution.
4. **Invitation/setup**: replace or version the current seller invitation flow with invitation/setup records containing business, intended account relationship (`SELLER` or `DELIVERY_WORKER`), normalized recipient, token hash, expiry, status, issuer, redemption identity, and audit fields. A database constraint/transaction must prevent replay or double redemption.
5. **Business eligibility**: use the canonical registered business verification state for the operational gate. Avoid a second independent activation truth unless a reconciliation invariant is enforced.
6. **Recovery**: persist only a hash and metadata for the business recovery code; include code version, expiry/rotation, failed-attempt/rate-limit state, issuance/revocation audit, and recovery case link. Never persist plaintext code.
7. **Audit**: record registration-to-Manager binding, invitations, redemption, activation/suspension, assignment, payout access/change requests, recovery, Manager transfer, and administrative decisions with actor, business, target, timestamp, reason, and correlation/request ID where available.

### 5.2 Migration compatibility rules

- Add the new model and compatibility reads/writes in a staged migration; do not drop or reinterpret legacy constraints before all active consumers are inventoried.
- Identify every `business_role` comparison, invitation role assumption, owner-derived business lookup, Delivery Actor check, and seller-business resolver across backend, web frontend, admin tooling, scripts, seeds, and tests.
- Establish a compatibility adapter or explicitly migrate each consumer before enforcing the new constraint. No indefinite dual authorization where old and new role checks can disagree.
- Backfill only deterministic relationships with recorded evidence. Do not infer Manager from role name, historical membership, email domain, or first row ordering.
- Run a dry-run migration report on a copy/disposable database. Report counts for safely mappable, ambiguous, conflicting, and orphan records. Production apply requires a reviewed mapping artifact and backup/rollback plan.
- Preserve business IDs, order/item ownership, delivery task ownership, payout references, and audit history. Do not rewrite order identity or immutable Delivery business identity as part of role migration.
- Keep the old portal/API operational until the new authorization model is fully deployed and parity checks pass. Then remove deprecated endpoints and constraints in a later, separately reviewed migration step.

## 6. Registration, invitation, and lifecycle contracts

### 6.1 Shop registration to initial Manager

1. Authenticate or verify the registrant's TrustNest identity.
2. Validate registration input and create the business in pending legal-verification state.
3. In the same database transaction, create exactly one active initial `MANAGER` membership bound to that registrant and record the registration event.
4. If either business or Manager creation fails, roll back both; never create an unmanageable business record.
5. Issue a Store Hub session/context only after the transaction succeeds. Pending status permits account setup and verification work only; operation APIs remain denied.
6. Verification decision updates the canonical business status with reviewer, reason, and audit. On approval, business operational access becomes eligible; on rejection/suspension, invitation and operation policy is applied as in §3.3.

### 6.2 Manager provisions Seller or Delivery Worker

1. Manager selects the relationship type, supplies recipient email and minimum required profile/contact fields, and confirms business context.
2. Server verifies Manager membership and business status; account preparation can occur in pending state, but no operational permission is enabled until verification passes.
3. Create a pending invitation with high-entropy token material; store only a cryptographic hash and the bound business/type/email/expiry.
4. Deliver via approved channel or show a one-time code once to the Manager for in-person handoff. Do not return the code again from list/detail APIs or logs.
5. Recipient proves control of the bound email/identity, chooses their own password, and redeems in one transaction. Token is conditionally consumed; membership and identity association are created idempotently.
6. On expiry, cancellation, or rejection of the business, token is invalidated. Reissue creates a new token/version; old tokens remain unusable.
7. Audit issuance, delivery attempt status (without token value), redemption, cancellation, expiry, and duplicate-identity handling.

Declined Delivery assignments must retain the required decline reason and worker contact information per the accepted workflow. The Worker sees the phone recorded on their active business Delivery Worker membership before submitting; the server snapshots that value and does not accept a caller-supplied contact number. Same-business Seller assignment history displays the reason and phone only for declined assignments. If the membership contact is missing, decline fails closed. Delivery Worker access remains assignment-scoped and does not become a workforce-management screen.

## 7. API and service implementation map

The current route layer commonly uses `requireSellerType('business')`, and current services commonly resolve OWNER/MANAGER/STAFF membership. These are not sufficient for the new authority model without scoped predicates and compatibility work.

### 7.1 Planned API groups

| Capability | Planned contract | Required authority |
|---|---|---|
| Initial registration | Business Shop Registration creates the business + initial Manager atomically; no employee self-registration | Verified registrant identity; registration validation |
| Store Hub context | Resolve the account's single business/role relationship and return the matching interface context; no business or role selector | Exactly one active Store Hub workforce binding for caller; relationship and business status revalidated |
| Manager account administration | Create/list/revoke Seller and Delivery Worker invitations; revoke memberships; no Manager creation | Manager predicate; same business; business status policy |
| Setup redemption | Redeem single-use token and establish recipient credentials | Valid token hash, bound recipient identity, one-time conditional consume |
| Seller delivery assignment | Assign/reassign an existing governed delivery task to an eligible worker | Seller predicate; task/business consistency; preserve Delivery assignment service guards |
| Delivery worker work | Through the Delivery interface: list own assignments; accept/decline; start/outcomes/evidence/retry only as specified by approved Delivery contracts | Assigned Delivery Worker execution predicate; runtime gates remain closed where applicable |
| Seller business operations | Products, orders, customers, reviews, messages, analytics, and supported delivery-management records are tenant-scoped to the server-resolved Store Hub business | Seller predicate plus server-derived business ID; actor user ID used for audit, not tenant selection |
| Payout | Business-owned destination and version history; masked Manager/Seller read; Seller change request; Manager submits a replacement; Admin/Finance verifies | Server-resolved business ID; Seller request-only; Manager submission; existing Admin/Finance verification and provider controls |
| Escrow | Existing admin finance APIs only; remove/restrict seller escrow read APIs from Store Hub target | TrustNest Finance/Admin guard; no Store Hub actor |
| Manager recovery | Open recovery request; record verification and decision; transfer/rotate code; revoke sessions | TrustNest Admin recovery authority and documented proof; Owner code cannot login directly |

### 7.2 Service boundaries

- **Business registration service** owns business creation, registrant binding, initial Manager membership, verification transitions, and atomicity.
- **Store Hub Membership service** owns membership lifecycle, active Manager uniqueness, role-scoped business resolution, and invitations.
- **Identity/setup service** owns identity reuse, setup-token hashing/expiry/consumption, credential creation, common Store Hub authentication, and server-resolved role routing/context.
- **Delivery authorization/task services** own worker relationships, assignment checks, execution, retry, evidence, and task-state mutation. Seller assignment calls must not bypass existing task authority.
- **Payout service** owns payout destination data and review request flow; no escrow mutation is routed through it.
- **Store Hub business ownership** uses server-resolved `business_id` for Store Hub tenant queries. Legacy `seller_id` is preserved but cannot substitute for Store Hub tenant authorization. The order-item snapshot and Store Hub product provenance must follow §3.7 and the required Job 2.11 reconciliation.
- **Recovery service** owns proof/evidence references, recovery cases, one-time code validation/rotation, atomic Manager transfer, revocation, and audit.
- **Escrow service** remains in the existing Finance/Admin domain. Store Hub role checks must never be added as substitute escrow authority.

### 7.3 Existing interfaces requiring disposition

- Current `/api/seller/escrow`, seller escrow transaction/settlement/report APIs and `/seller/escrow` UI conflict with the intended no-escrow Store Hub boundary. The revised implementation must remove the Store Hub menu/page access and reject Store Hub principals at the API. Any legacy seller access may only remain during a deliberately bounded compatibility window, with explicit authorization and removal date; recommendation is to deny new Store Hub roles immediately when the new auth model becomes active.
- Existing `/api/seller/*` route middleware cannot remain a blanket permission grant. Replace or wrap it with Store Hub role/action checks route by route; inventory all routes before switching.
- Existing payout onboarding and payout-account flows are seller-account-based and include administrative verification. Reconcile these to business membership scope without changing provider payout mechanics absent separate approval.
- Current delivery retry service operation has no assumption of a new public endpoint. Add only the route specified by the approved Delivery API contract; do not expose internal operation without execution-vs-management authority checks.

## 8. Frontend plan

1. Rename visible Seller Portal language, navigation, page title, and account context to **Store Hub** without broad dashboard redesign. Keep one shared Store Hub login entry for Manager, Seller, and Delivery Worker accounts. Convert the current public Seller registration entry into Business Shop Registration for the registrant/initial Manager; workers cannot self-register.
2. Add Manager-only workforce administration for Seller and Delivery Worker invitations, active relationship status, resend/revoke, and membership removal. Never display a durable password or reusable setup token.
3. Provide role-aware Seller operation screens for the permissions approved in §3.1; hide Manager administration from Sellers and enforce the same restriction server-side.
4. Keep delivery assignment/oversight in the Seller interface for Sellers. Delivery Workers enter through the same Store Hub login and are routed to a distinct Delivery interface with their own assignment queue and execution views only; no Seller/Manager interface access, business-wide task management, or task creation.
5. Keep payout navigation distinct from escrow. Remove Seller escrow page/navigation from Store Hub; escrow remains in the governed Admin finance experience.
6. Make business verification state visible. Pending, rejected, suspended, or review-needed businesses receive clear status explanations and account-setup-only affordances where allowed.
7. Use accessible responsive forms and explicit invitation/recovery states (pending, sent, redeemed, expired, revoked, failed) with safe retry handling.
8. Before touching currently dirty frontend files, re-inventory and preserve all existing user changes; reconcile prior Delivery UI work against this target rather than assuming it matches.

## 9. Security, concurrency, and financial invariants

- Server authorization is authoritative; client role state, hidden routes, business name/email domain, and user-submitted business ID are not proof.
- Exactly one active Manager is enforced by a database uniqueness rule and transactional transfer. Concurrent Manager creation/transfer requests must result in one winner and an auditable conflict for the other.
- Setup token redemption, recovery-code use, and Manager transfer are single-use/fenced operations; stale versions cannot overwrite a newer invitation or code.
- Membership revocation and business suspension take effect on subsequent protected requests and invalidate/revoke related sessions or tokens according to the identity stack.
- Use request idempotency on registration, invitation, redemption, and recovery actions where client retries could duplicate records or consume state incorrectly.
- Protect setup/recovery endpoints with rate limits, generic responses that avoid account enumeration, CSRF/session protections consistent with the app, and audit logs that never contain secrets.
- Store payment and payout identifiers encrypted at rest under existing key-management practices; return masked values only. Sellers cannot see full payout credentials or escrow-held balances unless the approved payout product explicitly requires a safe derived figure.
- Preserve Delivery's closed decisions: one future Delivery-originated completion writer D; buyer QR, escrow, and dispute authority remain separate; Order State Service owns global order semantics; cross-domain transitions use the Application Transition Boundary; one governed task authority `createTaskForObligation()`; unique `(order_id, obligation_key)` with `standard_delivery`; immutable business identity; existing-task lock order Task → active Assignment(s) → Order; idempotency reservation before domain locks with ownership/version fencing; evidence kinds/limits unchanged; all five runtime gates stay CLOSED.

## 10. Staged delivery and acceptance gates

### Stage 0 — Baseline and full consumer inventory

Inventory all membership role checks, registrations, business resolution, `/api/seller/*` routes, payouts, escrow, delivery routes, admin recovery surfaces, and current tests/schema migrations. Record existing dirty work and establish a diff baseline.

**Gate:** No unexplained role consumer remains; old/new authority and compatibility plan reviewed.

**Stage 0 completion record:** [Store Hub Stage 0 Baseline and Consumer Inventory](Store_Hub_Stage_0_Baseline_Inventory.md). Stage 0 is complete; the report identifies legacy role consumers and routes that later stages must replace. Existing dirty Delivery work was preserved.

### Stage 1 — Data model and migration foundation

Add/refactor membership, invitation, worker relationship, recovery, audit, and constraints using expand/backfill/contract migrations. Build a dry-run existing-business mapping report; no guessed mapping.

**Gate:** Disposable PostgreSQL migration and rollback/recovery rehearsal pass; uniqueness, FK, replay, and concurrency behavior proven.

**Stage 1 completion record — PASS:** The Stage 1 data model and migration foundation are implemented in `schema.sql` and `scripts/migrations/20260927_store_hub_workforce_foundation.sql`; the read-only mapping preflight is `Delivery/Store_Hub_Legacy_Migration_Preflight.sql`. The isolated PostgreSQL rehearsal verified legacy `OWNER` preservation as `LEGACY`, migration replay, guarded empty rollback, refusal to roll back populated Store Hub data, re-application recovery, legacy preflight behavior, foreign-key rejection, unique constraints, append-only audit behavior, and a lock-coordinated concurrent attempt to create two active Managers where exactly one succeeded. The relationship resolver also projected the three authorized roles correctly and denied conflicting/revoked relationships. Detailed evidence is recorded in [Store Hub Stage 1 Migration Verification Report](Store_Hub_Stage_1_Migration_Verification_Report.md). Stage 1 is complete for disposable technical verification. No hosted database was accessed or changed; the migration is not automatically applied by server startup, and the fixture preflight is not an actual production business mapping. Hosted mapping review, manual ownership proof, operational backup, and migration execution remain rollout prerequisites. This result does not open runtime access or complete Store Hub production readiness.

### Stage 2 — Registration and Manager lifecycle

Create business + initial Manager atomically; implement verification states, one-Manager administration and recovery; Manager-only account provisioning.

**Gate:** Registration, rollback, simultaneous registration retry, single Manager concurrency, recovery transfer, code loss, session revocation, and audit tests pass.

**Stage 2 completion record — PASS (2026-09-27):** Registration, legal evidence and Owner contact verification, Admin review, both Manager recovery paths, sole-Manager transfer, and user-wide token-version fencing are implemented. Disposable PostgreSQL verification passed migration replay, registration/rollback/idempotent concurrency, active-Manager concurrency, Owner verification and evidence submission, Admin approval, one-time Owner-code recovery, code-loss Admin recovery, audit, transfer uniqueness, and auth middleware rejection of stale token versions. Targeted JS lint/tests, frontend production build, Admin Desktop Python compilation, and `git diff --check` passed. Evidence and rollout boundaries are recorded in [Store Hub Stage 2 Verification Report](Store_Hub_Stage_2_Progress_Report.md). No hosted database or external email/object-storage provider was used; Stage 3 remains unstarted and runtime gates remain CLOSED.

### Stage 3 — Seller/Worker setup and role-specific Store Hub routing

Implement Manager-issued invitation/setup for Seller and Delivery Worker, single-business identity binding, password setup, Manager provisioning APIs, revocation, and pending business restrictions. Do not implement a business or role chooser. Password/OTP common sign-in and initial server-resolved role routing are wired; existing-deployment runtime use still depends on the migration and on authorized Store Hub relationships being provisioned.

**Gate:** Token replay/expiry/wrong email/wrong business, duplicate identity, already-bound identity rejection, revoked invitation, pending/rejected business, role-route isolation, and cross-business denial tests pass.

**Stage 3 completion record — PASS (2026-09-27):** Manager-only Seller and Delivery Worker invitations, one-time hashed setup codes, account setup, authenticated existing-identity redemption, one-business binding, workforce read/revocation, and session-version invalidation are implemented. Public Seller self-registration is redirected to Business Shop Registration in the UI and rejected by the server. The Manager may prepare accounts while the business is pending; Seller and Delivery Worker contexts remain blocked from operations until business verification. Rejection/suspension revokes pending invitations and records audit events. Disposable PostgreSQL verification passed migration replay, Manager authority checks, Seller and Delivery Worker redemption, wrong-email and replay rejection, pending-business role resolution, cross-business binding denial, workforce listing, revocation, audit, rejected-business invitation invalidation, and lower-case email uniqueness. Focused unit and role-routing tests, frontend lint, production build, and `git diff --check` passed. Evidence and limits are recorded in [Store Hub Stage 3 Verification Report](Store_Hub_Stage_3_Verification_Report.md). No hosted database or external provider was accessed; Stage 4 remains unstarted and all runtime gates remain CLOSED.

### Stage 4 — Store Hub authorization and payouts

Complete route-level Manager/Seller permissions for all API groups; reconcile payout scope; ensure no Store Hub escrow path remains. Current implementation already restricts Store Hub Seller routes, Store Hub Delivery execution routes, buyer routes, and legacy escrow/capability routes by the server-resolved relationship.

**Gate:**

- A positive/negative HTTP API matrix proves Manager, Seller, Delivery Worker, unrelated-business, and legacy-account boundaries across every relevant route group. Store Hub business reads/writes take `business_id` only from the server-resolved relationship.
- Seller operational records are shared within the authorized business and isolated across businesses; caller IDs do not determine tenant scope.
- Business-owned payout reads are masked; Sellers can request changes but cannot submit destination credentials; only the Manager can submit a new destination version; only authorized Admin/Finance reviewers can verify/reject it.
- All Store Hub actors are denied escrow read/control APIs; legacy escrow compatibility is limited to accounts with no Store Hub relationship and has explicit retirement criteria.
- The Store Hub product-to-order identity contract is documented in `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md`; independent Job 2.11 verification and actual implementation/database verification remain required before checkout or Delivery uses it. `order_items.business_id` remains server-derived and immutable, and unknown historical ownership remains unresolved.

**Stage 4 initial verification record — BLOCKED (2026-09-28):** This earlier capture preceded checkout implementation and the complete HTTP matrix; its UNKNOWNs and implementation gaps are superseded only by the dated follow-up below. See [Store Hub Stage 4 Verification Report](Store_Hub_Stage_4_Verification_Report.md) for current status.

**Stage 4 follow-up verification record — BLOCKED (2026-09-28):** The scoped Job 2.11 identity reconciliation passed independent verification. Checkout now snapshots locked Store Hub/eligible legacy business identity into immutable `order_items.business_id`, and unresolved, ineligible, or ambiguous inputs roll back before order/stock mutation. The live registered-route HTTP matrix passed Seller, Manager, Delivery Worker, Buyer, legacy escrow, business isolation, and actual Admin Finance assignment checks. Local disposable PostgreSQL, 39 focused frontend tests, 18 backend Node tests, and changed-file ESLint passed. Stage 4 remains blocked by F4-06: escrow settlement keys funds by Store Hub employee `order_items.seller_id`, not the business `order_items.business_id` or business payout destination. That financial recipient contract is not defined or implemented here; no escrow/provider authority or behavior was changed by assumption. Hosted state remains unknown; Stage 5 has not started; runtime gates remain CLOSED. See [Store Hub Stage 4 Verification Report](Store_Hub_Stage_4_Verification_Report.md).

**Stage 4 final verification record — PASS (2026-09-29, local boundary):** The final implementation report supersedes the historical follow-up blocker above. The user-supplied Stage 4 financial contract preserves Seller-keyed escrow and Business identity as separate attributes; F4-06 was not a valid blocker under that contract. Local disposable PostgreSQL, HTTP authorization, focused backend/frontend tests, lint, and production build passed. Hosted Render/Neon migration and product inventory remain UNKNOWN rollout evidence for Stage 6; they do not negate the recorded local Stage 4 completion. See [Stage 4 Final Implementation & Verification](Store_Hub_Stage_4_Final_Implementation_Report.md).

### Stage 5 — Delivery interface integration

Integrate Worker membership with assignment and existing Delivery actor services; implement Seller assignment/reassignment and decline reason/contact flow without broadening execution authority.

**Gate:** Cross-business, unassigned-worker, declined task, reassignment, retry, duplicate request, task-state, lock ordering, evidence, and closed-gate tests pass. Do not open runtime gates.

**Stage 5 completion record — PASS (2026-09-29, local boundary):** Seller delivery management now loads assignable workers from a dedicated same-business read projection instead of calling the Owner/Manager capability-management list. The projection returns only active, same-business Delivery Worker memberships with an active Delivery Actor capability, a verified active business, and a live matching user identity; it does not expose contact data or permit capability changes. Declines persist the required reason plus a server-sourced snapshot of the active worker membership's business-recorded phone. The Worker sees which phone will be shared; the request cannot supply/override contact data; the phone is returned only on same-business Seller assignment history for declined assignments and is excluded from broad audit output. The additive migration is replayed by the disposable PostgreSQL verifier and wired into startup; no runtime gate was opened. Four focused service tests, the Stage 4/5 disposable PostgreSQL verifier and HTTP authorization/injection matrix, changed-file ESLint, and the production frontend build passed. Hosted migration parity remains UNKNOWN and is a Stage 6 rollout check. Evidence: [Stage 5 Delivery Interface Integration Report](Store_Hub_Stage_5_Delivery_Interface_Integration_Report.md).

### Stage 6 — Rollout and legacy retirement

Deploy additive schema and code compatibility first; migrate only reviewed businesses; compare authorization outcomes; enable Store Hub for eligible migrated/new businesses; remove old role/API paths after reconciliation and rollback window.

**Gate:** Production migration runbook, backup, monitoring, support recovery procedure, rollback criteria, and audit review approved. Hosted/provider confirmation remains separate from local tests.

**Stage 6 preflight record — BLOCKED (2026-09-30):** Neon production still lacks `authority_model` and Store Hub workforce/registration tables; 34 products remain `UNRESOLVED`; 11 order items have null `business_id`; and the Render public custom-domain mapping remains unproven. Snapshot `snap-spring-boat-anauml1s` was restored to isolated branch `br-muddy-cell-an9iptwm`; five workforce/registration migrations and Stage 4/5 startup SQL applied/replayed; Delivery 2.12/2.13 checksums matched. Full `node server.cjs` startup completed against that clone and `/api/health` returned `db:true`, but that first boot refreshed `updated_at` on users and products because no-op backfills ran unconditionally. The local `server.cjs` predicates now restrict those updates to rows whose target values actually differ; current production candidate counts are zero. Neon rejected another snapshot restore because the project root-branch limit was reached. To verify the correction, a separate clean child of production, `br-sweet-queen-ann36hmf`, received the five workforce/registration prerequisite migrations and a full corrected first startup. `/api/health` returned `db:true`; pre/post row counts and content fingerprints matched across all 86 public tables. This verifies corrected startup behavior on the prepared child; it does not prove snapshot content parity before startup on `br-muddy-cell-an9iptwm`, which remains UNKNOWN/BLOCKED. Production remains primary/default on its original endpoint mapping, though the provider later reported that endpoint idle/suspended; all temporary endpoints were deleted. The earlier restore operation briefly reassigned branch/default/endpoint metadata; the original production default and endpoint mapping were restored and re-verified. Cohort review, hosted authorization comparison, operational approvals, Render custom-domain mapping, snapshot pre-start content parity, and audit review remain outstanding. See [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md) and [Stage 6 Rollout and Legacy Retirement Runbook](Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md). Stage 6 is not passed, no legacy path has been retired, and runtime gates remain CLOSED.

**Current Alpha disposition — subscription and hosted rollout boundary (2026-10-01):** The user has directed that S6-02 provider snapshot/restore work remain **ON HOLD** because resolving the Neon restore/root-branch capacity constraint may require a paid subscription that is not available. Do not attempt another provider restore, create branches to work around the limit, or perform hosted writes while S6-02 is on hold. The user has also chosen to hold the paid Render Pre-Deploy Command option; it is not a prerequisite for local Alpha development. The code-only Option B verify-before-listen boundary is implemented and locally verified in the working tree, but the current Render revision does not contain it, so hosted enforcement remains NOT ACTIVE / NOT VERIFIED. Continue feature development and local verification without paid provider capabilities. Avoid pushing schema-changing commits to the auto-deploying Render branch while the hosted boundary is inactive. This planning update does not authorize a hosted deployment or migration; any future deployment requires a separate reviewed decision, and hosted migration/write activity remains held with S6-02. Stage 6 and production readiness remain **BLOCKED**; all runtime gates remain **CLOSED**. This disposition supersedes any earlier expectation in the 2026-09-30 preflight record that S6-02 should be resumed for hosted rollout.

**Local Alpha feature increment — Store Hub payout workflow UI (2026-10-01):** The approved payout contract's Manager/Seller interface is implemented using the existing role-authorized Store Hub payout endpoints. Sellers can view masked business payout status and request a destination change. Managers can review requests and submit a replacement only against an approved Seller request. TrustNest Admin/Finance verification remains a separate authority. Focused UI tests, changed-file lint, and the frontend build pass locally. No payout credential was submitted, no backend/schema/provider behavior changed, and no runtime gate or Stage 6 acceptance criterion was changed. Evidence: [Store Hub Alpha Payout Workflow UI Report](Store_Hub_Alpha_Payout_Workflow_UI_Report.md).

**Local source increment — Admin Buyer/Manager account lifecycle (2026-10-11):** Added an additive account-status model (`ACTIVE`/`SUSPENDED`) separate from identity and business verification, reason-required Admin transitions, durable status-event rows, and auth-token-version invalidation. Backend eligibility is restricted to Buyer users and Store Hub users with a MANAGER business relationship; legacy Seller, Seller, Delivery Worker, Admin, deleted accounts, and unlinked Store Hub users are rejected. Admin Electron exposes the action in Buyer & Manager Accounts and labels the merchant-review module Store Hub Management. Source and schema migration are prepared only; the migration has not been applied and no hosted/database/runtime state was changed. Registration still binds the submitter as Manager, and Owner-submitted Manager designation plus one-time legacy Seller-to-Owner migration remain unresolved implementation work.

**Admin team-ownership increment — 2026-10-11:** Admin Electron now separates Legacy Seller Approval and Products under **Marketplace & Catalog** from **Store Hub Management** and **Buyer & Manager Accounts** under the new **Store Hub & Account Operations** team. **Platform Governance** retains internal Admin governance. Backend modules and route permission checks follow these boundaries; Store Hub manager-recovery adjudication remains in Trust, Safety & Resolution. Shared Admin team contracts, enrollment selection, collaboration RFI teams, schema constraints, and an additive migration were updated. The migration renames existing Merchant & Catalog team references to Marketplace & Catalog; it does not reassign staff to Store Hub & Account Operations. Migration is not applied and no live accounts or hosted state were changed.

## 11. Verification plan (for implementation phase only)

No tests are run as part of this planning document. Once implementation is authorized, verification must include:

- Static inventory: no unhandled old role checks or direct global-role authorization for business operations.
- Unit tests: role predicates, invitation state machine, status eligibility, recovery-code validation, safe serializers.
- PostgreSQL integration tests: transaction atomicity, active-Manager unique constraint, concurrent creation/transfer, setup-token one-time consumption, revocation visibility, migration dry run, rollback.
- API authorization matrix: Manager, Seller, Delivery Worker, legal Owner, unrelated business user, suspended user, pending/rejected/verified business, TrustNest Admin with/without finance permissions.
- Security tests: enumeration, replay, brute force/rate limiting, token leakage in logs/responses, role-context confusion, cross-business IDOR, CSRF as applicable, privilege escalation, secret masking.
- Delivery regression suite: all frozen Job 2.10/Delivery contracts and Job 2.12–2.19 verification boundaries remain intact; no runtime gate is treated as passed/open without its own required evidence.
- Frontend verification: responsive and accessible Manager invitation/recovery, Seller assignment/payout, Delivery execution and blocked/pending states.
- Deployment verification (hosted rollout only): migration rehearsed on disposable PostgreSQL first; hosted URL/provider/auth cookie behavior checked separately; rollback and support escalation documented. These checks remain Stage 6 work and are not prerequisites for local Alpha feature development.

## 12. Approval checklist

The user approved these recommended defaults on 2026-09-27:

1. **Seller areas:** Sellers can use products, orders, customers, messages, analytics, delivery assignment, and payout status/history; they cannot manage accounts or legal/business settings.
2. **Payout writes:** Sellers can view payout information and request a destination change; only Manager submits/changes the verified destination; neither role gets escrow controls.
3. **Registration and routing:** Public registration is Business Shop Registration for the registrant/initial Manager; only Managers create workforce accounts; one Store Hub login automatically routes each singly bound account to its role interface; no business chooser.
4. **Pending/rejected business:** Manager can prepare accounts while pending; no Seller/Worker operations until verified; rejection/suspension disables operations and invalidates invitations while retaining audit/history.
5. **Recovery:** High-entropy, hashed, business-bound, single-use recovery code authorizes a governed recovery/transfer case, never direct login; Admin verifies and atomically transfers the sole Manager.
6. **Existing shops:** No automatic legacy-role mapping; dry-run evidence-based reconciliation; ambiguous shops stay unmigrated until resolved.
7. **Routes/domain:** One Store Hub login and deployment origin initially, with separate Manager, Seller, and Delivery interface routes/layouts; no new subdomain or separate login system required.
8. **Business ownership:** The server-resolved business ID owns Store Hub Seller operational and payout scope; employee user ID is actor/audit identity only. Seller workers may request payout changes; Manager submits new destination versions; Admin/Finance verifies them. Historical unproven business identity is not backfilled. The related Store Hub product-to-order identity path requires controlled Job 2.11 reconciliation before checkout or Delivery integration changes.

**Implementation-plan approval state:** Approved by the user on 2026-09-27, including the recommended defaults listed above and subsequent clarifications: Managers cannot access Seller or Delivery interfaces; workers do not self-register; Manager-created accounts are bound to the business and automatically routed after the common login; no business chooser is used.  
**Implementation authorization:** Granted by the user on 2026-09-27. Stages 0–5 are complete at their recorded local verification boundaries. Stage 6 remains gated by its stated rollout acceptance criteria.  
**Runtime gates:** CLOSED.  
**Frozen roadmap:** Unchanged.

### 2026-10-16 delivery capability policy clarification

For Store Hub `DELIVERY_WORKER` relationships, the active same-business worker relationship is the eligibility authority when combined with `users.role = 'store_hub'`, active/verified business state, and a live matching identity. Do not require a separate legacy `delivery_capabilities` row for seller eligibility, assignment authorization, offer acceptance, or assigned-worker execution. Legacy Seller identities remain ineligible through this Store Hub predicate. Keep `CAPABILITY_MANAGEMENT` CLOSED for legacy capability mutations. This clarification was approved by the user on 2026-10-16 and is recorded with local source/test evidence in [Delivery Capability and Runtime Gate Policy Reconciliation](Delivery_Capability_and_Gate_Policy_Reconciliation_2026-10-16.md). It does not authorize opening gates, production database changes, or deployment.
