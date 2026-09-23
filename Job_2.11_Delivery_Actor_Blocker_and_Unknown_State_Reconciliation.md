# Job 2.11 - Delivery Actor Blocker and Unknown-State Reconciliation

**Date:** 2026-09-23  
**Role:** Senior software architect and repository auditor  
**Scope:** Specification and architecture reconciliation only. No delivery implementation, migration, route, service, UI, test, or production code was added.

> **2026-09-23 correction-cycle addendum:** This document's historical sections describe the three current legacy writers A/B/C. The target inventory is four writers after future Writer D is implemented. The current repository does not prove immutable order-item-to-business identity; task creation and the associated `pickup_request -> SHIPPED` transition must fail closed until that prerequisite exists. Writer C's correction-audit `reason` is separate from its dispute `resolutionNote`. See `Job_2.11_Correction_and_Reconciliation_Report.md` for the I-01–I-32 ledger and current **BLOCKED** decision. This addendum supersedes any older readiness or completion wording below. Implementation authorization remains closed.

## 1. Scope

This reconciliation re-verified the finalized Job 2.11 specification against the current repository and the closed Job 2.10 architecture. It resolves the `DELIVERED` authority conflict and the five previously UNKNOWN policy decisions:

- delivery-originated completion authority and administrative correction;
- delivery completion source states and eligibility;
- seller capability management;
- multi-seller delivery;
- external provider authentication; and
- delivery evidence retention.

The current repository remains the source of truth for existing behavior. Missing delivery objects remain future implementation work, not verification failures.

## 2. Repository Evidence

| Area | Current evidence | Architectural consequence |
|---|---|---|
| Identity | `users.role` is `buyer`, `seller`, or `admin`; seller affiliation uses active `business_memberships` with `OWNER`, `MANAGER`, and `STAFF`. | Internal delivery actors remain seller users plus separate capability. |
| Seller authorization | `BusinessRepository` revalidates active membership, business, seller owner, verification, suspension, and deletion state. | Delivery authorization must perform live membership checks. |
| Admin authorization | `admin_assignments` and Model A module/permission policy govern admin routes. | Administrative intervention remains governed, not a delivery assignment. |
| Order status | `PATCH /api/admin/orders/:id/status` calls `OrderService.updateAdminOrderStatus`, which currently accepts `DELIVERED`; seller status mutation only accepts `CONFIRMED`. | Existing admin status authority must be narrowed for Job 2.11 task coexistence. |
| Dispute status | `DisputeService.resolveDispute` can write `DELIVERED` for a governed resolution branch, and the active admin dispute PATCH route can also pass `orderStatus = DELIVERED` to `DisputeRepository.updateOrderStatus`. | Both are administrative/dispute-governed legacy corrections, not delivery completion. Both require the same taskless boundary, reason, attribution, and audit contract before Job 2.11 completion is enabled. |
| Buyer handover | `BuyerService.verifyQr` requires buyer/order-bound QR, locks and consumes the token once, writes `HANDOVER_VERIFIED`, and may release escrow. | Delivery completion cannot mint, consume, or bypass QR. |
| Escrow | `EscrowService` owns escrow, ledger, settlement, release, refund, freeze, and adjustment operations. | Delivery completion has no direct financial mutation authority. |
| Tracking | `appendOrderTrackingEvent` writes order tracking; current status services use it as part of their transactions. | Order State Service remains the sole approved tracking writer for Job 2.11 completion. |
| Delivery persistence | No delivery capability, profile, provider, task, assignment, attempt, audit, or delivery idempotency tables exist. | These are `EXTENSION REQUIRED`, not blockers. |
| Tests | Vitest, Node tests, integration tests, and database test scripts exist; no delivery concurrency suite exists. | Required delivery tests are feasible future work. |

## 3. `DELIVERED` Authority Conflict

The repository has three existing production paths that can write the global `orders.status = 'DELIVERED'`:

1. `PATCH /api/admin/orders/:id/status` through `OrderService.updateAdminOrderStatus`.
2. Governed dispute resolution through `DisputeService.resolveDispute`.
3. `PATCH /api/admin/disputes/:id` through `DisputeController.updateDisputeAdminStatus` and `DisputeService.updateDisputeAdminStatus` to `DisputeRepository.updateOrderStatus`.

