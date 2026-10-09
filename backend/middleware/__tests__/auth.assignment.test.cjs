'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

describe('getActiveAdminAssignment', () => {
    it('resolves assignments without relying on retired invite/code columns', async () => {
        const databasePath = require.resolve('../../db.cjs');
        const authPath = require.resolve('../auth.cjs');
        const originalDatabaseModule = require.cache[databasePath];
        const originalAuthModule = require.cache[authPath];
        let executedQuery = '';
        const row = {
            id: 'assignment-1',
            user_id: 'admin-1',
            team: 'PLATFORM_GOVERNANCE',
            functional_role: 'PLATFORM_ADMINISTRATOR',
            modules: ['dashboard'],
            permissions: ['dashboard.view'],
            status: 'ACTIVE',
            assigned_by: null,
            assigned_at: new Date('2026-10-08T00:00:00.000Z'),
        };
        require.cache[databasePath] = {
            id: databasePath,
            filename: databasePath,
            loaded: true,
            exports: {
                db: {
                    query: async (query, params) => {
                        executedQuery = query;
                        assert.deepEqual(params, ['admin-1']);
                        return { rows: [row] };
                    },
                },
            },
        };

        try {
            const { getActiveAdminAssignment } = require('../auth.cjs');
            const assignment = await getActiveAdminAssignment('admin-1');

            assert.doesNotMatch(executedQuery, /\binvite_id\b|\bcode_id\b/);
            assert.equal(assignment.id, row.id);
            assert.equal(assignment.status, 'ACTIVE');
            assert.equal(assignment.team, 'PLATFORM_GOVERNANCE');
        } finally {
            if (originalAuthModule) {
                require.cache[authPath] = originalAuthModule;
            } else {
                delete require.cache[authPath];
            }
            if (originalDatabaseModule) {
                require.cache[databasePath] = originalDatabaseModule;
            } else {
                delete require.cache[databasePath];
            }
        }
    });
});
