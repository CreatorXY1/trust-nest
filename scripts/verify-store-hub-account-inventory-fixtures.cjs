'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');

const databaseUrl = String(process.env.TEST_DATABASE_URL ?? '').trim();
if (!databaseUrl) throw new Error('Set TEST_DATABASE_URL to the uniquely named local fixture database.');

const parsedUrl = new URL(databaseUrl);
const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''));
if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)
    || !['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname)
    || databaseName !== 'trustnest_storehub_trustnest_test'
    || databaseUrl === String(process.env.DATABASE_URL ?? '').trim()) {
    throw new Error('Refusing fixtures: expected the exact local trustnest_storehub_trustnest_test database.');
}

const id = (n) => `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const email = (slug) => `fixture-${slug}@invalid.example`;
const users = [
    { key: 'buyer-clear', role: 'buyer' },
    { key: 'legacy-seller', role: 'seller', sellerType: 'business' },
    { key: 'invited-buyer', role: 'buyer' },
    { key: 'manager', role: 'seller', sellerType: 'business' },
    { key: 'store-seller', role: 'seller', sellerType: 'business' },
    { key: 'delivery-worker', role: 'buyer' },
    { key: 'registered-buyer', role: 'buyer' },
    { key: 'multi-business', role: 'buyer' },
    { key: 'suspended-member', role: 'buyer' },
    { key: 'unverified-invite', role: 'buyer', verified: false },
    { key: 'joined-conflicts', role: 'buyer' },
    { key: 'admin-candidate', role: 'admin' },
];
const userId = Object.fromEntries(users.map((user, index) => [user.key, id(index + 1)]));
const businesses = [
    'legacy', 'manager', 'store-seller', 'invited', 'delivery', 'registration',
    'multi-a', 'multi-b', 'suspended', 'joined-active', 'joined-suspended',
    'joined-legacy', 'joined-delivery-active', 'joined-delivery-revoked',
    'joined-registration', 'joined-invited', 'admin-registration',
].map((key, index) => ({ key, id: id(index + 101) }));
const businessId = Object.fromEntries(businesses.map((business) => [business.key, business.id]));
const relationRows = [];
const deliveryRows = [];
const invitationRows = [];
const registrationRows = [];
const documentRows = [];
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-hub-inventory-fixtures-'));
const firstOutput = path.join(tempDir, 'first.json');
const secondOutput = path.join(tempDir, 'second.json');
const pool = new Pool({ connectionString: databaseUrl, max: 1 });

function removeTemporaryOutputs() {
    const tempRoot = path.resolve(os.tmpdir());
    const targetPath = path.resolve(tempDir);
    if (path.dirname(targetPath) !== tempRoot
        || !path.basename(targetPath).startsWith('store-hub-inventory-fixtures-')) {
        throw new Error('Refusing to remove fixture output directory outside its verified temporary location.');
    }
    fs.rmSync(targetPath, { recursive: true, force: true });
}

function addMembership(business, user, authority, role, status = 'ACTIVE') {
    relationRows.push({ business, user, authority, role, status });
}

function addDelivery(business, user, status = 'ACTIVE') {
    deliveryRows.push({ business, user, status });
}

function addInvitation(business, user, accountType = 'SELLER') {
    invitationRows.push({ business, user, accountType });
}

function addRegistration(business, user) {
    registrationRows.push({ business, user });
}

addMembership('legacy', 'legacy-seller', 'LEGACY', 'OWNER');
addInvitation('legacy', 'legacy-seller');
addMembership('manager', 'manager', 'STORE_HUB', 'MANAGER');
addMembership('store-seller', 'store-seller', 'STORE_HUB', 'SELLER');
addInvitation('invited', 'invited-buyer');
addDelivery('delivery', 'delivery-worker');
addRegistration('registration', 'registered-buyer');
addMembership('multi-a', 'multi-business', 'STORE_HUB', 'SELLER');
addMembership('multi-b', 'multi-business', 'STORE_HUB', 'SELLER');
addMembership('suspended', 'suspended-member', 'STORE_HUB', 'SELLER', 'SUSPENDED');
addInvitation('invited', 'unverified-invite');
addMembership('joined-active', 'joined-conflicts', 'STORE_HUB', 'SELLER');
addMembership('joined-suspended', 'joined-conflicts', 'STORE_HUB', 'SELLER', 'SUSPENDED');
addMembership('joined-legacy', 'joined-conflicts', 'LEGACY', 'OWNER');
addDelivery('joined-delivery-active', 'joined-conflicts', 'ACTIVE');
addDelivery('joined-delivery-revoked', 'joined-conflicts', 'REVOKED');
addRegistration('joined-registration', 'joined-conflicts');
addInvitation('joined-invited', 'joined-conflicts', 'SELLER');
addInvitation('joined-invited', 'joined-conflicts', 'DELIVERY_WORKER');
addRegistration('admin-registration', 'admin-candidate');

async function addFixtures(client) {
    for (let index = 0; index < users.length; index += 1) {
        const user = users[index];
        await client.query(
            `INSERT INTO users (id, name, email, password_hash, role, seller_type,
                               email_verification_status, email_verified_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 = 'VERIFIED' THEN NOW() END)`,
            [userId[user.key], `Synthetic ${user.key}`, email(user.key), 'not-a-credential', user.role,
                user.sellerType ?? null, user.verified === false ? 'PENDING' : 'VERIFIED']
        );
    }

    for (const business of businesses) {
        await client.query(
            'INSERT INTO businesses (id, display_name, status, verification_status) VALUES ($1, $2, $3, $4)',
            [business.id, `Synthetic ${business.key}`, 'ACTIVE', 'PENDING']
        );
    }

    for (const row of relationRows) {
        await client.query(
            `INSERT INTO business_memberships
                (business_id, user_id, company_email, authority_model, business_role, status, invited_by, joined_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $6 = 'ACTIVE' THEN NOW() END)`,
            [businessId[row.business], userId[row.user], email(`${row.user}-${row.business}`),
                row.authority, row.role, row.status, userId.manager]
        );
    }

    for (const row of deliveryRows) {
        await client.query(
            `INSERT INTO delivery_worker_memberships
                (business_id, user_id, email, contact_phone, status, created_by, activated_at, revoked_at)
             VALUES ($1, $2, $3, '+639000000000', $4, $5,
                     CASE WHEN $4 = 'ACTIVE' THEN NOW() END,
                     CASE WHEN $4 = 'REVOKED' THEN NOW() END)`,
            [businessId[row.business], userId[row.user], email(`${row.user}-${row.business}`), row.status, userId.manager]
        );
    }

    for (let index = 0; index < invitationRows.length; index += 1) {
        const row = invitationRows[index];
        await client.query(
            `INSERT INTO store_hub_setup_invitations
                (id, business_id, account_type, email, contact_phone, token_hash, invited_by, expires_at)
             VALUES ($1, $2, $3, $4, CASE WHEN $3 = 'DELIVERY_WORKER' THEN '+639000000000' END,
                     $5, $6, NOW() + INTERVAL '1 day')`,
            [id(301 + index), businessId[row.business], row.accountType, email(row.user),
                crypto.createHash('sha256').update(`synthetic-invite-${index}`).digest('hex'), userId.manager]
        );
    }

    for (let index = 0; index < registrationRows.length; index += 1) {
        const row = registrationRows[index];
        await client.query(
            `INSERT INTO store_hub_business_registrations
                (id, business_id, registrant_id, idempotency_key, request_hash, status)
             VALUES ($1, $2, $3, $4, $5, 'SUBMITTED')`,
            [id(401 + index), businessId[row.business], userId[row.user], `synthetic-${index}`,
                crypto.createHash('sha256').update(`synthetic-registration-${index}`).digest('hex')]
        );
    }

    for (let index = 0; index < registrationRows.length; index += 1) {
        const row = registrationRows[index];
        documentRows.push({ business: row.business, user: row.user });
        await client.query(
            `INSERT INTO store_hub_business_verification_documents
                (business_id, uploaded_by, document_type, storage_key, file_name, file_size, mime_type, status)
             VALUES ($1, $2, 'BUSINESS_REGISTRATION', $3, 'synthetic.pdf', 128,
                     'application/pdf', 'VERIFIED')`,
            [businessId[row.business], userId[row.user], `synthetic/fixture-${index}.pdf`]
        );
    }
}

function runInventory(outputPath) {
    const runnerPath = path.resolve(__dirname, 'run-store-hub-account-inventory.cjs');
    const result = spawnSync(process.execPath, [runnerPath, outputPath], {
        cwd: path.resolve(__dirname, '..'),
        encoding: 'utf8',
        env: { ...process.env, TEST_DATABASE_URL: databaseUrl },
        timeout: 45000,
    });
    if (result.status !== 0) {
        throw new Error(`Inventory runner failed: ${(result.stderr || result.stdout).trim()}`);
    }
    return JSON.parse(fs.readFileSync(outputPath, 'utf8'));
}

function dispositionFor(report, userKey) {
    const accountKey = crypto.createHash('md5').update(userId[userKey]).digest('hex');
    const matches = report.rows.filter((row) => row.account_key === accountKey);
    assert.equal(matches.length, 1, `expected one row for synthetic ${userKey}`);
    return matches[0];
}

async function removeFixtures(client) {
    for (const business of businesses) {
        await client.query('DELETE FROM store_hub_business_verification_documents WHERE business_id = $1', [business.id]);
        await client.query('DELETE FROM store_hub_business_registrations WHERE business_id = $1', [business.id]);
        await client.query('DELETE FROM store_hub_setup_invitations WHERE business_id = $1', [business.id]);
        await client.query('DELETE FROM delivery_worker_memberships WHERE business_id = $1', [business.id]);
        await client.query('DELETE FROM business_memberships WHERE business_id = $1', [business.id]);
        await client.query('DELETE FROM businesses WHERE id = $1', [business.id]);
    }
    for (const fixtureUserId of Object.values(userId)) {
        await client.query('DELETE FROM users WHERE id = $1', [fixtureUserId]);
    }
}

async function main() {
    const client = await pool.connect();
    let transactionOpen = false;
    try {
        await client.query('BEGIN');
        transactionOpen = true;
        const identity = await client.query('SELECT current_database() AS database');
        assert.equal(identity.rows[0].database, databaseName);
        const userCount = await client.query('SELECT count(*)::int AS count FROM users');
        assert.equal(userCount.rows[0].count, 0, 'fixture database must start with no users');
        await addFixtures(client);
        await client.query('COMMIT');
        transactionOpen = false;

        const first = runInventory(firstOutput);
        const second = runInventory(secondOutput);
        assert.deepEqual(second.rows, first.rows, 'candidate rows must match across repeated runs');
        assert.deepEqual(second.dispositions, first.dispositions, 'disposition counts must match across repeated runs');

        const checks = [
            ['buyer-clear', 'NO_STORE_HUB_CANDIDACY'],
            ['legacy-seller', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['invited-buyer', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['manager', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['store-seller', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['delivery-worker', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['registered-buyer', 'REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION'],
            ['multi-business', 'BLOCKED_CONFLICT'],
            ['suspended-member', 'BLOCKED_CONFLICT'],
            ['unverified-invite', 'UNRESOLVED'],
            ['joined-conflicts', 'BLOCKED_CONFLICT'],
            ['admin-candidate', 'BLOCKED_CONFLICT'],
        ];
        for (const [userKey, disposition] of checks) {
            assert.equal(dispositionFor(first, userKey).disposition, disposition, `${userKey} classification`);
        }
        assert.deepEqual(first.dispositions, {
            BLOCKED_CONFLICT: 4,
            NO_STORE_HUB_CANDIDACY: 1,
            REVIEW_REQUIRED_NO_AUTOMATIC_TRANSITION: 6,
            UNRESOLVED: 1,
        }, 'global-role candidate disposition totals');

        const registration = dispositionFor(first, 'registered-buyer');
        assert.equal(registration.document_count, 1);
        assert.equal(registration.verified_document_count, 1);

        const joined = dispositionFor(first, 'joined-conflicts');
        const countEvidence = {
            active_store_hub_business_count: 1,
            inactive_store_hub_relationship_count: 1,
            active_legacy_business_count: 1,
            active_delivery_business_count: 1,
            inactive_delivery_relationship_count: 1,
            registration_count: 1,
            pending_invitation_count: 2,
        };
        for (const [field, expected] of Object.entries(countEvidence)) {
            assert.equal(joined[field], expected, `joined-conflicts ${field} count`);
        }
        assert.equal(first.rows.some((row) => JSON.stringify(row).includes('@invalid.example')), false,
            'inventory output must not include fixture email addresses');

        console.log(JSON.stringify({
            database: databaseName,
            fixtureUsers: users.length,
            fixtureBusinesses: businesses.length,
            candidateRows: first.rowCount,
            dispositions: first.dispositions,
            repeatedRowsMatched: true,
            classificationsVerified: checks.length,
            compositeRelationshipCountsVerified: Object.keys(countEvidence).length,
            emailsMasked: true,
            targetRoleFixture: 'NOT_TESTED: schema.sql rejects global users.role=store_hub',
        }, null, 2));
    } finally {
        try {
            if (transactionOpen) await client.query('ROLLBACK');
            await client.query('BEGIN');
            await removeFixtures(client);
            await client.query('COMMIT');
        } catch (cleanupError) {
            try { await client.query('ROLLBACK'); } catch {}
            throw new Error(`Fixture cleanup failed; drop the isolated fixture database: ${cleanupError.message}`);
        } finally {
            client.release();
            await pool.end();
            removeTemporaryOutputs();
        }
    }
}

main().catch((error) => {
    console.error(`Store Hub inventory fixture verification failed: ${error.message}`);
    process.exitCode = 1;
});
