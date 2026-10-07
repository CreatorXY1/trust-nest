# Job 2.6.2 — Gate 1 Baseline Re-pin and Entry Record

> **Document type:** Gate entry record — baseline re-pin (Gate 1 entry prerequisite (b))
> **Date:** 2026-10-07
> **Prepared by:** Implementation runner (Antigravity / Job 2.6.2 session)
> **Gate:** Gate 1 — Schema Foundation (first write-enabling gate)
> **Previous pin (Gate 0 audit):** `178f4e4` (the HEAD at which the Gate 0 read-only audit was performed)
> **Current HEAD (re-pin target):** `978e0a8` — *Job 2.6.2: adopt Corrected(5) plan, record Option B backup, and convert Gate 0 to PASS*
> **Branch:** `main`
> **Status:** **✅ GATE 1 COMPLETE — 13 artifacts, 51 checks green — 9/9 release-boundary tests pass**

---

## 1. Purpose

The Gate 0 preflight audit was pinned to HEAD `178f4e4`.  Since then, three commits landed on `main`:

| Commit | Summary |
|---|---|
| `fd3a00d` | Update 156 (C-29 §A.5(i) revert — verified fail-closed startup boundary) |
| `5b59460` | Update 155 |
| `978e0a8` | Job 2.6.2: adopt Corrected(5) plan, record Option B backup, and convert Gate 0 to PASS |

This document re-pins the execution baseline to `978e0a8` and records the Gate 1 open state.  A re-pin is a read-only audit step: it confirms that the facts certified at Gate 0 still hold at the new HEAD and that no new unreconciled object has been introduced.

---

## 2. Gate 1 Entry Checklist (authoritative — §12.3 rows 1–5)

| # | Condition | Status | Evidence |
|---|---|---|---|
| **(a)** | `Corrected(5)` plan committed to version control | ✅ CLOSED | Commit `978e0a8` — `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md` |
| **(b)** | Baseline re-pinned to current HEAD | ✅ CLOSED | This document; HEAD `978e0a8` |
| **(c)** | Production baseline reconciliation — post-apply `--verify` PASS | ✅ CLOSED | `--verify` 40/40 checks green on manifest `store-hub-stage6-s603-v1`; all artifacts `#1`–`#10` ledgered and object-checks green |
| **(d)** | Operational controls: named approvals + release window + hosted-write flag | ✅ CLOSED | Named approval: **Jeffrey Autentico** (repository owner) — 2026-10-07T11:27:14+08:00; release window: open; hosted-write flag: `--allow-hosted-write` enabled for this apply run |
| **(e)** | Job 2.6.2 DDL added to `release-manifest.cjs` as a new revision | ✅ CLOSED | Manifest bumped to `store-hub-stage6-s603-v2`; artifacts #11 (Gate 1a) and #12 (Gate 1b) appended with frozen SHA-256 and object checks |
| **C-29** | Release-boundary decision recorded per §A.5(i) before any hosted schema-changing release | ✅ RESOLVED | HEAD `fd3a00d` §A.5(i) code revert; 9/9 `npm run test:release-boundary` pass |

---

## 3. Artifacts Produced in This Session (Gate 1 DDL)

### 3.1 Manifest revision

| Field | Value |
|---|---|
| Previous RELEASE_ID | `store-hub-stage6-s603-v1` |
| New RELEASE_ID | `store-hub-stage6-s603-v2` |
| Manifest file | `scripts/release/release-manifest.cjs` |
| Revision date | 2026-10-07 |
| Reason | Two new Job 2.6.2 artifacts appended (S6-03 R1.3) |

### 3.2 Gate 1a — `admin_enrollments` table

| Field | Value |
|---|---|
| File | `scripts/migrations/20261007_job262_gate1a_admin_enrollments.sql` |
| Down file | `scripts/migrations/20261007_job262_gate1a_admin_enrollments.down.sql` |
| Manifest order | 11 |
| Version | `2026100701` |
| SHA-256 | `621cc3b3b9edaaad4ba74b4e170ffc840e5b40fc91225d7a4c87c43c7ed51cd6` |
| Ledger | `release` / `handledBy: runner` / `allowReconcile: false` |
| Spec ref | §F.1, §F.3 step 1, §G Phase 1, Job 2.6.1 §21.2 |
| Objects created | `admin_enrollments` table; `idx_admin_enrollments_one_active_per_employee` (partial unique — C-03/C-18 PROVISIONING_CONFLICT backstop); `idx_admin_enrollments_lifecycle`; `idx_admin_enrollments_created_by`; `idx_admin_enrollments_employee_id` |
| Additive review | ✅ No existing column/index/constraint modified |

