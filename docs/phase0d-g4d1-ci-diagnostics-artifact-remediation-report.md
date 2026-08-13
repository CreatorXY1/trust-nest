# Phase 0D-G.4-D.1 CI Diagnostics Artifact Remediation Report

Date: 2026-08-12

## 1. Root Cause

The workflow declared `CI_ARTIFACT_DIR=.ci-artifacts` but hardcoded the same hidden directory in its producers and upload step. `actions/upload-artifact@v4` excludes hidden files and directories by default, so diagnostics generated during successful execution were not uploaded. `if-no-files-found: ignore` hid the collection defect. The directory was also first created at Lint, leaving earlier failures without a diagnostics location.

## 2. Chosen Correction

Option A was implemented:

- `CI_ARTIFACT_DIR` is now `ci-artifacts`.
- All diagnostic producers and the upload path use that shared variable.
- The directory and a safe initialization record are created immediately after checkout.
- `npm ci`, service startup, schema initialization, and CI configuration validation retain their output.
- PostgreSQL and Redis Compose logs are captured on every quality-gate exit path.
- Safe container identity/status/health/network/port metadata is retained when needed; container runtime logs remain captured during cleanup.
- Artifact upload now uses `if-no-files-found: error`.

## 3. Why This Correction Was Chosen

A normal directory removes the upload action's hidden-path exception without adding action-specific configuration. Using the existing `CI_ARTIFACT_DIR` variable removes duplicate path literals and keeps future path changes centralized. Early initialization makes strict upload semantics safe for failures before Lint, while preserving the existing quality-gate commands and conditions.

## 4. Diagnostics Lifecycle Before

Diagnostics were written to `.ci-artifacts/` only from Lint onward, with some later steps creating the directory defensively. Service startup, schema initialization, CI environment validation, and Docker health failures primarily emitted console output. The upload step ran with `always()` but silently ignored a missing or empty path, and the hidden directory was excluded by default by the upload action.

## 5. Diagnostics Lifecycle After

After checkout, `ci-artifacts/diagnostics-initialization.log` records only the workflow run ID, commit SHA, and ref. Each existing producer writes to the same normal directory, and early-stage command output is retained in dedicated files. Cleanup captures Docker runtime output and safe container metadata. PostgreSQL and Redis logs are collected before upload. The upload step runs with `always()` and fails explicitly if its configured path contains no files.

## 6. Early-Failure Diagnostics

Failures during Node setup occur after directory initialization. Failures in `npm ci`, service startup, schema initialization, or CI configuration validation retain the initialization record plus the command output generated before failure. If Docker services are unavailable, the service-diagnostics files still contain the safe Compose diagnostic command output. A checkout failure remains outside the repository workspace's ability to create an artifact directory.

## 7. Security/Sensitive-Data Handling

No `env`, `printenv`, `set`, `.env` read, unrestricted Docker inspection, or credential dump was added. The configuration validator is status-only. Docker inspection is constrained to identity, status, health, network, and port metadata; Docker environment fields are not collected. Existing secret-bearing runtime variables remain passed only through GitHub Actions secrets and are not printed by the workflow changes.

## 8. Local Verification

- YAML parser check: PASS (`js-yaml`).
- Artifact path/source-of-truth invariants: PASS.
- Existing diagnostic producer inventory: PASS.
- Secret-dump guard scan: PASS.
- Synthetic early-failure artifact lifecycle: PASS; initialization and early-stage log files were created under a normal `ci-artifacts` directory.
- Status-only CI configuration validation with synthetic values: PASS; the command confirmed that secret values were not printed.
- `git diff --check`: PASS for the changed workflow/documentation files; repository output contains only existing line-ending warnings on tracked dirty files.
- Docker-based local workflow execution: NOT VERIFIED. Docker Desktop's Linux engine is unavailable in this environment.

## 9. GitHub Actions Verification

NOT VERIFIED. GitHub CLI has no authenticated host in this session, and the change is intentionally uncommitted/unpushed under the requested change-control boundary. Therefore no new hosted workflow run was started or claimed.

## 10. Artifact Verification

- Run ID: NOT VERIFIED for the corrected workflow.
- Commit SHA: no new commit; working-tree baseline `4851f59a5ae67a49767cff77f37c89403ef092e7` remains unchanged.
- Artifact name: NOT VERIFIED.
- Artifact availability: NOT VERIFIED.
- Artifact contents summary: local synthetic validation contained only non-secret initialization metadata and synthetic early-stage output. No hosted artifact was available for inspection.

## 11. Regression Results

The workflow commands and existing gate conditions for PostgreSQL, Redis, financial tests, PostgreSQL integration, HTTP/RBAC, frontend tests, builds, Docker, production smoke, secret scanning, npm audit, graceful shutdown, cleanup, and the deployment gate were preserved. Full execution of those gates was not locally possible because Docker is unavailable. No application, financial, authentication, production, Render, or deployment behavior was modified.

## 12. Files Modified

- `.github/workflows/ci.yml`
- `PROJECT_OVERVIEW.md`
- `TECHNICAL_ARCHITECTURE.md`
- `docs/phase0d-g4d1-ci-diagnostics-artifact-remediation-report.md`

## 13. Files Untouched

Application/business logic, financial services, authentication architecture, production configuration, Render configuration, Docker application behavior, Git history, branches, deployment settings, and all unrelated pre-existing dirty-worktree files were left untouched.

## 14. Remaining CI Technical Debt

### Release blockers

- None introduced by this narrow CI diagnostics correction.
- Hosted GitHub Actions rerun and exact artifact verification remain required external evidence before declaring the artifact pipeline fully verified.

### Non-blocking maintenance

- Authenticate to the repository and run the corrected workflow on a new commit.
- Confirm the run Summary contains the expected `trustnest-ci-diagnostics-<run-id>` artifact and inspect its contents for sensitive-data absence.
- Consider adding an authenticated read-only release-evidence check for artifact retention and availability.

## 15. Final Verdict

### PARTIAL — LOCAL FIX VERIFIED, HOSTED ARTIFACT NOT VERIFIED
