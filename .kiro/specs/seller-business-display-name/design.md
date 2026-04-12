# Design Document

## Overview

This feature displays the business name (`store_name`) for qualified sellers instead of their personal name across all buyer-facing surfaces. The implementation is entirely server-side: we modify SQL queries in `server.cjs` to conditionally select the business name when `seller_can_sell = TRUE` and `store_name` is non-empty. Resellers always display their personal name since they have no `store_name` field.

## Architecture

### High-Level Design

```
┌─────────────────────────────────────────────────────────────┐
│                     Frontend (No Changes)                    │
│  ProductCard, ProductDetailPage, OrderDetailPage, Messages  │
│         All read seller name from API response              │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Backend (server.cjs)                      │
│                                                              │
│  ┌────────────────────────────────────────────────────┐    │
│  │  SQL Query Modification (4 routes)                 │    │
│  │                                                     │    │
│  │  CASE WHEN u.seller_can_sell = TRUE                │    │
│  │       AND u.seller_type = 'business'               │    │
│  │       AND TRIM(u.store_name) != ''                 │    │
│  │       THEN u.store_name                            │    │
│  │       ELSE u.name                                  │    │
│  │  END AS seller_name                                │    │
│  └────────────────────────────────────────────────────┘    │
│                                                              │
│  Applied to:                                                │
│  • GET /api/products (listing)                              │
│  • GET /api/products/:id (detail)                           │
│  • GET /api/orders/:id (order items)                        │
│  • GET /api/messages/conversations (conversation list)      │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    PostgreSQL (users table)                  │
│  • name (personal name)                                      │
│  • store_name (business name, nullable)                      │
│  • seller_can_sell (qualification flag)                      │
│  • seller_type ('business' | 'reseller')                     │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **API Request** → Backend route handler
2. **SQL Query** → PostgreSQL with CASE expression to resolve display name
3. **Response** → Frontend receives `seller_name` or `sellerName` field already resolved
4. **Render** → Frontend components display the name without conditional logic

## Implementation Details

### 1. SQL CASE Expression

The core logic is a SQL `CASE` expression that replaces all current `u.name AS seller_name` selections:

```sql
CASE 
  WHEN u.seller_can_sell = TRUE 
   AND u.seller_type = 'business' 
   AND TRIM(u.store_name) != '' 
   AND u.store_name IS NOT NULL
  THEN u.store_name
  ELSE u.name
END AS seller_name
```

**Why this works:**
- `seller_can_sell = TRUE` → seller has completed qualification
- `seller_type = 'business'` → excludes resellers (who have no `store_name`)
- `TRIM(u.store_name) != ''` → excludes whitespace-only values
- `u.store_name IS NOT NULL` → explicit null check
- Falls back to `u.name` for all other cases (resellers, unqualified sellers, empty store names)

### 2. Affected Routes

#### Route 1: `GET /api/products` (Product Listing)

**Current SQL:**
```sql
SELECT p.id, p.name, p.price, p.original_price, p.seller_currency, p.seller_price, p.seller_original_price,
       p.images, p.avg_rating, p.review_count,
       p.stock, p.category, p.condition, p.condition_note, p.seller_id, p.escrow_fee,
       u.name AS seller_name, u.is_verified AS seller_verified
FROM products p
JOIN users u ON u.id = p.seller_id
WHERE ...
```

**Modified SQL:**
```sql
SELECT p.id, p.name, p.price, p.original_price, p.seller_currency, p.seller_price, p.seller_original_price,
       p.images, p.avg_rating, p.review_count,
       p.stock, p.category, p.condition, p.condition_note, p.seller_id, p.escrow_fee,
       CASE 
         WHEN u.seller_can_sell = TRUE 
          AND u.seller_type = 'business' 
          AND TRIM(u.store_name) != '' 
          AND u.store_name IS NOT NULL
         THEN u.store_name
         ELSE u.name
       END AS seller_name,
       u.is_verified AS seller_verified
FROM products p
JOIN users u ON u.id = p.seller_id
WHERE ...
```

**Response mapping:** Already handled by `normalize()` function → `sellerName: row.seller_name`

---

#### Route 2: `GET /api/products/:id` (Product Detail)

**Current SQL:**
```sql
SELECT p.*, u.name AS seller_name, u.is_verified AS seller_verified,
       u.avg_rating AS seller_rating, u.total_orders AS seller_orders