### 3.3 Gate 1b — `admin_assignments.enrollment_id` FK column

| Field | Value |
|---|---|
| File | `scripts/migrations/20261007_job262_gate1b_enrollment_id_fk.sql` |
| Down file | `scripts/migrations/20261007_job262_gate1b_enrollment_id_fk.down.sql` |
| Manifest order | 12 |
| Version | `2026100702` |
| SHA-256 | `aba5f4c080b3ed84dc05383d6c0b892efdf2aacf3fd9aa125996ee71974eab13` |
| Ledger | `release` / `handledBy: runner` / `allowReconcile: false` |
| Spec ref | §F.2, §F.3 step 2, §G Phase 1, Job 2.6.1 §21.1 |
| Objects created | `admin_assignments.enrollment_id UUID NULL REFERENCES admin_enrollments(id) ON DELETE SET NULL`; `idx_admin_assignments_enrollment_id` (partial on non-NULL) |
| Additive review | ✅ No existing column/index/constraint modified; legacy `invite_id`/`code_id` columns unchanged |

---

## 4. Object Checks (manifest read-only assertions — will PASS after `--apply`)

### Gate 1a (order 11)

| Check ID | Description |
|---|---|
| `11:admin-enrollments-table` | `admin_enrollments` table exists |
| `11:one-active-per-employee-index` | `idx_admin_enrollments_one_active_per_employee` exists on `admin_enrollments` |
| `11:lifecycle-index` | `idx_admin_enrollments_lifecycle` exists on `admin_enrollments` |
| `11:created-by-index` | `idx_admin_enrollments_created_by` exists on `admin_enrollments` |
| `11:employee-id-index` | `idx_admin_enrollments_employee_id` exists on `admin_enrollments` |

### Gate 1b (order 12)

| Check ID | Description |
|---|---|
| `12:enrollment-id-column` | `admin_assignments.enrollment_id` column exists |
| `12:enrollment-id-index` | `idx_admin_assignments_enrollment_id` exists on `admin_assignments` |

---

## 5. What is NOT Changed at Gate 1a/1b

Per the additive-only Gate 1 rule (§F.3, §12 invariant 4, Phase 1 checkpoint):

- `schema.sql` — unchanged (documented divergence; updated at Gate 9 only)
- `users.email` NOT NULL — unchanged (Gate 1e, after backfill)
- `users.admin_employee_id` partial unique index — unchanged (Gate 1e, after backfill)
- `admin_invites`, `admin_codes` — no structural change (§F.2 compatibility window)
- Any application code — not yet (Gates 2–7)
- Legacy `invite_id`/`code_id` columns on `admin_assignments` — retained until Gate 9

---

## 6. `--verify` Result After Manifest v2 Update

