# Store Hub Stage 6 — S6-03 Release Control Definition (Draft for Review)

**Date:** 2026-09-30 (Asia/Manila)  
**Status:** Review disposition recorded 2026-09-30 — approved as recommended (§8). Controls R1–R4 are adopted policy for the next release and their implementation is recorded in §10. This document still does not authorize any production deployment, migration, or write; Stage 6 does not advance until §7 is satisfied.  
**Related records:** [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md); [Stage 6 Rollout and Legacy Retirement Runbook](Store_Hub_Stage_6_Rollout_and_Legacy_Retirement_Runbook.md); [Revised Technical Implementation Plan](Store_Hub_Revised_Technical_Implementation_Plan.md), Stage 6 gate.  
**Boundary statement:** S6-02 was placed ON HOLD by the user on 2026-10-01, then explicitly resumed for controlled restore attempts on 2026-10-02. Neon rejected both the Multi-step fresh restore and the One-step restore against the non-default restore-check branch with `Request failed: root branches limit exceeded`; no fresh branch or T0 fingerprint was produced. S6-02 is BLOCKED pending provider capacity resolution. Production readiness and S6-03 remain BLOCKED. Delivery runtime gates remain CLOSED and the frozen roadmap is unchanged.

## 1. Purpose

S6-03 is blocked by four unresolved release controls. This document defines them, the evidence each requires, and the review decisions needed to adopt them. Implementing any resulting change (code, blueprint, or tooling) is a separate, explicitly authorized work item; this draft does not perform or schedule that work.

