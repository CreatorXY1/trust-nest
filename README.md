# TrustNest

TrustNest includes:
- Buyer web portal (React + Vite) with Google Sign-in support
- Dedicated Seller Portal (React + Vite) with company-membership authorization and Google Sign-in support
- **Governed Admin Desktop Client** (Electron + React + TypeScript)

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
- `ADMIN_COMPANY_EMAIL_DOMAIN=trustnest.com` (optional — restricts admin invitations and registrations to authorized company email domains)
- `ADMIN_INVITE_TTL_HOURS=168` (optional — invitation and access code expiration window in hours; defaults to 168 / 7 days)
- *(Note: Legacy environment variables `ADMIN_BOOTSTRAP_KEY`, `IT_MASTER_PASSWORD`, `IT_SERVICE_EMAIL`, and `IT_SERVICE_PASSWORD` are completely decommissioned. Initial platform administrators are provisioned via out-of-band CLI commands, and team governance is handled inside the Governed Electron Desktop Application).*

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

Store Hub (single sign-in for Manager, Seller, and Delivery Worker accounts) entry points are:

- `http://localhost:5173/store-hub/login`
- `http://localhost:5173/store-hub/forgot-password`
- `http://localhost:5173/store-hub/reset-password`

Store Hub password recovery is a dedicated business-account flow: it posts `portal: 'store_hub'` and only issues reset links to accounts with an active Store Hub relationship. It never targets, resets, or creates a buyer session, and the buyer `/forgot-password` + `/reset-password` flow is unchanged.

Seller password login resolves the account's active `business_memberships` record. A single membership routes directly to its business dashboard; multiple memberships return only the authorized businesses for selection. The backend rejects missing, suspended, inactive, deleted, or cross-business contexts. Existing products, orders, wallets, escrow, settlements, disputes, analytics, and conversations remain keyed by the preserved seller owner (`seller_id`); employee membership grants access without rewriting those financial relationships.

Run `scripts/migrations/20260826_seller_business_memberships.sql` against an existing database, or allow the server's idempotent startup reconciliation to create `businesses`, `business_memberships`, and `seller_invitations`. Existing seller users are backfilled as owner memberships; accounts missing reliable store identity are marked `migration_status = 'REVIEW_REQUIRED'`.

#### Trusted Devices (Remember Me)

The schema includes a `trusted_devices` table that supports "Remember me" behaviour at the OTP step. When a user completes OTP verification with "Remember me" checked, a device token is issued to the client. Only the SHA-256 hash of that token is stored, so a database breach cannot be used to bypass OTP. Tokens are scoped per `(user_id, portal)` so buyer, seller, and Store Hub (`store_hub`) trust records are kept isolated, and each row carries an `expires_at` timestamp for automatic expiry.

**"Remember me" means "trust this specific device", not "never ask for OTP".** The token is only an opaque hint sent on the next sign-in; the backend verifies it server-side against the `trusted_devices` row for that exact user and portal. A client-side boolean alone is never treated as proof of trust.

**Store Hub (Manager / Seller / Delivery Worker):** the single Store Hub login at `/store-hub/login` participates in the same mechanism under `portal = 'store_hub'`. The first sign-in that establishes trust still requires OTP; once the device is trusted, subsequent sign-ins from that device skip OTP. A new or unrecognised device always requires OTP for the same account, leaving "Remember me" unchecked never creates trust, and each account's trust state is independent. A trusted device is still rejected when its `expires_at` has passed, when the device token was revoked, or when the account's Store Hub relationship no longer resolves (the live relationship is re-checked on every trusted-device login).

**Store Hub password recovery:** `/store-hub/forgot-password` and `/store-hub/reset-password` are the dedicated business-account routes. They post `portal: 'store_hub'`, which only issues a reset link to an account holding an active Store Hub relationship, so a buyer account can never be reset through the business flow.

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

## 3. Governed Admin Desktop Application (Electron)

