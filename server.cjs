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
const helmet = require('helmet');
const { createPrivateEvidenceStorage } = require('./backend/src/storage/privateEvidenceStorage.cjs');
const { applyDeliveryFoundationMigration } = require('./backend/src/database/applyDeliveryFoundationMigration.cjs');
const { applyDeliveryDomainMigration } = require('./backend/src/database/applyDeliveryDomainMigration.cjs');
const { createRequireLegacySellerOnly, createRequireStoreHubRole } = require('./backend/src/middleware/storeHubAccess.cjs');
const { createRequireBuyerAccount, createRequireSellerType } = require('./backend/src/middleware/storeHubBusinessAccess.cjs');
const { resolveStartupDbMode, verifyReleaseRequirements } = require('./backend/src/database/releaseControls.cjs');
const { prepareDatabaseForStartup, listenAfterDatabaseInitialization } = require('./backend/src/database/startupBoundary.cjs');

// ── Optional integrations (graceful fallback if not configured) ──
let stripe, AWS, redis;

function createMemoryRedisFallback() {
    const store = new Map();
    const timers = new Map();
    const expireKey = (k, ttl) => {
        if (timers.has(k)) clearTimeout(timers.get(k));
        timers.set(k, setTimeout(() => {
            store.delete(k);
            timers.delete(k);
        }, ttl * 1000));
    };
    return {
        get: (k) => Promise.resolve(store.get(k) ?? null),
        getdel: (k) => {
            const value = store.get(k) ?? null;
            store.delete(k);
            if (timers.has(k)) clearTimeout(timers.get(k));
            timers.delete(k);
            return Promise.resolve(value);
        },
        set: (k, v, ...args) => { store.set(k, v); return Promise.resolve('OK'); },
        setex: (k, ttl, v) => { store.set(k, v); expireKey(k, ttl); return Promise.resolve('OK'); },
        del: (k) => {
            const existed = store.delete(k);
            if (timers.has(k)) clearTimeout(timers.get(k));
            timers.delete(k);
            return Promise.resolve(existed ? 1 : 0);
        },
        exists: (k) => Promise.resolve(store.has(k) ? 1 : 0),
        incr: (k) => {
            const next = Number.parseInt(store.get(k) ?? '0', 10) + 1;
            store.set(k, String(next));
            return Promise.resolve(next);
        },
        expire: (k, ttl) => {
            if (!store.has(k)) return Promise.resolve(0);
            expireKey(k, ttl);
            return Promise.resolve(1);
        },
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
    console.warn('[AWS S3] ⚠ AWS credentials not set — public media uses local storage; sensitive uploads are disabled');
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
const SELLER_ONBOARDING_DOCUMENT_MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024;
const DELIVERY_EVIDENCE_MAX_AGGREGATE_BYTES = 25 * 1024 * 1024;
const deliveryEvidenceMemoryStorage = {
    _handleFile(req, file, callback) {
        const requestState = req._deliveryEvidenceUpload ??= { bytes: 0 };
        const chunks = [];
        let fileBytes = 0;
        let settled = false;
        file.stream.on('data', (chunk) => {
            fileBytes += chunk.length;
            requestState.bytes += chunk.length;
            if (requestState.bytes > DELIVERY_EVIDENCE_MAX_AGGREGATE_BYTES) {
                if (!settled) {
                    settled = true;
                    const error = new Error('Delivery evidence aggregate limit exceeded.');
                    error.code = 'LIMIT_EVIDENCE_AGGREGATE';
                    callback(error);
                }
                chunks.length = 0;
                file.stream.resume();
                return;
            }
            if (!settled) chunks.push(chunk);
        });
        file.stream.on('error', (error) => {
            if (!settled) { settled = true; callback(error); }
        });
        file.stream.on('end', () => {
            if (!settled) {
                settled = true;
                callback(null, { buffer: Buffer.concat(chunks, fileBytes), size: fileBytes });
            }
        });
    },
    _removeFile(_req, file, callback) { delete file.buffer; callback(null); },
};
const deliveryEvidenceUpload = multer({
    storage: deliveryEvidenceMemoryStorage,
    limits: { fileSize: 10 * 1024 * 1024, files: 10, fields: 6, fieldSize: 32 * 1024, parts: 16 },
    fileFilter: (_req, file, callback) => {
        if (['image/jpeg', 'image/png', 'application/pdf'].includes(String(file.mimetype || '').toLowerCase())) {
            return callback(null, true);
        }
        const error = new Error('Evidence media type is not allowed.');
        error.code = 'EVIDENCE_INVALID';
        error.status = 422;
        return callback(error);
    },
});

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

const sellerOnboardingDocumentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: SELLER_ONBOARDING_DOCUMENT_MAX_FILE_SIZE_BYTES, files: 1 },
    fileFilter: (_, file, cb) => {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
        cb(null, allowed.includes(String(file.mimetype || '').toLowerCase()));
    },
});

const storeHubOwnerApplicationUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024, files: 6, fields: 1, fieldSize: 64 * 1024, parts: 7 },
    fileFilter: (_, file, cb) => {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
        cb(null, allowed.includes(String(file.mimetype || '').toLowerCase()));
    },
});

