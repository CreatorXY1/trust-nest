# Bugfix Requirements Document

## Introduction

Admin registration via access code fails with "Invalid or expired access code" even when the code is valid, unused, and not expired. The root cause is a combination of three issues:

1. The `admin_codes` table was missing from `schema.sql`, so the backend's `ensureAdminSystemTables()` migration creates it at runtime — but if the production database was initialized from `schema.sql` directly (without running the server first), the table never exists and all INSERT/SELECT operations against it silently fail or throw errors.
2. The IT Department panel in `admin_app.py` previously generated codes locally (client-side only) without calling the backend API, meaning codes were never persisted to the database.
3. The `admin_app.py` IT panel only updated the access code display variable but not the employee ID variable, so IT staff could not see or share the assigned employee ID.

The combined effect: codes are never stored in the database, so every registration attempt returns "Invalid or expired access code."

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN an IT admin generates an access code via the IT Department panel THEN the system fails to persist the code in the `admin_codes` database table (because the table may not exist in the production database if it was initialized from `schema.sql` without running the server migration)

1.2 WHEN the `admin_codes` table does not exist in the database THEN the system throws a database error on INSERT and the code generation silently fails or returns an error to the IT admin

1.3 WHEN an employee enters a valid, unused, non-expired access code in the registration form THEN the system returns "Invalid or expired access code" because the code was never stored in the database

1.4 WHEN an IT admin generates an access code via the IT Department panel THEN the system only updates the access code display field but does not update the employee ID display field, leaving IT staff unable to see the assigned employee ID

### Expected Behavior (Correct)

2.1 WHEN an IT admin generates an access code via the IT Department panel THEN the system SHALL call the backend `/api/admin/team/generate-code` endpoint and persist the code hash in the `admin_codes` table

2.2 WHEN the `admin_codes` table does not exist in the database THEN the system SHALL create it via the `ensureAdminSystemTables()` migration that runs on server startup, ensuring the table always exists before any code generation or registration attempt

2.3 WHEN an employee enters a valid, unused, non-expired access code in the registration form THEN the system SHALL find the code in the `admin_codes` table and allow registration to proceed

2.4 WHEN an IT admin generates an access code via the IT Department panel THEN the system SHALL update both the access code display field AND the employee ID display field so IT staff can share both values with the new employee

### Unchanged Behavior (Regression Prevention)

3.1 WHEN an employee enters an access code that has already been used (`used_at IS NOT NULL`) THEN the system SHALL CONTINUE TO reject the registration with "Invalid or expired access code"

3.2 WHEN an employee enters an access code that has been revoked (`revoked_at IS NOT NULL`) THEN the system SHALL CONTINUE TO reject the registration with "Invalid or expired access code"

3.3 WHEN an employee enters an access code that has expired (`expires_at <= NOW()`) THEN the system SHALL CONTINUE TO reject the registration with "Invalid or expired access code"

3.4 WHEN an employee provides an employee ID that does not match the one assigned to the access code THEN the system SHALL CONTINUE TO reject the registration with "Employee ID does not match the one assigned to this access code"

3.5 WHEN an employee selects a department that does not match the department assigned to the access code THEN the system SHALL CONTINUE TO reject the registration with a department mismatch error

3.6 WHEN an employee successfully registers using a valid access code THEN the system SHALL CONTINUE TO mark the code as used (`used_at = NOW()`, `used_by = userId`) so it cannot be reused

3.7 WHEN an admin registers via the invite-code flow (email-based `admin_invites`) THEN the system SHALL CONTINUE TO validate and consume the invite code as before, unaffected by changes to the `admin_codes` flow

---

## Bug Condition Pseudocode

**Bug Condition Function** — identifies inputs that trigger the bug:

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type RegistrationAttempt
  OUTPUT: boolean

  // The bug is triggered when a code was generated but never stored in the DB
  RETURN admin_codes table does not exist in the database
      OR X.accessCode was generated locally (not via backend API)
END FUNCTION
```

**Property: Fix Checking**

```pascal
FOR ALL X WHERE isBugCondition(X) DO
  // After fix: code generation always calls backend API and table always exists
  result ← registerAdmin'(X)
  ASSERT result ≠ "Invalid or expired access code"
  ASSERT admin_codes table exists in database
  ASSERT X.accessCode hash exists in admin_codes WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
END FOR
```

**Property: Preservation Checking**

```pascal
FOR ALL X WHERE NOT isBugCondition(X) DO
  // Non-buggy inputs: invalid/used/expired codes still rejected, valid codes still accepted
  ASSERT registerAdmin(X) = registerAdmin'(X)
END FOR
```
