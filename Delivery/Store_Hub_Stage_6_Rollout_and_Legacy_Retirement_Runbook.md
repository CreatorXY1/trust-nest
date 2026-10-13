# Store Hub Stage 6 — Controlled Rollout and Legacy Retirement Runbook

**Status:** DRAFT — hosted inspection and limited provider restore check completed; rollout evidence and approvals outstanding  
**Scope:** Stage 6 rollout planning and acceptance controls only. This runbook does not authorize a production change by itself.  
**Environment:** Render web services and Neon PostgreSQL were inspected. No production migration or production database write was performed by this examination. The user initiated a live Render deployment, which ran application startup against the configured database. A manual Neon snapshot was created and restored to an isolated non-default branch; all five missing Store Hub foundation migrations were applied and replayed on that copy only. The restore action briefly finalized a branch swap and moved the production endpoint; branch/default/endpoint routing was then returned to production and verified. This incident and the verification boundary are recorded in the [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md).

## 1. Release objective and safety boundary

Roll out additive Store Hub compatibility, migrate only businesses whose identity and authorization evidence has been manually reviewed, compare old and new authorization outcomes, enable eligible Store Hub businesses, then retire legacy role/API paths only after reconciliation and an agreed rollback window.

The order of work is important: take and validate a recoverable backup; inspect the real hosted schema and data; rehearse the exact migration set on a disposable PostgreSQL clone; apply additive compatibility; compare authorization without changing legacy records; migrate a reviewed cohort; monitor; and retire legacy access only after the rollback window closes. No role-name-only mapping is allowed. Ambiguous businesses, memberships, products, and historical order identity stay unresolved and fail closed.

This runbook does not open any Delivery runtime gate, alter escrow authority, authorize financial changes, or treat local verification as hosted verification.

## 2. Current repository evidence that affects rollout

