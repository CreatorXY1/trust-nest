'use strict';

const isTruthy = (value) => ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
const runtimeNodeEnv = String(process.env.NODE_ENV ?? '').toLowerCase();
const context = String(process.env.CONFIG_VALIDATION_CONTEXT ?? (runtimeNodeEnv === 'production' ? 'production' : 'development')).toLowerCase();
const isProductionLike = runtimeNodeEnv === 'production' || context === 'production';
const isCi = context === 'ci';
const failures = [];

function mark(name, status, reason, required = false) {
    const suffix = reason ? ` (${reason})` : '';
    console.log(`${status.padEnd(10)} ${name}${suffix}`);
    if (required && status !== 'CONFIGURED') failures.push(name);
}

function hasValue(name) {
    return String(process.env[name] ?? '').trim().length > 0;
}

function validateUrl(name, { required = false, protocols = ['http:', 'https:'] } = {}) {
    if (!hasValue(name)) return mark(name, 'MISSING', 'not set', required);
    try {
        const parsed = new URL(process.env[name]);
        if (!protocols.includes(parsed.protocol)) return mark(name, 'INVALID', 'unsupported URL scheme', required);
        return mark(name, 'CONFIGURED');
    } catch {
        return mark(name, 'INVALID', 'malformed URL', required);
    }
}

function validateSecret(name, { required = false, minLength = 1, reject = [] } = {}) {
    if (!hasValue(name)) return mark(name, 'MISSING', 'not set', required);
    const value = process.env[name];
    if (value.length < minLength || reject.some((pattern) => pattern.test(value))) {
        return mark(name, 'INVALID', 'insecure or malformed value', required);
    }
    return mark(name, 'CONFIGURED');
}

function validateEmail(name, { required = false } = {}) {
    if (!hasValue(name)) return mark(name, 'MISSING', 'not set', required);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env[name])) {
        return mark(name, 'INVALID', 'malformed email address', required);
    }
    return mark(name, 'CONFIGURED');
}

console.log(`TrustNest production configuration validation (context: ${context})`);

const requireExternal = isProductionLike || isCi;
const requireStripe = requireExternal && isTruthy(process.env.REQUIRE_STRIPE_IN_PRODUCTION ?? 'false');
const requireXendit = requireExternal && isTruthy(process.env.REQUIRE_XENDIT_IN_PRODUCTION === undefined ? 'true' : process.env.REQUIRE_XENDIT_IN_PRODUCTION);
const requireS3 = requireExternal && isTruthy(process.env.REQUIRE_S3_IN_PRODUCTION ?? 'false');
const requireRedis = requireExternal && isTruthy(process.env.REQUIRE_REDIS_IN_PRODUCTION ?? 'false');
const sensitiveEvidenceMode = String(process.env.SENSITIVE_EVIDENCE_STORAGE_MODE ?? 'disabled').trim().toLowerCase();
const requireGoogleOAuth = isProductionLike && isTruthy(process.env.REQUIRE_GOOGLE_OAUTH_IN_PRODUCTION ?? 'false');
const requireItServiceCredentials = isProductionLike && isTruthy(process.env.REQUIRE_IT_SERVICE_CREDENTIALS_IN_PRODUCTION ?? 'false');

validateUrl('DATABASE_URL', { required: requireExternal, protocols: ['postgres:', 'postgresql:'] });
validateSecret('JWT_SECRET', {
    required: requireExternal,
    minLength: 32,
    reject: [/^dev-secret-change-in-prod$/i, /change[-_ ]?me/i, /example/i, /placeholder/i],
});

function validateClaim(name) {
    if (!hasValue(name)) return mark(name, 'MISSING', 'optional');
    if (!/^[A-Za-z0-9._:/-]{1,200}$/.test(process.env[name])) return mark(name, 'INVALID', 'invalid claim format');
    return mark(name, 'CONFIGURED');
}

validateClaim('JWT_ISSUER');
validateClaim('JWT_AUDIENCE');

if (!hasValue('CLIENT_ORIGIN')) mark('CLIENT_ORIGIN', 'MISSING', 'not set', requireExternal);
else if (process.env.CLIENT_ORIGIN === '*') mark('CLIENT_ORIGIN', 'INVALID', 'wildcard is unsafe', requireExternal);
else validateUrl('CLIENT_ORIGIN', { required: requireExternal });
validateUrl('SERVER_URL', { required: requireExternal });

const port = Number.parseInt(process.env.PORT ?? '', 10);
if (!Number.isInteger(port) || port < 1 || port > 65535) mark('PORT', 'INVALID', 'must be 1-65535', requireExternal);
else mark('PORT', 'CONFIGURED');

if (isProductionLike && String(process.env.SERVE_STATIC_BUILD ?? '').toLowerCase() !== 'true') {
    mark('SERVE_STATIC_BUILD', 'INVALID', 'must be true in production', true);
} else if (hasValue('SERVE_STATIC_BUILD')) mark('SERVE_STATIC_BUILD', 'CONFIGURED');
else mark('SERVE_STATIC_BUILD', 'MISSING', 'not set', isProductionLike);

