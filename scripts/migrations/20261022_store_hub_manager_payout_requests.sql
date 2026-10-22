-- Store Hub manager-controlled business payout requests.
-- A request reserves a snapshot of released business revenue. Finance/Admin
-- remains the only actor that can approve and mark a request paid.

CREATE TABLE IF NOT EXISTS store_hub_payout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  destination_id UUID NOT NULL REFERENCES store_hub_payout_destinations(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  eligible_balance_snapshot NUMERIC(14,2) NOT NULL CHECK (eligible_balance_snapshot >= 0),
  reserved_amount NUMERIC(14,2) NOT NULL CHECK (reserved_amount > 0),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','PROCESSING','PAID','FAILED','CANCELLED')),
  manager_note TEXT CHECK (manager_note IS NULL OR char_length(manager_note) <= 500),
  review_reason TEXT CHECK (review_reason IS NULL OR char_length(review_reason) <= 500),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  executed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ,
  execution_note TEXT CHECK (execution_note IS NULL OR char_length(execution_note) <= 500),
  external_reference TEXT CHECK (external_reference IS NULL OR char_length(external_reference) BETWEEN 1 AND 160),
  idempotency_key TEXT NOT NULL CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, idempotency_key),
  CHECK (reserved_amount = amount),
  CHECK ((reviewed_by IS NULL AND reviewed_at IS NULL) OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK ((executed_by IS NULL AND executed_at IS NULL) OR (executed_by IS NOT NULL AND executed_at IS NOT NULL))
);

ALTER TABLE store_hub_payout_requests
  ADD COLUMN IF NOT EXISTS execution_note TEXT
    CHECK (execution_note IS NULL OR char_length(execution_note) <= 500);

CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_business_status
  ON store_hub_payout_requests (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_destination
  ON store_hub_payout_requests (destination_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_active_business_payout_request
  ON store_hub_payout_requests (business_id)
  WHERE status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','PROCESSING');

ALTER TABLE store_hub_payout_events DROP CONSTRAINT IF EXISTS store_hub_payout_events_event_type_check;
ALTER TABLE store_hub_payout_events ADD CONSTRAINT store_hub_payout_events_event_type_check
  CHECK (event_type IN (
    'CHANGE_REQUESTED','CHANGE_REQUEST_REVIEWED','DESTINATION_SUBMITTED',
    'DESTINATION_VERIFIED','DESTINATION_REJECTED','DESTINATION_SUPERSEDED',
    'PAYOUT_REQUEST_SUBMITTED','PAYOUT_REQUEST_REVIEWED','PAYOUT_REQUEST_PROCESSING',
    'PAYOUT_REQUEST_PAID','PAYOUT_REQUEST_FAILED','PAYOUT_REQUEST_CANCELLED'
  ));

DROP TRIGGER IF EXISTS trg_store_hub_payout_requests_updated_at ON store_hub_payout_requests;
CREATE TRIGGER trg_store_hub_payout_requests_updated_at
BEFORE UPDATE ON store_hub_payout_requests
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
