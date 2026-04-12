# Implementation Plan: Seller Business Display Name

## Overview

This feature modifies SQL queries in `server.cjs` to display business names for qualified sellers instead of personal names. The implementation is entirely server-side with no frontend or database schema changes required. We'll update 4 API routes to use a CASE expression that conditionally selects `store_name` when the seller is qualified and has a non-empty business name.

## Tasks

- [x] 1. Update GET /api/products route to use business name resolution
  - Replace `u.name AS seller_name` with CASE expression in the SQL query
  - CASE logic: if `seller_can_sell = TRUE` AND `seller_type = 'business'` AND `store_name` is non-empty, use `store_name`, else use `name`
  - Verify the `normalize()` function already maps `seller_name` to `sellerName` in response
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4_

- [ ]* 1.1 Write integration test for qualified seller with business name in product listing
  - Test that products from qualified business sellers display `store_name` as `sellerName`
  - _Requirements: 1.1, 2.1_

- [ ]* 1.2 Write integration test for unqualified seller in product listing
  - Test that products from unqualified sellers display personal `name` as `sellerName`
  - _Requirements: 1.2, 2.3_

- [x] 2. Update GET /api/products/:id route to use business name resolution
  - Replace `u.name AS seller_name` with CASE expression in the product detail SQL query
  - Use identical CASE logic as Route 1
  - Verify the `normalizeDetail()` function inherits `seller_name` mapping from `normalize()`
  - _Requirements: 1.1, 1.2, 3.1, 3.2_

- [ ]* 2.1 Write integration test for qualified seller with business name in product detail
  - Test that product detail page displays `store_name` for qualified business sellers
  - _Requirements: 1.1, 3.1_

- [ ]* 2.2 Write integration test for whitespace-only store_name in product detail
  - Test that sellers with whitespace-only `store_name` fall back to personal name
  - _Requirements: 1.5, 3.2_

- [x] 3. Update GET /api/orders/:id route to use business name resolution
  - Replace `u.name AS seller_name` with CASE expression in the order items SQL query
  - Use identical CASE logic as previous routes
  - Verify response includes `seller_name` in `order.items[]` array
  - _Requirements: 1.1, 1.2, 4.1, 4.2, 4.3_

- [ ]* 3.1 Write integration test for business name in order items
  - Test that order detail displays `store_name` for qualified business sellers
  - _Requirements: 1.1, 4.2_

- [ ]* 3.2 Write integration test for reseller in order items
  - Test that order items from resellers always display personal name
  - _Requirements: 1.3, 4.3_

- [x] 4. Update GET /api/messages/conversations route to use business name resolution
  - Replace `u.name AS seller_name` with CASE expression in the conversations SQL query
  - Use identical CASE logic as previous routes
  - Verify response includes `seller_name` in `conversations[]` array
  - _Requirements: 1.1, 1.2, 7.1, 7.2, 7.3_

- [ ]* 4.1 Write integration test for business name in conversation list
  - Test that conversation list displays `store_name` for qualified business sellers
  - _Requirements: 1.1, 7.1, 7.3_

- [x] 5. Checkpoint - Verify all routes return correct seller names
  - Test all 4 modified routes with qualified sellers, unqualified sellers, and resellers
  - Ensure all tests pass, ask the user if questions arise

- [ ]* 6. Write property test for display name consistency across surfaces
  - **Property 2: Cross-Surface Consistency**
  - **Validates: Requirements 1.1, 2.1, 3.1, 7.1**
  - For any seller, verify display name is identical across products, orders, and conversations APIs

- [ ]* 7. Write property test for business name precedence
  - **Property 2: Business Name Precedence**
  - **Validates: Requirements 1.1**
  - For any qualified business seller with non-empty `store_name`, verify display name is always `store_name`

- [ ]* 8. Write property test for reseller name invariant
  - **Property 3: Reseller Invariant**
  - **Validates: Requirements 1.3, 1.4**
  - For any reseller (qualified or not), verify display name is always personal name

- [ ]* 9. Write property test for fallback correctness
  - **Property 4: Fallback Correctness**
  - **Validates: Requirements 1.2, 1.5**
  - For any seller not meeting business name criteria, verify display name falls back to personal name

- [x] 10. Final checkpoint - Run all tests and verify feature completeness
  - Ensure all integration and property tests pass
  - Verify no regressions in existing functionality
  - Ask the user if questions arise

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- All implementation tasks modify SQL queries in `server.cjs` only
- No frontend changes required - components already read `seller_name`/`sellerName` from API
- No database schema changes required - all columns already exist
- The CASE expression ensures real-time consistency without caching
- Property tests validate universal correctness properties from the design document
- Integration tests validate specific examples and edge cases
