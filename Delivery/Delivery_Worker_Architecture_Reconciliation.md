# Delivery Worker Architecture Reconciliation

**Date:** 2026-09-27  
**Scope:** Delivery Worker identity, Seller Employee management, assignment response, and post-decline availability.  
**Result:** **Architecture direction reconciled in controlled addenda; implementation remains BLOCKED pending Job 2.11 package-wide completion verification and applicable authorization.**  
**Roadmap:** The frozen Master Job Roadmap is unchanged. This report does not create a job, reopen a completed job, open a runtime gate, or authorize implementation.

## 1. Executive finding

The current direction is not a small UI extension to the previously authorized Delivery Actor design. It changes who may authenticate, manage delivery work, receive assignments, and execute deliveries. The prior Job 2.10/2.11 package and its Job 2.12 implementation authorization were based on a seller user with an `OWNER`/`MANAGER`/`STAFF` business membership and a Delivery Capability. Controlled Job 2.10 and Job 2.11 addenda now supersede those provisions for the Delivery Worker design. The current repository still enforces the older model in relevant Delivery services.

The user's newer direction is clear at the product level:

- A **Seller Employee** uses Seller Portal Delivery management, provisions Delivery Worker accounts, and assigns/reassigns delivery work.
- A **Delivery Worker** uses a worker-focused Delivery Portal, handles only offers assigned to them, and may accept or decline. A decline requires a reason and identifies that authenticated worker's contact details to the seller-side user.
- After decline, the same task must be made available to another eligible worker; the task is not recreated and a worker does not self-assign under the recommended design.
- Business Owner/Manager/Staff labels do not grant Delivery permissions. The broader seller account and business employment-verification redesign remains deferred.

That direction is now recorded in the controlling Job 2.10 amendment and Job 2.11 supplement. The full Job 2.11 package has not yet passed package-wide verification against those addenda, and no applicable implementation authorization has been recorded. Therefore implementation **cannot safely start yet**.

**Matrix timing:** The matrix below records the evidence and conflicts found before the controlled addenda were written. Rows R-01 through R-04 describe the superseded historical baseline, not the current controlling document hierarchy. Rows about repository implementation and authorization remain current unless explicitly noted.

## 2. Evidence and status matrix

