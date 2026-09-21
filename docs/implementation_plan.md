# Job 2.8 — Cross-Team Collaboration: Case Dockets & Information Requests
# Authoritative Final Implementation Plan

> **Plan Correction Only — No implementation code, migrations, or tests have been executed.**

---

## Executive Summary & Core Security Invariant

Job 2.8 establishes the TrustNest Admin Electron cross-team collaboration layer, enabling governed investigations across functional boundaries without compromising the established **Governed Model A** architecture (Jobs 2.6, 2.7, and 2.7.1).

The inviolable security foundation is:

> **Assigned Module Access + Case-Scoped Context + Controlled Information Requests**

Under no circumstances does collaboration grant permanent administrative permissions or bypass Model A workforce authorization. A Case Docket is strictly a **read-only, server-projected contextual bundle**. An RFI is an **auditable, single-response cross-team information request**. Contextual access grants are **administrator-scoped, case-scoped, time-bounded, and instantly revocable**.

---

## Section 1 — Database Schema: `case_access_grants`

### 1.1 Complete Column Definition

```sql
CREATE TABLE IF NOT EXISTS case_access_grants (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type        TEXT        NOT NULL
    CHECK (case_type IN (
      'ORDER_EXCEPTION',
      'HANDOVER_FAILURE',
      'DISPUTE_INVESTIGATION',
      'MERCHANT_CATALOG_INVESTIGATION'
    )),
  case_id          TEXT        NOT NULL,

  -- ON DELETE RESTRICT: administrator deletion cannot cascade-delete grant history.
  -- Historical grant rows (active, expired, revoked, superseded) must remain
  -- permanently queryable for audit purposes even if the referenced admin account
  -- is later deleted. The database enforces this by refusing to delete a users row
  -- while any case_access_grants row still references it.
  admin_id         UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,

  -- ON DELETE RESTRICT: grant issuer record must also be preserved for audit integrity.
  granted_by       UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,

  access_level     TEXT        NOT NULL DEFAULT 'READ_ONLY_DOCKET'
    CHECK (access_level IN ('READ_ONLY_DOCKET')),
  reason           TEXT        NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  expires_at       TIMESTAMPTZ NOT NULL,
  revoked_at       TIMESTAMPTZ,

  -- ON DELETE RESTRICT: revoker identity is permanently attributable. An administrator
  -- who revoked a grant cannot be physically deleted while that revocation attribution
  -- is referenced.
  revoked_by       UUID        REFERENCES users(id) ON DELETE RESTRICT,

  revocation_reason VARCHAR(120),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Invariant: grant expiration must be strictly after creation time.
  CONSTRAINT case_access_grants_valid_window CHECK (expires_at > created_at),

  -- Enforces that revocation fields are always internally consistent:
  --   Unrevoked: all three revocation fields are NULL.
  --   Revoked:   revoked_at, revoked_by, and revocation_reason are all NOT NULL.
  -- This constraint prevents the contradictory state of revoked_at being set
  -- without an attributable revoker or revocation_reason.
  CONSTRAINT chk_revocation_fields_consistent CHECK (
    (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL)
    OR
    (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL)
  )
);
```

### 1.2 Column Semantics

| Column | Semantics |
| :--- | :--- |
| `id` | Immutable UUID primary key for the grant row. |
| `case_type` | The category of the case this grant provides access to (`ORDER_EXCEPTION`, `HANDOVER_FAILURE`, `DISPUTE_INVESTIGATION`, `MERCHANT_CATALOG_INVESTIGATION`). |
| `case_id` | The specific case entity ID (e.g., `orders.id` or `disputes.id`). |
| `admin_id` | The administrator who **receives** contextual docket access. `ON DELETE RESTRICT` preserves grant history if the admin account is deleted. |
| `granted_by` | The Team Leader or Platform Administrator who **issued** the grant. `ON DELETE RESTRICT` preserves grant history if the issuer account is deleted. |
| `access_level` | Hardcoded `'READ_ONLY_DOCKET'` — grant never conveys operational authority. |
| `reason` | Business justification provided by issuer at creation time. Min 10, max 500 characters. |
| `expires_at` | Hard security expiration. Access fails-closed once reached. |
| `revoked_at` | `NULL` = not explicitly revoked. `NOT NULL` = revoked at this timestamp. |
| `revoked_by` | The administrator who performed explicit revocation. `ON DELETE RESTRICT` guarantees that revocation attribution is permanently retained. |
| `revocation_reason` | Explains why the grant was revoked. Max 120 chars. Must be `NOT NULL` whenever `revoked_at IS NOT NULL` (enforced by `chk_revocation_fields_consistent`). Supersession sets `'SUPERSEDED'`. |
| `created_at` | Grant issuance timestamp. Immutable after insert. |

### 1.3 Grant History Retention Invariant

> [!IMPORTANT]
> **Administrator Deletion vs. Permanent Grant History**:
> An administrator whose identity is referenced anywhere in `case_access_grants` (`admin_id`, `granted_by`, or `revoked_by`) **cannot be physically deleted** while those grant-history references exist. The database enforces this via `ON DELETE RESTRICT`.
> 
> The administrator deletion workflow detects referencing grant rows and rejects physical deletion with a governed deletion constraint error (`HTTP 409 ADMIN_HAS_GOVERNANCE_HISTORY`), explaining that historical audit integrity prevents physical account purging. Grant records are **never** migrated, re-assigned, anonymized, or destroyed.
> 
> For administrators with historical collaboration references who leave or change roles, the supported administrative lifecycle alternatives are **suspension** (`status = 'SUSPENDED'`) or **revocation** (`status = 'REVOKED'`) in `admin_assignments`. These states permanently disable authentication and authorization while preserving 100% attributable audit and grant history.

Historical grants (active, expired, revoked, or superseded) remain permanently queryable and attributable. Covered by assertion `SCHEMA-05`; execution remains pending implementation and Job 2.8 verification.

### 1.4 Enforced Revocation Invariant

The `CONSTRAINT chk_revocation_fields_consistent` prohibits contradictory database states:

| `revoked_at` | `revoked_by` | `revocation_reason` | State | Allowed |
| :--- | :--- | :--- | :--- | :--- |
| NULL | NULL | NULL | Unrevoked (active or expired) | ✓ |
| NOT NULL | NOT NULL | NOT NULL | Explicitly revoked (fully attributable) | ✓ |
| NOT NULL | NULL | NOT NULL | Revoked but revoker identity missing | ✗ (constraint violation) |
| NOT NULL | NOT NULL | NULL | Revoked but reason missing | ✗ (constraint violation) |
| NULL | NOT NULL | NOT NULL | Reason/revoker set but unrevoked timestamp | ✗ (constraint violation) |

The superseding path (`revocation_reason = 'SUPERSEDED'`) satisfies the constraint because `revoked_at`, `revoked_by`, and `revocation_reason` are all set in the same atomic UPDATE step.

### 1.5 Grant State Semantics

```text
State: ACTIVE
  revoked_at IS NULL
  AND expires_at > CURRENT_TIMESTAMP
  → Access permitted. Docket data is projected.

State: EXPIRED
  revoked_at IS NULL
  AND expires_at <= CURRENT_TIMESTAMP
  → Access denied with HTTP 403 GRANT_EXPIRED.
  → Row retained permanently for audit history.
  → Row may be superseded by a new grant (see §1.9).

State: REVOKED (Explicit)
  revoked_at IS NOT NULL
  → Access denied with HTTP 403 GRANT_REVOKED.
  → revoked_by and revocation_reason are NOT NULL (enforced by DB constraint).
  → Row retained permanently for audit history.
  → No further state transitions permitted.
```

### 1.6 Runtime Authorization Check

```sql
SELECT id, case_type, case_id, admin_id, access_level, expires_at
FROM case_access_grants
WHERE admin_id = $1
  AND case_type = $2
  AND case_id = $3
  AND revoked_at IS NULL
  AND expires_at > CURRENT_TIMESTAMP;
```

### 1.7 Valid PostgreSQL Partial Unique Index

```sql
-- At most one unrevoked grant row per (admin_id, case_type, case_id).
-- Predicate references only a stored column value: fully immutable.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_unrevoked_grant_per_admin_case
  ON case_access_grants (admin_id, case_type, case_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_case_access_grants_admin_active
  ON case_access_grants (admin_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_case_access_grants_case
  ON case_access_grants (case_type, case_id, revoked_at);
```

### 1.8 Deterministic Grant Lifecycle

```text
       ┌────────────────────────┐
       │    GRANT ISSUANCE      │
       │ (expires_at ≤ 14 days) │
       └───────────┬────────────┘
                   │
                   ▼
       ┌───────────────────────────────┐
       │          ACTIVE GRANT         │──[Explicit Revoke by TL/PA]──►┌──────────────────────────────────┐
       │  revoked_at IS NULL           │                               │  REVOKED GRANT                   │
       │  expires_at > CURRENT_TS      │                               │  revoked_at = timestamp          │
       └───────────┬───────────────────┘                               │  revoked_by = caller_id          │
                   │                                                   │  revocation_reason = TEXT        │
        [expires_at reached]                                           └──────────────────────────────────┘
                   │
                   ▼
       ┌───────────────────────────────┐
       │          EXPIRED GRANT        │
       │  revoked_at IS NULL           │
       │  expires_at <= CURRENT_TS     │
       └───────────┬───────────────────┘
                   │
        [New Grant Requested for same (admin_id, case_type, case_id)]
                   │
                   ▼
       ┌────────────────────────────────────────────┐
       │          ATOMIC SUPERSEDING                │
       │  Step 1: UPDATE expired grant              │
       │    SET revoked_at = CURRENT_TIMESTAMP      │
       │        revoked_by = requester_admin_id     │
       │        revocation_reason = 'SUPERSEDED'    │
       │  Step 2: INSERT audit CASE_ACCESS_SUPERSEDED│
       │  Step 3: INSERT new grant row              │
       │  Step 4: INSERT audit CASE_ACCESS_GRANTED  │
       └────────────────────────────────────────────┘
```

### 1.9 Authoritative Expired-Grant Supersession Transaction Contract

When an authorized Team Leader or Platform Administrator requests a grant (`POST /api/admin/cases/grants`), the replacement of an existing expired grant MUST execute as one atomic database transaction:

```text
BEGIN
  → locate the existing unrevoked grant for (admin_id, case_type, case_id)
  → lock the relevant grant row via SELECT ... FOR UPDATE
  → determine whether the existing grant is expired (expires_at <= NOW())
  → if active (expires_at > NOW()):
       ROLLBACK
       reject HTTP 409 { error: 'GRANT_ACTIVE_EXISTS', message: 'An active unrevoked grant already exists for this administrator and case.' }
  → if expired (expires_at <= NOW()):
       set revoked_at = NOW()
       set revoked_by = $requester_admin_id
       set revocation_reason = 'SUPERSEDED'
       write CASE_ACCESS_SUPERSEDED audit event
  → insert the replacement grant (status ACTIVE, expires_at = $calculated_expires_at)
  → write CASE_ACCESS_GRANTED audit event
COMMIT
```

#### SQL Implementation Specification

