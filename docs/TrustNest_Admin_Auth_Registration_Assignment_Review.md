# TrustNest Admin Authentication, Registration & Assignment Architecture Review

> **Document:** Job 2.5.1 — Architecture Review
> **Date:** September 14, 2026
> **Status:** PASS WITH FINDINGS
> **Scope:** Admin authentication, registration, invitation/code handling, authorization, assignment gap analysis, and Job 2.6 preparation
> **Files Changed:** `docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md` (created)
> **No application, database, Python, Buyer, or Seller code was modified.**

---

## 1. Executive Summary

The TrustNest Admin Electron application's authentication architecture is correctly implemented and operationally sound. Direct admin login bypasses OTP (as intended for the controlled desktop environment), issues a JWT that is stored in OS-level encrypted safeStorage via Electron's `safeStorage` API, and validates every token server-authoritatively via `GET /api/auth/me` before unlocking the AdminShell. The 401/403 session lifecycle (evict on 401, preserve on 403) is correctly enforced in `ipcHandlers.ts`. These foundations were verified and closed in Job 2.4 and remain intact.

The registration architecture provides two paths: a bootstrap path (`POST /api/admin/bootstrap-register`) protected by an `ADMIN_BOOTSTRAP_KEY` environment variable and blocked after the first admin exists, and an invite-code path (`POST /api/admin/register`) that requires a valid 10-digit access code from either `admin_invites` (email-bound) or `admin_codes` (hash-only, not email-bound). Both paths create a user with `role='admin'`, `admin_role='ADMIN'`, `admin_department=NULL`, and return a JWT immediately with no assignment. The invite and code tables correctly implement SHA-256 hashing, single-use enforcement, expiration, and revocation. However, neither table carries functional team, role, module, or permission data — they are identity-admission codes only, not assignment carriers.

The primary gap identified in this review is the complete absence of an operational assignment layer. After authentication, the only authorization check in the entire stack is `users.role = 'admin'`. No functional team assignment, no module assignment, no permission level, and no `ASSIGNMENT_REQUIRED` state exist anywhere — not in the database schema, not in the backend middleware, not in the IPC contracts, and not in the Electron renderer. As a consequence, every authenticated admin immediately enters a full `AdminShell` that renders all five functional teams and all ten operational modules unconditionally, including the Finance & Escrow Settlement team, which provides access to `POST /api/admin/escrow/release` and related financial endpoints.

The security impact of this gap is significant. Any admin account — legacy, newly registered, or bootstrap-created — can trigger fund disbursements, refund escrow, and freeze escrow payments without any team-level, role-level, or permission-level authorization check. Additionally, any authenticated admin can generate new invite codes and invite additional admins, creating an unbounded admin onboarding risk if a single admin account is compromised. The backend's `requireAdminRoles()` function, which superficially suggests granular role-based access control, is a deprecated no-op that passes through directly to `requireAdmin`, providing zero additional authorization.

The recommended remediation is Job 2.6 — Admin Assignment & Module Access Enforcement — which should implement an `ASSIGNMENT_REQUIRED` view state in the Electron application, a dedicated `admin_assignments` database table, assignment-aware `/api/auth/me` responses, and module-level authorization middleware. All existing Job 2.5 wave-1 operational views (Dashboard, Orders, Disputes, Users) and the underlying IPC infrastructure are fully compatible with the assignment system and require no structural changes — only the session validation and navigation rendering paths need to be extended.

---

## 2. Current Admin Login Flow

The complete login flow has been traced from the renderer through IPC, the main process, the API client, and the backend.

### 2.1 Login Flow (VERIFIED)

```
1.  User enters email/password in LoginView.tsx
        ↓
2.  Renderer calls window.adminApi.login(email, password) via contextBridge
        ↓
3.  IPC: admin:login channel → ipcHandlers.ts LOGIN handler
        ↓
4.  Main process calls apiClient.login(email, password)
        ↓
5.  Backend POST /api/auth/login → AuthService.login()
    ├── Validates credentials (bcrypt compare)
    ├── Checks role === 'admin'
    ├── BYPASSES OTP for admin role (adminLogin: true)
    └── Returns { token, user, onboarding: null, adminLogin: true }
        ↓
6.  Main process receives token (token never leaves main process)
        ↓
7.  Main process calls apiClient.getMe(token) → GET /api/auth/me
        ↓
8.  Backend validates JWT, fetches user from DB, returns { user, onboarding: null }
        ↓
9.  Main process calls extractAdminUser(meResponse.user)
    ├── Checks role === 'admin' only
    ├── Throws ApiError(403) if not admin
    └── Returns sanitized AdminUser (no token, no password_hash)
        ↓
    *** ASSIGNMENT CHECK GAP HERE — DOES NOT EXIST ***
        ↓
10. Main process calls secureStore.saveSession(token) (OS-encrypted safeStorage)
        ↓
11. IPC returns { status: 'AUTHENTICATED', user: AdminUser } to renderer
        ↓
12. App.tsx: handleAuthenticated() → setViewState({ view: 'ADMIN_SHELL', user })
        ↓
13. AdminShell renders with ALL five teams and ALL 10 modules unconditionally
```

**Assignment Check Location:** Step 9 is where the future assignment gate belongs. After `role === 'admin'` is confirmed and `AdminUser` is extracted, the handler should query assignment status before saving the session and returning `AUTHENTICATED`. Currently this check does not exist.

### 2.2 Session Restoration Flow (VERIFIED)

```
1. App startup → api.getSession() → IPC admin:get-session
        ↓
2. Main process reads stored token from safeStorage (secureStore.getSession())
   ├── If safeStorage not ready → { authenticated: false, reason: 'STORAGE_UNAVAILABLE' }
   └── If no stored token → { authenticated: false, reason: 'NO_SESSION' }
        ↓
3. Main process calls apiClient.getMe(stored.token) → GET /api/auth/me
        ↓
4. Backend validates JWT:
   ├── 401/403 → main process clears session → { authenticated: false, reason: 'SESSION_INVALID' }
   └── Network error → session preserved → { authenticated: false, reason: 'BACKEND_UNAVAILABLE' }
        ↓
5. Checks role !== 'admin':
   └── If not admin → clears session → { authenticated: false, reason: 'SESSION_INVALID' }
        ↓
    *** ASSIGNMENT CHECK GAP HERE — DOES NOT EXIST ***
        ↓
6. Returns { authenticated: true, user: AdminUser }
        ↓
7. App.tsx → transitions to ADMIN_SHELL
   └── No assignment check here either
```

The session restoration path is architecturally correct regarding the 401/403 differentiation (INV-06 and INV-07) but has the same assignment gap as the login path. A legacy admin who has been stored in safeStorage from a previous session will bypass the assignment check entirely on reconnect.

### 2.3 HTTP Error Handling (VERIFIED)

| HTTP Status | Main Process Action | Renderer Result |
|---|---|---|
| 401 | `secureStore.clearSession()` | `AUTH_ERROR` → redirect to LOGIN |
| 403 | Session **preserved** | `FORBIDDEN` → inline denial message |
| 429 | Session preserved | `RATE_LIMITED` error |
| 5xx | Session preserved | `BACKEND_UNAVAILABLE` |
| Network error | Session preserved | `BACKEND_UNAVAILABLE` |

This differentiation is correctly implemented in `ipcHandlers.ts`'s `handleAuthenticated()` wrapper and the `GET_SESSION` handler.

---

## 3. Current Admin Registration Flow

### 3.1 Bootstrap Registration (POST /api/admin/bootstrap-register)

**Who can initiate:** Anyone who possesses the `ADMIN_BOOTSTRAP_KEY` environment variable value.

**Protection:**
- Rate limiter: `adminRegistrationLimiter` (6 attempts/hour per email)
- Bootstrap key: must match `process.env.ADMIN_BOOTSTRAP_KEY`
- First-only guard: blocked with HTTP 409 if `existingAdminCount > 0` (enforced by `userRepository.countAdmins`)
- **Fail-closed:** If `ADMIN_BOOTSTRAP_KEY` is not set in the environment, the endpoint throws HTTP 503 "Bootstrap registration is not configured." This is a safe behavior.

**Authentication required:** NO — public endpoint, no JWT required.

**Invitation required:** NO — bootstrap key replaces invitation.

**Creates user with:**
- `users.role = 'admin'`
- `users.admin_role = 'ADMIN'`
- `users.admin_department = NULL`

**Team assignment:** NONE — newly bootstrapped admin has no functional team.

**Module assignment:** NONE.

**Returns:** JWT + user object immediately. No assignment step.

**Electron exposure:** NOT exposed. `apiClient.ts` has no `bootstrapAdmin` method. No IPC channel for bootstrap registration exists in `ADMIN_CHANNELS`.

**Python exposure:** YES — `admin_system/admin_app.py` has `bootstrap_admin_register()` which calls `POST /api/admin/bootstrap-register` with a `bootstrapKey` field.

**After success:** Immediately returns JWT → full AdminShell access with no assignment gate.

### 3.2 Invite-Code Registration (POST /api/admin/register)

**Who can initiate:** Anyone who possesses a valid 10-digit access code (invite or standalone code).

**Protection:**
- Rate limiter: `adminRegistrationLimiter` (6 attempts/hour per email)
- Valid 10-digit invite code (either from `admin_invites` or `admin_codes`)

**Authentication required:** NO — public endpoint, no JWT required.

**Invitation/code source:** `admin_invites` (email-bound) OR `admin_codes` (hash-only, not email-bound).

