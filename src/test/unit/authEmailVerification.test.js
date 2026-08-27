import { describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { AuthService } from '../../../backend/src/services/AuthService.cjs';

function createRedis() {
  const values = new Map();
  return {
    get: vi.fn(async (key) => values.get(key) ?? null),
    getdel: vi.fn(async (key) => {
      const value = values.get(key) ?? null;
      values.delete(key);
      return value;
    }),
    setex: vi.fn(async (key, _ttl, value) => { values.set(key, value); return 'OK'; }),
    del: vi.fn(async (key) => { values.delete(key); return 1; }),
  };
}

function createService() {
  const redis = createRedis();
  const userRepository = {
    findById: vi.fn(async () => ({ id: 'seller-1', role: 'seller', email: 'seller@example.com', email_verification_status: 'PENDING', email_verified_at: null })),
    markEmailVerified: vi.fn(async () => ({ id: 'seller-1', role: 'seller', email_verification_status: 'VERIFIED' })),
  };
  const service = new AuthService({
    userRepository,
    bcrypt: {},
    crypto,
    uuid: vi.fn(),
    redis,
    signToken: vi.fn(),
    normalizeEmail: (value) => String(value).trim().toLowerCase(),
    hashResetToken: (value) => crypto.createHash('sha256').update(String(value)).digest('hex'),
    resetTokenKey: vi.fn(), resetUserKey: vi.fn(), resetUsedKey: vi.fn(),
    sanitizeText: (value) => String(value ?? ''),
    USER_PUBLIC_SELECT: '*',
    formatError: (error) => error?.message ?? 'error',
    mapDbError: (error) => error,
    isDateDue: vi.fn(() => false), finalizeAccountDeletion: vi.fn(), accountDeletionInfo: vi.fn(), getDeletionScheduleDate: vi.fn(), uploadFile: vi.fn(),
    SALT_ROUNDS: 12, CLIENT_ORIGIN: 'http://localhost:5173', SELLER_CLIENT_ORIGIN: 'http://localhost:5174', SERVER_URL: 'http://localhost:4000',
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', ADMIN_BOOTSTRAP_KEY: '', ADMIN_COMPANY_EMAIL_DOMAIN: '', ADMIN_DEPARTMENT_VALUES: [],
    ACCOUNT_DELETION_GRACE_DAYS: 30, PASSWORD_RESET_TTL_SECONDS: 900, PASSWORD_RESET_USED_TTL_SECONDS: 86400,
    EMAIL_VERIFICATION_TTL_SECONDS: 3600, PASSWORD_RESET_EMAIL_PROVIDER: 'console', PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid', PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
    SENDGRID_API_KEY: '', TWILIO_SENDGRID_API_KEY: '', RESEND_API_KEY: '', ALPHA_EMAIL_MODE: 'console', ALPHA_EMAIL_ALLOWLIST: [], PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 1,
    normalizeAdminRole: (value) => value,
  });
  return { service, redis, userRepository };
}

describe('seller email verification', () => {
  it('issues a development link, verifies it once, and rejects replay', async () => {
    const { service, redis, userRepository } = createService();
    const issued = await service.requestEmailVerification('seller-1');
    const token = new URL(issued.verificationUrl).searchParams.get('token');

    expect(issued.verified).toBe(false);
    expect(token).toHaveLength(64);
    expect(JSON.stringify([...redis.setex.mock.calls])).not.toContain(token);

    await expect(service.verifyEmail(token)).resolves.toMatchObject({ verified: true });
    expect(userRepository.markEmailVerified).toHaveBeenCalledWith('seller-1', '*');
    await expect(service.verifyEmail(token)).rejects.toMatchObject({ status: 400 });
  });
});
