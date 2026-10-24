import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useCurrency } from '../../context/CurrencyContext';
import { initials } from '../../utils/formatters';
import { CountBadge } from '../ui/Badge';
import ThemeToggle from '../ui/ThemeToggle';
import BrandLogo from './BrandLogo';
import NotificationBell from '../notifications/NotificationBell';

export default function Navbar() {
  const { user, logout, isAuthenticated } = useAuth();
  const { totalItems } = useCart();
  const { currencyCode, currencySymbol, availableCurrencies, setCurrencyCode } = useCurrency();
  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropRef = useRef(null);
  const role = String(user?.role ?? '').toLowerCase();
  // Currency selector hidden - only PHP is supported
  const canShowCurrencySelector = false;
  const portalLink = (() => {
    if (role === 'seller') {
      return { to: '/seller/dashboard', label: 'Seller Portal' };
    }
    return null;
  })();

  // Detect scroll for backdrop blur
  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => { if (!dropRef.current?.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (query.trim()) {
      navigate(`/products?q=${encodeURIComponent(query.trim())}`);
      setQuery('');
    }
  };

  const navLinks = [
    { to: '/', label: 'Home' },
    { to: '/products', label: 'Products' },
    { to: '/about', label: 'About us' },
  ];
  if (portalLink) {
    navLinks.push(portalLink);
  }

  async function handleCurrencyChange(event) {
    const nextCode = event.target.value;
    await setCurrencyCode(nextCode);
  }

  return (
    <header className={`
      sticky top-0 z-40 transition-all duration-200
      ${scrolled ? 'bg-white/95 backdrop-blur-xl shadow-[0_1px_0_rgba(0,0,0,0.08)]' : 'bg-white'}
    `}>
      <nav className="page-container">
        <div className="flex items-center gap-4 h-16 tn-navbar-inner">

          {/* ── Logo ──────────────────────────────────────── */}
          <BrandLogo
            to="/"
            className="flex items-center gap-2.5 flex-shrink-0 group min-w-0 tn-navbar-brand"
            imageClassName="w-8 h-8 rounded-lg pulse-gold"
            imageStyle={{
              border: '1px solid #e3e6e6',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
            }}
            nameClassName="font-display font-bold text-lg text-navy-950"
          />

          {/* ── Desktop Nav Links ──────────────────────────── */}
          <div className="hidden md:flex items-center gap-1 ml-2 tn-navbar-desktop-links">
            {navLinks.map((link) => (
              <NavItem key={link.href ?? link.to} link={link} location={location} />
            ))}
          </div>

          {!isAuthenticated ? (
            <Link
              to="/seller/register-guide"
              className="hidden lg:inline-flex items-center rounded-full border border-gold-400/50 px-3 py-1.5 text-xs font-semibold text-gold-600 transition-colors hover:border-gold-500 hover:bg-gold-100 tn-navbar-business-link"
            >
              Register my business shop
            </Link>
          ) : null}

          {/* ── Search Bar ────────────────────────────────── */}
          <form onSubmit={handleSearch} className="flex-1 max-w-sm hidden sm:flex tn-navbar-desktop-search tn-navbar-search-form">
            <div className="relative w-full">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products..."
                className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-300 rounded-xl text-sm text-navy-950 placeholder-gray-400 outline-none focus:border-gold-400 focus:ring-2 focus:ring-gold-400/15 transition-all"
              />
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-dim pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" strokeLinecap="round" />
              </svg>
            </div>
          </form>

          {/* ── Right Actions ──────────────────────────────── */}
          {/* flex-shrink-0: on narrow authenticated views (avatar + notification bell +
              cart badge all present), this group must reflow rather than compress —
              icons/buttons collapsing into each other was a reported visual bug. */}
          <div className="flex items-center gap-1 ml-auto flex-shrink-0 tn-navbar-actions">

            {/* Theme Toggle */}
            <ThemeToggle />

            {isAuthenticated && (
              <NotificationBell
                onItemClick={(notification) => {
                  if (notification.data?.path) {
                    navigate(notification.data.path);
                  } else if (['ORDER_PLACED', 'ORDER_CONFIRMED', 'ORDER_SHIPPED', 'ORDER_OUT_FOR_DELIVERY', 'ORDER_DELIVERED'].includes(notification.type)) {
                    navigate(notification.data?.orderId ? `/orders/${notification.data.orderId}` : '/orders');
                  } else if (notification.type === 'MESSAGE') {
                    navigate('/messages');
                  } else if (notification.type?.startsWith('DISPUTE')) {
                    navigate('/disputes');
                  }
                }}
              />
            )}

            <Link
              to="/cart"
              aria-label="Open cart"
              className="relative p-2 rounded-xl text-gray-500 hover:text-navy-950 hover:bg-gray-100 transition-colors"
            >
              <CartIcon className="w-5 h-5" />
              <CountBadge count={totalItems} />
            </Link>

            {canShowCurrencySelector && (
              <>
                <label className="relative hidden sm:flex items-center rounded-xl border border-gray-300 bg-gray-50 text-gray-600 hover:text-navy-950 pr-2">
                  <CurrencyIcon className="w-3.5 h-3.5 ml-2 mr-1 pointer-events-none" />
                  <select
                    aria-label="Select display currency"
                    className="bg-transparent text-xs font-medium py-1.5 pr-4 outline-none cursor-pointer appearance-none"
                    value={currencyCode}
                    onChange={handleCurrencyChange}
                  >
                    {availableCurrencies.map((entry) => (
                      <option key={entry.code} value={entry.code} className="text-navy-950 bg-white">
                        {entry.code}
                      </option>
                    ))}
                  </select>
                  <ChevronIcon className="w-3 h-3 text-slate-dim pointer-events-none" />
                </label>

                <label className="sm:hidden relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-gray-300 bg-gray-50 text-gray-600 hover:text-navy-950 cursor-pointer">
                  <CurrencyIcon className="w-4 h-4 pointer-events-none" />
                  <select
                    aria-label="Select display currency"
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    value={currencyCode}
                    onChange={handleCurrencyChange}
                  >
                    {availableCurrencies.map((entry) => (
                      <option key={entry.code} value={entry.code}>
                        {entry.code}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {isAuthenticated ? (
              /* User Avatar Dropdown */
              <div ref={dropRef} className="relative">
                <button
                  onClick={() => setMenuOpen(!menuOpen)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-xl hover:bg-gray-100 transition-colors"
                >
                  <div className="w-7 h-7 rounded-lg bg-gold-100 flex items-center justify-center text-xs font-bold text-gold-600 overflow-hidden">
                    {user?.avatar_url ? (
                      <img src={user.avatar_url} alt={user?.name ?? 'Profile'} className="w-full h-full object-cover" />
                    ) : (
                      initials(user?.name)
                    )}
                  </div>
                  <span className="hidden md:block text-sm font-medium text-navy-950 max-w-[100px] truncate">
                    {user?.name?.split(' ')[0]}
                  </span>
                  <ChevronIcon className={`w-3.5 h-3.5 text-slate-dim transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 glass rounded-xl shadow-modal overflow-hidden animate-fade-in">
                    <div className="px-4 py-3 border-b border-gray-200">
                      <p className="text-sm font-semibold text-navy-950 truncate">{user?.name}</p>
                      <p className="text-xs text-gray-400 truncate">{user?.email}</p>
                    </div>
                    <div className="py-1">
                      {[
                        { to: '/profile', label: 'My Profile', icon: <UserIcon /> },
                        { to: '/orders', label: 'My Orders', icon: <OrderIcon /> },
                        { to: '/disputes', label: 'Disputes', icon: <DisputeIcon /> },
                        { to: '/messages', label: 'Messages', icon: <MsgIcon /> },
                        { to: '/feedback', label: 'Feedback', icon: <FeedbackIcon /> },
                        ...(portalLink ? [{ to: portalLink.to, label: portalLink.label, icon: <StoreIcon /> }] : []),
                      ].map(({ to, label, icon }) => (
                        <Link key={to} to={to} onClick={() => setMenuOpen(false)}
                          className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-600 hover:text-navy-950 hover:bg-gray-50 transition-colors">
                          <span className="text-slate-dim">{icon}</span>{label}
                        </Link>
                      ))}
                    </div>
                    <div className="py-1 border-t border-gray-200">
                      <button
                        onClick={() => { logout(); setMenuOpen(false); navigate('/'); }}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                      >
                        <LogoutIcon /> Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="px-4 py-1.5 bg-gold-400 text-white text-sm font-semibold rounded-lg hover:bg-gold-500 transition-all tn-navbar-login">
                  Login
                </Link>
              </div>
            )}

            {/* Mobile hamburger */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-xl text-gray-500 hover:text-navy-950 hover:bg-gray-100 transition-colors flex-shrink-0 tn-navbar-mobile-trigger">
              <div className="w-5 h-4 flex flex-col justify-between">
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? 'rotate-45 translate-y-[7px]' : ''}`} />
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? 'opacity-0' : ''}`} />
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? '-rotate-45 -translate-y-[7px]' : ''}`} />
              </div>
            </button>
          </div>
        </div>

        {/* ── Mobile Search ─────────────────────────────────── */}
        <div className="sm:hidden pb-3 tn-navbar-mobile-search">
          <form onSubmit={handleSearch}>
            <div className="relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products..."
                className="w-full pl-9 pr-4 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm text-navy-950 placeholder-gray-400 outline-none focus:border-gold-400 transition-all"
              />
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-dim pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" strokeLinecap="round" />
              </svg>
            </div>
          </form>
        </div>

        {/* ── Mobile Nav Menu ───────────────────────────────── */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-gray-200 pb-4 animate-fade-in">
            {canShowCurrencySelector && (
              <div className="px-2 py-3 border-b border-gray-100">
                <label className="flex items-center gap-2 text-xs text-slate-dim mb-2">
                  <CurrencyIcon className="w-3.5 h-3.5" />
                  Currency
                </label>
                <select
                  aria-label="Select display currency"
                  className="form-input py-2 text-sm"
                  value={currencyCode}
                  onChange={handleCurrencyChange}
                >
                  {availableCurrencies.map((entry) => (
                    <option key={entry.code} value={entry.code}>
                      {entry.code} {entry.code === currencyCode ? `(${currencySymbol})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {navLinks.map((link) => (
              <NavItem key={link.href ?? link.to} link={link} location={location} mobile onClick={() => setMobileMenuOpen(false)} />
            ))}
            {!isAuthenticated ? (
              <Link
                to="/seller/register-guide"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center px-2 py-3 text-sm font-semibold text-gold-600 border-b border-gray-100"
              >
                Register my business shop
              </Link>
            ) : null}
            {isAuthenticated ? (
              <>
                <Link to="/messages" onClick={() => setMobileMenuOpen(false)} className="flex items-center px-2 py-3 text-sm font-medium text-gray-600 border-b border-gray-100">Messages</Link>
                <Link to="/feedback" onClick={() => setMobileMenuOpen(false)} className="flex items-center px-2 py-3 text-sm font-medium text-gray-600 border-b border-gray-100">Feedback</Link>
              </>
            ) : null}
          </div>
        )}
      </nav>
    </header>
  );
}

function NavItem({ link, location, mobile = false, onClick }) {
  const className = mobile
    ? `flex items-center px-2 py-3 text-sm font-medium border-b border-gray-100 transition-colors ${location.pathname === link.to ? 'text-gold-500' : 'text-gray-600 hover:text-navy-950'}`
    : `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${location.pathname === link.to ? 'text-gold-500 bg-gold-100' : 'text-gray-600 hover:text-navy-950 hover:bg-gray-100'}`;

  if (link.href) {
    return <a href={link.href} onClick={onClick} className={className}>{link.label}</a>;
  }

  return <Link to={link.to} onClick={onClick} className={className}>{link.label}</Link>;
}

// ── Inline SVG Icons ──────────────────────────────────────
const CartIcon = ({ className }) => <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" /></svg>;
const ChevronIcon = ({ className }) => <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>;
const UserIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
const OrderIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>;
const DisputeIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>;
const MsgIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>;
const FeedbackIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m5 9-4-3H6a2 2 0 01-2-2V6a2 2 0 012-2h12a2 2 0 012 2v10a2 2 0 01-2 2z" /></svg>;
const StoreIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M3 9l1.5-4.5A2 2 0 016.4 3h11.2a2 2 0 011.9 1.5L21 9m-18 0v9a2 2 0 002 2h14a2 2 0 002-2V9M3 9h18M8 13h8" /></svg>;
const LogoutIcon = () => <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>;
const CurrencyIcon = ({ className }) => <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14m5-11a4 4 0 00-4-2H9a3 3 0 000 6h6a3 3 0 010 6H11a4 4 0 01-4-2" /></svg>;
