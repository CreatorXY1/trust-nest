# TrustNest Project Review

## Changelog

- 2026-08-28 — Removed recurring seller notification, system-status, and chatbot floating-button pulse animations, and replaced the authenticated portal's always-dark sidebar with semantic light/dark theme tokens. (Author: GitHub Copilot; `src/components/Chatbot.jsx`, `src/components/layout/SellerLayout.jsx`, `src/pages/seller/styles/material-dark.css`)
- 2026-08-27 — Updated the avatar URL integration fixture to create the active seller business membership required by seller messaging authorization, restoring coverage for all 15 HTTP integration tests. (Author: GitHub Copilot; `src/test/integration/avatarUrls.test.js`)
- 2026-08-27 — Removed the legacy Vite root max-width, centering, padding, and text alignment so the application shell fills the viewport without persistent left and right gutters. (Author: GitHub Copilot; `src/App.css`)
- 2026-08-27 — Widened the public seller registration guide content frame to 1440px with responsive gutters, keeping its hero, cards, process steps, borders, and CTA aligned across the available desktop width without changing the global marketplace container. (Author: GitHub Copilot; `src/components/layout/Layout.jsx`, `src/index.css`)
- 2026-08-24 — Removed the blocked jsDelivr Tabler stylesheet request and bundled the icon webfont locally so the frontend remains compatible with the production CSP. (Author: GitHub Copilot; `index.html`, `src/main.jsx`, `package.json`, `package-lock.json`)