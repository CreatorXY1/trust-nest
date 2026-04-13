# TrustNest

TrustNest includes:
- Buyer web portal (React + Vite) with Google Sign-in support
- Seller web portal with Google Sign-in support
- Reseller web portal with Google Sign-in support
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
- `IT_MASTER_PASSWORD=...` (IT Department master password — used by the desktop app to unlock the IT panel; defaults to a built-in value if not set)
- `IT_SERVICE_EMAIL=...` (optional — IT service account email; when set alongside `IT_SERVICE_PASSWORD`, the desktop app silently auto-logs in when the IT panel is unlocked so access code generation works without a separate manual login)
- `IT_SERVICE_PASSWORD=...` (optional — IT service account password; must be a `TECHNOLOGY_AND_DEVELOPMENT / ACCESS_CONTROL_ADMIN` account)

### Google OAuth (Optional)

For Google Sign-in functionality across all portals (buyer, seller, reseller):

- `GOOGLE_CLIENT_ID=...` (from Google Cloud Console)
- `GOOGLE_CLIENT_SECRET=...` (from Google Cloud Console)
- `SERVER_URL=http://localhost:4000` (for OAuth redirect URI in development)
  - For production: `SERVER_URL=https://trustnest-589r.onrender.com/`

**Features:**
- Portal-specific authentication with role validation
- Automatic account creation for new users
- Account linking for existing users
- Profile picture integration from Google
- Enhanced security with CSRF protection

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
- Users can sign in with Google on any portal (buyer/seller/reseller)
- Automatic account creation with Google profile information
- Account linking for existing users
- Portal access validation (prevents cross-portal access)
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

## Trading Market API Endpoints

- `GET /api/trading/posts` - Browse active trading posts (filters: `category`, `min_price`, `max_price`, `location`, `fulfillment_method`, `q`; pagination: `page`, `limit`)
  - Response includes `total` and `totalPages` for client-side pagination
- `POST /api/trading/posts` - Create a trading post (auth required)
- `GET /api/trading/posts/:id` - Get post detail with comments
- `PUT /api/trading/posts/:id` - Edit own post (auth required)
- `DELETE /api/trading/posts/:id` - Delete own post (auth required)
- `PATCH /api/trading/posts/:id/status` - Mark post as sold (auth required)
- `GET /api/trading/my-posts` - Get own posts across all statuses (auth required)
- `POST /api/trading/posts/:id/comments` - Add comment (auth required)
- `POST /api/trading/posts/:id/comments/:cid/reply` - Reply to comment (auth required)
- `POST /api/trading/chat` - Create or resume P2P chat for a post (auth required)
- `GET /api/trading/chat/:conversationId` - Get chat messages (auth required)
- `POST /api/trading/chat/:conversationId/message` - Send message (auth required)
- `POST /api/trading/chat/:conversationId/offer` - Submit trade offer (auth required)
- `PATCH /api/trading/chat/:conversationId/offer/:offerId` - Accept/decline trade offer (auth required)
- `POST /api/trading/contract/initiate` - Buyer initiates contract agreement (auth required)
- `POST /api/trading/contract/respond` - Seller responds to contract (auth required)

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

- `GET /api/auth/google?portal={buyer|seller|reseller}` - Initiate Google OAuth flow
- `GET /api/auth/google/callback` - Handle Google OAuth callback

**Features:**
- Portal-specific authentication with automatic role assignment
- CSRF protection via state parameter validation
- Automatic account creation or linking based on email
- Profile picture integration from Google accounts
- Enhanced error handling with user-friendly messages
# trust-nest
