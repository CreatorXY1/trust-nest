# Phase 0B Financial System Verification Report

> Date: 2026-07-24
> Scope: Escrow, wallets, releases, refunds, disputes, financial audit trail, and auto-release job
> Final Assessment: VERIFIED WITH RISKS

> Update: On 2026-08-04, Priority 1 financial correctness fixes resolved the four risks documented in this report. The focused financial suite now passes 24/24 tests, covering partial-refund remainder release, targeted admin force-release, dispute-open freeze ledger/audit, seller-wins unfreeze, and auto-release after partial refund or seller win.

## 1. Coverage Report

### Existing Coverage Before Phase 0B

- Existing Vitest coverage lived under `src/test/unit`, `src/test/integration`, and `src/test/properties`.
- No dedicated automated financial tests existed for `EscrowService`, `seller_wallets`, `escrow_payments`, `escrow_ledger`, `settlement_releases`, refunds, freezes, dispute financial side effects, or `releaseEscrowFundsJob`.
- Existing integration tests used direct test setup/teardown patterns, precomputed password hashes, and limited PostgreSQL pool sizes where database-backed tests existed.
- No financial fixture factory, transaction rollback harness, or job-safe escrow test double existed.

### New Coverage Added

Added:

- `src/test/financial/financialTestHarness.cjs`
- `src/test/financial/financialSystemVerification.test.js`
- `@vitest/coverage-v8` as the Vitest coverage provider so `vitest --coverage` / `npm run test:coverage` can execute.

The new suite contains 21 financial verification tests:

- 17 passing verification tests
- 4 expected-failing risk tests that document current design/implementation defects without changing business logic

Covered behaviors:

- Payment hold creation
- Seller wallet held/available/released/refunded balance changes
- Escrow payment state transitions
- Ledger and audit entries for hold, release, refund, and freeze operations
- Buyer receipt confirmation release path
- QR handover release path
- Admin override release path
- Auto-release job idempotency
- Full refunds
- Partial refunds
- Invalid refund rejection
- Duplicate refund retry protection
- Freeze behavior and release restriction
- Dispute opening freeze behavior
- Buyer-wins dispute refund resolution
- Partial settlement dispute resolution
- Appeal lifecycle
- Concurrent duplicate release prevention
- Concurrent duplicate refund prevention
- Traceability timestamps and actor attribution

## 2. Implemented Test Infrastructure

The Phase 0B harness provides:

- Isolated in-memory financial fixtures with no dependency on production data.
- Deterministic IDs for repeatable assertions.
- Transaction-safe rollback snapshots.
- A serialized transaction lock to model row-lock-style financial mutation safety.
- In-memory escrow, dispute, and buyer repositories that exercise the real services rather than duplicating service behavior in tests.
- A fake database client for `releaseEscrowFundsJob()` selection and transaction flow.
- Helpers for orders, wallets, payments, ledger, audit, disputes, settlements, refunds, and freezes.
- Vitest V8 coverage support through `@vitest/coverage-v8`.

This is intentionally a service-level verification layer. It does not replace future isolated PostgreSQL integration tests, but it gives TrustNest repeatable financial regression checks without touching production or shared external data.

## 3. Verification Results

Command:

```powershell
npx vitest run src/test/financial/financialSystemVerification.test.js
```

Result:

```text
Test Files  1 passed (1)
Tests       17 passed | 4 expected fail (21)
```

Coverage command:

```powershell
npx vitest run src/test/financial/financialSystemVerification.test.js --coverage
```

Focused coverage result:

```text
Test Files  1 passed (1)
Tests       17 passed | 4 expected fail (21)

Statements   : 37.84% (235/621)
Branches     : 25.46% (82/322)
Functions    : 22.77% (23/101)
Lines        : 40.24% (231/574)

backend/jobs/escrowRelease.cjs: 88.23% statements, 100% branches, 100% functions, 88.23% lines
backend/src/services/EscrowService.cjs: 45.31% statements, 35.93% branches, 20.51% functions, 48.06% lines
backend/src/services/DisputeService.cjs: 43.26% statements, 27.77% branches, 43.75% functions, 43.26% lines
backend/src/services/BuyerService.cjs: 19.47% statements, 7.31% branches, 13.88% functions, 22.28% lines
```

Repository-wide `npm test` context:

```text
Test Files  2 failed | 15 passed (17)
Tests       15 failed | 158 passed | 4 expected fail (177)
```

The failing suites were the pre-existing live integration tests `src/test/integration/avatarUrls.test.js` and `src/test/integration/sellerBusinessDisplayName.test.js`. Their failures were not caused by the Phase 0B financial suite: they attempted to call `localhost:4000` while no API server was running, and `avatarUrls.test.js` also hit an existing teardown foreign-key cleanup violation on `products` referenced by `order_items`.

## 4. Verified Behaviors

Verified:

- `recordPaymentHeld()` creates one escrow payment per seller, updates held balance, writes `PAYMENT_HELD` ledger, and writes `PAYMENT_HELD` audit.
- Repeated hold recording for the same `(order, seller)` is idempotent.
- Buyer receipt confirmation releases funds once, moves held funds to available/released, creates a `MANUAL` settlement, and does not double-pay on retry.
- QR handover verification releases funds transactionally and clears the QR cache key.
- Admin all-seller override release can release frozen escrow.
- The auto-release job releases eligible delivered escrow once and is safe across repeated execution.
- Partial and full refunds update wallet balances, payment state, refund records, ledger entries, and audit rows.
- Invalid refund attempts rollback without corrupting balances.
- Frozen escrow blocks non-admin release.
- Dispute creation opens a dispute, changes the order to `DISPUTED`, creates a freeze record, and sets escrow payment state to `FROZEN`.
- Buyer-wins dispute resolution performs a full refund.
- Partial settlement dispute resolution performs a partial refund.
- Appeals can be submitted after resolution and closed by admin review.
- Concurrent duplicate release attempts produce one settlement and one release ledger entry.
- Concurrent duplicate partial refund attempts produce one completed refund and preserve balances.
- Ledger/audit records include timestamps, actor attribution, IP, user agent, and metadata for verified service-owned financial actions.

## 5. Failed Validations / Risk Findings

### Risk 1: Partial Refund Remainder Cannot Be Released

Expected behavior:

- After a partial refund, the remaining held balance should be releasable to the seller.

Observed behavior:

- `releaseEscrowPayment()` defaults to `payment.amount`, not `payment.amount - payment.refunded_amount`.
- After a partial refund, wallet `held_balance` is lower than original `payment.amount`, so release can fail with insufficient held balance.

Impact:

- A partially refunded order may not settle its remaining seller funds through the normal release path.

### Risk 2: Admin Single-Seller Override Release Uses Invalid Amount

Expected behavior:

- `releaseOrderEscrowFromAdmin({ sellerId })` should release the targeted seller's held escrow.

Observed behavior:

- The targeted branch calls `releaseEscrowPayment(..., amount = 0, 'ADMIN_OVERRIDE', ...)`.
- `0` is treated as invalid rather than defaulting to full held/payment amount.

Impact:

- The admin escrow force-release endpoint can fail when targeting a specific seller, even though all-seller admin override succeeds.

### Risk 3: Buyer-Initiated Dispute Freeze Bypasses Financial Ledger/Audit

Expected behavior:

- Every escrow-affecting action should generate ledger and audit records.

Observed behavior:

- `DisputeService.createDispute()` inserts `escrow_freezes` and updates `escrow_payments.financial_state` through `DisputeRepository` directly.
- It does not call `EscrowService.freezeEscrowPayment()`, so no `escrow_ledger` or `audit_trail` row is produced for the freeze.

Impact:

- Dispute-open freeze actions are not fully traceable in the financial audit trail.

### Risk 4: Seller-Wins Dispute Does Not Unfreeze Escrow Payment State

Expected behavior:

- A seller-wins resolution should lift the freeze and return escrow to a releasable state.

Observed behavior:

- `resolveDispute(SELLER_WINS)` marks the freeze row as `RESOLVED` and moves the order to `DELIVERED`.
- The related `escrow_payments.financial_state` remains `FROZEN`.

Impact:

- Standard/manual/auto release paths remain blocked after seller-wins resolution unless an admin override is used.

### Risk 5: QR Verification Response and Persisted Status Diverge

Expected behavior:

- QR verification documentation describes transition to `HANDOVER_VERIFIED`.

Observed behavior:

- `BuyerService.verifyQr()` returns `HANDOVER_VERIFIED`, but `releaseOrderEscrow()` may mark the order `COMPLETED` in the same transaction once all escrow payments are released.

Impact:

- API response and persisted order state can differ immediately after QR verification.

## 6. Remaining Gaps

- No isolated PostgreSQL integration suite yet verifies real partial unique indexes, numeric constraints, `FOR UPDATE` locking, or trigger-generated timestamps.
- No HTTP route-level financial tests yet verify RBAC, request validation, and response contracts for `/api/admin/escrow/*`, `/api/seller/escrow*`, and buyer escrow endpoints.
- No real Stripe webhook integration test is included in Phase 0B Milestone 1.
- The repo-wide Vitest command still depends on external API-server/database state for older live integration suites; the new financial suite is isolated and repeatable, but the broader test command is not yet hermetic.
- Expected-failing tests remain as risk markers until the above design defects are addressed in a future authorized implementation phase.

## 7. Final Assessment

VERIFIED WITH RISKS

The service-owned escrow and wallet architecture is validated by repeatable automated tests for the core financial paths. The four expected-failing checks documented in the original July 24, 2026 assessment were resolved by the August 4, 2026 Priority 1 financial correctness fixes and now pass as normal regression coverage.
