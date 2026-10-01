# Job 2.6.1 — TrustNest Admin Authorization Model Definition & Architecture Specification

> **Document:** Job 2.6.1 — Architecture Specification
> **Date:** September 28, 2026
> **Status:** FINALIZED — CORRECTED AFTER REGISTRATION & ENROLLMENT RECONCILIATION
> **Scope:** Admin identity, authentication dependency, registration/enrollment, assignment system design, permission vocabulary, module access matrix, security invariants, threat model, and implementation dependencies for Job 2.6
> **Input Documents:** `docs/TrustNest_Admin_Module_Role_Architecture.md` (v2.2.0), `docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md` (Job 2.5.1), prior `Job_2.6.1_Admin_Authorization_Model` specification
> **Implementation Authorization:** CLOSED — this document defines architecture only. No application, database, Python, Buyer, or Seller code is modified by this correction.
>
> **Revision History:**
> - **Correction Pass 1:** Permission-policy enforcement; Team Leader uniqueness; Platform Administrator escalation prevention; backend-before-Electron ordering; five-layer assignment integrity; MANAGE tier clarification.
> - **Correction Pass 2:** First Platform Administrator bootstrap was fixed to a server-controlled designation path; canonical team/role policy and runtime module ownership checks were strengthened.
> - **Correction Pass 3 — Registration & Enrollment Reconciliation (September 28, 2026):** Superseded email-bound invitation registration and single-code invitation/assignment onboarding; established Employee ID as the canonical Admin employee identifier; established employee self-registration; introduced a dedicated `admin_enrollments` concept; defined Platform Administrator-controlled Team Leader enrollment and Team Leader-controlled Team Member enrollment; separated enrollment authorization from identity creation and assignment; superseded email-bound code invariants; aligned the architecture with the independently verified Admin login dependency.

---
## 1. Executive Summary

Job 2.5.1 confirmed two CRITICAL authorization gaps in the current TrustNest Admin Electron application:

**C-01 — Unrestricted Admin Operational Access.** Every account with `users.role = 'admin'` immediately enters a full AdminShell rendering all five functional teams and all ten operational modules. Any admin can call `POST /api/admin/escrow/release`, `POST /api/admin/escrow/refund`, `POST /api/admin/escrow/adjustment`, and `POST /api/admin/disputes/:id/resolve` without any team, role, or permission check.

**C-02 — Unrestricted Admin Invitation Generation.** The `canGenerateAdminInvites()` predicate in `AnalyticsService.cjs` defaults to `(adminUser) => Boolean(adminUser && adminUser.role === 'admin')`, meaning any authenticated admin can create unlimited new admin invitation codes with no Team Leader or Platform Administrator restriction.

The root cause is the absence of an assignment layer between admin identity and operational authorization. The only authorization boundary that currently exists is the coarse `role === 'admin'` check in `requireAdmin`. `requireAdminRoles()` is a documented deprecated no-op.

This document defines the authoritative **Governed Model A** authorization model that Job 2.6 will implement. It also defines the corrected Admin registration/enrollment architecture that replaces the prior invitation-based registration procedure. It establishes the exact structure, database schema, API contract, IPC requirements, permission vocabulary, module access matrix, action-level authorization rules, security invariants, threat mitigations, and implementation dependencies needed before implementation begins. Every decision is grounded in repository evidence from direct inspection of the codebase.

The model preserves the verified Job 2.4 authentication foundation (direct admin login, no OTP, safeStorage JWT, server-authoritative `/api/auth/me`) while adding a mandatory assignment resolution step between authentication and operational access.

The authorization system is defined by five concurrent validation layers that must ALL pass before an action is authorized:

```
Authentication          users.role = 'admin' + valid JWT
ACTIVE Assignment       admin_assignments.status = 'ACTIVE'
Canonical Policy        team + functional_role determines the upper boundary for BOTH
                        permissions AND module ownership
Valid Module Access     effectiveModules = assignedModules ∩ CANONICAL_MODULES[team]
                        (stored modules cannot grant access to modules outside canonical ownership)
Explicit Permission     effectivePermissions = grantedPermissions ∩ CanonicalPolicy(team, role)
─────────────────────────────────────────────────────────────
Effective Authorization = ALL FIVE LAYERS SATISFIED
```

Where:
```
effectivePermissions = grantedPermissions ∩ CanonicalPolicy(assignment.team, assignment.functional_role)
effectiveModules     = assignment.modules ∩ CANONICAL_MODULES[assignment.team]
```

Stored JSONB arrays and module lists cannot override canonical policy.

---

## 2. Current-State Findings

All findings are CONFIRMED by direct repository inspection during Job 2.5.1.

### 2.1 What Currently Exists (CONFIRMED)

| Layer | Current State |
|---|---|
| Identity boundary | `users.role = 'admin'` — CONFIRMED operational |
| JWT authentication | Direct login, no OTP, safeStorage in Electron main process — CONFIRMED |
| Session validation | `/api/auth/me` server-authoritative — CONFIRMED |
| 401/403 lifecycle | 401 evicts session, 403 preserves — CONFIRMED |
| `requireAdmin` guard | Checks `role !== 'admin'` only — CONFIRMED |
| `requireAdminRoles()` | Deprecated passthrough to `requireAdmin`, args ignored — CONFIRMED |
| `admin_invites` table | Email-bound, SHA-256 hashed, single-use, expiration, revocation — CONFIRMED |
| `admin_codes` table | SHA-256 hashed, single-use, expiration, NOT email-bound — CONFIRMED |
| `canGenerateAdminInvites` | Default: any `role='admin'` — CONFIRMED |
| AdminShell navigation | All 5 teams and 10 modules unconditionally rendered — CONFIRMED |
| App.tsx state machine | No `ASSIGNMENT_REQUIRED` state — CONFIRMED |
| `ADMIN_CHANNELS` IPC | No assignment channels — CONFIRMED |
| `AdminUser` type | No team, role, modules, or assignment fields — CONFIRMED |

### 2.2 What Does NOT Exist (CONFIRMED ABSENT)

| Capability | Status |
|---|---|
| `admin_assignments` table | NOT IN SCHEMA |
| `admin_team` column on `users` | NOT IN SCHEMA |
| `functional_role` column on `users` | NOT IN SCHEMA |
| `is_team_leader` column | NOT IN SCHEMA |
| `requireModuleAccess()` middleware | NOT IN CODEBASE |
| `GET /api/admin/assignment/me` | NOT IN ROUTES |
| `POST /api/admin/assignment/accept` | NOT IN ROUTES |
| Assignment context in `/api/auth/me` | NOT IN RESPONSE |
| `ASSIGNMENT_REQUIRED` view state | NOT IN ELECTRON |
| Module-filtered AdminShell | NOT IN ELECTRON |
| Canonical policy validation | NOT IN CODEBASE |

### 2.3 Existing Permission Infrastructure (CONFIRMED)

`backend/middleware/auth.cjs` contains a three-permission portal-level system:

```javascript
const PERMISSIONS = {
    ACCESS_BUYER:  'ACCESS_BUYER',
    ACCESS_SELLER: 'ACCESS_SELLER',
    ACCESS_ADMIN:  'ACCESS_ADMIN',
};
const ROLE_PERMISSIONS = {
    buyer:  [PERMISSIONS.ACCESS_BUYER],
    seller: [PERMISSIONS.ACCESS_SELLER],
    admin:  [PERMISSIONS.ACCESS_ADMIN, PERMISSIONS.ACCESS_SELLER, PERMISSIONS.ACCESS_BUYER],
};
```

This is a portal-access system, not a module-level authorization system. It answers "which portal can this user access?" It does NOT answer "which module can this admin use?" The new assignment system adds a second tier on top of it. The existing `PERMISSIONS` and `hasPermission()` infrastructure is a **KEEP**.

### 2.4 Historical Role System Reference (CONFIRMED RETIRED)

`docs/department-structure.md` documents the Phase 1 RBAC model with 8 departments and 9 specialized roles. This was retired by `scripts/migrations/20260907_model_a_unified_admin.sql`. The `admin_role` column is constrained to `'ADMIN'` only. The `admin_department` column is always NULL. These Phase 1 identifiers are **CONFIRMED RETIRED** and must NOT be restored.

---

## 3. Security Problem Definition

### 3.1 The Core Problem

```
CURRENT (INCORRECT):
    users.role = 'admin'  →  Full operational authorization

REQUIRED (CORRECT):
    users.role = 'admin'        →  Admin Identity (WHO you are)
         ↓
    admin_assignments           →  Assignment context (WHERE and HOW you operate)
         ↓
    Canonical Policy            →  Upper permission boundary (team + role policy)
         ↓
    Effective Permissions       →  Granted ∩ Canonical (WHAT you may do)
```

### 3.2 The Two Security Gaps

**Gap 1 — Missing Assignment Gate (C-01):**
The login flow confirms `role === 'admin'` then immediately transitions to `ADMIN_SHELL`. There is no assignment check or canonical policy validation. The precise insertion point is in `ipcHandlers.ts` between `extractAdminUser()` completing and `secureStore.saveSession(token)`.

**Gap 2 — Unrestricted Invite Generation (C-02):**
`canGenerateAdminInvites()` defaults to any `role='admin'`. The replacement must gate this on `admin.enrollment.provision` permission and validate team scope and delegation authority.

---

## 4. Authorization Principles

**Principle 1 — Backend is the Final Authorization Authority.**
Electron UI filtering is defense-in-depth only. Every sensitive operation must be validated server-side.

**Principle 2 — Authentication ≠ Authorization.**
`users.role = 'admin'` answers "You are a TrustNest administrator." `admin_assignments` + canonical policy answers "You may do this specific thing."

**Principle 3 — Least Privilege.**
Every admin receives only the modules and actions explicitly assigned AND permitted by canonical policy.

**Principle 4 — Fail Closed.**
In the absence of a valid active assignment, access is denied. Network errors preserve the session but do not grant speculative access.

**Principle 5 — Assignment is Server-Resolved.**
The renderer never submits team, functional role, permission lists, or module arrays as authorization inputs.

**Principle 6 — Revocation is Real-Time Enforceable.**
Revoked/suspended assignments cause HTTP 403 on the next API call. The Electron app transitions to `ASSIGNMENT_REQUIRED`.

**Principle 7 — Module Access ≠ Action Authorization.**
Module membership grants visibility. Sensitive mutations require explicit action-level permission within the canonical policy for that team and role.

**Principle 8 — Granted Permissions Cannot Exceed Canonical Policy.**
An assignment record's stored permissions are explicit grants, but they are validated against the canonical policy for the assignment's team and functional role. A stored permission that violates canonical policy is rejected at authorization time and must be rejected at assignment creation time.

**Principle 9 — Backend Authorization Must Be Complete Before Electron Relies on It.**
All `/api/admin/*` route guards must be fully enforced on the server before any Electron UI filtering becomes the access path. Electron must never be deployed against a backend that still uses `requireAdmin`-only guards for sensitive endpoints.

---
## 5. Admin Identity Model

### 5.1 Identity Boundary (CONFIRMED — PRESERVE UNCHANGED)

`users.role = 'admin'` remains the coarse authentication boundary enforced by `requireAdmin` in `backend/middleware/auth.cjs` and `extractAdminUser()` in `admin_electron/main/apiClient.ts`.

The corrected registration architecture additionally establishes `users.admin_employee_id` as the canonical Employee ID for an Admin identity. The Employee ID identifies the employee; the database UUID remains the technical primary key.

Nothing in the authorization model permits an Admin to acquire operational authority merely by possessing an Employee ID. Operational authority remains represented by `admin_assignments`.

### 5.2 The Authentication, Enrollment, and Authorization Chain

The final architecture separates three concerns that the previous registration design coupled together:

```text
[Step 1: Authentication]
    Admin Login → Employee ID + password → valid admin identity → JWT
    GET /api/auth/me validates token → users.role = 'admin' confirmed
    ↓
[Step 2: Enrollment / Account Establishment]       ← corrected registration model
    Employee ID + enrollment credential
    → resolve authoritative enrollment record
    → validate unused / unexpired / unrevoked / Employee ID-bound credential
    → create Admin identity
    → create initial admin_assignments record atomically
    → consume enrollment
    ↓
[Step 3: Assignment Resolution]
    admin_assignments WHERE user_id=? AND status='ACTIVE'
    → no active record: assignmentStatus = 'ASSIGNMENT_REQUIRED'
    → active record: returns team, functionalRole, grantedPermissions, modules
    ↓
[Step 4: Canonical Policy Intersection]
    effectivePermissions = grantedPermissions ∩ CanonicalPolicy(team, functionalRole)
    effectiveModules = assignedModules ∩ CANONICAL_MODULES[team]
    ↓
[Step 5: Electron State Decision]
    ASSIGNMENT_REQUIRED / SUSPENDED → restricted view
    ACTIVE → AdminShell filtered to effective modules
    ↓
[Step 6: Per-Request Module Check]
    requireModuleAccess(moduleId)
    ↓
[Step 7: Per-Request Action Check]
    requirePermissionCheck(permission, hardTeam?)
```

