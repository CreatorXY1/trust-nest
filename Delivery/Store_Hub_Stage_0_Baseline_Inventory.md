# Store Hub Implementation — Stage 0 Baseline and Consumer Inventory

**Date:** 2026-09-27 (Asia/Manila)  
**Status:** Stage 0 inventory complete; Stage 1 is in progress under the approved technical plan.  
**Authority:** User-approved [revised technical implementation plan](Store_Hub_Revised_Technical_Implementation_Plan.md).  
**Scope:** Read-only repository inventory. No application code, schema, migration, runtime gate, or database was changed as part of this stage.

## 1. User-approved target boundary

Every employee of a registered business uses one Store Hub login. The authenticated identity is routed to a role-specific interface:

- Manager interface: account and business administration only; no Seller or Delivery interface access.
- Seller interface: existing Store Hub/Seller work features; no Manager or Delivery interface access.
- Delivery interface: assigned delivery work only; no Seller or Manager interface access.

These interface boundaries must also be enforced by server authorization. Hiding routes or controls in the browser is not sufficient.

## 2. Current authentication and frontend route inventory

| Surface | Current repository evidence | Store Hub change required |
|---|---|---|
| Shared account identity | `users.role` currently distinguishes global buyer/seller/admin account classes; Seller business context is added through `/api/auth/seller/context`. | Authenticate Manager, Seller, and Delivery Worker through one Store Hub login, then derive allowed role/business context server-side. Preserve Admin and buyer flows. |
| Seller login | `src/App.jsx` mounts `/seller/login`; `SellerLayout` protects Seller routes by global `role === 'seller'`, `seller_type === 'business'`, and seller context. | Retain existing Seller features but move to the Seller interface selected after Store Hub authentication; replace old global-role-only portal assumptions in the role resolution path. |
| Delivery login | Current dirty `src/App.jsx` has separate `/delivery/login` and `/delivery` routes; delivery host routing is also present. `DeliveryPortalLayout.jsx` defines separate Delivery auth/protection layouts. | This conflicts with the approved common-login model. Reconcile these files into Store Hub post-login role routing while preserving user changes and Delivery feature work. |
| Manager interface | No current Manager-specific route/layout was identified in the route inventory. | Add after backend Manager membership and permission contracts exist. |
| Seller interface | Existing Seller dashboard, catalog, orders, messages, analytics, customers, settings, delivery management, escrow, and disputes are mounted under Seller routes. | Preserve approved Seller features. Remove/deny access to escrow and any Manager/Delivery-only functions under the approved policy. |
| Delivery interface | Existing worker task page and reusable task components exist in dirty/untracked files. | Keep the worker task experience but make it a role-specific Store Hub interface after the shared login. |

## 3. Current server authorization and route inventory

### Authentication/context

- `server.cjs` `requireSellerType()` requires global seller permission and `seller_type`, resolves active `business_memberships`, selects a business from token context, and sets `req.sellerResourceOwnerId` to `businesses.seller_account_id`.
- `requireSellerMembershipRole()` compares the selected membership's current `business_role` against an allowlist.
- `POST /api/auth/seller/context` creates/selects current Seller business context.
- Current Seller invitation issuance at `POST /api/auth/seller/invitations` permits legacy OWNER/MANAGER membership and creates legacy MANAGER/STAFF invitations. `AuthService.inviteSellerEmployee()` returns the raw invitation token and Seller registration URL. This is not the approved single-use setup-code model and must be replaced or retired.
- `SellerOnboardingService` creates a business and STAFF membership during its current onboarding flow; `AuthService` also has business creation/membership paths. The current registration flow therefore does not yet guarantee the new one-Manager registration transaction.
- Target registration disposition: replace the current public Seller registration entry with Business Shop Registration for the shop registrant/initial Manager. Seller and Delivery Worker employees do not self-register; their Manager provisions their accounts and the server binds each account to that shop before login routing. This is a planned change, not a current repository capability.

### Route groups protected by current broad Seller checks

The current `requireSellerType('business')` middleware is used across:

- Seller dashboard, product create/update/archive/restore, customers, reviews.
- Orders and Seller order status route.
- Chat conversations and attachments.
- Wallet/payout-related read surface.
- Delivery task/assignment and evidence route groups.
- Seller escrow/report read routes.
- Verification and trust-score routes.
- Dispute Seller route(s).
- Seller context and invitation administration.

