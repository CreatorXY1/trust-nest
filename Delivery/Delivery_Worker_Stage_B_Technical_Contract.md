# Delivery Worker Change Package — Stage B Technical Contract

**Date:** 2026-09-27 (Asia/Manila)  
**Status:** Historical PASS for the earlier Seller Employee authority-provider design only. Superseded for current planning by `Store_Hub_and_Workforce_Architecture_Revision.md`; it is not implementation clearance for the revised workforce model.  
**Scope authority:** `Delivery_Worker_Stage_A_Scope_Approval_and_Baseline.md`  
**Decision proposal:** `Delivery_Worker_Post_Closure_Scope_Decision_Proposal.md`  
**Roadmap:** Frozen and unchanged. This is post-closure change control; it creates no Job number and does not revise historical Job reports.

## 1. Purpose and evidence boundary

This contract defines the implementation target for the approved Delivery Worker change package. It distinguishes repository behavior from proposed behavior. It is not evidence that any item below is implemented. No application code, schema, migration, runtime gate, hosted database, or deployment was changed for this Stage B record.

The inspected repository currently has global user roles `buyer`, `seller`, and `admin`; seller memberships use `OWNER`, `MANAGER`, and `STAFF`; Delivery assignments use `INTERNAL_USER` or `EXTERNAL_PROVIDER`; existing Delivery routes use general `auth`, and seller routes use `requireSellerType('business')`. Login currently accepts only `buyer` and `seller`; OTP sessions remember that portal, while the JWT signer has no portal-purpose claim. `delivery_assignments` has no worker-membership foreign key. The current decline command takes a reason but does not bind verified contact information. The current schema stores user email/phone verification state. Canonical Delivery gate rows include `CAPABILITY_MANAGEMENT` and `DELIVERY_COMPLETION`, both CLOSED. The Seller Employee identity/search/employment-proof authority described by the user's future Seller Portal architecture is not present in the inspected repository.

Primary evidence: `schema.sql` (`users`, `business_memberships`, Delivery gate/capability/task/assignment tables); `backend/src/services/AuthService.cjs` (`login`, `verifyOtp`); `backend/middleware/auth.cjs` (`auth`, `signToken`); `backend/src/routes/deliveryTask.routes.cjs`; `backend/src/services/DeliveryAuthorizationService.cjs`; `backend/src/utils/secureData.cjs`; and the relevant current Seller invitation route/service. Pre-existing dirty application files listed in Stage A remain protected and were not treated as evidence of completed behavior.

The protected UI/backend edits were also inspected for integration conflicts. The untracked worker login currently calls the shared Seller login (`portal: 'seller'`); the worker page calls actor-task APIs using general auth; and the protected Seller Delivery workspace uses active Delivery Actor capability lists and `targetUserId` assignment bodies, with Owner/Manager checks in its matching dirty service changes. Those are legacy/pre-existing UI and backend edits, not implementation of this contract. They must be migrated behind Delivery-purpose auth and the Seller Employee adapter before they can be accepted as part of this change. The local masked customer-phone projection is also pre-existing and uncommitted; it does not provide a relay and is not proof of server-authorized worker membership.

## 2. Normative terms and unchanged invariants

**MUST** is required for this change package. **MUST NOT** is prohibited. **Unavailable** means the server rejects the operation; a hidden or disabled UI control is not authorization.

Preserve without reinterpretation:

- One governed task creator: `createTaskForObligation()`; uniqueness `(order_id, obligation_key)`; canonical key `standard_delivery`.
- Outcome B immutable business identity and fail-closed unresolved historical order items.
- Order State Service ownership and Application Transition Boundary for cross-domain order transitions.
- Existing successful-delivery writers A/B/C plus one future Delivery writer D; no fifth success writer.
- Separate buyer QR, escrow/payment, and dispute authority.
- Existing-task lock order Task → current/active Assignment(s) → Order.
- Subject-scoped idempotency reservation commits before domain locks; mutation transaction revalidates ownership/version, state and authorization, writes audit, and finalizes conditionally with owner/version fencing.
- Existing evidence kinds and limits, retry semantics, task/assignment lifecycle, audit, and canonical gate IDs.
- All runtime gates remain CLOSED unless a later, separately authorized verification changes one.

## 3. Identity and relationship contract

### 3.1 User identity