// ── Config ────────────────────────────────────────────────
const PORT = process.env.PORT ?? 4000;
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';
const SALT_ROUNDS = 12;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
const SELLER_CLIENT_ORIGIN = (process.env.SELLER_CLIENT_ORIGIN ?? CLIENT_ORIGIN).replace(/\/+$/, '');
const PASSWORD_RESET_TTL_SECONDS = parseInt(process.env.PASSWORD_RESET_TTL_SECONDS ?? '900', 10);
const PASSWORD_RESET_USED_TTL_SECONDS = parseInt(process.env.PASSWORD_RESET_USED_TTL_SECONDS ?? '86400', 10);
const EMAIL_VERIFICATION_TTL_SECONDS = parseInt(process.env.EMAIL_VERIFICATION_TTL_SECONDS ?? '86400', 10);
const PASSWORD_RESET_EMAIL_PROVIDER = (process.env.PASSWORD_RESET_EMAIL_PROVIDER ?? 'console').toLowerCase();
const PASSWORD_RESET_EMAIL_FROM = process.env.PASSWORD_RESET_EMAIL_FROM ?? 'no-reply@trustnest.local';
const PASSWORD_RESET_EMAIL_FROM_NAME = process.env.PASSWORD_RESET_EMAIL_FROM_NAME ?? 'TrustNest';
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY ?? '';
const TWILIO_SENDGRID_API_KEY = process.env.TWILIO_SENDGRID_API_KEY ?? '';
const RESEND_API_KEY = process.env.RESEND_API_KEY ?? '';
const ALPHA_EMAIL_MODE = (String(process.env.ALPHA_EMAIL_MODE).trim().toLowerCase() || 'console');
const ALPHA_EMAIL_ALLOWLIST = String(process.env.ALPHA_EMAIL_ALLOWLIST ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
const SENSITIVE_EVIDENCE_STORAGE_MODE = String(
    process.env.SENSITIVE_EVIDENCE_STORAGE_MODE ?? 'disabled'
).trim().toLowerCase();
const SENSITIVE_EVIDENCE_S3_BUCKET = String(process.env.SENSITIVE_EVIDENCE_S3_BUCKET ?? '').trim();
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';
const SERVER_URL = (process.env.SERVER_URL ?? `http://localhost:${PORT}`).replace(/\/+$/, '');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '7d';
const JWT_ISSUER = process.env.JWT_ISSUER ?? '';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? '';
const QR_TOKEN_TTL_SECONDS = Math.max(60, parseInt(process.env.QR_TOKEN_TTL_SECONDS ?? '3600', 10));
const QR_SIGNING_SECRET = process.env.QR_SIGNING_SECRET ?? JWT_SECRET;
const JSON_BODY_LIMIT = process.env.JSON_BODY_LIMIT ?? '1mb';
const URL_ENCODED_BODY_LIMIT = process.env.URL_ENCODED_BODY_LIMIT ?? '1mb';
const CURRENCY_RATES_BASE = 'PHP';
const CURRENCY_RATES_PROVIDER_URL = process.env.CURRENCY_RATES_PROVIDER_URL ?? 'https://open.er-api.com/v6/latest';
const REVERSE_GEOCODE_PROVIDER_URL = process.env.REVERSE_GEOCODE_PROVIDER_URL ?? 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const REVERSE_GEOCODE_FALLBACK_URL = process.env.REVERSE_GEOCODE_FALLBACK_URL ?? 'https://nominatim.openstreetmap.org/reverse';
const REVERSE_GEOCODE_TIMEOUT_MS = Math.max(
    1000,
    parseInt(process.env.REVERSE_GEOCODE_TIMEOUT_MS ?? '8000', 10)
);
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
const ESCROW_RELEASE_JOB_INTERVAL_MS = Math.max(60 * 1000, parseInt(process.env.ESCROW_RELEASE_JOB_INTERVAL_MS ?? '300000', 10));
const ESCROW_LARGE_TRANSACTION_THRESHOLD = Math.max(1, Number.parseFloat(process.env.ESCROW_LARGE_TRANSACTION_THRESHOLD ?? '50000'));
const ADMIN_BOOTSTRAP_KEY = process.env.ADMIN_BOOTSTRAP_KEY ?? '';
const ADMIN_COMPANY_EMAIL_DOMAIN = String(process.env.ADMIN_COMPANY_EMAIL_DOMAIN ?? '').trim().toLowerCase();
const ADMIN_INVITE_TTL_HOURS = parseInt(process.env.ADMIN_INVITE_TTL_HOURS ?? '168', 10);
const IT_MASTER_PASSWORD = process.env.IT_MASTER_PASSWORD ?? '';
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
    'ADMIN',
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

if (process.env.NODE_ENV === 'production' && JWT_SECRET === 'dev-secret-change-in-prod') {
    throw new Error('JWT_SECRET must be set to a strong production secret.');
}

if (process.env.NODE_ENV === 'production' && !process.env.IT_MASTER_PASSWORD) {
    console.warn('[Security] IT_MASTER_PASSWORD is not configured; /api/admin/team/generate-code-it will be unavailable.');
}

// ── Database (centralized) ───────────────────────────────
const { db } = require('./backend/db.cjs');
const { BusinessRepository } = require('./backend/src/repositories/BusinessRepository.cjs');
const businessRepository = new BusinessRepository({ db });

// Utilities and middleware extracted to backend modules
const utils = require('./backend/utils.cjs');
const {
    auth,
    configureTokenRevocation,
    isTokenRevoked,
    revokeToken,
    requireRoles,
    requireBuyerAccount: requireBuyerAccountBase,
    requireSellerAccount: requireSellerAccountBase,
    requireAdminRoles,
    requireAdmin,
    requireActiveAssignment,
    requireModuleAccess,
    requirePermissionCheck,
    getActiveAdminAssignment,
    hasPermission,
    PERMISSIONS,
} = require('./backend/middleware/auth.cjs');
configureTokenRevocation({ redis });
const { registerModularRoutes } = require('./backend/src/bootstrap/registerRoutes.cjs');
const { createMaintenanceJobs } = require('./backend/jobs/maintenance.cjs');
const { createReleaseEscrowJob } = require('./backend/jobs/escrowRelease.cjs');
const { createJobRegistry } = require('./backend/jobs/index.cjs');
const { normalizeSellerProduct } = require('./backend/src/utils/sellerHelpers.cjs');
const {
    createRateLimitKey,
    createRateLimiter,
    createRequestIdMiddleware,
    createSecurityHeaderMiddleware,
    createSecurityLogger,
} = require('./backend/src/middleware/security.cjs');
const {
    categorizeGoogleOAuthError: _categorizeGoogleOAuthError,
    logGoogleOAuthError: _logGoogleOAuthError,
    createGoogleOAuthErrorResponse: _createGoogleOAuthErrorResponse,
    extractPortalSuggestion: _extractPortalSuggestion,
    normalizeAccountType: _normalizeAccountType,
    sanitizeAvatarUrl: _sanitizeAvatarUrl,
    mapAvatarUploadError: _mapAvatarUploadError,
    normalizeAdminDepartment: _normalizeAdminDepartment,
    isAllowedAdminCompanyEmail: _isAllowedAdminCompanyEmail,
    hashInviteCode: _hashInviteCode,
    evaluateSellerQualification: _evaluateSellerQualification,
    buildPasswordResetEmail: _buildPasswordResetEmail,
    getPortalRole: _getPortalRole,
    getCorrectPortal: _getCorrectPortal,
    isPortalMatchUser: _isPortalMatchUser,
    validatePortalAccess: _validatePortalAccess,
    getRoleDescription: _getRoleDescription,
    getSellerTypeForPortal: _getSellerTypeForPortal,
    isValidGoogleProfilePictureUrl: _isValidGoogleProfilePictureUrl,
    getDefaultProfilePictureUrl: _getDefaultProfilePictureUrl,
    generateColorFromString: _generateColorFromString,
    buildGoogleAuthUrl: _buildGoogleAuthUrl,
    verifyDataMinimizationCompliance: _verifyDataMinimizationCompliance,
    validateOAuthCorsConfiguration: _validateOAuthCorsConfiguration,
} = require('./backend/src/utils/authHelpers.cjs');

// ── Enhanced CORS Configuration for OAuth Security ──────
const allowedOrigins = [
    CLIENT_ORIGIN,
    SELLER_CLIENT_ORIGIN,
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
app.set('trust proxy', process.env.TRUST_PROXY ?? (process.env.NODE_ENV === 'production' ? 1 : 'loopback'));
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        credentials: true,
        methods: ['GET', 'POST']
    },
});
let backgroundJobs = null;
let shutdownStarted = false;
const securityLogger = createSecurityLogger({ logger: console });
const apiRateLimiter = createRateLimiter({
    redis,
    logger: securityLogger,
    namespace: 'api_general',
    windowMs: 60 * 1000,
    max: parseInt(process.env.API_RATE_LIMIT_PER_MINUTE ?? '600', 10),
    message: 'Too many API requests. Please slow down and try again shortly.',
});

// ── Enhanced Middleware ───────────────────────────────────
app.use(createRequestIdMiddleware());
app.use(createSecurityHeaderMiddleware({
    helmet,
    clientOrigin: CLIENT_ORIGIN,
    clientOrigins: [SELLER_CLIENT_ORIGIN],
    serverUrl: SERVER_URL,
    isProduction: process.env.NODE_ENV === 'production',
}));
app.use(cors(corsOptions));
const jsonParser = express.json({ limit: JSON_BODY_LIMIT });
app.use((req, res, next) => {
    if (req.originalUrl?.startsWith('/api/webhooks/stripe')) return next();
    return jsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: URL_ENCODED_BODY_LIMIT }));
app.use('/api', apiRateLimiter);


// auth, RBAC and helpers are provided by backend modules (see backend/middleware and backend/utils)
// `auth`, `requireRoles`, etc. are attached from backend/middleware/auth

