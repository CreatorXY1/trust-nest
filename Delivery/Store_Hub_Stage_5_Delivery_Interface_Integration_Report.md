# Store Hub Stage 5 — Delivery Interface Integration

**Date:** 2026-09-29 (Asia/Manila)  
**Result:** **PASS — Stage 5 implementation and local verification**  
**Scope:** Seller assignment worker projection and Delivery Worker decline reason/contact integration. Runtime gates remain CLOSED.

## Executive verdict

Stage 5 is implemented in the current checkout and passed its focused local verification. Seller task assignment now reads eligible Delivery Workers through a dedicated same-business API rather than calling the Owner/Manager capability-management list. A Delivery Worker decline stores the required reason with a server-sourced snapshot of the worker's phone on the active business membership. The Worker sees which phone will be shared; the same-business Seller sees the decline reason and phone in assignment history.

No delivery task is created by the Seller interface, no worker can self-assign, and no execution authority was added. Assignment eligibility continues to require an active same-business Delivery Worker membership, active Delivery Actor capability, verified active business, and live matching user identity. The Seller projection exposes a worker's name and ID only; it does not expose contact details.

## Changes

- Added `GET /api/seller/delivery/eligible-workers`, authorized through the Seller business route and scoped by server-resolved Business ID. The query uses the same eligibility conditions as assignment creation and returns only user ID and display name.
- Changed Seller Delivery Workspace to use the eligible-worker projection for assignment and reassignment choices. It no longer calls the Owner/Manager capability-management endpoint.
- Added the `decline_contact_phone` assignment snapshot and a database constraint allowing it only for a `DECLINED` assignment with a bounded phone value.
- On decline, the service resolves the phone from the authenticated worker's active `delivery_worker_memberships` row. The request cannot provide or override contact data. Missing contact blocks decline.
- The Worker UI displays the membership phone on file before decline submission. Seller assignment history displays decline reason and phone only for declined assignments.
- Contact phone is excluded from operational audit data and is not returned in worker task projections for other workers.
- Added the idempotent migration `scripts/migrations/20260929_delivery_decline_contact_stage5.sql`, mirrored the schema in `schema.sql`, and wired the migration into server startup.

The phone is the **business-recorded membership contact**. The current membership model does not establish independent phone verification; this report makes no such claim.

## Verification

- `node --test backend/src/services/__tests__/DeliveryDeclineContactStage5.test.cjs` — **4 passed, 0 failed**. Covers server-sourced contact snapshot, ignoring client contact, fail-closed behavior without contact, Seller-only declined contact projection, and same-business eligible-worker projection without contact leakage.
- `npm run verify:store-hub:postgres` — **PASS** on the disposable local `trustnest_test` database. Replayed the Stage 5 migration twice; confirmed the new column and constraint; exercised the PostgreSQL assignment update that persists decline reason and membership phone together; verified no cross-business contact lookup; and checked the Seller eligible-worker query and route authorization.
- The registered HTTP route rejects a decline payload containing `contactPhone` with `422 VALIDATION_FAILED`.
- Changed-file ESLint — **PASS**.
- `npm run build` — **PASS**. Vite reports the existing bundle-size warning; it did not fail the build.
- `git diff --check` — **PASS** for tracked changed files.
- Existing Job 2.14 and Job 2.15 verification reports remain the evidence for assignment lifecycle/reassignment, retry, attempt idempotency, evidence, lock ordering, and closed-gate behavior. Those suites were not rerun as part of this focused Stage 5 change.

## Security and runtime boundaries

- The Seller endpoint filters by the server-resolved Business and active Worker membership/capability. Client-supplied Business IDs are not accepted as scope.
- Seller assignment authority and Delivery Worker execution authority remain separate. No route grants execution based on the Seller's task-management access.
- The contact number is visible to the worker and to the same-business Seller on a declined assignment only. It is not sent to buyers, other businesses, or broad audit/log output.
- All five Delivery runtime gates remain `CLOSED`. No gate was opened or implemented by this stage.
- With `CAPABILITY_MANAGEMENT` closed, new capability grants remain unavailable. A business without an already-active eligible Worker capability will see no assignable Worker until that separately governed gate is authorized and verified. This is the expected fail-closed state, not proof that the production gate passed.
- Hosted Render/Neon migration state and existing product inventory remain `UNKNOWN`; no hosted database was accessed or changed. Hosted migration parity and product reconciliation remain Stage 6 rollout checks.

## Advancement

**Stage 5 PASSED at the local repository and disposable PostgreSQL boundary.** The next planned phase is **Stage 6 — Rollout and legacy retirement**. Its production migration runbook, backup, monitoring, recovery, rollback, and audit approvals remain required; this report does not claim production readiness or open any runtime gate.

## 2026-10-16 policy follow-up — Store Hub worker eligibility

The user approved the policy that an active Store Hub `DELIVERY_WORKER` relationship establishes assignment eligibility and that `CAPABILITY_MANAGEMENT` remains CLOSED for legacy capability mutations. Accordingly, the historical Stage 5 capability prerequisite is superseded for Store Hub workers: active same-business worker membership, `users.role = 'store_hub'`, live matching identity, and active/verified business govern eligibility, assignment target checks, offer acceptance, and worker execution. Legacy Seller identities remain denied. Legacy capability management remains separately gated and fail-closed. Focused regression tests passed (14/14); the guarded disposable PostgreSQL verifier was unavailable because no local `TEST_DATABASE_URL` was configured. This follow-up changes no schema and makes no hosted or deployment claim. See [Delivery Capability and Runtime Gate Policy Reconciliation](Delivery_Capability_and_Gate_Policy_Reconciliation_2026-10-16.md).