The registration/enrollment flow establishes the Admin identity and its initial assignment. The login flow authenticates an already-established identity. Enrollment credentials are not login credentials and are never used for routine authentication.

### 5.3 What `users.role = 'admin'` Does and Does NOT Mean

| Claim | Status |
|---|---|
| This account is a TrustNest administrator | CORRECT |
| This account has valid credentials | CORRECT |
| This account may access any admin module | INCORRECT |
| This account may release escrow funds | INCORRECT |
| This account may provision Admin enrollments | INCORRECT unless authorized by assignment/policy |
| This account has an active assignment | NOT IMPLIED |
| Employee ID identifies the Admin employee | TARGET ARCHITECTURE: CORRECT |
| Enrollment credential is a login credential | INCORRECT |

## 6. Team Model

The five-team model is CONFIRMED by `docs/TrustNest_Admin_Module_Role_Architecture.md` §5.

### 6.1 Team Registry

| Identifier | Display Name | Owned Modules |
|---|---|---|
| `FULFILLMENT_AND_LOGISTICS` | Fulfillment & Logistics | `orders`, `logistics` |
| `TRUST_SAFETY_AND_RESOLUTION` | Trust, Safety & Resolution | `disputes`, `buyer_support` |
| `MERCHANT_AND_CATALOG` | Merchant & Catalog | `sellers`, `products` |
| `FINANCE_AND_ESCROW` | Finance & Escrow Settlement | `payments` |
| `PLATFORM_GOVERNANCE` | Platform Governance | `users`, `admin_team` |

### 6.2 Team Financial Boundaries

**`FULFILLMENT_AND_LOGISTICS`:** Must never hold `escrow.release`, `escrow.refund`, `escrow.partial_refund`, or `escrow.adjustment`. The canonical policy for this team explicitly excludes these permissions regardless of what any assignment record stores.

**`TRUST_SAFETY_AND_RESOLUTION`:** `disputes.resolve` and `disputes.resolve_appeal` are permitted for TEAM_LEADER and above within this team only. The canonical policy explicitly excludes all escrow manipulation permissions from this team.

**`FINANCE_AND_ESCROW`:** The only team for which `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, and `escrow.freeze` may appear in effective permissions.

**`MERCHANT_AND_CATALOG`:** No financial mutation permissions. `sellers.update_approval` (which gates `seller_can_sell`) requires TEAM_LEADER.

**`PLATFORM_GOVERNANCE`:** No financial mutation permissions and no operational module permissions outside `users` and `admin_team`.

---

## 7. Functional Role Model

### 7.1 Role Hierarchy

```text
PLATFORM_ADMINISTRATOR   (one or more, assigned to PLATFORM_GOVERNANCE)
        ↓
TEAM_LEADER              (exactly one ACTIVE per functional team — enforced by DB constraint)
        ↓
TEAM_MEMBER              (standard operational staff)
```

### 7.2 Role Definitions

**TEAM_MEMBER**
- Default role for all assigned admins
- May hold: VIEW and OPERATE level permissions within their team's modules (as explicitly granted and bounded by canonical policy)
- May NOT: provision Admin enrollments, create or modify assignments, access other teams' modules
- Scope: Own team's assigned modules only

**TEAM_LEADER**
- At most one ACTIVE Team Leader per functional team (enforced — see Section 21 and INV-M)
- May hold: MANAGE level permissions within their team's modules
- May: provision Team Member enrollments for their own team only
- May NOT: provision enrollments for other teams
- May NOT: provision Team Leader or Platform Administrator enrollments
- May NOT: grant permissions exceeding their own effective permissions
- Scope: Own team modules + team roster/enrollment management

**PLATFORM_ADMINISTRATOR**
- Assigned to `PLATFORM_GOVERNANCE` team only
- May: provision Admin enrollments for approved teams and target roles subject to governance rules
- May: create, suspend, reinstate, and revoke assignments
- May NOT: release escrow funds, adjudicate disputes, dispatch shipments, alter merchant status
- Bootstrap: First Platform Administrator is established through controlled server-side provisioning (see Section 26, Q-1)

### 7.3 Enrollment Provisioning Authority Matrix

| Functional Role | May Provision Enrollments? | Target Scope | May Set Target Role = PA? |
|---|---|---|---|
| `TEAM_MEMBER` | NO | — | NO |
| `TEAM_LEADER` | YES | Team Member enrollments for own team only | NO — hard rejected |
| `PLATFORM_ADMINISTRATOR` | YES | All approved teams | YES, subject to PA governance rules |

### 7.4 Team Leader Uniqueness

The architecture mandates at most one ACTIVE Team Leader per functional team. This is enforced at the database level (see Section 21) through a partial unique constraint on `(team, functional_role)` where `status = 'ACTIVE'`. At the service layer, an attempt to create a second ACTIVE Team Leader for a team must be rejected with a conflict error. Reassignment requires revoking the existing Team Leader assignment before activating a new one, or the backend service atomically revokes the prior assignment in a single transaction.

## 8. Assignment Model

### 8.1 Conceptual Structure

```
Admin User (users.role = 'admin')
    └── Admin Assignment (admin_assignments)
            ├── team: 'FULFILLMENT_AND_LOGISTICS'
            ├── functional_role: 'TEAM_MEMBER'
            ├── modules: ['orders', 'logistics']
            ├── granted_permissions: ['orders.view', 'orders.update_status', 'logistics.view']
            ├── status: 'ACTIVE'
            └── enrollment_id (linkage to originating enrollment)
                    ↓
            Canonical Policy(team='FULFILLMENT_AND_LOGISTICS', functionalRole='TEAM_MEMBER')
                    ↓
            effectivePermissions = grantedPermissions ∩ CanonicalPermissions
                    ↓
            requireModuleAccess(moduleId) — module gate
                    ↓
            requirePermissionCheck(permission) — action gate
```

### 8.2 Granted Permissions vs. Effective Permissions

This distinction is CRITICAL and corrects the initial document's ambiguity.

**Granted Permissions** (`admin_assignments.permissions`):
- The permissions explicitly stored in the assignment record
- Set at assignment creation time by the inviter
- Subject to delegation constraint: inviter cannot grant permissions they do not hold
- Stored as a JSONB array in the database

**Canonical Permissions** (`CanonicalPolicy(team, functionalRole)`):
- The maximum set of permissions permitted for a given team + functional role combination
- Defined in the authorization service as a hard-coded policy map (not stored in the database)
- Represents the architectural upper boundary — no stored permission can override it
- Example: `FINANCE_AND_ESCROW + TEAM_LEADER` → maximum includes `escrow.release`; `FULFILLMENT_AND_LOGISTICS + TEAM_LEADER` → maximum explicitly excludes `escrow.release`

**Effective Permissions**:
```
effectivePermissions = grantedPermissions ∩ CanonicalPolicy(team, functionalRole)
```
- Only effective permissions are used for authorization decisions
- A permission stored in the assignment that violates canonical policy is silently excluded from effective permissions at enforcement time
- Assignment creation MUST also validate granted permissions against canonical policy and reject invalid combinations (see Section 8.4)

**Example:**
```
Assignment:
    team = FULFILLMENT_AND_LOGISTICS
    functionalRole = TEAM_MEMBER
    grantedPermissions = ['orders.view', 'orders.update_status', 'escrow.release']

CanonicalPolicy(FULFILLMENT_AND_LOGISTICS, TEAM_MEMBER) = ['orders.view', 'orders.update_status',
    'logistics.view', 'logistics.update', 'dashboard.view']

effectivePermissions = ['orders.view', 'orders.update_status']
// 'escrow.release' is STRIPPED — it violates the canonical policy for this team/role
// This assignment should have been REJECTED at creation time (see 8.4)
```

### 8.3 Key Design Decisions

**One active assignment per admin at a time.** Prevents cross-team privilege accumulation. If reassignment is needed, the existing assignment is revoked and a new one is created.

**Dedicated `admin_assignments` table, NOT columns on `users`.** Supports assignment history, audit trail, invitation linkage without polluting the users table.

**Permissions stored explicitly as JSONB.** Flexible for fine-grained action-level permissions. However, they are bounded by canonical policy at both creation and enforcement time.

**Modules stored as TEXT array.** Allows direct comparison at runtime. However, modules are subject to canonical team ownership policy at runtime — a module identifier stored in the array that is not owned by the assignment's team is rejected by `requireModuleAccess()` independently of the stored value (INV-W). Effective module access = assigned modules ∩ CANONICAL_MODULES[team].

### 8.4 Assignment Creation Validation (Five Required Layers)

An assignment MUST NOT become ACTIVE unless ALL five validations pass:

1. **Assignment validity:** `user_id` exists, `users.role = 'admin'`, no conflicting ACTIVE assignment
2. **Team policy:** `team` is a valid team identifier; `functional_role` is valid for that team
3. **Functional role policy:** all requested `modules` are owned by the specified `team`; permissions are within the canonical policy for `(team, functionalRole)`
4. **Delegation authority:** creator holds `admin.enrollment.provision` (for enrollment provisioning) or `admin.assignment.manage` (for direct assignment); creator cannot grant permissions they do not hold in their own effective permissions
5. **Privilege hierarchy:** if `target_functional_role = 'PLATFORM_ADMINISTRATOR'`, the creator must be a PLATFORM_ADMINISTRATOR; TEAM_LEADER cannot create PA assignments (hard rejection)

If any layer fails, the assignment is rejected with HTTP 400/403 before the record is written.

### 8.5 Registration & Enrollment Flow (FINALIZED — Replaces Previous Single-Code Invite Flow)

The previous Q-2 design used a registration invite code that carried assignment information. That design is **SUPERSEDED**.

The final model is employee self-registration using an Employee ID and a dedicated enrollment credential:

```text
Authoritative Enrollment Provisioning
    ↓
admin_enrollments record created for an intended Employee ID
    → target_team
    → target_functional_role
    → target_modules
    → target_permissions
    → credential hash
    → expiry / revocation / consumption state
    ↓
Employee receives Employee ID + enrollment credential out of band
    ↓
POST /api/admin/register
    → Employee ID + enrollment credential + personal account data
    ↓
Backend resolves enrollment by Employee ID + credential hash
    → enrollment must be valid, unused, unrevoked, unexpired
    → enrollment.employee_id MUST equal submitted Employee ID
    → no existing Admin identity may already use that Employee ID
    ↓
Single database transaction:
    1. Create users record with role='admin'
    2. Persist users.admin_employee_id = enrollment.employee_id
    3. Create admin_assignments from enrollment's authoritative target data
    4. Consume enrollment (consumed_at / consumed_by)
    ↓
Commit
    ↓
Return JWT + adminContext
    ↓
Admin enters AdminShell with only authorized scope
```

The employee does not choose or modify the team, functional role, modules, or permissions during registration. Those values are established by the enrollment issuer and validated against canonical policy.

The enrollment credential authorizes account establishment; it does not itself grant ongoing operational access independently of the resulting `admin_assignments` record.

### 8.6 ASSIGNMENT_REQUIRED State Invariant

```text
ASSIGNMENT_REQUIRED
    ↓
Authenticated admin identity: VALID (JWT retained in safeStorage)
Operational authorization: ABSENT
Session: PRESERVED (not an auth failure — do not evict)
Correct HTTP for operational API calls: 403 (not 401)
```

For newly enrolled Admins, `ASSIGNMENT_REQUIRED` should not be the normal successful outcome because enrollment and initial assignment are atomic. The state remains required for legacy/unassigned accounts, bootstrap-transition states, suspended/revoked assignments, or other explicitly unassigned identities.

## 9. Assignment State Machine

### 9.1 States

```
(No active row in admin_assignments)
            ↓
  ASSIGNMENT_REQUIRED
  — can authenticate, cannot access modules
  — remains restricted until an authorized assignment exists
            ↓ authorized governance assignment
         ACTIVE
  — filtered operational access within assigned team
     ↓ suspend               ↓ revoke
  SUSPENDED               REVOKED
  — authenticated           — authenticated
  — no module access        — no module access
  — reinstateable           — requires new invite to reassign
```

### 9.2 State Definitions

| State | DB Representation | Shell Access | Module Access | Accept Invite | Logout |
|---|---|---|---|---|---|
| `ASSIGNMENT_REQUIRED` | No active row | NO (AssignmentRequiredView) | NO | YES | YES |
| `ACTIVE` | `status = 'ACTIVE'` | YES (filtered) | YES (assigned only) | NO | YES |
| `SUSPENDED` | `status = 'SUSPENDED'` | NO (AssignmentRequiredView) | NO | NO | YES |
| `REVOKED` | `status = 'REVOKED'` | NO (AssignmentRequiredView) | NO | YES (new invite) | YES |

### 9.3 Team Leader Reassignment

```
Existing ACTIVE Team Leader assignment
        ↓
