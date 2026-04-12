# Design Document: User Profile Pictures Display

## Overview

This feature enables the display of user profile pictures (avatars) in messaging and review contexts within TrustNest. The `avatar_url` field already exists in the users table, and users can upload profile pictures via ProfilePage. This design focuses on retrieving and displaying these existing avatars in three key areas: conversation lists, message bubbles, and product reviews. The implementation includes backend API modifications to include avatar URLs in responses, a reusable Avatar component for consistent display, and a fallback strategy for users without profile pictures.

## Architecture

```mermaid
graph TD
    A[Frontend Components] --> B[Avatar Component]
    A --> C[PortalMessagesPage]
    A --> D[ProductDetailPage]
    
    C --> E[API: GET /api/messages/conversations]
    C --> F[API: GET /api/messages/conversations/:id]
    D --> G[API: GET /api/products/:id/reviews]
    
    E --> H[PostgreSQL: users table]
    F --> H
    G --> H
    
    B --> I[Image Loading]
    I --> J{Avatar URL exists?}
    J -->|Yes| K[Display Profile Picture]
    J -->|No| L[Display Default Avatar]
    
    K --> M{Image Load Success?}
    M -->|Yes| N[Show Image]
    M -->|No| L
```

## Database Schema

### Existing Schema (No Changes Required)

The `avatar_url` field already exists in the users table:

```sql
-- From schema.sql (existing)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  -- ... other fields ...
  avatar_url TEXT,
  -- ... other fields ...
);
```

**Confirmation**: No database migrations are needed. The `avatar_url` column is already present and ready to use.

## Components and Interfaces

### Component 1: Avatar Component

**Purpose**: Reusable component for displaying user profile pictures with consistent styling and fallback behavior

**Interface**:
```jsx
// src/components/ui/Avatar.jsx
function Avatar({ 
  src,           // avatar_url from API
  alt,           // user name for accessibility
  size,          // 'sm' | 'md' | 'lg'
  className      // optional additional classes
})
```

**Responsibilities**:
- Render circular avatar images with consistent dimensions
- Handle image loading errors gracefully
- Display default placeholder when no avatar exists
- Support multiple size variants
- Provide accessibility attributes

**Size Variants**:
- `sm`: 32px × 32px (conversation list, message bubbles)
- `md`: 48px × 48px (default, review cards)
- `lg`: 64px × 64px (profile headers, optional)

### Component 2: PortalMessagesPage (Modified)

**Purpose**: Display avatars in conversation lists and message bubbles

**Modifications**:
- Add Avatar component to conversation list items
- Add Avatar component to message bubbles (both buyer and seller)
- Update to use avatar_url from API responses

**Integration Points**:
```jsx
// Conversation list item
<Avatar 
  src={conversation.buyer_avatar_url || conversation.seller_avatar_url} 
  alt={conversation.buyer_name || conversation.seller_name}
  size="sm"
/>

// Message bubble
<Avatar 
  src={message.sender_avatar_url}
  alt={message.sender_name}
  size="sm"
/>
```

### Component 3: ProductDetailPage (Modified)

**Purpose**: Display reviewer avatars in the reviews section

**Modifications**:
- Add Avatar component to each review card
- Update to use avatar_url from reviews API response

**Integration Point**:
```jsx
// Review card
<div className="flex items-start gap-3">
  <Avatar 
    src={review.avatar_url}
    alt={review.userName}
    size="md"
  />
  <div className="flex-1">
    {/* Review content */}
  </div>
</div>
```

## API Modifications

### 1. Buyer Conversations List

**Endpoint**: `GET /api/messages/conversations`

**Current Query**:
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

**Modified Query** (add `u.avatar_url AS seller_avatar_url`):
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
  u.avatar_url AS seller_avatar_url,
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

**Response Structure**:
```javascript
{
  conversations: [
    {
      id: "uuid",
      seller_name: "Store Name",
      seller_verified: true,
      seller_avatar_url: "https://...",  // NEW
      product_name: "Product",
      last_message: "Hello",
      last_at: "2024-01-01T00:00:00Z",
      unread: 2
    }
  ]
}
```

