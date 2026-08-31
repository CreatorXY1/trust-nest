import { describe, expect, it, vi, beforeEach } from 'vitest';
const { AuthService, AuthServiceError } = require('../../../backend/src/services/AuthService.cjs');

describe('AuthEnhancements - Security & Business Rules', () => {
  let authService;
  let mockRedis;
  let mockUserRepo;
  let mockBcrypt;
  let mockCrypto;

  beforeEach(() => {
    const store = new Map();
    mockRedis = {
      store,
      get: vi.fn(async (key) => store.get(key) || null),
      setex: vi.fn(async (key, ttl, value) => { store.set(key, value); return 'OK'; }),
      del: vi.fn(async (key) => { store.delete(key); return 1; }),
      exists: vi.fn(async (key) => store.has(key) ? 1 : 0),
    };

    mockUserRepo = {
      findByEmailWithPassword: vi.fn(),
      findByEmailForOAuth: vi.fn(),
      emailExists: vi.fn(async () => false),
      emailExistsInTransaction: vi.fn(async () => false),
      createUser: vi.fn(async (data) => ({ ...data, id: 'user-123' })),
      findById: vi.fn(async (id) => ({ id, email: 'test@example.com', role: 'buyer' })),
      linkGoogleId: vi.fn(async () => true),
      updateProfilePicture: vi.fn(async () => true),
      withTransaction: vi.fn(async (callback) => callback({})),
    };

    mockBcrypt = {
      compare: vi.fn(async (plain, hash) => plain === hash),
      hash: vi.fn(async (plain) => `hashed_${plain}`),
    };

    mockCrypto = {
      randomInt: vi.fn(() => 123456),
      createHash: vi.fn(() => ({
        update: vi.fn().mockReturnThis(),
        digest: vi.fn(() => 'mockhash1234567890abcdef'),
      })),
      randomBytes: vi.fn(() => ({ toString: () => 'mocktoken' })),
    };

    authService = new AuthService({
      userRepository: mockUserRepo,
      redis: mockRedis,
      bcrypt: mockBcrypt,
      crypto: mockCrypto,
      uuid: () => 'uuid-123',
      signToken: () => 'jwt.token.mock',
      SERVER_URL: 'http://localhost:4000',
      CLIENT_URL: 'http://localhost:5173',
      SELLER_CLIENT_URL: 'http://localhost:5174',
      GOOGLE_CLIENT_ID: 'google-client-id',
      GOOGLE_CLIENT_SECRET: 'google-client-secret',
      PASSWORD_RESET_TTL_SECONDS: 900,
      PASSWORD_RESET_USED_TTL_SECONDS: 86400,
      ALPHA_EMAIL_MODE: 'console',
    });
  });

  describe('1. Password Policy (> 8 characters, upper, lower, number, symbol)', () => {
    it('rejects password with 8 or fewer characters', () => {
      expect(() => authService.validatePassword('Pass1!a')).toThrow(/more than 8 characters/);
      expect(() => authService.validatePassword('Pass123!')).toThrow(/more than 8 characters/); // 8 characters
    });

    it('rejects password without uppercase letter', () => {
      expect(() => authService.validatePassword('password123!')).toThrow(/uppercase/);
    });

    it('rejects password without lowercase letter', () => {
      expect(() => authService.validatePassword('PASSWORD123!')).toThrow(/lowercase/);
    });

    it('rejects password without number', () => {
      expect(() => authService.validatePassword('Password!!!!')).toThrow(/number/);
    });

    it('rejects password without symbol', () => {
      expect(() => authService.validatePassword('Password1234')).toThrow(/symbol/);
    });

    it('accepts valid strong password with 9+ characters and all required charsets', () => {
      expect(() => authService.validatePassword('Password123!')).not.toThrow();
      expect(() => authService.validatePassword('StrongP@ss99')).not.toThrow();
    });
  });

  describe('2. Registration OTP Flow', () => {
    it('initiates registration and generates 6-digit OTP with 60s expiration and resendCount 0', async () => {
      const res = await authService.register({
        name: 'Jeffrey Buyer',
        email: 'buyer@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        accountType: 'buyer',
      }, { clientIp: '127.0.0.1' });

      expect(res.otpRequired).toBe(true);
      expect(res.otpSessionId).toBe('uuid-123');
      expect(res.expiresIn).toBe(60);
      expect(res.maskedEmail).toContain('@example.com');

      const session = JSON.parse(mockRedis.store.get('auth:otp:session:uuid-123'));
      expect(session.resendCount).toBe(0);
      expect(session.purpose).toBe('registration');
      expect(session.email).toBe('buyer@example.com');
    });

    it('allows up to 5 resends (initial is 0, resends 1-5 allowed, 6th triggers cooldown)', async () => {
      await authService.register({
        name: 'Jeffrey Buyer',
        email: 'buyer@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        accountType: 'buyer',
      }, { clientIp: '127.0.0.1' });

      // Resend 1 to 5
      for (let i = 1; i <= 5; i++) {
        const resendRes = await authService.resendOtp({ otpSessionId: 'uuid-123' }, { clientIp: '127.0.0.1' });
        expect(resendRes.success).toBe(true);
        expect(resendRes.resendCount).toBe(i);
      }

      // Resend 6 must trigger 5-minute cooldown and return 429
      await expect(authService.resendOtp({ otpSessionId: 'uuid-123' }, { clientIp: '127.0.0.1' }))
        .rejects.toThrow(/too many verification codes/);

      expect(mockRedis.store.has('auth:otp_cooldown:buyer@example.com')).toBe(true);
    });

    it('successfully verifies registration OTP and creates user', async () => {
      await authService.register({
        name: 'Jeffrey Buyer',
        email: 'buyer@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        accountType: 'buyer',
      }, { clientIp: '127.0.0.1' });

      const verifyRes = await authService.verifyOtp({ otpSessionId: 'uuid-123', code: '123456' }, { clientIp: '127.0.0.1' });
      expect(verifyRes.token).toBe('jwt.token.mock');
      expect(verifyRes.user).toBeDefined();
      expect(mockUserRepo.createUser).toHaveBeenCalled();
      expect(mockRedis.store.has('auth:otp:session:uuid-123')).toBe(false);
    });
  });

  describe('3. Password Login with 2-Step OTP', () => {
    it('validates credentials and requires 2-step OTP before granting token', async () => {
      mockUserRepo.findByEmailWithPassword.mockResolvedValue({
        id: 'user-999',
        email: 'buyer@example.com',
        role: 'buyer',
        password_hash: 'Password123!',
      });

      const loginRes = await authService.login({
        email: 'buyer@example.com',
        password: 'Password123!',
        portal: 'buyer',
      }, { clientIp: '127.0.0.1' });

      expect(loginRes.otpRequired).toBe(true);
      expect(loginRes.otpSessionId).toBe('uuid-123');
      expect(loginRes.expiresIn).toBe(60);

      // Verifying login OTP issues token
      const verifyRes = await authService.verifyOtp({
        otpSessionId: 'uuid-123',
        code: '123456',
      }, { clientIp: '127.0.0.1' });

      expect(verifyRes.token).toBe('jwt.token.mock');
      expect(verifyRes.user.id).toBe('user-999');
    });
  });

  describe('4. Failed Login Protection & Lockout', () => {
    it('locks out after 5 consecutive failed login attempts with HTTP 429', async () => {
      mockUserRepo.findByEmailWithPassword.mockResolvedValue(null);

      // 4 failed attempts throw 401
      for (let i = 1; i <= 4; i++) {
        await expect(authService.login({
          email: 'victim@example.com',
          password: 'WrongPassword123!',
          portal: 'buyer',
        }, { clientIp: '192.168.1.50' })).rejects.toThrow('Invalid email or password');
      }

      // 5th failed attempt sets lockout key
      await expect(authService.login({
        email: 'victim@example.com',
        password: 'WrongPassword123!',
        portal: 'buyer',
      }, { clientIp: '192.168.1.50' })).rejects.toThrow('Invalid email or password');

      // 6th attempt throws 429 lockout error
      try {
        await authService.login({
          email: 'victim@example.com',
          password: 'WrongPassword123!',
          portal: 'buyer',
        }, { clientIp: '192.168.1.50' });
        expect.unreachable('Should have thrown 429');
      } catch (err) {
        expect(err.status).toBe(429);
        expect(err.message).toContain('Too many incorrect login attempts');
      }
    });
  });

  describe('5. Google Sign-In & Single-Use Registration Ticket', () => {
    it('creates single-use google ticket and pre-fills registration for new Google users', async () => {
      mockUserRepo.findByEmailForOAuth.mockResolvedValue(null);

      const result = await authService._handleGoogleUser({
        id: 'google-id-999',
        email: 'newgoogle@example.com',
        name: 'Google User',
        picture: 'https://lh3.googleusercontent.com/avatar.jpg',
        emailVerified: true,
      }, 'buyer');

      expect(result.isNewUser).toBe(true);
      expect(result.googleTicket).toBe('uuid-123');

      // Check context retrieval
      const context = await authService.getGoogleRegistrationContext('uuid-123');
      expect(context.email).toBe('newgoogle@example.com');
      expect(context.name).toBe('Google User');

      // Register with googleTicket
      await authService.register({
        name: 'Google User',
        email: 'newgoogle@example.com',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        accountType: 'buyer',
        googleTicket: 'uuid-123',
      }, { clientIp: '127.0.0.1' });

      // Verify OTP completes registration and deletes single-use ticket
      await authService.verifyOtp({ otpSessionId: 'uuid-123', code: '123456' }, { clientIp: '127.0.0.1' });
      expect(mockRedis.store.has('google_reg_ticket:uuid-123')).toBe(false);
    });
  });
});
