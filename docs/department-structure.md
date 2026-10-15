# TrustNest Department Structure

> **Document Version:** 1.1.0  
> **Created:** 2026-07-21  
> **Updated:** 2026-10-15 (Fulfillment & Logistics retirement)
> **Status:** Historical Reference / Deprecated — Superseded by Model A Unified Admin Architecture  
> **Important Notice:** As of Model A migration, administrative permissions and access boundaries are no longer department-scoped. All authenticated administrators (`users.role = 'admin'`) possess unified platform authority. Department structures documented herein represent historical context and cosmetic taxonomy only.  
> **Companion Documents:** `PROJECT_OVERVIEW.md` §3.3, `admin-system.md`

> **Current-state correction (2026-10-15):** The active Model A administrative teams are Trust & Safety and Resolution, Marketplace & Catalog, Store Hub & Account Operations, Finance & Escrow, and Platform Governance. `FULFILLMENT_AND_LOGISTICS` is retired from current source policy and schema. Sellers initiate order delivery from Seller Orders and manage worker assignment there. The department registry and organization chart below are retained only as historical taxonomy; they do not define current teams, permissions, or product modules.

---

## 1. Overview

TrustNest internal operations are organized into **eight departments**. Every admin account belongs to exactly one department and carries one **admin role** that defines fine-grained permissions (escrow actions, invite creation, verification, etc.).

Departments determine:

- Which **desktop app tabs** an admin sees
- Which **user populations** they primarily manage (buyers vs sellers)
- Which **operational dashboards** surface in the admin client

Admin roles determine:

- Which **API actions** are permitted (e.g., force-release escrow, create invites)
- Cross-cutting capabilities independent of department dashboards

---

## 2. Department Registry

Canonical values are stored in `ADMIN_DEPARTMENT_VALUES` (`server.cjs`) and mirrored in the desktop app (`ADMIN_DEPARTMENT_LABELS` in `admin_app.py`).

| Code | Display label |
|---|---|
| `PRODUCT_AND_CATEGORY_MANAGEMENT` | Product & Category Management |
| `SELLER_MANAGEMENT_AND_VENDOR_RELATIONS` | Seller Management & Vendor Relations |
| `BUYER_SUPPORT_AND_CUSTOMER_SERVICE` | Buyer Support & Customer Service |
| `TECHNOLOGY_AND_DEVELOPMENT` | Technology & Development |
| `PAYMENTS_AND_FINANCE` | Payments & Finance |
| `LOGISTICS_AND_FULFILLMENT` | Logistics & Fulfillment |
| `MARKETING_AND_GROWTH` | Marketing & Growth |
| `LEGAL_AND_COMPLIANCE` | Legal & Compliance |

---

## 3. Organizational Model

```mermaid
graph TB
    subgraph Leadership["Platform Governance"]
        IT["Technology & Development\n(ACCESS_CONTROL_ADMIN)"]
    end

    subgraph MarketplaceOps["Marketplace Operations"]
        PCM["Product & Category\nManagement"]
        SMVR["Seller Management &\nVendor Relations"]
        BSCS["Buyer Support &\nCustomer Service"]
        LAF["Logistics &\nFulfillment"]
    end

    subgraph FinancialLegal["Financial & Compliance"]
        PAF["Payments &\nFinance"]
        LAC["Legal &\nCompliance"]
    end

    subgraph Growth["Growth"]
        MAG["Marketing &\nGrowth"]
    end

    IT -->|"Creates admin invites\nManages access control"| MarketplaceOps
    IT --> FinancialLegal
    IT --> Growth

    BSCS <-->|"Disputes, refunds"| PAF
    BSCS <-->|"Returns, delivery issues"| LAF
    SMVR <-->|"Seller verification"| PCM
    LAC <-->|"Policy, escalations"| BSCS
    MAG -->|"Acquisition campaigns"| SMVR
```

---

## 4. Admin Role Registry

Roles are stored in `ADMIN_ROLE_VALUES` and assigned at invite/registration time.

| Role code | Purpose (summary) |
|---|---|
| `ACCESS_CONTROL_ADMIN` | Admin team management, invite/code generation, full platform dashboard |
| `PAYMENT_SETTLEMENT_OFFICER` | Payment/settlement operations, refunds, adjustments |
| `ESCROW_RELEASE_OFFICER` | Escrow release and freeze operations |
| `DISPUTE_RESOLUTION_SPECIALIST` | Dispute review and resolution; escrow refund/freeze tied to disputes |
| `TRUST_AND_SAFETY_ANALYST` | Platform safety monitoring; escrow freeze |
| `SELLER_VERIFICATION_SPECIALIST` | Seller onboarding verification approve/reject |
| `CUSTOMER_SUPPORT_SPECIALIST` | Buyer support ticket handling |
| `COMPLIANCE_AUDITOR` | Compliance auditing; refund/adjustment and report access |
| `AUDIT_VIEWER` | Read-only audit trail access |

