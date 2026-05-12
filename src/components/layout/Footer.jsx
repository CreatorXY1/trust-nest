import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-gray-200 bg-gray-50 pt-12 pb-8 md:pt-16 md:pb-12">
      <div className="page-container">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-4">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <BrandLogo
              to="/"
              className="flex items-center gap-2.5 mb-4"
              imageClassName="w-8 h-8 rounded-lg"
              imageStyle={{
                border: '1px solid #e3e6e6',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
              }}
              nameClassName="font-display font-bold text-lg text-navy-950"
            />
            <p className="text-sm text-gray-500 leading-relaxed">
              Every transaction, escrow-protected. Shop with complete confidence.
            </p>
            <div className="flex gap-3 mt-4">
              {['facebook', 'twitter', 'instagram'].map((s) => (
                <a key={s} href="#" className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gold-400 hover:bg-gray-200 transition-colors">
                  <span className="text-xs font-bold">{s[0].toUpperCase()}</span>
                </a>
              ))}
            </div>
          </div>

          {/* Links */}
          {[
            { heading: 'Marketplace', links: [['/', 'Home'], ['/products', 'Browse Products'], ['/cart', 'Cart'], ['/orders', 'My Orders']] },
            { heading: 'Account', links: [['/profile', 'My Profile'], ['/orders', 'My Orders'], ['/messages', 'Messages'], ['/disputes', 'Disputes'], ['/feedback', 'Feedback']] },
            { heading: 'Trust & Safety', links: [['#', 'How Escrow Works'], ['#', 'Buyer Protection'], ['#', 'Dispute Resolution'], ['#', 'Help Center']] },
          ].map(({ heading, links }) => (
            <div key={heading}>
              <h4 className="text-sm font-semibold text-navy-950 mb-4 font-display">{heading}</h4>
              <ul className="space-y-2.5">
                {links.map(([to, label]) => (
                  <li key={label}>
                    <Link to={to} className="text-sm text-gray-500 hover:text-gold-400 transition-colors">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="section-divider mt-8 mb-6 md:mt-10 md:mb-8" />

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left text-xs leading-relaxed text-gray-400">
          <p>&copy; {new Date().getFullYear()} TrustNest. All rights reserved.</p>
          <div className="flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5 shrink-0 text-emerald-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1zm-1 13l-3-3 1.41-1.41L11 11.17l4.59-4.58L17 8l-6 6z" />
            </svg>
            <span>Escrow-secured payments &middot; Verified sellers &middot; Admin oversight</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
