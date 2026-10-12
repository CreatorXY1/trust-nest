BEGIN;

ALTER TABLE store_hub_business_registrations
  ALTER COLUMN registrant_id DROP NOT NULL;
ALTER TABLE store_hub_business_registrations
  ADD COLUMN IF NOT EXISTS designated_manager_name TEXT,
  ADD COLUMN IF NOT EXISTS designated_manager_email TEXT,
  ADD COLUMN IF NOT EXISTS designated_manager_phone TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_registration_idempotency_key
  ON store_hub_business_registrations (idempotency_key);

ALTER TABLE store_hub_setup_invitations
  ADD COLUMN IF NOT EXISTS employee_name TEXT;
ALTER TABLE store_hub_setup_invitations
  DROP CONSTRAINT IF EXISTS store_hub_setup_invitations_account_type_check;
ALTER TABLE store_hub_setup_invitations
  ADD CONSTRAINT store_hub_setup_invitations_account_type_check
  CHECK (account_type IN ('MANAGER','SELLER','DELIVERY_WORKER'));

COMMIT;
