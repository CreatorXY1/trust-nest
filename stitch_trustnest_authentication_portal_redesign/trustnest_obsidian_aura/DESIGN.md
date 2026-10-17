---
name: TrustNest Obsidian Aura
colors:
  surface: '#10131a'
  surface-dim: '#10131a'
  surface-bright: '#363941'
  surface-container-lowest: '#0b0e15'
  surface-container-low: '#191b23'
  surface-container: '#1d1f27'
  surface-container-high: '#272a32'
  surface-container-highest: '#32353d'
  on-surface: '#e1e2ec'
  on-surface-variant: '#d8c3ad'
  inverse-surface: '#e1e2ec'
  inverse-on-surface: '#2d3038'
  outline: '#a08e7a'
  outline-variant: '#534434'
  surface-tint: '#ffb95f'
  primary: '#ffc174'
  on-primary: '#472a00'
  primary-container: '#f59e0b'
  on-primary-container: '#613b00'
  inverse-primary: '#855300'
  secondary: '#4edea3'
  on-secondary: '#003824'
  secondary-container: '#00a572'
  on-secondary-container: '#00311f'
  tertiary: '#ffbda5'
  on-tertiary: '#5a1c00'
  tertiary-container: '#ff956b'
  on-tertiary-container: '#7a2800'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#ffddb8'
  primary-fixed-dim: '#ffb95f'
  on-primary-fixed: '#2a1700'
  on-primary-fixed-variant: '#653e00'
  secondary-fixed: '#6ffbbe'
  secondary-fixed-dim: '#4edea3'
  on-secondary-fixed: '#002113'
  on-secondary-fixed-variant: '#005236'
  tertiary-fixed: '#ffdbce'
  tertiary-fixed-dim: '#ffb599'
  on-tertiary-fixed: '#370e00'
  on-tertiary-fixed-variant: '#7f2b00'
  background: '#10131a'
  on-background: '#e1e2ec'
  surface-variant: '#32353d'
typography:
  headline-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
  headline-xl-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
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
    lineHeight: 16px
  label-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
rounded:
  sm: 0.5rem
  DEFAULT: 1rem
  md: 1.5rem
  lg: 2rem
  xl: 3rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-sm: 1rem
  gutter-lg: 2rem
  margin: 2rem
  margin-sm: 1rem
  margin-lg: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

The design system establishes a premium, ultra-secure, and immersive authentication environment tailored for two distinct personas: retail buyers navigating checkout transactions and enterprise operators managing store hub logistics. The personality balances institutional trust, cryptographically sound security, and polished consumer elegance. 

Synthesizing modern dark-mode glassmorphism with cinematic glowing atmospheric depth (inspired by high-end AI product reveals), the visual presentation shifts away from generic flat dashboards into deep space obsidian canvases, structured translucent slate cards, soft outer perimeter glow reflections, and purposeful dual-brand chromatic accents:
- **Buyer Persona:** Radiates energetic, reassuring warm amber and deep fiery accents (`#F59E0B`, `#EA580C`).
- **Store Hub / Enterprise Persona:** Emits disciplined, verifiable emerald teal and forest mint tones (`#10B981`, `#059669`).

The visual style employs balanced pill geometries, precision-machined hairline borders, tactile input recesses, and frictionless segmented switching to convey seamless transition between consumer commerce and administrative operations.

## Colors

The palette is engineered specifically for deep obsidian dark mode, achieving WCAG AAA compliance for critical copy while generating high visual impact through layered luminance.

### Foundation & Surfaces
- **Canvas Base (`#0A0D14`):** The absolute background, an obsidian slate tone providing infinite perceptual depth.
- **Surface Elevation 1 (`#121824`):** Main card backgrounds, auth dialog frames, and navigation headers. Blended with low opacity in glass surfaces.
- **Surface Elevation 2 (`#1A2234`):** Recessed form field inputs, floating tooltips, inactive segmented controls, and nested list items.
- **Surface Elevation 3 (`#232F48`):** Hover states, input focus track foundations, and secondary icon frames.
- **Borders & Dividers (`#232F48` / `rgba(35, 47, 72, 0.7)`):** Ultra-refined structural dividers and card perimeter hairlines.

### Brand Accents
- **Buyer Portal (Primary Amber):** Core action `#F59E0B`, supported by energetic gradient anchor `#EA580C`. Used for buyer submit buttons, key highlights, active buyer pills, and warm spotlight glows.
- **Store Hub (Enterprise Emerald):** Core enterprise action `#10B981`, grounded by stable anchor `#059669`. Used for merchant sign-in triggers, enterprise role badges, and verification status indicators.

### Typography & Icon Grayscale
- **Primary Text (`#FFFFFF`):** Headlines, active input entries, button labels, high-visibility actions.
- **Secondary / Supporting Text (`#94A3B8`):** Form labels, helper captions, inactive tab text, secondary metadata.
- **Muted / Placeholder Text (`#64748B`):** Input field placeholders, subtle subtext, and deactivated states.

## Typography

The typographic hierarchy combines the contemporary warmth and geometric clarity of **Plus Jakarta Sans** for headlines and interactive elements with the utilitarian precision of **Inter** for descriptions, input forms, and data strings.

