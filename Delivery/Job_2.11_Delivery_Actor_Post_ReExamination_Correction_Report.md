> **Historical correction notice (2026-09-27):** This report and its PASS/closed findings refer to the prior seller-user Job 2.11 package. Its Issue 4 reservation-first transaction correction remains a preserved invariant, but this report does not verify or authorize the changed Delivery Worker model. See the controlled Job 2.10 amendment and Job 2.11 supplement.

# Job 2.11 — Post-Re-Examination Correction Report

**Date:** 2026-09-25
**Scope:** Planning, architecture, repository-fact reconciliation, and documentation correction only.
**Implementation authorization at correction-report issuance:** CLOSED. A later controlled record, `Job_2.11_Delivery_Actor_Implementation_Authorization.md`, grants Job 2.12 only.
**Runtime gates:** CLOSED.
**Source-code/schema/database changes:** NONE.
**Tests executed:** NONE.
**Target:** Independent Re-Examination #2 and package-wide Completion Verification.

## 1. Final Decision

```text
Business Identity Architecture
→ RESOLVED

I-01–I-32 Canonical Ledger
→ PERSISTED / FROZEN

Final Reconciled Specification
→ CONSISTENT WITH BUSINESS IDENTITY OUTCOME B

Implementation Plan
→ CONSISTENT WITH FINAL SPECIFICATION

Post-Re-Examination Correction Report
→ COMPLETE 32-ITEM MATRIX

Implementation Authorization
→ CLOSED

Runtime Gates
→ CLOSED

Authorization Predicate Classes
→ EXACTLY TWO; ASSIGNMENT RESPONSE IS OPERATION-SPECIFIC CHECKS

Issue 4 StartDeliveryTask Sequence
→ CORRECTED IN ACTIVE SPECIFICATION AND PLAN; RUNTIME NOT IMPLEMENTED

Independent Re-Examination #2
→ NEXT REQUIRED STEP

Package-wide Completion Verification
→ NEXT REQUIRED STEP
```

The independent re-examination and package-wide Completion Verification are the required next steps. Neither result is implementation authorization, runtime verification, gate activation, or final Job 2.11 completion.

## 2. Repository Baseline

Correction work is documentation-only and is confined to the Job 2.11 planning/specification/report artifacts: `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`, `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`, the corrected Implementation Plan, the corrected Final Reconciled Specification, and this report. No application source, schema, migration, database, route, service, UI/client, test, or runtime-configuration change exists in this correction set, and no runtime gate state was changed.

Repository facts inspected include `schema.sql`, seller onboarding/business repositories, product creation/editing, BuyerService order creation, OrderRepository transaction/lock behavior, OrderService logistics transition, and the Job 2.11 planning artifacts.

## 3. Business Identity Decision

```text
Business Identity status: ARCHITECTURE RESOLVED — Outcome B
Runtime implementation: NOT IMPLEMENTED
Historical unprovable orders: UNRESOLVED / DELIVERY BLOCKED
```

The business identity blocker is resolved at the architecture/documentation level using Outcome B. Canonical derivation is `products.seller_id` -> `businesses.seller_account_id` -> require exactly one business -> validate business/seller eligibility -> persist `order_items.business_id`. Current OWNER membership is not the authoritative relationship.

Repository evidence establishes that product creation is server-scoped by seller user and that `businesses.seller_account_id` is the business resource-owner relationship. The membership model is many-to-many and mutable; it does not prove one seller-to-one business cardinality or historical membership.

Current repository fact: `order_items.business_id` is not yet implemented. Target architecture: new orders receive an immutable server-derived business binding. The future implementation therefore requires exact-one business resolution and fails closed on zero or multiple candidates. New orders bind business identity server-side inside the existing product-locking order transaction. Historical orders without immutable or temporally authoritative business evidence remain `UNRESOLVED / DELIVERY BLOCKED` and cannot create a Job 2.11 task. Task creation remains fail-closed until implementation establishes the binding.

See `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.

## 4. Canonical Documentation Hierarchy

1. Job 2.10 Architecture.
2. `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.
3. `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md`.
4. `Job_2.11_Delivery_Actor_Implementation_Plan.md`.
5. `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`.
6. `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md`.
7. Historical/superseded Job 2.11 artifacts.

Older Final, Refined, base Technical Design, Blocker/Unknown-State Reconciliation, and Reconciliation Change Log artifacts are explicitly marked SUPERSEDED and retained only for traceability.

## 5. Correction Matrix

| Blocker | Root Cause | Correction | Governing Artifact / Repository Evidence | Remaining Dependency | Status |
|---|---|---|---|---|---|
| Business Identity persistence | External decision only | Persisted canonical Outcome B decision: `products.seller_id` -> `businesses.seller_account_id` -> require exactly one business -> validate eligibility -> persist `order_items.business_id` | Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md; `businesses.seller_account_id` exists; `order_items.business_id` is not yet implemented | Future order-item binding, exact-one cardinality, eligibility validation | ARCHITECTURE RESOLVED — Outcome B; runtime NOT IMPLEMENTED |
| Seller to business authority | OWNER membership was proposed without cardinality proof | Server-derived `businesses.seller_account_id`, exact-one fail-closed | Business Identity Architecture Decision; schema.sql; SellerOnboardingRepository; SellerService — current DB does not enforce exact-one | Future implementation must detect 0 or >1 candidates and fail closed | IMPLEMENTATION REQUIRED |
| Historical identity | Current membership was unsafe historical proxy | Immutable order-item business binding for new orders; historically unprovable orders fail closed | Business Identity Architecture Decision; schema.sql; BuyerService; membership model | Existing historical orders lack authoritative business snapshot; no backfill from current membership | UNRESOLVED / DELIVERY BLOCKED |
| I-01 through I-32 ledger | No repository canonical ledger | Exact certified 32-item source-controlled ledger | Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md | Restored from certified Exact Implementation-Plan Issue Audit; future changes must preserve IDs | PERSISTED / FROZEN |
| Retry contradiction | Public routes plus internal command | RetryFailedDeliveryTask internal-only; no public retry route | Final Reconciled Specification; Implementation Plan | Documentation corrected; no runtime public retry route exists | CORRECTED — IMPLEMENTATION REQUIRED |
| Evidence contradiction | Competing legacy evidence-kind vocabulary (removed) | Exactly `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE` with stated bounds | Final Reconciled Specification; Implementation Plan | Runtime enforcement remains future work | CORRECTED — IMPLEMENTATION REQUIRED |
| Task uniqueness contradiction | `business_id`-based uniqueness appeared in documents | `UNIQUE(order_id, obligation_key)` with `obligation_key = standard_delivery`; `business_id` for identity/comparison only | Final Reconciled Specification; Implementation Plan | Schema implementation remains required | CORRECTED — IMPLEMENTATION REQUIRED |
| Pickup trigger binding | Task creation not tied tightly enough to existing logistics transition | `POST /api/admin/orders/:id/logistics` with `action = pickup_request`; eligible PENDING/PAYMENT_HELD/CONFIRMED/PROCESSING -> SHIPPED | OrderService.updateOrderLogistics; Implementation Plan | Runtime task creation does not yet exist | CORRECTED — IMPLEMENTATION REQUIRED |
| Transaction ownership | Repositories independently BEGIN/COMMIT/ROLLBACK | Application Transition Boundary owns transaction lifecycle; shared transaction context | BuyerRepository/OrderRepository; Implementation Plan | Adapter/refactor remains future work | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED |
| Lock ownership | Boundary vs Order State Service lock statements conflicted | Order State Service owns the actual Order FOR UPDATE lock; boundary requests it | OrderRepository FOR UPDATE; Implementation Plan | Existing B/C dispute-first behavior requires future refactor | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED |
| I-27 TOCTOU | Separate task check and transition lock | Order lock -> reread -> task check -> mutation -> commit | Implementation Plan; Final Reconciled Specification | Concurrency verification remains required | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED |
| Runtime gate authority | Five gates existed without registry | Server-side database-backed gate registry | Implementation Plan | Registry is not implemented; all gates remain closed | CORRECTED — IMPLEMENTATION REQUIRED |
| Writer model | Three-writer vs four-writer terminology | Current source = A/B/C; target = A/B/C/D; no fifth writer | Implementation Plan; Final Reconciled Specification | Current production writers remain A/B/C | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED |

## 6. I-01–I-32 Reconciliation

Issue identifiers and Original Issue statements are copied exactly from `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`. They are not renumbered, merged, split, or paraphrased. Status values are documentation/reconciliation statuses only.

| Item | Original Issue | Correction | Repository Compatibility | Status | Remaining Action |
|---|---|---|---|---|---|
| I-01 | **Three-writer terminology contradicts the actual four-writer model** The objective calls this a reconciled three-writer DELIVERED model, while Section 4 defines Writers A, B, C, and the explicitly authorized Job 2.11 Writer D. That is four production-capable writers after implementation. | Replace the three-writer terminology with wording that explicitly distinguishes the three pre-existing legacy/correction writers A-C from the new authorized delivery-originated Writer D. | Documentation only; terminology corrected | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implementation required per corrected architecture |
| I-02 | **Historical correction-task worktree baseline is embedded in the implementation plan** The paragraph beginning `For this plan-correction task...` is a historical snapshot of the plan-correction session, not the baseline that the implementation agent will actually observe. Keeping it inside the execution plan risks treating historical file state as current implementation state. | Remove the historical correction-session baseline from the executable plan. Require the implementation agent to capture a fresh baseline immediately before implementation. | Documentation only; plan corrected | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implementation agent must capture fresh baseline |
| I-03 | **Phase 0 has a sequencing/circularity problem** Phase 0 is presented as the authority/repository gate that keeps implementation closed, yet it also requires the inventory to be rerun after legacy protections are implemented. Those protections are Phase 3/4 implementation work. Therefore the plan needs to distinguish the initial pre-implementation gate from the later post-protection inventory verification. | Split Phase 0 into an initial authorization baseline and a mandatory post-Phase-4 writer re-scan gate. | Documentation only; plan corrected | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Phase 0 split implemented in plan |
| I-04 | **Database migration execution and rollback procedure is not defined** The plan says persistence is additive and says migration/schema presence is not verification, but it does not define how the migration is actually applied, ordered, validated, or rolled back operationally if deployment fails. | Specify migration artifact/application order, preflight validation, failure behavior, and additive rollback/deactivation strategy without destructive removal of required history. | Schema/migration required | CORRECTED — IMPLEMENTATION REQUIRED | Implement migration contract per specification |
| I-05 | **Capability-management command/API surface is missing** Capability management is explicitly implemented, including grant/suspend/revoke/restore behavior, but the plan never defines the command/API surface through which the owner performs those operations. Section 25 lists only delivery-execution routes. | Define the internal/publicly authorized capability-management commands or routes, DTOs, authorization middleware, expected errors, and audit behavior. | New API surface required | CORRECTED — IMPLEMENTATION REQUIRED | Implement capability-management API surface |
| I-06 | **Capability suspension/revocation effects on existing assignments are not specified in the implementation plan** The plan defines capability state transitions but does not define what implementation must do to an actor's existing ASSIGNED, ACCEPTED, or IN_PROGRESS assignment when the capability becomes suspended or revoked. That creates an authorization/state-transition decision for the implementer. | Explicitly define the effect of SUSPENDED and REVOKED capability states on each assignment/task condition and require fail-closed execution behavior plus reassignment/disposition handling. | Documentation only; plan corrected | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement capability suspension/revocation effects |
| I-07 | **Order State Service implementation contract is too abstract** The plan defines ownership conceptually but does not specify the concrete internal command/interface contract for order eligibility validation; lock acquisition; expected version handling; approved transition invocation; committed transition result; and tracking-write participation. | Define the Order State Service interface, inputs, outputs, error classes, transaction context requirements, and the exact delivery-origin transition command. | New service contract required | CORRECTED — IMPLEMENTATION REQUIRED | Implement Order State Service per concrete contract |
| I-08 | **Order-lock ownership is contradictory** Section 12 states that Order State Service owns order locking. Section 16 says the Application Transition Boundary locks the order. Section 27 again says the boundary locks the Order. These cannot all be authoritative ownership statements. | Select one owner of the actual lock operation and define whether the Application Transition Boundary requests the lock through Order State Service or directly owns the lock. Use the same model everywhere. | Documentation only; ownership resolved | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement per resolved lock ownership model |
| I-09 | **Phase dependency reference is incorrect** The plan says: This boundary must exist before Phase 9 task creation. Actual task creation is Phase 10. | Change the reference to Phase 10 and ensure the dependency chain consistently uses the actual phase numbers. | Documentation only; plan corrected | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Phase references corrected in plan |
| I-10 | **Internal/system actor attribution is undefined** Task creation requires actor attribution, but task creation is initiated by an application transition rather than necessarily a human delivery actor. The plan does not define the canonical actor identity for system/application-originated creation. | Define the system/application actor subject type, identifier, provenance fields, and audit semantics for internally initiated task creation. | New actor model required | CORRECTED — IMPLEMENTATION REQUIRED | Implement system actor attribution for task creation |
| I-11 | **Exact task-creation trigger is missing** The plan defines how task creation works once invoked, but not what exact business event/command/state transition invokes it. The implementation agent must therefore decide when a delivery task should be created. | Define the authoritative task-creation trigger, source command/event, eligible order state, and exact invocation point. | Documentation only; trigger defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement pickup_request trigger per specification |
| I-12 | **Concurrent duplicate-task behavior is incomplete** The plan says concurrency is resolved through database uniqueness and server-derived-field comparison, but it does not define the externally observable outcome. It does not specify whether the losing transaction returns an existing task, returns 409, maps a uniqueness violation to a canonical domain error, or retries. | Define deterministic duplicate behavior, including the response/error contract and whether the existing task is returned or treated as a conflict. | Documentation only; behavior defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement deterministic duplicate-task behavior |
| I-13 | **obligation_key semantics are undefined** The plan derives `(business_id, obligation_key)` but does not define the authoritative set of supported obligation keys, their derivation rules, or their exact uniqueness semantics. | Define the supported obligation-key vocabulary, derivation source, normalization, and uniqueness rule. | Documentation only; semantics defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement obligation_key per specification |
| I-14 | **Assignment-management command/API surface is missing** The plan defines assignment lifecycle states but does not define the implementation surface for proposing; assigning; reassigning; revoking; cancelling; closing; or creating a successor assignment. Section 25 contains only actor execution endpoints. | Define assignment management commands/routes, their actor classes, DTOs, errors, transaction boundaries, and audit requirements. | New API surface required | CORRECTED — IMPLEMENTATION REQUIRED | Implement assignment-management API surface |
| I-15 | **Assignment authorization/transition matrix is incomplete** The plan says the lifecycle must be enforced, but it does not fully specify which actor may perform each transition and the exact preconditions for every transition. This is particularly relevant for `PROPOSED -> ASSIGNED`, reassignment, revocation, cancellation, successor creation, and administrative intervention. | Provide an authoritative transition matrix with current state, action, actor, preconditions, next state, task effect, and audit requirement for every allowed transition. | Documentation only; matrix defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement assignment transitions per matrix |
| I-16 | **Retry transition is missing from the task state machine** The plan states that a failed attempt may retry the same task, but the task lifecycle does not define a corresponding transition such as `FAILED -> IN_PROGRESS` or an equivalent retry-state transition. Therefore the plan describes retry behavior without defining the task-state path that makes retry possible. | Define the exact retry transition and resulting task/assignment/attempt states. | Documentation only; transition defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement retry transition FAILED -> IN_PROGRESS |
| I-17 | **Retry initiating command and authority are missing** Retry is explicitly part of the architecture, but there is no command/endpoint and no definitive authority mapping for initiating it. | Define the retry operation, initiating actors, authorization requirements, assignment requirements, idempotency behavior, and API/service contract. | Internal command defined; no public API | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement RetryFailedDeliveryTask internal command |
| I-18 | **Provider-session lifecycle/control surface is incomplete** The plan defines the properties of a provider session but not the concrete lifecycle operations for issuing; revoking; expiring; rotating/replacing; and invalidating a session. There is also no defined session-establishment surface. | Define the provider-session issuance and revocation mechanisms, command/API contracts, lifecycle state, and security checks. | New API surface required | CORRECTED — IMPLEMENTATION REQUIRED | Implement provider-session lifecycle API |
| I-19 | **External object-storage compensation is missing** The plan correctly requires database/domain rollback when evidence persistence fails, but private object storage is an external system. A database rollback cannot automatically roll back an already-created object. Therefore the plan has an atomicity gap for object upload succeeds / DB transaction later fails. | Define the object-storage compensation protocol, such as transactional staging followed by commit/finalization or safe cleanup/quarantine of orphaned objects. | Storage protocol required | CORRECTED — IMPLEMENTATION REQUIRED | Implement object-storage compensation protocol |
| I-20 | **Evidence retrieval/access surface is incomplete** The plan requires evidence access authorization and audit, but does not define how an authorized buyer, seller owner, admin, or provider actually retrieves the evidence. | Define evidence read/download/projection operations, actor-specific visibility, authorization rules, URL/token handling, expiration, and access-audit behavior. | New API surface required | CORRECTED — IMPLEMENTATION REQUIRED | Implement evidence retrieval API surface |
| I-21 | **Delivery task/query/read surfaces are missing** The execution routes assume actors know which tasks/assignments they may act on, yet the plan defines no task list, task detail, assignment projection, or execution-context read operation. | Define the minimum task/query surface with server-derived projections and actor-specific filtering. | New API surface required | CORRECTED — IMPLEMENTATION REQUIRED | Implement task/query read surfaces |
| I-22 | **Retention/disposition execution contract is incomplete** The plan clearly separates completion from retention, but does not define the actual retention/disposition execution contract: selection criteria; scheduling; terminal disposition state; deletion/anonymization behavior; legal-hold precedence; retry behavior; and completion audit. | Define the retention worker/process contract and terminal disposition state machine separately from the completion gate. | New worker/process required | CORRECTED — IMPLEMENTATION REQUIRED | Implement retention/disposition execution contract |
| I-23 | **Admin Intervention scope and command ownership are incomplete** The plan names reassignment, cancellation, return/disposition, and exceptional recovery but does not define the actual operations, actor permissions, transaction boundaries, or exact state effects for each. | Define the admin intervention command matrix and explicitly distinguish task intervention, assignment intervention, and order-state intervention. | Documentation only; matrix defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement admin intervention command matrix |
| I-24 | **Admin Intervention wording contradicts the legacy correction model** The plan says admin intervention does not directly mutate global order state outside Order State Service but immediately afterward preserves Writers A, B, and C as separate authorities that can perform legacy DELIVERED corrections. That creates an internal contradiction unless legacy correction is explicitly excluded from the meaning of Admin Intervention. | Explicitly separate Job 2.11 administrative intervention commands from pre-existing legacy correction authorities A-C, and state the exact exception. | Documentation only; separation defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement per separated intervention/legacy model |
| I-25 | **Idempotency transaction sequencing is contradictory** Section 14 specifies reserve idempotency -> commit reservation -> acquire domain locks -> mutation -> finalize idempotency atomically. Section 22 instead places reservation, domain mutation, finalization, and commit inside the application-owned transaction. Section 27 again says the reservation is committed before the domain lock hierarchy. The plan therefore contains two materially different transaction models. | Define one authoritative two-phase idempotency protocol, including exactly which transaction commits the reservation and exactly which transaction owns the domain mutation/finalization. | Documentation only; protocol defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement authoritative two-phase idempotency protocol |
| I-26 | **API/DTO contracts remain underspecified** The plan identifies the endpoint names and broad fields, but does not define concrete request/response DTO schemas, field bounds, allowed values, validation rules, error-to-status mappings, and version semantics for each command. | Specify authoritative DTO schemas and validation/error contracts for every delivery command. | New DTO contracts required | CORRECTED — IMPLEMENTATION REQUIRED | Implement authoritative DTO schemas per command |
| I-27 | **Legacy correction versus task creation has a TOCTOU risk** The legacy writers perform a task-existence check, while task creation separately locks and creates the task. The plan does not explicitly require A/B/C to acquire the same Order serialization lock before their task-existence check. Without a shared serialization rule, both may observe no task and proceed. | Define the common order-row locking/serialization protocol between A-C correction and task creation. | Documentation only; protocol defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement shared Order serialization protocol |
| I-28 | **The critical legacy-correction/task-creation race is not explicitly tested** Concurrency tests cover completion, assignment acceptance, reassignment, idempotency, recovery, fencing, and deadlock-sensitive ordering, but do not explicitly name the race between legacy DELIVERED correction and Job 2.11 task creation. Given that the task-existence guard is one of the central Job 2.11 safety boundaries, this is a necessary regression. | Add deterministic concurrent tests for each relevant legacy writer versus task creation, including the two possible acquisition orders and the required fail-closed result. | New tests required | CORRECTED — IMPLEMENTATION REQUIRED | Add deterministic legacy-correction vs task-creation tests |
| I-29 | **Runtime-gate enforcement mechanism is unspecified** The plan says all gates remain closed and gives conditions for opening them, but does not identify how the runtime actually enforces those closed/open states. There is no defined feature flag, configuration source, database gate record, startup guard, middleware gate, or command-level enforcement mechanism. | Define the authoritative runtime gate mechanism and the exact enforcement point for each gate. | New gate registry required | CORRECTED — IMPLEMENTATION REQUIRED | Implement database-backed runtime gate registry |
| I-30 | **Phase-level acceptance criteria are not standardized** Phase 0 has explicit deliverables, but the later phases do not consistently define implementation evidence; verification evidence; acceptance condition; blocker condition; and phase completion criterion. | Add standardized acceptance criteria to every implementation phase, including required evidence and explicit PASS/BLOCKED conditions. | Documentation only; criteria added to plan | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Standardized acceptance criteria added to all phases |
| I-31 | **Writer C has two reason concepts without a canonical mapping** The common legacy-writer contract requires a bounded `reason`, while Writer C additionally requires nonblank `resolutionNote`. The plan does not define whether `reason = resolutionNote` or whether they are two independently required values. | Define the canonical source of the correction reason and specify whether `resolutionNote` is the audit reason, a separate dispute-domain field, or both. | Documentation only; mapping defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement canonical reason/resolutionNote mapping |
| I-32 | **Evidence manifest bounds are not concretely defined** The plan says evidence must be bounded and specifies allowed evidence categories, but does not define concrete implementation limits such as maximum item count, object size, note length, permitted MIME/type values, or total manifest size. These are security-relevant enforcement values, not merely implementation details. | Define explicit bounds and enforce them consistently at DTO, service, database, and storage layers. | Documentation only; bounds defined in spec | CORRECTED — ARCHITECTURE RESOLVED; IMPLEMENTATION REQUIRED | Implement evidence bounds at all enforcement layers |

