# Project Structure

## Root
```
server.cjs          # Express + Socket.IO backend (single file, CommonJS)
schema.sql          # PostgreSQL schema — source of truth for DB structure
vite.config.js      # Vite config with Tailwind plugin and API proxy
eslint.config.js    # ESLint flat config (React hooks + refresh rules)
render.yaml         # Render deployment blueprint
Dockerfile          # Container build
.env                # Local env vars (never commit)
```

## Frontend — `src/`
```
src/main.jsx                  # React entry point
src/App.jsx                   # Root router — all routes defined here
src/index.css                 # Global styles / Tailwind base
src/App.css                   # App-level styles

src/pages/                    # One folder per feature/portal
  auth/                       # Login, Register, ForgotPassword, ResetPassword
  buyer/                      # (buyer-specific pages live under pages root)
  cart/
  checkout/
  disputes/
  feedback/
  messages/
  orders/
  products/
  profile/
  seller/                     # Seller portal pages (dashboard, products, orders, messages, profile, listings, onboarding)
  reseller/                   # Reseller portal pages (mirrors seller structure)

src/components/
  ui/                         # Shared primitives: Button, Input, Modal, Badge, Spinner
  layout/                     # Layout, ProtectedLayout, SellerLayout, ResellerLayout
  buyer/                      # Buyer-specific components (ProductCard, EscrowBadge)
  messages/                   # PortalMessagesPage shared component
  TusUploader.jsx             # Resumable upload component

src/context/
  AuthContext.jsx             # User session, login/logout/register, token in localStorage
  CartContext.jsx             # Cart state
  CurrencyContext.jsx         # Live exchange rates, formatAmount()
  SocketContext.jsx           # Socket.IO connection lifecycle

src/services/
  api.js                      # All API calls grouped by domain (authAPI, sellerAPI, ordersAPI, etc.)
  socket.js                   # Socket init/disconnect helpers

src/utils/
  formatters.js               # Date/number formatting helpers
  messages.js                 # Message utility helpers

src/constants/
  productCategories.js
  countryCurrency.js
  chatEmojis.js
```

## Backend — `server.cjs`
Single-file Express server. All routes, middleware, and helpers are in this file. Key sections:
- JWT `auth` middleware + `requireRoles` / `requireAdminRoles` guards
- Route groups: `/api/auth`, `/api/products`, `/api/orders`, `/api/seller`, `/api/reseller`, `/api/messages`, `/api/disputes`, `/api/payments`, `/api/admin`, `/api/currency`, `/api/feedback`
- Socket.IO event handlers inline
- DB schema migrations run on startup via `ensureUserProfileColumns()` and `ensureAdminSystemTables()`

## Admin App — `admin_system/`
```
admin_app.py                  # Python/Tkinter desktop app
dist/TrustNestAdminSystem.exe # Built executable (Windows)
```

## Scripts — `scripts/`
```
promote-admin.cjs             # CLI: promote a user to admin by email
query_user.cjs / .js          # CLI: query user by email
```

## Conventions
- **Pages** are colocated by portal (`seller/`, `reseller/`, `auth/`, etc.)
- **Shared UI** lives in `src/components/ui/` — use these before creating new primitives
- **API calls** always go through `src/services/api.js` — never use `fetch` directly in components
- **Auth state** is accessed via `useAuth()` hook from `AuthContext`
- **Currency formatting** uses `useCurrency()` → `formatAmount(price)`
- **Protected routes** use layout wrappers (`ProtectedLayout`, `SellerProtectedLayout`, `ResellerProtectedLayout`) — don't add auth checks inside pages
- Backend uses `db.query()` (pg Pool) directly — no ORM
- All new DB columns should be added via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for safe migrations