Platform Administrator initiates reassignment
        ↓
Backend atomically (in a single transaction):
    1. Sets existing TL assignment to status = 'REVOKED'
    2. Creates new ACTIVE assignment with functional_role = 'TEAM_LEADER'
        ↓
At most one ACTIVE Team Leader per team at all times (INV-M)
```

---
## 10. Permission Model

### 10.1 Permission Vocabulary

Permissions are dot-namespaced strings `<module>.<action>`. Each permission protects exactly one type of operation. Permissions are organizational descriptors only — the canonical policy for each team/role combination is the authoritative upper boundary.

**The VIEW / OPERATE / MANAGE tiers are descriptive categories, not independent authorization authorities.** `MANAGE` does NOT automatically imply every possible action in a module. A `MANAGE`-tier permission must still appear explicitly in the effective permissions to be exercised.

#### Dashboard
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `dashboard.view` | Read overview metrics | `TEAM_MEMBER` | ALL |

#### Orders
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `orders.view` | List and inspect orders | `TEAM_MEMBER` | `FULFILLMENT_AND_LOGISTICS` |
| `orders.update_status` | Mutate fulfillment status (PROCESSING, SHIPPED, OUT_FOR_DELIVERY, DELIVERED) | `TEAM_MEMBER` | `FULFILLMENT_AND_LOGISTICS` |

#### Logistics
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `logistics.view` | View dispatch backlog and summary | `TEAM_MEMBER` | `FULFILLMENT_AND_LOGISTICS` |
| `logistics.update` | Update courier data, generate labels | `TEAM_MEMBER` | `FULFILLMENT_AND_LOGISTICS` |

#### Disputes
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `disputes.view` | List and inspect disputes | `TEAM_MEMBER` | `TRUST_SAFETY_AND_RESOLUTION` |
| `disputes.update_status` | Update investigation status (OPEN, IN_REVIEW) | `TEAM_MEMBER` | `TRUST_SAFETY_AND_RESOLUTION` |
| `disputes.resolve` | Resolve dispute (triggers escrow side-effects) | `TEAM_LEADER` | `TRUST_SAFETY_AND_RESOLUTION` only |
| `disputes.resolve_appeal` | Resolve dispute appeal | `TEAM_LEADER` | `TRUST_SAFETY_AND_RESOLUTION` only |

#### Buyer Support
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `buyer_support.view` | View buyer support summary | `TEAM_MEMBER` | `TRUST_SAFETY_AND_RESOLUTION` |

#### Sellers
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `sellers.view` | List and inspect verifications | `TEAM_MEMBER` | `MERCHANT_AND_CATALOG` |
| `sellers.review_verification` | Approve or reject verification documents | `TEAM_MEMBER` | `MERCHANT_AND_CATALOG` |
| `sellers.suspend_verification` | Suspend a verification | `TEAM_LEADER` | `MERCHANT_AND_CATALOG` |
| `sellers.reinstate_verification` | Reinstate a suspended verification | `TEAM_LEADER` | `MERCHANT_AND_CATALOG` |
| `sellers.update_approval` | Toggle `seller_can_sell` and `is_verified` | `TEAM_LEADER` | `MERCHANT_AND_CATALOG` |
| `sellers.record_action` | Record seller action (warning, penalty, approval) | `TEAM_MEMBER` | `MERCHANT_AND_CATALOG` |

#### Products
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `products.view` | List and inspect products | `TEAM_MEMBER` | `MERCHANT_AND_CATALOG` |
| `products.review` | Review and flag/delist products | `TEAM_MEMBER` | `MERCHANT_AND_CATALOG` |

#### Payments / Escrow
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `payments.view` | View escrow overview and ledger | `TEAM_MEMBER` | `FINANCE_AND_ESCROW` |
| `escrow.freeze` | Freeze escrow payment | `TEAM_MEMBER` | `FINANCE_AND_ESCROW` **only** |
| `escrow.release` | Disburse escrow funds to seller (IRREVERSIBLE) | `TEAM_LEADER` | `FINANCE_AND_ESCROW` **only** |
| `escrow.refund` | Refund funds to buyer | `TEAM_LEADER` | `FINANCE_AND_ESCROW` **only** |
| `escrow.partial_refund` | Partial refund | `TEAM_LEADER` | `FINANCE_AND_ESCROW` **only** |
| `escrow.adjustment` | Direct wallet balance mutation (IRREVERSIBLE) | `TEAM_LEADER` | `FINANCE_AND_ESCROW` **only** |

#### Users
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `users.view` | List and inspect users | `TEAM_MEMBER` | `PLATFORM_GOVERNANCE` |
| `users.verify` | Toggle `is_verified` | `TEAM_MEMBER` | `PLATFORM_GOVERNANCE` |

#### Admin Team
| Permission | Protected Operation | Minimum Role | Canonical Teams |
|---|---|---|---|
| `admin_team.view` | View staff directory and enrollment list | `TEAM_MEMBER` | `PLATFORM_GOVERNANCE` |
| `admin.enrollment.provision` | Provision Admin enrollments — capability only; scope (own team vs. any team) is a separate enforcement constraint (see §10.4) | `TEAM_LEADER` (own team scope) / `PLATFORM_ADMINISTRATOR` (any team scope) | All teams (TL scoped to own; PA unscoped) |
| `admin.enrollment.revoke` | Revoke existing Admin enrollments — scope same as provision | `TEAM_LEADER` (own team) / `PLATFORM_ADMINISTRATOR` | All teams |
| `admin.assignment.manage` | Create, suspend, reinstate, revoke assignments | `PLATFORM_ADMINISTRATOR` | `PLATFORM_GOVERNANCE` **only** |

### 10.4 Permission vs. Scope — Critical Distinction for `admin.enrollment.provision`

`admin.enrollment.provision` is the **capability** to provision Admin enrollments. The scope of that capability is independently enforced.

```text
TEAM_LEADER:
    permission:  admin.enrollment.provision
    scope:       target_team MUST equal assignment.team
                 target_functional_role MUST be TEAM_MEMBER

PLATFORM_ADMINISTRATOR:
    permission:  admin.enrollment.provision
    scope:       any approved Admin team
                 target role may include TEAM_MEMBER or TEAM_LEADER
                 PLATFORM_ADMINISTRATOR requires PA governance authority
```

**Permission ≠ scope.** A Team Leader's enrollment-provisioning permission never authorizes cross-team enrollment and never authorizes creation of another Team Leader or Platform Administrator enrollment.

The full authorization decision for enrollment provisioning is:

```text
ACTIVE assignment
    AND admin.enrollment.provision in effectivePermissions
    AND target_team is a valid canonical team
    AND target_functional_role is valid for the target team
    AND (creator is PLATFORM_ADMINISTRATOR OR target_team = creator.assignment.team)
    AND (target_functional_role != PLATFORM_ADMINISTRATOR OR creator is PLATFORM_ADMINISTRATOR)
    AND (creator is PLATFORM_ADMINISTRATOR OR target_functional_role = TEAM_MEMBER)
    AND target_permissions ⊆ canonical policy for target
    AND target_permissions ⊆ creator's own effectivePermissions
```

### 10.2 Canonical Policy Map (Authoritative)

The canonical policy is implemented as a server-side policy map — NOT stored in the database. It defines the maximum effective permissions for each `(team, functionalRole)` combination. No stored permission can exceed this boundary.

| Team | TEAM_MEMBER Max Permissions | TEAM_LEADER Additional Max |
|---|---|---|
| `FULFILLMENT_AND_LOGISTICS` | `dashboard.view`, `orders.view`, `orders.update_status`, `logistics.view`, `logistics.update` | `admin.enrollment.provision` (own team — scoped to `FULFILLMENT_AND_LOGISTICS` only) |
| `TRUST_SAFETY_AND_RESOLUTION` | `dashboard.view`, `disputes.view`, `disputes.update_status`, `buyer_support.view` | `disputes.resolve`, `disputes.resolve_appeal`, `admin.enrollment.provision` (own team) |
| `MERCHANT_AND_CATALOG` | `dashboard.view`, `sellers.view`, `sellers.review_verification`, `sellers.record_action`, `products.view`, `products.review` | `sellers.suspend_verification`, `sellers.reinstate_verification`, `sellers.update_approval`, `admin.enrollment.provision` (own team) |
| `FINANCE_AND_ESCROW` | `dashboard.view`, `payments.view`, `escrow.freeze` | `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, `admin.enrollment.provision` (own team) |
| `PLATFORM_GOVERNANCE` | `dashboard.view`, `users.view`, `users.verify`, `admin_team.view` | `admin.enrollment.provision` (any team), `admin.enrollment.revoke`, `admin.assignment.manage` (PA only) |

**Hard constraints at enforcement time regardless of stored permissions:**
- `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, `escrow.freeze` → ONLY valid if `assignment.team = 'FINANCE_AND_ESCROW'`
- `disputes.resolve`, `disputes.resolve_appeal` → ONLY valid if `assignment.team = 'TRUST_SAFETY_AND_RESOLUTION'`
- `admin.assignment.manage` → ONLY valid if `assignment.functional_role = 'PLATFORM_ADMINISTRATOR'`
- `admin.enrollment.provision` creating a `PLATFORM_ADMINISTRATOR` role → ONLY valid if creator is `PLATFORM_ADMINISTRATOR`

### 10.3 Permission Tier Clarification

| Tier | Descriptive Meaning | Clarification |
|---|---|---|
| `VIEW` | Read-only access to module data | Does NOT imply any mutation capability |
| `OPERATE` | Standard operational mutations | Does NOT include high-risk or supervisory actions |
| `MANAGE` | Supervisory or high-risk actions | Does NOT imply unrestricted access within the module; each MANAGE action is a distinct explicit permission |

`MANAGE ≠ unrestricted module access.` Each MANAGE-tier action (e.g., `escrow.release`, `disputes.resolve`, `sellers.update_approval`) is a separately named permission that must appear explicitly in effective permissions.

---
## 11. Module Authorization Matrix

| Team | Module | Allowed Roles | TEAM_MEMBER Canonical Permissions | TEAM_LEADER Additional |
|---|---|---|---|---|
| `FULFILLMENT_AND_LOGISTICS` | `orders` | TM, TL | `orders.view`, `orders.update_status` | `admin.enrollment.provision` (own team) |
| `FULFILLMENT_AND_LOGISTICS` | `logistics` | TM, TL | `logistics.view`, `logistics.update` | — || `TRUST_SAFETY_AND_RESOLUTION` | `disputes` | TM, TL | `disputes.view`, `disputes.update_status` | `disputes.resolve`, `disputes.resolve_appeal` |
| `TRUST_SAFETY_AND_RESOLUTION` | `buyer_support` | TM, TL | `buyer_support.view` | — |
| `MERCHANT_AND_CATALOG` | `sellers` | TM, TL | `sellers.view`, `sellers.review_verification`, `sellers.record_action` | `sellers.suspend_verification`, `sellers.reinstate_verification`, `sellers.update_approval` |
| `MERCHANT_AND_CATALOG` | `products` | TM, TL | `products.view`, `products.review` | — |
| `FINANCE_AND_ESCROW` | `payments` | TM, TL | `payments.view`, `escrow.freeze` | `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment` |
| `PLATFORM_GOVERNANCE` | `users` | TM, TL, PA | `users.view`, `users.verify` | — |
| `PLATFORM_GOVERNANCE` | `admin_team` | TM, TL, PA | `admin_team.view` | `admin.enrollment.provision` (own/any), `admin.enrollment.revoke`, `admin.assignment.manage` (PA) |
| ALL | `dashboard` | ALL | `dashboard.view` | — |

TM = TEAM_MEMBER, TL = TEAM_LEADER, PA = PLATFORM_ADMINISTRATOR

**Cross-cutting enforcement:** No module outside a team's owned module list may appear in that team's assignments. An attempt to assign `payments` module to `FULFILLMENT_AND_LOGISTICS` must be rejected at assignment creation.

---

## 12. Action-Level Authorization Matrix

### 12.1 Authorization Test for Sensitive Actions

For each sensitive action, the backend must validate ALL of the following conditions (not just stored permission):

```
action authorized
    ←→ assignment.status = 'ACTIVE'
    AND assignment.team = <required team>         (hard team constraint)
    AND assignment.functional_role >= <min role>  (hard role constraint)
    AND effectivePermissions contains <permission> (canonical intersection)