FROM products p 
JOIN users u ON u.id = p.seller_id
WHERE p.id = $1
  AND p.is_active = true
  AND p.archived_at IS NULL
  AND p.purged_at IS NULL
```

**Modified SQL:**
```sql
SELECT p.*, 
       CASE 
         WHEN u.seller_can_sell = TRUE 
          AND u.seller_type = 'business' 
          AND TRIM(u.store_name) != '' 
          AND u.store_name IS NOT NULL
         THEN u.store_name
         ELSE u.name
       END AS seller_name,
       u.is_verified AS seller_verified,
       u.avg_rating AS seller_rating, 
       u.total_orders AS seller_orders
FROM products p 
JOIN users u ON u.id = p.seller_id
WHERE p.id = $1
  AND p.is_active = true
  AND p.archived_at IS NULL
  AND p.purged_at IS NULL
```

**Response mapping:** Already handled by `normalizeDetail()` → inherits from `normalize()` → `sellerName: row.seller_name`

---

#### Route 3: `GET /api/orders/:id` (Order Detail)

**Current SQL:**
```sql
SELECT oi.*, p.name, p.images, u.name AS seller_name
FROM order_items oi 
JOIN products p ON p.id=oi.product_id 
JOIN users u ON u.id=p.seller_id
WHERE oi.order_id=$1
```

**Modified SQL:**
```sql
SELECT oi.*, p.name, p.images, 
       CASE 
         WHEN u.seller_can_sell = TRUE 
          AND u.seller_type = 'business' 
          AND TRIM(u.store_name) != '' 
          AND u.store_name IS NOT NULL
         THEN u.store_name
         ELSE u.name
       END AS seller_name