// ── Helpers ───────────────────────────────────────────────
const signToken = (user, sellerContext = null) =>
    jwt.sign(
        {
            jti: uuid(),
            id: user.id,
            email: user.email,
            role: user.role ?? 'buyer',
            adminRole: user.admin_role ?? null,
            sellerType: user.seller_type ?? null,
            sellerCanSell: Boolean(user.seller_can_sell),
            tokenVersion: Number(user.auth_token_version ?? user.token_version ?? 0),
            ...(sellerContext?.storeHub === true ? {
                storeHub: true,
                storeHubRelationshipId: sellerContext.storeHubRelationshipId,
                storeHubBusinessId: sellerContext.storeHubBusinessId,
                storeHubRelationshipType: sellerContext.storeHubRelationshipType,
            } : {}),
            businessId: sellerContext?.businessId ?? null,
            membershipId: sellerContext?.membershipId ?? null,
            membershipRole: sellerContext?.membershipRole ?? null,
            sellerAccountId: sellerContext?.sellerAccountId ?? sellerContext?.resourceOwnerId ?? null,
        },
        JWT_SECRET,
        {
            expiresIn: JWT_EXPIRES_IN,
            ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
            ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
        }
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

// Utility helpers (moved to backend/utils)
const { parseDateSafe, isDateDue, finalizeAccountDeletion, formatError, normalizeAdminRole, ensureAdminRole, resolveSenderRole } = utils;
const { processDueAccountDeletions, processExpiredArchivedProducts } = createMaintenanceJobs({
    db,
    finalizeAccountDeletion,
    formatError,
});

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

// ── Auth helpers (delegating to backend/src/utils/authHelpers.cjs) ────────
// Thin wrappers that close over module-level config so existing callsites work unchanged.

function categorizeGoogleOAuthError(error, context) { return _categorizeGoogleOAuthError(error, context); }
function logGoogleOAuthError(operation, error, context) { return _logGoogleOAuthError(operation, error, context); }
function createGoogleOAuthErrorResponse(error, portal, source) { return _createGoogleOAuthErrorResponse(error, portal, source); }
function extractPortalSuggestion(msg) { return _extractPortalSuggestion(msg); }
function normalizeAccountType(value) { return _normalizeAccountType(value); }
function sanitizeAvatarUrl(value) { return _sanitizeAvatarUrl(value, sanitizeText); }
function mapAvatarUploadError(err) { return _mapAvatarUploadError(err, PROFILE_AVATAR_MAX_FILE_SIZE_BYTES); }
function normalizeAdminDepartment(value, fallback) { return _normalizeAdminDepartment(value, fallback, ADMIN_DEPARTMENT_VALUES); }
function isAllowedAdminCompanyEmail(emailValue) { return _isAllowedAdminCompanyEmail(emailValue, ADMIN_COMPANY_EMAIL_DOMAIN, normalizeEmail); }
function hashInviteCode(code) { return _hashInviteCode(code); }
function evaluateSellerQualification(input) { return _evaluateSellerQualification(input, sanitizeText); }
function buildPasswordResetEmail(opts) { return _buildPasswordResetEmail(opts); }
function getPortalRole(portal) { return _getPortalRole(portal); }
function getCorrectPortal(user) { return _getCorrectPortal(user); }
function isPortalMatchUser(portal, user) { return _isPortalMatchUser(portal, user); }
function validatePortalAccess(portal, user) { return _validatePortalAccess(portal, user); }
function getRoleDescription(role, sellerType) { return _getRoleDescription(role, sellerType); }
function getSellerTypeForPortal(portal) { return _getSellerTypeForPortal(portal); }
function isValidGoogleProfilePictureUrl(url) { return _isValidGoogleProfilePictureUrl(url); }
function getDefaultProfilePictureUrl(user) { return _getDefaultProfilePictureUrl(user); }
function generateColorFromString(str) { return _generateColorFromString(str); }
function buildGoogleAuthUrl(state) { return _buildGoogleAuthUrl(state, { GOOGLE_CLIENT_ID, SERVER_URL }); }
function verifyDataMinimizationCompliance(data) { return _verifyDataMinimizationCompliance(data); }
function validateOAuthCorsConfiguration() { return _validateOAuthCorsConfiguration(CLIENT_ORIGIN, allowedOrigins); }

async function ensureUserProfileColumns() {
    await db.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS birthdate DATE,
      ADD COLUMN IF NOT EXISTS age INTEGER CHECK (age IS NULL OR age BETWEEN 0 AND 130),
      ADD COLUMN IF NOT EXISTS sex TEXT,
      ADD COLUMN IF NOT EXISTS marital_status TEXT,
      ADD COLUMN IF NOT EXISTS lives_in TEXT,
      ADD COLUMN IF NOT EXISTS first_name TEXT,
      ADD COLUMN IF NOT EXISTS middle_name TEXT,
      ADD COLUMN IF NOT EXISTS last_name TEXT,
      ADD COLUMN IF NOT EXISTS email_verification_status TEXT NOT NULL DEFAULT 'PENDING',
      ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS phone_verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
      ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS admin_role TEXT,
      ADD COLUMN IF NOT EXISTS admin_employee_id TEXT,
      ADD COLUMN IF NOT EXISTS store_hub_employee_id TEXT,
      ADD COLUMN IF NOT EXISTS admin_department TEXT,
      ADD COLUMN IF NOT EXISTS seller_type TEXT,
      ADD COLUMN IF NOT EXISTS seller_onboarding_step INTEGER NOT NULL DEFAULT 1 CHECK (seller_onboarding_step BETWEEN 1 AND 5),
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
    await db.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_seller_onboarding_step_check');
    await db.query("ALTER TABLE users ADD CONSTRAINT users_seller_onboarding_step_check CHECK (seller_onboarding_step BETWEEN 1 AND 5)").catch(() => { });
    await db.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_verification_status_check');
    await db.query("ALTER TABLE users ADD CONSTRAINT users_email_verification_status_check CHECK (email_verification_status IN ('PENDING','VERIFIED','REJECTED'))").catch(() => { });
    await db.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_verification_status_check');
    await db.query("ALTER TABLE users ADD CONSTRAINT users_phone_verification_status_check CHECK (phone_verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED'))").catch(() => { });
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
     WHERE role = 'seller'
       AND seller_type IS NULL
  `);
    await db.query(`
    UPDATE users
       SET preferred_currency = 'PHP'
     WHERE role = 'seller'
       AND (preferred_currency IS NULL OR UPPER(TRIM(preferred_currency)) <> 'PHP')
  `);
    await db.query(`
    UPDATE users
       SET admin_role = 'ADMIN',
           admin_department = NULL
     WHERE role='admin'
       AND (admin_role IS DISTINCT FROM 'ADMIN' OR admin_department IS NOT NULL)
  `);
    await db.query(`
    ALTER TABLE users
      DROP CONSTRAINT IF EXISTS users_admin_role_check
  `);
    await db.query(`
    ALTER TABLE users
      ADD CONSTRAINT users_admin_role_check CHECK (
        admin_role IS NULL OR admin_role = 'ADMIN'
      )
  `);
}

async function ensureAdminSystemTables() {
    // Note: admin_invites and admin_codes are decommissioned and retired under Job 2.6.2 Gate 9.
    // admin_seller_actions remains operational.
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
}

async function ensureAdminEnrollmentAuthorization() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20261008_job262_enrollment_authorization.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
}

async function ensureCollaborationTables() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20260921_job28_collaboration.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
}

async function ensureDeliveryFoundationTables() {
    const foundation = await applyDeliveryFoundationMigration(db);
    const domain = await applyDeliveryDomainMigration(db);
    return { foundation, domain };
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
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_settlement_releases_unique_completed
        ON settlement_releases (order_id, seller_id) WHERE status = 'COMPLETED'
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
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_full
        ON escrow_refunds (order_id, seller_id) WHERE refund_type = 'FULL'
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_partial
        ON escrow_refunds (order_id, seller_id, amount) WHERE refund_type = 'PARTIAL'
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
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_freezes_unique_frozen
        ON escrow_freezes (order_id, seller_id) WHERE status = 'FROZEN'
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

/**
 * Reconciles the seller organization boundary without changing any existing
 * seller_id foreign keys used by products, orders, wallets, escrow, or chat.
 * Existing seller users are deterministically backfilled as the owner of one
 * business and receive one active owner membership.
 */
async function ensureSellerBusinessTables() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS businesses (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
            legacy_source_user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
            display_name TEXT NOT NULL,
            legal_name TEXT,
            business_type TEXT,
            business_address TEXT,
            barangay TEXT,
            business_city TEXT,
            business_region TEXT,
            postal_code TEXT,
            business_country TEXT,
            business_contact_number TEXT,
            business_email TEXT,
            website_social TEXT,
            profile_image_url TEXT,
            verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
                CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED')),
            status TEXT NOT NULL DEFAULT 'ACTIVE'
                CHECK (status IN ('ACTIVE','SUSPENDED','INACTIVE')),
            migration_status TEXT NOT NULL DEFAULT 'READY'
                CHECK (migration_status IN ('READY','REVIEW_REQUIRED')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        ALTER TABLE businesses
            ADD COLUMN IF NOT EXISTS seller_account_id UUID REFERENCES users(id) ON DELETE SET NULL,
            ADD COLUMN IF NOT EXISTS legacy_source_user_id UUID,
            ADD COLUMN IF NOT EXISTS display_name TEXT,
            ADD COLUMN IF NOT EXISTS legal_name TEXT,
            ADD COLUMN IF NOT EXISTS business_type TEXT,
            ADD COLUMN IF NOT EXISTS business_address TEXT,
            ADD COLUMN IF NOT EXISTS barangay TEXT,
            ADD COLUMN IF NOT EXISTS business_city TEXT,
            ADD COLUMN IF NOT EXISTS business_region TEXT,
            ADD COLUMN IF NOT EXISTS latitude NUMERIC(9,6),
            ADD COLUMN IF NOT EXISTS longitude NUMERIC(9,6),
            ADD COLUMN IF NOT EXISTS postal_code TEXT,
            ADD COLUMN IF NOT EXISTS business_country TEXT,
            ADD COLUMN IF NOT EXISTS business_contact_number TEXT,
            ADD COLUMN IF NOT EXISTS business_email TEXT,
            ADD COLUMN IF NOT EXISTS website_social TEXT,
            ADD COLUMN IF NOT EXISTS profile_image_url TEXT,
            ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'UNVERIFIED',
            ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE',
            ADD COLUMN IF NOT EXISTS migration_status TEXT DEFAULT 'READY',
            ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
            ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
    `);
    await db.query(`
        DO $constraint$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.businesses'::regclass AND conname='businesses_map_coordinates_pair_check') THEN
                ALTER TABLE public.businesses ADD CONSTRAINT businesses_map_coordinates_pair_check
                    CHECK ((latitude IS NULL) = (longitude IS NULL)) NOT VALID;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.businesses'::regclass AND conname='businesses_map_coordinates_davao_check') THEN
                ALTER TABLE public.businesses ADD CONSTRAINT businesses_map_coordinates_davao_check
                    CHECK (latitude IS NULL OR (latitude BETWEEN 6.8 AND 7.5 AND longitude BETWEEN 125.1 AND 126.1)) NOT VALID;
            END IF;
        END;
        $constraint$;
        ALTER TABLE public.businesses VALIDATE CONSTRAINT businesses_map_coordinates_pair_check;
        ALTER TABLE public.businesses VALIDATE CONSTRAINT businesses_map_coordinates_davao_check;
    `);
    await db.query(`
        UPDATE businesses
           SET display_name = COALESCE(NULLIF(TRIM(display_name), ''), 'TrustNest business'),
               verification_status = COALESCE(NULLIF(TRIM(verification_status), ''), 'UNVERIFIED'),
               status = COALESCE(NULLIF(TRIM(status), ''), 'ACTIVE'),
               migration_status = COALESCE(NULLIF(TRIM(migration_status), ''), 'READY'),
               updated_at = COALESCE(updated_at, NOW())
         WHERE display_name IS NULL
            OR TRIM(display_name) = ''
            OR verification_status IS NULL
            OR status IS NULL
            OR migration_status IS NULL
    `);
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_legacy_source_user
            ON businesses (legacy_source_user_id)
         WHERE legacy_source_user_id IS NOT NULL
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_businesses_seller_account ON businesses (seller_account_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses (status, verification_status)`);

    await db.query(`
        CREATE TABLE IF NOT EXISTS business_memberships (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company_email TEXT NOT NULL,
            business_role TEXT NOT NULL DEFAULT 'STAFF'
                CHECK (business_role IN ('OWNER','MANAGER','STAFF')),
            status TEXT NOT NULL DEFAULT 'ACTIVE'
                CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','REVOKED')),
            invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
            joined_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (business_id, user_id),
            UNIQUE (business_id, company_email)
        )
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_business_memberships_user_status
            ON business_memberships (user_id, status)
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_business_memberships_business_status
            ON business_memberships (business_id, status)
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_invitations (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
            email TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            business_role TEXT NOT NULL DEFAULT 'STAFF'
                CHECK (business_role IN ('MANAGER','STAFF')),
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','ACCEPTED','EXPIRED','REVOKED')),
            invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            accepted_at TIMESTAMPTZ,
            accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
            revoked_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_invitations_email ON seller_invitations (email, status, expires_at)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_invitations_business ON seller_invitations (business_id, status)`);

    await db.query(`
        INSERT INTO businesses (
            id,
            seller_account_id,
            legacy_source_user_id,
            display_name,
            legal_name,
            business_type,
            business_address,
            business_city,
            business_country,
            verification_status,
            status,
            migration_status
        )
        SELECT
            gen_random_uuid(),
            u.id,
            u.id,
            COALESCE(NULLIF(TRIM(u.store_name), ''), NULLIF(TRIM(u.name), ''), 'TrustNest business'),
            NULLIF(TRIM(u.store_name), ''),
            u.business_type,
            u.business_address,
            u.business_city,
            u.business_country,
            COALESCE(u.verification_status, 'UNVERIFIED'),
            CASE
                WHEN u.deleted_at IS NOT NULL THEN 'INACTIVE'
                WHEN COALESCE(u.verification_status, 'UNVERIFIED') = 'SUSPENDED' THEN 'SUSPENDED'
                ELSE 'ACTIVE'
            END,
            CASE
                WHEN NULLIF(TRIM(u.store_name), '') IS NULL THEN 'REVIEW_REQUIRED'
                ELSE 'READY'
            END
        FROM users u
        LEFT JOIN businesses existing ON existing.legacy_source_user_id = u.id
        WHERE u.role = 'seller'
          AND existing.id IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM businesses owned
              WHERE owned.seller_account_id = u.id
          )
    `);
    await db.query(`
        INSERT INTO business_memberships (
            id, business_id, user_id, company_email, business_role, status, joined_at
        )
        SELECT
            gen_random_uuid(),
            b.id,
            u.id,
            LOWER(u.email),
            'OWNER',
            CASE WHEN u.deleted_at IS NULL THEN 'ACTIVE' ELSE 'REVOKED' END,
            NOW()
        FROM users u
        JOIN businesses b ON b.legacy_source_user_id = u.id
        LEFT JOIN business_memberships existing
          ON existing.business_id = b.id
         AND existing.user_id = u.id
        WHERE u.role = 'seller'
          AND existing.id IS NULL
    `);
}

async function ensureStoreHubBusinessDataStage4() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20260928_store_hub_business_data_stage4.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
}

async function ensureStoreHubProductCatalogStage4() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20260929_store_hub_product_catalog_stage4.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
}

async function ensureStoreHubCatalogAuthoritativeProductData() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20261014_store_hub_catalog_authoritative_product_data.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
}

async function ensureDeliveryDeclineContactStage5() {
    const migrationPath = path.resolve(__dirname, 'scripts/migrations/20260929_delivery_decline_contact_stage5.sql');
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.query(migrationSql);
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
       SET seller_currency = 'PHP',
           seller_price = COALESCE(seller_price, price),
           seller_original_price = CASE
             WHEN seller_original_price IS NULL THEN original_price
             ELSE seller_original_price
           END
     WHERE seller_currency IS DISTINCT FROM 'PHP'
        OR seller_price IS DISTINCT FROM COALESCE(seller_price, price)
        OR seller_original_price IS DISTINCT FROM COALESCE(seller_original_price, original_price)
  `);
    await db.query('ALTER TABLE products DROP CONSTRAINT IF EXISTS products_seller_currency_check');
    await db.query("ALTER TABLE products ADD CONSTRAINT products_seller_currency_check CHECK (seller_currency = 'PHP')").catch(() => { });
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
      ADD COLUMN IF NOT EXISTS attachment_url TEXT,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ
  `);
    try {
        await db.query('ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_content_check');
    } catch (err) {
        // Ignore if constraint name is different
    }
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

async function ensureOrderCheckoutKeyColumn() {
    await db.query('ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_key TEXT');
    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_buyer_checkout_key
        ON orders (buyer_id, checkout_key)
        WHERE checkout_key IS NOT NULL
    `);
}

