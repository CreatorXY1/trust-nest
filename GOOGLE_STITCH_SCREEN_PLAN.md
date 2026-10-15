# TrustNest Google Stitch Screen Plan

## 1. Purpose and status

**Status: PLAN — no screens generated or approved yet.**

Use [Google Stitch](https://stitch.withgoogle.com/) to explore the selected Minimalism + Bento Grid + Modern SaaS direction. Treat generated screens as visual specifications, not production code. The design must preserve current TrustNest route behavior, role boundaries, business logic, API payloads, payment/escrow semantics, delivery lifecycle and Admin IPC.

Repository baseline: [`6ecedb69f211513ada8764b2d84210f8554b1f30`](https://github.com/CreatorXY1/trust-nest/commit/6ecedb69f211513ada8764b2d84210f8554b1f30).

## 2. Shared prompt preamble

Paste this shared context at the start of each screen/batch prompt, then append the screen-specific requirements:

> Design a production-minded TrustNest interface using Minimalism + Bento Grid + Modern SaaS. Use a light neutral base (#F8FAFC), white surfaces, primary blue (#2563EB), cyan accent (#06B6D4), dark slate text (#0F172A), clear neutral borders, consistent 4 px spacing multiples and an Inter-style typography system. Keep glass/translucent surfaces restrained and provide opaque, high-contrast surfaces for forms, tables, financial actions and verification content. Prefer clear hierarchy, compact but readable layouts, responsive behavior, visible focus, semantic states and reusable components. Avoid gratuitous gradients, excessive shadows, over-rounded controls, tiny metadata text and decorative charts without a job to do. Use the provided screenshot/source behavior as the product truth. Do not invent new features, change labels that encode business policy, remove guardrails, alter workflows, or imply permissions the user does not have. Include loading, empty, error, success, disabled and permission-denied states as relevant. Produce a coherent design that can be implemented in the existing React/Vite web app or the separate Electron Admin renderer.

If using an existing screenshot, explicitly state that it is the visual baseline to improve—not permission to change underlying behavior. If Stitch cannot represent an interaction, record it as a note for implementation rather than inventing functionality.

## 3. Screen batches

### Batch 0 — shared visual language
**Goal:** validate the visual system before designing full routes.

Create a token/style sheet and representative components: buttons, fields, badges, cards, tables, modal, inline alert, navigation item, product card, status timeline, loading skeleton, empty state and permission-denied state. Show light/dark variants only where the current interface supports them.

**Review gate:** approve typography, spacing, neutral surfaces, button hierarchy, status language, responsive grid and focus/contrast before proceeding.

### Batch 1 — Buyer discovery
Screens:
- Marketplace homepage
- Product listing/search results
- Product details
- Store search/results
- Cart

Must preserve search, product identity, price/discount, stock/out-of-stock states, seller attribution and add-to-cart feedback. Product images require fallback behavior. Do not introduce new purchase or seller actions.

### Batch 2 — Buyer checkout and order lifecycle
Screens:
- Checkout, address selection and payment method
- Payment setup/confirmation/error
- Order list with status filter and empty/loading/error variants
- Order details with tracking/status timeline
- Confirm receipt dialog/state
- Dispute creation and evidence upload states
- Review submission state

**Critical review gate:** keep payment, escrow, order status and dispute actions semantically explicit. Do not imply that funds are released before the current workflow confirms it. Preserve current idempotency and payment provider paths in the implementation plan.

### Batch 3 — Buyer accounts and communications
Screens:
- Login, registration, email verification, OAuth callback states
- Forgot/reset password
- Profile and feedback
- Messages/conversation list
- OTP verification and trusted-device/remember-device flow where applicable
- Session expired, portal conflict, retry and access errors

Use existing account labels and preserve the separation between Buyer and Store Hub account entry.

### Batch 4 — Store Hub entry and business registration
Screens:
- Store Hub login
- Business registration wizard: each step and validation state
- Owner email confirmation
- Invited account setup
- Manager recovery
- Password reset
- Business setup/status/unavailable state

Design the actual step sequence, field validation, field help, error banner, previous/next controls and submitted/review status. Keep employee ID login and the distinction between registering a business and setting up an invited workforce account.

### Batch 5 — Manager workspace
Screens:
- Manager home/business identity
- Verification/document status
- Workforce accounts and invitations
- Product catalog list/add/edit
- Payout overview and payout status
- Empty/loading/error/permission/unavailable states

Do not imply managers are ordinary sellers or delivery workers. Include clear business-context identity and explain disabled actions.

### Batch 6 — Seller workspace
Screens:
- Seller dashboard and analytics
- Products/listings/inventory subviews
- Seller order queue and detail
- Delivery assignment panel within seller orders
- Customers
- Messages
- Disputes
- Feedback
- Settings/profile/appearance
- Onboarding and blocked/incomplete verification states

Preserve the current seller shell/navigation, operational status rules and role-dependent restrictions. Inventory and delivery assignment may be nested views, not separate routes.

### Batch 7 — Delivery worker workspace
Screens:
- Assigned task list
- Task detail and allowed transitions
- Evidence/proof capture and upload
- Loading, empty, failure, retry, completion and access-unavailable states

Keep assignment ownership, allowed completion action, evidence requirements and status boundaries. Do not design a route/action unless source confirms it.

### Batch 8 — Admin foundation
Screens:
- Startup/splash/session check
- Login and OTP challenge states shown in current renderer
- Enrollment registration modal
- Assignment required
- Admin shell/navigation
- Dashboard loading, error and populated state

Retain explicit team/assignment context, navigation active state, offline/backend-unavailable warning and forbidden-module feedback.

### Batch 9 — Admin operational and sensitive workflows
Screens:
- User list, filters, verification and account-status dialogs
- Legacy seller action modal
- Product review
- Disputes list/detail/status dialog
- Payment/escrow sections and sensitive action confirmation
- Store Hub registration/document review
- Store Hub manager recovery
- Account transition intake, details, rationale and closeout
- Store Hub payouts nested under payment operations

For irreversible or financial actions, distinguish neutral view, draft, confirm, submitting, success, failure and forbidden states. Show reason fields where required. Do not invent broader access or make hidden operations appear available.

### Batch 10 — Admin governance and collaboration
Screens:
- Admin team members/assignments/enrollment
- Case docket/RFI states
- Attachment/evidence actions
- Permission boundary and no-access states

Preserve active assignment/team scoping and existing IPC operation contracts.

## 4. Representative screens to approve first

Before generating every screen, choose one representative screen per interface:
1. Buyer homepage or product listing.
2. Store Hub seller/manager workspace (choose one data-heavy screen such as seller orders or manager workforce).
3. Admin operational table (e.g. disputes or users).

Review the three side by side for common typography, spacing, surface, buttons and status styles. They should feel like one product family without flattening the distinct needs of consumer shopping, business operations and administrative governance.

## 5. Stitch output checklist

For each screen, record:
- Batch and screen identifier.
- Source route/file(s) at the pinned commit.
- Intended role and permitted actions.
- Reference screenshot or source-rendered view if available.
- Stitch prompt and selected output reference.
- Desktop and narrow-width variants where relevant.
- Empty/loading/error/success/disabled/permission states.
- Components that should be shared vs portal-specific.
- Interactions that must remain exactly as implemented.
- Questions requiring owner decision.
- Review status: `PROPOSED`, `NEEDS-REVISION`, `APPROVED`.

Do not treat a visually complete mockup as evidence that the corresponding interaction, API or authorization is implemented.

## 6. Screen inventory reconciliation

- **Source found, render not checked:** `VERIFIED-SOURCE`, appearance `UNKNOWN-RUNTIME`.
- **Screen visible in a screenshot but source mapping uncertain:** `PARTIAL` until the source owner/route is identified.
- **No source-confirmed workflow:** do not add it to the Stitch design as a real action; raise a decision item instead.
- **Redirect/embedded panel:** tag it as redirect/nested surface rather than inventing a standalone route.

## 7. Review gates

- [ ] Batch 0 approved before bulk screen generation.
- [ ] Three representative screens approved across Buyer, Store Hub and Admin.
- [ ] Sensitive checkout/escrow/delivery/admin action states reviewed against source.
- [ ] Role-specific navigation and disabled/denied states included.
- [ ] Screens linked back to pinned source revision.
- [ ] All required screens covered before implementation begins.
