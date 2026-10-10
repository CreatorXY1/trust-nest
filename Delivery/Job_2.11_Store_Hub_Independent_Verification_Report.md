# Job 2.11 Store Hub Identity Independent Verification

**Date:** 2026-09-28 (Asia/Manila)  
**Scope result:** **PASS — reconciled Store Hub/legacy identity contract**  
**Scope limit:** This is an independent verification of the narrow Store Hub business-identity reconciliation and its consistency with the controlling Job 2.11 design. It is not a new package-wide Job 2.11 completion result, does not supersede the frozen I-01–I-32 ledger, and does not open any runtime gate.

## Executive verdict

The reconciled identity contract is now coherent with the preserved Outcome B safeguards and the repository's Stage 4 product-provenance implementation. Store Hub products use a server-bound `products.business_id`; only an explicit `product_origin = 'LEGACY_SELLER'` classification may use the existing exact-one seller-account fallback. Historical products and orders whose ownership cannot be proved remain unresolved. The source of identity is server-side, the order-item snapshot remains immutable, and membership history is not ownership evidence.

The independent review found one material wording gap: previous reconciliation/correction text could be read to allow any product with a null `business_id` to enter the legacy fallback, including an `UNRESOLVED` row. That would weaken fail-closed historical treatment. The controlling reconciliation, final specification, implementation plan, and correction report have been aligned to require the explicit legacy origin marker. Post-correction review passed.

This PASS authorizes proceeding to the separately requested checkout implementation within the current Stage 4 scope. It does not assert that checkout or delivery consumption was already implemented. Runtime gates remain CLOSED.

## Evidence examined

- Controlling Job 2.10 Seller Employee / Delivery Worker amendment.
- Job 2.11 Delivery Worker architecture supplement.
- Job 2.11 Final Reconciled Specification and Implementation Plan.
- Job 2.11 post-re-examination correction report and frozen I-01–I-32 issue ledger.
- `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` and Store Hub Stage 4 implementation plan/report.
- Repository checkout path: `BuyerService.createOrder()`, `BuyerRepository.findActiveProductsForOrder()`, seller/business identity repository methods, and `createOrderItem()`.
- Stage 4 migration and root schema product-origin constraints and immutable `order_items.business_id` binding.
- Local disposable PostgreSQL Stage 4 verification of migration replay, unresolved default, Store Hub business binding requirements, origin immutability, and business-scoped Seller reads.

No hosted Render/Neon schema or data was accessed. No product or order historical ownership was guessed or backfilled.

## Independent finding matrix

| Finding | Area | Expected contract | Initial observed condition | Correction and re-check | Final classification |
|---|---|---|---|---|---|
| SV-01 | Legacy identity fallback | Legacy fallback is permitted only for a product with explicit legacy provenance and exactly one eligible `seller_id → businesses.seller_account_id` mapping. | Reconciliation §3.2 and its dependent correction wording allowed the fallback based on missing `business_id`; this did not distinguish `UNRESOLVED` historical rows. | Reconciliation §3.2/§5, Final Specification business-identity statements, and the implementation-plan checkout steps now require `product_origin = 'LEGACY_SELLER'`. `UNRESOLVED` never falls through. The database migration enforces the origin vocabulary and origin/business consistency. Re-read after correction found no conflicting active identity rule. | **PASS after correction** |
| SV-02 | Store Hub identity source | Store Hub business identity comes from the locked product row, whose business ID was assigned from server-resolved Store Hub context. | The Stage 4 migration and Seller write path provide `product_origin`/`business_id`; the pre-checkout repository still used only the legacy seller-account path. | Active documents distinguish product-provenance implementation from checkout implementation. Checkout is recorded as a remaining implementation task, not claimed present. | **PASS — design contract; checkout was a known implementation gap at this verification point** |
| SV-03 | Immutable order snapshot | Checkout persists the validated server-derived business ID to `order_items.business_id` in the order transaction; post-insert identity changes fail. | Root schema and delivery-foundation migration define the nullable immutable snapshot. Pre-checkout service populated it only through legacy derivation. | The contract keeps the existing immutable snapshot and specifies Store Hub and explicit-legacy branches. Checkout implementation and database tests are sequenced after this independent design verification. | **PASS — design contract; implementation verification pending** |
| SV-04 | Historical identity | Missing or ambiguous historical product/order ownership remains unresolved; current membership, profile, or role is not proof. | Stage 4 migration defaults pre-existing products to `UNRESOLVED`; order-item null remains nullable for unresolved historical orders. | No backfill was introduced. The identity rule and negative case are explicit in controlling documents and the PostgreSQL verifier. | **PASS** |
| SV-05 | Closed decisions and scope | Preserve Outcome B, the four-writer model, immutable identity, Job 2.11 task rules, frozen roadmap, and CLOSED runtime gates. | Reconciliation extends only the source for new Store Hub product identity. | Cross-checked controlling amendment/supplement and final specification. No fifth writer, task authority, order-state authority, roadmap, gate, or historical ledger disposition changed. | **PASS** |

## Repository consistency and limits

At the point of this independent review, product provenance and business-scoped Seller data were present and locally verified. Checkout had not yet selected on `product_origin` or snapshotted a Store Hub product's `business_id`; this was not treated as a PASS. The present task explicitly authorizes completing that remaining checkout implementation after the design verification.

The review proves the active design can be implemented without weakening closed decisions. It does not prove hosted schema parity, historical data provenance, deployment status, or a delivery runtime gate. Those remain UNKNOWN or gated and are not converted to PASS.

## Advancement

The scoped Job 2.11 identity reconciliation **PASSED independent verification after correction**. Proceed with the separately authorized checkout/order-item snapshot implementation and remaining Stage 4 authorization matrix. Keep all runtime gates CLOSED and do not start Stage 5 until Stage 4 is fully re-verified and passes.

## 2026-09-28 follow-up verification addendum

The later Stage 4 checkout work was independently checked against the reconciled contract. Current `BuyerService.createOrder()` locks product rows, requires explicit Store Hub or legacy origin, locks and validates corresponding business rows, snapshots the server-validated `business_id` into each order item, and relies on the immutable order-item identity trigger. The local disposable PostgreSQL verifier passed positive Store Hub/legacy cases and negative unresolved, ineligible, ambiguous, no-order/no-stock-decrement cases. The registered-route HTTP matrix also passed the Stage 4 role boundaries and actual Finance-assignment checks.

This follow-up verifies checkout implementation against the narrow identity contract; it does **not** convert the original scoped Job 2.11 result into package-wide Job 2.11 completion. It uncovered a separate Stage 4 financial-integration blocker: legacy escrow settlement still groups by `order_items.seller_id`, which Store Hub checkout currently sets to the acting employee, and does not use the new `order_items.business_id`. See F4-06 in the current [Stage 4 Verification Report](Store_Hub_Stage_4_Verification_Report.md). No escrow or provider behavior was changed, no hosted environment was examined, and runtime gates remain CLOSED.
