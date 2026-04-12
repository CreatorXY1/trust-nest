# TrustNest — Product Overview

TrustNest is an escrow-based e-commerce marketplace that protects buyers and sellers through held payments. It supports three user-facing portals and a separate admin desktop application.

## User Roles

- **Buyer** — browses products, places orders, manages disputes and feedback
- **Seller** — lists products, fulfills orders, manages a storefront (business or individual)
- **Reseller** — similar to seller but operates under a reseller account type. The differences is that it only sell used item.
- **Admin** — internal staff using a Python desktop app; role-based access across departments (Product & Category Management, Seller Management & Vendor Relations, Buyer Support & Customer Service, Technology & Development, Payments & Finance, Logistics & Fulfillment, Marketing & Growth, and Legal & Compliance)

## Core Features

- Escrow payment flow via Stripe (funds held until buyer confirms receipt and verify it by the Payment & Finance Department)
- QR code-based delivery handover verification
- Real-time messaging between buyers and sellers via Socket.IO
- Dispute resolution system
- Seller and reseller onboarding (multi-step)
- Product listings with image uploads (AWS S3 or local fallback)
- Multi-currency support with live exchange rates
- Account deletion with 30-day grace period
- Admin invite-based onboarding with role/department assignment
- Seller & Reseller badge to identify credibility legitmate 

## Deployment

- Web + API: single Node.js service (Render-compatible)
- Database: PostgreSQL (Neon recommended for free tier)
- Admin app: Python/Tkinter desktop executable (Windows `.exe` via PyInstaller)