async function ensureP15AuthorizationSchema() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS order_handover_tokens (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          consumed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        CREATE INDEX IF NOT EXISTS idx_order_handover_tokens_active
          ON order_handover_tokens (order_id, buyer_id, expires_at)
          WHERE consumed_at IS NULL
    `);
    await db.query('ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolution_note TEXT');
    await db.query('ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id) ON DELETE SET NULL');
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

const TRUST_NOTIFICATION_TYPES = Object.freeze([
    'VERIFICATION_SUBMITTED', 'VERIFICATION_APPROVED', 'VERIFICATION_REJECTED',
    'TRUST_SCORE_CHANGED', 'BADGE_EARNED', 'BADGE_LOST', 'RISK_WARNING',
    'VERIFICATION_EXPIRING', 'INFO_REQUESTED', 'MESSAGE', 'GENERAL',
    'ORDER_CREATED', 'ORDER_PLACED', 'ORDER_CONFIRMED', 'ORDER_SHIPPED',
    'DELIVERY_ASSIGNED', 'DELIVERY_ACCEPTED', 'DELIVERY_DECLINED', 'DELIVERY_CANCELLED',
    'ORDER_OUT_FOR_DELIVERY', 'DELIVERY_IN_PROGRESS', 'ORDER_DELIVERED', 'DELIVERY_COMPLETED', 'DELIVERY_FAILED',
    'DISPUTE_OPENED', 'DISPUTE_RESOLVED',
    'STORE_HUB_VERIFICATION_UPDATED', 'STORE_HUB_WORKFORCE_INVITATION_ACCEPTED',
    'STORE_HUB_PAYOUT_CHANGE_REQUESTED', 'INVENTORY_LOW', 'OUT_OF_STOCK',
]);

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
    await db.query(`
        ALTER TABLE users
            ALTER COLUMN verification_status SET DEFAULT 'UNVERIFIED'
    `).catch(() => { });
    await db.query(`
        UPDATE users
           SET verification_status = 'UNVERIFIED'
         WHERE verification_status IS NULL
            OR trim(verification_status) = ''
    `).catch(() => { });
    await db.query(`
        ALTER TABLE users
            DROP CONSTRAINT IF EXISTS users_verification_status_check
    `).catch(() => { });
    await db.query(`
        ALTER TABLE users
            ADD CONSTRAINT users_verification_status_check
            CHECK (verification_status IN ('UNVERIFIED','PENDING','VERIFIED','REJECTED','SUSPENDED'))
    `).catch(() => { });

    // 2. Seller Verifications Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_verifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('UNVERIFIED','INCOMPLETE','PENDING','SUBMITTED','UNDER_REVIEW',
                                  'VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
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

    // SH-RDY-06 (2026-10-04): the verification repository persists
    // suspension/reinstatement reasons. Keep this alignment best-effort so the
    // verify-only schema-coverage inventory is unchanged; the Store Hub
    // SELLER_VERIFICATION readiness group detects the feature-level dependency.
    await db.query(`ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS suspension_reason TEXT`).catch(() => { });
    await db.query(`ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS reinstatement_reason TEXT`).catch(() => { });

    // 3. Verification Documents Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS verification_documents (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            verification_id UUID NOT NULL REFERENCES seller_verifications(id) ON DELETE CASCADE,
            document_type TEXT NOT NULL
                CHECK (document_type IN ('GOVERNMENT_ID','SELFIE','BUSINESS_PERMIT','STORE_PHOTO','OTHER')),
            file_url TEXT NOT NULL,
            s3_key TEXT,
            storage_key TEXT,
            file_name TEXT,
            file_size INTEGER,
            mime_type TEXT,
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','APPROVED','VERIFIED',
                                  'REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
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
                                   'REQUEST_INFO','RESUBMITTED','EXPIRED','UNSUSPENDED',
                                   'UNDER_REVIEW','NEEDS_RESUBMISSION','PAYOUT_REVIEWED')),
            performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
            note TEXT,
            previous_status TEXT,
            new_status TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    await db.query('ALTER TABLE seller_verifications DROP CONSTRAINT IF EXISTS seller_verifications_status_check').catch(() => { });
    await db.query("ALTER TABLE seller_verifications ADD CONSTRAINT seller_verifications_status_check CHECK (status IN ('UNVERIFIED','INCOMPLETE','PENDING','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'))").catch(() => { });
    await db.query('ALTER TABLE verification_documents ADD COLUMN IF NOT EXISTS storage_key TEXT').catch(() => { });
    await db.query('ALTER TABLE verification_documents DROP CONSTRAINT IF EXISTS verification_documents_document_type_check').catch(() => { });
    await db.query("ALTER TABLE verification_documents ADD CONSTRAINT verification_documents_document_type_check CHECK (document_type IN ('GOVERNMENT_ID','GOVERNMENT_ID_FRONT','GOVERNMENT_ID_BACK','SELFIE','SELFIE_LIVENESS','BUSINESS_PERMIT','BUSINESS_REGISTRATION','TAX_DOCUMENT','PROOF_OF_ADDRESS','AUTHORIZATION_DOCUMENT','STORE_PHOTO','ADDITIONAL_COMPLIANCE','OTHER'))").catch(() => { });
    await db.query('ALTER TABLE verification_documents DROP CONSTRAINT IF EXISTS verification_documents_status_check').catch(() => { });
    await db.query("ALTER TABLE verification_documents ADD CONSTRAINT verification_documents_status_check CHECK (status IN ('PENDING','SUBMITTED','UNDER_REVIEW','APPROVED','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'))").catch(() => { });
    await db.query('ALTER TABLE verification_logs DROP CONSTRAINT IF EXISTS verification_logs_action_check').catch(() => { });
    await db.query("ALTER TABLE verification_logs ADD CONSTRAINT verification_logs_action_check CHECK (action IN ('SUBMITTED','APPROVED','REJECTED','SUSPENDED','REQUEST_INFO','RESUBMITTED','EXPIRED','UNSUSPENDED','UNDER_REVIEW','NEEDS_RESUBMISSION','PAYOUT_REVIEWED'))").catch(() => { });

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
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            data JSONB,
            is_read BOOLEAN NOT NULL DEFAULT FALSE,
            read_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    const notificationClient = await db.connect();
    try {
        await notificationClient.query('BEGIN');
        await notificationClient.query('ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check');
        await notificationClient.query(
            `ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (${TRUST_NOTIFICATION_TYPES.map((type) => `'${type}'`).join(',')}))`
        );
        await notificationClient.query('COMMIT');
    } catch (error) {
        await notificationClient.query('ROLLBACK');
        throw error;
    } finally {
        notificationClient.release();
    }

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

async function ensureSellerOnboardingTables() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_onboarding_applications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            business_id UUID REFERENCES businesses(id) ON DELETE SET NULL,
            current_step INTEGER NOT NULL DEFAULT 2 CHECK (current_step BETWEEN 2 AND 5),
            account_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED' CHECK (account_status IN ('ACCOUNT_CREATED','VERIFIED')),
            business_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (business_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            ownership_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (ownership_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            compliance_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (compliance_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            payout_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (payout_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            overall_status TEXT NOT NULL DEFAULT 'ACCOUNT_CREATED' CHECK (overall_status IN ('ACCOUNT_CREATED','BUSINESS_CREATED','OWNERSHIP_SUBMITTED','COMPLIANCE_INCOMPLETE','COMPLIANCE_SUBMITTED','COMPLIANCE_APPROVED','PAYOUT_SUBMITTED','PAYOUT_VERIFIED','PAYOUT_NEEDS_RESUBMISSION','UNDER_REVIEW','REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SELLER_ACTIVATED')),
            government_id_type TEXT,
            government_id_number_encrypted TEXT,
            registration_type TEXT,
            registration_number TEXT,
            registration_number_encrypted TEXT,
            tax_identification_number TEXT,
            tax_identification_number_encrypted TEXT,
            tax_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
            proof_of_address_type TEXT,
            rejection_reason TEXT,
            seller_activated BOOLEAN NOT NULL DEFAULT FALSE,
            version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`
        CREATE TABLE IF NOT EXISTS business_ownership (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
            registrant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            is_owner BOOLEAN NOT NULL,
            registrant_role TEXT NOT NULL,
            owner_representative_name TEXT NOT NULL,
            owner_id_number_encrypted TEXT NOT NULL,
            contact_number TEXT NOT NULL,
            authorization_type TEXT,
            authorization_document_id UUID REFERENCES verification_documents(id) ON DELETE SET NULL,
            status TEXT NOT NULL DEFAULT 'INCOMPLETE' CHECK (status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query('ALTER TABLE seller_onboarding_applications DROP CONSTRAINT IF EXISTS seller_onboarding_applications_overall_status_check');
    await db.query("ALTER TABLE seller_onboarding_applications ADD CONSTRAINT seller_onboarding_applications_overall_status_check CHECK (overall_status IN ('ACCOUNT_CREATED','BUSINESS_CREATED','OWNERSHIP_SUBMITTED','COMPLIANCE_INCOMPLETE','COMPLIANCE_SUBMITTED','COMPLIANCE_APPROVED','PAYOUT_SUBMITTED','PAYOUT_VERIFIED','PAYOUT_NEEDS_RESUBMISSION','UNDER_REVIEW','REJECTED','NEEDS_RESUBMISSION','SUSPENDED','SELLER_ACTIVATED'))").catch(() => { });
    await db.query(`
        CREATE TABLE IF NOT EXISTS beneficial_owners (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
            full_name TEXT NOT NULL,
            ownership_percentage NUMERIC(5,2) NOT NULL CHECK (ownership_percentage > 0 AND ownership_percentage <= 100),
            status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query('ALTER TABLE beneficial_owners DROP CONSTRAINT IF EXISTS beneficial_owners_status_check');
    await db.query("ALTER TABLE beneficial_owners ADD CONSTRAINT beneficial_owners_status_check CHECK (status IN ('SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED'))").catch(() => { });
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_payout_accounts (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
            method TEXT NOT NULL CHECK (method IN ('BANK_ACCOUNT')),
            account_holder_name TEXT NOT NULL,
            provider TEXT,
            account_identifier_encrypted TEXT NOT NULL,
            account_identifier_last4 TEXT NOT NULL,
            currency TEXT NOT NULL DEFAULT 'PHP' CHECK (currency = 'PHP'),
            verification_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (verification_status IN ('NOT_STARTED','INCOMPLETE','SUBMITTED','UNDER_REVIEW','VERIFIED','REJECTED','NEEDS_RESUBMISSION','SUSPENDED')),
            verification_reason TEXT,
            verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
            verified_at TIMESTAMPTZ,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_seller_payout_accounts_active_seller ON seller_payout_accounts (seller_id) WHERE is_active=TRUE`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_status ON seller_onboarding_applications (overall_status, updated_at DESC)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_onboarding_applications_business ON seller_onboarding_applications (business_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_business_ownership_registrant ON business_ownership (registrant_id, status)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_beneficial_owners_business ON beneficial_owners (business_id, status)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_seller_payout_accounts_business ON seller_payout_accounts (business_id, verification_status)`);
}

async function ensureTrustedDevicesTable() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS trusted_devices (
          id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          portal          TEXT        NOT NULL CHECK (portal IN ('buyer','seller','store_hub')),
          device_token_hash TEXT      NOT NULL,
          created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at      TIMESTAMPTZ NOT NULL,
          last_used_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, portal, device_token_hash)
        )
    `);
    // Databases created before Store Hub Remember Me shipped carry the older
    // portal CHECK ('buyer','seller'). Widen it (idempotently) so Store Hub
    // logins can persist trusted devices. Widening never invalidates existing
    // rows; the constraint name is the one Postgres auto-generates for both the
    // inline definition above and the legacy one.
    await db.query(`
        DO $$
        BEGIN
            ALTER TABLE trusted_devices DROP CONSTRAINT IF EXISTS trusted_devices_portal_check;
            ALTER TABLE trusted_devices
              ADD CONSTRAINT trusted_devices_portal_check CHECK (portal IN ('buyer','seller','store_hub'));
        EXCEPTION
            WHEN undefined_table THEN NULL;
            WHEN duplicate_object THEN NULL;
        END $$;
    `);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trusted_devices_user_portal ON trusted_devices (user_id, portal)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_trusted_devices_expires_at ON trusted_devices (expires_at)`);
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
        const notificationId = uuid();
        const result = await db.query(
            `INSERT INTO notifications (id, user_id, type, title, message, data)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, user_id, type, title, message, data, is_read, read_at, created_at`,
            [notificationId, userId, type, title, message, data ? JSON.stringify(data) : null]
        );
        // Broadcast via socket to room user:userId
        if (typeof io !== 'undefined') {
            const notification = result.rows[0];
            io.to(`user:${userId}`).emit('notification_received', {
                id: notification.id,
                userId: notification.user_id,
                type: notification.type,
                title: notification.title,
                message: notification.message,
                data: notification.data,
                isRead: notification.is_read,
                readAt: notification.read_at,
                createdAt: notification.created_at,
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

function sanitizeText(value, max = 300) {
    if (value === undefined || value === null) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return trimmed.slice(0, max);
}


const ESCROW_RELEASE_METHODS = new Set(['AUTO', 'MANUAL', 'ADMIN_OVERRIDE']);
const ESCROW_REFUND_TYPES = new Set(['FULL', 'PARTIAL']);
const ESCROW_ADJUSTMENT_DIRECTIONS = new Set(['CREDIT', 'DEBIT']);

function normalizeMoney(value, fallback = 0) {
    const amount = Number.parseFloat(String(value ?? fallback));
    return Number.isFinite(amount) ? amount : fallback;
}

async function getUserById(userId) {
    const result = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    return result.rows[0] ?? null;
}

function isAdminRole(user) {
    return hasPermission(user?.role, PERMISSIONS.ACCESS_ADMIN);
}

async function resolveStoreHubRelationship(userId, expectedClaims = null) {
    let relationships;
    try {
        relationships = await businessRepository.findActiveStoreHubRelationshipsForUser(userId);
    } catch (err) {
        if (['42P01', '42703'].includes(err?.code)) {
            const unavailable = new Error('Store Hub account relationships are not available yet.');
            unavailable.status = 503;
            throw unavailable;
        }
        throw err;
    }
    if (!relationships.length) {
        const missing = new Error('No active Store Hub business relationship is assigned to this account.');
        missing.status = 403;
        throw missing;
    }
    if (relationships.length !== 1) {
        const conflict = new Error('This account has conflicting Store Hub relationships and requires account resolution.');
        conflict.status = 409;
        throw conflict;
    }

    const relationship = relationships[0];
    const relationshipType = String(relationship.relationship_type ?? '').toUpperCase();
    const interfaces = { MANAGER: 'manager', SELLER: 'seller', DELIVERY_WORKER: 'delivery' };
    const portal = interfaces[relationshipType];
    if (!portal) {
        const invalid = new Error('The assigned Store Hub relationship is invalid.');
        invalid.status = 403;
        throw invalid;
    }
    if (expectedClaims?.storeHub === true
        && (String(expectedClaims.storeHubRelationshipId ?? '') !== String(relationship.relationship_id)
            || String(expectedClaims.storeHubBusinessId ?? '') !== String(relationship.business_id)
            || String(expectedClaims.storeHubRelationshipType ?? '').toUpperCase() !== relationshipType)) {
        const stale = new Error('Your Store Hub access changed. Sign in again to continue.');
        stale.status = 403;
        throw stale;
    }

    const verificationStatus = String(relationship.business_verification_status ?? 'UNVERIFIED').toUpperCase();
    let accessMode = 'BLOCKED';
    if (relationship.business_status === 'ACTIVE' && verificationStatus === 'VERIFIED') {
        accessMode = 'OPERATIONAL';
    } else if (relationship.business_status === 'ACTIVE' && relationshipType === 'MANAGER'
        && ['PENDING', 'UNVERIFIED'].includes(verificationStatus)) {
        accessMode = 'SETUP_ONLY';
    } else if (relationship.business_status === 'ACTIVE'
        && ['PENDING', 'UNVERIFIED'].includes(verificationStatus)) {
        accessMode = 'BUSINESS_REVIEW_REQUIRED';
    }

    return {
        relationshipId: relationship.relationship_id,
        businessId: relationship.business_id,
        businessName: relationship.business_display_name,
        relationshipType,
        interface: portal,
        businessStatus: relationship.business_status,
        businessVerificationStatus: verificationStatus,
        accessMode,
        sellerAccountId: relationship.seller_account_id,
    };
}

const requireStoreHubRole = createRequireStoreHubRole({ resolveStoreHubRelationship, getUserById, formatError });
const requireBuyerAccount = createRequireBuyerAccount({
    businessRepository,
    requireBuyerAccountBase,
    formatError,
});
const requireSellerType = createRequireSellerType({
    isAdminRole,
    getUserById,
    hasPermission,
    sellerPermission: PERMISSIONS.ACCESS_SELLER,
    businessRepository,
    requireStoreHubRole,
    formatError,
});

function requireStoreHubManagerSetup(req, res, next) {
    (async () => {
        if (!req.authTokenPayload?.storeHub) return res.status(403).json({ message: 'A Store Hub account is required.' });
        const context = await resolveStoreHubRelationship(req.user.id, req.authTokenPayload);
        if (context.relationshipType !== 'MANAGER') return res.status(403).json({ message: 'Only this business Manager can manage its registration.' });
        if (!['SETUP_ONLY','OPERATIONAL'].includes(context.accessMode)) return res.status(403).json({ message: 'This business cannot update its verification registration in the current state.' });
        const currentUser = await getUserById(req.user.id);
        if (!currentUser || currentUser.deleted_at) return res.status(403).json({ message: 'This account is not active.' });
        req.currentUser = currentUser;
        req.storeHubContext = context;
        req.currentBusiness = { business_id:context.businessId,business_display_name:context.businessName,business_status:context.businessStatus,stored_business_verification_status:context.businessVerificationStatus,membership_role:context.relationshipType,seller_account_id:context.sellerAccountId };
        return next();
    })().catch((err) => {
        if (err?.status) return res.status(err.status).json({ message:err.message });
        console.error('[RequireStoreHubManagerSetup]', formatError(err));
        return res.status(500).json({ message:'Failed to validate Store Hub Manager access.' });
    });
}

const requireLegacySellerOnly = createRequireLegacySellerOnly({ businessRepository, formatError });

async function requireSellerAccount(req, res, next) {
    try {
        if (req.authTokenPayload?.storeHub === true
            || await businessRepository.hasStoreHubRelationshipForUser(req.user.id)) {
            return res.status(403).json({ message: 'Store Hub accounts do not use legacy Seller onboarding.' });
        }
    } catch (err) {
        if (!['42P01', '42703'].includes(err?.code)) {
            console.error('[RequireSellerAccount]', formatError(err));
            return res.status(500).json({ message: 'Failed to validate account access.' });
        }
    }
    return requireSellerAccountBase(req, res, next);
}

// Some legacy shared endpoints serve both buyers and sellers. Resolve the
// preserved seller resource owner only when the authenticated account is a
// seller, while keeping the buyer path and Admin behavior unchanged.
function requireSellerContextIfSeller(req, res, next) {
    if (String(req.user?.role ?? '').toLowerCase() !== 'seller') return next();
    return requireSellerType('business')(req, res, next);
}

function requireSellerMembershipRole(...allowedRoles) {
    const allowed = new Set(allowedRoles.map((role) => String(role).toUpperCase()));
    return (req, res, next) => {
        if (isAdminRole(req.user)) return next();
        const role = String(req.currentBusiness?.membership_role ?? '').toUpperCase();
        if (!allowed.has(role)) {
            return res.status(403).json({ message: 'Your business membership does not allow this action.' });
        }
        return next();
    };
}

async function requireQualifiedSeller(req, res, next) {
    if (isAdminRole(req.user)) return next();
    if (req.storeHubContext) {
        if (req.storeHubContext.relationshipType !== 'SELLER'
            || req.storeHubContext.accessMode !== 'OPERATIONAL') {
            return res.status(403).json({ message: 'Verified Seller access is required for this operation.' });
        }
        return next();
    }
    try {
        const ownerId = req.currentBusiness?.seller_account_id ?? req.currentUser?.id ?? req.user?.id;
        const owner = ownerId === req.currentUser?.id ? req.currentUser : await getUserById(ownerId);
        const qualification = evaluateSellerQualification(owner);
        const canSell = Boolean(owner?.seller_can_sell)
            && owner?.verification_status === 'VERIFIED'
            && !owner?.deleted_at;
        const applicationResult = await db.query(
            `SELECT seller_activated, overall_status
               FROM seller_onboarding_applications
              WHERE seller_id = $1
              LIMIT 1`,
            [ownerId]
        );
        const application = applicationResult.rows[0] ?? null;
        const fiveStepQualified = application?.seller_activated === true
            && application.overall_status === 'SELLER_ACTIVATED';
        const legacyQualified = !application && qualification.canSell;
        if (canSell && (fiveStepQualified || legacyQualified)) return next();
        return res.status(403).json({
            message: 'Complete seller onboarding and verification before listing products.',
            onboarding: { ...qualification, canSell: false },
        });
    } catch (err) {
        console.error('[RequireQualifiedSeller]', formatError(err));
        return res.status(500).json({ message: 'Failed to validate seller qualification' });
    }
}

const ORDER_PAYMENT_METHODS = new Set(['CARD', 'GCASH', 'MAYA', 'BANK_ACCOUNT', 'E_WALLET', 'COD']);

function normalizeOrderPaymentMethod(value) {
    const normalized = String(value ?? 'CARD').trim().toUpperCase();
    return ORDER_PAYMENT_METHODS.has(normalized) ? normalized : '';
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
        'You can start Seller Portal registration here: /seller/register. Complete business verification so customers can trust your listings.',
    ],
    [
        ['seller dashboard', 'manage listings', 'seller products', 'seller orders'],
        'Sellers can manage their store here: /seller/dashboard. Listings are at /seller/listings, products at /seller/products, and seller orders at /seller/orders.',
    ],
    [
        ['forgot password', 'reset password', 'password reset'],
        'You can reset your password here: /forgot-password. Seller Portal users can reset here: /seller/forgot-password.',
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

// File storage remains an infrastructure adapter for the modular services.
async function uploadFile(buffer, mimetype, key) {
    if (!AWS) {
        const uploadDir = path.join(__dirname, 'public_uploads');
        fs.mkdirSync(uploadDir, { recursive: true });
        const ext = mimetype.split('/')[1] || 'bin';
        const filename = `${key.replace(/\//g, '_')}.${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), buffer);
        return `/public_uploads/${filename}`;
    }

    const s3 = new AWS.S3();
    const result = await s3.upload({ Bucket: process.env.AWS_S3_BUCKET, Key: key, Body: buffer, ContentType: mimetype }).promise();
    return result.Location;
}

const privateEvidenceStorage = createPrivateEvidenceStorage({
    mode: SENSITIVE_EVIDENCE_STORAGE_MODE,
    bucket: SENSITIVE_EVIDENCE_S3_BUCKET,
    createClient: () => (AWS ? new AWS.S3() : null),
});

async function uploadSensitiveFile(buffer, mimetype, key) {
    return privateEvidenceStorage.upload({ buffer, mimetype, key });
}

async function downloadSensitiveFile(key) {
    return privateEvidenceStorage.download(key);
}

async function deleteSensitiveFile(key) {
    return privateEvidenceStorage.delete(key);
}

function isPublicMediaFile(filePath) {
    const filename = path.basename(decodeURIComponent(String(filePath ?? '')));
    return /^(?:products|avatars)_[^/]+$/i.test(filename);
}

const USER_PUBLIC_SELECT = `
  id,
  name,
  first_name,
  middle_name,
  last_name,
  email,
  phone,
  role,
  account_status,
  account_status_reason,
  account_status_changed_at,
  admin_role,
  admin_employee_id,
  store_hub_employee_id,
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
  verification_status,
  email_verification_status,
  email_verified_at::text AS email_verified_at,
  phone_verification_status,
  phone_verified_at::text AS phone_verified_at,
  avatar_url,
  birthdate::text AS birthdate,
  age,
  sex,
  marital_status,
  lives_in,
  preferred_currency,
  deletion_requested_at::text AS deletion_requested_at,
  deletion_scheduled_for::text AS deletion_scheduled_for,
  deleted_at::text AS deleted_at,
  created_at
`;

// Reverse geocoding is intentionally proxied through the backend. Calling the
// provider directly from the browser is blocked by the production CSP and can
// also fail when the provider's CORS policy changes.
async function fetchReverseGeocode(url, headers) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REVERSE_GEOCODE_TIMEOUT_MS);

    try {
        return await fetch(url, {
            method: 'GET',
            headers,
            signal: controller.signal,
        });
    } finally {
        clearTimeout(timeout);
    }
}

app.get('/api/location/reverse-geocode', async (req, res) => {
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return res.status(400).json({ message: 'Valid latitude and longitude are required.' });
    }

    try {
        const providerUrl = new URL(REVERSE_GEOCODE_PROVIDER_URL);
        providerUrl.searchParams.set('latitude', String(latitude));
        providerUrl.searchParams.set('longitude', String(longitude));
        providerUrl.searchParams.set('localityLanguage', 'en');

        let response;
        try {
            response = await fetchReverseGeocode(providerUrl, { Accept: 'application/json' });
        } catch (err) {
            console.warn('[ReverseGeocode] primary provider failed:', err?.message ?? 'request failed');
        }

        if (!response?.ok) {
            const fallbackUrl = new URL(REVERSE_GEOCODE_FALLBACK_URL);
            fallbackUrl.searchParams.set('lat', String(latitude));
            fallbackUrl.searchParams.set('lon', String(longitude));
            fallbackUrl.searchParams.set('format', 'jsonv2');
            response = await fetchReverseGeocode(fallbackUrl, {
                Accept: 'application/json',
                'User-Agent': 'TrustNest/1.0 (location lookup)',
            });
        }

        if (!response.ok) {
            throw new Error(`Reverse geocoding providers returned ${response.status}`);
        }

        const payload = await response.json();
        const address = payload.address ?? {};
        return res.json({
            ...payload,
            city: payload.city || address.city || address.town || address.village || address.municipality || '',
            principalSubdivision: payload.principalSubdivision || address.state || address.region || '',
            countryName: payload.countryName || address.country || '',
            postcode: payload.postcode || address.postcode || '',
            locality: payload.locality || address.suburb || address.neighbourhood || '',
            addressLine1: payload.addressLine1 || [address.house_number, address.road].filter(Boolean).join(' '),
        });
    } catch (err) {
        console.warn('[ReverseGeocode]', err?.name === 'AbortError' ? 'provider timeout' : (err?.message ?? 'provider request failed'));
        return res.status(502).json({ message: 'Location details are temporarily unavailable. Please enter the address manually.' });
    }
});

