# Job 2.6.2 — Admin Registration Architecture-to-Repository Implementation Plan — CORRECTED

> **Document type:** Corrected / reconciled implementation plan (planning only — Correction & Reconciliation task)
> **Date:** September 29, 2026
> **Repository inspected:** `CreatorXY1/trust-nest` (working tree at `c:\Users\Jeffrey Autentico\trust-nest`, HEAD `a84ae45`, branch `main`)
> **Target specification:** `docs/Job_2.6.1_Admin_Authorization_Model.md` (FINALIZED, 2,085 lines, Revision Pass 3 — Registration & Enrollment Reconciliation)
> **Supersedes:** `Job_2.6.2_Admin_Registration_Implementation_Plan.md` (original submission) — this document is the corrected, reconciled version and the sole planning reference going forward
> **Corrections applied:** C-01 (Employee ID backfill contradiction), C-02 (enrollment lifecycle lookup/status), C-03 (enrollment supersession authority), C-04 (migration-audit mechanism claim), C-05 (preload path), C-06 (legacy issuance cutoff), C-07 (Gate 1c/1d/1e sequencing), C-08 (PA break-glass policy), C-09 (Gate 1c/1d/1e verification sequence), C-10 (post-Gate-5 break-glass loophole), C-11 (PA bootstrap force flag), C-12 (enrollment lifecycle terminology), C-13 (break-glass test scoping) — see the **Correction / Reconciliation Record** before §14
> **Implementation Authorization:** CLOSED — no source, schema, migration, or runtime change was made by this task
> **Changes produced by this task:** this corrected planning document only

---

## A. Executive Summary

### A.1 Current registration architecture (repository reality)

The repository does **not** implement employee self-registration in the sense required by the target architecture. What exists is a two-generation legacy mechanism plus a separately-developed assignment engine:

| Layer | Current mechanism | Verified location |
|---|---|---|
| Admin identity | `users.role = 'admin'`; `users.admin_employee_id` exists but is **nullable, unindexed, not unique** | `schema.sql:22-99`, `server.cjs:653-657` |
| Registration authorization | `admin_invites` (email-bound, `email` + `invite_code_hash` + `assigned_employee_id` + `target_*`) and `admin_codes` (hash lookup only, optional `intended_email`) | `schema.sql:109-176`, `server.cjs:718-840` |
| Registration endpoint | `POST /api/admin/register` (rate-limited, unauthenticated, invite/code required) | `backend/src/routes/auth.routes.cjs:230` |
| Registration logic | `AuthService.registerAdmin()` — email + company-domain gate + invite/code + 6-digit employee ID match + birthdate/age/sex/address, creates `users` row, marks invite used, returns JWT — **creates no assignment** | `backend/src/services/AuthService.cjs:1315-1410` |
| Bootstrap endpoint | `POST /api/admin/bootstrap-register` → **HTTP 410 `ENDPOINT_DECOMMISSIONED`**; `AuthController.bootstrapAdmin` / `AuthService.bootstrapAdmin` remain as unreachable dead code | `auth.routes.cjs:226-229`, `AuthController.cjs:207-221`, `AuthService.cjs:1260-1311` |
| First Platform Administrator | Out-of-band CLI only: `scripts/promote-admin.cjs <email>` (role promotion of an **existing** account) then `scripts/designate-platform-admin.cjs <email>` (inserts ACTIVE `PLATFORM_GOVERNANCE` / `PLATFORM_ADMINISTRATOR` assignment) | `scripts/promote-admin.cjs:34-48`, `scripts/designate-platform-admin.cjs:56-148` |
| Post-registration | New admin registers → authenticated but **unassigned** → Electron shows `ASSIGNMENT_REQUIRED` → legacy `POST /api/admin/assignment/accept` redeems an invite/code to create the assignment | `adminAssignment.routes.cjs:37-247`, `AssignmentRequiredView.tsx` |
| Admin login | **Email + password** at `POST /api/auth/login` (portal defaults to `buyer`); admin bypasses OTP; JWT issued immediately | `auth.routes.cjs:203`, `AuthService.cjs:632-775` (admin bypass ≈`698`) |
| Electron | Login = company email + password; registration = email + 10-digit code + 6-digit employee ID + birthdate/age/sex/address | `LoginView.tsx:110-179`, `RegisterModal.tsx:97-310`, `ipc-contracts.ts:108-146` |

The assignment/authorization layer **is** implemented (Governed Model A): `admin_assignments`, `INV-A` / `INV-M` partial unique indexes, canonical policy intersection, `requireActiveAssignment`, `requireModuleAccess`, `requirePermissionCheck`, `/api/auth/me` admin context, Electron module filtering, and `ASSIGNMENT_REQUIRED` session semantics. What is framed around email-bound invites/codes is the **registration authorization and assignment creation** layer, and the `admin_enrollments` concept is absent from all source.

### A.2 Target architecture (Job 2.6.1, unchanged by this plan)

* Admin identity = `users.role = 'admin'` + `users.admin_employee_id`; email is never an identity or authorization binding.
* `admin_enrollments` is the registration authorization record: intended Employee ID + credential hash + authoritative target team/role/modules/permissions + lifecycle (`expires_at`, `revoked_at`, `consumed_at`, `consumed_by`) + creator provenance.
* The employee self-registers with Employee ID + enrollment credential + personal data (name, password, confirm password, birthdate, sex, full address). Age is derived server-side. Team/role/modules/permissions are never accepted from the client.
* Registration atomically creates `users` (role=`admin`, `admin_employee_id` = enrollment.employee_id) + `admin_assignments` (from enrollment target data) + enrollment consumption.
* Provisioning authority: PA → Team Leader enrollment (and PA enrollment under PA governance); ACTIVE Team Leader → Team Member enrollment **for own team only**; Team Member → none. `PLATFORM_ADMINISTRATOR` targets require PA authority.
* First PA = controlled server-side provisioning of a PA enrollment, then PA self-registration.
* Target Admin login = **Employee ID + password**; email/password admin login is legacy to be corrected (Job 2.6.1 §26 Q-6).
* `ASSIGNMENT_REQUIRED` is retained for legacy/unassigned/suspended/revoked identities — no longer "enter the old invitation code".

### A.3 Major implementation delta

1. **New domain object** `admin_enrollments` (table + repository + service + routes + IPC + UI). Currently nonexistent in any source file.
2. **Registration path replacement**: `POST /api/admin/register` changes from `{email, inviteCode, ...}` to `{employeeId, enrollmentCredential, name, password, confirmPassword, birthdate, sex, fullAddress}` and must create identity **and** assignment **and** consume the enrollment in one transaction.
3. **Authority model addition**: `admin.invite.generate` / `admin.invite.revoke` become (or are joined by) `admin.enrollment.provision` / `admin.enrollment.revoke`, with PA-only Team Leader provisioning — a concept that does not exist today (no path can provision a Team Leader other than PA direct assignment or the CLI script).
4. **Login identity migration**: `Employee ID + password` for admins. `users.email` is currently `NOT NULL UNIQUE` (`schema.sql:28`, `schema.sql:84`), so email-free admin registration requires a schema change (nullable email + partial unique index) — a load-bearing decision required before Gate 4.
5. **Employee ID as a first-class unique key**: no unique constraint/index exists on `users.admin_employee_id`; the only Employee ID uniqueness logic is best-effort generation-time checking (`AnalyticsRepository.cjs:569-583`, `AnalyticsService.cjs:366-374`, `639-642`).
6. **PA bootstrap replacement**: current path is CLI role-promotion + CLI assignment insert; target path is controlled provisioning of a **PA enrollment** followed by PA self-registration.
7. **Legacy retirement surface**: `admin_invites`, `admin_codes`, `admin_assignments.invite_id` / `code_id` FKs, `POST /api/admin/assignment/accept`, `POST /api/admin/team/generate-code`, `POST /api/admin/team/invites`, `canGenerateAdminInvites()`, `ensureAdminSystemTables()` (re-creates legacy tables on every boot), dead bootstrap code, `ADMIN_BOOTSTRAP_KEY`, `IT_MASTER_PASSWORD`, and dependent tests/verification scripts.

### A.4 Major migration concerns

* **Existing admins have no Employee ID and cannot be migrated silently.** Assigning team/role is explicitly forbidden by Job 2.6.1 §22.1, so legacy admins remain `ASSIGNMENT_REQUIRED`; Employee ID backfill for their login identity is a mandatory, auditable data-migration step — not a privilege grant.
* **`users.email NOT NULL UNIQUE` blocks email-free admin registration.** Ripple effects: login lookups, `/api/auth/me`, Electron `AdminUser.email`, team roster rendering, `normalizeEmail` call sites.
* **`admin_assignments.invite_id` / `code_id`** are FKs into the legacy tables; those tables cannot be dropped before these columns are retired, and the columns are the only provenance for existing assignments.
* **Legacy tables are re-created on every server boot** by `ensureAdminSystemTables()` (`server.cjs:718-840`, invoked at `server.cjs:3150`). Retirement therefore must remove that bootstrap code, not merely run a `DROP`.
* **Verification/test surface depends on legacy tables**: `scripts/verify-hosted-cloud-infrastructure.cjs:95-97` requires `admin_assignments`, `admin_invites`, `admin_codes`; `scripts/test-backend-authorization.cjs`, `scripts/verify-representative-accounts.cjs`, `src/test/properties/adminAccessCodeValidation.test.js`, `admin_electron/tests/auth.test.ts` exercise invite/code registration.
* **Lockout risk on login cutover — corrected rule (C-01):** shipping Employee ID login before the Employee ID backfill locks out every existing admin (including the current PA). Corrected rule: **any `users.role='admin'` row without a valid, unique 6-digit `admin_employee_id` is a BLOCKER FOR THE LOGIN CUTOVER** — Gate 5 remains on HOLD until 100% coverage is achieved (verification criterion in §F.4, rules in §F.5). The previously stated "flagged and left non-loginable after Gate 5" state has been removed: no admin account is ever left unable to log in, and Gate 5 may not be enabled while any Admin remains unresolved.

### A.5 Overall implementation sequence (repository-adjusted)

```text
Gate 0  Preflight + inventory (read-only)                       [no code change]
   ↓
Gate 1a Schema foundation: admin_enrollments + enrollment_id (additive DDL)
   ↓
Gate 1b Add admin_assignments.enrollment_id (additive DDL)
   ↓
Gate 1c PRE-BACKFILL INVENTORY / PREFLIGHT (read-only)
         Detect and report: NULL Employee IDs, duplicate Employee IDs,
         malformed Employee IDs, other migration anomalies.
         Produce the migration action set.
         Abort ONLY for unrecoverable structural problems (duplicates/malformed
         that prevent safe backfill). NULL Employee IDs do NOT abort.
   ↓
Gate 1d RESOLUTION / BACKFILL
         Apply §F.5 rules R1–R5 to resolve missing/invalid Employee IDs.
         Operator-assigned IDs for unresolved cases; no auto-generation.
   ↓
Gate 1e POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION
         Prove 100% valid + unique Employee IDs across all admin rows.
         Apply partial unique index on admin_employee_id.
         Relax users.email NOT NULL + swap to partial unique index.
   ↓
Gate 2  Enrollment domain (repository → service → policy vocabulary)
   ↓
Gate 3  Enrollment provisioning + revocation APIs (authority-enforced)
   ↓
Gate 4  Registration API replacement (atomic identity + assignment + consumption)
         + LEGACY ISSUANCE CUTOFF (invite/code minting stops — C-06)
   ↓
Gate 5  Login identity migration (Employee ID + password)
         entry condition: 100% Admin Employee ID coverage — any
         unresolved row = HOLD (C-01) — Gate 5 re-verifies Gate 1e result
   ↓
Gate 6  /api/auth/me + session/admin-context integration (refactor, not new)
   ↓
Gate 7  Electron types → IPC → preload → registration/login UI → AdminShell
   ↓
Gate 8  Tests (backend adversarial, Electron, migration) + security verification
   ↓
Gate 9  Legacy retirement (redemption inventory zero → retire redemption →
         remove startup recreation → drop tables → delete dead code/tests/scripts)
```

This follows Job 2.6.1 §25 and adds repository-mandated elements: **Gate 1 is now split into five sub-steps (1a–1e) to separate read-only inventory (1c), resolution/backfill (1d), and post-backfill verification with constraint application (1e)**, because the current login contract and current data make an unsequenced cutover an operational lockout — and, per C-01, an unresolved Admin Employee ID **holds the cutover** rather than becoming a post-cutover degraded state; plus a **legacy issuance cutoff inside Gate 4** (C-06), so the obsolete system stops creating new state while outstanding credentials remain redeemable until Gate 9.

---

## B. Repository Evidence

Status vocabulary: **VERIFIED** (directly observed), **PARTIALLY VERIFIED** (exists but incomplete/mismatched), **NOT FOUND** (absent), **CONTRADICTED** (documentation/assumption conflicts with code), **REQUIRES IMPLEMENTATION** (target capability that must be built).

### B.1 Database / schema

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B1.1 | `users` table with `admin_role` CHECK (`NULL` or `'ADMIN'`), `admin_employee_id TEXT` (nullable), `admin_department TEXT` | `schema.sql:22-99` (cols `33-39`); `server.cjs:653-657` `ADD COLUMN IF NOT EXISTS admin_employee_id TEXT` | VERIFIED |
| B1.2 | `users.role` CHECK includes `'admin'` | `schema.sql:31-32` | VERIFIED |
| B1.3 | `users.email` is `NOT NULL UNIQUE`, plus `idx_users_email_lower_unique` on `LOWER(email)` | `schema.sql:28`, `schema.sql:84` | VERIFIED — blocks email-free Admin registration |
| B1.4 | No unique constraint or index on `users.admin_employee_id`; indexes exist only for `role`, `admin_role`, `LOWER(email)`, `google_id` | `schema.sql:82-90`; repo-wide regex `admin_employee_id.*UNIQUE` → 0 matches | VERIFIED (gap) |
| B1.5 | `admin_codes` shape: `access_code_hash`, `assigned_employee_id`, `expires_at`, `used_at/by`, `revoked_at/by`, `target_team`, `target_functional_role`, `target_modules`, `target_permissions`, `intended_email`, `created_by_team`, `created_by_role` | `schema.sql:109-142`; created/patched at boot `server.cjs:801-839` | VERIFIED |
| B1.6 | `admin_invites` shape: `email NOT NULL`, `invite_code_hash`, `assigned_employee_id`, same `target_*` metadata, `created_by NOT NULL REFERENCES users(id)`, lifecycle columns | `schema.sql:144-176`; created/patched at boot `server.cjs:720-799` | VERIFIED |
| B1.7 | `admin_assignments` exists with `team`/`functional_role`/`modules`/`permissions`/`status` CHECKs plus lifecycle and `assigned_by` | `schema.sql:179-206`; `scripts/migrations/20260915_admin_assignments.sql:11-37` | VERIFIED |
| B1.8 | Uniqueness invariants `idx_one_active_per_admin` (INV-A) and `idx_one_active_team_leader_per_team` (INV-M) as partial unique indexes; asserted live by the hosted-infrastructure verifier | `schema.sql:208-215`; migration `:41-47`; `scripts/verify-hosted-cloud-infrastructure.cjs` | VERIFIED |
| B1.9 | `admin_assignments` provenance columns are `invite_id → admin_invites(id)` and `code_id → admin_codes(id)`; **no** `enrollment_id` column | `schema.sql:200-201`; migration `:30-31`; regex `enrollment_id` in code → 0 matches | VERIFIED (gap) |
| B1.10 | `admin_enrollments` table, columns, repository, or service do not exist | repo-wide search `admin_enrollments`/`enrollment` → only Job 2.6.1/2.6 architecture docs (`Delivery/*` matches are unrelated Seller-worker "enrollment") | NOT FOUND → REQUIRES IMPLEMENTATION |
| B1.11 | No admin seed/bootstrap rows in schema or seeds | `schema.sql` (no `INSERT` into `users`/`admin_*`) | VERIFIED |
| B1.12 | `admin_assignments` migration is applied manually (`scripts/migrations/20260915_admin_assignments.sql`, applied by `scripts/test-assignment-migration.cjs` locally); **not** applied by server startup — no `admin_assignments` reference in `server.cjs` | `server.cjs` search → 0 matches | VERIFIED — deployment step, not automatic |
| B1.13 | `schema.sql` is the canonical full-schema artifact and already contains legacy invite/code tables **and** Model A assignment tables | `schema.sql:104-225` | VERIFIED |
| B1.14 | Idempotent startup reconciliation convention exists and re-reads migration SQL files at boot | `server.cjs:842-852` (`ensureCollaborationTables`), `1258-1262` (`ensureStoreHubBusinessDataStage4`), `3140-3156` (invocation list) | VERIFIED — reusable convention for enrollment DDL application |

### B.2 Backend authentication / login

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B2.1 | Login route is `POST /api/auth/login` with rate limiter (`auth_login`, 8/15min, keyed on `email`) and `AuthController.login` | `backend/src/routes/auth.routes.cjs:71-77`, `:203` | VERIFIED |
| B2.2 | `AuthService.login({email, password, portal='buyer', rememberMe, deviceToken})`; `portal` allow-list is `buyer`/`seller`/`store_hub`; **email is the login identity** | `backend/src/services/AuthService.cjs:632-644` | VERIFIED |
| B2.3 | User lookup is `findByEmailWithPassword()` → `WHERE LOWER(email) = LOWER($1)` | `AuthService.cjs:646`; `backend/src/repositories/UserRepository.cjs:28-38` | VERIFIED |
| B2.4 | Admin OTP bypass: `if (role === 'admin')` returns `{token, user, onboarding:null}` immediately (comment cites invite/bootstrap onboarding) | `AuthService.cjs:691-711` (bypass at ≈`698`) | VERIFIED |
| B2.5 | JWT payload = `id, email, role, adminRole, sellerType, sellerCanSell, tokenVersion, businessId/membershipId/...` — identity keyed on `id`, email carried as a claim | `backend/middleware/auth.cjs` `signToken` (≈`250-280`) | VERIFIED |
| B2.6 | `auth` middleware verifies JWT, checks Redis/local revocation (`auth:revoked:<sha256(token)>`), reloads the account row, enforces `auth_token_version` equality, deleted-account and deletion-due denial, then builds `req.user` including `admin_employee_id` | `backend/middleware/auth.cjs:21-52`, `:54-142` | VERIFIED |
| B2.7 | `/api/auth/me` exists (`auth`, `AuthController.getMe`) and returns `{user, adminContext, onboarding}` for admins, with `assignmentStatus` defaulting to `UNASSIGNED` when no assignment row exists | `auth.routes.cjs:237`; `AuthController.cjs:146-160`; `AuthService.cjs:1044-1096` (admin branch `1069-1093`) | VERIFIED |
| B2.8 | `requireAdmin` enforces `req.user.role === 'admin'` (403 otherwise) | `backend/middleware/auth.cjs:292-303` | VERIFIED |
| B2.9 | `requireAdminRoles(...)` is a deprecated passthrough that ignores its arguments | `backend/middleware/auth.cjs` (≈`283-289`) | VERIFIED (deprecated no-op) |
| B2.10 | `USER_PUBLIC_SELECT` returns `admin_employee_id` (not aliased to `employee_id`), so `/api/auth/me` exposes `user.admin_employee_id` | `server.cjs:2856-2890` | VERIFIED |
| B2.11 | Electron `extractAdminUser()` reads `rawUser.employee_id`, which the backend never returns → `AdminUser.employee_id` is effectively always `null` | `admin_electron/main/apiClient.ts:1231-1266` | VERIFIED (mismatch) |
| B2.12 | Admin password reset is email-based (`forgotPassword`/`resetPassword`) — compatible with email remaining a recovery attribute | `auth.routes.cjs:233-234`; `AuthService.cjs:1500+` | VERIFIED |
| B2.13 | Logout revokes the JWT server-side; IPC logout always clears the local credential | `auth.routes.cjs:207`; `AuthController.cjs:132-142`; `ipcHandlers.ts` LOGOUT | VERIFIED |
| B2.14 | No `POST /api/admin/login` route exists, although `README.md` and `TECHNICAL_ARCHITECTURE.md` document one; the Electron client uses `/api/auth/login` | grep `api/admin/login` in `server.cjs` + `backend/src/routes/*` → 0 matches | CONTRADICTED (documentation only) |
| B2.15 | `ADMIN_BOOTSTRAP_KEY` is still read into `AuthService`, but the only HTTP entry point returns 410, so the key is currently unused at runtime | `server.cjs:318`, `:3036`; `auth.routes.cjs:226-229`; `AuthService.cjs:1260-1266` | VERIFIED (dead configuration) |
| B2.16 | `auth_token_version` staleness enforcement exists and is the established mechanism for invalidating issued tokens after identity/authorization changes | `auth.cjs:96-101` | VERIFIED |

