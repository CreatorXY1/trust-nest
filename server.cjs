// ============================================================
//  server.cjs — TrustNest Backend
//  Node.js + Express 5 + Socket.IO 4 + PostgreSQL + Redis
//  + Stripe Escrow + AWS S3 + QR Code + File Uploads
// ============================================================
'use strict';

require('dotenv').config();

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Pool } = require('pg');
const { v4: uuid } = require('uuid');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');

const { createOptionalIntegrations } = require('./backend/src/config/integrations.cjs');
const { stripe, AWS, redis } = createOptionalIntegrations();
const { registerSystemRoutes } = require('./backend/src/routes/system.routes.cjs');
const { registerProductRoutes } = require('./backend/src/routes/product.routes.cjs');
const {
    registerBuyerOrderRoutes,
    registerBuyerFeedbackRoutes,
    registerBuyerAddressPaymentRoutes,
    registerBuyerEvidenceQrRoutes,
    registerBuyerReviewRoutes,
} = require('./backend/src/routes/buyer.routes.cjs');
const { registerNotificationRoutes } = require('./backend/src/routes/notification.routes.cjs');
const {
    registerAdminOrderRoutes,
    registerAdminLogisticsRoutes,
    registerSellerOrderRoutes,
} = require('./backend/src/routes/order.routes.cjs');
const {
    registerSellerCoreRoutes,
    registerSellerEngagementRoutes,
} = require('./backend/src/routes/seller.routes.cjs');
const {
    registerSellerEscrowRoutes,
    registerAdminEscrowRoutes,
} = require('./backend/src/routes/escrow.routes.cjs');
const { registerWalletRoutes } = require('./backend/src/routes/wallet.routes.cjs');
const { registerAdminDisputeRoutes, registerUserDisputeRoutes } = require('./backend/src/routes/dispute.routes.cjs');
const { registerAnalyticsAdminRoutes, registerAnalyticsRiskRoutes } = require('./backend/src/routes/analytics.routes.cjs');
const { normalizeMoney } = require('./backend/src/utils/escrowHelpers.cjs');
const { createOrderTrackingHelpers } = require('./backend/src/utils/orderTracking.cjs');
const sellerHelpers = require('./backend/src/utils/sellerHelpers.cjs');

const {
    MAX_PRODUCT_IMAGES,
    PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES,
    MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES,
    PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
    TRADING_PHOTO_MIME_TYPES,
    TRADING_VIDEO_MIME_TYPES,
    TRADING_PHOTO_MAX_BYTES,
    TRADING_VIDEO_MAX_BYTES,
    upload,
    productImageUpload,
    messageAttachmentUpload,
    profileAvatarUpload,
    disputeEvidenceUpload,
    tradingMediaUpload,
} = require('./backend/src/middleware/uploads.cjs');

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
// Optional: allow explicitly configuring the exact redirect URI that was registered
// in Google Cloud Console. If not set, fall back to the conventional path on
// `SERVER_URL` so existing setups continue to work.
const GOOGLE_REDIRECT_URI = (process.env.GOOGLE_REDIRECT_URI ?? `${SERVER_URL}/api/auth/google/callback`).replace(/\/+$/, '');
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

// ── Database (centralized) ───────────────────────────────
const { db } = require('./backend/db.cjs');

// Utilities and middleware extracted to backend modules
const utils = require('./backend/utils.cjs');
const { auth, requireRoles, requireBuyerAccount, requireSellerAccount, requireAdminRoles, signToken, hasPermission, PERMISSIONS } = require('./backend/middleware/auth.cjs');
const { createApplication } = require('./backend/src/app.cjs');

// ── Enhanced CORS Configuration for OAuth Security ──────
const { app, server, io, allowedOrigins } = createApplication({
    clientOrigin: CLIENT_ORIGIN,
    serverUrl: SERVER_URL,
});

// ── Escrow Subsystem Initialization & Bound Operations ────
const { EscrowRepository } = require('./backend/src/repositories/EscrowRepository.cjs');
const { EscrowService } = require('./backend/src/services/EscrowService.cjs');

const escrowRepository = new EscrowRepository({ db });
const escrowService = new EscrowService({
    escrowRepository,
    uuid,
    autoReleaseHours: ESCROW_AUTO_RELEASE_HOURS,
    largeTransactionThreshold: ESCROW_LARGE_TRANSACTION_THRESHOLD,
});

