# Delivery Capability and Runtime Gate Policy Reconciliation

**Date:** 2026-10-16 (Asia/Manila)
**Scope:** Seller assignment eligibility, Delivery Worker capability lifecycle, and `CAPABILITY_MANAGEMENT` gate.
**Result:** **POLICY APPROVED; local implementation verified.**
**Production changes:** None. Runtime gates remain unchanged.
**Schema changes:** None.

## 1. Observed failure

The two Mandaue Foam tasks shown in the user-provided screenshots already exist and are `NOT_STARTED`; their linked orders are `SHIPPED`. The seller's eligible-worker projection is empty, so assignment cannot proceed. Read-only Neon evidence supplied in this investigation showed one active Delivery Worker membership for the active, verified business, no active capability row for that worker, and zero eligible workers. The worker account/membership therefore exists, but the authorization predicate required by the deployed assignment path does not pass.

## 2. Current and controlling policy evidence

1. `backend/src/repositories/DeliveryTaskRepository.cjs` requires an active Delivery Worker membership, an active and verified business, a live matching user identity, **and** an active `delivery_capabilities` row for the seller's eligible-worker list.
2. `backend/src/services/DeliveryCapabilityService.cjs` requires `CAPABILITY_MANAGEMENT = OPEN` for capability grant/suspend/restore/revoke and currently authorizes capability mutation only for a legacy business `OWNER`.
3. The production `CAPABILITY_MANAGEMENT` gate was observed `CLOSED`. The production Mandaue Foam relationship evidence had one active Manager and no active Owner membership. Thus neither a capability row nor a currently authorized capability-grant actor is available through this implementation.
4. The controlling Store Hub model in `Store_Hub_and_Workforce_Architecture_Revision.md` assigns workforce provisioning to the Store Hub Manager, delivery assignment/reassignment to the Seller, and execution to the Delivery Worker. It states that `MANAGER`, `SELLER`, and `DELIVERY_WORKER` are separate business-scoped relationships and that runtime gates remain CLOSED.
5. `Store_Hub_Revised_Technical_Implementation_Plan.md` defines Delivery Worker execution as an active Delivery Worker relationship plus an active assignment and action/state policy. It also preserves the prior Delivery execution predicate scope pending implementation. The plan does not explicitly settle whether the legacy `delivery_capabilities` row remains an independent prerequisite after Store Hub workforce provisioning.
6. The Stage 5 implementation report describes the active capability as part of assignment eligibility, and explicitly states that the closed capability-management gate prevents new capability grants. The earlier Seller Employee design is superseded and is not the policy source for current work.

## 3. Reconciliation finding

The immediate cause is **missing active Delivery capability**, not a missing Delivery Worker account and not a failure to create tasks. The database gate and the current code are behaving consistently with the older fail-closed capability model. The policy conflict is that current Store Hub provisioning is Manager-owned, while capability mutation is still an Owner-only legacy operation; meanwhile the amended Store Hub plan does not state whether capability remains independently required.

Opening the gate alone is insufficient: current production has no active Owner membership for this business, and the target Store Hub policy does not treat legacy Owner labels as Store Hub authority. Inserting a capability row directly would bypass both the closed gate and the service authorization/audit path.

## 4. Approved target policy

Adopt the following policy for Store Hub businesses:

- A Delivery Worker must have an active, same-business `DELIVERY_WORKER` relationship, a live identity, an active/verified business, and an active assignment for execution. Seller assignment eligibility must use the same relationship and business checks.
- Worker invitation/redemption and relationship activation are owned by the authorized Store Hub `MANAGER`; task assignment/reassignment remains a `SELLER` action. Neither can use legacy `OWNER`/`MANAGER`/`STAFF` labels as Store Hub authority.
- Preserve a distinct capability only if it expresses a real, separately governed restriction beyond the active Delivery Worker relationship. If retained, define its lifecycle, Store Hub Manager grant authority, audit/idempotency/version requirements, and gate coverage explicitly. Do not require both a worker relationship and a redundant capability row by accident.
- Keep `CAPABILITY_MANAGEMENT` CLOSED until its target predicate, mutation commands, complete audit/version/concurrency controls, tests, and per-gate release evidence pass. Do not use a gate opening as a substitute for a missing policy or implementation. Any later opening is a separate governed gate decision bound to an exact candidate, environment, evidence, and window.
- Keep every other delivery gate and the frozen roadmap unchanged.

