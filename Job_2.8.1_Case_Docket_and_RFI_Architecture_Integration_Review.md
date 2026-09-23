# Job 2.8.1 — Case Docket & RFI Architecture & Integration Review (Final Implementation-Ready Baseline)

**Date**: 2026-09-21  
**Repository**: `trust-nest`  
**Evaluation Target**: Job 2.8 Cross-Team Collaboration: Case Dockets & Information Requests  
**Security Baseline**: Governed Model A (Jobs 2.6, 2.7, 2.7.1 Complete — PASS)  
**Status**: Reconciled Against Repository Implementation — Completion Verification Pending  

**Implementation note (2026-09-21):** The frozen contract in this review was implemented in the backend and Electron Admin Desktop surfaces. Evidence is recorded in `Job_2.8_Case_Docket_and_RFI_Implementation_Report.md` and `Job_2.8.2_Case_Docket_and_RFI_Verification_Report.md`. The legacy Python/Tkinter client remains untouched. Hosted storage, email, Redis durability, and provider behavior are not claimed by the local evidence.

---

## 1. Repository Inspection Findings (Ground Truth)

A comprehensive inspection of the current repository establishes the following authoritative implementation facts:

1. **Identity & Assignment Authority**:
   - `users.role = 'admin'` is the sole identity boundary.
   - `admin_assignments` is the assignment authority (`user_id`, `team`, `functional_role`, `modules`, `permissions`, `status` IN `('ACTIVE', 'SUSPENDED', 'REVOKED')`).
   - Active unique indexes: `idx_one_active_per_admin` and `idx_one_active_team_leader_per_team`.
2. **Canonical Policy Infrastructure**:
   - `backend/middleware/adminPolicy.cjs` is database-independent and defines `CANONICAL_MODULES` and `CANONICAL_POLICY` across all five teams:
     * `FULFILLMENT_AND_LOGISTICS`: modules `['orders', 'logistics', 'dashboard', 'admin_team', 'cases']`
     * `TRUST_SAFETY_AND_RESOLUTION`: modules `['disputes', 'buyer_support', 'dashboard', 'admin_team', 'cases']`
     * `MERCHANT_AND_CATALOG`: modules `['sellers', 'products', 'dashboard', 'admin_team', 'cases']`
     * `FINANCE_AND_ESCROW`: modules `['payments', 'dashboard', 'admin_team', 'cases']`
     * `PLATFORM_GOVERNANCE`: modules `['users', 'admin_team', 'dashboard', 'platform_governance', 'orders', 'logistics', 'disputes', 'buyer_support', 'sellers', 'products', 'payments', 'risk_review', 'cases']`
   - Pure functions `computeEffectivePermissions` and `computeEffectiveModules` strictly calculate canonical intersections.
3. **Backend Middleware Guards**:
   - `auth`: Validates JWT, verifies token revocation, loads user profile.
   - `requireActiveAssignment`: Enforces `status = 'ACTIVE'`. Rejects unassigned (`ASSIGNMENT_REQUIRED`), suspended (`ASSIGNMENT_SUSPENDED`), or revoked (`ASSIGNMENT_REVOKED`) admins with HTTP 403.
   - `requireModuleAccess(moduleId)`: Enforces `req.effectiveModules.has(moduleId)`.
   - `requirePermissionCheck(permission, requiredTeam)`: Enforces `req.effectivePermissions.has(permission)` and team boundary if specified.
4. **Audit Architecture**:
   - Table `audit_trail` exists in `schema.sql` (lines 518–532): `id`, `user_id`, `action`, `order_id`, `amount`, `ip_address`, `user_agent`, `metadata JSONB`, `created_at`.
   - Logger: `backend/src/middleware/security.cjs` provides `createSecurityLogger`, emitting structured `[SecurityAudit]` entries.
5. **Storage & Evidence Utilities**:
   - `uploadSensitiveFile` and `downloadSensitiveFile` handle private binary storage.
6. **Electron Architecture**:
   - Typed IPC in `admin_electron/shared/ipc-contracts.ts` with Zod schemas.
   - Main process `AdminApiClient` isolates Bearer JWTs; renderer receives no tokens.
7. **Legacy Reference Boundaries**:
   - Python/Tkinter Admin application in `admin_system/` remains untouched.

### Canonical Module Inventory (`CANONICAL_MODULES`)

Job 2.8 adds the `cases` module as a canonical Governed Model A module across all five functional teams in `backend/middleware/adminPolicy.cjs`:

| Functional Team | Canonical Modules (`CANONICAL_MODULES`) | Job 2.8 Collaboration Scope |
| :--- | :--- | :--- |
| `FULFILLMENT_AND_LOGISTICS` | `orders`, `logistics`, `dashboard`, `admin_team`, `cases` | Inherent owner of `ORDER_EXCEPTION` & `HANDOVER_FAILURE` cases; operational RFI participant; docket grant issuer/holder |
| `TRUST_SAFETY_AND_RESOLUTION` | `disputes`, `buyer_support`, `dashboard`, `admin_team`, `cases` | Inherent owner of `DISPUTE_INVESTIGATION` cases; operational RFI participant; docket grant issuer/holder |
| `MERCHANT_AND_CATALOG` | `sellers`, `products`, `dashboard`, `admin_team`, `cases` | Inherent owner of `MERCHANT_CATALOG_INVESTIGATION` cases; operational RFI participant; docket grant issuer/holder |
| `FINANCE_AND_ESCROW` | `payments`, `dashboard`, `admin_team`, `cases` | Operational RFI participant; recipient of docket grants; escrow view on order dockets |
| `PLATFORM_GOVERNANCE` | `users`, `admin_team`, `dashboard`, `platform_governance`, `orders`, `logistics`, `disputes`, `buyer_support`, `sellers`, `products`, `payments`, `risk_review`, `cases` | Read-only governance docket oversight, case-scoped RFI view, and universal grant management |

### Job 2.8 Canonical Permission Contract (`CANONICAL_POLICY`)