None of these is a delivery actor path. Writer A and Writer B are existing administrative authorities. Writer C is an administrative/dispute-status correction authority: it is exposed only through the authenticated admin dispute surface, requires the disputes status-update permission in the governed route variant, and operates on a dispute record in the same dispute transaction. It currently accepts a blank `resolutionNote`, has no Job 2.11 task lookup, and relies on dispute status history/order tracking rather than a dedicated administrative audit row. Those are runtime gaps to close before enabling the finalized policy; they are not evidence that Writer C is a delivery authority.

The previous Job 2.11 wording, "No other API can initiate `DELIVERED`," was too broad when read against this repository. It did not distinguish delivery-originated success from an administrative correction of legacy/in-flight orders.

## 4. Final `DELIVERED` Authority Decision

**Model A is selected: preserve governed administrative intervention, but strictly classify and bound it.**

Rationale:

- Job 2.10 explicitly preserves Governed Model A admin intervention.
- Removing all existing admin correction authority would silently redesign the established admin architecture.
- Preserving the current broad behavior without a task boundary would create duplicate delivery success authority.

The corrected contract is:

### Delivery-originated success

`POST /api/delivery/tasks/:id/complete` is the only authority that can complete a Job 2.11 Delivery Task and produce delivery-originated `DELIVERED`.

It must:

- require an accepted execution assignment and `IN_PROGRESS` task;
- create the immutable successful attempt and evidence manifest;
- use the application transition boundary and Order State Service;
- write the approved order tracking effect in the same transaction; and
- never directly mutate escrow or QR state.

### Governed administrative correction

Writer A, Writer B, and Writer C may write `DELIVERED` only when all of these conditions hold:

- active admin identity and the existing Model A fulfillment/dispute permission;
- mandatory reason and administrative audit attribution;
- no Job 2.11 Delivery Task exists for the order;
- no delivery attempt or delivery evidence is created;
- no delivery idempotency record is created; and
- the operation is treated as legacy/in-flight administrative correction, not delivery completion.

They must reject any order with a Job 2.11 task in `NOT_STARTED`, `IN_PROGRESS`, `FAILED`, `COMPLETED`, `RETURNED`, or `CANCELLED`. Writer C must additionally remain dispute-governed: it must not be exposed to buyers, sellers, or delivery actors, and its dispute status update and order correction must commit or roll back together. None of the three writers may complete a task, mutate delivery attempts/evidence/assignment state, create delivery objects, mutate escrow directly as a delivery effect, or bypass Job 2.11 completion rules. The implementation phase must enforce this boundary before enabling delivery-originated completion.

### Canonical writer inventory

| Writer | Entry point and service | Repository mutation | Authority class | Transaction boundary | Reason and audit contract | Job 2.11 task rule | Expected rejection |
|---|---|---|---|---|---|---|---|
| A | `PATCH /api/admin/orders/:id/status` -> `OrderService.updateAdminOrderStatus` | `OrderRepository.updateOrderStatus` | Governed Model A fulfillment/admin legacy correction | `OrderRepository.withTransaction` | Mandatory bounded correction reason; authenticated admin attribution and administrative audit | No task may exist | Missing reason, unauthorized caller, missing order, or any task |
| B | Seller-wins `POST /api/admin/disputes/:id/resolve` -> `DisputeService.resolveDispute` | `DisputeRepository.updateOrderStatus(..., 'DELIVERED')` | Governed dispute-resolution legacy correction | `DisputeRepository.withTransaction` | Resolution decision reason plus dispute actor and existing audit context | No task may exist | Unauthorized caller, missing dispute/order, already resolved dispute, or any task |
| C | `PATCH /api/admin/disputes/:id` -> `DisputeController.updateDisputeAdminStatus` -> `DisputeService.updateDisputeAdminStatus` | `DisputeRepository.updateOrderStatus` | Governed Model A dispute/administrative legacy correction; not delivery-originated | `DisputeRepository.withTransaction` | Independently supplied bounded correction-audit `reason` and dispute `resolutionNote`; authenticated admin/dispute permission, actor ID, request metadata, and same-transaction dedicated audit | No task may exist; reject every Job 2.11 task state | Missing reason/note, unauthorized caller, missing dispute/order, unsupported status, or any task |

