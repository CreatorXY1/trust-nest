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
- `IT_SERVICE_PASSWORD=...` (optional — IT service account password; must be an active administrator account with `role = admin`)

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
- Invited employees may create/link a seller account only through their business invitation; new accounts receive a short-lived `googleTicket` that must be confirmed in a second step before the user is created and the invitation accepted
- Profile picture integration from Google
- Enhanced security with CSRF protection

### Seller Portal

Local Seller Portal entry points are:

- `http://localhost:5173/seller/login`
- `http://localhost:5173/seller/register`
- `http://localhost:5173/seller/forgot-password`

Seller password login resolves the account's active `business_memberships` record. A single membership routes directly to its business dashboard; multiple memberships return only the authorized businesses for selection. The backend rejects missing, suspended, inactive, deleted, or cross-business contexts. Existing products, orders, wallets, escrow, settlements, disputes, analytics, and conversations remain keyed by the preserved seller owner (`seller_id`); employee membership grants access without rewriting those financial relationships.

Run `scripts/migrations/20260826_seller_business_memberships.sql` against an existing database, or allow the server's idempotent startup reconciliation to create `businesses`, `business_memberships`, and `seller_invitations`. Existing seller users are backfilled as owner memberships; accounts missing reliable store identity are marked `migration_status = 'REVIEW_REQUIRED'`.

#### Trusted Devices (Remember Me)

The schema includes a `trusted_devices` table that supports "Remember me" behaviour at the OTP step. When a user completes OTP verification with "Remember me" checked, a device token is issued to the client. Only the SHA-256 hash of that token is stored, so a database breach cannot be used to bypass OTP. Tokens are scoped per `(user_id, portal)` so buyer and seller trust records are kept isolated, and each row carries an `expires_at` timestamp for automatic expiry.

**Login flow with a trusted device:** On each login attempt `AuthContext` looks up any stored device token for the given email + portal combination and forwards it to the backend alongside the credentials. If the backend recognises the device it skips OTP entirely (`trustedDevice: true` in the response) and the JWT is written to `localStorage` so the session survives a browser restart. If no valid device token is present the normal OTP challenge is shown.

**OTP verification:** After a successful OTP verification with "Remember me" checked the backend returns a `deviceToken`. `AuthContext` stores it in `localStorage` under the key `tn_dt_<portal>_<emailKey>` (where `emailKey` is the lower-cased, trimmed email) and also writes the JWT to `localStorage` for persistent sessions. Without "Remember me" the JWT is kept in `sessionStorage` only, scoping it to the tab/window lifetime.

**Normal logout** (`logout`) terminates the active session but intentionally preserves device tokens so the next login on this trusted device still skips OTP. Only the session JWT is cleared.

**Hard logout** (`logoutAll`) clears the session JWT **and** all trusted-device tokens in the browser (`tn_dt_*` keys). Use this for explicit "sign out of all devices" actions or after a forced security event.

All trusted devices for a user are also automatically revoked server-side when their credentials change — both **password reset** (via the forgot-password flow) and **password change** (from within the account) clear every device trust record across all portals. This forces a fresh OTP challenge on the next login from every previously-remembered device. The client mirrors this by calling `clearAllDeviceTokens()`, which removes every `tn_dt_*` key from `localStorage`.

**`useAuth()` context values related to trusted devices:**

| Value | Description |
|---|---|
| `login(credentials)` | Automatically includes any stored device token; skips OTP when the backend recognises the device |
| `verifyOtp(payload)` | Stores a `deviceToken` from the response when Remember Me is enabled |
| `logout()` | Clears the session JWT; preserves device tokens |
| `logoutAll()` | Clears the session JWT **and** all device tokens in this browser |

## 3. Register Admin from Desktop App (Recommended)

### A) Run Electron Admin App (Recommended - Modern)

**For Development (with hot reload):**

```bash
npm run admin:electron:dev
```

This runs the Electron app with live reloading for development and debugging.

**To Build & Run Production Electron App:**

```bash
npm run admin:electron:build
npm run admin:electron
```

### B) Legacy Python Admin App

Run Admin app:

```bash
npm run admin:app
```

---

### Admin Onboarding

Admin onboarding is invite-based:

- Any authenticated administrator can generate an invite code in **Admin Team > Create Admin Invite** (or generate an IT break-glass code with `IT_MASTER_PASSWORD`).
- Under **Model A (Unified Admin)**, all administrators hold the unified `ADMIN` role with full administrative capability. Department gating and specialized roles have been consolidated.
- Employee uses **Register Admin (Invite)** in the desktop app (Electron or Python):
  - Company email
  - Password & Employee ID
  - Invite code
- Every authenticated admin user has full access across all operational tabs (Dashboard, Orders, Disputes, Users, Seller Management, Finance & Payments, Logistics, Products & Categories, Buyer Support, Admin Team).