### 2. Seller Conversations List

**Endpoint**: `GET /api/seller/messages/conversations`

**Current Query**:
```sql
SELECT
  c.id,
  c.product_id,
  c.updated_at,
  u.name AS buyer_name,
  u.email AS buyer_email,
  p.name AS product_name,
  p.images AS product_images,
  (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
  (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
  (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
FROM conversations c
JOIN users u ON u.id = c.buyer_id
JOIN products p ON p.id = c.product_id
WHERE c.seller_id = $1
ORDER BY c.updated_at DESC
```

**Modified Query** (add `u.avatar_url AS buyer_avatar_url`):
```sql
SELECT
  c.id,
  c.product_id,
  c.updated_at,
  u.name AS buyer_name,
  u.email AS buyer_email,
  u.avatar_url AS buyer_avatar_url,
  p.name AS product_name,
  p.images AS product_images,
  (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
  (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
  (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
FROM conversations c
JOIN users u ON u.id = c.buyer_id
JOIN products p ON p.id = c.product_id
WHERE c.seller_id = $1
ORDER BY c.updated_at DESC
```

**Response Structure**:
```javascript
{
  conversations: [
    {
      id: "uuid",
      buyer_name: "John Doe",
      buyer_email: "john@example.com",
      buyer_avatar_url: "https://...",  // NEW
      product_name: "Product",
      last_message: "Hello",
      last_at: "2024-01-01T00:00:00Z",
      unread: 1
    }
  ]
}
```

### 3. Conversation Messages

**Endpoint**: `GET /api/messages/conversations/:id`

**Current Query**:
```sql
SELECT m.id, m.sender_id, m.content, m.edited_at, m.deleted_at, m.created_at,
  CASE WHEN m.sender_id = $2 THEN 'buyer' ELSE 'seller' END AS sender_role
FROM messages m WHERE m.conversation_id = $1
ORDER BY m.created_at ASC LIMIT 100
```

**Modified Query** (add sender avatar):
```sql
SELECT 
  m.id, 
  m.sender_id, 
  m.content, 
  m.edited_at, 
  m.deleted_at, 
  m.created_at,
  CASE WHEN m.sender_id = $2 THEN 'buyer' ELSE 'seller' END AS sender_role,
  u.avatar_url AS sender_avatar_url,
  u.name AS sender_name
FROM messages m
JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = $1
ORDER BY m.created_at ASC LIMIT 100
```

**Response Structure**:
```javascript
{
  messages: [
    {
      id: "uuid",
      sender_id: "uuid",
      sender_role: "buyer",
      sender_avatar_url: "https://...",  // NEW
      sender_name: "John Doe",           // NEW
      content: "Hello",
      created_at: "2024-01-01T00:00:00Z",
      edited_at: null,
      deleted_at: null
    }
  ]
}
```

**Note**: This same modification applies to:
- `GET /api/seller/messages/conversations/:id`
- `GET /api/reseller/messages/conversations/:id`

### 4. Product Reviews

**Endpoint**: `GET /api/products/:id/reviews`

**Current Query**:
```sql
SELECT r.id, r.rating, r.body, r.created_at,
  u.name AS user_name
FROM reviews r JOIN users u ON u.id = r.buyer_id
WHERE r.product_id = $1
ORDER BY r.created_at DESC LIMIT 20
```

**Modified Query** (add `u.avatar_url`):
```sql
SELECT 
  r.id, 
  r.rating, 
  r.body, 
  r.created_at,
  u.name AS user_name,
  u.avatar_url AS avatar_url
FROM reviews r 
JOIN users u ON u.id = r.buyer_id
WHERE r.product_id = $1
ORDER BY r.created_at DESC LIMIT 20
```

**Response Structure**:
```javascript
{
  reviews: [
    {
      id: "uuid",
      rating: 5,
      body: "Great product!",
      date: "2024-01-01T00:00:00Z",
      userName: "John Doe",
      avatar_url: "https://..."  // NEW
    }
  ]
}
```

## Default Avatar Fallback Strategy

### Approach: CSS-Based Initials Avatar