**Validation steps:**
1. Email format + company domain check (if `ADMIN_COMPANY_EMAIL_DOMAIN` is configured)
2. Look up `admin_invites` by `(email + hash)` — must be unused, unrevoked, not expired
3. If not found in `admin_invites` → look up `admin_codes` by hash only (no email check)
4. If `assigned_employee_id` on code → validates submitted `employeeId` must match
5. Validates `birthdate`, `age`, `sex`, `fullAddress` fields

**Creates user with:**
- `users.role = 'admin'`
- `users.admin_role = 'ADMIN'`
- `users.admin_department = NULL`

**Marks code as used:** `used_at = NOW()`, `used_by = userId`.

**Team assignment:** NONE — neither `admin_invites` nor `admin_codes` carries team/role/module data.

**Module assignment:** NONE.

**Returns:** JWT + user object immediately. No assignment step.

**Electron exposure:** YES — `RegisterModal.tsx` collects fields and calls `window.adminApi.register(...)`. `apiClient.ts` has `registerAdmin()`. IPC channel `admin:register` is registered in `ipcHandlers.ts`.

**Python exposure:** YES — `admin_system/admin_app.py` has `register_admin_with_invite()`.

**After success:** App.tsx `handleRegistered(result.user)` → `setViewState({ view: 'ADMIN_SHELL', user })`. Freshly registered admin with no assignment immediately sees all modules.

**Registration fields (Electron RegisterModal.tsx — VERIFIED):**
- `name` (full name)
- `email`
- `password` + `confirmPassword` (client-side match only)
- `employeeId` (6 digits, must match `assigned_employee_id` if set on code)
- `inviteCode` (10 digits)
- `birthdate` (YYYY-MM-DD)
- `age` (integer, min 18)
- `sex` (male | female | other)
- `fullAddress`

**No team selection field. No role selection field. No department field.**

### 3.3 IT-Code Generation Path (POST /api/admin/team/generate-code-it)

This path creates a standalone `admin_codes` record using an IT master password rather than a JWT:

- **Requires:** `IT_MASTER_PASSWORD` environment variable
- **No JWT required** — protected by IT master password only
- Creates `admin_codes` record with `admin_role='ADMIN'`, `code_department=NULL`
- Standalone codes are NOT email-bound — redeemable by any person with the code hash
- Designed for IT department bootstrap scenarios

---

## 4. Current Invitation / Code Flow

### 4.1 admin_invites Table

**Schema (from schema.sql — VERIFIED):**
```sql
CREATE TABLE IF NOT EXISTS admin_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  admin_role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (admin_role = 'ADMIN'),
  invite_department TEXT,
  invite_code_hash TEXT NOT NULL,
  assigned_employee_id TEXT,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);
```

| Property | Status | Notes |
|---|---|---|
| Email-bound | VERIFIED | `email` column + checked in WHERE clause |
| Code hashing | VERIFIED | SHA-256 via `hashInviteCode()` |
| Single-use | VERIFIED | `used_at IS NULL` checked |
| Expiration | VERIFIED | `expires_at > NOW()` checked |
| Revocable | VERIFIED | `revoked_at IS NULL` checked |
| Employee ID binding | OPTIONAL | `assigned_employee_id` validated if set |
| Team binding | NOT SUPPORTED | No team column |
| Functional role binding | NOT SUPPORTED | `admin_role` constrained to `'ADMIN'` only |
| Module binding | NOT SUPPORTED | No module column |
| Permission binding | NOT SUPPORTED | No permission column |
| Invite audit (created_by) | VERIFIED | NOT NULL FK |
| Redemption audit (used_by) | VERIFIED | FK exists |
| Revocation audit (revoked_by) | VERIFIED | FK exists |
| invite_department column | DEAD | Exists, always NULL — department model retired |

### 4.2 admin_codes Table

**Schema (from schema.sql — VERIFIED):**
```sql
CREATE TABLE IF NOT EXISTS admin_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (admin_role = 'ADMIN'),
  code_department TEXT,
  access_code_hash TEXT NOT NULL,
  assigned_employee_id TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES users(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);
```

| Property | Status | Notes |
|---|---|---|
| Email-bound | NOT SUPPORTED | No email column. Anyone with the code can redeem it. |
| Code hashing | VERIFIED | SHA-256 |
| Single-use | VERIFIED | `used_at IS NULL` checked |
| Expiration | VERIFIED | `expires_at > NOW()` checked |
| Revocable | VERIFIED | `revoked_at IS NULL` checked |
| Employee ID binding | OPTIONAL | `assigned_employee_id` validated if set |
| Team binding | NOT SUPPORTED | No team column |
| Functional role binding | NOT SUPPORTED | `admin_role` constrained to `'ADMIN'` only |
| Module binding | NOT SUPPORTED | No module column |
| Permission binding | NOT SUPPORTED | No permission column |
| code_department column | DEAD | Exists, always NULL — department model retired |
| Brute-force protection | PARTIALLY | Rate limiter on endpoint only |

### 4.3 Invitation Authority

This is a security concern. The current backend function `canGenerateAdminInvites()` in `AnalyticsService.cjs` is defined as:

```javascript
const canGenerateAdminInvites = (adminUser) => Boolean(adminUser && adminUser.role === 'admin');
```

This means:
- **ALL authenticated admins** can generate invite codes
- **ALL authenticated admins** can create email-bound invites
- No Team Leader restriction exists
- No Platform Administrator restriction exists
- No scope restriction on what type of admin can be invited
- A single compromised admin account can onboard unlimited additional admins

This is a **HIGH** security concern documented in Finding C-02 (Section 18).

### 4.4 Classification Summary

| Property | admin_invites | admin_codes |
|---|---|---|
| Code generation | VERIFIED | VERIFIED |
| SHA-256 hashing | VERIFIED | VERIFIED |
| Single-use | VERIFIED | VERIFIED |
| Expiration | VERIFIED | VERIFIED |
| Revocation | VERIFIED | VERIFIED |
| Email-bound | VERIFIED | NOT SUPPORTED |
| Team-bound | NOT SUPPORTED | NOT SUPPORTED |
| Role-bound | NOT SUPPORTED | NOT SUPPORTED |
| Module-bound | NOT SUPPORTED | NOT SUPPORTED |
| Permission-bound | NOT SUPPORTED | NOT SUPPORTED |
| Restricted generator | NOT SUPPORTED | NOT SUPPORTED |
| Audit trail | PARTIALLY VERIFIED | PARTIALLY VERIFIED |

---

## 5. Current Bootstrap Flow

**Active:** YES — `POST /api/admin/bootstrap-register` route exists and is not gated by any feature flag.

**Protection mechanism:**
- `ADMIN_BOOTSTRAP_KEY` environment variable (fail-closed: throws 503 if not set)
- `userRepository.countAdmins()` — blocks with 409 if any admin already exists
- `adminRegistrationLimiter` — rate limiter (6 attempts/hour)

**When needed:** Only once — for first admin establishment in a fresh deployment.

**After first admin:** Blocked with HTTP 409 "An admin account already exists." Any subsequent attempt fails even with a valid bootstrap key.

**Can create unrestricted admin:** YES — creates `role='admin'` with no assignment, returns JWT immediately.

**Bypasses assignment:** YES — returns JWT immediately after account creation.

**Electron exposure:** NOT exposed. No IPC handler exists for bootstrap registration. No `bootstrapAdmin` method in `apiClient.ts`. The Electron app cannot initiate bootstrap registration.

**Python exposure:** YES — `admin_system/admin_app.py` has `bootstrap_admin_register()` which POSTs to `/api/admin/bootstrap-register` with a `bootstrapKey` field.

**Fail-closed behavior (POSITIVE):** If `ADMIN_BOOTSTRAP_KEY` is not set, the endpoint throws HTTP 503 "Bootstrap registration is not configured." This prevents the endpoint from being usable in environments that did not explicitly configure it.

**Recommendation:** The bootstrap endpoint should not remain as a permanent unauthenticated endpoint in production. After the first admin is established and has created at least one Platform Administrator, the bootstrap endpoint should be disabled via environment configuration or a runtime flag. Leaving it permanently active, even with the count guard, is an unnecessary attack surface. Consider adding an `ADMIN_BOOTSTRAP_DISABLED=true` environment variable that causes the endpoint to return 410 Gone after initial setup.

---

## 6. Current Admin Account States

The current repository can deterministically distinguish the following states for admin accounts:

**AUTHENTICATED_ADMIN:** `users.role='admin'`, valid non-revoked JWT → auth middleware populates `req.user`, `requireAdmin` passes → full AdminShell access.
- Evidence: `backend/middleware/auth.cjs` `requireAdmin` function (VERIFIED)

**NON_ADMIN:** `users.role != 'admin'` → `requireAdmin` returns HTTP 403.
- Evidence: `auth.cjs` `requireAdmin` check (VERIFIED)

**DELETED_ADMIN:** `users.deleted_at IS NOT NULL` → auth middleware returns HTTP 403 "This account has been permanently deleted."
- Evidence: `auth.cjs` auth() function check on `account.deleted_at` (VERIFIED)

**PENDING_DELETION_ADMIN:** `users.deletion_scheduled_for` is due → auth middleware calls `finalizeAccountDeletion()` and returns HTTP 403.
- Evidence: `auth.cjs` `utils.isDateDue(account.deletion_scheduled_for)` check (VERIFIED)

**TOKEN_EXPIRED:** JWT `exp` claim in the past → `jwt.verify()` throws → HTTP 401 → Electron evicts session.
- Evidence: `auth.cjs` `jwt.verify()` try/catch (VERIFIED)

