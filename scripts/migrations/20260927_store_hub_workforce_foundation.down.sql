BEGIN;

-- Roll back only the empty foundation. Once Store Hub memberships, workforce,
-- invitations, recovery credentials, or audit events exist, use a forward fix.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM business_memberships WHERE authority_model = 'STORE_HUB'
  ) OR EXISTS (SELECT 1 FROM store_hub_setup_invitations)
    OR EXISTS (SELECT 1 FROM delivery_worker_memberships)
    OR EXISTS (SELECT 1 FROM business_manager_recovery_credentials)
    OR EXISTS (SELECT 1 FROM store_hub_audit_events) THEN
    RAISE EXCEPTION 'Store Hub foundation contains data; destructive rollback is refused.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_store_hub_audit_events_append_only ON store_hub_audit_events;
DROP TRIGGER IF EXISTS trg_delivery_worker_memberships_updated_at ON delivery_worker_memberships;
DROP TRIGGER IF EXISTS trg_store_hub_setup_invitations_updated_at ON store_hub_setup_invitations;
DROP TRIGGER IF EXISTS trg_business_memberships_updated_at ON business_memberships;

DROP TABLE store_hub_audit_events;
DROP TABLE business_manager_recovery_credentials;
DROP TABLE delivery_worker_memberships;
DROP TABLE store_hub_setup_invitations;

DROP INDEX IF EXISTS idx_store_hub_one_active_manager_per_business;
DROP INDEX IF EXISTS idx_store_hub_membership_email_per_business;
DROP INDEX IF EXISTS idx_store_hub_one_pending_invitation_per_recipient;
DROP INDEX IF EXISTS idx_delivery_worker_memberships_user_status;
DROP INDEX IF EXISTS idx_delivery_worker_memberships_business_status;
DROP INDEX IF EXISTS idx_delivery_worker_membership_email_per_business;
DROP INDEX IF EXISTS idx_business_manager_recovery_one_current_code;
DROP INDEX IF EXISTS idx_store_hub_audit_business_created;
DROP INDEX IF EXISTS idx_store_hub_audit_actor_created;
DROP INDEX IF EXISTS idx_store_hub_audit_action_created;

ALTER TABLE business_memberships
  DROP CONSTRAINT business_memberships_authority_model_check,
  DROP CONSTRAINT business_memberships_authority_role_check;
ALTER TABLE business_memberships
  ADD CONSTRAINT business_memberships_business_role_check
    CHECK (business_role IN ('OWNER','MANAGER','STAFF')),
  DROP COLUMN authority_model;

DROP FUNCTION reject_store_hub_audit_mutation();

COMMIT;
