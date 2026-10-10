# Store Hub Alpha Startup Verification Boundary

**Status:** Implemented and locally verified in the working tree; not present in the current hosted deployment. Stage 6 remains **BLOCKED**, S6-02 remains **ON HOLD**, and production readiness remains **BLOCKED**.

## Purpose and limits

The startup boundary separates schema verification from schema changes. In verify mode, startup checks database connectivity and the frozen release manifest's ledger and declared schema-object checks before opening the HTTP listener. A failed verification aborts startup. Verify mode does not run migrations or repair the database.

This check is a deployment guard, not a migration system, backup, restore, or complete proof that every application table and constraint exactly matches its intended definition. It checks the artifacts and schema objects explicitly declared in the release manifest; it does not compare the full live schema against every historical `ensure*` statement in `server.cjs`. A passing check cannot establish recoverability or production readiness.

The separate release runner owns controlled apply/reconcile operations. S6-02's provider snapshot/restore evidence and required release approvals remain outstanding. No hosted write is authorized by this document.

## Startup behavior in the current working tree

- `NODE_ENV=production` or Render's documented `RENDER=true` marker makes the default mode `verify`.
- Explicit `STARTUP_DB_MODE=apply` is rejected in production and on Render, even if `NODE_ENV` is changed.
- Local development can explicitly use `STARTUP_DB_MODE=apply` for a disposable database.
- Verify mode runs `SELECT 1`, executes release verification through a read-only transaction, then starts readiness work. The listener opens only after those steps succeed.
- A missing ledger entry, checksum mismatch, missing declared schema object, failed check, or verification error prevents the listener from opening.
- Apply mode alone invokes the startup DDL/setup chain. It is intended for local development and disposable test databases, not hosted Render.

The automated tests use a fake PostgreSQL client to exercise successful verification, missing ledger/schema cases, read-only query behavior, mode restrictions, and listener ordering. They do not contact Render or Neon and do not prove hosted database state.

## Current Render deployment evidence (read-only, 2026-10-01)

- The `trustnest` service (`srv-d7962qp5pdvs73bfoc50`) is on the **Free** plan.
- Render's service settings show **Pre-Deploy Command** disabled as a gated feature. Option A is unavailable unless its plan changes; no upgrade is required for the verify-only code path.
- The last successfully deployed revision shown by Render is `0e35db7127f18a1f3d8ff604ed2394784d5401bf` (`0e35db7`). That revision does not contain `backend/src/database/releaseControls.cjs` or a `STARTUP_DB_MODE` entry in its `render.yaml`.
- The deployed `server.cjs` opens the listener before its startup SQL/setup chain. Therefore the local verify-only boundary does **not** currently protect the hosted Alpha.
- The dashboard showed automatic deployment activity from `main`. Auto-Deploy was not changed during this inspection.

These observations mean the hosted deployment boundary is **NOT VERIFIED / NOT ACTIVE**. The local implementation must be committed and deployed under a separately reviewed release process before it can protect the hosted service. No settings, database, or deployment changes were made during the inspection.

## Preventing unreviewed hosted deployments while held

The Render dashboard's service **Settings → Deploy → Auto-Deploy** control can be turned off so commits to `main` do not automatically deploy. That change was not made. Until an authorized operator disables Auto-Deploy or establishes another reviewed release mechanism, do not push schema-changing commits to the deployed branch. Continue development on local branches with a disposable database; treat hosted deploys as unavailable for schema changes while this boundary and S6-02 remain unresolved.

## Local verification

Run the focused suite with:

```sh
npm run test:release-boundary
```

The test suite proves the local startup policy and orchestration behavior only. A separate disposable-PostgreSQL rehearsal is required for database behavior; hosted verification and recovery evidence remain blocked by the current hold.
