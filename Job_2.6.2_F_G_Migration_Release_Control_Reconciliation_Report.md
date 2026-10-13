# Job 2.6.2 — §F–§G Migration / Release-Control Reconciliation Report

> **Job:** 2.6.2 — Activity: Migration / Release-Control Reconciliation
> **Date of record:** 2026-10-01 (Asia/Manila). Evidence window ≈ 13:41Z–13:53Z, 2026-10-01.
> **Repository:** `c:\Users\Jeffrey Autentico\trust-nest` (origin: `St-John-Paul-II-College-of-Davao/trust-nest`)
> **Original audit pin (evidence window 2026-10-01):** `72b691b041d266d357fef9da41999995ffad2588` — "Update 154.3"; branch `main` == `origin/main` (0 ahead / 0 behind); no stashes.
> **Re-review pin (authoritative for the current verdict, 2026-10-07):** `fd3a00d494a436e4020970a96cdd5923df855967` — "Update 156". On this re-review, remediation §A.5(i) (code revert) is verified in code (§0, §A.5, §F, §H) and the verdict converts **FAIL → PASS — §F–§G RECONCILED**.
> **Baseline at task start (superseded mid-audit):** `8ddddad70c3cb7d94e701240d432ef1f358d7047` — "Update 154.2"; the repository moved once during this audit (§A.2).
> **Plan of record:** `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(4).md` (committed, `243a369`).
> **Target specification:** `docs/Job_2.6.1_Admin_Authorization_Model.md` (committed, `243a369`, FINALIZED).
> **Gate0:** **HOLD remains in force — exactly 2 blockers**: (a) fresh operational production backup per Gate 0 Report §7.4, and (b) amendments A-1..A-6 adopted into `Corrected(5)`. **S6-02 is decoupled from Gate 0** — it is an external Stage 6 / Gate 1 hosted-rollout control, ON HOLD under the 2026-10-01 no-cost Alpha directive (§F).
> **Gate1:** **CLOSED** (unchanged; no implementation is authorized by this report).
> **Scope of this task:** verification / reconciliation only — no schema change, no migration execution, no production writes, no deployment (§G).

---

## 0. Final verdict (summary)

> ### PASS — §F–§G RECONCILED

**Why (re-review at HEAD `fd3a00d`, 2026-10-07).** The migration-delivery half of the reconciliation (§F) is complete: the five workforce/registration prerequisite migrations are already frozen manifest artifacts `#1`–`#5` of the S6-03 release manifest, their delivery route is fully determined, and every required plan amendment is specified in §E. The original verdict was **FAIL** because, at the original pin `72b691b`, **two committed facts could not both be the operative production startup policy**: (1) `resolveStartupDbMode()` defaulted Render (`RENDER=true`) to **`apply`** (the legacy, fail-open schema-modifying startup chain) and no longer rejected an explicit `STARTUP_DB_MODE=apply` on Render, with its unit test asserting that behavior; (2) the same HEAD simultaneously asserted fail-closed **`verify`**-only production/Render boot in `render.yaml` (`STARTUP_DB_MODE=verify`), `backend/src/database/startupBoundary.cjs` ("Production/Render callers use `verify`"), `scripts/release/s6-e2e-validate.cjs` (expects Render→`verify`, Render+`apply`→reject), and the adopted Stage 6 control (S6-03 R1.2 / §10.5 / §10.7) — contradiction **C-29 / G-RC-01** (§D).

On this re-review against current HEAD **`fd3a00d`** ("Update 156"), remediation option **§A.5(i) (the code revert)** is verified:

1. **The Render startup carve-out was eliminated.** `backend/src/database/releaseControls.cjs` `resolveStartupDbMode()` (`:56-71`, tracked under `SH-RDY-04`) no longer routes Render to `apply`; both production (`NODE_ENV=production`) and Render (`RENDER=true`) default to **`verify`**.
2. **Explicit `apply` is rejected fail-closed.** `STARTUP_DB_MODE=apply` throws an error in every production/hosted context — including a Render process whose `NODE_ENV` is absent or misconfigured — while local non-production development retains `apply`.
3. **Tests pass.** `backend/src/database/__tests__/startupBoundary.test.cjs` asserts `resolveStartupDbMode({ RENDER: 'true' }) === 'verify'` and the rejection of `STARTUP_DB_MODE=apply`; execution evidence at re-review: **9/9 passing tests** (`node --test`, 0 fail).

Code, `render.yaml`, `startupBoundary.cjs`, `s6-e2e-validate.cjs`, and the adopted S6-03 control now state a single fail-closed, verify-only production/Render startup policy. The contradiction that caused the FAIL no longer exists; §G is reconciled to one adopted boundary, and no Stage 6 document changes or carve-out adoptions were required (§A.5).

**What survives the original FAIL / stands under the PASS.** The full §F determination (§C), the §G analysis and startup classification (§D), and every required plan amendment (§E) remain valid and are written to be independent of how the contradiction was resolved. Remediation was bounded and named in §A.5/§E (revert the `72b691b` Render carve-out, or formally adopt it by amending S6-03/render.yaml/startupBoundary comment/validator/test/documents through the Stage 6 review process). Option §A.5(i) has now been executed and verified (§A.5), so this reconciliation's content — including §G as the settled production startup policy — may be carried into the plan without new provider evidence.

**What this verdict does not do.** It does not reopen, advance, or pass Gate0; it does not clear Gate 0's operational-backup HOLD (§7.4); it does not open Gate1; it does not authorize any implementation. Gate 0's **operational backup control** is **HOLD/BLOCKED, independently of this verdict** (§F) — S6-02 is *not* that control and does not sit on Gate 0.

## A. Repository baseline

### A.1 Baseline at task start (recorded before reading working-tree content)

| Item | Observation |
|---|---|
| `HEAD` | `8ddddad70c3cb7d94e701240d432ef1f358d7047` — "Update 154.2" |
| Branch / sync | `main`, tracking `origin/main` / `origin/HEAD`; 0 ahead / 0 behind; no stashes |
| Dirty (tracked) | ` M backend/src/database/releaseControls.cjs` (index blob `c8f0c32…` → worktree `8e2f233…`); ` M backend/src/database/__tests__/startupBoundary.test.cjs` (index `2b63ce0…` → worktree `7e7f71a…`) |
| Nature of the dirty change | Pre-session edit (file mtimes ≈ 2026-10-01 21:39 local): a rewrite of `resolveStartupDbMode()` routing Render (`RENDER=true`) to `apply` and removing the Render rejection of explicit `STARTUP_DB_MODE=apply`, plus the matching unit-test rewrite. This is §0 fact 1 in uncommitted form. |
| Untracked (migration/release-relevant) | `Job_2.6.2_Gate_0_Preflight_Baseline_and_Verification_Report.md`; `Delivery/Store_Hub_Stage_6_Preflight_Status_Report.md`; `Delivery/Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md`; `Delivery/Store_Hub_Stage_6_S6-03_Release_Control_Definition.md`; `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`; plan drafts `Job_2.6.2_…_Plan.md` / `_Corrected(2)/(3).md`; `scripts/release/.e2e-output/*.md`; root `_s603_*` report files; `Complete Local Startup-Boundary Verification.md`; `_gate0_mechanism_check_local_testdb.dump` |
| Committed key machinery | `scripts/release/*` (manifest, runner, fingerprint, probe, baseline builder, e2e validator), `backend/src/database/releaseControls.cjs`, `startupBoundary.cjs`, `schemaCoverage.cjs`, `__tests__/startupBoundary.test.cjs`, `_s603_boot_smoke.cjs`, `_s603_*.json`, CI baseline step — introduced at `a1c10a8` ("Update 154") and kept by `178f4e4`, `8ddddad`. Plan and Job 2.6.1 spec committed at `243a369`. |

### A.2 Mid-audit repository movement (recorded; baseline re-pin rule applies — executed at Gate 1 entry (b), not Gate 0)

While this audit was in progress, the A.1 dirty files were **committed as `72b691b` "Update 154.3" (authored/committed 2026-10-01 21:47:20 +0800)** — `git show 72b691b --stat`: exactly two files, +17/−8; the committed blobs equal the worktree blobs observed in A.1. Post-commit: `main` == `origin/main` (0/0); no tracked modifications remain; the working tree contains only pre-existing untracked documents/artifacts.

**No Stage 6 document records this reversal.** Last-modified times: S6-03 `10/1 19:22`, Alpha boundary `10/1 19:22`, Preflight/Runbook `10/1 16:42`, Gate 0 report `10/1 21:07`, plan `10/1 15:43` — all before the `21:47` commit. Repository-wide searches for `154.3`, "restores Render uptime", and "apply/serve" return no document hits (Appendix B). The change is therefore an **undocumented divergence** from the adopted S6-03 control (R1.2, §10.5, §10.7), the committed `render.yaml` intent, and the committed e2e validator expectations.

### A.3 Final baseline (authoritative for this report)

| Item | Observation |
|---|---|
| `HEAD` | `72b691b041d266d357fef9da41999995ffad2588` — "Update 154.3" |
| Branch / sync | `main` == `origin/main` (0 ahead / 0 behind) |
| Worktree | Clean for tracked files; untracked documents/artifacts as listed in A.1 |
| Recent chain | `72b691b` ← `8ddddad` ("154.2") ← `178f4e4` ("154.1") ← `a1c10a8` ("154") ← `ca23786` ("153"; commits the plan + Job 2.6.1 spec) ← `243a369` ← `0e35db7` ("152", the last commit Stage 6 records as successfully deployed to Render) |
| Content of §0 fact 1 at HEAD | `backend/src/database/releaseControls.cjs:56-79` — `isRenderHosted` special-case; `RENDER=true` (no explicit mode) → `'apply'`; explicit `apply` permitted under `RENDER=true`; generic `NODE_ENV=production` (no `RENDER`) still resolves `'verify'` and rejects explicit `apply`. Matching test: `backend/src/database/__tests__/startupBoundary.test.cjs:70-81`. |

### A.4 Evidence-provenance rule applied in this report

- "HEAD" cites are committed content of `72b691b` unless another SHA is named.
- `Delivery/Store_Hub_Stage_6_*`, `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`, and the Gate 0 report are **untracked working-tree documents**; they are used as Stage 6 evidence per the task's source hierarchy, not as committed repository facts. Where they are contradicted by HEAD, the report says so explicitly.
- The only worktree↔HEAD divergence during this audit was A.1→A.2, now committed; no evidence in this report relies on treating the A.1 worktree state as architecture.

### A.5 Required remediation of §0 fact 1 (named; outside this planning job)

Exactly one of the following must be recorded by an explicitly authorized follow-up task before §G can be considered reconciled and before Gate 1 opens:

- **(i) Revert** — restore `resolveStartupDbMode()` and its unit test to the pre-`72b691b` (verify-only-for-Render) content, leaving the remainder of `154.3` untouched; or
- **(ii) Adopt** — formally amend S6-03 (new revision + change-log entry) to record that the hosted Render service intentionally runs the legacy apply/serve chain, and update, in the same reviewed change set: `render.yaml` (the explicit `STARTUP_DB_MODE=verify` at `render.yaml:15-18` currently makes the carve-out inert — see G-RC-01), `backend/src/database/startupBoundary.cjs` header comment ("Production/Render callers use `verify`"), `backend/src/database/__tests__/startupBoundary.test.cjs`, `scripts/release/s6-e2e-validate.cjs` env-reject expectations, and `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`.

**Status after re-review (2026-10-07, HEAD `fd3a00d`) — option §A.5(i) CLOSED:**

- **File:** `backend/src/database/releaseControls.cjs` — `resolveStartupDbMode()` (`:56-71`) was restored to fail-closed semantics (tracked as `SH-RDY-04` in `Delivery/Store_Hub_Alpha_Feature_Readiness_Contract_Plan.md`): both production (`NODE_ENV=production`) and Render (`RENDER=true`) strictly resolve to `'verify'`; an explicit `STARTUP_DB_MODE=apply` in any production/hosted context is rejected with the error "Production and Render startup are verify-only; STARTUP_DB_MODE=apply is not permitted."; local non-production development retains `apply`.
- **Test:** `backend/src/database/__tests__/startupBoundary.test.cjs` asserts `resolveStartupDbMode({ RENDER: 'true' }) === 'verify'` (with and without `NODE_ENV=production`) and asserts the rejection of `STARTUP_DB_MODE=apply` in every production/hosted context — including a Render process whose `NODE_ENV` is absent or misconfigured.
- **Execution evidence:** `node --test backend/src/database/__tests__/startupBoundary.test.cjs` → **9/9 passing tests** (0 fail), executed at re-review.
- **No Stage 6 document updates or carve-out adoptions were required:** because the codebase was restored to full alignment with the committed `render.yaml`, `startupBoundary.cjs`, `s6-e2e-validate.cjs`, and adopted S6-03 R1.2 verify-only policy, option §A.5(ii)'s file-update set (S6-03 revision, render.yaml, comments, validator, Alpha boundary doc) is moot.
- **Effect:** C-29 / G-RC-01 is resolved; §G is reconciled to a single adopted boundary, and this report's verdict converts to **PASS — §F–§G RECONCILED** (§0, §F, §H). The hosted Render Dashboard environment value remains an external operational unknown (not repository-verifiable) and is unchanged by this closure.

