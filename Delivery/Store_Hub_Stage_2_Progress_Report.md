# Store Hub Stage 2 Verification Report

**Stage:** 2 — Registration and Manager lifecycle  
**Result:** PASS — locally implemented and verified against the Stage 2 gate  
**Stage 3:** NOT STARTED  
**Delivery roadmap:** unchanged; runtime gates remain CLOSED.

## Implemented scope

- Business registration creates one pending business, the verified registrant's initial Store Hub Manager membership, a registration record, and an audit event in one transaction. An idempotency key replays the same result and rejects a changed payload. Registration is Davao City-only.
- The Manager workspace now collects legal Owner contact and business verification details, encrypts government ID, registration, and tax identifiers at rest, uploads private verification documents, requests a one-time Owner email link, and submits a complete package for Admin review.
- The legal Owner's email must be verified before submission. An Admin review decision uses the existing Sellers module and `sellers.review_verification` permission; it does not add a new authority. Business and registration status changes are written together and audited.
- The Admin Desktop Seller Management area now has a Store Hub review/recovery window to inspect registrations, download private evidence, make review decisions, issue or rotate the Owner code, and process recovery cases.
- A one-time recovery code is sent only to the verified legal Owner contact for an approved business. It is hashed in storage, business-bound, single-use, rate-limited, expires after 365 days, and can only open an Admin review case. Code loss uses the separate Admin-verified legal Owner proof path.
- Admin-approved recovery atomically transfers the sole active Manager relationship. The former and replacement Manager token versions are incremented. Auth middleware rejects tokens with the prior version on subsequent requests.
- The public recovery page accepts the Owner code and replacement Manager's verified TrustNest email. It reports the case ID and makes clear that Manager access changes only after Admin approval.
- Added additive migrations and guarded rollback files for Store Hub verification data and recovery/session fencing. Server startup does not apply them automatically.

## Stage 2 gate evidence

`node scripts/verify-store-hub-postgres.cjs` passed using a fresh local disposable PostgreSQL 16 container initialized from `schema.sql`. It verified:

- repeated application of the workforce, registration, legal verification, and recovery/session migrations;
- atomic business/Manager registration, identical retry replay, and rollback after an injected audit failure;
- simultaneous identical registration requests serialize to one registration;
- the one-active-Manager database constraint under a lock-coordinated concurrency race;
- encrypted legal detail persistence, signature-checked evidence upload, one-time Owner email confirmation, and registration submission;
- Admin review transitions to `VERIFIED` with business and registration status updated together;
- Owner-code recovery opens a review case, consumes the code, and cannot reuse it;
- the code-loss Admin proof path and a second sole-Manager transfer;
- audit writes, prior Manager token-version increment, and exactly one active Manager after transfer;
- the auth middleware rejects an old token version and accepts the current one.

Additional checks passed:

- five focused Store Hub registration service unit tests;
- targeted backend and frontend ESLint;
- `python -m py_compile admin_system/admin_app.py`;
- `npm run build`;
- `git diff --check`.

The frontend build passes with a large-chunk warning. The PostgreSQL verifier stubs external email and private object storage; the run did not contact Neon, Render, SendGrid, or S3. Hosted migrations, provider delivery, and live Admin Desktop behavior have not been exercised.

## Closure boundary

The Stage 2 gate is satisfied. This report does not claim production deployment or hosted-provider verification. Stage 3 workforce invitations, account setup/redemption, and role-specific provisioning have not started. No Delivery runtime gate was opened, and no frozen roadmap or Job 2.10 decision was changed.
