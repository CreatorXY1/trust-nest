'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { StoreHubRegistrationController } = require('../StoreHubRegistrationController.cjs');

function response() {
    return {
        body: null,
        statusCode: 200,
        json(body) { this.body = body; return this; },
        status(code) { this.statusCode = code; return this; },
    };
}

test('owner registration preserves private evidence storage outage as retryable 503', async () => {
    const controller = new StoreHubRegistrationController({
        service: {
            register: async () => {
                const error = new Error('S3 is unavailable');
                error.code = 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE';
                error.status = 503;
                throw error;
            },
        },
        formatError: (error) => error.message,
    });
    const res = response();

    await controller.registerBusiness({
        body: { application: '{}' },
        files: [],
        headers: {},
        get: () => 'register-0001',
    }, res);

    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, {
        code: 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE',
        retryable: true,
        message: 'Private verification document storage is temporarily unavailable.',
    });
});
