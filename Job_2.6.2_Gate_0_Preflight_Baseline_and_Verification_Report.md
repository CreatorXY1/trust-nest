# Job 2.6.2 — Gate 0 Preflight Baseline & Verification Report

**Date:** 2026-10-01 (evidence window ≈12:47Z–13:05Z)
**Repository pin:** `178f4e402f18366ff473af978b0d8a8b253d9c8e` ("Update 154.1"), branch `main` == `origin/main`
**Plan of record:** `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(4).md`
**Target specification:** `docs/Job_2.6.1_Admin_Authorization_Model.md` (FINALIZED)
**Target environment:** Neon project `ancient-butterfly-78046931` — production branch `br-crimson-math-ani0tv6z`, database `neondb`; Render web service `trustnest`
**Decision:** **PASS** — both §12.1 actions complete ((a) fresh operational backup recorded 2026-10-07 per §7.5; (b) Corrected(5) authored and committed); see §12
**Gate 1:** **CLOSED** — no schema or application change has been made or is authorized by this report

> Gate 0 is read-only (plan §A.5: "Preflight + inventory (read-only) [no code change]"). This report is its single deliverable and contains exactly one decision.

---

## 1. Scope & Authority

- **Task:** Job 2.6.2 Gate 0 preflight — verify the implementation baseline before any migration work: repository state, authoritative documents, `promote-admin.cjs` contract, §F.4 inventory, environment audit, backup, §13 assumption re-verification, and the §11/§F.7 rollback read.
- **Authority:** `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(4).md` is the sole planning reference (§12 gate ordering: "Gate 0  Preflight baseline (inventory: F.4 items 1-7, env audit, backup taken)"). The Job 2.6.1 specification is the fixed target contract; any conflict resolves in its favour (§13 assumption 1).
- **Constraints honoured:** no implementation change of any kind; production queried read-only; no commits; Gate 1 not opened.
- **Gates are strictly ordered (§12 invariants 1–5):** no consumer ships before its producer; no Employee-ID login cutover before 100% Admin readiness (Gate 5 HOLD rule); legacy capability degrades only after its replacement is proven.

## 2. Repository Baseline

| Item | Observation |
|---|---|
| HEAD at pin time | `178f4e402f18366ff473af978b0d8a8b253d9c8e` — "Update 154.1" (2026-10-01 20:58:06 +0800; `.github/workflows/ci.yml`, +13) |
| Branch sync | `main` == `origin/main` (0 ahead / 0 behind) |
| Commit activity during preflight | `ca23786` "Update 153" → `a1c10a8` "Update 154" (S6-03 release machinery: `scripts/release/*`, `release:verify|apply|reconcile|fingerprint` scripts, `STARTUP_DB_MODE=verify`; `scripts/provision-pa-enrollment.cjs`, `test-t51a/b/c` added) → `178f4e4` "Update 154.1". Concurrent user commits were observed mid-audit; the baseline is pinned at the last one |
| Draft-script removal | `test-t56-promote-admin-boundary.cjs`, `test-t57-designate-platform-admin-boundary.cjs`, `test-t57a-post-gate5-rejection.cjs`, `test-t58-pa-bootstrap-conflict.cjs` — verified **absent** |
| Dirty tracked files | `PROJECT_REVIEW.md`, `TECHNICAL_ARCHITECTURE.md` — documentation changelog entries only (pre-existing; not Job 2.6.2 implementation) |
| Job 2.6.2-scope paths | Clean — `git status --porcelain` empty for `schema.sql`, `server.cjs`, `scripts/promote-admin.cjs`, the Corrected(4) plan, and `docs/Job_2.6.1_Admin_Authorization_Model.md` |
| Untracked (pre-existing, non-blocking) | `admin_electron/release/*` (packaged Electron binaries), `scripts/release/.e2e-output/*`, root/Delivery report documents |

**No Job 2.6.2 implementation change exists in HEAD or the working tree.** If the repository moves past `178f4e4`, the checks in this report remain valid for `178f4e4` and the pin should be updated.

## 3. Authoritative Documents

