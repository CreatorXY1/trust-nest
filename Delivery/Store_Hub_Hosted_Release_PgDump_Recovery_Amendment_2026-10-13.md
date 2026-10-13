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
5. **Record release-specific approval.** Bind the approval package to the release ID, exact candidate manifest SHA-256, target identity, and window. It must name the release operator, an independent reviewer, rollback decision owner, support recovery owner, and audit reviewer; include their approval references and decisions. The independent and audit reviewers must differ from the operator. The operator and reviewer must inspect the actual dump and isolated-restore evidence; populated fields alone are not approval.
6. **Use the controlled runner.** A hosted write requires both `--allow-hosted-write` and `--backup-evidence <json>`. The runner validates release ID, manifest hash, target host/database, active release window, backup freshness, dump hash, `pg_restore --list`, isolated restore attestation and source hash, and named approval fields before opening a database connection. Failure/refusal is a stop condition.
7. **Retain release evidence.** Preserve the dump in restricted storage, the evidence JSON, archive-list result, restore record, manifest/checksum set, T0/T1 records, operator/reviewer approvals, and post-apply verification. Delete the dump only under the approved retention/deletion procedure.

## Boundary and status

- The October 7 Gate 0 backup is not reused as the release backup and did not include an isolated restore of that production dump.
- The new `pg_dump` path substitutes for the provider-branch recovery prerequisite **for this bounded release only**. It does not claim the Neon snapshot/restore milestone completed.
- Existing S6-02 and Stage 6 status stays ON HOLD/BLOCKED. Other Gate 1, migration-order, target, authorization, approval, monitoring, rollback-owner, and deployment conditions remain in force.
- The runner's evidence JSON is an operator evidence envelope, not cryptographic proof of human identity or authority. Approval references and restore evidence still require independent human review.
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
