# Store Hub hosted-release recovery-control amendment — 2026-10-13

## Decision and scope

Per the user's direction on 2026-10-13, a release-specific PostgreSQL custom-format `pg_dump` plus a successful isolated local restore may satisfy the backup/recovery prerequisite for the bounded Store Hub registration-schema remediation release. This is an alternative to requiring a Neon snapshot restore branch for that release. It does **not** change the historical S6-02 status, satisfy S6-02, or close Stage 6. S6-02 remains ON HOLD/BLOCKED for the broader provider snapshot, branch restore, and fingerprint milestone.

This amendment applies only to one explicitly approved hosted schema release using the exact release manifest and commit recorded in its evidence. It does not authorize a write, migration, deployment, account transition, or general Stage 6 rollout.

### Candidate-specific recovery path: escrow review timer (2026-10-18)

The sole maintainer authorized preparation of a separate, narrowly scoped application of this recovery-evidence procedure for release `trustnest-escrow-review-timer-candidate-20261018`. It covers only migration `20261018_escrow_review_timer_pause_resume.sql` (version `2026101803`, SHA-256 `8906f4474a74c8cc2e7b605596ea84af3da135bf708bc930183edfea59b7ffec`) appended to the active 13-artifact base manifest, against TrustNest Neon production branch `br-crimson-math-ani0tv6z`, database `neondb`, endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech`.

For this candidate only, the fresh custom-format production `pg_dump` and successful isolated local restore described below may serve as the release-specific recovery prerequisite instead of creating a Neon restore branch. Capture it within 24 hours of the hosted write, verify the archive and SHA-256, restore that exact dump to an isolated disposable local PostgreSQL database, and bind the evidence to the exact release-control commit, candidate manifest hash, target, and active window. Retain the T0/T1 and post-apply comparison. This does not complete or resume S6-02, authorize any production write, or extend the alternative to other escrow, dispute, account, or Stage 6 work. The candidate-specific runner path must be committed and pass CI before it can accept this evidence.

### Candidate-specific recovery path: seller catalog repair (2026-10-20)

The user has clarified that Neon snapshot/restore is unavailable for this release. This application of the PostgreSQL dump recovery method is limited to release `trustnest-store-hub-seller-catalog-repair-candidate-20261020`, manifest `scripts/release/release-manifest-v11-seller-catalog-repair-candidate.cjs` (SHA-256 `2ee011ddfe9c487396775fa3f04c9fd8665a0b01928fdcda27ada43535d7ca22`), targeting TrustNest production branch `br-crimson-math-ani0tv6z`, endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech`, database `neondb`. The exact release-control commit must be recorded in the evidence generated after this amendment is committed and CI passes.

For this candidate only, a fresh custom-format production `pg_dump` plus a successful isolated local restore substitutes for Neon snapshot/restore evidence. Capture the dump within 24 hours of any hosted write, verify its archive listing and SHA-256, restore that exact dump to an isolated disposable local PostgreSQL database, and bind all records to the exact release-control commit, manifest hash, target, and approved release window. The candidate covers migration versions `2026101403` through `2026101601`: readiness constraints; Store Hub catalog columns and synchronization of linked listings; global escrow policy/audit objects and synchronization to the already intended 3.00% rate; and repair of at most two orphan Store Hub audit actor references before adding the user foreign key. The release evidence must document any affected listing and actor-reference counts from the dump replay and the exact result of the audit actor repair.

This recovery path does not authorize a production write, alter the required release-specific risk acceptance/window, resume or complete S6-02, or extend the dump substitute to any other candidate. The candidate-specific runner profile must be committed and its exact release-control commit must pass CI before this evidence can be used for a hosted attempt. Preserve the dump in restricted storage and retain T0/T1 and post-apply comparisons.

### Forward-only seller catalog repair candidate (prepared 2026-10-20; not approved)

The v11 candidate is blocked: the production dump records version `2026101601` as applied with checksum `678bb798595de1ada20d6110cb6c1423cdd0a10c38244e728b1c6b2e166e11cc`, while the v11 manifest substituted a different checksum for that same historical migration. The release runner refused the replay at the existing ledger row. Do not alter or rewrite that applied migration's ledger history.

