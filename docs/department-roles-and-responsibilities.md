# TrustNest Department Roles & Responsibilities

> **Document Version:** 1.1.0  
> **Created:** 2026-07-21  
> **Updated:** 2026-09-07 (Model A Unified Admin Architecture)  
> **Status:** Historical Reference / Deprecated — Superseded by Model A Unified Admin Architecture  
> **Important Notice:** As of Model A migration, specialized administrative roles (`ACCESS_CONTROL_ADMIN`, `PAYMENT_SETTLEMENT_OFFICER`, `ESCROW_RELEASE_OFFICER`, `DISPUTE_RESOLUTION_SPECIALIST`, `TRUST_AND_SAFETY_ANALYST`, `SELLER_VERIFICATION_SPECIALIST`, `CUSTOMER_SUPPORT_SPECIALIST`, `COMPLIANCE_AUDITOR`, `AUDIT_VIEWER`) are deprecated and consolidated into the single unified `ADMIN` role. All authorization checks are now anchored solely to `users.role = 'admin'`.  
> **Companion Documents:** `PROJECT_OVERVIEW.md` §3.3, `admin-system.md`

---

## 1. How to Read This Document

Each department section includes:

- **Mission** — why the department exists
- **Core responsibilities** — day-to-day operational duties
- **Desktop app access** — tabs and dashboards available
- **Typical admin roles** — roles commonly assigned to this department
- **Key API / tooling** — backend endpoints and surfaces used
- **Cross-department coordination** — upstream/downstream handoffs

Objective detail for department dashboards is defined in `DEPARTMENT_PROFILES` inside `admin_system/admin_app.py` and summarized here.

---

## 2. Technology & Development

### Mission

Own platform access control, admin onboarding infrastructure, and coordination with engineering on incidents and system changes.

### Core Responsibilities

- Bootstrap admin access via IT panel (access codes, employee IDs)
- Create and revoke admin invites for all departments
- Maintain full platform visibility (orders, disputes, users, metrics)
- Coordinate engineering response for production issues
- Enforce admin email domain policy (`ADMIN_COMPANY_EMAIL_DOMAIN`)

### Desktop App Access

| Access | Detail |
|---|---|
| Full platform control | Requires `ACCESS_CONTROL_ADMIN` role |
| Tabs | Platform Dashboard, Orders, Disputes, Users, Admin Team |
| IT panel | Available from login screen before admin session |

### Typical Admin Roles

- `ACCESS_CONTROL_ADMIN` — primary staffing
- `AUDIT_VIEWER` — read-only platform audit

### Key Tooling

- `/admin/team/invites`, `/admin/team/generate-code`, `/admin/team/members`
- `/admin/it/unlock`
- `/admin/overview`

### Cross-Department Coordination

- **To all departments:** Provisions accounts and roles
- **From all departments:** Receives escalation for access changes and production incidents

---

## 3. Product & Category Management

### Mission

Maintain accurate, trustworthy product catalog data and category navigation so buyers can discover home essentials and tools with confidence.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Define categories | Review broad categories and subcategories; identify overloaded or empty categories; recommend path improvements |
| Standardize listings | Verify title, description, price, images, stock, seller info, category, condition; flag incomplete entries |
| Monitor duplicates / misleading listings | Review similar titles/images; mark for review; hide when trust is at risk; escalate fraud |
| Optimize discovery | Improve filters (category, price, brand, condition), keywords, and metadata |
| Generate reports | Category health summaries; incomplete listings; duplicate candidates; dispute escalations |

### Desktop App Access

| Tab | Scope |
|---|---|
| Product & Category dashboard | Category summary, product review queue |
| Users (sellers) | Seller-scoped user list |

### Typical Admin Roles

- `TRUST_AND_SAFETY_ANALYST` — misleading/fraudulent listing review
- `AUDIT_VIEWER` — read-only catalog audit

### Key Tooling

- `/admin/product-category/summary`
- `/admin/product-category/products`
- `PATCH /admin/product-category/products/:id/review`

### Cross-Department Coordination

- **From Seller Management:** Seller quality and compliance signals
- **To Buyer Support / Legal:** Escalate misleading or fraudulent listings
- **To Marketing:** Category demand insights for campaigns

---

## 4. Seller Management & Vendor Relations

### Mission

Ensure sellers are legitimate, supported, and compliant — maintaining trust between buyers and the seller ecosystem.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Onboarding verification | Review seller type, documents, account status; approve `can_sell` |
| Training & guidelines | Reinforce listing quality, pricing fairness, compliant practices |
| Dispute handling | Mediate buyer-seller conflicts; document resolution notes |
| Performance monitoring | Track verification status, ratings, policy compliance; issue warnings |
| Relationship building | Support seller success and marketplace integrity |

### Desktop App Access

| Tab | Scope |
|---|---|
| Seller Management dashboard | Onboarding queue, performance tree, seller actions |
| Users (sellers) | Verification toggles, seller approval |
| Disputes | Seller-related dispute mediation |

