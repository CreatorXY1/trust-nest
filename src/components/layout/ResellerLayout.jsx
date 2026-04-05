import { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';

const resellerLinks = [
  { to: '/reseller/dashboard', label: 'Dashboard' },
  { to: '/reseller/products', label: 'Used Listings' },
  { to: '/reseller/orders', label: 'Orders' },
  { to: '/reseller/messages', label: 'Messages' },
  { to: '/reseller/profile', label: 'Profile' },
];

function ResellerShell({ children }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleSignOut() {
    logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[radial-gradient(circle_at_top,#24113a_0%,#120923_50%,#060312_100%)]">
      <header className="sticky top-0 z-40 bg-[#0b0618]/90 backdrop-blur-xl border-b border-[#5b3d7a]/35">
        <div className="page-container">
          <div className="h-16 flex items-center gap-4">
            <Link to="/reseller/dashboard" className="flex items-center gap-2.5 flex-shrink-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#c084fc] to-[#a855f7] flex items-center justify-center shadow-[0_0_18px_rgba(168,85,247,0.3)]">
                <TagIcon className="w-4.5 h-4.5 text-[#140b25]" />
              </div>
              <span className="font-display font-bold text-lg">
                Trust<span className="gradient-gold">Nest</span>
                <span className="text-[#b8a0d4] ml-1 text-sm">Reseller</span>
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {resellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  className={({ isActive }) => `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-[#f1d4ff] bg-[#3a235a]'
                      : 'text-[#b8a0d4] hover:text-[#f7edff] hover:bg-[#2b1846]'
                  }`}
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-sm text-red-200 hover:bg-red-400/15 transition-colors border border-transparent hover:border-red-300/20"
              >
                Sign Out
              </button>
              <div className="w-8 h-8 rounded-lg bg-[#2a1a45] border border-[#5b3d7a] flex items-center justify-center text-xs font-bold text-[#e7c5ff]">
                {initials(user?.name)}
              </div>
              <button
                type="button"
                className="md:hidden p-2 rounded-lg text-[#b8a0d4] hover:text-[#f7edff] hover:bg-[#2b1846]"
                onClick={() => setMobileOpen((prev) => !prev)}
              >
                <MenuIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="md:hidden border-t border-[#5b3d7a]/35 py-3 space-y-1">
              {resellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) => `block px-2 py-2 rounded-lg text-sm ${
                    isActive
                      ? 'text-[#f1d4ff] bg-[#3a235a]'
                      : 'text-[#b8a0d4] hover:text-[#f7edff] hover:bg-[#2b1846]'
                  }`}
                >
                  {link.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handleSignOut}
                className="block w-full text-left px-2 py-2 rounded-lg text-sm text-red-200 hover:bg-red-400/15"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 py-6">
        <div className="page-container">{children}</div>
      </main>
    </div>
  );
}

export function ResellerLayout() {
  const { loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return (
    <ResellerShell>
      <Outlet />
    </ResellerShell>
  );
}

export function ResellerProtectedLayout() {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role === 'admin') {
    return (
      <ResellerShell>
        <Outlet />
      </ResellerShell>
    );
  }

  if (role !== 'seller') return <Navigate to="/reseller/onboarding" replace />;
  if (sellerType === 'business') return <Navigate to="/seller/dashboard" replace />;
  if (sellerType !== 'reseller') return <Navigate to="/reseller/onboarding" replace />;

  return (
    <ResellerShell>
      <Outlet />
    </ResellerShell>
  );
}

function TagIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M3 11l8.586-8.586A2 2 0 0113 2h7a2 2 0 012 2v7a2 2 0 01-.586 1.414L12.828 21A2 2 0 0110 21l-7-7a2 2 0 010-2.828z" />
    </svg>
  );
}

function MenuIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}