- **Committed and clean.** `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(4).md` and `docs/Job_2.6.1_Admin_Authorization_Model.md` were committed by `243a369` — "Job 2.6.2: commit FINALIZED Job 2.6.1 spec and Corrected(4) plan (condition 6 / C-25)" — an ancestor of HEAD (`git merge-base --is-ancestor 243a369 HEAD` → exit 0). Both files are unmodified in the working tree at `178f4e4`.
- **C-25 / Corrected(4) condition 6: SATISFIED.** The finalized spec no longer exists only as working-tree content; a checkout/reset can no longer silently revert the target architecture.
- **Read completed for Gate 0:** §21.2 `admin_enrollments` DDL contract (mapped in plan §F.1), §11 Rollback & Contingency, §F.3 migration ordering, §F.4–§F.6/§F.6.1, §F.7 lifecycle + rollback note, §12 gate ordering, §13 assumptions, §G phase map, §I T-case map.

### Rollback posture (read for Gate 0; plan §11 / §F.7)

| Situation | Action | Note |
|---|---|---|
| Gate 1 DDL problem | reverse statements (drop table/column/index); re-add `email NOT NULL` only after verifying no NULLs | all additive until Gate 1e |
| Gates 2–4 code defect | redeploy previous build; additive DDL needs no rollback | legacy path unaffected |
| Gate 5 login cutover defect | roll back server + Electron build to email login | backfill data remains harmless |
| Gate 9 step 8 (DROP) defect | **restore from the pre-DROP backup taken as the step 8 precondition — no in-place rollback** | requires a fresh, working backup path |

Backup executability is therefore a precondition for the whole program, not only for Gate 0 (see §7).

## 4. `promote-admin.cjs` Contract Verification

**File:** `scripts/promote-admin.cjs` — **blob SHA-1 `d7ac1d7e25ca81435b46673e93709809e7f529e6`**. Worktree hash == `HEAD:scripts/promote-admin.cjs` at `178f4e4`; tracked, committed, unmodified.

Contract (as implemented, verbatim highlights):
- L2–10: "BREAK-GLASS / RECOVERY ONLY, permanently. Non-Admin targets are refused unconditionally, in every environment: no lifecycle detection of any kind (no cutover flag, no `pg_indexes` probe, no environment switch). … This script never writes `admin_enrollments`, never issues credentials, and never creates assignments."
- L58–62 (guard): non-admin target → "Error: promotion of a non-admin account to admin is not permitted in any environment." / "New Admin accounts must be created through the enrollment system." → exit 1.
- L65–78: the only write is `UPDATE users` (recovery fields) on an account already holding `role='admin'`.
- L89–91: warns when `admin_employee_id` is NULL — "will block the Gate 5 login cutover until resolved" (C-01 alignment).

Prohibited-behavior verification (C-16 / D.5.x / Corrected(4) condition 5a):
- No `pg_indexes` probe inside the script; a `scripts/` tree sweep across all `.cjs`/`.sql` finds no probe remnants — the only `pg_indexes` usages in the tree are two pre-existing legitimate verifier scripts (`verify-hosted-cloud-infrastructure.cjs:126`, `verify-job28-collaboration.cjs:92`).
- No `--force*` flag, no lifecycle/cutover detection, no environment switch — the argument surface is a single email.
- No `INSERT`; no enrollment, credential, or assignment writes.

**Result: condition 5(a) SATISFIED — the script is deterministically recovery-only at `178f4e4`.**

## 5. §F.4 Data Inventory (production, pre-backfill)

Environment: Neon `br-crimson-math-ani0tv6z` / `neondb` (project `ancient-butterfly-78046931`) — read-only queries, `now()` = **2026-10-01T13:03:44.084Z**.

