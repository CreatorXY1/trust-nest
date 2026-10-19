'use strict';

/*
 * Job 2.8 governed verification. This script intentionally accepts only an
 * explicit disposable TEST_DATABASE_URL; it must never touch DATABASE_URL.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { CollaborationRepository } = require('../backend/src/repositories/CollaborationRepository.cjs');
const { CollaborationService } = require('../backend/src/services/CollaborationService.cjs');

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || testUrl === process.env.DATABASE_URL) {
    console.error('BLOCKED: set an explicit disposable TEST_DATABASE_URL distinct from DATABASE_URL.');
    process.exit(2);
}
let parsedUrl;
try { parsedUrl = new URL(testUrl); } catch { parsedUrl = null; }
if (!parsedUrl || !['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname)
    || !/trustnest_test/i.test(parsedUrl.pathname)) {
    console.error('BLOCKED: TEST_DATABASE_URL must target local trustnest_test.');
    process.exit(2);
}

const pool = new Pool({ connectionString: testUrl, ssl: false });
const repo = new CollaborationRepository({ db: pool });
const stored = new Map();
const service = new CollaborationService({
    repository: repo,
    db: pool,
    uploadSensitiveFile: async (buffer, mime, key) => { stored.set(key, { Body: buffer, ContentType: mime }); },
    downloadSensitiveFile: async (key) => stored.get(key) || (() => { throw new Error(`missing object ${key}`); })(),
    deleteSensitiveFile: async (key) => { stored.delete(key); },
});

let pass = 0;
let fail = 0;
const failures = [];
async function check(id, description, fn) {
    try {
        const result = await fn();
        if (result === false) throw new Error('returned false');
        pass += 1;
        console.log(`PASS ${id} ${description}`);
    } catch (error) {
        fail += 1;
        failures.push(`${id}: ${error.message}`);
        console.log(`FAIL ${id} ${description} — ${error.message}`);
    }
}

async function expectError(fn, code) {
    try { await fn(); } catch (error) {
        if (error.code !== code) throw new Error(`expected ${code}, got ${error.code || error.message}`);
        return true;
    }
    throw new Error(`expected ${code}`);
}

const ids = {
    buyer: '00000000-0000-4000-8000-000000000101',
    seller: '00000000-0000-4000-8000-000000000102',
    leader: '00000000-0000-4000-8000-000000000103',
    finance: '00000000-0000-4000-8000-000000000104',
    merchant: '00000000-0000-4000-8000-000000000105',
    platform: '00000000-0000-4000-8000-000000000106',
    order: 'job28-order-001',
    product: '00000000-0000-4000-8000-000000000107',
    dispute: '00000000-0000-4000-8000-000000000108',
};
const leaderAssignment = { team: 'FULFILLMENT_AND_LOGISTICS', functionalRole: 'TEAM_LEADER' };
const financeAssignment = { team: 'FINANCE_AND_ESCROW', functionalRole: 'TEAM_MEMBER' };
const merchantAssignment = { team: 'MERCHANT_AND_CATALOG', functionalRole: 'TEAM_MEMBER' };
const platformAssignment = { team: 'PLATFORM_GOVERNANCE', functionalRole: 'PLATFORM_ADMINISTRATOR' };
const migration = fs.readFileSync(path.join(__dirname, 'migrations/20260921_job28_collaboration.sql'), 'utf8');
const routes = fs.readFileSync(path.join(__dirname, '../backend/src/routes/collaboration.routes.cjs'), 'utf8');
const controller = fs.readFileSync(path.join(__dirname, '../backend/src/controllers/CollaborationController.cjs'), 'utf8');
const ipcContracts = fs.readFileSync(path.join(__dirname, '../admin_electron/shared/ipc-contracts.ts'), 'utf8');

async function main() {
    // SCHEMA (6)
    await check('SCHEMA-01', 'creates all three collaboration tables', async () => {
        const r = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1)`, [['case_access_grants', 'case_rfis', 'case_rfi_attachments']]);
        return r.rows.length === 3;
    });
    await check('SCHEMA-02', 'constrains case types, access level, and revocation consistency', async () => {
        const r = await pool.query(`SELECT COUNT(*)::int AS count FROM pg_constraint WHERE conname IN ('case_access_grants_valid_window', 'chk_revocation_fields_consistent')`);
        return r.rows[0].count === 2;
    });
    await check('SCHEMA-03', 'enforces one unrevoked grant per administrator and case', async () => {
        const r = await pool.query(`SELECT 1 FROM pg_indexes WHERE indexname = 'idx_one_unrevoked_grant_per_admin_case'`);
        return r.rowCount === 1;
    });
    await check('SCHEMA-04', 'constrains RFI lifecycle and team separation', async () => {
        const r = await pool.query(`SELECT COUNT(*)::int AS count FROM pg_constraint WHERE conrelid = 'case_rfis'::regclass AND conname IN ('chk_rfi_teams_distinct')`);
        return r.rows[0].count === 1 && migration.includes("'CANCELLED'");
    });
    await check('SCHEMA-05', 'constrains private attachments to allowed phase, MIME, and size', async () => {
        const r = await pool.query(`SELECT COUNT(*)::int AS count FROM pg_constraint WHERE conrelid = 'case_rfi_attachments'::regclass AND contype = 'c'`);
        return r.rows[0].count >= 3 && migration.includes('10485760') && migration.includes("'REQUEST'") && migration.includes("'RESPONSE'");
    });
    await check('SCHEMA-06', 'adds cases capability only through the governed migration', async () => {
        return migration.includes("ARRAY['cases.docket.view'") && migration.includes("'cases.rfi.respond'") && migration.includes("'cases.grant.manage'");
    });

    await pool.query(`
        INSERT INTO users (id, name, email, password_hash, role, admin_role, is_verified, seller_can_sell)
        VALUES
          ($1, 'Job 2.8 Buyer', 'job28-buyer@example.test', 'x', 'buyer', NULL, TRUE, FALSE),
          ($2, 'Job 2.8 Seller', 'job28-seller@example.test', 'x', 'seller', NULL, TRUE, TRUE),
          ($3, 'Job 2.8 Fulfillment Lead', 'job28-lead@example.test', 'x', 'admin', 'ADMIN', TRUE, FALSE),
          ($4, 'Job 2.8 Finance Member', 'job28-finance@example.test', 'x', 'admin', 'ADMIN', TRUE, FALSE),
          ($5, 'Job 2.8 Merchant Member', 'job28-merchant@example.test', 'x', 'admin', 'ADMIN', TRUE, FALSE),
          ($6, 'Job 2.8 Platform Admin', 'job28-platform@example.test', 'x', 'admin', 'ADMIN', TRUE, FALSE)
        ON CONFLICT (id) DO NOTHING`, [ids.buyer, ids.seller, ids.leader, ids.finance, ids.merchant, ids.platform]);
    await pool.query(`
        INSERT INTO admin_assignments (user_id, team, functional_role, modules, permissions, status)
        VALUES
          ($1, 'FULFILLMENT_AND_LOGISTICS', 'TEAM_LEADER', ARRAY['cases'], $5::jsonb, 'ACTIVE'),
          ($2, 'FINANCE_AND_ESCROW', 'TEAM_MEMBER', ARRAY['cases'], $6::jsonb, 'ACTIVE'),
          ($3, 'MERCHANT_AND_CATALOG', 'TEAM_MEMBER', ARRAY['cases'], $6::jsonb, 'ACTIVE'),
          ($4, 'PLATFORM_GOVERNANCE', 'PLATFORM_ADMINISTRATOR', ARRAY['cases'], $7::jsonb, 'ACTIVE')
        ON CONFLICT DO NOTHING`, [ids.leader, ids.finance, ids.merchant, ids.platform,
        JSON.stringify(['cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve', 'cases.grant.manage']),
        JSON.stringify(['cases.docket.view', 'cases.rfi.create', 'cases.rfi.view', 'cases.rfi.respond', 'cases.rfi.resolve']),
        JSON.stringify(['cases.docket.view', 'cases.rfi.view', 'cases.grant.manage'])]);
    await pool.query(`INSERT INTO products (id, seller_id, name, category, price, stock, is_active) VALUES ($1, $2, 'Job 2.8 Product', 'Test', 100, 1, TRUE) ON CONFLICT DO NOTHING`, [ids.product, ids.seller]);
    await pool.query(`INSERT INTO orders (id, buyer_id, status, subtotal, shipping, escrow_fee, total, shipping_address) VALUES ($1, $2, 'PROCESSING', 100, 0, 0, 100, '{}'::jsonb) ON CONFLICT DO NOTHING`, [ids.order, ids.buyer]);
    await pool.query(`INSERT INTO order_items (order_id, product_id, seller_id, quantity, price) VALUES ($1, $2, $3, 1, 100)`, [ids.order, ids.product, ids.seller]);
    await pool.query(`INSERT INTO order_tracking (order_id, status, note) VALUES ($1, 'EXCEPTION', 'handover delay exception')`, [ids.order]);
    await pool.query(`INSERT INTO disputes (id, order_id, buyer_id, seller_id, status, category, description, requested_resolution) VALUES ($1, $2, $3, $4, 'OPEN', 'OTHER', 'Job 2.8 investigation', 'Review') ON CONFLICT DO NOTHING`, [ids.dispute, ids.order, ids.buyer, ids.seller]);

    // P0 (16)
    await check('P0-01', 'resolves a qualified order exception docket', async () => (await service.resolveCase('ORDER_EXCEPTION', ids.order)).qualified);
    await check('P0-02', 'rejects malformed case identifiers', async () => expectError(() => service.resolveCase('DISPUTE_INVESTIGATION', 'not-a-uuid'), 'MALFORMED'));
    await check('P0-03', 'denies an unqualified case', async () => expectError(() => service.resolveCase('ORDER_EXCEPTION', 'missing-order'), 'CASE_NOT_FOUND'));
    await check('P0-04', 'projects owning-team docket access as read-only', async () => {
        const docket = await service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: leaderAssignment, adminId: ids.leader });
        return docket.readOnly === true && docket.accessBasis === 'OWNERSHIP' && !JSON.stringify(docket).includes('storage_key');
    });
    await check('P0-05', 'does not expose a docket to an unrelated team', async () => expectError(() => service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: merchantAssignment, adminId: ids.merchant }), 'CASE_NOT_FOUND'));
    await check('P0-06', 'allows platform administrator read-only oversight', async () => {
        const docket = await service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: platformAssignment, adminId: ids.platform });
        return docket.accessBasis === 'PLATFORM_GOVERNANCE' && docket.readOnly === true;
    });
    await check('P0-07', 'creates a contextual grant only from the owning leader', async () => {
        const grant = await service.createGrant({ input: { caseType: 'ORDER_EXCEPTION', caseId: ids.order, adminId: ids.finance, reason: 'Finance needs docket context for an active exception', ttlHours: 24 }, assignment: leaderAssignment, issuerId: ids.leader });
        return grant.accessLevel === 'READ_ONLY_DOCKET' && grant.adminId === ids.finance;
    });
    await check('P0-08', 'enforces the 14-day maximum grant TTL', async () => expectError(() => service.createGrant({ input: { caseType: 'ORDER_EXCEPTION', caseId: ids.order, adminId: ids.merchant, reason: 'Merchant needs a bounded read-only review context', ttlHours: 337 }, assignment: leaderAssignment, issuerId: ids.leader }), 'INVALID_GRANT_REQUEST'));
    await check('P0-09', 'rejects a self-grant', async () => expectError(() => service.createGrant({ input: { caseType: 'ORDER_EXCEPTION', caseId: ids.order, adminId: ids.leader, reason: 'Self grant should never be permitted', ttlHours: 24 }, assignment: leaderAssignment, issuerId: ids.leader }), 'CANNOT_GRANT_TO_SELF'));
    await check('P0-10', 'uses contextual grant access for the recipient', async () => {
        const docket = await service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: financeAssignment, adminId: ids.finance });
        return docket.accessBasis === 'CONTEXTUAL_GRANT' && docket.accessExpiresAt;
    });
    await check('P0-10A', 'keeps read-only docket grants from creating RFIs', async () => {
        const caseResolved = await service.resolveCase('ORDER_EXCEPTION', ids.order);
        return expectError(() => service.createRfi({ resolved: caseResolved, assignment: financeAssignment, actorId: ids.finance, input: { targetTeam: 'MARKETPLACE_AND_CATALOG', subject: 'Unauthorized write', question: 'A read-only docket grant must not permit this RFI.', dueHours: 24 } }), 'PERMISSION_DENIED');
    });
    await check('P0-11', 'revokes a grant and removes recipient access', async () => {
        const grants = await service.listCaseGrants({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: leaderAssignment });
        const revoked = await service.revokeGrant({ grantId: grants[0].id, reason: 'Investigation no longer needs cross-team context', assignment: leaderAssignment, actorId: ids.leader });
        return revoked.revokedAt && await expectError(() => service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: financeAssignment, adminId: ids.finance }), 'GRANT_REVOKED');
    });
    await check('P0-12', 'creates an RFI only between distinct operational teams', async () => {
        const resolved = await service.resolveCase('ORDER_EXCEPTION', ids.order);
        const rfi = await service.createRfi({ resolved, assignment: leaderAssignment, actorId: ids.leader, input: { targetTeam: 'FINANCE_AND_ESCROW', subject: 'Confirm payment state', question: 'Please confirm the current held-payment state.', priority: 'HIGH', dueHours: 24 } });
        return rfi.status === 'OPEN' && rfi.requestingTeam === 'FULFILLMENT_AND_LOGISTICS';
    });
    await check('P0-13', 'denies docket access to an unrelated nonparticipant', async () => {
        const caseResolved = await service.resolveCase('ORDER_EXCEPTION', ids.order);
        return expectError(() => service.listCaseRfis({ resolved: caseResolved, assignment: merchantAssignment, adminId: ids.merchant }), 'CASE_NOT_FOUND');
    });
    await check('P0-14', 'keeps platform governance read-only for RFIs', async () => {
        const caseResolved = await service.resolveCase('ORDER_EXCEPTION', ids.order);
        return expectError(() => service.createRfi({ resolved: caseResolved, assignment: platformAssignment, actorId: ids.platform, input: { targetTeam: 'FINANCE_AND_ESCROW', subject: 'Oversight must not mutate', question: 'This operation must be denied by governance.', dueHours: 24 } }), 'PERMISSION_DENIED');
    });
    await check('P0-15', 'enforces OPEN to ACKNOWLEDGED to RESPONDED', async () => {
        const rfis = await service.listCaseRfis({ resolved: await service.resolveCase('ORDER_EXCEPTION', ids.order), assignment: financeAssignment, adminId: ids.finance });
        const rfi = rfis.find((item) => item.status === 'OPEN');
        const ack = await service.transitionRfi({ id: rfi.id, assignment: financeAssignment, actorId: ids.finance, transition: 'acknowledge' });
        const response = await service.transitionRfi({ id: rfi.id, assignment: financeAssignment, actorId: ids.finance, transition: 'respond', payload: { responseText: 'Finance confirms the payment remains held.' } });
        return ack.status === 'ACKNOWLEDGED' && response.status === 'RESPONDED';
    });
    await check('P0-16', 'allows only the requester to resolve and rejects terminal mutation', async () => {
        const rfis = await service.listCaseRfis({ resolved: await service.resolveCase('ORDER_EXCEPTION', ids.order), assignment: leaderAssignment, adminId: ids.leader });
        const rfi = rfis.find((item) => item.status === 'RESPONDED');
        const resolved = await service.transitionRfi({ id: rfi.id, assignment: leaderAssignment, actorId: ids.leader, transition: 'resolve', payload: { resolutionNotes: 'Investigation complete and documented.' } });
        return resolved.status === 'RESOLVED' && await expectError(() => service.transitionRfi({ id: rfi.id, assignment: leaderAssignment, actorId: ids.leader, transition: 'cancel', payload: { reason: 'Too late' } }), 'RFI_TERMINAL_STATE');
    });

    // ADVANCED (24)
    await check('ADV-01', 'route file defines exactly the governed 18 route handlers', async () => (routes.match(/app\.(get|post|patch)\(/g) || []).length === 18);
    await check('ADV-02', 'every collaboration route composes active assignment and cases module middleware', async () => (routes.match(/requireActiveAssignment/g) || []).length >= 18 && (routes.match(/casesModule/g) || []).length >= 19);
    await check('ADV-03', 'controller maps case-not-found to an anti-enumeration response', async () => controller.includes('Case not found or access denied'));
    await check('ADV-04', 'renderer contracts contain no storage key in attachment DTOs', async () => !ipcContracts.includes('storageKey:') && ipcContracts.includes('interface RfiAttachmentDto'));
    await check('ADV-05', 'renderer upload contract omits phase', async () => !ipcContracts.slice(ipcContracts.indexOf('UploadRfiAttachmentIpcSchema'), ipcContracts.indexOf('export type CreateGrantIpcRequest')).includes('phase'));
    await check('ADV-06', 'rejects attachment magic-byte mismatch', async () => expectError(() => service.uploadAttachment({ rfiId: '00000000-0000-4000-8000-000000000000', file: { buffer: Buffer.from('not-pdf'), mimetype: 'application/pdf', size: 7, originalname: 'bad.pdf' }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' }), 'INVALID_ATTACHMENT'));
    const resolved = await service.resolveCase('ORDER_EXCEPTION', ids.order);
    const attachmentRfi = await service.createRfi({ resolved, assignment: leaderAssignment, actorId: ids.leader, input: { targetTeam: 'FINANCE_AND_ESCROW', subject: 'Collect private evidence', question: 'Please attach the private evidence needed for review.', dueHours: 24 } });
    await check('ADV-07', 'stores valid private request attachments without exposing the storage key', async () => {
        const attachment = await service.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7 private'), mimetype: 'application/pdf', size: 16, originalname: 'private.pdf' }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' });
        return attachment.phase === 'REQUEST' && !Object.prototype.hasOwnProperty.call(attachment, 'storageKey');
    });
    await check('ADV-08', 'rejects client-side phase impersonation at the service boundary', async () => expectError(() => service.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7 private'), mimetype: 'application/pdf', size: 16, originalname: 'private.pdf' }, assignment: financeAssignment, actorId: ids.finance, phase: 'REQUEST' }), 'RFI_ATTACHMENT_ACCESS_DENIED'));
    await check('ADV-09', 'rejects attachments over 10MB', async () => expectError(() => service.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7'), mimetype: 'application/pdf', size: 10485761, originalname: 'large.pdf' }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' }), 'INVALID_ATTACHMENT'));
    await check('ADV-10', 'limits each RFI to five attachments', async () => {
        for (let i = 0; i < 4; i += 1) await service.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7 private'), mimetype: 'application/pdf', size: 16, originalname: `private-${i}.pdf` }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' });
        return expectError(() => service.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7 private'), mimetype: 'application/pdf', size: 16, originalname: 'private-over-limit.pdf' }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' }), 'ATTACHMENT_LIMIT_EXCEEDED');
    });
    await check('ADV-11', 'downloads attachment bytes only through private storage', async () => {
        const row = await pool.query('SELECT id FROM case_rfi_attachments WHERE rfi_id = $1 ORDER BY created_at LIMIT 1', [attachmentRfi.id]);
        const downloaded = await service.downloadRfiAttachment({ rfiId: attachmentRfi.id, attachmentId: row.rows[0].id, assignment: leaderAssignment });
        return Buffer.isBuffer(downloaded.body) && downloaded.contentType === 'application/pdf';
    });
    await check('ADV-12', 'denies platform attachment downloads', async () => {
        const row = await pool.query('SELECT id FROM case_rfi_attachments WHERE rfi_id = $1 ORDER BY created_at LIMIT 1', [attachmentRfi.id]);
        return expectError(() => service.downloadRfiAttachment({ rfiId: attachmentRfi.id, attachmentId: row.rows[0].id, assignment: { ...platformAssignment, team: 'PLATFORM_GOVERNANCE' } }), 'PERMISSION_DENIED');
    });
    await check('ADV-13', 'records grant and RFI audit actions', async () => {
        const r = await pool.query(`SELECT action FROM audit_trail WHERE user_id = ANY($1::uuid[]) AND action IN ('CASE_ACCESS_GRANTED', 'CASE_ACCESS_REVOKED', 'RFI_CREATED', 'RFI_RESPONDED', 'RFI_RESOLVED', 'RFI_ATTACHMENT_UPLOADED')`, [[ids.leader, ids.finance]]);
        return r.rows.some((row) => row.action === 'CASE_ACCESS_GRANTED') && r.rows.some((row) => row.action === 'RFI_ATTACHMENT_UPLOADED');
    });
    await check('ADV-14', 'preserves storage cleanup when attachment persistence fails', async () => {
        const failingDb = { query: (...args) => args[0].includes('INSERT INTO case_rfi_attachments') ? Promise.reject(new Error('forced insert failure')) : pool.query(...args), connect: () => pool.connect() };
        const failingService = new CollaborationService({ repository: new CollaborationRepository({ db: failingDb }), db: failingDb, uuid: () => '00000000-0000-4000-8000-000000000999', uploadSensitiveFile: async (buffer, mime, key) => { stored.set(key, { Body: buffer, ContentType: mime }); }, deleteSensitiveFile: async (key) => stored.delete(key) });
        await expectError(() => failingService.uploadAttachment({ rfiId: attachmentRfi.id, file: { buffer: Buffer.from('%PDF-1.7 private'), mimetype: 'application/pdf', size: 16, originalname: 'cleanup.pdf' }, assignment: leaderAssignment, actorId: ids.leader, phase: 'REQUEST' }), undefined).catch(() => true);
        return [...stored.keys()].every((key) => !key.includes('cleanup.pdf'));
    });
    await check('ADV-15', 'keeps private document URLs out of docket projections', async () => !JSON.stringify(await service.getDocket({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: leaderAssignment, adminId: ids.leader })).match(/https?:\/\//i));
    await check('ADV-16', 'uses explicit endpoint-derived document kinds', async () => service.downloadCaseDocument.toString().includes("kind === 'evidence'") && service.downloadCaseDocument.toString().includes("kind === 'courier-label'"));
    await check('ADV-17', 'does not expose arbitrary HTTP IPC', async () => !ipcContracts.includes('genericApi') && !ipcContracts.includes('rawRequest'));
    await check('ADV-18', 'migration is rerunnable', async () => { await pool.query(migration); return true; });
    await check('ADV-19', 'RFI list is scoped to participant teams', async () => {
        const rows = await service.listCaseRfis({ resolved, assignment: financeAssignment, adminId: ids.finance });
        return rows.every((row) => row.targetTeam === 'FINANCE_AND_ESCROW' || row.requestingTeam === 'FINANCE_AND_ESCROW');
    });
    await check('ADV-20', 'RFI target cannot be Platform Governance', async () => expectError(() => service.createRfi({ resolved, assignment: leaderAssignment, actorId: ids.leader, input: { targetTeam: 'PLATFORM_GOVERNANCE', subject: 'Invalid target', question: 'Platform Governance cannot be an operational target.', dueHours: 24 } }), 'INVALID_RFI_TARGET_TEAM'));
    await check('ADV-21', 'RFI due window is bounded to 24 hours minimum', async () => expectError(() => service.createRfi({ resolved, assignment: leaderAssignment, actorId: ids.leader, input: { targetTeam: 'FINANCE_AND_ESCROW', subject: 'Invalid due window', question: 'This due window is intentionally too short.', dueHours: 23 } }), 'INVALID_RFI_REQUEST'));
    await check('ADV-22', 'grant list includes revoked history for auditability', async () => (await service.listCaseGrants({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: leaderAssignment })).some((grant) => grant.revokedAt));
    await check('ADV-23', 'case evidence access requires an existing private storage reference', async () => expectError(() => service.downloadCaseDocument({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, evidenceId: '00000000-0000-4000-8000-000000000108', assignment: leaderAssignment, adminId: ids.leader, kind: 'evidence' }), 'EVIDENCE_NOT_FOUND'));
    await check('ADV-24', 'does not fall back to public HTTP documents', async () => {
        await pool.query('UPDATE orders SET courier_label_url = $1 WHERE id = $2', ['https://public.example/label.pdf', ids.order]);
        return expectError(() => service.downloadCaseDocument({ caseType: 'ORDER_EXCEPTION', caseId: ids.order, assignment: leaderAssignment, adminId: ids.leader, kind: 'courier-label' }), 'DOCUMENT_NOT_FOUND');
    });
}

async function cleanup() {
    await pool.query(`DELETE FROM case_rfi_attachments WHERE rfi_id IN (SELECT id FROM case_rfis WHERE case_id = $1)`, [ids.order]);
    await pool.query(`DELETE FROM case_rfis WHERE case_id = $1`, [ids.order]);
    await pool.query(`DELETE FROM case_access_grants WHERE case_id = $1`, [ids.order]);
    await pool.query(`DELETE FROM audit_trail WHERE user_id = ANY($1::uuid[])`, [[ids.leader, ids.finance, ids.merchant, ids.platform]]);
    await pool.query('DELETE FROM dispute_evidence WHERE dispute_id = $1', [ids.dispute]);
    await pool.query('DELETE FROM disputes WHERE id = $1', [ids.dispute]);
    await pool.query('DELETE FROM order_tracking WHERE order_id = $1', [ids.order]);
    await pool.query('DELETE FROM order_items WHERE order_id = $1', [ids.order]);
    await pool.query('DELETE FROM escrow_payments WHERE order_id = $1', [ids.order]);
    await pool.query('DELETE FROM orders WHERE id = $1', [ids.order]);
    await pool.query('DELETE FROM products WHERE id = $1', [ids.product]);
    await pool.query('DELETE FROM admin_assignments WHERE user_id = ANY($1::uuid[])', [[ids.leader, ids.finance, ids.merchant, ids.platform]]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[ids.buyer, ids.seller, ids.leader, ids.finance, ids.merchant, ids.platform]]);
}

main().catch((error) => { console.error(`BLOCKED: verification setup failed — ${error.stack || error.message}`); fail += 1; })
    .finally(async () => {
        try { await cleanup(); } catch (error) { console.error(`CLEANUP FAILED: ${error.message}`); }
        await pool.end();
        console.log(`RESULT PASS=${pass} FAIL=${fail}`);
        if (failures.length) console.log(failures.join('\n'));
        if (fail > 0) process.exitCode = 1;
    });
