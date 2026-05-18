import { useMemo, useState, useEffect } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import { PageLoader } from '../../components/ui/Spinner';
import { getPortalHome as getAuthenticatedHome } from '../../utils/authSession';
import { SELLER_COMPANIES, getSellerCompany, normalizeSellerCompany } from '../../constants/sellerCompanies';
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
    title: 'Company Seller Portal',
    blurb: 'Confirm your company, then manage listings and fulfillment.',
    loginTitle: 'Company Seller Sign In',
    loginSubtitle: 'Choose your employer before accessing seller operations.',
    registerHref: '/register?type=business_seller',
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
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (portal === 'buyer') return role === 'buyer';
  if (portal === 'seller') return role === 'admin' || role === 'seller';
  return false;
}

function getPortalHome(portal) {
  if (portal === 'seller') return '/seller/dashboard';
  return '/';
}

function portalFromPath(path) {
  if (!path) return 'buyer';
  try {
    const p = String(path).split('?')[0];
    if (p.startsWith('/seller')) return 'seller';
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
  const { login, logout, loading, isAuthenticated, user } = useAuth();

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

  const selectedCompanySlug = useMemo(
    () => normalizeSellerCompany(searchParams.get('company')),
    [searchParams]
  );

  const selectedCompany = useMemo(
    () => getSellerCompany(selectedCompanySlug),
    [selectedCompanySlug]
  );

  if (loading) return <PageLoader />;
  if (isAuthenticated) return <Navigate to={getAuthenticatedHome(user)} replace />;

  function choosePortal(portal) {
    navigate(`/login?portal=${portal}`, { replace: true, state: location.state });
  }

  function chooseCompany(companySlug) {
    navigate(`/login?portal=seller&company=${companySlug}`, { replace: true, state: location.state });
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

  if (!selectedPortalConfig) {
    return (
      <div className="max-w-4xl mx-auto">
        <article className="glass rounded-2xl p-6 md:p-7">
          <h1 className="text-3xl font-display font-bold mb-2">Choose Login Portal</h1>
          <p className="text-slate-muted mb-6">Select where you want to sign in: Buyer or Seller.</p>

          <div className="grid gap-3 md:grid-cols-2">
            {LOGIN_PORTALS.map((portal) => (
              <div
                key={portal.value}
                className="rounded-xl border border-gray-200 bg-gray-50 p-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display font-semibold text-lg mb-1">{portal.title}</p>
                    <p className="text-sm text-slate-muted">{portal.blurb}</p>
                  </div>
                </div>

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => choosePortal(portal.value)}
                    className="inline-flex items-center rounded-lg bg-gold-400 px-4 py-2 text-sm font-semibold text-white hover:bg-gold-500 transition-all"
                  >
                    Continue
                  </button>
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
    );
  }

  if (selectedPortal === 'seller' && !selectedCompany) {
    return (
      <div className="max-w-4xl mx-auto">
        <article className="glass rounded-2xl p-6 md:p-7">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h1 className="text-3xl font-display font-bold">Choose Company</h1>
            <Link to="/login" className="text-xs text-gold-500 hover:text-gold-600">
              Change portal
            </Link>
          </div>
          <p className="text-slate-muted mb-6">
            Select the company you are employed with to continue to its seller login portal.
          </p>

          <div className="grid gap-3 md:grid-cols-3">
            {SELLER_COMPANIES.map((company) => (
              <div
                key={company.slug}
                className="flex h-full flex-col rounded-xl border border-gray-200 bg-gray-50 p-4 transition-colors"
              >
                <p className="font-display font-semibold text-lg leading-snug md:min-h-[3.25rem]">{company.name}</p>
                <p className="text-xs uppercase tracking-wide text-slate-dim mb-3 md:min-h-[2rem]">{company.category}</p>
                <p className="text-sm text-slate-muted mb-5">{company.blurb}</p>

                <button
                  type="button"
                  onClick={() => chooseCompany(company.slug)}
                  className="mt-auto inline-flex w-fit items-center rounded-lg bg-gold-400 px-4 py-2 text-sm font-semibold text-white hover:bg-gold-500 transition-all"
                >
                  Continue
                </button>
              </div>
            ))}
          </div>
        </article>
      </div>
    );
  }

  const sellerRegisterHref = selectedCompany
    ? `${selectedPortalConfig.registerHref}&company=${selectedCompany.slug}`
    : selectedPortalConfig.registerHref;
  const loginTitle = selectedCompany
    ? `${selectedCompany.name} Seller Sign In`
    : selectedPortalConfig.loginTitle;
  const loginSubtitle = selectedCompany
    ? `Use your Google or TrustNest account to access the ${selectedCompany.name} seller portal.`
    : selectedPortalConfig.loginSubtitle;

  return (
    <div className="max-w-md mx-auto">
      <article className="glass rounded-2xl p-6 md:p-7">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h1 className="text-3xl font-display font-bold">{loginTitle}</h1>
          <Link to="/login" className="text-xs text-gold-500 hover:text-gold-600">
            Change portal
          </Link>
        </div>
        <p className="text-slate-muted mb-6">{loginSubtitle}</p>

        {selectedCompany && (
          <div className="mb-5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-slate-dim">Confirmed company</p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="font-medium">{selectedCompany.name}</p>
              <Link to="/login?portal=seller" className="text-xs text-gold-500 hover:text-gold-600">
                Change company
              </Link>
            </div>
          </div>
        )}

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
          portal={selectedPortal}
          disabled={submitting}
          fullWidth
        />

        <p className="text-sm text-slate-muted mt-5 text-center">
          New to TrustNest?{' '}
          <Link to={sellerRegisterHref} className="text-gold-500 hover:text-gold-600">
            Create an account
          </Link>
        </p>
      </article>
    </div>
  );
}