**Important:** Department and role are **orthogonal**. An invite specifies both; registration validates that the employee selects matching values.

---

## 5. Typical Department ↔ Role Pairings

These pairings reflect intended staffing — they are not hard-coded exclusivity rules in the database.

| Department | Common roles |
|---|---|
| Technology & Development | `ACCESS_CONTROL_ADMIN`, `AUDIT_VIEWER` |
| Payments & Finance | `PAYMENT_SETTLEMENT_OFFICER`, `ESCROW_RELEASE_OFFICER`, `COMPLIANCE_AUDITOR` |
| Buyer Support & Customer Service | `CUSTOMER_SUPPORT_SPECIALIST`, `DISPUTE_RESOLUTION_SPECIALIST` |
| Seller Management & Vendor Relations | `SELLER_VERIFICATION_SPECIALIST`, `DISPUTE_RESOLUTION_SPECIALIST` |
| Legal & Compliance | `COMPLIANCE_AUDITOR`, `TRUST_AND_SAFETY_ANALYST`, `DISPUTE_RESOLUTION_SPECIALIST` |
| Logistics & Fulfillment | `CUSTOMER_SUPPORT_SPECIALIST` (operational), `AUDIT_VIEWER` |
| Product & Category Management | `AUDIT_VIEWER`, `TRUST_AND_SAFETY_ANALYST` |
| Marketing & Growth | `AUDIT_VIEWER` |

---

## 6. Access Control Hierarchy

### 6.1 Invite Creation Authority

Only admins with:

- Department = `TECHNOLOGY_AND_DEVELOPMENT`
- Role = `ACCESS_CONTROL_ADMIN`

…can create admin invites and access codes (`canGenerateAdminInvites` in `server.cjs`).

### 6.2 IT Bootstrap (Cold Start)

When no admin team exists yet:

1. IT unlocks the desktop **IT panel** with `IT_MASTER_PASSWORD`
2. IT generates department-bound access codes and employee IDs
3. First employees register via **Register Admin (Invite)**
4. Technology & Development access-control admins take over ongoing invite management

### 6.3 Full Platform Dashboard

Desktop users with `TECHNOLOGY_AND_DEVELOPMENT` + `ACCESS_CONTROL_ADMIN` see the **Platform Dashboard** and all shared tabs (Orders, Disputes, Users, Admin Team). All other department members see a scoped subset.

---

## 7. Department Normalization

Both backend (`normalizeAdminDepartment` in `authHelpers.cjs`) and the desktop app accept legacy synonyms:

| Input alias | Normalized to |
|---|---|
| `IT`, `INFORMATION_TECHNOLOGY` | `TECHNOLOGY_AND_DEVELOPMENT` |
| `FINANCE`, `PAYMENTS` | `PAYMENTS_AND_FINANCE` |
| `SUPPORT`, `CUSTOMER_SERVICE`, `DISPUTE`, `DISPUTES` | `BUYER_SUPPORT_AND_CUSTOMER_SERVICE` |
| `COMPLIANCE`, `RISK_AND_COMPLIANCE` | `LEGAL_AND_COMPLIANCE` |

Invite validation always compares normalized values.

---

## 8. Data Model

Admin department and role persist on the `users` table:

| Column | Description |
|---|---|
| `admin_department` | One of `ADMIN_DEPARTMENT_VALUES` |
| `admin_role` | One of `ADMIN_ROLE_VALUES` |
| `admin_employee_id` | Internal employee identifier (6 digits when IT-generated) |

Invites and access codes store intended department/role in `admin_invites.invite_department` / `admin_codes.code_department` and matching role columns.

---

## 9. Web Portal Overlap

Department structure applies primarily to the **desktop admin client**. The React SPA additionally exposes:

- `/admin/escrow` — finance/escrow operations (role-gated)
- `/admin/disputes` — dispute center (admin role required)

Web admin pages use the same JWT `admin_role` for RBAC, not department-scoped UI filtering.

---

*Update this document when departments are added, renamed, or when invite/access-control rules change.*