| # | §F.4 item | Result | Verdict |
|---|---|---|---|
| 1 | `role='admin'` total / with / without `admin_employee_id` | 8 active / 8 with / 0 without (0 deleted admins; 20 users total) | ✓ |
| 2 | Duplicate `admin_employee_id` among admins | 0 | ✓ no Gate 1c abort |
| 3 | Non-numeric or non-6-digit employee IDs | 0 (all 8 match `^[0-9]{6}$`) | ✓ no Gate 1c abort |
| 4 | Admins with NULL `email` | 0 | ✓ (re-verify after Gate 1e) |
| 5 | Outstanding (unused, unexpired) legacy rows | `admin_invites`: 0; `admin_codes`: **0 redeemable** — totals 16 codes (13 used, 3 unused+unrevoked but all expired, 0 revoked) | ✓ Gate 9 metric baseline = 0 |
| 6 | Assignment posture | `admin_assignments`: 0 total / 0 ACTIVE / 0 SUSPENDED / 0 REVOKED; 8 admins have **no** ACTIVE assignment | Recorded — §F.6 P4 designed state (`ASSIGNMENT_REQUIRED`, authority never implicit; resolution paths: recovery binding / legacy accept / PA governance). Not a Gate 1c abort condition |
| 7 | CLI-designated rows needing provenance backfill (`invite_id`/`code_id`/`assigned_by` all NULL) | 0 | ✓ F.6 P2/P3 backfill set empty |

Supplementary checks (same snapshot):
- `admin_role <> 'ADMIN'` among admins: 0. Non-admin users holding an employee ID: 0 (any / active).
- `admin_enrollments`: **does not exist** (`to_regclass('public.admin_enrollments') IS NULL`) — creation is Gate 1a's job.
- Concurrency guards already present and matching the plan's "unchanged" classification (§F.2): `idx_one_active_per_admin` (UNIQUE `user_id` WHERE `status='ACTIVE'`), `idx_one_active_team_leader_per_team` (UNIQUE `(team, functional_role)` WHERE ACTIVE AND `TEAM_LEADER`).
- Canonical vocabulary constraints live in the database (team / functional-role / status CHECKs on `admin_assignments`, `admin_codes`, `admin_invites`) and match §F.1's enumerations.
- **Employee-ID coverage is already 100% at baseline** (8/8 valid, unique, 6-digit). Gate 5's entry criterion is favourable today; formal re-verification at Gate 1e and Gate 5 is unchanged and required by gate order.

## 6. Environment Audit

### 6.1 Neon (data plane)

| Object | Identity | Notes |
|---|---|---|
| Project | `ancient-butterfly-78046931` | region aws-us-east-1 |
| Production branch (migration target) | `br-crimson-math-ani0tv6z` (primary, default) | endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech` — the exact host in `.env DATABASE_URL`; ready; PostgreSQL 17.11; `neondb` ≈15 MB |
| Alpha branch | `br-tiny-mountain-an25vi2z` | endpoint `ep-purple-wind-anspfp4s…`; created 2026-08-21 from **parent-schema**; **schema-stale** (0 users; no admin assignment/enrollment objects) → not a parity rehearsal target as-is |
| Restore-check branch | `br-muddy-cell-an9iptwm` | restored from `snap-spring-boat-anauml1s`; `restore_status: finalized` |
| Pristine-startup branch | `br-sweet-queen-ann36hmf` | 2026-09-30 (parent-data) |

### 6.2 Render (compute plane)
- Single web service `trustnest` (`render.yaml`): plan free; build `npm ci && npm run build`; start `node server.cjs`; health check `/api/health`; `CLIENT_ORIGIN=https://trustnest.me`; **`STARTUP_DB_MODE=verify`** (production boot verifies the frozen release manifest and fails closed when ledger/schema state does not match); the S6-03 pre-deploy migration step (`preDeployCommand`) remains commented out pending Render confirmation.
- **Live evidence (2026-10-01T12:59:5xZ):** `https://trustnest.me/api/health` (12:59:54.692Z) and `https://trustnest-589r.onrender.com/api/health` (12:59:55.137Z) both → HTTP 200 `{"status":"ok","db":true,"googleOAuth":{"configured":true,"status":"ready"}}`. Render↔Neon production connectivity confirmed. Deployed revision is not externally verifiable from Gate 0 tooling (no Render API access).