| ID | Area | Evidence examined | Expected direction | Observed condition | Status |
|---|---|---|---|---|---|
| R-01 | Job 2.10 actor identity | `Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`, especially the Internal Delivery Actor definition and membership flow | Delivery Worker has a worker-only account/context; Seller Employee manages Delivery | Closed record requires an authenticated seller user, active `business_memberships`, and Delivery Capability. It allows separately capable Owners/Managers to execute. | **FAIL — direct architecture conflict** |
| R-02 | Job 2.10 management authority | Same record's allocation and role matrix | Seller Employee is the Delivery management actor; Owner/Manager/Staff labels do not decide Delivery access | Closed record gives routine assignment authority to Owner/Manager and does not grant it to Staff by virtue of Staff status. | **FAIL — direct architecture conflict** |
| R-03 | Job 2.11 active specification | `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md` | Specification must define Seller Employee management and Delivery Worker execution | It preserves Job 2.10 unchanged, seller-user identity, Owner-only capability management, and Owner/Manager/Staff matrices. | **FAIL — active contract is stale for the new direction** |
| R-04 | Job 2.11 implementation plan | `Job_2.11_Delivery_Actor_Implementation_Plan.md` | Plan must cover worker account lifecycle, Seller Employee checks, decline contact binding, and decline redistribution | Plan authorizes execution against seller membership and the previous role/capability rules. Its decline contract requires a reason but not worker contact reference or redistribution semantics. | **FAIL — scope and coverage mismatch** |
| R-05 | Existing implementation authority | `Job_2.11_Delivery_Actor_Implementation_Authorization.md` | Changed architecture requires an applicable authorization | Authorization is explicitly for Job 2.12 only under the active Job 2.11 specification and plan. It cannot be treated as authorization for a new identity/permission model after the roadmap's implementation and closure sequence. | **BLOCKED — no applicable authorization established** |
| R-06 | Database identity model | Root `schema.sql` (`users`, `business_memberships`, Delivery capability/gate declarations) | Data model must support a worker-only business relationship without granting seller-wide access | Global roles are buyer/seller/admin; business roles are OWNER/MANAGER/STAFF; Delivery capabilities link a user to a business. No Delivery Worker account/relationship is established by the checked schema. | **FAIL — target is not present in schema** |
| R-07 | Delivery authorization | `DeliveryAuthorizationService.cjs`, `DeliveryCapabilityService.cjs`, `DeliveryTaskService.cjs` | Worker commands must authorize Delivery Worker identity; management must authorize Seller Employee | Checked paths resolve seller memberships/capabilities and use Owner/Manager role checks. Capability mutation checks `CAPABILITY_MANAGEMENT` and is owner-only. | **FAIL — current code implements the old policy** |
| R-08 | Decline contact | `deliveryTask.routes.cjs` and `DeliveryTaskService.cjs` decline path | Decline reason plus verified contact associated to the authenticated worker | Route currently passes the reason and actor identity; no decline-contact contract was found in the inspected path. | **FAIL — requirement absent from current path** |
| R-09 | Availability after decline | Job 2.10 assignment lifecycle and current task service | Declined task becomes available to another worker, preserving the same task and history | Existing behavior allows seller-side reassignment. The repository and closed contract do not establish automatic successor offers. | **UNKNOWN for automatic dispatch; FAIL if interpreted as implemented redistribution** |
| R-10 | Employment verification prerequisite | Current Seller membership/invitation schema and services | Seller Employee must have a verified business relationship before managing Delivery | The proposed employee discovery and employment-proof registration flow is explicitly deferred and not established by the current checkout. | **BLOCKED prerequisite for a live Seller Employee path** |
| R-11 | Gates and domain authorities | Job 2.18 report, schema gate seed, Job 2.19 report | Preserve closed gates and existing order, QR, payment, dispute, and task-creation authorities | Five delivery runtime gates remain recorded CLOSED; the new account proposal does not authorize opening any. Existing domain boundaries remain intact in this reconciliation. | **PASS for preservation; hosted gate state UNKNOWN** |
| R-12 | Working tree boundary | Current `git status --short` | Architecture-only work must not silently overwrite concurrent implementation changes | Delivery backend/UI files are already modified and untracked in the checkout. They were not changed by this reconciliation report. Their present status does not itself prove the new model is implemented or authorized. | **BLOCKED for assessing those edits as part of this report** |

## 3. Reconciled target boundary

This section records the product direction to carry into the controlling Delivery documents. It does not claim that the current code or schema satisfies it.

| Actor | Delivery responsibility | Access boundary |
|---|---|---|
| Seller Employee | Provision business-scoped Delivery Worker accounts; view that business's delivery work; assign or reassign work to eligible workers; review decline reason and worker contact needed for follow-up | Seller Employee-to-business authority must be established by the separately deferred Seller Portal architecture; no cross-business authority; seller management does not imply execution authority |
| Delivery Worker | View own offers/tasks; accept or decline own offer; start and report only permitted execution actions for their own valid assignment | Delivery-only access; no seller-wide task view, worker provisioning, assignment, self-assignment, catalog, inventory, buyer QR, escrow/payment, or dispute authority |
| Business Owner / Manager / Staff labels | No Delivery permission is inferred from these labels | They are not the Delivery role vocabulary. This does not, by itself, remove or redesign those roles in unrelated Seller Portal modules. |

The system should use the existing approved authentication/security stack where possible, with a business-scoped Delivery Worker relationship and a Delivery-only authorization context. The global `users.role` value alone must not grant worker or Seller Employee business access. The supplement establishes these architecture requirements; the completion verification must confirm their consistency with every active Job 2.11 artifact before implementation.

### Decline and redistribution rule

The worker's decline reason is required. Contact information must be taken from the authenticated worker's verified account/contact record (or an explicitly verified replacement), not trusted from arbitrary client input. It is visible only to authorized Seller Employees of the same business and must not be copied into broad logs.

The same task remains `NOT_STARTED`; the declined assignment stays in history; no attempt is created and no order-state transition occurs. The controlling amendment now defines availability as seller-managed reassignment from the needs-assignment queue. Automatic candidate ordering, timeouts, and worker self-claim are excluded.

## 4. Preserved architecture constraints

The proposed role change does not alter these previously closed Delivery boundaries:

