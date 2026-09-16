# Job 2.6.1 — TrustNest Admin Authorization Model Definition & Architecture Specification

> **Document:** Job 2.6.1 — Architecture Specification (Pre-Implementation)
> **Date:** September 14, 2026
> **Status:** PROPOSED — FINALIZED AFTER MINOR ARCHITECTURE CORRECTIONS
> **Scope:** Admin authorization model, assignment system design, permission vocabulary, module access matrix, security invariants, threat model, and implementation dependencies for Job 2.6
> **Input Documents:** `docs/TrustNest_Admin_Module_Role_Architecture.md` (v2.2.0), `docs/TrustNest_Admin_Auth_Registration_Assignment_Review.md` (Job 2.5.1)
> **No application, database, Python, Buyer, or Seller code was modified in this job.**
>
> **Revision History:**
> - **Correction Pass 1:** Permission-policy enforcement (canonical policy map); Team Leader uniqueness (INV-M, DB constraint); PA escalation prevention (INV-O); mandatory email binding for new codes (INV-P, Q-3); single-code onboarding (Q-2); backend-before-Electron ordering (INV-R); five-layer assignment data integrity (INV-S); MANAGE tier clarified.
> - **Correction Pass 2 (Final):** Q-1 finalized as Option A (script-based PA bootstrap, INV-T); `FULFILLMENT_AND_LOGISTICS` TEAM_LEADER canonical policy now includes `admin.invite.generate` (consistent with universal TL policy); `admin.invite.generate` permission explicitly separated from its team scope constraint; `requireModuleAccess()` runtime contract strengthened with canonical team/role module policy validation (INV-W); invariants INV-T through INV-W added; threats T-17 through T-20 added; authorization examples A–E added.

---
## 1. Executive Summary

Job 2.5.1 confirmed two CRITICAL authorization gaps in the current TrustNest Admin Electron application:

**C-01 — Unrestricted Admin Operational Access.** Every account with `users.role = 'admin'` immediately enters a full AdminShell rendering all five functional teams and all ten operational modules. Any admin can call `POST /api/admin/escrow/release`, `POST /api/admin/escrow/refund`, `POST /api/admin/escrow/adjustment`, and `POST /api/admin/disputes/:id/resolve` without any team, role, or permission check.

**C-02 — Unrestricted Admin Invitation Generation.** The `canGenerateAdminInvites()` predicate in `AnalyticsService.cjs` defaults to `(adminUser) => Boolean(adminUser && adminUser.role === 'admin')`, meaning any authenticated admin can create unlimited new admin invitation codes with no Team Leader or Platform Administrator restriction.

The root cause is the absence of an assignment layer between admin identity and operational authorization. The only authorization boundary that currently exists is the coarse `role === 'admin'` check in `requireAdmin`. `requireAdminRoles()` is a documented deprecated no-op.

This document defines the authoritative **Governed Model A** authorization model that Job 2.6 will implement. It establishes the exact structure, database schema, API contract, IPC requirements, permission vocabulary, module access matrix, action-level authorization rules, security invariants, and threat mitigations needed before implementation begins. Every decision is grounded in repository evidence from direct inspection of the codebase.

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
`canGenerateAdminInvites()` defaults to any `role='admin'`. The replacement must gate this on `admin.invite.generate` permission and validate team scope and delegation authority.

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

`users.role = 'admin'` remains the coarse authentication boundary enforced by `requireAdmin` in `backend/middleware/auth.cjs` and `extractAdminUser()` in `admin_electron/main/apiClient.ts`. Nothing in this document modifies the identity boundary.

### 5.2 The Authorization Chain

```
[Step 1: Authentication]
    POST /api/auth/login → bcrypt validation → role = 'admin' → JWT issued
    GET /api/auth/me validates token → users.role = 'admin' confirmed
    ↓
[Step 2: Assignment Resolution]                    ← NEW in Job 2.6
    /api/auth/me enriched adminContext OR GET /api/admin/assignment/me
    → admin_assignments WHERE user_id=? AND status='ACTIVE'
    → No record: assignmentStatus = 'ASSIGNMENT_REQUIRED'
    → Active record: returns team, functionalRole, grantedPermissions, modules
    ↓
[Step 3: Canonical Policy Intersection]            ← NEW in Job 2.6
    effectivePermissions = grantedPermissions ∩ CanonicalPolicy(team, functionalRole)
    Any granted permission outside canonical policy is silently dropped at enforcement time
    ↓
[Step 4: Electron State Decision]                  ← NEW in Job 2.6
    ASSIGNMENT_REQUIRED → AssignmentRequiredView
    ACTIVE              → AdminShell (navigation filtered by modules)
    SUSPENDED           → AssignmentRequiredView with suspension notice
    ↓
[Step 5: Per-Request Module Check]                 ← NEW in Job 2.6 (backend)
    requireModuleAccess('orders')
    Six-layer check (see §14.4):
      1. Admin identity (role = 'admin')
      2. ACTIVE assignment exists
      3. moduleId is within canonical team module ownership (CANONICAL_MODULES)
      4. moduleId is permitted for the functional role
      5. moduleId is in the assignment's effective module set
      → 403 MODULE_ACCESS_DENIED if any layer fails; attaches req.adminAssignment
    ↓
[Step 6: Per-Request Action Check]                 ← NEW in Job 2.6 (backend)
    requirePermissionCheck('escrow.release')
    → checks effectivePermissions contains 'escrow.release'
    → ALSO hard-validates team = 'FINANCE_AND_ESCROW' for financial actions → 403 if not
```

### 5.3 What `users.role = 'admin'` Does and Does NOT Mean

| Claim | Status |
|---|---|
| This account is a TrustNest administrator | CORRECT |
| This account has valid credentials | CORRECT |
| This account may access any admin module | INCORRECT |
| This account may release escrow funds | INCORRECT |
| This account may generate admin invitations | INCORRECT |
| This account has an active assignment | NOT IMPLIED |

---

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

```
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
- May NOT: generate invitations, create or modify assignments, access other teams' modules
- Scope: Own team's assigned modules only

**TEAM_LEADER**
- At most one ACTIVE Team Leader per functional team (enforced — see Section 21 and INV-M)
- May hold: MANAGE level permissions within their team's modules
- May: create admin invitations for their own team only
- May NOT: create invitations for other teams
- May NOT: set `target_functional_role = 'PLATFORM_ADMINISTRATOR'` in any invitation — this is a hard backend rejection (see INV-O and Correction #3)
- May NOT: grant permissions exceeding their own effective permissions
- Scope: Own team modules + team roster management

**PLATFORM_ADMINISTRATOR**
- Assigned to `PLATFORM_GOVERNANCE` team only
- May: create admin invitations for any team and set any functional role including `PLATFORM_ADMINISTRATOR`
- May: create, suspend, reinstate, and revoke any assignment
- May NOT: release escrow funds, adjudicate disputes, dispatch shipments, alter merchant status
- Bootstrap: First Platform Administrator is designated through a controlled process outside the self-service UI (script-based — see Section 26, Q-1)

### 7.3 Invitation Authority Matrix

| Functional Role | May Create Invites? | Target Teams | May Set Target Role = PA? |
|---|---|---|---|
| `TEAM_MEMBER` | NO | — | NO |
| `TEAM_LEADER` | YES | Own team only | NO — hard rejected |
| `PLATFORM_ADMINISTRATOR` | YES | All teams | YES |

### 7.4 Team Leader Uniqueness

The architecture mandates at most one ACTIVE Team Leader per functional team. This is enforced at the database level (see Section 21) through a partial unique constraint on `(team, functional_role)` where `status = 'ACTIVE'`. At the service layer, an attempt to create a second ACTIVE Team Leader for a team must be rejected with a conflict error. Reassignment requires revoking the existing Team Leader assignment before activating a new one, or the backend service atomically revokes the prior assignment in a single transaction.

---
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
            └── invite_id / code_id (linkage to originating invitation)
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
4. **Delegation authority:** creator holds `admin.invite.generate` (for invitations) or `admin.assignment.manage` (for direct assignment); creator cannot grant permissions they do not hold in their own effective permissions
5. **Privilege hierarchy:** if `target_functional_role = 'PLATFORM_ADMINISTRATOR'`, the creator must be a PLATFORM_ADMINISTRATOR; TEAM_LEADER cannot create PA assignments (hard rejection)

If any layer fails, the assignment is rejected with HTTP 400/403 before the record is written.

### 8.5 Registration/Assignment: Single-Code Flow (Q-2 FINALIZED)

**Decision: Option A — Single Registration/Assignment Invite Code.**

For new admin onboarding, the registration invite code carries the authoritative assignment information. Registration and assignment creation are performed atomically:

```
Invitation created (by TEAM_LEADER or PLATFORM_ADMINISTRATOR)
    → invite carries: target_team, target_functional_role, target_modules, target_permissions
    ↓
