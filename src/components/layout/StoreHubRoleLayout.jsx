import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isBuyerUser } from '../../utils/authSession';
import { PageLoader } from '../ui/Spinner';
import StoreHubVerificationPanel from '../../pages/storeHub/StoreHubVerificationPanel';
import ManagerWorkforcePanel from '../../pages/storeHub/ManagerWorkforcePanel';
import ManagerProductCatalogPanel from '../../pages/storeHub/ManagerProductCatalogPanel';
import StoreHubPayoutPanel from '../../pages/storeHub/StoreHubPayoutPanel';
import StoreHubManagerSettingsPanel from '../../pages/storeHub/StoreHubManagerSettingsPanel';

const roleHomes = { manager: '/manager', seller: '/seller/dashboard', delivery: '/delivery' };

/**
 * Store Hub entry boundary for every /store-hub/* route that is reachable
 * without a Store Hub relationship (login, forgot/reset password, business
 * registration, owner verification, manager recovery, invitation setup, and
 * the Store Hub login shown on the delivery host).
 *
 * Guard states (evaluated in order):
 *   loading                          → PageLoader (never flash Store Hub UI
 *                                      before the session is resolved)
 *   authenticated buyer session      → /?portal_conflict=store_hub, except for
 *                                      business registration, which accepts a
 *                                      verified applicant before a relationship
 *                                      exists
 *   unauthenticated / Store Hub      → render the entry page normally
 *   staff (storeHubContext present)
 *
 * Authorization decision (this redirect) is made HERE, never by the
 * `portal_conflict` query parameter — that parameter is a UI signal only.
 *
 * Route ownership follows the portal-isolation model documented in
 * PROJECT_OVERVIEW.md: portal ownership comes from the server-resolved
 * `storeHubContext` (business_memberships / delivery_worker_memberships),
 * never from the URL and never from `users.role` alone — a Manager keeps the
 * `buyer` role value from their original account but always carries
 * `storeHubContext`, so staff sessions pass this guard untouched.
 */
export function StoreHubGuestLayout({ allowBuyerRegistration = false }) {
  const { loading, isAuthenticated, user, storeHubContext } = useAuth();
  if (loading) return <PageLoader />;
  if (isAuthenticated && isBuyerUser(user, storeHubContext) && !allowBuyerRegistration) {
    return <Navigate to="/?portal_conflict=store_hub" replace />;
  }
  return <Outlet />;
}

export function StoreHubAuthenticatedLayout() {
  const { loading, isAuthenticated, storeHubContext } = useAuth();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/store-hub/login" replace />;
  if (!storeHubContext) return <Navigate to="/store-hub/login" replace />;
  return <Outlet />;
}

export function StoreHubRoleLayout({ role }) {
  const { loading, isAuthenticated, storeHubContext } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return <Navigate to="/store-hub/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!storeHubContext) return <Navigate to="/store-hub/login" replace />;
  if (storeHubContext.interface !== role) {
    return <Navigate to={roleHomes[storeHubContext.interface] ?? '/store-hub/status'} replace />;
  }
  if (storeHubContext.accessMode === 'BLOCKED'
    || (role !== 'manager' && storeHubContext.accessMode !== 'OPERATIONAL')) {
    return <Navigate to="/store-hub/status" replace />;
  }
  return <Outlet />;
}

export function StoreHubStatusPage() {
  const { storeHubContext, logout } = useAuth();
  const status = storeHubContext?.businessVerificationStatus ?? 'UNAVAILABLE';
  const managerSetup = storeHubContext?.accessMode === 'SETUP_ONLY';
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Store Hub</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900">{managerSetup ? 'Business setup' : 'Business access unavailable'}</h1>
      <p className="mt-4 text-slate-600">
        {managerSetup
          ? 'Your shop is awaiting verification. The Manager account can continue with permitted setup tasks; selling and delivery operations remain unavailable.'
          : `This shop is not available for work activity while its verification status is ${status.toLowerCase()}. Contact your business Manager or TrustNest support for help.`}
      </p>
      <button type="button" className="mt-8 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700" onClick={logout}>Sign out</button>
    </main>
  );
}

export function ManagerPortalPage() {
  const { storeHubContext, logout } = useAuth();
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Store Hub · Manager</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900">{storeHubContext?.businessName ?? 'Manager workspace'}</h1>
      <StoreHubVerificationPanel businessId={storeHubContext?.businessId} />
      <ManagerWorkforcePanel businessId={storeHubContext?.businessId} />
      {storeHubContext?.accessMode === 'OPERATIONAL' && <StoreHubManagerSettingsPanel />}
      {storeHubContext?.accessMode === 'OPERATIONAL' && <>
        <ManagerProductCatalogPanel />
        <StoreHubPayoutPanel role="MANAGER" />
      </>}
      <button type="button" className="mt-6 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700" onClick={logout}>Sign out</button>
    </main>
  );
}
