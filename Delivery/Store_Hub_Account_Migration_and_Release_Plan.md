# Store Hub and Legacy Seller Account Reconciliation, Migration, and Release Plan

**Date:** 2026-10-12 (Asia/Manila)  
**Status:** Legacy-Business Migration Required; Integrated Reconciliation Plan Defined; Accountless Owner Intake Design Selected; Implementation & Required Approvals BLOCKED — Execution Not Authorized  
**Governing Documents:**  
- [Store Hub and Business Workforce Architecture — Planning Revision](Store_Hub_and_Workforce_Architecture_Revision.md)
- [Store Hub and Delivery Workforce — Revised Technical Implementation Plan](Store_Hub_Revised_Technical_Implementation_Plan.md)
- [Store Hub and Admin Electron Contract Reconciliation and Resolution Plan](../Store_Hub_Admin_Electron_Contract_Reconciliation_and_Resolution_Plan.md)
- [Store Hub Account Transition — Read-Only Inventory Specification](Store_Hub_Account_Transition_Read_Only_Inventory_Specification.md)
- [TrustNest Admin-Team Conflict Register and Remediation Plan](../docs/ADMIN_TEAM_CONFLICT_REGISTER_AND_REMEDIATION_PLAN.md)
- [F-01 Authorization, Lifecycle, and Containment Decision Record](../docs/F-01_AUTHORIZATION_LIFECYCLE_AND_CONTAINMENT_DECISION_RECORD.md)

**Boundary and Authority Limits:**  
This document establishes the governing reconciliation, migration, and release plan for legacy businesses and their associated Owner, Manager, legacy Seller, and Store Hub identities. It incorporates the user-confirmed architecture decisions and conflict findings through 2026-10-12. **Decision: existing businesses are in scope and must move to the Store Hub operating model; permanent legacy Seller operation is not the target.** Migration is staged by business. A business stays on its current legacy path, unchanged, until its linked reconciliation package and required account-review gates are complete. **This plan does NOT authorize any production migration, account mutation, database writes, hosted access, deployment, runtime gate opening, or stakeholder contact.** The accountless Owner intake channel is selected as a target design but is not implemented or security-reviewed; Phase C real-case adjudication remains `UNKNOWN / BLOCKED` pending real authorization and evidence. The linked outcomes are one per-business reconciliation package; they are not independently executable migrations.

---

## 1. Executive Summary & Purpose

### 1.1 Migration Decision
Existing eligible businesses are **required to transition** to Store Hub because the target architecture requires all business Seller and Delivery work to use business-scoped Store Hub memberships under a designated Manager. The legacy Seller registrant is recorded as the legal Owner where evidence supports that mapping; the Owner has no operating Store Hub account. Admin provisions the Owner-designated Manager, who then provisions employee Seller and Delivery accounts. This is a migration target, not permission to bulk-convert accounts.

Transition is per business and staged:

1. Build the complete business package and reconcile Owner, Manager, legacy account, and historical-record evidence.
2. Obtain and verify the Owner's Manager designation through an approved intake process; that process is not yet documented for legacy businesses.
3. Complete any required case-specific review for an existing account role/access change. No Seller identity is auto-converted based on its historical role or business link.
4. Cut operational authority over to the designated Store Hub Manager and employee memberships under a separately authorized execution plan.
5. Retire legacy Seller business capabilities for that business only after the handoff and historical attribution checks pass.

If a business is missing Owner evidence, has a disputed mapping, lacks a designated Manager, or cannot complete the required account review, it remains on the legacy path and is marked `BLOCKED`; no partial Store Hub activation or silent legacy cutover is allowed. This is a controlled transition state, not permanent grandfathering.

The TrustNest marketplace is transitioning from an unsegmented account model (where sellers were represented by global `users.role = 'seller'` and business managers were frequently conflated with buyers or legacy sellers) to a strict, multi-tier business workforce and governance architecture.

Each historical legacy business is handled as **one linked reconciliation package**. It records the Owner mapping, designated Manager nomination/provisioning, legacy Seller account disposition, and preservation of historical commerce attribution together. These are linked outcomes in one business case; a partial record must remain open and must not be reported as a completed business migration.

1. **Linked outcome 1 — Mapping the Legacy Seller Registrant to the Business Legal Owner Record:**
   - Under confirmed architecture decisions (amendment 2026-10-11), a historical legacy Seller registrant maps to the business’s legal **Owner** record in database metadata, **not** to the operational Manager account.
   - The legal Owner is external to TrustNest operating accounts and has **no Store Hub operating account** (no Manager, Seller, or Delivery interface).
   - This mapping is a **one-time migration rule**, not a live, automatic role-conversion rule.
2. **Linked outcome 2 — Account-Role and Login Access Handling for the Legacy Seller Account:**
   - Mapping a legacy Seller to the legal Owner record does **not** change that person’s existing user account (`users.role = 'seller'`) or login access.
   - Any change to that individual’s account role or login access is a separate decision governed strictly by existing case-review and authorization gates (Phase C readiness, authorization, primary decision, and single senior appeal).
   - **The legacy Seller login must NEVER be treated as Owner access.** Legacy Seller credentials confer no administrative privileges, no Store Hub access, and no Owner submission authority.
3. **Linked outcome — Provisioning the Designated Manager through the Selected Accountless Owner Intake:**
   - The legal Owner supplies the designated Manager employee's information to TrustNest Admin.
   - TrustNest Admin (**Store Hub & Account Operations** team) reviews the business legal evidence and provisions the **Manager** account by issuing an expiring, single-use setup code with a unique **Store Hub Employee ID** (`SH-XXXXXXXXX`).
   - The designated Manager redeems the setup code and receives global `users.role = 'store_hub'` and the sole active `MANAGER` relationship in `business_memberships`.
   - **Selected target channel:** an accountless **Existing Business Transition Request** in the public Store Hub Owner application, routed into an Admin review queue. It reuses the public Owner-submission pattern but must explicitly identify an existing-business request, collect the Owner's business-identification/evidence and designated Manager details, verify control of the Owner contact channel, and route the request to Admin for human matching and approval. The Owner receives no TrustNest operating account; the legacy Seller login is never used as Owner access.
   - **Implementation/security blocker:** the current public registration flow creates a new business; it does not implement a safe existing-business claim/transition request. The new request path must not create a duplicate business or attach to an existing business from public input alone. Use exact business identifiers and reviewed documents; ambiguous, conflicting, or unmatched submissions remain blocked with no data/account mutation. Admin approval precedes Manager setup-code issuance.