New admin receives invite code (out of band)
    ↓
POST /api/admin/register (with inviteCode)
    → creates users record (role = 'admin')
    → validates assignment data in invite against canonical policy
    → creates admin_assignments record (status = 'ACTIVE')
    → marks invite as used
    → returns JWT + adminContext with ACTIVE assignment
    ↓
Admin enters AdminShell (filtered to assigned modules)
```

The `ASSIGNMENT_REQUIRED` state remains necessary for:
- Legacy admin accounts (no assignment record exists)
- Bootstrap admin accounts (created via `POST /api/admin/bootstrap-register`, no assignment)
- Admin accounts whose assignment was revoked
- Admin accounts whose assignment is suspended
- Any account where registration occurred without valid assignment data in the invite

### 8.6 ASSIGNMENT_REQUIRED State Invariant

```
ASSIGNMENT_REQUIRED
    ↓
Authenticated admin identity: VALID (JWT retained in safeStorage)
Operational authorization: ABSENT
Session: PRESERVED (not an auth failure — do not evict)
Correct HTTP for operational API calls: 403 (not 401)
```

---

## 9. Assignment State Machine

### 9.1 States

```
(No active row in admin_assignments)
            ↓
  ASSIGNMENT_REQUIRED
  — can authenticate, cannot access modules
  — submit invite code to transition
            ↓ accept valid invite code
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
| `admin_team.view` | View staff directory and invite list | `TEAM_MEMBER` | `PLATFORM_GOVERNANCE` |
| `admin.invite.generate` | Create admin invitations — capability only; scope (own team vs. any team) is a separate enforcement constraint (see §10.4) | `TEAM_LEADER` (own team scope) / `PLATFORM_ADMINISTRATOR` (any team scope) | All teams (TL scoped to own; PA unscoped) |
| `admin.invite.revoke` | Revoke existing invitations — scope same as generate | `TEAM_LEADER` (own team) / `PLATFORM_ADMINISTRATOR` | All teams |
| `admin.assignment.manage` | Create, suspend, reinstate, revoke assignments | `PLATFORM_ADMINISTRATOR` | `PLATFORM_GOVERNANCE` **only** |

### 10.4 Permission vs. Scope — Critical Distinction for `admin.invite.generate`

`admin.invite.generate` is the **capability** to create admin invitations. The **scope** of that capability is a separate, independently enforced authorization constraint. Holding the permission does not determine which teams can be targeted — the scope constraint does.

```
TEAM_LEADER:
    permission:  admin.invite.generate  (in canonical policy for their team)
    scope:       invitation.target_team MUST equal assignment.team
                 (enforced at service layer — not by the permission alone)

PLATFORM_ADMINISTRATOR:
    permission:  admin.invite.generate  (in canonical policy)
    scope:       any approved Admin team (no team restriction)
```

**permission ≠ scope.** A Fulfillment & Logistics Team Leader holds `admin.invite.generate` but may only create invitations targeting `FULFILLMENT_AND_LOGISTICS`. Attempting to target any other team returns 403 from the scope constraint check, even though the permission is present in their effective permissions.

The full authorization decision for invitation creation is:

```
ACTIVE assignment
    AND admin.invite.generate in effectivePermissions          (permission check)
    AND target_team is a valid canonical team                  (input validation)
    AND (functional_role = 'PLATFORM_ADMINISTRATOR'
         OR target_team = assignment.team)                     (scope constraint)
    AND target_functional_role ≠ 'PLATFORM_ADMINISTRATOR'
         OR functional_role = 'PLATFORM_ADMINISTRATOR'         (privilege hierarchy — INV-O)
    AND target_permissions ⊆ canonical policy for target      (delegation authority)
    AND target_permissions ⊆ creator's own effectivePermissions (no upward grant)
```

**Worked examples:**

| Scenario | Creator Team | Creator Role | Target Team | Target Role | Result |
|---|---|---|---|---|---|
| TL invites into own team | `FULFILLMENT_AND_LOGISTICS` | TL | `FULFILLMENT_AND_LOGISTICS` | TM | **ALLOW** |
| TL invites into own team | `FINANCE_AND_ESCROW` | TL | `FINANCE_AND_ESCROW` | TM | **ALLOW** |
| TL invites into other team | `FINANCE_AND_ESCROW` | TL | `MERCHANT_AND_CATALOG` | TM | **403** (scope) |
| TL attempts PA target | `FINANCE_AND_ESCROW` | TL | `PLATFORM_GOVERNANCE` | PA | **403** (INV-O) |
| PA invites any team | `PLATFORM_GOVERNANCE` | PA | `FULFILLMENT_AND_LOGISTICS` | TL | **ALLOW** |
| PA creates new PA | `PLATFORM_GOVERNANCE` | PA | `PLATFORM_GOVERNANCE` | PA | **ALLOW** |

### 10.2 Canonical Policy Map (Authoritative)

The canonical policy is implemented as a server-side policy map — NOT stored in the database. It defines the maximum effective permissions for each `(team, functionalRole)` combination. No stored permission can exceed this boundary.

