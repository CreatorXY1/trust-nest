# Job 2.6: TrustNest Admin Assignment & Module Access Enforcement Implementation Plan

> **Document:** Job 2.6 — Implementation Plan  
> **Source of Truth:** [`docs/Job_2.6.1_Admin_Authorization_Model.md`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/docs/Job_2.6.1_Admin_Authorization_Model.md)  
> **Prerequisites Completed:** Job 2.5.1 (Review), Job 2.6.1 (Specification)  
> **Status:** PASS — IMPLEMENTATION-READY  

---

## 1. Architectural Foundations & Evaluation Model

This plan operationalizes **Governed Model A**, resolving the critical security gaps (C-01: unrestricted admin operational access; C-02: unrestricted invitation generation) identified in Job 2.5.1.

### 1.1 The Canonical Authorization Sequence

Every operational request against the TrustNest administrative system must traverse the strict 9-step evaluation pipeline:

```text
1. Authentication (valid JWT signature, valid session, unexpired token)
         ↓
2. Admin Identity (users.role === 'admin')
         ↓
3. ACTIVE Assignment (admin_assignments.status === 'ACTIVE')
         ↓
4. Canonical Team Policy (team ∈ VALID_TEAMS)
         ↓
5. Canonical Functional-Role Policy (role ∈ CANONICAL_ROLES)
         ↓
6. Valid Module Scope (moduleId ∈ Effective Modules)
         ↓
7. Effective Permission (permission ∈ Effective Permissions)
         ↓
8. Action-Specific Route Invariants (serverRequiredTeam === assignment.team)
         ↓
9. ALLOW / DENY
```

### 1.2 Canonical Intersection Invariants

```text
Effective Permissions = Granted Permissions ∩ Canonical Team/Role Policy
Effective Modules     = Assigned Modules ∩ Canonical Team/Role Module Policy
```

- **Stored Grants Are Capabilities, Not Authority:** Stored JSONB permissions and stored module text arrays represent grants issued at assignment creation time. They **never** constitute the ultimate authorization boundary.
- **Canonical Policy Is Authoritative:** If a stored JSONB array contains `escrow.release` for an admin whose assigned team is `MERCHANT_AND_CATALOG`, the permission is stripped out during canonical intersection.
- **Runtime Module Authorization Contract:** `requireModuleAccess(moduleId)` validates:
  1. `req.adminAssignment.status === 'ACTIVE'`
  2. `moduleId ∈ req.adminAssignment.modules` (assigned grant)
  3. `moduleId ∈ CANONICAL_MODULES[req.adminAssignment.team]` (canonical team ownership)
  4. `moduleId ∈ CANONICAL_ROLE_MODULES[req.adminAssignment.functional_role]` (role compatibility)

---

## 2. Platform Administrator Bootstrap vs. Ordinary Admin Invitations

The plan strictly separates **Ordinary Admin Invitations** from **Platform Administrator Designation**.

### 2.1 The Delegation Authority Matrix

| Role | May Generate Invites? | Allowed Target Teams | Allowed Target Roles | Required Permission / Authority |
|---|---|---|---|---|
| `TEAM_MEMBER` | **NO** | None | None | None (attempt → HTTP 403) |
| `TEAM_LEADER` | **YES** | **Own active team only** | `TEAM_MEMBER` **only** | `admin.invite.generate` (scoped to own team) |
| `PLATFORM_ADMINISTRATOR` | **YES** | Any approved admin team | `TEAM_MEMBER`, `TEAM_LEADER` (if no active TL) | `admin.invite.generate` (broad admin scope) |
| `PLATFORM_ADMINISTRATOR` | **YES (Privileged)** | `PLATFORM_GOVERNANCE` | `PLATFORM_ADMINISTRATOR` | `admin.assignment.manage` (**separate authority**) |

### 2.2 Critical Invariants for Delegation:

1. **`admin.invite.generate` ≠ Arbitrary Role Creation:**
   Holding `admin.invite.generate` grants only the capability to create invitations within the caller's authorized delegation scope:
   - A `TEAM_LEADER` holding `admin.invite.generate` can **only** invite `TEAM_MEMBER` for their own assigned team (`target_team === caller.team`).
   - A `TEAM_LEADER` can **never** invite a `TEAM_LEADER` (INV-M) or a `PLATFORM_ADMINISTRATOR` (INV-O, INV-V). Any such attempt is rejected with HTTP 403.
2. **The First Platform Administrator Bootstrap Contract:**
   - Execution: `node scripts/designate-platform-admin.cjs <email>` directly on the server host (INV-T).
   - Environmental Boundaries:
     - Trusted server-side bootstrap mechanism **only**.
     - MUST NOT be exposed through any HTTP API route.
     - MUST NOT be accessible via the Electron renderer or IPC bridge.
     - MUST NOT be callable through ordinary Admin self-service.
     - MUST NOT be usable by `TEAM_MEMBER` or `TEAM_LEADER`.
   - Resulting State:
     - `users.role = 'admin'`
     - `admin_assignments.status = 'ACTIVE'`
     - `admin_assignments.team = 'PLATFORM_GOVERNANCE'`
     - `admin_assignments.functional_role = 'PLATFORM_ADMINISTRATOR'`
     - `admin_assignments.modules = CANONICAL_MODULES['PLATFORM_GOVERNANCE']`
     - `admin_assignments.permissions = CanonicalPolicy('PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR')`
     - `admin_assignments.assigned_by = NULL` (System Bootstrap)
   - Idempotency & Failure Handling:
     - Target email not found → Exit code 1 (`Error: No account found for email`).
     - Target user is not an admin (`role !== 'admin'`) → Exit code 1 (`Error: User is not an admin`).
     - Target already active Platform Administrator → Idempotent success (logs notice, exits 0).
     - Target has active assignment on another team → Fails closed with exit code 1 (`Error: Active assignment already exists; explicit reassignment required`).

