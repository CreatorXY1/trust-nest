'use strict';

const CLIENT = new WeakMap();
const ACTIVE = new WeakMap();

class TransactionContext {
    constructor(client) {
        if (!client || typeof client.query !== 'function') throw new TypeError('A PostgreSQL client is required.');
        CLIENT.set(this, client);
        ACTIVE.set(this, true);
        Object.freeze(this);
    }

    async query(text, values) {
        if (!ACTIVE.get(this)) throw new Error('TRANSACTION_CONTEXT_CLOSED');
        const statement = String(text).replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
        if (/(?:^|;)\s*(BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE)\b/i.test(statement)) {
            throw new Error('TRANSACTION_LIFECYCLE_OWNED_BY_APPLICATION_BOUNDARY');
        }
        return CLIENT.get(this).query(text, values);
    }

    close() {
        ACTIVE.set(this, false);
    }
}

module.exports = { TransactionContext };
