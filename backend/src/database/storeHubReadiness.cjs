'use strict';

const FAILURE_CATEGORIES = new Set([
    'OBJECT_MISSING',
    'OBJECT_INCOMPATIBLE',
    'CONNECTION_UNAVAILABLE',
    'PERMISSION_DENIED',
    'CHECK_TIMEOUT',
    'INSPECTION_ERROR',
    'FEATURE_GATE_CLOSED',
]);

const STATUS = Object.freeze({ PASS: 'PASS', FAIL: 'FAIL', UNKNOWN: 'UNKNOWN', BLOCKED: 'BLOCKED' });
const SQL_READINESS_BATCH_SIZE = 64;

function classifyReadinessError(error) {
    const code = String(error?.code ?? '');
    if (code === '42P01' || code === '42703' || code === '42704') return 'OBJECT_MISSING';
    if (code === '42501') return 'PERMISSION_DENIED';
    if (code === '57014' || error?.name === 'AbortError') return 'CHECK_TIMEOUT';
    if (['08000', '08003', '08006', '57P01', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT'].includes(code)) {
        return 'CONNECTION_UNAVAILABLE';
    }
    return 'INSPECTION_ERROR';
}

function safeEmit(logger, event) {
    if (typeof logger !== 'function') return;
    const safe = {
        event: 'store_hub_readiness_check',
        featureGroup: String(event.featureGroup).slice(0, 48),
        checkId: String(event.checkId).slice(0, 80),
        status: STATUS[event.status] ? event.status : STATUS.UNKNOWN,
        elapsedMs: Number.isFinite(event.elapsedMs) ? Math.max(0, Math.round(event.elapsedMs)) : 0,
        observedAt: event.observedAt,
        ...(FAILURE_CATEGORIES.has(event.category) ? { category: event.category } : {}),
        ...(event.releaseId ? { releaseId: String(event.releaseId).slice(0, 80) } : {}),
    };
    try { logger(safe); } catch { /* Diagnostics must never affect feature availability. */ }
}

/**
 * Read-only, fail-closed readiness state holder. Group contracts are supplied
 * by the composition root so an incomplete contract remains UNKNOWN instead
 * of accidentally passing from table-name presence alone.
 */
class StoreHubReadiness {
    constructor({ db, groups, logger, cacheMs = 30_000, statementTimeoutMs = 2_000, releaseId = null, now = Date.now }) {
        if (!db || typeof db.connect !== 'function') throw new TypeError('A PostgreSQL pool is required.');
        if (!groups || typeof groups !== 'object') throw new TypeError('Explicit readiness group contracts are required.');
        this.db = db;
        this.groups = Object.freeze({ ...groups });
        this.logger = logger;
        this.cacheMs = Math.max(0, Math.min(Number(cacheMs) || 0, 30_000));
        this.statementTimeoutMs = Math.max(100, Math.min(Number(statementTimeoutMs) || 2_000, 2_000));
        this.releaseId = releaseId;
        this.now = now;
        this.results = new Map(Object.keys(this.groups).map((key) => [key, {
            status: STATUS.UNKNOWN, checkedAt: null, expiresAt: 0, checks: [],
        }]));
        this.inflight = new Map();
    }

    get(group) {
        const result = this.results.get(group);
        if (!result || result.expiresAt <= this.now()) {
            return { status: STATUS.UNKNOWN, checkedAt: result?.checkedAt ?? null, checks: [] };
        }
        return { status: result.status, checkedAt: result.checkedAt, checks: result.checks.map(({ id, status }) => ({ id, status })) };
    }

    async check(group) {
        const contract = this.groups[group];
        if (!contract || !Array.isArray(contract.checks) || contract.checks.length === 0) {
            return this.#recordUnknown(group, [{ id: 'contract', status: STATUS.UNKNOWN, category: 'INSPECTION_ERROR' }]);
        }
        const cached = this.results.get(group);
        if (cached && cached.expiresAt > this.now()) return this.get(group);
        if (this.inflight.has(group)) return this.inflight.get(group);
        const running = this.#evaluate(group, contract);
        this.inflight.set(group, running);
        try { return await running; } finally { this.inflight.delete(group); }
    }

    async refresh() {
        for (const result of this.results.values()) result.expiresAt = 0;
        return Object.fromEntries(await Promise.all(Object.keys(this.groups).map(async (group) => [group, await this.check(group)])));
    }

    async #evaluate(group, contract) {
        const started = this.now();
        let client;
        const checks = [];
        try {
            client = await this.db.connect();
            await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query(`SET LOCAL statement_timeout = ${this.statementTimeoutMs}`);
            const canBatchChecks = contract.checks.every((check) =>
                typeof check.sql === 'string' && Array.isArray(check.values) && typeof check.accepts === 'function');
            if (canBatchChecks) {
                const rowsById = new Map();
                for (let offset = 0; offset < contract.checks.length; offset += SQL_READINESS_BATCH_SIZE) {
                    const batch = contract.checks.slice(offset, offset + SQL_READINESS_BATCH_SIZE);
                    const values = [];
                    const statements = batch.map((check) => {
                        const checkIdParameter = values.length + 1;
                        values.push(check.id, ...check.values);
                        const sql = check.sql.replace(/\$(\d+)/g, (_match, index) => `$${checkIdParameter + Number(index)}`);
                        return `SELECT $${checkIdParameter}::text AS check_id, row_to_json(check_result) AS check_row FROM (${sql}) AS check_result`;
                    });
                    const result = await client.query(statements.join(' UNION ALL '), values);
                    for (const row of result.rows) rowsById.set(row.check_id, row.check_row);
                }
                for (const check of contract.checks) {
                    const row = rowsById.get(check.id);
                    if (!row) {
                        checks.push({ id: check.id, status: STATUS.UNKNOWN, category: 'INSPECTION_ERROR' });
                        continue;
                    }
                    const outcome = check.accepts(row);
                    const passed = outcome === true || outcome?.ok === true;
                    checks.push({ id: check.id, status: passed ? STATUS.PASS : STATUS.FAIL,
                        category: passed ? null : (FAILURE_CATEGORIES.has(outcome?.category) ? outcome.category : 'OBJECT_INCOMPATIBLE') });
                }
            } else {
                for (const check of contract.checks) {
                    try {
                        const outcome = await check.run(client);
                        const passed = outcome === true || outcome?.ok === true;
                        checks.push({ id: check.id, status: passed ? STATUS.PASS : STATUS.FAIL,
                            category: passed ? null : (FAILURE_CATEGORIES.has(outcome?.category) ? outcome.category : 'OBJECT_INCOMPATIBLE') });
                    } catch (error) {
                        checks.push({ id: check.id, status: STATUS.UNKNOWN, category: classifyReadinessError(error) });
                        break;
                    }
                }
            }
            await client.query('ROLLBACK');
        } catch (error) {
            try { if (client) await client.query('ROLLBACK'); } catch { /* Preserve only safe category. */ }
            checks.push({ id: 'inspection', status: STATUS.UNKNOWN, category: classifyReadinessError(error) });
        } finally {
            try { client?.release(); } catch { /* no raw client error */ }
        }

        const status = checks.some((item) => item.status === STATUS.FAIL)
            ? STATUS.FAIL
            : checks.length === contract.checks.length && checks.every((item) => item.status === STATUS.PASS)
                ? STATUS.PASS : STATUS.UNKNOWN;
        const checkedAt = new Date(this.now()).toISOString();
        const result = { status, checkedAt, expiresAt: this.now() + this.cacheMs,
            checks: checks.map(({ id, status: checkStatus, category }) => ({ id, status: checkStatus, category })) };
        this.results.set(group, result);
        for (const item of result.checks) {
            safeEmit(this.logger, { featureGroup: group, checkId: item.id, status: item.status,
                category: item.category ?? 'INSPECTION_ERROR', elapsedMs: this.now() - started,
                observedAt: checkedAt, releaseId: this.releaseId });
        }
        return this.get(group);
    }

    #recordUnknown(group, checks) {
        const checkedAt = new Date(this.now()).toISOString();
        const result = { status: STATUS.UNKNOWN, checkedAt, expiresAt: this.now() + this.cacheMs, checks };
        if (this.groups[group]) this.results.set(group, result);
        for (const item of checks) {
            safeEmit(this.logger, { featureGroup: group, checkId: item.id, status: STATUS.UNKNOWN,
                category: item.category ?? 'INSPECTION_ERROR', elapsedMs: 0, observedAt: checkedAt,
                releaseId: this.releaseId });
        }
        return { status: result.status, checkedAt, checks: checks.map(({ id, status }) => ({ id, status })) };
    }
}