### B.3 Backend registration (legacy path, end to end)

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B3.1 | Route: `app.post('/api/admin/register', adminRegistrationLimiter, authController.registerAdmin)` — unauthenticated, limiter namespace `auth_registration` (12/hour) | `auth.routes.cjs:78-83`, `:230` | VERIFIED |
| B3.2 | Controller: `AuthController.registerAdmin` → `authService.registerAdmin(req.body)`; logs `admin_register_success/failure` with `email` | `AuthController.cjs:223-237` | VERIFIED |
| B3.3 | Service contract requires `name, email, password, inviteCode, birthdate, age, sex, fullAddress`; password ≥ 10 chars; email must satisfy `isAllowedAdminCompanyEmail(email, ADMIN_COMPANY_EMAIL_DOMAIN, normalizeEmail)` | `AuthService.cjs:1315-1329`; `backend/src/utils/authHelpers.cjs:91-97` | VERIFIED — email is an admission control today |
| B3.4 | Invite/code resolution: `findInviteCode(email, hash)` (email-bound) then fallback `findAccessCode(hash)` (hash only); both require `used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()` | `AuthService.cjs:1340-1349`; `UserRepository.cjs:234-270` | VERIFIED |
| B3.5 | Employee ID must equal the code's `assigned_employee_id` **if set**, and must match `/^[0-9]{6}$/` | `AuthService.cjs:1351-1360` | VERIFIED — partial Employee-ID binding already exists for invites/codes |
| B3.6 | Registration never checks whether the submitted Employee ID is already bound to another admin account | `AuthService.cjs:1334-1360` (only `emailExistsInTransaction`) | VERIFIED (gap) — duplicate Employee IDs are possible |
| B3.7 | Birthdate format validation, server-side age recomputation, and equality check against submitted `age` (≥18) already exist | `AuthService.cjs:1362-1376` | VERIFIED — target only requires dropping trust in client-supplied `age` |
| B3.8 | `confirmPassword` is **not** validated server-side; `registerAdmin` never reads it (Electron checks match in the renderer) | `AuthService.cjs:1315`; `RegisterModal.tsx:60-62` | VERIFIED (gap for the new contract) |
| B3.9 | User creation: `createAdminUser()` inserts `role='admin'`, `admin_role`, `admin_employee_id`, `admin_department`, `birthdate`, `age`, `sex`, `lives_in`, `is_verified=TRUE` | `UserRepository.cjs:170-201` | VERIFIED |
| B3.10 | Invite consumption: `markInviteUsed(id, userId, source)` sets `used_at`/`used_by` on the selected legacy table inside the same transaction | `UserRepository.cjs:279-290`; `AuthService.cjs:1402` | VERIFIED |
| B3.11 | Token is signed inside the transaction callback and returned after the callback resolves | `AuthService.cjs:1404-1409` | PARTIALLY VERIFIED — signing precedes `COMMIT`; plan moves JWT issuance after commit |
| B3.12 | No assignment row is created by registration; the new admin lands in `ASSIGNMENT_REQUIRED` and must later redeem a code via `POST /api/admin/assignment/accept` | `AuthService.cjs:1388-1409`; `adminAssignment.routes.cjs:37-247` | VERIFIED — superseded by target ("no second assignment-acceptance step") |
| B3.13 | `AuthService.bootstrapAdmin` (bootstrap-key path) remains but is unreachable over HTTP | `AuthService.cjs:1260-1311`; `AuthController.cjs:207-221` | VERIFIED (dead code) |
| B3.14 | Failed-registration cleanup relies on `UserRepository.withTransaction` (BEGIN/COMMIT/ROLLBACK + `client.release()`) — a sound existing primitive | `UserRepository.cjs:8-21` | VERIFIED |

