-- Store Hub "Remember me" — widen the trusted_devices portal scope.
--
-- The Store Hub login (single entry point for Manager, Seller, and Delivery
-- Worker accounts) issues trusted-device tokens under portal 'store_hub'. The
-- original CHECK only allowed 'buyer' and 'seller', so no Store Hub trust could
-- ever be persisted and the OTP challenge repeated on every sign-in.
--
-- This only WIDENS the constraint: existing 'buyer' and 'seller' rows remain
-- valid, no rows are deleted, and no other column changes. Safe to run twice
-- (DROP IF EXISTS + ADD).

BEGIN;

ALTER TABLE trusted_devices DROP CONSTRAINT IF EXISTS trusted_devices_portal_check;
ALTER TABLE trusted_devices
  ADD CONSTRAINT trusted_devices_portal_check CHECK (portal IN ('buyer','seller','store_hub'));

COMMIT;
