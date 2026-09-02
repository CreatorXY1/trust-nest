import { describe, expect, it, vi, afterEach } from 'vitest';
import { createPrivateEvidenceStorage } from '../../../backend/src/storage/privateEvidenceStorage.cjs';
import { BuyerService, BuyerServiceError } from '../../../backend/src/services/BuyerService.cjs';
import { DisputeService } from '../../../backend/src/services/DisputeService.cjs';
import { AuthService } from '../../../backend/src/services/AuthService.cjs';

afterEach(() => {
    vi.restoreAllMocks();
});

function createAuthService({ mode = 'disabled', allowlist = [], provider = 'sendgrid' } = {}) {
    return new AuthService({
        userRepository: {},
        bcrypt: {},
        crypto: {},
        uuid: vi.fn(),
        redis: {},
        signToken: vi.fn(),
        normalizeEmail: (value) => String(value).trim().toLowerCase(),
        hashResetToken: vi.fn(),
        resetTokenKey: vi.fn(),
        resetUserKey: vi.fn(),
        resetUsedKey: vi.fn(),
        sanitizeText: (value) => String(value ?? ''),
        USER_PUBLIC_SELECT: '*',
        formatError: (error) => error?.message ?? 'error',
        mapDbError: (error) => error,
        isDateDue: vi.fn(() => false),
        finalizeAccountDeletion: vi.fn(),
        accountDeletionInfo: vi.fn(),
        getDeletionScheduleDate: vi.fn(),
        uploadFile: vi.fn(),
        SALT_ROUNDS: 12,
        CLIENT_ORIGIN: 'http://localhost:5173',
        SERVER_URL: 'http://localhost:4000',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        ADMIN_BOOTSTRAP_KEY: '',
        ADMIN_COMPANY_EMAIL_DOMAIN: '',
        ADMIN_DEPARTMENT_VALUES: [],
        ACCOUNT_DELETION_GRACE_DAYS: 30,
        PASSWORD_RESET_TTL_SECONDS: 900,
        PASSWORD_RESET_USED_TTL_SECONDS: 86400,
        PASSWORD_RESET_EMAIL_PROVIDER: provider,
        PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
        PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
        SENDGRID_API_KEY: 'synthetic-sendgrid-key',
        TWILIO_SENDGRID_API_KEY: '',
        RESEND_API_KEY: '',
        ALPHA_EMAIL_MODE: mode,
        ALPHA_EMAIL_ALLOWLIST: allowlist,
        PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
        normalizeAdminRole: (value) => value,
    });
}

