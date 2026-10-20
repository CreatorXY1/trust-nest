BEGIN;

ALTER TABLE store_hub_payout_destinations
  DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_method_check;

ALTER TABLE store_hub_payout_destinations
  ADD CONSTRAINT store_hub_payout_destinations_method_check
  CHECK (method IN ('BANK_ACCOUNT','GCASH','MAYA'));

COMMIT;