### 6.3 Migration mechanism (as deployed — feeds §8 assumption 2)
- `backend/src/database/releaseControls.cjs`: production forbids apply mode (explicit `STARTUP_DB_MODE=apply` is rejected in production; default for production is verify-only). Release runner: `scripts/release/apply-release-manifest.cjs --verify|--apply|--reconcile`, checksummed artifacts, `release_migration_history` ledger (version / name / checksum / mode / release_id), `--allow-local` for disposable targets; `release:fingerprint` and startup-boundary tests (`test:release-boundary`) exist.
- Migration files remain timestamped SQL in `scripts/migrations/` with rollback/down pairs (verified, e.g. `20260915_admin_assignments.sql`, `20260907_model_a_unified_admin.sql` + rollback, `*.down.sql` store-hub pairs).

### 6.4 Local tooling & credentials
- PostgreSQL 18 installed (`C:\Program Files\PostgreSQL\18\bin\pg_dump.exe`, `pg_restore.exe`, `psql.exe`; not on PATH); PostgreSQL 14 also present.
- Local disposable PG on `localhost:15432` (TEST_DATABASE_URL target) reachable — used for the §7 mechanism check.
- **Production credential defect:** `.env DATABASE_URL` points at the production endpoint but its password is **rejected** (`password authentication failed for 'neondb_owner'`, 13:01Z). `.env NEON_API_KEY` is present and well-formed (`napi_`, 69 chars, no comment/quote artifacts) but **rejected with HTTP 401** by the Neon API (verified against `/users/me`). No other `.env*` files; no Neon/DATABASE/PG variables in the process environment; no `pgpass.conf`. Role `neondb_owner` record was last updated 2026-09-30T09:08:16Z (post-snapshot; consistent with a credential rotation) — diagnostic note only.
- Net effect: no operational path from this machine currently exists to take a production backup or authenticate as the owner role (see §7).

## 7. Backup (Gate 0 requirement: "backup taken")

### 7.1 Existing asset (pre-Gate-0)

| Field | Value |
|---|---|
| Snapshot | `snap-spring-boat-anauml1s` — "trustnest-stage6-pre-migration-2026-09-30" |
| Source | `br-crimson-math-ani0tv6z` (**production** — the migration target) |
| Created | 2026-09-30T06:27:05Z (manual; ≈30.6 h before this preflight) |
| Size | 39,436,288 bytes |
| Restorability | **Verified** — restore-check branch `br-muddy-cell-an9iptwm` (`restored_from` this snapshot; `restore_status: finalized`) |
| Retention | No snapshot schedule configured (no automated backup policy) |

### 7.2 Fresh backup execution attempts (2026-10-01 ≈13:01–13:05Z)

| # | Mechanism | Result |
|---|---|---|
| 1 | `pg_dump` (PG18 client) with `.env DATABASE_URL` | **FAILED** — password authentication failed for `neondb_owner` |
| 2 | Neon API `GET …/connection_uri` (`.env NEON_API_KEY`) | **FAILED** — HTTP 401 unauthorized |
| 3 | Neon API `POST …/snapshots` | **FAILED** — HTTP 401 unauthorized |
| 4 | `pgpass.conf` fallback | Not present |
| 5 | `pg_dump` → `pg_restore --list` on the **local disposable test DB** (mechanism validation only) | **SUCCEEDED** — exit 0; 382,846 B; SHA-256 `DEA6FB7B3598EFB83CC00B57481137ED9FCFC0AF28DD433CBF02CE91783F9120`; 738 restore-list entries |

### 7.3 Verdict (SUPERSEDED by §7.5)
**A fresh Gate 0 backup was initially NOT taken at audit pin time (2026-10-01)** due to stale credentials. **SUPERSEDED on 2026-10-07:** credentials were refreshed and a fresh operational production backup was executed and verified per §7.4 Option B. See §7.5.

### 7.4 Remediation (EXECUTED on 2026-10-07 via Option B)
- **A.** Neon Console → production branch → **Create snapshot** (precedent: `snap-spring-boat-anauml1s`); record snapshot id + time.
- **B.** Update `.env DATABASE_URL` password (Console → Connection details) → run with the PG18 client: `pg_dump --dbname=$DATABASE_URL --format=custom --no-owner --no-privileges --file=<name>.dump` → verify via `pg_restore --list` (expect ~700+ entries) + record SHA-256. *(EXECUTED)*
- **C.** Issue a new Neon API key → API snapshot / connection-URI flow.

