# Job 2.11 Correction / Reconciliation Report

**Date:** 2026-09-23  
**Scope:** Planning and repository reconciliation only. No Job 2.11 implementation, migration, runtime-gate activation, source edit, database mutation, or test execution was performed.

## 1. Decision and stopping condition

The authoritative 32-item issue ledger was not found in the repository. Repository-wide search covered Job 2.11 documents and searched the requested numbering and ledger phrases (`Issue 1` through `Issue 32`, `32-item`, `32 item`, issue/correction/reconciliation/blocker ledger). No candidate ledger or exact 32-item baseline was located. Per the correction request, item-level reconciliation stops here. No issue wording or issue numbers have been reconstructed.

This report records independently verifiable plan contradictions and repository compatibility findings, but they cannot be assigned to original issue numbers without the source ledger. The matrix is therefore not fabricated, and no item is declared closed.

## 2. Worktree protection record

Pre-inspection status was captured before repository inspection. The checkout was on branch `main`, commit `3b077fb6d78abfcbfa5ff1cfa8e89003ef9b2287`. Existing modified and untracked paths at that point were:

```text
 M PROJECT_REVIEW.md
 M TECHNICAL_ARCHITECTURE.md
 M schema.sql
?? Job_2.10_Delivery_Actor_Architecture_Completion_Verification.md
?? Job_2.10_Delivery_Actor_Architecture_and_Decision_Record.md
?? Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Corrected.md
?? Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md
?? Job_2.11_Delivery_Actor_Blocker_and_Unknown_State_Reconciliation.md
?? Job_2.11_Delivery_Actor_Implementation_Plan.md
?? Job_2.11_Delivery_Actor_Implementation_Report.md
?? Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design.md
?? Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final.md
?? Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md
?? Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Refined.md
?? Job_2.11_Delivery_Actor_Reconciliation_Change_Log.md
?? Job_2.7.1_Backend_Runtime_Adversarial_Authorization_and_Manual_Governance_Verification_Report.md
?? Job_2.8.1_Case_Docket_and_RFI_Architecture_Integration_Review.md
?? Job_2.8.2_Case_Docket_and_RFI_Verification_Report.md
?? Job_2.8.3_Correction_and_Reconciliation_Report.md
?? Job_2.8.4_Completion_Verification_Report.md
?? Job_2.8_Case_Docket_and_RFI_Implementation_Report.md
?? Job_2.8_Final_Closure_Report.md
?? Job_2.8_Final_Closure_Route_Reconciliation_Report.md
?? Job_2.9.1_Delivery_Actor_Architecture_and_Boundary_Investigation.md
?? Job_2.9_Seller_Owned_Delivery_and_Fulfillment_Architecture_Audit.md
?? docs/01-erd.puml
?? docs/02-use-case.puml
?? docs/03-seq-auth.puml
?? docs/04-seq-order-escrow.puml
?? docs/05-seq-dispute.puml
?? docs/06-seq-onboarding.puml
?? docs/07-component.puml
?? docs/08-state-diagrams.puml
?? researcher-voice-manuscript-editor.SKILL.md
```

The existing modified files and untracked Job 2.11 documents were not edited or overwritten. This report is a new file.

## 3. Deliverable 1 — 32-item reconciliation matrix

**Status: BLOCKED — authoritative ledger unavailable.** The requested table must contain exactly the canonical ledger issue numbers and wording. Neither the 32 rows nor substitute issue labels are provided here. No item statuses are assigned; aggregate item counts remain zero because reconciliation could not start, not because issues were closed.

The next action is to provide or restore the authoritative ledger and establish which version supersedes any competing copy. Only then can each issue be mapped through required correction, authoritative plan/spec location, repository compatibility, remaining risk, and disposition.

## 4. Architecture correction register