Reuse the existing `users` identity, password, email OTP, recovery, and token-revocation mechanisms. Do not create a second password database or a new global `users.role` value for Delivery. A person's buyer/seller account role MUST NOT by itself grant Delivery access. Delivery authority comes from a dedicated business-scoped active worker relationship plus a Delivery-purpose session and a current assignment.

The worker may sign in at the Delivery host using the existing email/password and OTP flow. Successful OTP must issue a Delivery-purpose session only after the server confirms at least one active worker membership. `CAPABILITY_MANAGEMENT` controls worker relationship lifecycle and worker assignment issuance; it is not a blanket login gate. A user's other portal sessions retain their own purpose and permissions.

### 3.2 Proposed worker membership table

Add an additive `delivery_worker_memberships` table:

| Column | Contract |
|---|---|
| `id` | UUID primary key |
| `business_id` | required FK to registered business, immutable |
| `user_id` | required FK to `users`, immutable |
| `status` | `ACTIVE`, `SUSPENDED`, or `REVOKED` |
| `invited_by` | required user id for audit attribution |
| `created_at`, `updated_at` | timestamps |
| `version` | positive monotonic concurrency version |
| `generation` | positive relationship generation for the `(business_id,user_id)` pair |
| `accepted_at`, `suspended_at`, `revoked_at` | nullable lifecycle timestamps with consistent-state checks |

Constraints: unique `(business_id,user_id,generation)` and unique `(id,business_id,user_id)` to support composite assignment references; a partial unique index permits only one current (`ACTIVE` or `SUSPENDED`) relationship per business/user; indexes `(user_id,status,business_id)` and `(business_id,status,created_at)`. Business/user identity and generation are immutable after creation. Reactivation of a suspended relationship increments `version` and is audited. A revoked relationship is terminal; a later invitation for the same user/business creates the next generation, leaving historical assignments attached to the revoked membership. Do not silently repurpose or backfill `delivery_capabilities` as worker membership.

### 3.3 Proposed invitation table and lifecycle

Add `delivery_worker_invitations` with UUID id, business id, normalized email, SHA-256 hash of a cryptographically random one-time token, status (`PENDING`, `ACCEPTED`, `EXPIRED`, `REVOKED`), inviter user id, expiry, creation/update timestamps, accepted user/time, and version. Never persist or return the raw token from a management API response. Deliver it only through the configured invitation channel. Enforce at most one pending invitation per `(business_id, normalized_email)` using an appropriate partial unique index.

Invitation acceptance is authenticated using the existing ordinary account session (not a Delivery-purpose token), requires a verified account email matching the invitation email, and consumes the token in the same transaction that creates the membership. The service locks the invitation, rechecks token hash/status/expiry/email, inserts one membership, marks the invite accepted, and writes audit atomically. Replays return a stable already-consumed response without creating a second membership. Wrong identity, expiry, revocation, or token mismatch never reveal whether another account exists. Rate-limit issuance and acceptance; store only the hash. If the invited person has no TrustNest account, registration uses the existing identity registration flow and must preserve the invitation context without exposing the invite token to logs or analytics.

### 3.4 Delivery session isolation

Extend the existing signed-session design with a server-issued `tokenUse: 'delivery'` (or equivalent fixed audience/purpose claim), `portal: 'delivery'`, and active business context resolved from server-side memberships. Claims are hints for routing only: each request reloads current user and membership status. No client-supplied business id establishes authority.

- Dedicated `deliveryAuth` requires a valid, non-revoked Delivery-purpose token, an active user, an active membership for the session business, and any required gate state.
- General `auth` plus buyer/seller/admin guards MUST reject a Delivery-purpose token. Delivery middleware MUST reject buyer/seller/admin-purpose tokens. This prevents a worker token from reaching Seller or Buyer APIs and prevents portal URL changes from changing authority.
- Business switching is allowed only through a server endpoint that lists the user's active worker memberships; switching issues a new Delivery-purpose token scoped to the selected business. Every business-scoped request revalidates that membership.
- Logout revokes the current token using the existing revocation mechanism. Password reset/account deletion continue to invalidate sessions according to existing policy. Suspend/revoke of a worker relationship causes immediate denial on the next request even if the JWT has not expired.
- Remembered devices must be portal-scoped as `delivery`, require successful OTP first, and be invalidated on worker-membership revocation. No trusted-device bypass may cross portal purpose.

The existing JWT has no purpose claim and general middleware accepts it broadly; this is a required implementation change, not current support.

## 4. Seller Employee authority dependency