// The curated e-commerce HTTP surface is composed from the extracted route,
// controller, service, and repository modules.
const modularRuntime = registerModularRoutes(app, {
    db,
    businessRepository,
    io,
    createNotification,
    redis,
    revokeToken,
    qrSigningSecret: QR_SIGNING_SECRET,
    qrTtlSeconds: QR_TOKEN_TTL_SECONDS,
    stripe,
    xendit: process.env.XENDIT_SECRET_KEY ? { secretKey: process.env.XENDIT_SECRET_KEY } : null,
    uuid,
    createRateLimiter,
    createRateLimitKey,
    securityLogger,
    auth,
    requireRoles,
    requireBuyerAccount,
    requireSellerAccount,
    requireSellerType,
    requireStoreHubRole,
    requireStoreHubManagerSetup,
    requireLegacySellerOnly,
    requireSellerContextIfSeller,
    requireSellerMembershipRole,
    requireQualifiedSeller,
    requireAdminRoles,
    requireAdmin,
    requireActiveAssignment,
    requireModuleAccess,
    requirePermissionCheck,
    getActiveAdminAssignment,
    bcrypt,
    crypto,
    signToken,
    normalizeEmail,
    hashResetToken,
    resetTokenKey,
    resetUserKey,
    resetUsedKey,
    sanitizeText,
    USER_PUBLIC_SELECT,
    formatError,
    mapDbError,
    isDateDue,
    finalizeAccountDeletion,
    accountDeletionInfo: utils.accountDeletionInfo,
    getDeletionScheduleDate: utils.getDeletionScheduleDate,
    uploadFile,
    uploadSensitiveFile,
    downloadSensitiveFile,
    deleteSensitiveFile,
    privateEvidenceStorage,
    deliveryEvidenceUpload,
    sellerOnboardingDocumentUpload,
    storeHubOwnerApplicationUpload,
    sensitiveDataKey: process.env.SENSITIVE_DATA_ENCRYPTION_KEY ?? JWT_SECRET,
    upload,
    productImageUpload,
    profileAvatarUpload,
    messageAttachmentUpload,
    disputeEvidenceUpload,
    SALT_ROUNDS,
    CLIENT_ORIGIN,
    SELLER_CLIENT_ORIGIN,
    CLIENT_URL: CLIENT_ORIGIN,
    SELLER_CLIENT_URL: SELLER_CLIENT_ORIGIN,
    SERVER_URL,
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    ADMIN_BOOTSTRAP_KEY,
    ADMIN_COMPANY_EMAIL_DOMAIN,
    ADMIN_DEPARTMENT_VALUES,
    ACCOUNT_DELETION_GRACE_DAYS,
    PASSWORD_RESET_TTL_SECONDS,
    PASSWORD_RESET_USED_TTL_SECONDS,
    EMAIL_VERIFICATION_TTL_SECONDS,
    PASSWORD_RESET_EMAIL_PROVIDER,
    PASSWORD_RESET_EMAIL_FROM,
    PASSWORD_RESET_EMAIL_FROM_NAME,
    SENDGRID_API_KEY,
    TWILIO_SENDGRID_API_KEY,
    RESEND_API_KEY,
    ALPHA_EMAIL_MODE,
    ALPHA_EMAIL_ALLOWLIST,
    PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
    maxProductImages: MAX_PRODUCT_IMAGES,
    productArchiveGraceDays: PRODUCT_ARCHIVE_GRACE_DAYS,
    autoReleaseHours: ESCROW_AUTO_RELEASE_HOURS,
    largeTransactionThreshold: ESCROW_LARGE_TRANSACTION_THRESHOLD,
    adminInviteTtlHours: ADMIN_INVITE_TTL_HOURS,
    itMasterPassword: IT_MASTER_PASSWORD,
    adminCompanyEmailDomain: ADMIN_COMPANY_EMAIL_DOMAIN,
    normalizeAdminRole,
    normalizeAdminDepartment,
    ensureAdminRole,
    evaluateSellerQualification,
    isAllowedAdminCompanyEmail,
    hashInviteCode,
    normalizeCurrencyCode,
    normalizeProductTextList,
    normalizeImageUrls,
    normalizeSellerProduct: (row) => normalizeSellerProduct(row, { normalizeCurrencyCode, normalizeProductTextList }),
    normalizeAccountType,
    normalizeOrderPaymentMethod,
    normalizeMoney,
    toMoney,
    toInteger,
    toBoolean,
    toDiscountPercent,
    getBaseExchangeRates,
    convertAmountToBase,
    appendOrderTrackingEvent,
    buildSyntheticTrackingPoint,
    mapProductPhotoUploadError: mapMulterError,
    createNotification,
    updateTrustScoreOnEvent,
    resolveSenderRole,
    dbOk,
    getChatbotAutoReply,
    isGoogleOAuthConfigured: () => Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
});

