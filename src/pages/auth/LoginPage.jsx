import { useMemo, useState, useEffect, useRef } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import { PageLoader } from '../../components/ui/Spinner';
import { getPortalHome as getAuthenticatedHome } from '../../utils/authSession';
import {
  getErrorDisplayInfo,
  getErrorSeverityClasses,
  createErrorDetails,
  GOOGLE_AUTH_ERROR_TYPES
} from '../../utils/googleAuthErrors';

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
  return portalConfig ? portalConfig.title : portal === 'seller' ? 'Seller Portal' : portal;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login, logout, loading, isAuthenticated, user } = useAuth();

  const [form, setForm] = useState({
    email: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorDetails, setErrorDetails] = useState(null);
  const portalRedirectTimer = useRef(null);

  useEffect(() => {
    return () => {
      if (portalRedirectTimer.current) clearTimeout(portalRedirectTimer.current);
    };
  }, []);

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
  if (isAuthenticated) return <Navigate to={getAuthenticatedHome(user)} replace />;

  function choosePortal(portal) {
    if (portal === 'seller') {
      setPortalLoading(true);
      if (portalRedirectTimer.current) clearTimeout(portalRedirectTimer.current);
      portalRedirectTimer.current = setTimeout(() => {
        navigate('/seller/login', { replace: true, state: { from: location.state?.from } });
      }, 500);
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
      });
      const user = authData?.user ?? authData;

      if (!isPortalMatchUser(selectedPortal, user)) {
        logout();

        // Determine the correct portal for better error messaging
        const userRole = user.role?.toLowerCase();
        let correctPortal = 'buyer';

        if (userRole === 'seller') {
          correctPortal = 'seller';
        }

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

      // If there was an explicit redirect (user clicked a protected route before auth),
      // only honor it when it belongs to the same portal the user selected. Otherwise
      // send the user to the selected portal home to avoid accidental cross-portal redirects.
      const hasExplicitRedirect = redirectTo !== '/';
      if (hasExplicitRedirect) {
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

      // Categorize login errors for better user experience
      let errorType = GOOGLE_AUTH_ERROR_TYPES.UNKNOWN_ERROR;
      let retryable = true;

      if (errorMessage.includes('Invalid email or password') || errorMessage.includes('credentials')) {
        errorType = 'INVALID_CREDENTIALS';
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

  return (
    <>
      {portalLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 backdrop-blur-sm">
          <div className="rounded-2xl border border-sky-200 bg-white px-6 py-5 text-center shadow-xl">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-sky-600" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700">Preparing seller sign in...</p>
            <p className="mt-1 text-xs text-slate-500">Please wait a moment.</p>
          </div>
        </div>
      )}

      <div className="max-w-md mx-auto">
        <article className="glass rounded-2xl p-6 md:p-7">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h1 className="text-3xl font-display font-bold">Sign In</h1>
          </div>

          <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50/70 p-1">
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => choosePortal('buyer')}
                aria-pressed={selectedPortal === 'buyer'}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${selectedPortal === 'buyer'
                  ? 'bg-white text-sky-700 shadow-sm ring-1 ring-sky-200'
                  : 'text-slate-600 hover:text-sky-700'
                  }`}
              >
                Sign in as customer
              </button>
              <button
                type="button"
                onClick={() => choosePortal('seller')}
                aria-pressed={selectedPortal === 'seller'}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${selectedPortal === 'seller'
                  ? 'bg-white text-sky-700 shadow-sm ring-1 ring-sky-200'
                  : 'text-slate-600 hover:text-sky-700'
                  }`}
              >
                Sign in as Seller
              </button>
            </div>
          </div>

          <p className="text-slate-muted mb-6">Access your buyer account and continue shopping securely.</p>

          {error && (
            <div className="space-y-3 mb-4">
              {(() => {
                const errorInfo = getErrorDisplayInfo(errorDetails || { type: null, rawMessage: error, retryable: false }, error);
                const errorClasses = getErrorSeverityClasses(errorInfo.severity);

                return (
                  <div className={errorClasses}>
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

          <form onSubmit={handleSubmit} className="space-y-3">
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
            <div className="text-right -mt-1">
              <Link to="/forgot-password" className="text-xs text-gold-500 hover:text-gold-600">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" fullWidth loading={submitting}>
              Sign In
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-3 bg-white text-gray-400">or</span>
            </div>
          </div>

          <GoogleSignInButton
            portal="buyer"
            disabled={submitting}
            fullWidth
          />

          <p className="text-sm text-slate-muted mt-5 text-center">
            New to TrustNest?{' '}
            <Link to="/register?type=buyer" className="text-gold-500 hover:text-gold-600">
              Create an account
            </Link>
          </p>
        </article>
      </div>
    </>
  );
}
