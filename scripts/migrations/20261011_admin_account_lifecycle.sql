BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS account_status_reason TEXT,
  ADD COLUMN IF NOT EXISTS account_status_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS account_status_changed_by UUID REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_account_status_check'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_account_status_check
      CHECK (account_status IN ('ACTIVE','SUSPENDED'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_account_status ON users (account_status, role);

CREATE TABLE IF NOT EXISTS admin_user_account_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  previous_status TEXT NOT NULL CHECK (previous_status IN ('ACTIVE','SUSPENDED')),
  new_status TEXT NOT NULL CHECK (new_status IN ('ACTIVE','SUSPENDED')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (previous_status <> new_status)
);

CREATE INDEX IF NOT EXISTS idx_admin_user_account_status_events_target
  ON admin_user_account_status_events (target_user_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_admin_user_account_status_event_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Admin user account status events are append-only.' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_admin_user_account_status_events_append_only ON admin_user_account_status_events;
CREATE TRIGGER trg_admin_user_account_status_events_append_only
BEFORE UPDATE OR DELETE ON admin_user_account_status_events
FOR EACH ROW EXECUTE FUNCTION prevent_admin_user_account_status_event_mutation();

COMMIT;