// Static assets and SPA fallback must be registered after every API route.
// Only product photos and profile avatars are public media. Sensitive upload
// prefixes from current and legacy local fallbacks are never served here.
app.use('/public_uploads', (req, res, next) => {
    if (!isPublicMediaFile(req.path)) return res.status(404).send('Not found');
    return express.static(path.join(__dirname, 'public_uploads'))(req, res, next);
});

if (SERVE_STATIC_BUILD) {
    const distDir = path.join(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
        app.use(express.static(distDir));
        app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)|\/public_uploads(?:\/|$)).*/, (_, res) => res.sendFile(indexPath));
    } else {
        console.warn('[Web] SERVE_STATIC_BUILD is enabled but dist/index.html was not found');
    }
}

app.use((err, req, res, next) => {
    if (!err) return next();

    if (err.type === 'entity.too.large') {
        securityLogger.warn('request_payload_too_large', req, { limit: err.limit, length: err.length });
        return res.status(413).json({ message: 'Request payload is too large.' });
    }

    if (err instanceof SyntaxError && 'body' in err) {
        securityLogger.warn('request_malformed_json', req, { message: err.message });
        return res.status(400).json({ message: 'Malformed JSON payload.' });
    }

    securityLogger.error('request_unhandled_error', req, { message: err.message, code: err.code });
    return res.status(500).json({ message: 'Server error' });
});

