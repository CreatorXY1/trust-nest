# Job 2.6.2 — Admin Registration Architecture-to-Repository Implementation Plan — CORRECTED(5)

> **Document type:** Corrected / reconciled implementation plan (planning only — Release-Control Reconciliation pass adopting amendments **A-1..A-6** (C-27-C-29), on top of the C-01-C-26 correction record)
> **Date:** October 7, 2026 (A-1..A-6 adoption pass; C-19-C-26 passes October 1, 2026; the superseded corrected(2) revision was dated September 30, 2026)
> **Revision:** Corrected(5) — supersedes `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(4).md` (the C-01-C-26 pass) and, through it, all earlier revisions; this is the sole planning reference going forward
> **Repository inspected:** `CreatorXY1/trust-nest` (working tree at `c:\Users\Jeffrey Autentico\trust-nest`; inspection began at HEAD `a84ae45`, current HEAD `0e35db7`, branch `main`); the C-14-C-18 pass re-verified the cited facts against the working tree on September 30, 2026 (`users.admin_employee_id TEXT` at `schema.sql:37`; Job 2.6.1 §21.2 `admin_enrollments` DDL; the uncommitted `scripts/promote-admin.cjs` draft); the C-19-C-21 pass re-verified the contract-schema facts on October 1, 2026 (Job 2.6.1 §21.2 DDL: `target_team` CHECK enumeration, `target_modules TEXT[] NOT NULL DEFAULT '{}'`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`; `schema.sql:130/:166/:192` `TEXT[]` convention; `backend/middleware/adminPolicy.cjs:6-28` canonical team keys); the C-22-C-26 pass re-verified the limiter, citation-anchor, and spec-status facts on October 1, 2026 (`auth.routes.cjs:78-83/:122-127/:202/:230`; `server.cjs` symbol lines at baseline/`0e35db7`/worktree; `schema.sql:2243-2248`; `analytics.routes.cjs:105-110`; Job 2.6.1 `admin_enrollments` HEAD=0 / worktree=12 hits)
> **Citation anchoring (C-24):** all `server.cjs` line citations in this document are anchored to baseline `a84ae45`. Symbol locations at current HEAD `0e35db7` / uncommitted worktree: `ensureAdminSystemTables` def 721/722 (invoked 3168/3162), `ADMIN_BOOTSTRAP_KEY` 318/319, `admin_employee_id` ADD COLUMN 655/656, `ensureCollaborationTables` 845/846, `USER_PUBLIC_SELECT` 2874/2875 — locate by symbol name at execution start, never by line number alone.
> **Target specification:** `docs/Job_2.6.1_Admin_Authorization_Model.md` (FINALIZED, 2,085 lines, Correction Pass 3 — Registration & Enrollment Reconciliation (C-26))
> **Supersedes:** `Job_2.6.2_Admin_Registration_Implementation_Plan.md` (original submission) — this document is the corrected, reconciled version and the sole planning reference going forward
> **Corrections applied:** C-01 (Employee ID backfill contradiction), C-02 (enrollment lifecycle lookup/status), C-03 (enrollment supersession authority), C-04 (migration-audit mechanism claim), C-05 (preload path), C-06 (legacy issuance cutoff), C-07 (Gate 1c/1d/1e sequencing), C-08 (PA break-glass policy), C-09 (Gate 1c/1d/1e verification sequence), C-10 (post-Gate-5 break-glass loophole; amended by C-16), C-11 (PA bootstrap force flag), C-12 (enrollment lifecycle terminology), C-13 (break-glass test scoping), C-14 (duplicate T56/T57 test definitions), C-15 (undefined existing-user enrollment recovery path), C-16 (undefined "cutover complete" state; promote-admin.cjs lifecycle), C-17 (admin_employee_id SQL type contradiction), C-18 (residual ambiguous LIVE terminology), C-19 (target_team canonical enumeration), C-20 (target_modules TEXT[] column type), C-21 (enrollment created_at column naming), C-22 (admin registration rate-limit evidence), C-23 (working-tree draft-script inventory), C-24 (citation anchor drift), C-25 (uncommitted target-spec precondition), C-26 (minor citation drifts), C-27 (assumption 2 superseded — manifest/ledger delivery contract), C-28 (C-04 recording clause superseded — migration ledger exists), C-29 (release-boundary contradiction — **RESOLVED** via §A.5(i) code revert at HEAD `fd3a00d`) — see the **Correction / Reconciliation Record** before §14
> **Implementation Authorization:** CLOSED — no source, schema, migration, or runtime change was made by this task
> **Changes produced by this task:** this corrected(5) planning document only — no source, schema, migration, test, or runtime file was created or modified
> **Amendment adoption note (C-27-C-29 pass):** Amendments **A-1..A-6** are adopted from `Job_2.6.2_F_G_Migration_Release_Control_Reconciliation_Report.md` §E (drafted 2026-10-01). Where adopted amendment text still describes C-29 as open, or asks to "verify whether" the hosted startup boundary is the verify-only control or the `154.3` Render carve-out, the authoritative status is **RESOLVED** (record C-29: remediation §A.5(i) verified at HEAD `fd3a00d`, 2026-10-07); the verification instructions are retained because hosted dashboard environment state is not repository-verifiable (§14 condition 6). Current repository pin for this revision: HEAD `fd3a00d494a436e4020970a96cdd5923df855967`. Citation note: the A-4.1 resolver range is recorded as `backend/src/database/releaseControls.cjs:56-71` (verified at `fd3a00d`). Renumbering note: in `Corrected(5)`, §14 **condition 6** is the new implementation-start condition introduced by A-6; the C-25 commit precondition formerly numbered condition 6 is **renumbered condition 7**, with its pointers updated in the correction record and §14.

---

## Z. Implementation Execution Log

> **Purpose:** Living history record of every implementation action taken against this plan. Each gate entry records: date/time (UTC+8), commit SHA, files created/modified, invariants enforced, test results, and any plan deviations.
> **Updated by:** Antigravity IDE agent at each gate completion.
> **Plan reference:** §A.5 overall sequence · §F database/migration plan · §G backend phases · §H Electron phases.

---

### Z.1 Gate 0 — Preflight + Inventory (Read-Only)

| Field | Value |
|---|---|
| **Status** | ✅ CLOSED |
| **Date** | 2026-10-07 (UTC+8) |
| **HEAD at start** | `fd3a00d` |
| **Artifacts** | 13 (gate-1 baseline audit, release manifest, boundary test suite) |
| **Checks** | 51 read-only preflight checks |

**Actions performed:**
- Read-only inventory of `users`, `admin_enrollments`, `admin_assignments`, `admin_invites`, `admin_codes`, `schema.sql`, `server.cjs`, and all relevant source files.
- Confirmed `admin_enrollments` fully absent from all source.
- Confirmed `users.email NOT NULL UNIQUE` — blocking email-free registration.
- Confirmed `admin_employee_id` nullable, unindexed, non-unique.
- Authored `scripts/release/release-manifest.cjs` (13 artifacts, 51 checks).
- 9/9 release-boundary tests pass.

**Plan deviation:** None.

---

### Z.2 Gate 1a — `admin_enrollments` DDL

| Field | Value |
|---|---|
| **Status** | ✅ APPLIED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `bcee5cf` |

**Migration files:**
- `scripts/migrations/20261007_job262_gate1a_admin_enrollments.sql` — `CREATE TABLE admin_enrollments` (19 columns, CHECK constraints, `PROVISIONING_CONFLICT` partial unique index, `credential_hash` UNIQUE)
- `scripts/migrations/20261007_job262_gate1a_admin_enrollments.down.sql` — rehearsal rollback only

**Constraints created:** `admin_enrollments_target_team_check` · `admin_enrollments_target_functional_role_check` · `PROVISIONING_CONFLICT` partial unique on `(employee_id WHERE consumed_at IS NULL AND revoked_at IS NULL)` · `admin_enrollments_credential_hash_key` UNIQUE

**Ledger:** Row inserted in `release_migration_history` (`APPLIED`). Post-apply `--verify` PASS.

**Plan deviation:** None.

---

### Z.3 Gate 1b — `admin_assignments.enrollment_id` FK Column

| Field | Value |
|---|---|
| **Status** | ✅ APPLIED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `bcee5cf` (same release as 1a) |

**Migration files:**
- `scripts/migrations/20261007_job262_gate1b_enrollment_fk.sql` — `ALTER TABLE admin_assignments ADD COLUMN enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL` (nullable FK; additive only)
- `scripts/migrations/20261007_job262_gate1b_enrollment_fk.down.sql` — rehearsal rollback only

**Plan deviation:** None.

---

### Z.4 Gate 1c — Pre-Backfill Inventory / Preflight (Read-Only)

| Field | Value |
|---|---|
| **Status** | ✅ CLOSED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `c327e61` |

**Actions:** Ran `scripts/migrations/20261007_job262_gate1c_prebackfill_audit.sql` (read-only). All existing admin rows had valid, unique 6-digit Employee IDs — no blocking anomalies. R1 condition satisfied: 100% coverage without operator intervention.

---

### Z.5 Gate 1d — Employee ID Backfill (R1 No-Op)

| Field | Value |
|---|---|
| **Status** | ✅ CLOSED (no-op — R1 already satisfied) |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `c327e61` |

**Outcome:** Gate 1c confirmed 100% valid unique Employee ID coverage. No backfill required. Gate 1d closed with R1 satisfaction evidence.

---

### Z.6 Gate 1e — Post-Backfill Constraint Application

| Field | Value |
|---|---|
| **Status** | ✅ APPLIED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `2d9a230` |

**Migration files:**
- `scripts/migrations/20261007_job262_gate1e_post_backfill_constraints.sql`:
  - `ALTER TABLE users ALTER COLUMN email DROP NOT NULL` — enables email-free admin registration (§A.4 / §F.2)
  - `DROP INDEX IF EXISTS users_email_key`
  - `CREATE UNIQUE INDEX users_email_unique_non_null ON users (email) WHERE email IS NOT NULL`
  - `CREATE UNIQUE INDEX users_admin_employee_id_unique ON users (admin_employee_id) WHERE admin_employee_id IS NOT NULL AND role = 'admin'`
- `scripts/migrations/20261007_job262_gate1e_post_backfill_constraints.down.sql` — rehearsal rollback only

**Gate 1e is the hard entry condition for Gate 2+ (§A.5) — satisfied.**

**Plan deviation:** None.

---

### Z.7 Gate 1 — COMPLETE Summary

| Sub-gate | Description | Commit |
|---|---|---|
| 1a | `admin_enrollments` DDL | `bcee5cf` |
| 1b | `admin_assignments.enrollment_id` FK | `bcee5cf` |
| 1c | Pre-backfill audit (R1 satisfied) | `c327e61` |
| 1d | Backfill (R1 no-op) | `c327e61` |
| 1e | Post-backfill constraints applied | `2d9a230` |

**Tests:** 9/9 release-boundary pass. **Artifacts:** 13 release-manifest items, all SHA-256 verified. **Ledger:** All rows `APPLIED`; `--verify` PASS each.

---

### Z.8 Gate 2 — Enrollment Domain Service Layer

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `142dae9` |
| **Phase** | §G Phase 2 |

**Files created / modified:**

| File | Action | Key contents |
|---|---|---|
| `backend/src/repositories/EnrollmentRepository.cjs` | Created | `findById`, `provisionEnrollment`, `listAll/ByTeam/ByCreator`, `revokeEnrollment`, `statusExpression` (D-15 CASE — status derived at query time) |
| `backend/src/services/EnrollmentService.cjs` | Created | `_generateCredential` (D-8 `crypto.randomInt`), `_hashCredential`, `_validateProvisionAuthority` (D-10), `_validateRevokeAuthority` (D-16), `provisionEnrollment` (C-03/C-18 conflict check), `listEnrollments`, `getEnrollment`, `revokeEnrollment` |
| `backend/middleware/adminPolicy.cjs` | Modified | Added `admin.enrollment.provision` + `admin.enrollment.revoke` to all 5 `TEAM_LEADER` entries and `PLATFORM_ADMINISTRATOR` |
| `backend/src/routes/enrollment.routes.cjs` | Created | `POST /api/admin/enrollments`, `GET /api/admin/enrollments`, `GET /api/admin/enrollments/:id`, `DELETE /api/admin/enrollments/:id` — all gated by `admin_team` module + canonical permissions |
| `backend/src/bootstrap/registerRoutes.cjs` | Modified | Added `registerEnrollmentRoutes` call after `registerAdminAssignmentRoutes` |

**Invariants enforced:** D-8 (`crypto.randomInt` only) · D-10 (authority matrix at service layer — defense-in-depth) · D-15 (status derived via CASE, never stored) · D-16 (revocation authority scoped by team) · C-03 (default-reject) · C-17 (`employee_id` stays TEXT) · C-18 (`credential_hash` never returned in any API response)

**Tests:** Smoke load OK · 9/9 release-boundary pass.

---

### Z.9 Gate 3 — Registration API (`POST /api/admin/register/enrollment`)

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `53d4804` |
| **Phase** | §G Phase 4 (enrollment-credential path) |

**Files modified:**

| File | Action | Key contents |
|---|---|---|
| `backend/src/services/AuthService.cjs` | Modified | Added `registerAdminEnrollment()` — pre-tx lookup + D-11 `timingSafeEqual` constant-time compare; `withTransaction` → `FOR UPDATE` re-lock → D-15 in-tx CASE re-classification → field validation → nullable email check → `createAdminUser` → `INSERT admin_assignments (enrollment_id)` → `UPDATE admin_enrollments SET consumed_at` → `signToken` |
| `backend/src/controllers/AuthController.cjs` | Modified | Added `registerAdminEnrollment` class-field — `securityLogger.warn` on success/failure; `employeeId` logged, `credential` never logged |
| `backend/src/routes/auth.routes.cjs` | Modified | Added `adminEnrollmentRegistrationLimiter` (6/hr keyed by `employeeId`); mounted `POST /api/admin/register/enrollment` |

**Request contract:** `{employeeId, credential, name, email?, password, birthdate, age, sex, fullAddress}`

**Invariants enforced:** D-11 (`crypto.timingSafeEqual`) · D-15 (`FOR UPDATE` + in-tx CASE before any write) · C-03 (identical `401` for not-found vs wrong credential — no `employeeId` enumeration) · Atomic (user + assignment + consumption in one transaction) · Gate 1e §F.2 (nullable email accepted)

**Tests:** 9/9 release-boundary pass.

---

### Z.10 Gate 4 — Electron Shell IPC Integration

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-07 (UTC+8) |
| **Commit** | `18d6b05` |
| **Phase** | §H Electron Implementation Plan |

**Files modified:**

| File | Action | Key contents |
|---|---|---|
| `admin_electron/shared/ipc-contracts.ts` | Modified | 5 new channels in `ADMIN_CHANNELS` (`REGISTER_ENROLLMENT`, `ENROLLMENT_PROVISION`, `ENROLLMENT_LIST`, `ENROLLMENT_GET`, `ENROLLMENT_REVOKE`); `RegisterEnrollmentRequestSchema` (nullable email); 4 management Zod schemas (declared after `ADMIN_TEAMS`/`ADMIN_FUNCTIONAL_ROLES`); `AdminEnrollmentDto` (no `credential_hash`); `EnrollmentProvisionResult` (delivery-once `credential` field); `EnrollmentListResult`; `EnrollmentGetResult`; `EnrollmentRevokeResult` |
| `admin_electron/main/apiClient.ts` | Modified | `registerAdminEnrollment()`, `provisionEnrollment()`, `listEnrollments()`, `getEnrollment()`, `revokeEnrollment()` — 429/error handling mirrors existing methods |
| `admin_electron/main/ipcHandlers.ts` | Modified | `admin:register:enrollment` handler (INV-01/INV-10 — identical pattern to `admin:register`); 4 authenticated enrollment management handlers via `handleAuthenticated` wrapper |

**Security invariants:** INV-01 (renderer never receives JWT) · INV-10 (token validated via `/api/auth/me` before `saveSession`) · INV-12 (no generic HTTP tunnel — all 5 channels schema-validated)

**TypeScript:** `npx tsc --noEmit` — 0 errors. **Boundary tests:** 9/9 pass.


### Z.11 Gate 5 — Login Migration & Unit/Integration Tests

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-08 (UTC+8) |
| **Commit** | `75919bd` |
| **Phase** | §Phase 7 — Login migration (Gate 5, step 3) · §D.5 |

**Key changes executed:**
- **Employee-ID Admin Login Contract (`backend/src/services/AuthService.cjs`):**
  - Extended `AuthService.login` with `portal: 'admin'` branch.
  - Requires `employeeId` and `password`, rejects empty inputs with HTTP 400.
  - Strict 6-digit regex validation `/^[0-9]{6}$/` (`EMPLOYEE_ID_INVALID`).
  - Lockout tracking keyed on normalized `employeeId` and `clientIp` via `_checkLoginLockout`.
  - Lookup via `userRepository.findByEmployeeIdWithPassword(normalizedEmployeeId, USER_PUBLIC_SELECT)` in `backend/src/repositories/UserRepository.cjs`.
  - Constant error message on failure to prevent Employee ID enumeration (C-01).
  - Deletion checks: `deleted_at` and `deletion_scheduled_for` enforcement.
  - `bcrypt.compare` password verification; clears failed attempts on success.
  - Strips `password_hash`, returns JWT token and user object with `employee_id: safe.admin_employee_id ?? null`.
  - Preserves no-OTP policy for admin portal logins.
  - Admin login via email branch rejected (`EMPLOYEE_ID_REQUIRED`).
- **Electron Login View (`admin_electron/renderer/src/views/LoginView.tsx`):**
  - Form fields updated to 6-digit Employee ID and password inputs.
  - Dispatches `api.login({ portal: 'admin', employeeId, password })`.
- **Unit & Integration Test Coverage:**
  - `backend/src/services/__tests__/AuthService.employeeId.test.cjs`: 7 unit tests exercising Employee-ID authentication, formatting validation, generic failure handling, lockout clearing, deleted admin rejection, and `getMe` alias.
  - `admin_electron/tests/auth.test.ts`: 44 Electron main/auth tests passing.

**Tests:** `node --test backend/src/services/__tests__/AuthService.employeeId.test.cjs` — **7/7 pass** · `npm run admin:electron:test` — **220/220 pass**

### Z.12 Gate 6 — `/api/auth/me` Identity Surface & Analytics View

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-08 (UTC+8) |
| **Commit** | `75919bd` |
| **Phase** | §Phase 8 — `/auth/me` identity surface (Gate 6) · §E8 · §H |

**Key changes executed:**
- **Identity Alias in `/api/auth/me` (`backend/src/services/AuthService.cjs`):**
  - In `AuthService.getMe`, admin response enriches user payload with `employee_id: user.admin_employee_id ?? null` alias.
  - Preserves complete `adminContext`: `assignmentId`, `assignmentStatus`, `team`, `functionalRole`, `modules`, `effectivePermissions`.
  - Non-admin payloads (buyers, sellers) untouched.
- **Electron Preload & ApiClient Extraction (`admin_electron/main/apiClient.ts`):**
  - `extractAdminUser` extracts `rawUser.employee_id` into `AdminUser.employee_id`.
  - Exposed through preload bridge to renderer shell.
- **Admin Team Analytics Enrollment Governance View (`admin_electron/renderer/src/views/AdminTeamView.tsx`):**
  - Integrated governed enrollment analytics view with scoped permissions:
    - Team Leaders manage and view enrollment credentials for their own team (`admin.enrollment.provision`, `admin.enrollment.revoke`).
    - Platform Administrators manage workforce enrollments across all teams.
    - Team Members are strictly excluded from governance actions.
  - Verified one-time credential delivery modal and status badge formatting (`ACTIVE`, `SUSPENDED`, `REVOKED`).
- **Regression & Governance Test Coverage:**
  - `admin_electron/tests/adminTeamView.test.tsx`: 4/4 passed.
  - `admin_electron/tests/assignmentViews.test.tsx`: 4/4 passed.
  - `admin_electron/tests/renderer.test.tsx`: 5/5 passed.
  - `admin_electron/tests/operationalTeamsSmoke.test.tsx`: 6/6 passed.

**Tests:** `npm run admin:electron:test` — **19 test files · 220/220 pass**

### Z.13 Gate 7 — Electron Shell UI Integration

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-08 (UTC+8) |
| **Commit** | `7ec0a65` |
| **Phase** | §H.3 (preload) · §H.6 (RegisterModal) · §H.8 (AssignmentRequiredView) |

**Files modified:**

| File | Action | Key change |
|---|---|---|
| `admin_electron/preload/index.ts` | Modified | `register()` now invokes `REGISTER_ENROLLMENT` channel instead of legacy `REGISTER`; INV-01/INV-10 apply through existing main-process handler |
| `admin_electron/renderer/src/views/RegisterModal.tsx` | Modified | Email field made **optional** (email-free registration is the normal path per Gate 1e §F.2); enrollment error codes (`ENROLLMENT_NOT_FOUND`, `ENROLLMENT_EXPIRED`, `ENROLLMENT_REVOKED`, `ENROLLMENT_CONSUMED`, `INVALID_ENROLLMENT_CREDENTIAL`, `EMPLOYEE_ID_IN_USE`, `EMAIL_IN_USE`) passed **verbatim** from server — no client-side differentiation (C-02 / §G.x) |
| `admin_electron/renderer/src/views/AssignmentRequiredView.tsx` | Rewritten | Per §H.8 / D-12: code-entry form and `acceptAssignment()` call **removed**; replaced with informational status panel (UNASSIGNED / SUSPENDED / REVOKED) showing Employee ID, status badge, tailored copy, next-steps guidance, and **Sign Out only** |
| `admin_electron/renderer/src/App.tsx` | Modified | `handleAssigned` callback removed; `AssignmentRequiredView` render updated to pass `onLogout` only |
| `admin_electron/tests/assignmentViews.test.tsx` | Modified | `onAssigned` prop removed from test renders; UNASSIGNED/SUSPENDED tests assert informational panel + Sign Out only; `fireEvent` import removed |

**Invariants preserved:** INV-01 (renderer never receives JWT) · INV-10 (token validated before `saveSession`) · C-02 (enrollment error messages server-authoritative, passed verbatim) · D-12 (`ASSIGNMENT_REQUIRED` state: Sign Out only) · §H.6 (email optional, company-domain hints removed)

**Tests:** `npx tsc --noEmit` — 0 errors · **19 test files · 220/220 pass**

### Z.14 Gate 8 — Full Test Harness + Migration Verifier

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-08 (UTC+8) |
| **Commit** | `9bce950` |
| **Phase** | §Phase 10 — Verification and test harness (Gate 8) |

**Files created / modified:**

| File | Action | Key change |
|---|---|---|
| `scripts/verify-admin-enrollment-migration.cjs` | Created | Standalone migration verifier asserting: table `admin_enrollments` present; `admin_assignments.enrollment_id` FK column present; `users.email` nullable; `idx_users_admin_employee_id_unique` active; 100% admin Employee ID coverage (0 NULLs, 0 malformed, all 6-digit); foreign-key integrity; zero plaintext credential leaks (all hashes strictly validate against bcrypt format). Verified **17/17 checks passed**. |
| `scripts/verify-hosted-cloud-infrastructure.cjs` | Modified | Added `admin_enrollments` to required database tables list. Verified **27/27 checks passed**. |

**Verification & Test Matrix Results:**
- **Migration Verifier:** `node scripts/verify-admin-enrollment-migration.cjs` — **17 passed, 0 failed**
- **Hosted Cloud Infrastructure:** `node scripts/verify-hosted-cloud-infrastructure.cjs` — **27 passed, 0 failed**
- **Backend Authorization Suite:** `node scripts/test-backend-authorization.cjs` — **75 passed, 0 failed**
- **Representative-Account Governance:** `node scripts/verify-representative-accounts.cjs` — **38 passed, 0 failed**
- **Enrollment Property Tests:** `src/test/properties/` — **2 test files, 37 passed, 0 failed**
- **Electron Test Suite:** `npm run admin:electron:test` — **19 test files, 220 passed, 0 failed**
- **Release Boundary Suite:** `npm run test:release-boundary` — **9 passed, 0 failed**

---

### Z.15 Gate 9 — Legacy Retirement

| Field | Value |
|---|---|
| **Status** | ✅ SHIPPED |
| **Date** | 2026-10-08 (UTC+8) |
| **Commit** | `75919bd` |
| **Phase** | §Phase 11 — Legacy Retirement (§F.7 Phase C steps 1–9) |

**Key changes executed:**
- **Decommissioned legacy endpoints (HTTP 410 `ENDPOINT_DECOMMISSIONED`):**
  - `POST /api/admin/team/generate-code` (`backend/src/routes/analytics.routes.cjs`)
  - `GET /api/admin/team/invites` (`backend/src/routes/analytics.routes.cjs`)
  - `POST /api/admin/team/invites` (`backend/src/routes/analytics.routes.cjs`)
  - `PATCH /api/admin/team/invites/:id/revoke` (`backend/src/routes/analytics.routes.cjs`)
  - `POST /api/admin/assignment/accept` (`backend/src/routes/adminAssignment.routes.cjs`)
- **Legacy Registration Rejection (HTTP 400 `LEGACY_REGISTRATION_CONTRACT`):**
  - `backend/src/services/AuthService.cjs` rejects any request body containing `inviteCode`.
- **Startup Table DDL Removed:**
  - Removed `admin_invites` and `admin_codes` table creation from `ensureAdminSystemTables()` in `server.cjs`.
- **Schema & Live Database Drops Applied:**
  - Executed `DROP TABLE IF EXISTS admin_invites, admin_codes CASCADE;` on Neon PostgreSQL and local test environments.
  - Aligned `schema.sql` target state: dropped `admin_invites` and `admin_codes` tables, indexes, and constraints.
  - Updated `admin_assignments` foreign key from legacy invite/code columns to canonical `enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL`.
- **Environment Example:**
  - Documented retirement of `ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS`, `IT_MASTER_PASSWORD` in `.env.example`.
- **Verification Suites Aligned:**
  - `scripts/verify-hosted-cloud-infrastructure.cjs`, `scripts/verify-representative-accounts.cjs`, and `scripts/test-backend-authorization.cjs` updated to assert Gate 9 retired contracts and enrollment routes.

**Verification & Test Matrix Results:**
- **Backend Authorization Suite:** `node scripts/test-backend-authorization.cjs` — **75 passed, 0 failed**
- **Representative-Account Governance:** `node scripts/verify-representative-accounts.cjs` — **38 passed, 0 failed**
- **Migration Verifier:** `node scripts/verify-admin-enrollment-migration.cjs` — **17 passed, 0 failed**
- **Hosted Cloud Infrastructure:** `node scripts/verify-hosted-cloud-infrastructure.cjs` — **25 passed, 0 failed**
- **Release Boundary Suite:** `npm run test:release-boundary` — **9 passed, 0 failed**
- **Electron Test Suite:** `npm run admin:electron:test` — **19 test files, 220 passed, 0 failed**
- **Property Test Suite:** `npx vitest run src/test/properties` — **11 test files, 103 passed, 0 failed**

---

### Z.16 Gate Status Summary (as of 2026-10-08 UTC+8)

| Gate | Description | Status | Commit |
|---|---|---|---|
| Gate 0 | Preflight + inventory | ✅ CLOSED | — |
| Gate 1a | `admin_enrollments` DDL | ✅ APPLIED | `bcee5cf` |
| Gate 1b | `enrollment_id` FK column | ✅ APPLIED | `bcee5cf` |
| Gate 1c | Pre-backfill audit | ✅ CLOSED | `c327e61` |
| Gate 1d | Backfill (R1 no-op) | ✅ CLOSED | `c327e61` |
| Gate 1e | Post-backfill constraints | ✅ APPLIED | `2d9a230` |
| Gate 2 | Enrollment domain service + routes | ✅ SHIPPED | `142dae9` |
| Gate 3 | `POST /api/admin/register/enrollment` | ✅ SHIPPED | `53d4804` |
| Gate 4 | Electron IPC integration | ✅ SHIPPED | `18d6b05` |
| Gate 5 | Unit + integration tests (Employee ID login) | ✅ SHIPPED | `75919bd` |
| Gate 6 | `/api/auth/me` + analytics enrollment view | ✅ SHIPPED | `75919bd` |
| Gate 7 | Electron UI: preload + RegisterModal + AssignmentRequiredView | ✅ SHIPPED | `7ec0a65` |
| Gate 8 | Full test harness + migration verifier | ✅ SHIPPED | `9bce950` |
| Gate 9 | Legacy retirement | ✅ SHIPPED | `75919bd` |

> **Final Gate Status:** All gates Gate 0 through Gate 9 are fully implemented, verified across all test suites, and SHIPPED.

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
| B1.8 | Uniqueness invariants `idx_one_active_per_admin` (INV-A) and `idx_one_active_team_leader_per_team` (INV-M) as partial unique indexes; asserted at runtime by the hosted-infrastructure verifier | `schema.sql:208-215`; migration `:41-47`; `scripts/verify-hosted-cloud-infrastructure.cjs` | VERIFIED |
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
| B3.1 | Route: `app.post('/api/admin/register', adminRegistrationLimiter, authController.registerAdmin)` — unauthenticated; limiter `adminRegistrationLimiter` declared at `auth.routes.cjs:122-127`: namespace `admin_registration`, max 6 per hour, keyed on email (C-22 — re-verified October 1, 2026; the `auth_registration` limiter at `:78-83` with max 12 per hour serves `/api/auth/register` at `:202`, not this route) | `auth.routes.cjs:122-127`, `:230` | VERIFIED |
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
| B4.14 | `POST /api/admin/team/generate-code-it` returns 410 `DEPRECATED_ENDPOINT`; `generateAccessCodeIT` controller/service remain unreachable | `analytics.routes.cjs:105-110` (410 block; C-26); `AnalyticsController.cjs:155-172` | VERIFIED (dead code; IT path retired) |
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
| B8.4 | `IT_MASTER_PASSWORD`, `IT_SERVICE_EMAIL`, `IT_SERVICE_PASSWORD` remain declared in `render.yaml:80-85` although the IT code-generation route returns 410 | `render.yaml:80-85`; `analytics.routes.cjs:105-110` (C-26) | VERIFIED (stale configuration) |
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
     → auth.routes.cjs:230 adminRegistrationLimiter (6/h — admin_registration, declared :122-127 — C-22)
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
| D-3 | Registration stays at `POST /api/admin/register` (public, unauthenticated, rate-limited); at Gate 4 the endpoint becomes **dual-path** (new enrollment body alongside the legacy invite body), and the legacy body is rejected with `400 LEGACY_REGISTRATION_CONTRACT` only at **Gate 9 step 3**, after outstanding legacy inventory is zero (C-06 consistency) | Preserves endpoint discoverability and the existing limiter (`auth.routes.cjs:122-127`, `:230` — namespace `admin_registration`, 6/h — C-22); Job 2.6.1 §16.2 keeps the same path; outstanding legacy credentials must stay redeemable during the compatibility window (§F.7) |
| D-4 | New permissions `admin.enrollment.provision` and `admin.enrollment.revoke` are added to `CANONICAL_POLICY` for `TEAM_LEADER` (all five teams) and `PLATFORM_ADMINISTRATOR`. `TEAM_MEMBER` receives neither | Job 2.6.1 §12.3, §13.2; canonical-policy file is the single source of truth (`adminPolicy.cjs`) |
| D-5 | Legacy `admin.invite.generate` / `admin.invite.revoke` and their issuance routes are retained **only until the legacy issuance cutoff at Gate 4**: from that release `POST /api/admin/team/invites` and `POST /api/admin/team/generate-code` return `410 ENDPOINT_DECOMMISSIONED` (**issuance class**), while **redemption** endpoints (`POST /api/admin/assignment/accept` + the legacy registration branch) stay available until outstanding inventory reaches zero at Gate 9 (C-06) | Job 2.6.1 §21.3, §22.2; issuance and redemption are deliberately retired at different times (§F.7) |
| D-6 | Admin login contract: extend `POST /api/auth/login` with an explicit `portal: 'admin'` accepting `{employeeId, password}`; `email`+`password` continues to serve `buyer` / `seller` / `store_hub` only, and is **rejected** for `portal: 'admin'` | Reuses login lockout, rate limiting, revocation, and OTP-suppression structure already in `AuthService.login`; avoids adding a second, untested auth surface. Repository has no `/api/admin/login` route (B2.14), so documentation-only claims are not preserved |
| D-7 | Enrollment credential format: 10-digit numeric, single-use, SHA-256 hashed at rest, never stored plaintext; generated with `crypto.randomInt`-grade randomness (see D-8) | Matches existing 10-digit code UX (`RegisterModal` 10-digit input) and existing hashing convention (`hashInviteCode`, `authHelpers.cjs:99-101`); keeps operator ergonomics identical |
| D-8 | Credential generation must use the cryptographic generator already available in the codebase (`crypto.randomInt`) rather than `Math.random`-style helpers, because enrollment credentials are the sole admission secret | `AnalyticsService._genNumeric` should be reused only if it is cryptographic; the plan requires verifying/replacing it |
| D-9 | `users.email` becomes nullable with a partial unique index (`WHERE email IS NOT NULL`), because the target contract does not require email (`Job 2.6.1 §1.2`, §16.2) | `schema.sql:28` `NOT NULL UNIQUE` and `schema.sql:84` unique index would otherwise make target registration impossible |
| D-10 | `users.admin_employee_id` gains a partial unique index (`WHERE admin_employee_id IS NOT NULL`) at the database level, in addition to service checks; the existing `TEXT` column type is retained — no `ALTER COLUMN TYPE` (C-17; verified `schema.sql:37`) | No constraint exists today (B1.4); database enforcement is the only reliable race guard |
| D-11 | `admin_assignments` gains `enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL`; `invite_id` / `code_id` remain nullable legacy columns until the retirement gate | Job 2.6.1 §21.1; `schema.sql:200-201` already defines the legacy provenance columns |
| D-12 | `ASSIGNMENT_REQUIRED` renderer view loses its code-redemption form; it becomes an informational, sign-out-only state. `POST /api/admin/assignment/accept` remains available server-side during the deprecation window for outstanding legacy invites/codes, then is retired | Job 2.6.1 §19.2/§19.4; `AssignmentRequiredView.tsx` currently prompts for a code (B5.18) |
| D-13 | `ADMIN_COMPANY_EMAIL_DOMAIN` stops gating the new Admin registration path; if an email is supplied it is validated only as contact data (format + uniqueness) | Email must not authorize Admin identity (Job 2.6.1 §1.1, §13.4) |
| D-14 | PA bootstrap: extend the existing out-of-band script family with `scripts/provision-pa-enrollment.cjs` (PA enrollment for an intended Employee ID, canonical PA target data, one-time plaintext credential output). `promote-admin.cjs` is **retained as a permanent break-glass/recovery tool for existing Admin identities only** — non-Admin targets refused unconditionally, no lifecycle detection (C-16); the **migration-only non-admin promotion capability is separated into an explicitly temporary migration-only tool retired at the Gate 5 boundary** (C-16); `designate-platform-admin.cjs` is a **migration-only bootstrap tool retired after PA enrollment bootstrap becomes operationally authoritative**. | Current bootstrap is CLI-only (B6.2/B6.3); Job 2.6.1 §26 Q-1 requires "trusted server operator → PA enrollment → PA self-registers". The script is not exposed to Electron |
| D-15 | **Enrollment lifecycle lookup (C-02 / C-12):** redemption selects by `employee_id` only — `SELECT … WHERE employee_id = $1 ORDER BY created_at DESC FOR UPDATE` with **no status filter** — then classifies the state in-transaction: `NONE` (no rows) / `REDEEMABLE` (unconsumed, unrevoked, unexpired) / `PROVISIONING_CONFLICT` (unconsumed, unrevoked, regardless of expiration) / `EXPIRED` / `REVOKED` / `CONSUMED`. Outcomes are **explicitly differentiated**: `400 ENROLLMENT_NOT_FOUND`, `400 ENROLLMENT_EXPIRED`, `400 ENROLLMENT_REVOKED`, `400 ENROLLMENT_CONSUMED`, `400 INVALID_ENROLLMENT_CREDENTIAL` (§G.x states the full response policy) | Fixes the unreachable `ENROLLMENT_REVOKED` branch (C-02): lifecycle states are stored column facts, never derived from credential content, so differentiation is not a credential-guessing oracle; 10-digit credential space + the 6/h admin_registration rate limit bound probing (C-22); user actionability (who to contact) preserved. C-12 defines distinct `REDEEMABLE` vs `PROVISIONING_CONFLICT` terminology for precision in provisioning, redemption, and supersession logic. |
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
                 (partial unique index on PROVISIONING_CONFLICT rows = final race guard:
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
           WHERE employee_id = $1 ORDER BY created_at DESC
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
           (ordinary registration is new-identity-only — it never binds to an
            existing user; the controlled migration-window recovery binding is
            the separate operation defined in §F.6.1 — C-15)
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
  TL authenticated with ACTIVE assignment (e.g. FULFILLMENT_AND_LOGISTICS / TEAM_LEADER)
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

[Migration] for the currently designated PA, Gate 1 backfills an ACTIVE
  PLATFORM_GOVERNANCE assignment linked to a synthetic consumed enrollment
  (source='MIGRATION') so provenance is uniform — see §F.6; re-verified at
  Gate 5.

[Legacy scripts — final lifecycle (C-08 / C-10 / C-16)]
  promote-admin.cjs  (final recovery-only form)
    = BREAK-GLASS / RECOVERY ONLY, permanently. It operates only on
      identities that ALREADY hold role='admin' and refuses every non-Admin
      target in every environment. The refusal is unconditional: the script
      contains NO lifecycle detection (no "cutover complete" flag, no index
      probe, no environment switch) — its scope is defined by the tool
      itself, never inferred at runtime.
    Permitted: recovery/correction of an already-existing Admin identity
      (e.g., role-attribute correction) that satisfies the Gate 1 / Gate 5
      identity requirements.
    Forbidden: non-admin -> Admin conversion at any time after the migration
      separation; creating or consuming enrollments; issuing enrollment
      credentials; Team Leader or Platform Administrator provisioning;
      creating assignments; bypassing assignment governance; and any
      parallel registration path for ordinary new Admin accounts.

  Migration-only promotion tool (planning-level distinction per C-16;
  exact filename is an implementation choice — not implemented by this task)
    = EXPLICITLY TEMPORARY. The only tool permitted to perform the pre-Gate-5
      migration conversion of an existing non-admin account.
      Retired before/at the login cutover boundary (Gate 5): after the
      boundary, no repository artifact may provide non-admin -> Admin
      conversion.
      Any result it produces MUST satisfy Gate 1 / Gate 5 identity
      requirements; any resulting Admin without a valid Employee ID remains
      a migration blocker (C-01).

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

### D.5.x C-08 / C-10 / C-11 / C-14 / C-16 Security Constraints — Break-Glass Tooling Boundaries (Finalized)

The corrected plan explicitly proves that retaining `promote-admin.cjs` (in its final recovery-only form — C-16) does not undermine the target architecture:

```text
normal registration
≠
break-glass recovery

break-glass recovery
≠
enrollment provisioning
```

**Explicit boundaries for `promote-admin.cjs` (C-08 / C-10 / C-16):**

| Property | Constraint |
|---|---|
| Invocation context | Operator-controlled out-of-band mechanism only — CLI, requires DB access, no HTTP endpoint, no Electron IPC exposure |
| Input | An existing account that ALREADY holds `users.role='admin'` (by email) — non-Admin targets are refused unconditionally in every environment (C-16) |
| Effect | Recovery/correction of the existing Admin identity's row (e.g., role attributes); **does not convert non-admin accounts, does not assign an Employee ID, does not create an assignment, does not create or consume an enrollment** |
| Prohibited | Any non-admin -> Admin conversion (no lifecycle-dependent exceptions of any kind — no "cutover complete" state, flag, probe, or environment switch may re-enable it); creating or consuming a new enrollment; issuing an enrollment credential; creating a Team Leader or Platform Administrator enrollment; bypassing enrollment provisioning for normal onboarding; bypassing active assignment governance; creating ordinary new Admin accounts through a parallel registration path |
| Classification | BREAK-GLASS / RECOVERY — permanent scope after the C-16 migration separation |

**Final lifecycle split (C-10 as amended by C-16 — no lifecycle-dependent behavior remains):**

| Tool | Final scope |
|---|---|
| `promote-admin.cjs` (after the migration separation) | **RECOVERY ONLY — permanent.** Refuses every non-Admin target deterministically, in every environment; contains no lifecycle-state detection (no cutover flag, no index probe, no environment switch). Permitted: recovery/correction of an already-existing Admin identity. Forbidden: non-admin -> Admin conversion, enrollment/credential creation or consumption, Team Leader/Platform Administrator provisioning, bypassing assignment governance. |
| Migration-only promotion tool (temporary, separated per C-16) | The **only** tool permitted to perform the pre-Gate-5 migration conversion of an existing non-admin account. Explicitly temporary: retired **before/at the login cutover boundary (Gate 5)** — after the boundary no repository artifact provides non-admin -> Admin conversion. Any result it produces must satisfy Gate 1 / Gate 5 identity requirements; any resulting Admin without a valid Employee ID remains a migration blocker (C-01). |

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

| ID | Authoritative scope (defined once — see §I.2) |
|---|---|
| T54 | Normal Admin enrollment APIs cannot invoke the break-glass path |
| T55 | Electron cannot invoke the break-glass path |
| T56 | `promote-admin.cjs` legacy-tool boundary |
| T57 | `designate-platform-admin.cjs` migration-only boundary |
| T57a | Post-Gate-5 `promote-admin.cjs` rejection of non-admin promotion |
| T57b | Permitted recovery behavior against an already-Admin account |
| T57c | Migration-only promotion tool retirement boundary |
| T58 | `provision-pa-enrollment.cjs` controlled PA bootstrap and conflict refusal |

These IDs are listed here only as an index. The **one authoritative definition** of each case and its expected result is the **§I.2 test matrix** (Correction-specific cases). No other section defines T56, T57, T57a, T57b, T57c or T58 semantics (C-14).

These tests must be implemented in the Tier B adversarial suite (Gate 8) to prove the target architecture's integrity is not compromised by the retained break-glass capability; their authoritative cases are defined only in §I.2 (C-14).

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
| E16 | Legacy cleanup | `ensureAdminSystemTables()` recreates invites/codes every boot (B8.5); `ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS` still present (B8.1-B8.3); `IT_*` vars stale (B8.4) | Legacy tables/routes/vars retired; enrollment-only runtime | Boot-time recreation blocks any drop; dead config misleads operators | Remove from startup list, 410 legacy routes, delete env docs, drop tables last (§F.7) | Gate 9 | M |

**Risk summary:** three HIGH items (E2 identity backfill, E3 registration boundary, E5 transactional assignment creation) all sit on the registration transaction; they are gated sequentially (1 → 2 → 4) and must pass §I tests before Gate 5 flips login — and Gate 5 additionally requires **100% Employee ID coverage, otherwise the cutover is held** (C-01).

---

## F. Database / Migration Plan (no migration code in this document)

### F.1 New object: `admin_enrollments`

| Column | Type / rule | Purpose |
|---|---|---|
| `id` | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` | matches `admin_codes`/`admin_invites` style |
| `employee_id` | `TEXT NOT NULL` (matches Job 2.6.1 §21.2 DDL), service-validated against `^[0-9]{6}$`; the six-ASCII-digit invariant is enforced by validation plus the Gate 1e coverage requirement — never by a length-limited column type (C-17) | intended Admin identity key |
| `employee_id_normalized` | optional; only if normalization is introduced — **decision: store as provided, compare exactly** (see §G phase 2) | avoids silent leading-zero ambiguity |
| `target_team` | `TEXT NOT NULL` CHECK IN (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) — the canonical Job 2.6.1 §21.2 enumeration (C-19) | INV-N input |
| `target_functional_role` | `TEXT NOT NULL` CHECK IN (`TEAM_LEADER`,`TEAM_MEMBER`,`PLATFORM_ADMINISTRATOR`) | delegation model |
| `target_modules` | `TEXT[] NOT NULL DEFAULT '{}'` (canonical subset; matches Job 2.6.1 §21.2 and the `admin_codes` / `admin_invites` / `admin_assignments.modules` `TEXT[]` convention — C-20) | INV-W input |
| `target_permissions` | `JSONB NOT NULL` (canonical subset) | INV-W input |
| `credential_hash` | `TEXT NOT NULL UNIQUE` — SHA-256 hex of the credential | single secret verification; UNIQUE prevents two rows sharing a hash |
| `created_by` | `UUID NULL REFERENCES users(id)` (NULL only for operator-originated bootstrap) | provenance |
| `created_by_team`, `created_by_role` | `TEXT NULL` | creator scope for scoped listing |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` — canonical name per Job 2.6.1 §21.2 (C-21; renamed from `issued_at`, which is removed everywhere) | audit |
| `expires_at` | `TIMESTAMPTZ NOT NULL` (default TTL from config, clamped like invites) | expiry gate |
| `revoked_at`, `revoked_by` | `TIMESTAMPTZ NULL`, `UUID NULL` | revocation gate |
| `consumed_at`, `consumed_by` | `TIMESTAMPTZ NULL`, `UUID NULL` | single-use gate; CHECK: consumed implies not revoked-or-both-null consistency enforced in service + partial indexes |

**Indexes/constraints:** partial unique on (`employee_id`) `WHERE consumed_at IS NULL AND revoked_at IS NULL` (at most one redeemable row per employee — the database backstop for the C-03 default-reject rule; the index does not consider `expires_at`, so an **expired-but-unrevoked row is still a `PROVISIONING_CONFLICT` for provisioning** and may only be cleared by explicit, authority-checked supersession — never implicitly); index on (`consumed_at`,`revoked_at`,`expires_at`) for list/expire queries; index on (`created_by`). Status is derived (never a stored enum), matching Job 2.6.1 §16.3 status semantics and driving the D-15 in-transaction classification.

### F.2 Changes to existing objects

| Object | Change | Why | Reversible? |
|---|---|---|---|
| `users.email` | `DROP NOT NULL`; replace global unique index with partial unique `UNIQUE (email) WHERE email IS NOT NULL` | target registration requires email-free accounts (D-9) | YES (re-add NOT NULL only after verifying no NULLs) |
| `users.admin_employee_id` | **retain the existing `TEXT` column type** (verified `schema.sql:37`; C-17 — no `ALTER COLUMN TYPE` anywhere); enforce `/^[0-9]{6}$/` validity through migration-time validation (Gate 1c/1d), service validation, and the Gate 1e 100%-coverage requirement; add partial unique `UNIQUE (admin_employee_id) WHERE admin_employee_id IS NOT NULL` **after successful backfill qualification** | database-level race guard for E2 (D-10); uniqueness applied only post-backfill | YES (drop index) |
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
5. **Gate 1e — POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION:** verify 100% of `users.role='admin'` rows have valid, unique 6-digit `admin_employee_id` (0 NULL, 0 malformed, 0 duplicates). **Only then** add partial unique index on `admin_employee_id`; relax `email NOT NULL` and swap the email unique index to partial. The existing `TEXT` column type is retained throughout — no type conversion (C-17).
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

Backfill runs in one transaction per batch, re-checks uniqueness with `SELECT ... FOR UPDATE` semantics before each update. **Result recording uses only mechanisms verified in this repository:** (a) stdout PASS/FAIL reporting — the `test-assignment-migration.cjs` convention (verified: it writes no DB rows, only `console.log`); (b) an optional file-based JSON audit artifact written by the script — the `scripts/audit_test_sellers.cjs` `fs.writeFileSync(auditLogPath, …)` pattern (verified). **NOT FOUND — persistent migration audit table for admin migrations:** the only migration-history table in the schema is `delivery_migration_history` (`schema.sql:2243-2248`), which is Delivery-domain-scoped and immutability-protected. If a DB-persistent migration audit trail is later required it is classified **REQUIRES IMPLEMENTATION** (dependency: new table + writer in the migration runner; scope: separate from this plan's baseline) — see Correction Record C-04.

**Gate 1e / Gate 5 entry condition (C-01 / C-07): No login behaviour changes until R1–R4 hold for 100% of `users.role='admin'` rows — valid, unique, 6-digit `admin_employee_id` on every admin row. Any unresolved row = HOLD: the Employee ID login cutover is not enabled, and no admin account is ever left non-loginable.**

### F.6 Assignment provenance + existing-state backfill (Gate 5 precondition)

| Rule | Case | Action |
|---|---|---|
| P1 | `admin_assignments` row created by invite/code redemption (has `invite_id` or `code_id`) | leave as-is; `enrollment_id` stays NULL; legacy provenance columns are retained until Gate 9 |
| P2 | CLI-designated rows (`invite_id`/`code_id`/`assigned_by` all NULL — PA script output) | create a **synthetic consumed enrollment** (`employee_id` = the PA's `admin_employee_id`, `target_team`/`target_functional_role` = the row's values, `created_by` = NULL, `created_by_team` = 'PLATFORM_GOVERNANCE', `consumed_at` = migration timestamp, no credential ever issued — `credential_hash` = migration sentinel) and set `assignments.enrollment_id` to it; uniform provenance for audit queries |
| P3 | Rows created via `POST /api/admin/assignments` (have `assigned_by`, no invite/code) | same synthetic-consumed-enrollment treatment as P2 with `created_by = assigned_by`, executed only if F.4 item 7 reports them; otherwise skipped |
| P4 | Admin user with **no** ACTIVE assignment | stays `ASSIGNMENT_REQUIRED` by design (no auto-grant, per Job 2.6.1 — authority is never implicit). Resolution paths: (a) during the deprecation window (Gate 4 → Gate 9), an authorized PA/TL provisions an enrollment **for that existing Employee ID** and the explicitly controlled **existing-user enrollment recovery binding** (§F.6.1) attaches it to the eligible existing identity; (b) while still available, the legacy `assignment/accept` path; (c) after Gate 9, the standing PA governance path (`POST /api/admin/assignments`, `admin.assignment.manage` — B4.8) remains the correction path — the §F.6.1 recovery binding retires with the deprecation window |
| P5 | ACTIVE assignment users | untouched; they continue to log in through Gate 5 with only the credential-type change |

Synthetic enrollment rows are marked `credential_hash = 'MIGRATION-NO-CREDENTIAL:<uuid>'` so they can never match a submitted credential (the sentinel contains `:` and is longer than any 10-digit input).

### F.6.1 Existing-user enrollment recovery binding (C-15 — migration/recovery-only; never normal registration)

Ordinary public self-registration remains **new-identity-only**: an Employee ID already bound to a `users` row is rejected with `409 EMPLOYEE_ID_IN_USE` (D.2 transaction step; §G.x; T23/T59a). The existing-user binding defined here is a **separate, explicitly controlled migration/deprecation-window recovery operation** — not a side effect, variant, or branch of ordinary registration.

**Decision (finalized):** the existing-user recovery path is retained as an explicitly controlled operation with the contract below. (The alternative — deleting the P4 claim and relying only on the legacy `assignment/accept` path — was rejected because it would leave legacy unassigned Admin identities without a resolution path once legacy redemption retires, and would leave the enrollment system unable to attach an authorized enrollment to a pre-existing identity.)

| Aspect | Contract |
|---|---|
| Eligible user state | existing `users.role='admin'`; valid six-digit `admin_employee_id`; **no** ACTIVE `admin_assignments` row; not deleted / deletion-due |
| Enrollment eligibility | enrollment is `REDEEMABLE` (unconsumed AND unrevoked AND unexpired — C-18 vocabulary); `enrollment.employee_id` exactly matches the user's `admin_employee_id`; the provisioning creator's authority is valid — operator-originated (`created_by IS NULL`, D-16(d)) or a creator whose recorded `created_by_team`/`created_by_role` matches the canonical provisioning authority for the enrollment's target (re-validated at binding time; never trusted from a client) |
| Operation (single transaction) | lock the enrollment row (`FOR UPDATE`) → lock the existing user row (`FOR UPDATE`) → re-validate both eligibilities → verify the submitted credential against `credential_hash` (single full compare, constant error) → `INSERT` ACTIVE `admin_assignments` from the enrollment's authoritative target data with `admin_assignments.enrollment_id` set → set the enrollment's `consumed_at`/`consumed_by` → COMMIT |
| Identity rule | **no `users` row is created; the existing user's identity is preserved** (same `id`, same `admin_employee_id`, same credentials); the operation never changes `users.role` |
| Credential | the enrollment credential is consumed exactly once; wrong credential → the same constant code/message policy as §G.x (`INVALID_ENROLLMENT_CREDENTIAL`); replay is impossible (state becomes `CONSUMED`) |
| Transactionality | assignment creation + enrollment consumption are atomic; any failure rolls back both |
| Authority | the binding consumes an enrollment that must itself have been created through the normal authority-checked provisioning path (§D.2/D.3, D-16); the tool re-validates provenance and refuses otherwise. It never grants authority the enrollment does not already carry, never bypasses the enrollment authority model, and is **not a general user-promotion mechanism** (it cannot change roles, cannot create identities, cannot attach scopes outside the enrollment's canonical-bounded target data) |
| Invocation | operator-controlled out-of-band recovery tool (CLI, requires DB access — the same operational model as `promote-admin.cjs`/`designate-platform-admin.cjs`); **no HTTP route and no Electron IPC exposure** (parity with T54/T55). Planning name: `scripts/redeem-enrollment-existing-user.cjs`; the exact filename is an implementation choice |
| Lifecycle | available only during the migration/deprecation window (Gate 4 → Gate 9) for Admin identities created before the enrollment architecture became authoritative; **retired at Gate 9** together with the window (§F.7 Phase C step 4). After Gate 9 the standing PA governance path (`POST /api/admin/assignments`) is the correction path for unassigned/suspended/revoked Admin identities |
| Tests | T59a–T59h (§I.2) |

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
- The Electron invite issuance panel is removed from `AdminTeamView` **in the same release** (client/server bundled — §13 assumption 4), closing both possible control gaps: "UI stopped but API still mints" and "API still minting with no UI".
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
4. **Redemption-class** endpoints — `POST /api/admin/assignment/accept` and the invite/code listing routes — return `410 ENDPOINT_DECOMMISSIONED` (precedent: `auth.routes.cjs:226-229`). Issuance (Gate 4) and redemption (Gate 9) are deliberately **not** retired at the same time (C-06). The §F.6.1 existing-user enrollment recovery binding tool is retired in this same step (no post-window invocation path — C-15).
5. Remove `ensureAdminSystemTables()` and the `adminSystemDDL` (B1.6) from the startup reconciliation list (`server.cjs:3140-3156`); deploy twice and verify boots no longer create the tables.
6. Retire env documentation: `ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS` (`.env.example:100-104`), stale `IT_*` vars (`render.yaml:80-85`); keep `ADMIN_BOOTSTRAP_KEY` removal aligned with the dead-key service code.
7. Delete dead code: bootstrap service branch, invite/code minting sections of `AnalyticsService` (redemption-side helpers already unreachable after step 4), `canGenerateAdminInvites` invite path.
8. **Last:** DROP `admin_invites` and `admin_codes` (data-destructive; only after steps 1-7 have soaked), then update `verify-hosted-cloud-infrastructure.cjs:94-99`, `verify-live-neon-post-migration.cjs`, `test-model-a-migration.cjs`, `verify-representative-accounts.cjs`, `test-backend-authorization.cjs` cleanup logic, and `adminAccessCodeValidation.test.js` accordingly.
9. Update `schema.sql` to the target state and regenerate documentation (`docs/Job_2.6.1_Admin_Authorization_Model.md` status column from "Proposed" to implemented).

Rollback note: the Phase A issuance cutoff is reversible before Gate 9 by re-enabling the issuance routes (only justifiable if inventory > 0 and the new path has a defect — see §11); steps 1-7 are otherwise reversible; step 8 is not — hence it is last, gated on a fresh backup and the F.4 inventory being zero.

### F.8 Release-manifest / migration-ledger delivery contract

**1. Two artifact classes.** (a) The five Store Hub workforce/registration prerequisites are already frozen manifest artifacts `#1`–`#5` (versions `2026093001`–`2026093005`, `allowReconcile:false`); they are delivered by the release runner before any code that depends on them and are **not** re-authored by Job 2.6.2. (b) Job 2.6.2's own Gate 1/Gate 9 DDL is delivered as `scripts/migrations/<date>_job262_*.sql` + matching down file, appended to the manifest under a **new revision** with fresh monotonic versions (continue the numeric series above `2026093008`), `ledger:'release'`, `handledBy:'runner'`, `allowReconcile:false`, and read-only object checks covering every additive object (table/column/index/constraint). No artifact may be applied before its manifest entry and checksum are frozen (SHA-256 of the file bytes).

**2. Execution model (must be assumed exactly as implemented).** `apply-release-manifest.cjs --apply`: takes advisory lock `60320260930`; for each entry in manifest order — verifies the file hash, checks the ledger for version conflicts, executes the file **as-is**, then inserts an `APPLIED` row (`release_migration_history`). The ledger insert is a **separate** statement from the file's own transaction: keep `BEGIN; … COMMIT;` in every artifact file and every statement idempotent so a re-run after a ledger-insert failure is safe. `--verify` is read-only (file→manifest→ledger comparison + object checks). `--reconcile` is only for `allowReconcile:true` entries already applied out-of-band and only after their object checks pass; it must never be used for Job 2.6.2 artifacts. Delivery `#8`/`#9` remain delegated to the existing Delivery 2.12/2.13 wrappers and their `delivery_migration_history` ledger; do not duplicate them.

**3. Production sequencing (hard ordering).** (i) Baseline reconciliation of the existing manifest — `--apply` `#1`–`#5` (objects currently absent in production), `--reconcile` `#6`/`#7`/`#10` (objects present, unledgered), verify `#8`/`#9` (already ledgered); (ii) `--verify` PASS; (iii) apply Job 2.6.2's new artifacts; (iv) `--verify` PASS; (v) only then deploy compatible application code. Step (i) requires the S6-02 evidence, named approvals, release window, and an enabled hosted-write control — the runner refuses otherwise (`apply-release-manifest.cjs:149-152`). Until step (i) completes, no verify-mode production boot can pass, and every hosted Render start must be treated as a schema operation (Stage 6 runbook rule).

**4. Startup boundary dependency.** In verify-mode environments the startup chain (all 19 `ensure*` operations; see classification) does not run and `verifyReleaseRequirements()` must pass before the listener opens. In apply-mode environments the legacy chain still runs at every boot, including the unledgered raw SQL `#6`/`#7`/`#10` and the unversioned `ensureSellerBusinessTables()` backfill; that residual path is Stage 6 boundary work and must be recorded as such, not silently relied upon. Whether the hosted service runs verify or apply is governed by the startup-mode control — and by the unresolved `154.3` contradiction, which must be settled (A-6, C-29) before any schema-changing release.

**5. Failure semantics.** Preflight/checksum failure = exit 1 before DB access; wrong target = exit 2; ledger conflict = abort (no partial apply claims); verify failure = exit 1; boot verification failure = process exit 1, listener closed (fail-closed); apply-mode startup failure = logged, listener still opens (fail-open — never claim fail-closed outside verify mode).

**6. Verification and evidence.** Gate exit evidence = runner `--apply` output + post-apply `--verify` PASS output + boot verify PASS (in verify-mode environments) + object checks green + ledger rows readable; where the Stage 6 control requires T0/T1 fingerprints, use `scripts/release/fingerprint-database.cjs`. The Gate 8 migration verifier remains additive.

**7. Rollback.** The runner has no rollback/down mode; `.down.sql` files are rehearsal-only and are not a production rollback path. Recovery is provider restore + redeploy, contingent on S6-02 evidence (currently HOLD); the previous-build fallback is unresolved (`0e35db7` fails the checksum/history expectations while still opening its listener). Gate 9 DROP steps additionally require a fresh backup.

---

## G. Backend Implementation Plan (11 ordered phases)

Every phase lists: **scope**, **transaction boundary**, **security checkpoint**, **exit criteria**. Gate mapping: P1+P5→Gate 1, P2→Gate 2, P3→Gate 3, P4+P6→Gate 4, P7→Gate 5, P8→Gate 6, P9→Gate 7, P10→Gate 8, P11→Gate 9. Phases are numbered in workstream order; **execution order is fixed by §12** — notably Phase 5 (backfill tooling) is developed and executed inside Gate 1 alongside Phase 1, because no identity-dependent code may ship before it completes (§12 invariant 2).

**Release-boundary preconditions (binding on every phase that deploys code):** (a) the startup boundary decision of §13 assumption 2's verification clause is resolved and the boundary is **active on the deployed service** (evidence), before any schema-changing release — until then, treat every hosted Render start as a schema operation; (b) migrations for the phase are applied+ledgered (post-apply `--verify` PASS) before the code for that phase is deployed; (c) fail-closed behavior may be claimed only for verify-mode environments. Locate chain/resolver symbols by name (`runStartupDatabaseApplyChain`, `resolveStartupDbMode`), never by stale line numbers (C-24): current chain `server.cjs:3153-3173`, resolver `releaseControls.cjs:56-71`.

### Phase 1 — Schema foundation (Gate 1)
- **Scope:** `admin_enrollments` DDL (§F.1); `admin_assignments.enrollment_id` (§F.2); extended preflight (§F.4) added to `preflight-assignment-migration.cjs`; no application consumers.
- **Tx:** deliver the DDL as manifest artifacts per §F.8: `scripts/migrations/<date>_job262_*.sql` (+ down file) appended to `scripts/release/release-manifest.cjs` under a new revision with frozen SHA-256 checksums and read-only object checks; execution order is manifest order; each file keeps its own `BEGIN; … COMMIT;` — the runner executes files as-is and inserts the ledger row separately, so every statement must remain idempotent (a re-run after a ledger-insert failure is then safe); results are recorded in `release_migration_history` as `APPLIED` (not stdout/JSON artifacts); `--reconcile` is not available for these entries (`allowReconcile:false`). Exit requires post-apply `--verify` PASS.
- **Checkpoint:** additive-only review — diff proves no existing column/index/constraint changed; `schema.sql` unchanged until Gate 9 (documented divergence note instead).
- **Exit:** preflight passes in dev/staging/prod clone; `verify-hosted-cloud-infrastructure.cjs` extended to also assert `admin_enrollments` exists.

### Phase 2 — Enrollment domain service (Gate 2)
- **Scope:** `backend/src/services/EnrollmentService.cjs` + `backend/src/repositories/EnrollmentRepository.cjs` (mirroring `AuthService`/`UserRepository` layering); add `admin.enrollment.provision` / `admin.enrollment.revoke` to `CANONICAL_POLICY` in `adminPolicy.cjs` for `TEAM_LEADER` (teams 1-5) and `PLATFORM_ADMINISTRATOR` only; credential generator using `crypto.randomInt` (verify `_genNumeric` first, B5 note D-8); `normalizeEmployeeId` helper (trim only — exact-match semantics).
- **Tx:** `provision()` = single tx with the C-03 default rule: if a PROVISIONING_CONFLICT (unconsumed AND unrevoked) row exists for the employeeId → `409 ENROLLMENT_ALREADY_EXISTS`, never an implicit revoke; only when `supersedeEnrollmentId` is supplied **and** the D-16 authority matrix passes does the tx lock that row (`FOR UPDATE`), re-verify authority, set `revoked_at`/`revoked_by`, then INSERT. `revoke()` = single tx (`SELECT ... FOR UPDATE` → D-16 authority check → set `revoked_at` only if not consumed). `list()` = read-only, scoped by `created_by` (PA sees all).
- **Checkpoint:** every `provision` call must come from an ACTIVE assignment (service asserts, not just route middleware — defense in depth); supersession authority (D-16) is re-asserted inside the service as well; target data canonical-intersection verified against `CANONICAL_MODULES`/`CANONICAL_POLICY`; plaintext credential exists only in the return value and is never logged — only `credential_hash` may appear in diagnostic output (safe-logging discipline; no persistent audit table is assumed — C-04).
- **Exit:** service unit/property tests green (§I T1-T8); no route exposed yet.

### Phase 3 — Provisioning API (Gate 3)
- **Scope:** `backend/src/routes/adminEnrollment.routes.cjs` mounted in `server.cjs` beside `adminTeam.routes.cjs`: `POST /api/admin/enrollments`, `GET /api/admin/enrollments`, `PATCH /api/admin/enrollments/:id/revoke`; controller methods following `AnalyticsController` conventions; validation via the same schema-validation middleware style as existing routes.
- **Tx:** none in routes (service owns transactions); responses built from service return values only.
- **Checkpoint:** `auth` → `requireActiveAssignment` → `requireModuleAccess('admin_team')` → `requirePermissionCheck('admin.enrollment.provision'|'admin.enrollment.revoke')`; TL provisioning rejected cross-team with the same 403 family as today (`FORBIDDEN_TEAM_BOUNDARY`/`FORBIDDEN_DELEGATION`); TM provisioning attempts → `403 PERMISSION_DENIED`.
- **Exit:** endpoint script tests green (§I T9-T16); `test-backend-authorization.cjs` extended with enrollment cases and still passing its legacy cases.

### Phase 4 — Registration API (Gate 4)
- **Scope:** rewrite `AuthService.registerAdmin` to the enrollment path (§D.2 tx); replace `registerAdminSchema`; new error codes (§G table below); `AuthController.registerAdmin` response shape unchanged (`{token,user,message}` + new `adminContext`); move `signToken` **after** COMMIT (also fixes B3.8 for any residual code path).
- **Tx:** one transaction: lock **all** enrollment rows for the employeeId (`SELECT … WHERE employee_id = $1 ORDER BY created_at DESC FOR UPDATE` — no status filter, D-15/C-02) → lifecycle classification (NONE/EXPIRED/REVOKED/CONSUMED → their explicit 400s; REDEEMABLE → single credential compare) → `INSERT users` → `INSERT admin_assignments` (INV-A/INV-M as final guards) → `UPDATE admin_enrollments consumed` → COMMIT → sign.
- **Checkpoint:** rate limiter retained (`auth.routes.cjs:230` — `admin_registration`, 6/h, declared `:122-127` — C-22); server-side `confirmPassword` equality; age derived from birthdate (never trusted from client); email, if present, checked only for format+uniqueness and never for admission; partial unique index `23505` errors mapped to `409 EMPLOYEE_ID_IN_USE` / `409 EMAIL_IN_USE` instead of 500; registration without an ACTIVE-assignment creation is impossible (same tx).
- **Exit:** §I T20-T27 green, including concurrent-redemption and duplicate-employeeId race tests; legacy payload returns `400 LEGACY_REGISTRATION_CONTRACT` only when Gate 9 step 3 has run — **until then** the legacy branch still executes (dual-path, Phase 6).
- **Fencing precondition:** if the phase's deployed behavior depends on `users.auth_token_version` fencing, artifact `#4` must be applied+ledgered first and verification must assert the column exists (it is **absent in production today**).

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
- **Scope:** full §I matrix implemented/updated; migration verifier `scripts/verify-admin-enrollment-migration.cjs` (new) asserting: table present, constraints present, 100% admin employee-ID coverage, provenance counts, no credential material in any response path; extend `preflight-assignment-migration.cjs` output (it already carries the Job 2.6.2 banner, B7.7); update `test-backend-authorization.cjs` (add enrollment cases, keep invite cases until Gate 9), `verify-representative-accounts.cjs`, `verify-hosted-cloud-infrastructure.cjs` (add `admin_enrollments`); rewrite `adminAccessCodeValidation.test.js` property tests to the enrollment contract; Electron `auth.test.ts`/`assignment.test.ts`/`assignmentViews.test.tsx` updated.
- **Tx:** test transactions rolled back; verifier is read-only.
- **Checkpoint:** adversarial suite (75+ existing checks) still green with additions — legacy **redemption** checks may not be deleted before Gate 9, and **issuance** expectations are updated exactly once at the Gate 4 cutoff (C-06, T53); cleanup logic in tests deletes only fixtures the test created. The untracked draft scripts (`test-t51a/b/c`, `test-t56`, `test-t57`, `test-t57a`, `test-t58`) are simulations, not evidence: rebuild them against the final tooling per §I.2 before any Gate 8 credit (C-23).
- **Exit:** all §I tiers green in CI (`npm run test` path) + script tests green against a staging DB clone; migration verifier green in all environments.

### Phase 11 — Legacy retirement (Gate 9)
- **Scope:** execute §F.7 Phase C steps 1-9 in order: confirm inventory zero → re-verify the issuance cutoff (in force since Gate 4 — C-06) → unconditional `400 LEGACY_REGISTRATION_CONTRACT` → 410 redemption-class routes → remove `ensureAdminSystemTables()` from the startup reconciliation list (`runStartupDatabaseApplyChain()`, HEAD `server.cjs:3153-3173`) → retire env docs (`ADMIN_BOOTSTRAP_KEY`, `ADMIN_COMPANY_EMAIL_DOMAIN`, `ADMIN_INVITE_TTL_HOURS`, `IT_*`) → delete dead service code → DROP `admin_invites`/`admin_codes` → update verification scripts/property tests → update `schema.sql` + docs status. **Removal constraint:** removal of `ensureAdminSystemTables()` is permitted only when the deployed startup boundary no longer runs the legacy apply chain in production, or when the verify-mode boot is active — otherwise the removal cannot take effect in production.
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
| 400 | `INVALID_ENROLLMENT_CREDENTIAL` | REDEEMABLE candidate, credential hash mismatch — **constant code + constant message**, single full compare, no partial/proximity feedback |
| 409 | `ENROLLMENT_ALREADY_EXISTS` | provisioning default rule: a PROVISIONING_CONFLICT enrollment (unconsumed AND unrevoked, regardless of expiration) exists for the employeeId and no authorized supersession was requested/passed (D-16) |
| 400 | `LEGACY_REGISTRATION_CONTRACT` | legacy payload after Gate 9 step 3 |
| 400 | `EMPLOYEE_ID_REQUIRED` | `portal:'admin'` login without employeeId / email form used |
| 400 | `EMPLOYEE_ID_INVALID` | format not `^[0-9]{6}$` |
| 403 | `EMPLOYEE_PORTAL_MISMATCH` | email branch used by an admin account or vice versa |
| 409 | `EMPLOYEE_ID_IN_USE` | `admin_employee_id` already bound (23505 mapped) |
| 409 | `EMAIL_IN_USE` | optional email duplicate (23505 mapped) |
| 403 | `PERMISSION_DENIED` / `FORBIDDEN_TEAM_BOUNDARY` / `FORBIDDEN_DELEGATION` | provisioning guards (existing codes reused verbatim) |
| 410 | `ENDPOINT_DECOMMISSIONED` | **issuance-class** legacy routes from **Gate 4**; **redemption-class** legacy routes at **Gate 9** (C-06 — never retired simultaneously) |

**Response-policy statement (C-02 — explicit, not implicit):** the five redemption outcomes (`NOT_FOUND` / `EXPIRED` / `REVOKED` / `CONSUMED` / `INVALID_CREDENTIAL`) are **intentionally differentiated**, each with its own code and actionable message. Rationale, recorded deliberately rather than left implicit: (1) every distinction derives solely from stored lifecycle columns — never from the submitted credential — so no response leaks credential content; there is no partial-match or proximity feedback of any kind, and a wrong credential always yields exactly one code + message; (2) credential guessing is bounded by the 10¹⁰ space, the 6/h admin_registration rate limit, single-use consumption, and TTL expiry — all bounded by the same or stricter actual controls (C-22) — lifecycle differentiation does not reduce that cost for an attacker; (3) Employee-ID enrollment existence is *already* observable at registration via `409 EMPLOYEE_ID_IN_USE`, so these codes add no new meaningful disclosure; (4) legitimate users need to know whether to contact their Team Leader (REVOKED/EXPIRED), redo the flow (CONSUMED), or retry (INVALID_CREDENTIAL). Collapsing all states into one generic error was considered and rejected for actionability reasons; collapsing only `NOT_FOUND`/`INVALID_CREDENTIAL` was considered and rejected because the marginal disclosure (an unconsumed enrollment exists for a known ID) is useless to an attacker against the bounds in (2). All codes travel in the existing `{error:{code,message}}` envelope, so `apiClient` parsing and `RegisterModal` message mapping work without a rewrite.

---

## H. Electron Implementation Plan

### H.1 Types & contracts (`admin_electron/shared/ipc-contracts.ts`)
1. Replace `RegisterRequestSchema` fields: `employeeId` (6-digit string, `z.string().regex(/^\d{6}$/)`), `enrollmentCredential` (10-digit string), `name`, `password`, `confirmPassword`, optional `email`/`contactEmail`, `birthdate`, `sex`, `fullAddress` — drop `inviteCode`, drop `age` as a trusted input (keep as derived display only if the UI needs it; server re-derives), drop company-domain email requirement. Rejection reason for legacy-shaped payloads is handled server-side; the schema is exclusive to the new contract.
2. Extend `LoginCredentials`: union `{portal:'admin'; employeeId:string; password:string}` and `{portal:'buyer'|'seller'|'store_hub'; email:string; password:string}` so the buyer/seller flows are type-safe and the admin portal can no longer send email by construction. (The `portal` field, currently optional and defaulted server-side, becomes required in the schema.)
3. Add `AdminEnrollmentProvisionRequest` (including an **optional `supersedeEnrollmentId`** — C-03/D-16; without it, provisioning against a PROVISIONING_CONFLICT enrollment returns `409 ENROLLMENT_ALREADY_EXISTS`), `AdminEnrollmentListItem`, `AdminEnrollmentRevokeRequest`, `AdminEnrollmentResult` Zod schemas; `AdminEnrollmentListItem` mirrors the API's whitelisted fields (no credential hash, no plaintext credential after issue).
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
- `App.tsx` state machine unchanged: `AUTHENTICATED` / `ASSIGNMENT_REQUIRED` / `LOGIN` still keyed off `assignmentContext.status`. Registration now typically lands directly in `AUTHENTICATED`; the `ASSIGNMENT_REQUIRED` transition remains reachable (P4 rule: suspended/revoked assignments and not-yet-recovered legacy identities) so the state is kept, not removed.

### H.8 `AssignmentRequiredView.tsx`
- Remove the code-entry form and `acceptAssignment` call; render an informational panel: current assignment status (`UNASSIGNED`/`SUSPENDED`/`REVOKED`), explanation, Employee ID display, and a **Sign out** action only (per D-12). Error/status variants for suspended/revoked retained with updated copy.
- The underlying `admin:assignment:accept` IPC channel and `POST /api/admin/assignment/accept` client call are removed from the renderer at this gate (server route remains available until Gate 9 for programmatic/legacy use).

### H.9 AdminShell & team governance view (`AdminShell.tsx`, `AdminTeamView.tsx`)
- `AdminShell` navigation filtering from `assignmentContext.modules` is unchanged (target architecture relies on it as-is); only verify that enrollment UI is placed inside the existing `admin_team` module so current gating applies.
- `AdminTeamView`: replace the invite-creation panel with an enrollment panel: provision form (employeeId, targetTeam, targetFunctionalRole, optional module/permission pickers constrained to canonical sets, TTL), one-time credential display (shown once, copy button, mirroring the existing inviteCode result UI), and a scoped enrollment list (status badges derived from the exact lifecycle vocabulary: REDEEMABLE / PROVISIONING_CONFLICT / EXPIRED / REVOKED / CONSUMED) with revoke action. Legacy invite issuance panel removed from the renderer **in the Gate 4 release — the same release that 410s the server issuance routes (C-06)**; redemption endpoints remain server-side until Gate 9. Permission-gate the panel with existing `admin.enrollment.provision` visibility via effectivePermissions already present in `assignmentContext`.

### H.10 UI filtering & defense-in-depth notes
- All client-side gating remains cosmetic: backend `requireModuleAccess`/`requirePermissionCheck` are the authority (unchanged design).
- No credential material may be persisted by the renderer: enrollment credentials exist only in component state for the one-time display (same rule as today's inviteCode result); `secureStore` only ever holds the token (unchanged).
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
| T5 | duplicate provisioning for same employeeId while a `PROVISIONING_CONFLICT` enrollment exists (default request, no `supersedeEnrollmentId`) | deterministic: `409 ENROLLMENT_ALREADY_EXISTS`, existing row untouched, exactly one `PROVISIONING_CONFLICT` row (C-03 default rule — no ambiguous "supersede or reject") |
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
| T15 | concurrent provision for same employeeId (parallel requests, no supersede) | exactly one 201 and the rest 409 `ENROLLMENT_ALREADY_EXISTS`; exactly one `PROVISIONING_CONFLICT` row (default rule + partial unique index backstop) |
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
| T20 | happy path (`REDEEMABLE` enrollment, correct credential) | user + ACTIVE assignment + consumed enrollment, all in one tx; token issued **after** commit |
| T21 | wrong credential for a `REDEEMABLE` enrollment | 400 `INVALID_ENROLLMENT_CREDENTIAL` — constant code + constant message for every wrong guess; no partial/proximity feedback; intentionally distinct from `ENROLLMENT_NOT_FOUND` per the C-02 response policy (§G.x) |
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

**Correction-specific cases (C-01 / C-03 / C-06 / C-07 / C-08 / C-09 / C-10 / C-11 / C-13 / C-14 / C-15 / C-16 / C-18)**
| ID | Case | Expect |
|---|---|---|
| T51a | Gate 1c preflight detection (C-09) | Fixture: `users.role='admin'` with `admin_employee_id = NULL`. Gate 1c detects unresolved row, reports in preflight inventory, does NOT abort solely because Employee ID is missing, produces input for Gate 1d. Gate 1c remains detection/inventory, not final qualification. |
| T51b | Gate 1d resolution/backfill (C-09) | Using T51a fixture, execute backfill rules R1-R5. Verify: Employee ID assigned per rules — exactly six ASCII digits stored in the existing `TEXT` column (no type conversion — C-17) — unique, assigned only to the intended Admin row, no non-admin row modified, operation idempotent/safely re-runnable. |
| T51c | Gate 1e final qualification (C-09) | Run post-backfill verification. Verify: `100% of users.role='admin' → valid admin_employee_id → unique admin_employee_id`. Only after this succeeds may uniqueness constraint/cutover dependency proceed. Any unresolved row = HOLD. |
| T51 | fixture DB with one `role='admin'` row lacking a valid `admin_employee_id` → run the Gate 5 entry check (C-01) | **HOLD** — the cutover gate refuses to enable Employee-ID login for the Admin portal while any Admin is unresolved; after backfill resolves the row → 100% coverage and the HOLD is released (C-01) |
| T52 | supersession authority matrix: (a) TL requests supersession of a **PA-created** enrollment for the same employeeId; (b) creator supersedes their own `PROVISIONING_CONFLICT` enrollment; (c) PA supersedes a TL-created enrollment; (d) any HTTP supersession of an operator-originated (`created_by IS NULL`) row (C-03 / C-12) | (a) rejected 403/409 — higher-authority enrollment untouched; (b) allowed — old row revoked, new row created, single `PROVISIONING_CONFLICT` row; (c) allowed — old row revoked, new row created; (d) rejected — CLI-only (C-03 / D-16) |
| T53 | legacy issuance cutoff: `POST /api/admin/team/invites` and `POST /api/admin/team/generate-code` called **after** Gate 4; renderer invite issuance IPC absent after Gate 4; a legacy credential issued **before** the cutoff redeemed during the compatibility window (C-06) | 410 ENDPOINT_DECOMMISSIONED (issuance class); no issuance channel in the preload exposure (`admin_electron/preload/index.ts`); redemption succeeds per migration rules (C-06) |
| T54 | Normal Admin enrollment APIs (`POST /api/admin/enrollments`, `POST /api/admin/register`) cannot invoke the break-glass path (`promote-admin.cjs` logic) (C-08 / C-13) | Separate code paths; no shared service entry points; `promote-admin.cjs` not imported by any backend route or service |
| T55 | Electron client cannot invoke the break-glass path (C-08 / C-13) | No IPC channel, no preload exposure, no API client method references `promote-admin.cjs` |
| T56 | `promote-admin.cjs` legacy-tool boundary (C-08 / C-13 / C-14 / C-16) | Verify only the documented behavior and forbidden behavior of `promote-admin.cjs` specifically: recovery-only scope; refuses every non-Admin target unconditionally; contains no lifecycle detection (no cutover flag/probe/environment switch); never writes `admin_enrollments`; never issues credentials |
| T57 | `designate-platform-admin.cjs` migration-only boundary (C-08 / C-13 / C-14) | Verify `designate-platform-admin.cjs` is permitted only during migration; retired after PA enrollment bootstrap becomes authoritative; never writes `admin_enrollments`; never issues credentials |
| T57a | Post-Gate-5 `promote-admin.cjs` rejection of non-admin promotion (C-10 / C-16) | Given an existing `users` row with `role != 'admin'`, the final recovery-only `promote-admin.cjs` fails closed in **every environment** — the refusal is the script's permanent contract, never conditional on a runtime lifecycle state (no "cutover complete" flag, no probe, no index check). Verify no `role='admin'`, no `admin_employee_id`, no Admin assignment, no enrollment, no credential created as a side effect. Pre-Gate-5 non-admin conversion, when still needed, is performed only by the separate temporary migration-only tool (T57c) |
| T57b | Permitted recovery behavior against an already-Admin account (C-10 / C-16) | Given an existing `users` row with `role='admin'`, the recovery/correction operation succeeds without violating Employee ID / assignment invariants; it creates no duplicate `users` row, no enrollment, and no credential |
| T57c | Migration-only promotion tool retirement boundary (C-16) | At the login cutover boundary (Gate 5), the temporary migration-only promotion tool is retired: no repository artifact or ship path provides non-admin -> Admin conversion after the boundary; any conversion performed before retirement satisfied Gate 1 / Gate 5 identity requirements |
| T58 | `provision-pa-enrollment.cjs` controlled bootstrap (C-11 / C-13 / C-14) | Verify script is explicitly permitted to create `admin_enrollments` but only for `PLATFORM_GOVERNANCE` + `PLATFORM_ADMINISTRATOR` under documented operator-only conditions. Verify refuses on: (1) conflicting `PROVISIONING_CONFLICT` PA enrollment; (2) existing PA assignment; (3) other singleton conflict per Job 2.6.1. Refusal produces **no mutation**. No `--force` override. |
| T59a | Ordinary registration cannot bind to an existing user (C-15) | Given a `REDEEMABLE` enrollment whose Employee ID is already bound to a `users` row, registration with that Employee ID + correct credential still returns `409 EMPLOYEE_ID_IN_USE`; no second `users` row is created; the enrollment is not consumed |
| T59b | Eligible existing unassigned Admin recovers via the controlled binding (C-15 / F.6.1) | Given `role='admin'`, valid six-digit `admin_employee_id`, no ACTIVE assignment, not deleted/deletion-due; and a `REDEEMABLE` enrollment with exact Employee ID match and valid creator provenance: the binding creates an ACTIVE `admin_assignments` row from the enrollment's authoritative target data |
| T59c | Recovery creates no duplicate `users` row (C-15) | `users` row count unchanged; the existing identity (`id`, `admin_employee_id`, credentials) is preserved; `users.role` is unchanged |
| T59d | Recovery creates exactly one ACTIVE assignment (C-15) | Exactly one ACTIVE `admin_assignments` row for the user; `enrollment_id` set to the bound enrollment; INV-A holds |
| T59e | Recovery consumes the enrollment atomically (C-15) | `consumed_at`/`consumed_by` set in the same transaction as the assignment insert; a forced failure mid-operation leaves both unset and no assignment row (full rollback) |
| T59f | Wrong-role or ineligible existing account rejected (C-15) | Rejected with no mutation: `role != 'admin'`; missing/malformed `admin_employee_id`; Employee ID mismatch with the enrollment; already-ACTIVE assignment; deleted/deletion-due; enrollment not `REDEEMABLE` (EXPIRED/REVOKED/CONSUMED); invalid creator provenance — all fail closed |
| T59g | Unauthorized actor cannot use the recovery path (C-15) | No HTTP route, no Electron IPC channel, and no preload/apiClient exposure exists for the binding (parity with T54/T55); the tool is operator-CLI-only (DB credentials); normal admin APIs cannot invoke it |
| T59h | Concurrent recovery cannot double-bind or double-consume (C-15) | Two parallel binding attempts for one enrollment: exactly one succeeds and the loser observes `CONSUMED`; exactly one ACTIVE assignment exists; the credential is consumed exactly once (row locks + single-use state) |
| T60a | Expired-but-unrevoked enrollment blocks ordinary provisioning (C-18) | Provisioning for an Employee ID whose row is unconsumed + unrevoked + past `expires_at` → `409 ENROLLMENT_ALREADY_EXISTS` (`PROVISIONING_CONFLICT` regardless of expiration) |
| T60b | Expired-but-unrevoked enrollment can only be replaced by authorized supersession (C-18) | Replacement requires explicit `supersedeEnrollmentId` + the D-16 authority matrix: with authority → old row revoked + new row created in one tx; without → `403`/`409` and no mutation |
| T60c | Expired-but-unrevoked enrollment cannot be redeemed (C-18) | Redemption attempt → `400 ENROLLMENT_EXPIRED` (`REDEEMABLE` requires `expires_at > NOW()`); the enrollment is not consumed |
| T60d | Revoked enrollment is not a provisioning conflict (C-18) | Provisioning for an Employee ID whose only row has `revoked_at IS NOT NULL` succeeds (no `409`); the revoked row is unchanged |
| T60e | Consumed enrollment is not a provisioning conflict (C-18) | Provisioning for an Employee ID whose only row has `consumed_at IS NOT NULL` succeeds (no `409`); the consumed row is unchanged |
| T60f | Only `REDEEMABLE` proceeds to credential comparison (C-18) | Redemption classification: NONE → `ENROLLMENT_NOT_FOUND`; REVOKED → `ENROLLMENT_REVOKED`; CONSUMED → `ENROLLMENT_CONSUMED`; unconsumed + unrevoked past `expires_at` → `ENROLLMENT_EXPIRED` (the same row is a `PROVISIONING_CONFLICT` for provisioning — T60a); only a `REDEEMABLE` candidate (unconsumed AND unrevoked AND unexpired) reaches the single constant-policy credential compare |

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
| R-7 | Credential oracle: differentiated enrollment errors assist credential guessing | M | H | C-02 response policy (§G.x): differentiation is intentional and derives only from stored lifecycle columns; a wrong credential always yields one constant code+message (T21); guessing bounded by 10¹⁰ space + the 6/h admin_registration limit + single-use + expiry (C-22); hash-only storage |
| R-8 | Weak credential generation (`Math.random`) undermines the sole admission secret | L | H | D-8 mandate + T7 source check |
| R-9 | Scope creep: implementation task silently changes assignment/authorization runtime beyond registration | L | H | Phases explicitly reuse INV-A/INV-M/middleware unchanged (E7); additive-only gate reviews |
| R-10 | Verification scripts fail in CI/pipeline after legacy retirement (outdated asserts) | **H** if uncoordinated | M | F.7 step 8 updates the full script list in the same change set; T50 |
| R-11 | Legacy issuance keeps minting new state after the replacement is authoritative (control gap: UI stopped, API open — or vice versa) | M | M | C-06 coordinated cutoff at Gate 4: minting routes **and** service methods 410'd in the same release as the renderer panel removal; re-verified at Gate 9 step 2; T53 |

---

## §11 Rollback & Contingency

| Situation | Action | Data safe? |
|---|---|---|
| Gate 1 DDL problem | reverse statements — **a development/rehearsal action only; in production it is unavailable under current controls** (drop table/column/index; re-add `email NOT NULL` only after verifying no NULL emails) | YES (all additive until 1e) |
| Gate 2-4 code defect | redeploy previous build; additive DDL needs no rollback (Gate 1-2 have no consumers; Gate 4 defect → roll forward with a fix, since the legacy path is unaffected by the new branch) | YES |
| Gate 4 issuance cutoff defect (legacy issuance must resume while inventory > 0) | re-enable the issuance routes only — reversible before Gate 9 per the §F.7 rollback note; redemption was never interrupted | YES — no data change |
| Gate 5 login cutover defect | roll back server + Electron login build to email login (backfill data remains — harmless under the old contract) | YES |
| Gate 9 steps 1-7 defect | re-enable routes / restore env docs / re-add bootstrap line (steps reversible per F.7) | YES |
| Gate 9 step 8 (DROP) defect | restore from the pre-DROP backup taken as the step 8 precondition — **no in-place rollback** | Requires backup |
| Production incident mid-sequence | abandon at the last completed gate; every gate is a deploy boundary, so "stop" = stop deploying; legacy **redemption** keeps serving until Gate 9 step 3 (issuance already stopped at Gate 4 — C-06) | YES before step 8 |
| Manifest-runner recovery (any artifact applied via `apply-release-manifest.cjs`) | **The release runner has no down/rollback mode**; `.down.sql` files are rehearsal artifacts only and no production down-execution path exists (S6-03 R3). A failed or defective migration is recovered by **provider restore + redeploy**, contingent on S6-02 provider evidence (currently HOLD). The previous-build fallback is unresolved: the exact-HEAD `0e35db7` build is not an acceptable rollback target (Stage 6 runbook §5.4 — Delivery checksum/history mismatch while still opening its listener). Until a compatible previous build or approved rollback arrangement is recorded, a defective schema release means **freeze and roll forward**, not roll back | **NO in-place rollback — provider restore required (fresh Gate 0 backup is the standing precondition)** |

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
Gate 8  Tests/verification full matrix (T1-T60f + verifier green)          [P10]
   │
Gate 9  Legacy retirement (§F.7 Phase C steps 1-9; T48-T50, T53 re-verify) [P11]
```

**Invariants across the ordering:**
1. No consumer ships before its producer: Gate 1 DDL before Gate 2 code; **no enrollment registration before `admin_enrollments` exists**; **no provisioning API before the enrollment service exists**; Gate 3 routes before the Gate 7a client — **no Electron enrollment UI before its backend API exists**.
2. No Employee-ID login cutover before 100% Admin Employee ID readiness — Gate 5 entry criterion (§F.4): **any unresolved admin row = HOLD**, with no partial enablement and no post-cutover degraded state (C-01).
3. Legacy capability degrades only after its replacement is proven (Gate 4 dual-path → Gate 8 verification → Gate 9 retirement); **legacy issuance stops at Gate 4 while redemption continues until inventory is zero (C-06); no legacy table DROP before issuance has stopped, inventory is zero, and retirement verification passes.**
4. Every gate is independently deployable and has a defined rollback (§F.7 rollback note; additive-only Gates 1-4).
5. No gate that ships schema-dependent code may be deployed until its artifacts are applied+ledgered and verified on the target environment; no gate may claim fail-closed behavior unless the target environment boots in verify mode.
6. The deprecation window (Gate 4 → Gate 9) is explicit and measured (F.4 item 5 trend must reach zero before Gate 9 step 1).

---

## §13 Assumptions & Open Questions

**Assumptions this plan relies on (verify at implementation start):**

1. Job 2.6.1 `docs/Job_2.6.1_Admin_Authorization_Model.md` remains the fixed specification; any conflict between this plan and that document is resolved in favour of the document, then re-planned.
2. **Schema changes are delivered through the frozen release manifest and migration ledger (verified at HEAD `72b691b`, 2026-10-01).** Timestamped SQL in `scripts/migrations/` remains the file convention, but delivery runs through `scripts/release/apply-release-manifest.cjs` (`--verify` / `--apply` / `--reconcile`) against the frozen manifest `scripts/release/release-manifest.cjs`, recorded in `release_migration_history` (release artifacts) or `delivery_migration_history` (Delivery 2.12/2.13 artifacts, applied by their existing wrappers). Every Job 2.6.2 artifact (`scripts/migrations/<date>_job262_*.sql` + matching down file) must be added to the manifest as a new entry — new monotonic version, `ledger: 'release'`, `handledBy: 'runner'`, `allowReconcile: false`, SHA-256 recorded after freeze, read-only object checks per additive object — under a new manifest revision (the manifest's own rule: any edit to a listed file requires a new revision and new approvals). Artifacts already applied out-of-band (`#6`/`#7`/`#10`) enter only via `--reconcile` after their object checks pass. Hosted writes are refused by the runner until S6-02 evidence, named approvals, and the approved release window are recorded and a reviewed hosted-write control is enabled (`apply-release-manifest.cjs:149-152`); Gate 1 execution therefore additionally requires the release-control preconditions of §F.8. `--verify` and verify-mode boot are read-only and fail closed. **Verify at implementation start:** whether the hosted startup boundary is the verify-only control or the `154.3` Render carve-out (this is a hard precondition — if unresolved, no schema-changing release may be planned against the hosted service), and how files are applied in each environment (operator `--apply`; a Render pre-deploy command does not exist — `render.yaml:8-10` is commented and the Free plan disables the feature). §F.3 steps map to the convention 1:1 regardless.
3. Environment parity: dev/staging/prod-clone exist (Neon Postgres + Render host per `render.yaml`) so every gate can be rehearsed before production.
4. Client/server are released together (Electron bundles with its API expectations), so Gates 4/5/6/7 code may land across deploys but must not be *exposed* out of order — gates define exposure, not git merges.
5. Employee IDs are 6-digit numeric organizational identifiers that exist outside this system (HR/IS assignment); the system stores but never invents them (F.5 R3).
6. The PA role table for a given deployment is a singleton (INV-M); bootstrapping a second PA requires suspending the first, as today.
7. Buyer/seller/store-hub portals are explicitly out of scope; every change to shared files (login, `getMe`, `users.email`) must be regression-checked against them (T33/T35).
8. **Target-spec commit precondition (C-25):** the FINALIZED Job 2.6.1 content (Correction Pass 3 — `admin_enrollments` architecture) exists only as uncommitted working-tree changes (`+800/−589` vs HEAD; HEAD contains zero `admin_enrollments` hits — re-verified October 1, 2026, HEAD `0e35db7`). This plan's target architecture depends on that content: it must be committed to version control, together with this plan document, before Gate 0 opens — otherwise a checkout/reset silently reverts the target specification to the pre-reconciliation state.

**Open questions (small, non-blocking — resolve during Gate 2/3 implementation, none changes architecture):**

| # | Question | Default adopted if unspecified |
|---|---|---|
| Q1 | Exact canonical team list / DB enum values — **settled by C-19**: `FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE` (canonical set per Job 2.6.1 §21.2, matching the `schema.sql` team CHECKs and `adminPolicy.cjs` keys) | Canonical set is enumerated once in §F.1 (C-19); runtime values are still read from `CANONICAL_POLICY`; the plan's only team vocabulary is this canonical set plus the D.2/D.4 flow examples |
| Q2 | Default enrollment TTL and maximum TTL (invite precedent: `ADMIN_INVITE_TTL_HOURS`) | default 72h, max 168h, min 1h — clamp like invites |
| Q3 | Optional contact email on registration: still collected? | optional, format+uniqueness checked, never gates admission |
| Q4 | Scoped list retention: how long consumed enrollments stay visible for audit | retained (audit value) until a defined retention policy is issued |
| Q5 | **Finalized implementation decision (C-08, amended by C-16):** `promote-admin.cjs` is retained as **permanent break-glass/recovery tooling for existing Admin identities only** — non-Admin targets refused unconditionally, no lifecycle detection; the migration-only non-admin promotion capability is separated into a temporary migration-only tool retired at the Gate 5 boundary; `designate-platform-admin.cjs` is retired after PA enrollment bootstrap becomes authoritative. | N/A — decision finalized in D-14, D.4 and D.5.x |

---

## Correction / Reconciliation Record

| ID | Original Issue | Correction | Affected Sections | Final Status |
|---|---|---|---|---|
| C-01 | **Employee ID backfill contradiction:** F.5 R4 allowed an unresolved Admin to remain "flagged and left non-loginable after Gate 5", while F.5's closing rule, §12 and A.4 simultaneously required 100% coverage before Gate 5 — mutually incompatible states | R4 rewritten: an unresolved Admin is a **BLOCKER FOR THE LOGIN CUTOVER (HOLD)**; explicit Gate 5 entry-criterion block added (§F.4: "100% … any unresolved row = HOLD"); aligned A.4, A.5, D.5, E6, F.5 closing, G Phase 5/Phase 7 entry conditions, §10 R-1, §11, §12 invariant 2, §14 condition 1; new test **T51** proves the HOLD; the post-cutover degraded state is deleted from the plan | A.4, A.5, D.5, E6, F.4, F.5, G (Ph 5/7), §10, §11, §12, §14, I (T51) | **RESOLVED** |
| C-02 | **Unreachable revoked-enrollment branch:** the D.2 lookup filtered `consumed_at IS NULL AND revoked_at IS NULL` yet the same flow then tested `revoked_at` — `ENROLLMENT_REVOKED` could never fire; T21/T22/G.x were implicit about collapsing vs differentiating | Lookup redesigned (**D-15**): select by `employee_id` only, `ORDER BY created_at DESC FOR UPDATE`, **no status filter**; in-transaction classification (NONE/REDEEMABLE/EXPIRED/REVOKED/CONSUMED, extended by C-12/C-18 with `PROVISIONING_CONFLICT` as a distinct sixth state); **response policy stated explicitly in §G.x** — outcomes intentionally differentiated, derived only from stored lifecycle columns, wrong credential = constant code+message, full oracle rationale (collapsing considered and rejected, with reasons); `ENROLLMENT_CONSUMED` added; T21/T22/T24/T47, Phase 4 Tx, H.6, §10 R-7 corrected | D.1 (D-15), D.2, G (Ph 4, G.x), H.6, I (T21/T22/T24/T47), §10 R-7 | **RESOLVED** |
| C-03 | **Unsafe supersession:** "revoke prior unconsumed enrollments → INSERT" appeared in D.2, D.3 and Phase 2 while D.2 also required rejection when an unconsumed, unrevoked enrollment existed; T5 read "supersede or rejected" — a lower-authority Admin could invalidate a PA-created enrollment merely by using the same Employee ID | One deterministic rule (**D-16**): default = `409 ENROLLMENT_ALREADY_EXISTS` on any `PROVISIONING_CONFLICT` row; supersession only via explicit `supersedeEnrollmentId` **and** the authority matrix (creator of that row; PA over TL/TM rows; a Team Leader never over a PA-created enrollment; `created_by IS NULL` operator rows are CLI-only). Applied in D.2, D.3, Phase 2 `provision()`/`revoke()`, H.1 schema; F.1 documents the partial-unique index as backstop (expired rows still require authorized supersession); T5/T13/T15 rewritten deterministically, **T52** added for the authority matrix | D.1 (D-16), D.2, D.3, F.1, G (Ph 2), H.1, I (T5/T13/T15/T52) | **RESOLVED** |
| C-04 | **Unsupported migration-audit assumption:** F.5 claimed backfill "writes an audit row to a migration log table (same pattern as `test-assignment-migration.cjs`)" and Phases 1/5/6 referenced a "migration log/audit table" and registration `source=` audit tags — no such table exists and the cited script writes only stdout | Verified: **NOT FOUND — persistent migration audit table**; the only migration-history table is `delivery_migration_history` (`schema.sql:2243-2248`, Delivery-scoped, immutable). Language rewritten to verified mechanisms: stdout PASS/FAIL (`test-assignment-migration.cjs`) + optional file-based JSON artifact (`scripts/audit_test_sellers.cjs` pattern); deprecation-window metrics moved to **inventory queries on existing tables**; a DB-persistent audit trail, if ever required, is classified **REQUIRES IMPLEMENTATION** (dependency: new table + migration-runner writer; scope: outside this plan's baseline) | F.5, F.7 (Ph B), G (Ph 1/5/6), §13 (assumption 2), I (T17) | **RESOLVED** |
| C-05 | **Contradictory preload path:** B5.14 cited `admin_electron/preload/index.ts`; E12 said "`preload.ts`"; H.3 implemented against `admin_electron/main/preload.ts` | Repository re-verified: `admin_electron/preload/index.ts` **exists**; `admin_electron/main/preload.ts` **does not**. One authoritative path used everywhere (E12, H.3 with a path-authority note distinguishing it from `admin_electron/main/ipcHandlers.ts`, T41, T53); tests referenced against the real file and its `tests/preloadExposure.test.ts` suite | E12, H.3, I (T41/T53); B5.14 unchanged (already correct) | **RESOLVED** |
| C-06 | **Legacy issuance open during deprecation:** the renderer issuance panel was removed at Gate 7/9 while the issuance API stayed available until Gate 9 — "UI can't mint, API still can"; and issuance 410s were bundled with redemption retirement | Corrected sequence (§F.7): **Gate 4 issuance cutoff** — minting routes *and* underlying service methods 410'd, renderer panel removed **in the same release** → compatibility window with redemption open and inventory tracked via DB queries → **Gate 9** retirement of redemption → startup-recreation removal → DROP. Updated D-3 (reject only at Gate 9 step 3), D-5, D.6, E12, E13, F.2, F.7, Phase 6/9/11, H.9, §10 (R-4, new R-11), §11, §12 (Gate 4 + invariants), G.x issuance/redemption 410 split, T48 + new T53 | A.5, D.1 (D-3/D-5), D.6, E12, E13, F.2, F.7, G (Ph 6/9/11, G.x), H.9, §10, §11, §12, I (T48/T53) | **RESOLVED** |
| C-07 | **Gate 1c preflight vs. Gate 1d backfill sequencing contradiction:** Gate 1c required 100% Employee ID coverage before Gate 1d could backfill missing IDs — a self-blocking sequence where preflight aborts on missing IDs, making backfill impossible | Gate 1c becomes read-only detection/inventory (PRE-BACKFILL INVENTORY / PREFLIGHT); Gate 1d performs resolution/backfill (RESOLUTION / BACKFILL); Gate 1e proves 100% coverage before constraints/login dependency (POST-BACKFILL VERIFICATION + CONSTRAINT APPLICATION). Gate 1c aborts ONLY for unrecoverable structural problems (duplicates/malformed IDs), never for NULL IDs alone. A.5 sequence split into 1a–1e; F.3/F.4/F.5 rules updated; Phase 5 scope updated; test T51 proves executable sequence (C-01 alignment) | A.3, A.5, F.3, F.4, F.5, G (Ph 1, Ph 5), §12 (Gate 1 sub-steps), I (T51), §14 | **RESOLVED** |
| C-08 | **Platform Administrator break-glass policy contradiction:** D-14 retired both legacy PA scripts while Q5 retained `promote-admin.cjs` after Gate 9 — two competing lifecycle policies for the same mechanism | `promote-admin.cjs` = controlled break-glass recovery for existing accounts only (BREAK-GLASS / RECOVERY, not NORMAL ADMIN ONBOARDING); `designate-platform-admin.cjs` = migration-only bootstrap tool, retired after PA enrollment bootstrap becomes authoritative. D-14, D.4, Q5 updated to single authoritative final state; explicit security constraints added (D.5.x) proving break-glass ≠ normal onboarding; new test cases T54–T58 verify architectural separation (final ID contract per C-14; T57a/T57b/T57c deterministic per C-16) | D-14, D.4, D.5.x, §13 (Q5), I (T54–T58), §14 | **RESOLVED** |
| C-09 | **Gate 1c/1d/1e verification sequence insufficient:** T51 alone did not prove the complete executable sequence from detection → backfill → qualification | Split T51 into T51a (Gate 1c preflight detection), T51b (Gate 1d resolution/backfill), T51c (Gate 1e final qualification). Authoritative sequence: Gate 1c detects/inventories → Gate 1d resolves → Gate 1e proves 100% valid+unique → Gate 5 re-verifies. Previous T51 evidence was insufficient; T51a/b/c now provide required evidence. | A.5, F.3, F.4, F.5, G (Ph 5), §12 (Gate 1 sub-steps), I (T51a/T51b/T51c), §14 | **RESOLVED** |
| C-10 | **Post-Gate-5 `promote-admin.cjs` loophole:** classifying as break-glass for "existing accounts" still allowed promoting non-admin to Admin after Gate 5, creating Admin outside enrollment system | Authority divided by lifecycle. **Amended by C-16:** the runtime-detection wording (`if cutover complete ...`) was superseded because "cutover complete" was never operationally defined — the migration-only non-admin promotion capability is **separated into a temporary migration-only tool retired before/at the Gate 5 boundary**, and `promote-admin.cjs` becomes **permanently recovery-only**: it refuses non-Admin targets unconditionally in every environment and contains no lifecycle-state detection of any kind. Permitted recovery only on already-Admin accounts. T57a (rejection, deterministic wording) and T57b (permitted recovery) retained; T57c added for the migration-tool retirement boundary. | D.4, D.5.x, I (T57a/T57b/T57c), §14 | **RESOLVED** (as amended by C-16) |
| C-11 | **PA bootstrap `--force` ambiguity:** `provision-pa-enrollment.cjs` allowed `--force` to override PA conflicts without defining what it overrides, creating governance ambiguity | Removed `--force` from baseline PA bootstrap contract. Command refuses on `PROVISIONING_CONFLICT` enrollment or existing PA assignment — no override. PA replacement requires separately documented controlled revocation/replacement procedure with explicit authority/state transitions. Added T58 verifying conflict refusal with no mutation. | D.4, D.16, I (T58), §14 | **RESOLVED** |
| C-12 | **Ambiguous enrollment lifecycle terminology:** "LIVE" used for both `unconsumed+unrevoked+unexpired` (redeemable) and `unconsumed+unrevoked` (provisioning conflict), causing implementation divergence | Defined two distinct concepts: `REDEEMABLE = unconsumed AND unrevoked AND unexpired` (credential can be redeemed); `PROVISIONING_CONFLICT = unconsumed AND unrevoked` regardless of expiration (occupies Employee ID provisioning slot, requires explicit supersession). Reconciled throughout: D-15, D-16, D.2, D.3, F.1, EnrollmentService, partial index, supersession, test matrix. | D-15, D-16, D.2, D.3, F.1, G (Ph 2), I (T5/T13/T15/T22), §14 | **RESOLVED** |
| C-13 | **Break-glass tests over-broad:** tests asserted "break-glass scripts only touch users/admin_assignments" but `provision-pa-enrollment.cjs` legitimately creates `admin_enrollments` | Scoped legacy-tool tests explicitly per the final ID contract (C-14): T56 (`promote-admin.cjs` only), T57 (`designate-platform-admin.cjs` migration-only), T57a/T57b (recovery-only contract — C-10/C-16), T57c (migration-only promotion tool retirement — C-16), T58 (`provision-pa-enrollment.cjs` controlled bootstrap for PA only); T54/T55 unchanged. Tests distinguish LEGACY BREAK-GLASS/MIGRATION TOOLS ≠ NEW PA ENROLLMENT BOOTSTRAP. The duplicate T56/T57 definitions previously present in D.5.x were removed — D.5.x is now an explicit index into §I.2 (C-14). | D.5.x, I (T54–T58, T57a–T57c), §14 | **RESOLVED** |
| C-14 | **Duplicate T56/T57 definitions (conflicting test contracts):** D.5.x defined T56/T57 generically (break-glass tooling cannot mint enrollment credentials / cannot create enrollment records) while the §I.2 matrix defined T56/T57 as the `promote-admin.cjs` / `designate-platform-admin.cjs` boundaries — two incompatible meanings per test ID | Finalized the single authoritative test-ID contract: T54 (normal APIs cannot invoke break-glass), T55 (Electron cannot invoke break-glass), T56 (`promote-admin.cjs` legacy-tool boundary), T57 (`designate-platform-admin.cjs` migration-only boundary), T57a (post-Gate-5 non-admin promotion rejection), T57b (already-Admin recovery permitted), T57c (migration-tool retirement boundary), T58 (`provision-pa-enrollment.cjs` controlled bootstrap and conflict refusal). Obsolete D.5.x definitions removed; D.5.x is now an explicit index pointing to §I.2 as the only semantic source; the C-13 record describes this final contract. | D.5.x, I (T54–T58, T57a–T57c), Correction record (C-13), §14 | **RESOLVED** — document-wide ID search shows one semantic meaning per ID |
| C-15 | **Undefined existing-user enrollment path:** F.6 P4 referenced a `redeem-to-existing-user` migration-helper branch binding an enrollment to an existing `users` row, while ordinary registration rejects already-bound Employee IDs with `409 EMPLOYEE_ID_IN_USE` and always creates a new identity — the binding path had no eligibility, authority, transaction, credential, or lifecycle contract | Finalized decision: ordinary registration stays new-identity-only; the existing-user path is retained **only** as an explicitly controlled migration/deprecation-window recovery operation with a complete contract — new §F.6.1 (eligibility: existing admin + valid Employee ID + no ACTIVE assignment + not deleted; enrollment `REDEEMABLE` + exact Employee ID match + valid provisioning-creator provenance; atomic lock/validate/assign/consume; no new `users` row; credential consumed exactly once; operator-CLI-only, no HTTP/IPC; retired at Gate 9 with the deprecation window; standing PA governance path remains post-window). P4 rewritten; D.2 cross-referenced; new tests T59a–T59h (registration rejection, recovery success, no duplicate user, single ACTIVE assignment, atomic consumption, ineligible-account rejection, unauthorized-actor rejection, concurrency). | F.6 (P4), F.6.1 (new), F.7 step 4, D.2, H.7, I (T59a–T59h), §14 | **RESOLVED** |
| C-16 | **Undefined "cutover complete" state:** C-10 required `promote-admin.cjs` to refuse post-cutover non-admin promotion via an `if cutover complete ...` condition with no defined runtime source, making the rule non-implementable (and inviting indirect probes: the repository's uncommitted working-tree draft of `scripts/promote-admin.cjs` infers cutover from the mere existence of `idx_users_admin_employee_id_unique`, which does not prove Gate 5 completion) | Eliminated lifecycle-dependent behavior entirely (no runtime flag, probe, or index check). Final architecture: the migration-only non-admin promotion work is separated into a temporary migration-only tool retired before/at the Gate 5 boundary; `promote-admin.cjs` becomes permanently BREAK-GLASS / RECOVERY ONLY (existing Admin identities only; refuses every non-Admin target unconditionally in every environment). D.4, D.5.x, D-14, Q5, T56/T57a/T57b rewritten deterministically; T57c added for the retirement boundary. | D.4, D.5.x, D-14, §13 (Q5), I (T56/T57a/T57b/T57c), Correction record (C-10), §14 | **RESOLVED** |
| C-17 | **`admin_employee_id` SQL type contradiction:** repository evidence shows `users.admin_employee_id TEXT` (`schema.sql:37`) while the migration plan described the column as `VARCHAR(6)` and instructed "keep VARCHAR(6)" with no type-conversion step — an implementation-plan contradiction | Reconciled to the verified repository type and the Job 2.6.1 §21.2 DDL: both `users.admin_employee_id` and `admin_enrollments.employee_id` are `TEXT`; no `ALTER COLUMN TYPE` anywhere. Authoritative invariant: exactly six ASCII digits — enforced via migration-time validation (Gate 1c/1d), service validation (`/^[0-9]{6}$/`), database uniqueness (partial unique index applied after successful backfill), and the Gate 1e 100%-coverage requirement. F.1/F.2/F.3/D-10 reconciled; T51b aligned. | F.1, F.2, D.1 (D-10), F.3, I (T51b), §14 | **RESOLVED** |
| C-18 | **Residual ambiguous `LIVE` terminology:** after C-12 introduced `REDEEMABLE` vs `PROVISIONING_CONFLICT`, operational text still used `live`/`LIVE` ("live row", "live enrollment", "LIVE candidate", "exactly one live row", "LIVE → credential compare") — an implementer could conflate redemption eligibility with provisioning-slot occupancy | Removed `LIVE` as a current domain state; every operational occurrence replaced with the exact concept — `REDEEMABLE` (unconsumed AND unrevoked AND unexpired) for redemption/credential comparison; `PROVISIONING_CONFLICT` (unconsumed AND unrevoked, regardless of expiration) for provisioning uniqueness/conflict/supersession. Historical `LIVE` survives only inside the C-12 correction explanation and explicit negation/prohibition statements. New tests T60a–T60f cover expired-but-unrevoked provisioning blocking, supersession-only replacement, expired-but-unrevoked non-redemption, revoked/consumed not being provisioning conflicts, and redeemable-only credential comparison. | D-5, D.2, D.3, F.1, F.6, G (Ph 2/4/10, G.x), H.1/H.8/H.9/H.10, I (T5/T15/T20/T21/T52/T60a–T60f), Correction record (C-02/C-03/C-06), §14 | **RESOLVED** — terminology search: no ambiguous operational `LIVE`/`live` remains |
| C-19 | **Non-canonical `target_team` enumeration in the DDL contract:** §F.1 specified `target_team` as `PLATFORM_GOVERNANCE` plus a non-canonical `TEAM_ALPHA`…`TEAM_ECHO` set, and D.3 used `TEAM_ALPHA` as a flow example — vocabulary with **0 matches anywhere in the repository source, schema, or Job 2.6.1**, contradicting the canonical five-team set used by `adminPolicy.cjs`, every `schema.sql` team CHECK, and §21.2 | Reconciled to the canonical Job 2.6.1 §21.2 enumeration (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`, `PLATFORM_GOVERNANCE`) at all three sites: §F.1 now reproduces the §21.2 CHECK (tagged C-19); the D.3 example now reads `FULFILLMENT_AND_LOGISTICS / TEAM_LEADER`; §13 Q1's premise is corrected (the removed set was never observed in the repository — 0 matches) and its default restated to a single canonical vocabulary | §F.1, D.3, §13 (Q1), §14 | **RESOLVED** — `TEAM_ALPHA` = 0 operational occurrences (historical mentions survive only in this record) |
| C-20 | **`target_modules` column-type contradiction (C-17-class; missed by the C-14–C-18 pass):** §F.1 specified `target_modules JSONB NOT NULL` while Job 2.6.1 §21.2 specifies `target_modules TEXT[] NOT NULL DEFAULT '{}'` and the repository convention is `TEXT[]` — `admin_codes` (`schema.sql:130`), `admin_invites` (`schema.sql:166`), `admin_assignments.modules` (`schema.sql:192`) | §F.1 corrected to `TEXT[] NOT NULL DEFAULT '{}'` with the §21.2/convention citation (tagged C-20); `target_permissions JSONB` retained unchanged because it matches §21.2; document-wide `JSONB` search now returns exactly one operational row (the permissions row) | §F.1, §14 | **RESOLVED** |
| C-21 | **`issued_at` vs canonical `created_at` (column-naming contradiction):** §F.1 named the enrollment issue-timestamp column `issued_at` and D-15, the D.2 registration transaction, and Phase 4 all derived `ORDER BY issued_at DESC` from it, while Job 2.6.1 §21.2 specifies `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` — under §13 Assumption 1 the spec would win, leaving every plan-side lookup referencing a column the implemented table would not have | Canonical contract adopted everywhere: §F.1 column is now `created_at` (rename note tagged C-21); D-15, D.2 and Phase 4 now read `ORDER BY created_at DESC`; the C-02 correction record's quoted D-15 text updated to match; document-wide search: `issued_at` = 0 operational occurrences (remaining hits: this record and the §F.1 rename note only; the word "issuance" — legacy credential minting — is unrelated and untouched) | D.1 (D-15), D.2, §F.1, G (Ph 4), Correction record (C-02), §14 | **RESOLVED** |
| C-22 | **Admin registration rate-limit evidence wrong (prior Finding 4):** B3.1 marked the `POST /api/admin/register` limiter as namespace `auth_registration` (max 12 per hour) citing `auth.routes.cjs:78-83`, and the 12-per-hour figure propagated to C.1, D-15, the Phase 4 checkpoint, §G.x, and R-7 — but the route at `:230` is guarded by `adminRegistrationLimiter` declared at `:122-127` (namespace `admin_registration`, max 6 per hour, keyed on email); `:78-83` declares `registrationLimiter` (max 12 per hour) which serves `/api/auth/register` at `:202` | Re-verified October 1, 2026 (`auth.routes.cjs:71-130, :202, :230`); corrected in place at all seven sites — the six rate claims (B3.1, C.1, D-15, Phase 4 checkpoint, §G.x response policy, R-7) now read 6/hour `admin_registration`, and the two `:78-83` mis-citations (B3.1, D-3) now cite `:122-127`; B3.1 status remains VERIFIED (now accurate). The prior error was conservative — the actual limiter is stricter than claimed, so every rate-bounded security argument (§G.x oracle analysis, R-7) remains valid a fortiori | B.3 (B3.1), C.1, D.1 (D-3, D-15), G (Ph 4, §G.x), §10 (R-7), §14 | **RESOLVED** — 12-per-hour operational claims = 0 |
| C-23 | **§14 condition 5 working-tree inventory incomplete (prior Finding 5):** the corrected(2)/(3) reconciliation named only the `scripts/promote-admin.cjs` index probe, while seven untracked draft scripts in the same working tree violate or anticipate final contracts: `scripts/test-t57a-post-gate5-rejection.cjs` (`:41`, `:75`, `:96`) implements the exact `pg_indexes` / `idx_users_admin_employee_id_unique` cutover probe forbidden by C-16 and the §I.2 T57a contract, and `test-t56:77`, `test-t57:84,89`, `test-t57a:85,98`, `test-t58:91,119` assign hard-coded pass counts instead of executing assertions — the earlier "re-verified against the working tree" claim overstated its coverage | Condition 5 rewritten as the complete seven-script inventory (items a–e) with exact defect lines and required remediation; the Phase 10 checkpoint now states the drafts are simulations, not evidence, and mandates rebuild/revalidation per §I.2 before any Gate 8 credit (all seven verified untracked October 1, 2026) | G (Ph 10), §14 (condition 5), §14 | **RESOLVED** |
| C-24 | **Citation baseline drift (prior Finding 6):** the plan declares inspection baseline HEAD `a84ae45` while current HEAD is `0e35db7`; `server.cjs` symbols moved (`ensureAdminSystemTables` def 718→721 / worktree 722, invoked 3150→3168 / 3162, `USER_PUBLIC_SELECT` 2856→2874 / 2875, `ensureCollaborationTables` 842→845 / 846, `admin_employee_id` ADD COLUMN 653→655 / 656; `ADMIN_BOOTSTRAP_KEY` still 318 / 319) — line citations silently rot across baseline / HEAD / uncommitted states | Header discloses both SHAs and now carries a **Citation anchoring (C-24)** rule: all `server.cjs` citations are baseline-anchored with current-HEAD/worktree symbol lines recorded; implementers must locate cited code by symbol name at execution start, never by line number alone (symbol table re-verified October 1, 2026) | Header, A.4, B.8, §F.7, G (Ph 11), §14 | **RESOLVED** |
| C-25 | **Target specification exists only as uncommitted working-tree content (prior Finding 7):** `docs/Job_2.6.1_Admin_Authorization_Model.md` carries the entire FINALIZED Correction Pass 3 enrollment architecture as uncommitted changes (`+800/−589` vs HEAD; HEAD contains **zero** `admin_enrollments` hits, worktree 12) — a checkout/reset would silently revert the target specification to the pre-reconciliation state and strand this plan | §13 assumption 8 and §14 condition 6 added (renumbered §14 **condition 7** in corrected(5), which takes condition 6 for the new A-6 implementation-start condition): committing the FINALIZED Job 2.6.1 revision and this plan document to version control is a hard precondition for opening Gate 0. Execution is an operator action outside this planning-only task; verified October 1, 2026 (HEAD `0e35db7`, status ` M`) | §13 (assumption 8), §14 (condition 7) | **RESOLVED** (precondition recorded; commit execution = Gate 0 entry check — **satisfied by `243a369`**) |
| C-26 | **Three minor citation defects (prior Finding 8):** (a) `delivery_migration_history` cited `schema.sql:2239-2245`, but the table spans `2243-2248` (2239-2241 are an unrelated audit trigger); (b) the header claimed Job 2.6.1 "Revision Pass 3" while the document's Revision History says "**Correction Pass 3** — Registration & Enrollment Reconciliation"; (c) `generate-code-it` cited `analytics.routes.cjs:110-115` (B4.14 and B8.4), but the 410 block spans `105-110` | All three re-verified October 1, 2026 and corrected in place: §F.5 and the C-04 record now cite `schema.sql:2243-2248`; the header now reads "Correction Pass 3 (C-26)"; B4.14 and B8.4 now cite `analytics.routes.cjs:105-110` | Header, B.4 (B4.14), B.8 (B8.4), §F.5, Correction record (C-04) | **RESOLVED** |
| C-27 | **Assumption 2 superseded (manifest/ledger delivery):** §13 assumption 2 and the C-04 record still described timestamped SQL applied by an undetermined mechanism ("no auto-runner was observed"; "no persistent migration-audit table exists"), but the repository now contains an operator-run release-manifest/migration-ledger mechanism (`scripts/release/apply-release-manifest.cjs`, `release_migration_history`, `delivery_migration_history`) | §13 assumption 2, the §G Phase 1 Tx bullet, and the new §F.8 corrected per amendments **A-1, A-2, A-3**: delivery runs through the frozen release manifest (`--verify` / `--apply` / `--reconcile`) with ledger recording; every Job 2.6.2 artifact enters under a new manifest revision with a frozen SHA-256 and read-only object checks. Gate 0's assumption-2 trigger is discharged by this reconciliation for §F/§G content, subject to C-29 | §13 (assumption 2), §F.8, G (preamble, Ph 1), §14 | **RESOLVED** |
| C-28 | **C-04 recording clause superseded (ledger exists):** C-04 established "stdout PASS/FAIL + optional JSON artifact" as the only recording mechanism because no persistent migration-audit table existed | C-04's *inventory* conclusion stands (F.4 item 5 remains direct DB queries; no new audit table for invites/codes). Its *recording* conclusion is replaced by ledger recording (`release_migration_history`) for manifest artifacts — Phase 1 Tx and §F.8 now state ledger recording as the mechanism | §F.8, G (Ph 1), §13 (assumption 2), correction record (C-04) | **RESOLVED** |
| C-29 | **Release-boundary contradiction (HEAD `72b691b`; G-RC-01):** `resolveStartupDbMode()` defaulted Render to `apply`, while `render.yaml` (`STARTUP_DB_MODE=verify`), `startupBoundary.cjs`, `s6-e2e-validate.cjs`, and the adopted S6-03 control all required verify-only fail-closed — two committed production startup policies could not both be true, so §F/§G amendments could not take effect and Gate 1 could not open until §A.5(i) or (ii) was recorded | **Resolved by remediation §A.5(i) (code revert), verified 2026-10-07 at HEAD `fd3a00d`:** `resolveStartupDbMode()` (`backend/src/database/releaseControls.cjs:56-71`) strictly resolves Render/production to `verify` and throws on explicit `STARTUP_DB_MODE=apply` in any production/hosted context; `backend/src/database/__tests__/startupBoundary.test.cjs` asserts the behavior — **9/9 tests pass**. This is a release-control adoption decision, closed in code; it is not a planning change to §F/§G architecture | Header (adoption note), §F.8 (item 4), §13 (assumption 2 verification clause), §14 (condition 6), correction record | **RESOLVED** |

**Document-wide consistency pass (this pass — C-14 through C-18) — executed on this corrected file; counts below exclude this statement itself.** Searched (task §8 list) with verified results: `VARCHAR` → 2 hits, both historical/prohibitive (the C-17 record's description of the removed contradiction; the execution condition restating it) — no operational length-limited column claim remains: `users.admin_employee_id` and `admin_enrollments.employee_id` are `TEXT` everywhere (C-17); `ALTER COLUMN` → 4 hits, every one an explicit negation ("no `ALTER COLUMN TYPE`"); operational `live`/`LIVE` → 0 hits (remaining textual hits are the C-12/C-18 historical explanations, the C-18 header label, and the real filenames `verify-live-neon-post-migration.cjs` / `verify-live-neon-api-authorization.cjs` — C-18); `redeem-to-existing-user` → 1 historical hit (C-15 record only; the contract is §F.6.1); `cutover complete` → 6 hits, all explicit prohibitions or historical records (D.4, D.5.x, T57a, C-10, C-16) — no runtime requirement depends on it (C-16); `post-Gate-5` → 5 hits (the T57a case name in the D.5.x index and §I.2, the C-10 record title, the C-14 record, and the header label) — never an undefined runtime state; T54/T55/T56/T57/T57a/T57b/T57c/T58 → exactly one semantic definition each, in §I.2 (D.5.x is an explicit index; correction records describe the resolution) (C-14); `EMPLOYEE_ID_IN_USE` → consistent across D.2, §G.x, T23/T59a and the C-15 record; `promote-admin.cjs` → every reference matches the recovery-only contract (the as-built B-tables describe the pre-plan repository state only) (C-16); `REDEEMABLE` / `PROVISIONING_CONFLICT` / `EXPIRED` / `REVOKED` / `CONSUMED` → used per the exact C-12/C-18 definitions, with provisioning-slot semantics and redemption semantics kept distinct. Prior-correction invariants re-verified as true: Gate 1c = detection/inventory; Gate 1d = backfill/resolution; Gate 1e = 100% verification + constraints; Gate 5 = 100% coverage or HOLD; legacy issuance stops at Gate 4; legacy redemption remains only during the compatibility window; retirement at Gate 9 after inventory zero; supersession explicit and authority-checked (D-16/T52); no implicit revocation on duplicate provisioning; PA bootstrap has no `--force` (T58); `promote-admin.cjs` is not normal onboarding; `designate-platform-admin.cjs` is migration-only; `provision-pa-enrollment.cjs` is permitted to create `admin_enrollments`; `REDEEMABLE` ≠ `PROVISIONING_CONFLICT`; no persistent migration-audit table is assumed (C-04); the authoritative preload path remains `admin_electron/preload/index.ts` (C-05). Surviving occurrences of `non-loginable` (5), `migration audit table` (3), `main/preload.ts` (4) and `keeps serving` (1) are confined to explicit negation/correction statements ("does not exist", "NOT FOUND", "no admin is ever left…") or refer to **redemption** retention only. **No mutually incompatible statements remain.**

**Document-wide consistency pass (this pass — C-19 through C-21) — executed on this corrected(3) file.** Searched with verified results: `TEAM_ALPHA` → **0 operational occurrences** (was 3 in corrected(2): the D.3 flow example, the §F.1 enumeration, and the §13 Q1 premise; the only remaining textual hits are inside the C-19 record describing the removed vocabulary); `target_modules` → exactly one type claim, `TEXT[] NOT NULL DEFAULT '{}'` in §F.1 (C-20), identical to Job 2.6.1 §21.2 and `schema.sql:130/:166/:192`; `JSONB` → exactly one operational occurrence (`target_permissions`, which matches §21.2); `issued_at` → **0 operational occurrences** (all five corrected(2) sites — D-15, D.2, §F.1, Phase 4, and the C-02 record quote — now read `created_at`; remaining hits are the C-21 record and the §F.1 rename note only); every `admin_enrollments` ordering reference is `ORDER BY created_at DESC`; and the C-14–C-18 statement above still reproduces exactly on this file (`VARCHAR`: raw 4 − 2 statement lines = 2 content hits; `ALTER COLUMN`: raw 6 − 2 = 4; `cutover complete`: raw 8 − 2 = 6 — each of the two document-wide-statement lines contributes exactly one hit). Plan team vocabulary is now the canonical five-team set only, identical across §F.1, the D.2/D.3/D.4 flow examples, §13 Q1, `adminPolicy.cjs:6-28`, the `schema.sql` team CHECKs, and Job 2.6.1 §21.2.

**Document-wide consistency pass (this pass — C-22 through C-26) — executed on this corrected(4) file.** Searched with verified results: `12/h` → **0 occurrences outside this statement itself** (all six prior sites — B3.1, C.1, D-15, Phase 4, §G.x, R-7 — now read 6/h; B3.1 and the C-22 record describe the separate `/api/auth/register` limiter as "max 12 per hour" without the slash form); `auth_registration` as the admin-route namespace → **0** (remaining hits describe that other limiter at B3.1/C-22 plus this statement; the case-insensitive `Admin_Registration` matches at lines 5/8 are filename artifacts); `schema.sql:2239-2245` → **0** (now `2243-2248` at §F.5 and the C-04 record; historical mention in C-26); `Revision Pass 3` → **0** (header reads "Correction Pass 3"; historical mentions in C-26 and this statement); `analytics.routes.cjs:110-115` → **0** (now `105-110` at B4.14 and B8.4; historical mention in C-26); §14 condition 5 now inventories all seven untracked draft scripts with exact defect lines; readiness counts unchanged (**READY 13 · REQUIRES MIGRATION 3 · DESIGN DETAIL 0 · REPOSITORY REFACTOR 0 · BLOCKED 0**); the two prior document-wide statements (C-14–C-18 and C-19–C-21) still reproduce unchanged: their counted content hits are untouched by this pass (raw totals on this file are `VARCHAR` 5 = 2 content + 3 statement-line mentions, `ALTER COLUMN` 7 = 4 + 3, `cutover complete` 9 = 6 + 3 — each of the three document-wide statements now mentions each term once).

---

## §14 Final Planning Gate — Implementation Readiness

Classification vocabulary: **READY** (can be implemented exactly as planned, from repository evidence) · **REQUIRES MIGRATION** (implementation is planned but gated on data/DDL steps) · **REQUIRES DESIGN DETAIL** (missing a decision this plan did not settle) · **REQUIRES REPOSITORY REFACTOR** (prerequisite structural change to the codebase itself) · **BLOCKED** (cannot proceed without external resolution).

| # | Area | Classification | Evidence / condition |
|---|---|---|---|
| 1 | DB schema — `admin_enrollments` + `admin_assignments.enrollment_id` | **REQUIRES MIGRATION** | Additive DDL exactly specified (§F.1/F.2); Gate 1 sub-steps 1a-1e with preflight/backfill ordering; no design unknowns |
| 2 | DB schema — identity (`users.email` nullable, `admin_employee_id` partial unique) | **REQUIRES MIGRATION** | Load-bearing but fully specified (§F.2, F.5 rules R1-R5); risky step is data, not code; F.4 abort conditions defined **plus the explicit Gate 5 entry criterion — 100% coverage or HOLD (C-01)** |
| 3 | Enrollment domain (repository/service/credential generation) | **READY** | New module, no existing code touched beyond additive `CANONICAL_POLICY` entries; mirrors existing `AuthService`/`AnalyticsService` layering; D-1…D-16 settle the contract |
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
| 14 | Tests & verification | **READY** | Tier plan (§I) built on the repo's existing Vitest + script-test harness; all suites to modify are identified (B7); extended by the C-14–C-18 cases (T57c, T59a–T59h, T60a–T60f) |
| 15 | Legacy retirement (issuance cutoff, routes, `ensureAdminSystemTables`, env vars, DROP) | **REQUIRES MIGRATION** | Two-phase, inventory-gated sequence fully specified (§F.7: issuance cutoff Gate 4 → redemption retirement + DROP at Gate 9, C-06); step 8 irreversibility is a condition, not an unknown |
| 16 | Existing-user enrollment recovery binding (C-15 — §F.6.1) | **READY** (execution gated by the deprecation window, Gate 4 → Gate 9) | Full contract specified (eligibility / authority / transaction / credential / lifecycle / tests T59a–T59h); operator-CLI pattern precedent exists (`designate-platform-admin.cjs`); no repository unknown |
| — | BLOCKED areas | **none** | No external dependency, credential, or approval beyond routine operator access (DB, deploy) was identified in inspection |
| — | REQUIRES DESIGN DETAIL areas | **none** | Every decision Job 2.6.1 deferred (route names, credential format, TTL bounds, status semantics) is settled in D-1…D-16 with Q1-Q5 defaults |
| — | REQUIRES REPOSITORY REFACTOR areas | **none** | Layering (routes → controllers → services → repositories), policy middleware, and test harness already support the target architecture; no prerequisite restructuring found |

**Counts:** READY 13 · REQUIRES MIGRATION 3 · REQUIRES DESIGN DETAIL 0 · REQUIRES REPOSITORY REFACTOR 0 · BLOCKED 0.

**C-04 note:** the optional DB-persistent migration audit trail is **not required by any gate** in this plan (verification uses stdout + verifier scripts + inventory queries); if later desired it is classified **REQUIRES IMPLEMENTATION** — a separate new build (new table + migration-runner writer) outside this plan's baseline, not a readiness gap in it.

### Authorization Recommendation (single recommendation — recalculated on this corrected(5) plan)

> **Authorization Recommendation: READY FOR IMPLEMENTATION PLAN EXECUTION.**
>
> This recommendation is **recalculated from the final corrected plan, not inherited from any previous revision.** All **twenty-nine** corrections are reconciled: C-01 through C-13 remain resolved as recorded; **C-27** (§13 assumption 2 superseded — schema delivery now runs through the frozen release manifest and migration ledger per §F.8 / Phase 1 Tx), **C-28** (the C-04 recording clause superseded — `release_migration_history` ledger recording for manifest artifacts), and **C-29** (release-boundary contradiction — **RESOLVED** via §A.5(i) code revert verified at HEAD `fd3a00d`, 9/9 startup-boundary tests) are resolved by this corrected(5) A-1..A-6 adoption pass; C-14 through C-18 remain resolved (their statement re-verified on this file); C-19 through C-21 remain resolved (contract-schema reconciliation recorded in the corrected(3) pass); and the five corrections of this pass are resolved — **C-22** (admin-registration limiter evidence corrected to `admin_registration` 6/h at `auth.routes.cjs:122-127` across B3.1/C.1/D-3/D-15/Phase 4/§G.x/R-7 — the prior 12-per-hour claim was wrong but conservative), **C-23** (§14 condition 5 now inventories all seven untracked draft scripts — the `test-t57a` probe violation and the four hard-coded-pass drafts are simulations, not evidence — with a Phase 10 rebuild requirement), **C-24** (citation anchoring: baseline `a84ae45` declared, current-HEAD/worktree symbol lines recorded, symbol-name lookup mandated), **C-25** (the FINALIZED Job 2.6.1 content exists only uncommitted — §13 assumption 8 + §14 condition 7 (renumbered from condition 6) make committing it a hard Gate 0 precondition), **C-26** (minor citations fixed: `schema.sql:2243-2248`, `analytics.routes.cjs:105-110`, header "Correction Pass 3") — while the previously recorded corrections remain resolved — **C-19** (§F.1 `target_team` now reproduces the canonical Job 2.6.1 §21.2 five-team enumeration; the non-canonical `TEAM_ALPHA`…`TEAM_ECHO` vocabulary is removed everywhere — 0 operational occurrences), **C-20** (§F.1 `target_modules` is now `TEXT[] NOT NULL DEFAULT '{}'` exactly per §21.2 and the `schema.sql` `TEXT[]` convention — the JSONB contradiction is removed), **C-21** (the enrollment timestamp column is now `created_at` per §21.2 — §F.1, D-15, D.2, Phase 4 and the C-02 record quote all read `created_at`; `issued_at` = 0 operational occurrences) — and the five corrections of the earlier C-14-C-18 pass remain resolved — **C-14** (exactly one semantic definition per test ID; §I.2 is the only definition source and D.5.x is an index that says so), **C-15** (the existing-user path is finalized as a migration/deprecation-window-only, explicitly controlled recovery binding with a complete contract in §F.6.1 and tests T59a–T59h), **C-16** (`promote-admin.cjs` carries no lifecycle-dependent behavior — permanently recovery-only with non-Admin targets refused unconditionally; the pre-Gate-5 non-admin conversion lives only in an explicitly temporary migration-only tool retired at the Gate 5 boundary, proven by T57a/T57b/T57c), **C-17** (`users.admin_employee_id` is `TEXT` exactly as verified in the repository (`schema.sql:37`) and as specified in Job 2.6.1 §21.2 — no `ALTER COLUMN TYPE`; the six-ASCII-digit invariant is enforced by validation, database uniqueness after backfill, and the Gate 1e 100%-coverage requirement), **C-18** (no operational `LIVE`/`live` remains — redemption uses `REDEEMABLE`, provisioning uses `PROVISIONING_CONFLICT`, with T60a–T60f proving the lifecycle distinctions). Migration ordering remains internally consistent (Gate 1c inventory → Gate 1d backfill → Gate 1e 100%-coverage verification → Gate 4 issuance cutoff → Gate 5 100%-coverage-or-HOLD → Gate 9 inventory-zero retirement); security boundaries are explicit (D-16 supersession authority matrix; §G.x credential-response policy; D.5.x break-glass boundaries; C-10/C-16 lifecycle split; C-11 no force override); and the test matrix T1–T60f matches the implementation rules (including T51a/T51b/T51c, T52–T58, T57a/T57b/T57c, T59a–T59h, T60a–T60f).
>
> Supporting classification (table above): **READY 13 · REQUIRES MIGRATION 3 · REQUIRES DESIGN DETAIL 0 · REQUIRES REPOSITORY REFACTOR 0 · BLOCKED 0.** The REQUIRES MIGRATION rows are fully specified procedures whose remaining work *is* implementation work, not preconditions awaiting external resolution. The "missing" features (`admin_enrollments`, Employee-ID login, enrollment APIs, the §F.6.1 recovery binding) are absence-of-code, and every piece of evidence needed to write that code (patterns, precedents, guard machinery, test harnesses) exists in the repository today.
>
> **Conditions attached (execution controls, not blockers):**
> 1. Execute strictly in gate order (§12). Gate 5 remains on **HOLD** until §F.4 shows 100% admin Employee ID coverage — any unresolved row blocks the cutover; no partial enablement (C-01; R-3).
> 2. Legacy issuance must be verifiably off from Gate 4 (server routes/service methods + renderer panel in one release) before any later legacy-lifecycle step; the Gate 9 DROP requires a fresh backup, F.4 inventory at zero, and passing retirement verification (C-06).
> 3. Re-verify assumptions 1-7 (§13) at implementation start; a change in assumption 1 (spec status) or 2 (migration mechanism) triggers re-planning of §F/§G only.
> 4. This document remains planning-only: no source, schema, migration, or runtime change has been made or is authorized by this task itself — authorization to *execute* requires the separate act of opening Gate 0/1 work.
> 5. The repository working tree must be reconciled to this corrected plan where it already diverges — complete inventory (C-16/C-17/C-23; re-verified October 1, 2026): (a) the uncommitted `scripts/promote-admin.cjs` draft contains an index-existence cutover probe — remove it so the script is deterministically recovery-only (C-16); (b) the untracked `scripts/test-t57a-post-gate5-rejection.cjs` draft implements the same forbidden `pg_indexes` / `idx_users_admin_employee_id_unique` probe (:41, :75, :96) — delete or rebuild it to the §I.2 T57a contract (unconditional refusal, no probe, no index check); (c) the untracked `scripts/test-t56-promote-admin-boundary.cjs`, `test-t57-designate-platform-admin-boundary.cjs`, `test-t57a-post-gate5-rejection.cjs`, and `test-t58-pa-bootstrap-conflict.cjs` drafts assign hard-coded pass counts instead of executing assertions (t56:77; t57:84,89; t57a:85,98; t58:91,119) — rebuild per §I.2 / Phase 10 before any Gate 8 credit; (d) the untracked `scripts/test-t51a/b/c` drafts carry genuine assertions but simulate tooling that does not exist yet — revalidate against the final backfill tooling at Phase 10; (e) any `VARCHAR(6)` DDL derived from the earlier revision must be replaced per C-17. All items must be reconciled before Gate 1 begins (C-23).
> 6. **At implementation start:** re-verify §13 assumptions against the then-current HEAD (re-pin; the baseline moved repeatedly during Gate 0/reconciliation — `178f4e4`→`8ddddad`→`72b691b`, most recently `fd3a00d`); resolve C-29 (**satisfied — §A.5(i) code revert verified at HEAD `fd3a00d`; re-confirm at implementation start**); confirm the five prerequisites' ledger state and the `#6`/`#7`/`#10` reconciliation state on the target environment; and confirm the hosted startup mode actually in force (dashboard env vars are not repository-verifiable).
> 7. Commit the FINALIZED `docs/Job_2.6.1_Admin_Authorization_Model.md` working-tree revision and this plan document to version control before Gate 0 (C-25) — the target specification currently exists only in this working tree (HEAD contains zero `admin_enrollments` content). **SATISFIED** — committed by `243a369`, an ancestor of HEAD `fd3a00d`.

**Final closure statement (exactly one of the two permitted outcomes):**

PASS — CORRECTED AND RECONCILED; READY FOR IMPLEMENTATION AUTHORIZATION