## 7. Canonical Contracts

### Retry

`RetryFailedDeliveryTask` is internal-only. No public retry route exists. `/api/delivery/tasks/:id/retry` and `/api/seller/delivery/tasks/:id/retry` are not authorized.

### Evidence

Exactly `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE`; maximum 10 items per attempt; maximum 10 MiB/object; maximum 1,024-character NOTE; allowed MIME types `image/jpeg`, `image/png`, `application/pdf`; maximum 25 MiB aggregate. These are design requirements only.

### Task uniqueness

`UNIQUE(order_id, obligation_key)` with `obligation_key = standard_delivery`. `business_id` is a comparison/identity attribute and not a replacement uniqueness key.

### Pickup transition

`POST /api/admin/orders/:id/logistics` with `action = pickup_request` is the sole Job 2.11 delivery-task trigger. Eligible source states are `PENDING`, `PAYMENT_HELD`, `CONFIRMED`, and `PROCESSING`. Successful eligible transition is to `SHIPPED`. The transition is atomic with business derivation and task creation. `shipping_label` is not a task trigger.

### Transaction and locking

Application Transition Boundary owns transaction lifecycle. Order State Service owns the actual Order `FOR UPDATE` lock. Canonical sequence: Order lock -> reread Order -> derive/validate business -> reread task -> mutate -> commit.

