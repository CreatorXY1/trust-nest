> **Historical decision notice (2026-09-27):** Outcome B business identity constraints remain preserved, but the actor/role assumptions in this prior-model record do not govern the Seller Employee / Delivery Worker design. See the controlling Job 2.10 amendment and Job 2.11 supplement.

# Job 2.11 — Delivery Actor Business Identity Architecture Decision

**Status:** ARCHITECTURE RESOLVED
**Scope:** Planning/architecture only. No implementation, schema migration, runtime-gate activation, database mutation, or test execution is authorized by this document.
**Decision date:** 2026-09-24
**Independent re-examination target:** #2

## 1. Decision

Job 2.11 will derive delivery-obligation business identity from the repository-owned `businesses.seller_account_id` relationship, not from client input, seller profile metadata, onboarding metadata, or a mutable membership-role lookup.

Canonical derivation:

```text
locked product row
    -> server-derived product.seller_id
    -> query businesses WHERE seller_account_id = seller_id
    -> require exactly one business row
    -> validate business lifecycle/verification and seller eligibility
    -> use that business.id as the order-item/business binding
```

This is Outcome B from the post-re-examination decision set. The repository supports the relationship, but the current database does not enforce one-business-per-seller cardinality. Therefore the future implementation must fail closed when the candidate count is zero or greater than one. No client-selected fallback is permitted.

## 2. Repository Evidence

| Evidence | Repository fact | Consequence |
|---|---|---|
| Business owner relationship | `businesses.seller_account_id` is a foreign key to `users.id`; seller onboarding creates businesses with the authenticated seller as `seller_account_id`. | This is the repository-supported authoritative seller→business relationship. |
| Seller/business lookup | `SellerOnboardingRepository.findBusinessBySellerId()` queries `businesses.seller_account_id = $1` and orders by `created_at` with `LIMIT 1`. | Existing code treats `seller_account_id` as the resource-owner link, but `LIMIT 1` hides duplicate business rows instead of proving uniqueness. Job 2.11 must not inherit that ambiguity. |
| Membership model | `business_memberships` is many-to-many by design and has `UNIQUE (business_id,user_id)` but no unique OWNER-per-user or OWNER-per-business-user constraint across businesses. | OWNER is a mutable authorization role, not sufficient as historical business identity. |
| Membership mutation | Membership creation upserts on `(business_id,user_id)` and can update `business_role` and `status`. | Current membership state cannot prove historical ownership at order time. |
| Product ownership | `SellerService.createProduct()` passes the authenticated `sellerId` to the repository; product rows persist `products.seller_id`. | Seller user identity is server-derived for product creation/update. |
| New order path | `BuyerService.createOrder()` locks active products with `FOR UPDATE`, derives seller ID from each locked product, creates order items, decrements stock, and commits as one transaction. | The existing order transaction is the correct future boundary for server-side business derivation. |
| Historical order binding | `order_items` currently contains `seller_id` but no `business_id`; no immutable business snapshot or membership-history table was found. | Existing historical order business identity is not generally provable. |
| Business deletion | `businesses.seller_account_id` uses `ON DELETE SET NULL`. | Seller deletion can remove the current owner reference; future immutable order binding must point directly to the business record and must not depend on later seller membership state. |

## 3. Rejected Alternatives

### Rejected: `order_items.seller_id -> active OWNER membership -> business_id`

Rejected because current membership is mutable, membership is many-to-many, OWNER cardinality is not database-enforced across a seller, and no temporal membership history proves the relationship at historical order time.

### Rejected: `users.role = seller -> business`

Rejected because the repository distinguishes seller user identity from business identity. A seller user can operate through business membership relationships, and `users.role` contains no business identifier.

### Rejected: product/profile/store/onboarding metadata

Rejected because these values are presentation or onboarding state rather than the authoritative relational binding required for an immutable order record.

### Rejected: client-supplied `business_id` or `seller_id`

Rejected because the client must never establish the authoritative business binding for an order obligation.

## 4. Identity Invariants

1. The authoritative seller subject is the server-derived `products.seller_id` from the locked product row.
2. The authoritative current business candidate set is `businesses WHERE seller_account_id = seller_user_id`.
3. Exactly one candidate is required for a new orderable business relationship.
4. Zero candidates is an identity failure.
5. More than one candidate is an identity-cardinality failure.
6. A current membership with `OWNER`, `MANAGER`, or `STAFF` role does not rewrite the historical order binding.
7. Client input cannot establish, override, or repair the business identity.
8. `order_items.business_id`, once populated for a new order, is server-generated and immutable.
9. Historical orders without authoritative proof remain unresolved and cannot enter the Job 2.11 delivery obligation.
10. Business suspension, inactivity, or membership revocation does not erase an already-bound historical business ID.

## 5. Seller -> Business Derivation Rule

For every product included in a new order:

1. Lock the active product row with the existing order transaction.
2. Read `products.seller_id` from that locked row; never use a seller ID supplied by the buyer/cart.
3. Query all business rows for that seller's `seller_account_id` within the same transaction.
4. Require exactly one authoritative business row.
5. Validate that seller and business are eligible for a new order according to the existing seller/business lifecycle and verification rules.
6. Use the single `business.id` as the future order-item business binding.
7. If any step fails, abort the entire order transaction.

Current `findBusinessBySellerId()` behavior that silently chooses the earliest row with `LIMIT 1` is not an acceptable Job 2.11 identity proof. The future adapter must perform cardinality validation rather than reuse that ambiguity.

