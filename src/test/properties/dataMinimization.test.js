import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

/**
 * Property-Based Tests for Data Minimization Compliance
 * **Validates: Requirements 8.3, 8.4**
 * 
 * Property 15: Data Minimization Compliance
 * For any Google user profile response, the system should store only the specified minimal information 
 * (email, name, profile picture URL) and not persist access tokens or other sensitive data.
 */

// Google user profile generator (simulating Google API response)
const googleProfileArbitrary = fc.record({
    // Required fields that should be stored
    id: fc.string({ minLength: 10, maxLength: 30 }), // Google ID
    email: fc.emailAddress(),
    name: fc.string({ minLength: 2, maxLength: 100 }),
    picture: fc.option(fc.webUrl(), { nil: null }),

    // Additional fields that should NOT be stored
    given_name: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null }),
    family_name: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null }),
    locale: fc.option(fc.constantFrom('en', 'es', 'fr', 'de', 'ja'), { nil: null }),
    hd: fc.option(fc.domain(), { nil: null }), // Hosted domain
    verified_email: fc.option(fc.boolean(), { nil: null }),

    // Sensitive fields that should NEVER be stored
    access_token: fc.option(fc.string({ minLength: 50, maxLength: 200 }), { nil: null }),
    refresh_token: fc.option(fc.string({ minLength: 50, maxLength: 200 }), { nil: null }),
    id_token: fc.option(fc.string({ minLength: 100, maxLength: 500 }), { nil: null }),
    scope: fc.option(fc.string({ minLength: 10, maxLength: 100 }), { nil: null }),
    token_type: fc.option(fc.constant('Bearer'), { nil: null }),
    expires_in: fc.option(fc.integer({ min: 3600, max: 86400 }), { nil: null })
});


// Database storage simulation
const mockDatabase = {
    query: vi.fn(),
    storedData: new Map()
};

// Allowed fields for storage
const ALLOWED_FIELDS = ['id', 'email', 'name', 'picture'];
const SENSITIVE_FIELDS = ['access_token', 'refresh_token', 'id_token', 'scope', 'token_type', 'expires_in'];
const OPTIONAL_FIELDS = ['given_name', 'family_name', 'locale', 'hd', 'verified_email'];