```sql
BEGIN;

-- 1. Locate and lock any existing unrevoked grant for (admin_id, case_type, case_id)
SELECT id, expires_at, revoked_at
FROM case_access_grants
WHERE admin_id = $1 AND case_type = $2 AND case_id = $3 AND revoked_at IS NULL
FOR UPDATE;

-- Evaluate in service layer:
-- If existing row found AND expires_at > CURRENT_TIMESTAMP:
--   ROLLBACK;
--   Return HTTP 409 Conflict: { error: 'GRANT_ACTIVE_EXISTS', message: 'An active unrevoked grant already exists for this administrator and case.' }

-- If existing row found AND expires_at <= CURRENT_TIMESTAMP (Expired):
UPDATE case_access_grants
SET revoked_at = CURRENT_TIMESTAMP,
    revoked_by = $requester_admin_id,
    revocation_reason = 'SUPERSEDED'
WHERE id = $existing_grant_id;

INSERT INTO audit_trail (id, user_id, action, metadata, created_at)
VALUES (gen_random_uuid(), $requester_admin_id, 'CASE_ACCESS_SUPERSEDED',
  jsonb_build_object(
    'supersededGrantId', $existing_grant_id,
    'caseType', $case_type,
    'caseId', $case_id,
    'recipientAdminId', $admin_id,
    'revocationReason', 'SUPERSEDED'
  ), NOW());

-- 2. Insert the replacement grant row (or initial grant if no prior row existed)
INSERT INTO case_access_grants (
  id, case_type, case_id, admin_id, granted_by,
  access_level, reason, expires_at, created_at
) VALUES (
  gen_random_uuid(), $case_type, $case_id, $admin_id, $requester_admin_id,
  'READ_ONLY_DOCKET', $reason, $calculated_expires_at, NOW()
) RETURNING id, case_type, case_id, admin_id, access_level, reason, expires_at, created_at;

-- 3. Write grant audit event in same transaction
INSERT INTO audit_trail (id, user_id, action, metadata, created_at)
VALUES (gen_random_uuid(), $requester_admin_id, 'CASE_ACCESS_GRANTED',
  jsonb_build_object(
    'grantId', $new_grant_id,
    'caseType', $case_type,
    'caseId', $case_id,
    'recipientAdminId', $admin_id,
    'expiresAt', $calculated_expires_at,
    'accessLevel', 'READ_ONLY_DOCKET',
    'reason', $reason
  ), NOW());

COMMIT;
```

### 1.10 Supersession Invariants & Concurrency Conflict Resolution

1. **Never Simultaneously Unrevoked**: The existing expired grant has `revoked_at = NOW()` applied *before* the replacement grant row is inserted. At no point do two unrevoked rows exist for `(admin_id, case_type, case_id)`.
2. **Permanent Retention**: The expired row is never deleted or overwritten; it remains permanently retained with `revocation_reason = 'SUPERSEDED'` and `revoked_by = $requester_admin_id`.
3. **Single Transaction Boundary**: Step 1 (supersession UPDATE), Step 2 (supersession audit), Step 3 (grant INSERT), and Step 4 (grant audit) occur in one single transaction. If any step fails, the entire transaction rolls back.
4. **Deterministic Concurrency & Conflict Code**:
   - When two concurrent requests attempt to supersede the same expired grant, Request 1 acquires the `FOR UPDATE` lock, supersedes the row, inserts the replacement, and commits.
   - Request 2 was blocked on `FOR UPDATE`. Once unblocked, its query `WHERE revoked_at IS NULL` returns 0 rows (as the row is now revoked). Request 2 then attempts to insert a new grant, but the partial unique index `idx_one_unrevoked_grant_per_admin_case` immediately throws PostgreSQL unique violation `23505` because Request 1's replacement is unrevoked.
   - Request 2 catches `23505`, rolls back, and returns the documented conflict response:
     ```json
     {
       "error": "GRANT_CONFLICT_CONCURRENT",
       "message": "A concurrent request has already created or superseded an active grant for this administrator and case."
     }
     ```
   - **HTTP Status**: `HTTP 409 Conflict`.
   - **Zero Duplicate Rows**: No duplicate unrevoked rows can exist after either request completes. Exactly one request creates the replacement grant.

---

## Section 2 — Database Schema: `case_rfis` and `case_rfi_attachments`

### 2.1 Architecture Decision: Option A — Single-Response RFI with Phased Attachments

**Selected**: Single formal response per RFI. No `case_rfi_messages` table.

**Authoritative content sources**:

| Content | Authoritative Source |
| :--- | :--- |
| RFI lifecycle metadata, priority, status, SLA deadline | `case_rfis` table |
| RFI request text | `case_rfis.question` column |
| RFI formal response text | `case_rfis.response_text` column (NULL until RESPONDED) |
| All attachments | `case_rfi_attachments` table, `rfi_id` FK |
| Attachment phase (request vs. response) | `case_rfi_attachments.phase` column — set by server from the endpoint called, never by the client |

### 2.2 `case_rfis` Table

```sql
CREATE TABLE IF NOT EXISTS case_rfis (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  case_type        TEXT        NOT NULL
    CHECK (case_type IN (
      'ORDER_EXCEPTION', 'HANDOVER_FAILURE',
      'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION'
    )),
  case_id          TEXT        NOT NULL,
  requesting_team  TEXT        NOT NULL
    CHECK (requesting_team IN (
      'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
      'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
    )),
  -- target_team MUST be an operational team. PLATFORM_GOVERNANCE is strictly
  -- a read-only governance oversight boundary and CANNOT be an operational RFI target.
  target_team      TEXT        NOT NULL
    CHECK (target_team IN (
      'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
      'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW'
    )),
  CONSTRAINT case_rfis_teams_differ CHECK (requesting_team <> target_team),
  created_by       UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  subject          TEXT        NOT NULL CHECK (char_length(subject) BETWEEN 5 AND 120),
  question         TEXT        NOT NULL CHECK (char_length(question) BETWEEN 10 AND 2000),
  priority         TEXT        NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  status           TEXT        NOT NULL DEFAULT 'OPEN'
    CHECK (status IN (
      'OPEN',          -- Awaiting target team acknowledgement
      'ACKNOWLEDGED',  -- Target team accepted; investigation in progress
      'RESPONDED',     -- Target team submitted formal response
      'RESOLVED',      -- Terminal: requesting team confirmed satisfied
      'REJECTED',      -- Terminal: target team declined inquiry
      'CANCELLED'      -- Terminal: requesting team withdrew inquiry
    )),
  due_at           TIMESTAMPTZ NOT NULL,
  acknowledged_by  UUID        REFERENCES users(id) ON DELETE RESTRICT,
  acknowledged_at  TIMESTAMPTZ,
  response_text    TEXT,          -- NULL until RESPONDED
  response_by      UUID        REFERENCES users(id) ON DELETE RESTRICT,
  responded_at     TIMESTAMPTZ,
  rejection_reason TEXT,          -- Used if REJECTED
  resolution_note  TEXT,          -- Used for RESOLVED / CANCELLED context
  resolved_by      UUID        REFERENCES users(id) ON DELETE RESTRICT,
  resolved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_case_rfis_updated_at
BEFORE UPDATE ON case_rfis
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_case_rfis_case
  ON case_rfis (case_type, case_id, status);
CREATE INDEX IF NOT EXISTS idx_case_rfis_requesting_team
  ON case_rfis (requesting_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_target_team
  ON case_rfis (target_team, status, due_at);
CREATE INDEX IF NOT EXISTS idx_case_rfis_created_by
  ON case_rfis (created_by, created_at DESC);
```

### 2.3 `case_rfi_attachments` Table

```sql
CREATE TABLE IF NOT EXISTS case_rfi_attachments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- ON DELETE RESTRICT: RFI deletion cannot cascade-delete attachment history.
  rfi_id        UUID        NOT NULL REFERENCES case_rfis(id) ON DELETE RESTRICT,
  uploaded_by   UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploader_team TEXT        NOT NULL
    CHECK (uploader_team IN (
      'FULFILLMENT_AND_LOGISTICS', 'TRUST_SAFETY_AND_RESOLUTION',
      'MERCHANT_AND_CATALOG', 'FINANCE_AND_ESCROW', 'PLATFORM_GOVERNANCE'
    )),
  -- phase is set by the server from the endpoint called (/attachments/request or
  -- /attachments/response). The client does not supply this value; client-supplied
  -- values are rejected. See Section 4 for the upload architecture.
  phase         TEXT        NOT NULL DEFAULT 'REQUEST'
    CHECK (phase IN ('REQUEST', 'RESPONSE')),
  file_name     TEXT        NOT NULL,
  mime_type     TEXT        NOT NULL
    CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  file_size     INTEGER     NOT NULL CHECK (file_size > 0 AND file_size <= 10485760), -- Max 10 MB
  storage_key   TEXT        NOT NULL,  -- Internal storage path. NEVER exposed to Electron.
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_rfi_attachments_rfi
  ON case_rfi_attachments (rfi_id, created_at ASC);
```

### 2.4 Canonical RFI Priority Enum — Single Source of Truth

No existing priority enum exists in the TrustNest codebase. The existing `('LOW','MEDIUM','HIGH','CRITICAL')` severity enum applies to risk flags only and is semantically distinct from request urgency.

**Canonical RFI Priority** (Job 2.8 domain decision):

| Value | Meaning |
| :--- | :--- |
| `LOW` | Informational inquiry; no time pressure |
| `MEDIUM` | Standard operational inquiry (default) |
| `HIGH` | Elevated urgency; expedited handling needed |
| `URGENT` | Requires same-day response; active case block |

Used identically across: PostgreSQL `CHECK` constraint, backend validation, API types, Zod schemas, IPC contracts, TypeScript types, UI dropdown, and automated tests. `NORMAL` is not used. `CRITICAL` is not used for RFI priority.

---

## Section 3 — RFI State Machine (Authoritative)

### 3.1 Canonical State Machine

```text
               ┌────────────────────────────────────────┐
               │                  OPEN                  │
               └───────┬────────────────────┬───────────┘
                       │                    │
            [target team ack]       [target team reject /
                       │             requesting team cancel]
                       ▼                    │
               ┌───────────────┐            │
               │ ACKNOWLEDGED  │            │
               └───────┬───────┘            │
                       │                    ▼
            [target team respond]   ┌──────────────┐
                       │            │   REJECTED   │ (Terminal)
                       ▼            ├──────────────┤
               ┌───────────────┐    │  CANCELLED   │ (Terminal)
               │   RESPONDED   │    └──────────────┘
               └───────┬───────┘
                       │
            [requesting team resolve]
                       │
                       ▼
               ┌───────────────┐
               │   RESOLVED    │ (Terminal)
               └───────────────┘
```

### 3.2 Atomic State Mutation + Audit Logging Transaction Contract

Every successful RFI state transition MUST execute inside a single database transaction:

```text
BEGIN
  → conditional state UPDATE (compare-and-set)
  → check exactly one row changed (rowCount === 1)
  → INSERT corresponding audit_trail event
COMMIT
```