### B.4 Enrollment / assignment logic

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B4.1 | Canonical vocabulary exists: `CANONICAL_MODULES`, `CANONICAL_POLICY` with `TEAM_MEMBER` / `TEAM_LEADER` / `PLATFORM_ADMINISTRATOR` tiers | `backend/middleware/adminPolicy.cjs:6-28`, `:30-187` | VERIFIED |
| B4.2 | Effective-value intersection utilities exist: `computeEffectivePermissions`, `computeEffectiveModules` (plus an `admin_team` derivation for legacy rows) | `adminPolicy.cjs:189-224` | VERIFIED — reusable as enrollment validation primitives |
| B4.3 | `getActiveAdminAssignment(userId)` returns the newest row ordered ACTIVE → SUSPENDED → REVOKED, computes effective modules/permissions, exposes `rawModules`/`rawPermissions`, plus `inviteId`/`codeId` provenance | `backend/middleware/auth.cjs` (≈`228-278`) | VERIFIED |
| B4.4 | `requireActiveAssignment` returns 403 with `code: 'ASSIGNMENT_REQUIRED'` / `ASSIGNMENT_SUSPENDED` / `ASSIGNMENT_REVOKED` and sets `req.adminAssignment`, `req.effectivePermissions`, `req.effectiveModules` | `auth.cjs:292-333` | VERIFIED |
| B4.5 | `requireModuleAccess(moduleId)` and `requirePermissionCheck(permission, serverRequiredTeam)` exist and are already applied across admin routes | `auth.cjs:335-373`; `analytics.routes.cjs`, `order.routes.cjs`, `escrow.routes.cjs`, `dispute.routes.cjs`, `seller.routes.cjs`, `verification.routes.cjs` | VERIFIED |
| B4.6 | Enrollment permissions do **not** exist in the canonical policy; only `admin.invite.generate` / `admin.invite.revoke` (granted to each team's `TEAM_LEADER` and to PA) | `adminPolicy.cjs:44-59`, `:73-89`, `:105-124`, `:137-154`, `:164-185` | VERIFIED (gap) → REQUIRES IMPLEMENTATION |
| B4.7 | Assignment creation currently occurs in two legacy places: `POST /api/admin/assignment/accept` (redeem invite/code; sets `assigned_by = record.created_by` + `invite_id`/`code_id`) and `POST /api/admin/assignments` (PA direct governance insert) | `adminAssignment.routes.cjs:37-247`, `:258-380` | VERIFIED |
| B4.8 | `POST /api/admin/assignments` is guarded by `requireModuleAccess('platform_governance')` + `requirePermissionCheck('admin.assignment.manage', 'PLATFORM_GOVERNANCE')` and revokes any existing ACTIVE assignment inside the same transaction | `adminAssignment.routes.cjs:250-380` | VERIFIED — remains the PA lifecycle/correction path |
| B4.9 | `PATCH /api/admin/assignments/:id/status` implements SUSPENDED/ACTIVE/REVOKED transitions with TL-uniqueness re-check and `23505` → `409 CONFLICTING_ASSIGNMENT` | `adminAssignment.routes.cjs:380-498` | VERIFIED |
| B4.10 | Legacy accept path validates email binding (`EMAIL_MISMATCH`), denies non-email-bound privileged codes (`LEGACY_PRIVILEGE_DENIED`), and consumes codes that carry no team while returning `ASSIGNMENT_REQUIRED` | `adminAssignment.routes.cjs:90-127` | VERIFIED — legacy-only semantics |
| B4.11 | `canGenerateAdminInvites()` default predicate is "any authenticated admin"; real delegation scoping lives inside `AnalyticsService.createTeamInvite` | `AnalyticsService.cjs:56-60`, `:560-590`; `analytics.routes.cjs:14-16` | VERIFIED |
| B4.12 | Team-scope enforcement for invites exists at service level: TL → own team + `TEAM_MEMBER` only (`FORBIDDEN_TEAM_BOUNDARY` / `FORBIDDEN_DELEGATION`); PA cannot create `PLATFORM_ADMINISTRATOR` invites | `AnalyticsService.cjs:568-590` | VERIFIED — semantics to be re-expressed for enrollments |
| B4.13 | `POST /api/admin/team/generate-code` creates `admin_codes` rows transactionally (mandatory `intended_email`, generated 6-digit `assigned_employee_id`, canonical-bounded modules/permissions) | `analytics.routes.cjs:99-106`; `AnalyticsService.cjs:376-525`; `AnalyticsRepository.cjs:601+` | VERIFIED |
| B4.14 | `POST /api/admin/team/generate-code-it` returns 410 `DEPRECATED_ENDPOINT`; `generateAccessCodeIT` controller/service remain unreachable | `analytics.routes.cjs:110-115`; `AnalyticsController.cjs:155-172` | VERIFIED (dead code; IT path retired) |
| B4.15 | `POST /api/admin/team/invites`, `PATCH /api/admin/team/invites/:id/revoke`, `GET /api/admin/team/invites`, `GET /api/admin/team/members` exist; member listing enforces TL team scoping and re-derives canonical values at serialization | `analytics.routes.cjs:138-170`; `AnalyticsService.cjs:527-553`, `:691+`, `:715-743` | VERIFIED |
| B4.16 | Replacement-of-outstanding-credential precedent exists: `revokeActiveInvitesForEmail()` revokes outstanding invites before issuing a new one | `AnalyticsService.cjs:645-647`; Analytics repository revoke helper | VERIFIED — reusable for one-active-enrollment-per-Employee-ID |
| B4.17 | Employee ID uniqueness helpers exist but are advisory only: `checkEmployeeIdInUsers`, `checkEmployeeIdInCodes`, `checkEmployeeIdInUsersOnly` | `AnalyticsRepository.cjs:569-583` | VERIFIED — no DB constraint backs them |
| B4.18 | Admin identity normalization for roster output maps `admin_employee_id` → `employeeId` | `backend/src/utils/analyticsHelpers.cjs:355-370` | VERIFIED — Electron roster already displays Employee ID |

### B.5 Electron admin client

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B5.1 | Channel registry `ADMIN_CHANNELS` includes `REGISTER: 'admin:register'`, `LOGIN`, `VERIFY_OTP`, `GET_SESSION`, `LOGOUT`, assignment/team/governance channels; **no** enrollment channels exist | `admin_electron/shared/ipc-contracts.ts:5-91` | VERIFIED / NOT FOUND (enrollment) |
| B5.2 | `LoginRequestSchema = { email: z.string().email(), password }` — email is structurally required for login | `ipc-contracts.ts:108-112` | VERIFIED |
| B5.3 | `RegisterRequestSchema = { name, email(email), password(min 10), inviteCode(10 digits), employeeId(6 digits), birthdate, age(int ≥18), sex(enum), fullAddress(min 8) }` | `ipc-contracts.ts:127-146` | VERIFIED |
| B5.4 | `AdminUser` = `{id, name, email, role:'admin', admin_role:'ADMIN', admin_department:null, employee_id?, created_at?, assignmentContext?}` | `ipc-contracts.ts:324-334` | VERIFIED |
| B5.5 | `LoginResult` = AUTHENTICATED \| ASSIGNMENT_REQUIRED \| OTP_REQUIRED; `SessionResult` carries `ASSIGNMENT_REQUIRED/SUSPENDED/REVOKED` reasons; `RegisterResult` = `{user}` | `ipc-contracts.ts:337-400` | VERIFIED |
| B5.6 | `LOGIN` IPC handler: parse email/password → `apiClient.login` → OTP or direct token → `getMe` validation → `extractAdminUser` → `secureStore.saveSession` → AUTHENTICATED / ASSIGNMENT_REQUIRED | `admin_electron/main/ipcHandlers.ts:190-275` | VERIFIED |
| B5.7 | `REGISTER` IPC handler: parse invite-code fields → `apiClient.registerAdmin` → `getMe` → `extractAdminUser` → save session → `{user}` | `ipcHandlers.ts:455-495` | VERIFIED |
| B5.8 | `GET_SESSION` IPC handler: safeStorage → `getMe` → role check `admin` → `extractAdminUser` → assignment gate → `assignmentSessionReason()` mapping | `ipcHandlers.ts:346-440` | VERIFIED |
| B5.9 | `handleAuthenticated()` implements INV-06/INV-07 (401 clears session, 403 preserves it, network failure preserves it) | `ipcHandlers.ts:500-528` | VERIFIED |
| B5.10 | `apiClient.login(email, password)` posts `{email, password}` to `/auth/login` (no `portal`), so the backend applies the `buyer` portal branch | `admin_electron/main/apiClient.ts:266-304` | VERIFIED |
| B5.11 | `apiClient.registerAdmin(fields)` posts the invite-code payload to `/admin/register` | `apiClient.ts:398-441` | VERIFIED |
| B5.12 | `extractAdminUser()` requires `role === 'admin'`, maps `employee_id` (never supplied by the backend) and `assignmentContext` from `adminContext` | `apiClient.ts:1231-1266` | VERIFIED (see B2.11) |
| B5.13 | `maskSensitive()` redacts JWT/Bearer/password and `access_code|secret|api_key|token|inviteCode|otpSessionId|code`, but has **no** rule for an enrollment credential | `apiClient.ts:91-110`; asserted by `tests/safeLogging.test.ts` | VERIFIED → REQUIRES IMPLEMENTATION |
| B5.14 | Preload exposes typed `AdminApi` via `contextBridge.exposeInMainWorld('adminApi', ...)`; `register(fields)` mirrors the invite-code contract; no token exposure | `admin_electron/preload/index.ts:88-108`, `:274`; `tests/preloadExposure.test.ts` | VERIFIED |
| B5.15 | `App.tsx` view state machine: CHECKING_SESSION → LOGIN → OTP_CHALLENGE → REGISTER → ASSIGNMENT_REQUIRED → ADMIN_SHELL; registration lands in ASSIGNMENT_REQUIRED unless assignment is ACTIVE | `admin_electron/renderer/src/App.tsx:19-194` | VERIFIED |
| B5.16 | `LoginView` collects "Company Email" + password and calls `api.login(email.toLowerCase(), password)`; footer link is "Register with Access Code" | `LoginView.tsx:18-29`, `:58`, `:189` | VERIFIED |
| B5.17 | `RegisterModal` sections: Account (name, email, password, confirm), Administration (employee ID 6 digits, access code 10 digits), Personal (birthdate with client-computed age, sex, address); client computes and submits `age` | `RegisterModal.tsx:11-95`, `:98-107`, `:229-259` | VERIFIED |
| B5.18 | `AssignmentRequiredView` prompts for an "Assignment Access Code" and calls `api.acceptAssignment(code)`; suspended/revoked render terminal notices | `AssignmentRequiredView.tsx:17-56`, `:136-200` | VERIFIED — target: must no longer prompt for an invitation code |
| B5.19 | `AdminShell` filters navigation by `user.assignmentContext.modules`, has a local `isModuleAllowed` guard and 403 handling via `onAssignmentRequired` | `AdminShell.tsx:100-135` | VERIFIED |
| B5.20 | `AdminTeamView` is the governance UI: invite create (email + target team + target role), roster with employee ID, pending invites + revoke, assignment status update | `AdminTeamView.tsx:57-102`, `:158-230` | VERIFIED — natural home for enrollment provisioning UI |
| B5.21 | Session credential = OS-encrypted file (`safeStorage`), payload `{token, savedAt}` | `admin_electron/main/secureStore.ts:1-70` | VERIFIED — existing sessions carry no identity data; login-contract migration does not corrupt them |
| B5.22 | 19 Electron test files / 220 tests (auth, IPC, preload exposure, assignment, assignment views, team, users, sellers, products, logistics, payments, disputes, orders, dashboard, renderer, safe logging, security, secure store) | `admin_electron/tests/*`; `package.json:15` | VERIFIED — multiple fixtures embed invite-code registration |

### B.6 Platform Administrator bootstrap

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B6.1 | HTTP bootstrap endpoint is decommissioned (HTTP 410 `ENDPOINT_DECOMMISSIONED`) | `auth.routes.cjs:226-229` | VERIFIED |
| B6.2 | `scripts/promote-admin.cjs` promotes an existing user (by email) to `role='admin'`, `admin_role='ADMIN'`, clears seller fields — no Employee ID, no assignment | `scripts/promote-admin.cjs:34-48` | VERIFIED |
| B6.3 | `scripts/designate-platform-admin.cjs <email>` inserts an ACTIVE `PLATFORM_GOVERNANCE` / `PLATFORM_ADMINISTRATOR` assignment with canonical PA modules/permissions, `assigned_by = NULL`, inside a transaction with `FOR UPDATE`; idempotent when already PA; `--force-reassign` revokes the prior active assignment | `scripts/designate-platform-admin.cjs:56-148` | VERIFIED — the current first-PA mechanism |
| B6.4 | No `PLATFORM_ADMIN_EMAIL` env var and no startup designation logic exists | repo-wide search → 0 matches | NOT FOUND |
| B6.5 | Current PA authority depends on an account that already exists (created via the buyer/seller portal), then promoted and designated out-of-band — not on a PA enrollment | `promote-admin.cjs` + `designate-platform-admin.cjs`; corroborated by `Admin_Migration_Fresh_Completion_Verification_Report.md:146` (COND-02) | VERIFIED — diverges from target |
| B6.6 | No script or API provisions a Team Leader today; TL creation paths are PA direct assignment (`POST /api/admin/assignments`), a PA-created invite/code, or the legacy `assignment/accept` path | `adminAssignment.routes.cjs:258-380`; `AnalyticsService.cjs:568-590` | VERIFIED |

### B.7 Tests, scripts, and verification surface

| # | Finding | File / symbol | Status |
|---|---|---|---|
| B7.1 | `scripts/test-backend-authorization.cjs` — 75 adversarial checks: unassigned admin `403 ASSIGNMENT_REQUIRED` on invites/members/assignments, TL cross-team invite `403 FORBIDDEN_TEAM_BOUNDARY`, TL→TL `403 FORBIDDEN_DELEGATION`, TM denial; cleanup deletes `admin_invites`/`admin_codes` rows | `scripts/test-backend-authorization.cjs:150-156`, `:227-265`, `:560-645` | VERIFIED — depends on invite/code tables |
| B7.2 | `scripts/verify-representative-accounts.cjs` — 38 governance checks (representative accounts, unassigned admin behaviour, invite listing) | `scripts/verify-representative-accounts.cjs:96-150` | VERIFIED |
| B7.3 | `src/test/properties/adminAccessCodeValidation.test.js` — property tests over `admin_codes`/`admin_invites` registration semantics | `src/test/properties/adminAccessCodeValidation.test.js:13-16`, `:330-345` | VERIFIED |
| B7.4 | `admin_electron/tests/auth.test.ts` — `VALID_REGISTER_FIELDS` contains `inviteCode: '1234567890'`; `apiClient.registerAdmin` mocked; channel-registry assertions | `admin_electron/tests/auth.test.ts:80-127`, `:129-200` | VERIFIED |
| B7.5 | `admin_electron/tests/assignment.test.ts` / `assignmentViews.test.tsx` — assignment IPC, session preservation, navigation filtering, `AssignmentRequiredView` behaviour | `admin_electron/tests/assignment.test.ts:1-120`; `assignmentViews.test.tsx` | VERIFIED |
| B7.6 | `scripts/test-assignment-migration.cjs` is the only automated applier of `scripts/migrations/20260915_admin_assignments.sql`; verifies INV-A / INV-M behaviour incl. concurrent-TL constraint violation | `scripts/test-assignment-migration.cjs:22-113` | VERIFIED |
| B7.7 | `scripts/preflight-assignment-migration.cjs` audits `users`/`admin_codes`/`admin_invites`/`admin_assignments` before DDL; banner already reads "Job 2.6.2 Migration Preflight Audit" | `scripts/preflight-assignment-migration.cjs:1-60` | VERIFIED — extend, do not duplicate |
| B7.8 | `scripts/verify-hosted-cloud-infrastructure.cjs` requires `admin_assignments`, `admin_invites`, `admin_codes`, `case_access_grants`, `case_rfis` to exist | `scripts/verify-hosted-cloud-infrastructure.cjs:94-99` | VERIFIED — must change when legacy tables retire |
| B7.9 | Additional legacy touchpoints: `verify-live-neon-post-migration.cjs:78-82`, `test-model-a-migration.cjs:67-77`, `verify-representative-accounts.cjs:98-99`, `verify-live-neon-api-authorization.cjs`, `test-job-2.7-governance.cjs` | listed files | VERIFIED |
| B7.10 | No test exercises enrollment redemption, Employee ID uniqueness, employee-ID login, or `admin_enrollments` | repo-wide search | NOT FOUND → REQUIRES IMPLEMENTATION |

### B.8 Configuration / runtime

| # | Finding | File / symbol / line | Status |
|---|---|---|---|
| B8.1 | `ADMIN_BOOTSTRAP_KEY` read at `server.cjs:318` and passed to AuthService; only consumer is dead bootstrap code; `.env.example:101` still documents it | `server.cjs:318`, `:3036`; `.env.example:100-104` | VERIFIED |
| B8.2 | `ADMIN_COMPANY_EMAIL_DOMAIN` gates admin registration and invite creation (email admission control) | `server.cjs:319`; `authHelpers.cjs:91-97`; `AuthService.cjs:1322-1329`; `AnalyticsService.cjs:601-609` | VERIFIED |
| B8.3 | `ADMIN_INVITE_TTL_HOURS=168` default TTL for invites/codes; TTL clamped 1–720h | `server.cjs:320`; `.env.example:103`; `AnalyticsService.cjs` | VERIFIED |
| B8.4 | `IT_MASTER_PASSWORD`, `IT_SERVICE_EMAIL`, `IT_SERVICE_PASSWORD` remain declared in `render.yaml:80-85` although the IT code-generation route returns 410 | `render.yaml:80-85`; `analytics.routes.cjs:110-115` | VERIFIED (stale configuration) |
| B8.5 | Startup reconciliation list includes `ensureAdminSystemTables()`, which re-creates/repairs `admin_invites`/`admin_codes` on every boot | `server.cjs:3140-3156`; `server.cjs:718-840` | VERIFIED — retirement blocker if not removed |
| B8.6 | Electron backend URL is `process.env.ADMIN_BACKEND_URL` with strict HTTPS-only enforcement (no disable switch) | `admin_electron/main/apiClient.ts:144-170` | VERIFIED — contract changes must remain HTTPS + allowlisted |

---

## C. Current-State Architecture (as-built)

### C.1 Registration flow (legacy, as-built)

```text
[Provisioning: platform admin authorizes identity admission]
  Electron AdminTeamView (admin:team:invite:create)
     → preload.createAdminTeamInvite({email, targetTeam, targetFunctionalRole})
     → apiClient.createAdminTeamInvite()  POST /api/admin/team/invites
     → analytics.routes:138-150  auth → requireModuleAccess('admin_team')
                                 → requirePermissionCheck('admin.invite.generate')
     → AnalyticsController.createTeamInvite (AnalyticsController.cjs:269+)
     → AnalyticsService.createTeamInvite (555-690)
         • canGenerateAdminInvites(adminUser)  [any admin]
         • email REQUIRED; company-domain checked
         • TL: own team + TEAM_MEMBER only (403 FORBIDDEN_TEAM_BOUNDARY / FORBIDDEN_DELEGATION)
         • PA: cannot target PLATFORM_ADMINISTRATOR (403 FORBIDDEN_DELEGATION)
         • canonical-bounded target modules/permissions
         • optional 6-digit Employee ID generation (users-uniqueness check only)
         • transaction: revoke outstanding invites for email → INSERT admin_invites
     → returns plaintext 10-digit inviteCode ONCE + assignedEmployeeId
NB: an equivalent older path exists at POST /api/admin/team/generate-code
    → AnalyticsService.generateAccessCode() → INSERT admin_codes
      (mandatory intended_email; mandatory 6-digit Employee ID; same target metadata).
    /api/admin/team/generate-code-it is decommissioned (410).
```

```text
[Employee self-registration]
  Electron LoginView "Register with Access Code" → RegisterModal
     → preload.register({name, email, password, inviteCode, employeeId,
                         birthdate, age, sex, fullAddress})
       (RegisterRequestSchema: ipc-contracts.ts:127-146)
     → main REGISTER handler (ipcHandlers.ts:455-495)
     → apiClient.registerAdmin(fields)  POST /api/admin/register   (apiClient.ts:398-441)
     → auth.routes.cjs:230 adminRegistrationLimiter (12/h)
     → AuthController.registerAdmin (AuthController.cjs:223-237)
     → AuthService.registerAdmin (AuthService.cjs:1315-1410)
         BEGIN
           emailExistsInTransaction(email)                 → 409 on duplicate
           findInviteCode(email, sha256(inviteCode))       (admin_invites, email-bound)
             else findAccessCode(sha256(inviteCode))       (admin_codes, hash only)
           assigned_employee_id must equal employeeId (when set)
           employeeId /^[0-9]{6}$/ ; NO check that employeeId is unused
           birthdate format + server-computed age == submitted age (>= 18)
           sex in {male,female,other}; fullAddress >= 8 chars
           bcrypt.hash(password, SALT_ROUNDS)
           INSERT users (role='admin', admin_role='ADMIN',
                         admin_employee_id=employeeId, admin_department=NULL,
                         birthdate, age, sex, lives_in, is_verified=TRUE)
           markInviteUsed(invite.id, user.id, 'admin_invites'|'admin_codes')
           signToken(user)                 <- signed before COMMIT returns
         COMMIT
       <- returns {token, user, message}
     → getMe(token) validation → extractAdminUser → secureStore.saveSession
     → App.tsx: assignmentContext.status !== 'ACTIVE' → ASSIGNMENT_REQUIRED view
```

```text
[Assignment activation: the superseded second step]
  AssignmentRequiredView → api.acceptAssignment(code)
     → POST /api/admin/assignment/accept  (adminAssignment.routes.cjs:37-247)
        BEGIN
          lookup admin_invites by hash (FOR UPDATE) else admin_codes by hash
          email binding check (or LEGACY_PRIVILEGE_DENIED for privileged codes)
          if no target_team -> mark code used, return ASSIGNMENT_REQUIRED (no assignment)
          INV-A check (no existing ACTIVE assignment)
          INV-M check (no existing ACTIVE TEAM_LEADER for target team, FOR UPDATE)
          canonical intersection of target modules/permissions
          INSERT admin_assignments (assigned_by = code/invite creator,
                                    invite_id / code_id provenance)
          mark invite/code used
        COMMIT
     → App.tsx handleAssigned → getSession() → ADMIN_SHELL
```

### C.2 Login flow (as-built)

```text
Electron LoginView (company email + password)
  → api.login(email.toLowerCase(), password)
  → main LOGIN handler (ipcHandlers.ts:190-275)
  → apiClient.login(email, password)  POST /api/auth/login   (no portal field sent)
  → auth.routes.cjs:203 loginLimiter (8/15min keyed on email)
  → AuthService.login (AuthService.cjs:632-775)
      normalizeEmail → _checkLoginLockout → findByEmailWithPassword
      → deleted / deletion-due checks → bcrypt.compare
      → clear failed attempts → portal checks (default portal 'buyer'; admin allowed)
      → if role === 'admin' → {token, user, onboarding:null}     [no OTP]
      → otherwise OTP session in Redis → verify-otp → token
  → main handler: apiClient.getMe(token) → role === 'admin' check
      → extractAdminUser(user, adminContext) → secureStore.saveSession(token)
      → assignmentContext.status === 'ACTIVE' ? AUTHENTICATED : ASSIGNMENT_REQUIRED
```

### C.3 Session / admin-context flow (as-built)

```text
App startup → api.getSession() → GET_SESSION handler (ipcHandlers.ts:346-440)
  safeStorage decrypt → apiClient.getMe(token) → GET /api/auth/me
    auth middleware (JWT verify, revoked-token check, auth_token_version, deleted checks)
    AuthService.getMe (1044-1096)
      role === 'admin' → adminContext = getActiveAdminAssignment(userId)
          → {assignmentId, assignmentStatus, team, functionalRole,
             modules(effective), effectivePermissions(effective)}
          → defaults {assignmentStatus:'UNASSIGNED', modules:[], ...} when no row
  → extractAdminUser → {authenticated:true} | {authenticated:false, reason:'ASSIGNMENT_*'}
  → App.tsx → ADMIN_SHELL | ASSIGNMENT_REQUIRED | LOGIN

Operational IPC: handleAuthenticated() → backend requireModuleAccess /
requirePermissionCheck → 403 codes (MODULE_ACCESS_DENIED, PERMISSION_DENIED,
ASSIGNMENT_REQUIRED, ASSIGNMENT_SUSPENDED, ASSIGNMENT_REVOKED); HTTP 401 evicts session.
AdminShell filters navigation from assignmentContext.modules ('-' → '_' normalization).
```

### C.4 Component map (current)

| Concern | Backend | Electron |
|---|---|---|
| Admin identity read | `USER_PUBLIC_SELECT` (`server.cjs:2856+`), `auth` middleware `req.user` | `extractAdminUser()` (`apiClient.ts:1231`) |
| Registration authorization store | `admin_invites`, `admin_codes` (`schema.sql:109-176`) | none (server-issued plaintext code) |
| Registration | `auth.routes.cjs:230` → `AuthController.registerAdmin` → `AuthService.registerAdmin` | `RegisterModal.tsx` → `admin:register` → `apiClient.registerAdmin` |
| Assignment authorization store | `admin_assignments` (`schema.sql:179-225`) | consumed via `assignmentContext` |
| Assignment creation | `adminAssignment.routes.cjs` (`accept`, PA `assignments`), `designate-platform-admin.cjs` | `AssignmentRequiredView` (accept), `AdminTeamView` (invite create) |
| Policy / enforcement | `adminPolicy.cjs`, `requireActiveAssignment` / `requireModuleAccess` / `requirePermissionCheck` | `AdminShell` nav filter, 403 handler |
| Login | `POST /api/auth/login` → `AuthService.login` | `LoginView.tsx` → `admin:login` → `apiClient.login` |
| Session | `auth` middleware, `signToken`, `auth_token_version`, Redis revocation | `secureStore.ts` (safeStorage), `GET_SESSION` |
| Admin context | `AuthService.getMe` admin branch | `AdminUser.assignmentContext`, `App.tsx` |

---

## D. Target-State Architecture Mapped to Repository Components

Job 2.6.1 architecture is treated as fixed. This section states **where** each target concept lands in this repository, and records the implementation-level decisions that Job 2.6.1 explicitly deferred to the implementation-planning stage (§16.3 "exact REST route names … must be finalized during the implementation-plan stage").

### D.1 Decisions finalized by this plan (implementation-level only)

| ID | Decision | Rationale from repository evidence |
|---|---|---|
| D-1 | Enrollment table is named `admin_enrollments` and is the only registration authorization record going forward | Job 2.6.1 §21.2; no conflicting name exists in source |
| D-2 | Provisioning routes: `POST /api/admin/enrollments` (provision), `GET /api/admin/enrollments` (list, scoped), `PATCH /api/admin/enrollments/:id/revoke` (revoke) | Mirrors the existing `/api/admin/team/invites` REST shape and guard style (`analytics.routes.cjs:138-170`) |
| D-3 | Registration stays at `POST /api/admin/register` (public, unauthenticated, rate-limited); at Gate 4 the endpoint becomes **dual-path** (new enrollment body alongside the legacy invite body), and the legacy body is rejected with `400 LEGACY_REGISTRATION_CONTRACT` only at **Gate 9 step 3**, after outstanding legacy inventory is zero (C-06 consistency) | Preserves endpoint discoverability and the existing limiter (`auth.routes.cjs:78-83`, `:230`); Job 2.6.1 §16.2 keeps the same path; outstanding legacy credentials must stay redeemable during the compatibility window (§F.7) |
| D-4 | New permissions `admin.enrollment.provision` and `admin.enrollment.revoke` are added to `CANONICAL_POLICY` for `TEAM_LEADER` (all five teams) and `PLATFORM_ADMINISTRATOR`. `TEAM_MEMBER` receives neither | Job 2.6.1 §12.3, §13.2; canonical-policy file is the single source of truth (`adminPolicy.cjs`) |
| D-5 | Legacy `admin.invite.generate` / `admin.invite.revoke` and their issuance routes are retained **only until the legacy issuance cutoff at Gate 4**: from that release `POST /api/admin/team/invites` and `POST /api/admin/team/generate-code` return `410 ENDPOINT_DECOMMISSIONED` (**issuance class**), while **redemption** endpoints (`POST /api/admin/assignment/accept` + the legacy registration branch) stay live until outstanding inventory reaches zero at Gate 9 (C-06) | Job 2.6.1 §21.3, §22.2; issuance and redemption are deliberately retired at different times (§F.7) |
| D-6 | Admin login contract: extend `POST /api/auth/login` with an explicit `portal: 'admin'` accepting `{employeeId, password}`; `email`+`password` continues to serve `buyer` / `seller` / `store_hub` only, and is **rejected** for `portal: 'admin'` | Reuses login lockout, rate limiting, revocation, and OTP-suppression structure already in `AuthService.login`; avoids adding a second, untested auth surface. Repository has no `/api/admin/login` route (B2.14), so documentation-only claims are not preserved |
| D-7 | Enrollment credential format: 10-digit numeric, single-use, SHA-256 hashed at rest, never stored plaintext; generated with `crypto.randomInt`-grade randomness (see D-8) | Matches existing 10-digit code UX (`RegisterModal` 10-digit input) and existing hashing convention (`hashInviteCode`, `authHelpers.cjs:99-101`); keeps operator ergonomics identical |
| D-8 | Credential generation must use the cryptographic generator already available in the codebase (`crypto.randomInt`) rather than `Math.random`-style helpers, because enrollment credentials are the sole admission secret | `AnalyticsService._genNumeric` should be reused only if it is cryptographic; the plan requires verifying/replacing it |
| D-9 | `users.email` becomes nullable with a partial unique index (`WHERE email IS NOT NULL`), because the target contract does not require email (`Job 2.6.1 §1.2`, §16.2) | `schema.sql:28` `NOT NULL UNIQUE` and `schema.sql:84` unique index would otherwise make target registration impossible |
| D-10 | `users.admin_employee_id` gains a partial unique index (`WHERE admin_employee_id IS NOT NULL`) at the database level, in addition to service checks | No constraint exists today (B1.4); database enforcement is the only reliable race guard |
| D-11 | `admin_assignments` gains `enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL`; `invite_id` / `code_id` remain nullable legacy columns until the retirement gate | Job 2.6.1 §21.1; `schema.sql:200-201` already defines the legacy provenance columns |
| D-12 | `ASSIGNMENT_REQUIRED` renderer view loses its code-redemption form; it becomes an informational, sign-out-only state. `POST /api/admin/assignment/accept` remains available server-side during the deprecation window for outstanding legacy invites/codes, then is retired | Job 2.6.1 §19.2/§19.4; `AssignmentRequiredView.tsx` currently prompts for a code (B5.18) |
| D-13 | `ADMIN_COMPANY_EMAIL_DOMAIN` stops gating the new Admin registration path; if an email is supplied it is validated only as contact data (format + uniqueness) | Email must not authorize Admin identity (Job 2.6.1 §1.1, §13.4) |
| D-14 | PA bootstrap: extend the existing out-of-band script family with `scripts/provision-pa-enrollment.cjs` (PA enrollment for an intended Employee ID, canonical PA target data, one-time plaintext credential output). `promote-admin.cjs` is **retained as a documented break-glass recovery tool for existing accounts only**; `designate-platform-admin.cjs` is a **migration-only bootstrap tool retired after PA enrollment bootstrap becomes operationally authoritative**. | Current bootstrap is CLI-only (B6.2/B6.3); Job 2.6.1 §26 Q-1 requires "trusted server operator → PA enrollment → PA self-registers". The script is not exposed to Electron |
| D-15 | **Enrollment lifecycle lookup (C-02 / C-12):** redemption selects by `employee_id` only — `SELECT … WHERE employee_id = $1 ORDER BY issued_at DESC FOR UPDATE` with **no status filter** — then classifies the state in-transaction: `NONE` (no rows) / `REDEEMABLE` (unconsumed, unrevoked, unexpired) / `PROVISIONING_CONFLICT` (unconsumed, unrevoked, regardless of expiration) / `EXPIRED` / `REVOKED` / `CONSUMED`. Outcomes are **explicitly differentiated**: `400 ENROLLMENT_NOT_FOUND`, `400 ENROLLMENT_EXPIRED`, `400 ENROLLMENT_REVOKED`, `400 ENROLLMENT_CONSUMED`, `400 INVALID_ENROLLMENT_CREDENTIAL` (§G.x states the full response policy) | Fixes the unreachable `ENROLLMENT_REVOKED` branch (C-02): lifecycle states are stored column facts, never derived from credential content, so differentiation is not a credential-guessing oracle; 10-digit credential space + 12/h rate limit bound probing; user actionability (who to contact) preserved. C-12 defines distinct `REDEEMABLE` vs `PROVISIONING_CONFLICT` terminology for precision in provisioning, redemption, and supersession logic. |
| D-16 | **Supersession / revoke authority (C-03 / C-12):** default is **reject** — `409 ENROLLMENT_ALREADY_EXISTS` whenever a `PROVISIONING_CONFLICT` enrollment exists for the Employee ID. Supersession occurs only when the request carries an explicit `supersedeEnrollmentId` **and** the creator passes the authority matrix: (a) a creator may supersede/revoke enrollments they themselves created; (b) PA may supersede TL/TM-level enrollments (governance override consistent with the Job 2.6.1 delegation model); (c) Team Leaders can never supersede or revoke enrollments outside their team/role authority (in particular not PA-created Team Leader enrollments); (d) operator-originated rows (`created_by IS NULL`) are CLI-only. Provisioning never grants authority the creator does not already possess | Identical Employee IDs must not launder authority (C-03); the partial unique index on `PROVISIONING_CONFLICT` enrollments (§F.1) is the database backstop for the default-reject rule. C-12 defines `PROVISIONING_CONFLICT = unconsumed AND unrevoked` (regardless of expiration) vs `REDEEMABLE = unconsumed AND unrevoked AND unexpired`. |

### D.2 Team Leader path (target, mapped)

```text
[Provisioning — Platform Administrator]
  PA authenticated (Employee ID + password) with ACTIVE assignment
    PLATFORM_GOVERNANCE / PLATFORM_ADMINISTRATOR
    effectivePermissions includes 'admin.enrollment.provision'
  → POST /api/admin/enrollments
       { employeeId, targetTeam, targetFunctionalRole:'TEAM_LEADER',
         targetModules?, targetPermissions?, expiresHours? }
    guards: auth → requireActiveAssignment → requireModuleAccess('admin_team')
            → requirePermissionCheck('admin.enrollment.provision')
    service (new EnrollmentService.provision):
       • creator ACTIVE assignment required
       • targetTeam ∈ CANONICAL_MODULES teams
       • targetFunctionalRole='TEAM_LEADER' requires creator.functionalRole='PLATFORM_ADMINISTRATOR'
       • PA team-scope rule (Job 2.6.1 §16.3: PA may provision across approved teams)
       • target modules ⊆ CANONICAL_MODULES[targetTeam]
       • target permissions ⊆ CANONICAL_POLICY[targetTeam][targetFunctionalRole]
       • delegation bound: creator grants cannot exceed creator effective authority
       • employeeId required + not already bound to a users row
       • credential = 10-digit crypto-random; credential_hash = sha256(credential)
• DEFAULT RULE (C-03 / C-12): if a `PROVISIONING_CONFLICT` enrollment already exists for that
          employeeId → 409 ENROLLMENT_ALREADY_EXISTS (it is never implicitly
          revoked — an identical Employee ID must not launder authority)
       • explicit supersession only: request carries supersedeEnrollmentId AND
         the D-16 authority matrix passes — creator of that row, or PA over
         TL/TM rows; a Team Leader NEVER over a PA-created enrollment;
         created_by IS NULL (operator) rows are CLI-only
    transaction: [supersession path only] SELECT supersede row FOR UPDATE
                   → verify authority → SET revoked_at / revoked_by = creator
                 → INSERT admin_enrollments (created_by, created_by_team,
                   created_by_role, expires_at)
                 (partial unique index on live rows = final race guard:
                  two concurrent default-provisions → one 201, one 409 — T15)
    response: enrollment record + ONE-TIME plaintext credential

[Provisioning channel to employee] out of band (verbally/secure message);
  Electron shows the credential once in the governance UI, exactly like today's
  inviteCode result (AdminTeamView.tsx:158-161 precedent)

[Self-registration]
  Employee → Electron RegisterModal (new contract)
    → admin:register → apiClient.registerAdmin({employeeId, enrollmentCredential,
         name, password, confirmPassword, birthdate, sex, fullAddress})
    → POST /api/admin/register
    → AuthService (new enrollment-based path):
       1. reject legacy payload shape (LEGACY_REGISTRATION_CONTRACT)
       2. confirmPassword equality (server-side)
       3. password ≥ 10 chars; name required; birthdate valid; age DERIVED server-side ≥ 18
       4. sex ∈ {male,female,other}; fullAddress ≥ 8 chars
       5. optional email: if provided → format + uniqueness only
       BEGIN
         SELECT * FROM admin_enrollments
           WHERE employee_id = $1 ORDER BY issued_at DESC
           FOR UPDATE                                   ← NO status filter (C-02): locks every row for this employeeId, serializes concurrent redemption, and keeps terminal rows visible so REVOKED/CONSUMED are reachable
         classify (D-15) — all five outcomes reachable and differentiated:
           no rows at all                        → 400 ENROLLMENT_NOT_FOUND
           candidate := rows WHERE consumed_at IS NULL AND revoked_at IS NULL
             (≤1 row — partial unique index backstop)
           candidate exists:
             expires_at <= NOW()                 → 400 ENROLLMENT_EXPIRED
             credential_hash <> sha256(submitted credential)
                                               → 400 INVALID_ENROLLMENT_CREDENTIAL
                                                 (constant code + constant message;
                                                  single full compare; no partial
                                                  or proximity feedback)
             credential matches                 → continue below
           no candidate, most recent row revoked  → 400 ENROLLMENT_REVOKED
           no candidate, most recent row consumed → 400 ENROLLMENT_CONSUMED
           (every state comes from stored lifecycle columns, never from
            credential content — response policy & oracle rationale in §G.x)
         if EXISTS(users WHERE admin_employee_id = enrollment.employee_id) → 409 EMPLOYEE_ID_IN_USE
         INSERT users (role='admin', admin_role='ADMIN',
                       admin_employee_id = enrollment.employee_id, email = optional,
                       birthdate, age(derived), sex, lives_in, is_verified=TRUE)
           ← fails closed with 23505 if the partial unique index races
         compute effective modules/permissions from enrollment target data
           (canonical intersection; INV-N / INV-W)
         INSERT admin_assignments (user_id, team=enrollment.target_team,
             functional_role=enrollment.target_functional_role,
             modules/permissions=canonical-bounded,
             status='ACTIVE', assigned_by=enrollment.created_by,
             enrollment_id=enrollment.id)
           ← INV-A / INV-M partial unique indexes are the final race guard
         UPDATE admin_enrollments SET consumed_at=NOW(), consumed_by=new user id
       COMMIT
       → signToken(committed user)        ← after commit
    → response {token, user, adminContext}
  → Electron: getMe validation → secureStore.saveSession → App.tsx sees ACTIVE
    assignment → ADMIN_SHELL directly (no ASSIGNMENT_REQUIRED, no accept step)
```

### D.3 Team Member path (target, mapped)

```text
[Provisioning — Team Leader]
  TL authenticated with ACTIVE assignment (e.g. TEAM_ALPHA / TEAM_LEADER)
    effectivePermissions includes 'admin.enrollment.provision'
  → POST /api/admin/enrollments
       { employeeId, targetTeam: TL's own team,
         targetFunctionalRole:'TEAM_MEMBER',
         targetModules?, targetPermissions?, expiresHours? }
    guards: auth → requireActiveAssignment → requireModuleAccess('admin_team')
            → requirePermissionCheck('admin.enrollment.provision')
    service validation (same EnrollmentService.provision):
       • targetFunctionalRole='TEAM_MEMBER' requires
         creator.functionalRole='TEAM_LEADER' AND targetTeam = creator's team
         (preserves today's FORBIDDEN_TEAM_BOUNDARY / FORBIDDEN_DELEGATION rules,
          AnalyticsService.createTeamInvite:585-590 precedent)
       • target modules ⊆ CANONICAL_MODULES[targetTeam]
         ⊆ creator's effective modules (never exceed own authority)
       • target permissions ⊆ CANONICAL_POLICY[targetTeam]['TEAM_MEMBER']
       • employeeId required + not already bound to a users row
DEFAULT (C-03 / C-12): if a `PROVISIONING_CONFLICT` enrollment exists for that employeeId →
                   409 ENROLLMENT_ALREADY_EXISTS (never implicitly revoked)
    explicit supersession only (D-16): supersedeEnrollmentId supplied AND
                  authority passes (creator, or PA over TL/TM rows — a Team
                  Leader NEVER over a PA-created enrollment; created_by IS
                  NULL operator rows are CLI-only) → then:
    transaction: SELECT supersede row FOR UPDATE → verify authority
                   → SET revoked_at / revoked_by = creator
                 → INSERT admin_enrollments
    response: enrollment record + ONE-TIME plaintext credential
              (TL sees only its own enrollments once scoped list lands)

[Self-registration] identical to D.2 — same endpoint, same single transaction,
  same INV-A / INV-M guards; only targetTeam/targetFunctionalRole differ.
  Result: ACTIVE assignment in the TL's team with canonical-bounded
  TEAM_MEMBER modules/permissions → Electron goes straight to ADMIN_SHELL.
```

### D.4 First Platform Administrator bootstrap (target, mapped)

```text
[Trusted server operator — out of band, no HTTP, no Electron]
  scripts/provision-pa-enrollment.cjs <employeeId> [--expires-hours N]
    - requires DB connectivity only (same operational model as
      designate-platform-admin.cjs)
    - validates employeeId /^[0-9]{6}$/ and absence of an existing user row
    - INSERT admin_enrollments (
        employee_id, target_team='PLATFORM_GOVERNANCE',
        target_functional_role='PLATFORM_ADMINISTRATOR',
        target_modules=<PA canonical modules>,
        target_permissions=<PA canonical permissions>,
        created_by=NULL  → operator-originated authority,
        created_by_team='PLATFORM_GOVERNANCE',
        created_by_role='PLATFORM_ADMINISTRATOR',
        expires_at=NOW()+interval)
    - prints the one-time plaintext credential to STDOUT exactly once
    - refuses if a PA enrollment (PROVISIONING_CONFLICT) or an existing PA assignment for that
      employeeId exists — **no --force override** (C-11). If a PA must be replaced, a separately
      documented controlled revocation/replacement procedure with explicit authority and state
      transitions is required.

[PA self-registers] exactly the D.2 flow with
  targetTeam='PLATFORM_GOVERNANCE' → ACTIVE PLATFORM_ADMINISTRATOR assignment
  → ADMIN_SHELL with the full PA module set.

[Migration] for the already-designated live PA, Gate 1 backfills an ACTIVE
  PLATFORM_GOVERNANCE assignment linked to a synthetic consumed enrollment
  (source='MIGRATION') so provenance is uniform — see §F.6; re-verified at
  Gate 5.

[Legacy scripts — final lifecycle (C-08 / C-10)]
  promote-admin.cjs
    = RETAINED as explicitly documented break-glass recovery for existing
      accounts only. It operates on an existing user account, changes an
      existing user's role to admin under controlled operator use, and is
      classified as BREAK-GLASS / RECOVERY — not NORMAL ADMIN ONBOARDING.
      It may NOT create a new enrollment, issue an enrollment credential,
      create a new Team Leader enrollment, create a new Platform Administrator
      enrollment, bypass enrollment provisioning for normal onboarding,
      bypass active assignment governance, or create ordinary new Admin
      accounts through a parallel registration path.

    Lifecycle authority division (C-10):
      BEFORE Gate 5 (migration phase):
        may perform documented migration/recovery promotion of a non-admin account.
        Result MUST still satisfy Gate 1 / Gate 5 identity requirements.
        Any resulting Admin without a valid Employee ID remains a migration blocker.

      FROM Gate 5 ONWARD (post-cutover):
        MUST REFUSE to promote a non-admin account to Admin.
        The script must include an explicit post-cutover check:
          if cutover complete AND target account role != 'admin' → REFUSE
        Permitted recovery operations remain restricted to already-existing
        Admin accounts (e.g., role correction, assignment repair).

  designate-platform-admin.cjs
    = MIGRATION-ONLY bootstrap tool; RETIRED after PA enrollment
      bootstrap becomes operationally authoritative. Its current purpose
      is directly tied to the old "existing account → direct PA assignment"
      bootstrap approach, which is superseded by the PA enrollment model.
```

### D.5 Login path (target, mapped)

```text
Electron LoginView (employee ID + password, portal fixed to 'admin')
  → main LOGIN handler (ipcHandlers.ts:190-275, modified)
  → apiClient.login({portal:'admin', employeeId, password})
  → POST /api/auth/login  (extended contract; rate limiter unchanged)
  → AuthService.login (modified):
      trim employeeId → _checkLoginLockout (reuse; key admin-portal lockout
        on employeeId) → findByEmployeeIdWithPassword(admin_employee_id lookup)
      → deleted / deletion-due checks → bcrypt.compare → clear failed attempts
      → portal==='admin' branch:
          • REJECT {email,password} payloads → EMPLOYEE_ID_REQUIRED
          • role === 'admin' required → EMPLOYEE_PORTAL_MISMATCH otherwise
          • no OTP (preserves current admin login behaviour, B2.8)
      → signToken → {token, user}
  → apiClient.getMe(token) → role check → extractAdminUser
      (now includes the employeeId alias, Gate 6)
  → secureStore.saveSession → assignmentContext ACTIVE → ADMIN_SHELL

Legacy email+password admin login is rejected at Gate 5 with
EMPLOYEE_ID_REQUIRED. The backfill runs in Gate 1 and is re-verified as
Gate 5's entry condition, so no state exists in which a user is
admin-only-email or admin-only-employeeId: every admin row has
admin_employee_id before the login switch flips (§F.6). If ANY
users.role='admin' row is unresolved at that point, Gate 5 is placed on
HOLD — the cutover does not proceed (C-01; §F.4 verification criterion).
```

### D.5.x C-08 / C-10 / C-11 Security Constraints — Break-Glass Tooling Boundaries (Finalized)

The corrected plan explicitly proves that retaining `promote-admin.cjs` does not undermine the target architecture:

```text
normal registration
≠
break-glass recovery

break-glass recovery
≠
enrollment provisioning
```

**Explicit boundaries for `promote-admin.cjs` (C-08 / C-10):**

| Property | Constraint |
|---|---|
| Invocation context | Operator-controlled out-of-band mechanism only — CLI, requires DB access, no HTTP endpoint, no Electron IPC exposure |
| Input | Existing user account (by email) — operates on an identity that already exists in `users` |
| Effect | Changes existing user's `role` to `'admin'` and `admin_role` to `'ADMIN'`; clears seller fields; **does not assign an Employee ID, does not create an assignment, does not create an enrollment** |
| Prohibited | Creating a new enrollment; issuing an enrollment credential; creating a new Team Leader enrollment; creating a new Platform Administrator enrollment; bypassing enrollment provisioning for normal onboarding; bypassing active assignment governance; creating ordinary new Admin accounts through a parallel registration path |
| Classification | BREAK-GLASS / RECOVERY — documented as emergency tooling for existing identity recovery |

**Lifecycle authority division (C-10):**

| Phase | Authority |
|---|---|
| BEFORE Gate 5 (migration) | May perform documented migration/recovery promotion of a non-admin account. Result MUST still satisfy Gate 1 / Gate 5 identity requirements. Any resulting Admin without a valid Employee ID remains a migration blocker. |
| FROM Gate 5 ONWARD (post-cutover) | **MUST REFUSE** to promote a non-admin account to Admin. The script must include an explicit post-cutover check: `if cutover complete AND target account role != 'admin' → REFUSE`. Permitted recovery operations remain restricted to already-existing Admin accounts (e.g., role correction, assignment repair). |

**Explicit boundaries for `designate-platform-admin.cjs`:**

| Property | Constraint |
|---|---|
| Lifecycle | Migration-only bootstrap tool; **RETIRED** after PA enrollment bootstrap becomes operationally authoritative (Gate 1 completion) |
| Invocation context | Operator-controlled out-of-band mechanism — CLI, requires DB access |
| Effect | Inserts ACTIVE `PLATFORM_GOVERNANCE` / `PLATFORM_ADMINISTRATOR` assignment for an existing user |

**PA bootstrap `provision-pa-enrollment.cjs` — no force override (C-11):**

| Property | Constraint |
|---|---|
| Conflict handling | Refuses if a PA enrollment (`PROVISIONING_CONFLICT`) or existing PA assignment exists. **No `--force` override.** PA replacement requires a separately documented controlled revocation/replacement procedure with explicit authority and state transitions. |

**Verification requirements (test cases proving architectural separation):**

| ID | Case | Expect |
|---|---|---|
| T54 | Normal Admin enrollment APIs (`POST /api/admin/enrollments`, `POST /api/admin/register`) cannot invoke the break-glass path (`promote-admin.cjs` logic) | Separate code paths; no shared service entry points; `promote-admin.cjs` not imported by any backend route or service |
| T55 | Electron client cannot invoke the break-glass path | No IPC channel, no preload exposure, no API client method references `promote-admin.cjs` |
| T56 | Break-glass tooling cannot mint enrollment credentials | `promote-admin.cjs` and `designate-platform-admin.cjs` do not call `EnrollmentService.provision()`, do not generate credentials, do not write to `admin_enrollments` |
| T57 | Break-glass tooling cannot silently create ordinary new enrollment records | Verified by code inspection: scripts only touch `users` and `admin_assignments` (legacy), never `admin_enrollments` |
| T57a | Post-Gate-5 break-glass promotion rejection (C-10) | Given existing `users` row with `role != 'admin'`, after Gate 5 cutover, `promote-admin.cjs` must fail closed. Verify no `role='admin'`, no `admin_employee_id`, no Admin assignment, no enrollment, no credential created as side effect. |
| T57b | Permitted recovery against already-Admin account (C-10) | Given existing `users` row with `role='admin'`, `promote-admin.cjs` recovery operation (e.g., role correction) succeeds without violating Employee ID / assignment invariants. |
| T58 | PA bootstrap conflict rejection (C-11) | Verify `provision-pa-enrollment.cjs` refuses when: (1) conflicting `PROVISIONING_CONFLICT` PA enrollment exists; (2) existing PA assignment exists; (3) other singleton conflict per Job 2.6.1. Verify refusal produces **no mutation**. |

These tests must be implemented in the Tier B adversarial suite (Gate 8) to prove the target architecture's integrity is not compromised by the retained break-glass capability.

### D.6 Target component map

| Concern | Backend (new / changed) | Electron (new / changed) |
|---|---|---|
| Enrollment store | `admin_enrollments` table + new `EnrollmentRepository` / `EnrollmentService` (mirrors the invite section of `AnalyticsService`) | — |
| Provisioning API | new `adminEnrollment.routes.cjs` mounted beside `adminTeam.routes.cjs`; guards via existing `adminPolicy.cjs` middleware | new `admin:enrollment:provision` / `:list` / `:revoke` IPC + `apiClient` methods |
| Registration | `AuthService.registerAdmin` rewritten to the enrollment path; `registerAdminSchema` replaced | `RegisterModal.tsx` fields: employeeId + enrollmentCredential; `RegisterRequestSchema` replaced |
| Login | `AuthService.login` extended with `portal:'admin'` + Employee ID branch | `LoginView.tsx` employee-ID input; `LoginCredentials` type extended |
| `/auth/me` admin context | `AuthService.getMe` keeps its shape; `employeeId` alias added to the public admin payload | `extractAdminUser`, `AdminUser` type (`employee_id` finally populated) |
| Assignment state | `admin_assignments` + `enrollment_id` provenance; INV-A/INV-M unchanged | `AssignmentRequiredView` becomes informational; navigation filtering unchanged |
| Bootstrap | `scripts/provision-pa-enrollment.cjs` | none (out of band by design) |
| Legacy retirement | `ensureAdminSystemTables` stops creating invites/codes at Gate 9; **issuance** routes 410 at Gate 4, **redemption** routes 410 at Gate 9 (C-06) | invite/code issuance panel removed from `AdminTeamView` in the **Gate 4 release** — same release as the server-side issuance cutoff |

---

## E. Gap Matrix

Columns: **Current** (as-built) → **Target** (Job 2.6.1) → **Gap** (what is missing/wrong) → **Change** (planned work) → **Dep** (gate/dependency) → **Risk** (L/M/H).

| # | Area | Current | Target | Gap | Change | Dep | Risk |
|---|---|---|---|---|---|---|---|
| E1 | DB schema — enrollment | No `admin_enrollments` anywhere (B1.1); registration auth lives in `admin_invites`/`admin_codes` (B1.2) | `admin_enrollments` sole registration authorization record | Table, indexes, and repository layer entirely absent | New table DDL (§F.1), new `EnrollmentRepository`/`EnrollmentService` | Gate 1 → 2 | M |
| E2 | DB schema — identity | `users.email NOT NULL UNIQUE`; `admin_employee_id` nullable/unindexed/non-unique (B1.3/B1.4) | Employee ID = sole required identity key; email optional | `NOT NULL` blocks email-free registration; no uniqueness race guard | `ALTER email DROP NOT NULL` + partial unique index on `admin_employee_id`; service-level checks (§F.2) | Gate 1 | **H** (backfill correctness) |
| E3 | Registration API | `POST /api/admin/register` requires `inviteCode` + email-bound invite/access code; no `confirmPassword` check; token signed pre-COMMIT (B3.3/B3.5/B3.8) | Enrollment-based redemption: employeeId + enrollment credential; full server-side validation; sign after COMMIT | Endpoint exists but wrong authorization model, wrong validation, wrong ordering | Rewrite `AuthService.registerAdmin` + `registerAdminSchema`; new error codes; COMMIT-then-sign reorder | Gate 2, 4 | **H** (auth boundary) |
| E4 | Enrollment domain | N/A | Provision/list/revoke with TL→TM and PA→TL delegation rules | No `EnrollmentService`, no routes, no permissions | New service + `adminEnrollment.routes.cjs`; add `admin.enrollment.provision`/`admin.enrollment.revoke` to `CANONICAL_POLICY` | Gate 2 → 3 | M |
| E5 | Assignments | Created via legacy `assignment/accept`, PA `POST /api/admin/assignments`, or CLI designate script; provenance `invite_id`/`code_id` (B4.3) | Created atomically inside registration from enrollment (`enrollment_id`); INV-A/INV-M/N/W enforced | No `enrollment_id` column; registration creates no assignment (B4.6); accept path is a second step | Add `enrollment_id` FK; create ACTIVE assignment inside registration tx; keep INV-A/INV-M as race guards | Gate 1, 2, 4 | **H** (transactional integrity) |
| E6 | Login | Email+password only (`/api/auth/login`); no Employee ID lookup (B2.1/B2.5); docs falsely claim `POST /api/admin/login` (B2.14) | Employee ID + password for `portal:'admin'` | No `findByEmployeeIdWithPassword`, no portal='admin' branch, no admin lockout keying on employeeId | Extend `AuthService.login`; extend `LoginCredentials`; reject email for admin portal | Gate 5 (+E2 backfill @100% — any unresolved row = HOLD, C-01) | **H** (lockout/recovery parity) |
| E7 | Middleware / policy | `requireActiveAssignment`/`requireModuleAccess`/`requirePermissionCheck` already correct for the target model (B2.11/B2.12) | Same enforcement, plus enrollment permissions | Missing two permissions in `CANONICAL_POLICY`; everything else already fits | Add permissions only; no middleware redesign | Gate 2 | L |

| # | Area | Current | Target | Gap | Change | Dep | Risk |
|---|---|---|---|---|---|---|---|
| E8 | `/api/auth/me` | Returns `admin_employee_id` as `adminEmployeeId` but never an `employee_id` alias; Electron `AdminUser.employee_id` is always null (B5.6/B2.15) | Employee ID visible to the client as the identity field | Field-name mismatch between backend payload and Electron type | Add `employee_id` alias in the admin branch of `AuthService.getMe` / public user serialization | Gate 6 | L |
| E9 | Electron registration | `RegisterModal` requires email + 6-digit code with invite binding (B5.7/B5.8); client mirrors legacy contract exactly | employeeId + enrollmentCredential (+ contact email optional) | Whole form, `RegisterRequestSchema`, and validation logic target the legacy model | Replace form fields and schema; remove invite-specific messages; add server-error mapping for `ENROLLMENT_*` codes | Gate 4 → 7 | M |
| E10 | Electron login | Email + password inputs; portal fixed `buyer` behind the scenes (B5.10/B5.11) | Employee ID + password | Input type, placeholder, validation, and `LoginCredentials` type all email-based | Update `LoginView`, `apiClient.login`, `LoginCredentials`; keep lockout/retry UI unchanged | Gate 5 → 7 | M |
| E11 | IPC contracts | `admin:register`, `admin:login`, `admin:session` channels exist; enrollment channels absent (B5.2) | Same auth channels (new payload), plus enrollment management channels | No `admin:enrollment:*` channels; no channel names for provisioning | Extend `ipc-contracts.ts` with provision/list/revoke requests, results, and channel constants; keep auth channel names stable | Gate 3, 7 | L |
| E12 | Preload / handlers | **Verified path: `admin_electron/preload/index.ts`** (B5.14) exposes `register`/`login`; `admin_electron/main/ipcHandlers.ts` implements auth + invite handlers (B5.3/B5.4). Note: `admin_electron/main/preload.ts` does **not** exist (C-05) | New enrollment invokers; auth handlers with new payloads | No enrollment handlers; `invite:*` issuance handlers become legacy | Add enrollment handlers; update `REGISTER`/`LOGIN` handlers; retire invite **issuance** IPC at Gate 4, keep redemption IPC until Gate 9 (C-06) | Gate 4, 7 | L |
| E13 | AdminShell / views | `AssignmentRequiredView` offers code redemption (B5.18); `AdminTeamView` issues invites with plaintext code display (B5.17) | Informational assignment state; enrollment credential issuance UI (TL/PA) | Redemption form must disappear; invite issuance UI must be replaced by enrollment UI and its server endpoints cut off | Rewrite `AssignmentRequiredView`; replace invite panel with enrollment provision/list/revoke in team governance view; renderer invite issuance panel removed **in the same release** as the server-side issuance cutoff (C-06); nav filtering logic unchanged | Gate 4 (issuance cutoff) → 7 (panel) → 9 (redemption) | M |
| E14 | PA bootstrap | CLI `promote-admin.cjs` + `designate-platform-admin.cjs` operate on an existing email account (B6.2/B6.3) | Operator provisions PA enrollment → PA self-registers | No enrollment-issuing bootstrap script; `PLATFORM_ADMIN_EMAIL` absent (B6.4) | New `scripts/provision-pa-enrollment.cjs`; `promote-admin.cjs` retained as break-glass recovery; `designate-platform-admin.cjs` retired after PA enrollment bootstrap authoritative (C-08) | Gate 1, 3 | M |
| E15 | Tests / verification | All auth tests encode invite/code or email-login expectations (B7.1-B7.9); nothing tests enrollments (B7.10) | Full matrix in §I | Test surface built entirely around the legacy contract | Rewrite/extend script tests, property tests, Electron tests, add migration verifier | Gate 8 | M |
| E16 | Legacy cleanup | `ensureAdminSystemTables()` recreates invites/codes every boot (B8.5); `ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS` still live (B8.1-B8.3); `IT_*` vars stale (B8.4) | Legacy tables/routes/vars retired; enrollment-only runtime | Boot-time recreation blocks any drop; dead config misleads operators | Remove from startup list, 410 legacy routes, delete env docs, drop tables last (§F.7) | Gate 9 | M |

**Risk summary:** three HIGH items (E2 identity backfill, E3 registration boundary, E5 transactional assignment creation) all sit on the registration transaction; they are gated sequentially (1 → 2 → 4) and must pass §I tests before Gate 5 flips login — and Gate 5 additionally requires **100% Employee ID coverage, otherwise the cutover is held** (C-01).

---

## F. Database / Migration Plan (no migration code in this document)

### F.1 New object: `admin_enrollments`

| Column | Type / rule | Purpose |
|---|---|---|
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | matches `admin_codes`/`admin_invites` style |
| `employee_id` | `VARCHAR(6) NOT NULL`, regex-validated in service (`^[0-9]{6}$`) | intended Admin identity key |
| `employee_id_normalized` | optional; only if normalization is introduced — **decision: store as provided, compare exactly** (see §G phase 2) | avoids silent leading-zero ambiguity |
| `target_team` | `VARCHAR` NOT NULL, must be one of `PLATFORM_GOVERNANCE`, `TEAM_ALPHA`…`TEAM_DELTA`/`TEAM_ECHO` (canonical set) | INV-N input |
| `target_functional_role` | `VARCHAR NOT NULL` CHECK IN (`TEAM_LEADER`,`TEAM_MEMBER`,`PLATFORM_ADMINISTRATOR`) | delegation model |
| `target_modules` | `JSONB NOT NULL` (canonical subset) | INV-W input |
| `target_permissions` | `JSONB NOT NULL` (canonical subset) | INV-W input |
| `credential_hash` | `VARCHAR(64) NOT NULL UNIQUE` — SHA-256 hex of the credential | single secret verification; UNIQUE prevents two live rows sharing a hash |
| `created_by` | `UUID NULL REFERENCES users(id)` (NULL only for operator-originated bootstrap) | provenance |
| `created_by_team`, `created_by_role` | `VARCHAR NULL` | creator scope for scoped listing |
| `issued_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | audit |
| `expires_at` | `TIMESTAMPTZ NOT NULL` (default TTL from config, clamped like invites) | expiry gate |
| `revoked_at`, `revoked_by` | `TIMESTAMPTZ NULL`, `UUID NULL` | revocation gate |
| `consumed_at`, `consumed_by` | `TIMESTAMPTZ NULL`, `UUID NULL` | single-use gate; CHECK: consumed implies not revoked-or-both-null consistency enforced in service + partial indexes |

**Indexes/constraints:** partial unique on (`employee_id`) `WHERE consumed_at IS NULL AND revoked_at IS NULL` (at most one redeemable row per employee — the database backstop for the C-03 default-reject rule; the index does not consider `expires_at`, so an **expired-but-unrevoked row still counts as "live" for provisioning** and may only be cleared by explicit, authority-checked supersession — never implicitly); index on (`consumed_at`,`revoked_at`,`expires_at`) for list/expire queries; index on (`created_by`). Status is derived (never a stored enum), matching Job 2.6.1 §16.3 status semantics and driving the D-15 in-transaction classification.

### F.2 Changes to existing objects

| Object | Change | Why | Reversible? |
|---|---|---|---|
| `users.email` | `DROP NOT NULL`; replace global unique index with partial unique `UNIQUE (email) WHERE email IS NOT NULL` | target registration requires email-free accounts (D-9) | YES (re-add NOT NULL only after verifying no NULLs) |
| `users.admin_employee_id` | add partial unique `UNIQUE (admin_employee_id) WHERE admin_employee_id IS NOT NULL`; keep `VARCHAR(6)` | database-level race guard for E2 (D-10) | YES (drop index) |
| `admin_assignments` | add `enrollment_id UUID NULL REFERENCES admin_enrollments(id) ON DELETE SET NULL`; keep `invite_id`/`code_id` nullable until retirement | provenance per Job 2.6.1 §21.1 (D-11) | YES (drop column) |
| `admin_assignments` INV-A / INV-M partial indexes | **unchanged** — already exactly the target concurrency guards (B1.9) | registration tx relies on them | n/a |
| `admin_invites`, `admin_codes` | **no structural change during migration**; issuance stops at Gate 4 (route-level 410, no schema change), tables dropped only at final retirement | outstanding invites/codes must remain redeemable during the compatibility window (C-06) | n/a |

### F.3 Migration ordering (gates map 1:1 to §12)

1. **Gate 1a — additive DDL:** create `admin_enrollments` (no consumer yet; zero behaviour change).
2. **Gate 1b — additive DDL:** add `admin_assignments.enrollment_id` (nullable; no consumer yet).
3. **Gate 1c — PRE-BACKFILL INVENTORY / PREFLIGHT (read-only):** run an extended preflight audit (reuse `preflight-assignment-migration.cjs` pattern) detecting and reporting for every existing `role='admin'` user:
   - Count of admins total / with valid Employee ID / without Employee ID
   - Any duplicate `admin_employee_id` values among admins
   - Any `admin_employee_id` that is non-numeric or not 6 digits
   - Count of admins with NULL `email` (currently impossible, but verify after 1e)
   - Outstanding (unused, unexpired) rows in `admin_invites` and `admin_codes`
   - Count of ACTIVE / SUSPENDED / REVOKED `admin_assignments`, and any user with `role='admin'` but **no** ACTIVE assignment
   - Any `admin_assignments` row with both `invite_id` and `code_id` NULL and `assigned_by` NULL (CLI-designated rows; need provenance backfill per F.6)
   - Produce the migration action set.
   - **Abort Gate 1c ONLY for unrecoverable structural problems** (items 2 or 3 non-zero — duplicates or malformed IDs that prevent safe backfill). A NULL Employee ID by itself does **not** abort Gate 1c; it is an action item for Gate 1d.
4. **Gate 1d — RESOLUTION / BACKFILL**: Employee IDs per §F.5 (batched transactions with uniqueness re-check; abort on collision) **and** the assignment-provenance / existing-state backfill per §F.6.
5. **Gate 1e — POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION:** verify 100% of `users.role='admin'` rows have valid, unique 6-digit `admin_employee_id` (0 NULL, 0 malformed, 0 duplicates). **Only then** add partial unique index on `admin_employee_id`; relax `email NOT NULL` and swap the email unique index to partial.
6. **Gates 2-4:** application code only (no DDL).
7. **Gate 5:** login switch (code only; DB already capable). Entry condition re-verifies Gate 1e result.
8. **Gate 9:** legacy retirement DDL last (§F.7).

Each step is independently deployable and independently verifiable; no step changes behaviour before its consumers exist. Deliver as `scripts/migrations/<date>_job262_<step>.sql` (+ rollback file) per the convention already used for `20260915_admin_assignments.sql` and `20260907_model_a_unified_admin.sql`.

### F.4 Data inventory before backfill (Gate 1c audit output)

The extended preflight must report, per environment:

1. Count of `users WHERE role='admin'` total / with `admin_employee_id` / without.
2. Any duplicate `admin_employee_id` values among admins (must be zero before index creation; **non-zero aborts Gate 1c**).
3. Any `admin_employee_id` that is non-numeric or not 6 digits (must be zero; **non-zero aborts Gate 1c**).
4. Count of admins with NULL `email` (currently impossible, but verify after 1e).
5. Outstanding (unused, unexpired) rows in `admin_invites` and `admin_codes` — these define the deprecation window size.
6. Count of ACTIVE / SUSPENDED / REVOKED `admin_assignments`, and any user with `role='admin'` but **no** ACTIVE assignment (these users are currently in `ASSIGNMENT_REQUIRED`; they are **not** auto-enrolled — see F.6 rule P4).
7. Any `admin_assignments` row with both `invite_id` and `code_id` NULL and `assigned_by` NULL (CLI-designated rows; need provenance backfill per F.6).

**Gate 1c abort conditions:** items 2 or 3 non-zero (unrecoverable structural problems). A NULL Employee ID (item 1's "without" count) does **not** abort Gate 1c; it is recorded as a backfill action item for Gate 1d.

**Gate 1e verification criterion (C-01 / C-07)** — evaluated at Gate 1e completion and re-verified immediately before the Gate 5 login switch:

```text
Gate 1e / Gate 5 entry condition:
100% of users.role='admin' have unique, valid 6-digit admin_employee_id.
Any unresolved row = HOLD.
→ Employee ID login cutover is not enabled for the Admin portal while
  any Admin account lacks a valid Employee ID.
```

### F.5 Employee ID backfill rules (Gate 1d)

| Rule | Case | Action |
|---|---|---|
| R1 | Admin user already has `admin_employee_id` matching `^[0-9]{6}$` and unique | keep; no write |
| R2 | Admin user has NULL `admin_employee_id` but a legacy `admin_codes` row (for their email) with `assigned_employee_id` | adopt that value if still free; else fail the gate and demand operator resolution |
| R3 | Admin user has NULL and no legacy source | operator-assigned ID written by an explicit, logged script (`scripts/backfill-admin-employee-ids.cjs`, new, migration-only); **no random auto-generation** — Employee IDs are organizational identities, not secrets |
| R4 | Admin user with NULL and **no** resolvable valid ID source | **BLOCKER FOR THE LOGIN CUTOVER (HOLD)** — the row is reported by the Gate 1c preflight with an operator action item and Gate 1e / Gate 5 is **not enabled** for the Admin portal until it is resolved (C-01); the account continues on existing email login until then. A post-cutover "non-loginable" state does not exist in this plan |
| R5 | Non-admin users (`buyer`/`seller`) | untouched; they keep email login; `admin_employee_id` remains NULL and excluded by the partial index |

Backfill runs in one transaction per batch, re-checks uniqueness with `SELECT ... FOR UPDATE` semantics before each update. **Result recording uses only mechanisms verified in this repository:** (a) stdout PASS/FAIL reporting — the `test-assignment-migration.cjs` convention (verified: it writes no DB rows, only `console.log`); (b) an optional file-based JSON audit artifact written by the script — the `scripts/audit_test_sellers.cjs` `fs.writeFileSync(auditLogPath, …)` pattern (verified). **NOT FOUND — persistent migration audit table for admin migrations:** the only migration-history table in the schema is `delivery_migration_history` (`schema.sql:2239-2245`), which is Delivery-domain-scoped and immutability-protected. If a DB-persistent migration audit trail is later required it is classified **REQUIRES IMPLEMENTATION** (dependency: new table + writer in the migration runner; scope: separate from this plan's baseline) — see Correction Record C-04.

**Gate 1e / Gate 5 entry condition (C-01 / C-07): No login behaviour changes until R1–R4 hold for 100% of `users.role='admin'` rows — valid, unique, 6-digit `admin_employee_id` on every admin row. Any unresolved row = HOLD: the Employee ID login cutover is not enabled, and no admin account is ever left non-loginable.**

### F.6 Assignment provenance + existing-state backfill (Gate 5 precondition)

| Rule | Case | Action |
|---|---|---|
| P1 | `admin_assignments` row created by invite/code redemption (has `invite_id` or `code_id`) | leave as-is; `enrollment_id` stays NULL; legacy provenance columns are retained until Gate 9 |
| P2 | CLI-designated rows (`invite_id`/`code_id`/`assigned_by` all NULL — PA script output) | create a **synthetic consumed enrollment** (`employee_id` = the PA's `admin_employee_id`, `target_team`/`target_functional_role` = the row's values, `created_by` = NULL, `created_by_team` = 'PLATFORM_GOVERNANCE', `consumed_at` = migration timestamp, no credential ever issued — `credential_hash` = migration sentinel) and set `assignments.enrollment_id` to it; uniform provenance for audit queries |
| P3 | Rows created via `POST /api/admin/assignments` (have `assigned_by`, no invite/code) | same synthetic-consumed-enrollment treatment as P2 with `created_by = assigned_by`, executed only if F.4 item 7 reports them; otherwise skipped |
| P4 | Admin user with **no** ACTIVE assignment | stays `ASSIGNMENT_REQUIRED` by design (no auto-grant, per Job 2.6.1 — authority is never implicit). Resolution during deprecation window: (a) an authorized PA/TL provisions an enrollment **for that existing employee ID**, and the migration helper binds it to the existing user instead of creating a new one (redeem-to-existing-user branch), or (b) the legacy `assignment/accept` path while it is still live. After Gate 9 only (a) exists |
| P5 | ACTIVE assignment users | untouched; they continue to log in through Gate 5 with only the credential-type change |

Synthetic enrollment rows are marked `credential_hash = 'MIGRATION-NO-CREDENTIAL:<uuid>'` so they can never match a submitted credential (the sentinel contains `:` and is longer than any 10-digit input).

### F.7 Legacy issuance cutoff, compatibility window and retirement sequence (C-06)

The corrected sequence strictly separates **issuance** (minting new legacy credentials) from **redemption** (consuming already-issued credentials):

```text
Gate 4: enrollment system authoritative
   → STOP creation of all new legacy invites/codes (server 410 + renderer
     panel removed in the SAME release)
   → outstanding legacy credentials remain redeemable
   → track outstanding legacy inventory (F.4 item 5, DB queries)
   → inventory reaches zero
Gate 9: retire legacy redemption → remove startup recreation → DROP tables
```

**Phase A — Issuance cutoff (Gate 4).** In the single Gate 4 release:
- `POST /api/admin/team/invites`, `POST /api/admin/team/generate-code`, and every other legacy invite/code **minting** entry point (routes *and* the underlying `AnalyticsService` methods) return `410 ENDPOINT_DECOMMISSIONED` — no path can create a new legacy credential after this point.
- The Electron invite issuance panel is removed from `AdminTeamView` **in the same release** (client/server bundled — §13 assumption 4), closing both possible control gaps: "UI stopped but API still mints" and "API live with no UI".
- **Redemption remains fully open:** the legacy registration branch (payload discriminator — §G phase 6) and `POST /api/admin/assignment/accept` keep working for previously issued credentials.
- `Deprecation: true` headers may annotate issuance routes during the Gate 3 → Gate 4 transition only.

**Phase B — Compatibility window (Gate 4 → Gate 9).** During it:

- Outstanding `admin_invites` / `admin_codes` credentials are redeemable through the preserved redemption endpoints; no *new* ones exist or can be created.
- Inventory is tracked by direct DB queries against `admin_invites` / `admin_codes` (F.4 item 5) — this is the Gate 9 step-1 metric; no new audit table is required (C-04).
- `ensureAdminSystemTables()` keeps running (it would otherwise re-create dropped tables).

**Phase C — Retirement sequence (Gate 9; ordered, each step separately verifiable):**

1. Inventory confirms zero unused, unexpired `admin_invites`/`admin_codes` rows **and** zero legacy redemptions in the soak window (F.4 item 5 = 0).
2. Re-verify the Phase A cutoff: issuance endpoints return 410 and no renderer issuance IPC/UI exists (T53).
3. Legacy registration branch in `AuthService.registerAdmin` returns `400 LEGACY_REGISTRATION_CONTRACT` unconditionally (payload discriminator retired).
4. **Redemption-class** endpoints — `POST /api/admin/assignment/accept` and the invite/code listing routes — return `410 ENDPOINT_DECOMMISSIONED` (precedent: `auth.routes.cjs:226-229`). Issuance (Gate 4) and redemption (Gate 9) are deliberately **not** retired at the same time (C-06).
5. Remove `ensureAdminSystemTables()` and the `adminSystemDDL` (B1.6) from the startup reconciliation list (`server.cjs:3140-3156`); deploy twice and verify boots no longer create the tables.
6. Retire env documentation: `ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS` (`.env.example:100-104`), stale `IT_*` vars (`render.yaml:80-85`); keep `ADMIN_BOOTSTRAP_KEY` removal aligned with the dead-key service code.
7. Delete dead code: bootstrap service branch, invite/code minting sections of `AnalyticsService` (redemption-side helpers already unreachable after step 4), `canGenerateAdminInvites` invite path.
8. **Last:** DROP `admin_invites` and `admin_codes` (data-destructive; only after steps 1-7 have soaked), then update `verify-hosted-cloud-infrastructure.cjs:94-99`, `verify-live-neon-post-migration.cjs`, `test-model-a-migration.cjs`, `verify-representative-accounts.cjs`, `test-backend-authorization.cjs` cleanup logic, and `adminAccessCodeValidation.test.js` accordingly.
9. Update `schema.sql` to the target state and regenerate documentation (`docs/Job_2.6.1_Admin_Authorization_Model.md` status column from "Proposed" to implemented).

Rollback note: the Phase A issuance cutoff is reversible before Gate 9 by re-enabling the issuance routes (only justifiable if inventory > 0 and the new path has a defect — see §11); steps 1-7 are otherwise reversible; step 8 is not — hence it is last, gated on a fresh backup and the F.4 inventory being zero.

---

## G. Backend Implementation Plan (11 ordered phases)

Every phase lists: **scope**, **transaction boundary**, **security checkpoint**, **exit criteria**. Gate mapping: P1+P5→Gate 1, P2→Gate 2, P3→Gate 3, P4+P6→Gate 4, P7→Gate 5, P8→Gate 6, P9→Gate 7, P10→Gate 8, P11→Gate 9. Phases are numbered in workstream order; **execution order is fixed by §12** — notably Phase 5 (backfill tooling) is developed and executed inside Gate 1 alongside Phase 1, because no identity-dependent code may ship before it completes (§12 invariant 2).

### Phase 1 — Schema foundation (Gate 1)
- **Scope:** `admin_enrollments` DDL (§F.1); `admin_assignments.enrollment_id` (§F.2); extended preflight (§F.4) added to `preflight-assignment-migration.cjs`; no application consumers.
- **Tx:** DDL delivered as `scripts/migrations/<date>_job262_*.sql` + matching rollback file per the repo convention (§13 assumption 2); each statement applied as its own migration step, with step results recorded via stdout PASS/FAIL and an optional file-based JSON artifact (verified mechanisms — C-04; no persistent migration-audit table exists).
- **Checkpoint:** additive-only review — diff proves no existing column/index/constraint changed; `schema.sql` unchanged until Gate 9 (documented divergence note instead).
- **Exit:** preflight passes in dev/staging/prod clone; `verify-hosted-cloud-infrastructure.cjs` extended to also assert `admin_enrollments` exists.

### Phase 2 — Enrollment domain service (Gate 2)
- **Scope:** `backend/src/services/EnrollmentService.cjs` + `backend/src/repositories/EnrollmentRepository.cjs` (mirroring `AuthService`/`UserRepository` layering); add `admin.enrollment.provision` / `admin.enrollment.revoke` to `CANONICAL_POLICY` in `adminPolicy.cjs` for `TEAM_LEADER` (teams 1-5) and `PLATFORM_ADMINISTRATOR` only; credential generator using `crypto.randomInt` (verify `_genNumeric` first, B5 note D-8); `normalizeEmployeeId` helper (trim only — exact-match semantics).
- **Tx:** `provision()` = single tx with the C-03 default rule: if a live (unconsumed, unrevoked) row exists for the employeeId → `409 ENROLLMENT_ALREADY_EXISTS`, never an implicit revoke; only when `supersedeEnrollmentId` is supplied **and** the D-16 authority matrix passes does the tx lock that row (`FOR UPDATE`), re-verify authority, set `revoked_at`/`revoked_by`, then INSERT. `revoke()` = single tx (`SELECT ... FOR UPDATE` → D-16 authority check → set `revoked_at` only if not consumed). `list()` = read-only, scoped by `created_by` (PA sees all).
- **Checkpoint:** every `provision` call must come from an ACTIVE assignment (service asserts, not just route middleware — defense in depth); supersession authority (D-16) is re-asserted inside the service as well; target data canonical-intersection verified against `CANONICAL_MODULES`/`CANONICAL_POLICY`; plaintext credential exists only in the return value and is never logged — only `credential_hash` may appear in diagnostic output (safe-logging discipline; no persistent audit table is assumed — C-04).
- **Exit:** service unit/property tests green (§I T1-T8); no route exposed yet.

### Phase 3 — Provisioning API (Gate 3)
- **Scope:** `backend/src/routes/adminEnrollment.routes.cjs` mounted in `server.cjs` beside `adminTeam.routes.cjs`: `POST /api/admin/enrollments`, `GET /api/admin/enrollments`, `PATCH /api/admin/enrollments/:id/revoke`; controller methods following `AnalyticsController` conventions; validation via the same schema-validation middleware style as existing routes.
- **Tx:** none in routes (service owns transactions); responses built from service return values only.
- **Checkpoint:** `auth` → `requireActiveAssignment` → `requireModuleAccess('admin_team')` → `requirePermissionCheck('admin.enrollment.provision'|'admin.enrollment.revoke')`; TL provisioning rejected cross-team with the same 403 family as today (`FORBIDDEN_TEAM_BOUNDARY`/`FORBIDDEN_DELEGATION`); TM provisioning attempts → `403 PERMISSION_DENIED`.
- **Exit:** endpoint script tests green (§I T9-T16); `test-backend-authorization.cjs` extended with enrollment cases and still passing its legacy cases.

### Phase 4 — Registration API (Gate 4)
- **Scope:** rewrite `AuthService.registerAdmin` to the enrollment path (§D.2 tx); replace `registerAdminSchema`; new error codes (§G table below); `AuthController.registerAdmin` response shape unchanged (`{token,user,message}` + new `adminContext`); move `signToken` **after** COMMIT (also fixes B3.8 for any residual code path).
- **Tx:** one transaction: lock **all** enrollment rows for the employeeId (`SELECT … WHERE employee_id = $1 ORDER BY issued_at DESC FOR UPDATE` — no status filter, D-15/C-02) → lifecycle classification (NONE/EXPIRED/REVOKED/CONSUMED → their explicit 400s; LIVE → single credential compare) → `INSERT users` → `INSERT admin_assignments` (INV-A/INV-M as final guards) → `UPDATE admin_enrollments consumed` → COMMIT → sign.
- **Checkpoint:** rate limiter retained (`auth.routes.cjs:230`, 12/h); server-side `confirmPassword` equality; age derived from birthdate (never trusted from client); email, if present, checked only for format+uniqueness and never for admission; partial unique index `23505` errors mapped to `409 EMPLOYEE_ID_IN_USE` / `409 EMAIL_IN_USE` instead of 500; registration without an ACTIVE-assignment creation is impossible (same tx).
- **Exit:** §I T20-T27 green, including concurrent-redemption and duplicate-employeeId race tests; legacy payload returns `400 LEGACY_REGISTRATION_CONTRACT` only when Gate 9 step 3 has run — **until then** the legacy branch still executes (dual-path, Phase 6).

### Phase 5 — Backfill tooling & execution (Gate 1 sub-steps 1c–1d; re-verified at Gate 1e and Gate 5)
- **Scope:** `scripts/backfill-admin-employee-ids.cjs` (new, migration-only, operator-driven) implementing §F.5 rules R1-R5; `scripts/provision-pa-enrollment.cjs` (§D.4) created here rather than at Gate 3 because it must run before/with the PA provenance backfill; provenance backfill implementing §F.6 P2/P3.
- **Tx:** batched per-user transactions with `FOR UPDATE` uniqueness re-check; provenance backfill one tx per assignment row; results recorded via stdout PASS/FAIL + a file-based JSON audit artifact carrying operator identity (verified mechanisms — C-04; NOT FOUND: persistent migration audit table).
- **Checkpoint:** script refuses to run if F.4 items 2/3 are non-zero; never generates random IDs (R3); never touches non-admin users (R5); sentinel-hash rule for synthetic enrollments prevents credential matching.
- **Exit:** F.4 re-run shows 100% of `role='admin'` rows have unique valid `admin_employee_id`; P2/P3 rows resolved or explicitly waived with operator sign-off. **This is the hard entry condition for Gate 1e (constraint application), Phase 6/7 (registration & login switch), and Gate 5's re-verification — if any admin row remains unresolved, Gate 5 is placed on HOLD and the cutover is never partially enabled (C-01 / C-07).**

### Phase 6 — Dual-contract registration window (Gate 4 completion / Gate 5, step 2)
- **Scope:** payload discriminator inside `AuthService.registerAdmin`: if the body carries `enrollmentCredential` (or `employeeId` + `enrollmentCredential`) → new path; else if it carries `inviteCode` → legacy path (unchanged behaviour); both fully implemented. Schemas: two explicit request schemas, dispatch by presence of `enrollmentCredential`. **Also executed at this gate: the C-06 issuance cutoff** — legacy invite/code minting routes *and* underlying service methods return `410 ENDPOINT_DECOMMISSIONED`, in the same release as the renderer issuance-panel removal (§F.7 Phase A); redemption endpoints untouched.
- **Tx:** each path has its own single transaction (never combined); both end COMMIT-then-sign.
- **Checkpoint:** the discriminator must be structural (field presence), never content-based guessing; legacy path keeps its existing validation order so outstanding invites behave identically; deprecation-window metrics for Gate 9 step 1 come from direct inventory queries against `admin_invites`/`admin_codes` (existing columns) — **not** from any new audit table (C-04).
- **Exit:** both paths green in tests (§I T17-T19 legacy, T20-T27 enrollment); zero cross-path leakage (an enrollment credential can never satisfy the invite branch and vice versa); post-cutoff issuance attempts return 410 (§I T53).

### Phase 7 — Login migration (Gate 5, step 3)
- **Scope:** `AuthService.login` extension per §D.5: `portal:'admin'` branch requires `employeeId`; `findByEmployeeIdWithPassword` in `UserRepository`; lockout keyed by normalized employeeId for admin portal (reuse `_checkLoginLockout` structure, add a key-format branch); `admin` role rejected on email branch with `EMPLOYEE_PORTAL_MISMATCH` / `EMPLOYEE_ID_REQUIRED`; no OTP for admin (preserved); `apiClient.login` + `LoginCredentials` updated in the same release as the server (client/server deployed together — Electron is bundled with its API expectations). **Entry condition (C-01): this phase may execute only when the §F.4 Gate 5 criterion shows 100% admin Employee ID coverage — any unresolved row holds the cutover (no partial enablement).**
- **Tx:** none (login is read + compare + counter updates, as today); token issued only after all checks, same as current code path.
- **Checkpoint:** failed-attempt clearing semantics preserved; `ADMIN_*` lockout counters cannot be bypassed by alternating email/employeeId forms (email form for admin is rejected before password compare — no oracle); rate limiter keying stays on received identifier.
- **Exit:** §I T28-T34 green; E2E: every existing admin logs in with Employee ID; no admin can log in with email (by design); buyer/seller login regression suite green (unchanged behaviour).

### Phase 8 — `/auth/me` identity surface (Gate 6)
- **Scope:** add `employee_id` alias to the admin branch of `AuthService.getMe` public payload (and to the register/login responses' user objects for consistency); nothing else about `getMe` changes (`assignmentContext` shape untouched).
- **Tx:** n/a (reads).
- **Checkpoint:** alias reads from the same DB column as `adminEmployeeId` (single source); no new fields beyond the alias (minimize payload change); non-admin payloads unchanged so buyer/seller clients are unaffected.
- **Exit:** §I T35; Electron can populate `AdminUser.employee_id` (unblocks Phase 9 / Gate 7).

### Phase 9 — Client-facing backend support (Gate 7)
- **Scope:** standardize error responses for all new codes so Electron can map them (same `{error:{code,message}}` envelope the client already parses in `apiClient`); `GET /api/admin/enrollments` scoped-list verified against the AdminTeamView enrollment panel requirements (TL sees own-team provisions, PA sees all); **redemption-class** legacy endpoints remain fully functional per §F.7 Phase B — issuance has been cut off since Gate 4 (C-06); `AuthService.getMe` login/register responses aligned (Phase 8 alias).
- **Tx:** reads only; deprecation headers are additive.
- **Checkpoint:** enrollment list rows never contain `credential_hash` or any credential material (select-list whitelist, mirroring `USER_PUBLIC_SELECT` discipline); `Deprecation` header leaks nothing sensitive; legacy endpoints still fully guarded.
- **Exit:** §I T39 credential-material-absence check green; Electron integration smoke: provision → register → login → shell with only Phase 10 code pending.

### Phase 10 — Verification and test harness (Gate 8)
- **Scope:** full §I matrix implemented/updated; migration verifier `scripts/verify-admin-enrollment-migration.cjs` (new) asserting: table present, constraints live, 100% admin employee-ID coverage, provenance counts, no credential material in any response path; extend `preflight-assignment-migration.cjs` output (it already carries the Job 2.6.2 banner, B7.7); update `test-backend-authorization.cjs` (add enrollment cases, keep invite cases until Gate 9), `verify-representative-accounts.cjs`, `verify-hosted-cloud-infrastructure.cjs` (add `admin_enrollments`); rewrite `adminAccessCodeValidation.test.js` property tests to the enrollment contract; Electron `auth.test.ts`/`assignment.test.ts`/`assignmentViews.test.tsx` updated.
- **Tx:** test transactions rolled back; verifier is read-only.
- **Checkpoint:** adversarial suite (75+ existing checks) still green with additions — legacy **redemption** checks may not be deleted before Gate 9, and **issuance** expectations are updated exactly once at the Gate 4 cutoff (C-06, T53); cleanup logic in tests deletes only fixtures the test created.
- **Exit:** all §I tiers green in CI (`npm run test` path) + script tests green against a staging DB clone; migration verifier green in all environments.

### Phase 11 — Legacy retirement (Gate 9)
- **Scope:** execute §F.7 Phase C steps 1-9 in order: confirm inventory zero → re-verify the issuance cutoff (in force since Gate 4 — C-06) → unconditional `400 LEGACY_REGISTRATION_CONTRACT` → 410 redemption-class routes → remove `ensureAdminSystemTables()` from `server.cjs:3140-3156` reconciliation list → retire env docs (`ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS`, `IT_*`) → delete dead service code → DROP `admin_invites`/`admin_codes` → update verification scripts/property tests → update `schema.sql` + docs status.
- **Tx:** each route change is a deploy step; DROP runs in its own maintenance window after backup.
- **Checkpoint:** after step 5, deploy twice and confirm boot logs show no invite/code table creation; no new references introduced (repo-wide search for `admin_invites`/`admin_codes` returns only retirement-history comments and migration scripts).
- **Exit:** §I legacy-retirement tier green; `verify-hosted-cloud-infrastructure.cjs` green without invite/code assertions; Job 2.6.1 doc status updated.

### G.x New error codes (contract for Phases 4/6/7)

| HTTP | Code | Raised when |
|---|---|---|
| 400 | `ENROLLMENT_NOT_FOUND` | employeeId has **no** enrollment row at all (state NONE — D-15) |
| 400 | `ENROLLMENT_EXPIRED` | redeemable candidate exists but `expires_at <= NOW()` |
| 400 | `ENROLLMENT_REVOKED` | no candidate; most recent row has `revoked_at IS NOT NULL` (reachable — lookup has no status filter) |
| 400 | `ENROLLMENT_CONSUMED` | no candidate; most recent row has `consumed_at IS NOT NULL` |
| 400 | `INVALID_ENROLLMENT_CREDENTIAL` | LIVE candidate, credential hash mismatch — **constant code + constant message**, single full compare, no partial/proximity feedback |
| 409 | `ENROLLMENT_ALREADY_EXISTS` | provisioning default rule: a live enrollment exists for the employeeId and no authorized supersession was requested/passed (D-16) |
| 400 | `LEGACY_REGISTRATION_CONTRACT` | legacy payload after Gate 9 step 3 |
| 400 | `EMPLOYEE_ID_REQUIRED` | `portal:'admin'` login without employeeId / email form used |
| 400 | `EMPLOYEE_ID_INVALID` | format not `^[0-9]{6}$` |
| 403 | `EMPLOYEE_PORTAL_MISMATCH` | email branch used by an admin account or vice versa |
| 409 | `EMPLOYEE_ID_IN_USE` | `admin_employee_id` already bound (23505 mapped) |
| 409 | `EMAIL_IN_USE` | optional email duplicate (23505 mapped) |
| 403 | `PERMISSION_DENIED` / `FORBIDDEN_TEAM_BOUNDARY` / `FORBIDDEN_DELEGATION` | provisioning guards (existing codes reused verbatim) |
| 410 | `ENDPOINT_DECOMMISSIONED` | **issuance-class** legacy routes from **Gate 4**; **redemption-class** legacy routes at **Gate 9** (C-06 — never retired simultaneously) |

**Response-policy statement (C-02 — explicit, not implicit):** the five redemption outcomes (`NOT_FOUND` / `EXPIRED` / `REVOKED` / `CONSUMED` / `INVALID_CREDENTIAL`) are **intentionally differentiated**, each with its own code and actionable message. Rationale, recorded deliberately rather than left implicit: (1) every distinction derives solely from stored lifecycle columns — never from the submitted credential — so no response leaks credential content; there is no partial-match or proximity feedback of any kind, and a wrong credential always yields exactly one code + message; (2) credential guessing is bounded by the 10¹⁰ space, the 12/h rate limit, single-use consumption, and TTL expiry — lifecycle differentiation does not reduce that cost for an attacker; (3) Employee-ID enrollment existence is *already* observable at registration via `409 EMPLOYEE_ID_IN_USE`, so these codes add no new meaningful disclosure; (4) legitimate users need to know whether to contact their Team Leader (REVOKED/EXPIRED), redo the flow (CONSUMED), or retry (INVALID_CREDENTIAL). Collapsing all states into one generic error was considered and rejected for actionability reasons; collapsing only `NOT_FOUND`/`INVALID_CREDENTIAL` was considered and rejected because the marginal disclosure (a live enrollment exists for a known ID) is useless to an attacker against the bounds in (2). All codes travel in the existing `{error:{code,message}}` envelope, so `apiClient` parsing and `RegisterModal` message mapping work without a rewrite.

---

## H. Electron Implementation Plan

### H.1 Types & contracts (`admin_electron/shared/ipc-contracts.ts`)
1. Replace `RegisterRequestSchema` fields: `employeeId` (6-digit string, `z.string().regex(/^\d{6}$/)`), `enrollmentCredential` (10-digit string), `name`, `password`, `confirmPassword`, optional `email`/`contactEmail`, `birthdate`, `sex`, `fullAddress` — drop `inviteCode`, drop `age` as a trusted input (keep as derived display only if the UI needs it; server re-derives), drop company-domain email requirement. Rejection reason for legacy-shaped payloads is handled server-side; the schema is exclusive to the new contract.
2. Extend `LoginCredentials`: union `{portal:'admin'; employeeId:string; password:string}` and `{portal:'buyer'|'seller'|'store_hub'; email:string; password:string}` so the buyer/seller flows are type-safe and the admin portal can no longer send email by construction. (The `portal` field, currently optional and defaulted server-side, becomes required in the schema.)
3. Add `AdminEnrollmentProvisionRequest` (including an **optional `supersedeEnrollmentId`** — C-03/D-16; without it, provisioning against a live enrollment returns `409 ENROLLMENT_ALREADY_EXISTS`), `AdminEnrollmentListItem`, `AdminEnrollmentRevokeRequest`, `AdminEnrollmentResult` Zod schemas; `AdminEnrollmentListItem` mirrors the API's whitelisted fields (no credential hash, no plaintext credential after issue).
4. Extend `AdminUser`: `employee_id` becomes populated (validated as `z.string().nullable()` matching the new backend alias); keep `admin_employee_id` for compatibility during transition.
5. Add channel constants `admin:enrollment:provision`, `admin:enrollment:list`, `admin:enrollment:revoke` alongside existing `admin:*` constants; auth channel names (`admin:register`, `admin:login`, `admin:session`, `admin:logout`) stay unchanged.

### H.2 Main process handlers (`admin_electron/main/ipcHandlers.ts`)
- `REGISTER`: validate with new schema → `apiClient.registerAdmin` → keep the existing post-registration flow (`getMe` validation, `requireAdmin` role check, `extractAdminUser`, `secureStore.saveSession`, assignment-context acquisition via `getSession`). Add mapping for the new error codes to human messages (supplementing the server message).
- `LOGIN`: build `LoginCredentials` with `portal:'admin'` + `employeeId` (trim input; reject empty/format-invalid client-side for UX only — server revalidates); unchanged downstream (`getMe`, `extractAdminUser`, `saveSession`, assignment context).
- New `ADMIN_ENROLLMENT_PROVISION` / `ADMIN_ENROLLMENT_LIST` / `ADMIN_ENROLLMENT_REVOKE` handlers: schema-validate input → `apiClient` calls → typed results; errors returned as the existing `{error}`-style rejections so `AdminTeamView`'s error handling pattern applies unchanged.
- `GET_SESSION`/`LOGOUT` unchanged in structure; only downstream payload typing changes.

### H.3 Preload (`admin_electron/preload/index.ts` — the verified repository path; C-05)
- **Path authority:** the preload implementation lives at `admin_electron/preload/index.ts` (B5.14); `admin_electron/main/preload.ts` does **not** exist and must never be referenced in code, tests, or docs. The main-process handlers remain at `admin_electron/main/ipcHandlers.ts` — those are two different files with two different roles.
- Update `register(...)` argument shape and `login(...)` signature; add `provisionEnrollment(...)`, `listEnrollments(...)`, `revokeEnrollment(...)` exposing only the whitelisted channels; channel-registry assertions in tests (`tests/preloadExposure.test.ts`) updated to cover the new channels, to assert no token or credential material is exposed, and — after the Gate 4 cutoff — that no invite **issuance** channel exposure remains (C-06).

### H.4 API client (`admin_electron/main/apiClient.ts`)
- `registerAdmin`: new body; endpoint unchanged (`POST /api/admin/register`).
- `login`: send `portal:'admin'` + `employeeId`.
- New `createAdminEnrollment` / `getAdminEnrollments` / `revokeAdminEnrollment` methods (HTTPS + allowlist enforcement at `apiClient.ts:144-170` untouched).
- `extractAdminUser`: map `employee_id` into `AdminUser.employee_id`.
- Error normalization: recognize the new code family so views can branch on `ENROLLMENT_*` vs generic failures.

### H.5 Login view (`LoginView.tsx`)
- Replace email input with Employee ID input (6-digit, `inputMode="numeric"`, maxLength 6, monospace for readability); keep password field, Caps-Lock/reveal, lockout messaging and retry counter unchanged; update copy ("Company email" → "Employee ID") and both language strings if the view is localized; remove any email-format validation for the admin portal; keep the "Register" entry point.
- Logout/session-restore screens show the Employee ID where the email was displayed (uses `employee_id` from `AdminUser`).

### H.6 Registration modal (`RegisterModal.tsx`)
- Fields: Employee ID (6 digits), Enrollment Credential (10 digits — reuse the existing 10-digit input affordance from the invite code), name, password, confirm password, birthdate, sex, address, optional contact email. Remove company-domain hints and invite-code help text; confirm-password mismatch is blocked client-side **and** was previously only cosmetic — server now enforces it too (Phase 4).
- Submit → `api.register(...)`; error rendering passes the server's five redemption codes (`ENROLLMENT_NOT_FOUND` / `EXPIRED` / `REVOKED` / `CONSUMED` / `INVALID_ENROLLMENT_CREDENTIAL`) through to their server-defined messages **verbatim** — the client must not add, merge, or remove differentiation (the C-02 response policy lives server-side in §G.x).
- On success keep the existing session-validation flow; because registration now creates an ACTIVE assignment, the expected next state is `AUTHENTICATED` (see H.7).

### H.7 Session & assignment state (`App.tsx`, `secureStore.ts`)
- `secureStore` persistence logic unchanged (token still from `signToken`).
- `App.tsx` state machine unchanged: `AUTHENTICATED` / `ASSIGNMENT_REQUIRED` / `LOGIN` still keyed off `assignmentContext.status`. Registration now typically lands directly in `AUTHENTICATED`; the `ASSIGNMENT_REQUIRED` transition remains reachable (P4 rule: suspended/revoked assignments, redeem-to-existing-user cases) so the state is kept, not removed.

### H.8 `AssignmentRequiredView.tsx`
- Remove the code-entry form and `acceptAssignment` call; render an informational panel: current assignment status (`UNASSIGNED`/`SUSPENDED`/`REVOKED`), explanation, Employee ID display, and a **Sign out** action only (per D-12). Error/status variants for suspended/revoked retained with updated copy.
- The underlying `admin:assignment:accept` IPC channel and `POST /api/admin/assignment/accept` client call are removed from the renderer at this gate (server route stays live until Gate 9 for programmatic/legacy use).

### H.9 AdminShell & team governance view (`AdminShell.tsx`, `AdminTeamView.tsx`)
- `AdminShell` navigation filtering from `assignmentContext.modules` is unchanged (target architecture relies on it as-is); only verify that enrollment UI is placed inside the existing `admin_team` module so current gating applies.
- `AdminTeamView`: replace the invite-creation panel with an enrollment panel: provision form (employeeId, targetTeam, targetFunctionalRole, optional module/permission pickers constrained to canonical sets, TTL), one-time credential display (shown once, copy button, mirroring the existing inviteCode result UI), and a scoped enrollment list (status badges derived: LIVE/EXPIRED/REVOKED/CONSUMED) with revoke action. Legacy invite issuance panel removed from the renderer **in the Gate 4 release — the same release that 410s the server issuance routes (C-06)**; redemption endpoints remain server-side until Gate 9. Permission-gate the panel with existing `admin.enrollment.provision` visibility via effectivePermissions already present in `assignmentContext`.

### H.10 UI filtering & defense-in-depth notes
- All client-side gating remains cosmetic: backend `requireModuleAccess`/`requirePermissionCheck` are the authority (unchanged design).
- No credential material may be persisted by the renderer: enrollment credentials live only in component state for the one-time display (same rule as today's inviteCode result); `secureStore` only ever holds the token (unchanged).
- Tests updated per §I tier D (`auth.test.ts`, `assignment.test.ts`, `assignmentViews.test.tsx`).

---

## I. Test Strategy

### I.1 Tiers

| Tier | Tooling | When |
|---|---|---|
| A — Unit/service (property) | Vitest (`src/test/properties/...` pattern) with test DB | every phase |
| B — Endpoint adversarial | `scripts/test-backend-authorization.cjs` style (real server + DB) | Gates 3, 4, 5, 8 |
| C — Migration/verifier | `scripts/verify-admin-enrollment-migration.cjs` (new) + extended preflight | Gates 1, 5, 8, 9 |
| D — Electron | `admin_electron/tests/*.test.ts(x)` (Vitest + Testing Library, mocked `window.admin`) | Gate 7, 8 |
| E — E2E script | provision → register → login → authorized call → negative cases, staging clone | Gates 5, 8 |

### I.2 Test matrix (T-cases)

**Tier A — Enrollment domain**
| ID | Case | Expect |
|---|---|---|
| T1 | provision with canonical target, TL creator, own team | enrollment created; credential returned once; hash persisted |
| T2 | provision TL by non-PA creator | 403 FORBIDDEN_DELEGATION-equivalent |
| T3 | provision TM cross-team by TL | 403 FORBIDDEN_TEAM_BOUNDARY-equivalent |
| T4 | target modules/permissions exceeding CANONICAL / creator authority | 400/403 rejected (INV-W + delegation bound); property: random over-grant attempts never persist |
| T5 | duplicate live enrollment for same employeeId (default request, no `supersedeEnrollmentId`) | deterministic: `409 ENROLLMENT_ALREADY_EXISTS`, existing row untouched, exactly one live row (C-03 default rule — no ambiguous "supersede or reject") |
| T6 | revoke a consumed enrollment | rejected (CONSUMED) |
| T7 | credential generation: 100k samples → 10 digits, uniqueness, non-`Math.random` source check | pass |
| T8 | employeeId normalization: exact-match, no silent zero-stripping | pass |

**Tier B — Provisioning API**
| ID | Case | Expect |
|---|---|---|
| T9 | unauthenticated provision/list/revoke | 401 |
| T10 | admin with no ACTIVE assignment → provision/list | 403 ASSIGNMENT_REQUIRED |
| T11 | TM (has admin_team module, no enrollment permission) → provision | 403 PERMISSION_DENIED |
| T12 | TL provisions own-team TM happy path; PA provisions TL happy path | 201/200 + one-time credential |
| T13 | TL revoke own provision / TL revoke another TL's provision / TL attempts to revoke-or-supersede a **PA-created** enrollment (same employeeId) / PA revokes a TL-created enrollment | allowed / 403 / **rejected — 403/409, authority never laundered by identical employee IDs (C-03, D-16)** / allowed |
| T14 | list scoping: TL sees own-team rows only; PA sees all; TM sees none | exact row sets |
| T15 | concurrent provision for same employeeId (parallel requests, no supersede) | exactly one 201 and the rest 409 `ENROLLMENT_ALREADY_EXISTS`; exactly one live row (default rule + partial unique index backstop) |
| T16 | legacy adversarial checks still green | pass — checks tied to **issuance** flip to 410 expectations at the Gate 4 cutoff (T53); **redemption** checks remain required until Gate 9 |

**Tier B — Registration API (legacy branch until Gate 9)**
| ID | Case | Expect |
|---|---|---|
| T17 | legacy invite registration (valid outstanding invite, during the compatibility window) | still succeeds; invite row marked used via existing columns — deprecation metrics come from inventory queries, not a new audit table (C-04) |
| T18 | legacy invite with wrong email binding / used invite | 403/400 unchanged from today |
| T19 | legacy body after Gate 9 step 3 | 400 LEGACY_REGISTRATION_CONTRACT |

**Tier B — Registration API (enrollment branch)**
| ID | Case | Expect |
|---|---|---|
| T20 | happy path (live enrollment, correct credential) | user + ACTIVE assignment + consumed enrollment, all in one tx; token issued **after** commit |
| T21 | wrong credential for a LIVE enrollment | 400 `INVALID_ENROLLMENT_CREDENTIAL` — constant code + constant message for every wrong guess; no partial/proximity feedback; intentionally distinct from `ENROLLMENT_NOT_FOUND` per the C-02 response policy (§G.x) |
| T22 | lifecycle matrix: nonexistent → expired → revoked → consumed enrollment, each redeemed (lookup has no status filter, D-15) | 400 `ENROLLMENT_NOT_FOUND` / `ENROLLMENT_EXPIRED` / `ENROLLMENT_REVOKED` / `ENROLLMENT_CONSUMED` — **every branch reachable; REVOKED must not collapse into NOT_FOUND (C-02)** |
| T23 | employeeId already bound to a user (incl. race via partial unique index 23505) | 409 EMPLOYEE_ID_IN_USE (never 500) |
| T24 | concurrent double redemption of one enrollment | exactly one succeeds; the loser re-classifies the now-consumed row after the `FOR UPDATE` wait → 400 `ENROLLMENT_CONSUMED`; INV-A never violated |
| T25 | `confirmPassword` mismatch, age < 18, derived-age mismatch, bad sex/address, malformed employeeId | 400 with field errors |
| T26 | assignment INV-M: enrollment targets a team that already has an ACTIVE TEAM_LEADER (concurrent) | constraint violation → clean 409, tx rolled back, enrollment NOT consumed |
| T27 | token invalidation: registration succeeds but COMMIT fails (forced) | no token issued (pre-sign-after-commit regression test) |

**Tier B — Login (after Gate 5)**
| ID | Case | Expect |
|---|---|---|
| T28 | admin: employeeId + correct password | token; no OTP; adminContext returned |
| T29 | wrong password ×N | lockout/retry counters identical to current behaviour, keyed on employeeId |
| T30 | admin sends email+password (portal 'admin') | 400 EMPLOYEE_ID_REQUIRED before password compare (no oracle) |
| T31 | non-admin account used with portal 'admin' (or admin via email branch) | 403 EMPLOYEE_PORTAL_MISMATCH |
| T32 | employeeId not found | generic invalid-credentials (identical to wrong password) |
| T33 | buyer/seller email login + OTP flows | regression — behaviour unchanged |
| T34 | deleted / deletion-due / revoked-token admin | same rejections as today (B2.7) |

**Tier B — `/auth/me`**
| ID | Case | Expect |
|---|---|---|
| T35 | admin payload contains `employee_id` == `adminEmployeeId`; `assignmentContext` shape byte-compatible; buyer/seller payload unchanged | pass |

**Tier C — Migration**
| ID | Case | Expect |
|---|---|---|
| T36 | preflight on fixture with dup/malformed employee IDs | aborts (F.4 items 2/3) |
| T37 | backfill rules R1-R5 against seeded fixtures | exact rule behaviour; non-admins untouched |
| T38 | provenance backfill P2/P3; sentinel credential_hash never matches a submitted 10-digit credential | pass |
| T39 | verifier: table/constraints/coverage/provenance/credential-material-absence | green per environment |
| T40 | legacy inventory at Gate 9 step 1 | zero unexpired rows |

**Tier D — Electron**
| ID | Case | Expect |
|---|---|---|
| T41 | `auth.test.ts`: register (new fields), login (employeeId, portal required), channel registry incl. enrollment channels; preload exposure verified against the **actual repository path** `admin_electron/preload/index.ts` (C-05) | pass; no legacy invite field expectations remain; zero references to the non-existent `admin_electron/main/preload.ts`; enrollment channels exposed only through the intended API; no token exposure; no credential persistence |
| T42 | `assignment.test.ts`: session preservation, ASSIGNMENT_REQUIRED reasons still handled | pass |
| T43 | `assignmentViews.test.tsx`: AssignmentRequiredView informational-only (no input, Sign out present) | pass |
| T44 | AdminTeamView enrollment panel: provision → one-time credential display → list/revoke; no credential in persisted state | pass |
| T45 | AdminShell nav filtering (module set from assignmentContext) | unchanged behaviour |

**Tier E — E2E (staging clone)**
| ID | Case | Expect |
|---|---|---|
| T46 | operator PA script → PA registers → PA provisions TL → TL registers → TL provisions TM → TM registers → each logs in with Employee ID → each authorized call succeeds and cross-team calls 403 | pass |
| T47 | revoked enrollment registration attempt; expired enrollment attempt; duplicate employeeId attempt | 400 `ENROLLMENT_REVOKED` / 400 `ENROLLMENT_EXPIRED` / 409 `EMPLOYEE_ID_IN_USE` |

**Correction-specific cases (C-01 / C-03 / C-06 / C-07 / C-08 / C-09 / C-10 / C-11 / C-13)**
| ID | Case | Expect |
|---|---|---|
| T51a | Gate 1c preflight detection (C-09) | Fixture: `users.role='admin'` with `admin_employee_id = NULL`. Gate 1c detects unresolved row, reports in preflight inventory, does NOT abort solely because Employee ID is missing, produces input for Gate 1d. Gate 1c remains detection/inventory, not final qualification. |
| T51b | Gate 1d resolution/backfill (C-09) | Using T51a fixture, execute backfill rules R1-R5. Verify: Employee ID assigned per rules, six digits, unique, assigned only to intended Admin row, no non-admin row modified, operation idempotent/safely re-runnable. |
| T51c | Gate 1e final qualification (C-09) | Run post-backfill verification. Verify: `100% of users.role='admin' → valid admin_employee_id → unique admin_employee_id`. Only after this succeeds may uniqueness constraint/cutover dependency proceed. Any unresolved row = HOLD. |
| T51 | fixture DB with one `role='admin'` row lacking a valid `admin_employee_id` → run the Gate 5 entry check (C-01) | **HOLD** — the cutover gate refuses to enable Employee-ID login for the Admin portal while any Admin is unresolved; after backfill resolves the row → 100% coverage and the HOLD is released (C-01) |
| T52 | supersession authority matrix: (a) TL requests supersession of a **PA-created** enrollment for the same employeeId; (b) creator supersedes their own live enrollment; (c) PA supersedes a TL-created enrollment; (d) any HTTP supersession of an operator-originated (`created_by IS NULL`) row (C-03 / C-12) | (a) rejected 403/409 — higher-authority enrollment untouched; (b) allowed — old row revoked, new row created, single live row; (c) allowed — old row revoked, new row created; (d) rejected — CLI-only (C-03 / D-16) |
| T53 | legacy issuance cutoff: `POST /api/admin/team/invites` and `POST /api/admin/team/generate-code` called **after** Gate 4; renderer invite issuance IPC absent after Gate 4; a legacy credential issued **before** the cutoff redeemed during the compatibility window (C-06) | 410 ENDPOINT_DECOMMISSIONED (issuance class); no issuance channel in the preload exposure (`admin_electron/preload/index.ts`); redemption succeeds per migration rules (C-06) |
| T54 | Normal Admin enrollment APIs (`POST /api/admin/enrollments`, `POST /api/admin/register`) cannot invoke the break-glass path (`promote-admin.cjs` logic) (C-08 / C-13) | Separate code paths; no shared service entry points; `promote-admin.cjs` not imported by any backend route or service |
| T55 | Electron client cannot invoke the break-glass path (C-08 / C-13) | No IPC channel, no preload exposure, no API client method references `promote-admin.cjs` |
| T56 | `promote-admin.cjs` legacy-tool boundary (C-08 / C-13) | Verify only the documented behavior and forbidden behavior of `promote-admin.cjs` specifically |
| T57 | `designate-platform-admin.cjs` migration-only boundary (C-08 / C-13) | Verify `designate-platform-admin.cjs` → permitted only during migration; retired after PA enrollment bootstrap |
| T57a | Post-Gate-5 break-glass promotion rejection (C-10) | Given existing `users` row with `role != 'admin'`, after Gate 5 cutover, `promote-admin.cjs` must fail closed. Verify no `role='admin'`, no `admin_employee_id`, no Admin assignment, no enrollment, no credential created as side effect. |
| T57b | Permitted recovery against already-Admin account (C-10) | Given existing `users` row with `role='admin'`, `promote-admin.cjs` recovery operation (e.g., role correction) succeeds without violating Employee ID / assignment invariants. |
| T58 | `provision-pa-enrollment.cjs` controlled bootstrap (C-11 / C-13) | Verify script is explicitly permitted to create `admin_enrollments` but only for `PLATFORM_GOVERNANCE` + `PLATFORM_ADMINISTRATOR` under documented operator-only conditions. Verify refuses on: (1) conflicting `PROVISIONING_CONFLICT` PA enrollment; (2) existing PA assignment; (3) other singleton conflict per Job 2.6.1. Refusal produces **no mutation**. No `--force` override. |

**Retirement tier (Gate 9)**
| ID | Case | Expect |
|---|---|---|
| T48 | legacy routes after their own cutoffs — **issuance** routes from Gate 4, **redemption** routes at Gate 9 | 410 ENDPOINT_DECOMMISSIONED for each class at its own gate (never simultaneously — C-06) |
| T49 | two cold boots after `ensureAdminSystemTables` removal | no invite/code DDL executed |
| T50 | legacy test surface rewritten (`adminAccessCodeValidation` → enrollment property tests; `verify-hosted-cloud-infrastructure` without invite/code asserts; `test-backend-authorization` legacy cases removed) | green |

**Run commands:** `npm run test` (Vitest tiers A/D) and `node scripts/test-backend-authorization.cjs` / `node scripts/verify-admin-enrollment-migration.cjs` (tiers B/C/E) against a disposable DB clone — same operational pattern the repo already uses for `test-assignment-migration.cjs`.

---

## §10 Risk Register

| # | Risk | L | I | Mitigation (already planned) |
|---|---|---|---|---|
| R-1 | Employee ID backfill cannot resolve some admin (no legacy source) → login cutover blocked | M | H | F.5 R3/R4: operator-assigned IDs; any unresolved row = **HOLD on Gate 5** (C-01) — the cutover waits, no account is ever left non-loginable; F.4 inventory at Gate 0 surfaces cases early; T51 proves the HOLD |
| R-2 | Concurrent registration races (duplicate employeeId / double redemption / INV-M team-TL conflict) produce 500s or partial state | M | H | Single-transaction design (D.2), `FOR UPDATE` enrollment lock, partial unique indexes as final guards, 23505→409 mapping, T23/T24/T26 tests |
| R-3 | Admin lockout during login cutover (backfill incomplete or deployed out of order) | L | **H** | Gate 5 entry condition = 100% backfill re-verified; server + Electron login deployed together; §12 invariant 2 |
| R-4 | Outstanding legacy invites/codes stranded by premature retirement — **or new legacy state minted during the window** | M | M | C-06 split: issuance cut at Gate 4 (server 410 + renderer panel in the same release), redemption preserved until inventory zero at Gate 9; inventory tracked via DB queries (F.4 item 5); T53 |
| R-5 | Legacy tables silently re-created by `ensureAdminSystemTables()` after DROP | **H** if step skipped | M | F.7 step 5 removes bootstrap code *before* the DROP; T49 double-boot verification |
| R-6 | Email relaxation breaks non-admin flows (login lookup, roster rendering, `normalizeEmail` call sites) | L | M | Partial unique index keeps uniqueness; non-admin paths unchanged (T33/T35 regression); ripple list in A.4 re-audited at Gate 1 |
| R-7 | Credential oracle: differentiated enrollment errors assist credential guessing | M | H | C-02 response policy (§G.x): differentiation is intentional and derives only from stored lifecycle columns; a wrong credential always yields one constant code+message (T21); guessing bounded by 10¹⁰ space + 12/h rate limit + single-use + expiry; hash-only storage |
| R-8 | Weak credential generation (`Math.random`) undermines the sole admission secret | L | H | D-8 mandate + T7 source check |
| R-9 | Scope creep: implementation task silently changes assignment/authorization runtime beyond registration | L | H | Phases explicitly reuse INV-A/INV-M/middleware unchanged (E7); additive-only gate reviews |
| R-10 | Verification scripts fail in CI/pipeline after legacy retirement (outdated asserts) | **H** if uncoordinated | M | F.7 step 8 updates the full script list in the same change set; T50 |
| R-11 | Legacy issuance keeps minting new state after the replacement is authoritative (control gap: UI stopped, API open — or vice versa) | M | M | C-06 coordinated cutoff at Gate 4: minting routes **and** service methods 410'd in the same release as the renderer panel removal; re-verified at Gate 9 step 2; T53 |

---

## §11 Rollback & Contingency

| Situation | Action | Data safe? |
|---|---|---|
| Gate 1 DDL problem | reverse statements (drop table/column/index; re-add `email NOT NULL` only after verifying no NULL emails) | YES (all additive until 1e) |
| Gate 2-4 code defect | redeploy previous build; additive DDL needs no rollback (Gate 1-2 have no consumers; Gate 4 defect → roll forward with a fix, since the legacy path is unaffected by the new branch) | YES |
| Gate 4 issuance cutoff defect (legacy issuance must resume while inventory > 0) | re-enable the issuance routes only — reversible before Gate 9 per the §F.7 rollback note; redemption was never interrupted | YES — no data change |
| Gate 5 login cutover defect | roll back server + Electron login build to email login (backfill data remains — harmless under the old contract) | YES |
| Gate 9 steps 1-7 defect | re-enable routes / restore env docs / re-add bootstrap line (steps reversible per F.7) | YES |
| Gate 9 step 8 (DROP) defect | restore from the pre-DROP backup taken as the step 8 precondition — **no in-place rollback** | Requires backup |
| Production incident mid-sequence | abandon at the last completed gate; every gate is a deploy boundary, so "stop" = stop deploying; legacy **redemption** keeps serving until Gate 9 step 3 (issuance already stopped at Gate 4 — C-06) | YES before step 8 |

---

## §12 Implementation Ordering (dependency-adjusted)

> Note: the natural reading order "schema → domain → APIs → client" is preserved, but two dependency **directions are adjusted** from a naive plan: (a) **backfill precedes the login switch inside the same gate** (not a parallel workstream) — Employee IDs must be 100% populated before any code path can require them; (b) **the Electron client is split across gates** (7a: enrollment contracts/IPC/panel right after Gate 3's provisioning API; 7: registration/login/session views after Gate 6's payload changes) rather than "all client work last", so the client never ships against a missing endpoint. Legacy retirement is strictly last in both directions.

```text
Gate 0  Preflight baseline (inventory: F.4 items 1-7, env audit, backup taken)
   │
Gate 1  Schema: admin_enrollments + enrollment_id column
        → identity preflight (F.4) → Employee ID backfill (F.5)
        → provenance backfill (F.6) → partial unique index
        → then relax users.email NOT NULL              [F.3 order 1e is last]  [P1+P5]
   │
Gate 2  Enrollment domain: EnrollmentService/Repository + CANONICAL_POLICY
        permissions + credential generator                                [P2]
   │
Gate 3  Provisioning API: /api/admin/enrollments routes + guards           [P3]
   │            │
   │            └── Gate 7a  Electron enrollment contracts, IPC, preload,
   │                         apiClient methods, AdminTeamView panel
   │                         (endpoint exists; server still dual-path)
Gate 4  Registration API: new enrollment branch + dual-path discriminator
        + COMMIT-then-sign + LEGACY ISSUANCE CUTOFF (C-06: server 410 +
        renderer invite panel removed in the same release)                 [P4+P6]
   │
Gate 5  Backfill verification (already done in Gate 1 — re-verified here;
        100% coverage or HOLD — C-01)
        → Login switch to Employee ID (server + Electron login view
          deployed together)                                              [P7]
   │
Gate 6  /auth/me employee_id alias                                        [P8]
   │
Gate 7  Electron remainder: RegisterModal, LoginView (if not in 5),
        AssignmentRequiredView rewrite, AdminUser.employee_id, App checks  [H]
   │
Gate 8  Tests/verification full matrix (T1-T53 + verifier green)          [P10]
   │
Gate 9  Legacy retirement (§F.7 Phase C steps 1-9; T48-T50, T53 re-verify) [P11]
```

**Invariants across the ordering:**
1. No consumer ships before its producer: Gate 1 DDL before Gate 2 code; **no enrollment registration before `admin_enrollments` exists**; **no provisioning API before the enrollment service exists**; Gate 3 routes before the Gate 7a client — **no Electron enrollment UI before its backend API exists**.
2. No Employee-ID login cutover before 100% Admin Employee ID readiness — Gate 5 entry criterion (§F.4): **any unresolved admin row = HOLD**, with no partial enablement and no post-cutover degraded state (C-01).
3. Legacy capability degrades only after its replacement is proven (Gate 4 dual-path → Gate 8 verification → Gate 9 retirement); **legacy issuance stops at Gate 4 while redemption continues until inventory is zero (C-06); no legacy table DROP before issuance has stopped, inventory is zero, and retirement verification passes.**
4. Every gate is independently deployable and has a defined rollback (§F.7 rollback note; additive-only Gates 1-4).
5. The deprecation window (Gate 4 → Gate 9) is explicit and measured (F.4 item 5 trend must reach zero before Gate 9 step 1).

---

## §13 Assumptions & Open Questions

**Assumptions this plan relies on (verify at implementation start):**

1. Job 2.6.1 `docs/Job_2.6.1_Admin_Authorization_Model.md` remains the fixed specification; any conflict between this plan and that document is resolved in favour of the document, then re-planned.
2. **Schema changes follow the repository's established migration-file convention** — timestamped SQL in `scripts/migrations/` (e.g. `20260915_admin_assignments.sql`, `20260907_model_a_unified_admin.sql` with `20260907_model_a_unified_admin_rollback.sql`, and the `*.down.sql` pairs used by the store-hub jobs). Gate 1/Gate 9 DDL is delivered as `scripts/migrations/<date>_job262_<step>.sql` + matching rollback/down file; each step idempotent, with results recorded via **stdout PASS/FAIL plus an optional file-based JSON artifact** — the mechanisms verified in this repository (C-04: no persistent migration-audit table exists; a DB-persistent trail, if ever required, is a separate REQUIRES IMPLEMENTATION item). **Verify at implementation start:** how these files are applied in each environment (manual `psql` vs script — no auto-runner was observed), against deployment records; §F.3 steps map to the convention 1:1 regardless.
3. Environment parity: dev/staging/prod-clone exist (Neon Postgres + Render host per `render.yaml`) so every gate can be rehearsed before production.
4. Client/server are released together (Electron bundles with its API expectations), so Gates 4/5/6/7 code may land across deploys but must not be *exposed* out of order — gates define exposure, not git merges.
5. Employee IDs are 6-digit numeric organizational identifiers that exist outside this system (HR/IS assignment); the system stores but never invents them (F.5 R3).
6. The PA role table for a given deployment is a singleton (INV-M); bootstrapping a second PA requires suspending the first, as today.
7. Buyer/seller/store-hub portals are explicitly out of scope; every change to shared files (login, `getMe`, `users.email`) must be regression-checked against them (T33/T35).

**Open questions (small, non-blocking — resolve during Gate 2/3 implementation, none changes architecture):**

| # | Question | Default adopted if unspecified |
|---|---|---|
| Q1 | Exact canonical team list / DB enum values (teams observed as TEAM_ALPHA…ECHO + PLATFORM_GOVERNANCE) | read live values from `CANONICAL_POLICY` at implementation time; plan never hardcodes a team set beyond what D.2/D.4 state |
| Q2 | Default enrollment TTL and maximum TTL (invite precedent: `ADMIN_INVITE_TTL_HOURS`) | default 72h, max 168h, min 1h — clamp like invites |
| Q3 | Optional contact email on registration: still collected? | optional, format+uniqueness checked, never gates admission |
| Q4 | Scoped list retention: how long consumed enrollments stay visible for audit | retained (audit value) until a defined retention policy is issued |
| Q5 | **Finalized implementation decision (C-08):** `promote-admin.cjs` is retained as documented break-glass recovery for existing accounts only; `designate-platform-admin.cjs` is retired after PA enrollment bootstrap becomes authoritative. | N/A — decision finalized in D-14 and D.4 |

---

## Correction / Reconciliation Record

| ID | Original Issue | Correction | Affected Sections | Final Status |
|---|---|---|---|---|
| C-01 | **Employee ID backfill contradiction:** F.5 R4 allowed an unresolved Admin to remain "flagged and left non-loginable after Gate 5", while F.5's closing rule, §12 and A.4 simultaneously required 100% coverage before Gate 5 — mutually incompatible states | R4 rewritten: an unresolved Admin is a **BLOCKER FOR THE LOGIN CUTOVER (HOLD)**; explicit Gate 5 entry-criterion block added (§F.4: "100% … any unresolved row = HOLD"); aligned A.4, A.5, D.5, E6, F.5 closing, G Phase 5/Phase 7 entry conditions, §10 R-1, §11, §12 invariant 2, §14 condition 1; new test **T51** proves the HOLD; the post-cutover degraded state is deleted from the plan | A.4, A.5, D.5, E6, F.4, F.5, G (Ph 5/7), §10, §11, §12, §14, I (T51) | **RESOLVED** |
| C-02 | **Unreachable revoked-enrollment branch:** the D.2 lookup filtered `consumed_at IS NULL AND revoked_at IS NULL` yet the same flow then tested `revoked_at` — `ENROLLMENT_REVOKED` could never fire; T21/T22/G.x were implicit about collapsing vs differentiating | Lookup redesigned (**D-15**): select by `employee_id` only, `ORDER BY issued_at DESC FOR UPDATE`, **no status filter**; five-state in-transaction classification (NONE/LIVE/EXPIRED/REVOKED/CONSUMED); **response policy stated explicitly in §G.x** — outcomes intentionally differentiated, derived only from stored lifecycle columns, wrong credential = constant code+message, full oracle rationale (collapsing considered and rejected, with reasons); `ENROLLMENT_CONSUMED` added; T21/T22/T24/T47, Phase 4 Tx, H.6, §10 R-7 corrected | D.1 (D-15), D.2, G (Ph 4, G.x), H.6, I (T21/T22/T24/T47), §10 R-7 | **RESOLVED** |
| C-03 | **Unsafe supersession:** "revoke prior unconsumed enrollments → INSERT" appeared in D.2, D.3 and Phase 2 while D.2 also said "reject if a live enrollment exists"; T5 read "supersede or rejected" — a lower-authority Admin could invalidate a PA-created enrollment merely by using the same Employee ID | One deterministic rule (**D-16**): default = `409 ENROLLMENT_ALREADY_EXISTS` on any live row; supersession only via explicit `supersedeEnrollmentId` **and** the authority matrix (creator of that row; PA over TL/TM rows; a Team Leader never over a PA-created enrollment; `created_by IS NULL` operator rows are CLI-only). Applied in D.2, D.3, Phase 2 `provision()`/`revoke()`, H.1 schema; F.1 documents the partial-unique index as backstop (expired rows still require authorized supersession); T5/T13/T15 rewritten deterministically, **T52** added for the authority matrix | D.1 (D-16), D.2, D.3, F.1, G (Ph 2), H.1, I (T5/T13/T15/T52) | **RESOLVED** |
| C-04 | **Unsupported migration-audit assumption:** F.5 claimed backfill "writes an audit row to a migration log table (same pattern as `test-assignment-migration.cjs`)" and Phases 1/5/6 referenced a "migration log/audit table" and registration `source=` audit tags — no such table exists and the cited script writes only stdout | Verified: **NOT FOUND — persistent migration audit table**; the only migration-history table is `delivery_migration_history` (`schema.sql:2239-2245`, Delivery-scoped, immutable). Language rewritten to verified mechanisms: stdout PASS/FAIL (`test-assignment-migration.cjs`) + optional file-based JSON artifact (`scripts/audit_test_sellers.cjs` pattern); deprecation-window metrics moved to **inventory queries on existing tables**; a DB-persistent audit trail, if ever required, is classified **REQUIRES IMPLEMENTATION** (dependency: new table + migration-runner writer; scope: outside this plan's baseline) | F.5, F.7 (Ph B), G (Ph 1/5/6), §13 (assumption 2), I (T17) | **RESOLVED** |
| C-05 | **Contradictory preload path:** B5.14 cited `admin_electron/preload/index.ts`; E12 said "`preload.ts`"; H.3 implemented against `admin_electron/main/preload.ts` | Repository re-verified: `admin_electron/preload/index.ts` **exists**; `admin_electron/main/preload.ts` **does not**. One authoritative path used everywhere (E12, H.3 with a path-authority note distinguishing it from `admin_electron/main/ipcHandlers.ts`, T41, T53); tests referenced against the real file and its `tests/preloadExposure.test.ts` suite | E12, H.3, I (T41/T53); B5.14 unchanged (already correct) | **RESOLVED** |
| C-06 | **Legacy issuance open during deprecation:** the renderer issuance panel was removed at Gate 7/9 while the issuance API stayed live until Gate 9 — "UI can't mint, API still can"; and issuance 410s were bundled with redemption retirement | Corrected sequence (§F.7): **Gate 4 issuance cutoff** — minting routes *and* underlying service methods 410'd, renderer panel removed **in the same release** → compatibility window with redemption open and inventory tracked via DB queries → **Gate 9** retirement of redemption → startup-recreation removal → DROP. Updated D-3 (reject only at Gate 9 step 3), D-5, D.6, E12, E13, F.2, F.7, Phase 6/9/11, H.9, §10 (R-4, new R-11), §11, §12 (Gate 4 + invariants), G.x issuance/redemption 410 split, T48 + new T53 | A.5, D.1 (D-3/D-5), D.6, E12, E13, F.2, F.7, G (Ph 6/9/11, G.x), H.9, §10, §11, §12, I (T48/T53) | **RESOLVED** |
| C-07 | **Gate 1c preflight vs. Gate 1d backfill sequencing contradiction:** Gate 1c required 100% Employee ID coverage before Gate 1d could backfill missing IDs — a self-blocking sequence where preflight aborts on missing IDs, making backfill impossible | Gate 1c becomes read-only detection/inventory (PRE-BACKFILL INVENTORY / PREFLIGHT); Gate 1d performs resolution/backfill (RESOLUTION / BACKFILL); Gate 1e proves 100% coverage before constraints/login dependency (POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION). Gate 1c aborts ONLY for unrecoverable structural problems (duplicates/malformed IDs), never for NULL IDs alone. A.5 sequence split into 1a–1e; F.3/F.4/F.5 rules updated; Phase 5 scope updated; test T51 proves executable sequence (C-01 alignment) | A.3, A.5, F.3, F.4, F.5, G (Ph 1, Ph 5), §12 (Gate 1 sub-steps), I (T51), §14 | **RESOLVED** |
| C-08 | **Platform Administrator break-glass policy contradiction:** D-14 retired both legacy PA scripts while Q5 retained `promote-admin.cjs` after Gate 9 — two competing lifecycle policies for the same mechanism | `promote-admin.cjs` = controlled break-glass recovery for existing accounts only (BREAK-GLASS / RECOVERY, not NORMAL ADMIN ONBOARDING); `designate-platform-admin.cjs` = migration-only bootstrap tool, retired after PA enrollment bootstrap becomes authoritative. D-14, D.4, Q5 updated to single authoritative final state; explicit security constraints added (D.5.x) proving break-glass ≠ normal onboarding; new test cases T54–T57 verify architectural separation | D-14, D.4, D.5.x, §13 (Q5), I (T54–T57), §14 | **RESOLVED** |
| C-09 | **Gate 1c/1d/1e verification sequence insufficient:** T51 alone did not prove the complete executable sequence from detection → backfill → qualification | Split T51 into T51a (Gate 1c preflight detection), T51b (Gate 1d resolution/backfill), T51c (Gate 1e final qualification). Authoritative sequence: Gate 1c detects/inventories → Gate 1d resolves → Gate 1e proves 100% valid+unique → Gate 5 re-verifies. Previous T51 evidence was insufficient; T51a/b/c now provide required evidence. | A.5, F.3, F.4, F.5, G (Ph 5), §12 (Gate 1 sub-steps), I (T51a/T51b/T51c), §14 | **RESOLVED** |
| C-10 | **Post-Gate-5 `promote-admin.cjs` loophole:** classifying as break-glass for "existing accounts" still allowed promoting non-admin to Admin after Gate 5, creating Admin outside enrollment system | `promote-admin.cjs` authority divided by lifecycle: BEFORE Gate 5 — may promote non-admin for migration, result must satisfy Gate 1/5 identity reqs. FROM Gate 5 ONWARD — MUST REFUSE non-admin promotion. Explicit post-cutover check: `if cutover complete AND target role != 'admin' → REFUSE`. Permitted recovery only on already-Admin accounts. Added T57a (rejection) and T57b (permitted recovery). | D.4, D.5.x, I (T57a/T57b), §14 | **RESOLVED** |
| C-11 | **PA bootstrap `--force` ambiguity:** `provision-pa-enrollment.cjs` allowed `--force` to override PA conflicts without defining what it overrides, creating governance ambiguity | Removed `--force` from baseline PA bootstrap contract. Command refuses on `PROVISIONING_CONFLICT` enrollment or existing PA assignment — no override. PA replacement requires separately documented controlled revocation/replacement procedure with explicit authority/state transitions. Added T58 verifying conflict refusal with no mutation. | D.4, D.16, I (T58), §14 | **RESOLVED** |
| C-12 | **Ambiguous enrollment lifecycle terminology:** "LIVE" used for both `unconsumed+unrevoked+unexpired` (redeemable) and `unconsumed+unrevoked` (provisioning conflict), causing implementation divergence | Defined two distinct concepts: `REDEEMABLE = unconsumed AND unrevoked AND unexpired` (credential can be redeemed); `PROVISIONING_CONFLICT = unconsumed AND unrevoked` regardless of expiration (occupies Employee ID provisioning slot, requires explicit supersession). Reconciled throughout: D-15, D-16, D.2, D.3, F.1, EnrollmentService, partial index, supersession, test matrix. | D-15, D-16, D.2, D.3, F.1, G (Ph 2), I (T5/T13/T15/T22), §14 | **RESOLVED** |
| C-13 | **Break-glass tests over-broad:** tests asserted "break-glass scripts only touch users/admin_assignments" but `provision-pa-enrollment.cjs` legitimately creates `admin_enrollments` | Scoped legacy-tool tests explicitly: T56 (`promote-admin.cjs` only), T57 (`designate-platform-admin.cjs` migration-only), T58 (`provision-pa-enrollment.cjs` controlled bootstrap for PA only). Tests distinguish LEGACY BREAK-GLASS/MIGRATION TOOLS ≠ NEW PA ENROLLMENT BOOTSTRAP. | D.5.x, I (T56/T57/T58), §14 | **RESOLVED** |

**Document-wide consistency pass (task §9) — executed on this corrected file.** Searched: Gate 1c, Gate 1d, Gate 1e, Employee ID preflight, Employee ID backfill, 100% Employee ID coverage, promote-admin.cjs, designate-platform-admin.cjs, break-glass, PA bootstrap, PA enrollment, Gate 5, supersession authority, enrollment lifecycle, migration audit logging, preload path, legacy issuance, legacy redemption, ASSIGNMENT_REQUIRED, login cutover, REDEEMABLE, PROVISIONING_CONFLICT, T51a, T51b, T51c, T57a, T57b, T58, --force. Results: `revoke prior unconsumed` → 0 hits; `supersede) or rejected` → 0; `migration log table` → 0; `source=LEGACY_INVITE` → 0; `once Gate 4 ships` → 0; `routes stay functional` → 0; `invite handlers until` → 0; `Gate 7/9` → 0; `T1-T47` → 0; `Gate 1c aborts if Employee IDs are missing` → 0 (only in negation/correction statements); `promote-admin.cjs remains.*break-glass.*Gate 9` → 0 (replaced by finalized lifecycle split); `designate-platform-admin.cjs.*break-glass` → 0 (replaced by migration-only retirement); `--force` in PA bootstrap → 0 (removed per C-11); `LIVE` used ambiguously → 0 (replaced by REDEEMABLE/PROVISIONING_CONFLICT per C-12). Occurrences of `non-loginable` (4), `migration audit table` (2) and `main/preload.ts` (3) survive **only inside explicit negation/correction statements** (e.g. "does not exist", "NOT FOUND", "no admin is ever left…"), and `keeps serving until Gate 9` (1) refers to **redemption** only. **No mutually incompatible statements remain.**

---

## §14 Final Planning Gate — Implementation Readiness

Classification vocabulary: **READY** (can be implemented exactly as planned, from repository evidence) · **REQUIRES MIGRATION** (implementation is planned but gated on data/DDL steps) · **REQUIRES DESIGN DETAIL** (missing a decision this plan did not settle) · **REQUIRES REPOSITORY REFACTOR** (prerequisite structural change to the codebase itself) · **BLOCKED** (cannot proceed without external resolution).

| # | Area | Classification | Evidence / condition |
|---|---|---|---|
| 1 | DB schema — `admin_enrollments` + `admin_assignments.enrollment_id` | **REQUIRES MIGRATION** | Additive DDL exactly specified (§F.1/F.2); Gate 1 sub-steps 1a-1e with preflight/backfill ordering; no design unknowns |
| 2 | DB schema — identity (`users.email` nullable, `admin_employee_id` partial unique) | **REQUIRES MIGRATION** | Load-bearing but fully specified (§F.2, F.5 rules R1-R5); risky step is data, not code; F.4 abort conditions defined **plus the explicit Gate 5 entry criterion — 100% coverage or HOLD (C-01)** |
| 3 | Enrollment domain (repository/service/credential generation) | **READY** | New module, no existing code touched beyond additive `CANONICAL_POLICY` entries; mirrors existing `AuthService`/`AnalyticsService` layering; D-1…D-14 settle the contract |
| 4 | Provisioning/revocation APIs | **READY** | Route/guard/controller patterns all exist (`adminPolicy.cjs`, `AnalyticsController` style); permission vocabulary defined in Job 2.6.1 §12 table |
| 5 | Registration API (enrollment branch + dual-path discriminator) | **READY** | Endpoint, controller, schema, rate limiter all exist to be rewritten in place; single-transaction design reuses INV-A/INV-M as-is; COMMIT-then-sign fix is local; lifecycle lookup (D-15) and response policy (§G.x) fully specified (C-02) |
| 6 | Assignment creation inside registration | **READY** | `admin_assignments` insert machinery + constraint guards already implemented (`designate-platform-admin.cjs`, PA route as precedents); only provenance column is migration-classed (row 1) |
| 7 | Login (Employee ID + password, `portal:'admin'`) | **READY** (execution gated by row 2) | `AuthService.login`, lockout, `USER_PUBLIC_SELECT` patterns all reusable; dependency on backfill is sequencing (§12), not an unknown |
| 8 | Middleware / policy enforcement | **READY** | `requireActiveAssignment`/`requireModuleAccess`/`requirePermissionCheck` already match the target model (B2.11/B2.12, E7); only vocabulary additions needed |
| 9 | `/api/auth/me` admin context + `employee_id` alias | **READY** | Single additive field on an existing response; `assignmentContext` untouched (B2.13/B2.15) |
| 10 | Electron contracts/IPC/preload/apiClient | **READY** | Existing Zod/contract/channel patterns; auth channel names stable; enrollment channels additive |
| 11 | Electron registration & login views | **READY** | Forms/validation replaced in place; flows (submit → getMe → session → assignment context) unchanged |
| 12 | `AssignmentRequiredView` + `AdminShell`/`AdminTeamView` | **READY** | Rewrite-to-informational and panel replacement; nav filtering logic requires no change (B5.16) |
| 13 | PA bootstrap (`provision-pa-enrollment.cjs`) | **READY** | Full flow specified (§D.4); operational precedent (`designate-platform-admin.cjs`) and process (`Role Promotion and Platform Administrator Designation`) exist |
| 14 | Tests & verification | **READY** | Tier plan (§I) built on the repo's existing Vitest + script-test harness; all suites to modify are identified (B7) |
| 15 | Legacy retirement (issuance cutoff, routes, `ensureAdminSystemTables`, env vars, DROP) | **REQUIRES MIGRATION** | Two-phase, inventory-gated sequence fully specified (§F.7: issuance cutoff Gate 4 → redemption retirement + DROP at Gate 9, C-06); step 8 irreversibility is a condition, not an unknown |
| — | BLOCKED areas | **none** | No external dependency, credential, or approval beyond routine operator access (DB, deploy) was identified in inspection |
| — | REQUIRES DESIGN DETAIL areas | **none** | Every decision Job 2.6.1 deferred (route names, credential format, TTL bounds, status semantics) is settled in D-1…D-14 with Q1-Q5 defaults |
| — | REQUIRES REPOSITORY REFACTOR areas | **none** | Layering (routes → controllers → services → repositories), policy middleware, and test harness already support the target architecture; no prerequisite restructuring found |

**Counts:** READY 12 · REQUIRES MIGRATION 3 · REQUIRES DESIGN DETAIL 0 · REQUIRES REPOSITORY REFACTOR 0 · BLOCKED 0.

**C-04 note:** the optional DB-persistent migration audit trail is **not required by any gate** in this plan (verification uses stdout + verifier scripts + inventory queries); if later desired it is classified **REQUIRES IMPLEMENTATION** — a separate new build (new table + migration-runner writer) outside this plan's baseline, not a readiness gap in it.

### Authorization Recommendation (single recommendation — recalculated on the corrected plan)

> **Authorization Recommendation: READY FOR IMPLEMENTATION PLAN EXECUTION.**
>
> This recommendation is **recalculated from the corrected plan, not inherited from the original submission.** The **twelve** release conditions from the correction task are met: (1) C-01 through C-13 are fully reconciled — every Correction Record row is RESOLVED; (2) no contradictory implementation rules remain — the document-wide consistency pass (Correction Record) found zero surviving incompatible statements; (3) all claims about repository mechanisms are evidence-backed or explicitly marked NOT FOUND (C-04 migration audit: NOT FOUND and re-specified via verified stdout/file mechanisms; C-05 preload path: re-verified against the actual file tree); (4) migration ordering is internally consistent (Gate 1c inventory → Gate 1d backfill → Gate 1e 100%-coverage verification → Gate 4 issuance cutoff → Gate 5 100%-coverage-or-HOLD → Gate 9 inventory-zero retirement), security boundaries are explicit (D-16 supersession authority matrix; §G.x credential-response policy; D.5.x break-glass boundaries; C-10 lifecycle authority division; C-11 no force override), enrollment lifecycle terminology is precise (C-12: REDEEMABLE vs PROVISIONING_CONFLICT), and the test matrix T1–T58 matches the implementation rules — including the ten new proof cases T51a/T51b/T51c (Gate 1c/1d/1e sequence), T52 (supersession authority), T53 (issuance cutoff), T54–T57 (break-glass separation), T57a/T57b (post-Gate-5 break-glass), T58 (PA bootstrap conflict).
>
> Supporting classification (table above): **READY 12 · REQUIRES MIGRATION 3 · REQUIRES DESIGN DETAIL 0 · REQUIRES REPOSITORY REFACTOR 0 · BLOCKED 0.** The REQUIRES MIGRATION rows are fully specified procedures whose remaining work *is* implementation work, not preconditions awaiting external resolution. The "missing" features (`admin_enrollments`, Employee-ID login, enrollment APIs) are absence-of-code, and every piece of evidence needed to write that code (patterns, precedents, guard machinery, test harnesses) exists in the repository today.
>
> **Conditions attached (execution controls, not blockers):**
> 1. Execute strictly in gate order (§12). Gate 5 remains on **HOLD** until §F.4 shows 100% admin Employee ID coverage — any unresolved row blocks the cutover; no partial enablement (C-01; R-3).
> 2. Legacy issuance must be verifiably off from Gate 4 (server routes/service methods + renderer panel in one release) before any later legacy-lifecycle step; the Gate 9 DROP requires a fresh backup, F.4 inventory at zero, and passing retirement verification (C-06).
> 3. Re-verify assumptions 1-7 (§13) at implementation start; a change in assumption 1 (spec status) or 2 (migration mechanism) triggers re-planning of §F/§G only.
> 4. This document remains planning-only: no source, schema, migration, or runtime change has been made or is authorized by this task itself — authorization to *execute* requires the separate act of opening Gate 0/1 work.

**Final closure statement (exactly one of the two permitted outcomes):**

PASS — CORRECTED AND RECONCILED; READY FOR IMPLEMENTATION AUTHORIZATION