Each route group requires a route-by-route Manager/Seller/Delivery/Admin permission mapping. In particular, current Seller escrow read routes and `/seller/escrow` UI conflict with the approved no-escrow Store Hub policy. Admin escrow routes have separate Finance module/permission guards and remain distinct.

## 4. Current schema and persistence inventory

- `schema.sql` defines `businesses` with `seller_account_id`, `legacy_source_user_id`, business verification/status fields, and migration status.
- `business_memberships.business_role` currently permits `OWNER`, `MANAGER`, and `STAFF`; active rows have uniqueness by `(business_id,user_id)` and `(business_id,company_email)`, but no one-active-Manager constraint.
- `seller_invitations.business_role` currently permits `MANAGER` and `STAFF`; this permits additional Manager invitations and does not model Delivery Worker invitation type or setup-token lifecycle requirements.
- `seller_payout_accounts` and seller onboarding/payout review are currently keyed to seller identity.
- Commerce resources such as products, order items, seller wallets, escrow records, disputes, and analytics are substantially keyed or aggregated by `seller_id`/seller user ID. `BusinessRepository` provides a current business-to-`seller_account_id` resource-owner mapping, and `requireSellerType()` exposes that resource owner. The Store Hub implementation must preserve this resource scoping while ensuring the logged-in Seller identity—not the Manager or Delivery Worker UI—determines permitted actions.
- Existing migrations include the legacy business-membership and Seller onboarding schemas. A new migration must be additive/compatibility-aware and include a duplicate-Manager preflight before enforcing a unique-active-Manager index. Existing production data has not been inspected during this repository-only inventory.

## 5. Current role consumers requiring migration

The repository search found legacy OWNER/MANAGER/STAFF rules in:

- `BusinessRepository` business and invitation resolution, membership creation, and owner resource mapping.
- `AuthService` invitation issuance/acceptance, Seller context, and business creation.
- `SellerOnboardingService` registration and role creation.
- `DeliveryAuthorizationService`, `DeliveryTaskService`, `DeliveryEvidenceService`, and `DeliveryCapabilityService` management/execution predicates.
- `verification.routes.cjs` OWNER-only verification actions and Seller invitation route guards.
- PostgreSQL verifier scripts and unit tests asserting current roles.
- `schema.sql` and `scripts/migrations/20260826_seller_business_memberships.sql` role constraints and backfill.

These consumers are not silently mapped to new semantics. Stage 1 must preserve legacy records and introduce explicit Store Hub role semantics; later stages must migrate each authorization consumer before disabling old paths. The existing closed Delivery execution-vs-management predicate distinction remains in force.

## 6. Existing dirty work preservation

At Stage 0 start, the working tree already contained modifications to:

- `backend/src/repositories/DeliveryTaskRepository.cjs`
- `backend/src/services/DeliveryTaskService.cjs`
- `src/App.jsx`
- `src/components/layout/SellerLayout.jsx`
- `src/pages/seller/DeliveryWorkspacePage.jsx`
- `src/pages/seller/delivery-workspace.css`
- `src/services/api.js`

It also contained untracked Delivery documentation, worker components, Delivery layouts/pages, roadmap material, and `_s5_reconstructed.txt`. These files are preserved. The inventory did not reset, overwrite, stage, or commit any of them.

## 7. Stage 0 result and next gate

The target/current-state comparison is complete enough to define the Stage 1 migration foundation. No unresolved role consumer was treated as already compatible: legacy route/membership consumers, Store Hub front-end gaps, and seller-resource ownership are explicitly listed above and mapped to later stages in the approved technical plan.

**Stage 0:** COMPLETE — implementation surface and legacy compatibility boundary identified.  
**Stage 1:** NEXT — additive data-model/migration foundation plus a read-only existing-data preflight. Do not convert legacy memberships by role name. The one-active-Manager constraint must not be enforced against existing rows until the preflight identifies duplicate/conflicting cases and a reviewed resolution exists.  
**Runtime gates:** CLOSED.  
**Frozen roadmap:** Unchanged.