- One internal governed task-creation authority: `createTaskForObligation()`; no public task creation.
- Task uniqueness remains `(order_id, obligation_key)` with `standard_delivery` as the canonical key.
- `shipping_label` does not create a Delivery task; pickup request remains the governed trigger.
- Delivery owns tasks, assignments, attempts, execution state/audit, Delivery idempotency, evidence lifecycle, and worker execution behavior.
- Order State Service continues to own global order state; cross-domain transitions go through the Application Transition Boundary.
- Buyer QR, escrow/payment, and dispute authority remain separate. No fifth delivery-success writer is added.
- Existing lock order, reservation-first idempotency, transaction fencing, audit, version, and evidence contracts remain unchanged unless a later evidence-based reconciliation identifies a direct conflict.
- Runtime gates remain closed. In particular, this report does not authorize `CAPABILITY_MANAGEMENT`, `DELIVERY_COMPLETION`, `MULTI_SELLER_DELIVERY`, `EXTERNAL_PROVIDER_AUTHENTICATION`, or `EVIDENCE_RETENTION` to open.

## 5. Why implementation is not ready

There are three remaining implementation blockers:

1. **Package-wide verification is BLOCKED.** `Job_2.11_Delivery_Worker_Package_Completion_Verification.md` records missing implementation-plan coverage and unresolved scope/authorization as blockers.
2. **No applicable authorization.** The existing authorization names Job 2.12 and the old Job 2.11 package. It does not authorize replacing authentication, identity, schema, or authorization policy after the frozen roadmap's Job 2.12–2.19 sequence was completed.
3. **Seller Employee identity prerequisite is unavailable.** The separate employee registration/employment-proof system remains deferred; the Delivery design must fail closed until it supplies a verified relationship.

The dirty backend/UI changes visible in the checkout are not evidence that these blockers have been cleared. This report and its addenda did not edit or validate those changes.

## 6. Required next procedure

Before starting implementation, complete the following within the existing frozen roadmap boundaries:

1. Resolve the blockers in `Job_2.11_Delivery_Worker_Package_Completion_Verification.md`, then run another Job 2.11 package-wide verification against the controlling amendment/supplement and repository facts. Preserve the existing I-01–I-32 ledger IDs and dispositions.
2. Keep the Seller Employee/business verification flow as an explicit external prerequisite; do not expand this reconciliation into full Seller Portal architecture work.
3. If verification passes, record implementation authorization explicitly covering the amended design within an existing frozen roadmap boundary. Do not invent a job number or reuse old authorization by assumption.
4. Keep runtime gates closed until their own implementation and verification criteria are met.

The approval-ready alternative scope and staged implementation plan are proposed in `Delivery_Worker_Post_Closure_Scope_Decision_Proposal.md`. That proposal does not change this report's BLOCKED result unless the user explicitly approves it and the stated pre-implementation gates pass.

## 7. Final decision

**Architecture reconciliation result: The target direction is recorded in controlling Job 2.10 and Job 2.11 addenda. Implementation readiness remains BLOCKED.** Package-wide verification ran and is BLOCKED; applicable implementation authorization has not been recorded, and the Seller Employee-to-business identity source remains deferred. **Do not start implementation of the new account/authorization/redistribution model yet.**

This finding does not undo prior Job 2.12–2.19 completion evidence for the previous architecture, alter the frozen Master Job Roadmap, or state that the existing working-tree changes are absent. It states only that those prior records do not verify or authorize the amended worker-portal model.

## 8. Sources examined

- `Delivery/Job_2.10_Delivery_Actor_Architecture_and_Decision_Record_Refined.md`
- `Delivery/Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md`
- `Delivery/Job_2.11_Delivery_Actor_Implementation_Plan.md`
- `Delivery/Job_2.11_Delivery_Actor_Implementation_Authorization.md`
- `Delivery/Job_2.18_Delivery_Runtime_Gate_Verification_Report.md`
- `Delivery/Job_2.19_Delivery_Final_Verification_and_Closure_Report.md`
- `Delivery/Delivery_Worker_Account_and_Assignment_Plan.md`
- `Delivery/Job_2.10_Delivery_Role_Boundary_Amendment_Draft.md`
- `Delivery/Delivery_Worker_Portal_Blueprint.md`
- `schema.sql`
- `backend/src/services/DeliveryAuthorizationService.cjs`
- `backend/src/services/DeliveryCapabilityService.cjs`
- `backend/src/services/DeliveryTaskService.cjs`
- `backend/src/routes/deliveryTask.routes.cjs`

**Evidence boundary:** This is a local repository/documentation reconciliation. It is not a hosted database, deployment, or runtime verification.
