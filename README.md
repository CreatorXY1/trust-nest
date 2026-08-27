# TrustNest

TrustNest includes:
- Buyer web portal (React + Vite) with Google Sign-in support
- Dedicated Seller Portal (React + Vite) with company-membership authorization and Google Sign-in support
- **Admin System desktop application** (Python + Tkinter)

## 1. Run Buyer/Seller Web + API

```bash
npm install
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:4000`

## 2. Prepare Database

Import `schema.sql` into PostgreSQL, then configure `.env`:

- `DATABASE_URL=postgresql://...`
- `JWT_SECRET=...`
- `CLIENT_ORIGIN=http://localhost:5173` (buyer web origin)
- `SELLER_CLIENT_ORIGIN=http://localhost:5173` (seller origin; use a separate configured origin when deployed separately)
- `ADMIN_COMPANY_EMAIL_DOMAIN=jeffreyautentico7@gmail` (recommended to restrict admin email domain)
- `ADMIN_INVITE_TTL_HOURS=168` (optional invite expiration window)
- `ADMIN_BOOTSTRAP_KEY=...` (legacy/optional bootstrap route only)
- `IT_MASTER_PASSWORD=...` (IT Department master password — used by the desktop app to unlock the IT panel; defaults to a built-in value if not set)
- `IT_SERVICE_EMAIL=...` (optional — IT service account email; when set alongside `IT_SERVICE_PASSWORD`, the desktop app silently auto-logs in when the IT panel is unlocked so access code generation works without a separate manual login)
- `IT_SERVICE_PASSWORD=...` (optional — IT service account password; must be a `TECHNOLOGY_AND_DEVELOPMENT / ACCESS_CONTROL_ADMIN` account)

### Google OAuth (Optional)

For Google Sign-in functionality across the Buyer and Seller Portals:

- `GOOGLE_CLIENT_ID=...` (from Google Cloud Console)
- `GOOGLE_CLIENT_SECRET=...` (from Google Cloud Console)
- `SERVER_URL=http://localhost:4000` (for OAuth redirect URI in development)
  - For production: `SERVER_URL=https://trustnest-589r.onrender.com/`

**Features:**
- Buyer and Seller Portal authentication remain separate; Seller Portal access resolves an active backend business membership
- Seller Google sign-in requires a pre-authorized company email and an exact match with Google's verified email
- New seller businesses complete the five-step Davao City seller registration and verification flow; seller and marketplace financial values are fixed to PHP
- Invited employees may create/link a seller account only through their business invitation
- Profile picture integration from Google
- Enhanced security with CSRF protection

### Seller Portal

Local Seller Portal entry points are:

- `http://localhost:5173/seller/login`
- `http://localhost:5173/seller/register`
- `http://localhost:5173/seller/forgot-password`

Seller password login resolves the account's active `business_memberships` record. A single membership routes directly to its business dashboard; multiple memberships return only the authorized businesses for selection. The backend rejects missing, suspended, inactive, deleted, or cross-business contexts. Existing products, orders, wallets, escrow, settlements, disputes, analytics, and conversations remain keyed by the preserved seller owner (`seller_id`); employee membership grants access without rewriting those financial relationships.

Run `scripts/migrations/20260826_seller_business_memberships.sql` against an existing database, or allow the server's idempotent startup reconciliation to create `businesses`, `business_memberships`, and `seller_invitations`. Existing seller users are backfilled as owner memberships; accounts missing reliable store identity are marked `migration_status = 'REVIEW_REQUIRED'`.

## 3. Register Admin from Desktop App (Recommended)

Run Admin app:

```bash
npm run admin:app
```

Admin onboarding is invite-based:

- Operations access-control admin (`ACCESS_CONTROL_ADMIN`) generates invite code in **Admin Team > Create Admin Invite**
- Access control selects both:
  - `Department` (OPERATIONS / PAYMENTS / ESCROW / DISPUTE_RESOLUTION / TRUST_AND_SAFETY / CUSTOMER_SUPPORT)
  - `Role` (selected independently based on assigned responsibility)
- Employee uses **Register Admin (Invite)** in desktop app:
  - Company email
  - Department + role (must match invite)
  - Invite code

The app provides:
- Overview metrics (buyers/sellers/orders/disputes/deletion queue)
- Order monitoring + admin status updates
- Dispute monitoring + resolution updates
- User monitoring + seller verification toggles
- Admin team management (members + invite-based admin onboarding)

## 4. Optional: Promote Existing Account to Admin (Legacy Utility)

If you need emergency/manual promotion:

```bash
npm run admin:promote -- admin@email.com
```

## 5. Build Windows Admin Executable (.exe)

Build:

```bash
npm run admin:build
```

Output executable:

- `admin_system/dist/TrustNestAdminSystem.exe`

You can run the generated `.exe` directly on Windows.

## 6. Free Deployment (Render + Neon)

This repo includes `render.yaml` so you can deploy one free Render web service that serves both:
- API (`/api/*`)
- Frontend SPA (`/`)

### A) Create free Neon Postgres

1. Create a project on Neon and copy its connection string.
2. Run `schema.sql` in Neon SQL Editor.

### B) Deploy on Render (free)

1. Push this repo to GitHub.
2. In Render, choose **New > Blueprint** and connect your repo.
3. Render reads `render.yaml` and creates service `trustnest`.
4. Set required environment variables in Render:
   - `DATABASE_URL=postgresql://...` (from Neon)
   - `CLIENT_ORIGIN=https://<your-render-service>.onrender.com`
   - `SELLER_CLIENT_ORIGIN=https://<your-render-service>.onrender.com` (or the separately deployed Seller Portal origin)
   - `SERVER_URL=https://<your-render-service>.onrender.com` (for Google OAuth)
   - `GOOGLE_CLIENT_ID=...` (optional, for Google Sign-in)
   - `GOOGLE_CLIENT_SECRET=...` (optional, for Google Sign-in)
5. Redeploy.

### C) Optional: Google OAuth Setup

For Google Sign-in functionality:

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/)
2. Enable the Google+ API (or Google Identity API)
3. Create OAuth 2.0 credentials (Web application)
4. Configure authorized origins:
   - Development: `http://localhost:5173` and `http://localhost:4000`
   - Production: `https://<your-render-service>.onrender.com`
5. Configure authorized redirect URIs:
   - Development: `http://localhost:4000/api/auth/google/callback`
   - Production: `https://<your-render-service>.onrender.com/api/auth/google/callback`
6. Set environment variables in Render:
   - `GOOGLE_CLIENT_ID=...`
   - `GOOGLE_CLIENT_SECRET=...`
   - `SERVER_URL=https://<your-render-service>.onrender.com`

**Google OAuth Features:**
- Buyers can sign in with Google through the Buyer Portal
- Seller Google sign-in requires an authorized company email entered before redirecting to Google
- The callback compares Google's verified email to the server-stored membership or invitation email; `login_hint` is not authorization
- Invited employees may be created or linked only after the invitation and exact email match are validated
- Portal access validation prevents cross-portal access
- Profile picture integration from Google accounts
- Enhanced security with state validation and CSRF protection

### D) Optional email for Forgot Password

- Default in `render.yaml` is `PASSWORD_RESET_EMAIL_PROVIDER=console`.
- For real email delivery, set:
  - `PASSWORD_RESET_EMAIL_PROVIDER=sendgrid`
  - `SENDGRID_API_KEY=...`
  - `PASSWORD_RESET_EMAIL_FROM=...`
  - `PASSWORD_RESET_EMAIL_FROM_NAME=TrustNest`

### Free-tier notes (important)

- Render free web services spin down after inactivity and may take around a minute to wake.
- Render free web services use an ephemeral filesystem.
- Neon free plan is persistent and free (with plan limits), so use Neon for your production database.

## Admin API Endpoints (used by Python app)

- `POST /api/admin/bootstrap-register`
- `POST /api/admin/register`
- `GET /api/admin/overview`
- `GET /api/admin/orders`
- `PATCH /api/admin/orders/:id/status`
- `GET /api/admin/disputes`
- `PATCH /api/admin/disputes/:id`
- `GET /api/admin/users`
- `PATCH /api/admin/users/:id/verify`
- `GET /api/admin/team/members`
- `GET /api/admin/team/invites`
- `POST /api/admin/team/invites`
- `PATCH /api/admin/team/invites/:id/revoke`

All require:
- Admin JWT token (`role = admin`) for team/admin operations
- Operations department membership (`admin_department = OPERATIONS`) and role `ACCESS_CONTROL_ADMIN` to create/revoke admin invite codes

## Google OAuth API Endpoints

- `GET /api/auth/google?portal={buyer|seller}` - Initiate Google OAuth flow
- `GET /api/auth/google/callback` - Handle Google OAuth callback
- `POST /api/auth/seller/context` - Select one of the authenticated user's authorized seller businesses
- `POST /api/auth/seller/invitations` - Create a manager/staff invitation (owner or manager only)
- `POST /api/auth/seller/invitations/accept` - Accept an invitation for the authenticated account

**Seller OAuth rule:** a seller may not create a business merely by typing a company name or selecting a frontend company. The backend requires an active membership or verified-business invitation and an exact match between the entered company email and Google's verified identity.
# trust-nest
