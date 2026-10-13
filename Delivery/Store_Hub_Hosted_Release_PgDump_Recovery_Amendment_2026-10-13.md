# Store Hub hosted-release recovery-control amendment — 2026-10-13

## Decision and scope

Per the user's direction on 2026-10-13, a release-specific PostgreSQL custom-format `pg_dump` plus a successful isolated local restore may satisfy the backup/recovery prerequisite for the bounded Store Hub registration-schema remediation release. This is an alternative to requiring a Neon snapshot restore branch for that release. It does **not** change the historical S6-02 status, satisfy S6-02, or close Stage 6. S6-02 remains ON HOLD/BLOCKED for the broader provider snapshot, branch restore, and fingerprint milestone.

This amendment applies only to one explicitly approved hosted schema release using the exact release manifest and commit recorded in its evidence. It does not authorize a write, migration, deployment, account transition, or general Stage 6 rollout.

## What existing Gate 0 evidence proves

The Gate 0 report records a production-target custom-format dump created 2026-10-07 and a successful `pg_restore --list` with 815 entries. That establishes an operational backup asset and archive readability at that date. It does not prove that the dump can be restored. It is also not fresh enough to serve as the backup for a later release. A new release must complete the evidence below.

## Replacement prerequisite for this release

Before a hosted `--apply` or `--reconcile`:

1. **Identify the target.** Record the exact Render service, Neon project/branch, endpoint host, database, and release commit. The runner binds evidence to the resolved database host and name; do not include credentials or full connection strings in the record.
2. **Create a fresh backup.** Produce a PostgreSQL custom-format dump from the exact target within 24 hours before the hosted write. Record its protected file path, byte size, SHA-256, timestamp, PostgreSQL client version, and target identity.
3. **Validate the archive.** Run `pg_restore --list`; retain the output/evidence and entry count. The runner independently checks the file SHA-256 and archive listing immediately before opening the hosted database connection.
4. **Prove restore usability locally.** Restore that exact dump into an isolated, disposable local PostgreSQL database. Record the source dump SHA-256, isolated target identity, restore command/result, completion time, successful connection/query, and a read-only schema/table-count or fingerprint summary. Do not restore into production or a hosted Neon branch for this substitute path.
5. **Record release-specific approval.** Use either the standard multi-person approval package or the solo-maintainer exception in §6.4 of the [S6-03 Release Control Definition](Store_Hub_Stage_6_S6-03_Release_Control_Definition.md). The standard path binds named approvals to the release ID, exact candidate manifest SHA-256, target identity, and window; its independent and audit reviewers must differ from the operator. The solo path must explicitly mark independent and audit review unavailable, include the maintainer's release-specific residual-risk acceptance and every required compensating check, and bind those records to the same release identity. Never enter the operator as an independent reviewer. The local runner now implements a schemaVersion 2 solo evidence path behind `--allow-solo-maintainer-exception`, restricted to the named candidate release and its three additive schema artifacts. It becomes eligible for hosted use only after this implementation is committed and its exact commit passes CI; no hosted write is authorized by this amendment.
6. **Use the controlled runner.** A hosted write requires both `--allow-hosted-write` and `--backup-evidence <json>`. The standard route validates schemaVersion 1 and its named approvals; the solo route validates schemaVersion 2 and the bounded exception fields. Both validate release/manifest identity, target host/database, active window, backup freshness, dump hash, `pg_restore --list`, and isolated restore attestation before opening a database connection. The solo route checks current commit/source state, exception and compensating-check fields, and the pre-existing base migration ledger/schema. It records the declared mutation-candidate counts before apply and requires the same counts after the three allowlisted schema artifacts; any count or inventory change is a stop condition. Nonzero pre-existing counts are recorded and require explanation in T0/T1 evidence; they are not treated as zero or as proof of a data change.
7. **Retain release evidence.** Preserve the dump in restricted storage, the evidence JSON, archive-list result, restore record, manifest/checksum set, T0/T1 records, operator/reviewer approvals, and post-apply verification. Delete the dump only under the approved retention/deletion procedure.

## Boundary and status

- The October 7 Gate 0 backup is not reused as the release backup and did not include an isolated restore of that production dump.
- The new `pg_dump` path substitutes for the provider-branch recovery prerequisite **for this bounded release only**. It does not claim the Neon snapshot/restore milestone completed.
- Existing S6-02 and Stage 6 status stays ON HOLD/BLOCKED. Other Gate 1, migration-order, target, authorization, approval, monitoring, rollback-owner, and deployment conditions remain in force.
- The runner's evidence JSON is an operator evidence envelope, not cryptographic proof of human identity or authority. Approval references and restore evidence still require independent human review.
- The committed runner accepts a solo exception only through the schemaVersion 2 path, the exact allowlisted release/manifest, a clean committed release source, the dedicated CLI flag, and every required evidence field. The user reports that the runner change is committed on `main` at `48c196a0ba373f319258de83c626fc5eac10cb69` and CI passed (46 test files, 429 tests). The supplied Render excerpt reports a live service and verify-only startup with the active v2 manifest; it does not include the deployed commit SHA or show v3 candidate application. Do not create placeholder or self-approved independent-review entries. The release-specific evidence and T0 are still required.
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