1. **Production data effects are UNKNOWN.** The deployed release (commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf`, Render deployment `dep-dauf9h3bc2fs73cj303g`) ran an application startup DDL/backfill chain against production with no captured before/after fingerprint, so its row-level effects cannot be attested.
2. **The startup migration boundary is not separated.** The application opens its listener before running DDL, and the chain fails open — a migration error is logged but the service keeps serving and the health endpoint still reports healthy.
3. **Rollback controls are not approved.** There is no named rollback owner, approved window, or accepted procedure; down migrations are not a production rollback path.
4. **Named operator/reviewer approvals are absent.** The Stage 6 acceptance record has no names, and the gate requires approved controls before any hosted write.

## 2. Verified repository state (read-only, 2026-09-30, Asia/Manila)

Everything in this section was verified against the local checkout. Hosted statements are quoted from the [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md) and are marked as such.

### 2.1 Source freeze

- `HEAD` = `0e35db7127f18a1f3d8ff604ed2394784d5401bf` on `main` ("Update 152", authored 2026-09-30 19:34:13 +0800) — the same SHA the preflight records as deployed by Render `dep-dauf9h3bc2fs73cj303g`.
- `git show --check HEAD` reports no whitespace errors.
- The working tree contains pre-existing local modifications that must be preserved and excluded from any release: `docs/Job_2.6.1_Admin_Authorization_Model.md` and `scripts/promote-admin.cjs`, plus untracked documentation. No tracked file was modified while preparing this definition.

### 2.2 Manifest checksum verification

The ten tracked schema artifacts named in the preflight manifest were re-hashed locally on 2026-09-30. All ten SHA-256 values match the frozen record exactly, so the manifest content is unchanged in this checkout:

| Order | Artifact (`scripts/migrations/`) | SHA-256 | Applied today by |
|---|---|---|---|
| 1 | `20260927_store_hub_workforce_foundation.sql` | `3862f6a65ceda6338adab2566e06db95abefd2c5ab069e608d6a88a02b84b2e4` | Operator step (not invoked by startup; prerequisite) |
| 2 | `20260927_store_hub_registration_stage2.sql` | `abf58119d2cbfef446464f866fc331549f8d4f582eae627da6b34fd41b637329` | Operator step (prerequisite) |
| 3 | `20260927_store_hub_stage2_verification.sql` | `25d8f790937979dbbfa44e6de68ad7286bcfaf36a65914a56ec099735bd1650c` | Operator step (prerequisite) |
| 4 | `20260927_store_hub_registration_verification_recovery.sql` | `9648f5be30773573fbd66b7c8cb0f612f892922e938b41c3708a4aff73707e00` | Operator step (must follow #3; prerequisite) |
| 5 | `20260927_store_hub_workforce_lifecycle.sql` | `e147024769edd480eb70460901e64ac50aa5b891410b4c351c332e790c521401` | Operator step (prerequisite) |
| 6 | `20260928_store_hub_business_data_stage4.sql` | `da561067d71c33f999cbb8a060f08c11c29ad42e1654e0ebb8e8f1b3346edf3f` | Application startup; unledgered |
| 7 | `20260929_store_hub_product_catalog_stage4.sql` | `468310dbbe925fb3957180fa65d72943aec9cf55d17c70117c9079e2ceba3a3b` | Application startup; unledgered |
| 8 | `20260925_job212_delivery_foundation.sql` | `f132ae2812927d23681ab8b127d0e7f2e78bbe2271c7e2739c0b53c3f034bb64` | Startup wrapper; ledgered (`delivery_migration_history` version `2026092501`) |
| 9 | `20260925_job213_delivery_domain.sql` | `62ec8f1d7b9e006d0555aac1dea914ce3c41810ced79062a60e1a8e70c564aa2` | Startup wrapper; ledgered (version `2026092502`) |
| 10 | `20260929_delivery_decline_contact_stage5.sql` | `066a90cc821e4bc0a426730d72577df5bd3b4f68ceb189e3f5bb4876c6d36597` | Application startup; unledgered |

Down-migration files exist for items 1–5 only. They are rehearsal artifacts, not a production rollback path:

| Down file | SHA-256 |
|---|---|
| `20260927_store_hub_workforce_foundation.down.sql` | `82408d470546b7bd61c95e6ad457c293a26003d9cc852bb35d3d065006535b9a` |
| `20260927_store_hub_registration_stage2.down.sql` | `04f54ab23c89de29538b59597c7b177131851b68c15869e0da57c4b5479f756a` |
| `20260927_store_hub_stage2_verification.down.sql` | `cb00287b68d94b6141479ac107d0f66c9f75a625e6f32cc3f46fb1967274c672` |
| `20260927_store_hub_registration_verification_recovery.down.sql` | `61e10c5219618f35254ffcbf400f83e25873168d273b9dc41d39c3f33318cf12` |
| `20260927_store_hub_workforce_lifecycle.down.sql` | `852ad53ec690b69bbe0340011e6662224e828dc83a809aafb3c60941e75d0e79` |

Items 6, 7, and 10 have no down file and no explicit `BEGIN`/`COMMIT` wrapper (preflight static review).

### 2.3 Observed startup boundary (`server.cjs`, 3,253 lines)

- `server.listen(PORT, ...)` opens at line 3148. The DDL/backfill chain runs **inside** the listen callback: `db.query('SELECT 1').then(async () => { ... })` (lines 3158–3209), with `.catch(...)` (lines 3210–3214) that only logs `Database: ... failed`. The process keeps running and serving after a migration error.
- Observed chain order (lines 3160–3178): `ensureUserProfileColumns`, `ensureProductColumns`, `ensureMessageColumns`, `ensureOrderTrackingLocationTable`, `ensureOrderCheckoutKeyColumn`, `ensureP15AuthorizationSchema`, `ensureFeedbackTable`, `ensureTrustSystemTables`, `ensureAdminSystemTables`, `ensureCollaborationTables`, `ensureEscrowFinancialTables`, `ensureGoogleOAuthColumns`, `ensureSellerBusinessTables`, `ensureStoreHubBusinessDataStage4` (#6), `ensureStoreHubProductCatalogStage4` (#7), `ensureDeliveryFoundationTables` (#8 then #9), `ensureDeliveryDeclineContactStage5` (#10), `ensureSellerOnboardingTables`, `ensureTrustedDevicesTable`; then background jobs and the readiness logs (lines 3195–3207).
- The five workforce/registration prerequisites (#1–#5) are **not invoked** by startup.
- `ensureDeliveryFoundationTables()` (lines 851–855) delegates to `applyDeliveryFoundationMigration` and `applyDeliveryDomainMigration`, which already implement the ledgered pattern: advisory lock `21220260925`, `delivery_migration_history` (version, name, `checksum_sha256`, `applied_at`), checksum match required on re-run, monotonic version enforcement, five runtime gates verified CLOSED, and a transaction around the SQL plus ledger insert. This is the in-repo precedent a release runner should reuse or generalize.
- The Stage 4/5 ensures (lines 1261–1277) read the raw SQL file and execute it on every boot with no ledger entry, no advisory lock, and no explicit transaction.
- Health: `GET /api/health` calls `dbOk()` (lines 569–571), which is only `SELECT 1`. A failed migration chain does not affect the health result.
- The three reviewed startup backfills are predicate-guarded at `0e35db7`: `ensureUserProfileColumns` (seller_type lines 688–695, preferred_currency 696–701, admin_role 702–708) and `ensureProductColumns` (currency/price lines 1318–1329) update only rows whose target values differ.

### 2.4 Deploy pipeline facts

- `render.yaml`: `plan: free`, `buildCommand: npm ci && npm run build`, `startCommand: node server.cjs`, `healthCheckPath: /api/health`, and no pre-deploy command.
- CI (`.github/workflows/ci.yml`) runs on every branch push and pull request. Its trailing `deployment-gate` job only echoes that "Render deployment remains an explicit external action" — CI itself does not deploy. The current Render auto-deploy setting is not recorded anywhere in the repository and must be captured at the next preflight.
- Render provider semantics (documentation fetched 2026-09-30): pipeline order is build → optional pre-deploy → start. "Your pre-deploy command fails or times out (after 30 minutes)" is one of the conditions under which "Render cancels a build", so a failing pre-deploy command prevents the new version from going live. For zero-downtime deploys, "If any new instance fails to become healthy during this process, Render cancels the entire deploy and reverts to instances running the previous version of your service." Free web services "don't support the following features of paid compute plans: Scaling beyond a single instance, Persistent disks, Edge caching, Running one-off jobs, Shell access via SSH or the Render Dashboard." The same page does not list pre-deploy commands among the excluded features, but availability on the current `free` plan must be confirmed in the Render dashboard before Option A in §3.3 is adopted.

## 3. Control R1 — Controlled startup and migration boundary

### 3.1 Defect being controlled

A Render start, restart, or auto-deploy of the current source is simultaneously an unreviewed schema operation and a potential data mutation: the listener opens first, DDL runs afterwards, errors are swallowed, and the health endpoint cannot distinguish "fully migrated" from "database reachable". The runbook already states the rule this control enforces: "Treat a Render start/restart as a schema operation until the release boundary is explicitly approved."

### 3.2 Required end-state properties

- **R1.1 Fail-closed release.** A release must not serve traffic unless every artifact in its frozen manifest is either verifiably already applied or successfully applied in that release. Any failure (SQL error, checksum mismatch, ledger drift, missing prerequisite) aborts the release before traffic switches, leaving the previous version live.
- **R1.2 Verify-only application boot in production.** `node server.cjs` must no longer run unreviewed DDL/backfills against production. Startup verifies the required schema/ledger state and refuses readiness on any gap. The listener-before-DDL ordering and the fail-open `.catch` are removed as part of the implementing change.
- **R1.3 Single-writer, checksummed manifest application.** All production schema artifacts are applied by one runner under an advisory lock, in manifest order, each recorded in a migration ledger (name + SHA-256 + applied_at + operator/release identity). Re-runs are idempotent; a mismatch aborts; version monotonicity is enforced. The Delivery 2.12/2.13 wrappers are the in-repo precedent and should be reused or generalized, not duplicated.
- **R1.4 Manifest completeness and one-time reconciliation.** The frozen manifest (Appendix A) is the single list of artifacts. Prerequisites #1–#5 are operator-applied before the code release that depends on them. `delivery_migration_history` currently records only #8 and #9, while #6, #7, and #10 were applied out-of-band by earlier startup boots; the first controlled release must include a **reviewed baseline reconciliation** that records production reality with the preflight's catalog evidence as its basis — after which every new artifact is ledgered normally. No fabricated apply history.
- **R1.5 Declared mutations.** Every manifest entry capable of mutating rows must be declared with its predicate and expected effect (for example, the guarded no-op backfills, and the `LEGACY` defaulting of existing membership rows from #1). Candidate counts for each declared mutation are captured at T0 (§4); a non-zero count must be pre-approved or the release stops.

### 3.3 Candidate arrangements (choose at review)

| Option | Mechanism | Strengths | Constraints |
|---|---|---|---|
| **A — Render pre-deploy command** | Add the pre-deploy command (Render Blueprint field `preDeployCommand`; confirm exact spelling and plan availability against Render's reference and dashboard at implementation time) running the manifest runner; the application boots verify-only | Schema completes before the new version goes live; a failed pre-deploy cancels the build per provider documentation; closest to a provider-supported migration path | Availability on the current `free` plan must be confirmed first; pre-deploy runs on build-pipeline compute (pipeline minutes, 30-minute timeout) |
| **B — Code-only closed listener** | No provider feature: restructure `server.cjs` so migration/verification completes before `server.listen()`; production defaults to verify-only; non-zero exit on drift; Render cancels the deploy when the new instance fails health | Works on any plan; removes the fail-open boundary entirely; no provider dependency | Largest change to the serving path; rehearsal must prove fail-closed behavior end to end |
| **C — Operator-run migration step** | Operator applies the manifest with the reviewed runner from a controlled machine, records the ledger, then deploys verify-only code | Strong human control and approval capture | Manual step; operator holds credentials; not executable from the Render dashboard on the current plan (free instances do not support one-off jobs or shell access) |

**Recommendation for review:** adopt **B as the minimum enforceable control** (no provider-plan dependency), adopt **A as an optimization if the plan supports it**, and use **C for the operator-applied prerequisites** until A is proven. The options combine: prerequisites via C, then A or B for every release afterwards.

### 3.4 Rehearsal evidence required before production use

On a disposable PostgreSQL database (existing tooling: `TEST_DATABASE_URL` local `trustnest_test`; verifier `scripts/verify-store-hub-postgres.cjs`), demonstrate and record:

1. Manifest applied in order with ledger entries and checksums; immediate re-run is a no-op.
2. A tampered artifact (checksum mismatch) aborts with no side effects.
3. A missing prior ledger row aborts its dependents.
4. Verify-only boot **fails** when a required table/column is absent (proves R1.1/R1.2 fail closed).
5. Corrected apply followed by boot passes, and health/readiness distinguishes "not migrated" from "database reachable".
6. Reconciliation logic accepts the recorded production reality for #6/#7/#10 without fabricating apply history.

### 3.5 Interim hold control (until R1 is implemented and approved)

- No further production deployment or write. Any push to the deployed branch must not reach Render: capture the current Render auto-deploy setting and, if enabled, disable or pause it for the deployed branch until the boundary is approved.
- Treat any Render start or restart as a schema operation (runbook rule). Today a restart re-runs the unreviewed chain; the `0e35db7` guards make the known backfills no-ops but do not make the boundary safe.

## 4. Control R2 — Before/after production data fingerprint

### 4.1 Purpose

Every future production release must carry a captured before-state and after-state of the database so row-level effects are attested instead of UNKNOWN. This is exactly the evidence type missing from the `0e35db7` deployment; the preflight directs that it be produced for the next separately approved release (or isolated rehearsal) and that the already-completed deployment's effects cannot be reconstructed.

### 4.2 Procedure (read-only, privacy-preserving)

- **T0 (pre-change)**, captured immediately before the manifest/deploy step: (i) catalog inventory — tables, columns, constraints, indexes, triggers, functions (the same query shapes used for the Stage 4/5 catalog verification); (ii) per-table row counts and content fingerprints for every `public` base table; (iii) candidate counts for every declared mutation (R1.5); (iv) `delivery_migration_history` contents; (v) `delivery_runtime_gates` states (expect all five CLOSED); (vi) a schema signature. Capture T0 and the pre-release snapshot back-to-back and record both timestamps; any writes between them must be reconciled at review.
- **Apply** the approved manifest and deploy the approved build.
- **T1 (post-change)**, captured after startup verification completes and before the release is declared successful: the same six captures.
- **Diff report**: a table of every T0→T1 difference attributed to a declared expectation. Any unexplained difference is a stop condition (§5.3).

### 4.3 Fingerprint method

- Per table: `row_count = count(*)` and `digest = md5(string_agg(md5(row_to_json(t)::text), '' ORDER BY md5(row_to_json(t)::text)))` — order-independent, primary-key-independent, and value-free (only hashes are emitted). `row_to_json` includes column names, so schema changes deliberately change digests.
- Known volatility rule: `BEFORE UPDATE` triggers refresh `updated_at`, so any UPDATE statement changes a table's digest even when column values are unchanged. Every such difference must map to a declared statement. This mechanism is how the earlier clone side effect (`users.updated_at`, `products.updated_at`) was detected and is the most likely legitimate T0/T1 difference.
- Cross-database comparisons (for example, verifying that an isolated rehearsal clone matches production at the same point) use the common-column variant already applied in the preflight (intersect column sets, stable ordering) so differing schemas do not mask row differences.
- Tooling requirement: a reviewed, read-only fingerprint/compare script (proposed location `scripts/release/`) that refuses non-Neon hosts unless explicitly overridden for a disposable local database, never emits row values or credentials, writes output to a file, and produces the diff report. It must be rehearsed on a disposable clone before first production use.

### 4.4 Expected-diff declaration template (shape; filled per release)

| Table | Expected effect | Declared by | Expected T1 change |
|---|---|---|---|
| `business_memberships` (example) | `authority_model` added with `LEGACY` default; existing rows become `LEGACY` | #1 | Digest changes; row count unchanged |
| New `store_hub_*` / worker tables (example) | Tables created | #1–#5 | New tables appear, 0 rows |
| `users`, `products` | No declared mutation; guarded backfills report 0 candidates at T0 | startup guards | None expected; any difference stops the release |

### 4.5 Reviewer duty

On the standard route, an independent reviewer (not the operator) compares T0/T1, signs that every difference is explained and expected, files the diff report with the release record, and escalates any unexplained difference as a stop condition. Under §6.4, the maintainer may run the same machine-generated comparison and sign a self-review record for the one bounded schema release; it is not independent review and cannot close S6-03 or satisfy later cohort/legacy-retirement audit gates.

### 4.6 Optional retrospective bounding for the already-deployed release (read-only; does not close S6-03)

Production row-level effects of the `d939ccd`/`0e35db7` deployments remain UNKNOWN and cannot be reconstructed without a before-state baseline. As a bounded explanation only — never as a substitute for T0/T1 — the reviewer may optionally record read-only diagnostics: counts of `users`/`products` rows whose `updated_at` falls inside the two recorded deploy windows of 2026-09-30 (17:08 and 19:38 Asia/Manila), and counts of rows whose normalized target columns still differ from their guard targets (expected zero). If the windows explain the affected row set and the value counts are zero, the reviewer may record: "bounded explanation — `updated_at` refresh on `users`/`products` only." The release remains *UNKNOWN until the next fingerprinted release* in the S6-03 record either way.

## 5. Control R3 — Rollback controls

### 5.1 Preconditions

- S6-02 backup/restore evidence was resumed and then placed ON HOLD by the user on 2026-10-01. For broad Stage 6, its provider snapshot/content-parity/restore criteria remain required; do not resume that provider work without explicit user authorization. For the single bounded schema release only, the 2026-10-13 pg_dump amendment substitutes its fresh dump and isolated restore for this recovery prerequisite; this does not pass S6-02.
- A fresh provider snapshot immediately before the release step, with its identifier recorded, remains the Stage 6 default. For the bounded schema release, use the recovery procedure allowed by the pg_dump amendment instead. No automatic snapshot schedule is configured today (preflight), so either selected recovery method requires deliberate capture and evidence.
- No `.down.sql` is ever executed against production. Down files exist only for the five prerequisites and only for disposable rehearsals.
- The rollback decision owner is named in the approval record (§6) before execution; the solo-maintainer exception may assign that function to the maintainer only with its explicit risk acceptance.

### 5.2 Decision matrix

| Situation | Default action | Escalation |
|---|---|---|
| Failure before any data write; schema additive only | Redeploy the previous known-good build (same SHA), keep additive schema, verify health, ledger, and authorization | None required |
| Failure after a data write | Freeze further writes; prefer reviewed forward repair | Standard route: point-in-time restore only if the named rollback owner and independent reviewer assess intervening writes and accept the data-loss window. Solo schema-only route: no cohort/data writes are permitted by the exception; do not attempt point-in-time restore without a separately authorized recovery decision and qualified review. |
| Unexplained fingerprint difference | Stop; do not proceed to cohort or legacy work | Same as above |

### 5.3 Stop conditions

Adopt the runbook §6 list and add boundary-specific conditions: checksum or ledger drift; verify-only boot failing — or worse, passing while an expected schema element is absent; a missing T0/T1 pair; missing standard approvals without a fully implemented and recorded solo exception; any deviation of the applied manifest from the frozen manifest; any T1 difference not in the expected-diff table.

### 5.4 Rollback rehearsal

For each release candidate, rehearse on the disposable clone: restore the pre-change snapshot, redeploy the previous build, and verify health, ledger state, the authorization matrix, and legacy flows. Record measured times and attach the evidence to the release record.

## 6. Control R4 — Named operator and independent reviewer approvals

### 6.1 Required roles

| Role | Responsibility | Independence rule |
|---|---|---|
| Release operator | Executes the approved manifest/deploy; captures T0/T1; records evidence | — |
| Independent reviewer | Verifies manifest/checksums, T0/T1 attribution, rehearsal evidence; co-signs | Must not be the operator |
| Rollback decision owner | Owns the rollback decision and any accepted data-loss window | Must be named before execution |
| Support recovery owner | Owns the governed support path during the observation window | — |
| Audit reviewer | Independently reviews the release record and later legacy-retirement evidence | Must not be the operator |

### 6.2 Approval record (per release)

Fields: release name; commit SHA; deployment ID once known; manifest hash set (the ten SHA-256 values in §2.2 plus any new artifacts); T0 reference; T1 reference; rehearsal evidence reference; and, for each role above, name, date, decision (approved / approved with amendments / rejected), and scope. The record feeds the Stage 6 acceptance table (runbook §7). The standard multi-person route requires all five named roles.

### 6.3 Binding rules

- Approvals bind to the exact manifest checksum set and commit SHA. Any artifact change after approval voids all approvals.
- No production write or deploy occurs before every required role has been filled for that specific release, or a permitted solo-maintainer exception has been fully recorded under §6.4.
- Name fields are deliberately blank in this draft. They must be filled by the responsible people; this document cannot and does not name them.

### 6.4 Solo-maintainer exception for a bounded schema release

This exception exists for a project maintained by one developer when no independent reviewer or audit reviewer is available. It removes the impossible assumption that one person can independently review their own work; it does not label self-review as independent and does not waive the technical checks below.

**Scope.** The exception may be used for one specifically identified additive Store Hub schema release only. The release record must bind the exact release ID, immutable commit SHA, candidate manifest SHA-256 and ordered migration checksums, Neon project/production branch/database identity, Render service/deployment identity, and a time-bounded release window. It does not cover account/business data transitions, backfills, cohort activation, role or authorization changes, runtime-gate changes, destructive data operations, broad Stage 6 rollout, or legacy retirement. Those require separate authorization and controls.

**Eligibility and risk acceptance.** The sole maintainer records that they are the only project developer and that no independent reviewer/auditor is available for this release. They may fill the operator, rollback-decision, and support-recovery functions, but must explicitly disclose that the functions are held by one person. The independent-review and audit-review fields must say `UNAVAILABLE — SOLO MAINTAINER`; they must not contain the operator's name as if independent. Before a hosted write, the maintainer must sign a release-specific exception record accepting the residual risk, identifying the exact scope/window/target, and confirming that no other release scope is included. This policy exception alone is not that per-release acceptance and does not authorize a hosted write.

**Required compensating checks, all PASS before the hosted write:**

1. Freeze the exact release commit, candidate manifest bytes, migration order, and SHA-256 checksums; confirm the deployed application remains in database `verify` mode and is compatible with the additive schema.
2. Require successful CI for that exact commit, including the repository's database/release checks. Preserve the workflow run URL/ID and commit SHA; a green result for another commit does not count.
3. Restore the exact fresh production dump into a disposable isolated PostgreSQL instance, replay the exact candidate manifest there, and retain command output, schema verification, ledger results, and before/after row-content fingerprints. Any unexpected data fingerprint change, constraint failure, checksum mismatch, or restore discrepancy is a stop.
4. During the active window, capture a read-only hosted T0 immediately before the hosted write: target identity, schema/catalog fingerprint, migration ledger, declared checks, relevant aggregate counts, and the existing authorization/runtime-gate state. T0 must be captured after the window starts and no more than 15 minutes before validation/application. Do not export credentials or sensitive row contents into the record.
5. Use the release runner's fail-closed preflight to validate target identity, active time window, fresh dump hash/archive listing, restore attestation, exact manifest hash, artifact checksums, migration ledger, and expected mutation boundary before it opens a hosted write connection.
6. The maintainer completes a fixed self-review checklist against the frozen record and records each PASS/FAIL and timestamp. This is a compensating self-check only; it does not satisfy independent human review.
7. Capture read-only T1 immediately after apply and compare it with T0. Verify only the declared schema/ledger differences occurred; verify row-content fingerprints and all unrelated authorization/runtime-gate state are unchanged. Preserve raw machine output and a concise comparison report.
8. Keep a documented recovery point and rollback decision procedure available throughout the approved window. Stop on any unexpected T1 difference, failed health/schema check, checksum/ledger drift, migration error, missing evidence, or loss of the support/recovery path. Do not attempt an unreviewed down migration.

**Record fields.** The exception record must contain maintainer identity and sole-maintainer declaration; reason independent review is unavailable; exact release ID, commit, manifest and checksums; exact target and release window; dump hash, restore evidence and freshness; CI run reference; isolated replay and T0/T1 evidence references; each compensating-check result; known limitations; explicit residual-risk acceptance; rollback/recovery point and decision; and the maintainer's dated go/no-go decision.

### Candidate-scoped solo release path for the escrow review timer (2026-10-18)

The sole maintainer authorized preparation of a candidate-specific solo path for release `trustnest-escrow-review-timer-candidate-20261018`. Its only new artifact is migration `20261018_escrow_review_timer_pause_resume.sql` (version `2026101803`, SHA-256 `8906f4474a74c8cc2e7b605596ea84af3da135bf708bc930183edfea59b7ffec`), appended to the active 13-artifact base manifest. The target is TrustNest Neon production branch `br-crimson-math-ani0tv6z`, database `neondb`, endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech`.

The candidate may use the schemaVersion 2 solo evidence shape with `approvalMode` `SOLO_MAINTAINER_BOUNDED_ESCROW_REVIEW_TIMER`. The runner allowlist binds the release ID, exact candidate manifest path, one migration/checksum, and production target. It requires the same current-commit and clean-source checks, exact release window, fresh backup and isolated-restore evidence, CI/replay/T0/self-review/recovery references, and dated release-specific residual-risk acceptance as the existing solo schema path. Independent and audit reviewers are recorded as unavailable, never self-approved. No dispute workflow, SHAO permission, product moderation, account/business data change, backfill, role change, runtime-gate change, or unrelated artifact is within this exception.

This is a candidate-specific exception to the general Store Hub-only scope in §6.4. The control implementation and recovery evidence path must be committed and pass CI on the exact release-control commit before the candidate is eligible for a hosted write. It is not a go/no-go for a particular release window and does not close S6-02 or S6-03. The production write remains blocked until fresh recovery evidence, exact-commit CI, complete compensating checks, and a dated release-specific go/no-go are recorded.

### 6.5 One-release code-only authorization exception (approved 2026-10-16)

By explicit user decision on 2026-10-16, a separate, single-use exception is approved for release `trustnest-store-hub-delivery-worker-eligibility-20261016`, limited to the code-only Store Hub Delivery Worker eligibility change described in `Delivery_Capability_and_Gate_Policy_Reconciliation_2026-10-16.md` §8. This is an exception to the approval route for that exact change only; it does not broaden §6.4, which remains schema-only for its general use, and does not close S6-03 or satisfy S6-02.

The exception allows the sole maintainer to perform the operator, rollback-decision, support-recovery, and self-review functions, with independent review and audit review explicitly `UNAVAILABLE — SOLO MAINTAINER`. No role transition, role grant, schema/migration, database mutation, capability mutation, runtime-gate change, or unrelated scope is included. `CAPABILITY_MANAGEMENT` must remain CLOSED. A successful candidate-specific CI run, verified target and rollback deployment, fresh release window of no more than four hours, exact-scope residual-risk acceptance, and documented go/no-go are still required before any production release action. This policy disposition is not itself release authorization.

**Post-deployment evidence update (2026-10-16):** Candidate commit `c92b7c85c4306d68eb36541ff52a9a5f9c7467ed` passed GitHub CI run `38833780737`. Render's Node service is live on that SHA and the public `/api/health` check returned HTTP 200; a separate Docker service's update for the same SHA failed, and its production-domain relationship is unknown. The Node deployment completed before CI completed, because Render is configured for auto-deploy on `main`; the workflow's no-auto-deploy job does not govern that setting. A post-deployment read-only Neon check found `CAPABILITY_MANAGEMENT` still CLOSED. The exact release window and residual-risk acceptance were not recorded before deployment. This is a control deviation, not a retroactive release authorization; see reconciliation record §8.3. No manual database write or gate change occurred during verification.

**Implementation status (2026-10-13).** The solo schemaVersion 2 evidence path and focused acceptance/refusal tests are committed on `main` at `48c196a0ba373f319258de83c626fc5eac10cb69`. The user reports that GitHub CI passed with 46 test files and 429 tests, and that Render deployed successfully. The supplied Render startup excerpt shows the active v2 manifest (13 artifacts / 286 checks) in `verify` mode; it does not show the v3 candidate being applied, and it does not expose the deployed commit SHA, so deployment of this runner change is not independently correlated by that excerpt. The path is limited in code to release `store-hub-stage6-s603-v3-candidate-20261013` and additive artifacts 14–16; it still requires explicit `--allow-hosted-write`, `--backup-evidence`, and `--allow-solo-maintainer-exception` flags. A fresh isolated replay applied all 16 candidate artifacts and passed 76 checks, with all five runtime gates still CLOSED. Its before/after mutation-candidate counts were identical (four zero; `memberships-legacy-label` two), but the committed runner's all-zero check rejects this known baseline. An uncommitted follow-up changes the guard to require unchanged pre/post counts and has 12/12 focused tests passing; that correction must be committed and CI-verified. The replay comparison also flags expected row-fingerprint changes for the release ledger and two tables receiving nullable columns, which still require explicit expected-diff attribution. The hosted release remains blocked by the incomplete release-specific evidence and this runner correction. Neither CI nor deployment authorizes a hosted write.

**Candidate-specific exception preparation (2026-10-14; not approved).** A second, separate solo-evidence profile is being prepared only for release `trustnest-seller-delivery-readiness-candidate-20261014`, candidate source commit `171b4d23c13965929c7eef6fbee202eba59dddd8`, manifest `scripts/release/release-manifest-v3-readiness-candidate.cjs` with SHA-256 `8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5`, and target database `neondb` at the recorded Neon endpoint. The only allowlisted candidate artifact is migration `20261014_store_hub_readiness_schema_reconciliation.sql` (version `2026101403`, SHA-256 `69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f`), which adds and validates three check constraints on `products` and `messages`. The exception profile does not authorize Seller/Delivery account transitions, backfills, runtime-gate changes, role changes, deployment, or any other manifest/artifact. Its control implementation is currently uncommitted and has not passed candidate-specific CI; the release evidence has no approved window, named/dated residual-risk acceptance, completed isolated replay, hosted T0, or completed compensating checklist. The user's sole-maintainer statement is recorded as context only. The profile remains ineligible for hosted use until the control implementation is reviewed, committed, and CI-verified, and every exact-scope evidence field is supplied. It does not authorize a hosted write or close S6-03, S6-02, or Stage 6.

**Escrow review timer active-gate release-check exception (prepared 2026-10-18; not approved).** The timer candidate is separately allowlisted for the sole additive migration `20261018_escrow_review_timer_pause_resume.sql` (version `2026101803`). Its release preflight and verification may permit `DELIVERY_COMPLETION` to remain OPEN or CLOSED, while requiring the exact five canonical gate IDs and all other four gates CLOSED. This check does not mutate the gate or authorize any runtime-gate change. Closing the active gate is not a substitute because reopening requires all nine governed prerequisites to be verified. The global all-gates-closed rule remains in force for every other release profile. The updated candidate manifest, policy check, runner, and docs must be committed together and pass CI before fresh, candidate-bound evidence and the user's explicit residual-risk acceptance can authorize a new production attempt. No hosted write is authorized by this preparation.

## 7. S6-03 closure checklist

S6-03 can be re-reviewed and closed only when all of the following are true, each with recorded evidence:

1. Boundary arrangement approved (§3.3) and implemented as a separately authorized change.
2. R1 rehearsal evidence (§3.4) recorded, including the fail-closed demonstrations.
3. Fingerprint tooling implemented and rehearsed; T0/T1 demonstration recorded (§4).
4. Rollback controls approved; rehearsal recorded; rollback owner named (§5).
5. For the bounded schema-only release covered by the 2026-10-13 pg_dump amendment, that amendment's exact backup/restore substitute and all other release gates are satisfied; this does not pass or close S6-02. Any broader Stage 6 rollout remains subject to S6-02's own evidence and status.
6. Standard named approvals or an implemented and completed solo-maintainer exception record recorded for the specific bounded release (§6). A solo exception does not substitute for independent audit review required to close S6-03.
7. The next approved release executed with T0/T1 fingerprints and the ledgered manifest; diff report signed by the independent reviewer on the standard route, or marked as maintainer self-review under §6.4; deployment identity (SHA, deploy ID, target branch) re-verified against the frozen record.
8. Only after every S6-03 closure requirement, including independent audit review, may S6-03's classification change. Stage 6 still advances only through the full runbook acceptance table, and no runtime gate opens.

## 8. Review decisions requested

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Boundary arrangement (§3.3) | A / B / C / combination | B minimum; A if the plan supports it; C for prerequisites |
| D2 | Fingerprint method and tooling location (§4.3) | Approve as written / amend | Approve as written |
| D3 | Optional retrospective bounding study for the deployed release (§4.6) | Include / skip | Skip, or record as a non-closing note |
| D4 | Rollback policy (§5), including forward-repair default | Approve / amend | Approve |
| D5 | Approval roles and binding rules (§6) | Approve / amend | Approve |
| D6 | Confirm S6-02 remains on hold and no hosted write occurs until its evidence is satisfied | Confirm | Confirm (per current instruction) |

**Reviewer disposition:** **Approved as recommended** — D1: Option B implemented as the minimum enforceable control; Option C implemented for operator/prerequisite application; Option A prepared (commented in `render.yaml`) pending Render plan confirmation. D2: fingerprint method and tooling approved as written, implemented and rehearsed (§10). D3: retrospective bounding study skipped; the deployed release's row-level effects remain UNKNOWN until the next fingerprinted release. D4: rollback policy adopted. D5: approval roles and binding rules adopted. D6: confirmed — S6-02 remains on hold; no hosted write occurs until its evidence is satisfied. **Recorded:** 2026-09-30, on explicit user instruction to proceed per the recommendations. Names for the §6 roles remain PENDING; this document cannot and does not name them.

The 2026-09-30 D6 decision remains controlling for general Stage 6. The 2026-10-13 pg_dump amendment and §6.4 solo-maintainer exception define a narrow release-specific alternative; neither completes S6-02 or authorizes a particular hosted write.

**2026-10-13 scope clarification:** S6-02 remains ON HOLD/BLOCKED and is not passed by the release-specific pg_dump alternative. The alternative may satisfy only the backup/recovery prerequisite for one separately controlled bounded schema release; all target-specific migration, authorization, runner, monitoring, and release-window controls still apply. This clarification does not approve or execute a hosted write.

Until a disposition is recorded here, these controls are proposals, not policy, and S6-03 remains BLOCKED.

## 9. Change log

- 2026-09-30 — Initial draft for review. No hosted action; no code, blueprint, or configuration change.
- 2026-09-30 — §8 disposition recorded (approved as recommended). Controls implemented in the working tree: Option B verify-only fail-closed startup boundary (`server.cjs`), Option C manifest runner, frozen manifest, fingerprint/compare tooling, `render.yaml` verify mode and commented pre-deploy hook, `package.json` release scripts. Disposable-PostgreSQL rehearsal completed with fail-closed, tamper, idempotence, reconciliation, and T0/T1 fingerprint evidence (§10). No hosted system was contacted; nothing was pushed, deployed, or applied to production; the two pre-existing dirty files were preserved.
- 2026-10-01 — Completed the §5.4 rollback rehearsal on disposable local `trustnest_test`: captured a fresh 82-table T0, created an in-container PostgreSQL custom dump, applied the frozen manifest, restored the dump, matched all T0 catalog/data fingerprints, confirmed verify-only refusal before reapply, reapplied and verified all 10 artifacts/40 checks, booted committed `HEAD` in an isolated worktree with `/api/health` 200, and passed the Store Hub authorization/legacy-flow verifier. Evidence is retained in `_s603_rollback_t0.json`, `_s603_rollback_applied.json`, `_s603_rollback_restored.json`, and `_s603_rollback_restore-report.md`. No hosted system was contacted; S6-02, named approvals, Render plan confirmation, and S6-03 advancement remain pending.
- 2026-10-01 — S6-02 resumed by the user. The signed-in Neon console confirmed the TrustNest project, Free plan, production default branch, four existing branches, and retained pre-migration snapshot. Multi-step restore and a one-step restore scoped to the non-default restore-check branch produced no success confirmation and did not change branch count or production/default mapping. The prior HTTP 422 `root branches limit exceeded` remains the known provider restore error; the current UI did not expose an exact failure message. S6-02 is active but BLOCKED pending provider capacity resolution, isolated restore, pre-startup SHA-256 fingerprints, restore usability, and T0/T1 comparison. No hosted data write occurred. See the Stage 6 preflight and runbook for the detailed evidence and recovery procedure.
- 2026-10-01 — The user placed S6-02 ON HOLD after reviewing the restore-capacity limitation. S6-02 remains incomplete and a blocker for production readiness; no provider action is authorized until the user resumes it. The documented recovery procedure is retained for later use.
- 2026-10-13 — Added §6.4, a bounded solo-maintainer exception path with explicit residual-risk acceptance and compensating checks. A corresponding allowlisted runner/evidence path and focused acceptance/refusal tests were added locally; it remains unavailable for hosted use until committed and CI-verified, and it does not authorize a specific release. Clarified that the release-specific pg_dump alternative does not pass S6-02. No hosted database or deployment was changed.
- 2026-10-16 — Recorded user approval of the single-use code-only authorization exception in §6.5 for `trustnest-store-hub-delivery-worker-eligibility-20261016`. This does not amend §6.4 generally or authorize release execution. Candidate SHA, CI, target, new window, exact-scope risk acceptance, rollback identity, and gate evidence remain pending; no hosted action occurred.
- 2026-10-16 — Updated §6.5 with observed evidence after the user-reported push: candidate `c92b7c85c4306d68eb36541ff52a9a5f9c7467ed` passed CI and the Node Render service became live, but auto-deployment finished before CI passed and no candidate-specific window/risk acceptance was recorded. A separate Docker service update failed. The post-deployment Neon gate remained CLOSED. Recorded the sequence as a release-control deviation; no database or gate mutation was performed.

## 10. Implementation record (2026-09-30)

Recorded per the §8 disposition. Everything below exists in the working tree only: nothing was committed, pushed, deployed, or applied to any hosted database. Delivery runtime gates remain CLOSED, S6-02 is ON HOLD and incomplete, production readiness remains BLOCKED, and the §3.5 interim hold remains in force until §7 is satisfied.

### 10.1 Implemented artifacts

| Artifact | SHA-256 | Purpose |
|---|---|---|
| `scripts/release/release-manifest.cjs` | `cb6ac26d3bc24da4e9eeba4e739516ee881722a7873ae28323da02727c767b21` | Frozen manifest: 10 artifacts with checksums, ledger mode, scoped object checks, declared mutations |
| `backend/src/database/releaseControls.cjs` | `3bb0b46e9e4194d3179573efcc14f9454e0bd13edb1a742d85e3272a4834bcc2` | Shared read-only verification (savepoint-guarded), startup-mode resolver, target safety guard, release-ledger DDL |
| `scripts/release/apply-release-manifest.cjs` | `e7a98ee36c64de1a83855e8e2d978f82a38f7a6f483d603eb5f9a152313b2534` | Option C runner: preflights every artifact before DB access; hosted writes refused pending S6-02/approvals/release window |
| `scripts/release/fingerprint-database.cjs` | `6801ae32cbe214fb82d2ec526cc18ceae159fd77f3fb31ed8157bcb9271485df` | R2 v3 tooling: SHA-256 row-content and catalog fingerprints, ledgers, gates, mutation counts, and checks; local capture smoke completed, provider T0/T1 remains blocked |
| `backend/src/database/releaseControls.cjs` | `de86788ba4522a8dff3aec00c01af1eb0dc8d00745021d8b3f0b5202b9fd14c9` | Shared release controls: production startup rejects apply mode; complete migration checksum preflight |
| `server.cjs` (modified) | `33dbef8d783ab2de44f4b720e1e3264c24008d1c1eb6b80d67710d723f9e4537` | Option B boundary: startup database work completes before `server.listen()`; production defaults to verify-only; verification failure exits non-zero before any traffic |
| `render.yaml` (modified) | `5174c3edc9cddc2f038ce096f37d1ef2b8520c1fbb07b803f3d03245348b5d90` | `STARTUP_DB_MODE=verify`; commented `preDeployCommand` (Option A) pending plan confirmation |
| `package.json` (modified) | `ca53c6af898f571d074bdd42ceba9576ed587bcab16cdd4d495c9c94abb8a9f0` | `release:verify`, `release:apply`, `release:reconcile`, `release:fingerprint` scripts |

No migration file was modified; the ten artifact checksums in §2.2 remain the frozen values (the manifest re-verifies them on every run). The two pre-existing dirty files listed in §2.1 were not touched.

### 10.2 Disposable-PostgreSQL rehearsal (local `trustnest_test`; no hosted system involved)

The runner refused to run unless the target was a Neon endpoint or an explicitly allowed local database; every step below targeted the disposable local container only.

| # | Step | Result |
|---|---|---|
| 1 | `RESET_TEST_DATABASE=true` schema rebuild | PASS — 82 public base tables |
| 2 | T0 fingerprint (`_s603_T0.json`) | 82 tables; release ledger absent; delivery ledger 0 rows; 0 failed checks |
| 3 | `--verify` before apply | **FAIL (exit 1)** with exact per-entry reasons: release-ledger relation absent; delivery-ledger rows `2026092501`/`2026092502` missing — fail-closed confirmed |
| 4 | `--apply --dry-run` | PASS — all entries listed PENDING / wrapper-handled; no writes |
| 5 | Negative boot smoke, `STARTUP_DB_MODE=verify` (before apply) | `SMOKE_RESULT exit 1`; `[ReleaseBoundary] Startup release verification FAILED; refusing to serve traffic (fail-closed)`; **no listener opened** |
| 6 | `--apply` | PASS — #1–#7, #10 applied and recorded (v`2026093001`–`2026093008`); #8/#9 applied by their existing wrappers; post-apply verify PASS |
| 7 | `--apply` again | PASS — every entry "already recorded"; no writes (idempotent) |
| 8 | `--verify` after apply | PASS — 10 artifacts, 25 checks |
| 9 | Reconciliation rehearsal: delete v`2026093006`/`3007`/`3008`, then `--reconcile` | PASS — each re-recorded with `mode=RECONCILED` and the R1.4 baseline note; no apply time fabricated; `--verify` PASS |
| 10 | Tampered manifest (hash of #6 zeroed) → `--verify` | **FAIL (exit 1)** — `checksum mismatch for 20260928_store_hub_business_data_stage4.sql` and release-ledger checksum mismatch; drift aborts |
| 11 | Positive boot smoke, `STARTUP_DB_MODE=verify` (after apply) | `Release verification: passed`; `Database startup mode: verify`; `SMOKE_HEALTH 200 {"status":"ok","db":true}` |
| 12 | T1 fingerprint + compare (`_s603_T1.json`, `_s603_T1_report.md`) | Manifest checksum MATCH; 1 added table (`release_migration_history`); 81 unchanged; 1 changed (`delivery_migration_history`, 0→2 rows = the two wrapper ledger rows); release ledger 0→8 rows (5 APPLIED, 3 RECONCILED); all five runtime gates unchanged and CLOSED; all five declared mutations 0→0; no check-outcome changes |
| 13 | Fail-closed re-demonstration: drop release ledger, boot smoke | `SMOKE_RESULT exit 1` again; then `--apply` re-recorded all eight rows and `--verify` PASS — replay-safe |
| 14 | Apply-mode boot smoke (`STARTUP_DB_MODE=apply`, the CI/dev mode) | `Database: connected`; listener opened; `Database startup mode: apply`; `SMOKE_HEALTH 200 {"status":"ok","db":true}` (an earlier attempt on port 4096 was invalidated by an unrelated local VS Code extension listener on that port; the evidence run used port 4093) |

Retained untracked rehearsal evidence (repository root): `_s603_T0.json`, `_s603_T1.json`, `_s603_T1_report.md`, `_s603_boot_smoke.cjs`.

### 10.3 §7 checklist status after implementation

| Checklist item | Status |
|---|---|
| 1. Boundary approved and implemented | Approved; **implemented in working tree** — not deployed, per §3.5 |
| 2. R1 rehearsal evidence including fail-closed demonstrations | PASS locally after follow-up correction (§10.5); hosted writes remain disabled |
| 3. Fingerprint tooling implemented and rehearsed with T0/T1 demonstration | PASS locally with v2 schema inventory (§10.5); comparison still requires human expected-diff attribution |
| 4. Rollback controls approved; rehearsal recorded; owner named | **PASS locally for rehearsal** — in-container dump restore matched the fresh 82-table T0 with zero catalog/data differences; verify-only refusal, manifest reapply, committed-`HEAD` boot, and Store Hub authorization/legacy-flow checks completed. Rollback decision owner remains PENDING. |
| 5. S6-02 evidence satisfied before any hosted write | PENDING — ON HOLD by user direction; provider restore and fingerprint evidence remain incomplete (see Stage 6 preflight/runbook) |
| 6. Named approvals for the specific release | PENDING — names cannot be supplied by this document |
| 7. Next approved release executed with T0/T1 and ledgered manifest | PENDING — requires items 4–6 and explicit rollout authorization |
| 8. S6-03 re-review / Stage 6 advancement | PENDING |

### 10.4 Remaining operator actions before the controlled release

1. Render plan support was checked read-only on 2026-10-01: the live `trustnest` service is Free and the dashboard disables Pre-Deploy Command. Option A is unavailable unless the service plan changes. The verify-only boundary is therefore the no-upgrade path, but the currently deployed commit predates that boundary; see §10.7. Do not treat local implementation as hosted enforcement.
2. Fill the §6 role names and record approvals bound to the frozen manifest checksum set (§2.2) and the release commit SHA.
3. Resume S6-02 only on explicit user direction, then complete it per its own criteria before any hosted write; current Neon restore attempts did not produce an isolated branch, so no provider T0/T1 evidence exists.
4. Only after items 1–3 and all approvals: review and separately authorize the hosted-write control, then capture T0, take the pre-release snapshot, apply the approved manifest to the exact Neon target, deploy the approved build, capture T1, produce the diff report, and have the independent reviewer sign every attributed difference. The current runner deliberately refuses hosted writes.

### 10.6 Full local rollback rehearsal (2026-10-01)

The §5.4 rehearsal was completed against the disposable local `trustnest_test` database only. A fresh schema reset produced 82 public base tables, no release ledger, an empty Delivery ledger, five CLOSED runtime gates, and zero declared mutation candidates. A PostgreSQL custom-format dump was created inside the test container before change. The frozen manifest then applied successfully: all ten artifacts were recorded/verified and the post-apply fingerprint showed the expected release ledger, two Delivery ledger rows, and no non-zero declared mutations.

 The pre-change dump was restored after dropping the local public schema. The restored fingerprint matched T0 across all 82 tables, row/content digests, columns, constraints, indexes, triggers, functions, Delivery ledger rows, runtime gates, and declared mutation counts. The release verifier failed closed because the release ledger and Delivery ledger rows were absent, as expected. The manifest was reapplied and `--verify` passed with 10 artifacts and 40 checks. The controlled source was booted in production verify-only mode and returned `/api/health` 200 with `db:true`; readiness logged `Release verification: passed` and `Database startup mode: verify`. The repository Store Hub verifier then passed its HTTP authorization matrix, cross-business isolation, legacy-only escrow boundary, checkout identity safeguards, session fencing, migration replay, and concurrency checks. The exact committed previous build (`0e35db7`) was then booted from a selective exact-HEAD extraction and returned health 200, but logged a Delivery migration checksum/history mismatch and still opened its listener. It therefore fails the rollback acceptance criterion and confirms that the previous build is not a compatible controlled rollback target.

This proves the local restore/reapply and authorization recovery path. It does not prove provider restore behavior, production rollback timing, or approval readiness. S6-02 remains on hold, the rollback decision owner is unnamed, and S6-03 remains BLOCKED.

### 10.5 Follow-up correction and local re-rehearsal (2026-09-30)

The independent static review found release-control gaps after the §10.2 rehearsal. The following corrections were made in the working tree only:

1. Production now rejects explicit `STARTUP_DB_MODE=apply`; production startup remains verify-only.
2. The runner hashes all ten migration artifacts before opening a database connection. A tampered artifact therefore fails before the release ledger or any migration can be written.
3. Hosted `--apply` and `--reconcile` are refused while S6-02, named approvals, and the release window remain pending. A synthetic Neon hostname refusal was exercised locally; no provider connection was attempted.
4. Manifest constraint/index checks are scoped to their expected public table, indexes must be valid/ready, and additional Stage 4 constraints/indexes/triggers are checked. These remain declared-object checks and are not a claim that every live object definition equals its migration source.
5. Fingerprint format v2 records hashed catalog inventories for public tables, columns, constraints, indexes, non-internal triggers, and functions/procedures, alongside the existing row digests, both ledgers, runtime gates, mutation counts, and check outcomes. Comparison now requires v2 inventories and matching target/manifest identity, compares every catalog category, checks gate/mutation/check inventory, and emits `REVIEW REQUIRED` for reviewer attribution rather than claiming an automatic pass.

Disposable local `trustnest_test` evidence, with target host/database printed but no credentials or row values:

| Check | Result |
|---|---|
| Startup-mode policy checks | PASS — production defaults to `verify`; explicit production `apply` rejected; development `apply` retained |
| Release `--verify` before/after | PASS — 10 artifacts, 40 checks; all five runtime gates CLOSED |
| Tampered manifest `--apply` | Refused before database access (exit 1); checksum mismatch reported |
| T0/T1 around tampered apply | PASS — target and manifest match; 83 tables unchanged; zero differences in tables, columns, constraints, indexes, triggers, functions, ledgers, mutation counts, gates, and check outcomes |
| Normal `--apply` rerun | PASS — all ten entries already recorded/verified; no new migration rows; post-apply verification PASS |
| Synthetic hosted write refusal | PASS — exit 2 before connection; no hosted system contacted |

 Evidence files: `_s603_T0_v2.json`, `_s603_T1_v2.json`, `_s603_T1_v2_report.md`, and `_s603_rollback_command_evidence_2026-10-01.md`. This local rehearsal does not satisfy S6-02, provider snapshot/restore, named approvals, a compatible previous-build rollback target, or release-day evidence. S6-03 remains BLOCKED and hosted writes remain disabled.

### 10.7 Read-only Render deployment-boundary reconciliation (2026-10-01)

The Render dashboard was inspected after the user signed in. The live `trustnest` service is on the Free plan and its Pre-Deploy Command setting is disabled as a gated feature. The service's last successfully deployed commit is `0e35db7127f18a1f3d8ff604ed2394784d5401bf` (`0e35db7`). That source does not contain the local release-control module or a `STARTUP_DB_MODE` declaration in its `render.yaml`; its listener opens before startup setup SQL runs. The local Option B implementation therefore is not active on the hosted Alpha.

Render showed automatic deployment activity from `main`; Auto-Deploy was not changed. To prevent schema-changing commits from auto-deploying while this work is held, an authorized operator can disable Auto-Deploy in the service's Settings → Deploy page. No Render settings, hosted database, migration, or deployment was changed by this inspection.

The local implementation now uses a tested startup orchestration helper and rejects `STARTUP_DB_MODE=apply` on Render even if `NODE_ENV` is overridden. Its verifier checks the frozen release manifest's ledgers, checksums, and declared schema objects. It does not replace an independently managed migration procedure or S6-02 backup/restore; it also does not claim exact equivalence for every historical `ensure*` schema statement. At the time of this 2026-10-01 inspection, S6-02 was ON HOLD; the hosted boundary was NOT ACTIVE, and S6-03 / Stage 6 remained BLOCKED.

### 10.8 S6-02 controlled restore attempt (2026-10-02)

The user explicitly resumed S6-02 for the pre-startup fingerprint phase only and specified reuse of the existing snapshot `trustnest-stage6-pre-migration-2026-09-30` (`snap-spring-boat-anauml1s`). Before acting, the signed-in Neon console showed project `ancient-butterfly-78046931`, production default branch `br-crimson-math-ani0tv6z`, the existing snapshot, and four branches. No new source snapshot was created.

A fresh multi-step restore from the existing snapshot was submitted to create an isolated branch. The Neon UI returned **`Request failed: root branches limit exceeded`**. At the user's subsequent direction, One-step restore was attempted from the same snapshot, scoped to the non-default `trustnest-stage6-snapshot-restore-check-20260930` branch (`br-muddy-cell-an9iptwm`). Its confirmation stated that the old target branch would be retained as a backup. Neon returned the same **`Request failed: root branches limit exceeded`** error. A subsequent read-only branch-list inspection still showed four branches, the same restore-check branch ID, and the same `production` default; no restore completed. The Multi-step flow stated production would remain unchanged. No database connection, fingerprint capture, application startup, migration, or hosted data write occurred.

**Outcome: BLOCKED before T0.** One-step restore did not avoid the root-branch limit. No pre-startup fingerprint exists, so startup and post-startup comparison are not authorized by the evidence. S6-02 remains incomplete; S6-03, Stage 6, and production readiness remain BLOCKED. The next S6-02 action requires resolving Neon root-branch capacity and explicit resumption if that requires a new provider operation.

## Appendix A — Frozen manifest and application order

Apply order and dependencies (checksums in §2.2):

1. #1 workforce foundation → #2 registration base → #3 verification → #4 recovery → #5 lifecycle (operator-applied; #4 must follow #3 and precede compatible code).
2. #6 Stage 4 business data → #7 Stage 4 product catalog.
3. #8 Delivery 2.12 → #9 Delivery 2.13 (already ledgered; verify only).
4. #10 Stage 5 decline contact.
5. Reconciliation entries for #6/#7/#10 per R1.4 before any new artifact is added.

## Appendix B — Evidence basis for this definition

| Fact used | Basis |
|---|---|
| Commit/deploy identity; production catalog confirmed; data effects UNKNOWN; S6-02 state; runbook gaps | [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md) |
| Exact artifact bytes (ten checksums re-verified) | Local `Get-FileHash` over `scripts/migrations/*.sql`, 2026-09-30 |
| Startup ordering, fail-open catch, health semantics, ledger pattern | `server.cjs` (lines cited in §2.3); `backend/src/database/applyDeliveryFoundationMigration.cjs`; `backend/src/database/applyDeliveryDomainMigration.cjs` |
| Deploy pipeline behavior, free-plan limits, pre-deploy failure semantics | Render documentation fetched 2026-09-30 (`render.com/docs/build-pipeline`, `/docs/free`, `/docs/deploys`, `/docs/blueprint-spec`) |

### 10.9 User-directed pg_dump substitute for one bounded hosted release (2026-10-13)

The user directed that a release-specific PostgreSQL custom-format dump and successful isolated local restore be accepted instead of the Neon snapshot-restore branch rehearsal for the bounded Store Hub registration-schema remediation release. This substitutes only for that release's recovery prerequisite. It does not satisfy or close S6-02; S6-02 remains ON HOLD/BLOCKED for the broader provider snapshot, branch restore, and fingerprint milestone, and Stage 6 remains BLOCKED.

The Gate 0 record's 2026-10-07 production-target dump (`gate0_backup_2026-10-07.dump`) has a recorded SHA-256 and successful `pg_restore --list` result. That establishes the historical Gate 0 backup asset/archive check, but does not prove that exact dump restored successfully and is too old to be the backup for a later hosted write. A fresh release-specific dump and isolated local restore are required under the new amendment.

The required evidence package, role separation, release-window binding, target identity, backup/hash/archive checks, isolated restore record, limitations, and non-authorization boundary are defined in [Store Hub Hosted Release pg_dump Recovery Amendment](Store_Hub_Hosted_Release_PgDump_Recovery_Amendment_2026-10-13.md). The hosted release runner now requires this evidence envelope and `--allow-hosted-write` before database connection for Neon apply/reconcile. It validates the envelope and dump bytes; independent reviewers must still confirm the cited human approvals and restore record. This control amendment does not itself approve or execute a hosted write.