1. The Stage 5 completion report records a local PASS. Its hosted UNKNOWN has now been partially examined: Neon default branch `production` has product-origin and workforce schema gaps documented in the [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md). Render confirms `trustnest.me` and `www.trustnest.me` map to Node service `trustnest` (`srv-d7962qp5pdvs73bfoc50`). Its prior configured endpoint mapped to Neon `alpha`; the current hostname prefix supplied by the user matches Neon `production` branch `br-crimson-math-ani0tv6z`. Render deployment `dep-dauf9h3bc2fs73cj303g` is Live on commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf`, and a fresh database health check passes. Target mapping is verified; the workforce schema and other Stage 6 release gaps remain.
2. The read-only preflight at `Store_Hub_Legacy_Migration_Preflight.sql` requires the workforce foundation schema first. It only reports candidates; it does not authorize or perform a migration.
3. Store Hub migrations present in the repository include:
   - `20260927_store_hub_workforce_foundation.sql`
   - `20260927_store_hub_registration_stage2.sql`
   - `20260927_store_hub_stage2_verification.sql`
   - `20260927_store_hub_registration_verification_recovery.sql`
   - `20260927_store_hub_workforce_lifecycle.sql`
   - `20260928_store_hub_business_data_stage4.sql`
   - `20260929_store_hub_product_catalog_stage4.sql`
   - `20260929_delivery_decline_contact_stage5.sql`
   Static review found that `20260927_store_hub_stage2_verification.sql` and `20260927_store_hub_registration_verification_recovery.sql` define different intermediate `NEEDS_RESUBMISSION` review-field checks. The recovery migration's final constraint matches current service behavior. Keep the recovery migration after verification and before deploying compatible application code; do not split this sequence across releases. On 2026-09-30, all five workforce/registration foundation migrations plus Stage 4 business-data, Stage 4 catalog, and Stage 5 decline-contact SQL were applied and replayed on restored non-default branch `br-muddy-cell-an9iptwm`. Delivery 2.12/2.13 migration-history checksums matched repository files. A full `server.cjs` startup completed on that clone. After its timestamp side effect was corrected, a separate clean child of production (`br-sweet-queen-ann36hmf`) received the five workforce/registration prerequisites and a full first startup; `/api/health` returned `db:true`, and row count/content fingerprints for all 86 public tables matched before and after startup. This verifies the corrected startup on that child, but does not prove the restored snapshot's pre-start row parity. Existing memberships remained explicitly legacy; no registration, invitation, worker, or catalog rows were created. Temporary endpoints were deleted afterward. Details and evidence boundaries are in the [Stage 6 Preflight Status Report](Store_Hub_Stage_6_Preflight_Status_Report.md).
4. Startup order is `ensureSellerBusinessTables()` (unversioned legacy DDL/backfill), Stage 4 business-data SQL, Stage 4 catalog SQL, Delivery 2.12/2.13 wrappers, Stage 5 decline-contact SQL, then later seller-onboarding and trusted-device ensures. The five workforce/registration prerequisites are separate migrations and must precede compatible code. Render deploy `dep-dauf9h3bc2fs73cj303g` runs commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf`; its logs report database connectivity and later readiness after the awaited Stage 5 call. Read-only Neon production catalog queries confirm the Stage 5 decline-contact column and named CHECK constraint and all expected Stage 4/5 tables, key columns, constraints, indexes, triggers, and functions; inspected definitions match the repository SQL. The earlier catalog inspection found all four workforce/registration tables absent and no `business_memberships.authority_model`. No full pre/post production data fingerprint was taken for this deploy, so its data side effects remain UNKNOWN and the prior isolated rehearsal remains the only controlled startup side-effect proof. The source release is frozen, but production schema/data effects and operational controls still require evidence before Stage 6 can advance.
5. The repository Render Blueprint uses `node server.cjs` as its start command and declares `DATABASE_URL` as a manually configured environment value. Render Settings confirms public custom domains `trustnest.me` and `www.trustnest.me` are attached to Node service `trustnest` (`srv-d7962qp5pdvs73bfoc50`), deployed at commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf`; `www` redirects to the root domain. The prior endpoint provided for this service matched Neon endpoint `ep-purple-wind-anspfp4s` on branch `alpha` (`br-tiny-mountain-an25vi2z`), while the intended production database is on default branch `production` (`br-crimson-math-ani0tv6z`). The user supplied the current hostname prefix `ep-cold-mud-ani215qb`, which matches the observed production endpoint. Deployment `dep-dauf9h3bc2fs73cj303g` succeeded; startup logs report database connected and later readiness, and a fresh health request returned `db:true`; target branch mapping is verified. A Neon console connection dialog also exposed a role credential in browser accessibility output during the earlier verification; rotate that credential before further use. Never copy connection strings or credentials into this runbook, logs, review artifacts, or commands. The user-triggered auto-deployment ran the application's startup chain against the configured production database; no direct migration or database write was initiated by this review.

## 3. Release prerequisites — all must be recorded before execution

### Access and target identity

- Record the Render service name/ID, deployed commit SHA, environment, Neon project/branch/database, and database role. **Current status: service and production branch mapping PASS; database role and credential rotation remain unverified.** The prior public-service endpoint was confirmed on Neon `alpha`. The current hostname prefix supplied by the user matches the observed Neon production endpoint for branch `br-crimson-math-ani0tv6z`, database `neondb`. No credential was disclosed. Rotate the credential exposed during the prior console check if this has not already been done.
- Confirm the change window, responsible operator, independent reviewer, support contact, and rollback decision owner.
- Use the production provider console/approved credentials. Do not substitute a local or preview database and label it production.

### Backup and restore proof

- A manual Neon snapshot was created on 2026-09-30 at 06:27:05Z: `trustnest-stage6-pre-migration-2026-09-30` (`snap-spring-boat-anauml1s`), from production branch `br-crimson-math-ani0tv6z`.
- An isolated restore completed as non-default branch `trustnest-stage6-snapshot-restore-check-20260930` (`br-muddy-cell-an9iptwm`). A temporary read-only endpoint (`ep-winter-fire-anvprdy4`) successfully ran a database query, then was deleted. Exact counts for all 78 public base tables and the public-schema column signature matched the production branch; Store Hub identity/lifecycle table counts also matched.
- The restore operation's finalization temporarily swapped branch roles and moved the original endpoint. The original `production` branch is again primary/default; its original endpoint `ep-cold-mud-ani215qb` remains mapped to it, though the provider later reported the endpoint idle/suspended. The restored snapshot branch is non-primary/non-default and has no endpoint.
- The restored snapshot branch passed a full local `server.cjs` startup using temporary endpoints, all later deleted; `/api/health` returned `db:true` and every startup ensure completed. Initial row fingerprints showed startup refreshed `updated_at` for all 20 users and 34 products because unconditional ensure-function UPDATEs fired their triggers. The local `server.cjs` backfills were then made conditional on actual target-value differences. Production has zero candidates for those predicates. A repeat startup on the same clone caused zero row-count or fingerprint differences across all 86 tables. A separate clean production child (`br-sweet-queen-ann36hmf`) was created; after the five workforce/registration prerequisite migrations were applied to that child, the corrected full first startup returned `db:true` and all 86 pre/post table fingerprints matched. This verifies corrected startup behavior on a prepared child, but does not establish row-level parity of the snapshot restore before its earlier boot. Snapshot restore attempts on 2026-09-30 (new branch, preview onto the existing non-default snapshot-check branch with finalization disabled, and a repeated new-branch retry) returned HTTP 422 `root branches limit exceeded`; no branch or default endpoint mapping changed. Neon listed four branches and an owner-level branch allowance of 10, but did not expose the applicable root-branch quota. Normal child-branch creation is a distinct operation and does not demonstrate that snapshot restore can create its independent root branch. Snapshot restore pre-start parity remains UNKNOWN/BLOCKED until that provider limit is resolved. No existing branch was deleted or repurposed; the clean child has no endpoint and its temporary endpoint was deleted. No automatic snapshot schedule is configured.
- **S6-02 disposition (2026-10-01): ON HOLD by user direction; BLOCKED for production readiness.** The signed-in Neon console showed TrustNest project `ancient-butterfly-78046931`, Free plan, default production branch `br-crimson-math-ani0tv6z`, four existing branches, and one retained snapshot `snap-spring-boat-anauml1s`. A multi-step restore submission said it would create a new branch and leave the current branch unchanged, but returned without a success confirmation and did not change the branch inventory. A one-step restore submission targeted only the existing non-default snapshot-check branch; Neon said its old contents would be retained as a backup, but this also returned without a success confirmation and left the branch inventory unchanged. No startup, migration, production write, branch deletion, or endpoint/default reassignment followed. The console exposed no exact error; the prior HTTP 422 `root branches limit exceeded` remains the known provider error consistent with the unchanged inventory. S6-02 remains incomplete and paused; do not resume provider work until the user explicitly authorizes it.
- Preserve an independent export of the preflight result with sensitive personal fields restricted to the authorized review group.

### Provider recovery and S6-02 verification procedure

Use this procedure if the user later resumes S6-02. It separates a recoverable provider copy from production and records a content baseline before application startup. This procedure is documented for future use; it does not authorize provider work while S6-02 is ON HOLD.

1. **Confirm target identity.** In the Neon console, verify project `TrustNest` (`ancient-butterfly-78046931`), production branch `production` (`br-crimson-math-ani0tv6z`), the default-branch badge, current production endpoint mapping, and the named snapshot `trustnest-stage6-pre-migration-2026-09-30` (`snap-spring-boat-anauml1s`). Record the operator, UTC timestamp, branch IDs, and snapshot ID; never put a password or full connection string in the evidence.
2. **Restore as a new isolated branch.** From the snapshot's Restore menu, choose **Multi-step restore**. Before submitting, verify the console says that the existing branch remains unchanged and that a newly named branch will be created from the snapshot. Do not proceed through any action that switches default status, endpoint ownership, or branch roles. If the new branch cannot be created, stop and resolve the provider root-branch/restore capacity with Neon support or an approved plan change. Do not delete, rename, or repurpose any existing branch to make room.
3. **Verify isolation before connecting.** Confirm the new branch appears in the project list, is not `Default`, and is distinct from `production`. Record its exact branch ID. Confirm production remains default and its existing endpoint still maps to `br-crimson-math-ani0tv6z`. If those checks fail, stop before any app startup.
4. **Capture restored content before startup.** Connect read-only to the new branch and run `scripts/release/fingerprint-database.cjs capture` to a uniquely named T0 JSON file. Use a TLS-verified endpoint and keep its connection string in a protected environment variable only. Verify the captured host/database identify the isolated branch and that all expected public tables have row counts and SHA-256 content digests. Do not start `server.cjs`, run migrations, or invoke application routes before this T0 is saved.
5. **Compare snapshot data to its source point.** If the snapshot/source branch fingerprint from the snapshot timestamp is available, compare public-table counts and digests against T0 and record every difference. Do not compare an older snapshot to today's live production and call mismatches restore failures; intervening production writes must be accounted for. If the snapshot-time baseline is unavailable, state that limitation and use the T0-to-post-start comparison only to evaluate startup effects, not to claim historical source parity.
6. **Prove restore usability and startup isolation.** On the isolated branch, run a read-only `SELECT 1` and record success. Then point the approved application build only at that branch, confirm the endpoint host/branch again, and start the application. Confirm its health endpoint reports database connectivity. Capture a second fingerprint T1 and compare T0/T1; investigate and attribute every changed row count, content digest, schema object, ledger, gate, mutation candidate, and check outcome. Any unexplained change blocks S6-02. Never point Render production at the restore branch for this rehearsal.
7. **Retain recovery evidence.** Keep the original snapshot, the isolated restored branch, T0/T1 JSONs, comparison report, `SELECT 1` result, startup logs, health response, branch/endpoint inventory, and exact timestamps. Delete only a temporary compute endpoint after evidence is retained; do not delete the snapshot or test branch without a separately reviewed retention decision.

For a production recovery, first create and inspect a multi-step restored branch and compare it with the intended recovery point. The independent operator and reviewer must then authorize any production cutover, agree on the recovery point objective/data-loss window, confirm the target production branch and endpoint in the console, and record the change window. Perform the provider's explicit cutover only after that approval, then re-verify the default branch, endpoint mapping, service connectivity, migration state, and business-critical read paths. Do not use a one-step restore on production as a rehearsal. The existing snapshot is manual and unscheduled; set and approve a recurring backup schedule separately if the plan supports it.

### Migration and data review

- **S6-03 manifest status:** source commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf` is pushed and deployed by Render deploy `dep-dauf9h3bc2fs73cj303g`; its tracked Stage 5 SQL hash is `066a90cc821e4bc0a426730d72577df5bd3b4f68ceb189e3f5bb4876c6d36597`. Render logs show DB connection and later startup readiness after the awaited Stage 5 call, and read-only Neon catalog inventories confirmed the Stage 5 column/CHECK constraint plus the expected Stage 4/5 object inventory and inspected definitions in production `neondb.public`, although no migration-specific success log was emitted. The startup chain has no Render pre-deploy migration stage and still performs DDL after the listener opens. Production before/after data fingerprints and named rollback/operator/reviewer approvals remain outstanding; deployment identity and catalog verification do not pass S6-03.
- The five missing workforce/registration prerequisite migrations must be applied in their documented order before deploying code that depends on them. They are not invoked by `server.cjs` and each includes an explicit transaction. The Render Blueprint has no pre-deploy migration command; `node server.cjs` opens the listener and then runs its startup ensure/migration chain.
- In startup order, that chain includes unversioned `ensureSellerBusinessTables()` DDL/backfill, the raw Stage 4 business-data and product-catalog SQL, Delivery 2.12 then 2.13 checksum/history wrappers, and Stage 5 decline-contact SQL. The Stage 5 SQL and startup invocation are committed and deployed in `0e35db7127f18a1f3d8ff604ed2394784d5401bf` (Render deploy `dep-dauf9h3bc2fs73cj303g`, Live at 2026-09-30 19:38:44 Asia/Manila). Render startup logs show DB connected and later Seller Onboarding readiness after the awaited Stage 5 call, and read-only Neon catalog inventories confirmed the expected Stage 4/5 tables, key columns, constraints, indexes, triggers, and functions; inspected definitions match the repository SQL. Production row-level effects remain UNKNOWN. Stage 4/5 raw SQL has no explicit migration-history entry or rollback artifact. `render.yaml` has no pre-deploy migration command, and the listener opens before startup DDL/migration work. Treat a Render start/restart as a schema operation until the release boundary is explicitly approved. Keep affected Store Hub operations unavailable and all Delivery gates CLOSED during this process.
- Compare the live migration ledger and live schema to the ordered migration manifest. Reconcile drift before applying anything.
- Run `Delivery/Store_Hub_Legacy_Migration_Preflight.sql` in read-only mode only after its schema prerequisite is verified. Save row counts and the disposition for every business; do not copy unnecessary employee personal data into broad logs.
- Require a documented evidence decision per business. A registrant candidate is not confirmed ownership until registration/legal proof is reviewed. Do not promote `LEGACY` memberships based on `OWNER`, `MANAGER`, or `STAFF` labels.
- Review product-origin counts (`STORE_HUB_BUSINESS`, `LEGACY_SELLER`, `UNRESOLVED`), business IDs, product/catalog links, and order-item business snapshots. Do not backfill unresolved rows by seller ID, current membership, or guesswork.
- Capture baseline authorization outcomes for each in-scope route/role cohort before any business is enabled.

