# TrustNest Admin System (Desktop Application)

> **Document Version:** 1.1.0  
> **Created:** 2026-07-21  
> **Updated:** 2026-10-15 (Fulfillment & Logistics retirement)
> **Status:** Historical reference — implementation details below describe the retired Python/Tkinter client.
> **Current-state correction:** The active admin client is the Electron/React app in `admin_electron`. The current source removes Admin Orders, Logistics, their API/IPC contracts, and the Fulfillment & Logistics team. Sellers confirm eligible orders and start delivery from Seller Orders; worker assignment is embedded in that module. Delivery execution and evidence remain with seller/delivery-worker workflows. Current admin-team permissions are assignment-based in backend policy and do not match this document's older Model A description. The retirement migration has been applied to local `trustnest_test`; no hosted database operation is implied or verified.
> **Companion Documents:** `PROJECT_OVERVIEW.md` §3.3, `TECHNICAL_ARCHITECTURE.md`, `department-structure.md`

---

## 1. Purpose

The **TrustNest Admin System** is a standalone **Windows desktop application** used by internal staff to operate the marketplace. It is the primary operations console for order monitoring, dispute handling, seller verification, finance review, logistics coordination, and admin team onboarding.

Unlike the buyer and seller web portals, admin work happens in a dedicated desktop client that connects to the production API over HTTPS.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Language | Python 3 |
| UI | Tkinter + `ttk` (no external UI framework) |
| HTTP client | `urllib.request` (stdlib only — no `requests`) |
| Packaging | PyInstaller → single-file `.exe` |
| Session storage | JSON file on the local machine |
| Optional config | `python-dotenv` for environment variables |

**Source file:** `admin_system/admin_app.py` (~5,400 lines)

---

## 3. Deployment Model

| Aspect | Detail |
|---|---|
| Target platform | Windows (`.exe` via PyInstaller) |
| Default API | `https://trustnest-589r.onrender.com/api` (overridable via `SERVER_URL`) |
| Build command | `npm run admin:build` |
| Run from source | `npm run admin:app` |
| Output artifact | `admin_system/dist/TrustNestAdminSystem.exe` |

The desktop app does **not** embed business logic. All mutations go through the Express backend (`/api/admin/*`). The app is a thin, role-aware client.

---

## 4. Authentication & Session

### 4.1 Login

Admins authenticate with email and password via `POST /api/auth/login`. The returned JWT is stored in memory and attached as `Authorization: Bearer <token>` on subsequent requests.

### 4.2 Registration (Invite-Based)

New admin accounts are created through one of two flows:

1. **Invite registration** — Employee uses **Register Admin (Invite)** with company email, department, role, employee ID, and invite code (`POST /api/admin/register`).
2. **Bootstrap registration (legacy)** — First admin via bootstrap key (`POST /api/admin/bootstrap-register`).

Department and role on the registration form **must match** the invite or access code row in the database.

### 4.3 Session Persistence

Sessions are saved locally as JSON:

- **Windows:** `%APPDATA%\TrustNestAdminSystem\admin_session.json`
- **Linux/macOS:** `~/.TrustNestAdminSystem/admin_session.json`

On restart, a valid saved session restores the JWT and skips the login screen.

---

## 5. IT Department Panel

Before any admin team exists, the **Technology & Development** department unlocks an **IT panel** from the login screen using `IT_MASTER_PASSWORD` (env: `IT_MASTER_PASSWORD`; also validated server-side).

The IT panel can:

- Generate **10-digit access codes** bound to a target department
- Generate **6-digit employee IDs**
- Persist codes to the server via `POST /admin/team/generate-code` or `POST /admin/team/generate-code-it`

When `IT_SERVICE_EMAIL` and `IT_SERVICE_PASSWORD` are configured, the app silently logs in as the IT service account so code generation works without a separate manual login.

**Note:** IT-generated codes default to `ACCESS_CONTROL_ADMIN` role. Ongoing invite creation for all departments is handled by logged-in `TECHNOLOGY_AND_DEVELOPMENT / ACCESS_CONTROL_ADMIN` users in the **Admin Team** tab.

---

## 6. UI Architecture

### 6.1 Design

- Dark slate authority palette (`T` color class)
- Institutional blue accent — no neon or RGB animations
- `ttk.Notebook` tab strip for primary navigation
- Async API calls with a modal `LoadingOverlay` to keep the UI responsive

### 6.2 Tab Visibility (Department-Scoped RBAC)

Tabs shown depend on the logged-in admin's **department** and **role**:

| Condition | Visible tabs |
|---|---|
| `TECHNOLOGY_AND_DEVELOPMENT` + `ACCESS_CONTROL_ADMIN` | Platform Dashboard, Orders, Disputes, Users, Admin Team |
| `PRODUCT_AND_CATEGORY_MANAGEMENT` | Department Dashboard, Users (sellers) |
| `SELLER_MANAGEMENT_AND_VENDOR_RELATIONS` | Department Dashboard, Users (sellers), Disputes |
| `BUYER_SUPPORT_AND_CUSTOMER_SERVICE` | Department Dashboard, Orders, Disputes, Users (buyers) |
| `PAYMENTS_AND_FINANCE` | Department Dashboard, Orders, Disputes, Users |
| `LOGISTICS_AND_FULFILLMENT` | Department Dashboard, Orders, Disputes, Users |
| `LEGAL_AND_COMPLIANCE` | Department Dashboard, Disputes, Users |
| `MARKETING_AND_GROWTH` | Department Dashboard, Users |
| Other combinations | Department Dashboard only (generic fallback profile) |

Full platform control requires **both** the Technology & Development department **and** the Access Control Admin role — enforced in both the desktop app and the backend (`canGenerateAdminInvites`).

### 6.3 Department Dashboards

Each department gets a tailored dashboard tab when applicable:

| Department | Dashboard tab label |
|---|---|
| Product & Category Management | Product & Category |
| Seller Management & Vendor Relations | Seller Management |
| Buyer Support & Customer Service | Buyer Support |
| Payments & Finance | Payments & Finance |
| Logistics & Fulfillment | Logistics |
| Marketing & Growth | Marketing |
| Legal & Compliance | Legal & Compliance |
| Technology & Development | Generic department dashboard (full-control users use Platform Dashboard) |

Department objective text is sourced from `DEPARTMENT_PROFILES` in `admin_app.py` — see `department-roles-and-responsibilities.md`.

### 6.4 Shared Operational Tabs

| Tab | Capabilities |
|---|---|
| **Platform Dashboard** | Buyers, sellers, orders, disputes, deletion queue metrics; recent orders and disputes |
| **Orders** | Filter/search orders; update order status with notes |
| **Disputes** | Filter disputes; update status, resolution notes, linked order status |
| **Users / Buyers / Sellers** | Filter users; toggle verification; seller approval (`can_sell`); seller action logging |
| **Admin Team** | List members and invites; create/revoke invites; generate access codes |

---

## 7. API Integration

The `ApiClient` class wraps all admin endpoints. Key route groups:

| Domain | Example endpoints |
|---|---|
| Auth | `/auth/login`, `/admin/register`, `/admin/bootstrap-register` |
| Overview | `/admin/overview` |
| Orders | `/admin/orders`, `/admin/orders/:id/status`, `/admin/orders/:id/logistics` |
| Disputes | `/admin/disputes`, `/admin/disputes/:id` |
| Users & sellers | `/admin/users`, `/admin/users/:id/verify`, `/admin/sellers/:id/approval` |
| Product & category | `/admin/product-category/summary`, `/admin/product-category/products` |
| Buyer support | `/admin/buyer-support/summary` |
| Payments & finance | `/admin/payments-finance/summary` |
| Logistics | `/admin/logistics/summary` |
| Admin team | `/admin/team/members`, `/admin/team/invites`, `/admin/team/generate-code` |
| IT unlock | `/admin/it/unlock` |

Escrow force-release, freeze, refund, and adjustment actions are also available through the **web Admin Escrow Center** (`/admin/escrow` in the React SPA), gated by admin role on the backend.

---

## 8. Relationship to Other Admin Surfaces

| Surface | Role |
|---|---|
| **Admin Desktop App** | Day-to-day operations, department dashboards, team onboarding |
| **Admin Escrow Center (web)** | Financial ledger, settlements, force-release/freeze/refund/adjust |
| **Admin Disputes Page (web)** | Phase 4 dispute investigation center |

All surfaces share the same JWT admin authentication and backend RBAC.

---

## 9. Environment Variables (Desktop Client)

| Variable | Purpose |
|---|---|
| `SERVER_URL` | Backend base URL (default: production Render URL) |
| `IT_MASTER_PASSWORD` | Unlock IT panel locally and on server |
| `IT_SERVICE_EMAIL` | Auto-login service account for IT code generation |
| `IT_SERVICE_PASSWORD` | Service account password |

---

## 10. Build & Distribution

```bash
# Run from source (development)
npm run admin:app

# Build Windows executable
npm run admin:build
# → admin_system/dist/TrustNestAdminSystem.exe
```

PyInstaller spec files live in `admin_system/TrustNestAdminSystem.spec`.

---

## 11. Known Limitations

- Windows-only `.exe` packaging; cross-platform builds not yet configured
- IT master password has a hardcoded fallback in source — production deployments should always set `IT_MASTER_PASSWORD` in Render env
- Marketing and Legal dashboards are primarily operational placeholders aligned to department objectives; deep campaign/compliance tooling may extend over time

---

*Update this document when admin UI modules, tab visibility rules, API routes, or onboarding flows change.*