- **Headlines:** Displayed in Plus Jakarta Sans with negative letter tracking (`-0.02em` to `-0.01em`) to create dense, impactful authority.
- **Body:** Rendered in Inter with standard tracking and optimized vertical cadence (`1.45` to `1.5` line-height ratio) for effortless scanning during identity verification.
- **Labels & Micro-indicators:** Rendered in Plus Jakarta Sans SemiBold/Bold, featuring subtle uppercase tracking (`+0.05em`) for category anchors like "STORE HUB" or section overlines.

## Layout & Spacing

The authentication architecture relies on a centered container system on mobile and an asymmetrical split-composition showcase on desktop (inspired by the SoundCore layout):

- **Desktop (1024px+):** A 12-column responsive fluid grid inside a 1200px max-width wrapper. The layout can either run as a split hero (50% immersive glowing 3D/atmospheric orb visual, 50% authentication form stack) or as a concentrated 460px card floating centered over radial ambient lighting.
- **Tablet (768px - 1023px):** Unified centered modal container with a fixed max-width of 520px, 2rem side margins, and stacked orientation.
- **Mobile (< 768px):** Single-column stacked fluid flow with safe-area padding, 1rem edge margins, and full-width touch targets.

Spacing tokens follow a strict 4px/8px incremental scale, ensuring input fields, labels, buttons, and divider nodes maintain consistent vertical rhythm.

## Elevation & Depth

Depth is established through frosted glassmorphism, surface-tiering, and directional ambient illumination:

1. **Base Ground:** Pure obsidian `#0A0D14` with a subtle dual-radial backlight behind the auth frame:
   - For Buyer flow: A diffused gradient blur of `#F59E0B` (8% opacity, 120px blur radius) pooled at the upper corner.
   - For Store Hub flow: A teal-tinted radial gradient of `#10B981` (8% opacity, 120px blur radius).
2. **Glass Card Panels:**
   - Background: `rgba(18, 24, 36, 0.75)`.
   - Backdrop Filter: `blur(16px) saturate(180%)`.
   - Border: Hairline `1px solid rgba(35, 47, 72, 0.7)`.
   - Shadow: `0 20px 40px -15px rgba(0, 0, 0, 0.7), inset 0 1px 1px 0 rgba(255, 255, 255, 0.08)`.
3. **Elevated Elements & Modals:**
   - Layered surfaces sit on `#1A2234` with refined ambient drop shadows: `0 8px 24px rgba(0, 0, 0, 0.45)`.
4. **Active States & Buttons:**
   - Buyer buttons use an outer amber bloom: `0 4px 20px rgba(245, 158, 11, 0.3)`.
   - Store Hub buttons cast an emerald glow: `0 4px 20px rgba(16, 185, 129, 0.3)`.

## Shapes

The design system embraces a unified pill and rounded-geometry aesthetic to make authentication feel human, welcoming, and high-tech:

- **Primary & Secondary Action Buttons:** Fully pill-shaped (`rounded-full`, 9999px border-radius) for an authoritative tactile feel.
- **Segmented Role Switchers (Buyer vs Seller / Customer):** Nested pill-shaped tracks with an internal pill active toggle.
- **Input Fields & Textboxes:** `rounded-lg` (0.75rem / 12px) to provide sufficient optical balance against pill buttons while ensuring internal text doesn't clash with corner curvature.
- **Main Glassmorphic Auth Cards:** `rounded-xl` (1.5rem to 2rem / 24px–32px) with curved outer perimeter borders that frame the internal layout like hardware display panels.

## Components

### Buttons
- **Primary Buyer Button:** Solid gradient fill (`#F59E0B` to `#EA580C`), pill shape, white text (`#FFFFFF`, `label-lg`), height 48px, subtle drop bloom. Hover shifts brightness to 105% with transform scale (1.01).
- **Primary Store Hub Button:** Solid teal fill (`#10B981` to `#059669`), pill shape, white text (`#FFFFFF`, `label-lg`), height 48px, subtle emerald glow.
- **Social / SSO Buttons (Google, Passkey):** Translucent surface (`rgba(26, 34, 52, 0.6)`), border `1px solid #232F48`, pill shape, white text, 44px height. Hover brings background to `#232F48`.

### Input Fields
- Height 48px, background `#1A2234` with `1px solid #232F48`.
- Text color `#FFFFFF` (`body-md`), placeholder `#64748B`.
- Trailing icons for password visibility toggles (`#94A3B8`, hover to `#FFFFFF`).
- **Focus State:** 1px stroke shift to context color (`#F59E0B` for Buyer, `#10B981` for Store Hub) paired with a 3px soft focus ring (`rgba(245, 158, 11, 0.15)` or `rgba(16, 185, 129, 0.15)`).

### Segmented Tab Controls (Persona Switcher)
- Track: `#121824`, pill container, 4px internal padding, border `1px solid #232F48`.
- Active Pill: Soft `#232F48` background with subtle top highlight, text `#FFFFFF`, smooth transition. Inactive tab text: `#94A3B8`.

### Checkbox & Radio
- Checkbox: 18x18px box with 4px border radius. Border `1px solid #64748B`.
- Checked State: Filled with active brand color (`#F59E0B` or `#10B981`), checkmark glyph in obsidian `#0A0D14`.

### Auth Cards & Split Layout Containers
- Enclosed in a 24px padded glassmorphic slate container (`#121824` at 85% alpha).
- Top category subline: Uppercase tracking overline in `#94A3B8` (e.g., `STORE HUB`).
- Subtle horizontal hairline dividers with centered muted "OR" badge (`#64748B`).