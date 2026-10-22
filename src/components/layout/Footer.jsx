import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import BuyerSellerTransitionGuard from '../auth/BuyerSellerTransitionGuard';

const FOOTER_GROUPS = [
  {
    heading: 'Marketplace',
    links: [
      ['/products', 'Browse products'],
      ['/#categories', 'Shop by category'],
      ['/#how-it-works', 'How it works'],
      ['/cart', 'Cart'],
    ],
  },
  {
    heading: 'For sellers',
    links: [
      ['/seller/register-guide', 'Register my business shop'],
      ['/seller/register-guide#registration-process', 'Seller registration process'],
      ['/seller/onboarding', 'Seller onboarding'],
      ['/seller/login', 'Store Hub Sign in', 'seller-transition'],
    ],
  },
  {
    heading: 'Support',
    links: [
      ['/#support', 'Buyer support'],
      ['/feedback', 'Feedback'],
      ['/messages', 'Messages'],
      ['/orders', 'My orders'],
    ],
  },
];

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-gray-200 bg-gray-50 pt-12 pb-8 md:pt-16 md:pb-12">
      <div className="page-container">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-[1.25fr_repeat(3,1fr)]">
          <div className="col-span-2 md:col-span-1">
            <BrandLogo
              to="/"
              className="flex items-center gap-2.5 mb-4"
              imageClassName="w-8 h-8 rounded-lg"
              imageStyle={{ border: '1px solid #e3e6e6', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' }}
              nameClassName="font-display font-bold text-lg text-navy-950"
            />
            <p className="max-w-xs text-sm leading-relaxed text-gray-500">
              A considered marketplace for home essentials and tools, backed by clear transaction support.
            </p>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.12em] text-slate-dim">
              Discover locally. Shop with context.
            </p>
          </div>

          {FOOTER_GROUPS.map(({ heading, links }) => (
            <div key={heading}>
              <h2 className="mb-4 font-display text-sm font-semibold text-navy-950">{heading}</h2>
              <ul className="space-y-2.5">
                {links.map(([to, label, behavior]) => (
                  <li key={label}>
                    {to.startsWith('/#') ? (
                      <a href={to} className="text-sm text-gray-500 transition-colors hover:text-gold-400">{label}</a>
                    ) : behavior === 'seller-transition' ? (
                      <BuyerSellerTransitionGuard destination={to}>
                        {(requestTransition) => (
                          <Link
                            to={to}
                            onClick={requestTransition}
                            className="text-sm text-gray-500 transition-colors hover:text-gold-400"
                          >
                            {label}
                          </Link>
                        )}
                      </BuyerSellerTransitionGuard>
                    ) : (
                      <Link to={to} className="text-sm text-gray-500 transition-colors hover:text-gold-400">{label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="section-divider mt-8 mb-6 md:mt-10 md:mb-8" />

        <div className="flex flex-col items-center justify-between gap-3 text-center text-xs leading-relaxed text-gray-400 sm:flex-row sm:text-left">
          <p>&copy; {new Date().getFullYear()} Home Essential & Tools Portal. All rights reserved.</p>
          <div className="flex items-center gap-1.5">
            <svg className="h-3.5 w-3.5 shrink-0 text-emerald-400" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1zm-1 13l-3-3 1.41-1.41L11 11.17l4.59-4.58L17 8l-6 6z" />
            </svg>
            <span>Protected checkout · Verified sellers · Buyer support</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