function requireFeatureReadiness(readiness, group) {
    return async function featureReadinessGuard(_req, res, next) {
        try {
            const result = await readiness.check(group);
            if (result.status === STATUS.PASS) return next();
        } catch { /* Fail closed without exposing dependency details. */ }
        return res.status(503).json({
            code: 'FEATURE_NOT_READY',
            retryable: true,
            message: 'This feature is temporarily unavailable. Please try again later.',
        });
    };
}

function requireStoreHubFeatureReadiness(readiness, group) {
    const gate = requireFeatureReadiness(readiness, group);
    return function storeHubOnlyFeatureReadiness(req, res, next) {
        if (req.authTokenPayload?.storeHub !== true) return next();
        return gate(req, res, next);
    };
}

function requireFeaturesReadiness(readiness, groups) {
    const required = Array.isArray(groups) ? [...new Set(groups.filter((group) => typeof group === 'string' && group.length <= 48))] : [];
    return async function featureDependenciesReadinessGuard(_req, res, next) {
        try {
            if (required.length > 0) {
                const results = await Promise.all(required.map((group) => readiness.check(group)));
                if (results.every((result) => result.status === STATUS.PASS)) return next();
            }
        } catch { /* Fail closed without exposing dependency details. */ }
        return res.status(503).json({
            code: 'FEATURE_NOT_READY',
            retryable: true,
            message: 'This feature is temporarily unavailable. Please try again later.',
        });
    };
}

function requireStoreHubFeaturesReadiness(readiness, groups) {
    const gate = requireFeaturesReadiness(readiness, groups);
    return function storeHubOnlyFeatureDependenciesReadiness(req, res, next) {
        if (req.authTokenPayload?.storeHub !== true) return next();
        return gate(req, res, next);
    };
}

module.exports = { StoreHubReadiness, requireFeatureReadiness, requireStoreHubFeatureReadiness,
    requireFeaturesReadiness, requireStoreHubFeaturesReadiness, classifyReadinessError, STATUS };
