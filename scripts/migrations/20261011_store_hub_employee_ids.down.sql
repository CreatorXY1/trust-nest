BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE store_hub_employee_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM store_hub_setup_invitations WHERE employee_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Cannot remove Store Hub Employee IDs after they have been assigned; preserve IDs and roll forward.';
  END IF;
END $$;

DROP INDEX IF EXISTS idx_store_hub_setup_invitation_employee_id_unique;
DROP INDEX IF EXISTS idx_users_store_hub_employee_id_unique;
ALTER TABLE store_hub_setup_invitations DROP CONSTRAINT IF EXISTS store_hub_setup_invitation_employee_id_format;
ALTER TABLE store_hub_setup_invitations DROP COLUMN IF EXISTS employee_id;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_store_hub_employee_id_format;
ALTER TABLE users DROP COLUMN IF EXISTS store_hub_employee_id;
DROP SEQUENCE IF EXISTS store_hub_employee_id_seq;

COMMIT;