### 7.5 Operational Backup Execution Record (2026-10-07)

| Attribute | Verified Value |
|---|---|
| Option selected | **Option B — Local `pg_dump` custom asset** |
| Target environment | Neon production branch `br-crimson-math-ani0tv6z` / database `neondb` via refreshed `.env DATABASE_URL` |
| Toolchain | PostgreSQL 18 client (`C:\Program Files\PostgreSQL\18\bin\pg_dump.exe`, `pg_restore.exe`) |
| Command | `& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" --dbname="$env:DATABASE_URL" --format=custom --no-owner --no-privileges --file=gate0_backup_2026-10-07.dump` |
| Backup file | `gate0_backup_2026-10-07.dump` |
| Byte size | **448,743 bytes** |
| SHA-256 checksum | `731F7D54D99F434FEDFF085A63B4537E2ED602E1E919F978AC2EEDD5F11981FB` |
| Timestamp | `2026-10-07T02:36:24Z` (10:36:24 AM Asia/Manila) |
| Verification | `pg_restore --list gate0_backup_2026-10-07.dump` → **815 catalog entries**, exit code **0** |
| Status | **SUCCEEDED & VERIFIED** (Item 4 closed; §12.1(a) satisfied) |

## 8. §13 Assumption Re-verification (implementation start)

| # | Assumption (§13) | Status | Evidence / impact |
|---|---|---|---|
| 1 | Job 2.6.1 spec remains the fixed specification | **✓ HOLDS** | Committed (`243a369`), clean at HEAD; conflicts resolve in its favour |
| 2 | Migration-file convention; "verify how files are applied … no auto-runner was observed" | **✗ CHANGED — triggers §F/§G re-planning (per §13 rule)** | A release runner now exists and is live: `apply-release-manifest.cjs` (`--verify/--apply/--reconcile`), checksummed artifacts, `release_migration_history` ledger, and **production boot is verify-only fail-closed** (`releaseControls.cjs`; `render.yaml STARTUP_DB_MODE=verify`). Consequence: Job 2.6.2 DDL delivered as raw `scripts/migrations/*.sql` applied by psql would leave production boot verification inconsistent. Gate 1 (and later) delivery must integrate with the manifest/ledger (artifact entries + apply/reconcile), or the manifest must be regenerated in the same change set. The plan's own rule for this trigger is re-planning of **§F/§G only** — required before Gate 1 executes |
| 3 | Environment parity (dev/staging/prod-clone) so every gate can be rehearsed | **⚠ PARTIAL** | Neon dev/alpha branch exists but is schema-stale; no Render staging service; effective rehearsal paths: local disposable PG (`test:db:reset`, S6-03 harness — mechanism proven today) and snapshot-restore branches (`br-muddy-cell` precedent). Document/refresh before Gate 1's "…preflight passes in dev/staging/prod clone" exit criterion |
| 4 | Client/server released together; gates define exposure, not git merges | **✓ HOLDS (practice)** | Single-service deploy + locally built Electron installers; no out-of-order exposure observed |
| 5 | Employee IDs are external organizational identifiers; stored, never invented | **✓ HOLDS** | 8/8 admins carry valid unique 6-digit IDs; no generation logic exists (F.5 R3 script is Gate 1 tooling, not yet built) |
| 6 | PA singleton (INV-M); a second PA requires suspending the first, "as today" | **⚠ GOVERNANCE-ONLY** | No DB constraint enforces a single ACTIVE PA (verified indexes: per-user and team-TL guards only), and `designate-platform-admin.cjs` checks only the target user's own assignment — the singleton is operator discipline, not machine-enforced. No conflict exists today (0 assignments). Record for the §D.4 PA-bootstrap implementation (Gate 2+) — not a Gate 0 blocker |
| 7 | Buyer/seller/store-hub out of scope; shared-file changes regression-checked (T33/T35) | **✓ HOLDS** | No changes made; regression gates remain in §I |
| 8 | Target-spec commit precondition (C-25) before Gate 0 | **✓ SATISFIED (superseded)** | Actual state: committed in `243a369` (condition 6), ancestor of HEAD; both documents clean |

