# S6-03 Rollback Command Evidence

**Date:** 2026-10-01
**Target:** local disposable PostgreSQL `localhost/trustnest_test` only
**Hosted systems contacted:** none

## Rehearsal results

1. `npm ci` restored the locked dependency tree. The installation changed only ignored local dependencies.
2. `npm run test:db:reset` reset and initialized the disposable schema.
3. Production verify-only boot was run with `NODE_ENV=production`, `STARTUP_DB_MODE=verify`, and local `DB_SSL=false`. It exited with code 1 and logged `Startup release verification FAILED; refusing to serve traffic (fail-closed)`. The release ledger and both Delivery ledger rows were missing, and no health response was available.
4. `npm run release:apply -- --allow-local` reapplied the frozen manifest. All ten artifacts were applied and recorded; post-apply verification passed.
5. `npm run release:verify -- --allow-local` passed with 10 artifacts and 40 checks.
6. Production verify-only boot of the controlled source reached readiness and returned `GET /api/health` HTTP 200 with `status: ok` and `db: true`. Logs included `Release verification: passed` and `Database startup mode: verify`. The test harness terminated the process after the health check; its Windows shutdown assertion is a harness cleanup artifact, not a startup failure.
7. `npm run verify:store-hub:postgres` passed the Store Hub HTTP authorization matrix, cross-business isolation, legacy-only escrow boundary, checkout identity safeguards, session fencing, migration replay, and concurrency checks.

## Previous-build result

The exact committed `HEAD` (`0e35db7`) was extracted without unrelated large worktree artifacts and booted against the local re-applied database. It returned `/api/health` HTTP 200, but logged `Delivery foundation migration checksum/history mismatch` and still opened the listener. This demonstrates that the previous build is not an acceptable rollback target for the controlled ledger state and that its historical startup path remains fail-open. The process was terminated by the local harness after the health probe; the Windows shutdown assertion is cleanup noise.

## Evidence boundary

The local restore, fail-closed boot, manifest reapply, verified boot, health check, and Store Hub flow checks are complete and reproducible. The exact committed previous-build boot is directly tested but fails the rollback acceptance criteria because it reports migration checksum/history mismatch while serving traffic. A compatible previous build or separately approved rollback arrangement is still required, and S6-03 remains BLOCKED.

This local record does not satisfy hosted S6-02 snapshot parity, named release approvals, rollback ownership, Render plan confirmation, or the hosted rollback window.