## B. Migration execution map (every delivery/execution mechanism relevant to §F/§G)

Legend: **Tracking** = how execution is recorded; **Checksum** = whether content is hash-verified; **Tx** = transaction behavior; **Boundary** = what triggers execution; **Rollback** = recovery characteristic; **Status** = observed state (HEAD committed unless marked). Production statements marked *(prod-ro)* are from this task's read-only Neon queries (Appendix C).

| # | Mechanism (file / executor) | Tracking | Checksum | Tx | Boundary | Rollback | Status |
|---|---|---|---|---|---|---|---|
| B.1 | **Frozen release manifest** — `scripts/release/release-manifest.cjs` (`RELEASE_ID 'store-hub-stage6-s603-v1'`; 10 `ARTIFACTS`, 1 `EXTRA_CHECKS`, 5 `MUTATIONS`) | Declaration only | Stores per-artifact SHA-256; frozen "at commit `0e35db7…`"; rule: *any edit to a listed file requires a new manifest revision and new approvals* (`:7-16`) | n/a | Operator tooling | n/a | Committed. All ten artifact files re-hashed in this audit: **MATCH** (Appendix C). Artifacts `#1`–`#5` = the five workforce/registration prerequisites (versions `2026093001`–`2026093005`, `allowReconcile:false`); `#6`/`#7`/`#10` Stage 4/5 (`allowReconcile:true`); `#8`/`#9` Delivery (`handledBy:'delivery-wrappers'`) |
| B.2 | **Release runner** — `scripts/release/apply-release-manifest.cjs` (`--verify`/`--apply`/`--reconcile`/`--dry-run`/`--allow-local`) | Ledger `release_migration_history` (DDL: `releaseControls.cjs:21-30` — `version` PK, `migration_name` UNIQUE, `checksum_sha256 CHAR(64)` CHECK, `mode ∈ {APPLIED,RECONCILED}`, `release_id`, `applied_by`, `note`, `applied_at`) | File hash verified before DB access (`releaseControls.cjs:42-54`); per-entry conflict check against ledger | Advisory lock `60320260930`; each artifact `.sql` executed as-is, then **separate** ledger `INSERT` (`:62-68`, `:70-116`) | Operator-run only. Hosted Neon `--apply`/`--reconcile` **refused** until S6-02 evidence + named approvals + release window + reviewed hosted-write control (`:149-152`) | None (no down execution) | Committed. **Prod-ro: `release_migration_history` does not exist** → nothing is ledgered in production; no verify-mode boot can pass there today |
| B.3 | **Verify path (boot + runner)** — `releaseControls.verifyReleaseRequirements()` (`:144-201`) + `startupBoundary.prepareDatabaseForStartup()` (`:7-41`) | Read-only; checks manifest file hashes, ledger rows per artifact (from `release_migration_history` or `delivery_migration_history`, `:161-169`), object checks, `EXTRA_CHECKS`, optional 242 coverage checks | Compares file ↔ manifest ↔ ledger checksums | `BEGIN READ ONLY` … `ROLLBACK`; savepoint-guarded queries | Production boot (verify mode) and operator `--verify` | n/a (read-only; fail-closed on failure) | Committed. Used by boot, runner, CI baseline; **fails against current production** (missing ledger, §G G-RC-05) |
| B.4 | **Delivery 2.12 wrapper** — `backend/src/database/applyDeliveryFoundationMigration.cjs`; invoked by `ensureDeliveryFoundationTables()` (`server.cjs:853-855`) and delegated by manifest `#8` | Ledger `delivery_migration_history` (`:24-31`) | SHA-256 of `20260925_job212_delivery_foundation.sql`; re-run requires exact match (`:33-43`) | Advisory lock `21220260925`; SQL executed, then ledger insert inside its own `BEGIN/COMMIT` (`:71-81`); monotonic version check (`:45-48`) | Startup apply chain + operator (runner delegation) | None | Committed. **Prod-ro: row `2026092501` present, applied `2026-09-25T15:02:36.499Z`** |
| B.5 | **Delivery 2.13 wrapper** — `backend/src/database/applyDeliveryDomainMigration.cjs`; delegated via manifest `#9` | Same ledger; requires `#8` row + checksum first (`:60-68`) | Same; plus gate/FK verification (`:17-40`) | `BEGIN` around SQL + verifications + insert (`:91-105`) | Same as B.4 | None | Committed. **Prod-ro: row `2026092502` present, applied `2026-09-25T15:02:37.243Z`** |
| B.6 | **Legacy startup apply chain** — `server.cjs` `runStartupDatabaseApplyChain()` (`:3153-3173`, 19 awaited calls) | **None** for the `ensure*` DDL | None at execution | Mixed: per-statement / per-function; no enclosing transaction | Invoked **only** when resolved mode = `apply` (`:3202-3211`, `:3221-3248`); at HEAD that includes Render by default (fact 1) and any env with `STARTUP_DB_MODE` unset | None | Committed; fail-open in apply mode (`startupBoundary.cjs:52-58` + `server.cjs:3237-3241`) |
| B.7 | **Raw SQL executed from startup** — `ensureCollaborationTables()` → `20260921_job28_collaboration.sql` (`:847-851`); `ensureStoreHubBusinessDataStage4()` → `#6` (`:1263-1267`); `ensureStoreHubProductCatalogStage4()` → `#7` (`:1269-1273`); `ensureDeliveryDeclineContactStage5()` → `#10` (`:1275-1279`) | None at execution (the SQL files are unledgered when run from startup) | None at execution (manifest hashes exist for `#6/#7/#10` only for runner/reconcile use) | Files' own content (Stage 4/5 files have no explicit `BEGIN/COMMIT` wrapper per S6-03 §2.2) | Startup apply chain | None | Committed. **Prod-ro: `#6`/`#7` objects (catalog/payout tables) and `#10` column+constraint EXIST** (applied out-of-band by startup); no ledger rows → reconcile entries pending |

| B.8 | **Coverage inventory** — `backend/src/database/schemaCoverage.cjs` (242 read-only checks derived from the 19 `ensure*` functions and their guaranteed objects; module header `:3-35` explains the guarantee model) | Read-only (`EXISTS` queries) | n/a | Inside caller's `BEGIN READ ONLY`/savepoint | Verify mode with `includeCoverage:true` (boot) only | n/a | Committed |
| B.9 | **CI wiring** — `.github/workflows/ci.yml:112-123` runs `scripts/release/build-compliant-baseline.cjs` on the **disposable CI database** (drop schema → `schema.sql` → boot `STARTUP_DB_MODE=apply` via `_s603_boot_smoke.cjs` → runner `--apply --allow-local` → 242-coverage probe); `:125+` starts the production container against that disposable DB; `:118-119` states no hosted environment is touched; `:238-245` deployment gate echoes only | Local disposable DB | Runner/coverage checks | n/a | CI only, local disposable | n/a | Committed. No CI/CD or deploy hook invokes any release tool against a hosted environment; production delivery remains operator-only (B.2) |
| B.10 | **Fingerprint / e2e tooling** — `scripts/release/fingerprint-database.cjs` (T0/T1 SHA-256 row+catalog fingerprints; ledger/gate/mutation checks); `scripts/release/s6-e2e-validate.cjs` (`valid`/`invalid`/`env-reject` scenarios, disposable local only); evidence `_s603_*.json` + `_s603_*_report.md` | Report/JSON artifacts | Fingerprints content | n/a | Operator (local disposable) | n/a | Committed tooling; recorded runs are local rehearsal only (not provider evidence) |
| B.11 | **Rollback artifacts** — `.down.sql` pair files for migration artifacts `#1`–`#5` (`scripts/migrations/20260927_store_hub_*.down.sql`); `20260907_model_a_unified_admin_rollback.sql` | Manual | n/a | File content | Rehearsal only | **No production down-execution path.** Recovery = provider restore + redeploy; previous-build target unresolved: Stage 6 runbook §5.4 records `0e35db7` booting with a Delivery checksum/history mismatch while still opening its listener → not an acceptable rollback target | Existing files; S6-03 R3 controls remain unapproved |
| B.12 | **Legacy standalone write path** — `scripts/apply-live-neon-migration.cjs` ("Controlled Live Neon Migration", Job 1.2 era; commits directly to `DATABASE_URL`; host must match `neon.tech`) | None | None | Script-managed | Manual | None | Tracked legacy script; **not** part of the S6-03 controls and not invoked by CI/deploy; must not be used for Job 2.6.2 artifacts |
| B.13 | **Local verifier write path** — `scripts/verify-store-hub-postgres.cjs` (refuses anything but local `trustnest_test`; replays migration SQL to rehearse Store Hub behavior) | Local only | n/a | Mixed | Local disposable | n/a | Tracked; local-only by construction |

**Map notes.**

1. **No mechanism invokes migrations automatically in production.** The only automatic schema-changing path in production is the startup apply chain (B.6/B.7), which runs in every environment whose resolved mode is `apply` — including Render by default at HEAD (fact 1). Everything else (B.1–B.5, B.9–B.13) is operator-run or local-only.
2. **Two ledgers exist and are authoritative**: `release_migration_history` (B.2; does not yet exist in production) and `delivery_migration_history` (B.4/B.5; exists, 2 rows). The S6-03 control documents predate this audit and describe the ledgers — the code matches those descriptions; the Render-mode carve-out (fact 1) is the divergence.
3. **The five prerequisite migrations are already frozen artifacts `#1`–`#5`** with `allowReconcile:false` and object checks: `#1` (`business_memberships.authority_model` + 5 tables), `#2` (`store_hub_business_registrations`), `#3` (status/legal-owner/document columns + `store_hub_business_verification_documents` + `store_hub_owner_email_verification_tokens`), `#4` (`users.auth_token_version` + `store_hub_manager_recovery_cases`), `#5` (`idx_users_email_lower_unique` + `store_hub_setup_invitations.contact_phone`). Their delivery route is therefore **already defined**: operator `--apply` through B.2, in manifest order, before any dependent code deploys.
4. **Job 2.6.2's own Gate 1 DDL is a different artifact set** (`scripts/migrations/<date>_job262_*.sql`, per plan §G Phase 1) and is **not yet in the manifest** — see F-RC-03 and amendment A-3.

## C. §F findings — Migration delivery reconciliation

Scope: Job 2.6.2 plan §F (`Job_2.6.2_…_Corrected(4).md:762-927`), §G Phase 1 execution bullet (`:932-936`), §G Phase 5 (`:956-960`), §G Phase 11 (`:992-996`), §11 (`:1233-1244`), §13 assumption 2 (`:1300`), correction record C-04 (`:851`, `:934`, `:958`). Each finding states: repository evidence → conflicting/current fact → why insufficient → required correction → affected downstream artifacts.

### F-RC-01 — §F does not specify the delivery route for the five workforce/registration prerequisites (they are already frozen manifest artifacts)

- **Evidence.** `scripts/release/release-manifest.cjs:27-145`: the five files named in this task are manifest entries `#1`–`#5` with versions `2026093001`–`2026093005`, `ledger:'release'`, `handledBy:'runner'`, `allowReconcile:false`, and per-entry object checks. `scripts/release/apply-release-manifest.cjs:149-152` refuses hosted Neon `--apply`/`--reconcile` until S6-02 evidence, named approvals, release window, and a reviewed hosted-write control exist. Production read-only: all `#1`–`#5` objects are **absent**; `release_migration_history` **absent** (Appendix C). Plan grep: the Corrected(4) plan contains **no reference** to any `20260927_store_hub_*` file, the manifest, the runner, or the ledger (Appendix B.1/B.6).
- **Conflicting/current fact.** The plan's only delivery mechanism is §13 assumption 2's convention ("timestamped SQL … applied how? verify at implementation start", `:1300`) plus the now-false "no persistent migration-audit table exists" claim (`:934`). The actual, adopted delivery route is the manifest + runner + `release_migration_history`.
- **Why insufficient.** An implementer following §F as written could deliver DDL by raw script execution, which would (a) leave no ledger rows, (b) leave the manifest artifacts unapplied, (c) guarantee failure of any future verify-mode production boot, and (d) bypass the hosted-write refusal control that Stage 6 requires before any production write.
- **Required correction.** Add §F.8 (amendment A-3) stating the manifest/ledger delivery contract for both the five prerequisites and Job 2.6.2's own artifacts; rewrite assumption 2 (A-1) and the Phase 1 Tx bullet (A-2).
- **Affected downstream.** §G Phases 1/4/5/11; Gate 1 entry conditions; Gate 8 migration verifier; §11; Gate 1 release-control precheck (not Gate 0).

### F-RC-02 — C-04 is superseded: a persistent migration-audit ledger now exists

