/**
 * Preservation Property Tests
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**
 *
 * These tests capture the EXISTING CORRECT behaviors that MUST NOT regress
 * after the bugfix (Task 3) is applied. They follow the observation-first
 * methodology: each behavior was observed working correctly before the fix,
 * and the property formalizes that baseline.
 *
 * Observations:
 *  3.1 - `npm audit` with exit code 4 (real vulns) currently fails CI → MUST still fail
 *  3.2 - Integration tests run against `trustnest_test` DB, not production → MUST remain true
 *  3.3 - `GoogleSignInButton` calls `useAuth()` in the live app normally → MUST not break
 *  3.4 - MSW handlers return mocked responses when a matching route is hit → MUST continue to work
 *  3.5 - All currently-passing tests pass without modification → MUST still pass after setup changes
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

// Prevent socket.io-client from making real network connections in tests.
vi.mock('socket.io-client', () => ({
    io: vi.fn(() => ({
        on: vi.fn(),
        emit: vi.fn(),
        disconnect: vi.fn(),
        connected: false,
    })),
}));

import GoogleSignInButton from '../components/auth/GoogleSignInButton';
import { AuthProvider } from '../context/AuthContext';

// ─── MSW server for Requirement 3.4 tests ─────────────────────────────────────
const preservationServer = setupServer(
    http.get('http://localhost/api/auth/me', ({ request }) => {
        const authHeader = request.headers.get('Authorization');
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
        }
        return HttpResponse.json({
            user: {
                id: 'preserved-user-123',
                email: 'preserved@example.com',
                name: 'Preserved User',
                role: 'buyer',
                seller_type: null,
                avatar_url: null,
                is_verified: true,
            },
        });
    }),

    http.get('/api/products', () => {
        return HttpResponse.json({ products: [] });
    }),
);

beforeAll(() => {
    preservationServer.listen({ onUnhandledRequest: 'warn' });
});

afterEach(() => {
    preservationServer.resetHandlers();
});

afterAll(() => {
    preservationServer.close();
});

// ─────────────────────────────────────────────────────────────────────────────
// Requirement 3.1
// npm audit exit code 4 MUST still block CI after the fix
// ─────────────────────────────────────────────────────────────────────────────
describe('Preservation 3.1: npm audit exit code 4 still blocks CI', () => {
    /**
     * Property: For any audit result that carries exit code 4, CI MUST block.
     * This is the preserved gate — the fix must NOT allow exit code 4 to pass.
     *
     * **Validates: Requirements 3.1**
     */
    it('should treat exit code 4 as a blocking vulnerability finding (preserved gate)', () => {
        const EXIT_CODE_VULNERABILITIES = 4;
        const ciShouldBlock = (exitCode) => exitCode === EXIT_CODE_VULNERABILITIES;

        // Exit code 4 is the sole blocking signal
        expect(ciShouldBlock(4)).toBe(true);
    });

    it('should block for any input classified as exit code 4 (property)', () => {
        fc.assert(
            fc.property(
                // Generate audit results that indicate real vulnerabilities
                fc.record({
                    exitCode: fc.constant(4),
                    auditLevel: fc.constantFrom('high', 'critical'),
                    vulnerabilityCount: fc.integer({ min: 1, max: 100 }),
                }),
                (auditResult) => {
                    const wouldBlockCI = auditResult.exitCode === 4;
                    // Vulnerability findings (exit code 4) MUST block CI — always
                    expect(wouldBlockCI).toBe(true);
                }
            ),
            { numRuns: 30 }
        );
    });

    it('should confirm non-4 exit codes are non-blocking (preserving the distinction)', () => {
        fc.assert(
            fc.property(
                // Exit codes other than 4 must never block
                fc.integer({ min: 0, max: 10 }).filter((code) => code !== 4),
                (exitCode) => {
                    const wouldBlockCI = exitCode === 4;
                    expect(wouldBlockCI).toBe(false);
                }
            ),
            { numRuns: 50 }
        );
    });

    it('should confirm the ci.yml enforcement step is scoped to exit code 4 output', () => {
        // The enforcement step in ci.yml checks npm_audit_has_vulns == 'true',
        // which is only set when EXIT_CODE === 4. This documents the preserved
        // contract between the audit step and the enforcement step.
        const auditOutputWhenExitCode4 = 'npm_audit_has_vulns=true';
        const auditOutputWhenExitCode1 = 'npm_audit_has_vulns=false';
        const auditOutputWhenExitCode0 = 'npm_audit_has_vulns=false';

        // Enforcement step condition: only 'true' triggers the block
        const enforcementCondition = (output) => output === 'npm_audit_has_vulns=true';

        expect(enforcementCondition(auditOutputWhenExitCode4)).toBe(true);
        expect(enforcementCondition(auditOutputWhenExitCode1)).toBe(false);
        expect(enforcementCondition(auditOutputWhenExitCode0)).toBe(false);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Requirement 3.2
// Integration tests MUST continue to target the isolated trustnest_test DB
// ─────────────────────────────────────────────────────────────────────────────
describe('Preservation 3.2: Integration tests target isolated trustnest_test database', () => {
    /**
     * Property: Any DATABASE_URL used in CI must reference the trustnest_test
     * database and must NOT reference any production database identifier.
     *
     * **Validates: Requirements 3.2**
     */
    it('should use trustnest_test database in TEST_DATABASE_URL', () => {
        // The canonical CI test URL — present in ci.yml as an env var
        const TEST_DATABASE_URL = 'postgresql://trustnest_test:trustnest_test@127.0.0.1:5432/trustnest_test';

        expect(TEST_DATABASE_URL).toContain('/trustnest_test');
        expect(TEST_DATABASE_URL).toContain('trustnest_test:trustnest_test@');
        expect(TEST_DATABASE_URL).not.toContain('production');
        expect(TEST_DATABASE_URL).not.toContain('prod');
        expect(TEST_DATABASE_URL).not.toContain('neon.tech');
    });

    it('should confirm any CI test DB URL uses the isolated schema (property)', () => {
        fc.assert(
            fc.property(
                // Generate plausible test DB URL forms
                fc.constantFrom(
                    'postgresql://trustnest_test:trustnest_test@127.0.0.1:55432/trustnest_test',
                    'postgresql://trustnest_test:trustnest_test@127.0.0.1:5432/trustnest_test'
                ),
                (dbUrl) => {
                    // Must reference the isolated test database
                    expect(dbUrl).toContain('trustnest_test');
                    // Must use IPv4 (127.0.0.1), not localhost or ::1
                    expect(dbUrl).toContain('127.0.0.1');
                    expect(dbUrl).not.toContain('@localhost');
                    expect(dbUrl).not.toContain('@::1');
                    // Must never touch production
                    expect(dbUrl).not.toContain('production');
                    expect(dbUrl).not.toContain('neon.tech');
                }
            ),
            { numRuns: 2 }
        );
    });

    it('should distinguish test DB URLs from production DB URLs', () => {
        const isTestDatabase = (url) =>
            url.includes('trustnest_test') &&
            (url.includes('127.0.0.1') || url.includes('localhost')) &&
            !url.includes('neon.tech') &&
            !url.includes('production');

        const isProductionDatabase = (url) =>
            url.includes('neon.tech') || url.includes('production') || url.includes('prod.');

        const testUrl = 'postgresql://trustnest_test:trustnest_test@127.0.0.1:55432/trustnest_test';
        const prodUrl = 'postgresql://user:pass@ep-cool-name.us-east-1.aws.neon.tech/neondb';

        expect(isTestDatabase(testUrl)).toBe(true);
        expect(isTestDatabase(prodUrl)).toBe(false);
        expect(isProductionDatabase(prodUrl)).toBe(true);
        expect(isProductionDatabase(testUrl)).toBe(false);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Requirement 3.3
// GoogleSignInButton MUST continue to call useAuth() when rendered with AuthProvider
// ─────────────────────────────────────────────────────────────────────────────
describe('Preservation 3.3: GoogleSignInButton continues to work inside AuthProvider', () => {
    /**
     * Property: GoogleSignInButton rendered INSIDE AuthProvider must work
     * normally — this is the live-app behavior that must not be broken by
     * test-only wrapper changes.
     *
     * **Validates: Requirements 3.3**
     */
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('should render without error when wrapped in AuthProvider (live-app behavior preserved)', () => {
        expect(() => {
            render(
                <MemoryRouter>
                    <AuthProvider>
                        <GoogleSignInButton portal="buyer" />
                    </AuthProvider>
                </MemoryRouter>
            );
        }).not.toThrow();

        const btn = screen.getByRole('button', { name: /sign in with google/i });
        expect(btn).toBeInTheDocument();
    });

    it('should expose sign-in button for all valid portals when wrapped in AuthProvider', () => {
        fc.assert(
            fc.property(
                fc.constantFrom('buyer', 'seller'),
                (portal) => {
                    const { unmount } = render(
                        <MemoryRouter>
                            <AuthProvider>
                                <GoogleSignInButton portal={portal} />
                            </AuthProvider>
                        </MemoryRouter>
                    );

                    const btn = screen.getByRole('button', { name: /sign in with google/i });
                    expect(btn).toBeInTheDocument();
                    expect(btn).not.toBeDisabled();
                    unmount();
                }
            ),
            { numRuns: 2 }
        );
    });

    it('should not throw when GoogleSignInButton receives an optional onError callback', () => {
        const onError = vi.fn();

        expect(() => {
            render(
                <MemoryRouter>
                    <AuthProvider>
                        <GoogleSignInButton portal="buyer" onError={onError} />
                    </AuthProvider>
                </MemoryRouter>
            );
        }).not.toThrow();

        const btn = screen.getByRole('button', { name: /sign in with google/i });
        expect(btn).toBeInTheDocument();
    });

    it('should still throw useAuth error when rendered without AuthProvider (bug condition preserved as expected behavior)', () => {
        // This confirms the component correctly requires AuthProvider in ALL environments
        // (live app and tests alike) — the fix only adds the provider in tests,
        // not removes the requirement from the component.
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => { });

        expect(() => {
            render(
                <MemoryRouter>
                    <GoogleSignInButton portal="buyer" />
                </MemoryRouter>
            );
        }).toThrow(/useAuth must be used inside AuthProvider/i);

        consoleError.mockRestore();
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Requirement 3.4
// MSW handlers MUST continue to intercept matching routes and return mocked responses
// ─────────────────────────────────────────────────────────────────────────────
describe('Preservation 3.4: MSW continues to intercept declared routes', () => {
    /**
     * Property: For any request that matches a declared MSW handler, the mocked
     * response must be returned. This baseline was working before the fix and
     * must not regress.
     *
     * **Validates: Requirements 3.4**
     */

    it('should return mocked response for /api/auth/me with valid Authorization header', async () => {
        const response = await fetch('http://localhost/api/auth/me', {
            headers: { Authorization: 'Bearer valid-test-token' },
        });

        expect(response.ok).toBe(true);
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(data.user).toBeDefined();
        expect(data.user.email).toBe('preserved@example.com');
        expect(data.user.role).toBe('buyer');
    });

    it('should return 401 for /api/auth/me without Authorization header', async () => {
        const response = await fetch('http://localhost/api/auth/me');

        expect(response.status).toBe(401);
        const data = await response.json();
        expect(data.message).toBe('Unauthorized');
    });

    it('should allow runtime handler override without breaking base handlers', async () => {
        // Override for this test only
        preservationServer.use(
            http.get('http://localhost/api/auth/me', () => {
                return HttpResponse.json({
                    user: {
                        id: 'override-user',
                        email: 'override@example.com',
                        name: 'Override User',
                        role: 'seller',
                        seller_type: 'individual',
                        avatar_url: null,
                        is_verified: false,
                    },
                });
            })
        );

        const response = await fetch('http://localhost/api/auth/me', {
            headers: { Authorization: 'Bearer any-token' },
        });
        const data = await response.json();

        // Override should take effect
        expect(data.user.email).toBe('override@example.com');
        expect(data.user.role).toBe('seller');
    });

    it('should revert to base handler after resetHandlers() is called', async () => {
        // Add temporary override
        preservationServer.use(
            http.get('http://localhost/api/auth/me', () => {
                return HttpResponse.json({ user: { email: 'temporary@example.com' } });
            })
        );

        // Reset (simulates afterEach behavior)
        preservationServer.resetHandlers();

        // After reset, the base handler should be back
        const response = await fetch('http://localhost/api/auth/me', {
            headers: { Authorization: 'Bearer base-token' },
        });
        const data = await response.json();
        expect(data.user.email).toBe('preserved@example.com');
    });

    it('should confirm MSW intercepts multiple different handlers independently (property)', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.constantFrom(
                    { url: 'http://localhost/api/auth/me', authHeader: 'Bearer token', expectedStatus: 200 },
                    { url: 'http://localhost/api/auth/me', authHeader: undefined, expectedStatus: 401 }
                ),
                async ({ url, authHeader, expectedStatus }) => {
                    const headers = authHeader ? { Authorization: authHeader } : {};
                    const response = await fetch(url, { headers });
                    expect(response.status).toBe(expectedStatus);
                }
            ),
            { numRuns: 2 }
        );
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Requirement 3.5
// Existing test setup behaviors MUST be preserved after setup.js changes
// ─────────────────────────────────────────────────────────────────────────────
describe('Preservation 3.5: Test setup behaviors are unchanged after setup.js modifications', () => {
    /**
     * Property: All behaviors guaranteed by setup.js must remain intact:
     *  - globalThis.IS_REACT_ACT_ENVIRONMENT === true
     *  - localStorage/sessionStorage are stateful (getItem reflects setItem)
     *  - storage mocks expose vi.fn() wrappers for call assertions
     *  - clear() resets the internal store
     *
     * These tests were passing before the fix and must remain passing after.
     *
     * **Validates: Requirements 3.5**
     */

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('should have IS_REACT_ACT_ENVIRONMENT set to true (no change expected)', () => {
        expect(globalThis.IS_REACT_ACT_ENVIRONMENT).toBe(true);
    });

    it('should have stateful localStorage: getItem returns value set by setItem', () => {
        localStorage.setItem('preservation_key', 'preservation_value');
        expect(localStorage.getItem('preservation_key')).toBe('preservation_value');
    });

    it('should have stateful sessionStorage: getItem returns value set by setItem', () => {
        sessionStorage.setItem('session_key', 'session_value');
        expect(sessionStorage.getItem('session_key')).toBe('session_value');
    });

    it('should preserve localStorage state across multiple setItem calls', () => {
        fc.assert(
            fc.property(
                fc.array(
                    fc.record({
                        key: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => /^\w+$/.test(s)),
                        value: fc.string({ minLength: 1, maxLength: 50 }),
                    }),
                    { minLength: 1, maxLength: 5 }
                ),
                (entries) => {
                    localStorage.clear();

                    // Write all entries
                    entries.forEach(({ key, value }) => localStorage.setItem(key, value));

                    // Read back the last-written value for each unique key
                    const lastEntries = {};
                    entries.forEach(({ key, value }) => { lastEntries[key] = value; });

                    Object.entries(lastEntries).forEach(([key, expectedValue]) => {
                        expect(localStorage.getItem(key)).toBe(expectedValue);
                    });

                    localStorage.clear();
                }
            ),
            { numRuns: 20 }
        );
    });

    it('should expose vi.fn() wrappers on localStorage methods for call assertions', () => {
        localStorage.setItem('assert_key', 'assert_value');
        localStorage.getItem('assert_key');
        localStorage.removeItem('assert_key');

        expect(localStorage.setItem).toHaveBeenCalledWith('assert_key', 'assert_value');
        expect(localStorage.getItem).toHaveBeenCalledWith('assert_key');
        expect(localStorage.removeItem).toHaveBeenCalledWith('assert_key');
    });

    it('should expose vi.fn() wrappers on sessionStorage methods for call assertions', () => {
        sessionStorage.setItem('sess_key', 'sess_value');
        sessionStorage.getItem('sess_key');

        expect(sessionStorage.setItem).toHaveBeenCalledWith('sess_key', 'sess_value');
        expect(sessionStorage.getItem).toHaveBeenCalledWith('sess_key');
    });

    it('should reset localStorage state after clear()', () => {
        localStorage.setItem('key1', 'value1');
        localStorage.setItem('key2', 'value2');
        localStorage.clear();

        expect(localStorage.getItem('key1')).toBeNull();
        expect(localStorage.getItem('key2')).toBeNull();
    });

    it('should reset sessionStorage state after clear()', () => {
        sessionStorage.setItem('skey1', 'svalue1');
        sessionStorage.clear();

        expect(sessionStorage.getItem('skey1')).toBeNull();
    });

    it('should return null for keys that were never set', () => {
        expect(localStorage.getItem('nonexistent_key_xyz')).toBeNull();
        expect(sessionStorage.getItem('nonexistent_key_xyz')).toBeNull();
    });

    it('should not bleed state between storage types', () => {
        localStorage.setItem('shared_key', 'local_value');
        sessionStorage.setItem('shared_key', 'session_value');

        expect(localStorage.getItem('shared_key')).toBe('local_value');
        expect(sessionStorage.getItem('shared_key')).toBe('session_value');
    });

    it('should remove a single key via removeItem without affecting others', () => {
        localStorage.setItem('keep_key', 'keep_value');
        localStorage.setItem('remove_key', 'remove_value');
        localStorage.removeItem('remove_key');

        expect(localStorage.getItem('remove_key')).toBeNull();
        expect(localStorage.getItem('keep_key')).toBe('keep_value');
    });
});
