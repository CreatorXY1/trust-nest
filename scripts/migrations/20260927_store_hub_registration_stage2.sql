BEGIN;

CREATE TABLE IF NOT EXISTS store_hub_business_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE RESTRICT,
  registrant_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  review_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registrant_id, idempotency_key),
  CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
    OR (status = 'PENDING' AND reviewed_at IS NULL AND reviewed_by IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_store_hub_business_registrations_status
  ON store_hub_business_registrations (status, created_at);

DROP TRIGGER IF EXISTS trg_store_hub_business_registrations_updated_at ON store_hub_business_registrations;
CREATE TRIGGER trg_store_hub_business_registrations_updated_at
BEFORE UPDATE ON store_hub_business_registrations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