Candidate v12 keeps versions `2026101403` through `2026101601` unchanged, retains the 3.00% global fee assertion, and adds only new migration `20261020_store_hub_audit_actor_fk_repair.sql` (version `2026102001`, SHA-256 `bf30fc3eb05dc6f499b16a9bc1b738a45c8dbbfbf5bf3bc85f140341ee131bfc`). This forward-only migration repeats the bounded orphan-reference handling and FK postconditions under its own request identifier. It is still a candidate: require exact-commit CI and successful isolated replay against the release dump, with counts and outcomes recorded, before considering any hosted release evidence. No production write or deployment is authorized.

## What existing Gate 0 evidence proves

The Gate 0 report records a production-target custom-format dump created 2026-10-07 and a successful `pg_restore --list` with 815 entries. That establishes an operational backup asset and archive readability at that date. It does not prove that the dump can be restored. It is also not fresh enough to serve as the backup for a later release. A new release must complete the evidence below.

## Replacement prerequisite for this release

Before a hosted `--apply` or `--reconcile`:

1. **Identify the target.** Record the exact Render service, Neon project/branch, endpoint host, database, and release commit. The runner binds evidence to the resolved database host and name; do not include credentials or full connection strings in the record.
2. **Create a fresh backup.** Produce a PostgreSQL custom-format dump from the exact target within 24 hours before the hosted write. Record its protected file path, byte size, SHA-256, timestamp, PostgreSQL client version, and target identity.
3. **Validate the archive.** Run `pg_restore --list`; retain the output/evidence and entry count. The runner independently checks the file SHA-256 and archive listing immediately before opening the hosted database connection.
4. **Prove restore usability locally.** Restore that exact dump into an isolated, disposable local PostgreSQL database. Record the source dump SHA-256, isolated target identity, restore command/result, completion time, successful connection/query, and a read-only schema/table-count or fingerprint summary. Do not restore into production or a hosted Neon branch for this substitute path.
5. **Record release-specific approval.** Use either the standard multi-person approval package or the exact candidate-specific solo exception in §6.4 of the [S6-03 Release Control Definition](Store_Hub_Stage_6_S6-03_Release_Control_Definition.md). The standard path binds named approvals to the release ID, exact candidate manifest SHA-256, target identity, and window; its independent and audit reviewers must differ from the operator. A solo path must explicitly mark independent and audit review unavailable, include the maintainer's release-specific residual-risk acceptance and every required compensating check, and bind those records to the same release identity. Never enter the operator as an independent reviewer. The runner has separate allowlisted schemaVersion 2 profiles; for the escrow timer it accepts only `SOLO_MAINTAINER_BOUNDED_ESCROW_REVIEW_TIMER`, the v10 candidate manifest, and its single additional schema artifact. That profile becomes eligible only after the control implementation is committed and its exact commit passes CI; it does not authorize a hosted write by itself.
6. **Use the controlled runner.** A hosted write requires both `--allow-hosted-write` and `--backup-evidence <json>`. The standard route validates schemaVersion 1 and its named approvals; the solo route validates schemaVersion 2 and the bounded exception fields. Both validate release/manifest identity, target host/database, active window, backup freshness, dump hash, `pg_restore --list`, and isolated restore attestation before opening a database connection. The solo route checks current commit/source state, exception and compensating-check fields, and the pre-existing base migration ledger/schema. It records the declared mutation-candidate counts before apply and requires identical counts after the allowlisted artifact; any count or inventory change is a stop condition. Nonzero pre-existing counts are recorded and require explanation in T0/T1 evidence; they are not treated as zero or as proof of a data change. The Store Hub v3 profile uses `scripts/release/release-manifest-v3-candidate.cjs`; the escrow timer profile uses `scripts/release/release-manifest-v10-escrow-review-timer-candidate.cjs`. Both the active v2 manifest and any unlisted candidate are refused in solo mode.
7. **Retain release evidence.** Preserve the dump in restricted storage, the evidence JSON, archive-list result, restore record, manifest/checksum set, T0/T1 records, operator/reviewer approvals, and post-apply verification. Delete the dump only under the approved retention/deletion procedure.

### Manifest and CI evidence identifiers

For the bounded candidate:

- Release ID: `store-hub-stage6-s603-v3-candidate-20261013`.
- Manifest path: `scripts/release/release-manifest-v3-candidate.cjs`.
- Candidate manifest SHA-256: `2e4e0d298e40e81e2658b3918c58370f8c1df1a44daa93354fdf6042a73c3e66`.
- The active `scripts/release/release-manifest.cjs` is v2, with SHA-256 `b5ae0be09bf5a25da16d10d41ed4dbeab62ca4d91ade423ccdc69177fa100f32`.
- GitHub run `38358228004` has diagnostics artifact `trustnest-ci-diagnostics-38358228004` (artifact ID `11793577187`), digest `sha256:6ef1578c39dd5a0f04aa89b704c14b14662ca43a4a554530470aec3dc15a08ca`. That digest identifies the CI ZIP artifact, not either manifest.

