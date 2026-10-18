---
name: Store Hub Bento
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#434655'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#737686'
  outline-variant: '#c3c6d7'
  surface-tint: '#0053db'
  primary: '#004ac6'
  on-primary: '#ffffff'
  primary-container: '#2563eb'
  on-primary-container: '#eeefff'
  inverse-primary: '#b4c5ff'
  secondary: '#565e74'
  on-secondary: '#ffffff'
  secondary-container: '#dae2fd'
  on-secondary-container: '#5c647a'
  tertiary: '#006242'
  on-tertiary: '#ffffff'
  tertiary-container: '#007d55'
  on-tertiary-container: '#bdffdb'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dbe1ff'
  primary-fixed-dim: '#b4c5ff'
  on-primary-fixed: '#00174b'
  on-primary-fixed-variant: '#003ea8'
  secondary-fixed: '#dae2fd'
  secondary-fixed-dim: '#bec6e0'
  on-secondary-fixed: '#131b2e'
  on-secondary-fixed-variant: '#3f465c'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  headline-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.015em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  eyebrow-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.06em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
  label-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 18px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.25rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system establishes a high-precision, institutional yet approachable control portal for retail hub managers, store owners, and inventory operators. It replaces monotonous form layouts with a modular, dynamic bento-box architecture designed to convey reliability, audit-grade verification, and operational clarity.

The visual style merges Modern SaaS Minimalism with structured Bento Grid modularity:
- **Tone:** Authoritative, organized, crisp, frictionless.
- **Hierarchy:** High-density metric overview widgets sitting adjacent to modular action modules (workforce onboarding, catalog entries, verification badges, payout approvals).
- **Aesthetic Movement:** Modern enterprise minimalism paired with dark slate navigation anchors, subtle slate outlines, soft ambient card elevations, and electric-blue operational focal points.

## Colors

The palette is engineered for day-long managerial dashboards, leveraging high-legibility light surfaces grounded by a dark slate command rail.

### Core Swatches
- **Primary (`#2563EB`):** High-intent interactive actions, focused inputs, active navigation states, and primary CTAs.
- **Primary Hover (`#1D4ED8`):** Deepened blue state for buttons and interactive controls.
- **Canvas Background (`#F8FAFC`):** Soft, anti-glare neutral backdrop that lets white bento tiles float gracefully.
- **Sidebar & Surface Accent (`#0F172A`):** Deep commanding slate-navy applied to the navigation sidebar and primary header text.
- **Subtext & Meta (`#64748B`):** Muted slate for secondary helper descriptions, labels, and table metadata.
- **Surface Outline / Border (`#E2E8F0`):** Hairline structure delineating bento containers, table rows, and input enclosures.

### Feedback Tokens
- **Success (`#10B981`):** Verified credentials, in-stock indicators, payout confirmation badges.
- **Warning (`#F59E0B`):** Pending approvals, review requested, low inventory notices.
- **Danger (`#EF4444`):** Access revocation, store suspension, rejected legal identity documents.

## Typography

The type system blends the contemporary geometry of **Plus Jakarta Sans** for titles, metric displays, and section tags with the crisp utility of **Inter** for dense tabular records, form inputs, and managerial controls.

- **Eyebrow Tags:** Rendered in `eyebrow-sm` with full uppercase tracking (`0.06em`) using Primary Blue or Muted Slate to categorize cards (e.g., `STORE HUB • MANAGER`, `AUDIT & COMPLIANCE`).
- **Headings:** Set with tight tracking to ensure large dashboard metrics remain impactful without spilling across grid bounds.
- **Data & Tables:** Body levels use standard lining figures with proportional height metrics to keep SKU codes, transaction values, and employee IDs aligned.

## Layout & Spacing

The layout is built upon a hybrid **App Shell + 12-Column Fluid Bento Grid**.

### Workspace Structure
- **Persistent Sidebar Navigation:** Fixed 260px desktop width (`#0F172A`) containing company branding, store switcher, and categorized hub links.
- **Main Bento Canvas:** Fluid multi-column area over `#F8FAFC` that arranges controls into distinct, self-contained cards:
  - **Single Span (col-span-3 or col-span-4):** Fast metrics, quick actions, single-button workflows.
  - **Medium Span (col-span-6):** Workforce lists, verification trackers, payout logs.
  - **Full Span (col-span-12):** Multi-row catalog creation grids and inventory master tables.