describe('P1.5.2 private evidence storage boundary', () => {
    it('uses an explicitly private S3 object request when private mode is enabled', async () => {
        const upload = vi.fn(() => ({ promise: async () => ({}) }));
        const getObject = vi.fn(() => ({ promise: async () => ({ Body: Buffer.from('private') }) }));
        const storage = createPrivateEvidenceStorage({
            mode: 's3-private',
            bucket: 'synthetic-private-bucket',
            createClient: () => ({ upload, getObject }),
        });

        await storage.upload({ buffer: Buffer.from('synthetic'), mimetype: 'application/pdf', key: 'disputes/d-1/e-1' });
        expect(upload).toHaveBeenCalledWith(expect.objectContaining({
            Bucket: 'synthetic-private-bucket',
            Key: 'disputes/d-1/e-1',
            ACL: 'private',
            ServerSideEncryption: 'AES256',
        }));
    });

    it('fails closed without private storage and does not construct an upload client', async () => {
        const createClient = vi.fn();
        const storage = createPrivateEvidenceStorage({ mode: 'disabled', createClient });

        await expect(storage.upload({
            buffer: Buffer.from('synthetic evidence'),
            mimetype: 'application/pdf',
            key: 'disputes/synthetic/file.pdf',
        })).rejects.toMatchObject({
            status: 503,
            code: 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE',
        });
        expect(createClient).not.toHaveBeenCalled();
    });

    it('does not persist buyer evidence or produce a public URL when storage is unavailable', async () => {
        const insertEvidenceFile = vi.fn();
        const service = new BuyerService({
            buyerRepository: {
                findBuyerOrder: vi.fn(async () => ({ id: 'order-1', buyer_id: 'buyer-1' })),
                insertEvidenceFile,
            },
            uuid: vi.fn()
                .mockReturnValueOnce('evidence-1')
                .mockReturnValueOnce('key-1'),
            uploadSensitiveFile: async () => {
                const error = new Error('private storage disabled');
                error.status = 503;
                throw error;
            },
        });

        await expect(service.uploadEvidence({
            orderId: 'order-1',
            userId: 'buyer-1',
            file: { buffer: Buffer.from('synthetic'), mimetype: 'image/png' },
        })).rejects.toMatchObject({
            status: 503,
            message: 'Private evidence storage is unavailable; evidence uploads are disabled.',
        });
        expect(insertEvidenceFile).not.toHaveBeenCalled();
    });

    it('authorizes buyer evidence retrieval before reading the private object', async () => {
        const downloadSensitiveFile = vi.fn(async () => ({
            Body: Buffer.from('private evidence'),
            ContentType: 'application/pdf',
        }));
        const repository = {
            findBuyerOrder: vi.fn(async (_orderId, userId) => (
                userId === 'buyer-1' ? { id: 'order-1', buyer_id: 'buyer-1' } : null
            )),
            getEvidenceFile: vi.fn(async () => ({ id: 'evidence-1', s3_key: 'evidence/order-1/evidence-1', file_type: 'image' })),
        };
        const service = new BuyerService({
            buyerRepository: repository,
            uuid: vi.fn(),
            downloadSensitiveFile,
        });

        await expect(service.getEvidenceFile({
            orderId: 'order-1',
            evidenceId: 'evidence-1',
            userId: 'attacker-1',
        })).rejects.toMatchObject({ status: 404 });
        expect(downloadSensitiveFile).not.toHaveBeenCalled();

        await expect(service.getEvidenceFile({
            orderId: 'order-1',
            evidenceId: 'evidence-1',
            userId: 'buyer-1',
        })).resolves.toMatchObject({ contentType: 'application/pdf' });
        expect(downloadSensitiveFile).toHaveBeenCalledWith('evidence/order-1/evidence-1');
    });

    it('authorizes dispute evidence retrieval for a participant and rejects another user', async () => {
        const downloadSensitiveFile = vi.fn(async () => ({
            Body: Buffer.from('private dispute evidence'),
            ContentType: 'image/png',
        }));
        const repository = {
            findDisputeAccess: vi.fn(async (_client, _disputeId, userId) => (
                userId === 'buyer-1' ? { id: 'dispute-1' } : null
            )),
            getEvidenceById: vi.fn(async () => ({ id: 'evidence-1', s3_key: 'disputes/dispute-1/evidence-1', file_type: 'image/png' })),
        };
        const service = new DisputeService({
            disputeRepository: repository,
            uploadFile: vi.fn(),
            downloadSensitiveFile,
            uuid: vi.fn(),
            io: { to: vi.fn() },
        });

        await expect(service.getEvidenceFile({
            disputeId: 'dispute-1',
            evidenceId: 'evidence-1',
            userId: 'attacker-1',
            role: 'buyer',
        })).rejects.toMatchObject({ status: 404 });
        expect(downloadSensitiveFile).not.toHaveBeenCalled();

        await expect(service.getEvidenceFile({
            disputeId: 'dispute-1',
            evidenceId: 'evidence-1',
            userId: 'buyer-1',
            role: 'buyer',
        })).resolves.toMatchObject({ contentType: 'image/png' });
    });
});

