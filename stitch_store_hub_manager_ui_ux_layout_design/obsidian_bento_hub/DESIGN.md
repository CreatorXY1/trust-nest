---
name: Obsidian Bento Hub
colors:
  surface: '#0b1326'
  surface-dim: '#0b1326'
  surface-bright: '#31394d'
  surface-container-lowest: '#060e20'
  surface-container-low: '#131b2e'
  surface-container: '#171f33'
  surface-container-high: '#222a3d'
  surface-container-highest: '#2d3449'
  on-surface: '#dae2fd'
  on-surface-variant: '#c2c6d6'
  inverse-surface: '#dae2fd'
  inverse-on-surface: '#283044'
  outline: '#8c909f'
  outline-variant: '#424754'
  surface-tint: '#adc6ff'
  primary: '#adc6ff'
  on-primary: '#002e6a'
  primary-container: '#4d8eff'
  on-primary-container: '#00285d'
  inverse-primary: '#005ac2'
  secondary: '#4edea3'
  on-secondary: '#003824'
  secondary-container: '#00a572'
  on-secondary-container: '#00311f'
  tertiary: '#ffb95f'
  on-tertiary: '#472a00'
  tertiary-container: '#ca8100'
  on-tertiary-container: '#3e2400'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#d8e2ff'
  primary-fixed-dim: '#adc6ff'
  on-primary-fixed: '#001a42'
  on-primary-fixed-variant: '#004395'
  secondary-fixed: '#6ffbbe'
  secondary-fixed-dim: '#4edea3'
  on-secondary-fixed: '#002113'
  on-secondary-fixed-variant: '#005236'
  tertiary-fixed: '#ffddb8'
  tertiary-fixed-dim: '#ffb95f'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#0b1326'
  on-background: '#dae2fd'
  surface-variant: '#2d3449'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
  headline-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  title-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 15px
    fontWeight: '600'
    lineHeight: 20px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 16px
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
  metric-stat:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 36px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-desktop: 1.5rem
  margin: 1rem
  margin-tablet: 1.5rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system is architected for mission-critical enterprise governance, operations orchestration, and deep analytics within an ultra-modern management hub. Its core visual philosophy marries the spatial efficiency and modularity of modern bento-grid layouts with an authoritative, deep slate executive dark aesthetic. 

The aesthetic is precision-driven, technical, and understatedly premium:
- **Style:** High-density Bento Minimalism layered with subtle tonal depth and micro-glass elements.
- **Tone:** Authoritative, high-velocity, reliable, and deeply focused.
- **Experience:** Information density is balanced by strict modular containment, allowing operators and executives to parse high-cardinality telemetry, security states, and portfolio metrics without cognitive overload. Crisp edge treatments and precise electric-blue focal anchors guide immediate operational intervention.

## Colors

The palette relies on deep cold-slate substrates paired with high-contrast, functionally distinct feedback colors. Layering operates on strict luminance steps to establish depth in a single-canvas dark environment.

### Surface System
- **Base Canvas (`#0B1120` / `#0F172A`):** The foundational viewport floor. Imparts visual gravitas and isolates floating widgets.
- **Module Surfaces (`#1E293B`):** Standard bento tile background, providing strong separation from the base canvas.
- **Elevated Interactive Surfaces (`#334155`):** Reserved for nested cards, internal sub-panels, tooltips, and active surface segments.
- **Structural Stroke / Hairlines (`#334155`):** Subtle outer boundaries separating cards and sub-components.

### Accent & Feedback
- **Primary Electric (`#3B82F6`):** Command actions, active state outlines, highlighted data markers. Interaction hover scales to `#2563EB`.
- **Success Emerald (`#10B981`):** Operational health, positive balance variances, validated telemetry.
- **Warning Amber (`#F59E0B`):** Threshold breaches, impending SLA violations, review flags.
- **Danger Rose (`#EF4444`):** Incident critical triggers, revoked permissions, cluster failure alerts.

### Content Hierarchy
- **Primary Text (`#F8FAFC`):** Direct readouts, prominent metrics, card headers.
- **Muted Subtext (`#94A3B8`):** Meta properties, inline descriptors, inactive status icons, table footers.

## Typography

Typography uses Plus Jakarta Sans across all levels to project contemporary clarity, structured tabular rhythm, and crisp legibility on dark panels.

- **Numerics & Analytics:** Apply standard OpenType tabular figures (`tnum`) across `metric-stat` and data-table components to eliminate visual jitter during real-time streaming updates.
- **Hierarchy:** High-emphasis metric numbers utilize `metric-stat` or `display-lg` to create immediate visual anchors across bento widgets.
- **Sub-labels & Meta:** Use uppercase `label-sm` with `letterSpacing: 0.05em` for section labels, metric captions, and badge tags to define strict content boundaries within compressed card headers.

## Layout & Spacing

The dashboard relies on an adaptive 12-column modular Bento Grid system structured to maximize data visualization real estate.

