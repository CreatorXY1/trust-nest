# Implementation Plan: Trading Market Page

## Overview

This implementation adds a peer-to-peer Trading Market Page to TrustNest's buyer portal. Any authenticated user becomes a Trader — acting as Trader_Seller when posting and Trader_Buyer when purchasing. The work spans: new DB tables, backend route group `/api/trading`, frontend pages in `src/pages/trading/`, shared components in `src/components/trading/`, PDF contract generation via pdfkit, and Socket.IO notifications. Existing Stripe escrow, AWS S3, and messaging infrastructure are reused.

## Tasks

- [x] 1. Database schema — trading tables
  - [x] 1.1 Add `ensureTradingTables()` migration function in server.cjs
    - Create `trading_posts` table with all columns and constraints
    - Create `trading_post_comments` table
    - Create `trading_transactions` table
    - Create `trading_trade_offers` table
    - Add `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS trading_post_id` migration
    - Create all indexes defined in the design
    - Call `ensureTradingTables()` in the server startup sequence alongside existing migration functions
    - _Requirements: 2.1, 6.1, 7.1, 8.1, 11.1_

- [x] 2. Backend — category and profile validators
  - [x] 2.1 Implement `TRADING_PERMITTED_CATEGORIES` constant and `validateTradingCategory(category)` helper in server.cjs
    - List must contain exactly: Furniture, Appliances, Kitchenware, Bedding & Linens, Lighting, Storage & Organization, Home Décor, Bathroom Essentials, Garden & Outdoor
    - Returns true iff category is in the permitted list
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 2.2 Implement `validateTraderProfilePhoto(userId)` helper in server.cjs
    - Queries users table for avatar_url
    - Returns true iff avatar_url is non-null and non-empty
    - _Requirements: 4.1, 4.2, 4.4_

  - [ ]* 2.3 Write property-based test: category validation
    - **Property 7: Category Validation**
    - **Validates: Requirements 3.2, 3.4, 3.5**
    - For any string, validateTradingCategory returns true iff string is in permitted list
    - Use fast-check `fc.string()` arbitrary
    - File: `src/test/properties/tradingCategoryValidation.test.js`

  - [ ]* 2.4 Write property-based test: profile photo gate
    - **Property 8: Profile Photo Gate**
    - **Validates: Requirements 4.1, 4.2, 4.4**
    - For any user with/without avatar_url, post submission succeeds iff avatar_url is set
    - File: `src/test/properties/tradingProfileGate.test.js`

- [x] 3. Backend — trading posts CRUD routes
  - [x] 3.1 Implement `GET /api/trading/posts` — browse with filters and search
    - Query `trading_posts` WHERE status = 'active'
    - Support query params: category, min_price, max_price, location, fulfillment_method, q (search)
    - Search matches title, description, or brand (case-insensitive ILIKE)
    - Sort by created_at DESC
    - JOIN users for seller_name and seller_avatar_url
    - Return paginated results (limit 20, offset via page param)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x] 3.2 Implement `POST /api/trading/posts` — create post
    - Require auth middleware
    - Call validateTraderProfilePhoto — return 400 if not set
    - Call validateTradingCategory — return 400 if not permitted
    - Validate all required fields; return 400 with missing field list if any absent
    - Validate photo count (1–10) and video count (0–1)
    - INSERT into trading_posts
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 4.1_

  - [x] 3.3 Implement `GET /api/trading/posts/:id` — post detail with comments
    - JOIN users for seller info
    - Fetch comments with author info and nested replies
    - Sort comments ascending by created_at
    - _Requirements: 5.1, 5.4_

  - [x] 3.4 Implement `PUT /api/trading/posts/:id` — edit post
    - Require auth; verify req.user.id === post.seller_id (403 otherwise)
    - Check for active transaction (status in contract_agreed, payment_held, completed) — block price/item edits if found
    - Update allowed fields
    - _Requirements: 12.1, 12.5_

  - [x] 3.5 Implement `DELETE /api/trading/posts/:id` — delete post
    - Require auth; verify ownership
    - Set status = 'deleted' (soft delete)
    - _Requirements: 12.3_

  - [x] 3.6 Implement `PATCH /api/trading/posts/:id/status` — mark as sold
    - Require auth; verify ownership
    - Set status = 'sold'
    - _Requirements: 12.2_

  - [x] 3.7 Implement `GET /api/trading/my-posts` — own posts all statuses
    - Return all posts for req.user.id regardless of status
    - _Requirements: 12.4_

  - [ ]* 3.8 Write property-based tests: post listing and filtering
    - **Property 1: Post Listing Sort Order** — `src/test/properties/tradingPostSortOrder.test.js`
    - **Property 2: Filter Correctness** — `src/test/properties/tradingPostFiltering.test.js`
    - **Property 3: Search Containment** — `src/test/properties/tradingPostSearch.test.js`
    - **Property 6: Missing Required Fields Rejection** — `src/test/properties/tradingPostValidation.test.js`
    - **Property 22: Active Transaction Post Lock** — `src/test/properties/tradingPostLock.test.js`
    - **Validates: Requirements 1.1, 1.2, 1.3, 2.5, 12.5**