| Topic | Current authoritative-plan evidence | Repository compatibility | Correction decision / remaining work |
| --- | --- | --- | --- |
| Retry exposure | The implementation plan describes an internal application-boundary retry at line 377, but line 417 includes retry among public execution API commands. The Final Reconciled specification exposes `/api/delivery/tasks/:id/retry` and `/api/seller/delivery/tasks/:id/retry` at lines 478–479. Earlier Final, Refined, and base design documents also contain public retry routes. The plan says retry creates the next attempt, while the Final Reconciled state table says a new attempt is created later (line 324). | **CONFLICT.** A repository-wide search found no implemented delivery retry route or delivery task service; this is a documentation contract conflict. | Retain the requested canonical contract: `RetryFailedDeliveryTask` is an internal-only application-boundary command. Remove every public retry route and public DTO/API classification from all Job 2.11 documents. Define it as authorized for the assigned actor or the explicitly governed owner/manager/admin policy; require `FAILED`, a non-terminal task, valid active assignment, live capability/provider revalidation, expected task and assignment versions, and command idempotency. Retry keeps the same task and transitions it to `IN_PROGRESS`; it writes `TASK_RETRIED` in the owning transaction but does not create an attempt row. Allocate the next positive attempt number transactionally when that subsequent attempt is recorded/finalized, matching the Final Reconciled state table. Return canonical task/assignment state, committed versions, correlation ID, and replay indicator. Stale versions, invalid state/assignment, authorization revocation, and idempotency conflicts must produce explicit safe conflicts. |
| Evidence vocabulary | The implementation plan line 399 accepts `PHOTO`, `DOCUMENT`, `SIGNATURE`. The reconciled specification and blocker reconciliation use `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE` (Final Reconciled lines 626 and blocker reconciliation line 173). | **CONFLICT.** No delivery evidence schema, DTO, or evidence service exists to resolve this in runtime behavior. | Use the higher-authority Final Reconciled specification vocabulary as the canonical target: `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE`. Propagate it through plan, DTO, schema, manifest, validation, API docs, tests, and read projections. There is no implemented Job 2.11 value requiring aliases or migration. Keep private object references and structured notes distinct from public URLs or unrestricted uploads. |
| Business identity | The plan requires server-derived seller/business identity and rejects client authority identifiers (lines 98, 381–385). | **UNKNOWN / ARCHITECTURAL BLOCKER.** `order_items` stores `seller_id`; products also key seller ownership by user. `business_memberships` is many-to-many. There is no `order_items.business_id` or immutable business snapshot/obligation link. `seller_onboarding_applications` stores a nullable business ID keyed by seller, but that does not prove which business fulfilled a particular historical order item or prevent later reassignment. | Record `BUSINESS IDENTITY = ARCHITECTURAL BLOCKER`. Do not accept a client `business_id`, and do not infer a historical order relationship from current membership or nullable onboarding data. Establish from authoritative domain evidence how each order obligation binds to a business at order/task creation, whether that binding is immutable, how mixed seller/business orders are counted, and which rows are locked. Until that source relationship exists, task creation must fail closed; the 1-business predicate and multi-seller error are not repository-proven. |
| Administrative/dispute correction audit | The plan Phase 3 requires actor, writer, order/dispute, bounded reason, request metadata, and same-transaction rollback (lines 148–152). It separately requires Writer C `reason` and `resolutionNote` (Phase 4). | **PARTIAL.** `audit_trail` can hold user, order, IP, user-agent, and metadata, but inspected Writers A/B/C do not write a dedicated correction audit. Dispute status trigger/history does not supply the required reason and authenticated attribution. Existing transaction wrappers can carry an audit insert on their current client. | Keep a dedicated correction audit contract for all A/B/C. Writer C must require independently supplied canonical audit `reason` and dispute `resolutionNote`; never derive one from the other. The audit insert must share the order/dispute mutation transaction and roll back with it. Decide whether the existing `audit_trail` can meet the dedicated contract with a stable bounded metadata schema or an additive dedicated table is needed; the current plan calls for an audit foundation but does not specify the concrete storage record/schema. |
| Legacy/task creation serialization | Plan Phase 4 requires both paths to acquire the same order lock before task check/uniqueness and mutation (lines 162–177). | **CONFLICT / NOT IMPLEMENTED.** Writer A’s admin transaction reads the order without `FOR UPDATE` before updating. Writers B/C lock a dispute row first; their order reads are not `FOR UPDATE`. Task creation does not exist. The logistics-specific order `FOR UPDATE` is used on a separate path and is not the shared correction/task rule. | Required serialized outcomes: **Case A, legacy correction locks first:** it checks no task and applies only an otherwise-valid taskless correction, then commits; task creation waits, rereads the committed order under the same lock, and fails if the obligation is no longer eligible. **Case B, task creation locks first:** it validates and creates the task under the order lock, then commits; legacy correction waits, checks task existence under that same lock, and rejects. Both paths must re-read state after acquiring the lock. Define a global lock order covering dispute and order rows, and ensure existing Writer B/C dispute-first behavior cannot invert a future order-first path. |
| Shared transaction ownership | Plan Phase 7 says the Application Transition Boundary owns begin/commit/rollback and passes one context to both services. | **CONFLICT / PREREQUISITE.** Current `OrderRepository.withTransaction` and `DisputeRepository.withTransaction` independently connect, begin, commit/rollback, and release a client. No shared cross-domain transaction boundary exists. | Implement only after design is corrected: boundary receives one pool client, owns lifecycle, passes that client to repositories/services, and repositories expose client-taking operations without nested `withTransaction` commits. Specify error propagation and prohibit services from owning nested transaction lifecycle. Prove compatibility with Writer A/B/C before using the boundary for task creation or completion. |
| Order state ownership | Plan assigns order lock/version/eligibility/DELIVERED/tracking to Order State Service, with task lifecycle and delivery idempotency in Delivery Service. | **PARTIAL.** Existing order status writers are spread across OrderService and DisputeService; no Order State Service exists. Buyer QR and escrow are separate existing authorities. | Preserve the planned ownership boundary as a target, not a current fact. Order State Service must not absorb QR, escrow, or dispute authority. The application boundary coordinates services; Delivery Service must not become a global order-state writer. Reconcile actual callers and transaction participation before implementation. |
| Four-writer model | Existing reconciliations identify A admin order correction, B seller-wins dispute resolution, C admin dispute correction; D is the future delivery completion writer. | **PARTIAL.** Source scan confirms the three existing legacy `DELIVERED` write paths; no delivery task completion writer exists. Readers, allowlists, and analytics are not writers. | Preserve exactly A/B/C plus the explicitly authorized D when implemented. Do not reinterpret A/B/C as delivery writers or add another writer. Repeat the complete production writer scan after the plan is corrected and before any implementation gate. |
| Idempotency, recovery, fencing | Plan specifies subject + command + key scope and two transactions, reservation ownership/version, CAS recovery, and stale-owner fencing (Phases 8 and 25). | **PARTIAL / NOT REUSABLE AS-IS.** Current checkout uniqueness is `(buyer_id, checkout_key)` and payment idempotency is payment-intent/provider scoped. No generic delivery command idempotency table or recovery/fencing mechanism exists. | Keep the delivery protocol as new domain functionality. Do not claim checkout/payment idempotency proves compatibility. Future schema and executable tests must verify subject XOR, command/key uniqueness, safe replay data, lease, reservation version, token hash, CAS transfer, stale-owner rejection, and atomic mutation/finalization. |
| Evidence, storage, retention | The Final Reconciled spec defines private bounded evidence and 180-day retention; the plan separates capture/completion from later retention (line 539). | **PARTIAL / IMPLEMENTATION PREREQUISITE.** No Job 2.11 evidence manifest/storage adapter exists; actual private object-store configuration is not established by this inspection. | Preserve the order `private evidence foundation -> completion -> retention/disposition`. Completion requires authorized private storage, bounded immutable manifest, evidence references, access audit, legal-hold and retention metadata, fail-closed storage, and staged/orphan reconciliation. A database rollback cannot undo an external object write; staged objects require explicit finalize/reconcile/cleanup states. Retention worker remains a later operation, not a completion prerequisite. |
| Runtime gate architecture | Plan line 543 says a server-side persisted/configured registry is authoritative and defines version, owner, reason, evidence, startup validation, command-boundary enforcement, and fail-closed behavior. | **PARTIAL / PLAN UNKNOWN.** No runtime gate registry exists. “Persisted/configured” leaves the authoritative location and precedence between database and configuration unspecified. | Before a corrected plan is submitted, select one server-authoritative persistence location and define gate identifier, state, version, owner, change reason, evidence references, audit record, startup validation, and per-command-boundary enforcement. A database-backed registry is compatible with the plan’s durable/audited requirements, subject to an explicit migration and fail-closed read design. Documentation cannot be gate state. No gate was activated. |
| Database verification | Plan enumerates FK, XOR, composite-reference, uniqueness, immutable attempt, bounded-field, idempotency, attempt-number, assignment, and successor constraints (Phase 1 / verification sections). | **VERIFICATION PREREQUISITE.** No Job 2.11 tables, migrations, or constraint suite exist. The pasted request’s `TEST_DATABASE_URL` and Docker availability are claims, not Job 2.11 verification evidence. | Mark no Job 2.11 database invariant verified. After authorized schema implementation, execute PostgreSQL tests for every listed constraint against a disposable test database and report infra availability separately from feature verification. |
| Phase dependency order | Current plan orders delivery persistence/data access, correction audit, legacy guards, capability/identity, Order State Service, application boundary, idempotency, delivery audit, task creation, assignment, lifecycle, attempts, provider/evidence, completion, operations, verification. | **PARTIAL.** The high-level order largely matches the required dependency chain; current artifacts are not implemented. The shared order lock, identity provenance, and transaction mechanism remain unresolved prerequisites to task creation. | Retain the dependency order, but do not treat headings/phases as proof. Gate task creation on proven business identity and one shared order serialization/transaction boundary. Gate completion on evidence capture/private storage and database verification; keep retention later. |

