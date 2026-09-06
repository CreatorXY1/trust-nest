# TrustNest Project Review

## Changelog
- 2026-09-06 — Fixed seller onboarding ownership radio labels so Yes and No use the active seller theme foreground: dark text in light mode and light text in dark mode. (Author: GitHub Copilot; `src/styles/seller-public.css`)
- 2026-09-06 — Implemented deterministic seller onboarding step-bar states from persisted progress and onboarding statuses: completed steps are green, the next uncompleted step is white, and future steps are gray. Scoped the bar colors against dark-theme overrides, removed disabled opacity distortion, handled rejected/resubmission states, and added semantic regression coverage. (Author: GitHub Copilot; `src/pages/seller/SellerOnboardingPage.jsx`, `src/styles/seller-public.css`, `src/test/unit/SellerOnboardingPage.stepBar.test.jsx`)
- 2026-09-06 — Added a uniform slate outline to all five seller onboarding step bars so green, white, and gray states remain visibly separated from both light and dark theme surfaces. (Author: GitHub Copilot; `src/styles/seller-public.css`, `src/test/unit/SellerOnboardingPage.stepBar.test.jsx`)
- 2026-08-31 — Fixed persistent "Failed to process password reset request" error by correcting `ALPHA_EMAIL_MODE` initialization to use OR fallback instead of nullish coalescing, preventing empty strings from bypassing the 'console' default mode. The fix uses `(String(value).trim().toLowerCase() || 'console')` pattern to handle empty strings, undefined, and whitespace correctly in both server.cjs and AuthService.cjs. (Author: GitHub Copilot; `server.cjs` line 221, `backend/src/services/AuthService.cjs` line 120)
- 2026-08-31 — Fixed the password-reset fail-closed bug by defaulting the Alpha email gate to `console` mode and documenting the missing `ALPHA_EMAIL_MODE` configuration in the local environment templates. This prevents valid user reset requests from being rejected with the misleading “Failed to process password reset request” error while the app is running without an allowlist. (Author: Jeffrey Autentico; `server.cjs`, `.env`, `.env.example`)

- 2026-08-31 — Fixed local login requests being sent to a hardcoded API port by making the Vite HTTP and Socket.IO proxy target configurable through `VITE_API_PROXY_TARGET`, preserving port 4000 as the default and supporting test backends such as port 4010. (Author: GitHub Copilot; `vite.config.js`, `.env.example`)

- 2026-08-31 — Fixed the backend startup regression by restoring legacy client-origin compatibility for OAuth/auth route registration: `CLIENT_URL`/`SELLER_CLIENT_URL` now resolve through the current `CLIENT_ORIGIN`/`SELLER_CLIENT_ORIGIN` config without crashing server boot. (Author: Jeffrey Autentico; `server.cjs`, `backend/src/routes/auth.routes.cjs`)

- 2026-09-04 — Extended buyer and seller OTP validity to five minutes, improved seller portal light/dark contrast, made completed onboarding progress bars green, preserved dark readable ownership choices, and kept the marketplace link visible on mobile devices. (Author: GitHub Copilot; `backend/src/services/AuthService.cjs`, `src/components/auth/OtpVerificationModal.jsx`, `src/pages/auth/LoginPage.jsx`, `src/pages/auth/OAuthCallbackPage.jsx`, `src/pages/auth/RegisterPage.jsx`, `src/pages/seller/SellerLoginPage.jsx`, `src/pages/seller/SellerOnboardingPage.jsx`, `src/styles/seller-public.css`)

- 2026-08-31 — Corrected the About page theme contrast by forcing the dark-panel heading and eyebrow labels to remain white, and replaced the orange CTA/gold accent treatment with a neutral white-smoke palette for the public marketplace buttons. (Author: Jeffrey Autentico; `src/index.css`, `src/styles/marketplace.css`, `src/pages/AboutPage.jsx`)

- 2026-08-29 — Normalized the buyer/seller theme font stacks so switching between light and dark mode no longer changes the text typography; the shared design tokens now keep a consistent Inter/Poppins stack across the app. (Author: Jeffrey Autentico; `src/components/layout/SellerLayout.jsx`, `src/pages/seller/styles/material-dark.css`)

- 2026-08-29 — Added a dedicated About page for TrustNest with a mission-first narrative, trust pillars, and conversion-focused CTA blocks; the buyer navbar now links directly to the new route. (Author: Jeffrey Autentico; `src/pages/AboutPage.jsx`, `src/App.jsx`, `src/components/layout/Navbar.jsx`)

- 2026-08-29 — Adjusted the Davao store directory to respect the site dark theme: the map and stat cards now use dark surfaces with white foreground text, and the empty Featured picks section was removed. (Author: Jeffrey Autentico; `src/pages/stores/StoreSearchPage.jsx`, `src/index.css`)

- 2026-08-29 — Restricted the Davao store directory to TrustNest-verified sellers only, removed placeholder/duplicate shop entries, kept the public map to a real Davao city image, and left the page in a verified-only empty state until seller addresses are approved. (Author: Jeffrey Autentico; `src/pages/stores/StoreSearchPage.jsx`)

