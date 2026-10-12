# Store Hub and Business Workforce Architecture — Planning Revision

**Date:** 2026-09-27 (Asia/Manila)  
**Status:** User-directed architecture record. The role and lifecycle decisions below are recorded. The recommended defaults in the technical plan were approved by the user on 2026-09-27; Stage 0 baseline and consumer inventory is complete, and Stage 1 is in progress.  

## Amendment — 2026-10-11 Owner, Manager, and Employee ID clarification

This dated user clarification supersedes conflicting earlier statements in this document about who registers a business, who becomes its Manager, and how legacy Seller registrants map during one-time migration:

Treat each historical business as **one linked legacy-account reconciliation package**, not three independently executable decisions. The package records Owner mapping, designated Manager submission/provisioning, legacy Seller identity/access disposition, and historical commerce attribution together. The linked outcomes below may have distinct technical controls, but no partial outcome closes or authorizes the business migration.
1. **Linked outcome 1 — Mapping Legacy Seller Registrant to Legal Owner Record (Metadata Migration):**
   - The business Owner is recorded as the legal/business owner in database metadata and is not a TrustNest operating account (no Store Hub interface: no Manager, Seller, or Delivery access).
   - A legacy Seller registrant maps to the legacy business Owner record in a one-time data migration, **not** to the operational Manager account. This is strictly a one-time migration rule, not a live, automatic role-conversion rule.
2. **Linked outcome 2 — Legacy Seller Account Role and Login Access Handling:**
   - Mapping a legacy Seller to the legal Owner record does **not** alter that individual's user account (`users.role = 'seller'`) or login access.
   - Any change to that individual's user account role or login access is a separate decision governed strictly by existing case-review and authorization gates (Phase C readiness, authorization, primary decision, single senior appeal).
   - **The legacy Seller login must NEVER be treated as Owner access.** Legacy Seller credentials confer no Store Hub access, no Admin access, and no authority to submit Manager information or approve business modifications.
3. **Linked outcome 3 — Provisioning the Designated Manager through the Selected Accountless Intake Design:**
   - The legal Owner supplies the designated Manager employee's information to TrustNest Admin.
   - Admin (**Store Hub & Account Operations**) provisions the Manager account by issuing an expiring, single-use setup code with a unique Store Hub Employee ID (`SH-XXXXXXXXX`).
   - The designated Manager redeems the setup code and receives global `users.role = 'store_hub'` and the sole active `MANAGER` relationship.
   - **Selected target channel (2026-10-12):** an accountless **Existing Business Transition Request** in the public Store Hub Owner application, routed to the Admin review queue. It reuses the public Owner-submission pattern but must identify a candidate existing business, collect Owner/business evidence and designated Manager details, and verify control of the Owner contact channel. A candidate reference is not authoritative ownership; Admin matching/review is required before any authoritative Owner/business link or Manager invitation is created. The Owner receives no TrustNest operating account, and the legacy Seller login is not used as Owner access.
   - **Implementation/security blocker:** the current public registration flow creates new businesses and does not implement this existing-business request. Duplicate, ambiguous, unmatched, or conflicting requests must remain blocked without data or account mutation. Exact identifiers, evidence handling, Admin review, audit, correction, retention, and escalation contracts remain to be implemented and reviewed.

**Cutover blocker:** The current schema and legacy Seller repository can preserve active Seller operations through `businesses.seller_account_id` and an active `LEGACY/OWNER` membership. This is not Store Hub Manager access, but it means the legacy account may retain legacy business capabilities. The one linked reconciliation package must define the legacy-capability cutoff and Manager handoff before closing or activating the migrated business. The existing account transition policy still governs any account-role mutation.

**Existing-business migration decision:** Existing eligible businesses are in scope and must transition to the Store Hub operating model; permanent legacy Seller operation is not the target because all Seller and Delivery employees must operate through Store Hub business memberships. Migration is staged per business. A business with missing or disputed Owner evidence, no verified Owner-designated Manager, or an unresolved required account-review case remains on its current legacy path, unchanged and marked `BLOCKED`; it is not partially activated in Store Hub and is not treated as permanently grandfathered.

- A Manager creates and governs Seller and Delivery employee accounts: exactly one workforce role per account; Manager may activate, suspend, or revoke those accounts. Admin governs Buyer and Manager accounts. Backend authorization must enforce the distinct boundaries.
- Manager, Seller, and Delivery employees sign in with a Store Hub Employee ID. Email is for contact and recovery, not the primary sign-in identifier. Store Hub Employee IDs are distinct from Admin IDs.
- Seller employees act on business-scoped products, orders, and payout information. `business_id` is the tenant/authorization scope; `seller_id` remains actor attribution where required and is not a claim of legal or technical ownership.