This recommendation removes the legacy Owner-only grant path from the Store Hub authority model while preserving fail-closed delivery execution. It does **not** itself authorize a gate opening, production database write, or deployment.

## 5. Implementation/release implications

The approved policy removes `delivery_capabilities` as a redundant Store Hub assignment/execution prerequisite. The implementation affects seller projections, assignment commands, worker execution authorization, and regression checks. It does not change the legacy capability service or gate.

Local implementation and disposable-database verification can proceed after this policy decision is recorded. Production rollout is separately blocked by the existing Stage 6 controls: S6-02 backup/restore remains ON HOLD, release-specific target evidence and approvals are required, and the release-control document states that hosted writes/deployment are not authorized by the local implementation record. Render logs/current deployment revision were not available in this reconciliation.

## 6. Decision and implementation record

**Decision approved by the user on 2026-10-16:** An active Store Hub `DELIVERY_WORKER` relationship establishes assignment eligibility. `CAPABILITY_MANAGEMENT` remains CLOSED for legacy capability mutations; a separate legacy `delivery_capabilities` row is not an additional Store Hub worker eligibility requirement.

Local implementation removes the legacy capability prerequisite from seller worker projection, assignment target authorization, worker offer acceptance, and assigned worker execution. Same-business active Delivery Worker relationship, `users.role = 'store_hub'`, live matching identity, active/verified business, assignment ownership/state, and existing action-specific checks remain required. Legacy Seller identities are explicitly denied by this Store Hub worker predicate. The legacy capability service and routes remain gated and unchanged.

**Verification:** Focused Node tests passed: **14 passed, 0 failed** across `DeliveryDomainFoundation.test.cjs` and `DeliveryDeclineContactStage5.test.cjs`, including a legacy Seller denial case. Changed-file ESLint passed, `npm run build` passed with the existing large-chunk warning, and `git diff --check` passed. `node scripts/verify-job215-postgres.cjs` could not run because the environment and project `.env` do not provide the required guarded local `TEST_DATABASE_URL`; the verifier refused to proceed. No hosted URL was substituted. No schema migration is required for this policy change.

**Release boundary:** The implementation is local only. No production row, capability, gate, or deployment was changed. The current Stage 6 §6.4 solo-maintainer exception only covers a specifically identified additive schema release and explicitly excludes role or authorization changes; it cannot authorize this code release. The user has since approved the narrow, one-release code-only exception recorded below. Production release remains blocked until candidate-specific controls and release authorization are completed. The older candidate's approval/window does not carry forward.

## 7. Evidence boundary

This reconciliation uses the attached screenshots, read-only Neon observations reported during this investigation, and the repository files named above. No current Render log or hosted deployment revision was inspected. Local focused tests do not establish hosted rollout behavior.

## 8. Approved one-release code-only exception and candidate record

The existing Stage 6 §6.4 solo-maintainer exception is limited to one additive schema release and explicitly excludes authorization changes. The current code change is therefore not eligible under §6.4. The user has approved a separate, one-release code-only exception with these limits:

