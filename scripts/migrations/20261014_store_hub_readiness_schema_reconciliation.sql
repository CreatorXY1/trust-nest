-- Reconcile legacy-compatible Seller and Delivery readiness prerequisites
-- with the canonical schema. Apply through the normal release migration flow.
-- The constraints are validated before commit; invalid legacy rows abort the
-- transaction and leave the database unchanged.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'products'
      AND c.conname = 'products_seller_price_check'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_seller_price_check
      CHECK (seller_price IS NULL OR seller_price >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'products'
      AND c.conname = 'products_seller_original_price_check'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_seller_original_price_check
      CHECK (seller_original_price IS NULL OR seller_original_price >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'messages'
      AND c.conname = 'messages_check'
  ) THEN
    ALTER TABLE messages
      ADD CONSTRAINT messages_check
      CHECK (length(trim(content)) > 0 OR attachment_url IS NOT NULL) NOT VALID;
  END IF;
END;
$$;

ALTER TABLE products VALIDATE CONSTRAINT products_seller_price_check;
ALTER TABLE products VALIDATE CONSTRAINT products_seller_original_price_check;
ALTER TABLE messages VALIDATE CONSTRAINT messages_check;

COMMIT;