const recordPaymentHeld = escrowService.recordPaymentHeld.bind(escrowService);
const releaseOrderEscrow = escrowService.releaseOrderEscrow.bind(escrowService);
const freezeOrderEscrow = escrowService.freezeOrderEscrow.bind(escrowService);
const refundOrderPayments = escrowService.refundOrderPayments.bind(escrowService);
const refundEscrowPayment = escrowService.refundEscrowPayment.bind(escrowService);

// ── App & Server ──────────────────────────────────────────

// ── Enhanced Middleware ───────────────────────────────────
// auth, RBAC and helpers are provided by backend modules (see backend/middleware and backend/utils)
// `auth`, `requireRoles`, etc. are attached from backend/middleware/auth

// ── Helpers ───────────────────────────────────────────────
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
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
    // Partial unique index to prevent duplicate COMPLETED releases for same order/seller
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_settlement_releases_unique_completed ON settlement_releases (order_id, seller_id) WHERE status = 'COMPLETED'`);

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
    try {
        await db.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_escrow_refunds_order_seller ON escrow_refunds (order_id, seller_id)`);
    } catch (err) {
        console.warn('[DB] CREATE INDEX CONCURRENTLY failed for idx_escrow_refunds_order_seller:', err?.message || err);
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_refunds_order_seller ON escrow_refunds (order_id, seller_id)`); } catch (e) { console.error('[DB] Index creation failed:', e?.message || e); }
    }
    try {
        await db.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_escrow_refunds_created ON escrow_refunds (created_at DESC)`);
    } catch (err) {
        console.warn('[DB] CREATE INDEX CONCURRENTLY failed for idx_escrow_refunds_created:', err?.message || err);
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_refunds_created ON escrow_refunds (created_at DESC)`); } catch (e) { console.error('[DB] Index creation failed:', e?.message || e); }
    }
    // Partial unique indexes to prevent duplicate full or duplicate partial refunds
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_full ON escrow_refunds (order_id, seller_id) WHERE refund_type = 'FULL'`);
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_refunds_unique_partial ON escrow_refunds (order_id, seller_id, amount) WHERE refund_type = 'PARTIAL'`);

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
    try {
        await db.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_escrow_freezes_order_seller ON escrow_freezes (order_id, seller_id)`);
    } catch (err) {
        console.warn('[DB] CREATE INDEX CONCURRENTLY failed for idx_escrow_freezes_order_seller:', err?.message || err);
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_freezes_order_seller ON escrow_freezes (order_id, seller_id)`); } catch (e) { console.error('[DB] Index creation failed:', e?.message || e); }
    }
    try {
        await db.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_escrow_freezes_status ON escrow_freezes (status)`);
    } catch (err) {
        console.warn('[DB] CREATE INDEX CONCURRENTLY failed for idx_escrow_freezes_status:', err?.message || err);
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_escrow_freezes_status ON escrow_freezes (status)`); } catch (e) { console.error('[DB] Index creation failed:', e?.message || e); }
    }
    // Partial unique index to prevent duplicate frozen records for same order/seller
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_escrow_freezes_unique_frozen ON escrow_freezes (order_id, seller_id) WHERE status = 'FROZEN'`);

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

const SELLER_VERIFICATION_STATUSES = new Set(['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED']);

function normalizeVerificationStatus(value, fallback = 'PENDING') {
    const status = String(value ?? fallback).trim().toUpperCase();
    return SELLER_VERIFICATION_STATUSES.has(status) ? status : fallback;
}

function getTrustCategory(score) {
    if (score >= 95) return 'EXCELLENT';
    if (score >= 80) return 'GOOD';
    if (score >= 60) return 'MODERATE';
    if (score >= 40) return 'RISKY';
    return 'HIGH_RISK';
}

