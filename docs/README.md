# TrustNest — UML Documentation

This folder contains the complete UML specification for the TrustNest escrow-based e-commerce platform. All diagrams are written in [PlantUML](https://plantuml.com/) and can be rendered with any compatible tool (VS Code PlantUML extension, IntelliJ, or the online editor at [plantuml.com/plantuml](https://www.plantuml.com/plantuml/uml/)).

---

## Diagram Index

| File | Type | Description |
|------|------|-------------|
| [01-erd.puml](./01-erd.puml) | Entity-Relationship Diagram | Full database schema — all 40+ tables, columns, and foreign-key relationships across 7 domain packages |
| [02-use-case.puml](./02-use-case.puml) | Use Case Diagram | All capabilities for every user role (Buyer, Seller, Admin) including real-time and external actor interactions |
| [03-seq-auth.puml](./03-seq-auth.puml) | Sequence Diagrams | Authentication workflows: Email+OTP login, Trusted Device bypass, Remember Me device saving, Google OAuth (new & returning), and Seller business context selection |
| [04-seq-order-escrow.puml](./04-seq-order-escrow.puml) | Sequence Diagram | Complete order lifecycle and escrow flow: checkout → Stripe payment → escrow hold → seller fulfillment → QR handover → buyer confirmation / auto-release |
| [05-seq-dispute.puml](./05-seq-dispute.puml) | Sequence Diagram | Dispute flow: open dispute → escrow freeze → evidence upload → seller response → admin review → resolution (buyer wins/seller wins) → appeal |
| [06-seq-onboarding.puml](./06-seq-onboarding.puml) | Sequence Diagram | Seller onboarding 5-step wizard: account creation → business details → ownership verification → compliance → payout setup → admin review and approval/rejection |
| [07-component.puml](./07-component.puml) | Component / Architecture Diagram | Full system architecture showing all layers: React SPA, Vite proxy, Express backend route modules, services, Socket.IO, background jobs, PostgreSQL, Redis, Stripe, AWS S3, and the admin desktop app |
| [08-state-diagrams.puml](./08-state-diagrams.puml) | State Diagrams (×4) | Four state machines: Order lifecycle, Dispute lifecycle, Seller onboarding `overall_status`, and Escrow payment `financial_state` |

---

## Domain Overview

TrustNest is structured around five core domains:

### 1. Users & Authentication
- Three roles: **Buyer**, **Seller**, **Admin**
- Auth via email+password with OTP (Redis-backed), trusted device tokens (SHA-256 hashed, stored in `trusted_devices`), and Google OAuth 2.0
- JWT stored in `localStorage` (persistent) or `sessionStorage` (session-only) depending on "Remember Me"
- Admin onboarding via invite codes (`admin_invites`) or access codes (`admin_codes`)

### 2. Seller Business & Onboarding
- Sellers operate under a **Business** entity (`businesses` table) with team memberships (`business_memberships`)
- A 5-step onboarding wizard captures: account verification → business details → ownership proof → compliance documents → payout account
- All sensitive identifiers (ID numbers, registration numbers, account numbers) are **encrypted at rest**
- Admin reviews submissions through the `seller_verifications` + `verification_documents` pipeline

### 3. Order Management
- Orders flow through 11 statuses from `PENDING` to `COMPLETED` / `REFUNDED`
- QR code-based delivery handover: server issues a signed token (`order_handover_tokens`), consumed once at physical delivery
- GPS tracking via `order_tracking_locations`; event log via `order_tracking`

### 4. Escrow & Payments
- Stripe handles card processing; TrustNest holds funds in escrow until delivery confirmation
- `escrow_payments.financial_state` drives the money flow: `HELD → RELEASED` (on completion) or `FROZEN → REFUNDED` (on dispute)
- Full audit trail via `escrow_ledger` + `audit_trail`; settlement records in `settlement_releases`
- Admin can manually release, refund (full or partial), freeze, or adjust escrow

### 5. Disputes & Trust
- Disputes freeze escrow on creation; resolution either releases to seller or refunds the buyer
- Post-resolution appeals supported (`dispute_appeals`)
- All status transitions auto-logged via a PostgreSQL trigger (`dispute_status_logs`)
- Trust scoring (`trust_scores`) aggregates 9 sub-dimensions; sellers earn badges (`seller_badges`) and may accumulate risk flags (`seller_risk_flags`)

---

## Rendering Instructions

### VS Code
Install the [PlantUML extension](https://marketplace.visualstudio.com/items?itemName=jebbs.plantuml), then press `Alt+D` to preview any `.puml` file.

### Online
Copy any diagram's content into [https://www.plantuml.com/plantuml/uml/](https://www.plantuml.com/plantuml/uml/).

### CLI (requires Java + Graphviz)
```bash
java -jar plantuml.jar docs/*.puml
```

### IntelliJ / WebStorm
Install the [PlantUML Integration](https://plugins.jetbrains.com/plugin/7017-plantuml-integration) plugin.

---

## Notes on `08-state-diagrams.puml`

This file contains **four separate `@startuml...@enduml` blocks**. Render them individually or use a tool that supports multi-diagram files. The four diagrams are:

1. **Order Lifecycle** — `orders.status` state machine
2. **Dispute Lifecycle** — `disputes.status` state machine
3. **Seller Onboarding** — `seller_onboarding_applications.overall_status` state machine
4. **Escrow Payment Financial State** — `escrow_payments.financial_state` state machine