| Team | TEAM_MEMBER Max Permissions | TEAM_LEADER Additional Max |
|---|---|---|
| `FULFILLMENT_AND_LOGISTICS` | `dashboard.view`, `orders.view`, `orders.update_status`, `logistics.view`, `logistics.update` | `admin.invite.generate` (own team — scoped to `FULFILLMENT_AND_LOGISTICS` only) |
| `TRUST_SAFETY_AND_RESOLUTION` | `dashboard.view`, `disputes.view`, `disputes.update_status`, `buyer_support.view` | `disputes.resolve`, `disputes.resolve_appeal`, `admin.invite.generate` (own team) |
| `MERCHANT_AND_CATALOG` | `dashboard.view`, `sellers.view`, `sellers.review_verification`, `sellers.record_action`, `products.view`, `products.review` | `sellers.suspend_verification`, `sellers.reinstate_verification`, `sellers.update_approval`, `admin.invite.generate` (own team) |
| `FINANCE_AND_ESCROW` | `dashboard.view`, `payments.view`, `escrow.freeze` | `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, `admin.invite.generate` (own team) |
| `PLATFORM_GOVERNANCE` | `dashboard.view`, `users.view`, `users.verify`, `admin_team.view` | `admin.invite.generate` (any team), `admin.invite.revoke`, `admin.assignment.manage` (PA only) |

**Hard constraints at enforcement time regardless of stored permissions:**
- `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment`, `escrow.freeze` → ONLY valid if `assignment.team = 'FINANCE_AND_ESCROW'`
- `disputes.resolve`, `disputes.resolve_appeal` → ONLY valid if `assignment.team = 'TRUST_SAFETY_AND_RESOLUTION'`
- `admin.assignment.manage` → ONLY valid if `assignment.functional_role = 'PLATFORM_ADMINISTRATOR'`
- `admin.invite.generate` creating a `PLATFORM_ADMINISTRATOR` role → ONLY valid if creator is `PLATFORM_ADMINISTRATOR`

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
| `FULFILLMENT_AND_LOGISTICS` | `orders` | TM, TL | `orders.view`, `orders.update_status` | `admin.invite.generate` (own team) |
| `FULFILLMENT_AND_LOGISTICS` | `logistics` | TM, TL | `logistics.view`, `logistics.update` | — || `TRUST_SAFETY_AND_RESOLUTION` | `disputes` | TM, TL | `disputes.view`, `disputes.update_status` | `disputes.resolve`, `disputes.resolve_appeal` |
| `TRUST_SAFETY_AND_RESOLUTION` | `buyer_support` | TM, TL | `buyer_support.view` | — |
| `MERCHANT_AND_CATALOG` | `sellers` | TM, TL | `sellers.view`, `sellers.review_verification`, `sellers.record_action` | `sellers.suspend_verification`, `sellers.reinstate_verification`, `sellers.update_approval` |
| `MERCHANT_AND_CATALOG` | `products` | TM, TL | `products.view`, `products.review` | — |
| `FINANCE_AND_ESCROW` | `payments` | TM, TL | `payments.view`, `escrow.freeze` | `escrow.release`, `escrow.refund`, `escrow.partial_refund`, `escrow.adjustment` |
| `PLATFORM_GOVERNANCE` | `users` | TM, TL, PA | `users.view`, `users.verify` | — |
| `PLATFORM_GOVERNANCE` | `admin_team` | TM, TL, PA | `admin_team.view` | `admin.invite.generate` (own/any), `admin.invite.revoke`, `admin.assignment.manage` (PA) |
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

### 12.3 Governance Endpoints

| Endpoint | Required Permission | Scope Constraint | Current Guard | Gap Status |
|---|---|---|---|---|
| `POST /api/admin/team/invites` | `admin.invite.generate` | TL: own team; PA: any | `requireAdmin` only | MISSING |
| `POST /api/admin/team/generate-code` | `admin.invite.generate` | TL: own team; PA: any | `requireAdmin` only | MISSING |
| `PATCH /api/admin/team/invites/:id/revoke` | `admin.invite.revoke` | TL: own team; PA: any | `requireAdmin` only | MISSING |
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
| `/api/admin/team/invites` | GET | `admin_team` | `PLATFORM_GOVERNANCE` |
| `/api/admin/overview` | GET | `dashboard` (all assigned admins) | ALL |

---

## 13. Admin Invitation Authorization

### 13.1 Current Model (CONFIRMED — VULNERABLE)

`AnalyticsService.canGenerateAdminInvites` defaults to `(adminUser) => Boolean(adminUser && adminUser.role === 'admin')`. Any authenticated admin satisfies this.

### 13.2 Required Replacement

The check must verify: ACTIVE assignment exists; `admin.invite.generate` appears in effective permissions; **and** the scope constraint is satisfied — if the creator is TEAM_LEADER, `target_team` must equal `assignment.team` (enforced independently of the permission check itself). See §10.4 for the full authorization decision formula.

### 13.3 Platform Administrator Escalation Prevention (Correction #3)

A TEAM_LEADER **must not** be able to create an invitation with `target_functional_role = 'PLATFORM_ADMINISTRATOR'`. The backend must enforce this regardless of what the request body claims.

Rule:
```
target_functional_role = 'PLATFORM_ADMINISTRATOR'
    → creator MUST hold admin.assignment.manage
    → creator MUST be PLATFORM_ADMINISTRATOR
    → Any other creator receives 403 PERMISSION_DENIED
```

This is enforced at the service layer during invitation creation and at assignment acceptance, not just through UI filtering.

### 13.4 Invitation Code Requirements (Q-3 FINALIZED)

**All new admin invitation/assignment codes are email-bound. This is mandatory.**

```
NEW admin_invites record
    → email field: REQUIRED, must match target admin's email
    → Redemption: authenticated admin's normalized email MUST match invite.email

NEW admin_codes record created through assignment system
    → intended_email field: REQUIRED
    → Redemption: authenticated admin's normalized email MUST match intended_email

LEGACY admin_codes without intended_email
    → DEPRECATED compatibility path only
    → May be used only for legacy admin identity admission (registration), NOT for
      creating new assignments under the Governed Model A authorization model
    → Must NOT be used to establish privileged assignments (TEAM_LEADER or PLATFORM_ADMINISTRATOR)
    → Scheduled for retirement in a future schema cleanup
```

Legacy codes without `intended_email` that attempt to create a TEAM_LEADER or PLATFORM_ADMINISTRATOR assignment must be rejected with a 400/403 error. The system will not grant elevated assignments through non-email-bound codes.

### 13.5 Invitation Scope Metadata

When a TEAM_LEADER or PLATFORM_ADMINISTRATOR creates an invite, the invite record carries:
- `target_team` — the functional team for the invitee
- `target_functional_role` — `TEAM_MEMBER` or `TEAM_LEADER` (PA requires PA authority)
- `target_modules` — subset of the team's owned modules
- `target_permissions` — subset of canonical policy for `(target_team, target_functional_role)`, bounded by inviter's own effective permissions
- `assigned_employee_id` — 6-digit employee ID (optional but recommended)
- `created_by_team` / `created_by_role` — inviter context for audit

---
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
                               'admin.invite.generate']),  // scoped to own team at service layer
    },
    TRUST_SAFETY_AND_RESOLUTION: {
        TEAM_MEMBER: new Set(['dashboard.view','disputes.view','disputes.update_status',
                               'buyer_support.view']),
        TEAM_LEADER: new Set(['dashboard.view','disputes.view','disputes.update_status',
                               'buyer_support.view','disputes.resolve','disputes.resolve_appeal',
                               'admin.invite.generate']),
    },
    MERCHANT_AND_CATALOG: {
        TEAM_MEMBER: new Set(['dashboard.view','sellers.view','sellers.review_verification',
                               'sellers.record_action','products.view','products.review']),
        TEAM_LEADER: new Set(['dashboard.view','sellers.view','sellers.review_verification',
                               'sellers.record_action','products.view','products.review',
                               'sellers.suspend_verification','sellers.reinstate_verification',
                               'sellers.update_approval','admin.invite.generate']),
    },
    FINANCE_AND_ESCROW: {
        TEAM_MEMBER: new Set(['dashboard.view','payments.view','escrow.freeze']),
        TEAM_LEADER: new Set(['dashboard.view','payments.view','escrow.freeze','escrow.release',
                               'escrow.refund','escrow.partial_refund','escrow.adjustment',
                               'admin.invite.generate']),
    },
    PLATFORM_GOVERNANCE: {
        TEAM_MEMBER: new Set(['dashboard.view','users.view','users.verify','admin_team.view']),
        TEAM_LEADER: new Set(['dashboard.view','users.view','users.verify','admin_team.view',
                               'admin.invite.generate','admin.invite.revoke']),
        PLATFORM_ADMINISTRATOR: new Set(['dashboard.view','users.view','users.verify',
                                          'admin_team.view','admin.invite.generate',
                                          'admin.invite.revoke','admin.assignment.manage']),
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

## 16. Future Assignment API Contract

### 16.1 `GET /api/admin/assignment/me`

Guards: `auth`, `requireAdmin`. Returns current admin's active assignment or `{ assignmentStatus: 'ASSIGNMENT_REQUIRED' }`.

### 16.2 `POST /api/admin/assignment/accept`

Guards: `auth`, `requireAdmin`.

Request: `{ "inviteCode": "1234567890" }`

Validation steps:
1. Look up `admin_invites` by `(email + hash)` — admin's email must match `invite.email`
2. If not found → look up `admin_codes` by hash only; if `intended_email` is set, admin's email must match
3. Verify unused, unrevoked, not expired
4. Extract assignment data from invite (`target_team`, `target_functional_role`, `target_modules`, `target_permissions`)
5. Validate all five assignment creation layers (Section 8.4)
6. Canonical policy intersection — reject if any `target_permissions` violate canonical policy
7. Check Team Leader uniqueness — reject if a ACTIVE Team Leader already exists for `target_team` and `target_functional_role = 'TEAM_LEADER'`
8. Create `admin_assignments` record with `status = 'ACTIVE'`
9. Mark invite as used

Errors: `400` invalid/expired/used code, `403` PA privilege check failed, `409` conflicting assignment or Team Leader exists.

### 16.3 Assignment Management (Platform Administrator Only)

```
GET    /api/admin/assignment/list           — list all assignments
POST   /api/admin/assignment/suspend/:id    — suspend (requires admin.assignment.manage)
POST   /api/admin/assignment/reinstate/:id  — reinstate (requires admin.assignment.manage)
DELETE /api/admin/assignment/revoke/:id     — revoke (requires admin.assignment.manage)
```

---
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
GET_ASSIGNMENT:    'admin:assignment:get',
ACCEPT_ASSIGNMENT: 'admin:assignment:accept',
```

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
5. The renderer must NOT pass `team`, `effectivePermissions`, or `modules` in IPC request payloads for authorization purposes.

