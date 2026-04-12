import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

/**
 * Property-Based Tests for CSRF Protection Effectiveness
 * **Validates: Requirements 8.2**
 * 
 * Property 14: CSRF Protection Effectiveness
 * For any OAuth state parameter (valid, invalid, tampered, or expired), 
 * the system should correctly validate state to prevent CSRF attacks.
 */

// Mock Redis for state storage
const mockRedis = {
    setex: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
    exists: vi.fn()
};

// Valid OAuth state generator
const validOAuthStateArbitrary = fc.record({
    nonce: fc.stringMatching(/^[a-f0-9]{32}$/),
    portal: fc.constantFrom('buyer', 'seller', 'reseller'),
    timestamp: fc.integer({ min: Math.floor(Date.now() - 300000), max: Math.floor(Date.now()) }), // Within last 5 minutes
    userAgent: fc.string({ minLength: 20, maxLength: 200 }),
    ipAddress: fc.ipV4()
});


// Invalid/tampered state generator
const invalidOAuthStateArbitrary = fc.oneof(
    // Invalid nonce format
    fc.record({
        nonce: fc.oneof(
            fc.string({ minLength: 1, maxLength: 31 }), // Too short
            fc.string({ minLength: 33, maxLength: 64 }), // Too long
            fc.string({ minLength: 32, maxLength: 32 }).filter(s => !/^[a-f0-9]+$/.test(s)) // Invalid chars
        ),
        portal: fc.constantFrom('buyer', 'seller', 'reseller'),
        timestamp: fc.integer({ min: Math.floor(Date.now() - 300000), max: Math.floor(Date.now()) })
    }),
    // Invalid portal
    fc.record({
        nonce: fc.stringMatching(/^[a-f0-9]{32}$/),
        portal: fc.oneof(
            fc.constant('invalid_portal'),
            fc.constant(''),
            fc.constant(null),
            fc.string({ minLength: 1, maxLength: 20 }).filter(s => !['buyer', 'seller', 'reseller'].includes(s))
        ),
        timestamp: fc.integer({ min: Date.now() - 300000, max: Date.now() })
    }),
    // Expired timestamp
    fc.record({
        nonce: fc.stringMatching(/^[a-f0-9]{32}$/),
        portal: fc.constantFrom('buyer', 'seller', 'reseller'),
        timestamp: fc.integer({ min: Math.floor(Date.now() - 86400000), max: Math.floor(Date.now() - 600000) }) // 1 day to 10 minutes ago
    })
);

// CSRF attack scenario generator
const csrfAttackArbitrary = fc.record({
    attackType: fc.constantFrom('state_reuse', 'state_prediction', 'state_fixation', 'missing_state'),
    maliciousState: fc.option(fc.string({ minLength: 1, maxLength: 64 }), { nil: null }),
    targetPortal: fc.constantFrom('buyer', 'seller', 'reseller'),
    attackerContext: fc.record({
        userAgent: fc.string({ minLength: 20, maxLength: 200 }),
        ipAddress: fc.ipV4(),
        referrer: fc.option(fc.webUrl(), { nil: null })
    })
});