### Writer model

Current source = A/B/C. Target = A/B/C/D. No fifth writer.

### Runtime gates

The future authoritative location is a server-side database-backed gate registry. It is not implemented. Runtime gates remain CLOSED. All five gates remain closed.

## 8. Negative Checks

- Client-selected business identity: prohibited by the corrected architecture.
- Client-selected authoritative seller identity: prohibited for business binding; seller is derived from the locked product.
- Current membership as historical truth: explicitly rejected.
- Current product/profile/onboarding metadata as historical truth: explicitly rejected.
- Public retry route: absent from the corrected active governing contract.
- Secondary task creation route: absent.
- `shipping_label` task creation: prohibited.
- Alternate completion writer: no fifth writer authorized; current A/B/C plus future D remain the model.

## 9. Four-Writer Preservation

Current repository target evidence remains:

```text
Current source = A/B/C
Target = A/B/C/D
No fifth writer
```

No fifth production writer was identified in the correction evidence. A fresh source scan remains mandatory before implementation authorization.

## 10. Explicit Non-Implementation Record

No application source file was edited. No schema or migration was added. No database was mutated. No runtime gate was opened. No Job 2.11 implementation test was executed. Documentation changes do not constitute implementation evidence.

## 11. Independent Re-Examination #2 Package

Required package:

- Business Identity Architecture Decision — persisted.
- Canonical I-01–I-32 ledger — persisted.
- Corrected Implementation Plan — updated.
- Corrected Final Reconciled Specification — updated.
- Post-Re-Examination Correction Report — this document.
- Contradictory historical artifacts — explicitly superseded.
- Post-Re-Examination Issue 2 runtime-gate identifier normalization — recorded in Section 13.
- Post-Re-Examination Issue 3 authorization-predicate scope correction — recorded in the Post-Re-Examination Issue 3 section; residual authorization and API-surface reconciliation — recorded in the residual Issue 3 addendum.
- Post-Re-Examination Issue 4 StartDeliveryTask idempotency transaction sequencing — recorded in the Post-Re-Examination Issue 4 section.

Independent Re-Examination #2 and package-wide Completion Verification passed. This report recorded authorization as closed at its issuance; the subsequent controlled authorization record grants Job 2.12 only.

## 12. Final Status

