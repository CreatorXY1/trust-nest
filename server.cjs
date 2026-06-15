// ============================================================
//  server.cjs — TrustNest Backend
//  Node.js + Express 5 + Socket.IO 4 + PostgreSQL + Redis
//  + Stripe Escrow + AWS S3 + QR Code + File Uploads
// ============================================================
'use strict';

require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Pool } = require('pg');
const { v4: uuid } = require('uuid');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');

// ── Optional integrations (graceful fallback if not configured) ──
let stripe, AWS, redis;

function createMemoryRedisFallback() {
    const store = new Map();
    return {
        get: (k) => Promise.resolve(store.get(k) ?? null),
        set: (k, v, ...args) => { store.set(k, v); return Promise.resolve('OK'); },
        setex: (k, ttl, v) => { store.set(k, v); setTimeout(() => store.delete(k), ttl * 1000); return Promise.resolve('OK'); },
        del: (k) => { store.delete(k); return Promise.resolve(1); },
        exists: (k) => Promise.resolve(store.has(k) ? 1 : 0),
    };
}

// Stripe
if (process.env.STRIPE_SECRET_KEY) {
    stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    console.log('[Stripe] ✓ Connected');
} else {
    console.warn('[Stripe] ⚠ STRIPE_SECRET_KEY not set — payment routes use mock mode');
}

// AWS S3
if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    AWS = require('aws-sdk');
    AWS.config.update({
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        region: process.env.AWS_REGION ?? 'ap-southeast-1',
    });
    console.log('[AWS S3] ✓ Configured');
} else {
    console.warn('[AWS S3] ⚠ AWS credentials not set — uploads use local storage');
}

// Redis
if (process.env.REDIS_URL) {
    const IORedis = require('ioredis');
    const redisUrl = process.env.REDIS_URL.trim();
    let usingMemoryRedis = false;
    const useMemoryRedis = (message) => {
        if (usingMemoryRedis) return;
        usingMemoryRedis = true;
        redis = createMemoryRedisFallback();
        console.warn(`[Redis] ⚠ ${message} — using in-memory fallback`);
    };

    if (!/^rediss?:\/\//i.test(redisUrl)) {
        useMemoryRedis('REDIS_URL must start with redis:// or rediss://');
    } else {
        redis = new IORedis(redisUrl, {
            lazyConnect: true,
            connectTimeout: 5000,
            maxRetriesPerRequest: 1,
            retryStrategy: () => null,
        });
        redis.on('error', (err) => useMemoryRedis(err?.code || err?.message || 'Could not connect'));
        redis.connect()
            .then(() => console.log('[Redis] ✓ Connected'))
            .catch((err) => useMemoryRedis(err?.code || err?.message || 'Could not connect'));
        console.log('[Redis] ✓ Connecting...');
    }
} else {
    // In-memory fallback for development
    redis = createMemoryRedisFallback();
    console.warn('[Redis] ⚠ REDIS_URL not set — using in-memory fallback');
}

// Multer for file uploads
const multer = require('multer');
const MAX_PRODUCT_IMAGES = 15;
const PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB each
const MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
    fileFilter: (_, file, cb) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'image/gif'];
        cb(null, allowed.includes(file.mimetype));
    },
});

const productImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES,
        files: MAX_PRODUCT_IMAGES,
    },
    fileFilter: (_, file, cb) => {
        const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        cb(null, allowedImageTypes.includes(file.mimetype));
    },
});

const messageAttachmentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES, files: 1 },
    fileFilter: (_, file, cb) => {
        const mime = String(file.mimetype || '').toLowerCase();
        const allowed =
            mime.startsWith('image/') ||
            mime.startsWith('video/') ||
            [
                'application/pdf',
                'text/plain',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-excel',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.ms-powerpoint',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'application/zip',
                'application/x-zip-compressed',
            ].includes(mime);
        cb(null, allowed);
    },
});

const profileAvatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: PROFILE_AVATAR_MAX_FILE_SIZE_BYTES, files: 1 },
    fileFilter: (_, file, cb) => {
        const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        cb(null, allowedImageTypes.includes(String(file.mimetype || '').toLowerCase()));
    },
});

const disputeEvidenceUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
    fileFilter: (req, file, cb) => {
        const mime = String(file.mimetype || '').toLowerCase();
        if (mime.startsWith('image/') || mime.startsWith('video/') || mime === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Only images, videos, and PDFs are allowed for dispute evidence'));
        }
    }
});

// ── Config ────────────────────────────────────────────────
const PORT = process.env.PORT ?? 4000;
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';
const SALT_ROUNDS = 12;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
const PASSWORD_RESET_TTL_SECONDS = parseInt(process.env.PASSWORD_RESET_TTL_SECONDS ?? '900', 10);
const PASSWORD_RESET_USED_TTL_SECONDS = parseInt(process.env.PASSWORD_RESET_USED_TTL_SECONDS ?? '86400', 10);
const PASSWORD_RESET_EMAIL_PROVIDER = (process.env.PASSWORD_RESET_EMAIL_PROVIDER ?? 'console').toLowerCase();
const PASSWORD_RESET_EMAIL_FROM = process.env.PASSWORD_RESET_EMAIL_FROM ?? 'no-reply@trustnest.local';
const PASSWORD_RESET_EMAIL_FROM_NAME = process.env.PASSWORD_RESET_EMAIL_FROM_NAME ?? 'TrustNest';
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY ?? '';
const TWILIO_SENDGRID_API_KEY = process.env.TWILIO_SENDGRID_API_KEY ?? '';
const RESEND_API_KEY = process.env.RESEND_API_KEY ?? '';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';
const SERVER_URL = (process.env.SERVER_URL ?? `http://localhost:${PORT}`).replace(/\/+$/, '');
const CURRENCY_RATES_BASE = 'PHP';
const CURRENCY_RATES_PROVIDER_URL = process.env.CURRENCY_RATES_PROVIDER_URL ?? 'https://open.er-api.com/v6/latest';
const CURRENCY_RATES_TTL_MS = Math.max(
    60 * 1000,
    parseInt(process.env.CURRENCY_RATES_TTL_MS ?? String(6 * 60 * 60 * 1000), 10)
);
const MESSAGE_EDIT_WINDOW_MS = Math.max(
    60 * 1000,
    parseInt(process.env.MESSAGE_EDIT_WINDOW_MS ?? String(7 * 60 * 1000), 10)
);
const SERVE_STATIC_BUILD = String(
    process.env.SERVE_STATIC_BUILD ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false')
).toLowerCase() === 'true';
const ACCOUNT_DELETION_GRACE_DAYS = parseInt(process.env.ACCOUNT_DELETION_GRACE_DAYS ?? '30', 10);
const ACCOUNT_DELETION_CHECK_INTERVAL_MS = parseInt(process.env.ACCOUNT_DELETION_CHECK_INTERVAL_MS ?? '3600000', 10);
const PRODUCT_ARCHIVE_GRACE_DAYS = parseInt(process.env.PRODUCT_ARCHIVE_GRACE_DAYS ?? '30', 10);
const PRODUCT_ARCHIVE_CHECK_INTERVAL_MS = parseInt(process.env.PRODUCT_ARCHIVE_CHECK_INTERVAL_MS ?? '3600000', 10);
const ESCROW_AUTO_RELEASE_HOURS = Math.max(1, Number.parseFloat(process.env.ESCROW_AUTO_RELEASE_HOURS ?? '72'));
const ESCROW_RELEASE_JOB_INTERVAL_MS = Math.max(60 * 1000, parseInt(process.env.ESCROW_RELEASE_JOB_INTERVAL_MS ?? '3600000', 10));
const ESCROW_LARGE_TRANSACTION_THRESHOLD = Math.max(1, Number.parseFloat(process.env.ESCROW_LARGE_TRANSACTION_THRESHOLD ?? '50000'));
const ADMIN_BOOTSTRAP_KEY = process.env.ADMIN_BOOTSTRAP_KEY ?? '';
const ADMIN_COMPANY_EMAIL_DOMAIN = String(process.env.ADMIN_COMPANY_EMAIL_DOMAIN ?? '').trim().toLowerCase();
const ADMIN_INVITE_TTL_HOURS = parseInt(process.env.ADMIN_INVITE_TTL_HOURS ?? '168', 10);
const IT_MASTER_PASSWORD = process.env.IT_MASTER_PASSWORD ?? '0927975484309241923660';
const DELIVERY_TRACKING_ROUTE_STEPS = [
    'PAYMENT_HELD',
    'CONFIRMED',
    'PROCESSING',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'HANDOVER_VERIFIED',
    'COMPLETED',
];

const currencyRatesCache = {
    base: CURRENCY_RATES_BASE,
    rates: { PHP: 1 },
    fetchedAt: 0,
    source: 'fallback',
    stale: true,
};

const ADMIN_ROLE_VALUES = new Set([
    'ACCESS_CONTROL_ADMIN',
    'PAYMENT_SETTLEMENT_OFFICER',
    'ESCROW_RELEASE_OFFICER',
    'DISPUTE_RESOLUTION_SPECIALIST',
    'TRUST_AND_SAFETY_ANALYST',
    'SELLER_VERIFICATION_SPECIALIST',
    'CUSTOMER_SUPPORT_SPECIALIST',
    'COMPLIANCE_AUDITOR',
    'AUDIT_VIEWER',
]);
// Updated department values to reflect the new organizational structure.
const ADMIN_DEPARTMENT_VALUES = Object.freeze([
    'PRODUCT_AND_CATEGORY_MANAGEMENT',
    'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
    'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
    'TECHNOLOGY_AND_DEVELOPMENT',
    'PAYMENTS_AND_FINANCE',
    'LOGISTICS_AND_FULFILLMENT',
    'MARKETING_AND_GROWTH',
    'LEGAL_AND_COMPLIANCE',
]);

if (process.env.DATABASE_URL?.includes(':password@')) {
    console.warn('[DB] ⚠ DATABASE_URL appears to use a placeholder password. Update .env with your real PostgreSQL credentials.');
}

// ── Database ──────────────────────────────────────────────
const dbSSL = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;
const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

const db = new Pool(
    hasDatabaseUrl
        ? {
            connectionString: process.env.DATABASE_URL,
            ssl: dbSSL,
        }
        : {
            host: process.env.PGHOST ?? process.env.DB_HOST ?? 'localhost',
            port: parseInt(process.env.PGPORT ?? process.env.DB_PORT ?? '5432', 10),
            user: process.env.PGUSER ?? process.env.DB_USER ?? 'postgres',
            password: process.env.PGPASSWORD ?? process.env.DB_PASSWORD ?? '',
            database: process.env.PGDATABASE ?? process.env.DB_NAME ?? 'trust_nest',
            ssl: dbSSL,
        }
);

// ── Enhanced CORS Configuration for OAuth Security ──────
const allowedOrigins = [
    CLIENT_ORIGIN,
    // Auto-include Render's external URL so same-service deployments work without
    // needing CLIENT_ORIGIN to be manually configured in the dashboard
    process.env.RENDER_EXTERNAL_URL,
    SERVER_URL,
    // Add Google OAuth domains for enhanced security
    'https://accounts.google.com',
    'https://oauth2.googleapis.com'
].filter(Boolean);

// Enhanced CORS configuration with OAuth-specific settings
const corsOptions = {
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        // Check if the origin is in our allowed list
        if (allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        // For development, allow localhost with different ports
        if (process.env.NODE_ENV !== 'production') {
            const localhostPattern = /^https?:\/\/localhost:\d+$/;
            if (localhostPattern.test(origin)) {
                return callback(null, true);
            }
        }

        // Log unauthorized origin attempts
        console.warn('[CORS] Blocked request from unauthorized origin:', origin);
        callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
        'Origin',
        'X-Requested-With',
        'Content-Type',
        'Accept',
        'Authorization',
        'Cache-Control'
    ],
    exposedHeaders: ['Content-Length', 'X-Foo', 'X-Bar'],
    maxAge: 86400, // 24 hours
    preflightContinue: false,
    optionsSuccessStatus: 200
};

// ── App & Server ──────────────────────────────────────────
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        credentials: true,
        methods: ['GET', 'POST']
    },
});

// ── Enhanced Middleware ───────────────────────────────────
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── JWT Auth Middleware ────────────────────────────────────
async function auth(req, res, next) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Authentication required' });

    let decoded;
    try {
        decoded = jwt.verify(token, JWT_SECRET);
    } catch {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }

    try {
        const userRes = await db.query(
            `SELECT id, email, role, admin_role, admin_employee_id, admin_department, seller_type, seller_can_sell, deletion_scheduled_for, deleted_at
               FROM users
              WHERE id = $1`,
            [decoded.id]
        );
        const account = userRes.rows[0];
        if (!account) return res.status(401).json({ message: 'Account not found' });

        if (account.deleted_at) {
            return res.status(403).json({ message: 'This account has been permanently deleted.' });
        }

        if (isDateDue(account.deletion_scheduled_for)) {
            await finalizeAccountDeletion(account.id);
            return res.status(403).json({
                message: 'This account has been permanently deleted after the 30-day recovery window.',
            });
        }

        req.user = {
            id: account.id,
            email: account.email,
            role: account.role,
            admin_role: account.admin_role,
            admin_employee_id: account.admin_employee_id,
            admin_department: account.admin_department,
            seller_type: account.seller_type,
            seller_can_sell: Boolean(account.seller_can_sell),
        };
        return next();
    } catch (err) {
        console.error('[AuthMiddleware]', formatError(err));
        return res.status(500).json({ message: 'Failed to validate session' });
    }
}

// ── Centralized RBAC System ──────────────────────────────────
const PERMISSIONS = {
    ACCESS_BUYER: 'ACCESS_BUYER',
    ACCESS_SELLER: 'ACCESS_SELLER',
    ACCESS_ADMIN: 'ACCESS_ADMIN',
};

const ROLE_PERMISSIONS = {
    buyer: [PERMISSIONS.ACCESS_BUYER],
    seller: [PERMISSIONS.ACCESS_SELLER],
    admin: [PERMISSIONS.ACCESS_ADMIN, PERMISSIONS.ACCESS_SELLER, PERMISSIONS.ACCESS_BUYER]
};

function hasPermission(role, permission) {
    const permissions = ROLE_PERMISSIONS[String(role ?? '').toLowerCase()] || [];
    return permissions.includes(permission);
}

function requirePermission(permission) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ message: 'Authentication required' });
        }
        if (!hasPermission(req.user.role, permission)) {
            return res.status(403).json({ message: 'You do not have access to this resource' });
        }
        return next();
    };
}

function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ message: 'Authentication required' });
        const userRole = String(req.user.role).toLowerCase();

        let allowed = false;
        for (const role of allowedRoles) {
            const roleLower = String(role).toLowerCase();
            if (roleLower === 'admin' && hasPermission(userRole, PERMISSIONS.ACCESS_ADMIN)) {
                allowed = true;
            } else if (roleLower === 'seller' && hasPermission(userRole, PERMISSIONS.ACCESS_SELLER)) {
                allowed = true;
            } else if (roleLower === 'buyer' && hasPermission(userRole, PERMISSIONS.ACCESS_BUYER)) {
                allowed = true;
            }
        }
        if (!allowed) {
            return res.status(403).json({ message: 'You do not have access to this resource' });
        }
        return next();
    };
}

function requireBuyerAccount(req, res, next) {
    return requirePermission(PERMISSIONS.ACCESS_BUYER)(req, res, next);
}

function requireSellerAccount(req, res, next) {
    return requirePermission(PERMISSIONS.ACCESS_SELLER)(req, res, next);
}

function requireAdminRoles(...allowedAdminRoles) {
    const normalized = allowedAdminRoles.map((role) => normalizeAdminRole(role));
    return (req, res, next) => {
        if (!req.user || !hasPermission(req.user.role, PERMISSIONS.ACCESS_ADMIN)) {
            return res.status(403).json({ message: 'Admin access required' });
        }
        const role = ensureAdminRole(req.user);
        if (!normalized.includes(role)) {
            return res.status(403).json({ message: 'Your admin role does not allow this action' });
        }
        return next();
    };
}

// ── Helpers ───────────────────────────────────────────────
const signToken = (user) =>
    jwt.sign(
        {
            id: user.id,
            email: user.email,
            role: user.role ?? 'buyer',
            adminRole: user.admin_role ?? null,
            sellerType: user.seller_type ?? null,
            sellerCanSell: Boolean(user.seller_can_sell),
        },
        JWT_SECRET,
        { expiresIn: '7d' }
    );

const dbOk = async () => {
    try { await db.query('SELECT 1'); return true; }
    catch { return false; }
};

const normalizeEmail = (email = '') => email.toLowerCase().trim();
const hashResetToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const resetTokenKey = (tokenHash) => `pwdreset:token:${tokenHash}`;
const resetUserKey = (userId) => `pwdreset:user:${userId}`;
const resetUsedKey = (tokenHash) => `pwdreset:used:${tokenHash}`;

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

function getProductArchiveExpiryDate() {
    const days = Number.isFinite(PRODUCT_ARCHIVE_GRACE_DAYS) && PRODUCT_ARCHIVE_GRACE_DAYS > 0
        ? PRODUCT_ARCHIVE_GRACE_DAYS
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

async function processDueAccountDeletions() {
    try {
        const dueRes = await db.query(
            `SELECT id
               FROM users
              WHERE deleted_at IS NULL
                AND deletion_scheduled_for IS NOT NULL
                AND deletion_scheduled_for <= NOW()
              LIMIT 200`
        );

        if (!dueRes.rows.length) return;

        for (const row of dueRes.rows) {
            try {
                await finalizeAccountDeletion(row.id);
            } catch (err) {
                console.error('[AccountDeletionPurge]', `Failed for user ${row.id}:`, formatError(err));
            }
        }

        console.log(`[AccountDeletionPurge] Processed ${dueRes.rows.length} account(s).`);
    } catch (err) {
        console.error('[AccountDeletionPurge]', formatError(err));
    }
}

async function processExpiredArchivedProducts() {
    try {
        const result = await db.query(
            `SELECT COUNT(*)::int AS count
               FROM products
              WHERE archived_at IS NOT NULL
                AND archive_expires_at <= NOW()
                AND purged_at IS NULL`
        );
        const count = parseInt(result.rows[0]?.count ?? 0, 10);
        if (count > 0) {
            console.log(`[ProductArchivePurge] ${count} product(s) eligible for purge (manual purge required).`);
        }
    } catch (err) {
        console.error('[ProductArchivePurge]', formatError(err));
    }
}

function mapDbError(err, fallbackMessage) {
    if (err?.code === '28P01') {
        return {
            status: 503,
            message: 'Database authentication failed. Check PostgreSQL credentials in .env.',
        };
    }
    if (err?.code === '3D000') {
        return {
            status: 503,
            message: 'Database not found. Verify your PostgreSQL database name.',
        };
    }
    if (err?.code === 'ECONNREFUSED') {
        return {
            status: 503,
            message: 'Database server is unreachable. Ensure PostgreSQL is running.',
        };
    }
    return { status: 500, message: fallbackMessage };
}

function formatError(err) {
    const parts = [];
    if (err?.message) parts.push(err.message);
    if (err?.cause?.code) parts.push(`cause:${err.cause.code}`);
    if (err?.code) parts.push(`code:${err.code}`);
    return parts.join(' | ') || 'Unknown error';
}

// ── Enhanced Google OAuth Error Handling ──────────────────

/**
 * Categorizes and formats Google OAuth errors for consistent handling
 * @param {Error} error - The error to categorize
 * @param {string} context - Context where the error occurred (e.g., 'oauth_init', 'token_exchange')
 * @returns {Object} Categorized error with type, user message, and logging details
 */
function categorizeGoogleOAuthError(error, context = 'unknown') {
    const errorMessage = error?.message || 'Unknown error';
    const errorCode = error?.code || error?.cause?.code;

    // OAuth authorization errors from Google
    if (errorMessage.includes('access_denied') || errorMessage.includes('cancelled')) {
        return {
            type: 'OAUTH_CANCELLED',
            userMessage: 'Google sign-in was cancelled. Please try again.',
            logMessage: `OAuth authorization cancelled by user`,
            category: 'user_action',
            retryable: true
        };
    }

    // Google API configuration errors
    if (errorMessage.includes('unauthorized_client') || errorMessage.includes('invalid_client')) {
        return {
            type: 'OAUTH_CONFIG_ERROR',
            userMessage: 'Google sign-in is not properly configured. Please contact support.',
            logMessage: `Google OAuth client configuration error: ${errorMessage}`,
            category: 'configuration',
            retryable: false
        };
    }

    // Google service errors
    if (errorMessage.includes('server_error') || errorMessage.includes('temporarily_unavailable')) {
        return {
            type: 'GOOGLE_SERVICE_ERROR',
            userMessage: 'Google services are temporarily unavailable. Please try again in a few minutes.',
            logMessage: `Google service error: ${errorMessage}`,
            category: 'external_service',
            retryable: true
        };
    }

    // Network and connectivity errors
    if (errorMessage.includes('network') || errorMessage.includes('timeout') ||
        errorMessage.includes('ENOTFOUND') || errorMessage.includes('ECONNREFUSED')) {
        return {
            type: 'NETWORK_ERROR',
            userMessage: 'Network connection error. Please check your internet connection and try again.',
            logMessage: `Network error during ${context}: ${errorMessage}`,
            category: 'network',
            retryable: true
        };
    }

    // Portal access and role mismatch errors
    if (errorMessage.includes('portal') || errorMessage.includes('account belongs')) {
        return {
            type: 'PORTAL_ACCESS_ERROR',
            userMessage: errorMessage, // Keep the detailed portal message
            logMessage: `Portal access denied: ${errorMessage}`,
            category: 'authorization',
            retryable: false
        };
    }

    // Account conflict errors
    if (errorMessage.includes('already linked') || errorMessage.includes('different Google account')) {
        return {
            type: 'ACCOUNT_CONFLICT',
            userMessage: errorMessage, // Keep the detailed conflict message
            logMessage: `Account linking conflict: ${errorMessage}`,
            category: 'account_conflict',
            retryable: false
        };
    }

    // Token and session errors
    if (errorMessage.includes('token') || errorMessage.includes('code') ||
        errorMessage.includes('state') || errorMessage.includes('expired')) {
        return {
            type: 'SESSION_ERROR',
            userMessage: 'Authentication session expired. Please try signing in again.',
            logMessage: `OAuth session error: ${errorMessage}`,
            category: 'session',
            retryable: true
        };
    }

    // Profile data errors
    if (errorMessage.includes('profile') || errorMessage.includes('email') ||
        errorMessage.includes('Incomplete')) {
        return {
            type: 'PROFILE_DATA_ERROR',
            userMessage: 'Unable to retrieve complete profile information from Google. Please try again.',
            logMessage: `Google profile data error: ${errorMessage}`,
            category: 'data_validation',
            retryable: true
        };
    }

    // Database errors
    if (errorCode === '23505' || errorMessage.includes('duplicate') || errorMessage.includes('unique')) {
        return {
            type: 'DATABASE_CONFLICT',
            userMessage: 'An account with this information already exists. Please try signing in instead.',
            logMessage: `Database constraint violation: ${errorMessage}`,
            category: 'database',
            retryable: false
        };
    }

    // Generic database errors
    if (errorCode?.startsWith('23') || errorMessage.includes('database') || errorMessage.includes('query')) {
        return {
            type: 'DATABASE_ERROR',
            userMessage: 'A database error occurred. Please try again or contact support.',
            logMessage: `Database error during ${context}: ${errorMessage}`,
            category: 'database',
            retryable: true
        };
    }

    // Fallback for unknown errors
    return {
        type: 'UNKNOWN_ERROR',
        userMessage: 'An unexpected error occurred. Please try again or contact support if the problem persists.',
        logMessage: `Uncategorized error in ${context}: ${errorMessage}`,
        category: 'unknown',
        retryable: true
    };
}

/**
 * Logs Google OAuth errors with structured information for debugging
 * @param {string} operation - The operation being performed (e.g., 'OAuth Initiation', 'Token Exchange')
 * @param {Error} error - The error that occurred
 * @param {Object} context - Additional context information
 */
function logGoogleOAuthError(operation, error, context = {}) {
    const categorized = categorizeGoogleOAuthError(error, context.source || 'unknown');

    const logEntry = {
        timestamp: new Date().toISOString(),
        operation: operation,
        errorType: categorized.type,
        category: categorized.category,
        retryable: categorized.retryable,
        message: categorized.logMessage,
        context: {
            portal: context.portal,
            userId: context.userId,
            userAgent: context.userAgent,
            ip: context.ip,
            source: context.source
        },
        stack: error?.stack,
        originalError: {
            message: error?.message,
            code: error?.code,
            cause: error?.cause
        }
    };

    // Log with appropriate level based on error category
    if (categorized.category === 'user_action') {
        console.log('[GoogleOAuth]', JSON.stringify(logEntry, null, 2));
    } else if (categorized.category === 'configuration' || categorized.category === 'unknown') {
        console.error('[GoogleOAuth]', JSON.stringify(logEntry, null, 2));
    } else {
        console.warn('[GoogleOAuth]', JSON.stringify(logEntry, null, 2));
    }
}

/**
 * Creates a standardized error response for Google OAuth failures
 * @param {Error} error - The error that occurred
 * @param {string} portal - The portal where the error occurred
 * @param {string} source - The source of the error (e.g., 'oauth_init', 'callback')
 * @returns {Object} Standardized error response
 */
function createGoogleOAuthErrorResponse(error, portal = 'buyer', source = 'unknown') {
    const categorized = categorizeGoogleOAuthError(error, source);

    return {
        error: true,
        type: categorized.type,
        message: categorized.userMessage,
        category: categorized.category,
        retryable: categorized.retryable,
        portal: portal,
        source: source,
        timestamp: new Date().toISOString(),
        // Include portal suggestion for portal access errors
        ...(categorized.type === 'PORTAL_ACCESS_ERROR' && {
            suggestedAction: 'Try signing in with the correct portal for your account type'
        })
    };
}

/**
 * Extracts portal suggestion from error message for role mismatch errors
 * @param {string} errorMessage - The error message containing portal information
 * @returns {string|null} The suggested portal or null if not found
 */
function extractPortalSuggestion(errorMessage) {
    if (!errorMessage || typeof errorMessage !== 'string') return null;

    // Look for patterns like "belongs to the seller portal"
    const portalMatch = errorMessage.match(/(?:belongs to|use) the (\w+) portal/i);
    if (portalMatch && portalMatch[1]) {
        const portal = portalMatch[1].toLowerCase();
        if (['buyer', 'seller'].includes(portal)) {
            return portal;
        }
    }

    return null;
}

async function ensureUserProfileColumns() {
    await db.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS birthdate DATE,
      ADD COLUMN IF NOT EXISTS age INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 130),
      ADD COLUMN IF NOT EXISTS sex TEXT,
      ADD COLUMN IF NOT EXISTS marital_status TEXT,
      ADD COLUMN IF NOT EXISTS lives_in TEXT,
      ADD COLUMN IF NOT EXISTS admin_role TEXT,
      ADD COLUMN IF NOT EXISTS admin_employee_id TEXT,
      ADD COLUMN IF NOT EXISTS admin_department TEXT,
      ADD COLUMN IF NOT EXISTS seller_type TEXT,
      ADD COLUMN IF NOT EXISTS seller_onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (seller_onboarding_step BETWEEN 1 AND 4),
      ADD COLUMN IF NOT EXISTS seller_onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS seller_can_sell BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS business_type TEXT,
      ADD COLUMN IF NOT EXISTS store_name TEXT,
      ADD COLUMN IF NOT EXISTS business_address TEXT,
      ADD COLUMN IF NOT EXISTS business_city TEXT,
      ADD COLUMN IF NOT EXISTS business_country TEXT,
      ADD COLUMN IF NOT EXISTS government_id_number TEXT,
      ADD COLUMN IF NOT EXISTS business_registration_number TEXT,
      ADD COLUMN IF NOT EXISTS tax_identification_number TEXT,
      ADD COLUMN IF NOT EXISTS payout_method TEXT,
      ADD COLUMN IF NOT EXISTS payout_account TEXT,
      ADD COLUMN IF NOT EXISTS preferred_currency TEXT,
      ADD COLUMN IF NOT EXISTS avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deletion_scheduled_for TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ
  `);
    await db.query(`
    ALTER TABLE users
      DROP CONSTRAINT IF EXISTS users_admin_role_check
  `);
    await db.query(`
    UPDATE users
       SET seller_type = CASE
         WHEN role='seller' AND seller_type IS NULL THEN 'business'
         ELSE seller_type
       END
  `);
    await db.query(`
    UPDATE users
       SET admin_role = CASE
         WHEN admin_role IS NULL OR trim(admin_role) = '' THEN 'ACCESS_CONTROL_ADMIN'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OWNER' THEN 'ACCESS_CONTROL_ADMIN'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OPERATIONS' THEN 'DISPUTE_RESOLUTION_SPECIALIST'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'COMPLIANCE' THEN 'COMPLIANCE_AUDITOR'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'SUPPORT' THEN 'CUSTOMER_SUPPORT_SPECIALIST'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'FINANCE' THEN 'PAYMENT_SETTLEMENT_OFFICER'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'VIEWER' THEN 'AUDIT_VIEWER'
         WHEN upper(replace(trim(admin_role), ' ', '_')) IN (
           'ACCESS_CONTROL_ADMIN',
           'PAYMENT_SETTLEMENT_OFFICER',
           'ESCROW_RELEASE_OFFICER',
           'DISPUTE_RESOLUTION_SPECIALIST',
           'TRUST_AND_SAFETY_ANALYST',
           'SELLER_VERIFICATION_SPECIALIST',
           'CUSTOMER_SUPPORT_SPECIALIST',
           'COMPLIANCE_AUDITOR',
           'AUDIT_VIEWER'
         ) THEN upper(replace(trim(admin_role), ' ', '_'))
         ELSE 'AUDIT_VIEWER'
       END
     WHERE role='admin'
  `);
    await db.query(`
    ALTER TABLE users
      ADD CONSTRAINT users_admin_role_check CHECK (
        admin_role IS NULL OR admin_role IN (
          'ACCESS_CONTROL_ADMIN',
          'PAYMENT_SETTLEMENT_OFFICER',
          'ESCROW_RELEASE_OFFICER',
          'DISPUTE_RESOLUTION_SPECIALIST',
          'TRUST_AND_SAFETY_ANALYST',
          'SELLER_VERIFICATION_SPECIALIST',
          'CUSTOMER_SUPPORT_SPECIALIST',
          'COMPLIANCE_AUDITOR',
          'AUDIT_VIEWER'
        )
      )
  `);
    await db.query(`
        UPDATE users
             SET admin_department = CASE
                 WHEN admin_department IS NULL OR trim(admin_department) = '' THEN 'TECHNOLOGY_AND_DEVELOPMENT'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN (
                    'PRODUCT_AND_CATEGORY_MANAGEMENT',
                    'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
                    'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
                    'TECHNOLOGY_AND_DEVELOPMENT',
                    'PAYMENTS_AND_FINANCE',
                    'LOGISTICS_AND_FULFILLMENT',
                    'MARKETING_AND_GROWTH',
                    'LEGAL_AND_COMPLIANCE'
                 )
                    THEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_'))
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('INFORMATION_TECHNOLOGY', 'IT', 'OPERATIONS')
                     THEN 'TECHNOLOGY_AND_DEVELOPMENT'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('FINANCE', 'PAYMENTS')
                     THEN 'PAYMENTS_AND_FINANCE'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) = 'ESCROW'
                     THEN 'LOGISTICS_AND_FULFILLMENT'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('DISPUTE', 'DISPUTES', 'DISPUTE_RESOLUTION')
                     THEN 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('RISK_AND_COMPLIANCE', 'COMPLIANCE', 'TRUST_AND_SAFETY')
                     THEN 'LEGAL_AND_COMPLIANCE'
                 WHEN upper(replace(replace(trim(admin_department), '&', 'AND'), ' ', '_')) IN ('SUPPORT', 'CUSTOMER_SUPPORT', 'CUSTOMER_SERVICE')
                     THEN 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE'
                 ELSE 'TECHNOLOGY_AND_DEVELOPMENT'
             END
         WHERE role='admin'
    `);
}

async function ensureAdminSystemTables() {
    await db.query(`
    CREATE TABLE IF NOT EXISTS admin_invites (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT NOT NULL,
      admin_role TEXT NOT NULL CHECK (admin_role IN (
        'ACCESS_CONTROL_ADMIN',
        'PAYMENT_SETTLEMENT_OFFICER',
        'ESCROW_RELEASE_OFFICER',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'SELLER_VERIFICATION_SPECIALIST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR',
        'AUDIT_VIEWER'
      )),
    invite_department TEXT NOT NULL DEFAULT 'TECHNOLOGY_AND_DEVELOPMENT',
      invite_code_hash TEXT NOT NULL,
      created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      used_by UUID REFERENCES users(id) ON DELETE SET NULL,
      revoked_at TIMESTAMPTZ,
      revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
    )
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_admin_invites_email ON admin_invites (email)
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_admin_invites_active
      ON admin_invites (email, expires_at)
      WHERE used_at IS NULL AND revoked_at IS NULL
  `);

    await db.query(`
    CREATE TABLE IF NOT EXISTS admin_seller_actions (
      id UUID PRIMARY KEY,
      seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
      action_type TEXT NOT NULL CHECK (action_type IN (
        'TRAINING_PROVIDED',
        'SUPPORT_NOTE',
        'WARNING_ISSUED',
        'PENALTY_APPLIED',
        'APPROVED_FOR_LISTING',
        'SENT_BACK_FOR_REVIEW'
      )),
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_admin_seller_actions_seller_created
      ON admin_seller_actions (seller_id, created_at DESC)
  `);
    await db.query(`
    ALTER TABLE admin_invites
      ADD COLUMN IF NOT EXISTS invite_department TEXT
  `);
    await db.query(`
    UPDATE admin_invites
       SET email = lower(trim(email))
     WHERE email <> lower(trim(email))
  `);
    await db.query(`
    UPDATE admin_invites
       SET admin_role = CASE
         WHEN admin_role IS NULL OR trim(admin_role) = '' THEN 'ACCESS_CONTROL_ADMIN'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OWNER' THEN 'ACCESS_CONTROL_ADMIN'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'OPERATIONS' THEN 'DISPUTE_RESOLUTION_SPECIALIST'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'COMPLIANCE' THEN 'COMPLIANCE_AUDITOR'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'SUPPORT' THEN 'CUSTOMER_SUPPORT_SPECIALIST'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'FINANCE' THEN 'PAYMENT_SETTLEMENT_OFFICER'
         WHEN upper(replace(trim(admin_role), ' ', '_')) = 'VIEWER' THEN 'AUDIT_VIEWER'
         WHEN upper(replace(trim(admin_role), ' ', '_')) IN (
           'ACCESS_CONTROL_ADMIN',
           'PAYMENT_SETTLEMENT_OFFICER',
           'ESCROW_RELEASE_OFFICER',
           'DISPUTE_RESOLUTION_SPECIALIST',
           'TRUST_AND_SAFETY_ANALYST',
           'SELLER_VERIFICATION_SPECIALIST',
           'CUSTOMER_SUPPORT_SPECIALIST',
           'COMPLIANCE_AUDITOR',
           'AUDIT_VIEWER'
         ) THEN upper(replace(trim(admin_role), ' ', '_'))
         ELSE 'AUDIT_VIEWER'
       END
  `);
    await db.query(`
    ALTER TABLE admin_invites
      DROP CONSTRAINT IF EXISTS admin_invites_admin_role_check
  `);
    await db.query(`
    ALTER TABLE admin_invites
      ADD CONSTRAINT admin_invites_admin_role_check
      CHECK (admin_role IN (
        'ACCESS_CONTROL_ADMIN',
        'PAYMENT_SETTLEMENT_OFFICER',
        'ESCROW_RELEASE_OFFICER',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'SELLER_VERIFICATION_SPECIALIST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR',
        'AUDIT_VIEWER'
      ))
  `);
    await db.query(`
        UPDATE admin_invites
             SET invite_department = CASE
                 WHEN invite_department IS NULL OR trim(invite_department) = '' THEN 'TECHNOLOGY_AND_DEVELOPMENT'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN (
                    'PRODUCT_AND_CATEGORY_MANAGEMENT',
                    'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
                    'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
                    'TECHNOLOGY_AND_DEVELOPMENT',
                    'PAYMENTS_AND_FINANCE',
                    'LOGISTICS_AND_FULFILLMENT',
                    'MARKETING_AND_GROWTH',
                    'LEGAL_AND_COMPLIANCE'
                 )
                    THEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_'))
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('INFORMATION_TECHNOLOGY', 'IT', 'OPERATIONS')
                     THEN 'TECHNOLOGY_AND_DEVELOPMENT'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('FINANCE', 'PAYMENTS')
                     THEN 'PAYMENTS_AND_FINANCE'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) = 'ESCROW'
                     THEN 'LOGISTICS_AND_FULFILLMENT'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('DISPUTE', 'DISPUTES', 'DISPUTE_RESOLUTION')
                     THEN 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('RISK_AND_COMPLIANCE', 'COMPLIANCE', 'TRUST_AND_SAFETY')
                     THEN 'LEGAL_AND_COMPLIANCE'
                 WHEN upper(replace(replace(trim(invite_department), '&', 'AND'), ' ', '_')) IN ('SUPPORT', 'CUSTOMER_SUPPORT', 'CUSTOMER_SERVICE')
                     THEN 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE'
                 ELSE 'TECHNOLOGY_AND_DEVELOPMENT'
             END
    `);
    await db.query(`
    ALTER TABLE admin_invites
      ALTER COLUMN invite_department SET NOT NULL
  `);
    await db.query(`
        ALTER TABLE admin_invites
            ADD COLUMN IF NOT EXISTS assigned_employee_id TEXT
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS admin_codes (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            admin_role TEXT NOT NULL CHECK (admin_role IN (
                'ACCESS_CONTROL_ADMIN',
                'PAYMENT_SETTLEMENT_OFFICER',
                'ESCROW_RELEASE_OFFICER',
                'DISPUTE_RESOLUTION_SPECIALIST',
                'TRUST_AND_SAFETY_ANALYST',
                'SELLER_VERIFICATION_SPECIALIST',
                'CUSTOMER_SUPPORT_SPECIALIST',
                'COMPLIANCE_AUDITOR',
                'AUDIT_VIEWER'
            )),
            code_department TEXT NOT NULL DEFAULT 'TECHNOLOGY_AND_DEVELOPMENT' CHECK (code_department IN ('PRODUCT_AND_CATEGORY_MANAGEMENT','SELLER_MANAGEMENT_AND_VENDOR_RELATIONS','BUYER_SUPPORT_AND_CUSTOMER_SERVICE','TECHNOLOGY_AND_DEVELOPMENT','PAYMENTS_AND_FINANCE','LOGISTICS_AND_FULFILLMENT','MARKETING_AND_GROWTH','LEGAL_AND_COMPLIANCE')),
            access_code_hash TEXT NOT NULL,
            assigned_employee_id TEXT,
            created_by UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            expires_at TIMESTAMPTZ NOT NULL,
            used_at TIMESTAMPTZ,
            used_by UUID REFERENCES users(id) ON DELETE SET NULL,
            revoked_at TIMESTAMPTZ,
            revoked_by UUID REFERENCES users(id) ON DELETE SET NULL
        )
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_admin_codes_hash ON admin_codes (access_code_hash)
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_admin_codes_active ON admin_codes (expires_at)
            WHERE used_at IS NULL AND revoked_at IS NULL
    `);
    // Make created_by nullable so IT can generate codes without an admin account
    await db.query(`
        ALTER TABLE admin_codes ALTER COLUMN created_by DROP NOT NULL
    `);
    await db.query(`
        UPDATE users u
           SET admin_department = c.code_department
          FROM admin_codes c
         WHERE u.role = 'admin'
           AND u.admin_department = 'TECHNOLOGY_AND_DEVELOPMENT'
           AND c.used_by = u.id
           AND c.code_department IN (
              'PRODUCT_AND_CATEGORY_MANAGEMENT',
              'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS',
              'BUYER_SUPPORT_AND_CUSTOMER_SERVICE',
              'TECHNOLOGY_AND_DEVELOPMENT',
              'PAYMENTS_AND_FINANCE',
              'LOGISTICS_AND_FULFILLMENT',
              'MARKETING_AND_GROWTH',
              'LEGAL_AND_COMPLIANCE'
           )
           AND c.code_department <> 'TECHNOLOGY_AND_DEVELOPMENT'
    `);
    await db.query(`
    ALTER TABLE admin_invites
      DROP CONSTRAINT IF EXISTS admin_invites_department_check
  `);
    await db.query(`
        ALTER TABLE admin_invites
            ADD CONSTRAINT admin_invites_department_check
            CHECK (invite_department IN ('PRODUCT_AND_CATEGORY_MANAGEMENT','SELLER_MANAGEMENT_AND_VENDOR_RELATIONS','BUYER_SUPPORT_AND_CUSTOMER_SERVICE','TECHNOLOGY_AND_DEVELOPMENT','PAYMENTS_AND_FINANCE','LOGISTICS_AND_FULFILLMENT','MARKETING_AND_GROWTH','LEGAL_AND_COMPLIANCE'))
    `);
}

async function ensureEscrowFinancialTables() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_wallets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          seller_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          available_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
          held_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (held_balance >= 0),
          released_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (released_balance >= 0),
          refunded_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (refunded_balance >= 0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`DROP TRIGGER IF EXISTS trg_seller_wallets_updated_at ON seller_wallets`);
    await db.query(`
        CREATE TRIGGER trg_seller_wallets_updated_at
        BEFORE UPDATE ON seller_wallets
        FOR EACH ROW EXECUTE FUNCTION set_updated_at()
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_wallets_seller_id ON seller_wallets (seller_id)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS escrow_payments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
          refunded_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
          financial_state TEXT NOT NULL DEFAULT 'HELD'
            CHECK (financial_state IN ('HELD','PENDING_RELEASE','RELEASED','REFUNDED','PARTIALLY_REFUNDED','FROZEN')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (order_id, seller_id)
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_payments_order_seller ON escrow_payments (order_id, seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_payments_seller_state ON escrow_payments (seller_id, financial_state)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_payments_state_order ON escrow_payments (financial_state, order_id)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS escrow_ledger (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
          seller_id UUID REFERENCES users(id) ON DELETE SET NULL,
          buyer_id UUID REFERENCES users(id) ON DELETE SET NULL,
          transaction_type TEXT NOT NULL
            CHECK (transaction_type IN ('PAYMENT_HELD','RELEASE','REFUND','PARTIAL_REFUND','ADJUSTMENT','REVERSAL')),
          amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
          balance_before NUMERIC(14,2) NOT NULL CHECK (balance_before >= 0),
          balance_after NUMERIC(14,2) NOT NULL CHECK (balance_after >= 0),
          reference_id TEXT,
          notes TEXT,
          performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
          ip_address INET,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_ledger_order ON escrow_ledger (order_id, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_ledger_seller ON escrow_ledger (seller_id, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_ledger_type ON escrow_ledger (transaction_type, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_ledger_reference ON escrow_ledger (reference_id)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS settlement_releases (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
          release_method TEXT NOT NULL
            CHECK (release_method IN ('AUTO','MANUAL','ADMIN_OVERRIDE')),
          status TEXT NOT NULL DEFAULT 'COMPLETED'
            CHECK (status IN ('PENDING','PROCESSING','COMPLETED','FAILED')),
          released_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (order_id, seller_id) WHERE status = 'COMPLETED'
        )
    `);
    await db.query(`DROP TRIGGER IF EXISTS trg_settlement_releases_updated_at ON settlement_releases`);
    await db.query(`
        CREATE TRIGGER trg_settlement_releases_updated_at
        BEFORE UPDATE ON settlement_releases
        FOR EACH ROW EXECUTE FUNCTION set_updated_at()
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_settlement_releases_seller ON settlement_releases (seller_id, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_settlement_releases_order ON settlement_releases (order_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_settlement_releases_status ON settlement_releases (status)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS escrow_refunds (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
          refund_type TEXT NOT NULL CHECK (refund_type IN ('FULL','PARTIAL')),
          status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PENDING','PROCESSING','COMPLETED','FAILED')),
          reason TEXT,
          performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (order_id, seller_id) WHERE refund_type = 'FULL',
          UNIQUE (order_id, seller_id, amount) WHERE refund_type = 'PARTIAL'
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_refunds_order_seller ON escrow_refunds (order_id, seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_refunds_created ON escrow_refunds (created_at DESC)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS escrow_freezes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          status TEXT NOT NULL DEFAULT 'FROZEN' CHECK (status IN ('FROZEN','UNFROZEN','RESOLVED')),
          reason TEXT,
          performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
          resolved_at TIMESTAMPTZ,
          resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (order_id, seller_id) WHERE status = 'FROZEN'
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_freezes_order_seller ON escrow_freezes (order_id, seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_freezes_status ON escrow_freezes (status)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS escrow_adjustments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
          direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
          reason TEXT,
          performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_adjustments_order_seller ON escrow_adjustments (order_id, seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_adjustments_created ON escrow_adjustments (created_at DESC)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS audit_trail (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
          amount NUMERIC(14,2),
          ip_address INET,
          user_agent TEXT,
          metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_audit_trail_user ON audit_trail (user_id, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_audit_trail_order ON audit_trail (order_id, created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_audit_trail_action ON audit_trail (action, created_at DESC)`);

    await db.query(`
        CREATE OR REPLACE VIEW escrow_records AS
        SELECT
          ep.id,
          ep.order_id,
          ep.seller_id,
          ep.buyer_id,
          ep.amount,
          ep.refunded_amount,
          ep.financial_state,
          o.status AS order_status,
          o.total AS order_total,
          sw.available_balance,
          sw.held_balance,
          sw.released_balance,
          sw.refunded_balance,
          ep.created_at,
          ep.updated_at
        FROM escrow_payments ep
        JOIN orders o ON o.id = ep.order_id
        LEFT JOIN seller_wallets sw ON sw.seller_id = ep.seller_id
    `);
}

async function ensureTradingTables() {
    // trading_posts
    await db.query(`
        CREATE TABLE IF NOT EXISTS trading_posts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          brand TEXT,
          category TEXT NOT NULL,
          condition TEXT NOT NULL CHECK (condition IN ('like_new', 'good', 'fair', 'poor')),
          price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
          currency TEXT NOT NULL DEFAULT 'PHP',
          fulfillment_method TEXT NOT NULL CHECK (fulfillment_method IN ('meetup', 'deliver')),
          payment_method TEXT NOT NULL CHECK (payment_method IN ('cash_on_meetup', 'online_escrow')),
          location TEXT NOT NULL,
          is_trade_open BOOLEAN NOT NULL DEFAULT FALSE,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'deleted')),
          images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
          video_url TEXT,
          view_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_posts_seller_id ON trading_posts (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_posts_status ON trading_posts (status)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_posts_category ON trading_posts (category)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_posts_created_at ON trading_posts (created_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_posts_price ON trading_posts (price)`);

    // trading_post_comments
    await db.query(`
        CREATE TABLE IF NOT EXISTS trading_post_comments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          post_id UUID NOT NULL REFERENCES trading_posts(id) ON DELETE CASCADE,
          author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          parent_comment_id UUID REFERENCES trading_post_comments(id) ON DELETE CASCADE,
          content TEXT NOT NULL CHECK (length(trim(content)) > 0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_comments_post_id ON trading_post_comments (post_id, created_at ASC)`);

    // trading_transactions
    await db.query(`
        CREATE TABLE IF NOT EXISTS trading_transactions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          post_id UUID NOT NULL REFERENCES trading_posts(id) ON DELETE RESTRICT,
          seller_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
          conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
          contract_type TEXT CHECK (contract_type IN ('A', 'B')),
          buyer_contract_choice TEXT CHECK (buyer_contract_choice IN ('A', 'B')),
          seller_contract_choice TEXT CHECK (seller_contract_choice IN ('A', 'B')),
          inspection_period_days INTEGER CHECK (inspection_period_days IN (3, 7, 14)),
          inspection_cost_responsibility TEXT CHECK (inspection_cost_responsibility IN ('buyer', 'seller', 'shared')),
          seller_agreed_at TIMESTAMPTZ,
          buyer_agreed_at TIMESTAMPTZ,
          contract_signed_at TIMESTAMPTZ,
          contract_pdf_url TEXT,
          selected_payment_method TEXT,
          payment_selected_at TIMESTAMPTZ,
          buyer_fulfillment_choice TEXT CHECK (buyer_fulfillment_choice IN ('deliver', 'pickup', 'meetup')),
          seller_fulfillment_choice TEXT CHECK (seller_fulfillment_choice IN ('deliver', 'pickup', 'meetup')),
          fulfillment_method TEXT CHECK (fulfillment_method IN ('deliver', 'pickup', 'meetup')),
          fulfillment_agreed_at TIMESTAMPTZ,
          agreement_completed_at TIMESTAMPTZ,
          inspection_branch_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          inspection_branch_name TEXT,
          inspection_branch_address TEXT,
          inspection_branch_city TEXT,
          inspection_branch_selected_at TIMESTAMPTZ,
          inspection_deadline_at TIMESTAMPTZ,
          inspection_status TEXT CHECK (inspection_status IN ('pending', 'passed', 'failed')),
          inspection_status_note TEXT,
          inspection_submitted_at TIMESTAMPTZ,
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contract_mismatch', 'contract_signed', 'awaiting_branch_selection', 'awaiting_payment_method', 'awaiting_fulfillment', 'agreement_completed', 'inspection_pending', 'inspection_passed', 'inspection_failed', 'payment_held', 'completed', 'disputed', 'cancelled')),
          payment_intent_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_transactions_post_id ON trading_transactions (post_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_transactions_buyer_id ON trading_transactions (buyer_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_transactions_seller_id ON trading_transactions (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_transactions_conversation_id ON trading_transactions (conversation_id)`);
    await db.query(`
        ALTER TABLE trading_transactions
          ADD COLUMN IF NOT EXISTS buyer_contract_choice TEXT CHECK (buyer_contract_choice IN ('A', 'B')),
          ADD COLUMN IF NOT EXISTS seller_contract_choice TEXT CHECK (seller_contract_choice IN ('A', 'B')),
          ADD COLUMN IF NOT EXISTS contract_signed_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS selected_payment_method TEXT,
          ADD COLUMN IF NOT EXISTS payment_selected_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS buyer_fulfillment_choice TEXT CHECK (buyer_fulfillment_choice IN ('deliver', 'pickup', 'meetup')),
          ADD COLUMN IF NOT EXISTS seller_fulfillment_choice TEXT CHECK (seller_fulfillment_choice IN ('deliver', 'pickup', 'meetup')),
          ADD COLUMN IF NOT EXISTS fulfillment_method TEXT CHECK (fulfillment_method IN ('deliver', 'pickup', 'meetup')),
          ADD COLUMN IF NOT EXISTS fulfillment_agreed_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS agreement_completed_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS inspection_branch_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS inspection_branch_name TEXT,
          ADD COLUMN IF NOT EXISTS inspection_branch_address TEXT,
          ADD COLUMN IF NOT EXISTS inspection_branch_city TEXT,
          ADD COLUMN IF NOT EXISTS inspection_branch_selected_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS inspection_deadline_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS inspection_status TEXT CHECK (inspection_status IN ('pending', 'passed', 'failed')),
          ADD COLUMN IF NOT EXISTS inspection_status_note TEXT,
          ADD COLUMN IF NOT EXISTS inspection_submitted_at TIMESTAMPTZ
    `);
    await db.query(`
        UPDATE trading_transactions
           SET buyer_contract_choice = CASE
                 WHEN buyer_contract_choice IS NULL AND buyer_agreed_at IS NOT NULL THEN contract_type
                 ELSE buyer_contract_choice
               END,
               seller_contract_choice = CASE
                 WHEN seller_contract_choice IS NULL AND seller_agreed_at IS NOT NULL THEN contract_type
                 ELSE seller_contract_choice
               END,
               contract_signed_at = CASE
                 WHEN contract_signed_at IS NULL AND status IN ('contract_agreed', 'payment_held', 'completed') THEN COALESCE(seller_agreed_at, buyer_agreed_at, updated_at)
                 ELSE contract_signed_at
               END,
               agreement_completed_at = CASE
                 WHEN agreement_completed_at IS NULL AND status IN ('payment_held', 'completed') THEN COALESCE(updated_at, NOW())
                 ELSE agreement_completed_at
               END,
               selected_payment_method = CASE
                 WHEN selected_payment_method IS NULL AND payment_intent_id IS NOT NULL THEN 'online_escrow'
                 ELSE selected_payment_method
               END
    `);
    await db.query(`
        UPDATE trading_transactions
           SET status = CASE
                 WHEN status = 'contract_proposed' THEN
                   CASE
                     WHEN buyer_contract_choice IS NOT NULL AND seller_contract_choice IS NOT NULL AND buyer_contract_choice != seller_contract_choice THEN 'contract_mismatch'
                     WHEN COALESCE(contract_type, buyer_contract_choice, seller_contract_choice) = 'B' THEN 'awaiting_branch_selection'
                     WHEN COALESCE(contract_type, buyer_contract_choice, seller_contract_choice) = 'A' THEN 'awaiting_payment_method'
                     ELSE 'pending'
                   END
                 WHEN status = 'contract_agreed' THEN
                   CASE
                     WHEN COALESCE(contract_type, buyer_contract_choice, seller_contract_choice) = 'B' AND inspection_branch_user_id IS NULL THEN 'awaiting_branch_selection'
                     WHEN selected_payment_method IS NULL THEN 'awaiting_payment_method'
                     WHEN fulfillment_method IS NULL THEN 'awaiting_fulfillment'
                     ELSE 'agreement_completed'
                   END
                 ELSE status
               END
    `);
    await db.query(`
        ALTER TABLE trading_transactions
          DROP CONSTRAINT IF EXISTS trading_transactions_status_check
    `);
    await db.query(`
        ALTER TABLE trading_transactions
          ADD CONSTRAINT trading_transactions_status_check
          CHECK (status IN ('pending', 'contract_mismatch', 'contract_signed', 'awaiting_branch_selection', 'awaiting_payment_method', 'awaiting_fulfillment', 'agreement_completed', 'inspection_pending', 'inspection_passed', 'inspection_failed', 'payment_held', 'completed', 'disputed', 'cancelled'))
    `);

    // trading_trade_offers
    await db.query(`
        CREATE TABLE IF NOT EXISTS trading_trade_offers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          transaction_id UUID NOT NULL REFERENCES trading_transactions(id) ON DELETE CASCADE,
          conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          offered_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          offered_item_title TEXT NOT NULL,
          offered_item_condition TEXT NOT NULL,
          offered_item_description TEXT NOT NULL,
          offered_item_images TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trading_offers_conversation_id ON trading_trade_offers (conversation_id)`);

    // Add trading_post_id to conversations
    await db.query(`
        ALTER TABLE conversations
          ADD COLUMN IF NOT EXISTS trading_post_id UUID REFERENCES trading_posts(id) ON DELETE SET NULL
    `);
    await db.query(`
        ALTER TABLE conversations
          ALTER COLUMN product_id DROP NOT NULL
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_conversations_trading_post_id
          ON conversations (trading_post_id) WHERE trading_post_id IS NOT NULL
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_trading_unique
          ON conversations (buyer_id, seller_id, trading_post_id)
          WHERE trading_post_id IS NOT NULL
    `);
}

const TRADING_CONTRACT_TYPES = new Set(['A', 'B']);
const TRADING_PAYMENT_METHODS = [
    'gcash',
    'maya',
    'credit',
    'debit',
    'paymongo',
    'paypal',
    'visa',
    'cod',
    'bank_transfer',
    'cash',
    'online_escrow',
];
const TRADING_PAYMENT_METHOD_SET = new Set(TRADING_PAYMENT_METHODS);
const TRADING_FULFILLMENT_METHODS = ['deliver', 'pickup', 'meetup'];
const TRADING_FULFILLMENT_METHOD_SET = new Set(TRADING_FULFILLMENT_METHODS);

function tradingDisplayNameSql(alias) {
    return `CASE
        WHEN ${alias}.seller_can_sell = TRUE
         AND ${alias}.seller_type = 'business'
         AND TRIM(${alias}.store_name) != ''
         AND ${alias}.store_name IS NOT NULL
        THEN ${alias}.store_name
        ELSE ${alias}.name
      END`;
}

function normalizeTradingPaymentMethod(value) {
    const normalized = String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
    return TRADING_PAYMENT_METHOD_SET.has(normalized) ? normalized : null;
}

function normalizeTradingFulfillmentMethod(value) {
    const normalized = String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
    return TRADING_FULFILLMENT_METHOD_SET.has(normalized) ? normalized : null;
}

function buildBranchAddress(row) {
    return row?.inspection_branch_address
        || row?.branch_address
        || row?.inspection_branch_city
        || row?.branch_city
        || 'Address pending';
}

function serializeTradingTransaction(row) {
    if (!row) return null;

    const branchName = row.inspection_branch_name || row.branch_name || null;
    const branchCity = row.inspection_branch_city || row.branch_city || null;
    const branchAddress = branchName ? buildBranchAddress(row) : null;
    const contractMismatch = Boolean(
        row.buyer_contract_choice &&
        row.seller_contract_choice &&
        row.buyer_contract_choice !== row.seller_contract_choice
    );

    let nextAction = 'choose_contract';
    if (row.contract_signed_at) {
        if (row.contract_type === 'B' && !row.inspection_branch_user_id) {
            nextAction = 'seller_choose_branch';
        } else if (!row.selected_payment_method) {
            nextAction = 'buyer_choose_payment';
        } else if (!row.fulfillment_method) {
            nextAction = 'agree_fulfillment';
        } else if (row.status === 'inspection_pending') {
            nextAction = 'inspection_pending';
        } else {
            nextAction = 'agreement_complete';
        }
    } else if (contractMismatch) {
        nextAction = 'resolve_contract_mismatch';
    }

    return {
        id: row.id,
        conversation_id: row.conversation_id,
        post_id: row.post_id,
        seller_id: row.seller_id,
        buyer_id: row.buyer_id,
        status: row.status,
        contract_type: row.contract_type,
        buyer_contract_choice: row.buyer_contract_choice,
        seller_contract_choice: row.seller_contract_choice,
        buyer_agreed_at: row.buyer_agreed_at,
        seller_agreed_at: row.seller_agreed_at,
        contract_signed_at: row.contract_signed_at,
        contract_pdf_url: row.contract_pdf_url,
        selected_payment_method: row.selected_payment_method,
        payment_selected_at: row.payment_selected_at,
        buyer_fulfillment_choice: row.buyer_fulfillment_choice,
        seller_fulfillment_choice: row.seller_fulfillment_choice,
        fulfillment_method: row.fulfillment_method,
        fulfillment_agreed_at: row.fulfillment_agreed_at,
        agreement_completed_at: row.agreement_completed_at,
        contract_mismatch: contractMismatch,
        next_action: nextAction,
        item: {
            title: row.item_title,
            description: row.item_description,
            condition: row.item_condition,
            brand: row.item_brand,
            category: row.item_category,
            price: row.item_price,
            currency: row.item_currency,
            primary_image: row.item_primary_image ?? null,
        },
        seller: {
            id: row.seller_id,
            name: row.seller_name,
            avatar_url: row.seller_avatar_url ?? null,
            contact: row.seller_contact ?? null,
            id_number: row.seller_id_number ?? null,
        },
        buyer: {
            id: row.buyer_id,
            name: row.buyer_name,
            avatar_url: row.buyer_avatar_url ?? null,
            contact: row.buyer_contact ?? null,
            id_number: row.buyer_id_number ?? null,
        },
        inspection: {
            required: row.contract_type === 'B',
            status: row.inspection_status ?? (row.contract_type === 'B' && branchName ? 'pending' : null),
            note: row.inspection_status_note ?? null,
            submitted_at: row.inspection_submitted_at ?? null,
            deadline_at: row.inspection_deadline_at ?? null,
            branch: branchName ? {
                id: row.inspection_branch_user_id ?? null,
                name: branchName,
                city: branchCity,
                address: branchAddress,
            } : null,
        },
    };
}

async function getTradingConversationOrThrow(conversationId, userId = null) {
    const result = await db.query(
        'SELECT id, buyer_id, seller_id, trading_post_id FROM conversations WHERE id = $1',
        [conversationId]
    );
    if (!result.rows.length) {
        const err = new Error('Conversation not found.');
        err.status = 404;
        throw err;
    }
    const conversation = result.rows[0];
    if (userId && conversation.buyer_id !== userId && conversation.seller_id !== userId) {
        const err = new Error('You are not a participant in this conversation.');
        err.status = 403;
        throw err;
    }
    return conversation;
}

async function ensureTradingTransactionForConversation(conversationId) {
    const conversation = await getTradingConversationOrThrow(conversationId);
    const existing = await db.query(
        'SELECT * FROM trading_transactions WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 1',
        [conversationId]
    );
    if (existing.rows.length) return existing.rows[0];

    if (!conversation.trading_post_id) {
        const err = new Error('This conversation is not linked to a trading post.');
        err.status = 400;
        throw err;
    }

    const created = await db.query(
        `INSERT INTO trading_transactions (id, post_id, seller_id, buyer_id, conversation_id, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING *`,
        [uuid(), conversation.trading_post_id, conversation.seller_id, conversation.buyer_id, conversationId]
    );
    return created.rows[0];
}

async function getTradingTransactionRowByConversation(conversationId) {
    const sellerNameSql = tradingDisplayNameSql('seller');
    const branchNameSql = tradingDisplayNameSql('branch');
    const result = await db.query(
        `SELECT tt.*,
                tp.title AS item_title,
                tp.description AS item_description,
                tp.condition AS item_condition,
                tp.brand AS item_brand,
                tp.category AS item_category,
                tp.price AS item_price,
                tp.currency AS item_currency,
                tp.images[1] AS item_primary_image,
                ${sellerNameSql} AS seller_name,
                seller.avatar_url AS seller_avatar_url,
                seller.phone AS seller_contact,
                seller.government_id_number AS seller_id_number,
                buyer.name AS buyer_name,
                buyer.avatar_url AS buyer_avatar_url,
                buyer.phone AS buyer_contact,
                buyer.government_id_number AS buyer_id_number,
                ${branchNameSql} AS branch_name,
                branch.avatar_url AS branch_avatar_url,
                branch.business_address AS branch_address,
                branch.business_city AS branch_city
           FROM trading_transactions tt
           JOIN trading_posts tp ON tp.id = tt.post_id
           JOIN users seller ON seller.id = tt.seller_id
           JOIN users buyer ON buyer.id = tt.buyer_id
           LEFT JOIN users branch ON branch.id = tt.inspection_branch_user_id
          WHERE tt.conversation_id = $1
          ORDER BY tt.created_at DESC
          LIMIT 1`,
        [conversationId]
    );
    return result.rows[0] ?? null;
}

async function listAvailableInspectionBranches(itemCategory, sellerId) {
    const displayNameSql = tradingDisplayNameSql('u');
    const categoryLike = String(itemCategory ?? '').trim() ? `%${String(itemCategory).trim()}%` : null;
    const result = await db.query(
        `SELECT u.id,
                ${displayNameSql} AS name,
                u.business_type,
                u.business_address,
                u.business_city,
                u.lives_in,
                u.avatar_url,
                u.is_verified,
                CASE
                  WHEN $2::text IS NOT NULL AND COALESCE(u.business_type, '') ILIKE $2 THEN 0
                  ELSE 1
                END AS category_rank
           FROM users u
          WHERE u.role = 'seller'
            AND u.seller_type = 'business'
            AND u.seller_can_sell = TRUE
            AND u.deleted_at IS NULL
            AND u.id <> $1
          ORDER BY category_rank ASC, u.is_verified DESC, name ASC
          LIMIT 20`,
        [sellerId, categoryLike]
    );

    return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        business_type: row.business_type ?? null,
        city: row.business_city || row.lives_in || null,
        address: row.business_address || row.business_city || row.lives_in || 'Address pending',
        avatar_url: row.avatar_url ?? null,
        verified: Boolean(row.is_verified),
        supports_item_type: categoryLike ? row.category_rank === 0 : true,
    }));
}

async function getTradingConversationAgreementPayload(conversationId) {
    const row = await getTradingTransactionRowByConversation(conversationId);
    if (!row) {
        return { transaction: null, available_branches: [] };
    }
    const transaction = serializeTradingTransaction(row);
    const availableBranches = transaction?.contract_type === 'B' && !transaction?.inspection?.branch
        ? await listAvailableInspectionBranches(transaction.item?.category, row.seller_id)
        : [];
    return { transaction, available_branches: availableBranches };
}

async function emitTradingTransactionUpdate(conversationId, message, notificationType = 'info') {
    const payload = await getTradingConversationAgreementPayload(conversationId);
    const enriched = { ...payload, message, notification_type: notificationType };

    try {
        io.to(`trading:chat:${conversationId}`).emit('trading:transaction_updated', enriched);
        if (payload.transaction?.buyer_id) {
            io.to(`trading:user:${payload.transaction.buyer_id}`).emit('trading:transaction_updated', enriched);
        }
        if (payload.transaction?.seller_id) {
            io.to(`trading:user:${payload.transaction.seller_id}`).emit('trading:transaction_updated', enriched);
        }
    } catch (socketErr) {
        console.warn('[Socket] trading:transaction_updated emit failed:', formatError(socketErr));
    }

    return enriched;
}

async function ensureGoogleOAuthColumns() {
    // Add Google OAuth support to users table
    await db.query(`
        ALTER TABLE users 
        ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE
    `);

    // Create index for Google ID lookups
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_users_google_id ON users (google_id)
    `);

    // Create unique index for non-null Google IDs
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id_unique 
        ON users (google_id) WHERE google_id IS NOT NULL
    `);
}

async function ensureProductColumns() {
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT 'NEW'
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS condition_note TEXT
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS seller_currency TEXT NOT NULL DEFAULT 'PHP'
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS seller_price NUMERIC(12,2)
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS seller_original_price NUMERIC(12,2)
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS discount INTEGER CHECK (discount IS NULL OR (discount >= 0 AND discount <= 100))
  `);
    await db.query(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS archive_expires_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ
  `);
    await db.query(`
    ALTER TABLE products
      DROP CONSTRAINT IF EXISTS products_condition_check
  `);
    await db.query(`
    ALTER TABLE products
      ADD CONSTRAINT products_condition_check CHECK (condition IN ('NEW', 'USED'))
  `);
    await db.query(`
    UPDATE products
       SET seller_currency = COALESCE(NULLIF(UPPER(TRIM(seller_currency)), ''), 'PHP'),
           seller_price = COALESCE(seller_price, price),
           seller_original_price = CASE
             WHEN seller_original_price IS NULL THEN original_price
             ELSE seller_original_price
           END
  `);
    await db.query(
        `UPDATE products
            SET archive_expires_at = archived_at + ($1::int * INTERVAL '1 day')
          WHERE archived_at IS NOT NULL
            AND archive_expires_at IS NULL
            AND purged_at IS NULL`,
        [Math.max(PRODUCT_ARCHIVE_GRACE_DAYS, 1)]
    );
    await db.query(`
    UPDATE products
       SET is_active = FALSE
     WHERE archived_at IS NOT NULL
       AND is_active = TRUE
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_products_archive_status
      ON products (seller_id, archived_at, archive_expires_at, purged_at)
  `);
}

async function ensureMessageColumns() {
    await db.query(`
    ALTER TABLE messages
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ
  `);
    await db.query(`
    UPDATE messages
       SET updated_at = COALESCE(updated_at, created_at, NOW())
     WHERE updated_at IS NULL
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_messages_sender_id
      ON messages (sender_id, created_at DESC)
  `);
}

async function ensureOrderTrackingLocationTable() {
    await db.query(`
    CREATE TABLE IF NOT EXISTS order_tracking_locations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      label TEXT,
      latitude NUMERIC(10,6) NOT NULL,
      longitude NUMERIC(10,6) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_order_tracking_locations_order_id
      ON order_tracking_locations (order_id, created_at ASC)
  `);
}

async function ensureFeedbackTable() {
    await db.query(`
    CREATE OR REPLACE FUNCTION set_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
    await db.query(`
    CREATE TABLE IF NOT EXISTS feedback_entries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
    await db.query(`
    CREATE INDEX IF NOT EXISTS idx_feedback_entries_user_id
      ON feedback_entries (user_id, created_at DESC)
  `);
    await db.query(`
    DROP TRIGGER IF EXISTS trg_feedback_entries_updated_at ON feedback_entries
  `);
    await db.query(`
    CREATE TRIGGER trg_feedback_entries_updated_at
    BEFORE UPDATE ON feedback_entries
    FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `);
}

async function ensureTrustSystemTables() {
    // 1. Alter Users Table
    await db.query(`
        ALTER TABLE users
            ADD COLUMN IF NOT EXISTS trust_score INTEGER DEFAULT 50 CHECK (trust_score BETWEEN 0 AND 100),
            ADD COLUMN IF NOT EXISTS trust_category TEXT DEFAULT 'MODERATE' CHECK (trust_category IN ('EXCELLENT','GOOD','MODERATE','RISKY','HIGH_RISK')),
            ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
            ADD COLUMN IF NOT EXISTS response_time_avg INTEGER,
            ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ
    `).catch(() => { });

    // 2. Seller Verifications Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_verifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
            submission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            review_date TIMESTAMPTZ,
            reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
            rejection_reason TEXT,
            additional_info_request TEXT,
            expiration_date TIMESTAMPTZ,
            government_id_type TEXT,
            government_id_url TEXT,
            selfie_url TEXT,
            business_permit_url TEXT,
            store_name TEXT,
            store_description TEXT,
            contact_phone TEXT,
            contact_email TEXT,
            bank_name TEXT,
            bank_account_number TEXT,
            gcash_number TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // 3. Verification Documents Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS verification_documents (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            verification_id UUID NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
            document_type TEXT NOT NULL
                CHECK (document_type IN ('GOVERNMENT_ID','SELFIE','BUSINESS_PERMIT','STORE_PHOTO','OTHER')),
            file_url TEXT NOT NULL,
            s3_key TEXT,
            file_name TEXT,
            file_size INTEGER,
            mime_type TEXT,
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','APPROVED','REJECTED')),
            rejection_note TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // 4. Verification Logs Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS verification_logs (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            verification_id UUID NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
            action TEXT NOT NULL
                CHECK (action IN ('SUBMITTED','APPROVED','REJECTED','SUSPENDED',
                                   'REQUEST_INFO','RESUBMITTED','EXPIRED','UNSUSPENDED')),
            performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
            note TEXT,
            previous_status TEXT,
            new_status TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // 5. Trust Scores Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS trust_scores (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            score INTEGER NOT NULL DEFAULT 50 CHECK (score BETWEEN 0 AND 100),
            category TEXT NOT NULL DEFAULT 'MODERATE'
                CHECK (category IN ('EXCELLENT','GOOD','MODERATE','RISKY','HIGH_RISK')),
            verification_score INTEGER NOT NULL DEFAULT 0,
            account_age_score INTEGER NOT NULL DEFAULT 0,
            order_completion_score INTEGER NOT NULL DEFAULT 0,
            delivery_success_score INTEGER NOT NULL DEFAULT 0,
            customer_rating_score INTEGER NOT NULL DEFAULT 0,
            dispute_history_score INTEGER NOT NULL DEFAULT 0,
            refund_frequency_score INTEGER NOT NULL DEFAULT 0,
            response_time_score INTEGER NOT NULL DEFAULT 0,
            cancellation_rate_score INTEGER NOT NULL DEFAULT 0,
            last_calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            calculation_version INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (seller_id)
        )
    `);

    // 6. Trust Score History Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS trust_score_history (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            previous_score INTEGER,
            new_score INTEGER NOT NULL,
            previous_category TEXT,
            new_category TEXT NOT NULL,
            change_reason TEXT,
            triggered_by TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // 7. Seller Badges Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_badges (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            badge_type TEXT NOT NULL
                CHECK (badge_type IN ('VERIFIED_SELLER','TOP_SELLER','TRUSTED_SELLER',
                                      'FAST_RESPONDER','HIGH_VOLUME','RISING_STAR')),
            awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            expires_at TIMESTAMPTZ,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            criteria_snapshot JSONB,
            UNIQUE (seller_id, badge_type)
        )
    `);

    // 8. Seller Risk Flags Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_risk_flags (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            flag_type TEXT NOT NULL
                CHECK (flag_type IN ('HIGH_REFUND_RATE','FREQUENT_DISPUTES','MULTIPLE_COMPLAINTS',
                                     'SUSPICIOUS_REVIEWS','SUSPICIOUS_TRANSACTIONS','ACCOUNT_FLAG',
                                     'RAPID_PRICE_CHANGES','FAKE_STOCK')),
            severity TEXT NOT NULL DEFAULT 'MEDIUM'
                CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
            description TEXT,
            evidence JSONB,
            status TEXT NOT NULL DEFAULT 'OPEN'
                CHECK (status IN ('OPEN','INVESTIGATING','RESOLVED','DISMISSED')),
            resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
            resolved_at TIMESTAMPTZ,
            resolution_note TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // 9. Notifications Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS notifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            type TEXT NOT NULL
                CHECK (type IN ('VERIFICATION_SUBMITTED','VERIFICATION_APPROVED','VERIFICATION_REJECTED',
                                 'TRUST_SCORE_CHANGED','BADGE_EARNED','BADGE_LOST','RISK_WARNING',
                                 'VERIFICATION_EXPIRING','INFO_REQUESTED','GENERAL')),
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            data JSONB,
            is_read BOOLEAN NOT NULL DEFAULT FALSE,
            read_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // Indices
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_verifications_seller_id ON seller_verifications (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_verifications_status ON seller_verifications (status)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_verification_documents_verification_id ON verification_documents (verification_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_verification_logs_verification_id ON verification_logs (verification_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trust_scores_seller_id ON trust_scores (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trust_score_history_seller_id ON trust_score_history (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_badges_seller_id ON seller_badges (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_risk_flags_seller_id ON seller_risk_flags (seller_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_risk_flags_status ON seller_risk_flags (status)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (user_id, is_read)`);
}

// ── TRUST AND REPUTATION SYSTEM SERVICE ──

async function getTrustScoreCategory(score) {
    if (score >= 90) return 'EXCELLENT';
    if (score >= 75) return 'GOOD';
    if (score >= 60) return 'MODERATE';
    if (score >= 40) return 'RISKY';
    return 'HIGH_RISK';
}

async function createNotification(userId, type, title, message, data = null) {
    try {
        await db.query(
            `INSERT INTO notifications (id, user_id, type, title, message, data)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [uuid(), userId, type, title, message, data ? JSON.stringify(data) : null]
        );
        // Broadcast via socket to room user:userId
        if (typeof io !== 'undefined') {
            io.to(`user:${userId}`).emit('notification_received', {
                type,
                title,
                message,
                data
            });
        }
    } catch (err) {
        console.error('[NotificationService] Failed to create notification:', err);
    }
}

async function calculateTrustScore(sellerId) {
    try {
        // 1. Fetch user/seller info
        const userRes = await db.query(
            `SELECT created_at, verification_status, response_time_avg, avg_rating 
             FROM users WHERE id = $1 AND role = 'seller'`,
            [sellerId]
        );
        if (!userRes.rows.length) return null;
        const user = userRes.rows[0];

        // 2. Fetch order metrics via order_items joined with orders
        const ordersRes = await db.query(
            `SELECT o.id, o.status, o.estimated_delivery_date, o.updated_at
             FROM orders o
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        const orders = ordersRes.rows;

        // Count unique orders
        const uniqueOrderIds = new Set(orders.map(o => o.id));
        const total_orders = uniqueOrderIds.size;

        // Count disputes
        const disputesRes = await db.query(
            `SELECT COUNT(DISTINCT d.id) as count
             FROM disputes d
             JOIN orders o ON d.order_id = o.id
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        const disputes = parseInt(disputesRes.rows[0]?.count ?? 0, 10);

        // Analyze order states
        let completed = 0;
        let cancelled = 0;
        let refunded = 0;
        let on_time_deliveries = 0;

        orders.forEach(o => {
            if (['COMPLETED', 'HANDOVER_VERIFIED', 'DELIVERED'].includes(o.status)) {
                completed++;
                // On-time check
                if (!o.estimated_delivery_date || new Date(o.updated_at) <= new Date(o.estimated_delivery_date)) {
                    on_time_deliveries++;
                }
            } else if (o.status === 'CANCELLED') {
                cancelled++;
            } else if (o.status === 'REFUNDED') {
                refunded++;
            }
        });

        // 3. Compute factor scores
        // Verification (20%)
        let verification_score = 0;
        const vStatus = user.verification_status || 'UNVERIFIED';
        if (vStatus === 'VERIFIED') verification_score = 100;
        else if (vStatus === 'PENDING') verification_score = 40;
        else if (vStatus === 'REJECTED') verification_score = 0;
        else if (vStatus === 'SUSPENDED') verification_score = -50;
        else verification_score = 0;

        // Account Age (10%)
        const ageInMs = Date.now() - new Date(user.created_at).getTime();
        const ageInDays = ageInMs / (1000 * 60 * 60 * 24);
        let account_age_score = 20;
        if (ageInDays >= 365) account_age_score = 100;
        else if (ageInDays >= 180) account_age_score = 85;
        else if (ageInDays >= 90) account_age_score = 70;
        else if (ageInDays >= 30) account_age_score = 50;

        // Order Completion (15%)
        let order_completion_score = 80; // Baseline default for <5 orders
        if (total_orders >= 5) {
            order_completion_score = Math.round((completed / total_orders) * 100);
        }

        // Delivery Success (10%)
        let delivery_success_score = 80; // Default
        if (completed > 0) {
            delivery_success_score = Math.round((on_time_deliveries / completed) * 100);
        }

        // Customer Rating (15%)
        const ratingAvg = parseFloat(user.avg_rating ?? 0);
        let customer_rating_score = 80; // Default rating score
        if (ratingAvg > 0) {
            customer_rating_score = Math.round(ratingAvg * 20);
        }

        // Dispute History (10%)
        let dispute_history_score = 100;
        if (total_orders > 0) {
            dispute_history_score = Math.max(0, Math.round(100 - (disputes / total_orders * 200)));
        }

        // Refund Frequency (8%)
        let refund_frequency_score = 100;
        if (total_orders > 0) {
            refund_frequency_score = Math.max(0, Math.round(100 - (refunded / total_orders * 200)));
        }

        // Response Time (7%)
        let response_time_score = 80; // Default
        const respTime = user.response_time_avg;
        if (respTime !== null && respTime !== undefined) {
            if (respTime <= 60) response_time_score = 100;
            else if (respTime <= 240) response_time_score = 80;
            else if (respTime <= 720) response_time_score = 60;
            else if (respTime <= 1440) response_time_score = 40;
            else response_time_score = 20;
        }

        // Cancellation Rate (5%)
        let cancellation_rate_score = 100;
        if (total_orders > 0) {
            cancellation_rate_score = Math.max(0, Math.round(100 - (cancelled / total_orders * 200)));
        }

        // 4. Calculate total score
        let total_score = Math.round(
            verification_score * 0.20 +
            account_age_score * 0.10 +
            order_completion_score * 0.15 +
            delivery_success_score * 0.10 +
            customer_rating_score * 0.15 +
            dispute_history_score * 0.10 +
            refund_frequency_score * 0.08 +
            response_time_score * 0.07 +
            cancellation_rate_score * 0.05
        );

        // Clamp
        total_score = Math.max(0, Math.min(100, total_score));
        const category = await getTrustScoreCategory(total_score);

        // Fetch previous score for logging history
        const prevScoreRes = await db.query(
            `SELECT score, category FROM trust_scores WHERE seller_id = $1`,
            [sellerId]
        );

        let previous_score = null;
        let previous_category = null;

        if (prevScoreRes.rows.length) {
            previous_score = prevScoreRes.rows[0].score;
            previous_category = prevScoreRes.rows[0].category;

            // Update
            await db.query(
                `UPDATE trust_scores 
                 SET score = $2, category = $3, verification_score = $4, account_age_score = $5,
                     order_completion_score = $6, delivery_success_score = $7, customer_rating_score = $8,
                     dispute_history_score = $9, refund_frequency_score = $10, response_time_score = $11,
                     cancellation_rate_score = $12, last_calculated_at = NOW(), updated_at = NOW()
                 WHERE seller_id = $1`,
                [
                    sellerId, total_score, category, verification_score, account_age_score,
                    order_completion_score, delivery_success_score, customer_rating_score,
                    dispute_history_score, refund_frequency_score, response_time_score, cancellation_rate_score
                ]
            );
        } else {
            // Insert
            await db.query(
                `INSERT INTO trust_scores (
                    seller_id, score, category, verification_score, account_age_score,
                    order_completion_score, delivery_success_score, customer_rating_score,
                    dispute_history_score, refund_frequency_score, response_time_score, cancellation_rate_score
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
                [
                    sellerId, total_score, category, verification_score, account_age_score,
                    order_completion_score, delivery_success_score, customer_rating_score,
                    dispute_history_score, refund_frequency_score, response_time_score, cancellation_rate_score
                ]
            );
        }

        // Log history if changed
        if (previous_score !== total_score) {
            await db.query(
                `INSERT INTO trust_score_history (
                    id, seller_id, previous_score, new_score, previous_category, new_category, change_reason, triggered_by
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                [uuid(), sellerId, previous_score, total_score, previous_category, category, 'Periodic calculation/event', 'SYSTEM']
            );

            // Update users table denormalized columns
            await db.query(
                `UPDATE users SET trust_score = $2, trust_category = $3, updated_at = NOW() WHERE id = $1`,
                [sellerId, total_score, category]
            );

            // Send notification to seller
            await createNotification(
                sellerId,
                'TRUST_SCORE_CHANGED',
                'Trust Score Updated',
                `Your Trust Score has been updated to ${total_score} (${category}).`,
                { previous_score, new_score: total_score, previous_category, new_category: category }
            );
        }

        // Run Badges and Risk Flags assessments
        await evaluateBadges(sellerId);
        await checkRiskFlags(sellerId);

        return {
            sellerId,
            score: total_score,
            category,
            breakdown: {
                verification_score,
                account_age_score,
                order_completion_score,
                delivery_success_score,
                customer_rating_score,
                dispute_history_score,
                refund_frequency_score,
                response_time_score,
                cancellation_rate_score
            }
        };
    } catch (err) {
        console.error(`[TrustScoreService] Failed to calculate score for seller ${sellerId}:`, err);
        return null;
    }
}

// Debounce map for event calculations (prevent rapid consecutive recalculations)
const trustScoreDebounceMap = new Map();

async function triggerSellerTrustUpdateFromOrder(orderId, eventName) {
    try {
        const res = await db.query(
            `SELECT DISTINCT seller_id FROM order_items WHERE order_id = $1`,
            [orderId]
        );
        for (const row of res.rows) {
            await updateTrustScoreOnEvent(row.seller_id, eventName);
        }
    } catch (err) {
        console.error(`[triggerSellerTrustUpdateFromOrder] Error:`, err);
    }
}

async function updateTrustScoreOnEvent(sellerId, eventName) {
    const now = Date.now();
    const lastRan = trustScoreDebounceMap.get(sellerId) || 0;
    if (now - lastRan < 5000) {
        // Skip within 5 seconds to avoid overloading DB
        return;
    }
    trustScoreDebounceMap.set(sellerId, now);
    // Recalculate asynchronously
    calculateTrustScore(sellerId).catch(err => {
        console.error(`[TrustScoreEvent] Error recalculating score on event ${eventName}:`, err);
    });
}

async function evaluateBadges(sellerId) {
    try {
        // 1. Fetch trust score and user info
        const userRes = await db.query(
            `SELECT created_at, verification_status, response_time_avg, avg_rating 
             FROM users WHERE id = $1 AND role = 'seller'`,
            [sellerId]
        );
        if (!userRes.rows.length) return;
        const user = userRes.rows[0];

        const scoreRes = await db.query(
            `SELECT score FROM trust_scores WHERE seller_id = $1`,
            [sellerId]
        );
        const trust_score = scoreRes.rows[0]?.score ?? 50;

        // 2. Fetch order count
        const ordersCountRes = await db.query(
            `SELECT COUNT(DISTINCT o.id) as count
             FROM orders o
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1 AND o.status IN ('COMPLETED', 'HANDOVER_VERIFIED')`,
            [sellerId]
        );
        const total_orders = parseInt(ordersCountRes.rows[0]?.count ?? 0, 10);

        // Account age
        const ageInMs = Date.now() - new Date(user.created_at).getTime();
        const account_age_days = ageInMs / (1000 * 60 * 60 * 24);

        // Evaluate criteria for badges
        const criteria = {
            VERIFIED_SELLER: user.verification_status === 'VERIFIED',
            TOP_SELLER: trust_score >= 90 && total_orders >= 50 && parseFloat(user.avg_rating ?? 0) >= 4.5,
            TRUSTED_SELLER: trust_score >= 75 && total_orders >= 20 && account_age_days >= 90,
            FAST_RESPONDER: (user.response_time_avg !== null && user.response_time_avg <= 60) && total_orders >= 10,
            HIGH_VOLUME: total_orders >= 100,
            RISING_STAR: trust_score >= 70 && account_age_days <= 90 && total_orders >= 10
        };

        // Fetch existing active badges
        const existingBadgesRes = await db.query(
            `SELECT badge_type FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [sellerId]
        );
        const existingBadges = new Set(existingBadgesRes.rows.map(b => b.badge_type));

        // Evaluate and adjust
        for (const [badge, isEligible] of Object.entries(criteria)) {
            if (isEligible && !existingBadges.has(badge)) {
                // Award Badge
                await db.query(
                    `INSERT INTO seller_badges (seller_id, badge_type, criteria_snapshot, is_active)
                     VALUES ($1, $2, $3, TRUE)
                     ON CONFLICT (seller_id, badge_type) 
                     DO UPDATE SET is_active = TRUE, awarded_at = NOW(), criteria_snapshot = $3`,
                    [sellerId, badge, JSON.stringify(criteria)]
                );
                await createNotification(
                    sellerId,
                    'BADGE_EARNED',
                    'New Badge Awarded!',
                    `Congratulations! You have earned the ${badge.replace('_', ' ')} badge.`,
                    { badge }
                );
            } else if (!isEligible && existingBadges.has(badge)) {
                // Revoke Badge
                await db.query(
                    `UPDATE seller_badges SET is_active = FALSE, expires_at = NOW()
                     WHERE seller_id = $1 AND badge_type = $2`,
                    [sellerId, badge]
                );
                await createNotification(
                    sellerId,
                    'BADGE_LOST',
                    'Badge Revoked',
                    `Your ${badge.replace('_', ' ')} badge has been revoked as you no longer meet the criteria.`,
                    { badge }
                );
            }
        }
    } catch (err) {
        console.error(`[BadgeService] Failed to evaluate badges for seller ${sellerId}:`, err);
    }
}

async function checkRiskFlags(sellerId) {
    try {
        // Query orders, disputes, and reviews
        const orderItemsRes = await db.query(
            `SELECT o.id, o.status FROM orders o
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        const orders = orderItemsRes.rows;

        const uniqueOrderIds = new Set(orders.map(o => o.id));
        const total_orders = uniqueOrderIds.size;

        if (total_orders < 5) return; // Skip risk flags for very new sellers to avoid noise

        let refunded = 0;
        orders.forEach(o => {
            if (o.status === 'REFUNDED') refunded++;
        });

        // disputes count
        const disputesRes = await db.query(
            `SELECT COUNT(DISTINCT d.id) as count
             FROM disputes d
             JOIN orders o ON d.order_id = o.id
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        const disputes = parseInt(disputesRes.rows[0]?.count ?? 0, 10);

        // 1. High Refund Rate (> 20%)
        const refundRate = refunded / total_orders;
        if (refundRate > 0.20) {
            await raiseRiskFlag(sellerId, 'HIGH_REFUND_RATE', 'HIGH', `Refund rate is ${Math.round(refundRate * 100)}% which is above the 20% limit.`);
        }

        // 2. Frequent Disputes (> 15% of orders)
        const disputeRate = disputes / total_orders;
        if (disputeRate > 0.15) {
            await raiseRiskFlag(sellerId, 'FREQUENT_DISPUTES', 'HIGH', `Dispute rate is ${Math.round(disputeRate * 100)}% which is above the 15% limit.`);
        }
    } catch (err) {
        console.error(`[RiskService] Failed to check risk flags for seller ${sellerId}:`, err);
    }
}

async function raiseRiskFlag(sellerId, flagType, severity, description) {
    try {
        // Check if open flag already exists
        const checkFlag = await db.query(
            `SELECT id FROM seller_risk_flags 
             WHERE seller_id = $1 AND flag_type = $2 AND status = 'OPEN'`,
            [sellerId, flagType]
        );

        if (!checkFlag.rows.length) {
            await db.query(
                `INSERT INTO seller_risk_flags (seller_id, flag_type, severity, description, status)
                 VALUES ($1, $2, $3, $4, 'OPEN')`,
                [sellerId, flagType, severity, description]
            );

            // Send notification
            await createNotification(
                sellerId,
                'RISK_WARNING',
                'Risk Alert Issued',
                `An administrative flag has been raised on your account: ${description}`,
                { flagType, severity }
            );
        }
    } catch (err) {
        console.error(`[RiskService] Failed to raise risk flag:`, err);
    }
}

function parseArrayField(value, fallback = []) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed : fallback;
        } catch {
            return fallback;
        }
    }
    return fallback;
}

function toMoney(value, fallback = 0) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function roundMoney(value) {
    return Math.round(Number(value) * 100) / 100;
}

function calculateDiscountedSellerPrice(originalPrice, discount) {
    const base = Number(originalPrice);
    const percent = discount === null || discount === undefined ? 0 : Number(discount);
    if (!Number.isFinite(base) || base < 0) return Number.NaN;
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return Number.NaN;
    return roundMoney(base * (100 - percent) / 100);
}

function toInteger(value, fallback = 0) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function toDiscountPercent(value) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
}

function toBoolean(value, fallback = false) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
        if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return fallback;
}

function resolveSenderRole(userLike) {
    const role = String(userLike?.role ?? '').toLowerCase();
    if (role === 'seller') return 'seller';
    if (role === 'admin') return 'admin';
    return 'buyer';
}

function normalizeCurrencyCode(value) {
    const normalized = String(value ?? '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(normalized) ? normalized : '';
}

function normalizeRateMap(rawRates) {
    if (!rawRates || typeof rawRates !== 'object') return null;
    const normalized = { PHP: 1 };
    for (const [codeRaw, rateRaw] of Object.entries(rawRates)) {
        const code = normalizeCurrencyCode(codeRaw);
        if (!code) continue;
        const rate = Number(rateRaw);
        if (!Number.isFinite(rate) || rate <= 0) continue;
        normalized[code] = rate;
    }
    return Object.keys(normalized).length ? normalized : null;
}

async function getBaseExchangeRates({ force = false } = {}) {
    const now = Date.now();
    const isCacheFresh =
        !force &&
        currencyRatesCache.fetchedAt > 0 &&
        now - currencyRatesCache.fetchedAt < CURRENCY_RATES_TTL_MS;

    if (isCacheFresh) {
        return currencyRatesCache;
    }

    const providerBase = String(CURRENCY_RATES_PROVIDER_URL).replace(/\/+$/, '');
    const providerUrl = `${providerBase}/${encodeURIComponent(CURRENCY_RATES_BASE)}`;

    try {
        const response = await fetch(providerUrl, { method: 'GET' });
        if (!response.ok) {
            throw new Error(`Currency provider returned ${response.status}`);
        }

        const payload = await response.json();
        const possibleRates = payload?.rates ?? payload?.conversion_rates ?? null;
        const rates = normalizeRateMap(possibleRates);
        if (!rates) {
            throw new Error('Currency provider payload does not include valid rates');
        }

        currencyRatesCache.base = CURRENCY_RATES_BASE;
        currencyRatesCache.rates = rates;
        currencyRatesCache.fetchedAt = now;
        currencyRatesCache.source = providerUrl;
        currencyRatesCache.stale = false;
        return currencyRatesCache;
    } catch (err) {
        console.warn('[CurrencyRates]', formatError(err));
        if (currencyRatesCache.fetchedAt > 0) {
            currencyRatesCache.stale = true;
            return currencyRatesCache;
        }
        return {
            base: CURRENCY_RATES_BASE,
            rates: { PHP: 1 },
            fetchedAt: now,
            source: 'fallback',
            stale: true,
        };
    }
}

function convertAmountToBase(amount, currencyCode, rates = {}) {
    const value = Number(amount);
    if (!Number.isFinite(value)) return Number.NaN;
    const code = normalizeCurrencyCode(currencyCode) || CURRENCY_RATES_BASE;
    if (code === CURRENCY_RATES_BASE) return value;
    const rate = Number(rates[code]);
    if (!Number.isFinite(rate) || rate <= 0) return Number.NaN;
    return value / rate;
}

function normalizeProductTextList(value, fallback = []) {
    if (Array.isArray(value)) {
        const normalized = value
            .map((entry) => {
                if (typeof entry === 'string') return entry.trim();
                if (entry && typeof entry === 'object') {
                    const [key, val] = Object.entries(entry)[0] ?? [];
                    if (!key) return '';
                    return `${key}: ${String(val ?? '').trim()}`.trim();
                }
                return '';
            })
            .filter(Boolean);
        return normalized.length ? normalized.slice(0, 60) : fallback;
    }

    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return fallback;

        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                return normalizeProductTextList(parsed, fallback);
            } catch {
                // Ignore JSON parse failures and continue as plain text.
            }
        }

        const normalized = trimmed
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);
        return normalized.length ? normalized.slice(0, 60) : fallback;
    }

    return fallback;
}

function normalizeImageUrls(value) {
    return Array.from(
        new Set(
            parseArrayField(value, [])
                .map((item) => String(item).trim())
                .filter(Boolean)
        )
    );
}

function mapMulterError(err) {
    if (!err) return null;
    if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.floor(PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES / (1024 * 1024));
        return `Each photo must be ${maxMb}MB or smaller.`;
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
        return `You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.`;
    }
    return err.message || 'Photo upload failed.';
}

function mapMessageAttachmentError(err) {
    if (!err) return null;
    if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.floor(MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES / (1024 * 1024));
        return `Attachment must be ${maxMb}MB or smaller.`;
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
        return 'You can upload one attachment at a time.';
    }
    return err.message || 'Attachment upload failed.';
}

function mapAvatarUploadError(err) {
    if (!err) return null;
    if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.floor(PROFILE_AVATAR_MAX_FILE_SIZE_BYTES / (1024 * 1024));
        return `Profile picture must be ${maxMb}MB or smaller.`;
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
        return 'Upload one profile picture at a time.';
    }
    return err.message || 'Profile picture upload failed.';
}

function sanitizeAvatarUrl(value) {
    const trimmed = sanitizeText(value, 1000);
    if (!trimmed) return null;
    if (trimmed.startsWith('/public_uploads/')) return trimmed;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return null;
}

function hashToUnitInterval(input) {
    const str = String(input ?? '');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const normalized = (hash >>> 0) / 4294967295;
    return Number.isFinite(normalized) ? normalized : 0.5;
}

function getTrackingBasePoint(orderId) {
    // Deterministic pseudo-origin so each order has a stable route on map view.
    const baseLat = 14.5995; // Manila
    const baseLon = 120.9842;
    const latOffset = (hashToUnitInterval(`${orderId}:lat`) - 0.5) * 0.7;
    const lonOffset = (hashToUnitInterval(`${orderId}:lon`) - 0.5) * 0.7;
    return {
        latitude: baseLat + latOffset,
        longitude: baseLon + lonOffset,
    };
}

function getTrackingProgress(status) {
    const normalized = String(status ?? '').trim().toUpperCase();
    const idx = DELIVERY_TRACKING_ROUTE_STEPS.indexOf(normalized);
    if (idx >= 0) return idx / Math.max(DELIVERY_TRACKING_ROUTE_STEPS.length - 1, 1);
    if (normalized === 'DISPUTED') return 0.8;
    if (normalized === 'CANCELLED' || normalized === 'REFUNDED') return 0.35;
    return 0;
}

function buildSyntheticTrackingPoint(orderId, status, label) {
    const base = getTrackingBasePoint(orderId);
    const progress = getTrackingProgress(status);
    // Route vector toward destination.
    const endLat = base.latitude + 0.22;
    const endLon = base.longitude + 0.28;
    const wobble = (hashToUnitInterval(`${orderId}:${status}:wobble`) - 0.5) * 0.04;
    const latitude = base.latitude + ((endLat - base.latitude) * progress) + wobble;
    const longitude = base.longitude + ((endLon - base.longitude) * progress) - wobble;
    return {
        status: String(status ?? '').toUpperCase(),
        label: label || `Order ${String(status ?? '').replaceAll('_', ' ').toLowerCase()}`,
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
    };
}

async function appendOrderTrackingEvent(client, { orderId, status, note, createdAt = null }) {
    const trackingId = uuid();
    await client.query(
        `INSERT INTO order_tracking (id, order_id, status, note, created_at)
         VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()))`,
        [trackingId, orderId, status, note, createdAt]
    );

    const point = buildSyntheticTrackingPoint(orderId, status, note);
    await client.query(
        `INSERT INTO order_tracking_locations (id, order_id, status, label, latitude, longitude, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()))`,
        [uuid(), orderId, point.status, point.label, point.latitude, point.longitude, createdAt]
    );

    // Trigger seller trust update on order status change
    triggerSellerTrustUpdateFromOrder(orderId, `ORDER_${status}`).catch(err => {
        console.error('[appendOrderTrackingEvent] Trust score update trigger failed:', err);
    });
}

async function getConversationForUser(conversationId, userId) {
    const result = await db.query(
        'SELECT id, buyer_id, seller_id FROM conversations WHERE id=$1 AND (buyer_id=$2 OR seller_id=$2)',
        [conversationId, userId]
    );
    return result.rows[0] ?? null;
}

async function getMessageForUser(messageId, userId) {
    const result = await db.query(
        `SELECT
            m.id,
            m.conversation_id,
            m.sender_id,
            m.content,
            m.created_at,
            m.updated_at,
            m.edited_at,
            m.deleted_at,
            c.buyer_id,
            c.seller_id
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE m.id = $1
           AND (c.buyer_id = $2 OR c.seller_id = $2)`,
        [messageId, userId]
    );
    return result.rows[0] ?? null;
}

function buildDeletedMessagePayload() {
    return JSON.stringify({
        __tn_message: true,
        type: 'deleted',
        text: 'Message deleted',
    });
}

function isMessageEditWindowOpen(createdAt) {
    if (!createdAt) return false;
    const createdAtMs = new Date(createdAt).getTime();
    if (!Number.isFinite(createdAtMs)) return false;
    return Date.now() - createdAtMs <= MESSAGE_EDIT_WINDOW_MS;
}

function isDeletedMessagePayload(content) {
    if (!content || typeof content !== 'string') return false;
    try {
        const parsed = JSON.parse(content);
        return Boolean(parsed?.__tn_message === true && parsed?.type === 'deleted');
    } catch {
        return false;
    }
}

async function handleProductPhotoUpload(req, res, scope) {
    productImageUpload.array('files', MAX_PRODUCT_IMAGES)(req, res, async (err) => {
        if (err) {
            return res.status(400).json({ message: mapMulterError(err) });
        }

        const files = Array.isArray(req.files) ? req.files : [];
        if (!files.length) {
            return res.status(400).json({ message: 'No photo files uploaded' });
        }
        if (files.length > MAX_PRODUCT_IMAGES) {
            return res.status(400).json({ message: `You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.` });
        }

        try {
            const uploadedUrls = [];
            for (const file of files) {
                const key = `products/${scope}/${req.user.id}/${Date.now()}-${uuid()}`;
                const url = await uploadFile(file.buffer, file.mimetype, key);
                uploadedUrls.push(url);
            }
            return res.json({
                success: true,
                urls: uploadedUrls,
            });
        } catch (uploadErr) {
            console.error('[ProductPhotoUpload]', formatError(uploadErr));
            return res.status(500).json({ message: 'Failed to upload product photos' });
        }
    });
}

const USER_PUBLIC_SELECT = `
  id,
  name,
  email,
  phone,
  role,
  admin_role,
  admin_employee_id,
  admin_department,
  seller_type,
  seller_onboarding_step,
  seller_onboarding_completed,
  seller_can_sell,
  business_type,
  store_name,
  business_address,
  business_city,
  business_country,
  government_id_number,
  business_registration_number,
  tax_identification_number,
  payout_method,
  payout_account,
  preferred_currency,
  avatar_url,
  birthdate::text AS birthdate,
  age,
  sex,
  marital_status,
  lives_in,
  deletion_requested_at::text AS deletion_requested_at,
  deletion_scheduled_for::text AS deletion_scheduled_for,
  deleted_at::text AS deleted_at,
  created_at
`;

function normalizeAccountType(value) {
    const input = String(value ?? 'buyer').trim().toLowerCase();
    if (['buyer', 'customer'].includes(input)) return 'buyer';
    if (['seller', 'business', 'business_seller', 'business-seller'].includes(input)) return 'business_seller';
    return 'buyer';
}

function sanitizeText(value, max = 300) {
    if (value === undefined || value === null) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return trimmed.slice(0, max);
}

function normalizeAdminRole(value, fallback = 'AUDIT_VIEWER') {
    const raw = String(value ?? '').trim().toUpperCase().replace(/\s+/g, '_');
    if (!raw) return fallback;
    if (ADMIN_ROLE_VALUES.has(raw)) return raw;

    if (raw === 'OWNER') return 'ACCESS_CONTROL_ADMIN';
    if (raw === 'OPERATIONS') return 'DISPUTE_RESOLUTION_SPECIALIST';
    if (raw === 'COMPLIANCE') return 'COMPLIANCE_AUDITOR';
    if (raw === 'SUPPORT') return 'CUSTOMER_SUPPORT_SPECIALIST';
    if (raw === 'FINANCE') return 'PAYMENT_SETTLEMENT_OFFICER';
    if (raw === 'VIEWER') return 'AUDIT_VIEWER';

    return fallback;
}

function normalizeAdminDepartment(value, fallback = '') {
    const raw = String(value ?? '')
        .trim()
        .toUpperCase()
        .replace(/&/g, 'AND')
        .replace(/[\s-]+/g, '_')
        .replace(/\//g, '_AND_');
    if (!raw) return fallback;

    // Map common synonyms to the new department values
    if (raw === 'INFORMATION_TECHNOLOGY' || raw === 'IT') return 'TECHNOLOGY_AND_DEVELOPMENT';
    if (raw === 'RISK_AND_COMPLIANCE' || raw === 'COMPLIANCE') return 'LEGAL_AND_COMPLIANCE';
    if (raw === 'FINANCE') return 'PAYMENTS_AND_FINANCE';
    if (raw === 'SUPPORT' || raw === 'CUSTOMER_SERVICE') return 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE';
    if (raw === 'DISPUTES' || raw === 'DISPUTE') return 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE';
    if (ADMIN_DEPARTMENT_VALUES.includes(raw)) return raw;
    return fallback;
}

const ESCROW_RELEASE_METHODS = new Set(['AUTO', 'MANUAL', 'ADMIN_OVERRIDE']);
const ESCROW_REFUND_TYPES = new Set(['FULL', 'PARTIAL']);
const ESCROW_ADJUSTMENT_DIRECTIONS = new Set(['CREDIT', 'DEBIT']);

function normalizeMoney(value, fallback = 0) {
    const amount = Number.parseFloat(String(value ?? fallback));
    return Number.isFinite(amount) ? amount : fallback;
}

function normalizeAuditIp(value) {
    const ip = String(value ?? '').replace(/^::ffff:/, '').trim();
    return ip || null;
}

function getAuditContext(req) {
    return {
        ip: normalizeAuditIp(req.ip),
        userAgent: req.get('user-agent') || null,
    };
}

async function ensureSellerWallet(client, sellerId) {
    await client.query(
        `INSERT INTO seller_wallets (id, seller_id)
         VALUES ($1, $2)
         ON CONFLICT (seller_id) DO NOTHING`,
        [uuid(), sellerId]
    );
}

async function getWalletForUpdate(client, sellerId) {
    await ensureSellerWallet(client, sellerId);
    const result = await client.query(
        `SELECT *
           FROM seller_wallets
          WHERE seller_id = $1
          FOR UPDATE`,
        [sellerId]
    );
    return result.rows[0];
}

async function getEscrowPaymentForUpdate(client, orderId, sellerId) {
    const result = await client.query(
        `SELECT *
           FROM escrow_payments
          WHERE order_id = $1
            AND seller_id = $2
          FOR UPDATE`,
        [orderId, sellerId]
    );
    return result.rows[0] ?? null;
}

async function getOrderSellers(client, orderId) {
    const result = await client.query(
        `SELECT oi.seller_id,
                SUM(oi.quantity * oi.price)::numeric(14,2) AS amount
           FROM order_items oi
          WHERE oi.order_id = $1
          GROUP BY oi.seller_id`,
        [orderId]
    );
    return result.rows.map((row) => ({ sellerId: row.seller_id, amount: normalizeMoney(row.amount) }));
}

async function appendEscrowAudit(client, { userId, action, orderId, amount, ip, userAgent, metadata = {} }) {
    await client.query(
        `INSERT INTO audit_trail (id, user_id, action, order_id, amount, ip_address, user_agent, metadata)
         VALUES ($1, $2, $3, $4, $5, $6::inet, $7, $8::jsonb)`,
        [uuid(), userId ?? null, action, orderId ?? null, amount == null ? null : String(amount), ip ?? null, userAgent ?? null, JSON.stringify(metadata ?? {})]
    );
}

async function appendEscrowLedger(client, { orderId, sellerId, buyerId, transactionType, amount, balanceBefore, balanceAfter, referenceId, notes, performedBy, ip, userAgent }) {
    await client.query(
        `INSERT INTO escrow_ledger
          (id, order_id, seller_id, buyer_id, transaction_type, amount, balance_before, balance_after, reference_id, notes, performed_by, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric, $8::numeric, $9, $10, $11, $12::inet, $13)`,
        [uuid(), orderId ?? null, sellerId ?? null, buyerId ?? null, transactionType, String(amount), String(balanceBefore), String(balanceAfter), referenceId ?? null, notes ?? null, performedBy ?? null, ip ?? null, userAgent ?? null]
    );
}

async function recordPaymentHeld(client, order, { performedBy, ip, userAgent }) {
    const sellers = await getOrderSellers(client, order.id);
    const held = [];

    for (const seller of sellers) {
        const existingPayment = await getEscrowPaymentForUpdate(client, order.id, seller.sellerId);
        if (existingPayment) continue;

        const wallet = await getWalletForUpdate(client, seller.sellerId);
        const amount = seller.amount;
        const balanceBefore = normalizeMoney(wallet.held_balance);
        const balanceAfter = balanceBefore + amount;

        await client.query(
            `UPDATE seller_wallets
                SET held_balance = $1::numeric,
                    updated_at = NOW()
              WHERE seller_id = $2
                AND held_balance >= $3::numeric`,
            [String(balanceAfter), seller.sellerId, String(balanceBefore)]
        );

        await client.query(
            `INSERT INTO escrow_payments
              (id, order_id, seller_id, buyer_id, amount, financial_state)
             VALUES ($1, $2, $3, $4, $5::numeric, 'HELD')`,
            [uuid(), order.id, seller.sellerId, order.buyer_id, String(amount)]
        );

        await appendEscrowLedger(client, {
            orderId: order.id,
            sellerId: seller.sellerId,
            buyerId: order.buyer_id,
            transactionType: 'PAYMENT_HELD',
            amount,
            balanceBefore,
            balanceAfter,
            referenceId: order.id,
            notes: 'Payment secured in TrustNest escrow',
            performedBy,
            ip,
            userAgent,
        });

        await appendEscrowAudit(client, {
            userId: performedBy,
            action: 'PAYMENT_HELD',
            orderId: order.id,
            amount,
            ip,
            userAgent,
            metadata: { sellerId: seller.sellerId },
        });

        held.push({ sellerId: seller.sellerId, amount });
    }

    return held;
}

async function releaseEscrowPayment(client, order, sellerId, amount, releaseMethod, { performedBy, ip, userAgent }) {
    const payment = await getEscrowPaymentForUpdate(client, order.id, sellerId);
    if (!payment) throw new Error('Escrow payment not found');
    if (payment.financial_state === 'RELEASED') return null;
    if (payment.financial_state === 'FROZEN' && releaseMethod !== 'ADMIN_OVERRIDE') {
        throw new Error('Frozen escrow requires admin override to release');
    }
    if (['REFUNDED', 'PARTIALLY_REFUNDED'].includes(payment.financial_state)) {
        throw new Error('Released funds cannot be processed for a refunded escrow payment');
    }

    const existingSettlement = await client.query(
        `SELECT id
           FROM settlement_releases
          WHERE order_id = $1
            AND seller_id = $2
            AND status = 'COMPLETED'`,
        [order.id, sellerId]
    );
    if (existingSettlement.rows.length) return null;

    const releaseAmount = normalizeMoney(amount, normalizeMoney(payment.amount));
    if (releaseAmount <= 0 || releaseAmount > normalizeMoney(payment.amount)) {
        throw new Error('Invalid escrow release amount');
    }

    const wallet = await getWalletForUpdate(client, sellerId);
    const heldBefore = normalizeMoney(wallet.held_balance);
    if (heldBefore + 0.000001 < releaseAmount) {
        throw new Error('Insufficient held escrow balance');
    }

    const heldAfter = heldBefore - releaseAmount;
    const availableAfter = normalizeMoney(wallet.available_balance) + releaseAmount;
    const releasedAfter = normalizeMoney(wallet.released_balance) + releaseAmount;

    await client.query(
        `UPDATE seller_wallets
            SET held_balance = $1::numeric,
                available_balance = $2::numeric,
                released_balance = $3::numeric,
                updated_at = NOW()
          WHERE seller_id = $4
            AND held_balance >= $5::numeric`,
        [String(heldAfter), String(availableAfter), String(releasedAfter), sellerId, String(releaseAmount)]
    );

    const settlementId = uuid();
    const insertSettlement = await client.query(
        `INSERT INTO settlement_releases
          (id, order_id, seller_id, amount, release_method, status, released_at)
         VALUES ($1, $2, $3, $4::numeric, $5, 'COMPLETED', NOW())
         ON CONFLICT DO NOTHING
         RETURNING *`,
        [settlementId, order.id, sellerId, String(releaseAmount), releaseMethod]
    );

    const settlement = insertSettlement.rows[0] ?? (await client.query('SELECT * FROM settlement_releases WHERE order_id=$1 AND seller_id=$2 AND status=\'COMPLETED\'', [order.id, sellerId])).rows[0];

    await client.query(
        `UPDATE escrow_payments
            SET financial_state = 'RELEASED',
                updated_at = NOW()
          WHERE order_id = $1
            AND seller_id = $2`,
        [order.id, sellerId]
    );

    await appendEscrowLedger(client, {
        orderId: order.id,
        sellerId,
        buyerId: order.buyer_id,
        transactionType: 'RELEASE',
        amount: releaseAmount,
        balanceBefore: heldBefore,
        balanceAfter: heldAfter,
        referenceId: settlementId,
        notes: `Escrow funds released via ${releaseMethod}`,
        performedBy,
        ip,
        userAgent,
    });

    await appendEscrowAudit(client, {
        userId: performedBy,
        action: 'FUND_RELEASED',
        orderId: order.id,
        amount: releaseAmount,
        ip,
        userAgent,
        metadata: { sellerId, releaseMethod, settlementId },
    });

    return settlement;
}

async function releaseOrderEscrow(client, order, releaseMethod, auditContext) {
    const sellers = await getOrderSellers(client, order.id);
    const releases = [];

    for (const seller of sellers) {
        if (!seller.amount) continue;
        const settlement = await releaseEscrowPayment(client, order, seller.sellerId, seller.amount, releaseMethod, auditContext);
        if (settlement) releases.push(settlement);
    }

    if (releases.length) {
        const unreleased = await client.query(
            `SELECT COUNT(*)::int AS count
               FROM escrow_payments
              WHERE order_id = $1
                AND financial_state <> 'RELEASED'`,
            [order.id]
        );
        if (!unreleased.rows[0]?.count) {
            await client.query('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', ['COMPLETED', order.id]);
        }
    }

    return releases;
}

async function refundEscrowPayment(client, order, sellerId, amount, refundType, { performedBy, ip, userAgent, reason }) {
    const payment = await getEscrowPaymentForUpdate(client, order.id, sellerId);
    if (!payment) throw new Error('Escrow payment not found');
    if (payment.financial_state === 'RELEASED') {
        throw new Error('Released escrow funds cannot be refunded');
    }

    const refundAmount = refundType === 'FULL'
        ? normalizeMoney(payment.amount) - normalizeMoney(payment.refunded_amount)
        : normalizeMoney(amount);

    if (refundAmount <= 0) throw new Error('Refund amount must be greater than zero');
    if (refundAmount > normalizeMoney(payment.amount) - normalizeMoney(payment.refunded_amount)) {
        throw new Error('Refund amount exceeds remaining held escrow balance');
    }

    const wallet = await getWalletForUpdate(client, sellerId);
    const heldBefore = normalizeMoney(wallet.held_balance);
    if (heldBefore + 0.000001 < refundAmount) {
        throw new Error('Insufficient held escrow balance for refund');
    }

    const heldAfter = heldBefore - refundAmount;
    const refundedAfter = normalizeMoney(wallet.refunded_balance) + refundAmount;
    const refundedPaymentAfter = normalizeMoney(payment.refunded_amount) + refundAmount;
    const nextFinancialState = refundedPaymentAfter + 0.000001 >= normalizeMoney(payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    const ledgerType = refundType === 'FULL' ? 'REFUND' : 'PARTIAL_REFUND';

    await client.query(
        `UPDATE seller_wallets
            SET held_balance = $1::numeric,
                refunded_balance = $2::numeric,
                updated_at = NOW()
          WHERE seller_id = $3
            AND held_balance >= $4::numeric`,
        [String(heldAfter), String(refundedAfter), sellerId, String(refundAmount)]
    );

    await client.query(
        `UPDATE escrow_payments
            SET financial_state = $1,
                refunded_amount = $2::numeric,
                updated_at = NOW()
          WHERE order_id = $3
            AND seller_id = $4`,
        [nextFinancialState, String(refundedPaymentAfter), order.id, sellerId]
    );

    const refundId = uuid();
    await client.query(
        `INSERT INTO escrow_refunds
          (id, order_id, seller_id, amount, refund_type, status, reason, performed_by)
         VALUES ($1, $2, $3, $4::numeric, $5, 'COMPLETED', $6, $7)`,
        [refundId, order.id, sellerId, String(refundAmount), refundType, reason ?? null, performedBy ?? null]
    );

    await appendEscrowLedger(client, {
        orderId: order.id,
        sellerId,
        buyerId: order.buyer_id,
        transactionType: ledgerType,
        amount: refundAmount,
        balanceBefore: heldBefore,
        balanceAfter: heldAfter,
        referenceId: refundId,
        notes: reason || `${refundType} refund processed`,
        performedBy,
        ip,
        userAgent,
    });

    await appendEscrowAudit(client, {
        userId: performedBy,
        action: 'REFUND_ISSUED',
        orderId: order.id,
        amount: refundAmount,
        ip,
        userAgent,
        metadata: { sellerId, refundType, refundId },
    });

    return { refundId, amount: refundAmount, financialState: nextFinancialState };
}

async function refundOrderPayments(client, order, refundType, auditContext) {
    const sellers = await getOrderSellers(client, order.id);
    const refunds = [];

    for (const seller of sellers) {
        const payment = await getEscrowPaymentForUpdate(client, order.id, seller.sellerId);
        if (!payment) throw new Error('Escrow payment not found');
        if (payment.financial_state === 'REFUNDED') continue;
        const refund = await refundEscrowPayment(client, order, seller.sellerId, 0, refundType, auditContext);
        refunds.push(refund);
    }

    if (refunds.length) {
        const unsettled = await client.query(
            `SELECT COUNT(*)::int AS count
               FROM escrow_payments
              WHERE order_id = $1
                AND financial_state NOT IN ('REFUNDED','PARTIALLY_REFUNDED')`,
            [order.id]
        );
        if (!unsettled.rows[0]?.count) {
            await client.query('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', ['REFUNDED', order.id]);
        }
    }

    return refunds;
}

async function freezeEscrowPayment(client, order, sellerId, { performedBy, ip, userAgent, reason }) {
    const payment = await getEscrowPaymentForUpdate(client, order.id, sellerId);
    if (!payment) throw new Error('Escrow payment not found');
    if (payment.financial_state === 'FROZEN') return null;
    if (['RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(payment.financial_state)) {
        throw new Error('Released or refunded escrow cannot be frozen');
    }

    const wallet = await getWalletForUpdate(client, sellerId);
    const heldBalance = normalizeMoney(wallet.held_balance);
    const freezeId = uuid();

    await client.query(
        `INSERT INTO escrow_freezes
          (id, order_id, seller_id, status, reason, performed_by)
         VALUES ($1, $2, $3, 'FROZEN', $4, $5)
         ON CONFLICT DO NOTHING`,
        [freezeId, order.id, sellerId, reason ?? null, performedBy ?? null]
    );

    await client.query(
        `UPDATE escrow_payments
            SET financial_state = 'FROZEN',
                updated_at = NOW()
          WHERE order_id = $1
            AND seller_id = $2`,
        [order.id, sellerId]
    );

    await appendEscrowLedger(client, {
        orderId: order.id,
        sellerId,
        buyerId: order.buyer_id,
        transactionType: 'ADJUSTMENT',
        amount: 0,
        balanceBefore: heldBalance,
        balanceAfter: heldBalance,
        referenceId: freezeId,
        notes: reason || 'Escrow frozen for review',
        performedBy,
        ip,
        userAgent,
    });

    await appendEscrowAudit(client, {
        userId: performedBy,
        action: 'ESCROW_FROZEN',
        orderId: order.id,
        amount: 0,
        ip,
        userAgent,
        metadata: { sellerId, freezeId },
    });

    return { freezeId, amount: heldBalance };
}

async function freezeOrderEscrow(client, order, auditContext) {
    const sellers = await getOrderSellers(client, order.id);
    const freezes = [];

    for (const seller of sellers) {
        const freeze = await freezeEscrowPayment(client, order, seller.sellerId, auditContext);
        if (freeze) freezes.push(freeze);
    }

    return freezes;
}

async function adjustEscrowPayment(client, order, sellerId, amount, direction, { performedBy, ip, userAgent, reason }) {
    const payment = await getEscrowPaymentForUpdate(client, order.id, sellerId);
    if (!payment) throw new Error('Escrow payment not found');
    if (payment.financial_state === 'RELEASED') throw new Error('Released escrow cannot be adjusted');

    const adjustmentAmount = normalizeMoney(amount);
    if (adjustmentAmount <= 0) throw new Error('Adjustment amount must be greater than zero');
    if (!ESCROW_ADJUSTMENT_DIRECTIONS.has(direction)) throw new Error('Invalid adjustment direction');

    const wallet = await getWalletForUpdate(client, sellerId);
    const heldBefore = normalizeMoney(wallet.held_balance);
    const paymentAmount = normalizeMoney(payment.amount);
    const delta = direction === 'CREDIT' ? adjustmentAmount : -adjustmentAmount;
    const heldAfter = heldBefore + delta;

    if (heldAfter < -0.000001) throw new Error('Adjustment would create a negative escrow balance');
    if (direction === 'DEBIT' && adjustmentAmount >= paymentAmount) {
        throw new Error('Debit adjustment cannot reduce escrow payment to zero');
    }

    await client.query(
        `UPDATE seller_wallets
            SET held_balance = $1::numeric,
                updated_at = NOW()
          WHERE seller_id = $2
            AND held_balance >= 0`,
        [String(heldAfter), sellerId]
    );

    await client.query(
        `UPDATE escrow_payments
            SET amount = $1::numeric,
                updated_at = NOW()
          WHERE order_id = $2
            AND seller_id = $3`,
        [String(Math.max(0, paymentAmount + delta)), order.id, sellerId]
    );

    const adjustmentId = uuid();
    await client.query(
        `INSERT INTO escrow_adjustments
          (id, order_id, seller_id, amount, direction, reason, performed_by)
         VALUES ($1, $2, $3, $4::numeric, $5, $6, $7)`,
        [adjustmentId, order.id, sellerId, String(adjustmentAmount), direction, reason ?? null, performedBy ?? null]
    );

    await appendEscrowLedger(client, {
        orderId: order.id,
        sellerId,
        buyerId: order.buyer_id,
        transactionType: 'ADJUSTMENT',
        amount: adjustmentAmount,
        balanceBefore: heldBefore,
        balanceAfter: heldAfter,
        referenceId: adjustmentId,
        notes: reason || `${direction} adjustment processed`,
        performedBy,
        ip,
        userAgent,
    });

    await appendEscrowAudit(client, {
        userId: performedBy,
        action: 'ESCROW_ADJUSTED',
        orderId: order.id,
        amount: adjustmentAmount,
        ip,
        userAgent,
        metadata: { sellerId, direction, adjustmentId },
    });

    return { adjustmentId, amount: adjustmentAmount, direction };
}

async function releaseEscrowFundsJob() {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orders = await client.query(
            `SELECT o.*
               FROM orders o
              WHERE o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')
                AND o.updated_at <= NOW() - ($1::text || ' hours')::interval
                AND EXISTS (
                  SELECT 1
                    FROM escrow_payments ep
                   WHERE ep.order_id = o.id
                     AND ep.financial_state IN ('HELD', 'PENDING_RELEASE')
                )
              ORDER BY o.updated_at ASC
              LIMIT 200`,
            [String(ESCROW_AUTO_RELEASE_HOURS)]
        );

        let releasedCount = 0;
        for (const order of orders.rows) {
            const releases = await releaseOrderEscrow(client, order, 'AUTO', {
                performedBy: null,
                ip: null,
                userAgent: 'releaseEscrowFundsJob',
            });
            releasedCount += releases.length;
        }

        await client.query('COMMIT');
        if (releasedCount) {
            console.log(`[EscrowReleaseJob] Released ${releasedCount} escrow payment(s).`);
        }
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[EscrowReleaseJob]', formatError(err));
    } finally {
        client.release();
    }
}

async function loadSellerWallet(sellerId) {
    const result = await db.query(
        `SELECT *
           FROM seller_wallets
          WHERE seller_id = $1`,
        [sellerId]
    );
    return result.rows[0] ?? null;
}

async function loadSellerEscrowActivity(sellerId, filters = {}) {
    const where = ['seller_id = $1'];
    const params = [sellerId];
    let idx = 2;

    if (filters.type && filters.type !== 'ALL') {
        const typeMap = {
            HELD: 'PAYMENT_HELD',
            RELEASED: 'RELEASE',
            REFUNDED: 'REFUND',
            'PARTIAL_REFUND': 'PARTIAL_REFUND',
        };
        where.push(`transaction_type = $${idx}`);
        params.push(typeMap[filters.type] ?? filters.type);
        idx += 1;
    }

    const limit = Math.min(Math.max(toInteger(filters.limit, 100), 1), 500);
    params.push(limit);

    const result = await db.query(
        `SELECT el.*,
                ep.financial_state,
                sr.status AS settlement_status,
                sr.released_at AS settlement_released_at
           FROM escrow_ledger el
           LEFT JOIN escrow_payments ep ON ep.order_id = el.order_id AND ep.seller_id = el.seller_id
           LEFT JOIN settlement_releases sr ON sr.id::text = el.reference_id
          WHERE ${where.join(' AND ')}
          ORDER BY el.created_at DESC
          LIMIT $${idx}`,
        params
    );

    return result.rows;
}

async function loadSellerPendingSettlements(sellerId) {
    const result = await db.query(
        `SELECT ep.order_id,
                ep.seller_id,
                ep.amount,
                ep.financial_state,
                o.status AS order_status,
                o.updated_at,
                o.estimated_delivery_date,
                COALESCE(o.estimated_delivery_date, o.updated_at) + ($1::text || ' hours')::interval AS expected_release_at,
                sr.status AS settlement_status,
                sr.released_at
           FROM escrow_payments ep
           JOIN orders o ON o.id = ep.order_id
           LEFT JOIN settlement_releases sr ON sr.order_id = ep.order_id AND sr.seller_id = ep.seller_id AND sr.status = 'COMPLETED'
          WHERE ep.seller_id = $2
            AND ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'FROZEN')
            AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')
          ORDER BY expected_release_at ASC`,
        [String(ESCROW_AUTO_RELEASE_HOURS), sellerId]
    );
    return result.rows;
}

function normalizeEscrowLedgerRow(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        sellerId: row.seller_id,
        buyerId: row.buyer_id,
        transactionType: row.transaction_type,
        amount: normalizeMoney(row.amount),
        balanceBefore: normalizeMoney(row.balance_before),
        balanceAfter: normalizeMoney(row.balance_after),
        referenceId: row.reference_id,
        notes: row.notes,
        performedBy: row.performed_by,
        performedByName: row.performed_by_name,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        createdAt: row.created_at,
        financialState: row.financial_state,
        settlementStatus: row.settlement_status,
        settlementReleasedAt: row.settlement_released_at,
    };
}

function normalizeEscrowPaymentRow(row) {
    return {
        id: row.id,
        orderId: row.order_id,
        sellerId: row.seller_id,
        buyerId: row.buyer_id,
        amount: normalizeMoney(row.amount),
        refundedAmount: normalizeMoney(row.refunded_amount),
        financialState: row.financial_state,
        orderStatus: row.order_status,
        orderTotal: normalizeMoney(row.order_total),
        availableBalance: normalizeMoney(row.available_balance),
        heldBalance: normalizeMoney(row.held_balance),
        releasedBalance: normalizeMoney(row.released_balance),
        refundedBalance: normalizeMoney(row.refunded_balance),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

async function loadAdminEscrowOverview() {
    const balances = await db.query(
        `SELECT
            COALESCE(SUM(held_balance), 0)::numeric(14,2) AS total_held_funds,
            COALESCE(SUM(available_balance), 0)::numeric(14,2) AS total_available_funds,
            COALESCE(SUM(released_balance), 0)::numeric(14,2) AS total_released_funds,
            COALESCE(SUM(refunded_balance), 0)::numeric(14,2) AS total_refunded_funds
           FROM seller_wallets`
    );
    const pending = await db.query(
        `SELECT COUNT(*)::int AS count,
                COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS amount
           FROM escrow_payments ep
           JOIN orders o ON o.id = ep.order_id
          WHERE ep.financial_state IN ('HELD', 'PENDING_RELEASE', 'FROZEN')
            AND o.status IN ('DELIVERED', 'HANDOVER_VERIFIED')`
    );
    const frozen = await db.query(
        `SELECT COUNT(*)::int AS count,
                COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS amount
           FROM escrow_payments ep
          WHERE ep.financial_state = 'FROZEN'`
    );
    const breakdown = await db.query(
        `SELECT u.id,
                COALESCE(NULLIF(u.store_name, ''), u.name) AS seller_name,
                u.email,
                sw.available_balance,
                sw.held_balance,
                sw.released_balance,
                sw.refunded_balance
           FROM seller_wallets sw
           JOIN users u ON u.id = sw.seller_id
          ORDER BY sw.held_balance DESC, sw.released_balance DESC
          LIMIT 50`
    );

    return {
        totalHeldFunds: normalizeMoney(balances.rows[0]?.total_held_funds),
        totalAvailableFunds: normalizeMoney(balances.rows[0]?.total_available_funds),
        totalReleasedFunds: normalizeMoney(balances.rows[0]?.total_released_funds),
        totalRefundedFunds: normalizeMoney(balances.rows[0]?.total_refunded_funds),
        pendingSettlements: normalizeMoney(pending.rows[0]?.count),
        pendingSettlementAmount: normalizeMoney(pending.rows[0]?.amount),
        frozenEscrows: normalizeMoney(frozen.rows[0]?.count),
        frozenEscrowAmount: normalizeMoney(frozen.rows[0]?.amount),
        sellerBreakdown: breakdown.rows.map((row) => ({
            sellerId: row.id,
            sellerName: row.seller_name,
            email: row.email,
            availableBalance: normalizeMoney(row.available_balance),
            heldBalance: normalizeMoney(row.held_balance),
            releasedBalance: normalizeMoney(row.released_balance),
            refundedBalance: normalizeMoney(row.refunded_balance),
        })),
    };
}

async function loadAdminEscrowLedger(filters = {}) {
    const where = [];
    const params = [];
    let idx = 1;

    if (filters.orderId) {
        where.push(`el.order_id = $${idx}`);
        params.push(filters.orderId);
        idx += 1;
    }
    if (filters.type && filters.type !== 'ALL') {
        where.push(`el.transaction_type = $${idx}`);
        params.push(filters.type);
        idx += 1;
    }
    if (filters.sellerId) {
        where.push(`el.seller_id = $${idx}`);
        params.push(filters.sellerId);
        idx += 1;
    }

    const limit = Math.min(Math.max(toInteger(filters.limit, 200), 1), 500);
    params.push(limit);

    const result = await db.query(
        `SELECT el.*,
                u.name AS performed_by_name,
                ep.financial_state
           FROM escrow_ledger el
           LEFT JOIN users u ON u.id = el.performed_by
           LEFT JOIN escrow_payments ep ON ep.order_id = el.order_id AND ep.seller_id = el.seller_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY el.created_at DESC
          LIMIT $${idx}`,
        params
    );

    return result.rows.map(normalizeEscrowLedgerRow);
}

async function loadAdminSettlements(filters = {}) {
    const where = [];
    const params = [];
    let idx = 1;

    if (filters.status && filters.status !== 'ALL') {
        where.push(`sr.status = $${idx}`);
        params.push(filters.status);
        idx += 1;
    }
    if (filters.orderId) {
        where.push(`sr.order_id = $${idx}`);
        params.push(filters.orderId);
        idx += 1;
    }
    if (filters.sellerId) {
        where.push(`sr.seller_id = $${idx}`);
        params.push(filters.sellerId);
        idx += 1;
    }

    const limit = Math.min(Math.max(toInteger(filters.limit, 200), 1), 500);
    params.push(limit);

    const result = await db.query(
        `SELECT sr.*,
                u.name AS seller_name
           FROM settlement_releases sr
           JOIN users u ON u.id = sr.seller_id
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY sr.created_at DESC
          LIMIT $${idx}`,
        params
    );

    return result.rows.map((row) => ({
        id: row.id,
        orderId: row.order_id,
        sellerId: row.seller_id,
        sellerName: row.seller_name,
        amount: normalizeMoney(row.amount),
        releaseMethod: row.release_method,
        status: row.status,
        releasedAt: row.released_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    }));
}

async function loadAdminEscrowMonitoring() {
    const largeTransactions = await db.query(
        `SELECT el.*,
                u.name AS performed_by_name,
                seller.store_name AS seller_name
           FROM escrow_ledger el
           LEFT JOIN users u ON u.id = el.performed_by
           LEFT JOIN users seller ON seller.id = el.seller_id
          WHERE el.amount >= $1
          ORDER BY el.created_at DESC
          LIMIT 100`,
        [String(ESCROW_LARGE_TRANSACTION_THRESHOLD)]
    );
    const refundRates = await db.query(
        `SELECT seller.id AS seller_id,
                COALESCE(NULLIF(seller.store_name, ''), seller.name) AS seller_name,
                COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refunded_amount,
                COALESCE(SUM(CASE WHEN el.transaction_type IN ('PAYMENT_HELD', 'RELEASE') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_amount
           FROM seller_wallets sw
           JOIN users seller ON seller.id = sw.seller_id
           LEFT JOIN escrow_ledger el ON el.seller_id = sw.seller_id
          GROUP BY seller.id
          HAVING COALESCE(SUM(CASE WHEN el.transaction_type IN ('PAYMENT_HELD', 'RELEASE') THEN el.amount ELSE 0 END), 0) > 0
          ORDER BY refunded_amount DESC
          LIMIT 50`
    );
    const sellerIssues = await db.query(
        `SELECT srf.*,
                COALESCE(NULLIF(u.store_name, ''), u.name) AS seller_name
           FROM seller_risk_flags srf
           JOIN users u ON u.id = srf.seller_id
          WHERE srf.status IN ('OPEN', 'INVESTIGATING')
          ORDER BY CASE srf.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
                   srf.created_at DESC
          LIMIT 100`
    );
    const highRiskAccounts = await db.query(
        `SELECT id,
                name,
                email,
                role,
                trust_score,
                trust_category,
                verification_status,
                created_at
           FROM users
          WHERE trust_category = 'HIGH_RISK'
             OR verification_status = 'SUSPENDED'
          ORDER BY created_at DESC
          LIMIT 100`
    );

    return {
        largeTransactions: largeTransactions.rows.map((row) => ({
            ...normalizeEscrowLedgerRow({ ...row, financial_state: null }),
            sellerName: row.seller_name,
        })),
        refundRates: refundRates.rows.map((row) => ({
            sellerId: row.seller_id,
            sellerName: row.seller_name,
            refundedAmount: normalizeMoney(row.refunded_amount),
            grossAmount: normalizeMoney(row.gross_amount),
            refundRate: normalizeMoney(row.gross_amount) > 0 ? normalizeMoney(row.refunded_amount) / normalizeMoney(row.gross_amount) : 0,
        })),
        sellerIssues: sellerIssues.rows.map((row) => ({
            id: row.id,
            sellerId: row.seller_id,
            sellerName: row.seller_name,
            flagType: row.flag_type,
            severity: row.severity,
            description: row.description,
            status: row.status,
            createdAt: row.created_at,
        })),
        highRiskAccounts: highRiskAccounts.rows.map((row) => ({
            userId: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
            trustScore: row.trust_score,
            trustCategory: row.trust_category,
            verificationStatus: row.verification_status,
            createdAt: row.created_at,
        })),
    };
}

async function loadSellerEscrowReports(sellerId, month) {
    const safeMonth = /^\d{4}-\d{2}$/.test(month || '') ? month : null;
    const start = safeMonth ? `${safeMonth}-01T00:00:00.000Z` : null;
    const end = safeMonth ? new Date(new Date(start).setMonth(new Date(start).getMonth() + 1)).toISOString() : null;
    const wallet = await loadSellerWallet(sellerId);
    const periodFilter = safeMonth ? 'AND el.created_at >= $2::timestamptz AND el.created_at < $3::timestamptz' : '';
    const periodParams = safeMonth ? [sellerId, start, end] : [sellerId];

    const activity = await db.query(
        `SELECT
            COALESCE(SUM(CASE WHEN el.transaction_type = 'RELEASE' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS released_funds,
            COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refund_totals,
            COALESCE(SUM(CASE WHEN el.transaction_type = 'PAYMENT_HELD' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_volume,
            COUNT(*)::int AS transaction_count
           FROM escrow_ledger el
          WHERE el.seller_id = $1 ${periodFilter}`,
        periodParams
    );

    return {
        month: safeMonth,
        monthlyRevenue: normalizeMoney(activity.rows[0]?.released_funds),
        releasedFunds: normalizeMoney(activity.rows[0]?.released_funds),
        heldFunds: normalizeMoney(wallet?.held_balance),
        refundTotals: normalizeMoney(activity.rows[0]?.refund_totals),
        grossVolume: normalizeMoney(activity.rows[0]?.gross_volume),
        transactionCount: normalizeMoney(activity.rows[0]?.transaction_count),
    };
}

async function loadAdminEscrowReports(month) {
    const safeMonth = /^\d{4}-\d{2}$/.test(month || '') ? month : null;
    const start = safeMonth ? `${safeMonth}-01T00:00:00.000Z` : null;
    const end = safeMonth ? new Date(new Date(start).setMonth(new Date(start).getMonth() + 1)).toISOString() : null;
    const periodFilter = safeMonth ? 'WHERE el.created_at >= $1::timestamptz AND el.created_at < $2::timestamptz' : '';
    const params = safeMonth ? [start, end] : [];

    const metrics = await db.query(
        `SELECT
            COALESCE(SUM(CASE WHEN el.transaction_type = 'PAYMENT_HELD' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS gross_marketplace_volume,
            COALESCE(SUM(CASE WHEN el.transaction_type = 'RELEASE' THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS total_released_funds,
            COALESCE(SUM(CASE WHEN el.transaction_type IN ('REFUND', 'PARTIAL_REFUND') THEN el.amount ELSE 0 END), 0)::numeric(14,2) AS refund_volume,
            COUNT(*)::int AS transaction_count
           FROM escrow_ledger el
          ${periodFilter}`
    );
    const settlementMetrics = await db.query(
        `SELECT
            COUNT(*)::int AS settlement_count,
            COALESCE(AVG(EXTRACT(EPOCH FROM (sr.released_at - o.updated_at)) / 3600), 0)::numeric(14,2) AS avg_release_hours
           FROM settlement_releases sr
           JOIN orders o ON o.id = sr.order_id
          ${safeMonth ? 'WHERE sr.released_at >= $1::timestamptz AND sr.released_at < $2::timestamptz' : ''}`,
        params
    );
    const overview = await loadAdminEscrowOverview();

    return {
        month: safeMonth,
        grossMarketplaceVolume: normalizeMoney(metrics.rows[0]?.gross_marketplace_volume),
        totalHeldFunds: normalizeMoney(overview.totalHeldFunds),
        totalReleasedFunds: normalizeMoney(metrics.rows[0]?.total_released_funds),
        refundVolume: normalizeMoney(metrics.rows[0]?.refund_volume),
        transactionCount: normalizeMoney(metrics.rows[0]?.transaction_count),
        settlementMetrics: {
            settlementCount: normalizeMoney(settlementMetrics.rows[0]?.settlement_count),
            avgReleaseHours: normalizeMoney(settlementMetrics.rows[0]?.avg_release_hours),
        },
    };
}

function canGenerateAdminInvites(userLike) {
    const adminRole = ensureAdminRole(userLike);
    const department = normalizeAdminDepartment(userLike?.admin_department, '');
    return department === 'TECHNOLOGY_AND_DEVELOPMENT' && adminRole === 'ACCESS_CONTROL_ADMIN';
}

function ensureAdminRole(userLike) {
    return normalizeAdminRole(userLike?.admin_role, 'ACCESS_CONTROL_ADMIN');
}

function isAllowedAdminCompanyEmail(emailValue) {
    if (!ADMIN_COMPANY_EMAIL_DOMAIN) return true;
    const email = normalizeEmail(emailValue ?? '');
    if (!email.includes('@')) return false;
    const domain = email.split('@')[1] ?? '';
    return domain === ADMIN_COMPANY_EMAIL_DOMAIN;
}

function hashInviteCode(code) {
    return crypto.createHash('sha256').update(String(code)).digest('hex');
}

function evaluateSellerQualification(input) {
    const role = String(input?.role ?? '').toLowerCase();
    const sellerType = String(input?.seller_type ?? '').toLowerCase();

    if (role !== 'seller' || sellerType !== 'business') {
        return {
            step: 1,
            canSell: false,
            completed: false,
            missing: [],
            sellerType: null,
        };
    }

    const missingStep1 = []; // Business Information
    const missingStep2 = []; // Government ID
    const missingStep3 = []; // Store Information
    const missingStep4 = []; // Bank / GCash Information

    // Step 1: Business Information
    if (!sanitizeText(input.business_type)) missingStep1.push('businessType');
    if (!sanitizeText(input.business_address)) missingStep1.push('businessAddress');
    if (!sanitizeText(input.business_city)) missingStep1.push('businessCity');
    if (!sanitizeText(input.business_country)) missingStep1.push('businessCountry');

    // Step 2: Government ID
    const hasVerification = Boolean(
        sanitizeText(input.government_id_number) ||
        sanitizeText(input.business_registration_number) ||
        sanitizeText(input.tax_identification_number)
    );
    if (!hasVerification) {
        missingStep2.push('governmentIdOrBusinessRegistration');
    }

    // Step 3: Store Information
    if (!sanitizeText(input.store_name)) missingStep3.push('storeName');

    // Step 4: Bank / GCash Information
    if (!sanitizeText(input.payout_method)) missingStep4.push('payoutMethod');
    if (!sanitizeText(input.payout_account)) missingStep4.push('payoutAccount');
    if (!sanitizeText(input.preferred_currency)) missingStep4.push('preferredCurrency');

    const missing = [...missingStep1, ...missingStep2, ...missingStep3, ...missingStep4];
    const canSell = missing.length === 0;

    let step = 1;
    if (missingStep1.length > 0) step = 1;
    else if (missingStep2.length > 0) step = 2;
    else if (missingStep3.length > 0) step = 3;
    else if (missingStep4.length > 0) step = 4;
    else step = 5;

    return {
        step,
        canSell,
        completed: canSell,
        missing,
        sellerType,
    };
}

async function getUserById(userId) {
    const result = await db.query(
        `SELECT ${USER_PUBLIC_SELECT}
       FROM users
       WHERE id = $1`,
        [userId]
    );
    return result.rows[0] ?? null;
}

function isAdminRole(userLike) {
    return String(userLike?.role ?? '').toLowerCase() === 'admin';
}

function requireSellerType(...allowedTypes) {
    const allowed = allowedTypes.map((type) => String(type).toLowerCase());
    return async (req, res, next) => {
        try {
            if (isAdminRole(req.user)) return next();

            const user = await getUserById(req.user.id);
            if (!user) return res.status(404).json({ message: 'User not found' });

            if (!hasPermission(user.role, PERMISSIONS.ACCESS_SELLER)) {
                return res.status(403).json({ message: 'Seller access required' });
            }

            const type = String(user.seller_type ?? '').toLowerCase();
            if (!allowed.includes(type)) {
                return res.status(403).json({ message: 'You do not have access to this seller portal' });
            }

            req.currentUser = user;
            return next();
        } catch (err) {
            console.error('[RequireSellerType]', formatError(err));
            return res.status(500).json({ message: 'Failed to validate seller access' });
        }
    };
}

function requireQualifiedSeller(req, res, next) {
    if (isAdminRole(req.user)) return next();
    const qualification = evaluateSellerQualification(req.currentUser);
    if (qualification.canSell) return next();
    return res.status(403).json({
        message: 'Complete seller onboarding steps before listing products.',
        onboarding: qualification,
    });
}

const ORDER_PAYMENT_METHODS = new Set(['CARD', 'BANK_ACCOUNT', 'E_WALLET', 'COD']);

function normalizeOrderPaymentMethod(value) {
    const normalized = String(value ?? 'CARD').trim().toUpperCase();
    return ORDER_PAYMENT_METHODS.has(normalized) ? normalized : '';
}

function buildPasswordResetEmail({ resetUrl, expiresMinutes }) {
    const subject = 'Reset your TrustNest password';
    const text = [
        'We received a request to reset your TrustNest password.',
        '',
        `Reset your password here: ${resetUrl}`,
        '',
        `This link will expire in ${expiresMinutes} minute(s).`,
        'If you did not request this, you can ignore this email.',
    ].join('\n');
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937;max-width:560px;margin:0 auto;padding:16px">
        <h2 style="margin:0 0 12px">Reset your TrustNest password</h2>
        <p style="margin:0 0 12px">We received a request to reset your password.</p>
        <p style="margin:0 0 16px">
          <a href="${resetUrl}" style="display:inline-block;background:#d4952a;color:#060f1e;text-decoration:none;font-weight:600;padding:10px 14px;border-radius:8px">
            Reset Password
          </a>
        </p>
        <p style="margin:0 0 8px;font-size:14px;color:#4b5563">Or open this link:</p>
        <p style="margin:0 0 16px;word-break:break-all;font-size:14px">
          <a href="${resetUrl}">${resetUrl}</a>
        </p>
        <p style="margin:0 0 8px;font-size:13px;color:#6b7280">This link expires in ${expiresMinutes} minute(s).</p>
        <p style="margin:0;font-size:13px;color:#6b7280">If you did not request this, you can ignore this email.</p>
      </div>
    `;

    return { subject, text, html };
}

async function sendPasswordResetEmail({ email, resetUrl, expiresSeconds }) {
    if (typeof fetch !== 'function') {
        throw new Error('Global fetch is not available in this Node runtime');
    }

    const expiresMinutes = Math.max(1, Math.ceil(expiresSeconds / 60));
    const { subject, text, html } = buildPasswordResetEmail({ resetUrl, expiresMinutes });

    const isSendGridProvider = [
        'sendgrid',
        'twilio',
        'twilio-sendgrid',
        'twilio_sendgrid',
    ].includes(PASSWORD_RESET_EMAIL_PROVIDER);

    if (isSendGridProvider) {
        const effectiveSendGridKey = SENDGRID_API_KEY || TWILIO_SENDGRID_API_KEY;
        if (!effectiveSendGridKey) {
            throw new Error('SENDGRID_API_KEY or TWILIO_SENDGRID_API_KEY is required for sendgrid/twilio provider');
        }

        const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${effectiveSendGridKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                personalizations: [{ to: [{ email }] }],
                from: { email: PASSWORD_RESET_EMAIL_FROM, name: PASSWORD_RESET_EMAIL_FROM_NAME },
                subject,
                content: [
                    { type: 'text/plain', value: text },
                    { type: 'text/html', value: html },
                ],
            }),
        });

        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            throw new Error(`SendGrid error (${response.status}): ${errorText || 'Unknown error'}`);
        }
        const messageId = response.headers.get('x-message-id') ?? null;
        return { provider: 'sendgrid', messageId };
    }

    if (PASSWORD_RESET_EMAIL_PROVIDER === 'resend') {
        if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY is required for resend provider');

        const from = `${PASSWORD_RESET_EMAIL_FROM_NAME} <${PASSWORD_RESET_EMAIL_FROM}>`;
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from,
                to: [email],
                subject,
                text,
                html,
            }),
        });

        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            throw new Error(`Resend error (${response.status}): ${errorText || 'Unknown error'}`);
        }
        const data = await response.json().catch(() => null);
        return { provider: 'resend', messageId: data?.id ?? null };
    }

    return { provider: 'console' };
}

// ============================================================
//  ROUTES
// ============================================================

const CHATBOT_LINK_RESPONSES = [
    [
        ['where to login', 'how to login', 'log in', 'login', 'sign in', 'signin'],
        'You can log in to your TrustNest account here: /login. I will help you get back into your account safely.',
    ],
    [
        ['where to sign-up', 'where to signup', 'where to sign up', 'how to sign-up', 'how to signup', 'how to sign up', 'register', 'create account', 'new account'],
        'You can create your TrustNest account here: /register. After signing up, you can browse products, track orders, and use escrow-protected checkout.',
    ],
    [
        ['where to buy', 'how to buy', 'buy products', 'buy product', 'shop', 'shopping', 'browse products', 'products'],
        'You can browse and buy home essentials and tools here: /products. Open a product, review the seller details, then add it to your cart.',
    ],
    [
        ['cart', 'my cart', 'view cart', 'shopping cart'],
        'You can review your selected items here: /cart. From there, you can update quantities or continue to secure checkout.',
    ],
    [
        ['checkout', 'pay now', 'place order', 'complete purchase'],
        'You can complete your order here: /checkout. TrustNest escrow keeps your payment protected until delivery is confirmed.',
    ],
    [
        ['track my order', 'track order', 'order status', 'my order', 'purchase history', 'orders'],
        'You can track your purchases here: /orders. Open the order details and choose Track Order beside your recent purchase.',
    ],
    [
        ['file dispute', 'open dispute', 'dispute page', 'item not arrive', 'item did not arrive', 'wrong item', 'damaged item'],
        'I am sorry you are dealing with that. You can file or review disputes here: /disputes. TrustNest escrow helps protect your payment while our team reviews the evidence fairly.',
    ],
    [
        ['message seller', 'chat seller', 'messages', 'inbox'],
        'You can open your TrustNest messages here: /messages. Use it to ask sellers about delivery, product details, or order updates.',
    ],
    [
        ['profile', 'account settings', 'edit account', 'edit profile', 'update profile'],
        'You can update your account and profile details here: /profile. Keeping your information current helps orders and support requests move smoothly.',
    ],
    [
        ['feedback', 'report bug', 'send feedback', 'complaint', 'suggestion'],
        'You can send feedback or report a problem here: /feedback. You can also email support@trustnest.com if you need direct help.',
    ],
    [
        ['become a seller', 'seller onboarding', 'sell products', 'start selling', 'seller sign up', 'seller signup'],
        'You can start seller onboarding here: /seller/onboarding. Complete the steps and verification so customers can trust your listings.',
    ],
    [
        ['seller dashboard', 'manage listings', 'seller products', 'seller orders'],
        'Sellers can manage their store here: /seller/dashboard. Listings are at /seller/listings, products at /seller/products, and seller orders at /seller/orders.',
    ],
    [
        ['forgot password', 'reset password', 'password reset'],
        'You can reset your password here: /forgot-password. Follow the instructions there, then return to /login when you are ready.',
    ],
    [
        ['home page', 'homepage', 'main page', 'landing page'],
        'You can return to the TrustNest home page here: /. From there you can browse products, sign in, or learn more about escrow protection.',
    ],
];

const CHATBOT_FALLBACK_RESPONSES = {
    escrow: "TrustNest Escrow holds the buyer's payment securely until the buyer confirms the order is received. Once confirmed, funds are released to the seller.",
    track: 'To track your order, go to /orders, open your order details, and click the Track Order button next to your recent purchase.',
    dispute: 'If there is an issue with your order, go to /disputes or open the Order Details page from /orders. Our team will review the evidence from both parties.',
    seller: 'To become a seller, go to /seller/onboarding and complete the onboarding process. You will also need to verify your identity so buyers can trust your listings.',
    hello: 'Hi, I am Kiana, your TrustNest Customer Assistant. I can help with orders, products, escrow, payments, refunds, disputes, and seller onboarding.',
    hi: 'Hi there! I am Kiana from TrustNest. What can I help you with today?',
    shipping: 'Shipping times vary by seller. You can find estimated delivery dates on the product page or by messaging the seller directly.',
    payment: 'We support common local payment methods through TrustNest escrow so checkout stays protected.',
    refund: "Refunds are processed automatically if a dispute is resolved in the buyer's favor or if a seller cancels an order before shipping.",
    contact: 'You can reach our support team at support@trustnest.com for further assistance.',
    signup: 'You can sign up here: /register. Provide your email, password, and verification details to create your TrustNest account.',
    login: 'You can log in here: /login using your registered email and password.',
};

function getChatbotAutoReply(message) {
    const msg = String(message || '').toLowerCase();

    const sortedLinkResponses = [...CHATBOT_LINK_RESPONSES].sort((a, b) => {
        const maxA = Math.max(...a[0].map((keyword) => keyword.length));
        const maxB = Math.max(...b[0].map((keyword) => keyword.length));
        return maxB - maxA;
    });

    for (const [keywords, response] of sortedLinkResponses) {
        if (keywords.some((keyword) => msg.includes(keyword))) return response;
    }

    if (msg.includes('escrow')) return CHATBOT_FALLBACK_RESPONSES.escrow;
    if (msg.includes('track')) return CHATBOT_FALLBACK_RESPONSES.track;
    if (msg.includes('dispute')) return CHATBOT_FALLBACK_RESPONSES.dispute;
    if (msg.includes('seller')) return CHATBOT_FALLBACK_RESPONSES.seller;

    for (const [keyword, response] of Object.entries(CHATBOT_FALLBACK_RESPONSES)) {
        if (msg.includes(keyword)) return response;
    }

    return 'I am Kiana, your TrustNest Customer Assistant. I want to make sure you get the right help. You can browse products at /products, log in at /login, sign up at /register, or contact support@trustnest.com.';
}

app.post(['/api/chatbot', '/chatbot'], (req, res) => {
    const userMessage = String(req.body?.message || '').trim();
    if (!userMessage) return res.status(400).json({ reply: 'Message cannot be empty.' });
    return res.json({ reply: getChatbotAutoReply(userMessage) });
});

// ── Health ────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
    const googleOAuthConfigured = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
    res.json({
        status: 'ok',
        db: await dbOk(),
        timestamp: new Date().toISOString(),
        googleOAuth: {
            configured: googleOAuthConfigured,
            status: googleOAuthConfigured ? 'ready' : 'not_configured',
        },
    });
});

app.get('/api/currency/rates', async (req, res) => {
    try {
        const refresh = toBoolean(req.query?.refresh, false);
        const result = await getBaseExchangeRates({ force: refresh });
        return res.json({
            base: result.base,
            rates: result.rates,
            updated_at: result.fetchedAt ? new Date(result.fetchedAt).toISOString() : null,
            stale: Boolean(result.stale),
            source: result.source,
        });
    } catch (err) {
        console.error('[CurrencyRatesRoute]', formatError(err));
        return res.status(500).json({ message: 'Failed to load currency rates' });
    }
});

// ── AUTH ──────────────────────────────────────────────────

// ── Google OAuth Helper Functions ────────────────────────
function buildGoogleAuthUrl(state) {
    const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        redirect_uri: `${SERVER_URL}/api/auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        state: state,
        access_type: 'online',
        prompt: 'select_account'
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeCodeForTokens(code) {
    try {
        const response = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: GOOGLE_CLIENT_ID,
                client_secret: GOOGLE_CLIENT_SECRET,
                code: code,
                grant_type: 'authorization_code',
                redirect_uri: `${SERVER_URL}/api/auth/google/callback`
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = 'Failed to exchange authorization code for tokens';

            try {
                const errorData = JSON.parse(errorText);
                if (errorData.error_description) {
                    errorMessage = `Google OAuth error: ${errorData.error_description}`;
                } else if (errorData.error) {
                    errorMessage = `Google OAuth error: ${errorData.error}`;
                }
            } catch {
                // If we can't parse the error, use the status text
                errorMessage = `Google OAuth error: ${response.status} ${response.statusText}`;
            }

            const error = new Error(errorMessage);
            error.code = 'GOOGLE_TOKEN_EXCHANGE_FAILED';
            error.status = response.status;
            throw error;
        }

        const tokenData = await response.json();

        if (!tokenData.access_token) {
            const error = new Error('No access token received from Google');
            error.code = 'MISSING_ACCESS_TOKEN';
            throw error;
        }

        // Data minimization: Return only the access token, discard refresh tokens and other data
        // We only need the access token temporarily to fetch the user profile
        const minimizedTokenData = {
            access_token: tokenData.access_token,
            // Explicitly exclude refresh_token, id_token, and other sensitive data
            // expires_in: tokenData.expires_in // We don't store this either
        };

        // Log data minimization compliance
        console.log('[GoogleAuth] Token exchange completed with data minimization - only access_token retained temporarily');

        return minimizedTokenData;
    } catch (error) {
        // Re-throw with additional context if it's a network error
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
            const networkError = new Error('Network error connecting to Google OAuth services');
            networkError.code = 'NETWORK_ERROR';
            networkError.cause = error;
            throw networkError;
        }

        // Re-throw other errors as-is
        throw error;
    }
}

async function fetchGoogleProfile(accessToken) {
    try {
        const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: `Bearer ${accessToken}` }
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = 'Failed to fetch user profile from Google';

            if (response.status === 401) {
                errorMessage = 'Invalid or expired Google access token';
            } else if (response.status === 403) {
                errorMessage = 'Insufficient permissions to access Google profile';
            } else {
                errorMessage = `Google profile fetch error: ${response.status} ${response.statusText}`;
            }

            const error = new Error(errorMessage);
            error.code = 'GOOGLE_PROFILE_FETCH_FAILED';
            error.status = response.status;
            throw error;
        }

        const profileData = await response.json();

        // Validate required profile fields
        if (!profileData.id) {
            const error = new Error('Google profile missing required ID field');
            error.code = 'INVALID_GOOGLE_PROFILE';
            throw error;
        }

        if (!profileData.email) {
            const error = new Error('Google profile missing required email field');
            error.code = 'INVALID_GOOGLE_PROFILE';
            throw error;
        }

        if (!profileData.name) {
            const error = new Error('Google profile missing required name field');
            error.code = 'INVALID_GOOGLE_PROFILE';
            throw error;
        }

        // Data minimization: Extract only the essential fields we need
        const minimizedProfile = {
            id: profileData.id,
            email: profileData.email,
            name: profileData.name,
            picture: profileData.picture || null // Optional field
            // Explicitly exclude: verified_email, locale, family_name, given_name, etc.
        };

        // Log data minimization compliance
        console.log('[GoogleAuth] Profile data minimized - only storing essential fields (id, email, name, picture)');

        // Clear the access token from memory immediately after use
        // (JavaScript garbage collection will handle this, but we can help)
        accessToken = null;

        return minimizedProfile;
    } catch (error) {
        // Clear the access token from memory on error as well
        accessToken = null;

        // Re-throw with additional context if it's a network error
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') {
            const networkError = new Error('Network error connecting to Google profile services');
            networkError.code = 'NETWORK_ERROR';
            networkError.cause = error;
            throw networkError;
        }

        // Re-throw other errors as-is
        throw error;
    }
}

async function validateOAuthState(state) {
    if (!state) {
        const error = new Error('Missing OAuth state parameter - possible CSRF attack');
        error.code = 'MISSING_OAUTH_STATE';
        throw error;
    }

    if (typeof state !== 'string' || state.length !== 64) {
        const error = new Error('Invalid OAuth state parameter format - possible tampering');
        error.code = 'INVALID_OAUTH_STATE_FORMAT';
        throw error;
    }

    let stateData;
    try {
        const storedState = await redis.get(`oauth_state:${state}`);
        if (!storedState) {
            const error = new Error('Invalid or expired OAuth state - session may have timed out');
            error.code = 'EXPIRED_OAUTH_STATE';
            throw error;
        }

        stateData = JSON.parse(storedState);
    } catch (parseError) {
        if (parseError.code === 'EXPIRED_OAUTH_STATE') {
            throw parseError;
        }

        const error = new Error('Corrupted OAuth state data');
        error.code = 'CORRUPTED_OAUTH_STATE';
        error.cause = parseError;
        throw error;
    }

    // Enhanced state data structure validation
    if (!stateData.portal || !stateData.timestamp || !stateData.nonce) {
        const error = new Error('Invalid OAuth state data structure - missing required fields');
        error.code = 'INVALID_OAUTH_STATE_DATA';
        throw error;
    }

    // Validate portal value
    const validPortals = ['buyer', 'seller'];
    if (!validPortals.includes(stateData.portal)) {
        const error = new Error('Invalid portal in OAuth state - possible tampering');
        error.code = 'INVALID_OAUTH_STATE_PORTAL';
        throw error;
    }

    // Enhanced timestamp validation with stricter limits
    const stateAge = Date.now() - stateData.timestamp;
    const maxAge = 10 * 60 * 1000; // 10 minutes
    const minAge = -30 * 1000; // Allow 30 seconds clock skew

    if (stateAge > maxAge) {
        const error = new Error('OAuth state expired - please try signing in again');
        error.code = 'OAUTH_STATE_TOO_OLD';
        throw error;
    }

    if (stateAge < minAge) {
        const error = new Error('OAuth state timestamp is in the future - possible tampering');
        error.code = 'OAUTH_STATE_FUTURE_TIMESTAMP';
        throw error;
    }

    // Validate nonce format (should be 32 hex characters)
    if (!/^[a-f0-9]{32}$/.test(stateData.nonce)) {
        const error = new Error('Invalid nonce format in OAuth state - possible tampering');
        error.code = 'INVALID_OAUTH_STATE_NONCE';
        throw error;
    }

    // Enhanced state cleanup with retry mechanism
    try {
        const deleted = await redis.del(`oauth_state:${state}`);
        if (deleted === 0) {
            console.warn('[GoogleAuth] OAuth state was already deleted or expired during validation');
        }
    } catch (cleanupError) {
        // Log cleanup error but don't fail the request
        console.warn('[GoogleAuth] Failed to cleanup OAuth state:', formatError(cleanupError));

        // Attempt cleanup retry after short delay
        setTimeout(async () => {
            try {
                await redis.del(`oauth_state:${state}`);
            } catch (retryError) {
                console.error('[GoogleAuth] OAuth state cleanup retry failed:', formatError(retryError));
            }
        }, 1000);
    }

    return stateData;
}

// ── Privacy Compliance and Data Minimization Functions ───

/**
 * Verifies that we're storing only the minimal required data from Google OAuth
 * @param {Object} userData - User data to be stored
 * @returns {Object} Compliance report
 */
function verifyDataMinimizationCompliance(userData) {
    const allowedFields = [
        'id', 'name', 'email', 'role', 'seller_type',
        'google_id', 'avatar_url', 'is_verified',
        'created_at', 'updated_at'
    ];

    const storedFields = Object.keys(userData);
    const unauthorizedFields = storedFields.filter(field => !allowedFields.includes(field));

    const compliance = {
        compliant: unauthorizedFields.length === 0,
        allowedFields: allowedFields,
        storedFields: storedFields,
        unauthorizedFields: unauthorizedFields,
        dataMinimized: true,
        noTokensStored: !userData.access_token && !userData.refresh_token,
        onlyEssentialData: ['id', 'name', 'email'].every(field => userData[field])
    };

    if (!compliance.compliant) {
        console.warn('[Privacy] Data minimization compliance violation:', {
            unauthorizedFields: unauthorizedFields
        });
    } else {
        console.log('[Privacy] Data minimization compliance verified - only essential fields stored');
    }

    return compliance;
}

/**
 * Ensures proper cleanup of temporary OAuth data
 * @param {string} state - OAuth state parameter
 * @param {string} accessToken - Temporary access token
 */
async function ensureOAuthDataCleanup(state, accessToken = null) {
    const cleanupTasks = [];

    // Clean up OAuth state
    if (state) {
        cleanupTasks.push(
            redis.del(`oauth_state:${state}`).catch(err =>
                console.warn('[Privacy] Failed to cleanup OAuth state:', formatError(err))
            )
        );
    }

    // Ensure access token is cleared from memory
    if (accessToken) {
        accessToken = null;
    }

    // Wait for all cleanup tasks
    await Promise.allSettled(cleanupTasks);

    console.log('[Privacy] OAuth data cleanup completed');
}

/**
 * Validates that CORS configuration is secure for OAuth flows
 */
function validateOAuthCorsConfiguration() {
    const requiredOrigins = [CLIENT_ORIGIN];
    const hasClientOrigin = allowedOrigins.includes(CLIENT_ORIGIN);

    if (!hasClientOrigin) {
        console.error('[Security] CORS configuration missing CLIENT_ORIGIN for OAuth redirects');
        return false;
    }

    // Ensure we're not allowing wildcard origins in production
    if (process.env.NODE_ENV === 'production' && allowedOrigins.includes('*')) {
        console.error('[Security] Wildcard CORS origin not allowed in production for OAuth security');
        return false;
    }

    console.log('[Security] OAuth CORS configuration validated');
    return true;
}

// ── Enhanced Portal Access Control ──────────────────────
function getPortalRole(portal) {
    switch (portal) {
        case 'buyer': return 'buyer';
        case 'seller': return 'seller';
        default:
            throw new Error(`Invalid portal specified: ${portal}`);
    }
}

function getCorrectPortal(user) {
    if (user.role === 'buyer') return 'buyer';
    if (user.role === 'seller') return 'seller';
    if (user.role === 'admin') return 'admin';
    return 'buyer'; // fallback
}

function isPortalMatchUser(portal, user) {
    const expectedPortal = getCorrectPortal(user);
    return portal === expectedPortal;
}

// Enhanced role validation with detailed error messages
function validatePortalAccess(portal, user) {
    if (!isPortalMatchUser(portal, user)) {
        const correctPortal = getCorrectPortal(user);
        const roleDescription = getRoleDescription(user.role, user.seller_type);

        // Provide specific guidance based on role mismatch
        let errorMessage = `Access denied: This ${roleDescription} account cannot access the ${portal} portal.`;

        if (correctPortal !== portal) {
            errorMessage += ` Please use the ${correctPortal} portal instead.`;
        }

        // Add helpful context for common mistakes
        if (portal === 'buyer' && user.role === 'seller') {
            errorMessage += ' Seller accounts cannot access the buyer portal.';
        }

        throw new Error(errorMessage);
    }
    return true;
}

// ── Enhanced Google User Account Management ──────────────
async function handleGoogleUser(googleProfile, portal) {
    const { id: googleId, email, name, picture } = googleProfile;
    const normalizedEmail = normalizeEmail(email);

    // Validate Google profile data
    if (!googleId || !email || !name) {
        throw new Error('Incomplete Google profile information received');
    }

    // Enhanced email validation
    if (!email.includes('@') || email.length > 254) {
        throw new Error('Invalid email address format received from Google');
    }

    // Validate name field
    if (name.length > 100 || name.trim().length === 0) {
        throw new Error('Invalid name field received from Google profile');
    }

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        // Check if user exists by email
        let userResult = await client.query(
            `SELECT id, email, role, seller_type, google_id, avatar_url, name, 
                    seller_can_sell, seller_onboarding_completed, is_verified,
                    deletion_scheduled_for, deleted_at
             FROM users 
             WHERE email = $1`,
            [normalizedEmail]
        );

        if (userResult.rows.length > 0) {
            // Existing user - link Google account and validate portal access
            let user = userResult.rows[0];

            // Check if account is deleted or scheduled for deletion
            if (user.deleted_at) {
                throw new Error('This account has been permanently deleted and cannot be accessed.');
            }
            if (isDateDue(user.deletion_scheduled_for)) {
                await finalizeAccountDeletion(user.id);
                throw new Error('This account has been permanently deleted after the 30-day recovery window.');
            }

            // Verify portal access with detailed error messages
            if (!isPortalMatchUser(portal, user)) {
                const correctPortal = getCorrectPortal(user);
                const roleDescription = getRoleDescription(user.role, user.seller_type);
                throw new Error(`This ${roleDescription} account belongs to the ${correctPortal} portal. Please sign in at the ${correctPortal} portal instead.`);
            }

            // Check for Google ID conflicts
            if (user.google_id && user.google_id !== googleId) {
                throw new Error('This email is already linked to a different Google account. Please use the correct Google account or contact support.');
            }

            // Link Google ID and handle profile picture with enhanced logic
            if (!user.google_id) {
                await client.query(
                    `UPDATE users 
                     SET google_id = $1, updated_at = NOW()
                     WHERE id = $2`,
                    [googleId, user.id]
                );
                user.google_id = googleId;
            }

            // Enhanced profile picture handling with conditional update logic
            const updatedAvatarUrl = await handleProfilePictureUpdate(
                client,
                user.id,
                user.avatar_url,
                picture,
                false // isNewUser = false
            );
            user.avatar_url = updatedAvatarUrl;

            await client.query('COMMIT');

            // Generate JWT token with consistent format
            const token = signToken(user);
            return { user, token, isNewUser: false };

        } else {
            // New user - create account with proper role assignment
            const role = getPortalRole(portal);
            const sellerType = getSellerTypeForPortal(portal);
            const userId = uuid();

            // Create new user account with minimal data storage
            const result = await client.query(`
                INSERT INTO users (
                    id, name, email, password_hash, role, seller_type, 
                    google_id, is_verified, created_at, updated_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW(), NOW())
                RETURNING id, name, email, role, seller_type, google_id, avatar_url, 
                          is_verified, seller_can_sell, seller_onboarding_completed,
                          created_at, updated_at
            `, [
                userId,
                name.trim().slice(0, 100), // Ensure name length limit
                normalizedEmail,
                'google_oauth', // No actual password stored
                role,
                sellerType,
                googleId
            ]);

            let user = result.rows[0];

            // Handle profile picture for new user
            const updatedAvatarUrl = await handleProfilePictureUpdate(
                client,
                user.id,
                null, // no existing avatar
                picture,
                true // isNewUser = true
            );
            user.avatar_url = updatedAvatarUrl;

            // If no valid Google picture, set default
            if (!user.avatar_url) {
                user.avatar_url = getDefaultProfilePictureUrl(user);
                await client.query(
                    'UPDATE users SET avatar_url = $1 WHERE id = $2',
                    [user.avatar_url, user.id]
                );
            }

            await client.query('COMMIT');

            // Generate JWT token with consistent format
            const token = signToken(user);

            console.log(`[GoogleAuth] Created new ${role} account for ${normalizedEmail} via Google OAuth`);
            return { user, token, isNewUser: true };
        }
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Enhanced helper function to validate Google profile picture URLs
function isValidGoogleProfilePictureUrl(url) {
    if (!url || typeof url !== 'string') return false;

    try {
        const parsed = new URL(url);

        // Validate that it's from Google's CDN domains with enhanced security
        const allowedDomains = [
            'lh3.googleusercontent.com',
            'lh4.googleusercontent.com',
            'lh5.googleusercontent.com',
            'lh6.googleusercontent.com',
            'lh7.googleusercontent.com', // Additional Google CDN domain
            'lh8.googleusercontent.com'  // Additional Google CDN domain
        ];

        // Ensure HTTPS protocol
        if (parsed.protocol !== 'https:') {
            console.warn('[GoogleAuth] Profile picture URL must use HTTPS:', url);
            return false;
        }

        // Validate domain
        if (!allowedDomains.includes(parsed.hostname)) {
            console.warn('[GoogleAuth] Profile picture URL from unauthorized domain:', parsed.hostname);
            return false;
        }

        // Additional security checks
        // Ensure no suspicious query parameters
        const suspiciousParams = ['callback', 'redirect', 'return', 'url', 'link'];
        for (const param of suspiciousParams) {
            if (parsed.searchParams.has(param)) {
                console.warn('[GoogleAuth] Profile picture URL contains suspicious parameter:', param);
                return false;
            }
        }

        // Validate path doesn't contain suspicious patterns
        const suspiciousPatterns = [
            '../', '..\\', '%2e%2e', '%2E%2E',
            'javascript:', 'data:', 'vbscript:', 'file:'
        ];
        const urlString = url.toLowerCase();
        for (const pattern of suspiciousPatterns) {
            if (urlString.includes(pattern)) {
                console.warn('[GoogleAuth] Profile picture URL contains suspicious pattern:', pattern);
                return false;
            }
        }

        // Ensure reasonable URL length (Google profile picture URLs are typically under 200 chars)
        if (url.length > 500) {
            console.warn('[GoogleAuth] Profile picture URL is suspiciously long:', url.length);
            return false;
        }

        return true;
    } catch (error) {
        console.warn('[GoogleAuth] Invalid profile picture URL format:', error.message);
        return false;
    }
}

// Enhanced profile picture update logic with conditional handling
async function handleProfilePictureUpdate(client, userId, currentAvatarUrl, googlePictureUrl, isNewUser) {
    // Validate Google profile picture URL
    const isValidGooglePicture = googlePictureUrl && isValidGoogleProfilePictureUrl(googlePictureUrl);

    if (!isValidGooglePicture) {
        if (googlePictureUrl) {
            console.warn('[GoogleAuth] Invalid Google profile picture URL, skipping update:', googlePictureUrl);
        }
        return currentAvatarUrl; // Return existing avatar URL unchanged
    }

    let shouldUpdatePicture = false;
    let updateReason = '';

    if (isNewUser) {
        // New users always get Google profile picture if available and valid
        shouldUpdatePicture = true;
        updateReason = 'new_user';
    } else if (!currentAvatarUrl || currentAvatarUrl.trim() === '') {
        // Existing users without profile picture get Google picture
        shouldUpdatePicture = true;
        updateReason = 'no_existing_picture';
    } else if (currentAvatarUrl === googlePictureUrl) {
        // Same URL, no update needed
        shouldUpdatePicture = false;
        updateReason = 'same_url';
    } else {
        // Existing users with profile picture keep their current one
        shouldUpdatePicture = false;
        updateReason = 'preserve_existing';
        console.log('[GoogleAuth] Preserving existing profile picture for user:', userId);
    }

    if (shouldUpdatePicture) {
        try {
            await client.query(
                'UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2',
                [googlePictureUrl, userId]
            );
            console.log(`[GoogleAuth] Updated profile picture for user ${userId} (reason: ${updateReason})`);
            return googlePictureUrl;
        } catch (error) {
            console.error('[GoogleAuth] Failed to update profile picture:', formatError(error));
            return currentAvatarUrl; // Return existing avatar on error
        }
    }

    return currentAvatarUrl;
}

// Enhanced fallback handling for missing profile pictures
function getDefaultProfilePictureUrl(user) {
    // Generate a deterministic default avatar based on user info
    const { name, email, id } = user;
    const initials = name ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'U';

    // Use a service like UI Avatars or similar for consistent default avatars
    // This ensures users without Google profile pictures still have a visual identity
    const backgroundColor = generateColorFromString(email || id);
    const textColor = 'ffffff'; // White text

    return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=${backgroundColor}&color=${textColor}&size=200&format=png`;
}

// Helper function to generate consistent colors from strings
function generateColorFromString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }

    // Generate a pleasant color palette
    const colors = [
        '3B82F6', '8B5CF6', 'EF4444', 'F59E0B',
        '10B981', '06B6D4', 'F97316', 'EC4899'
    ];

    return colors[Math.abs(hash) % colors.length];
}

// Enhanced portal role assignment
function getSellerTypeForPortal(portal) {
    switch (portal) {
        case 'seller': return 'business';
        case 'buyer':
        default: return null;
    }
}

// Get user-friendly role description for error messages
function getRoleDescription(role, sellerType) {
    if (role === 'buyer') return 'buyer';
    if (role === 'seller') return 'seller';
    if (role === 'admin') return 'admin';
    return 'user';
}

// ── Google OAuth Routes ──────────────────────────────────

// Google OAuth initiation
app.get('/api/auth/google', async (req, res) => {
    const { portal } = req.query;
    const context = {
        portal: portal,
        userAgent: req.get('User-Agent'),
        ip: req.ip || req.connection.remoteAddress,
        source: 'oauth_init'
    };

    try {
        // Validate portal parameter with detailed error
        const validPortals = ['buyer', 'seller'];
        if (!portal || !validPortals.includes(portal)) {
            const error = new Error(`Invalid portal specified. Must be one of: ${validPortals.join(', ')}`);
            const errorResponse = createGoogleOAuthErrorResponse(error, portal || 'buyer', 'oauth_init');
            logGoogleOAuthError('OAuth Initiation - Portal Validation', error, context);

            return res.status(400).json({
                ...errorResponse,
                validPortals: validPortals
            });
        }

        // Check if Google OAuth is configured
        if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
            const error = new Error('Google sign-in is not available. Please use email/password authentication or contact support.');
            const errorResponse = createGoogleOAuthErrorResponse(error, portal, 'oauth_init');
            logGoogleOAuthError('OAuth Initiation - Configuration Check', error, context);

            return res.status(503).json({
                ...errorResponse,
                fallbackMethod: 'email_password'
            });
        }

        // Generate CSRF state token with enhanced security
        const state = crypto.randomBytes(32).toString('hex');
        const stateData = {
            portal,
            timestamp: Date.now(),
            nonce: crypto.randomBytes(16).toString('hex'), // Additional security
            userAgent: req.get('User-Agent'),
            ip: req.ip || req.connection.remoteAddress
        };

        // Store state in Redis with 10-minute expiration
        await redis.setex(`oauth_state:${state}`, 600, JSON.stringify(stateData));

        // Build Google OAuth URL with enhanced parameters
        const googleAuthUrl = buildGoogleAuthUrl(state);

        // Log successful OAuth initiation
        console.log(`[GoogleAuth] OAuth initiated successfully for ${portal} portal from IP: ${context.ip}`);

        res.redirect(googleAuthUrl);
    } catch (err) {
        const errorResponse = createGoogleOAuthErrorResponse(err, portal || 'buyer', 'oauth_init');
        logGoogleOAuthError('OAuth Initiation - Unexpected Error', err, context);

        // For unexpected errors during initiation, redirect to login with error
        const errorParams = new URLSearchParams({
            portal: portal || 'buyer',
            error: errorResponse.message,
            source: 'oauth_init',
            type: errorResponse.type
        });

        const errorUrl = `${CLIENT_ORIGIN}/login?${errorParams.toString()}`;
        res.redirect(errorUrl);
    }
});

// Google OAuth callback
app.get('/api/auth/google/callback', async (req, res) => {
    const { code, state, error } = req.query;
    let portal = 'buyer'; // Default fallback
    let context = {
        userAgent: req.get('User-Agent'),
        ip: req.ip || req.connection.remoteAddress,
        source: 'oauth_callback'
    };

    try {
        // Handle OAuth errors from Google
        if (error) {
            const googleError = new Error(error);
            const errorResponse = createGoogleOAuthErrorResponse(googleError, portal, 'google_oauth');
            logGoogleOAuthError('OAuth Callback - Google Error', googleError, context);

            throw googleError;
        }

        if (!code || !state) {
            const missingParamError = new Error('Missing authorization code or state parameter from Google');
            const errorResponse = createGoogleOAuthErrorResponse(missingParamError, portal, 'oauth_callback');
            logGoogleOAuthError('OAuth Callback - Missing Parameters', missingParamError, context);

            throw missingParamError;
        }

        // Check if Google OAuth is configured
        if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
            const configError = new Error('Google sign-in is not configured on this server. Please contact support.');
            const errorResponse = createGoogleOAuthErrorResponse(configError, portal, 'oauth_callback');
            logGoogleOAuthError('OAuth Callback - Configuration Missing', configError, context);

            throw configError;
        }

        // Validate state parameter for CSRF protection
        let stateData;
        try {
            stateData = await validateOAuthState(state);
            portal = stateData.portal || 'buyer';
            context.portal = portal;
        } catch (stateError) {
            const errorResponse = createGoogleOAuthErrorResponse(stateError, portal, 'oauth_callback');
            logGoogleOAuthError('OAuth Callback - State Validation', stateError, context);

            throw stateError;
        }

        // Exchange authorization code for tokens
        let tokenResponse;
        try {
            tokenResponse = await exchangeCodeForTokens(code);
            if (!tokenResponse.access_token) {
                throw new Error('Failed to obtain access token from Google');
            }
        } catch (tokenError) {
            const errorResponse = createGoogleOAuthErrorResponse(tokenError, portal, 'token_exchange');
            logGoogleOAuthError('OAuth Callback - Token Exchange', tokenError, context);

            throw tokenError;
        }

        // Fetch user profile from Google with data minimization
        let googleProfile;
        try {
            googleProfile = await fetchGoogleProfile(tokenResponse.access_token);

            // Validate email format and domain restrictions
            if (!googleProfile.email || !googleProfile.email.includes('@')) {
                throw new Error('Invalid email address received from Google profile');
            }

            // Additional validation for Google profile
            if (!googleProfile.id || !googleProfile.name) {
                throw new Error('Incomplete profile information received from Google');
            }

            // Data minimization audit: Log what data we're processing
            console.log('[GoogleAuth] Processing minimal Google profile data:', {
                hasId: !!googleProfile.id,
                hasEmail: !!googleProfile.email,
                hasName: !!googleProfile.name,
                hasPicture: !!googleProfile.picture,
                // Do not log actual values for privacy
            });

            // Immediately clear the access token from memory for security
            tokenResponse.access_token = null;
            tokenResponse = null;

        } catch (profileError) {
            // Ensure token cleanup on error
            if (tokenResponse) {
                tokenResponse.access_token = null;
                tokenResponse = null;
            }

            const errorResponse = createGoogleOAuthErrorResponse(profileError, portal, 'profile_fetch');
            logGoogleOAuthError('OAuth Callback - Profile Fetch', profileError, context);

            throw profileError;
        }

        // Create or link user account with enhanced error handling
        let user, token, isNewUser;
        try {
            const result = await handleGoogleUser(googleProfile, portal);
            user = result.user;
            token = result.token;
            isNewUser = result.isNewUser;

            context.userId = user.id;
        } catch (userError) {
            const errorResponse = createGoogleOAuthErrorResponse(userError, portal, 'user_handling');
            logGoogleOAuthError('OAuth Callback - User Account Handling', userError, context);

            throw userError;
        }

        // Log successful authentication with privacy compliance
        const actionType = isNewUser ? 'created' : 'linked';
        console.log(`[GoogleAuth] Successfully ${actionType} ${user.role} account for ${user.email} via Google OAuth (Portal: ${portal}, IP: ${context.ip})`);

        // Verify data minimization compliance
        verifyDataMinimizationCompliance(user);

        // Ensure complete cleanup of temporary OAuth data
        await ensureOAuthDataCleanup(state, tokenResponse?.access_token);

        // Prepare redirect URL — only token and portal; user data is fetched via /api/auth/me
        const redirectParams = new URLSearchParams({
            token: token,
            portal: portal,
        });

        const redirectUrl = `${CLIENT_ORIGIN}/auth/callback?${redirectParams.toString()}`;
        res.redirect(redirectUrl);

    } catch (err) {
        const errorResponse = createGoogleOAuthErrorResponse(err, portal, 'oauth_callback');
        logGoogleOAuthError('OAuth Callback - Final Error Handler', err, context);

        // Determine portal for error redirect (try to extract from state if available)
        if (!context.portal && state) {
            try {
                const stateData = await redis.get(`oauth_state:${state}`);
                if (stateData) {
                    const parsed = JSON.parse(stateData);
                    portal = parsed.portal || 'buyer';
                }
            } catch {
                // Ignore state parsing errors, use default portal
            }
        }

        // Create enhanced error parameters for frontend
        const errorParams = new URLSearchParams({
            portal: portal,
            error: errorResponse.message,
            source: errorResponse.source,
            type: errorResponse.type,
            retryable: errorResponse.retryable.toString()
        });

        // Add portal suggestion for portal access errors
        const portalSuggestion = extractPortalSuggestion(errorResponse.message);
        if (portalSuggestion) {
            errorParams.set('suggestedPortal', portalSuggestion);
        }

        const errorUrl = `${CLIENT_ORIGIN}/login?${errorParams.toString()}`;
        res.redirect(errorUrl);
    }
});

// ── Regular Auth Routes ──────────────────────────────────

// Register
app.post('/api/auth/register', async (req, res) => {
    const {
        name,
        email,
        password,
        phone,
        role,
        accountType,
        sellerType,
        businessType,
        storeName,
        businessAddress,
        businessCity,
        businessCountry,
        governmentIdNumber,
        businessRegistrationNumber,
        taxIdentificationNumber,
        payoutMethod,
        payoutAccount,
        preferredCurrency,
    } = req.body;

    const normalizedAccountType = normalizeAccountType(accountType ?? role ?? sellerType);
    const accountRole = normalizedAccountType === 'buyer' ? 'buyer' : 'seller';
    const normalizedSellerType = normalizedAccountType === 'buyer'
        ? null
        : 'business';

    if (!name || !email || !password)
        return res.status(400).json({ message: 'Name, email, and password are required' });
    if (password.length < 8)
        return res.status(400).json({ message: 'Password must be at least 8 characters' });

    try {
        const exists = await db.query('SELECT id FROM users WHERE email = $1', [normalizeEmail(email)]);
        if (exists.rows.length)
            return res.status(409).json({ message: 'An account with this email already exists' });

        const hash = await bcrypt.hash(password, SALT_ROUNDS);
        const payload = {
            role: accountRole,
            seller_type: normalizedSellerType,
            business_type: sanitizeText(businessType, 80),
            store_name: sanitizeText(storeName, 120),
            business_address: sanitizeText(businessAddress, 240),
            business_city: sanitizeText(businessCity, 120),
            business_country: sanitizeText(businessCountry, 120),
            government_id_number: sanitizeText(governmentIdNumber, 120),
            business_registration_number: sanitizeText(businessRegistrationNumber, 120),
            tax_identification_number: sanitizeText(taxIdentificationNumber, 120),
            payout_method: sanitizeText(payoutMethod, 80),
            payout_account: sanitizeText(payoutAccount, 160),
            preferred_currency: sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null,
        };

        const qualification = evaluateSellerQualification(payload);
        const sellerOnboardingStep = accountRole === 'seller' ? qualification.step : 1;
        const sellerOnboardingCompleted = accountRole === 'seller' ? qualification.completed : false;
        const sellerCanSell = accountRole === 'seller' ? qualification.canSell : false;

        const result = await db.query(
            `INSERT INTO users (
          id,
          name,
          email,
          password_hash,
          phone,
          role,
          seller_type,
          seller_onboarding_step,
          seller_onboarding_completed,
          seller_can_sell,
          business_type,
          store_name,
          business_address,
          business_city,
          business_country,
          government_id_number,
          business_registration_number,
          tax_identification_number,
          payout_method,
          payout_account,
          preferred_currency
       )
       VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
          $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
          $21
       )
       RETURNING ${USER_PUBLIC_SELECT}`,
            [
                uuid(),
                String(name).trim(),
                normalizeEmail(email),
                hash,
                sanitizeText(phone, 40),
                accountRole,
                normalizedSellerType,
                sellerOnboardingStep,
                sellerOnboardingCompleted,
                sellerCanSell,
                payload.business_type,
                payload.store_name,
                payload.business_address,
                payload.business_city,
                payload.business_country,
                payload.government_id_number,
                payload.business_registration_number,
                payload.tax_identification_number,
                payload.payout_method,
                payload.payout_account,
                payload.preferred_currency,
            ]
        );
        const user = result.rows[0];
        res.status(201).json({
            token: signToken(user),
            user,
            onboarding: accountRole === 'seller' ? evaluateSellerQualification(user) : null,
        });
    } catch (err) {
        console.error('[Register]', err.message);
        const mapped = mapDbError(err, 'Registration failed. Please try again.');
        res.status(mapped.status).json({ message: mapped.message });
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password)
        return res.status(400).json({ message: 'Email and password are required' });

    try {
        const result = await db.query(
            `SELECT password_hash, ${USER_PUBLIC_SELECT}
       FROM users
       WHERE email = $1`,
            [normalizeEmail(email)]
        );
        const user = result.rows[0];
        if (!user) return res.status(401).json({ message: 'Invalid email or password' });

        if (user.deleted_at) {
            return res.status(403).json({ message: 'This account has been permanently deleted.' });
        }
        if (isDateDue(user.deletion_scheduled_for)) {
            await finalizeAccountDeletion(user.id);
            return res.status(403).json({
                message: 'This account has been permanently deleted after the 30-day recovery window.',
            });
        }

        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) return res.status(401).json({ message: 'Invalid email or password' });

        const { password_hash: _, ...safe } = user;
        res.json({
            token: signToken(safe),
            user: safe,
            onboarding: String(safe.role).toLowerCase() === 'seller' ? evaluateSellerQualification(safe) : null,
        });
    } catch (err) {
        console.error('[Login]', err.message);
        const mapped = mapDbError(err, 'Login failed. Please try again.');
        res.status(mapped.status).json({ message: mapped.message });
    }
});

// Bootstrap first Admin account (desktop setup only)
app.post('/api/admin/bootstrap-register', async (req, res) => {
    const { name, email, password, employeeId, department, bootstrapKey } = req.body ?? {};

    if (!ADMIN_BOOTSTRAP_KEY) {
        return res.status(503).json({
            message: 'Admin bootstrap is not configured. Set ADMIN_BOOTSTRAP_KEY in .env first.',
        });
    }
    if (String(bootstrapKey ?? '') !== String(ADMIN_BOOTSTRAP_KEY)) {
        return res.status(403).json({ message: 'Invalid bootstrap key' });
    }
    if (!name || !email || !password) {
        return res.status(400).json({ message: 'Name, company email, and password are required' });
    }
    if (String(password).length < 10) {
        return res.status(400).json({ message: 'Admin password must be at least 10 characters' });
    }
    if (!isAllowedAdminCompanyEmail(email)) {
        return res.status(400).json({
            message: ADMIN_COMPANY_EMAIL_DOMAIN
                ? `Admin registration requires a @${ADMIN_COMPANY_EMAIL_DOMAIN} company email.`
                : 'Admin registration requires an approved company email.',
        });
    }

    const normalizedEmail = normalizeEmail(email);
    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const existingAdminCountRes = await client.query(
            `SELECT COUNT(*)::int AS count
               FROM users
              WHERE role='admin'
                AND deleted_at IS NULL`
        );
        const existingAdminCount = parseInt(existingAdminCountRes.rows[0]?.count ?? 0, 10);
        if (existingAdminCount > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({
                message: 'An admin account already exists. Use an Admin Invite Code to register additional admins.',
            });
        }

        const existingUserRes = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
        if (existingUserRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(409).json({ message: 'An account with this email already exists' });
        }

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        const normalizedDepartment = normalizeAdminDepartment(department, 'TECHNOLOGY_AND_DEVELOPMENT');
        const result = await client.query(
            `INSERT INTO users (
              id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department, is_verified
           )
           VALUES ($1,$2,$3,$4,'admin','ACCESS_CONTROL_ADMIN',$5,$6,TRUE)
           RETURNING ${USER_PUBLIC_SELECT}`,
            [
                uuid(),
                String(name).trim(),
                normalizedEmail,
                passwordHash,
                sanitizeText(employeeId, 80),
                sanitizeText(normalizedDepartment, 120),
            ]
        );

        await client.query('COMMIT');
        const user = result.rows[0];
        return res.status(201).json({
            token: signToken(user),
            user,
            message: 'Bootstrap admin created successfully.',
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminBootstrapRegister]', formatError(err));
        const mapped = mapDbError(err, 'Failed to create bootstrap admin account.');
        return res.status(mapped.status).json({ message: mapped.message });
    } finally {
        client.release();
    }
});

// Register admin account using invite code (desktop app only)
app.post('/api/admin/register', async (req, res) => {
    const { name, email, password, inviteCode, employeeId, department, birthdate, age, sex, fullAddress } = req.body ?? {};
    if (!name || !email || !password || !inviteCode || !department || !birthdate || !age || !sex || !fullAddress) {
        return res.status(400).json({
            message: 'Name, company email, password, department, birthdate, age, sex, full address, and invite code are required',
        });
    }
    if (String(password).length < 10) {
        return res.status(400).json({ message: 'Admin password must be at least 10 characters' });
    }
    if (!isAllowedAdminCompanyEmail(email)) {
        return res.status(400).json({
            message: ADMIN_COMPANY_EMAIL_DOMAIN
                ? `Admin registration requires a @${ADMIN_COMPANY_EMAIL_DOMAIN} company email.`
                : 'Admin registration requires an approved company email.',
        });
    }

    const normalizedEmail = normalizeEmail(email);
    const inviteHash = hashInviteCode(inviteCode);
    const normalizedDepartment = normalizeAdminDepartment(department, '');
    if (!normalizedDepartment) {
        return res.status(400).json({ message: 'Please select a valid department' });
    }

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const existingUserRes = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
        if (existingUserRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(409).json({ message: 'An account with this email already exists' });
        }

        // Look for a matching admin_invite tied to the email first, otherwise try standalone admin_codes
        const inviteRes = await client.query(
            `SELECT id, email, admin_role, invite_department, assigned_employee_id
               FROM admin_invites
              WHERE email = $1
                AND invite_code_hash = $2
                AND used_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > NOW()
              ORDER BY created_at DESC
              LIMIT 1`,
            [normalizedEmail, inviteHash]
        );
        let invite = inviteRes.rows[0];
        let codeSource = 'admin_invites';
        if (!invite) {
            const codeRes = await client.query(
                `SELECT id, admin_role, code_department AS invite_department, assigned_employee_id
                   FROM admin_codes
                  WHERE access_code_hash = $1
                    AND used_at IS NULL
                    AND revoked_at IS NULL
                    AND expires_at > NOW()
                  ORDER BY created_at DESC
                  LIMIT 1`,
                [inviteHash]
            );
            invite = codeRes.rows[0];
            if (invite) codeSource = 'admin_codes';
        }

        if (!invite) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Invalid or expired access code' });
        }

        // If the code has an assigned employee ID, require it to match the supplied value.
        const inviteAssignedId = invite.assigned_employee_id ? String(invite.assigned_employee_id).trim() : null;
        if (inviteAssignedId) {
            if (!employeeId || String(employeeId).trim() !== inviteAssignedId) {
                await client.query('ROLLBACK');
                return res.status(400).json({ message: 'Employee ID does not match the one assigned to this access code. Use the employee ID provided by IT.' });
            }
        }
        // Basic server-side validation for employee ID format (6 digits) if provided
        if (employeeId && !/^[0-9]{6}$/.test(String(employeeId))) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Employee ID must be a 6-digit numeric code.' });
        }

        const inviteRole = normalizeAdminRole(invite.admin_role, 'AUDIT_VIEWER');
        const inviteDepartment = normalizeAdminDepartment(invite.invite_department, 'TECHNOLOGY_AND_DEVELOPMENT');
        // Ensure department matches the code's assigned department
        if (inviteDepartment !== normalizedDepartment) {
            await client.query('ROLLBACK');
            return res.status(400).json({
                message: `Access code is for ${inviteDepartment} department. Select the matching department.`,
            });
        }

        // Validate additional applicant qualifications
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthdate || ''))) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Birthdate must be in YYYY-MM-DD format.' });
        }
        const bd = new Date(String(birthdate));
        if (isNaN(bd.getTime())) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Invalid birthdate value.' });
        }
        const today = new Date();
        let computedAge = today.getFullYear() - bd.getFullYear();
        if (today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) computedAge--;
        const ageInt = parseInt(String(age), 10);
        if (isNaN(ageInt) || ageInt < 18 || ageInt !== computedAge) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Age must match birthdate and be at least 18 years old.' });
        }
        const normalizedSex = String(sex || '').trim().toLowerCase();
        if (!['male', 'female', 'other'].includes(normalizedSex)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Sex must be Male, Female, or Other.' });
        }
        if (!String(fullAddress || '').trim() || String(fullAddress).trim().length < 8) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'Full address is required.' });
        }

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
        const userId = uuid();
        const userRes = await client.query(
            `INSERT INTO users (
              id, name, email, password_hash, role, admin_role, admin_employee_id, admin_department, birthdate, age, sex, lives_in, is_verified
           )
           VALUES ($1,$2,$3,$4,'admin',$5,$6,$7,$8,$9,$10,$11,TRUE)
           RETURNING ${USER_PUBLIC_SELECT}`,
            [
                userId,
                String(name).trim(),
                normalizedEmail,
                passwordHash,
                inviteRole,
                sanitizeText(employeeId, 80),
                sanitizeText(inviteDepartment, 120),
                bd.toISOString().slice(0, 10),
                ageInt,
                sanitizeText(normalizedSex, 12),
                sanitizeText(fullAddress, 512),
            ]
        );

        // Mark the code as used in the appropriate table
        if (codeSource === 'admin_invites') {
            await client.query(
                `UPDATE admin_invites
                    SET used_at = NOW(),
                        used_by = $2
                  WHERE id = $1`,
                [invite.id, userId]
            );
        } else {
            await client.query(
                `UPDATE admin_codes
                    SET used_at = NOW(),
                        used_by = $2
                  WHERE id = $1`,
                [invite.id, userId]
            );
        }

        await client.query('COMMIT');
        const user = userRes.rows[0];
        return res.status(201).json({
            token: signToken(user),
            user,
            message: 'Admin account created from invite.',
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminRegister]', formatError(err));
        const mapped = mapDbError(err, 'Failed to register admin account.');
        return res.status(mapped.status).json({ message: mapped.message });
    } finally {
        client.release();
    }
});

// Forgot Password (emails reset link when provider is configured)
app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body;
    if (!email?.trim()) {
        return res.status(400).json({ message: 'Email is required' });
    }

    try {
        const normalizedEmail = normalizeEmail(email);
        const userRes = await db.query(
            'SELECT id, email FROM users WHERE email = $1',
            [normalizedEmail]
        );
        const user = userRes.rows[0];

        const response = {
            message: 'If an account exists, password reset instructions have been sent.',
        };
        const isDevelopment = (process.env.NODE_ENV ?? 'development') !== 'production';

        if (user) {
            const existingTokenHash = await redis.get(resetUserKey(user.id));
            if (existingTokenHash) {
                await Promise.all([
                    redis.del(resetTokenKey(existingTokenHash)),
                    redis.del(resetUserKey(user.id)),
                ]);
            }

            const resetToken = crypto.randomBytes(32).toString('hex');
            const tokenHash = hashResetToken(resetToken);
            const tokenPayload = JSON.stringify({
                userId: user.id,
                email: user.email,
                issuedAt: Date.now(),
            });

            await Promise.all([
                redis.setex(resetTokenKey(tokenHash), PASSWORD_RESET_TTL_SECONDS, tokenPayload),
                redis.setex(resetUserKey(user.id), PASSWORD_RESET_TTL_SECONDS, tokenHash),
            ]);

            const resetUrl = `${CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(resetToken)}`;
            let sentByEmail = false;

            try {
                const result = await sendPasswordResetEmail({
                    email: user.email,
                    resetUrl,
                    expiresSeconds: PASSWORD_RESET_TTL_SECONDS,
                });
                sentByEmail = result.provider !== 'console';
                if (sentByEmail) {
                    console.log(`[Auth] Password reset email sent to ${user.email} via ${result.provider}${result.messageId ? ` (messageId: ${result.messageId})` : ''}`);
                }
            } catch (emailErr) {
                const details = formatError(emailErr);
                console.error('[ForgotPasswordEmail]', details);
            }

            if (!sentByEmail) {
                console.log(`[Auth] Password reset requested for ${user.email}: ${resetUrl}`);
                if (isDevelopment) {
                    response.resetToken = resetToken;
                    response.resetUrl = resetUrl;
                    response.expiresInSeconds = PASSWORD_RESET_TTL_SECONDS;
                }
            }
        }

        return res.json(response);
    } catch (err) {
        console.error('[ForgotPassword]', err.message);
        return res.status(500).json({ message: 'Failed to process password reset request' });
    }
});

// Reset Password using one-time token
app.post('/api/auth/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
        return res.status(400).json({ message: 'Token and new password are required' });
    }
    if (newPassword.length < 8) {
        return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }

    try {
        const tokenHash = hashResetToken(token);
        const key = resetTokenKey(tokenHash);
        const alreadyUsed = await redis.exists(resetUsedKey(tokenHash));
        if (alreadyUsed) {
            return res.status(400).json({ message: 'This reset link has already been used. Please request a new one.' });
        }

        const payload = await redis.get(key);

        if (!payload) {
            return res.status(400).json({ message: 'Invalid or expired reset token. Please request a new reset link.' });
        }

        const data = JSON.parse(payload);
        const userId = data?.userId;
        if (!userId) {
            await redis.del(key);
            return res.status(400).json({ message: 'Invalid or expired reset token. Please request a new reset link.' });
        }

        const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
        const updateRes = await db.query(
            'UPDATE users SET password_hash=$1 WHERE id=$2 RETURNING id',
            [passwordHash, userId]
        );

        if (!updateRes.rows.length) {
            await redis.del(key);
            return res.status(404).json({ message: 'User not found' });
        }

        await Promise.all([
            redis.del(key),
            redis.del(resetUserKey(userId)),
            redis.setex(resetUsedKey(tokenHash), PASSWORD_RESET_USED_TTL_SECONDS, '1'),
        ]);

        return res.json({ success: true, message: 'Password has been reset successfully' });
    } catch (err) {
        console.error('[ResetPassword]', err.message);
        return res.status(500).json({ message: 'Failed to reset password' });
    }
});

// Me
app.get('/api/auth/me', auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT ${USER_PUBLIC_SELECT}
       FROM users
       WHERE id = $1`,
            [req.user.id]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'User not found' });
        const user = result.rows[0];
        res.json({
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user) : null,
        });
    } catch {
        res.status(500).json({ message: 'Server error' });
    }
});

// Logout (client-side but confirm on server)
app.post('/api/auth/logout', auth, (req, res) => res.json({ success: true }));

app.post('/api/auth/account-deletion/request', auth, async (req, res) => {
    const { currentPassword } = req.body;
    if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required to request account deletion.' });
    }

    try {
        const userRes = await db.query(
            `SELECT password_hash, ${USER_PUBLIC_SELECT}
               FROM users
              WHERE id = $1`,
            [req.user.id]
        );
        const user = userRes.rows[0];
        if (!user) return res.status(404).json({ message: 'User not found' });
        if (user.deleted_at) {
            return res.status(400).json({ message: 'This account is already permanently deleted.' });
        }

        if (isDateDue(user.deletion_scheduled_for)) {
            await finalizeAccountDeletion(req.user.id);
            return res.status(403).json({
                message: 'This account has been permanently deleted after the 30-day recovery window.',
            });
        }

        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            return res.status(401).json({ message: 'Current password is incorrect.' });
        }

        if (user.deletion_scheduled_for) {
            return res.json({
                success: true,
                message: 'Your account is already scheduled for deletion.',
                user,
                deletion: accountDeletionInfo(user),
            });
        }

        const scheduledFor = getDeletionScheduleDate().toISOString();
        const updateRes = await db.query(
            `UPDATE users
                SET deletion_requested_at = NOW(),
                    deletion_scheduled_for = $2,
                    updated_at = NOW()
              WHERE id = $1
              RETURNING ${USER_PUBLIC_SELECT}`,
            [req.user.id, scheduledFor]
        );
        const updatedUser = updateRes.rows[0];

        return res.json({
            success: true,
            message: `Account scheduled for permanent deletion. You can recover it within ${ACCOUNT_DELETION_GRACE_DAYS} days.`,
            user: updatedUser,
            deletion: accountDeletionInfo(updatedUser),
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to schedule account deletion');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.post('/api/auth/account-deletion/cancel', auth, async (req, res) => {
    try {
        const user = await getUserById(req.user.id);
        if (!user) return res.status(404).json({ message: 'User not found' });
        if (user.deleted_at) {
            return res.status(400).json({ message: 'This account is already permanently deleted.' });
        }
        if (!user.deletion_scheduled_for) {
            return res.status(400).json({ message: 'This account is not scheduled for deletion.' });
        }

        if (isDateDue(user.deletion_scheduled_for)) {
            await finalizeAccountDeletion(req.user.id);
            return res.status(403).json({
                message: 'This account has been permanently deleted after the 30-day recovery window.',
            });
        }

        const updateRes = await db.query(
            `UPDATE users
                SET deletion_requested_at = NULL,
                    deletion_scheduled_for = NULL,
                    updated_at = NOW()
              WHERE id = $1
              RETURNING ${USER_PUBLIC_SELECT}`,
            [req.user.id]
        );
        const updatedUser = updateRes.rows[0];

        return res.json({
            success: true,
            message: 'Account deletion canceled. Your account has been recovered.',
            user: updatedUser,
            deletion: accountDeletionInfo(updatedUser),
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to recover account');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.post('/api/auth/account-deletion/delete-now', auth, async (req, res) => {
    const { currentPassword } = req.body;
    if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required to delete account permanently now.' });
    }

    try {
        const userRes = await db.query(
            `SELECT password_hash, ${USER_PUBLIC_SELECT}
               FROM users
              WHERE id = $1`,
            [req.user.id]
        );
        const user = userRes.rows[0];
        if (!user) return res.status(404).json({ message: 'User not found' });
        if (user.deleted_at) {
            return res.status(400).json({ message: 'This account is already permanently deleted.' });
        }
        if (!user.deletion_scheduled_for) {
            return res.status(400).json({ message: 'Account deletion is not scheduled. Request deletion first.' });
        }

        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            return res.status(401).json({ message: 'Current password is incorrect.' });
        }

        await finalizeAccountDeletion(req.user.id);
        return res.json({
            success: true,
            message: 'Account permanently deleted.',
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to delete account permanently');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

// Update Profile
app.put('/api/auth/profile', auth, async (req, res) => {
    const {
        name, phone, birthdate, age, sex,
        maritalStatus, marital_status, livesIn, lives_in, preferredCurrency, preferred_currency,
    } = req.body;

    try {
        const existingRes = await db.query(
            'SELECT id, name, phone, birthdate::text AS birthdate, age, sex, marital_status, lives_in, preferred_currency FROM users WHERE id=$1',
            [req.user.id]
        );
        if (!existingRes.rows.length) return res.status(404).json({ message: 'User not found' });
        const existing = existingRes.rows[0];

        const nextName = name !== undefined ? String(name).trim() : existing.name;
        const nextPhone = phone !== undefined ? (String(phone).trim() || null) : existing.phone;
        const nextBirthdate = birthdate !== undefined ? (String(birthdate).trim() || null) : existing.birthdate;
        const nextSex = sex !== undefined ? (String(sex).trim() || null) : existing.sex;
        const nextMaritalStatusRaw = maritalStatus ?? marital_status;
        const nextMaritalStatus = nextMaritalStatusRaw !== undefined
            ? (String(nextMaritalStatusRaw).trim() || null)
            : existing.marital_status;
        const nextLivesInRaw = livesIn ?? lives_in;
        const nextLivesIn = nextLivesInRaw !== undefined
            ? (String(nextLivesInRaw).trim() || null)
            : existing.lives_in;
        const nextPreferredCurrencyRaw = preferredCurrency ?? preferred_currency;
        const nextPreferredCurrency = nextPreferredCurrencyRaw !== undefined
            ? (sanitizeText(nextPreferredCurrencyRaw, 12)?.toUpperCase() ?? null)
            : existing.preferred_currency;

        let nextAge = existing.age;
        if (age !== undefined) {
            if (age === '' || age === null) {
                nextAge = null;
            } else {
                const parsedAge = parseInt(age, 10);
                if (Number.isNaN(parsedAge) || parsedAge < 0 || parsedAge > 130) {
                    return res.status(400).json({ message: 'Age must be between 0 and 130' });
                }
                nextAge = parsedAge;
            }
        }

        if (!nextName) {
            return res.status(400).json({ message: 'Full name is required' });
        }

        if (nextBirthdate) {
            const dateCheck = /^\d{4}-\d{2}-\d{2}$/.test(nextBirthdate);
            if (!dateCheck) return res.status(400).json({ message: 'Birthdate must be in YYYY-MM-DD format' });
        }

        const result = await db.query(
            `UPDATE users
       SET name=$1, phone=$2, birthdate=$3, age=$4, sex=$5, marital_status=$6, lives_in=$7, preferred_currency=$8
       WHERE id=$9
       RETURNING ${USER_PUBLIC_SELECT}`,
            [nextName, nextPhone, nextBirthdate, nextAge, nextSex, nextMaritalStatus, nextLivesIn, nextPreferredCurrency, req.user.id]
        );
        const user = result.rows[0];
        res.json({
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user) : null,
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Update failed');
        res.status(mapped.status).json({ message: mapped.message });
    }
});

app.post('/api/auth/profile-photo', auth, (req, res) => {
    profileAvatarUpload.single('file')(req, res, async (err) => {
        if (err) {
            return res.status(400).json({ message: mapAvatarUploadError(err) });
        }
        const file = req.file;
        if (!file) {
            return res.status(400).json({ message: 'Profile picture file is required.' });
        }

        try {
            const key = `avatars/${req.user.id}/${Date.now()}-${uuid()}`;
            const uploadedUrl = await uploadFile(file.buffer, file.mimetype, key);
            const safeAvatarUrl = sanitizeAvatarUrl(uploadedUrl);
            if (!safeAvatarUrl) {
                return res.status(500).json({ message: 'Profile picture URL is invalid after upload.' });
            }

            const result = await db.query(
                `UPDATE users
                    SET avatar_url = $1,
                        updated_at = NOW()
                  WHERE id = $2
                  RETURNING ${USER_PUBLIC_SELECT}`,
                [safeAvatarUrl, req.user.id]
            );
            const user = result.rows[0];
            if (!user) return res.status(404).json({ message: 'User not found' });
            return res.json({
                user,
                onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user) : null,
            });
        } catch (uploadErr) {
            console.error('[ProfilePhotoUpload]', formatError(uploadErr));
            return res.status(500).json({ message: 'Failed to upload profile picture.' });
        }
    });
});

app.delete('/api/auth/profile-photo', auth, async (req, res) => {
    try {
        const result = await db.query(
            `UPDATE users
                SET avatar_url = NULL,
                    updated_at = NOW()
              WHERE id = $1
              RETURNING ${USER_PUBLIC_SELECT}`,
            [req.user.id]
        );
        const user = result.rows[0];
        if (!user) return res.status(404).json({ message: 'User not found' });
        return res.json({
            user,
            onboarding: String(user.role).toLowerCase() === 'seller' ? evaluateSellerQualification(user) : null,
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to remove profile picture');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.get('/api/auth/seller-onboarding', auth, async (req, res) => {
    try {
        const user = await getUserById(req.user.id);
        if (!user) return res.status(404).json({ message: 'User not found' });
        const onboarding = evaluateSellerQualification(user);
        return res.json({ user, onboarding });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to load seller onboarding');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.put('/api/auth/seller-onboarding', auth, async (req, res) => {
    const {
        accountType,
        businessType,
        storeName,
        businessAddress,
        businessCity,
        businessCountry,
        governmentIdNumber,
        businessRegistrationNumber,
        taxIdentificationNumber,
        payoutMethod,
        payoutAccount,
        preferredCurrency,
    } = req.body;

    try {
        const existing = await getUserById(req.user.id);
        if (!existing) return res.status(404).json({ message: 'User not found' });

        const desiredAccountType = normalizeAccountType(
            accountType
            ?? (existing.role === 'seller' ? 'business_seller' : 'buyer')
        );

        let nextRole = existing.role;
        let nextSellerType = existing.seller_type;

        if (desiredAccountType === 'buyer') {
            return res.status(400).json({ message: 'Seller onboarding requires seller account type' });
        }

        if (existing.role === 'buyer') {
            nextRole = 'seller';
            nextSellerType = 'business';
        } else if (existing.role === 'seller') {
            nextSellerType = 'business';
        } else if (existing.role !== 'admin') {
            return res.status(400).json({ message: 'Unsupported account role for onboarding' });
        }

        const payload = {
            role: nextRole,
            seller_type: nextSellerType,
            business_type: businessType !== undefined ? sanitizeText(businessType, 80) : existing.business_type,
            store_name: storeName !== undefined ? sanitizeText(storeName, 120) : existing.store_name,
            business_address: businessAddress !== undefined ? sanitizeText(businessAddress, 240) : existing.business_address,
            business_city: businessCity !== undefined ? sanitizeText(businessCity, 120) : existing.business_city,
            business_country: businessCountry !== undefined ? sanitizeText(businessCountry, 120) : existing.business_country,
            government_id_number: governmentIdNumber !== undefined ? sanitizeText(governmentIdNumber, 120) : existing.government_id_number,
            business_registration_number: businessRegistrationNumber !== undefined ? sanitizeText(businessRegistrationNumber, 120) : existing.business_registration_number,
            tax_identification_number: taxIdentificationNumber !== undefined ? sanitizeText(taxIdentificationNumber, 120) : existing.tax_identification_number,
            payout_method: payoutMethod !== undefined ? sanitizeText(payoutMethod, 80) : existing.payout_method,
            payout_account: payoutAccount !== undefined ? sanitizeText(payoutAccount, 160) : existing.payout_account,
            preferred_currency: preferredCurrency !== undefined
                ? (sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null)
                : existing.preferred_currency,
        };

        const onboarding = evaluateSellerQualification(payload);
        const result = await db.query(
            `UPDATE users
          SET role=$1,
              seller_type=$2,
              seller_onboarding_step=$3,
              seller_onboarding_completed=$4,
              seller_can_sell=$5,
              business_type=$6,
              store_name=$7,
              business_address=$8,
              business_city=$9,
              business_country=$10,
              government_id_number=$11,
              business_registration_number=$12,
              tax_identification_number=$13,
              payout_method=$14,
              payout_account=$15,
              preferred_currency=$16
        WHERE id=$17
        RETURNING ${USER_PUBLIC_SELECT}`,
            [
                payload.role,
                payload.seller_type,
                onboarding.step,
                onboarding.completed,
                onboarding.canSell,
                payload.business_type,
                payload.store_name,
                payload.business_address,
                payload.business_city,
                payload.business_country,
                payload.government_id_number,
                payload.business_registration_number,
                payload.tax_identification_number,
                payload.payout_method,
                payload.payout_account,
                payload.preferred_currency,
                req.user.id,
            ]
        );

        const user = result.rows[0];
        return res.json({
            token: signToken(user),
            user,
            onboarding: evaluateSellerQualification(user),
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to update seller onboarding');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

// Change Password
app.put('/api/auth/password', auth, async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    try {
        const result = await db.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
        const user = result.rows[0];
        if (!user) return res.status(404).json({ message: 'User not found' });
        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) return res.status(401).json({ message: 'Current password is incorrect' });
        const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
        await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [hash, req.user.id]);
        res.json({ success: true });
    } catch { res.status(500).json({ message: 'Password change failed' }); }
});

const ADMIN_ORDER_STATUSES = new Set([
    'PENDING',
    'PAYMENT_HELD',
    'CONFIRMED',
    'PROCESSING',
    'SHIPPED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'HANDOVER_VERIFIED',
    'COMPLETED',
    'DISPUTED',
    'CANCELLED',
    'REFUNDED',
]);

const FINANCE_ORDER_STATUSES = new Set(['PAYMENT_HELD', 'COMPLETED', 'REFUNDED', 'CANCELLED']);

const ADMIN_DISPUTE_STATUSES = new Set(['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED']);

app.get('/api/admin/overview', auth, requireRoles('admin'), async (req, res) => {
    try {
        const [countsRes, recentOrdersRes, recentDisputesRes] = await Promise.all([
            db.query(
                `SELECT
            (SELECT COUNT(*)::int FROM users WHERE role='buyer' AND deleted_at IS NULL) AS buyers,
            (SELECT COUNT(*)::int FROM users WHERE role='seller' AND seller_type='business' AND deleted_at IS NULL) AS business_sellers,
            (SELECT COUNT(*)::int FROM users WHERE role='admin' AND deleted_at IS NULL) AS admins,
            (SELECT COUNT(*)::int FROM orders) AS total_orders,
            (SELECT COUNT(*)::int FROM orders WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DISPUTED')) AS active_orders,
            (SELECT COUNT(*)::int FROM disputes WHERE status IN ('OPEN','IN_REVIEW')) AS open_disputes,
            (SELECT COUNT(*)::int FROM users WHERE deletion_scheduled_for IS NOT NULL AND deleted_at IS NULL) AS pending_account_deletions`
            ),
            db.query(
                `SELECT
            o.id,
            o.status,
            o.total,
            o.created_at,
            b.name AS buyer_name,
            COUNT(oi.id)::int AS item_count,
            COUNT(DISTINCT oi.seller_id)::int AS seller_count
         FROM orders o
         JOIN users b ON b.id = o.buyer_id
         JOIN order_items oi ON oi.order_id = o.id
         GROUP BY o.id, b.name
         ORDER BY o.created_at DESC
         LIMIT 10`
            ),
            db.query(
                `SELECT
            d.id,
            d.order_id,
            d.status,
            d.created_at,
            b.name AS buyer_name
         FROM disputes d
         JOIN users b ON b.id = d.buyer_id
         ORDER BY d.created_at DESC
         LIMIT 10`
            ),
        ]);

        const counts = countsRes.rows[0] ?? {};
        return res.json({
            metrics: {
                buyers: parseInt(counts.buyers ?? 0, 10),
                businessSellers: parseInt(counts.business_sellers ?? 0, 10),
                admins: parseInt(counts.admins ?? 0, 10),
                totalOrders: parseInt(counts.total_orders ?? 0, 10),
                activeOrders: parseInt(counts.active_orders ?? 0, 10),
                openDisputes: parseInt(counts.open_disputes ?? 0, 10),
                pendingAccountDeletions: parseInt(counts.pending_account_deletions ?? 0, 10),
            },
            recentOrders: recentOrdersRes.rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                buyerName: row.buyer_name,
                itemCount: parseInt(row.item_count ?? 0, 10),
                sellerCount: parseInt(row.seller_count ?? 0, 10),
                createdAt: row.created_at,
            })),
            recentDisputes: recentDisputesRes.rows.map((row) => ({
                id: row.id,
                orderId: row.order_id,
                status: row.status,
                buyerName: row.buyer_name,
                createdAt: row.created_at,
            })),
        });
    } catch (err) {
        console.error('[AdminOverview]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin overview' });
    }
});

app.get('/api/admin/payments-finance/summary', auth, requireRoles('admin'), async (req, res) => {
    try {
        const [metricsRes, escrowRes, payoutRes, riskRes, reportingRes] = await Promise.all([
            db.query(
                `SELECT
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status = 'PAYMENT_HELD') AS escrow_held_orders,
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status = 'COMPLETED') AS completed_orders,
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status = 'REFUNDED') AS refunded_orders,
            (SELECT COALESCE(SUM(total), 0)::numeric(14,2)
               FROM orders
              WHERE status = 'DISPUTED') AS disputed_funds,
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','DISPUTED','COMPLETED')
                AND COALESCE(payment_method, '') <> 'COD'
                AND COALESCE(payment_intent_id, '') = '') AS payment_exceptions,
            (SELECT COUNT(*)::int
               FROM (
                 SELECT oi.seller_id
                   FROM orders o
                   JOIN order_items oi ON oi.order_id = o.id
                   JOIN users s ON s.id = oi.seller_id
                  WHERE o.status = 'COMPLETED'
                  GROUP BY oi.seller_id, s.payout_method, s.payout_account, s.tax_identification_number
                 HAVING COALESCE(SUM(oi.quantity * oi.price), 0) > 0
                    AND COALESCE(s.payout_method, '') <> ''
                    AND COALESCE(s.payout_account, '') <> ''
                    AND COALESCE(s.tax_identification_number, '') <> ''
               ) payout_ready) AS payout_ready_sellers,
            (SELECT COALESCE(SUM(total), 0)::numeric(14,2)
               FROM orders
              WHERE status IN ('PAYMENT_HELD','COMPLETED','REFUNDED','DISPUTED')) AS finance_volume`
            ),
            db.query(
                `SELECT
            o.id,
            o.status,
            o.subtotal,
            o.shipping,
            o.escrow_fee,
            o.total,
            o.payment_method,
            o.payment_intent_id,
            o.created_at,
            o.updated_at,
            b.name AS buyer_name,
            b.email AS buyer_email,
            COUNT(oi.id)::int AS item_count,
            COUNT(DISTINCT oi.seller_id)::int AS seller_count,
            COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
           FROM orders o
           JOIN users b ON b.id = o.buyer_id
           LEFT JOIN order_items oi ON oi.order_id = o.id
           LEFT JOIN users s ON s.id = oi.seller_id
          WHERE o.status IN ('PAYMENT_HELD','DISPUTED','REFUNDED','COMPLETED')
          GROUP BY o.id, b.name, b.email
          ORDER BY o.updated_at DESC, o.created_at DESC
          LIMIT 40`
            ),
            db.query(
                `SELECT
            s.id AS seller_id,
            s.name AS seller_name,
            s.email AS seller_email,
            s.payout_method,
            s.payout_account,
            s.tax_identification_number,
            COUNT(DISTINCT o.id)::int AS completed_orders,
            COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_net_amount
           FROM orders o
           JOIN order_items oi ON oi.order_id = o.id
           JOIN users s ON s.id = oi.seller_id
          WHERE o.status = 'COMPLETED'
          GROUP BY s.id, s.name, s.email, s.payout_method, s.payout_account, s.tax_identification_number
          HAVING COALESCE(SUM(oi.quantity * oi.price), 0) > 0
          ORDER BY seller_net_amount DESC
          LIMIT 40`
            ),
            db.query(
                `SELECT
            o.id,
            o.status,
            o.total,
            o.payment_method,
            o.payment_intent_id,
            o.updated_at,
            b.name AS buyer_name
           FROM orders o
           JOIN users b ON b.id = o.buyer_id
          WHERE o.status IN ('DISPUTED','REFUNDED','CANCELLED')
             OR o.total >= 50000
             OR (
               o.status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','COMPLETED')
               AND COALESCE(o.payment_method, '') <> 'COD'
               AND COALESCE(o.payment_intent_id, '') = ''
             )
          ORDER BY o.updated_at DESC, o.created_at DESC
          LIMIT 40`
            ),
            db.query(
                `SELECT
            COALESCE(SUM(subtotal), 0)::numeric(14,2) AS subtotal,
            COALESCE(SUM(escrow_fee), 0)::numeric(14,2) AS escrow_fees,
            COALESCE(SUM(shipping), 0)::numeric(14,2) AS shipping,
            COALESCE(SUM(total), 0)::numeric(14,2) AS total_volume,
            COALESCE(SUM(CASE WHEN status = 'PAYMENT_HELD' THEN total ELSE 0 END), 0)::numeric(14,2) AS pending_release,
            COALESCE(SUM(CASE WHEN status = 'REFUNDED' THEN total ELSE 0 END), 0)::numeric(14,2) AS refunded_volume,
            COALESCE(SUM(CASE WHEN status = 'DISPUTED' THEN total ELSE 0 END), 0)::numeric(14,2) AS disputed_volume
           FROM orders
          WHERE status IN ('PAYMENT_HELD','COMPLETED','REFUNDED','DISPUTED')`
            ),
        ]);

        const metrics = metricsRes.rows[0] ?? {};
        const reporting = reportingRes.rows[0] ?? {};
        const riskType = (row) => {
            if (row.status === 'DISPUTED') return 'Disputed funds';
            if (row.status === 'REFUNDED') return 'Refund review';
            if (row.status === 'CANCELLED') return 'Cancelled order';
            if (row.payment_method !== 'COD' && !row.payment_intent_id) return 'Missing payment intent';
            if (parseFloat(row.total ?? 0) >= 50000) return 'High value order';
            return 'Finance review';
        };

        return res.json({
            metrics: {
                escrowHeldOrders: parseInt(metrics.escrow_held_orders ?? 0, 10),
                completedOrders: parseInt(metrics.completed_orders ?? 0, 10),
                refundedOrders: parseInt(metrics.refunded_orders ?? 0, 10),
                disputedFunds: parseFloat(metrics.disputed_funds ?? 0),
                paymentExceptions: parseInt(metrics.payment_exceptions ?? 0, 10),
                payoutReadySellers: parseInt(metrics.payout_ready_sellers ?? 0, 10),
                financeVolume: parseFloat(metrics.finance_volume ?? 0),
            },
            escrowOrders: escrowRes.rows.map((row) => ({
                id: row.id,
                status: row.status,
                subtotal: parseFloat(row.subtotal ?? 0),
                shipping: parseFloat(row.shipping ?? 0),
                escrowFee: parseFloat(row.escrow_fee ?? 0),
                total: parseFloat(row.total ?? 0),
                paymentMethod: row.payment_method,
                paymentIntentId: row.payment_intent_id,
                buyerName: row.buyer_name,
                buyerEmail: row.buyer_email,
                sellerNames: row.seller_names,
                itemCount: parseInt(row.item_count ?? 0, 10),
                sellerCount: parseInt(row.seller_count ?? 0, 10),
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            })),
            payoutReadiness: payoutRes.rows.map((row) => {
                const hasPayoutAccount = Boolean(row.payout_account);
                const hasPayoutMethod = Boolean(row.payout_method);
                const hasTaxId = Boolean(row.tax_identification_number);
                return {
                    sellerId: row.seller_id,
                    sellerName: row.seller_name,
                    sellerEmail: row.seller_email,
                    completedOrders: parseInt(row.completed_orders ?? 0, 10),
                    sellerNetAmount: parseFloat(row.seller_net_amount ?? 0),
                    payoutMethod: row.payout_method,
                    hasPayoutAccount,
                    hasTaxId,
                    readiness: hasPayoutAccount && hasPayoutMethod && hasTaxId ? 'Ready for payout' : 'Missing payout/tax info',
                };
            }),
            riskSignals: riskRes.rows.map((row) => ({
                type: riskType(row),
                orderId: row.id,
                status: row.status,
                amount: parseFloat(row.total ?? 0),
                paymentMethod: row.payment_method,
                paymentIntentId: row.payment_intent_id,
                buyerName: row.buyer_name,
                updatedAt: row.updated_at,
            })),
            reporting: {
                subtotal: parseFloat(reporting.subtotal ?? 0),
                escrowFees: parseFloat(reporting.escrow_fees ?? 0),
                shipping: parseFloat(reporting.shipping ?? 0),
                totalVolume: parseFloat(reporting.total_volume ?? 0),
                pendingRelease: parseFloat(reporting.pending_release ?? 0),
                refundedVolume: parseFloat(reporting.refunded_volume ?? 0),
                disputedVolume: parseFloat(reporting.disputed_volume ?? 0),
            },
        });
    } catch (err) {
        console.error('[AdminPaymentsFinanceSummary]', formatError(err));
        return res.status(500).json({ message: 'Failed to load payments finance summary' });
    }
});

app.get('/api/admin/buyer-support/summary', auth, requireRoles('admin'), async (req, res) => {
    try {
        const [metricsRes, inquiriesRes, returnsRes, feedbackRes] = await Promise.all([
            db.query(
                `SELECT
            (SELECT COUNT(*)::int
               FROM disputes
              WHERE status IN ('OPEN','IN_REVIEW'))
            +
            (SELECT COUNT(*)::int
               FROM feedback_entries
              WHERE role = 'buyer'
                AND status = 'open'
                AND (
                  LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%question%'
                  OR LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%inquiry%'
                  OR LOWER(CONCAT(COALESCE(category, ''), ' ', title, ' ', message)) LIKE '%support%'
                )) AS open_inquiries,
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status IN ('DISPUTED','CANCELLED','REFUNDED')) AS return_refund_cases,
            (SELECT COUNT(*)::int
               FROM orders
              WHERE status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DISPUTED')) AS active_buyer_orders,
            ((SELECT COUNT(*)::int
                FROM disputes
               WHERE status IN ('OPEN','IN_REVIEW'))
             +
             (SELECT COUNT(*)::int
                FROM feedback_entries
               WHERE role = 'buyer'
                 AND status = 'open'
                 AND LOWER(COALESCE(category, title, '')) LIKE '%complaint%')) AS open_complaints,
            (SELECT COUNT(*)::int
               FROM feedback_entries
              WHERE role = 'buyer'
                AND status = 'open') AS open_buyer_feedback,
            (SELECT COUNT(*)::int
               FROM disputes
              WHERE status = 'RESOLVED'
                AND updated_at >= NOW() - INTERVAL '30 days') AS resolved_30_days,
            (SELECT COUNT(*)::int
               FROM users
              WHERE role = 'buyer'
                AND deleted_at IS NULL) AS active_buyers`
            ),
            db.query(
                `SELECT
            d.id,
            d.order_id,
            d.status,
            d.description,
            d.created_at,
            d.updated_at,
            b.name AS buyer_name,
            b.email AS buyer_email,
            COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
           FROM disputes d
           JOIN users b ON b.id = d.buyer_id
           LEFT JOIN order_items oi ON oi.order_id = d.order_id
           LEFT JOIN users s ON s.id = oi.seller_id
          WHERE d.status IN ('OPEN','IN_REVIEW')
          GROUP BY d.id, b.name, b.email
          ORDER BY d.created_at DESC
          LIMIT 25`
            ),
            db.query(
                `SELECT
            o.id,
            o.status,
            o.total,
            o.created_at,
            o.updated_at,
            b.name AS buyer_name,
            b.email AS buyer_email,
            COUNT(oi.id)::int AS item_count,
            COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
           FROM orders o
           JOIN users b ON b.id = o.buyer_id
           LEFT JOIN order_items oi ON oi.order_id = o.id
           LEFT JOIN users s ON s.id = oi.seller_id
          WHERE o.status IN ('DISPUTED','CANCELLED','REFUNDED','DELIVERED')
          GROUP BY o.id, b.name, b.email
          ORDER BY o.updated_at DESC, o.created_at DESC
          LIMIT 25`
            ),
            db.query(
                `SELECT
            f.id,
            f.title,
            f.category,
            f.message,
            f.status,
            f.created_at,
            f.updated_at,
            u.name AS buyer_name,
            u.email AS buyer_email
           FROM feedback_entries f
           JOIN users u ON u.id = f.user_id
          WHERE f.role = 'buyer'
          ORDER BY f.created_at DESC
          LIMIT 25`
            ),
        ]);

        const metrics = metricsRes.rows[0] ?? {};
        const inquiries = inquiriesRes.rows.map((row) => ({
            id: row.id,
            orderId: row.order_id,
            status: row.status,
            description: row.description,
            buyerName: row.buyer_name,
            buyerEmail: row.buyer_email,
            sellerNames: row.seller_names,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        }));
        const returns = returnsRes.rows.map((row) => ({
            id: row.id,
            status: row.status,
            total: parseFloat(row.total ?? 0),
            buyerName: row.buyer_name,
            buyerEmail: row.buyer_email,
            sellerNames: row.seller_names,
            itemCount: parseInt(row.item_count ?? 0, 10),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        }));
        const feedback = feedbackRes.rows.map((row) => ({
            id: row.id,
            title: row.title,
            category: row.category,
            message: row.message,
            status: row.status,
            buyerName: row.buyer_name,
            buyerEmail: row.buyer_email,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        }));
        const feedbackCaseType = (row) => {
            const signal = `${row.category || ''} ${row.title || ''} ${row.message || ''}`.toLowerCase();
            if (signal.includes('complaint') || signal.includes('wrong') || signal.includes('late') || signal.includes('refund')) {
                return 'Complaint';
            }
            if (signal.includes('question') || signal.includes('inquiry') || signal.includes('support')) {
                return 'Inquiry';
            }
            return 'Feedback';
        };
        const cases = [
            ...inquiries.map((row) => ({
                caseKey: `dispute:${row.id}`,
                caseType: 'Complaint',
                id: row.id,
                disputeId: row.id,
                orderId: row.orderId,
                buyerName: row.buyerName,
                buyerEmail: row.buyerEmail,
                sellerNames: row.sellerNames,
                issueType: 'Buyer dispute',
                status: row.status,
                description: row.description,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                escalationTarget: row.sellerNames ? 'Seller Management' : 'Legal & Compliance',
            })),
            ...returns.map((row) => ({
                caseKey: `order:${row.id}`,
                caseType: 'Return/Refund',
                id: row.id,
                orderId: row.id,
                buyerName: row.buyerName,
                buyerEmail: row.buyerEmail,
                sellerNames: row.sellerNames,
                issueType: row.status === 'DELIVERED' ? 'Return window watch' : 'Return/refund review',
                status: row.status,
                orderStatus: row.status,
                description: `${row.itemCount} item(s), PHP ${row.total.toFixed(2)}`,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                escalationTarget: row.status === 'REFUNDED' ? 'Payments & Finance' : 'Seller Management',
            })),
            ...feedback.map((row) => ({
                caseKey: `feedback:${row.id}`,
                caseType: feedbackCaseType(row),
                id: row.id,
                feedbackId: row.id,
                buyerName: row.buyerName,
                buyerEmail: row.buyerEmail,
                issueType: row.category || 'Feedback',
                status: row.status,
                description: row.title || row.message,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                escalationTarget: 'Product & Category',
            })),
        ];

        return res.json({
            metrics: {
                openInquiries: parseInt(metrics.open_inquiries ?? 0, 10),
                returnRefundCases: parseInt(metrics.return_refund_cases ?? 0, 10),
                activeBuyerOrders: parseInt(metrics.active_buyer_orders ?? 0, 10),
                openComplaints: parseInt(metrics.open_complaints ?? 0, 10),
                openBuyerFeedback: parseInt(metrics.open_buyer_feedback ?? 0, 10),
                resolved30Days: parseInt(metrics.resolved_30_days ?? 0, 10),
                activeBuyers: parseInt(metrics.active_buyers ?? 0, 10),
            },
            cases,
            inquiries,
            returns,
            feedback,
        });
    } catch (err) {
        console.error('[AdminBuyerSupportSummary]', formatError(err));
        return res.status(500).json({ message: 'Failed to load buyer support summary' });
    }
});

app.get('/api/admin/product-category/summary', auth, requireRoles('admin'), async (req, res) => {
    try {
        const [metricsRes, categoriesRes, recentRes] = await Promise.all([
            db.query(
                `SELECT
            (SELECT COUNT(*)::int
               FROM products
              WHERE is_active = TRUE
                AND archived_at IS NULL
                AND purged_at IS NULL) AS active_products,
            (SELECT COUNT(*)::int
               FROM products
              WHERE purged_at IS NULL
                AND archived_at IS NULL
                AND (
                  description IS NULL OR trim(description) = ''
                  OR category IS NULL OR trim(category) = ''
                  OR COALESCE(cardinality(images), 0) = 0
                )) AS incomplete_products,
            (SELECT COUNT(*)::int
               FROM products
              WHERE is_active = TRUE
                AND archived_at IS NULL
                AND purged_at IS NULL
                AND stock > 0
                AND stock <= 5) AS low_stock_products,
            (SELECT COUNT(*)::int
               FROM products
              WHERE purged_at IS NULL
                AND (
                  is_active = FALSE
                  OR archived_at IS NOT NULL
                )) AS hidden_or_archived_products,
            (SELECT COUNT(*)::int
               FROM products
              WHERE created_at >= NOW() - INTERVAL '7 days'
                AND purged_at IS NULL) AS recently_created_products,
            (SELECT COUNT(*)::int
               FROM products
              WHERE purged_at IS NULL) AS total_products`
            ),
            db.query(
                `SELECT
            COALESCE(NULLIF(trim(category), ''), 'Uncategorized') AS category,
            COUNT(*)::int AS count
           FROM products
          WHERE purged_at IS NULL
            AND archived_at IS NULL
          GROUP BY COALESCE(NULLIF(trim(category), ''), 'Uncategorized')
          ORDER BY count DESC, category ASC
          LIMIT 12`
            ),
            db.query(
                `SELECT
            p.id,
            p.name,
            p.category,
            p.stock,
            p.is_active,
            p.created_at,
            CASE
              WHEN u.seller_can_sell = TRUE
               AND u.seller_type = 'business'
               AND u.store_name IS NOT NULL
               AND trim(u.store_name) != ''
              THEN u.store_name
              ELSE u.name
            END AS seller_name
           FROM products p
           JOIN users u ON u.id = p.seller_id
          WHERE p.purged_at IS NULL
          ORDER BY p.created_at DESC
          LIMIT 10`
            ),
        ]);

        const metrics = metricsRes.rows[0] ?? {};
        return res.json({
            metrics: {
                activeProducts: parseInt(metrics.active_products ?? 0, 10),
                incompleteProducts: parseInt(metrics.incomplete_products ?? 0, 10),
                lowStockProducts: parseInt(metrics.low_stock_products ?? 0, 10),
                hiddenOrArchivedProducts: parseInt(metrics.hidden_or_archived_products ?? 0, 10),
                recentlyCreatedProducts: parseInt(metrics.recently_created_products ?? 0, 10),
                totalProducts: parseInt(metrics.total_products ?? 0, 10),
            },
            categories: categoriesRes.rows.map((row) => ({
                category: row.category,
                count: parseInt(row.count ?? 0, 10),
            })),
            recentProducts: recentRes.rows.map((row) => ({
                id: row.id,
                name: row.name,
                category: row.category,
                stock: parseInt(row.stock ?? 0, 10),
                isActive: Boolean(row.is_active),
                sellerName: row.seller_name,
                createdAt: row.created_at,
            })),
        });
    } catch (err) {
        console.error('[AdminProductCategorySummary]', formatError(err));
        return res.status(500).json({ message: 'Failed to load product category summary' });
    }
});

app.get('/api/admin/product-category/products', auth, requireRoles('admin'), async (req, res) => {
    const status = String(req.query?.status ?? 'active').trim().toLowerCase();
    const category = String(req.query?.category ?? '').trim();
    const q = String(req.query?.q ?? '').trim();
    const requestedLimit = toInteger(req.query?.limit, 150);
    const limit = Math.min(Math.max(requestedLimit, 1), 250);
    const where = ['p.purged_at IS NULL'];
    const params = [];
    let idx = 1;

    if (status === 'active') {
        where.push('p.is_active = TRUE');
        where.push('p.archived_at IS NULL');
    } else if (status === 'hidden' || status === 'inactive') {
        where.push('(p.is_active = FALSE OR p.archived_at IS NOT NULL)');
    } else if (status === 'archived') {
        where.push('p.archived_at IS NOT NULL');
    }

    if (category && category.toUpperCase() !== 'ALL') {
        where.push(`p.category = $${idx}`);
        params.push(category);
        idx += 1;
    }

    if (q) {
        where.push(`(p.name ILIKE $${idx} OR p.description ILIKE $${idx} OR u.name ILIKE $${idx} OR u.email ILIKE $${idx})`);
        params.push(`%${q}%`);
        idx += 1;
    }

    try {
        const result = await db.query(
            `SELECT
          p.id,
          p.name,
          p.description,
          p.category,
          p.condition,
          p.condition_note,
          p.price,
          p.seller_price,
          p.seller_currency,
          p.stock,
          p.images,
          p.is_active,
          p.archived_at,
          p.created_at,
          CASE
            WHEN u.seller_can_sell = TRUE
             AND u.seller_type = 'business'
             AND u.store_name IS NOT NULL
             AND trim(u.store_name) != ''
            THEN u.store_name
            ELSE u.name
          END AS seller_name,
          u.email AS seller_email
       FROM products p
       JOIN users u ON u.id = p.seller_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.updated_at DESC, p.created_at DESC
      LIMIT $${idx}`,
            [...params, limit]
        );

        return res.json({
            products: result.rows.map((row) => ({
                id: row.id,
                name: row.name,
                description: row.description,
                sellerName: row.seller_name,
                sellerEmail: row.seller_email,
                price: parseFloat(row.seller_price ?? row.price ?? 0),
                currency: row.seller_currency ?? 'PHP',
                stock: parseInt(row.stock ?? 0, 10),
                category: row.category,
                condition: row.condition ?? 'NEW',
                conditionNote: row.condition_note ?? null,
                imageCount: Array.isArray(row.images) ? row.images.length : 0,
                isActive: Boolean(row.is_active) && !row.archived_at,
                isArchived: Boolean(row.archived_at),
                createdAt: row.created_at,
            })),
        });
    } catch (err) {
        console.error('[AdminProductCategoryProducts]', formatError(err));
        return res.status(500).json({ message: 'Failed to load product review queue' });
    }
});

app.patch('/api/admin/product-category/products/:id/review', auth, requireRoles('admin'), async (req, res) => {
    const isActive = toBoolean(req.body?.isActive, true);

    try {
        const result = await db.query(
            `UPDATE products
          SET is_active = $1,
              updated_at = NOW()
        WHERE id = $2
          AND purged_at IS NULL
        RETURNING *`,
            [isActive, req.params.id]
        );

        if (!result.rows.length) {
            return res.status(404).json({ message: 'Product not found' });
        }

        return res.json({
            product: normalizeSellerProduct(result.rows[0]),
            review: {
                isActive,
                note: sanitizeText(req.body?.reviewNote, 500),
                flags: Array.isArray(req.body?.flags) ? req.body.flags.map(String) : [],
            },
        });
    } catch (err) {
        console.error('[AdminProductCategoryProductReview]', formatError(err));
        return res.status(500).json({ message: 'Failed to update product review status' });
    }
});

// ── PRODUCTS ──────────────────────────────────────────────
app.get('/api/admin/orders', auth, requireRoles('admin'), async (req, res) => {
    const status = String(req.query?.status ?? '').trim().toUpperCase();
    const q = String(req.query?.q ?? '').trim();
    const requestedLimit = toInteger(req.query?.limit, 100);
    const limit = Math.min(Math.max(requestedLimit, 1), 200);
    const where = [];
    const params = [];
    let idx = 1;

    if (status) {
        where.push(`o.status = $${idx}`);
        params.push(status);
        idx += 1;
    }
    if (q) {
        where.push(`(o.id::text ILIKE $${idx} OR b.name ILIKE $${idx} OR b.email ILIKE $${idx})`);
        params.push(`%${q}%`);
        idx += 1;
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    try {
        const result = await db.query(
            `SELECT
          o.id,
          o.status,
          o.total,
          o.created_at,
          o.updated_at,
          o.courier_partner,
          o.courier_tracking_id,
          o.courier_label_url,
          o.pickup_requested_at,
          o.estimated_delivery_date,
          b.id AS buyer_id,
          b.name AS buyer_name,
          b.email AS buyer_email,
          COUNT(oi.id)::int AS item_count,
          COUNT(DISTINCT oi.seller_id)::int AS seller_count,
          COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
       FROM orders o
       JOIN users b ON b.id = o.buyer_id
       JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN users s ON s.id = oi.seller_id
       ${whereClause}
       GROUP BY o.id, o.courier_partner, o.courier_tracking_id, o.courier_label_url, o.pickup_requested_at, o.estimated_delivery_date, b.id, b.name, b.email
       ORDER BY o.created_at DESC
       LIMIT $${idx}`,
            [...params, limit]
        );

        return res.json({
            orders: result.rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                buyerId: row.buyer_id,
                buyerName: row.buyer_name,
                buyerEmail: row.buyer_email,
                itemCount: parseInt(row.item_count ?? 0, 10),
                sellerCount: parseInt(row.seller_count ?? 0, 10),
                sellerNames: row.seller_names,
                courierPartner: row.courier_partner || null,
                courierTrackingId: row.courier_tracking_id || null,
                courierLabelUrl: row.courier_label_url || null,
                pickupRequestedAt: row.pickup_requested_at,
                estimatedDeliveryDate: row.estimated_delivery_date,
            })),
        });
    } catch (err) {
        console.error('[AdminOrdersList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin orders' });
    }
});

app.patch(
    '/api/admin/orders/:id/status',
    auth,
    requireRoles('admin'),
    requireAdminRoles(
        'ACCESS_CONTROL_ADMIN',
        'PAYMENT_SETTLEMENT_OFFICER',
        'ESCROW_RELEASE_OFFICER',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'CUSTOMER_SUPPORT_SPECIALIST'
    ),
    async (req, res) => {
        const status = String(req.body?.status ?? '').trim().toUpperCase();
        const note = String(req.body?.note ?? '').trim();

        if (!ADMIN_ORDER_STATUSES.has(status)) {
            return res.status(400).json({ message: 'Unsupported order status for admin update' });
        }
        const adminRole = ensureAdminRole(req.user);
        if (
            ['PAYMENT_SETTLEMENT_OFFICER', 'ESCROW_RELEASE_OFFICER'].includes(adminRole)
            && !FINANCE_ORDER_STATUSES.has(status)
        ) {
            return res.status(403).json({ message: 'Finance admins can only apply approved finance order statuses.' });
        }

        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
            if (!orderRes.rows.length) {
                await client.query('ROLLBACK');
                return res.status(404).json({ message: 'Order not found' });
            }
            const order = orderRes.rows[0];

            await client.query('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', [status, req.params.id]);
            if (status === 'HANDOVER_VERIFIED' || status === 'COMPLETED') {
                await releaseOrderEscrow(client, order, 'ADMIN_OVERRIDE', {
                    performedBy: req.user.id,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                });
            }
            if (status === 'DISPUTED') {
                await freezeOrderEscrow(client, order, {
                    performedBy: req.user.id,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                    reason: note || 'Order disputed by admin',
                });
            }
            if (status === 'REFUNDED') {
                await refundOrderPayments(client, order, 'FULL', {
                    performedBy: req.user.id,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                    reason: note || 'Order refunded by admin',
                });
            }
            await appendOrderTrackingEvent(client, {
                orderId: req.params.id,
                status,
                note: note || `Admin updated order status to ${status.replaceAll('_', ' ')}`,
            });

            await client.query('COMMIT');
            io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status });
            return res.json({ success: true, status });
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[AdminOrdersStatus]', formatError(err));
            return res.status(500).json({ message: 'Failed to update order status' });
        } finally {
            client.release();
        }
    }
);

app.get('/api/admin/escrow', auth, requireRoles('admin'), async (req, res) => {
    try {
        return res.json({ overview: await loadAdminEscrowOverview() });
    } catch (err) {
        console.error('[AdminEscrowOverview]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow overview' });
    }
});

app.get('/api/admin/escrow/ledger', auth, requireRoles('admin'), async (req, res) => {
    try {
        const ledger = await loadAdminEscrowLedger(req.query);
        return res.json({ ledger });
    } catch (err) {
        console.error('[AdminEscrowLedger]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow ledger' });
    }
});

app.get('/api/admin/escrow/settlements', auth, requireRoles('admin'), async (req, res) => {
    try {
        const settlements = await loadAdminSettlements(req.query);
        return res.json({ settlements });
    } catch (err) {
        console.error('[AdminEscrowSettlements]', formatError(err));
        return res.status(500).json({ message: 'Failed to load settlements' });
    }
});

app.get('/api/admin/escrow/monitoring', auth, requireRoles('admin'), async (req, res) => {
    try {
        return res.json({ monitoring: await loadAdminEscrowMonitoring() });
    } catch (err) {
        console.error('[AdminEscrowMonitoring]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow monitoring' });
    }
});

app.get('/api/admin/escrow/audit', auth, requireRoles('admin'), async (req, res) => {
    try {
        const limit = Math.min(Math.max(toInteger(req.query.limit, 200), 1), 500);
        const result = await db.query(
            `SELECT at.*,
                    u.name AS user_name
               FROM audit_trail at
               LEFT JOIN users u ON u.id = at.user_id
              ORDER BY at.created_at DESC
              LIMIT $1`,
            [limit]
        );
        return res.json({
            audit: result.rows.map((row) => ({
                id: row.id,
                userId: row.user_id,
                userName: row.user_name,
                action: row.action,
                orderId: row.order_id,
                amount: normalizeMoney(row.amount),
                ipAddress: row.ip_address,
                userAgent: row.user_agent,
                metadata: row.metadata,
                createdAt: row.created_at,
            }))
        });
    } catch (err) {
        console.error('[AdminEscrowAudit]', formatError(err));
        return res.status(500).json({ message: 'Failed to load audit trail' });
    }
});

app.post('/api/admin/escrow/release', auth, requireRoles('admin'), requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'ESCROW_RELEASE_OFFICER'), async (req, res) => {
    const { orderId, sellerId } = req.body ?? {};
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const releases = sellerId
            ? [await releaseEscrowPayment(client, orderRes.rows[0], sellerId, 0, 'ADMIN_OVERRIDE', {
                performedBy: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            })]
            : await releaseOrderEscrow(client, orderRes.rows[0], 'ADMIN_OVERRIDE', {
                performedBy: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
        await client.query('COMMIT');
        return res.json({ success: true, releases });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminEscrowRelease]', formatError(err));
        return res.status(400).json({ message: err.message || 'Failed to release escrow' });
    } finally {
        client.release();
    }
});

app.post('/api/admin/escrow/refund', auth, requireRoles('admin'), requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'COMPLIANCE_AUDITOR'), async (req, res) => {
    const { orderId, sellerId, reason } = req.body ?? {};
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const refunds = sellerId
            ? [await refundEscrowPayment(client, orderRes.rows[0], sellerId, 0, 'FULL', {
                performedBy: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
                reason,
            })]
            : await refundOrderPayments(client, orderRes.rows[0], 'FULL', {
                performedBy: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
                reason,
            });
        await client.query('COMMIT');
        return res.json({ success: true, refunds });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminEscrowRefund]', formatError(err));
        return res.status(400).json({ message: err.message || 'Failed to refund escrow' });
    } finally {
        client.release();
    }
});

app.post('/api/admin/escrow/partial-refund', auth, requireRoles('admin'), requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'COMPLIANCE_AUDITOR'), async (req, res) => {
    const { orderId, sellerId, amount, reason } = req.body ?? {};
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const refund = await refundEscrowPayment(client, orderRes.rows[0], sellerId, amount, 'PARTIAL', {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
            reason,
        });
        await client.query('COMMIT');
        return res.json({ success: true, refund });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminEscrowPartialRefund]', formatError(err));
        return res.status(400).json({ message: err.message || 'Failed to partially refund escrow' });
    } finally {
        client.release();
    }
});

app.post('/api/admin/escrow/freeze', auth, requireRoles('admin'), requireAdminRoles('ACCESS_CONTROL_ADMIN', 'ESCROW_RELEASE_OFFICER', 'DISPUTE_RESOLUTION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'COMPLIANCE_AUDITOR'), async (req, res) => {
    const { orderId, sellerId, reason } = req.body ?? {};
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const freeze = await freezeEscrowPayment(client, orderRes.rows[0], sellerId, {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
            reason,
        });
        await client.query('COMMIT');
        return res.json({ success: true, freeze });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminEscrowFreeze]', formatError(err));
        return res.status(400).json({ message: err.message || 'Failed to freeze escrow' });
    } finally {
        client.release();
    }
});

app.post('/api/admin/escrow/adjustment', auth, requireRoles('admin'), requireAdminRoles('ACCESS_CONTROL_ADMIN', 'PAYMENT_SETTLEMENT_OFFICER', 'COMPLIANCE_AUDITOR'), async (req, res) => {
    const { orderId, sellerId, amount, direction, reason } = req.body ?? {};
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const adjustment = await adjustEscrowPayment(client, orderRes.rows[0], sellerId, amount, direction, {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
            reason,
        });
        await client.query('COMMIT');
        return res.json({ success: true, adjustment });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminEscrowAdjustment]', formatError(err));
        return res.status(400).json({ message: err.message || 'Failed to adjust escrow' });
    } finally {
        client.release();
    }
});

app.get('/api/admin/reports/escrow', auth, requireRoles('admin'), async (req, res) => {
    try {
        const report = await loadAdminEscrowReports(String(req.query.month ?? '').trim());
        return res.json({ report });
    } catch (err) {
        console.error('[AdminEscrowReports]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow report' });
    }
});

app.get('/api/admin/logistics/summary', auth, requireRoles('admin'), async (req, res) => {
    try {
        const countsResult = await db.query(
            `SELECT
              SUM((status IN ('CONFIRMED','PROCESSING'))::int) AS awaiting_pickup,
              SUM((status IN ('SHIPPED','OUT_FOR_DELIVERY'))::int) AS in_transit,
              SUM((status = 'DELIVERED')::int) AS delivered,
              SUM((status = 'HANDOVER_VERIFIED')::int) AS handover_verified,
              SUM((status IN ('DISPUTED','CANCELLED','REFUNDED'))::int) AS exception_orders
             FROM orders`
        );

        const lowStockResult = await db.query(
            `SELECT COUNT(*)::int AS low_stock_products
             FROM products
             WHERE stock < 10
               AND is_active = TRUE`
        );

        const recentResult = await db.query(
            `SELECT
              o.id,
              o.status,
              o.created_at,
              o.courier_partner,
              o.courier_tracking_id,
              b.name AS buyer_name,
              COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
             FROM orders o
             JOIN users b ON b.id = o.buyer_id
             JOIN order_items oi ON oi.order_id = o.id
             LEFT JOIN users s ON s.id = oi.seller_id
             WHERE o.status IN ('PROCESSING','SHIPPED','OUT_FOR_DELIVERY','DELIVERED','HANDOVER_VERIFIED','DISPUTED','CANCELLED','REFUNDED')
             GROUP BY o.id, o.status, o.created_at, o.courier_partner, o.courier_tracking_id, b.name
             ORDER BY o.created_at DESC
             LIMIT 12`
        );

        return res.json({
            metrics: {
                awaitingPickup: countsResult.rows[0]?.awaiting_pickup ?? 0,
                inTransit: countsResult.rows[0]?.in_transit ?? 0,
                delivered: countsResult.rows[0]?.delivered ?? 0,
                handoverVerified: countsResult.rows[0]?.handover_verified ?? 0,
                exceptionOrders: countsResult.rows[0]?.exception_orders ?? 0,
                lowStockProducts: lowStockResult.rows[0]?.low_stock_products ?? 0,
            },
            recentOrders: recentResult.rows.map((row) => ({
                id: row.id,
                status: row.status,
                createdAt: row.created_at,
                buyerName: row.buyer_name,
                sellerNames: row.seller_names,
                courierPartner: row.courier_partner || null,
                courierTrackingId: row.courier_tracking_id || null,
            })),
        });
    } catch (err) {
        console.error('[AdminLogisticsSummary]', formatError(err));
        return res.status(500).json({ message: 'Failed to load logistics summary' });
    }
});

app.post('/api/admin/orders/:id/logistics', auth, requireRoles('admin'), async (req, res) => {
    const action = String(req.body?.action ?? '').trim().toLowerCase();
    const courierPartner = String(req.body?.courierPartner ?? 'TrustNest Logistics').trim();
    const trackingId = String(req.body?.trackingId ?? '').trim() || null;

    if (!['pickup_request', 'shipping_label'].includes(action)) {
        return res.status(400).json({ message: 'Unsupported logistics action' });
    }

    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query(
            `SELECT status, courier_tracking_id FROM orders WHERE id = $1 FOR UPDATE`,
            [req.params.id]
        );
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }

        const order = orderRes.rows[0];
        const currentStatus = String(order.status ?? '').trim().toUpperCase();
        const generatedTrackingId = trackingId || order.courier_tracking_id || `TN-${uuid().slice(0, 8).toUpperCase()}`;
        const labelUrl = `https://trustnest-589r.onrender.com/labels/${req.params.id}.pdf`;
        const estimatedDeliveryDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

        let newStatus = currentStatus;
        let note = '';
        const updates = [];
        const params = [];
        let idx = 1;

        if (action === 'pickup_request') {
            if (['PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING'].includes(currentStatus)) {
                newStatus = 'SHIPPED';
            }
            note = `Pickup requested with ${courierPartner}. Tracking: ${generatedTrackingId}`;
            updates.push(`courier_partner = $${idx++}`);
            params.push(courierPartner);
            updates.push(`courier_tracking_id = $${idx++}`);
            params.push(generatedTrackingId);
            updates.push(`pickup_requested_at = NOW()`);
            updates.push(`estimated_delivery_date = NOW() + INTERVAL '3 days'`);
        } else if (action === 'shipping_label') {
            if (['PENDING', 'PAYMENT_HELD', 'CONFIRMED', 'PROCESSING', 'SHIPPED'].includes(currentStatus)) {
                newStatus = 'OUT_FOR_DELIVERY';
            }
            note = `Shipping label created. Label URL assigned. Tracking: ${generatedTrackingId}`;
            updates.push(`courier_partner = $${idx++}`);
            params.push(courierPartner);
            updates.push(`courier_tracking_id = $${idx++}`);
            params.push(generatedTrackingId);
            updates.push(`courier_label_url = $${idx++}`);
            params.push(labelUrl);
            updates.push(`estimated_delivery_date = NOW() + INTERVAL '3 days'`);
        }

        if (newStatus !== currentStatus) {
            updates.push(`status = $${idx++}`);
            params.push(newStatus);
        }
        updates.push(`updated_at = NOW()`);
        params.push(req.params.id);

        await client.query(
            `UPDATE orders SET ${updates.join(', ')} WHERE id = $${idx}`,
            params
        );

        await appendOrderTrackingEvent(client, {
            orderId: req.params.id,
            status: newStatus,
            note,
        });

        await client.query('COMMIT');
        io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: newStatus });

        return res.json({
            success: true,
            logistics: {
                courierPartner,
                courierTrackingId: generatedTrackingId,
                courierLabelUrl: action === 'shipping_label' ? labelUrl : null,
                estimatedDeliveryDate,
            },
            status: newStatus,
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminOrderLogistics]', formatError(err));
        return res.status(500).json({ message: 'Failed to update logistics metadata' });
    } finally {
        client.release();
    }
});

// Generate a standalone access code (IT/Operations use). Returns plaintext once.
app.post(
    '/api/admin/team/generate-code',
    auth,
    requireRoles('admin'),
    requireAdminRoles('ACCESS_CONTROL_ADMIN'),
    async (req, res) => {
        if (!canGenerateAdminInvites(req.user)) {
            return res.status(403).json({ message: 'Only Technology & Development admins can generate access codes.' });
        }

        const adminRole = normalizeAdminRole(req.body?.adminRole, 'ACCESS_CONTROL_ADMIN');
        const department = normalizeAdminDepartment(req.body?.department, 'TECHNOLOGY_AND_DEVELOPMENT');
        const expiresHours = Math.min(Math.max(toInteger(req.body?.expiresHours, ADMIN_INVITE_TTL_HOURS), 1), 720);
        const generateEmployeeId = req.body?.generateEmployeeId !== false;

        if (!adminRole) return res.status(400).json({ message: 'Valid admin role is required' });
        if (!department) return res.status(400).json({ message: 'Valid department is required' });

        const client = await db.connect();
        try {
            await client.query('BEGIN');

            const genNumeric = (len) => {
                let s = '';
                for (let i = 0; i < len; i++) s += String(crypto.randomInt(0, 10));
                return s;
            };

            let accessCode = genNumeric(10);
            let accessCodeHash = hashInviteCode(accessCode);
            let attempts = 0;
            while (attempts < 12) {
                const exists = await client.query('SELECT 1 FROM admin_codes WHERE access_code_hash = $1 LIMIT 1', [accessCodeHash]);
                if (!exists.rows.length) break;
                accessCode = genNumeric(10);
                accessCodeHash = hashInviteCode(accessCode);
                attempts++;
            }

            let assignedEmployeeId = null;
            if (generateEmployeeId) {
                let eAttempts = 0;
                while (eAttempts < 24) {
                    const candidate = genNumeric(6);
                    const ures = await client.query('SELECT 1 FROM users WHERE admin_employee_id = $1 LIMIT 1', [candidate]);
                    const cres = await client.query('SELECT 1 FROM admin_codes WHERE assigned_employee_id = $1 LIMIT 1', [candidate]);
                    if (!ures.rows.length && !cres.rows.length) { assignedEmployeeId = candidate; break; }
                    eAttempts++;
                }
            }

            const result = await client.query(
                `INSERT INTO admin_codes (id, admin_role, code_department, access_code_hash, assigned_employee_id, created_by, expires_at)
                 VALUES ($1,$2,$3,$4,$5,$6, NOW() + (($7::text || ' hours')::interval))
                 RETURNING id, admin_role, code_department, assigned_employee_id, created_at, expires_at`,
                [uuid(), adminRole, department, accessCodeHash, assignedEmployeeId, req.user.id, expiresHours]
            );

            await client.query('COMMIT');
            const row = result.rows[0];
            return res.status(201).json({
                code: {
                    id: row.id,
                    adminRole: row.admin_role,
                    department: row.code_department,
                    assignedEmployeeId: row.assigned_employee_id,
                    createdAt: row.created_at,
                    expiresAt: row.expires_at,
                },
                accessCode,
                assignedEmployeeId,
                message: 'Access code generated by Technology & Development access control. Share securely.'
            });
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[AdminCodeGenerate]', formatError(err));
            const mapped = mapDbError(err, 'Failed to generate access code');
            return res.status(mapped.status).json({ message: mapped.message });
        } finally {
            client.release();
        }
    }
);

// IT-password-authenticated code generation — no admin login required.
// The IT desktop app authenticates using the shared IT master password instead of a JWT.
app.post('/api/admin/team/generate-code-it', async (req, res) => {
    const { itPassword, department, adminRole, expiresHours, generateEmployeeId } = req.body ?? {};

    if (!itPassword || itPassword !== IT_MASTER_PASSWORD) {
        return res.status(401).json({ message: 'Invalid IT master password.' });
    }

    const normalizedDept = normalizeAdminDepartment(department, 'TECHNOLOGY_AND_DEVELOPMENT');
    const normalizedRole = normalizeAdminRole(adminRole, 'ACCESS_CONTROL_ADMIN');
    const ttl = Math.min(Math.max(toInteger(expiresHours, ADMIN_INVITE_TTL_HOURS), 1), 720);
    const genEmployeeId = generateEmployeeId !== false;

    if (!normalizedDept) return res.status(400).json({ message: 'Valid department is required.' });
    if (!normalizedRole) return res.status(400).json({ message: 'Valid admin role is required.' });

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const genNumeric = (len) => {
            let s = '';
            for (let i = 0; i < len; i++) s += String(crypto.randomInt(0, 10));
            return s;
        };

        let accessCode = genNumeric(10);
        let accessCodeHash = hashInviteCode(accessCode);
        let attempts = 0;
        while (attempts < 12) {
            const exists = await client.query(
                'SELECT 1 FROM admin_codes WHERE access_code_hash = $1 LIMIT 1',
                [accessCodeHash]
            );
            if (!exists.rows.length) break;
            accessCode = genNumeric(10);
            accessCodeHash = hashInviteCode(accessCode);
            attempts++;
        }

        let assignedEmployeeId = null;
        if (genEmployeeId) {
            let eAttempts = 0;
            while (eAttempts < 24) {
                const candidate = genNumeric(6);
                const ures = await client.query(
                    'SELECT 1 FROM users WHERE admin_employee_id = $1 LIMIT 1', [candidate]
                );
                const cres = await client.query(
                    'SELECT 1 FROM admin_codes WHERE assigned_employee_id = $1 LIMIT 1', [candidate]
                );
                if (!ures.rows.length && !cres.rows.length) { assignedEmployeeId = candidate; break; }
                eAttempts++;
            }
        }

        // No admin account required — IT generates codes independently
        const result = await client.query(
            `INSERT INTO admin_codes (id, admin_role, code_department, access_code_hash, assigned_employee_id, expires_at)
             VALUES ($1,$2,$3,$4,$5, NOW() + (($6::text || ' hours')::interval))
             RETURNING id, admin_role, code_department, assigned_employee_id, created_at, expires_at`,
            [uuid(), normalizedRole, normalizedDept, accessCodeHash, assignedEmployeeId, ttl]
        );

        await client.query('COMMIT');
        const row = result.rows[0];
        return res.status(201).json({
            code: {
                id: row.id,
                adminRole: row.admin_role,
                department: row.code_department,
                assignedEmployeeId: row.assigned_employee_id,
                createdAt: row.created_at,
                expiresAt: row.expires_at,
            },
            accessCode,
            assignedEmployeeId,
            message: 'Access code generated by IT and persisted to server.',
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[AdminCodeGenerateIT]', formatError(err));
        const mapped = mapDbError(err, 'Failed to generate access code');
        return res.status(mapped.status).json({ message: mapped.message });
    } finally {
        client.release();
    }
});

app.get('/api/admin/disputes/analytics', auth, requireRoles('admin'), async (req, res) => {
    try {
        const result = await db.query(`
            SELECT 
                COUNT(*) as total_disputes,
                COUNT(CASE WHEN status IN ('OPEN', 'UNDER_REVIEW', 'WAITING_FOR_SELLER_RESPONSE', 'INVESTIGATION', 'RESOLUTION_PENDING') THEN 1 END) as open_cases,
                COUNT(CASE WHEN status IN ('RESOLVED', 'CLOSED') THEN 1 END) as resolved_cases,
                COUNT(CASE WHEN status = 'APPEALED' THEN 1 END) as appealed_cases,
                AVG(EXTRACT(EPOCH FROM (updated_at - created_at))) FILTER (WHERE status IN ('RESOLVED', 'CLOSED')) as avg_resolution_time_seconds
            FROM disputes
        `);

        const winRates = await db.query(`
            SELECT 
                COUNT(CASE WHEN resolution_type = 'BUYER_WINS' THEN 1 END) as buyer_wins,
                COUNT(CASE WHEN resolution_type = 'SELLER_WINS' THEN 1 END) as seller_wins,
                COUNT(*) as total_resolutions,
                SUM(refund_amount) as total_refund_amount
            FROM dispute_resolutions
        `);

        const fraudCases = await db.query(`
            SELECT COUNT(*) as fraud_cases
            FROM seller_risk_flags
            WHERE flag_type IN ('FAKE_EVIDENCE', 'COLLUSION_ATTEMPT', 'SELLER_FRAUD')
        `);

        const totalDisputes = parseInt(result.rows[0].total_disputes, 10) || 0;
        const totalResolutions = parseInt(winRates.rows[0].total_resolutions, 10) || 0;

        res.json({
            totalDisputes,
            openCases: parseInt(result.rows[0].open_cases, 10) || 0,
            resolvedCases: parseInt(result.rows[0].resolved_cases, 10) || 0,
            avgResolutionTimeSeconds: parseFloat(result.rows[0].avg_resolution_time_seconds) || 0,
            buyerWinRate: totalResolutions ? (parseInt(winRates.rows[0].buyer_wins, 10) / totalResolutions) * 100 : 0,
            sellerWinRate: totalResolutions ? (parseInt(winRates.rows[0].seller_wins, 10) / totalResolutions) * 100 : 0,
            totalRefundAmount: parseFloat(winRates.rows[0].total_refund_amount) || 0,
            appealRate: totalDisputes ? (parseInt(result.rows[0].appealed_cases, 10) / totalDisputes) * 100 : 0,
            fraudCases: parseInt(fraudCases.rows[0].fraud_cases, 10) || 0
        });
    } catch (err) {
        res.status(500).json({ message: 'Failed to fetch analytics' });
    }
});

app.get('/api/admin/disputes', auth, requireRoles('admin'), async (req, res) => {
    const status = String(req.query?.status ?? '').trim().toUpperCase();
    const requestedLimit = toInteger(req.query?.limit, 100);
    const limit = Math.min(Math.max(requestedLimit, 1), 200);
    const where = [];
    const params = [];
    let idx = 1;

    if (status) {
        where.push(`d.status = $${idx}`);
        params.push(status);
        idx += 1;
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    try {
        const result = await db.query(
            `SELECT
          d.id,
          d.order_id,
          d.status,
          d.description,
          d.resolution_note,
          d.created_at,
          d.updated_at,
          b.id AS buyer_id,
          b.name AS buyer_name,
          b.email AS buyer_email,
          COALESCE(string_agg(DISTINCT s.name, ', '), '') AS seller_names
       FROM disputes d
       JOIN users b ON b.id = d.buyer_id
       LEFT JOIN order_items oi ON oi.order_id = d.order_id
       LEFT JOIN users s ON s.id = oi.seller_id
       ${whereClause}
       GROUP BY d.id, b.id, b.name, b.email
       ORDER BY d.created_at DESC
       LIMIT $${idx}`,
            [...params, limit]
        );

        return res.json({
            disputes: result.rows.map((row) => ({
                id: row.id,
                orderId: row.order_id,
                status: row.status,
                description: row.description,
                resolutionNote: row.resolution_note,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                buyerId: row.buyer_id,
                buyerName: row.buyer_name,
                buyerEmail: row.buyer_email,
                sellerNames: row.seller_names,
            })),
        });
    } catch (err) {
        console.error('[AdminDisputesList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin disputes' });
    }
});

app.get('/api/admin/disputes/:id', auth, requireRoles('admin'), async (req, res) => {
    try {
        const disputeRes = await db.query('SELECT * FROM disputes WHERE id=$1', [req.params.id]);
        if (!disputeRes.rows.length) return res.status(404).json({ message: 'Dispute not found' });
        const dispute = disputeRes.rows[0];

        const evidenceRes = await db.query('SELECT * FROM dispute_evidence WHERE dispute_id=$1', [dispute.id]);
        const messagesRes = await db.query('SELECT m.*, u.name as sender_name FROM dispute_messages m JOIN users u ON u.id=m.sender_id WHERE m.dispute_id=$1 ORDER BY m.created_at ASC', [dispute.id]);
        const statusLogsRes = await db.query('SELECT * FROM dispute_status_logs WHERE dispute_id=$1 ORDER BY created_at ASC', [dispute.id]);
        const resolutionsRes = await db.query('SELECT * FROM dispute_resolutions WHERE dispute_id=$1 ORDER BY created_at DESC', [dispute.id]);
        const appealsRes = await db.query('SELECT * FROM dispute_appeals WHERE dispute_id=$1 ORDER BY created_at DESC', [dispute.id]);

        res.json({
            dispute,
            evidence: evidenceRes.rows,
            messages: messagesRes.rows,
            statusLogs: statusLogsRes.rows,
            resolutions: resolutionsRes.rows,
            appeals: appealsRes.rows
        });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

app.patch(
    '/api/admin/disputes/:id',
    auth,
    requireRoles('admin'),
    requireAdminRoles(
        'ACCESS_CONTROL_ADMIN',
        'DISPUTE_RESOLUTION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR'
    ),
    async (req, res) => {
        const status = String(req.body?.status ?? '').trim().toUpperCase();
        const resolutionNote = String(req.body?.resolutionNote ?? '').trim();
        const orderStatus = String(req.body?.orderStatus ?? '').trim().toUpperCase();

        if (!ADMIN_DISPUTE_STATUSES.has(status)) {
            return res.status(400).json({ message: 'Unsupported dispute status for admin update' });
        }
        if (orderStatus && !ADMIN_ORDER_STATUSES.has(orderStatus)) {
            return res.status(400).json({ message: 'Unsupported order status for admin dispute resolution' });
        }

        const client = await db.connect();
        try {
            await client.query('BEGIN');

            const disputeRes = await client.query(
                'SELECT id, order_id FROM disputes WHERE id = $1',
                [req.params.id]
            );
            const dispute = disputeRes.rows[0];
            if (!dispute) {
                await client.query('ROLLBACK');
                return res.status(404).json({ message: 'Dispute not found' });
            }

            const resolvedBy = ['RESOLVED', 'CLOSED'].includes(status) ? req.user.id : null;
            await client.query(
                `UPDATE disputes
         SET status = $1,
             resolution_note = $2,
             resolved_by = $3,
             updated_at = NOW()
       WHERE id = $4`,
                [status, resolutionNote || null, resolvedBy, req.params.id]
            );

            const orderRes = await client.query('SELECT * FROM orders WHERE id = $1', [dispute.order_id]);
            const currentOrderStatus = orderRes.rows[0]?.status ?? 'DISPUTED';
            const nextOrderStatus = orderStatus || currentOrderStatus;

            if (orderStatus) {
                await client.query(
                    'UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2',
                    [orderStatus, dispute.order_id]
                );
            }

            if (nextOrderStatus === 'DISPUTED') {
                await freezeOrderEscrow(client, orderRes.rows[0], {
                    performedBy: req.user.id,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                    reason: resolutionNote || `Dispute ${req.params.id} opened`,
                });
            }
            if (nextOrderStatus === 'REFUNDED') {
                await refundOrderPayments(client, orderRes.rows[0], 'FULL', {
                    performedBy: req.user.id,
                    ip: req.ip,
                    userAgent: req.get('user-agent'),
                    reason: resolutionNote || `Dispute ${req.params.id} resolved with refund`,
                });
            }

            await appendOrderTrackingEvent(client, {
                orderId: dispute.order_id,
                status: nextOrderStatus,
                note: resolutionNote || `Admin updated dispute ${req.params.id} to ${status.replaceAll('_', ' ')}`,
            });

            await client.query('COMMIT');
            io.to(`order:${dispute.order_id}`).emit('order:updated', { orderId: dispute.order_id, status: nextOrderStatus });
            return res.json({ success: true, status, orderStatus: nextOrderStatus });
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[AdminDisputesUpdate]', formatError(err));
            return res.status(500).json({ message: 'Failed to update dispute' });
        } finally {
            client.release();
        }
    }
);

app.get('/api/admin/users', auth, requireRoles('admin'), async (req, res) => {
    const role = String(req.query?.role ?? '').trim().toLowerCase();
    const sellerType = String(req.query?.sellerType ?? '').trim().toLowerCase();
    const q = String(req.query?.q ?? '').trim();
    const includeDeleted = toBoolean(req.query?.includeDeleted, false);
    const requestedLimit = toInteger(req.query?.limit, 100);
    const limit = Math.min(Math.max(requestedLimit, 1), 300);
    const where = [];
    const params = [];
    let idx = 1;

    if (!includeDeleted) {
        where.push('u.deleted_at IS NULL');
    }
    if (role) {
        where.push(`u.role = $${idx}`);
        params.push(role);
        idx += 1;
    }
    if (sellerType) {
        where.push(`u.seller_type = $${idx}`);
        params.push(sellerType);
        idx += 1;
    }
    if (q) {
        where.push(`(u.name ILIKE $${idx} OR u.email ILIKE $${idx})`);
        params.push(`%${q}%`);
        idx += 1;
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    try {
        const result = await db.query(
            `SELECT
          u.id,
          u.name,
          u.email,
          u.role,
          u.admin_role,
          u.seller_type,
          u.is_verified,
          u.seller_can_sell,
          u.seller_onboarding_completed,
          u.business_type,
          u.store_name,
          u.business_city,
          u.business_country,
          u.government_id_number,
          u.business_registration_number,
          u.payout_method,
          u.payout_account,
          u.preferred_currency,
          u.total_orders,
          u.avg_rating,
          u.created_at,
          u.deletion_scheduled_for,
          u.deleted_at
       FROM users u
       ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT $${idx}`,
            [...params, limit]
        );

        return res.json({
            users: result.rows.map((row) => {
                const qualification = evaluateSellerQualification(row);
                return {
                    id: row.id,
                    name: row.name,
                    email: row.email,
                    role: row.role,
                    adminRole: row.admin_role,
                    sellerType: row.seller_type,
                    isVerified: Boolean(row.is_verified),
                    sellerCanSell: Boolean(row.seller_can_sell),
                    sellerOnboardingCompleted: Boolean(row.seller_onboarding_completed),
                    hasGovernmentId: Boolean(sanitizeText(row.government_id_number)),
                    hasBusinessRegistration: Boolean(sanitizeText(row.business_registration_number)),
                    onboardingMissing: qualification.missing,
                    totalOrders: parseInt(row.total_orders ?? 0, 10),
                    avgRating: parseFloat(row.avg_rating ?? 0),
                    createdAt: row.created_at,
                    deletionScheduledFor: row.deletion_scheduled_for,
                    deletedAt: row.deleted_at,
                };
            }),
        });
    } catch (err) {
        console.error('[AdminUsersList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin users' });
    }
});

app.patch(
    '/api/admin/sellers/:id/approval',
    auth,
    requireRoles('admin'),
    requireAdminRoles(
        'ACCESS_CONTROL_ADMIN',
        'SELLER_VERIFICATION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'COMPLIANCE_AUDITOR'
    ),
    async (req, res) => {
        const isVerified = toBoolean(req.body?.isVerified, false);
        const canSell = toBoolean(req.body?.canSell, false);
        const note = sanitizeText(req.body?.note, 1000);
        const actionType = canSell && isVerified ? 'APPROVED_FOR_LISTING' : 'SENT_BACK_FOR_REVIEW';
        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(
                `UPDATE users
                    SET is_verified = $2,
                        seller_can_sell = $3,
                        seller_onboarding_completed = CASE WHEN $3 THEN TRUE ELSE seller_onboarding_completed END,
                        updated_at = NOW()
                  WHERE id = $1
                    AND role = 'seller'
                  RETURNING id, name, email, role, seller_type, is_verified, seller_can_sell, seller_onboarding_completed`,
                [req.params.id, isVerified, canSell]
            );
            if (!result.rows.length) {
                await client.query('ROLLBACK');
                return res.status(404).json({ message: 'Seller not found' });
            }
            await client.query(
                `INSERT INTO admin_seller_actions (id, seller_id, admin_id, action_type, note)
                 VALUES ($1, $2, $3, $4, $5)`,
                [uuid(), req.params.id, req.user.id, actionType, note || null]
            );
            await client.query('COMMIT');
            const row = result.rows[0];
            return res.json({
                seller: {
                    id: row.id,
                    name: row.name,
                    email: row.email,
                    role: row.role,
                    sellerType: row.seller_type,
                    isVerified: Boolean(row.is_verified),
                    sellerCanSell: Boolean(row.seller_can_sell),
                    sellerOnboardingCompleted: Boolean(row.seller_onboarding_completed),
                },
            });
        } catch (err) {
            await client.query('ROLLBACK').catch(() => { });
            console.error('[AdminSellerApproval]', formatError(err));
            return res.status(500).json({ message: 'Failed to update seller approval' });
        } finally {
            client.release();
        }
    }
);

app.post(
    '/api/admin/sellers/:id/actions',
    auth,
    requireRoles('admin'),
    requireAdminRoles(
        'ACCESS_CONTROL_ADMIN',
        'SELLER_VERIFICATION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'CUSTOMER_SUPPORT_SPECIALIST',
        'COMPLIANCE_AUDITOR'
    ),
    async (req, res) => {
        const actionType = String(req.body?.actionType ?? '').trim().toUpperCase();
        const note = sanitizeText(req.body?.note, 1000);
        const allowed = new Set(['TRAINING_PROVIDED', 'SUPPORT_NOTE', 'WARNING_ISSUED', 'PENALTY_APPLIED']);
        if (!allowed.has(actionType)) {
            return res.status(400).json({ message: 'Invalid seller action type' });
        }
        if (!note) {
            return res.status(400).json({ message: 'Action note is required' });
        }
        const client = await db.connect();
        try {
            await client.query('BEGIN');
            const seller = await client.query(
                `SELECT id FROM users WHERE id = $1 AND role = 'seller' LIMIT 1`,
                [req.params.id]
            );
            if (!seller.rows.length) {
                await client.query('ROLLBACK');
                return res.status(404).json({ message: 'Seller not found' });
            }
            const result = await client.query(
                `INSERT INTO admin_seller_actions (id, seller_id, admin_id, action_type, note)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING id, seller_id, action_type, note, created_at`,
                [uuid(), req.params.id, req.user.id, actionType, note]
            );
            if (actionType === 'PENALTY_APPLIED') {
                await client.query(
                    `UPDATE users
                        SET is_verified = FALSE,
                            seller_can_sell = FALSE,
                            updated_at = NOW()
                      WHERE id = $1`,
                    [req.params.id]
                );
            }
            await client.query('COMMIT');
            const row = result.rows[0];
            return res.status(201).json({
                action: {
                    id: row.id,
                    sellerId: row.seller_id,
                    actionType: row.action_type,
                    note: row.note,
                    createdAt: row.created_at,
                },
            });
        } catch (err) {
            await client.query('ROLLBACK').catch(() => { });
            console.error('[AdminSellerAction]', formatError(err));
            return res.status(500).json({ message: 'Failed to record seller action' });
        } finally {
            client.release();
        }
    }
);

app.patch(
    '/api/admin/users/:id/verify',
    auth,
    requireRoles('admin'),
    requireAdminRoles(
        'ACCESS_CONTROL_ADMIN',
        'SELLER_VERIFICATION_SPECIALIST',
        'TRUST_AND_SAFETY_ANALYST',
        'COMPLIANCE_AUDITOR'
    ),
    async (req, res) => {
        const isVerified = toBoolean(req.body?.isVerified, false);
        try {
            const result = await db.query(
                `UPDATE users
         SET is_verified = $2,
             updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, email, role, admin_role, seller_type, is_verified`,
                [req.params.id, isVerified]
            );
            if (!result.rows.length) {
                return res.status(404).json({ message: 'User not found' });
            }
            const row = result.rows[0];
            return res.json({
                user: {
                    id: row.id,
                    name: row.name,
                    email: row.email,
                    role: row.role,
                    adminRole: row.admin_role,
                    sellerType: row.seller_type,
                    isVerified: Boolean(row.is_verified),
                },
            });
        } catch (err) {
            console.error('[AdminUserVerify]', formatError(err));
            return res.status(500).json({ message: 'Failed to update verification status' });
        }
    }
);

app.get('/api/admin/team/invites', auth, requireRoles('admin'), async (req, res) => {
    const status = String(req.query?.status ?? 'active').trim().toLowerCase();
    const requestedLimit = toInteger(req.query?.limit, 100);
    const limit = Math.min(Math.max(requestedLimit, 1), 300);
    const where = [];

    if (status === 'active') {
        where.push('i.used_at IS NULL');
        where.push('i.revoked_at IS NULL');
        where.push('i.expires_at > NOW()');
    } else if (status === 'used') {
        where.push('i.used_at IS NOT NULL');
    } else if (status === 'expired') {
        where.push('i.used_at IS NULL');
        where.push('i.revoked_at IS NULL');
        where.push('i.expires_at <= NOW()');
    } else if (status === 'revoked') {
        where.push('i.revoked_at IS NOT NULL');
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    try {
        const result = await db.query(
            `SELECT
          i.id,
          i.email,
          i.admin_role,
          i.invite_department,
          i.created_at,
          i.expires_at,
          i.used_at,
          i.revoked_at,
          creator.id AS created_by_id,
          creator.name AS created_by_name,
          used_user.id AS used_by_id,
          used_user.name AS used_by_name,
          revoked_user.id AS revoked_by_id,
          revoked_user.name AS revoked_by_name
       FROM admin_invites i
       JOIN users creator ON creator.id = i.created_by
       LEFT JOIN users used_user ON used_user.id = i.used_by
       LEFT JOIN users revoked_user ON revoked_user.id = i.revoked_by
       ${whereClause}
       ORDER BY i.created_at DESC
       LIMIT $1`,
            [limit]
        );

        return res.json({
            invites: result.rows.map((row) => ({
                id: row.id,
                email: row.email,
                adminRole: row.admin_role,
                department: row.invite_department,
                createdAt: row.created_at,
                expiresAt: row.expires_at,
                usedAt: row.used_at,
                revokedAt: row.revoked_at,
                createdBy: {
                    id: row.created_by_id,
                    name: row.created_by_name,
                },
                usedBy: row.used_by_id ? {
                    id: row.used_by_id,
                    name: row.used_by_name,
                } : null,
                revokedBy: row.revoked_by_id ? {
                    id: row.revoked_by_id,
                    name: row.revoked_by_name,
                } : null,
            })),
        });
    } catch (err) {
        console.error('[AdminTeamInvitesList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin invites' });
    }
});

app.post(
    '/api/admin/team/invites',
    auth,
    requireRoles('admin'),
    requireAdminRoles('ACCESS_CONTROL_ADMIN'),
    async (req, res) => {
        if (!canGenerateAdminInvites(req.user)) {
            return res.status(403).json({
                message: 'Only Technology & Development admins can generate admin invite codes.',
            });
        }

        const email = normalizeEmail(req.body?.email ?? '');
        const department = normalizeAdminDepartment(req.body?.department, '');
        const adminRole = normalizeAdminRole(req.body?.adminRole, '');
        const expiresHours = Math.min(Math.max(toInteger(req.body?.expiresHours, ADMIN_INVITE_TTL_HOURS), 1), 720);

        if (!email || !email.includes('@')) {
            return res.status(400).json({ message: 'Valid employee email is required' });
        }
        if (!department) {
            return res.status(400).json({ message: 'Valid department is required' });
        }
        if (!adminRole) {
            return res.status(400).json({ message: 'Valid admin role is required' });
        }
        if (!isAllowedAdminCompanyEmail(email)) {
            return res.status(400).json({
                message: ADMIN_COMPANY_EMAIL_DOMAIN
                    ? `Admin invite requires a @${ADMIN_COMPANY_EMAIL_DOMAIN} company email.`
                    : 'Admin invite requires an approved company email.',
            });
        }

        const client = await db.connect();
        try {
            await client.query('BEGIN');

            // Generate a 10-digit numeric access code (server-side) and hash it.
            const genNumeric = (len) => {
                let s = '';
                for (let i = 0; i < len; i++) s += String(crypto.randomInt(0, 10));
                return s;
            };

            let accessCode = genNumeric(10);
            let accessCodeHash = hashInviteCode(accessCode);
            // Ensure low-risk uniqueness by checking the hash in the invites table.
            let attempts = 0;
            while (attempts < 8) {
                const exists = await client.query('SELECT 1 FROM admin_invites WHERE invite_code_hash = $1 LIMIT 1', [accessCodeHash]);
                if (!exists.rows.length) break;
                accessCode = genNumeric(10);
                accessCodeHash = hashInviteCode(accessCode);
                attempts++;
            }

            // Optionally generate an assigned 6-digit employee ID for IT to hand out.
            let assignedEmployeeId = null;
            if (req.body?.generateEmployeeId !== false) {
                let eAttempts = 0;
                while (eAttempts < 12) {
                    const candidate = genNumeric(6);
                    const ures = await client.query('SELECT 1 FROM users WHERE admin_employee_id = $1 LIMIT 1', [candidate]);
                    if (!ures.rows.length) { assignedEmployeeId = candidate; break; }
                    eAttempts++;
                }
            }

            const existingAdminRes = await client.query(
                `SELECT id
                   FROM users
                  WHERE email=$1
                    AND role='admin'
                    AND deleted_at IS NULL
                  LIMIT 1`,
                [email]
            );
            if (existingAdminRes.rows.length) {
                await client.query('ROLLBACK');
                return res.status(409).json({ message: 'This email already belongs to an active admin account' });
            }

            await client.query(
                `UPDATE admin_invites
                    SET revoked_at = NOW(),
                        revoked_by = $2
                  WHERE email = $1
                    AND used_at IS NULL
                    AND revoked_at IS NULL
                    AND expires_at > NOW()`,
                [email, req.user.id]
            );

            const result = await client.query(
                `INSERT INTO admin_invites (
              id, email, admin_role, invite_department, invite_code_hash, assigned_employee_id, created_by, expires_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7, NOW() + (($8::text || ' hours')::interval))
           RETURNING id, email, admin_role, invite_department, assigned_employee_id, created_at, expires_at`,
                [uuid(), email, adminRole, department, accessCodeHash, assignedEmployeeId, req.user.id, expiresHours]
            );

            await client.query('COMMIT');
            const invite = result.rows[0];
            return res.status(201).json({
                invite: {
                    id: invite.id,
                    email: invite.email,
                    adminRole: invite.admin_role,
                    department: invite.invite_department,
                    assignedEmployeeId: invite.assigned_employee_id,
                    createdAt: invite.created_at,
                    expiresAt: invite.expires_at,
                },
                inviteCode: accessCode,
                accessCode: accessCode,
                assignedEmployeeId,
                message: 'Admin access code created by Technology & Development access control. Share the code and assigned employee ID securely with the employee.',
            });
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('[AdminTeamInviteCreate]', formatError(err));
            const mapped = mapDbError(err, 'Failed to create admin invite');
            return res.status(mapped.status).json({ message: mapped.message });
        } finally {
            client.release();
        }
    }
);

app.patch(
    '/api/admin/team/invites/:id/revoke',
    auth,
    requireRoles('admin'),
    requireAdminRoles('ACCESS_CONTROL_ADMIN'),
    async (req, res) => {
        if (!canGenerateAdminInvites(req.user)) {
            return res.status(403).json({
                message: 'Only Technology & Development admins can revoke admin invite codes.',
            });
        }
        try {
            const result = await db.query(
                `UPDATE admin_invites
              SET revoked_at = NOW(),
                  revoked_by = $2
            WHERE id = $1
              AND used_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > NOW()
          RETURNING id, email, admin_role, created_at, expires_at, revoked_at`,
                [req.params.id, req.user.id]
            );
            if (!result.rows.length) {
                return res.status(404).json({ message: 'Active invite not found or already consumed' });
            }
            const row = result.rows[0];
            return res.json({
                invite: {
                    id: row.id,
                    email: row.email,
                    adminRole: row.admin_role,
                    createdAt: row.created_at,
                    expiresAt: row.expires_at,
                    revokedAt: row.revoked_at,
                },
            });
        } catch (err) {
            console.error('[AdminTeamInviteRevoke]', formatError(err));
            return res.status(500).json({ message: 'Failed to revoke admin invite' });
        }
    }
);

app.get('/api/admin/team/members', auth, requireRoles('admin'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT
          id,
          name,
          email,
          admin_role,
          admin_employee_id,
          admin_department,
          created_at
       FROM users
       WHERE role='admin'
         AND deleted_at IS NULL
       ORDER BY created_at DESC`
        );
        return res.json({
            members: result.rows.map((row) => ({
                id: row.id,
                name: row.name,
                email: row.email,
                adminRole: ensureAdminRole(row),
                employeeId: row.admin_employee_id,
                department: row.admin_department,
                createdAt: row.created_at,
            })),
        });
    } catch (err) {
        console.error('[AdminTeamMembersList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load admin members' });
    }
});

app.get('/api/products', async (req, res) => {
    const { q, category, sort, minPrice, maxPrice, page = 1, limit = 12 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    try {
        let where = ['p.is_active = true', 'p.archived_at IS NULL', 'p.purged_at IS NULL'];
        const params = [];
        let idx = 1;

        if (q) { where.push(`(p.name ILIKE $${idx} OR p.description ILIKE $${idx})`); params.push(`%${q}%`); idx++; }
        if (category) { where.push(`p.category = $${idx}`); params.push(category); idx++; }
        if (minPrice) { where.push(`p.price >= $${idx}`); params.push(parseFloat(minPrice)); idx++; }
        if (maxPrice) { where.push(`p.price <= $${idx}`); params.push(parseFloat(maxPrice)); idx++; }

        const orderClause = {
            popular: 'p.sales_count DESC',
            newest: 'p.created_at DESC',
            price_asc: 'p.price ASC',
            price_desc: 'p.price DESC',
            rating: 'p.avg_rating DESC',
        }[sort] ?? 'p.sales_count DESC';

        const sql = `
      SELECT p.id, p.name, p.price, p.original_price, p.seller_currency, p.seller_price, p.seller_original_price, p.discount,
             p.images, p.avg_rating, p.review_count,
             p.stock, p.category, p.condition, p.condition_note, p.seller_id, p.escrow_fee,
             CASE 
               WHEN u.seller_can_sell = TRUE 
                AND u.seller_type = 'business' 
                AND TRIM(u.store_name) != '' 
                AND u.store_name IS NOT NULL
               THEN u.store_name
               ELSE u.name
             END AS seller_name,
             u.is_verified AS seller_verified
      FROM products p
      JOIN users u ON u.id = p.seller_id
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT $${idx} OFFSET $${idx + 1}
    `;
        params.push(parseInt(limit), offset);

        const [rows, countRow] = await Promise.all([
            db.query(sql, params),
            db.query(`SELECT COUNT(*) FROM products p WHERE ${where.join(' AND ')}`, params.slice(0, -2)),
        ]);

        res.json({
            products: rows.rows.map(normalize),
            total: parseInt(countRow.rows[0].count),
            page: parseInt(page),
        });
    } catch (err) {
        console.error('[Products]', err.message);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});

app.get('/api/products/:id', async (req, res) => {
    try {
        const result = await db.query(
            `SELECT p.*, 
             CASE 
               WHEN u.seller_can_sell = TRUE 
                AND u.seller_type = 'business' 
                AND TRIM(u.store_name) != '' 
                AND u.store_name IS NOT NULL
               THEN u.store_name
               ELSE u.name
             END AS seller_name,
             u.is_verified AS seller_verified,
             u.avg_rating AS seller_rating, u.total_orders AS seller_orders
       FROM products p JOIN users u ON u.id = p.seller_id
       WHERE p.id = $1
         AND p.is_active = true
         AND p.archived_at IS NULL
         AND p.purged_at IS NULL`,
            [req.params.id]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'Product not found' });
        res.json({ product: normalizeDetail(result.rows[0]) });
    } catch { res.status(500).json({ message: 'Server error' }); }
});

app.get('/api/products/:id/reviews', async (req, res) => {
    try {
        const result = await db.query(
            `SELECT r.id, r.rating, r.body, r.created_at,
              u.name AS user_name,
              u.avatar_url AS avatar_url
       FROM reviews r JOIN users u ON u.id = r.buyer_id
       WHERE r.product_id = $1
       ORDER BY r.created_at DESC LIMIT 20`,
            [req.params.id]
        );
        res.json({ reviews: result.rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body, date: r.created_at, userName: r.user_name, avatar_url: r.avatar_url })) });
    } catch { res.status(500).json({ reviews: [] }); }
});

// ── CART (server-side optional, client uses localStorage) ─
function normalizeSellerProduct(row) {
    const sellerCurrency = normalizeCurrencyCode(row.seller_currency) || 'USD';
    const archivedAt = row.archived_at ?? null;
    const archiveExpiresAt = row.archive_expires_at ?? null;
    const purgedAt = row.purged_at ?? null;
    const canRestore = Boolean(
        archivedAt &&
        !purgedAt &&
        archiveExpiresAt &&
        new Date(archiveExpiresAt).getTime() > Date.now()
    );
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
        condition: row.condition ?? 'NEW',
        conditionNote: row.condition_note ?? null,
        price: parseFloat(row.price ?? 0),
        originalPrice: row.original_price === null ? null : parseFloat(row.original_price),
        sellerCurrency,
        sellerPrice: row.seller_price === null || row.seller_price === undefined
            ? parseFloat(row.price ?? 0)
            : parseFloat(row.seller_price),
        sellerOriginalPrice:
            row.seller_original_price === null || row.seller_original_price === undefined
                ? (row.original_price === null ? null : parseFloat(row.original_price))
                : parseFloat(row.seller_original_price),
        discount: row.discount == null ? null : parseInt(row.discount, 10),
        stock: parseInt(row.stock ?? 0, 10),
        images: Array.isArray(row.images) ? row.images : [],
        specs: normalizeProductTextList(row.specs, []),
        variants: normalizeProductTextList(row.variants, []),
        escrowFee: parseFloat(row.escrow_fee ?? 0),
        isActive: Boolean(row.is_active),
        avgRating: parseFloat(row.avg_rating ?? 0),
        reviewCount: parseInt(row.review_count ?? 0, 10),
        salesCount: parseInt(row.sales_count ?? 0, 10),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        archivedAt,
        archiveExpiresAt,
        purgedAt,
        isArchived: Boolean(archivedAt),
        canRestore,
    };
}

// Seller onboarding
app.post('/api/seller/activate', auth, async (req, res) => {
    const nextSellerType = 'business';
    try {
        const existing = await getUserById(req.user.id);
        if (!existing) return res.status(404).json({ message: 'User not found' });

        if (String(existing.role).toLowerCase() === 'admin') {
            return res.json({ token: signToken(existing), user: existing });
        }

        const merged = {
            ...existing,
            role: 'seller',
            seller_type: nextSellerType,
        };
        const onboarding = evaluateSellerQualification(merged);
        const result = await db.query(
            `UPDATE users
       SET role='seller',
           seller_type=$2,
           seller_onboarding_step=$3,
           seller_onboarding_completed=$4,
           seller_can_sell=$5
       WHERE id=$1
       RETURNING ${USER_PUBLIC_SELECT}`,
            [
                req.user.id,
                nextSellerType,
                onboarding.step,
                onboarding.completed,
                onboarding.canSell,
            ]
        );
        const user = result.rows[0];
        return res.json({ token: signToken(user), user, onboarding: evaluateSellerQualification(user) });
    } catch (err) {
        console.error('[SellerActivate]', formatError(err));
        const mapped = mapDbError(err, 'Failed to activate seller account');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

// Seller dashboard
app.get('/api/seller/dashboard', auth, requireSellerType('business'), async (req, res) => {
    try {
        const rangeCandidate = parseInt(req.query?.range ?? '14', 10);
        const rangeDays = [7, 14, 30, 365].includes(rangeCandidate) ? rangeCandidate : 14;
        const monthsBack = rangeDays >= 365 ? 11 : 5;

        const [
            metricsRes,
            ordersRes,
            productCategoryRes,
            orderTrendRes,
            orderStatusRes,
            lowStockRes,
            revenueTrendRes,
            completedMonthlyRes,
        ] = await Promise.all([
            db.query(
                `SELECT
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND purged_at IS NULL AND archived_at IS NULL) AS total_products,
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND is_active=true AND purged_at IS NULL AND archived_at IS NULL) AS active_products,
          (SELECT COUNT(*)::int FROM products WHERE seller_id=$1 AND is_active=true AND stock <= 5 AND purged_at IS NULL AND archived_at IS NULL) AS low_stock_products,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status IN ('PAYMENT_HELD','CONFIRMED','PROCESSING','SHIPPED','OUT_FOR_DELIVERY')) AS active_orders,
          (SELECT COUNT(DISTINCT o.id)::int
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status='COMPLETED') AS completed_orders,
          (SELECT COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2)
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id=$1
              AND o.status='COMPLETED') AS gross_revenue`,
                [req.user.id]
            ),
            db.query(
                `SELECT o.id, o.status, o.total, o.created_at,
                b.name AS buyer_name,
                SUM(oi.quantity)::int AS item_count,
                COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_subtotal
           FROM orders o
           JOIN order_items oi ON oi.order_id = o.id
           JOIN users b ON b.id = o.buyer_id
          WHERE oi.seller_id = $1
          GROUP BY o.id, b.name
          ORDER BY o.created_at DESC
          LIMIT 8`,
                [req.user.id]
            ),
            db.query(
                `SELECT
                  COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS label,
                  COUNT(*)::int AS value
             FROM products
            WHERE seller_id = $1
              AND purged_at IS NULL
              AND archived_at IS NULL
            GROUP BY COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized')
            ORDER BY value DESC, label ASC
            LIMIT 8`,
                [req.user.id]
            ),
            db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY day
            ORDER BY day`,
                [req.user.id, rangeDays]
            ),
            db.query(
                `SELECT
                  o.status AS label,
                  COUNT(DISTINCT o.id)::int AS value
             FROM orders o
             JOIN order_items oi ON oi.order_id = o.id
            WHERE oi.seller_id = $1
            GROUP BY o.status
            ORDER BY value DESC, label ASC`,
                [req.user.id]
            ),
            db.query(
                `SELECT
                  name AS label,
                  category,
                  stock::int AS value
             FROM products
            WHERE seller_id = $1
              AND is_active = true
              AND stock <= 5
              AND purged_at IS NULL
              AND archived_at IS NULL
            ORDER BY stock ASC, name ASC
            LIMIT 8`,
                [req.user.id]
            ),
            db.query(
                `SELECT
                  TO_CHAR(day::date, 'Mon DD') AS label,
                  COALESCE(SUM(CASE WHEN oi.id IS NOT NULL AND o.status = 'COMPLETED' THEN oi.quantity * oi.price ELSE 0 END), 0)::numeric(14,2) AS value
             FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS day
             LEFT JOIN orders o ON o.created_at >= day AND o.created_at < day + INTERVAL '1 day'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY day
            ORDER BY day`,
                [req.user.id, rangeDays]
            ),
            db.query(
                `SELECT
                  TO_CHAR(month::date, 'Mon') AS label,
                  COUNT(DISTINCT CASE WHEN oi.id IS NOT NULL THEN o.id END)::int AS value
             FROM generate_series(DATE_TRUNC('month', CURRENT_DATE) - ($2::int) * INTERVAL '1 month', DATE_TRUNC('month', CURRENT_DATE), INTERVAL '1 month') AS month
             LEFT JOIN orders o
               ON o.created_at >= month
              AND o.created_at < month + INTERVAL '1 month'
              AND o.status = 'COMPLETED'
             LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.seller_id = $1
            GROUP BY month
            ORDER BY month`,
                [req.user.id, monthsBack]
            ),
        ]);

        const metrics = metricsRes.rows[0] ?? {};
        const numericRows = (rows) => rows.map((row) => ({
            label: row.label,
            value: parseFloat(row.value ?? 0),
            category: row.category ?? undefined,
        }));

        return res.json({
            metrics: {
                totalProducts: parseInt(metrics.total_products ?? 0, 10),
                activeProducts: parseInt(metrics.active_products ?? 0, 10),
                lowStockProducts: parseInt(metrics.low_stock_products ?? 0, 10),
                activeOrders: parseInt(metrics.active_orders ?? 0, 10),
                completedOrders: parseInt(metrics.completed_orders ?? 0, 10),
                grossRevenue: parseFloat(metrics.gross_revenue ?? 0),
            },
            recentOrders: ordersRes.rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                created_at: row.created_at,
                buyer_name: row.buyer_name,
                item_count: parseInt(row.item_count ?? 0, 10),
                seller_subtotal: parseFloat(row.seller_subtotal ?? 0),
            })),
            charts: {
                productsByCategory: numericRows(productCategoryRes.rows),
                ordersByDay: numericRows(orderTrendRes.rows),
                ordersByStatus: numericRows(orderStatusRes.rows),
                lowStockProducts: numericRows(lowStockRes.rows),
                revenueByDay: numericRows(revenueTrendRes.rows),
                completedOrdersByMonth: numericRows(completedMonthlyRes.rows),
            },
        });
    } catch (err) {
        console.error('[SellerDashboard]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller dashboard' });
    }
});

// Seller products
app.get('/api/seller/products', auth, requireSellerType('business'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT *
       FROM products
       WHERE seller_id = $1
         AND purged_at IS NULL
       ORDER BY
         CASE WHEN archived_at IS NULL THEN 0 ELSE 1 END,
         updated_at DESC,
         created_at DESC`,
            [req.user.id]
        );
        return res.json({ products: result.rows.map(normalizeSellerProduct) });
    } catch (err) {
        console.error('[SellerProductsList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller products' });
    }
});

app.post(
    '/api/seller/products/photos',
    auth,
    requireSellerType('business'),
    requireQualifiedSeller,
    async (req, res) => {
        await handleProductPhotoUpload(req, res, 'business');
    }
);

app.post('/api/seller/products', auth, requireSellerType('business'), requireQualifiedSeller, async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const description = req.body?.description === undefined ? null : String(req.body.description).trim() || null;
    const category = String(req.body?.category ?? 'Furniture').trim() || 'Furniture';
    const sellerCurrency = normalizeCurrencyCode(req.body?.sellerCurrency ?? req.user?.preferred_currency ?? 'USD') || 'USD';
    const stock = toInteger(req.body?.stock, Number.NaN);
    const escrowFee = toMoney(req.body?.escrowFee, 2.5);
    const images = normalizeImageUrls(req.body?.images);
    const specs = normalizeProductTextList(req.body?.specsText ?? req.body?.specs, []);
    const variants = normalizeProductTextList(req.body?.variantsText ?? req.body?.variants, []);
    const isActive = toBoolean(req.body?.isActive, true);
    const conditionNote = sanitizeText(req.body?.conditionNote, 120);

    let sellerOriginalPrice = null;
    if (req.body?.originalPrice !== undefined && req.body?.originalPrice !== null && req.body?.originalPrice !== '') {
        sellerOriginalPrice = toMoney(req.body?.originalPrice, Number.NaN);
    }

    const discount = toDiscountPercent(req.body?.discount);
    const sellerPrice = calculateDiscountedSellerPrice(sellerOriginalPrice, discount);

    if (!name) return res.status(400).json({ message: 'Product name is required' });
    if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ message: 'Stock must be a non-negative integer' });
    if (!Number.isFinite(escrowFee) || escrowFee < 0) return res.status(400).json({ message: 'Escrow fee must be a valid non-negative number' });
    if (images.length > MAX_PRODUCT_IMAGES) {
        return res.status(400).json({ message: `You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.` });
    }
    if (!Number.isFinite(sellerOriginalPrice) || sellerOriginalPrice < 0) {
        return res.status(400).json({ message: 'Original price is required and must be a valid non-negative number' });
    }
    if (discount !== null && (!Number.isInteger(discount) || discount < 0 || discount > 100)) {
        return res.status(400).json({ message: 'Discount must be between 0 and 100' });
    }
    if (!Number.isFinite(sellerPrice) || sellerPrice < 0 || sellerPrice > sellerOriginalPrice) {
        return res.status(400).json({ message: 'Calculated price is invalid for the original price and discount' });
    }

    try {
        const ratesResult = await getBaseExchangeRates();
        const rates = ratesResult?.rates ?? { PHP: 1 };
        const price = toMoney(convertAmountToBase(sellerPrice, sellerCurrency, rates), Number.NaN);
        let originalPrice = null;
        if (sellerOriginalPrice !== null) {
            originalPrice = toMoney(convertAmountToBase(sellerOriginalPrice, sellerCurrency, rates), Number.NaN);
        }

        if (!Number.isFinite(price) || price < 0) {
            return res.status(400).json({ message: `Unsupported listing currency: ${sellerCurrency}` });
        }
        if (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice < 0)) {
            return res.status(400).json({ message: `Unsupported listing currency: ${sellerCurrency}` });
        }

        const result = await db.query(
            `INSERT INTO products (
          id, seller_id, name, description, category, condition, condition_note,
          price, original_price, seller_currency, seller_price, seller_original_price, discount,
          stock, images, specs, variants, escrow_fee, is_active
       ) VALUES ($1,$2,$3,$4,$5,'NEW',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18)
       RETURNING *`,
            [
                uuid(),
                req.user.id,
                name,
                description,
                category,
                conditionNote,
                price,
                originalPrice,
                sellerCurrency,
                sellerPrice,
                sellerOriginalPrice,
                discount,
                stock,
                images,
                JSON.stringify(specs),
                JSON.stringify(variants),
                escrowFee,
                isActive,
            ]
        );
        return res.status(201).json({ product: normalizeSellerProduct(result.rows[0]) });
    } catch (err) {
        console.error('[SellerProductsCreate]', formatError(err));
        return res.status(500).json({ message: 'Failed to create product' });
    }
});

app.put('/api/seller/products/:id', auth, requireSellerType('business'), requireQualifiedSeller, async (req, res) => {
    try {
        const existingRes = await db.query(
            'SELECT * FROM products WHERE id=$1 AND seller_id=$2 AND archived_at IS NULL AND purged_at IS NULL',
            [req.params.id, req.user.id]
        );
        if (!existingRes.rows.length) return res.status(404).json({ message: 'Product not found' });

        const existing = existingRes.rows[0];
        const name = req.body?.name === undefined ? existing.name : String(req.body.name).trim();
        const description = req.body?.description === undefined
            ? existing.description
            : (String(req.body.description).trim() || null);
        const category = req.body?.category === undefined
            ? existing.category
            : (String(req.body.category).trim() || 'Furniture');
        const sellerCurrency = req.body?.sellerCurrency === undefined
            ? (normalizeCurrencyCode(existing.seller_currency) || 'USD')
            : (normalizeCurrencyCode(req.body.sellerCurrency) || 'USD');
        const stock = req.body?.stock === undefined ? toInteger(existing.stock, 0) : toInteger(req.body.stock, Number.NaN);
        const escrowFee = req.body?.escrowFee === undefined ? toMoney(existing.escrow_fee, 2.5) : toMoney(req.body.escrowFee, Number.NaN);
        const images = req.body?.images === undefined
            ? normalizeImageUrls(existing.images)
            : normalizeImageUrls(req.body.images);
        const specs = req.body?.specs === undefined && req.body?.specsText === undefined
            ? normalizeProductTextList(existing.specs, [])
            : normalizeProductTextList(req.body.specsText ?? req.body.specs, []);
        const variants = req.body?.variants === undefined && req.body?.variantsText === undefined
            ? normalizeProductTextList(existing.variants, [])
            : normalizeProductTextList(req.body.variantsText ?? req.body.variants, []);
        const isActive = req.body?.isActive === undefined ? Boolean(existing.is_active) : toBoolean(req.body.isActive, true);
        const conditionNote = req.body?.conditionNote === undefined
            ? sanitizeText(existing.condition_note, 120)
            : sanitizeText(req.body.conditionNote, 120);

        let sellerOriginalPrice = existing.seller_original_price ?? existing.original_price;
        if (req.body?.originalPrice !== undefined) {
            if (req.body.originalPrice === null || req.body.originalPrice === '') {
                sellerOriginalPrice = null;
            } else {
                sellerOriginalPrice = toMoney(req.body.originalPrice, Number.NaN);
            }
        }

        const discount = req.body?.discount === undefined ? existing.discount : toDiscountPercent(req.body.discount);

        if (!name) return res.status(400).json({ message: 'Product name is required' });
        if (!Number.isInteger(stock) || stock < 0) return res.status(400).json({ message: 'Stock must be a non-negative integer' });
        if (!Number.isFinite(escrowFee) || escrowFee < 0) return res.status(400).json({ message: 'Escrow fee must be a valid non-negative number' });
        if (images.length > MAX_PRODUCT_IMAGES) {
            return res.status(400).json({ message: `You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.` });
        }

        const normalizedSellerOriginalPrice = sellerOriginalPrice === null ? null : toMoney(sellerOriginalPrice, Number.NaN);
        if (!Number.isFinite(normalizedSellerOriginalPrice) || normalizedSellerOriginalPrice < 0) {
            return res.status(400).json({ message: 'Original price is required and must be a valid non-negative number' });
        }
        if (discount !== null && (!Number.isInteger(discount) || discount < 0 || discount > 100)) {
            return res.status(400).json({ message: 'Discount must be between 0 and 100' });
        }
        const sellerPrice = calculateDiscountedSellerPrice(normalizedSellerOriginalPrice, discount);
        if (!Number.isFinite(sellerPrice) || sellerPrice < 0 || sellerPrice > normalizedSellerOriginalPrice) {
            return res.status(400).json({ message: 'Calculated price is invalid for the original price and discount' });
        }

        const ratesResult = await getBaseExchangeRates();
        const rates = ratesResult?.rates ?? { PHP: 1 };
        const price = toMoney(convertAmountToBase(sellerPrice, sellerCurrency, rates), Number.NaN);
        const normalizedOriginalPrice = normalizedSellerOriginalPrice === null
            ? null
            : toMoney(convertAmountToBase(normalizedSellerOriginalPrice, sellerCurrency, rates), Number.NaN);
        if (!Number.isFinite(price) || price < 0) {
            return res.status(400).json({ message: `Unsupported listing currency: ${sellerCurrency}` });
        }
        if (normalizedOriginalPrice !== null && (!Number.isFinite(normalizedOriginalPrice) || normalizedOriginalPrice < 0)) {
            return res.status(400).json({ message: `Unsupported listing currency: ${sellerCurrency}` });
        }

        const result = await db.query(
            `UPDATE products
         SET name=$1,
             description=$2,
             category=$3,
             condition='NEW',
             condition_note=$4,
             price=$5,
             original_price=$6,
             seller_currency=$7,
             seller_price=$8,
             seller_original_price=$9,
             discount=$10,
             stock=$11,
             images=$12,
             specs=$13::jsonb,
             variants=$14::jsonb,
             escrow_fee=$15,
             is_active=$16
       WHERE id=$17
         AND seller_id=$18
         AND archived_at IS NULL
         AND purged_at IS NULL
       RETURNING *`,
            [
                name,
                description,
                category,
                conditionNote,
                price,
                normalizedOriginalPrice,
                sellerCurrency,
                sellerPrice,
                normalizedSellerOriginalPrice,
                discount,
                stock,
                images,
                JSON.stringify(specs),
                JSON.stringify(variants),
                escrowFee,
                isActive,
                req.params.id,
                req.user.id,
            ]
        );
        return res.json({ product: normalizeSellerProduct(result.rows[0]) });
    } catch (err) {
        console.error('[SellerProductsUpdate]', formatError(err));
        return res.status(500).json({ message: 'Failed to update product' });
    }
});

app.patch('/api/seller/products/:id/active', auth, requireSellerType('business'), requireQualifiedSeller, async (req, res) => {
    const isActive = toBoolean(req.body?.isActive, true);
    try {
        const result = await db.query(
            'UPDATE products SET is_active=$1 WHERE id=$2 AND seller_id=$3 AND archived_at IS NULL AND purged_at IS NULL RETURNING *',
            [isActive, req.params.id, req.user.id]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'Product not found' });
        return res.json({ product: normalizeSellerProduct(result.rows[0]) });
    } catch (err) {
        console.error('[SellerProductsActive]', formatError(err));
        return res.status(500).json({ message: 'Failed to update product visibility' });
    }
});

app.delete('/api/seller/products/:id', auth, requireSellerType('business'), requireQualifiedSeller, async (req, res) => {
    try {
        const archiveExpiresAt = getProductArchiveExpiryDate();
        const result = await db.query(
            `UPDATE products
                SET archived_at = NOW(),
                    archive_expires_at = $1,
                    is_active = FALSE
              WHERE id = $2
                AND seller_id = $3
                AND archived_at IS NULL
                AND purged_at IS NULL
              RETURNING *`,
            [archiveExpiresAt, req.params.id, req.user.id]
        );
        if (!result.rows.length) {
            return res.status(404).json({ message: 'Product not found or already archived' });
        }
        return res.json({
            product: normalizeSellerProduct(result.rows[0]),
            message: `Product archived. It will be permanently deleted after ${PRODUCT_ARCHIVE_GRACE_DAYS} days.`,
        });
    } catch (err) {
        console.error('[SellerProductsArchive]', formatError(err));
        return res.status(500).json({ message: 'Failed to archive product' });
    }
});

app.post('/api/seller/products/:id/restore', auth, requireSellerType('business'), requireQualifiedSeller, async (req, res) => {
    try {
        const result = await db.query(
            `UPDATE products
                SET archived_at = NULL,
                    archive_expires_at = NULL,
                    is_active = TRUE
              WHERE id = $1
                AND seller_id = $2
                AND archived_at IS NOT NULL
                AND purged_at IS NULL
                AND archive_expires_at > NOW()
              RETURNING *`,
            [req.params.id, req.user.id]
        );
        if (!result.rows.length) {
            return res.status(404).json({ message: 'Archived product not found or restore window expired' });
        }
        return res.json({
            product: normalizeSellerProduct(result.rows[0]),
            message: 'Product restored successfully.',
        });
    } catch (err) {
        console.error('[SellerProductsRestore]', formatError(err));
        return res.status(500).json({ message: 'Failed to restore product' });
    }
});

// Seller orders
app.get('/api/seller/orders', auth, requireSellerType('business'), async (req, res) => {
    const { status } = req.query;
    const where = ['oi.seller_id = $1'];
    const params = [req.user.id];
    if (status) {
        where.push('o.status = $2');
        params.push(String(status));
    }

    try {
        const result = await db.query(
            `SELECT
          o.id,
          o.status,
          o.total,
          o.created_at,
          o.updated_at,
          o.shipping_address,
          b.name AS buyer_name,
          b.email AS buyer_email,
          b.phone AS buyer_phone,
          SUM(oi.quantity)::int AS total_items,
          COALESCE(SUM(oi.quantity * oi.price), 0)::numeric(14,2) AS seller_subtotal,
          json_agg(
            json_build_object(
              'id', oi.id,
              'product_id', oi.product_id,
              'name', p.name,
              'images', p.images,
              'quantity', oi.quantity,
              'price', oi.price
            )
            ORDER BY oi.created_at
          ) AS items
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       JOIN users b ON b.id = o.buyer_id
       WHERE ${where.join(' AND ')}
       GROUP BY o.id, b.name, b.email, b.phone
       ORDER BY o.created_at DESC`,
            params
        );

        return res.json({
            orders: result.rows.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                created_at: row.created_at,
                updated_at: row.updated_at,
                shipping_address: row.shipping_address,
                buyer_name: row.buyer_name,
                buyer_email: row.buyer_email,
                buyer_phone: row.buyer_phone,
                total_items: parseInt(row.total_items ?? 0, 10),
                seller_subtotal: parseFloat(row.seller_subtotal ?? 0),
                items: Array.isArray(row.items) ? row.items : [],
            })),
        });
    } catch (err) {
        console.error('[SellerOrdersList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller orders' });
    }
});

app.patch('/api/seller/orders/:id/status', auth, requireSellerType('business'), async (req, res) => {
    const status = String(req.body?.status ?? '').trim().toUpperCase();
    const note = String(req.body?.note ?? '').trim();

    if (status !== 'CONFIRMED') {
        return res.status(400).json({
            message: 'Sellers can only confirm orders. Logistics & Fulfillment handles later status updates.',
        });
    }

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const ownershipRes = await client.query(
            `SELECT
          COUNT(*)::int AS item_count,
          COUNT(DISTINCT seller_id)::int AS seller_count,
          BOOL_OR(seller_id = $2) AS has_access
       FROM order_items
       WHERE order_id = $1`,
            [req.params.id, req.user.id]
        );
        const ownership = ownershipRes.rows[0];

        if (!ownership?.item_count) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        if (!ownership.has_access) {
            await client.query('ROLLBACK');
            return res.status(403).json({ message: 'You do not have access to this order' });
        }
        if (ownership.seller_count > 1) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'This order has multiple sellers and requires admin handling' });
        }

        const orderRes = await client.query('SELECT id, status FROM orders WHERE id=$1', [req.params.id]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const currentStatus = String(orderRes.rows[0].status ?? '').toUpperCase();
        if (currentStatus === 'CONFIRMED') {
            await client.query('COMMIT');
            return res.json({ success: true, status: 'CONFIRMED' });
        }
        if (!['PENDING', 'PAYMENT_HELD'].includes(currentStatus)) {
            await client.query('ROLLBACK');
            return res.status(400).json({
                message: 'This order has already moved beyond seller confirmation. Logistics & Fulfillment must handle the next status.',
            });
        }

        await client.query('UPDATE orders SET status=$1, updated_at=NOW() WHERE id=$2', [status, req.params.id]);
        await appendOrderTrackingEvent(client, {
            orderId: req.params.id,
            status,
            note: note || `Seller updated order status to ${status.replaceAll('_', ' ')}`,
        });

        await client.query('COMMIT');
        io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status });
        return res.json({ success: true, status });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[SellerOrdersStatus]', formatError(err));
        return res.status(500).json({ message: 'Failed to update order status' });
    } finally {
        client.release();
    }
});

app.get('/api/seller/wallet', auth, requireSellerType('business'), async (req, res) => {
    try {
        const wallet = await loadSellerWallet(req.user.id);
        return res.json({ wallet: wallet ?? { sellerId: req.user.id, availableBalance: 0, heldBalance: 0, releasedBalance: 0, refundedBalance: 0 } });
    } catch (err) {
        console.error('[SellerWallet]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller wallet' });
    }
});

app.get('/api/seller/escrow', auth, requireSellerType('business'), async (req, res) => {
    try {
        const wallet = await loadSellerWallet(req.user.id);
        const pendingSettlements = await loadSellerPendingSettlements(req.user.id);
        const activity = await loadSellerEscrowActivity(req.user.id, { limit: 25 });
        return res.json({
            wallet: wallet ?? { sellerId: req.user.id, availableBalance: 0, heldBalance: 0, releasedBalance: 0, refundedBalance: 0 },
            pendingSettlements: pendingSettlements.map((row) => ({
                orderId: row.order_id,
                amount: normalizeMoney(row.amount),
                expectedReleaseDate: row.expected_release_at,
                status: row.financial_state,
                orderStatus: row.order_status,
                updatedAt: row.updated_at,
                estimatedDeliveryDate: row.estimated_delivery_date,
                settlementStatus: row.settlement_status,
            })),
            recentActivity: activity.map(normalizeEscrowLedgerRow),
        });
    } catch (err) {
        console.error('[SellerEscrow]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller escrow' });
    }
});

app.get('/api/seller/escrow/transactions', auth, requireSellerType('business'), async (req, res) => {
    try {
        const transactions = await loadSellerEscrowActivity(req.user.id, req.query);
        return res.json({ transactions: transactions.map(normalizeEscrowLedgerRow) });
    } catch (err) {
        console.error('[SellerEscrowTransactions]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow transactions' });
    }
});

app.get('/api/seller/escrow/settlements', auth, requireSellerType('business'), async (req, res) => {
    try {
        const settlements = await loadAdminSettlements({ ...req.query, sellerId: req.user.id });
        return res.json({ settlements });
    } catch (err) {
        console.error('[SellerEscrowSettlements]', formatError(err));
        return res.status(500).json({ message: 'Failed to load settlements' });
    }
});

app.get('/api/seller/reports/escrow', auth, requireSellerType('business'), async (req, res) => {
    try {
        const report = await loadSellerEscrowReports(req.user.id, String(req.query.month ?? '').trim());
        return res.json({ report });
    } catch (err) {
        console.error('[SellerEscrowReports]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow report' });
    }
});

// Seller customers
app.get('/api/seller/customers', auth, requireSellerType('business'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT 
                u.id, 
                u.name, 
                u.email, 
                u.phone, 
                u.avatar_url, 
                COUNT(o.id)::int AS orders_count, 
                SUM(oi.price * oi.quantity)::numeric(12,2) AS total_spent, 
                MAX(o.created_at) AS last_order_date
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            JOIN users u ON u.id = o.buyer_id
            WHERE oi.seller_id = $1
            GROUP BY u.id, u.name, u.email, u.phone, u.avatar_url
            ORDER BY last_order_date DESC`,
            [req.user.id]
        );

        return res.json({
            customers: result.rows.map((row) => ({
                id: row.id,
                name: row.name,
                email: row.email,
                phone: row.phone,
                avatarUrl: row.avatar_url,
                ordersCount: parseInt(row.orders_count ?? 0, 10),
                totalSpent: parseFloat(row.total_spent ?? 0),
                lastOrderDate: row.last_order_date,
            })),
        });
    } catch (err) {
        console.error('[SellerCustomersList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller customers' });
    }
});

// Seller product reviews
app.get('/api/seller/reviews', auth, requireSellerType('business'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT 
                r.id, 
                r.rating, 
                r.body, 
                r.created_at, 
                p.name AS product_name, 
                p.id AS product_id, 
                u.name AS buyer_name, 
                u.avatar_url AS buyer_avatar
            FROM reviews r
            JOIN products p ON p.id = r.product_id
            JOIN users u ON u.id = r.buyer_id
            WHERE p.seller_id = $1
            ORDER BY r.created_at DESC`,
            [req.user.id]
        );

        return res.json({
            reviews: result.rows.map((row) => ({
                id: row.id,
                rating: parseInt(row.rating ?? 0, 10),
                body: row.body,
                createdAt: row.created_at,
                productName: row.product_name,
                productId: row.product_id,
                buyerName: row.buyer_name,
                buyerAvatar: row.buyer_avatar,
            })),
        });
    } catch (err) {
        console.error('[SellerReviewsList]', formatError(err));
        return res.status(500).json({ message: 'Failed to load seller reviews' });
    }
});

// Seller messages
app.get('/api/seller/messages/conversations', auth, requireSellerType('business'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT
          c.id,
          c.product_id,
          c.updated_at,
          u.name AS buyer_name,
          u.email AS buyer_email,
          u.avatar_url AS buyer_avatar_url,
          p.name AS product_name,
          p.images AS product_images,
          (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
          (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
          (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
       FROM conversations c
       JOIN users u ON u.id = c.buyer_id
       JOIN products p ON p.id = c.product_id
       WHERE c.seller_id = $1
       ORDER BY c.updated_at DESC`,
            [req.user.id]
        );
        return res.json({ conversations: result.rows });
    } catch (err) {
        console.error('[SellerMessagesList]', formatError(err));
        return res.status(500).json({ conversations: [] });
    }
});

app.get('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), async (req, res) => {
    try {
        const accessRes = await db.query(
            'SELECT id FROM conversations WHERE id=$1 AND seller_id=$2',
            [req.params.id, req.user.id]
        );
        if (!accessRes.rows.length) return res.status(404).json({ message: 'Conversation not found' });

        const result = await db.query(
            `SELECT
          m.id,
          m.sender_id,
          m.content,
          m.edited_at,
          m.deleted_at,
          m.created_at,
          CASE WHEN m.sender_id = $2 THEN 'seller' ELSE 'buyer' END AS sender_role,
          u.avatar_url AS sender_avatar_url,
          u.name AS sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = $1
       ORDER BY m.created_at ASC
       LIMIT 200`,
            [req.params.id, req.user.id]
        );

        await db.query(
            'UPDATE messages SET is_read=true WHERE conversation_id=$1 AND sender_id!=$2',
            [req.params.id, req.user.id]
        );
        return res.json({ messages: result.rows });
    } catch (err) {
        console.error('[SellerMessagesDetail]', formatError(err));
        return res.status(500).json({ messages: [] });
    }
});

app.post('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), async (req, res) => {
    const content = String(req.body?.content ?? '').trim();
    if (!content) return res.status(400).json({ message: 'Message cannot be empty' });

    try {
        const accessRes = await db.query(
            'SELECT id FROM conversations WHERE id=$1 AND seller_id=$2',
            [req.params.id, req.user.id]
        );
        if (!accessRes.rows.length) return res.status(404).json({ message: 'Conversation not found' });

        const msgId = uuid();
        const result = await db.query(
            `INSERT INTO messages (id, conversation_id, sender_id, content)
         VALUES ($1, $2, $3, $4)
         RETURNING id, conversation_id, sender_id, content, created_at`,
            [msgId, req.params.id, req.user.id, content]
        );

        await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [req.params.id]);

        const msg = result.rows[0];
        io.to(`conv:${req.params.id}`).emit('message:received', {
            ...msg,
            senderRole: resolveSenderRole(req.user),
            conversationId: req.params.id,
        });

        return res.status(201).json({ message: msg });
    } catch (err) {
        console.error('[SellerMessagesSend]', formatError(err));
        return res.status(500).json({ message: 'Failed to send message' });
    }
});

app.get('/api/cart', auth, requireBuyerAccount, (req, res) => res.json({ items: [] }));

// ── ORDERS ────────────────────────────────────────────────
app.get('/api/orders', auth, requireBuyerAccount, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT o.id, o.status, o.total, o.created_at,
              json_agg(json_build_object('name', p.name)) AS items
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       WHERE o.buyer_id = $1
       GROUP BY o.id ORDER BY o.created_at DESC`,
            [req.user.id]
        );
        res.json({ orders: result.rows });
    } catch { res.status(500).json({ orders: [] }); }
});

app.get('/api/orders/:id', auth, requireBuyerAccount, async (req, res) => {
    try {
        const [orderRes, itemsRes, trackingRes] = await Promise.all([
            db.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [req.params.id, req.user.id]),
            db.query(
                `SELECT oi.*, p.name, p.images, 
                 CASE 
                   WHEN u.seller_can_sell = TRUE 
                    AND u.seller_type = 'business' 
                    AND TRIM(u.store_name) != '' 
                    AND u.store_name IS NOT NULL
                   THEN u.store_name
                   ELSE u.name
                 END AS seller_name
         FROM order_items oi JOIN products p ON p.id=oi.product_id JOIN users u ON u.id=p.seller_id
         WHERE oi.order_id=$1`, [req.params.id]
            ),
            db.query('SELECT * FROM order_tracking WHERE order_id=$1 ORDER BY created_at ASC', [req.params.id]),
        ]);
        if (!orderRes.rows.length) return res.status(404).json({ message: 'Order not found' });
        const order = orderRes.rows[0];
        order.items = itemsRes.rows;
        order.tracking = trackingRes.rows;
        res.json({ order });
    } catch { res.status(500).json({ message: 'Server error' }); }
});

app.get('/api/orders/:id/escrow', auth, requireBuyerAccount, async (req, res) => {
    try {
        const orderRes = await db.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [req.params.id, req.user.id]);
        if (!orderRes.rows.length) return res.status(404).json({ message: 'Order not found' });
        const payments = await db.query(
            `SELECT ep.*,
                    sw.available_balance,
                    sw.held_balance,
                    sw.released_balance,
                    sw.refunded_balance
               FROM escrow_payments ep
               LEFT JOIN seller_wallets sw ON sw.seller_id = ep.seller_id
              WHERE ep.order_id = $1
              ORDER BY ep.created_at ASC`,
            [req.params.id]
        );
        const releases = await db.query(
            `SELECT *
               FROM settlement_releases
              WHERE order_id = $1
              ORDER BY created_at DESC`,
            [req.params.id]
        );
        return res.json({
            escrow: {
                orderId: req.params.id,
                protected: true,
                payments: payments.rows.map((row) => ({
                    id: row.id,
                    sellerId: row.seller_id,
                    amount: normalizeMoney(row.amount),
                    refundedAmount: normalizeMoney(row.refunded_amount),
                    financialState: row.financial_state,
                    availableBalance: normalizeMoney(row.available_balance),
                    heldBalance: normalizeMoney(row.held_balance),
                    releasedBalance: normalizeMoney(row.released_balance),
                    refundedBalance: normalizeMoney(row.refunded_balance),
                    createdAt: row.created_at,
                    updatedAt: row.updated_at,
                })),
                settlements: releases.rows.map((row) => ({
                    id: row.id,
                    sellerId: row.seller_id,
                    amount: normalizeMoney(row.amount),
                    releaseMethod: row.release_method,
                    status: row.status,
                    releasedAt: row.released_at,
                    createdAt: row.created_at,
                })),
            },
        });
    } catch (err) {
        console.error('[BuyerEscrow]', formatError(err));
        return res.status(500).json({ message: 'Failed to load escrow details' });
    }
});

app.get('/api/orders/:id/tracking-map', auth, requireBuyerAccount, async (req, res) => {
    try {
        const orderRes = await db.query(
            'SELECT id, status, shipping_address FROM orders WHERE id = $1 AND buyer_id = $2',
            [req.params.id, req.user.id]
        );
        const order = orderRes.rows[0];
        if (!order) return res.status(404).json({ message: 'Order not found' });

        const [locationRes, fallbackTrackingRes] = await Promise.all([
            db.query(
                `SELECT id, status, label, latitude, longitude, created_at
                   FROM order_tracking_locations
                  WHERE order_id = $1
                  ORDER BY created_at ASC`,
                [req.params.id]
            ),
            db.query(
                `SELECT id, status, note, created_at
                   FROM order_tracking
                  WHERE order_id = $1
                  ORDER BY created_at ASC`,
                [req.params.id]
            ),
        ]);

        let points = locationRes.rows.map((row) => ({
            id: row.id,
            status: row.status,
            label: row.label || row.status,
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
            createdAt: row.created_at,
        }));

        if (!points.length) {
            points = fallbackTrackingRes.rows.map((row) => {
                const synthetic = buildSyntheticTrackingPoint(req.params.id, row.status, row.note);
                return {
                    id: row.id,
                    status: row.status,
                    label: synthetic.label,
                    latitude: synthetic.latitude,
                    longitude: synthetic.longitude,
                    createdAt: row.created_at,
                };
            });
        }

        const latestPoint = points[points.length - 1] ?? null;
        return res.json({
            trackingMap: {
                orderId: order.id,
                currentStatus: order.status,
                latestPoint,
                points,
                count: points.length,
            },
        });
    } catch (err) {
        console.error('[OrderTrackingMap]', formatError(err));
        return res.status(500).json({ message: 'Failed to load delivery tracking map.' });
    }
});

app.post('/api/orders', auth, requireBuyerAccount, async (req, res) => {
    const { items, shippingAddress, paymentMethod } = req.body;
    if (!items?.length) return res.status(400).json({ message: 'Order must have at least one item' });
    const normalizedPaymentMethod = normalizeOrderPaymentMethod(paymentMethod);
    if (!normalizedPaymentMethod) {
        return res.status(400).json({ message: 'Payment method must be Card Payment, Bank Account, E-wallet, or Cash on Delivery (COD).' });
    }

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        // Calculate total
        const productIds = items.map((i) => i.productId);
        const productsRes = await client.query(
            'SELECT * FROM products WHERE id = ANY($1) AND is_active = true AND archived_at IS NULL AND purged_at IS NULL',
            [productIds]
        );
        const productsMap = Object.fromEntries(productsRes.rows.map((p) => [p.id, p]));

        let subtotal = 0, escrowFee = 0;
        for (const item of items) {
            const p = productsMap[item.productId];
            if (!p) throw new Error(`Product ${item.productId} not found`);
            if (p.stock < item.quantity) throw new Error(`Insufficient stock for ${p.name}`);
            // Use seller_price (local currency) instead of price (USD)
            const itemUnitPrice = parseFloat(p.seller_price ?? p.price);
            subtotal += itemUnitPrice * item.quantity;
            // escrow_fee is a percentage (e.g., 3.00 = 3%), calculate as percentage of price
            const itemPrice = itemUnitPrice * item.quantity;
            const feePercent = parseFloat(p.escrow_fee ?? 2.5);
            escrowFee += itemPrice * (feePercent / 100);
        }
        const shipping = 0; // Free shipping
        const total = subtotal + shipping + escrowFee;

        const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;
        await client.query(
            `INSERT INTO orders (id, buyer_id, status, subtotal, shipping, escrow_fee, total, shipping_address, payment_method)
       VALUES ($1,$2,'PAYMENT_HELD',$3,$4,$5,$6,$7,$8)`,
            [orderId, req.user.id, subtotal, shipping, escrowFee, total, JSON.stringify(shippingAddress), normalizedPaymentMethod]
        );

        for (const item of items) {
            const p = productsMap[item.productId];
            await client.query(
                'INSERT INTO order_items (id,order_id,product_id,seller_id,quantity,price) VALUES ($1,$2,$3,$4,$5,$6)',
                [uuid(), orderId, item.productId, p.seller_id, item.quantity, p.seller_price ?? p.price]
            );
            await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [item.quantity, item.productId]);
        }

        await appendOrderTrackingEvent(client, {
            orderId,
            status: 'PAYMENT_HELD',
            note: 'Payment secured in escrow',
        });

        await recordPaymentHeld(client, { id: orderId, buyer_id: req.user.id }, {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
        });

        await client.query('COMMIT');

        // Notify via socket
        io.to(`order:${orderId}`).emit('order:updated', { orderId, status: 'PAYMENT_HELD' });

        res.status(201).json({ orderId, total, status: 'PAYMENT_HELD' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[CreateOrder]', err.message);
        res.status(400).json({ message: err.message ?? 'Failed to create order' });
    } finally {
        client.release();
    }
});

app.post('/api/orders/:id/confirm-receipt', auth, requireBuyerAccount, async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query(
            'SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [req.params.id, req.user.id]
        );
        if (!orderRes.rows.length) return res.status(404).json({ message: 'Order not found' });
        const order = orderRes.rows[0];
        if (!['DELIVERED', 'HANDOVER_VERIFIED'].includes(order.status))
            return res.status(400).json({ message: 'Order is not in a deliverable state' });

        await releaseOrderEscrow(client, order, 'MANUAL', {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
        });
        await client.query('UPDATE orders SET status=$1, updated_at=NOW() WHERE id=$2', ['COMPLETED', req.params.id]);
        await appendOrderTrackingEvent(client, {
            orderId: req.params.id,
            status: 'COMPLETED',
            note: 'Buyer confirmed receipt. Funds released to seller.',
        });
        await client.query('COMMIT');

        io.to(`order:${req.params.id}`).emit('order:updated', { orderId: req.params.id, status: 'COMPLETED' });
        res.json({ success: true, status: 'COMPLETED' });
    } catch {
        await client.query('ROLLBACK');
        res.status(500).json({ message: 'Server error' });
    } finally { client.release(); }
});

// ── DISPUTES (PHASE 4) ──────────────────────────────────────────────

// Helper to check if user has access to dispute
const checkDisputeAccess = async (disputeId, userId, role) => {
    const query = role === 'admin' ?
        'SELECT * FROM disputes WHERE id=$1' :
        'SELECT * FROM disputes WHERE id=$1 AND (buyer_id=$2 OR seller_id=$2)';
    const params = role === 'admin' ? [disputeId] : [disputeId, userId];
    const res = await db.query(query, params);
    return res.rows[0];
};

// 1. List Disputes
app.get('/api/disputes', auth, async (req, res) => {
    try {
        let query, params;
        if (req.user.role === 'admin') {
            query = `SELECT d.*, o.total, b.name as buyer_name, s.name as seller_name 
                     FROM disputes d
                     JOIN orders o ON o.id = d.order_id
                     JOIN users b ON b.id = d.buyer_id
                     JOIN users s ON s.id = d.seller_id
                     ORDER BY d.created_at DESC`;
            params = [];
        } else {
            query = `SELECT d.*, o.total, b.name as buyer_name, s.name as seller_name 
                     FROM disputes d
                     JOIN orders o ON o.id = d.order_id
                     JOIN users b ON b.id = d.buyer_id
                     JOIN users s ON s.id = d.seller_id
                     WHERE d.buyer_id = $1 OR d.seller_id = $1
                     ORDER BY d.created_at DESC`;
            params = [req.user.id];
        }
        const result = await db.query(query, params);
        res.json({ disputes: result.rows });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 2. Create Dispute
app.post('/api/disputes', auth, requireBuyerAccount, async (req, res) => {
    const { orderId, category, description, requestedResolution } = req.body;
    if (!orderId || !category || !description || !requestedResolution)
        return res.status(400).json({ message: 'Missing required fields' });

    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, req.user.id]);
        if (!orderRes.rows.length) return res.status(404).json({ message: 'Order not found' });

        // Find seller from order items
        const oiRes = await client.query('SELECT seller_id FROM order_items WHERE order_id=$1 LIMIT 1', [orderId]);
        const sellerId = oiRes.rows[0].seller_id;

        const disputeId = uuid();
        await client.query(
            `INSERT INTO disputes (id, order_id, buyer_id, seller_id, status, category, description, requested_resolution, seller_response_deadline) 
             VALUES ($1, $2, $3, $4, 'OPEN', $5, $6, $7, NOW() + INTERVAL '72 hours')`,
            [disputeId, orderId, req.user.id, sellerId, category, description, requestedResolution]
        );

        await client.query('UPDATE orders SET status=$1 WHERE id=$2', ['DISPUTED', orderId]);

        // Freeze escrow funds related to order
        await client.query(
            `INSERT INTO escrow_freezes (order_id, seller_id, status, reason, performed_by) 
             VALUES ($1, $2, 'FROZEN', 'Dispute Opened', $3)
             ON CONFLICT (order_id, seller_id) WHERE status = 'FROZEN' DO NOTHING`,
            [orderId, sellerId, req.user.id]
        );
        await client.query(
            `UPDATE escrow_payments SET financial_state = 'FROZEN' WHERE order_id = $1 AND seller_id = $2`,
            [orderId, sellerId]
        );

        // Fraud Detection: Check Repeated Buyer Claims
        const buyerDisputesRes = await client.query('SELECT COUNT(*) FROM disputes WHERE buyer_id=$1', [req.user.id]);
        if (parseInt(buyerDisputesRes.rows[0].count, 10) > 3) {
            await client.query(
                `INSERT INTO buyer_risk_flags (buyer_id, flag_type, severity, description)
                  VALUES ($1, 'REPEATED_CLAIMS', 'HIGH', 'Buyer has opened multiple disputes')`,
                [req.user.id]
            );
        }

        await appendOrderTrackingEvent(client, { orderId, status: 'DISPUTED', note: 'Buyer opened a dispute. Funds frozen.' });
        await client.query('COMMIT');
        res.status(201).json({ disputeId, status: 'OPEN' });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ message: err.message });
    } finally { client.release(); }
});

// 3. Get Dispute Details
app.get('/api/disputes/:id', auth, async (req, res) => {
    try {
        const dispute = await checkDisputeAccess(req.params.id, req.user.id, req.user.role);
        if (!dispute) return res.status(404).json({ message: 'Dispute not found' });

        const evidenceRes = await db.query('SELECT * FROM dispute_evidence WHERE dispute_id=$1', [dispute.id]);
        const messagesRes = await db.query('SELECT m.*, u.name as sender_name FROM dispute_messages m JOIN users u ON u.id=m.sender_id WHERE m.dispute_id=$1 ORDER BY m.created_at ASC', [dispute.id]);
        const statusLogsRes = await db.query('SELECT * FROM dispute_status_logs WHERE dispute_id=$1 ORDER BY created_at ASC', [dispute.id]);
        const resolutionsRes = await db.query('SELECT * FROM dispute_resolutions WHERE dispute_id=$1 ORDER BY created_at DESC', [dispute.id]);
        const appealsRes = await db.query('SELECT * FROM dispute_appeals WHERE dispute_id=$1 ORDER BY created_at DESC', [dispute.id]);

        res.json({
            dispute,
            evidence: evidenceRes.rows,
            messages: messagesRes.rows,
            statusLogs: statusLogsRes.rows,
            resolutions: resolutionsRes.rows,
            appeals: appealsRes.rows
        });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// 3.5. Upload Dispute Evidence
app.post('/api/disputes/:id/evidence', auth, disputeEvidenceUpload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        const dispute = await checkDisputeAccess(req.params.id, req.user.id, req.user.role);
        if (!dispute) return res.status(404).json({ message: 'Dispute not found' });

        const fileKey = `disputes/${dispute.id}/${uuid()}-${req.file.originalname}`;
        const fileUrl = await uploadToS3(req.file.buffer, fileKey, req.file.mimetype);

        await db.query(
            'INSERT INTO dispute_evidence (dispute_id, uploaded_by, file_url, file_type, file_size, s3_key) VALUES ($1, $2, $3, $4, $5, $6)',
            [dispute.id, req.user.id, fileUrl, req.file.mimetype, req.file.size, fileKey]
        );

        res.status(201).json({ message: 'Evidence uploaded successfully', fileUrl });
    } catch (err) { res.status(500).json({ message: err.message }); }
});

// 4. Submit Seller Response
app.post('/api/disputes/:id/response', auth, requireSellerAccount, async (req, res) => {
    const { sellerResponse, note } = req.body;
    try {
        const dispute = await db.query('SELECT * FROM disputes WHERE id=$1 AND seller_id=$2', [req.params.id, req.user.id]);
        if (!dispute.rows.length) return res.status(404).json({ message: 'Dispute not found' });

        await db.query(
            `UPDATE disputes SET seller_response=$1, seller_response_note=$2, status='UNDER_REVIEW', updated_at=NOW() WHERE id=$3`,
            [sellerResponse, note, req.params.id]
        );
        res.json({ message: 'Response submitted' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// 5. Send Dispute Message
app.post('/api/disputes/:id/messages', auth, async (req, res) => {
    const { message, isInternalNote } = req.body;
    try {
        const dispute = await checkDisputeAccess(req.params.id, req.user.id, req.user.role);
        if (!dispute) return res.status(404).json({ message: 'Dispute not found' });

        await db.query(
            'INSERT INTO dispute_messages (dispute_id, sender_id, message, is_internal_note) VALUES ($1, $2, $3, $4)',
            [dispute.id, req.user.id, message, isInternalNote || false]
        );
        res.status(201).json({ message: 'Message sent' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// 6. Resolve Dispute (Admin)
app.post('/api/admin/disputes/:id/resolve', auth, requireRoles('admin'), async (req, res) => {
    const { resolutionType, decisionSummary, refundAmount } = req.body;
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const disputeRes = await client.query('SELECT * FROM disputes WHERE id=$1', [req.params.id]);
        if (!disputeRes.rows.length) return res.status(404).json({ message: 'Dispute not found' });
        const dispute = disputeRes.rows[0];

        const orderRes = await client.query('SELECT * FROM orders WHERE id=$1', [dispute.order_id]);
        if (!orderRes.rows.length) return res.status(404).json({ message: 'Order not found' });
        const order = orderRes.rows[0];

        await client.query(
            `INSERT INTO dispute_resolutions (dispute_id, resolution_type, decision_summary, refund_amount, resolved_by) 
             VALUES ($1, $2, $3, $4, $5)`,
            [dispute.id, resolutionType, decisionSummary, refundAmount || 0, req.user.id]
        );

        await client.query('UPDATE disputes SET status=$1, admin_id=$2, updated_at=NOW() WHERE id=$3', ['RESOLVED', req.user.id, dispute.id]);

        // Escrow handling logic based on resolutionType
        if (resolutionType === 'BUYER_WINS' || resolutionType === 'PARTIAL_SETTLEMENT') {
            // Unfreeze first
            await client.query(`UPDATE escrow_freezes SET status='RESOLVED', resolved_at=NOW(), resolved_by=$1 WHERE order_id=$2 AND seller_id=$3 AND status='FROZEN'`, [req.user.id, dispute.order_id, dispute.seller_id]);

            // Refund
            const rType = resolutionType === 'BUYER_WINS' ? 'FULL' : 'PARTIAL';
            const auditContext = { performedBy: req.user.id, ip: req.ip, userAgent: req.headers['user-agent'], reason: `Dispute Resolved: ${resolutionType}` };
            await refundEscrowPayment(client, order, dispute.seller_id, refundAmount || 0, rType, auditContext);

            await client.query('UPDATE orders SET status=$1 WHERE id=$2', [resolutionType === 'BUYER_WINS' ? 'REFUNDED' : 'COMPLETED', dispute.order_id]);
            await appendOrderTrackingEvent(client, { orderId: order.id, status: resolutionType === 'BUYER_WINS' ? 'REFUNDED' : 'COMPLETED', note: `Dispute Resolved. ${rType} refund issued.` });

            // Trust Score Adjustment: Reduce score for Seller
            await client.query(`UPDATE trust_scores SET dispute_history_score = GREATEST(0, dispute_history_score - 10) WHERE seller_id=$1`, [dispute.seller_id]);
        } else if (resolutionType === 'SELLER_WINS') {
            // Unfreeze
            await client.query(`UPDATE escrow_freezes SET status='RESOLVED', resolved_at=NOW(), resolved_by=$1 WHERE order_id=$2 AND seller_id=$3 AND status='FROZEN'`, [req.user.id, dispute.order_id, dispute.seller_id]);
            // Leave payment in HELD or trigger release (defer to manual release or auto release)
            await client.query('UPDATE orders SET status=$1 WHERE id=$2', ['DELIVERED', dispute.order_id]);
            await appendOrderTrackingEvent(client, { orderId: order.id, status: 'DELIVERED', note: 'Dispute resolved in favor of seller. Funds unfrozen.' });

            // Trust Score Adjustment: Positive impact for Seller
            await client.query(`UPDATE trust_scores SET dispute_history_score = LEAST(100, dispute_history_score + 5) WHERE seller_id=$1`, [dispute.seller_id]);
        }

        await client.query('COMMIT');
        res.json({ message: 'Dispute resolved' });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ message: err.message });
    } finally { client.release(); }
});

// 7. Submit Appeal
app.post('/api/disputes/:id/appeal', auth, async (req, res) => {
    const { appealReason, writtenJustification } = req.body;
    if (!appealReason || !writtenJustification) return res.status(400).json({ message: 'Missing appeal requirements' });

    try {
        const dispute = await checkDisputeAccess(req.params.id, req.user.id, req.user.role);
        if (!dispute) return res.status(404).json({ message: 'Dispute not found' });
        if (dispute.status !== 'RESOLVED' && dispute.status !== 'CLOSED') {
            return res.status(400).json({ message: 'Dispute must be resolved or closed to appeal' });
        }

        // Only one appeal per dispute allowed normally
        const existingRes = await db.query('SELECT * FROM dispute_appeals WHERE dispute_id=$1', [dispute.id]);
        if (existingRes.rows.length > 0) return res.status(400).json({ message: 'An appeal has already been submitted for this dispute' });

        await db.query(
            `INSERT INTO dispute_appeals (dispute_id, submitted_by, appeal_reason, written_justification)
             VALUES ($1, $2, $3, $4)`,
            [dispute.id, req.user.id, appealReason, writtenJustification]
        );
        await db.query('UPDATE disputes SET status=$1 WHERE id=$2', ['APPEALED', dispute.id]);

        res.status(201).json({ message: 'Appeal submitted successfully' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// 8. Resolve Appeal (Admin)
app.post('/api/admin/disputes/:id/appeal/resolve', auth, requireRoles('admin'), async (req, res) => {
    const { status, finalDecisionNote } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(status)) return res.status(400).json({ message: 'Invalid status' });

    try {
        const appealRes = await db.query('SELECT * FROM dispute_appeals WHERE dispute_id=$1', [req.params.id]);
        if (!appealRes.rows.length) return res.status(404).json({ message: 'Appeal not found' });

        await db.query(
            `UPDATE dispute_appeals SET status=$1, final_decision_note=$2, reviewed_by=$3, updated_at=NOW() WHERE dispute_id=$4`,
            [status, finalDecisionNote, req.user.id, req.params.id]
        );
        await db.query('UPDATE disputes SET status=$1 WHERE id=$2', ['CLOSED', req.params.id]);

        res.json({ message: 'Appeal resolved' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// ── MESSAGES ──────────────────────────────────────────────
app.post('/api/feedback', auth, async (req, res) => {
    const title = sanitizeText(req.body?.title, 150);
    const category = sanitizeText(req.body?.category, 80);
    const message = sanitizeText(req.body?.message, 3000);

    if (!title) {
        return res.status(400).json({ message: 'Feedback title is required.' });
    }
    if (!message) {
        return res.status(400).json({ message: 'Feedback details are required.' });
    }

    const role = resolveSenderRole(req.user);

    try {
        const result = await db.query(
            `INSERT INTO feedback_entries (id, user_id, role, title, category, message)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, role, title, category, message, status, created_at, updated_at`,
            [uuid(), req.user.id, role, title, category, message]
        );
        const entry = result.rows[0];
        return res.status(201).json({
            feedback: {
                id: entry.id,
                role: entry.role,
                title: entry.title,
                category: entry.category,
                message: entry.message,
                status: entry.status,
                createdAt: entry.created_at,
                updatedAt: entry.updated_at,
            },
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to submit feedback');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.get('/api/feedback/mine', auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT id, role, title, category, message, status, created_at, updated_at
               FROM feedback_entries
              WHERE user_id = $1
              ORDER BY created_at DESC
              LIMIT 200`,
            [req.user.id]
        );
        return res.json({
            feedback: result.rows.map((row) => ({
                id: row.id,
                role: row.role,
                title: row.title,
                category: row.category,
                message: row.message,
                status: row.status,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            })),
        });
    } catch (err) {
        const mapped = mapDbError(err, 'Failed to load feedback');
        return res.status(mapped.status).json({ message: mapped.message });
    }
});

app.get('/api/messages/conversations', auth, requireBuyerAccount, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT c.id, c.product_id, c.updated_at,
              CASE 
                WHEN u.seller_can_sell = TRUE 
                 AND u.seller_type = 'business' 
                 AND TRIM(u.store_name) != '' 
                 AND u.store_name IS NOT NULL
                THEN u.store_name
                ELSE u.name
              END AS seller_name,
              u.is_verified AS seller_verified,
              u.avatar_url AS seller_avatar_url,
              p.name AS product_name,
              (SELECT content FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
              (SELECT COUNT(*) FROM messages WHERE conversation_id=c.id AND sender_id != $1 AND is_read=false)::int AS unread
       FROM conversations c
       JOIN users u ON u.id = c.seller_id
       JOIN products p ON p.id = c.product_id
       WHERE c.buyer_id = $1
       ORDER BY c.updated_at DESC`,
            [req.user.id]
        );
        res.json({ conversations: result.rows });
    } catch { res.status(500).json({ conversations: [] }); }
});

app.post('/api/messages/conversations', auth, requireBuyerAccount, async (req, res) => {
    const { sellerId, productId } = req.body;
    try {
        const exists = await db.query(
            'SELECT id FROM conversations WHERE buyer_id=$1 AND seller_id=$2 AND product_id=$3',
            [req.user.id, sellerId, productId]
        );
        if (exists.rows.length) return res.json({ conversationId: exists.rows[0].id });
        const convId = uuid();
        await db.query(
            'INSERT INTO conversations (id,buyer_id,seller_id,product_id) VALUES ($1,$2,$3,$4)',
            [convId, req.user.id, sellerId, productId]
        );
        res.status(201).json({ conversationId: convId });
    } catch { res.status(500).json({ message: 'Server error' }); }
});

app.get('/api/messages/conversations/:id', auth, requireBuyerAccount, async (req, res) => {
    try {
        const access = await getConversationForUser(req.params.id, req.user.id);
        if (!access) return res.status(404).json({ message: 'Conversation not found' });

        const result = await db.query(
            `SELECT m.id, m.sender_id, m.content, m.edited_at, m.deleted_at, m.created_at,
              CASE WHEN m.sender_id = $2 THEN 'buyer' ELSE 'seller' END AS sender_role,
              u.avatar_url AS sender_avatar_url,
              u.name AS sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = $1
       ORDER BY m.created_at ASC LIMIT 100`,
            [req.params.id, req.user.id]
        );
        // Mark as read
        await db.query(
            'UPDATE messages SET is_read=true WHERE conversation_id=$1 AND sender_id!=$2',
            [req.params.id, req.user.id]
        );
        res.json({ messages: result.rows });
    } catch { res.status(500).json({ messages: [] }); }
});

app.post('/api/messages/conversations/:id', auth, requireBuyerAccount, async (req, res) => {
    const content = String(req.body?.content ?? '').trim();
    if (!content) return res.status(400).json({ message: 'Message cannot be empty' });
    try {
        const access = await getConversationForUser(req.params.id, req.user.id);
        if (!access) return res.status(404).json({ message: 'Conversation not found' });

        const msgId = uuid();
        const result = await db.query(
            `INSERT INTO messages (id,conversation_id,sender_id,content) VALUES ($1,$2,$3,$4)
       RETURNING id,conversation_id,sender_id,content,created_at`,
            [msgId, req.params.id, req.user.id, content]
        );
        const msg = result.rows[0];
        await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [req.params.id]);

        // Broadcast via socket
        io.to(`conv:${req.params.id}`).emit('message:received', {
            ...msg, senderRole: resolveSenderRole(req.user), conversationId: req.params.id,
        });

        res.status(201).json({ message: msg });
    } catch { res.status(500).json({ message: 'Failed to send message' }); }
});

app.post('/api/messages/conversations/:id/attachments', auth, requireBuyerAccount, async (req, res) => {
    messageAttachmentUpload.single('file')(req, res, async (err) => {
        if (err) return res.status(400).json({ message: mapMessageAttachmentError(err) });
        if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

        try {
            const access = await getConversationForUser(req.params.id, req.user.id);
            if (!access) return res.status(404).json({ message: 'Conversation not found' });

            const key = `messages/${req.params.id}/${Date.now()}-${uuid()}`;
            const url = await uploadFile(req.file.buffer, req.file.mimetype, key);
            const mimeType = String(req.file.mimetype || '').toLowerCase();
            const fileName = String(req.file.originalname || 'attachment').trim().slice(0, 180);
            const kind = mimeType.startsWith('image/') ? 'image' : 'file';

            return res.json({
                success: true,
                url,
                fileName,
                mimeType,
                size: Number(req.file.size ?? 0),
                kind,
            });
        } catch (uploadErr) {
            console.error('[MessageAttachmentUpload]', formatError(uploadErr));
            return res.status(500).json({ message: 'Failed to upload attachment' });
        }
    });
});

// ── ADDRESSES ─────────────────────────────────────────────
app.patch('/api/messages/:id', auth, async (req, res) => {
    const content = String(req.body?.content ?? '').trim();
    if (!content) {
        return res.status(400).json({ message: 'Message cannot be empty' });
    }

    try {
        const current = await getMessageForUser(req.params.id, req.user.id);
        if (!current) return res.status(404).json({ message: 'Message not found' });
        if (current.sender_id !== req.user.id) {
            return res.status(403).json({ message: 'You can only edit your own messages' });
        }
        if (current.deleted_at || isDeletedMessagePayload(current.content)) {
            return res.status(409).json({ message: 'Deleted messages cannot be edited' });
        }
        if (!isMessageEditWindowOpen(current.created_at)) {
            return res.status(403).json({
                message: 'Message can only be edited within 7 minutes of sending',
            });
        }

        const updatedRes = await db.query(
            `UPDATE messages
                SET content=$1,
                    edited_at=NOW(),
                    updated_at=NOW()
              WHERE id=$2
              RETURNING id, conversation_id, sender_id, content, created_at, edited_at, deleted_at`,
            [content, req.params.id]
        );

        const updated = updatedRes.rows[0];
        if (!updated) return res.status(404).json({ message: 'Message not found' });

        await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [updated.conversation_id]);

        const payload = {
            id: updated.id,
            conversationId: updated.conversation_id,
            senderId: updated.sender_id,
            senderRole: resolveSenderRole(req.user),
            content: updated.content,
            createdAt: updated.created_at,
            editedAt: updated.edited_at,
            deletedAt: updated.deleted_at,
        };

        io.to(`conv:${updated.conversation_id}`).emit('message:updated', payload);
        return res.json({ message: payload });
    } catch (err) {
        console.error('[MessagesEdit]', formatError(err));
        return res.status(500).json({ message: 'Failed to edit message' });
    }
});

app.delete('/api/messages/:id', auth, async (req, res) => {
    try {
        const current = await getMessageForUser(req.params.id, req.user.id);
        if (!current) return res.status(404).json({ message: 'Message not found' });
        if (current.sender_id !== req.user.id) {
            return res.status(403).json({ message: 'You can only delete your own messages' });
        }
        if (current.deleted_at || isDeletedMessagePayload(current.content)) {
            return res.status(409).json({ message: 'Message is already deleted' });
        }
        if (!isMessageEditWindowOpen(current.created_at)) {
            return res.status(403).json({
                message: 'Message can only be deleted within 7 minutes of sending',
            });
        }

        const deletedRes = await db.query(
            `UPDATE messages
                SET content=$1,
                    deleted_at=NOW(),
                    updated_at=NOW()
              WHERE id=$2
              RETURNING id, conversation_id, sender_id, content, created_at, edited_at, deleted_at`,
            [buildDeletedMessagePayload(), req.params.id]
        );

        const deleted = deletedRes.rows[0];
        if (!deleted) return res.status(404).json({ message: 'Message not found' });

        await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [deleted.conversation_id]);

        const payload = {
            id: deleted.id,
            conversationId: deleted.conversation_id,
            senderId: deleted.sender_id,
            senderRole: resolveSenderRole(req.user),
            content: deleted.content,
            createdAt: deleted.created_at,
            editedAt: deleted.edited_at,
            deletedAt: deleted.deleted_at,
        };

        io.to(`conv:${deleted.conversation_id}`).emit('message:updated', payload);
        return res.json({ message: payload });
    } catch (err) {
        console.error('[MessagesDelete]', formatError(err));
        return res.status(500).json({ message: 'Failed to delete message' });
    }
});
app.get('/api/addresses', auth, requireBuyerAccount, async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM addresses WHERE user_id=$1 ORDER BY is_default DESC', [req.user.id]);
        res.json({ addresses: result.rows });
    } catch { res.status(500).json({ addresses: [] }); }
});

app.post('/api/addresses', auth, requireBuyerAccount, async (req, res) => {
    const { fullName, phone, line1, line2, city, province, zip, country, isDefault } = req.body;
    try {
        if (isDefault) await db.query('UPDATE addresses SET is_default=false WHERE user_id=$1', [req.user.id]);
        const result = await db.query(
            `INSERT INTO addresses (id,user_id,full_name,phone,line1,line2,city,province,zip,country,is_default)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [uuid(), req.user.id, fullName, phone, line1, line2, city, province, zip, country ?? 'Philippines', isDefault ?? false]
        );
        res.status(201).json({ address: result.rows[0] });
    } catch { res.status(500).json({ message: 'Failed to save address' }); }
});

app.put('/api/addresses/:id', auth, requireBuyerAccount, async (req, res) => {
    const { fullName, phone, line1, line2, city, province, zip, country } = req.body;
    try {
        const result = await db.query(
            'UPDATE addresses SET full_name=$1,phone=$2,line1=$3,line2=$4,city=$5,province=$6,zip=$7,country=$8 WHERE id=$9 AND user_id=$10 RETURNING *',
            [fullName, phone, line1, line2, city, province, zip, country, req.params.id, req.user.id]
        );
        res.json({ address: result.rows[0] });
    } catch { res.status(500).json({ message: 'Failed to update address' }); }
});

app.delete('/api/addresses/:id', auth, requireBuyerAccount, async (req, res) => {
    try {
        await db.query('DELETE FROM addresses WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
        res.json({ success: true });
    } catch { res.status(500).json({ message: 'Failed to delete address' }); }
});

// ── PAYMENTS (Stripe Escrow) ──────────────────────────────
app.post('/api/payments/intent', auth, requireBuyerAccount, async (req, res) => {
    const { orderId } = req.body;
    try {
        const order = await db.query(
            'SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, req.user.id]
        );
        if (!order.rows.length) return res.status(404).json({ message: 'Order not found' });
        const o = order.rows[0];
        if (stripe) {
            const intent = await stripe.paymentIntents.create({
                amount: Math.round(parseFloat(o.total) * 100),
                currency: 'usd',
                metadata: { orderId, buyerId: req.user.id },
                automatic_payment_methods: { enabled: true },
            });
            await db.query('UPDATE orders SET payment_intent_id=$1 WHERE id=$2', [intent.id, orderId]);
            res.json({ clientSecret: intent.client_secret, amount: parseFloat(o.total) });
        } else {
            res.json({ clientSecret: `pi_mock_${uuid()}_secret_${uuid()}`, amount: parseFloat(o.total), mock: true });
        }
    } catch (err) {
        console.error('[Stripe]', err.message);
        res.status(500).json({ message: 'Payment setup failed' });
    }
});

app.post('/api/payments/confirm', auth, requireBuyerAccount, async (req, res) => {
    const { paymentIntentId, orderId } = req.body;
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const orderRes = await client.query('SELECT * FROM orders WHERE id=$1 AND buyer_id=$2', [orderId, req.user.id]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const order = orderRes.rows[0];
        await client.query(
            "UPDATE orders SET status='PAYMENT_HELD', payment_intent_id=$1, updated_at=NOW() WHERE id=$2 AND buyer_id=$3",
            [paymentIntentId, orderId, req.user.id]
        );
        await recordPaymentHeld(client, order, {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
        });
        await appendOrderTrackingEvent(client, {
            orderId,
            status: 'PAYMENT_HELD',
            note: 'Payment secured in escrow',
        });
        await client.query('COMMIT');
        res.json({ success: true, status: 'PAYMENT_HELD' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[PaymentsConfirm]', formatError(err));
        res.status(500).json({ message: 'Failed to confirm payment' });
    } finally { client.release(); }
});

app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
    if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.json({ received: true });
    try {
        const event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
        if (event.type === 'payment_intent.succeeded') {
            const { orderId } = event.data.object.metadata ?? {};
            if (orderId) {
                const client = await db.connect();
                try {
                    await client.query('BEGIN');
                    const orderRes = await client.query('SELECT * FROM orders WHERE id=$1', [orderId]);
                    const order = orderRes.rows[0];
                    if (order) {
                        await client.query("UPDATE orders SET status='PAYMENT_HELD', updated_at=NOW() WHERE id=$1 AND status='PENDING'", [orderId]);
                        await recordPaymentHeld(client, order, {
                            performedBy: null,
                            ip: null,
                            userAgent: 'stripe-webhook',
                        });
                    }
                    await client.query('COMMIT');
                } catch (err) {
                    await client.query('ROLLBACK');
                    console.error('[StripeWebhookEscrow]', formatError(err));
                } finally {
                    client.release();
                }
            }
        }
        res.json({ received: true });
    } catch (err) { res.status(400).json({ message: err.message }); }
});

// ── FILE UPLOADS (AWS S3 or local fallback) ───────────────

async function uploadFile(buffer, mimetype, key) {
    if (!AWS) {
        const uploadDir = require('path').join(__dirname, 'public_uploads');
        require('fs').mkdirSync(uploadDir, { recursive: true });
        const ext = mimetype.split('/')[1] || 'bin';
        const fname = `${key.replace(/\//g, '_')}.${ext}`;
        require('fs').writeFileSync(require('path').join(uploadDir, fname), buffer);
        return `/public_uploads/${fname}`;
    }
    const s3 = new AWS.S3();
    const result = await s3.upload({ Bucket: process.env.AWS_S3_BUCKET, Key: key, Body: buffer, ContentType: mimetype }).promise();
    return result.Location;
}

app.post('/api/orders/:id/evidence', auth, requireBuyerAccount, upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    try {
        const order = await db.query('SELECT id FROM orders WHERE id=$1 AND buyer_id=$2', [req.params.id, req.user.id]);
        if (!order.rows.length) return res.status(404).json({ message: 'Order not found' });
        const key = `evidence/${req.params.id}/${uuid()}`;
        const url = await uploadFile(req.file.buffer, req.file.mimetype, key);
        const isVideo = req.file.mimetype.startsWith('video/');
        await db.query(
            'INSERT INTO evidence_files (id,order_id,uploader_id,file_url,file_type,s3_key) VALUES ($1,$2,$3,$4,$5,$6)',
            [uuid(), req.params.id, req.user.id, url, isVideo ? 'video' : 'image', key]
        );
        res.json({ success: true, url, type: isVideo ? 'video' : 'image' });
    } catch (err) { console.error('[Upload]', err.message); res.status(500).json({ message: 'Upload failed' }); }
});

app.get('/api/evidence/:orderId', auth, requireBuyerAccount, async (req, res) => {
    try {
        const files = await db.query('SELECT * FROM evidence_files WHERE order_id=$1 ORDER BY created_at DESC', [req.params.orderId]);
        res.json({ files: files.rows });
    } catch { res.status(500).json({ message: 'Failed to fetch evidence' }); }
});

// ── QR CODE VERIFICATION ──────────────────────────────────
app.get('/api/orders/:id/qr', auth, requireBuyerAccount, async (req, res) => {
    try {
        const order = await db.query('SELECT id,buyer_id,status FROM orders WHERE id=$1 AND buyer_id=$2', [req.params.id, req.user.id]);
        if (!order.rows.length) return res.status(404).json({ message: 'Order not found' });
        const cacheKey = `qr:${req.params.id}`;
        const cached = await redis.get(cacheKey);
        if (cached) return res.json({ qrData: cached, orderId: req.params.id });
        const payload = JSON.stringify({ orderId: req.params.id, buyerId: req.user.id, ts: Date.now() });
        const qrData = Buffer.from(payload).toString('base64');
        await redis.setex(cacheKey, 3600, qrData);
        res.json({ qrData, orderId: req.params.id });
    } catch { res.status(500).json({ message: 'QR generation failed' }); }
});

app.post('/api/orders/verify-qr', auth, requireBuyerAccount, async (req, res) => {
    const { qrPayload } = req.body;
    let decoded;
    try {
        decoded = JSON.parse(Buffer.from(qrPayload, 'base64').toString());
    } catch {
        return res.status(400).json({ message: 'Invalid QR payload' });
    }
    const { orderId } = decoded ?? {};
    if (!orderId) return res.status(400).json({ message: 'Invalid QR payload' });

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        // Lock the order row for the duration of the release to prevent
        // concurrent QR scans / status updates from double-releasing escrow.
        const orderRes = await client.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [orderId]);
        if (!orderRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Order not found' });
        }
        const order = orderRes.rows[0];
        if (!['DELIVERED', 'OUT_FOR_DELIVERY', 'SHIPPED'].includes(order.status)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: `Cannot verify order in status: ${order.status}` });
        }

        await client.query("UPDATE orders SET status='HANDOVER_VERIFIED',updated_at=NOW() WHERE id=$1", [orderId]);
        const updatedOrder = { ...order, status: 'HANDOVER_VERIFIED' };

        await releaseOrderEscrow(client, updatedOrder, 'MANUAL', {
            performedBy: req.user.id,
            ip: req.ip,
            userAgent: req.get('user-agent'),
        });

        await appendOrderTrackingEvent(client, {
            orderId,
            status: 'HANDOVER_VERIFIED',
            note: 'Verified via QR scan',
        });

        await client.query('COMMIT');

        io.to(`order:${orderId}`).emit('order:updated', { orderId, status: 'HANDOVER_VERIFIED' });
        await redis.del(`qr:${orderId}`);
        res.json({ success: true, status: 'HANDOVER_VERIFIED', orderId });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('[VerifyQR]', formatError(err));
        res.status(500).json({ message: 'QR verification failed' });
    } finally {
        client.release();
    }
});

// PATCH addresses default
app.patch('/api/addresses/:id/default', auth, requireBuyerAccount, async (req, res) => {
    try {
        await db.query('UPDATE addresses SET is_default=FALSE WHERE user_id=$1', [req.user.id]);
        await db.query('UPDATE addresses SET is_default=TRUE WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
        res.json({ success: true });
    } catch { res.status(500).json({ message: 'Failed to set default' }); }
});

app.use('/public_uploads', require('express').static(require('path').join(__dirname, 'public_uploads')));

if (SERVE_STATIC_BUILD) {
    const distDir = path.join(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
        app.use(express.static(distDir));
        app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)|\/public_uploads(?:\/|$)).*/, (_, res) => {
            res.sendFile(indexPath);
        });
    } else {
        console.warn('[Web] ⚠ SERVE_STATIC_BUILD is enabled but dist/index.html was not found');
    }
}

// ── Trading Market Routes ────────────────────────────────────

// ── 3.1 GET /api/trading/posts — browse with filters and search ──
app.get('/api/trading/posts', async (req, res) => {
    const { category, min_price, max_price, location, fulfillment_method, q } = req.query;
    const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
    const limit = 20;
    const offset = (page - 1) * limit;

    const conditions = ["tp.status = 'active'"];
    const filterParams = [];
    let idx = 1;

    if (category) { conditions.push('tp.category = $' + idx++); filterParams.push(category); }
    if (min_price !== undefined && min_price !== '') { conditions.push('tp.price >= $' + idx++); filterParams.push(parseFloat(min_price)); }
    if (max_price !== undefined && max_price !== '') { conditions.push('tp.price <= $' + idx++); filterParams.push(parseFloat(max_price)); }
    if (location) { conditions.push('tp.location ILIKE $' + idx++); filterParams.push('%' + location + '%'); }
    if (fulfillment_method) { conditions.push('tp.fulfillment_method = $' + idx++); filterParams.push(fulfillment_method); }
    if (q) {
        const p = '$' + idx++;
        conditions.push('(tp.title ILIKE ' + p + ' OR tp.description ILIKE ' + p + ' OR tp.brand ILIKE ' + p + ')');
        filterParams.push('%' + q + '%');
    }

    const where = conditions.join(' AND ');
    const limitIdx = idx++;
    const offsetIdx = idx;
    const params = [...filterParams, limit, offset];

    try {
        const [countResult, result] = await Promise.all([
            db.query(
                'SELECT COUNT(*) FROM trading_posts tp WHERE ' + where,
                filterParams
            ),
            db.query(
                'SELECT tp.id, tp.title, tp.price, tp.currency, tp.condition, tp.category,' +
                ' tp.location, tp.fulfillment_method, tp.payment_method, tp.is_trade_open,' +
                ' tp.images[1] AS primary_image, tp.seller_id, tp.status, tp.created_at,' +
                ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
                ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
                ' WHERE ' + where +
                ' ORDER BY tp.created_at DESC' +
                ' LIMIT $' + limitIdx + ' OFFSET $' + offsetIdx,
                params
            ),
        ]);
        const total = parseInt(countResult.rows[0].count, 10);
        const totalPages = Math.ceil(total / limit);
        res.json({ posts: result.rows, total, page, totalPages });
    } catch (err) {
        console.error('[GET /api/trading/posts]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch trading posts' });
    }
});

// ── 4.1 POST /api/trading/posts/media — upload photos and video ──
const TRADING_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const TRADING_VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'];
const TRADING_PHOTO_MAX_BYTES = 10 * 1024 * 1024;  // 10 MB
const TRADING_VIDEO_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

const tradingMediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TRADING_VIDEO_MAX_BYTES, files: 11 }, // up to 10 photos + 1 video
    fileFilter: (_, file, cb) => {
        const allowed = [...TRADING_PHOTO_MIME_TYPES, ...TRADING_VIDEO_MIME_TYPES];
        cb(null, allowed.includes(file.mimetype));
    },
});

app.post('/api/trading/posts/media', auth, tradingMediaUpload.array('files', 11), async (req, res) => {
    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ message: 'No files uploaded.' });
    }

    // Validate each file individually
    for (const file of req.files) {
        const isPhoto = TRADING_PHOTO_MIME_TYPES.includes(file.mimetype);
        const isVideo = TRADING_VIDEO_MIME_TYPES.includes(file.mimetype);

        if (!isPhoto && !isVideo) {
            return res.status(400).json({ message: 'Unsupported format. Accepted formats: JPEG, PNG, WebP.' });
        }

        if (isPhoto && file.size > TRADING_PHOTO_MAX_BYTES) {
            return res.status(400).json({ message: 'File exceeds the 10 MB limit.' });
        }

        if (isVideo && file.size > TRADING_VIDEO_MAX_BYTES) {
            return res.status(400).json({ message: 'File exceeds the 100 MB limit.' });
        }
    }

    try {
        const urls = await Promise.all(
            req.files.map((file) => {
                const isVideo = TRADING_VIDEO_MIME_TYPES.includes(file.mimetype);
                const folder = isVideo ? 'trading/videos' : 'trading/photos';
                const key = `${folder}/${uuid()}`;
                return uploadFile(file.buffer, file.mimetype, key);
            })
        );
        res.json({ urls });
    } catch (err) {
        console.error('[POST /api/trading/posts/media]', formatError(err));
        res.status(500).json({ message: 'Media upload failed.' });
    }
});

// ── 3.2 POST /api/trading/posts — create post ────────────
app.post('/api/trading/posts', auth, async (req, res) => {
    const {
        title, description, brand, condition, price, currency,
        location, fulfillment_method, payment_method, category,
        is_trade_open, images, video_url,
    } = req.body;

    try {
        const hasPhoto = await validateTraderProfilePhoto(req.user.id);
        if (!hasPhoto) {
            return res.status(400).json({ message: 'You must upload a real-face profile photo before posting a listing.' });
        }
    } catch (err) {
        console.error('[POST /api/trading/posts] profile check', formatError(err));
        return res.status(500).json({ message: 'Failed to validate profile photo' });
    }

    if (!validateTradingCategory(category)) {
        return res.status(400).json({
            message: "Category '" + category + "' is not permitted. Allowed categories: " + TRADING_PERMITTED_CATEGORIES.join(', '),
        });
    }

    const requiredFields = ['title', 'description', 'condition', 'price', 'location', 'fulfillment_method', 'payment_method', 'category'];
    const missing = requiredFields.filter((f) => {
        const val = req.body[f];
        return val === undefined || val === null || String(val).trim() === '';
    });
    if (!images || !Array.isArray(images) || images.length === 0) missing.push('images');
    if (missing.length > 0) {
        return res.status(400).json({ message: 'Missing required fields', fields: missing });
    }

    if (images.length < 1 || images.length > 10) {
        return res.status(400).json({ message: 'You must upload between 1 and 10 photos.' });
    }

    if (video_url && Array.isArray(video_url) && video_url.length > 1) {
        return res.status(400).json({ message: 'You may upload at most 1 video.' });
    }

    try {
        const result = await db.query(
            'INSERT INTO trading_posts' +
            ' (id, seller_id, title, description, brand, category, condition, price, currency,' +
            '  fulfillment_method, payment_method, location, is_trade_open, images, video_url)' +
            ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)' +
            ' RETURNING *',
            [
                uuid(), req.user.id, title.trim(), description.trim(),
                brand ? brand.trim() : null, category, condition,
                parseFloat(price), currency || 'PHP',
                fulfillment_method, payment_method, location.trim(),
                Boolean(is_trade_open), images,
                video_url || null,
            ]
        );
        res.status(201).json({ post: result.rows[0] });
    } catch (err) {
        console.error('[POST /api/trading/posts]', formatError(err));
        res.status(500).json({ message: 'Failed to create trading post' });
    }
});

// ── 3.3 GET /api/trading/posts/:id — post detail with comments ──
app.get('/api/trading/posts/:id', async (req, res) => {
    try {
        const postResult = await db.query(
            'SELECT tp.*, tp.images[1] AS primary_image,' +
            ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
            ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
            " WHERE tp.id = $1 AND tp.status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];

        const commentsResult = await db.query(
            'SELECT c.id, c.content, c.created_at, c.parent_comment_id,' +
            ' u.name AS author_name, u.avatar_url AS author_avatar_url' +
            ' FROM trading_post_comments c JOIN users u ON u.id = c.author_id' +
            ' WHERE c.post_id = $1 ORDER BY c.created_at ASC',
            [req.params.id]
        );

        const topLevel = [];
        const byId = {};
        for (const row of commentsResult.rows) { byId[row.id] = { ...row, replies: [] }; }
        for (const row of commentsResult.rows) {
            if (row.parent_comment_id) {
                if (byId[row.parent_comment_id]) byId[row.parent_comment_id].replies.push(byId[row.id]);
            } else {
                topLevel.push(byId[row.id]);
            }
        }

        res.json({ post: { ...post, comments: topLevel } });
    } catch (err) {
        console.error('[GET /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch trading post' });
    }
});

// ── 3.4 PUT /api/trading/posts/:id — edit post ───────────
app.put('/api/trading/posts/:id', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT * FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];
        if (post.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to edit this post.' });
        }

        const txResult = await db.query(
            "SELECT id FROM trading_transactions WHERE post_id = $1 AND status IN ('contract_signed', 'awaiting_branch_selection', 'awaiting_payment_method', 'awaiting_fulfillment', 'agreement_completed', 'inspection_pending', 'inspection_passed', 'inspection_failed', 'payment_held', 'completed') LIMIT 1",
            [req.params.id]
        );
        const hasActiveTx = txResult.rows.length > 0;

        const { title, description, condition, price, location, fulfillment_method, payment_method, brand, category, is_trade_open, images, video_url } = req.body;

        if (hasActiveTx) {
            const lockedFields = ['title', 'description', 'condition', 'price'];
            if (lockedFields.some((f) => req.body[f] !== undefined)) {
                return res.status(400).json({
                    message: 'This post is locked during an active transaction. Price and item details cannot be edited.',
                });
            }
        }

        const result = await db.query(
            'UPDATE trading_posts SET' +
            ' title = COALESCE($2, title),' +
            ' description = COALESCE($3, description),' +
            ' condition = COALESCE($4, condition),' +
            ' price = COALESCE($5, price),' +
            ' location = COALESCE($6, location),' +
            ' fulfillment_method = COALESCE($7, fulfillment_method),' +
            ' payment_method = COALESCE($8, payment_method),' +
            ' brand = COALESCE($9, brand),' +
            ' category = COALESCE($10, category),' +
            ' is_trade_open = COALESCE($11, is_trade_open),' +
            ' images = COALESCE($12, images),' +
            ' video_url = COALESCE($13, video_url),' +
            ' updated_at = NOW()' +
            ' WHERE id = $1 RETURNING *',
            [
                req.params.id,
                title !== undefined ? title : null,
                description !== undefined ? description : null,
                condition !== undefined ? condition : null,
                price !== undefined ? parseFloat(price) : null,
                location !== undefined ? location : null,
                fulfillment_method !== undefined ? fulfillment_method : null,
                payment_method !== undefined ? payment_method : null,
                brand !== undefined ? brand : null,
                category !== undefined ? category : null,
                is_trade_open !== undefined ? Boolean(is_trade_open) : null,
                images !== undefined ? images : null,
                video_url !== undefined ? video_url : null,
            ]
        );
        res.json({ post: result.rows[0] });
    } catch (err) {
        console.error('[PUT /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to update trading post' });
    }
});

// ── 3.5 DELETE /api/trading/posts/:id — soft delete ──────
app.delete('/api/trading/posts/:id', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        if (postResult.rows[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to delete this post.' });
        }
        await db.query(
            "UPDATE trading_posts SET status = 'deleted', updated_at = NOW() WHERE id = $1",
            [req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[DELETE /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to delete trading post' });
    }
});

// ── 3.6 PATCH /api/trading/posts/:id/status — mark as sold ──
app.patch('/api/trading/posts/:id/status', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        if (postResult.rows[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to update this post.' });
        }
        const result = await db.query(
            "UPDATE trading_posts SET status = 'sold', updated_at = NOW() WHERE id = $1 RETURNING *",
            [req.params.id]
        );
        res.json({ post: result.rows[0] });
    } catch (err) {
        console.error('[PATCH /api/trading/posts/:id/status]', formatError(err));
        res.status(500).json({ message: 'Failed to update post status' });
    }
});

// ── 3.7 GET /api/trading/my-posts — own posts all statuses ──
app.get('/api/trading/my-posts', auth, async (req, res) => {
    try {
        const result = await db.query(
            'SELECT tp.id, tp.title, tp.price, tp.currency, tp.condition, tp.category,' +
            ' tp.location, tp.fulfillment_method, tp.payment_method, tp.is_trade_open,' +
            ' tp.images[1] AS primary_image, tp.seller_id, tp.status, tp.created_at, tp.updated_at,' +
            ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
            ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
            ' WHERE tp.seller_id = $1 ORDER BY tp.created_at DESC',
            [req.user.id]
        );
        res.json({ posts: result.rows });
    } catch (err) {
        console.error('[GET /api/trading/my-posts]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch your trading posts' });
    }
});
// ── 5.1 POST /api/trading/posts/:id/comments — add comment ──
app.post('/api/trading/posts/:id/comments', auth, async (req, res) => {
    try {
        const { content } = req.body;
        if (!content || !content.trim()) {
            return res.status(400).json({ message: 'Comment cannot be empty.' });
        }

        const postResult = await db.query(
            "SELECT id, seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];

        const commentId = uuid();
        const insertResult = await db.query(
            `INSERT INTO trading_post_comments (id, post_id, author_id, parent_comment_id, content)
             VALUES ($1, $2, $3, NULL, $4)
             RETURNING id, post_id, author_id, parent_comment_id, content, created_at`,
            [commentId, req.params.id, req.user.id, content.trim()]
        );
        const comment = insertResult.rows[0];

        // Fetch author info for the socket payload
        const authorResult = await db.query(
            'SELECT name, avatar_url FROM users WHERE id = $1',
            [req.user.id]
        );
        const author = authorResult.rows[0] ?? {};

        const commentPayload = {
            ...comment,
            author_name: author.name,
            author_avatar_url: author.avatar_url,
        };

        // Emit to seller's personal room
        try {
            io.to(`trading:user:${post.seller_id}`).emit('trading:comment_new', commentPayload);
        } catch (socketErr) {
            console.warn('[Socket] trading:comment_new emit failed:', formatError(socketErr));
        }

        res.status(201).json({ comment: commentPayload });
    } catch (err) {
        console.error('[POST /api/trading/posts/:id/comments]', formatError(err));
        res.status(500).json({ message: 'Failed to add comment.' });
    }
});

// ── 5.2 POST /api/trading/posts/:id/comments/:cid/reply — reply to comment ──
app.post('/api/trading/posts/:id/comments/:cid/reply', auth, async (req, res) => {
    try {
        const { content } = req.body;
        if (!content || !content.trim()) {
            return res.status(400).json({ message: 'Comment cannot be empty.' });
        }

        const postResult = await db.query(
            "SELECT id, seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];

        if (req.user.id !== post.seller_id) {
            return res.status(403).json({ message: 'Only the Trader_Seller can reply to comments.' });
        }

        // Verify parent comment exists and belongs to this post
        const parentResult = await db.query(
            'SELECT id FROM trading_post_comments WHERE id = $1 AND post_id = $2',
            [req.params.cid, req.params.id]
        );
        if (!parentResult.rows.length) {
            return res.status(404).json({ message: 'Parent comment not found.' });
        }

        const replyId = uuid();
        const insertResult = await db.query(
            `INSERT INTO trading_post_comments (id, post_id, author_id, parent_comment_id, content)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, post_id, author_id, parent_comment_id, content, created_at`,
            [replyId, req.params.id, req.user.id, req.params.cid, content.trim()]
        );
        const reply = insertResult.rows[0];

        const authorResult = await db.query(
            'SELECT name, avatar_url FROM users WHERE id = $1',
            [req.user.id]
        );
        const author = authorResult.rows[0] ?? {};

        res.status(201).json({
            comment: {
                ...reply,
                author_name: author.name,
                author_avatar_url: author.avatar_url,
            },
        });
    } catch (err) {
        console.error('[POST /api/trading/posts/:id/comments/:cid/reply]', formatError(err));
        res.status(500).json({ message: 'Failed to add reply.' });
    }
});

// ── 6.1 POST /api/trading/chat — create or resume conversation ──
app.post('/api/trading/chat', auth, async (req, res) => {
    const { post_id } = req.body;
    if (!post_id) return res.status(400).json({ message: 'post_id is required.' });

    try {
        const postResult = await db.query(
            "SELECT id, seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [post_id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];

        // Prevent seller from chatting with themselves
        if (post.seller_id === req.user.id) {
            return res.status(400).json({ message: 'You cannot start a chat on your own post.' });
        }

        // Look up existing conversation
        const existing = await db.query(
            'SELECT id FROM conversations WHERE trading_post_id = $1 AND buyer_id = $2 LIMIT 1',
            [post_id, req.user.id]
        );
        if (existing.rows.length) {
            return res.json({ conversation_id: existing.rows[0].id });
        }

        // Create new conversation
        const convId = uuid();
        await db.query(
            'INSERT INTO conversations (id, buyer_id, seller_id, trading_post_id) VALUES ($1, $2, $3, $4)',
            [convId, req.user.id, post.seller_id, post_id]
        );
        res.status(201).json({ conversation_id: convId });
    } catch (err) {
        console.error('[POST /api/trading/chat]', formatError(err));
        res.status(500).json({ message: 'Failed to start chat.' });
    }
});

// ── 6.1.1 GET /api/trading/conversations — list trader conversations for current user ──
app.get('/api/trading/conversations', auth, async (req, res) => {
    try {
        const sellerNameSql = tradingDisplayNameSql('seller');
        const result = await db.query(
            `SELECT c.id,
                    c.trading_post_id,
                    c.buyer_id,
                    c.seller_id,
                    c.updated_at,
                    tp.title AS post_title,
                    tp.price AS post_price,
                    tp.currency AS post_currency,
                    tp.images[1] AS post_primary_image,
                    CASE
                      WHEN c.buyer_id = $1 THEN ${sellerNameSql}
                      ELSE buyer.name
                    END AS counterpart_name,
                    CASE
                      WHEN c.buyer_id = $1 THEN seller.avatar_url
                      ELSE buyer.avatar_url
                    END AS counterpart_avatar_url,
                    CASE
                      WHEN c.buyer_id = $1 THEN 'seller'
                      ELSE 'buyer'
                    END AS counterpart_role,
                    (SELECT content
                       FROM messages
                      WHERE conversation_id = c.id
                      ORDER BY created_at DESC
                      LIMIT 1) AS last_message,
                    (SELECT created_at
                       FROM messages
                      WHERE conversation_id = c.id
                      ORDER BY created_at DESC
                      LIMIT 1) AS last_at,
                    (SELECT COUNT(*)
                       FROM messages
                      WHERE conversation_id = c.id
                        AND sender_id != $1
                        AND is_read = false)::int AS unread
               FROM conversations c
               JOIN users buyer ON buyer.id = c.buyer_id
               JOIN users seller ON seller.id = c.seller_id
               JOIN trading_posts tp ON tp.id = c.trading_post_id
              WHERE c.trading_post_id IS NOT NULL
                AND (c.buyer_id = $1 OR c.seller_id = $1)
              ORDER BY COALESCE(
                    (SELECT created_at
                       FROM messages
                      WHERE conversation_id = c.id
                      ORDER BY created_at DESC
                      LIMIT 1),
                    c.updated_at
              ) DESC`,
            [req.user.id]
        );

        res.json({ conversations: result.rows });
    } catch (err) {
        console.error('[GET /api/trading/conversations]', formatError(err));
        res.status(500).json({ message: 'Failed to load trader conversations.', conversations: [] });
    }
});

// ── 6.2 GET /api/trading/chat/:conversationId — get messages ──
app.get('/api/trading/chat/:conversationId', auth, async (req, res) => {
    try {
        const sellerNameSql = tradingDisplayNameSql('seller');
        const convResult = await db.query(
            `SELECT c.id,
                    c.buyer_id,
                    c.seller_id,
                    c.trading_post_id,
                    buyer.name AS buyer_name,
                    buyer.avatar_url AS buyer_avatar_url,
                    ${sellerNameSql} AS seller_name,
                    seller.avatar_url AS seller_avatar_url
               FROM conversations c
               JOIN users buyer ON buyer.id = c.buyer_id
               JOIN users seller ON seller.id = c.seller_id
              WHERE c.id = $1`,
            [req.params.conversationId]
        );
        if (!convResult.rows.length) {
            return res.status(404).json({ message: 'Conversation not found.' });
        }
        const conv = convResult.rows[0];
        if (conv.buyer_id !== req.user.id && conv.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You are not a participant in this conversation.' });
        }

        const messagesResult = await db.query(
            'SELECT m.id, m.conversation_id, m.sender_id, m.content, m.created_at,' +
            ' u.name AS sender_name, u.avatar_url AS sender_avatar_url' +
            ' FROM messages m JOIN users u ON u.id = m.sender_id' +
            ' WHERE m.conversation_id = $1 ORDER BY m.created_at ASC',
            [req.params.conversationId]
        );
        const offersResult = await db.query(
            `SELECT id,
                    conversation_id,
                    transaction_id,
                    offered_by,
                    offered_item_title,
                    offered_item_condition,
                    offered_item_description,
                    offered_item_images,
                    status,
                    created_at,
                    updated_at
               FROM trading_trade_offers
              WHERE conversation_id = $1
              ORDER BY created_at ASC`,
            [req.params.conversationId]
        );
        await db.query(
            'UPDATE messages SET is_read = true WHERE conversation_id = $1 AND sender_id != $2',
            [req.params.conversationId, req.user.id]
        );

        let post = null;
        if (conv.trading_post_id) {
            const postResult = await db.query(
                'SELECT id, seller_id, title, description, brand, category, condition, images[1] AS primary_image, price, currency, payment_method, fulfillment_method, location, is_trade_open FROM trading_posts WHERE id = $1',
                [conv.trading_post_id]
            );
            post = postResult.rows[0] ?? null;
        }

        const agreementPayload = await getTradingConversationAgreementPayload(req.params.conversationId);
        const offerMessages = offersResult.rows.map((offer) => ({
            id: `offer-${offer.id}`,
            type: 'trade_offer',
            offer,
            created_at: offer.created_at,
            sender_id: offer.offered_by,
        }));
        const timeline = [...messagesResult.rows, ...offerMessages].sort((a, b) => {
            const aTime = new Date(a.created_at).getTime();
            const bTime = new Date(b.created_at).getTime();
            return aTime - bTime;
        });

        res.json({ conversation: conv, messages: timeline, post, ...agreementPayload });
    } catch (err) {
        console.error('[GET /api/trading/chat/:conversationId]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to fetch chat.' });
    }
});

// ── 6.3 POST /api/trading/chat/:conversationId/message — send message ──
app.post('/api/trading/chat/:conversationId/message', auth, async (req, res) => {
    const content = String(req.body?.content ?? '').trim();
    if (!content) return res.status(400).json({ message: 'Message cannot be empty.' });

    try {
        const convResult = await db.query(
            'SELECT id, buyer_id, seller_id FROM conversations WHERE id = $1',
            [req.params.conversationId]
        );
        if (!convResult.rows.length) {
            return res.status(404).json({ message: 'Conversation not found.' });
        }
        const conv = convResult.rows[0];
        if (conv.buyer_id !== req.user.id && conv.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You are not a participant in this conversation.' });
        }

        const msgId = uuid();
        const result = await db.query(
            'INSERT INTO messages (id, conversation_id, sender_id, content) VALUES ($1, $2, $3, $4)' +
            ' RETURNING id, conversation_id, sender_id, content, created_at',
            [msgId, req.params.conversationId, req.user.id, content]
        );
        await db.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1', [req.params.conversationId]);

        const msg = result.rows[0];
        const senderResult = await db.query('SELECT name, avatar_url FROM users WHERE id = $1', [req.user.id]);
        const sender = senderResult.rows[0] ?? {};
        const payload = { ...msg, sender_name: sender.name, sender_avatar_url: sender.avatar_url };

        try {
            io.to(`trading:chat:${req.params.conversationId}`).emit('trading:message_new', payload);
        } catch (socketErr) {
            console.warn('[Socket] trading:message_new emit failed:', formatError(socketErr));
        }

        res.status(201).json({ message: payload });
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/message]', formatError(err));
        res.status(500).json({ message: 'Failed to send message.' });
    }
});

// ── 6.4 POST /api/trading/chat/:conversationId/offer — submit trade offer ──
app.post('/api/trading/chat/:conversationId/offer', auth, async (req, res) => {
    try {
        const convResult = await db.query(
            'SELECT id, buyer_id, seller_id, trading_post_id FROM conversations WHERE id = $1',
            [req.params.conversationId]
        );
        if (!convResult.rows.length) {
            return res.status(404).json({ message: 'Conversation not found.' });
        }
        const conv = convResult.rows[0];
        if (conv.buyer_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Buyer can submit a trade offer.' });
        }

        const { offered_item_title, offered_item_condition, offered_item_description, offered_item_images } = req.body;
        const images = Array.isArray(offered_item_images) ? offered_item_images : [];
        if (!offered_item_title || !offered_item_condition || !offered_item_description || images.length === 0) {
            return res.status(400).json({ message: 'Trade offer requires: title, condition, description, and at least one photo.' });
        }

        // Look up or create a trading_transaction for this conversation
        let txId;
        const txResult = await db.query(
            'SELECT id FROM trading_transactions WHERE conversation_id = $1 LIMIT 1',
            [req.params.conversationId]
        );
        if (txResult.rows.length) {
            txId = txResult.rows[0].id;
        } else {
            // Get post info for the transaction
            const postResult = await db.query(
                'SELECT id, seller_id FROM trading_posts WHERE id = $1',
                [conv.trading_post_id]
            );
            const post = postResult.rows[0];
            txId = uuid();
            await db.query(
                'INSERT INTO trading_transactions (id, post_id, seller_id, buyer_id, conversation_id, status)' +
                ' VALUES ($1, $2, $3, $4, $5, $6)',
                [txId, conv.trading_post_id, post.seller_id, conv.buyer_id, req.params.conversationId, 'pending']
            );
        }

        const offerId = uuid();
        const offerResult = await db.query(
            'INSERT INTO trading_trade_offers' +
            ' (id, transaction_id, conversation_id, offered_by, offered_item_title, offered_item_condition,' +
            '  offered_item_description, offered_item_images, status)' +
            ' VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)' +
            ' RETURNING *',
            [offerId, txId, req.params.conversationId, req.user.id,
                offered_item_title, offered_item_condition, offered_item_description, images, 'pending']
        );
        const offer = offerResult.rows[0];
        await db.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1', [req.params.conversationId]);

        try {
            io.to(`trading:chat:${req.params.conversationId}`).emit('trading:offer_received', {
                offer,
                conversation_id: req.params.conversationId,
            });
            io.to(`trading:user:${conv.seller_id}`).emit('trading:offer_received', {
                offer,
                conversation_id: req.params.conversationId,
            });
        } catch (socketErr) {
            console.warn('[Socket] trading:offer_received emit failed:', formatError(socketErr));
        }

        res.status(201).json({ offer });
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/offer]', formatError(err));
        res.status(500).json({ message: 'Failed to submit trade offer.' });
    }
});

// ── 6.5 PATCH /api/trading/chat/:conversationId/offer/:offerId — accept/decline offer ──
app.patch('/api/trading/chat/:conversationId/offer/:offerId', auth, async (req, res) => {
    const { accepted } = req.body;
    if (typeof accepted !== 'boolean') {
        return res.status(400).json({ message: 'accepted (boolean) is required.' });
    }

    try {
        const convResult = await db.query(
            'SELECT id, buyer_id, seller_id FROM conversations WHERE id = $1',
            [req.params.conversationId]
        );
        if (!convResult.rows.length) {
            return res.status(404).json({ message: 'Conversation not found.' });
        }
        const conv = convResult.rows[0];
        if (conv.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Seller can accept or decline trade offers.' });
        }

        const offerResult = await db.query(
            'SELECT id, transaction_id FROM trading_trade_offers WHERE id = $1 AND conversation_id = $2',
            [req.params.offerId, req.params.conversationId]
        );
        if (!offerResult.rows.length) {
            return res.status(404).json({ message: 'Trade offer not found.' });
        }
        const offer = offerResult.rows[0];

        const newStatus = accepted ? 'accepted' : 'declined';
        const updatedOffer = await db.query(
            'UPDATE trading_trade_offers SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
            [newStatus, req.params.offerId]
        );
        await db.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1', [req.params.conversationId]);

        if (accepted) {
            // An accepted offer unlocks the contract step, but the traders still
            // need to independently choose the same contract in chat.
            if (offer.transaction_id) {
                await db.query(
                    "UPDATE trading_transactions SET status = 'pending', updated_at = NOW() WHERE id = $1",
                    [offer.transaction_id]
                );
            }
            try {
                io.to(`trading:chat:${req.params.conversationId}`).emit('trading:offer_accepted', {
                    offer: updatedOffer.rows[0],
                    conversation_id: req.params.conversationId,
                });
                io.to(`trading:user:${conv.buyer_id}`).emit('trading:offer_accepted', {
                    offer: updatedOffer.rows[0],
                    conversation_id: req.params.conversationId,
                });
            } catch (socketErr) {
                console.warn('[Socket] trading:offer_accepted emit failed:', formatError(socketErr));
            }
        } else {
            try {
                io.to(`trading:chat:${req.params.conversationId}`).emit('trading:offer_declined', {
                    offer: updatedOffer.rows[0],
                    conversation_id: req.params.conversationId,
                });
                io.to(`trading:user:${conv.buyer_id}`).emit('trading:offer_declined', {
                    offer: updatedOffer.rows[0],
                    conversation_id: req.params.conversationId,
                });
            } catch (socketErr) {
                console.warn('[Socket] trading:offer_declined emit failed:', formatError(socketErr));
            }
        }

        res.json({ offer: updatedOffer.rows[0] });
    } catch (err) {
        console.error('[PATCH /api/trading/chat/:conversationId/offer/:offerId]', formatError(err));
        res.status(500).json({ message: 'Failed to update trade offer.' });
    }
});

// ── 7.2 generateContractPDF helper ───────────────────────
async function generateContractPDF(contractData, contractType) {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({ margin: 50, size: 'A4' });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', async () => {
                try {
                    const buffer = Buffer.concat(chunks);
                    const key = `trading/contracts/${uuid()}.pdf`;
                    const url = await uploadFile(buffer, 'application/pdf', key);
                    resolve(url);
                } catch (err) {
                    reject(err);
                }
            });
            doc.on('error', reject);

            const {
                seller,
                buyer,
                item,
                inspection_period_days,
                inspection_cost_responsibility,
                transaction_date,
            } = contractData;

            const isEscrow = item.payment_method === 'online_escrow';
            const paymentSelectionPending = item.payment_method === 'to_be_selected';
            const isTypeB = contractType === 'B';
            const dateStr = transaction_date
                ? new Date(transaction_date).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
                : new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
            const paymentMethodLabel = paymentSelectionPending
                ? 'To be selected in TrustNest after contract signing'
                : (isEscrow ? 'Online Escrow (TrustNest)' : 'Cash on Meetup');

            // ── Header ──
            doc.fontSize(18).font('Helvetica-Bold').text('TrustNest', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text('Escrow-Based P2P Marketplace', { align: 'center' });
            doc.moveDown(0.5);
            doc.fontSize(14).font('Helvetica-Bold').text(
                isTypeB ? 'DEED OF SALE WITH INSPECTION — CONTRACT B' : 'DEED OF SALE — CONTRACT A',
                { align: 'center' }
            );
            doc.fontSize(10).font('Helvetica').text(`Date: ${dateStr}`, { align: 'center' });
            doc.moveDown(1);

            // ── Party Details ──
            doc.fontSize(12).font('Helvetica-Bold').text('PARTIES');
            doc.moveDown(0.3);
            doc.fontSize(10).font('Helvetica-Bold').text('Trader_Seller:');
            doc.font('Helvetica').text(`Name: ${seller.full_name}`);
            doc.text(`ID Number: ${seller.id_number}`);
            doc.text(`Contact: ${seller.contact}`);
            doc.moveDown(0.5);
            doc.font('Helvetica-Bold').text('Trader_Buyer:');
            doc.font('Helvetica').text(`Name: ${buyer.full_name}`);
            doc.text(`ID Number: ${buyer.id_number}`);
            doc.text(`Contact: ${buyer.contact}`);
            doc.moveDown(1);

            // ── Item Details ──
            doc.fontSize(12).font('Helvetica-Bold').text('ITEM DETAILS');
            doc.moveDown(0.3);
            doc.fontSize(10).font('Helvetica').text(`Title: ${item.title}`);
            if (item.brand) doc.text(`Brand: ${item.brand}`);
            doc.text(`Condition: ${item.condition}`);
            doc.text(`Description: ${item.description}`);
            doc.text(`Purchase Price: PHP ${Number(item.price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`);
            doc.text(`Payment Method: ${paymentMethodLabel}`);
            doc.moveDown(1);

            // ── Clauses ──
            doc.fontSize(12).font('Helvetica-Bold').text('TERMS AND CONDITIONS');
            doc.moveDown(0.5);

            const clause = (num, title, body) => {
                doc.fontSize(10).font('Helvetica-Bold').text(`Clause ${num}: ${title}`);
                doc.font('Helvetica').text(body, { align: 'justify' });
                doc.moveDown(0.7);
            };

            // Clause 1
            clause(1, 'Item Details',
                `The Trader_Seller agrees to sell and the Trader_Buyer agrees to purchase the item described above (the "Item") under the terms set forth in this contract. The Item is identified by its title, brand, condition, and description as stated herein.`
            );

            // Clause 2
            const escrowPaymentText = isEscrow
                ? ` The purchase price shall be held in escrow by TrustNest and released to the Trader_Seller only upon the Trader_Buyer's confirmation of receipt and satisfaction with the Item.`
                : '';
            const paymentTimingText = paymentSelectionPending
                ? 'The payment method shall be selected by the Trader_Buyer through TrustNest after both parties sign this contract.'
                : `Payment shall be made via ${isEscrow ? 'online escrow through TrustNest' : 'cash on meetup'}.${escrowPaymentText}`;
            clause(2, 'Purchase Price and Payment',
                `The agreed purchase price for the Item is PHP ${Number(item.price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}. ${paymentTimingText}`
            );

            // Clause 3
            clause(3, '14-Day Warranty Period',
                `The Trader_Seller warrants that the Item is free from undisclosed defects for a period of fourteen (14) days from the date of delivery or handover to the Trader_Buyer (the "Warranty Period"). Any defect discovered within this period shall be subject to the remedies set forth in Clause 5.`
            );

            if (!isTypeB) {
                // Contract A — Clause 4
                clause(4, "Buyer's Observation Right",
                    `The Trader_Buyer shall have the right to inspect the Item at the time of meetup or delivery. By accepting the Item, the Trader_Buyer acknowledges that the Item is in the condition described herein, subject to the 14-day warranty period.`
                );

                // Contract A — Clause 5
                const escrowRefundText = isEscrow
                    ? ` If a valid defect claim is upheld, TrustNest shall facilitate the refund of the escrowed purchase price to the Trader_Buyer.`
                    : '';
                clause(5, 'Defect Claim and Remedy',
                    `If the Trader_Buyer discovers a defect within the Warranty Period, the Trader_Buyer must notify the Trader_Seller in writing through the TrustNest platform within the Warranty Period. The Trader_Seller shall, at their option, repair, replace, or refund the Item.${escrowRefundText}`
                );
            } else {
                // Contract B — Clause 4 (replaces)
                const inspDays = inspection_period_days || 7;
                clause(4, 'Inspection Option and Timing',
                    `The Trader_Buyer shall have an inspection period of ${inspDays} day(s) from the date of delivery or handover to conduct a thorough inspection of the Item by a qualified third-party inspector. The cost of inspection shall be borne by the ${inspection_cost_responsibility || 'buyer'}. The Trader_Buyer must notify the Trader_Seller of the inspection schedule at least 24 hours in advance.`
                );

                // Contract B — Clause 5
                clause(5, 'Inspection Findings and Remedy',
                    `If the inspection reveals defects not disclosed by the Trader_Seller, the Trader_Buyer may: (a) accept the Item as-is with a negotiated price reduction; (b) require the Trader_Seller to repair the defects within a reasonable time; or (c) cancel the transaction and receive a full refund. The Trader_Seller shall be given the opportunity to respond to the inspection findings within 48 hours.`
                );

                // Contract B — Clause 6
                const escrowInspectionText = isEscrow
                    ? ` Upon submission of the inspection report to both the Trader_Seller and TrustNest, the escrowed funds shall be released or refunded in accordance with the inspection findings and the parties' agreement.`
                    : '';
                clause(6, 'Evidence and Acceptance',
                    `The Trader_Buyer must provide a copy of the inspection report to both the Trader_Seller and TrustNest within the inspection period. Failure to submit the inspection report within the inspection period shall constitute acceptance of the Item in its current condition.${escrowInspectionText}`
                );
            }

            // Clause 6 (A) / 7 (B)
            const timeBarNum = isTypeB ? 7 : 6;
            clause(timeBarNum, 'Time Bar',
                `Any claim arising from this contract must be filed within the Warranty Period. Claims filed after the expiry of the Warranty Period shall be deemed waived and shall not be entertained by either party or TrustNest.`
            );

            // Clause 7 (A) / 8 (B)
            const asIsNum = isTypeB ? 8 : 7;
            clause(asIsNum, 'As-Is and Seller Representations',
                `Except as expressly warranted herein, the Item is sold on an "as-is" basis. The Trader_Seller represents that: (a) they are the lawful owner of the Item; (b) the Item is free from any lien, encumbrance, or third-party claim; and (c) all material defects known to the Trader_Seller have been disclosed.`
            );

            // Clause 8 (A) / 9 (B)
            const breachNum = isTypeB ? 9 : 8;
            clause(breachNum, 'Consequences for Breach and Platform Enforcement',
                `Any party found to be in breach of this contract may be subject to account suspension, negative feedback, and referral to appropriate legal authorities by TrustNest. TrustNest reserves the right to withhold or release escrowed funds in accordance with its dispute resolution policy.`
            );

            // Clause 9 (A) / 10 (B)
            const disputeNum = isTypeB ? 10 : 9;
            clause(disputeNum, 'Dispute Resolution and Jurisdiction (Philippines)',
                `Any dispute arising from this contract shall first be submitted to TrustNest's internal dispute resolution process. If unresolved, the parties agree to submit to the jurisdiction of the appropriate courts of the Republic of the Philippines, in the city or municipality where the transaction took place.`
            );

            // Clause 10 (A) / 11 (B)
            const miscNum = isTypeB ? 11 : 10;
            clause(miscNum, 'Miscellaneous',
                `This contract constitutes the entire agreement between the parties with respect to the subject matter hereof and supersedes all prior negotiations, representations, or agreements. Any amendment to this contract must be made in writing and agreed upon by both parties through the TrustNest platform. If any provision of this contract is found to be invalid or unenforceable, the remaining provisions shall continue in full force and effect.`
            );

            // ── Signature Blocks ──
            doc.addPage();
            doc.fontSize(12).font('Helvetica-Bold').text('SIGNATURES', { align: 'center' });
            doc.moveDown(1);

            const sigBlock = (label) => {
                doc.fontSize(10).font('Helvetica').text(label);
                doc.moveDown(0.3);
                doc.moveTo(doc.x, doc.y).lineTo(doc.x + 200, doc.y).stroke();
                doc.moveDown(0.2);
                doc.text('Signature over Printed Name');
                doc.moveDown(0.3);
                doc.moveTo(doc.x, doc.y).lineTo(doc.x + 200, doc.y).stroke();
                doc.moveDown(0.2);
                doc.text('Date');
                doc.moveDown(1.5);
            };

            sigBlock('Trader_Seller');
            sigBlock('Trader_Buyer');
            sigBlock('Witness 1');
            sigBlock('Witness 2');

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

async function createTradingContractPdfFromRow(transactionRow) {
    const contractData = {
        seller: {
            full_name: transactionRow.seller_name || 'Trader_Seller',
            id_number: transactionRow.seller_id_number || 'N/A',
            contact: transactionRow.seller_contact || 'N/A',
        },
        buyer: {
            full_name: transactionRow.buyer_name || 'Trader_Buyer',
            id_number: transactionRow.buyer_id_number || 'N/A',
            contact: transactionRow.buyer_contact || 'N/A',
        },
        item: {
            title: transactionRow.item_title,
            description: transactionRow.item_description,
            condition: transactionRow.item_condition,
            brand: transactionRow.item_brand,
            price: transactionRow.item_price,
            payment_method: transactionRow.selected_payment_method || 'to_be_selected',
        },
        inspection_period_days: transactionRow.inspection_period_days,
        inspection_cost_responsibility: transactionRow.inspection_cost_responsibility,
        transaction_date: new Date().toISOString(),
    };
    return generateContractPDF(contractData, transactionRow.contract_type || transactionRow.buyer_contract_choice || 'A');
}

// ── 7.3 POST /api/trading/chat/:conversationId/contract — trader picks a contract ──
app.post('/api/trading/chat/:conversationId/contract', auth, async (req, res) => {
    const contractType = String(req.body?.contract_type ?? '').trim().toUpperCase();
    if (!TRADING_CONTRACT_TYPES.has(contractType)) {
        return res.status(400).json({ message: 'contract_type must be either A or B.' });
    }

    try {
        const conversation = await getTradingConversationOrThrow(req.params.conversationId, req.user.id);
        const transaction = await ensureTradingTransactionForConversation(req.params.conversationId);
        const isBuyer = conversation.buyer_id === req.user.id;

        if (transaction.contract_signed_at) {
            return res.status(400).json({ message: 'The contract has already been signed for this conversation.' });
        }
        if (!['pending', 'contract_mismatch'].includes(transaction.status)) {
            return res.status(400).json({ message: `Cannot update the contract from status '${transaction.status}'.` });
        }

        await db.query(
            `UPDATE trading_transactions
                SET ${isBuyer ? 'buyer_contract_choice' : 'seller_contract_choice'} = $1,
                    ${isBuyer ? 'buyer_agreed_at' : 'seller_agreed_at'} = NOW(),
                    updated_at = NOW()
              WHERE id = $2`,
            [contractType, transaction.id]
        );

        const current = await getTradingTransactionRowByConversation(req.params.conversationId);
        if (!current) {
            return res.status(404).json({ message: 'Transaction not found after saving the contract choice.' });
        }

        if (current.buyer_contract_choice && current.seller_contract_choice) {
            if (current.buyer_contract_choice !== current.seller_contract_choice) {
                await db.query(
                    `UPDATE trading_transactions
                        SET contract_type = NULL,
                            contract_signed_at = NULL,
                            contract_pdf_url = NULL,
                            status = 'contract_mismatch',
                            updated_at = NOW()
                      WHERE id = $1`,
                    [current.id]
                );
                const payload = await emitTradingTransactionUpdate(
                    req.params.conversationId,
                    'Contract choices do not match yet. Both traders must choose the same contract.',
                    'error'
                );
                return res.json(payload);
            }

            const matchedType = current.buyer_contract_choice;
            let pdfUrl;
            try {
                pdfUrl = await createTradingContractPdfFromRow({ ...current, contract_type: matchedType });
            } catch (pdfErr) {
                console.error('[createTradingContractPdfFromRow]', formatError(pdfErr));
                return res.status(500).json({ message: 'Contract generation failed. Please try again.' });
            }

            const nextStatus = matchedType === 'B' ? 'awaiting_branch_selection' : 'awaiting_payment_method';
            await db.query(
                `UPDATE trading_transactions
                    SET contract_type = $1,
                        contract_signed_at = NOW(),
                        contract_pdf_url = $2,
                        status = $3,
                        updated_at = NOW()
                  WHERE id = $4`,
                [matchedType, pdfUrl, nextStatus, current.id]
            );

            try {
                await db.query(
                    `INSERT INTO messages (id, conversation_id, sender_id, content, created_at)
                     VALUES ($1, $2, $3, $4, NOW())`,
                    [uuid(), req.params.conversationId, req.user.id, `[CONTRACT_PDF] ${pdfUrl}`]
                );
            } catch (msgErr) {
                console.warn('[Contract] Failed to attach PDF message:', formatError(msgErr));
            }

            const payload = await emitTradingTransactionUpdate(
                req.params.conversationId,
                matchedType === 'A'
                    ? 'The contract has been signed. Buyer can now choose a payment method.'
                    : 'The contract has been signed. Seller must now choose an inspection branch.',
                'success'
            );
            return res.json({ ...payload, pdf_url: pdfUrl });
        }

        await db.query(
            `UPDATE trading_transactions
                SET status = 'pending',
                    updated_at = NOW()
              WHERE id = $1`,
            [current.id]
        );

        const payload = await emitTradingTransactionUpdate(
            req.params.conversationId,
            isBuyer
                ? `You selected Contract ${contractType}. Waiting for the seller to choose.`
                : `You selected Contract ${contractType}. Waiting for the buyer to choose.`,
            'info'
        );
        res.json(payload);
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/contract]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to save the contract choice.' });
    }
});

// ── 7.4 POST /api/trading/chat/:conversationId/inspection-branch — seller picks branch ──
app.post('/api/trading/chat/:conversationId/inspection-branch', auth, async (req, res) => {
    const branchId = String(req.body?.branch_id ?? '').trim();
    if (!branchId) return res.status(400).json({ message: 'branch_id is required.' });

    try {
        const conversation = await getTradingConversationOrThrow(req.params.conversationId, req.user.id);
        if (conversation.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Seller can choose the inspection branch.' });
        }

        await ensureTradingTransactionForConversation(req.params.conversationId);
        const transaction = await getTradingTransactionRowByConversation(req.params.conversationId);
        if (!transaction?.contract_signed_at || transaction.contract_type !== 'B') {
            return res.status(400).json({ message: 'An inspection branch is only required after Contract B has been signed.' });
        }
        if (transaction.selected_payment_method || transaction.fulfillment_method) {
            return res.status(400).json({ message: 'The inspection branch is already locked for this agreement.' });
        }

        const branches = await listAvailableInspectionBranches(transaction.item_category, transaction.seller_id);
        const selectedBranch = branches.find((branch) => branch.id === branchId);
        if (!selectedBranch) {
            return res.status(404).json({ message: 'Selected inspection branch is not available for this transaction.' });
        }

        await db.query(
            `UPDATE trading_transactions
                SET inspection_branch_user_id = $1,
                    inspection_branch_name = $2,
                    inspection_branch_address = $3,
                    inspection_branch_city = $4,
                    inspection_branch_selected_at = NOW(),
                    inspection_deadline_at = NOW() + INTERVAL '5 days',
                    inspection_status = 'pending',
                    status = 'awaiting_payment_method',
                    updated_at = NOW()
              WHERE id = $5`,
            [selectedBranch.id, selectedBranch.name, selectedBranch.address, selectedBranch.city, transaction.id]
        );

        const payload = await emitTradingTransactionUpdate(
            req.params.conversationId,
            `Inspection branch selected: ${selectedBranch.name}${selectedBranch.city ? `, ${selectedBranch.city}` : ''}. Buyer can now review the branch and proceed to payment. Seller has 5 days to visit the branch.`,
            'success'
        );
        res.json(payload);
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/inspection-branch]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to save the inspection branch.' });
    }
});

// ── 7.5 POST /api/trading/chat/:conversationId/payment-method — buyer picks payment ──
app.post('/api/trading/chat/:conversationId/payment-method', auth, async (req, res) => {
    const paymentMethod = normalizeTradingPaymentMethod(req.body?.payment_method);
    if (!paymentMethod) {
        return res.status(400).json({ message: `payment_method must be one of: ${TRADING_PAYMENT_METHODS.join(', ')}` });
    }

    try {
        const conversation = await getTradingConversationOrThrow(req.params.conversationId, req.user.id);
        if (conversation.buyer_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Buyer can choose the payment method.' });
        }

        await ensureTradingTransactionForConversation(req.params.conversationId);
        const transaction = await getTradingTransactionRowByConversation(req.params.conversationId);
        if (!transaction?.contract_signed_at) {
            return res.status(400).json({ message: 'The contract must be signed before payment can be chosen.' });
        }
        if (transaction.contract_type === 'B' && !transaction.inspection_branch_user_id) {
            return res.status(400).json({ message: 'The seller must choose an inspection branch before the buyer can continue to payment.' });
        }
        if (transaction.agreement_completed_at || transaction.fulfillment_method) {
            return res.status(400).json({ message: 'The payment method is already locked for this agreement.' });
        }

        await db.query(
            `UPDATE trading_transactions
                SET selected_payment_method = $1,
                    payment_selected_at = NOW(),
                    status = 'awaiting_fulfillment',
                    updated_at = NOW()
              WHERE id = $2`,
            [paymentMethod, transaction.id]
        );

        const payload = await emitTradingTransactionUpdate(
            req.params.conversationId,
            `Payment method saved as ${paymentMethod.replaceAll('_', ' ')}. Both traders should now choose the same delivery option.`,
            'success'
        );
        res.json(payload);
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/payment-method]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to save the payment method.' });
    }
});

// ── 7.6 POST /api/trading/chat/:conversationId/fulfillment — both traders must match ──
app.post('/api/trading/chat/:conversationId/fulfillment', auth, async (req, res) => {
    const fulfillmentMethod = normalizeTradingFulfillmentMethod(req.body?.fulfillment_method);
    if (!fulfillmentMethod) {
        return res.status(400).json({ message: `fulfillment_method must be one of: ${TRADING_FULFILLMENT_METHODS.join(', ')}` });
    }

    try {
        const conversation = await getTradingConversationOrThrow(req.params.conversationId, req.user.id);
        const transaction = await ensureTradingTransactionForConversation(req.params.conversationId);
        const isBuyer = conversation.buyer_id === req.user.id;

        if (!transaction.selected_payment_method) {
            return res.status(400).json({ message: 'The buyer must choose the payment method before delivery options can be selected.' });
        }
        if (transaction.contract_type === 'B' && !transaction.inspection_branch_user_id) {
            return res.status(400).json({ message: 'The seller must choose an inspection branch before delivery options can be selected.' });
        }
        if (transaction.fulfillment_method && transaction.agreement_completed_at) {
            return res.status(400).json({ message: 'The delivery option has already been agreed.' });
        }

        await db.query(
            `UPDATE trading_transactions
                SET ${isBuyer ? 'buyer_fulfillment_choice' : 'seller_fulfillment_choice'} = $1,
                    status = 'awaiting_fulfillment',
                    updated_at = NOW()
              WHERE id = $2`,
            [fulfillmentMethod, transaction.id]
        );

        const current = await getTradingTransactionRowByConversation(req.params.conversationId);
        if (!current) {
            return res.status(404).json({ message: 'Transaction not found after saving the delivery option.' });
        }

        if (current.buyer_fulfillment_choice && current.seller_fulfillment_choice) {
            if (current.buyer_fulfillment_choice !== current.seller_fulfillment_choice) {
                await db.query(
                    `UPDATE trading_transactions
                        SET fulfillment_method = NULL,
                            fulfillment_agreed_at = NULL,
                            agreement_completed_at = NULL,
                            status = 'awaiting_fulfillment',
                            updated_at = NOW()
                      WHERE id = $1`,
                    [current.id]
                );
                const payload = await emitTradingTransactionUpdate(
                    req.params.conversationId,
                    'Delivery choices do not match yet. Both traders must choose the same option.',
                    'error'
                );
                return res.json(payload);
            }

            const agreedMethod = current.buyer_fulfillment_choice;
            const nextStatus = current.contract_type === 'B' ? 'inspection_pending' : 'agreement_completed';
            await db.query(
                `UPDATE trading_transactions
                    SET fulfillment_method = $1,
                        fulfillment_agreed_at = NOW(),
                        agreement_completed_at = NOW(),
                        status = $2,
                        updated_at = NOW()
                  WHERE id = $3`,
                [agreedMethod, nextStatus, current.id]
            );

            const branchName = current.inspection_branch_name || current.branch_name;
            const payload = await emitTradingTransactionUpdate(
                req.params.conversationId,
                current.contract_type === 'B'
                    ? `Both traders chose ${agreedMethod}. Agreement completed. Seller has 5 days to bring the item to ${branchName || 'the selected branch'} for inspection. Buyer can now track the agreement in My Orders.`
                    : `Both traders chose ${agreedMethod}. Agreement completed. Buyer can now track the agreement in My Orders.`,
                'success'
            );
            return res.json(payload);
        }

        const payload = await emitTradingTransactionUpdate(
            req.params.conversationId,
            `You selected ${fulfillmentMethod}. Waiting for the other trader to choose the same option.`,
            'info'
        );
        res.json(payload);
    } catch (err) {
        console.error('[POST /api/trading/chat/:conversationId/fulfillment]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to save the delivery option.' });
    }
});

// ── 7.7 POST /api/trading/inspection/:transactionId/result — branch submits inspection result ──
app.post('/api/trading/inspection/:transactionId/result', auth, async (req, res) => {
    const { passed, note } = req.body;
    if (typeof passed !== 'boolean') {
        return res.status(400).json({ message: 'passed (boolean) is required.' });
    }

    try {
        const sellerNameSql = tradingDisplayNameSql('seller');
        const result = await db.query(
            `SELECT tt.*,
                    ${sellerNameSql} AS seller_name,
                    buyer.name AS buyer_name
               FROM trading_transactions tt
               JOIN users seller ON seller.id = tt.seller_id
               JOIN users buyer ON buyer.id = tt.buyer_id
              WHERE tt.id = $1`,
            [req.params.transactionId]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'Transaction not found.' });
        const transaction = result.rows[0];

        if (!transaction.inspection_branch_user_id) {
            return res.status(400).json({ message: 'No inspection branch has been assigned to this transaction.' });
        }
        if (transaction.inspection_branch_user_id !== req.user.id && !isAdminRole(req.user)) {
            return res.status(403).json({ message: 'Only the selected branch or an admin can submit the inspection result.' });
        }

        const nextStatus = passed ? 'inspection_passed' : 'inspection_failed';
        await db.query(
            `UPDATE trading_transactions
                SET inspection_status = $1,
                    inspection_status_note = $2,
                    inspection_submitted_at = NOW(),
                    status = $3,
                    updated_at = NOW()
              WHERE id = $4`,
            [passed ? 'passed' : 'failed', String(note ?? '').trim() || null, nextStatus, transaction.id]
        );

        const payload = await emitTradingTransactionUpdate(
            transaction.conversation_id,
            passed
                ? 'Inspection completed with a good result. The item can now proceed to the agreed handover or delivery.'
                : 'Inspection reported a bad item condition. The order should not proceed.',
            passed ? 'success' : 'error'
        );
        res.json(payload);
    } catch (err) {
        console.error('[POST /api/trading/inspection/:transactionId/result]', formatError(err));
        res.status(err.status || 500).json({ message: err.message || 'Failed to submit the inspection result.' });
    }
});

// ── 8.1 POST /api/trading/payment/intent — create Stripe payment intent ──
app.post('/api/trading/payment/intent', auth, async (req, res) => {
    const { transaction_id } = req.body;
    if (!transaction_id) return res.status(400).json({ message: 'transaction_id is required.' });

    try {
        const txRes = await db.query(
            `SELECT tt.*, tp.price, tp.currency
               FROM trading_transactions tt
               JOIN trading_posts tp ON tp.id = tt.post_id
              WHERE tt.id = $1`,
            [transaction_id]
        );
        if (!txRes.rows.length) return res.status(404).json({ message: 'Transaction not found.' });
        const tx = txRes.rows[0];

        if (tx.buyer_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Buyer can initiate payment.' });
        }
        if (!['agreement_completed', 'inspection_passed'].includes(tx.status)) {
            return res.status(400).json({ message: "Transaction must be in 'agreement_completed' or 'inspection_passed' status to initiate escrow payment." });
        }
        if (tx.selected_payment_method !== 'online_escrow') {
            return res.status(400).json({ message: 'This transaction uses cash payment, not escrow.' });
        }

        const amountCentavos = Math.round(parseFloat(tx.price) * 100);

        let clientSecret, paymentIntentId;
        if (stripe) {
            const intent = await stripe.paymentIntents.create({
                amount: amountCentavos,
                currency: 'php',
                capture_method: 'manual',
                metadata: { transaction_id, buyerId: req.user.id, sellerId: tx.seller_id },
            });
            clientSecret = intent.client_secret;
            paymentIntentId = intent.id;
        } else {
            paymentIntentId = `pi_mock_${uuid()}`;
            clientSecret = `${paymentIntentId}_secret_${uuid()}`;
        }

        await db.query(
            "UPDATE trading_transactions SET payment_intent_id=$1, status='payment_held', updated_at=NOW() WHERE id=$2",
            [paymentIntentId, transaction_id]
        );

        // Notify both parties that payment is now held in escrow
        try {
            io.to(`trading:user:${tx.seller_id}`).emit('trading:payment_held', { transaction_id, post_id: tx.post_id });
            io.to(`trading:user:${tx.buyer_id}`).emit('trading:payment_held', { transaction_id, post_id: tx.post_id });
        } catch (socketErr) {
            console.warn('[Socket] trading:payment_held emit failed:', formatError(socketErr));
        }

        if (tx.conversation_id) {
            await emitTradingTransactionUpdate(
                tx.conversation_id,
                'Payment is now held in escrow.',
                'success'
            );
        }

        res.json({ clientSecret, paymentIntentId, amount: parseFloat(tx.price), currency: tx.currency, mock: !stripe });
    } catch (err) {
        console.error('[POST /api/trading/payment/intent]', formatError(err));
        res.status(500).json({ message: 'Payment setup failed.' });
    }
});

// ── 8.2 POST /api/trading/payment/confirm-receipt — buyer confirms receipt ──
app.post('/api/trading/payment/confirm-receipt', auth, async (req, res) => {
    const { transaction_id } = req.body;
    if (!transaction_id) return res.status(400).json({ message: 'transaction_id is required.' });

    try {
        const txRes = await db.query(
            'SELECT * FROM trading_transactions WHERE id=$1',
            [transaction_id]
        );
        if (!txRes.rows.length) return res.status(404).json({ message: 'Transaction not found.' });
        const tx = txRes.rows[0];

        if (tx.buyer_id !== req.user.id) {
            return res.status(403).json({ message: 'Only the Trader_Buyer can confirm receipt.' });
        }
        if (tx.status !== 'payment_held') {
            return res.status(400).json({ message: "Transaction must be in 'payment_held' status to confirm receipt." });
        }

        // Capture (release) the Stripe payment intent if in escrow mode
        if (stripe && tx.payment_intent_id && !tx.payment_intent_id.startsWith('pi_mock_')) {
            await stripe.paymentIntents.capture(tx.payment_intent_id);
        }

        await db.query(
            "UPDATE trading_transactions SET status='completed', updated_at=NOW() WHERE id=$1",
            [transaction_id]
        );

        // Notify seller
        try {
            io.to(`trading:user:${tx.seller_id}`).emit('trading:payment_released', {
                transaction_id,
                buyer_id: tx.buyer_id,
                post_id: tx.post_id,
            });
        } catch (socketErr) {
            console.warn('[Socket] trading:payment_released emit failed:', formatError(socketErr));
        }

        if (tx.conversation_id) {
            await emitTradingTransactionUpdate(
                tx.conversation_id,
                'Buyer confirmed receipt. The trading transaction is now completed.',
                'success'
            );
        }

        res.json({ success: true, status: 'completed' });
    } catch (err) {
        console.error('[POST /api/trading/payment/confirm-receipt]', formatError(err));
        res.status(500).json({ message: 'Failed to confirm receipt.' });
    }
});

// ── 8.3 GET /api/trading/orders — buyer-facing trading agreement tracker ──
app.get('/api/trading/orders', auth, requireBuyerAccount, async (req, res) => {
    try {
        const sellerNameSql = tradingDisplayNameSql('seller');
        const result = await db.query(
            `SELECT tt.id,
                    tt.conversation_id,
                    tt.status,
                    tt.contract_type,
                    tt.selected_payment_method,
                    tt.fulfillment_method,
                    tt.contract_pdf_url,
                    tt.agreement_completed_at,
                    tt.inspection_deadline_at,
                    tt.inspection_status,
                    tt.inspection_status_note,
                    tt.inspection_branch_name,
                    tt.inspection_branch_address,
                    tt.inspection_branch_city,
                    tt.created_at,
                    tt.updated_at,
                    tp.id AS post_id,
                    tp.title AS item_title,
                    tp.price AS item_price,
                    tp.currency AS item_currency,
                    tp.images[1] AS item_primary_image,
                    ${sellerNameSql} AS seller_name
               FROM trading_transactions tt
               JOIN trading_posts tp ON tp.id = tt.post_id
               JOIN users seller ON seller.id = tt.seller_id
              WHERE tt.buyer_id = $1
                AND (tt.agreement_completed_at IS NOT NULL OR tt.status IN ('agreement_completed', 'inspection_pending', 'inspection_passed', 'inspection_failed', 'payment_held', 'completed'))
              ORDER BY COALESCE(tt.agreement_completed_at, tt.updated_at, tt.created_at) DESC`,
            [req.user.id]
        );

        res.json({
            orders: result.rows.map((row) => ({
                id: row.id,
                conversation_id: row.conversation_id,
                post_id: row.post_id,
                status: row.status,
                contract_type: row.contract_type,
                selected_payment_method: row.selected_payment_method,
                fulfillment_method: row.fulfillment_method,
                contract_pdf_url: row.contract_pdf_url,
                created_at: row.created_at,
                updated_at: row.updated_at,
                agreement_completed_at: row.agreement_completed_at,
                item: {
                    title: row.item_title,
                    price: row.item_price,
                    currency: row.item_currency,
                    primary_image: row.item_primary_image ?? null,
                },
                seller_name: row.seller_name,
                inspection: {
                    status: row.inspection_status,
                    deadline_at: row.inspection_deadline_at,
                    note: row.inspection_status_note,
                    branch: row.inspection_branch_name ? {
                        name: row.inspection_branch_name,
                        city: row.inspection_branch_city,
                        address: row.inspection_branch_address || row.inspection_branch_city || null,
                    } : null,
                },
            })),
        });
    } catch (err) {
        console.error('[GET /api/trading/orders]', formatError(err));
        res.status(500).json({ orders: [] });
    }
});

// ── REVIEWS ───────────────────────────────────────────────
app.post('/api/orders/:orderId/review', auth, requireBuyerAccount, async (req, res) => {
    const { rating, body, productId } = req.body;
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ message: 'Rating must be 1–5' });
    try {
        await db.query(
            'INSERT INTO reviews (id,product_id,order_id,buyer_id,rating,body) VALUES ($1,$2,$3,$4,$5,$6)',
            [uuid(), productId, req.params.orderId, req.user.id, rating, body]
        );
        // Update product avg rating
        await db.query(
            `UPDATE products SET avg_rating = (SELECT AVG(rating) FROM reviews WHERE product_id=$1),
       review_count = (SELECT COUNT(*) FROM reviews WHERE product_id=$1) WHERE id=$1`,
            [productId]
        );

        // Fetch seller_id from product to update seller's overall average rating & trust score
        const prodRes = await db.query('SELECT seller_id FROM products WHERE id = $1', [productId]);
        if (prodRes.rows.length) {
            const sellerId = prodRes.rows[0].seller_id;
            await db.query(
                `UPDATE users SET avg_rating = (
                    SELECT AVG(r.rating) FROM reviews r
                    JOIN products p ON r.product_id = p.id
                    WHERE p.seller_id = $1
                 ) WHERE id = $1`,
                [sellerId]
            );
            await updateTrustScoreOnEvent(sellerId, 'REVIEW_RECEIVED');
        }

        res.status(201).json({ success: true });
    } catch (err) {
        console.error('[ReviewSubmit]', err);
        res.status(500).json({ message: 'Failed to submit review' });
    }
});

// ============================================================
//  TRUST, VERIFICATION, RISK & NOTIFICATION APIS
// ============================================================

// 1. Seller Verification Submit
app.post('/api/verification/submit', auth, requireRoles('seller'), async (req, res) => {
    const {
        government_id_type, government_id_url, selfie_url, business_permit_url,
        store_name, store_description, contact_phone, contact_email,
        bank_name, bank_account_number, gcash_number, documents
    } = req.body;

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        // Check if there is already a pending verification
        const existing = await client.query(
            `SELECT id FROM seller_verifications WHERE seller_id = $1 AND status = 'PENDING'`,
            [req.user.id]
        );
        if (existing.rows.length) {
            await client.query('ROLLBACK');
            return res.status(400).json({ message: 'You already have a verification request pending review.' });
        }

        const verificationId = uuid();
        await client.query(
            `INSERT INTO seller_verifications (
                id, seller_id, status, government_id_type, government_id_url, selfie_url, business_permit_url,
                store_name, store_description, contact_phone, contact_email, bank_name, bank_account_number, gcash_number
             ) VALUES ($1, $2, 'PENDING', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
                verificationId, req.user.id, government_id_type || null, government_id_url || null, selfie_url || null, business_permit_url || null,
                store_name || null, store_description || null, contact_phone || null, contact_email || null, bank_name || null, bank_account_number || null, gcash_number || null
            ]
        );

        // Documents handling
        if (Array.isArray(documents)) {
            for (const doc of documents) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, $3, $4, 'PENDING')`,
                    [uuid(), verificationId, doc.type, doc.url]
                );
            }
        } else {
            if (government_id_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'GOVERNMENT_ID', $3, 'PENDING')`,
                    [uuid(), verificationId, government_id_url]
                );
            }
            if (selfie_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'SELFIE', $3, 'PENDING')`,
                    [uuid(), verificationId, selfie_url]
                );
            }
            if (business_permit_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'BUSINESS_PERMIT', $3, 'PENDING')`,
                    [uuid(), verificationId, business_permit_url]
                );
            }
        }

        // Log entry
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, new_status)
             VALUES ($1, $2, 'SUBMITTED', 'Seller submitted verification details', 'PENDING')`,
            [uuid(), verificationId]
        );

        // Update users table
        await client.query(
            `UPDATE users SET verification_status = 'PENDING', updated_at = NOW() WHERE id = $1`,
            [req.user.id]
        );

        await client.query('COMMIT');

        // Trigger trust score recalculation asynchronously
        await updateTrustScoreOnEvent(req.user.id, 'VERIFICATION_SUBMITTED');

        return res.status(201).json({ success: true, verificationId });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => { });
        console.error('[VerificationSubmit]', err);
        return res.status(500).json({ message: 'Failed to submit verification request.' });
    } finally {
        client.release();
    }
});

// 2. Seller Verification Status
app.get('/api/verification/status', auth, requireRoles('seller'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT * FROM seller_verifications WHERE seller_id = $1 ORDER BY submission_date DESC LIMIT 1`,
            [req.user.id]
        );
        if (!result.rows.length) {
            return res.json({ status: 'UNVERIFIED', verification: null });
        }
        const verification = result.rows[0];
        const docs = await db.query(
            `SELECT id, document_type, file_url, status, rejection_note FROM verification_documents WHERE verification_id = $1`,
            [verification.id]
        );
        return res.json({
            status: verification.status,
            verification: {
                id: verification.id,
                status: verification.status,
                submissionDate: verification.submission_date,
                reviewDate: verification.review_date,
                rejectionReason: verification.rejection_reason,
                additionalInfoRequest: verification.additional_info_request,
                expirationDate: verification.expiration_date,
                governmentIdType: verification.government_id_type,
                governmentIdUrl: verification.government_id_url,
                selfieUrl: verification.selfie_url,
                businessPermitUrl: verification.business_permit_url,
                storeName: verification.store_name,
                storeDescription: verification.store_description,
                contactPhone: verification.contact_phone,
                contactEmail: verification.contact_email,
                bankName: verification.bank_name,
                bankAccountNumber: verification.bank_account_number,
                gcashNumber: verification.gcash_number,
                documents: docs.rows.map(d => ({
                    id: d.id,
                    type: d.document_type,
                    url: d.file_url,
                    status: d.status,
                    rejectionNote: d.rejection_note
                }))
            }
        });
    } catch (err) {
        console.error('[VerificationStatus]', err);
        return res.status(500).json({ message: 'Failed to retrieve verification status.' });
    }
});

// 3. Verification Details (Seller / Admin)
app.get('/api/verification/:id', auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT sv.*, u.name as seller_name, u.email as seller_email, u.role as seller_role
             FROM seller_verifications sv
             JOIN users u ON sv.seller_id = u.id
             WHERE sv.id = $1`,
            [req.params.id]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'Verification not found.' });

        const verification = result.rows[0];

        // Enforce permissions: must be owner (seller) OR admin
        if (req.user.role !== 'admin' && verification.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Access denied.' });
        }

        const docs = await db.query(
            `SELECT id, document_type, file_url, status, rejection_note FROM verification_documents WHERE verification_id = $1`,
            [verification.id]
        );

        return res.json({
            verification: {
                ...verification,
                documents: docs.rows
            }
        });
    } catch (err) {
        console.error('[GetVerification]', err);
        return res.status(500).json({ message: 'Failed to retrieve verification request.' });
    }
});

// 4. Verification Resubmit
app.post('/api/verification/:id/resubmit', auth, requireRoles('seller'), async (req, res) => {
    const {
        government_id_type, government_id_url, selfie_url, business_permit_url,
        store_name, store_description, contact_phone, contact_email,
        bank_name, bank_account_number, gcash_number, documents
    } = req.body;

    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const verRes = await client.query(
            `SELECT status, seller_id FROM seller_verifications WHERE id = $1`,
            [req.params.id]
        );
        if (!verRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Verification record not found.' });
        }
        if (verRes.rows[0].seller_id !== req.user.id) {
            await client.query('ROLLBACK');
            return res.status(403).json({ message: 'Access denied.' });
        }

        // Update existing verification to PENDING
        await client.query(
            `UPDATE seller_verifications
             SET status = 'PENDING', government_id_type = $2, government_id_url = $3, selfie_url = $4,
                 business_permit_url = $5, store_name = $6, store_description = $7, contact_phone = $8,
                 contact_email = $9, bank_name = $10, bank_account_number = $11, gcash_number = $12,
                 rejection_reason = NULL, additional_info_request = NULL, updated_at = NOW()
             WHERE id = $1`,
            [
                req.params.id, government_id_type || null, government_id_url || null, selfie_url || null,
                business_permit_url || null, store_name || null, store_description || null, contact_phone || null,
                contact_email || null, bank_name || null, bank_account_number || null, gcash_number || null
            ]
        );

        // Delete old pending or rejected documents, recreate new ones
        await client.query(`DELETE FROM verification_documents WHERE verification_id = $1`, [req.params.id]);

        if (Array.isArray(documents)) {
            for (const doc of documents) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, $3, $4, 'PENDING')`,
                    [uuid(), req.params.id, doc.type, doc.url]
                );
            }
        } else {
            if (government_id_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'GOVERNMENT_ID', $3, 'PENDING')`,
                    [uuid(), req.params.id, government_id_url]
                );
            }
            if (selfie_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'SELFIE', $3, 'PENDING')`,
                    [uuid(), req.params.id, selfie_url]
                );
            }
            if (business_permit_url) {
                await client.query(
                    `INSERT INTO verification_documents (id, verification_id, document_type, file_url, status)
                     VALUES ($1, $2, 'BUSINESS_PERMIT', $3, 'PENDING')`,
                    [uuid(), req.params.id, business_permit_url]
                );
            }
        }

        // Log entry
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, new_status)
             VALUES ($1, $2, 'RESUBMITTED', 'Seller resubmitted verification details', 'PENDING')`,
            [uuid(), req.params.id]
        );

        // Update users table status
        await client.query(
            `UPDATE users SET verification_status = 'PENDING', updated_at = NOW() WHERE id = $1`,
            [req.user.id]
        );

        await client.query('COMMIT');

        // Recalculate trust score
        await updateTrustScoreOnEvent(req.user.id, 'VERIFICATION_RESUBMITTED');

        return res.json({ success: true, message: 'Verification resubmitted successfully.' });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => { });
        console.error('[VerificationResubmit]', err);
        return res.status(500).json({ message: 'Failed to resubmit verification.' });
    } finally {
        client.release();
    }
});

// 5. Admin List Verifications
app.get('/api/admin/verifications', auth, requireRoles('admin'), requireAdminRoles('SELLER_VERIFICATION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const status = req.query.status;
    let query = `
        SELECT sv.*, u.name as seller_name, u.email as seller_email
        FROM seller_verifications sv
        JOIN users u ON sv.seller_id = u.id
    `;
    const params = [];
    if (status) {
        query += ` WHERE sv.status = $1`;
        params.push(status);
    }
    query += ` ORDER BY sv.submission_date DESC`;
    try {
        const result = await db.query(query, params);
        return res.json({ verifications: result.rows });
    } catch (err) {
        console.error('[AdminVerificationsList]', err);
        return res.status(500).json({ message: 'Failed to fetch verifications.' });
    }
});

// 6. Admin Get Verification Request
app.get('/api/admin/verifications/:id', auth, requireRoles('admin'), requireAdminRoles('SELLER_VERIFICATION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    try {
        const result = await db.query(
            `SELECT sv.*, u.name as seller_name, u.email as seller_email, u.avg_rating, u.total_orders
             FROM seller_verifications sv
             JOIN users u ON sv.seller_id = u.id
             WHERE sv.id = $1`,
            [req.params.id]
        );
        if (!result.rows.length) return res.status(404).json({ message: 'Verification request not found.' });

        const verification = result.rows[0];
        const docs = await db.query(
            `SELECT id, document_type, file_url, status, rejection_note FROM verification_documents WHERE verification_id = $1`,
            [verification.id]
        );

        return res.json({
            verification: {
                ...verification,
                documents: docs.rows
            }
        });
    } catch (err) {
        console.error('[AdminGetVerification]', err);
        return res.status(500).json({ message: 'Failed to retrieve verification detail.' });
    }
});

// 7. Admin Review Verification
app.patch('/api/admin/verifications/:id/review', auth, requireRoles('admin'), requireAdminRoles('SELLER_VERIFICATION_SPECIALIST', 'TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const { status, rejectionReason, additionalInfoRequest } = req.body;
    if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(status)) {
        return res.status(400).json({ message: 'Invalid review status.' });
    }
    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const verRes = await client.query('SELECT seller_id, status FROM seller_verifications WHERE id = $1', [req.params.id]);
        if (!verRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Verification not found.' });
        }
        const verification = verRes.rows[0];
        const sellerId = verification.seller_id;
        const oldStatus = verification.status;

        // Update verification
        await client.query(
            `UPDATE seller_verifications
             SET status = $1, rejection_reason = $2, additional_info_request = $3,
                 review_date = NOW(), reviewed_by = $4, updated_at = NOW()
             WHERE id = $5`,
            [status, rejectionReason || null, additionalInfoRequest || null, req.user.id, req.params.id]
        );

        // Update user
        const canSell = status === 'VERIFIED';
        await client.query(
            `UPDATE users
             SET verification_status = $1,
                 is_verified = $2,
                 seller_can_sell = $3,
                 seller_onboarding_completed = CASE WHEN $3 THEN TRUE ELSE seller_onboarding_completed END,
                 updated_at = NOW()
             WHERE id = $4`,
            [status, canSell, canSell, sellerId]
        );

        // Log entry
        const logAction = status === 'VERIFIED' ? 'APPROVED' : (status === 'REJECTED' ? 'REJECTED' : 'REQUEST_INFO');
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, performed_by, previous_status, new_status)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [uuid(), req.params.id, logAction, rejectionReason || additionalInfoRequest || 'Verification reviewed by admin', req.user.id, oldStatus, status]
        );

        await client.query('COMMIT');

        // Create notification
        const title = status === 'VERIFIED' ? 'Verification Approved!' : (status === 'REJECTED' ? 'Verification Rejected' : 'Additional Info Requested');
        const message = status === 'VERIFIED'
            ? 'Congratulations! Your seller verification has been approved.'
            : (status === 'REJECTED'
                ? `Your seller verification was rejected: ${rejectionReason}`
                : `Admin requested additional details: ${additionalInfoRequest}`);

        await createNotification(
            sellerId,
            status === 'VERIFIED' ? 'VERIFICATION_APPROVED' : (status === 'REJECTED' ? 'VERIFICATION_REJECTED' : 'INFO_REQUESTED'),
            title,
            message
        );

        // Recalculate trust score
        await calculateTrustScore(sellerId);

        return res.json({ success: true, status });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => { });
        console.error('[AdminVerificationReview]', err);
        return res.status(500).json({ message: 'Failed to update verification status.' });
    } finally {
        client.release();
    }
});

// 8. Admin Suspend Verification
app.patch('/api/admin/verifications/:id/suspend', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const { note } = req.body;
    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const verRes = await client.query('SELECT seller_id, status FROM seller_verifications WHERE id = $1', [req.params.id]);
        if (!verRes.rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ message: 'Verification request not found.' });
        }
        const verification = verRes.rows[0];
        const sellerId = verification.seller_id;
        const oldStatus = verification.status;

        await client.query(
            `UPDATE seller_verifications SET status = 'SUSPENDED', updated_at = NOW() WHERE id = $1`,
            [req.params.id]
        );

        await client.query(
            `UPDATE users SET verification_status = 'SUSPENDED', is_verified = FALSE, seller_can_sell = FALSE, updated_at = NOW() WHERE id = $1`,
            [sellerId]
        );

        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, performed_by, previous_status, new_status)
             VALUES ($1, $2, 'SUSPENDED', $3, $4, $5, 'SUSPENDED')`,
            [uuid(), req.params.id, note || 'Verification suspended by admin', req.user.id, oldStatus]
        );

        await client.query('COMMIT');

        await createNotification(
            sellerId,
            'RISK_WARNING',
            'Verification Suspended',
            `Your seller verification status has been suspended: ${note || 'Violations of platform policies'}`
        );

        await calculateTrustScore(sellerId);

        return res.json({ success: true, message: 'Verification status suspended.' });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => { });
        console.error('[AdminVerificationSuspend]', err);
        return res.status(500).json({ message: 'Failed to suspend verification.' });
    } finally {
        client.release();
    }
});

// ── TRUST SCORE APIS ──────────────────────────────────────────

// 1. Get Own Trust Breakdown (Seller)
app.get('/api/trust/score/me', auth, requireRoles('seller'), async (req, res) => {
    try {
        const trustRes = await db.query(
            `SELECT * FROM trust_scores WHERE seller_id = $1`,
            [req.user.id]
        );
        const badgesRes = await db.query(
            `SELECT badge_type, awarded_at FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [req.user.id]
        );
        const historyRes = await db.query(
            `SELECT previous_score, new_score, new_category, change_reason, created_at 
             FROM trust_score_history WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 10`,
            [req.user.id]
        );

        // Fetch user verification details
        const vStatusRes = await db.query(`SELECT verification_status, created_at FROM users WHERE id = $1`, [req.user.id]);
        const user = vStatusRes.rows[0];

        let trust = trustRes.rows[0];
        if (!trust) {
            // Calculate baseline score on demand
            trust = await calculateTrustScore(req.user.id);
        }

        return res.json({
            trustScore: trust?.score ?? 50,
            trustCategory: trust?.category ?? 'MODERATE',
            verificationStatus: user?.verification_status ?? 'UNVERIFIED',
            accountAgeDays: Math.floor((Date.now() - new Date(user?.created_at || Date.now()).getTime()) / (1000 * 60 * 60 * 24)),
            breakdown: {
                verificationScore: trust?.verification_score ?? 0,
                accountAgeScore: trust?.account_age_score ?? 0,
                orderCompletionScore: trust?.order_completion_score ?? 80,
                deliverySuccessScore: trust?.delivery_success_score ?? 80,
                customerRatingScore: trust?.customer_rating_score ?? 80,
                disputeHistoryScore: trust?.dispute_history_score ?? 100,
                refundFrequencyScore: trust?.refund_frequency_score ?? 100,
                responseTimeScore: trust?.response_time_score ?? 80,
                cancellationRateScore: trust?.cancellation_rate_score ?? 100
            },
            badges: badgesRes.rows,
            history: historyRes.rows
        });
    } catch (err) {
        console.error('[GetOwnTrustBreakdown]', err);
        return res.status(500).json({ message: 'Failed to retrieve trust score breakdown.' });
    }
});

// 2. Public Trust Score & Badges
app.get('/api/trust/score/:sellerId', async (req, res) => {
    try {
        const scoreRes = await db.query(
            `SELECT * FROM trust_scores WHERE seller_id = $1`,
            [req.params.sellerId]
        );
        const badgesRes = await db.query(
            `SELECT badge_type FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [req.params.sellerId]
        );
        const userRes = await db.query(
            `SELECT name, is_verified, verification_status, avg_rating, total_orders, response_time_avg FROM users WHERE id = $1`,
            [req.params.sellerId]
        );

        if (!userRes.rows.length) {
            return res.status(404).json({ message: 'Seller not found.' });
        }

        const seller = userRes.rows[0];
        let trust = scoreRes.rows[0];
        if (!trust && seller.role === 'seller') {
            trust = await calculateTrustScore(req.params.sellerId);
        }

        return res.json({
            sellerId: req.params.sellerId,
            name: seller.name,
            isVerified: seller.is_verified,
            verificationStatus: seller.verification_status,
            rating: parseFloat(seller.avg_rating ?? 0),
            totalOrders: parseInt(seller.total_orders ?? 0),
            responseTimeAvg: seller.response_time_avg,
            trustScore: trust?.score ?? 50,
            trustCategory: trust?.category ?? 'MODERATE',
            badges: badgesRes.rows.map(b => b.badge_type)
        });
    } catch (err) {
        console.error('[PublicTrustScore]', err);
        return res.status(500).json({ message: 'Failed to retrieve trust data.' });
    }
});

// 3. Force Recalculate (Admin only)
app.post('/api/trust/score/:sellerId/recalculate', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    try {
        const result = await calculateTrustScore(req.params.sellerId);
        if (!result) return res.status(404).json({ message: 'Seller not found or calculation failed.' });
        return res.json({ success: true, trust: result });
    } catch (err) {
        console.error('[ForceRecalculateTrust]', err);
        return res.status(500).json({ message: 'Recalculation failed.' });
    }
});

// ── PUBLIC SELLER PROFILE ─────────────────────────────────────
app.get('/api/sellers/:id/profile', async (req, res) => {
    try {
        const sellerRes = await db.query(
            `SELECT id, name, avatar_url, created_at, is_verified, verification_status, trust_score, trust_category, response_time_avg, avg_rating, total_orders
             FROM users WHERE id = $1 AND role = 'seller' AND deleted_at IS NULL`,
            [req.params.id]
        );
        if (!sellerRes.rows.length) return res.status(404).json({ message: 'Seller not found.' });

        const seller = sellerRes.rows[0];

        // Active badges
        const badgesRes = await db.query(
            `SELECT badge_type FROM seller_badges WHERE seller_id = $1 AND is_active = TRUE`,
            [req.params.id]
        );

        // Recent products
        const productsRes = await db.query(
            `SELECT id, name, price, original_price, images, category, avg_rating FROM products 
             WHERE seller_id = $1 AND is_active = TRUE AND archived_at IS NULL LIMIT 6`,
            [req.params.id]
        );

        return res.json({
            profile: {
                id: seller.id,
                name: seller.name,
                avatarUrl: seller.avatar_url,
                joinedDate: seller.created_at,
                isVerified: seller.is_verified,
                verificationStatus: seller.verification_status,
                trustScore: seller.trust_score ?? 50,
                trustCategory: seller.trust_category ?? 'MODERATE',
                responseTimeAvg: seller.response_time_avg,
                avgRating: parseFloat(seller.avg_rating ?? 0),
                totalOrders: parseInt(seller.total_orders ?? 0),
                badges: badgesRes.rows.map(b => b.badge_type)
            },
            products: productsRes.rows
        });
    } catch (err) {
        console.error('[GetPublicSellerProfile]', err);
        return res.status(500).json({ message: 'Failed to load seller profile.' });
    }
});

// ── RISK ASSESSMENT APIS (ADMIN) ──────────────────────────────

// 1. Risk Dashboard Overview
app.get('/api/admin/risk/dashboard', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    try {
        const overview = await db.query(`
            SELECT
                (SELECT COUNT(*)::int FROM seller_risk_flags WHERE status = 'OPEN') as open_flags,
                (SELECT COUNT(*)::int FROM seller_risk_flags WHERE status = 'INVESTIGATING') as investigating_flags,
                (SELECT COUNT(DISTINCT seller_id)::int FROM seller_risk_flags WHERE status IN ('OPEN', 'INVESTIGATING')) as flagged_sellers,
                (SELECT COUNT(*)::int FROM users WHERE role = 'seller' AND trust_category IN ('RISKY', 'HIGH_RISK') AND deleted_at IS NULL) as high_risk_sellers
        `);
        return res.json(overview.rows[0]);
    } catch (err) {
        console.error('[RiskDashboard]', err);
        return res.status(500).json({ message: 'Failed to retrieve risk dashboard details.' });
    }
});

// 2. Risk Flags List
app.get('/api/admin/risk/flags', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const status = req.query.status;
    let query = `
        SELECT rf.*, u.name as seller_name, u.email as seller_email, u.trust_score
        FROM seller_risk_flags rf
        JOIN users u ON rf.seller_id = u.id
    `;
    const params = [];
    if (status) {
        query += ` WHERE rf.status = $1`;
        params.push(status);
    }
    query += ` ORDER BY rf.created_at DESC`;
    try {
        const result = await db.query(query, params);
        return res.json({ flags: result.rows });
    } catch (err) {
        console.error('[GetRiskFlags]', err);
        return res.status(500).json({ message: 'Failed to fetch risk flags.' });
    }
});

// 3. Update Risk Flag Status
app.patch('/api/admin/risk/flags/:id', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const { status, resolutionNote } = req.body;
    if (!['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status update.' });
    }
    try {
        await db.query(
            `UPDATE seller_risk_flags
             SET status = $1, resolution_note = $2, resolved_by = $3, resolved_at = NOW(), updated_at = NOW()
             WHERE id = $4`,
            [status, resolutionNote || null, req.user.id, req.params.id]
        );
        return res.json({ success: true, status });
    } catch (err) {
        console.error('[UpdateRiskFlag]', err);
        return res.status(500).json({ message: 'Failed to update risk flag status.' });
    }
});

// ── TRUST SYSTEM ANALYTICS (ADMIN) ────────────────────────────
app.get('/api/admin/trust/analytics', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'COMPLIANCE_AUDITOR', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    try {
        const stats = await db.query(`
            SELECT
                AVG(trust_score)::numeric(5,2) as avg_trust_score,
                (SELECT COUNT(*)::int FROM users WHERE role='seller' AND verification_status='VERIFIED' AND deleted_at IS NULL) as verified_sellers,
                (SELECT COUNT(*)::int FROM users WHERE role='seller' AND verification_status='PENDING' AND deleted_at IS NULL) as pending_verifications,
                (SELECT COUNT(*)::int FROM seller_badges WHERE is_active=TRUE) as active_badges_awarded
            FROM users
            WHERE role = 'seller' AND deleted_at IS NULL
        `);
        return res.json(stats.rows[0]);
    } catch (err) {
        console.error('[TrustAnalytics]', err);
        return res.status(500).json({ message: 'Failed to load trust analytics.' });
    }
});

// ── NOTIFICATIONS SYSTEM APIS ─────────────────────────────────

// 1. Get User Notifications
app.get('/api/notifications', auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
            [req.user.id]
        );
        return res.json({ notifications: result.rows });
    } catch (err) {
        console.error('[GetNotifications]', err);
        return res.status(500).json({ message: 'Failed to load notifications.' });
    }
});

// 2. Mark Notification as Read
app.patch('/api/notifications/:id/read', auth, async (req, res) => {
    try {
        await db.query(
            `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE id = $1 AND user_id = $2`,
            [req.params.id, req.user.id]
        );
        return res.json({ success: true });
    } catch (err) {
        console.error('[MarkNotificationRead]', err);
        return res.status(500).json({ message: 'Failed to update notification.' });
    }
});

// 3. Mark All Notifications as Read
app.patch('/api/notifications/read-all', auth, async (req, res) => {
    try {
        await db.query(
            `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE user_id = $1 AND is_read = FALSE`,
            [req.user.id]
        );
        return res.json({ success: true });
    } catch (err) {
        console.error('[MarkAllNotificationsRead]', err);
        return res.status(500).json({ message: 'Failed to update notifications.' });
    }
});

// 4. Get Unread Count
app.get('/api/notifications/unread-count', auth, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT COUNT(*)::int as count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
            [req.user.id]
        );
        return res.json(result.rows[0]);
    } catch (err) {
        console.error('[GetUnreadNotificationsCount]', err);
        return res.status(500).json({ message: 'Failed to load notifications count.' });
    }
});

// ============================================================
//  SOCKET.IO
// ============================================================
io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Unauthorized'));
    try {
        socket.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        next(new Error('Invalid token'));
    }
});

io.on('connection', (socket) => {
    console.log(`[Socket] ${socket.user.email} connected (${socket.id})`);

    // Join user's personal room
    socket.join(`user:${socket.user.id}`);
    // Join trading personal room for trading notifications
    socket.join(`trading:user:${socket.user.id}`);

    socket.on('conversation:join', (convId) => {
        socket.join(`conv:${convId}`);
    });
    socket.on('conversation:leave', (convId) => {
        socket.leave(`conv:${convId}`);
    });

    // Trading P2P chat rooms
    socket.on('trading:join_chat', (conversationId) => {
        socket.join(`trading:chat:${conversationId}`);
    });
    socket.on('trading:leave_chat', (conversationId) => {
        socket.leave(`trading:chat:${conversationId}`);
    });

    socket.on('message:send', async ({ conversationId, content }) => {
        if (!content?.trim()) return;
        try {
            const msgId = uuid();
            await db.query(
                'INSERT INTO messages (id,conversation_id,sender_id,content) VALUES ($1,$2,$3,$4)',
                [msgId, conversationId, socket.user.id, content.trim()]
            );
            await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [conversationId]);
            io.to(`conv:${conversationId}`).emit('message:received', {
                id: msgId, conversationId, senderId: socket.user.id, senderRole: resolveSenderRole(socket.user),
                content: content.trim(), createdAt: new Date().toISOString(),
            });
        } catch (err) {
            socket.emit('error', { message: 'Failed to send message' });
        }
    });

    socket.on('typing', ({ conversationId, isTyping }) => {
        socket.to(`conv:${conversationId}`).emit('typing', { conversationId, isTyping, userId: socket.user.id });
    });

    socket.on('order:join', (orderId) => socket.join(`order:${orderId}`));

    socket.on('disconnect', () => {
        console.log(`[Socket] ${socket.user.email} disconnected`);
    });
});

// ── Normalize helpers ─────────────────────────────────────
function normalize(row) {
    const sellerCurrency = normalizeCurrencyCode(row.seller_currency) || 'USD';
    return {
        id: row.id, name: row.name, price: parseFloat(row.price),
        originalPrice: row.original_price ? parseFloat(row.original_price) : null,
        sellerCurrency,
        sellerPrice: row.seller_price === null || row.seller_price === undefined
            ? parseFloat(row.price ?? 0)
            : parseFloat(row.seller_price),
        sellerOriginalPrice:
            row.seller_original_price === null || row.seller_original_price === undefined
                ? (row.original_price ? parseFloat(row.original_price) : null)
                : parseFloat(row.seller_original_price),
        discount: row.discount == null ? null : parseInt(row.discount, 10),
        image: Array.isArray(row.images) ? row.images[0] : null,
        images: row.images ?? [],
        rating: parseFloat(row.avg_rating ?? 0),
        reviewCount: parseInt(row.review_count ?? 0),
        stock: parseInt(row.stock ?? 0),
        category: row.category,
        condition: row.condition ?? 'NEW',
        conditionNote: row.condition_note ?? null,
        sellerId: row.seller_id,
        sellerName: row.seller_name,
        sellerVerified: row.seller_verified ?? false,
        escrowFee: parseFloat(row.escrow_fee ?? 2.50),
    };
}

function normalizeDetail(row) {
    return {
        ...normalize(row),
        description: row.description,
        specs: normalizeProductTextList(row.specs, []),
        variants: normalizeProductTextList(row.variants, []),
        sellerRating: parseFloat(row.seller_rating ?? 0),
        sellerOrders: parseInt(row.seller_orders ?? 0),
    };
}

// ── Start ─────────────────────────────────────────────────
server.listen(PORT, () => {
    console.log(`\nTrustNest API running on http://localhost:${PORT}`);
    console.log(`   Socket.IO ready`);
    console.log(`   Environment: ${process.env.NODE_ENV ?? 'development'}`);

    // Validate OAuth CORS configuration on startup
    if (!validateOAuthCorsConfiguration()) {
        console.error('   ⚠ OAuth CORS configuration validation failed');
    }

    db.query('SELECT 1')
        .then(async () => {
            await ensureUserProfileColumns();
            await ensureProductColumns();
            await ensureMessageColumns();
            await ensureOrderTrackingLocationTable();
            await ensureFeedbackTable();
            await ensureTrustSystemTables();
            await ensureAdminSystemTables();
            await ensureEscrowFinancialTables();
            await ensureTradingTables();
            await ensureGoogleOAuthColumns();
            await processDueAccountDeletions();
            await processExpiredArchivedProducts();
            console.log('   Database: connected');
            console.log('   User/profile columns: ready');
            console.log('   Product columns: ready\n');
            console.log('   Message columns: ready\n');
            console.log('   Tracking map tables: ready\n');
            console.log('   Feedback table: ready\n');
            console.log('   Admin system tables: ready\n');
            console.log('   Escrow financial tables: ready\n');
            console.log('   Trading tables: ready\n');
            console.log('   Google OAuth columns: ready\n');
            setInterval(processDueAccountDeletions, ACCOUNT_DELETION_CHECK_INTERVAL_MS);
            setInterval(processExpiredArchivedProducts, PRODUCT_ARCHIVE_CHECK_INTERVAL_MS);
            setInterval(releaseEscrowFundsJob, ESCROW_RELEASE_JOB_INTERVAL_MS);
        })
        .catch((err) => {
            const mapped = mapDbError(err, 'Database connection failed');
            console.error(`   Database: ${mapped.message}`);
            console.error('   Hint: update DATABASE_URL (or PG*/DB_* vars) in .env and restart server.\n');
        });
});

server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
        console.error(`[Server] Port ${PORT} is already in use. Stop the other process or set a different PORT in .env.`);
        return;
    }
    if (err?.code === 'EACCES') {
        console.error(`[Server] No permission to bind port ${PORT}. Use another PORT in .env.`);
        return;
    }
    console.error('[Server] Failed to start:', err?.message ?? err);
});

module.exports = app;