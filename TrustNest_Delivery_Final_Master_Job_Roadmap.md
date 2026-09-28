# TrustNest Delivery — Final Master Job Roadmap

**Roadmap status: FROZEN**  
**Execution status: Job 2.11 remains in progress**  
**Roadmap range: Jobs 2.9–2.19**  
**Purpose: durable recovery and handoff record**

> Freezing the roadmap fixes the sequence, job boundaries, dependencies, and exit gates. It does not mean that future Jobs are complete, that implementation is authorized now, or that runtime gates have passed.

## 1. Frozen roadmap at a glance

| Job | Frozen boundary | Dependency | Status in the frozen roadmap snapshot |
|---|---|---|---|
| **2.9** | Seller-Owned Delivery & Fulfillment Architecture Audit | Existing repository and preceding project records | Complete |
| **2.10** | Delivery Actor Architecture & Decision Closure | Job 2.9 | Architecture closed |
| **2.11** | Delivery Actor Implementation Specification & Technical Design | Job 2.10 | **In progress**; implementation authorization closed |
| **2.12** | Delivery Implementation Foundation | Job 2.11 implementation authorization | Not started |
| **2.13** | Delivery Domain & Authorization Foundation | Job 2.12 | Not started |
| **2.14** | Delivery Task & Assignment Lifecycle | Job 2.13 | Not started |
| **2.15** | Delivery Execution, Retry & Evidence | Job 2.14 | Not started |
| **2.16** | Delivery Completion & Governed Management | Job 2.15 | Not started |
| **2.17** | Delivery Integration & Security Verification | Jobs 2.12–2.16 | Not started |
| **2.18** | Runtime Gate Verification | Job 2.17 | Not started |
| **2.19** | Final Delivery Verification & Closure | Jobs 2.17 and 2.18 | Not started |

The primary progression is **2.9 → 2.10 → 2.11 → authorization → 2.12 → 2.13 → 2.14 → 2.15 → 2.16 → 2.17 → 2.18 → 2.19**. Jobs 2.17–2.19 also have the explicit dependencies shown above. Job 2.11 closure gates remain inside Job 2.11; they are not separately numbered Jobs.

## 2. Job boundaries, dependencies, and exit criteria

### Job 2.9 — Seller-Owned Delivery & Fulfillment Architecture Audit

**Objective:** Establish what the repository actually supports, what it lacks, and what architecture seller-owned delivery personnel require.

**Boundary:** Audit and architecture investigation only. Examine delivery and fulfillment, order lifecycle, seller/customer/admin boundaries, identity, authorization, security and privacy, payment/escrow, notifications, documentation, alternatives, and implementation gaps. Treat repository evidence as primary evidence.

**Must not do:** Modify source or schema; add delivery roles, UI, APIs, portals, authentication, or authorization; install packages; or perform refactoring or implementation.

**Dependency:** Repository and the relevant prior project records are available for investigation.

**PASS / exit criteria:** The repository and existing lifecycle are investigated; identity, authorization, actor boundaries, security, payment/escrow, and documentation are reconciled; evidence, gap, and risk findings and an architecture assessment are recorded; alternatives and a recommended next Job are documented; no implementation is performed.

**Unlocks:** Job 2.10.

### Job 2.10 — Delivery Actor Architecture & Decision Closure

**Objective:** Turn Job 2.9 findings into the closed Delivery Actor architecture without implementing it.

**Boundary:** Close the actor, capability, provider, profile, assignment, task, completion, QR, escrow, and governed-administration boundaries. Preserve the distinction between an internal seller user with active business membership and an external provider subject. Assignment authorizes or allocates work; a task represents the delivery obligation and execution.

**Must not do:** Implement the architecture.

**Dependency:** Job 2.9 audit is complete.

**PASS / exit criteria:** The architecture is internally coherent and repository-compatible; actor and authorization boundaries are closed; task and assignment are distinct; completion authority and the Order State boundary are defined; QR, escrow, and governed administration boundaries are preserved; historical contradictions are reconciled; completion verification passes.

**Unlocks:** Job 2.11.

