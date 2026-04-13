# Design Document: Trading Market Page

## Overview

The Trading Market Page is a peer-to-peer (P2P) marketplace section within TrustNest's buyer portal that allows any authenticated user to buy or sell used home essential items without requiring a business registration. Any authenticated user who enters this section becomes a **Trader** — acting as **Trader_Seller** when posting listings and **Trader_Buyer** when browsing and purchasing. These are contextual roles per transaction, not separate account types.

The feature integrates with TrustNest's existing infrastructure: Socket.IO for real-time messaging and notifications, Stripe escrow for online payments, AWS S3 for media storage, and the existing JWT auth system. Two auto-generated PDF contract types (Contract A — no inspection, Contract B — with inspection) are produced upon mutual agreement and delivered to both parties via P2P chat.

### Key Design Decisions

- **No new account type**: Trader roles are contextual per transaction. The existing `buyer` role is sufficient — any authenticated buyer can post or purchase.
- **Separate DB tables**: Trading posts, comments, trade offers, and contracts are stored in dedicated tables prefixed with `trading_` to avoid polluting the existing products/orders schema.
- **pdfkit for PDF generation**: Lightweight, CommonJS-compatible, no headless browser required. Suitable for structured contract documents.
- **Reuse existing conversations infrastructure**: P2P chat reuses the `conversations` and `messages` tables with a `trading_post_id` foreign key added via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
- **Category validation is server-side**: The permitted home essentials category list is enforced on the backend, not just the frontend.
- **Profile photo requirement is a soft gate**: Checked at post-submission time; the UI shows a warning notice but the hard block is enforced by the API.

---

## Architecture

```mermaid
graph TD
    subgraph Frontend [Frontend — src/pages/trading/]
        TMP[TradingMarketPage.jsx]
        TPP[TradingPostingPage.jsx]
        TPD[TradingPostDetailPage.jsx]
        TMP_POSTS[TradingMyPostsPage.jsx]
        CHAT[TradingChatPage.jsx]
    end

    subgraph Components [src/components/trading/]
        TPC[TradingPostCard.jsx]
        TPFORM[TradingPostForm.jsx]
        TCOMMENT[TradingCommentSection.jsx]
        TOFFER[TradeOfferCard.jsx]
        TCONTRACT[TradeContractModal.jsx]
    end

    subgraph Services [src/services/api.js]
        TAPI[tradingAPI]
    end

    subgraph Backend [server.cjs — /api/trading]
        BROWSE[GET /trading/posts]
        CREATE[POST /trading/posts]
        DETAIL[GET /trading/posts/:id]
        EDIT[PUT /trading/posts/:id]
        DELETE[DELETE /trading/posts/:id]
        COMMENTS[POST /trading/posts/:id/comments]
        CHAT_API[POST /trading/chat]
        OFFER[POST /trading/chat/:id/offer]
        CONTRACT[POST /trading/contract/agree]
        PDF[POST /trading/contract/generate]
        MYPOSTS[GET /trading/my-posts]
    end

    subgraph Infra [Infrastructure]
        S3[AWS S3]
        STRIPE[Stripe Escrow]
        SOCKET[Socket.IO]
        DB[(PostgreSQL)]
        PDFKIT[pdfkit]
    end

    TMP --> TAPI
    TPP --> TAPI
    TPD --> TAPI
    CHAT --> TAPI
    TAPI --> Backend
    Backend --> DB
    Backend --> S3
    Backend --> STRIPE
    Backend --> PDFKIT
    SOCKET --> TMP
    SOCKET --> CHAT
```

### Request Flow — Post Creation

```mermaid
sequenceDiagram
    participant U as Trader (Seller)
    participant FE as TradingPostingPage
    participant API as /api/trading/posts
    participant CAT as Category Validator
    participant PROF as Profile Validator
    participant S3 as AWS S3
    participant DB as PostgreSQL

    U->>FE: Fill form + upload media
    FE->>API: POST /api/trading/posts (multipart)
    API->>PROF: Check avatar_url set
    PROF-->>API: Pass / Block
    API->>CAT: Validate category
    CAT-->>API: Pass / Reject
    API->>S3: Upload photos/video
    S3-->>API: URLs
    API->>DB: INSERT trading_posts
    DB-->>API: post_id
    API-->>FE: { post }
    FE-->>U: Redirect to post detail
```

