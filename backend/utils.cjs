const { db } = require('./db.cjs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = parseInt(process.env.SALT_ROUNDS ?? '12', 10) || 12;
const ACCOUNT_DELETION_GRACE_DAYS = parseInt(process.env.ACCOUNT_DELETION_GRACE_DAYS ?? '30', 10);

function parseDateSafe(value) {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isDateDue(value) {
    const parsed = parseDateSafe(value);
    if (!parsed) return false;
    return parsed.getTime() <= Date.now();
}

function getDeletionScheduleDate() {
    const days = Number.isFinite(ACCOUNT_DELETION_GRACE_DAYS) && ACCOUNT_DELETION_GRACE_DAYS > 0
        ? ACCOUNT_DELETION_GRACE_DAYS
        : 30;
    return new Date(Date.now() + (days * 24 * 60 * 60 * 1000));
}

function buildDeletedEmail(userId) {
    return `deleted+${String(userId).replace(/[^a-zA-Z0-9-]/g, '')}@deleted.trustnest.local`;
}

function accountDeletionInfo(userLike) {
    const requestedAt = userLike?.deletion_requested_at ?? null;
    const scheduledFor = userLike?.deletion_scheduled_for ?? null;
    return {
        pending: Boolean(scheduledFor),
        requestedAt,
        scheduledFor,
        graceDays: ACCOUNT_DELETION_GRACE_DAYS,
    };
}

async function finalizeAccountDeletion(userId) {
    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const randomSecret = crypto.randomBytes(32).toString('hex');
        const randomHash = await bcrypt.hash(randomSecret, SALT_ROUNDS);
        const deletedEmail = buildDeletedEmail(userId);

        await client.query(
            `UPDATE products
              SET is_active = FALSE,
                  stock = 0,
                  updated_at = NOW()
            WHERE seller_id = $1`,
            [userId]
        );

        await client.query(
            `UPDATE users
              SET name = 'Deleted Account',
                  email = $2,
                  password_hash = $3,
                  phone = NULL,
                  role = 'buyer',
                  seller_type = NULL,
                  seller_onboarding_step = 1,
                  seller_onboarding_completed = FALSE,
                  seller_can_sell = FALSE,
                  business_type = NULL,
                  store_name = NULL,
                  business_address = NULL,
                  business_city = NULL,
                  business_country = NULL,
                  government_id_number = NULL,
                  business_registration_number = NULL,
                  tax_identification_number = NULL,
                  payout_method = NULL,
                  payout_account = NULL,
                  preferred_currency = NULL,
                  birthdate = NULL,
                  age = NULL,
                  sex = NULL,
                  marital_status = NULL,
                  lives_in = NULL,
                  avatar_url = NULL,
                  is_verified = FALSE,
                  deletion_requested_at = NULL,
                  deletion_scheduled_for = NULL,
                  deleted_at = NOW(),
                  updated_at = NOW()
            WHERE id = $1`,
            [userId, deletedEmail, randomHash]
        );

        await client.query('COMMIT');
        return true;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

function formatError(err) {
    const parts = [];
    if (err?.message) parts.push(err.message);
    if (err?.cause?.code) parts.push(`cause:${err.cause.code}`);
    if (err?.code) parts.push(`code:${err.code}`);
    return parts.join(' | ') || 'Unknown error';
}

function normalizeAdminRole(value, fallback = 'AUDIT_VIEWER') {
    if (!value) return fallback;
    return String(value).trim().toUpperCase();
}

function ensureAdminRole(userLike) {
    return normalizeAdminRole(userLike?.admin_role, 'ACCESS_CONTROL_ADMIN');
}

function resolveSenderRole(userLike) {
    const role = String(userLike?.role ?? '').toLowerCase();
    if (role === 'seller') return 'seller';
    if (role === 'admin') return 'admin';
    return 'buyer';
}

module.exports = {
    parseDateSafe,
    isDateDue,
    getDeletionScheduleDate,
    buildDeletedEmail,
    accountDeletionInfo,
    finalizeAccountDeletion,
    formatError,
    normalizeAdminRole,
    ensureAdminRole,
    resolveSenderRole,
};