---

## 2. Target Account & Governance Architecture

```
+---------------------------------------------------------------------------------------------------+
|                                  PLATFORM IDENTITY BOUNDARIES                                     |
+------------------------------------+--------------------------------+-----------------------------+
| global role: buyer                 | global role: store_hub         | global role: admin          |
| Portal: Buyer Website Shopper      | Portal: Store Hub Operations   | Portal: Admin Electron      |
| Auth: Email + Password / Google    | Auth: Employee ID + Password   | Auth: Admin ID + Auth Token |
| Gating: Excluded from Store Hub    | Gating: Excluded from Buyer    | Gating: Platform Governance |
+------------------------------------+--------------------------------+-----------------------------+
                                                     |
                                   +-----------------+-----------------+
                                   | Bounded Business Relationship     |
                                   | (authority_model = 'STORE_HUB')   |
                                   +-----------------+-----------------+
                                                     |
               +-------------------------------------+-------------------------------------+
               |                                     |                                     |
               v                                     v                                     v
+-----------------------------+       +-----------------------------+       +-----------------------------+
| MANAGER (Max 1 Active)      |       | SELLER                      |       | DELIVERY_WORKER             |
| Provisioned by: Admin       |       | Provisioned by: Manager     |       | Provisioned by: Manager     |
| Surface: Manager Interface  |       | Surface: Seller Interface   |       | Surface: Delivery Interface |
| Powers: Workforce Mgmt,     |       | Powers: Catalog, Orders,    |       | Powers: View & execute own  |
| Setup Prep, Payout Submits  |       | Delivery Task Assignments   |       | assigned delivery tasks     |
+-----------------------------+       +-----------------------------+       +-----------------------------+
```

### 2.1 The Six Governed Admin Functional Teams
Admin Electron operations are segregated across six canonical functional teams established under the 2026-10-11 architecture amendment and `20261011_admin_team_structure.sql`:
1. **Store Hub & Account Operations (`STORE_HUB_AND_ACCOUNT_OPERATIONS`):** Owns Store Hub business management, business verification document review, Owner-to-Manager intake, Manager setup code issuance, Buyer and Manager account lifecycle administration (`ACTIVE` / `SUSPENDED`), and Store Hub account transition case review.
2. **Marketplace & Catalog (`MARKETPLACE_AND_CATALOG`):** Owns legacy Seller approval (`can_sell`, `is_verified`), legacy seller management, and marketplace catalog/product moderation. Completely separate from Store Hub business verification.
3. **Finance & Escrow Settlement (`FINANCE_AND_ESCROW`):** Owns Store Hub payout-destination review, payout batch administration, and platform escrow settlement/freeze/release under explicit leader permissions.
4. **Trust, Safety & Resolution (`TRUST_SAFETY_AND_RESOLUTION`):** Owns dispute adjudication, Buyer Support summary oversight, and Store Hub sole-Manager recovery adjudication (both Team Members and Team Leaders hold case/business-scoped recovery permissions).
5. **Fulfillment & Logistics (`FULFILLMENT_AND_LOGISTICS`):** Owns platform logistics oversight, courier tracking, and legacy shipping label/pickup request handling. Excluded from Store Hub Delivery Worker task execution.
6. **Platform Governance (`PLATFORM_GOVERNANCE`):** Owns internal Admin identity, team assignments, enrollment authorizations, and system policy audit. Excluded from day-to-day business account operations.

---

## 3. Integrated Per-Business Reconciliation Model

The following linked workstreams are recorded and closed within the same business reconciliation case. Their technical write operations may require separate transactions and approvals, but no workstream alone constitutes completion of the business migration:

```
[Historical Legacy Seller Row]
             |
             +---> Linked outcome 1: map evidenced legacy registrant -> legal Owner metadata
             |                      (Owner has NO Store Hub operating account)
             |
             +---> Linked outcome 2: record and preserve the legacy Seller identity/access disposition
             |                      (legacy Seller login is NOT Owner access; any role change
             |                       requires the approved case-specific review and execution gates)
             |
             +---> Linked outcome 3: Owner submits designated Manager details -> Admin provisions Manager
                               (target channel: accountless Existing Business Transition Request;
                                implementation/security contract remains blocked)
```

### 3.1 Linked Outcome 1: Mapping the Legacy Seller Registrant to the Legal Owner Record
- **Candidate Identification:** Historical legacy seller accounts are identified from database evidence:
  - `users.role = 'seller'` with or without `users.seller_type = 'business'`
  - Presence in `businesses.seller_account_id` or `businesses.legacy_source_user_id`
  - Presence in `business_memberships` where `authority_model = 'LEGACY'` and `business_role IN ('OWNER', 'MANAGER', 'STAFF')`
  - Presence in legacy onboarding tables (`seller_onboarding`, `seller_verifications`)
- **Confirmed Owner Mapping Rule:** A historical legacy Seller registrant may be mapped to the business's legal **Owner** metadata only when the business-to-registrant relationship is supported by the approved evidence and conflict checks. `businesses.legacy_source_user_id` is a candidate/source field, not by itself proof of legal ownership. The Owner is not the operational Manager.
- **No Store Hub Operating Account:** The Owner is purely legal and commercial metadata. The Owner does **not** receive a Store Hub account, does not receive a Store Hub Employee ID, and cannot log in to Store Hub (no Manager, Seller, or Delivery interface).
- **One-Time Data Migration:** This mapping is strictly a one-time data migration rule for historical accounts. It is **not** an ongoing runtime rule and does not automatically convert any account role.

