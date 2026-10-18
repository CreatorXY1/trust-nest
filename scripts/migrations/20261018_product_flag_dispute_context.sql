BEGIN;

CREATE TABLE IF NOT EXISTS product_moderation_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  dispute_id UUID REFERENCES disputes(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'OTHER',
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

ALTER TABLE product_moderation_flags
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'OTHER',
  ADD COLUMN IF NOT EXISTS dispute_id UUID REFERENCES disputes(id) ON DELETE SET NULL;

ALTER TABLE product_moderation_flags
  DROP CONSTRAINT IF EXISTS product_moderation_flags_category_check;
ALTER TABLE product_moderation_flags
  ADD CONSTRAINT product_moderation_flags_category_check CHECK (
    category IN (
      'LISTING_DELIVERED_MISMATCH',
      'DESCRIPTION_INACCURATE',
      'IMAGE_MISMATCH',
      'SPECIFICATION_MISMATCH',
      'REPEATED_BUYER_DISPUTES',
      'OTHER'
    )
  );

CREATE INDEX IF NOT EXISTS idx_product_moderation_flags_dispute
  ON product_moderation_flags (dispute_id, created_at DESC)
  WHERE dispute_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_product_moderation_flags_open
  ON product_moderation_flags (product_id, created_at DESC)
  WHERE status = 'OPEN';

COMMIT;
