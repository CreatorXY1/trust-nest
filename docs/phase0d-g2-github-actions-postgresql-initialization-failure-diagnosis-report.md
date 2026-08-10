# Phase 0D-G.2 GitHub Actions PostgreSQL Initialization Failure Diagnosis Report

Release branch: `main`
Release commit: `dbb32e43e4e0627e8347ae7f21169bf280837717` (`Update 82`)

## 1. Exact CI Failure

The reported GitHub Actions run failed at `Initialize isolated PostgreSQL schema`; the preceding service-start step passed and later gates were skipped. The run ID, job ID, complete hosted log, hosted service status, and hosted environment snapshot could not be independently retrieved in this environment: GitHub CLI is unauthenticated, the unauthenticated GitHub API returns 404 for this repository, and the authenticated browser session is not available. No hosted error text is invented here.

The exact repository command for the failed step is `npm run test:db:reset`, which invokes `node scripts/reset-test-db.cjs` and then the existing `scripts/init-test-db.cjs` initializer.

## 2. Root Cause

The confirmed repository-side cause is a PostgreSQL startup race. `docker compose up -d` detached before the PostgreSQL 16 image had completed its entrypoint bootstrap cycle. That cycle runs the mounted `schema.sql`, shuts down the bootstrap server, and starts the final server. The immediate reset command can connect during that transition and receive `Connection terminated unexpectedly`.

Confidence: high for the local reproduction and workflow defect; hosted-log correlation remains pending authenticated GitHub access.

## 3. Evidence

- Update 82 originally ran `docker compose -f docker-compose.test.yml up -d postgres redis` and immediately ran `npm run test:db:reset`.
- The local exact sequence failed with: `Test database initialization failed: Connection terminated unexpectedly`.
- PostgreSQL logs showed the bootstrap schema completed, the bootstrap server shut down, and the final server then reported readiness.
- After adding Compose's explicit health barrier, the same reset completed successfully.
- `scripts/init-test-db.cjs` requires `TEST_DATABASE_URL`, permits only local/disposable `trustnest_test` targets, refuses equality with `DATABASE_URL`, and does not print connection strings.
- `CI_DATABASE_URL` is referenced only by the later `Validate CI environment requirements` step; initialization and financial tests use the global isolated `TEST_DATABASE_URL`.

## 4. Files Modified

- `.github/workflows/ci.yml` — added `--wait --wait-timeout 60` to the existing isolated service start command.
- `PROJECT_OVERVIEW.md` — recorded the Phase 0D-G.2 lifecycle correction and verification boundary.
- `TECHNICAL_ARCHITECTURE.md` — recorded the explicit health barrier and unchanged database/schema architecture.
- This report.

## 5. Files Left Untouched

Financial services, escrow/refund/wallet/ledger/dispute logic, `schema.sql`, `scripts/init-test-db.cjs`, `scripts/reset-test-db.cjs`, `docker-compose.test.yml`, Redis code, authentication, frontend code, deployment files, and all pre-existing unrelated dirty-worktree files were left untouched.

## 6. Local Reproduction

Environment: Windows, Docker Engine 29.4.3, PostgreSQL `postgres:16-alpine`, Redis `redis:7-alpine`.

The prior sequence (`up -d` followed immediately by the unchanged reset command) reproduced the connection-termination failure. The corrected sequence (`up -d --wait --wait-timeout 60` followed by the unchanged reset command) passed from a clean disposable volume.

## 7. Correction

The workflow now explicitly waits for the existing Compose healthchecks before schema initialization:

`docker compose -f docker-compose.test.yml up -d --wait --wait-timeout 60 postgres redis`

The schema mechanism, database URL, credentials, test isolation guards, and CI failure gate were not bypassed or weakened.

## 8. Local Verification

- PostgreSQL and Redis started and reached healthy status.
- `npm run test:db:reset` passed; the disposable database contained 39 public base tables, including all five required financial tables.
- Financial service regression: 24/24 passed.
- Real PostgreSQL financial integration: 6/6 passed.
- Unit/property/OAuth suite: 145/145 passed.
- HTTP/RBAC smoke functional assertions passed; its Windows child-process graceful-shutdown assertion failed on `SIGTERM`, an environment-specific existing harness issue outside this PostgreSQL initialization correction.
- No database URL, password, token, or secret value was printed by the verification commands.

## 9. GitHub Actions Verification

Not completed. The corrected workflow has not been rerun in authenticated GitHub Actions from this environment, so this report does not claim the hosted gate is fixed.

## 10. Remaining Failures

- Authenticated access to the original and corrected GitHub Actions runs is still required to capture the exact hosted run ID/log and verify the new commit.
- The local HTTP smoke harness reports a graceful-shutdown failure under Windows after its functional checks pass.

## 11. Security Impact

The correction only adds deterministic startup waiting. It preserves the dedicated PostgreSQL service/database, the `TEST_DATABASE_URL` safety checks, the real schema initialization, and the blocking CI behavior. No production or development database fallback, secret output, SQLite substitute, `continue-on-error`, `|| true`, conditional skip, or artificial pass was introduced.

## 12. Final Verdict

BLOCKED