**Rationale**: Use CSS to generate a default avatar with user initials instead of loading an external image file. This approach:
- Eliminates additional HTTP requests
- Provides instant rendering
- Creates unique visual identifiers per user
- Maintains consistent styling

### Implementation

```jsx
// src/components/ui/Avatar.jsx
function Avatar({ src, alt = '', size = 'md', className = '' }) {
  const [imageError, setImageError] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-16 h-16 text-base',
  };

  const getInitials = (name) => {
    if (!name) return '?';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const shouldShowImage = src && !imageError;

  return (
    <div
      className={`relative inline-flex items-center justify-center rounded-full overflow-hidden border-2 border-navy-400/30 bg-gradient-to-br from-navy-600 to-navy-700 ${sizeClasses[size]} ${className}`}
      title={alt}
    >
      {shouldShowImage ? (
        <>
          <img
            src={src}
            alt={alt}
            className={`w-full h-full object-cover transition-opacity duration-200 ${
              imageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            onLoad={() => setImageLoaded(true)}
            onError={() => setImageError(true)}
            loading="lazy"
          />
          {!imageLoaded && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="font-semibold text-slate-text">
                {getInitials(alt)}
              </span>
            </div>
          )}
        </>
      ) : (
        <span className="font-semibold text-slate-text">
          {getInitials(alt)}
        </span>
      )}
    </div>
  );
}

export default Avatar;
```

### Fallback Behavior

1. **No avatar_url**: Display initials immediately
2. **Image loading**: Show initials while image loads
3. **Image load error**: Fall back to initials
4. **Empty name**: Display "?" as fallback

## Data Models

### Avatar Display Data

```javascript
// Conversation with avatar
{
  id: string,
  counterpart_name: string,
  counterpart_avatar_url: string | null,
  product_name: string,
  last_message: string,
  last_at: string,
  unread: number
}

// Message with avatar
{
  id: string,
  sender_id: string,
  sender_role: 'buyer' | 'seller',
  sender_avatar_url: string | null,
  sender_name: string,
  content: string,
  created_at: string
}

// Review with avatar
{
  id: string,
  rating: number,
  body: string,
  date: string,
  userName: string,
  avatar_url: string | null
}
```

## Error Handling

### Error Scenario 1: Image Load Failure

**Condition**: Avatar image URL returns 404 or fails to load
**Response**: Avatar component catches error via `onError` handler
**Recovery**: Display initials-based fallback avatar

### Error Scenario 2: Missing Avatar URL

**Condition**: `avatar_url` is NULL or empty string in database
**Response**: Avatar component detects falsy `src` prop
**Recovery**: Display initials-based fallback avatar immediately

### Error Scenario 3: API Query Failure

**Condition**: Database query fails when fetching avatar_url
**Response**: API returns NULL for avatar_url field
**Recovery**: Frontend displays fallback avatar (no error to user)

### Error Scenario 4: Invalid Avatar URL

**Condition**: avatar_url contains malformed or inaccessible URL
**Response**: Browser fails to load image, triggers `onError`
**Recovery**: Display initials-based fallback avatar

## Testing Strategy

### Unit Testing Approach

**Avatar Component Tests**:
- Renders image when valid src provided
- Displays initials when no src provided
- Falls back to initials on image load error
- Generates correct initials from names
- Applies correct size classes
- Handles empty/null name gracefully

**Test Cases**:
```javascript
describe('Avatar Component', () => {
  it('should display image when src is valid', () => {
    render(<Avatar src="https://example.com/avatar.jpg" alt="John Doe" />);
    expect(screen.getByAlt('John Doe')).toBeInTheDocument();
  });

  it('should display initials when no src provided', () => {
    render(<Avatar alt="John Doe" />);
    expect(screen.getByText('JD')).toBeInTheDocument();
  });

  it('should fall back to initials on image error', () => {
    render(<Avatar src="invalid-url" alt="Jane Smith" />);
    const img = screen.getByAlt('Jane Smith');
    fireEvent.error(img);
    expect(screen.getByText('JS')).toBeInTheDocument();
  });

  it('should handle single name correctly', () => {
    render(<Avatar alt="Madonna" />);
    expect(screen.getByText('MA')).toBeInTheDocument();
  });

  it('should display ? for empty name', () => {
    render(<Avatar alt="" />);
    expect(screen.getByText('?')).toBeInTheDocument();
  });
});
```

### Integration Testing Approach

**API Integration Tests**:
- Verify avatar_url included in conversations list response
- Verify avatar_url included in messages response
- Verify avatar_url included in reviews response
- Confirm NULL avatar_url handled gracefully

**Frontend Integration Tests**:
```javascript
describe('PortalMessagesPage with Avatars', () => {
  it('should display seller avatar in conversation list', async () => {
    // Mock API response with avatar_url
    // Render PortalMessagesPage
    // Verify Avatar component rendered with correct src
  });

  it('should display message sender avatars', async () => {
    // Mock conversation messages with avatar_url
    // Render message thread
    // Verify Avatar components for each message
  });
});