## 6. Historical-Order Policy

Historical identity is divided into two classes:

### Historically provable

Only an immutable or temporally authoritative repository source that establishes the seller/business relationship for the order's creation time may prove historical identity. A future immutable `order_items.business_id` binding is sufficient for orders created after the new contract is implemented.

### Historically unprovable

Current membership, current OWNER role, current product ownership, current profile metadata, or current onboarding metadata are not accepted as historical proof.

For historically unprovable orders:

```text
business identity -> UNRESOLVED
delivery task -> BLOCKED
pickup_request delivery transition -> FAIL CLOSED
```

No backfill may invent a historical business ID solely from present membership.

## 7. Future Order Capture Boundary

The existing `BuyerService.createOrder()` / `BuyerRepository.findActiveProductsForOrder()` transaction is the intended future order-capture location because products are already locked there.

Target flow:

```text
BEGIN
  -> lock product rows
  -> derive seller from locked product
  -> derive exactly one business from seller_account_id
  -> validate business and seller eligibility
  -> insert order
  -> insert order_items with seller_id + business_id
  -> decrement stock
  -> append order tracking
COMMIT
```

If identity is unresolved, no order may be committed and no stock decrement may survive. There is no client-supplied fallback business.

## 8. Multi-Seller Rule

Every order must be evaluated across all order items before the delivery obligation is created.

Distinct server-derived business IDs are computed from the immutable order-item business bindings.

Under the currently resolved single-business delivery design:

```text
0 businesses -> FAIL CLOSED
1 business   -> eligible for standard_delivery task evaluation
>1 businesses -> MULTI_SELLER_DELIVERY gate block; no standard_delivery task
```

Multiple items belonging to the same business do not create multiple delivery tasks for the same order/obligation.

## 9. Immutable Business Binding

Future schema contract:

```text
order_items.business_id
    -> businesses.id
```

Required properties:

- server-generated;
- non-client-authoritative;
- populated during order creation for new order items;
- immutable after insertion;
- directly referential to `businesses.id`;
- protected from business reassignment by later membership mutations;
- business physical deletion prevented while referenced.

The future physical FK should use restrictive deletion semantics. Historical business identity must not be nulled or reassigned because a seller membership changes later.

An implementation trigger may enforce immutability after insert, but a trigger is an implementation requirement, not current implementation evidence.

## 10. Business Lifecycle Semantics

`business.status`, `business.deleted_at`, membership status, and membership role affect current eligibility but do not redefine historical order identity.

```text
business ACTIVE    -> current business may be eligible subject to verification/policy
business SUSPENDED -> new order/delivery creation may fail closed
business INACTIVE  -> new order/delivery creation may fail closed
membership REVOKED -> current actor access changes; historical order.business_id remains unchanged
business deleted/seller owner removed -> historical order.business_id remains traceable if the business row is retained
```

Physical deletion of a referenced business must be prevented by the future FK and retention/lifecycle policy. Soft lifecycle state is the historical identity mechanism.

## 11. Task-Creation Compatibility

Task creation may consume `business_id` only after the business ID is resolved under the order's canonical transaction and order serialization.

Task creation must not re-derive historical business identity from current membership.

Task uniqueness is assessed using:

```text
order_id
obligation_key
business_id
triggering transition/version
bounded obligation identity
```

The primary uniqueness contract remains `UNIQUE(order_id, obligation_key)`; `business_id` is a comparison attribute and never replaces `order_id` in the uniqueness key.

## 12. Transaction and Lock Implications

Business identity derivation occurs inside the same application transaction as the pickup transition and task creation.

The canonical order serialization protocol is:

```text
Application Transition Boundary -> BEGIN
    ↓
Order State Service -> acquire canonical Order FOR UPDATE
    ↓
re-read Order state/version
    ↓
derive/validate business identity
    ↓
re-read task existence
    ↓
create or compare standard_delivery obligation
    ↓
apply permitted transition/mutation
    ↓
COMMIT
```

The Application Transition Boundary orchestrates the transaction lifecycle. The Order State Service owns the actual Order lock operation; callers request that lock through its contract rather than issuing a competing raw lock.

## 13. Implementation Prerequisites

Implementation cannot proceed merely because this decision exists.

Required future implementation work includes:

1. add and populate `order_items.business_id` for new order creation;
2. add future FK/immutability/cardinality protections;
3. replace the current `LIMIT 1` business lookup with exact-one cardinality validation;
4. preserve the existing server-derived product seller ID;
5. make the application transition boundary pass one shared transaction context;
6. prevent nested repository transaction ownership;
7. implement the canonical Order lock protocol;
8. keep historical unresolved orders fail closed;
9. verify constraints and race behavior after implementation;
10. re-run the four-writer inventory before delivery gates can open.

## 14. Explicit Non-Implementation Statement

This document persists the architecture decision only. It does not prove that `order_items.business_id`, immutable triggers, cardinality constraints, shared transaction context, delivery tasks, or runtime gates already exist.

## 15. Decision

```text
BUSINESS IDENTITY -> ARCHITECTURE RESOLVED
NEW ORDER DERIVATION -> server-side businesses.seller_account_id with exact-one cardinality
HISTORICAL UNPROVABLE ORDER -> UNRESOLVED / delivery blocked
IMPLEMENTATION -> REQUIRED
VERIFICATION -> REQUIRED
```
