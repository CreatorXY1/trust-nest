import { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import ThemeToggle from '../ui/ThemeToggle';

const resellerLinks = [
  { to: '/reseller/dashboard', label: 'Dashboard', icon: <DashIcon /> },
  { to: '/reseller/products', label: 'Add Product', icon: <TagIcon /> },
  { to: '/reseller/listings', label: 'Listings', icon: <ListIcon /> },
  { to: '/reseller/orders', label: 'Orders', icon: <OrderIcon /> },
  { to: '/reseller/messages', label: 'Messages', icon: <ChatIcon /> },
  { to: '/reseller/feedback', label: 'Feedback', icon: <FeedbackIcon /> },
  { to: '/reseller/profile', label: 'Profile', icon: <UserIcon /> },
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
    <div className="seller-theme reseller-theme min-h-screen flex flex-col">
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: '-140px',
          left: '-120px',
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(30,58,138,0.14) 0%, transparent 70%)',
          filter: 'blur(56px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          bottom: '-90px',
          right: '-70px',
          width: 360,
          height: 360,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(148,163,184,0.22) 0%, transparent 70%)',
          filter: 'blur(44px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderBottom: '1px solid rgba(148,163,184,0.35)',
          boxShadow: '0 1px 0 rgba(148,163,184,0.2)',
        }}
      >
        <div className="page-container">
          <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 14 }}>
            <Link
              to="/reseller/dashboard"
              style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, textDecoration: 'none' }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  background: 'linear-gradient(135deg, #1e3a8a, #1d4ed8)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0 12px rgba(30,58,138,0.25)',
                }}
              >
                <TagIcon style={{ width: 18, height: 18, color: '#eff6ff' }} />
              </div>
              <div>
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: 17,
                    color: '#0f172a',
                    letterSpacing: '-0.02em',
                  }}
                >
                  Trust<span className="gradient-gold">Nest</span>
                </span>
                <span
                  style={{
                    fontSize: 11,
                    color: '#64748b',
                    marginLeft: 6,
                    fontWeight: 600,
                    letterSpacing: '0.05em',
                  }}
                >
                  RESELLER
                </span>
              </div>
            </Link>

            <nav className="hidden md:flex" style={{ alignItems: 'center', gap: 3, marginLeft: 8 }}>
              {resellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  style={({ isActive }) => ({
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '7px 12px',
                    borderRadius: 10,
                    fontSize: 13.5,
                    fontWeight: 600,
                    textDecoration: 'none',
                    transition: 'all 0.15s ease',
                    color: isActive ? '#1e3a8a' : '#1f2937',
                    background: isActive ? 'rgba(30,58,138,0.1)' : 'transparent',
                    border: `1px solid ${isActive ? 'rgba(30,58,138,0.25)' : 'transparent'}`,
                  })}
                >
                  <span style={{ opacity: 0.9 }}>{link.icon}</span>
                  {link.label}
                </NavLink>
              ))}
            </nav>

            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ThemeToggle />

              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:block"
                style={{
                  padding: '7px 14px',
                  borderRadius: 9,
                  cursor: 'pointer',
                  fontSize: 13,
                  color: '#b91c1c',
                  border: '1px solid rgba(185,28,28,0.22)',
                  background: 'transparent',
                }}
              >
                Sign Out
              </button>

              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: 'rgba(30,58,138,0.1)',
                  border: '1px solid rgba(30,58,138,0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#1e3a8a',
                  overflow: 'hidden',
                }}
              >
                {user?.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user?.name ?? 'Profile'}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  initials(user?.name)
                )}
              </div>

              <button
                type="button"
                onClick={() => setMobileOpen((prev) => !prev)}
                className="md:hidden"
                style={{
                  padding: 8,
                  borderRadius: 8,
                  cursor: 'pointer',
                  border: '1px solid rgba(148,163,184,0.45)',
                  background: '#ffffff',
                  color: '#1f2937',
                }}
              >
                <MenuIcon style={{ width: 18, height: 18 }} />
              </button>
            </div>
          </div>

          {mobileOpen ? (
            <div
              className="md:hidden animate-fade-in"
              style={{ borderTop: '1px solid rgba(148,163,184,0.3)', paddingBlock: 10, paddingBottom: 14 }}
            >
              {resellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  style={({ isActive }) => ({
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 8px',
                    borderRadius: 8,
                    fontSize: 14,
                    fontWeight: 600,
                    textDecoration: 'none',
                    color: isActive ? '#1e3a8a' : '#1f2937',
                    background: isActive ? 'rgba(30,58,138,0.1)' : 'transparent',
                    borderBottom: '1px solid rgba(226,232,240,0.9)',
                  })}
                >
                  {link.icon}
                  {link.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  width: '100%',
                  padding: '10px 8px',
                  borderRadius: 8,
                  marginTop: 4,
                  fontSize: 14,
                  color: '#b91c1c',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <LogoutIcon style={{ width: 16, height: 16 }} />
                Sign Out
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main style={{ flex: 1, paddingBlock: 26, position: 'relative', zIndex: 1 }}>
        <div className="page-container">{children}</div>
      </main>

      <footer
        style={{
          borderTop: '1px solid rgba(148,163,184,0.3)',
          padding: '14px 0',
          background: 'rgba(255,255,255,0.82)',
          backdropFilter: 'blur(8px)',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div
          className="page-container"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}
        >
          <span style={{ fontSize: 12, color: '#64748b' }}>TrustNest Reseller Portal</span>
          <span style={{ fontSize: 12, color: '#64748b' }}>Escrow-protected | Real-time | Verified</span>
        </div>
      </footer>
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

function DashIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
}
function TagIcon({ style }) {
  return (
    <svg style={style} width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M3 11l8.586-8.586A2 2 0 0113 2h7a2 2 0 012 2v7a2 2 0 01-.586 1.414L12.828 21A2 2 0 0110 21l-7-7a2 2 0 010-2.828z" />
    </svg>
  );
}
function OrderIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>;
}
function ListIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
}
function ChatIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>;
}
function FeedbackIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m5 9-4-3H6a2 2 0 01-2-2V6a2 2 0 012-2h12a2 2 0 012 2v10a2 2 0 01-2 2z" /></svg>;
}
function UserIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
}
function MenuIcon({ style }) {
  return <svg style={style} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>;
}
function LogoutIcon({ style }) {
  return <svg style={style} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>;
}
