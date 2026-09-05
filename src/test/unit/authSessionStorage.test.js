import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_TOKEN_KEY, clearAuthToken, getAuthToken, setAuthToken } from '../../utils/authSession';

// ── Cross-tab session persistence (the bug this fix addresses) ───────────────
// Prior to this fix, tokens were stored in sessionStorage which is tab-scoped.
// New tabs had an empty sessionStorage and were rendered as unauthenticated.
// Tokens are now stored in localStorage, which is shared across all tabs in
// the same browser origin.

describe('authSession — JWT token storage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
    });

    it('writes the token to localStorage (cross-tab accessible)', () => {
        setAuthToken('jwt-abc123');

        expect(localStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'jwt-abc123');
    });

    it('does NOT write the session token to sessionStorage', () => {
        setAuthToken('jwt-abc123');

        expect(sessionStorage.setItem).not.toHaveBeenCalledWith(AUTH_TOKEN_KEY, expect.any(String));
    });

    it('reads the token from localStorage', () => {
        localStorage.getItem.mockReturnValue('jwt-abc123');

        expect(getAuthToken()).toBe('jwt-abc123');
        expect(localStorage.getItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
    });

    it('simulates cross-tab access: token set in one tab is readable in another', () => {
        // Tab 1 writes the token
        setAuthToken('jwt-cross-tab');
        // Tab 2 reads: localStorage.getItem reflects what was written (shared store)
        localStorage.getItem.mockReturnValue('jwt-cross-tab');
        expect(getAuthToken()).toBe('jwt-cross-tab');
    });

    it('returns an empty string when no token is stored', () => {
        localStorage.getItem.mockReturnValue(null);

        expect(getAuthToken()).toBe('');
    });

    it('trims whitespace from tokens on read', () => {
        localStorage.getItem.mockReturnValue('  jwt-padded  ');

        expect(getAuthToken()).toBe('jwt-padded');
    });

    it('clears the token from localStorage on clearAuthToken', () => {
        clearAuthToken();

        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
    });

    it('removes token from localStorage when setAuthToken is called with an empty string', () => {
        setAuthToken('');

        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
        expect(localStorage.setItem).not.toHaveBeenCalled();
    });

    it('removes token from localStorage when setAuthToken is called with a whitespace-only value', () => {
        setAuthToken('   ');

        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
        expect(localStorage.setItem).not.toHaveBeenCalled();
    });

    it('the persistent flag is accepted without error (API compatibility)', () => {
        expect(() => setAuthToken('jwt-abc123', true)).not.toThrow();
        expect(() => setAuthToken('jwt-abc123', false)).not.toThrow();
        // Both store in localStorage regardless
        expect(localStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'jwt-abc123');
    });

    it('persistent=true stores in localStorage (same as non-persistent — consistent behavior)', () => {
        setAuthToken('jwt-persistent', true);
        setAuthToken('jwt-nonpersistent', false);

        // Both calls go to localStorage
        expect(localStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'jwt-persistent');
        expect(localStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'jwt-nonpersistent');
    });
});