function getTrustCategoryLabel(category) {
    return String(category ?? 'MODERATE')
        .toLowerCase()
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function getTrustBadges({ verificationStatus, trustCategory }) {
    const badges = [];
    if (verificationStatus === 'VERIFIED') badges.push('Verified Seller');
    if (trustCategory === 'EXCELLENT') badges.push('Excellent Trust');
    if (trustCategory === 'GOOD') badges.push('Good Trust');
    if (trustCategory === 'MODERATE') badges.push('Moderate Trust');
    if (trustCategory === 'RISKY') badges.push('Risky Seller');
    if (trustCategory === 'HIGH_RISK') badges.push('High Risk Seller');
    return badges;
}

async function writeAuditTrail(client, { userId, action, metadata = {}, req = null }) {
    try {
        await client.query(
            `INSERT INTO audit_trail (id, user_id, action, ip_address, user_agent, metadata)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
            [
                uuid(),
                userId || null,
                action,
                req?.ip || null,
                req?.get?.('user-agent') || null,
                JSON.stringify(metadata),
            ]
        );
    } catch (err) {
        console.error('[AuditTrail] Failed to write audit event:', formatError(err));
    }
}

async function ensureTrustSystemTables() {
    // 1. Alter Users Table
    await db.query(`
        ALTER TABLE users
            ADD COLUMN IF NOT EXISTS trust_score INTEGER DEFAULT 50 CHECK (trust_score BETWEEN 0 AND 100),
            ADD COLUMN IF NOT EXISTS trust_category TEXT DEFAULT 'MODERATE' CHECK (trust_category IN ('EXCELLENT','GOOD','MODERATE','RISKY','HIGH_RISK')),
            ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'PENDING',
            ADD COLUMN IF NOT EXISTS response_time_avg INTEGER,
            ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ
    `).catch(() => { });
    await db.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_verification_status_check`);
    await db.query(`UPDATE users SET verification_status = 'PENDING' WHERE verification_status IS NULL OR verification_status = 'UNVERIFIED'`);
    await db.query(`
        ALTER TABLE users
        ADD CONSTRAINT users_verification_status_check
        CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED','SUSPENDED'))
    `);

    // 2. Seller Verifications Table
    await db.query(`
        CREATE TABLE IF NOT EXISTS seller_verifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','VERIFIED','REJECTED','SUSPENDED')),
            submission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            review_date TIMESTAMPTZ,
            reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
            rejection_reason TEXT,
            suspension_reason TEXT,
            reinstatement_reason TEXT,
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
    await db.query(`ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS suspension_reason TEXT`);
    await db.query(`ALTER TABLE seller_verifications ADD COLUMN IF NOT EXISTS reinstatement_reason TEXT`);
    await db.query(`ALTER TABLE seller_verifications DROP CONSTRAINT IF EXISTS seller_verifications_status_check`);
    await db.query(`UPDATE seller_verifications SET status = 'PENDING' WHERE status IS NULL OR status = 'UNVERIFIED'`);
    await db.query(`
        ALTER TABLE seller_verifications
        ADD CONSTRAINT seller_verifications_status_check
        CHECK (status IN ('PENDING','VERIFIED','REJECTED','SUSPENDED'))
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
                                   'REQUEST_INFO','RESUBMITTED','EXPIRED','UNSUSPENDED','REINSTATED')),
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
    return getTrustCategory(score);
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
            `SELECT DISTINCT o.id, o.status, o.estimated_delivery_date, o.updated_at
             FROM orders o
             JOIN order_items oi ON o.id = oi.order_id
             WHERE oi.seller_id = $1`,
            [sellerId]
        );
        const orders = ordersRes.rows;

        // Count unique orders
        const uniqueOrderIds = new Set(orders.map(o => o.id));
        const total_orders = uniqueOrderIds.size;

        const disputesRes = await db.query(
            `SELECT
                COUNT(DISTINCT d.id) FILTER (WHERE d.status IN ('RESOLVED','CLOSED'))::int AS resolved_count,
                COUNT(DISTINCT d.id) FILTER (WHERE d.status NOT IN ('RESOLVED','CLOSED'))::int AS unresolved_count
             FROM disputes d
             WHERE d.seller_id = $1`,
            [sellerId]
        );
        const resolvedDisputes = parseInt(disputesRes.rows[0]?.resolved_count ?? 0, 10);
        const unresolvedDisputes = parseInt(disputesRes.rows[0]?.unresolved_count ?? 0, 10);

        // Analyze order states
        let completed = 0;
        let cancelled = 0;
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
            }
        });

        // 3. Compute factor scores
        // Verification Status (20%)
        let verification_score = 0;
        const vStatus = normalizeVerificationStatus(user.verification_status);
        if (vStatus === 'VERIFIED') verification_score = 100;
        else if (vStatus === 'PENDING') verification_score = 55;
        else if (vStatus === 'REJECTED') verification_score = 0;
        else if (vStatus === 'SUSPENDED') verification_score = 0;

        // Account Age (10%)
        const ageInMs = Date.now() - new Date(user.created_at).getTime();
        const ageInDays = ageInMs / (1000 * 60 * 60 * 24);
        let account_age_score = 20;
        if (ageInDays >= 365) account_age_score = 100;
        else if (ageInDays >= 180) account_age_score = 85;
        else if (ageInDays >= 90) account_age_score = 70;
        else if (ageInDays >= 30) account_age_score = 50;

        // Delivery Success (25%)
        let delivery_success_score = 70;
        if (total_orders > 0) {
            const completionRate = completed / total_orders;
            const onTimeRate = completed > 0 ? on_time_deliveries / completed : 0;
            delivery_success_score = Math.round((completionRate * 70) + (onTimeRate * 30));
        }
        const order_completion_score = delivery_success_score;

        // Customer Ratings (25%)
        const ratingAvg = parseFloat(user.avg_rating ?? 0);
        let customer_rating_score = 70;
        if (ratingAvg > 0) {
            customer_rating_score = Math.round(ratingAvg * 20);
        }

        // Disputes (20%) - unresolved disputes carry a stronger penalty than resolved cases.
        let dispute_history_score = 100;
        if (total_orders > 0) {
            const penalty = ((unresolvedDisputes * 25) + (resolvedDisputes * 10)) / total_orders;
            dispute_history_score = Math.max(0, Math.round(100 - penalty));
        }

        const refund_frequency_score = 100;
        const response_time_score = 80;
        const cancellation_rate_score = total_orders > 0
            ? Math.max(0, Math.round(100 - (cancelled / total_orders * 150)))
            : 100;

        // 4. Calculate total score
        let total_score = Math.round(
            delivery_success_score * 0.25 +
            customer_rating_score * 0.25 +
            dispute_history_score * 0.20 +
            account_age_score * 0.10 +
            verification_score * 0.20
        );
        if (vStatus === 'SUSPENDED') total_score -= 25;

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
            TOP_SELLER: trust_score >= 95 && total_orders >= 50 && parseFloat(user.avg_rating ?? 0) >= 4.5,
            TRUSTED_SELLER: trust_score >= 80 && total_orders >= 20 && account_age_days >= 90,
            FAST_RESPONDER: (user.response_time_avg !== null && user.response_time_avg <= 60) && total_orders >= 10,
            HIGH_VOLUME: total_orders >= 100,
            RISING_STAR: trust_score >= 80 && account_age_days <= 90 && total_orders >= 10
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