**TOKEN_REVOKED:** Token hash found in Redis revocation store or local Map → HTTP 401 → Electron evicts session.
- Evidence: `auth.cjs` `isTokenRevoked()` check (VERIFIED)

---

**States the repository CANNOT currently distinguish:**

| State | Description | Missing Infrastructure |
|---|---|---|
| UNASSIGNED_ADMIN | `role='admin'` but no functional team/module assignment | No assignment table, no assignment check |
| ASSIGNED_ADMIN | `role='admin'` with valid functional assignment | No assignment table |
| SUSPENDED_ADMIN | Temporarily blocked without account deletion | No suspension flag or status |
| TEAM_LEADER | Admin with supervisory authority over a team | No `is_team_leader` column |
| PLATFORM_ADMIN | Admin with governance authority over admin team | No `functional_role` column or governance flag |

All admin accounts regardless of origin are currently treated identically. A legacy account created under the old Phase 1 department model, a bootstrap-created account, and a freshly registered account all have `role='admin'`, `admin_role='ADMIN'`, `admin_department=NULL`. They are operationally indistinguishable.

---

## 7. Current Electron Authorization Flow

This section traces precisely why an unassigned admin reaches the AdminShell without any operational authorization gate.

### 7.1 The Complete Authorization Decision Chain

```
Step 1: Backend login
        CHECK: password_hash matches + role === 'admin'
        ACTION: Issues JWT
        GATE ENFORCED: Identity (correct credentials + admin role)

Step 2: Backend /api/auth/me
        CHECK: JWT valid + account not deleted + not pending deletion
        ACTION: Returns user object
        GATE ENFORCED: Session validity

Step 3: Main process extractAdminUser()
        CHECK: rawUser.role === 'admin'
        ACTION: Creates sanitized AdminUser, throws 403 if not admin
        GATE ENFORCED: Admin role confirmation

Step 4: Main process GET_SESSION handler
        CHECK: role !== 'admin' → clears session if not admin
        ACTION: Returns { authenticated: true, user: AdminUser }
        GATE ENFORCED: Admin role only

Step 5: Renderer App.tsx
        CHECK: result.authenticated === true
        ACTION: setViewState({ view: 'ADMIN_SHELL', user })
        GATE ENFORCED: Authenticated boolean only

Step 6: AdminShell.tsx
        CHECK: None
        ACTION: Renders ALL five teams and ALL 10 modules
        GATE ENFORCED: None
```

### 7.2 The Assignment Check Gap — Precisely Located

There is NO step that checks:
- Whether the admin has been assigned to a functional team
- Whether the admin has been assigned any operational modules
- Whether the admin has a functional role designation
- Whether the admin has any defined permission levels
- Whether the admin's assignment is active (not suspended or revoked)

**The gap is between Steps 4 and 5.** The precise locations where the gap must be filled are:

1. **`ipcHandlers.ts` `GET_SESSION` handler:** After `role !== 'admin'` check passes, before returning `{ authenticated: true }`, there is no assignment lookup. The future code should call an assignment endpoint or check the `adminAssignment` field from `/api/auth/me`.

2. **`ipcHandlers.ts` `LOGIN` handler:** After `extractAdminUser()` succeeds, before `secureStore.saveSession(token)`, there is no assignment validation.

3. **`App.tsx` state machine:** The `ASSIGNMENT_REQUIRED` view state does not exist. The state machine transitions directly from `LOGIN` result to `ADMIN_SHELL`.

4. **`AdminUser` type in `ipc-contracts.ts`:** No `assignmentStatus`, `team`, `modules`, or `permissionLevel` fields exist on the interface.

**The practical consequence:**  
Any admin account — including legacy accounts from Phase 1 onboarding, bootstrap-created accounts, or newly registered accounts with no operational training — authenticates successfully and immediately sees all five teams and all ten modules. This includes the Finance & Escrow Settlement team, which exposes `POST /api/admin/escrow/release` (escrow fund disbursement to sellers) and related financial endpoints.

---

## 8. Current Backend Authorization

### 8.1 requireAdmin Guard (VERIFIED)

```
Auth middleware pipeline for /api/admin/* routes:
    auth middleware: validates JWT → checks account state → populates req.user
    requireAdmin: checks req.user.role !== 'admin' → returns 403 if not admin
```

The `requireAdmin` implementation from `backend/middleware/auth.cjs`:

```javascript
function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
    }
    if (req.user.role !== 'admin') {
        securityLogger.warn('admin_access_denied', req, { role: req.user.role });
        return res.status(403).json({ message: 'Admin access required' });
    }
    return next();
}
```

This is the **ONLY authorization check** applied to all `/api/admin/*` endpoints. It checks `role !== 'admin'` and nothing else.

### 8.2 requireAdminRoles (VERIFIED — DEPRECATED NO-OP)

```javascript
/**
 * @deprecated Model A: All administrative endpoints now use requireAdmin.
 * Retained temporarily for backward compatibility with external clients or legacy tests.
 */
function requireAdminRoles(...allowedAdminRoles) {
    return requireAdmin;
}
```

**Impact:** Despite its name suggesting granular role-based access control, `requireAdminRoles()` is a complete passthrough. All arguments are ignored. Any invocation is equivalent to `requireAdmin`. This function provides zero additional authorization and should not be relied upon for any security boundary.

### 8.3 Module-Level Authorization: NOT SUPPORTED (VERIFIED)

A search of the entire backend codebase confirms:
- No `requireModuleAccess()` function exists
- No `requireTeamAccess()` function exists
- No endpoint checks `req.user.admin_team`, `req.user.functional_role`, or any module assignment field
- `req.user` is populated with `id`, `name`, `email`, `role`, `admin_role`, `admin_employee_id`, `admin_department` — no team or module fields

### 8.4 Financial Endpoints — requireAdmin Only (HIGH RISK)

The following financially consequential endpoints are guarded solely by `requireAdmin`:

| Endpoint | Financial Effect | Guard |
|---|---|---|
| `POST /api/admin/escrow/release` | Releases held escrow funds to seller wallet | `requireAdmin` only |
| `POST /api/admin/escrow/refund` | Refunds funds from seller wallet to buyer | `requireAdmin` only |
| `POST /api/admin/escrow/freeze` | Freezes escrow payment (blocks release) | `requireAdmin` only |
| `POST /api/admin/escrow/adjustment` | Adjusts seller wallet balances (credit/debit) | `requireAdmin` only |
| `POST /api/admin/disputes/:id/resolve` | Triggers financial dispute resolution | `requireAdmin` only |
| `POST /api/admin/disputes/:id/appeal/resolve` | Resolves dispute appeal with financial outcome | `requireAdmin` only |

ANY authenticated admin, regardless of team, functional role, or intended operational scope, can call these endpoints.

### 8.5 Invite/Code Generation — Any Admin (CONCERN)

| Endpoint | Effect | Guard |
|---|---|---|
| `POST /api/admin/team/generate-code` | Creates new standalone admin_codes record | `requireAdmin` only |
| `POST /api/admin/team/invites` | Creates new email-bound admin_invites record | `requireAdmin` only |
| `PATCH /api/admin/team/invites/:id/revoke` | Revokes any existing invite | `requireAdmin` only |

No Team Leader restriction. No Platform Administrator restriction. Any compromised admin account can generate unlimited new invite codes.

---

## 9. Assignment Architecture Gap

The current architecture has a clean identity boundary:

```
users.role = 'admin'  →  Authenticated Admin (WORKS CORRECTLY)
```

But it has **no operational authorization boundary**:

```
Authenticated Admin  →  [MISSING: Assignment Layer]  →  Operational Access
```

### 9.1 What Is Missing — By Layer

**DATABASE LAYER (all NOT SUPPORTED):**
- No `admin_team` column on `users` table
- No `functional_role` column on `users` table
- No `admin_assignments` table
- No `module_permissions` table
- No `is_team_leader` column on `users` table
- No `assignment_status` column on `users` table
- The `admin_department` column exists but is always `NULL` — the department model was retired by `scripts/migrations/20260907_model_a_unified_admin.sql`
- `admin_role` column is constrained to `'ADMIN'` only via CHECK constraint

**API LAYER (all NOT SUPPORTED):**
- No `GET /api/admin/assignment` endpoint
- No `POST /api/admin/assignment/accept` endpoint
- `/api/auth/me` does not return any assignment context for admin users
- No assignment validation in any admin route handler

**ELECTRON MAIN PROCESS (all NOT SUPPORTED):**
- No assignment lookup in `GET_SESSION` IPC handler after role validation
- No assignment lookup in `LOGIN` IPC handler after `extractAdminUser()`
- No assignment lookup in `REGISTER` IPC handler after registration

**ELECTRON RENDERER (all NOT SUPPORTED):**
- No `ASSIGNMENT_REQUIRED` view state in `App.tsx` view state machine
- No `AssignmentRequiredView` component
- `AdminShell.tsx` renders all teams unconditionally regardless of assignment
- The sidebar badge reads "Model A · Unified Admin" — confirming unrestricted access design

**IPC CONTRACTS (all NOT SUPPORTED):**
- `AdminUser` type has no `assignmentStatus`, `team`, `modules`, `permissionLevel`, or `isTeamLeader` fields
- `SessionResult` type has no `adminAssignment` field
- `LoginResult` has no `ASSIGNMENT_REQUIRED` status variant
- `ErrorCode` has no `ASSIGNMENT_REQUIRED` or `NO_ASSIGNMENT` error codes
- `ADMIN_CHANNELS` has no assignment-related channels

### 9.2 Gap Summary

