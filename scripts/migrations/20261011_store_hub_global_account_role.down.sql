BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE role = 'store_hub') THEN
    RAISE EXCEPTION 'Cannot remove store_hub while Store Hub accounts exist; migrate accounts through the approved transition process first.';
  END IF;
END $$;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('buyer', 'seller', 'admin'));

COMMIT;