- [x] 4. Backend — media upload route
  - [x] 4.1 Implement `POST /api/trading/posts/media` — upload photos and video
    - Require auth
    - Use existing Multer + S3 upload pattern from seller product photo upload
    - Validate MIME type: photos must be jpeg/png/webp (≤ 10 MB each); video must be mp4/quicktime (≤ 100 MB)
    - Return array of S3 URLs
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ]* 4.2 Write property-based tests: media validation
    - **Property 5: Photo Count Validation** — `src/test/properties/tradingMediaValidation.test.js`
    - **Property 23: Photo Upload Validation** — `src/test/properties/tradingPhotoUpload.test.js`
    - **Property 24: Video Upload Validation** — `src/test/properties/tradingVideoUpload.test.js`
    - **Validates: Requirements 2.2, 13.1, 13.2**

- [x] 5. Backend — comments routes
  - [x] 5.1 Implement `POST /api/trading/posts/:id/comments` — add comment
    - Require auth
    - Validate content is non-empty and non-whitespace-only
    - INSERT into trading_post_comments with parent_comment_id = null
    - Emit Socket.IO event `trading:comment_new` to seller's room
    - _Requirements: 5.1, 5.2, 5.5, 14.1_

  - [x] 5.2 Implement `POST /api/trading/posts/:id/comments/:cid/reply` — reply to comment
    - Require auth; verify req.user.id === post.seller_id (only seller can reply)
    - INSERT into trading_post_comments with parent_comment_id = cid
    - _Requirements: 5.3_

  - [ ]* 5.3 Write property-based tests: comment validation and ordering
    - **Property 10: Comment Sort Order** — `src/test/properties/tradingCommentSort.test.js`
    - **Property 11: Empty Comment Rejection** — `src/test/properties/tradingCommentValidation.test.js`
    - **Validates: Requirements 5.4, 5.5**

- [x] 6. Backend — P2P chat routes
  - [x] 6.1 Implement `POST /api/trading/chat` — create or resume conversation
    - Require auth
    - Look up existing conversation WHERE trading_post_id = post_id AND buyer_id = req.user.id
    - If not found, INSERT new conversation with trading_post_id set
    - Return conversation_id (idempotent)
    - _Requirements: 6.1, 6.3_

  - [x] 6.2 Implement `GET /api/trading/chat/:conversationId` — get messages
    - Require auth; verify user is buyer or seller of this conversation
    - Return messages with sender info, plus trading post summary (title, primary_image, price)
    - _Requirements: 6.4_

  - [x] 6.3 Implement `POST /api/trading/chat/:conversationId/message` — send message
    - Require auth; verify participant
    - INSERT into messages table
    - Emit Socket.IO `trading:message_new` to conversation room
    - _Requirements: 6.2, 6.6, 14.2_

  - [x] 6.4 Implement `POST /api/trading/chat/:conversationId/offer` — submit trade offer
    - Require auth; verify req.user.id === conversation.buyer_id
    - Validate required fields: offered_item_title, offered_item_condition, offered_item_description, at least one image
    - INSERT into trading_trade_offers
    - Emit Socket.IO `trading:offer_received` to seller's room
    - _Requirements: 7.1, 7.4, 14.3_

  - [x] 6.5 Implement `PATCH /api/trading/chat/:conversationId/offer/:offerId` — accept/decline offer
    - Require auth; verify req.user.id === conversation.seller_id
    - Update trading_trade_offers.status to 'accepted' or 'declined'
    - If accepted: create trading_transaction record, emit `trading:offer_accepted`
    - If declined: emit `trading:offer_declined` to buyer's room
    - _Requirements: 7.2, 7.3_

  - [ ]* 6.6 Write property-based test: chat idempotency
    - **Property 13: P2P Chat Idempotency**
    - **Validates: Requirements 6.1**
    - For any (post_id, buyer_id) pair, calling POST /trading/chat multiple times returns same conversation_id
    - File: `src/test/properties/tradingChatIdempotency.test.js`

  - [ ]* 6.7 Write property-based test: trade offer required fields
    - **Property 14: Trade Offer Required Fields**
    - **Validates: Requirements 7.4**
    - File: `src/test/properties/tradingTradeOfferValidation.test.js`