if (!hasValue('VITE_API_BASE')) mark('VITE_API_BASE', 'MISSING', 'not set', requireExternal);
else if (!String(process.env.VITE_API_BASE).startsWith('/api') && !/^https?:\/\//i.test(process.env.VITE_API_BASE)) {
    mark('VITE_API_BASE', 'INVALID', 'must be /api or an absolute HTTP(S) URL', requireExternal);
} else mark('VITE_API_BASE', 'CONFIGURED');

if (requireStripe) {
    if (!hasValue('STRIPE_SECRET_KEY')) mark('STRIPE_SECRET_KEY', 'MISSING', 'required for production payments', true);
    else if (!/^sk_(live|test)_/i.test(process.env.STRIPE_SECRET_KEY) || (isProductionLike && !isCi && !/^sk_live_/i.test(process.env.STRIPE_SECRET_KEY))) {
        mark('STRIPE_SECRET_KEY', 'INVALID', 'must be a Stripe secret key', true);
    } else mark('STRIPE_SECRET_KEY', 'CONFIGURED');
    if (!hasValue('STRIPE_WEBHOOK_SECRET')) mark('STRIPE_WEBHOOK_SECRET', 'MISSING', 'required for webhook verification', true);
    else if (!/^whsec_/i.test(process.env.STRIPE_WEBHOOK_SECRET)) mark('STRIPE_WEBHOOK_SECRET', 'INVALID', 'must be a Stripe webhook secret', true);
    else mark('STRIPE_WEBHOOK_SECRET', 'CONFIGURED');
} else {
    mark('STRIPE_SECRET_KEY', hasValue('STRIPE_SECRET_KEY') ? 'CONFIGURED' : 'MISSING', 'optional in this context');
    mark('STRIPE_WEBHOOK_SECRET', hasValue('STRIPE_WEBHOOK_SECRET') ? 'CONFIGURED' : 'MISSING', 'optional in this context');
}

if (requireXendit) {
    if (!hasValue('XENDIT_SECRET_KEY')) mark('XENDIT_SECRET_KEY', 'MISSING', 'required for card and e-wallet payments', true);
    else if (!/^xnd_(development|production)_/i.test(process.env.XENDIT_SECRET_KEY)
        || (isProductionLike && !isCi && !/^xnd_production_/i.test(process.env.XENDIT_SECRET_KEY))) {
        mark('XENDIT_SECRET_KEY', 'INVALID', 'must be an Xendit production API key for production', true);
    } else mark('XENDIT_SECRET_KEY', 'CONFIGURED');
    validateSecret('XENDIT_CALLBACK_TOKEN', { required: true, minLength: 32 });
    validateSecret('XENDIT_SESSION_CALLBACK_TOKEN', { minLength: 32 });
    validateUrl('XENDIT_SUCCESS_RETURN_URL', { required: true, protocols: ['https:'] });
    validateUrl('XENDIT_FAILURE_RETURN_URL', { required: true, protocols: ['https:'] });
    validateUrl('XENDIT_CANCEL_RETURN_URL', { required: true, protocols: ['https:'] });
} else {
    mark('XENDIT_SECRET_KEY', hasValue('XENDIT_SECRET_KEY') ? 'CONFIGURED' : 'MISSING', 'optional in this context');
    mark('XENDIT_CALLBACK_TOKEN', hasValue('XENDIT_CALLBACK_TOKEN') ? 'CONFIGURED' : 'MISSING', 'optional in this context');
}

const emailProvider = String(process.env.PASSWORD_RESET_EMAIL_PROVIDER ?? '').trim().toLowerCase();
if (!emailProvider) mark('PASSWORD_RESET_EMAIL_PROVIDER', 'MISSING', 'not set', requireExternal);
else if (isProductionLike && emailProvider === 'console') mark('PASSWORD_RESET_EMAIL_PROVIDER', 'INVALID', 'console provider is not production-safe', true);
else if (!['console', 'sendgrid', 'resend'].includes(emailProvider)) mark('PASSWORD_RESET_EMAIL_PROVIDER', 'INVALID', 'unsupported provider', requireExternal);
else mark('PASSWORD_RESET_EMAIL_PROVIDER', 'CONFIGURED');

if (emailProvider === 'sendgrid') {
    const hasSendGridKey = hasValue('SENDGRID_API_KEY') || hasValue('TWILIO_SENDGRID_API_KEY');
    if (!hasSendGridKey) mark('SENDGRID_API_KEY', 'MISSING', 'required by selected email provider', isProductionLike);
    else mark('SENDGRID_API_KEY', 'CONFIGURED');
} else if (emailProvider === 'resend') validateSecret('RESEND_API_KEY', { required: isProductionLike, minLength: 8 });
else mark('EMAIL_PROVIDER_CREDENTIAL', 'MISSING', 'not required for selected provider');

validateEmail('PASSWORD_RESET_EMAIL_FROM', { required: isProductionLike || isCi });
if (hasValue('PASSWORD_RESET_EMAIL_FROM_NAME')) mark('PASSWORD_RESET_EMAIL_FROM_NAME', 'CONFIGURED');
else mark('PASSWORD_RESET_EMAIL_FROM_NAME', 'MISSING', 'optional display name');