- 2026-08-29 — Added a dedicated Davao City store-directory experience with a searchable verified shop directory, a live city map, and product highlights kept distinct from the catalog page; the Stores nav item now routes to `/stores`. (Author: Jeffrey Autentico; `src/pages/stores/StoreSearchPage.jsx`, `src/App.jsx`, `src/components/layout/Navbar.jsx`)

- 2026-08-29 — Replaced the buyer navigation links for Categories and How it works with functional Stores and About us links. (Author: GitHub Copilot; `src/components/layout/Navbar.jsx`)

- 2026-08-29 — Fixed the buyer login portal disappearing after Google sign-in cancellation or browser back navigation by keeping `LoginPage` hook order stable across the auth bootstrap loading transition, and added a regression test. (Author: GitHub Copilot; `src/pages/auth/LoginPage.jsx`, `src/test/unit/loginPage.test.jsx`)

- 2026-08-29 — Simplified the buyer sign-in experience by removing the “Buyer” label, deleting the announcement banner, adding a compact customer/seller selector with a subtle blue accent, and switching the TrustNest logo pulse to a blue glow. (Author: Jeffrey Autentico; `src/components/layout/Layout.jsx`, `src/pages/auth/LoginPage.jsx`, `src/index.css`, `src/components/layout/Navbar.jsx`)

- 2026-08-28 — Preserved a 320px minimum desktop width for the seller navigation search field so its placeholder remains visible alongside the icon and shortcut hint. (Author: GitHub Copilot; `src/components/layout/SellerLayout.jsx`)

- 2026-08-28 — Isolated chatbot status/link selectors, corrected seller dashboard light-theme text leakage, changed registration controls to red, switched revenue branding to wallet/green, and added ring indicators to the Active orders and Low stock cards. (Author: GitHub Copilot; `src/components/Chatbot.jsx`, `src/components/layout/BrandLogo.jsx`, `src/components/layout/SellerLayout.jsx`, `src/index.css`, `src/pages/seller/SellerDashboardPage.jsx`)

- 2026-08-28 — Standardized seller escrow summary cards to use the shared monochrome foreground color, removing per-metric RGB accent colors. (Author: GitHub Copilot; `src/pages/seller/SellerEscrowPage.jsx`)

- 2026-08-28 — Fixed seller escrow activity queries returning HTTP 500 by qualifying the joined ledger seller filter as `el.seller_id`. (Author: GitHub Copilot; `backend/src/repositories/EscrowRepository.cjs`)

- 2026-08-28 — Matched the shared form-input rule's full selector specificity, including its input-type exclusions, so seller search padding cannot be reset and the search icon no longer overlaps the placeholder; constrained the search field at tablet widths. (Author: GitHub Copilot; `src/pages/seller/styles/material-dark.css`, `src/components/layout/SellerLayout.jsx`)

- 2026-08-28 — Corrected the seller search field's material theme override, which was resetting the icon spacing. (Author: GitHub Copilot; `src/pages/seller/styles/material-dark.css`)

- 2026-08-28 — Corrected seller light-theme contrast for dashboard status and onboarding eyebrow text, removed the redundant revenue label word, and increased seller search-field text spacing. (Author: GitHub Copilot; `src/components/layout/SellerLayout.jsx`, `src/pages/seller/SellerDashboardPage.jsx`)

- 2026-08-28 — Corrected seller light/dark navigation surfaces, moved desktop sidebar collapse behavior to the original menu button, removed the duplicate control and Appearance Quick Toggle, made notifications theme-aware, and fixed dashboard onboarding and Live Products contrast. (Author: GitHub Copilot; `src/components/layout/SellerLayout.jsx`, `src/components/notifications/NotificationBell.css`, `src/pages/seller/SellerDashboardPage.jsx`, `src/pages/seller/SellerSettingsPage.jsx`)
- 2026-08-28 — Removed recurring seller notification, system-status, and chatbot floating-button pulse animations, and replaced the authenticated portal's always-dark sidebar with semantic light/dark theme tokens. (Author: GitHub Copilot; `src/components/Chatbot.jsx`, `src/components/layout/SellerLayout.jsx`, `src/pages/seller/styles/material-dark.css`)
- 2026-08-27 — Updated the avatar URL integration fixture to create the active seller business membership required by seller messaging authorization, restoring coverage for all 15 HTTP integration tests. (Author: GitHub Copilot; `src/test/integration/avatarUrls.test.js`)
- 2026-08-27 — Removed the legacy Vite root max-width, centering, padding, and text alignment so the application shell fills the viewport without persistent left and right gutters. (Author: GitHub Copilot; `src/App.css`)
- 2026-08-27 — Widened the public seller registration guide content frame to 1440px with responsive gutters, keeping its hero, cards, process steps, borders, and CTA aligned across the available desktop width without changing the global marketplace container. (Author: GitHub Copilot; `src/components/layout/Layout.jsx`, `src/index.css`)
- 2026-08-24 — Removed the blocked jsDelivr Tabler stylesheet request and bundled the icon webfont locally so the frontend remains compatible with the production CSP. (Author: GitHub Copilot; `index.html`, `src/main.jsx`, `package.json`, `package-lock.json`)