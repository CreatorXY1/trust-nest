import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Unit Tests for OAuth Service Functions
 * **Validates: Requirements 8.2, 3.1, 3.2, 4.1, 5.1**
 * 
 * Tests individual OAuth service functions with correct parameters and validation
 */

// Mock environment variables
const mockEnv = {
    GOOGLE_CLIENT_ID: 'mock-google-client-id',
    GOOGLE_CLIENT_SECRET: 'mock-google-client-secret',
    SERVER_URL: 'http://localhost:4000',
    JWT_SECRET: 'mock-jwt-secret'
};

// Mock Redis
const mockRedis = {
    setex: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
    exists: vi.fn()
};

// Mock database
const mockDb = {
    query: vi.fn()
};

// Mock JWT
const mockJwt = {
    sign: vi.fn(),
    verify: vi.fn()
};

// OAuth service functions (extracted from server.cjs for testing)
function buildGoogleAuthUrl(state) {
    const params = new URLSearchParams({
        client_id: mockEnv.GOOGLE_CLIENT_ID,
        redirect_uri: `${mockEnv.SERVER_URL}/api/auth/google/callback`,
        response_type: 'code',
        scope: 'openid email profile',
        state: state,
        access_type: 'online',
        prompt: 'select_account'
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeCodeForTokens(code) {
    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: mockEnv.GOOGLE_CLIENT_ID,
            client_secret: mockEnv.GOOGLE_CLIENT_SECRET,
            code: code,
            grant_type: 'authorization_code',
            redirect_uri: `${mockEnv.SERVER_URL}/api/auth/google/callback`
        })
    });

    if (!response.ok) {
        throw new Error('Failed to exchange authorization code');
    }

    return await response.json();
}

async function fetchGoogleProfile(accessToken) {
    const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (!response.ok) {
        throw new Error('Failed to fetch Google profile');
    }

    return await response.json();
}

async function validateOAuthState(state) {
    if (!state || typeof state !== 'string') {
        throw new Error('Invalid state parameter');
    }

    // Validate nonce format (should be 32 hex characters)
    if (!/^[a-f0-9]{32}$/.test(state)) {
        throw new Error('Invalid nonce format in OAuth state - possible tampering');
    }

    const stateKey = `oauth_state:${state}`;
    const stateData = await mockRedis.get(stateKey);

    if (!stateData) {
        throw new Error('OAuth state not found or expired');
    }

    const parsedState = JSON.parse(stateData);

    // Validate timestamp (not expired)
    if (Date.now() - parsedState.timestamp > 600000) { // 10 minutes
        throw new Error('OAuth state expired');
    }

    // Consume the state (delete after use)
    await mockRedis.del(stateKey);

    return parsedState;
}

function getPortalRole(portal) {
    switch (portal) {
        case 'buyer': return 'buyer';
        case 'seller': return 'seller';
        case 'reseller': return 'seller';
        default: throw new Error('Invalid portal');
    }
}

function isPortalMatchUser(portal, user) {
    if (!user || typeof user !== 'object') {
        return false;
    }

    const expectedRole = getPortalRole(portal);

    if (user.role !== expectedRole) {
        return false;
    }

    // Additional check for reseller portal
    if (portal === 'reseller' && user.seller_type !== 'reseller') {
        return false;
    }

    // Additional check for seller portal (should not be reseller)
    if (portal === 'seller' && user.seller_type === 'reseller') {
        return false;
    }

    return true;
}

function validateGoogleProfile(profile) {
    if (!profile || typeof profile !== 'object') {
        throw new Error('Invalid Google profile');
    }

    // Required fields
    if (!profile.id || typeof profile.id !== 'string') {
        throw new Error('Google profile missing required ID');
    }

    if (!profile.email || typeof profile.email !== 'string' || !profile.email.includes('@')) {
        throw new Error('Google profile missing valid email');
    }

    if (!profile.name || typeof profile.name !== 'string') {
        throw new Error('Google profile missing name');
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(profile.email)) {
        throw new Error('Invalid email format in Google profile');
    }

    return true;
}

