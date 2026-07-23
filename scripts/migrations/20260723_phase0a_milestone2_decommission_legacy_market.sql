-- Phase 0A Milestone 2: permanent removal of the retired private-market domain.
-- Run once against a backed-up database during a controlled deployment window.
-- This migration deliberately preserves products, carts, orders, escrow, wallets,
-- settlements, disputes, seller verification, and all administrative/RBAC data.

BEGIN;

-- Child tables must be removed before their parent transaction/post records.
DROP TABLE IF EXISTS trading_trade_offers;
DROP TABLE IF EXISTS trading_transactions;
DROP TABLE IF EXISTS trading_post_comments;

-- Remove the legacy conversation link before removing its parent table.
DROP INDEX IF EXISTS idx_conversations_trading_post_id;
DROP INDEX IF EXISTS idx_conversations_trading_unique;
ALTER TABLE IF EXISTS conversations
  DROP CONSTRAINT IF EXISTS conversations_trading_post_id_fkey,
  DROP COLUMN IF EXISTS trading_post_id;

DROP TABLE IF EXISTS trading_posts;

COMMIT;
