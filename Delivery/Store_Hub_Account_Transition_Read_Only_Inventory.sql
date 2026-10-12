WITH membership_evidence AS (
    SELECT
        bm.user_id,
        COUNT(DISTINCT bm.business_id) FILTER (
            WHERE bm.authority_model = 'STORE_HUB' AND bm.status = 'ACTIVE'
        )::INTEGER AS active_store_hub_business_count,
        COUNT(*) FILTER (
            WHERE bm.authority_model = 'STORE_HUB'
              AND bm.status IN ('SUSPENDED', 'REVOKED')
        )::INTEGER AS inactive_store_hub_relationship_count,
        COUNT(DISTINCT bm.business_id) FILTER (
            WHERE bm.authority_model = 'LEGACY' AND bm.status = 'ACTIVE'
        )::INTEGER AS active_legacy_business_count,
        COUNT(DISTINCT bm.business_id) FILTER (
            WHERE bm.authority_model = 'STORE_HUB'
              AND bm.business_role = 'SELLER'
              AND bm.status IN ('ACTIVE', 'SUSPENDED')
        )::INTEGER AS store_hub_seller_business_count,
        COUNT(DISTINCT bm.business_id) FILTER (
            WHERE bm.authority_model = 'STORE_HUB'
              AND bm.business_role = 'MANAGER'
              AND bm.status = 'ACTIVE'
        )::INTEGER AS store_hub_manager_business_count,
        ARRAY_AGG(DISTINCT bm.business_id ORDER BY bm.business_id) FILTER (
            WHERE bm.authority_model = 'STORE_HUB'
              AND bm.status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')
        ) AS store_hub_business_ids,
        ARRAY_AGG(DISTINCT bm.business_id ORDER BY bm.business_id) FILTER (
            WHERE bm.authority_model = 'LEGACY' AND bm.status = 'ACTIVE'
        ) AS legacy_business_ids
    FROM business_memberships bm
    GROUP BY bm.user_id
),
delivery_evidence AS (
    SELECT
        dwm.user_id,
        COUNT(DISTINCT dwm.business_id) FILTER (
            WHERE dwm.status = 'ACTIVE'
        )::INTEGER AS active_delivery_business_count,
        COUNT(*) FILTER (
            WHERE dwm.status IN ('SUSPENDED', 'REVOKED')
        )::INTEGER AS inactive_delivery_relationship_count
    FROM delivery_worker_memberships dwm
    GROUP BY dwm.user_id
),
registration_evidence AS (
    SELECT
        r.registrant_id AS user_id,
        COUNT(DISTINCT r.business_id)::INTEGER AS registration_count,
        ARRAY_AGG(DISTINCT r.business_id ORDER BY r.business_id) AS registration_business_ids
    FROM store_hub_business_registrations r
    GROUP BY r.registrant_id
),
invitation_evidence AS (
    SELECT
        u.id AS user_id,
        COUNT(DISTINCT i.id) FILTER (
            WHERE i.status = 'PENDING' AND i.expires_at > NOW()
        )::INTEGER AS pending_invitation_count,
        ARRAY_AGG(DISTINCT i.business_id ORDER BY i.business_id) FILTER (
            WHERE i.status = 'PENDING' AND i.expires_at > NOW()
        ) AS invitation_business_ids
    FROM users u
    LEFT JOIN store_hub_setup_invitations i
        ON LOWER(i.email) = LOWER(COALESCE(u.email, ''))
    GROUP BY u.id
),
evidence AS (
    SELECT
        u.id AS user_id,
        COALESCE(m.active_store_hub_business_count, 0) AS active_store_hub_business_count,
        COALESCE(m.inactive_store_hub_relationship_count, 0) AS inactive_store_hub_relationship_count,
        COALESCE(m.active_legacy_business_count, 0) AS active_legacy_business_count,
        COALESCE(m.store_hub_seller_business_count, 0) AS store_hub_seller_business_count,
        COALESCE(m.store_hub_manager_business_count, 0) AS store_hub_manager_business_count,
        COALESCE(d.active_delivery_business_count, 0) AS active_delivery_business_count,
        COALESCE(d.inactive_delivery_relationship_count, 0) AS inactive_delivery_relationship_count,
        COALESCE(r.registration_count, 0) AS registration_count,
        COALESCE(i.pending_invitation_count, 0) AS pending_invitation_count,
        m.store_hub_business_ids,
        m.legacy_business_ids,
        r.registration_business_ids,
        i.invitation_business_ids
    FROM users u
    LEFT JOIN membership_evidence m ON m.user_id = u.id
    LEFT JOIN delivery_evidence d ON d.user_id = u.id
    LEFT JOIN registration_evidence r ON r.user_id = u.id
    LEFT JOIN invitation_evidence i ON i.user_id = u.id
),
document_evidence AS (
    SELECT
        business_id,
        COUNT(*)::INTEGER AS document_count,
        COUNT(*) FILTER (WHERE status = 'VERIFIED')::INTEGER AS verified_document_count
    FROM store_hub_business_verification_documents
    GROUP BY business_id
),
candidate_rows AS (
    SELECT
        u.id AS user_id,
        md5(u.id::TEXT) AS account_key,
        u.role AS current_global_role,
        u.seller_type,
        u.email_verification_status,
        (u.email_verified_at IS NOT NULL) AS email_verified,
        (u.deletion_scheduled_for IS NOT NULL) AS deletion_scheduled,
        (u.deleted_at IS NOT NULL) AS deleted,
        u.auth_token_version,
        e.active_store_hub_business_count,
        e.inactive_store_hub_relationship_count,
        e.active_legacy_business_count,
        e.store_hub_seller_business_count,
        e.store_hub_manager_business_count,
        e.active_delivery_business_count,
        e.inactive_delivery_relationship_count,
        e.registration_count,
        e.pending_invitation_count,
        COALESCE(SUM(d.document_count), 0)::INTEGER AS document_count,
        COALESCE(SUM(d.verified_document_count), 0)::INTEGER AS verified_document_count,
        e.store_hub_business_ids,
        e.legacy_business_ids,
        e.registration_business_ids,
        e.invitation_business_ids,
        CASE
            WHEN u.deleted_at IS NOT NULL
              OR u.role = 'admin'
              OR e.active_store_hub_business_count > 1
              OR e.active_legacy_business_count > 1
              OR e.inactive_store_hub_relationship_count > 0
              OR e.inactive_delivery_relationship_count > 0
                THEN 'BLOCKED_CONFLICT'
            WHEN e.registration_count = 0
              AND e.pending_invitation_count = 0
              AND e.active_store_hub_business_count = 0
              AND e.active_delivery_business_count = 0
                THEN 'NO_STORE_HUB_CANDIDACY'
            WHEN u.email IS NULL
              OR u.email_verification_status <> 'VERIFIED'
              OR e.registration_count > 0
                 AND e.registration_business_ids IS NULL
                THEN 'UNRESOLVED'
            WHEN e.pending_invitation_count > 0
              AND e.active_store_hub_business_count = 0
              AND e.active_delivery_business_count = 0
              AND u.role = 'store_hub'
                THEN 'REVIEWED_INVITATION_REQUIRED'
            WHEN u.role IN ('buyer', 'seller')
                THEN 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'
            ELSE 'UNRESOLVED'
        END AS disposition,
        ARRAY_REMOVE(ARRAY[
            CASE WHEN u.deleted_at IS NOT NULL THEN 'ACCOUNT_DELETED' END,
            CASE WHEN u.deletion_scheduled_for IS NOT NULL THEN 'DELETION_SCHEDULED' END,
            CASE WHEN u.role = 'admin' THEN 'PLATFORM_ADMIN' END,
            CASE WHEN e.active_store_hub_business_count > 1 THEN 'MULTIPLE_ACTIVE_STORE_HUB_BUSINESSES' END,
            CASE WHEN e.active_legacy_business_count > 1 THEN 'MULTIPLE_ACTIVE_LEGACY_BUSINESSES' END,
            CASE WHEN e.inactive_store_hub_relationship_count > 0
              THEN 'INACTIVE_STORE_HUB_RELATIONSHIP' END,
            CASE WHEN e.inactive_delivery_relationship_count > 0
              THEN 'INACTIVE_DELIVERY_RELATIONSHIP' END,
            CASE WHEN u.email IS NULL THEN 'MISSING_EMAIL' END,
            CASE WHEN u.email_verification_status <> 'VERIFIED'
              THEN 'EMAIL_NOT_VERIFIED' END,
            CASE WHEN e.registration_count > 0 AND COALESCE(SUM(d.verified_document_count), 0) = 0
              THEN 'NO_VERIFIED_REGISTRATION_DOCUMENT' END,
            CASE WHEN e.pending_invitation_count > 0 THEN 'PENDING_INVITATION' END,
            CASE WHEN e.active_store_hub_business_count > 0
              THEN 'ACTIVE_STORE_HUB_RELATIONSHIP' END,
            CASE WHEN e.active_delivery_business_count > 0
              THEN 'ACTIVE_DELIVERY_RELATIONSHIP' END,
            CASE WHEN e.active_legacy_business_count > 0 THEN 'ACTIVE_LEGACY_RELATIONSHIP' END
        ], NULL) AS reason_codes
    FROM users u
    JOIN evidence e ON e.user_id = u.id
    LEFT JOIN document_evidence d
        ON d.business_id = ANY(COALESCE(e.registration_business_ids, ARRAY[]::UUID[]))
    GROUP BY
        u.id, u.email, u.role, u.seller_type, u.email_verification_status,
        u.email_verified_at, u.deletion_scheduled_for, u.deleted_at,
        u.auth_token_version, e.active_store_hub_business_count,
        e.inactive_store_hub_relationship_count, e.active_legacy_business_count,
        e.store_hub_seller_business_count, e.store_hub_manager_business_count,
        e.active_delivery_business_count, e.inactive_delivery_relationship_count,
        e.registration_count, e.pending_invitation_count, e.store_hub_business_ids,
        e.legacy_business_ids, e.registration_business_ids, e.invitation_business_ids
)
SELECT
    account_key,
    current_global_role,
    seller_type,
    email_verification_status,
    email_verified,
    deletion_scheduled,
    deleted,
    active_store_hub_business_count,
    inactive_store_hub_relationship_count,
    active_legacy_business_count,
    store_hub_seller_business_count,
    store_hub_manager_business_count,
    active_delivery_business_count,
    inactive_delivery_relationship_count,
    registration_count,
    pending_invitation_count,
    document_count,
    verified_document_count,
    store_hub_business_ids,
    legacy_business_ids,
    registration_business_ids,
    invitation_business_ids,
    disposition,
    reason_codes
FROM candidate_rows
WHERE current_global_role IN ('buyer', 'seller')
   OR registration_count > 0
   OR pending_invitation_count > 0
   OR active_store_hub_business_count > 0
   OR active_delivery_business_count > 0
ORDER BY disposition, account_key, user_id;