validateSecret('GOOGLE_CLIENT_ID', { required: requireGoogleOAuth });
validateSecret('GOOGLE_CLIENT_SECRET', { required: requireGoogleOAuth, minLength: 8 });
const googleOAuthConfigured = hasValue('GOOGLE_CLIENT_ID') || hasValue('GOOGLE_CLIENT_SECRET');
if (googleOAuthConfigured && !(hasValue('GOOGLE_CLIENT_ID') && hasValue('GOOGLE_CLIENT_SECRET'))) {
    mark('GOOGLE_OAUTH_PAIR', 'INVALID', 'client ID and secret must be configured together', requireGoogleOAuth);
} else if (googleOAuthConfigured) {
    mark('GOOGLE_OAUTH_PAIR', 'CONFIGURED');
} else {
    mark('GOOGLE_OAUTH_PAIR', 'MISSING', 'optional in this context', requireGoogleOAuth);
}

validateSecret('IT_MASTER_PASSWORD', { required: isProductionLike, minLength: 16 });
validateEmail('IT_SERVICE_EMAIL', { required: requireItServiceCredentials });
validateSecret('IT_SERVICE_PASSWORD', { required: requireItServiceCredentials, minLength: 16 });
const itServiceConfigured = hasValue('IT_SERVICE_EMAIL') || hasValue('IT_SERVICE_PASSWORD');
if (itServiceConfigured && !(hasValue('IT_SERVICE_EMAIL') && hasValue('IT_SERVICE_PASSWORD'))) {
    mark('IT_SERVICE_CREDENTIAL_PAIR', 'INVALID', 'service email and password must be configured together', requireItServiceCredentials);
} else if (itServiceConfigured) {
    mark('IT_SERVICE_CREDENTIAL_PAIR', 'CONFIGURED');
} else {
    mark('IT_SERVICE_CREDENTIAL_PAIR', 'MISSING', 'optional in this context', requireItServiceCredentials);
}

if (requireS3) {
    validateSecret('AWS_ACCESS_KEY_ID', { required: true, minLength: 8 });
    validateSecret('AWS_SECRET_ACCESS_KEY', { required: true, minLength: 16 });
    if (!hasValue('AWS_REGION')) mark('AWS_REGION', 'MISSING', 'required with S3', true); else mark('AWS_REGION', 'CONFIGURED');
    if (!hasValue('AWS_S3_BUCKET')) mark('AWS_S3_BUCKET', 'MISSING', 'required with S3', true); else mark('AWS_S3_BUCKET', 'CONFIGURED');
} else mark('S3_CONFIGURATION', 'MISSING', 'optional in this context');

if (isProductionLike) {
    if (sensitiveEvidenceMode !== 's3-private') {
        mark('SENSITIVE_EVIDENCE_STORAGE_MODE', 'INVALID', 's3-private is required for seller verification evidence', true);
    } else {
        mark('SENSITIVE_EVIDENCE_STORAGE_MODE', 'CONFIGURED');
        if (!hasValue('SENSITIVE_EVIDENCE_S3_BUCKET')) mark('SENSITIVE_EVIDENCE_S3_BUCKET', 'MISSING', 'required for private seller verification evidence', true);
        else mark('SENSITIVE_EVIDENCE_S3_BUCKET', 'CONFIGURED');
        validateSecret('SENSITIVE_DATA_ENCRYPTION_KEY', { required: true, minLength: 32 });
        validateSecret('AWS_ACCESS_KEY_ID', { required: true, minLength: 8 });
        validateSecret('AWS_SECRET_ACCESS_KEY', { required: true, minLength: 16 });
        if (!hasValue('AWS_REGION')) mark('AWS_REGION', 'MISSING', 'required for private seller verification evidence', true);
        else mark('AWS_REGION', 'CONFIGURED');
    }
} else {
    mark('SENSITIVE_EVIDENCE_STORAGE_MODE', sensitiveEvidenceMode === 's3-private' ? 'CONFIGURED' : 'MISSING', 'optional outside production');
    mark('SENSITIVE_DATA_ENCRYPTION_KEY', hasValue('SENSITIVE_DATA_ENCRYPTION_KEY') ? 'CONFIGURED' : 'MISSING', 'optional outside production');
}

if (requireRedis) validateUrl('REDIS_URL', { required: true, protocols: ['redis:', 'rediss:'] });
else mark('REDIS_URL', hasValue('REDIS_URL') ? 'CONFIGURED' : 'MISSING', 'optional fallback is enabled');

if (isProductionLike && String(process.env.NODE_ENV).toLowerCase() !== 'production') mark('NODE_ENV', 'INVALID', 'must be production', true);
else if (hasValue('NODE_ENV')) mark('NODE_ENV', 'CONFIGURED');
else mark('NODE_ENV', 'MISSING', 'not set', requireExternal);

if (failures.length) {
    console.error(`Configuration validation failed: ${failures.length} required item(s) are missing or invalid.`);
    process.exitCode = 1;
} else {
    console.log('Configuration validation passed. Secret values were not printed.');
}