## 5. Deliverable 3 — Repository compatibility register

| Correction | Current repository fact | Target requirement | Compatibility | Action |
| --- | --- | --- | --- | --- |
| Retry | No delivery route exists; documents expose two public retry routes and also claim internal-only retry. | Internal-only application command. | **CONFLICT** | Reconcile all Job 2.11 retry mentions; remove public retry routes and define one internal command contract. |
| Evidence enum | No delivery evidence schema; plan and reconciled spec disagree. | One canonical enum. | **CONFLICT** | Adopt `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE` from Final Reconciled spec and propagate. |
| Business derivation | Order item/product seller identity is user ID; membership is many-to-many; order item lacks business link/snapshot. | Server-derived stable business for the specific obligation. | **UNKNOWN / BLOCKED** | Establish authoritative immutable relationship before planning task creation. |
| Correction audit | Generic audit table exists; A/B/C do not establish required correction records. | Attributed, reasoned, same-transaction correction audit. | **PARTIAL** | Specify record/schema and transaction participation for each writer. |
| Serialization | Current writers use inconsistent/no order locking; no task creation. | Shared Order lock for legacy corrections and task creation. | **CONFLICT** | Establish and implement a common lock protocol after transaction/lock-order design. |
| Transaction owner | Repository wrappers own their own client and commit. | One cross-domain boundary owns transaction lifecycle. | **CONFLICT** | Introduce one client/context path and make participants transaction-aware. |
| Four writers | A/B/C exist; D absent. | Three legacy writers plus one planned delivery completion writer. | **PARTIAL** | Preserve A/B/C; introduce D only through the approved boundary; repeat writer scan after plan reconciliation. |
| Idempotency | Checkout/payment idempotency only. | Delivery subject/command/key state machine with fencing/recovery. | **PARTIAL** | Design and verify as a new delivery-domain protocol. |
| Runtime gate | No registry. Plan allows “persisted/configured.” | One authoritative server-side location and command enforcement. | **UNKNOWN** | Select location and specify lifecycle before corrected-plan review. |
| Database constraints | No Job 2.11 persistence or constraint suite. | Executable PostgreSQL verification. | **VERIFICATION PREREQUISITE** | Verify only after authorized schema/test implementation against `TEST_DATABASE_URL` explicitly set to disposable infrastructure. |

