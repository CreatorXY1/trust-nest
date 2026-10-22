import { useMemo, useState, useEffect } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import OtpVerificationModal from '../../components/auth/OtpVerificationModal';
import { PageLoader } from '../../components/ui/Spinner';
import { getPortalHome as getAuthenticatedHome } from '../../utils/authSession';
import AuthExperienceShell from '../../components/auth/AuthExperienceShell';
import {
  getErrorDisplayInfo,
  getErrorSeverityClasses,
  createErrorDetails,
  GOOGLE_AUTH_ERROR_TYPES
} from '../../utils/googleAuthErrors';

const OTP_EXPIRES_IN_SECONDS = 5 * 60;

const LOGIN_PORTALS = [
  {
    value: 'buyer',
    title: 'Buyer Portal',
    blurb: 'Shop products, manage orders, and track escrow payments.',
    loginTitle: 'Sign In',
    loginSubtitle: 'Access your buyer account and continue shopping securely.',
    registerHref: '/register?type=buyer',
    available: true,
  },
];

function normalizePortal(value) {
  const input = String(value ?? '').trim().toLowerCase();
  if (input === 'buyer') return 'buyer';
  if (input === 'seller') return 'seller';
  return '';
}

function isPortalMatchUser(portal, user) {
  const role = String(user?.role ?? '').toLowerCase();

  if (portal === 'buyer') return role === 'buyer';
  if (portal === 'seller') return role === 'admin' || role === 'seller';
  return false;
}

function getPortalHome(portal) {
  if (portal === 'seller') return '/seller/dashboard';
  return '/buyer/dashboard';
}

function portalFromPath(path) {
  if (!path) return 'buyer';
  try {
    const p = String(path).split('?')[0];
    if (p.startsWith('/seller')) return 'seller';
    return 'buyer';
  } catch {
    return 'buyer';
  }
}