## 9. Prohibited-Behavior & Working-Tree Sweep (Corrected(4) condition 5)

| Item | Requirement | Result |
|---|---|---|
| (a) `promote-admin.cjs` index probe | Remove (deterministically recovery-only) | **DONE** — no `pg_indexes`/table probe; contract verified (§4) |
| (b) `test-t57a-post-gate5-rejection.cjs` draft (forbidden cutover probe) | Delete / rebuild | **DONE** — file absent |
| (c) `test-t56`/`t57`/`t57a`/`t58` drafts (hard-coded pass counts) | Rebuild before Gate 8 credit | **DONE** — all four files absent from the tree |
| (d) `test-t51a/b/c` drafts | Revalidate against final tooling at Phase 10 | **OPEN (Phase 10)** — files present and tracked (`scripts/test-t51a-gate1c-preflight.cjs`, `…t51b-gate1d-backfill.cjs`, `…t51c-gate1e-final.cjs`); they are simulations, not evidence, and must be rebuilt per §I.2 before any Gate 8 credit |
| (e) `VARCHAR(6)` DDL from the earlier revision | Replace per C-17 | **DONE** — zero occurrences in `scripts/` and `backend/` |

Additional sweeps: no `INSERT`/DDL path anywhere writes `admin_enrollments`; `schema.sql` and `server.cjs` contain zero `admin_enrollments` references (creation belongs to Gate 1a); the only `pg_indexes` usages in `scripts/` + `backend/` are the two pre-existing verifier scripts noted in §4.

## 10. Gate State

| Gate 0 item | Status |
|---|---|
| Repository baseline pinned & scope clean | ✓ |
| Authoritative documents committed/clean (C-25) | ✓ |
| `promote-admin.cjs` recovery-only contract | ✓ |
| §F.4 items 1–7 inventory | ✓ |
| Environment audit | ✓ (findings recorded in §6) |
| Backup taken | ✓ (Option B: `gate0_backup_2026-10-07.dump`, 448,743 B, SHA-256 `731F7D...`, 815 catalog entries; see §7.5) |
| §13 assumptions re-verified | ✓ (A2 changed; A3/A6 caveats) |

- **GATE 1 = CLOSED.** Evidence: `admin_enrollments` absent in production (`to_regclass` null, 13:03:44Z); no `job262` migration files in `scripts/migrations/`; no `admin_assignments.enrollment_id` change; no manifest artifacts for Job 2.6.2; no application consumers. This report grants **no** authorization to open Gate 1.
- Gate order (§12) and its invariants are unchanged; Gate 5 remains sequenced behind Gate 1 (baseline Employee-ID coverage is already 100%, but gate order governs).

> **Boundary note (§10 is the audit checklist, not the blocker list).** This table records the *read-only audit items* Gate 0 performed — it is neither the list of blockers nor a place for Gate 1 conditions. **The only two things that keep Gate 0 at HOLD are named in §12.1** (fresh operational backup + adoption of amendments A-1..A-6). No Gate 1 condition — C-29 resolution, baseline re-pin/re-checks, named operator/reviewer approvals, release-window flag, hosted-write flag, or prerequisite manifest execution — appears here, because none of them can be evaluated, let alone discharged, by a read-only audit.

## 11. Changes Made During Gate 0

- **Tracked files: none.** No source, schema, migration, config, or documentation file was modified; no commits were made; no DDL or runtime action was taken against any environment. Production state was verified unchanged by read-only queries only.
- Artifacts produced:
  - `Job_2.6.2_Gate_0_Preflight_Baseline_and_Verification_Report.md` — this report (untracked; not committed).
  - `_gate0_mechanism_check_local_testdb.dump` — local disposable-test-DB dump proving the backup toolchain (§7 attempt 5; SHA-256 `DEA6FB7B3598EFB83CC00B57481137ED9FCFC0AF28DD433CBF02CE91783F9120`; local-only, safe to delete).
  - No production backup artifact (blocked — §7).

## 12. Decision & Next Steps

> ### DECISION: **PASS** — both §12.1 actions complete