## 6. Deliverable 4 — Unknown and blocker register

### Plan blockers

- Authoritative 32-item ledger and supersession history are missing; item-level reconciliation cannot proceed.
- Retry/API exposure remains directly contradictory across the plan and specifications.
- Business identity for an order obligation cannot be derived from the current stable order-item relationship.
- Shared order serialization and transaction ownership are not reconciled to current repository transaction/lock semantics.
- Runtime gate persistence location and source-of-truth precedence are unspecified.
- The administrative correction audit storage contract is not concrete enough to verify.

### Implementation prerequisites

- Delivery persistence, repositories, command transaction context, Order State Service, Application Transition Boundary, and delivery audit do not exist.
- Writers A/B/C need task-state protection, reason enforcement, dedicated attributed audit, and a common order lock before delivery completion can be enabled.
- An authoritative business-to-order-obligation binding and multi-business counting rule are required before task creation.
- Private evidence storage and staged/orphan reconciliation are required before completion.
- Runtime gate registry and command-boundary enforcement must be implemented before any gate can open.

### Verification prerequisites

- PostgreSQL schema/migrations and executable constraints for FKs, XOR, composite-reference integrity, uniqueness, partial uniqueness, immutable attempts, bounded fields, idempotency, attempt numbers, active assignment, and successor integrity.
- Concurrency evidence for both legacy-correction/task-creation lock orderings, completion, assignment races, idempotency recovery/fencing, and audit rollback.
- Authorization, security, evidence access, storage failure, and A/B/C/D regression evidence.
- Disposable database/runtime availability must be checked at implementation time. Infrastructure availability alone is not feature verification.