describe('ProductDetailPage with Avatars', () => {
  it('should display reviewer avatars in reviews section', async () => {
    // Mock reviews API with avatar_url
    // Render ProductDetailPage
    // Verify Avatar components in review cards
  });
});
```

### Property-Based Testing Approach

**Property Test Library**: fast-check

**Properties to Test**:
1. **Avatar URL Consistency**: For any valid user, avatar_url in API response matches database value
2. **Fallback Reliability**: For any name string, initials generation never throws error
3. **Image Loading Idempotency**: Multiple renders with same src produce same result

```javascript
import fc from 'fast-check';

describe('Avatar Properties', () => {
  it('should generate valid initials for any name', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        const initials = getInitials(name);
        expect(typeof initials).toBe('string');
        expect(initials.length).toBeGreaterThan(0);
        expect(initials.length).toBeLessThanOrEqual(2);
      })
    );
  });

  it('should handle any avatar URL gracefully', () => {
    fc.assert(
      fc.property(fc.oneof(fc.webUrl(), fc.constant(null), fc.constant('')), (url) => {
        const { container } = render(<Avatar src={url} alt="Test User" />);
        expect(container.firstChild).toBeInTheDocument();
      })
    );
  });
});
```

## Performance Considerations

### 1. Image Lazy Loading

**Strategy**: Use native `loading="lazy"` attribute on `<img>` tags

**Implementation**:
```jsx
<img 
  src={src} 
  alt={alt} 
  loading="lazy"  // Browser-native lazy loading
  className="w-full h-full object-cover"
/>
```

**Benefit**: Images in scrollable lists (conversation list, reviews) only load when near viewport

### 2. HTTP Caching

**Strategy**: Leverage browser HTTP caching for avatar images

**Requirements**:
- S3 or CDN should set appropriate `Cache-Control` headers
- Recommended: `Cache-Control: public, max-age=86400` (24 hours)

**Implementation** (if using S3):
```javascript
// When uploading avatar to S3
const s3Params = {
  Bucket: bucketName,
  Key: key,
  Body: buffer,
  ContentType: mimeType,
  CacheControl: 'public, max-age=86400',  // 24 hour cache
  ACL: 'public-read'
};
```

### 3. Component Memoization

**Strategy**: Memoize Avatar component to prevent unnecessary re-renders

**Implementation**:
```jsx
import { memo } from 'react';

const Avatar = memo(function Avatar({ src, alt, size, className }) {
  // ... component implementation
}, (prevProps, nextProps) => {
  // Custom comparison: only re-render if src or alt changes
  return prevProps.src === nextProps.src && prevProps.alt === nextProps.alt;
});

