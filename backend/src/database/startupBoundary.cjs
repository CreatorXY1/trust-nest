'use strict';

/**
 * Keep database startup verification separate from schema-changing startup work.
 * Production/Render callers use `verify`; development may explicitly use `apply`.
 */
async function prepareDatabaseForStartup({
    mode,
    db,
    verifySchema,
    applySchema,
    afterVerification,
    afterStartup,
}) {
    if (!['apply', 'verify'].includes(mode)) {
        throw new Error(`Invalid startup database mode "${mode}"; expected "apply" or "verify".`);
    }
    if (!db || typeof db.query !== 'function') {
        throw new TypeError('A database client with query() is required.');
    }

    await db.query('SELECT 1');

    let verification;
    if (mode === 'verify') {
        if (typeof verifySchema !== 'function') throw new TypeError('verifySchema() is required in verify mode.');
        verification = await verifySchema(db);
        if (verification?.ok !== true) {
            const error = new Error('Startup schema verification failed; refusing to serve traffic.');
            error.failures = Array.isArray(verification?.failures) ? verification.failures : [];
            throw error;
        }
        if (typeof afterVerification === 'function') await afterVerification(verification);
    } else {
        if (typeof applySchema !== 'function') throw new TypeError('applySchema() is required in apply mode.');
        await applySchema();
    }

    if (typeof afterStartup === 'function') await afterStartup();
    return { mode, verification };
}

/**
 * Opens the listener only after startup preparation has completed. Apply mode
 * retains the existing development best-effort behavior when initialization
 * fails; verify mode always rejects and leaves the listener closed.
 */
async function listenAfterDatabaseInitialization({ mode, initialize, listen, onApplyFailure }) {
    if (typeof initialize !== 'function' || typeof listen !== 'function') {
        throw new TypeError('initialize() and listen() functions are required.');
    }
    try {
        await initialize();
    } catch (error) {
        if (mode !== 'apply' || typeof onApplyFailure !== 'function') throw error;
        onApplyFailure(error);
    }
    return listen();
}

module.exports = { prepareDatabaseForStartup, listenAfterDatabaseInitialization };