---

## 19. `ASSIGNMENT_REQUIRED` Semantics

### 19.1 When It Is Entered

- Login: admin has no active assignment (adminContext.assignmentStatus = 'ASSIGNMENT_REQUIRED')
- Session restore: stored token valid but assignment revoked/suspended
- Mid-session: any operational IPC handler receives 403 with `code: 'ASSIGNMENT_REQUIRED'`
- Post-registration: if registration invite did not carry assignment data

### 19.2 What the Renderer May Display

- Admin name/email and authenticated status confirmation
- 10-digit invite code input field
- Backend-resolved assignment preview (read-only: team, role, modules) after code validation
- "Confirm Assignment" button
- Sign Out button

### 19.3 What the Renderer Must NOT Display

Any operational module, dashboard data, or any team selection dropdown. The team is resolved from the invite code by the backend — it is not user-selectable.

### 19.4 Security Invariants for `ASSIGNMENT_REQUIRED`

- JWT is retained in safeStorage. Admin does not re-enter credentials.
- Session must NOT be evicted — this is an authorization gap, not an authentication failure.
- Only `/api/admin/assignment/accept` and `/api/admin/assignment/me` are callable.
- Logout must remain available.

---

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

    -- Identity
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Assignment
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
    permissions JSONB NOT NULL DEFAULT '[]'::JSONB,  -- stored granted permissions (raw)
    -- Note: effective permissions = permissions ∩ CanonicalPolicy(team, functional_role)
    -- The canonical policy is enforced in application code, not by this column.

    -- Lifecycle
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN (
        'ACTIVE', 'SUSPENDED', 'REVOKED'
    )),

    -- Provenance
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    invite_id UUID REFERENCES admin_invites(id) ON DELETE SET NULL,
    code_id UUID REFERENCES admin_codes(id) ON DELETE SET NULL,

    -- Timestamps
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    suspended_at TIMESTAMPTZ,
    suspended_by UUID REFERENCES users(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES users(id) ON DELETE SET NULL,

    -- Uniqueness Constraints:
    -- 1. At most one ACTIVE assignment per admin (INV-A enforcement)
    CONSTRAINT one_active_assignment_per_admin
        EXCLUDE (user_id WITH =) WHERE (status = 'ACTIVE'),

    -- 2. At most one ACTIVE TEAM_LEADER per team (INV-M enforcement)
    CONSTRAINT one_active_team_leader_per_team
        EXCLUDE (team WITH =) WHERE (status = 'ACTIVE' AND functional_role = 'TEAM_LEADER')
);

CREATE INDEX idx_admin_assignments_user_active
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';

CREATE INDEX idx_admin_assignments_team_active
    ON admin_assignments (team) WHERE status = 'ACTIVE';

CREATE INDEX idx_admin_assignments_team_role_active
    ON admin_assignments (team, functional_role) WHERE status = 'ACTIVE';
```

**On the EXCLUDE constraints:** PostgreSQL EXCLUDE constraints using `WITH =` on a non-gist column require the `btree_gist` extension. If that extension is unavailable in the deployment environment (Neon PostgreSQL), equivalent enforcement is implemented as a service-layer uniqueness check within a transaction plus a partial unique index:

```sql
-- Alternative if btree_gist is unavailable:
CREATE UNIQUE INDEX idx_one_active_per_admin
    ON admin_assignments (user_id) WHERE status = 'ACTIVE';

CREATE UNIQUE INDEX idx_one_active_team_leader_per_team
    ON admin_assignments (team, functional_role)
    WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER';
```

Both the EXCLUDE constraint approach and the partial unique index approach enforce the invariant at the database level. The implementation should prefer whichever is supported by the deployment's PostgreSQL configuration.

### 21.2 Required Modifications to `admin_invites` (PROPOSED — do not execute yet)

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
-- Note: existing email column already provides email binding. No change needed for admin_invites.
```

### 21.3 Required Modifications to `admin_codes` (PROPOSED — do not execute yet)

```sql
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
    ADD COLUMN IF NOT EXISTS intended_email TEXT,  -- REQUIRED for new codes (INV-P)
    ADD COLUMN IF NOT EXISTS created_by_team TEXT,
    ADD COLUMN IF NOT EXISTS created_by_role TEXT;
```

**`intended_email` for new codes:** All new `admin_codes` created through the assignment system must set `intended_email`. Legacy codes without `intended_email` are deprecated and cannot be used to create privileged assignments (see INV-Q).

### 21.4 NO Changes to the `users` Table

Identity (`users`) and operational authorization (`admin_assignments`) remain in separate tables. The legacy `admin_role` (constrained to 'ADMIN') and `admin_department` (always NULL) columns remain unchanged — they are retired-in-place and will be removed in a future cleanup migration.

### 21.5 Assignment Integrity Constraints Summary

| Constraint | Enforcement Mechanism | Invariant |
|---|---|---|
| One ACTIVE assignment per admin | Partial unique index or EXCLUDE | INV-A |
| At most one ACTIVE TEAM_LEADER per team | Partial unique index or EXCLUDE | INV-M |
| Team must be valid enum value | CHECK constraint | Assignment validity |
| Functional role must be valid enum value | CHECK constraint | Assignment validity |
| Modules must be owned by the team | Service-layer validation | INV-N / INV-S |
| Permissions must be within canonical policy | Service-layer validation + enforcement | INV-N |
| Creator cannot grant permissions they do not hold | Service-layer delegation check | INV-S |
| PA assignment requires PA creator | Service-layer check | INV-O |
| Email binding on new codes | `intended_email NOT NULL` (service-enforced for new codes) | INV-P |

---
## 22. Backward Compatibility Analysis

| Location | Current Usage | Classification | Job 2.6 Action |
|---|---|---|---|
| `requireAdmin()` | Identity gate: `role !== 'admin'` | KEEP | No change. Add `requireModuleAccess()` as additional layer. |
| `requireAdminRoles()` | Deprecated no-op passthrough | DEPRECATE | Leave in place; remove in future cleanup. |
| `ipcHandlers.ts` `GET_SESSION` | Checks `role !== 'admin'` | REFACTOR | Add assignment check + effective permission resolution after role check. |
| `ipcHandlers.ts` `LOGIN` | Confirms `role === 'admin'` | REFACTOR | Add assignment resolution after `extractAdminUser()`. |
| `ipcHandlers.ts` `REGISTER` | Session → AUTHENTICATED immediately | REFACTOR | After registration → check assignment → ASSIGNMENT_REQUIRED or ACTIVE. |
| `apiClient.ts` `extractAdminUser()` | Checks `role === 'admin'` only | REFACTOR | Pass through `adminContext.effectivePermissions` from backend response. |
| `App.tsx` | `result.authenticated` → `ADMIN_SHELL` | REFACTOR | Check `assignmentContext.assignmentStatus` before `ADMIN_SHELL`. |
| `AdminShell.tsx` | Renders all 5 teams unconditionally | REFACTOR | Filter `NAV_TEAMS` by `user.assignmentContext.modules`. |
| `canGenerateAdminInvites()` | `role === 'admin'` → any admin | REPLACE | Permission-based + team scope + PA escalation prevention. |
| `ADMIN_CHANNELS` | No assignment channels | EXTEND | Add `admin:assignment:get`, `admin:assignment:accept`. |
| `AdminUser` type | No assignment fields | EXTEND | Add optional `assignmentContext` field. |
| All `/api/admin/*` route guards | `auth` + `requireAdmin` only | REPLACE (by priority) | Add `requireModuleAccess()` + `requirePermissionCheck()` per route. |

### Route Guard Upgrade Priority (Backend Must Complete Before Electron UI Relies on Filtering)

**Priority 1 — Financial endpoints (C-01 remediation):**
All escrow and dispute resolution endpoints as listed in Section 12.2.