The six Job 2.8 collaboration permissions are defined in `CANONICAL_POLICY` using their exact repository identifiers:

| Permission Identifier | Canonical Policy Availability | Architectural Boundary & Service Enforcement |
| :--- | :--- | :--- |
| `cases.docket.view` | All operational teams (TM, TL) and Platform Administrator | Read-only qualified docket; evaluated by `CollaborationService.resolveDocketAccess` via Inherent Ownership, Active Grant, or Governance Oversight |
| `cases.rfi.create` | Operational Team Members and Team Leaders | Operational teams only; target team must differ from requesting team and cannot be `PLATFORM_GOVERNANCE` |
| `cases.rfi.view` | Operational teams (TM, TL) and Platform Governance roles | Scoped to RFI participant teams (`requesting_team`, `target_team`) or Platform Administrator oversight |
| `cases.rfi.respond` | Operational Team Members and Team Leaders | Target-team acknowledgement, response, rejection, and response-phase attachment uploads |
| `cases.rfi.resolve` | Operational Team Members and Team Leaders | Requesting-team resolution and cancellation |
| `cases.grant.manage` | Operational Team Leaders and Platform Administrator | Owning Team Leader or Platform Administrator; creates/revokes time-bounded read-only docket grants |

Existing domain permissions such as `orders.view`, `disputes.view`, `sellers.view`, `products.view`, `payments.view`, and `users.view` remain authoritative for their respective domain modules only. They are not substitutes for the Job 2.8 `cases.*` route permissions, nor do `cases.*` permissions grant domain operational mutation rights.

---


## 2. Final Architecture Overview

The collaboration layer enables cross-team investigation without transferring operational authority or creating permanent permissions:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   Electron Renderer (Isolated React 19)                │
│   OrdersView / DisputesView / CollaborationView / CaseDocketModal      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Allowlisted Typed IPC
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Electron Main Process (Privileged)                   │
│   IpcHandlers (Zod Validation) ──► AdminApiClient (Token Attached)     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTPS (Bearer JWT)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        Backend Express Server                          │
│   1. auth middleware (JWT validation & revocation check)               │
│   2. requireActiveAssignment (ACTIVE admin_assignments check)          │
│   3. requireModuleAccess & requirePermissionCheck (Model A bounds)     │
│   4. CollaborationService (Case jurisdiction, qualification & grants)  │
│   5. PostgreSQL Queries (Field minimization by construction in SQL)    │
│   6. Audit Trail & securityLogger (Structured persistence)             │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ SQL (pg Pool)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        PostgreSQL Database                             │
│   orders / disputes / users / products / case_rfis / case_access_grants│
│   audit_trail / seller_verifications / escrow_payments                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Existing Model A Authorization Integration & Route Middleware

Every collaboration route executes the established Governed Model A pipeline:

```text
auth
    ↓
requireActiveAssignment
    ↓
requireModuleAccess(authorizedModule)
    ↓
requirePermissionCheck(canonicalPermission)
    ↓
CollaborationController
    ↓
CollaborationService (Case jurisdiction, qualification, grants, data projection)
```

### Route-Level Middleware Specifications:

> [!IMPORTANT]
> **Job 2.8 defines 18 new HTTP endpoints. The route inventory in this section is the single authoritative route list.**

Every collaboration route is explicitly guarded by the full Model A pipeline:
`auth -> requireActiveAssignment -> requireModuleAccess('cases') -> requirePermissionCheck(permission) -> CollaborationController -> CollaborationService`

1. **`GET /api/admin/cases/:caseType/:caseId/docket`** (Route 1: Docket View):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`.
   - Service Guard: `CollaborationService.resolveDocketAccess` enforces 4-tier precedence (Inherent Owner OR Active Contextual Grant OR Platform Governance Oversight).
2. **`POST /api/admin/cases/:caseType/:caseId/rfis`** (Route 2: Create RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.create')`.
   - Service Guard: Enforces `requesting_team !== target_team`, case existence, and qualification.
3. **`GET /api/admin/cases/:caseType/:caseId/rfis`** (Route 3: List Case RFIs):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`.
   - Service Guard: Enforces participant boundary (caller team is `requesting_team`, `target_team`, or `PLATFORM_GOVERNANCE`).
4. **`GET /api/admin/rfis/:id`** (Route 4: View Single RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`.
   - Service Guard: Enforces participant boundary (requesting team, target team, or Platform Governance).
