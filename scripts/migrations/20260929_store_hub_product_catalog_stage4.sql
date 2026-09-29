-- Stage 4: Business-controlled product identity and Store Hub listing links.
-- Historical products are not inferred into catalog entries. Existing
-- Store Hub listings without a catalog link remain unavailable to checkout.

CREATE TABLE IF NOT EXISTS store_hub_product_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  sku TEXT NOT NULL CHECK (char_length(btrim(sku)) BETWEEN 1 AND 64),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  description TEXT,
  category TEXT NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 100),
  barcode TEXT CHECK (barcode IS NULL OR char_length(btrim(barcode)) BETWEEN 1 AND 128),
  gtin TEXT CHECK (gtin IS NULL OR gtin ~ '^[0-9]{8}([0-9]{4,6})?$'),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, business_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_sku
  ON store_hub_product_catalog (business_id, LOWER(BTRIM(sku)));
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_barcode
  ON store_hub_product_catalog (business_id, BTRIM(barcode)) WHERE barcode IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_product_catalog_business_gtin
  ON store_hub_product_catalog (business_id, gtin) WHERE gtin IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_store_hub_product_catalog_active
  ON store_hub_product_catalog (business_id, status, LOWER(name));

DROP TRIGGER IF EXISTS trg_store_hub_product_catalog_updated_at ON store_hub_product_catalog;
CREATE TRIGGER trg_store_hub_product_catalog_updated_at
BEFORE UPDATE ON store_hub_product_catalog
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS catalog_product_id UUID;

DO $$ BEGIN
  ALTER TABLE products ADD CONSTRAINT products_catalog_business_fkey
    FOREIGN KEY (catalog_product_id, business_id)
    REFERENCES store_hub_product_catalog(id, business_id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_catalog_product
  ON products (catalog_product_id) WHERE catalog_product_id IS NOT NULL;

CREATE OR REPLACE FUNCTION enforce_store_hub_catalog_listing()
RETURNS TRIGGER AS $$
DECLARE
  catalog_status TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.product_origin = 'STORE_HUB_BUSINESS' THEN
    IF NEW.catalog_product_id IS NULL THEN
      RAISE EXCEPTION 'Store Hub listings require a Business catalog product.' USING ERRCODE = '23514';
    END IF;
    SELECT status INTO catalog_status
      FROM store_hub_product_catalog
     WHERE id = NEW.catalog_product_id AND business_id = NEW.business_id;
    IF catalog_status IS DISTINCT FROM 'ACTIVE' THEN
      RAISE EXCEPTION 'Store Hub listing requires an active Business catalog product.' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.product_origin = 'STORE_HUB_BUSINESS'
        AND NEW.catalog_product_id IS DISTINCT FROM OLD.catalog_product_id THEN
    RAISE EXCEPTION 'Store Hub listing catalog identity is immutable.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_store_hub_catalog_listing_guard ON products;
CREATE TRIGGER trg_store_hub_catalog_listing_guard
BEFORE INSERT OR UPDATE OF catalog_product_id ON products
FOR EACH ROW EXECUTE FUNCTION enforce_store_hub_catalog_listing();
