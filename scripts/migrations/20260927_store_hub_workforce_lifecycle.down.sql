BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM store_hub_setup_invitations
     WHERE account_type = 'DELIVERY_WORKER' AND contact_phone IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot roll back Store Hub workforce lifecycle data while Delivery invitations exist';
  END IF;
END $$;

ALTER TABLE store_hub_setup_invitations
  DROP CONSTRAINT IF EXISTS store_hub_delivery_invitation_phone,
  DROP COLUMN IF EXISTS contact_phone;

DROP INDEX IF EXISTS idx_users_email_lower_unique;

COMMIT;
