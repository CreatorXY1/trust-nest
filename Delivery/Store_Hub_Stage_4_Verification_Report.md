# Store Hub Stage 4 Verification Report

**Date:** 2026-09-28 (Asia/Manila); superseding implementation verification dated 2026-09-29  
**Historical result:** **BLOCKED — superseded by the final implementation verification below**  
**Plan:** [Store Hub and Delivery Workforce — Revised Technical Implementation Plan](Store_Hub_Revised_Technical_Implementation_Plan.md)

## Executive result

The scoped Job 2.11 Store Hub identity reconciliation passed independent verification after correction. The checkout implementation now locks product and business identity rows, resolves Store Hub products only from persisted `products.business_id`, permits legacy derivation only for explicitly `LEGACY_SELLER` products, and writes the verified result to immutable `order_items.business_id`. Unresolved, ambiguous, or ineligible cases fail before order creation or stock decrement. The broader Stage 4 HTTP authorization matrix and local PostgreSQL checks also pass.

Stage 4 nevertheless remains **BLOCKED** by a material checkout-to-escrow ownership mismatch. Store Hub product creation stores the acting Seller employee in `products.seller_id`; checkout preserves that value in `order_items.seller_id`; current escrow aggregation, payment-held accounting, and settlement/release use `order_items.seller_id` as the seller wallet key. Thus a card-paid Store Hub order is currently attributed to an individual employee wallet, while the Stage 4 payout destination and business identity are keyed by `business_id`. The current implementation does not map, reconcile, or reject that case. This is not fixed by the order-item business snapshot and requires an explicit financial ownership/settlement contract before Stage 4 can close.

No escrow authority, provider transfer behavior, or Store Hub settlement model was changed in this verification. Stage 5 has not started; the frozen roadmap is unchanged and all runtime gates remain CLOSED.

## Evidence examined

- Active Store Hub plan and Job 2.11 business-identity reconciliation and independent verification report.
- Checkout `BuyerService.createOrder()`, product/business row locks, immutable order-item snapshot repository method, and Stage 4 database migration/schema constraints.
- Store Hub product creation and actor attribution in `SellerController`, `SellerService`, and `SellerRepository`.
- Escrow flow in `BuyerService` and `EscrowService`; escrow seller aggregation in `EscrowRepository.getOrderSellers()`; Admin release controller/service paths.
- Store Hub, Seller, Delivery, Buyer, legacy escrow, and Admin route registration and authorization middleware.
- Disposable PostgreSQL verifier and direct HTTP authorization matrix, including actual Admin Finance team/module/permission assignments.

Local evidence:

- `npm run verify:store-hub:postgres` passed against the local disposable `trustnest_test` database. It replayed Stage 1–4 migrations; verified checkout snapshots for eligible Store Hub and legacy products; verified immutable order-item identity; and proved unresolved, ineligible, and ambiguous identities roll back without order creation or stock decrement.
- The same run passed registered-route HTTP authorization for Store Hub Seller/Manager payout roles, Seller-only payout requests, Manager-only payout administration, Delivery Worker execution, Seller delivery management, Buyer isolation, legacy-only Seller escrow, and Admin Finance assignment-backed routes. Wrong-team, unassigned, Store Hub, unrelated, and cross-business actors were denied as expected.
- Focused frontend checkout/authorization tests: **39 passed, 0 failed**. Focused backend Node tests: **18 passed, 0 failed**.
- ESLint on changed backend/verifier files passed. `git diff --check` is recorded below after final documentation reconciliation.
- The retired `POST /api/seller/activate` consistently returns `410` for all identities; the endpoint does not activate or mutate a Seller account.

No hosted Render/Neon schema, migration, data, or provider behavior was examined. Local PASS evidence is not hosted evidence.

## Findings

| ID | Area | Expected contract | Observed condition and evidence | Classification | Required action |
|---|---|---|---|---|---|
| F4-01 | Wallet and escrow access | Store Hub actors must not gain legacy Seller escrow authority or see escrow-held balances through Store Hub wallet projections. | Store Hub wallet response omits escrow-held/refunded balances; legacy Seller escrow routes require legacy-only access. HTTP route matrix denies Store Hub Seller/Manager/Worker access to legacy escrow. | **PASS** for access boundary | Preserve the boundary. |
| F4-02 | Business-owned payout workflow | Payout history/destinations are business-scoped; Seller requests a change; Manager submits a destination; assigned Admin Finance reviews; values are encrypted and masked. | Disposable PostgreSQL and HTTP verification passed encryption, last-four masking, versioned review, audit, tenant isolation, role separation, and actual Finance assignment enforcement. | **PASS** locally | Hosted migration/provider behavior remains unverified. |
| F4-03 | Product-origin proof and Seller business scope | Store Hub products carry immutable server-bound business identity; legacy fallback is explicit; historical unknown remains unresolved. | Migration defaults historical rows to `UNRESOLVED`, enforces origin/business consistency and immutability; new Store Hub writes use server context; scoped Seller reads are business-filtered. | **PASS** locally | No historical guessing/backfill. |
| F4-04 | Checkout/order-item identity | Lock product and business identity; snapshot validated business ID into immutable `order_items.business_id`; fail closed before order/stock mutation for unresolved or ineligible identity. | Checkout and disposable PostgreSQL tests now prove Store Hub and eligible legacy snapshots, immutable snapshot enforcement, mixed-path behavior, and rollback/no-stock-decrement negative cases. Scoped Job 2.11 reconciliation passed independent verification first. | **PASS** locally | None within this identity contract. |
| F4-05 | Route authorization matrix | Enforce Manager, Seller, Delivery Worker, Buyer, legacy Seller, Admin Finance, unrelated, and cross-business boundaries server-side. | Live HTTP requests through registered production route modules and authorization middleware passed the documented role matrix. Actual Admin Finance assignment and wrong-team/unassigned negative cases were exercised. | **PASS** locally | Hosted route/configuration behavior remains unverified. |
| F4-06 | Checkout-to-escrow recipient ownership | A Store Hub business order must not make an employee the financial seller/settlement recipient unless an approved contract explicitly assigns that ownership. | Store Hub product writes set `products.seller_id` to the acting employee. Checkout copies it into `order_items.seller_id`. Escrow groups by that column and keys held funds/wallets/releases by its value. The new `order_items.business_id` snapshot is not consumed by escrow. Business payout destinations are separately keyed by `business_id`; no bridge or fail-closed restriction is present. | **BLOCKED** | Define and approve the Store Hub financial recipient contract, then implement and verify the authorized minimal reconciliation. Do not change escrow or provider behavior by assumption. |

## Re-Examination #2 and Job 2.11 scope

The independent report, [Job 2.11 Store Hub Identity Independent Verification](Job_2.11_Store_Hub_Independent_Verification_Report.md), passes the narrow product-to-business identity design reconciliation after correction. Its scope is explicitly not a package-wide Job 2.11 completion result. This Stage 4 rerun does not change the frozen I-01–I-32 ledger, the roadmap, or any Delivery runtime gate.

## Remaining unknowns

- Hosted Render/Neon migration parity and application release behavior were not inspected.
- External payout/provider behavior was not exercised or enabled.
- No claim is made that local repository verification proves hosted deployment state.

## Historical advancement decision — superseded

This was the result under the earlier interpretation of F4-06. The user-supplied Stage 4 final contract explicitly preserves Seller-keyed escrow and says departure must not move held proceeds; therefore F4-06 was not a valid blocker. See [Stage 4 Final Implementation Report](Store_Hub_Stage_4_Final_Implementation_Report.md) for the controlling post-implementation verification and current advancement decision.
