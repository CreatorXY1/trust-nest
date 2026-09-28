BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM store_hub_business_verification_documents)
     OR EXISTS (SELECT 1 FROM store_hub_owner_email_verification_tokens)
     OR EXISTS (SELECT 1 FROM store_hub_business_registrations
                 WHERE status='NEEDS_RESUBMISSION'
                    OR legal_owner_name IS NOT NULL OR legal_owner_email IS NOT NULL
                    OR legal_owner_phone IS NOT NULL OR legal_owner_email_verified_at IS NOT NULL
                    OR government_id_type IS NOT NULL OR government_id_number_encrypted IS NOT NULL
                    OR registration_type IS NOT NULL
                    OR registration_number_encrypted IS NOT NULL
                    OR tax_identification_number_encrypted IS NOT NULL OR tax_not_applicable
                    OR proof_of_address_type IS NOT NULL) THEN
    RAISE EXCEPTION 'Cannot roll back Store Hub verification after legal evidence or review data exists'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_hub_business_registrations_updated_at ON store_hub_business_registrations;
DROP TABLE IF EXISTS store_hub_owner_email_verification_tokens;
DROP TABLE IF EXISTS store_hub_business_verification_documents;
ALTER TABLE store_hub_business_registrations
  DROP CONSTRAINT IF EXISTS store_hub_registration_review_consistent,
  DROP CONSTRAINT IF EXISTS store_hub_business_registrations_status_check,
  DROP COLUMN IF EXISTS legal_owner_name,
  DROP COLUMN IF EXISTS legal_owner_email,
  DROP COLUMN IF EXISTS legal_owner_phone,
  DROP COLUMN IF EXISTS legal_owner_email_verified_at,
  DROP COLUMN IF EXISTS government_id_type,
  DROP COLUMN IF EXISTS government_id_number_encrypted,
  DROP COLUMN IF EXISTS registration_type,
  DROP COLUMN IF EXISTS registration_number_encrypted,
  DROP COLUMN IF EXISTS tax_identification_number_encrypted,
  DROP COLUMN IF EXISTS tax_not_applicable,
  DROP COLUMN IF EXISTS proof_of_address_type;
ALTER TABLE store_hub_business_registrations
  ADD CONSTRAINT store_hub_business_registrations_status_check
    CHECK (status IN ('PENDING','UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED')),
  ADD CONSTRAINT store_hub_registration_review_consistent CHECK (
    (status='PENDING' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('UNDER_REVIEW','VERIFIED','REJECTED','SUSPENDED') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  );
CREATE TRIGGER trg_store_hub_business_registrations_updated_at
BEFORE UPDATE ON store_hub_business_registrations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