### Operational approval

- The runbook must have named operator and independent reviewer sign-off.
- The backup/restore proof, monitoring dashboard/alerts, support recovery path, rollback thresholds, cohort list, audit review, and maintenance window must be approved before the first hosted write.

## 4. Ordered execution procedure

### A. Pre-change capture (read-only)

1. Freeze and record the exact release commit SHA and Render deployment identifier.
2. Verify the service health, database connectivity, current migration/schema state, current authorization behavior, error rate, latency, and active business/user counts.
3. Run the read-only preflight and product/order identity inventory against the exact Neon production database; retain timestamped results and reviewer decisions.
4. Stop if the target, schema, candidate cohort, or authorization baseline is uncertain.

### B. Backup and rehearsal

1. Create and restore-check the backup described in §3.
2. Restore/copy production state to an isolated Neon branch or disposable PostgreSQL environment with protected data handling.
3. Apply the exact manifest in dependency order; record checksums, start/end times, SQL errors, lock duration, and resulting migration state.
4. Run the existing Store Hub PostgreSQL verifier only against that isolated database. Confirm migration replay behavior and the authorization and data invariants that apply to the proposed cohort.
5. Rehearse rollback by restoring the isolated pre-change backup. Do not use down migrations against production as the primary rollback; data/identity changes may not be reversibly inferable.