Keep the GitHub run URL/ID, artifact name/digest, manifest path, release ID, and manifest file SHA in their distinct evidence fields.

## Boundary and status

- The October 7 Gate 0 backup is not reused as the release backup and did not include an isolated restore of that production dump.
- The new `pg_dump` path substitutes for the provider-branch recovery prerequisite **for this bounded release only**. It does not claim the Neon snapshot/restore milestone completed.
- Existing S6-02 and Stage 6 status stays ON HOLD/BLOCKED. Other Gate 1, migration-order, target, authorization, approval, monitoring, rollback-owner, and deployment conditions remain in force.
- The runner's evidence JSON is an operator evidence envelope, not cryptographic proof of human identity or authority. Approval references and restore evidence still require independent human review.
- The solo path is restricted to the schemaVersion 2 evidence, exact allowlisted release/manifest, a clean committed release source, the dedicated CLI flag, and every required evidence field. GitHub run `38358228004` succeeded on commit `93e68b12d1fe52806eb8c5c929ac6eb6bdbc435c`; its diagnostics artifact confirms the reported 46 test files and 429 unit tests passed. However, that artifact's `smoke-tests.log` records a Redis connectivity failure. The smoke script returned failure, but the workflow piped output to `tee` without `pipefail`, masking it and leaving the job green. The workflow correction in this repository points the host-networked smoke container to the Compose Redis host port `6479` and enables `pipefail` for that step. A new CI run on the commit containing this correction is required; the earlier green run does not validate the fix. The supplied Render excerpt reports a live service and verify-only startup with the active v2 manifest; it does not show v3 candidate application. Do not create placeholder or self-approved independent-review entries. The release-specific evidence and fresh in-window T0 are still required.
- No hosted system or database was accessed or modified while preparing this amendment.

## Evidence envelope schema

The runner expects a JSON object with this shape. Values are examples of field names only and must be populated from actual evidence; this example is not an authorization.

```json
{
  "schemaVersion": 1,
  "releaseId": "<exact release id>",
  "manifestSha256": "<sha256 of selected manifest file>",
  "target": { "host": "<exact database host>", "database": "<exact database name>" },
  "releaseWindow": { "startAt": "<ISO-8601>", "endAt": "<ISO-8601>" },
  "backup": {
    "file": "<path relative to this JSON file>",
    "format": "custom",
    "createdAt": "<ISO-8601>",
    "sha256": "<dump SHA-256>",
    "archiveEntryCount": 0
  },
  "restore": {
    "status": "PASS",
    "isolated": true,
    "targetHost": "localhost",
    "targetDatabase": "<disposable restored database>",
    "completedAt": "<ISO-8601>",
    "sourceDumpSha256": "<same dump SHA-256>",
    "evidenceReference": "<restricted restore report reference>"
  },
  "approvals": {
    "approvalReference": "<release approval reference>",
    "releaseOperator": { "name": "<name>", "decision": "APPROVED", "evidenceReference": "<reference>" },
    "independentReviewer": { "name": "<different name>", "decision": "APPROVED", "evidenceReference": "<reference>" },
    "rollbackDecisionOwner": { "name": "<name>", "decision": "APPROVED", "evidenceReference": "<reference>" },
    "supportRecoveryOwner": { "name": "<name>", "decision": "APPROVED", "evidenceReference": "<reference>" },
    "auditReviewer": { "name": "<name different from operator>", "decision": "APPROVED", "evidenceReference": "<reference>" }
  }
}
```

### Solo-maintainer evidence envelope (schemaVersion 2)

Use this shape only for the single allowlisted candidate release after the runner changes are committed and the same commit passes CI. Populate every placeholder from actual evidence. The runner checks the fields described in the release-control document; evidence references are not authenticated by the runner. This template is not approval or permission to execute a hosted write.