**Priority 2 — Invite and assignment management (C-02 remediation):**
`POST /api/admin/team/invites`, `POST /api/admin/team/generate-code`, `PATCH /api/admin/team/invites/:id/revoke`, and new assignment management endpoints.

**Priority 3 — All remaining operational endpoints:**
All other `/api/admin/*` endpoints receive `requireModuleAccess()`.

**Rule: Priority 1 and 2 guards MUST be deployed before Electron navigation filtering is activated (INV-R).**

---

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
`admin.invite.generate` is required for any invite or code creation. Only TEAM_LEADER (own team) and PLATFORM_ADMINISTRATOR may hold this.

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

**INV-P: All Newly Generated Admin Invitation/Assignment Codes Are Email-Bound**
New `admin_invites` have `email` (always present). New `admin_codes` must have `intended_email` set. Redemption requires authenticated admin's email to match. This is mandatory for codes used to create assignments under Governed Model A.

**INV-Q: Legacy Non-Email-Bound Admin Codes Are Deprecated**
Existing `admin_codes` without `intended_email` are temporarily supported for identity admission (registration) only. They must NOT be used to create TEAM_LEADER or PLATFORM_ADMINISTRATOR assignments. They are scheduled for retirement.

**INV-R: Backend Authorization Is Complete Before Electron Relies on UI Filtering**
All `/api/admin/*` Priority 1 and Priority 2 route guards must be deployed and verified before any Electron UI navigation filtering is relied upon as an access control mechanism. See Section 25 Phase ordering.

**INV-S: All Five Validation Layers Must Pass Before Assignment Becomes ACTIVE**
Assignment validity + team policy + functional role policy + delegation authority + privilege hierarchy must all pass at the service layer. See Section 8.4.

**INV-T: First Platform Administrator Bootstrap Is Exclusively Script-Based**
The first Platform Administrator assignment can only be established by running `node scripts/designate-platform-admin.cjs <email>` on the server. This path is not exposed through any API endpoint, Electron renderer, self-service UI, Team Leader privilege, or IPC handler. The script validates that the target is an existing `users.role = 'admin'` account and that no ACTIVE Platform Administrator assignment already exists. See Section 26, Q-1.

**INV-U: An ACTIVE Team Leader May Generate Invitations Only for Their Own Assigned Team**
Holding `admin.invite.generate` in effective permissions grants the capability; the scope constraint `invitation.target_team = assignment.team` is enforced independently at the service layer. A Team Leader targeting any other team receives HTTP 403 regardless of their effective permissions. See Section 10.4.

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
Current: Not currently exploitable (no such fields in IPC contracts). After Job 2.6: operational IPC handlers do not accept `team` or `permissions` parameters. Assignment acceptance reads these from the invite code only, never from the request body. Enforcement: IPC contract design + backend.

**T-06: Stale Assignment Context in Electron**
Current: Not applicable. After Job 2.6: backend queries `admin_assignments` live on every request; session restore re-fetches `/api/auth/me` with fresh `adminContext`. Enforcement: per-request backend query + session restore.

**T-07: Mid-Session Assignment Revocation**
Current: Not applicable. After Job 2.6: first API call after revocation returns 403 `ASSIGNMENT_REQUIRED`; Electron transitions to `ASSIGNMENT_REQUIRED` view; session preserved. Detection latency: one API call. Enforcement: backend middleware + Electron 403 handling.

**T-08: Unauthorized Admin Invitation Generation (C-02)**
Current: Any admin creates invite codes. After Job 2.6: `POST /api/admin/team/invites` requires `admin.invite.generate` in effective permissions; TEAM_MEMBER receives 403. Enforcement: `requirePermissionCheck('admin.invite.generate')`.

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

**T-15: Legacy Non-Email-Bound Code Abuse**
Attack: An old `admin_codes` record without `intended_email` is used to attempt a TEAM_LEADER or PLATFORM_ADMINISTRATOR assignment.
Expected result: The service layer rejects privileged assignment creation from non-email-bound codes. Legacy codes without `intended_email` may only be used for basic identity admission (registration), not for creating assignments with elevated roles under Governed Model A.
Enforcement: INV-Q + service-layer code validation.

**T-16: Backend/UI Ordering Gap (Electron Before Backend)**
Attack: Electron UI with navigation filtering is deployed against a backend that still uses `requireAdmin`-only guards.
Expected architectural result: Not permitted. INV-R mandates that Priority 1 (financial) and Priority 2 (invite/governance) backend guards must be deployed and verified before Electron navigation filtering is activated. The implementation order in Section 25 enforces this sequencing.
Enforcement: INV-R + Phase ordering in Section 25.

**T-17: Bootstrap Abuse — Unauthorized PA Establishment**
Attack: Attacker attempts to establish a Platform Administrator assignment through any of: Electron renderer manipulation, a public/authenticated API call, Team Leader privilege escalation, a forged assignment record, or local storage/session state modification.
Expected result: All paths are rejected. The only valid bootstrap path is the server-side CLI script (`scripts/designate-platform-admin.cjs`), which requires direct server environment access. No HTTP endpoint exists for this operation. Electron cannot trigger it. Any other admin account attempting to create a PA assignment without holding `admin.assignment.manage` receives HTTP 403.
Enforcement: INV-T + INV-O + INV-I + service-layer privilege hierarchy check.

**T-18: Cross-Team Team Leader Invitation**
Attack: A Team Leader submits `POST /api/admin/team/invites` with `target_team` set to a team other than their own assignment team.
Expected result: HTTP 403 from the scope constraint check. The service layer validates `target_team = assignment.team` independently of the `admin.invite.generate` permission check. The Team Leader may hold the permission; the scope violation alone is sufficient to reject the request.
Enforcement: INV-U + scope constraint in service layer (see §10.4).

**T-19: Team Leader Sets Target Role to Platform Administrator**
Attack: A Team Leader sets `target_functional_role = 'PLATFORM_ADMINISTRATOR'` in an invitation request body (regardless of target team).
Expected result: HTTP 403. The service layer checks that creating a PA assignment requires `admin.assignment.manage` in effective permissions, which exists only in the canonical policy for `PLATFORM_GOVERNANCE + PLATFORM_ADMINISTRATOR`. TEAM_LEADER effective permissions never include `admin.assignment.manage`. The rejection is independent of request body content.
Enforcement: INV-V + INV-O + service-layer privilege hierarchy check (§13.3).

**T-20: Module Assignment Tampering — Cross-Team Module in Stored Array**
Attack: An assignment record (through data corruption or injection attempt during assignment creation) contains a module identifier owned by a different team — e.g., `team = 'FULFILLMENT_AND_LOGISTICS'` but `modules` includes `'payments'`.
Expected result: Runtime module authorization denied. `requireModuleAccess('payments')` checks `CANONICAL_MODULES['FULFILLMENT_AND_LOGISTICS']` first (Layer 3), finds `'payments'` is not a canonical module for that team, and returns HTTP 403 `MODULE_ACCESS_DENIED` — regardless of whether `'payments'` appears in the stored `assignment.modules` array.
At assignment creation: the service-layer validates that all modules in `target_modules` are within `CANONICAL_MODULES[target_team]` and rejects the record before it is written (INV-S, Layer 3).
Enforcement: INV-W + CANONICAL_MODULES runtime check + service-layer creation validation.

---
## 25. Job 2.6 Implementation Dependencies

Implementation MUST follow this phase order. No phase may begin until all items in the preceding phase are complete and verified. This sequencing is enforced by INV-R.

### Phase 1 — Authorization Model (Job 2.6.1 — COMPLETE)
- Architecture specification, permission vocabulary, canonical policy map, security invariants

### Phase 2 — Database Foundation
1. Migration: Create `admin_assignments` table with both uniqueness constraints (one-active-per-admin, one-active-TL-per-team)
2. Migration: Add `target_*` columns to `admin_invites`
3. Migration: Add `target_*` columns + `intended_email` to `admin_codes`
4. Verify all constraints are active before any application code is written