### Job 2.11 — Delivery Actor Implementation Specification & Technical Design

**Objective:** Convert the closed architecture into an implementation-ready specification, reconcile it against repository reality, challenge and correct the package, and authorize implementation only after every closure gate passes.

**Boundary:** Specification, implementation planning, repository reconciliation, issue management, and closure verification. Job 2.11 contains the closure gates below. Independent Re-Examination #2, Completion Verification, and Implementation Authorization are not separate Jobs.

**Dependencies:** Job 2.10 architecture closure.

**Required closure sequence:**

1. Verify the outstanding correction and reconcile the active specification, implementation plan, correction report, and repository facts.
2. Complete **Independent Re-Examination #2**. Actively seek contradictions, hidden writers, authorization and state-machine flaws, API mismatches, transaction and idempotency gaps, business-identity ambiguity, evidence/retry inconsistencies, and specification-to-plan divergence.
3. Correct and re-examine any FAIL, UNKNOWN, or BLOCKED finding. Do not promote UNKNOWN to PASS by assumption.
4. Complete package-wide Completion Verification.
5. Open Implementation Authorization only after all required evidence passes.

**PASS / exit criteria:** The outstanding correction is verified; Independent Re-Examination #2 passes; findings are resolved; the final specification, implementation plan, issue ledger, correction report, and repository facts agree; business identity, the four-writer model, authorization predicates, idempotency sequencing, evidence contract, and runtime-gate vocabulary are consistent; Completion Verification passes; implementation scope is explicitly authorized.

**Current frozen status:** Specification and plan were recorded as reconciled; I-01–I-32 as persisted/frozen; implementation authorization and runtime gates remain closed; Independent Re-Examination #2 is the next required closure gate. **Job 2.11 is in progress.**

**Unlocks:** Job 2.12, only after Job 2.11 passes and implementation is authorized.

### Job 2.12 — Delivery Implementation Foundation

**Objective:** Establish the persistence, business-identity, audit, data-access, and legacy-writer foundations required by later Delivery work.

**Boundary / planned phases:** Phase 0A fresh baseline; Phase 1 schema and persistence; Phase 2 data access and transaction foundation; Phase 3 administrative/dispute audit foundation; Phase 4 legacy A/B/C protections; then Phase 0B post-protection writer re-scan. Phase 0B follows Phases 1–4; its label does not make it the second implementation step.

Includes authoritative `order_items.business_id` binding, task/assignment/attempt persistence foundations, audit persistence, protections for existing writers A/B/C, and a fresh writer inventory. Business identity must be derived authoritatively and historical identity must fail closed when it cannot be established.

**Dependency:** Job 2.11 implementation authorization.

**PASS / exit criteria:** Persistence and data-access contracts work; authoritative business identity binding and audit foundations exist; legacy A/B/C protections and legacy/task serialization are verified; the post-protection writer scan passes with no unclassified or unauthorized writer; database verification is complete. An unclassified writer blocks progression.

**Must not do:** Implement the complete task lifecycle, completion, runtime-gate opening, or final verification.

### Job 2.13 — Delivery Domain & Authorization Foundation

**Objective:** Establish the governed authorization and transaction machinery that Delivery operations require.

**Boundary:** Internal seller capability and external-provider authorization; separate execution and management predicates; Order State Service boundary; Application Transition Boundary; idempotency reservation/finalization, fencing, transaction ownership, and Delivery audit.

**Dependency:** Job 2.12.

**PASS / exit criteria:** Capability authorization and the Order State authority work; the transition boundary and shared transaction context work; idempotency reservation/finalization and fencing work; audit works; transaction ownership is verified. Execution authority remains separate from management authority.

### Job 2.14 — Delivery Task & Assignment Lifecycle

**Objective:** Make the delivery obligation executable from canonical task creation through accepted assignment, start, and attempts.

**Boundary:** Canonical pickup trigger and internal task-creation path; task uniqueness; assignment offer, acceptance, decline, revocation, successor assignment, and reassignment; `StartDeliveryTask`; task and attempt lifecycle foundations.

**Dependency:** Job 2.13.

