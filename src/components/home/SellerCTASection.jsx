import { Link } from 'react-router-dom';

export default function SellerCTASection() {
  return (
    <section className="tn-home-section tn-seller-cta" aria-labelledby="seller-cta-title">
      <div className="tn-seller-cta__copy">
        <p className="tn-section-eyebrow">For approved business sellers</p>
        <h2 id="seller-cta-title" className="tn-section-title">Bring your best local products to more buyers.</h2>
        <p className="tn-section-description">
          List products, manage orders, stay in touch with customers, and build credibility through a marketplace designed for accountable commerce.
        </p>
        <Link to="/seller/register-guide" className="tn-cta tn-cta--light">
          Register my business shop
          <ArrowIcon />
        </Link>
      </div>
      <div className="tn-seller-cta__aside" aria-hidden="true">
        <div className="tn-seller-cta__aside-card">
          <span className="tn-seller-cta__aside-label">Seller workspace</span>
          <strong>Listings that feel easy to manage.</strong>
          <span className="tn-seller-cta__aside-line" />
          <span className="tn-seller-cta__aside-line tn-seller-cta__aside-line--short" />
        </div>
      </div>
    </section>
  );
}

function ArrowIcon() {
  return <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
