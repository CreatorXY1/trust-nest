import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="border-t border-navy-400/20 mt-auto">
      <div className="page-container py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center">
                <svg className="w-4 h-4 text-navy-900" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1z" />
                </svg>
              </div>
              <span className="font-display font-bold text-lg">Trust<span className="gradient-gold">Nest</span></span>
            </div>
            <p className="text-sm text-slate-dim leading-relaxed">
              Every transaction, escrow-protected. Shop with complete confidence.
            </p>
            <div className="flex gap-3 mt-4">
              {['facebook', 'twitter', 'instagram'].map((s) => (
                <a key={s} href="#" className="w-8 h-8 rounded-lg bg-navy-500 flex items-center justify-center text-slate-dim hover:text-gold-400 hover:bg-navy-400 transition-colors">
                  <span className="text-xs font-bold">{s[0].toUpperCase()}</span>
                </a>
              ))}
            </div>
          </div>

          {/* Links */}
          {[
            { heading: 'Marketplace', links: [['/', 'Home'], ['/products', 'Browse Products'], ['/cart', 'Cart'], ['/orders', 'My Orders']] },
            { heading: 'Account', links: [['/profile', 'My Profile'], ['/messages', 'Messages'], ['/disputes', 'Disputes'], ['/feedback', 'Feedback']] },
            { heading: 'Trust & Safety', links: [['#', 'How Escrow Works'], ['#', 'Buyer Protection'], ['#', 'Dispute Resolution'], ['#', 'Help Center']] },
          ].map(({ heading, links }) => (
            <div key={heading}>
              <h4 className="text-sm font-semibold text-slate-text mb-4 font-display">{heading}</h4>
              <ul className="space-y-2.5">
                {links.map(([to, label]) => (
                  <li key={label}>
                    <Link to={to} className="text-sm text-slate-dim hover:text-gold-300 transition-colors">{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="section-divider" />

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-dim">
          <p>© {new Date().getFullYear()} TrustNest. All rights reserved.</p>
          <div className="flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5 text-emerald-400" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 1L3 5v6c0 5.25 3.75 10.15 9 11.25C17.25 21.15 21 16.25 21 11V5L12 1zm-1 13l-3-3 1.41-1.41L11 11.17l4.59-4.58L17 8l-6 6z" />
            </svg>
            <span>Escrow-secured payments · Verified sellers · Admin oversight</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