### 2.3 Explicit Platform Administrator Designation Contract (`POST /api/admin/assignments`)

Designating a `PLATFORM_ADMINISTRATOR` at runtime is **strictly governed** and must never be treated as an implicit side effect of ordinary invitation generation:

1. **Caller Requirement:** Caller must possess an `ACTIVE` assignment with `functional_role = 'PLATFORM_ADMINISTRATOR'` and `team = 'PLATFORM_GOVERNANCE'`.
2. **Explicit Required Permission:** Caller must hold `admin.assignment.manage`, enforced via:
   ```javascript
   requirePermissionCheck('admin.assignment.manage', 'PLATFORM_GOVERNANCE')
   ```
3. **Mandatory Target Constraints:**
   - When designating a `PLATFORM_ADMINISTRATOR`, `target_functional_role` MUST be `'PLATFORM_ADMINISTRATOR'`.
   - `target_team` MUST be `'PLATFORM_GOVERNANCE'`. Any attempt to designate a Platform Administrator under any other team is rejected with HTTP 400 Bad Request.
   - `target_modules` and `target_permissions` are strictly validated against `CANONICAL_MODULES['PLATFORM_GOVERNANCE']` and `CanonicalPolicy('PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR')`.
4. **Denial for Non-Platform Administrators:**
   - Any `TEAM_LEADER` or `TEAM_MEMBER` calling `POST /api/admin/assignments` receives immediate HTTP 403 Forbidden (`PERMISSION_DENIED` or `FORBIDDEN_ROLE_BOUNDARY`).
5. **Prohibition Against Generic/Unrestricted Assignment Endpoint Behavior:**
   - `POST /api/admin/assignments` is **not** a generic unrestricted backdoor.
   - It cannot be used to bypass canonical policies, inject arbitrary permissions, or assign unowned modules.
   - All operations are executed within a database transaction, enforce single-active-assignment-per-admin (INV-A), and record full provenance (`assigned_by = req.user.id`, `assigned_at = NOW()`) in the audit log.

---

## 3. Resolution of `admin_team.view` & Team-Scoped Management

The architecture resolves team visibility by enforcing **server-side scope constraints** on the `admin_team` module and endpoints (`GET /api/admin/team/invites`, `GET /api/admin/team/members`):

### 3.1 Architectural Answers to Team Management Scoping:
1. **Does `TEAM_LEADER` possess `admin_team.view`?**  
   Yes. `TEAM_LEADER` across all functional teams possesses `admin_team.view` as a canonical capability, but it is **strictly own-team scoped**.
2. **Is it own-team scoped?**  
   Yes. The server-side query automatically binds to `WHERE team = req.adminAssignment.team`.
3. **Can a `TEAM_LEADER` view another team's members or invites?**  
   **No.** Cross-team inspection is strictly prohibited.
4. **Can a `TEAM_LEADER` access `/api/admin/team/invites` for another team?**  
   **No.** If a `TEAM_LEADER` submits `?team=XYZ` where `XYZ !== req.adminAssignment.team`, the server returns HTTP 403 `FORBIDDEN_TEAM_BOUNDARY`.
5. **Can a `TEAM_LEADER` access `/api/admin/team/members` for another team?**  
   **No.** Returns HTTP 403 `FORBIDDEN_TEAM_BOUNDARY`.
6. **What authorization rule prevents cross-team access?**  
   Server-side scope validation middleware:
   ```javascript
   if (req.adminAssignment.functional_role === 'TEAM_LEADER') {
     if (req.query.team && req.query.team !== req.adminAssignment.team) {
       return res.status(403).json({
         error: 'Team Leaders may only access their own team roster and invites',
         code: 'FORBIDDEN_TEAM_BOUNDARY',
       });
     }
     req.scopedTeam = req.adminAssignment.team; // Force query scope
   }
   ```
7. **What does `PLATFORM_ADMINISTRATOR` receive?**  
   Global directory and invite visibility across all approved teams (`req.scopedTeam = req.query.team || null`).
8. **What does `TEAM_MEMBER` receive?**  
   **HTTP 403 Forbidden.** `TEAM_MEMBER` does not hold `admin_team.view` and cannot access staff directories or pending invitations.

---

## 4. Phase 2 — Database Foundation & Migration Strategy

### 4.1 Database Migration Compatibility & Preflight Strategy