## 4. Optional: Promote Existing Account to Admin (Legacy Utility)

If you need emergency/manual promotion:

```bash
npm run admin:promote -- admin@email.com
```

## 5. Build Windows Admin Executable (.exe) (Legacy Python)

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
- Invited employees may be created or linked only after the invitation and exact email match are validated; for brand-new accounts this returns a short-lived `googleTicket` (plus `email` and `portal`) instead of creating the user immediately — the frontend must POST that ticket to complete registration and accept the invitation in a separate step
- Portal access validation prevents cross-portal access
- Profile picture integration from Google accounts
- Enhanced security with state validation and CSRF protection
- **OTP challenge on Google Sign-In:** When the backend requires additional verification, the OAuth callback redirects with `otpRequired=true` (plus `otpSessionId`, `maskedEmail`, and `expiresIn` query params). The callback page surfaces an OTP modal; on successful verification the user is routed to the correct portal dashboard. Dismissing the modal redirects back to the portal's login page.
- **Trusted-Device Bypass for Google Sign-In:** If the browser already holds a valid device token for the current user + portal (stored from a previous "Remember me" OTP verification), that token is forwarded to the backend when the Google OAuth flow is initiated. The backend embeds it in the Redis OAuth state (capped at 128 characters), and the callback validates it server-side via hash comparison. When the token is recognised, OTP is skipped entirely and a session is returned directly — the same `trustedDevice: true` response shape as the password-login trusted-device path. If the token is absent, invalid, or expired, execution falls through to the normal OTP challenge unchanged.
- **Save Device after Google Sign-In:** After a successful Google Sign-In where no prior device token was present — whether the backend returned a token directly (no OTP required) or the user completed an OTP challenge — the callback page prompts with a "Save Device" modal so they can trust the current device. On confirmation it calls `POST /api/auth/save-device` and stores the returned `deviceToken` via `setDeviceToken`, giving the same remembered-device behaviour as the OTP "Remember me" path. The modal is shown after OTP verification resolves (OTP modal closes first, then Save Device modal appears); declining or dismissing it continues navigation to the portal dashboard without saving the device.

### D) Optional email for Forgot Password

- Default in `render.yaml` is `PASSWORD_RESET_EMAIL_PROVIDER=console` — OTP codes are printed to server logs only.
- For real email delivery, configure one of the supported providers:

**SendGrid:**
  - `PASSWORD_RESET_EMAIL_PROVIDER=sendgrid`
  - `SENDGRID_API_KEY=...`
  - `PASSWORD_RESET_EMAIL_FROM=...`
  - `PASSWORD_RESET_EMAIL_FROM_NAME=TrustNest`

**Resend:**
  - `PASSWORD_RESET_EMAIL_PROVIDER=resend`
  - `RESEND_API_KEY=...`
  - `PASSWORD_RESET_EMAIL_FROM=...`
  - `PASSWORD_RESET_EMAIL_FROM_NAME=TrustNest`

> **Note:** When a real provider is configured, delivery failures throw an error with the HTTP status and response body included in the message. There is no silent fallback — a failed API call will surface as a visible error to help diagnose misconfigured keys or sender addresses.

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
- Admin JWT token (`role = admin`) for team/admin operations under Model A unified administration (departments and specialized admin roles are deprecated and no longer authorization boundaries).

## Auth API Endpoints

- `POST /api/auth/login` - Log in with email + password
- `POST /api/auth/verify-otp` - Verify the OTP challenge after login
- `POST /api/auth/resend-otp` - Resend the OTP to the user's email
- `POST /api/auth/save-device` *(auth required)* - Save the current device as trusted for the authenticated user; body: `{ userId, portal }` where `portal` is `"buyer"` or `"seller"`. Returns `{ deviceToken }` — same shape as the Remember Me flow. Use this after sign-in flows (e.g. Google OAuth) where OTP is bypassed but the user still wants to trust the device.
- `POST /api/auth/logout` *(auth required)* - End the active session (preserves device tokens)
- `POST /api/auth/email-verification/request` *(auth required)* - Request an email verification link
- `POST /api/auth/email-verification/verify` - Verify the email verification token

## Google OAuth API Endpoints

- `GET /api/auth/google?portal={buyer|seller}` - Initiate Google OAuth flow
- `GET /api/auth/google/callback` - Handle Google OAuth callback
- `POST /api/auth/seller/context` - Select one of the authenticated user's authorized seller businesses
- `POST /api/auth/seller/invitations` - Create a manager/staff invitation (owner or manager only)
- `POST /api/auth/seller/invitations/accept` - Accept an invitation for the authenticated account

**Seller OAuth rule:** a seller may not create a business merely by typing a company name or selecting a frontend company. The backend requires an active membership or verified-business invitation and an exact match between the entered company email and Google's verified identity.
# trust-nest
