'use strict';

const SAFE_FAILURE_CATEGORIES = Object.freeze({
    CONNECTION_UNAVAILABLE: 'CONNECTION_UNAVAILABLE',
    PERMISSION_DENIED: 'PERMISSION_DENIED',
    OBJECT_MISSING: 'OBJECT_MISSING',
    CHECK_TIMEOUT: 'CHECK_TIMEOUT',
    INSPECTION_ERROR: 'INSPECTION_ERROR',
});

const CONNECTION_ERROR_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE',
    'ENOTFOUND',
]);
const TIMEOUT_ERROR_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT']);
const MISSING_OBJECT_SQLSTATES = new Set(['42P01', '42703', '42704', '42883']);
const SAFE_EVENTS = new Set(['query_failed', 'pool_error']);

function classifyDatabaseFailure(error) {
    const code = typeof error?.code === 'string' ? error.code.toUpperCase() : '';

    if (code.startsWith('08') || CONNECTION_ERROR_CODES.has(code)) {
        return SAFE_FAILURE_CATEGORIES.CONNECTION_UNAVAILABLE;
    }
    if (code.startsWith('28') || code === '42501') {
        return SAFE_FAILURE_CATEGORIES.PERMISSION_DENIED;
    }
    if (MISSING_OBJECT_SQLSTATES.has(code)) {
        return SAFE_FAILURE_CATEGORIES.OBJECT_MISSING;
    }
    if (code === '57014' || TIMEOUT_ERROR_CODES.has(code)) {
        return SAFE_FAILURE_CATEGORIES.CHECK_TIMEOUT;
    }
    return SAFE_FAILURE_CATEGORIES.INSPECTION_ERROR;
}

function logSafeDatabaseFailure(logger, event, error) {
    const safeEvent = SAFE_EVENTS.has(event) ? event : 'query_failed';

    logger.error('[DB]', {
        event: safeEvent,
        category: classifyDatabaseFailure(error),
    });
}

function attachSafeDatabaseDiagnostics(pool, logger = console) {
    pool.on('error', (error) => logSafeDatabaseFailure(logger, 'pool_error', error));

    const originalQuery = pool.query.bind(pool);
    pool.query = async function safeLoggedQuery(text, params) {
        try {
            return await originalQuery(text, params);
        } catch (error) {
            logSafeDatabaseFailure(logger, 'query_failed', error);
            throw error;
        }
    };

    return pool;
}

module.exports = {
    SAFE_FAILURE_CATEGORIES,
    attachSafeDatabaseDiagnostics,
    classifyDatabaseFailure,
    logSafeDatabaseFailure,
};