- Scope only the exact code and documentation candidate that removes the separate legacy capability prerequisite for Store Hub workers while requiring active `DELIVERY_WORKER` membership, `users.role = 'store_hub'`, live matching identity, and an active/verified business. No schema/migration, data mutation, gate change, role grant, or other feature may be bundled.
- Bind the final immutable commit SHA, CI run, repository, Render service and deployment target, exact release window, and rollback deployment before any release action.
- Require all focused tests, Store Hub/Delivery regression checks on a guarded disposable PostgreSQL database, changed-file lint, and production build to pass for that exact commit. Record the unavailable verifier only if a guarded local database cannot be provisioned; do not silently substitute Neon production.
- Record the sole maintainer as operator, rollback decision owner, support recovery owner, and self-reviewer; state `UNAVAILABLE — SOLO MAINTAINER` for independent review and audit review. Require explicit candidate-specific residual-risk acceptance and a read-only before/after gate-state check proving `CAPABILITY_MANAGEMENT` stayed CLOSED.
- Keep the exception separate from S6-03 closure and broad Stage 6 completion. If these constraints cannot be accepted, use the standard route and obtain the named independent approvals instead.

**Policy disposition:** Approved by the user on 2026-10-16 for one release only. This is a narrow exception to the release-approval route for the code-only authorization change described above. It does not amend the additive-schema-only scope of Stage 6 §6.4 generally, close S6-03, satisfy S6-02, or authorize production access, database changes, gate changes, push, or deployment. The exact candidate still requires a release-specific go/no-go after its immutable SHA, CI and other compensating evidence are recorded.

### 8.1 Candidate-specific review record