### Typical Admin Roles

- `SELLER_VERIFICATION_SPECIALIST` — onboarding approve/reject
- `DISPUTE_RESOLUTION_SPECIALIST` — seller-side dispute mediation

### Key Tooling

- `/admin/users`, `/admin/sellers/:id/approval`
- `/admin/sellers/:id/actions`
- `/admin/disputes`

### Cross-Department Coordination

- **From Product & Category:** Listing quality feedback
- **To Buyer Support:** Hand off buyer complaints involving seller behavior
- **To Legal & Compliance:** Escalate fraud or repeated policy violations
- **To Payments & Finance:** Seller payout readiness context

---

## 5. Buyer Support & Customer Service

### Mission

Support buyers with clear answers, fair complaint handling, return/refund coordination, and empathetic communication.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Inquiry handling | Review buyer questions from disputes, messages, feedback, email; check order/payment context |
| Returns & refunds | Verify eligibility, condition, evidence; coordinate seller approval; confirm before escrow refund |
| Complaint resolution | Collect photos, receipts, tracking; mediate communication; record outcomes |
| Trust building | Acknowledge frustration; proactive updates; goodwill gestures when appropriate |
| Feedback collection | Review support patterns; share insights with Product and Seller teams |

### Desktop App Access

| Tab | Scope |
|---|---|
| Buyer Support dashboard | Cases, inquiries, returns, feedback trees |
| Orders | Status visibility and updates |
| Disputes | Buyer-initiated dispute handling |
| Users (buyers) | Buyer account review |

### Typical Admin Roles

- `CUSTOMER_SUPPORT_SPECIALIST` — primary ticket handling
- `DISPUTE_RESOLUTION_SPECIALIST` — dispute workflow ownership

### Key Tooling

- `/admin/buyer-support/summary`
- `/admin/orders`, `/admin/disputes`
- `/admin/users` (buyer scope)

### Cross-Department Coordination

- **To Payments & Finance:** Refund execution and escrow exceptions
- **To Logistics & Fulfillment:** Delivery and tracking issues
- **To Seller Management:** Seller behavior and return approvals
- **To Legal & Compliance:** Escalated or high-value cases

---

## 6. Payments & Finance

### Mission

Monitor escrow health, seller payout readiness, payment exceptions, and financial reporting — without replacing Stripe as the payment processor.

### Core Responsibilities

- Track escrow-held, released, refunded, and disputed fund volumes
- Review payment exception queues (failed intents, mismatched states)
- Coordinate manual and admin-override escrow releases
- Process full and partial refunds with ledger documentation
- Issue CREDIT/DEBIT adjustments with documented reasons
- Generate monthly financial reports for management

### Desktop App Access

| Tab | Scope |
|---|---|
| Payments & Finance dashboard | Escrow queue, payout readiness, risk tree, reports |
| Orders | Financial context on order rows |
| Disputes | Disputed-funds visibility |
| Users | Buyer and seller financial account context |

### Typical Admin Roles

| Role | Escrow permissions |
|---|---|
| `PAYMENT_SETTLEMENT_OFFICER` | Force-release, refund, partial-refund, adjust |
| `ESCROW_RELEASE_OFFICER` | Force-release, freeze |
| `COMPLIANCE_AUDITOR` | Refund, partial-refund, adjust, all reports |
| `DISPUTE_RESOLUTION_SPECIALIST` | Refund, partial-refund, freeze (dispute-tied) |

### Key Tooling

- Desktop: `/admin/payments-finance/summary`
- Web: **Admin Escrow Center** (`/admin/escrow`) — ledger, settlements, monitoring, audit trail
- API: `/api/admin/escrow/release`, `/refund`, `/partial-refund`, `/freeze`, `/adjustment`
- Reports: `/api/admin/reports/escrow`

### Cross-Department Coordination

- **From Buyer Support / Disputes:** Refund authorization requests
- **From Seller Management:** Payout and settlement inquiries
- **To Legal & Compliance:** High-value or policy-sensitive financial decisions

---

## 7. Logistics & Fulfillment

### Mission

Ensure orders move from seller confirmation through courier dispatch to delivery confirmation with minimal exceptions.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Fulfillment coordination | Track active shipments, courier assignments, tracking IDs, labels |
| Inventory alignment | Monitor low-stock alerts; flag shortages before processing |
| Exception management | Handle manual orders, rerouting, delivery failures; escalate to support/disputes |

### Desktop App Access

| Tab | Scope |
|---|---|
| Logistics dashboard | Active shipments, exception queue |
| Orders | Status updates, logistics actions |
| Disputes | Delivery-related disputes |
| Users | Buyer and seller contact context |

### Typical Admin Roles

- Operational staff with order update permissions
- `CUSTOMER_SUPPORT_SPECIALIST` for delivery inquiries

### Key Tooling

- `/admin/logistics/summary`
- `POST /admin/orders/:id/logistics` — assign courier, tracking, labels
- Buyer tracking map: `/api/orders/:id/tracking-map`

### Cross-Department Coordination