- [x] 7. Backend — contract routes and PDF generation
  - [x] 7.1 Install pdfkit dependency
    - `npm install pdfkit`
    - Add to server.cjs: `const PDFDocument = require('pdfkit')`
    - _Requirements: 9.5, 10.5_

  - [x] 7.2 Implement `generateContractPDF(contractData, contractType)` helper in server.cjs
    - Accept contractData object with all fields defined in design (seller, buyer, item, price, payment_method, dates, inspection fields for type B)
    - Use pdfkit to build the document:
      - Header: TrustNest branding, contract title, date
      - Party details section: seller and buyer info
      - Item details section
      - All clauses for Contract A (10 clauses) or Contract B (10 + inspection clauses)
      - Escrow-specific clause text when payment_method = 'online_escrow'
      - Signature blocks for Trader_Seller, Trader_Buyer, Witness 1, Witness 2
    - Return PDF as Buffer
    - Upload buffer to S3, return URL
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 10.2, 10.3, 10.4, 10.5_

  - [x] 7.3 Implement `POST /api/trading/contract/initiate` — buyer initiates contract
    - Require auth; verify req.user.id === transaction.buyer_id
    - Set buyer_agreed_at, contract_type (default 'A' unless inspection_period_days provided)
    - Update transaction status to 'contract_proposed'
    - Emit Socket.IO `trading:contract_proposed` to seller's room with contract preview data
    - _Requirements: 8.1, 8.6, 10.1_

  - [x] 7.4 Implement `POST /api/trading/contract/respond` — seller responds to contract
    - Require auth; verify req.user.id === transaction.seller_id
    - If agreed: set seller_agreed_at, call generateContractPDF, upload to S3, attach PDF message to conversation, update status to 'contract_agreed', emit `trading:contract_ready` to both parties
    - If declined: update status to 'cancelled', emit `trading:contract_declined` to buyer's room
    - _Requirements: 8.2, 8.4, 8.5, 14.4_

  - [ ]* 7.5 Write property-based tests: contract type defaulting
    - **Property 15: Contract Defaults to Type A**
    - **Validates: Requirements 8.6, 10.1**
    - File: `src/test/properties/tradingContractType.test.js`

  - [ ]* 7.6 Write property-based tests: Contract A round-trip and structure
    - **Property 16: Contract A Round-Trip Data Integrity**
    - **Property 17: Contract A Structural Completeness**
    - **Property 18: Contract A Escrow Clauses**
    - **Validates: Requirements 9.2, 9.3, 9.4, 9.6**
    - Generate random ContractA data, generate PDF, parse PDF text, verify fields and structure
    - File: `src/test/properties/tradingContractARoundTrip.test.js`

  - [ ]* 7.7 Write property-based tests: Contract B round-trip and structure
    - **Property 19: Contract B Round-Trip Data Integrity**
    - **Property 20: Contract B Inspection Clauses**
    - **Validates: Requirements 10.3, 10.6**
    - File: `src/test/properties/tradingContractBRoundTrip.test.js`