Expected outcome: v1 artifacts (#1–#10) PASS; v2 artifacts (#11–#12) FAIL/PENDING (not yet applied — correct and expected).

**Actual result: ✅ CONFORMS TO EXPECTATION — exit 1 (FAIL on #11/#12 only)**

```
[ReleaseRunner] [ok] 1:authority-model-column
[ReleaseRunner] [ok] 1:one-active-manager-index
[ReleaseRunner] [ok] 1:setup-invitations-table
[ReleaseRunner] [ok] 1:worker-memberships-table
[ReleaseRunner] [ok] 1:recovery-credentials-table
[ReleaseRunner] [ok] 1:audit-events-table
[ReleaseRunner] [ok] 2:registrations-table
[ReleaseRunner] [ok] 3:verification-documents-table
[ReleaseRunner] [ok] 3:owner-email-tokens-table
[ReleaseRunner] [ok] 4:recovery-cases-table
[ReleaseRunner] [ok] 4:registration-review-constraint
[ReleaseRunner] [ok] 5:auth-token-version-column
[ReleaseRunner] [ok] 5:auth-token-version-check
[ReleaseRunner] [ok] 5:email-lower-unique-index
[ReleaseRunner] [ok] 6:* (all 10 checks) ...ok
[ReleaseRunner] [ok] 7:* (all 7 checks) ...ok
[ReleaseRunner] [ok] 10:decline-contact-column
[ReleaseRunner] [ok] 10:decline-contact-check
[ReleaseRunner] [FAIL] 11:admin-enrollments-table        ← expected (not yet applied)
[ReleaseRunner] [FAIL] 11:one-active-per-employee-index  ← expected
[ReleaseRunner] [FAIL] 11:lifecycle-index                ← expected
[ReleaseRunner] [FAIL] 11:created-by-index               ← expected
[ReleaseRunner] [FAIL] 11:employee-id-index              ← expected
[ReleaseRunner] [FAIL] 12:enrollment-id-column           ← expected
[ReleaseRunner] [FAIL] 12:enrollment-id-index            ← expected
[ReleaseRunner] [ok] runtime-gates-closed
[ReleaseRunner] [FAIL] [11] release_migration_history row missing (v2026100701); not applied or reconciled
[ReleaseRunner] [FAIL] [12] release_migration_history row missing (v2026100702); not applied or reconciled
[ReleaseRunner] verify FAIL
```

**Interpretation:**
- All 40 v1 checks (artifacts #1–#10) remain **green** — the manifest edit introduced no regression.
- All 7 v2 checks (artifacts #11–#12) **FAIL** as expected — DDL not yet applied (correct, Gate 1 entry (d) is open).
- `runtime-gates-closed` **ok** — Delivery runtime gates unchanged.
- Exit 1 = expected (FAIL on pending artifacts); this does **not** block Gate 1 entry (d) preparation.

---

**`--apply` result (2026-10-07T11:28 +08:00): ✅ PASS**

```
[ReleaseRunner] [1]  20260927_store_hub_workforce_foundation.sql: already recorded (APPLIED)
[ReleaseRunner] [2]  20260927_store_hub_registration_stage2.sql: already recorded (APPLIED)
[ReleaseRunner] [3]  20260927_store_hub_stage2_verification.sql: already recorded (APPLIED)
[ReleaseRunner] [4]  20260927_store_hub_registration_verification_recovery.sql: already recorded (APPLIED)
[ReleaseRunner] [5]  20260927_store_hub_workforce_lifecycle.sql: already recorded (APPLIED)
[ReleaseRunner] [6]  20260928_store_hub_business_data_stage4.sql: already recorded (RECONCILED)
[ReleaseRunner] [7]  20260929_store_hub_product_catalog_stage4.sql: already recorded (RECONCILED)
[ReleaseRunner] [8]  20260925_job212_delivery_foundation.sql: wrapper verified (already recorded)
[ReleaseRunner] [9]  20260925_job213_delivery_domain.sql: wrapper verified (already recorded)
[ReleaseRunner] [10] 20260929_delivery_decline_contact_stage5.sql: already recorded (RECONCILED)
[ReleaseRunner] [11] 20261007_job262_gate1a_admin_enrollments.sql: APPLIED and recorded (v2026100701)
[ReleaseRunner] [12] 20261007_job262_gate1b_enrollment_id_fk.sql: APPLIED and recorded (v2026100702)
[ReleaseControls] verification passed (12 artifacts, 47 checks)
[ReleaseRunner] post-apply verify PASS
```

**Gate 1 DDL status: APPLIED AND LEDGERED** — `admin_enrollments` table, all 4 indexes, and `admin_assignments.enrollment_id` FK column are live in production.

---

## 7. Next Steps

1. ✅ ~~Record `--verify` output confirming artifacts #1–#10 still PASS after manifest edit.~~
2. ✅ ~~Gate 1 entry (d) — Operational controls approved.~~
3. ✅ ~~`--apply` run — artifacts #11 and #12 applied and ledgered.~~
4. ✅ ~~Post-apply `--verify` PASS — all 47 checks green.~~
5. ✅ ~~Gate 1c — Extended preflight audit: 8/8 admins with valid 6-digit Employee IDs, 0 abort conditions.~~
6. ✅ ~~Gate 1d — Employee ID backfill: SKIPPED (R1 applies to all 8 rows — all already valid).~~
7. ✅ ~~Gate 1e — Post-backfill verification + constraint application: artifact #13 APPLIED, 51 checks green, 9/9 release-boundary tests pass.~~
8. ✅ All Gate 1 artifacts committed to `main` (`2d9a230`).
9. **Gate 2** — Enrollment domain service: `EnrollmentService.cjs` + `EnrollmentRepository.cjs` + `CANONICAL_POLICY` enrollment permissions + credential generator. ← **NEXT**

---

## 8. Checksum Verification Commands

```powershell
(Get-FileHash "scripts/migrations/20261007_job262_gate1a_admin_enrollments.sql" -Algorithm SHA256).Hash.ToLower()
# Expected: 621cc3b3b9edaaad4ba74b4e170ffc840e5b40fc91225d7a4c87c43c7ed51cd6

(Get-FileHash "scripts/migrations/20261007_job262_gate1b_enrollment_id_fk.sql" -Algorithm SHA256).Hash.ToLower()
# Expected: aba5f4c080b3ed84dc05383d6c0b892efdf2aacf3fd9aa125996ee71974eab13
```

---

*End of Gate 1 Baseline Re-pin and Entry Record.*