```

### 12.2 Financial Endpoints

| Endpoint | Required Permission | Hard Team | Min Role | Current Guard | Gap Status |
|---|---|---|---|---|---|
| `POST /api/admin/escrow/release` | `escrow.release` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | `requireAdmin` only | MISSING |
| `POST /api/admin/escrow/refund` | `escrow.refund` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | `requireAdmin` only | MISSING |
| `POST /api/admin/escrow/partial-refund` | `escrow.partial_refund` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | `requireAdmin` only | MISSING |
| `POST /api/admin/escrow/freeze` | `escrow.freeze` | `FINANCE_AND_ESCROW` | `TEAM_MEMBER` | `requireAdmin` only | MISSING |
| `POST /api/admin/escrow/adjustment` | `escrow.adjustment` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | `requireAdmin` only | MISSING |
| `POST /api/admin/disputes/:id/resolve` | `disputes.resolve` | `TRUST_SAFETY_AND_RESOLUTION` | `TEAM_LEADER` | `requireAdmin` only | MISSING |
| `POST /api/admin/disputes/:id/appeal/resolve` | `disputes.resolve_appeal` | `TRUST_SAFETY_AND_RESOLUTION` | `TEAM_LEADER` | `requireAdmin` only | MISSING |

### 12.3 Governance and Enrollment Provisioning Endpoints

| Endpoint | Required Permission | Scope Constraint | Current Guard | Gap Status |
|---|---|---|---|---|
| `POST /api/admin/enrollments` | `admin.enrollment.provision` | TL: own team + Team Member only; PA: approved teams | `requireAdmin` only | MISSING |
| `PATCH /api/admin/enrollments/:id/revoke` | `admin.enrollment.revoke` | TL: enrollments within own team; PA: any approved enrollment | `requireAdmin` only | MISSING |
| `PATCH /api/admin/sellers/:id/approval` | `sellers.update_approval` | `MERCHANT_AND_CATALOG` TL | `requireAdmin` only | MISSING |

### 12.4 Standard Operational Endpoints (Module Gate Sufficient)

| Endpoint | Method | Module Gate | Required Team |
|---|---|---|---|
| `/api/admin/orders` | GET | `orders` | `FULFILLMENT_AND_LOGISTICS` |
| `/api/admin/orders/:id/status` | PATCH | `orders` | `FULFILLMENT_AND_LOGISTICS` |
| `/api/admin/logistics/summary` | GET | `logistics` | `FULFILLMENT_AND_LOGISTICS` |
| `/api/admin/orders/:id/logistics` | POST | `logistics` | `FULFILLMENT_AND_LOGISTICS` |
| `/api/admin/disputes` | GET | `disputes` | `TRUST_SAFETY_AND_RESOLUTION` |
| `/api/admin/disputes/:id` | GET | `disputes` | `TRUST_SAFETY_AND_RESOLUTION` |
| `/api/admin/disputes/:id` | PATCH | `disputes` | `TRUST_SAFETY_AND_RESOLUTION` |
| `/api/admin/users` | GET | `users` | `PLATFORM_GOVERNANCE` |
| `/api/admin/users/:id/verify` | PATCH | `users` | `PLATFORM_GOVERNANCE` |
| `/api/admin/verifications` | GET | `sellers` | `MERCHANT_AND_CATALOG` |
| `/api/admin/verifications/:id/review` | PATCH | `sellers` | `MERCHANT_AND_CATALOG` |
| `/api/admin/product-category/products` | GET | `products` | `MERCHANT_AND_CATALOG` |
| `/api/admin/product-category/products/:id/review` | PATCH | `products` | `MERCHANT_AND_CATALOG` |
| `/api/admin/escrow` | GET | `payments` | `FINANCE_AND_ESCROW` |
| `/api/admin/escrow/ledger` | GET | `payments` | `FINANCE_AND_ESCROW` |
| `/api/admin/team/members` | GET | `admin_team` | `PLATFORM_GOVERNANCE` |
| `/api/admin/enrollments` | GET | `admin_team` | `PLATFORM_GOVERNANCE` |
| `/api/admin/overview` | GET | `dashboard` (all assigned admins) | ALL |

---

## 13. Admin Enrollment Authorization

### 13.1 Current Model (CONFIRMED — SUPERSEDED)

The current implementation uses `admin_invites` / `admin_codes` for identity admission. The 2026-09-14 architecture further extended that model around email-bound invite redemption and separate assignment acceptance.

Both approaches are now **SUPERSEDED** by the Employee ID-bound enrollment model.

### 13.2 Required Replacement

Admin enrollment creation must verify:

1. Creator has an ACTIVE assignment.
2. Creator holds the required enrollment provisioning permission.
3. Team Leader scope is limited to the creator's own assigned team.
4. Target functional role is valid for the target team.
5. Target modules are owned by the target team.
6. Target permissions are within the canonical policy for the target team/role.
7. Creator cannot grant permissions outside their own effective authority.
8. A Team Leader cannot provision a PLATFORM_ADMINISTRATOR enrollment.
9. A Platform Administrator is the only normal authority that can provision Team Leader enrollments.

Enrollment provisioning and assignment creation are therefore distinct authorization concepts:

```text
Enrollment provisioning
    = authority to allow a named Employee ID to establish an Admin identity

Assignment
    = resulting operational authority after successful registration
```

### 13.3 Platform Administrator Escalation Prevention

A TEAM_LEADER must not be able to provision an enrollment whose target role is `PLATFORM_ADMINISTRATOR`.

Rule:

```text
target_functional_role = 'PLATFORM_ADMINISTRATOR'
    → creator MUST be PLATFORM_ADMINISTRATOR
    → ordinary Team Leaders receive 403
```

This is enforced at the service layer and is independent of renderer input.

### 13.4 Enrollment Credential Requirements

All new enrollment credentials are **Employee ID-bound**.

```text
Enrollment record
    → employee_id: REQUIRED
    → credential_hash: REQUIRED
    → target_team: REQUIRED
    → target_functional_role: REQUIRED
    → target_modules: REQUIRED
    → target_permissions: REQUIRED
    → expires_at: REQUIRED
    → revoked_at / consumed_at lifecycle fields

Redemption
    → submitted employee_id MUST match enrollment.employee_id
    → credential hash MUST match
    → enrollment MUST be unused
    → enrollment MUST be unrevoked
    → enrollment MUST be unexpired
```

Email is not part of the enrollment authorization invariant.

Email may remain a contact or recovery attribute on the user profile, but possession or matching of an email address does not authorize Admin account creation.

### 13.5 Enrollment Scope Metadata

When an authorized creator provisions an enrollment, the record carries:

- `employee_id` — intended employee identity
- `target_team` — authoritative functional team
- `target_functional_role` — `TEAM_MEMBER`, `TEAM_LEADER`, or `PLATFORM_ADMINISTRATOR` subject to creator authority
- `target_modules` — subset of canonical modules for the target team
- `target_permissions` — subset of canonical permissions for the target team/role, bounded by creator delegation authority
- `created_by` — provisioning administrator
- `created_by_team` / `created_by_role` — creator context for audit
- `created_at`, `expires_at`, `revoked_at`, `consumed_at`, `consumed_by`

The registration request contains only Employee ID, enrollment credential, and personal account data. The renderer cannot submit replacement team/role/module/permission values as authorization inputs.

## 14. Financial Operation Authorization

### 14.1 Current State (CONFIRMED — INSUFFICIENT)

All financial endpoints use `const adminGuard = requireAdmin || requireRoles('admin')` — only `role === 'admin'` is checked. No team, no role, no permission.

### 14.2 Five-Layer Authorization Test for Financial Actions

For every financially consequential action, ALL five conditions must be met at the backend:

```
1. users.role = 'admin'              (requireAdmin — identity gate)
2. assignment.status = 'ACTIVE'      (requireModuleAccess — assignment gate)
3. assignment.team = <hard team>     (requireModuleAccess — hard team constraint)
4. assignment.functional_role >= TL  (requirePermissionCheck — role constraint)
5. effectivePermissions contains <p> (requirePermissionCheck — permission gate)
```

Conditions 3 and 4 are checked as hard constraints at enforcement time, independently of what the stored permissions array contains.

### 14.3 Financial Authorization Requirements

| Operation | Required Permission | Hard Team | Min Role | Financial Effect |
|---|---|---|---|---|
| `POST /api/admin/escrow/release` | `escrow.release` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | Disburses escrow funds to seller_wallets. Creates settlement_releases. Appends escrow_ledger. **IRREVERSIBLE.** |
| `POST /api/admin/escrow/refund` | `escrow.refund` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | Refunds buyer. Deducts from seller wallet. Creates escrow_refunds. |
| `POST /api/admin/escrow/partial-refund` | `escrow.partial_refund` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | Partial refund. |
| `POST /api/admin/escrow/freeze` | `escrow.freeze` | `FINANCE_AND_ESCROW` | `TEAM_MEMBER` | Freezes escrow (prevents release). |
| `POST /api/admin/escrow/adjustment` | `escrow.adjustment` | `FINANCE_AND_ESCROW` | `TEAM_LEADER` | Direct wallet balance mutation. Creates escrow_adjustments. **IRREVERSIBLE.** |
| `POST /api/admin/disputes/:id/resolve` | `disputes.resolve` | `TRUST_SAFETY_AND_RESOLUTION` | `TEAM_LEADER` | Calls EscrowService. Creates dispute_resolutions. Financial outcome. |
| `POST /api/admin/disputes/:id/appeal/resolve` | `disputes.resolve_appeal` | `TRUST_SAFETY_AND_RESOLUTION` | `TEAM_LEADER` | Resolves appeal with financial outcome. |

### 14.4 Backend Middleware Proposal

```javascript
// PROPOSED — add to backend/middleware/auth.cjs in Job 2.6

// Canonical policy map — hard-coded, never stored in DB
const CANONICAL_POLICY = {
    FULFILLMENT_AND_LOGISTICS: {
        TEAM_MEMBER: new Set(['dashboard.view','orders.view','orders.update_status',
                               'logistics.view','logistics.update']),
        TEAM_LEADER: new Set(['dashboard.view','orders.view','orders.update_status',
                               'logistics.view','logistics.update',
                               'admin.enrollment.provision']),  // scoped to own team at service layer
    },
    TRUST_SAFETY_AND_RESOLUTION: {
        TEAM_MEMBER: new Set(['dashboard.view','disputes.view','disputes.update_status',
                               'buyer_support.view']),
        TEAM_LEADER: new Set(['dashboard.view','disputes.view','disputes.update_status',
                               'buyer_support.view','disputes.resolve','disputes.resolve_appeal',
                               'admin.enrollment.provision']),
    },
    MERCHANT_AND_CATALOG: {
        TEAM_MEMBER: new Set(['dashboard.view','sellers.view','sellers.review_verification',
                               'sellers.record_action','products.view','products.review']),
        TEAM_LEADER: new Set(['dashboard.view','sellers.view','sellers.review_verification',
                               'sellers.record_action','products.view','products.review',
                               'sellers.suspend_verification','sellers.reinstate_verification',
                               'sellers.update_approval','admin.enrollment.provision']),
    },
    FINANCE_AND_ESCROW: {
        TEAM_MEMBER: new Set(['dashboard.view','payments.view','escrow.freeze']),
        TEAM_LEADER: new Set(['dashboard.view','payments.view','escrow.freeze','escrow.release',
                               'escrow.refund','escrow.partial_refund','escrow.adjustment',
                               'admin.enrollment.provision']),
    },
    PLATFORM_GOVERNANCE: {
        TEAM_MEMBER: new Set(['dashboard.view','users.view','users.verify','admin_team.view']),
        TEAM_LEADER: new Set(['dashboard.view','users.view','users.verify','admin_team.view',
                               'admin.enrollment.provision','admin.enrollment.revoke']),
        PLATFORM_ADMINISTRATOR: new Set(['dashboard.view','users.view','users.verify',
                                          'admin_team.view','admin.enrollment.provision',
                                          'admin.enrollment.revoke','admin.assignment.manage']),
    },
};

function getCanonicalPermissions(team, functionalRole) {
    return CANONICAL_POLICY[team]?.[functionalRole] ?? new Set();
}

function computeEffectivePermissions(assignment) {
    const granted = new Set(
        Array.isArray(assignment.permissions) ? assignment.permissions
        : (typeof assignment.permissions === 'string' ? JSON.parse(assignment.permissions) : [])
    );
    const canonical = getCanonicalPermissions(assignment.team, assignment.functional_role);
    return new Set([...granted].filter(p => canonical.has(p)));
}

async function getActiveAdminAssignment(userId) {
    const result = await db.query(
        `SELECT id, team, functional_role, modules, permissions, status
           FROM admin_assignments WHERE user_id=$1 AND status='ACTIVE' LIMIT 1`,
        [userId]
    );
    return result.rows[0] ?? null;
}

// Canonical module ownership map — defines which modules each team owns.
// A stored assignment.modules entry that is not in this set for the admin's team
// is rejected at runtime regardless of what the DB record contains (INV-W).
const CANONICAL_MODULES = {
    FULFILLMENT_AND_LOGISTICS:   new Set(['orders', 'logistics']),
    TRUST_SAFETY_AND_RESOLUTION: new Set(['disputes', 'buyer_support']),
    MERCHANT_AND_CATALOG:        new Set(['sellers', 'products']),
    FINANCE_AND_ESCROW:          new Set(['payments']),
    PLATFORM_GOVERNANCE:         new Set(['users', 'admin_team']),
    // 'dashboard' is cross-cutting and not team-owned — handled separately
};