| Field | Candidate record |
|---|---|
| Release ID | `trustnest-store-hub-delivery-worker-eligibility-20261016` |
| Repository / target | `CreatorXY1/trust-nest`; production application target `trustnest.me` (Render service/deployment identity **PENDING verification**) |
| Scope | Remove the redundant legacy capability prerequisite for Store Hub Delivery Worker assignment and execution, while retaining active same-business `DELIVERY_WORKER` membership, `users.role = 'store_hub'`, live identity match, active/verified business, and assignment/action-state checks. |
| Explicit exclusions | No schema/migration, database-row mutation, capability grant, role grant/transition, runtime-gate change, unrelated feature, or broad Stage 6 rollout. `CAPABILITY_MANAGEMENT` must remain CLOSED. |
| Candidate commit SHA | `c92b7c85c4306d68eb36541ff52a9a5f9c7467ed` (`main`; matches local HEAD). |
| CI evidence | PASS — [GitHub Actions run 38833780737](https://github.com/CreatorXY1/trust-nest/actions/runs/38833780737), commit `c92b7c85c4306d68eb36541ff52a9a5f9c7467ed`, conclusion `success`; 2/2 jobs succeeded, including lint, tests, PostgreSQL integration, frontend/backend build, Docker production smoke, security/dependency scan, and deployment gate. |
| Focused regression / lint / build | Local focused tests: 14 passed, 0 failed; changed-file ESLint passed; build passed with existing large-chunk warning. Re-run and bind all required checks to the immutable candidate before release review. |
| Disposable PostgreSQL regression | **NOT RUN** — guarded `TEST_DATABASE_URL` unavailable; hosted Neon must not be substituted. |
| Production target and active deployment SHA | Render Node service `srv-d7962qp5pdvs73bfoc50` (`trustnest`, `main`) has live deploy `dep-db8njijrjlhs73b6s26g` on commit `c92b7c85c4306d68eb36541ff52a9a5f9c7467ed`. `https://trustnest.me/api/health` returned HTTP 200 / `status: ok`. Exact custom-domain-to-service binding was not exposed by the available Render tools. A second Docker service `srv-d795vd6uk2gs73e7eso0` attempted the same SHA and reported `update_failed`; its relation to the production domain is unverified. |
| Release window (Asia/Manila) | **NOT RECORDED before deployment.** Render auto-deployed 2026-10-16 09:11:38–09:14:12 Manila (01:11:38–01:14:12 UTC), outside any previously recorded candidate-specific window. |
| Maintainer / operator / rollback decision / support recovery / self-review | Jeffrey; sole-maintainer functions are combined and are not independent approvals. |
| Independent reviewer / audit reviewer | `UNAVAILABLE — SOLO MAINTAINER` |
| Residual-risk acceptance | **NOT RECORDED for this exact candidate, target, and release window before deployment.** Earlier acceptances were scoped to other candidates/windows. |
| Gate evidence | Read-only Neon query on production branch `br-crimson-math-ani0tv6z`, database `neondb`, returned `CAPABILITY_MANAGEMENT = CLOSED` after deployment. No gate mutation occurred. A pre-deployment gate snapshot was not captured here. |
| Rollback decision | Previous Node deploy `dep-db8hk16q1p3s739re240` on commit `7ba20a41045de6255bc084eb4aaafd9540680e89` is listed as deactivated. Rollback health criteria and a rehearsed rollback were not verified. |
| Candidate disposition | **DEPLOYED BY RENDER AUTO-DEPLOY; POLICY EVIDENCE GAP.** Node service deployment completed before the GitHub run concluded, despite the CI workflow's deployment gate stating “no automatic production deployment.” Do not represent this as a release gated by successful CI or as fully compliant with the approved exception. |

### 8.2 Stop conditions

Do not proceed to release unless each pending field is completed for the same immutable candidate and target. Any code change after CI invalidates candidate evidence. Stop for a failed required check, unverified deployment target, gate not CLOSED, window expiry, scope drift, or missing rollback target. This candidate record does not claim that the live website has been fixed.

### 8.3 Observed deployment evidence and control deviation (2026-10-16)

GitHub run `38833780737` completed successfully at 01:16:28 UTC (09:16:28 Asia/Manila). Render's Node service deployment for the same commit was live from 01:14:12 UTC (09:14:12 Manila), so production deployment preceded the successful CI conclusion by approximately 2 minutes 16 seconds. Render service metadata shows `autoDeploy: yes` on `main`; the CI job named “Deployment gate (no automatic production deployment)” does not control that Render auto-deploy setting. The external health check returned HTTP 200 from `https://trustnest.me/api/health`, and a read-only Neon query after deployment confirmed `CAPABILITY_MANAGEMENT` remained CLOSED.

Render also lists a distinct Docker service for this repository whose update of the same commit ended `update_failed`; available service metadata does not establish whether it is attached to the production custom domain. The Node service is live, but the exact domain binding and the Docker service's production relevance remain unresolved. No database write, gate change, manual rollback, or manually triggered deployment was performed in this verification.

The candidate-specific release window and residual-risk acceptance were not recorded before the automatic deployment. The current evidence therefore confirms code, successful CI, live health, and a CLOSED gate, but it does not establish that deployment was authorized within the approved solo-exception controls. This is a recorded control deviation; it cannot be repaired retroactively by creating a window after the deployment. Before a subsequent production release, disable or otherwise control Render auto-deploy so the candidate-specific CI result and release window can be enforced before production changes.

### 8.4 Delivery completion gate-control policy (local implementation authorization)

**Policy reconciliation:** The Job 2.11 §32 requirement for a verified governed assignment is interpreted through the existing Model A boundary: an active `admin_assignments` row for the authenticated user with team `PLATFORM_GOVERNANCE`, functional role `PLATFORM_ADMINISTRATOR`, the canonical `platform_governance` module, and the dedicated `delivery.runtime_gate.change` permission. The HTTP middleware enforces the module and permission; the transaction revalidates the active assignment and `users.role = 'admin'` before writing.

The operation is limited to `DELIVERY_COMPLETION` and uses a version compare-and-set. The gate row and append-only `delivery_operational_audit` event commit atomically. Opening requires a bounded evidence reference plus VERIFIED references for every prerequisite named by Job 2.11 §32. This is a governance attestation mechanism: the endpoint cannot prove the truth or adequacy of external evidence links. The candidate must be independently reviewed against those references before any production use. Closing remains available as a fail-safe rollback action.

**Authorization scope:** The user authorized local-only policy reconciliation and implementation of this governed operation. This does not supersede the code-only solo-maintainer release exception's exclusions and does not authorize a hosted write, deployment, or opening the production gate. `DELIVERY_COMPLETION` and the other four runtime gates remain CLOSED pending a separate exact-candidate production release decision and evidence.
