import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';

const LOGIN_PORTALS = [
  {
    value: 'buyer',
    title: 'Buyer Portal',
    blurb: 'Shop products, manage orders, and track escrow payments.',
    loginTitle: 'Buyer Sign In',
    loginSubtitle: 'Access your buyer account and continue shopping securely.',
    registerHref: '/register?type=buyer',
  },
  {
    value: 'seller',
    title: 'Seller Portal',
    blurb: 'Manage your business store, listings, and fulfillment.',
    loginTitle: 'Seller Sign In',
    loginSubtitle: 'Access your business seller dashboard and operations tools.',
    registerHref: '/register?type=business_seller',
  },
  {
    value: 'reseller',
    title: 'Reseller Portal',
    blurb: 'List and manage pre-owned items in the reseller workspace.',
    loginTitle: 'Reseller Sign In',
    loginSubtitle: 'Access your reseller dashboard for used-item selling.',
    registerHref: '/register?type=reseller',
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
        setError(`This account does not belong to the ${selectedPortalConfig.title}. Please choose the correct portal.`);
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
      setError(err.message ?? 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!selectedPortalConfig) {
    return (
      <div className="max-w-4xl mx-auto">
        <article className="glass rounded-2xl border border-navy-400/30 p-6 md:p-7">
          <h1 className="text-3xl font-display font-bold mb-2">Choose Login Portal</h1>
          <p className="text-slate-muted mb-6">Select where you want to sign in: Buyer, Seller, or Reseller.</p>

          <div className="grid gap-3 md:grid-cols-3">
            {LOGIN_PORTALS.map((portal) => (
              <button
                key={portal.value}
                type="button"
                onClick={() => choosePortal(portal.value)}
                className="text-left rounded-xl border border-navy-400/30 bg-navy-800/40 p-4 hover:border-gold-400/40 hover:bg-navy-700/40 transition-colors"
              >
                <p className="font-display font-semibold text-lg mb-1">{portal.title}</p>
                <p className="text-sm text-slate-muted">{portal.blurb}</p>
              </button>
            ))}
          </div>
        </article>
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
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300 mb-4">
            {error}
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