function requireModuleAccess(moduleId) {
    return async (req, res, next) => {
        // Layer 1: Admin identity gate
        if (!req.user || req.user.role !== 'admin')
            return res.status(401).json({ message: 'Authentication required' });

        // Layer 2: Active assignment gate
        const assignment = await getActiveAdminAssignment(req.user.id);
        if (!assignment)
            return res.status(403).json({ code: 'ASSIGNMENT_REQUIRED', message: 'No active module assignment' });

        // Layer 3: Module exists and is within canonical team ownership
        // (dashboard is a cross-cutting module available to all assigned admins)
        if (moduleId !== 'dashboard') {
            const canonicalModules = CANONICAL_MODULES[assignment.team] ?? new Set();
            if (!canonicalModules.has(moduleId))
                // The requested module is not owned by this admin's team — reject regardless
                // of what the stored assignment.modules array contains (INV-W)
                return res.status(403).json({ code: 'MODULE_ACCESS_DENIED',
                    message: `Module '${moduleId}' is not owned by team '${assignment.team}'` });
        }

        // Layer 4: Module is permitted for the functional role (canonical role policy)
        // (currently all assigned modules are permitted for both TM and TL within their team —
        //  this layer is a forward-compatibility hook for future role-restricted modules)

        // Layer 5: Module is present in the assignment's effective module set
        const assignedModules = Array.isArray(assignment.modules) ? assignment.modules : [];
        if (moduleId !== 'dashboard' && !assignedModules.includes(moduleId))
            return res.status(403).json({ code: 'MODULE_ACCESS_DENIED',
                message: `Module '${moduleId}' not in assigned module set` });

        req.adminAssignment = assignment;
        req.adminEffectivePermissions = computeEffectivePermissions(assignment);
        return next();
    };
}

function requirePermissionCheck(permission, hardTeam = null) {
    return (req, res, next) => {
        const ep = req.adminEffectivePermissions;
        if (!ep) return res.status(403).json({ code: 'ASSIGNMENT_REQUIRED', message: 'No assignment context' });
        // Hard team constraint enforced independently
        if (hardTeam && req.adminAssignment?.team !== hardTeam)
            return res.status(403).json({ code: 'PERMISSION_DENIED', message: `Team '${req.adminAssignment?.team}' not permitted for this action` });
        if (!ep.has(permission))
            return res.status(403).json({ code: 'PERMISSION_DENIED', message: `Permission '${permission}' not granted` });
        return next();
    };
}
```

---

## 15. `/api/auth/me` Contract Proposal

### 15.1 Current Response (CONFIRMED)

For admin accounts: `{ user: {..., role: 'admin', admin_role: 'ADMIN', admin_department: null}, onboarding: null }`. No assignment context.

### 15.2 Proposed Response Shape

For an ACTIVE admin:
```json
{
  "user": { "...existing fields unchanged..." },
  "onboarding": null,
  "adminContext": {
    "assignmentStatus": "ACTIVE",
    "team": "FULFILLMENT_AND_LOGISTICS",
    "functionalRole": "TEAM_MEMBER",
    "modules": ["orders", "logistics"],
    "effectivePermissions": ["orders.view", "orders.update_status", "logistics.view"],
    "isTeamLeader": false,
    "isPlatformAdmin": false,
    "assignmentId": "uuid",
    "assignedAt": "2026-09-14T10:00:00Z"
  }
}
```

Note: the response returns **effective permissions** (already intersected with canonical policy), not raw granted permissions. The renderer never sees the raw granted set.

For an unassigned admin:
```json
{
  "user": { "...existing fields..." },
  "onboarding": null,
  "adminContext": {
    "assignmentStatus": "ASSIGNMENT_REQUIRED",
    "team": null, "functionalRole": null,
    "modules": [], "effectivePermissions": [],
    "isTeamLeader": false, "isPlatformAdmin": false,
    "assignmentId": null, "assignedAt": null
  }
}
```

### 15.3 Backward Compatibility

- Non-admin users: `adminContext` is `null`. No change to their response shape.
- Python Admin app: does not consume `adminContext`. Untouched.
- Existing Electron code: `adminContext` is additive. Existing code ignoring it continues to function.

---

## 16. Assignment and Enrollment API Contract

### 16.1 `GET /api/admin/assignment/me`

Guards: `auth`, `requireAdmin`.

Returns the current Admin's assignment context.

If no ACTIVE assignment exists:

```json
{ "assignmentStatus": "ASSIGNMENT_REQUIRED" }
```

### 16.2 `POST /api/admin/register`

Public account-establishment endpoint for new Admin self-registration.

Request conceptually contains:

```json
{
  "employeeId": "123456",
  "enrollmentCredential": "1234567890",
  "name": "Employee Name",
  "password": "strong-password",
  "confirmPassword": "strong-password",
  "birthdate": "2000-01-01",
  "sex": "male",
  "fullAddress": "..."
}
```

Important rules:

- No email is required for identity establishment.
- No team is accepted from the request.
- No functional role is accepted from the request.
- No module list is accepted from the request.
- No permission list is accepted from the request.
- The enrollment record is authoritative for assignment data.
- User creation, initial assignment creation, and enrollment consumption occur in one transaction.
- A reused, expired, revoked, or mismatched enrollment is rejected.
- An Employee ID already belonging to an Admin identity cannot register another Admin account.

### 16.3 Enrollment Provisioning

The exact REST route names are implementation-level and must be finalized during the implementation-plan stage, but the authorization contract is fixed:

```text
Platform Administrator
    → may provision Team Leader enrollments
    → may provision Team Member enrollments
    → may provision Platform Administrator enrollments subject to existing-PA governance rules

Team Leader
    → may provision Team Member enrollments only
    → target_team MUST equal creator.assignment.team
    → may NOT provision Team Leader or Platform Administrator enrollments

Team Member
    → may NOT provision Admin enrollments
```

Enrollment provisioning must be authenticated, permission-gated, team-scoped, auditable, single-use, expirable, and revocable.

### 16.4 Assignment Management (Platform Administrator Only)

```text
GET    /api/admin/assignment/list
POST   /api/admin/assignment/suspend/:id
POST   /api/admin/assignment/reinstate/:id
DELETE /api/admin/assignment/revoke/:id
```

These remain governed by `admin.assignment.manage`.

Direct assignment management does not replace the normal self-registration enrollment process; it is a governance operation for lifecycle management, correction, migration, and controlled administrative changes.

## 17. Electron Authorization Context

### 17.1 Authorization Data Classification

| Data | Classification | Source | Renderer Trust Level |
|---|---|---|---|
| JWT | AUTHORITATIVE | safeStorage (main process only) | Never exposed to renderer |
| `users.role` | AUTHORITATIVE | Backend `/api/auth/me` | Via IPC — read-only display |
| `assignmentStatus` | AUTHORITATIVE | Backend `adminContext` | Via IPC — read-only |
| `team` | AUTHORITATIVE | Backend assignment record | Display only — renderer cannot modify |
| `functionalRole` | AUTHORITATIVE | Backend assignment record | Display only — renderer cannot modify |
| `modules` | AUTHORITATIVE | Backend assignment record | Navigation filtering (defense-in-depth only) |
| `effectivePermissions` | AUTHORITATIVE | Backend (canonical-intersected) | UI state (defense-in-depth only) |
| Navigation visibility | DERIVED | Derived from `modules` | UI only — not a security boundary |
| Button enabled/disabled | DERIVED | Derived from `effectivePermissions` | UI only — defense-in-depth |

Note: the renderer receives **effective permissions** (already intersected with canonical policy). It never sees raw granted permissions.

### 17.2 What the Renderer Must NOT Do

- Submit `team`, `functionalRole`, `permissions`, or `modules` as authorization inputs in request payloads
- Reconstruct or infer canonical policy independently
- Cache `adminContext` across sessions without re-validating via `/api/auth/me`
- Treat hidden or disabled UI elements as a security guarantee

---

## 18. IPC Authorization Requirements

### 18.1 New IPC Channels Required

Additions to `ADMIN_CHANNELS` in `shared/ipc-contracts.ts`:

```typescript
GET_ASSIGNMENT: 'admin:assignment:get',
```

Enrollment provisioning and revocation channels may be added only where the corresponding governance UI is implemented. They must expose the minimum fields needed by the final backend contract and must not accept authorization claims such as team, functional role, modules, or permissions as trusted renderer input.

### 18.2 New Types Required

```typescript
export type AssignmentStatus = 'ASSIGNMENT_REQUIRED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

export interface AdminAssignmentContext {
    assignmentStatus: AssignmentStatus;
    team: string | null;
    functionalRole: 'TEAM_MEMBER' | 'TEAM_LEADER' | 'PLATFORM_ADMINISTRATOR' | null;
    modules: string[];
    effectivePermissions: string[];  // canonical-intersected — not raw granted
    isTeamLeader: boolean;
    isPlatformAdmin: boolean;
    assignmentId: string | null;
    assignedAt: string | null;
}

// AdminUser extended:
export interface AdminUser {
    id: string; name: string; email: string; role: 'admin'; admin_role: 'ADMIN';
    admin_department: null; employee_id?: string | null; created_at?: string;
    assignmentContext?: AdminAssignmentContext | null; // NEW
}

// ViewState extended (App.tsx):
type ViewState =
    | { view: 'CHECKING_SESSION' }
    | { view: 'LOGIN'; connectivityWarning?: boolean }
    | { view: 'OTP_CHALLENGE'; challengeId: string; maskedEmail?: string }
    | { view: 'REGISTER' }
    | { view: 'ASSIGNMENT_REQUIRED'; user: AdminUser }   // NEW
    | { view: 'ADMIN_SHELL'; user: AdminUser; connectivityWarning?: boolean };
```

### 18.3 IPC Authorization Rules

1. All operational IPC handlers verify a valid session via `secureStore.getSession()` (already done).
2. Assignment check occurs in `GET_SESSION` and `LOGIN` handlers before `ADMIN_SHELL` is entered.
3. Operational IPC handlers do not individually check assignment — the backend enforces this via `requireModuleAccess()`.
4. If a backend 403 response contains `code: 'ASSIGNMENT_REQUIRED'`, the Electron app transitions to `ASSIGNMENT_REQUIRED` view (not generic forbidden banner). This handles mid-session revocation.
5. The renderer must NOT pass `team`, `functionalRole`, `effectivePermissions`, `modules`, or `permissions` in IPC request payloads for authorization purposes.

---

## 19. `ASSIGNMENT_REQUIRED` Semantics

### 19.1 When It Is Entered

- Login: Admin identity is valid but has no ACTIVE assignment.
- Session restore: stored token is valid but assignment is absent, suspended, or revoked.
- Mid-session: an operational API returns 403 with `code: 'ASSIGNMENT_REQUIRED'`.
- Legacy Admin migration: existing identity has not yet received an authorized assignment.

A newly registering Admin should normally bypass this state because enrollment creates the initial assignment atomically.

### 19.2 What the Renderer May Display

- Admin name and authenticated status
- Employee ID
- A restricted status explaining that operational access requires an authorized assignment; no self-service privilege selection
- Backend-resolved assignment information when a server-authorized recovery operation returns it
- Sign Out

### 19.3 What the Renderer Must NOT Display

Any operational module, operational data, or team/role/module/permission selection controls.

### 19.4 Security Invariants for `ASSIGNMENT_REQUIRED`

- JWT is retained in safeStorage.
- Session is not evicted solely because assignment authorization is absent.
- Operational APIs remain unavailable.
- The renderer cannot self-assign team, role, modules, or permissions.
- The normal new-registration path is not dependent on a second assignment-acceptance step after account creation.

## 20. Revocation Model

### 20.1 Session Validity vs. Assignment Validity

| Check | How Enforced | Backend Response | Electron Reaction |
|---|---|---|---|
| Session validity | JWT expiry + revocation store | 401 | Evict session → LOGIN |
| Assignment validity | `admin_assignments.status` query on every request | 403 `ASSIGNMENT_REQUIRED` | Preserve session → `ASSIGNMENT_REQUIRED` view |

### 20.2 Mid-Session Revocation

1. Assignment revoked server-side
2. Admin's next API call returns HTTP 403 with `code: 'ASSIGNMENT_REQUIRED'`
3. Electron session PRESERVED (INV-J)
4. App transitions to `ASSIGNMENT_REQUIRED` view
5. Admin cannot re-enter shell without a new valid invite

### 20.3 No Stale Assignment Cache

`adminContext` is refreshed on every `GET_SESSION` call via fresh `/api/auth/me`. No separate cache invalidation is needed.

---
## 21. Database Schema Proposal

### 21.1 New Table: `admin_assignments` (PROPOSED — do not create yet)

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
    enrollment_id UUID REFERENCES admin_enrollments(id) ON DELETE SET NULL,

    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    suspended_at TIMESTAMPTZ,
    suspended_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);
```

