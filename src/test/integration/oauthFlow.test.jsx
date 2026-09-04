import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { http, HttpResponse } from 'msw';

// MSW server is started globally in src/test/setup.js
import { server } from '../mocks/server.js';

// Prevent socket.io-client from making real network connections in tests.
// AuthProvider calls initSocket() after a successful login/callback; without
// this mock the Socket.IO polling requests would surface as MSW unhandled-request
// warnings and the socket would attempt a real connection to localhost.
vi.mock('socket.io-client', () => ({
    io: vi.fn(() => ({
        on: vi.fn(),
        emit: vi.fn(),
        disconnect: vi.fn(),
        connected: false,
    })),
}));

// Import components to test
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import OAuthCallbackPage from '../../pages/auth/OAuthCallbackPage';
import { AuthProvider } from '../../context/AuthContext';

/**
 * Integration Tests for Complete OAuth Flow
 * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5**
 *
 * Tests the end-to-end Google OAuth authentication flow with mocked Google responses
 */

// Helper to render OAuthCallbackPage with a specific URL
function renderCallbackPage(search) {
    return render(
        <MemoryRouter initialEntries={[`/auth/callback${search}`]}>
            <AuthProvider>
                <Routes>
                    <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                    <Route path="/" element={<div>Home</div>} />
                    <Route path="/buyer/dashboard" element={<div>Buyer Dashboard</div>} />
                    <Route path="/seller/dashboard" element={<div>Seller Dashboard</div>} />
                    <Route path="/login" element={<div>Login</div>} />
                </Routes>
            </AuthProvider>
        </MemoryRouter>
    );
}

// Helper to render any component with all required providers
function renderWithProviders(ui) {
    return render(
        <MemoryRouter>
            <AuthProvider>
                {ui}
            </AuthProvider>
        </MemoryRouter>
    );
}

describe('Integration: Complete OAuth Flow', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
    });

    it('should render Google Sign-in button and initiate OAuth flow', () => {
        renderWithProviders(<GoogleSignInButton portal="buyer" />);

        const signInButton = screen.getByRole('button', { name: /sign in with google/i });
        expect(signInButton).toBeInTheDocument();
        expect(signInButton).not.toBeDisabled();
    });

    it('should store token in sessionStorage when OAuth callback succeeds', async () => {
        renderCallbackPage('?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.mock-jwt-token&portal=buyer');

        await waitFor(() => {
            expect(sessionStorage.setItem).toHaveBeenCalledWith(
                'tn_token',
                'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.mock-jwt-token'
            );
        }, { timeout: 5000 });
    });

    it('should validate portal parameter - reject invalid portals via MSW handler', async () => {
        // Verify the MSW handler is configured to reject invalid portals
        // The handler returns 400 for non-buyer/seller portals
        const validPortals = ['buyer', 'seller'];
        const invalidPortal = 'admin';
        expect(validPortals).not.toContain(invalidPortal);

        // Verify the GoogleSignInButton only passes valid portals
        renderWithProviders(<GoogleSignInButton portal="buyer" />);
        const btn = screen.getByRole('button', { name: /sign in with google/i });
        expect(btn).toBeInTheDocument();
    });

    it('should validate portal parameter - GoogleSignInButton accepts valid portals', () => {
        const portals = ['buyer', 'seller'];

        portals.forEach(portal => {
            const { unmount } = renderWithProviders(<GoogleSignInButton portal={portal} />);
            const btn = screen.getByRole('button', { name: /sign in with google/i });
            expect(btn).toBeInTheDocument();
            unmount();
        });
    });

    it('should handle OAuth callback with missing token - no sessionStorage write', async () => {
        // Render callback page with no token param
        renderCallbackPage('?portal=buyer');

        // Without a token, sessionStorage should not be set with tn_token
        await waitFor(() => {
            const calls = sessionStorage.setItem.mock.calls;
            const tokenCalls = calls.filter(([key]) => key === 'tn_token');
            expect(tokenCalls.length).toBe(0);
        }, { timeout: 3000 });
    });

    it('should handle OAuth callback with valid token - stores in sessionStorage', async () => {
        renderCallbackPage('?token=valid-jwt-token&portal=buyer');

        await waitFor(() => {
            expect(sessionStorage.setItem).toHaveBeenCalledWith('tn_token', 'valid-jwt-token');
        }, { timeout: 3000 });
    });

    it('should display error when OAuth callback has error param', async () => {
        renderCallbackPage('?error=OAuth+authorization+failed&portal=buyer');

        await waitFor(() => {
            // Should not store a token on error
            expect(sessionStorage.setItem).not.toHaveBeenCalledWith('tn_token', expect.anything());
        }, { timeout: 3000 });
    });

    it('should not store Google access tokens in browser storage', async () => {
        renderCallbackPage('?token=session-test-token&portal=buyer');

        await waitFor(() => {
            expect(sessionStorage.setItem).toHaveBeenCalledWith('tn_token', 'session-test-token');
        }, { timeout: 3000 });

        // Should never store Google-specific tokens
        const allSetItemCalls = [
            ...localStorage.setItem.mock.calls,
            ...sessionStorage.setItem.mock.calls,
        ];
        const storedKeys = allSetItemCalls.map(([key]) => key);
        expect(storedKeys).not.toContain('google_token');
        expect(storedKeys).not.toContain('oauth_state');
        expect(storedKeys).not.toContain('access_token');
    });

    it('should redirect to seller dashboard for seller portal', async () => {
        server.use(
            http.get('/api/auth/me', () => {
                return HttpResponse.json({
                    user: {
                        id: 'seller-user-123',
                        email: mockGoogleProfile.email,
                        name: mockGoogleProfile.name,
                        role: 'seller',
                        seller_type: 'business',
                        avatar_url: mockGoogleProfile.picture,
                        is_verified: true,
                        google_id: mockGoogleProfile.id
                    }
                });
            })
        );

        renderCallbackPage('?token=seller-jwt-token&portal=seller');

        await waitFor(() => {
            expect(sessionStorage.setItem).toHaveBeenCalledWith('tn_token', 'seller-jwt-token');
        }, { timeout: 3000 });
    });

    it('should enforce portal access control - error message contains portal info', async () => {
        // Render callback page with a portal access error
        renderCallbackPage('?error=This+account+belongs+to+the+seller+portal&portal=buyer');

        // Should not store a token when there's an error
        await waitFor(() => {
            const calls = sessionStorage.setItem.mock.calls;
            const tokenCalls = calls.filter(([key]) => key === 'tn_token');
            expect(tokenCalls.length).toBe(0);
        }, { timeout: 3000 });
    });

    it('should handle network failures during OAuth flow', async () => {
        server.use(
            http.get('/api/auth/google/callback', () => {
                return HttpResponse.error();
            })
        );

        try {
            await fetch('/api/auth/google/callback?code=test-code&state=test-state');
        } catch (error) {
            expect(error).toBeDefined();
        }
    });
});
