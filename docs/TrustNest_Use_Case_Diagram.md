# TrustNest Use Case Diagram

## Purpose and accuracy boundary

This diagram describes the current TrustNest implementation documented in the repository. It is intentionally narrower than the original manuscript’s peer-to-peer description:

- Sellers are approved business sellers (`seller_type = business`).
- Guests can browse public catalog and seller information, but checkout requires an authenticated buyer.
- Escrow, disputes, verification, administration, and financial actions are shown as separate use cases.
- Delivery personnel and a dedicated mobile application are not shown as actors because they are future or operational concepts, not separate implemented portals.
- Stripe, Google OAuth, object storage, and Gemini are optional external integrations; they are not TrustNest users.

## Use case diagram

```mermaid
flowchart LR
    %% External actors
    G{{Guest / Public Visitor}}
    B{{Buyer}}
    S{{Business Seller}}
    A{{Authorized Admin}}
    AC{{Access Control Admin}}
    SV{{Seller Verification / Trust & Safety Admin}}
    PF{{Payments & Escrow Admin}}
    DR{{Dispute / Compliance Admin}}
    LS{{Logistics / Product / Support Admin}}

    GOOGLE{{Google OAuth}}
    STRIPE{{Stripe}}
    STORAGE{{Object Storage<br/>(S3 or configured fallback)}}
    GEMINI{{Google Gemini<br/>(optional)}}

    subgraph TN[TrustNest Web Platform and Admin Services]
        UC01([Browse catalog])
        UC02([View product and public seller profile])
        UC03([Register, login, logout,<br/>reset password])
        UC04([Manage profile, avatar,<br/>addresses and account])
        UC05([Ask Kiana customer assistant])

        UC06([Complete seller onboarding<br/>and submit verification])
        UC07([Manage products, media,<br/>inventory and listings])
        UC08([Manage seller orders<br/>and fulfillment status])
        UC09([View seller customers,<br/>reviews and analytics])

        UC10([Manage cart and checkout])
        UC11([Create and confirm payment])
        UC12([View order, escrow and<br/>delivery tracking])
        UC13([Confirm receipt or verify<br/>delivery QR])
        UC14([Review completed order])

        UC15([Send and manage<br/>buyer-seller messages])
        UC16([Submit feedback])
        UC17([Open dispute and submit evidence])
        UC18([Respond to dispute,<br/>message and appeal])

        UC19([View seller escrow wallet,<br/>ledger and settlements])
        UC20([Review seller verification<br/>and trust status])
        UC21([Monitor catalog, users,<br/>orders and logistics])
        UC22([Investigate and resolve dispute])
        UC23([View escrow ledger,<br/>reports and audit trail])
        UC24([Release, refund, freeze or<br/>adjust escrow])
        UC25([Manage admin team,<br/>invites and access codes])
        UC26([Review risk and trust<br/>analytics])

        UC27([Store and retrieve<br/>uploaded media])
        UC28([Record notifications and<br/>real-time status updates])
    end

    %% Public and account access
    G --> UC01
    G --> UC02
    G --> UC03
    G --> UC05
    B --> UC03
    B --> UC04
    B --> UC10
    B --> UC11
    B --> UC12
    B --> UC13
    B --> UC14
    B --> UC15
    B --> UC16
    B --> UC17
    B --> UC18
    B --> UC05

    %% Seller portal
    S --> UC03
    S --> UC04
    S --> UC06
    S --> UC07
    S --> UC08
    S --> UC09
    S --> UC15
    S --> UC18
    S --> UC19
    S --> UC05

    %% General administration
    A --> UC20
    A --> UC21
    A --> UC22
    A --> UC23
    A --> UC26

    %% Role-scoped administration
    AC --> UC25
    SV --> UC20
    SV --> UC26
    PF --> UC23
    PF --> UC24
    DR --> UC22
    DR --> UC24
    DR --> UC23
    LS --> UC21
    LS --> UC22

    %% Use-case relationships
    UC10 -. includes .-> UC03
    UC10 -. includes .-> UC11
    UC11 -. uses .-> STRIPE
    STRIPE -. webhook .-> UC11
    UC13 -. updates .-> UC12
    UC13 -. releases eligible escrow .-> UC24
    UC17 -. freezes related escrow .-> UC24
    UC17 -. includes .-> UC27
    UC18 -. includes .-> UC27
    UC22 -. decides .-> UC24
    UC07 -. includes .-> UC27
    UC27 -. uses .-> STORAGE
    UC15 -. produces .-> UC28
    UC08 -. produces .-> UC28
    UC03 -. optional provider .-> GOOGLE
    UC05 -. optional provider .-> GEMINI

    classDef actor fill:#eef2ff,stroke:#4f46e5,color:#111827,stroke-width:1px;
    classDef external fill:#fff7ed,stroke:#c2410c,color:#111827,stroke-width:1px;
    classDef usecase fill:#f0fdf4,stroke:#15803d,color:#111827,stroke-width:1px;
    class G,B,S,A,AC,SV,PF,DR,LS actor;
    class GOOGLE,STRIPE,STORAGE,GEMINI external;
    class UC01,UC02,UC03,UC04,UC05,UC06,UC07,UC08,UC09,UC10,UC11,UC12,UC13,UC14,UC15,UC16,UC17,UC18,UC19,UC20,UC21,UC22,UC23,UC24,UC25,UC26,UC27,UC28 usecase;
```

