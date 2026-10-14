-- Store Hub: Manager-owned catalog product data is authoritative for listings.

ALTER TABLE store_hub_product_catalog
  ADD COLUMN IF NOT EXISTS images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  ADD COLUMN IF NOT EXISTS specifications JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS stock_quantity INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS original_price NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS discount_percent INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS final_price NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS escrow_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 2.50;

ALTER TABLE store_hub_product_catalog
  DROP CONSTRAINT IF EXISTS store_hub_product_catalog_stock_quantity_check,
  DROP CONSTRAINT IF EXISTS store_hub_product_catalog_original_price_check,
  DROP CONSTRAINT IF EXISTS store_hub_product_catalog_discount_percent_check,
  DROP CONSTRAINT IF EXISTS store_hub_product_catalog_final_price_check,
  DROP CONSTRAINT IF EXISTS store_hub_product_catalog_escrow_fee_percent_check;

ALTER TABLE store_hub_product_catalog
  ADD CONSTRAINT store_hub_product_catalog_stock_quantity_check CHECK (stock_quantity >= 0),
  ADD CONSTRAINT store_hub_product_catalog_original_price_check CHECK (original_price IS NULL OR original_price >= 0),
  ADD CONSTRAINT store_hub_product_catalog_discount_percent_check CHECK (discount_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT store_hub_product_catalog_final_price_check CHECK (final_price IS NULL OR final_price >= 0),
  ADD CONSTRAINT store_hub_product_catalog_escrow_fee_percent_check CHECK (escrow_fee_percent >= 0);

CREATE INDEX IF NOT EXISTS idx_store_hub_product_catalog_category_active
  ON store_hub_product_catalog (business_id, status, LOWER(category), LOWER(name));

-- Existing Store Hub listing rows are synchronized from their catalog entry.
UPDATE products p
   SET name = cp.name,
       description = cp.description,
       category = cp.category,
       price = COALESCE(cp.final_price, p.price),
       original_price = cp.original_price,
       seller_price = COALESCE(cp.final_price, p.seller_price),
       seller_original_price = cp.original_price,
       discount = cp.discount_percent,
       stock = cp.stock_quantity,
       images = cp.images,
       specs = cp.specifications,
       variants = cp.variants,
       escrow_fee = cp.escrow_fee_percent
  FROM store_hub_product_catalog cp
 WHERE p.catalog_product_id = cp.id
   AND p.business_id = cp.business_id
   AND p.product_origin = 'STORE_HUB_BUSINESS';
