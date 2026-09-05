'use strict';

const crypto = require('crypto');

// ── Account Type & Role Helpers ──────────────────────────

function normalizeAccountType(value) {
    const input = String(value ?? 'buyer').trim().toLowerCase();
    if (['buyer', 'customer'].includes(input)) return 'buyer';
    if (['seller', 'business', 'business_seller', 'business-seller'].includes(input)) return 'business_seller';
    return 'buyer';
}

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

// Get user-friendly role description for error messages
function getRoleDescription(role, sellerType) {
    if (role === 'buyer') return 'buyer';
    if (role === 'seller') return 'seller';
    if (role === 'admin') return 'admin';
    return 'user';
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

// Enhanced portal role assignment
function getSellerTypeForPortal(portal) {
    switch (portal) {
        case 'seller': return 'business';
        case 'buyer':
        default: return null;
    }
}

// ── Admin Helpers ────────────────────────────────────────

/**
 * @param {string} value
 * @param {string} fallback
 * @param {string[]} departmentValues - ADMIN_DEPARTMENT_VALUES array
 */
function normalizeAdminDepartment(value, fallback = '', departmentValues = []) {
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
    if (departmentValues.includes(raw)) return raw;
    return fallback;
}

/**
 * @param {string} emailValue
 * @param {string} adminCompanyEmailDomain - ADMIN_COMPANY_EMAIL_DOMAIN config
 * @param {function} normalizeEmail
 */
function isAllowedAdminCompanyEmail(emailValue, adminCompanyEmailDomain, normalizeEmail) {
    if (!adminCompanyEmailDomain) return true;
    const email = normalizeEmail(emailValue ?? '');
    if (!email.includes('@')) return false;
    const domain = email.split('@')[1] ?? '';
    return domain === adminCompanyEmailDomain;
}

function hashInviteCode(code) {
    return crypto.createHash('sha256').update(String(code)).digest('hex');
}

// ── Seller Qualification ─────────────────────────────────

/**
 * @param {Object} input - user-like object with seller fields
 * @param {function} sanitizeText
 */
function evaluateSellerQualification(input, sanitizeText) {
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
    const missingStep4 = []; // Legacy payout information (compatibility only)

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

    // Legacy payout compatibility fields; new onboarding uses structured PHP payout accounts.
    if (!sanitizeText(input.payout_method)) missingStep4.push('payoutMethod');
    if (!sanitizeText(input.payout_account)) missingStep4.push('payoutAccount');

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

// ── Avatar Helpers ───────────────────────────────────────

/**
 * @param {Error} err
 * @param {number} maxFileSizeBytes - PROFILE_AVATAR_MAX_FILE_SIZE_BYTES
 */
function mapAvatarUploadError(err, maxFileSizeBytes) {
    if (!err) return null;
    if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.floor(maxFileSizeBytes / (1024 * 1024));
        return `Profile picture must be ${maxMb}MB or smaller.`;
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
        return 'Upload one profile picture at a time.';
    }
    return err.message || 'Profile picture upload failed.';
}

/**
 * @param {string} value
 * @param {function} sanitizeText
 */
function sanitizeAvatarUrl(value, sanitizeText) {
    const trimmed = sanitizeText(value, 1000);
    if (!trimmed) return null;
    if (trimmed.startsWith('/public_uploads/')) return trimmed;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return null;
}

// ── Google OAuth Error Handling ──────────────────────────

/**
 * Categorizes and formats Google OAuth errors for consistent handling
 * @param {Error} error - The error to categorize
 * @param {string} context - Context where the error occurred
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

    // Portal access and authorization errors
    if (
        errorMessage.includes('portal') ||
        errorMessage.includes('account belongs') ||
        errorMessage.includes('not authorized') ||
        errorMessage.includes('not registered') ||
        errorMessage.includes("hasn't been registered") ||
        errorMessage.includes('seller business') ||
        errorMessage.includes('seller invitation') ||
        errorMessage.includes('company email') ||
        errorMessage.includes('not associated')
    ) {
        return {
            type: 'PORTAL_ACCESS_ERROR',
            userMessage: errorMessage, // Keep the detailed portal / authorization message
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

    // Profile data errors (specifically Google profile payload issues)
    if (
        errorMessage.includes('Google profile') ||
        errorMessage.includes('profile information') ||
        errorMessage.includes('Incomplete profile') ||
        errorMessage.includes('from Google')
    ) {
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
 * @param {string} operation - The operation being performed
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
 * @param {string} source - The source of the error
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

// ── Google Profile Picture Helpers ───────────────────────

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

// Enhanced fallback handling for missing profile pictures
function getDefaultProfilePictureUrl(user) {
    // Generate a deterministic default avatar based on user info
    const { name, email, id } = user;
    const initials = name ? name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) : 'U';

    // Use a service like UI Avatars or similar for consistent default avatars
    const backgroundColor = generateColorFromString(email || id);
    const textColor = 'ffffff'; // White text

    return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=${backgroundColor}&color=${textColor}&size=200&format=png`;
}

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
 * Validates that CORS configuration is secure for OAuth flows
 * @param {string} clientOrigin
 * @param {string[]} allowedOrigins
 */
function validateOAuthCorsConfiguration(clientOrigin, allowedOrigins) {
    const hasClientOrigin = allowedOrigins.includes(clientOrigin);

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

// ── Password Reset Email Builder ─────────────────────────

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

// ── Google OAuth URL Builder ─────────────────────────────

/**
 * @param {string} state - CSRF state token
 * @param {Object} config - { GOOGLE_CLIENT_ID, SERVER_URL, loginHint }
 */
function buildGoogleAuthUrl(state, config) {
    const params = new URLSearchParams({
        client_id: config.GOOGLE_CLIENT_ID,
        redirect_uri: `${config.SERVER_URL}/api/auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        state: state,
        access_type: 'online',
        prompt: 'select_account',
        ...(config.loginHint ? { login_hint: config.loginHint } : {}),
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

module.exports = {
    normalizeAccountType,
    getPortalRole,
    getCorrectPortal,
    isPortalMatchUser,
    getRoleDescription,
    validatePortalAccess,
    getSellerTypeForPortal,
    normalizeAdminDepartment,
    isAllowedAdminCompanyEmail,
    hashInviteCode,
    evaluateSellerQualification,
    mapAvatarUploadError,
    sanitizeAvatarUrl,
    categorizeGoogleOAuthError,
    logGoogleOAuthError,
    createGoogleOAuthErrorResponse,
    extractPortalSuggestion,
    isValidGoogleProfilePictureUrl,
    generateColorFromString,
    getDefaultProfilePictureUrl,
    verifyDataMinimizationCompliance,
    validateOAuthCorsConfiguration,
    buildPasswordResetEmail,
    buildGoogleAuthUrl,
};
