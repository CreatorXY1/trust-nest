# Implementation Plan: User Profile Pictures Display

## Overview

This implementation adds avatar display functionality to TrustNest's messaging and review interfaces. The work involves creating a reusable Avatar component, modifying 4 backend API endpoints to include avatar URLs, and integrating avatars into PortalMessagesPage and ProductDetailPage. The design uses CSS-based initials fallback (no external placeholder images) and includes lazy loading for performance.

## Tasks

- [x] 1. Create Avatar component with fallback logic
  - Create `src/components/ui/Avatar.jsx` with size variants (sm, md, lg)
  - Implement CSS-based initials generation from user names
  - Add image loading state with opacity transition
  - Handle image load errors with fallback to initials
  - Support lazy loading with native `loading="lazy"` attribute
  - Apply Tailwind styling: circular, border, gradient background
  - Add memoization to prevent unnecessary re-renders
  - _Requirements: 1.3, 2.3, 3.2, 5.1, 5.2, 5.3, 5.4, 7.1, 7.2, 7.3, 7.4_

- [ ]* 1.1 Write unit tests for Avatar component
  - Test image rendering when valid src provided
  - Test initials display when no src provided
  - Test fallback to initials on image error
  - Test initials generation for single names, multi-word names, empty names
  - Test size variant classes applied correctly
  - _Requirements: 5.1, 5.2, 5.3, 7.1, 7.2, 7.4_

- [x] 2. Update backend API endpoints to include avatar URLs
  - [x] 2.1 Modify buyer conversations list endpoint (GET /api/messages/conversations)
    - Add `u.avatar_url AS seller_avatar_url` to SELECT query
    - Join already exists on users table, no schema changes needed
    - Test response includes seller_avatar_url field
    - _Requirements: 2.4, 4.1, 4.4_

  - [x] 2.2 Modify seller conversations list endpoint (GET /api/seller/messages/conversations)
    - Add `u.avatar_url AS buyer_avatar_url` to SELECT query
    - Join already exists on users table, no schema changes needed
    - Test response includes buyer_avatar_url field
    - _Requirements: 1.4, 4.1, 4.4_

  - [x] 2.3 Modify conversation messages endpoint (GET /api/messages/conversations/:id)
    - Add JOIN on users table: `JOIN users u ON u.id = m.sender_id`
    - Add `u.avatar_url AS sender_avatar_url` to SELECT
    - Add `u.name AS sender_name` to SELECT
    - Apply same changes to seller and reseller variants
    - Test response includes sender_avatar_url and sender_name
    - _Requirements: 1.2, 2.2, 4.2, 4.4_

  - [x] 2.4 Modify product reviews endpoint (GET /api/products/:id/reviews)
    - Add `u.avatar_url AS avatar_url` to SELECT query
    - Join already exists on users table, no schema changes needed
    - Test response includes avatar_url field
    - _Requirements: 3.1, 3.3, 4.3, 4.4_

- [ ]* 2.5 Write integration tests for API avatar responses
  - Test buyer conversations include seller_avatar_url
  - Test seller conversations include buyer_avatar_url
  - Test conversation messages include sender_avatar_url and sender_name
  - Test product reviews include avatar_url
  - Test NULL avatar_url handled gracefully in all endpoints
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 3. Checkpoint - Verify API changes
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Integrate Avatar into PortalMessagesPage
  - [x] 4.1 Import Avatar component
    - Add import statement at top of file
    - _Requirements: 1.1, 2.1_

  - [x] 4.2 Add avatars to conversation list items
    - Determine avatar source based on role (buyer vs seller)
    - Use `conversation.buyer_avatar_url` or `conversation.seller_avatar_url`
    - Use `conversation.buyer_name` or `conversation.seller_name` for alt text
    - Set size="sm" for conversation list
    - Position avatar at start of conversation item with flex layout
    - _Requirements: 1.1, 2.1, 5.1, 5.4_

  - [x] 4.3 Add avatars to message bubbles
    - Extract sender_avatar_url and sender_name from message object
    - Add Avatar component before message content
    - Set size="sm" for message bubbles
    - Position avatar based on message alignment (left for other, right for mine)
    - _Requirements: 1.2, 2.2, 5.1, 5.4_

  - [x] 4.4 Update normalizeMessage function if needed
    - Add sender_avatar_url and sender_name to normalized message object
    - Handle both camelCase and snake_case field names
    - _Requirements: 1.2, 2.2, 4.2_

- [ ]* 4.5 Write integration tests for PortalMessagesPage with avatars
  - Test seller avatar displays in buyer's conversation list
  - Test buyer avatar displays in seller's conversation list
  - Test sender avatars display in message bubbles
  - Test Avatar component receives correct props (src, alt, size)
  - _Requirements: 1.1, 1.2, 2.1, 2.2_

- [x] 5. Integrate Avatar into ProductDetailPage
  - [x] 5.1 Import Avatar component
    - Add import statement at top of file
    - _Requirements: 3.1_

  - [x] 5.2 Add avatars to review cards
    - Locate review mapping in reviews section
    - Add Avatar component with `src={review.avatar_url}` and `alt={review.userName}`
    - Set size="md" for review cards
    - Use flex layout with gap-3 to position avatar and review content
    - _Requirements: 3.1, 3.4, 5.1, 5.4_

  - [x] 5.3 Update review card layout
    - Wrap avatar and review content in flex container
    - Apply `items-start` alignment for top-aligned avatar
    - Ensure review content takes remaining space with `flex-1`
    - _Requirements: 3.1, 3.4, 5.1_

- [ ]* 5.4 Write integration tests for ProductDetailPage with avatars
  - Test reviewer avatars display in reviews section
  - Test Avatar component receives correct props from review data
  - Test layout maintains proper spacing with avatars
  - _Requirements: 3.1, 3.4_

- [x] 6. Performance optimization and testing
  - [x] 6.1 Verify lazy loading implementation
    - Confirm `loading="lazy"` attribute on all avatar images
    - Test images in scrollable lists only load when near viewport
    - _Requirements: 6.3_

  - [x] 6.2 Verify memoization effectiveness
    - Confirm Avatar component uses React.memo with custom comparison
    - Test avatars don't re-render when unrelated props change
    - _Requirements: 6.1_

  - [ ]* 6.3 Write property-based tests for avatar reliability
    - **Property 1: Fallback Reliability**
    - **Validates: Requirements 7.1, 7.2, 7.4**
    - Test Avatar component handles any name string without errors
    - Test Avatar component handles any URL value (valid, null, empty, invalid) gracefully
    - Use fast-check to generate random inputs

- [x] 7. Final checkpoint - End-to-end verification
  - Ensure all tests pass, ask the user if questions arise.
  - Verify avatars display correctly in buyer messaging interface
  - Verify avatars display correctly in seller messaging interface
  - Verify avatars display correctly in product reviews
  - Verify fallback initials work when no avatar_url present
  - Verify image load errors fall back to initials

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- No database migrations required - `avatar_url` column already exists in users table
- Avatar component uses CSS-based initials fallback (no external images needed)
- All API endpoints already have JOINs on users table, only adding SELECT fields
- Lazy loading and memoization are built into Avatar component for performance
- Property tests validate universal correctness properties from design document
- Each task references specific requirements for traceability
