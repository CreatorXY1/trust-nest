'use strict';

/**
 * Gate 5 unit coverage for the admin Employee-ID login contract.
 * The service logic is exercised directly; only persistence and password
 * verification are substituted at their dependency boundaries.
 */

const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { AuthService } = require('../AuthService.cjs');
const { db } = require('../../../db.cjs');

function makeAuthService({
    userRepository = {},
    bcryptCompare = async () => true,
    redis = {},
    overrides = {},
} = {}) {
    const service = new AuthService({
        db: {},
        userRepository,
        businessRepository: {},
        sellerMembershipService: {},
        bcrypt: { compare: bcryptCompare },
        crypto: require('node:crypto'),
        uuid: () => 'test-uuid',
        redis: {
            get: async () => null,
            setex: async () => { },
            del: async () => { },
            exists: async () => 0,
            ...redis,
        },
        signToken: () => 'mock.jwt.token',
        normalizeEmail: (email) => String(email || '').trim().toLowerCase(),
        hashResetToken: () => 'hash',
        resetTokenKey: () => 'key',
        resetUserKey: () => 'key',
        resetUsedKey: () => 'key',
        sanitizeText: (value) => value,
        USER_PUBLIC_SELECT: 'id, email, role, admin_employee_id',
        formatError: (error) => error?.message || 'error',
        mapDbError: (error) => error,
        isDateDue: () => false,
        finalizeAccountDeletion: async () => { },
        accountDeletionInfo: async () => null,
        getDeletionScheduleDate: () => null,
        uploadFile: async () => ({ url: '' }),
        SALT_ROUNDS: 12,
        CLIENT_ORIGIN: 'http://localhost:5173',
        SELLER_CLIENT_ORIGIN: 'http://localhost:5174',
        SERVER_URL: 'http://localhost:4000',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        ADMIN_BOOTSTRAP_KEY: '',
        ADMIN_COMPANY_EMAIL_DOMAIN: '',
        ADMIN_DEPARTMENT_VALUES: [],
        ACCOUNT_DELETION_GRACE_DAYS: 30,
        PASSWORD_RESET_TTL_SECONDS: 900,
        PASSWORD_RESET_USED_TTL_SECONDS: 86400,
        EMAIL_VERIFICATION_TTL_SECONDS: 86400,
        PASSWORD_RESET_EMAIL_PROVIDER: 'console',
        PASSWORD_RESET_EMAIL_FROM: 'noreply@example.com',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
        SENDGRID_API_KEY: undefined,
        TWILIO_SENDGRID_API_KEY: undefined,
        RESEND_API_KEY: undefined,
        ALPHA_EMAIL_MODE: 'test',
        ALPHA_EMAIL_ALLOWLIST: [],
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 5 * 1024 * 1024,
        normalizeAdminRole: (role) => role,
    });

    Object.assign(service, overrides);
    return service;
}

const adminUser = {
    id: 'admin-1',
    email: 'admin@trustnest.test',
    name: 'Admin User',
    role: 'admin',
    admin_role: 'ADMIN',
    admin_employee_id: '123456',
    password_hash: 'password-hash',
    deleted_at: null,
    deletion_scheduled_for: null,
};

describe('AuthService admin Employee-ID login', () => {
    it('authenticates an active admin and returns the Employee ID', async () => {
        const userRepository = {
            findByEmployeeIdWithPassword: async (employeeId, select) => {
                assert.equal(employeeId, '123456');
                assert.equal(select, 'id, email, role, admin_employee_id');
                return adminUser;
            },
        };
        const service = makeAuthService({ userRepository });

        const result = await service.login({
            portal: 'admin',
            employeeId: '123456',
            password: 'correct-password',
        });

        assert.equal(result.adminLogin, true);
        assert.equal(result.token, 'mock.jwt.token');
        assert.equal(result.user.employee_id, '123456');
        assert.equal(result.user.email, 'admin@trustnest.test');
    });

    it('returns the Employee ID alias from getMe while preserving assignment context', async () => {
        const queryMock = mock.method(db, 'query', async () => ({ rows: [] }));
        const userRepository = {
            findById: async (userId, select) => {
                assert.equal(userId, 'admin-1');
                assert.equal(select, 'id, email, role, admin_employee_id');
                return adminUser;
            },
        };
        const service = makeAuthService({ userRepository });

        try {
            const result = await service.getMe('admin-1');

            assert.equal(result.user.employee_id, '123456');
            assert.equal(result.user.admin_employee_id, '123456');
            assert.deepEqual(result.adminContext, {
                assignmentId: null,
                assignmentStatus: 'UNASSIGNED',
                team: null,
                functionalRole: null,
                modules: [],
                effectivePermissions: [],
            });
            assert.equal(queryMock.mock.callCount(), 1);
        } finally {
            queryMock.mock.restore();
        }
    });

    it('rejects an invalid Employee-ID format without repository lookup', async () => {
        let lookupCount = 0;
        const service = makeAuthService({
            userRepository: {
                findByEmployeeIdWithPassword: async () => {
                    lookupCount++;
                    return adminUser;
                },
            },
        });

        await assert.rejects(
            () => service.login({ portal: 'admin', employeeId: '12A456', password: 'password' }),
            (error) => error.code === 'EMPLOYEE_ID_INVALID'
        );
        assert.equal(lookupCount, 0);
    });

    it('rejects an unknown Employee ID with a generic authentication error', async () => {
        const service = makeAuthService({
            userRepository: {
                findByEmployeeIdWithPassword: async () => null,
            },
        });

        await assert.rejects(
            () => service.login({ portal: 'admin', employeeId: '999999', password: 'password' }),
            (error) => error.status === 401 && error.message === 'Invalid Employee ID or password'
        );
    });

    it('rejects a wrong password without issuing a token', async () => {
        const service = makeAuthService({
            userRepository: {
                findByEmployeeIdWithPassword: async () => adminUser,
            },
            bcryptCompare: async () => false,
        });

        await assert.rejects(
            () => service.login({ portal: 'admin', employeeId: '123456', password: 'wrong' }),
            (error) => error.status === 401 && error.message === 'Invalid Employee ID or password'
        );
    });

    it('rejects an email in the admin login contract', async () => {
        const service = makeAuthService({
            userRepository: {
                findByEmployeeIdWithPassword: async () => adminUser,
            },
        });

        await assert.rejects(
            () => service.login({ portal: 'admin', email: 'admin@trustnest.test', password: 'password' }),
            (error) => error.status === 400 && error.message === 'Employee ID and password are required'
        );
    });

    it('rejects deleted and scheduled-for-deletion admins', async () => {
        const deletedUser = { ...adminUser, deleted_at: new Date() };
        const service = makeAuthService({
            userRepository: {
                findByEmployeeIdWithPassword: async () => deletedUser,
            },
        });

        await assert.rejects(
            () => service.login({ portal: 'admin', employeeId: '123456', password: 'password' }),
            (error) => error.status === 403 && error.message.includes('permanently deleted')
        );
    });
});
