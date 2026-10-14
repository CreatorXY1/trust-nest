'use strict';

/**
 * UNAPPROVED Store Hub authoritative catalog data migration candidate.
 *
 * This candidate includes the already-applied 2026101403 readiness migration
 * so the release runner verifies its checksum/ledger before applying 2026101404.
 * It is separate from the frozen active manifest and requires fresh, candidate-
 * specific release evidence and approvals before hosted application.
 */

const base = require('./release-manifest-v3-readiness-candidate.cjs');

const tableExists = (name) => `SELECT EXISTS (
  SELECT 1 FROM pg_class rel
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${name}' AND rel.relkind IN ('r', 'p')
) AS ok`;
const columnExists = (table, column) => `SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
) AS ok`;
const constraintMatches = (table, name, fragments) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}'
    AND con.conname = '${name}' AND con.contype = 'c' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${fragments.map((part) => `'%${part.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;
const indexExists = (table, name) => `SELECT EXISTS (
  SELECT 1 FROM pg_index idx
  JOIN pg_class rel ON rel.oid = idx.indrelid
  JOIN pg_class ind ON ind.oid = idx.indexrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}' AND ind.relname = '${name}'
    AND idx.indisvalid AND idx.indisready
) AS ok`;

const order = base.ARTIFACTS.length + 1;
const check = (id, description, sql) => ({ id: `${order}:${id}`, description, sql });
const catalogColumns = [
  ['images', 'images column exists'],
  ['specifications', 'specifications column exists'],
  ['variants', 'variants column exists'],
  ['stock_quantity', 'stock_quantity column exists'],
  ['original_price', 'original_price column exists'],
  ['discount_percent', 'discount_percent column exists'],
  ['final_price', 'final_price column exists'],
  ['escrow_fee_percent', 'escrow_fee_percent column exists'],
];

const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order,
    file: '20261014_store_hub_catalog_authoritative_product_data.sql',
    version: 2026101404,
    checksum: 'd1dd11d9102379faad6b7e9dce65c06b496af9730f6c51c9661072c65b6468ba',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Store Hub authoritative catalog product data and listing synchronization',
    checks: [
      ...catalogColumns.map(([column, description]) => check(
        `catalog-${column}`,
        `store_hub_product_catalog.${description}`,
        columnExists('store_hub_product_catalog', column),
      )),
      check('stock-quantity-check', 'catalog stock quantity check is valid',
        constraintMatches('store_hub_product_catalog', 'store_hub_product_catalog_stock_quantity_check', ['stock_quantity >= 0'])),
      check('original-price-check', 'catalog original price check is valid',
        constraintMatches('store_hub_product_catalog', 'store_hub_product_catalog_original_price_check', ['original_price is null', 'original_price >= 0'])),
      check('discount-percent-check', 'catalog discount percent check is valid',
        constraintMatches('store_hub_product_catalog', 'store_hub_product_catalog_discount_percent_check', ['discount_percent >= 0', 'discount_percent <= 100'])),
      check('final-price-check', 'catalog final price check is valid',
        constraintMatches('store_hub_product_catalog', 'store_hub_product_catalog_final_price_check', ['final_price is null', 'final_price >= 0'])),
      check('escrow-fee-percent-check', 'catalog escrow fee check is valid',
        constraintMatches('store_hub_product_catalog', 'store_hub_product_catalog_escrow_fee_percent_check', ['escrow_fee_percent >= 0'])),
      check('catalog-category-index', 'catalog category lookup index is valid',
        indexExists('store_hub_product_catalog', 'idx_store_hub_product_catalog_category_active')),
      check('catalog-table', 'catalog table exists', tableExists('store_hub_product_catalog')),
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-store-hub-catalog-authoritative-candidate-20261014',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