5. **`POST /api/admin/rfis/:id/acknowledge`** (Route 5: Acknowledge RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`.
   - Service Guard: Caller must belong to `target_team` and RFI status must be `OPEN`. Platform Admins prohibited.
6. **`POST /api/admin/rfis/:id/respond`** (Route 6: Respond to RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`.
   - Service Guard: Caller must belong to `target_team` and RFI status must be `ACKNOWLEDGED`. Platform Admins prohibited.
7. **`POST /api/admin/rfis/:id/resolve`** (Route 7: Resolve RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.resolve')`.
   - Service Guard: Caller must belong to `requesting_team` and RFI status must be `RESPONDED`.
8. **`POST /api/admin/rfis/:id/reject`** (Route 8: Reject RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`.
   - Service Guard: Caller must belong to `target_team` (TL or authorized TM) and provide mandatory rejection reason.
9. **`POST /api/admin/rfis/:id/cancel`** (Route 9: Cancel RFI):
   - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.resolve')`.
   - Service Guard: Caller must be creator or Team Leader of `requesting_team`.
10. **`POST /api/admin/cases/grants`** (Route 10: Issue Contextual Grant):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`.
    - Service Guard: Caller must be Team Leader of case's `owningTeam` OR `PLATFORM_ADMINISTRATOR`. Enforces 14-day max TTL.
11. **`PATCH /api/admin/cases/grants/:id/revoke`** (Route 11: Revoke Contextual Grant):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`.
    - Service Guard: Caller must be Team Leader of case's `owningTeam` OR `PLATFORM_ADMINISTRATOR`.
12. **`GET /api/admin/cases/:caseType/:caseId/grants`** (Route 12: List Active Case Grants):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`.
    - Service Guard: Caller must be Team Leader of `owningTeam` or Platform Administrator.
13. **`GET /api/admin/rfis/:id/attachments/:attachmentId`** (Route 13: Stream RFI Attachment):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`.
    - Service Guard:
      * Allowed: Requesting-team administrator, Target-team administrator.
      * Denied: Platform Administrator (Platform Governance has read-only RFI text/metadata oversight and is explicitly denied attachment downloads per assertion ADV-12 / HTTP 403 `PERMISSION_DENIED`), Administrator from another operational team, Contextual docket-grant holder who is not an RFI participant (HTTP 403 `RFI_ATTACHMENT_ACCESS_DENIED`), Suspended/revoked/unassigned administrator. Streams via `downloadSensitiveFile`.
14. **`GET /api/admin/cases/:caseType/:caseId/evidence/:evidenceId`** (Route 14: Stream Private Case Evidence):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`.
    - Service Guard: Inherent Owner OR Active Contextual Grant OR Platform Governance Oversight. Streams via `downloadSensitiveFile`.
15. **`POST /api/admin/rfis/:id/attachments/request`** (Route 15: Upload Request-Phase RFI Attachment):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.create')`, `rfiAttachmentUpload.single('file')`.
    - Service Guard: Caller team === `requesting_team`. Server hardcodes `phase = 'REQUEST'`. Client-injected phase is ignored.
16. **`POST /api/admin/rfis/:id/attachments/response`** (Route 16: Upload Response-Phase RFI Attachment):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`, `rfiAttachmentUpload.single('file')`.
    - Service Guard: Caller team === `target_team`. Server hardcodes `phase = 'RESPONSE'`. Client-injected phase is ignored.
17. **`GET /api/admin/cases/:caseType/:caseId/documents/courier-label`** (Route 17: Stream Courier Label):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`.
    - Service Guard: Inherent Owner OR Active Contextual Grant OR Platform Governance Oversight. Streams via `downloadSensitiveFile`.
18. **`GET /api/admin/cases/:caseType/:caseId/documents/delivery-proof`** (Route 18: Stream Delivery Proof):
    - Guards: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`.
    - Service Guard: Inherent Owner OR Active Contextual Grant OR Platform Governance Oversight. Streams via `downloadSensitiveFile`.

---

## 4. Authoritative Permission Model & Permission Mapping Table

### 4.1 Authoritative Authorization Architecture

Under Governed Model A, there is **ONE authoritative permission model** for Job 2.8:

1. **Collaboration Pipeline**: Every collaboration endpoint is guarded by `auth` -> `requireActiveAssignment` -> `requireModuleAccess('cases')` -> `requirePermissionCheck(permission)`.
2. **Authoritative Collaboration Module**: `cases` is the sole module governing collaboration routes.
3. **Authoritative Collaboration Permissions**: The six canonical permissions (`cases.docket.view`, `cases.rfi.create`, `cases.rfi.view`, `cases.rfi.respond`, `cases.rfi.resolve`, `cases.grant.manage`) are the only permissions evaluated by the route middleware for collaboration.
4. **Domain Permissions Distinction**: Domain permissions (`orders.view`, `orders.update_status`, `disputes.view`, `disputes.resolve`, `sellers.view`, `products.view`, `payments.view`, `escrow.release`, `users.view`) remain authoritative for domain-specific operational endpoints. They do NOT substitute for `cases.*` permissions on collaboration routes. Conversely, possessing `cases.*` permissions grants contextual docket and RFI access only; it never conveys operational mutation authority over domain entities.

### 4.2 Canonical Job 2.8 Permission Mapping Table

| Collaboration Action | Authoritative Permission | Canonical Module | Allowed Team(s) | Allowed Functional Role(s) | Service-Level Boundary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **View Case Docket** | `cases.docket.view` | `cases` | All assigned teams, subject to service access | `TEAM_MEMBER`, `TEAM_LEADER`, `PLATFORM_ADMINISTRATOR` | Qualified case plus ownership, active grant, or Platform Administrator oversight |
| **Create RFI** | `cases.rfi.create` | `cases` | Operational teams only | `TEAM_MEMBER`, `TEAM_LEADER` | Caller must have docket access; target must be a different operational team |
| **View RFI (List/Detail)** | `cases.rfi.view` | `cases` | Requesting team, target team, or Platform Administrator | Operational roles and Platform Administrator | Participant boundary; a docket grant alone is insufficient |
| **Acknowledge RFI** | `cases.rfi.respond` | `cases` | Target team | `TEAM_MEMBER`, `TEAM_LEADER` | Target team and current state `OPEN` |
| **Respond to RFI** | `cases.rfi.respond` | `cases` | Target team | `TEAM_MEMBER`, `TEAM_LEADER` | Target team and current state `ACKNOWLEDGED` |
| **Resolve RFI** | `cases.rfi.resolve` | `cases` | Requesting team | `TEAM_MEMBER`, `TEAM_LEADER` | Requesting team and current state `RESPONDED` |
| **Reject RFI** | `cases.rfi.respond` | `cases` | Target team | `TEAM_MEMBER`, `TEAM_LEADER` | Target team and mandatory reason; `OPEN` or `ACKNOWLEDGED` |
| **Cancel RFI** | `cases.rfi.resolve` | `cases` | Requesting team | Creator or `TEAM_LEADER` | Requesting team, creator/leader rule, and mandatory reason |
| **Issue/Revoke/List Contextual Grant** | `cases.grant.manage` | `cases` | Owning team or Platform Governance | Owning `TEAM_LEADER` or Platform Administrator | Owning Team Leader or Platform Administrator; grant remains read-only and case-scoped |

---

## 5. Separation of RFI Participation & Contextual Docket Grants

RFI participation and Contextual Grants are distinct architectural primitives:

```text
┌─────────────────────────────────────────────────────────┐
│                    RFI Participation                    │
│  - Basis: Team membership (requesting_team or target)   │
│  - Unlocks: RFI metadata, question text, response text, │
│             and private RFI evidence attachments        │
│  - Does NOT automatically unlock full Case Docket       │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│                Contextual Docket Grant                  │
│  - Basis: Specific record in case_access_grants         │
│  - Unlocks: Read-only Case Docket projection            │
│  - Scoped to: single admin_id, case_type, case_id       │
│  - Time-bounded: strict expires_at (max 14 days)        │
│  - Revocable: immediately invalidates access            │
└─────────────────────────────────────────────────────────┘
```

---

## 6. Authoritative Access Precedence Rules

### 6.1 Authoritative 4-Tier Docket Access Precedence

When an administrator requests access to a Case Docket (`GET /api/admin/cases/:caseType/:caseId/docket`), `CollaborationService.resolveDocketAccess` evaluates access strictly in the following 4-tier precedence order:

1. **Tier 1: Inherent Case Ownership**
   - **Condition**: Caller's active assigned team matches the case's authoritative `owningTeam` (`assignment.team === resolved.owningTeam`).
   - **Access Basis**: `OWNERSHIP` (full owning-team read-only projection; credentials excluded).
   - **Expires**: Permanent while assignment is active.

2. **Tier 2: Active Contextual Grant**
   - **Condition**: Caller possesses an unrevoked, unexpired grant in `case_access_grants` (`admin_id = req.user.id`, matching `case_type` and `case_id`, `revoked_at IS NULL`, `expires_at > NOW()`).
   - **Access Basis**: `CONTEXTUAL_GRANT` (time-bounded read-only minimized projection).
   - **Expired/Revoked Guards**: Expired grants fail closed with HTTP 403 `GRANT_EXPIRED`; revoked grants fail with HTTP 403 `GRANT_REVOKED`.

3. **Tier 3: Platform Governance Read-Only Oversight**
   - **Condition**: Caller is an active `PLATFORM_ADMINISTRATOR` in `PLATFORM_GOVERNANCE` (`hasPlatformOversight(assignment)`).
   - **Access Basis**: `PLATFORM_GOVERNANCE` (read-only governance oversight projection).

4. **Tier 4: Deny & Anti-Enumeration**
   - **Condition**: All preceding tiers fail.
   - **Outcome**: Request fails closed with HTTP 404 `CASE_NOT_FOUND` and message `Case not found or access denied`. Emits structured security audit warning `CASE_ACCESS_DENIED`. Unrelated administrators cannot determine whether the case exists.

### 6.2 Architectural Function of "Operational Relationship"

The architecture distinguishes between **domain operational relationships** and **docket access authorization**:
- **What Operational Relationship Governs**: An operational relationship is derived from domain entities (e.g. an order involves both Fulfillment & Logistics for delivery and Finance & Escrow for payment). It governs case qualification, establishes which operational teams may participate in cross-team RFIs (`requesting_team !== target_team`), and identifies legitimate candidates for Contextual Grants.
- **What Operational Relationship Does NOT Govern**: Operational relationship does **NOT** independently grant docket access. An administrator belonging to a related operational team cannot view an unowned case docket without an explicit, active contextual grant issued by the owning Team Leader or Platform Administrator. The backend does not implement an automatic "operational relationship" bypass branch in `resolveDocketAccess`.

---

## 7. Deterministic Case Ownership & Case Resolver

```typescript
interface CaseResolution {
  caseType: 'ORDER_EXCEPTION' | 'DISPUTE_INVESTIGATION' | 'MERCHANT_CATALOG_INVESTIGATION' | 'HANDOVER_FAILURE';
  caseId: string;
  exists: boolean;
  qualified: boolean;
  disqualificationReason?: string;
  owningTeam: AdminTeam;
  sourceEntity: 'orders' | 'disputes' | 'users' | 'products';
  sourceEntityId: string;
}
```

Case ownership is derived directly from authoritative domain entities:
- `ORDER_EXCEPTION` $\to$ `orders` $\to$ `FULFILLMENT_AND_LOGISTICS`
- `HANDOVER_FAILURE` $\to$ `orders` / `order_handover_tokens` $\to$ `FULFILLMENT_AND_LOGISTICS`
- `DISPUTE_INVESTIGATION` $\to$ `disputes` $\to$ `TRUST_SAFETY_AND_RESOLUTION`
- `MERCHANT_CATALOG_INVESTIGATION` $\to$ `users` (sellers) / `products` $\to$ `MERCHANT_AND_CATALOG`

---

## 8. Repository-Verified Case Qualification Rules

Every case type must satisfy real database conditions to qualify:

| Case Type | Authoritative Source | Qualification Condition (Verified from DB) | Non-Qualification Condition | HTTP Failure | Owning Team | Relevant Existing Status/Field |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`ORDER_EXCEPTION`** | `orders` joined with `disputes` and `order_tracking` | `orders.status IN ('DISPUTED', 'CANCELLED', 'REFUNDED')` OR an order-linked dispute exists OR tracking status/note contains `exception`, `delay`, or `failed` | No qualifying status, linked dispute, or exception/delay/failure tracking signal | Service returns anti-enumeration case-not-found/qualification errors | `FULFILLMENT_AND_LOGISTICS` | `orders.status`, linked `disputes`, `order_tracking.status`, `order_tracking.note` |
| **`HANDOVER_FAILURE`** | `orders` table + `order_handover_tokens` | `EXISTS(order_handover_tokens WHERE order_id = orders.id AND expires_at < NOW() AND consumed_at IS NULL)` OR `EXISTS(tracking note ILIKE '%handover%fail%')` OR `(orders.status = 'OUT_FOR_DELIVERY' AND orders.updated_at < NOW() - INTERVAL '48 hours')` | Active unexpired token (`consumed_at IS NULL AND expires_at >= NOW()`) OR token consumed (`consumed_at IS NOT NULL`) OR status `HANDOVER_VERIFIED` | HTTP 422 `ORDER_NOT_A_HANDOVER_FAILURE` | `FULFILLMENT_AND_LOGISTICS` | `order_handover_tokens.expires_at`, `order_handover_tokens.consumed_at`, `orders.status` |
| **`DISPUTE_INVESTIGATION`** | `disputes` table | Record exists with status in `('OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE', 'INVESTIGATION', 'RESOLUTION_PENDING', 'APPEALED')` | Non-existent dispute, malformed UUID, or terminal/non-investigatory status | Service returns anti-enumeration case-not-found/qualification errors | `TRUST_SAFETY_AND_RESOLUTION` | `disputes.id`, `disputes.status` |
| **`MERCHANT_CATALOG_INVESTIGATION`** | Seller `users` row plus `seller_verifications`, `seller_risk_flags`, `admin_seller_actions`, and `products` | Seller exists and has a qualifying verification status, an open/investigating risk flag, an administrative seller action, or an inactive catalog product | Verified active seller with none of those signals | Service returns anti-enumeration case-not-found/qualification errors | `MERCHANT_AND_CATALOG` | seller identity, verification status, risk/action existence, `products.is_active` |

---

## 9. Search & Enumeration Protection

- **Malformed ID**: HTTP 400 `INVALID_CASE_ID`.
- **Nonexistent ID**: HTTP 404 `CASE_NOT_FOUND`.
- **Unauthorized Request**: Service-level docket denial returns HTTP 404 with `CASE_NOT_FOUND` and the generic message `Case not found or access denied`; expired and revoked grant states return explicit HTTP 403 errors.
- **Anti-Enumeration Rule**: Unrelated callers receive no case fields, timestamps, or ownership details. The controller normalizes `CASE_NOT_FOUND` responses to the generic message above.

---

## 10. Team-Scoped Field-Level Data Minimization Matrix

The implemented service returns a server-defined projection. It does not accept arbitrary requested fields and does not expose raw rows:

| Case type | Owner / source | Implemented docket projection |
| :--- | :--- | :--- |
| `ORDER_EXCEPTION` | `orders` plus exception signals from `disputes` or `order_tracking`; `FULFILLMENT_AND_LOGISTICS` | `order`, `fulfillment`, `rfis`, order items, and non-finance party names; Finance additionally receives the latest escrow state; Platform Governance receives the read-only oversight projection |
| `HANDOVER_FAILURE` | `orders` plus `order_handover_tokens` or handover-failure tracking; `FULFILLMENT_AND_LOGISTICS` | The order/fulfillment projection plus bounded handover status and expiry; raw token material is not projected |
| `DISPUTE_INVESTIGATION` | `disputes`; `TRUST_SAFETY_AND_RESOLUTION` | `dispute` summary, linked order ID, and RFI availability; description is included for Trust & Safety and Platform Administrator oversight |
| `MERCHANT_CATALOG_INVESTIGATION` | seller `users` row plus verification/risk/action/catalog signals; `MERCHANT_AND_CATALOG` | Seller identity/name, verification status, risk flags/actions/catalog-evidence booleans, and RFI availability |

The projection intentionally omits credentials, passwords, banking data, payment secrets, raw storage keys, and signed URLs. A contextual grant changes docket access basis; it does not let the caller request fields outside this server projection. The implementation does not have a separate operational-relationship docket branch; RFI participation remains a separate boundary.

---

## 11. Storage Protection & Private Evidence Streaming

- **Internal Storage Protection**: Storage keys (`storageKey`, `s3_key`) and credential-bearing URLs are **never exposed to Electron**.
- **Canonical Attachment DTO**: Exposes only:
  ```typescript
  interface RfiAttachmentDto {
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    phase: 'REQUEST' | 'RESPONSE';
    uploaderTeam: AdminTeam;
    uploadedAt: string;
  }
  ```
  `storage_key`, S3 keys, credentials, and signed URLs are never exposed. `uploadedBy` is omitted to maintain minimal projection.
- **Private Media Streaming**:
  - Delivery proof, courier labels, and dispute evidence are retrieved through authorized backend streaming endpoints:
    `GET /api/admin/cases/:caseType/:caseId/evidence/:evidenceId`
    `GET /api/admin/rfis/:id/attachments/:attachmentId`
  - The backend re-validates authentication, active assignment, and participant/grant permissions, then streams the file using `downloadSensitiveFile`.

---

## 12. RFI Deadline (`due_at`) vs Grant Expiration (`expires_at`) Semantics

- **`case_rfis.due_at`**:
  - Semantic: **Target Team SLA Response Deadline** (default 7 days when the service default is used; accepted request range is 24–336 hours).
  - Reaching `due_at` does not automatically change status or add an `isOverdue` field in the current DTO. The RFI remains governed by its normal participant and lifecycle rules.
- **`case_access_grants.expires_at`**:
  - Semantic: **Hard Contextual Access Expiration**.
  - Reaching `expires_at`: Contextual docket access fails closed with HTTP 403 `GRANT_EXPIRED`; revoked grants fail with `GRANT_REVOKED`.

---

## 13. Contextual Grant Replacement & Database Strategy

### Valid PostgreSQL Partial Unique Index
To avoid the invalid `NOW()` predicate, PostgreSQL enforces uniqueness on unrevoked grants:
```sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unrevoked_grant_per_admin_case
  ON case_access_grants (admin_id, case_type, case_id)
  WHERE revoked_at IS NULL;
```

### Deterministic Grant Replacement Lifecycle
```text
1. Active Grant Check:
   When a grant is requested for (admin_id, case_type, case_id):
   The service checks the current unrevoked grant inside a transaction; the partial unique index is the database race guard.
2. If Existing Grant is Unexpired (expires_at > NOW()):
   Rejects creation with HTTP 409 `GRANT_ACTIVE_EXISTS`.
3. If Existing Grant is Expired (expires_at <= NOW()):
   Inside the same transaction:
   a) Explicitly marks existing grant: SET revoked_at = NOW(), revoked_by = $userId, revocation_reason = 'SUPERSEDED'.
   b) Logs CASE_ACCESS_SUPERSEDED to audit_trail.
   c) Inserts new grant row with requested TTL (capped at 14 days).
   d) Logs CASE_ACCESS_GRANTED to audit_trail.