If either operation fails:
```text
ROLLBACK
```

#### Invariants:
1. **Always Audited**: A successful state transition MUST always have its corresponding audit event committed in the same transaction.
2. **Audit Failure Fails Transition**: An audit failure (e.g., constraint error, foreign key issue) MUST rollback the entire transaction, preventing the state transition from committing.
3. **No Audit for Stale/Failed Transitions**: A failed or stale transition (where `rowCount === 0`) MUST NOT create an audit event.
4. **Deterministic Concurrency**: Concurrent losing transitions MUST NOT create duplicate audit records. Exactly one transition commits; competing requests rollback and return HTTP 409.

Covered by `ADV-18` and `ADV-23`; execution remains pending implementation and Job 2.8 verification.

#### Transition SQL and Audit Payloads:

| Target State | Required Current State | SQL Compare-and-Set UPDATE | Audit Event Name | Audit Payload Schema |
| :--- | :--- | :--- | :--- | :--- |
| **ACKNOWLEDGED** | `OPEN` | `UPDATE case_rfis SET status = 'ACKNOWLEDGED', acknowledged_by = $userId, acknowledged_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'OPEN' RETURNING *;` | `RFI_ACKNOWLEDGED` | `{"rfiId": UUID, "caseType": TEXT, "caseId": TEXT, "acknowledgedBy": UUID, "acknowledgedTeam": TEXT}` |
| **RESPONDED** | `ACKNOWLEDGED` | `UPDATE case_rfis SET status = 'RESPONDED', response_text = $text, response_by = $userId, responded_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'ACKNOWLEDGED' RETURNING *;` | `RFI_RESPONDED` | `{"rfiId": UUID, "caseType": TEXT, "caseId": TEXT, "respondedBy": UUID, "targetTeam": TEXT, "responseSummary": TEXT, "hasAttachments": BOOLEAN}` |
| **RESOLVED** | `RESPONDED` | `UPDATE case_rfis SET status = 'RESOLVED', resolution_note = $notes, resolved_by = $userId, resolved_at = NOW(), updated_at = NOW() WHERE id = $id AND status = 'RESPONDED' RETURNING *;` | `RFI_RESOLVED` | `{"rfiId": UUID, "caseType": TEXT, "caseId": TEXT, "resolvedBy": UUID, "requestingTeam": TEXT, "resolutionNotes": TEXT}` |
| **REJECTED** | `OPEN` or `ACKNOWLEDGED` | `UPDATE case_rfis SET status = 'REJECTED', rejection_reason = $reason, resolved_by = $userId, resolved_at = NOW(), updated_at = NOW() WHERE id = $id AND status IN ('OPEN', 'ACKNOWLEDGED') RETURNING *;` | `RFI_REJECTED` | `{"rfiId": UUID, "caseType": TEXT, "caseId": TEXT, "rejectedBy": UUID, "targetTeam": TEXT, "rejectionReason": TEXT}` |
| **CANCELLED** | `OPEN` or `ACKNOWLEDGED` | `UPDATE case_rfis SET status = 'CANCELLED', resolution_note = $reason, resolved_by = $userId, resolved_at = NOW(), updated_at = NOW() WHERE id = $id AND status IN ('OPEN', 'ACKNOWLEDGED') RETURNING *;` | `RFI_CANCELLED` | `{"rfiId": UUID, "caseType": TEXT, "caseId": TEXT, "cancelledBy": UUID, "requestingTeam": TEXT, "cancellationReason": TEXT}` |

### 3.3 Concurrency & Error Semantics

If `rowCount === 0` after the conditional UPDATE:
1. The transaction is rolled back immediately (`ROLLBACK;`).
2. The service queries the current RFI status:
   - If current status is in `('RESOLVED', 'REJECTED', 'CANCELLED')`: returns **HTTP 409 `RFI_TERMINAL_STATE`**.
   - If current status does not match expected state (e.g. attempting to respond to an `OPEN` RFI without acknowledging, or competing concurrent update): returns **HTTP 409 `RFI_TRANSITION_CONFLICT`**.
3. **Explicitly Prohibited Direct Transition**:
   - `OPEN → RESPONDED` is strictly prohibited. The target team must acknowledge before responding. Submitting a response against an `OPEN` RFI returns **HTTP 409 `RFI_ACKNOWLEDGEMENT_REQUIRED`** (covered by assertion `ADV-11`; execution remains pending implementation and Job 2.8 verification).

---

## Section 4 — RFI Attachment Upload Mechanism & Policy

### 4.1 Authoritative Attachment Policy (Single Baseline)

The Job 2.8 attachment policy is standardized across backend, database, IPC, and UI:

- **Maximum attachments per RFI**: Exactly **5 attachments total** across all phases (REQUEST and RESPONSE combined).
- **Maximum file size**: Exactly **10 MB (10,485,760 bytes)** per file.
- **Allowed MIME types**:
  * `application/pdf`
  * `image/png`
  * `image/jpeg`
  * `image/webp`
- **Validation**:
  * Multer `limits: { fileSize: 10 * 1024 * 1024 }` enforces file size.
  * Server validates actual file contents via magic byte inspection (`file-type`), discarding client-spoofed `Content-Type` headers.
  * Attempting to upload a disallowed MIME type returns **HTTP 400 `INVALID_ATTACHMENT_TYPE`**.
  * Attempting to upload a file exceeding 10 MB returns **HTTP 422 `ATTACHMENT_SIZE_EXCEEDED`**.

### 4.2 Concurrency-Safe 5-Attachment Limit Contract

To guarantee that concurrent uploads cannot race past the 5-attachment cap, the check and insertion MUST occur within a single serialized transaction boundary:

```text
BEGIN
  → lock the parent case_rfis row FOR UPDATE
  → count existing attachments for the RFI across BOTH phases
  → reject if count >= 5
  → validate file policy (magic bytes, size)
  → insert attachment row
  → write RFI_ATTACHMENT_UPLOADED audit event
COMMIT
```

#### SQL Implementation Specification

```sql
BEGIN;

-- 1. Lock the parent RFI row to serialize all concurrent uploads for this RFI
SELECT id, status, requesting_team, target_team
FROM case_rfis
WHERE id = $rfi_id
FOR UPDATE;

-- 2. Count existing attachments for this RFI (both REQUEST and RESPONSE phases combined)
SELECT COUNT(*)::int AS count
FROM case_rfi_attachments
WHERE rfi_id = $rfi_id;

-- 3. If count >= 5:
--    ROLLBACK;
--    Return HTTP 422 Unprocessable Entity:
--    { "error": "ATTACHMENT_LIMIT_EXCEEDED", "message": "Maximum 5 attachments reached for this RFI across request and response phases." }

-- 4. Validate file policy (magic bytes, MIME type, size <= 10MB)
--    If invalid:
--    ROLLBACK;
--    Return HTTP 400 INVALID_ATTACHMENT_TYPE or HTTP 422 ATTACHMENT_SIZE_EXCEEDED

-- 5. Insert attachment row
INSERT INTO case_rfi_attachments (
  id, rfi_id, phase, file_name, mime_type, file_size, storage_key, uploaded_by, uploader_team, created_at
) VALUES (
  gen_random_uuid(), $rfi_id, $phase, $safe_file_name, $validated_mime, $file_size, $storage_key, $caller_user_id, $caller_team, NOW()
) RETURNING id, rfi_id, phase, file_name, mime_type, file_size, created_at;

-- 6. Insert audit trail in same transaction
INSERT INTO audit_trail (id, user_id, action, metadata, created_at)
VALUES (
  gen_random_uuid(),
  $caller_user_id,
  'RFI_ATTACHMENT_UPLOADED',
  jsonb_build_object(
    'rfiId', $rfi_id,
    'attachmentId', $new_attachment_id,
    'phase', $phase,
    'fileName', $safe_file_name,
    'fileSize', $file_size,
    'mimeType', $validated_mime
  ),
  NOW()
);

COMMIT;
```

#### Concurrency & Slot Invariants:
- The maximum of 5 applies across both `REQUEST` and `RESPONSE` phases combined.
- Locking the parent `case_rfis` row via `FOR UPDATE` strictly serializes attachment writes. Concurrent upload attempts for the 6th file will deterministically see `count === 5` and receive **HTTP 422 `ATTACHMENT_LIMIT_EXCEEDED`**.
- Failed uploads (e.g. storage network error or MIME rejection) execute `ROLLBACK;` and consume zero attachment slots.
- Covered by `ADV-24`; execution remains pending implementation and Job 2.8 verification.

### 4.3 Canonical `RfiAttachmentDto` (Single Source of Truth)

All layers (PostgreSQL projection, Service, Controller, HTTP responses, IPC contracts, Renderer UI) use exactly one canonical DTO:

```typescript
export interface RfiAttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  phase: 'REQUEST' | 'RESPONSE';
  uploaderTeam: AdminTeam;
  uploadedAt: string;
}
```

> [!IMPORTANT]
> `storage_key`, S3 keys, credentials, and signed URLs are **never** exposed. `uploadedBy` is omitted from the public DTO to maintain strict minimal projection. The upload response (Routes 15 & 16) and attachment metadata list (Routes 3 & 4) return this exact DTO.

### 4.4 Upload Endpoints & Server-Enforced Phase

- **Route 15 (`POST /api/admin/rfis/:id/attachments/request`)**:
  * Caller must belong to `requesting_team`.
  * RFI must be `OPEN` or `ACKNOWLEDGED`.
  * Server hardcodes `phase = 'REQUEST'`. Any client-injected phase in multipart body is discarded.
- **Route 16 (`POST /api/admin/rfis/:id/attachments/response`)**:
  * Caller must belong to `target_team`.
  * RFI must be `ACKNOWLEDGED`.
  * Server hardcodes `phase = 'RESPONSE'`. Any client-injected phase in multipart body is discarded.

---

## Section 5 — Canonical Permission Specification & Policy Audit

### 5.1 Existing `adminPolicy.cjs` Ground Truth