### 3.2 Linked Outcome 2: Legacy Seller Account-Role and Login Access Handling
- **No Automatic Account Mutation:** Recording the legacy registrant as legal Owner does **not**, by itself, alter that person's user account (`users.id`), role, credentials, or legacy access. The linked reconciliation case records the account disposition and any approved action; unresolved or conflicting evidence leaves identity and account state unchanged.
- **Separation of Account Transition:** Any change to that individual's account role (e.g., transitioning to `buyer`, retiring the account, or transitioning to another role) is a distinct decision governed strictly by the approved case-specific review and authorization gates:
  - Requires an authorized Phase C real-case dataset.
  - Requires human adjudication in `store_hub_account_transition_cases` with outcome `KEEP_LEGACY`, `APPROVE_STORE_HUB_TRANSITION`, or `REJECT_TRANSITION`.
  - Requires proof of contact control and acknowledgment of the end of legacy seller access.
  - Requires single senior appeal availability.
  - Database trigger enforces `CHECK (account_unchanged = TRUE)` during adjudication.
- **Strict Prohibition on Treating Legacy Seller Login as Owner Access:**
  - **The legacy Seller login must NEVER be treated as Owner access.**
  - A legacy Seller logging in with their existing credentials accesses only legacy seller routes (where supported for backwards compatibility).
  - Legacy Seller credentials confer **no** Store Hub access, **no** Admin access, and **no** administrative authority to submit Manager information or approve business changes.

### 3.3 Linked Outcome: Provisioning the Designated Manager through the Selected Accountless Owner Intake
- **Target Provisioning Flow:**
  - The external legal Owner submits the designated Manager employee's information to TrustNest Admin:
    - `designated_manager_name` (Text, required)
    - `designated_manager_email` (Text, required, normalized)
    - `designated_manager_phone` (Text, required)
  - Admin (**Store Hub & Account Operations**) receives the request in the Admin review queue, verifies the Owner/business evidence and designated Manager details, and records the decision. Contact-channel verification alone does not establish legal ownership or authorize Manager creation.
  - Admin triggers Manager provisioning in Admin Electron, issuing a single-use setup invitation with the next sequential Store Hub Employee ID (`SH-XXXXXXXXX` from `store_hub_employee_id_seq`).
  - The designated Manager redeems the code, establishes their durable password, and receives `users.role = 'store_hub'` and the sole active `MANAGER` relationship in `business_memberships`.
- **Self-Appointed Owner-Managers:** If the human Owner wishes to act as the shop's operational Manager, they cannot bypass review or self-appoint. Their operating identity must be submitted as the designated Manager, reviewed by Admin, assigned an Employee ID, and redeemed through the setup flow.
- **Implementation and security blocker:** The selected Existing Business Transition Request requires a new existing-business request type and Admin review workflow; the current public registration path creates new businesses. Do not implement an existing-business link using fuzzy matching, and do not let a public request mutate business/account state. Unmatched or conflicting submissions remain blocked. The legacy Seller login must not be used as the Owner intake channel.
- **Downstream consequence:** Manager provisioning for a historical business cannot proceed until this request contract and its security/review controls are implemented, verified, and separately authorized.

### 3.4 Single Business Package, Linked Evidence, and Closeout
Every historical business is the parent reconciliation unit. Its package must carry linked evidence for:

1. **Business and Owner mapping:** immutable business key; the legacy registrant candidate; source evidence and conflicts; approved Owner metadata mapping result.
2. **Owner-to-Admin Manager designation:** submitted Manager name/contact details, the Existing Business Transition Request, how Owner authority was verified, Admin decision reference, and setup invitation/Employee ID outcome. Until the selected flow and controls are implemented and verified, this part stays `BLOCKED` and no Manager is provisioned.
3. **Legacy Seller identity and access:** existing user ID and role/access snapshot, linked business scope, any Phase C case reference if a role/access change is proposed, and explicit proof that the legacy login was not treated as Owner access.
4. **Historical business records:** counts/references for products, orders/order items, payout/escrow history, and business attribution. Preserve immutable actor/seller attribution; do not rewrite history to make the new Manager appear as the historical Seller.
5. **Store Hub Manager binding and final reconciliation:** exactly one active Manager relationship after authorized provisioning, no conflicting active workforce binding, and one-to-one comparison of each in-scope business and identity against the package ledger.

Use these package statuses: `UNASSESSED`, `EVIDENCE_REQUIRED`, `BLOCKED_CONFLICT`, `READY_FOR_AUTHORIZED_REVIEW`, `MANAGER_PROVISIONED_RECONCILIATION_OPEN`, and `CLOSED`. `CLOSED` requires all five linked parts to have evidence and the closeout checks in §6.3 to pass. A known blocker or unsubmitted Owner designation keeps the package open; completing only the Owner mapping or only Manager setup is not migration completion.

**Owner intake contract to close before execution:** the target channel is selected above. The implementation must define (a) exact business identifiers and matching rules, (b) Owner identity/contact verification and required legal evidence, (c) how Admin reviews and records the decision, (d) permitted Manager fields and correction handling, and (e) evidence access/retention, escalation, and audit ownership. The request must be a narrowly scoped Owner-to-Admin designation process; it must not create an Owner operating account, treat a legacy Seller login as Owner access, or allow the Owner to directly create an active Manager account.

---

## 4. Account Lifecycle, Relationships, and Attribution Controls

