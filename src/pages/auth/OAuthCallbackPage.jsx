import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Spinner from '../../components/ui/Spinner';

export default function OAuthCallbackPage() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { handleGoogleCallback, logout } = useAuth();
    const [error, setError] = useState(null);
    const [processing, setProcessing] = useState(true);
    const [portal, setPortal] = useState('buyer');

    useEffect(() => {
        const processCallback = async () => {
            try {
                const token = searchParams.get('token');
                const portalParam = searchParams.get('portal') || 'buyer';
                const errorParam = searchParams.get('error');

                setPortal(portalParam);

                if (portalParam === 'seller' || portalParam === 'reseller') {
                    setError('Seller and reseller access is coming soon while TrustNest focuses on the trading market.');
                    setProcessing(false);
                    return;
                }

                // Handle error from backend (shouldn't normally reach here — backend redirects to /login)
                if (errorParam) {
                    setError(decodeURIComponent(errorParam));
                    setProcessing(false);
                    return;
                }

                // Handle missing token
                if (!token) {
                    setError('Authentication failed. No token received.');
                    setProcessing(false);
                    return;
                }

                // Process the Google authentication callback
                const user = await handleGoogleCallback(token);

                if (String(user?.role ?? '').toLowerCase() === 'seller') {
                    logout();
                    setError('Seller and reseller access is coming soon while TrustNest focuses on the trading market.');
                    setProcessing(false);
                    return;
                }

                // Redirect to appropriate portal dashboard
                const redirectPath = getPortalDashboard(portalParam, user);
                navigate(redirectPath, { replace: true });

            } catch (err) {
                console.error('OAuth callback error:', err);
                setError(err.message || 'Authentication failed. Please try again.');
                setProcessing(false);
            }
        };

        processCallback();
    }, [searchParams, navigate, handleGoogleCallback, logout]);

    // Determine the correct dashboard based on portal and user role
    const getPortalDashboard = (portal, user) => {
        // If portal is specified, use it for redirection
        if (portal) {
            switch (portal) {
                case 'seller':
                    return '/seller/dashboard';
                case 'reseller':
                    return '/reseller/dashboard';
                case 'buyer':
                default:
                    return '/';
            }
        }

        // Fallback: redirect based on user role
        if (user?.role === 'seller') {
            if (user.seller_type === 'reseller') {
                return '/reseller/dashboard';
            }
            return '/seller/dashboard';
        }

        // Default to buyer homepage
        return '/';
    };

    if (processing) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <div className="text-center">
                    <Spinner size="lg" className="mx-auto mb-4" />
                    <h2 className="text-xl font-semibold text-slate-900 mb-2">
                        Completing sign in...
                    </h2>
                    <p className="text-slate-600">
                        Please wait while we finish setting up your account.
                    </p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <div className="max-w-md w-full mx-4">
                    <div className="bg-white rounded-lg shadow-sm border p-6 text-center">
                        <div className="w-12 h-12 mx-auto mb-4 bg-red-100 rounded-full flex items-center justify-center">
                            <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                            </svg>
                        </div>
                        <h2 className="text-xl font-semibold text-slate-900 mb-2">
                            Authentication Failed
                        </h2>
                        <p className="text-slate-600 mb-6">
                            {error}
                        </p>
                        <div className="space-y-3">
                            <button
                                onClick={() => navigate(`/login?portal=${portal === 'seller' || portal === 'reseller' ? 'buyer' : portal}`)}
                                className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                            >
                                Try Again
                            </button>
                            <button
                                onClick={() => navigate('/')}
                                className="w-full px-4 py-2 text-slate-600 hover:text-slate-800 transition-colors"
                            >
                                Go Home
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return null;
}
