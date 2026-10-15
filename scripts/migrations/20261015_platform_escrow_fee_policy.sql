BEGIN;

CREATE TABLE IF NOT EXISTS platform_escrow_fee_policy (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  fee_percent NUMERIC(5,2) NOT NULL CHECK (fee_percent BETWEEN 0 AND 100),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_escrow_fee_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  previous_fee_percent NUMERIC(5,2) NOT NULL,
  new_fee_percent NUMERIC(5,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_escrow_fee_audit_created
  ON platform_escrow_fee_audit (created_at DESC);
DROP TRIGGER IF EXISTS trg_platform_escrow_fee_audit_append_only ON platform_escrow_fee_audit;
CREATE TRIGGER trg_platform_escrow_fee_audit_append_only
BEFORE UPDATE OR DELETE ON platform_escrow_fee_audit
FOR EACH ROW EXECUTE FUNCTION reject_store_hub_audit_mutation();

INSERT INTO platform_escrow_fee_policy (id, fee_percent)
VALUES (1, 2.50)
ON CONFLICT (id) DO NOTHING;

UPDATE store_hub_product_catalog
   SET escrow_fee_percent = (SELECT fee_percent FROM platform_escrow_fee_policy WHERE id = 1);

UPDATE products p
   SET escrow_fee = policy.fee_percent
  FROM platform_escrow_fee_policy policy
 WHERE policy.id = 1
   AND p.product_origin = 'STORE_HUB_BUSINESS'
   AND p.catalog_product_id IS NOT NULL;

COMMIT;
