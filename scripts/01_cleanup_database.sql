-- TrustNest Phase 0 Database Cleanup Migration
-- Drops retired marketplace tables, playing_with_neon table, reseller columns, and updates constraints.

BEGIN;

-- 1. Update any existing reseller users to business sellers
UPDATE users 
SET seller_type = 'business' 
WHERE seller_type = 'reseller';

-- 2. Drop seller_type check constraint and create updated one
ALTER TABLE users 
  DROP CONSTRAINT IF EXISTS users_seller_type_check;

ALTER TABLE users 
  ADD CONSTRAINT users_seller_type_check 
  CHECK (seller_type IS NULL OR seller_type = 'business');

-- 3. Drop reseller-specific columns from users table
ALTER TABLE users
  DROP COLUMN IF EXISTS reseller_type,
  DROP COLUMN IF EXISTS reseller_address,
  DROP COLUMN IF EXISTS reseller_city,
  DROP COLUMN IF EXISTS reseller_country;

-- 4. Drop the retired marketplace conversation link and constraints
ALTER TABLE conversations
  DROP CONSTRAINT IF EXISTS conversations_trading_post_id_fkey,
  DROP COLUMN IF EXISTS trading_post_id CASCADE;

-- 5. Drop retired marketplace and other unused tables
DROP TABLE IF EXISTS trading_trade_offers CASCADE;
DROP TABLE IF EXISTS trading_transactions CASCADE;
DROP TABLE IF EXISTS trading_post_comments CASCADE;
DROP TABLE IF EXISTS trading_posts CASCADE;
DROP TABLE IF EXISTS playing_with_neon CASCADE;

COMMIT;
