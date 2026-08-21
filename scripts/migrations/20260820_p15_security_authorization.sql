-- P1.5 security and dispute schema reconciliation.
-- Run against the isolated/local target before exercising the affected flows.
BEGIN;

CREATE TABLE IF NOT EXISTS order_handover_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_handover_tokens_active
  ON order_handover_tokens (order_id, buyer_id, expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolution_note TEXT;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id) ON DELETE SET NULL;

COMMIT;
