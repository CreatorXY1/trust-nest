# Job 2.7 — Admin Team & Administrative Governance Implementation Report

Date: 2026-09-20

## Completion summary

Job 2.7 is implemented in the current checkout with a narrow extension of the existing Job 2.6 Governed Model A boundary. The Electron renderer uses typed, allowlisted IPC operations; protected backend calls remain in the Electron main process; backend authorization remains authoritative.

Overall status: **BLOCKED for completion gate**. Local Electron implementation and tests pass, but the required disposable PostgreSQL-backed HTTP adversarial suite could not run because the configured test database endpoint and Docker Linux engine were unavailable. Manual representative-account verification is therefore **UNKNOWN**, not PASS.

## Implemented features

- Admin Team navigation is available only when the effective assignment exposes the governed `admin_team` module.
- Administrative directory uses `/api/admin/team/members` and shows identity, team, functional role, assignment status, and safe timestamps.
- Team Leaders are constrained to their assigned team by backend query scope and explicit cross-team rejection.
- Invitation creation is email-bound and role/team-scoped by the existing canonical policy.
- Invitation listing exposes metadata only; invitation codes are not returned by list operations.
- Invitation revocation is available only through the governed permission path and respects Team Leader team ownership.
- Platform Governance administrators can suspend, reinstate, or revoke assignments through a new governed lifecycle endpoint.
- Revoked assignments are terminal in the lifecycle endpoint; replacement requires a new governed invitation/assignment flow.
- Suspended and revoked session states are distinguished in Electron without clearing the underlying authenticated credential.
- One active Team Leader per team remains enforced by the existing database partial unique index and a transaction-level conflict check.

## Backend changes

- Added `PATCH /api/admin/assignments/:id/status` with:
  - `auth`
  - `requireModuleAccess('platform_governance')`
  - `requirePermissionCheck('admin.assignment.manage', 'PLATFORM_GOVERNANCE')`
  - ACTIVE/SUSPENDED/REVOKED validation
  - terminal REVOKED behavior
  - Team Leader conflict handling
- Added the `admin_team` module gate to team invite, invite-list, invite-revoke, generate-code, and member-list routes.
- Kept `admin_team` effective for roles whose canonical policy already grants `admin_team.view`, preserving existing Job 2.6 assignments that stored the permission but omitted the derived module value.
- Updated the member query to return the latest assignment state, including SUSPENDED and REVOKED records, rather than joining only ACTIVE assignments.
- Recomputed canonical effective modules and permissions before serializing the directory, so forged stored values are not exposed as effective authority.
- Added explicit Team Leader cross-team rejection for directory queries.
- Isolated canonical policy and effective-authority calculation in the pure
  `backend/middleware/adminPolicy.cjs` module; Job 2.6 auth middleware and the
  Job 2.7 policy checks consume the same source without requiring a database.
- Expanded security audit events for invite and assignment lifecycle actions with actor, target, team, role, status, and timestamp context through the existing security audit logger.
- No new database migration was required. The existing `admin_assignments` schema and uniqueness indexes are consumed unchanged.

## IPC and Electron changes

Added typed channels and methods for:

- `admin:team:members:list`
- `admin:team:invites:list`
- `admin:team:invite:create`
- `admin:team:invite:revoke`
- `admin:assignment:status:update`

The main-process API client maps backend assignment error codes to typed Electron errors. HTTP 401 clears the local credential; HTTP 403 and assignment-state errors preserve the credential. The one-time invite code is returned only from the create workflow; the legacy duplicate `accessCode` field is stripped before the renderer boundary.

## UI changes

Added `AdminTeamView` with:

- governed administrative directory;
- Team Leader own-team invitation flow;
- Platform Administrator assignment lifecycle actions;
- active invitation list and revocation;
- loading, empty, error, success, and refresh states;
- permission-driven action visibility as defense-in-depth only.

The assignment-required screen now distinguishes UNASSIGNED, SUSPENDED, and REVOKED behavior. It does not offer code activation for suspended or revoked assignments.

## Security and regression verification

### PASS

- `npm run admin:electron:test`
  - 17 test files passed
  - 208 tests passed after the final assignment-state coverage addition
- `npm run admin:electron:build`
  - Electron main, preload, and renderer production bundle completed successfully
- `npm run test:admin:governance`
  - canonical permission intersection checks passed;
  - forged module filtering checks passed;
  - Team Leader derived Admin Team module behavior passed;
  - lifecycle route registration check passed;
  - completed without requiring a live database connection;
- JavaScript syntax checks passed for all modified CommonJS backend files.
- `git diff --check` passed.

### BLOCKED

- `node -r dotenv/config scripts/test-backend-authorization.cjs` could not execute its HTTP adversarial cases because PostgreSQL at the configured disposable test endpoint `127.0.0.1:15432` refused connections.
- `docker compose -f docker-compose.test.yml ps` could not inspect the disposable stack because the Docker Desktop Linux engine named pipe was unavailable.

### FAIL

- `npx tsc -p admin_electron/tsconfig.json --noEmit` remains non-green because of pre-existing strict TypeScript issues in `challengeStore.ts`, `LoginView.tsx`, existing test imports/casts, and an existing renderer test helper typing issue. No new Job 2.7-specific type error remains after the implementation changes.

### UNKNOWN

- Direct HTTP verification of the 16 adversarial cases in the requested plan.
- Manual verification with unassigned, Team Member, Team Leader, and Platform Administrator accounts.
- Production/hosted provider behavior, database migration execution, audit persistence, and concurrent Team Leader requests in a live PostgreSQL runtime.

## Deviations and limitations

- Assignment lifecycle UI is limited to Platform Governance administrators with `admin.assignment.manage`; Team Leaders retain only their canonical invitation and own-team workforce visibility capabilities.
- Direct assignment creation remains a backend governance contract and is not exposed as a renderer-side generic endpoint. Normal onboarding uses governed email-bound invitations.
- Existing route-level security logging is used for governance audit attribution; no new audit table was introduced.
- Completion gate remains BLOCKED until the disposable database/runtime is available and the HTTP adversarial suite plus manual account verification are rerun.