```
CURRENT:
  users.role = 'admin'
        ↓
  ADMIN_SHELL (all modules, all teams, all endpoints)
  [gap: no assignment gate]

TARGET:
  users.role = 'admin'
        ↓
  Assignment Check
    ├── No assignment found → ASSIGNMENT_REQUIRED view
    └── Valid assignment found
              ↓
         ADMIN_SHELL (filtered to assigned team/modules only)
```

---

## 10. Proposed Admin Assignment State Model

The following states should be representable in the eventual implementation. All states are sub-states of `users.role = 'admin'` — identity and authentication remain unified.

### 10.1 State Definitions

```
AUTHENTICATED_ADMIN
  ↓ assignment check (new — does not exist today)
  ├─ ASSIGNMENT_REQUIRED   (authenticated, no valid active assignment)
  ├─ ASSIGNED_ADMIN        (authenticated, valid active assignment → operational access)
  ├─ SUSPENDED_ADMIN       (assignment suspended, can authenticate, cannot access modules)
  └─ DEACTIVATED_ADMIN     (assignment revoked — account still exists, no operational access)
```

**AUTHENTICATED_ADMIN:**
- `users.role = 'admin'`
- Valid JWT
- No assignment or unknown assignment status
- Default state for all current (legacy) accounts
- After Job 2.6 implementation: these accounts should enter `ASSIGNMENT_REQUIRED`

**ASSIGNMENT_REQUIRED:**
- `users.role = 'admin'`
- No active assignment record found in `admin_assignments`
- Can see: Assignment Required screen only
- Cannot see: Any operational modules
- Presented with: Invitation code entry form
- The admin is authenticated but not yet operationally authorized

**ASSIGNED_ADMIN:**
- `users.role = 'admin'`
- Active assignment record: team + functional_role + module list + permission levels
- Can see: Only modules in their assignment
- Cannot see: Modules outside their assignment
- Backend enforcement: future `requireModuleAccess()` middleware

**SUSPENDED_ADMIN:**
- `users.role = 'admin'`
- Assignment has `status = 'SUSPENDED'`
- Can authenticate, cannot access any operational modules
- Distinct from account deletion (account can be reinstated)

**DEACTIVATED_ADMIN:**
- `users.role = 'admin'`
- Assignment has `status = 'REVOKED'`
- Account still exists for audit purposes
- Cannot access any operational modules

### 10.2 Implementation Options for Assignment State

**Option A — Columns on users table:**
```sql
ALTER TABLE users ADD COLUMN admin_team TEXT;
ALTER TABLE users ADD COLUMN functional_role TEXT;
ALTER TABLE users ADD COLUMN assignment_status TEXT DEFAULT 'UNASSIGNED';
```
- Pros: Simple. Visible directly in `/api/auth/me` response. Minimal new infrastructure.
- Cons: Only one team assignment per admin at a time. No assignment history. Harder to audit.
- Viability: Acceptable for MVP if timeline is constrained.

**Option B — Dedicated admin_assignments table (RECOMMENDED):**
```sql
CREATE TABLE admin_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  team TEXT NOT NULL,
  functional_role TEXT NOT NULL,
  modules TEXT[] NOT NULL,
  permission_levels JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  assigned_by UUID REFERENCES users(id),
  invite_id UUID REFERENCES admin_invites(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  suspended_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);
```
- Pros: Full history. Supports future multi-team. Clean audit trail. Extensible.
- Cons: More infrastructure to build. Requires new endpoints.
- Viability: Most aligned with Governed Model A architecture.

**Option C — Extend invitation system:**
- Reuse `admin_invites` to carry team/role/module data when accepted
- Invitation acceptance writes assignment record
- Pros: Reuses existing invite infrastructure
- Cons: Couples identity admission with operational authorization — two concerns in one record

**RECOMMENDATION:** Option B is preferred. It separates concerns cleanly, supports future Team Leader and Platform Administrator workflows, and provides the audit trail required by the architecture specification. Option A is acceptable as an MVP approach if Job 2.6 timeline is constrained.

### 10.3 Where Assignment State Must Be Checked

1. **`/api/auth/me` response** — Add `adminAssignment` field containing status + team + modules + permission levels
2. **`GET_SESSION` IPC handler** — After role validation, before returning `authenticated: true`
3. **`LOGIN` IPC handler** — After `extractAdminUser()`, before `secureStore.saveSession()`
4. **`REGISTER` IPC handler** — After user creation, newly registered admin should enter `ASSIGNMENT_REQUIRED` state

---

## 11. Proposed Invitation Assignment Flow

The following flow separates identity admission (registration) from operational authorization (assignment acceptance). These are currently conflated into a single step.

### 11.1 Target Seven-Phase Flow

**Phase 1 — Invitation Creation (Team Leader or Platform Admin):**
```
POST /api/admin/team/invites
Body: { email, team, functionalRole, modules[], permissionLevels{}, expiresHours }
Creates: admin_invites record with team/role/module data (future — columns not yet added)
Returns: invite code (plaintext, returned once to creator)
```

**Phase 2 — Code Distribution (out of band, secure channel):**
```
Team Leader/Platform Admin → sends invite code + employee ID to new admin
via secure communication channel (not through the TrustNest platform)
```

**Phase 3 — Registration (new admin):**
```
POST /api/admin/register
Body: { name, email, password, inviteCode, employeeId, birthdate, age, sex, fullAddress }
Creates: users record (role='admin')
Marks invite as used (used_at, used_by) — or keeps unused until acceptance
Does NOT create assignment record yet
Returns: JWT
```

**Phase 4 — Assignment Required (Electron app):**
```
After registration or login:
    Electron checks for assignment via GET /api/admin/assignment/me (new endpoint)
    If no active assignment record → ASSIGNMENT_REQUIRED state
    Shows: "Enter your team invitation code to activate your access"
```

**Phase 5 — Team Join (new admin submits code):**
```
POST /api/admin/assignment/accept (new endpoint)
Body: { inviteCode }
Backend:
  1. Validates code → resolves team/role/modules from invite record
  2. Creates admin_assignments record
  3. Updates invite status → accepted
Returns: assignment context { team, functionalRole, modules, permissionLevels }
```

**Phase 6 — Assignment Confirmation (Electron):**
```
UI displays resolved assignment:
  "You are being assigned to: Team 1 — Fulfillment & Logistics"
  "Role: Fulfillment Specialist"
  "Modules: Orders, Logistics"
  "Permission Level: OPERATE"
Admin reads and confirms → assignment becomes active
```

**Phase 7 — Authorized Shell:**
```
Electron AdminShell renders ONLY assigned team's modules in sidebar
Backend enforces module-level authorization (future requireModuleAccess())
```

### 11.2 Security Rules for This Flow

- **The invite code is authoritative.** The team shown to the user is READ from the code, not selected by the user.
- **UI displays but cannot modify assignment.** The UI may display the resolved team for human review before confirmation, but cannot present a different team than the code resolves to.
- **Backend must ignore user-submitted team parameters.** Assignment acceptance must use only code-resolved data. Any `team` field in the request body must be ignored.
- **Single-use enforcement.** The invite code is consumed on acceptance (or registration — to be determined during Job 2.6 design). It cannot be reused.
- **Separate lifecycle.** Registration creates identity. Assignment acceptance creates operational authorization. These must remain distinct steps.

---

## 12. Team Selection Security Model

Three models for how an admin's team is determined during the assignment flow are evaluated.

### Model A — Code → Team/Role/Modules, UI Displays Only (RECOMMENDED)

```
Admin submits invite code
        ↓
Backend validates code → resolves team + functional_role + modules + permissions
        ↓
Backend returns resolved assignment to Electron (read-only)
        ↓
Electron UI DISPLAYS resolved assignment for human review
(team is NOT a selectable input — it is displayed text from backend)
        ↓
Admin confirms
        ↓
Backend writes assignment record using code-resolved data only
```

**Properties:**
- User cannot modify team
- Team comes exclusively from the authoritative invite code
- UI is informational only
- Backend never accepts `team` as a user-submitted parameter for assignment

**Recommendation: Use this model.**

### Model B — Code + Selected Team, Backend Validates Both

```
Admin submits code + manually selected team → backend validates both must match
```

**Problems:**
- Adds UI complexity with minimal security benefit over Model A
- The validation step introduces a surface where mismatches could expose team options
- Does not reduce attack surface compared to Model A
- NOT RECOMMENDED

### Model C — Self-Service Team Selection (EXPLICITLY FORBIDDEN)

```
Admin selects team from a dropdown without code validation
```

**Problems:**
- This is a privilege escalation vector
- An admin could select Finance & Escrow Settlement team without authorization
- Explicitly forbidden by the Governed Model A architectural invariants
- EXPLICITLY FORBIDDEN

### Conclusion

Model A is the correct and only acceptable approach. The implications for UI implementation:
- The "team" display in the assignment confirmation UI is populated by the backend's response to code validation — it is not a user-selectable dropdown
- A user cannot navigate to Finance & Escrow Settlement team unless their invite code explicitly resolves to that team
- Backend `POST /api/admin/assignment/accept` must reject any `team` field in the request body and use only the code-derived team

---

## 13. Existing Legacy Admin Account Handling

All existing admin accounts in the system — including any bootstrap-created accounts and any accounts migrated from Phase 1 — currently have:

```
users.role = 'admin'
users.admin_role = 'ADMIN'
users.admin_department = NULL
users.admin_team = (column does not exist)
admin_assignments row = (table does not exist)
```

After the assignment system is implemented, these accounts must be handled as follows:

**These accounts SHOULD:**
- Retain `role='admin'` and be able to authenticate normally (they are valid admin identities)
- Be treated as `ASSIGNMENT_REQUIRED` state after authentication (no assignment record exists)
- Receive new invites from a Team Leader or Platform Administrator through the normal flow
- Gain operational access only after accepting a new assignment invitation

**These accounts MUST NOT:**
- Be auto-assigned to any team during migration (this would constitute implicit privilege escalation without authorization)
- Be granted unrestricted access to any modules as a "grandfathered" exception (this violates the least-privilege invariant of Governed Model A)

### Migration Path (DO NOT IMPLEMENT NOW — Future Job 2.6)

1. Implement assignment system (admin_assignments table, endpoints, Electron gate)
2. Existing admins retain `role='admin'` and can authenticate successfully
3. After authentication, assignment check finds no record → `ASSIGNMENT_REQUIRED` state
4. Admin receives an invite from a designated Team Leader or Platform Administrator
5. Admin accepts invite → assignment record created → operational access granted

**Platform Administrator Bootstrap:**  
The first Platform Administrator must be designated through a controlled mechanism — not through the self-service assignment UI. Acceptable bootstrap paths include:
- Direct database INSERT of an assignment record by the initial bootstrap admin
- A script-based designation tool equivalent to `scripts/promote-admin.cjs`
- A `PLATFORM_ADMIN_EMAIL` environment variable processed at startup

The system must fail closed: if no Platform Administrator exists, no ordinary admin can self-designate as Platform Administrator. The bootstrap admin created by `/api/admin/bootstrap-register` should be the controlled authority for designating the first Platform Administrator.

---

## 14. Admin Shell Access Model

### 14.1 Current Behavior (VERIFIED — PROBLEM)

```
ANY authenticated admin (users.role = 'admin')
        ↓
AdminShell.tsx unconditionally renders:
  - Team 1: Fulfillment & Logistics (Orders, Logistics)
  - Team 2: Trust, Safety & Resolution (Disputes, Buyer Support)
  - Team 3: Merchant & Catalog (Sellers, Products)
  - Team 4: Finance & Escrow Settlement (Payments)
  - Team 5: Platform Governance (Users, Admin Team)
  (10 modules total — active or placeholder)

All modules visible and clickable.
Deferred modules show placeholder but remain in the DOM.
Sidebar badge reads "Model A · Unified Admin" — unrestricted access.
```

### 14.2 Target Behavior

```
Authenticated Admin
        ↓
Assignment check (new — does not exist yet)
        ↓
┌──────────────────────┬──────────────────────────────────────────────┐
│  No valid assignment │  Valid active assignment                     │
├──────────────────────┼──────────────────────────────────────────────┤
│ ASSIGNMENT_REQUIRED  │ ADMIN_SHELL with filtered navigation:        │
│ view:                │ - Only assigned team visible in sidebar      │
│                      │ - Only assigned modules rendered             │
│ Shows:               │ - Other teams NOT rendered (not DOM-hidden)  │
│ - Invitation code    │ - Direct navigation to unauthorized module   │
│   entry form         │   → shows access denied view                 │
│                      │ - IPC calls for unauthorized modules         │
│ Does NOT show:       │   → return FORBIDDEN                         │
│ - Any team section   │ - Backend: future requireModuleAccess()      │
│ - Any modules        │   enforces server-side                       │
└──────────────────────┴──────────────────────────────────────────────┘
```

### 14.3 Navigation Filtering Rules (Target)

1. **Unassigned admin** → `ASSIGNMENT_REQUIRED` view only, no module rendering
2. **Assigned admin** → only their assigned team's section appears in the sidebar DOM
3. **Other teams** → NOT rendered in the DOM (not CSS-hidden, not just `aria-disabled`)
4. **Direct navigation to unauthorized module** → renders access denied view in the content area
5. **IPC calls for unauthorized modules** → return `FORBIDDEN` error code
6. **Backend enforcement** → `requireModuleAccess()` middleware (future job, validates server-side)

### 14.4 Dashboard Behavior (Target)

Currently, `GET /api/admin/overview` returns global platform metrics to all admins. In the target architecture, the dashboard should show team-scoped metrics:

| Team | Dashboard Content |
|---|---|
| Fulfillment & Logistics | Awaiting pickup queue, delivery exceptions, transit backlog |
| Trust & Resolution | Open dispute queue, unreviewed evidence, expiring deadlines |
| Merchant & Catalog | Pending onboarding applications, flagged listings, document queue |
| Finance & Escrow | Settlement release backlog, frozen balances, payout verification queue |
| Platform Governance | Active admin sessions, pending invites, deletion grace queue |

The global overview data is acceptable for bootstrap purposes in Job 2.5. Team-scoped filtering belongs in a future job after the assignment system is implemented.

---

## 15. Backend Authorization Requirements

The following backend authorization work is required in Job 2.6 and subsequent jobs. **None of this should be implemented now.**

### 15.1 Assignment Data Model (Future)

```sql
-- FUTURE — do not implement now
CREATE TABLE admin_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  team TEXT NOT NULL
    CHECK (team IN (
      'FULFILLMENT_AND_LOGISTICS',
      'TRUST_SAFETY_AND_RESOLUTION',
      'MERCHANT_AND_CATALOG',
      'FINANCE_AND_ESCROW',
      'PLATFORM_GOVERNANCE'
    )),
  functional_role TEXT NOT NULL,
  modules TEXT[] NOT NULL,
  permission_levels JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  invite_id UUID REFERENCES admin_invites(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  suspended_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  UNIQUE (user_id) -- one active assignment per admin
);
```

### 15.2 Assignment Endpoints (Future)

```
GET  /api/admin/assignment/me
     → returns current admin's assignment context (team, role, modules, permission levels)
     → if no assignment exists: { status: 'ASSIGNMENT_REQUIRED' }

POST /api/admin/assignment/accept
     → accepts invite code, resolves team/role/modules, creates assignment record
     → body: { inviteCode }
     → returns: { assignment: { team, functionalRole, modules, permissionLevels } }
```

### 15.3 /api/auth/me Enhancement (Future)

Add `adminAssignment` field to `/api/auth/me` response for admin users:

```json
{
  "user": { "...": "..." },
  "adminAssignment": {
    "status": "ASSIGNED",
    "team": "FULFILLMENT_AND_LOGISTICS",
    "functionalRole": "FULFILLMENT_SPECIALIST",
    "modules": ["orders", "logistics"],
    "permissionLevels": {
      "orders": "OPERATE",
      "logistics": "VIEW"
    }
  }
}
```

When no assignment exists: `"adminAssignment": { "status": "ASSIGNMENT_REQUIRED" }`

### 15.4 Module-Level Authorization Middleware (Future)

```javascript
// FUTURE — do not implement now
// Located in: backend/middleware/auth.cjs
function requireModuleAccess(moduleId) {
  return async (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(401).json({ message: 'Authentication required' });
    }
    const assignment = await getAdminAssignment(req.user.id);
    if (!assignment || assignment.status !== 'ACTIVE') {
      return res.status(403).json({ message: 'No active module assignment' });
    }
    if (!assignment.modules.includes(moduleId)) {
      return res.status(403).json({ message: `Module access not authorized: ${moduleId}` });
    }
    return next();
  };
}
```

Applied to routes:
```javascript
// Orders routes — gated to FULFILLMENT_AND_LOGISTICS
router.get('/admin/orders', auth, requireAdmin, requireModuleAccess('orders'), ...);

// Escrow routes — gated to FINANCE_AND_ESCROW
router.post('/admin/escrow/release', auth, requireAdmin, requireModuleAccess('payments'), ...);
```

### 15.5 Invite Enhancement (Future)

```sql
-- FUTURE — do not implement now
ALTER TABLE admin_invites ADD COLUMN team TEXT;
ALTER TABLE admin_invites ADD COLUMN functional_role TEXT;
ALTER TABLE admin_invites ADD COLUMN modules TEXT[];
ALTER TABLE admin_invites ADD COLUMN permission_levels JSONB;
```

---

## 16. Team Leader Requirements

**Current Status: NOT SUPPORTED (VERIFIED)**

Repository evidence confirming Team Leader support is absent:
- No `is_team_leader` column on the `users` table (confirmed via `schema.sql`)
- No `team_leader_team` column on the `users` table
- No team leader check in any backend middleware or controller
- No team leader restriction in `canGenerateAdminInvites()` (currently returns `true` for all admins)
- All admins effectively have "team leader" capability de facto — any admin can generate invites

### Target Team Leader Design (Future Implementation)

A Team Leader is an admin with designated supervisory authority **strictly within their assigned team**:

**Identity:** `users.is_team_leader = true` + `users.team_leader_team = 'FULFILLMENT_AND_LOGISTICS'` (or the relevant team)

**Authority within their team:**
- Create `admin_invites` for their specific team only (invite must carry matching `team` field)
- Set `functional_role`, `modules`, `permission_levels` within their team's scope
- Revoke invites they created
- Manage team roster (rebalance caseloads, review work queues)
- Review and approve escalations within their team's domain

**Restrictions:**
- Cannot create invites for other teams
- Cannot grant `permission_levels` outside their team's module scope
- Cannot access other teams' operational modules
- Cannot self-promote to Platform Administrator
- Cannot designate other Team Leaders
- Cannot access Finance & Escrow unless assigned as Finance team leader

**Required Database Changes (future):**
```sql
-- FUTURE — do not implement now
ALTER TABLE users ADD COLUMN is_team_leader BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN team_leader_team TEXT;
```

**Required Invite Authority Change (future):**
```javascript
// FUTURE — do not implement now
const canGenerateAdminInvites = (adminUser, targetTeam) =>
  adminUser.role === 'admin' && (
    adminUser.isPlatformAdmin === true ||
    (adminUser.is_team_leader === true && adminUser.team_leader_team === targetTeam)
  );
```