const { appendOrderTrackingEvent, buildSyntheticTrackingPoint } = createOrderTrackingHelpers({
    uuid,
    triggerSellerTrustUpdateFromOrder,
});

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
  trust_score,
  trust_category,
  verification_status,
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

// normalizeAdminRole imported from backend/utils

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

// Escrow helper functions and business logic have been moved to backend/src/repositories/EscrowRepository.cjs, backend/src/services/EscrowService.cjs, and backend/src/utils/escrowHelpers.cjs

function canGenerateAdminInvites(userLike) {
    const adminRole = ensureAdminRole(userLike);
    const department = normalizeAdminDepartment(userLike?.admin_department, '');
    return department === 'TECHNOLOGY_AND_DEVELOPMENT' && adminRole === 'ACCESS_CONTROL_ADMIN';
}

// ensureAdminRole imported from backend/utils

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

registerSystemRoutes(app, {
    dbOk,
    formatError,
    getBaseExchangeRates,
    getChatbotAutoReply,
    isGoogleOAuthConfigured: () => Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    toBoolean,
});

// ── Google OAuth Helper Functions ────────────────────────
function buildGoogleAuthUrl(state) {
    const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        redirect_uri: GOOGLE_REDIRECT_URI,
        response_type: 'code',
        scope: 'openid email profile',
        state: state,
        access_type: 'online',
        prompt: 'select_account'
    });

    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    console.log(`[GoogleAuth] Using redirect URI: ${GOOGLE_REDIRECT_URI}`);
    return url;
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
                redirect_uri: GOOGLE_REDIRECT_URI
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