Repository search also found generic repository helpers and non-`DELIVERED` callers, but no fourth production path assigning `DELIVERED`. Readers, status allowlists, analytics, escrow eligibility queries, schema fixtures, and documentation are not writers.

Thus there are three current legacy writers, with one future delivery-originated success writer planned: four in the target inventory. Existing Model A correction authority remains explicit and non-overlapping.

## 5. Delivery State Transition Matrix

| Source task state | Command | Authorization | Required predicates | Resulting task state | Resulting order state | Financial effects | Audit |
|---|---|---|---|---|---|---|---|
| `NOT_STARTED` | `start` | Own accepted assignment | Live identity, membership/provider authorization, assignment version, order/task match | `IN_PROGRESS` | Unchanged | None | `TASK_STARTED` |
| `IN_PROGRESS` | `/complete` | Own accepted assignment | Order is `SHIPPED` or `OUT_FOR_DELIVERY`; not cancelled, disputed, refunded, or terminal; evidence persists; one immutable attempt possible | `COMPLETED` | `DELIVERED` | No direct escrow mutation; existing finance may observe committed state | `TASK_COMPLETED`, `SUCCEEDED` attempt, order transition/tracking audit |
| `ACCEPTED` | `/complete` | Own accepted assignment | Fails because task was not started | Unchanged | Unchanged | None | Failed command/authorization audit |
| `ASSIGNED` | `/complete` | No execution authority | Fails closed | Unchanged | Unchanged | None | Authorization denial |
| `IN_PROGRESS` | `/outcome FAILED` | Own accepted assignment | Valid bounded reason/evidence and live assignment | `FAILED` | Unchanged | None | `TASK_FAILED`, immutable `FAILED` attempt |
| `IN_PROGRESS` | `/outcome RETURNED` | Own accepted assignment | Valid disposition and live assignment | `RETURNED` | Unchanged | None | `TASK_RETURNED`, immutable `RETURNED` attempt |
| `IN_PROGRESS` | `/outcome CANCELLED` | Own accepted assignment | Valid cancellation reason and live assignment | `CANCELLED` | Unchanged | None | `TASK_CANCELLED`, immutable `CANCELLED` attempt |
| `FAILED` | retry | Accepted actor or authorized owner/manager/admin surface | Existing task, no new task, policy authority | `IN_PROGRESS` | Unchanged | None | `TASK_RETRIED` |
| Any task state | completion with order `DELIVERED` but task incomplete | Any actor | Task/order integrity mismatch | Unchanged | Unchanged | None | Conflict audit; fail closed |
| Any task state | completion with cancelled/disputed/refunded/ineligible order | Any actor | Order eligibility fails | Unchanged | Unchanged | None | Eligibility denial |
| No Job 2.11 task | Governed admin correction | Model A admin/dispute authority | Reason, audit, legacy/in-flight order, no task | No delivery task mutation | May set `DELIVERED` | Existing admin policy only; not delivery completion | Administrative correction audit |

`HANDOVER_VERIFIED` is not required for delivery completion and remains buyer-only. `COMPLETED` remains a buyer/finance/order-state outcome where existing flows produce it; it is not a delivery actor success state. Duplicate and replay behavior follows the finalized Job 2.11 idempotency contract.

## 6. Owner/Manager Capability Policy

The resolved capability policy is owner-only:

- An active `OWNER` membership may grant, suspend, revoke, or restore a suspended capability for that owner's business.
- `MANAGER` cannot mutate delivery capability by default.
- `STAFF` cannot mutate delivery capability.
- No client-supplied business or actor identifier grants authority.
- The acting owner must remain an active seller member of the same active business.
- Capability changes require reason, version validation, audit attribution, and live membership/business checks.
- A revoked capability is terminal; restoration requires a new capability record. A suspended capability may be restored by the owner.

Capability state is independent from membership and profile state. Revocation or suspension immediately invalidates execution authorization:

| Worker/task condition | Result after capability suspension or revocation |
|---|---|
| No assignment | No new assignment or execution access |
| `ASSIGNED` | May not accept; may only decline or await reassignment |
| `ACCEPTED` | Loses execution authority; requires explicit reassignment |
| `IN_PROGRESS` | Task remains in progress; actor commands fail closed; authorized disposition/reassignment is required |

Capability restoration never restores an assignment. Profile existence never grants capability.