// Helper function to get user-friendly error messages
function getPortalDisplayName(portal) {
  const portalConfig = LOGIN_PORTALS.find(p => p.value === portal);
  return portalConfig ? portalConfig.title : portal === 'seller' ? 'Store Hub Team' : portal;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login, logout, verifyOtp, resendOtp, loading, isAuthenticated, user, storeHubContext } = useAuth();

  const [form, setForm] = useState({
    email: '',
    password: '',
    rememberMe: false,
  });
  const [otpState, setOtpState] = useState({
    isOpen: false,
    otpSessionId: '',
    maskedEmail: '',
    expiresIn: OTP_EXPIRES_IN_SECONDS,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorDetails, setErrorDetails] = useState(null);
  // Enhanced OAuth callback error handling from URL parameters
  useEffect(() => {
    const error = searchParams.get('error');
    const errorType = searchParams.get('type');
    const errorSource = searchParams.get('source');
    const retryable = searchParams.get('retryable') === 'true';
    const suggestedPortal = searchParams.get('suggestedPortal');

    if (error) {
      setError(decodeURIComponent(error));
      setErrorDetails({
        type: errorType,
        source: errorSource,
        retryable: retryable,
        suggestedPortal: suggestedPortal
      });

      // Clean up URL by removing error parameters
      const newSearchParams = new URLSearchParams(searchParams);
      ['error', 'type', 'source', 'retryable', 'suggestedPortal'].forEach(param => {
        newSearchParams.delete(param);
      });

      const newUrl = newSearchParams.toString()
        ? `${location.pathname}?${newSearchParams.toString()}`
        : location.pathname;
      navigate(newUrl, { replace: true });
    }
  }, [searchParams, location.pathname, navigate]);

  const redirectTo = useMemo(() => {
    const fromState = location.state?.from;
    return typeof fromState === 'string' && fromState.trim() ? fromState : '/';
  }, [location.state]);

  const requestedPortal = useMemo(
    () => normalizePortal(searchParams.get('portal')),
    [searchParams]
  );

  const selectedPortal = requestedPortal || 'buyer';

  if (loading) return <PageLoader />;
  if (requestedPortal === 'seller') {
    return <Navigate to="/seller/login" replace state={{ from: location.state?.from }} />;
  }
  // If already authenticated and the destination is the Store Hub registration page,
  // honour it so that a buyer who just signed in is returned to the registration form.
  if (isAuthenticated && location.state?.from === '/store-hub/register-business') {
    return <Navigate to="/store-hub/register-business" replace />;
  }
  if (isAuthenticated) return <Navigate to={getAuthenticatedHome(user, storeHubContext)} replace />;

  function choosePortal(portal) {
    if (portal === 'seller') {
      navigate('/store-hub/login', { replace: true, state: { from: location.state?.from } });
      return;
    }
    navigate(`/login?portal=${portal}`, { replace: true, state: location.state });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!form.email || !form.password) {
      setError('Email and password are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const authData = await login({
        email: form.email.trim(),
        password: form.password,
        portal: selectedPortal,
        rememberMe: form.rememberMe,
      });

      if (authData?.otpRequired) {
        setOtpState({
          isOpen: true,
          otpSessionId: authData.otpSessionId,
          maskedEmail: authData.maskedEmail,
          expiresIn: authData.expiresIn || OTP_EXPIRES_IN_SECONDS,
        });
        return;
      }

      const user = authData?.user ?? authData;
      if (!isPortalMatchUser(selectedPortal, user)) {
        logout();

        const userRole = user.role?.toLowerCase();
        let correctPortal = 'buyer';
        if (userRole === 'seller') correctPortal = 'seller';

        const errorMessage = `This account belongs to the ${getPortalDisplayName(correctPortal)}. Please sign in there instead.`;
        setError(errorMessage);
        setErrorDetails(createErrorDetails(
          GOOGLE_AUTH_ERROR_TYPES.PORTAL_ACCESS_ERROR,
          'email_login',
          errorMessage,
          false,
          correctPortal
        ));
        return;
      }

      const hasExplicitRedirect = redirectTo !== '/';
      if (hasExplicitRedirect) {
        // Always honour an explicit redirect to the Store Hub registration page.
        if (redirectTo === '/store-hub/register-business') {
          navigate(redirectTo, { replace: true });
          return;
        }
        const redirectPortal = portalFromPath(redirectTo);
        if (redirectPortal === selectedPortal) {
          navigate(redirectTo, { replace: true });
          return;
        }
      }
      navigate(getPortalHome(selectedPortal), { replace: true });
    } catch (err) {
      const errorMessage = err.message ?? 'Login failed.';
      setError(errorMessage);

      let errorType = GOOGLE_AUTH_ERROR_TYPES.UNKNOWN_ERROR;
      let retryable = true;

      if (errorMessage.includes('Invalid email or password') || errorMessage.includes('credentials')) {
        errorType = 'INVALID_CREDENTIALS';
        retryable = false;
      } else if (errorMessage.includes('Too many incorrect login attempts') || err.status === 429) {
        errorType = 'RATE_LIMITED';
        retryable = false;
      } else if (errorMessage.includes('network') || errorMessage.includes('timeout')) {
        errorType = GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR;
      } else if (errorMessage.includes('server') || errorMessage.includes('service')) {
        errorType = 'SERVER_ERROR';
      }

      setErrorDetails(createErrorDetails(errorType, 'email_login', errorMessage, retryable));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpVerify({ otpSessionId, code }) {
    const data = await verifyOtp({ otpSessionId, code });
    setOtpState((prev) => ({ ...prev, isOpen: false }));

    const verifiedUser = data?.user ?? data;
    if (!isPortalMatchUser(selectedPortal, verifiedUser)) {
      logout();
      const userRole = verifiedUser?.role?.toLowerCase();
      let correctPortal = 'buyer';
      if (userRole === 'seller') correctPortal = 'seller';
      const errorMessage = `This account belongs to the ${getPortalDisplayName(correctPortal)}. Please sign in there instead.`;
      setError(errorMessage);
      return;
    }

    const hasExplicitRedirect = redirectTo !== '/';
    if (hasExplicitRedirect) {
      // Always honour an explicit redirect to the Store Hub registration page.
      if (redirectTo === '/store-hub/register-business') {
        navigate(redirectTo, { replace: true });
        return;
      }
      const redirectPortal = portalFromPath(redirectTo);
      if (redirectPortal === selectedPortal) {
        navigate(redirectTo, { replace: true });
        return;
      }
    }
    navigate(getPortalHome(selectedPortal), { replace: true });
  }

  return (
    <>
      <OtpVerificationModal
        isOpen={otpState.isOpen}
        onClose={() => setOtpState((prev) => ({ ...prev, isOpen: false }))}
        otpSessionId={otpState.otpSessionId}
        maskedEmail={otpState.maskedEmail}
        expiresIn={otpState.expiresIn}
        onVerify={handleOtpVerify}
        onResend={resendOtp}
        title="Sign In Verification"
        subtitle="For your security, enter the 6-digit verification code sent to your email to complete sign in."
      />

      <AuthExperienceShell experience="buyer">
        <article className="tn-auth-card" aria-labelledby="buyer-login-title">
          <p className="tn-auth-card__eyebrow">Customer account</p>
          <h1 id="buyer-login-title">Sign In</h1>
          <p className="tn-auth-card__description">Pick up where you left off with your marketplace account.</p>

          <div className="tn-auth-switch" role="group" aria-label="Choose sign-in experience">
              <button
                type="button"
                onClick={() => choosePortal('buyer')}
                aria-pressed={selectedPortal === 'buyer'}
                className={`tn-auth-switch__option ${selectedPortal === 'buyer'
                  ? 'is-active'
                  : ''
                  }`}
              >
                <i className="ti ti-user" aria-hidden="true" /> Customer Account
              </button>
              <button
                type="button"
                onClick={() => choosePortal('seller')}
                aria-pressed={selectedPortal === 'seller'}
                className={`tn-auth-switch__option ${selectedPortal === 'seller'
                  ? 'is-active'
                  : ''
                  }`}
              >
                <i className="ti ti-building-store" aria-hidden="true" /> Store Hub Team
              </button>
          </div>

          {error && (
            <div className="space-y-3 mb-4">
              {(() => {
                const errorInfo = getErrorDisplayInfo(errorDetails || { type: null, rawMessage: error, retryable: false }, error);
                const errorClasses = getErrorSeverityClasses(errorInfo.severity);

                return (
                  <div className={errorClasses} role="alert">
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <p>{errorInfo.message}</p>

                        {/* Portal suggestion for role mismatch errors */}
                        {errorInfo.showPortalSuggestion && errorInfo.suggestedPortal && (
                          <div className="mt-2 pt-2 border-t border-current/20">
                            <p className="text-xs opacity-90 mb-2">
                              Try signing in with the correct portal:
                            </p>
                            <button
                              type="button"
                              onClick={() => choosePortal(errorInfo.suggestedPortal)}
                              className="inline-flex items-center gap-1 text-xs bg-current/10 hover:bg-current/20 px-2 py-1 rounded transition-colors"
                            >
                              Switch to {getPortalDisplayName(errorInfo.suggestedPortal)}
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                            </button>
                          </div>
                        )}

                        {/* Help text for retryable errors */}
                        {errorInfo.retryable && errorInfo.helpText && (
                          <div className="mt-2 pt-2 border-t border-current/20">
                            <p className="text-xs opacity-90">
                              {errorInfo.helpText}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Dismiss button */}
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setErrorDetails(null);
                        }}
                        className="opacity-70 hover:opacity-100 transition-opacity"
                        aria-label="Dismiss error"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          <form onSubmit={handleSubmit} className="tn-auth-form">
            <Input
              type="email"
              label="Email"
              required
              autoComplete="email"
              value={form.email}
              onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
            />
            <Input
              type="password"
              label="Password"
              required
              autoComplete="current-password"
              value={form.password}
              onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
            />
            <div className="tn-auth-utility-row">
              <label className="tn-auth-remember">
                <input
                  type="checkbox"
                  checked={form.rememberMe}
                  onChange={(e) => setForm((prev) => ({ ...prev, rememberMe: e.target.checked }))}
                  className="tn-auth-checkbox"
                />
                <span>Remember me</span>
              </label>
              <Link to="/forgot-password" className="tn-auth-link">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" fullWidth loading={submitting} className="tn-auth-primary">
              Sign in <i className="ti ti-arrow-right" aria-hidden="true" />
            </Button>
          </form>

          <div className="tn-auth-divider" aria-hidden="true"><span>or continue with</span></div>
          <div className="tn-auth-google">
            <GoogleSignInButton
              portal="buyer"
              disabled={submitting}
              fullWidth
              className="tn-auth-google__button"
            />
          </div>

          <p className="tn-auth-signup">New to Home Essential & Tools Portal? <Link to="/register?type=buyer" className="tn-auth-link">Create an account</Link></p>
        </article>
      </AuthExperienceShell>
    </>
  );
}
