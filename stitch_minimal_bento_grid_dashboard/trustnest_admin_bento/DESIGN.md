---
name: TrustNest Admin Bento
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
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
    letterSpacing: -0.01em
  stat-counter:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.02em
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
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
  label-code:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
  label-badge:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.06em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.25rem
  gutter-bento: 1rem
  margin: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
  space-2xl: 2.5rem
---

## Brand & Style

The design system repositions the administrative ecosystem from a cramped, low-contrast terminal aesthetic into a modern, hyper-lucid administrative cockpit. Designed for trust and safety leads, platform operators, and financial integrity managers, the visual tone balances structural rigor with executive clarity.

### Personality & Emotional Response
The interface inspires calm authority, frictionless oversight, and absolute reliability. Information density is managed through a disciplined **Minimalist + Bento Grid** philosophy: discrete modules with high legibility, clean visual hierarchy, generous functional whitespace, and contextual micro-interactions. Operators feel in control of high-stakes operations (disputes, access revocation, escrow controls) without visual fatigue.

### Style Influences
- **Modern Minimalist Bento Architecture:** Segmented, proportional metric cards, tables, and governance tiles framed as self-contained containers.
- **High-Readability Dual Tone:** A high-contrast dark slate navigation sidebar anchored against a crisp, warm-tinted light canvas (`#F8FAFC`) with pure white card surfaces.
- **Tactile Soft Elevation:** Ultra-subtle borders paired with soft, multidirectional shadows to make interactive data units feel tangible and distinct.

## Colors

The palette transforms the dark monochrome legacy views into a refined light dashboard framed by an authoritative dark navigation column.

### Primary & Brand Colors
- **Primary (`#2563EB`)**: Royal blue used for primary actions, active navigation states, interactive highlights, and focal metrics.
- **Primary Hover (`#1D4ED8`)**: Deep blue for hover states and confirmed toggle controls.
- **Sidebar Surface (`#0F172A`)**: Deep slate navy, establishing a dedicated anchor for platform governance tools, brand identity, and session utilities.

### Surface & Border Architecture
- **App Canvas (`#F8FAFC`)**: Soft cool-slate neutral that prevents eye strain compared to harsh `#FFFFFF` backgrounds.
- **Card / Bento Container (`#FFFFFF`)**: Pure white surfaces to achieve maximum contrast with data metrics and text.
- **Border / Divider (`#E2E8F0`)**: Crisp, hairline boundaries defining widget geometry.

### Typography Colors
- **Text Strong (`#0F172A`)**: Primary data points, tabular data, metric counters, and headings.
- **Text Muted (`#64748B`)**: Secondary metadata, table headers, breadcrumbs, and helper captions.
- **Text Inverted (`#F8FAFC`)**: High-contrast labels within dark sidebar and solid primary buttons.

### Status & Feedback Semantics
- **Success (`#10B981`)**: Positive state pills (`ACTIVE`, `COMPLETED`), verified gates, and health indicators. Background tint: `rgba(16, 185, 129, 0.1)`.
- **Warning (`#F59E0B`)**: Alert badges (`PENDING`), gating warnings, and pending operational snapshots. Background tint: `rgba(245, 158, 11, 0.1)`.
- **Danger (`#EF4444`)**: High-friction states (`DISPUTED`, `REVOKED`, `CANCELLED`), destructive triggers (`Suspend`, `Revoke`). Background tint: `rgba(239, 68, 68, 0.1)`.

## Typography

The typography pairings unify executive readability with technical precision. 

- **Display & Headings:** `Plus Jakarta Sans` delivers clean geometry and modern structural poise. Metrics and numbers render with authoritative weight.
- **Interface & Data Body:** `Inter` handles administrative directories, tabular rows, and forms with high legibility across dense views.
- **System Identifiers & Codes:** `JetBrains Mono` is assigned to platform entity IDs (e.g., `ab0cbe2c`, `2818ba69`), technical change records (`Delivery_Completion_Gate_Change_Record`), and job version hashes to ensure distinct character recognition.

## Layout & Spacing

### Bento Grid Foundation
The desktop architecture employs a fixed 260px vertical sidebar alongside a 12-column fluid grid canvas with fixed maximum boundary constraints (`1600px` max content width) to maintain optical harmony on ultrawide monitors.

- **KPI Bento Row:** 6-column modular card configuration spanning `col-span-2` per key performance indicator, or `col-span-4` / `col-span-3` groupings for critical counters (Total Orders, Active Disputes, Platform Admins).
- **Dual Bento Core Section:** 
  - Major Activity Feed / Recent Orders: `col-span-7` or `col-span-8`.
  - Secondary Escalation / Disputes Panel: `col-span-5` or `col-span-4`.
