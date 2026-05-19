import { useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from '../ui/Spinner';
import { initials } from '../../utils/formatters';
import ThemeToggle from '../ui/ThemeToggle';
import BrandLogo from './BrandLogo';

const sellerNav = [
  {
    title: 'Main',
    links: [
      { to: '/seller/dashboard', label: 'Dashboard', icon: <DashIcon /> },
      { to: '/seller/analytics', label: 'Analytics', icon: <ChartIcon /> },
    ],
  },
  {
    title: 'Store',
    links: [
      { to: '/seller/products', label: 'Products', icon: <BoxIcon /> },
      { to: '/seller/listings', label: 'Listings', icon: <ListIcon /> },
      { to: '/seller/orders', label: 'Orders', icon: <OrderIcon /> },
      { to: '/seller/inventory', label: 'Inventory', icon: <InventoryIcon /> },
    ],
  },
  {
    title: 'Customers',
    links: [
      { to: '/seller/messages', label: 'Messages', icon: <ChatIcon /> },
      { to: '/seller/feedback', label: 'Feedback', icon: <FeedbackIcon /> },
    ],
  },
  {
    title: 'Account',
    links: [
      { to: '/seller/profile', label: 'Profile', icon: <UserIcon /> },
      { to: '/seller/settings', label: 'Settings', icon: <SettingsIcon /> },
    ],
  },
];

function SellerShell({ children }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  function handleSignOut() {
    logout();
    navigate('/login');
  }

  const sellerName = user?.name ?? user?.email ?? 'Seller';
  const companyName = user?.store_name ?? user?.business_name ?? user?.company_name ?? 'TrustNest Seller';

  return (
    <div className="seller-theme min-h-screen flex">
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: '-140px',
          left: '-120px',
          width: 420,
          height: 420,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,153,0,0.06) 0%, transparent 70%)',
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
          background: 'radial-gradient(circle, rgba(0,0,0,0.03) 0%, transparent 70%)',
          filter: 'blur(44px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <aside className="seller-sidebar hidden md:flex">
        <BrandLogo
          to="/seller/dashboard"
          className="seller-sidebar__brand"
          imageClassName="w-10 h-10"
          nameClassName="seller-brand-name"
          subtitle="SELLER"
          subtitleClassName="seller-brand-subtitle"
        />

        <nav className="seller-sidebar__nav" aria-label="Seller navigation">
          {sellerNav.map((section) => (
            <div className="seller-sidebar__section" key={section.title}>
              <p className="seller-sidebar__section-title">{section.title}</p>
              <div className="seller-sidebar__section-links">
                {section.links.map((link) => (
                  <NavLink
                    key={link.to}
                    to={link.to}
                    className={({ isActive }) => `seller-sidebar__link${isActive ? ' seller-sidebar__link--active' : ''}`}
                  >
                    <span className="seller-sidebar__icon">{link.icon}</span>
                    {link.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div className="seller-shell-main">
      <header
        className="seller-topbar"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          borderBottom: '1px solid #e3e6e6',
          boxShadow: '0 1px 0 rgba(0,0,0,0.04)',
        }}
      >
        <div className="page-container">
          <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 14 }}>
            <BrandLogo
              to="/seller/dashboard"
              className="seller-mobile-brand flex items-center flex-shrink-0 md:hidden"
              style={{ gap: 10, textDecoration: 'none' }}
              imageClassName="w-9 h-9"
              imageStyle={{
                borderRadius: 11,
                border: '1px solid #e3e6e6',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
              }}
              nameStyle={{
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: 17,
                color: 'var(--sv-text)',
                letterSpacing: '-0.02em',
              }}
              subtitle="SELLER"
              subtitleStyle={{
                fontSize: 11,
                color: '#888c8c',
                marginLeft: 6,
                fontWeight: 600,
                letterSpacing: '0.05em',
              }}
            />

            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="seller-profile-menu">
                <button
                  type="button"
                  className="seller-profile-trigger"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  aria-label="Open seller profile menu"
                  aria-expanded={profileOpen}
                >
                  <span className="seller-profile-avatar">
                    {user?.avatar_url ? (
                      <img
                        src={user.avatar_url}
                        alt={sellerName}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      initials(sellerName)
                    )}
                  </span>
                  <span className="seller-profile-meta hidden sm:flex">
                    <span className="seller-profile-name">{sellerName}</span>
                    <span className="seller-profile-company">{companyName}</span>
                  </span>
                  <ChevronIcon />
                </button>

                {profileOpen ? (
                  <div className="seller-profile-dropdown">
                    <div className="seller-profile-dropdown__identity">
                      <span className="seller-profile-avatar seller-profile-avatar--large">
                        {user?.avatar_url ? (
                          <img
                            src={user.avatar_url}
                            alt={sellerName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          initials(sellerName)
                        )}
                      </span>
                      <div>
                        <p>{sellerName}</p>
                        <span>{companyName}</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => { setProfileOpen(false); navigate('/seller/settings'); }}>
                      <SettingsIcon /> Settings
                    </button>
                    <button type="button" onClick={() => { setProfileOpen(false); navigate('/seller/profile'); }}>
                      <UserIcon /> Profile
                    </button>
                    <div className="seller-profile-dropdown__theme">
                      <span>Theme</span>
                      <ThemeToggle />
                    </div>
                    <button type="button" className="seller-profile-dropdown__danger" onClick={handleSignOut}>
                      <LogoutIcon style={{ width: 16, height: 16 }} /> Sign out
                    </button>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => setMobileOpen((prev) => !prev)}
                className="md:hidden"
                style={{
                  padding: 8,
                  borderRadius: 8,
                  cursor: 'pointer',
                  border: '1px solid #d5d9d9',
                  background: '#ffffff',
                  color: '#0f1111',
                }}
              >
                <MenuIcon style={{ width: 18, height: 18 }} />
              </button>
            </div>
          </div>

          {mobileOpen ? (
            <div
              className="md:hidden animate-fade-in"
              style={{ borderTop: '1px solid #e3e6e6', paddingBlock: 10, paddingBottom: 14 }}
            >
              {sellerNav.map((section) => (
                <div key={section.title} style={{ paddingBottom: 10 }}>
                  <p
                    style={{
                      padding: '10px 8px 6px',
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      color: '#888c8c',
                      textTransform: 'uppercase',
                      margin: 0,
                    }}
                  >
                    {section.title}
                  </p>
                  {section.links.map((link) => (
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
                        color: isActive ? '#c45500' : '#0f1111',
                        background: isActive ? 'rgba(255,153,0,0.08)' : 'transparent',
                        borderBottom: '1px solid #e3e6e6',
                      })}
                    >
                      {link.icon}
                      {link.label}
                    </NavLink>
                  ))}
                </div>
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
          borderTop: '1px solid #e3e6e6',
          padding: '14px 0',
          background: 'rgba(255,255,255,0.95)',
          backdropFilter: 'blur(8px)',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div
          className="page-container"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}
        >
          <span style={{ fontSize: 12, color: '#888c8c' }}>TrustNest Seller Portal</span>
          <span style={{ fontSize: 12, color: '#888c8c' }}>Escrow-protected | Real-time | Verified</span>
        </div>
      </footer>
      </div>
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
  if (sellerType !== 'business') return <Navigate to="/seller/onboarding" replace />;

  return <SellerShell><Outlet /></SellerShell>;
}

function DashIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
}
function BoxIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>;
}
function ListIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>;
}
function ChartIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18h18" /><path strokeLinecap="round" strokeLinejoin="round" d="M7 14l3-3 4 4 6-8" /></svg>;
}
function InventoryIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M5 7l1 14h12l1-14M9 7V4h6v3" /></svg>;
}
function OrderIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>;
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
function SettingsIcon() {
  return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;
}
function ChevronIcon() {
  return <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" /></svg>;
}
function MenuIcon({ style }) {
  return <svg style={style} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>;
}
function LogoutIcon({ style }) {
  return <svg style={style} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>;
}
