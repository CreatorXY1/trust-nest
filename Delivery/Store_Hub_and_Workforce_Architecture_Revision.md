# Store Hub and Business Workforce Architecture — Planning Revision

**Date:** 2026-09-27 (Asia/Manila)  
**Status:** User-directed architecture record. The role and lifecycle decisions below are recorded. The recommended defaults in the technical plan were approved by the user on 2026-09-27; Stage 0 baseline and consumer inventory is complete, and Stage 1 is in progress.  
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

The current application has a global `users.role = 'seller'` and a separate `business_memberships.business_role`. The target role is business-scoped: `MANAGER`, `SELLER`, or a distinct Delivery Worker relationship. A global role, URL, or client-selected interface is not authorization. Manager-created workforce accounts are bound to their business and relationship type; login automatically resolves that binding. There is no business or role chooser. If a duplicate or conflicting binding is detected, Store Hub blocks access and requires account resolution rather than choosing a context. The server resolves the active relationship, business, and action for every protected request.

## 3. Registration, verification, and access lifecycle

1. The shop registrant completes Business Shop Registration using or creating their own TrustNest identity. Individual Seller and Delivery Worker employees do not self-register through this public path.
2. When the shop record is successfully created, bind that registrant as the shop's sole initial `MANAGER`. This is a registration-originated relationship; it is not a later access request.
3. The business starts in a pending legal-verification state. The Manager may prepare Seller/Delivery Worker accounts, but those accounts and all selling/delivery operations remain non-operational until the business passes legal verification.
4. On successful legal verification, activate permitted Store Hub operations under server-side business status checks. Account setup does not bypass verification.
5. If legal verification is rejected, suspend or revoke pending invitations and keep the shop and its workforce unable to perform business operations. Preserve audit/history; define any appeal/re-submission flow in the registration architecture.
6. A Seller assigns an existing governed delivery task to one active worker relationship in the same business. The Worker cannot self-claim or create a task. On decline, preserve the task and history and return it to the Seller's needs-assignment queue for manual reassignment.

## 4. Account setup security

The Manager initiates account creation by entering the intended worker's account identifier and required profile/contact details. The system issues a high-entropy, single-use, expiring setup token/code, stores only its hash, binds it to the intended business, account type, and normalized recipient identifier, and records who initiated it. The Manager may deliver the one-time setup code in person or through an approved channel; it is not a durable password.

The worker redeems the code, proves control of the bound contact channel, and chooses their own username/password (or uses the verified email as login if that is the chosen identity policy). The setup token is consumed atomically and cannot be replayed or used for a different role/business. Passwords remain one-way hashed; they are never visible to the Manager, returned by APIs, included in logs, or recoverable by Support. A Manager can revoke or reissue an invitation, but cannot inspect or reset a worker's current password.

For Manager-provisioned accounts, reuse an existing TrustNest identity only if it is not already bound to another Store Hub business. A conflicting binding is rejected for reviewed account resolution; Store Hub does not present a business chooser. The single-use invitation establishes the employment relationship; the recipient sets their own password.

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