The 2026-10-10 review-only transition policy remains the governing policy for any actual case-specific account transition until separately superseded through its approval process. This clarification defines the desired business model and one-time legacy mapping; it does not itself authorize data migration, real-case review, hosted access, or release. The authoritative, dependency-ordered reconciliation and release sequence is established in [Store Hub Account Migration and Release Plan](Store_Hub_Account_Migration_and_Release_Plan.md).

**Implementation reconciliation — 2026-10-11, status superseded 2026-10-12:** Employee ID sign-in and Manager-controlled Seller/Delivery account lifecycle are foundation work only. Existing registration still binds its authenticated submitter as Manager, the selected accountless legacy-business intake and Manager account creation are not implemented, Admin Buyer/Manager lifecycle is incomplete, and legacy Seller-to-Owner mapping has not been implemented. These remain explicit core conflicts; the code must not be represented as fully aligned until resolved.

**Implementation increment — 2026-10-11:** Admin Electron account controls now distinguish Buyer/Store Hub Manager account activation state (`ACTIVE`/`SUSPENDED`) from identity verification, business verification, and Seller/Delivery workforce membership state. Only Buyer accounts and Store Hub identities with a Manager relationship are eligible. Status changes require a reason, are recorded in `admin_user_account_status_events`, and increment `auth_token_version`; authentication rejects suspended accounts. Admin navigation now labels the merchant area “Store Hub Management” and the account directory “Buyer & Manager Accounts.” The additive migration is prepared but not applied; this is local source/schema work only and does not authorize hosted changes. Existing owner-to-Admin designation, legacy Seller-to-Owner data mapping, and real-case transitions remain incomplete.

**Admin team ownership decision — 2026-10-11:** The user approved six functional teams. Team 3 is renamed **Marketplace & Catalog** and retains legacy Seller approval and Products. A new **Store Hub & Account Operations** team owns the Store Hub Management module and Buyer & Manager Accounts. **Platform Governance** retains internal Admin team/assignment governance and no longer owns the Buyer/Manager account module. Store Hub recovery-case adjudication remains with Trust, Safety & Resolution under its existing two-role authority decision. Existing Admin personnel are not automatically moved to the new team; the team-structure migration renames old Merchant & Catalog assignment references but creates no personnel assignment.

## Amendment — 2026-10-10 account-role decision

**Superseding decision:** Store Hub-only accounts use the distinct global `users.role = 'store_hub'`. `buyer` is reserved for Buyer Website shoppers, and `admin` remains the separate Admin Electron identity. Within Store Hub, an active business-scoped relationship (`MANAGER`, `SELLER`, or `DELIVERY_WORKER`) and business lifecycle state determine the actor’s authority. The global `store_hub` value identifies the account/portal boundary; it grants no business access or operational permission.

A person who completes Store Hub business registration or redeems a Store Hub workforce invitation uses Store Hub only under this mutually exclusive role model; Buyer Website access is not retained. Preserve the identity and history when making an authorized transition. Do not bulk-convert existing Buyer or legacy Seller users based on role, email, ownership label, or seller approval; resolve each legacy business/account binding from reviewed evidence. This amendment supersedes earlier global-role assumptions in this record, including global `seller` for Store Hub workforce and Manager-as-`buyer`. It does not change the common Store Hub login, one active Manager per business, legal-owner separation, business-verification gates, escrow boundary, or closed Delivery runtime gates. No schema or source change is authorized by this amendment.