## 7. Multi-Seller Delivery Policy

The target supports one delivery task per order only when authoritative immutable order-item-to-business bindings prove that all order items belong to one distinct seller business. Current `order_items.seller_id` values identify seller users, current memberships are mutable/many-to-many, and no immutable historical business binding is established. Therefore business identity and distinct-business count are unresolved source facts; task creation and the pickup-request order transition roll back until the authoritative relationship is established. Client `business_id`, current-membership inference, nullable onboarding data, and later product ownership are not valid substitutes.

After identity is established, for an order containing more than one distinct seller business:

- no Job 2.11 task is created;
- no seller receives another seller's delivery obligation;
- no cross-business assignment is allowed;
- no delivery actor receives unrelated seller/item data;
- partial readiness is not represented by a Job 2.11 delivery state;
- delivery-originated `DELIVERED` is not available through Job 2.11; and
- the order remains under existing order/admin handling.

Task creation returns `409 DELIVERY_TASK_NOT_SUPPORTED_FOR_MULTI_SELLER_ORDER`. Existing escrow and dispute behavior remains under its current authority; Job 2.11 introduces no partial escrow release or multi-seller settlement behavior. A future split-obligation model requires a separate architecture decision and must not be inferred during implementation.

## 8. External Provider Authentication Policy

External providers are separate subjects and are never seller users, seller members, or internal delivery capabilities.

The resolved authentication boundary is a TrustNest-issued short-lived provider session:

- the session is issued only after active provider, business/provider relationship, provider subject, and provider authorization checks;
- the token contains a server-derived provider-subject reference and unique session identifier;
- the subject cannot be selected or replaced by client input;
- the session is replay-protected, expiry-bound, and revocable;
- every command rechecks provider, relationship, subject, authorization, assignment, and task state;
- provider access is limited to its own assignment and accepted task projection; and
- payment, escrow, full buyer PII, unrelated seller data, dispute internals, QR data, and unrelated tasks are excluded.

Until this authentication mechanism is implemented and tested, `EXTERNAL_PROVIDER_AUTHENTICATION` remains closed and all provider execution commands fail closed. Provider authentication does not create membership or capability and capability revocation does not authorize provider access.

## 9. Evidence Retention Policy

Delivery evidence is a bounded private manifest attached to a finalized attempt. It may contain only:

- evidence kind: `PHOTO`, `SIGNATURE_REFERENCE`, or `NOTE`;
- private storage reference or normalized bounded note;
- content hash and bounded size/type metadata for an object; and
- capture timestamp.

Credentials, QR payloads, GPS, full addresses, unrestricted uploads, payment data, and raw secrets are prohibited.

Policy:

- successful completion requires at least one valid evidence item;
- evidence persistence and the immutable successful attempt commit atomically;
- unavailable storage or failed manifest persistence rejects completion and commits no task, attempt, order, or tracking mutation;
- evidence is immutable after attempt finalization;
- evidence is retained for 180 days after terminal task disposition, then deleted or cryptographically expired unless legal hold applies;
- the actor/provider may submit and view its own evidence;
- the seller owner and governed admin may view evidence within scope;
- the buyer receives only an approved bounded projection; and
- every evidence access is audited.

Evidence retention does not change QR, escrow, order-state, or admin ownership.

## 10. State Authority Audit

| State / transition | Current repository authority | Intended Job 2.11 authority | Allowed? | Required correction |
|---|---|---|---|---|
| `ASSIGNED` | Not implemented | Delivery Assignment activation | Yes | Add delivery persistence and assignment service |
| `ACCEPTED` | Not implemented | Assigned actor accept under live capability/provider authorization | Yes | Add locked transition and accepted uniqueness |
| `PROCESSING` | Existing order status is a broad marketplace state; no delivery task state | Delivery Task `IN_PROGRESS` after explicit start | Yes, distinct domains | Do not conflate order `PROCESSING` with task state |
| `DELIVERY_ATTEMPTED` | Not persisted | Transactional intermediate only | Yes | Persist finalized attempt, not intermediate task status |
| `HANDOVER_VERIFIED` | Buyer QR verification | Buyer/Order State Service only | Yes | Delivery APIs must not write it |
| `DELIVERED` | Admin order status and dispute correction can write it | `/complete` for delivery-originated success; taskless Model A correction for legacy orders | Conditional | Add task-existence guard, reason, audit, and route distinction |
| `COMPLETED` | Buyer receipt/confirmation, escrow, dispute/admin paths | Existing order/finance authorities; not delivery actor completion | Yes, separate | Delivery completion must not directly write `COMPLETED` |
| Cancellation | Admin, seller confirmation/order flows, disputes, escrow-related paths | Delivery task cancellation through Delivery Service; global order effects through Order State Service | Conditional | Keep task and order cancellation separate |
| Dispute | Dispute Service and governed admin workflow | Dispute authority remains separate | Yes | Delivery cannot mutate dispute state; dispute `DELIVERED` correction follows taskless rule |
| `FAILED`/`RETURNED` | No delivery task implementation | Delivery Service attempt/disposition authority | Yes | Add immutable attempt and disposition audit |