- [x] 8. Backend — escrow integration for trading transactions
  - [x] 8.1 Implement `POST /api/trading/payment/intent` — create Stripe payment intent for trading transaction
    - Require auth; verify req.user.id === transaction.buyer_id
    - Verify transaction.status = 'contract_agreed' and payment_method = 'online_escrow'
    - Reuse existing Stripe payment intent creation pattern from `/api/payments/intent`
    - Store payment_intent_id on trading_transactions
    - _Requirements: 11.1, 11.6_

  - [x] 8.2 Implement `POST /api/trading/payment/confirm-receipt` — buyer confirms receipt
    - Require auth; verify req.user.id === transaction.buyer_id
    - Capture Stripe payment intent (release escrow)
    - Update transaction status to 'completed'
    - Emit Socket.IO `trading:payment_released` to seller's room
    - _Requirements: 11.2, 14.5_

  - [ ]* 8.3 Write property-based test: cash transactions bypass escrow
    - **Property 21: Cash Transactions Bypass Escrow**
    - **Validates: Requirements 11.5**
    - File: `src/test/properties/tradingCashEscrow.test.js`

- [x] 9. Frontend — `tradingAPI` in src/services/api.js
  - Add all tradingAPI methods as defined in the design document
  - _Requirements: all_

- [x] 10. Frontend — shared trading components
  - [x] 10.1 Create `src/components/trading/TradingPostCard.jsx`
    - Display: primary media (image or video thumbnail), title, price (formatted via useCurrency), condition badge, seller name + avatar, location, fulfillment method badge
    - Link to post detail page
    - _Requirements: 1.5_

  - [x] 10.2 Create `src/components/trading/TradingPostForm.jsx`
    - All required fields: title, description, brand, category (dropdown from TRADING_PERMITTED_CATEGORIES), condition, price, fulfillment method (radio), payment method (radio), location, trade toggle
    - Media upload section: photo grid (1–10) + video slot (0–1)
    - Profile photo notice banner
    - Client-side validation with field-level error messages
    - _Requirements: 2.1, 2.6, 2.7, 2.8, 2.9, 4.3_

  - [x] 10.3 Create `src/components/trading/TradingCommentSection.jsx`
    - Display comments sorted ascending by created_at
    - Each comment: author avatar (Avatar component), display name, timestamp, content (50-char preview + "Read more")
    - Nested replies indented under parent comment
    - Comment input form (auth-gated)
    - _Requirements: 5.1, 5.3, 5.4, 5.6_

  - [x] 10.4 Create `src/components/trading/TradeOfferCard.jsx`
    - Structured card showing: offered item title, condition, description, photo(s)
    - Accept/Decline buttons visible only to Trader_Seller
    - Status badge (pending/accepted/declined)
    - _Requirements: 7.1, 7.2, 7.3_

  - [x] 10.5 Create `src/components/trading/TradeContractModal.jsx`
    - Full-screen modal with scrollable contract content
    - Pre-filled fields: both parties' info, item details, price, payment method, date
    - Contract type selector (A vs B) with inspection options for Contract B
    - "I Agree" and "Decline" buttons
    - Loading state while PDF is being generated
    - _Requirements: 8.1, 8.2, 8.3, 8.6, 10.1, 10.2_

  - [ ]* 10.6 Write unit tests for TradingPostCard field completeness
    - **Property 4: Post Card Field Completeness**
    - **Validates: Requirements 1.5**
    - File: `src/test/unit/TradingPostCard.test.jsx`

  - [ ]* 10.7 Write unit tests for TradingCommentSection
    - **Property 9: Comment Display Fields**
    - **Property 12: Comment Preview Truncation**
    - **Validates: Requirements 5.1, 5.6**
    - File: `src/test/unit/TradingCommentSection.test.jsx`

  - [ ]* 10.8 Write property-based tests for comment truncation
    - **Property 12: Comment Preview Truncation**
    - **Validates: Requirements 5.6**
    - File: `src/test/properties/tradingCommentTruncation.test.js`