- **Evidence.** `releaseControls.cjs:21-30` (`release_migration_history` DDL) and `applyDeliveryFoundationMigration.cjs:24-31` (`delivery_migration_history` DDL), both committed at HEAD; plan statements "no persistent migration-audit table exists" (`:934`) and "NOT FOUND: persistent migration audit table" (`:958`) were true when written (pre-S6-03) and are now false.
- **Conflicting/current fact.** Plan text (`:851`, `:934`, `:958`) instructs recording results via "stdout PASS/FAIL plus an optional file-based JSON artifact" as the *only verified mechanism*.
- **Why insufficient.** Following C-04's recording model for manifest-managed artifacts would leave the authoritative ledgers empty, breaking `verifyReleaseRequirements()` (file↔manifest↔ledger comparison) and the S6-03 R1.4/R1.5 reconciliation semantics.
- **Required correction.** New correction entries C-27/C-28 (A-6) explicitly superseding C-04's recording clause while preserving C-04's *inventory* conclusion (F.4 item 5 remains direct DB queries; no new audit table is needed for invites/codes).
- **Affected downstream.** F.4/F.5/F.6 backfill tooling descriptions; §G Phases 1/5; test matrix references to C-04.

### F-RC-03 — Job 2.6.2's own artifacts must be appended to the manifest under a new revision (not delivered ad hoc)

- **Evidence.** Manifest rule (`release-manifest.cjs:7-8`): "Any edit to a listed file requires a new manifest revision and new approvals"; `ARTIFACTS` structure (`:27-45`) shows the required entry shape (order, file, version, sha256, ledger, handledBy, allowReconcile, title, object checks); runner behavior for absent-versus-present ledger rows (`apply-release-manifest.cjs:70-116`).
- **Conflicting/current fact.** Plan §G Phase 1 names the artifacts (`<date>_job262_*.sql` + rollback file) but never assigns manifest entries/versions/checksums/object checks or a manifest revision process.
- **Why insufficient.** Undefined identity/versioning/checksum handling for the plan's own DDL; no path for the runner to apply or verify it; no stated rule for rebasing the manifest after the DDL files are authored.
- **Required correction.** A-3 (new §F.8) specifies: append entries with fresh monotonic versions (e.g. `20261001xx` series, above `2026093008`), SHA-256 recorded after the files are frozen, `ledger:'release'`, `handledBy:'runner'`, `allowReconcile:false`, object checks for each additive object (table/column/index/constraint), and a new manifest revision/approval.
- **Affected downstream.** §G Phase 1/5 exit criteria; Gate 8 verifier; §12 gate sequencing; Gate 1 release-control precheck (not Gate 0).

### F-RC-04 — Transaction-boundary and idempotency contract must match the runner's actual execution model

- **Evidence.** Runner executes each artifact file as-is and then performs a **separate** ledger `INSERT` (`apply-release-manifest.cjs:62-68`, `:70-116`); the five prerequisite files carry their own `BEGIN;`…`COMMIT;` (`20260927_store_hub_workforce_foundation.sql:1,162`; `registration_stage2.sql:1,31`; `stage2_verification.sql:1,66`; `registration_verification_recovery.sql:1,94`; `workforce_lifecycle.sql:1,26`) while `#6/#7/#10` have no explicit wrapper (S6-03 §2.2); every statement is written `IF NOT EXISTS` / `DROP … IF EXISTS`-idempotent.
- **Conflicting/current fact.** Plan §F/§G do not describe this execution model; plan wording (stdout/JSON recording, `:934`) implies per-step manual execution semantics.
- **Why insufficient.** Without stating "file executes as-is; ledger row inserted after; both must be safe to re-run", an implementer could rely on an enclosing transaction that does not exist, or write non-idempotent statements; a ledger-insert failure after a successful file would then be unrecoverable by re-run.
- **Required correction.** A-2/A-3: explicit execution-model statement; mandate `BEGIN/COMMIT` in Job 2.6.2 files; mandate idempotent statements; forbid partial-apply assumptions.
- **Affected downstream.** §G Phase 1; §F.3 ordering; Gate 8 replay tests.

### F-RC-05 — Verify/apply/reconcile behavior and failure modes must be the plan's stated exit criteria

- **Evidence.** `--verify` is read-only and prints per-check results, exit 0/1 (`apply-release-manifest.cjs:156-162`); `--apply` aborts on name/checksum conflict and refuses hosted targets (`:70-116`, `:149-152`); `--reconcile` requires `allowReconcile:true` **and** passing object checks first, records `RECONCILED` without fabricating apply times (`:117-131`); boot verify fails closed (`startupBoundary.cjs:25-33`; `server.cjs:3243-3247`).
- **Conflicting/current fact.** Plan's Gate-1 checkpoint/exit text (`:935-936`) uses `verify-hosted-cloud-infrastructure.cjs` plus convention-based recording and does not reference `--verify`, post-apply verify, or the fail-closed boot gate.
- **Why insufficient.** Exit criteria cannot prove "migration applied correctly" without the runner's verify path; success could be declared on an unledgered database.
- **Required correction.** A-3/A-4: exit criteria = `--apply` completed + post-apply `--verify` PASS + (in verify-mode environments) boot verification PASS + object checks green; reconcile is unavailable for Job 2.6.2 artifacts (`allowReconcile:false`).
- **Affected downstream.** §G Phase 1/5/10; Gate 8; Gate 1 release-control precheck (not Gate 0).

### F-RC-06 — Production preconditions for any future verify-mode boot are precise and currently unmet

- **Evidence (read-only, Appendix C).** `release_migration_history` absent; artifacts `#1`–`#5` objects absent; `#6`/`#7`/`#10` objects present but unledgered; `#8`/`#9` ledgered (`delivery_migration_history`, two rows). Runner refusal for hosted writes (`apply-release-manifest.cjs:149-152`).
- **Conflicting/current fact.** The plan contains no production-state precondition beyond Gate 0 (backup) and Gate 1 (DDL), and does not acknowledge the ledger/reconciliation requirements introduced by S6-03 (R1.3–R1.5).
- **Why insufficient.** A verify-mode production boot (whether from committed code or after fact-1 remediation) **cannot pass today**: the release ledger is missing, so `verifyReleaseRequirements()` fails closed. Conversely, an apply-mode boot keeps executing the unledgered startup chain — a schema operation at every restart. Both states must be planned around explicitly.
- **Required correction.** A-3/A-4: state the exact production sequence — (1) baseline reconciliation: `--apply` `#1`–`#5` + `--reconcile` `#6`/`#7`/`#10` + `--verify` `#8`/`#9` — gated at **Gate 1 entry (c)/(d)** by named approvals + release window + enabled hosted-write control, with S6-02 carried as the external Stage 6 hosted-rollout control at that same boundary (Gate 1 entry (b) re-pins the baseline first); (2) `--verify` PASS; (3) only then deploy code that resolves to verify mode; and record that until step (1) completes, every hosted Render start must be treated as a schema operation (Stage 6 runbook rule).
- **Affected downstream.** Gate 1 entry; Gate 2+ deploys; §G Phase 1/4/5; Gate 1 release-control precheck (not Gate 0); Stage 6 rollout ordering.

### F-RC-07 — Delivery-wrapper interaction (no change required; must be stated, not re-invented)

- **Evidence.** Manifest `#8`/`#9` (`handledBy:'delivery-wrappers'`, `ledger:'delivery'`); wrappers already implement advisory lock, checksum/history, monotonicity, gate/FK verification, and transactional ledger insert (`applyDeliveryFoundationMigration.cjs:7-96`; `applyDeliveryDomainMigration.cjs:42-122`); verify path reads `delivery_migration_history` for those entries (`releaseControls.cjs:161-169`).
- **Conflicting/current fact.** The plan does not mention the Delivery ledger/wrappers relation; §G Phase 1's generic execution wording could be read as replacing them.
- **Why insufficient.** An implementer could bypass the existing wrappers or create a parallel ledger, violating the invariant that Delivery history stays singular.
- **Required correction.** A-3: one sentence — Delivery artifacts remain delegated to their existing wrappers and ledger; Job 2.6.2 must not modify them; only stage-4/5-style raw-startup SQL is in scope for reconciliation entries.
- **Affected downstream.** §F.8; Gate 8; Delivery Job-gate invariants.

### F-RC-08 — Raw startup SQL interaction is a standing schema-changing path and must be treated as such

- **Evidence.** Startup executes four raw SQL files at every apply-mode boot (`server.cjs:847-851`, `:1263-1279`); manifest reconciliation of `#6`/`#7`/`#10` records history but **does not remove those startup calls**; the collaboration SQL is not in the manifest at all; verify mode never executes them.
- **Conflicting/current fact.** Plan §F/§G are silent on this path; Stage 6 evidence already records "`ensureSellerBusinessTables()` remains unversioned DDL/backfill" and "Stage 4/5 raw SQL is not represented in the Delivery migration ledger".
- **Why insufficient.** Planning a verify-only target while an apply-mode boot still re-runs unledgered SQL (and an unversioned backfill) leaves an uncontrolled schema path exactly where S6-03 requires control; and planning an apply-mode target must account for those same repeated executions during Job 2.6.2 release windows.
- **Required correction.** A-4: §G must (a) require the startup boundary decision of fact 1 to be resolved before any schema-changing Job 2.6.2 release; (b) record that relocation/ledgering of the raw startup SQL is Stage 6 boundary work (not Job 2.6.2 scope); (c) not assume the startup chain is inert during Job 2.6.2 windows.
- **Affected downstream.** §G Phases 1/4/5/11; Gate 9 step 5 (`ensureAdminSystemTables` removal); Stage 6 S6-03 follow-up.

### F-RC-09 — Plan assumptions about production baseline columns are not all true today

