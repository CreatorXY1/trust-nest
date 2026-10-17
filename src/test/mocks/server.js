import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

/**
 * Mock server for all integration tests
 * Provides MSW handlers for OAuth, API, and Google endpoints
 */

// Mock Google OAuth responses
const mockGoogleProfile = {
    id: '123456789012345678901',
    email: 'test@example.com',
    name: 'Test User',
    picture: 'https://lh3.googleusercontent.com/a/test-picture',
    verified_email: true
};

const mockGoogleTokenResponse = {
    access_token: 'ya29.mock-access-token',
    expires_in: 3599,
    token_type: 'Bearer',
    scope: 'openid email profile',
    id_token: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.mock-id-token'
};

// Define handlers
export const handlers = [
    // Google OAuth initiation
    http.get('/api/auth/google', ({ request }) => {
        const url = new URL(request.url);
        const portal = url.searchParams.get('portal');

        if (!['buyer', 'seller'].includes(portal)) {
            return HttpResponse.json({ message: 'Invalid portal specified' }, { status: 400 });
        }

        const state = url.searchParams.get('state') || 'test-state';
        const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=mock-client-id&state=${state}&portal=${portal}`;

        return new Response(null, {
            status: 302,
            headers: { Location: googleAuthUrl }
        });
    }),

    // Google OAuth callback
    http.get('/api/auth/google/callback', ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get('code');
        const state = url.searchParams.get('state');

        if (!code || !state) {
            return HttpResponse.redirect('http://localhost:5173/login?error=OAuth+authorization+failed');
        }

        const token = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.mock-jwt-token';
        return HttpResponse.redirect(`http://localhost:5173/auth/callback?token=${token}&portal=buyer`);
    }),

    // User profile endpoint
    http.get('http://localhost/api/auth/me', ({ request }) => {
        const authHeader = request.headers.get('Authorization');

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return HttpResponse.json({ message: 'Unauthorized' }, { status: 401 });
        }

        return HttpResponse.json({
            user: {
                id: 'user-123',
                email: mockGoogleProfile.email,
                name: mockGoogleProfile.name,
                role: 'buyer',
                seller_type: null,
                avatar_url: mockGoogleProfile.picture,
                is_verified: true,
                google_id: mockGoogleProfile.id
            }
        });
    }),

    // Mock Google token exchange
    http.post('https://oauth2.googleapis.com/token', () => {
        return HttpResponse.json(mockGoogleTokenResponse);
    }),

    // Mock Google profile fetch
    http.get('https://www.googleapis.com/oauth2/v2/userinfo', ({ request }) => {
        const authHeader = request.headers.get('Authorization');

        if (!authHeader || !authHeader.includes('ya29.mock-access-token')) {
            return HttpResponse.json({ error: 'invalid_token' }, { status: 401 });
        }

        return HttpResponse.json(mockGoogleProfile);
    })
];

// Create and export the server
export const server = setupServer(...handlers);