### 4.1 Buyer and Manager Account Lifecycle Controls
Admin Electron (`Buyer & Manager Accounts` view under Store Hub & Account Operations) exercises lifecycle control over Buyer and Manager accounts:
- **Eligible Subjects:** Global `buyer` accounts and global `store_hub` accounts with an active `MANAGER` business relationship. Legacy sellers, seller employees, delivery workers, admin accounts, and unlinked users are rejected.
- **Status State Machine:** `account_status IN ('ACTIVE', 'SUSPENDED')` (schema provided by `20261011_admin_account_lifecycle.sql`).
- **Audit & Invalidation:**
  - Transition requires a mandatory reason string (3 to 1000 characters).
  - Recorded immutably in `admin_user_account_status_events` (append-only trigger `prevent_admin_user_account_status_events_append_only`).
  - Increments `users.auth_token_version`, immediately invalidating all active JWT tokens and sessions for the target user.
  - Authentication middleware (`backend/middleware/auth.cjs`) rejects any user where `account_status = 'SUSPENDED'`.

### 4.2 Workforce Account Lifecycle (Seller and Delivery Worker)
- **Provisioning Authority:** The active Manager provisions Seller and Delivery Worker accounts from the Store Hub Manager interface. Admin does not provision individual shop employees.
- **Workflow:**
  - Manager enters employee full name, role (`SELLER` or `DELIVERY_WORKER`), and contact details.
  - Backend issues sequential `store_hub_employee_id`, creates `store_hub_setup_invitations` row, and returns a single-use setup code.
  - Recipient redeems code and sets durable credentials.
- **Manager Lifecycle Control:**
  - Manager may toggle workforce status between `ACTIVE` and `SUSPENDED`, or permanently `REVOKED`.
  - Stored in `business_memberships.status` (for Sellers) and `delivery_worker_memberships.status` (for Delivery Workers).
  - Status changes increment the employee's `auth_token_version`, immediately fencing active sessions.
  - Suspended/revoked employees are blocked at route middleware.

### 4.3 Employee IDs & Sign-In Architecture
- **Format:** Strict 9-digit format: `^SH-[0-9]{9}$` generated by database sequence `store_hub_employee_id_seq`.
- **Role:** The Employee ID is the primary, required sign-in identifier for all Store Hub accounts (Manager, Seller, Delivery Worker). Email is strictly for contact, notification, and password recovery.
- **Single Business Binding Invariant:**
  - Exactly one active workforce role per employee.
  - Exactly one business binding across both `business_memberships` and `delivery_worker_memberships`.
  - Cross-business uniqueness is enforced at application and database level; multi-store choosers or cross-store switching are prohibited.

### 4.4 Attribution of Existing Products, Orders, and Payouts
Reconciliation and migration must NEVER rewrite historical transactions:
1. **Products & Catalog:**
   - Historical products linked to legacy sellers retain their `seller_id` in `products`.
   - Store Hub catalog items belong to `business_id` in `store_hub_product_catalog`.
   - Migration maps historical catalog entries to `business_id` without deleting or modifying original product creator IDs.
2. **Orders & Order Items:**
   - `orders` and `order_items` preserve historical `seller_id` as immutable audit evidence of who sold the item.
   - For Store Hub transactions, `order_items` capture immutable `business_id` alongside `seller_id`.
   - Dispute creation, fulfillment tracking, and commission calculations bind to the immutable `business_id`.
3. **Payouts & Escrow:**
   - Payout destinations belong to `business_id` (`store_hub_payout_destinations`), not to individual users.
   - Legacy `seller_payout_accounts` remain intact for historical accounting.
   - Payout destination review is performed exclusively by Finance & Escrow Settlement under dedicated permissions (`payouts.review`), separate from escrow release/freeze mutations.
   - Store Hub roles receive zero authority over platform escrow funds.

---

## 5. Source-of-Truth Evidence, Eligibility Rules, and Deterministic Matching

### 5.1 Source-of-Truth Evidence Boundaries
All candidate assessments must draw exclusively from verified repository sources:

| Domain | Source Tables & Fields | Evidence Boundaries & Constraints |
|---|---|---|
| Account Identity | `users(id, role, email, email_verification_status, email_verified_at, account_status, auth_token_version, deleted_at)` | Secrets, passwords, reset tokens, and raw PII are strictly excluded. |
| Business Entity | `businesses(id, seller_account_id, legacy_source_user_id, status, verification_status)` | Presence of `seller_account_id` is a candidate link, not proof of ownership or Manager authority. |
| Business Relationships | `business_memberships(id, business_id, user_id, authority_model, business_role, status)` | Filter strictly by `authority_model = 'STORE_HUB'` vs `'LEGACY'`. |
| Delivery Relationships | `delivery_worker_memberships(id, business_id, user_id, status)` | Maintained in separate table; join on `user_id` to detect cross-table conflicts. |
| Registration Evidence | `store_hub_business_registrations(id, business_id, registrant_id, designated_manager_email, status)` | Join to business via `business_id`. A row is supporting evidence only; it does not by itself prove legal ownership, the legacy Owner's authority, or an approved intake channel. |
| Verification Evidence | `store_hub_business_verification_documents(id, business_id, document_type, status)` | Document metadata only; storage keys and raw file binaries are never exported. |
| Workforce Invitations | `store_hub_setup_invitations(id, business_id, account_type, email, employee_id, status, expires_at)` | Must be `PENDING` and not expired to support workforce transitions. |

### 5.2 Deterministic Matching & Granularity
- **Grain:** Exactly one review candidate row per `(user_id, business_id, proposed_relationship)`. Account-level exceptions without a determinable business use `business_id = NULL`.
- **Candidate Key:** `account_key = md5(u.id::text)`.
- **Strict Matching Rules:** Matching is deterministic based on primary/foreign keys and normalized emails. Fuzzy matching, name similarity, domain matching, or heuristic guessing is strictly prohibited.

### 5.3 Classification Precedence & Reason Codes
The read-only inventory engine evaluates candidates using strict sequential precedence:

```
[Candidate Record]
       |
       v
+-------------------------------------------------------------+
| Check 1: Conflict or Disallowed State?                      |---> YES ---> [BLOCKED_CONFLICT]
| (deleted, admin role, multi-business, inactive relations)   |
+-------------------------------------------------------------+
       | NO
       v
+-------------------------------------------------------------+
| Check 2: No Store Hub Links Whatsoever?                     |---> YES ---> [NO_STORE_HUB_CANDIDACY]
| (0 registrations, 0 invitations, 0 active memberships)      |
+-------------------------------------------------------------+
       | NO
       v
+-------------------------------------------------------------+
| Check 3: Data Integrity Gap or Contradiction?               |---> YES ---> [UNRESOLVED]
| (missing/unverified email, orphan registrations)            |
+-------------------------------------------------------------+
       | NO
       v
+-------------------------------------------------------------+
| Check 4: Store Hub Role + Pending Bound Invitation?         |---> YES ---> [REVIEWED_INVITATION_REQUIRED]
| (clean store_hub role, valid invitation, no active binding) |
+-------------------------------------------------------------+
       | NO
       v
+-------------------------------------------------------------+
| Check 5: Existing Buyer or Legacy Seller Account?           |---> YES ---> [REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION]
+-------------------------------------------------------------+
       | NO
       v
                              [UNRESOLVED]
```

#### Detailed Reason Codes:
- `ACCOUNT_DELETED`: `users.deleted_at IS NOT NULL`
- `DELETION_SCHEDULED`: `users.deletion_scheduled_for IS NOT NULL`
- `PLATFORM_ADMIN`: `users.role = 'admin'`
- `MULTIPLE_ACTIVE_STORE_HUB_BUSINESSES`: User bound to > 1 active Store Hub business
- `MULTIPLE_ACTIVE_LEGACY_BUSINESSES`: User bound to > 1 active legacy business
- `INACTIVE_STORE_HUB_RELATIONSHIP`: User has suspended/revoked Store Hub memberships
- `INACTIVE_DELIVERY_RELATIONSHIP`: User has suspended/revoked delivery memberships
- `MISSING_EMAIL`: `users.email IS NULL`
- `EMAIL_NOT_VERIFIED`: `email_verification_status <> 'VERIFIED'`
- `NO_VERIFIED_REGISTRATION_DOCUMENT`: Business registration has 0 verified documents
- `PENDING_INVITATION`: Active, unexpired invitation exists
- `ACTIVE_STORE_HUB_RELATIONSHIP`: Active Store Hub membership exists
- `ACTIVE_DELIVERY_RELATIONSHIP`: Active delivery worker membership exists
- `ACTIVE_LEGACY_RELATIONSHIP`: Active legacy membership exists

---

## 6. Case Adjudication, Reviewer Governance, and One-to-One Closeout

### 6.1 Phase C Case Review Prerequisites & Form
Human case adjudication is governed by `StoreHubAccountTransitionService` and cannot begin until written authorization is issued:

```yaml
phase_c_authorization:
  authorization_id: "UNRESOLVED"
  status: "NOT_ISSUED"
  approving_authority:
    organization: "UNRESOLVED"
    role: "UNRESOLVED"
    named_person: "UNRESOLVED"
    authority_basis_reference: "UNRESOLVED"
    approved_at: null
    approval_reference: "UNRESOLVED"
  scope:
    dataset_id: "UNRESOLVED"
    dataset_owner: "UNRESOLVED"
    provenance: "UNRESOLVED"
    immutable_snapshot_or_export_reference: "UNRESOLVED"
    extracted_at: null
    source_revision: "UNRESOLVED_AT_AUTHORIZATION_TIME"
    inventory_query_sha256: "UNRESOLVED_AT_AUTHORIZATION_TIME"
    schema_revision: "UNRESOLVED_AT_AUTHORIZATION_TIME"
    operator: "UNRESOLVED"
    cohort: "UNRESOLVED"
    business_scope: "UNRESOLVED"
    account_types: []
    date_range: "UNRESOLVED"
    maximum_review_volume: null
  reviewers:
    primary:
      - name: "UNRESOLVED"
        authority_basis_reference: "UNRESOLVED"
        access_role: "UNRESOLVED"
    senior_appeal:
      name: "UNRESOLVED"
      authority_basis_reference: "UNRESOLVED"
      access_role: "UNRESOLVED"
      more_senior_than_primary_confirmed: null
      different_from_primary_confirmed: null
    self_review_prohibited: true
    decisive_evidence_conflict_check_required: "REQUIRED; named conflict reviewer UNRESOLVED"
  secure_handling:
    storage_system: "UNRESOLVED"
    access_list: []
    least_privilege_roles: []
    encryption_at_rest: "UNRESOLVED"
    encryption_in_transit: "UNRESOLVED"
    access_and_activity_logging: "UNRESOLVED"
    incident_contact: "UNRESOLVED"
    retention_period: "UNRESOLVED"
    deletion_owner: "UNRESOLVED"
  boundary:
    human_review_only: true
    permits_account_changes: false
    permits_schema_or_authentication_changes: false
    permits_session_invalidation: false
    permits_migration: false
    permits_hosted_or_production_access: false
    permits_release: false
```

### 6.2 Adjudication Decisions & Appeal Workflow
1. **Allowed Outcomes:** Exactly five valid decisions:
   - `KEEP_LEGACY`: Reject transition; account remains legacy `seller` or `buyer`.
   - `APPROVE_STORE_HUB_TRANSITION`: Evidence fully satisfied; account scheduled for transition.
   - `REJECT_TRANSITION`: Proposed relationship denied; account remains unchanged.
   - `BLOCKED_CONFLICT`: Conflict verified; permanently barred from transition.
   - `UNRESOLVED`: Evidence missing or ambiguous; escalated for investigation.