### C. Production additive compatibility release

1. Confirm the rollback point and all approvals again immediately before the window.
2. Apply only the reviewed additive schema migrations from the frozen manifest. If application startup would apply DDL before the controlled migration step, stop and use a release arrangement that preserves the approved order; do not allow an unreviewed startup to become an implicit migration operator.
3. Deploy the compatible application build and verify startup, health, database queries, and baseline legacy flows.
4. Check migration checksums/state and critical constraints/indexes against the rehearsed result. Stop on any drift or unexpected row mutation.

### D. Reviewed cohort migration and authorization comparison

1. Start with a small, named cohort of businesses with approved evidence. Record business IDs, reviewer, evidence reference, and intended Store Hub role bindings in the restricted change record.
2. Migrate only the reviewed business and membership records. Preserve legacy rows and history; do not bulk convert every role-bearing row.
3. Compare authorization decisions on representative requests before and after migration for Manager, Seller, Delivery Worker, unrelated user, legacy account, Admin, and buyer. Require both allowed and denied outcomes to match the Stage 4/5 contracts.
4. Verify cross-business isolation, escrow denial for Store Hub actors, order/product ownership behavior, audit attribution, session invalidation, and that closed runtime gates remain closed.
5. Enable Store Hub only for that reviewed cohort. Keep all other businesses on their prior safe state or fail closed.