### Request Flow — Contract Agreement & PDF

```mermaid
sequenceDiagram
    participant B as Trader_Buyer
    participant S as Trader_Seller
    participant API as /api/trading/contract
    participant PDF as pdfkit
    participant S3 as AWS S3
    participant CHAT as P2P Chat

    B->>API: POST /contract/agree { post_id, contract_type }
    API-->>S: Socket: contract_proposed
    S->>API: POST /contract/agree { transaction_id, agreed: true }
    API->>PDF: Generate Contract A or B
    PDF-->>API: PDF buffer
    API->>S3: Upload PDF
    S3-->>API: pdf_url
    API->>CHAT: Attach PDF message to conversation
    API-->>B: Socket: contract_ready { pdf_url }
    API-->>S: Socket: contract_ready { pdf_url }
```

---

## Components and Interfaces

### Frontend Pages (`src/pages/trading/`)

#### TradingMarketPage.jsx
Main browse page. Fetches paginated posts, handles filter/search state.

```jsx
// Props: none
// State: posts, filters, searchQuery, loading, page
// Hooks: useAuth(), useCurrency(), useSocket()
```

#### TradingPostingPage.jsx
Create/edit form page. Handles media uploads via existing Multer endpoint.

```jsx
// Props: none (reads postId from URL params for edit mode)
// State: formData, mediaFiles, uploading, errors
// Hooks: useAuth()
```

#### TradingPostDetailPage.jsx
Single post view with comments, chat button, and buy/trade actions.

```jsx
// Props: none (reads postId from URL params)
// State: post, comments, loading
// Hooks: useAuth(), useSocket()
```

#### TradingMyPostsPage.jsx
Trader's own posts dashboard — active, sold, deleted tabs.

```jsx
// Props: none
// State: posts, activeTab
// Hooks: useAuth()
```

#### TradingChatPage.jsx
P2P chat view scoped to a trading post. Reuses messaging patterns from PortalMessagesPage.

```jsx
// Props: none (reads conversationId from URL params)
// State: messages, tradeOffer, contractState
// Hooks: useAuth(), useSocket()
```

### Frontend Components (`src/components/trading/`)

#### TradingPostCard.jsx
Card for the browse grid. Displays primary media, title, price, condition, seller name, location, fulfillment method.

#### TradingPostForm.jsx
Shared form used by both create and edit flows. Handles category selection, media upload preview, fulfillment/payment method toggles.

#### TradingCommentSection.jsx
Comment list + reply thread. Handles 50-char preview with "Read more" expansion.

#### TradeOfferCard.jsx
Structured card in chat for a trade offer. Shows offered item details with Accept/Decline actions (visible only to Trader_Seller).

#### TradeContractModal.jsx
Full-screen modal showing the pre-filled contract for review. "I Agree" / "Decline" buttons.

### Backend Route Group (`/api/trading`)