```json
{
  "schemaVersion": 2,
  "approvalMode": "SOLO_MAINTAINER_BOUNDED_SCHEMA",
  "releaseId": "store-hub-stage6-s603-v3-candidate-20261013",
  "releaseCommitSha": "<40-character committed SHA>",
  "manifestSha256": "<SHA-256 of candidate manifest>",
  "target": { "host": "<exact Neon endpoint host>", "database": "<exact database name>" },
  "releaseWindow": { "startAt": "<ISO-8601>", "endAt": "<ISO-8601; maximum four hours>" },
  "backup": {
    "file": "<path relative to this JSON file>",
    "format": "custom",
    "createdAt": "<ISO-8601; no more than 24 hours before apply>",
    "sha256": "<dump SHA-256>",
    "archiveEntryCount": 0
  },
  "restore": {
    "status": "PASS",
    "isolated": true,
    "targetHost": "localhost",
    "targetDatabase": "<disposable restored database>",
    "completedAt": "<ISO-8601>",
    "sourceDumpSha256": "<same dump SHA-256>",
    "evidenceReference": "<restricted restore report reference>"
  },
  "soloMaintainerException": {
    "status": "ACCEPTED",
    "maintainer": {
      "name": "<sole maintainer>",
      "soleMaintainerConfirmed": true,
      "unavailabilityReason": "<why independent review is unavailable>",
      "evidenceReference": "<maintainer designation/source reference>"
    },
    "riskAcceptance": {
      "decision": "ACCEPTED",
      "acceptedResidualRisk": true,
      "acceptedAt": "<ISO-8601 before releaseWindow.startAt>",
      "evidenceReference": "<dated release-specific risk acceptance>",
      "scope": {
        "releaseId": "store-hub-stage6-s603-v3-candidate-20261013",
        "manifestSha256": "<same manifest SHA-256>",
        "target": { "host": "<same exact endpoint host>", "database": "<same database>" },
        "releaseWindow": { "startAt": "<same startAt>", "endAt": "<same endAt>" }
      }
    },
    "roleAssignments": {
      "releaseOperator": { "name": "<sole maintainer>" },
      "rollbackDecisionOwner": { "name": "<same sole maintainer>" },
      "supportRecoveryOwner": { "name": "<same sole maintainer>" }
    },
    "unavailableReviews": {
      "independentReviewer": { "status": "UNAVAILABLE", "reason": "<reason>" },
      "auditReviewer": { "status": "UNAVAILABLE", "reason": "<reason>" }
    },
    "compensatingChecks": {
      "ci": { "status": "PASS", "commitSha": "<same committed SHA>", "evidenceReference": "<CI run URL or ID>" },
      "isolatedReplay": {
        "status": "PASS",
        "sourceDumpSha256": "<same dump SHA-256>",
        "manifestSha256": "<same manifest SHA-256>",
        "evidenceReference": "<replay report reference>"
      },
      "hostedT0": {
        "status": "PASS",
        "target": { "host": "<same endpoint host>", "database": "<same database>" },
        "capturedAt": "<ISO-8601; within 15 minutes of apply and within release window>",
        "evidenceReference": "<read-only T0 evidence reference>"
      },
      "selfReview": {
        "status": "PASS",
        "completedAt": "<ISO-8601 before releaseWindow.startAt>",
        "evidenceReference": "<completed self-review checklist>"
      },
      "recoveryPlan": {
        "status": "PASS",
        "recoveryPointReference": "<fresh dump/recovery point reference>",
        "evidenceReference": "<recovery procedure reference>"
      }
    }
  }
}
```

Do not add standard approval entries to this object or list the maintainer as an independent or audit reviewer. Preserve T1/post-apply verification as a separate result produced by the runner and operator; the pre-apply evidence object cannot attest to a future outcome.

## Candidate-specific Seller and Delivery readiness exception (prepared 2026-10-14; not approved)

A second schemaVersion 2 mode is being prepared only for release `trustnest-seller-delivery-readiness-candidate-20261014`:

- Candidate source revision: `171b4d23c13965929c7eef6fbee202eba59dddd8`.
- Candidate manifest: `scripts/release/release-manifest-v3-readiness-candidate.cjs`.
- Candidate manifest SHA-256: `8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5`.
- Allowlisted target: the recorded Neon endpoint host and database `neondb`.
- Only new artifact: migration `20261014_store_hub_readiness_schema_reconciliation.sql`, version `2026101403`, SHA-256 `69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f`.
- Effect boundary: add and validate two nonnegative-price checks on `products` and one non-empty-content-or-attachment check on `messages`. No row backfills, account or role changes, runtime-gate changes, deployment, cohort activation, or legacy retirement are included.

