# Job 2.11 — Store Hub Business Identity Technical Reconciliation

**Date:** 2026-09-27  
**Status:** Controlled Job 2.11 documentation reconciliation; independent verification is still required.  
**Scope:** Resolve the narrow mismatch between the closed Outcome B identity safeguards and the newer Store Hub business-owned product model. This does not reopen Job 2.10 architecture, change the frozen roadmap, authorize implementation, or open a runtime gate.

## 1. Finding

The older Job 2.11 Business Identity Architecture Decision specifies this path for new orders:

```text
locked product.seller_id
  -> exactly one businesses.seller_account_id match
  -> immutable order_items.business_id
```

That path is supported for the legacy seller-account product model, but it cannot identify a Store Hub business whose `businesses.seller_account_id` is null. The Store Hub plan instead defines the server-resolved `business_id` as the owner/scope for Store Hub products. The two documents therefore diverged on how a Store Hub order item gets its immutable business identity.

## 2. Repository evidence at reconciliation (2026-09-27 baseline)

Repository evidence inspected in the current working tree:

- `schema.sql` defines `products.seller_id` and does not yet define `products.business_id`.
- The Job 2.12 section in `schema.sql` defines nullable `order_items.business_id` with a restrictive business FK, an index, and a trigger rejecting any update that changes the value.
- `scripts/migrations/20260925_job212_delivery_foundation.sql` also defines `order_items.business_id` and its immutability trigger; the existence of the migration file does not prove it has been applied to a target database.
- `BuyerRepository.findActiveProductsForOrder()` locks the product rows; `BuyerService.createOrder()` currently derives each business through `products.seller_id` and `businesses.seller_account_id`, requires exactly one candidate, and passes that ID to `createOrderItem()`.
- `StoreHubRegistrationRepository` creates the registered business with `seller_account_id = NULL` under the current Store Hub model.
- The current repository therefore contains the order-item snapshot column and immutability trigger, but does not contain the direct Store Hub product-to-business provenance or checkout branch required by the Store Hub plan.

These are current-worktree source/schema facts only. This reconciliation does not assert that migrations were applied to any database, that hosted environments have this schema, or that the Store Hub order path is implemented.

## 3. Reconciled technical contract

Outcome B's governing safeguards remain unchanged: business identity must be authoritative, derived server-side within the order transaction, snapshotted immutably on each order item, independent of mutable membership history, and fail-closed when proof is missing or ambiguous. Only the source used for a new order's identity is extended for Store Hub products.

### 3.1 Store Hub product path

For a product created or managed through Store Hub:

1. The product's `business_id` is assigned by the server from the authenticated Store Hub business relationship; request-supplied business IDs are never authoritative.
2. The product's business ownership is not silently transferred by changing an employee, account role, or membership. Any future business-transfer feature requires its own governed design.
3. Checkout locks the product row and reads its persisted `business_id` from that locked row.
4. Checkout validates that the referenced business exists and is eligible for a new order under the applicable Store Hub verification and lifecycle policy.
5. Checkout writes the locked product's `business_id` directly to `order_items.business_id` in the same order transaction. The buyer, acting employee, `seller_id`, current membership, and client payload cannot override that binding.
6. A Store Hub product missing its required `business_id`, or referencing an ineligible/unresolvable business, fails checkout. It must not fall through to the legacy lookup as a repair path.

At the 2026-09-27 reconciliation baseline, the direct product-to-business field and write-time enforcement were target requirements only. The dated Stage 4 implementation update in §7 supersedes that repository-status statement for the current worktree; it does not change the contract or establish checkout behavior.

### 3.2 Legacy product path

Only a product explicitly classified `product_origin = 'LEGACY_SELLER'` may use the former Outcome B derivation. The locked row's server-stored `products.seller_id` must resolve to exactly one eligible `businesses.seller_account_id` candidate. `UNRESOLVED` rows do not enter this fallback, even when `business_id` is null. Zero or multiple candidates fail closed. No current membership, OWNER/Manager/Staff/Seller role, client field, profile, or later product-owner change is a substitute.

New Store Hub product writes require `business_id` and `product_origin = 'STORE_HUB_BUSINESS'`. A missing `business_id` alone never establishes legacy origin; only the explicit immutable `LEGACY_SELLER` classification permits that path.

### 3.3 Order snapshot and delivery consumption

- New order items persist the server-derived business ID in `order_items.business_id` inside the existing checkout transaction.
- The existing immutability requirement applies: an order item's business identity cannot be changed after insertion. The repository schema currently defines a trigger for this property; database/migration parity remains to be verified in the authorized verification phase.
- Historical order items with null `business_id` remain unresolved and delivery-blocked under this reconciliation. Current membership or current product ownership cannot prove or backfill them. Any exceptional evidence-backed historical migration would require a separate governed decision and is outside this scope.
- The delivery task creator consumes only persisted order-item business identity under the canonical order transaction/serialization boundary. It does not re-derive identity from membership or the current product row.
- The existing `UNIQUE(order_id, obligation_key)` task uniqueness, `standard_delivery` key, single-business policy, and fail-closed multi-business behavior remain unchanged.

## 4. Preserved closed decisions

This reconciliation changes no other Job 2.10/2.11 decision:

- one governed internal task-creation authority and no public task-creation API;
- Order State Service owns global order-state semantics; delivery-originated order transitions use the Application Transition Boundary;
- exactly four order-success writers (A/B/C existing and D future), with no fifth writer;
- the two authorization predicate classes remain separate;
- task/assignment/order lock order, reservation-first idempotency, ownership/version fencing, and the corrected StartDeliveryTask sequence remain unchanged;
- delivery does not own buyer QR, escrow/payment, or dispute authority;
- historical identity without proof remains unresolved and delivery-blocked;
- all five runtime gates remain CLOSED.

