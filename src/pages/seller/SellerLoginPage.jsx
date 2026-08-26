import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';

function getRedirectPath(location) {
  const from = location.state?.from;
  return typeof from === 'string' && from.startsWith('/seller') ? from : '/seller/dashboard';
}

export default function SellerLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login, selectSellerBusiness, loading, isAuthenticated, user, sellerContext } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [selection, setSelection] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(() => searchParams.get('error') ?? '');

  const memberships = useMemo(
    () => selection?.memberships ?? sellerContext?.memberships ?? [],
    [selection, sellerContext]
  );

  useEffect(() => {
    if (sellerContext?.requiresBusinessSelection) setSelection(sellerContext);
  }, [sellerContext]);

  if (loading) return null;
  if (isAuthenticated && user?.role === 'seller' && !selection && !sellerContext?.requiresBusinessSelection) {
    return <Navigate to="/seller/dashboard" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError('Company email and password are required.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const data = await login({
        portal: 'seller',
        email: form.email.trim(),
        password: form.password,
      });
      if (data.sellerContext?.requiresBusinessSelection) {
        setSelection(data.sellerContext);
        return;
      }
      navigate(getRedirectPath(location), { replace: true });
    } catch (err) {
      setError(err.message ?? 'Seller sign in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelectBusiness(businessId) {
    try {
      setSubmitting(true);
      setError('');
      await selectSellerBusiness(businessId);
      navigate(getRedirectPath(location), { replace: true });
    } catch (err) {
      setError(err.message ?? 'Business selection failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (selection) {
    return (
      <section className="w-full max-w-2xl rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm md:p-8">
        <p className="mb-2 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Seller Portal</p>
        <h1 className="font-display text-3xl font-bold text-slate-900">Choose a business</h1>
        <p className="mt-2 text-sm text-slate-600">Your account is authorized for more than one business. Select the workspace you want to open.</p>
        {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="mt-6 grid gap-3">
          {memberships.map((membership) => (
            <button
              key={membership.businessId}
              type="button"
              disabled={submitting}
              onClick={() => handleSelectBusiness(membership.businessId)}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
            >
              <span>
                <span className="block font-semibold text-slate-900">{membership.business?.displayName ?? 'TrustNest business'}</span>
                <span className="mt-1 block text-xs uppercase tracking-wide text-slate-500">{membership.role ?? 'Staff'}</span>
              </span>
              <span className="text-sm font-semibold text-emerald-700">Open workspace →</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm md:p-8">
      <p className="mb-2 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Seller Portal</p>
      <h1 className="font-display text-3xl font-bold text-slate-900">Company seller sign in</h1>
      <p className="mt-2 text-sm text-slate-600">Use the company email assigned to your TrustNest business membership.</p>

      {(error || searchParams.get('error')) && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error || searchParams.get('error')}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Input
          type="email"
          label="Company Email"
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
        <div className="flex justify-end">
          <Link to="/seller/forgot-password" className="text-sm font-medium text-emerald-700 hover:text-emerald-900">Forgot password?</Link>
        </div>
        <Button type="submit" fullWidth loading={submitting}>Sign in to Seller Portal</Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        or
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <GoogleSignInButton portal="seller" companyEmail={form.email} fullWidth />

      <p className="mt-6 text-center text-sm text-slate-600">
        Need a seller account?{' '}
        <Link to="/seller/register" className="font-semibold text-emerald-700 hover:text-emerald-900">Register for Seller Portal</Link>
      </p>
    </section>
  );
}