- **Form & Checklist Tiles:** Full or dual-column cards (`col-span-6`) dedicated to granular operations like "Provision Enrollment Credential" and "Delivery Completion Gate".

### Spacing Density
- Standard gutters between Bento widgets use `gutter-bento` (16px / `1rem`) to keep modules feeling interconnected yet distinct.
- Container padding within cards uses `space-lg` (24px / `1.5rem`) for high-level summaries and `space-md` (16px / `1rem`) for dense administrative data grids.

## Elevation & Depth

Visual hierarchy abandons pitch-black flat containers in favor of crisp white panels floating over the light neutral backdrop with low-opacity ambient shadows.

### Elevation Levels
- **Level 0 (Canvas):** Background `#F8FAFC`, flat.
- **Level 1 (Bento Cards):** Background `#FFFFFF`, border `1px solid #E2E8F0`, shadow `0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 1px 2px -1px rgba(15, 23, 42, 0.02)`.
- **Level 2 (Hovered Widgets & Dropdowns):** Background `#FFFFFF`, border `1px solid #CBD5E1`, shadow `0 4px 6px -1px rgba(15, 23, 42, 0.06), 0 2px 4px -2px rgba(15, 23, 42, 0.04)`.
- **Level 3 (Modals & Confirmation Sheets):** Background `#FFFFFF`, shadow `0 20px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04)`.

### Border Integrity
Every card, badge, and input utilizes a refined structural border (`#E2E8F0`). Borders reinforce structural discipline, ensuring card modules remain defined regardless of ambient lighting on client screens.

## Shapes

The interface balances sharp precision with friendly ergonomics by standardizing on balanced rounded corners.

- **Bento Widget Cards:** `rounded-2xl` (16px) or `rounded-xl` (12px), creating a contained, tactile card deck feel.
- **Interactive Buttons & Input Fields:** `rounded-lg` (8px) for crisp operational efficiency.
- **Status Pills & Micro Chips:** Full pill (`rounded-full` / 9999px) to contrast against rectangular grid modules.

## Components

### 1. Bento Stat Cards
- **Structure:** Clean white card with subtle top border accent on focus. Top row hosts the metric label in `text-muted` (`#64748B`) with an optional micro status dot; bottom row presents the large metric in `Plus Jakarta Sans 28px Bold` (`#0F172A`).
- **Interactive State:** Mild lift on hover with `border-primary/40` transition.

### 2. Status Pills
- **Geometry:** Pill shaped (`rounded-full`), padded `py-1 px-2.5`.
- **Styling:**
  - `ACTIVE` / `COMPLETED`: Soft green bg (`#ECFDF5`), bold text (`#047857`), optional 6px pulsing green dot.
  - `PENDING`: Soft amber bg (`#FFFBEB`), bold text (`#B45309`).
  - `DISPUTED` / `REVOKED` / `CANCELLED`: Soft red bg (`#FEF2F2`), bold text (`#B91C1C`).
  - `JOB / VERSION`: Neutral cool slate bg (`#F1F5F9`), text (`#475569`), monospace numeric labels.

### 3. Data Tables
- **Header:** Uppercase `label-md`, background `#F8FAFC`, border bottom `1px solid #E2E8F0`, text color `#64748B`.
- **Rows:** Minimum height 52px, alternating hover state `#F8FAFC`, subtle divider `1px solid #F1F5F9`.
- **Code Columns:** Transaction and Dispute IDs set in `label-code` (`JetBrains Mono`) with single-click copy-to-clipboard interactions.
- **Action Column:** Compact inline buttons styled with soft tinted outlines rather than heavy solid blocks.

### 4. Interactive Buttons
- **Primary:** Background `#2563EB`, text `#FFFFFF`, hover `#1D4ED8`, subtle shadow.
- **Destructive Action (Revoke / Suspend):** Secondary outline or ghost format. Default is white with red border `1px solid #FECACA` and red text `#EF4444`; on hover fills with `#FEF2F2`.
- **Utility (Refresh, Filter):** Pure white container, border `#E2E8F0`, text `#0F172A`, icon paired with `body-sm` text.

### 5. Input Fields & Dropdowns
- **Container:** Pure white `#FFFFFF`, height 40px, border `1px solid #CBD5E1`, text `#0F172A`.
- **Focus Ring:** 2px ring in `rgba(37, 99, 235, 0.2)` with border color transitioning to `#2563EB`.

### 6. Attestation Checklists (Governance / Gate Verification)
- **Container:** Structured checklist card inside a dedicated Bento container.
- **List Items:** Row item with customized 18px checkbox, bold prerequisite title in `JetBrains Mono`, and clickable markdown-referenced evidence tokens in neutral badges.