### Non-blocking unknowns

- Exact object-storage provider/configuration and cleanup worker mechanics can remain implementation choices after the private storage contract is fixed.
- Retention/disposition worker details are later operational work, provided legal hold and retention metadata exist before completion and the completion gate does not depend on the worker.
- Specific indexes and constraint expressions are implementation details until schema is authored, but must then be executable and verified.

## 7. Corrected implementation plan status

No revised implementation plan is issued in this cycle. The source ledger prerequisite failed, and the request requires the item-level reconciliation before revising the plan. The architecture register above records decisions and corrections for the independently confirmed conflicts, but it does not claim the underlying ledger issues are closed. The current implementation plan remains an uncorrected, dirty/untracked input artifact pending restoration of the ledger and another reconciliation pass.

No tests were run, consistent with the planning-only scope. No migrations, runtime gates, source files, or database state were changed.

## 8. Root-cause dependencies (not item-number assignments)

The missing issue ledger prevents mapping these causes to original item numbers. The source-grounded dependency relationships are:

```text
No stable order-obligation-to-business relation
    -> business identity cannot be derived safely
    -> seller-business count and task ownership are unproven
    -> task creation must fail closed

No shared transaction owner/client propagation
    -> correction audit cannot be proven atomic with legacy mutation
    -> task creation/completion cannot be cross-domain atomic

No common Order serialization lock
    -> legacy correction/task creation race remains open
    -> task existence and uniqueness cannot jointly guard authority

Cross-document contract drift
    -> public/internal retry conflict
    -> evidence DTO/schema vocabulary conflict

No delivery idempotency registry
    -> recovery ownership and fencing are target-only
    -> checkout/payment behavior cannot establish delivery replay guarantees
```

These are shared architectural causes; symptom-level item counts must wait for the canonical ledger.

## 9. Re-examination handoff

After the authoritative ledger is restored:

1. Reconcile exactly its 32 numbered items and original wording.
2. Map each item to the correction evidence, compatibility findings, root cause, status, and remaining action.
3. Resolve the remaining architecture decisions, especially business identity, retry exposure, transaction/lock design, correction-audit storage, and runtime gate persistence.
4. Update the implementation plan only after the matrix and architecture register are complete.
5. Submit the corrected plan for independent re-examination. Implementation authorization remains a separate later decision.

# JOB 2.11 CORRECTION / RECONCILIATION REPORT

