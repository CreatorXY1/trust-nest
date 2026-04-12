# Requirements Document

## Introduction

TrustNest sellers and resellers can optionally complete business details during onboarding. When a seller sets a company/store name and completes the required business qualifications, the platform should display that business name in place of the user's personal name wherever seller/reseller identity is shown (e.g., product cards, product detail pages, order summaries, profile pages, and messaging). If the seller or reseller has not set a business name or has not completed the required qualification fields, the platform falls back to displaying the user's personal name. This feature improves trust and brand recognition for qualified business sellers and resellers on TrustNest.

## Glossary

- **Display_Name_Resolver**: The backend logic (and corresponding frontend utility) responsible for determining the correct display name for a seller or reseller.
- **Business_Name**: The `store_name` field stored on the `users` table, set during seller onboarding (Step 2: Business Details).
- **Qualified_Seller**: A seller whose `seller_can_sell` flag is `TRUE` and whose `store_name` is non-null and non-empty.
- **Qualified_Reseller**: A reseller whose `seller_can_sell` flag is `TRUE` and whose personal name is used as the display name (resellers do not have a separate business/store name field).
- **Personal_Name**: The `name` field on the `users` table, set at registration.
- **Seller**: A user with `role = 'seller'` and `seller_type = 'business'`.
- **Reseller**: A user with `role = 'seller'` and `seller_type = 'reseller'`.
- **ProductCard**: The `src/components/buyer/ProductCard.jsx` component that renders a product tile in listing pages.
- **ProductDetailPage**: The `src/pages/products/ProductDetailPage.jsx` page showing full product information.
- **Onboarding_Completion**: The state where `seller_can_sell = TRUE` on the `users` table, indicating all required qualification fields have been submitted and accepted.

---

## Requirements

### Requirement 1: Resolve Display Name Based on Business Qualification

**User Story:** As a buyer, I want to see the seller's business name when they have completed their business qualification, so that I can identify legitimate business sellers and build trust in my purchase.

#### Acceptance Criteria

1. WHEN a product is listed by a Seller whose `store_name` is non-empty AND `seller_can_sell` is `TRUE`, THE Display_Name_Resolver SHALL return the `store_name` as the seller's display name.
2. WHEN a product is listed by a Seller whose `store_name` is empty OR `seller_can_sell` is `FALSE`, THE Display_Name_Resolver SHALL return the seller's `Personal_Name` as the display name.
3. WHEN a product is listed by a Reseller whose `seller_can_sell` is `TRUE`, THE Display_Name_Resolver SHALL return the reseller's `Personal_Name` as the display name.
4. WHEN a product is listed by a Reseller whose `seller_can_sell` is `FALSE`, THE Display_Name_Resolver SHALL return the reseller's `Personal_Name` as the display name.
5. THE Display_Name_Resolver SHALL treat a `store_name` consisting only of whitespace characters as empty.

---

### Requirement 2: Display Resolved Name on Product Card

**User Story:** As a buyer, I want to see the correct seller or reseller name on each product card, so that I can quickly identify who is selling the item.

#### Acceptance Criteria

1. WHEN the ProductCard renders a product, THE ProductCard SHALL display the resolved display name in the seller name area (currently `product.sellerName`).
2. WHEN the resolved display name is a Business_Name, THE ProductCard SHALL display the Business_Name without modification.
3. WHEN the resolved display name is a Personal_Name, THE ProductCard SHALL display the Personal_Name without modification.
4. THE Display_Name_Resolver SHALL be applied server-side so that the `sellerName` field returned by the products listing API already contains the correct resolved name.

---

### Requirement 3: Display Resolved Name on Product Detail Page

**User Story:** As a buyer, I want to see the correct seller or reseller name on the product detail page, so that I know exactly who I am buying from before placing an order.

#### Acceptance Criteria

1. WHEN the ProductDetailPage renders a product, THE ProductDetailPage SHALL display the resolved display name in the seller identity section.
2. THE Display_Name_Resolver SHALL be applied server-side so that the product detail API response already contains the correct resolved name.

---

### Requirement 4: Display Resolved Name in Order Summaries

**User Story:** As a buyer, I want to see the seller's correct display name in my order history and order detail views, so that I can identify which business or person fulfilled my order.

#### Acceptance Criteria

1. WHEN an order summary or order detail is returned by the orders API, THE Display_Name_Resolver SHALL resolve the seller display name for each order item.
2. WHEN the seller of an order item is a Qualified_Seller, THE orders API SHALL include the Business_Name as the seller display name for that item.
3. IF the seller of an order item has no Business_Name or is not qualified, THEN THE orders API SHALL include the Personal_Name as the seller display name for that item.

---

### Requirement 5: Display Resolved Name on Seller and Reseller Profile Pages

**User Story:** As a buyer or platform user, I want to see the correct business or personal name on a seller's or reseller's profile page, so that I can verify the identity of the account I am viewing.

#### Acceptance Criteria

1. WHEN the seller profile page is rendered for a Qualified_Seller, THE SellerProfilePage SHALL display the Business_Name as the primary identity label.
2. WHEN the seller profile page is rendered for a non-qualified seller, THE SellerProfilePage SHALL display the Personal_Name as the primary identity label.
3. WHEN the reseller profile page is rendered for any Reseller, THE ResellerProfilePage SHALL display the Personal_Name as the primary identity label.

---

### Requirement 6: Reflect Name Change After Onboarding Completion

**User Story:** As a seller, I want my business name to appear automatically once I complete my business qualification, so that I do not need to take any additional steps to update my public display name.

#### Acceptance Criteria

1. WHEN a Seller saves their onboarding form and `seller_can_sell` becomes `TRUE` with a non-empty `store_name`, THE Display_Name_Resolver SHALL immediately return the Business_Name for all subsequent API responses.
2. WHEN a Seller updates their `store_name` via the onboarding form, THE Display_Name_Resolver SHALL use the updated `store_name` in all subsequent API responses without requiring a separate profile update action.
3. IF a Seller clears their `store_name` after previously having one set, THEN THE Display_Name_Resolver SHALL fall back to the Personal_Name in all subsequent API responses.

---

### Requirement 7: Display Name Consistency Across Messaging

**User Story:** As a buyer, I want to see the seller's correct display name in the messaging interface, so that I know which business or person I am communicating with.

#### Acceptance Criteria

1. WHEN a conversation list is returned by the messages API, THE Display_Name_Resolver SHALL resolve the seller or reseller display name for each conversation entry.
2. WHEN a conversation detail is returned by the messages API, THE Display_Name_Resolver SHALL include the resolved display name for the seller or reseller participant.
3. WHILE a Seller is a Qualified_Seller, THE messages API SHALL return the Business_Name as the seller's display name in all conversation responses.