```text
Business Identity Architecture
→ RESOLVED

I-01–I-32 Canonical Ledger
→ PERSISTED / FROZEN

Final Reconciled Specification
→ CONSISTENT WITH BUSINESS IDENTITY OUTCOME B

Implementation Plan
→ CONSISTENT WITH FINAL SPECIFICATION

Post-Re-Examination Correction Report
→ COMPLETE 32-ITEM MATRIX

Implementation Authorization
→ GRANTED — JOB 2.12 ONLY (subsequent controlled record)

Runtime Gates
→ CLOSED

Independent Re-Examination #2
→ NEXT REQUIRED STEP

Package-wide Completion Verification
→ NEXT REQUIRED STEP
```
## 13. Post-Re-Examination Issue 2 — Runtime Gate Identifier Vocabulary

### Issue record

```text
Issue 2 — Runtime Gate Identifier Vocabulary

Original contradiction:
Final Reconciled Specification used noncanonical gate IDs that differed from the corrected Implementation Plan.

Correction:
Normalized all active runtime gate references to the canonical five gate IDs.

Canonical vocabulary:
CAPABILITY_MANAGEMENT
DELIVERY_COMPLETION
MULTI_SELLER_DELIVERY
EXTERNAL_PROVIDER_AUTHENTICATION
EVIDENCE_RETENTION

Repository compatibility:
Documentation-only terminology correction; no runtime gate registry or enforcement exists yet.

Implementation:
NOT IMPLEMENTED

Runtime gate state:
CLOSED

Independent Re-Examination #2:
REQUIRED
```

### Files corrected