- [x] 11. Frontend — trading pages
  - [x] 11.1 Create `src/pages/trading/TradingMarketPage.jsx`
    - Fetch posts via tradingAPI.listPosts() on mount
    - Filter bar: category, price range, location, fulfillment method
    - Search input with debounce
    - Post grid using TradingPostCard
    - Loading skeleton and empty state message
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x] 11.2 Create `src/pages/trading/TradingPostingPage.jsx`
    - Create mode: blank TradingPostForm
    - Edit mode: pre-filled TradingPostForm (reads postId from URL params)
    - Media upload via tradingAPI.uploadPostMedia()
    - Submit via tradingAPI.createPost() or tradingAPI.updatePost()
    - Redirect to post detail on success
    - _Requirements: 2.1–2.9, 4.3, 12.1_

  - [x] 11.3 Create `src/pages/trading/TradingPostDetailPage.jsx`
    - Fetch post detail via tradingAPI.getPost()
    - Media gallery (photo carousel + video player)
    - Seller info section
    - "Chat" button → navigates to TradingChatPage
    - "Agree to Buy" button → opens TradeContractModal
    - TradingCommentSection
    - _Requirements: 5.1–5.6, 6.1, 6.3, 8.1_

  - [x] 11.4 Create `src/pages/trading/TradingMyPostsPage.jsx`
    - Fetch own posts via tradingAPI.myPosts()
    - Tabs: Active / Sold / Deleted
    - Each post card: edit button, mark-as-sold button, delete button
    - _Requirements: 12.1–12.4_

  - [x] 11.5 Create `src/pages/trading/TradingChatPage.jsx`
    - Fetch messages via tradingAPI.getChatMessages()
    - Trading post summary header (title, primary image, price)
    - Message list with sender avatars (reuse Avatar component)
    - Message input with image attachment (max 5)
    - Trade offer button → opens trade offer form
    - TradeOfferCard rendered for offer messages
    - TradeContractModal triggered on offer acceptance or "Agree to Buy"
    - Socket.IO listeners: trading:message_new, trading:offer_received, trading:contract_ready
    - _Requirements: 6.2, 6.4, 6.5, 6.6, 7.1–7.5, 8.1–8.6, 14.2–14.4_

- [x] 12. Frontend — routing
  - [x] 12.1 Add trading routes to `src/App.jsx`
    - `/trading` → TradingMarketPage (inside ProtectedLayout — auth required)
    - `/trading/post/new` → TradingPostingPage (ProtectedLayout)
    - `/trading/post/:id` → TradingPostDetailPage (ProtectedLayout)
    - `/trading/post/:id/edit` → TradingPostingPage in edit mode (ProtectedLayout)
    - `/trading/my-posts` → TradingMyPostsPage (ProtectedLayout)
    - `/trading/chat/:conversationId` → TradingChatPage (ProtectedLayout)
    - _Requirements: all_

- [x] 13. Frontend — Socket.IO integration
  - [x] 13.1 Add trading Socket.IO event listeners in TradingMarketPage and TradingChatPage
    - `trading:comment_new` — append new comment to post detail
    - `trading:message_new` — append new message to chat
    - `trading:offer_received` — show TradeOfferCard in chat (seller view)
    - `trading:offer_accepted` / `trading:offer_declined` — update offer card status
    - `trading:contract_proposed` — show TradeContractModal (seller view)
    - `trading:contract_ready` — show PDF download link in chat
    - `trading:payment_released` / `trading:payment_held` — show notification
    - _Requirements: 14.1–14.5_

  - [x] 13.2 Add trading Socket.IO room join/leave in server.cjs
    - On socket connection: join room `trading:user:{userId}` for personal notifications
    - On chat open: join room `trading:chat:{conversationId}`
    - _Requirements: 14.1–14.5_

- [x] 14. Navigation — add Trading Market link to buyer portal
  - Add "Trading Market" link to the buyer portal navigation (Layout component)
  - Link points to `/trading`
  - _Requirements: 1.1_

- [x] 15. Final checkpoint — end-to-end verification
  - Verify browse, filter, and search work correctly
  - Verify post creation with category validation and profile photo gate
  - Verify P2P chat creation and real-time messaging
  - Verify trade offer flow (submit → accept/decline)
  - Verify contract agreement flow (initiate → respond → PDF generated → delivered to chat)
  - Verify escrow payment flow for online transactions
  - Verify post management (edit, mark sold, delete, my-posts)
  - Verify all property-based tests pass

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- No new user role is needed — any authenticated `buyer` role user can access all trading features
- All new DB tables use `CREATE TABLE IF NOT EXISTS` and column additions use `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`
- pdfkit must be installed before implementing contract generation (Task 7.1)
- The `tradingAPI` in api.js must be added before implementing frontend pages (Task 9)
- Reuse the existing `Avatar` component from `src/components/ui/Avatar.jsx` in all trader display contexts
- Reuse existing Stripe escrow pattern from `/api/payments/intent` for trading payments
- Property tests use fast-check (already a project dependency) with minimum 100 iterations each
