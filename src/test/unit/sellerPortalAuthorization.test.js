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
    exists: vi.fn(async () => 0),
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
  it('resolves the only active legacy membership without a business picker', async () => {
    const row = membershipRow({ membership_role: 'OWNER' });
    const businessRepository = {
      findActiveMembershipsForUser: vi.fn(async () => [row]),
    };
    const service = new SellerMembershipService({ businessRepository });

    const state = await service.getState('owner-1');

    expect(state.context.business_id).toBe('business-1');
    expect(state.publicContext).toMatchObject({
      businessId: 'business-1',
      membershipRole: 'OWNER',
      business: { displayName: 'ABC Hardware', verificationStatus: 'VERIFIED' },
    });
  });

  it('blocks multiple legacy memberships instead of exposing a business picker', async () => {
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

    await expect(service.getState('employee-1')).rejects.toMatchObject({
      status: 409,
    });
    await expect(service.getState('employee-1')).rejects.toBeInstanceOf(SellerMembershipError);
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

describe('Store Hub server-owned relationship resolution', () => {
  const relationship = (overrides = {}) => ({
    relationship_id: 'relationship-1',
    business_id: 'business-1',
    relationship_type: 'SELLER',
    relationship_source: 'BUSINESS_MEMBERSHIP',
    business_display_name: 'ABC Hardware',
    business_status: 'ACTIVE',
    business_verification_status: 'VERIFIED',
    seller_account_id: 'seller-account-1',
    ...overrides,
  });

  function serviceFor(rows) {
    return createAuthService({
      businessRepository: {
        findActiveStoreHubRelationshipsForUser: vi.fn(async () => rows),
      },
      userRepository: {
        findById: vi.fn(async () => ({ id: 'employee-1', role: 'store_hub', deleted_at: null })),
      },
    }).service;
  }

  it('derives the assigned role and business from the server relationship', async () => {
    const context = await serviceFor([relationship()]).getStoreHubContext('employee-1');

    expect(context).toMatchObject({
      relationshipId: 'relationship-1',
      businessId: 'business-1',
      relationshipType: 'SELLER',
      interface: 'seller',
      accessMode: 'OPERATIONAL',
    });
  });

  it('routes an active Delivery Worker relationship to the delivery interface', async () => {
    const context = await serviceFor([relationship({
      relationship_type: 'DELIVERY_WORKER',
      relationship_source: 'DELIVERY_WORKER_MEMBERSHIP',
    })]).getStoreHubContext('worker-1');

    expect(context).toMatchObject({
      relationshipType: 'DELIVERY_WORKER',
      interface: 'delivery',
      businessId: 'business-1',
      accessMode: 'OPERATIONAL',
    });
  });

  it('blocks accounts with no active Store Hub relationship', async () => {
    await expect(serviceFor([]).getStoreHubContext('employee-1')).rejects.toMatchObject({
      status: 403,
    });
  });

  it('blocks conflicting relationships instead of asking the user to choose', async () => {
    await expect(serviceFor([
      relationship(),
      relationship({ relationship_id: 'relationship-2', business_id: 'business-2' }),
    ]).getStoreHubContext('employee-1')).rejects.toMatchObject({ status: 409 });
  });

  it('rejects a session whose signed relationship no longer matches the database', async () => {
    await expect(serviceFor([relationship()]).getStoreHubContext('employee-1', {
      storeHub: true,
      storeHubRelationshipId: 'old-relationship',
      storeHubBusinessId: 'business-1',
      storeHubRelationshipType: 'SELLER',
    })).rejects.toMatchObject({ status: 403 });
  });

  it('allows setup-only access only to a Manager while verification is pending', async () => {
    const manager = await serviceFor([relationship({
      relationship_type: 'MANAGER',
      business_verification_status: 'PENDING',
    })]).getStoreHubContext('manager-1');
    expect(manager.accessMode).toBe('SETUP_ONLY');

    const seller = await serviceFor([relationship({
      relationship_type: 'SELLER',
      business_verification_status: 'PENDING',
    })]).getStoreHubContext('seller-1');
    expect(seller.accessMode).toBe('BUSINESS_REVIEW_REQUIRED');
  });

  it('fails closed when the Store Hub schema is unavailable', async () => {
    const schemaError = Object.assign(new Error('column is missing'), { code: '42703' });
    const service = createAuthService({
      businessRepository: {
        findActiveStoreHubRelationshipsForUser: vi.fn(async () => { throw schemaError; }),
      },
      userRepository: {
        findById: vi.fn(async () => ({ id: 'employee-1', role: 'store_hub', deleted_at: null })),
      },
    }).service;

    await expect(service.getStoreHubContext('employee-1')).rejects.toMatchObject({ status: 503 });
  });
});

describe('Store Hub remembered-device policy', () => {
  const storeHubUser = {
    id: 'worker-1',
    email: 'worker@example.com',
    store_hub_employee_id: 'SH-100000001',
    role: 'store_hub',
    password_hash: 'hashed-password',
    deleted_at: null,
  };

  function storeHubLoginService() {
    const handles = createAuthService({
      bcrypt: { compare: vi.fn(async () => true) },
      userRepository: {
        findByEmailWithPassword: vi.fn(async () => storeHubUser),
        findByStoreHubEmployeeIdWithPassword: vi.fn(async () => storeHubUser),
      },
      businessRepository: {
        hasStoreHubRelationshipForUser: vi.fn(async () => true),
      },
    });
    handles.service._sendOtpEmail = vi.fn(async () => undefined);
    handles.service.getStoreHubContext = vi.fn(async () => ({
      relationshipId: 'relationship-1',
      businessId: 'business-1',
      relationshipType: 'SELLER',
      interface: 'seller',
      accessMode: 'OPERATIONAL',
    }));
    return handles;
  }

  it('skips OTP on a subsequent login from a recognised trusted device', async () => {
    const { service, redis } = storeHubLoginService();
    service._verifyTrustedDevice = vi.fn(async () => true);

    const result = await service.login({
      employeeId: storeHubUser.store_hub_employee_id,
      password: 'correct-password',
      portal: 'store_hub',
      rememberMe: true,
      deviceToken: 'previously-issued-token',
    });

    expect(result.trustedDevice).toBe(true);
    expect(result.token).toBe('seller-token');
    expect(result.otpRequired).toBeUndefined();
    expect(result.storeHubContext).toMatchObject({ interface: 'seller' });
    expect(service._verifyTrustedDevice).toHaveBeenCalledWith(
      'worker-1',
      'store_hub',
      'previously-issued-token'
    );
    expect(service._sendOtpEmail).not.toHaveBeenCalled();
    const otpSessions = redis.setex.mock.calls
      .filter(([key]) => String(key).startsWith('auth:otp:session:'));
    expect(otpSessions).toHaveLength(0);
  });

  it('requires OTP for an unknown, expired, or revoked device token', async () => {
    const { service, redis } = storeHubLoginService();
    service._verifyTrustedDevice = vi.fn(async () => false);

    const result = await service.login({
      employeeId: storeHubUser.store_hub_employee_id,
      password: 'correct-password',
      portal: 'store_hub',
      rememberMe: true,
      deviceToken: 'stale-or-unknown-token',
    });

    expect(result.otpRequired).toBe(true);
    expect(service._verifyTrustedDevice).toHaveBeenCalledWith(
      'worker-1',
      'store_hub',
      'stale-or-unknown-token'
    );
    expect(service._sendOtpEmail).toHaveBeenCalledTimes(1);
    const session = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(session).toMatchObject({ portal: 'store_hub', rememberMe: true });
  });

  it('requires OTP on a brand new device that never presented a token', async () => {
    const { service } = storeHubLoginService();
    service._verifyTrustedDevice = vi.fn(async () => true);

    const result = await service.login({
      employeeId: storeHubUser.store_hub_employee_id,
      password: 'correct-password',
      portal: 'store_hub',
      rememberMe: true,
    });

    expect(result.otpRequired).toBe(true);
    // No token presented → no device verification, so trust is never granted
    // implicitly by a successful credential login alone.
    expect(service._verifyTrustedDevice).not.toHaveBeenCalled();
  });

  it('never records trust when Remember Me is unchecked', async () => {
    const { service, redis } = storeHubLoginService();

    const result = await service.login({
      employeeId: storeHubUser.store_hub_employee_id,
      password: 'correct-password',
      portal: 'store_hub',
      rememberMe: false,
    });

    expect(result.otpRequired).toBe(true);
    const session = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(session.portal).toBe('store_hub');
    expect(session.rememberMe).toBe(false);
  });

  it('issues a Store Hub device token after OTP when Remember Me was checked', async () => {
    const user = { id: 'worker-1', email: 'worker@example.com', role: 'store_hub' };
    const { service, redis } = createAuthService({
      userRepository: { findById: vi.fn(async () => user) },
      businessRepository: {
        hasStoreHubRelationshipForUser: vi.fn(async () => true),
      },
    });
    const code = '246810';
    redis.get = vi.fn(async () => JSON.stringify({
      purpose: 'login_2fa',
      userId: user.id,
      portal: 'store_hub',
      accountRole: 'store_hub',
      rememberMe: true,
      otpHash: service._hashOtp(code),
      expiresAt: Date.now() + 60_000,
    }));
    service._createTrustedDevice = vi.fn(async () => 'new-store-hub-device-token');
    service.getStoreHubContext = vi.fn(async () => ({
      relationshipId: 'relationship-1',
      businessId: 'business-1',
      relationshipType: 'SELLER',
      interface: 'seller',
      accessMode: 'OPERATIONAL',
    }));

    const result = await service.verifyOtp({ otpSessionId: 'otp-session', code });

    expect(service._createTrustedDevice).toHaveBeenCalledWith(user.id, 'store_hub');
    expect(result.deviceToken).toBe('new-store-hub-device-token');
    expect(result.token).toBe('seller-token');
    expect(result.storeHubContext).toMatchObject({ interface: 'seller' });
  });

  it('does not create a trusted-device record when Remember Me was unchecked', async () => {
    const user = { id: 'worker-1', email: 'worker@example.com', role: 'store_hub' };
    const { service, redis } = createAuthService({
      userRepository: { findById: vi.fn(async () => user) },
      businessRepository: {
        hasStoreHubRelationshipForUser: vi.fn(async () => true),
      },
    });
    const code = '246810';
    redis.get = vi.fn(async () => JSON.stringify({
      purpose: 'login_2fa',
      userId: user.id,
      portal: 'store_hub',
      accountRole: 'store_hub',
      rememberMe: false,
      otpHash: service._hashOtp(code),
      expiresAt: Date.now() + 60_000,
    }));
    service._createTrustedDevice = vi.fn(async () => 'should-not-be-issued');
    service.getStoreHubContext = vi.fn(async () => ({
      relationshipId: 'relationship-1',
      businessId: 'business-1',
      relationshipType: 'SELLER',
      interface: 'seller',
      accessMode: 'OPERATIONAL',
    }));

    const result = await service.verifyOtp({ otpSessionId: 'otp-session', code });

    expect(service._createTrustedDevice).not.toHaveBeenCalled();
    expect(result.deviceToken).toBeUndefined();
    expect(result.storeHubContext).toMatchObject({ interface: 'seller' });
  });

  it('binds device trust to the exact user, portal, and expiry (no cross-account reuse)', async () => {
    const db = { query: vi.fn(async () => ({ rowCount: 1, rows: [] })) };
    const { service } = createAuthService({ db });

    await service._verifyTrustedDevice('worker-1', 'store_hub', 'device-token');

    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('UPDATE trusted_devices');
    expect(sql).toContain('user_id = $1');
    expect(sql).toContain('device_token_hash = $3');
    expect(sql).toContain('expires_at > NOW()');
    expect(params).toEqual(['worker-1', 'store_hub', service._hashDeviceToken('device-token')]);
  });

  it('returns false without querying when no device token is supplied', async () => {
    const db = { query: vi.fn(async () => ({ rowCount: 1, rows: [] })) };
    const { service } = createAuthService({ db });

    expect(await service._verifyTrustedDevice('worker-1', 'store_hub', '')).toBe(false);
    expect(await service._verifyTrustedDevice('worker-1', 'store_hub', null)).toBe(false);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('Store Hub business password reset scoping', () => {
  function forgotService({ relationships = [], role = 'seller', email = 'staff@abchardware.ph' } = {}) {
    const handles = createAuthService({
      userRepository: {
        findByEmailWithPassword: vi.fn(async () => ({ id: 'staff-1', email, role })),
      },
      businessRepository: {
        findActiveStoreHubRelationshipsForUser: vi.fn(async () => relationships),
      },
    });
    handles.service._sendPasswordResetEmail = vi.fn(async () => ({ provider: 'console', messageId: null }));
    return handles;
  }

  it('issues a Store Hub reset link for a Seller account with an active relationship', async () => {
    const { service, businessRepository } = forgotService({
      relationships: [{ relationship_id: 'rel-1', relationship_type: 'SELLER' }],
    });

    const result = await service.forgotPassword({ email: 'staff@abchardware.ph', portal: 'store_hub' });

    expect(result.resetUrl).toMatch(/\/store-hub\/reset-password\?token=/);
    expect(businessRepository.findActiveStoreHubRelationshipsForUser).toHaveBeenCalledWith('staff-1');
    expect(service._sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it.each(['MANAGER', 'DELIVERY_WORKER'])(
    'issues a Store Hub reset link for a %s account with an active relationship',
    async (relationshipType) => {
      const { service } = forgotService({
        relationships: [{ relationship_id: 'rel-1', relationship_type: relationshipType }],
      });

      const result = await service.forgotPassword({ email: 'staff@abchardware.ph', portal: 'store_hub' });

      expect(result.resetUrl).toMatch(/\/store-hub\/reset-password\?token=/);
    }
  );

  it('never issues a Store Hub reset link to an account without a business relationship', async () => {
    const { service, redis, businessRepository } = forgotService({
      relationships: [],
      role: 'buyer',
      email: 'buyer@example.com',
    });

    const result = await service.forgotPassword({ email: 'buyer@example.com', portal: 'store_hub' });

    expect(result.resetUrl).toBeUndefined();
    expect(result.resetToken).toBeUndefined();
    expect(result.message).toBe('If an account exists, password reset instructions have been sent.');
    expect(businessRepository.findActiveStoreHubRelationshipsForUser).toHaveBeenCalledWith('staff-1');
    expect(service._sendPasswordResetEmail).not.toHaveBeenCalled();
    // No token is minted, so nothing is written to the reset keys in Redis.
    expect(redis.setex).not.toHaveBeenCalled();
  });

  it('returns the same generic response for an unknown account', async () => {
    const { service, redis, businessRepository } = createAuthService({
      userRepository: { findByEmailWithPassword: vi.fn(async () => null) },
      businessRepository: { findActiveStoreHubRelationshipsForUser: vi.fn(async () => []) },
    });

    const result = await service.forgotPassword({ email: 'nobody@example.com', portal: 'store_hub' });

    expect(result).toEqual({ message: 'If an account exists, password reset instructions have been sent.' });
    expect(businessRepository.findActiveStoreHubRelationshipsForUser).not.toHaveBeenCalled();
    expect(redis.setex).not.toHaveBeenCalled();
  });

  it('keeps the buyer flow on the buyer reset route', async () => {
    const { service } = forgotService({ relationships: [], role: 'buyer', email: 'buyer@example.com' });

    const result = await service.forgotPassword({ email: 'buyer@example.com', portal: 'buyer' });

    expect(result.resetUrl).toMatch(/\/reset-password\?token=/);
    expect(result.resetUrl).not.toContain('/store-hub/');
  });

  it('rejects an unsupported portal', async () => {
    const { service } = forgotService();

    await expect(
      service.forgotPassword({ email: 'staff@abchardware.ph', portal: 'admin' })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('resets only the account bound to the token and never returns a session', async () => {
    const { service, redis, userRepository } = createAuthService({
      bcrypt: { hash: vi.fn(async () => 'new-password-hash') },
      userRepository: { updatePasswordHash: vi.fn(async () => true) },
    });
    redis.get = vi.fn(async () => JSON.stringify({
      userId: 'staff-1',
      email: 'staff@abchardware.ph',
      issuedAt: Date.now(),
    }));
    service._revokeAllTrustedDevices = vi.fn(async () => undefined);

    const result = await service.resetPassword({ token: 'single-use-token', newPassword: 'NewPassword123!' });

    expect(result).toEqual({ success: true, message: 'Password has been reset successfully' });
    expect(result.token).toBeUndefined();
    expect(userRepository.updatePasswordHash).toHaveBeenCalledWith('staff-1', expect.any(String));
    // A business password reset revokes trusted devices for that account only.
    expect(service._revokeAllTrustedDevices).toHaveBeenCalledWith('staff-1');
  });
});

describe('Seller Google OAuth & Account Authorization', () => {
  it('initiates seller Google OAuth independently without requiring company email', async () => {
    const { service, businessRepository, redis } = createAuthService({
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(),
      },
    });

    const result = await service.initiateGoogleOAuth('seller', {
      userAgent: 'test-agent',
      ip: '127.0.0.1',
    });

    expect(result.type).toBe('redirect');
    const redirect = new URL(result.url);
    expect(redirect.searchParams.get('login_hint')).toBeNull();
    expect(businessRepository.findSellerIdentityByEmail).not.toHaveBeenCalled();
    const stateData = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(stateData).toMatchObject({ portal: 'seller' });
    expect(stateData.intendedEmail).toBeUndefined();
  });

  it('does not treat client-supplied company email as authoritative at OAuth initiation', async () => {
    const { service, businessRepository, redis } = createAuthService({
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(),
      },
    });

    // Even if an untrusted companyEmail was in query params, it does not gate initiation
    const result = await service.initiateGoogleOAuth('seller', {
      companyEmail: 'untrusted@random.ph',
      userAgent: 'test-agent',
      ip: '127.0.0.1',
    });

    expect(result.type).toBe('redirect');
    expect(businessRepository.findSellerIdentityByEmail).not.toHaveBeenCalled();
    const stateData = JSON.parse(redis.setex.mock.calls[0][2]);
    expect(stateData.intendedEmail).toBeUndefined();
  });

  it('rejects unverified Google accounts on seller callback', async () => {
    const { service } = createAuthService();

    await expect(service._handleGoogleUser(
      {
        id: 'google-unverified',
        email: 'unverified@seller.ph',
        name: 'Seller Name',
        emailVerified: false,
      },
      'seller'
    )).rejects.toThrow(/Google did not verify this company email/i);
  });

  it('rejects unregistered Google accounts with clear registration message and PORTAL_ACCESS_ERROR', async () => {
    const { service, userRepository } = createAuthService({
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => null),
      },
    });

    const action = service._handleGoogleUser(
      {
        id: 'google-unregistered',
        email: 'unregistered@business.ph',
        name: 'New Seller',
        emailVerified: true,
      },
      'seller'
    );

    await expect(action).rejects.toThrow(
      "This account hasn't been registered. Please create your seller account before signing in."
    );
    expect(userRepository.createGoogleUser).not.toHaveBeenCalled();

    const regError = new Error("This account hasn't been registered. Please create your seller account before signing in.");
    const categorized = categorizeGoogleOAuthError(regError, 'oauth_callback');
    expect(categorized.type).toBe('PORTAL_ACCESS_ERROR');
    expect(categorized.userMessage).toBe(
      "This account hasn't been registered. Please create your seller account before signing in."
    );
    expect(categorized.category).toBe('authorization');
    expect(categorized.retryable).toBe(false);
  });

  it('rejects buyer-only accounts attempting to sign in via Seller Portal', async () => {
    const buyerUser = {
      id: 'buyer-user-1',
      email: 'customer@gmail.com',
      role: 'buyer',
      seller_type: null,
      google_id: 'google-buyer',
      deleted_at: null,
    };
    const { service } = createAuthService({
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => buyerUser),
      },
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({ memberships: [], invitations: [] })),
      },
    });

    const action = service._handleGoogleUser(
      {
        id: 'google-buyer',
        email: 'customer@gmail.com',
        name: 'Customer',
        emailVerified: true,
      },
      'seller'
    );

    await expect(action).rejects.toThrow(/belongs to the buyer portal/i);
  });

  it('allows seller accounts without active business membership to proceed to OTP (membership enforced later on protected routes)', async () => {
    const sellerUser = {
      id: 'seller-user-no-biz',
      email: 'seller@orphaned.ph',
      role: 'seller',
      seller_type: 'business',
      google_id: 'google-seller-1',
      deleted_at: null,
    };
    const { service } = createAuthService({
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => sellerUser),
        findById: vi.fn(async () => sellerUser),
      },
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({ memberships: [], invitations: [] })),
        findActiveMembershipsForUser: vi.fn(async () => []),
      },
    });

    const result = await service._handleGoogleUser(
      {
        id: 'google-seller-1',
        email: 'seller@orphaned.ph',
        name: 'Seller Without Biz',
        emailVerified: true,
      },
      'seller'
    );

    expect(result.otpRequired).toBe(true);
    expect(result.otpSessionId).toBeDefined();
    expect(result.portal).toBe('seller');
    expect(result.maskedEmail).toMatch(/s\*\*\*r@orphaned\.ph/);
  });

  it('successfully authorizes registered seller and issues OTP when device is not trusted', async () => {
    const row = membershipRow({ membership_role: 'OWNER' });
    const sellerUser = {
      id: 'owner-1',
      email: 'owner@abchardware.ph',
      role: 'seller',
      seller_type: 'business',
      google_id: 'google-owner-1',
      deleted_at: null,
    };
    const { service } = createAuthService({
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => sellerUser),
        findById: vi.fn(async () => sellerUser),
      },
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({ memberships: [row], invitations: [] })),
        findActiveMembershipsForUser: vi.fn(async () => [row]),
      },
    });

    const result = await service._handleGoogleUser(
      {
        id: 'google-owner-1',
        email: 'owner@abchardware.ph',
        name: 'Owner',
        emailVerified: true,
      },
      'seller',
      { portal: 'seller' }
    );

    expect(result.otpRequired).toBe(true);
    expect(result.otpSessionId).toBeDefined();
    expect(result.portal).toBe('seller');
    expect(result.maskedEmail).toContain('o***r@abchardware.ph');
  });

  it('bypasses OTP and issues direct seller session when trusted device token matches', async () => {
    const row = membershipRow({ membership_role: 'OWNER' });
    const sellerUser = {
      id: 'owner-1',
      email: 'owner@abchardware.ph',
      role: 'seller',
      seller_type: 'business',
      google_id: 'google-owner-1',
      deleted_at: null,
    };
    const { service } = createAuthService({
      userRepository: {
        findByEmailForOAuth: vi.fn(async () => sellerUser),
        findById: vi.fn(async () => sellerUser),
      },
      businessRepository: {
        findSellerIdentityByEmail: vi.fn(async () => ({ memberships: [row], invitations: [] })),
        findActiveMembershipsForUser: vi.fn(async () => [row]),
      },
    });

    // Mock trusted device validation to return true
    service._verifyTrustedDevice = vi.fn(async () => true);

    const result = await service._handleGoogleUser(
      {
        id: 'google-owner-1',
        email: 'owner@abchardware.ph',
        name: 'Owner',
        emailVerified: true,
      },
      'seller',
      { portal: 'seller', deviceToken: 'valid-trusted-device-token' }
    );

    expect(result.trustedDevice).toBe(true);
    expect(result.token).toBe('seller-token');
    expect(result.user.id).toBe('owner-1');
    expect(result.sellerContext).toBeDefined();
    expect(service._verifyTrustedDevice).toHaveBeenCalledWith(
      'owner-1',
      'seller',
      'valid-trusted-device-token'
    );
  });

  it('populates full seller context on verifyOtp for google_login_2fa', async () => {
    const row = membershipRow({ membership_role: 'OWNER' });
    const sellerUser = {
      id: 'owner-1',
      email: 'owner@abchardware.ph',
      role: 'seller',
      seller_type: 'business',
      google_id: 'google-owner-1',
      deleted_at: null,
    };
    const { service, redis } = createAuthService({
      userRepository: {
        findById: vi.fn(async () => sellerUser),
      },
      businessRepository: {
        findActiveMembershipsForUser: vi.fn(async () => [row]),
      },
    });

    const otpCode = '654321';
    const otpHash = service._hashOtp(otpCode);
    const otpSession = {
      otpSessionId: 'otp-session-1',
      purpose: 'google_login_2fa',
      userId: 'owner-1',
      email: 'owner@abchardware.ph',
      portal: 'seller',
      otpHash,
      resendCount: 0,
      failedAttempts: 0,
      expiresAt: Date.now() + 300000,
    };

    redis.get = vi.fn(async (key) => {
      if (key === 'auth:otp:session:otp-session-1') return JSON.stringify(otpSession);
      return null;
    });

    const result = await service.verifyOtp({
      otpSessionId: 'otp-session-1',
      code: otpCode,
    });

    expect(result.token).toBe('seller-token');
    expect(result.user.id).toBe('owner-1');
    expect(result.sellerContext).toMatchObject({
      businessId: 'business-1',
      membershipRole: 'OWNER',
    });
    expect(result.onboarding).toBeDefined();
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
