-- Stage 5: preserve the Delivery Worker's business-recorded contact on decline.
-- The API must populate this value from the worker's active business membership;
-- clients cannot provide or override it.
ALTER TABLE delivery_assignments
  ADD COLUMN IF NOT EXISTS decline_contact_phone TEXT;

DO $$ BEGIN
  ALTER TABLE delivery_assignments
    ADD CONSTRAINT delivery_assignment_decline_contact_phone_check
    CHECK (
      decline_contact_phone IS NULL
      OR (status = 'DECLINED' AND char_length(btrim(decline_contact_phone)) BETWEEN 5 AND 40)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
