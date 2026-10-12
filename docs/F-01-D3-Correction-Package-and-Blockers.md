# TrustNest F-01 — Decision 3 Correction Package and Remaining Blockers

**Repository:** `CreatorXY1/trust-nest`  
**Baseline reviewed:** committed `main` source read through GitHub read-only access on 2026-10-10  
**Write boundary:** no GitHub file was changed; no commit, push, merge, deployment, hosted-data access, or runtime test was performed.  
**Result:** proposed source/document changes prepared; F-01 is **not PASS** and remains **OPEN**.

## Proposed change packages

Apply the following patches to a local working copy in this order:

1. `F-01-D3-Authorization-and-Status-Consistency.patch`
2. `F-01-D3-QR-Release-Separation.patch`

The second patch intentionally builds on the first patch's changed test context. These patches were checked for unified-diff syntax with `git apply --numstat`; they were **not** checked against a local checkout and were **not** run through the test suite.

Use `F-01-D3-Document-Corrections.md` for the four Decision 3 status-consistency edits to `docs/F-01_AUTHORIZATION_LIFECYCLE_AND_CONTAINMENT_DECISION_RECORD.md`. Keep the overall policy-package decision date `PENDING`; do not rewrite historical changelog entries.

## Changes in the source patches

| File | Problem observed | Proposed correction | Residual boundary |
|---|---|---|---|
| `backend/src/services/OrderService.cjs` | The generic admin status service accepts `HANDOVER_VERIFIED`, `COMPLETED`, `DISPUTED`, and `REFUNDED`; these targets can initiate release, freeze, or refund side effects. Non-`DELIVERED` updates read the order without a row lock. | Deny those four targets at the service layer with HTTP 403 before opening a transaction. Acquire an order row lock before other generic operational status updates. | This does not define the pending source-state matrix or actor/evidence/audit requirements for every allowed operational status. |
| `backend/src/services/BuyerService.cjs` | Buyer QR handover verification also calls escrow release for non-COD orders, making handover itself a release trigger. | QR verification records `HANDOVER_VERIFIED` and consumes the buyer-bound token; it does not release escrow. Funds remain held for explicit receipt confirmation or the governed scheduled-release path. | This changes payout timing after QR handover and requires workflow/regression verification before release. |
| `backend/src/services/EscrowService.cjs` | `releaseOrderEscrow()` changes `orders.status` to `COMPLETED` after releasing all escrow, regardless of the caller's lifecycle result. | Make this helper financial-only. The authorized lifecycle workflow must update the order status explicitly. | The dedicated manual Finance release path still lacks the approved detailed eligibility predicate and scope controls. |
| `backend/src/services/__tests__/DeliveryLegacyCorrection.test.cjs` | No regression guard proves generic status requests cannot reach sensitive financial helpers. | Add denial tests for all four restricted targets and a control test for a permitted ordinary operational target. | Tests have not been executed. |
| `src/test/financial/financialSystemVerification.test.js` | The QR test expects an order to be `COMPLETED` while the API returns `HANDOVER_VERIFIED`; it expects immediate release from QR; auto-release tests do not assert that order status remains unchanged. | Assert QR handover leaves escrow held and status `HANDOVER_VERIFIED`; exercise explicit receipt confirmation as a separate completion/release step; assert scheduled release changes financial state without changing order status. | Tests have not been executed against the actual repository/runtime. |
| `TECHNICAL_ARCHITECTURE.md`, `PROJECT_OVERVIEW.md`, `docs/08-state-diagrams.puml` | Documentation describes financial release as an automatic order-completion transition and describes `SELLER_WINS` as `COMPLETED`, while current dispute code sets it to `DELIVERED`. | Align the affected descriptions/diagram with separate order and financial states, buyer receipt confirmation, COD completion without escrow assumptions, and the current dispute-resolution writer. Correct the diagram so seller-wins dispute resolution returns frozen escrow to HELD rather than incorrectly labeling it as already RELEASED. | These are documentation changes in the patch, not evidence of deployed behavior. |
| `docs/F-01_AUTHORIZATION_LIFECYCLE_AND_CONTAINMENT_DECISION_RECORD.md` | Missing Decision 3 approval date in Document Control; stale §8 Level 2 wording; stale Decision 3 status in §16.1; incomplete approval cross-reference in §16.5. | Apply the four precise text replacements in the accompanying correction guide. | Do not set the package date, Decisions 4–5, Decision 6 containment, Decision 7 evidence scope, Decision 8 implementation authorization, or F-01 closure to approved/PASS. |