- `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md` — every runtime gate reference (Executive Summary, seller-management authority, idempotency phases, completion, migration/rollout, implementation dependencies and gates, and the Post-Re-Examination #2 Correction Addendum) now uses only the canonical five gate IDs, and the addendum states that no other identifier is a runtime gate ID.
- `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md` — the multi-seller rule now references the canonical `MULTI_SELLER_DELIVERY` gate ID.

Superseded historical artifacts (base Technical Design, Refined, Final, Blocker/Unknown-State Reconciliation, and Reconciliation Change Log) retain older terminology only as explicitly marked `SUPERSEDED` traceability artifacts and are not current authority.

### Search evidence

Repository/document searches were performed across the active Job 2.11 package: the corrected Implementation Plan, the Final Reconciled Specification, this report, the I-01–I-32 ledger, `matrix_section6.md`, the Business Identity Architecture Decision, and the 32-item correction/reconciliation report.

- No active governing document uses `SELLER_CAPABILITY_MANAGEMENT_POLICY`, `DELIVERY_COMPLETION_POLICY`, `MULTI_SELLER_DELIVERY_POLICY`, or `DELIVERY_EVIDENCE_RETENTION` as a runtime gate identifier.
- `EXTERNAL_PROVIDER_AUTHENTICATION` is canonical and was not changed.
- The active vocabulary is exactly `CAPABILITY_MANAGEMENT`, `DELIVERY_COMPLETION`, `MULTI_SELLER_DELIVERY`, `EXTERNAL_PROVIDER_AUTHENTICATION`, and `EVIDENCE_RETENTION`; no seventh, alternate, suffixed, or policy-form gate identifier exists.
- No source, schema, migration, database, middleware, or test change was made; no test was executed; no runtime gate was opened.

### Gate semantics preserved

- `CAPABILITY_MANAGEMENT`: owner-only capability mutation until a narrower explicit seller permission is encoded; Manager/Staff do not gain capability mutation through this correction.
- `DELIVERY_COMPLETION`: fail-closed until all required implementation and verification conditions are satisfied.
- `MULTI_SELLER_DELIVERY`: Job 2.11 remains single-business only; multi-seller orders remain fail-closed.
- `EXTERNAL_PROVIDER_AUTHENTICATION`: external provider execution remains disabled until the TrustNest-issued provider-session authentication design is implemented and verified.
- `EVIDENCE_RETENTION`: private bounded evidence, atomic persistence, access control, audit, and retention requirements are unchanged.

### Acceptance condition

```text
Issue 2
-> CORRECTED

Active gate vocabulary
-> SINGULAR / CANONICAL

Gate semantics
-> UNCHANGED

Implementation
-> NOT IMPLEMENTED

Runtime gates
-> CLOSED

Implementation Authorization
-> CLOSED

Independent Re-Examination #2
-> NEXT REQUIRED STEP
```

This correction does not declare overall Job 2.11 complete. The only authorized next workflow step is Independent Re-Examination #2 against the corrected package.

```text
DOCUMENTATION CORRECTION COMPLETE
READY FOR INDEPENDENT RE-EXAMINATION #2
```

## Post-Re-Examination Issue 3 — Authorization Predicate Scope

### Issue record

```text
Issue 3 — Authorization Predicate Scope

Original contradiction:
The Final Reconciled Specification applied the Task Execution Predicate
to start, attempt/outcome, retry, return, and complete even though
seller-management and governed administrative operations use distinct
management authority and do not necessarily require the initiator to own
an ACCEPTED execution assignment.

Correction:
Separated the Assigned Actor Task Execution Predicate from the
Seller Management / Governed Intervention Predicate.

Assigned Actor Task Execution Predicate:
Authenticated actor + live execution authorization +
ACCEPTED assignment owned by that actor + permitted task state.

Seller Management / Governed Intervention Predicate:
Authenticated principal + applicable seller-management authority or
Governed Model A intervention authority + target scope + permitted state +
required reason/version/idempotency/audit conditions.

Repository compatibility:
Documentation-only predicate-scope correction. No implementation or
runtime enforcement exists yet.

Implementation:
NOT IMPLEMENTED

Runtime gates:
CLOSED

Independent Re-Examination #2:
REQUIRED
```

### Files corrected

- `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md` — Section 5.2 renamed to the Assigned Actor Task Execution Predicate with execution-only scope; new Section 5.3 defines the Seller Management / Governed Intervention Predicate; the assignment-state table (Section 11), task-state table (Section 12), completion (Section 16), seller surface and operation table (Section 20), API matrix (Section 21), authorization matrix (Section 23), audit design (Section 25), threat model (Section 27), traceability matrices (Sections 33, 35, and 36), the retry contract, and the Post-Re-Examination #2 Correction Addendum now distinguish execution authority from management/intervention authority.
- `Job_2.11_Delivery_Actor_Implementation_Plan.md` — retry contract, completion prerequisites, assignment-management commands, and admin intervention now select the authorization predicate by initiating authority context and state that management authority does not require `ACCEPTED` execution-assignment ownership.
- `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md` — this Issue 3 section.

### Search evidence

Searches were performed across the active Job 2.11 package — the corrected Implementation Plan, the Final Reconciled Specification, this report, the frozen I-01–I-32 ledger, `matrix_section6.md`, and the Business Identity Architecture Decision — for `Task Execution Predicate`, `Assignment belongs to authenticated actor`, `assignment.status = ACCEPTED`, `retry`, `return`, `cancel`, `reassign`, `Seller policy`, `Seller management`, `Admin intervention`, `management retry`, and `execution retry`.

- The broad execution-predicate scope statement in Final Reconciled Specification Section 5.2 (`Used by start, attempt/outcome, retry, return, and complete`) was corrected to an execution-only scope. The earlier statement in this report that Section 5.2 was the only broad execution-predicate scope statement was inaccurate: post-correction verification found a residual broad sentence in Final Reconciled Specification Section 10 (`Start, attempt, failure, retry, return, and complete require ACCEPTED`). That residual sentence has now been corrected to the explicitly scoped formulation, and the finding is recorded in the residual Issue 3 addendum below.
- No active governing document classifies seller-management or admin disposition as ordinary actor execution.
- The frozen I-01–I-32 ledger and `matrix_section6.md` were inspected and not modified; Issue 3 is recorded outside the frozen 32-item issue identities with no renumbering, rewriting, merge, or split.
- Superseded historical artifacts (base Technical Design, Final, Refined, Blocker/Unknown-State Reconciliation, and Reconciliation Change Log) remain explicitly marked `SUPERSEDED` and are excluded from current authority; any older predicate formulations in them are historical only.
- `Job_2.11_Correction_and_Reconciliation_Report.md` and `Job_2.11_Delivery_Actor_Implementation_Report.md` contain no occurrence of `Task Execution Predicate`, `assignment belongs to authenticated actor`, or `assignment.status = ACCEPTED` and require no predicate correction.

### Business isolation preserved

- Management authority remains scoped to the business authorized by the existing seller-management policy; the active business is server-derived, and no client-provided business ID establishes management authority.
- Cross-business task access, reassignment, retry, and disposition remain prohibited.
- Admin intervention remains governed by the Governed Model A target scope.

### Negative verification

1. No seller-management operation requires the management actor to own an `ACCEPTED` assignment unless the operation genuinely requires execution ownership.
2. No assigned actor gains management authority merely from holding an accepted assignment.
3. No Owner/Manager gains execution authority merely from seller-management authority.
4. Admin intervention does not require worker assignment ownership.
5. Completion remains execution-only.
6. Execution retry remains assignment-owner scoped.
7. Management retry remains seller-policy scoped.
8. Actor outcome remains assignment-owner scoped.
9. Management return/cancel/reassign remains management-policy scoped.
10. No public retry route is introduced.
11. No alternate completion route is introduced.
12. Idempotency scope remains subject + command + key.
13. Audit provenance distinguishes the initiating authority from the delivery assignment subject.
14. Business scope remains enforced.
15. No source/schema/database/runtime/test change was made.

### Acceptance condition

```text
Issue 3
-> CORRECTED

Assigned Actor Task Execution Predicate
-> EXECUTION-ONLY

Seller Management / Governed Intervention Predicate
-> MANAGEMENT/INTERVENTION-ONLY

Execution vs Management Authority
-> EXPLICITLY SEPARATED

Completion Authority
-> UNCHANGED

Retry Contract
-> INTERNAL-ONLY; EXECUTION AND MANAGEMENT CONTEXTS DISTINGUISHED

Implementation
-> NOT IMPLEMENTED

Runtime Gates
-> CLOSED

Implementation Authorization
-> CLOSED

Independent Re-Examination #2
-> NEXT REQUIRED STEP
```

This correction does not declare overall Job 2.11 complete. Implementation authorization remains closed and runtime gates remain closed. The only authorized next workflow step is Independent Re-Examination #2 against the corrected package.

```text
DOCUMENTATION CORRECTION COMPLETE
READY FOR INDEPENDENT RE-EXAMINATION #2
```

## Post-Re-Examination Issue 3 (Residual) — Authorization Predicate and API Surface Reconciliation

### Residual findings

**Finding A — residual authorization-predicate sentence.** Post-correction verification of the active Final Specification found a second broad statement in Section 10 (Assignment Access Rules): `Start, attempt, failure, retry, return, and complete require ACCEPTED plus task-state permission`. Applying `ACCEPTED` ownership to every retry/return/cancel operation contradicted the Seller Management / Governed Intervention Predicate. Section 10 now states the explicitly scoped formulation: task list/detail/order projection for an assigned actor requires `ACCEPTED` and accept/decline requires `ASSIGNED`; assigned-actor execution operations (`StartDeliveryTask`, actor execution outcomes, execution retry, delivery completion) require `ACCEPTED` plus the applicable execution-predicate and task-state conditions; seller-management retry, return/disposition, cancellation, and reassignment use the Seller Management / Governed Intervention Predicate and do not require the initiating management principal to own an `ACCEPTED` execution assignment; governed admin intervention uses Model A intervention scope and does not require worker assignment ownership; management views remain seller-policy governed and admin views remain Model A governed.

**Finding B — authority classification.** The active Final Specification preserves the two closed predicate classes: start, actor outcome, and execution retry use the Assigned Actor Task Execution Predicate; completion remains execution-only (Assigned Actor Task Execution Predicate + `DELIVERY_COMPLETION`); management retry, return/disposition, cancellation, and reassignment use the Seller Management / Governed Intervention Predicate; admin intervention uses that predicate with Governed Model A scope. Accept/decline are guarded by operation-specific checks on the authenticated actor's own current `ASSIGNED` offer. Those checks are not a third predicate class or independent authority. No occurrence grants management authority from an accepted assignment, execution authority from seller-management authority, or worker assignment ownership to admin intervention.

**Finding C — API and read-surface divergence.** The Final Specification and Implementation Plan contained competing or divergent route contracts for capability mutation, assignment management, assignment response, seller task reads, and evidence retrieval. The Plan's explicit command-level surface was selected as canonical (no stronger pre-existing Job 2.10 constraint exists), and the Final Specification was synchronized:

| Surface | Selected canonical contract |
|---|---|
| Capability mutation | `GrantDeliveryCapability` `POST /api/seller/delivery/capabilities`; `SuspendDeliveryCapability` `POST /api/seller/delivery/capabilities/:id/suspend`; `RestoreDeliveryCapability` `POST /api/seller/delivery/capabilities/:id/restore`; `RevokeDeliveryCapability` `POST /api/seller/delivery/capabilities/:id/revoke`. The grouped `PATCH /api/seller/delivery/capabilities/:id` variant was removed; no competing capability surface remains. |
| Assignment management | `ProposeAssignment` `POST /api/seller/delivery/tasks/:taskId/assignments`; `ActivateAssignment` `POST /api/seller/delivery/assignments/:assignmentId/activate`; `RevokeAssignment` `POST /api/seller/delivery/assignments/:assignmentId/revoke`; `ReassignAssignment` `POST /api/seller/delivery/tasks/:taskId/reassign`; `CancelDeliveryTask` `POST /api/seller/delivery/tasks/:taskId/cancel`; internal `CloseAssignment`; internal `CreateSuccessorAssignment`. The assignment-only cancel route was removed; the `PROPOSED -> ASSIGNED -> ACCEPTED` state machine and the two predicate classes are unchanged. |
| Assignment response | `AcceptDeliveryAssignment` and `DeclineDeliveryAssignment` at `POST /api/delivery/tasks/:id/accept` and `POST /api/delivery/tasks/:id/decline` (Plan execution surface, `expectedAssignmentVersion` retained in the DTO); the assignment-addressed variant was removed. The actor must own the current `ASSIGNED` offer and pass live actor authorization; these are operation-specific checks, not a third predicate class or independent authority. |
| Seller task reads | `GET /api/seller/delivery/tasks` and `GET /api/seller/delivery/tasks/:taskId` added to the Final Specification API matrix and Section 20, scoped to the server-derived active business with no client-authoritative business identity. |
| Evidence retrieval | `GET /api/delivery/evidence/:evidenceId` and `GET /api/orders/:orderId/delivery/evidence-summary` added to the Final Specification API matrix, with the full scoped-retrieval contract added to Section 22 (provider own accepted assignment; seller-owner authorized business; governed admin; bounded buyer projection; private storage; 60-second one-redemption opaque one-object retrieval token; redemption reauthorization; evidence-access audit; no cross-scope existence leakage; no raw object keys; visibility not broadened). |

### Route difference classification

- `GET /api/seller/delivery/capabilities` (capability listing), the delivery profile read/write routes, `GET /api/seller/delivery/history`, and the seller return/disposition route remain defined once, in the Final Specification API matrix. The Implementation Plan now states that these surfaces are enumerated in the Final Specification and defines no competing route. Classification: intentional single-source surface definitions, not documentation contradictions.
- All other route and command differences found by the comparison were documentation contradictions and have been eliminated as recorded in Finding C.
- No unexplained route or command divergence remains between the active Final Specification and the active Implementation Plan.

### Retry contract confirmation

`RetryFailedDeliveryTask` remains singular and internal-only in both active documents, with no public `/retry` route for any actor. Execution retry uses the Assigned Actor Task Execution Predicate and preserves the assignment-owner requirement. Management retry uses the Seller Management / Governed Intervention Predicate, does not require the management actor to own an `ACCEPTED` assignment, and must not impersonate the assignment subject. Both contexts operate on the same existing task, create no new task, no new assignment, and no retry-created attempt; the next attempt is created only when a subsequent execution records/finalizes an attempt. Idempotency scope remains authenticated subject + command type + idempotency key.

### Negative verification (post-correction package search)

Authorization:

- No generic statement remains that all retry/return/cancel/reassign operations require `ACCEPTED` assignment ownership; the only `ACCEPTED`-requirement statements are the explicitly scoped Section 10 formulations.
- execution retry → execution predicate; management retry → management predicate; actor outcome → execution predicate; management return/cancel/reassign → management predicate; completion → execution-only; admin intervention → Model A intervention scope: confirmed.

Authority separation:

- accepted assignment ≠ management authority; seller-management authority ≠ execution authority; admin intervention authority ≠ worker assignment ownership: confirmed; Section 23 states that role membership alone never creates an execution assignment or substitutes for assignment ownership.

Retry:

- no public `/retry` route (absent from both documents); `RetryFailedDeliveryTask` = internal-only; same task on retry; no new task; no retry-created attempt; execution retry preserves the assignment-owner requirement; management retry does not require the management actor to own an `ACCEPTED` assignment: confirmed.

API consistency:

- Route extraction and comparison performed on both documents: every delivery execution route, management route, seller/execution read surface, and evidence route is identical after correction; no duplicate competing capability surface remains (grouped `PATCH` removed); no duplicate competing assignment surface remains (assignment-only cancel removed); seller task read surface is defined consistently; evidence retrieval surface is defined consistently.

Security/business isolation:

- Business identity remains server-derived (Outcome B); client-supplied `business_id` never establishes authority or scope; cross-business access fails closed under live membership/capability/assignment joins; management commands remain business-scoped; admin commands remain Model A scoped: confirmed.

Frozen artifacts:

- I-01 through I-32 unchanged; `matrix_section6.md` unchanged; `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md` unchanged by this session. No ledger item was renumbered, merged, split, or rewritten.

Implementation boundary:

- source code changed = NO; schema changed = NO; migration changed = NO; database changed = NO; tests executed = NO; runtime gates changed = NO; implementation authorization = CLOSED. The working tree contains only documentation edits.

### Acceptance condition

```text
Residual Issue 3 authorization contradiction
-> CORRECTED

Assigned Actor Task Execution Predicate
-> EXECUTION-ONLY

Seller Management / Governed Intervention Predicate
-> MANAGEMENT/INTERVENTION-ONLY

Execution vs Management Authority
-> EXPLICITLY SEPARATED

API / Route Contract
-> SINGLE CANONICAL SURFACE

Seller Task Read Surface
-> CONSISTENT ACROSS ACTIVE DOCUMENTS

Evidence Retrieval Surface
-> CONSISTENT ACROSS ACTIVE DOCUMENTS

Retry Contract
-> INTERNAL-ONLY; EXECUTION AND MANAGEMENT CONTEXTS DISTINGUISHED

Frozen I-01–I-32 Ledger
-> UNCHANGED

Implementation
-> NOT IMPLEMENTED

Runtime Gates
-> CLOSED

Implementation Authorization
-> CLOSED

Independent Re-Examination #2
-> NEXT REQUIRED STEP
```

The package-wide search performed after the corrected edits confirms that no residual authorization or API-contract contradiction remains in the active package. This correction does not declare overall Job 2.11 complete; implementation authorization remains closed and runtime gates remain closed.

```text
DOCUMENTATION CORRECTION COMPLETE
READY FOR INDEPENDENT RE-EXAMINATION #2
```

## Post-Re-Examination Issue 4 — StartDeliveryTask Idempotency Transaction Sequencing

### Finding and correction

The prior active Implementation Plan's `StartDeliveryTask` sequence revalidated reservation ownership and then acquired the Task and Assignment locks, but omitted the required execution-authorization/expected-version revalidation before those locks. The Final Reconciled Specification already contained that step. The general idempotency wording in the Specification also ambiguously placed current authorization/state/version validation in the reservation transaction despite deferring volatile predicates until after reservation commit. This report previously referenced an Issue 4 section that was absent from the active report.

The Final Reconciled Specification and Implementation Plan have now been synchronized to the same sequence:

```text
Transaction 1
    validate request identity and pre-reservation non-mutation gates
    reserve subject-scoped idempotency
    COMMIT reservation

Transaction 2
    begin domain mutation transaction
    revalidate reservation ownership/version
    revalidate execution authorization/expected versions
    lock Task
    lock current/active Assignment
    transition NOT_STARTED -> IN_PROGRESS
    write TASK_STARTED audit
    conditionally finalize idempotency using owner/version fencing
    COMMIT
```

The Specification's general protocol now places volatile task, assignment, order, expected-version, and execution-authorization checks in the mutation transaction after reservation commit, following the applicable command-specific sequence. `StartDeliveryTask` remains execution-only and does not acquire an Order lock absent an approved order-state effect.

### Repository and verification status

No delivery `StartDeliveryTask` runtime implementation was found. This correction changes documentation only; it does not prove implementation, runtime authorization, lock behavior, idempotency fencing, or audit behavior. No source, schema, migration, route, database, test, or runtime gate was changed or executed. Implementation authorization and all five runtime gates remain CLOSED.

```text
Issue 4 documentation correction -> COMPLETE
Final Specification / Implementation Plan / Correction Report -> SEQUENCE ALIGNED
Independent Re-Examination #2 -> PASS
Package-wide Completion Verification -> IN PROGRESS
Job 2.11 completion verification -> NOT YET PASSED
Implementation authorization -> CLOSED
Runtime gates -> CLOSED
```

## Predicate Classification Clarification — Assignment Response

Independent Re-Examination #2 identified that the active Final Specification separately named an `Assignment Response Predicate` for accept/decline, which could be read as a third predicate class under the frozen two-class rule. The standalone predicate label has been removed from the active Job 2.11 contract. Accept/decline retain the closed Job 2.10 behavior: only the authenticated actor who owns the current `ASSIGNED` offer may accept or decline it, after live actor authorization and version/state validation. These are command-specific assignment-state checks; they create no independent or management/execution authority and are not a third predicate class.

The Final Specification, Implementation Plan, and this report now state the same classification: the two predicate classes remain Assigned Actor Task Execution and Seller Management / Governed Intervention. Accept/decline use operation-specific offer-response checks outside that class taxonomy. `I-01–I-32` remain unchanged; this clarification does not renumber, merge, split, or revise those frozen issue identities.

```text
Predicate classes -> EXACTLY TWO
Accept/decline -> OWN ASSIGNED OFFER + LIVE ACTOR AUTHORIZATION; OPERATION-SPECIFIC CHECKS
New authority -> NONE
Runtime implementation -> NOT IMPLEMENTED
Independent Re-Examination #2 -> PASS
Package-wide Completion Verification -> IN PROGRESS
```

## Store Hub Business Identity Technical Reconciliation (2026-09-27)

This follow-up supersedes earlier repository-status statements in this historical report where they say `order_items.business_id` is absent. Those statements record the earlier source review; current root schema and repository migration both define the nullable binding and immutability trigger, but database parity remains unknown.

### Finding

The Store Hub Stage 4 plan makes server-resolved `business_id` the owner of Store Hub products and order scope, but the earlier Job 2.11 Outcome B decision specified only `locked products.seller_id -> businesses.seller_account_id`. The current Store Hub registration path creates a business with `seller_account_id = NULL`, so that derivation cannot identify a Store Hub business. This was a real documentation and target-design mismatch; it was not proof that checkout or Delivery was implemented.

### Repository evidence and correction

The current root `schema.sql` defines `products.seller_id` without `products.business_id`, and defines nullable `order_items.business_id` with a restrictive FK and a trigger that rejects changes after insertion. `scripts/migrations/20260925_job212_delivery_foundation.sql` also contains the order-item binding and trigger. `BuyerService.createOrder()` currently uses only the legacy seller-account lookup to populate the item snapshot. The Store Hub registration repository writes `seller_account_id = NULL`. Accordingly, the current source does not implement the Store Hub product-to-order identity path. Migration application/database/hosted parity is not established by this source review.

The controlled technical contract is recorded in `Job_2.11_Store_Hub_Business_Identity_Reconciliation.md` and synchronized into the Delivery Worker supplement, the detailed Job 2.11 specification/plan, and the Store Hub Stage 4 plan/report:

- Store Hub product `business_id` is server-bound from authenticated business context and is the direct identity source at checkout.
- Eligible legacy products without that field retain the former seller-account path, requiring exactly one eligible business candidate.
- Missing Store Hub provenance, zero/multiple legacy candidates, ineligible businesses, or unresolved historical identity fail closed.
- New order items snapshot the resolved ID in the order transaction; task creation consumes that immutable snapshot only.
- No current membership or client value proves historical ownership, and no historical null value is inferred/backfilled.

### Preserved scope and status

The closed Outcome B safeguards (authoritative server derivation, immutable order-item binding, no membership-history inference, fail-closed unresolved history) are preserved. This reconciliation does not change Job 2.10, the frozen roadmap, issue IDs/dispositions I-01–I-32, the four-writer boundary, task uniqueness, authority predicates, lock order, idempotency, StartDeliveryTask sequencing, or any runtime gate. No source, schema, migration, database, test, or runtime gate was changed by this documentation reconciliation.

```text
Identity source conflict -> RECONCILED IN DOCUMENTATION
Store Hub product business_id / checkout branch -> NOT IMPLEMENTED
Legacy fallback -> SPECIFIED; current checkout only supports this path
order_items.business_id immutability -> PRESENT IN ROOT SCHEMA AND REPOSITORY MIGRATION; database parity UNKNOWN
Independent re-examination of this reconciliation -> REQUIRED
Package-wide completion -> NOT PASSED BY THIS UPDATE
Implementation authorization -> UNCHANGED
Runtime gates -> CLOSED
```

## 14. Store Hub identity implementation and independent verification update (2026-09-28)

This dated update supersedes the repository-status statements immediately above for the current worktree; it does not rewrite the historical Issue 1–4 corrections, the frozen I-01–I-32 ledger, or the earlier package-wide completion result.

- The Stage 4 migration now adds `products.product_origin` and `products.business_id`; historical rows initialize as `UNRESOLVED`. Store Hub products require business identity, and database constraints plus immutability enforcement prevent provenance gaps or reassignment.
- The independent Job 2.11 verification found and corrected a real ambiguity in this report's prior wording: a missing product `business_id` alone was described as sufficient to try the legacy fallback. The controlling rule now requires `product_origin = 'LEGACY_SELLER'`; `UNRESOLVED` never falls through.
- The aligned reconciliation passed scoped independent re-verification. Evidence and the bounded classification are in `Job_2.11_Store_Hub_Independent_Verification_Report.md`.
- Checkout snapshot behavior was still unimplemented at the time of this update and was separately authorized for implementation after the independent verification. See the independent verification report for the resulting implementation and disposable PostgreSQL evidence. Hosted database state was not verified.
- This scoped identity pass does not mark the entire Job 2.11 package complete, change the frozen roadmap, authorize opening runtime gates, or alter the historical completion-verification result.
