# Job 2.15 — Delivery Execution, Retry & Evidence

## Current status

**PASS — Job 2.15 exit criteria verified against isolated local PostgreSQL and the actual local HTTP application, with private storage represented by a deterministic S3 adapter test double.** All five canonical runtime gates remain `CLOSED`; this Job did not open or implement them. This result is local verification evidence and does not claim hosted, production, or live AWS verification.

## Implemented in this phase so far

- Generalized the assigned actor outcome command to accept only `FAILED`, `RETURNED`, or `CANCELLED`. `SUCCEEDED` remains unavailable in this phase. Outcome and immutable attempt persistence occur in the same database transaction; task-lock serialization continues to allocate the next unique attempt number.
- Added the internal `RetryFailedDeliveryTask` operation with distinct `EXECUTION` and `MANAGEMENT` contexts. Execution uses the assigned actor predicate; management uses the existing owner-only seller intervention check. Retry changes the existing task from `FAILED` to `IN_PROGRESS`, retains its accepted assignment, and writes `TASK_RETRIED`; it creates neither a task, assignment, nor attempt. No public retry route was introduced.
- Extended `POST /api/delivery/tasks/:taskId/outcome` to accept the bounded evidence manifest and private multipart media upload. Validation enforces the specified evidence kinds, maximum item/object/aggregate sizes, note length, allowlisted media types, media signatures, unique file references, and server-derived SHA-256. Client-supplied storage keys and evidence IDs are not accepted.
- Preserved reservation-first idempotency: the reservation commits before private-object staging/finalization; the second transaction revalidates reservation ownership and versions, takes task then assignment locks, and atomically writes task/attempt/evidence/audit state. A bounded evidence manifest hash is stored with the attempt. A committed result marks private objects referenced on a best-effort basis; finalized objects left by transaction failure remain private and require reconciliation.
- Added private storage staging/finalization and server-proxied evidence retrieval. Storage remains disabled unless explicitly configured for private S3. Retrieval metadata is access-audited; media bytes require an opaque 60-second, one-time Redis token and are returned with `no-store` and `nosniff` headers. Raw object keys and storage URLs are not returned.
- Added owner-scoped evidence reads and buyer evidence metadata summaries. Buyer output excludes notes and object locators. Evidence read/submission audits use the existing append-only evidence audit table.
- Added initial terminal retention metadata for `RETURNED` and `CANCELLED` outcomes using the specified 180-day interval. Failed attempts remain eligible for retry and do not start terminal retention.
- No schema or migration change was needed in this implementation slice; the existing schema already defines the attempt, evidence, retention/legal-hold, audit, and database evidence-bound contracts.

## Verification completed

- Added `npm run verify:job215:postgres` (`scripts/verify-job215-postgres.cjs`). It requires the explicitly configured local `TEST_DATABASE_URL`; it does not use the hosted `DATABASE_URL`. Each run creates a uniquely named disposable database, initializes it from `schema.sql`, waits for the Job 2.12/2.13 migrations, launches the local application, and drops only that generated database in cleanup.
- The verifier passed three consecutive runs after the provider-gate assertion was corrected to use matching task, assignment, and provider-subject identities. The isolated databases were `job215_844189a0b8d8428ab6902c8ac39bc19b_trustnest_test`, `job215_2c64aa20734b4b289f59084c94081905_trustnest_test`, and `job215_200c2ba42e864719972a73a92829e188_trustnest_test`; each was reported dropped.
- Verified actual local HTTP and PostgreSQL behavior for `FAILED`, `RETURNED`, and `CANCELLED` attempts; immutable attempt persistence; stale/concurrent outcome serialization; internal execution retry and owner management retry authority; rejection of a public retry route and unauthorized actors; same task/assignment reuse; retry replay/concurrency; next attempt numbering; and committed outcome idempotency replay returning the original attempt.
- Verified NOTE and media evidence persistence, attempt manifest reference, private-storage-disabled fail-closed behavior, storage-stage/finalize/read behavior through a deterministic private S3 adapter double, transaction rollback when evidence-row insertion fails, and that the finalized private object remains unreferenced for later reconciliation after rollback.
- Verified evidence count/object-size/note-size/aggregate-size limits and DB enforcement, allowlisted MIME/signature checks, actor/owner/governed-admin/buyer evidence projections and denials, access audits, private object-key concealment, one-use retrieval tokens, expiry, admin reauthorization, terminal retention metadata, rejection of `SUCCEEDED` in Job 2.15, external-provider denial while its gate is closed, and that all five canonical gates remain `CLOSED`.
- `node --check scripts/verify-job215-postgres.cjs` passed. `git diff --check` reported no whitespace errors; Git emitted existing LF/CRLF conversion warnings for dirty working-tree files.

## Scope limits and open verification

- All five canonical runtime gates remain `CLOSED`. Successful completion, Order State transitions from delivery completion, and external-provider execution remain unavailable.
- Private S3 remains opt-in and disabled by default. Notes can be stored without object storage; media upload fails closed while private storage is unavailable.
- The retention/disposition worker and disposition audit are not implemented here; retention execution remains governed by the `EVIDENCE_RETENTION` gate.
- The test double verifies the private-storage adapter contract, failure handling, and private retrieval path; it does not verify credentials, bucket policy, encryption configuration, network behavior, or operation against a live AWS S3 bucket.
- The verifier exercises committed idempotency replay and transaction rollback after object finalization, including preservation of an unreferenced private object for reconciliation. It does not simulate a lost PostgreSQL commit acknowledgment, operate a deployed orphan-reconciliation worker, or prove hosted/distributed recovery behavior. Those operational boundaries remain for later integration/security verification and gated deployment validation.
- Redis-backed token issuance/redemption passed locally using the configured test runtime; production Redis topology/deployment compatibility is not established. An in-memory Redis fallback does not provide cross-process token sharing.
- Evidence manifest persistence for successful completion belongs to Job 2.16 and remains unimplemented.

## Next step

Job 2.15 is verified and may hand off to **Job 2.16 — Delivery Completion & Governed Management**, its frozen roadmap successor. Job 2.16 must implement and verify successful completion, completion evidence validation/audit, governed management intervention, and the Application Transition Boundary / Order State Service transition while preserving the still-closed runtime gates until their authorized verification phase.