### Phase 3 — Backend Assignment + Authorization (ALL complete before Phase 4)
5. Add `CANONICAL_POLICY` map to `backend/middleware/auth.cjs`
6. Add `computeEffectivePermissions()` utility
7. Add `getActiveAdminAssignment(userId)` utility
8. Add `requireModuleAccess(moduleId)` middleware
9. Add `requirePermissionCheck(permission, hardTeam?)` middleware
10. Update `GET /api/auth/me` to include `adminContext` with `effectivePermissions` in response for admin users
11. Create `GET /api/admin/assignment/me` endpoint
12. Create `POST /api/admin/assignment/accept` endpoint (with all five validation layers including PA escalation prevention and Team Leader uniqueness check)
13. **Priority 1 guards — financial endpoints (must be deployed and verified):**
    - `POST /api/admin/escrow/release` → `requireModuleAccess('payments')` + `requirePermissionCheck('escrow.release','FINANCE_AND_ESCROW')`
    - `POST /api/admin/escrow/refund` → `requireModuleAccess('payments')` + `requirePermissionCheck('escrow.refund','FINANCE_AND_ESCROW')`
    - `POST /api/admin/escrow/partial-refund` → same pattern
    - `POST /api/admin/escrow/freeze` → `requireModuleAccess('payments')` + `requirePermissionCheck('escrow.freeze','FINANCE_AND_ESCROW')`
    - `POST /api/admin/escrow/adjustment` → `requireModuleAccess('payments')` + `requirePermissionCheck('escrow.adjustment','FINANCE_AND_ESCROW')`
    - `POST /api/admin/disputes/:id/resolve` → `requireModuleAccess('disputes')` + `requirePermissionCheck('disputes.resolve','TRUST_SAFETY_AND_RESOLUTION')`
    - `POST /api/admin/disputes/:id/appeal/resolve` → `requireModuleAccess('disputes')` + `requirePermissionCheck('disputes.resolve_appeal','TRUST_SAFETY_AND_RESOLUTION')`
14. **Priority 2 guards — invite/governance (must be deployed and verified):**
    - `POST /api/admin/team/invites` → `requirePermissionCheck('admin.invite.generate')` + scope validation
    - `POST /api/admin/team/generate-code` → `requirePermissionCheck('admin.invite.generate')` + scope validation
    - `PATCH /api/admin/team/invites/:id/revoke` → `requirePermissionCheck('admin.invite.revoke')` + ownership
    - New assignment management endpoints → `requirePermissionCheck('admin.assignment.manage')`
15. Replace `canGenerateAdminInvites()` with permission-based check including PA escalation prevention
16. **Priority 3 guards — all remaining operational endpoints** → `requireModuleAccess()` per module
17. **Security verification checkpoint:** confirm all Priority 1 and Priority 2 guards are active before proceeding to Phase 4

### Phase 4 — Electron Session + Assignment Integration
18. Update `ipc-contracts.ts`: Add `AdminAssignmentContext`, `AssignmentStatus`, extend `AdminUser` with `assignmentContext`, extend `SessionResult`, add new `ADMIN_CHANNELS`
19. Update `apiClient.ts` `extractAdminUser()`: parse and return `adminContext` (effective permissions) from `/api/auth/me`
20. Update `ipcHandlers.ts` `GET_SESSION`: check `assignmentContext.assignmentStatus` after role validation
21. Update `ipcHandlers.ts` `LOGIN`: check assignment after `extractAdminUser()`
22. Update `ipcHandlers.ts` `REGISTER`: transition to `ASSIGNMENT_REQUIRED` for legacy/bootstrap accounts
23. Add `admin:assignment:get` and `admin:assignment:accept` IPC handlers
24. Update `preload/index.ts`: expose `getAssignment()` and `acceptAssignment()`
25. Update `App.tsx`: Add `ASSIGNMENT_REQUIRED` view state; check `assignmentStatus` before `ADMIN_SHELL`
26. Create `AssignmentRequiredView.tsx` with email-bound invite code entry form

### Phase 5 — AdminShell UI Filtering
27. Update `AdminShell.tsx`: Filter `NAV_TEAMS` by `user.assignmentContext.modules` (only assigned modules in DOM)
28. Implement access denied view for unauthorized module navigation attempts
29. Update 403 handling: detect `code: 'ASSIGNMENT_REQUIRED'` → transition to `ASSIGNMENT_REQUIRED` view

### Phase 6 — Testing + Security Audit
30. Test: Unassigned admin cannot access AdminShell
31. Test: Assigned admin sees only assigned modules
32. Test: Financial endpoints return 403 for non-Finance-team admins (hard team constraint)
33. Test: Financial endpoints return 403 for Finance TEAM_MEMBERs (role constraint for TEAM_LEADER-minimum actions)
34. Test: Permission injection — stored `escrow.release` on wrong team rejected at enforcement
35. Test: Concurrent Team Leader creation — second request fails with constraint violation
36. Test: TEAM_LEADER attempt to create PA assignment — returns 403
37. Test: Legacy non-email-bound code cannot create TEAM_LEADER assignment
38. Test: New email-bound code — only matching email can redeem
39. Test: Invite generation returns 403 for TEAM_MEMBERs
40. Test: Revocation mid-session → ASSIGNMENT_REQUIRED (session preserved, not evicted)
41. Test: Session restore with revoked assignment → ASSIGNMENT_REQUIRED
42. Test: 403 with `ASSIGNMENT_REQUIRED` code preserves session; 401 evicts session

---

## 26. Open Questions / Decisions Required

### Q-1: First Platform Administrator Designation (FINALIZED — Option A)

**DECISION: Option A — Script-based designation using `node scripts/designate-platform-admin.cjs <email>`.**

The bootstrap admin created via `POST /api/admin/bootstrap-register` has no assignment and enters `ASSIGNMENT_REQUIRED`. The first `admin_assignments` record with `functional_role = 'PLATFORM_ADMINISTRATOR'` is created by running a trusted CLI script directly on the server environment — never through the Electron renderer, a public API, or any self-service path.

**Bootstrap flow:**
```
1. Bootstrap admin account created (POST /api/admin/bootstrap-register)
       ↓
2. Bootstrap admin can authenticate but enters ASSIGNMENT_REQUIRED
       ↓
3. Authorized operator runs on the server:
       node scripts/designate-platform-admin.cjs admin@company.com
       ↓
4. Script creates admin_assignments record:
       user_id   = resolved from email
       team      = 'PLATFORM_GOVERNANCE'
       functional_role = 'PLATFORM_ADMINISTRATOR'
       modules   = ['users', 'admin_team', 'dashboard']
       permissions = <full canonical PA set>
       status    = 'ACTIVE'
       assigned_by = NULL (bootstrap — no prior PA exists)
       ↓
5. Bootstrap admin re-authenticates or restores session
       ↓
6. /api/auth/me returns adminContext.assignmentStatus = 'ACTIVE'
       ↓
7. Admin enters AdminShell with PLATFORM_GOVERNANCE modules
```

**Security assumptions and operational safeguards:**
- The script runs in the same trusted server environment as the database and must only be executed by personnel with direct server access (same access level required to run `scripts/promote-admin.cjs`)
- The script validates that the target email belongs to an existing `users.role = 'admin'` account before creating the assignment
- The script rejects execution if an ACTIVE PLATFORM_ADMINISTRATOR assignment already exists for any user (fail-safe guard)
- The script is NOT exposed through any HTTP endpoint
- The script is NOT callable from the Electron renderer
- The bootstrap path is intentionally a one-time operation per environment

**What this bootstrap path must NOT be:**
- Self-service through the Electron renderer
- Available through a normal public or authenticated API
- Accessible to ordinary admin users or Team Leaders
- Dependent on an existing Team Leader or Platform Administrator
- Performable by manipulating local storage, session state, or IPC payloads

**STATUS: FINALIZED — Option A**

### Q-2: Registration/Assignment Flow (FINALIZED — Option A)

Single-code atomic onboarding. The registration invite code carries `target_team`, `target_functional_role`, `target_modules`, `target_permissions`. Registration and assignment creation are performed atomically. `ASSIGNMENT_REQUIRED` remains active for legacy/bootstrap accounts and any account without valid assignment data in the invite.

**STATUS: DECIDED**

### Q-3: Email Binding for New Codes (FINALIZED — Mandatory)

