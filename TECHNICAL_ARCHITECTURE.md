# TrustNest — Technical Architecture

> **Document Version:** 1.0.0
> **Created:** 2025-06-12
> **Last Updated:** 2025-06-12
> **Companion Document:** `PROJECT_OVERVIEW.md`

---

## Table of Contents

1. [System Architecture Overview](#1-system-architecture-overview)
2. [Data Flow & Architecture Diagram](#2-data-flow--architecture-diagram)
3. [Database ER Diagram](#3-database-er-diagram)
4. [Key Components](#4-key-components)
5. [Frontend Architecture](#5-frontend-architecture)
6. [Backend Architecture](#6-backend-architecture)
7. [Database Schema](#7-database-schema)
8. [Authentication & Authorization](#8-authentication--authorization)
9. [Real-Time Communication (Socket.IO)](#9-real-time-communication-socketio)
10. [Payment & Escrow System](#10-payment--escrow-system)
11. [File Upload Architecture](#11-file-upload-architecture)
12. [P2P Trading System](#12-p2p-trading-system)
13. [Admin System Architecture](#13-admin-system-architecture)
14. [Chatbot Architecture](#14-chatbot-architecture)
15. [Background Jobs](#15-background-jobs)
16. [Caching Strategy (Redis)](#16-caching-strategy-redis)
17. [API Contract Reference](#17-api-contract-reference)
18. [Security Architecture](#18-security-architecture)
19. [Testing Architecture](#19-testing-architecture)
20. [Deployment Architecture](#20-deployment-architecture)
21. [Environment Variables Reference](#21-environment-variables-reference)
22. [Known Technical Debt](#22-known-technical-debt)

---

## 1. System Architecture Overview

TrustNest is a **modular monolith** — all backend logic lives in a single `server.cjs` file, but it is organized into clearly defined route groups. The frontend is a single React SPA that hosts all three portals (buyer, seller, reseller) under route-based guards.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          CLIENT TIER                                    │
│                                                                         │
│   ┌────────────────────────────────────────┐   ┌─────────────────────┐ │
│   │         React SPA (Vite)               │   │  Admin Desktop App  │ │
│   │  Buyer / Seller / Reseller Portals     │   │  Python + Tkinter   │ │
│   │  Port 5173 (dev) / Static (prod)       │   │  (Windows .exe)     │ │
│   └───────────────┬───────────────────┬────┘   └──────────┬──────────┘ │
└───────────────────│───────────────────│──────────────────│─────────────┘
                    │ HTTP/REST         │ WebSocket        │ HTTP/REST
                    │ /api/*            │ /socket.io       │ /api/admin/*
┌───────────────────▼───────────────────▼──────────────────▼─────────────┐
│                        APPLICATION TIER                                  │
│                                                                         │
│   ┌─────────────────────────────────────────────────────────────────┐  │
│   │              server.cjs — Express 5 + Socket.IO 4               │  │
│   │              Port 4000 (dev) / PORT env (prod)                   │  │
│   │                                                                  │  │
│   │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │  │
│   │  │   Auth   │ │ Products │ │  Orders  │ │ P2P Trading      │  │  │
│   │  │  Routes  │ │  Routes  │ │  Routes  │ │ Routes           │  │  │
│   │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │  │
│   │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │  │
│   │  │ Disputes │ │ Messages │ │  Seller  │ │  Admin Routes    │  │  │
│   │  │  Routes  │ │  Routes  │ │  Routes  │ │                  │  │  │
│   │  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │  │
│   └─────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│   ┌────────────────────────────────────────┐                           │
│   │   Chatbot Microservice (Optional)       │                           │
│   │   Flask + Gemini 2.0 Flash             │                           │
│   │   Port 5000                             │                           │
│   └────────────────────────────────────────┘                           │
└──────────────┬──────────────────┬──────────────────┬───────────────────┘
               │ SQL/TCP          │ Redis Protocol   │ HTTPS
               │                  │                  │
┌──────────────▼───┐  ┌──────────▼──────┐  ┌────────▼──────────────────┐
│   PostgreSQL DB  │  │  Redis Cache     │  │  External Services        │
│   (Neon in prod) │  │  (In-memory      │  │  - Stripe (Payments)      │
│                  │  │   fallback)      │  │  - AWS S3 (Media)         │
│  Tables: 16+     │  │                 │  │  - Google OAuth           │
│  Schema: schema  │  │  Keys:          │  │  - SendGrid (Email)       │
│  .sql + runtime  │  │  pwdreset:*     │  │  - Google Gemini (AI)     │
│  ensure fns      │  │  currency:*     │  │  - ui-avatars.com         │
└──────────────────┘  └─────────────────┘  └───────────────────────────┘
```

---

## 2. Data Flow & Architecture Diagram

### 2.1 Mermaid Architecture Diagram

```mermaid
graph TB
    subgraph ClientTier["Client Tier"]
        BUYER["Buyer Portal\n(React 19 SPA)"]
        SELLER["Seller Portal\n(React 19 SPA)"]
        RESELLER["Reseller Portal\n(React 19 SPA)"]
        ADMIN_APP["Admin Desktop App\n(Python + Tkinter .exe)"]
    end

    subgraph BackendTier["Backend — server.cjs (Express 5 + Socket.IO 4)"]
        AUTH_R["/api/auth/*\nJWT + Google OAuth"]
        PRODUCTS_R["/api/products/*\nProduct Catalog"]
        ORDERS_R["/api/orders/*\nOrder Management"]
        SELLER_R["/api/seller/*\nSeller Operations"]
        RESELLER_R["/api/reseller/*\nReseller Operations"]
        DISPUTES_R["/api/disputes/*\nDispute Resolution"]
        MESSAGES_R["/api/messages/*\nMessaging"]
        TRADING_R["/api/trading/*\nP2P Trading Market"]
        ADMIN_R["/api/admin/*\nAdmin Operations"]
        PAYMENTS_R["/api/payments/*\nEscrow & Payments"]
        CHATBOT_R["/api/chatbot\nChatbot Auto-reply"]
        SOCKET_IO["Socket.IO Server\nReal-time Events"]
        WEBHOOKS_R["/api/webhooks/stripe\nStripe Webhooks"]
        BG_JOBS["Background Jobs\nsetInterval workers"]
    end

    subgraph ChatbotService["Chatbot Microservice (Optional — Flask)"]
        FLASK["Flask API\n(Python 3)"]
        GEMINI_SVC["Google Gemini\n2.0 Flash"]
        FLASK --> GEMINI_SVC
    end

    subgraph DataLayer["Data Layer"]
        PG[("PostgreSQL\nNeon in production\n16+ tables")]
        REDIS_DB[("Redis\nIn-memory fallback\nin development")]
    end

    subgraph ExternalServices["External Services"]
        STRIPE_EXT["Stripe\nPayment Processing\n+ Webhooks"]
        S3_EXT["AWS S3\nMedia Storage\n(local fallback)"]
        GOOGLE_EXT["Google OAuth 2.0\nIdentity Provider"]
        SENDGRID_EXT["SendGrid\nTransactional Email\n(console fallback)"]
        AVATARS_EXT["ui-avatars.com\nFallback Avatars"]
        FX_EXT["FX Rate Provider\nCurrency Conversion"]
    end

    BUYER -- "REST /api/*" --> BackendTier
    BUYER -- "WebSocket /socket.io" --> SOCKET_IO
    SELLER -- "REST /api/*" --> BackendTier
    SELLER -- "WebSocket /socket.io" --> SOCKET_IO
    RESELLER -- "REST /api/*" --> BackendTier
    RESELLER -- "WebSocket /socket.io" --> SOCKET_IO
    ADMIN_APP -- "REST /api/admin/*\n(urllib, no ext libs)" --> ADMIN_R

    AUTH_R --> PG
    AUTH_R --> REDIS_DB
    AUTH_R --> GOOGLE_EXT
    AUTH_R --> SENDGRID_EXT
    AUTH_R --> AVATARS_EXT

    PRODUCTS_R --> PG
    PRODUCTS_R --> S3_EXT

    ORDERS_R --> PG
    ORDERS_R --> STRIPE_EXT

    PAYMENTS_R --> STRIPE_EXT
    WEBHOOKS_R --> STRIPE_EXT

    TRADING_R --> PG
    TRADING_R --> STRIPE_EXT
    TRADING_R --> S3_EXT

    MESSAGES_R --> PG
    MESSAGES_R --> S3_EXT

    SELLER_R --> PG
    SELLER_R --> S3_EXT

    RESELLER_R --> PG
    RESELLER_R --> S3_EXT

    DISPUTES_R --> PG
    DISPUTES_R --> S3_EXT

    ADMIN_R --> PG

    SOCKET_IO --> REDIS_DB
    SOCKET_IO --> PG

    CHATBOT_R --> FLASK

    BG_JOBS --> PG

    PRODUCTS_R --> FX_EXT
    AUTH_R --> FX_EXT
    REDIS_DB -- "Rate cache\nOAuth state\nReset tokens" --> BackendTier
```

### 2.2 Fallback Text Diagram

```
┌────────────────────────────────────────────────────────────────────────────┐
│                               CLIENT TIER                                   │
│                                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐ │
│  │ Buyer Portal │  │Seller Portal │  │Reseller Port.│  │ Admin Desktop │ │
│  │  React SPA   │  │  React SPA   │  │  React SPA   │  │Python+Tkinter │ │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬────────┘ │
└─────────┼─────────────────┼─────────────────┼─────────────────┼──────────┘
          │ REST + WS        │ REST + WS        │ REST + WS        │ REST only
          │ /api/* /socket.io│                  │                  │ /api/admin/*
┌─────────▼─────────────────▼─────────────────▼─────────────────▼──────────┐
│                      BACKEND — server.cjs (Express 5)                       │
│                                                                             │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────────┐ │
│  │/api/auth │ │/api/     │ │/api/     │ │/api/     │ │ /api/trading/* │ │
│  │JWT/OAuth │ │products  │ │orders    │ │payments  │ │ P2P Market     │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────────────┘ │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────────┐ │
│  │/api/     │ │/api/     │ │/api/     │ │/api/     │ │ Socket.IO      │ │
│  │seller    │ │reseller  │ │disputes  │ │messages  │ │ Real-time      │ │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────────────┘ │
│  ┌──────────┐ ┌──────────────────┐ ┌─────────────────────────────────┐  │
│  │/api/admin│ │ Background Jobs  │ │  Chatbot Microservice (Flask)   │  │
│  │Admin Ops │ │ Deletion/Archive │ │  Gemini 2.0 Flash + Auto-reply  │  │
│  └──────────┘ └──────────────────┘ └─────────────────────────────────┘  │
└──────────────────────┬──────────────────────────┬─────────────────────────┘
                       │                           │
         ┌─────────────▼──────────┐   ┌───────────▼──────────────────────┐
         │     PostgreSQL (Neon)  │   │        Redis                     │
         │                        │   │  · OAuth state (10-min TTL)      │
         │  users / products      │   │  · Password reset tokens         │
         │  orders / order_items  │   │  · Currency rate cache           │
         │  order_tracking*       │   │  · In-memory fallback if no URL  │
         │  disputes / reviews    │   └──────────────────────────────────┘
         │  conversations /       │
         │    messages            │           External Services
         │  feedback_entries      │   ┌──────────────────────────────────┐
         │  addresses             │   │  · Stripe  — Payments/Webhooks   │
         │  admin_codes /         │   │  · AWS S3  — Media Storage       │
         │    admin_invites       │   │  · Google  — OAuth 2.0           │
         │  trading_posts /       │   │  · SendGrid — Email              │
         │    trading_*           │   │  · ui-avatars.com — Avatars      │
         │  evidence_files        │   │  · FX Provider — Currency Rates  │
         └────────────────────────┘   └──────────────────────────────────┘
```

---

## 3. Database ER Diagram

### 3.1 Mermaid ER Diagram

```mermaid
erDiagram
    users ||--o{ products : "sells"
    users ||--o{ orders : "places"
    users ||--o{ conversations : "buyer in"
    users ||--o{ conversations : "seller in"
    users ||--o{ disputes : "files"
    users ||--o{ reviews : "writes"
    users ||--o{ messages : "sends"
    users ||--o{ feedback_entries : "submits"
    users ||--o{ addresses : "has"
    users ||--o{ admin_codes : "created_by"
    users ||--o{ admin_invites : "created_by"
    users ||--o{ admin_seller_actions : "performed_on"
    users ||--o{ trading_posts : "posts"
    users ||--o{ trading_post_comments : "comments"
    users ||--o{ trading_transactions : "buyer"
    users ||--o{ trading_transactions : "seller"

    products ||--o{ order_items : "in"
    products ||--o{ reviews : "reviewed in"

    orders ||--o{ order_items : "contains"
    orders ||--o{ order_tracking : "tracked by"
    orders ||--o{ order_tracking_locations : "located at"
    orders ||--o{ disputes : "disputed in"
    orders ||--o{ reviews : "reviewed after"
    orders ||--o{ evidence_files : "has evidence"

    conversations ||--o{ messages : "has"

    trading_posts ||--o{ trading_post_comments : "has"
    trading_posts ||--o{ trading_transactions : "involves"

    users {
        UUID id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TEXT role
        TEXT admin_role
        TEXT admin_department
        TEXT seller_type
        BOOLEAN seller_can_sell
        BOOLEAN seller_onboarding_completed
        TEXT store_name
        TEXT avatar_url
        TEXT google_id UK
        BOOLEAN is_verified
        TIMESTAMPTZ deletion_scheduled_for
        TIMESTAMPTZ deleted_at
        NUMERIC avg_rating
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    products {
        UUID id PK
        UUID seller_id FK
        TEXT name
        TEXT category
        TEXT condition
        NUMERIC price
        TEXT seller_currency
        NUMERIC seller_price
        INTEGER discount
        INTEGER stock
        TEXT_ARRAY images
        JSONB specs
        JSONB variants
        NUMERIC escrow_fee
        BOOLEAN is_active
        TIMESTAMPTZ archived_at
        TIMESTAMPTZ archive_expires_at
        NUMERIC avg_rating
        INTEGER review_count
        INTEGER sales_count
    }

    orders {
        TEXT id PK
        UUID buyer_id FK
        TEXT status
        NUMERIC subtotal
        NUMERIC shipping
        NUMERIC escrow_fee
        NUMERIC total
        JSONB shipping_address
        TEXT payment_intent_id
        TEXT courier_tracking_id
        TIMESTAMPTZ created_at
    }

    order_items {
        UUID id PK
        TEXT order_id FK
        UUID product_id FK
        UUID seller_id FK
        INTEGER quantity
        NUMERIC price
    }

    order_tracking {
        UUID id PK
        TEXT order_id FK
        TEXT status
        TEXT note
        TIMESTAMPTZ created_at
    }

    order_tracking_locations {
        UUID id PK
        TEXT order_id FK
        TEXT status
        TEXT label
        NUMERIC latitude
        NUMERIC longitude
        TIMESTAMPTZ created_at
    }

    disputes {
        TEXT id PK
        TEXT order_id FK
        UUID buyer_id FK
        TEXT status
        TEXT description
        TEXT resolution_note
        UUID resolved_by FK
        TIMESTAMPTZ created_at
    }

    reviews {
        UUID id PK
        UUID product_id FK
        TEXT order_id FK
        UUID buyer_id FK
        SMALLINT rating
        TEXT body
        TIMESTAMPTZ created_at
    }

    conversations {
        UUID id PK
        UUID buyer_id FK
        UUID seller_id FK
        UUID product_id FK
        TEXT order_id FK
        TIMESTAMPTZ updated_at
    }

    messages {
        UUID id PK
        UUID conversation_id FK
        UUID sender_id FK
        TEXT content
        TEXT attachment_url
        TEXT attachment_type
        BOOLEAN is_edited
        TIMESTAMPTZ deleted_at
        TIMESTAMPTZ created_at
    }

    admin_invites {
        UUID id PK
        TEXT email
        TEXT admin_role
        TEXT invite_department
        TEXT invite_code_hash
        UUID created_by FK
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ used_at
        UUID used_by FK
    }

    trading_posts {
        UUID id PK
        UUID seller_id FK
        TEXT title
        TEXT category
        TEXT condition
        NUMERIC price
        TEXT currency
        TEXT fulfillment_method
        TEXT payment_method
        TEXT location
        TEXT status
        TEXT_ARRAY images
        TIMESTAMPTZ created_at
    }

    trading_transactions {
        UUID id PK
        UUID post_id FK
        UUID seller_id FK
        UUID buyer_id FK
        UUID conversation_id FK
        TEXT contract_type
        TEXT status
        TEXT inspection_status
        TEXT fulfillment_method
        TEXT payment_intent_id
        TIMESTAMPTZ contract_signed_at
        TIMESTAMPTZ agreement_completed_at
        TIMESTAMPTZ created_at
    }

    evidence_files {
        UUID id PK
        TEXT order_id FK
        UUID uploader_id FK
        TEXT file_url
        TEXT file_type
        TIMESTAMPTZ created_at
    }

    feedback_entries {
        UUID id PK
        UUID user_id FK
        TEXT message
        TIMESTAMPTZ created_at
    }

    addresses {
        UUID id PK
        UUID user_id FK
        TEXT label
        TEXT full_address
        BOOLEAN is_default
        TIMESTAMPTZ created_at
    }
```

### 3.2 Fallback Text ER Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                               USERS (Central Entity)                         │
│  id · name · email · password_hash · role (buyer|seller|admin)              │
│  seller_type · seller_can_sell · google_id · avatar_url · is_verified        │
└──────┬──────────────┬──────────────┬────────────────┬────────────────┬──────┘
       │1:N           │1:N           │1:N             │1:N             │1:N
       ▼              ▼              ▼                ▼                ▼
┌─────────────┐ ┌──────────┐ ┌───────────────┐ ┌──────────┐ ┌──────────────┐
│  PRODUCTS   │ │  ORDERS  │ │ CONVERSATIONS │ │ TRADING  │ │  ADDRESSES   │
│ seller_id   │ │ buyer_id │ │ buyer_id      │ │  POSTS   │ │  user_id     │
│ name/price  │ │ status   │ │ seller_id     │ │ seller_id│ │  label       │
│ images/specs│ │ subtotal │ │ product_id    │ │ price    │ │  is_default  │
│ stock/rating│ │ total    │ │ order_id      │ │ status   │ └──────────────┘
└──────┬──────┘ └────┬─────┘ └──────┬────────┘ └────┬─────┘
       │1:N          │1:N           │1:N             │1:N
       ▼             ▼              ▼                ▼
┌────────────┐ ┌───────────────┐ ┌──────────┐ ┌───────────────────────────┐
│ ORDER_ITEMS│ │ORDER_TRACKING │ │ MESSAGES │ │  TRADING_TRANSACTIONS     │
│ order_id   │ │   + LOCATIONS │ │conv_id   │ │  post_id · buyer_id       │
│ product_id │ │ order_id      │ │sender_id │ │  seller_id · status       │
│ seller_id  │ │ status/note   │ │content   │ │  contract_type            │
│ qty/price  │ │ lat/lng       │ │attachment│ │  fulfillment_method       │
└────────────┘ └───────────────┘ └──────────┘ │  payment_intent_id        │
                     │1:N                      └───────────────────────────┘
                     ▼
              ┌─────────────┐   ┌──────────────┐   ┌──────────────────────┐
              │  DISPUTES   │   │   REVIEWS    │   │   EVIDENCE_FILES     │
              │ order_id    │   │ product_id   │   │ order_id             │
              │ buyer_id    │   │ order_id     │   │ uploader_id          │
              │ status      │   │ buyer_id     │   │ file_url / type      │
              │ description │   │ rating / body│   └──────────────────────┘
              └─────────────┘   └──────────────┘
```

---

## 4. Key Components

### 4.1 Frontend Pages & Components

| Component / Page | Location | Purpose |
|---|---|---|
| `App.jsx` | `src/App.jsx` | Root router, all context providers, floating `<Chatbot />` |
| `HomePage.jsx` | `src/pages/` | Landing page — featured products, hero section |
| `ProductListPage.jsx` | `src/pages/products/` | Browse & filter product catalog with multi-currency display |
| `ProductDetailPage.jsx` | `src/pages/products/` | Full product view — images, specs, variants, reviews, Add to Cart |
| `CartPage.jsx` | `src/pages/cart/` | Shopping cart — quantity management, totals |
| `CheckoutPage.jsx` | `src/pages/checkout/` | Stripe payment form, address selection, order summary |
| `OrderListPage.jsx` | `src/pages/orders/` | Buyer order history with status badges |
| `OrderDetailPage.jsx` | `src/pages/orders/` | Order detail — tracking map, QR, evidence upload |
| `DisputesPage.jsx` | `src/pages/disputes/` | Open and track disputes; evidence upload |
| `MessagesPage.jsx` | `src/pages/messages/` | Buyer messaging hub (uses `PortalMessagesPage`) |
| `ProfilePage.jsx` | `src/pages/profile/` | Shared profile — account, password, avatar, seller qualification |
| `FeedbackPage.jsx` | `src/pages/feedback/` | Platform feedback submission |
| `LoginPage.jsx` | `src/pages/auth/` | Email/password + Google Sign-In login |
| `RegisterPage.jsx` | `src/pages/auth/` | Buyer / Seller / Reseller registration |
| `ForgotPasswordPage.jsx` | `src/pages/auth/` | Initiate password reset |
| `ResetPasswordPage.jsx` | `src/pages/auth/` | Complete password reset |
| `OAuthCallbackPage.jsx` | `src/pages/auth/` | Google OAuth token ingestion + role redirect |
| `SellerOnboardingPage.jsx` | `src/pages/seller/` | 4-step seller onboarding wizard |
| `SellerDashboardPage.jsx` | `src/pages/seller/` | Seller home — revenue metrics, recent orders |
| `SellerProductsPage.jsx` | `src/pages/seller/` | Product management (CRUD) |
| `SellerListingsPage.jsx` | `src/pages/seller/` | Active/archived listing management |
| `SellerOrdersPage.jsx` | `src/pages/seller/` | Seller order queue + status updates |
| `SellerInventoryPage.jsx` | `src/pages/seller/` | Stock/inventory management |
| `SellerAnalyticsPage.jsx` | `src/pages/seller/` | Revenue, order, and rating analytics charts |
| `SellerMessagesPage.jsx` | `src/pages/seller/` | Seller messaging hub (uses `PortalMessagesPage`) |
| `SellerFeedbackPage.jsx` | `src/pages/seller/` | Seller-received feedback view |
| `SellerAppearancePage.jsx` | `src/pages/seller/` | Dark/light theme toggle for seller portal |
| `Chatbot.jsx` | `src/components/` | Floating AI assistant widget (calls `/api/chatbot`) |
| `TusUploader.jsx` | `src/components/` | Resumable file upload using tus-js-client protocol |
| `Navbar.jsx` | `src/components/layout/` | Top navigation — logo, links, auth controls, theme toggle |
| `Footer.jsx` | `src/components/layout/` | Site footer |
| `Layout.jsx` | `src/components/layout/` | Public layout + `BuyerProtectedLayout` + `ProtectedLayout` guards |
| `SellerLayout.jsx` | `src/components/layout/` | Seller sidebar layout + `SellerProtectedLayout` guard |
| `PortalMessagesPage.jsx` | `src/components/messages/` | Shared real-time messaging UI (buyer & seller portals) |
| `GoogleSignInButton.jsx` | `src/components/auth/` | Google OAuth initiation button |
| `ProductCard.jsx` | `src/components/buyer/` | Product card with escrow badge, price, rating |
| `EscrowBadge.jsx` | `src/components/buyer/` | Visual escrow protection indicator |
| `Avatar.jsx` | `src/components/ui/` | User avatar with S3/Google/ui-avatars fallback chain |
| `Badge.jsx` | `src/components/ui/` | Status, role, and verification badges |
| `Button.jsx` | `src/components/ui/` | Design system button variants |
| `Input.jsx` | `src/components/ui/` | Design system input field |
| `Modal.jsx` | `src/components/ui/` | Reusable modal dialog |
| `Spinner.jsx` | `src/components/ui/` | Loading spinner |
| `ThemeToggle.jsx` | `src/components/ui/` | Dark/light mode switch |
| `ComingSoonPanel.jsx` | `src/components/ui/` | Placeholder for unreleased features |

### 4.2 React Context Providers

| Context | File | State Managed | Key Methods |
|---|---|---|---|
| `AuthContext` | `src/context/AuthContext.jsx` | `user`, `loading`, `error` | `login`, `register`, `logout`, `updateUser`, `refreshUser`, `handleGoogleCallback` |
| `CartContext` | `src/context/CartContext.jsx` | `items[]` (localStorage persisted) | `addItem`, `removeItem`, `updateQty`, `clearCart` |
| `CurrencyContext` | `src/context/CurrencyContext.jsx` | `currency`, `rates`, `loading` | `convertPrice(amount, fromCurrency)`, `setCurrency` |
| `SocketContext` | `src/context/SocketContext.jsx` | Socket.IO client instance | `socket` (exposed via `useContext`) |
| `ThemeContext` | `src/context/ThemeContext.jsx` | `theme` (localStorage persisted) | `toggleTheme`, `setTheme` |

### 4.3 Backend Route Groups & Middleware

| File / Group | Lines (approx.) | Responsibilities |
|---|---|---|
| `server.cjs` — Config & Init | 1–254 | Environment, DB pool, CORS, Stripe/S3/Redis setup, constants |
| `server.cjs` — Middleware | 318–440 | `auth` JWT middleware, `requireRoles`, `requireBuyerAccount`, `requireSellerType`, `requireQualifiedSeller`, `requireAdminRoles` |
| `server.cjs` — Ensure Fns | 836–1800 | Idempotent `ALTER TABLE` migrations run on boot |
| `server.cjs` — Background Jobs | 539–835 | `processDueAccountDeletions`, `processExpiredArchivedProducts` |
| `server.cjs` — Currency | ~1830–2400 | FX rate fetch, Redis cache, conversion helpers |
| `server.cjs` — Chatbot | 2661–2668 | Inline auto-reply; mirrors Flask chatbot logic |
| `server.cjs` — Auth Routes | 3416–4730 | Register, login, me, logout, profile, avatar, password, Google OAuth, account deletion, seller onboarding |
| `server.cjs` — Admin Routes | 4731–6625 | Overview, orders, disputes, users, team invites, payments-finance, buyer-support, product-category, logistics dashboards |
| `server.cjs` — Product Routes | 6626–6775 | Public catalog browse, detail, reviews |
| `server.cjs` — Seller Routes | 6776–7553 | Seller activate, dashboard, products CRUD, orders, messages |
| `server.cjs` — Reseller Routes | 7554–8183 | Mirrors seller routes under `/api/reseller/*` |
| `server.cjs` — Buyer Routes | 8184–8948 | Cart, orders, QR, disputes, messages, addresses, payments, evidence, feedback |
| `server.cjs` — Trading Routes | 8947–10592 | Posts, comments, P2P chat, offers, contracts, inspection, escrow payments |
| `server.cjs` — Socket.IO | 10600–10680 | Auth middleware, room management, message send, typing, order:join |

### 4.4 Backend Utility Helpers

| Utility / Helper | Purpose |
|---|---|
| `auth(req, res, next)` | JWT Bearer verification + live DB account check; attaches `req.user` |
| `requireRoles(...roles)` | Route guard — checks `req.user.role` against allowed roles |
| `requireSellerType(...types)` | Route guard — checks `req.user.seller_type` |
| `requireQualifiedSeller` | Route guard — checks `req.user.seller_can_sell === true` |
| `signToken(user)` | Creates JWT with 7-day expiry; encodes id, email, role, adminRole, sellerType, sellerCanSell |
| `normalizeEmail(email)` | Lowercase + trim — applied consistently before DB queries |
| `hashResetToken(token)` | SHA-256 hash for password reset token storage |
| `normalize(row)` | Normalizes a product DB row to API response shape |
| `normalizeDetail(row)` | Extends `normalize()` with specs, variants, seller stats |
| `getChatbotAutoReply(msg)` | Keyword-based chatbot reply; priority-sorted by longest-match keyword |
| `formatError(err)` | Normalizes error objects for structured console logging |
| `getBaseExchangeRates({ force })` | Fetches FX rates from external provider; caches in Redis |
| `createMemoryRedisFallback()` | Returns a Map-backed object with `get/set/setex/del/exists` interface |
| `processDueAccountDeletions()` | Background: anonymizes and hard-deletes due accounts |
| `processExpiredArchivedProducts()` | Background: purges products past their archive grace period |
| `ensureTradingTransactionForConversation(convId)` | Finds or creates a `trading_transactions` row for a P2P conversation |

### 4.5 Admin Desktop App — Key Modules

| Module / Class | File | Purpose |
|---|---|---|
| `ApiClient` | `admin_app.py` | urllib-based HTTP client; JWT-authenticated; default target is production `SERVER_URL` |
| `T` (Color Palette) | `admin_app.py` | Deep-slate color constants for Tkinter widgets (BG, ACCENT, SUCCESS, DANGER, etc.) |
| `AdminApp` (Tkinter root) | `admin_app.py` | Application bootstrap — window setup, DPI, theme apply |
| `LoginFrame` | `admin_app.py` | Admin login form; auto-loads saved session on startup |
| `AdminDashboard` | `admin_app.py` | Main window with topbar, tab bar, and dynamic content area |
| `OverviewTab` | `admin_app.py` | Metrics cards: buyer/seller/order/dispute/deletion counts |
| `OrdersTab` | `admin_app.py` | Paginated order table + admin status update panel |
| `DisputesTab` | `admin_app.py` | Dispute list + resolution form with note input |
| `UsersTab` | `admin_app.py` | User list + seller verify/unverify toggle + action log |
| `AdminTeamTab` | `admin_app.py` | Team member list + invite creation + revoke actions |
| `PaymentsFinanceTab` | `admin_app.py` | Payment settlement summary dashboard |
| `BuyerSupportTab` | `admin_app.py` | Customer support summary dashboard |
| `ProductCategoryTab` | `admin_app.py` | Product review queue + category metrics |
| `LogisticsTab` | `admin_app.py` | Logistics summary + courier assignment form |

### 4.6 Chatbot Microservice — Key Modules

| Module / Function | File | Purpose |
|---|---|---|
| `gemini_model` | `trustnest_chatbot/app.py` | Gemini 2.0 Flash model instance (initialized if `GOOGLE_API_KEY` set) |
| `get_chatbot_reply(message)` | `trustnest_chatbot/app.py` | Primary dispatch — Gemini if available, else auto-reply |
| `get_auto_reply(message)` | `trustnest_chatbot/app.py` | Keyword fallback — priority-sorted by longest matching keyword |
| `LINK_FALLBACK_RESPONSES` | `trustnest_chatbot/app.py` | 14 route-aware responses (login, register, orders, disputes, etc.) |
| `FALLBACK_RESPONSES` | `trustnest_chatbot/app.py` | ~100-entry keyword dict covering shopping, payments, disputes, security |
| `POST /chatbot` | `trustnest_chatbot/app.py` | Main chatbot endpoint — accepts `{ message }`, returns `{ reply }` |
| `GET /` | `trustnest_chatbot/app.py` | Health check — returns `"TrustNest Backend is Active"` |

---

## 5. Frontend Architecture

### 5.1 Application Entry & Provider Tree

```
main.jsx
  └── App.jsx
        └── BrowserRouter
              └── AuthProvider          ← JWT state, Google OAuth, session bootstrap
                    └── ThemeProvider   ← dark/light mode (localStorage)
                          └── CurrencyProvider  ← live FX rates + conversion
                                └── CartProvider  ← shopping cart (in-memory)
                                      └── SocketProvider  ← Socket.IO lifecycle
                                            └── Routes
                                                  └── ... page components
                                            └── <Chatbot />  ← floating widget
```

### 5.2 Routing Architecture

| Route Pattern | Layout | Guard | Description |
|---|---|---|---|
| `/` | `Layout` | Public | Home page |
| `/products` | `Layout` | Public | Product catalog |
| `/products/:id` | `Layout` | Public | Product detail |
| `/cart` | `Layout` | Public | Shopping cart |
| `/login` | `Layout` | Public | Login page |
| `/register` | `Layout` | Public | Registration |
| `/forgot-password` | `Layout` | Public | Password reset request |
| `/reset-password` | `Layout` | Public | Password reset form |
| `/auth/callback` | `Layout` | Public | Google OAuth callback |
| `/checkout` | `BuyerProtectedLayout` | `buyer` role | Checkout page |
| `/orders` | `BuyerProtectedLayout` | `buyer` role | Order list |
| `/orders/:id` | `BuyerProtectedLayout` | `buyer` role | Order detail |
| `/disputes` | `BuyerProtectedLayout` | `buyer` role | Dispute management |
| `/messages` | `ProtectedLayout` | Any auth | Messaging |
| `/profile` | `ProtectedLayout` | Any auth | Profile (shared buyer/seller) |
| `/feedback` | `ProtectedLayout` | Any auth | Feedback submission |
| `/seller/onboarding` | `SellerLayout` | Auth required | Seller onboarding wizard |
| `/seller/dashboard` | `SellerProtectedLayout` | `seller` + onboarding complete | Seller home |
| `/seller/analytics` | `SellerProtectedLayout` | `seller` + onboarding complete | Analytics |
| `/seller/products` | `SellerProtectedLayout` | `seller` + onboarding complete | Product management |
| `/seller/listings` | `SellerProtectedLayout` | `seller` + onboarding complete | Listing management |
| `/seller/orders` | `SellerProtectedLayout` | `seller` + onboarding complete | Order management |
| `/seller/inventory` | `SellerProtectedLayout` | `seller` + onboarding complete | Inventory |
| `/seller/messages` | `SellerProtectedLayout` | `seller` + onboarding complete | Messaging |
| `/seller/feedback` | `SellerProtectedLayout` | `seller` + onboarding complete | Feedback |
| `/seller/appearance` | `SellerProtectedLayout` | `seller` + onboarding complete | Theme/display settings |
| `/seller/profile` | `SellerProtectedLayout` | `seller` + onboarding complete | Shared ProfilePage |

### 5.3 Context Architecture

#### `AuthContext`
- **State:** `user`, `loading`, `error`
- **Bootstrap:** On mount, reads token from `localStorage` → calls `GET /api/auth/me` → populates user state → initializes Socket.IO
- **Methods:** `login`, `register`, `logout`, `updateUser`, `refreshUser`, `handleGoogleCallback`
- **Token storage:** `localStorage` key: `authToken` (managed by `utils/authSession.js`)

#### `CurrencyContext`
- **State:** `currency` (selected ISO code), `rates` (FX rates object), `loading`
- **Data source:** `GET /api/currency/rates` — cached server-side via Redis with stale-aware response
- **Methods:** `convertPrice(amount, fromCurrency)` — converts to currently selected display currency
- **Persistence:** Selected currency stored in `localStorage`

#### `CartContext`
- **State:** `items[]` — `{ product, quantity, selectedVariant }`
- **Storage:** `localStorage` (persisted across sessions)
- **Note:** Cart is client-side only; server creates the order at checkout

#### `SocketContext`
- **Manages** Socket.IO client lifecycle — connects on login, disconnects on logout
- **Exposes** `socket` instance for child components to `useContext` and attach listeners

#### `ThemeContext`
- **State:** `theme` — `'light'` | `'dark'`
- **Persistence:** `localStorage`

### 5.4 API Service Layer (`src/services/api.js`)

Centralized typed fetch wrapper with:
- Base URL resolution (`VITE_API_BASE` env → default `/api`)
- Automatic `Authorization: Bearer <token>` injection on authenticated calls
- JSON body serialization / FormData passthrough
- Error throwing on non-2xx status with JSON error body extraction

API modules exported:
- `authAPI` — login, register, me, updateProfile, updatePassword, seller onboarding, OAuth
- `productsAPI` — list, detail, reviews
- `sellerAPI` — dashboard, products (CRUD), orders, messages, analytics, listings
- `ordersAPI` — list, detail, create, confirm receipt, tracking
- `disputesAPI` — list, get, create, evidence
- `messagesAPI` — conversations, send, attachments
- `paymentsAPI` — payment intent, confirm
- `addressesAPI` — CRUD, set default
- `feedbackAPI` — submit, mine
- `tradingAPI` — posts, comments, P2P chat, offers, contracts, payments

### 5.5 Component Hierarchy

```
Layout
├── Navbar
│   ├── BrandLogo
│   ├── Navigation links
│   ├── ThemeToggle
│   └── Auth controls (Avatar, logout)
├── <Outlet /> (page content)
└── Footer

SellerLayout
├── SellerNavbar (sidebar)
└── <Outlet />

Page Components
├── Shared UI: Button, Input, Modal, Avatar, Badge, Spinner
├── Buyer: ProductCard, EscrowBadge
├── Auth: GoogleSignInButton
└── Messages: PortalMessagesPage (shared buyer/seller)
```

---

## 6. Backend Architecture

### 6.1 Server Bootstrap Sequence

```
1. Load environment (.env via dotenv)
2. Initialize optional integrations (Stripe, AWS S3, Redis)
   └── Each fails gracefully with console warning + fallback mode
3. Create Express app + HTTP server + Socket.IO server
4. Register middleware: CORS, express.json(), express.urlencoded()
5. Register all routes (auth, products, orders, disputes, messages,
   seller, reseller, admin, trading, payments, webhooks)
6. Configure Socket.IO authentication middleware (JWT)
7. Register Socket.IO connection handler
8. Start HTTP server on PORT
9. On server ready:
   ├── Run DB health check (SELECT 1)
   ├── Run all ensure*() migration functions (idempotent)
   ├── Process due account deletions
   ├── Process expired archived products
   └── Start background interval timers
```

### 6.2 Middleware Stack

| Middleware | Purpose |
|---|---|
| `cors(corsOptions)` | Whitelist-based CORS with OAuth-aware configuration |
| `express.json()` | Parse JSON request bodies |
| `express.urlencoded()` | Parse form-encoded bodies |
| `auth` (custom) | JWT verification + DB account lookup; attaches `req.user` |
| `requireRoles(...roles)` | Role-based route guard (`buyer`, `seller`, `admin`) |
| `requireBuyerAccount` | Enforces `role === 'buyer'` |
| `requireSellerType(...types)` | Enforces `seller_type` (`business`, `reseller`) |
| `requireQualifiedSeller` | Enforces `seller_can_sell === true` |
| `requireAdminRoles(...adminRoles)` | Enforces specific admin sub-roles |
| `multer` variants | File upload parsing (product images, avatars, attachments, trading media) |

### 6.3 Route Group Organization

```
server.cjs (10,771 lines)
│
├── Config & Initialization (lines 1–152)
├── Constants & Connection Pools (lines 153–254)
├── CORS Configuration (lines 255–320)
├── App & Server Setup (lines 308–321)
├── Auth Middleware (lines 323–440)
├── Helpers & Utilities (lines 440–835)
├── Database Ensure Functions / Migrations (lines 836–1800)
│   ├── ensureUserProfileColumns()
│   ├── ensureAdminSystemTables()
│   ├── ensureTradingTables()
│   ├── ensureGoogleOAuthColumns()
│   ├── ensureProductColumns()
│   ├── ensureMessageColumns()
│   ├── ensureOrderTrackingLocationTable()
│   └── ensureFeedbackTable()
├── Background Job Functions (lines 539–835)
│   ├── processDueAccountDeletions()
│   └── processExpiredArchivedProducts()
├── Currency Exchange Rate System (lines ~1830–2400)
├── Seller Middleware & Helpers (lines 2407–2558)
├── ROUTES BLOCK (lines 2558–10600)
│   ├── Chatbot (line 2661)
│   ├── Health (line 2668)
│   ├── Currency Rates (line 2681)
│   ├── Google OAuth (lines 3416–3668)
│   ├── Auth (lines 3668–4730)
│   ├── Admin (lines 4731–6625)
│   ├── Products (lines 6626–6775)
│   ├── Seller (lines 6776–7553)
│   ├── Reseller (lines 7554–8183)
│   ├── Buyer (lines 8184–8948)
│   │   ├── Cart, Orders, Disputes, Messages
│   │   ├── Addresses, Payments, QR
│   │   └── Evidence
│   └── Trading (lines 8947–10592)
├── Socket.IO Setup (lines 10600–10680)
├── Normalize Helpers (lines 10680–10750)
└── Server Listen + Startup (lines 10750–10771)
```

### 6.4 Database Connection

```javascript
// Connection pool configuration
const db = new Pool({
  connectionString: DATABASE_URL,  // or individual PG* env vars
  host, port, database, user, password,
  ssl: { rejectUnauthorized: false }  // required for Neon/cloud postgres
});
```

All queries use parameterized `$1, $2, ...` placeholders — protected against SQL injection.

### 6.5 Error Handling Pattern

```javascript
// Standard route error pattern
try {
  // ... business logic
  return res.json({ result });
} catch (err) {
  console.error('[RouteName]', formatError(err));
  return res.status(500).json({ message: 'User-friendly error message' });
}
```

The `formatError(err)` helper normalizes error objects for structured logging.

---

## 7. Database Schema

### 7.1 Entity Relationship Overview

```
users ──────────────────────────────────────────────────────────────────┐
  │                                                                       │
  ├─< products (seller_id)                                                │
  │     └─< order_items (product_id)                                     │
  │     └─< reviews (product_id)                                         │
  │                                                                       │
  ├─< orders (buyer_id)                                                   │
  │     ├─< order_items (order_id)                                       │
  │     ├─< order_tracking (order_id)                                    │
  │     ├─< order_tracking_locations (order_id)                          │
  │     ├─< disputes (order_id)                                          │
  │     │     └── evidence_files (order_id)                              │
  │     └─< reviews (order_id)                                           │
  │                                                                       │
  ├─< conversations (buyer_id, seller_id)                                │
  │     └─< messages (conversation_id, sender_id)                        │
  │                                                                       │
  ├─< feedback_entries (user_id)                                         │
  ├─< addresses (user_id)                                                │
  ├─< admin_codes (created_by, used_by, revoked_by)                      │
  ├─< admin_invites (created_by, used_by, revoked_by)                    │
  ├─< admin_seller_actions (seller_id, admin_id)                        │
  │                                                                       │
  └─< trading_posts (seller_id)                                          │
        ├─< trading_post_comments (post_id, author_id)                   │
        └─< trading_transactions (post_id, buyer_id, seller_id,          │
                                  conversation_id)                        │
```

### 7.2 Table Definitions

#### `users`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | UUID | PK, DEFAULT gen_random_uuid() | |
| `name` | TEXT | NOT NULL | |
| `email` | TEXT | NOT NULL UNIQUE | |
| `password_hash` | TEXT | NOT NULL | bcrypt |
| `phone` | TEXT | | |
| `role` | TEXT | CHECK (buyer\|seller\|admin) | Default: buyer |
| `admin_role` | TEXT | CHECK (9 values) | NULL for non-admins |
| `admin_employee_id` | TEXT | | |
| `admin_department` | TEXT | | |
| `seller_type` | TEXT | CHECK (business\|reseller) | NULL for buyers |
| `seller_onboarding_step` | INTEGER | 1–4 | Default: 1 |
| `seller_onboarding_completed` | BOOLEAN | NOT NULL | Default: false |
| `seller_can_sell` | BOOLEAN | NOT NULL | Default: false |
| `store_name` | TEXT | | |
| `business_*` | TEXT | | address, city, country, type |
| `government_id_number` | TEXT | | |
| `business_registration_number` | TEXT | | |
| `tax_identification_number` | TEXT | | |
| `payout_method`, `payout_account` | TEXT | | |
| `preferred_currency` | TEXT | | |
| `reseller_*` | TEXT | | type, address, city, country |
| `birthdate` | DATE | | |
| `age` | INTEGER | CHECK (0–130) | |
| `sex`, `marital_status`, `lives_in` | TEXT | | |
| `avatar_url` | TEXT | | S3 URL or ui-avatars fallback |
| `google_id` | TEXT | UNIQUE | Google OAuth ID |
| `deletion_requested_at` | TIMESTAMPTZ | | |
| `deletion_scheduled_for` | TIMESTAMPTZ | | +30 days from request |
| `deleted_at` | TIMESTAMPTZ | | Permanent deletion timestamp |
| `is_verified` | BOOLEAN | NOT NULL | Default: false |
| `avg_rating` | NUMERIC(3,2) | NOT NULL | Default: 0 |
| `total_orders` | INTEGER | NOT NULL, >= 0 | Default: 0 |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | Auto-updated by trigger |

**Indexes:** `role`, `admin_role`, `google_id` (unique partial)

#### `products`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `seller_id` | UUID FK → users | |
| `name` | TEXT NOT NULL | |
| `description` | TEXT | |
| `category` | TEXT NOT NULL | Default: 'Furniture' |
| `condition` | TEXT | CHECK (NEW\|USED) |
| `price` | NUMERIC(12,2) | USD display price |
| `original_price` | NUMERIC(12,2) | Pre-discount price |
| `seller_currency` | TEXT | Seller's local currency |
| `seller_price` | NUMERIC(12,2) | Price in seller's currency |
| `discount` | INTEGER | 0–100% |
| `stock` | INTEGER | >= 0 |
| `images` | TEXT[] | Array of S3 URLs |
| `specs` | JSONB | Array of spec objects |
| `variants` | JSONB | Array of variant objects |
| `escrow_fee` | NUMERIC(12,2) | Default: 2.50 |
| `is_active` | BOOLEAN | Default: true |
| `archived_at` | TIMESTAMPTZ | Soft delete timestamp |
| `archive_expires_at` | TIMESTAMPTZ | Purge deadline |
| `purged_at` | TIMESTAMPTZ | Hard delete timestamp |
| `avg_rating`, `review_count`, `sales_count` | | Denormalized metrics |

**Indexes:** `seller_id`, `(is_active, category)`, `created_at DESC`, `sales_count DESC`, `price`, `avg_rating DESC`, `(seller_id, archived_at, archive_expires_at, purged_at)`

#### `orders`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | Human-readable order ID (not UUID) |
| `buyer_id` | UUID FK → users | |
| `status` | TEXT | 12-value lifecycle enum |
| `subtotal` | NUMERIC(12,2) | |
| `shipping` | NUMERIC(12,2) | Default: 0 |
| `escrow_fee` | NUMERIC(12,2) | Default: 0 |
| `total` | NUMERIC(12,2) | |
| `shipping_address` | JSONB | Snapshot at order time |
| `payment_method` | TEXT | Default: 'CARD' |
| `payment_intent_id` | TEXT | Stripe PI ID |
| `courier_partner` | TEXT | |
| `courier_tracking_id` | TEXT | |
| `courier_label_url` | TEXT | |
| `pickup_requested_at` | TIMESTAMPTZ | |
| `estimated_delivery_date` | TIMESTAMPTZ | |
| `delivery_proof_url` | TEXT | |

**Order Status Lifecycle:**
```
PENDING
  → PAYMENT_HELD      (Stripe payment captured)
    → CONFIRMED       (seller confirms)
      → PROCESSING
        → SHIPPED
          → OUT_FOR_DELIVERY
            → DELIVERED
              → HANDOVER_VERIFIED (QR scan confirms)
                → COMPLETED      (buyer confirms receipt)
  → CANCELLED
  → REFUNDED
  → DISPUTED         (can branch from most post-payment statuses)
```

#### `disputes`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | |
| `order_id` | TEXT FK → orders | |
| `buyer_id` | UUID FK → users | |
| `status` | TEXT | OPEN\|IN_REVIEW\|RESOLVED\|CLOSED |
| `description` | TEXT NOT NULL | |
| `resolution_note` | TEXT | Admin added |
| `resolved_by` | UUID FK → users | Admin user |

#### `conversations`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `buyer_id` | UUID FK → users | |
| `seller_id` | UUID FK → users | |
| `product_id` | UUID FK → products (nullable) | Context product |
| `order_id` | TEXT FK → orders (nullable) | Context order |
| `updated_at` | TIMESTAMPTZ | Used for inbox sorting |

**Unique constraint:** `(buyer_id, seller_id, product_id)` — prevents duplicate conversations.

#### `messages`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `conversation_id` | UUID FK → conversations | |
| `sender_id` | UUID FK → users | |
| `content` | TEXT | |
| `attachment_url` | TEXT | S3 URL |
| `attachment_type` | TEXT | MIME type |
| `attachment_name` | TEXT | Original filename |
| `is_edited` | BOOLEAN | Default: false |
| `edited_at` | TIMESTAMPTZ | |
| `deleted_at` | TIMESTAMPTZ | Soft delete |

#### `trading_posts`
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `seller_id` | UUID FK → users | |
| `title`, `description` | TEXT NOT NULL | |
| `brand`, `category` | TEXT | |
| `condition` | TEXT | like_new\|good\|fair\|poor |
| `price` | NUMERIC(12,2) | |
| `currency` | TEXT | Default: PHP |
| `fulfillment_method` | TEXT | meetup\|deliver |
| `payment_method` | TEXT | cash_on_meetup\|online_escrow |
| `location` | TEXT NOT NULL | |
| `is_trade_open` | BOOLEAN | Accepts trades |
| `status` | TEXT | active\|sold\|deleted |
| `images` | TEXT[] | |
| `video_url` | TEXT | |
| `view_count` | INTEGER | |

#### `trading_transactions`
Rich state machine table tracking the full P2P deal lifecycle. Key status values:
```
pending → contract_mismatch | contract_signed
  → awaiting_branch_selection
  → awaiting_payment_method
  → awaiting_fulfillment
  → agreement_completed
  → inspection_pending → inspection_passed | inspection_failed
  → payment_held
  → completed | disputed | cancelled
```

### 7.3 Runtime Schema Migrations

The `ensure*()` functions run on server startup (idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`). This is a pragmatic migration strategy — changes are safe to re-run but not tracked/versioned:

| Function | Manages |
|---|---|
| `ensureUserProfileColumns()` | Extended profile fields, deletion tracking, OAuth columns |
| `ensureAdminSystemTables()` | `admin_codes`, `admin_invites`, `admin_seller_actions` schema updates |
| `ensureTradingTables()` | Creates `trading_posts`, `trading_post_comments`, `trading_transactions` |
| `ensureGoogleOAuthColumns()` | Adds `google_id` to users |
| `ensureProductColumns()` | Multi-currency columns, archive columns |
| `ensureMessageColumns()` | Attachment fields, edit/delete fields |
| `ensureOrderTrackingLocationTable()` | Creates `order_tracking_locations` |
| `ensureFeedbackTable()` | Creates `feedback_entries` |

---

## 8. Authentication & Authorization

### 8.1 Standard Auth Flow

```
Client                           Server
  │                                │
  │── POST /api/auth/login ────────►│
  │   { email, password }          │
  │                                 │── SELECT user WHERE email = $1
  │                                 │── bcrypt.compare(password, hash)
  │                                 │── jwt.sign({ id, email, role, ... }, JWT_SECRET, { expiresIn: '7d' })
  │◄─ { token, user } ─────────────│
  │                                 │
  │── GET /api/auth/me ────────────►│
  │   Authorization: Bearer <token> │
  │                                 │── jwt.verify(token, JWT_SECRET)
  │                                 │── SELECT user FROM db (live DB check, not just JWT decode)
  │◄─ { user } ─────────────────── │
```

**JWT Payload:**
```json
{
  "id": "uuid",
  "email": "user@example.com",
  "role": "buyer|seller|admin",
  "adminRole": "ACCESS_CONTROL_ADMIN|null",
  "sellerType": "business|reseller|null",
  "sellerCanSell": true,
  "iat": 1234567890,
  "exp": 1235172690
}
```

**Token expiry:** 7 days. Token is stateless — no server-side session store. Logout is client-side (clear `localStorage`).

**Auth middleware** performs a live DB lookup on every authenticated request to check:
- Account exists
- Account not permanently deleted (`deleted_at IS NULL`)
- Deletion not scheduled and due (`deletion_scheduled_for`)

### 8.2 Google OAuth 2.0 Flow

```
Browser                   Express Server               Google
  │                            │                          │
  │── GET /api/auth/google ───►│                          │
  │   ?portal=buyer            │── Generate state token   │
  │                            │── Store in Redis          │
  │◄─ 302 Redirect ────────────│                          │
  │                            │                          │
  │── (follow redirect) ──────────────────────────────────►│
  │                            │                          │── Auth prompt
  │◄─ (OAuth code) ───────────────────────────────────────│
  │                            │                          │
  │── GET /api/auth/google/callback ───────────────────── ►│
  │   ?code=...&state=...       │                          │
  │                            │── Validate state (CSRF)  │
  │                            │── Exchange code for token │
  │                            │── Fetch user profile      │
  │                            │── Find or create user     │
  │                            │── Sign JWT                │
  │◄─ 302 → /auth/callback?token=... ──────────────────── │
  │                            │                          │
  │── OAuthCallbackPage reads token from URL
  │── Calls handleGoogleCallback(token)
  │── Redirects to appropriate portal home
```

**Portal-specific behavior:**
- `?portal=buyer` → creates/links buyer account
- `?portal=seller` → creates/links seller account (starts onboarding if new)
- `?portal=reseller` → creates/links reseller account

### 8.3 Password Reset Flow

```
1. POST /api/auth/forgot-password { email }
   → Generate crypto.randomBytes(32) reset token
   → SHA-256 hash stored in Redis with TTL
   → Send email (SendGrid or console) with reset URL

2. POST /api/auth/reset-password { token, newPassword }
   → Hash incoming token
   → Verify against Redis (check not expired, not used)
   → Update password_hash in DB
   → Mark token as used in Redis
   → Delete all other active tokens for user
```

### 8.4 Authorization Matrix

| Resource | Buyer | Seller (business) | Reseller | Admin | Public |
|---|---|---|---|---|---|
| Browse products | ✓ | ✓ | ✓ | ✓ | ✓ |
| Checkout / create order | ✓ | ✗ | ✗ | ✗ | ✗ |
| View own orders | ✓ | ✗ | ✗ | ✗ | ✗ |
| File dispute | ✓ | ✗ | ✗ | ✗ | ✗ |
| Manage own products | ✗ | ✓ | ✓* | ✗ | ✗ |
| Seller dashboard | ✗ | ✓ | ✓* | ✗ | ✗ |
| Admin dashboard | ✗ | ✗ | ✗ | ✓ | ✗ |
| Resolve disputes | ✗ | ✗ | ✗ | ✓ | ✗ |
| Verify sellers | ✗ | ✗ | ✗ | ✓ | ✗ |
| Create admin invites | ✗ | ✗ | ✗ | ACCESS_CONTROL_ADMIN only | ✗ |

*Reseller uses separate `/api/reseller/*` endpoints, same logic.

---

## 9. Real-Time Communication (Socket.IO)

### 9.1 Connection Authentication

Socket.IO connections are authenticated via JWT in the handshake:

```javascript
// Client
const socket = io(SERVER_URL, {
  auth: { token: localStorage.getItem('authToken') }
});

// Server middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  socket.user = jwt.verify(token, JWT_SECRET); // throws if invalid
  next();
});
```

### 9.2 Room Architecture

```
Rooms:
  user:{userId}           → Personal notifications (all auth users)
  trading:user:{userId}   → Trading-specific personal notifications
  conv:{conversationId}   → Buyer-seller conversation
  trading:chat:{convId}   → P2P trading chat
  order:{orderId}         → Order status updates
```

### 9.3 Event Catalog

**Client → Server (emit):**
| Event | Payload | Description |
|---|---|---|
| `conversation:join` | `convId` | Subscribe to conversation room |
| `conversation:leave` | `convId` | Unsubscribe from conversation room |
| `trading:join_chat` | `conversationId` | Subscribe to trading chat room |
| `trading:leave_chat` | `conversationId` | Unsubscribe from trading chat room |
| `message:send` | `{ conversationId, content }` | Send message (also persisted to DB) |
| `typing` | `{ conversationId, isTyping }` | Typing indicator broadcast |
| `order:join` | `orderId` | Subscribe to order updates |

**Server → Client (emit):**
| Event | Room | Payload | Description |
|---|---|---|---|
| `message:received` | `conv:{id}` | Message object | New message in conversation |
| `message:updated` | `conv:{id}` | Updated/deleted message | Edit or soft delete |
| `typing` | `conv:{id}` | `{ conversationId, isTyping, userId }` | Typing indicator |
| `order:updated` | `order:{id}` | `{ orderId, status }` | Order status change |
| `trading:message_new` | `trading:chat:{id}` | Message object | New P2P trade chat message |
| `trading:offer_received` | `trading:chat:{id}` + `trading:user:{id}` | Offer object | New trade offer |
| `trading:offer_accepted` | `trading:chat:{id}` + `trading:user:{id}` | Offer object | Offer accepted |
| `trading:offer_declined` | `trading:chat:{id}` + `trading:user:{id}` | Offer object | Offer declined |
| `trading:transaction_updated` | `trading:chat:{id}` + `trading:user:{*}` | Transaction object | Contract/status update |
| `trading:comment_new` | `trading:user:{sellerId}` | Comment object | New comment on post |
| `trading:payment_held` | `trading:user:{*}` | `{ transaction_id, post_id }` | Payment captured |
| `trading:payment_released` | `trading:user:{*}` | Transaction object | Payment released to seller |

---

## 10. Payment & Escrow System

### 10.1 Standard Marketplace Payment Flow

```
Buyer selects items
  │
  ▼
POST /api/payments/intent
  │ → Calculate total (subtotal + shipping + escrow_fee)
  │ → stripe.paymentIntents.create({ amount, currency })
  │ → Return { clientSecret }
  │
  ▼
Client completes Stripe Elements payment form
  │
  ▼
POST /api/payments/confirm { paymentIntentId, orderId }
  │ → Confirm with Stripe
  │ → Update order status → PAYMENT_HELD
  │ → Emit order:updated via Socket.IO
  │
  ▼
POST /api/webhooks/stripe (async)
  │ → Handle payment_intent.succeeded / failed
  │ → Update order status if needed
  │
  ▼
Seller: PATCH /api/seller/orders/:id/status
  │ → CONFIRMED → PROCESSING → SHIPPED → DELIVERED
  │ → Emit order:updated on each step
  │
  ▼
Buyer: POST /api/orders/:id/confirm-receipt
  OR
QR handover: POST /api/orders/verify-qr
  │ → Order → COMPLETED
  │ → (Escrow release to seller — future integration point)
```

### 10.2 QR Delivery Verification

```
Seller → GET /api/orders/:id/qr
  → Generates QR code containing signed order verification payload
  → Seller shows QR at delivery

Buyer → POST /api/orders/verify-qr { qrData }
  → Validates QR signature
  → Updates order to HANDOVER_VERIFIED
```

### 10.3 P2P Trading Payment Flow

```
Contract signed
  │
  ▼
POST /api/trading/payment/intent { transaction_id }
  │ → Verify transaction in agreement_completed state
  │ → stripe.paymentIntents.create
  │ → Return { clientSecret }
  │
  ▼
Client pays
  │
  ▼
Transaction → payment_held
  │ → Emit trading:payment_held to buyer + seller
  │
  ▼
POST /api/trading/payment/confirm-receipt { transaction_id }
  │ → Transaction → completed
  │ → Emit trading:payment_released
  │ → Mark trading post as sold
```

### 10.4 Stripe Integration Notes

- **Mock mode:** If `STRIPE_SECRET_KEY` not set, payment routes exist but Stripe calls are skipped. Useful for development/demo.
- **Webhook endpoint:** `POST /api/webhooks/stripe` — uses `express.raw()` middleware (raw body required for Stripe signature verification).
- **Currency:** Stripe uses smallest currency unit (cents). All amounts converted from NUMERIC(12,2).

---

## 11. File Upload Architecture

### 11.1 Multer Instances

| Instance | Max Size | Max Files | Allowed Types | Used For |
|---|---|---|---|---|
| `upload` | 100 MB | — | images, video, gif | Generic (evidence) |
| `productImageUpload` | 10 MB each | 15 | images only | Product photos |
| `messageAttachmentUpload` | 20 MB | 1 | images, video, docs, zip | Message attachments |
| `profileAvatarUpload` | 6 MB | 1 | images only | Avatar upload |
| `tradingMediaUpload` | — | 11 | images, video | Trading post media |

All use `multer.memoryStorage()` — files buffered in memory, then streamed to S3.

### 11.2 S3 Upload Pattern

```javascript
// When AWS configured:
const s3 = new AWS.S3();
await s3.upload({
  Bucket: process.env.AWS_BUCKET_NAME,
  Key: `products/${uuid()}-${filename}`,
  Body: file.buffer,
  ContentType: file.mimetype,
  ACL: 'public-read'
}).promise();

// When AWS not configured:
// Save to local ./public_uploads/ directory
// Served via express.static('/public_uploads', ...)
```

### 11.3 Avatar URL Strategy

Fallback chain:
1. User-uploaded avatar → S3 URL stored in `users.avatar_url`
2. Google profile picture → stored in `users.avatar_url` on OAuth login
3. Auto-generated → `ui-avatars.com` URL generated from name/email with a deterministic color hash

---

## 12. P2P Trading System

### 12.1 Trading Post Lifecycle

```
User creates trading post (status: active)
  │
  ├── Other users browse, filter, comment
  │
  ├── Buyer initiates P2P chat (POST /api/trading/chat)
  │     └── Creates conversation + trading_transaction (status: pending)
  │
  ├── Buyer/seller exchange messages, submit offers
  │     └── Offer accepted → still in negotiation phase
  │
  ├── CONTRACT WORKFLOW (when payment_method = online_escrow):
  │     POST /api/trading/contract/initiate (buyer submits choice A or B)
  │     POST /api/trading/contract/respond (seller submits choice A or B)
  │     → Match: contract_signed
  │     → Mismatch: contract_mismatch (can retry)
  │
  ├── BRANCH SELECTION (if contract requires inspection):
  │     POST /api/trading/chat/:id/inspection-branch
  │     → awaiting_branch_selection → branch selected
  │
  ├── PAYMENT METHOD:
  │     POST /api/trading/chat/:id/payment-method
  │     → awaiting_payment_method → payment_method selected
  │
  ├── FULFILLMENT:
  │     POST /api/trading/chat/:id/fulfillment
  │     → awaiting_fulfillment → fulfillment agreed → agreement_completed
  │
  ├── INSPECTION:
  │     POST /api/trading/inspection/:transactionId/result
  │     → inspection_pending → inspection_passed | inspection_failed
  │
  ├── PAYMENT:
  │     POST /api/trading/payment/intent
  │     → payment_held (Stripe captures funds)
  │
  └── COMPLETION:
        POST /api/trading/payment/confirm-receipt
        → completed
        Trading post → sold
```

### 12.2 Contract Types

| Contract | Description |
|---|---|
| **Type A** | Standard delivery contract — buyer receives at address |
| **Type B** | Branch inspection contract — item inspected at neutral location before purchase |

Both parties must choose the **same** contract type for it to be signed.

---

## 13. Admin System Architecture

### 13.1 Desktop Application Structure

The admin desktop app (`admin_app.py`, 5,437 lines) is structured as:

```
AdminApp (Tkinter root)
├── LoginFrame          → Email + password authentication
├── AdminDashboard      → Main application window
│   ├── Topbar          → App title, connection status, logout
│   ├── TabBar          → Department-based navigation tabs
│   └── Content Area    → Dynamic tab content panels
│       ├── OverviewTab         → Metrics dashboard
│       ├── OrdersTab           → Order monitoring + status updates
│       ├── DisputesTab         → Dispute review + resolution
│       ├── UsersTab            → User management + seller verification
│       ├── AdminTeamTab        → Team members + invite management
│       ├── PaymentsFinanceTab  → Payment settlement dashboard
│       ├── BuyerSupportTab     → Customer support dashboard
│       ├── ProductCategoryTab  → Product review + category management
│       └── LogisticsTab        → Logistics + courier assignment
```

### 13.2 API Client (urllib-based)

```python
class ApiClient:
    base_url: str  # Default: SERVER_URL env or https://trustnest-589r.onrender.com/api
    token: str | None

    def request(method, path, data=None, token=None) -> dict:
        # Uses urllib.request.urlopen — no external HTTP libs
        # Sets Authorization: Bearer header when token provided
        # Handles JSON encode/decode

    # Methods: get, post, patch, delete
```

### 13.3 Admin Registration System

**Invite-based flow (recommended):**
```
OPERATIONS / ACCESS_CONTROL_ADMIN admin
  → POST /api/admin/team/invites { email, admin_role, invite_department }
  → invite_code_hash stored in admin_invites table with TTL

New admin employee
  → POST /api/admin/register {
      name, email, password, phone,
      admin_role, admin_department,
      invite_code
    }
  → Validates invite code (hash match, not expired, not used)
  → Creates user with role='admin'
  → Marks invite as used
```

**IT bootstrap flow (legacy, for first admin):**
```
POST /api/admin/team/generate-code-it (requires IT_MASTER_PASSWORD)
  → Generates access code hash stored in admin_codes table
  → Returns plaintext code once

POST /api/admin/bootstrap-register (requires ADMIN_BOOTSTRAP_KEY env)
  → First-ever admin creation via bootstrap key
```

**Session persistence:**
- Admin JWT stored at `%APPDATA%/TrustNestAdminSystem/admin_session.json`
- Auto-reloads on app launch to skip login if session still valid

---

## 14. Chatbot Architecture

### 14.1 Dual-Mode Design

```
User sends message
  │
  ▼
Is GOOGLE_API_KEY set?
  ├── YES → Gemini 2.0 Flash API call
  │          └── ResourceExhausted? → Auto-reply fallback
  │          └── GoogleAPIError?    → Error response
  │          └── Other exception?   → Auto-reply fallback
  │
  └── NO  → Auto-reply keyword matching
              ├── Priority: URL link responses (sorted by longest keyword first)
              ├── Then: named keyword map (~100 entries)
              └── Fallback: generic help message
```

### 14.2 Integration Points

The chatbot runs in two configurations:

1. **Standalone Flask service** (`trustnest_chatbot/app.py`) — separate process on port 5000, used when Gemini AI is needed
2. **Embedded in Express** (`server.cjs` lines 2661–2668) — auto-reply only, no AI; serves as fallback if Flask service is not running

The React `<Chatbot />` component calls `POST /api/chatbot` (Express route) which handles the auto-reply inline.

---

## 15. Background Jobs

Two `setInterval`-based background jobs run every hour (configurable):

### 15.1 Account Deletion Processor

```
processDueAccountDeletions() — runs every ACCOUNT_DELETION_CHECK_INTERVAL_MS (default: 3,600,000ms)
  │
  ├── SELECT users WHERE deletion_scheduled_for <= NOW() AND deleted_at IS NULL
  └── For each due account:
        ├── Anonymize personal data (name, email, phone, address fields)
        ├── Remove avatar
        ├── Set deleted_at = NOW()
        └── Log deletion
```

Triggered by: `POST /api/auth/account-deletion/request` (sets `deletion_scheduled_for = NOW() + 30 days`)

Cancelled by: `POST /api/auth/account-deletion/cancel` (clears `deletion_requested_at` and `deletion_scheduled_for`)

Immediate: `POST /api/auth/account-deletion/delete-now`

### 15.2 Product Archive Processor

```
processExpiredArchivedProducts() — runs every PRODUCT_ARCHIVE_CHECK_INTERVAL_MS (default: 3,600,000ms)
  │
  ├── SELECT products WHERE archive_expires_at <= NOW() AND purged_at IS NULL
  └── For each expired product:
        ├── Set purged_at = NOW()
        └── Set is_active = false (hard archive)
```

Products are archived by sellers (soft delete with 30-day grace period before purge).

---

## 16. Caching Strategy (Redis)

### 16.1 Redis Fallback

When `REDIS_URL` is not configured (or connection fails), the server uses an **in-memory Map** with the same API surface. This means:
- ✅ Works in development without Redis
- ❌ Not shared across multiple server instances
- ❌ Lost on server restart
- ❌ Rate limiting not persistent

### 16.2 Redis Key Patterns

| Key Pattern | TTL | Purpose |
|---|---|---|
| `pwdreset:token:{hash}` | 1 hour | Password reset token validation |
| `pwdreset:user:{userId}` | 1 hour | One active reset per user |
| `pwdreset:used:{hash}` | 1 hour | Mark token as consumed |
| `currency:rates:{base}` | ~1 hour | Cached FX rates from external provider |
| `oauth:state:{stateToken}` | 10 minutes | Google OAuth CSRF state validation |

### 16.3 Currency Rate Caching

Exchange rates are fetched from an external provider and cached:
- **Cache key:** `currency:rates:USD` (base currency)
- **TTL:** ~1 hour
- **Stale flag:** Returned in API response so client can show "rates may be outdated"
- **Force refresh:** `GET /api/currency/rates?refresh=true`

---

## 17. API Contract Reference

### 17.1 Standard Response Shapes

**Success:**
```json
{ "user": {...} }
{ "products": [...], "total": 100, "page": 1, "totalPages": 5 }
{ "order": {...} }
{ "success": true }
```

**Error:**
```json
{ "message": "Human-readable error description" }
{ "message": "Validation error", "errors": [...] }
```

**Pagination (products, orders, etc.):**
```json
{
  "items": [...],
  "total": 247,
  "page": 2,
  "limit": 20,
  "totalPages": 13
}
```

### 17.2 Auth Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | None | Register new user |
| POST | `/api/auth/login` | None | Login |
| GET | `/api/auth/me` | JWT | Get current user |
| POST | `/api/auth/logout` | JWT | Logout (client-side token invalidation) |
| POST | `/api/auth/forgot-password` | None | Send reset email |
| POST | `/api/auth/reset-password` | None | Reset password with token |
| PUT | `/api/auth/profile` | JWT | Update profile |
| POST | `/api/auth/profile-photo` | JWT | Upload avatar |
| DELETE | `/api/auth/profile-photo` | JWT | Remove avatar |
| PUT | `/api/auth/password` | JWT | Change password |
| GET | `/api/auth/seller-onboarding` | JWT | Get onboarding state |
| PUT | `/api/auth/seller-onboarding` | JWT | Update onboarding step |
| POST | `/api/auth/account-deletion/request` | JWT | Request account deletion |
| POST | `/api/auth/account-deletion/cancel` | JWT | Cancel deletion request |
| POST | `/api/auth/account-deletion/delete-now` | JWT | Immediate deletion |
| GET | `/api/auth/google` | None | Initiate Google OAuth (`?portal=buyer\|seller\|reseller`) |
| GET | `/api/auth/google/callback` | None | Google OAuth callback |

### 17.3 Product Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/products` | None | List products (filters: `category`, `q`, `min_price`, `max_price`, `page`, `limit`) |
| GET | `/api/products/:id` | None | Product detail |
| GET | `/api/products/:id/reviews` | None | Product reviews |

### 17.4 Seller Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/seller/activate` | JWT | Activate seller account |
| GET | `/api/seller/dashboard` | JWT + seller(business) | Dashboard metrics |
| GET | `/api/seller/products` | JWT + seller(business) | List own products |
| POST | `/api/seller/products` | JWT + seller(business) + qualifiedSeller | Create product |
| PUT | `/api/seller/products/:id` | JWT + seller(business) + qualifiedSeller | Update product |
| PATCH | `/api/seller/products/:id/active` | JWT + seller(business) + qualifiedSeller | Toggle active |
| DELETE | `/api/seller/products/:id` | JWT + seller(business) + qualifiedSeller | Archive product |
| POST | `/api/seller/products/:id/restore` | JWT + seller(business) + qualifiedSeller | Restore archived |
| GET | `/api/seller/orders` | JWT + seller(business) | List orders |
| PATCH | `/api/seller/orders/:id/status` | JWT + seller(business) | Update order status |
| GET | `/api/seller/messages/conversations` | JWT + seller(business) | Conversation list |
| GET | `/api/seller/messages/conversations/:id` | JWT + seller(business) | Conversation detail |
| POST | `/api/seller/messages/conversations/:id` | JWT + seller(business) | Send message |

*(Reseller endpoints mirror seller at `/api/reseller/*`)*

### 17.5 Buyer Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/orders` | JWT + buyer | Order list |
| GET | `/api/orders/:id` | JWT + buyer | Order detail |
| GET | `/api/orders/:id/tracking-map` | JWT + buyer | GPS tracking data |
| POST | `/api/orders` | JWT + buyer | Create order |
| POST | `/api/orders/:id/confirm-receipt` | JWT + buyer | Confirm delivery |
| GET | `/api/orders/:id/qr` | JWT + buyer | Get delivery QR code |
| POST | `/api/orders/verify-qr` | JWT + buyer | Verify QR handover |
| POST | `/api/orders/:orderId/review` | JWT + buyer | Submit product review |
| GET | `/api/disputes` | JWT + buyer | List disputes |
| GET | `/api/disputes/:id` | JWT + buyer | Dispute detail |
| POST | `/api/disputes` | JWT + buyer | Open dispute |
| POST | `/api/orders/:id/evidence` | JWT + buyer | Upload evidence file |
| GET | `/api/evidence/:orderId` | JWT + buyer | Get evidence files |
| GET | `/api/messages/conversations` | JWT + buyer | Conversation list |
| POST | `/api/messages/conversations` | JWT + buyer | Start conversation |
| GET | `/api/messages/conversations/:id` | JWT + buyer | Conversation detail |
| POST | `/api/messages/conversations/:id` | JWT + buyer | Send message |
| POST | `/api/messages/conversations/:id/attachments` | JWT + buyer | Send attachment |
| PATCH | `/api/messages/:id` | JWT | Edit message |
| DELETE | `/api/messages/:id` | JWT | Delete message |
| GET | `/api/addresses` | JWT + buyer | List addresses |
| POST | `/api/addresses` | JWT + buyer | Add address |
| PUT | `/api/addresses/:id` | JWT + buyer | Update address |
| DELETE | `/api/addresses/:id` | JWT + buyer | Delete address |
| PATCH | `/api/addresses/:id/default` | JWT + buyer | Set default address |
| POST | `/api/payments/intent` | JWT + buyer | Create payment intent |
| POST | `/api/payments/confirm` | JWT + buyer | Confirm payment |
| POST | `/api/feedback` | JWT | Submit feedback |
| GET | `/api/feedback/mine` | JWT | My feedback |

### 17.6 Admin Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/admin/bootstrap-register` | Bootstrap key | First admin (legacy) |
| POST | `/api/admin/register` | None (invite code required) | Register via invite |
| GET | `/api/admin/overview` | JWT + admin | Platform metrics |
| GET | `/api/admin/orders` | JWT + admin | All orders |
| PATCH | `/api/admin/orders/:id/status` | JWT + admin | Update order status |
| GET | `/api/admin/disputes` | JWT + admin | All disputes |
| PATCH | `/api/admin/disputes/:id` | JWT + admin | Resolve dispute |
| GET | `/api/admin/users` | JWT + admin | All users |
| PATCH | `/api/admin/users/:id/verify` | JWT + admin | Toggle seller verification |
| GET | `/api/admin/team/members` | JWT + admin | Admin team list |
| GET | `/api/admin/team/invites` | JWT + admin | Admin invite list |
| POST | `/api/admin/team/invites` | JWT + admin (ACCESS_CONTROL_ADMIN) | Create invite |
| PATCH | `/api/admin/team/invites/:id/revoke` | JWT + admin (ACCESS_CONTROL_ADMIN) | Revoke invite |
| POST | `/api/admin/team/generate-code-it` | IT_MASTER_PASSWORD | Generate IT access code |
| GET | `/api/admin/payments-finance/summary` | JWT + admin | Payment/finance dashboard |
| GET | `/api/admin/buyer-support/summary` | JWT + admin | Support dashboard |
| GET | `/api/admin/product-category/summary` | JWT + admin | Product/category dashboard |
| GET | `/api/admin/product-category/products` | JWT + admin | Paginated product review |
| PATCH | `/api/admin/product-category/products/:id/review` | JWT + admin | Review product |
| GET | `/api/admin/logistics/summary` | JWT + admin | Logistics dashboard |
| POST | `/api/admin/orders/:id/logistics` | JWT + admin | Assign courier |

### 17.7 Trading Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/trading/posts` | None | Browse posts |
| POST | `/api/trading/posts` | JWT | Create post |
| GET | `/api/trading/posts/:id` | None | Post detail + comments |
| PUT | `/api/trading/posts/:id` | JWT | Edit own post |
| DELETE | `/api/trading/posts/:id` | JWT | Delete own post |
| PATCH | `/api/trading/posts/:id/status` | JWT | Mark as sold |
| GET | `/api/trading/my-posts` | JWT | Own posts |
| POST | `/api/trading/posts/:id/comments` | JWT | Add comment |
| POST | `/api/trading/posts/:id/comments/:cid/reply` | JWT | Reply to comment |
| POST | `/api/trading/posts/media` | JWT | Upload media |
| POST | `/api/trading/chat` | JWT | Create/resume P2P chat |
| GET | `/api/trading/conversations` | JWT | List trading conversations |
| GET | `/api/trading/chat/:conversationId` | JWT | Get chat messages |
| POST | `/api/trading/chat/:conversationId/message` | JWT | Send message |
| POST | `/api/trading/chat/:conversationId/offer` | JWT | Submit trade offer |
| PATCH | `/api/trading/chat/:conversationId/offer/:offerId` | JWT | Accept/decline offer |
| POST | `/api/trading/chat/:conversationId/contract` | JWT | Initiate/respond to contract |
| POST | `/api/trading/chat/:conversationId/inspection-branch` | JWT | Select inspection branch |
| POST | `/api/trading/chat/:conversationId/payment-method` | JWT | Select payment method |
| POST | `/api/trading/chat/:conversationId/fulfillment` | JWT | Select fulfillment |
| POST | `/api/trading/inspection/:transactionId/result` | JWT | Submit inspection result |
| POST | `/api/trading/payment/intent` | JWT | Create trading payment intent |
| POST | `/api/trading/payment/confirm-receipt` | JWT | Confirm receipt + release payment |
| GET | `/api/trading/orders` | JWT + buyer | Buyer's trading orders |

---

## 18. Security Architecture

### 18.1 Authentication Security

| Control | Implementation |
|---|---|
| Password hashing | bcrypt (default rounds: 10) |
| Token signing | JWT HS256, `JWT_SECRET` env var |
| Token expiry | 7 days |
| Token storage | `localStorage` (client-side) |
| OAuth CSRF | State parameter stored in Redis (10-min TTL), validated on callback |
| Live DB check | Auth middleware queries DB on every request — no stale JWT data |
| Admin domain restriction | `ADMIN_COMPANY_EMAIL_DOMAIN` env — invite emails must match |

### 18.2 Input Validation

- `express-validator` used on critical routes (registration, product creation)
- Parameterized SQL queries on all DB operations (no string interpolation)
- File type validation in Multer `fileFilter` (MIME type whitelist)
- File size limits per upload type

### 18.3 CORS Configuration

- Explicit origin whitelist (`CLIENT_ORIGIN`, `RENDER_EXTERNAL_URL`, `SERVER_URL`)
- Development: localhost pattern allowed (`/^https?:\/\/localhost:\d+$/`)
- Production: strict whitelist only
- `credentials: true` required for cookie-based flows
- Preflight cached for 24 hours (`maxAge: 86400`)

### 18.4 Known Security Gaps (Technical Debt)

| Gap | Risk | Mitigation Needed |
|---|---|---|
| No rate limiting on auth endpoints | Brute force risk | Add express-rate-limit |
| JWT stored in localStorage | XSS-accessible | Consider httpOnly cookie approach |
| No Helmet.js security headers | Missing CSP, HSTS, etc. | Add `helmet` middleware |
| No input sanitization library | Potential XSS in stored content | Add DOMPurify or similar |
| Single server file (10K+ lines) | Maintainability | Gradual route extraction |
| `IT_DEPT_PASSWORD` hardcoded in admin app | Credential exposure | Load from env only |

---

## 19. Testing Architecture

### 19.1 Test Stack

| Tool | Role |
|---|---|
| Vitest 4 | Test runner + assertion library |
| @testing-library/react | Component testing |
| @testing-library/jest-dom | DOM matchers |
| MSW (Mock Service Worker) | API mocking |
| fast-check | Property-based testing |
| jsdom | Browser environment simulation |

### 19.2 Test Categories

```
src/test/
├── unit/                   # Isolated unit tests
│   ├── Avatar.test.jsx         → Avatar component rendering
│   ├── oauthService.test.js    → Google OAuth service functions
│   └── reviewsEndpoint.test.js → Review API endpoint logic
│
├── integration/            # Cross-component / API integration
│   ├── avatarUrls.test.js          → Avatar URL resolution chain
│   ├── checkoutLocationAutofill.test.jsx → Autofill behavior
│   ├── oauthFlow.test.jsx          → Full OAuth flow simulation
│   └── sellerBusinessDisplayName.test.js → Display name logic
│
├── properties/             # Property-based / invariant tests
│   ├── adminAccessCodeValidation.test.js → Admin code validation invariants
│   ├── backwardCompatibility.test.js     → API contract backward compat
│   ├── csrfProtection.test.js            → CSRF protection properties
│   ├── dataMinimization.test.js          → PII data minimization
│   ├── errorMessageAppropriateness.test.js → Error message quality
│   ├── logoutCompleteness.test.js        → Logout cleans all state
│   ├── profilePictureValidation.test.js  → Avatar upload validation
│   ├── sessionManagement.test.js         → Session lifecycle properties
│   └── socketInitialization.test.js      → Socket init invariants
│
└── visual/
    └── AvatarDemo.jsx       → Visual regression reference
```

### 19.3 Test Configuration

```javascript
// vitest.config.js
{
  environment: 'jsdom',
  globals: true,
  setupFiles: ['./src/test/setup.js'],
  include: ['src/**/*.{test,spec}.{js,jsx}']
}
```

**Setup (`setup.js`):**
- `@testing-library/jest-dom` matchers
- `localStorage` mock
- `crypto.getRandomValues` polyfill
- `window.location` mock

---

## 20. Deployment Architecture

### 20.1 Production Topology (Render + Neon)

```
Internet
  │
  ▼
Render Web Service (trustnest)
  ├── Express serves Vite dist/ as static files (SPA fallback to index.html)
  ├── Express handles /api/* requests
  └── Socket.IO handles /socket.io/*
         │
         ▼
Neon PostgreSQL (serverless, persistent)
         │
         ▼
Redis (not provisioned in free tier — in-memory fallback active)
         │
         ▼
External: Stripe, AWS S3, Google OAuth, SendGrid (configured via env vars)
```

### 20.2 Docker Multi-Stage Build

```dockerfile
# Stage 1: Build
FROM node:20-slim AS build
ARG VITE_CHATBOT_API_URL
ARG VITE_API_BASE
ENV VITE_CHATBOT_API_URL=$VITE_CHATBOT_API_URL
ENV VITE_API_BASE=$VITE_API_BASE
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm install --include=dev
COPY . .
RUN npm run build

# Stage 2: Production
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.cjs ./
EXPOSE 3000
CMD ["node", "server.cjs"]
```

Build args `VITE_API_BASE` and `VITE_CHATBOT_API_URL` are baked into the frontend bundle at build time.

### 20.3 Static File Serving

In production (`NODE_ENV=production` or `SERVE_STATIC_BUILD=true`):
```javascript
// server.cjs serves the Vite build
app.use(express.static(path.join(__dirname, 'dist')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});
```

This enables SPA client-side routing — all non-API paths return `index.html`.

### 20.4 Health Check

```
GET /api/health
Response: {
  "status": "ok",
  "db": true,
  "timestamp": "2025-01-01T00:00:00.000Z",
  "googleOAuth": { "configured": true, "status": "ready" }
}
```

Used by Render's health check (`healthCheckPath: /api/health` in `render.yaml`).

---

## 21. Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection string |
| `JWT_SECRET` | ✅ | — | JWT signing secret |
| `CLIENT_ORIGIN` | ✅ | — | Frontend URL (for CORS + OAuth redirect) |
| `PORT` | ❌ | 4000 | Server port |
| `NODE_ENV` | ❌ | development | Environment mode |
| `SERVER_URL` | ❌ | `http://localhost:{PORT}` | Backend URL (for OAuth callback) |
| `SERVE_STATIC_BUILD` | ❌ | — | Serve Vite dist/ as static files |
| `GOOGLE_CLIENT_ID` | ❌ | — | Google OAuth app client ID |
| `GOOGLE_CLIENT_SECRET` | ❌ | — | Google OAuth app client secret |
| `STRIPE_SECRET_KEY` | ❌ | — | Stripe secret key (mock mode if absent) |
| `STRIPE_WEBHOOK_SECRET` | ❌ | — | Stripe webhook signing secret |
| `AWS_ACCESS_KEY_ID` | ❌ | — | AWS credentials |
| `AWS_SECRET_ACCESS_KEY` | ❌ | — | AWS credentials |
| `AWS_REGION` | ❌ | ap-southeast-1 | AWS region |
| `AWS_BUCKET_NAME` | ❌ | — | S3 bucket name |
| `REDIS_URL` | ❌ | — | Redis connection URL (in-memory fallback if absent) |
| `ADMIN_COMPANY_EMAIL_DOMAIN` | ❌ | — | Restrict admin email domain |
| `ADMIN_INVITE_TTL_HOURS` | ❌ | 168 | Admin invite expiry window |
| `ADMIN_BOOTSTRAP_KEY` | ❌ | — | Legacy bootstrap admin key |
| `IT_MASTER_PASSWORD` | ❌ | hardcoded | IT department panel password |
| `IT_SERVICE_EMAIL` | ❌ | — | Auto-login IT service account email |
| `IT_SERVICE_PASSWORD` | ❌ | — | Auto-login IT service account password |
| `PASSWORD_RESET_EMAIL_PROVIDER` | ❌ | console | `sendgrid` or `console` |
| `SENDGRID_API_KEY` | ❌ | — | SendGrid API key |
| `PASSWORD_RESET_EMAIL_FROM` | ❌ | — | From address for reset emails |
| `PASSWORD_RESET_EMAIL_FROM_NAME` | ❌ | TrustNest | From name for reset emails |
| `ACCOUNT_DELETION_GRACE_DAYS` | ❌ | 30 | Days before permanent deletion |
| `ACCOUNT_DELETION_CHECK_INTERVAL_MS` | ❌ | 3600000 | Deletion check interval |
| `PRODUCT_ARCHIVE_GRACE_DAYS` | ❌ | 30 | Days before archived product purge |
| `PRODUCT_ARCHIVE_CHECK_INTERVAL_MS` | ❌ | 3600000 | Archive check interval |
| `VITE_API_BASE` | ❌ | /api | Frontend API base URL (build-time) |
| `VITE_CHATBOT_API_URL` | ❌ | — | Chatbot service URL (build-time) |
| `GOOGLE_API_KEY` | ❌ | — | Gemini AI key for chatbot |
| `CHATBOT_PORT` | ❌ | 5000 | Flask chatbot service port |

---

## 22. Known Technical Debt

| Item | Category | Priority | Description |
|---|---|---|---|
| `server.cjs` is 10,771 lines | Architecture | High | Needs route extraction into modules |
| No rate limiting | Security | High | Auth endpoints vulnerable to brute force |
| No Helmet.js | Security | High | Missing standard HTTP security headers |
| JWT in localStorage | Security | Medium | Vulnerable to XSS; consider httpOnly cookies |
| `IT_DEPT_PASSWORD` hardcoded | Security | High | Should be env-only |
| No CI/CD pipeline | DevOps | Medium | No automated test/deploy workflow |
| Redis in-memory fallback | Infrastructure | Medium | Rate limits and sessions not persistent |
| No database migrations tool | Database | Medium | Schema changes managed by ensure*() functions; no versioned migrations (e.g., Flyway, node-pg-migrate) |
| Reseller portal incomplete | Feature | Medium | API routes exist but frontend routing missing |
| `trading_routes_temp.js` | Architecture | Low | Temp file suggests in-progress route refactoring |
| Single background job timer | Scalability | Low | `setInterval` not suitable for multi-instance deployment |
| No structured logging | Observability | Medium | Console.log only; no structured log format |
| No APM/monitoring | Observability | Medium | No error tracking (e.g., Sentry) |
| Windows-only admin .exe | Platform | Low | Cross-platform packaging not implemented |

---

*This document should be updated every time a new feature, architectural decision, API endpoint, table, or significant code change is introduced. See `PROJECT_OVERVIEW.md` for the product-level history and changelog.*
