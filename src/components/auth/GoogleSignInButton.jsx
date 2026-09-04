import { useState } from 'react';
import { buildApiUrl } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { getDeviceToken } from '../../utils/authSession';

// Google Icon SVG component
function GoogleIcon() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
            />
            <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
            />
            <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
            />
            <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
            />
        </svg>
    );
}

export default function GoogleSignInButton({
    portal,
    disabled = false,
    className = '',
    fullWidth = false,
    companyEmail = '',
    onError = null // Optional error callback
}) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const { user } = useAuth();

    const handleGoogleSignIn = () => {
        if (disabled || loading) return;

        // Clear any previous errors
        setError(null);

        // Validate portal parameter (client-side UX guard — backend also validates)
        if (!portal || !['buyer', 'seller'].includes(portal)) {
            const errorMsg = 'Invalid portal selected. Please refresh the page and try again.';
            setError(errorMsg);
            if (onError) onError(errorMsg);
            return;
        }
        if (portal === 'seller' && !String(companyEmail ?? '').trim()) {
            const errorMsg = 'Enter your company email before continuing with Google sign-in.';
            setError(errorMsg);
            if (onError) onError(errorMsg);
            return;
        }

        setLoading(true);

        // The backend owns OAuth state generation, storage, and validation.
        // We navigate directly — the browser follows the full redirect chain natively:
        //   /api/auth/google → accounts.google.com → /api/auth/google/callback → /auth/callback
        //
        // Using fetch + redirect:'manual' is WRONG: the browser returns an opaque redirect
        // response (status 0, Location: null) for cross-origin redirects, so we can never
        // read the Location header. Direct navigation avoids that entirely.
        const params = new URLSearchParams({
            portal,
            ...(portal === 'seller' ? { companyEmail: String(companyEmail).trim() } : {}),
        });
        const storedToken = getDeviceToken(user?.id, portal);
        if (storedToken) params.set('deviceToken', storedToken);
        const oauthUrl = buildApiUrl(`/auth/google?${params.toString()}`);

        window.location.href = oauthUrl;
        // Note: setLoading(false) is intentionally omitted — the page is navigating away.
    };

    // Determine button state and styling
    const isDisabled = disabled || loading;
    const hasError = !!error;

    return (
        <div className="space-y-2">
            <button
                onClick={handleGoogleSignIn}
                disabled={isDisabled}
                className={`
                    inline-flex items-center justify-center gap-3
                    px-5 py-2.5 text-sm font-medium rounded-[10px]
                    bg-white text-gray-700 border border-gray-300
                    hover:bg-gray-50 hover:border-gray-400
                    active:scale-95 transition-all duration-200
                    disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none
                    ${fullWidth ? 'w-full' : ''}
                    ${hasError ? 'border-red-300 bg-red-50' : ''}
                    ${className}
                `}
                type="button"
                aria-label={loading ? 'Signing in with Google...' : 'Sign in with Google'}
            >
                {loading ? (
                    <span className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                    <GoogleIcon />
                )}
                <span>
                    {loading ? 'Signing in...' : 'Sign in with Google'}
                </span>
            </button>

            {/* Error display for button-specific errors */}
            {error && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
                    <div className="flex items-center justify-between gap-2">
                        <span>{error}</span>
                        <button
                            type="button"
                            onClick={() => setError(null)}
                            className="text-red-400 hover:text-red-600 transition-colors"
                            aria-label="Dismiss error"
                        >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
