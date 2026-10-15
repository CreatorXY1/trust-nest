'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StoreHubReadiness, requireFeatureReadiness, requireStoreHubFeatureReadiness,
    requireStoreHubFeaturesReadiness } = require('../storeHubReadiness.cjs');
const { createStoreHubReadinessContracts } = require('../storeHubReadinessContracts.cjs');

function fakePool({ failAt = null } = {}) {
    const calls = [];
    return {
        calls,
        async connect() {
            return {
                async query(sql) {
                    calls.push(String(sql));
                    if (String(sql) === failAt) {
                        const error = new Error('sensitive raw database detail');
                        error.code = '42501';
                        error.detail = 'private detail';
                        throw error;
                    }
                    return { rows: [] };
                },
                release() { calls.push('RELEASE'); },
            };
        },
    };
}

test('readiness runs only declared checks inside a read-only transaction and caches PASS', async () => {
    const db = fakePool();
    const logs = [];
    const readiness = new StoreHubReadiness({
        db,
        groups: { CATALOG: { checks: [{ id: 'catalog-check-1', run: async () => true }] } },
        logger: (event) => logs.push(event),
        now: () => 1_000,
    });
    assert.equal(readiness.get('CATALOG').status, 'UNKNOWN');
    assert.equal((await readiness.check('CATALOG')).status, 'PASS');
    assert.deepEqual(db.calls, ['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', 'SET LOCAL statement_timeout = 2000', 'ROLLBACK', 'RELEASE']);
    assert.equal((await readiness.check('CATALOG')).status, 'PASS');
    assert.equal(db.calls.length, 4, 'fresh PASS should be cached');
    assert.equal(logs[0].event, 'store_hub_readiness_check');
    assert.equal(Object.hasOwn(logs[0], 'error'), false);
});

test('a failed check is FAIL; inspection error is UNKNOWN and sensitive details are not logged', async () => {
    const failed = new StoreHubReadiness({
        db: fakePool(), groups: { CATALOG: { checks: [{ id: 'missing-index', run: async () => false }] } },
    });
    assert.equal((await failed.check('CATALOG')).status, 'FAIL');

    const logs = [];
    const db = fakePool({ failAt: 'SELECT secret' });
    const unknown = new StoreHubReadiness({
        db,
        groups: { CATALOG: { checks: [{ id: 'catalog-inspection', run: async (client) => {
            await client.query('SELECT secret');
            return true;
        } }] } },
        logger: (event) => logs.push(event),
    });
    assert.equal((await unknown.check('CATALOG')).status, 'UNKNOWN');
    assert.equal(logs[0].category, 'PERMISSION_DENIED');
    assert.equal(JSON.stringify(logs).includes('private detail'), false);
    assert.equal(JSON.stringify(logs).includes('SELECT secret'), false);
});

