# TrustNest Project Review

## Changelog

- 2026-08-28 — Fixed seller onboarding progress-bar navigation so Step 1 and reached steps can be selected without invalid saves, while future steps remain unavailable until prerequisites are completed. (Author: GitHub Copilot; `src/pages/seller/SellerOnboardingPage.jsx`)

- 2026-08-28 — Updated the default Vitest launcher to provide the isolated local PostgreSQL test URL when `TEST_DATABASE_URL` is not already set, so the financial PostgreSQL integration file runs instead of skipping its nine tests. (Author: GitHub Copilot; `scripts/run-tests.cjs`, `package.json`)

- 2026-08-28 — Fixed seller onboarding Step 1 navigation so Next advances to Business Identity without sending the account-only step to the Steps 2–5 persistence API; Back/refresh navigation now remains usable. (Author: GitHub Copilot; `src/pages/seller/SellerOnboardingPage.jsx`)

- 2026-08-28 — Corrected seller light-theme contrast for dashboard status and onboarding eyebrow text, removed the redundant revenue label word, and increased seller search-field text spacing. (Author: GitHub Copilot; `src/components/layout/SellerLayout.jsx`, `src/pages/seller/SellerDashboardPage.jsx`)

- 2026-08-28 — Corrected seller light/dark navigation surfaces, moved desktop sidebar collapse behavior to the original menu button, removed the duplicate control and Appearance Quick Toggle, made notifications theme-aware, and fixed dashboard onboarding and Live Products contrast. (Author: GitHub Copilot; `src/components/layout/SellerLayout.jsx`, `src/components/notifications/NotificationBell.css`, `src/pages/seller/SellerDashboardPage.jsx`, `src/pages/seller/SellerSettingsPage.jsx`)
- 2026-08-28 — Removed recurring seller notification, system-status, and chatbot floating-button pulse animations, and replaced the authenticated portal's always-dark sidebar with semantic light/dark theme tokens. (Author: GitHub Copilot; `src/components/Chatbot.jsx`, `src/components/layout/SellerLayout.jsx`, `src/pages/seller/styles/material-dark.css`)
- 2026-08-27 — Updated the avatar URL integration fixture to create the active seller business membership required by seller messaging authorization, restoring coverage for all 15 HTTP integration tests. (Author: GitHub Copilot; `src/test/integration/avatarUrls.test.js`)
- 2026-08-27 — Removed the legacy Vite root max-width, centering, padding, and text alignment so the application shell fills the viewport without persistent left and right gutters. (Author: GitHub Copilot; `src/App.css`)
- 2026-08-27 — Widened the public seller registration guide content frame to 1440px with responsive gutters, keeping its hero, cards, process steps, borders, and CTA aligned across the available desktop width without changing the global marketplace container. (Author: GitHub Copilot; `src/components/layout/Layout.jsx`, `src/index.css`)
- 2026-08-24 — Removed the blocked jsDelivr Tabler stylesheet request and bundled the icon webfont locally so the frontend remains compatible with the production CSP. (Author: GitHub Copilot; `index.html`, `src/main.jsx`, `package.json`, `package-lock.json`)