## Actor definitions

| Actor | Meaning in the current system |
|---|---|
| Guest / Public Visitor | Unauthenticated visitor who browses public products, views public seller information, registers, logs in, or asks the customer assistant. |
| Buyer | Authenticated buyer who checks out, pays, tracks orders, confirms receipt, reviews orders, messages sellers, submits feedback, and participates in disputes. |
| Business Seller | Authenticated seller whose account is a business seller and whose product-listing access depends on qualification or verification. |
| Authorized Admin | Administrative user with department and role permissions. This is a generalized actor; individual actions remain role-scoped. |
| Access Control Admin | Admin role responsible for admin invites, team management, and access-code operations. |
| Seller Verification / Trust & Safety Admin | Roles permitted to review, suspend, reinstate, or recalculate seller trust information. |
| Payments & Escrow Admin | Roles permitted to inspect financial records and perform authorized release, refund, freeze, or adjustment actions. |
| Dispute / Compliance Admin | Roles permitted to investigate disputes and perform dispute-linked financial actions. |
| Logistics / Product / Support Admin | Department staff who monitor orders, logistics, catalog operations, user support, and delivery-related cases within their permissions. |
| Google OAuth | Optional identity provider used for buyer or seller sign-in and account linking. |
| Stripe | Payment provider used for payment intent, confirmation, and webhook lifecycle events. The repository also documents mock behavior when Stripe secrets are absent. |
| Object Storage | S3 or configured fallback used for product images, profile media, message attachments, and dispute evidence. |
| Google Gemini | Optional chatbot provider. Kiana can use an internal keyword fallback when Gemini is unavailable. |

## Use-case traceability

| ID | Use case | Implementation evidence |
|---|---|---|
| UC01–UC02 | Browse catalog and view public seller information | `GET /api/products`, product detail routes, public seller profile route |
| UC03–UC04 | Account and profile management | `backend/src/routes/auth.routes.cjs`; buyer/seller route guards in `src/App.jsx` |
| UC05 | Kiana customer assistant | `backend/src/routes/system.routes.cjs`, `src/components/Chatbot.jsx` |
| UC06 | Seller onboarding and verification | `backend/src/routes/auth.routes.cjs`, `backend/src/routes/verification.routes.cjs` |
| UC07 | Product and listing management | `backend/src/routes/seller.routes.cjs` |
| UC08 | Seller order fulfillment | `backend/src/routes/order.routes.cjs` |
| UC09 | Seller customers, reviews, analytics, and escrow views | seller routes, analytics routes, and seller pages in `src/App.jsx` |
| UC10–UC14 | Buyer checkout, payment, order tracking, QR confirmation, and review | `backend/src/routes/buyer.routes.cjs`, checkout/order pages in `src/App.jsx` |
| UC15 | Buyer-seller messaging | `backend/src/routes/chat.routes.cjs` and Socket.IO messaging events |
| UC16 | Feedback | buyer feedback routes and `FeedbackPage` |
| UC17–UC18 | Dispute creation, evidence, seller response, messages, and appeals | `backend/src/routes/dispute.routes.cjs` |
| UC19 | Seller escrow wallet, ledger, settlements, and reports | `backend/src/routes/escrow.routes.cjs` |
| UC20–UC21 | Seller verification, catalog, users, orders, and logistics administration | `verification.routes.cjs`, `analytics.routes.cjs`, and `order.routes.cjs` |
| UC22 | Dispute investigation and resolution | admin dispute routes and `AdminDisputesPage` |
| UC23–UC24 | Financial review and escrow actions | `backend/src/routes/escrow.routes.cjs` and role guards |
| UC25 | Admin team, invites, and access codes | admin team routes in `analytics.routes.cjs` and `auth.routes.cjs` |
| UC26 | Risk and trust analytics | risk/trust routes in `analytics.routes.cjs` |
| UC27–UC28 | Media storage, notifications, and real-time updates | upload services, notification routes, and Socket.IO services |

## Diagram exclusions

The following should not be added to this diagram unless the implementation changes:

- unrestricted buyer-to-buyer trading;
- a delivery-person user portal or delivery-person mobile application;
- a separate mobile app;
- guaranteed live Stripe processing in every environment;
- direct buyer access to administrative financial actions;
- a claim that QR verification alone prevents fraud;
- a claim that production deployment is authorized without the documented release gates.

**Visual chart:** [Download the SVG chart](TrustNest_Use_Case_Diagram.svg)