### E. Observation, support, and legacy retirement

1. Observe the enabled cohort for the full approved rollback window. Track 5xx/database errors, failed login/role routing, authorization denies, cross-business denial signals, migration errors, checkout/order identity errors, Delivery assignment/execution errors, and support cases.
2. Support recovery must route account/business-binding disputes through the documented governed Admin recovery process; operators must not directly edit memberships or reveal/reuse setup/recovery secrets.
3. Reconcile every legacy route/consumer and compare authorization outcomes. Maintain a dated list of old role/API paths and evidence that no active Store Hub principal depends on them.
4. Retire legacy role/API paths only after the rollback window expires, the cohort is reconciled, support has no unresolved migration cases, and independent security/audit review approves retirement.
5. Deploy retirement separately from additive rollout so it can be paused without undoing data/schema compatibility.

## 5. Monitoring, support, and audit record

**Required monitoring:** application health and restart count; DB connection/statement failures; HTTP 4xx/5xx by Store Hub route group; authentication and server-side role-resolution failures; authorization denials and cross-business probes; checkout/product identity failures; delivery assignment and execution errors; migration status; queue/background worker health; and support ticket count. Alert thresholds and paging owner must be selected from the existing production SLO/incident policy before execution; no threshold is invented here.

**Support recovery:** identify requester and business through existing verified records; open a governed recovery case; preserve evidence references and access audit; require Admin review for Manager recovery/transfer; revoke compromised sessions/invitations; verify role/business binding after recovery. No direct production SQL repair or credential disclosure is permitted by this runbook.