- **Evidence (read-only).** `users.auth_token_version` **absent** in production (added by artifact `#4`, `20260927_store_hub_registration_verification_recovery.sql:3-8`; present in `schema.sql:68`, so local/dev databases mask the gap); auth middleware tolerates absence via `to_jsonb(users)->>'auth_token_version'` + `COALESCE(…,0)` (`backend/middleware/auth.cjs:86`, `:98`) → token-version fencing is a production no-op until artifact `#4` applies. `users.email` still `NOT NULL` with only the global `users_email_key` (plan F.2's pre-change state). The plan's INV-A/INV-M index claim is accurate: production has `idx_one_active_per_admin` and `idx_one_active_team_leader_per_team` (partial uniques on `admin_assignments`), matching plan B1.9.
- **Conflicting/current fact.** Plan B2.6/B2.16 present `auth_token_version` staleness enforcement as an existing verified mechanism; the plan's D.5/Gate-5/6 session-fencing design relies on it.
- **Why insufficient.** Any Job 2.6.2 gate that depends on fencing behavior (login cutover, assignment revocation, stale-token denial) would be untestable/ineffective in production until `#4` is applied; the plan must make that dependency explicit rather than assuming the mechanism is live.
- **Required correction.** A-6 (new condition): before any fencing-dependent gate deploys to production, artifact `#4` must be applied+ledgered and verification must assert `users.auth_token_version` presence; the plan must state that today the production capability is latent.
- **Affected downstream.** Gate 5/6 exit criteria; §I session tests; Gate 8 verifier; Gate 1 release-control precheck (not Gate 0).

### F-RC-10 — Production rollback/recovery assumptions must be restated to match the real mechanism

- **Evidence.** `.down.sql` files exist for `#1`–`#5` but no production down-execution path is approved (S6-03 R3; plan §F.7 rollback note `:924`); Stage 6 runbook §5.4 records the exact-HEAD `0e35db7` previous-build boot failing checksum/history expectations ("not an acceptable rollback target until a compatible previous build or approved rollback arrangement is established"); provider restore evidence remains S6-02-HOLD; Gate 9 step 8's `DROP` requires a fresh backup (`:1242`).
- **Conflicting/current fact.** Plan §11 lists "reverse statements" as first-line rollback for Gate 1 DDL without stating that manifest-delivered artifacts have no runner rollback and that the previous-build fallback is unresolved.
- **Why insufficient.** Under current controls the workable recovery is "provider restore + redeploy", which depends on S6-02; statement-reversal presented as the production rollback path misstates recoverability.
- **Required correction.** A-5 (§11 additions).
- **Affected downstream.** §11; Gate 9; Gate 1 release-control precheck (not Gate 0); Stage 6 rollback-window approval.

### §C.1 §4 checklist — requirement-by-requirement disposition (all items reconciled)

| §4 requirement | Reconciled determination | Basis |
|---|---|---|
| Dependency order | `#1 → #2 → #3 → #4 → #5` (manifest order; `#4` must follow `#3` — their intermediate `NEEDS_RESUBMISSION` constraint definitions differ and only the recovery file's final constraint matches service behavior; do not split) → then compatible application code; Stage 4/5 `#6`/`#7` and Delivery `#8`/`#9` are independent of `#1`–`#5` | Manifest order; runbook `:28-29`; file contents |
| Transaction boundaries | Each artifact file executes as-is (its own `BEGIN/COMMIT` for `#1`–`#5`); ledger row inserted separately; Job 2.6.2 files must carry `BEGIN/COMMIT` | Runner `:70-116`; files |
| Idempotency / replay | Required and present (`IF NOT EXISTS`, `DROP … IF EXISTS` re-adds); replay rehearsed locally; re-run after ledger-insert failure is safe only if statements stay idempotent | Files; S6-03 §10; runbook §5.4 |
| Migration identity / versioning | `release_migration_history.version` BIGINT PK, `migration_name` UNIQUE; existing max version `2026093008`; Job 2.6.2 entries need fresh versions and must never reuse names/versions | Ledger DDL; manifest |
| Checksum handling | SHA-256 per file, recorded in manifest and ledger; verified file→manifest pre-DB and file→manifest→ledger at verify; any file edit ⇒ new manifest revision + approvals | `releaseControls.cjs:42-54`, `:156-160`; manifest `:7-8` |
| Release-manifest inclusion | Mandatory for Job 2.6.2 artifacts (append entries, new revision) | F-RC-03; A-3 |
| Migration-ledger recording | `APPLIED` rows in `release_migration_history` (runner) — not stdout/JSON artifacts; `RECONCILED` only for pre-existing out-of-band artifacts `#6`/`#7`/`#10` | F-RC-02; runner `:70-131` |
| Verify-before-apply | `--verify` read-only path exists and is the pre/post gate; boot verify is fail-closed | `releaseControls.cjs:144-201`; `startupBoundary.cjs:25-33` |
| Apply behavior | Serialized by advisory lock; per-entry conflict/checksum abort; hosted Neon refused until controls; post-apply verify | Runner `:70-116`, `:149-173` |
| Reconcile behavior | Only `allowReconcile:true` + passing object checks; never fabricates apply times; **not available** for Job 2.6.2 artifacts | Runner `:117-131` |
| Failure behavior | Preflight fail = exit 1 before DB; target refusal = exit 2; conflict = abort; verify fail = exit 1; boot verify failure = process exit 1 (fail-closed); apply-mode failure = log + serve (fail-open) — see G-RC-06 | Runner; `startupBoundary.cjs:48-59`; `server.cjs:3243-3247` |
| Delivery wrappers interaction | Delegated (`#8`/`#9`); do not modify/duplicate; verify reads their ledger | F-RC-07 |
| Raw stage 4/5 startup SQL interaction | Executes at every apply-mode boot, unledgered; verify mode skips; reconcile records history but does not remove the startup calls; relocation is Stage 6 work | F-RC-08 |
| Preconditions before compatible code | `#1`–`#5` applied+ledgered (production currently absent); `#6`/`#7`/`#10` reconciled; `#8`/`#9` verified; `--verify` PASS; approvals + release window + hosted-write control (Gate 1 entry (c)/(d)), with S6-02 as the external Stage 6 control at the same hosted-write boundary; fencing-dependent gates additionally require `#4` | F-RC-06/F-RC-09 |
| Post-apply verification | Runner post-apply `--verify`; boot verify in verify-mode environments; T0/T1 fingerprints where the Stage 6 control requires them; Gate 8 verifier is additive | Runner `:170-173`; S6-03 R2 |
| Production rollback/recovery assumptions | No runner rollback; `.down.sql` rehearsal-only; recovery = provider restore + redeploy; previous-build target unresolved; Gate 9 `DROP` requires fresh backup | F-RC-10 |

## D. §G findings — Release / startup boundary reconciliation

Scope: plan §G (Phases 1/4/5/11 as they set startup/release requirements), §A.5 ordering, §12, and the task §5 checkpoints (A–C). The central finding is the §0 contradiction; the remainder reconciles the deployed-vs-HEAD boundary, startup-operation classification, controlled-boundary selection, dependency ordering, and rollback posture.

### G-RC-01 — MATERIAL CONTRADICTION: two committed production startup policies cannot both be true

**The two verified facts.**

- **Fact A (committed code + test).** `backend/src/database/releaseControls.cjs:56-79` (HEAD `72b691b`, and its committed test `backend/src/database/__tests__/startupBoundary.test.cjs:70-81`): `RENDER=true` without an explicit `STARTUP_DB_MODE` resolves to **`apply`** (the legacy schema-modifying, fail-open chain), and an explicit `STARTUP_DB_MODE=apply` under `RENDER=true` is **permitted** (the `isProduction && !isRenderHosted` guard skips the Render case). Commit comment: "routed back to the legacy apply/serve chain … restores Render uptime." Commit stats: exactly `releaseControls.cjs` + its test, +17/−8, landed mid-audit (A.2).
- **Fact B (committed config + committed validator + adopted control).** In the same HEAD: `render.yaml:15-18` sets `STARTUP_DB_MODE=verify` with the comment "production boot verifies the frozen release manifest and refuses to serve traffic (fail-closed)"; `backend/src/database/startupBoundary.cjs:5` documents "Production/Render callers use `verify`"; `scripts/release/s6-e2e-validate.cjs:229-235` asserts `RENDER=true` → `verify` and `RENDER=true, STARTUP_DB_MODE=apply` → **reject** (its recorded passing run `env-reject-run.log` predates the commit); the adopted S6-03 control (R1.2; §10.5 "Production now rejects explicit `STARTUP_DB_MODE=apply`; production startup remains verify-only"; §10.7 "rejects `STARTUP_DB_MODE=apply` on Render even if `NODE_ENV` is overridden") and `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md:15-16` state the same.

**These cannot both be the operative policy.** Executing `resolveStartupDbMode({RENDER:'true'})` under Fact A yields `apply`; the committed validator under Fact B asserts `verify`. One of the two committed artifacts is wrong about the production boundary, and no repository record chooses between them (A.2: no document records or approves the reversal).

**Additional internal inconsistency (verified by code reading).** The `154.3` change only alters the *default* when `STARTUP_DB_MODE` is absent (`releaseControls.cjs:68-78` — explicit values return before the Render branch). `render.yaml:17-18` sets the explicit value `verify`, so **the commit does not by itself restore apply-mode on Render**; its stated purpose ("restores Render uptime") materializes only if the Render dashboard's environment differs from the blueprint (dashboard state: **UNKNOWN** — not verifiable from the repository; Stage 6 records it was previously synced). This is a second reason the current boundary cannot be certified: the effective hosted mode is not fully determinable from repository evidence.

**Impact.** §G's core determination — whether a Render start is permitted to run the schema-changing startup chain (including the unversioned `ensureSellerBusinessTables` backfill and the unledgered Stage 4/5 SQL, B.6/B.7), and whether production boot is fail-closed — is undecidable; the §G amendment cannot be finalized; and CI does not catch the divergence (CI runs the container with `NODE_ENV=production` and no `RENDER` flag, exercising only the generic-production verify path).

**Required correction (named in §A.5; track as new correction C-29).** Resolve by (i) reverting the Render carve-out and its test to the pre-`72b691b` verify-only behavior, or (ii) formally adopting apply-mode-on-Render via an S6-03 revision and updating `render.yaml`, the `startupBoundary.cjs` comment, the startup-boundary test, the `s6-e2e-validate.cjs` expectations, and the Alpha boundary document in one reviewed change set. Until then §G stays unreconciled and no schema-changing Job 2.6.2 release may be planned against the hosted service. **Status after re-review (2026-10-07, HEAD `fd3a00d`): resolved by option (i) — the code revert is committed and verified (§A.5): `resolveStartupDbMode()` strictly resolves Render/production to `verify`, rejects explicit `apply`, and 9/9 startup-boundary tests pass; §G is now reconciled.**

**Affected downstream.** §G Phases 1–11 (all deploy boundaries); Gate 1 opening; Gate 1 release-control row (not Gate 0); Stage 6 S6-03; `s6-e2e-validate.cjs`; `render.yaml`; CI (coverage gap noted); Alpha boundary doc.

### G-RC-02 — Startup-operation classification (every operation that can alter schema or data)

Traced execution path: `server.cjs` `runStartupDatabaseApplyChain()` (`:3153-3173`, all 19 calls awaited) → `initializeDatabase()` (`:3202-3211`) → `startServer()` (`:3221-3248`). Classification basis: direct reads of the chain and of each function's head/body where noted; for the remainder, the tracked `schemaCoverage.cjs` declarations (whose stated purpose, `:8-35`, is to map exactly these functions' guaranteed objects) — no file-name inference. **All 19 run only when resolved mode = `apply`; none run in `verify`.** At HEAD, mode resolution for the hosted service is contested (G-RC-01).

| # | Operation (server.cjs) | What it does at startup | Classification |
|---|---|---|---|
| 1 | `ensureUserProfileColumns()` `:641-716` | `ALTER TABLE users ADD COLUMN IF NOT EXISTS …` + constraint drop/re-add (3 swaps best-effort `.catch`) + guarded backfills: `seller_type='business'` (`:689-697`), `preferred_currency='PHP'` (`:698-703`), `admin_role='ADMIN'`/`admin_department=NULL` (`:704-710`) | **Idempotent startup DDL + guarded startup backfill (unversioned)** |
| 2 | `ensureProductColumns()` `:1281-…` | `ADD COLUMN IF NOT EXISTS` + `products_condition_check` re-add + soft `products_seller_currency_check`; backfills per schemaCoverage `:124-143` and manifest `MUTATIONS` entries 4/5 (`seller_currency`, `seller_price`) | **Idempotent startup DDL + guarded backfill (unversioned)** |
| 3 | `ensureMessageColumns()` `:1354-…` | `ADD COLUMN IF NOT EXISTS` on `messages` (`:1355-1361`) + index | **Idempotent startup DDL (unversioned)** |
| 4 | `ensureOrderTrackingLocationTable()` (per schemaCoverage `:156+`) | table + columns (IF NOT EXISTS) | **Idempotent startup DDL (unversioned)** |
| 5 | `ensureOrderCheckoutKeyColumn()` (per schemaCoverage `:156+` region) | `ADD COLUMN IF NOT EXISTS` | **Idempotent startup DDL (unversioned)** |
| 6 | `ensureP15AuthorizationSchema()` (per schemaCoverage `:180+` region) | P15 authorization objects (IF NOT EXISTS) | **Idempotent startup DDL (unversioned)** |
| 7 | `ensureFeedbackTable()` `:~1420-1461` | `CREATE TABLE IF NOT EXISTS feedback_entries` + trigger (`:1456-1460`) | **Idempotent startup DDL (unversioned)** |
| 8 | `ensureTrustSystemTables()` `:1463-1687` | users trust columns (`:1465-1472`, soft), trust/verification tables, constraints, indexes | **Idempotent startup DDL (unversioned)** |
| 9 | `ensureAdminSystemTables()` `:723-845` | recreates legacy `admin_invites` / `admin_codes` / `admin_seller_actions` + indexes/constraints (`:841-844`) — the plan's Gate 9 step-5 removal target | **Idempotent startup DDL (unversioned); legacy retention required until Gate 9** |
| 10 | `ensureCollaborationTables()` `:847-851` | reads and executes `scripts/migrations/20260921_job28_collaboration.sql` verbatim | **Unledgered raw SQL executed at startup (versioned file, not in the manifest)** |

| 11 | `ensureEscrowFinancialTables()` `:859+` (per schemaCoverage `:357-379+`) | 8 escrow/settlement tables + triggers + indexes (IF NOT EXISTS) | **Idempotent startup DDL (unversioned)** |
| 12 | `ensureGoogleOAuthColumns()` (per schemaCoverage region) | OAuth columns (IF NOT EXISTS) | **Idempotent startup DDL (unversioned)** |
| 13 | `ensureSellerBusinessTables()` `:1077-1261` | `CREATE TABLE IF NOT EXISTS businesses` (`:1079-1104`), additive columns (`:1105-1126`), **unguarded backfill UPDATE** (`:1127-1139`), indexes (`:1140-1145+`), memberships/invitations DDL | **Unversioned startup DDL + startup backfill (no guard, no ledger)** — the Stage 6-documented unversioned path |
| 14 | `ensureStoreHubBusinessDataStage4()` `:1263-1267` | executes `scripts/migrations/20260928_store_hub_business_data_stage4.sql` verbatim | **Unledgered raw SQL executed at startup; manifest artifact `#6`, `allowReconcile:true`, reconciliation pending in production** |
| 15 | `ensureStoreHubProductCatalogStage4()` `:1269-1273` | executes `20260929_store_hub_product_catalog_stage4.sql` | **Same pattern; manifest `#7`, reconcile pending** |
| 16 | `ensureDeliveryFoundationTables()` `:853-855` | delegates to `applyDeliveryFoundationMigration` + `applyDeliveryDomainMigration` | **Ledger-managed migrations (`delivery_migration_history`; manifest `#8`/`#9`)** — the only already-ledgered startup path |
| 17 | `ensureDeliveryDeclineContactStage5()` `:1275-1279` | executes `20260929_delivery_decline_contact_stage5.sql` | **Unledgered raw SQL at startup; manifest `#10`, reconcile pending** |
| 18 | `ensureSellerOnboardingTables()` `:1689-1776` | 4 onboarding tables + indexes (IF NOT EXISTS) | **Idempotent startup DDL (unversioned)** |
| 19 | `ensureTrustedDevicesTable()` `:1778-1790+` | `CREATE TABLE IF NOT EXISTS trusted_devices` + indexes | **Idempotent startup DDL (unversioned)** |
| — | `startBackgroundJobsAndLogReadiness()` `:3175-3200` | registers/starts job registry, logs readiness, prints mode-sensitive line (`:3194-3198`) | **Non-migration application initialization (no schema/data writes)** |
| — | Verify path `verifyReleaseRequirements()` (`releaseControls.cjs:144-201`) | read-only manifest/ledger/object/coverage verification before listener in verify mode | **Non-migration verification (read-only)** |

**Classification notes.**

- The chain contains **no** versioned/ledgered migration for anything except the Delivery foundation/domain pair (#16). Everything else is either idempotent startup DDL (unversioned) or raw SQL execution from `scripts/migrations/` without ledger recording (#10, #14, #15, #17).
- The five prerequisite artifacts of this task (`#1`–`#5`) are **not invoked by startup at all** (B.3/Plan §F.1; independently confirmed: no `20260927_store_hub_*` reference exists in `server.cjs`).
- In verify mode, none of items 1–19 run (schema must pre-exist); `schemaCoverage.cjs` (242 checks) exists precisely so a verify-only boot can prove the objects the apply chain would have guaranteed.
- The plan's Gate 9 removal target is confirmed still present and invoked: `ensureAdminSystemTables()` at `:723`, called at `:3162` (plan's stale citation `server.cjs:3140-3156` must be replaced by symbol-based location — the C-24 rule).

### G-RC-03 — Listener ordering and the deployed-vs-HEAD boundary

- **Evidence.** HEAD: the listener opens only after startup preparation (`server.cjs:3221-3248` → `startupBoundary.cjs:48-59`; in verify mode a failed verification throws and `process.exit(1)` runs, `:3243-3247`). Stage 6 documents (untracked) record that the **deployed** commit `0e35db7` opens its listener before the startup SQL chain and keeps serving on migration errors, and that the local boundary "is not active on the hosted Alpha" (S6-03 §10.7; Alpha doc `:28-32`).
- **Reconciled fact.** Listener-before-DDL is fixed in HEAD code; the fix is **not deployed** and its activation is entangled with the unresolved G-RC-01 conflict (if Render defaults to `apply`, the failure path is fail-open again).
- **Required correction.** A-4: §G must require "boundary code committed **and** active on the deployed service (evidenced) before any schema-changing release", and must replace line-number citations with symbol anchors (`runStartupDatabaseApplyChain`, `resolveStartupDbMode`) per the plan's own C-24 rule; current chain location `server.cjs:3153-3173`, resolver `releaseControls.cjs:56-79`.
- **Affected downstream.** §G Phases 1/4/5/11; Gate 1 evidence; Stage 6 S6-03 re-check.

### G-RC-04 — No Render pre-deploy pathway exists today (Option C is the only enabled delivery)

- **Evidence.** `render.yaml:7` `startCommand: node server.cjs`; `:8-10` `preDeployCommand` present only as a comment ("enable … only after Render dashboard/plan support for pre-deploy commands is confirmed for this service"); service `plan: free` (`:5`); S6-03 §10.7 / Alpha doc `:26-27`: Render's Pre-Deploy Command setting is **disabled as a gated feature** on the Free plan.
- **Reconciled fact.** The S6-03 "Option A" delivery (Render pre-deploy apply) is unavailable; the operative mechanism is **Option C** — operator-run `apply-release-manifest.cjs` against the target, gated by the hosted-write refusal.
- **Required correction.** A-4: §G must not assume a pre-deploy hook; sequencing ("migrations applied before application deployment") is enforced operationally (apply → verify → deploy) until Option A is enabled and recorded.
- **Affected downstream.** §G release steps; §E operational preconditions; Gate 1 release-control precheck (not Gate 0).

### G-RC-05 — A verify-mode boot requires the *entire* manifest ledgered and cannot pass against production today

- **Evidence.** `verifyReleaseRequirements()` fails on any missing ledger row or object check (`releaseControls.cjs:144-201`), and boot refuses to serve in verify mode (`startupBoundary.cjs:25-33`). Production read-only: `release_migration_history` absent; `#1`–`#5` objects absent; `#6`/`#7`/`#10` unledgered. CI's recorded expectation confirms the failure mode: the `invalid` scenario deliberately drops the ledger and asserts a non-zero exit with the listener closed (`s6-e2e-validate.cjs:199-223`).
- **Reconciled fact.** Deploying any commit whose resolved mode is `verify` to the current production service would take the service **down** (fail-closed) until reconciliation + apply complete; conversely the current deployed `0e35db7` has no such dependency but keeps the legacy chain.
- **Required correction.** A-3/A-4: §G must state the ordering invariant explicitly (apply/reconcile → `--verify` PASS → deploy), record that production does not currently satisfy it, and note that this is why the G-RC-01 decision interacts with uptime (it is not merely a documentation question).
- **Affected downstream.** Gate 1; §G Phase 1/4/5; Gate 1 release-control precheck (not Gate 0); Stage 6 rollout.

### G-RC-06 — Fail-closed behavior exists only in verify mode; apply mode is fail-open by construction

- **Evidence.** `startupBoundary.cjs:48-59`: in `apply` mode, an initialization error is passed to `onApplyFailure` and the function still calls `listen()`; `server.cjs:3237-3241` logs the mapped database error and continues. In `verify` mode, errors propagate and `startServer()` exits non-zero (`server.cjs:3243-3247`).
- **Reconciled fact.** Any §G requirement that relies on "migration failure stops the service" is valid **only** under verify mode; under the current HEAD default for Render (G-RC-01 Fact A) it is not.
- **Required correction.** A-4: state mode-conditional behavior and require verify mode wherever fail-closed is claimed.
- **Affected downstream.** §G Phase 1/4/5; Gate 1 release-control precheck (not Gate 0).

### G-RC-07 — Dependency ordering (task §5C): the chain is verified; code may not precede its foundation

- **Verified order for the five prerequisites:** `#1` workforce foundation → `#2` registration base → `#3` stage-2 verification → `#4` verification-recovery → `#5` lifecycle → **compatible application code**. Evidence: manifest order/`order` fields and object checks; file contents (`#3` alters `#2`'s table constraints and adds the verification-document and owner-email-token tables; `#4` re-alters `#3`'s `store_hub_registration_review_consistent` constraint to its final shape and adds `users.auth_token_version` and `store_hub_manager_recovery_cases`; `#5` adds the duplicate-email guard, `idx_users_email_lower_unique`, and the invitations `contact_phone` column); runbook `:28-29` static review — the intermediate `NEEDS_RESUBMISSION` review-field definitions in `#3` and `#4` **differ**, the recovery file's final constraint matches service behavior, and the sequence must not be split across releases.
- **Application-code precondition.** No code that depends on any of these objects may deploy until the corresponding artifact is applied **and ledgered** (B.3 verify semantics). This includes Job 2.6.2 work that relies on `users.auth_token_version` fencing (F-RC-09) or on any Store Hub workforce object.
- **Relationship to Stage 4/5 and Delivery:** `#6`/`#7` (Stage 4 data/catalog) and `#8`/`#9` (Delivery) are independent of `#1`–`#5`; `#10` (Stage 5) likewise. The manifest's Appendix-A order (`#1`→`#5`, then `#6`→`#7`, `#8`→`#9`, `#10`) is the applied order; reconciliation entries (`#6`/`#7`/`#10`) precede any *new* artifact addition per R1.4. Delivery runtime gates remain CLOSED (production read-only: 5/5 CLOSED), independently of this job.
- **Affected downstream.** §12 ordering (unchanged); §G Phases 1/4/5; Gate 1 + Gate 4/5 entry conditions.

### G-RC-08 — Controlled-boundary selection (task §5B): what §G must require

| Candidate requirement | Selection | Basis / condition |
|---|---|---|
| (1) Migration application before application deployment | **REQUIRED** | Manifest + runner + ledger semantics; hosted-write refusal; no pre-deploy hook exists (G-RC-04) |
| (2) Application startup in verify-only mode | **REQUIRED BY THE ADOPTED CONTROL — currently contradicted at HEAD (G-RC-01); adoption conditional on resolving the contradiction** | S6-03 R1.2/§10.5/§10.7 + Alpha boundary doc + committed validator vs committed resolver/default |
| (3) Migration verification before startup | **REQUIRED** | `--verify` path + boot verification (`releaseControls.cjs`; `startupBoundary.cjs`) |
| (4) Removal/relocation of schema-changing startup behavior | **END STATE; not fully achievable inside Job 2.6.2** | Requires the Stage 6 boundary work (relocate raw SQL `#6`/`#7`/`#10`, `20260921` collaboration, and `ensureSellerBusinessTables`) plus Job 2.6.2's own Gate 9 step 5 (`ensureAdminSystemTables` removal). §G must require it as a tracked end state, not claim it as done |
| (5) Other repository-supported boundary | **NONE SUPPORTED** | No other mechanism exists (B-map) |

- **Affected downstream.** §G scope; §12 invariants; Gate 1 entry conditions; Stage 6 reconciliation of the release boundary.

### G-RC-09 — Named approvals, operator tokens, and audit — classified out of §F/§G text

- **Evidence.** Stage 6 runbook (`:151-158` table rows PENDING: preflight dispositions, authorization comparison, monitoring/support owners, controlled cohort, rollback window, audit review); Gate 0 report §12; S6-03 §1 items 3–4; Task §6 final list.
- **Reconciled fact.** These are **Gate 1 entry conditions (d) and operational rollout prerequisites**, not §F/§G content and **not Gate 0 conditions**. Gate 0 is a read-only audit and can neither collect nor grant approvals, a release window, or a hosted-write flag. §F/§G may reference them as Gate 1 entry conditions but must not attempt to satisfy or discharge them.
- **Affected downstream.** Gate 1 entry scope (Gate 0 Report §12.3); Gate 1 opening; Stage 6 acceptance record.

## E. Required plan amendments (exact changes to Job 2.6.2; no unrelated sections rewritten)

Amendments below are complete replacement/insertion text. IDs map to findings: A-1←F-RC-01/02, A-2←F-RC-04/05, A-3←F-RC-01..07, A-4←F-RC-05/08 + G-RC-03..08, A-5←F-RC-10, A-6←all.

### A-1 — Replace §13 assumption 2 (`Corrected(4).md:1300`) with:

> 2. **Schema changes are delivered through the frozen release manifest and migration ledger (verified at HEAD `72b691b`, 2026-10-01).** Timestamped SQL in `scripts/migrations/` remains the file convention, but delivery runs through `scripts/release/apply-release-manifest.cjs` (`--verify` / `--apply` / `--reconcile`) against the frozen manifest `scripts/release/release-manifest.cjs`, recorded in `release_migration_history` (release artifacts) or `delivery_migration_history` (Delivery 2.12/2.13 artifacts, applied by their existing wrappers). Every Job 2.6.2 artifact (`scripts/migrations/<date>_job262_*.sql` + matching down file) must be added to the manifest as a new entry — new monotonic version, `ledger: 'release'`, `handledBy: 'runner'`, `allowReconcile: false`, SHA-256 recorded after freeze, read-only object checks per additive object — under a new manifest revision (the manifest's own rule: any edit to a listed file requires a new revision and new approvals). Artifacts already applied out-of-band (`#6`/`#7`/`#10`) enter only via `--reconcile` after their object checks pass. Hosted writes are refused by the runner until S6-02 evidence, named approvals, and the approved release window are recorded and a reviewed hosted-write control is enabled (`apply-release-manifest.cjs:149-152`); Gate 1 execution therefore additionally requires the release-control preconditions of §F.8. `--verify` and verify-mode boot are read-only and fail closed. **Verify at implementation start:** whether the hosted startup boundary is the verify-only control or the `154.3` Render carve-out (this is a hard precondition — if unresolved, no schema-changing release may be planned against the hosted service), and how files are applied in each environment (operator `--apply`; a Render pre-deploy command does not exist — `render.yaml:8-10` is commented and the Free plan disables the feature). §F.3 steps map to the convention 1:1 regardless.

### A-2 — Replace the §G Phase 1 "Tx" bullet (`Corrected(4).md:934`) with:

> - **Tx:** deliver the DDL as manifest artifacts per §F.8: `scripts/migrations/<date>_job262_*.sql` (+ down file) appended to `scripts/release/release-manifest.cjs` under a new revision with frozen SHA-256 checksums and read-only object checks; execution order is manifest order; each file keeps its own `BEGIN; … COMMIT;` — the runner executes files as-is and inserts the ledger row separately, so every statement must remain idempotent (a re-run after a ledger-insert failure is then safe); results are recorded in `release_migration_history` as `APPLIED` (not stdout/JSON artifacts); `--reconcile` is not available for these entries (`allowReconcile:false`). Exit requires post-apply `--verify` PASS.

### A-3 — Insert a new §F.8 after §F.7 (before §G), titled "§F.8 Release-manifest / migration-ledger delivery contract":

> ### F.8 Release-manifest / migration-ledger delivery contract
>
> **1. Two artifact classes.** (a) The five Store Hub workforce/registration prerequisites are already frozen manifest artifacts `#1`–`#5` (versions `2026093001`–`2026093005`, `allowReconcile:false`); they are delivered by the release runner before any code that depends on them and are **not** re-authored by Job 2.6.2. (b) Job 2.6.2's own Gate 1/Gate 9 DDL is delivered as `scripts/migrations/<date>_job262_*.sql` + matching down file, appended to the manifest under a **new revision** with fresh monotonic versions (continue the numeric series above `2026093008`), `ledger:'release'`, `handledBy:'runner'`, `allowReconcile:false`, and read-only object checks covering every additive object (table/column/index/constraint). No artifact may be applied before its manifest entry and checksum are frozen (SHA-256 of the file bytes).
>
> **2. Execution model (must be assumed exactly as implemented).** `apply-release-manifest.cjs --apply`: takes advisory lock `60320260930`; for each entry in manifest order — verifies the file hash, checks the ledger for version conflicts, executes the file **as-is**, then inserts an `APPLIED` row (`release_migration_history`). The ledger insert is a **separate** statement from the file's own transaction: keep `BEGIN; … COMMIT;` in every artifact file and every statement idempotent so a re-run after a ledger-insert failure is safe. `--verify` is read-only (file→manifest→ledger comparison + object checks). `--reconcile` is only for `allowReconcile:true` entries already applied out-of-band and only after their object checks pass; it must never be used for Job 2.6.2 artifacts. Delivery `#8`/`#9` remain delegated to the existing Delivery 2.12/2.13 wrappers and their `delivery_migration_history` ledger; do not duplicate them.
>
> **3. Production sequencing (hard ordering).** (i) Baseline reconciliation of the existing manifest — `--apply` `#1`–`#5` (objects currently absent in production), `--reconcile` `#6`/`#7`/`#10` (objects present, unledgered), verify `#8`/`#9` (already ledgered); (ii) `--verify` PASS; (iii) apply Job 2.6.2's new artifacts; (iv) `--verify` PASS; (v) only then deploy compatible application code. Step (i) requires the S6-02 evidence, named approvals, release window, and an enabled hosted-write control — the runner refuses otherwise (`apply-release-manifest.cjs:149-152`). Until step (i) completes, no verify-mode production boot can pass, and every hosted Render start must be treated as a schema operation (Stage 6 runbook rule).
>
> **4. Startup boundary dependency.** In verify-mode environments the startup chain (all 19 `ensure*` operations; see classification) does not run and `verifyReleaseRequirements()` must pass before the listener opens. In apply-mode environments the legacy chain still runs at every boot, including the unledgered raw SQL `#6`/`#7`/`#10` and the unversioned `ensureSellerBusinessTables()` backfill; that residual path is Stage 6 boundary work and must be recorded as such, not silently relied upon. Whether the hosted service runs verify or apply is governed by the startup-mode control — and by the unresolved `154.3` contradiction, which must be settled (A-6, C-29) before any schema-changing release.
>
> **5. Failure semantics.** Preflight/checksum failure = exit 1 before DB access; wrong target = exit 2; ledger conflict = abort (no partial apply claims); verify failure = exit 1; boot verification failure = process exit 1, listener closed (fail-closed); apply-mode startup failure = logged, listener still opens (fail-open — never claim fail-closed outside verify mode).
>
> **6. Verification and evidence.** Gate exit evidence = runner `--apply` output + post-apply `--verify` PASS output + boot verify PASS (in verify-mode environments) + object checks green + ledger rows readable; where the Stage 6 control requires T0/T1 fingerprints, use `scripts/release/fingerprint-database.cjs`. The Gate 8 migration verifier remains additive.
>
> **7. Rollback.** The runner has no rollback/down mode; `.down.sql` files are rehearsal-only and are not a production rollback path. Recovery is provider restore + redeploy, contingent on S6-02 evidence (currently HOLD); the previous-build fallback is unresolved (`0e35db7` fails the checksum/history expectations while still opening its listener). Gate 9 DROP steps additionally require a fresh backup.

### A-4 — Add to §G (Phases 1, 4/6, 7, 11-adjacent) and §A.5/§12:

> **A-4.1 (in the §G preamble, after the gate-mapping paragraph, `:930`).** Release-boundary preconditions, binding on every phase that deploys code: (a) the startup boundary decision of §13 assumption 2's verification clause is resolved and the boundary is **active on the deployed service** (evidence), before any schema-changing release — until then, treat every hosted Render start as a schema operation; (b) migrations for the phase are applied+ledgered (post-apply `--verify` PASS) before the code for that phase is deployed; (c) fail-closed behavior may be claimed only for verify-mode environments. Locate chain/resolver symbols by name (`runStartupDatabaseApplyChain`, `resolveStartupDbMode`), never by stale line numbers (C-24): current chain `server.cjs:3153-3173`, resolver `releaseControls.cjs:56-79`.
>
> **A-4.2 (in Phase 4, alongside the issuance cutoff, `:956-960`).** If the phase's deployed behavior depends on `users.auth_token_version` fencing, artifact `#4` must be applied+ledgered first and verification must assert the column exists (it is **absent in production today**).
>
> **A-4.3 (in Phase 11 scope, `:993`).** Replace "`server.cjs:3140-3156`" with "the startup reconciliation list (`runStartupDatabaseApplyChain()`, HEAD `server.cjs:3153-3173`)"; add: "removal of `ensureAdminSystemTables()` is permitted only when the deployed startup boundary no longer runs the legacy apply chain in production, or when the verify-mode boot is active — otherwise the removal cannot take effect in production."
>
> **A-4.4 (in §12 invariants, after invariant 4, `:1290`).** New invariant: "No gate that ships schema-dependent code may be deployed until its artifacts are applied+ledgered and verified on the target environment; no gate may claim fail-closed behavior unless the target environment boots in verify mode."

### A-5 — Add to §11 Rollback & Contingency (`:1233-1244`):

> - **New row — Manifest-runner recovery characteristics.** The release runner has no down/rollback mode; `.down.sql` files are rehearsal artifacts only and no production down-execution path exists (S6-03 R3). A failed or defective migration is recovered by provider restore + redeploy, which is contingent on S6-02 provider evidence (currently HOLD). The previous-build fallback is unresolved: the exact-HEAD `0e35db7` build is not an acceptable rollback target (Stage 6 runbook §5.4 — Delivery checksum/history mismatch while still opening its listener). Until a compatible previous build or approved rollback arrangement is recorded, a defective schema release means "freeze and roll forward", not "roll back".
> - **Amend the Gate 1 row.** "reverse statements" is a development/rehearsal action only; in production it is unavailable under current controls.

### A-6 — Correction record additions (append after C-26) and §14 conditions:

> - **C-27 — Assumption 2 superseded (manifest/ledger delivery).** The repository now contains an operator-run release-manifest/migration-ledger mechanism (`scripts/release/apply-release-manifest.cjs`, `release_migration_history`, `delivery_migration_history`). §13 assumption 2, the §G Phase 1 Tx bullet, and the C-04 "no persistent migration-audit table" clause are corrected accordingly (A-1, A-2, A-3). Gate 0's assumption-2 trigger is discharged by this reconciliation for §F/§G content, subject to C-29.
> - **C-28 — C-04 recording clause superseded (ledger exists).** C-04's *inventory* conclusion stands (F.4 item 5 remains direct DB queries; no new audit table for invites/codes). Its *recording* conclusion ("stdout PASS/FAIL + optional JSON artifact" as the only mechanism) is replaced by ledger recording for manifest artifacts.
> - **C-29 — Release-boundary contradiction (HEAD `72b691b`) — RESOLVED (2026-10-07, HEAD `fd3a00d`; originally blocking).** The committed Render→apply carve-out contradicted the committed `render.yaml` verify declaration, the committed `s6-e2e-validate.cjs` expectations, the `startupBoundary.cjs` documentation, and the adopted S6-03 control. §F/§G amendments must not be adopted, and Gate 1 must not open, until §A.5 remediation (i) or (ii) is recorded — **remediation §A.5(i) (code revert) has since been recorded and verified (§A.5): `resolveStartupDbMode()` strictly resolves Render/production to `verify` and rejects explicit `apply`; 9/9 startup-boundary tests pass.** This correction is **not** a planning change to §F/§G architecture — it is a release-control adoption decision, now closed in code.
> - **§14 condition 6 (new).** "At implementation start: re-verify §13 assumptions against the then-current HEAD (re-pin; the baseline moved twice during Gate 0/reconciliation — `178f4e4`→`8ddddad`→`72b691b`); resolve C-29; confirm the five prerequisites' ledger state and the `#6`/`#7`/`#10` reconciliation state on the target environment; and confirm the hosted startup mode actually in force (dashboard env vars are not repository-verifiable)."

> **Boundary scope note on C-29 (reconciled — removes the circular dependency).** In C-29, "§F/§G amendments must not be adopted, and Gate 1 must not open, until §A.5 remediation (i) or (ii) is recorded" is scoped as follows: what is gated is the amendments' **operative effect** — treating §G as the settled production startup policy, and opening Gate 1 / planning any hosted schema-changing release. **Adopting the amendment *text* into `Corrected(5)` (including recording C-29 itself as a condition) is Gate 0 blocker 2 of 2 and is *not* gated by C-29.** Gate 0 therefore never waits on Gate 1, and Gate 1 re-asks nothing of Gate 0 except the committed `Corrected(5)` artifact. *(Postscript 2026-10-07: §A.5(i) has since been recorded and verified at HEAD `fd3a00d`, so the operative effect C-29 gated is now released — §G may be treated as settled and Gate 1's C-29 condition is satisfied; see §A.5/§F/§H.)*

### A-7 — Explicitly NOT part of the plan amendments (recorded for Gate/ops owners)

Enablement of a Render pre-deploy command (Option A) if the plan tier changes; disabling/holding Auto-Deploy while the boundary is unresolved; enabling a Neon snapshot schedule; provider backup/restore evidence (S6-02); named operator/reviewer approvals; rollback-window approval; the Stage 6 relocation of raw startup SQL into the manifest. These are operational/Stage 6 actions, owned outside Job 2.6.2's planning text.

## F. Gate impact (explicit classification of every relevant condition)

**Boundary rule (reconciled — supersedes any earlier Gate 0 inventory).** **Gate 0 is strictly a read-only preflight baseline audit** (plan §A.5: `Gate 0 — Preflight + inventory (read-only) [no code change]`; plan §12: `inventory: F.4 items 1-7, env audit, backup taken`) with **exactly two blockers**: a fresh operational production backup (Gate 0 Report §7.4) and adoption of amendments A-1..A-6 into `Corrected(5)`. Everything write-enabling, approval-gated, release-windowed, or execution-dependent belongs **exclusively to Gate 1 entry**. **S6-02 is an external Stage 6 / Gate 1 hosted-rollout control**, not a Gate 0 input. The canonical side-by-side checklist is `Job_2.6.2_Gate_0_Preflight_Baseline_and_Verification_Report.md` §12.3.

**Reclassified out of Gate 0 (previously double-counted across both gate lists):** C-29 resolution → Gate 1 / release control; baseline re-pin and object re-checks → Gate 1 entry (b); prerequisite manifest execution (`--apply`/`--reconcile`/`--verify`) → Gate 1 entry (c); named reviewer approvals, release-window flag, hosted-write flag → Gate 1 entry (d); S6-02 provider restore rehearsal → Stage 6 hosted-rollout control. **None of these blocks Gate 0.**

| Condition | Classification | Basis (this report) |
|---|---|---|
| **Gate 0 — operational backup (Gate 0 Report §7.4; *not* S6-02)** | **HOLD / BLOCKED (unchanged)** | A fresh operational production backup of the migration target has not been taken: `pg_dump` was rejected by the stale `.env DATABASE_URL` password, the Neon API rejected `.env NEON_API_KEY` with HTTP 401, and no snapshot was created (Gate 0 Report §7.2–§7.3); the toolchain itself is proven (attempt 5). Read-only Neon inspection shows exactly one manual snapshot (`snap-spring-boat-anauml1s`, 2026-09-30, from production) and **no automatic snapshot schedule** (Appendix C.4). **What this row requires is an operational backup *asset* — a verified `pg_dump` file or a manual console snapshot — not a multi-branch provider restore rehearsal.** This condition is independent of this report's verdict and is not advanced, cleared, or reinterpreted by it. |
| **Gate 0 — plan amendments A-1..A-6 (this job's output)** | **OPEN — input delivered; adoption pending (Gate 0 blocker 2 of 2)** | §E specifies A-1..A-6 in full. Adopting them into the implementation plan advances it to `Corrected(5)` and closes Gate 0's second blocker. Adoption writes the amendment *text* — including C-29 recorded with its §A.5(i) resolution — and therefore does **not** require C-29 to be resolved (it now is). **With this row and the operational-backup row closed, Gate 0 = PASS; no other item blocks it.** |
| **Gate 1 — entry boundary (authoritative)** | **CLOSED (entry conditions defined, not yet met)** | Requires **exactly**: **(a)** target spec + amendments A-1..A-6 committed in `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md`; **(b)** baseline re-pinned to current HEAD `fd3a00d`; **(c)** baseline reconciliation executed in production — `--apply` artifacts `#1`–`#5`, `--reconcile` `#6`/`#7`/`#10`, `--verify` `#8`/`#9` → post-apply `--verify` **PASS**; **(d)** named reviewer approvals + release window set + hosted-write flag enabled in `apply-release-manifest.cjs`; **(e)** Job 2.6.2 DDL added to `release-manifest.cjs` as a new revision. **Plus** the C-29 release-boundary decision recorded per §A.5(i)/(ii) before any hosted schema-changing release — **now satisfied by §A.5(i) (verified 2026-10-07, HEAD `fd3a00d`), so C-29 no longer blocks Gate 1**. Nothing else is demanded; nothing from Gate 0's read-only audit is re-asked except the committed `Corrected(5)` artifact. |
| **C-29 / G-RC-01 — release-boundary contradiction** | **PASS — RECONCILED (option §A.5(i) committed and verified in code)**; a Gate 1 / release-control condition, *not* a Gate 0 condition | Originally: G-RC-01 (HEAD `72b691b` Render→apply vs committed `render.yaml`/`s6-e2e-validate.cjs`/`startupBoundary.cjs`/adopted S6-03). **Resolved and verified at re-review (2026-10-07, HEAD `fd3a00d`):** `resolveStartupDbMode()` (`releaseControls.cjs:56-71`) strictly resolves Render/production to `verify` and rejects explicit `STARTUP_DB_MODE=apply`; `startupBoundary.test.cjs` asserts this — 9/9 tests pass (§A.5). C-29 is **no longer an open Gate 1 blocker**; no provider evidence was required for this conversion. The row is retained as a Gate 1 / release-control condition, never counted against Gate 0. |
| **S6-02 — Stage 6 provider snapshot + restore rehearsal** | **EXTERNAL Stage 6 / Gate 1 hosted-rollout control — ON HOLD** | Governed by the user's **2026-10-01 no-cost Alpha directive** (`Delivery/Store_Hub_Revised_Technical_Implementation_Plan.md`: "do not make paid subscriptions or plan-restricted provider features prerequisites"). Blocked by the Neon **free-tier root-branch limit** (known provider error `root branches limit exceeded`; S6-03 §10.8 "BLOCKED before T0"). Applied at the hosted-write boundary — the runner refuses hosted `--apply`/`--reconcile` until S6-02 evidence, named approvals, and an approved release window are recorded (`apply-release-manifest.cjs:149-152`). **Decoupled from Gate 0**, which requires only an operational backup asset. |
| **Delivery runtime gates** | **PASS (unchanged: exactly 5, all CLOSED)** | Read-only production query of `delivery_runtime_gates` — unchanged by this task; no gate opened/closed by this report. |
| **Production migration baseline vs plan assumptions** | **FAIL (implementation prerequisite; a Gate 1 entry (c) input — not a new gate and not a Gate 0 condition)** | `release_migration_history` absent; `#1`–`#5` objects absent (`authority_model`, five tables, `auth_token_version`, lower-email index); `#6`/`#7`/`#10` present-unledgered; fencing latent (F-RC-06/09). Resolved only by Gate 1's production baseline reconciliation. |
| **Stage 6 hosted migration/rehearsal status** | **Unchanged: BLOCKED/HOLD (external to Gate 0)** | Stage 6 runbook rows (backup, rollout, approvals) unchanged; local rehearsals are not provider evidence; `0e35db7` not an acceptable rollback target. Owned by Stage 6 / Gate 1 hosted rollout — see the S6-02 row above; it is **not** a Gate 0 input. |
| **§F–§G planning reconciliation content** | **DELIVERED — Gate 0 input ready; §F–§G now RECONCILED (C-29 closed by §A.5(i) at HEAD `fd3a00d`)** | §C/§D/§E complete; no further evidence needed for the amendments themselves. The amendment text (A-1..A-6) may be adopted into `Corrected(5)` **now** — that is Gate 0 blocker 2 of 2. What C-29 gated — *treating §G as the settled production startup policy* and opening Gate 1 — is now unblocked: remediation §A.5(i) is committed and verified (§A.5), so §G may be treated as settled and Gate 1's C-29 condition is satisfied. **Circularity removed: neither gate waits on the other.** |

## G. Safety boundary (what this job did and did not do)

**No schema changes. No migrations executed (anywhere, including local). No application source changes. No database writes. No Render configuration changes. No production deployment. No Delivery gate changes. No commits.** No Neon branch or snapshot was deleted, created, or repurposed. The repository commit `72b691b` was authored by the user during this audit, not by this task.

**Read-only verification actions (all non-mutating):**

1. **Production read-only SQL** (Neon project `ancient-butterfly-78046931`, default branch `production` = `br-crimson-math-ani0tv6z`, database `neondb`) — statements were `SELECT`/`EXISTS` only (catalog lookups, `to_regclass`, `information_schema`, ledger reads, gate/row counts); no DDL, DML, `SET`, or transaction-control effects; no objects touched. Full statement log with timestamps in Appendix C.
2. **Neon metadata reads** — `describe_project`, `list_branches`, `list_snapshots`, `get_snapshot_schedule` (read-only API calls; confirmed 4 branches, 1 snapshot, empty schedule).
3. **Git reads** — `rev-parse`, `log`, `show`, `cat-file`, `hash-object`, `grep`, `ls-files`, `status`, `diff` (no index/worktree mutation).
4. **Local file reads/hashes** — `Get-FileHash` over the ten migration artifacts (all MATCH the frozen manifest), `Get-Item`/`Select-String` scans (read-only).
5. **One local `node -e`** to enumerate counts from `release-manifest.cjs` and `schemaCoverage.cjs` — both modules are pure declarations (no DB access at require time); it produced console output only.

**Filesystem change made by this job:** creation of this report file (untracked) — the single deliverable. Nothing else was written.

**Evidence of non-mutation.** Production queries returned catalog/ledger state only; the observed `now()` was `2026-10-01T13:47:49.168Z`; the ledger/gate/table inventory matched the Stage 6 evidence (no drift), and every statement in Appendix C is select-class. Git state after the job: `HEAD 72b691b`, `main`==`origin/main`, tracked worktree clean.

## H. Final verdict

> ### PASS — §F–§G RECONCILED

**Statement of resolution (re-review 2026-10-07, HEAD `fd3a00d`).** The original verdict rested on one contradiction with two committed halves:

1. Committed at original pin `72b691b`: `resolveStartupDbMode()` resolved Render (`RENDER=true`) to the legacy, fail-open `apply` startup chain by default and no longer rejected explicit `apply` on Render — with a committed unit test asserting exactly that (`releaseControls.cjs:56-79`; `startupBoundary.test.cjs:70-81`).
2. Committed at the same pin, plus the adopted Stage 6 control: `render.yaml:15-18` sets `STARTUP_DB_MODE=verify` and describes a fail-closed verify-only production boot; `startupBoundary.cjs:5` documents Render as a verify caller; `scripts/release/s6-e2e-validate.cjs:229-235` asserts Render→verify and Render+apply→reject; the S6-03 Release Control Definition (R1.2, §10.5, §10.7) and the Alpha Startup Verification Boundary document require verify-only fail-closed behavior; no repository document recorded the reversal (A.2).

**The contradiction is resolved.** Remediation **§A.5(i) (the code revert)** was executed and is verified at current HEAD `fd3a00d` (§A.5): `resolveStartupDbMode()` (`backend/src/database/releaseControls.cjs:56-71`) now strictly resolves both production and Render (`RENDER=true`) to **`verify`**, and explicitly rejects `STARTUP_DB_MODE=apply` in any production/hosted context with an error — fail-closed. `backend/src/database/__tests__/startupBoundary.test.cjs` asserts `resolveStartupDbMode({ RENDER: 'true' }) === 'verify'` and the `apply` rejection; execution evidence at re-review: **9/9 passing tests**. Code, `render.yaml`, `startupBoundary.cjs`, `s6-e2e-validate.cjs`, and the adopted S6-03 control now state one policy, so §G — the central question of whether a Render start may run schema-changing DDL/backfills in production and whether production boot is fail-closed — is certified as reconciled to a single adopted boundary: verify-only, fail-closed. No Stage 6 document updates or carve-out adoptions were needed (the codebase was restored to the committed policy), and no new provider evidence was required for this conversion.

**Explicitly preserved states (do not collapse).**

- **Gate 0 operational-backup control remains HOLD/BLOCKED** on its own terms (fresh §7.4 `pg_dump`/manual snapshot not yet taken; one prior manual snapshot; no schedule). This verdict neither clears nor worsens it. **S6-02 is not this control** — it is an external Stage 6 / Gate 1 hosted-rollout control and does not sit on Gate 0.
- **Gate 1 remains CLOSED** until its full operational entry conditions are satisfied (§F: `Corrected(5)` committed, baseline re-pinned, production baseline reconciliation, named approvals + release window + hosted-write flag, Job 2.6.2 DDL on a new manifest revision). No implementation is authorized by this report; no schema/source/runtime change may cite it. The C-29 release-boundary condition within those entry conditions is now satisfied by §A.5(i); the others are unchanged.
- **Delivery runtime gates remain CLOSED (5/5).** No deployment occurred.
- **This is not a HOLD.** The reconciliation work is finished and the former blocking condition is resolved in code.

**Conversion path — executed.** Recording remediation §A.5(i) (revert) converts this verdict to **PASS — §F–§G RECONCILED** on re-review without new provider evidence, because the §F determination, the startup classification, the dependency ordering, and all plan amendments were already settled; that conversion is hereby recorded (§0, §A.5, §F). **Gate 0 is unaffected by that conversion**: it still needs exactly its own two actions (fresh operational backup + adopting A-1..A-6 into `Corrected(5)`), and S6-02 remains outside it. **Gate 1** still requires its full entry boundary — `Corrected(5)` committed, baseline re-pinned to `fd3a00d`, production baseline reconciliation `--apply`/`--reconcile`/`--verify` → post-apply `--verify` PASS, named approvals + release window + enabled hosted-write flag, Job 2.6.2 DDL on a new manifest revision — with the C-29 decision now recorded as §A.5(i), and S6-02 carried at the hosted-write boundary as a Stage 6 control.

*End of report — Job 2.6.2 §F–§G Migration/Release-Control Reconciliation — evidence recorded 2026-10-01, Asia/Manila.*

---

## Appendix A — Evidence index (primary citations)

**Repository state.** HEAD A: `8ddddad…` ("Update 154.2", dirty state §A.1). HEAD B (final): `72b691b…` ("Update 154.3", 2026-10-01 21:47:20 +0800), `main`==`origin/main`, tracked worktree clean. Commit chain: `72b691b`←`8ddddad`←`178f4e4`←`a1c10a8`←`ca23786`←`243a369`←`0e35db7`. Dirty→commit blobs: `releaseControls.cjs` `c8f0c32…`→`8e2f233…`; `startupBoundary.test.cjs` `2b63ce0…`→`7e7f71a…`.

**Release-control machinery (committed).** `scripts/release/release-manifest.cjs` (`:7-16` rules, `:19` RELEASE_ID, `:27-145` ten artifacts, `:147-153` extra checks, `:155-181` mutations); `scripts/release/apply-release-manifest.cjs` (`:31` advisory lock, `:34-51` args, `:53-68` ledger row I/O, `:70-116` apply, `:117-131` reconcile, `:133-177` main incl. `:149-152` hosted refusal, `:156-162` verify, `:170-173` post-apply verify); `backend/src/database/releaseControls.cjs` (`:17-19` paths/table, `:21-30` ledger DDL, `:42-54` hash preflight, `:56-79` resolver — fact 1, `:144-201` verify path); `backend/src/database/startupBoundary.cjs` (`:7-41`, `:48-59`); `backend/src/database/schemaCoverage.cjs` (242 checks; `:3-35` purpose; `:88-499` builder); `backend/src/database/applyDeliveryFoundationMigration.cjs`, `applyDeliveryDomainMigration.cjs`; `scripts/release/{fingerprint-database,s6-e2e-validate,build-compliant-baseline,probe-coverage,drop-test-schema}.cjs`; `_s603_boot_smoke.cjs`; `_s603_*.json`; `backend/src/database/__tests__/startupBoundary.test.cjs`; `.github/workflows/ci.yml:112-123,125+,238-245`; `package.json:49-53`.

**Application/startup.** `server.cjs`: `:23-28` imports; `:641-716`; `:723-845`; `:847-851`; `:853-855`; `:1077-1261`; `:1263-1279`; `:1281+`; `:1354+`; `:1463+`; `:1689+`; `:1778-1790`; `:3153-3173` apply chain; `:3175-3200`; `:3202-3211`; `:3213-3219`; `:3221-3248` (listener/exit). `backend/middleware/auth.cjs:86,98,235`. `schema.sql:37,68,84`. `render.yaml:5-18`. `Dockerfile:32-42`.

**Migrations.** `scripts/migrations/20260927_store_hub_workforce_foundation.sql` (BEGIN/COMMIT, `authority_model`, 4 new tables + audit); `…registration_stage2.sql`; `…stage2_verification.sql`; `…registration_verification_recovery.sql` (`auth_token_version`); `…workforce_lifecycle.sql` (duplicate-email guard; lower-email unique; invitation phone); down-file pairs; `20260921_job28_collaboration.sql`; `20260928_store_hub_business_data_stage4.sql`; `20260929_store_hub_product_catalog_stage4.sql`; `20260929_delivery_decline_contact_stage5.sql`; `20260925_job212/job213*.sql`.

**Documents.** Plan: `Job_2.6.2_…_Corrected(4).md` (`:66-112`, `:762-927`, `:928-1020`, `:1233-1244`, `:1247-1291`, `:1295-1317`, `:1320+`, `:1397-1402`; C-04 at `:851/:934/:958`). Job 2.6.1 spec: `docs/Job_2.6.1_Admin_Authorization_Model.md:1283-1331` (§21.2). Stage 6 (untracked): `Delivery/Store_Hub_Stage_6_Preflight_Status_Report.md`; `Delivery/Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md` (`:28-29`, §5.4 `:160-164`); `Delivery/Store_Hub_Stage_6_S6-03_Release_Control_Definition.md` (`:4-15`, `:324-330`, Appendix A); `Delivery/Store_Hub_Alpha_Startup_Verification_Boundary.md`. Gate 0 report: `Job_2.6.2_Gate_0_Preflight_Baseline_and_Verification_Report.md`.

---

## Appendix B — Absence-claim search scope and results

All searches performed against the repository at `72b691b` (tracked files via `git grep`; documents via `Select-String`/`search_codebase` with exclusions `node_modules`, `dist`, `coverage`).

| Claim | Scope | Terms | Result |
|---|---|---|---|
| B.1 No Job 2.6.2 migration artifacts exist | `scripts/migrations/` listing + repo-wide tracked grep + docs scan | `job262` | Only plan/Gate-0 document references (plan §F.3/§G wording); **no `*job262*` SQL file exists**; no `admin_enrollments` DDL file |
| B.2 `admin_enrollments` has no repository implementation | repo-wide tracked grep | `admin_enrollments` | Only 4 files: plan, Job 2.6.1 spec, `scripts/promote-admin.cjs`, `scripts/provision-pa-enrollment.cjs`; **no schema/server/routes/tests** |
| B.3 No Render pre-deploy migration command | `render.yaml`, `Dockerfile`, `.github`, `package.json` | `preDeployCommand`, `pre-deploy`, `apply-release-manifest` | Only `render.yaml:8-10` (commented) and `package.json:49-51` (manual npm scripts); Dockerfile has no migration step; CI baseline uses the runner **local-disposable only** (`ci.yml:112-123`) |
| B.4 CI/CD does not deploy or apply to hosted environments | `.github/workflows/ci.yml` (full read) | `manifest`, `migration`, `release`, `apply` | Only the baseline-provisioning step (local disposable); deployment-gate job echoes a notice; no hosted apply/deploy wiring |
| B.5 No repository record of the `154.3` release-control reversal | root+`Delivery/`+`docs/` markdown scanned; file-mtime scan for anything modified after 21:40 local | `154.3`, "restores Render uptime", `apply/serve` | **Zero hits**; all Stage 6 docs predate the commit (A.2) |
| B.6 Plan does not reference the manifest/runner/ledger | plan file | `apply-release-manifest`, `release_migration_history`, `release-manifest`, `release:apply`, `release:verify`, `manifest` | **Zero hits** |
| B.7 Plan does not reference the five prerequisite migrations | plan file | `20260927`, `store_hub_*` (5 names), `authority_model`, `auth_token_version`, `idx_users_email_lower` | Only `auth_token_version` (as an assumed-existing mechanism, B2.6/B2.16 — F-RC-09); no references to the five files/tables |
| B.8 No automatic snapshot schedule configured | Neon API | `get_snapshot_schedule` (production branch) | `{"schedule":[]}` — empty |
| B.9 No workforce/registration objects in production | Neon read-only catalogs | `to_regclass`, `information_schema` | All absent (see Appendix C) |

## Appendix C — Read-only production verification log (non-mutating)

**Target:** Neon project `ancient-butterfly-78046931` ("TrustNest", Free plan), default branch `production` = `br-crimson-math-ani0tv6z`, database `neondb`. **Observed at:** `2026-10-01T13:47:49.168Z` (server `now()`), plus metadata reads at ≈13:47–13:52Z. **Statement class:** `SELECT`/`EXISTS` only; no writes; no schema/data changes; no transaction side effects beyond read rollbacks.

**C.1 Object presence (`to_regclass` / `information_schema`).** Absent in production: `store_hub_setup_invitations`, `delivery_worker_memberships`, `business_manager_recovery_credentials`, `store_hub_audit_events`, `store_hub_business_registrations`, `store_hub_business_verification_documents`, `store_hub_owner_email_verification_tokens`, `store_hub_manager_recovery_cases`, `admin_enrollments`, **`release_migration_history`**; `business_memberships.authority_model`; `users.auth_token_version`; `admin_assignments.enrollment_id`; `idx_users_email_lower_unique`. Present: `delivery_migration_history`, `store_hub_product_catalog`, `store_hub_payout_destinations`, `store_hub_payout_change_requests`, `store_hub_payout_events`, `products.product_origin`, `products.business_id`, `delivery_assignments.decline_contact_phone`; `users.email` is `NOT NULL` (`is_nullable='NO'`) with only `users_email_key` on email; `admin_assignments` guards present as `idx_one_active_per_admin` and `idx_one_active_team_leader_per_team` (plus team/role indexes).

**C.2 Ledgers and gates.** `delivery_migration_history`: 2 rows — `2026092501 / 20260925_job212_delivery_foundation.sql / 2026-09-25T15:02:36.499Z`; `2026092502 / 20260925_job213_delivery_domain.sql / 2026-09-25T15:02:37.243Z`. `delivery_runtime_gates`: exactly 5 rows, all `CLOSED` (`CAPABILITY_MANAGEMENT`, `DELIVERY_COMPLETION`, `EVIDENCE_RETENTION`, `EXTERNAL_PROVIDER_AUTHENTICATION`, `MULTI_SELLER_DELIVERY`).

**C.3 Identity/row inventory (aggregate only).** `users`: 20 total; 8 admins; 8 with `admin_employee_id`; 8 valid `^[0-9]{6}$`. `admin_assignments`: 0 rows (0 ACTIVE). `admin_invites`: 0 rows. `admin_codes`: 16 rows.

**C.4 Provider backup state.** Branches: 4 (`production` default; `alpha`; `trustnest-stage6-pristine-startup-20260930`; `trustnest-stage6-snapshot-restore-check-20260930` — the latter retains `restore_status:"finalized"`, `restored_from:"snap-spring-boat-anauml1s"` from the 2026-09-30 incident; no branch was created/modified by this task). Snapshots: exactly 1 manual (`trustnest-stage6-pre-migration-2026-09-30`, `snap-spring-boat-anauml1s`, created 2026-09-30T06:27:05Z, full size ≈39.4 MB). Schedule: empty.

**C.5 Frozen-artifact integrity (local read-only).** SHA-256 of all ten manifest artifacts recomputed: **10/10 MATCH** the frozen manifest values (workforce foundation, registration stage2, stage2 verification, recovery, lifecycle, business data stage4, product catalog stage4, job212, job213, stage5 decline contact).

---

## Appendix D — Stage 6 documented conditions → disposition (task §6)

| # | Documented condition | Disposition | Notes |
|---|---|---|---|
| 1 | Five workforce/registration tables absent from production | **§F (delivery state) + implementation prerequisite + Gate 1 precondition** | Independently re-verified read-only (C.1); they are manifest `#1`–`#5`; delivery = runner `--apply` (blocked by hosted-write refusal) |
| 2 | `business_memberships.authority_model` absent from production | Same as #1 | Object check of artifact `#1`; re-verified read-only |
| 3 | Five prerequisite migrations rehearsed in the isolated environment | **Implementation prerequisite / rehearsal evidence — not backup evidence** | Rehearsal parity remains a Gate 1 planning item (Gate 0 assumption 3); does not substitute S6-02 |
| 4 | Stage 4/5 raw SQL not represented in the Delivery migration ledger | **§F (reconcile entries `#6`/`#7`/`#10`, R1.4) + §G (startup execution path, F-RC-08)** | Correctly a "release" ledger domain, not Delivery; reconciliation pending in production |
| 5 | `ensureSellerBusinessTables()` remains unversioned DDL/backfill | **§G (classification #13) + Stage 6 boundary work** | Relocation/ledgering is Stage 6 scope; Job 2.6.2 must not assume it is inert |
| 6 | Delivery 2.12/2.13 use checksum/history wrappers | **§F (delegation pattern — no change)** | Manifest `#8`/`#9`; wrapper mechanics verified; production rows present |
| 7 | Current Render deployment has no pre-deploy migration command | **§G (Option C only; operational sequencing) + later ops (Option A enablement)** | Free plan disables the feature (Stage 6 inspection); `render.yaml:8-10` commented |
| 8 | Startup opens listener before startup DDL/migration work | **§G (deployed-vs-HEAD; boundary activation precondition) + Gate 1 evidence condition (not Gate 0)** | Fixed in HEAD code; not active on the hosted service; entangled with G-RC-01 |
| 9 | Production effects of the existing deployment not fully fingerprinted | **Operational rollout / UNKNOWN (cannot be resolved from the repository)** | Stage 6 R2 T0/T1 process + runbook rows; remains unresolved |
| 10 | Local rollback rehearsal does not establish a valid production rollback target | **§F/§G rollback assumptions (F-RC-10, A-5) + Gate 1 precondition + unresolved item** | `0e35db7` incompatible; provider-restore path depends on S6-02 (Stage 6 control) |
| 11 | Named operator/reviewer approvals outstanding | **Gate 1 entry conditions (d) + operational rollout (G-RC-09) — never Gate 0** | Not §F/§G text; referenced as Gate 1 entry conditions only |
| 12 | (Found this job) `release_migration_history` absent in production | **§F (F-RC-06) + Gate 1 precondition** | New read-only fact; fixes the production sequencing requirement |
| 13 | (Found this job) `users.auth_token_version` latent in production | **Implementation prerequisite for fencing-dependent gates (F-RC-09, A-4.2)** | Plan B2.6/B2.16 assumption corrected |
| 14 | (Found this job) Committed Render→apply carve-out contradicts committed verify-only control | **C-29 — release-control decision (§A.5; G-RC-01); carried at Gate 1 / release control, not Gate 0** | Originally the material contradiction behind this report's FAIL verdict; **resolved by §A.5(i) (code revert) verified at HEAD `fd3a00d` — no longer open**; a read-only Gate 0 recorded it, a write-authorizing change closed it |

## Report status and next actions

### 2026-10-13 status and hosted-recovery control amendment

The earlier Gate 0 `HOLD/BLOCKED` statements in this report are superseded by the later Gate 0 report §12 and Gate 1 re-pin record: Gate 0 passed after the 2026-10-07 operational `pg_dump` asset was recorded and plan amendments were committed. The Gate 0 dump's successful `pg_restore --list` proves archive readability, not a restore rehearsal.

Per the user's 2026-10-13 direction, a fresh production-target `pg_dump` followed by a successful isolated local restore is accepted instead of the Neon provider-branch restore prerequisite for the bounded Store Hub registration-schema remediation release. The substitute requirements and scope are in [Store Hub Hosted Release pg_dump Recovery Amendment](Delivery/Store_Hub_Hosted_Release_PgDump_Recovery_Amendment_2026-10-13.md). S6-02 remains ON HOLD/BLOCKED for broader Stage 6; this amendment does not pass Stage 6, authorize a hosted write, or change other Gate 1 conditions. Hosted writes still require the exact release-bound evidence envelope and reviewed authorization enforced by `scripts/release/apply-release-manifest.cjs`.

1. **For the plan owner (Gate 0 blocker 2 of 2):** adopt amendments A-1..A-6 into the Job 2.6.2 implementation plan, producing `Job_2.6.2_Admin_Registration_Implementation_Plan_Corrected(5).md`; do not rewrite unrelated sections. This is a Gate 0 action and does **not** require C-29 to be resolved first (it now is).
2. **For the release-control owner (Gate 1 / release control — not Gate 0):** ~~record the C-29 decision — §A.5(i) revert or §A.5(ii) formal adoption with the named file updates~~ **DONE: §A.5(i) (revert) was executed and verified at HEAD `fd3a00d` (§A.5) — `resolveStartupDbMode()` enforces verify-only fail-closed startup on Render/production and rejects explicit `apply`; 9/9 tests pass.** With C-29 closed, §G is settled and no schema-changing Job 2.6.2 release may be planned against the hosted service **until Gate 1's remaining entry conditions (§F) are met**.
3. **On completion of (2):** this report converts to PASS — §F–§G RECONCILED on re-review; no new provider evidence is required for that conversion. **This re-review (2026-10-07) is that completion: the verdict is now PASS — §F–§G RECONCILED (§0, §H).**
4. **Independent of both:** **Gate 0 remains HOLD/BLOCKED on exactly two actions** — (a) fresh operational production backup per Gate 0 Report §7.4 and (b) amendments A-1..A-6 adopted into `Corrected(5)` — after which Gate 0 = PASS. **S6-02 is not a Gate 0 item**; it stays an external Stage 6 hosted-rollout control ON HOLD under the 2026-10-01 no-cost Alpha directive. **Gate 1 remains CLOSED** until its own entry boundary is met: `Corrected(5)` committed, baseline re-pinned to `fd3a00d`, production baseline reconciliation (`--apply` `#1`–`#5`, `--reconcile` `#6`/`#7`/`#10`, `--verify` `#8`/`#9` → post-apply `--verify` PASS), named approvals + release window + enabled hosted-write flag, Job 2.6.2 DDL on a new manifest revision, and C-29 recorded (**satisfied — §A.5(i) verified at HEAD `fd3a00d`**). Canonical checklist: Gate 0 Report §12.3.

*End of appendices.*

