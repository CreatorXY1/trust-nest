import { Link } from 'react-router-dom';

export default function SellerHeader() {
  return (
    <header className="md-header">
      {/* Brand */}
      <Link to="/seller/dashboard" className="md-header__brand">
        <div className="md-header__brand-icon">
          <i className="ti ti-hexagon" />
        </div>
        <div className="md-header__brand-text">
          <span className="md-header__brand-name">KOMBAI</span>
          <span className="md-header__brand-subtitle">Seller Portal</span>
        </div>
      </Link>

      {/* Search */}
      <div className="md-header__search">
        <div className="md-header__search-wrapper">
          <i className="ti ti-search md-header__search-icon" />
          <input
            type="text"
            className="md-header__search-input"
            placeholder="Search orders, SKU, customers..."
            aria-label="Search orders, SKU, customers"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="md-header__actions">
        <div className="md-header__icons">
          <button
            type="button"
            className="md-header__icon-btn md-header__icon-btn--notify"
            aria-label="Notifications"
            title="Notifications"
          >
            <i className="ti ti-bell" />
          </button>
          <button
            type="button"
            className="md-header__icon-btn"
            aria-label="Messages"
            title="Messages"
          >
            <i className="ti ti-mail" />
          </button>
        </div>

        <div className="md-header__divider" />

        <div className="md-header__user">
          <div className="md-header__user-chip">
            <div className="md-header__avatar-wrapper">
              <img
                src="https://i.pravatar.cc/100?u=kombai_seller"
                alt="Marcus Aurelius"
                className="md-header__avatar"
                loading="lazy"
              />
              <div className="md-header__avatar-status" />
            </div>
            <div>
              <p className="md-header__user-name">Marcus Aurelius</p>
              <p className="md-header__user-role">Business Pro</p>
            </div>
          </div>

          <button type="button" className="md-header__cta">
            <i className="ti ti-plus" />
            <span>New Product</span>
          </button>
        </div>
      </div>
    </header>
  );
}