FROM order_items oi 
JOIN products p ON p.id=oi.product_id 
JOIN users u ON u.id=p.seller_id
WHERE oi.order_id=$1
```

**Response mapping:** Direct pass-through → `order.items[].seller_name`

---

#### Route 4: `GET /api/messages/conversations` (Conversation List)

**Current SQL:**
```sql
SELECT c.id, c.product_id, c.updated_at,
       u.name AS seller_name, u.is_verified AS seller_verified,
       p.name AS product_name,
       (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
       (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
       (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
FROM conversations c
JOIN users u ON u.id = c.seller_id
JOIN products p ON p.id = c.product_id
WHERE c.buyer_id = $1
ORDER BY c.updated_at DESC
```

**Modified SQL:**
```sql
SELECT c.id, c.product_id, c.updated_at,
       CASE 
         WHEN u.seller_can_sell = TRUE 
          AND u.seller_type = 'business' 
          AND TRIM(u.store_name) != '' 
          AND u.store_name IS NOT NULL
         THEN u.store_name
         ELSE u.name
       END AS seller_name,
       u.is_verified AS seller_verified,
       p.name AS product_name,
       (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
       (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
       (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
FROM conversations c
JOIN users u ON u.id = c.seller_id
JOIN products p ON p.id = c.product_id
WHERE c.buyer_id = $1
ORDER BY c.updated_at DESC
```

**Response mapping:** Direct pass-through → `conversations[].seller_name`

---

### 3. Frontend (No Changes Required)

All frontend components already read the seller name from the API response:

- **ProductCard.jsx** → `product.sellerName`
- **ProductDetailPage.jsx** → `product.sellerName`
- **OrderDetailPage.jsx** → `item.seller_name`
- **MessagesPage.jsx** → `counterpartNameKey="seller_name"` (via PortalMessagesPage)

No conditional logic or client-side resolution is needed.

---

### 4. Profile Pages (Shared Component)

**Current behavior:**
- `SellerProfilePage.jsx` and `ResellerProfilePage.jsx` both render `<ProfilePage />`
- `ProfilePage.jsx` displays `user.name` from AuthContext

**No changes needed** because:
- Profile pages show the user's own name (not a seller name field from an API)
- The user sees their personal name in their own profile regardless of qualification status
- Business name is only shown to *buyers* viewing products/orders/messages

If we want to show the business name on the seller's own profile page, that would be a separate requirement (e.g., "Display business name as a secondary label on seller profile").

---

## Database Schema

**No schema changes required.** All necessary fields already exist:

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,                    -- Personal name
  store_name TEXT,                       -- Business name (nullable)
  seller_type TEXT,                      -- 'business' | 'reseller'
  seller_can_sell BOOLEAN DEFAULT FALSE, -- Qualification flag
  ...
);
```

---

## Edge Cases

### 1. Whitespace-only `store_name`
**Handled by:** `TRIM(u.store_name) != ''` in CASE expression
**Result:** Falls back to personal name

### 2. Reseller with `seller_can_sell = TRUE`
**Handled by:** `u.seller_type = 'business'` condition
**Result:** Resellers always show personal name (no `store_name` field)

### 3. Seller updates `store_name` after qualification
**Handled by:** SQL query runs on every request
**Result:** Name updates immediately without cache invalidation

### 4. Seller clears `store_name` after setting it
**Handled by:** `u.store_name IS NOT NULL` and `TRIM(u.store_name) != ''`
**Result:** Falls back to personal name

### 5. Seller completes onboarding (qualification changes)
**Handled by:** SQL query checks `seller_can_sell` on every request
**Result:** Business name appears immediately after qualification

---

## Testing Strategy

### Unit Tests (Not Applicable)
This feature has no isolated functions to unit test — it's pure SQL logic.

### Integration Tests

**Test 1: Qualified seller with business name**
- Given: User with `seller_type='business'`, `seller_can_sell=TRUE`, `store_name='TechCorp'`
- When: GET /api/products returns products from this seller
- Then: `sellerName` should be `'TechCorp'`

**Test 2: Unqualified seller with business name**
- Given: User with `seller_type='business'`, `seller_can_sell=FALSE`, `store_name='TechCorp'`
- When: GET /api/products returns products from this seller
- Then: `sellerName` should be personal name (not `'TechCorp'`)

**Test 3: Qualified seller with empty business name**
- Given: User with `seller_type='business'`, `seller_can_sell=TRUE`, `store_name=''`
- When: GET /api/products returns products from this seller
- Then: `sellerName` should be personal name

**Test 4: Qualified seller with whitespace-only business name**
- Given: User with `seller_type='business'`, `seller_can_sell=TRUE`, `store_name='   '`
- When: GET /api/products returns products from this seller
- Then: `sellerName` should be personal name

**Test 5: Qualified reseller**
- Given: User with `seller_type='reseller'`, `seller_can_sell=TRUE`
- When: GET /api/products returns products from this reseller
- Then: `sellerName` should be personal name (resellers have no `store_name`)

**Test 6: Business name in order items**
- Given: Order with items from qualified seller with `store_name='TechCorp'`
- When: GET /api/orders/:id
- Then: `order.items[].seller_name` should be `'TechCorp'`

**Test 7: Business name in conversations**
- Given: Conversation with qualified seller with `store_name='TechCorp'`
- When: GET /api/messages/conversations
- Then: `conversations[].seller_name` should be `'TechCorp'`

### Property-Based Tests

**Property 1: Display name consistency**
```javascript
// For any seller S with products P, orders O, and conversations C:
// The display name for S must be identical across all surfaces
forAll(seller, (s) => {
  const productName = getProductSellerName(s);
  const orderName = getOrderSellerName(s);
  const conversationName = getConversationSellerName(s);
  return productName === orderName && orderName === conversationName;
});
```

**Property 2: Business name precedence**
```javascript
// For any qualified business seller with non-empty store_name:
// Display name MUST be store_name, never personal name
forAll(qualifiedBusinessSeller, (s) => {
  if (s.seller_can_sell && s.seller_type === 'business' && s.store_name?.trim()) {
    return getDisplayName(s) === s.store_name;
  }
  return true;
});
```

**Property 3: Reseller name invariant**
```javascript
// For any reseller R (qualified or not):
// Display name MUST always be personal name
forAll(reseller, (r) => {
  if (r.seller_type === 'reseller') {
    return getDisplayName(r) === r.name;
  }
  return true;
});
```

**Property 4: Fallback correctness**
```javascript
// For any seller S that does NOT meet business name criteria:
// Display name MUST be personal name
forAll(seller, (s) => {
  const meetsBusinessCriteria = 
    s.seller_can_sell && 
    s.seller_type === 'business' && 
    s.store_name?.trim();
  
  if (!meetsBusinessCriteria) {
    return getDisplayName(s) === s.name;
  }
  return true;
});
```

---

## Performance Considerations

### Query Performance
- **Impact:** Minimal — CASE expression adds negligible overhead
- **Indexes:** Existing indexes on `users.id` (primary key) are sufficient
- **No new joins:** All queries already join `users` table

### Caching
- **Not needed:** SQL query runs on every request, ensuring real-time accuracy
- **Trade-off:** Slight performance cost for immediate consistency (acceptable for this use case)

---

## Security Considerations

### SQL Injection
- **Risk:** None — all queries use parameterized statements
- **CASE expression:** Uses only column references, no user input

### Data Exposure
- **Risk:** None — business name is already public (set by seller during onboarding)
- **No PII leak:** Personal name fallback is also already public

---

## Deployment

### Migration Steps
1. **No database migration required** — all columns exist
2. **Deploy server.cjs changes** — update 4 SQL queries
3. **No frontend changes** — components already read `seller_name`/`sellerName`
4. **Verify:** Check products, orders, and messages APIs return correct names

### Rollback Plan
- **Revert server.cjs** to previous version
- **No data cleanup needed** — no schema changes

---

## Future Enhancements

### 1. Show business name on seller's own profile
- Add a "Business Name" field to ProfilePage.jsx
- Display `user.store_name` when `seller_can_sell && seller_type === 'business'`

### 2. Admin panel display name resolution
- Apply same CASE logic to admin user management queries
- Show business name in admin seller listings

### 3. Seller/Reseller portal display name
- Show business name in seller dashboard header
- Update SellerLayout/ResellerLayout to display resolved name

---

## Correctness Properties

### Property 1: Display Name Resolution Correctness
**Specification:**
```
∀ seller s:
  displayName(s) = 
    if s.seller_can_sell ∧ s.seller_type = 'business' ∧ s.store_name ≠ null ∧ trim(s.store_name) ≠ ''
    then s.store_name
    else s.name
```

**Test:**
```javascript
function testDisplayNameResolution(seller) {
  const expected = 
    seller.seller_can_sell && 
    seller.seller_type === 'business' && 
    seller.store_name?.trim()
      ? seller.store_name
      : seller.name;
  
  const actual = getDisplayNameFromAPI(seller.id);
  assert.strictEqual(actual, expected);
}
```

### Property 2: Cross-Surface Consistency
**Specification:**
```
∀ seller s, ∀ surfaces [products, orders, messages]:
  displayName(s, surface₁) = displayName(s, surface₂)
```

**Test:**
```javascript
function testCrossSurfaceConsistency(sellerId) {
  const productName = getProductSellerName(sellerId);
  const orderName = getOrderSellerName(sellerId);
  const messageName = getConversationSellerName(sellerId);
  
  assert.strictEqual(productName, orderName);
  assert.strictEqual(orderName, messageName);
}
```

### Property 3: Reseller Invariant
**Specification:**
```
∀ reseller r:
  r.seller_type = 'reseller' ⇒ displayName(r) = r.name
```

**Test:**
```javascript
function testResellerInvariant(reseller) {
  if (reseller.seller_type === 'reseller') {
    const displayName = getDisplayNameFromAPI(reseller.id);
    assert.strictEqual(displayName, reseller.name);
  }
}
```

### Property 4: Qualification State Transition
**Specification:**
```
∀ seller s, ∀ time t₁ < t₂:
  s.seller_can_sell(t₁) = false ∧ s.seller_can_sell(t₂) = true ∧ s.store_name(t₂) ≠ ''
  ⇒ displayName(s, t₂) = s.store_name(t₂)
```

**Test:**
```javascript
async function testQualificationTransition(seller) {
  // Before qualification
  const nameBefore = await getDisplayNameFromAPI(seller.id);
  assert.strictEqual(nameBefore, seller.name);
  
  // Complete qualification with business name
  await completeSellerOnboarding(seller.id, { 
    storeName: 'TechCorp',
    seller_can_sell: true 
  });
  
  // After qualification
  const nameAfter = await getDisplayNameFromAPI(seller.id);
  assert.strictEqual(nameAfter, 'TechCorp');
}
```

---

## Summary

This design implements server-side display name resolution using a SQL CASE expression across 4 API routes. No database schema changes, no frontend changes, and no new helper functions are needed. The solution is minimal, performant, and maintains real-time consistency.
