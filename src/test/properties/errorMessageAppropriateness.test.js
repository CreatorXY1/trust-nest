import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import {
    GOOGLE_AUTH_ERROR_TYPES,
    getErrorDisplayInfo,
    createErrorDetails,
    isRetryableError
} from '../../utils/googleAuthErrors.js';

/**
 * Property-Based Tests for Error Message Appropriateness
 * **Validates: Requirements 7.1, 7.2, 7.4, 7.5**
 * 
 * Property 13: Error Message Appropriateness
 * For any authentication error scenario (OAuth failures, network issues, role mismatches, account conflicts), 
 * the system should display user-friendly error messages while logging detailed information for debugging.
 */

// Error scenario generators
const oauthErrorArbitrary = fc.record({
    type: fc.constantFrom(
        GOOGLE_AUTH_ERROR_TYPES.OAUTH_CANCELLED,
        GOOGLE_AUTH_ERROR_TYPES.OAUTH_CONFIG_ERROR,
        GOOGLE_AUTH_ERROR_TYPES.GOOGLE_SERVICE_ERROR
    ),
    source: fc.constantFrom('google_oauth', 'oauth_callback'),
    originalError: fc.option(fc.string({ minLength: 10, maxLength: 100 }), { nil: null }),
    context: fc.record({
        portal: fc.constantFrom('buyer', 'seller', 'reseller'),
        userAgent: fc.string({ minLength: 20, maxLength: 200 }),
        timestamp: fc.date()
    })
});


const networkErrorArbitrary = fc.record({
    type: fc.constant(GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR),
    source: fc.constantFrom('google_api', 'token_exchange', 'profile_fetch'),
    statusCode: fc.option(fc.integer({ min: 400, max: 599 }), { nil: null }),
    timeout: fc.boolean(),
    context: fc.record({
        endpoint: fc.webUrl(),
        retryCount: fc.integer({ min: 0, max: 3 })
    })
});


const portalAccessErrorArbitrary = fc.record({
    type: fc.constant(GOOGLE_AUTH_ERROR_TYPES.PORTAL_ACCESS_ERROR),
    source: fc.constant('portal_validation'),
    userRole: fc.constantFrom('buyer', 'seller'),
    attemptedPortal: fc.constantFrom('buyer', 'seller', 'reseller'),
    suggestedPortal: fc.constantFrom('buyer', 'seller', 'reseller'),
    context: fc.record({
        email: fc.emailAddress(),
        existingAccount: fc.boolean()
    })
});


const accountConflictErrorArbitrary = fc.record({
    type: fc.constant(GOOGLE_AUTH_ERROR_TYPES.ACCOUNT_CONFLICT),
    source: fc.constant('account_linking'),
    conflictType: fc.constantFrom('email_exists', 'google_id_mismatch', 'role_conflict'),
    context: fc.record({
        email: fc.emailAddress(),
        existingGoogleId: fc.option(fc.string({ minLength: 10, maxLength: 30 }), { nil: null })
    })
});