2. **Reviewer Disqualification:** Reviewers must recuse themselves if they are the account subject, business owner, or provided decisive evidence.
3. **Single Senior Appeal:** A subject may appeal a rejection once. The appeal MUST be adjudicated by a named, independent, more senior reviewer. No second appeal is permitted.
4. **Immutable Case Event Audit:** All case actions emit events into `store_hub_account_transition_case_events` (`CASE_CREATED`, `PRIMARY_DECIDED`, `APPEAL_OPENED`, `APPEAL_DECIDED`, `CASE_CLOSED`, `REVIEWER_RECUSED`). The table is append-only (mutation blocked by database trigger).
5. **No Account Mutation During Adjudication:** Cases are recorded with database constraint `CHECK (account_unchanged = TRUE)`. Adjudication tooling has zero ability to update `users`, `businesses`, or `business_memberships`.
6. **Linked Business Closeout:** Owner mapping, Manager nomination/provisioning, and legacy Seller disposition close as one per-business reconciliation package. An `APPROVE_STORE_HUB_TRANSITION` decision is case evidence only; it does not itself mutate an account. The Owner-to-Admin intake blocker must be resolved before Manager provisioning can be completed for a legacy business.

### 6.3 Mathematical One-to-One Closeout Ledger
Closeout of a reconciliation cohort requires complete mathematical parity:
- **Completeness Equation:**
  $$\text{Total In-Scope Inventory Rows} = \sum (\text{Settled Cases}) + \sum (\text{Excluded Rows with Reason})$$
- **Closeout Criteria:**
  1. Every in-scope inventory key reconciles to exactly one case in `store_hub_account_transition_cases`.
  2. Every case status is in a terminal state (`DECIDED`, `APPEALED`, `CLOSED`). Zero cases remain `OPEN` or `APPEAL_OPEN`.
  3. All appeal windows have expired or been formally closed.
  4. The inventory query checksum matches the authorized manifest checksum.
  5. The reconciliation export (`StoreHubAccountTransitionService.exportCloseoutReport`) certifies `reconciliationStatus = 'COMPLETE'`.

---

## 7. Cross-System Technical Mapping

### 7.1 Database Schema & Migration Mapping
The reconciliation plan binds to active and prepared migrations:

| Component | Migration File | Key Schema Elements / Actions |
|---|---|---|
| Global Role Schema | `scripts/migrations/20261011_store_hub_global_account_role.sql` | Drops old `users_role_check`; adds constraint accepting `'buyer', 'seller', 'store_hub', 'admin'`. Down migration blocks if any `store_hub` accounts exist. |
| Owner/Manager Intake | `scripts/migrations/20261011_store_hub_owner_manager_intake.sql` | Adds `designated_manager_name/email/phone` to `store_hub_business_registrations`; adds `employee_name` and `account_type IN ('MANAGER','SELLER','DELIVERY_WORKER')` to invitations. |
| Employee IDs | `scripts/migrations/20261011_store_hub_employee_ids.sql` | Creates sequence `store_hub_employee_id_seq`; adds `store_hub_employee_id` to `users` and `employee_id` to invitations (`^SH-[0-9]{9}$`); creates unique indexes. |
| Transition Cases | `scripts/migrations/20261011_store_hub_account_transition_cases.sql` | Creates `store_hub_account_transition_cases` and `store_hub_account_transition_case_events`; adds triggers enforcing append-only events and `account_unchanged = TRUE`. |
| Account Lifecycle | `scripts/migrations/20261011_admin_account_lifecycle.sql` | Adds `account_status IN ('ACTIVE','SUSPENDED')` to `users`; creates `admin_user_account_status_events` with append-only trigger. |
| Admin Team Structure | `scripts/migrations/20261011_admin_team_structure.sql` | Renames `MERCHANT_AND_CATALOG` to `MARKETPLACE_AND_CATALOG`; adds `STORE_HUB_AND_ACCOUNT_OPERATIONS` team to constraints. |

### 7.2 Readers, Writers, and Session Behavior
- **Auth Readers:** `backend/src/services/AuthService.cjs`, `backend/src/utils/authHelpers.cjs`, `backend/middleware/auth.cjs`.
  - Must validate `account_status <> 'SUSPENDED'`.
  - Must validate `users.role = 'store_hub'` against server-resolved active business relationships.
  - Fail-closed: Missing tables or columns must return HTTP 503, never fall through to Buyer.
- **Legacy Seller Writers:** `SellerRepository.cjs`, `SellerOnboardingService.cjs`, `UserRepository.cjs`.
  - Must check that target account is not `role = 'store_hub'` before performing legacy seller mutations.
  - Must reject reclassification of Store Hub accounts.
- **Store Hub Writers:** `StoreHubRegistrationService.cjs`, `StoreHubWorkforceRepository.cjs`, `StoreHubAccountTransitionService.cjs`.
  - Atomically update global role, employee ID, and business relationship.
  - Increment `auth_token_version` on every transition or relationship revocation.
- **Session Fencing:**
  - JWT tokens encode `userId`, `role`, and `tokenVersion`.
  - Middleware verifies token version against database on sensitive operations.
  - Any role transition or suspension instantly invalidates all issued JWTs.

### 7.3 Interface Boundaries
- **Buyer Website:**
  - `src/utils/authSession.js` and `src/context/AuthContext.jsx` fail closed if user is `role = 'store_hub'`.
  - Route guards (`CartPage`, `ProductCard`, `BuyerSellerTransitionGuard`) redirect Store Hub accounts away from Buyer checkout.
- **Store Hub Web Application:**
  - Common login accepts `store_hub_employee_id` + password.
  - Automatically routes to Manager, Seller, or Delivery interface.
  - Employees cannot switch interfaces or businesses.
- **Admin Electron Desktop:**
  - Main API client (`admin_electron/main/apiClient.ts`) enforces normalized `role = 'admin'`.
  - Exposes dedicated Store Hub views:
    - `StoreHubRegistrationsView.tsx` (Owner & Designated Manager review)
    - `StoreHubAccountTransitionsView.tsx` (Transition case review & closeout export)
    - `StoreHubPayoutsView.tsx` (Payout destination review)
    - `UsersView.tsx` (Buyer & Manager account lifecycle with separate Store Hub relationship display)

### 7.4 Legacy Owner Identity vs. Current Legacy Seller Authorization — Cutover Conflict
The current source has a compatibility path that must be reconciled before a historical business is considered migrated:

