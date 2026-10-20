BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';

LOCK TABLE public.store_hub_payout_destinations IN ACCESS EXCLUSIVE MODE;

DO $preflight$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.store_hub_payout_destinations
     WHERE method IS NULL
        OR method NOT IN ('BANK_ACCOUNT', 'GCASH', 'MAYA')
  ) THEN
    RAISE EXCEPTION 'Unsupported payout destination method exists; refusing to replace method constraint';
  END IF;
END;
$preflight$;

ALTER TABLE public.store_hub_payout_destinations
  DROP CONSTRAINT IF EXISTS store_hub_payout_destinations_method_check;

ALTER TABLE public.store_hub_payout_destinations
  ADD CONSTRAINT store_hub_payout_destinations_method_check
  CHECK (method IN ('BANK_ACCOUNT', 'GCASH', 'MAYA'));

COMMIT;