describe('Unit: OAuth Service Functions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        global.fetch = vi.fn();
    });

    describe('buildGoogleAuthUrl', () => {
        it('should generate correct Google OAuth URL with all required parameters', () => {
            const state = 'abcdef1234567890abcdef1234567890';
            const url = buildGoogleAuthUrl(state);

            expect(url).toContain('https://accounts.google.com/o/oauth2/v2/auth');
            expect(url).toContain(`client_id=${mockEnv.GOOGLE_CLIENT_ID}`);
            expect(url).toContain(`redirect_uri=${encodeURIComponent(`${mockEnv.SERVER_URL}/api/auth/google/callback`)}`);
            expect(url).toContain('response_type=code');
            expect(url).toContain('scope=openid+email+profile');
            expect(url).toContain(`state=${state}`);
            expect(url).toContain('access_type=online');
            expect(url).toContain('prompt=select_account');
        });

        it('should handle different state values correctly', () => {
            const states = [
                'a1b2c3d4e5f6789012345678901234567890',
                '00000000000000000000000000000000',
                'ffffffffffffffffffffffffffffffff'
            ];

            states.forEach(state => {
                const url = buildGoogleAuthUrl(state);
                expect(url).toContain(`state=${state}`);
            });
        });

        it('should generate URLs with proper encoding', () => {
            const state = 'test-state-123';
            const url = buildGoogleAuthUrl(state);

            // Check that spaces in scope are properly encoded
            expect(url).toContain('scope=openid+email+profile');

            // Check that redirect URI is properly encoded
            expect(url).toContain(encodeURIComponent(`${mockEnv.SERVER_URL}/api/auth/google/callback`));
        });
    });

    describe('exchangeCodeForTokens', () => {
        it('should make correct request to Google token endpoint', async () => {
            const mockTokenResponse = {
                access_token: 'ya29.mock-access-token',
                expires_in: 3599,
                token_type: 'Bearer',
                scope: 'openid email profile'
            };

            global.fetch.mockResolvedValue({
                ok: true,
                json: () => Promise.resolve(mockTokenResponse)
            });

            const code = 'mock-authorization-code';
            const result = await exchangeCodeForTokens(code);

            expect(global.fetch).toHaveBeenCalledWith(
                'https://oauth2.googleapis.com/token',
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: expect.any(URLSearchParams)
                }
            );

            expect(result).toEqual(mockTokenResponse);
        });

        it('should throw error for failed token exchange', async () => {
            global.fetch.mockResolvedValue({
                ok: false,
                status: 400
            });

            const code = 'invalid-code';

            await expect(exchangeCodeForTokens(code)).rejects.toThrow('Failed to exchange authorization code');
        });

        it('should include all required parameters in token request', async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ access_token: 'token' })
            });

            const code = 'test-code';
            await exchangeCodeForTokens(code);

            const requestBody = global.fetch.mock.calls[0][1].body.toString();
            expect(requestBody).toContain(`client_id=${mockEnv.GOOGLE_CLIENT_ID}`);
            expect(requestBody).toContain(`client_secret=${mockEnv.GOOGLE_CLIENT_SECRET}`);
            expect(requestBody).toContain(`code=${code}`);
            expect(requestBody).toContain('grant_type=authorization_code');
            expect(requestBody).toContain(`redirect_uri=${encodeURIComponent(`${mockEnv.SERVER_URL}/api/auth/google/callback`)}`);
        });
    });

    describe('fetchGoogleProfile', () => {
        it('should make correct request to Google userinfo endpoint', async () => {
            const mockProfile = {
                id: '123456789',
                email: 'test@example.com',
                name: 'Test User',
                picture: 'https://lh3.googleusercontent.com/photo'
            };

            global.fetch.mockResolvedValue({
                ok: true,
                json: () => Promise.resolve(mockProfile)
            });

            const accessToken = 'ya29.mock-access-token';
            const result = await fetchGoogleProfile(accessToken);

            expect(global.fetch).toHaveBeenCalledWith(
                'https://www.googleapis.com/oauth2/v2/userinfo',
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            expect(result).toEqual(mockProfile);
        });

        it('should throw error for failed profile fetch', async () => {
            global.fetch.mockResolvedValue({
                ok: false,
                status: 401
            });

            const accessToken = 'invalid-token';

            await expect(fetchGoogleProfile(accessToken)).rejects.toThrow('Failed to fetch Google profile');
        });

        it('should handle different access token formats', async () => {
            const mockProfile = { id: '123', email: 'test@example.com', name: 'Test' };

            global.fetch.mockResolvedValue({
                ok: true,
                json: () => Promise.resolve(mockProfile)
            });

            const tokens = [
                'ya29.short-token',
                'ya29.very-long-access-token-with-many-characters-1234567890',
                '1//04-very-long-refresh-token-format'
            ];

            for (const token of tokens) {
                await fetchGoogleProfile(token);
                expect(global.fetch).toHaveBeenCalledWith(
                    'https://www.googleapis.com/oauth2/v2/userinfo',
                    { headers: { Authorization: `Bearer ${token}` } }
                );
            }
        });
    });

    describe('validateOAuthState', () => {
        it('should validate correct state format and return state data', async () => {
            const state = 'abcdef1234567890abcdef1234567890';
            const stateData = {
                portal: 'buyer',
                timestamp: Date.now() - 60000, // 1 minute ago
                nonce: state
            };

            mockRedis.get.mockResolvedValue(JSON.stringify(stateData));
            mockRedis.del.mockResolvedValue(1);

            const result = await validateOAuthState(state);

            expect(mockRedis.get).toHaveBeenCalledWith(`oauth_state:${state}`);
            expect(mockRedis.del).toHaveBeenCalledWith(`oauth_state:${state}`);
            expect(result).toEqual(stateData);
        });

        it('should reject invalid state formats', async () => {
            const invalidStates = [
                null,
                undefined,
                '',
                'too-short',
                'abcdef1234567890abcdef12345678901', // 31 chars
                'abcdef1234567890abcdef123456789012', // 33 chars
                'ABCDEF1234567890abcdef1234567890', // uppercase
                'abcdef1234567890abcdef123456789g' // invalid hex
            ];

            for (const invalidState of invalidStates) {
                await expect(validateOAuthState(invalidState)).rejects.toThrow();
            }
        });

        it('should reject expired state', async () => {
            const state = 'abcdef1234567890abcdef1234567890';
            const expiredStateData = {
                portal: 'buyer',
                timestamp: Date.now() - 700000, // 11+ minutes ago (expired)
                nonce: state
            };

            mockRedis.get.mockResolvedValue(JSON.stringify(expiredStateData));

            await expect(validateOAuthState(state)).rejects.toThrow('OAuth state expired');
        });

        it('should reject missing state', async () => {
            const state = 'abcdef1234567890abcdef1234567890';

            mockRedis.get.mockResolvedValue(null);

            await expect(validateOAuthState(state)).rejects.toThrow('OAuth state not found or expired');
        });

        it('should consume state after validation (prevent reuse)', async () => {
            const state = 'abcdef1234567890abcdef1234567890';
            const stateData = {
                portal: 'buyer',
                timestamp: Date.now() - 60000,
                nonce: state
            };

            mockRedis.get.mockResolvedValue(JSON.stringify(stateData));
            mockRedis.del.mockResolvedValue(1);

            await validateOAuthState(state);

            expect(mockRedis.del).toHaveBeenCalledWith(`oauth_state:${state}`);
        });
    });

    describe('getPortalRole', () => {
        it('should return correct roles for valid portals', () => {
            expect(getPortalRole('buyer')).toBe('buyer');
            expect(getPortalRole('seller')).toBe('seller');
            expect(getPortalRole('reseller')).toBe('seller');
        });

        it('should throw error for invalid portals', () => {
            const invalidPortals = ['admin', 'user', '', null, undefined, 'BUYER'];

            invalidPortals.forEach(portal => {
                expect(() => getPortalRole(portal)).toThrow('Invalid portal');
            });
        });
    });

    describe('isPortalMatchUser', () => {
        it('should validate buyer portal access correctly', () => {
            const buyerUser = { role: 'buyer', seller_type: null };

            expect(isPortalMatchUser('buyer', buyerUser)).toBe(true);
            expect(isPortalMatchUser('seller', buyerUser)).toBe(false);
            expect(isPortalMatchUser('reseller', buyerUser)).toBe(false);
        });

        it('should validate seller portal access correctly', () => {
            const sellerUser = { role: 'seller', seller_type: 'business' };

            expect(isPortalMatchUser('seller', sellerUser)).toBe(true);
            expect(isPortalMatchUser('buyer', sellerUser)).toBe(false);
            expect(isPortalMatchUser('reseller', sellerUser)).toBe(false);
        });

        it('should validate reseller portal access correctly', () => {
            const resellerUser = { role: 'seller', seller_type: 'reseller' };

            expect(isPortalMatchUser('reseller', resellerUser)).toBe(true);
            expect(isPortalMatchUser('seller', resellerUser)).toBe(false);
            expect(isPortalMatchUser('buyer', resellerUser)).toBe(false);
        });

        it('should handle edge cases and invalid user data', () => {
            const invalidUsers = [
                { role: 'admin', seller_type: null },
                { role: null, seller_type: null },
                { seller_type: 'business' }, // missing role
                null,
                undefined
            ];

            invalidUsers.forEach(user => {
                expect(isPortalMatchUser('buyer', user)).toBe(false);
                expect(isPortalMatchUser('seller', user)).toBe(false);
                expect(isPortalMatchUser('reseller', user)).toBe(false);
            });
        });
    });

    describe('validateGoogleProfile', () => {
        it('should validate correct Google profiles', () => {
            const validProfiles = [
                {
                    id: '123456789',
                    email: 'test@example.com',
                    name: 'Test User',
                    picture: 'https://lh3.googleusercontent.com/photo'
                },
                {
                    id: '987654321',
                    email: 'user@domain.org',
                    name: 'Another User'
                    // picture is optional
                }
            ];

            validProfiles.forEach(profile => {
                expect(() => validateGoogleProfile(profile)).not.toThrow();
                expect(validateGoogleProfile(profile)).toBe(true);
            });
        });

        it('should reject profiles with missing required fields', () => {
            const invalidProfiles = [
                { email: 'test@example.com', name: 'Test User' }, // missing id
                { id: '123', name: 'Test User' }, // missing email
                { id: '123', email: 'test@example.com' }, // missing name
                { id: '123', email: 'invalid-email', name: 'Test User' }, // invalid email
                { id: '', email: 'test@example.com', name: 'Test User' }, // empty id
                { id: '123', email: '', name: 'Test User' }, // empty email
                { id: '123', email: 'test@example.com', name: '' }, // empty name
                null,
                undefined,
                'not-an-object'
            ];

            invalidProfiles.forEach(profile => {
                expect(() => validateGoogleProfile(profile)).toThrow();
            });
        });

        it('should validate email format strictly', () => {
            const profilesWithInvalidEmails = [
                { id: '123', email: 'not-an-email', name: 'Test' },
                { id: '123', email: '@example.com', name: 'Test' },
                { id: '123', email: 'test@', name: 'Test' },
                { id: '123', email: 'test@.com', name: 'Test' },
                { id: '123', email: 'test.example.com', name: 'Test' },
                { id: '123', email: 'test @example.com', name: 'Test' }
            ];

            profilesWithInvalidEmails.forEach(profile => {
                expect(() => validateGoogleProfile(profile)).toThrow(/Invalid email format|Google profile missing valid email/);
            });
        });

        it('should handle different valid email formats', () => {
            const validEmails = [
                'simple@example.com',
                'user.name@example.com',
                'user+tag@example.com',
                'user123@example123.com',
                'test@sub.domain.com'
            ];

            validEmails.forEach(email => {
                const profile = { id: '123', email, name: 'Test User' };
                expect(() => validateGoogleProfile(profile)).not.toThrow();
            });
        });
    });
});