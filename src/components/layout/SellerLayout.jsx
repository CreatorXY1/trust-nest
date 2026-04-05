import { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';

const sellerLinks = [
  { to: '/seller/dashboard', label: 'Dashboard', icon: <DashIcon /> },
  { to: '/seller/products', label: 'Products', icon: <BoxIcon /> },
  { to: '/seller/orders', label: 'Orders', icon: <OrderIcon /> },
  { to: '/seller/messages', label: 'Messages', icon: <ChatIcon /> },
  { to: '/seller/profile', label: 'Profile', icon: <UserIcon /> },
];

function SellerShell({ children }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleSignOut() {
    logout();
    navigate('/login');
  }

  return (
    <div className="seller-theme min-h-screen flex flex-col">
      {/* Ambient glow blobs */}
      <div style={{
        position: 'fixed', top: '-120px', left: '-80px',
        width: 480, height: 480, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(109,40,217,0.1) 0%, transparent 70%)',
        filter: 'blur(60px)', pointerEvents: 'none', zIndex: 0,
      }} />
      <div style={{
        position: 'fixed', bottom: '10%', right: '-60px',
        width: 360, height: 360, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(79,22,170,0.08) 0%, transparent 70%)',
        filter: 'blur(50px)', pointerEvents: 'none', zIndex: 0,
      }} />

      {/* ── Header ── */}
      <header style={{
        position: 'sticky', top: 0, zIndex: 40,
        background: 'rgba(9, 6, 26, 0.88)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        borderBottom: '1px solid rgba(100, 72, 200, 0.18)',
        boxShadow: '0 1px 0 rgba(139,92,246,0.08)',
      }}>
        <div className="page-container">
          <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 16 }}>

            {/* Logo */}
            <Link to="/seller/dashboard" style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, textDecoration: 'none' }}>
              <div style={{
                width: 36, height: 36, borderRadius: 11,
                background: 'linear-gradient(135deg, #7c3aed, #5b21b6)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 0 20px rgba(124,58,237,0.4)',
              }}>
                <ShieldIcon style={{ width: 18, height: 18, color: '#e9d5ff' }} />
              </div>
              <div>
                <span style={{ fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 17, color: '#f0ecff', letterSpacing: '-0.02em' }}>
                  Trust<span style={{
                    background: 'linear-gradient(135deg, #c4b5fd, #a78bfa, #8b5cf6)',
                    WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                  }}>Nest</span>
                </span>
                <span style={{ fontSize: 11, color: 'rgba(139,92,246,0.7)', marginLeft: 6, fontWeight: 500, letterSpacing: '0.06em' }}>SELLER</span>
              </div>
            </Link>

            {/* Desktop nav */}
            <nav style={{ display: 'flex', alignItems: 'center', gap: 2, marginLeft: 12 }} className="hidden md:flex">
              {sellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  style={({ isActive }) => ({
                    display: 'flex', alignItems: 'center', gap: 7,
                    padding: '7px 13px', borderRadius: 10,
                    fontSize: 13.5, fontWeight: 500,
                    textDecoration: 'none',
                    transition: 'all 0.18s ease',
                    color: isActive ? '#c4b5fd' : '#8b7aaf',
                    background: isActive ? 'rgba(124,58,237,0.14)' : 'transparent',
                    borderLeft: isActive ? '2px solid rgba(139,92,246,0.7)' : '2px solid transparent',
                  })}
                >
                  <span style={{ opacity: 0.8 }}>{link.icon}</span>
                  {link.label}
                </NavLink>
              ))}
            </nav>

            {/* Right side */}
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  padding: '7px 14px', borderRadius: 9, cursor: 'pointer',
                  fontSize: 13, color: '#f87171',
                  border: '1px solid rgba(248,113,113,0.2)',
                  background: 'transparent',
                  transition: 'all 0.18s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                className="hidden sm:block"
              >
                Sign Out
              </button>

              {/* Avatar */}
              <div style={{
                width: 34, height: 34, borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(124,58,237,0.3), rgba(79,22,170,0.4))',
                border: '1px solid rgba(139,92,246,0.4)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 700, color: '#c4b5fd',
                cursor: 'default',
                boxShadow: '0 0 12px rgba(124,58,237,0.2)',
              }}>
                {initials(user?.name)}
              </div>

              {/* Mobile toggle */}
              <button
                type="button"
                onClick={() => setMobileOpen(prev => !prev)}
                style={{
                  padding: 8, borderRadius: 8, cursor: 'pointer',
                  background: 'rgba(22,15,46,0.7)',
                  border: '1px solid rgba(100,72,200,0.22)',
                  color: '#8b7aaf',
                }}
                className="md:hidden"
              >
                <MenuIcon style={{ width: 18, height: 18 }} />
              </button>
            </div>
          </div>

          {/* Mobile nav */}
          {mobileOpen && (
            <div style={{
              borderTop: '1px solid rgba(100,72,200,0.18)',
              paddingBlock: 12, paddingBottom: 16,
            }} className="md:hidden animate-fade-in">
              {sellerLinks.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  style={({ isActive }) => ({
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 8px', borderRadius: 8,
                    fontSize: 14, fontWeight: 500, textDecoration: 'none',
                    color: isActive ? '#c4b5fd' : '#8b7aaf',
                    background: isActive ? 'rgba(124,58,237,0.12)' : 'transparent',
                    borderBottom: '1px solid rgba(100,72,200,0.1)',
                  })}
                >
                  {link.icon}{link.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                  padding: '10px 8px', borderRadius: 8, marginTop: 4,
                  fontSize: 14, color: '#f87171', background: 'transparent',
                  border: 'none', cursor: 'pointer', textAlign: 'left',
                }}
              >
                <LogoutIcon style={{ width: 16, height: 16 }} /> Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main style={{ flex: 1, paddingBlock: 28, position: 'relative', zIndex: 1 }}>
        <div className="page-container">{children}</div>
      </main>

      {/* Footer bar */}
      <footer style={{
        borderTop: '1px solid rgba(100,72,200,0.12)',
        padding: '14px 0',
        background: 'rgba(6,4,15,0.6)',
        backdropFilter: 'blur(8px)',
        position: 'relative', zIndex: 1,
      }}>
        <div className="page-container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, color: 'rgba(139,92,246,0.4)' }}>TrustNest Seller Portal</span>
          <span style={{ fontSize: 12, color: '#4e4070' }}>Escrow-protected · Real-time · Verified</span>
        </div>
      </footer>
    </div>
  );
}

export function SellerLayout() {
  const { loading, isAuthenticated } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  return <SellerShell><Outlet /></SellerShell>;
}

export function SellerProtectedLayout() {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  const role = String(user?.role ?? '').toLowerCase();
  const sellerType = String(user?.seller_type ?? '').toLowerCase();

  if (role === 'admin') return <SellerShell><Outlet /></SellerShell>;
  if (role !== 'seller') return <Navigate to="/seller/onboarding" replace />;
  if (sellerType === 'reseller') return <Navigate to="/reseller/dashboard" replace />;
  if (sellerType !== 'business') return <Navigate to="/seller/onboarding" replace />;

  return <SellerShell><Outlet /></SellerShell>;
}

/* ── Inline SVG Icons ── */
function ShieldIcon({ style }) {
  return <svg style={style} fill="currentColor" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" /></svg>;
}
function DashIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
}
function BoxIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>;
}
function OrderIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>;
}
function ChatIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>;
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