**PASS / exit criteria:** The end-to-end `pickup_request → task → assignment → accept → start` path works with authorization, idempotency, locking, and audit intact; attempts persist and failed attempts are handled correctly; reassignment preserves task identity.

**Invariant:** One delivery obligation maps to one task; successor assignments may change. Retry or reassignment does not create a new task.

### Job 2.15 — Delivery Execution, Retry & Evidence

**Objective:** Implement delivery execution and its coupled outcomes, retries, and evidence controls.

**Boundary:** Attempts, execution outcomes, failure handling, execution and management retry, evidence creation and limits, evidence authorization/retrieval/audit, provider execution behavior, and execution state transitions.

**Dependency:** Job 2.14.

**PASS / exit criteria:** Attempts, outcomes, failure handling, retry, and evidence work; authorization and idempotency remain correct; evidence limits and access controls are enforced; execution state transitions match the governing specification.

**Invariant:** Retry reuses the same failed task; it does not create a task. Evidence is private, bounded, authorized, and audited. Provider authentication does not become a separate Job or authority.

### Job 2.16 — Delivery Completion & Governed Management

**Objective:** Implement successful completion and governed operational management.

**Boundary:** Successful completion, evidence validation, return, cancellation, governed intervention, completion audit, and order transition coordinated through the Application Transition Boundary and Order State Service.

**Dependency:** Job 2.15.

**PASS / exit criteria:** The successful flow works from accepted assignment through start, attempt, outcome, evidence, completion, and Order State transition; authorization, idempotency, audit, and business isolation hold; management intervention is governed; Delivery does not directly become global Order State authority.

### Job 2.17 — Delivery Integration & Security Verification

**Objective:** Verify the integrated implementation against the closed architecture and reconciled specification. This is a verification Job, not another implementation phase.

**Boundary:** End-to-end lifecycle, authorization, business and provider isolation, concurrency, locking, fencing, idempotency, legacy writers, four-writer model, prohibited mutation paths, evidence security, and regressions.

**Dependencies:** Jobs 2.12–2.16.

**PASS / exit criteria:** Integration and security evidence passes; concurrency, authorization, isolation, idempotency, fencing, and legacy regressions pass; no forbidden mutation path or fifth writer exists; no unresolved contradiction remains among the repository, implementation, Final Reconciled Specification, and Implementation Plan.

### Job 2.18 — Runtime Gate Verification

**Objective:** Determine and document the actual runtime state of each canonical gate from independent evidence.

**Canonical gates:**

1. `CAPABILITY_MANAGEMENT`
2. `DELIVERY_COMPLETION`
3. `MULTI_SELLER_DELIVERY`
4. `EXTERNAL_PROVIDER_AUTHENTICATION`
5. `EVIDENCE_RETENTION`

**Dependency:** Job 2.17.

**PASS / exit criteria:** Every gate has a documented state, evidence, verification result, limitations, and owner. Code presence alone is not a PASS. A gate may be PASS, FAIL, BLOCKED, or CLOSED BY DESIGN when that matches the governing architecture and evidence. Gate states must not be conflated.

### Job 2.19 — Final Delivery Verification & Closure

**Objective:** Prove that the complete Delivery capability works as one governed system; this Job adds no feature boundary.

**Dependency:** Jobs 2.17 and 2.18.

**Required demonstration:** Eligible order → authoritative business identity → task → assignment → actor acceptance → start → attempt → outcome → evidence → retry when needed → successful completion → Order State transition, with audit, idempotency, fencing, business/provider isolation, and runtime-gate evidence.

**PASS / exit criteria:** The required end-to-end and independent verification evidence exists, all required boundaries and gates are accounted for, and TrustNest Delivery is demonstrably **IMPLEMENTED + TESTED + VERIFIED + GOVERNED**. Only then is final Delivery closure complete.

## 3. Frozen architecture and execution invariants

These invariants apply across Jobs 2.9–2.19. Later Jobs implement and verify them; they do not casually redesign them.

