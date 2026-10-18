'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createReleaseEscrowJob } = require('../escrowRelease.cjs');

test('escrow review job excludes orders with an active escrow freeze', async () => {
    const statements = [];
    const client = {
        query: async (sql) => {
            statements.push(sql);
            return { rows: [] };
        },
        release() {},
    };
    const job = createReleaseEscrowJob({
        db: { connect: async () => client },
        io: null,
        appendOrderTrackingEvent: async () => {},
        formatError: String,
        ESCROW_AUTO_RELEASE_HOURS: 72,
    });

    await job();

    const select = statements.find((sql) => sql.includes('SELECT o.*'));
    assert.ok(select);
    assert.match(select, /NOT EXISTS\s*\(\s*SELECT 1 FROM escrow_freezes ef/);
});