---

## 17. Platform Administrator Requirements

**Current Status: NOT SUPPORTED (VERIFIED)**

Repository evidence confirming Platform Administrator support is absent:
- No `functional_role` column on `users` table
- No Platform Administrator flag, enum, or designation
- No bootstrap mechanism to designate first Platform Administrator
- No self-appointment prevention mechanism
- All admins are treated as operationally equivalent

### Target Platform Administrator Design (Future Implementation)

A Platform Administrator is an admin with `functional_role = 'PLATFORM_ADMINISTRATOR'` in their `admin_assignments` record, assigned to **Team 5: Platform Governance**.

**Permitted governance powers:**
- View and manage staff directory
- Create admin invites for any team
- Assign and update functional team and role for any admin
- Manage emergency IT access codes
- Manage user deletion grace queue
- Review platform-wide audit logs

**Prohibited operational powers:**
- Cannot execute escrow releases or refunds
- Cannot adjudicate disputes
- Cannot dispatch shipments or update order logistics
- Cannot alter merchant verification status without cross-team protocol
- Cannot delist products without cross-team protocol
- Cannot self-grant additional permissions

### Bootstrap Process — Fail-Closed (Future)

The initial Platform Administrator must be established through a controlled process:

**Option 1 — Database-Level Designation:**
The initial bootstrap admin (created via `POST /api/admin/bootstrap-register`) uses a controlled database operation or script to INSERT the first Platform Administrator assignment record directly.

**Option 2 — Script-Based Designation:**
A CLI script (equivalent to `scripts/promote-admin.cjs`) that designates a Platform Administrator by email, protected by environment-level access. Example: `node scripts/designate-platform-admin.cjs admin@example.com`

**Option 3 — Environment-Driven Bootstrap:**
`PLATFORM_ADMIN_EMAIL` environment variable processed at server startup to create the initial Platform Administrator assignment if none exists.

**Fail-Closed Rule (MANDATORY):**
- If no Platform Administrator exists, no admin can self-designate as Platform Administrator
- The assignment acceptance flow must check for existing Platform Administrator authority before granting the `PLATFORM_ADMINISTRATOR` functional role
- Self-promotion to Platform Administrator must be explicitly blocked at the API level

**Subsequent Assignments:**
All subsequent Platform Administrator assignments must go through the existing Platform Administrator, who creates an invite with `team: PLATFORM_GOVERNANCE`, `functionalRole: PLATFORM_ADMINISTRATOR`. No ordinary admin can grant this role to themselves.

---

## 18. Security Findings

### CRITICAL

**C-01: Unrestricted Admin Operational Access**
- **Files:** `admin_electron/renderer/src/views/AdminShell.tsx`, `admin_electron/renderer/src/App.tsx`
- **Finding:** ANY authenticated admin (`users.role='admin'`) immediately accesses ALL operational modules including Finance & Escrow Settlement, which exposes escrow release, refund, freeze, and adjustment endpoints.
- **Impact:** Any admin — regardless of assigned team, operational training, or intended scope — can call `POST /api/admin/escrow/release` and trigger fund disbursements to seller wallets. Similarly, `POST /api/admin/escrow/refund`, `POST /api/admin/escrow/adjustment`, and `POST /api/admin/disputes/:id/resolve` (with financial outcomes) are accessible to all admins.
- **Evidence:** `AdminShell.tsx` renders all five teams unconditionally. `App.tsx` transitions directly to `ADMIN_SHELL` after `result.authenticated === true` with no `ASSIGNMENT_REQUIRED` intermediate state. `ADMIN_CHANNELS` has no assignment-related channels.
- **Remediation:** Implement `ASSIGNMENT_REQUIRED` state and assignment-gated AdminShell (Job 2.6).

**C-02: Any Admin Can Generate Invites for Any Team**
- **File:** `backend/src/services/AnalyticsService.cjs`, `canGenerateAdminInvites()`
- **Finding:** `canGenerateAdminInvites = (adminUser) => Boolean(adminUser && adminUser.role === 'admin')` — any authenticated admin can create `admin_invites` (email-bound) and `admin_codes` (hash-only) records, onboarding new admins without restriction.
- **Impact:** A single compromised admin account can generate unlimited invite codes, creating an unbounded admin onboarding vector. The newly created admins will have the same unrestricted access (C-01).
- **Evidence:** `AnalyticsService.cjs canGenerateAdminInvites()` function (VERIFIED).
- **Remediation:** Restrict invite generation to Platform Administrators and Team Leaders within their own team scope.

---

### HIGH

**H-01: admin_codes Not Email-Bound (Transferable)**
- **Files:** `schema.sql` `admin_codes` table, `UserRepository.cjs` `findAccessCode()`
- **Finding:** `admin_codes` are validated by SHA-256 hash only. No email column exists. The redemption lookup does not include an email condition. Anyone who obtains the 10-digit plaintext code can redeem it, regardless of who it was intended for.
- **Impact:** A code that leaks (intercepted message, shared screen, etc.) can be redeemed by an unauthorized person, creating an admin account that was not intended.
- **Evidence:** `findAccessCode()` WHERE clause: `WHERE access_code_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()` — no email condition.
- **Remediation:** Require email binding for all codes in Job 2.6 invite system, or accept the risk with strong operational controls on code distribution.

**H-02: Bootstrap Endpoint Permanently Available**
- **File:** `backend/src/routes/auth.routes.cjs`
- **Finding:** `POST /api/admin/bootstrap-register` is a publicly accessible, unauthenticated endpoint. While protected by `ADMIN_BOOTSTRAP_KEY` and the first-admin count guard, it remains active in production deployments indefinitely.
- **Impact:** If `ADMIN_BOOTSTRAP_KEY` leaks AND admin count is somehow reset to zero (e.g., manual database deletion in a test environment), a fresh admin can be bootstrapped. Risk is low in production but the endpoint's permanent availability is unnecessary after initial setup.
- **Evidence:** `auth.routes.cjs`: `app.post('/api/admin/bootstrap-register', adminRegistrationLimiter, authController.bootstrapAdmin)`.
- **Remediation:** Add `ADMIN_BOOTSTRAP_DISABLED=true` environment flag that causes the endpoint to return 410 Gone after initial setup is confirmed.

**H-03: Newly Registered Admin Gets Immediate Full Access**
- **Files:** `admin_electron/renderer/src/App.tsx` (`handleRegistered`), `admin_electron/main/ipcHandlers.ts` (REGISTER handler)
- **Finding:** After `api.register(...)` succeeds, `App.tsx handleRegistered(result.user)` immediately calls `setViewState({ view: 'ADMIN_SHELL', user })`. A freshly registered admin with no operational context, no training confirmation, and no team assignment sees all 10 modules immediately.
- **Impact:** A newly registered admin (e.g., a new hire whose invite code was processed) immediately has access to Finance & Escrow Settlement and all other modules.
- **Evidence:** `App.tsx` lines: `const handleRegistered = useCallback((user: AdminUser) => { setViewState({ view: 'ADMIN_SHELL', user }); }, []);`
- **Remediation:** After registration, transition to `ASSIGNMENT_REQUIRED` state, not `ADMIN_SHELL` (Job 2.6).

**H-04: requireAdminRoles Is a No-Op**
- **File:** `backend/middleware/auth.cjs`
- **Finding:** `requireAdminRoles(...allowedAdminRoles) { return requireAdmin; }` — the function is documented as deprecated and passes through to `requireAdmin` unconditionally, ignoring all arguments.
- **Impact:** Any backend code that calls `requireAdminRoles('FINANCE_ADMIN')` provides zero additional authorization beyond `requireAdmin`. Any admin can satisfy this check. This creates a false sense of security for developers who may believe the specialized role arguments are being validated.
- **Evidence:** Direct code inspection of `auth.cjs` (VERIFIED).
- **Remediation:** Remove all callsites of `requireAdminRoles` and replace with `requireAdmin` to eliminate the false-security naming. Eventually replace with `requireModuleAccess()` (future job).

---

### MEDIUM

**M-01: Deferred Module Buttons Still Rendered and Clickable**
- **File:** `admin_electron/renderer/src/views/AdminShell.tsx`
- **Finding:** Deferred modules (Logistics, Payments, Sellers, Products, Buyer Support, Admin Team) are rendered in the DOM with `aria-disabled` attribute but remain visually present and clickable. Users can navigate to the placeholder screen.
- **Impact:** Not a direct security boundary violation — the backend is authoritative. Operationally, users may be confused by clicking a module and seeing a placeholder. Not exploitable.
- **Mitigation:** Acceptable for Job 2.5. The `active: boolean` flag provides adequate UX distinction between live and deferred modules.

**M-02: OtpChallengeView Exists Despite No Admin OTP**
- **Files:** `admin_electron/renderer/src/views/OtpChallengeView.tsx`, `admin_electron/renderer/src/App.tsx`
- **Finding:** `App.tsx` has an `OTP_CHALLENGE` view state and renders `OtpChallengeView`. However, the backend never sends an OTP challenge for `role='admin'` accounts (the admin OTP bypass is unconditional). The OTP challenge flow is therefore dead code for the admin application.
- **Impact:** Dead UI code. If backend behavior changes (e.g., OTP is later mandated for admins), this flow could be reactivated unexpectedly. Causes minor confusion during code review.
- **Recommendation:** Add a comment to `App.tsx` documenting this as intentional fallback code (in case backend OTP bypass is removed in a future security hardening), or remove it in a future cleanup job.

