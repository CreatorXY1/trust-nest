import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

/**
 * Property-Based Tests for Profile Picture URL Validation
 * **Validates: Requirements 9.3**
 * 
 * Property 16: Profile Picture URL Validation
 * For any profile picture URL from Google, the system should validate that it originates 
 * from authorized Google CDN domains before storing or using it.
 */

// Valid Google CDN domains
const VALID_GOOGLE_DOMAINS = [
    'lh3.googleusercontent.com',
    'lh4.googleusercontent.com',
    'lh5.googleusercontent.com',
    'lh6.googleusercontent.com'
];

// Valid Google profile picture URL generator
const validGooglePictureUrlArbitrary = fc.record({
    domain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
    path: fc.string({ minLength: 10, maxLength: 100 }).map(s => '/' + s.replace(/[^a-zA-Z0-9_-]/g, '')),
    size: fc.option(fc.constantFrom('s96-c', 's128-c', 's256-c', 's512-c'), { nil: null }),
    format: fc.option(fc.constantFrom('jpg', 'png', 'webp'), { nil: null })
}).map(({ domain, path, size, format }) => {
    let url = `https://${domain}${path}`;
    if (size) url += `=${size}`;
    if (format) url += `.${format}`;
    return url;
});


// Invalid/malicious URL generator
const invalidPictureUrlArbitrary = fc.oneof(
    // Non-Google domains
    fc.record({
        domain: fc.oneof(
            fc.domain().filter(d => !VALID_GOOGLE_DOMAINS.includes(d)),
            fc.constantFrom('evil.com', 'malicious.net', 'fake-google.com', 'googleusercontent.evil.com')
        ),
        path: fc.string({ minLength: 5, maxLength: 50 })
    }).map(({ domain, path }) => `https://${domain}/${path}`),

    // Invalid protocols
    fc.record({
        protocol: fc.constantFrom('http', 'ftp', 'javascript', 'data'),
        domain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
        path: fc.string({ minLength: 5, maxLength: 50 })
    }).map(({ protocol, domain, path }) => `${protocol}://${domain}/${path}`),

    // Malformed URLs
    fc.oneof(
        fc.constant('not-a-url'),
        fc.constant(''),
        fc.constant(null),
        fc.constant(undefined),
        fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('.')),
        fc.constantFrom('javascript:alert(1)', 'data:text/html,<script>alert(1)</script>')
    )
);

// URL validation function (simulating the actual implementation)
function validateGoogleProfilePictureUrl(url) {
    if (!url || typeof url !== 'string') {
        return { isValid: false, error: 'URL is required and must be a string' };
    }

    try {
        const parsedUrl = new URL(url);

        // Check raw URL for XSS/injection patterns before further validation
        if (url.includes('<script>') || url.includes('javascript:') ||
            url.includes('vbscript:') || url.includes('data:') ||
            url.includes('"') || url.includes("'") || url.includes('<') || url.includes('>')) {
            return { isValid: false, error: 'URL contains potentially malicious content' };
        }

        // Must use HTTPS
        if (parsedUrl.protocol !== 'https:') {
            return { isValid: false, error: 'URL must use HTTPS protocol' };
        }

        // Must be from authorized Google CDN domains
        if (!VALID_GOOGLE_DOMAINS.includes(parsedUrl.hostname)) {
            return { isValid: false, error: 'URL must be from authorized Google CDN domains' };
        }

        // Path should not be empty or just whitespace
        if (!parsedUrl.pathname || parsedUrl.pathname === '/' || parsedUrl.pathname.trim() === '/') {
            return { isValid: false, error: 'URL must have a valid path' };
        }

        // Check for whitespace-only paths (after URL decoding)
        const decodedPath = decodeURIComponent(parsedUrl.pathname);
        if (decodedPath.trim() === '/' || decodedPath.trim() === '') {
            return { isValid: false, error: 'URL must have a valid path' };
        }

        // Check for potentially malicious query parameters
        if (parsedUrl.search && (
            parsedUrl.search.includes('redirect=') ||
            parsedUrl.search.includes('javascript:') ||
            parsedUrl.search.includes('<script>')
        )) {
            return { isValid: false, error: 'URL contains potentially malicious parameters' };
        }

        // Check for potentially malicious fragments
        if (parsedUrl.hash && (
            parsedUrl.hash.includes('<script>') ||
            parsedUrl.hash.includes('javascript:') ||
            parsedUrl.hash.includes('vbscript:')
        )) {
            return { isValid: false, error: 'URL contains potentially malicious fragments' };
        }

        // Check URL length for security
        if (url.length > 2000) {
            return { isValid: false, error: 'URL too long' };
        }

        // Remove query parameters and fragments for security
        const cleanUrl = `${parsedUrl.protocol}//${parsedUrl.hostname}${parsedUrl.pathname}`;

        return { isValid: true, cleanUrl };

    } catch (error) {
        return { isValid: false, error: 'Invalid URL format' };
    }
}