4. Historical grants remain 100% auditable while uniqueness constraint is satisfied.
```

---

## 14. Explicit Grant Creation Request Contract

### Endpoint: `POST /api/admin/cases/grants`
- Request Payload:
  ```json
  {
    "caseType": "ORDER_EXCEPTION",
    "caseId": "ORD-2026-001",
    "adminId": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    "reason": "Logistics team requires inspection of buyer delivery proof for carrier claim",
    "ttlHours": 168
  }
  ```
- Validation Rules:
  1. `adminId` must be a valid UUID for a user with `role = 'admin'`, active assignment, `cases` module access, and `cases.docket.view`.
  2. `caseType` and `caseId` must resolve to an existing, qualified case.
  3. Caller must be the Team Leader of the case's `owningTeam` or a Platform Administrator with `cases.grant.manage`.
  4. `ttlHours`: Integer, minimum 1 hour, maximum 336 hours (14 days). Default 168 hours (7 days).
  5. `accessLevel` is not client-selectable; the service inserts immutable `'READ_ONLY_DOCKET'` grants.
  6. Recipient cannot be an unassigned, suspended, or revoked administrator.

---

## 15. Atomic RFI State Machine

```text
               ┌────────────────────────────────────────┐
               │                  OPEN                  │
               └───────┬────────────────────┬───────────┘
                       │                    │
            [target team ack]       [target team reject /
                       │             requesting team cancel]
                       ▼                    │
               ┌───────────────┐            │
               │ ACKNOWLEDGED  │            │
               └───────┬───────┘            │
                       │                    ▼
            [target team respond]   ┌──────────────┐
                       │            │   REJECTED   │ (Terminal)
                       ▼            ├──────────────┤
               ┌───────────────┐    │  CANCELLED   │ (Terminal)
               │   RESPONDED   │    └──────────────┘
               └───────┬───────┘
                       │
            [requesting team resolve]
                       │
                       ▼
               ┌───────────────┐
               │   RESOLVED    │ (Terminal)
               └───────────────┘
