# TrustNest Business Model & Operational Flow

> **Document Version:** 1.0.0  
> **Created:** 2026-07-21  
> **Status:** Source of Truth — Business Architecture  
> **Companion Documents:** `production-workflow.md`, `department-roles-and-responsibilities.md`, `PROJECT_OVERVIEW.md` §1–4

---

## 1. Business Model Summary

**TrustNest** is an escrow-protected **business-to-consumer (B2C) marketplace** for home essentials and tools, focused on the **Philippine market**.

| Dimension | Model |
|---|---|
| Value proposition | Trust through escrow — buyers pay upfront; funds release only after delivery confirmation |
| Seller type | **Business sellers only** (`seller_type = 'business'`) — verified through 5-step onboarding |
| Buyer type | Registered buyers (email/password or Google OAuth) |
| Revenue | **Escrow fees** charged per product listing (`escrow_fee` on products); gross marketplace volume tracked in financial reports |
| Payment rail | Stripe (payment intents, webhooks, refunds) |
| Currency | Sellers list in local currency; buyers see converted prices (PHP primary) |
| Trust layer | Seller verification, QR delivery handover, dispute center, audit trail |
| Marketplace boundary | Curated catalog commerce through approved local businesses only |

TrustNest earns by facilitating secure transactions — not by holding inventory. The platform is a **marketplace operator**, not a retailer.

---

## 2. Stakeholder Model

```mermaid
graph TB
    subgraph External["Market Participants"]
        B["Buyers\nBrowse, purchase, dispute"]
        S["Business Sellers\nList, fulfill, get paid"]
    end

    subgraph TrustNest["TrustNest Platform"]
        EP["Escrow Engine\nHold → Release / Refund"]
        AD["Admin Organization\n8 departments"]
        CB["Kiana Chatbot\nSelf-service support"]
    end

    subgraph Partners["Infrastructure Partners"]
        ST["Stripe"]
        NE["Neon Postgres"]
        S3["AWS S3"]
    end

    B <-->|"Orders, messages"| S
    B --> EP
    S --> EP
    AD --> EP
    B --> CB
    EP --> ST
    TrustNest --> NE
    TrustNest --> S3
```

---

## 3. Revenue & Financial Flow

### 3.1 Transaction Money Flow

```mermaid
sequenceDiagram
    participant Buyer
    participant Stripe
    participant TrustNest as TrustNest Escrow
    participant Seller

    Buyer->>Stripe: Pay order total (+ escrow fee)
    Stripe->>TrustNest: Payment confirmed (webhook)
    TrustNest->>TrustNest: Record PAYMENT_HELD in escrow ledger
    Note over TrustNest: Funds held in seller wallet held_balance

    alt Normal completion
        Buyer->>TrustNest: Confirm receipt / QR handover
        TrustNest->>TrustNest: RELEASE → seller released_balance
    else Auto-release (72h after delivery)
        TrustNest->>TrustNest: AUTO release job
    else Dispute
        Buyer->>TrustNest: Open dispute
        TrustNest->>TrustNest: FROZEN — block release
        TrustNest->>Buyer: REFUND (if buyer wins)
        TrustNest->>Seller: RELEASE (if seller wins)
    end
```

### 3.2 Platform Revenue Components

| Component | Description |
|---|---|
| Escrow fee | Per-product fee field captured at checkout; part of order total |
| Marketplace volume | Gross transaction value tracked in admin/seller financial reports |
| Future levers | Premium seller tools, promoted listings, subscription tiers (not yet implemented) |

### 3.3 Seller Wallet Model

Each business seller maintains a wallet with four balances:

| Balance | Meaning |
|---|---|
| `held_balance` | Funds in escrow awaiting release |
| `released_balance` | Funds released to seller (available for payout) |
| `refunded_balance` | Funds returned to buyers |
| `available_balance` | Net available after movements |

Every mutation creates an immutable **escrow ledger** entry and **audit trail** record.

---

## 4. Operational Flow — Buyer Journey

| Step | User action | System behavior | Supporting dept |
|---|---|---|---|
| 1 | Register / Google sign-in | JWT session; buyer portal access | Technology & Development |
| 2 | Browse `/products` | Catalog search, FX conversion, category filters | Product & Category Management |
| 3 | Add to cart → `/checkout` | Address, payment method selection | — |
| 4 | Pay via Stripe | `PAYMENT_HELD`; escrow badge on order | Payments & Finance |
| 5 | Track order `/orders` | Socket.IO status updates; GPS map | Logistics & Fulfillment |
| 6 | Confirm receipt / scan QR | `COMPLETED`; escrow release triggered | Payments & Finance |
| 7 | (Optional) Open dispute | Escrow frozen; dispute workflow starts | Buyer Support |
| 8 | (Optional) Submit review | Product review on completed order | — |

**Buyer protection message:** "Protected by TrustNest Escrow" — funds secured until delivery confirmed.

---

## 5. Operational Flow — Seller Journey

| Step | User action | System behavior | Supporting dept |
|---|---|---|---|
| 1 | Register as business seller | Seller portal access | — |
| 2 | Complete 5-step onboarding | Qualification evaluated; documents stored | Seller Management |
| 3 | Admin verification | `seller_can_sell = true` | Seller Management |
| 4 | Create product listing | Images to S3; category assignment | Product & Category |
| 5 | Receive order notification | Real-time via Socket.IO | — |
| 6 | Confirm → ship → deliver | Status progression; tracking data | Logistics & Fulfillment |
| 7 | Escrow released | Wallet updated; settlement record | Payments & Finance |
| 8 | View analytics & escrow dashboard | Revenue, held/released balances | Payments & Finance |