const orderRouteDeps = {
    db,
    auth,
    requireRoles,
    requireAdminRoles,
    requireSellerType,
    appendOrderTrackingEvent,
    releaseOrderEscrow,
    freezeOrderEscrow,
    refundOrderPayments,
    ensureAdminRole,
    formatError,
    io,
    uuid,
};

const analyticsDeps = {
    db,
    auth,
    requireRoles,
    requireAdminRoles,
    uuid,
    formatError,
    mapDbError,
    toInteger,
    toBoolean,
    sanitizeText,
    normalizeAdminRole,
    normalizeAdminDepartment,
    ensureAdminRole,
    evaluateSellerQualification,
    canGenerateAdminInvites,
    isAllowedAdminCompanyEmail,
    hashInviteCode,
    normalizeSellerProduct: (row) => sellerHelpers.normalizeSellerProduct(row, {
        normalizeCurrencyCode,
        normalizeProductTextList,
    }),
    normalizeEmail,
    adminInviteTtlHours: ADMIN_INVITE_TTL_HOURS,
    itMasterPassword: IT_MASTER_PASSWORD,
    adminCompanyEmailDomain: ADMIN_COMPANY_EMAIL_DOMAIN,
};

registerAnalyticsAdminRoutes(app, analyticsDeps);

registerAdminOrderRoutes(app, orderRouteDeps);

const escrowDeps = {
    db,
    auth,
    requireRoles,
    requireAdminRoles,
    requireSellerType,
    uuid,
    autoReleaseHours: ESCROW_AUTO_RELEASE_HOURS,
    largeTransactionThreshold: ESCROW_LARGE_TRANSACTION_THRESHOLD,
    formatError,
    toInteger,
};

registerAdminEscrowRoutes(app, escrowDeps);

registerAdminLogisticsRoutes(app, orderRouteDeps);

const adminDisputeDeps = {
    db,
    auth,
    requireRoles,
    requireAdminRoles,
    escrowService,
    appendOrderTrackingEvent,
    uploadFile,
    uuid,
    io,
    formatError,
    toInteger,
};
registerAdminDisputeRoutes(app, adminDisputeDeps);

registerProductRoutes(app, {
    db,
    normalizeCurrencyCode,
    normalizeProductTextList,
});

const normalizeSellerProduct = (row) => sellerHelpers.normalizeSellerProduct(row, {
    normalizeCurrencyCode,
    normalizeProductTextList,
});

// -- CART (server-side optional, client uses localStorage) -

const sellerRouteDeps = {
    db,
    auth,
    requireSellerType,
    requireQualifiedSeller,
    uuid,
    signToken,
    userPublicSelect: USER_PUBLIC_SELECT,
    evaluateSellerQualification,
    normalizeCurrencyCode,
    normalizeProductTextList,
    normalizeImageUrls,
    toInteger,
    toMoney,
    toBoolean,
    toDiscountPercent,
    sanitizeText,
    getBaseExchangeRates,
    convertAmountToBase,
    uploadFile,
    productImageUpload,
    maxProductImages: MAX_PRODUCT_IMAGES,
    productArchiveGraceDays: PRODUCT_ARCHIVE_GRACE_DAYS,
    formatError,
    mapDbError,
    mapProductPhotoUploadError: mapMulterError,
    resolveSenderRole,
    io,
    normalizeAccountType,
    updateTrustScoreOnEvent,
};

registerSellerCoreRoutes(app, sellerRouteDeps);

// Seller orders
registerSellerOrderRoutes(app, orderRouteDeps);

const walletDeps = {
    db,
    auth,
    requireSellerType,
    formatError,
};

registerWalletRoutes(app, walletDeps);

registerSellerEscrowRoutes(app, escrowDeps);

registerSellerEngagementRoutes(app, sellerRouteDeps);

const buyerRouteDeps = {
    db,
    auth,
    requireBuyerAccount,
    upload,
    uuid,
    stripe,
    redis,
    io,
    normalizeMoney,
    normalizeOrderPaymentMethod,
    buildSyntheticTrackingPoint,
    appendOrderTrackingEvent,
    recordPaymentHeld,
    releaseOrderEscrow,
    uploadFile,
    sanitizeText,
    resolveSenderRole,
    updateTrustScoreOnEvent,
    formatError,
    mapDbError,
};

registerBuyerOrderRoutes(app, buyerRouteDeps);