```

### Atomic Conditional State Transitions (Compare-and-Set)

Every state-changing RFI operation executes an atomic compare-and-set UPDATE in PostgreSQL based strictly on the required current state:

| Operation | Required Current State | New State | Atomic SQL Conditional Execution |
| :--- | :--- | :--- | :--- |
| **Acknowledge** | `OPEN` | `ACKNOWLEDGED` | `UPDATE case_rfis SET status = 'ACKNOWLEDGED', acknowledged_by = $userId, acknowledged_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'OPEN' RETURNING *;` |
| **Respond** | `ACKNOWLEDGED` | `RESPONDED` | `UPDATE case_rfis SET status = 'RESPONDED', response_text = $text, response_by = $userId, responded_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'ACKNOWLEDGED' RETURNING *;` |
| **Resolve** | `RESPONDED` | `RESOLVED` | `UPDATE case_rfis SET status = 'RESOLVED', resolution_notes = $notes, resolved_by = $userId, resolved_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'RESPONDED' RETURNING *;` |
| **Reject** | `OPEN` or `ACKNOWLEDGED` | `REJECTED` | `UPDATE case_rfis SET status = 'REJECTED', rejection_reason = $reason, rejected_by = $userId, rejected_at = NOW(), updated_at = NOW() WHERE id = $id AND status IN ('OPEN', 'ACKNOWLEDGED') RETURNING *;` |
| **Cancel** | `OPEN` or `ACKNOWLEDGED` | `CANCELLED` | `UPDATE case_rfis SET status = 'CANCELLED', resolution_notes = $reason, cancelled_by = $userId, cancelled_at = NOW(), updated_at = NOW() WHERE id = $id AND status IN ('OPEN', 'ACKNOWLEDGED') RETURNING *;` |

If `rowCount === 0`, queries current status: returns HTTP 409 `RFI_TERMINAL_STATE` if in `('RESOLVED', 'REJECTED', 'CANCELLED')`, else HTTP 409 `RFI_TRANSITION_CONFLICT`.
Concurrent requests: first valid transition succeeds (200); competing stale request fails HTTP 409 with zero duplicate audit events.

---

## 16. Platform Administrator Content Boundaries

| Capability | Allowed for Platform Administrator? | Enforcement Mechanism |
| :--- | :--- | :--- |
| **RFI Metadata Listing** | YES | Read-only case-scoped listing in `GET /api/admin/cases/:caseType/:caseId/rfis` |
| **RFI Full-Content Inspection** | YES | Read-only governance oversight in `GET /api/admin/rfis/:id` |
| **RFI Attachment Download** | **PROHIBITED** | Denied by `CollaborationService.assertRfiParticipant` and verified by assertion ADV-12 (HTTP 403 `PERMISSION_DENIED`); Platform Governance has read-only RFI metadata and text oversight only |
| **Case Docket Inspection** | YES | Read-only governance oversight projection |
| **Grant Revocation** | YES | Governed by `cases.grant.manage` and the Platform Administrator service boundary |
| **Escrow Release / Refund** | **PROHIBITED BY EXISTING GOVERNANCE** | Existing Job 2.7.1 authorization regression denies Platform Governance outside its permitted operational scope |
| **Dispute Resolution** | **PROHIBITED BY EXISTING GOVERNANCE** | Existing Job 2.7.1 authorization regression denies Platform Governance outside its permitted operational scope |
| **Order Status Mutation** | **PROHIBITED BY EXISTING GOVERNANCE** | Existing operational module authorization remains separate from Job 2.8 and is not granted by `cases.*` |
| **Shipment Dispatch** | **NOT A JOB 2.8 OPERATION** | No collaboration route grants shipment-dispatch authority |
| **Merchant Approval / Suspension** | **PROHIBITED BY EXISTING GOVERNANCE** | Existing operational module authorization remains separate from Job 2.8 and is not granted by `cases.*` |

---

## 17. Audit Integration

Grant mutations and RFI mutations write to PostgreSQL `audit_trail`. The service also emits a security warning for denied docket access when a caller is not an owner, grant holder, or Platform Administrator. A successful docket read is not currently persisted as a `CASE_DOCKET_VIEWED` audit row.

```text
RFI_CREATED
RFI_ACKNOWLEDGED
RFI_RESPONDED
RFI_RESOLVED
RFI_REJECTED
RFI_CANCELLED
CASE_ACCESS_GRANTED
CASE_ACCESS_REVOKED
CASE_ACCESS_SUPERSEDED
```

Captured attributes: `actorId`, `team`, `functionalRole`, `action`, `caseType`, `caseId`, `rfiId`, `targetTeam`, `requestingTeam`, `grantId`, `previousState`, `newState`, `timestamp`, `ipAddress`, `userAgent`.

---

## 18. Server-Side Input Limits

- `subject`: 5–120 characters, trimmed.
- `question`: 10–2000 characters, trimmed.
- `response_text`: 1–4000 characters, trimmed.
- `resolution_notes`: required and non-empty on resolve, maximum 2000 characters.
- `rejection_reason` and cancellation reason: required and non-empty, maximum 2000 characters.
- `priority`: `'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'`, default `'MEDIUM'`.
- `dueHours`: integer from 24 to 336 hours; the service persists the derived `due_at` timestamp.
- `attachments`: maximum 5 attachments per RFI total across all phases, maximum 10 MB (10,485,760 bytes) per file.
- Allowed MIME types: `application/pdf`, `image/png`, `image/jpeg`, `image/webp` (validated via magic bytes inspection, discarding spoofed client headers).

---

## 19. PostgreSQL Migration Design

File: `scripts/migrations/20260921_job28_collaboration.sql` (also represented in the canonical root `schema.sql`):

```sql
-- 1. Case RFIs Table
CREATE TABLE IF NOT EXISTS case_rfis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION', 'HANDOVER_FAILURE'
  )),
  case_id TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requesting_team TEXT NOT NULL CHECK (requesting_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION', 'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW'
  )),
  target_team TEXT NOT NULL CHECK (target_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION', 'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW'
  )),
  subject TEXT NOT NULL,
  question TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN (
    'OPEN', 'ACKNOWLEDGED', 'RESPONDED', 'RESOLVED', 'REJECTED', 'CANCELLED'
  )),
  acknowledged_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at TIMESTAMPTZ,
  response_text TEXT,
  response_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  responded_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  rejection_reason TEXT,
  rejected_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  rejected_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT case_rfis_different_teams CHECK (requesting_team <> target_team)
);

