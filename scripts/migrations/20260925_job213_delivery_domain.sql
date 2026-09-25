-- Job 2.13 additive Order State Service version foundation.
-- Existing migration 20260925_job212_delivery_foundation.sql is immutable.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'orders_version_positive'
       AND conrelid = 'orders'::regclass
  ) THEN
    ALTER TABLE orders
      ADD CONSTRAINT orders_version_positive CHECK (version > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_delivery_capabilities_business_status
  ON delivery_capabilities (business_id, status, updated_at DESC);

DO $$
DECLARE gate_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO gate_count FROM delivery_runtime_gates
   WHERE gate_id IN (
     'CAPABILITY_MANAGEMENT', 'DELIVERY_COMPLETION', 'MULTI_SELLER_DELIVERY',
     'EXTERNAL_PROVIDER_AUTHENTICATION', 'EVIDENCE_RETENTION'
   ) AND state = 'CLOSED';
  IF gate_count <> 5 THEN
    RAISE EXCEPTION 'Job 2.13 refuses to proceed unless all five canonical runtime gates are CLOSED';
  END IF;
END $$;