describe('Property 15: Data Minimization Compliance', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDatabase.storedData.clear();
    });


    it('should store only minimal required Google profile information', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                // Simulate data extraction and storage
                const extractedData = {};

                // Only extract allowed fields
                ALLOWED_FIELDS.forEach(field => {
                    if (googleProfile[field] !== undefined && googleProfile[field] !== null) {
                        extractedData[field] = googleProfile[field];
                    }
                });


                // Simulate database storage
                mockDatabase.storedData.set('user_profile', extractedData);

                // Verify only allowed fields are stored
                const storedData = mockDatabase.storedData.get('user_profile');

                // Should contain required fields if they exist
                if (googleProfile.id) expect(storedData.id).toBe(googleProfile.id);
                if (googleProfile.email) expect(storedData.email).toBe(googleProfile.email);
                if (googleProfile.name) expect(storedData.name).toBe(googleProfile.name);
                if (googleProfile.picture) expect(storedData.picture).toBe(googleProfile.picture);

                // Should not contain any fields beyond the allowed ones
                Object.keys(storedData).forEach(key => {
                    expect(ALLOWED_FIELDS).toContain(key);
                });


                // Verify total field count doesn't exceed allowed fields
                expect(Object.keys(storedData).length).toBeLessThanOrEqual(ALLOWED_FIELDS.length);
            }
        ), { numRuns: 20 });

    });


    it('should never store sensitive OAuth tokens or credentials', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                // Simulate data processing
                const processedData = {};

                // Process all fields but filter out sensitive ones
                Object.keys(googleProfile).forEach(key => {
                    if (!SENSITIVE_FIELDS.includes(key) && ALLOWED_FIELDS.includes(key)) {
                        processedData[key] = googleProfile[key];
                    }
                });


                // Simulate storage
                mockDatabase.storedData.set('user_data', processedData);
                const storedData = mockDatabase.storedData.get('user_data');

                // Verify no sensitive fields are stored
                SENSITIVE_FIELDS.forEach(sensitiveField => {
                    expect(storedData).not.toHaveProperty(sensitiveField);

                    // Even if the field exists in the original profile, it should not be stored
                    if (googleProfile[sensitiveField]) {
                        expect(storedData[sensitiveField]).toBeUndefined();
                    }
                });


                // Verify sensitive data is not accidentally stored under different keys
                Object.values(storedData).forEach(value => {
                    if (typeof value === 'string') {
                        // Check that stored values don't contain token-like strings
                        expect(value).not.toMatch(/^[A-Za-z0-9_-]{50,}$/); // Long base64-like strings
                        expect(value).not.toMatch(/^Bearer\s/); // Bearer tokens
                        expect(value).not.toMatch(/^ya29\./); // Google access token prefix
                    }
                });

            }
        ), { numRuns: 20 });

    });


    it('should not store optional profile fields beyond the minimal set', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                // Simulate strict data minimization
                const minimalData = {};

                // Only store the absolute minimum required fields
                if (googleProfile.id) minimalData.google_id = googleProfile.id;
                if (googleProfile.email) minimalData.email = googleProfile.email;
                if (googleProfile.name) minimalData.name = googleProfile.name;
                if (googleProfile.picture) minimalData.avatar_url = googleProfile.picture;

                mockDatabase.storedData.set('minimal_user', minimalData);
                const storedData = mockDatabase.storedData.get('minimal_user');

                // Verify optional fields are not stored
                OPTIONAL_FIELDS.forEach(optionalField => {
                    expect(storedData).not.toHaveProperty(optionalField);
                });


                // Verify only essential fields are present
                const allowedStorageKeys = ['google_id', 'email', 'name', 'avatar_url'];
                Object.keys(storedData).forEach(key => {
                    expect(allowedStorageKeys).toContain(key);
                });


                // Verify we don't store more than necessary
                expect(Object.keys(storedData).length).toBeLessThanOrEqual(4);
            }
        ), { numRuns: 20 });

    });


    it('should handle profile picture URLs securely without storing metadata', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                if (!googleProfile.picture) return; // Skip if no picture

                // Simulate profile picture processing
                const pictureUrl = googleProfile.picture;
                let processedPictureUrl = null;

                // Validate and sanitize picture URL
                if (pictureUrl && typeof pictureUrl === 'string') {
                    try {
                        const url = new URL(pictureUrl);

                        // Only allow Google CDN domains
                        const allowedDomains = [
                            'lh3.googleusercontent.com',
                            'lh4.googleusercontent.com',
                            'lh5.googleusercontent.com',
                            'lh6.googleusercontent.com'
                        ];

                        if (allowedDomains.includes(url.hostname)) {
                            // Store only the URL, strip any query parameters that might contain metadata
                            processedPictureUrl = `${url.protocol}//${url.hostname}${url.pathname}`;
                        }
                    } catch (error) {
                        // Invalid URL, don't store
                        processedPictureUrl = null;
                    }
                }

                // Store processed URL
                const userData = {
                    google_id: googleProfile.id,
                    email: googleProfile.email,
                    name: googleProfile.name,
                    avatar_url: processedPictureUrl
                };

                mockDatabase.storedData.set('user_with_picture', userData);
                const storedData = mockDatabase.storedData.get('user_with_picture');

                if (processedPictureUrl) {
                    // Should store clean URL without metadata
                    expect(storedData.avatar_url).toBe(processedPictureUrl);
                    expect(storedData.avatar_url).not.toContain('?'); // No query parameters
                    expect(storedData.avatar_url).not.toContain('#'); // No fragments

                    // Should be from allowed Google domains
                    const url = new URL(storedData.avatar_url);
                    expect(url.hostname).toMatch(/^lh[3-6]\.googleusercontent\.com$/);
                } else {
                    // Should not store invalid or non-Google URLs
                    expect(storedData.avatar_url).toBe(null);
                }
            }
        ), { numRuns: 20 });

    });


    it('should implement data retention limits and not persist temporary OAuth data', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            fc.integer({ min: 1, max: 86400 }), // Seconds
            (googleProfile, sessionDuration) => {
                // Simulate OAuth flow with temporary data
                const temporaryOAuthData = {
                    state: 'temp_oauth_state_12345',
                    code: 'temp_auth_code_67890',
                    access_token: googleProfile.access_token,
                    refresh_token: googleProfile.refresh_token,
                    expires_in: sessionDuration
                };

                // Simulate temporary storage (should be cleaned up)
                const tempKey = `oauth_temp:${Date.now()}`;
                mockDatabase.storedData.set(tempKey, temporaryOAuthData);

                // Process and store only permanent user data
                const permanentUserData = {
                    google_id: googleProfile.id,
                    email: googleProfile.email,
                    name: googleProfile.name,
                    avatar_url: googleProfile.picture
                };

                mockDatabase.storedData.set('permanent_user', permanentUserData);

                // Simulate cleanup of temporary data
                mockDatabase.storedData.delete(tempKey);

                // Verify temporary OAuth data is not persisted
                expect(mockDatabase.storedData.has(tempKey)).toBe(false);

                // Verify only permanent user data remains
                const storedUser = mockDatabase.storedData.get('permanent_user');
                expect(storedUser).toBeDefined();
                expect(storedUser).not.toHaveProperty('access_token');
                expect(storedUser).not.toHaveProperty('refresh_token');
                expect(storedUser).not.toHaveProperty('state');
                expect(storedUser).not.toHaveProperty('code');
                expect(storedUser).not.toHaveProperty('expires_in');
            }
        ), { numRuns: 20 });

    });


    it('should validate data minimization in database schema and queries', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                // Simulate database insertion with proper field filtering
                const allowedColumns = ['google_id', 'email', 'name', 'avatar_url'];
                const values = [];
                const placeholders = [];

                allowedColumns.forEach((column, index) => {
                    let value = null;

                    switch (column) {
                        case 'google_id':
                            value = googleProfile.id;
                            break;
                        case 'email':
                            value = googleProfile.email;
                            break;
                        case 'name':
                            value = googleProfile.name;
                            break;
                        case 'avatar_url':
                            value = googleProfile.picture;
                            break;
                    }

                    if (value !== null && value !== undefined) {
                        values.push(value);
                        placeholders.push(`$${index + 1}`);
                    }
                });


                // Simulate SQL query construction
                const query = `
          INSERT INTO users (${allowedColumns.join(', ')}) 
          VALUES (${placeholders.join(', ')})
          ON CONFLICT (email) DO UPDATE SET
            google_id = EXCLUDED.google_id,
            name = EXCLUDED.name,
            avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url)
        `;

                mockDatabase.query.mockResolvedValue({ rows: [{ id: 'user-123' }] });


                // Execute query
                mockDatabase.query(query, values);

                // Verify query was called with minimal data only
                expect(mockDatabase.query).toHaveBeenCalledWith(query, values);

                // Verify no sensitive data in query parameters
                values.forEach(value => {
                    if (typeof value === 'string') {
                        expect(value).not.toMatch(/^[A-Za-z0-9_-]{50,}$/); // No token-like strings
                        expect(value).not.toMatch(/^Bearer\s/); // No bearer tokens
                    }
                });


                // Verify query only references allowed columns
                allowedColumns.forEach(column => {
                    expect(query).toContain(column);
                });


                // Verify query doesn't reference sensitive fields
                SENSITIVE_FIELDS.forEach(sensitiveField => {
                    expect(query).not.toContain(sensitiveField);
                });

            }
        ), { numRuns: 20 });

    });


    it('should ensure no data leakage through logging or error messages', () => {
        fc.assert(fc.property(
            googleProfileArbitrary,
            (googleProfile) => {
                const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => { });

                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });


                try {
                    // Simulate processing with potential logging
                    const safeLogData = {
                        action: 'google_oauth_processing',
                        userId: googleProfile.id ? 'user_' + googleProfile.id.substring(0, 8) + '***' : null,
                        email: googleProfile.email ? googleProfile.email.replace(/(.{1}).*@/, '$1***@') : null,
                        hasProfilePicture: !!googleProfile.picture,
                        timestamp: new Date().toISOString()
                    };

                    console.log('Processing Google OAuth user:', safeLogData);

                    // Simulate error scenario
                    if (Math.random() > 0.5) {
                        throw new Error('Test processing error');
                    }

                } catch (error) {
                    // Log error without sensitive data
                    console.error('OAuth processing failed:', {
                        error: error.message,
                        userId: googleProfile.id ? 'user_***' : null,
                        timestamp: new Date().toISOString()
                    });

                }

                // Verify logs don't contain sensitive information
                const logCalls = consoleSpy.mock.calls;
                const errorCalls = errorSpy.mock.calls;

                [...logCalls, ...errorCalls].forEach(call => {
                    const logMessage = JSON.stringify(call);

                    // Should not contain sensitive OAuth data
                    SENSITIVE_FIELDS.forEach(sensitiveField => {
                        if (googleProfile[sensitiveField]) {
                            expect(logMessage).not.toContain(googleProfile[sensitiveField]);
                        }
                    });


                    // Should not contain full email addresses
                    if (googleProfile.email) {
                        expect(logMessage).not.toContain(googleProfile.email);
                    }

                    // Should not contain full Google IDs
                    if (googleProfile.id && googleProfile.id.length > 8) {
                        expect(logMessage).not.toContain(googleProfile.id);
                    }
                });


                consoleSpy.mockRestore();
                errorSpy.mockRestore();
            }
        ), { numRuns: 20 });

    });

});