**Transition procedure — approved review policy (2026-10-10):** New Store Hub registration and newly created workforce identities may be established as `store_hub` only in the same transaction as their initial Manager/workforce relationship and registration/invitation completion. An existing `store_hub` identity may accept a reviewed, recipient-bound invitation only when active/conflicting business bindings are absent. Existing Buyer and legacy Seller identities remain unchanged and are not eligible for automatic conversion. A case-specific transition is decided by a TrustNest Admin with business-verification authority; the requester, invited Manager, and account subject cannot approve it. Review requires proof of account control and evidence of the intended business relationship. Manager cases require registration and verified legal-owner/authorized-representative evidence; Seller/Delivery Worker cases require a valid Manager invitation and proof of control of its bound contact channel. A different, more senior reviewer hears one appeal with new or corrected evidence. Conflicting evidence, disputed ownership, or reviewer disagreement leaves the account unchanged and escalates to the senior business-verification authority. The decision and rationale are recorded in an access-controlled audit record. If approved, the transition preserves user ID, password, and history; atomically changes the global role and creates the approved relationship; ends Buyer Website/legacy Seller access; and invalidates stale sessions/claims. Existing `admin`, deleted/locked, conflicting, or unsupported identities fail closed for Store Hub attachment. This approved policy does not authorize an inventory run, source/schema changes, account migration, or hosted access.
**Roadmap:** The frozen Delivery Master Job Roadmap is unchanged. This revision creates no job number, reopens no historical Job, changes no schema/source, and opens no runtime gate.  
**Supersedes for current planning:** Conflicting Seller Employee / Seller Portal workforce assumptions in the Delivery Worker blueprint, account plan, approved post-closure proposal, and Stage B contract. Those records remain historical evidence of the earlier design and its approval; they do not describe the current target.

## 1. User-confirmed decisions

| Topic | Decision |
|---|---|
| Business portal name | Rename the Seller Portal experience to **Store Hub**. Store Hub serves the people authorized to operate the registered shop. |
| Registration split | The public Seller registration entry becomes Business Shop Registration for the shop registrant, who becomes initial Manager. Employees do not create accounts through public Store Hub registration; their Manager provisions them. |
| Initial Manager | The person who submits the business shop registration becomes that shop's initial Manager. No separate request to access the shop is required because the registration flow attaches the registrant to the business. |
| Manager count | Exactly one Manager account may be active for a business. The Manager cannot create another Manager account. |
| Manager powers | The Manager creates Seller accounts and Delivery Worker accounts and can set up these accounts while legal business verification is pending. |
| Pending legal verification | Account setup is allowed; selling and delivery operations remain unavailable until legal verification succeeds. |
| Seller powers confirmed so far | Sellers assign delivery tasks. Sellers may access payout functions. |
| Escrow | Escrow is separate from payouts and remains under TrustNest's authorized Finance/Admin authority, not Store Hub Seller or Manager access. |
| Delivery Worker | The Manager creates/provisions the worker account. Workers use the common Store Hub login, then enter a Delivery-specific interface. They execute only delivery work assigned to them. |
| Account setup credential | Use a single-use setup code/link. The user redeems it and establishes their own durable credentials. The Manager must not receive a reusable password. |
| Manager recovery | The Manager may request recovery through TrustNest Administration and provide business-relationship evidence. The registered business Owner may provide an alternate recovery code. If that code is lost, the Owner must prove legal ownership to TrustNest Administration. The Owner does not thereby receive Store Hub operational access. |

The former Owner/Manager/Staff membership vocabulary is not the target access model. The new business-scoped Store Hub membership vocabulary is **MANAGER** and **SELLER**; Delivery Worker is a separate business-scoped worker relationship and Delivery-only authorization context. Legal ownership remains business-registration data, not a Store Hub operational role. The new `MANAGER` label is a deliberate new role and must not be treated as continuation of legacy Owner/Manager/Staff permissions.

## 2. Target account and permission model

| Principal | Business relationship | Store Hub interface after common login | Confirmed authority | Must not imply |
|---|---|---|---|---|
| Manager | Exactly one current Manager membership per business, assigned to the shop registrant | Manager interface | Create Seller and Delivery Worker accounts; account setup while business is pending; sole Manager recovery/administration subject to verified rules | Seller interface or Seller work permissions, Delivery execution, escrow administration, legal-owner status, ability to create another Manager |
| Seller | One or more Seller memberships, created by the Manager | Seller interface | Assign an existing delivery task to an eligible worker; payout access | Manager interface or account administration; access to escrow controls; delivery execution; cross-business access |
| Delivery Worker | Business-scoped worker membership created through Manager provisioning | Delivery interface | View/respond to own assignments; execute assigned delivery work allowed by policy/gates | Seller or Manager interfaces/permissions, task self-assignment, payout, escrow, QR or dispute authority |
| Business Owner | Legal ownership/authorized-party records held by business verification | No Store Hub interface solely due to ownership | May provide recovery authorization/code and prove ownership to TrustNest Administration | Routine Store Hub work, a second active Manager, or automatic Seller/Delivery access |
| TrustNest Finance/Admin | Existing governed admin identity and permission model | Admin system | Escrow review and explicitly permissioned release/refund/freeze/adjustment operations | Store Hub business operations or ungoverned escrow authority |

### Common Store Hub login and role-specific interfaces

