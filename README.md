# TrustNest

TrustNest includes:
- Buyer web portal (React + Vite)
- Seller web portal
- Reseller web portal
- **Admin System desktop application** (Python + Tkinter)

## 1. Run Buyer/Seller/Reseller Web + API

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
- `ADMIN_COMPANY_EMAIL_DOMAIN=jeffreyautentico7@gmail` (recommended to restrict admin email domain)
- `ADMIN_INVITE_TTL_HOURS=168` (optional invite expiration window)
- `ADMIN_BOOTSTRAP_KEY=...` (legacy/optional bootstrap route only)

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
5. Redeploy.

### C) Optional email for Forgot Password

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
# trust-nest
