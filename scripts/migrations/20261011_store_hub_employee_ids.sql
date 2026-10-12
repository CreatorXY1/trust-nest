BEGIN;

CREATE SEQUENCE IF NOT EXISTS store_hub_employee_id_seq AS BIGINT START WITH 1;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS store_hub_employee_id TEXT;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_store_hub_employee_id_format;
ALTER TABLE users ADD CONSTRAINT users_store_hub_employee_id_format
  CHECK (store_hub_employee_id IS NULL OR store_hub_employee_id ~ '^SH-[0-9]{9}$');

ALTER TABLE store_hub_setup_invitations
  ADD COLUMN IF NOT EXISTS employee_id TEXT;

UPDATE users
   SET store_hub_employee_id = 'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT, 9, '0')
 WHERE role = 'store_hub'
   AND store_hub_employee_id IS NULL;

UPDATE store_hub_setup_invitations
   SET employee_id = 'SH-' || LPAD(nextval('store_hub_employee_id_seq')::TEXT, 9, '0')
 WHERE employee_id IS NULL;

SELECT setval(
  'store_hub_employee_id_seq',
  GREATEST(COALESCE(MAX(SUBSTRING(employee_id FROM 4)::BIGINT), 0), 1),
  COALESCE(MAX(SUBSTRING(employee_id FROM 4)::BIGINT), 0) > 0
)
FROM (
  SELECT store_hub_employee_id AS employee_id FROM users WHERE store_hub_employee_id IS NOT NULL
  UNION ALL
  SELECT employee_id FROM store_hub_setup_invitations WHERE employee_id IS NOT NULL
) assigned_ids;

ALTER TABLE store_hub_setup_invitations
  ALTER COLUMN employee_id SET NOT NULL;
ALTER TABLE store_hub_setup_invitations DROP CONSTRAINT IF EXISTS store_hub_setup_invitation_employee_id_format;
ALTER TABLE store_hub_setup_invitations ADD CONSTRAINT store_hub_setup_invitation_employee_id_format
  CHECK (employee_id ~ '^SH-[0-9]{9}$');

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_store_hub_employee_id_unique
  ON users (store_hub_employee_id)
  WHERE store_hub_employee_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_hub_setup_invitation_employee_id_unique
  ON store_hub_setup_invitations (employee_id);

COMMIT;
