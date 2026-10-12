BEGIN;

-- Add the Store Hub-only portal identity without changing any existing account.
-- Existing Buyer and legacy Seller rows remain unchanged for reviewed transition.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('buyer', 'seller', 'store_hub', 'admin'));

COMMIT;
