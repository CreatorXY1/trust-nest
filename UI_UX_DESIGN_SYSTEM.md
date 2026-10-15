# TrustNest UI/UX Design System — Proposal

## 1. Status

**Status: PROPOSED — not implemented.** This document translates the selected direction into tokens and component rules for Google Stitch and later implementation. It does not authorize changes to business logic, APIs, routes, authorization, payment, escrow, order state, delivery state, or Electron IPC.

Baseline source revision: [`6ecedb69f211513ada8764b2d84210f8554b1f30`](https://github.com/CreatorXY1/trust-nest/commit/6ecedb69f211513ada8764b2d84210f8554b1f30).

## 2. Design direction

- **Style:** Minimalism + Bento Grid + Modern SaaS.
- **Experience goal:** coherent TrustNest identity across the Buyer Website, Store Hub (manager/seller/delivery), and TrustNest Admin while respecting each role's tasks.
- **Primary visual principles:** clear hierarchy, calm whitespace, consistent spacing, readable data density, strong status signaling, predictable forms, restrained elevation, and accessible focus/contrast.
- **Glass effect:** optional surface treatment, not a default for every panel. Use opaque surfaces for dense tables, legal/verification content, financial actions and forms where legibility is critical.
- **Bento layout:** useful for landing sections and dashboard summaries; do not force unrelated modules into decorative cards or make data tables hard to scan.

## 3. Proposed core tokens

These are starting values for screen exploration, not yet a final audited palette.

| Token | Proposed value | Use |
|---|---|---|
| `--tn-color-bg` | `#F8FAFC` | App/page background |
| `--tn-color-surface` | `#FFFFFF` | Default card/dialog/table surface |
| `--tn-color-surface-glass` | `rgba(255, 255, 255, 0.65)` | Selected decorative surfaces only, with a tested fallback |
| `--tn-color-primary` | `#2563EB` | Primary actions and selected navigation |
| `--tn-color-accent` | `#06B6D4` | Secondary highlights, icons and small visual accents |
| `--tn-color-text` | `#0F172A` | Main text |
| `--tn-color-text-muted` | `#475569` | Supporting text; verify contrast per actual background |
| `--tn-color-border` | `rgba(15, 23, 42, 0.12)` | Neutral separators on light surfaces |
| `--tn-color-success` | `#15803D` | Success states |
| `--tn-color-warning` | `#B45309` | Caution / needs-attention states |
| `--tn-color-danger` | `#B91C1C` | Errors and destructive-action states |
| `--tn-color-info` | `#0369A1` | Informational states |

Do not use a white-on-white translucent border as the only boundary on a light background. The proposed border token intentionally uses a dark neutral with low opacity so controls remain identifiable. Validate every text/background and focus pair using rendered screens and contrast checks. Accent colors must not be the only signal for status; pair them with text/icon labels.

## 4. Typography

Use a consistent primary family (Inter is already present in web and Admin assets) unless the visual prototype demonstrates a clear reason to change it. Use weight, size and line length for hierarchy; avoid introducing multiple display fonts without a system-wide decision.

| Role | Proposed size | Guidance |
|---|---:|---|
| Display / landing hero | 36–48 px desktop; responsive down | One primary headline per view |
| Page title | 28–32 px desktop; 24–28 px narrow | Consistent left edge with content |
| Section heading | 18–22 px | Avoid competing with page title |
| Body | 14–16 px | Prefer 16 px for high-volume instructional copy |
| Supporting / metadata | 12–14 px | Maintain readable contrast; do not use for critical instructions |
| Dense table data | 13–14 px | Keep labels, units and statuses explicit |

These sizes are prototype targets. Final values require browser validation at the actual target viewport.

## 5. Spacing, sizing and shape

Adopt a 4 px base spacing scale for new styles. Suggested steps: 4, 8, 12, 16, 20, 24, 32, 40, 48 and 64 px. Use consistent page gutters and card gaps rather than one-off margins.

| Token | Proposed value |
|---|---|
| `--tn-space-1` … `--tn-space-16` | 4 px multiples, with semantic aliases where useful |
| `--tn-radius-control` | 8 px |
| `--tn-radius-card` | 12–16 px |
| `--tn-radius-dialog` | 16–20 px |
| `--tn-shadow-card` | Subtle border/elevation; avoid stacking strong shadows |
| `--tn-content-max` | 1200–1280 px for broad data pages, with page-specific overrides |
| `--tn-focus-ring` | Visible 2–3 px outline with offset, consistent across portals |

Do not set fixed card or form widths that cause horizontal overflow on mobile or narrow windows.

## 6. Layout patterns

### Public marketplace
- Shared header, brand, search, category/discovery navigation, cart and account actions.
- Responsive product grid with stable image aspect ratio, price hierarchy, clear stock/availability and add-to-cart feedback.
- Landing pages may use bento sections and trust/benefit groupings, but checkout should use a linear, task-oriented layout.

### Store Hub
- Consistent authenticated shell per role; clearly show business identity and active workspace.
- Persistent, predictable navigation for seller and delivery tasks.
- Manager workspace should group verification, workforce, catalog and payout tasks without implying that a manager is the same role as a seller or delivery worker.
- Use clear operational statuses, actionable empty states and explicit disabled reasons.
- High-density order, inventory and workforce screens should favor readable tables/lists over decorative cards.

### Admin Electron
- Desktop-first operational shell with clear module/team context, strong table readability, compact but accessible controls and consistent dialogs.
- Retain a stable navigation hierarchy; visibly distinguish current module from section/group labels.
- Make access denied, offline/backend unavailable, loading, stale data and retry states explicit.
- Use stronger confirmation design for payments/escrow and account lifecycle decisions.

## 7. Component standards

Create or normalize the following visual contracts across the codebase:

| Component contract | Required variants/states |
|---|---|
| Button | Primary, secondary, tertiary/ghost, danger; hover, focus, disabled, loading |
| Input/select/textarea | Default, focus, invalid, disabled, read-only, helper text |
| Checkbox/toggle | Selected/unselected, disabled, focus, accessible label |
| Badge/status pill | Neutral, info, success, warning, danger; icon/text redundancy |
| Card/panel | Default, clickable only when truly interactive, selected/expanded |
| Table/list | Header, sort/filter where supported, loading, empty, error, row action and narrow-screen behavior |
| Modal/dialog | Focus management, labelled title, cancel/confirm, busy, error, close policy |
| Toast/inline alert | Success, warning, error, info; dismissible only when safe |
| Spinner/skeleton | Accessible waiting text; avoid indefinite loading without recovery |
| Product card | Image placeholder/failure, discount, out-of-stock, add success, long title |
| Navigation item | Default, active, hover, focus, disabled/deferred, badge/count |
| Pagination/filter | Current filter/sort, reset, no-result state where applicable |
| Stepper | Current, complete, invalid, optional, blocked; step change policy explicit |

Before sharing implementation primitives across portals, reconcile incompatible CSS namespaces and dark-mode behavior. Shared look and feel must not force shared authorization or shared state.

## 8. Theme strategy

The current source includes marketplace light/dark tokens, seller-public theme variants, a seller/delivery material-dark stylesheet with many variables, a ThemeContext, and a separate Admin dark stylesheet. Treat theme consolidation as a migration:

1. Define semantic tokens with clear intent, not component-specific names.
2. Map each existing portal theme to those semantic tokens.
3. Keep portal-specific overrides explicit and limited.
4. Test contrast, browser autofill, input placeholder, focus and modal overlay in each theme.
5. Only remove old tokens after import/use searches and regression tests.

Dark-mode parity is **UNKNOWN** until all screen families are rendered and tested.

## 9. Accessibility and responsive rules

- Meet WCAG AA contrast targets for normal text and controls; test actual color pairs rather than relying on color names.
- Every interactive item must have a clear name, keyboard access, visible focus, and appropriate semantics.
- Dialogs must manage focus and Escape/backdrop behavior consistently with current safe workflow semantics.
- Errors should be associated with the relevant input and explained in text.
- Status must not rely on color alone.
- Respect `prefers-reduced-motion`.
- At narrow sizes, navigation must not occlude content; forms and table actions remain reachable.
- Provide fallback for translucent/glass treatments and avoid text over uncontrolled images.

## 10. Approval gate before implementation

- [ ] Palette, tokens and typography approved.
- [ ] Shared component states approved.
- [ ] One buyer, one Store Hub, and one Admin representative screen reviewed.
- [ ] Light/dark strategy confirmed for applicable web surfaces.
- [ ] Responsive and accessible states validated.
- [ ] Existing routes, handlers, APIs, backend authorization, financial/delivery semantics and Electron IPC explicitly out of scope for visual changes.
- [ ] Stitch prototypes linked to exact source screens and revision.