const userDisputeDeps = {
    db,
    auth,
    requireBuyerAccount,
    requireSellerAccount,
    disputeEvidenceUpload,
    escrowService,
    appendOrderTrackingEvent,
    uploadFile,
    uuid,
    io,
    formatError,
    toInteger,
};
registerUserDisputeRoutes(app, userDisputeDeps);

registerBuyerFeedbackRoutes(app, buyerRouteDeps);

// ── MESSAGES ──────────────────────────────────────────────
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
registerBuyerAddressPaymentRoutes(app, buyerRouteDeps);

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

registerBuyerEvidenceQrRoutes(app, buyerRouteDeps);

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

registerBuyerReviewRoutes(app, buyerRouteDeps);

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

        const logs = await db.query(
            `SELECT vl.id, vl.action, vl.note, vl.performed_by, u.name AS performed_by_name, u.email AS performed_by_email,
                    vl.previous_status, vl.new_status, vl.created_at
             FROM verification_logs vl
             LEFT JOIN users u ON vl.performed_by = u.id
             WHERE vl.verification_id = $1
             ORDER BY vl.created_at DESC`,
            [verification.id]
        );

        return res.json({
            verification: {
                ...verification,
                documents: docs.rows,
                logs: logs.rows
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

// 9. Admin Reinstate Verification
app.patch('/api/admin/verifications/:id/reinstate', auth, requireRoles('admin'), requireAdminRoles('TRUST_AND_SAFETY_ANALYST', 'ACCESS_CONTROL_ADMIN'), async (req, res) => {
    const { status = 'VERIFIED', reinstatementReason } = req.body;
    if (!['VERIFIED', 'PENDING'].includes(status)) {
        return res.status(400).json({ message: 'Invalid reinstatement status.' });
    }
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

        // Update verification record
        await client.query(
            `UPDATE seller_verifications SET status = $1, reinstatement_reason = $2, updated_at = NOW() WHERE id = $3`,
            [status, reinstatementReason || null, req.params.id]
        );

        // Update users table
        const isVerified = status === 'VERIFIED';
        await client.query(
            `UPDATE users SET verification_status = $1, is_verified = $2, seller_can_sell = CASE WHEN $2 THEN TRUE ELSE seller_can_sell END, updated_at = NOW() WHERE id = $3`,
            [status, isVerified, sellerId]
        );

        // Log entry
        await client.query(
            `INSERT INTO verification_logs (id, verification_id, action, note, performed_by, previous_status, new_status)
                 VALUES ($1, $2, 'REINSTATED', $3, $4, $5, $6)`,
            [uuid(), req.params.id, reinstatementReason || 'Admin reinstated verification', req.user.id, oldStatus, status]
        );

        await client.query('COMMIT');

        // Notification
        await createNotification(
            sellerId,
            'GENERAL',
            'Verification Reinstated',
            `Your verification status has been set to ${status}. ${reinstatementReason || ''}`.trim()
        );

        // Recalculate trust score
        await calculateTrustScore(sellerId);

        return res.json({ success: true, status });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => { });
        console.error('[AdminVerificationReinstate]', err);
        return res.status(500).json({ message: 'Failed to reinstate verification.' });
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


registerAnalyticsRiskRoutes(app, analyticsDeps);
registerNotificationRoutes(app, { db, auth });

// ============================================================
//  SOCKET.IO (moved to backend/sockets)
// ============================================================
const { initSockets } = require('./backend/sockets/index.cjs');
initSockets(io);

// -- Start ─────────────────────────────────────────────────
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

            // Wire escrow release job from backend/jobs with dependency injection
            const { createReleaseEscrowJob } = require('./backend/jobs/escrowRelease.cjs');
            const releaseEscrowFundsJob = createReleaseEscrowJob({ db, releaseOrderEscrow, formatError: utils.formatError, ESCROW_AUTO_RELEASE_HOURS });
            setInterval(releaseEscrowFundsJob, ESCROW_RELEASE_JOB_INTERVAL_MS);
        })
        .catch((err) => {
            const mapped = mapDbError(err, 'Database connection failed');
            console.error(`   Database: ${mapped.message}`);
            // Provide non-sensitive error details to aid debugging
            try {
                console.error('   DB error detail:', err?.message || err, 'code=', err?.code || 'N/A');
            } catch (e) {
                // ignore
            }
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
