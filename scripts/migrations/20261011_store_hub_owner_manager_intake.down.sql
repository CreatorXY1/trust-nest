BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM store_hub_business_registrations
     WHERE registrant_id IS NULL
        OR designated_manager_email IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot roll back Owner-submitted registrations or Manager designations';
  END IF;
  IF EXISTS (SELECT 1 FROM store_hub_setup_invitations WHERE account_type='MANAGER') THEN
    RAISE EXCEPTION 'Cannot roll back Manager setup invitations';
  END IF;
END $$;

DROP INDEX IF EXISTS idx_store_hub_registration_idempotency_key;
ALTER TABLE store_hub_setup_invitations
  DROP CONSTRAINT IF EXISTS store_hub_setup_invitations_account_type_check;
ALTER TABLE store_hub_setup_invitations
  ADD CONSTRAINT store_hub_setup_invitations_account_type_check
  CHECK (account_type IN ('SELLER','DELIVERY_WORKER'));
ALTER TABLE store_hub_setup_invitations DROP COLUMN IF EXISTS employee_name;
ALTER TABLE store_hub_business_registrations
  DROP COLUMN IF EXISTS designated_manager_phone,
  DROP COLUMN IF EXISTS designated_manager_email,
  DROP COLUMN IF EXISTS designated_manager_name;
ALTER TABLE store_hub_business_registrations ALTER COLUMN registrant_id SET NOT NULL;

COMMIT;