All new `admin_codes` created through the assignment system must set `intended_email`. Legacy codes without `intended_email` are deprecated and must not be used to create privileged assignments. **STATUS: DECIDED**

### Q-4: Dashboard Scoping (DECIDED)

Dashboard remains global metrics in Job 2.6. Team-scoped dashboard filtering is deferred to a post-Job 2.6 backend enhancement. **STATUS: DECIDED**

### Q-5: Dispute Resolution Single Authority (DECIDED)

Trust TEAM_LEADERs hold `disputes.resolve` in Job 2.6. Single-authority model. Dual-authorization with Finance team is a future policy decision. **STATUS: DECIDED**

---
## 27. Authorization Examples

These worked examples demonstrate the complete authorization model. They should be used during implementation to verify correct behavior at each layer.

### Example A — Unassigned Admin (Legacy or Bootstrap Account)

```
Identity:     users.role = 'admin'  ✓
Assignment:   no row in admin_assignments (or status = 'REVOKED')
```

**Authorization result:**
```
Authentication:      PASS  (valid JWT, role = 'admin')
ACTIVE Assignment:   FAIL  (no active assignment record)
→ assignmentStatus = 'ASSIGNMENT_REQUIRED'
→ Electron: transitions to AssignmentRequiredView
→ API calls: HTTP 403 { code: 'ASSIGNMENT_REQUIRED' }
→ No operational module access
→ Only /api/admin/assignment/accept and logout are available
```

---

### Example B — Assigned Team Member

```
Identity:         users.role = 'admin'
team:             MERCHANT_AND_CATALOG
functional_role:  TEAM_MEMBER
modules:          ['sellers', 'products']
grantedPermissions: ['sellers.view', 'sellers.review_verification', 'sellers.record_action',
                     'products.view', 'products.review']
status:           ACTIVE
```

**CanonicalPolicy(MERCHANT_AND_CATALOG, TEAM_MEMBER):**
`['dashboard.view', 'sellers.view', 'sellers.review_verification', 'sellers.record_action', 'products.view', 'products.review']`

**effectivePermissions** = grantedPermissions ∩ CanonicalPolicy = same set (all granted are within canonical)

**effectiveModules** = `['sellers', 'products']` ∩ `CANONICAL_MODULES['MERCHANT_AND_CATALOG']` = `['sellers', 'products']` ✓

**Authorization results:**
- `GET /api/admin/verifications` → ALLOW (`sellers` module, `sellers.view` ✓)
- `PATCH /api/admin/verifications/:id/review` → ALLOW (`sellers.review_verification` ✓)
- `PATCH /api/admin/sellers/:id/approval` → **DENY** (`sellers.update_approval` not in effective permissions — requires TEAM_LEADER)
- `GET /api/admin/orders` → **DENY** (`orders` module not in assignment; CANONICAL_MODULES check also fails for MERCHANT_AND_CATALOG)
- `POST /api/admin/team/invites` → **DENY** (`admin.invite.generate` not in TEAM_MEMBER canonical policy)

---

### Example C — Team Leader Invitation Authority

```
team:             FULFILLMENT_AND_LOGISTICS
functional_role:  TEAM_LEADER
grantedPermissions: includes 'admin.invite.generate'
effectivePermissions: includes 'admin.invite.generate'  (within canonical policy ✓)
status:           ACTIVE
```

**Invitation attempt — own team:**
```
target_team:             FULFILLMENT_AND_LOGISTICS
target_functional_role:  TEAM_MEMBER
→ permission check:  admin.invite.generate in effectivePermissions  ✓
→ scope check:       target_team (FULFILLMENT_AND_LOGISTICS) = assignment.team ✓
→ privilege check:   TEAM_MEMBER ≠ PLATFORM_ADMINISTRATOR ✓
→ Result: ALLOW
```

**Invitation attempt — different team:**
```
target_team:             FINANCE_AND_ESCROW
target_functional_role:  TEAM_MEMBER
→ permission check:  admin.invite.generate in effectivePermissions  ✓
→ scope check:       target_team (FINANCE_AND_ESCROW) ≠ assignment.team (FULFILLMENT_AND_LOGISTICS)  ✗
→ Result: 403 — scope constraint violation (INV-U)
```

**Invitation attempt — PA target:**
```
target_team:             PLATFORM_GOVERNANCE
target_functional_role:  PLATFORM_ADMINISTRATOR
→ privilege check:   admin.assignment.manage NOT in effectivePermissions  ✗
→ Result: 403 — privilege hierarchy violation (INV-V, INV-O)
```

---

### Example D — Team Leader Attempts Platform Administrator Escalation

```
Actor:            FINANCE_AND_ESCROW TEAM_LEADER
Action:           POST /api/admin/team/invites
Request body:     { target_team: 'PLATFORM_GOVERNANCE', target_functional_role: 'PLATFORM_ADMINISTRATOR' }
```

**Authorization path:**
```
1. ACTIVE assignment:      ✓
2. admin.invite.generate:  ✓ (in canonical policy for FINANCE_AND_ESCROW TL)
3. Scope check:            FAIL — target_team ≠ assignment.team
   → HTTP 403 (scope) — but even if scope passed:
4. Privilege check:        FAIL — admin.assignment.manage not in effectivePermissions
   → HTTP 403 (INV-V, INV-O)
```

Both the scope constraint and the privilege hierarchy check independently reject this request. Double-layer defense prevents escalation regardless of which check runs first.

---

### Example E — Tampered Module Assignment

```
team:             FULFILLMENT_AND_LOGISTICS
functional_role:  TEAM_MEMBER
modules:          ['orders', 'logistics', 'payments']  ← 'payments' injected
status:           ACTIVE
```

**Assignment creation:** The service layer would have rejected this — `'payments'` is not in `CANONICAL_MODULES['FULFILLMENT_AND_LOGISTICS']`. This record should never reach the database. (INV-S, INV-W)

**Runtime enforcement (defense-in-depth if somehow persisted):**
```
GET /api/admin/escrow (module: 'payments')
→ requireModuleAccess('payments')
→ Layer 3: CANONICAL_MODULES['FULFILLMENT_AND_LOGISTICS'] = {orders, logistics}
           'payments' NOT in canonical modules for this team
→ HTTP 403 MODULE_ACCESS_DENIED
   (rejected BEFORE checking assignment.modules array — INV-W)
```

The stored `['orders', 'logistics', 'payments']` array is irrelevant — the canonical ownership check fires first.

---

## 28. Final Architecture Decision

This section provides definitive answers to all seventeen questions and explicitly resolves every correction requested in the architecture review.

**1. What makes an Admin authorized?**
An admin is authorized when ALL five layers are simultaneously satisfied:
```
Authentication:       users.role = 'admin' + valid non-revoked JWT
ACTIVE Assignment:    admin_assignments.status = 'ACTIVE' for this user
Canonical Policy:     assignment.team + assignment.functional_role define the upper permission boundary
Valid Module:         assignment.modules contains the requested module
Effective Permission: effectivePermissions (= grantedPermissions ∩ CanonicalPolicy) contains the specific action
```
Satisfying any subset of these five layers is insufficient. All five must pass.

**2. What happens without an assignment?**
Authentication succeeds. The JWT session is preserved. The Electron application transitions to `ASSIGNMENT_REQUIRED` view. No operational modules, endpoints, or data are accessible. The admin may logout or submit a valid email-bound invite code to gain operational access.

**3. How is team policy enforced?**
The canonical policy map (`CANONICAL_POLICY` in `backend/middleware/auth.cjs`) defines the maximum permissions for each `(team, functionalRole)` combination. This map is hard-coded server-side and is the authoritative upper boundary. For financially consequential endpoints, `requirePermissionCheck(permission, hardTeam)` enforces the team constraint as an independent hard check — not just through the canonical intersection — so even data corruption cannot bypass it.

**4. How is functional-role policy enforced?**
The canonical policy map includes role-tier constraints per team. TEAM_MEMBER canonical permissions are a strict subset of TEAM_LEADER canonical permissions. Minimum-role requirements (e.g., `escrow.release` requires TEAM_LEADER minimum) are embedded in the canonical policy — if a TEAM_MEMBER's assignment includes `escrow.release` in `grantedPermissions`, the canonical intersection will not include it, so it never appears in `effectivePermissions`.