- **To Buyer Support:** Delivery delays and failed deliveries
- **From Seller Management:** Seller fulfillment performance
- **To Payments & Finance:** Delivery confirmation triggers escrow release eligibility

---

## 8. Marketing & Growth

### Mission

Drive buyer and seller acquisition through campaigns, promotions, content, and analytics while strengthening TrustNest brand trust.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Advertising campaigns | Plan, launch, and optimize social, SEO, and email campaigns |
| Promotions & loyalty | Seasonal discounts, codes, bundles, referral programs |
| Acquisition | Seller recruitment and buyer welcome incentives |
| Brand awareness | Content marketing, community engagement, verified-seller highlights |
| Analytics | Monthly growth reports; category and retention trends |

### Desktop App Access

| Tab | Scope |
|---|---|
| Marketing dashboard | Campaign tracking, growth reports |
| Users | Buyer and seller population review |

### Typical Admin Roles

- `AUDIT_VIEWER` — campaign performance read access
- Growth staff (no dedicated marketing role code — uses department scoping)

### Key Tooling

- Marketing dashboard in desktop app (campaign/report views)
- Seller analytics: `/api/seller/analytics`
- Platform metrics: `/admin/overview`

### Cross-Department Coordination

- **To Product & Category:** Demand-driven category growth
- **To Seller Management:** Seller recruitment campaigns
- **To Finance:** Promotion redemption and revenue impact

---

## 9. Legal & Compliance

### Mission

Protect TrustNest through enforceable agreements, privacy safeguards, consumer protection compliance, and dispute oversight.

### Core Responsibilities

| Objective area | Actions |
|---|---|
| Agreements | Terms of service, seller agreements, escrow/dispute clauses |
| Consumer protection | Refund/warranty/return policy compliance; audit misleading listings |
| Data privacy | Access controls on sensitive data; security audits |
| Dispute oversight | Review escalated disputes; legal justification for outcomes |
| Risk monitoring | Compliance register; regulatory change tracking |

### Desktop App Access

| Tab | Scope |
|---|---|
| Legal & Compliance dashboard | Compliance queue, risk register views |
| Disputes | Escalated case review |
| Users | Buyer and seller policy enforcement context |

### Typical Admin Roles

- `COMPLIANCE_AUDITOR` — audit, refund/adjust authority, reports
- `TRUST_AND_SAFETY_ANALYST` — safety monitoring, escrow freeze
- `DISPUTE_RESOLUTION_SPECIALIST` — complex case resolution

### Key Tooling

- `/admin/disputes`
- Admin Escrow Center — audit trail tab
- `/api/admin/reports/escrow`

### Cross-Department Coordination

- **From Buyer Support:** Escalated consumer complaints
- **From Seller Management:** Policy violation cases
- **To Payments & Finance:** Legally mandated refunds or holds

---

## 10. Admin Role Permission Matrix (Escrow & Team)

Fine-grained permissions enforced by `requireAdminRoles` on the backend:

| Action | Permitted roles |
|---|---|
| Create admin invites / codes | `ACCESS_CONTROL_ADMIN` (Technology & Development dept only) |
| Force-release escrow | `ACCESS_CONTROL_ADMIN`, `PAYMENT_SETTLEMENT_OFFICER`, `ESCROW_RELEASE_OFFICER` |
| Full / partial refund | `ACCESS_CONTROL_ADMIN`, `PAYMENT_SETTLEMENT_OFFICER`, `DISPUTE_RESOLUTION_SPECIALIST`, `COMPLIANCE_AUDITOR` |
| Freeze escrow | `ACCESS_CONTROL_ADMIN`, `ESCROW_RELEASE_OFFICER`, `DISPUTE_RESOLUTION_SPECIALIST`, `TRUST_AND_SAFETY_ANALYST`, `COMPLIANCE_AUDITOR` |
| Escrow adjustment | `ACCESS_CONTROL_ADMIN`, `PAYMENT_SETTLEMENT_OFFICER`, `COMPLIANCE_AUDITOR` |
| Seller verification | `SELLER_VERIFICATION_SPECIALIST`, `ACCESS_CONTROL_ADMIN`, `TRUST_AND_SAFETY_ANALYST` |
| View audit trail | All admin roles; `AUDIT_VIEWER` is read-only by design |

---

## 11. Escalation Paths

```mermaid
flowchart TD
    BUYER["Buyer Issue"] --> CS["Buyer Support"]
    CS -->|"Payment"| FIN["Payments & Finance"]
    CS -->|"Delivery"| LOG["Logistics & Fulfillment"]
    CS -->|"Seller behavior"| SM["Seller Management"]
    CS -->|"Policy / legal"| LEG["Legal & Compliance"]
    CS -->|"Listing quality"| PCM["Product & Category"]
    FIN -->|"Complex case"| LEG
    SM -->|"Fraud"| LEG
    LEG -->|"System access"| IT["Technology & Development"]
```

---

*Update this document when department objectives, tab visibility, or admin role permissions change.*
