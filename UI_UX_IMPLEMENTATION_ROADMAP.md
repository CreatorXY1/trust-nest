# TrustNest UI/UX Implementation Roadmap

## 1. Control

- Repository: [CreatorXY1/trust-nest](https://github.com/CreatorXY1/trust-nest)
- Source baseline: [`6ecedb69f211513ada8764b2d84210f8554b1f30`](https://github.com/CreatorXY1/trust-nest/commit/6ecedb69f211513ada8764b2d84210f8554b1f30)
- Status: **Planning / source inventory**
- Code implementation: **Not authorized by this plan**
- All gates must use `PASS`, `FAIL`, or `UNKNOWN`; lack of evidence is not a pass.

## 2. Operating rules

1. Treat source code at the pinned baseline as the route/workflow reference. Existing documents are context until reconciled with source.
2. Do not redesign a hidden or unverified workflow based only on assumptions or screenshots.
3. Keep business logic, request/response payloads, API paths, backend authorization, checkout/payment providers, escrow state, order state transitions, delivery ownership/evidence, session behavior and Electron IPC contracts unchanged in visual-only work.
4. Do not combine Manager, Seller, Delivery Worker, Buyer and Admin permissions because their screens are being styled consistently.
5. One logical workstream owns a given file at a time. Parallel agents can perform separate read-only audits; they should not write overlapping files.
6. Capture the baseline test results before any implementation batch. If tests cannot run, record the exact reason as UNKNOWN and do not claim regression verification.
7. Use narrow pull requests with screenshots, acceptance evidence and a clear rollback path.

## 3. Phased plan

| Phase | Work | Deliverable | Exit gate |
|---|---|---|---|
| 0. Baseline pin | Freeze repository ref and identify app roots; establish evidence rules | Baseline commit and source map | PASS when all work references the same SHA |
| 1. Route/component inventory | Map routes, guards, page components, nested subviews, reusable components and styles | `UI_UX_BASELINE_INVENTORY.md` | PASS when route and component listings are reconciled to source |
| 2. Workflow boundary audit | Trace important click/action → handler → context/service → API/IPC → visible outcome; separate UI guard from backend policy | [UI_UX_WORKFLOW_DEPENDENCY_MAP.md](https://github.com/CreatorXY1/trust-nest/blob/docs/ui-ux-baseline-inventory/UI_UX_WORKFLOW_DEPENDENCY_MAP.md) plus regression list | PASS when high-risk actions have source paths and preservation assertions; runtime outcomes still need verification |
| 3. Runtime visual baseline | Render major screens/roles, collect screenshots, states and responsive evidence; check light/dark behavior | Screen-state checklist and annotated evidence | PASS when every target screen family has evidence; otherwise UNKNOWN |
| 4. Design system approval | Choose tokens, typography, spacing, component state patterns and theme rules | `UI_UX_DESIGN_SYSTEM.md` | PASS after owner approval and contrast/responsive review |
| 5. Stitch exploration | Design token sheet, then one representative screen per interface; revise before bulk generation | `GOOGLE_STITCH_SCREEN_PLAN.md` plus approved screen references | PASS when representative designs approved across all interfaces |
| 6. Complete Stitch coverage | Generate all inventoried screen families and required interaction states | Screen register with approval status | PASS when no in-scope route/view is unaccounted for |
| 7. Implementation foundation | Implement tokens and safe shared primitives in a dedicated branch; do not yet redesign every page | Narrow foundation PR | PASS when no workflow regressions and representative screens match approved designs |
| 8. Portal-by-portal implementation | Batch buyer discovery, buyer lifecycle, Store Hub, delivery, then Admin operational/governance screens | Small reviewable PRs per batch | PASS per batch only after tests and workflow preservation checks |
| 9. Final regression and release | Test routes, roles, keyboard access, responsive layouts, critical actions and visual differences | Final UI/UX validation report | All required checks PASS; unresolved items remain UNKNOWN/blocked |

## 4. Recommended build order after approval

### Group A — shared foundation
Implement semantic tokens, typography, spacing, focus treatment, buttons, fields, alerts, status badges, cards, tables and modal contracts. Do not replace all legacy CSS at once. Map legacy variables into the new semantic layer, then retire old rules only after reference searches and regression tests.

### Group B — Buyer
1. Public header and shared shell.
2. Homepage, product list, product detail and store search.
3. Cart and checkout.
4. Orders, tracking, dispute and evidence states.
5. Account, messaging and feedback screens.

Checkout and order lifecycle are high-risk; do not merge their work with general landing page styling.

### Group C — Store Hub
1. Shared Store Hub login, registration, invited account setup and recovery.
2. Manager workspace and verification/workforce/catalog/payout panels.
3. Seller dashboard/products/orders and nested delivery assignment.
4. Delivery worker task list/detail/evidence/completion.
5. Remaining messages, disputes, feedback and settings.

Keep Manager/Seller/Delivery role-specific layouts and guards explicit.

### Group D — Admin Electron
1. Auth/startup/assignment states and shared shell.
2. Dashboard, users and low-risk list/view screens.
3. Seller/product/dispute review flows.
4. Store Hub registration/document/account-transition workflows.
5. Payments/escrow and remaining governance/collaboration modules.

Sensitive administrative screens should receive their own acceptance review. Do not change the renderer/main/preload trust boundary to make visual implementation easier.

## 5. Regression gates by feature

| Feature area | Minimum preservation checks |
|---|---|
| Route and session | Route resolves, unauthenticated redirect, role mismatch, access mode, session expiration, portal conflict |
| Buyer checkout | Empty cart, address missing, validation, repeated submit/idempotency, each configured payment path, payment failure, success only after expected result |
| Buyer order lifecycle | Status display, tracking updates, receipt confirmation, dispute freeze flow, evidence upload errors/retry |
| Seller order/delivery | Eligible and ineligible statuses, multi-business order behavior, assignment permissions, success/error refresh |
| Store Hub registration | Wizard step progression, field validation, document upload, owner confirmation, submission/review/status, recovery |
| Manager workforce/catalog/payout | Business scope, validation, empty/loading/error states, action feedback, forbidden responses |
| Admin auth/governance | Assignment required, module scoping, 401 vs 403 handling, connectivity warning, no-access state |
| Admin sensitive actions | Correct action/type, confirmation text, required reason, no double submission, safe failure state, server-authoritative result |
| Responsive/accessibility | Keyboard-only operation, focus visibility, labels/errors, 200% zoom or narrow viewport, reduced motion, contrast |

Tests should assert workflow invariants and stable semantics instead of brittle CSS details wherever possible.

## 6. Definition of done for each implementation batch

- Approved Stitch design linked to the batch and source revision.
- Every included route/subview and role identified.
- Old/new screenshots at the same viewport attached.
- Loading/empty/error/success/disabled/permission states reviewed.
- Existing APIs, payloads, routes and IPC contracts unchanged unless separately authorized.
- Targeted unit/integration tests pass; broader relevant suite pass or documented blocker.
- Critical workflow smoke test performed with representative account/role as appropriate.
- Accessibility and responsive checks reported.
- No unrelated fixes bundled.
- Reviewer accepts diff and rollback plan.
- Status report marks each acceptance item PASS, FAIL or UNKNOWN.

## 7. Immediate tasks

1. Complete whole-repository import/reference tracing for embedded and legacy candidate components; verify with tests before calling any component dead.
2. Have the project owner review the inventory and workflow dependency map, especially the absent Admin Orders route/screen, the Payments tab/API mismatch, and per-action payment visibility.
3. Arrange a runtime capture pass for representative roles and key screens; screenshots validate rendering but do not replace source-based authorization review.
4. Finalize the proposed shared tokens and screen batches after runtime evidence is attached.
5. Only after gates 1–4 pass, authorize code implementation.

## 8. Current project status

| Area | Status | Reason |
|---|---|---|
| Source revision pinned | PASS | Baseline SHA recorded |
| Three application boundaries identified | PASS | Web app and Admin Electron roots verified |
| Initial route inventory | PARTIAL | Route declarations listed; all runtime outcomes not exercised |
| Initial component inventory | PARTIAL | Principal file sets and key embedded/redirected surfaces identified; complete whole-repo import/use tracing remains outstanding |
| Critical workflow map | PARTIAL | A source-linked click/API/IPC/route map was added; runtime outcomes, all endpoints and policy behavior remain to be verified |
| Visual baseline | UNKNOWN | Screens not rendered/captured in this pass |
| Design system | PROPOSED | Tokens await review and rendered validation |
| Stitch screens | NOT STARTED | No screen references generated or approved |
| UI implementation | NOT STARTED | No app code changed |
| Regression tests | UNKNOWN | Not executed for this inventory pass |

**Release rule:** do not describe the redesign as implementation-ready until the inventory, workflow preservation map, visual baseline and design approval gates are complete.


## 9. Source-grounded test and visual evidence plan

The following commands are the proposed targeted baseline. They were collected from the current repository test tree, but were **not executed during this task**.

### Web route, role, auth and payment tests

\`\`\`bash
npx vitest --run src/test/unit/storeHubRoleRouting.test.jsx src/test/unit/storeHubGuestLayout.test.jsx src/test/unit/storeHubAuthEntryPoints.test.jsx src/test/unit/sellerPortalAuthorization.test.js src/test/unit/sellerPortalNavigation.test.jsx src/test/unit/StoreHubPayoutPanel.test.jsx src/test/integration/buyerPaymentFlow.test.js src/test/integration/crossPortalAuth.test.jsx
\`\`\`

### Backend order, payout and readiness tests

\`\`\`bash
node --test backend/src/services/__tests__/SellerOrderStateTransition.test.cjs backend/src/services/__tests__/StoreHubPayoutService.test.cjs backend/src/routes/__tests__/storeHubReadinessRouteMapping.test.cjs
\`\`\`

### Admin Electron

\`\`\`bash
npm run admin:electron:test
\`\`\`

This runs the configured Admin Electron Vitest suite, including IPC contract and operational-team smoke tests where included by the config. It is not proof of live backend authorization.

### Financial tests

\`\`\`bash
npm run test:financial:service
\`\`\`

Run database/HTTP financial integration stages only against the approved disposable non-production test environment. Never run DB reset or destructive integration commands against production or the shared capstone data.

### Visual evidence checklist

- [ ] Buyer: home/list/detail, cart, checkout/payment and order/dispute state.
- [ ] Store Hub: login, registration steps, manager workforce/catalog/payout, seller products/orders/embedded assignment and delivery worker tasks.
- [ ] Admin: startup/assignment, Dashboard, registration/review, Disputes, Payments action dialogs and payout destination review.
- [ ] Representative role variations where action visibility differs (especially Finance TEAM_MEMBER vs TEAM_LEADER).
- [ ] Desktop and narrow-web screenshots; native Admin window at its real desktop size.
- [ ] Loading/empty/error/success/disabled/forbidden states where reproducible.
- [ ] Data redacted; no OTPs, access tokens, private documents, customer addresses or full payout identifiers.

The available GitHub source tooling could not render the public TrustNest domain or Render URL, and local network DNS was unavailable in the inspection environment. Therefore rendered appearance and responsive behavior remain UNKNOWN until a running local/test instance or user-provided sanitized screenshots are available.