test('an absent or empty contract stays UNKNOWN and route middleware fails closed with a generic response', async () => {
    const readiness = new StoreHubReadiness({ db: fakePool(), groups: { CATALOG: { checks: [] } } });
    assert.equal((await readiness.check('CATALOG')).status, 'UNKNOWN');
    const middleware = requireFeatureReadiness(readiness, 'CATALOG');
    const response = { statusCode: 200, body: null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    let nextCalled = false;
    await middleware({}, response, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.body, {
        code: 'FEATURE_NOT_READY', retryable: true,
        message: 'This feature is temporarily unavailable. Please try again later.',
    });
});

test('Delivery execution and evidence groups declare their schema prerequisites', () => {
    const groups = createStoreHubReadinessContracts();
    for (const group of ['DELIVERY_EXECUTION', 'DELIVERY_EVIDENCE']) {
        assert.ok(groups[group].checks.length > 0, `${group} must not remain UNKNOWN due to an empty contract`);
    }
    const evidenceIds = new Set(groups.DELIVERY_EVIDENCE.checks.map((check) => check.id));
    for (const required of [
        'relation:delivery_attempts', 'relation:delivery_evidence_access_audit',
        'column:delivery_evidence.attempt_id', 'column:orders.buyer_id',
        'constraint:delivery_evidence.delivery_evidence_attempt_id_task_id_business_id_fkey',
        'constraint:delivery_attempts.delivery_attempts_task_id_attempt_number_key',
        'trigger:trg_delivery_evidence_bounds',
    ]) assert.equal(evidenceIds.has(required), true,
        `missing Delivery evidence readiness prerequisite: ${required}`);
});

test('delivery trigger contracts compare PostgreSQL event bits without depending on printed event order', async () => {
    const checks = createStoreHubReadinessContracts().DELIVERY_EVIDENCE.checks;
    for (const [id, expectedOperations] of [
        ['trigger:trg_delivery_attempts_immutable', 24],
        ['trigger:trg_delivery_evidence_bounds', 28],
        ['trigger:trg_delivery_evidence_access_audit_append_only', 24],
    ]) {
        const check = checks.find((item) => item.id === id);
        assert.ok(check, `missing trigger contract ${id}`);
        let query;
        const outcome = await check.run({ async query(sql, values) {
            query = { sql: String(sql), values };
            return { rows: [{ ok: true }] };
        } });
        assert.equal(outcome, true);
        assert.match(query.sql, /t\.tgtype & 60/);
        assert.equal(query.values[3], expectedOperations);
        assert.equal(query.values[4], 2, 'delivery guards run BEFORE');
        assert.deepEqual(query.values[5], []);
    }
});

test('SELLER_COMMERCE declares all core query structures and immutable business identity checks', () => {
    const commerce = createStoreHubReadinessContracts().SELLER_COMMERCE.checks;
    const ids = new Set(commerce.map((check) => check.id));
    for (const required of [
        'relation:users', 'relation:products', 'relation:orders', 'relation:order_items', 'relation:reviews',
        'column:products.business_id', 'column:products.product_origin', 'column:order_items.business_id',
        'column:reviews.body', 'constraint:products.products_origin_business_consistency_check',
        'constraint:order_items.order_items_business_id_fkey', 'index:idx_products_business_origin',
        'index:idx_order_items_business_id', 'trigger:trg_products_business_identity_immutable',
        'trigger:trg_order_items_business_id_immutable',
    ]) assert.equal(ids.has(required), true, `missing Store Hub commerce readiness prerequisite: ${required}`);
    assert.ok(commerce.length >= 50, 'the group must include its declared columns and object checks');
});

test('SELLER_CATALOG declares the full product projection and governed write prerequisites', () => {
    const catalog = createStoreHubReadinessContracts().SELLER_CATALOG.checks;
    const ids = new Set(catalog.map((check) => check.id));
    for (const required of [
        'relation:products', 'relation:store_hub_audit_events', 'column:products.catalog_product_id',
        'column:products.seller_currency', 'column:products.specs', 'column:products.variants',
        'column:products.purged_at', 'column:store_hub_audit_events.request_id',
        'constraint:products.products_catalog_business_fkey', 'index:idx_products_catalog_product',
        'trigger:trg_products_business_identity_immutable', 'trigger:trg_store_hub_catalog_listing_guard',
    ]) assert.equal(ids.has(required), true, `missing Seller Catalog readiness prerequisite: ${required}`);
    assert.ok(catalog.length >= 50, 'the group must include the full product projection and write checks');
});

test('CATALOG recognizes the PostgreSQL text[] type for catalog images', async () => {
    const check = createStoreHubReadinessContracts().CATALOG.checks
        .find((item) => item.id === 'column:store_hub_product_catalog.images');
    assert.ok(check, 'catalog image column must be part of the readiness contract');

    let parameters;
    const result = await check.run({
        async query(_sql, values) {
            parameters = values;
            return { rows: [{ ok: values[2] === '_text' && values[3] === false }] };
        },
    });

    assert.equal(result, true);
    assert.deepEqual(parameters, ['store_hub_product_catalog', 'images', '_text', false]);
});

test('SELLER_ORDER_MUTATION declares version fencing and atomic tracking prerequisites', () => {
    const mutation = createStoreHubReadinessContracts().SELLER_ORDER_MUTATION.checks;
    const ids = new Set(mutation.map((check) => check.id));
    for (const required of [
        'relation:orders', 'relation:order_tracking', 'relation:order_tracking_locations',
        'column:orders.version', 'column:orders.status', 'constraint:orders.orders_version_check',
        'constraint:orders.orders_status_check', 'constraint:order_tracking.order_tracking_order_id_fkey',
        'index:idx_order_tracking_order_id', 'index:idx_order_tracking_locations_order_id',
    ]) assert.equal(ids.has(required), true, `missing Seller order mutation readiness prerequisite: ${required}`);
    assert.ok(mutation.length >= 20, 'the group must include order-state and both tracking projections');
});

test('SELLER_MESSAGING declares conversation, message, and business-scope prerequisites', () => {
    const messaging = createStoreHubReadinessContracts().SELLER_MESSAGING.checks;
    const ids = new Set(messaging.map((check) => check.id));
    for (const required of [
        'relation:conversations', 'relation:messages', 'relation:users', 'relation:products',
        'column:conversations.product_id', 'column:messages.attachment_url', 'column:messages.edited_at',
        'column:products.business_id', 'column:products.product_origin',
        'constraint:conversations.conversations_buyer_id_seller_id_product_id_key',
        'constraint:messages.messages_check', 'index:idx_messages_conversation_id',
        'index:idx_products_business_origin', 'trigger:trg_conversations_updated_at',
        'trigger:trg_messages_updated_at', 'trigger:trg_products_business_identity_immutable',
    ]) assert.equal(ids.has(required), true, `missing Store Hub messaging prerequisite: ${required}`);
    assert.ok(messaging.length >= 45, 'the group must include the query projection and integrity checks');
});

test('SELLER_WALLET declares the wallet projection and balance-integrity prerequisites', () => {
    const wallet = createStoreHubReadinessContracts().SELLER_WALLET.checks;
    const ids = new Set(wallet.map((check) => check.id));
    for (const required of [
        'relation:seller_wallets', 'relation:users',
        'column:seller_wallets.id', 'column:seller_wallets.seller_id',
        'column:seller_wallets.available_balance', 'column:seller_wallets.held_balance',
        'column:seller_wallets.released_balance', 'column:seller_wallets.refunded_balance',
        'column:seller_wallets.created_at', 'column:seller_wallets.updated_at', 'column:users.id',
        'constraint:seller_wallets.seller_wallets_seller_id_fkey',
        'constraint:seller_wallets.seller_wallets_seller_id_key',
        'constraint:seller_wallets.seller_wallets_available_balance_check',
        'constraint:seller_wallets.seller_wallets_held_balance_check',
        'constraint:seller_wallets.seller_wallets_released_balance_check',
        'constraint:seller_wallets.seller_wallets_refunded_balance_check',
        'index:idx_seller_wallets_seller_id',
        'trigger:trg_seller_wallets_updated_at', 'function:set_updated_at',
    ]) assert.equal(ids.has(required), true, `missing Seller wallet readiness prerequisite: ${required}`);
    assert.equal(wallet.length >= 20, true, 'the group must include the full wallet projection and integrity checks');
});

test('SELLER_VERIFICATION declares the verification, trust, and recalculation prerequisites', () => {
    const verification = createStoreHubReadinessContracts().SELLER_VERIFICATION.checks;
    const ids = new Set(verification.map((check) => check.id));
    for (const required of [
        'relation:seller_verifications', 'relation:verification_documents', 'relation:verification_logs',
        'relation:trust_scores', 'relation:trust_score_history', 'relation:seller_badges',
        'relation:seller_risk_flags', 'relation:notifications', 'relation:users', 'relation:businesses',
        'relation:orders', 'relation:order_items', 'relation:disputes', 'relation:seller_onboarding_applications',
        'column:seller_verifications.suspension_reason', 'column:seller_verifications.reinstatement_reason',
        'column:verification_documents.storage_key', 'column:verification_logs.action',
        'column:trust_scores.category', 'column:trust_score_history.new_score',
        'column:seller_badges.criteria_snapshot', 'column:seller_risk_flags.flag_type',
        'column:notifications.type', 'column:users.trust_category', 'column:businesses.seller_account_id',
        'column:orders.estimated_delivery_date', 'column:order_items.seller_id', 'column:disputes.status',
        'column:seller_onboarding_applications.seller_id',
        'constraint:seller_verifications.seller_verifications_status_check',
        'constraint:verification_documents.verification_documents_document_type_check',
        'constraint:verification_logs.verification_logs_action_check',
        'constraint:trust_scores.trust_scores_seller_id_key',
        'constraint:seller_badges.seller_badges_seller_id_badge_type_key',
        'constraint:notifications.notifications_type_check',
        'index:idx_trust_scores_seller_id', 'index:idx_trust_score_history_seller_id',
        'index:idx_seller_badges_seller_id', 'index:idx_seller_risk_flags_status',
        'index:idx_notifications_user_id', 'index:idx_businesses_seller_account',
        'index:idx_order_items_seller_id', 'index:idx_disputes_seller_id',
    ]) assert.equal(ids.has(required), true, `missing Seller verification readiness prerequisite: ${required}`);
    assert.ok(verification.length >= 170, 'the group must include the verification, trust, and recalculation projections');
});

test('SELLER_DISPUTES declares the dispute, evidence, message, resolution, and appeal prerequisites', () => {
    const disputes = createStoreHubReadinessContracts().SELLER_DISPUTES.checks;
    const ids = new Set(disputes.map((check) => check.id));
    for (const required of [
        'relation:disputes', 'relation:orders', 'relation:users', 'relation:dispute_evidence',
        'relation:dispute_messages', 'relation:dispute_status_logs', 'relation:dispute_resolutions',
        'relation:dispute_appeals',
        'column:disputes.status', 'column:disputes.seller_response', 'column:disputes.seller_response_deadline',
        'column:disputes.resolution_note', 'column:orders.total', 'column:users.name',
        'column:dispute_evidence.s3_key', 'column:dispute_evidence.file_size',
        'column:dispute_messages.is_internal_note', 'column:dispute_status_logs.new_status',
        'column:dispute_resolutions.refund_amount', 'column:dispute_resolutions.resolved_by',
        'column:dispute_appeals.status', 'column:dispute_appeals.written_justification',
        'constraint:disputes.disputes_order_id_fkey', 'constraint:disputes.disputes_seller_id_fkey',
        'constraint:disputes.disputes_status_check', 'constraint:disputes.disputes_seller_response_check',
        'constraint:dispute_resolutions.dispute_resolutions_dispute_id_key',
        'constraint:dispute_resolutions.dispute_resolutions_resolution_type_check',
        'constraint:dispute_appeals.dispute_appeals_status_check',
        'index:idx_disputes_seller_id', 'index:idx_disputes_buyer_id', 'index:idx_dispute_evidence_dispute_id',
        'index:idx_dispute_messages_dispute_id', 'index:idx_dispute_appeals_dispute_id',
        'trigger:trg_disputes_updated_at', 'trigger:trg_log_dispute_status',
        'function:set_updated_at', 'function:log_dispute_status_change',
    ]) assert.equal(ids.has(required), true, `missing Seller disputes readiness prerequisite: ${required}`);
    assert.ok(disputes.length >= 100, 'the group must include the full dispute surface projections and integrity checks');
});

test('DELIVERY_MANAGEMENT declares the task, assignment, audit, idempotency, capability, and retention prerequisites', () => {
    const delivery = createStoreHubReadinessContracts().DELIVERY_MANAGEMENT.checks;
    const ids = new Set(delivery.map((check) => check.id));
    for (const required of [
        'relation:delivery_tasks', 'relation:delivery_assignments', 'relation:delivery_operational_audit',
        'relation:delivery_command_idempotency', 'relation:delivery_capabilities', 'relation:delivery_evidence_retention',
        'relation:delivery_evidence', 'relation:orders', 'relation:users', 'relation:businesses',
        'relation:business_memberships', 'relation:delivery_worker_memberships',
        'column:delivery_tasks.status', 'column:delivery_tasks.obligation_key', 'column:delivery_tasks.terminal_reason',
        'column:delivery_assignments.status', 'column:delivery_assignments.actor_subject_type',
        'column:delivery_assignments.decline_contact_phone', 'column:delivery_assignments.predecessor_assignment_id',
        'column:delivery_operational_audit.event_type', 'column:delivery_operational_audit.governance_context',
        'column:delivery_command_idempotency.request_fingerprint', 'column:delivery_command_idempotency.reservation_owner_token_hash',
        'column:delivery_capabilities.status', 'column:delivery_evidence_retention.retain_until',
        'column:orders.id', 'column:users.name', 'column:businesses.verification_status',
        'column:business_memberships.authority_model', 'column:delivery_worker_memberships.contact_phone',
        'constraint:delivery_tasks.delivery_tasks_business_id_fkey', 'constraint:delivery_tasks.delivery_tasks_obligation_key_check',
        'constraint:delivery_tasks.delivery_tasks_status_check', 'constraint:delivery_tasks.delivery_tasks_terminal_reason_check',
        'constraint:delivery_assignments.delivery_assignments_task_id_business_id_fkey',
        'constraint:delivery_assignments.delivery_assignments_status_check',
        'constraint:delivery_assignments.delivery_assignment_decline_contact_phone_check',
        'constraint:delivery_operational_audit.delivery_operational_audit_event_type_check',
        'constraint:delivery_command_idempotency.delivery_command_idempotency_status_check',
        'constraint:delivery_capabilities.delivery_capabilities_status_check',
        'constraint:delivery_evidence_retention.delivery_evidence_retention_state_check',
        'constraint:delivery_worker_memberships.delivery_worker_memberships_status_check',
        'index:idx_delivery_tasks_business_status', 'index:idx_delivery_assignment_active_primary',
        'index:idx_delivery_assignment_single_accepted', 'index:idx_delivery_assignment_one_successor',
        'index:idx_delivery_operational_audit_task', 'index:idx_delivery_idempotency_internal_scope',
        'index:idx_delivery_capabilities_current', 'index:idx_delivery_evidence_retention_due',
        'index:idx_delivery_worker_memberships_user_status',
        'trigger:trg_delivery_task_identity_immutable', 'trigger:trg_delivery_operational_audit_append_only',
        'function:reject_delivery_task_identity_change', 'function:reject_delivery_audit_mutation',
    ]) assert.equal(ids.has(required), true, `missing Delivery Management readiness prerequisite: ${required}`);
    assert.ok(delivery.length >= 180, 'the group must include the full delivery management surface projections and integrity checks');
});

test('dependent Store Hub routes require every readiness group while legacy traffic bypasses only the Store Hub gate', async () => {
    const checked = [];
    const readiness = { async check(group) {
        checked.push(group);
        return { status: group === 'CATALOG' ? 'PASS' : 'UNKNOWN' };
    } };
    const gate = requireStoreHubFeaturesReadiness(readiness, ['CATALOG', 'WORKFORCE', 'SELLER_CATALOG']);
    const res = { statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; } };
    let next = 0;
    await gate({ authTokenPayload: { storeHub: true } }, res, () => { next += 1; });
    assert.equal(res.statusCode, 503);
    assert.deepEqual(checked.sort(), ['CATALOG', 'SELLER_CATALOG', 'WORKFORCE']);
    assert.equal(next, 0, 'a PASS for only one dependency must not allow the Store Hub route');
    await gate({ authTokenPayload: { storeHub: false } }, res, () => { next += 1; });
    assert.equal(next, 1, 'legacy Seller requests retain the prior route behavior');
});