- Delivery owns delivery execution; the Order State Service owns global order state, coordinated through the Application Transition Boundary.
- Delivery does not take over buyer QR, escrow/payment, or dispute authority.
- The intended global `DELIVERED` model has exactly four writers: existing A/B/C plus future Delivery-originated D. **No fifth writer.**
- Delivery-originated successful completion has one authoritative route: `POST /api/delivery/tasks/:id/complete`.
- Task and assignment are distinct. One obligation retains one task across reassignment and retry.
- Execution authorization and seller-management/intervention authorization remain separate.
- Business identity is established authoritatively; historical identity is not guessed.
- Idempotency, fencing, audit, and required transaction/locking rules remain governed by the Final Reconciled Specification and Implementation Plan. This roadmap assigns ownership; it does not replace those technical specifications.
- Evidence is private, bounded, authorized, audited, and retention-aware.
- Runtime gates remain closed until their own implementation and verification evidence justifies a state. A specified capability or existing route alone does not open a gate.

## 4. Runtime-gate record

The canonical gate names are fixed as listed under Job 2.18. In the frozen Job 2.11 snapshot, **all runtime gates were CLOSED**. They are verified downstream in Job 2.18 and must not be reported as passed just because the roadmap is frozen or implementation has begun.

## 5. Current stopping point and restart instructions

### Frozen roadmap snapshot

| Item | Recorded state |
|---|---|
| Job 2.9 | Complete |
| Job 2.10 | Architecture closed |
| Job 2.11 | **In progress** |
| Job 2.11 implementation authorization | Closed / not granted |
| Job 2.11 next closure gate | Independent Re-Examination #2 |
| Jobs 2.12–2.19 | Not started |
| Runtime gates | Closed |

### Repository handoff check

A later TrustNest work record dated **2026-09-23** reports that Job 2.11 implementation stopped at a Phase 0 blocker: an additional active `DELIVERED` writer was found in the admin dispute PATCH path. The implementation report was marked **IMPLEMENTATION INCOMPLETE**; no Delivery source/schema implementation was completed and runtime gates remained fail-closed. Treat this as a repository handoff warning that must be reconciled against the current checkout and active Job 2.11 artifacts before proceeding. It does not create or renumber a Job and does not change the frozen roadmap.

**Safe restart sequence:**

1. Open the current Job 2.11 Implementation Report, Implementation Plan, Final Reconciled Specification, correction report, and blocker/unknown reconciliation from the active project package.
2. Verify the Issue 4 correction and reconcile the active-source writer inventory, including the reported admin dispute PATCH path, against the four-writer invariant. Update the authoritative Job 2.11 package and required safeguards if current evidence confirms the discrepancy.
3. Complete Independent Re-Examination #2 against the reconciled active package; record PASS / FAIL / UNKNOWN / BLOCKED for findings and resolve every non-PASS before closure.
4. Complete Job 2.11 Completion Verification and obtain explicit implementation authorization.
5. Only then begin Job 2.12. Keep runtime gates closed until Job 2.18 evidence supports their individual states.

The Phase 0 finding is a **stop condition**, not permission to implement around the conflict. Preserve unrelated working-tree changes and do not treat a written roadmap or specification as proof of repository implementation.

## 6. Freeze declaration and change control

**MASTER JOB ROADMAP = FROZEN / FINAL.** Final roadmap verification recorded PASS for dependencies, boundaries, completeness, architecture preservation, sequencing, runtime-gate separation, final-goal coverage, and the missing/duplicate/circular/out-of-order/uncontrolled-path checks.

Do not redesign or add Jobs. If new repository evidence proves a genuine contradiction, document it and use a controlled roadmap revision; do not silently change Job numbering, boundaries, or dependencies. Project status may advance only when its required evidence and exit criteria pass.

## 7. Source and authority note

This backup records the frozen roadmap from the referenced **“Check shared chat”** conversation (2026-09-25) and the later Job 2.11 Phase 0 implementation report known at handoff time (2026-09-23). The active repository and current governing Job 2.11 artifacts remain authoritative for implementation facts and present status. Revalidate those facts when resuming work; preserve this roadmap’s frozen structure unless a controlled revision is justified by evidence.
