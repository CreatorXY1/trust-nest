BEGIN;

-- Grant Store Hub & Account Operations case access needed for governed
-- business follow-up. SHAO can view referred dockets and respond to RFIs;
-- it does not receive case ownership or grant-management authority.
WITH shao_case_permissions AS (
  SELECT a.id,
         ARRAY[
           'cases.docket.view',
           'cases.rfi.create',
           'cases.rfi.view',
           'cases.rfi.respond',
           'cases.rfi.resolve'
         ]::text[] AS additions
    FROM admin_assignments a
   WHERE a.team = 'STORE_HUB_AND_ACCOUNT_OPERATIONS'
     AND a.status = 'ACTIVE'
)
UPDATE admin_assignments a
   SET modules = CASE
         WHEN 'cases' = ANY(COALESCE(a.modules, ARRAY[]::text[])) THEN a.modules
         ELSE array_append(COALESCE(a.modules, ARRAY[]::text[]), 'cases')
       END,
       permissions = (
         SELECT COALESCE(jsonb_agg(permission ORDER BY permission), '[]'::jsonb)
           FROM (
             SELECT DISTINCT value AS permission
               FROM jsonb_array_elements_text(COALESCE(a.permissions, '[]'::jsonb))
             UNION
             SELECT unnest(cp.additions)
           ) AS merged
       )
  FROM shao_case_permissions cp
 WHERE a.id = cp.id;

COMMIT;