Seller Employee is a functional principal supplied by a separately approved Seller Portal employee/business relationship source. The current Owner/Manager/Staff membership model is **not** an alias and MUST NOT be used as a fallback. This change does not design or implement Seller Employee registration, business search, employment proof, or the broader Seller Portal architecture.

Define a server-side adapter contract:

`resolveActiveSellerEmployee({ userId, businessId, client }) -> { employeeId, businessId, status, version } | null`

It must prove active employment for the exact business within the caller's transaction. A client role, email domain, UI selection, seller account claim, legacy `business_memberships` role, or old Seller invitation is not proof. Missing provider, unresolved identity, inactive employment, or provider outage fails closed. Until the separately authorized source is integrated, worker invitations, worker roster/status management, Seller task projections, assignment, reassignment, and decline-contact access return `503 SELLER_EMPLOYEE_AUTHORITY_UNAVAILABLE` (provider absent/unavailable) or `403 SELLER_EMPLOYEE_REQUIRED` (provider proves no active relationship). They must not fall back to Owner/Manager.

This dependency is a planned integration contract, not present repository capability. Seller management screens may be built only as unavailable/placeholder states until the adapter returns authoritative proof. This is a hard release dependency for Seller-side management.

## 5. Authorization matrix

| Operation | Seller Employee with active authority for task business | Delivery Worker with active membership and current assignment | Buyer / ordinary seller / other worker |
|---|---:|---:|---:|
| Invite, list, suspend, reinstate, revoke worker | Allowed only while `CAPABILITY_MANAGEMENT` is OPEN and provider proves authority | Denied | Denied |
| View same-business task queue/detail/assignment history | Allowed only with provider proof | Own assigned task projection only | Denied |
| Assign/reassign to active worker membership in same business | Allowed only with provider proof, gate/state/version checks | Denied | Denied |
| View current offer/detail | No worker execution view unless also separately signed in as worker | Own current offer only | Denied |
| Accept/decline/start/record outcome/retry/complete | Denied as execution authority | Only if the specific existing operation, state, permission and gate authorize it | Denied |
| Read decline reason and worker contact projection | Same-business Seller Employee only | May submit; cannot read seller-only projection | Denied |
| Create delivery task | Denied through public API | Denied | Denied |
| Buyer QR, escrow/payment, dispute, catalog/inventory, broad Seller management | No authority added by this package | No authority | Existing independent policies only |

There is no role inheritance between management and execution. Seller Employee status alone never authorizes execution. Delivery Worker status alone never authorizes management.

## 6. API and projection contract

Existing route names are not proof of compatibility. During implementation, update or replace route middleware and DTOs in a single reviewed route matrix. Any unlisted mutation is denied.

| API surface | Proposed contract |
|---|---|
| `POST /api/auth/login` with `portal=delivery` | Existing password and OTP flow; reject unless active worker membership exists; no direct token before OTP except a separately approved trusted-device flow scoped to delivery. |
| `POST /api/auth/verify-otp` | OTP session must preserve `delivery`; final token has delivery purpose and selected active business context. |
| `POST /api/auth/delivery/invitations/accept` | Ordinary authenticated account session; verified email/token match; atomic consume/create/audit; never accepts caller-supplied user or business identity. |
| `GET /api/delivery/me/businesses` | Delivery-purpose auth; minimal active business choices, no unrelated membership data. |
| `POST /api/delivery/session/business` | Delivery-purpose auth; requested business must be one of the user's active worker memberships; issue replacement purpose-scoped token. |
| `GET /api/seller/delivery/workers` | Seller Employee adapter required; same-business roster only; unavailable until dependency and gate allow. |
| `POST /api/seller/delivery/worker-invitations` | Body contains normalized email only; business derived from authorized context; no caller user id, business id, role, status, token, or contact values. Gate and authority required. |
| `POST /api/seller/delivery/workers/:membershipId/{suspend,revoke,reinstate}` | Seller Employee proof, same-business membership, reason, expected version, idempotency key; status mutation audited and gate controlled. |
| `GET /api/seller/delivery/tasks` and `GET .../tasks/:taskId` | Seller Employee proof and current business derived server-side; minimum task/order details; decline contact only in a separate, audited, same-business projection. |
| `POST /api/seller/delivery/tasks/:taskId/assignments` and `POST .../reassign` | Seller Employee proof; target `deliveryWorkerMembershipId`, never free-form actor user id; exact task/business match; one active primary; versioned/idempotent. |
| `GET /api/delivery/assignments`, `GET .../:assignmentId`, `GET /api/delivery/tasks` | Delivery-purpose auth; return only current business worker's own assignments/tasks with minimum manifest and destination needed for delivery. |
| Existing worker mutations `accept`, `decline`, `start`, `outcome`, `complete`, retry | Delivery-purpose auth and assignment membership binding. Preserve existing routes only where semantics match. No new public task creator. Completion/retry remain unavailable if current route policy or canonical gate is closed. |