All employees of registered businesses use one Store Hub login portal. A Manager-created Seller or Delivery Worker account is bound to that business and relationship type during provisioning. After authentication, the server recognizes the account's business relationship and automatically routes it to the matching interface: Manager, Seller, or Delivery. Each interface exposes only its role's features. Managers cannot enter Seller or Delivery screens; Sellers cannot enter Manager or Delivery screens; Delivery Workers cannot enter Seller or Manager screens. This is one login experience with separate role interfaces, not separate login portals. Employees do not self-register and do not choose their employer's business during login.

The current application has global `users.role` values and separate business relationships. Under the 2026-10-10 decision above, the target has two independent authorization dimensions: global `users.role = 'store_hub'` marks a Store Hub-only account/portal boundary, while exactly one active business-scoped relationship (`MANAGER`, `SELLER`, or `DELIVERY_WORKER`) plus current business eligibility and action policy determines operational authority. The global role, URL, or client-selected interface alone grants no business access. Manager-created workforce accounts are bound to their business and relationship type; login automatically resolves that binding. There is no business or role chooser. If a duplicate or conflicting binding is detected, Store Hub blocks access and requires reviewed account resolution rather than choosing a context. The server resolves the active relationship, business, and action for every protected request.

## 3. Registration, verification, and access lifecycle

1. The shop registrant completes Business Shop Registration using or creating their own TrustNest identity. Individual Seller and Delivery Worker employees do not self-register through this public path.
2. When the shop record is successfully created, bind that registrant as the shop's sole initial `MANAGER`. This is a registration-originated relationship; it is not a later access request.
3. The business starts in a pending legal-verification state. The Manager may prepare Seller/Delivery Worker accounts, but those accounts and all selling/delivery operations remain non-operational until the business passes legal verification.
4. On successful legal verification, activate permitted Store Hub operations under server-side business status checks. Account setup does not bypass verification.
5. If legal verification is rejected, suspend or revoke pending invitations and keep the shop and its workforce unable to perform business operations. Preserve audit/history; define any appeal/re-submission flow in the registration architecture.
6. A Seller assigns an existing governed delivery task to one active worker relationship in the same business. The Worker cannot self-claim or create a task. On decline, preserve the task and history and return it to the Seller's needs-assignment queue for manual reassignment.

## 4. Account setup security

The Manager initiates account creation by entering the intended worker's account identifier and required profile/contact details. The system issues a high-entropy, single-use, expiring setup token/code, stores only its hash, binds it to the intended business, account type, and normalized recipient identifier, and records who initiated it. The Manager may deliver the one-time setup code in person or through an approved channel; it is not a durable password.

The worker redeems the code, proves control of the bound contact channel, and chooses their own username/password (or uses the verified email as login if that is the chosen identity policy). The setup token is consumed atomically and cannot be replayed or used for a different role/business. For a newly created identity, account creation, `store_hub` assignment, relationship creation, and invitation consumption are one transaction. For an existing identity, preserve its user ID, password, and history; after proving control and passing reviewed legacy-identity checks, atomically transition its global role to `store_hub`, create the single eligible business relationship, consume the invitation, and invalidate pre-transition sessions/portal claims. A failed transaction leaves the prior identity and invitation state intact. Passwords remain one-way hashed; they are never visible to the Manager, returned by APIs, included in logs, or recoverable by Support. A Manager can revoke or reissue an invitation, but cannot inspect or reset a worker's current password.

For Manager-provisioned accounts, reuse an existing TrustNest identity only if it is not already bound to another Store Hub business and its current account/business state is eligible under the reviewed compatibility policy. A conflicting Store Hub or legacy business binding is rejected for reviewed account resolution; Store Hub does not present a business chooser. The single-use invitation establishes the employment relationship. Existing credentials are preserved; the recipient sets a password only when completing setup for a newly created identity or a separately authorized recovery.

## 5. Sole Manager recovery and Owner fallback

The recovery process must preserve exactly one active Manager membership at all times.

1. The Manager starts recovery with TrustNest Administration, proves control of their identity, and supplies evidence that ties them to the registered business/Manager registration record.
2. If the Manager cannot meet that proof path, the legal Owner may provide the business recovery code to authorize a recovery/Manager transfer. This is recovery authority only; it does not create Store Hub access for the Owner.
3. If the code is lost, the Owner requests code replacement through TrustNest Administration and supplies the strict legal-ownership evidence required by business verification.
4. Upon approval, atomically recover the existing Manager identity or transfer the sole Manager membership to the verified successor, revoke prior sessions/setup tokens as appropriate, rotate the recovery code, and audit the decision. Never create a second concurrent Manager.

