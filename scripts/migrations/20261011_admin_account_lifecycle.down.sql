BEGIN;
DROP TABLE IF EXISTS admin_user_account_status_events;
DROP FUNCTION IF EXISTS prevent_admin_user_account_status_event_mutation();
DROP INDEX IF EXISTS idx_users_account_status;
ALTER TABLE users
  DROP COLUMN IF EXISTS account_status_changed_by,
  DROP COLUMN IF EXISTS account_status_changed_at,
  DROP COLUMN IF EXISTS account_status_reason,
  DROP COLUMN IF EXISTS account_status;
COMMIT;