All writes require strict DTO allowlists, bounded strings, UUID validation, idempotency key, correlation id, and expected task/assignment/membership versions where applicable. Do not accept business id or actor id from worker/seller clients as authority. Error responses must not disclose another business, user, task, or invitation. Read projections must not return raw buyer phone/email or raw storage URLs. Use masked/relay customer contact only if a separately approved and implemented projection exists; otherwise omit customer contact.

**Explicit current retry gap:** `DeliveryTaskService.retryFailedDeliveryTask()` exists, but `backend/src/routes/deliveryTask.routes.cjs` registers no retry HTTP route. The active Job 2.11 specification and plan describe `RetryFailedDeliveryTask` as internal-only and do not authorize a public route. This approved package therefore MUST NOT invent a retry endpoint or enable worker/management retry. The worker UI must omit/disable retry with a clear unavailable state until a separately authorized API/policy decision exists. The service method's existence is not route or authorization proof.

## 7. Assignment and lifecycle rules

1. Seller Employee selects one eligible active worker membership belonging to the task business. The server verifies task business and worker membership in the mutation transaction.
2. A new assignment references the immutable worker membership identity and user identity. New Delivery Worker assignments must have a non-null worker membership FK. Legacy internal-user assignments are not auto-linked or guessed; they remain non-executable in the Delivery Worker portal until governed replacement/reassignment establishes the relationship.
3. Worker sees only their own offered/current assignment and accepts or declines with task and assignment expected versions plus idempotency key.
4. Accept sets the existing assignment to accepted under current Delivery state semantics. Start creates the attempt only at execution time and follows the already-closed reservation-first StartDeliveryTask contract.
5. Decline requires a trimmed reason of 10–1024 characters. It closes that assignment as declined; the task remains the same task and remains eligible for manual Seller Employee reassignment. Decline creates no attempt, no task, no order transition, and no delivery-success event. Existing one-active-primary and predecessor history constraints remain enforced.
6. Reassignment links the successor assignment to the declined predecessor and targets an active same-business worker membership. No worker self-claim, broadcast, automatic dispatch, or parallel active primary is permitted.
7. A decline, reassignment, suspension, or revocation race is resolved by the task-first lock order and expected-version/idempotency checks. The command that observes stale state fails with a conflict and causes no partial mutation.
8. Assignment revoke/suspend does not delete history. A worker with a revoked/suspended membership cannot act on an assignment even if its assignment row remains current; a governed seller action must reconcile/reassign the task.

## 8. Decline contact and privacy contract

The decline API accepts only `reason`, expected versions, idempotency key, and correlation id. It MUST reject contact fields supplied by the browser. The server binds the authenticated user and the worker membership to an immutable response record.

Contact snapshot:

- Verified account email is required for a worker membership and is captured as the verified contact at decline time.
- Verified phone is included when the account has one; unverified phone is never treated as trusted contact. The present user schema has email/phone verification status but the checked decline path does not implement this rule.
- Encrypt snapshot fields at rest with authenticated encryption using a dedicated production `DELIVERY_CONTACT_ENCRYPTION_KEY` (or centrally managed KMS key); require the key at production startup, version the ciphertext/key id for rotation, and never fall back to `JWT_SECRET` or a development literal. The existing `createSensitiveDataCipher` utility is not automatically approved as configured for production because its caller/key configuration must be separately validated.
- Store decline reason, actor/membership ids, assignment id, encrypted contact snapshot, verified-at facts, event time, and audit correlation. Never place raw contact in general audit logs, idempotency responses, analytics, or error output.
- Only a same-business Seller Employee with the authority adapter may read/decrypt this snapshot. Access is audited. Worker can see only what they submitted; other workers and buyers cannot read it. Apply retention/deletion policy through the separately gated `EVIDENCE_RETENTION` rules; contact is operational data, not Delivery evidence.

The proposal did not explicitly require a verified phone to exist. Therefore the contract requires verified email and includes phone only if verified; phone is not a prerequisite. This keeps contact trustworthy without making phone verification an unstated enrollment blocker.

