# TrustNest Production Workflow

> **Document Version:** 1.0.0  
> **Created:** 2026-07-21  
> **Status:** Source of Truth — Operations & Deployment  
> **Companion Documents:** `business-model-and-operational-flow.md`, `TECHNICAL_ARCHITECTURE.md` §10, §15, §20, `admin-system.md`

---

## 1. Scope

This document describes two intertwined "production" workflows:

1. **Marketplace production workflow** — how a listing becomes a completed, settled transaction
2. **Platform production workflow** — how TrustNest is built, deployed, and kept running in production

---

## 2. Marketplace Production Workflow

### 2.1 End-to-End Lifecycle

```mermaid
flowchart LR
    subgraph SellerSide["Seller Side"]
        SO["Seller Onboarding\n(5 steps)"]
        LV["List Product"]
        FF["Fulfill Order"]
    end

    subgraph BuyerSide["Buyer Side"]
        BR["Browse & Cart"]
        CK["Checkout +\nStripe Payment"]
        RC["Confirm Receipt /\nQR Handover"]
    end

    subgraph Platform["TrustNest Platform"]
        EV["Seller Verification"]
        EH["Escrow Hold"]
        TR["Tracking & Logistics"]
        DR["Dispute Resolution"]
        ER["Escrow Release"]
    end

    SO --> EV --> LV
    LV --> BR --> CK --> EH
    EH --> FF --> TR --> RC --> ER
    TR -.->|"Issue"| DR
    DR -.->|"Freeze / Refund"| EH
```

### 2.2 Seller Onboarding (Pre-Production)

Before a seller can list products, they complete five onboarding steps:

| Step | Requirement |
|---|---|
| 1 — Business Information | Business type, address, city, country |
| 2 — Government ID | Government ID, business registration, or tax ID |
| 3 — Store Information | Store name |
| 4 — Bank / GCash | Payout details |
| 5 — Verification | Admin review |

**Gate:** `seller_can_sell = true` (set by onboarding completion and/or **Seller Management** admin approval via desktop app).

**Responsible department:** Seller Management & Vendor Relations (`SELLER_VERIFICATION_SPECIALIST`).

### 2.3 Listing Production

| Stage | Actor | Action |
|---|---|---|
| Draft listing | Seller | Creates product with images, price, stock, category, condition |
| Quality review | Product & Category Management | Reviews listing completeness, category placement, duplicate/misleading flags |
| Publish | System | Active listing visible in buyer catalog |

Products support PHP pricing with multi-currency display for buyers via live FX rates.

### 2.4 Order & Payment Production

| Stage | Order status | Escrow financial state | Actor |
|---|---|---|---|
| Checkout initiated | `PENDING` | — | Buyer |
| Payment confirmed | `PAYMENT_HELD` | `HELD` | Stripe + backend |
| Seller accepts | `CONFIRMED` → `PROCESSING` | `HELD` | Seller |
| Shipped | `SHIPPED` → `OUT_FOR_DELIVERY` | `HELD` | Seller + Logistics |
| Delivered | `DELIVERED` | `HELD` / `PENDING_RELEASE` | Courier / buyer |
| Handover verified | `HANDOVER_VERIFIED` | `HELD` / `PENDING_RELEASE` | Buyer receipt confirmation, QR verification, or 72-hour review job (non-COD) |
| Completed | `COMPLETED` | `RELEASED` | Finance & Escrow releases verified non-COD order; COD buyer confirmation completes directly |
| Disputed | `DISPUTED` | `FROZEN` | Buyer / admin |
| Cancelled / refunded | `CANCELLED` / `REFUNDED` | `REFUNDED` / `PARTIALLY_REFUNDED` | Admin / dispute resolution |

**Full status chain:**

```
PENDING → PAYMENT_HELD → CONFIRMED → PROCESSING → SHIPPED → OUT_FOR_DELIVERY
  → DELIVERED → HANDOVER_VERIFIED → COMPLETED
                                  ↘ DISPUTED
                    ↘ CANCELLED / REFUNDED
```

### 2.5 Escrow Release Production Rules

Funds release to the seller wallet when:

| Trigger | Release method | Responsible surface |
|---|---|---|
| Finance releases a `HANDOVER_VERIFIED` non-COD order | `MANUAL` | Finance & Escrow |
| Buyer confirms COD receipt | No escrow release | Buyer portal completes the COD order |

The scheduled 72-hour job begins from the `DELIVERED` tracking event and moves eligible non-COD orders to `HANDOVER_VERIFIED` for Finance review. It does not release funds. The Payments overview release queue refreshes every 30 seconds while open.

**Responsible department:** Payments & Finance (`PAYMENT_SETTLEMENT_OFFICER`, `ESCROW_RELEASE_OFFICER`).

### 2.6 Dispute Production Workflow

When a buyer opens a dispute:

1. Order moves to `DISPUTED`; escrow **freezes** automatically
2. Status progresses: `OPEN → UNDER_REVIEW → … → RESOLVED → CLOSED`
3. Buyer Support / Seller Management gather evidence
4. Dispute Resolution Specialist or Compliance Auditor resolves with standardized outcomes (buyer wins, seller wins, partial settlement)
5. Resolution triggers escrow refund and/or release via backend engine

**Responsible departments:** Buyer Support & Customer Service, Legal & Compliance (escalations).

### 2.7 Logistics Production Workflow

| Stage | Action | Department |
|---|---|---|
| Order confirmed | Logistics monitors active shipments | Logistics & Fulfillment |
| Courier assignment | Admin assigns courier partner, tracking ID, label | Logistics & Fulfillment |
| In transit | GPS waypoints stored; buyer tracks on map | Logistics + Buyer |
| Delivery exception | Escalate to Buyer Support or Disputes | Logistics & Fulfillment |

Desktop endpoints: `/admin/logistics/summary`, `/admin/orders/:id/logistics`.

### 2.8 Post-Transaction Production

| Output | Description |
|---|---|
| Seller wallet update | `held_balance` → `released_balance` (or `refunded_balance`) |
| Escrow ledger entry | Immutable append-only financial record |
| Settlement release record | Prevents duplicate releases |
| Monthly financial report | Seller and admin escrow reports |
| Product review | Buyer may submit product review on completed orders |

---

## 3. Platform Production Workflow

### 3.1 Build Pipeline

| Artifact | Build command | Output |
|---|---|---|
| React SPA + API bundle | `npm run build` | `dist/` static assets |
| Docker image | `docker build …` | Multi-stage: Vite build + Node runtime |
| Admin desktop `.exe` | `npm run admin:build` | `admin_system/dist/TrustNestAdminSystem.exe` |

### 3.2 Deployment Topology (Current Production)

```mermaid
graph TB
    subgraph Render["Render (Free Tier)"]
        WEB["trustnest web service\nnode server.cjs :4000"]
        STATIC["Serves dist/ SPA + /api/*"]
    end

    subgraph Neon["Neon Postgres"]
        DB[("PostgreSQL\nschema.sql")]
    end

    subgraph External["External Services"]
        STRIPE["Stripe\nPayments + Webhooks"]
        S3["AWS S3\nMedia"]
        SG["SendGrid\nEmail"]
        GOOG["Google OAuth"]
    end

    subgraph Desktop["Operations"]
        ADMIN["Admin Desktop .exe"]
    end

    BUYER["Buyer/Seller Browsers"] --> WEB
    ADMIN -->|"HTTPS /api/admin/*"| WEB
    WEB --> DB
    WEB --> STRIPE
    WEB --> S3
    WEB --> SG
    WEB --> GOOG
```

**Configuration:** `render.yaml` blueprint

- `buildCommand`: `npm ci && npm run build`
- `startCommand`: `node server.cjs`
- `healthCheckPath`: `/api/health`
- `SERVE_STATIC_BUILD=true` — Express serves the Vite build in production

### 3.3 Database Production Setup

1. Create Neon Postgres project
2. Run `schema.sql` in Neon SQL Editor
3. Set `DATABASE_URL` in Render (with SSL/`sslmode` honored by `backend/db.cjs`)

### 3.4 Background Jobs in Production

Registered at server startup via `backend/jobs/`:

| Job | Interval | Purpose |
|---|---|---|
| Account deletion processor | Hourly | Anonymize accounts past deletion grace period |
| Product archive processor | Hourly | Purge archived products past 30-day grace |
| Escrow Finance-review transition | Every 5 minutes by default (configurable) | Move non-COD orders from `DELIVERED` to `HANDOVER_VERIFIED` after the Finance-review window; no funds are released |