All routes require `auth` middleware. No new role required — any authenticated user can access.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/trading/posts` | Browse active posts (filters, search, pagination) |
| POST | `/trading/posts` | Create a new trading post |
| GET | `/trading/posts/:id` | Get single post with comments |
| PUT | `/trading/posts/:id` | Edit own post |
| DELETE | `/trading/posts/:id` | Delete own post |
| PATCH | `/trading/posts/:id/status` | Mark as sold |
| GET | `/trading/my-posts` | Get own posts (all statuses) |
| POST | `/trading/posts/:id/comments` | Add comment |
| POST | `/trading/posts/:id/comments/:cid/reply` | Reply to comment |
| POST | `/trading/chat` | Create or resume P2P chat for a post |
| GET | `/trading/chat/:conversationId` | Get chat messages |
| POST | `/trading/chat/:conversationId/message` | Send chat message |
| POST | `/trading/chat/:conversationId/offer` | Submit trade offer |
| PATCH | `/trading/chat/:conversationId/offer/:offerId` | Accept/decline trade offer |
| POST | `/trading/contract/initiate` | Buyer initiates contract agreement |
| POST | `/trading/contract/respond` | Seller responds to contract |
| POST | `/trading/contract/generate` | Generate PDF (called internally after both agree) |

### `tradingAPI` in `src/services/api.js`

```javascript
export const tradingAPI = {
  listPosts: (filters = {}) => request(`/trading/posts${toQuery(filters)}`),
  getPost: (id) => request(`/trading/posts/${id}`, { auth: true }),
  createPost: (data) => request('/trading/posts', { method: 'POST', body: data, auth: true }),
  updatePost: (id, data) => request(`/trading/posts/${id}`, { method: 'PUT', body: data, auth: true }),
  deletePost: (id) => request(`/trading/posts/${id}`, { method: 'DELETE', auth: true }),
  markSold: (id) => request(`/trading/posts/${id}/status`, { method: 'PATCH', body: { status: 'sold' }, auth: true }),
  myPosts: () => request('/trading/my-posts', { auth: true }),
  addComment: (postId, content) => request(`/trading/posts/${postId}/comments`, { method: 'POST', body: { content }, auth: true }),
  replyComment: (postId, commentId, content) => request(`/trading/posts/${postId}/comments/${commentId}/reply`, { method: 'POST', body: { content }, auth: true }),
  startChat: (postId) => request('/trading/chat', { method: 'POST', body: { post_id: postId }, auth: true }),
  getChatMessages: (conversationId) => request(`/trading/chat/${conversationId}`, { auth: true }),
  sendChatMessage: (conversationId, content) => request(`/trading/chat/${conversationId}/message`, { method: 'POST', body: { content }, auth: true }),
  submitTradeOffer: (conversationId, offerData) => request(`/trading/chat/${conversationId}/offer`, { method: 'POST', body: offerData, auth: true }),
  respondToOffer: (conversationId, offerId, accepted) => request(`/trading/chat/${conversationId}/offer/${offerId}`, { method: 'PATCH', body: { accepted }, auth: true }),
  initiateContract: (data) => request('/trading/contract/initiate', { method: 'POST', body: data, auth: true }),
  respondToContract: (data) => request('/trading/contract/respond', { method: 'POST', body: data, auth: true }),
  uploadPostMedia: (files) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return request('/trading/posts/media', { method: 'POST', body: form, auth: true });
  },
};
```

---

## Data Models

### New Database Tables

All new tables are created via `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` for columns added to existing tables, and `CREATE TABLE IF NOT EXISTS` for new tables. These migrations run in a new `ensureTradingTables()` function called at server startup.

#### `trading_posts`

```sql
CREATE TABLE IF NOT EXISTS trading_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  brand TEXT,
  category TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('like_new', 'good', 'fair', 'poor')),
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL DEFAULT 'PHP',
  fulfillment_method TEXT NOT NULL CHECK (fulfillment_method IN ('meetup', 'deliver')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash_on_meetup', 'online_escrow')),
  location TEXT NOT NULL,
  is_trade_open BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'sold', 'deleted')),
  images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  video_url TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_posts_seller_id ON trading_posts (seller_id);