---

## 6. Operational Flow — Admin Organization

### 6.1 Daily Operations Loop

```mermaid
flowchart LR
    MON["Monitor dashboards\n(dept-specific)"]
    TRI["Triage queues\norders / disputes / listings"]
    ACT["Take action\nstatus, verify, release, resolve"]
    LOG["Document notes\naudit trail"]
    ESC["Escalate cross-dept\nif needed"]

    MON --> TRI --> ACT --> LOG
    ACT --> ESC --> TRI
```

### 6.2 Admin Onboarding Flow

```mermaid
sequenceDiagram
    participant IT as IT (Technology & Development)
    participant AC as Access Control Admin
    participant Emp as New Employee
    participant API as TrustNest API

    IT->>API: Generate access code + employee ID
    AC->>API: Create admin invite (dept + role + email)
    Emp->>API: Register with invite code
    API->>Emp: JWT + scoped desktop UI
```

### 6.3 Incident & Dispute Flow

| Trigger | First responder | Resolution path |
|---|---|---|
| Buyer complaint | Buyer Support | Refund request → Finance; delivery issue → Logistics |
| Seller policy violation | Seller Management | Warning → Legal if repeated |
| Fraud / misleading listing | Product & Category or Trust & Safety | Hide listing → Legal |
| Payment stuck | Payments & Finance | Manual release or adjustment |
| Legal escalation | Legal & Compliance | Dispute resolution + escrow action |

---

## 7. Operational Flow — Platform Services

### 7.1 Real-Time Operations

| Channel | Events | Purpose |
|---|---|---|
| Socket.IO | `order:updated`, `message:received`, `typing` | Live order and messaging |
| Stripe webhooks | Payment lifecycle | Async payment confirmation |
| Background jobs | Deletion, archive, escrow auto-release | Unattended maintenance |

### 7.2 Support Channels

| Channel | Handler |
|---|---|
| Kiana chatbot (`POST /api/chatbot`) | Automated FAQ; Gemini or keyword fallback |
| Buyer-seller messaging | Direct conversation in portals |
| Admin desktop app | Internal staff operations |
| Email | `support@trustnest.com` (referenced in chatbot persona) |

### 7.3 Content & Media Operations

| Asset | Storage | Fallback |
|---|---|---|
| Product images (up to 15) | AWS S3 | Local disk |
| Message attachments | AWS S3 | Local disk |
| Dispute evidence | AWS S3 | Local disk |
| Profile avatars | AWS S3 / Google OAuth import | ui-avatars.com |

---

## 8. Trust & Safety Model

TrustNest's competitive advantage is **transaction safety**, not lowest price:

| Mechanism | Buyer benefit | Seller benefit |
|---|---|---|
| Escrow hold | Payment protected until delivery | Guaranteed payment on fulfillment |
| Verified sellers | Reduced fraud risk | Credibility badge |
| QR handover | Proof of delivery | Dispute defense |
| Dispute center | Structured resolution | Fair hearing with evidence |
| Audit trail | Accountability | Transparent fund movements |
| Auto-release (72h) | No indefinite hold | Timely payout if buyer silent |

---

## 9. Geographic & Market Focus

| Aspect | Detail |
|---|---|
| Primary market | Philippines (PHP pricing, GCash payout support in seller onboarding) |
| Categories | Home essentials and tools |
| Language | English UI; chatbot persona "Kiana" |
| Deployment | Cloud-hosted (Render + Neon) accessible nationwide |

---

## 10. Operational Metrics (Tracked in Admin)

| Metric | Source | Consumer |
|---|---|---|
| Active buyers / sellers | `/admin/overview` | Platform Dashboard |
| Open orders by status | Orders tab / dept dashboards | Logistics, Finance, Support |
| Escrow held volume | Payments & Finance dashboard | Finance |
| Open disputes | Disputes tab | Support, Legal |
| Seller verification queue | Seller Management dashboard | Seller Management |
| Category health | Product & Category dashboard | Product team |
| Monthly escrow report | `/api/admin/reports/escrow` | Finance, Compliance |

---

## 11. Strategic Constraints

| Constraint | Rationale |
|---|---|
| Business sellers only | Quality control and verification scalability |
| Curated seller catalog | Reduced fraud surface; consistent escrow model |
| Invite-only admin access | Internal operations security |
| Department-scoped UI | Least-privilege operational access |
| Immutable financial ledger | Regulatory and audit readiness |


## 12. Store Hub business payout authority

Released escrow revenue is aggregated by business_id from completed settlement
releases. The Store Hub Manager may configure the verified business bank account
or supported e-wallet and submit a payout request for an amount no greater than
the currently eligible balance. Each request reserves its amount transactionally
and records an idempotency key so retries cannot create a second reservation.

Store Hub Sellers can view revenue and payout request status only. They cannot
enter payout credentials, request a payout, release escrow, or transfer funds.
Finance & Escrow verifies the destination, approves or rejects the request, and
records the external payout reference when it is executed. Manager and Seller
interfaces show only masked destination identifiers; the Manager never releases
escrow directly.

---

*Update this document when revenue model, stakeholder flows, market focus, or operational policies change.*
