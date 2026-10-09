UPDATE admin_assignments
   SET permissions = (
       SELECT jsonb_agg(DISTINCT permission ORDER BY permission)
         FROM jsonb_array_elements(
             COALESCE(admin_assignments.permissions, '[]'::jsonb)
             || '["admin.enrollment.provision","admin.enrollment.revoke"]'::jsonb
         ) AS granted(permission)
   )
 WHERE (functional_role = 'TEAM_LEADER'
        AND team IN (
            'FULFILLMENT_AND_LOGISTICS',
            'TRUST_SAFETY_AND_RESOLUTION',
            'MERCHANT_AND_CATALOG',
            'FINANCE_AND_ESCROW',
            'PLATFORM_GOVERNANCE'
        ))
    OR (functional_role = 'PLATFORM_ADMINISTRATOR'
        AND team = 'PLATFORM_GOVERNANCE');