### Breakpoints & Adaptability
- **Desktop (≥ 1280px):** 12-column bento grid, 24px gutters, fixed dark sidebar.
- **Tablet (768px – 1279px):** 6-column grid with auto-flowing rows; sidebar collapses to an icon bar (72px).
- **Mobile (< 768px):** Single-column stacked bento units with an edge margin of `1rem` (16px) and a persistent top-bar header with sliding menu sheet.

## Elevation & Depth

Visual hierarchy uses flat, precise geometry paired with soft, low-contrast ambient shadows to keep manager workflows free from heavy skeuomorphic clutter.

- **Base Cards (Bento Tiles):** White surface (`#FFFFFF`) with a 1px border (`#E2E8F0`) elevated by a feather-light shadow: `0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 1px 2px -1px rgba(15, 23, 42, 0.02)`.
- **Card Hover State:** When interactive, bento tiles subtly rise with `0 10px 15px -3px rgba(15, 23, 42, 0.06), 0 4px 6px -4px rgba(15, 23, 42, 0.03)` and a border shift to `#CBD5E1`.
- **Sidebar Rail:** Flat `#0F172A` with a subtle right border `rgba(255, 255, 255, 0.08)` without standard drop shadows.
- **Modal Dialogs & Flyout Panels:** Elevated with depth level 3: `0 20px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.04)` over a dark `#0F172A` backdrop blur (30% opacity).

## Shapes

The design system employs a refined radius scale (`roundedness: 2`, base 8px) that balances enterprise structure with modern softness.

- **Bento Modules & Containers:** Standardized at `rounded-xl` (16px or 1.5rem) to establish the distinct rounded bento-box silhouette.
- **Inputs & Field Enclosures:** Standardized at `rounded-md` (8px / 0.5rem) for clean alignment alongside submit controls.
- **Buttons & Small Interactive Targets:** `rounded-lg` (8px - 10px) to provide a soft, clickable target.
- **Badges, Tags, and Status Indicators:** Fully rounded pill styling (`rounded-full` / 9999px) to contrast against rectilinear card blocks.

## Components

### 1. Bento Cards
- **Structure:** Clean white background (`#FFFFFF`), 1px solid `#E2E8F0` border, `1.5rem` (24px) internal padding, rounded-xl corner treatment.
- **Header:** Features an `eyebrow-sm` label (e.g. `STORE HUB • MANAGER`), followed by a bold section title and optional utility button (`Refresh`, `Settings`) anchored top-right.

### 2. Buttons
- **Primary:** Background `#2563EB`, text `#FFFFFF`, font `label-md`. Hover state shifts to `#1D4ED8`. Active state scales subtly (`0.98`).
- **Secondary / Ghost:** Transparent background with `#E2E8F0` border, `#0F172A` text, hover background `#F1F5F9`.
- **Destructive Ghost (Revoke / Deactivate):** Border `#FEE2E2`, text `#EF4444`, hover background `#FEF2F2`.
- **Icon Buttons:** Fixed 36x36px or 40x40px touch boundaries, centered SVG icon with muted slate fill (`#64748B`), brightening to `#0F172A` on hover.

### 3. Form Inputs & Select Controls
- **Input Field:** Solid `#FFFFFF` or subtle neutral `#F8FAFC` fill, 1px `#E2E8F0` border, 10px vertical padding, 14px horizontal padding.
- **Focus State:** 2px ring in `#2563EB` with outline offset 0.
- **Helper / Annotation Text:** Placed immediately beneath inputs in `body-sm` using `#64748B`.
- **Grouped Inline Fields:** Cohesive 2-column or 3-column micro-grid inside card modules (e.g., SKU, Category, Stock, Price).

### 4. Status Chips & Verification Badges
- **Verified:** Background `#ECFDF5`, text `#065F46`, border 1px solid `#A7F3D0` with small 6px dot indicator.
- **Pending / Warning:** Background `#FFFBEB`, text `#92400E`, border 1px solid `#FDE68A`.
- **Inactive / Muted:** Background `#F1F5F9`, text `#475569`, border 1px solid `#E2E8F0`.

### 5. Data Rows & Worker Lists
- Modular horizontal list items bordered with hairline `#E2E8F0` dividers.
- Employee/item metadata: Title in `Plus Jakarta Sans` 600 (`#0F172A`), sub-row metadata in `Inter` regular (`#64748B`). Action buttons right-aligned in an inline action cluster (`Suspend`, `Revoke access`).

### 6. Payout & Bank Verification Containers
- Distinct elevated card block with masked sensitive identifiers (e.g., `•••• 4892`).
- Locked escrow and rate cards styled with informational badge notifications informing users that fees are admin-enforced.