BEGIN;

CREATE TABLE IF NOT EXISTS escrow_review_timers (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  remaining_seconds INTEGER NOT NULL CHECK (remaining_seconds >= 0),
  running_since TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT escrow_review_timer_one_state CHECK (
    (completed_at IS NOT NULL AND running_since IS NULL AND paused_at IS NULL)
    OR (completed_at IS NULL AND running_since IS NOT NULL AND paused_at IS NULL)
    OR (completed_at IS NULL AND running_since IS NULL AND paused_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_escrow_review_timers_running
  ON escrow_review_timers (running_since)
  WHERE completed_at IS NULL AND paused_at IS NULL;

COMMIT;