export default Avatar;
```

### 4. API Response Optimization

**Strategy**: Minimize data transfer by only including necessary fields

**Current Approach**: Already optimal - only adding single `avatar_url` field per record

**Query Performance**: 
- JOIN on users table already exists in all queries
- Adding `u.avatar_url` has negligible performance impact
- No additional database queries required

### 5. Render Performance

**Strategy**: Avoid blocking message rendering while avatars load

**Implementation**:
- Avatar images load asynchronously
- Initials display immediately (no loading state)
- Message content renders independently of avatar load status

**Measurement**: 
- Target: < 100ms to first paint of message content
- Avatar images can load progressively without blocking

## Security Considerations

### 1. Avatar URL Validation

**Threat**: Malicious URLs in avatar_url field could lead to XSS or phishing

**Mitigation**:
- Avatar URLs should only come from trusted sources (S3, CDN)
- Frontend uses `<img>` tag (not `dangerouslySetInnerHTML`)
- Browser same-origin policy prevents script execution from images

**Validation** (backend, during upload):
```javascript
function isValidAvatarUrl(url) {
  if (!url) return true; // NULL is valid
  try {
    const parsed = new URL(url);
    // Only allow HTTPS URLs from trusted domains
    return parsed.protocol === 'https:' && 
           (parsed.hostname.endsWith('.amazonaws.com') || 
            parsed.hostname === 'trustnest.cdn.example.com');
  } catch {
    return false;
  }
}
```

### 2. Privacy Considerations

**Concern**: Avatar URLs may expose user identity

**Current Approach**: 
- Avatar display is limited to contexts where users are already interacting (messages, reviews)
- No public avatar gallery or user directory
- Avatars only visible to conversation participants and product viewers

**Recommendation**: No additional privacy controls needed for this feature

### 3. Content Security Policy

**Consideration**: Ensure CSP allows loading images from S3/CDN

**Required CSP Directive**:
```
img-src 'self' https://*.amazonaws.com https://trustnest.cdn.example.com data:;
```

### 4. Rate Limiting

**Consideration**: Prevent abuse of avatar display in API calls

**Current Protection**: 
- Existing API rate limiting applies to all endpoints
- No additional rate limiting needed specifically for avatar display

## Dependencies

### Frontend Dependencies

**Existing** (no new dependencies required):
- React 19
- React Router v7
- Tailwind CSS v4

### Backend Dependencies

**Existing** (no new dependencies required):
- Node.js + Express 5
- PostgreSQL via `pg`
- AWS S3 (already configured for avatar uploads)

### Development Dependencies

**Testing** (existing):
- Vitest
- @testing-library/react
- fast-check (for property-based tests)

## Implementation Notes

### Migration Path

1. **Phase 1**: Create Avatar component
2. **Phase 2**: Update backend API queries (all 4 endpoints)
3. **Phase 3**: Integrate Avatar into PortalMessagesPage
4. **Phase 4**: Integrate Avatar into ProductDetailPage
5. **Phase 5**: Add tests and verify functionality

### Backward Compatibility

**Consideration**: Existing API consumers may not expect new fields

**Impact**: None - adding new fields to API responses is backward compatible

**Frontend Handling**: 
- Avatar component gracefully handles missing `avatar_url` field
- Existing code continues to work without modification

### Rollout Strategy

**Approach**: Feature can be deployed incrementally

**Steps**:
1. Deploy backend API changes (adds avatar_url to responses)
2. Deploy Avatar component (no visual change yet)
3. Deploy PortalMessagesPage integration
4. Deploy ProductDetailPage integration

**Rollback**: Each step can be rolled back independently

## Correctness Properties

### Property 1: Avatar Display Consistency

**Statement**: For any user U with avatar_url A, all UI contexts displaying U's avatar SHALL show the same image A or the same fallback initials

**Verification**: 
- Avatar component uses consistent fallback logic
- All API endpoints return same avatar_url for same user
- No caching inconsistencies between contexts

### Property 2: Fallback Reliability

**Statement**: For any avatar_url value V (including NULL, empty, or invalid), the Avatar component SHALL always render without errors

**Verification**:
- Component handles NULL/undefined src
- Component catches image load errors
- Initials generation never throws exceptions

### Property 3: Performance Non-Regression

**Statement**: Adding avatar display SHALL NOT increase message list render time by more than 10%

**Verification**:
- Lazy loading prevents blocking
- Memoization prevents unnecessary re-renders
- Initials render synchronously (no async delay)

### Property 4: Data Integrity

**Statement**: For any conversation C, the avatar_url returned SHALL match the avatar_url in the users table for the corresponding user

**Verification**:
- Direct JOIN on users table (no caching layer)
- No data transformation between database and API response
- Integration tests verify data consistency