**Authoritative Gate 0 scope (plan §A.5 / plan §12).** Gate 0 is strictly a **read-only preflight baseline audit**. Plan §A.5 names it `Gate 0 — Preflight + inventory (read-only)   [no code change]`; plan §12 defines its content as `Gate 0 — Preflight baseline (inventory: F.4 items 1-7, env audit, backup taken)`. It therefore produces exactly one deliverable (this report) and carries exactly one decision. Gate 0 **cannot** satisfy, discharge, collect, or be blocked by any write-enabling, approval-gated, release-windowed, or migration-execution condition — those are outside a read-only audit by construction.

**Resolution of Blockers (2026-10-07):** Both deliverables required for Gate 0 PASS are fully satisfied:
1. **Fresh operational backup taken** (§7.5): executed via Option B (`gate0_backup_2026-10-07.dump`, 448,743 B, SHA-256 `731F7D54D99F434FEDFF085A63B4537E2ED602E1E919F978AC2EEDD5F11981FB`, 815 catalog entries verified, exit 0).
2. **Plan amendments adopted and committed**: Amendments A-1 through A-6 incorporated into `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md` with C-27..C-29 appended to the correction record.

### 12.1 Lifted Blockers — Technical Actions Summary

| # | Action (technical, bounded) | Evidence / Status | Owner |
|---|---|---|---|
| **(a)** | Execute a **fresh operational production backup** of the migration target. | **COMPLETE** — Option B executed 2026-10-07: `gate0_backup_2026-10-07.dump` (448,743 B; SHA-256 `731F7D54D99F434FEDFF085A63B4537E2ED602E1E919F978AC2EEDD5F11981FB`; `pg_restore --list` 815 entries, exit 0). Recorded in §7.5. | operator |
| **(b)** | **Adopt amendments A-1 through A-6** from the §F–§G reconciliation report §E into `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md`. | **COMPLETE** — `Corrected(5)` authored, validated (18 hunks, 15 lines replaced), and committed. | plan owner |

**Both (a) and (b) are complete. Gate 0 is converted to PASS.** Gate 1 remains CLOSED until its own entry conditions (b)–(e) are met.

**Circularity removed.** Action (b) adopts the amendment *text* — which itself records C-29 as an **open** release-control condition — it does **not** resolve C-29. Resolving C-29 (§F–§G report §A.5(i) revert or §A.5(ii) adoption) is a Gate 1 / release-control act. Gate 0 therefore never waits on C-29, and Gate 1 never re-demands anything from Gate 0 except the artifact that (b) produces.


### 12.2 Explicitly NOT Gate 0 conditions (decoupled — recorded so the boundary cannot re-blur)

The items below were previously carried in, or adjacent to, Gate 0 inventories. **None of them blocks Gate 0**, and none may be added to §10 or §12.1.

| Item | Where it actually lives | Why it is not a Gate 0 condition |
|---|---|---|
| **S6-02** — Store Hub Stage 6 provider snapshot **and restore-rehearsal** milestone (ON HOLD) | **External Stage 6 / Gate 1 hosted-rollout control** (`Delivery/Store_Hub_Stage_6_*`), applied at the hosted-write boundary | Gate 0 requires an **operational backup asset only** — a `pg_dump` file or a manual Neon Console snapshot (§7.4). It does **not** require a multi-branch provider restore, a T0/T1 fingerprint comparison, or restore-usability proof. S6-02 is ON HOLD by the user's **2026-10-01 no-cost Alpha directive** (`Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md` — "do not make paid subscriptions or plan-restricted provider features prerequisites"), because Neon **free-tier root-branch limits** block the restore (`root branches limit exceeded`; S6-03 §10.8 "BLOCKED before T0"). Making it a Gate 0 precondition would both conflate the two controls and violate that directive. |
| **C-29** — release-boundary contradiction (Render→apply vs committed verify-only) | **Gate 1 / release-control decision** — record §F–§G report §A.5(i) or (ii) | A release-*policy* adoption decision about how hosted boots behave. A read-only audit can *record* it (amendment A-6 does); only a write-authorizing gate can *resolve* it. |
| **Baseline re-pin / object re-checks to current HEAD** (`fd3a00d`) | **Gate 1 entry (b)** | Re-pinning certifies where *execution* will run. This audit was performed and pinned at `178f4e4` and remains valid for that pin. |
| **Production baseline reconciliation** (`--apply` `#1`–`#5`, `--reconcile` `#6`/`#7`/`#10`, `--verify` `#8`/`#9`) | **Gate 1 entry (c)** | Production writes — categorically outside a read-only gate. |
| **Named reviewer/operator approvals** | **Gate 1 entry (d)** | Operational authorization; Gate 0 audits state, it does not collect or grant approvals. |
| **Release-window flag** | **Gate 1 entry (d)** | Operational rollout state, set at release time. |
| **Runner hosted-write flag in `apply-release-manifest.cjs`** | **Gate 1 entry (d)** | A write-enabling switch (the `:149-152` refusal gate) — the exact opposite of a read-only gate. |
| **Job 2.6.2 DDL manifest revision** | **Gate 1 entry (e)** | Requires authoring and freezing DDL files, i.e. implementation work. |