**M-03: Session Restoration Without Assignment Check**
- **File:** `admin_electron/main/ipcHandlers.ts` GET_SESSION handler
- **Finding:** Session restoration via stored safeStorage token only validates `role === 'admin'` — no assignment check occurs. A legacy admin with a stored valid token will bypass the `ASSIGNMENT_REQUIRED` state entirely and go directly to AdminShell.
- **Impact:** After Job 2.6 assignment system is implemented, stored session restoration must also check assignment status. Currently this gap means that the assignment gate can be bypassed by having a previously-authenticated session in safeStorage.
- **Remediation:** Add assignment check to GET_SESSION handler in Job 2.6.

**M-04: Python Admin Passes portal='buyer' for Admin Login**
- **File:** `admin_system/admin_app.py` `login()` method
- **Finding:** The Python app calls `POST /api/auth/login` with `portal='buyer'` when logging in admin accounts. The backend has an explicit allowance: `if normalizedPortal === 'buyer' && (role === 'buyer' || role === 'admin')` — admin is allowed through the buyer portal path.
- **Impact:** Architecturally inconsistent. Admin login should arguably use `portal='admin'` or omit the portal parameter. Technically correct due to the explicit backend allowance, but the portal='buyer' parameter for admin login is confusing and could cause issues if the portal validation logic changes.
- **Recommendation:** Update Python app to omit `portal` for admin login, or use `portal='admin'` if/when the backend adds an admin portal designation.

---

### LOW

**L-01: extractAdminUser Hardcodes admin_role='ADMIN'**
- **File:** `admin_electron/main/apiClient.ts` `extractAdminUser()`
- **Finding:** The `AdminUser` returned by `extractAdminUser()` always has `admin_role: 'ADMIN'` and `admin_department: null`, regardless of what the backend returned. If the backend were to return functional role data in the future, the Electron app would silently discard it.
- **Impact:** If functional roles are added to the backend response, the Electron app will not propagate them to the renderer without updating `extractAdminUser()`.
- **Recommendation:** When functional roles are implemented in Job 2.6, update `AdminUser` type and `extractAdminUser()` to pass through `team`, `functionalRole`, and `modules` fields.

**L-02: invite_department and code_department Columns Are Always NULL**
- **Files:** `schema.sql` `admin_invites` table, `schema.sql` `admin_codes` table, `AnalyticsService.cjs` `createTeamInvite()`
- **Finding:** Both `invite_department` (on `admin_invites`) and `code_department` (on `admin_codes`) exist as schema columns but are never populated by current code. They are vestigial from the Phase 1 department model which was retired by the Model A migration.
- **Impact:** Dead schema. No security impact. Creates confusion during schema review.
- **Recommendation:** Remove or repurpose these columns when the assignment system migration is implemented in Job 2.6.

---

### INFORMATIONAL

**I-01: Python Admin Has OTP Window for Admin Login**
- **File:** `admin_system/admin_app.py` `_prompt_admin_otp()`
- **Finding:** The Python app has an OTP challenge window that can be triggered if `otpRequired: true` is returned from `POST /api/auth/login`. Since the backend unconditionally bypasses OTP for `role='admin'`, this window is never triggered for admin accounts.
- **Impact:** Dead UI code in the Python app. No security impact. The Python app predates the Electron "no OTP for admin" architectural rule.

**I-02: Rate Limiter on Admin Registration Is Shared**
- **File:** `backend/src/routes/auth.routes.cjs` `adminRegistrationLimiter`
- **Finding:** Both `POST /api/admin/bootstrap-register` and `POST /api/admin/register` share the same `adminRegistrationLimiter` namespace (6 attempts/hour per email).
- **Impact:** Minor — could cause interference if both paths are needed simultaneously in the same environment. Not a practical concern in production (bootstrap is used once, then blocked).

