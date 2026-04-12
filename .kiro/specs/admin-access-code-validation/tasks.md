# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Access Code Never Persisted to Database
  - **CRITICAL**: This test MUST FAIL on unfixed code — failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior — it will validate the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Scope the property to the two concrete failing cases:
    1. `_generate_access_code()` is called → assert `generate_admin_code` API was called (will FAIL on unfixed code that generates locally)
    2. `it_last_employee_id_var` is updated after code generation (will FAIL if only access code var is set)
  - Test file: `src/test/properties/adminAccessCodeValidation.test.js`
  - Mock `ApiClient.generate_admin_code` and assert it is called with the selected department
  - Assert `it_last_access_code_var` is set to the returned `accessCode`
  - Assert `it_last_employee_id_var` is set to the returned `assignedEmployeeId`
  - Assert that a registration attempt with the returned code does NOT return "Invalid or expired access code"
  - Run test on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS (this is correct — it proves the bug exists)
  - Document counterexamples found (e.g., "`generate_admin_code` never called", "`it_last_employee_id_var` still shows 'No employee ID generated yet.'")
  - Mark task complete when test is written, run, and failure is documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Invalid/Used/Expired/Revoked Codes Still Rejected
  - **IMPORTANT**: Follow observation-first methodology
  - Observe behavior on UNFIXED code for non-buggy inputs (cases where `isBugCondition` returns false — i.e., codes that were properly stored)
  - Test file: `src/test/properties/adminAccessCodeValidation.test.js` (same file, additional describe block)
  - **Observation steps**:
    - Observe: registration with a used code (`used_at IS NOT NULL`) returns "Invalid or expired access code"
    - Observe: registration with a revoked code (`revoked_at IS NOT NULL`) returns "Invalid or expired access code"
    - Observe: registration with an expired code (`expires_at <= NOW()`) returns "Invalid or expired access code"
    - Observe: registration with a mismatched employee ID returns "Employee ID does not match the one assigned to this access code"
    - Observe: registration with a mismatched department returns a department mismatch error
    - Observe: invite-code flow (`admin_invites`) is unaffected by any changes to `admin_codes`
  - Write property-based tests using `fast-check` that generate random invalid inputs across each rejection category and assert the same rejection message is returned
  - Verify tests PASS on UNFIXED code (confirms baseline rejection behavior to preserve)
  - **EXPECTED OUTCOME**: Tests PASS (this confirms baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 3. Fix admin access code validation — three-way root cause

  - [x] 3.1 Add `admin_codes` table creation to `ensureAdminSystemTables()` in `server.cjs`
    - Locate `ensureAdminSystemTables()` at line ~911 in `server.cjs`
    - Append `CREATE TABLE IF NOT EXISTS admin_codes (...)` matching the DDL already in `schema.sql` exactly:
      - Columns: `id`, `admin_role` (with CHECK constraint), `code_department` (with CHECK constraint, DEFAULT `'TECHNOLOGY_AND_DEVELOPMENT'`), `access_code_hash`, `assigned_employee_id`, `created_by` (FK → users), `created_at`, `expires_at`, `used_at`, `used_by` (FK → users), `revoked_at`, `revoked_by` (FK → users)
    - Append `CREATE INDEX IF NOT EXISTS idx_admin_codes_hash ON admin_codes (access_code_hash)`
    - Append `CREATE INDEX IF NOT EXISTS idx_admin_codes_active ON admin_codes (expires_at) WHERE used_at IS NULL AND revoked_at IS NULL`
    - The function must remain idempotent — all statements use `IF NOT EXISTS`
    - _Bug_Condition: `admin_codes` table does not exist in the database (isBugCondition returns true when table is absent)_
    - _Expected_Behavior: after server startup, `admin_codes` table always exists regardless of DB initialization order_
    - _Preservation: `admin_invites` creation and all existing migration statements in `ensureAdminSystemTables()` are unchanged_
    - _Requirements: 2.2_

  - [x] 3.2 Fix `_generate_access_code()` in `admin_system/admin_app.py` — replace local generation with backend API call
    - Verify the current implementation calls `self.api.generate_admin_code(...)` (the fix may already be partially applied)
    - Ensure the call passes `admin_role="ACCESS_CONTROL_ADMIN"`, `department=dept`, `expires_hours=168`, `generate_employee_id=True`
    - Ensure `self.it_last_access_code_var.set(access_code)` is called with the `accessCode` field from the API response
    - Ensure `self.it_last_employee_id_var.set(employee_id)` is called with the `assignedEmployeeId` field from the API response
    - Add token guard: if `self.api.token` is `None`, show a warning dialog ("Please sign in to the admin system before generating access codes.") and return without calling the API
    - Wrap the API call in try/except: on failure, show an error dialog and leave both display vars unchanged
    - _Bug_Condition: `X.accessCode` was generated locally without calling `POST /api/admin/team/generate-code` (isBugCondition returns true)_
    - _Expected_Behavior: `generate_admin_code` is called → `it_last_access_code_var` = `accessCode`, `it_last_employee_id_var` = `assignedEmployeeId`, code hash persisted in `admin_codes`_
    - _Preservation: all other IT panel operations (`_generate_employee_id`, `_it_copy_to_clipboard`, invite flow) are unchanged_
    - _Requirements: 2.1, 2.4_

  - [x] 3.3 Sync `schema.sql` — verify `admin_codes` DDL matches the migration
    - Open `schema.sql` and locate the `admin_codes` table definition
    - Compare every column, constraint, and index against what was added to `ensureAdminSystemTables()` in task 3.1
    - If any column, constraint, or index differs, update `schema.sql` to match the migration exactly
    - Confirm both `idx_admin_codes_hash` and `idx_admin_codes_active` indexes are present in `schema.sql`
    - No structural change is needed if already in sync — this is a verification and alignment step
    - _Bug_Condition: `schema.sql` and `ensureAdminSystemTables()` diverged, creating initialization-order dependency_
    - _Expected_Behavior: `schema.sql` and the runtime migration are identical for `admin_codes`, making deployment order irrelevant_
    - _Preservation: all other tables in `schema.sql` are unchanged_
    - _Requirements: 2.2_

  - [x] 3.4 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Access Code Persisted to Database
    - **IMPORTANT**: Re-run the SAME test from task 1 — do NOT write a new test
    - The test from task 1 encodes the expected behavior
    - When this test passes, it confirms the expected behavior is satisfied:
      - `generate_admin_code` API is called with the correct department
      - `it_last_access_code_var` is set to the returned `accessCode`
      - `it_last_employee_id_var` is set to the returned `assignedEmployeeId`
      - A registration attempt with the returned code does NOT return "Invalid or expired access code"
    - Run bug condition exploration test from task 1
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - _Requirements: 2.1, 2.2, 2.4_

  - [x] 3.5 Verify preservation tests still pass
    - **Property 2: Preservation** - Invalid/Used/Expired/Revoked Codes Still Rejected
    - **IMPORTANT**: Re-run the SAME tests from task 2 — do NOT write new tests
    - Run preservation property tests from task 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Confirm all rejection paths (used, revoked, expired, employee ID mismatch, department mismatch, invite flow) still behave identically after the fix
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 4. Checkpoint — Ensure all tests pass
  - Run the full test suite: `npm run test -- --run` (or `npx vitest --run`)
  - Confirm `adminAccessCodeValidation.test.js` passes all property tests (Property 1 and Property 2)
  - Confirm no regressions in other test files
  - Ensure all tests pass; ask the user if questions arise