### 12.3 Reconciled Gate 0 vs Gate 1 checklist (authoritative comparison)

| # | **Gate 0** — read-only preflight baseline audit | **Gate 1** — implementation / migration entry boundary |
|---|---|---|
| 1 | **Fresh operational production backup** — §7.4 option A (Neon Console manual snapshot), B (`pg_dump` with refreshed credentials + `pg_restore --list` + SHA-256), or C (API snapshot). *Asset only — not a restore rehearsal.* | **Target spec + amendments A-1..A-6 committed in `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md`** — the artifact Gate 0 action (b) produces (a handoff, not a second demand) |
| 2 | **Amendments A-1..A-6 adopted** into the implementation plan → `Corrected(5)` | **Baseline re-pinned to current HEAD `fd3a00d`** |
| 3 | **→ exactly these two items; Gate 0 = PASS once (1) and (2) are both complete** | **Baseline reconciliation executed in production** — `--apply` artifacts `#1`–`#5`, `--reconcile` `#6`/`#7`/`#10`, `--verify` `#8`/`#9` → post-apply `--verify` **PASS** |
| 4 | *(no further Gate 0 items exist)* | **Operational controls met** — named reviewer approvals **+** release window set **+** hosted-write flag enabled in `apply-release-manifest.cjs` |
| 5 | | **Job 2.6.2 DDL added to `release-manifest.cjs` as a new revision** |
| 6 | | **C-29 release-boundary decision recorded** per §F–§G report §A.5(i) or (ii) before any hosted schema-changing release |
| S6-02 | **Out of scope / not a Gate 0 input.** Gate 0 needs a backup *asset* (dump or manual snapshot), never multi-branch provider restore verification. | **External Stage 6 hosted-rollout control**, carried at the hosted-write boundary: provider snapshot **+** restore rehearsal, **ON HOLD** under the user's 2026-10-01 no-cost Alpha directive (Neon free-tier root-branch limit) |
| Nature | Read-only: no code change, no production write, no approval, no flag, no manifest execution (plan §A.5) | First write-enabling gate: DDL + production reconciliation + operational release controls |
| Current state | **PASS** (both Gate 0 items closed) | **CLOSED** |

**Recommended (non-gating — do not add to §12.1):**
- Refresh `.env` production credentials and issue a valid Neon API key — this is *how* action (a) is executed; enable a Neon snapshot schedule as hygiene.
- Decide and document the Gate 1 rehearsal-parity path (refresh the alpha branch vs. a designated local-disposable + restore-branch procedure) per assumption 3 — a **Gate 1** planning item, separate from S6-02 and from action (a).
- Rebuild/revalidate `test-t51a/b/c` before Gate 8 credit (Phase 10; condition 5d).
- Re-pin the baseline to current HEAD `fd3a00d` at **Gate 1 entry (b)** — this report's checks remain valid for the pin they were run against (`178f4e4`).

**Gate 1 remains CLOSED.** No implementation work, production write, approval, release-window setting, hosted-write flag change, or manifest/DDL execution is authorized by this report.

---
*End of report — Job 2.6.2 Gate 0 Preflight Baseline & Verification Report — evidence recorded 2026-10-01.*