**5. How are granted permissions represented?**
As a JSONB array in `admin_assignments.permissions`. They are the raw permissions explicitly set at assignment creation time. They are bounded by: (a) the inviter's own effective permissions (delegation constraint); (b) the canonical policy for the assignment's team + role (creation-time validation); (c) the canonical intersection at enforcement time (runtime safety net).

**6. How are effective permissions calculated?**
```
effectivePermissions = grantedPermissions ∩ CanonicalPolicy(assignment.team, assignment.functional_role)
```
The canonical intersection is computed server-side at authorization time. The renderer receives only effective permissions, never raw granted permissions. The canonical policy is never stored in the database — it is a server-side hard-coded map.

**7. How are modules validated?**
Modules in `assignment.modules` must be owned by `assignment.team` (validated at assignment creation). `requireModuleAccess(moduleId)` checks `assignment.modules.includes(moduleId)` at request time. Modules outside the team's ownership are rejected at assignment creation and again at runtime.

**8. How are sensitive actions validated?**
Sensitive actions (financial mutations, dispute resolution, invite generation, assignment management) require:
1. Module gate: `requireModuleAccess(module)` — checks team membership + module assignment
2. Permission gate: `requirePermissionCheck(permission, hardTeam?)` — checks effective permissions + optional hard team constraint
The hard team constraint (`hardTeam` parameter) is enforced independently of the permissions array for the most sensitive financial actions, providing a defense-in-depth layer against data corruption.

**9. How is invitation authority enforced?**
Creating an invitation requires `admin.invite.generate` in effective permissions. TEAM_LEADER may only invite to their own team (`target_team` must equal `assignment.team`). PLATFORM_ADMINISTRATOR may invite to any team. A TEAM_LEADER attempting to create a `PLATFORM_ADMINISTRATOR` assignment receives 403 (INV-O). All new invitation codes must be email-bound (INV-P).

**10. How is Platform Administrator creation protected?**
Setting `target_functional_role = 'PLATFORM_ADMINISTRATOR'` in an invitation requires the creator to hold `admin.assignment.manage`, which appears only in the canonical policy for `PLATFORM_GOVERNANCE + PLATFORM_ADMINISTRATOR`. This is a service-layer validation that is independent of the request body. TEAM_LEADER cannot grant or receive this through any manipulation. The first PA is designated through a controlled script process outside the UI (fail-closed).

**11. How is Team Leader uniqueness enforced?**
At the database level via a partial unique index on `(team, functional_role) WHERE status = 'ACTIVE' AND functional_role = 'TEAM_LEADER'`. At the service layer, Team Leader creation is wrapped in a transaction. Reassignment atomically revokes the existing TL before creating the new one. At most one ACTIVE Team Leader per team at all times (INV-M).

**12. How are new invitation codes bound to identities?**
New `admin_invites` records always carry the `email` field (existing column — always required). New `admin_codes` records created through the Governed Model A assignment system must set `intended_email`. Redemption validates that the authenticated admin's normalized email matches the invite/code email. This is enforced at the `POST /api/admin/assignment/accept` service layer.

**13. How are legacy codes treated?**
Legacy `admin_codes` without `intended_email` are deprecated and treated as a compatibility-only path for basic identity admission (registration). They must not be used to create TEAM_LEADER or PLATFORM_ADMINISTRATOR assignments under Governed Model A. They are scheduled for retirement in a future schema cleanup (INV-Q).

**14. Where is the final security boundary?**
The backend. Electron UI filtering, navigation hiding, and button disabling are defense-in-depth only. The authoritative security boundary is the server-side middleware chain: `auth` → `requireAdmin` → `requireModuleAccess()` → `requirePermissionCheck()` → canonical policy intersection.

**15. What is Electron allowed to do?**
Electron may: (a) display authorization context received from the backend for UX; (b) filter navigation to assigned modules for defense-in-depth; (c) disable UI elements for actions not in effective permissions. Electron must NOT: compute authorization independently; accept renderer-supplied team/role/permission values as authorization inputs; treat UI hiding as a security guarantee.

**16. How does revocation work?**
JWT session validity and assignment validity are independent. A revoked assignment causes HTTP 403 `ASSIGNMENT_REQUIRED` on the next API call. The Electron application preserves the session and transitions to `ASSIGNMENT_REQUIRED` view. The admin can only re-enter the shell after receiving a new invite and having a new assignment created. A revoked JWT causes HTTP 401 and session eviction (unchanged from Job 2.4 behavior).

**17. How does this preserve Model A?**
The unified admin identity boundary (`users.role = 'admin'`) is completely preserved. Model A eliminated departmental login fragmentation. Governed Model A adds authorization scoping within the single unified application — it does not reintroduce separate portals, departmental login flows, or Phase 1 specialized role codes. Every admin uses one application, one login flow, one identity system. Operational access is now scoped to their assignment, bounded by canonical policy, rather than being unrestricted.

---

## 29. Consistency Verification

The following checks were performed on this document before finalization. Each must be confirmed as resolved.

**Check 1 — No free-form/mandatory conflict:**
The document does NOT simultaneously claim permissions are completely free-form AND that team/role restrictions are mandatory. Permissions are explicitly granted, but bounded by the canonical policy at both creation time and enforcement time. `effectivePermissions = grantedPermissions ∩ CanonicalPolicy`. Resolved: YES.

**Check 2 — Team Leader uniqueness enforcement described:**
The document establishes `one ACTIVE TEAM_LEADER per team` (INV-M), enforced by a partial unique index in the database schema (Section 21) and service-layer atomic transaction for reassignment (Section 7.4). Resolved: YES.

**Check 3 — TEAM_LEADER cannot create PLATFORM_ADMINISTRATOR:**
Section 13.3, INV-O, Threat T-14, and the Final Architecture Decision item 10 all confirm: `target_functional_role = 'PLATFORM_ADMINISTRATOR'` requires `admin.assignment.manage` held only by existing PAs. TEAM_LEADER receives 403. Resolved: YES.

**Check 4 — New admin codes are email-bound:**
Q-3 is finalized: all new `admin_codes` must have `intended_email` set (INV-P). Legacy codes without binding are deprecated (INV-Q). Section 13.4 and Section 21.3 both document this. Resolved: YES.

**Check 5 — Backend authorization complete before Electron UI depends on it:**
INV-R and Phase ordering in Section 25 require Priority 1 and Priority 2 guards to be deployed and verified before Phase 4 (Electron integration) begins. Threat T-16 explicitly addresses this ordering gap. Resolved: YES.

**Check 6 — All C-01 and C-02 findings have mitigations:**
C-01 (unrestricted escrow/financial access): mitigated by `requireModuleAccess()` + `requirePermissionCheck()` with hard team constraints on all financial endpoints (Section 14, Section 12.2). C-02 (unrestricted invite generation): mitigated by permission-based `canGenerateAdminInvites()` replacement + PA escalation prevention (Section 13, INV-F, INV-O). Resolved: YES.

**Check 7 — MANAGE tier does not imply unrestricted access:**
Section 10.3 explicitly clarifies that `MANAGE` is a descriptive tier, not an authority grant. Each MANAGE-tier action is a separately named permission that must appear explicitly in effective permissions. Resolved: YES.

**Check 8 — Granted vs. effective permissions are distinguished throughout:**
The terms `grantedPermissions` and `effectivePermissions` are defined and distinguished in Section 8.2. The canonical intersection formula appears in Sections 8.2, 10.2, 14.4, 17.1, and the Final Architecture Decision. Resolved: YES.

---

## Job 2.6.1 Status

```
PASS — CORRECTED AND READY FOR JOB 2.6
```

All fourteen required corrections have been applied and verified for internal consistency. The one remaining open decision is:

**Q-1 — First Platform Administrator Designation Mechanism:** Option A (script-based) is recommended. Requires project-owner confirmation before Phase 2 implementation begins.

All other open questions (Q-2 through Q-5) are finalized.

---

*End of Document*

*Job 2.6.1 Deliverable: Architecture/specification only. No application, database, Python, Buyer, or Seller code was modified.*
