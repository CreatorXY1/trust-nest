'use strict';

/**
 * UNAPPROVED Seller/Delivery readiness migration candidate.
 *
 * Kept separate from the frozen active v2 manifest and other unrelated
 * candidates. Hosted application requires the normal release evidence and
 * approvals enforced by apply-release-manifest.cjs.
 */

const base = require('./release-manifest.cjs');

const constraintMatches = (table, name, fragments) => `SELECT EXISTS (
  SELECT 1 FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname = 'public' AND rel.relname = '${table}'
    AND con.conname = '${name}' AND con.contype = 'c' AND con.convalidated
    AND lower(pg_get_constraintdef(con.oid, true)) LIKE ALL(ARRAY[${fragments.map((part) => `'%${part.toLowerCase()}%'`).join(', ')}]::text[])
) AS ok`;

const artifactOrder = base.ARTIFACTS.length + 1;
const check = (id, description, sql) => ({ id: `${artifactOrder}:${id}`, description, sql });

const ARTIFACTS = [
  ...base.ARTIFACTS,
  {
    order: artifactOrder,
    file: '20261014_store_hub_readiness_schema_reconciliation.sql',
    version: 2026101403,
    checksum: '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
    ledger: 'release',
    handledBy: 'runner',
    allowReconcile: false,
    title: 'Seller and Delivery readiness schema compatibility constraints',
    checks: [
      check('seller-price-check', 'products seller_price nonnegative check is valid',
        constraintMatches('products', 'products_seller_price_check', ['seller_price is null', 'seller_price >= 0'])),
      check('seller-original-price-check', 'products seller_original_price nonnegative check is valid',
        constraintMatches('products', 'products_seller_original_price_check', ['seller_original_price is null', 'seller_original_price >= 0'])),
      check('message-content-check', 'messages content/attachment check is valid',
        constraintMatches('messages', 'messages_check', ['length', 'trim', 'content', 'attachment_url is not null'])),
    ],
  },
];

module.exports = {
  RELEASE_ID: 'trustnest-seller-delivery-readiness-candidate-20261014',
  ARTIFACTS,
  EXTRA_CHECKS: base.EXTRA_CHECKS,
  MUTATIONS: base.MUTATIONS,
};