CREATE INDEX IF NOT EXISTS idx_trading_posts_status ON trading_posts (status);
CREATE INDEX IF NOT EXISTS idx_trading_posts_category ON trading_posts (category);
CREATE INDEX IF NOT EXISTS idx_trading_posts_created_at ON trading_posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trading_posts_price ON trading_posts (price);
```

#### `trading_post_comments`

```sql
CREATE TABLE IF NOT EXISTS trading_post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES trading_posts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES trading_post_comments(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (length(trim(content)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_comments_post_id ON trading_post_comments (post_id, created_at ASC);
```

#### `trading_transactions`

Tracks the lifecycle of a P2P transaction from offer through contract agreement to completion.

```sql
CREATE TABLE IF NOT EXISTS trading_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES trading_posts(id) ON DELETE RESTRICT,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  contract_type TEXT CHECK (contract_type IN ('A', 'B')),
  inspection_period_days INTEGER CHECK (inspection_period_days IN (3, 7, 14)),
  inspection_cost_responsibility TEXT CHECK (inspection_cost_responsibility IN ('buyer', 'seller', 'shared')),
  seller_agreed_at TIMESTAMPTZ,
  buyer_agreed_at TIMESTAMPTZ,
  contract_pdf_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'contract_proposed', 'contract_agreed', 'payment_held', 'completed', 'disputed', 'cancelled')),
  payment_intent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_transactions_post_id ON trading_transactions (post_id);
CREATE INDEX IF NOT EXISTS idx_trading_transactions_buyer_id ON trading_transactions (buyer_id);
CREATE INDEX IF NOT EXISTS idx_trading_transactions_seller_id ON trading_transactions (seller_id);
```

#### `trading_trade_offers`

Item-for-item trade proposals sent through P2P chat.

```sql
CREATE TABLE IF NOT EXISTS trading_trade_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES trading_transactions(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  offered_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offered_item_title TEXT NOT NULL,
  offered_item_condition TEXT NOT NULL,
  offered_item_description TEXT NOT NULL,
  offered_item_images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trading_offers_conversation_id ON trading_trade_offers (conversation_id);
```

### Existing Table Modifications

```sql
-- Link conversations to trading posts (P2P chat)
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS trading_post_id UUID REFERENCES trading_posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_trading_post_id
  ON conversations (trading_post_id) WHERE trading_post_id IS NOT NULL;
```

### API Response Shapes

#### Trading Post (list item)
```javascript
{
  id: "uuid",
  title: "Wooden Dining Table",
  price: 3500.00,
  currency: "PHP",
  condition: "good",
  category: "Furniture",
  location: "Quezon City",
  fulfillment_method: "meetup",
  payment_method: "cash_on_meetup",
  is_trade_open: false,
  primary_image: "https://s3.../img.jpg",
  seller_name: "Juan dela Cruz",
  seller_avatar_url: "https://s3.../avatar.jpg",
  seller_id: "uuid",
  status: "active",
  created_at: "2025-01-01T00:00:00Z"
}
```

#### Trading Post (detail)
```javascript
{
  // ...all list fields...
  description: "...",
  brand: "IKEA",
  images: ["url1", "url2"],
  video_url: null,
  view_count: 42,
  comments: [
    {
      id: "uuid",
      author_name: "Maria Santos",
      author_avatar_url: "...",
      content: "Is this still available?",
      created_at: "...",
      replies: [
        { id: "uuid", author_name: "Juan dela Cruz", content: "Yes!", created_at: "..." }
      ]
    }
  ]
}
```

#### Trade Contract Data
```javascript
{
  transaction_id: "uuid",
  contract_type: "A" | "B",
  seller: { full_name, id_number, contact },
  buyer: { full_name, id_number, contact },
  item: { title, description, condition, brand, price, payment_method },
  inspection_period_days: null | 3 | 7 | 14,
  inspection_cost_responsibility: null | "buyer" | "seller" | "shared",
  transaction_date: "2025-01-01",
  pdf_url: "https://s3.../contract.pdf"
}
```

### Permitted Home Essentials Categories

```javascript
const TRADING_PERMITTED_CATEGORIES = [
  'Furniture',
  'Appliances',
  'Kitchenware',
  'Bedding & Linens',
  'Lighting',
  'Storage & Organization',
  'Home Décor',
  'Bathroom Essentials',
  'Garden & Outdoor',
];

const TRADING_REJECTED_CATEGORIES = [
  'Real Estate',
  'Vehicles',
  'Land',
  'Electronics',
];
```

---

## Correctness Properties


*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property Reflection:**

Before writing properties, redundancies are eliminated:
- Requirements 3.2, 3.4, and 3.5 all describe the same category validation logic (accept permitted, reject others) — combined into one property.
- Requirements 9.6 and 10.6 are both round-trip data integrity properties for contracts — kept separate because Contract B has additional fields.
- Requirements 9.2 and 9.4 (clause completeness and signature blocks) can be combined into one structural completeness property since they both test "required sections are present in the PDF".
- Requirements 13.1 and 13.2 are both media validation properties — kept separate because they cover different file types with different limits.
- Requirements 1.1 and 5.4 are both ordering properties — kept separate because they apply to different entities (posts vs comments).
- Requirements 2.2 and 2.5 both test validation rejection — kept separate because they test different constraints (photo count vs missing fields).
- Requirements 8.3 and 9.1/10.2 overlap on contract field completeness — 8.3 is the general rule, covered by the round-trip properties 9.6 and 10.6.

### Property 1: Post Listing Sort Order

*For any* collection of active trading posts, the list returned by the browse endpoint SHALL be sorted in descending order by `created_at` — no post with an earlier `created_at` shall appear before a post with a later `created_at`.

**Validates: Requirements 1.1**

### Property 2: Filter Correctness

*For any* combination of active filters (category, price range, location, fulfillment method) and any dataset of trading posts, every post returned by the filtered browse endpoint SHALL satisfy ALL active filter criteria simultaneously.

**Validates: Requirements 1.2**

### Property 3: Search Containment

*For any* non-empty search query string and any dataset of trading posts, every post returned by the search endpoint SHALL contain the query string (case-insensitive) in at least one of: `title`, `description`, or `brand`.

**Validates: Requirements 1.3**

### Property 4: Post Card Field Completeness

*For any* active trading post object, the rendered TradingPostCard component SHALL include all of: primary media, item title, price, condition, seller display name, seller location, and fulfillment method.

**Validates: Requirements 1.5**

### Property 5: Photo Count Validation

*For any* integer n representing the number of photos submitted with a trading post, the submission SHALL succeed if and only if 1 ≤ n ≤ 10.

**Validates: Requirements 2.2**

### Property 6: Missing Required Fields Rejection

*For any* non-empty subset of required post fields (title, description, condition, price, location, fulfillment_method, payment_method, media) that are omitted from a submission, the API SHALL reject the submission and the error response SHALL identify each missing field.

**Validates: Requirements 2.5**

### Property 7: Category Validation

*For any* category string submitted with a trading post, the Category_Validator SHALL approve the submission if and only if the category is in the permitted Home_Essentials list (`TRADING_PERMITTED_CATEGORIES`).

**Validates: Requirements 3.2, 3.4, 3.5**

### Property 8: Profile Photo Gate

*For any* authenticated user, a trading post submission SHALL succeed only if the user's `avatar_url` is set (non-null and non-empty). Any submission from a user without a profile photo SHALL be rejected with an appropriate error message.

**Validates: Requirements 4.1, 4.2, 4.4**

### Property 9: Comment Display Fields

*For any* post comment object, the rendered comment in TradingCommentSection SHALL include the commenter's display name, avatar, and timestamp.

**Validates: Requirements 5.1**

### Property 10: Comment Sort Order

*For any* collection of comments on a trading post, the list returned SHALL be sorted in ascending order by `created_at` — no comment with a later `created_at` shall appear before a comment with an earlier `created_at`.

**Validates: Requirements 5.4**

### Property 11: Empty Comment Rejection

*For any* string composed entirely of whitespace characters (including the empty string), submitting it as a post comment SHALL be rejected and the comment count for that post SHALL remain unchanged.

**Validates: Requirements 5.5**

### Property 12: Comment Preview Truncation

*For any* comment string of length n, the rendered preview SHALL be truncated to 50 characters and a "Read more" control SHALL be shown if and only if n > 50.

**Validates: Requirements 5.6**

### Property 13: P2P Chat Idempotency

*For any* (post_id, buyer_id) pair, calling the "start chat" endpoint multiple times SHALL always return the same `conversation_id` — the conversation is created on the first call and resumed on all subsequent calls.

**Validates: Requirements 6.1**

### Property 14: Trade Offer Required Fields

*For any* trade offer submission missing any of the required fields (offered_item_title, offered_item_condition, offered_item_description, at least one photo), the API SHALL reject the submission with an error identifying the missing field(s).

**Validates: Requirements 7.4**

### Property 15: Contract Defaults to Type A

*For any* contract initiation payload that does not explicitly include an `inspection_period_days` value, the resulting `contract_type` SHALL be `'A'`.

**Validates: Requirements 8.6, 10.1**

### Property 16: Contract A Round-Trip Data Integrity

*For any* valid Contract A data object (containing seller info, buyer info, item details, price, payment method, and transaction date), generating a PDF and then parsing the PDF text SHALL return all field values that were provided as input — no field value shall be lost or corrupted in the PDF generation process.

**Validates: Requirements 9.6, 8.3**

### Property 17: Contract A Structural Completeness

*For any* valid Contract A input, the generated PDF SHALL contain all ten clause headings AND all four signature block labels (Trader_Seller, Trader_Buyer, Witness 1, Witness 2).

**Validates: Requirements 9.2, 9.4**

### Property 18: Contract A Escrow Clauses

*For any* Contract A generated with `payment_method = 'online_escrow'`, the PDF text SHALL contain the escrow release condition and the escrow refund condition.

**Validates: Requirements 9.3**

### Property 19: Contract B Round-Trip Data Integrity

*For any* valid Contract B data object (all Contract A fields plus `inspection_period_days` and `inspection_cost_responsibility`), generating a PDF and then parsing the PDF text SHALL return all field values that were provided as input — including the inspection-specific fields.

**Validates: Requirements 10.6, 10.2**

### Property 20: Contract B Inspection Clauses

*For any* valid Contract B input, the generated PDF SHALL contain the inspection-specific clause headings (Clause 4 — Inspection Option, Clause 5 — Inspection Findings, Clause 6 — Evidence and Acceptance).

**Validates: Requirements 10.3**

### Property 21: Cash Transactions Bypass Escrow

*For any* trading transaction with `payment_method = 'cash_on_meetup'`, no Stripe payment intent SHALL be created and `payment_intent_id` SHALL remain null.

**Validates: Requirements 11.5**

### Property 22: Active Transaction Post Lock

*For any* trading post that has an associated transaction in status `contract_agreed`, `payment_held`, or `completed`, an attempt to update the post's `price` or core item details (title, description, condition) SHALL be rejected with an appropriate error message.

**Validates: Requirements 12.5**

### Property 23: Photo Upload Validation

*For any* file submitted to the photo upload endpoint, the upload SHALL succeed if and only if the file's MIME type is one of `image/jpeg`, `image/png`, or `image/webp` AND the file size is ≤ 10 MB.

**Validates: Requirements 13.1**

### Property 24: Video Upload Validation

*For any* file submitted to the video upload endpoint, the upload SHALL succeed if and only if the file's MIME type is one of `video/mp4` or `video/quicktime` AND the file size is ≤ 100 MB.

**Validates: Requirements 13.2**

---

## Error Handling

### Validation Errors (400)

| Scenario | Response |
|----------|----------|
| Missing required post fields | `{ message: "Missing required fields", fields: ["title", ...] }` |
| Category not permitted | `{ message: "Category 'Electronics' is not permitted. Allowed categories: Furniture, ..." }` |
| No profile photo | `{ message: "You must upload a real-face profile photo before posting a listing." }` |
| Photo count out of range | `{ message: "You must upload between 1 and 10 photos." }` |
| File too large | `{ message: "File exceeds the 10 MB limit." }` |
| Unsupported file format | `{ message: "Unsupported format. Accepted formats: JPEG, PNG, WebP." }` |
| Empty comment | `{ message: "Comment cannot be empty." }` |
| Missing trade offer fields | `{ message: "Trade offer requires: title, condition, description, and at least one photo." }` |
| Post locked during transaction | `{ message: "This post is locked during an active transaction. Price and item details cannot be edited." }` |

### Authorization Errors (401 / 403)

| Scenario | Response |
|----------|----------|
| Unauthenticated request | `401 { message: "Authentication required" }` |
| Editing another user's post | `403 { message: "You do not have permission to edit this post." }` |
| Accepting offer as buyer | `403 { message: "Only the Trader_Seller can accept or decline trade offers." }` |

### Not Found Errors (404)

| Scenario | Response |
|----------|----------|
| Post not found or deleted | `404 { message: "Trading post not found." }` |
| Conversation not found | `404 { message: "Conversation not found." }` |
| Transaction not found | `404 { message: "Transaction not found." }` |

### Contract Generation Errors (500)

If PDF generation fails, the transaction status is NOT advanced and both parties are notified via Socket.IO with an error event. The system logs the error and returns:

```json
{ "message": "Contract generation failed. Please try again." }
```

### Socket.IO Error Handling

All Socket.IO event emissions are wrapped in try/catch. If a socket emission fails (e.g., user is offline), the message is still persisted to the database. The recipient will see it on next page load. No data is lost due to socket failures.

---

## Testing Strategy

### Unit Tests

Focus on pure functions and component rendering:

- `validateCategory(category)` — returns true iff category is in permitted list
- `validatePostFields(data)` — returns array of missing field names
- `validateMediaFile(file, type)` — returns pass/fail with reason
- `getContractType(inspectionPeriodDays)` — returns 'A' or 'B'
- `TradingPostCard` — renders all required fields
- `TradingCommentSection` — truncates previews correctly, sorts ascending
- `TradeContractModal` — displays all contract fields

### Property-Based Tests

Use **fast-check** (already used in the project at `src/test/properties/`).

Each property test runs a minimum of **100 iterations**.

Tag format: `// Feature: trading-market-page, Property N: <property_text>`

| Property | Test File | fast-check Arbitraries |
|----------|-----------|------------------------|
| P1: Post sort order | `tradingPostSortOrder.test.js` | `fc.array(fc.record({ created_at: fc.date() }))` |
| P2: Filter correctness | `tradingPostFiltering.test.js` | `fc.record({ category, price, location, fulfillment_method })` |
| P3: Search containment | `tradingPostSearch.test.js` | `fc.string()` for query, `fc.array(postRecord)` for dataset |
| P4: Post card fields | `tradingPostCard.test.js` | `fc.record(postShape)` |
| P5: Photo count | `tradingMediaValidation.test.js` | `fc.integer({ min: 0, max: 20 })` |
| P6: Missing fields | `tradingPostValidation.test.js` | `fc.subarray(requiredFields)` |
| P7: Category validation | `tradingCategoryValidation.test.js` | `fc.string()` |
| P8: Profile photo gate | `tradingProfileGate.test.js` | `fc.option(fc.webUrl())` for avatar_url |
| P9: Comment fields | `tradingCommentDisplay.test.js` | `fc.record(commentShape)` |
| P10: Comment sort | `tradingCommentSort.test.js` | `fc.array(fc.record({ created_at: fc.date() }))` |
| P11: Empty comment | `tradingCommentValidation.test.js` | `fc.stringOf(fc.constantFrom(' ', '\t', '\n'))` |
| P12: Comment truncation | `tradingCommentTruncation.test.js` | `fc.string()` |
| P13: Chat idempotency | `tradingChatIdempotency.test.js` | `fc.uuid()` for post_id, `fc.uuid()` for buyer_id |
| P14: Trade offer fields | `tradingTradeOfferValidation.test.js` | `fc.subarray(offerRequiredFields)` |
| P15: Contract defaults to A | `tradingContractType.test.js` | `fc.record(contractInitiateShape)` without inspection |
| P16: Contract A round-trip | `tradingContractARoundTrip.test.js` | `fc.record(contractADataShape)` |
| P17: Contract A structure | `tradingContractAStructure.test.js` | `fc.record(contractADataShape)` |
| P18: Contract A escrow clauses | `tradingContractAEscrow.test.js` | `fc.record(contractADataShape)` with escrow payment |
| P19: Contract B round-trip | `tradingContractBRoundTrip.test.js` | `fc.record(contractBDataShape)` |
| P20: Contract B inspection clauses | `tradingContractBStructure.test.js` | `fc.record(contractBDataShape)` |
| P21: Cash bypasses escrow | `tradingCashEscrow.test.js` | `fc.record(transactionShape)` with cash payment |
| P22: Post lock during transaction | `tradingPostLock.test.js` | `fc.constantFrom('contract_agreed', 'payment_held', 'completed')` |
| P23: Photo upload validation | `tradingPhotoUpload.test.js` | `fc.record({ mimetype: fc.string(), size: fc.integer() })` |
| P24: Video upload validation | `tradingVideoUpload.test.js` | `fc.record({ mimetype: fc.string(), size: fc.integer() })` |

### Integration Tests

- POST `/trading/posts` with valid data → post created, S3 upload called
- POST `/trading/posts` with invalid category → 400 with error message
- POST `/trading/chat` called twice for same (post_id, buyer_id) → same conversation_id returned
- POST `/trading/contract/generate` → PDF buffer produced, message created in chat
- Socket.IO: comment submitted → `trading:comment_new` event emitted to seller's room
- Socket.IO: trade offer submitted → `trading:offer_received` event emitted to seller's room
- Socket.IO: contract agreed → `trading:contract_ready` event emitted to both parties

### Test File Locations

All property tests: `src/test/properties/trading*.test.js`
All integration tests: `src/test/integration/trading*.test.js`
All unit tests: `src/test/unit/trading*.test.js`
