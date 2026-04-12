# Admin Access Code Validation Bugfix Design

## Overview

Admin registration via access code fails with "Invalid or expired access code" even when the
code is valid, unused, and not expired. The root cause is a three-way failure:

1. `schema.sql` already contains the `admin_codes` table definition, but `ensureAdminSystemTables()`
   in `server.cjs` does **not** create it — it only creates `admin_invites`. If a production
   database was initialized from `schema.sql` the table exists; if the server ran migrations
   first without `schema.sql` having the table, it would be missing. The migration must be the
   authoritative source so the table always exists regardless of initialization order.
2. The IT Department panel in `admin_app.py` previously generated codes locally (client-side
   only) without calling the backend API, so codes were never persisted to `admin_codes`.
3. The IT panel only updated `it_last_access_code_var` but not `it_last_employee_id_var`, so
   IT staff could not see or share the assigned employee ID.

The fix is minimal and targeted: add `admin_codes` creation to `ensureAdminSystemTables()`,
ensure `_generate_access_code()` calls the backend API and updates both display variables, and
confirm `schema.sql` stays in sync.

---

## Glossary

- **Bug_Condition (C)**: The condition that triggers the bug — a code generation attempt where
  the code is either never persisted to the database (client-side generation) or the
  `admin_codes` table does not exist.
- **Property (P)**: The desired behavior — after code generation, the plaintext code and its
  assigned employee ID are returned to the IT admin, the code hash is stored in `admin_codes`,
  and a subsequent registration attempt with that code succeeds.
- **Preservation**: Existing rejection logic (used/expired/revoked codes, employee ID mismatch,
  department mismatch) and the invite-code flow must remain completely unchanged.
- **`ensureAdminSystemTables()`**: The startup migration function in `server.cjs` (line ~911)
  that runs `CREATE TABLE IF NOT EXISTS` statements for admin-related tables.
- **`_generate_access_code()`**: The IT panel method in `admin_app.py` that generates an access
  code and employee ID for a new admin hire.
- **`generate_admin_code()`**: The `ApiClient` method in `admin_app.py` that calls
  `POST /api/admin/team/generate-code` on the backend.
- **`it_last_access_code_var`**: Tkinter `StringVar` that displays the most recently generated
  access code in the IT panel.
- **`it_last_employee_id_var`**: Tkinter `StringVar` that displays the most recently generated
  employee ID in the IT panel.

---

## Bug Details

### Bug Condition

The bug manifests when an IT admin generates an access code via the IT Department panel and
the code is never stored in the database, causing every subsequent registration attempt to
return "Invalid or expired access code."

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type CodeGenerationAttempt
  OUTPUT: boolean

  RETURN (admin_codes table does not exist in the database)
      OR (X.accessCode was generated without calling POST /api/admin/team/generate-code)