| Current source behavior | Evidence | Conflict with target architecture | Required treatment |
|---|---|---|---|
| Fresh-schema reconciliation seeds `businesses.seller_account_id` and `businesses.legacy_source_user_id` from the same legacy Seller, then creates an active `business_memberships` row with `authority_model='LEGACY'` and `business_role='OWNER'`. | `schema.sql`, deterministic legacy reconciliation inserts for `businesses` and `business_memberships` (§ lines near the `Deterministic legacy reconciliation` comment). | The legacy Seller identity is simultaneously the historical commerce actor/resource owner and an active legacy OWNER relationship. That does not make it a Store Hub Manager, but it can preserve legacy operational access. | Treat these fields/rows as legacy compatibility evidence only. Do not infer legal ownership from either field alone, and do not promote the row to `authority_model='STORE_HUB'` or a Manager relationship. Verify the seeded mapping against the approved Owner evidence before closeout. |
| `BusinessRepository.findActiveMembershipsForUser` requires a legacy Seller account and active business membership; it joins the business through `seller_account_id`, allows `business_role='OWNER'` (or a verified business), and returns the selected business as seller context. Seller middleware sets `req.currentBusiness` and `req.sellerResourceOwnerId` from that result. | `backend/src/repositories/BusinessRepository.cjs`; `backend/src/middleware/storeHubBusinessAccess.cjs`. | Leaving the legacy account `role='seller'` and its membership unchanged can leave legacy Seller workflows operational after the target Manager is provisioned. The statement “legacy Seller login is not Owner access” must not be interpreted to mean the current login has no business operations, nor should legacy routes become Store Hub Manager powers. | The per-business cutover must specify the exact point at which legacy Seller capabilities are retained, restricted, or retired and how the Manager assumes Store Hub operations. Do not activate the target Manager/cut over business operations while that disposition is unspecified. Any account role/access mutation remains gated by the approved case-review and execution policy. |

**Current conclusion:** migration of eligible existing businesses is required, and the accountless Owner-request channel and staged cutover model are now selected as target design. Current source still lacks the existing-business intake/verification workflow and can preserve legacy Seller operations through the legacy Owner relation. Those implementation, security, and case-authorization gates remain open. The plan resolves the target direction; it does not claim current account authorization is aligned or authorize code or data changes.

---

## 8. Dependency-Ordered Implementation and Release Sequence

Execution must proceed through strict, non-bypassable gates:

```
[Gate 0: Doc & Contract Freeze (DECISION-READY / BLOCKED)]
             |
             v
[Gate 1: Disposable DB Validation (PENDING / NOT RUN)]
             |
             v
[Gate 2: Auth & Role Consumer Matrix (PENDING / NOT RUN)]
             |
             v
[Gate 3: Phase C Written Authorization (BLOCKED / NOT AUTHORIZED)]
             |
             v
[Gate 4: Dry-Run Rehearsal on Clone (BLOCKED / NOT RUN)]
             |
             v
[Gate 5: Production Backup & Go/No-Go (BLOCKED / NOT AUTHORIZED)]
             |
             v
[Gate 6: Controlled Atomic Execution (BLOCKED / NOT AUTHORIZED)]
             |
             v
[Gate 7: Post-Migration Reconciliation Closeout (BLOCKED / NOT AUTHORIZED)]
```

### Gate 0: Documentation & Contract Alignment (IN PROGRESS / BLOCKED)
- **Status:** **IN PROGRESS / BLOCKED** (The linked model and target intake channel are selected; the legacy existing-business request contract and capability handoff are not yet specified/implemented and the authorization evidence is not in place.)
- **Exit Criteria:**
  1. Governing documents agree that each legacy business is one linked reconciliation package covering Owner mapping, Manager designation/provisioning, legacy account disposition, historical record attribution, and the legacy capability handoff.
  2. Specify the public accountless Existing Business Transition Request, Owner proofing, exact-match rules, Admin review and audit, duplicate/conflict handling, and failure/correction states.
  3. Specify access/retention, escalation and closeout ownership, and the exact legacy Seller capability cutoff in the same per-business package.
- **Blocker:** The chosen target channel requires contract and security design, then implementation and verification; actual Owner submissions and account transitions still require the applicable case review and execution authorization.

### Gate 1: Disposable-Database Schema & Migration Validation
- **Status:** **PENDING / NOT RUN**
- **Criteria:** Apply all migrations (`20261011_*`) in dependency order to a clean, isolated, disposable local PostgreSQL database.
- **Verification:**
  1. Forward migrations execute cleanly with zero warnings.
  2. Verify all constraints, triggers, sequences, and indexes.
  3. Run reverse down migrations (`*.down.sql`) and confirm clean rollback to baseline schema.
  4. Confirm down migration `20261011_store_hub_global_account_role.down.sql` correctly aborts if any `store_hub` accounts exist.
- **Exit Evidence:** Migration run logs, schema diff verification, down-migration replay logs.

### Gate 2: Auth Matrix and Role-Consumer Verification
- **Status:** **PENDING / NOT RUN**
- **Criteria:** Execute automated test suite validating the complete matrix of 4 global roles across all portals and endpoints:
  - Buyer accessing Buyer Website: ALLOWED.
  - Buyer accessing Store Hub or Admin: DENIED (fail-closed).
  - Store Hub accessing Store Hub (by Employee ID): ALLOWED to matching interface.
  - Store Hub accessing Buyer Website or Admin: DENIED.
  - Suspended account accessing any endpoint: DENIED (HTTP 403/401).
  - Stale session token (mismatched `tokenVersion`): DENIED (HTTP 401).
- **Exit Evidence:** Test execution logs, route-level assertion reports.

### Gate 3: Phase C Written Intake & Case Review Authorization
- **Status:** **BLOCKED / NOT AUTHORIZED**
- **Criteria:** Designated platform authority issues signed, dated written authorization (§6.1) naming:
  - Authorized real-case dataset and snapshot hash.
  - Primary business-verification reviewer and independent senior appeal reviewer.
  - Maximum review volume and review date window.