// ============================================================
const { initSockets } = require('./backend/sockets/index.cjs');
initSockets(io, { isTokenRevoked, businessRepository });

// ── Start ─────────────────────────────────────────────────
// S6-03 R1 (release boundary): startup database work now runs to completion BEFORE
// the listener opens. In production the boot is verify-only and fails closed; the
// apply chain is preserved for development and disposable test databases.
async function runStartupDatabaseApplyChain() {
    await ensureUserProfileColumns();
    await ensureProductColumns();
    await ensureMessageColumns();
    await ensureOrderTrackingLocationTable();
    await ensureOrderCheckoutKeyColumn();
    await ensureP15AuthorizationSchema();
    await ensureFeedbackTable();
    await ensureTrustSystemTables();
    await ensureAdminSystemTables();
    await ensureAdminEnrollmentAuthorization();
    await ensureCollaborationTables();
    await ensureEscrowFinancialTables();
    await ensureGoogleOAuthColumns();
    await ensureSellerBusinessTables();
    await ensureStoreHubBusinessDataStage4();
    await ensureStoreHubProductCatalogStage4();
    await ensureStoreHubCatalogAuthoritativeProductData();
    await ensureDeliveryFoundationTables();
    await ensureDeliveryDeclineContactStage5();
    await ensureSellerOnboardingTables();
    await ensureTrustedDevicesTable();
}