The TrustNest administrative client is built with **Electron 44.2.0 + React 18 + TypeScript + Vite + Tailwind CSS**, superseding the legacy Python/Tkinter client. It enforces strict multi-process isolation, OS-level credential encryption via native secure storage vaults, zero raw JWT token exposure in the UI renderer, and **Governed Model A** role-based access control.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        MAIN PROCESS (Node.js)                         │
│  - Window Lifecycle & Single Instance Lock                             │
│  - OS Secret Vault (safeStorage / DPAPI / Keychain)                   │
│  - Authenticated HTTPS API Client (Bearer Token Injection)             │
│  - Typed IPC Dispatcher & Runtime Zod Schema Validation                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ IPC (contextBridge)
┌───────────────────────────────────▼────────────────────────────────────┐
│                    PRELOAD SCRIPT (Sandboxed Bridge)                   │
│  - Context Isolation: contextBridge.exposeInMainWorld('adminApi', ...) │
│  - Zero Raw Token / File System / Process Access in Renderer           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ window.adminApi
┌───────────────────────────────────▼────────────────────────────────────┐
│                    RENDERER PROCESS (React 18 + Vite)                  │
│  - Reactive Session State Machine (Auto-recovery & 401 Eviction)       │
│  - Dynamic Role-Scoped Module Routing & Navigation Sidebar             │
│  - 10 Operational Department Module Views & Confirmation Modals       │
└────────────────────────────────────────────────────────────────────────┘
```

---

### Running & Developing the Desktop App

The Electron development runner serves the renderer locally and defaults API requests to `http://localhost:<PORT>/api`, using `PORT` from the root `.env` file (or `4000` if unset). Start the backend separately with `npm run dev:server` (or run `npm run dev` to start the web client and API together). Set `ADMIN_BACKEND_URL` in the launching shell to intentionally use a different backend; the hosted API URL in `.env` is not used as the development default. Loopback HTTP is permitted only in development; packaged/production clients still require HTTPS.