CREATE INDEX IF NOT EXISTS idx_case_rfis_case ON case_rfis (case_type, case_id);
CREATE INDEX IF NOT EXISTS idx_case_rfis_requesting_team ON case_rfis (requesting_team, status);
CREATE INDEX IF NOT EXISTS idx_case_rfis_target_team ON case_rfis (target_team, status);
CREATE INDEX IF NOT EXISTS idx_case_rfis_created_by ON case_rfis (created_by, created_at DESC);

-- 2. Case RFI Attachments Table (Option A)
CREATE TABLE IF NOT EXISTS case_rfi_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rfi_id UUID NOT NULL REFERENCES case_rfis(id) ON DELETE RESTRICT,
  uploaded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploader_team TEXT NOT NULL CHECK (uploader_team IN (
    'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION', 'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
  )),
  phase TEXT NOT NULL CHECK (phase IN ('REQUEST', 'RESPONSE')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  storage_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_rfi_attachments_rfi ON case_rfi_attachments (rfi_id, phase);

-- 3. Case Access Grants Table
CREATE TABLE IF NOT EXISTS case_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type TEXT NOT NULL CHECK (case_type IN (
    'ORDER_EXCEPTION', 'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION', 'HANDOVER_FAILURE'
  )),
  case_id TEXT NOT NULL,
  admin_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  granted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  access_level TEXT NOT NULL DEFAULT 'READ_ONLY_DOCKET' CHECK (access_level = 'READ_ONLY_DOCKET'),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  revocation_reason VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT case_access_grants_valid_window CHECK (expires_at > created_at),
  CONSTRAINT chk_revocation_fields_consistent CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_case_access_grants_lookup 
  ON case_access_grants (admin_id, case_type, case_id, expires_at)
  WHERE revoked_at IS NULL;

-- Immutable partial unique index on unrevoked grants
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unrevoked_grant_per_admin_case 
  ON case_access_grants (admin_id, case_type, case_id) 
  WHERE revoked_at IS NULL;
```

---

## 20. Electron IPC & UI Integration

Job 2.8 implements **exactly 18 typed IPC channels**, verified by `admin_electron/tests/collaboration.test.ts` (6/6 PASS). Every channel is defined in `admin_electron/shared/ipc-contracts.ts`, registered in `admin_electron/main/ipcHandlers.ts`, and exposed via `admin_electron/preload/index.ts`:

| # | IPC Channel Constant | Channel String Identifier | Zod Validation Schema | Preload API Method | Main Handler Action |
|---|---|---|---|---|---|
| 1 | `COLLABORATION_GET_CASE_DOCKET` | `collaboration:getCaseDocket` | `GetCaseDocketIpcSchema` | `adminApi.getCaseDocket` | Invokes `apiClient.getCaseDocket` |
| 2 | `COLLABORATION_CREATE_RFI` | `collaboration:createRfi` | `CreateRfiIpcSchema` | `adminApi.createRfi` | Invokes `apiClient.createRfi` |
| 3 | `COLLABORATION_LIST_CASE_RFIS` | `collaboration:listCaseRfis` | `ListCaseRfisIpcSchema` | `adminApi.listCaseRfis` | Invokes `apiClient.listCaseRfis` |
| 4 | `COLLABORATION_GET_RFI` | `collaboration:getRfi` | `GetRfiIpcSchema` | `adminApi.getRfi` | Invokes `apiClient.getRfi` |
| 5 | `COLLABORATION_ACKNOWLEDGE_RFI` | `collaboration:acknowledgeRfi` | `GetRfiIpcSchema` | `adminApi.acknowledgeRfi` | Invokes `apiClient.acknowledgeRfi` |
| 6 | `COLLABORATION_RESPOND_RFI` | `collaboration:respondRfi` | `RespondRfiIpcSchema` | `adminApi.respondRfi` | Invokes `apiClient.respondRfi` |
| 7 | `COLLABORATION_RESOLVE_RFI` | `collaboration:resolveRfi` | `ResolveRfiIpcSchema` | `adminApi.resolveRfi` | Invokes `apiClient.resolveRfi` |
| 8 | `COLLABORATION_REJECT_RFI` | `collaboration:rejectRfi` | `RejectRfiIpcSchema` | `adminApi.rejectRfi` | Invokes `apiClient.rejectRfi` |
| 9 | `COLLABORATION_CANCEL_RFI` | `collaboration:cancelRfi` | `CancelRfiIpcSchema` | `adminApi.cancelRfi` | Invokes `apiClient.cancelRfi` |
| 10 | `COLLABORATION_CREATE_GRANT` | `collaboration:createGrant` | `CreateGrantIpcSchema` | `adminApi.createGrant` | Invokes `apiClient.createGrant` |
| 11 | `COLLABORATION_REVOKE_GRANT` | `collaboration:revokeGrant` | `RevokeGrantIpcSchema` | `adminApi.revokeGrant` | Invokes `apiClient.revokeGrant` |
| 12 | `COLLABORATION_LIST_CASE_GRANTS` | `collaboration:listCaseGrants` | `ListCaseGrantsIpcSchema` | `adminApi.listCaseGrants` | Invokes `apiClient.listCaseGrants` |
| 13 | `COLLABORATION_DOWNLOAD_RFI_ATTACHMENT` | `collaboration:downloadRfiAttachment` | `DownloadRfiAttachmentIpcSchema` | `adminApi.downloadRfiAttachment` | Invokes `apiClient.downloadRfiAttachment` |
| 14 | `COLLABORATION_DOWNLOAD_CASE_EVIDENCE` | `collaboration:downloadCaseEvidence` | `DownloadCaseEvidenceIpcSchema` | `adminApi.downloadCaseEvidence` | Invokes `apiClient.downloadCaseEvidence` |
| 15 | `COLLABORATION_UPLOAD_RFI_REQUEST_ATTACHMENT` | `collaboration:uploadRfiRequestAttachment` | `UploadRfiAttachmentIpcSchema` | `adminApi.uploadRfiRequestAttachment` | Invokes `apiClient.uploadRfiRequestAttachment` |
| 16 | `COLLABORATION_UPLOAD_RFI_RESPONSE_ATTACHMENT` | `collaboration:uploadRfiResponseAttachment` | `UploadRfiAttachmentIpcSchema` | `adminApi.uploadRfiResponseAttachment` | Invokes `apiClient.uploadRfiResponseAttachment` |
| 17 | `COLLABORATION_DOWNLOAD_COURIER_LABEL` | `collaboration:downloadCourierLabel` | `DownloadCaseDocumentIpcSchema` | `adminApi.downloadCourierLabel` | Invokes `apiClient.downloadCourierLabel` |
| 18 | `COLLABORATION_DOWNLOAD_DELIVERY_PROOF` | `collaboration:downloadDeliveryProof` | `DownloadCaseDocumentIpcSchema` | `adminApi.downloadDeliveryProof` | Invokes `apiClient.downloadDeliveryProof` |

The channels are registered in `admin_electron/main/ipcHandlers.ts`, validated with Zod before the main-process API client, and exposed through typed methods in `admin_electron/preload/index.ts`. Upload requests intentionally contain no `phase`; the request or response endpoint supplies that phase. Binary downloads return main-process results and do not expose storage keys or signed URLs.

The implemented UI surface is `CollaborationView.tsx`, mounted from the `cases` navigation module in `AdminShell.tsx`. It presents case references, read-only docket output, RFI creation/list/detail, and governed lifecycle actions according to the assignment's effective permissions. The repository does not contain the separately named `CaseDocketModal.tsx` or direct Orders/Disputes docket launchers described in the earlier draft.

---

## 21. Automated Verification Matrix (46 Assertions)

The executable verifier `scripts/verify-job28-collaboration.cjs` contains exactly 46 assertions: 6 schema checks, 16 P0 service/database checks, and 24 advanced contract and security checks. The recorded result is **PASS — 46/46**. The verifier covers the actual implementation, including qualified case resolution, ownership/grant/governance docket access, participant-scoped RFIs, lifecycle transitions, private attachment validation and cleanup, audit persistence, migration rerun, route/middleware inventory, and public-document fallback denial. It does not prove hosted provider behavior.

---

## 22. Manual Representative-Account Verification Protocol

No separate Job 2.8 manual representative-account protocol was executed in this correction pass. Its hosted/provider and interactive-desktop evidence status remains **NOT VERIFIED**.

---

## 23. Completion Verification Boundary — Not Final Closure

This architecture reconciliation does not close Job 2.8. Local implementation evidence is PASS for the disposable 46-assertion verifier, the 6-assertion Electron contract suite, the full Electron suite (18 files / 214 tests), the Job 2.7.1 authorization regression (75/75), syntax checks, and `git diff --check`. Final completion verification still needs to record the required packaging/static-governance/manual checks and preserve separate **NOT VERIFIED** boundaries for hosted deployment, private object-storage acceptance, email, hosted Redis durability, and external providers. The Python/Tkinter Admin application remains untouched.