## Remaining blockers identified from current source

### B1 — Manual Finance escrow release does not enforce an approved eligibility policy

`backend/src/services/EscrowService.cjs::releaseOrderEscrowFromAdmin()` loads an order and can call `releaseOrderEscrow(..., 'ADMIN_OVERRIDE', ...)` without verifying a source-order-state allowlist, buyer/handover/completion evidence, an applicable dispute-resolution authorization, or an order/business/amount scope. `sellerId` is optional, so the no-seller-ID path processes every seller returned for the order. The route does have an `escrow.release` permission, but route permission alone does not prove an order is eligible for release.

The exact allowed source states, evidence, actor, amount scope, and business scope remain pending under Decision 3 §5.3 and the F-08 multi-business dependency. The code patch deliberately does **not** invent those details. Until the owner records them, manual release eligibility remains an F-01 blocker.

### B2 — Financial service methods trust their caller to establish authority

Transaction-taking methods such as `releaseOrderEscrow`, `releaseEscrowPayment`, freeze/refund helpers, and unfreeze are shared by buyer workflows, the scheduled job, admin Finance routes, and dispute workflows. The service methods do not receive a typed/verified internal-caller capability; their `releaseMethod` value is an operation label, not proof of authorization. The internal-caller authority mechanism and audit/retention details remain pending in §8. A caller inventory and service-level authorization contract are required before declaring the financial boundary closed.

### B3 — Multi-business financial scope remains unresolved

`releaseOrderEscrow()` loops through all order sellers. The admin path can release all seller payments when `sellerId` is omitted. F-08 multi-business dispute/financial scope remains a dependency, so the appropriate release unit (order, seller, business, and amount) is not approved for every path. Do not infer single-business orders from `order_items.seller_id` or assume every order has one unambiguous business.

### B4 — Dispute and refund transitions are separate unresolved writers

`backend/src/services/DisputeService.cjs::resolveDispute()` directly changes order status and applies refund/unfreeze/release actions. In the current source, `PARTIAL_SETTLEMENT` can set the order to `COMPLETED` while escrow remains `PARTIALLY_REFUNDED`; `SELLER_WINS` sets the order to `DELIVERED`. These writers need to be reviewed against Decisions 4–5 before changing them. The generic admin route guard does not close these separate paths.

### B5 — Idempotency, reconciliation, audit attribution, and transaction boundaries are incomplete as a verified F-01 claim

The existing escrow helpers lock payment and wallet rows and create settlement/ledger/audit rows, but that alone does not prove the whole lifecycle is concurrency-safe or reconciled. The scheduled job supplies `performedBy: null`; deployed system-actor identity, request/retry semantics, audit completeness/retention, and recovery procedures are unknown or pending. The patch does not claim those controls are complete.

### B6 — F-01 governance and runtime gates remain open/closed as recorded

The committed F-01 record says Decision 3's high-level policy direction is conditionally approved, §5.3 details remain pending, Decisions 4–5 remain pending, containment is `PENDING / UNDETERMINED`, runtime evidence and testing are not authorized absent separate scoped approval, implementation authorization is `NOT AUTHORIZED`, and closure is `OPEN`. This chat request authorizes preparation of local-ready text/patches, but these edits do not rewrite the recorded gate statuses or authorize a production deployment.

## Required local verification after an authorized application

1. Run the Node unit file `backend/src/services/__tests__/DeliveryLegacyCorrection.test.cjs`.
2. Run the targeted Vitest file `src/test/financial/financialSystemVerification.test.js`.
3. Run the relevant PostgreSQL integration suite in its approved non-production environment, including buyer receipt after QR, replay/idempotency, scheduled release, multi-seller isolation, and concurrent release attempts.
4. Add route-level negative tests showing that a caller with the ordinary `orders.update_status` permission receives 403 for each restricted target and that the request creates no status, tracking, escrow, ledger, settlement, or audit mutation.
5. Complete the Decision 3 §5.3 source-state/evidence/actor/scope/retry rules and F-08 dependency, then close B1–B5 with evidence. Production checks/data access require their own recorded authorization.

**Current disposition:** `PATCH PREPARED — NOT APPLIED — TESTS NOT RUN — F-01 OPEN`.
