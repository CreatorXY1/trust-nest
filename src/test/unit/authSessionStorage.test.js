import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_TOKEN_KEY, clearAuthToken, getAuthToken, setAuthToken } from '../../utils/authSession';

describe('authSession storage hardening', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
    });

    it('stores new tokens in sessionStorage and removes legacy localStorage copies', () => {
        setAuthToken('jwt-session-token');

        expect(sessionStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'jwt-session-token');
        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
        expect(localStorage.setItem).not.toHaveBeenCalledWith(AUTH_TOKEN_KEY, expect.any(String));
    });

    it('migrates a legacy localStorage token to sessionStorage on read', () => {
        sessionStorage.getItem.mockReturnValue('');
        localStorage.getItem.mockReturnValue('legacy-token');

        expect(getAuthToken()).toBe('legacy-token');
        expect(sessionStorage.setItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY, 'legacy-token');
        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
    });

    it('clears both current and legacy token stores', () => {
        clearAuthToken();

        expect(sessionStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
        expect(localStorage.removeItem).toHaveBeenCalledWith(AUTH_TOKEN_KEY);
    });
});
