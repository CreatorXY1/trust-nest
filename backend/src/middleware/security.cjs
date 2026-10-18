'use strict';

const crypto = require('crypto');

const DEFAULT_SENSITIVE_KEYS = new Set([
    'password',
    'currentpassword',
    'newpassword',
    'token',
    'authorization',
    'bootstrapkey',
    'invitecode',
    'accesscode',
    'itpassword',
    'client_secret',
    'secret',
    'apikey',
    'api_key',
]);

function hashIdentifier(value) {
    return crypto
        .createHash('sha256')
        .update(String(value ?? 'unknown'))
        .digest('hex')
        .slice(0, 32);
}

function getClientIp(req) {
    const forwarded = String(req.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim();
    return forwarded || req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
}

function redactValue(key, value) {
    const normalizedKey = String(key ?? '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (DEFAULT_SENSITIVE_KEYS.has(normalizedKey)) return '[REDACTED]';
    if (typeof value === 'string' && value.length > 240) return `${value.slice(0, 240)}...`;
    return value;
}

function sanitizeMetadata(input, depth = 0) {
    if (input === null || input === undefined) return input;
    if (depth > 4) return '[TRUNCATED]';
    if (Array.isArray(input)) return input.slice(0, 20).map((value) => sanitizeMetadata(value, depth + 1));
    if (typeof input !== 'object') return redactValue('', input);

    const output = {};
    for (const [key, value] of Object.entries(input)) {
        output[key] = redactValue(key, sanitizeMetadata(value, depth + 1));
    }
    return output;
}

function createSecurityLogger({ logger = console } = {}) {
    const emit = (level, event, req, metadata = {}) => {
        const safeMetadata = sanitizeMetadata(metadata);
        const entry = {
            timestamp: new Date().toISOString(),
            level,
            event,
            requestId: req?.id ?? null,
            method: req?.method ?? null,
            path: req?.originalUrl?.split('?')[0] ?? req?.path ?? null,
            ipHash: req ? hashIdentifier(getClientIp(req)) : null,
            userId: req?.user?.id ?? safeMetadata?.userId ?? null,
            role: req?.user?.role ?? safeMetadata?.role ?? null,
            adminRole: req?.user?.admin_role ?? safeMetadata?.adminRole ?? null,
            metadata: safeMetadata,
        };

        const line = `[SecurityAudit] ${JSON.stringify(entry)}`;
        if (level === 'error') return logger.error(line);
        if (level === 'warn') return logger.warn(line);
        return logger.log(line);
    };

    return {
        info: (event, req, metadata) => emit('info', event, req, metadata),
        warn: (event, req, metadata) => emit('warn', event, req, metadata),
        error: (event, req, metadata) => emit('error', event, req, metadata),
    };
}

function createRequestIdMiddleware() {
    return (req, res, next) => {
        const incoming = String(req.headers['x-request-id'] ?? '').trim();
        req.id = /^[a-zA-Z0-9._:-]{8,128}$/.test(incoming) ? incoming : crypto.randomUUID();
        res.setHeader('X-Request-Id', req.id);
        next();
    };
}

async function incrementCounter(redis, key, ttlSeconds) {
    if (typeof redis?.incr === 'function') {
        const count = await redis.incr(key);
        if (count === 1 && typeof redis.expire === 'function') {
            await redis.expire(key, ttlSeconds);
        }
        return count;
    }

    const current = Number.parseInt(await redis.get(key), 10);
    const next = Number.isFinite(current) ? current + 1 : 1;
    await redis.setex(key, ttlSeconds, String(next));
    return next;
}

function createRateLimiter({
    redis,
    logger,
    namespace,
    windowMs,
    max,
    keyGenerator,
    message = 'Too many requests. Please try again later.',
}) {
    const safeNamespace = String(namespace ?? 'default').replace(/[^a-z0-9:_-]/gi, '').slice(0, 80);
    const ttlSeconds = Math.max(1, Math.ceil(windowMs / 1000));
    const maxRequests = Number.isFinite(Number(max)) && Number(max) > 0 ? Number(max) : 60;

    return async (req, res, next) => {
        const resetAt = Math.ceil((Date.now() + windowMs) / 1000);
        try {
            const identity = keyGenerator ? keyGenerator(req) : getClientIp(req);
            const key = `rl:${safeNamespace}:${hashIdentifier(identity)}`;
            const count = await incrementCounter(redis, key, ttlSeconds);
            const remaining = Math.max(0, maxRequests - count);

            res.setHeader('RateLimit-Limit', String(maxRequests));
            res.setHeader('RateLimit-Remaining', String(remaining));
            res.setHeader('RateLimit-Reset', String(resetAt));

            if (count > maxRequests) {
                logger?.warn('rate_limit_exceeded', req, {
                    namespace: safeNamespace,
                    limit: maxRequests,
                    windowMs,
                    count,
                });
                return res.status(429).json({ message });
            }

            return next();
        } catch (err) {
            logger?.error('rate_limit_error', req, {
                namespace: safeNamespace,
                message: err?.message,
                code: err?.code,
            });
            return next();
        }
    };
}

function createSecurityHeaderMiddleware({ helmet, clientOrigin, clientOrigins = [], serverUrl, isProduction }) {
    const origins = [clientOrigin, ...clientOrigins, serverUrl]
        .filter(Boolean)
        .map((origin) => String(origin).replace(/\/+$/, ''));
    const connectSrc = ["'self'", ...origins, 'https://api.stripe.com', 'https://*.stripe.com', 'https://accounts.google.com', 'https://oauth2.googleapis.com'];

    return helmet({
        contentSecurityPolicy: {
            useDefaults: true,
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                objectSrc: ["'none'"],
                scriptSrc: ["'self'", "'unsafe-inline'", 'https://js.stripe.com', 'https://accounts.google.com'],
                styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
                fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
                imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
                connectSrc,
                frameSrc: ["'self'", 'https://www.openstreetmap.org', 'https://js.stripe.com', 'https://hooks.stripe.com', 'https://accounts.google.com'],
                formAction: ["'self'", 'https://accounts.google.com'],
                upgradeInsecureRequests: isProduction ? [] : null,
            },
        },
        crossOriginEmbedderPolicy: false,
        frameguard: { action: 'deny' },
        hsts: isProduction ? {
            maxAge: 15552000,
            includeSubDomains: true,
            preload: false,
        } : false,
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
        noSniff: true,
    });
}

function createRateLimitKey(req, fields = []) {
    const bodyParts = fields
        .map((field) => String(req.body?.[field] ?? req.query?.[field] ?? '').trim().toLowerCase())
        .filter(Boolean)
        .join(':');
    return `${getClientIp(req)}:${bodyParts}`;
}

module.exports = {
    createRateLimitKey,
    createRateLimiter,
    createRequestIdMiddleware,
    createSecurityHeaderMiddleware,
    createSecurityLogger,
    getClientIp,
    hashIdentifier,
    sanitizeMetadata,
};