Inspection of [`backend/middleware/adminPolicy.cjs`](file:///c:/Users/Jeffrey%20Autentico/trust-nest/backend/middleware/adminPolicy.cjs) confirms no collaboration module or permissions exist yet. Job 2.8 adds them.

### 5.2 Six New Canonical Permissions

```javascript
'cases.docket.view'   // View contextual case docket & evidence
'cases.rfi.create'    // Create cross-team RFI & upload request attachments
'cases.rfi.view'      // View participating RFIs & download attachments
'cases.rfi.respond'   // Acknowledge, respond, reject RFI & upload response attachments
'cases.rfi.resolve'   // Resolve or cancel RFI
'cases.grant.manage'  // Issue, list, and revoke contextual case access grants
```

### 5.3 Team-Level Module & Permission Policy

```javascript
// Module definition
const CANONICAL_MODULES = [
  // ... existing modules ...
  'cases', // Cross-Team Collaboration & Case Dockets
];

// Team policy assignments
// 1. FULFILLMENT_AND_LOGISTICS
//    modules: ['orders', 'logistics', 'dashboard', 'admin_team', 'cases']
//    permissions: cases.docket.view, cases.rfi.create, cases.rfi.view,
//                 cases.rfi.respond, cases.rfi.resolve, cases.grant.manage (TL only)

// 2. TRUST_SAFETY_AND_RESOLUTION
//    modules: ['disputes', 'buyer_support', 'dashboard', 'admin_team', 'cases']
//    permissions: cases.docket.view, cases.rfi.create, cases.rfi.view,
//                 cases.rfi.respond, cases.rfi.resolve, cases.grant.manage (TL only)

// 3. MERCHANT_AND_CATALOG
//    modules: ['sellers', 'products', 'dashboard', 'admin_team', 'cases']
//    permissions: cases.docket.view, cases.rfi.create, cases.rfi.view,
//                 cases.rfi.respond, cases.rfi.resolve, cases.grant.manage (TL only)

// 4. FINANCE_AND_ESCROW
//    modules: ['payments', 'dashboard', 'admin_team', 'cases']
//    permissions: cases.docket.view, cases.rfi.create, cases.rfi.view,
//                 cases.rfi.respond, cases.rfi.resolve, cases.grant.manage (TL only)

// 5. PLATFORM_GOVERNANCE
//    modules: ['users', 'admin_team', 'dashboard', 'platform_governance', 'cases']
//    permissions: cases.docket.view, cases.rfi.view, cases.grant.manage
//    EXCLUDES: cases.rfi.create, cases.rfi.respond, cases.rfi.resolve (Read-only oversight boundary)
```

---

## Section 6 — Platform Administrator RFI Authority (Explicit Boundary)

Platform Governance holds **read-only governance oversight** across collaboration:

### Explicit Authority Matrix:

| Action | Route | Platform Administrator | Operational Team Leader | Operational Team Member |
| :--- | :--- | :---: | :---: | :---: |
| View Case Docket | Route 1 | ✓ (Read-only oversight) | ✓ (If inherent owner or grant holder) | ✓ (If inherent owner or grant holder) |
| List Case RFIs | Route 3 | ✓ (Read-only oversight) | ✓ (If participant team) | ✓ (If participant team) |
| View RFI Details | Route 4 | ✓ (Read-only oversight) | ✓ (If participant team) | ✓ (If participant team) |
| Download RFI Attachment | Route 13 | ✓ (Read-only oversight) | ✓ (If participant team) | ✓ (If participant team) |
| Issue Contextual Grant | Route 10 | ✓ (Governance authority) | ✓ (For owned cases only) | ✗ (HTTP 403) |
| Revoke Contextual Grant | Route 11 | ✓ (Governance authority) | ✓ (For owned cases only) | ✗ (HTTP 403) |
| Create RFI | Route 2 | ✗ (HTTP 403) | ✓ | ✓ |
| Acknowledge RFI | Route 5 | ✗ (HTTP 403) | ✓ (If target team) | ✓ (If target team) |
| Respond to RFI | Route 6 | ✗ (HTTP 403) | ✓ (If target team) | ✓ (If target team) |
| Resolve RFI | Route 7 | ✗ (HTTP 403) | ✓ (If requesting team) | ✓ (If requesting team) |
| Reject RFI | Route 8 | ✗ (HTTP 403) | ✓ (If target team) | ✓ (If target team) |
| Cancel RFI | Route 9 | ✗ (HTTP 403) | ✓ (If requesting team) | ✓ (If creator) |
| Upload Request Attachment | Route 15 | ✗ (HTTP 403) | ✓ (If requesting team) | ✓ (If requesting team) |
| Upload Response Attachment| Route 16 | ✗ (HTTP 403) | ✓ (If target team) | ✓ (If target team) |

> [!NOTE]
> `PLATFORM_GOVERNANCE` cannot be specified as `target_team` in any RFI. Submitting an RFI with `targetTeam: 'PLATFORM_GOVERNANCE'` returns **HTTP 400 `INVALID_RFI_TARGET_TEAM`** (covered by assertion `ADV-10`; execution remains pending implementation and Job 2.8 verification).

---

## Section 7 — Case Access Precedence (4-Tier Model)

Access to a Case Docket is evaluated strictly in the following precedence order:

```text
┌─────────────────────────────────────────────────────────┐
│ Tier 1: Inherent Case Ownership                         │
│ Caller's team is authoritative owner of the case        │
│ → ACCESS GRANTED (Inherent full-team projection)        │
└───────────────────────────┬─────────────────────────────┘
                            │ No match
                            ▼
┌─────────────────────────────────────────────────────────┐
│ Tier 2: Active Contextual Grant                         │
│ Caller has unrevoked, unexpired grant in DB             │
│ → ACCESS GRANTED (Contextual minimized projection)      │
└───────────────────────────┬─────────────────────────────┘
                            │ No match
                            ▼
┌─────────────────────────────────────────────────────────┐
│ Tier 3: Platform Governance Read-Only Oversight         │
│ Caller's team is PLATFORM_GOVERNANCE                    │
│ → ACCESS GRANTED (Governance oversight projection)      │
└───────────────────────────┬─────────────────────────────┘
                            │ No match
                            ▼
┌─────────────────────────────────────────────────────────┐
│ Tier 4: Deny & Anti-Enumeration                         │
│ Returns HTTP 404 CASE_NOT_FOUND                         │
│ (Anti-enumeration: identical response to non-existence) │
└─────────────────────────────────────────────────────────┘
```

---

## Section 8 — Authoritative Route Inventory (18 Routes)

### 8.1 Summary Table of All 18 Authoritative Routes

| # | HTTP Method | Complete Path | Required Canonical Permission | Controller Method | Classification |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | `GET` | `/api/admin/cases/:caseType/:caseId/docket` | `cases.docket.view` | `collaborationController.getCaseDocket` | Contextual Docket View |
| **2** | `POST` | `/api/admin/cases/:caseType/:caseId/rfis` | `cases.rfi.create` | `collaborationController.createRfi` | RFI Lifecycle (Create) |
| **3** | `GET` | `/api/admin/cases/:caseType/:caseId/rfis` | `cases.rfi.view` | `collaborationController.listCaseRfis` | RFI Lifecycle (List) |
| **4** | `GET` | `/api/admin/rfis/:id` | `cases.rfi.view` | `collaborationController.getRfiDetails` | RFI Lifecycle (Detail) |
| **5** | `POST` | `/api/admin/rfis/:id/acknowledge` | `cases.rfi.respond` | `collaborationController.acknowledgeRfi` | RFI Lifecycle (Acknowledge) |
| **6** | `POST` | `/api/admin/rfis/:id/respond` | `cases.rfi.respond` | `collaborationController.respondRfi` | RFI Lifecycle (Respond) |
| **7** | `POST` | `/api/admin/rfis/:id/resolve` | `cases.rfi.resolve` | `collaborationController.resolveRfi` | RFI Lifecycle (Resolve) |
| **8** | `POST` | `/api/admin/rfis/:id/reject` | `cases.rfi.respond` | `collaborationController.rejectRfi` | RFI Lifecycle (Reject) |
| **9** | `POST` | `/api/admin/rfis/:id/cancel` | `cases.rfi.resolve` | `collaborationController.cancelRfi` | RFI Lifecycle (Cancel) |
| **10** | `POST` | `/api/admin/cases/grants` | `cases.grant.manage` | `collaborationController.createGrant` | Contextual Grant (Issue) |
| **11** | `PATCH` | `/api/admin/cases/grants/:id/revoke` | `cases.grant.manage` | `collaborationController.revokeGrant` | Contextual Grant (Revoke) |
| **12** | `GET` | `/api/admin/cases/:caseType/:caseId/grants` | `cases.grant.manage` | `collaborationController.listCaseGrants` | Contextual Grant (List) |
| **13** | `GET` | `/api/admin/rfis/:id/attachments/:attachmentId` | `cases.rfi.view` | `collaborationController.downloadRfiAttachment` | Authorized Binary Streaming |
| **14** | `GET` | `/api/admin/cases/:caseType/:caseId/evidence/:evidenceId` | `cases.docket.view` | `collaborationController.downloadCaseEvidence` | Authorized Binary Streaming |
| **15** | `POST` | `/api/admin/rfis/:id/attachments/request` | `cases.rfi.create` | `collaborationController.uploadRfiRequestAttachment` | Multipart File Upload (`phase='REQUEST'`) |
| **16** | `POST` | `/api/admin/rfis/:id/attachments/response` | `cases.rfi.respond` | `collaborationController.uploadRfiResponseAttachment` | Multipart File Upload (`phase='RESPONSE'`) |
| **17** | `GET` | `/api/admin/cases/:caseType/:caseId/documents/courier-label` | `cases.docket.view` | `collaborationController.downloadCourierLabel` | Authorized Binary Streaming |
| **18** | `GET` | `/api/admin/cases/:caseType/:caseId/documents/delivery-proof` | `cases.docket.view` | `collaborationController.downloadDeliveryProof` | Authorized Binary Streaming |

### 8.2 Detailed Route Specifications (Routes 1–18 in Numerical Order)

#### Route 1: View Case Docket
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/docket`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`
- **Controller**: `collaborationController.getCaseDocket`
- **Service Boundary**: `CollaborationService.resolveDocketAccess` evaluates 4-tier precedence: Inherent Case Ownership OR Active Contextual Grant OR Platform Governance Oversight. If none match, returns HTTP 404 `CASE_NOT_FOUND` (anti-enumeration).
- **Request / Response**: Parameters `caseType`, `caseId`. Returns HTTP 200 with dynamic team-scoped data minimization DTO (`permittedSections`). Excludes forbidden fields, credentials, and raw storage keys.

#### Route 2: Create RFI
- **Method & Path**: `POST /api/admin/cases/:caseType/:caseId/rfis`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.create')`
- **Controller**: `collaborationController.createRfi`
- **Service Boundary**: Case must exist and qualify for collaboration via `CollaborationService.resolveCase`.
  * **RFI Creation Authority**: May be performed by an authorized operational administrator whose team owns the case, OR by an authorized administrator holding a valid active `READ_ONLY_DOCKET` contextual grant for that case.
  * **Explicit Scope Distinction**: *A contextual grant permits creation of a new RFI for the granted case (to request needed operational information from other teams), but does not permit viewing existing private RFI communications or downloading their attachments unless the caller is an RFI participant or Platform Administrator.*
  * **Validation**: Enforces `requesting_team !== target_team`. Enforces that `target_team` must be an operational team (`FULFILLMENT_AND_LOGISTICS`, `TRUST_SAFETY_AND_RESOLUTION`, `MERCHANT_AND_CATALOG`, `FINANCE_AND_ESCROW`). Assigning `target_team = 'PLATFORM_GOVERNANCE'` is rejected with HTTP 400 `INVALID_RFI_TARGET_TEAM`.
- **Request / Response**: Body: `{ targetTeam, subject, question, priority, dueHours }`. Returns HTTP 201 with created RFI DTO (status `OPEN`). Writes `RFI_CREATED` to `audit_trail`.

#### Route 3: List Case RFIs
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/rfis`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`
- **Controller**: `collaborationController.listCaseRfis`
- **Service Boundary**: Authorization is based solely on RFI participation and governance oversight:
  * **Allowed**:
    - Requesting-team administrator (`requesting_team === caller.team`)
    - Target-team administrator (`target_team === caller.team`)
    - Platform Administrator under read-only governance oversight
  * **Denied**:
    - Administrator from another operational team
    - Contextual docket-grant holder who is not an RFI participant (HTTP 403 `RFI_ACCESS_DENIED`)
    - Suspended, revoked, or unassigned administrator
  * *Contextual `READ_ONLY_DOCKET` access does NOT implicitly expose private RFI content.*
- **Request / Response**: Parameters `caseType`, `caseId`. Returns HTTP 200 with array of RFI summary DTOs.

#### Route 4: View Single RFI
- **Method & Path**: `GET /api/admin/rfis/:id`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`
- **Controller**: `collaborationController.getRfiDetails`
- **Service Boundary**:
  * **Allowed**:
    - Requesting-team administrator (`requesting_team === caller.team`)
    - Target-team administrator (`target_team === caller.team`)
    - Platform Administrator under read-only governance oversight
  * **Denied**:
    - Administrator from another operational team
    - Contextual docket-grant holder who is not an RFI participant (HTTP 403 `RFI_ACCESS_DENIED`)
    - Suspended, revoked, or unassigned administrator
- **Request / Response**: Parameter `id`. Returns HTTP 200 with full RFI DTO including attachment metadata array.

#### Route 5: Acknowledge RFI
- **Method & Path**: `POST /api/admin/rfis/:id/acknowledge`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`
- **Controller**: `collaborationController.acknowledgeRfi`
- **Service Boundary**: Caller team must match `target_team`. Platform Admins prohibited (HTTP 403 `PERMISSION_DENIED`). RFI status must be `OPEN`.
- **Request / Response**: Parameter `id`. Executes conditional UPDATE + `RFI_ACKNOWLEDGED` audit insert in one transaction. Returns HTTP 200 with updated RFI DTO (status `ACKNOWLEDGED`).

#### Route 6: Respond to RFI
- **Method & Path**: `POST /api/admin/rfis/:id/respond`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`
- **Controller**: `collaborationController.respondRfi`
- **Service Boundary**: Caller team must match `target_team`. Platform Admins prohibited (HTTP 403). RFI must be `ACKNOWLEDGED`. Direct `OPEN → RESPONDED` rejected HTTP 409 `RFI_ACKNOWLEDGEMENT_REQUIRED`.
- **Request / Response**: Body: `{ responseText }`. Executes conditional UPDATE + `RFI_RESPONDED` audit insert in one transaction. Returns HTTP 200 with updated RFI DTO (status `RESPONDED`).

#### Route 7: Resolve RFI
- **Method & Path**: `POST /api/admin/rfis/:id/resolve`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.resolve')`
- **Controller**: `collaborationController.resolveRfi`
- **Service Boundary**: Caller team must match `requesting_team`. RFI must be `RESPONDED`.
- **Request / Response**: Body: `{ resolutionNotes? }`. Executes conditional UPDATE + `RFI_RESOLVED` audit insert in one transaction. Returns HTTP 200 with terminal RFI DTO (status `RESOLVED`).

#### Route 8: Reject RFI
- **Method & Path**: `POST /api/admin/rfis/:id/reject`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`
- **Controller**: `collaborationController.rejectRfi`
- **Service Boundary**: Caller team must match `target_team`. Must be Team Leader or authorized member. `reason` is mandatory (min 10 chars). RFI must be `OPEN` or `ACKNOWLEDGED`.
- **Request / Response**: Body: `{ reason }`. Executes conditional UPDATE + `RFI_REJECTED` audit insert in one transaction. Returns HTTP 200 with terminal RFI DTO (status `REJECTED`).

#### Route 9: Cancel RFI
- **Method & Path**: `POST /api/admin/rfis/:id/cancel`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.resolve')`
- **Controller**: `collaborationController.cancelRfi`
- **Service Boundary**: Caller must be creator or Team Leader of `requesting_team`. RFI must not be terminal (`OPEN` or `ACKNOWLEDGED`).
- **Request / Response**: Body: `{ reason }`. Executes conditional UPDATE + `RFI_CANCELLED` audit insert in one transaction. Returns HTTP 200 with terminal RFI DTO (status `CANCELLED`).

#### Route 10: Issue Contextual Grant
- **Method & Path**: `POST /api/admin/cases/grants`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`
- **Controller**: `collaborationController.createGrant`
- **Service Boundary**: Caller must be Team Leader of case `owningTeam` OR `PLATFORM_ADMINISTRATOR`. Recipient must be an active administrator in a different team. `access_level` is hardcoded server-side to `'READ_ONLY_DOCKET'`. `ttlHours` capped at 336 (14 days).
- **Request / Response**: Body: `{ caseType, caseId, recipientAdminId, reason, ttlHours }`. Executes atomic supersession/creation contract (§1.9). If active grant exists, returns HTTP 409 `GRANT_ACTIVE_EXISTS`. Concurrent conflict returns HTTP 409 `GRANT_CONFLICT_CONCURRENT`. Returns HTTP 201 with grant DTO.

#### Route 11: Revoke Contextual Grant
- **Method & Path**: `PATCH /api/admin/cases/grants/:id/revoke`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`
- **Controller**: `collaborationController.revokeGrant`
- **Service Boundary**: Caller must be Team Leader of case `owningTeam` OR `PLATFORM_ADMINISTRATOR`. Grant must be unrevoked.
- **Request / Response**: Body: `{ revocationReason }`. Returns HTTP 200 with revoked grant DTO (`revoked_at = NOW()`, `revoked_by = caller.id`, `revocation_reason`). Writes `CASE_ACCESS_REVOKED` to `audit_trail`.

#### Route 12: List Active Case Grants
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/grants`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.grant.manage')`
- **Controller**: `collaborationController.listCaseGrants`
- **Service Boundary**: Caller must be Team Leader of `owningTeam` or Platform Administrator.
- **Request / Response**: Parameters `caseType`, `caseId`. Returns HTTP 200 with list of active and historical grant DTOs for the case.

#### Route 13: Stream RFI Attachment
- **Method & Path**: `GET /api/admin/rfis/:id/attachments/:attachmentId`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.view')`
- **Controller**: `collaborationController.downloadRfiAttachment`
- **Service Boundary**: Authoritative Participant / Platform Governance Rule:
  * **Allowed**:
    - Requesting-team administrator (`requesting_team === caller.team`)
    - Target-team administrator (`target_team === caller.team`)
    - Platform Administrator under read-only governance oversight
  * **Denied**:
    - Administrator from another operational team
    - Contextual docket-grant holder who is not an RFI participant (HTTP 403 `RFI_ATTACHMENT_ACCESS_DENIED`)
    - Suspended, revoked, or unassigned administrator
  * *Holding a contextual docket grant does NOT convey authority to download attachments from another team's private RFI.*
- **Request / Response**: Parameters `id`, `attachmentId`. Looks up `storage_key` in `case_rfi_attachments`. Streams binary via `downloadSensitiveFile`. Sets `Content-Type` and `Content-Disposition`. `storage_key` is never exposed.

#### Route 14: Stream Private Case Evidence
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/evidence/:evidenceId`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`
- **Controller**: `collaborationController.downloadCaseEvidence`
- **Service Boundary**: Caller must hold Inherent Ownership OR Active Contextual Grant OR Platform Governance Oversight.
- **Request / Response**: Parameters `caseType`, `caseId`, `evidenceId`. Validates evidence belongs to case. Streams binary via `downloadSensitiveFile`.

#### Route 15: Upload Request-Phase RFI Attachment
- **Method & Path**: `POST /api/admin/rfis/:id/attachments/request`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.create')`, `rfiAttachmentUpload.single('file')`
- **Controller**: `collaborationController.uploadRfiRequestAttachment`
- **Service Boundary**: Caller team must match `requesting_team`. RFI must be `OPEN` or `ACKNOWLEDGED`. Server enforces `phase = 'REQUEST'`. Any client-injected `phase` is discarded. Parent RFI row locked `FOR UPDATE` (§4.2). Total attachments capped at 5 across both phases combined.
- **Request / Response**: Multipart form: `file` binary. Backend calls `uploadSensitiveFile`, inserts into `case_rfi_attachments` with `phase = 'REQUEST'`, returns HTTP 201 with `RfiAttachmentDto`.

#### Route 16: Upload Response-Phase RFI Attachment
- **Method & Path**: `POST /api/admin/rfis/:id/attachments/response`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.rfi.respond')`, `rfiAttachmentUpload.single('file')`
- **Controller**: `collaborationController.uploadRfiResponseAttachment`
- **Service Boundary**: Caller team must match `target_team`. RFI must be `ACKNOWLEDGED`. Server enforces `phase = 'RESPONSE'`. Any client-injected `phase` is discarded. Parent RFI row locked `FOR UPDATE` (§4.2). Total attachments capped at 5 across both phases combined.
- **Request / Response**: Multipart form: `file` binary. Backend calls `uploadSensitiveFile`, inserts into `case_rfi_attachments` with `phase = 'RESPONSE'`, returns HTTP 201 with `RfiAttachmentDto`.

#### Route 17: Stream Courier Label
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/documents/courier-label`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`
- **Controller**: `collaborationController.downloadCourierLabel`
- **Service Boundary**: Caller must hold Inherent Ownership OR Active Contextual Grant OR Platform Governance Oversight.
- **Request / Response**: Parameters `caseType`, `caseId`. Looks up `orders.courier_label_url`. Streams binary via `downloadSensitiveFile`. New Job 2.8 endpoint.

#### Route 18: Stream Delivery Proof
- **Method & Path**: `GET /api/admin/cases/:caseType/:caseId/documents/delivery-proof`
- **Model A Chain**: `auth`, `requireActiveAssignment`, `requireModuleAccess('cases')`, `requirePermissionCheck('cases.docket.view')`
- **Controller**: `collaborationController.downloadDeliveryProof`
- **Service Boundary**: Caller must hold Inherent Ownership OR Active Contextual Grant OR Platform Governance Oversight.
- **Request / Response**: Parameters `caseType`, `caseId`. Looks up `orders.delivery_proof_url`. Streams binary via `downloadSensitiveFile`. New Job 2.8 endpoint.

### 8.3 Authoritative Router Definition (`backend/src/routes/collaboration.routes.cjs`)

```typescript
const express = require('express');
const router = express.Router();
const auth = require('../../middleware/auth.cjs');
const { requireActiveAssignment, requireModuleAccess, requirePermissionCheck } = require('../../middleware/adminPolicy.cjs');
const { rfiAttachmentUpload } = require('../../middleware/uploads.cjs');
const collaborationController = require('../controllers/CollaborationController.cjs');

// Base guards applied to ALL 18 collaboration routes
router.use(auth);
router.use(requireActiveAssignment);
router.use(requireModuleAccess('cases'));

// Route 1: View Case Docket
router.get('/cases/:caseType/:caseId/docket',
  requirePermissionCheck('cases.docket.view'),
  collaborationController.getCaseDocket);

// Route 2: Create RFI
router.post('/cases/:caseType/:caseId/rfis',
  requirePermissionCheck('cases.rfi.create'),
  collaborationController.createRfi);

// Route 3: List Case RFIs
router.get('/cases/:caseType/:caseId/rfis',
  requirePermissionCheck('cases.rfi.view'),
  collaborationController.listCaseRfis);

// Route 4: View Single RFI
router.get('/rfis/:id',
  requirePermissionCheck('cases.rfi.view'),
  collaborationController.getRfiDetails);

// Route 5: Acknowledge RFI
router.post('/rfis/:id/acknowledge',
  requirePermissionCheck('cases.rfi.respond'),
  collaborationController.acknowledgeRfi);

// Route 6: Respond to RFI
router.post('/rfis/:id/respond',
  requirePermissionCheck('cases.rfi.respond'),
  collaborationController.respondRfi);

// Route 7: Resolve RFI
router.post('/rfis/:id/resolve',
  requirePermissionCheck('cases.rfi.resolve'),
  collaborationController.resolveRfi);

// Route 8: Reject RFI
router.post('/rfis/:id/reject',
  requirePermissionCheck('cases.rfi.respond'),
  collaborationController.rejectRfi);

// Route 9: Cancel RFI
router.post('/rfis/:id/cancel',
  requirePermissionCheck('cases.rfi.resolve'),
  collaborationController.cancelRfi);

// Route 10: Issue Contextual Grant
router.post('/cases/grants',
  requirePermissionCheck('cases.grant.manage'),
  collaborationController.createGrant);

// Route 11: Revoke Contextual Grant
router.patch('/cases/grants/:id/revoke',
  requirePermissionCheck('cases.grant.manage'),
  collaborationController.revokeGrant);

// Route 12: List Active Case Grants
router.get('/cases/:caseType/:caseId/grants',
  requirePermissionCheck('cases.grant.manage'),
  collaborationController.listCaseGrants);

// Route 13: Download RFI Attachment
router.get('/rfis/:id/attachments/:attachmentId',
  requirePermissionCheck('cases.rfi.view'),
  collaborationController.downloadRfiAttachment);

// Route 14: Download Private Case Evidence
router.get('/cases/:caseType/:caseId/evidence/:evidenceId',
  requirePermissionCheck('cases.docket.view'),
  collaborationController.downloadCaseEvidence);

// Route 15: Upload Request-Phase RFI Attachment
router.post('/rfis/:id/attachments/request',
  requirePermissionCheck('cases.rfi.create'),
  rfiAttachmentUpload.single('file'),
  collaborationController.uploadRfiRequestAttachment);

// Route 16: Upload Response-Phase RFI Attachment
router.post('/rfis/:id/attachments/response',
  requirePermissionCheck('cases.rfi.respond'),
  rfiAttachmentUpload.single('file'),
  collaborationController.uploadRfiResponseAttachment);

// Route 17: Stream Courier Label
router.get('/cases/:caseType/:caseId/documents/courier-label',
  requirePermissionCheck('cases.docket.view'),
  collaborationController.downloadCourierLabel);

// Route 18: Stream Delivery Proof
router.get('/cases/:caseType/:caseId/documents/delivery-proof',
  requirePermissionCheck('cases.docket.view'),
  collaborationController.downloadDeliveryProof);

module.exports = router;
```

---

## Section 9 — Grant Request Contract

### 9.1 Request Payload

```json
{
  "caseType": "ORDER_EXCEPTION",
  "caseId": "ORD-2026-0920-001",
  "recipientAdminId": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
  "reason": "Need escrow payment state verification for delayed courier shipment investigation",
  "ttlHours": 168
}
```

### 9.2 Server-Side Validation Pipeline

1. **Schema**: `caseType` ∈ enum; `caseId` non-empty; `recipientAdminId` valid UUID; `reason` 10–500 chars; `ttlHours` integer 1–336 (default 168).
2. **Case Validation**: Evaluated via `CollaborationService.resolveCase`. Non-existent → 404 `CASE_NOT_FOUND`. Non-qualifying → 422 `CASE_NOT_QUALIFIED`.
3. **Requester Authority**: Must be Team Leader of case `owningTeam` OR `PLATFORM_ADMINISTRATOR`. Team Members → 403 `TEAM_LEADER_AUTHORITY_REQUIRED`.
4. **Recipient Validation**: Recipient exists with `role='admin'`, has `admin_assignments.status='ACTIVE'`. Otherwise → 400 `RECIPIENT_ASSIGNMENT_NOT_ACTIVE`.
5. **Security Invariants**: Self-grant → 400 `CANNOT_GRANT_TO_SELF`; intra-team → 400 `RECIPIENT_ALREADY_OWNS_CASE`; `access_level` hardcoded server-side to `'READ_ONLY_DOCKET'`; `expires_at` computed server-side (capped at 14 days).

---

## Section 10 — Dynamic Team-Scoped Field-Level Data Minimization

Data minimization is enforced by SQL query construction in `CollaborationRepository.cjs`, not client-side filtering.

| Case Type & Owning Team | Caller Team & Access Basis | Permitted Sections |
| :--- | :--- | :--- |
| **ORDER_EXCEPTION** (FL) | Fulfillment — Inherent Owner | order, orderItems, fulfillment, buyer, seller, dispute, rfis |
| **ORDER_EXCEPTION** (FL) | Trust & Safety — Contextual Grant | order, orderItems, fulfillment, dispute, rfis |
| **ORDER_EXCEPTION** (FL) | Finance & Escrow — Contextual Grant | order, escrow, rfis |
| **ORDER_EXCEPTION** (FL) | Merchant & Catalog — Contextual Grant | order, orderItems, seller, rfis |
| **ORDER_EXCEPTION** (FL) | Platform Governance — Governance View | order, fulfillment, dispute, escrow, rfis (metadata only) |
| **HANDOVER_FAILURE** (FL) | Fulfillment — Inherent Owner | order, fulfillment, buyer, seller, rfis |
| **HANDOVER_FAILURE** (FL) | Trust & Safety — Contextual Grant | order, fulfillment, rfis |
| **DISPUTE_INVESTIGATION** (TSR) | Trust & Safety — Inherent Owner | dispute, order, orderItems, fulfillment, buyer, seller, escrow, rfis |
| **DISPUTE_INVESTIGATION** (TSR) | Fulfillment — Contextual Grant | dispute, order, fulfillment, rfis |
| **DISPUTE_INVESTIGATION** (TSR) | Finance & Escrow — Contextual Grant | dispute, order, escrow, rfis |
| **MERCHANT_CATALOG_INVESTIGATION** (MC) | Merchant & Catalog — Inherent Owner | seller, product, riskFlags, sellerActions, rfis |
| **MERCHANT_CATALOG_INVESTIGATION** (MC) | Trust & Safety — Contextual Grant | seller, product, riskFlags, rfis |

Strictly forbidden fields (raw storage keys, payment credentials, plaintext tokens, KYC documents) are excluded from SQL projections and never included in any DTO.

---

## Section 11 — Collaboration Audit Persistence Contract

### 11.1 Dual-Channel Architecture

| Channel | Purpose |
| :--- | :--- |
| **`audit_trail` (PostgreSQL)** | Durable business audit records for state-change events |
| **`securityLogger`** | Operational security telemetry |

### 11.2 Event → Destination Matrix

| Event | `audit_trail` | `securityLogger` | Trigger |
| :--- | :---: | :---: | :--- |
| `CASE_DOCKET_VIEWED` | ✓ | ✓ `.info` | Authorized docket access |
| `RFI_CREATED` | ✓ | ✓ `.info` | RFI creation |
| `RFI_ACKNOWLEDGED` | ✓ | — | Target team acknowledges (atomic with update) |
| `RFI_RESPONDED` | ✓ | — | Target team responds (atomic with update) |
| `RFI_RESOLVED` | ✓ | ✓ `.info` | Terminal: requesting team resolves (atomic with update) |
| `RFI_REJECTED` | ✓ | ✓ `.info` | Terminal: target team rejects (atomic with update) |
| `RFI_CANCELLED` | ✓ | — | Terminal: requesting team cancels (atomic with update) |
| `RFI_ATTACHMENT_UPLOADED` | ✓ | ✓ `.info` | Attachment uploaded (atomic with insert) |
| `CASE_ACCESS_GRANTED` | ✓ | ✓ `.info` | Grant issuance |
| `CASE_ACCESS_SUPERSEDED` | ✓ | ✓ `.info` | Expired grant superseded (within GRANTED transaction) |
| `CASE_ACCESS_REVOKED` | ✓ | ✓ `.warn` | Explicit revocation |
| `CASE_ACCESS_DENIED` | — | ✓ `.warn` | Unauthorized docket access attempt |
| `CASE_ACCESS_EXPIRED` | — | ✓ `.warn` | Attempt with expired grant |

> [!IMPORTANT]
> Denied/expired events write to `securityLogger.warn` **only** — never to `audit_trail`. All state transitions commit to `audit_trail` inside the same database transaction as the state mutation. If audit persistence fails, the mutation rolls back.

---

## Section 12 — Case Qualification & Authoritative Case Ownership Resolver

All collaboration authorization MUST use the single authoritative case ownership resolver rather than duplicating case ownership logic across controllers.

### 12.1 Canonical Resolver Contract: `CollaborationService.resolveCase(caseType, caseId)`

The resolver is the single authoritative source for:
- Inherent case ownership;
- Contextual grant issuance authority;
- Docket access eligibility;
- RFI creation eligibility;
- Private case evidence access;
- Courier-label access;
- Delivery-proof access.

### 12.2 Per-Case-Type Resolution Specifications

#### 1. `ORDER_EXCEPTION`
- **Canonical Source Table**: `orders` (with `order_tracking` and `disputes` where present)
- **Canonical Identifier Field**: `orders.id` (`TEXT`)
- **Existence Check Query**:
  ```sql
  SELECT id, status, buyer_id, created_at FROM orders WHERE id = $1;
  ```
- **Authoritative Owning Team**: `FULFILLMENT_AND_LOGISTICS`
- **Collaboration Qualification Predicate**:
  Order exists AND (`status IN ('DISPUTED', 'CANCELLED', 'REFUNDED')` OR a referencing row exists in `disputes` OR order tracking indicates an active delivery anomaly/exception).

#### 2. `HANDOVER_FAILURE`
- **Canonical Source Table**: `orders` joined with `order_handover_tokens`
- **Canonical Identifier Field**: `orders.id` (`TEXT`)
- **Existence Check Query**:
  ```sql
  SELECT o.id, o.status, t.id AS token_id, t.expires_at, t.consumed_at
  FROM orders o
  LEFT JOIN order_handover_tokens t ON o.id = t.order_id
  WHERE o.id = $1;
  ```
- **Authoritative Owning Team**: `FULFILLMENT_AND_LOGISTICS`
- **Collaboration Qualification Predicate**:
  Order exists AND (`t.consumed_at IS NULL AND t.expires_at <= NOW()` OR (`o.status = 'OUT_FOR_DELIVERY' AND o.updated_at < NOW() - INTERVAL '48 hours'`)).

#### 3. `DISPUTE_INVESTIGATION`
- **Canonical Source Table**: `disputes`
- **Canonical Identifier Field**: `disputes.id` (`UUID`)
- **Existence Check Query**:
  ```sql
  SELECT id, order_id, buyer_id, seller_id, status, category, created_at
  FROM disputes WHERE id = $1;
  ```
- **Authoritative Owning Team**: `TRUST_SAFETY_AND_RESOLUTION`
- **Collaboration Qualification Predicate**:
  Dispute record exists AND `status IN ('OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE', 'INVESTIGATION', 'RESOLUTION_PENDING', 'APPEALED')`.

#### 4. `MERCHANT_CATALOG_INVESTIGATION`
- **Canonical Source Tables**: `products` (for catalog investigations) or `seller_verifications` (for merchant investigations)
- **Canonical Identifier Field**: `products.id` (`UUID`) or `seller_verifications.id` (`UUID`) / `users.id` (`UUID`)
- **Existence Check Query**:
  ```sql
  SELECT id, seller_id, name, category, created_at FROM products WHERE id = $1;
  -- or
  SELECT id, seller_id, status FROM seller_verifications WHERE id = $1 OR seller_id = $1;
  ```
- **Authoritative Owning Team**: `MERCHANT_AND_CATALOG`
- **Collaboration Qualification Predicate**:
  Non-final verification status (`status IN ('PENDING', 'UNDER_REVIEW', 'NEEDS_RESUBMISSION', 'SUSPENDED')`) OR product flagged for policy investigation.

### 12.3 Resolver Error Handling & Repository Ground Truth

1. **Non-Existent Case**: If no matching record is found in the authoritative table, the resolver returns `null` / raises `CaseNotFoundError`. The controller maps this to **HTTP 404 `CASE_NOT_FOUND`**.
2. **Case Exists but Does Not Qualify / Unresolvable Owner**: If the record exists but fails the collaboration qualification predicate or belongs to an unhandled domain type, the resolver raises `CaseNotQualifiedError`. The controller maps this to **HTTP 422 `CASE_NOT_QUALIFIED`**.
3. **Repository Fact Declaration**:
   *The case ownership resolver maps to repository tables established during architecture/repository inspection (`orders`, `disputes`, `products`, `seller_verifications`, `order_handover_tokens`). In accordance with repository architecture, no fictitious tables or columns are invented. During the implementation phase, exact column mappings will be validated directly against active schema definitions through repository inspection.*

---

## Section 13 — Anti-Enumeration Security Contract

1. Non-existent and existing-but-unauthorized cases return identical HTTP 404:
   ```json
   { "error": "Case not found or access denied", "code": "CASE_NOT_FOUND" }
   ```
2. No case-specific data in any denial response.
3. Authorization evaluated before any domain data query.
4. Scoped list endpoints filter by caller jurisdiction in SQL `WHERE` clause.

> [!NOTE]
> **Timing is explicitly NOT treated as a security guarantee.** No constant-time mitigation is implemented. Anti-enumeration protection is response contract uniformity and pre-projection authorization enforcement only.

---

## Section 14 — Electron IPC Contracts & Zod Schemas

### 14.1 Canonical TypeScript Types (`admin_electron/shared/canonical_types.ts`)

```typescript
export type RfiPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type RfiStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESPONDED' | 'RESOLVED' | 'REJECTED' | 'CANCELLED';
export type CaseType = 'ORDER_EXCEPTION' | 'HANDOVER_FAILURE' | 'DISPUTE_INVESTIGATION' | 'MERCHANT_CATALOG_INVESTIGATION';

// All 5 teams in the platform
export type AdminTeam =
  | 'FULFILLMENT_AND_LOGISTICS'
  | 'TRUST_SAFETY_AND_RESOLUTION'
  | 'MERCHANT_AND_CATALOG'
  | 'FINANCE_AND_ESCROW'
  | 'PLATFORM_GOVERNANCE';

// Operational teams eligible to be RFI targets (excludes PLATFORM_GOVERNANCE)
export type OperationalTeam = Exclude<AdminTeam, 'PLATFORM_GOVERNANCE'>;

export type GrantAccessLevel = 'READ_ONLY_DOCKET';
export type AttachmentPhase = 'REQUEST' | 'RESPONSE';

// Canonical RfiAttachmentDto (Used across DB, API, IPC, and UI)
export interface RfiAttachmentDto {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  phase: AttachmentPhase;
  uploaderTeam: AdminTeam;
  uploadedAt: string;
}
```

### 14.2 Zod IPC Schemas (`admin_electron/shared/ipc-contracts.ts`)

```typescript
// Grant management
export const CreateGrantIpcSchema = z.object({
  caseType: z.enum(['ORDER_EXCEPTION', 'HANDOVER_FAILURE', 'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION']),
  caseId: z.string().min(1),
  recipientAdminId: z.string().uuid(),
  reason: z.string().min(10).max(500),
  ttlHours: z.number().int().min(1).max(336).default(168),
});

export const RevokeGrantIpcSchema = z.object({
  grantId: z.string().uuid(),
  revocationReason: z.string().min(10).max(120),
});

// RFI creation schema — targetTeam EXCLUDES PLATFORM_GOVERNANCE
export const CreateRfiIpcSchema = z.object({
  caseType: z.enum(['ORDER_EXCEPTION', 'HANDOVER_FAILURE', 'DISPUTE_INVESTIGATION', 'MERCHANT_CATALOG_INVESTIGATION']),
  caseId: z.string().min(1),
  targetTeam: z.enum([
    'FULFILLMENT_AND_LOGISTICS',
    'TRUST_SAFETY_AND_RESOLUTION',
    'MERCHANT_AND_CATALOG',
    'FINANCE_AND_ESCROW'
  ]),
  subject: z.string().min(5).max(120),
  question: z.string().min(10).max(2000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  dueHours: z.number().int().min(24).max(336).default(168),
});

export const RespondRfiIpcSchema = z.object({
  rfiId: z.string().uuid(),
  responseText: z.string().min(10).max(4000),
});

export const RejectRfiIpcSchema = z.object({
  rfiId: z.string().uuid(),
  reason: z.string().min(10).max(500),
});

export const CancelRfiIpcSchema = z.object({
  rfiId: z.string().uuid(),
  reason: z.string().min(10).max(500),
});

// Attachment upload schema — max 10MB, allowed MIME types, NO phase parameter
export const UploadRfiAttachmentIpcSchema = z.object({
  rfiId: z.string().uuid(),
  fileName: z.string().min(1),
  mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
  fileBuffer: z.instanceof(ArrayBuffer),
});
export type UploadRfiAttachmentIpcPayload = z.infer<typeof UploadRfiAttachmentIpcSchema>;
```

### 14.3 Preload Exposure (`admin_electron/preload/index.ts`)

```typescript
uploadRfiRequestAttachment: (payload: UploadRfiAttachmentIpcPayload) => Promise<RfiAttachmentDto>,
uploadRfiResponseAttachment: (payload: UploadRfiAttachmentIpcPayload) => Promise<RfiAttachmentDto>,
```

---

## Section 15 — Planned Automated Test Matrix

> [!IMPORTANT]
> Exactly 46 automated assertions are enumerated in the implementation plan. Their execution and pass/fail status remain pending implementation and Job 2.8 verification.

**Enumerated count: 6 SCHEMA + 16 P0 + 24 ADV = 46 planned assertions.**

```text
┌───────────┬─────────────────────────────────────────────────────────────────────────────────┐
│  Test ID  │ Description & Expected Invariant                                                │
├───────────┼─────────────────────────────────────────────────────────────────────────────────┤
│ SCHEMA-01 │ case_access_grants has revocation_reason column (VARCHAR(120))                  │
│ SCHEMA-02 │ chk_revocation_fields_consistent rejects inconsistent revocation rows at DB     │
│           │   level (revoked_at, revoked_by, revocation_reason must all be NULL or NOT NULL)│
│ SCHEMA-03 │ case_rfis has priority CHECK constraint ('LOW','MEDIUM','HIGH','URGENT') and    │
│           │   target_team CHECK constraint strictly excluding PLATFORM_GOVERNANCE           │
│ SCHEMA-04 │ idx_one_unrevoked_grant_per_admin_case uses immutable predicate                  │
│           │   (WHERE revoked_at IS NULL — no NOW() or mutable function)                     │
│ SCHEMA-05 │ Attempting to DELETE a users row referenced by case_access_grants (admin_id,     │
│           │   granted_by, or revoked_by via ON DELETE RESTRICT) raises a FK violation;      │
│           │   admin deletion workflow rejects physical purge (HTTP 409                      │
│           │   ADMIN_HAS_GOVERNANCE_HISTORY); grant rows intact and fully attributable;      │
│           │   suspension/revocation remains the supported lifecycle alternative             │
│ SCHEMA-06 │ case_access_grants_valid_window rejects (expires_at <= created_at) at DB level  │
├───────────┼─────────────────────────────────────────────────────────────────────────────────┤
│ P0-01     │ Collaboration route without active assignment rejects HTTP 403 ASSIGNMENT_REQ   │
│ P0-02     │ Collaboration route without 'cases' module rejects HTTP 403 MODULE_DENIED       │
│ P0-03     │ Collaboration route without cases.* permission rejects HTTP 403 PERMISSION_DEN  │
│ P0-04     │ Cross-team permission spoof cannot bypass Model A route middleware               │
│ P0-05     │ Expired grant (expires_at ≤ NOW) rejected HTTP 403 GRANT_EXPIRED                │
│ P0-06     │ Revoked grant (revoked_at IS NOT NULL) rejected HTTP 403 GRANT_REVOKED           │
│ P0-07     │ Duplicate unrevoked grant prevented by partial unique index (HTTP 409)           │
│ P0-08     │ New grant atomically supersedes expired grant with correct revocation fields     │
│           │   (revoked_at = NOW(), revoked_by = issuer_id, revocation_reason = 'SUPERSEDED') │
│           │   and writes CASE_ACCESS_SUPERSEDED to audit_trail in the same transaction       │
│ P0-09     │ Superseding transaction writes CASE_ACCESS_SUPERSEDED to audit_trail             │
│ P0-10     │ Grant to inactive recipient rejected HTTP 400 RECIPIENT_NOT_ACTIVE              │
│ P0-11     │ Team-scoped SQL excludes unpermitted sections for non-owning team               │
│ P0-12     │ storage_key absent from all collaboration DTO responses; canonical              │
│           │   RfiAttachmentDto shape enforced without internal storage metadata or uploadedBy│
│ P0-13     │ delivery_proof_url replaced by deliveryProofAvailable boolean in DTO            │
│ P0-14     │ RFI participant (requesting or target team) or Platform Administrator under     │
│           │   governance oversight can download RFI attachment (Route 13)                    │
│ P0-15     │ Non-participant admin (including contextual docket-grant holder without RFI     │
│           │   participation) rejected HTTP 403 RFI_ATTACHMENT_ACCESS_DENIED on Route 13     │
│ P0-16     │ Platform Administrator calling operational transition endpoints rejected HTTP 403│
├───────────┼─────────────────────────────────────────────────────────────────────────────────┤
│ ADV-01    │ Suspended admin denied all 18 collaboration routes ASSIGNMENT_SUSPENDED          │
│ ADV-02    │ Revoked admin denied all 18 collaboration routes ASSIGNMENT_REVOKED              │
│ ADV-03    │ Unassigned admin denied all 18 collaboration routes ASSIGNMENT_REQUIRED          │
│ ADV-04    │ Self-grant rejected HTTP 400 CANNOT_GRANT_TO_SELF                                │
│ ADV-05    │ Intra-team grant rejected HTTP 400 RECIPIENT_ALREADY_OWNS_CASE                   │
│ ADV-06    │ Team Member cannot issue contextual grant HTTP 403 TEAM_LEADER_AUTHORITY_REQ     │
│ ADV-07    │ Grant TTL capped at 14 days even if client sends ttlHours=999                    │
│ ADV-08    │ Client-supplied access_level is ignored; server enforces READ_ONLY_DOCKET        │
│ ADV-09    │ RFI with requesting_team === target_team rejected HTTP 400 SAME_TEAM_RFI_DENIED  │
│ ADV-10    │ RFI target team set to PLATFORM_GOVERNANCE rejected HTTP 400                    │
│           │   INVALID_RFI_TARGET_TEAM (Platform Governance cannot be an RFI target)         │
│ ADV-11    │ Direct OPEN→RESPONDED transition rejected HTTP 409                              │
│           │   RFI_ACKNOWLEDGEMENT_REQUIRED (state machine enforced)                         │
│ ADV-12    │ Overdue RFI (due_at < NOW) remains OPEN and accepts acknowledgement              │
│ ADV-13    │ Terminal RFI (RESOLVED) rejects all further state transitions HTTP 409           │
│           │   RFI_TERMINAL_STATE                                                            │
│ ADV-14    │ Terminal RFI (REJECTED) rejects all further state transitions HTTP 409           │
│           │   RFI_TERMINAL_STATE                                                            │
│ ADV-15    │ Terminal RFI (CANCELLED) rejects all further state transitions HTTP 409          │
│           │   RFI_TERMINAL_STATE                                                            │
│ ADV-16    │ Non-existent case returns HTTP 404 CASE_NOT_FOUND                                │
│ ADV-17    │ Unauthorized case returns same HTTP 404 CASE_NOT_FOUND (anti-enumeration)        │
│ ADV-18    │ Atomic state mutation + audit logging: every successful state-change event writes│
│           │   to audit_trail in the same transaction; transaction rolls back if either fails │
│ ADV-19    │ CASE_ACCESS_DENIED writes to securityLogger.warn only, NOT to audit_trail        │
│ ADV-20    │ Two concurrent grant requests for same (admin_id, case_type, case_id) (initial   │
│           │   creation or supersession): row locking (FOR UPDATE) and partial unique index   │
│           │   serialize requests deterministically; exactly one succeeds (201), losing       │
│           │   request receives HTTP 409 GRANT_CONFLICT_CONCURRENT; zero duplicate unrevoked  │
│           │   rows exist                                                                    │
│ ADV-21    │ POST /api/admin/rfis/:id/attachments/request always persists phase='REQUEST'     │
│           │   regardless of any phase value injected by client; POST to /response always     │
│           │   persists phase='RESPONSE' (client phase override strictly prevented)          │
│ ADV-22    │ Admin with valid READ_ONLY_DOCKET contextual grant but without RFI participation│
│           │   receives HTTP 403 RFI_ACCESS_DENIED on Route 3 and Route 4, and HTTP 403       │
│           │   RFI_ATTACHMENT_ACCESS_DENIED on Route 13; docket grants decoupled from RFI     │
│           │   participation                                                                 │
│ ADV-23    │ Two concurrent state transitions on same RFI: conditional compare-and-set UPDATE │
│           │   + audit write in one transaction ensures exactly one succeeds (200), competing │
│           │   stale transition receives HTTP 409 RFI_TRANSITION_CONFLICT; zero duplicate     │
│           │   state mutations or audit records created                                       │
│ ADV-24    │ Attachment upload exceeding 5 files per RFI across REQUEST and RESPONSE phases   │
│           │   (including concurrent upload race for the 6th file locked via FOR UPDATE on    │
│           │   parent case_rfis) rejected HTTP 422 ATTACHMENT_LIMIT_EXCEEDED; files exceeding │
│           │   10 MB or disallowed MIME/magic-bytes rejected HTTP 400 / 422                   │
└───────────┴─────────────────────────────────────────────────────────────────────────────────┘

Total planned automated assertions: 6 (SCHEMA) + 16 (P0) + 24 (ADV) = 46 assertions.
```

---

## Section 16 — Proposed File Modifications & Execution Plan

### 16.1 Target Files

#### Database & Schema:
- `backend/src/database/migrations/20260920_job28_collaboration.sql` [NEW]
  - Creates `case_access_grants` table with `ON DELETE RESTRICT` for `admin_id`, `granted_by`, `revoked_by`.
  - Creates partial unique index `idx_one_unrevoked_grant_per_admin_case`.
  - Creates `case_rfis` and `case_rfi_attachments` tables.
  - Adds `chk_revocation_fields_consistent` constraint.

#### Backend Middleware & Policy:
- `backend/middleware/adminPolicy.cjs` [MODIFY]
  - Add `'cases'` to `CANONICAL_MODULES`.
  - Add 6 new `cases.*` permissions.
  - Update team policy assignments with read-only Platform Governance boundary.

#### Backend Routing & Controllers:
- `backend/src/routes/collaboration.routes.cjs` [NEW]
  - Defines all 18 authoritative collaboration routes with Model A middleware guards.
- `backend/src/controllers/CollaborationController.cjs` [NEW]
  - Implements controller handlers for all 18 routes.
- `backend/src/services/CollaborationService.cjs` [NEW]
  - Implements `resolveCase(caseType, caseId)` authoritative case ownership resolver.
  - Implements atomic supersession transaction logic with `FOR UPDATE` locking.
  - Implements atomic RFI state transitions with compare-and-set UPDATE and transactional audit write.
  - Implements concurrency-safe 5-attachment upload check with parent row locking.
- `backend/src/repositories/CollaborationRepository.cjs` [NEW]
  - SQL query builder with team-scoped field-level data minimization.

#### Electron Shared & Preload:
- `admin_electron/shared/canonical_types.ts` [NEW or MODIFY]
  - Export canonical types: `RfiPriority`, `RfiStatus`, `CaseType`, `AdminTeam`, `OperationalTeam`, `RfiAttachmentDto`.
- `admin_electron/shared/ipc-contracts.ts` [MODIFY]
  - Export Zod IPC schemas for grants, RFIs, and attachment uploads.
- `admin_electron/preload/index.ts` [MODIFY]
  - Expose typed collaboration APIs via `contextBridge`.

#### Test Scripts:
- `scripts/verify-job28-collaboration.cjs` [NEW]
  - Implements the complete automated test suite for all 46 planned assertions (6 SCHEMA + 16 P0 + 24 ADV).
- `scripts/verify-representative-collaboration.cjs` [NEW]
  - Manual representative-account protocol across all 4 workforce tiers.

### 16.2 Implementation Order of Execution:
1. Database migration (schema, constraints, indexes).
2. Backend middleware update (`adminPolicy.cjs`).
3. Backend service, repository, and controller implementation.
4. Backend route mounting in `app.cjs` or `registerRoutes.cjs`.
5. Electron shared types, IPC schemas, preload bindings, and UI components.
6. Execution of the 46-assertion automated verification suite (`verify-job28-collaboration.cjs`).
7. Execution of the manual governance verification protocol.

---

## Section 17 — Pre-Implementation Gate Checklist (13 Gates)

- [x] **Grant history retention is enforced at the database level**: `admin_id`, `granted_by`, and `revoked_by` all use `ON DELETE RESTRICT`. Deleting a referenced administrator raises a FK violation. Historical grant rows cannot be cascade-deleted. Deletion workflow rejects physical purge (HTTP 409 `ADMIN_HAS_GOVERNANCE_HISTORY`).
- [x] **Automated assertion count is mathematically correct**: SCHEMA (6) + P0 (16) + ADV (24) = 46. Exactly 46 automated assertions are enumerated in the implementation plan. Their execution and pass/fail status remain pending implementation and Job 2.8 verification.
- [x] **One authoritative 18-route inventory**: All 18 routes fully specified in Section 8. No other section introduces or renumbers routes. Routes 15 and 16 are upload; Routes 13, 14, 17, 18 are streaming.
- [x] **Attachment creation and retrieval have a complete authoritative path**: Route 15 (REQUEST phase, hardcoded server-side), Route 16 (RESPONSE phase, hardcoded server-side), Route 13 (streaming download). Single table `case_rfi_attachments`, `rfi_id` FK.
- [x] **Attachment phase is operation-authoritative**: Phase is derived from the endpoint called (`/request` or `/response`). No `phase` field in IPC upload schemas. Client cannot override the persisted phase.
- [x] **RFI state machine has exactly one consistent definition**: `OPEN → ACKNOWLEDGED → RESPONDED → RESOLVED`. `OPEN → RESPONDED` explicitly prohibited. Consistent across state diagram, transition rules, permission table, IPC contracts, and ADV-11.
- [x] **Concurrent grant supersession has deterministic transaction semantics**: `SELECT ... FOR UPDATE` serializes existing-row checks. Atomic UPDATE sets `revoked_at = NOW()`, `revoked_by = caller_id`, and `revocation_reason = 'SUPERSEDED'`. Partial unique index throws `23505` on concurrent insert races. Losing request receives HTTP 409 `GRANT_CONFLICT_CONCURRENT`.
- [x] **RFI state mutations and audit logs are atomic**: Conditional compare-and-set UPDATE and corresponding `audit_trail` INSERT execute in one database transaction; transaction rolls back if either operation fails.
- [x] **Five-attachment limit is concurrency-safe**: Parent `case_rfis` row locked via `FOR UPDATE` inside upload transaction before counting existing attachments across both phases combined; concurrent 6th file attempts receive HTTP 422 `ATTACHMENT_LIMIT_EXCEEDED`.
- [x] **Route 13 authorization explicitly defined**: Allowed: Requesting team, Target team, Platform Administrator under read-only governance oversight. Denied: Operational admins from other teams, contextual docket-grant holders without RFI participation, suspended/revoked/unassigned admins.
- [x] **Case ownership resolver is authoritative single source**: `CollaborationService.resolveCase(caseType, caseId)` defines canonical table, id field, existence check, and owning team for all 4 supported case types, mapping to repository tables established during architecture/repository inspection.
- [x] **Governed Model A remains authoritative**: All 18 routes traverse `auth → requireActiveAssignment → requireModuleAccess('cases') → requirePermissionCheck(permission)` before service logic.
- [x] **Python/Tkinter Admin remains untouched**: Zero edits to `admin_system/`.

---

## Section 18 — Implementation Readiness Gate

**PASS** — all architectural and implementation-level requirements are explicitly defined and internally consistent; implementation may begin after explicit user approval.