32-ITEM LEDGER SOURCE: NOT FOUND IN REPOSITORY; AUTHORITATIVE SOURCE NOT ESTABLISHED
32-ITEMS RECONCILED: 0 — STOPPED BEFORE ITEM-LEVEL RECONCILIATION
CLOSED: 0
PARTIALLY CLOSED: 0
OPEN: 0
CONTRADICTED: 0
UNKNOWN: 0 — NO ISSUE-LEVEL STATUS ASSIGNED WITHOUT THE LEDGER

RETRY/API CONTRACT: CONTRADICTED — PUBLIC RETRY ROUTES IN SPECIFICATION CONFLICT WITH INTERNAL-ONLY PLAN TEXT; CORRECT TO INTERNAL-ONLY
EVIDENCE VOCABULARY: CONTRADICTED — PLAN ENUM CONFLICTS WITH FINAL RECONCILED SPECIFICATION; CANONICAL TARGET IS PHOTO, SIGNATURE_REFERENCE, NOTE
BUSINESS IDENTITY: ARCHITECTURAL BLOCKER — NO STABLE ORDER-OBLIGATION-TO-BUSINESS RELATIONSHIP ESTABLISHED
CORRECTION AUDIT: PARTIAL — REQUIRED FIELDS/TX CONTRACT PLANNED; CURRENT WRITERS DO NOT WRITE THE DEDICATED RECORD AND STORAGE SHAPE IS UNSPECIFIED
TRANSACTION OWNERSHIP: CONFLICT — CURRENT REPOSITORY WRAPPERS OWN LOCAL TRANSACTIONS; NO SHARED CROSS-DOMAIN OWNER EXISTS
ORDER SERIALIZATION: CONFLICT — CURRENT WRITERS DO NOT SHARE THE REQUIRED ORDER LOCK / TASK-CHECK RULE
FOUR-WRITER MODEL: PARTIAL — A/B/C EXIST; D IS TARGET-ONLY; NO FOURTH PRODUCTION DELIVERY WRITER FOUND
IDEMPOTENCY / FENCING: PARTIAL — TARGET PROTOCOL SPECIFIED; CURRENT CHECKOUT/PAYMENT MECHANISMS ARE NOT A COMPATIBILITY PROOF
EVIDENCE / STORAGE: PARTIAL — TARGET POLICY SPECIFIED; PRIVATE JOB 2.11 CAPTURE FOUNDATION IS ABSENT
RUNTIME GATE ARCHITECTURE: PARTIAL — TARGET REGISTRY BEHAVIOR IS DESCRIBED; AUTHORITATIVE PERSISTENCE LOCATION IS UNRESOLVED
DATABASE VERIFICATION PREREQUISITE: OPEN — NO JOB 2.11 SCHEMA/MIGRATION OR EXECUTABLE CONSTRAINT SUITE EXISTS

REMAINING PLAN BLOCKERS: AUTHORITATIVE LEDGER; RETRY EXPOSURE; BUSINESS IDENTITY; SHARED TRANSACTION/ORDER LOCK DESIGN; AUDIT STORAGE CONTRACT; RUNTIME GATE SOURCE OF TRUTH
IMPLEMENTATION PREREQUISITES: DELIVERY PERSISTENCE; TRANSACTION-AWARE REPOSITORIES; CORRECTION AUDIT; LEGACY GUARDS; BUSINESS IDENTITY; ORDER STATE SERVICE; APPLICATION BOUNDARY; IDEMPOTENCY; PRIVATE EVIDENCE FOUNDATION
VERIFICATION PREREQUISITES: EXECUTABLE POSTGRESQL CONSTRAINT SUITE; CONCURRENCY/LOCK ORDERING; WRITER A/B/C/D REGRESSION; AUTHORIZATION/SECURITY; AUDIT ROLLBACK; STORAGE FAILURE/ACCESS; RUNTIME-GATE ENFORCEMENT

FINAL CORRECTION / RECONCILIATION DECISION:
CORRECTION / RECONCILIATION = BLOCKED

IMPLEMENTATION AUTHORIZATION = CLOSED