### Bento Architecture
- **Desktop (1200px+):** 12-column fluid grid. Modules occupy structured column/row spans (e.g., 8-col primary charts paired with 4-col real-time logs; 3-col quad KPI bands). Card heights are uniform per row to maintain balanced horizontal baselines.
- **Tablet (768px - 1199px):** 6-column grid. Bento modules reorganize into 3-column pairs or full 6-column rows.
- **Mobile (<768px):** Single-column stacked stream. Complex bento layouts collapse into vertical sequences; lateral carousels are strictly disallowed for primary analytics.

### Spacing Consistency
Internal card padding standardizes to `space-lg` (1.5rem) on desktop to guarantee adequate breathing room around metrics, dropping to `space-md` (1rem) on mobile. Micro-spacing within widget headers, status pills, and list rows adheres to `space-xs` and `space-sm`.

## Elevation & Depth

Visual hierarchy does not use diffuse, high-spread dropshadows. Instead, depth is structured through calibrated tonal contrast, crisp boundary strokes, and restrained directional rim lighting.

### Elevation Hierarchy
1. **Canvas (Ground 0):** Hex `#0B1120`. Deepest plane, zero shadow.
2. **Standard Bento Cell (Elevation 1):** Hex `#1E293B`, bordered by a 1px solid stroke of `#334155`. Ambient shadow: `0 4px 20px -2px rgba(0, 0, 0, 0.45)`.
3. **Internal Nested Cards / Elevated Containers (Elevation 2):** Hex `#334155` at resting state or `#1E293B` raised with an inner inset highlight `inset 0 1px 0 0 rgba(248, 250, 252, 0.05)`.
4. **Flyouts, Dropdowns & Modals (Elevation 3):** Hex `#1E293B` with border `#475569` and dual-shadow stack: `0 10px 15px -3px rgba(0, 0, 0, 0.6), 0 4px 6px -4px rgba(0, 0, 0, 0.4)`.

### Interactive Transitions
On hover, bento widgets elevate by subtly brightening the border stroke from `#334155` to `#475569` accompanied by an electric-blue inner micro-accent glow (`0 0 0 1px rgba(59, 130, 246, 0.2)`).

## Shapes

The design system adopts a balanced roundedness model (`level 2`) to temper technical rigidity with ergonomic geometry:
- **Bento Modules & Shell Panels:** `rounded-lg` (1rem / 16px). Softens the dense structural grid and frames content clearly.
- **Interactive Controls (Buttons, Inputs, Filters):** `rounded` (0.5rem / 8px). Delivers tactile affordance and clear target areas.
- **Pills, Badges & Toggles:** Fully rounded radii (`9999px`) to contrast against rectangular tile bounds.

## Components

### Buttons
- **Primary:** Background `#3B82F6`, text `#F8FAFC`, `rounded` (8px). Hover `#2563EB`. Active scales to 98% scale for tactile response.
- **Secondary / Ghost:** Background transparent, border 1px solid `#334155`, text `#F8FAFC`. Hover brings surface fill to `#1E293B` with stroke brightening to `#475569`.
- **Destructive:** Background `#EF4444` at 10% opacity, border 1px solid `#EF4444`, text `#EF4444`. Hover switches to solid `#EF4444` with `#F8FAFC` text.

### Bento Cards & Containers
- Standard structure includes a defined card header with title (`headline-md`), contextual meta or actions (`label-sm`), and a content canvas.
- Internal divisions use 1px solid `#334155` rules rather than gap whitespace alone.
- Pinned widgets can feature an optional ambient gradient top-rim border (`linear-gradient(90deg, #3B82F6 0%, transparent 60%)`).

### Input Fields & Controls
- Form fields reside on `#0F172A` background surfaces inset inside `#1E293B` cards.
- Default border: 1px solid `#334155`. Active focus shifts border directly to `#3B82F6` accompanied by a 2px outer ring in `rgba(59, 130, 246, 0.25)`.
- Placeholder text: `#94A3B8`.

### Status Badges & Chips
- Semantically tinted translucent fills (15% opacity) over matching border strokes (30% opacity).
  - *Healthy:* Background `rgba(16, 185, 129, 0.15)`, text `#10B981`, border `rgba(16, 185, 129, 0.3)`.
  - *Warning:* Background `rgba(245, 158, 11, 0.15)`, text `#F59E0B`, border `rgba(245, 158, 11, 0.3)`.
  - *Critical:* Background `rgba(239, 68, 68, 0.15)`, text `#EF4444`, border `rgba(239, 68, 68, 0.3)`.

### Tables & High-Density Lists
- Alternating row zebra effects are replaced with 1px `#334155` bottom divider borders.
- Hovering a row initiates a background transition to `#334155` at 50% opacity.
- Header row is sticky with text rendered in `label-sm` (`#94A3B8`) uppercase.

### KPI Metric Blocks
- Structured with small status-labeled headers (`label-sm`), large tabular figures (`metric-stat`), and delta trend indicators equipped with upward/downward directional glyphs.