The candidate-specific evidence mode is `SOLO_MAINTAINER_BOUNDED_SELLER_DELIVERY_READINESS`. It must retain schemaVersion 2 requirements for an exact current committed control revision, a clean tracked release source tree, SHA-256 verification of the four allowlisted candidate source files against the fixed candidate revision, exact manifest bytes, target, active window of no more than four hours, fresh dump and isolated replay, explicit release-specific residual-risk acceptance before the window, sole-maintainer assignment to operator/rollback/support roles, independent and audit reviewers recorded unavailable (never self-approved), exact-commit CI, hosted T0 captured during the active window, completed self-review, recovery plan, and later T1/post-apply comparison. The runner must require the dedicated solo and hosted-write flags; no other release ID, manifest, artifact, or target may select this exception.

This is a prepared control change only. The control implementation is uncommitted and not CI-verified; the new local evidence draft remains pending and does not claim risk acceptance, reviewer unavailability, an approved window, or completion of any compensating check. The old 2026-10-14 proposed window is not carried forward. No hosted write or deployment is authorized. Do not use this profile until its focused controls are reviewed, committed, and CI passes on that exact commit, then refresh the release-specific backup/restore/replay and all time-bound evidence.

## Escrow review timer release check for active Delivery Completion (prepared 2026-10-18; not approved)

Production preflight on the timer candidate found all 13 base migration ledger rows and their declared object checks present, but `DELIVERY_COMPLETION` is `OPEN`; the four other canonical runtime gates are `CLOSED`. Closing this gate is not part of the timer migration and could leave completion unavailable because reopening it requires all nine governed prerequisites to be verified. The timer candidate therefore has a narrowly scoped release-check exception rather than changing the runtime gate.

The candidate-specific check must require the exact five canonical gate IDs, permit only `DELIVERY_COMPLETION` to be `OPEN` or `CLOSED`, require the other four gates to remain `CLOSED`, and reject any unexpected state. It applies only to the additive `20261018_escrow_review_timer_pause_resume.sql` table/index migration. The migration must not update gate rows or business/order data. Every other solo profile retains the frozen all-gates-closed check. The exact candidate check must be covered by focused tests, included in the current clean committed source, and pass CI before the hosted attempt.

This amendment is not an approval or authorization to write production. The isolated replay was repeated against the exact production dump using this candidate-specific gate check and migration. A new evidence envelope must bind the updated manifest hash, committed CI SHA, exact production target, active window, explicit sole-maintainer residual-risk acceptance, fresh backup/restore, hosted T0, self-review, and recovery plan. The current T0 predates this release-check amendment and must be captured again during the active release window. If the candidate-specific check, base preflight, or unchanged mutation-count postcheck fails, stop without broadening the exception.
## Forward-only invitation redeemer repair recovery path (prepared 2026-10-20; v13 candidate)