Required uniqueness behavior:

- At most one ACTIVE assignment per Admin.
- At most one ACTIVE TEAM_LEADER per team.
- Historical assignments remain queryable after revoke/suspend.

### 21.2 New Table: `admin_enrollments` (PROPOSED — canonical registration authorization record)

```sql
CREATE TABLE admin_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    employee_id TEXT NOT NULL,

    credential_hash TEXT NOT NULL,

    target_team TEXT NOT NULL CHECK (target_team IN (
        'FULFILLMENT_AND_LOGISTICS',
        'TRUST_SAFETY_AND_RESOLUTION',
        'MERCHANT_AND_CATALOG',
        'FINANCE_AND_ESCROW',
        'PLATFORM_GOVERNANCE'
    )),

    target_functional_role TEXT NOT NULL CHECK (target_functional_role IN (
        'TEAM_MEMBER', 'TEAM_LEADER', 'PLATFORM_ADMINISTRATOR'
    )),

    target_modules TEXT[] NOT NULL DEFAULT '{}',
    target_permissions JSONB NOT NULL DEFAULT '[]'::JSONB,

    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by_team TEXT,
    created_by_role TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    consumed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
);
```

Required invariants:

- `employee_id` is mandatory.
- `credential_hash` is mandatory; plaintext credential is never stored.
- Employee ID + credential are the redemption pair.
- An enrollment is single-use.
- Enrollment expires and is revocable.
- The same Employee ID must not have more than one simultaneously valid unconsumed enrollment unless an explicit replacement policy allows it.
- Enrollment target data is authoritative and cannot be overridden by the registration request.
- Enrollment creation must validate canonical team/role/module/permission policy before the record becomes redeemable.
- Enrollment provisioning is itself authorized by the creator's current assignment and delegation scope.

### 21.3 Legacy `admin_invites` / `admin_codes` (RETIRE — no longer part of the target architecture)

The following existing structures are retained only long enough to support controlled migration and cleanup:

- `admin_invites`
- `admin_codes`
- `invite_department`
- `code_department`
- email-bound redemption semantics
- `intended_email` legacy field
- old invite/code assignment acceptance flow

They must not be extended to implement the new registration system.

After migration and fresh verification establish that no supported production path depends on them, they should be removed through a dedicated schema cleanup.

### 21.4 `users` Identity Fields

The target architecture uses `users.admin_employee_id` as the persistent Employee ID for Admin identities.

The final Admin registration contract must ensure:

```text
users.role = 'admin'
users.admin_employee_id = enrollment.employee_id
```

The exact existing repository column/constraint implementation must be verified during implementation planning before migration work begins.

Email remains a profile/contact attribute if retained by the broader user model; it is not the Admin identity binding.

### 21.5 Assignment Integrity Constraints Summary

| Constraint | Enforcement Mechanism | Invariant |
|---|---|---|
| One ACTIVE assignment per Admin | Partial unique index or equivalent DB constraint | INV-A |
| At most one ACTIVE TEAM_LEADER per team | Partial unique index or equivalent DB constraint | INV-M |
| Team must be valid | DB CHECK + service validation | Assignment validity |
| Functional role must be valid | DB CHECK + service validation | Assignment validity |
| Modules must be owned by team | Service validation + runtime canonical check | INV-N / INV-W |
| Permissions must be within canonical policy | Service validation + runtime intersection | INV-N |
| Creator cannot grant beyond own effective authority | Service-layer delegation check | INV-S |
| PA enrollment/assignment requires PA authority | Service-layer hierarchy check | INV-O / INV-V |
| Enrollment must be Employee ID-bound | DB/service validation | INV-P |
| Enrollment must be single-use / expirable / revocable | DB/service validation | Enrollment lifecycle |

## 22. Backward Compatibility and Decommissioning

| Location | Current Usage | Classification | Target Action |
|---|---|---|---|
| `requireAdmin()` | Identity gate: `role !== 'admin'` | KEEP | Preserve |
| `requireAdminRoles()` | Deprecated no-op | DEPRECATE | Remove during cleanup |
| `ipcHandlers.ts` `GET_SESSION` | Role-only session validation | REFACTOR | Add assignment resolution |
| `ipcHandlers.ts` `LOGIN` | Current email/password login | SUPERSEDED FOR TARGET ADMIN AUTH | Update to Employee ID + password under separate login correction |
| `ipcHandlers.ts` `REGISTER` | Old invite/code registration | REPLACE | Implement enrollment-based self-registration |
| `apiClient.ts` `login(email,password)` | Current Admin login client | SUPERSEDED FOR TARGET ADMIN AUTH | Replace with Employee ID credential contract |
| `apiClient.ts` `registerAdmin()` | Old invite registration | REPLACE | Enrollment-based registration |
| `admin_invites` | Old registration/invitation store | RETIRE | No new dependencies |
| `admin_codes` | Old access-code store | RETIRE | No new dependencies |
| `admin_assignments` | Target operational authorization | KEEP / IMPLEMENT | Canonical current assignment |
| `admin_enrollments` | Target registration authorization | NEW | Canonical onboarding record |
| `canGenerateAdminInvites()` | Any-Admin enrollment generation | REPLACE | Enrollment provisioning authorization |
| `/api/auth/me` | Session validation response | REFACTOR | Include `adminContext` |
| Electron `ASSIGNMENT_REQUIRED` | Not present in current implementation | ADD | Restricted authorization state |

### 22.1 Legacy Admin Accounts

Existing Admin identities may continue to exist for migration purposes.

They must not receive automatic operational privileges merely because they were created under the old registration system.

Until an ACTIVE assignment exists:

```text
users.role = 'admin'
    ↓
valid authentication
    ↓
ASSIGNMENT_REQUIRED
```

The exact mechanism for migrating legacy Admin identities to Employee ID + the new login credential contract is a separate implementation-planning concern. No implicit team or role is assigned by migration.

### 22.2 Old Registration Removal Boundary

The old registration procedure is not a compatibility branch of the new architecture.

The implementation job must explicitly identify and remove:

- old Register Admin UI fields for email-bound code admission
- old invite/code registration request contracts
- old assignment-acceptance-as-registration completion path
- old invite/code generation paths once their migration purpose is exhausted
- dead Python exposure associated with the retired procedure, subject to the already-established Electron migration boundary

The new system should have one supported normal Admin registration procedure:

```text
Employee ID + enrollment credential + personal account data
    → self-registration
    → atomic identity + initial assignment
```

### Route Guard Upgrade Priority

The backend authorization sequencing remains unchanged:

**Priority 1:** financial operations

**Priority 2:** enrollment provisioning and assignment governance

**Priority 3:** all remaining operational modules

Electron navigation filtering must not be treated as the security boundary until the backend guards are deployed and verified.

## 23. Security Invariants

All invariants are MANDATORY for Job 2.6. Violation constitutes a security defect that must be resolved before the job is considered complete.

**INV-A: Identity ≠ Authorization**
`users.role = 'admin'` alone is insufficient for any operational admin endpoint.

**INV-B: Unassigned Admin Must Not Enter AdminShell**
No active assignment → `ASSIGNMENT_REQUIRED` view, never `ADMIN_SHELL`.

**INV-C: UI Hiding Is Not a Security Boundary**
Module hidden from navigation does not mean access is denied. Backend enforces module access on every API call.

**INV-D: Unauthorized API Call Returns 403 (Not 401)**
Assignment denial is HTTP 403. Session must NOT be evicted on 403.

**INV-E: Renderer Cannot Elevate Permissions**
`team`, `functionalRole`, `effectivePermissions`, `modules` come from the backend. IPC handlers must not accept these as authorization inputs from renderer payloads.

**INV-F: Invitation Requires Explicit Permission**
`admin.enrollment.provision` is required for Admin enrollment provisioning. Only TEAM_LEADER (own-team scope) and PLATFORM_ADMINISTRATOR may hold this.

**INV-G: Financial Mutations Require Action-Level Permission AND Team Constraint**
`escrow.release`, `escrow.refund`, `escrow.adjustment`, `disputes.resolve` require both the explicit permission in effective permissions AND `assignment.team` to match the hard team constraint. Both checks are enforced independently.

**INV-H: Assignment Revocation Is Backend-Enforced Per Request**
`requireModuleAccess()` queries `admin_assignments` live on every request. Not cached per session in the backend.

**INV-I: Platform Administrator Cannot Self-Appoint**
No self-service path from TEAM_MEMBER or TEAM_LEADER → PLATFORM_ADMINISTRATOR. `admin.assignment.manage` is required and can only be held by an existing PA.

**INV-J: Session and Assignment Are Independent**
JWT validity ≠ assignment validity. 403 preserves session. 401 evicts session.