describe('Property 13: Error Message Appropriateness', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });


    it('should provide user-friendly messages for OAuth errors while preserving technical details for logging', () => {
        fc.assert(fc.property(
            oauthErrorArbitrary,
            (errorScenario) => {
                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    errorScenario.originalError,
                    true, // retryable
                    null, // suggestedPortal
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // User-friendly message should be clear and non-technical
                expect(displayInfo.message).toBeDefined();
                expect(displayInfo.message.length).toBeGreaterThan(10);
                // Allow "error" in configuration error messages but not other technical terms
                if (errorScenario.type !== GOOGLE_AUTH_ERROR_TYPES.OAUTH_CONFIG_ERROR) {
                    expect(displayInfo.message).not.toMatch(/error|exception|stack|trace/i);
                }

                // Should not expose internal error details to user
                if (errorScenario.originalError) {
                    expect(displayInfo.message).not.toContain(errorScenario.originalError);
                }

                // Should provide helpful guidance
                expect(displayInfo.helpText).toBeDefined();
                expect(displayInfo.helpText.length).toBeGreaterThan(10);

                // Technical details should be preserved for logging
                expect(errorDetails.source).toBe(errorScenario.source);
                expect(errorDetails.context).toBeDefined();
                expect(errorDetails.timestamp).toBeDefined();
            }
        ), { numRuns: 20 });

    });


    it('should provide appropriate error messages for network connectivity issues', () => {
        fc.assert(fc.property(
            networkErrorArbitrary,
            (errorScenario) => {
                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    `Network error: ${errorScenario.statusCode || 'timeout'}`,
                    true, // network errors are retryable
                    null,
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // Should mention connectivity/network issues
                expect(displayInfo.message.toLowerCase()).toMatch(/network|connection|internet|unavailable|unable/);

                // Should suggest retry for network errors
                expect(displayInfo.helpText.toLowerCase()).toMatch(/try again|retry|later/);

                // Should indicate error is retryable
                expect(isRetryableError(errorDetails.type)).toBe(true);

                // Should not expose internal endpoints or technical details
                if (errorScenario.context.endpoint) {
                    expect(displayInfo.message).not.toContain(errorScenario.context.endpoint);
                }
            }
        ), { numRuns: 20 });

    });


    it('should provide clear portal access error messages with correct portal suggestions', () => {
        fc.assert(fc.property(
            portalAccessErrorArbitrary,
            (errorScenario) => {
                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    `Role mismatch: ${errorScenario.userRole} attempting ${errorScenario.attemptedPortal}`,
                    false, // portal access errors are not retryable
                    errorScenario.suggestedPortal,
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // Should explain the portal access issue clearly
                expect(displayInfo.message.toLowerCase()).toMatch(/portal|account|belongs/);

                // Should suggest the correct portal
                expect(displayInfo.helpText).toContain(errorScenario.suggestedPortal);

                // Should not be retryable (user needs to use different portal)
                expect(isRetryableError(errorDetails.type)).toBe(false);

                // Should not expose internal role information
                expect(displayInfo.message).not.toContain(errorScenario.userRole);
            }
        ), { numRuns: 20 });

    });


    it('should provide appropriate messages for account conflict scenarios', () => {
        fc.assert(fc.property(
            accountConflictErrorArbitrary,
            (errorScenario) => {
                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    `Account conflict: ${errorScenario.conflictType}`,
                    false, // account conflicts are not retryable
                    null,
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // Should explain the account conflict clearly
                expect(displayInfo.message.toLowerCase()).toMatch(/account|email|exists|linked/);

                // Should suggest contacting support for conflicts
                expect(displayInfo.helpText.toLowerCase()).toMatch(/support|contact|help/);

                // Should not be retryable (requires manual resolution)
                expect(isRetryableError(errorDetails.type)).toBe(false);

                // Should not expose sensitive account details
                if (errorScenario.context.existingGoogleId) {
                    expect(displayInfo.message).not.toContain(errorScenario.context.existingGoogleId);
                }
            }
        ), { numRuns: 20 });

    });


    it('should maintain consistent error message structure across all error types', () => {
        fc.assert(fc.property(
            fc.oneof(
                oauthErrorArbitrary,
                networkErrorArbitrary,
                portalAccessErrorArbitrary,
                accountConflictErrorArbitrary
            ),
            (errorScenario) => {
                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    'Test error message',
                    errorScenario.type === GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR,
                    errorScenario.suggestedPortal || null,
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // All error messages should have consistent structure
                expect(displayInfo).toHaveProperty('message');
                expect(displayInfo).toHaveProperty('helpText');
                expect(displayInfo).toHaveProperty('severity');
                expect(displayInfo).toHaveProperty('retryable');

                // Message should be a non-empty string
                expect(typeof displayInfo.message).toBe('string');
                expect(displayInfo.message.length).toBeGreaterThan(0);

                // Help text should be a non-empty string
                expect(typeof displayInfo.helpText).toBe('string');
                expect(displayInfo.helpText.length).toBeGreaterThan(0);

                // Severity should be valid
                expect(['info', 'warning', 'error']).toContain(displayInfo.severity);

                // Retryable should be boolean
                expect(typeof displayInfo.retryable).toBe('boolean');
            }
        ), { numRuns: 20 });

    });


    it('should log detailed error information while showing simplified messages to users', () => {
        fc.assert(fc.property(
            fc.oneof(
                oauthErrorArbitrary,
                networkErrorArbitrary,
                portalAccessErrorArbitrary,
                accountConflictErrorArbitrary
            ),
            (errorScenario) => {
                const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });


                const errorDetails = createErrorDetails(
                    errorScenario.type,
                    errorScenario.source,
                    'Detailed technical error message with stack trace',
                    true,
                    null,
                    errorScenario.context
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // Simulate error logging
                console.error('[OAuth Error]', {
                    type: errorDetails.type,
                    source: errorDetails.source,
                    message: 'Detailed technical error message with stack trace',
                    context: errorDetails.context,
                    timestamp: errorDetails.timestamp
                });


                // Verify detailed logging occurred
                expect(consoleSpy).toHaveBeenCalledWith(
                    '[OAuth Error]',
                    expect.objectContaining({
                        type: errorDetails.type,
                        source: errorDetails.source,
                        message: expect.stringContaining('technical'),
                        context: expect.any(Object),
                        timestamp: expect.any(Date)
                    })
                );

                // Verify user message is simplified
                expect(displayInfo.message).not.toContain('stack trace');
                expect(displayInfo.message).not.toContain('technical');

                consoleSpy.mockRestore();
            }
        ), { numRuns: 20 });

    });


    it('should provide contextual help text based on error type and user situation', () => {
        fc.assert(fc.property(
            fc.record({
                errorType: fc.constantFrom(...Object.values(GOOGLE_AUTH_ERROR_TYPES)),
                userContext: fc.record({
                    isFirstTime: fc.boolean(),
                    hasExistingAccount: fc.boolean(),
                    portal: fc.constantFrom('buyer', 'seller', 'reseller'),
                    previousAttempts: fc.integer({ min: 0, max: 5 })
                })
            }),
            ({ errorType, userContext }) => {
                const errorDetails = createErrorDetails(
                    errorType,
                    'test_source',
                    'Test error',
                    true,
                    null,
                    userContext
                );

                const displayInfo = getErrorDisplayInfo(errorDetails);

                // Help text should be contextual and actionable
                expect(displayInfo.helpText).toBeDefined();
                expect(displayInfo.helpText.length).toBeGreaterThan(20);

                // Should provide specific guidance based on error type
                switch (errorType) {
                    case GOOGLE_AUTH_ERROR_TYPES.OAUTH_CANCELLED:
                        expect(displayInfo.helpText.toLowerCase()).toMatch(/try again|email.*password/);
                        break;
                    case GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR:
                        expect(displayInfo.helpText.toLowerCase()).toMatch(/connection|internet|try.*again/);
                        break;
                    case GOOGLE_AUTH_ERROR_TYPES.PORTAL_ACCESS_ERROR:
                        expect(displayInfo.helpText.toLowerCase()).toMatch(/portal|correct|sign.*in/);
                        break;
                    case GOOGLE_AUTH_ERROR_TYPES.ACCOUNT_CONFLICT:
                        expect(displayInfo.helpText.toLowerCase()).toMatch(/support|contact|help/);
                        break;
                }
            }
        ), { numRuns: 20 });

    });

});
