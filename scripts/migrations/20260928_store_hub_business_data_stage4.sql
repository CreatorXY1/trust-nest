-- Stage 4: persist business ownership and auditable payout lifecycle.
-- Existing products are deliberately UNRESOLVED. A missing business_id is
-- not evidence that a row belongs to the legacy seller model.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS product_origin TEXT NOT NULL DEFAULT 'UNRESOLVED';
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS business_id UUID;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_business_id_fkey
    FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_origin_check
    CHECK (product_origin IN ('LEGACY_SELLER','STORE_HUB_BUSINESS','UNRESOLVED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_origin_business_consistency_check
    CHECK (
      (product_origin = 'STORE_HUB_BUSINESS' AND business_id IS NOT NULL)
      OR (product_origin IN ('LEGACY_SELLER','UNRESOLVED') AND business_id IS NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_business_origin
  ON products (business_id, product_origin, archived_at, purged_at);

CREATE OR REPLACE FUNCTION prevent_product_business_identity_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.product_origin IS DISTINCT FROM OLD.product_origin
     OR NEW.business_id IS DISTINCT FROM OLD.business_id THEN
    RAISE EXCEPTION 'Product business identity is immutable.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_business_identity_immutable ON products;
CREATE TRIGGER trg_products_business_identity_immutable
BEFORE UPDATE OF product_origin, business_id ON products
FOR EACH ROW EXECUTE FUNCTION prevent_product_business_identity_change();

CREATE TABLE IF NOT EXISTS store_hub_payout_destinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL CHECK (version > 0),
  method TEXT NOT NULL CHECK (method = 'BANK_ACCOUNT'),
  account_holder_name TEXT NOT NULL CHECK (char_length(account_holder_name) BETWEEN 2 AND 120),
  provider TEXT NOT NULL CHECK (char_length(provider) BETWEEN 2 AND 100),
  account_identifier_encrypted TEXT NOT NULL,
  account_identifier_last4 TEXT NOT NULL CHECK (char_length(account_identifier_last4) = 4),
  currency TEXT NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','VERIFIED','REJECTED','SUPERSEDED')),
  verification_reason TEXT,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, version)
);
ALTER TABLE store_hub_payout_destinations ALTER COLUMN request_id SET NOT NULL;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_check;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_check1;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destination_current_status_check;
ALTER TABLE store_hub_payout_destinations DROP CONSTRAINT IF EXISTS store_hub_payout_destination_review_fields_check;
ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_current_status_check
  CHECK ((status = 'VERIFIED') = is_current);
ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_review_fields_check
  CHECK ((verified_by IS NULL AND verified_at IS NULL) OR (verified_by IS NOT NULL AND verified_at IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_payout_destination_request
  ON store_hub_payout_destinations (request_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_current_payout_destination
  ON store_hub_payout_destinations (business_id) WHERE is_current = TRUE;
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_history
  ON store_hub_payout_destinations (business_id, version DESC);

CREATE TABLE IF NOT EXISTS store_hub_payout_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','APPROVED','DECLINED','COMPLETED')),
  reviewed_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  review_reason TEXT,
  reviewed_at TIMESTAMPTZ,
  completed_destination_id UUID REFERENCES store_hub_payout_destinations(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_requests_check;
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_request_review_fields_check;
ALTER TABLE store_hub_payout_change_requests DROP CONSTRAINT IF EXISTS store_hub_payout_change_request_completion_check;
ALTER TABLE store_hub_payout_change_requests ADD CONSTRAINT store_hub_payout_change_request_review_fields_check
  CHECK ((status = 'OPEN' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (status IN ('APPROVED','DECLINED','COMPLETED') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));
ALTER TABLE store_hub_payout_change_requests ADD CONSTRAINT store_hub_payout_change_request_completion_check
  CHECK ((status = 'COMPLETED') = (completed_destination_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_one_open_payout_change_request
  ON store_hub_payout_change_requests (business_id) WHERE status IN ('OPEN','APPROVED');
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_requests_business
  ON store_hub_payout_change_requests (business_id, status, created_at DESC);

DO $$ BEGIN
  ALTER TABLE store_hub_payout_destinations ADD CONSTRAINT store_hub_payout_destination_request_fkey
    FOREIGN KEY (request_id) REFERENCES store_hub_payout_change_requests(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS store_hub_payout_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'CHANGE_REQUESTED','CHANGE_REQUEST_REVIEWED','DESTINATION_SUBMITTED',
    'DESTINATION_VERIFIED','DESTINATION_REJECTED','DESTINATION_SUPERSEDED'
  )),
  target_id UUID NOT NULL,
  reason TEXT,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_hub_payout_events_business
  ON store_hub_payout_events (business_id, created_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_payout_destinations_updated_at ON store_hub_payout_destinations;
CREATE TRIGGER trg_store_hub_payout_destinations_updated_at
BEFORE UPDATE ON store_hub_payout_destinations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_store_hub_payout_requests_updated_at ON store_hub_payout_change_requests;
CREATE TRIGGER trg_store_hub_payout_requests_updated_at
BEFORE UPDATE ON store_hub_payout_change_requests
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_store_hub_payout_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Store Hub payout events are append-only.' USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_store_hub_payout_events_immutable ON store_hub_payout_events;
CREATE TRIGGER trg_store_hub_payout_events_immutable
BEFORE UPDATE OR DELETE ON store_hub_payout_events
FOR EACH ROW EXECUTE FUNCTION prevent_store_hub_payout_event_mutation();
