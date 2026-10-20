BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM store_hub_payout_destinations
     WHERE method <> 'BANK_ACCOUNT'
  ) THEN
    RAISE EXCEPTION 'Cannot remove GCash/Maya payout support while e-wallet destinations exist.';
  END IF;
END;
$$;

ALTER TABLE store_hub_payout_destinations
  DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_method_check;

ALTER TABLE store_hub_payout_destinations
  ADD CONSTRAINT store_hub_payout_destinations_method_check
  CHECK (method = 'BANK_ACCOUNT');

COMMIT;