The frozen I-01–I-32 ledger is not edited, renumbered, or re-disposed. This is a scoped technical reconciliation of the business-identity derivation, not a new architecture authority or roadmap job.

## 5. Required implementation-plan coverage (future authorized implementation only)

Before Store Hub checkout or Delivery integration may use this design, the implementation plan must cover and verify:

1. additive `products.business_id` and `product_origin` persistence, server binding on Store Hub create, explicit classification of new legacy creates, unresolved initialization for historical products, and prevention of ungoverned reassignment;
2. checkout's product lock, Store Hub-vs-legacy path selection, business eligibility validation, and immutable `order_items.business_id` write within the existing transaction;
3. mixed legacy/Store Hub orders grouped by distinct persisted business IDs, with multi-business orders remaining fail-closed under the closed runtime policy;
4. transaction rollback tests for absent/ambiguous/ineligible business identity, with no order commit or stock decrement;
5. proof that `order_items.business_id` cannot be changed after insertion, and migration/schema parity in a disposable database;
6. task creation consuming the immutable order-item snapshot rather than mutable memberships or current product ownership; and
7. explicit historical-null behavior: no inferred backfill and no delivery task for unresolved identity.

This document supplies the technical reconciliation; it is not itself evidence that these implementation-plan items or runtime behaviors exist.

## 6. Advancement status

```text
Store Hub / legacy business-identity contract conflict -> RECONCILED IN DOCUMENTATION
Repository Store Hub product_origin and product business_id path -> PRESENT IN CURRENT WORKTREE; VERIFIED AGAINST LOCAL DISPOSABLE POSTGRESQL FOR STAGE 4 SCOPE
Checkout Store Hub identity branch -> NOT PRESENT
order_items.business_id column and immutability trigger -> PRESENT IN ROOT SCHEMA AND REPOSITORY MIGRATION; FULL CHECKOUT SNAPSHOT PARITY/BEHAVIOR NOT VERIFIED
Historical null identity -> UNRESOLVED / DELIVERY-BLOCKED
Independent verification of this reconciliation -> PERFORMED 2026-09-28; CORRECTIONS AND POST-CORRECTION EVIDENCE IN JOB_2.11_STORE_HUB_INDEPENDENT_VERIFICATION_REPORT.md
Implementation authorization -> UNCHANGED / NOT GRANTED BY THIS DOCUMENT
Runtime gates -> CLOSED
Frozen roadmap -> UNCHANGED
```

The Job 2.11 package was independently re-examined after this reconciliation was synchronized into its controlling supplement, technical specification, implementation plan, and correction record. Findings, corrections, repository checks, and the limited identity-scope result are recorded in `Job_2.11_Store_Hub_Independent_Verification_Report.md`. This scoped verification is not package-wide Job 2.11 completion and does not by itself authorize another implementation phase.

## 7. Stage 4 implementation status update (2026-09-28)

This dated update records later Stage 4 implementation evidence; it does not change the reconciled contract above or waive independent Job 2.11 verification.

- `scripts/migrations/20260928_store_hub_business_data_stage4.sql` and the corresponding root `schema.sql` section add `products.product_origin` and `products.business_id`. Existing products initialize as `UNRESOLVED`; the database requires a business ID for `STORE_HUB_BUSINESS`, enforces origin/business consistency, and prevents later origin/business changes.
- New Store Hub product writes derive business identity from the server-resolved relationship. New legacy writes explicitly record `LEGACY_SELLER`. Store Hub Seller product/resource reads use the business ID; unresolved historic records do not become Store Hub records by inference.
- The Stage 4 disposable PostgreSQL verification replayed the migration and tested product-origin constraints and selected business-scoped Seller reads. It also verified the separately planned business-owned payout workflow. Focused tests and lint passed locally.
- **Not implemented or verified at this update's original capture:** `BuyerService.createOrder` did not yet select Store Hub provenance or copy product `business_id` into `order_items.business_id`. The independent verification report now records the subsequent checkout work and its disposable-database verification. Hosted schema/deployment state was not examined. No historical product/order identity was guessed or backfilled.
- **Advancement boundary:** The reconciliation passed its scoped independent verification; the checkout implementation is a separately authorized follow-up. Delivery consumes only persisted order-item identity. Runtime gates remain CLOSED.

## 8. Current verification follow-up (2026-09-28)

The preceding sections retain their dated baseline and first-capture status; the following records the current worktree after the authorized follow-up:

- The narrow identity reconciliation **passed independent verification after correction**. This does not constitute package-wide Job 2.11 completion or alter the frozen I-01–I-32 ledger.
- Checkout now implements the Store Hub and explicit legacy provenance paths and persists validated business identity to immutable `order_items.business_id`. Disposable PostgreSQL positive and fail-closed tests passed, including no order creation or stock decrement for unresolved, ineligible, or ambiguous identities. See [`Job_2.11_Store_Hub_Independent_Verification_Report.md`](Job_2.11_Store_Hub_Independent_Verification_Report.md) follow-up addendum.
- The complete Stage 4 local HTTP authorization matrix and Finance assignment checks passed. Hosted database/deployment status remains unknown.
- Stage 4 is still **BLOCKED**, not by this identity reconciliation, but by the separate F4-06 financial-recipient mismatch: Store Hub order items retain the acting employee in `seller_id`, and current escrow accounting/release uses that column instead of `business_id`. No settlement/payout ownership behavior is inferred or changed here. Resolve that contract before Stage 4 closure; keep runtime gates CLOSED and the roadmap unchanged.
