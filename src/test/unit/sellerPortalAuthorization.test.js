import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { BusinessRepository } from '../../../backend/src/repositories/BusinessRepository.cjs';
import { AuthService } from '../../../backend/src/services/AuthService.cjs';
import {
  SellerMembershipService,
  SellerMembershipError,
} from '../../../backend/src/services/SellerMembershipService.cjs';
import { AuthController } from '../../../backend/src/controllers/AuthController.cjs';
import { categorizeGoogleOAuthError } from '../../../backend/src/utils/authHelpers.cjs';

afterEach(() => {
  vi.restoreAllMocks();
});

const sanitizeText = (value) => {
  const text = String(value ?? '').trim();
  return text || null;
};

function membershipRow(overrides = {}) {
  return {
    membership_id: 'membership-1',
    user_id: 'employee-1',
    business_id: 'business-1',
    membership_status: 'ACTIVE',
    membership_role: 'MANAGER',
    company_email: 'employee@abchardware.ph',
    business_display_name: 'ABC Hardware',
    business_legal_name: 'ABC Hardware Inc.',
    business_status: 'ACTIVE',
    stored_business_verification_status: 'VERIFIED',
    migration_status: 'READY',
    seller_account_id: 'owner-1',
    seller_account_email: 'owner@abchardware.ph',
    seller_account_role: 'seller',
    seller_account_type: 'business',
    seller_can_sell: true,
    seller_onboarding_step: 5,
    seller_onboarding_completed: true,
    seller_business_type: 'company',
    seller_store_name: 'ABC Hardware',
    seller_business_address: 'Davao City',
    seller_business_city: 'Davao City',
    seller_business_country: 'Philippines',
    seller_government_id_number: 'GOV-1',
    seller_business_registration_number: 'SEC-1',
    seller_tax_identification_number: 'TIN-1',
    seller_payout_method: 'Bank',
    seller_payout_account: 'account-1',
    seller_preferred_currency: 'PHP',
    seller_verification_status: 'VERIFIED',
    seller_deleted_at: null,
    membership_created_at: '2026-08-26T00:00:00.000Z',
    ...overrides,
  };
}

function createAuthService(overrides = {}) {
  const {
    businessRepository: businessRepositoryOverrides = {},
    userRepository: userRepositoryOverrides = {},
    redis: redisOverrides = {},
    sellerMembershipService: sellerMembershipServiceOverride,
    ...serviceOverrides
  } = overrides;
  const businessRepository = {
    findActiveMembershipsForUser: vi.fn(async () => []),
    findSellerIdentityByEmail: vi.fn(async () => ({ memberships: [], invitations: [] })),
    findPendingInvitationByTokenHash: vi.fn(async () => null),
    acceptInvitation: vi.fn(async () => ({ id: 'invitation-1' })),
    findMembershipByBusinessAndEmail: vi.fn(async () => null),
    withTransaction: async (work) => work({}),
    ...businessRepositoryOverrides,
  };
  const userRepository = {
    withTransaction: vi.fn(async (work) => work({})),
    findByEmailForOAuth: vi.fn(async () => null),
    createGoogleUser: vi.fn(async (data) => ({
      ...data,
      avatar_url: null,
      seller_can_sell: false,
      seller_type: 'business',
    })),
    findById: vi.fn(async () => null),
    updateProfilePicture: vi.fn(async () => undefined),
    ...userRepositoryOverrides,
  };
  const redis = {
    setex: vi.fn(async () => 'OK'),
    get: vi.fn(async () => null),
    del: vi.fn(async () => 1),
    ...redisOverrides,
  };
  const service = new AuthService({
    userRepository,
    bcrypt: {},
    crypto,
    uuid: vi.fn(() => 'new-user'),
    redis,
    signToken: vi.fn(() => 'seller-token'),
    normalizeEmail: (value) => String(value ?? '').trim().toLowerCase(),
    hashResetToken: vi.fn(),
    resetTokenKey: vi.fn(),
    resetUserKey: vi.fn(),
    resetUsedKey: vi.fn(),
    sanitizeText,
    USER_PUBLIC_SELECT: '*',
    formatError: (error) => error?.message ?? 'error',
    mapDbError: (error) => error,
    isDateDue: vi.fn(() => false),
    finalizeAccountDeletion: vi.fn(),
    accountDeletionInfo: vi.fn(),
    getDeletionScheduleDate: vi.fn(),
    uploadFile: vi.fn(),
    SALT_ROUNDS: 10,
    CLIENT_ORIGIN: 'http://localhost:5173',
    SELLER_CLIENT_ORIGIN: 'http://localhost:5174',
    SERVER_URL: 'http://localhost:4000',
    GOOGLE_CLIENT_ID: 'google-client-id',
    GOOGLE_CLIENT_SECRET: '<your-google-client-secret>',
    ADMIN_BOOTSTRAP_KEY: '',
    ADMIN_COMPANY_EMAIL_DOMAIN: '',
    ADMIN_DEPARTMENT_VALUES: [],
    ACCOUNT_DELETION_GRACE_DAYS: 30,
    PASSWORD_RESET_TTL_SECONDS: 900,
    PASSWORD_RESET_USED_TTL_SECONDS: 86400,
    PASSWORD_RESET_EMAIL_PROVIDER: 'console',
    PASSWORD_RESET_EMAIL_FROM: 'no-reply@example.invalid',
    PASSWORD_RESET_EMAIL_FROM_NAME: 'TrustNest',
    SENDGRID_API_KEY: '',
    TWILIO_SENDGRID_API_KEY: '',
    RESEND_API_KEY: '',
    ALPHA_EMAIL_MODE: 'disabled',
    ALPHA_EMAIL_ALLOWLIST: [],
    PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 6 * 1024 * 1024,
    normalizeAdminRole: (value) => value,
    businessRepository,
    sellerMembershipService: sellerMembershipServiceOverride ?? new SellerMembershipService({ businessRepository }),
    ...serviceOverrides,
  });
  return { service, businessRepository, userRepository, redis };
}

