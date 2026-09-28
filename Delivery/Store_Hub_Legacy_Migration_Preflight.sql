-- Read-only Store Hub migration inventory.
-- Run only after 20260927_store_hub_workforce_foundation.sql has been applied
-- to the database being reviewed. This query does not map or modify users.
BEGIN TRANSACTION READ ONLY;

WITH membership_summary AS (
  SELECT
    bm.business_id,
    COUNT(*) FILTER (
      WHERE bm.authority_model = 'LEGACY' AND bm.status = 'ACTIVE'
    )::INTEGER AS active_legacy_membership_count,
    COUNT(*) FILTER (
      WHERE bm.authority_model = 'LEGACY'
        AND bm.status = 'ACTIVE'
        AND bm.business_role = 'OWNER'
    )::INTEGER AS active_legacy_owner_label_count,
    COUNT(*) FILTER (
      WHERE bm.authority_model = 'LEGACY'
        AND bm.status = 'ACTIVE'
        AND bm.business_role = 'MANAGER'
    )::INTEGER AS active_legacy_manager_label_count,
    COUNT(*) FILTER (
      WHERE bm.authority_model = 'STORE_HUB'
        AND bm.status = 'ACTIVE'
        AND bm.business_role = 'MANAGER'
    )::INTEGER AS active_store_hub_manager_count
  FROM business_memberships bm
  GROUP BY bm.business_id
)
SELECT
  b.id AS business_id,
  b.display_name,
  b.status AS business_status,
  b.verification_status,
  b.migration_status,
  b.seller_account_id,
  b.legacy_source_user_id,
  CASE
    WHEN b.legacy_source_user_id IS NOT NULL
     AND b.legacy_source_user_id = b.seller_account_id
     AND source_user.id IS NOT NULL
     AND source_user.deleted_at IS NULL
      THEN source_user.id
    ELSE NULL
  END AS registrant_candidate_for_manual_review,
  COALESCE(ms.active_legacy_membership_count, 0) AS active_legacy_membership_count,
  COALESCE(ms.active_legacy_owner_label_count, 0) AS active_legacy_owner_label_count,
  COALESCE(ms.active_legacy_manager_label_count, 0) AS active_legacy_manager_label_count,
  COALESCE(ms.active_store_hub_manager_count, 0) AS active_store_hub_manager_count,
  CASE
    WHEN COALESCE(ms.active_store_hub_manager_count, 0) = 1 THEN 'ALREADY_HAS_STORE_HUB_MANAGER_REVIEW'
    WHEN b.legacy_source_user_id IS NOT NULL
     AND b.legacy_source_user_id = b.seller_account_id
     AND source_user.id IS NOT NULL
     AND source_user.deleted_at IS NULL
      THEN 'REGISTRANT_CANDIDATE_ONLY_REGISTRATION_PROOF_REQUIRED'
    ELSE 'REVIEW_REQUIRED_NO_DETERMINISTIC_REGISTRANT_PROOF'
  END AS migration_disposition
FROM businesses b
LEFT JOIN users source_user ON source_user.id = b.legacy_source_user_id
LEFT JOIN membership_summary ms ON ms.business_id = b.id
ORDER BY b.created_at, b.id;

COMMIT;
