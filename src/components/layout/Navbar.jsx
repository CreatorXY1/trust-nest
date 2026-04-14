import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useCurrency } from '../../context/CurrencyContext';
import { CountBadge } from '../ui/Badge';
import { initials } from '../../utils/formatters';
import ThemeToggle from '../ui/ThemeToggle';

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
  const sellerType = String(user?.seller_type ?? '').toLowerCase();
  // Currency selector hidden - only PHP is supported
  const canShowCurrencySelector = false;
  const portalLink = (() => {
    if (role === 'seller' && sellerType === 'reseller') {
      return { to: '/reseller/dashboard', label: 'Reseller Portal' };
    }
    if (role === 'seller' || role === 'admin') {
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
    { to: '/trading', label: 'Trading Market' },
    { to: '/orders', label: 'My Orders' },
    { to: '/messages', label: 'Messages' },
    { to: '/feedback', label: 'Feedback' },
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
      ${scrolled ? 'bg-navy-900/95 backdrop-blur-xl shadow-[0_1px_0_rgba(55,75,110,0.3)]' : 'bg-navy-900'}
    `}>
      <nav className="page-container">
        <div className="flex items-center gap-4 h-16">

          {/* ── Logo ──────────────────────────────────────── */}
          <Link to="/" className="flex items-center gap-2.5 flex-shrink-0 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center pulse-gold">
              <ShieldIcon className="w-4.5 h-4.5 text-navy-900" />
            </div>
            <span className="font-display font-bold text-lg">
              Trust<span className="gradient-gold">Nest</span>
            </span>
          </Link>

          {/* ── Desktop Nav Links ──────────────────────────── */}
          <div className="hidden md:flex items-center gap-1 ml-2">
            {navLinks.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${location.pathname === to
                  ? 'text-gold-300 bg-gold-400/10'
                  : 'text-slate-muted hover:text-slate-text hover:bg-navy-500'
                  }`}
              >
                {label}
              </Link>
            ))}
          </div>

          {/* ── Search Bar ────────────────────────────────── */}
          <form onSubmit={handleSearch} className="flex-1 max-w-sm hidden sm:flex">
            <div className="relative w-full">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products…"
                className="w-full pl-9 pr-4 py-2 bg-navy-700 border border-navy-400/50 rounded-xl text-sm text-slate-text placeholder-slate-dim outline-none focus:border-gold-400/50 focus:ring-2 focus:ring-gold-400/10 transition-all"
              />
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-dim pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" strokeLinecap="round" />
              </svg>
            </div>
          </form>

          {/* ── Right Actions ──────────────────────────────── */}
          <div className="flex items-center gap-1 ml-auto">

            {/* Theme Toggle */}
            <ThemeToggle />

            {/* Cart */}
            <Link to="/cart" className="relative p-2 rounded-xl text-slate-muted hover:text-slate-text hover:bg-navy-500 transition-colors">
              <CartIcon className="w-5 h-5" />
              <CountBadge count={totalItems} />
            </Link>

            {canShowCurrencySelector && (
              <>
                <label className="relative hidden sm:flex items-center rounded-xl border border-navy-400/40 bg-navy-700/80 text-slate-muted hover:text-slate-text pr-2">
                  <CurrencyIcon className="w-3.5 h-3.5 ml-2 mr-1 pointer-events-none" />
                  <select
                    aria-label="Select display currency"
                    className="bg-transparent text-xs font-medium py-1.5 pr-4 outline-none cursor-pointer appearance-none"
                    value={currencyCode}
                    onChange={handleCurrencyChange}
                  >
                    {availableCurrencies.map((entry) => (
                      <option key={entry.code} value={entry.code} className="text-slate-text bg-navy-800">
                        {entry.code}
                      </option>
                    ))}
                  </select>
                  <ChevronIcon className="w-3 h-3 text-slate-dim pointer-events-none" />
                </label>

                <label className="sm:hidden relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-navy-400/40 bg-navy-700/80 text-slate-muted hover:text-slate-text cursor-pointer">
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
                  className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-xl hover:bg-navy-500 transition-colors"
                >
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-navy-300 to-navy-500 flex items-center justify-center text-xs font-bold text-gold-300 overflow-hidden">
                    {user?.avatar_url ? (
                      <img src={user.avatar_url} alt={user?.name ?? 'Profile'} className="w-full h-full object-cover" />
                    ) : (
                      initials(user?.name)
                    )}
                  </div>
                  <span className="hidden md:block text-sm font-medium text-slate-text max-w-[100px] truncate">
                    {user?.name?.split(' ')[0]}
                  </span>
                  <ChevronIcon className={`w-3.5 h-3.5 text-slate-dim transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-52 glass rounded-xl shadow-modal border border-navy-400/30 overflow-hidden animate-fade-in">
                    <div className="px-4 py-3 border-b border-navy-400/20">
                      <p className="text-sm font-semibold text-slate-text truncate">{user?.name}</p>
                      <p className="text-xs text-slate-dim truncate">{user?.email}</p>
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
                          className="flex items-center gap-3 px-4 py-2.5 text-sm text-slate-muted hover:text-slate-text hover:bg-navy-500 transition-colors">
                          <span className="text-slate-dim">{icon}</span>{label}
                        </Link>
                      ))}
                    </div>
                    <div className="py-1 border-t border-navy-400/20">
                      <button
                        onClick={() => { logout(); setMenuOpen(false); navigate('/'); }}
                        className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-red-400 hover:bg-red-400/10 transition-colors"
                      >
                        <LogoutIcon /> Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="px-4 py-1.5 bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 text-sm font-semibold rounded-lg hover:brightness-110 transition-all">
                  Login
                </Link>
              </div>
            )}

            {/* Mobile hamburger */}
            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-xl text-slate-muted hover:text-slate-text hover:bg-navy-500 transition-colors">
              <div className="w-5 h-4 flex flex-col justify-between">
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? 'rotate-45 translate-y-[7px]' : ''}`} />
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? 'opacity-0' : ''}`} />
                <span className={`h-0.5 bg-current rounded transition-all ${mobileMenuOpen ? '-rotate-45 -translate-y-[7px]' : ''}`} />
              </div>
            </button>
          </div>
        </div>

        {/* ── Mobile Search ─────────────────────────────────── */}
        <div className="sm:hidden pb-3">
          <form onSubmit={handleSearch}>
            <div className="relative">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products…"
                className="w-full pl-9 pr-4 py-2.5 bg-navy-700 border border-navy-400/40 rounded-xl text-sm text-slate-text placeholder-slate-dim outline-none focus:border-gold-400/50 transition-all"
              />
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-dim pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" strokeLinecap="round" />
              </svg>
            </div>
          </form>
        </div>

        {/* ── Mobile Nav Menu ───────────────────────────────── */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-navy-400/20 pb-4 animate-fade-in">
            {canShowCurrencySelector && (
              <div className="px-2 py-3 border-b border-navy-400/10">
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
            {navLinks.map(({ to, label }) => (
              <Link key={to} to={to} onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center px-2 py-3 text-sm font-medium border-b border-navy-400/10 transition-colors ${location.pathname === to ? 'text-gold-300' : 'text-slate-muted hover:text-slate-text'
                  }`}
              >
                {label}
              </Link>
            ))}
          </div>
        )}
      </nav>
    </header>
  );
}

// ── Inline SVG Icons ──────────────────────────────────────
const ShieldIcon = ({ className }) => <svg className={className} fill="currentColor" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" /></svg>;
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