describe('Seller business membership authorization', () => {
  it('selects the only active membership without requiring a business picker', async () => {
    const row = membershipRow({ membership_role: 'OWNER' });
    const businessRepository = {
      findActiveMembershipsForUser: vi.fn(async () => [row]),
    };
    const service = new SellerMembershipService({ businessRepository });

    const state = await service.getState('owner-1');

    expect(state.requiresBusinessSelection).toBe(false);
    expect(state.context.business_id).toBe('business-1');
    expect(state.publicContext).toMatchObject({
      businessId: 'business-1',
      membershipRole: 'OWNER',
      business: { displayName: 'ABC Hardware', verificationStatus: 'VERIFIED' },
    });
  });

  it('returns only authorized memberships for multi-business selection', async () => {
    const first = membershipRow({ business_id: 'business-1', business_display_name: 'ABC Hardware' });
    const second = membershipRow({
      membership_id: 'membership-2',
      business_id: 'business-2',
      business_display_name: 'XYZ Home Supply',
      membership_role: 'STAFF',
      company_email: 'employee@xyzsupply.ph',
    });
    const service = new SellerMembershipService({
      businessRepository: { findActiveMembershipsForUser: vi.fn(async () => [first, second]) },
    });

    const state = await service.getState('employee-1');

    expect(state.requiresBusinessSelection).toBe(true);
    expect(state.publicContext.memberships.map((item) => item.businessId)).toEqual([
      'business-1',
      'business-2',
    ]);
    await expect(service.getState('employee-1', 'business-not-authorized')).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.getState('employee-1', 'business-not-authorized')).rejects.toBeInstanceOf(SellerMembershipError);
  });

  it('denies users with no active membership', async () => {
    const service = new SellerMembershipService({
      businessRepository: { findActiveMembershipsForUser: vi.fn(async () => []) },
    });

    await expect(service.getState('seller-without-membership')).rejects.toMatchObject({ status: 403 });
  });

  it('keeps the seller capability false until onboarding, verification, and seller_can_sell agree', () => {
    const completeSeller = {
      role: 'seller',
      seller_type: 'business',
      seller_can_sell: true,
      verification_status: 'VERIFIED',
      business_type: 'company',
      business_address: 'Davao City',
      business_city: 'Davao City',
      business_country: 'Philippines',
      government_id_number: 'GOV-1',
      store_name: 'ABC Hardware',
      payout_method: 'Bank',
      payout_account: 'account-1',
      preferred_currency: 'PHP',
    };
    const { service } = createAuthService();

    expect(service._sellerOnboarding(completeSeller).canSell).toBe(true);
    expect(service._sellerOnboarding({ ...completeSeller, seller_can_sell: false }).canSell).toBe(false);
    expect(service._sellerOnboarding({ ...completeSeller, verification_status: 'PENDING' }).canSell).toBe(false);
  });
});