**I-03: admin_invites.created_by Is NOT NULL — Positive Audit Constraint**
- **File:** `schema.sql` `admin_invites` table
- **Finding:** `admin_invites.created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
- **Impact:** Positive. You cannot delete an admin account that created invites, preserving the audit trail. This is the correct behavior and should be maintained.

**I-04: Password Reset for Admin Accounts**
- **Finding:** The standard password reset flow (`POST /api/auth/forgot-password`) is available for admin accounts. Admin accounts have `email_verification_status` but the reset flow uses email delivery. Admins should be aware of this vector in their operational security practices.
- **Impact:** Informational. The password reset flow is standard and secured by the same JWT lifecycle as all other accounts.

---

## 19. Job 2.5 Compatibility Assessment

### COMPATIBLE (no changes needed)

| Component | Assessment |
|---|---|
| `ipcHandlers.ts` — LOGIN handler | COMPATIBLE: Assignment check can be added after `extractAdminUser()` without restructuring |
| `ipcHandlers.ts` — GET_SESSION handler | COMPATIBLE: Assignment check can be added after role validation |
| `ipcHandlers.ts` — LOGOUT handler | COMPATIBLE: No changes needed |
| `ipcHandlers.ts` — DASHBOARD_GET_OVERVIEW | COMPATIBLE: No internal changes needed |
| `ipcHandlers.ts` — ORDERS_LIST, ORDERS_UPDATE_STATUS | COMPATIBLE: No internal changes needed |
| `ipcHandlers.ts` — DISPUTES_LIST, DISPUTES_GET, DISPUTES_UPDATE | COMPATIBLE: No internal changes needed |
| `ipcHandlers.ts` — USERS_LIST, USERS_VERIFY | COMPATIBLE: No internal changes needed |
| `apiClient.ts` — login, getMe, logout | COMPATIBLE: No changes needed |
| `apiClient.ts` — all Job 2.5 operational methods | COMPATIBLE: No changes needed |
| `secureStore.ts` | COMPATIBLE: No changes needed |
| `LoginView.tsx` | COMPATIBLE: No changes needed |
| `DashboardView.tsx` | COMPATIBLE: No changes needed |
| `OrdersView.tsx` | COMPATIBLE: No changes needed |
| `DisputesView.tsx` | COMPATIBLE: No changes needed |
| `UsersView.tsx` | COMPATIBLE: No changes needed |
| `backend /api/admin/overview` | COMPATIBLE: Module-level guard can be added in future |
| `backend /api/admin/orders, disputes, users` | COMPATIBLE: Module-level guard can be added in future |
| All existing Job 2.4 and Job 2.5 tests | COMPATIBLE: New assignment tests needed, existing tests unaffected |

### REQUIRES CHANGE (for future assignment implementation in Job 2.6)

| Component | Required Change |
|---|---|
| `ipc-contracts.ts` — `AdminUser` type | Add optional: `team`, `functionalRole`, `modules`, `permissionLevels`, `assignmentStatus` |
| `ipc-contracts.ts` — `SessionResult` | Add optional `adminAssignment` field to authenticated case |
| `ipc-contracts.ts` — `LoginResult` | Add `ASSIGNMENT_REQUIRED` status variant |
| `ipc-contracts.ts` — `ADMIN_CHANNELS` | Add: `ASSIGNMENT_GET`, `ASSIGNMENT_ACCEPT` channels |
| `ipc-contracts.ts` — `ErrorCode` | Add: `ASSIGNMENT_REQUIRED`, `NO_ASSIGNMENT` |
| `App.tsx` — ViewState | Add `ASSIGNMENT_REQUIRED` state |
| `App.tsx` — startup and login flows | Add assignment check routing |
| `AdminShell.tsx` — navigation | Filter `NAV_TEAMS` and `ALL_MODULES` based on assignment |
| `ipcHandlers.ts` — GET_SESSION | Add assignment lookup after role validation |
| `ipcHandlers.ts` — LOGIN | Add assignment lookup before session save |
| `ipcHandlers.ts` — REGISTER | Transition to ASSIGNMENT_REQUIRED after registration |
| `apiClient.ts` — `extractAdminUser()` | Pass through team/role data from backend when available |

### FUTURE ONLY (backend work, not in scope for current Electron jobs)

| Component | Future Requirement |
|---|---|
| `backend/middleware/auth.cjs` | Add `requireModuleAccess()` guard function |
| `schema.sql` | Add `admin_assignments` table |
| `schema.sql` | Add `is_team_leader`, `team_leader_team` columns to `users` |
| `admin_invites` table | Add `team`, `functional_role`, `modules`, `permission_levels` columns |
| `admin_codes` table | Consider adding `intended_email` for binding (matching `admin_invites`) |
| `/api/auth/me` | Add `adminAssignment` field to response for admin users |
| New: `GET /api/admin/assignment/me` | Returns current admin's assignment context |
| New: `POST /api/admin/assignment/accept` | Accepts invite code, creates assignment record |
| `AnalyticsService.cjs` `canGenerateAdminInvites()` | Restrict to Team Leaders (own team) and Platform Administrators |

---

## 20. Recommended Next Job

### Job 2.6: Admin Assignment & Module Access Enforcement

**Objective:** Implement the `ASSIGNMENT_REQUIRED` state and assignment-gated module access in the Electron application, and lay the backend foundation for assignment-based authorization.

### Phase A — Electron Assignment Gate

1. Add `ASSIGNMENT_REQUIRED` view state to `App.tsx` view state machine
2. Create `AssignmentRequiredView.tsx` — invitation code entry form with backend code validation
3. Add assignment check to `GET_SESSION` IPC handler (after role validation, before returning `authenticated: true`)
4. Add assignment check to `LOGIN` IPC handler (after `extractAdminUser()`, before saving session)
5. Add `adminAssignment` optional field to `AdminUser` and `SessionResult` types in `ipc-contracts.ts`
6. Add `ASSIGNMENT_GET` and `ASSIGNMENT_ACCEPT` IPC channels
7. Add `ASSIGNMENT_REQUIRED` status to `LoginResult` union type
8. Implement assignment acceptance IPC handler that calls `POST /api/admin/assignment/accept`
9. Update `AdminShell.tsx` to filter `NAV_TEAMS` based on assignment (show only assigned team)
10. Implement access denied view for unauthorized module navigation attempts

### Phase B — Backend Assignment Foundation

1. Create `admin_assignments` table (see Section 15.1 schema)
2. Extend `admin_invites` with `team`, `functional_role`, `modules`, `permission_levels` columns
3. Add `POST /api/admin/assignment/accept` endpoint
4. Add `GET /api/admin/assignment/me` endpoint
5. Update `GET /api/auth/me` to include `adminAssignment` context in response for admin users
6. Stub `requireModuleAccess()` middleware (even if not yet applied to all routes)

### Phase C — Navigation Enforcement

1. AdminShell renders only assigned team's section in sidebar DOM
2. `ASSIGNMENT_REQUIRED` screen shown to all legacy admins and newly registered admins
3. Backend returns 403 for API calls to modules outside the admin's assignment
4. Direct IPC calls for unauthorized modules return `FORBIDDEN` error code

### Explicitly Deferred to Future Jobs (out of scope for Job 2.6)

- Team Leader invite authority and team roster management
- Platform Administrator bootstrap controlled mechanism
- Cross-team collaboration (Case Dockets, RFIs)
- Admin team messaging
- Financial authorization decoupling in `OrderService.cjs`
- Unified audit logging (`logAdminAction` utility)
- Trust score or risk flag integration with admin accounts

---

## 21. Implementation Boundary

### CURRENT — Exists in Repository Today (VERIFIED)

| Capability | Status | Evidence |
|---|---|---|
| Direct admin login, no OTP | VERIFIED | `AuthService.cjs` login admin bypass |
| JWT stored in Electron safeStorage | VERIFIED | `secureStore.ts` |
| `/api/auth/me` server-authoritative session | VERIFIED | `ipcHandlers.ts` GET_SESSION |
| 401 evicts session, 403 preserves session | VERIFIED | `ipcHandlers.ts` handleAuthenticated() |
| admin_invites: email binding, hashing, single-use, revocation | VERIFIED | `schema.sql`, `UserRepository.cjs` |
| admin_codes: hashing, single-use, revocation | VERIFIED | `schema.sql`, `UserRepository.cjs` |
| Bootstrap registration (key-protected, first-only) | VERIFIED | `AuthService.cjs bootstrapAdmin()` |
| requireAdmin middleware | VERIFIED | `backend/middleware/auth.cjs` |
| All 10 admin modules accessible to all admins | VERIFIED — PROBLEM | `AdminShell.tsx` |
| All `/api/admin/*` guarded by requireAdmin only | VERIFIED — INSUFFICIENT | All admin routes |
| requireAdminRoles is no-op | VERIFIED — RISK | `auth.cjs requireAdminRoles()` |

### PROPOSED — Job 2.6 Implementation

| Capability | Target |
|---|---|
| `ASSIGNMENT_REQUIRED` view state in Electron | Phase A |
| Assignment check after authentication | Phase A |
| `admin_assignments` database table | Phase B |
| `/api/admin/assignment/*` endpoints | Phase B |
| `/api/auth/me` returns assignment context | Phase B |
| AdminShell module filtering | Phase C |
| `requireModuleAccess()` middleware stub | Phase B |

### FUTURE — Post-Job 2.6

| Capability | Future Job |
|---|---|
| Team Leader invite authority restriction | Post-2.6 |
| Platform Administrator governance | Post-2.6 |
| Case Dockets backend API | Post-2.6 |
| Admin team messaging (Socket.IO namespace) | Post-2.6 |
| Financial authorization decoupling in `OrderService.cjs` | Post-2.6 |
| Centralized `logAdminAction` audit utility | Post-2.6 |

---

## 22. Verification Plan

### Unassigned Admin Tests (Job 2.6)

```
1. Login with valid admin credentials
   → Login succeeds, JWT issued
   → /api/auth/me called successfully
   → /api/admin/assignment/me returns { status: 'ASSIGNMENT_REQUIRED' }
   → Electron transitions to ASSIGNMENT_REQUIRED view, NOT AdminShell

2. Session restore with stored token, no assignment
   → GET_SESSION validates token via /api/auth/me
   → Assignment check finds no record
   → Returns { authenticated: false, reason: 'ASSIGNMENT_REQUIRED' }
   → Electron shows ASSIGNMENT_REQUIRED view

3. IPC call for dashboard with unassigned admin token
   → Should return FORBIDDEN or ASSIGNMENT_REQUIRED error
   → Electron shows inline error, not data

4. Direct API call GET /api/admin/overview with unassigned admin token
   → Should return 403 { message: 'Module access not authorized' }
   → (After requireModuleAccess() is applied)
```

### Assigned Admin Tests (Job 2.6)

```
1. Admin submits valid invite code on ASSIGNMENT_REQUIRED screen
   → Backend resolves: team, functionalRole, modules, permissionLevels
   → Backend creates admin_assignments record
   → Electron transitions to AdminShell

2. AdminShell with Team 1 assignment
   → Sidebar renders: Team 1 — Fulfillment & Logistics section only
   → Other four team sections NOT in DOM
   → Orders and Logistics nav items visible

3. Assigned module API call (orders for Team 1 admin)
   → Succeeds with data

4. Attempt to navigate to Payments module (not assigned)
   → Electron shows access denied view in content area
   → IPC call for dashboard/payments data returns FORBIDDEN
```

### Unauthorized Module Tests (Job 2.6)

```
1. Team 1 (Fulfillment) admin attempts GET /api/admin/escrow
   → 403 { message: 'Module access not authorized: payments' }

2. Team 1 admin attempts to navigate to Payments in Electron sidebar
   → Module section not rendered (or access denied view if navigated directly)

3. Team 4 (Finance) admin attempts GET /api/admin/orders
   → 403 { message: 'Module access not authorized: orders' }

4. Direct IPC call for unauthorized module
   → Returns { success: false, error: { code: 'FORBIDDEN', message: '...' } }
```

### Invitation Tests (Job 2.6)

```
1. Valid invite code (admin_invites, email-bound, unexpired, unused)
   → Code resolves correct team/role/modules → assignment created

2. Expired invite code
   → 400 error → no assignment created

3. Revoked invite code
   → 400 error → no assignment created

4. Already-used invite code
   → 400 error → no assignment created

5. Wrong email submitting email-bound invite
   → 400 error → no assignment created

6. Valid admin_codes (hash-only, not email-bound)
   → Any person with code can redeem → assignment created
   → Email check NOT performed (confirmed by current findAccessCode() query)

7. User attempts to submit team parameter with code acceptance
   → Backend ignores user-submitted team, uses code-resolved team
   → Assignment record has code-derived team regardless of submitted value
```

### Session Tests (Job 2.6)

```
1. 401 response from /api/auth/me
   → secureStore.clearSession() called
   → { authenticated: false, reason: 'SESSION_INVALID' }
   → App transitions to LOGIN view

2. 403 response from module endpoint
   → Session preserved (NOT cleared)
   → FORBIDDEN error returned to renderer
   → Inline FORBIDDEN banner shown in AdminShell

3. Assignment revoked between sessions
   → Next GET_SESSION → /api/auth/me succeeds (role still 'admin')
   → Assignment check → no active assignment record
   → Returns { authenticated: false, reason: 'ASSIGNMENT_REQUIRED' }

4. Admin suspended (assignment status = 'SUSPENDED')
   → Assignment check → status !== 'ACTIVE'
   → Returns { authenticated: false, reason: 'ASSIGNMENT_REQUIRED' } or dedicated SUSPENDED reason

5. Backend unavailable during GET_SESSION
   → secureStore credential preserved (INV-07)
   → { authenticated: false, reason: 'BACKEND_UNAVAILABLE' }
   → App shows LOGIN view with connectivity warning

6. Network error during assignment check (after role validated)
   → Should be treated as BACKEND_UNAVAILABLE (session preserved)
   → NOT as ASSIGNMENT_REQUIRED (network failure is not a definitive assignment denial)
```

---

## 23. Final Acceptance Checklist

- [x] Current Admin login flow fully traced (Section 2)
- [x] Current Admin registration flow fully traced (Section 3)
- [x] Bootstrap registration verified (Section 5)
- [x] Invitation/code behavior verified (Section 4)
- [x] Admin Team endpoints inspected (Section 8.5)
- [x] Database admin fields/tables inspected (Sections 4, 9)
- [x] Legacy Admin account states identified (Section 6)
- [x] Electron assignment gap precisely identified (Section 7)
- [x] Backend authorization gap precisely identified (Section 8)
- [x] Unassigned Admin behavior formally defined (Section 10)
- [x] Assignment Required UX defined (Section 11)
- [x] Invitation authority defined (Sections 4.3, 11)
- [x] Team-selection security defined (Section 12)
- [x] Team Leader boundaries defined (Section 16)
- [x] Platform Administrator boundaries defined (Section 17)
- [x] Job 2.5 compatibility assessed (Section 19)
- [x] Security findings severity-rated (Section 18)
- [x] Future implementation scope defined (Section 20)
- [x] Verification/test strategy defined (Section 22)
- [x] No application code modified
- [x] No database changes made
- [x] No Python changes made
- [x] No Buyer/Seller changes made
- [x] No Job 2.6 implementation started