Env tuning:

- `ESCROW_AUTO_RELEASE_HOURS` (default: 72; legacy name, now the Finance-review delay)
- `ESCROW_RELEASE_JOB_INTERVAL_MS` (default: 300000)

### 3.5 Production Environment Checklist

| Concern | Required for production | Current default |
|---|---|---|
| `DATABASE_URL` | Neon connection string | Must configure |
| `JWT_SECRET` | Strong secret | Auto-generated on Render |
| `SERVER_URL` / `CLIENT_ORIGIN` | Production URLs | Render service URL |
| Stripe keys | Live payment processing | Must configure |
| AWS S3 | Durable media storage | Optional (local fallback) |
| SendGrid | Password reset emails | Console fallback |
| Redis | Persistent rate-limit/session cache | In-memory fallback |
| `IT_MASTER_PASSWORD` | Secure IT panel access | Must configure |
| Google OAuth | Optional buyer/seller sign-in | Optional |

### 3.6 Health & Monitoring

- **Health endpoint:** `GET /api/health` (Render health check)
- **Startup DB check:** `SELECT 1` via `backend/db.cjs`
- **Audit trail:** All escrow-affecting admin actions logged with user, IP, timestamp

### 3.7 Admin Operations in Production

Daily production operations run through:

1. **Admin Desktop App** → department dashboards, orders, disputes, verification
2. **Admin Escrow Center (web)** → ledger, settlements, financial overrides
3. **Admin Disputes Page (web)** → Phase 4 investigation workflows

All clients target the same production API (`SERVER_URL`).

---

## 4. Production Roles by Stage

| Marketplace stage | Primary department |
|---|---|
| Seller verification | Seller Management & Vendor Relations |
| Listing quality | Product & Category Management |
| Payment hold / release | Payments & Finance |
| Shipping & delivery | Logistics & Fulfillment |
| Buyer inquiries | Buyer Support & Customer Service |
| Disputes | Buyer Support, Legal & Compliance |
| Access control / incidents | Technology & Development |
| Growth campaigns | Marketing & Growth |

See `department-roles-and-responsibilities.md` for detailed RACI-style objectives.

---

## 5. Known Production Gaps

| Gap | Impact | Recommendation |
|---|---|---|
| CI/CD verification | GitHub Actions quality gates are implemented, but live execution evidence is required before release; Render deployment remains explicit | Run CI with configured secrets and require a green quality job |
| In-memory Redis fallback | Non-persistent rate limits | Configure Redis in production |
| Console email fallback | No real password-reset emails | Configure SendGrid |
| Escrow job runs per instance | Redundant runs if horizontally scaled | Leader election or external scheduler |
| Admin `.exe` Windows-only | Non-Windows ops staff need source Python | Cross-platform packaging |

---

*Update this document when order statuses, escrow rules, deployment topology, or background jobs change.*

## Current Phase 0D-R Release Gate (2026-08-10)

Local isolated PostgreSQL/Redis, Docker image, health, smoke, HTTP/RBAC, Redis rate-limit, and graceful-shutdown gates pass. High/critical dependency findings were remediated; two moderate AWS SDK v2 findings remain. GitHub Actions live execution and actual Render/CI secret validation are still required and are not verified from the current environment. Therefore the current release status is **BLOCKED** and no production deployment is authorized by this document.

## Phase 0D-G.1 Smoke Verification Boundary (2026-08-10)

The CI Docker gate builds and starts the production image, waits for the container `HEALTHCHECK`, then executes the smoke script inside `trustnest-ci` against its internal `http://127.0.0.1:4000` target. The workflow records container network and published-port inspection before running the smoke command and verifies an exit code of 0 after graceful Docker stop.

The smoke script supports `SMOKE_MODE=full` for disposable local/CI verification and `SMOKE_MODE=production-safe` for live production verification. Safe mode excludes the Stripe webhook POST and reports `NOT RUN — MUTATING PRODUCTION OPERATION`; full mode retains the webhook probe and refuses a recognized production target. No production deployment or production webhook request is authorized by this workflow.