describe('Seller company-email Google OAuth', () => {
  it('requires an authorized company identity before redirecting to Google', async () => {
    const { service, businessRepository, redis } = createAuthService({
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({
          memberships: [membershipRow({ membership_role: 'OWNER' })],
          invitations: [],
        })),
      },
    });

    const result = await service.initiateGoogleOAuth('seller', {
      companyEmail: ' Employee@ABCHardware.ph ',
      userAgent: 'test-agent',
      ip: '127.0.0.1',
    });

    expect(result.type).toBe('redirect');
    const redirect = new URL(result.url);
    expect(redirect.searchParams.get('login_hint')).toBe('employee@abchardware.ph');
    expect(businessRepository.findSellerIdentityByEmail).toHaveBeenCalledWith('employee@abchardware.ph');
    const stateData = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(stateData).toMatchObject({ portal: 'seller', intendedEmail: 'employee@abchardware.ph' });
  });

  it('rejects an unauthorized company email at OAuth initiation with PORTAL_ACCESS_ERROR and accurate message', async () => {
    const { service } = createAuthService();

    const result = await service.initiateGoogleOAuth('seller', {
      companyEmail: 'unknown@company.ph',
      userAgent: 'test-agent',
      ip: '127.0.0.1',
    });

    expect(result).toMatchObject({
      type: 'error',
      status: 403,
      body: {
        type: 'PORTAL_ACCESS_ERROR',
        message: 'That company email is not authorized for a TrustNest seller business.',
        category: 'authorization',
        retryable: false,
      },
    });
  });

  it('redirects browser to /seller/login on unauthorized seller OAuth initiation error', async () => {
    const { service } = createAuthService();
    const controller = new AuthController({
      authService: service,
      formatError: (err) => err.message,
      mapDbError: () => ({ status: 500, message: 'mapped' }),
      profileAvatarUpload: {},
      PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 1024,
      securityLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      revokeToken: vi.fn(),
    });

    const req = {
      query: { portal: 'seller', companyEmail: 'unknown@company.ph' },
      get: (header) => (header === 'User-Agent' ? 'browser-test' : undefined),
      headers: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      ip: '127.0.0.1',
      xhr: false,
    };

    let redirectUrl = null;
    const res = {
      redirect: vi.fn((url) => {
        redirectUrl = url;
      }),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };

    await controller.initiateGoogleOAuth(req, res);

    expect(res.redirect).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(redirectUrl).toContain('/seller/login?');
    const parsed = new URL(redirectUrl);
    expect(parsed.searchParams.get('portal')).toBe('seller');
    expect(parsed.searchParams.get('type')).toBe('PORTAL_ACCESS_ERROR');
    expect(parsed.searchParams.get('error')).toBe('That company email is not authorized for a TrustNest seller business.');
    expect(parsed.searchParams.get('source')).toBe('oauth_init');
  });

  it('returns JSON status 403 for API clients requesting JSON on unauthorized seller OAuth initiation', async () => {
    const { service } = createAuthService();
    const controller = new AuthController({
      authService: service,
      formatError: (err) => err.message,
      mapDbError: () => ({ status: 500, message: 'mapped' }),
      profileAvatarUpload: {},
      PROFILE_AVATAR_MAX_FILE_SIZE_BYTES: 1024,
      securityLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      revokeToken: vi.fn(),
    });

    const req = {
      query: { portal: 'seller', companyEmail: 'unknown@company.ph' },
      get: (header) => (header === 'User-Agent' ? 'curl/8.0' : undefined),
      headers: { accept: 'application/json' },
      ip: '127.0.0.1',
      xhr: false,
    };

    const res = {
      statusCode: 200,
      body: null,
      redirect: vi.fn(),
      status: vi.fn(function (code) {
        this.statusCode = code;
        return this;
      }),
      json: vi.fn(function (payload) {
        this.body = payload;
        return this;
      }),
    };

    await controller.initiateGoogleOAuth(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.body).toMatchObject({
      type: 'PORTAL_ACCESS_ERROR',
      message: 'That company email is not authorized for a TrustNest seller business.',
    });
  });

  it('categorizes seller company email authorization errors under PORTAL_ACCESS_ERROR and not PROFILE_DATA_ERROR', () => {
    const authError = new Error('That company email is not authorized for a TrustNest seller business.');
    const categorized = categorizeGoogleOAuthError(authError, 'oauth_init');
    expect(categorized.type).toBe('PORTAL_ACCESS_ERROR');
    expect(categorized.userMessage).toBe('That company email is not authorized for a TrustNest seller business.');
    expect(categorized.category).toBe('authorization');

    const profileError = new Error('Incomplete profile information received from Google');
    const profileCategorized = categorizeGoogleOAuthError(profileError, 'oauth_callback');
    expect(profileCategorized.type).toBe('PROFILE_DATA_ERROR');
    expect(profileCategorized.category).toBe('data_validation');
  });

  it('rejects a personal Google identity before account handling', async () => {
    const { service, userRepository } = createAuthService();

    await expect(service._handleGoogleUser(
      {
        id: 'google-personal',
        email: 'maria.personal@gmail.com',
        name: 'Maria',
        emailVerified: true,
      },
      'seller',
      { intendedEmail: 'maria@abchardware.ph' }
    )).rejects.toThrow('must exactly match the company email');
    expect(userRepository.withTransaction).not.toHaveBeenCalled();
  });

  it('creates and activates an invited employee only after exact verified-email matching', async () => {
    const row = membershipRow({
      user_id: 'new-user',
      membership_role: 'STAFF',
      company_email: 'maria@abchardware.ph',
    });
    const { service, businessRepository, userRepository } = createAuthService({
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({
          memberships: [],
          invitations: [{
            invitation_id: 'invitation-1',
            email: 'maria@abchardware.ph',
          }],
        })),
        findActiveMembershipsForUser: vi.fn(async () => [row]),
      },
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => null),
        findById: vi.fn(async () => ({
          id: 'new-user',
          email: 'maria@abchardware.ph',
          role: 'seller',
          seller_type: 'business',
          seller_can_sell: false,
          verification_status: 'UNVERIFIED',
        })),
      },
    });

    const result = await service._handleGoogleUser(
      {
        id: 'google-company',
        email: 'Maria@ABCHardware.ph',
        name: 'Maria',
        emailVerified: true,
      },
      'seller',
      { intendedEmail: 'maria@abchardware.ph' }
    );

    expect(result).toMatchObject({ isNewUser: true, googleTicket: expect.any(String), email: 'maria@abchardware.ph', portal: 'seller' });
    expect(userRepository.createGoogleUser).not.toHaveBeenCalled();
    expect(businessRepository.acceptInvitation).not.toHaveBeenCalled();
  });
});

describe('Seller business persistence contract', () => {
  it('keeps active membership queries bound to the member identity and verified business role boundary', async () => {
    const db = { query: vi.fn(async () => ({ rows: [] })) };
    const repository = new BusinessRepository({ db });

    await repository.findActiveMembershipsForUser('employee-1');

    const sql = db.query.mock.calls[0][0];
    expect(sql).toContain('LOWER(member.email) = LOWER(bm.company_email)');
    expect(sql).toContain("member.role = 'seller'");
    expect(sql).toContain("bm.business_role = 'OWNER' OR COALESCE(b.verification_status, 'UNVERIFIED') = 'VERIFIED'");
  });

  it('ships schema and runtime migration definitions for businesses, memberships, and invitations', () => {
    const schema = readFileSync('schema.sql', 'utf8');
    const migration = readFileSync('scripts/migrations/20260826_seller_business_memberships.sql', 'utf8');

    for (const source of [schema, migration]) {
      expect(source).toContain('businesses');
      expect(source).toContain('business_memberships');
      expect(source).toContain('seller_invitations');
      expect(source).toContain('seller_account_id');
      expect(source).toContain('migration_status');
      expect(source).toContain('seller_id');
    }
  });
});
