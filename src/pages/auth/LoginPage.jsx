import { useMemo, useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import ComingSoonPanel from '../../components/ui/ComingSoonPanel';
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
    loginTitle: 'Buyer Sign In',
    loginSubtitle: 'Access your buyer account and continue shopping securely.',
    registerHref: '/register?type=buyer',
    available: true,
  },
  {
    value: 'seller',
    title: 'Seller Portal',
    blurb: 'Manage your business store, listings, and fulfillment.',
    loginTitle: 'Seller Sign In',
    loginSubtitle: 'Access your business seller dashboard and operations tools.',
    registerHref: '/register?type=business_seller',
    available: false,
  },
  {
    value: 'reseller',
    title: 'Reseller Portal',
    blurb: 'List and manage pre-owned items in the reseller workspace.',
    loginTitle: 'Reseller Sign In',
    loginSubtitle: 'Access your reseller dashboard for used-item selling.',
    registerHref: '/register?type=reseller',
    available: false,
  },
];

function normalizePortal(value) {
  const input = String(value ?? '').trim().toLowerCase();
  if (input === 'buyer') return 'buyer';
  if (input === 'seller') return 'seller';
  if (input === 'reseller') return 'reseller';
  return '';
}

function isPortalMatchUser(portal, user) {
  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (portal === 'buyer') return role === 'buyer';
  if (portal === 'seller') return role === 'admin' || (role === 'seller' && sellerType !== 'reseller');
  if (portal === 'reseller') return role === 'admin' || (role === 'seller' && sellerType === 'reseller');
  return false;
}

function getPortalHome(portal) {
  if (portal === 'seller') return '/seller/dashboard';
  if (portal === 'reseller') return '/reseller/dashboard';
  return '/';
}

function portalFromPath(path) {
  if (!path) return 'buyer';
  try {
    const p = String(path).split('?')[0];
    if (p.startsWith('/seller')) return 'seller';
    if (p.startsWith('/reseller')) return 'reseller';
    return 'buyer';
  } catch (e) {
    return 'buyer';
  }
}

// Helper function to get user-friendly error messages
function getPortalDisplayName(portal) {
  const portalConfig = LOGIN_PORTALS.find(p => p.value === portal);
  return portalConfig ? portalConfig.title : portal;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login, logout } = useAuth();

  const [form, setForm] = useState({
    email: '',
    password: '',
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

  const selectedPortal = useMemo(
    () => normalizePortal(searchParams.get('portal')),
    [searchParams]
  );

  const selectedPortalConfig = useMemo(
    () => LOGIN_PORTALS.find((item) => item.value === selectedPortal) ?? null,
    [selectedPortal]
  );
  const portalLocked = selectedPortalConfig && !selectedPortalConfig.available;

  function choosePortal(portal) {
    navigate(`/login?portal=${portal}`, { replace: true, state: location.state });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!selectedPortalConfig) {
      setError('Please choose a portal first.');
      return;
    }

    if (!form.email || !form.password) {
      setError('Email and password are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const user = await login({
        email: form.email.trim(),
        password: form.password,
      });

      if (!isPortalMatchUser(selectedPortal, user)) {
        logout();

        // Determine the correct portal for better error messaging
        const userRole = user.role?.toLowerCase();
        const sellerType = user.seller_type?.toLowerCase();
        let correctPortal = 'buyer';

        if (userRole === 'seller' && sellerType === 'reseller') {
          correctPortal = 'reseller';
        } else if (userRole === 'seller') {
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

  if (!selectedPortalConfig) {
    return (
      <div className="max-w-4xl mx-auto">
        <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-7">
          <h1 className="text-3xl font-display font-bold mb-2">Choose Login Portal</h1>
          <p className="text-slate-muted mb-6">Buyer sign in is available now. Seller and reseller access will open later.</p>

          <div className="grid gap-3 md:grid-cols-3">
            {LOGIN_PORTALS.map((portal) => (
              <div
                key={portal.value}
                className={`rounded-xl border p-4 transition-colors ${
                  portal.available
                    ? 'border-navy-400/30 bg-navy-800/40'
                    : 'border-gold-400/20 bg-gold-400/5'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display font-semibold text-lg mb-1">{portal.title}</p>
                    <p className="text-sm text-slate-muted">{portal.blurb}</p>
                  </div>
                  {!portal.available && (
                    <span className="inline-flex rounded-full border border-gold-400/30 bg-gold-400/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-gold-300">
                      Coming soon
                    </span>
                  )}
                </div>

                <div className="mt-4">
                  {portal.available ? (
                    <button
                      type="button"
                      onClick={() => choosePortal(portal.value)}
                      className="inline-flex items-center rounded-lg bg-gradient-to-r from-gold-500 to-gold-300 px-4 py-2 text-sm font-semibold text-navy-900 hover:brightness-110 transition-all"
                    >
                      Continue
                    </button>
                  ) : (
                    <p className="text-sm text-slate-muted">
                      Sign in for this portal is temporarily unavailable while we focus on the trading market.
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    );
  }

  if (portalLocked) {
    return (
      <div className="max-w-2xl mx-auto">
        <ComingSoonPanel
          eyebrow={selectedPortalConfig.title}
          title={`${selectedPortalConfig.title} sign in is coming soon`}
          description="Seller and reseller login is temporarily unavailable while TrustNest focuses on the trading market experience."
          note="Buyer sign in is still available if you want to browse the trading feed, comment on listings, or chat with traders."
          primaryAction={{ label: 'Go to Buyer Sign In', to: '/login?portal=buyer' }}
          secondaryAction={{ label: 'Back Home', to: '/' }}
        />
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto">
      <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-7">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h1 className="text-3xl font-display font-bold">{selectedPortalConfig.loginTitle}</h1>
          <Link to="/login" className="text-xs text-gold-300 hover:text-gold-200">
            Change portal
          </Link>
        </div>
        <p className="text-slate-muted mb-6">{selectedPortalConfig.loginSubtitle}</p>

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
            <Link to="/forgot-password" className="text-xs text-gold-300 hover:text-gold-200">
              Forgot password?
            </Link>
          </div>
          <Button type="submit" fullWidth loading={submitting}>
            Sign In
          </Button>
        </form>

        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-navy-400/30"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-3 bg-navy-800/40 text-slate-muted">or</span>
          </div>
        </div>

        <GoogleSignInButton
          portal={selectedPortal}
          disabled={submitting}
          fullWidth
        />

        <p className="text-sm text-slate-muted mt-5 text-center">
          New to TrustNest?{' '}
          <Link to={selectedPortalConfig.registerHref} className="text-gold-300 hover:text-gold-200">
            Create an account
          </Link>
        </p>
      </article>
    </div>
  );
}