**INV-K: Finance Authority Is Team-Scoped — Hard Constraint**
`escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, `escrow.freeze` require `assignment.team = 'FINANCE_AND_ESCROW'` as a hard constraint enforced independently at the backend, even if the stored permissions array were artificially injected.

**INV-L: Model A Unified Identity Is Preserved**
No return to departmental login flows or Phase 1 role codes. All admins use one application, one login, one identity system.

**INV-M: At Most One ACTIVE Team Leader Per Functional Team**
Enforced by database-level partial unique index on `(team, functional_role)` where `status = 'ACTIVE' AND functional_role = 'TEAM_LEADER'`. Reassignment atomically revokes the existing TL before activating a new one.

**INV-N: Stored Permissions Cannot Exceed Canonical Team/Role Policy**
`effectivePermissions = grantedPermissions ∩ CanonicalPolicy(team, functionalRole)`. The canonical policy is a server-side hard-coded map. A granted permission that violates canonical policy is rejected at assignment creation and silently excluded at enforcement time.

**INV-O: A Team Leader Cannot Create or Grant PLATFORM_ADMINISTRATOR Assignments**
`target_functional_role = 'PLATFORM_ADMINISTRATOR'` in any invite or assignment requires the creator to hold `admin.assignment.manage` (PA only). TEAM_LEADER receives 403 regardless of request body content.

**INV-P: Enrollment Is Employee ID-Bound**
Every new `admin_enrollments` record is bound to an intended Employee ID. Redemption requires the submitted Employee ID to match the enrollment record and the supplied credential to match the stored credential hash. Email is not an authorization binding.

**INV-Q: Legacy Invitation/Code Registration Is Deprecated**
Existing `admin_invites` and `admin_codes` are migration-only legacy structures. They must not be used to create new Admin identities under the target architecture, must not establish new privileged assignments, and are scheduled for retirement.

**INV-R: Backend Authorization Is Complete Before Electron Relies on UI Filtering**
All `/api/admin/*` Priority 1 and Priority 2 route guards must be deployed and verified before any Electron UI navigation filtering is relied upon as an access control mechanism. See Section 25 Phase ordering.

**INV-S: All Five Validation Layers Must Pass Before Assignment Becomes ACTIVE**
Assignment validity + team policy + functional role policy + delegation authority + privilege hierarchy must all pass at the service layer. See Section 8.4.

**INV-T: First Platform Administrator Bootstrap Is Exclusively Script-Based**
The first Platform Administrator assignment can only be established by running `node scripts/designate-platform-admin.cjs <email>` on the server. This path is not exposed through any API endpoint, Electron renderer, self-service UI, Team Leader privilege, or IPC handler. The script validates that the target is an existing `users.role = 'admin'` account and that no ACTIVE Platform Administrator assignment already exists. See Section 26, Q-1.

**INV-U: An ACTIVE Team Leader May Provision Team Member Enrollments Only for Their Own Assigned Team**
Holding `admin.enrollment.provision` in effective permissions grants the capability; the scope constraint `enrollment.target_team = assignment.team` is enforced independently at the service layer. A Team Leader targeting any other team receives HTTP 403 regardless of their effective permissions. See Section 10.4.

**INV-V: A Team Leader Cannot Create or Grant a Platform Administrator Assignment**
`target_functional_role = 'PLATFORM_ADMINISTRATOR'` in any invitation or assignment operation requires the creator to hold `admin.assignment.manage`, which exists only in the canonical policy for `PLATFORM_GOVERNANCE + PLATFORM_ADMINISTRATOR`. Any other functional role receives HTTP 403. This is enforced independently at the service layer — not through UI filtering. See Section 13.3 and INV-O.

**INV-W: A Stored Module Assignment Cannot Override Canonical Team Module Ownership**
`requireModuleAccess(moduleId)` validates `moduleId` against `CANONICAL_MODULES[assignment.team]` as an independent check before consulting the stored `assignment.modules` array. A module identifier present in the stored array but not owned by the admin's team is rejected at runtime (HTTP 403 `MODULE_ACCESS_DENIED`). Effective module access = `assignment.modules ∩ CANONICAL_MODULES[team]`. See Section 14.4.

---
## 24. Threat Model

**T-01: Compromised TEAM_MEMBER Account**
Current: Full shell + escrow access. After Job 2.6: restricted to assigned modules only. Financial endpoints return 403 (hard team + permission checks). Invite generation returns 403. Enforcement: `requireModuleAccess()` + `requirePermissionCheck()` + canonical policy.

**T-02: Renderer JavaScript Tampering**
Current: Navigation shows all modules. After Job 2.6: renderer modifications only affect UI. Backend enforces module access on every API call via `requireModuleAccess()`. Enforcement: backend middleware + Electron contextBridge isolation.

**T-03: Direct IPC Invocation Bypass**
Current: Any IPC call succeeds if JWT is valid. After Job 2.6: backend validates JWT + assignment + canonical policy on every call. No IPC handler accepts team or permission claims from renderer. Enforcement: contextBridge allowlist + backend middleware.

**T-04: Direct API Invocation with Stolen JWT**
Current: Any valid admin JWT reaches all admin endpoints. After Job 2.6: the JWT owner must have an ACTIVE assignment with specific module, team, and effective permission. Enforcement: backend middleware.

**T-05: Forged Team/Role in IPC Request Payload**
Current: Not currently exploitable (no such fields in IPC contracts). After Job 2.6: operational IPC handlers do not accept `team` or `permissions` parameters. Initial assignment creation reads these from the authoritative enrollment record, never from the registration request body. Enforcement: IPC contract design + backend.

**T-06: Stale Assignment Context in Electron**
Current: Not applicable. After Job 2.6: backend queries `admin_assignments` live on every request; session restore re-fetches `/api/auth/me` with fresh `adminContext`. Enforcement: per-request backend query + session restore.

**T-07: Mid-Session Assignment Revocation**
Current: Not applicable. After Job 2.6: first API call after revocation returns 403 `ASSIGNMENT_REQUIRED`; Electron transitions to `ASSIGNMENT_REQUIRED` view; session preserved. Detection latency: one API call. Enforcement: backend middleware + Electron 403 handling.

**T-08: Unauthorized Admin Enrollment Provisioning (C-02)**
Current: Any admin can create legacy invite/code records. After Job 2.6: the enrollment-provisioning endpoint requires `admin.enrollment.provision` in effective permissions; TEAM_MEMBER receives 403. Enforcement: `requirePermissionCheck('admin.enrollment.provision')`.

**T-09: Unauthorized Escrow Release (C-01)**
Current: Any valid admin JWT can call `POST /api/admin/escrow/release`. After Job 2.6: requires `requireModuleAccess('payments')` (FINANCE_AND_ESCROW team hard constraint) + `requirePermissionCheck('escrow.release', 'FINANCE_AND_ESCROW')` + canonical policy enforces role minimum = TEAM_LEADER. All other admins receive 403. Enforcement: multi-layer backend middleware.

**T-10: Self-Promotion to Platform Administrator**
Current: Not applicable (no role system). After Job 2.6: creating any PLATFORM_ADMINISTRATOR invite requires `admin.assignment.manage` held only by existing PAs. TEAM_MEMBER and TEAM_LEADER receive 403. Enforcement: service-layer scope validation.

**T-11: Unauthorized Dispute Resolution**
Current: Any admin can call dispute resolve endpoints. After Job 2.6: requires `requireModuleAccess('disputes')` (TRUST_SAFETY_AND_RESOLUTION only) + `requirePermissionCheck('disputes.resolve')` (TEAM_LEADER+ only). Enforcement: backend middleware.

**T-12: Permission Injection via Assignment Record**
Attack: Attacker manipulates assignment creation request to add `escrow.release` to a FULFILLMENT_AND_LOGISTICS assignment.
Expected result: Rejected at two layers — (1) service-layer validates permissions against canonical policy during assignment creation and rejects `escrow.release` for `FULFILLMENT_AND_LOGISTICS`; (2) even if persisted due to data corruption, `requirePermissionCheck` enforces the hard team constraint `assignment.team = 'FINANCE_AND_ESCROW'` independently of the stored permissions array.
Enforcement: INV-N + INV-K + service-layer validation.

**T-13: Concurrent TEAM_LEADER Creation (Race Condition)**
Attack: Two concurrent requests attempt to create ACTIVE Team Leader assignments for the same team.
Expected result: Only one succeeds. The database partial unique index on `(team, functional_role) WHERE status='ACTIVE' AND functional_role='TEAM_LEADER'` causes a unique constraint violation for the second write. The service layer wraps Team Leader creation in a transaction with the uniqueness check.
Enforcement: INV-M + database constraint.

**T-14: Team Leader Creates Platform Administrator Assignment**
Attack: TEAM_LEADER manipulates invitation request body to set `target_functional_role = 'PLATFORM_ADMINISTRATOR'`.
Expected result: 403. The service-layer validates that creating a PA assignment requires the creator to hold `admin.assignment.manage`, which is only in the canonical policy for `PLATFORM_GOVERNANCE + PLATFORM_ADMINISTRATOR`. Any other creator role is rejected regardless of request body content.
Enforcement: INV-O + service-layer privilege hierarchy check.

**T-15: Legacy Registration Credential Abuse**
Attack: An old `admin_invites` or `admin_codes` record is used to attempt a new Admin registration or privileged assignment.
Expected result: The target architecture rejects the legacy record as a supported new-registration credential. New Admin creation requires an Employee ID-bound `admin_enrollments` record.
Enforcement: INV-Q + enrollment validation.

**T-16: Backend/UI Ordering Gap (Electron Before Backend)**
Attack: Electron UI with navigation filtering is deployed against a backend that still uses `requireAdmin`-only guards.
Expected architectural result: Not permitted. INV-R mandates that Priority 1 (financial) and Priority 2 (invite/governance) backend guards must be deployed and verified before Electron navigation filtering is activated. The implementation order in Section 25 enforces this sequencing.
Enforcement: INV-R + Phase ordering in Section 25.

**T-17: Bootstrap Abuse — Unauthorized PA Establishment**
Attack: Attacker attempts to establish a Platform Administrator assignment through any of: Electron renderer manipulation, a public/authenticated API call, Team Leader privilege escalation, a forged assignment record, or local storage/session state modification.
Expected result: All paths are rejected. The only valid bootstrap path is the server-side CLI script (`scripts/designate-platform-admin.cjs`), which requires direct server environment access. No HTTP endpoint exists for this operation. Electron cannot trigger it. Any other admin account attempting to create a PA assignment without holding `admin.assignment.manage` receives HTTP 403.
Enforcement: INV-T + INV-O + INV-I + service-layer privilege hierarchy check.

**T-18: Cross-Team Team Leader Enrollment Provisioning**
Attack: A Team Leader submits the enrollment-provisioning request with `target_team` set to a team other than their own assignment team.
Expected result: HTTP 403 from the scope constraint check. The service layer validates `target_team = assignment.team` independently of the `admin.enrollment.provision` permission check. The Team Leader may hold the permission; the scope violation alone is sufficient to reject the request.
Enforcement: INV-U + scope constraint in service layer.

**T-19: Team Leader Sets Target Role to Platform Administrator**
Attack: A Team Leader sets `target_functional_role = 'PLATFORM_ADMINISTRATOR'` in an enrollment-provisioning request body (regardless of target team).
Expected result: HTTP 403. The service layer checks that creating a PA assignment requires `admin.assignment.manage` in effective permissions, which exists only in the canonical policy for `PLATFORM_GOVERNANCE + PLATFORM_ADMINISTRATOR`. TEAM_LEADER effective permissions never include `admin.assignment.manage`. The rejection is independent of request body content.
Enforcement: INV-V + INV-O + service-layer privilege hierarchy check (§13.3).

**T-20: Module Assignment Tampering — Cross-Team Module in Stored Array**
Attack: An assignment record (through data corruption or injection attempt during assignment creation) contains a module identifier owned by a different team — e.g., `team = 'FULFILLMENT_AND_LOGISTICS'` but `modules` includes `'payments'`.
Expected result: Runtime module authorization denied. `requireModuleAccess('payments')` checks `CANONICAL_MODULES['FULFILLMENT_AND_LOGISTICS']` first (Layer 3), finds `'payments'` is not a canonical module for that team, and returns HTTP 403 `MODULE_ACCESS_DENIED` — regardless of whether `'payments'` appears in the stored `assignment.modules` array.
At assignment creation: the service-layer validates that all modules in `target_modules` are within `CANONICAL_MODULES[target_team]` and rejects the record before it is written (INV-S, Layer 3).
Enforcement: INV-W + CANONICAL_MODULES runtime check + service-layer creation validation.

---
## 25. Job 2.6 Implementation Dependencies

Implementation MUST follow this phase order. No phase may begin until all items in the preceding phase are complete and verified. This architecture correction does not itself authorize implementation.

### Phase 1 — Authorization Model (Job 2.6.1 — COMPLETE)
- Architecture specification, permission vocabulary, canonical policy map, security invariants, registration/enrollment model

### Phase 2 — Database Foundation
1. Migration: Create `admin_assignments` table with both uniqueness constraints (one-active-per-admin, one-active-TL-per-team)
2. Migration: Create `admin_enrollments` table with Employee ID binding, credential hashing, lifecycle fields, and target assignment metadata
3. Verify all constraints and enrollment lifecycle columns are active before application code is written
4. Identify all live dependencies on `admin_invites` / `admin_codes` before removing them

### Phase 3 — Backend Assignment + Authorization (ALL complete before Phase 4)
5. Add `CANONICAL_POLICY` map to `backend/middleware/auth.cjs`
6. Add `computeEffectivePermissions()` utility
7. Add `getActiveAdminAssignment(userId)` utility
8. Add `requireModuleAccess(moduleId)` middleware
9. Add `requirePermissionCheck(permission, hardTeam?)` middleware
10. Update `GET /api/auth/me` to include `adminContext` with effective permissions for Admin users
11. Create `GET /api/admin/assignment/me` endpoint
12. Replace old registration with Employee ID + enrollment credential self-registration at the chosen `/api/admin/register` contract
13. Create enrollment provisioning endpoint(s) guarded by `admin.enrollment.provision`
14. Create enrollment revocation endpoint guarded by `admin.enrollment.revoke`
15. Enforce all five assignment/enrollment validation layers, including PA escalation prevention, Team Leader uniqueness, Employee ID binding, and delegation authority
16. **Priority 1 guards — financial endpoints (must be deployed and verified)**
17. **Priority 2 guards — enrollment provisioning and assignment governance**
18. Replace legacy `canGenerateAdminInvites()` authorization with assignment-aware enrollment provisioning authorization
19. **Priority 3 guards — all remaining operational endpoints**
20. **Security verification checkpoint:** Priority 1 and Priority 2 backend guards verified before Electron navigation filtering

### Phase 4 — Electron Session + Registration Integration
21. Update `ipc-contracts.ts`: Add `AdminAssignmentContext`, `AssignmentStatus`, and the final registration/enrollment request types
22. Update `apiClient.ts` Admin login contract to use Employee ID + password for the target authentication model
23. Update `apiClient.ts` registration client to submit Employee ID + enrollment credential and personal account data
24. Update `ipcHandlers.ts` `GET_SESSION`: resolve assignment after role validation
25. Update `ipcHandlers.ts` `LOGIN`: resolve assignment after Admin authentication
26. Update `ipcHandlers.ts` `REGISTER`: handle atomic registration result; normal successful enrollment should return ACTIVE assignment
27. Add enrollment-provisioning and enrollment-revocation IPC handlers as required by the final backend contract
28. Update `preload/index.ts` with only the final enrollment/assignment capabilities
29. Update `App.tsx`: add `ASSIGNMENT_REQUIRED` state; no old invite-code acceptance state
30. Create/update registration UI for Employee ID + enrollment credential only

### Phase 5 — AdminShell UI Filtering
31. Update `AdminShell.tsx`: Filter navigation by effective assigned modules
32. Implement access-denied view for unauthorized module navigation
33. Update 403 handling: `ASSIGNMENT_REQUIRED` preserves the session and returns the application to the restricted state
34. Ensure no renderer UI can select or override enrollment target team, functional role, modules, or permissions

### Phase 6 — Testing + Security Audit
35. Test: New Team Member self-registration with valid Employee ID-bound enrollment
36. Test: New Team Leader self-registration with valid PA-provisioned enrollment
37. Test: Employee ID mismatch → registration rejected
38. Test: Reused/expired/revoked enrollment → registration rejected
39. Test: Duplicate Admin registration for an already-bound Employee ID → rejected
40. Test: Enrollment target data cannot be overridden by request payload
41. Test: Team Leader can provision Team Member for own team
42. Test: Team Leader cross-team enrollment provisioning → 403
43. Test: Team Leader Team Leader enrollment provisioning → 403
44. Test: Team Leader Platform Administrator enrollment provisioning → 403
45. Test: Platform Administrator can provision Team Leader enrollment
46. Test: First Platform Administrator bootstrap uses controlled server-side enrollment provisioning
47. Test: Financial endpoints return 403 for non-Finance-team admins
48. Test: Concurrent Team Leader creation — second request fails with constraint violation
49. Test: Permission injection — stored wrong-team permission rejected at creation and enforcement
50. Test: Revocation mid-session → ASSIGNMENT_REQUIRED; session preserved
51. Test: Session restore with revoked/suspended assignment → restricted state
52. Test: 403 assignment denial preserves session; 401 authentication failure evicts session
53. Test: Target Admin login uses Employee ID + password after login correction is implemented
54. Test: Legacy `admin_invites` / `admin_codes` no longer provide a supported new-registration path

## 26. Open Questions / Decisions Required

### Q-1: First Platform Administrator Provisioning (FINALIZED)

**DECISION:** The first Platform Administrator is established through a trusted server-side provisioning mechanism that creates a dedicated `admin_enrollments` record for the intended Employee ID. The first PA then creates their own Admin account using Employee ID + enrollment credential.

Bootstrap requirements:

```text
Trusted server operator
    ↓
Provision first PA enrollment for intended Employee ID
    ↓
PA receives Employee ID + enrollment credential
    ↓
PA self-registers
    ↓
users.role = 'admin'
+
admin_assignments = PLATFORM_GOVERNANCE / PLATFORM_ADMINISTRATOR / ACTIVE
```

This path is not exposed through ordinary Electron UI, self-service assignment, or Team Leader privileges.

**STATUS: FINALIZED**

### Q-2: Registration & Enrollment Flow (FINALIZED)

**DECISION:** Replace the previous single-code invitation/assignment flow with Employee ID-bound self-registration.

The employee supplies:

```text
Employee ID
Enrollment Credential
Personal account data
```

The server derives all authorization data from the enrollment record and atomically creates:

```text
users.role = 'admin'
users.admin_employee_id
admin_assignments
```

The enrollment is then consumed.

**STATUS: FINALIZED**

### Q-3: Identity Binding for New Enrollment Credentials (FINALIZED)

**DECISION:** New Admin enrollment is bound to Employee ID, not email.

Email may remain available as contact/recovery profile data but must not be required to establish the Admin identity or to redeem the enrollment.

**STATUS: FINALIZED**

### Q-4: Dashboard Scoping (DECIDED)

Dashboard remains global metrics in Job 2.6. Team-scoped dashboard filtering is deferred to a post-Job 2.6 backend enhancement.

**STATUS: DECIDED**

### Q-5: Dispute Resolution Single Authority (DECIDED)

Trust TEAM_LEADERs hold `disputes.resolve` in Job 2.6. Single-authority model. Dual-authorization with Finance team is a future policy decision.

**STATUS: DECIDED**

### Q-6: Final Admin Login Credential Dependency (FINALIZED)

**DECISION:** The verified current Admin login is email + password. That current credential contract is **SUPERSEDED** by the target identity architecture.

The target Admin login contract is:

```text
Employee ID + password
```

This change is a separate authentication/login implementation correction and must be completed before the new enrollment model is considered fully implemented end-to-end.

Job 2.6.1 defines the dependency but does not itself authorize implementation of the login correction.

**STATUS: FINALIZED**

## 27. Authorization Examples

These worked examples demonstrate the corrected authorization model. They should be used during implementation to verify correct behavior at each layer.

### Example A — Unassigned Admin (Legacy Account)

```text
Identity:     users.role = 'admin'  ✓
Assignment:   no ACTIVE row in admin_assignments
```

**Authorization result:**
```text
Authentication:      PASS
ACTIVE Assignment:   FAIL
→ assignmentStatus = 'ASSIGNMENT_REQUIRED'
→ Electron: transitions to AssignmentRequiredView
→ Operational API calls: HTTP 403 { code: 'ASSIGNMENT_REQUIRED' }
→ Session is preserved
```

### Example B — Assigned Team Member

```text
Identity:         users.role = 'admin'
team:             MERCHANT_AND_CATALOG
functional_role:  TEAM_MEMBER
modules:          ['sellers', 'products']
grantedPermissions: ['sellers.view', 'sellers.review_verification', 'sellers.record_action',
                     'products.view', 'products.review']
status:           ACTIVE
```

**effectivePermissions** = grantedPermissions ∩ CanonicalPolicy = same set.

**effectiveModules** = assigned modules ∩ canonical team modules = `['sellers', 'products']`.

Expected results:
- Seller verification view → ALLOW
- Seller approval mutation → DENY (`sellers.update_approval` requires TEAM_LEADER)
- Orders access → DENY (`orders` is outside team/module scope)
- Enrollment provisioning → DENY (`admin.enrollment.provision` absent from TEAM_MEMBER policy)

### Example C — Team Leader Enrollment Provisioning

```text
team:             FULFILLMENT_AND_LOGISTICS
functional_role:  TEAM_LEADER
grantedPermissions: includes 'admin.enrollment.provision'
effectivePermissions: includes 'admin.enrollment.provision'
status:           ACTIVE
```

**Provision Team Member for own team:**
```text
target_team:             FULFILLMENT_AND_LOGISTICS
target_functional_role:  TEAM_MEMBER
→ permission check:  admin.enrollment.provision ✓
→ scope check:       target_team = assignment.team ✓
→ role check:        TEAM_MEMBER allowed ✓
→ Result: ALLOW
```

**Attempt to provision another Team Leader:**
```text
target_team:             FULFILLMENT_AND_LOGISTICS
target_functional_role:  TEAM_LEADER
→ creator role: TEAM_LEADER
→ Result: 403 — Team Leaders may not provision Team Leader enrollments
```

**Attempt to provision another team:**
```text
target_team:             FINANCE_AND_ESCROW
target_functional_role:  TEAM_MEMBER
→ permission check:  admin.enrollment.provision ✓
→ scope check:       target_team ≠ assignment.team ✗
→ Result: 403 — scope constraint violation (INV-U)
```

### Example D — Team Leader Attempts Platform Administrator Escalation

```text
Actor:            FINANCE_AND_ESCROW TEAM_LEADER
Action:           POST /api/admin/enrollments
Request body:     {
  target_team: 'PLATFORM_GOVERNANCE',
  target_functional_role: 'PLATFORM_ADMINISTRATOR'
}
```

**Authorization path:**
```text
1. ACTIVE assignment:          ✓
2. admin.enrollment.provision: ✓
3. Team scope:                 FAIL — target team is outside creator scope
   → HTTP 403
4. Privilege hierarchy:        FAIL — creator is not PLATFORM_ADMINISTRATOR
   → HTTP 403 (INV-V, INV-O)
```

Both independent checks reject escalation.

### Example E — Tampered Module Assignment

```text
team:             FULFILLMENT_AND_LOGISTICS
functional_role:  TEAM_MEMBER
modules:          ['orders', 'logistics', 'payments']  ← 'payments' injected
status:           ACTIVE
```

**Assignment creation:** The service layer rejects the record because `payments` is not a canonical module of `FULFILLMENT_AND_LOGISTICS`.

**Runtime enforcement:**
```text
GET /api/admin/escrow (module: 'payments')
→ requireModuleAccess('payments')
→ canonical team ownership check fails
→ HTTP 403 MODULE_ACCESS_DENIED
```

The stored module array cannot override canonical team ownership (INV-W).

## 28. Final Architecture Decision

This section is authoritative for the corrected Job 2.6.1 architecture.

**1. What identifies an Admin employee?**

The target Admin identity uses:

```text
users.role = 'admin'
users.admin_employee_id = Employee ID
```

The Employee ID identifies the employee. The database UUID remains the technical primary key.

**2. What authorizes creation of an Admin account?**

A valid Employee ID-bound `admin_enrollments` record plus its enrollment credential.

An enrollment is authorization to establish an Admin identity under a predefined team/role/module/permission assignment.

**3. Who creates the Admin account?**

The employee creates their own account.

The authority provisions the enrollment; the employee establishes the account.

**4. Who provisions Team Leader enrollment?**

Only a Platform Administrator or the controlled first-PA bootstrap mechanism.

A Team Leader cannot provision another Team Leader.

**5. Who provisions Team Member enrollment?**

An ACTIVE Team Leader may provision Team Member enrollment for their own assigned team only.

**6. Can an employee choose their team or role during registration?**

No.

Team, functional role, modules, and permissions come exclusively from the authoritative enrollment.

**7. Can email establish or authorize an Admin identity?**

No.

Email may remain a profile/contact/recovery attribute but is not an authorization binding.

**8. Is the enrollment credential the Admin's login credential?**

No.

Enrollment credential is single-use account-establishment authorization.

Routine login uses the established Admin identity credential.

**9. What is the target Admin login credential?**

Employee ID + password.

The current email/password Admin login remains a verified legacy implementation detail until the separate login correction is implemented.

**10. When is the initial assignment created?**

During registration, atomically with Admin identity creation.

Normal new Admin registration does not require a second assignment-acceptance step.

**11. What is `admin_assignments`?**

It is the persistent operational authorization record.

It controls current team, functional role, modules, permissions, lifecycle, and audit provenance.

**12. What is `admin_enrollments`?**

It is the registration authorization record.

It controls which Employee ID may establish an Admin identity, the initial assignment that must be created, and the validity window for registration.

**13. What happens to `admin_invites` and `admin_codes`?**

They are superseded legacy registration mechanisms and must not be extended for the target architecture. They are migration/cleanup candidates and should be removed after dependency verification.

**14. What happens to unassigned or legacy Admin accounts?**

They retain valid Admin identity status but have no operational authorization.

They enter `ASSIGNMENT_REQUIRED` until an authorized assignment exists.

They are not grandfathered into unrestricted access.

**15. What is the final security boundary?**

The backend.

The security chain remains:

```text
auth
→ requireAdmin
→ active assignment
→ canonical policy
→ module authorization
→ explicit permission authorization
```

Electron filtering is defense-in-depth only.

**16. How does revocation work?**

JWT validity and assignment validity remain independent.

Assignment revocation produces HTTP 403 and preserves the session.

JWT invalidity produces HTTP 401 and evicts the session.

**17. Does this preserve Governed Model A?**

Yes.

The unified Admin identity remains:

```text
one application
one Admin identity system
one backend authority
```

The new enrollment model changes how the Admin identity and initial authorization are established. It does not restore the retired departmental login model.

## 29. Consistency Verification

The corrected architecture was reconciled against the verified Job 2.5.1 registration/login baseline and the prior Job 2.6.1 authorization specification.

**Check 1 — Registration no longer depends on email binding:** RESOLVED.

**Check 2 — Employee ID is the intended Admin employee identity:** RESOLVED.

**Check 3 — Enrollment credential is distinct from routine login credential:** RESOLVED.

**Check 4 — Employee self-registration is supported:** RESOLVED.

**Check 5 — Team Leader cannot provision another Team Leader or Platform Administrator:** RESOLVED.

**Check 6 — Platform Administrator provisions Team Leader enrollment:** RESOLVED.

**Check 7 — Team Leader provisions Team Member enrollment only within own team:** RESOLVED.

**Check 8 — Team, role, modules, and permissions are server-derived from enrollment:** RESOLVED.

**Check 9 — Identity creation and initial assignment are atomic:** RESOLVED.

**Check 10 — `admin_assignments` remains the operational authorization record:** RESOLVED.

**Check 11 — Legacy `admin_invites` / `admin_codes` are explicitly superseded:** RESOLVED.

**Check 12 — `ASSIGNMENT_REQUIRED` remains valid for legacy/unassigned/revoked/suspended identities but is not the normal endpoint of successful new registration:** RESOLVED.

**Check 13 — Current verified email/password Admin login is explicitly identified as a separate superseded dependency:** RESOLVED.

**Check 14 — Canonical team/role policy, module ownership, permission intersection, Team Leader uniqueness, and PA escalation controls remain intact:** RESOLVED.

**Check 15 — No implementation authorization is implied by this architecture correction:** RESOLVED.

---

## Job 2.6.1 Status

```text
PASS — CORRECTED, RECONCILED, AND FINALIZED
```

The registration/enrollment architecture is finalized.

The previous email-bound invitation/code registration architecture is superseded.

The target normal Admin onboarding procedure is:

```text
Authorized enrollment provisioning
        ↓
Employee ID + enrollment credential
        ↓
Employee self-registration
        ↓
Atomic users + admin_assignments creation
        ↓
Enrollment consumed
        ↓
Authenticated Admin with ACTIVE assignment
```

The current Admin email/password login procedure is preserved only as a verified legacy implementation baseline until the separate login correction is implemented. Its replacement with Employee ID + password is a separate authentication correction that must occur before end-to-end implementation is considered complete.

No application, database, Python, Buyer, or Seller code was changed by this architecture correction.

*End of Document*

*Job 2.6.1 Deliverable: Architecture/specification only. No application, database, Python, Buyer, or Seller code was modified in this correction.*
