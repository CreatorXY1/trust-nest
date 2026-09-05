import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Spinner from '../../components/ui/Spinner';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';
import SaveDeviceModal from '../../components/auth/SaveDeviceModal';
import { authAPI } from '../../services/api';
import { setDeviceToken } from '../../utils/authSession';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

function getPortalDashboard(portalName, user) {
    if (portalName) {
        switch (portalName) {
            case 'seller':
                return '/seller/dashboard';
            case 'buyer':
            default:
                return '/buyer/dashboard';
        }
    }

    if (user?.role === 'seller') {
        return '/seller/dashboard';
    }

    return '/buyer/dashboard';
}

export default function OAuthCallbackPage() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { handleGoogleCallback, verifyOtp, resendOtp } = useAuth();
    const [error, setError] = useState(null);
    const [processing, setProcessing] = useState(true);
    const [portal, setPortal] = useState('buyer');
    const [otpState, setOtpState] = useState({
        isOpen: false,
        otpSessionId: '',
        maskedEmail: '',
        expiresIn: OTP_EXPIRES_IN_SECONDS,
    });
    const [saveDeviceState, setSaveDeviceState] = useState(null);
    // shape: { user, portal, redirectPath } — set after verifyOtp() resolves

    useEffect(() => {
        const processCallback = async () => {
            try {
                const token = searchParams.get('token');
                const googleTicket = searchParams.get('googleTicket');
                const portalParam = searchParams.get('portal') || 'buyer';
                const errorParam = searchParams.get('error');

                setPortal(portalParam);

                if (errorParam) {
                    setError(decodeURIComponent(errorParam));
                    setProcessing(false);
                    return;
                }

                if (searchParams.get('otpRequired') === 'true') {
                    setOtpState({
                        isOpen: true,
                        otpSessionId: searchParams.get('otpSessionId') || '',
                        maskedEmail: searchParams.get('maskedEmail') || '',
                        expiresIn: Number(searchParams.get('expiresIn')) || 60,
                    });
                    setProcessing(false);
                    return;
                }

                if (googleTicket) {
                    const regPath = portalParam === 'seller' ? '/seller/register' : '/register';
                    navigate(`${regPath}?googleTicket=${encodeURIComponent(googleTicket)}&portal=${encodeURIComponent(portalParam)}`, { replace: true });
                    return;
                }

                if (!token) {
                    setError('Authentication failed. No token received.');
                    setProcessing(false);
                    return;
                }

                const authData = await handleGoogleCallback(token);
                if (portalParam === 'seller' && authData?.sellerContext?.requiresBusinessSelection) {
                    navigate('/seller/login?select=1', { replace: true });
                    return;
                }
                const user = authData?.user ?? authData;
                const redirectPath = getPortalDashboard(portalParam, user);
                navigate(redirectPath, { replace: true });
            } catch (err) {
                console.error('OAuth callback error:', err);
                setError(err.message || 'Authentication failed. Please try again.');
                setProcessing(false);
            }
        };

        processCallback();
    }, [searchParams, navigate, handleGoogleCallback]);

    async function handleOtpVerify({ otpSessionId, code }) {
        const data = await verifyOtp({ otpSessionId, code });
        setOtpState((prev) => ({ ...prev, isOpen: false }));
        const redirectPath = (portal === 'seller' && data?.sellerContext?.requiresBusinessSelection)
            ? '/seller/login?select=1'
            : getPortalDashboard(portal, data?.user);
        setSaveDeviceState({ user: data?.user ?? data, portal, redirectPath });
        // DO NOT call navigate here — wait for modal response
    }

    async function handleSaveDevice(wantsSave) {
        if (wantsSave) {
            try {
                const result = await authAPI.saveDevice({
                    userId: saveDeviceState.user.id,
                    portal: saveDeviceState.portal,
                });
                setDeviceToken(saveDeviceState.user.id, saveDeviceState.portal, result.deviceToken);
            } catch {
                // best-effort — failure MUST NOT block login (requirement 3.6)
            }
        }
        navigate(saveDeviceState.redirectPath, { replace: true });
    }

    function handleOtpClose() {
        const loginPath = portal === 'seller' ? '/seller/login' : '/login';
        navigate(loginPath, { replace: true });
    }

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
                                onClick={() => navigate(portal === 'seller' ? '/seller/login' : '/login')}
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

    return (
        <>
            <OtpVerificationModal
                isOpen={otpState.isOpen}
                onClose={handleOtpClose}
                otpSessionId={otpState.otpSessionId}
                maskedEmail={otpState.maskedEmail}
                expiresIn={otpState.expiresIn}
                onVerify={handleOtpVerify}
                onResend={resendOtp}
                title="Google Sign-In Verification"
            />
            {saveDeviceState && !processing && !error && (
                <SaveDeviceModal
                    isOpen={true}
                    portal={saveDeviceState.portal}
                    onYes={() => handleSaveDevice(true)}
                    onNo={() => handleSaveDevice(false)}
                />
            )}
        </>
    );
}
