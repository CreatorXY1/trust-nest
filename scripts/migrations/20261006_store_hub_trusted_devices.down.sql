-- Revert the Store Hub portal scope on trusted_devices.
-- store_hub trust rows are removed first because the narrowed CHECK would
-- reject them. 'buyer' and 'seller' trust records are unaffected.

BEGIN;

DELETE FROM trusted_devices WHERE portal = 'store_hub';

ALTER TABLE trusted_devices DROP CONSTRAINT IF EXISTS trusted_devices_portal_check;
ALTER TABLE trusted_devices
  ADD CONSTRAINT trusted_devices_portal_check CHECK (portal IN ('buyer','seller'));

COMMIT;
