'use strict';

function queryCheck(id, sql, values, accepts = (row) => row?.ok === true) {
    return { id, async run(client) { const result = await client.query(sql, values); return accepts(result.rows?.[0]); } };
}

function relation(table) {
    return queryCheck(`relation:${table}`, `SELECT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname=$1 AND c.relkind IN ('r','p')
    ) AS ok`, [table], (row) => row?.ok === true ? true : { ok: false, category: 'OBJECT_MISSING' });
}

function column(table, name, type, nullable = false) {
    return queryCheck(`column:${table}.${name}`, `SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name=$1 AND column_name=$2
    ) AS present, EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name=$1 AND column_name=$2
          AND udt_name=$3 AND (is_nullable='YES')=$4
    ) AS ok`, [table, name, type, nullable], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

function constraint(table, name, type, fragments = []) {
    return queryCheck(`constraint:${table}.${name}`, `SELECT EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND c.conname=$2
    ) AS present, EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND c.conname=$2
          AND c.contype=$3 AND c.convalidated
          AND lower(pg_get_constraintdef(c.oid,true)) LIKE ALL($4::text[])
    ) AS ok`, [table, name, type, fragments.map((part) => `%${part.toLowerCase()}%`)], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

function constraintWithAliases(table, names, type, fragments = [], readinessName = names[0]) {
    return queryCheck(`constraint:${table}.${readinessName}`, `SELECT EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND c.conname=ANY($2::text[])
    ) AS present, EXISTS (
        SELECT 1 FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND c.conname=ANY($2::text[])
          AND c.contype=$3 AND c.convalidated
          AND lower(pg_get_constraintdef(c.oid,true)) LIKE ALL($4::text[])
    ) AS ok`, [table, names, type, fragments.map((part) => `%${part.toLowerCase()}%`)], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

function index(table, name, unique, fragments = []) {
    return queryCheck(`index:${name}`, `SELECT EXISTS (
        SELECT 1 FROM pg_class r JOIN pg_namespace n ON n.oid=r.relnamespace
        JOIN pg_class x ON x.relnamespace=n.oid
        WHERE n.nspname='public' AND r.relname=$1 AND x.relname=$2
    ) AS present, EXISTS (
        SELECT 1 FROM pg_index i JOIN pg_class r ON r.oid=i.indrelid
        JOIN pg_class x ON x.oid=i.indexrelid JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND x.relname=$2
          AND i.indisvalid AND i.indisready AND i.indisunique=$3
          AND lower(pg_get_indexdef(x.oid)) LIKE ALL($4::text[])
    ) AS ok`, [table, name, unique, fragments.map((part) => `%${part.toLowerCase()}%`)], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

function trigger(table, name, functionName, eventFragments) {
    const eventText = eventFragments.join(' ').toLowerCase();
    const eventBits = { insert: 4, delete: 8, update: 16, truncate: 32 };
    const operationMask = Object.entries(eventBits).reduce((mask, [event, bit]) =>
        new RegExp(`\\b${event}\\b`).test(eventText) ? mask | bit : mask, 0);
    const timingMask = /\binstead of\b/.test(eventText) ? 64 : /\bbefore\b/.test(eventText) ? 2 : 0;
    const columnFragments = eventFragments.flatMap((fragment) => {
        const match = fragment.match(/\bof\s+([a-z0-9_,\s]+)/i);
        return match ? [`of ${match[1].trim().replace(/\s+/g, ' ')}`] : [];
    });
    return queryCheck(`trigger:${name}`, `SELECT EXISTS (
        SELECT 1 FROM pg_trigger t JOIN pg_class r ON r.oid=t.tgrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE n.nspname='public' AND r.relname=$1 AND t.tgname=$2 AND NOT t.tgisinternal
    ) AS present, EXISTS (
        SELECT 1 FROM pg_trigger t JOIN pg_class r ON r.oid=t.tgrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE n.nspname='public' AND r.relname=$1 AND t.tgname=$2
          AND NOT t.tgisinternal AND t.tgenabled='O' AND p.proname=$3
          AND (t.tgtype & 60)=$4 AND (t.tgtype & 66)=$5
          AND lower(pg_get_triggerdef(t.oid,true)) LIKE ALL($6::text[])
    ) AS ok`, [table, name, functionName, operationMask, timingMask,
        columnFragments.map((part) => `%${part.toLowerCase()}%`)], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

function fn(name, fragments) {
    return queryCheck(`function:${name}`, `SELECT EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname=$1
    ) AS present, EXISTS (
        SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname=$1 AND p.prorettype='trigger'::regtype
          AND lower(pg_get_functiondef(p.oid)) LIKE ALL($2::text[])
    ) AS ok`, [name, fragments.map((part) => `%${part.toLowerCase()}%`)], (row) => row?.ok === true ? true
        : { ok: false, category: row?.present ? 'OBJECT_INCOMPATIBLE' : 'OBJECT_MISSING' });
}

const cols = (table, spec) => spec.map(([name, type, nullable]) => column(table, name, type, nullable));
const objectChecks = ({ constraints = [], indexes = [], triggers = [], functions = [] }) => [
    ...constraints.map(([table, name, type, fragments, readinessName]) => Array.isArray(name)
        ? constraintWithAliases(table, name, type, fragments, readinessName || name[0])
        : constraint(table, name, type, fragments)),
    ...indexes.map(([table, name, unique, fragments]) => index(table, name, unique, fragments)),
    ...triggers.map(([table, name, func, events]) => trigger(table, name, func, events)),
    ...functions.map(([name, fragments]) => fn(name, fragments)),
];

/**
 * Schema-only checks for the four Store Hub-native groups. External storage,
 * email, encryption-key and closed runtime-gate dependencies are intentionally
 * not represented as schema PASS. Existing Seller commerce remains UNKNOWN
 * until its separate route/query/authorization contract is complete.
 */
function createStoreHubReadinessContracts() {
    const registrationRelations = ['businesses', 'business_memberships', 'store_hub_business_registrations',
        'store_hub_business_verification_documents', 'store_hub_owner_email_verification_tokens', 'users'];
    const workforceRelations = ['businesses', 'business_memberships', 'store_hub_setup_invitations',
        'delivery_worker_memberships', 'business_manager_recovery_credentials', 'store_hub_manager_recovery_cases',
        'store_hub_audit_events', 'users'];
    const catalogRelations = ['products', 'store_hub_product_catalog', 'businesses', 'users'];
    const payoutRelations = ['store_hub_payout_destinations', 'store_hub_payout_change_requests', 'store_hub_payout_events', 'businesses', 'users'];

    const registrationColumns = [
        ...cols('businesses', [['id','uuid',false],['display_name','text',false],['seller_account_id','uuid',true],['status','text',false],['verification_status','text',false]]),
        ...cols('users', [['id','uuid',false],['store_hub_employee_id','text',true],['auth_token_version','int4',false]]),
        ...cols('business_memberships', [['business_id','uuid',false],['user_id','uuid',false],['company_email','text',false],['authority_model','text',false],['business_role','text',false],['status','text',false]]),
        ...cols('store_hub_business_registrations', [['id','uuid',false],['business_id','uuid',false],['registrant_id','uuid',true],['designated_manager_name','text',true],['designated_manager_email','text',true],['designated_manager_phone','text',true],['idempotency_key','text',false],['request_hash','text',false],['status','text',false],['reviewed_by','uuid',true],['reviewed_at','timestamptz',true],['review_reason','text',true],['created_at','timestamptz',false],['updated_at','timestamptz',false],['legal_owner_name','text',true],['legal_owner_email','text',true],['legal_owner_phone','text',true],['legal_owner_email_verified_at','timestamptz',true],['government_id_type','text',true],['government_id_number_encrypted','text',true],['registration_type','text',true],['registration_number_encrypted','text',true],['tax_identification_number_encrypted','text',true],['tax_not_applicable','bool',false],['proof_of_address_type','text',true]]),
        ...cols('store_hub_business_verification_documents', [['id','uuid',false],['business_id','uuid',false],['uploaded_by','uuid',true],['document_type','text',false],['storage_key','text',false],['file_name','text',false],['file_size','int4',false],['mime_type','text',false],['status','text',false],['rejection_note','text',true],['reviewed_by','uuid',true],['reviewed_at','timestamptz',true],['deleted_at','timestamptz',true],['deleted_by','uuid',true],['deletion_reason','text',true],['superseded_by','uuid',true],['purge_status','text',false],['purge_requested_at','timestamptz',true],['purge_requested_by','uuid',true],['purge_reason','text',true],['purged_at','timestamptz',true],['purged_by','uuid',true],['purge_error_code','text',true],['created_at','timestamptz',false]]),
        ...cols('store_hub_owner_email_verification_tokens', [['id','uuid',false],['business_id','uuid',false],['token_hash','text',false],['email','text',false],['created_by','uuid',true],['expires_at','timestamptz',false],['consumed_at','timestamptz',true],['revoked_at','timestamptz',true],['created_at','timestamptz',false]]),
    ];
    const registrationObjects = objectChecks({
        constraints: [
            ['store_hub_business_registrations','store_hub_business_registrations_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_business_registrations','store_hub_business_registrations_registrant_id_fkey','f',['registrant_id','references users(id)','on delete restrict']],
            ['store_hub_business_registrations','store_hub_business_registrations_reviewed_by_fkey','f',['reviewed_by','references users(id)','on delete restrict']],
            ['store_hub_business_registrations','store_hub_business_registrations_business_id_key','u',['business_id']],
            ['store_hub_business_registrations','store_hub_business_registrati_registrant_id_idempotency_key_key','u',['registrant_id','idempotency_key']],
            ['store_hub_business_registrations','store_hub_registration_review_consistent','c',['status = any','pending','submitted','reviewed_at is null','reviewed_by is null','needs_resubmission','reviewed_at is not null','reviewed_by is not null']],
            ['store_hub_business_registrations','store_hub_business_registrations_status_check','c',['pending','submitted','under_review','verified','rejected','needs_resubmission','suspended']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_uploaded_by_fkey','f',['uploaded_by','references users(id)','on delete set null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_reviewed_by_fkey','f',['reviewed_by','references users(id)','on delete set null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_deleted_by_fkey','f',['deleted_by','references users(id)','on delete set null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_superseded_by_fkey','f',['superseded_by','references store_hub_business_verification_documents(id)','on delete set null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_document_type_check','c',['government_id_front','government_id_back','selfie_liveness','business_registration','tax_document','proof_of_address','authorization_document','additional_compliance']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_file_size_check','c',['file_size >= 1','file_size <= 12582912']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_mime_type_check','c',['application/pdf','image/jpeg','image/png','image/webp']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_status_check','c',['submitted','under_review','verified','rejected','needs_resubmission','suspended','superseded','deleted']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_purge_status_check','c',['not_requested','pending','failed','purged']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_purge_state_check','c',['purge_requested_at is null','purge_requested_at is not null','purged_at is null','purged_at is not null','purge_error_code is null','purge_error_code is not null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documen_purge_requested_by_fkey','f',['purge_requested_by','references users(id)','on delete set null']],
            ['store_hub_business_verification_documents','store_hub_business_verification_documents_purged_by_fkey','f',['purged_by','references users(id)','on delete set null']],
            ['store_hub_owner_email_verification_tokens','store_hub_owner_email_verification_tokens_business_id_fkey','f',['business_id','references businesses(id)','on delete cascade']],
            ['store_hub_owner_email_verification_tokens','store_hub_owner_email_verification_tokens_created_by_fkey','f',['created_by','references users(id)','on delete set null']],
            ['store_hub_owner_email_verification_tokens','store_hub_owner_email_verification_tokens_token_hash_key','u',['token_hash']],
            ['store_hub_owner_email_verification_tokens','store_hub_owner_email_token_valid_window','c',['expires_at > created_at']],
            ['store_hub_owner_email_verification_tokens','store_hub_owner_email_token_terminal','c',['consumed_at is null','revoked_at is null']],
        ],
        indexes: [
            ['store_hub_business_registrations','idx_store_hub_business_registrations_status',false,['status','created_at']],
            ['store_hub_business_registrations','idx_store_hub_registration_idempotency_key',true,['idempotency_key']],
            ['store_hub_business_verification_documents','idx_store_hub_verification_documents_business',false,['business_id','created_at']],
            ['store_hub_business_verification_documents','idx_store_hub_verification_documents_active',false,['business_id','status','deleted_at is null']],
            ['store_hub_owner_email_verification_tokens','idx_store_hub_owner_email_one_current_token',true,['business_id','consumed_at is null','revoked_at is null']],
            ['store_hub_owner_email_verification_tokens','idx_store_hub_owner_email_tokens_expiry',false,['expires_at']],
        ],
        triggers: [['store_hub_business_registrations','trg_store_hub_business_registrations_updated_at','set_updated_at',['before update']]],
        functions: [['set_updated_at',['new.updated_at = now()']]],
    });

    const workforceColumns = [
        ...cols('business_memberships', [['id','uuid',false],['business_id','uuid',false],['user_id','uuid',false],['company_email','text',false],['authority_model','text',false],['business_role','text',false],['status','text',false],['invited_by','uuid',true],['joined_at','timestamptz',true],['updated_at','timestamptz',false]]),
        ...cols('store_hub_setup_invitations', [['id','uuid',false],['business_id','uuid',false],['account_type','text',false],['employee_id','text',false],['employee_name','text',true],['email','text',false],['token_hash','text',false],['status','text',false],['invited_by','uuid',false],['redeemed_by','uuid',true],['expires_at','timestamptz',false],['redeemed_at','timestamptz',true],['revoked_at','timestamptz',true],['contact_phone','text',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('delivery_worker_memberships', [['id','uuid',false],['business_id','uuid',false],['user_id','uuid',false],['email','text',false],['contact_phone','text',false],['status','text',false],['created_by','uuid',true],['activated_at','timestamptz',true],['revoked_at','timestamptz',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('business_manager_recovery_credentials', [['id','uuid',false],['business_id','uuid',false],['code_hash','text',false],['code_version','int4',false],['created_by','uuid',true],['expires_at','timestamptz',false],['consumed_at','timestamptz',true],['revoked_at','timestamptz',true],['failed_attempt_count','int4',false],['created_at','timestamptz',false]]),
        ...cols('store_hub_manager_recovery_cases', [['id','uuid',false],['business_id','uuid',false],['requested_manager_user_id','uuid',false],['authorization_path','text',false],['recovery_credential_id','uuid',true],['status','text',false],['proof_reference','text',true],['opened_by_user_id','uuid',true],['decided_by','uuid',true],['decision_reason','text',true],['decided_at','timestamptz',true],['previous_manager_user_id','uuid',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('store_hub_audit_events', [['id','uuid',false],['business_id','uuid',false],['actor_user_id','uuid',true],['action','text',false],['target_type','text',true],['target_id','text',true],['reason','text',true],['request_id','text',true],['metadata','jsonb',false],['created_at','timestamptz',false]]),
        ...cols('businesses', [['id','uuid',false],['display_name','text',false],['status','text',false],['verification_status','text',false]]),
        ...cols('users', [['id','uuid',false],['store_hub_employee_id','text',true],['auth_token_version','int4',false]]),
    ];
    const workforceObjects = objectChecks({
        constraints: [
            ['business_memberships','business_memberships_business_id_fkey','f',['business_id','references businesses(id)','on delete cascade']],
            ['business_memberships','business_memberships_user_id_fkey','f',['user_id','references users(id)','on delete cascade']],
            ['business_memberships','business_memberships_invited_by_fkey','f',['invited_by','references users(id)','on delete set null']],
            ['business_memberships','business_memberships_authority_model_check','c',["authority_model = any (array['legacy'", "'store_hub'"]],
            ['business_memberships','business_memberships_authority_role_check','c',["authority_model = 'legacy'",'business_role = any','owner','staff',"authority_model = 'store_hub'",'manager','seller']],
            ['business_memberships','business_memberships_business_id_user_id_key','u',['business_id','user_id']],
            ['business_memberships','business_memberships_business_id_company_email_key','u',['business_id','company_email']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_account_type_check','c',['manager','seller','delivery_worker']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_status_check','c',['pending','redeemed','expired','revoked']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_business_id_fkey','f',['business_id','references businesses(id)','on delete cascade']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_invited_by_fkey','f',['invited_by','references users(id)','on delete restrict']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_redeemed_by_fkey','f',['redeemed_by','references users(id)','on delete set null']],
            ['store_hub_setup_invitations','store_hub_setup_invitation_valid_window','c',['expires_at > created_at']],
            ['store_hub_setup_invitations','store_hub_setup_invitation_redemption_consistent','c',["status = 'redeemed'",'redeemed_at is not null','redeemed_by is not null',"status <> 'redeemed'",'redeemed_at is null','redeemed_by is null']],
            ['store_hub_setup_invitations','store_hub_setup_invitation_revocation_consistent','c',["status = 'revoked'",'revoked_at is not null',"status <> 'revoked'",'revoked_at is null']],
            ['store_hub_setup_invitations','store_hub_delivery_invitation_phone','c',['account_type','delivery_worker','contact_phone','char_length(contact_phone) >= 5','char_length(contact_phone) <= 40']],
            ['delivery_worker_memberships','delivery_worker_memberships_status_check','c',['pending','active','suspended','revoked']],
            ['delivery_worker_memberships','delivery_worker_membership_phone_length','c',['char_length(contact_phone) >= 5','char_length(contact_phone) <= 40']],
            ['delivery_worker_memberships','delivery_worker_memberships_business_id_fkey','f',['business_id','references businesses(id)','on delete cascade']],
            ['delivery_worker_memberships','delivery_worker_memberships_user_id_fkey','f',['user_id','references users(id)','on delete cascade']],
            ['delivery_worker_memberships','delivery_worker_memberships_created_by_fkey','f',['created_by','references users(id)','on delete set null']],
            ['delivery_worker_memberships','delivery_worker_memberships_business_id_user_id_key','u',['business_id','user_id']],
            ['business_manager_recovery_credentials','business_manager_recovery_credentials_code_hash_key','u',['code_hash']],
            ['business_manager_recovery_credentials','business_manager_recovery_credentials_business_id_fkey','f',['business_id','references businesses(id)','on delete cascade']],
            ['business_manager_recovery_credentials','business_manager_recovery_credentials_created_by_fkey','f',['created_by','references users(id)','on delete set null']],
            ['business_manager_recovery_credentials','business_manager_recovery_credentials_code_version_check','c',['code_version > 0']],
            ['business_manager_recovery_credentials','business_manager_recovery_credential_failed_attempt_count_check','c',['failed_attempt_count >= 0']],
            ['business_manager_recovery_credentials','business_manager_recovery_valid_window','c',['expires_at > created_at']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_authorization_path_check','c',['owner_code','admin_verified_owner']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_status_check','c',['open','approved','rejected','cancelled']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_requested_manager_user_id_fkey','f',['requested_manager_user_id','references users(id)','on delete restrict']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_recovery_credential_id_fkey','f',['recovery_credential_id','references business_manager_recovery_credentials(id)','on delete restrict']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_opened_by_user_id_fkey','f',['opened_by_user_id','references users(id)','on delete set null']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_decided_by_fkey','f',['decided_by','references users(id)','on delete restrict']],
            ['store_hub_manager_recovery_cases','store_hub_manager_recovery_cases_previous_manager_user_id_fkey','f',['previous_manager_user_id','references users(id)','on delete set null']],
            ['store_hub_manager_recovery_cases','store_hub_recovery_case_path_consistent','c',["authorization_path = 'owner_code'",'recovery_credential_id is not null','proof_reference is null',"authorization_path = 'admin_verified_owner'",'recovery_credential_id is null','proof_reference is not null']],
            ['store_hub_manager_recovery_cases','store_hub_recovery_case_decision_consistent','c',["status = 'open'",'decided_by is null','decided_at is null',"status <> 'open'",'decided_by is not null','decided_at is not null']],
            ['users','users_auth_token_version_check','c',['auth_token_version >= 0']],
        ],
        indexes: [
            ['business_memberships','idx_store_hub_one_active_manager_per_business',true,['business_id','authority_model =','business_role =','status =']],
            ['business_memberships','idx_store_hub_membership_email_per_business',true,['business_id','lower(company_email)','authority_model =']],
            ['store_hub_setup_invitations','idx_store_hub_one_pending_invitation_per_recipient',true,['business_id','account_type','lower(email)','status =']],
            ['store_hub_setup_invitations','store_hub_setup_invitations_token_hash_key',true,['token_hash']],
            ['store_hub_setup_invitations','idx_store_hub_setup_invitation_employee_id_unique',true,['employee_id']],
            ['store_hub_setup_invitations','idx_store_hub_setup_invitations_email',false,['lower(email)','status','expires_at']],
            ['store_hub_setup_invitations','idx_store_hub_setup_invitations_business',false,['business_id','status','expires_at']],
            ['delivery_worker_memberships','delivery_worker_memberships_business_id_user_id_key',true,['business_id','user_id']],
            ['delivery_worker_memberships','idx_delivery_worker_membership_email_per_business',true,['business_id','lower(email)']],
            ['delivery_worker_memberships','idx_delivery_worker_memberships_user_status',false,['user_id','status']],
            ['delivery_worker_memberships','idx_delivery_worker_memberships_business_status',false,['business_id','status']],
            ['business_manager_recovery_credentials','business_manager_recovery_credentials_code_hash_key',true,['code_hash']],
            ['business_manager_recovery_credentials','idx_business_manager_recovery_one_current_code',true,['business_id','consumed_at is null','revoked_at is null']],
            ['store_hub_manager_recovery_cases','idx_store_hub_one_open_recovery_case',true,['business_id','status =']],
            ['store_hub_manager_recovery_cases','idx_store_hub_recovery_cases_status',false,['status','created_at']],
            ['store_hub_audit_events','idx_store_hub_audit_business_created',false,['business_id','created_at']],
            ['store_hub_audit_events','idx_store_hub_audit_actor_created',false,['actor_user_id','created_at']],
            ['store_hub_audit_events','idx_store_hub_audit_action_created',false,['action','created_at']],
            ['users','idx_users_email_lower_unique',true,['lower(email)']],
            ['users','idx_users_store_hub_employee_id_unique',true,['store_hub_employee_id']],
        ],
        triggers: [
            ['business_memberships','trg_business_memberships_updated_at','set_updated_at',['before update']],
            ['store_hub_setup_invitations','trg_store_hub_setup_invitations_updated_at','set_updated_at',['before update']],
            ['delivery_worker_memberships','trg_delivery_worker_memberships_updated_at','set_updated_at',['before update']],
            ['store_hub_audit_events','trg_store_hub_audit_events_append_only','reject_store_hub_audit_mutation',['before','delete','update']],
            ['store_hub_manager_recovery_cases','trg_store_hub_recovery_cases_updated_at','set_updated_at',['before update']],
        ],
        functions: [['reject_store_hub_audit_mutation',['store hub audit records are append-only','raise exception']],['set_updated_at',['new.updated_at = now()']]],
    });

    const catalogColumns = [
        ...cols('store_hub_product_catalog', [['id','uuid',false],['business_id','uuid',false],['sku','text',false],['name','text',false],['description','text',true],['category','text',false],['barcode','text',true],['gtin','text',true],['status','text',false],['images','_text',false],['specifications','jsonb',false],['variants','jsonb',false],['stock_quantity','int4',false],['original_price','numeric',true],['discount_percent','int4',false],['final_price','numeric',true],['escrow_fee_percent','numeric',false],['created_by','uuid',true],['updated_by','uuid',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('products', [['id','uuid',false],['business_id','uuid',true],['product_origin','text',false],['catalog_product_id','uuid',true],['escrow_fee','numeric',false]]),
        ...cols('platform_escrow_fee_policy', [['id','int2',false],['fee_percent','numeric',false],['updated_by','uuid',true],['updated_at','timestamptz',false]]),
        ...cols('platform_escrow_fee_audit', [['id','uuid',false],['actor_user_id','uuid',true],['previous_fee_percent','numeric',false],['new_fee_percent','numeric',false],['created_at','timestamptz',false]]),
        ...cols('businesses', [['id','uuid',false]]), ...cols('users', [['id','uuid',false]]),
    ];
    const catalogObjects = objectChecks({
        constraints: [
            ['platform_escrow_fee_policy','platform_escrow_fee_policy_pkey','p',['id']],
            ['platform_escrow_fee_policy','platform_escrow_fee_policy_id_check','c',['id = 1']],
            ['platform_escrow_fee_policy','platform_escrow_fee_policy_fee_percent_check','c',['fee_percent >= 0','fee_percent <= 100']],
            ['platform_escrow_fee_audit','platform_escrow_fee_audit_pkey','p',['id']],
            ['platform_escrow_fee_audit','platform_escrow_fee_audit_actor_user_id_fkey','f',['actor_user_id','references users(id)','on delete set null']],
            ['store_hub_product_catalog','store_hub_product_catalog_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_product_catalog','store_hub_product_catalog_created_by_fkey','f',['created_by','references users(id)','on delete set null']],
            ['store_hub_product_catalog','store_hub_product_catalog_updated_by_fkey','f',['updated_by','references users(id)','on delete set null']],
            ['store_hub_product_catalog','store_hub_product_catalog_sku_check','c',['char_length(btrim(sku)) >= 1','char_length(btrim(sku)) <= 64']],
            ['store_hub_product_catalog','store_hub_product_catalog_name_check','c',['char_length(btrim(name)) >= 1','char_length(btrim(name)) <= 200']],
            ['store_hub_product_catalog','store_hub_product_catalog_category_check','c',['char_length(btrim(category)) >= 1','char_length(btrim(category)) <= 100']],
            ['store_hub_product_catalog','store_hub_product_catalog_barcode_check','c',['barcode is null','char_length(btrim(barcode)) >= 1','char_length(btrim(barcode)) <= 128']],
            ['store_hub_product_catalog','store_hub_product_catalog_gtin_check','c',['gtin is null','gtin ~','[0-9]{8}']],
            ['store_hub_product_catalog','store_hub_product_catalog_status_check','c',['active','inactive']],
            ['store_hub_product_catalog','store_hub_product_catalog_id_business_id_key','u',['id','business_id']],
            ['store_hub_product_catalog','store_hub_product_catalog_pkey','p',['id']],
            ['products','products_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['products','products_business_id_fkey','f',['business_id','businesses','id']],
            ['products','products_origin_check','c',['legacy_seller','store_hub_business','unresolved']],
            ['products','products_origin_business_consistency_check','c',["product_origin = 'store_hub_business'",'business_id is not null','legacy_seller','unresolved','business_id is null']],
            ['products','products_catalog_business_fkey','f',['catalog_product_id','business_id','store_hub_product_catalog','id','business_id']],
        ],
        indexes: [
            ['platform_escrow_fee_audit','idx_platform_escrow_fee_audit_created',false,['created_at DESC']],
            ['store_hub_product_catalog','store_hub_product_catalog_id_business_id_key',true,['id','business_id']],
            ['store_hub_product_catalog','idx_store_hub_product_catalog_business_sku',true,['business_id','lower(btrim(sku))']],
            ['store_hub_product_catalog','idx_store_hub_product_catalog_business_barcode',true,['business_id','btrim(barcode)','barcode is not null']],
            ['store_hub_product_catalog','idx_store_hub_product_catalog_business_gtin',true,['business_id','gtin','gtin is not null']],
            ['store_hub_product_catalog','idx_store_hub_product_catalog_active',false,['business_id','status','lower(name)']],
            ['products','idx_products_business_origin',false,['business_id','product_origin','archived_at','purged_at']],
            ['products','idx_products_catalog_product',false,['catalog_product_id','catalog_product_id is not null']],
        ],
        triggers: [
            ['platform_escrow_fee_audit','trg_platform_escrow_fee_audit_append_only','reject_store_hub_audit_mutation',['before','delete','update']],
            ['store_hub_product_catalog','trg_store_hub_product_catalog_updated_at','set_updated_at',['before update']],
            ['products','trg_products_business_identity_immutable','prevent_product_business_identity_change',['before update of product_origin, business_id']],
            ['products','trg_store_hub_catalog_listing_guard','enforce_store_hub_catalog_listing',['before insert or update of catalog_product_id']],
        ],
        functions: [
            ['reject_store_hub_audit_mutation',['raise exception']],
            ['prevent_product_business_identity_change',['new.product_origin is distinct from old.product_origin','new.business_id is distinct from old.business_id']],
            ['enforce_store_hub_catalog_listing',["new.product_origin = 'store_hub_business'",'new.catalog_product_id is null','catalog_status','new.business_id','active','immutable']],
            ['set_updated_at',['new.updated_at = now()']],
        ],
    });

    // Store Hub-facing dashboard/customer/review/order-read projections from
    // the compatibility Seller repositories. These checks establish only
    // query prerequisites and business-identity structure; they do not prove
    // row-level data completeness, route authorization, or external services.
    const sellerCommerceRelations = ['users', 'products', 'orders', 'order_items', 'reviews'];
    const sellerCommerceColumns = [
        ...cols('users', [['id','uuid',false],['name','text',false],['email','text',true],['phone','text',true],['avatar_url','text',true]]),
        ...cols('products', [['id','uuid',false],['seller_id','uuid',false],['business_id','uuid',true],['product_origin','text',false],['name','text',false],['category','text',false],['stock','int4',false],['is_active','bool',false],['archived_at','timestamptz',true],['purged_at','timestamptz',true],['images','_text',false]]),
        ...cols('orders', [['id','text',false],['buyer_id','uuid',false],['status','text',false],['total','numeric',false],['created_at','timestamptz',false],['updated_at','timestamptz',false],['shipping_address','jsonb',false]]),
        ...cols('order_items', [['id','uuid',false],['order_id','text',false],['product_id','uuid',false],['seller_id','uuid',false],['business_id','uuid',true],['quantity','int4',false],['price','numeric',false],['created_at','timestamptz',false]]),
        ...cols('reviews', [['id','uuid',false],['product_id','uuid',false],['order_id','text',false],['buyer_id','uuid',false],['rating','int2',false],['body','text',true],['created_at','timestamptz',false]]),
    ];
    const sellerCommerceObjects = objectChecks({
        constraints: [
            ['products','products_origin_check','c',["product_origin = any",'legacy_seller','store_hub_business','unresolved']],
            ['products','products_origin_business_consistency_check','c',["product_origin = 'store_hub_business'",'business_id is not null','product_origin = any','legacy_seller','unresolved','business_id is null']],
            ['products','products_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['orders','orders_status_check','c',['pending','payment_held','confirmed','processing','shipped','out_for_delivery','delivered','handover_verified','completed','disputed','cancelled','refunded']],
            ['order_items','order_items_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
            ['order_items','order_items_product_id_fkey','f',['product_id','references products(id)','on delete restrict']],
            ['order_items','order_items_seller_id_fkey','f',['seller_id','references users(id)','on delete restrict']],
            ['order_items','order_items_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['reviews','reviews_rating_check','c',['rating >= 1','rating <= 5']],
            ['reviews','reviews_order_id_product_id_buyer_id_key','u',['order_id','product_id','buyer_id']],
        ],
        indexes: [
            ['products','idx_products_business_origin',false,['business_id','product_origin','archived_at','purged_at']],
            ['order_items','idx_order_items_business_id',false,['business_id','business_id is not null']],
            ['order_items','idx_order_items_order_id',false,['order_id']],
            ['reviews','idx_reviews_product_id',false,['product_id']],
        ],
        triggers: [
            ['products','trg_products_business_identity_immutable','prevent_product_business_identity_change',['before update of product_origin, business_id']],
            ['order_items','trg_order_items_business_id_immutable','reject_order_item_business_id_change',['before update of business_id']],
        ],
        functions: [
            ['prevent_product_business_identity_change',['new.product_origin is distinct from old.product_origin','new.business_id is distinct from old.business_id','raise exception']],
            ['reject_order_item_business_id_change',['new.business_id is distinct from old.business_id','raise exception']],
        ],
    });

    // Compatibility Seller product endpoints return products.* and perform
    // transactional audit writes. Their routes also need the catalog and
    // workforce groups because the SQL joins those domain records.
    const sellerCatalogRelations = ['products', 'store_hub_audit_events'];
    const sellerCatalogColumns = [
        ...cols('products', [
            ['id','uuid',false],['seller_id','uuid',false],['name','text',false],['description','text',true],
            ['category','text',false],['condition','text',false],['condition_note','text',true],['price','numeric',false],
            ['original_price','numeric',true],['seller_currency','text',false],['seller_price','numeric',true],
            ['seller_original_price','numeric',true],['discount','int4',true],['stock','int4',false],
            ['images','_text',false],['specs','jsonb',false],['variants','jsonb',false],['escrow_fee','numeric',false],
            ['is_active','bool',false],['archived_at','timestamptz',true],['archive_expires_at','timestamptz',true],
            ['purged_at','timestamptz',true],['avg_rating','numeric',false],['review_count','int4',false],
            ['sales_count','int4',false],['created_at','timestamptz',false],['updated_at','timestamptz',false],
            ['business_id','uuid',true],['product_origin','text',false],['catalog_product_id','uuid',true],
        ]),
        ...cols('store_hub_audit_events', [
            ['business_id','uuid',false],['actor_user_id','uuid',true],['action','text',false],['target_type','text',true],
            ['target_id','text',true],['request_id','text',true],['metadata','jsonb',false],['created_at','timestamptz',false],
        ]),
    ];
    const sellerCatalogObjects = objectChecks({
        constraints: [
            ['products','products_pkey','p',['id']],
            ['products','products_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['products','products_condition_check','c',['new','used']],
            ['products','products_price_check','c',['price >= 0']],
            ['products','products_original_price_check','c',['original_price is null','original_price >= 0']],
            ['products','products_seller_currency_check','c',["seller_currency = 'php'"]],
            ['products','products_seller_price_check','c',['seller_price is null','seller_price >= 0']],
            ['products','products_seller_original_price_check','c',['seller_original_price is null','seller_original_price >= 0']],
            ['products','products_discount_check','c',['discount is null','discount >= 0','discount <= 100']],
            ['products','products_stock_check','c',['stock >= 0']],
            ['products','products_escrow_fee_check','c',['escrow_fee >= 0']],
            ['products','products_review_count_check','c',['review_count >= 0']],
            ['products','products_sales_count_check','c',['sales_count >= 0']],
            ['products','products_catalog_business_fkey','f',['catalog_product_id','business_id','store_hub_product_catalog','id','business_id']],
            ['store_hub_audit_events','store_hub_audit_events_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_audit_events','store_hub_audit_events_actor_user_id_fkey','f',['actor_user_id','references users(id)','on delete set null']],
        ],
        indexes: [
            ['products','idx_products_business_origin',false,['business_id','product_origin','archived_at','purged_at']],
            ['products','idx_products_catalog_product',false,['catalog_product_id','catalog_product_id is not null']],
            ['store_hub_audit_events','idx_store_hub_audit_business_created',false,['business_id','created_at']],
        ],
        triggers: [
            ['products','trg_products_business_identity_immutable','prevent_product_business_identity_change',['before update of product_origin, business_id']],
            ['products','trg_store_hub_catalog_listing_guard','enforce_store_hub_catalog_listing',['before insert or update of catalog_product_id']],
        ],
        functions: [
            ['prevent_product_business_identity_change',['new.product_origin is distinct from old.product_origin','new.business_id is distinct from old.business_id','raise exception']],
            ['enforce_store_hub_catalog_listing',["new.product_origin = 'store_hub_business'",'new.catalog_product_id is null','catalog_status','active','immutable','raise exception']],
        ],
    });

    const sellerOrderMutationRelations = ['orders', 'order_tracking', 'order_tracking_locations'];
    const sellerOrderMutationColumns = [
        ...cols('orders', [['id','text',false],['status','text',false],['version','int8',false],['updated_at','timestamptz',false]]),
        ...cols('order_tracking', [['id','uuid',false],['order_id','text',false],['status','text',false],['note','text',true],['created_at','timestamptz',false]]),
        ...cols('order_tracking_locations', [['id','uuid',false],['order_id','text',false],['status','text',false],['label','text',true],['latitude','numeric',false],['longitude','numeric',false],['created_at','timestamptz',false]]),
    ];
    // The canonical schema and the Job 2.13 migration use different generated
    // names for the same validated version > 0 invariant. Match the invariant
    // by either known name so a valid production schema does not fail readiness.
    const sellerOrderMutationVersionCheck = constraintWithAliases(
        'orders', ['orders_version_check', 'orders_version_positive'], 'c', ['version > 0']);
    const sellerOrderMutationObjects = objectChecks({
        constraints: [
            ['orders','orders_status_check','c',['pending','payment_held','confirmed']],
            ['order_tracking','order_tracking_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
            ['order_tracking_locations','order_tracking_locations_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
        ],
        indexes: [
            ['order_tracking','idx_order_tracking_order_id',false,['order_id']],
            ['order_tracking_locations','idx_order_tracking_locations_order_id',false,['order_id','created_at']],
        ],
    });

    const sellerMessagingRelations = ['conversations', 'messages', 'users', 'products'];
    const sellerMessagingColumns = [
        ...cols('conversations', [['id','uuid',false],['buyer_id','uuid',false],['seller_id','uuid',false],['product_id','uuid',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('messages', [['id','uuid',false],['conversation_id','uuid',false],['sender_id','uuid',false],['content','text',false],['attachment_url','text',true],['is_read','bool',false],['created_at','timestamptz',false],['updated_at','timestamptz',false],['edited_at','timestamptz',true],['deleted_at','timestamptz',true]]),
        ...cols('users', [['id','uuid',false],['name','text',false],['email','text',true],['avatar_url','text',true]]),
        ...cols('products', [['id','uuid',false],['name','text',false],['images','_text',false],['business_id','uuid',true],['product_origin','text',false]]),
    ];
    const sellerMessagingObjects = objectChecks({
        constraints: [
            ['conversations','conversations_buyer_id_fkey','f',['buyer_id','references users(id)','on delete cascade']],
            ['conversations','conversations_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['conversations','conversations_product_id_fkey','f',['product_id','references products(id)','on delete cascade']],
            ['conversations','conversations_buyer_id_seller_id_product_id_key','u',['buyer_id','seller_id','product_id']],
            ['messages','messages_conversation_id_fkey','f',['conversation_id','references conversations(id)','on delete cascade']],
            ['messages','messages_sender_id_fkey','f',['sender_id','references users(id)','on delete cascade']],
            ['messages','messages_check','c',['length','content','attachment_url is not null']],
        ],
        indexes: [
            ['conversations','idx_conversations_buyer_id',false,['buyer_id','updated_at desc']],
            ['conversations','idx_conversations_seller_id',false,['seller_id','updated_at desc']],
            ['conversations','idx_conversations_product_id',false,['product_id']],
            ['messages','idx_messages_conversation_id',false,['conversation_id','created_at']],
            ['messages','idx_messages_unread',false,['conversation_id','is_read','sender_id']],
            ['messages','idx_messages_sender_id',false,['sender_id','created_at desc']],
            ['products','idx_products_business_origin',false,['business_id','product_origin','archived_at','purged_at']],
        ],
        triggers: [
            ['conversations','trg_conversations_updated_at','set_updated_at',['before update']],
            ['messages','trg_messages_updated_at','set_updated_at',['before update']],
            ['products','trg_products_business_identity_immutable','prevent_product_business_identity_change',['before update of product_origin, business_id']],
        ],
        functions: [
            ['set_updated_at',['new.updated_at = now()']],
            ['prevent_product_business_identity_change',['new.product_origin is distinct from old.product_origin','new.business_id is distinct from old.business_id','raise exception']],
        ],
    });

    // GET /api/seller/wallet reads seller_wallets by seller_id (SELECT *).
    // Payout-destination management, escrow mutations, and their external
    // provider/encryption dependencies remain in the separate PAYOUT group.
    const sellerWalletRelations = ['seller_wallets', 'users'];
    const sellerWalletColumns = [
        ...cols('seller_wallets', [['id','uuid',false],['seller_id','uuid',false],['available_balance','numeric',false],['held_balance','numeric',false],['released_balance','numeric',false],['refunded_balance','numeric',false],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('users', [['id','uuid',false]]),
    ];
    const sellerWalletObjects = objectChecks({
        constraints: [
            ['seller_wallets','seller_wallets_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['seller_wallets','seller_wallets_seller_id_key','u',['seller_id']],
            ['seller_wallets','seller_wallets_available_balance_check','c',['available_balance >= 0::numeric']],
            ['seller_wallets','seller_wallets_held_balance_check','c',['held_balance >= 0::numeric']],
            ['seller_wallets','seller_wallets_released_balance_check','c',['released_balance >= 0::numeric']],
            ['seller_wallets','seller_wallets_refunded_balance_check','c',['refunded_balance >= 0::numeric']],
        ],
        indexes: [
            ['seller_wallets','idx_seller_wallets_seller_id',false,['seller_id']],
        ],
        triggers: [
            ['seller_wallets','trg_seller_wallets_updated_at','set_updated_at',['before update']],
        ],
        functions: [
            ['set_updated_at',['new.updated_at = now()']],
        ],
    });

    const payoutColumns = [
        ...cols('store_hub_payout_destinations', [['id','uuid',false],['business_id','uuid',false],['version','int4',false],['method','text',false],['account_holder_name','text',false],['provider','text',false],['account_identifier_encrypted','text',false],['account_identifier_last4','text',false],['currency','text',false],['status','text',false],['verification_reason','text',true],['verified_by','uuid',true],['verified_at','timestamptz',true],['is_current','bool',false],['submitted_by','uuid',false],['request_id','uuid',false],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('store_hub_payout_change_requests', [['id','uuid',false],['business_id','uuid',false],['requested_by','uuid',false],['reason','text',false],['status','text',false],['reviewed_by','uuid',true],['review_reason','text',true],['reviewed_at','timestamptz',true],['completed_destination_id','uuid',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('store_hub_payout_events', [['id','uuid',false],['business_id','uuid',false],['actor_id','uuid',true],['event_type','text',false],['target_id','uuid',false],['reason','text',true],['request_id','text',true],['created_at','timestamptz',false]]),
        ...cols('businesses', [['id','uuid',false]]), ...cols('users', [['id','uuid',false]]),
    ];
    const payoutObjects = objectChecks({
        constraints: [
            ['store_hub_payout_destinations','store_hub_payout_destinations_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_submitted_by_fkey','f',['submitted_by','references users(id)','on delete restrict']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_verified_by_fkey','f',['verified_by','references users(id)','on delete set null']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_version_check','c',['version > 0']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_method_check','c',["method = 'bank_account'"]],
            ['store_hub_payout_destinations','store_hub_payout_destinations_account_holder_name_check','c',['char_length(account_holder_name) >= 2','char_length(account_holder_name) <= 120']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_provider_check','c',['char_length(provider) >= 2','char_length(provider) <= 100']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_account_identifier_last4_check','c',['char_length(account_identifier_last4) = 4']],
            ['store_hub_payout_destinations','store_hub_payout_destinations_currency_check','c',["currency = 'php'"]],
            ['store_hub_payout_destinations','store_hub_payout_destinations_status_check','c',['submitted','verified','rejected','superseded']],
            ['store_hub_payout_destinations','store_hub_payout_destination_current_status_check','c',["status = 'verified'",'is_current']],
            ['store_hub_payout_destinations','store_hub_payout_destination_review_fields_check','c',['verified_by is null','verified_at is null','verified_by is not null','verified_at is not null']],
            ['store_hub_payout_destinations','store_hub_payout_destination_request_fkey','f',['request_id','store_hub_payout_change_requests','id']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_requested_by_fkey','f',['requested_by','references users(id)','on delete restrict']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_reviewed_by_fkey','f',['reviewed_by','references users(id)','on delete restrict']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_completed_destination_id_fkey','f',['completed_destination_id','references store_hub_payout_destinations(id)','on delete restrict']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_reason_check','c',['char_length(reason) >= 10','char_length(reason) <= 500']],
            ['store_hub_payout_change_requests','store_hub_payout_change_requests_status_check','c',['open','approved','declined','completed']],
            ['store_hub_payout_change_requests','store_hub_payout_change_request_review_fields_check','c',["status = 'open'",'reviewed_by is null','reviewed_at is null','approved','declined','completed','reviewed_by is not null','reviewed_at is not null']],
            ['store_hub_payout_change_requests','store_hub_payout_change_request_completion_check','c',["status = 'completed'",'completed_destination_id is not null']],
            ['store_hub_payout_events','store_hub_payout_events_business_id_fkey','f',['business_id','references businesses(id)','on delete restrict']],
            ['store_hub_payout_events','store_hub_payout_events_actor_id_fkey','f',['actor_id','references users(id)','on delete set null']],
            ['store_hub_payout_events','store_hub_payout_events_event_type_check','c',['change_requested','change_request_reviewed','destination_submitted','destination_verified','destination_rejected','destination_superseded']],
        ],
        indexes: [
            ['store_hub_payout_destinations','store_hub_payout_destinations_business_id_version_key',true,['business_id','version']],
            ['store_hub_payout_destinations','idx_store_hub_payout_destination_request',true,['request_id']],
            ['store_hub_payout_destinations','idx_store_hub_one_current_payout_destination',true,['business_id','is_current = true']],
            ['store_hub_payout_destinations','idx_store_hub_payout_history',false,['business_id','version desc']],
            ['store_hub_payout_change_requests','idx_store_hub_one_open_payout_change_request',true,['business_id','status = any']],
            ['store_hub_payout_change_requests','idx_store_hub_payout_requests_business',false,['business_id','status','created_at']],
            ['store_hub_payout_events','idx_store_hub_payout_events_business',false,['business_id','created_at']],
        ],
        triggers: [
            ['store_hub_payout_destinations','trg_store_hub_payout_destinations_updated_at','set_updated_at',['before update']],
            ['store_hub_payout_change_requests','trg_store_hub_payout_requests_updated_at','set_updated_at',['before update']],
            ['store_hub_payout_events','trg_store_hub_payout_events_immutable','prevent_store_hub_payout_event_mutation',['before','delete','update']],
        ],
        functions: [['prevent_store_hub_payout_event_mutation',['store hub payout events are append-only','raise exception']],['set_updated_at',['new.updated_at = now()']]],
    });

    // Store Hub Seller verification/trust surface (compatibility Seller
    // routes). The guarded routes are submit, status, detail, resubmit, and
    // the Seller trust-score read. Submit/resubmit also schedule the async
    // trust recalculation, which reads order/dispute metrics and writes
    // trust/badge/risk/notification records; those query structures are
    // declared below. Private document storage and encryption/key-management
    // configuration are external dependencies, not schema checks.
    const sellerVerificationRelations = ['seller_verifications', 'verification_documents', 'verification_logs',
        'trust_scores', 'trust_score_history', 'seller_badges', 'seller_risk_flags', 'notifications',
        'users', 'businesses', 'orders', 'order_items', 'disputes', 'seller_onboarding_applications'];

    const sellerVerificationColumns = [
        ...cols('seller_verifications', [
            ['id','uuid',false],['seller_id','uuid',false],['status','text',false],
            ['submission_date','timestamptz',false],['review_date','timestamptz',true],
            ['reviewed_by','uuid',true],['rejection_reason','text',true],
            ['additional_info_request','text',true],['suspension_reason','text',true],
            ['reinstatement_reason','text',true],['expiration_date','timestamptz',true],
            ['government_id_type','text',true],['government_id_url','text',true],
            ['selfie_url','text',true],['business_permit_url','text',true],
            ['store_name','text',true],['store_description','text',true],
            ['contact_phone','text',true],['contact_email','text',true],
            ['bank_name','text',true],['bank_account_number','text',true],
            ['gcash_number','text',true],['created_at','timestamptz',false],
            ['updated_at','timestamptz',false],
        ]),
        ...cols('verification_documents', [
            ['id','uuid',false],['verification_id','uuid',false],['document_type','text',false],
            ['file_url','text',false],['s3_key','text',true],['storage_key','text',true],
            ['file_name','text',true],['file_size','int4',true],['mime_type','text',true],
            ['status','text',false],['rejection_note','text',true],['created_at','timestamptz',false],
        ]),
        ...cols('verification_logs', [
            ['id','uuid',false],['verification_id','uuid',false],['action','text',false],
            ['performed_by','uuid',true],['note','text',true],['previous_status','text',true],
            ['new_status','text',true],['created_at','timestamptz',false],
        ]),
        ...cols('trust_scores', [
            ['id','uuid',false],['seller_id','uuid',false],['score','int4',false],
            ['category','text',false],['verification_score','int4',false],
            ['account_age_score','int4',false],['order_completion_score','int4',false],
            ['delivery_success_score','int4',false],['customer_rating_score','int4',false],
            ['dispute_history_score','int4',false],['refund_frequency_score','int4',false],
            ['response_time_score','int4',false],['cancellation_rate_score','int4',false],
            ['last_calculated_at','timestamptz',false],['calculation_version','int4',false],
            ['created_at','timestamptz',false],['updated_at','timestamptz',false],
        ]),
        ...cols('trust_score_history', [
            ['id','uuid',false],['seller_id','uuid',false],['previous_score','int4',true],
            ['new_score','int4',false],['previous_category','text',true],['new_category','text',false],
            ['change_reason','text',true],['triggered_by','text',true],['created_at','timestamptz',false],
        ]),
        ...cols('seller_badges', [
            ['id','uuid',false],['seller_id','uuid',false],['badge_type','text',false],
            ['awarded_at','timestamptz',false],['expires_at','timestamptz',true],
            ['is_active','bool',false],['criteria_snapshot','jsonb',true],
        ]),
        ...cols('seller_risk_flags', [
            ['id','uuid',false],['seller_id','uuid',false],['flag_type','text',false],
            ['severity','text',false],['description','text',true],['evidence','jsonb',true],
            ['status','text',false],['resolved_by','uuid',true],['resolved_at','timestamptz',true],
            ['resolution_note','text',true],['created_at','timestamptz',false],['updated_at','timestamptz',false],
        ]),
        ...cols('notifications', [
            ['id','uuid',false],['user_id','uuid',false],['type','text',false],
            ['title','text',false],['message','text',false],['data','jsonb',true],
            ['is_read','bool',false],['read_at','timestamptz',true],['created_at','timestamptz',false],
        ]),
        ...cols('users', [
            ['id','uuid',false],['role','text',false],['verification_status','text',true],
            ['seller_can_sell','bool',false],['trust_score','int4',true],['trust_category','text',true],
            ['response_time_avg','int4',true],['avg_rating','numeric',false],
            ['created_at','timestamptz',false],['updated_at','timestamptz',false],
        ]),
        ...cols('businesses', [
            ['id','uuid',false],['seller_account_id','uuid',true],
            ['verification_status','text',false],['status','text',false],['updated_at','timestamptz',false],
        ]),
        ...cols('orders', [['id','text',false],['status','text',false],['estimated_delivery_date','timestamptz',true],['updated_at','timestamptz',false]]),
        ...cols('order_items', [['order_id','text',false],['seller_id','uuid',false]]),
        ...cols('disputes', [['id','uuid',false],['order_id','text',false],['seller_id','uuid',false],['status','text',false]]),
        ...cols('seller_onboarding_applications', [['seller_id','uuid',false]]),
    ];

    const sellerVerificationObjects = objectChecks({
        constraints: [
            ['seller_verifications','seller_verifications_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['seller_verifications','seller_verifications_reviewed_by_fkey','f',['reviewed_by','references users(id)','on delete set null']],
            ['seller_verifications','seller_verifications_status_check','c',['unverified','incomplete','pending','submitted','under_review','verified','rejected','needs_resubmission','suspended']],
            ['verification_documents','verification_documents_verification_id_fkey','f',['verification_id','references seller_verifications(id)','on delete cascade']],
            ['verification_documents','verification_documents_document_type_check','c',['government_id','selfie','business_permit','business_registration','tax_document','proof_of_address','authorization_document','store_photo','additional_compliance','other']],
            ['verification_documents','verification_documents_status_check','c',['pending','submitted','under_review','approved','verified','rejected','needs_resubmission','suspended']],
            ['verification_logs','verification_logs_verification_id_fkey','f',['verification_id','references seller_verifications(id)','on delete cascade']],
            ['verification_logs','verification_logs_performed_by_fkey','f',['performed_by','references users(id)','on delete set null']],
            ['verification_logs','verification_logs_action_check','c',['submitted','approved','rejected','suspended','request_info','resubmitted','expired','unsuspended','under_review','needs_resubmission','payout_reviewed']],
            ['trust_scores','trust_scores_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['trust_scores','trust_scores_seller_id_key','u',['seller_id']],
            ['trust_scores','trust_scores_score_check','c',['score >= 0','score <= 100']],
            ['trust_scores','trust_scores_category_check','c',['excellent','good','moderate','risky','high_risk']],
            ['trust_score_history','trust_score_history_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['seller_badges','seller_badges_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['seller_badges','seller_badges_badge_type_check','c',['verified_seller','top_seller','trusted_seller','fast_responder','high_volume','rising_star']],
            ['seller_badges','seller_badges_seller_id_badge_type_key','u',['seller_id','badge_type']],
            ['seller_risk_flags','seller_risk_flags_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['seller_risk_flags','seller_risk_flags_resolved_by_fkey','f',['resolved_by','references users(id)','on delete set null']],
            ['seller_risk_flags','seller_risk_flags_flag_type_check','c',['high_refund_rate','frequent_disputes','multiple_complaints','suspicious_reviews','suspicious_transactions','account_flag','rapid_price_changes','fake_stock','fake_evidence','collusion_attempt','seller_fraud']],
            ['seller_risk_flags','seller_risk_flags_severity_check','c',['low','medium','high','critical']],
            ['seller_risk_flags','seller_risk_flags_status_check','c',['open','investigating','resolved','dismissed']],
            ['notifications','notifications_user_id_fkey','f',['user_id','references users(id)','on delete cascade']],
            ['notifications','notifications_type_check','c',['verification_submitted','verification_approved','verification_rejected','trust_score_changed','badge_earned','badge_lost','risk_warning','verification_expiring','info_requested','message','general']],
            ['businesses','businesses_seller_account_id_fkey','f',['seller_account_id','references users(id)','on delete set null']],
            ['orders','orders_status_check','c',['pending','payment_held','confirmed','processing','shipped','out_for_delivery','delivered','handover_verified','completed','disputed','cancelled','refunded']],
            ['order_items','order_items_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
            ['order_items','order_items_seller_id_fkey','f',['seller_id','references users(id)','on delete restrict']],
            ['disputes','disputes_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
            ['disputes','disputes_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
        ],
        indexes: [
            ['seller_verifications','idx_seller_verifications_seller_id',false,['seller_id']],
            ['seller_verifications','idx_seller_verifications_status',false,['status']],
            ['verification_documents','idx_verification_documents_verification_id',false,['verification_id']],
            ['verification_logs','idx_verification_logs_verification_id',false,['verification_id']],
            ['trust_scores','idx_trust_scores_seller_id',false,['seller_id']],
            ['trust_score_history','idx_trust_score_history_seller_id',false,['seller_id']],
            ['seller_badges','idx_seller_badges_seller_id',false,['seller_id']],
            ['seller_risk_flags','idx_seller_risk_flags_seller_id',false,['seller_id']],
            ['seller_risk_flags','idx_seller_risk_flags_status',false,['status']],
            ['notifications','idx_notifications_user_id',false,['user_id']],
            ['notifications','idx_notifications_is_read',false,['user_id','is_read']],
            ['businesses','idx_businesses_seller_account',false,['seller_account_id']],
            ['orders','idx_orders_status',false,['status']],
            ['order_items','idx_order_items_seller_id',false,['seller_id']],
            ['disputes','idx_disputes_seller_id',false,['seller_id']],
        ],
    });

    // Store Hub Seller dispute surface: the seven guarded user routes (list,
    // details, evidence read, evidence upload, seller response, message, and
    // appeal). Escrow freeze/refund, trust-score adjustment, order-status
    // writes, and buyer risk flags belong to the buyer-create and
    // admin-resolution paths, which are outside this group. Private evidence
    // storage is an external dependency, not a schema check. The seller
    // response and appeal writes fire the dispute status-log trigger, so that
    // trigger/function and the status-log projection are declared here.
    const sellerDisputeRelations = ['disputes', 'orders', 'users', 'dispute_evidence',
        'dispute_messages', 'dispute_status_logs', 'dispute_resolutions', 'dispute_appeals'];

    const sellerDisputeColumns = [
        ...cols('disputes', [
            ['id','uuid',false],['order_id','text',false],['buyer_id','uuid',false],['seller_id','uuid',false],
            ['status','text',false],['category','text',false],['description','text',false],
            ['requested_resolution','text',false],['seller_response','text',true],['seller_response_note','text',true],
            ['seller_response_deadline','timestamptz',true],['admin_id','uuid',true],['resolution_note','text',true],
            ['resolved_by','uuid',true],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('orders', [['id','text',false],['total','numeric',false]]),
        ...cols('users', [['id','uuid',false],['name','text',false]]),
        ...cols('dispute_evidence', [
            ['id','uuid',false],['dispute_id','uuid',false],['uploaded_by','uuid',false],['file_url','text',false],
            ['file_type','text',false],['file_size','int4',false],['s3_key','text',true],['created_at','timestamptz',false]]),
        ...cols('dispute_messages', [
            ['id','uuid',false],['dispute_id','uuid',false],['sender_id','uuid',false],['message','text',false],
            ['is_internal_note','bool',false],['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
        ...cols('dispute_status_logs', [
            ['id','uuid',false],['dispute_id','uuid',false],['old_status','text',true],['new_status','text',false],
            ['changed_by','uuid',true],['note','text',true],['created_at','timestamptz',false]]),
        ...cols('dispute_resolutions', [
            ['id','uuid',false],['dispute_id','uuid',false],['resolution_type','text',false],
            ['decision_summary','text',false],['evidence_considered','text',true],['admin_notes','text',true],
            ['refund_amount','numeric',true],['resolved_by','uuid',false],['created_at','timestamptz',false]]),
        ...cols('dispute_appeals', [
            ['id','uuid',false],['dispute_id','uuid',false],['submitted_by','uuid',false],
            ['appeal_reason','text',false],['written_justification','text',false],['status','text',false],
            ['final_decision_note','text',true],['reviewed_by','uuid',true],
            ['created_at','timestamptz',false],['updated_at','timestamptz',false]]),
    ];

    const sellerDisputeObjects = objectChecks({
        constraints: [
            ['disputes','disputes_order_id_fkey','f',['order_id','references orders(id)','on delete cascade']],
            ['disputes','disputes_buyer_id_fkey','f',['buyer_id','references users(id)','on delete cascade']],
            ['disputes','disputes_seller_id_fkey','f',['seller_id','references users(id)','on delete cascade']],
            ['disputes','disputes_admin_id_fkey','f',['admin_id','references users(id)','on delete set null']],
            ['disputes','disputes_resolved_by_fkey','f',['resolved_by','references users(id)','on delete set null']],
            ['disputes','disputes_status_check','c',['open','under_review','waiting_for_seller_response','investigation','resolution_pending','resolved','closed','appealed']],
            ['disputes','disputes_category_check','c',['wrong_item','damaged_product','missing_product','counterfeit_product','incomplete_order','seller_misrepresentation','item_not_received','unauthorized_transaction','other']],
            ['disputes','disputes_seller_response_check','c',['seller_response is null','accept_claim','reject_claim','submit_evidence','offer_partial_refund','offer_full_refund','provide_explanation']],
            ['dispute_evidence','dispute_evidence_dispute_id_fkey','f',['dispute_id','references disputes(id)','on delete cascade']],
            ['dispute_evidence','dispute_evidence_uploaded_by_fkey','f',['uploaded_by','references users(id)','on delete cascade']],
            ['dispute_messages','dispute_messages_dispute_id_fkey','f',['dispute_id','references disputes(id)','on delete cascade']],
            ['dispute_messages','dispute_messages_sender_id_fkey','f',['sender_id','references users(id)','on delete cascade']],
            ['dispute_status_logs','dispute_status_logs_dispute_id_fkey','f',['dispute_id','references disputes(id)','on delete cascade']],
            ['dispute_status_logs','dispute_status_logs_changed_by_fkey','f',['changed_by','references users(id)','on delete set null']],
            ['dispute_resolutions','dispute_resolutions_dispute_id_key','u',['dispute_id']],
            ['dispute_resolutions','dispute_resolutions_resolution_type_check','c',['buyer_wins','seller_wins','partial_settlement','replacement_approved','mutual_agreement','administrative_override']],
            ['dispute_resolutions','dispute_resolutions_refund_amount_check','c',['refund_amount >= 0::numeric']],
            ['dispute_resolutions','dispute_resolutions_resolved_by_fkey','f',['resolved_by','references users(id)','on delete restrict']],
            ['dispute_appeals','dispute_appeals_dispute_id_fkey','f',['dispute_id','references disputes(id)','on delete cascade']],
            ['dispute_appeals','dispute_appeals_submitted_by_fkey','f',['submitted_by','references users(id)','on delete cascade']],
            ['dispute_appeals','dispute_appeals_reviewed_by_fkey','f',['reviewed_by','references users(id)','on delete set null']],
            ['dispute_appeals','dispute_appeals_status_check','c',['submitted','in_review','approved','rejected','closed']],
        ],
        indexes: [
            ['disputes','idx_disputes_buyer_id',false,['buyer_id']],
            ['disputes','idx_disputes_seller_id',false,['seller_id']],
            ['disputes','idx_disputes_created_at',false,['created_at desc']],
            ['dispute_evidence','idx_dispute_evidence_dispute_id',false,['dispute_id']],
            ['dispute_messages','idx_dispute_messages_dispute_id',false,['dispute_id','created_at']],
            ['dispute_status_logs','idx_dispute_status_logs_dispute_id',false,['dispute_id','created_at desc']],
            ['dispute_appeals','idx_dispute_appeals_dispute_id',false,['dispute_id']],
        ],
        triggers: [
            ['disputes','trg_disputes_updated_at','set_updated_at',['before update']],
            ['disputes','trg_log_dispute_status','log_dispute_status_change',['after update']],
        ],
        functions: [
            ['set_updated_at',['new.updated_at = now()']],
            ['log_dispute_status_change',['insert into dispute_status_logs','new.status is distinct from old.status']],
        ],
    });

    const deliveryManagementRelations = [
        'delivery_tasks', 'delivery_assignments', 'delivery_operational_audit',
        'delivery_command_idempotency', 'delivery_capabilities', 'delivery_evidence_retention',
        'delivery_evidence', 'orders', 'users', 'businesses', 'business_memberships',
        'delivery_worker_memberships',
    ];

    const deliveryManagementColumns = [
        ...cols('delivery_tasks', [
            ['id', 'uuid', false], ['business_id', 'uuid', false], ['order_id', 'text', false],
            ['obligation_key', 'text', false], ['status', 'text', false], ['version', 'int8', false],
            ['created_by', 'uuid', true], ['started_at', 'timestamptz', true], ['completed_at', 'timestamptz', true],
            ['terminal_at', 'timestamptz', true], ['terminal_reason', 'varchar', true],
            ['created_at', 'timestamptz', false], ['updated_at', 'timestamptz', false],
        ]),
        ...cols('delivery_assignments', [
            ['id', 'uuid', false], ['task_id', 'uuid', false], ['business_id', 'uuid', false],
            ['actor_subject_type', 'text', false], ['actor_user_id', 'uuid', true],
            ['provider_id', 'uuid', true], ['provider_subject_id', 'uuid', true],
            ['provider_relationship_id', 'uuid', true], ['provider_authorization_id', 'uuid', true],
            ['is_primary', 'bool', false], ['status', 'text', false], ['created_by', 'uuid', true],
            ['assigned_at', 'timestamptz', true], ['accepted_at', 'timestamptz', true],
            ['closed_at', 'timestamptz', true], ['reason', 'varchar', true],
            ['decline_contact_phone', 'text', true], ['predecessor_assignment_id', 'uuid', true],
            ['version', 'int8', false], ['created_at', 'timestamptz', false], ['updated_at', 'timestamptz', false],
        ]),
        ...cols('delivery_operational_audit', [
            ['id', 'uuid', false], ['event_type', 'varchar', false], ['actor_subject_type', 'text', false],
            ['actor_user_id', 'uuid', true], ['provider_subject_id', 'uuid', true],
            ['business_id', 'uuid', true], ['task_id', 'uuid', true], ['assignment_id', 'uuid', true],
            ['attempt_id', 'uuid', true], ['order_id', 'text', true], ['command_type', 'varchar', true],
            ['idempotency_key_hash', 'bpchar', true], ['fingerprint_hash', 'bpchar', true],
            ['prior_state', 'varchar', true], ['resulting_state', 'varchar', true],
            ['reason', 'varchar', true], ['correlation_id', 'varchar', true],
            ['governance_context', 'jsonb', false], ['created_at', 'timestamptz', false],
        ]),
        ...cols('delivery_command_idempotency', [
            ['id', 'uuid', false], ['actor_subject_type', 'text', false], ['actor_user_id', 'uuid', true],
            ['provider_subject_id', 'uuid', true], ['command_type', 'varchar', false],
            ['idempotency_key_hash', 'bpchar', false], ['task_id', 'uuid', true],
            ['assignment_id', 'uuid', true], ['business_id', 'uuid', true],
            ['request_fingerprint', 'bpchar', false], ['replay_command_data', 'jsonb', false],
            ['reservation_owner_token_hash', 'bpchar', false], ['reservation_version', 'int8', false],
            ['lease_expires_at', 'timestamptz', false], ['updated_at', 'timestamptz', false],
            ['status', 'text', false], ['result_reference', 'jsonb', true],
            ['result_payload', 'jsonb', true], ['created_at', 'timestamptz', false],
            ['completed_at', 'timestamptz', true], ['expires_at', 'timestamptz', false],
        ]),
        ...cols('delivery_capabilities', [
            ['id', 'uuid', false], ['business_id', 'uuid', false], ['user_id', 'uuid', false],
            ['status', 'text', false], ['version', 'int8', false],
        ]),
        ...cols('delivery_evidence_retention', [
            ['evidence_id', 'uuid', false], ['state', 'text', false], ['retain_until', 'timestamptz', false],
            ['attempt_count', 'int4', false], ['next_attempt_at', 'timestamptz', true],
            ['last_error_class', 'varchar', true], ['disposed_at', 'timestamptz', true],
            ['updated_at', 'timestamptz', false],
        ]),
        ...cols('delivery_evidence', [
            ['id', 'uuid', false], ['task_id', 'uuid', false],
        ]),
        ...cols('orders', [['id', 'text', false]]),
        ...cols('users', [
            ['id', 'uuid', false], ['name', 'text', false], ['email', 'text', true],
            ['role', 'text', false], ['deleted_at', 'timestamptz', true],
        ]),
        ...cols('businesses', [
            ['id', 'uuid', false], ['status', 'text', false], ['verification_status', 'text', false],
        ]),
        ...cols('business_memberships', [
            ['business_id', 'uuid', false], ['user_id', 'uuid', false], ['company_email', 'text', false],
            ['authority_model', 'text', false], ['business_role', 'text', false], ['status', 'text', false],
        ]),
        ...cols('delivery_worker_memberships', [
            ['business_id', 'uuid', false], ['user_id', 'uuid', false], ['email', 'text', false],
            ['contact_phone', 'text', false], ['status', 'text', false],
        ]),
    ];

    const deliveryManagementObjects = objectChecks({
        constraints: [
            ['delivery_tasks', 'delivery_tasks_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['delivery_tasks', 'delivery_tasks_order_id_fkey', 'f', ['order_id', 'references orders(id)', 'on delete restrict']],
            ['delivery_tasks', 'delivery_tasks_created_by_fkey', 'f', ['created_by', 'references users(id)', 'on delete restrict']],
            ['delivery_tasks', 'delivery_tasks_obligation_key_check', 'c', ["obligation_key = 'standard_delivery'"]],
            ['delivery_tasks', 'delivery_tasks_status_check', 'c', ['not_started', 'in_progress', 'failed', 'completed', 'returned', 'cancelled']],
            ['delivery_tasks', 'delivery_tasks_version_check', 'c', ['version > 0']],
            ['delivery_tasks', 'delivery_tasks_terminal_reason_check', 'c', ['terminal_reason is null', 'char_length(btrim(terminal_reason', '1024']],
            ['delivery_tasks', 'delivery_tasks_order_id_obligation_key_key', 'u', ['order_id', 'obligation_key']],
            ['delivery_tasks', 'delivery_tasks_id_business_id_key', 'u', ['id', 'business_id']],

            ['delivery_assignments', 'delivery_assignments_task_id_business_id_fkey', 'f', ['task_id', 'business_id', 'references delivery_tasks(id, business_id)', 'on delete restrict']],
            ['delivery_assignments', 'delivery_assignments_actor_user_id_fkey', 'f', ['actor_user_id', 'references users(id)', 'on delete restrict']],
            ['delivery_assignments', 'delivery_assignments_created_by_fkey', 'f', ['created_by', 'references users(id)', 'on delete restrict']],
            ['delivery_assignments', 'delivery_assignments_predecessor_assignment_id_task_id_bus_fkey', 'f', ['predecessor_assignment_id', 'task_id', 'business_id', 'references delivery_assignments(id, task_id, business_id)', 'on delete restrict']],
            ['delivery_assignments', 'delivery_assignments_id_task_id_business_id_key', 'u', ['id', 'task_id', 'business_id']],
            ['delivery_assignments', 'delivery_assignments_actor_subject_type_check', 'c', ['internal_user', 'external_provider']],
            ['delivery_assignments', 'delivery_assignments_status_check', 'c', ['proposed', 'assigned', 'accepted', 'declined', 'revoked', 'reassigned', 'cancelled', 'closed']],
            ['delivery_assignments', 'delivery_assignments_version_check', 'c', ['version > 0']],
            ['delivery_assignments', 'delivery_assignments_reason_check', 'c', ['reason is null', 'char_length(btrim(reason', '1024']],
            ['delivery_assignments', 'delivery_assignment_decline_contact_phone_check', 'c', ['decline_contact_phone is null', 'status = \'declined\'', 'char_length(btrim(decline_contact_phone)) >= 5', 'char_length(btrim(decline_contact_phone)) <= 40']],

            ['delivery_operational_audit', 'delivery_operational_audit_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['delivery_operational_audit', 'delivery_operational_audit_task_id_fkey', 'f', ['task_id', 'references delivery_tasks(id)', 'on delete restrict']],
            ['delivery_operational_audit', 'delivery_operational_audit_assignment_id_fkey', 'f', ['assignment_id', 'references delivery_assignments(id)', 'on delete restrict']],
            ['delivery_operational_audit', 'delivery_operational_audit_actor_user_id_fkey', 'f', ['actor_user_id', 'references users(id)', 'on delete restrict']],
            ['delivery_operational_audit', 'delivery_operational_audit_order_id_fkey', 'f', ['order_id', 'references orders(id)', 'on delete restrict']],
            ['delivery_operational_audit', 'delivery_operational_audit_event_type_check', 'c', ['event_type', '^[a-z][a-z0-9_]{1,63}$']],
            ['delivery_operational_audit', 'delivery_operational_audit_actor_subject_type_check', 'c', ['internal_user', 'external_provider_subject', 'system', 'governed_admin']],
            ['delivery_operational_audit', 'delivery_operational_audit_governance_context_check', 'c', ['octet_length(governance_context::text) <= 8192']],

            ['delivery_command_idempotency', 'delivery_command_idempotency_actor_user_id_fkey', 'f', ['actor_user_id', 'references users(id)', 'on delete restrict']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_task_id_fkey', 'f', ['task_id', 'references delivery_tasks(id)', 'on delete restrict']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_assignment_id_fkey', 'f', ['assignment_id', 'references delivery_assignments(id)', 'on delete restrict']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_command_type_check', 'c', ['command_type', '^[a-z][a-z0-9_]{1,63}$']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_idempotency_key_hash_check', 'c', ['idempotency_key_hash', '^[0-9a-f]{64}$']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_request_fingerprint_check', 'c', ['request_fingerprint', '^[0-9a-f]{64}$']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_reservation_owner_token_hash_check', 'c', ['reservation_owner_token_hash', '^[0-9a-f]{64}$']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_reservation_version_check', 'c', ['reservation_version > 0']],
            ['delivery_command_idempotency', 'delivery_command_idempotency_status_check', 'c', ['processing', 'succeeded', 'failed_retryable', 'failed_final']],

            ['delivery_capabilities', 'delivery_capabilities_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['delivery_capabilities', 'delivery_capabilities_user_id_fkey', 'f', ['user_id', 'references users(id)', 'on delete restrict']],
            ['delivery_capabilities', 'delivery_capabilities_status_check', 'c', ['active', 'suspended', 'revoked']],
            ['delivery_capabilities', 'delivery_capabilities_version_check', 'c', ['version > 0']],
            ['delivery_capabilities', 'delivery_capabilities_id_business_id_user_id_key', 'u', ['id', 'business_id', 'user_id']],

            ['delivery_evidence_retention', 'delivery_evidence_retention_evidence_id_fkey', 'f', ['evidence_id', 'references delivery_evidence(id)', 'on delete restrict']],
            ['delivery_evidence_retention', 'delivery_evidence_retention_state_check', 'c', ['retained', 'disposition_pending', 'disposed', 'disposition_failed']],
            ['delivery_evidence_retention', 'delivery_evidence_retention_attempt_count_check', 'c', ['attempt_count >= 0', 'attempt_count <= 8']],

            ['delivery_worker_memberships', 'delivery_worker_memberships_status_check', 'c', ['pending', 'active', 'suspended', 'revoked']],
            ['delivery_worker_memberships', 'delivery_worker_memberships_business_id_user_id_key', 'u', ['business_id', 'user_id']],
        ],
        indexes: [
            ['delivery_tasks', 'idx_delivery_tasks_business_status', false, ['business_id', 'status', 'created_at desc']],
            ['delivery_tasks', 'idx_delivery_tasks_order_status', false, ['order_id', 'status']],
            ['delivery_assignments', 'idx_delivery_assignment_active_primary', true, ['task_id', 'is_primary', 'proposed', 'assigned', 'accepted']],
            ['delivery_assignments', 'idx_delivery_assignment_single_accepted', true, ['task_id', "status = 'accepted'"]],
            ['delivery_assignments', 'idx_delivery_assignment_one_successor', true, ['predecessor_assignment_id']],
            ['delivery_assignments', 'idx_delivery_assignments_task_state', false, ['task_id', 'status', 'created_at']],
            ['delivery_assignments', 'idx_delivery_assignments_actor', false, ['actor_user_id', 'status']],
            ['delivery_operational_audit', 'idx_delivery_operational_audit_task', false, ['task_id', 'created_at desc']],
            ['delivery_operational_audit', 'idx_delivery_operational_audit_order', false, ['order_id', 'created_at desc']],
            ['delivery_command_idempotency', 'idx_delivery_idempotency_internal_scope', true, ['actor_subject_type', 'actor_user_id', 'command_type', 'idempotency_key_hash']],
            ['delivery_command_idempotency', 'idx_delivery_idempotency_recovery', false, ['lease_expires_at', 'updated_at', 'processing', 'failed_retryable']],
            ['delivery_capabilities', 'idx_delivery_capabilities_current', true, ['business_id', 'user_id', "status <> 'revoked'"]],
            ['delivery_capabilities', 'idx_delivery_capabilities_user_status', false, ['user_id', 'status', 'business_id']],
            ['delivery_capabilities', 'idx_delivery_capabilities_business_status', false, ['business_id', 'status', 'updated_at desc']],
            ['delivery_evidence_retention', 'idx_delivery_evidence_retention_due', false, ['retain_until', 'next_attempt_at']],
            ['delivery_worker_memberships', 'idx_delivery_worker_memberships_user_status', false, ['user_id', 'status']],
            ['delivery_worker_memberships', 'idx_delivery_worker_memberships_business_status', false, ['business_id', 'status']],
        ],
        triggers: [
            ['delivery_tasks', 'trg_delivery_task_identity_immutable', 'reject_delivery_task_identity_change', ['before update of business_id, order_id, obligation_key']],
            ['delivery_operational_audit', 'trg_delivery_operational_audit_append_only', 'reject_delivery_audit_mutation', ['before delete or update']],
        ],
        functions: [
            ['reject_delivery_task_identity_change', ['delivery task identity is immutable']],
            ['reject_delivery_audit_mutation', ['delivery audit records are append-only']],
        ],
    });

    // Delivery evidence reads and writes use the workflow schema plus its
    // attempt, retention, legal-hold, and access-audit records. These checks
    // establish schema availability only; authorization and private object
    // storage remain enforced by the service and route middleware.
    const deliveryEvidenceRelations = [
        'delivery_attempts', 'delivery_evidence', 'delivery_evidence_retention',
        'delivery_evidence_legal_holds', 'delivery_evidence_access_audit',
        'delivery_provider_subjects',
    ];
    const deliveryEvidenceColumns = [
        ...cols('delivery_attempts', [
            ['id', 'uuid', false], ['task_id', 'uuid', false], ['assignment_id', 'uuid', false],
            ['business_id', 'uuid', false], ['attempt_number', 'int4', false],
            ['outcome', 'text', false],
        ]),
        ...cols('delivery_evidence', [
            ['id', 'uuid', false], ['attempt_id', 'uuid', false], ['task_id', 'uuid', false],
            ['business_id', 'uuid', false], ['kind', 'text', false], ['content_type', 'text', true],
            ['size_bytes', 'int8', true], ['sha256', 'bpchar', true], ['object_key', 'varchar', true],
            ['note', 'text', true], ['captured_at', 'timestamptz', false], ['created_at', 'timestamptz', false],
        ]),
        ...cols('delivery_evidence_legal_holds', [
            ['evidence_id', 'uuid', false], ['status', 'text', false],
        ]),
        ...cols('orders', [['buyer_id', 'uuid', false]]),
        ...cols('delivery_evidence_access_audit', [
            ['id', 'uuid', false], ['evidence_id', 'uuid', false], ['business_id', 'uuid', false],
            ['actor_subject_type', 'text', false], ['actor_user_id', 'uuid', true],
            ['provider_subject_id', 'uuid', true], ['action', 'text', false], ['outcome', 'text', false],
            ['request_id', 'varchar', true], ['correlation_id', 'varchar', true],
            ['ip_address', 'inet', true], ['user_agent', 'varchar', true], ['created_at', 'timestamptz', false],
        ]),
    ];
    const deliveryEvidenceObjects = objectChecks({
        constraints: [
            ['delivery_attempts', ['delivery_attempts_task_id_attempt_number_key', 'delivery_attempts_task_attempt_number_key'], 'u', ['task_id', 'attempt_number'], 'delivery_attempts_task_id_attempt_number_key'],
            ['delivery_attempts', 'delivery_attempts_id_task_id_business_id_key', 'u', ['id', 'task_id', 'business_id']],
            ['delivery_attempts', 'delivery_attempts_assignment_id_task_id_business_id_fkey', 'f', ['assignment_id', 'task_id', 'business_id', 'references delivery_assignments(id, task_id, business_id)', 'on delete restrict']],
            ['delivery_attempts', 'delivery_attempts_outcome_check', 'c', ['succeeded', 'failed', 'returned', 'cancelled']],
            ['delivery_attempts', 'delivery_attempts_actor_subject_type_check', 'c', ['internal_user', 'external_provider']],
            ['delivery_attempts', 'delivery_attempts_check', 'c', ['actor_user_id is not null', 'provider_subject_id is null', 'actor_user_id is null', 'provider_subject_id is not null']],
            ['delivery_evidence', 'delivery_evidence_attempt_id_task_id_business_id_fkey', 'f', ['attempt_id', 'task_id', 'business_id', 'references delivery_attempts(id, task_id, business_id)', 'on delete restrict']],
            ['delivery_evidence', 'delivery_evidence_kind_check', 'c', ['photo', 'signature_reference', 'note']],
            ['delivery_evidence', 'delivery_evidence_check', 'c', ['kind = \'note\'', 'kind <> \'note\'', 'sha256', 'object_key']],
            ['delivery_evidence_retention', 'delivery_evidence_retention_evidence_id_fkey', 'f', ['evidence_id', 'references delivery_evidence(id)', 'on delete restrict']],
            ['delivery_evidence_legal_holds', 'delivery_evidence_legal_holds_evidence_id_fkey', 'f', ['evidence_id', 'references delivery_evidence(id)', 'on delete restrict']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_evidence_id_fkey', 'f', ['evidence_id', 'references delivery_evidence(id)', 'on delete restrict']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_actor_user_id_fkey', 'f', ['actor_user_id', 'references users(id)', 'on delete restrict']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_provider_subject_id_fkey', 'f', ['provider_subject_id', 'references delivery_provider_subjects(id)', 'on delete restrict']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_actor_subject_type_check', 'c', ['internal_user', 'governed_admin', 'external_provider_subject']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_check', 'c', ['actor_user_id is not null', 'provider_subject_id is null', 'actor_user_id is null', 'provider_subject_id is not null']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_action_check', 'c', ['read', 'submit', 'disposition']],
            ['delivery_evidence_access_audit', 'delivery_evidence_access_audit_outcome_check', 'c', ['allowed', 'denied', 'failed']],
        ],
        indexes: [
            ['delivery_attempts', 'idx_delivery_attempts_task_finalized', false, ['task_id', 'finalized_at desc']],
            ['delivery_evidence', 'idx_delivery_evidence_attempt', false, ['attempt_id', 'created_at']],
            ['delivery_evidence', 'idx_delivery_evidence_business', false, ['business_id', 'created_at desc']],
            ['delivery_evidence_legal_holds', 'idx_delivery_evidence_active_legal_hold', true, ['evidence_id', "status = 'active'"]],
            ['delivery_evidence_access_audit', 'idx_delivery_evidence_access_audit_item', false, ['evidence_id', 'created_at desc']],
        ],
        triggers: [
            ['delivery_attempts', 'trg_delivery_attempts_immutable', 'reject_delivery_attempt_mutation', ['before update or delete']],
            ['delivery_evidence', 'trg_delivery_evidence_bounds', 'enforce_delivery_evidence_bounds', ['before insert or update or delete']],
            ['delivery_evidence_access_audit', 'trg_delivery_evidence_access_audit_append_only', 'reject_delivery_audit_mutation', ['before update or delete']],
        ],
        functions: [
            ['reject_delivery_attempt_mutation', ['delivery_attempts are immutable and append-only']],
            ['enforce_delivery_evidence_bounds', ['delivery_evidence is immutable and append-only', 'existing_count >= 10', 'existing_bytes + new_bytes > 26214400']],
            ['reject_delivery_audit_mutation', ['delivery audit records are append-only']],
        ],
    });

    const accountTransitionsRelations = [
        'store_hub_account_transition_cases',
        'store_hub_account_transition_case_events',
    ];
    const accountTransitionsColumns = [
        ...cols('store_hub_account_transition_cases', [
            ['id', 'uuid', false],
            ['dataset_id', 'text', false],
            ['inventory_run_id', 'text', false],
            ['inventory_query_sha256', 'text', false],
            ['source_revision', 'text', false],
            ['schema_revision', 'text', false],
            ['provenance', 'text', false],
            ['scope_reference', 'text', false],
            ['inventory_case_key', 'text', false],
            ['subject_user_id', 'uuid', false],
            ['business_id', 'uuid', true],
            ['target_relationship_type', 'text', false],
            ['inventory_disposition', 'text', false],
            ['inventory_reason_codes', '_text', false],
            ['evidence_references', 'jsonb', false],
            ['primary_outcome', 'text', true],
            ['primary_rationale', 'text', true],
            ['primary_reviewer_id', 'uuid', true],
            ['primary_authority_reference', 'text', true],
            ['primary_conflict_check', 'text', true],
            ['primary_decided_at', 'timestamptz', true],
            ['appeal_requested', 'bool', false],
            ['appeal_reason', 'text', true],
            ['appeal_evidence_references', 'jsonb', false],
            ['appeal_reviewer_id', 'uuid', true],
            ['appeal_authority_reference', 'text', true],
            ['appeal_conflict_check', 'text', true],
            ['appeal_outcome', 'text', true],
            ['appeal_rationale', 'text', true],
            ['appeal_decided_at', 'timestamptz', true],
            ['status', 'text', false],
            ['account_unchanged', 'bool', false],
            ['created_by', 'uuid', false],
            ['created_at', 'timestamptz', false],
            ['updated_at', 'timestamptz', false],
        ]),
        ...cols('store_hub_account_transition_case_events', [
            ['id', 'uuid', false],
            ['case_id', 'uuid', false],
            ['actor_user_id', 'uuid', false],
            ['event_type', 'text', false],
            ['authority_reference', 'text', true],
            ['event_metadata', 'jsonb', false],
            ['created_at', 'timestamptz', false],
        ]),
    ];
    const accountTransitionsObjects = objectChecks({
        constraints: [
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_pkey', 'p', ['id']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_subject_user_id_fkey', 'f', ['subject_user_id', 'references users(id)', 'on delete restrict']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_business_id_fkey', 'f', ['business_id', 'references businesses(id)', 'on delete restrict']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_primary_reviewer_id_fkey', 'f', ['primary_reviewer_id', 'references users(id)', 'on delete restrict']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_appeal_reviewer_id_fkey', 'f', ['appeal_reviewer_id', 'references users(id)', 'on delete restrict']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_created_by_fkey', 'f', ['created_by', 'references users(id)', 'on delete restrict']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_account_unchanged_check', 'c', ['account_unchanged = true']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_check2', 'c', ['appeal_reviewer_id is null', 'appeal_reviewer_id <> primary_reviewer_id']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_check4', 'c', ['primary_reviewer_id is null', 'primary_reviewer_id <> subject_user_id']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition_cases_check5', 'c', ['appeal_reviewer_id is null', 'appeal_reviewer_id <> subject_user_id']],
            ['store_hub_account_transition_cases', 'store_hub_account_transition__dataset_id_inventory_run_id_i_key', 'u', ['dataset_id', 'inventory_run_id', 'inventory_case_key']],
            ['store_hub_account_transition_case_events', 'store_hub_account_transition_case_events_pkey', 'p', ['id']],
            ['store_hub_account_transition_case_events', 'store_hub_account_transition_case_events_case_id_fkey', 'f', ['case_id', 'references store_hub_account_transition_cases(id)', 'on delete restrict']],
            ['store_hub_account_transition_case_events', 'store_hub_account_transition_case_events_actor_user_id_fkey', 'f', ['actor_user_id', 'references users(id)', 'on delete restrict']],
        ],
        indexes: [
            ['store_hub_account_transition_cases', 'idx_store_hub_transition_cases_status_created', false, ['status', 'created_at', 'id']],
            ['store_hub_account_transition_cases', 'idx_store_hub_transition_cases_subject', false, ['subject_user_id', 'created_at desc']],
            ['store_hub_account_transition_case_events', 'idx_store_hub_transition_case_events_case', false, ['case_id', 'created_at', 'id']],
        ],
        triggers: [
            ['store_hub_account_transition_cases', 'trg_store_hub_transition_cases_updated_at', 'set_updated_at', ['before update']],
            ['store_hub_account_transition_case_events', 'trg_store_hub_transition_events_append_only', 'prevent_store_hub_transition_event_mutation', ['before', 'delete', 'update']],
        ],
        functions: [
            ['prevent_store_hub_transition_event_mutation', ['store hub account-transition case events are append-only']],
        ],
    });

    const deliveryWorkflowChecks = [
        ...deliveryManagementRelations.map(relation), ...deliveryManagementColumns, ...deliveryManagementObjects,
    ];
    const deliveryEvidenceChecks = [
        ...deliveryWorkflowChecks,
        ...deliveryEvidenceRelations.map(relation), ...deliveryEvidenceColumns, ...deliveryEvidenceObjects,
    ];
    const deliveryEvidenceCheckIds = new Set();
    const uniqueDeliveryEvidenceChecks = deliveryEvidenceChecks.filter((check) => {
        if (deliveryEvidenceCheckIds.has(check.id)) return false;
        deliveryEvidenceCheckIds.add(check.id);
        return true;
    });

    return {
        REGISTRATION: { checks: [...registrationRelations.map(relation), ...registrationColumns, ...registrationObjects] },
        WORKFORCE: { checks: [...workforceRelations.map(relation), ...workforceColumns, ...workforceObjects] },
        CATALOG: { checks: [...catalogRelations.map(relation), ...catalogColumns, ...catalogObjects] },
        PAYOUT: { checks: [...payoutRelations.map(relation), ...payoutColumns, ...payoutObjects] },
        ACCOUNT_TRANSITIONS: { checks: [...accountTransitionsRelations.map(relation), ...accountTransitionsColumns, ...accountTransitionsObjects] },
        // Each compatibility surface stays independently UNKNOWN until its
        // own repository-query contract has been inventoried and verified.
        SELLER_COMMERCE: { checks: [...sellerCommerceRelations.map(relation), ...sellerCommerceColumns, ...sellerCommerceObjects] },
        SELLER_CATALOG: { checks: [...sellerCatalogRelations.map(relation), ...sellerCatalogColumns, ...sellerCatalogObjects] },
        SELLER_ORDER_MUTATION: { checks: [...sellerOrderMutationRelations.map(relation), ...sellerOrderMutationColumns, sellerOrderMutationVersionCheck, ...sellerOrderMutationObjects] },
        SELLER_MESSAGING: { checks: [...sellerMessagingRelations.map(relation), ...sellerMessagingColumns, ...sellerMessagingObjects] },
        SELLER_WALLET: { checks: [...sellerWalletRelations.map(relation), ...sellerWalletColumns, ...sellerWalletObjects] },
        SELLER_VERIFICATION: { checks: [...sellerVerificationRelations.map(relation), ...sellerVerificationColumns, ...sellerVerificationObjects] },
        SELLER_DISPUTES: { checks: [...sellerDisputeRelations.map(relation), ...sellerDisputeColumns, ...sellerDisputeObjects] },
        DELIVERY_MANAGEMENT: { checks: [...deliveryManagementRelations.map(relation), ...deliveryManagementColumns, ...deliveryManagementObjects] },
        // Delivery worker execution reads and mutates the same task,
        // assignment, worker-membership, business, order and evidence schema
        // as management. Keep the schema contract complete for both surfaces;
        // runtime capability gates remain separately enforced by services.
        DELIVERY_EXECUTION: { checks: [...deliveryManagementRelations.map(relation), ...deliveryManagementColumns, ...deliveryManagementObjects] },
        DELIVERY_EVIDENCE: { checks: uniqueDeliveryEvidenceChecks },
    };
}

module.exports = { createStoreHubReadinessContracts };