The user has authorized proceeding with the bounded TrustNest Seller Portal invitation-redeemer repair candidate `trustnest-store-hub-invitation-redeemer-forward-repair-candidate-20261020`, manifest `scripts/release/release-manifest-v13-store-hub-invitation-redeemer-repair-candidate.cjs` (SHA-256 `2a597a4579c9975b818eac80ffb5db41b79d9b163128cf06f65d977ba279306e`), targeting Neon production endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech`, database `neondb`. The approved window is October 20, 2026, 8:15–11:00 p.m. Asia/Manila time (2026-10-20T12:15:00Z through 2026-10-20T15:00:00Z). The separate user risk acceptance is recorded in restricted release evidence and remains specific to this manifest, target, and window.

For this candidate only, a fresh PostgreSQL custom-format `pg_dump` plus successful restore of that exact dump to an isolated disposable local PostgreSQL database is the recovery prerequisite in place of a Neon snapshot/restore branch. Capture the dump from the exact production target within 24 hours before the hosted write; record its path, size, SHA-256, timestamp, PostgreSQL client version, target, and `pg_restore --list` entry count. Restore that exact dump in isolation and replay the v13 manifest there; bind the restore/replay reports and evidence envelope to the exact release-control commit, candidate manifest hash, target, and approved window. The existing earlier dump/replay is preflight evidence only; refresh the backup and isolated restore for the hosted attempt.

The only new migration in v13 is `scripts/migrations/20261020_store_hub_invitation_redeemer_fk_repair.sql`, version `2026102002`, SHA-256 `5ae7dc57e292e9531856cb22bdb946d7be0605bdf4c9e738eeeeec2976a08e55`. Its bounded repair clears the single reviewed orphaned `redeemed_by` reference while retaining the invitation's `REDEEMED` state and timestamp, records the prior UUID in the append-only remediation audit event, permits the null redeemer under the redemption consistency check, and adds the validated `ON DELETE SET NULL` user foreign key. Do not broaden this migration to other invitation rows or user/account changes.

This recovery method does not claim that S6-02 is complete and does not authorize any deployment. The candidate-specific runner profile and this amendment must be in the exact clean committed release-control source and that commit must pass CI. Before the hosted write, capture a fresh read-only T0 during the active window and within 15 minutes of apply, confirm the target and gate conditions, complete the self-review and recovery plan, and populate the full schemaVersion 2 evidence envelope. Use the dedicated hosted-write and solo-maintainer flags with the exact allowlisted manifest and evidence file. Preserve the dump and T0/T1 evidence. Stop if any preflight, migration postcondition, or unchanged mutation-candidate check fails; verify the invitation row/audit, readiness groups, and Seller Listings/Inventory afterward.

## Forward-only payout method constraint repair recovery path (prepared 2026-10-20; v14 candidate)

The user authorized merging PR #12 and applying migration `2026102003` in candidate `trustnest-store-hub-payout-method-contract-repair-candidate-20261020`, manifest `scripts/release/release-manifest-v14-store-hub-payout-method-repair-candidate.cjs`, source commit `fcec28b5d2385b96a5da421e5239edd8f2e0530e`, targeting Neon endpoint `ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech`, database `neondb`. That authorization accepted the stated short table-lock and forward-only repair risks. It does not record acceptance of solo-maintainer residual risks or establish a release window for this candidate.

This candidate-specific preparation proposes the custom-format PostgreSQL `pg_dump` plus successful isolated restore procedure as the recovery prerequisite instead of a Neon snapshot branch. This candidate-only route must be committed and pass CI before use. Capture a fresh dump from the exact target, verify its SHA-256 and archive listing, restore and replay the exact v14 manifest in an isolated disposable local database, and bind evidence to the exact release-control commit, candidate manifest hash, target, and a future active window. Capture a fresh read-only T0 during that window and no more than 15 minutes before apply. Retain T0/T1 and post-apply verification. This does not extend the dump substitute beyond this exact candidate or complete S6-02.

The candidate-specific solo profile must require the exact release ID, v14 manifest hash, additive version `2026102003`, source commit `fcec28b5d2385b96a5da421e5239edd8f2e0530e`, and target above. It must use schemaVersion 2 and require a future release window no longer than four hours, release-specific risk acceptance recorded before that window, exact-commit CI, clean tracked source, isolated replay, a T0 within 15 minutes, self-review, recovery plan, sole-maintainer operator/rollback/support assignments, and independent/audit reviewer unavailability recorded without self-approval. No payout destination values may be logged or changed. Stop on any base check, preflight, migration postcondition, or unchanged mutation-candidate count failure.

The migration replaces only the validated named method constraint, allowing `BANK_ACCOUNT`, `GCASH`, and `MAYA`. It takes an ACCESS EXCLUSIVE table lock with a 5-second lock timeout and 2-minute statement timeout, aborts if any destination method is null or outside the supported set, and updates no payout rows. The previous release window began before this authorization and is not reused. No production write is authorized by this preparation; a new future window and candidate-specific acceptance of the solo release residual risks remain required.

## Notification type constraint release check with Delivery Completion open (prepared 2026-10-25; revised v16 candidate)

The Render backend is fail-closed because the production notification type constraint is missing. The Electron admin client depends on that backend for session validation, so the platform-governance sign-in path cannot currently be used to close the runtime gate. The restored production dump records `DELIVERY_COMPLETION` as `OPEN` version 4; the four other canonical gates are `CLOSED` version 1.

For release `trustnest-notifications-type-check-candidate-20261025` only, manifest `scripts/release/release-manifest-v16-notifications-type-check-candidate.cjs` (SHA-256 `039b84f81b5e07d8ac2367c572db301e2d5bfadaf0a39cde5b70bdf524a040a5`), the candidate's release check pins the exact five canonical gate IDs and those observed state/version pairs before and after the additive notification constraint migration. Any gate ID, state, or version difference fails the candidate preflight or postcheck. This replaces the generic all-gates-closed check only for this exact notifications candidate; it does not change gate state or relax startup verification. The candidate still requires the existing base migration ledger and artifact checks, mutation-count equality, fresh backup/restore/replay, exact-commit CI, a fresh hosted T0, candidate-bound risk acceptance, and the bounded release window. No production write, Render deployment, or admin-account change is authorized by this control amendment.