| Action | Command | Description |
|---|---|---|
| **Development Server** | `npm run admin:electron:dev` | Launches Vite renderer on port `5174` with hot module replacement (HMR), uses the local API by default, and spawns the Electron shell with automatic reload. |
| **Build Desktop Bundle** | `npm run admin:electron:build` | Rebuilds the main process, preload script, and renderer into `admin_electron/dist/`. This does not create or update an installer or executable. |
| **Run Local Compiled App** | `npm run admin:electron` | Launches Electron against `admin_electron/dist/main/index.cjs`. This runs the local compiled files without packaging them as a Windows application. |
| **Package Desktop Installers** | `npm run admin:electron:package` | Builds the bundle, then runs Electron Builder to create Windows NSIS and portable artifacts in `admin_electron/release/`. See [Build Production Admin Installers](#5-build-production-admin-installers-windows-nsis--portable). |
| **Run Desktop Test Suite** | `npm run admin:electron:test` | Runs the Electron Vitest suite configured in `admin_electron/vitest.config.ts`. Test totals depend on the current suite; this command does not build or package the application. |
| **Adversarial Governance Tests** | `npm run test:admin:governance` | Verifies Model A security invariants (`INV-A`, `INV-M`, `INV-N`, `INV-O`, `INV-P`, `INV-Q`, `INV-T`) against PostgreSQL. |

---

### Governed Model A RBAC Architecture

Administrative authority is strictly governed by a 5-layer authorization pipeline:
```text
Authentication ➔ requireActiveAssignment ➔ requireModuleAccess(moduleId) ➔ requirePermissionCheck(permission, team)
```

Authority is determined by canonical mathematical intersection — even if a database record contains unauthorized permissions or modules, the backend ignores them:
$$\text{Effective Permissions} = \text{Granted} \cap \text{CanonicalPolicy}(\text{team}, \text{role})$$
$$\text{Effective Modules} = \text{Assigned} \cap \text{CANONICAL\_MODULES}[\text{team}]$$

#### 1. Six Administrative Teams
Administrative personnel belong to exactly one functional operational team:
1. **Fulfillment & Logistics (`FULFILLMENT_AND_LOGISTICS`):** Order status tracking, courier dispatch, handover exception reviews, and shipping manifest KPIs.
2. **Trust, Safety & Resolution (`TRUST_SAFETY_AND_RESOLUTION`):** Dispute triage, buyer/seller evidence review, inquiry management, and account security enforcement.
3. **Marketplace & Catalog (`MARKETPLACE_AND_CATALOG`):** Legacy Seller approval and product catalog moderation.
4. **Store Hub & Account Operations (`STORE_HUB_AND_ACCOUNT_OPERATIONS`):** Store Hub business review and Buyer/Manager account operations.
5. **Finance & Escrow Settlement (`FINANCE_AND_ESCROW`):** Escrow management (manual release, dispute freeze, refund, partial refund, adjustment), ledger auditing, and seller payout settlements.
6. **Platform Governance (`PLATFORM_GOVERNANCE`):** Operator roster, assignment lifecycle management, invitation issuance, and code revocation.

#### 2. Three Functional Roles
- `TEAM_MEMBER`: Base operational actions within assigned department.
- `TEAM_LEADER`: Elevated departmental management, team roster access, department invites generation, and fiduciary approvals. Exactly one active Team Leader is permitted per team (`INV-M`).
- `PLATFORM_ADMINISTRATOR`: Super-administrator with global platform governance and cross-team oversight.

#### 3. Core Security Invariants
- **INV-A (Single Active Assignment):** An admin user may have at most one active assignment in `admin_assignments` (enforced via partial unique index `idx_one_active_per_admin`).
- **INV-M (Single Active Team Leader):** An operational team may have at most one active Team Leader (enforced via partial unique index `idx_one_active_team_leader_per_team`).
- **INV-N (Canonical Intersection Authority):** Rights are bounded strictly by canonical team and role definitions.
- **INV-O / INV-V (Anti-Escalation Boundaries):** Team Leaders can only manage and invite members within their own team; members cannot invite leaders or switch teams.
- **INV-P / INV-Q (Mandatory Email Binding):** Access codes and invitations must be cryptographically bound to specific company emails; generic or wild-card codes are rejected.
- **INV-T (Out-of-Band Initial Bootstrap):** The initial root Platform Administrator must be provisioned via the CLI out-of-band; unauthenticated web registration is decommissioned.

---

### Complete Operational Modules (10 Departments)

The Electron desktop application dynamically mounts and renders 10 operational modules based on effective canonical permissions:

1. **Platform Pulse & Dashboard (`dashboard`):** Real-time KPI metrics covering registered buyers, approved sellers, orders, active disputes, and account deletion queues via `GET /api/admin/overview`.
2. **Order Operations (`orders`):** Order listing, pagination, courier/handover tracking, and status progression (`PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
   > [!IMPORTANT]
   > **Job 2.5 Order-Team Safety Rule:** Ordinary order management strictly prohibits fiduciary financial transitions (`COMPLETED` / escrow release, `REFUNDED`). Escrow releases and refunds are exclusively handled through `PaymentsView.tsx` under `FINANCE_AND_ESCROW` boundaries.
3. **Dispute Resolution (`disputes`):** Dispute queue, evidence review, investigation case notes, and resolution actions (`RESOLVED_REFUND`, `RESOLVED_SELLER`, `CANCELLED`).
4. **User Directory (`users`):** Directory search, user roles, account verification toggle (`is_verified`), and profile auditing.
5. **Merchant Vetting & KYC (`sellers`):** Seller onboarding document inspection (business permits, SEC/DTI registration, government IDs), and seller approval/suspension/reinstatement (`can_sell = true` toggle).
6. **Product Catalog Moderation (`products`):** Product listing audit, category filters, approval, and flagging of prohibited/counterfeit listings.
7. **Logistics Operations (`logistics`):** Shipping manifest audits, delivery tracking updates, courier dispatch KPIs, and handover issue inspection.
8. **Buyer Support (`buyer-support`):** Customer inquiries review, ticket metrics, inquiry triage, and satisfaction resolution.
9. **Finance & Escrow Settlement (`payments`):** Full escrow financial center (manual release, dispute freeze, refund, partial refund, adjustment, ledger auditing, and seller settlement payout batches). Bound strictly to `FINANCE_AND_ESCROW` + `TEAM_LEADER` permissions.
10. **Admin Team Governance (`admin-team`):** Operator roster, team invites creation, access code activation, and assignment status management (`ACTIVE`, `SUSPENDED`, `REVOKED`). Bound to `PLATFORM_GOVERNANCE` or scoped to Team Leaders for their own team.

---

### Governed Cross-Team Collaboration (Case Dockets & RFIs)

Operators collaborate securely across department boundaries without ambient permission expansion via the `cases` module:
- **Case Dockets (`cases`):** Time-bounded contextual grants (1 to 14 days) allowing read-only access to specific order or dispute records. Includes anti-enumeration protection (uniform HTTP 404 for missing or unauthorized dockets).
- **RFIs (Requests for Information):** Formal inter-team inquiries with priority levels, compare-and-swap (CAS) concurrency control, and structured lifecycle states (`OPEN` ➔ `ACKNOWLEDGED` ➔ `RESPONDED` ➔ `RESOLVED`).
- **Private Attachment Streaming:** Magic-byte validated private file attachments (PDF, PNG, JPEG, WEBP), max 10MB, strictly isolated from public storage buckets and streamed securely through authenticated backend proxy endpoints.

---

### Administrative Onboarding & Operator Workflow

1. **Initial Platform Administrator:** If no administrator exists yet, provision a first-Platform-Administrator enrollment out-of-band with `node scripts/provision-pa-enrollment.cjs <employeeId>`. The CLI prints a one-time 10-digit enrollment credential. Use **Register with Enrollment Credential** in the Admin app to create the account and choose its password. For an account that already exists, `node scripts/designate-platform-admin.cjs <user-email>` assigns the Platform Administrator role; it does not create an account.
2. **Enrollment Provisioning:** A Team Leader provisions a `TEAM_MEMBER` for their own team; a Platform Administrator can provision a `TEAM_MEMBER` or `TEAM_LEADER` for any of the six teams in **Admin Team**. The legacy email-invitation flow is decommissioned; enrollment credentials are the supported onboarding path.
3. **Desktop Registration:** The operator launches the Electron client, chooses **Register with Enrollment Credential**, and completes registration with the employee ID, enrollment credential, identity details, and a new password.
4. **Assignment Activation:** Registration consumes the credential and creates the admin's assignment; an existing unassigned account can instead be directed to **Assignment Required** (`AssignmentRequiredView.tsx`).
5. **OS Secret Vault Storage:** Session tokens are stored exclusively in the Electron main process using `safeStorage`; the renderer never receives raw JWT credentials.
6. **Session Resiliency:** Background polling detects assignment changes (suspensions, revocations) every 5 minutes. Sessions are preserved on HTTP 403 authorization failures and cleared only on HTTP 401 unauthenticated responses.

For a local disposable test database, set `DATABASE_URL` to that local database before running the enrollment CLI. The enrollment and newly registered account are created only in the database configured for the backend/CLI; they do not copy accounts from hosted databases. The first-admin CLI refuses to issue a second enrollment when an active Platform Administrator already exists.

The legacy unauthenticated bootstrap route is decommissioned and returns HTTP 410 Gone.

---

## 4. Platform Administrator Designation & Promotion (CLI)

To designate or update Platform Administrator privileges out-of-band fulfilling Invariant **INV-T**:

```bash
# Authoritative Platform Administrator designation (with canonical modules & permissions)
node scripts/designate-platform-admin.cjs <user-email> [--force-reassign]

# Promotion shortcut (sets user role in database)
npm run admin:promote -- <user-email>
```

### Operations Performed:
- Validates user identity and email verification status (`is_verified = true`).
- Sets `users.role = 'admin'` and `users.admin_role = 'ADMIN'`.
- Atomically provisions or updates an assignment in `admin_assignments`:
  - `team = 'PLATFORM_GOVERNANCE'`
  - `functional_role = 'PLATFORM_ADMINISTRATOR'`
  - Full canonical governance modules (`['users', 'admin_team', 'dashboard', 'platform_governance', 'risk_review', 'cases']`) and permissions.
  - Runtime authorization restores this canonical permission set for active Platform Administrator assignments created before the full grant set was stored.
  - `status = 'ACTIVE'`.
- Enforces single active assignment constraints (`idx_one_active_per_admin`), safely retiring prior assignments when `--force-reassign` is specified.
- Records full audit trail entry in PostgreSQL.

> [!CAUTION]
> The legacy unauthenticated web route `POST /api/admin/bootstrap-register` is permanently decommissioned and returns `HTTP 410 Gone` (`ENDPOINT_DECOMMISSIONED`). All initial administrator provisioning must occur through this CLI tool.

---

## 5. Build Production Admin Installers (Windows NSIS & Portable)

To generate standalone, production-ready Windows installers:

```bash
npm run admin:electron:package
```

### Build Pipeline:
1. **Application Compilation:** Executes `admin_electron/scripts/build.cjs` to produce freshly compiled main process (`dist/main/index.cjs`), preload script (`dist/preload/index.cjs`), and React renderer SPA (`dist/renderer/`).
2. **Icon Processing:** Validates high-resolution application icons and converts `admin_electron/assets/icon.png` (1024x1024) into standard multi-plane `icon.ico` (256x256) via PowerShell `.NET System.Drawing`.
3. **Packaging:** Runs `electron-builder` (`admin_electron/scripts/package.cjs`) with ASAR compression and Windows targets (`nsis` and `portable`).

### Output Artifacts (`admin_electron/release/`):
- `TrustNest Admin Setup 1.0.0.exe` (~149.6 MB) — Full Windows NSIS installer wizard with start menu and desktop shortcuts, custom directory selection, and clean uninstaller.
- `TrustNest Admin 1.0.0.exe` (~149.3 MB) — Standalone portable executable requiring zero installation.
- `TrustNest Admin Setup 1.0.0.exe.blockmap` — Differential blockmap for auto-updater bandwidth optimization.

### Security & Runtime Environment:
- **Target OS:** Windows 10/11 x64 (macOS `.dmg` and Linux `.AppImage` configurations available).
- **Storage:** Stores encrypted credentials in OS vault under `%APPDATA%/TrustNest Admin/`.
- **Code Signing:** Defaults to self-contained unsigned execution (Option A). For enterprise production distribution, code-signing certificates can be configured via environment variables `CSC_LINK` (path to `.pfx`/`.p12`) and `CSC_KEY_PASSWORD`.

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

### Hosted Cloud Infrastructure Verification

To non-destructively verify the live cloud deployment (Neon PostgreSQL 17, Render Web Service, AWS S3, and Upstash Redis) without mutating any production data:

```bash
npm run verify:hosted:cloud
```

This automated verification suite (`scripts/verify-hosted-cloud-infrastructure.cjs`) tests 26 checkpoints:
- **Neon Serverless PostgreSQL 17:** TLS connection, schema integrity, Model A tables (`admin_assignments`, `case_rfis`, `case_access_grants`, `businesses`), and partial unique indexes (`idx_one_active_per_admin`, `idx_one_active_team_leader_per_team`).
- **Render Web Service:** Live HTTPS endpoint health (`/api/health`), cold-start handling, and unauthenticated boundary protection (HTTP 401 on protected admin routes).
- **Upstash Redis:** Secure TLS PING/PONG, session caching latency, and OAuth state token handling.
- **AWS S3 Cloud Storage:** IAM least-privilege scoping (`TrustNestIAM`), SigV4 cryptographic signature generation, and presigned upload/download URL generation.

## 7. Governed Admin API & IPC Architecture (Electron Desktop Client)

Administrative operations are exposed to the desktop application via context-isolated IPC channels in the preload bridge (`window.adminApi`), which map to authenticated backend endpoints guarded by the Governed Model A authorization pipeline (`requireActiveAssignment`, `requireModuleAccess`, `requirePermissionCheck`).

### Authentication & Session Management
- `POST /api/admin/login` — Administrator authentication; session JWT encrypted in OS vault (`safeStorage`).
- `POST /api/admin/register` — Invitee registration with cryptographically bound invite code.
- `GET /api/admin/assignment/me` — Fetches current operator assignment, team, role, and canonical modules.
- `POST /api/admin/assignment/accept` — Redeems an access code to activate an administrative assignment.
- `POST /api/admin/bootstrap-register` — **DECOMMISSIONED (HTTP 410 Gone)**; superseded by CLI out-of-band bootstrap `scripts/designate-platform-admin.cjs` (INV-T).

### Platform Operations & Departments (10 Modules)
- **Overview:** `GET /api/admin/overview` — Platform KPIs (buyers, sellers, orders, disputes, deletion queue).
- **Orders:** `GET /api/admin/orders` (filtering & search), `PATCH /api/admin/orders/:id/status` (operational statuses: `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`; financial transitions prohibited by Job 2.5 Safety Rule).
- **Disputes:** `GET /api/admin/disputes`, `PATCH /api/admin/disputes/:id` (evidence review, investigation notes, resolution: `RESOLVED_REFUND`, `RESOLVED_SELLER`, `CANCELLED`).
- **Users:** `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify` (user search, role filtering, verification status toggle).
- **Sellers (KYC):** `GET /api/admin/sellers`, `PATCH /api/admin/sellers/:id/approval` (business permit & ID verification, seller approval `can_sell`, suspension, reinstatement).
- **Products:** `GET /api/admin/products`, `PATCH /api/admin/products/:id/flag` (listing audit, counterfeit/prohibited moderation).
- **Logistics:** `GET /api/admin/logistics/overview`, `PATCH /api/admin/logistics/orders/:id/courier` (courier dispatch KPIs, tracking number & carrier updates).
- **Buyer Support:** `GET /api/admin/buyer-support/overview`, `GET /api/admin/buyer-support/inquiries` (support ticket queue, inquiry metrics, customer triage).
- **Finance & Escrow:** `GET /api/admin/escrow/overview`, `GET /api/admin/escrow/transactions`, `POST /api/admin/escrow/release`, `POST /api/admin/escrow/freeze`, `POST /api/admin/escrow/refund`, `POST /api/admin/escrow/adjust` (restricted to `FINANCE_AND_ESCROW` + `TEAM_LEADER`).
- **Admin Team Governance:** `GET /api/admin/team/members`, `GET /api/admin/team/invites`, `POST /api/admin/team/invites`, `PATCH /api/admin/team/invites/:id/revoke`, `PATCH /api/admin/assignments/:id/status` (restricted to `PLATFORM_GOVERNANCE` or scoped to Team Leaders for their own team).

### Cross-Team Collaboration (Case Dockets & RFIs)
- `GET /api/admin/cases` — Cross-team docket query with contextual grant projection.
- `GET /api/admin/cases/:id` — Docket detail inspection (Tier 1 ownership, Tier 2 active grant, Tier 3 governance; returns uniform HTTP 404 on unauthorized access to prevent enumeration).
- `POST /api/admin/cases/:id/grants` — Issues time-bounded (1–14 days) read-only docket grant.
- `GET /api/admin/cases/:id/rfis` — Lists structured inter-team RFIs.
- `POST /api/admin/cases/:id/rfis` — Creates new RFI between distinct operational teams.
- `PATCH /api/admin/cases/:id/rfis/:rfiId/status` — Transitions RFI status with CAS optimistic locking (`OPEN` ➔ `ACKNOWLEDGED` ➔ `RESPONDED` ➔ `RESOLVED`).
- `POST /api/admin/cases/:id/rfis/:rfiId/attachments` — Uploads magic-byte validated private attachments (PDF, PNG, JPEG, WEBP <= 10MB).
- `GET /api/admin/cases/:id/rfis/:rfiId/attachments/:attId/download` — Proxied private attachment download.

### Sandboxed Preload API Bridge (`window.adminApi`)
All desktop interactions communicate across Electron's `contextBridge` with zero raw token exposure in the renderer:
- `auth`: `login()`, `logout()`, `register()`, `getSessionStatus()`
- `assignments`: `getMyAssignment()`, `acceptCode()`
- `dashboard`: `getOverview()`
- `orders`: `getOrders()`, `updateOrderStatus()`
- `disputes`: `getDisputes()`, `updateDispute()`
- `users`: `getUsers()`, `toggleUserVerification()`
- `sellers`: `getSellers()`, `updateSellerApproval()`
- `products`: `getProducts()`, `flagProduct()`
- `logistics`: `getLogisticsOverview()`, `updateCourierInfo()`
- `buyerSupport`: `getBuyerSupportOverview()`, `getInquiries()`
- `escrow`: `getEscrowOverview()`, `getTransactions()`, `releaseEscrow()`, `freezeDispute()`, `refundEscrow()`, `adjustEscrow()`
- `team`: `getTeamMembers()`, `getInvites()`, `createInvite()`, `revokeInvite()`, `updateAssignmentStatus()`
- `collaboration`: `getCases()`, `getCaseDetails()`, `createGrant()`, `getRFIs()`, `createRFI()`, `updateRFIStatus()`, `uploadAttachment()`, `downloadAttachment()`

## 8. Auth API Endpoints

- `POST /api/auth/login` - Log in with email + password
- `POST /api/auth/verify-otp` - Verify the OTP challenge after login
- `POST /api/auth/resend-otp` - Resend the OTP to the user's email
- `POST /api/auth/save-device` *(auth required)* - Save the current device as trusted for the authenticated user; body: `{ userId, portal }` where `portal` is `"buyer"` or `"seller"`. Returns `{ deviceToken }` — same shape as the Remember Me flow. Use this after sign-in flows (e.g. Google OAuth) where OTP is bypassed but the user still wants to trust the device.
- `POST /api/auth/logout` *(auth required)* - End the active session (preserves device tokens)
- `POST /api/auth/email-verification/request` *(auth required)* - Request an email verification link
- `POST /api/auth/email-verification/verify` - Verify the email verification token

## 9. Google OAuth API Endpoints

- `GET /api/auth/google?portal={buyer|seller}` - Initiate Google OAuth flow
- `GET /api/auth/google/callback` - Handle Google OAuth callback
- `POST /api/auth/seller/context` - Select one of the authenticated user's authorized seller businesses
- `POST /api/auth/seller/invitations` - Create a manager/staff invitation (owner or manager only)
- `POST /api/auth/seller/invitations/accept` - Accept an invitation for the authenticated account

**Seller OAuth rule:** a seller may not create a business merely by typing a company name or selecting a frontend company. The backend requires an active membership or verified-business invitation and an exact match between the entered company email and Google's verified identity.
