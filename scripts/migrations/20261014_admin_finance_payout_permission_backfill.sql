BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM admin_assignments
    WHERE team = 'FINANCE_AND_ESCROW'
      AND functional_role IN ('TEAM_MEMBER', 'TEAM_LEADER')
      AND status IN ('ACTIVE', 'SUSPENDED')
      AND permissions IS NOT NULL
      AND jsonb_typeof(permissions) <> 'array'
  ) THEN
    RAISE EXCEPTION 'Finance admin assignment permissions must be JSON arrays';
  END IF;
END;
$$;

UPDATE admin_assignments AS assignment
SET permissions = (
  SELECT COALESCE(jsonb_agg(permission ORDER BY permission), '[]'::jsonb)
  FROM (
    SELECT jsonb_array_elements_text(COALESCE(assignment.permissions, '[]'::jsonb)) AS permission
    UNION
    SELECT unnest(ARRAY[
      'store_hub.payout_destinations.view',
      'store_hub.payout_destinations.review'
    ]::text[])
  ) AS permission_set
)
WHERE assignment.team = 'FINANCE_AND_ESCROW'
  AND assignment.functional_role IN ('TEAM_MEMBER', 'TEAM_LEADER')
  AND assignment.status IN ('ACTIVE', 'SUSPENDED')
  AND NOT (
    COALESCE(assignment.permissions, '[]'::jsonb)
      @> '["store_hub.payout_destinations.view", "store_hub.payout_destinations.review"]'::jsonb
  );

COMMIT;