END FUNCTION
```

### Examples

- **Example 1 (table missing)**: Production DB initialized from `schema.sql` before
  `ensureAdminSystemTables()` was updated to include `admin_codes`. The table exists in
  `schema.sql` but the migration never ran. Any INSERT from the generate-code endpoint
  succeeds only if the table was created by `schema.sql`; if the DB was initialized from
  an older `schema.sql` snapshot without the table, all INSERTs fail silently or throw.
  Expected: table always exists after server startup. Actual: depends on initialization order.
- **Example 2 (client-side generation)**: IT admin clicks "Generate Access Code" in the
  desktop app. The old code generated a random number locally and displayed it — no API call
  was made. The code was never written to `admin_codes`. Expected: code hash stored in DB.
  Actual: code exists only in the UI label.
- **Example 3 (employee ID not shown)**: After generating a code, `it_last_employee_id_var`
  still shows "No employee ID generated yet." IT staff cannot share the employee ID with the
  new hire. Expected: both access code and employee ID displayed. Actual: only access code
  updated.
- **Edge case**: IT admin is not logged in when clicking "Generate Access Code". The API call
  fails with a 401. Expected: error message shown, no partial state written. Actual (after fix):
  error dialog shown, both display vars unchanged.

---

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- WHEN an employee enters an access code that has already been used (`used_at IS NOT NULL`)
  THEN the system SHALL CONTINUE TO reject registration with "Invalid or expired access code"
- WHEN an employee enters an access code that has been revoked (`revoked_at IS NOT NULL`)
  THEN the system SHALL CONTINUE TO reject registration with "Invalid or expired access code"
- WHEN an employee enters an access code that has expired (`expires_at <= NOW()`)
  THEN the system SHALL CONTINUE TO reject registration with "Invalid or expired access code"
- WHEN an employee provides an employee ID that does not match the one assigned to the code
  THEN the system SHALL CONTINUE TO reject registration with the employee ID mismatch error
- WHEN an employee selects a department that does not match the code's assigned department
  THEN the system SHALL CONTINUE TO reject registration with a department mismatch error
- WHEN an employee successfully registers using a valid access code
  THEN the system SHALL CONTINUE TO mark the code as used (`used_at = NOW()`, `used_by = userId`)
- WHEN an admin registers via the invite-code flow (`admin_invites` table)
  THEN the system SHALL CONTINUE TO validate and consume the invite code as before

**Scope:**
All inputs that do NOT involve the `admin_codes` generation path are completely unaffected.
This includes:
- The `admin_invites` email-based invite flow
- All rejection paths for invalid/used/expired/revoked codes
- All other admin panel operations (orders, disputes, users, team management)

---

## Hypothesized Root Cause

1. **Missing `admin_codes` creation in `ensureAdminSystemTables()`**: The function creates
   `admin_invites` and its indexes/constraints but never issues `CREATE TABLE IF NOT EXISTS
   admin_codes`. The table definition exists in `schema.sql` but the runtime migration does
   not include it, creating an initialization-order dependency.

2. **Client-side code generation in `_generate_access_code()`**: The current implementation
   (prior to any fix) generated a random 10-digit number locally using Python's `random` or
   `secrets` module and set `it_last_access_code_var` directly, bypassing the backend entirely.
   The `generate_admin_code()` method on `ApiClient` exists and is correct, but was not called.

3. **Missing employee ID variable update**: `_generate_access_code()` only called
   `self.it_last_access_code_var.set(...)` and did not call
   `self.it_last_employee_id_var.set(...)`, leaving the employee ID display stale.

4. **`schema.sql` and migration out of sync**: `schema.sql` has the `admin_codes` DDL but
   `ensureAdminSystemTables()` does not. These two sources of truth diverged, making the
   system fragile across different deployment paths.

---

## Correctness Properties

Property 1: Bug Condition — Access Code Persisted to Database

_For any_ code generation attempt where `isBugCondition` returns true (i.e., the IT panel
calls the backend API and the `admin_codes` table exists), the fixed `_generate_access_code()`
function SHALL call `POST /api/admin/team/generate-code`, receive a plaintext `accessCode` and
`assignedEmployeeId` in the response, update both `it_last_access_code_var` and
`it_last_employee_id_var`, and the backend SHALL have persisted the code hash in `admin_codes`
such that a subsequent registration attempt with that code succeeds.

**Validates: Requirements 2.1, 2.2, 2.4**

Property 2: Preservation — Invalid/Used/Expired Codes Still Rejected

_For any_ registration attempt where `isBugCondition` does NOT hold (i.e., the code was
properly generated and stored), the fixed registration endpoint SHALL produce the same result
as the original endpoint: used codes are rejected, revoked codes are rejected, expired codes
are rejected, employee ID mismatches are rejected, and department mismatches are rejected —
preserving all existing validation behavior.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

---

## Fix Implementation

### Changes Required

**File 1: `server.cjs`**

**Function**: `ensureAdminSystemTables()`

**Specific Changes**:
1. **Add `admin_codes` table creation**: Append a `CREATE TABLE IF NOT EXISTS admin_codes (...)`
   statement to `ensureAdminSystemTables()` matching the schema already defined in `schema.sql`.
   Include all columns: `id`, `admin_role`, `code_department`, `access_code_hash`,
   `assigned_employee_id`, `created_by`, `created_at`, `expires_at`, `used_at`, `used_by`,
   `revoked_at`, `revoked_by`.
2. **Add indexes**: After the table creation, add `CREATE INDEX IF NOT EXISTS
   idx_admin_codes_hash ON admin_codes (access_code_hash)` and
   `CREATE INDEX IF NOT EXISTS idx_admin_codes_active ON admin_codes (expires_at)
   WHERE used_at IS NULL AND revoked_at IS NULL` — matching `schema.sql`.

---

**File 2: `schema.sql`**

**Specific Changes**:
1. **Verify `admin_codes` DDL is present and correct**: `schema.sql` already contains the
   `admin_codes` table definition. Confirm it matches the migration added to
   `ensureAdminSystemTables()` exactly (same columns, constraints, indexes). No structural
   change needed if already in sync — this is a verification step.

---

**File 3: `admin_system/admin_app.py`**

**Function**: `_generate_access_code()`

**Specific Changes**:
1. **Call backend API**: Replace any local random-number generation with a call to
   `self.api.generate_admin_code(admin_role=..., department=dept, expires_hours=168,
   generate_employee_id=True)`.
2. **Update access code display**: Set `self.it_last_access_code_var` to the `accessCode`
   field from the API response.
3. **Update employee ID display**: Set `self.it_last_employee_id_var` to the
   `assignedEmployeeId` field from the API response (or a fallback message if absent).
4. **Handle errors**: Wrap the API call in try/except; on failure show an error dialog and
   leave both display vars unchanged.
5. **Guard: require login**: The IT panel can be opened without being logged in to the main
   admin session. The `generate_admin_code` call requires a valid bearer token. If
   `self.api.token` is None, show a warning and abort before calling the API.

---

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that
demonstrate the bug on unfixed code, then verify the fix works correctly and preserves
existing behavior.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix.
Confirm or refute the root cause analysis. If we refute, we will need to re-hypothesize.

**Test Plan**: Write tests that mock the database and the `ApiClient`, simulate the IT panel
code generation flow, and assert that the backend API is called and both display variables are
updated. Run these tests on the UNFIXED code to observe failures.

**Test Cases**:
1. **API not called (client-side generation)**: Simulate clicking "Generate Access Code" on
   unfixed code; assert that `generate_admin_code` was NOT called — confirming the bug.
   (will demonstrate the bug on unfixed code)
2. **Employee ID var not updated**: After simulating code generation on unfixed code, assert
   that `it_last_employee_id_var` still holds its initial value.
   (will demonstrate the bug on unfixed code)
3. **Table missing causes registration failure**: Simulate a registration attempt against a
   database where `admin_codes` does not exist; assert the error is a DB error, not a
   validation error. (will demonstrate the bug on unfixed code)
4. **Edge case — no token**: Simulate clicking "Generate Access Code" when `api.token` is
   None; assert an appropriate error is shown and no API call is attempted.

**Expected Counterexamples**:
- `generate_admin_code` is never invoked during code generation
- `it_last_employee_id_var` remains "No employee ID generated yet." after generation
- Possible causes: local random generation bypasses API, missing variable update

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed function
produces the expected behavior.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := _generate_access_code_fixed(X)
  ASSERT generate_admin_code API was called with correct department
  ASSERT it_last_access_code_var = result.accessCode
  ASSERT it_last_employee_id_var = result.assignedEmployeeId
  ASSERT admin_codes table contains hash of result.accessCode
  ASSERT registration with result.accessCode succeeds
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed
registration endpoint produces the same result as the original.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT registerAdmin_original(X) = registerAdmin_fixed(X)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that rejection behavior is unchanged for all non-buggy inputs

**Test Plan**: Observe rejection behavior on UNFIXED code for used/expired/revoked codes and
mismatched fields, then write property-based tests capturing that behavior.

**Test Cases**:
1. **Used code preservation**: Generate a code, mark it used, attempt registration — assert
   rejection with "Invalid or expired access code" both before and after fix.
2. **Expired code preservation**: Generate a code with `expires_at` in the past, attempt
   registration — assert rejection both before and after fix.
3. **Revoked code preservation**: Generate a code, revoke it, attempt registration — assert
   rejection both before and after fix.
4. **Employee ID mismatch preservation**: Attempt registration with a valid code but wrong
   employee ID — assert rejection with employee ID mismatch error both before and after fix.
5. **Department mismatch preservation**: Attempt registration with a valid code but wrong
   department — assert rejection with department mismatch error both before and after fix.
6. **Invite flow unaffected**: Attempt registration via `admin_invites` flow — assert behavior
   is identical before and after fix.

### Unit Tests

- Test `ensureAdminSystemTables()` creates `admin_codes` table when it does not exist
- Test `ensureAdminSystemTables()` is idempotent (safe to run multiple times)
- Test `_generate_access_code()` calls `generate_admin_code` with the selected department
- Test `_generate_access_code()` updates both `it_last_access_code_var` and
  `it_last_employee_id_var` on success
- Test `_generate_access_code()` shows error dialog and leaves vars unchanged on API failure
- Test `_generate_access_code()` shows warning and aborts when `api.token` is None

### Property-Based Tests

- Generate random valid `(accessCode, employeeId, department)` tuples and verify that after
  the fix, registration succeeds for all of them (fix checking)
- Generate random invalid inputs (used codes, expired codes, revoked codes, mismatched IDs)
  and verify rejection behavior is identical before and after the fix (preservation checking)
- Generate random department strings and verify `_generate_access_code()` always passes the
  selected department to the API call

### Integration Tests

- Full flow: IT admin generates code via desktop app → employee registers via registration
  form → registration succeeds and user has correct role/department/employee ID
- Verify `admin_codes` row is marked `used_at = NOW()` after successful registration
- Verify the same code cannot be used a second time after successful registration
- Verify the invite-code flow (`admin_invites`) is completely unaffected by the changes