**Audit package:** approved cohort, evidence references, baseline and post-change authorization matrix, migration manifest/checksums, provider backup/restore evidence, Render deployment SHA, Neon migration state, monitoring snapshots, operator/reviewer sign-offs, incidents/support cases, rollback decision, and legacy retirement evidence.

## 6. Stop and rollback criteria

Stop rollout and do not enable additional businesses if any of the following occurs:

- backup or restore validation is absent or fails;
- live database/project/branch identity is unclear;
- migration order, checksum, schema, or data differs from rehearsal;
- any unresolved/ambiguous business or product is about to be promoted;
- Store Hub authorization grants an unintended role/business access or denies a required reviewed flow;
- legacy authorization behavior changes outside the approved cohort;
- Store Hub actors reach escrow or closed-gate functionality;
- material database errors, elevated 5xx, failed startup, or data-integrity issues exceed the pre-approved thresholds;
- rollback owner, support path, or audit reviewer is unavailable.

Rollback sequence: stop further rollout/cohort work, keep Delivery runtime gates CLOSED, and preserve deploy/database logs and audit records. Before any cohort or business-identity data write, prefer redeploying the known compatible application build while retaining additive schema; do not run a `.down.sql` migration against production. After any data write, freeze further writes and use a reviewed forward-repair or point-in-time recovery decision. Restore the pre-change Neon point/branch only after the named rollback owner and independent reviewer assess intervening writes and explicitly accept the data-loss window; record the recovery point/object, decision, and observed recovery time. Verify database health, schema/checksums, authorization, and legacy flows before retry. Named owners, thresholds, and the maintenance/rollback window remain unapproved, so this sequence is a proposed control, not an authorization to execute it.

## 7. Acceptance record template