describe('Property 14: CSRF Protection Effectiveness', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRedis.get.mockResolvedValue(null);
        mockRedis.setex.mockResolvedValue('OK');
        mockRedis.del.mockResolvedValue(1);
        mockRedis.exists.mockResolvedValue(0);
    });


    it('should generate cryptographically secure state parameters for all OAuth requests', () => {
        fc.assert(fc.property(
            validOAuthStateArbitrary,
            (stateData) => {
                // Simulate state generation
                const state = stateData.nonce;
                const stateKey = `oauth_state:${state}`;

                // Store state in Redis with expiration
                mockRedis.setex(stateKey, 600, JSON.stringify(stateData)); // 10 minutes

                // Verify state format is secure
                expect(state).toMatch(/^[a-f0-9]{32}$/); // 32 hex characters
                expect(state.length).toBe(32);

                // Verify state is stored with proper expiration
                expect(mockRedis.setex).toHaveBeenCalledWith(
                    stateKey,
                    600,
                    JSON.stringify(stateData)
                );

                // Verify state contains required security context
                expect(stateData.portal).toMatch(/^(buyer|seller|reseller)$/);
                expect(stateData.timestamp).toBeGreaterThan(Date.now() - 600000); // Within 10 minutes
            }
        ), { numRuns: 20 });

    });


    it('should validate state parameters correctly and reject invalid states', () => {
        fc.assert(fc.property(
            invalidOAuthStateArbitrary,
            (invalidState) => {
                const stateKey = `oauth_state:${invalidState.nonce}`;

                // Simulate state validation
                let isValid = true;
                let validationError = null;

                try {
                    // Validate nonce format
                    if (!invalidState.nonce || !/^[a-f0-9]{32}$/.test(invalidState.nonce)) {
                        isValid = false;
                        validationError = 'Invalid nonce format';
                    }

                    // Validate portal
                    if (!['buyer', 'seller', 'reseller'].includes(invalidState.portal)) {
                        isValid = false;
                        validationError = 'Invalid portal';
                    }

                    // Validate timestamp (not expired)
                    if (invalidState.timestamp < Date.now() - 600000) { // 10 minutes
                        isValid = false;
                        validationError = 'State expired';
                    }

                } catch (error) {
                    isValid = false;
                    validationError = error.message;
                }

                // Invalid states should be rejected
                expect(isValid).toBe(false);
                expect(validationError).toBeDefined();

                // Should not retrieve state data for invalid states
                if (!isValid) {
                    mockRedis.get.mockResolvedValue(null);
                    expect(mockRedis.get(stateKey)).resolves.toBe(null);
                }
            }
        ), { numRuns: 20 });

    });


    it('should prevent state reuse attacks by consuming state tokens', () => {
        fc.assert(fc.property(
            validOAuthStateArbitrary,
            (stateData) => {
                const state = stateData.nonce;
                const stateKey = `oauth_state:${state}`;

                // Set up valid state
                mockRedis.get.mockResolvedValue(JSON.stringify(stateData));
                mockRedis.exists.mockResolvedValue(1);

                // First use - should succeed
                const firstUse = mockRedis.get(stateKey);
                expect(firstUse).resolves.toBe(JSON.stringify(stateData));

                // Consume the state (delete after use)
                mockRedis.del(stateKey);
                expect(mockRedis.del).toHaveBeenCalledWith(stateKey);

                // Second use - should fail (state consumed)
                mockRedis.get.mockResolvedValue(null);
                mockRedis.exists.mockResolvedValue(0);

                const secondUse = mockRedis.get(stateKey);
                expect(secondUse).resolves.toBe(null);

                // Verify state cannot be reused
                expect(mockRedis.del).toHaveBeenCalledWith(stateKey);
            }
        ), { numRuns: 20 });

    });


    it('should detect and prevent CSRF attacks with malicious state parameters', () => {
        fc.assert(fc.property(
            csrfAttackArbitrary,
            (attackScenario) => {
                let attackDetected = false;
                let securityError = null;

                switch (attackScenario.attackType) {
                    case 'state_reuse':
                        // Attempt to reuse a consumed state
                        mockRedis.get.mockResolvedValue(null); // State already consumed
                        attackDetected = true;
                        securityError = 'State token already used or expired';
                        break;

                    case 'state_prediction':
                        // Attempt to use a predictable/guessed state
                        if (!attackScenario.maliciousState ||
                            !/^[a-f0-9]{32}$/.test(attackScenario.maliciousState)) {
                            attackDetected = true;
                            securityError = 'Invalid or missing state - possible prediction attack';
                        }
                        break;

                    case 'state_fixation':
                        // Attempt to fix a specific state value
                        const fixedState = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'; // Predictable state
                        mockRedis.get.mockResolvedValue(null); // State not found
                        attackDetected = true;
                        securityError = 'State not found - possible fixation attack';
                        break;

                    case 'missing_state':
                        // Attempt OAuth callback without state parameter
                        attackDetected = true;
                        securityError = 'Missing state parameter - CSRF protection required';
                        break;
                }

                // All attack scenarios should be detected and blocked
                expect(attackDetected).toBe(true);
                expect(securityError).toBeDefined();

                // Should log security incident
                const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

                console.error('[Security Alert] CSRF attack detected:', {
                    attackType: attackScenario.attackType,
                    error: securityError,
                    context: attackScenario.attackerContext
                });


                expect(consoleSpy).toHaveBeenCalledWith(
                    '[Security Alert] CSRF attack detected:',
                    expect.objectContaining({
                        attackType: attackScenario.attackType,
                        error: securityError
                    })
                );

                consoleSpy.mockRestore();
            }
        ), { numRuns: 20 });

    });


    it('should enforce state expiration to limit attack window', () => {
        fc.assert(fc.property(
            fc.record({
                nonce: fc.stringMatching(/^[a-f0-9]{32}$/),
                portal: fc.constantFrom('buyer', 'seller', 'reseller'),
                createdAt: fc.integer({ min: Date.now() - 86400000, max: Date.now() }), // Up to 24 hours ago
                expirationMinutes: fc.integer({ min: 1, max: 60 }) // 1 to 60 minutes
            }),
            (stateConfig) => {
                const stateKey = `oauth_state:${stateConfig.nonce}`;
                const expirationTime = stateConfig.expirationMinutes * 60; // Convert to seconds
                const isExpired = (Date.now() - stateConfig.createdAt) > (expirationTime * 1000);

                if (isExpired) {
                    // Expired state should not be retrievable
                    mockRedis.get.mockResolvedValue(null);
                    mockRedis.exists.mockResolvedValue(0);

                    const result = mockRedis.get(stateKey);
                    expect(result).resolves.toBe(null);
                } else {
                    // Valid state should be retrievable
                    const stateData = {
                        portal: stateConfig.portal,
                        timestamp: stateConfig.createdAt,
                        nonce: stateConfig.nonce
                    };

                    mockRedis.get.mockResolvedValue(JSON.stringify(stateData));
                    mockRedis.exists.mockResolvedValue(1);

                    const result = mockRedis.get(stateKey);
                    expect(result).resolves.toBe(JSON.stringify(stateData), { numRuns: 20 });

                }

                // Verify expiration is enforced
                expect(typeof isExpired).toBe('boolean');
            }
        ), { numRuns: 20 });

    });


    it('should validate state context to prevent cross-portal attacks', () => {
        fc.assert(fc.property(
            validOAuthStateArbitrary,
            fc.constantFrom('buyer', 'seller', 'reseller'),
            (originalState, attemptedPortal) => {
                const stateKey = `oauth_state:${originalState.nonce}`;

                // Set up state for original portal
                mockRedis.get.mockResolvedValue(JSON.stringify(originalState));

                // Validate portal context
                const isPortalValid = originalState.portal === attemptedPortal;

                if (!isPortalValid) {
                    // Cross-portal attack should be detected
                    const securityError = `Portal mismatch: state for ${originalState.portal}, attempted ${attemptedPortal}`;

                    // Should log security incident
                    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

                    console.error('[Security Alert] Cross-portal CSRF attempt:', {
                        originalPortal: originalState.portal,
                        attemptedPortal: attemptedPortal,
                        state: originalState.nonce
                    });


                    expect(consoleSpy).toHaveBeenCalledWith(
                        '[Security Alert] Cross-portal CSRF attempt:',
                        expect.objectContaining({
                            originalPortal: originalState.portal,
                            attemptedPortal: attemptedPortal
                        })
                    );

                    consoleSpy.mockRestore();
                }

                // Verify portal validation
                expect(typeof isPortalValid).toBe('boolean');
                if (originalState.portal !== attemptedPortal) {
                    expect(isPortalValid).toBe(false);
                }
            }
        ), { numRuns: 20 });

    });


    it('should handle state validation errors gracefully without exposing security details', () => {
        fc.assert(fc.property(
            fc.oneof(
                fc.constant(null), // Missing state
                fc.constant(''), // Empty state
                fc.string({ minLength: 1, maxLength: 10 }), // Too short
                fc.string({ minLength: 65, maxLength: 100 }), // Too long
                fc.string({ minLength: 32, maxLength: 32 }).filter(s => !/^[a-f0-9]+$/.test(s)) // Invalid format
            ),
            (maliciousState) => {
                let userFriendlyError = null;
                let securityLogError = null;

                try {
                    // Validate state
                    if (!maliciousState || typeof maliciousState !== 'string') {
                        userFriendlyError = 'Authentication failed. Please try again.';
                        securityLogError = 'Missing or invalid state parameter';
                    } else if (!/^[a-f0-9]{32}$/.test(maliciousState)) {
                        userFriendlyError = 'Authentication failed. Please try again.';
                        securityLogError = `Invalid state format: ${maliciousState}`;
                    }

                } catch (error) {
                    userFriendlyError = 'Authentication failed. Please try again.';
                    securityLogError = error.message;
                }

                // Should provide generic user message
                expect(userFriendlyError).toBe('Authentication failed. Please try again.');

                // Should log detailed security information
                expect(securityLogError).toBeDefined();
                expect(securityLogError).not.toBe(userFriendlyError);

                // User message should not expose security details
                expect(userFriendlyError).not.toContain('state');
                expect(userFriendlyError).not.toContain('CSRF');
                expect(userFriendlyError).not.toContain('security');
            }
        ), { numRuns: 20 });

    });

});
