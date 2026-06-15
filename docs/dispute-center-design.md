# TrustNest Phase 4 — Dispute Center & Resolution System

## 1. Database Schema & ERD Updates
The core schema changes revolve around a structured workflow for disputes, tracking evidence, messages, status logs, and final resolutions.
**New Tables Added:**
- `disputes`: Tracks the main lifecycle of the dispute (buyer vs seller).
- `dispute_evidence`: Links files/images to specific disputes.
- `dispute_messages`: A separate chat layer restricted to the context of a dispute.
- `dispute_status_logs`: Audit trail for any changes in dispute states.
- `dispute_resolutions`: Final outcome decisions, mapped to escrow refunds.
- `dispute_appeals`: Allows one-time appeals for closed disputes.
- `dispute_notifications`: Alerts specifically tailored for the dispute timeline.

## 2. API Design & Backend Services
**Endpoints added to `server.cjs`:**
- `GET /api/disputes`: List disputes for the logged-in user.
- `POST /api/disputes`: Create a dispute and freeze escrow.
- `GET /api/disputes/:id`: Fetch dispute details, evidence, and messages.
- `POST /api/disputes/:id/evidence`: Secure file upload using S3.
- `POST /api/disputes/:id/response`: Seller submits response (accept, reject, etc.).
- `POST /api/disputes/:id/messages`: Dispute-specific communication.
- `POST /api/admin/disputes/:id/resolve`: Admin resolution endpoint that handles escrow refund logic.

## 3. Escrow Integration Workflow
When a dispute is opened:
1. **Escrow Freeze:** The `POST /api/disputes` endpoint inserts an `escrow_freezes` record with status `FROZEN`.
2. **Payment State Update:** The `escrow_payments` record updates its `financial_state` to `FROZEN`.
3. **Resolution Mapping:** When an Admin resolves the dispute (`BUYER_WINS` or `PARTIAL_SETTLEMENT`), the backend unfreezes the funds and immediately calls `refundEscrowPayment` to deduct from the seller's held balance. If `SELLER_WINS`, the freeze is lifted, and the order advances to `DELIVERED` for standard release.

## 4. Admin Investigation Workflow
1. **Case Triage:** Admins view disputes categorized by urgency (e.g. high-value orders, unanswered seller deadlines).
2. **Review:** Admin inspects the `dispute_evidence` and reads `dispute_messages`.
3. **Internal Notes:** Admins can leave `is_internal_note=true` messages only visible to other admins.
4. **Resolution Execution:** Admin selects a resolution type and optionally inputs a refund amount. The Escrow module automatically acts on the decision.

## 5. RBAC Rules
- **BUYER:** Can open disputes, submit evidence, send messages, appeal.
- **SELLER:** Can view disputes assigned to them, submit responses, upload evidence, send messages.
- **ADMIN (`DISPUTE_RESOLUTION_SPECIALIST`):** Can view all disputes, post internal notes, request info, freeze/unfreeze escrow, and execute resolutions.

## 6. Fraud Detection Rules
*To be implemented as periodic cron jobs or async evaluation queues:*
1. **Repeated Buyer Claims:** Flag buyer if > 3 disputes opened in 30 days.
2. **High Refund Patterns:** Flag seller if > 10% of their fulfilled orders result in disputes.
3. **Fake Evidence:** Check `file_size` and EXIF metadata anomalies.
4. **Collusion Attempts:** Identify if buyer and seller share similar IP addresses (tracked via Escrow Ledger).

## 7. Notification Flows
1. **Dispute Opened:** Email + In-App to Seller ("A dispute has been opened on your order").
2. **Evidence Submitted:** In-App to Admin ("New evidence uploaded by User X").
3. **Seller Responded:** Email + In-App to Buyer.
4. **Resolution Issued:** Email + In-App to Buyer and Seller detailing the escrow impact.

## 8. Analytics Requirements
Admin Dashboard metrics needed:
- Total Disputes (Volume over 30 days).
- Open Cases vs Resolved Cases.
- Average Resolution Time (Target: < 48 hours).
- Buyer Win Rate vs Seller Win Rate.
- Total Refund Amounts due to disputes.

## 9. Step-by-Step Implementation Order
1. **Database Migration:** Execute the new SQL schema dropping the old `disputes` table and adding the 7 new ones. *(Completed)*
2. **Backend API Routes:** Add the `server.cjs` routes for dispute creation, evidence uploading via S3/multer, and admin resolution. *(Completed)*
3. **Escrow Service Update:** Hook the `refundEscrowPayment` logic into the admin resolution controller. *(Completed)*
4. **Frontend Buyer Portal:** Update `DisputesPage.jsx` to handle the new categories, resolution inputs, and file attachments. *(Completed)*
5. **Frontend Seller Portal:** Build `SellerDisputesPage.jsx` for sellers to view and respond to disputes.
6. **Frontend Admin Portal:** Build the `AdminDisputeCenterPage.jsx` to list cases, review evidence, and resolve.
7. **Fraud & Analytics Jobs:** Add periodic jobs to aggregate analytics and flag fraudulent accounts.