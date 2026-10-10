# Store Hub Alpha — Payout Workflow UI Report

**Date:** 2026-10-01 (Asia/Manila)  
**Result:** PASS — local frontend implementation and focused verification  
**Scope:** Manager/Seller Store Hub payout interface using existing APIs. No backend, schema, provider, escrow, runtime-gate, or Stage 6 changes.

## Implemented

- Added a shared payout panel backed by the existing Store Hub API routes. Business scope remains server-resolved; the UI sends no business ID as authorization input.
- Seller interface displays current/latest payout destination status with only the masked final four account characters and lets a Seller submit a reasoned change request.
- Manager interface lists business-scoped Seller requests, allows approval or a reasoned decline, and accepts replacement destination details only when an approved Seller request is selected.
- New destination state is shown as awaiting Admin/Finance verification. The interface does not claim that submitted details are active before verification.
- Manager payout controls appear in the Manager workspace. Seller controls appear in Store Hub Seller settings. Existing non-Store-Hub seller payout settings remain on their previous view.
- Store Hub Seller settings no longer load legacy seller-onboarding business/payout data; Store Hub business identity settings are presented as Manager/Admin-managed.
- Sensitive account identifiers are not displayed from API responses, persisted in browser storage, or included in UI messages. The API contract returns only masked values; server-side encryption remains unchanged.

## Verification

- `npx vitest --run src/test/unit/StoreHubPayoutPanel.test.jsx --reporter=dot` — **PASS**, 3 tests.
  - Seller submits a payout-change request and has no Manager review controls.
  - Manager approves a request and submits a replacement only against the approved request; API response display remains masked.
  - Decline is disabled until a reason of at least 10 characters is entered.
- `npx eslint src/pages/storeHub/StoreHubPayoutPanel.jsx src/pages/seller/SellerSettingsPage.jsx src/components/layout/StoreHubRoleLayout.jsx src/services/api.js src/test/unit/StoreHubPayoutPanel.test.jsx` — **PASS**.
- `npm run build` — **PASS**. Vite reports the repository's existing large-bundle warning; build completed successfully.

## Boundaries and remaining verification

- Tests use mocked API responses. No live Store Hub account, payout request, bank details, database, Render service, Neon database, or payout provider was accessed.
- Server-side role checks and transaction behavior remain those of the existing endpoints; this report is not a substitute for backend/API authorization tests or hosted parity verification.
- Admin/Finance destination review remains outside Manager and Seller interfaces. Escrow and payment execution remain outside Store Hub.
- S6-02 remains **ON HOLD**; Stage 6 and production readiness remain **BLOCKED**; all runtime gates remain **CLOSED**.