| Gate | Required evidence | Result | Operator / reviewer | Timestamp |
|---|---|---|---|---|
| Target identity | Render service `trustnest` (`srv-d7962qp5pdvs73bfoc50`) and deployed commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf` confirmed for `trustnest.me`; deploy `dep-dauf9h3bc2fs73cj303g` Live; fresh `/api/health` returned `db:true`; user-supplied current hostname prefix matches Neon production endpoint for branch `br-crimson-math-ani0tv6z`, database `neondb` | PASS — service, deployed revision, database connectivity, and branch mapping; database role/credential rotation not independently verified |  |  |
| Backup | Snapshot and isolated restore completed; original snapshot clone's first startup changed `updated_at` on users/products; corrected startup repeat left all 86 clone fingerprints unchanged; separate clean production child with five prerequisite migrations had corrected first startup and all 86 fingerprints unchanged; snapshot clone pre-start row parity remains unproven | BLOCKED — corrected startup verified on clean child; snapshot content parity unknown |  |  |
| Migration rehearsal | Five workforce/registration prerequisites and three raw Stage 4/5 SQL files were applied/replayed on the isolated snapshot clone; Delivery 2.12/2.13 were also executed/verified through their checksum/history wrappers. The corrected startup was rehearsed on the clone and a clean production child; all 86 pre/post child fingerprints matched. Commit `0e35db7127f18a1f3d8ff604ed2394784d5401bf` and Render deploy `dep-dauf9h3bc2fs73cj303g` include Stage 5 SQL/call and startup-backfill guards. Render logs show the boot reached later readiness after the awaited Stage 5 call. Read-only Neon catalog inventories confirm the expected Stage 4/5 tables, key columns, constraints, indexes, triggers, and functions; inspected definitions match repository SQL. A production before/after data fingerprint remains unavailable, and the migration boundary and rollback approvals remain unresolved. | BLOCKED — source/deployment identity verified; production effect evidence and release controls unresolved |  |  |
| Preflight | Every candidate disposition reviewed; ambiguous records excluded | PENDING |  |  |
| Authorization comparison | Before/after allow/deny matrix approved | PENDING |  |  |
| Monitoring/support | Alerts, owners, support recovery path tested/documented | PENDING |  |  |
| Controlled cohort | Only approved businesses migrated/enabled | PENDING |  |  |
| Rollback window | Window elapsed without unresolved stop condition | PENDING — local §5.4 rehearsal completed; hosted observation window not started |  |  |
| Audit review | Independent review approves migration and legacy retirement | PENDING |  |  |
| Legacy retirement | Each legacy route/consumer retired or explicitly retained with owner/date | PENDING |  |  |

No row may be marked PASS based on local tests, source code, or a deployment log alone. Attach provider and application evidence for each row.

### Local §5.4 rollback rehearsal evidence (2026-10-01)

 The disposable local `trustnest_test` rehearsal created a fresh pre-change dump, applied the frozen manifest, restored the dump, and compared the restored database with T0. All 82 public tables and their row/content/catalog fingerprints matched; runtime gates stayed CLOSED and declared mutation counts stayed zero. Verify-only startup and the release verifier failed closed until the manifest was reapplied. Reapplication passed all 10 artifacts and 40 checks. The controlled source booted in production verify-only mode with `/api/health` 200 and `db:true`, and `scripts/verify-store-hub-postgres.cjs` passed the Store Hub authorization, isolation, legacy-flow, checkout, session-fencing, replay, and concurrency checks. The exact committed previous build (`0e35db7`) was also booted from a selective exact-HEAD extraction and returned health 200, but logged a Delivery migration checksum/history mismatch while still opening its listener. It is therefore not an acceptable rollback target until a compatible previous build or approved rollback arrangement is established.

 Evidence: `_s603_rollback_t0.json`, `_s603_rollback_applied.json`, `_s603_rollback_restored.json`, `_s603_rollback_restore-report.md`, and `_s603_rollback_command_evidence_2026-10-01.md`. This is local rehearsal evidence only; it does not satisfy a compatible previous-build rollback target, S6-02, provider restore proof, named approvals, or the hosted rollback window.

## 8. 2026-10-13 bounded hosted-release backup/restore substitute

The user directed that a fresh production-target `pg_dump` plus a successful isolated local restore may replace the Neon provider-branch restore step as the recovery prerequisite for the bounded Store Hub registration-schema remediation release. This scoped substitute is defined in [Store Hub Hosted Release pg_dump Recovery Amendment](Store_Hub_Hosted_Release_PgDump_Recovery_Amendment_2026-10-13.md).

The substitute does not mark S6-02 complete or pass Stage 6. For this release, replace only the provider-branch restore prerequisite with the release-specific custom-format dump, archive verification, isolated local restore, and evidence/approval package defined in that amendment. The October 7 Gate 0 dump is historical and its `pg_restore --list` result is not restore proof; create a fresh dump and restore it before the release window.

Hosted `--apply`/`--reconcile` now require the reviewed `--allow-hosted-write` control plus `--backup-evidence <json>`. The runner checks release and manifest identity, exact target host/database, active window, backup age/hash/archive listing, isolated local restore attestation, and required named approval fields before it opens the hosted database connection. Human reviewers remain responsible for validating the actual approval and restore records referenced by the evidence envelope.