async function startBackgroundJobsAndLogReadiness(startupDbMode) {
    const releaseEscrowFundsJob = createReleaseEscrowJob({
                db,
                io,
                appendOrderTrackingEvent,
                formatError,
                ESCROW_AUTO_RELEASE_HOURS,
            });
            backgroundJobs = createJobRegistry({
                accountDeletionJob: processDueAccountDeletions,
                archiveCleanupJob: processExpiredArchivedProducts,
                escrowReleaseJob: releaseEscrowFundsJob,
                intervals: {
                    accountDeletion: ACCOUNT_DELETION_CHECK_INTERVAL_MS,
                    archiveCleanup: PRODUCT_ARCHIVE_CHECK_INTERVAL_MS,
                    escrowRelease: ESCROW_RELEASE_JOB_INTERVAL_MS,
                },
            });
            await backgroundJobs.runStartup();
            console.log('   Database: connected');
            if (startupDbMode === 'apply') {
                console.log('   Startup schema setup chain: completed');
            } else {
                console.log('   Declared release schema checks: passed (not a full schema equivalence claim)');
            }
            backgroundJobs.start();
}

async function initializeDatabase(startupDbMode) {
    return prepareDatabaseForStartup({
        mode: startupDbMode,
        db,
        verifySchema: (pool) => verifyReleaseRequirements(pool, {
            includeCoverage: true,
            verificationProfile: 'startup',
        }),
        applySchema: runStartupDatabaseApplyChain,
        afterVerification: () => console.log('   Startup requirements verification: passed'),
        afterStartup: async () => {
            try {
                await modularRuntime.storeHubReadiness.refresh();
            } catch {
                // Store Hub groups stay UNKNOWN and their routes fail closed;
                // a group-level readiness failure must not take down liveness.
            }
            await startBackgroundJobsAndLogReadiness(startupDbMode);
        },
    });
}

let startupDbMode = 'apply';
try {
    startupDbMode = resolveStartupDbMode();
} catch (err) {
    console.error(`[ReleaseBoundary] Invalid startup configuration: ${err?.message ?? err}`);
    process.exit(1);
}

async function startServer() {
    try {
        await listenAfterDatabaseInitialization({
            mode: startupDbMode,
            initialize: () => initializeDatabase(startupDbMode),
            listen: () => server.listen(PORT, () => {
                console.log(`\nTrustNest API running on http://localhost:${PORT}`);
                console.log(`   Socket.IO ready`);
                console.log(`   Environment: ${process.env.NODE_ENV ?? 'development'}`);
                console.log(`   Database startup mode: ${startupDbMode}`);

                // Validate OAuth CORS configuration on startup
                if (!validateOAuthCorsConfiguration()) {
                    console.error('   ⚠ OAuth CORS configuration validation failed');
                }
            }),
            onApplyFailure: (err) => {
                const mapped = mapDbError(err, 'Database connection failed');
                console.error(`   Database: ${mapped.message}`);
                console.error('   Hint: update DATABASE_URL (or PG*/DB_* vars) in .env and restart server.\n');
            },
        });
    } catch (err) {
        console.error(`[ReleaseBoundary] Startup verification error (fail-closed): ${err?.message ?? err}`);
        for (const failure of err?.failures ?? []) console.error(`   - ${failure}`);
        process.exit(1);
    }
}

void startServer();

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

async function shutdown(signal) {
    if (shutdownStarted) return;
    shutdownStarted = true;
    console.log(`[Server] ${signal} received; stopping jobs and closing connections.`);
    backgroundJobs?.stop();

    io.close();
    server.close(async () => {
        try {
            if (typeof redis?.quit === 'function') await redis.quit();
            await db.end();
            process.exit(0);
        } catch (err) {
            console.error('[Server] Graceful shutdown failed:', formatError(err));
            process.exit(1);
        }
    });

    setTimeout(() => process.exit(1), 10_000).unref();
}

process.once('SIGINT', () => { void shutdown('SIGINT'); });
process.once('SIGTERM', () => { void shutdown('SIGTERM'); });

module.exports = app;