No additional duplicate delivery-task authority was found because no delivery implementation exists. Existing order, buyer, dispute, and escrow writers are separate global-state authorities and are explicitly excluded from delivery-task completion.

## 11. Job 2.10 Invariant Preservation

All closed Job 2.10 invariants remain preserved:

- Seller users remain seller users.
- Membership remains distinct from delivery capability.
- External providers remain separate subjects.
- Delivery assignments remain separate from `admin_assignments`.
- One task remains the default unit per supported delivery obligation.
- Finalized attempts remain immutable.
- Buyer QR remains buyer-bound, expiring, one-time, and transactional.
- Escrow and financial mutation remain separately owned.
- Admin remains governed by Model A.
- Approved order tracking remains Order State Service-owned.
- No delivery role, courier-admin role, multi-leg model, GPS, or new QR/escrow mechanism is introduced.

## 12. Specification Changes Made

Updated [Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md](Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md) to record:

- the taskless legacy/admin distinction for `DELIVERED`;
- the exact `IN_PROGRESS` plus `SHIPPED`/`OUT_FOR_DELIVERY` completion predicates;
- owner-only capability management and revocation effects;
- fail-closed single-business multi-seller behavior;
- TrustNest-issued, subject-bound provider sessions; and
- bounded private evidence, atomic persistence, access control, and 180-day retention.

No source code, schema, route, migration, service, UI, or test was modified.

## 13. Remaining UNKNOWNs

No implementation-blocking policy UNKNOWN remains in the reconciled contract.

Implementation details still requiring verification during implementation include exact database index expressions, token library configuration, private object-store provider configuration, and concrete admin permission names. These are implementation mechanics, not unresolved ownership or security decisions.

## 14. Remaining BLOCKERS

No additional writer remains unidentified. Writer C is classified and reconciled into the legacy administrative-correction category. Runtime enforcement remains blocked because Writer C, like the previously known legacy paths in the current baseline, does not yet enforce every finalized guard.

The current repository still has the pre-reconciliation broad administrative behavior. Before enabling Job 2.11 completion, implementation must enforce the documented task-existence guard, mandatory reason, and attribution/audit contract on all three administrative `DELIVERED` writers. This is a required implementation gate, not an unresolved design decision.

## 15. Implementation Readiness

**IMPLEMENTATION STATUS: BLOCKED**

**RUNTIME DELIVERY GATES: CLOSED**

The documentation inventory is complete, but no Job 2.11 runtime implementation is authorized by this reconciliation.

The contract is ready for the next implementation phase because the authority conflict is explicitly reconciled, completion predicates are deterministic, seller capability management is owner-only and fail-closed, multi-seller behavior is explicit, provider authentication is subject-bound and gated, evidence retention is deterministic, no additional duplicate delivery-task authority exists, and Job 2.10 invariants remain intact.

Implementation must begin with the documented guards and remain fail-closed until the required concurrency, authorization, provider, evidence, QR, escrow, and regression tests pass.

## 16. Final Decision

```text
PHASE 0 INVENTORY: PASS
IMPLEMENTATION STATUS: BLOCKED
RUNTIME DELIVERY GATES: CLOSED
```

The Job 2.11 writer reconciliation is complete. Phase 0 passes because all production `DELIVERED` writers are identified and classified. This result does not authorize runtime delivery implementation; the delivery completion path remains closed until the documented guards and regression suite are implemented and pass.