Before executing DDL changes, a dedicated preflight script ([`scripts/preflight-assignment-migration.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/scripts/preflight-assignment-migration.cjs)) must inspect existing database records and schema:

1. **Schema Inspection:** Detect existing tables, columns, constraints, and indexes on `users`, `admin_codes`, and `admin_invites`.
2. **Legacy Data Audit:**
   - Count active admin users in `users WHERE role = 'admin'`.
   - Inspect existing rows in `admin_codes` and `admin_invites`.
   - Verify if any unexpired legacy codes have missing hashes or malformed fields.
3. **Separation of Schema Migration vs. Authorization Data Migration:**
   - **Schema Migration (DDL):** Creates `admin_assignments`, unique indexes, and adds nullable `target_*` and `intended_email` columns. DDL execution is non-destructive.
   - **Authorization Data Migration (Fail-Closed):**  
     Existing admin accounts in `users` are **never** automatically assigned arbitrary teams or roles. Silently guessing an admin's team would create severe privilege escalation risks.  
     **Invariant:** All existing legacy admins remain `users.role = 'admin'` with **no active assignment row**, placing them into `ASSIGNMENT_REQUIRED` upon their next login. They must be explicitly assigned via the Platform Administrator bootstrap or assigned via new email-bound invitation codes.
4. **Preflight Fail-Closed Gate:** If preflight discovers corrupted rows, duplicate emails on conflicting admin records, or constraint violations, the migration aborts immediately without modifying schemas.

### 4.2 DDL Specifications

#### A. Table: `admin_assignments`
```sql
CREATE TABLE admin_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    team TEXT NOT NULL CHECK (team IN (
        'FULFILLMENT_AND_LOGISTICS',
        'TRUST_SAFETY_AND_RESOLUTION',
        'MERCHANT_AND_CATALOG',
        'FINANCE_AND_ESCROW',
        'PLATFORM_GOVERNANCE'
    )),
    functional_role TEXT NOT NULL CHECK (functional_role IN (
        'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
    )),
    modules TEXT[] NOT NULL DEFAULT '{}',
    permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN (
        'ACTIVE', 'SUSPENDED', 'REVOKED'
    )),
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    invite_id UUID REFERENCES admin_invites(id) ON DELETE SET NULL,
    code_id UUID REFERENCES admin_codes(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    suspended_at TIMESTAMPTZ,
    suspended_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);
```

#### B. Database Constraints & Invariants
```sql
-- INV-A: At most one ACTIVE assignment per admin
CREATE UNIQUE INDEX idx_one_active_per_admin
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';

-- INV-M: At most one ACTIVE Team Leader per functional team
CREATE UNIQUE INDEX idx_one_active_team_leader_per_team
    ON admin_assignments (team, functional_role)
    WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER';

CREATE INDEX idx_admin_assignments_user_active
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';
CREATE INDEX idx_admin_assignments_team_active
    ON admin_assignments (team) WHERE status = 'ACTIVE';
CREATE INDEX idx_admin_assignments_team_role_active
    ON admin_assignments (team, functional_role) WHERE status = 'ACTIVE';
```

#### C. Modifications to `admin_invites` and `admin_codes`
```sql
ALTER TABLE admin_invites
    ADD COLUMN IF NOT EXISTS target_team TEXT
        CHECK (target_team IS NULL OR target_team IN (
            'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION',
            'MERCHANT_AND_CATALOG','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
        )),
    ADD COLUMN IF NOT EXISTS target_functional_role TEXT
        CHECK (target_functional_role IS NULL OR target_functional_role IN (
            'TEAM_MEMBER','TEAM_LEADER','PLATFORM_ADMINISTRATOR'
        )),
    ADD COLUMN IF NOT EXISTS target_modules TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS target_permissions JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS created_by_team TEXT,
    ADD COLUMN IF NOT EXISTS created_by_role TEXT;

ALTER TABLE admin_codes
    ADD COLUMN IF NOT EXISTS target_team TEXT
        CHECK (target_team IS NULL OR target_team IN (
            'FULFILLMENT_AND_LOGISTICS','TRUST_SAFETY_AND_RESOLUTION',
            'MERCHANT_AND_CATALOG','FINANCE_AND_ESCROW','PLATFORM_GOVERNANCE'
        )),
    ADD COLUMN IF NOT EXISTS target_functional_role TEXT
        CHECK (target_functional_role IS NULL OR target_functional_role IN (
            'TEAM_MEMBER','TEAM_LEADER','PLATFORM_ADMINISTRATOR'
        )),
    ADD COLUMN IF NOT EXISTS target_modules TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS target_permissions JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS intended_email TEXT,  -- NULL permitted for legacy codes only
    ADD COLUMN IF NOT EXISTS created_by_team TEXT,
    ADD COLUMN IF NOT EXISTS created_by_role TEXT;
```

### 4.3 `admin_codes.intended_email` Nullability & Runtime Enforcement (INV-P, INV-Q)

1. **Database Schema Nullability:** The column `intended_email` remains nullable (`TEXT NULL`) in the DDL to maintain backward compatibility with existing legacy records without causing migration failure.
2. **Runtime Enforcement on New Code Generation:**
   - The service layer strictly enforces that **every newly created admin code MUST have `intended_email` provided**.
   - Attempting to generate a code with missing, empty, or invalid `intended_email` is rejected immediately with HTTP 400 Bad Request.
3. **Legacy Code Restrictions:**
   - Existing legacy codes with `intended_email IS NULL` are compatibility-only.
   - They may be used solely for identity admission during registration (`users.role = 'admin'`).
   - They **cannot** be used to create `TEAM_LEADER` or `PLATFORM_ADMINISTRATOR` assignments (INV-Q).
   - If a legacy code lacks target metadata, the redeeming user enters `ASSIGNMENT_REQUIRED`.

---

## 5. Phase 3 — Backend Assignment & Authorization Engine

### 5.1 Transaction-Safe Assignment Acceptance Endpoint

`POST /api/admin/assignment/accept` redeems an invite/code atomically:

```text
BEGIN TRANSACTION;

1. Authenticate Current User: Validate JWT; confirm users.role === 'admin'.
2. Lock Code Row: SELECT * FROM admin_invites (or admin_codes) WHERE code = $1 FOR UPDATE;
3. Validate Expiration & Usage: Code exists, expires_at > NOW(), not revoked, used_count < max_uses.
4. Validate Email Binding (INV-P):
   - For new codes: verify intended_email is populated.
   - Verify intended_email.toLowerCase() === req.user.email.toLowerCase().
5. Validate Target Attributes: target_team and target_functional_role are valid canonical enums.
6. Validate Canonical Policy (INV-N):
   - target_modules ⊆ CANONICAL_MODULES[target_team]
   - target_permissions ⊆ CanonicalPolicy(target_team, target_functional_role)
7. Validate Creator Delegation Authority (INV-O, INV-V):
   - If target_functional_role === 'PLATFORM_ADMINISTRATOR', creator must be a PLATFORM_ADMINISTRATOR with admin.assignment.manage.
   - If creator was TEAM_LEADER, target_team must equal creator.team and target_functional_role must be TEAM_MEMBER.
8. Validate Assignment State (INV-A):
   - Query admin_assignments WHERE user_id = req.user.id AND status = 'ACTIVE' FOR UPDATE.
   - If active assignment already exists, ROLLBACK and return 409 Conflict.
9. Validate Team Leader Uniqueness (INV-M):
   - If target_functional_role === 'TEAM_LEADER', query admin_assignments WHERE team = target_team AND functional_role = 'TEAM_LEADER' AND status = 'ACTIVE'.
   - If active TL already exists, ROLLBACK and return 409 Conflict.
10. Insert New Active Assignment:
    INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status, assigned_by, invite_id, code_id)
    VALUES (req.user.id, target_team, target_functional_role, validated_modules, validated_permissions, 'ACTIVE', creator_id, invite_id, code_id);