- **Exit Evidence:** Signed Phase C authorization record. Zero case adjudication occurs prior to this gate.

### Gate 4: Migration Dry-Run & Rehearsal on Database Clone
- **Status:** **BLOCKED / NOT RUN**
- **Criteria:** Execute migration rehearsal against an isolated restore copy of the authorized database snapshot:
  - Populate approved case transitions.
  - Run the transition migration script consuming only approved case records.
  - Validate that changed rows match approved cases exactly ($N_{\text{changed}} = N_{\text{approved}}$).
  - Verify zero writes to unapproved accounts ($N_{\text{unapproved\_writes}} = 0$).
  - Exercise rollback and verify restore point recovery.
- **Exit Evidence:** Dry-run reconciliation report, cryptographic row checksums before and after.

### Gate 5: Production Authorization & Pre-Execution Backup
- **Status:** **BLOCKED / NOT AUTHORIZED**
- **Criteria:**
  1. Formal written go/no-go approval from Platform Governance and System Owner.
  2. Capture verified, immutable Neon database snapshot immediately prior to change window.
  3. Validate snapshot restore capability on an isolated non-default branch.
  4. Confirm operational stop conditions, incident commander, and rollback owner.
- **Exit Evidence:** Signed release authorization, Neon snapshot ID and verification timestamp.

### Gate 6: Controlled Production Execution
- **Status:** **BLOCKED / NOT AUTHORIZED**
- **Criteria:**
  1. Enter scheduled maintenance window.
  2. Apply prepared migrations in single transaction.
  3. Apply approved transition batch in single transaction.
  4. Invalidate affected user sessions by bumping `auth_token_version`.
- **Exit Evidence:** Execution transaction log, row mutation count matching approved batch.

### Gate 7: Post-Migration Reconciliation Closeout
- **Status:** **BLOCKED / NOT AUTHORIZED**
- **Criteria:**
  1. Execute read-only inventory query against production.
  2. Reconcile production state against pre-migration baseline and approved case ledger.
  3. Confirm zero orphaned businesses, zero cross-business bindings, and 100% one-to-one mapping.
  4. Export final signed reconciliation closeout report.
- **Exit Evidence:** Signed Reconciliation Closeout Report (`reconciliationStatus = 'COMPLETE'`).

---

## 9. Confirmed Decisions vs. Unresolved Questions & Blockers

### 9.1 Confirmed Architecture Decisions (Resolved)
- **Integrated case boundary:** each legacy business is reconciled as one linked package covering legacy registrant-to-Owner metadata, designated Manager submission/provisioning, legacy Seller identity/access disposition, and historical commerce attribution. No sub-part alone closes or authorizes execution of the business migration.
- **Owner identity model:** Legacy Seller maps to business legal Owner record (one-time data migration). Owner has no Store Hub operating account.
- **Legacy Seller login boundary:** Legacy Seller login is **not** Owner access.
- **Account transition gating:** Any change to legacy Seller user role requires Phase C case adjudication gates; no automatic role mutation.
- **Manager provisioning:** Designated Manager employee receives Employee ID setup code issued by Admin (Store Hub & Account Operations).
- **Mutually exclusive 4-role model:** `buyer`, `seller`, `store_hub`, `admin`.
- **Admin functional teams:** Six teams, with Store Hub & Account Operations owning Store Hub management and Buyer/Manager accounts.
- **Store Hub sign-in:** Sequential 9-digit Store Hub Employee ID (`SH-XXXXXXXXX`).
- **Invariants:** Sole active Manager per business; single business binding per employee across Seller and Delivery tables.
- **Audit integrity:** Append-only case events and status events; transition cases enforce `account_unchanged = TRUE`.

### 9.2 Unresolved Policy and Data Questions (Remaining Blockers)
1. **Legacy Owner intake implementation:** The accountless Existing Business Transition Request channel is selected as the target design. Its API/schema, exact identifiers, Owner proofing, Admin queue, security controls, retention, correction and escalation path, and process owners are not implemented or verified. This is a Gate 0 blocker.
2. **Legacy Owner and Manager evidence:** Candidate business links do not establish legal ownership by themselves. The authoritative evidence standard and handling of mismatches, multiple businesses, unavailable Owners, and changed contact details remain to be approved.
3. **Legacy Seller capability handoff:** Target cutover occurs per business only after Owner/Manager evidence, required case-specific account review, Manager setup, and historical attribution checks. At cutover, Store Hub Manager/member relationships become the operational authority and the legacy Seller business relationship/capability is retired for that business while historical `seller_id` attribution remains. The enforcement path is not implemented. Any account-role/login change remains subject to the existing case-specific review, appeal, and execution gates; no automatic conversion or removal is authorized here.
4. **Phase C authorization and reviewer appointments:** Written authorization remains `NOT_ISSUED`; no authorized real-case dataset, snapshot reference, provenance, dataset owner, primary reviewer, or independent senior appeal reviewer has been established.
5. **Package operations:** Named intake, reconciliation, escalation, closeout, security, retention, and incident owners plus review volume/start-stop conditions remain unresolved.
6. **Separate architecture/release questions:** Institutional solo-developer overlap, Finance payout permission, dual-persona policy, and deployed database parity remain outside this legacy reconciliation plan's decision scope and retain their status in the governing records.

---

## 10. Strict Execution & Authorization Boundaries

To prevent unauthorized system modification:
1. **No Code Changes:** This document authorizes no modifications to application code, controllers, services, repositories, or UI components.
2. **No Schema / Database Changes:** No SQL migrations may be applied to staging, preview, hosted, or production databases under this document.
3. **No Account Mutations:** No user, business, or membership record may be updated, converted, or deleted.
4. **No Runtime Gate Changes:** All Delivery runtime gates and Store Hub release gates remain strictly `CLOSED`.
5. **No Stakeholder Contact:** No emails, setup invitations, or notifications may be dispatched to real users or merchants.
6. **Authorization Limit:** Implementation and execution remain unauthorized until explicit, scoped authorization is granted by the system owner.