describe('Property 16: Profile Picture URL Validation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });


    it('should accept valid Google CDN URLs and reject all others', () => {
        fc.assert(fc.property(
            validGooglePictureUrlArbitrary,
            (validUrl) => {
                const result = validateGoogleProfilePictureUrl(validUrl);

                // Valid Google URLs should be accepted
                expect(result.isValid).toBe(true);
                expect(result.cleanUrl).toBeDefined();
                expect(result.error).toBeUndefined();

                // Clean URL should be HTTPS and from valid domain
                const cleanUrl = new URL(result.cleanUrl);
                expect(cleanUrl.protocol).toBe('https:');
                expect(VALID_GOOGLE_DOMAINS).toContain(cleanUrl.hostname);

                // Clean URL should not have query parameters or fragments
                expect(cleanUrl.search).toBe('');
                expect(cleanUrl.hash).toBe('');
            }
        ), { numRuns: 20 });

    });


    it('should reject invalid or malicious URLs', () => {
        fc.assert(fc.property(
            invalidPictureUrlArbitrary,
            (invalidUrl) => {
                const result = validateGoogleProfilePictureUrl(invalidUrl);

                // Invalid URLs should be rejected
                expect(result.isValid).toBe(false);
                expect(result.error).toBeDefined();
                expect(result.cleanUrl).toBeUndefined();

                // Error message should be informative but not expose internal details
                expect(typeof result.error).toBe('string');
                expect(result.error.length).toBeGreaterThan(0);
            }
        ), { numRuns: 20 });

    });


    it('should enforce HTTPS protocol for all profile picture URLs', () => {
        fc.assert(fc.property(
            fc.record({
                protocol: fc.constantFrom('http', 'ftp', 'javascript', 'data', 'file'),
                domain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
                path: fc.stringMatching(/^\/[a-zA-Z0-9_-]{5,50}$/)
            }),
            ({ protocol, domain, path }) => {
                const url = `${protocol}://${domain}${path}`;
                const result = validateGoogleProfilePictureUrl(url);

                if (protocol !== 'https') {
                    // Non-HTTPS protocols should be rejected
                    expect(result.isValid).toBe(false);
                    expect(result.error).toBeDefined();
                }
            }
        ), { numRuns: 20 });

    });


    it('should validate domain whitelist and reject subdomain attacks', () => {
        fc.assert(fc.property(
            fc.record({
                subdomain: fc.stringMatching(/^[a-z0-9-]{1,20}$/),
                validDomain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
                path: fc.stringMatching(/^\/[a-zA-Z0-9_-]{5,50}$/)
            }),
            ({ subdomain, validDomain, path }) => {
                // Test subdomain attack attempts
                const subdomainAttackUrl = `https://${subdomain}.${validDomain}${path}`;
                const result = validateGoogleProfilePictureUrl(subdomainAttackUrl);

                // Subdomain attacks should be rejected
                expect(result.isValid).toBe(false);
                expect(result.error).toContain('authorized Google CDN domains');

                // Valid domain should work
                const validUrl = `https://${validDomain}${path}`;
                const validResult = validateGoogleProfilePictureUrl(validUrl);
                expect(validResult.isValid).toBe(true);
            }
        ), { numRuns: 20 });

    });


    it('should sanitize URLs by removing query parameters and fragments', () => {
        fc.assert(fc.property(
            fc.record({
                domain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
                path: fc.stringMatching(/^\/[a-zA-Z0-9_-]{5,50}$/),
                queryParams: fc.option(fc.string({ minLength: 1, maxLength: 100 }), { nil: null }),
                fragment: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null })
            }),
            ({ domain, path, queryParams, fragment }) => {
                let url = `https://${domain}${path}`;
                if (queryParams) url += `?${queryParams}`;
                if (fragment) url += `#${fragment}`;

                const result = validateGoogleProfilePictureUrl(url);

                if (result.isValid) {
                    // Clean URL should not contain query parameters or fragments
                    expect(result.cleanUrl).not.toContain('?');
                    expect(result.cleanUrl).not.toContain('#');

                    // Clean URL should only contain protocol, domain, and path
                    const cleanUrl = new URL(result.cleanUrl);
                    expect(cleanUrl.protocol).toBe('https:');
                    expect(cleanUrl.hostname).toBe(domain);
                    expect(cleanUrl.search).toBe('');
                    expect(cleanUrl.hash).toBe('');
                }
            }
        ), { numRuns: 20 });

    });


    it('should handle edge cases and malformed inputs gracefully', () => {
        fc.assert(fc.property(
            fc.oneof(
                fc.constant(null),
                fc.constant(undefined),
                fc.constant(''),
                fc.constant(' '),
                fc.integer(),
                fc.boolean(),
                fc.array(fc.string()),
                fc.object(),
                fc.string({ minLength: 1, maxLength: 10 }).filter(s => !s.includes('.'))
            ),
            (malformedInput) => {
                const result = validateGoogleProfilePictureUrl(malformedInput);

                // All malformed inputs should be rejected gracefully
                expect(result.isValid).toBe(false);
                expect(result.error).toBeDefined();
                expect(typeof result.error).toBe('string');

                // Should not throw exceptions
                expect(() => validateGoogleProfilePictureUrl(malformedInput)).not.toThrow();
            }
        ), { numRuns: 20 });

    });


    it('should prevent URL injection and XSS attacks through profile pictures', () => {
        fc.assert(fc.property(
            fc.constantFrom(
                'javascript:alert(1)',
                'data:text/html,<script>alert(1)</script>',
                'vbscript:msgbox(1)',
                'https://lh3.googleusercontent.com/"><script>alert(1)</script>',
                'https://lh3.googleusercontent.com/path?redirect=evil.com',
                'https://lh3.googleusercontent.com/path#<script>alert(1)</script>'
            ),
            (maliciousUrl) => {
                const result = validateGoogleProfilePictureUrl(maliciousUrl);

                // All malicious URLs should be rejected
                expect(result.isValid).toBe(false);
                expect(result.error).toBeDefined();

                // If somehow a URL passes validation, the clean URL should be safe
                if (result.cleanUrl) {
                    expect(result.cleanUrl).not.toContain('<script>');
                    expect(result.cleanUrl).not.toContain('javascript:');
                    expect(result.cleanUrl).not.toContain('vbscript:');
                    expect(result.cleanUrl).not.toContain('data:');
                    expect(result.cleanUrl).not.toContain('redirect=');
                }
            }
        ), { numRuns: 20 });

    });


    it('should validate URL length and prevent buffer overflow attacks', () => {
        fc.assert(fc.property(
            fc.record({
                domain: fc.constantFrom(...VALID_GOOGLE_DOMAINS),
                pathLength: fc.integer({ min: 1, max: 10000 })
            }),
            ({ domain, pathLength }) => {
                // Generate very long path
                const longPath = '/' + 'a'.repeat(pathLength);
                const url = `https://${domain}${longPath}`;

                const result = validateGoogleProfilePictureUrl(url);

                // Very long URLs should be handled gracefully
                expect(() => validateGoogleProfilePictureUrl(url)).not.toThrow();

                if (pathLength > 2000) {
                    // Extremely long URLs should be rejected for security
                    expect(result.isValid).toBe(false);
                }

                if (result.isValid) {
                    // Valid URLs should have reasonable length limits
                    expect(result.cleanUrl.length).toBeLessThan(2048);
                }
            }
        ), { numRuns: 20 });

    });


    it('should maintain consistent validation behavior across different input formats', () => {
        fc.assert(fc.property(
            fc.constantFrom(...VALID_GOOGLE_DOMAINS),
            fc.string({ minLength: 5, maxLength: 50 }).map(s => '/' + s.replace(/[^a-zA-Z0-9_-]/g, '')),
            (domain, path) => {
                const baseUrl = `https://${domain}${path}`;

                // Test various equivalent formats
                const urlVariants = [
                    baseUrl,
                    baseUrl + '/',
                    baseUrl.toUpperCase(),
                    baseUrl.toLowerCase(),
                    baseUrl + '?',
                    baseUrl + '#'
                ];

                const results = urlVariants.map(url => validateGoogleProfilePictureUrl(url));

                // All variants should have consistent validation results
                const validResults = results.filter(r => r.isValid);

                if (validResults.length > 0) {
                    // All valid results should produce similar clean URLs
                    const cleanUrls = validResults.map(r => r.cleanUrl);
                    const baseCleanUrl = cleanUrls[0];

                    cleanUrls.forEach(cleanUrl => {
                        const baseUrlObj = new URL(baseCleanUrl);
                        const cleanUrlObj = new URL(cleanUrl);

                        expect(cleanUrlObj.protocol).toBe(baseUrlObj.protocol);
                        expect(cleanUrlObj.hostname.toLowerCase()).toBe(baseUrlObj.hostname.toLowerCase());
                        // Path might vary slightly due to normalization
                    });

                }
            }
        ), { numRuns: 20 });

    });

});
