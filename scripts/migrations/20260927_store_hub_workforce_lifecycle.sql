BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT LOWER(email) FROM users GROUP BY LOWER(email) HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enable Store Hub identity binding: duplicate user emails differ only by case';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique
  ON users (LOWER(email));

ALTER TABLE store_hub_setup_invitations
  ADD COLUMN IF NOT EXISTS contact_phone TEXT;

ALTER TABLE store_hub_setup_invitations
  DROP CONSTRAINT IF EXISTS store_hub_delivery_invitation_phone;
ALTER TABLE store_hub_setup_invitations
  ADD CONSTRAINT store_hub_delivery_invitation_phone CHECK (
    account_type <> 'DELIVERY_WORKER' OR status <> 'PENDING'
    OR (contact_phone IS NOT NULL AND char_length(contact_phone) BETWEEN 5 AND 40)
  );

COMMIT;