test('same-group concurrent checks share one in-flight metadata inspection', async () => {
    const db = fakePool();
    let complete;
    let calls = 0;
    const readiness = new StoreHubReadiness({ db, groups: { CATALOG: { checks: [{ id: 'wait', run: async () => {
        calls += 1;
        await new Promise((resolve) => { complete = resolve; });
        return true;
    } }] } } });
    const first = readiness.check('CATALOG');
    const second = readiness.check('CATALOG');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
    complete();
    assert.deepEqual((await Promise.all([first, second])).map((item) => item.status), ['PASS', 'PASS']);
});

test('expired PASS is not served after a failed or incompatible refresh', async () => {
    let now = 10_000;
    let valid = true;
    const readiness = new StoreHubReadiness({ db: fakePool(), now: () => now,
        groups: { CATALOG: { checks: [{ id: 'catalog-index', run: async () => valid }] } },
    });
    assert.equal((await readiness.check('CATALOG')).status, 'PASS');
    now += 30_001;
    valid = false;
    assert.equal(readiness.get('CATALOG').status, 'UNKNOWN', 'expired state must not remain PASS');
    assert.equal((await readiness.check('CATALOG')).status, 'FAIL');
});

test('Store Hub readiness guard preserves legacy traffic and fails Store Hub requests closed', async () => {
    const readiness = new StoreHubReadiness({ db: fakePool(), groups: { SELLER_COMMERCE: { checks: [] } } });
    const middleware = requireStoreHubFeatureReadiness(readiness, 'SELLER_COMMERCE');
    let nextCalls = 0;
    const res = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await middleware({ authTokenPayload: { storeHub: false } }, res, () => { nextCalls += 1; });
    assert.equal(nextCalls, 1, 'legacy seller traffic should continue to the existing handler');
    await middleware({ authTokenPayload: { storeHub: true } }, res, () => { nextCalls += 1; });
    assert.equal(nextCalls, 1, 'Store Hub traffic must not proceed with UNKNOWN readiness');
    assert.equal(res.statusCode, 503);
});

test('database connection failure is UNKNOWN with a bounded connection category', async () => {
    const logs = [];
    const db = { async connect() {
        const error = new Error('postgres://user:secret@private-host/db connection refused');
        error.code = 'ECONNREFUSED';
        throw error;
    } };
    const readiness = new StoreHubReadiness({ db,
        groups: { CATALOG: { checks: [{ id: 'catalog-schema', run: async () => true }] } },
        logger: (event) => logs.push(event),
    });
    assert.equal((await readiness.check('CATALOG')).status, 'UNKNOWN');
    assert.equal(logs[0].category, 'CONNECTION_UNAVAILABLE');
    assert.equal(JSON.stringify(logs).includes('private-host'), false);
    assert.equal(JSON.stringify(logs).includes('secret'), false);
});
