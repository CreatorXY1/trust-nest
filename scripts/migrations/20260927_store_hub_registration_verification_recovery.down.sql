BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM store_hub_manager_recovery_cases)
     OR EXISTS (SELECT 1 FROM users WHERE auth_token_version <> 0)
     OR EXISTS (SELECT 1 FROM store_hub_business_registrations
                 WHERE status IN ('NEEDS_RESUBMISSION','SUSPENDED')) THEN
    RAISE EXCEPTION 'Cannot roll back Store Hub recovery/session fencing after operational records exist'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_hub_recovery_cases_updated_at ON store_hub_manager_recovery_cases;
DROP TABLE IF EXISTS store_hub_manager_recovery_cases;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_auth_token_version_check;
ALTER TABLE users DROP COLUMN IF EXISTS auth_token_version;
ALTER TABLE store_hub_business_registrations
  DROP CONSTRAINT IF EXISTS store_hub_registration_review_consistent;
ALTER TABLE store_hub_business_registrations
  ADD CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status IN ('PENDING','SUBMITTED','NEEDS_RESUBMISSION') AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  );

COMMIT;