11. Update Code/Invite Status: Increment usage count or mark consumed.
12. COMMIT;
```

### 5.2 Concurrency Backstop
If two requests concurrently attempt step 9, the database partial unique index `idx_one_active_team_leader_per_team` guarantees that the second write fails with error code `23505` (`unique_violation`). The transaction rolls back and returns HTTP 409 Conflict safely.

### 5.3 Server-Defined Route Invariants for `requirePermissionCheck`
The second argument in `requirePermissionCheck(permission, serverRequiredTeam?)` is an immutable route invariant hardcoded in route definitions, **never** a client-controlled parameter:

```javascript
router.post(
  '/api/admin/escrow/release',
  auth,
  requireModuleAccess('payments'),
  requirePermissionCheck('escrow.release', 'FINANCE_AND_ESCROW'), // Immutable route invariant
  controller.releaseEscrow
);
```

---

## 6. Phase 3.x — Complete `/api/admin/*` Route Inventory & Classification

A repository-based audit of all route files in `backend/src/routes/` confirms the following exact counts:

```text
Existing `/api/admin/*` routes discovered:  50
  - Existing active routes (X):              49
  - Existing deprecated route (Z):            1  (POST /api/admin/team/generate-code-it)
New Job 2.6 routes (Y):                       3  (GET /api/admin/assignment/me, POST /api/admin/assignment/accept, POST /api/admin/assignments)
──────────────────────────────────────────────────────────
Total classified `/api/admin/*` routes (N):  53  (49 + 3 + 1 = 53)
```

### Complete Route Inventory Table:

| # | Route | Method | File | Status | Classification | Required Module / Team / Permission / Invariant |
|---|---|---|---|---|---|---|
| 1 | `/api/admin/bootstrap-register` | POST | `auth.routes.cjs` | Existing | `AUTHENTICATED_ADMIN` | Rate-limited bootstrap identity registration |
| 2 | `/api/admin/register` | POST | `auth.routes.cjs` | Existing | `AUTHENTICATED_ADMIN` | Rate-limited identity registration + code |
| 3 | `/api/admin/assignment/me` | GET | `adminAssignment.routes.cjs` | **NEW** | `AUTHENTICATED_ADMIN` | Returns current user assignment or unassigned status |
| 4 | `/api/admin/assignment/accept` | POST | `adminAssignment.routes.cjs` | **NEW** | `AUTHENTICATED_ADMIN` | Transaction-safe assignment code redemption |
| 5 | `/api/admin/overview` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `dashboard` (all active assigned admins) |
| 6 | `/api/admin/orders` | GET | `order.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `orders`, Team: `FULFILLMENT_AND_LOGISTICS` |
| 7 | `/api/admin/orders/:id/status` | PATCH | `order.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `orders.update_status`, Team: `FULFILLMENT_AND_LOGISTICS` |
| 8 | `/api/admin/logistics/summary` | GET | `order.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `logistics`, Team: `FULFILLMENT_AND_LOGISTICS` |
| 9 | `/api/admin/orders/:id/logistics` | POST | `order.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `logistics.update`, Team: `FULFILLMENT_AND_LOGISTICS` |
| 10 | `/api/admin/disputes/analytics` | GET | `dispute.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 11 | `/api/admin/disputes` | GET | `dispute.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 12 | `/api/admin/disputes/:id` | GET | `dispute.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 13 | `/api/admin/disputes/:id` | PATCH | `dispute.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `disputes.update_status`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 14 | `/api/admin/disputes/:id/resolve` | POST | `dispute.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `disputes.resolve`, Team: `TRUST_SAFETY_AND_RESOLUTION` TL |
| 15 | `/api/admin/disputes/:id/appeal/resolve` | POST | `dispute.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `disputes.resolve_appeal`, Team: `TRUST_SAFETY_AND_RESOLUTION` TL |
| 16 | `/api/admin/buyer-support/summary` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `buyer_support`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 17 | `/api/admin/risk/dashboard` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 18 | `/api/admin/risk/flags` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 19 | `/api/admin/risk/flags/:id` | PATCH | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `disputes.update_status`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 20 | `/api/admin/trust/analytics` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `disputes`, Team: `TRUST_SAFETY_AND_RESOLUTION` |
| 21 | `/api/admin/verifications` | GET | `verification.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `sellers`, Team: `MERCHANT_AND_CATALOG` |
| 22 | `/api/admin/verifications/:id` | GET | `verification.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `sellers`, Team: `MERCHANT_AND_CATALOG` |
| 23 | `/api/admin/verifications/:id/documents/:documentId` | GET | `verification.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `sellers`, Team: `MERCHANT_AND_CATALOG` |
| 24 | `/api/admin/verifications/:id/review` | PATCH | `verification.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `sellers.review_verification`, Team: `MERCHANT_AND_CATALOG` |
| 25 | `/api/admin/verifications/:id/suspend` | PATCH | `verification.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `sellers.suspend_verification`, Team: `MERCHANT_AND_CATALOG` TL |
| 26 | `/api/admin/verifications/:id/reinstate` | POST | `verification.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `sellers.reinstate_verification`, Team: `MERCHANT_AND_CATALOG` TL |
| 27 | `/api/admin/sellers/:id/approval` | PATCH | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `sellers.update_approval`, Team: `MERCHANT_AND_CATALOG` TL |
| 28 | `/api/admin/sellers/:id/actions` | POST | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `sellers.record_action`, Team: `MERCHANT_AND_CATALOG` |
| 29 | `/api/admin/product-category/summary` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `products`, Team: `MERCHANT_AND_CATALOG` |
| 30 | `/api/admin/product-category/products` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `products`, Team: `MERCHANT_AND_CATALOG` |
| 31 | `/api/admin/product-category/products/:id/review` | PATCH | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `products.review`, Team: `MERCHANT_AND_CATALOG` |
| 32 | `/api/admin/escrow` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 33 | `/api/admin/escrow/ledger` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 34 | `/api/admin/escrow/settlements` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 35 | `/api/admin/escrow/monitoring` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 36 | `/api/admin/escrow/audit` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 37 | `/api/admin/reports/escrow` | GET | `escrow.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 38 | `/api/admin/payments-finance/summary` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `payments`, Team: `FINANCE_AND_ESCROW` |
| 39 | `/api/admin/seller-payouts/:id/review` | PATCH | `seller.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `payments.view`, Team: `FINANCE_AND_ESCROW` TL |
| 40 | `/api/admin/escrow/freeze` | POST | `escrow.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `escrow.freeze`, Team: `FINANCE_AND_ESCROW` TM/TL |
| 41 | `/api/admin/escrow/release` | POST | `escrow.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `escrow.release`, Team: `FINANCE_AND_ESCROW` TL (Hard invariant) |
| 42 | `/api/admin/escrow/refund` | POST | `escrow.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `escrow.refund`, Team: `FINANCE_AND_ESCROW` TL (Hard invariant) |
| 43 | `/api/admin/escrow/partial-refund` | POST | `escrow.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `escrow.partial_refund`, Team: `FINANCE_AND_ESCROW` TL |
| 44 | `/api/admin/escrow/adjustment` | POST | `escrow.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `escrow.adjustment`, Team: `FINANCE_AND_ESCROW` TL (Hard invariant) |
| 45 | `/api/admin/users` | GET | `analytics.routes.cjs` | Existing | `MODULE_SCOPED` | Module: `users`, Team: `PLATFORM_GOVERNANCE` |
| 46 | `/api/admin/users/:id/verify` | PATCH | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `users.verify`, Team: `PLATFORM_GOVERNANCE` |
| 47 | `/api/admin/team/invites` | GET | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `admin_team.view` (TL: own team; PA: any) |
| 48 | `/api/admin/team/members` | GET | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `admin_team.view` (TL: own team; PA: any) |
| 49 | `/api/admin/team/invites` | POST | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `admin.invite.generate` (TL: own team TM; PA: any) |
| 50 | `/api/admin/team/generate-code` | POST | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `admin.invite.generate` (TL: own team TM; PA: any) |
| 51 | `/api/admin/team/invites/:id/revoke` | PATCH | `analytics.routes.cjs` | Existing | `PERMISSION_SCOPED` | Perm: `admin.invite.revoke` (TL: own team; PA: any) |
| 52 | `/api/admin/assignments` | POST | `adminAssignment.routes.cjs` | **NEW** | `PLATFORM_ADMINISTRATOR_ONLY` | Perm: `admin.assignment.manage`, `PLATFORM_GOVERNANCE` |
| 53 | `/api/admin/team/generate-code-it` | POST | `analytics.routes.cjs` | **DEPRECATED** | `DEPRECATED / REMOVE` | Deprecated master-password generator (disabled/removed) |

---

## 7. Phase 4 — Electron Session & Assignment Integration

### 7.1 IPC Contracts (`admin_electron/shared/ipc-contracts.ts`)
- Add `AssignmentStatus`: `'ACTIVE' | 'UNASSIGNED' | 'SUSPENDED' | 'REVOKED'`.
- Add `AdminAssignmentContext`:
  ```typescript
  export interface AdminAssignmentContext {
    assignmentId: string;
    team: AdminTeam;
    functionalRole: AdminFunctionalRole;
    modules: string[];
    effectivePermissions: string[];
    assignmentStatus: AssignmentStatus;
  }
  ```
- Extend `AdminUser` with `assignmentContext?: AdminAssignmentContext`.
- Add `'ASSIGNMENT_REQUIRED'` to `SessionResult.reason`.
- Define new channels: `ADMIN_CHANNELS.ASSIGNMENT_GET`, `ADMIN_CHANNELS.ASSIGNMENT_ACCEPT`.

### 7.2 Main Process Handlers (`apiClient.ts`, `ipcHandlers.ts`)
- `extractAdminUser()`: parse `adminContext` from `/api/auth/me` and map to `assignmentContext`.
- `GET_SESSION` & `LOGIN`:
  - If user is authenticated (`users.role === 'admin'`) but `assignmentStatus !== 'ACTIVE'`:
    - Secure store credential is **preserved** (INV-J).
    - Returns `{ authenticated: false, reason: 'ASSIGNMENT_REQUIRED', user }`.
- Implement `admin:assignment:get` and `admin:assignment:accept` IPC handlers.

### 7.3 Renderer View: `AssignmentRequiredView.tsx`
- Displayed when an admin is authenticated but lacks an active assignment.
- Offers input to redeem assignment code.
- Displays suspension notice if status is `'SUSPENDED'`.
- "Logout" button safely clears credentials.

---

## 8. Phase 5 — AdminShell UI Filtering & Navigation Guarding (Defense-in-Depth)

> [!NOTE]
> **Defense-in-Depth Principle:** Electron UI navigation filtering is for user experience and visual isolation only. A user receives zero additional operational authority simply because a renderer element is manipulated or navigated to. The backend remains the sole authoritative gate.

1. **Navigation Team Filtering:** Filter `NAV_TEAMS` so only teams containing at least one module in `user.assignmentContext.modules` are rendered.
2. **Navigation Guard:** If a user navigates to an unassigned module, render `AccessDeniedView` ("Unauthorized Module Access").
3. **403 Interception:** If an API call returns 403 with `code: 'ASSIGNMENT_REQUIRED'` or `ASSIGNMENT_REVOKED`, transition UI to `ASSIGNMENT_REQUIRED` without evicting the token.

---

## 9. Phase 6 — Verification & Security Tests

### 9.1 Mandatory Adversarial Test Suite (25 Test Scenarios)

#### A. Assignment State Tests
1. **Unassigned Admin:** Access to `/api/admin/orders` returns HTTP 403 `ASSIGNMENT_REQUIRED`.
2. **SUSPENDED Assignment:** Returns HTTP 403 `ASSIGNMENT_SUSPENDED`.
3. **REVOKED Assignment:** Returns HTTP 403 `ASSIGNMENT_REVOKED`.
4. **ACTIVE Assignment:** Evaluates normally against module and permission gates.

#### B. Team & Role Boundary Tests
5. **Team Member Privilege Escalation:** `TEAM_MEMBER` calling `/api/admin/escrow/release` or `/api/admin/disputes/:id/resolve` returns HTTP 403.
6. **Cross-Team Access:** Fulfillment Team Leader calling `/api/admin/escrow/release` returns HTTP 403 (`FORBIDDEN_TEAM_BOUNDARY`).
7. **Direct TEAM_LEADER → TEAM_LEADER Invitation Denial (INV-M, Delegation Boundary):** `TEAM_LEADER` attempting to generate an invite or code with `target_functional_role = 'TEAM_LEADER'` returns HTTP 403. A Team Leader can only invite `TEAM_MEMBER` into their own team; Team Leader creation is reserved for Platform Administrators.
8. **Team Leader Inviting Platform Administrator (INV-O, INV-V):** Team Leader attempting to generate an invite with `target_functional_role = 'PLATFORM_ADMINISTRATOR'` returns HTTP 403.
9. **Team Member Invite Generation (INV-F):** `TEAM_MEMBER` attempting `POST /api/admin/team/invites` returns HTTP 403.

#### C. Permission & Module Tampering Tests
10. **Stored Permission Injection:** Assignment record with manually injected `escrow.release` for `MERCHANT_AND_CATALOG` is stripped during canonical intersection; access denied (HTTP 403).
11. **Stored Module Injection:** Assignment record with manually injected `'payments'` for `FULFILLMENT_AND_LOGISTICS` is rejected by `requireModuleAccess()` (HTTP 403 `MODULE_ACCESS_DENIED`).

#### D. Tampered Platform Administrator Assignment Tests (Mandatory Tests A–F)
12. **Test A — Unknown PA Module:** Assignment containing `unknown_module` in `modules` text array is rejected at creation time and never becomes effective in `requireModuleAccess()`.
13. **Test B — Unauthorized PA Module:** Assignment containing a module outside `CANONICAL_MODULES['PLATFORM_GOVERNANCE']` (e.g. `orders` or `payments` assigned to PA) is rejected by `requireModuleAccess()` (HTTP 403 `MODULE_ACCESS_DENIED`).
14. **Test C — Unknown PA Permission:** Injected `unknown.permission` in JSONB is stripped by canonical intersection and never grants access.
15. **Test D — Unauthorized PA Permission:** Attempting to grant `escrow.release` to a Platform Administrator is stripped by canonical intersection; access to escrow release returns HTTP 403.
16. **Test E — Tampered Stored JSONB:** Directly altering database JSONB to add permissions does not expand authority; canonical policy map remains authoritative.
17. **Test F — Client-Side Privilege Escalation:** Attempting to alter `team` or `functional_role` via request body or IPC payload is rejected; identity/assignment is loaded server-side only.

#### E. Code & Email-Binding Security Tests
18. **Legacy Code Restriction:** Legacy `admin_codes` row (`intended_email IS NULL`) cannot create `TEAM_LEADER` or `PLATFORM_ADMINISTRATOR` status.
19. **Legacy Code Canonical Conformance:** Legacy code cannot grant permissions beyond canonical policy.
20. **Email Binding Enforcement (INV-P):** Redeeming code bound to `alice@trustnest.com` while authenticated as `bob@trustnest.com` returns HTTP 403.

#### F. Concurrency & Integrity Tests
21. **Concurrent Active Assignments (INV-A):** Two concurrent transactions activating assignments for the same admin → one succeeds, second fails with unique constraint violation.
22. **Concurrent Team Leader Creation (INV-M):** Two concurrent transactions creating active `TEAM_LEADER` for same team → one succeeds, second fails with unique index violation.

#### G. Direct API Bypass & Directory Scoping Tests
23. **Direct API Bypass:** Direct cURL request with valid admin JWT but no active assignment returns HTTP 403 `ASSIGNMENT_REQUIRED`.
24. **Cross-Team Directory Harvesting:** Team Leader calling `GET /api/admin/team/members?team=OTHER_TEAM` returns HTTP 403 `FORBIDDEN_TEAM_BOUNDARY`.
25. **Mid-Session Revocation:** Revoking assignment in DB immediately denies subsequent API calls with HTTP 403 `ASSIGNMENT_REVOKED` while preserving JWT.

---

## 10. Implementation & Verification Mapping Matrix

| Requirement | Backend Enforcement | Electron Enforcement | Test Coverage |
|---|---|---|---|
| **Unassigned admin** | 403 `ASSIGNMENT_REQUIRED` via `requireActiveAssignment` | Render `AssignmentRequiredView`; preserve JWT | Test 1, Test 23 |
| **Suspended admin** | 403 `ASSIGNMENT_SUSPENDED` | Display suspension notice; preserve JWT | Test 2 |
| **Revoked admin** | 403 `ASSIGNMENT_REVOKED` | Transition to `AssignmentRequiredView` | Test 3, Test 25 |
| **TEAM_LEADER own-team scope** | SQL `WHERE team = req.adminAssignment.team`; 403 on mismatch | UI displays only assigned team roster | Test 6, Test 24 |
| **TEAM_LEADER cannot create TL** | Service-layer validation returning 403 | Invite form omits TL option | Test 7, Test 22 |
| **TEAM_LEADER cannot create PA** | Service-layer validation returning 403 (INV-O, INV-V) | Invite form omits PA option | Test 8 |
| **PA designation** | Dedicated route `POST /api/admin/assignments` (`admin.assignment.manage`) or CLI | Not exposed in standard renderer UI | Section 2.3, Test 17 (Test F) |
| **Email-bound new codes** | Service layer requires `intended_email`; matches `req.user.email` | Redemption validates user email match | Test 20 |
| **Legacy code restrictions** | Legacy codes cannot create TL/PA; default to `ASSIGNMENT_REQUIRED` | N/A (Server-authoritative) | Test 18, Test 19 |
| **Canonical module enforcement** | `requireModuleAccess()` validates `CANONICAL_MODULES[team]` | Navigation filters sidebar (defense-in-depth) | Test 11, Test 13 |
| **Canonical permission enforcement** | `effectivePermissions = granted ∩ CanonicalPolicy(team, role)` | Action buttons disabled/hidden (defense-in-depth) | Test 5, Test 10, Test 15 |
| **Tampered PA grants** | Canonical intersection drops unowned modules/permissions | Renderer bounds modules (defense-in-depth) | Tests 12–17 (Tests A–F) |
| **Migration conflict detection** | `preflight-assignment-migration.cjs` aborts on corrupt data | N/A (Server-authoritative) | Preflight suite |

---

## 11. Security Invariants (INV-A through INV-Z)

- **INV-A: Identity ≠ Authorization** (`users.role = 'admin'` alone is insufficient for operational access).
- **INV-B: Unassigned Admin Must Not Enter AdminShell** (Transition to `AssignmentRequiredView`).
- **INV-C: UI Hiding Is Not a Security Boundary** (Backend enforces every API call).
- **INV-D: Unauthorized API Call Returns 403 (Not 401)** (Session preserved).
- **INV-E: Renderer Cannot Elevate Permissions** (Server loads assignment context; renderer claims ignored).
- **INV-F: Invitation Requires Explicit Permission** (`admin.invite.generate` required).
- **INV-G: Financial Mutations Require Action-Level Permission AND Team Invariant** (Both independently verified).
- **INV-H: Assignment Revocation Is Backend-Enforced Per Request** (Live DB lookup, no stale session cache).
- **INV-I: Platform Administrator Cannot Self-Appoint** (No self-service path).
- **INV-J: Session and Assignment Are Independent** (JWT validity ≠ assignment validity).
- **INV-K: Finance Authority Is Team-Scoped** (`FINANCE_AND_ESCROW` hard invariant).
- **INV-L: Model A Unified Identity Is Preserved** (One application, one login).
- **INV-M: At Most One ACTIVE Team Leader Per Functional Team** (Enforced by DB partial unique index).
- **INV-N: Stored Permissions Cannot Exceed Canonical Policy** (Canonical intersection rule).
- **INV-O: Team Leader Cannot Create Platform Administrator** (Hard 403).
- **INV-P: All Newly Generated Admin Codes Are Email-Bound** (Mandatory `intended_email`).
- **INV-Q: Legacy Non-Email-Bound Codes Are Deprecated** (Cannot create elevated assignments).
- **INV-R: Backend Authorization Is Complete Before Electron Relies on UI Filtering** (Phase ordering).
- **INV-S: All Validation Layers Must Pass Before Assignment Becomes ACTIVE** (Creation validation).
- **INV-T: First Platform Administrator Bootstrap Is Exclusively Script-Based** (`designate-platform-admin.cjs`).
- **INV-U: Team Leader May Generate Invitations Only for Own Team** (Own-team scope constraint).
- **INV-V: Team Leader Cannot Create or Grant Platform Administrator Assignment** (Hard 403).
- **INV-W: Stored Module Assignment Cannot Override Canonical Team Module Ownership** (Runtime check).
- **INV-X: Platform Administrator Designation Is a Dedicated Privileged Operation** (`admin.assignment.manage` required).
- **INV-Y: Database Migration Fails Closed** (Legacy admins default to `ASSIGNMENT_REQUIRED`).
- **INV-Z: Mandatory Service-Layer Validation for New Codes** (`intended_email` required).

---

## 12. Document-Wide Consistency Audit

The following concepts have exactly one coherent meaning throughout the plan:
- `TEAM_MEMBER`: Operational staff; view/operate within team; no invites; no cross-team access.
- `TEAM_LEADER`: Team supervisor; exactly one active per team (INV-M); invites own-team `TEAM_MEMBER` only; own-team scoped `admin_team.view`.
- `PLATFORM_ADMINISTRATOR`: Platform governance; broad invite authority; dedicated PA designation authority (`admin.assignment.manage`).
- `admin.invite.generate`: Capability to generate invites bounded by caller's team and role scope.
- `admin.assignment.manage`: Privileged governance permission held only by Platform Administrator.
- `admin_team.view`: Staff directory visibility (team-scoped for TL; global for PA; denied for TM).
- `ACTIVE`, `SUSPENDED`, `REVOKED`, `ASSIGNMENT_REQUIRED`: The four exclusive assignment states.
- `intended_email`: Mandatory email binding for new codes (INV-P); nullable for legacy compatibility only.
- `Effective Permissions` & `Effective Modules`: The mathematical intersection with canonical policy.

---

## 13. Final Status & Next Steps

```text
PASS — IMPLEMENTATION-READY
```

The Job 2.6 implementation plan is approved for implementation because:
1. Authorization boundaries are unambiguous.
2. Invitation delegation is unambiguous.
3. PA designation is separately controlled.
4. Team-scoped visibility is defined.
5. Database migration compatibility is defined.
6. Legacy admin codes are safely constrained.
7. Email binding for new codes is mandatory.
8. Canonical policy remains authoritative.
9. Route inventory is repository-verified (50 existing + 3 new = 53 classified routes).
10. Adversarial coverage includes tampered PA assignments.
11. Electron remains defense-in-depth.
12. Backend authorization is authoritative.

**Next step:**  
**JOB 2.6.2 — Admin Assignment Database & Backend Foundation** (Execution of Phase 2 migration and Phase 3 server authorization middleware).