## 9. Gate behavior

The canonical five gate IDs remain exactly:

- `CAPABILITY_MANAGEMENT`
- `DELIVERY_COMPLETION`
- `MULTI_SELLER_DELIVERY`
- `EXTERNAL_PROVIDER_AUTHENTICATION`
- `EVIDENCE_RETENTION`

`CAPABILITY_MANAGEMENT` remains CLOSED. Worker invite issuance/acceptance, membership activation, suspension/reinstatement/revocation, and new assignment issuance must fail closed while it is closed. Implementation may include code paths that return a stable unavailable response but must not alter gate data or provide a bypass. Seller Employee-dependent APIs also fail closed until the authority provider exists, independently of the gate.

`DELIVERY_COMPLETION` remains CLOSED; no completion succeeds while closed. `MULTI_SELLER_DELIVERY`, `EXTERNAL_PROVIDER_AUTHENTICATION`, and `EVIDENCE_RETENTION` retain their current closed semantics and are not enabled by this change. A management gate being closed is not evidence that the design or code passed its own checks.

## 10. Database transaction, lock, and idempotency requirements

- For existing-task mutations: commit subject-scoped idempotency reservation first; begin mutation transaction; revalidate reservation owner/version; lock Task → current/active Assignment(s) → Order when needed; then revalidate worker membership and Seller Employee authority in the same transaction; recheck gate, status, task/business identity, authorization, and all expected versions; mutate; write audit; conditionally finalize idempotency with owner/version fencing; commit.
- Do not acquire membership locks ahead of Task or Assignment locks in an existing-task command. Read/revalidate membership after the canonical locks. If a membership lock is needed for update, specify a compatible ordering or use version predicates so membership status cannot race past commit.
- Invitation acceptance and membership-only status changes may lock invitation/membership rows because they do not lock tasks. They must not subsequently lock tasks in that transaction. Suspension/revocation commits membership status/version; every execution request rechecks it. A concurrent task command either commits before revocation or observes the changed membership version/status and fails; no stale authorization may be used after the membership update commits.
- Assignment to worker validates active membership and same task business inside the mutation transaction. Unique active-primary index and expected task/assignment versions remain final concurrency safeguards.
- Idempotency key scope includes authenticated subject, business, operation, and resource. Store canonical request hash; same key/same request replays the original safe projection; same key/different request conflicts. Replays must not decrypt or newly disclose contact to a caller who no longer has access.
- Audit event write is in the domain mutation transaction. Audit captures principal and relationship ids/versions, action, outcome, reason where policy permits, request/correlation id, and relevant entity versions; it excludes plaintext contact and invitation token.

These are requirements for implementation review. Current route/service names are not proof these exact transaction semantics exist for the new worker relationship.

## 11. UI contract

### Delivery Worker Portal (`delivery.trustnest.me`)

- Dedicated login/OTP, current eligible business selector when a worker belongs to multiple businesses, assigned offers/active work/closed history, task detail with read-only product manifest and minimum destination/instructions, accept, decline with required reason, start, and supported outcome/evidence. Retry and completion remain unavailable while no authorized retry route/policy exists and `DELIVERY_COMPLETION` is CLOSED.
- Show only current worker's assigned work. No self-assignment, roster, business-wide queue, task assignment/reassignment, catalog/inventory editing, raw buyer phone/email, buyer QR, payment/escrow, disputes, or global order management.
- Clear fail-closed screens for invite pending, no active membership, closed gate, expired session, revoked/suspended account, stale assignment, unavailable connectivity, and unsupported completion/retry.

### Seller Portal

- Seller Employee worker roster/invitation, same-business queue, assignment/reassignment, and decline follow-up belong here, gated by the server authority provider and `CAPABILITY_MANAGEMENT`.
- Until the provider/gate is available, render unavailable state and do not surface an actionable API or local mock authority. This package excludes Seller Portal-wide redesign.

## 12. Implementation phase boundaries and acceptance evidence