Recommended code controls: generate a high-entropy one-time code; display it only at issuance; store only a cryptographic hash; rate-limit attempts; bind it to the business and recovery purpose; expire/rotate it; and require a reasoned, audited recovery event. Exact proof types, reviewers, service-level flow, whether a code can be used once or only initiate an admin case, and emergency escalation are still design decisions. The code must not be a permanent password or direct unrestricted portal login.

## 6. Financial boundary: payouts versus escrow

Payout access concerns the Seller's own payout information or initiating/monitoring a transfer of funds already available to that business. The exact Seller and Manager payout actions remain to be specified.

Escrow concerns order-level funds held pending delivery/receipt or dispute conditions. Current source contains escrow tables and services, admin escrow APIs, a web admin escrow page, and a Payments & Finance screen in the legacy Python Admin System. The newer Electron Admin Desktop lists Payments but currently marks that module inactive. This is repository evidence, not proof of current production runtime or financial-provider behavior. Store Hub roles receive no escrow release, refund, freeze, or adjustment authority from this revision.

## 7. Current repository reconciliation

The following is current implementation evidence, not the future design:

- `schema.sql` currently defines `business_memberships.business_role` as `OWNER`, `MANAGER`, or `STAFF`; `seller_invitations` issues `MANAGER` or `STAFF` memberships.
- Seller portal middleware currently requires global seller access plus an active business membership and uses membership role data in existing services. Many Seller features rely on the old model.
- Current seller invitations are not the approved Store Hub account-setup flow and do not meet the new single-Manager or single-use setup-code design.
- Existing Owner, Manager, Staff, Seller, and Delivery Actor records/routes must not be bulk-renamed or mapped to the new model by guess. Existing business migration requires a per-business reconciliation and legal/registration evidence policy.
- The earlier Delivery Worker UI/backend changes are pre-existing dirty/untracked work. They do not implement this revised model merely by existing and must be reviewed before any overlapping edit.
- The canonical Delivery invariants remain: governed task creation only, `(order_id, obligation_key)` uniqueness and `standard_delivery`, immutable business identity, Order State Service ownership and Application Transition Boundary, A/B/C plus one future Delivery writer D, Task → active Assignment(s) → Order lock order, reservation-first idempotency/fencing, evidence limits, and the five runtime gates remaining CLOSED.

## 8. Revised technical plan and implementation boundary

The earlier Delivery Worker post-closure proposal excluded the Store Hub employee/account architecture. These new decisions supersede that exclusion for planning, but they do not silently authorize code changes or open the old Stage C entry gate. The prior Stage B PASS applied to its former Seller Employee authority-provider design; it is not a PASS for this revised Store Hub model.

The revised technical plan now covers:

1. Store Hub role/permission matrix, including Seller access outside delivery assignment and payout functions.
2. Business registration, initial Manager creation, legal-verification-pending permissions, rejection, and verified-shop activation.
3. New MANAGER/SELLER membership schema, uniqueness for the sole Manager, audit and concurrency, and a safe migration/reconciliation path for existing businesses/users.
4. Seller/Delivery account provisioning, one-time setup-code delivery/replay/expiry/recovery, duplicate identity handling, and business-scoped sessions.
5. Sole Manager recovery through TrustNest Administration and the Owner recovery-code fallback, including proof, rotation, and audit requirements.
6. Store Hub naming/routes and role-aware UI, Seller assignment and payout interfaces, and Delivery Worker portal boundaries.
7. Backend/API authorization, financial/escrow separation, existing Delivery invariants, disposable database verification, security tests, and rollout gates.

The remaining policy choices are not omitted; the technical plan proposes a concrete default for each and lists them in an approval checklist. In particular:

1. Seller access to day-to-day Store Hub areas and account/business settings.
2. Seller versus Manager payout read/write actions; escrow remains excluded.
3. Existing-business mapping and handling of ambiguous legacy identities.
4. Recovery proof, review, one-time code use/rotation, and Manager transfer.
5. Login identity reuse, common Store Hub authentication with role-specific post-login routing, and whether the common portal needs a new URL/domain.
6. Pending/rejected business handling for invitations and existing identities.

**Current decision:** The revised technical plan and recommended defaults are approved by the user on 2026-09-27, including the common Store Hub login and isolated Manager, Seller, and Delivery interfaces. Stage 0 is complete; Stage 1 data-model foundation is in progress. Keep runtime gates CLOSED and the frozen roadmap unchanged.