describe('P1.5.2 Alpha email safety boundary', () => {
    it('defaults to console mode so password resets do not fail closed when no alpha config is set', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = new AuthService({
            userRepository: {},
            bcrypt: {},
            crypto: {},
            uuid: vi.fn(),
            redis: {},
            signToken: vi.fn(),
            normalizeEmail: (value) => String(value).trim().toLowerCase(),
            hashResetToken: vi.fn(),
            resetTokenKey: vi.fn(),
            resetUserKey: vi.fn(),
            resetUsedKey: vi.fn(),
            sanitizeText: (value) => String(value ?? ''),
            USER_PUBLIC_SELECT: '*',
            formatError: (error) => error?.message ?? 'error',
            mapDbError: (error) => error,
            isDateDue: vi.fn(() => false),
            finalizeAccountDeletion: vi.fn(),
            accountDeletionInfo: vi.fn(),
            getDeletionScheduleDate: vi.fn(),
            uploadFile: vi.fn(),
            SALT_ROUNDS: 12,
            CLIENT_ORIGIN: 'http://localhost:5173',
            SERVER_URL: 'http://localhost:4000',
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            ADMIN_BOOTSTRAP_KEY: '',
            ADMIN_COMPANY_EMAIL_DOMAIN: '',
            ADMIN_DEPARTMENT_VALUES: [],
            ACCOUNT_DELETION_GRACE_DAYS: 30,
            PASSWORD_RESET_TTL_SECONDS: 900,
            PASSWORD_RESET_USED_TTL_SECONDS: 86400,
            PASSWORD_RESET_EMAIL_PROVIDER: 'sendgrid',
            PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
            SENDGRID_API_KEY: 'synthetic-sendgrid-key',
            TWILIO_SENDGRID_API_KEY: '',
            RESEND_API_KEY: '',
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
            normalizeAdminRole: (value) => value,
        });

        await expect(service._sendPasswordResetEmail({
            email: 'buyer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toEqual({ provider: 'console' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('console-only mode never invokes an external provider, even when SendGrid is configured', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({ mode: 'console', provider: 'sendgrid' });

        await expect(service._sendPasswordResetEmail({
            email: 'buyer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toEqual({ provider: 'console' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('allowlisted recipients can use a mocked provider', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => null },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'allowlist',
            allowlist: ['approved@example.invalid'],
            provider: 'sendgrid',
        });

        await expect(service._sendPasswordResetEmail({
            email: 'Approved@Example.Invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toMatchObject({ provider: 'sendgrid' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(JSON.parse(fetchMock.mock.calls[0][0] ? fetchMock.mock.calls[0][1].body : '{}').personalizations[0].to[0].email)
            .toBe('approved@example.invalid');
    });

    it('live mode allows external delivery without an allowlist', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => 'synthetic-message-id' },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'live',
            provider: 'sendgrid',
        });

        await expect(service._sendPasswordResetEmail({
            email: 'customer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toMatchObject({ provider: 'sendgrid', messageId: 'synthetic-message-id' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('production mode allows external delivery without an allowlist', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => 'synthetic-prod-message-id' },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'production',
            provider: 'sendgrid',
        });

        await expect(service._sendPasswordResetEmail({
            email: 'customer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toMatchObject({ provider: 'sendgrid', messageId: 'synthetic-prod-message-id' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects disallowed, missing-allowlist, malformed, and unknown-mode recipients without provider calls', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        await expect(createAuthService({
            mode: 'allowlist',
            allowlist: ['approved@example.invalid'],
        })._sendPasswordResetEmail({
            email: 'other@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow('not allowlisted');

        await expect(createAuthService({ mode: 'allowlist' })._sendPasswordResetEmail({
            email: 'approved@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow('allowlist is required');

        await expect(createAuthService({ mode: 'allowlist', allowlist: ['approved@example.invalid'] })._sendPasswordResetEmail({
            email: 'malformed-recipient',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow('recipient is invalid');

        await expect(createAuthService({ mode: 'disabled', provider: 'sendgrid' })._sendPasswordResetEmail({
            email: 'approved@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow('disabled');

        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('P1.5.2 Alpha email verification safety boundary', () => {
    it('defaults to console mode so email verification does not fail closed when no alpha config is set', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = new AuthService({
            userRepository: {},
            bcrypt: {},
            crypto: {},
            uuid: vi.fn(),
            redis: {},
            signToken: vi.fn(),
            normalizeEmail: (value) => String(value).trim().toLowerCase(),
            hashResetToken: vi.fn(),
            resetTokenKey: vi.fn(),
            resetUserKey: vi.fn(),
            resetUsedKey: vi.fn(),
            sanitizeText: (value) => String(value ?? ''),
            USER_PUBLIC_SELECT: '*',
            formatError: (error) => error?.message ?? 'error',
            mapDbError: (error) => error,
            isDateDue: vi.fn(() => false),
            finalizeAccountDeletion: vi.fn(),
            accountDeletionInfo: vi.fn(),
            getDeletionScheduleDate: vi.fn(),
            uploadFile: vi.fn(),
            SALT_ROUNDS: 12,
            CLIENT_ORIGIN: 'http://localhost:5173',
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
            PASSWORD_RESET_EMAIL_PROVIDER: 'sendgrid',
            PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
            SENDGRID_API_KEY: 'synthetic-sendgrid-key',
            TWILIO_SENDGRID_API_KEY: '',
            RESEND_API_KEY: '',
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
            normalizeAdminRole: (value) => value,
        });

        await expect(service._sendEmailVerificationEmail({
            email: 'buyer@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).resolves.toEqual({ provider: 'console' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('console-only mode never invokes an external provider for email verification', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({ mode: 'console', provider: 'sendgrid' });

        await expect(service._sendEmailVerificationEmail({
            email: 'buyer@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).resolves.toEqual({ provider: 'console' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('allowlisted recipients can receive email verification via mocked provider', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => null },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'allowlist',
            allowlist: ['approved@example.invalid'],
            provider: 'sendgrid',
        });

        await expect(service._sendEmailVerificationEmail({
            email: 'Approved@Example.Invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).resolves.toMatchObject({ provider: 'sendgrid' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('live mode allows email verification external delivery without an allowlist', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => 'synthetic-verification-message-id' },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'live',
            provider: 'sendgrid',
        });

        await expect(service._sendEmailVerificationEmail({
            email: 'customer@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).resolves.toMatchObject({ provider: 'sendgrid', messageId: 'synthetic-verification-message-id' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('production mode allows email verification external delivery without an allowlist', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            headers: { get: () => 'synthetic-prod-verification-id' },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({
            mode: 'production',
            provider: 'sendgrid',
        });

        await expect(service._sendEmailVerificationEmail({
            email: 'customer@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).resolves.toMatchObject({ provider: 'sendgrid', messageId: 'synthetic-prod-verification-id' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects disallowed, malformed, and unknown-mode email verification recipients without provider calls', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        await expect(createAuthService({
            mode: 'allowlist',
            allowlist: ['approved@example.invalid'],
        })._sendEmailVerificationEmail({
            email: 'other@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).rejects.toThrow('not allowlisted');

        await expect(createAuthService({ mode: 'allowlist', allowlist: ['approved@example.invalid'] })._sendEmailVerificationEmail({
            email: 'malformed-recipient',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).rejects.toThrow('recipient is invalid');

        await expect(createAuthService({ mode: 'disabled', provider: 'sendgrid' })._sendEmailVerificationEmail({
            email: 'approved@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).rejects.toThrow('disabled');

        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('P1.5.2 provider-mode mismatch guard (_assertExternalDeliveryConfigured)', () => {
    it('throws a descriptive config error when live mode is set but provider is still "console"', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({ mode: 'live', provider: 'console' });

        await expect(service._sendPasswordResetEmail({
            email: 'buyer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow(/PASSWORD_RESET_EMAIL_PROVIDER.*console.*no external provider/i);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('throws a descriptive config error when production mode is set but provider is "console"', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = createAuthService({ mode: 'production', provider: 'console' });

        await expect(service._sendEmailVerificationEmail({
            email: 'buyer@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        })).rejects.toThrow(/PASSWORD_RESET_EMAIL_PROVIDER.*console.*no external provider/i);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('throws a descriptive config error when allowlist mode is set but provider is "console"', async () => {
        const service = createAuthService({ mode: 'allowlist', allowlist: ['approved@example.invalid'], provider: 'console' });

        await expect(service._sendPasswordResetEmail({
            email: 'approved@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow(/PASSWORD_RESET_EMAIL_PROVIDER.*console.*no external provider/i);
    });

    it('does NOT throw a mismatch error in console mode — console provider + console mode is always valid', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        // console mode short-circuits before _assertExternalDeliveryConfigured is reached
        const service = createAuthService({ mode: 'console', provider: 'console' });

        await expect(service._sendPasswordResetEmail({
            email: 'buyer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).resolves.toEqual({ provider: 'console' });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('P1.5.2 Resend provider path', () => {
    it('password reset uses Resend API when provider is "resend" and mode is live', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({ id: 'resend-msg-id-1' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = new AuthService({
            userRepository: {},
            bcrypt: {},
            crypto: {},
            uuid: vi.fn(),
            redis: {},
            signToken: vi.fn(),
            normalizeEmail: (v) => String(v).trim().toLowerCase(),
            hashResetToken: vi.fn(),
            resetTokenKey: vi.fn(),
            resetUserKey: vi.fn(),
            resetUsedKey: vi.fn(),
            sanitizeText: (v) => String(v ?? ''),
            USER_PUBLIC_SELECT: '*',
            formatError: (e) => e?.message ?? 'error',
            mapDbError: (e) => e,
            isDateDue: vi.fn(() => false),
            finalizeAccountDeletion: vi.fn(),
            accountDeletionInfo: vi.fn(),
            getDeletionScheduleDate: vi.fn(),
            uploadFile: vi.fn(),
            SALT_ROUNDS: 12,
            CLIENT_ORIGIN: 'http://localhost:5173',
            SERVER_URL: 'http://localhost:4000',
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            ADMIN_BOOTSTRAP_KEY: '',
            ADMIN_COMPANY_EMAIL_DOMAIN: '',
            ADMIN_DEPARTMENT_VALUES: [],
            ACCOUNT_DELETION_GRACE_DAYS: 30,
            PASSWORD_RESET_TTL_SECONDS: 900,
            PASSWORD_RESET_USED_TTL_SECONDS: 86400,
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
            SENDGRID_API_KEY: '',
            TWILIO_SENDGRID_API_KEY: '',
            RESEND_API_KEY: 're_synthetic_key',
            ALPHA_EMAIL_MODE: 'live',
            ALPHA_EMAIL_ALLOWLIST: [],
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
            normalizeAdminRole: (v) => v,
        });

        const result = await service._sendPasswordResetEmail({
            email: 'customer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        });
        expect(result).toMatchObject({ provider: 'resend', messageId: 'resend-msg-id-1' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, opts] = fetchMock.mock.calls[0];
        expect(url).toBe('https://api.resend.com/emails');
        expect(opts.headers.Authorization).toBe('Bearer re_synthetic_key');
        const body = JSON.parse(opts.body);
        expect(body.to).toEqual(['customer@example.invalid']);
    });

    it('email verification uses Resend API when provider is "resend" and mode is live', async () => {
        const fetchMock = vi.fn(async () => ({
            ok: true,
            json: async () => ({ id: 'resend-verify-id-1' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        const service = new AuthService({
            userRepository: {},
            bcrypt: {},
            crypto: {},
            uuid: vi.fn(),
            redis: {},
            signToken: vi.fn(),
            normalizeEmail: (v) => String(v).trim().toLowerCase(),
            hashResetToken: vi.fn(),
            resetTokenKey: vi.fn(),
            resetUserKey: vi.fn(),
            resetUsedKey: vi.fn(),
            sanitizeText: (v) => String(v ?? ''),
            USER_PUBLIC_SELECT: '*',
            formatError: (e) => e?.message ?? 'error',
            mapDbError: (e) => e,
            isDateDue: vi.fn(() => false),
            finalizeAccountDeletion: vi.fn(),
            accountDeletionInfo: vi.fn(),
            getDeletionScheduleDate: vi.fn(),
            uploadFile: vi.fn(),
            SALT_ROUNDS: 12,
            CLIENT_ORIGIN: 'http://localhost:5173',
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
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
            SENDGRID_API_KEY: '',
            TWILIO_SENDGRID_API_KEY: '',
            RESEND_API_KEY: 're_synthetic_key',
            ALPHA_EMAIL_MODE: 'live',
            ALPHA_EMAIL_ALLOWLIST: [],
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
            normalizeAdminRole: (v) => v,
        });

        const result = await service._sendEmailVerificationEmail({
            email: 'seller@example.invalid',
            verificationUrl: 'http://localhost/verify-email?token=synthetic',
            expiresSeconds: 86400,
        });
        expect(result).toMatchObject({ provider: 'resend', messageId: 'resend-verify-id-1' });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, opts] = fetchMock.mock.calls[0];
        expect(url).toBe('https://api.resend.com/emails');
        const body = JSON.parse(opts.body);
        expect(body.to).toEqual(['seller@example.invalid']);
    });

    it('throws RESEND_API_KEY required error when provider is resend but key is missing', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const service = new AuthService({
            userRepository: {},
            bcrypt: {},
            crypto: {},
            uuid: vi.fn(),
            redis: {},
            signToken: vi.fn(),
            normalizeEmail: (v) => String(v).trim().toLowerCase(),
            hashResetToken: vi.fn(),
            resetTokenKey: vi.fn(),
            resetUserKey: vi.fn(),
            resetUsedKey: vi.fn(),
            sanitizeText: (v) => String(v ?? ''),
            USER_PUBLIC_SELECT: '*',
            formatError: (e) => e?.message ?? 'error',
            mapDbError: (e) => e,
            isDateDue: vi.fn(() => false),
            finalizeAccountDeletion: vi.fn(),
            accountDeletionInfo: vi.fn(),
            getDeletionScheduleDate: vi.fn(),
            uploadFile: vi.fn(),
            SALT_ROUNDS: 12,
            CLIENT_ORIGIN: 'http://localhost:5173',
            SERVER_URL: 'http://localhost:4000',
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            ADMIN_BOOTSTRAP_KEY: '',
            ADMIN_COMPANY_EMAIL_DOMAIN: '',
            ADMIN_DEPARTMENT_VALUES: [],
            ACCOUNT_DELETION_GRACE_DAYS: 30,
            PASSWORD_RESET_TTL_SECONDS: 900,
            PASSWORD_RESET_USED_TTL_SECONDS: 86400,
            PASSWORD_RESET_EMAIL_PROVIDER: 'resend',
            PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
            PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest Test',
            SENDGRID_API_KEY: '',
            TWILIO_SENDGRID_API_KEY: '',
            RESEND_API_KEY: '',  // intentionally missing
            ALPHA_EMAIL_MODE: 'live',
            ALPHA_EMAIL_ALLOWLIST: [],
            PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
            normalizeAdminRole: (v) => v,
        });

        await expect(service._sendPasswordResetEmail({
            email: 'customer@example.invalid',
            resetUrl: 'http://localhost/reset-password?token=synthetic',
            expiresSeconds: 900,
        })).rejects.toThrow('RESEND_API_KEY is required');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('_formatProviderError includes Resend domain-not-verified action hint for 403', () => {
        const service = createAuthService({ mode: 'live', provider: 'resend' });
        const formatted = service._formatProviderError('Resend', 403, JSON.stringify({ message: 'The domain is not verified' }));
        expect(formatted).toMatch(/Resend sending domain is not verified/);
        expect(formatted).toMatch(/resend\.com\/domains/);
    });

    it('_formatProviderError includes Resend invalid-key action hint for 401', () => {
        const service = createAuthService({ mode: 'live', provider: 'resend' });
        const formatted = service._formatProviderError('Resend', 401, JSON.stringify({ message: 'API key is invalid' }));
        expect(formatted).toMatch(/RESEND_API_KEY is valid and not expired/);
        expect(formatted).toMatch(/resend\.com\/api-keys/);
    });
});