1. **Stage C — identity/relationship foundation:** migration design/review, repository, invite hashing/expiry/one-time consumption, membership lifecycle, delivery-purpose login/OTP/token/middleware, fail-closed gate. Tests must include token cross-use, OTP portal substitution, invite replay/expiry/email mismatch, multi-business membership, revoke race, and closed gate.
2. **Stage D — Seller management adapter and assignment:** integrate only with an approved employee-authority provider. If the provider is still absent, defer actionable management endpoints; do not substitute current seller roles. Cover same-business roster, target membership validation, manual reassignment, decline queue, contact read authorization, idempotency and concurrent active-primary writes.
3. **Stage E — worker portal integration:** scope existing UI to Delivery-purpose sessions, own assignment projections, minimum data, decline reason/contact handling, existing supported execution/outcome/evidence policy. Cover all fail-closed states and privacy projections.
4. **Stage F — verification:** disposable PostgreSQL integration and API/security tests for account lifecycle, cross-business isolation, management/execution separation, assignment lifecycle, contact encryption/access/audit, lock ordering, idempotency/fencing, and all existing completion-writer/order invariants. UI accessibility/mobile checks. Do not infer hosted Neon/Render behavior from local results.
5. **Stage G — gate/release decision:** publish gate-by-gate evidence. Opening any gate, modifying hosted state, or deployment requires a separate decision and authorization.

No implementation is complete merely because code or a route exists. Evidence must state what was locally verified and what remains dependent on the unavailable Seller Employee source, external mail delivery, encryption-key operations, hosted database, and deployment.

## 13. Stage B consistency review

| Review item | Contract decision | Repository consistency | Result |
|---|---|---|---|
| Global role vs Delivery access | Membership plus purpose-scoped session; no new global user role | Current roles are buyer/seller/admin; Delivery-specific session claim is absent | PASS as explicit target; implementation gap recorded |
| Seller Employee authority | Dedicated adapter; old Owner/Manager/Staff cannot substitute | Authority source is absent; old seller membership checks exist | PASS as dependency contract; Seller management remains BLOCKED |
| Worker account relationship | Additive business-scoped membership and invitation records; no legacy backfill | Tables/assignment binding absent | PASS as specified target; not implemented |
| Route/session separation | Delivery-purpose middleware, cross-purpose rejection, membership reload | Current route uses general `auth`; token lacks purpose | PASS as specification; implementation gap recorded |
| Decline contact | Server-bound verified contact, encrypted, audited and same-business read | Current decline accepts reason only | PASS as specified target; implementation gap recorded |
| Retry surface | Preserve internal-only retry command; no public worker or management route without separate authorization | Service method exists, but task routes register no retry endpoint; active spec/plan call retry internal-only | PASS; explicitly excluded/unavailable, not an omission silently treated as implemented |
| Protected UI/backend integration | Delivery login and execution use only Delivery-purpose session; Seller management uses Seller Employee authority and worker membership IDs | Existing untracked worker login sends `portal: seller`; actor routes use general auth; seller UI and dirty service use capabilities and `targetUserId`, plus Owner/Manager policy | PASS as explicitly recorded incompatibility; these files require migration before integration |
| Lifecycle/concurrency | Same task, predecessor-linked manual reassignment; task-first locking; reservation-first idempotency | Existing core constraints exist, worker membership binding absent | PASS as consistent target; integration verification required |
| Runtime gates | Canonical identifiers retained; all closed | Schema declares canonical rows closed | PASS; no gate changed |
| Scope/roadmap | Post-closure approved scope, no new Job/reopen/rewrite | Frozen roadmap file untouched | PASS |
| Implementation readiness | Stage C/E can proceed behind fail-closed guards; actionable Seller management waits for authoritative source | Pre-existing dirty code/UI is protected and not certified | PASS for entering staged implementation; Seller management remains a hard release dependency |

### Historical Stage B exit decision — superseded for current planning

**Stage B: PASS.** The technical contract is sufficiently specific to begin the approved implementation package in staged, additive work, with the following non-negotiable limits:

1. Stage C may implement worker identity/session foundations only with all lifecycle/management actions fail-closed while `CAPABILITY_MANAGEMENT` remains CLOSED.
2. Stage D cannot enable Seller Employee management until the separately approved authority provider exists; no current Owner/Manager/Staff fallback is permitted.
3. Existing dirty source/UI files listed by Stage A must be preserved. The inspected login/session and Seller-management code currently implements the older portal/authority model and must be adapted before integration; do not accept it as contract-compliant merely because it is already present.
4. No runtime gate may be opened, and no hosted database or deployment may be changed under this approval.

Under the earlier scope only, Stage B passed for technical-contract completeness. Its next-step statement for Stage C is superseded. The user-directed Store Hub/workforce revision now requires a revised technical contract and explicit implementation authorization before source/schema changes. This historical Stage B pass does not establish implementation readiness for Store Hub, Seller, Manager, account provisioning, or recovery.
