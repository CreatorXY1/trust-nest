import { Link } from 'react-router-dom';
import BuyerSellerTransitionGuard from '../../components/auth/BuyerSellerTransitionGuard';

const REGISTRATION_STEPS = [
  ['1', 'Business Information'],
  ['2', 'Government ID / Business Registration / Tax ID'],
  ['3', 'Store Information'],
  ['4', 'Bank / GCash Payout Information'],
  ['5', 'Verification'],
];

function ArrowIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function SellerRegistrationGuidePage() {
  return (
    <div className="seller-guide-page">
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className="seller-guide-page__hero" aria-labelledby="seller-guide-title">
        <div>
          <p className="seller-guide-page__eyebrow">TrustNest for business sellers</p>
          <h1 id="seller-guide-title">Register your business shop with context.</h1>
          <p className="seller-guide-page__hero-copy">
            A business shop is the verified storefront buyers see on TrustNest. This guide explains
            what to prepare, how registration works, and what must happen before your shop can sell.
          </p>
          <div className="seller-guide-page__hero-actions">
            <BuyerSellerTransitionGuard destination="/seller/register">
              {(requestTransition) => (
                <Link
                  to="/seller/register"
                  onClick={requestTransition}
                  className="tn-cta tn-cta--gold"
                >
                  Register my business shop
                  <ArrowIcon />
                </Link>
              )}
            </BuyerSellerTransitionGuard>
            <a href="#registration-process" className="tn-cta seller-guide-page__secondary-cta">
              See the five steps
            </a>
          </div>
        </div>

        <aside className="seller-guide-page__hero-card" aria-label="Seller approval reminder">
          <span className="seller-guide-page__hero-card-label">Important distinction</span>
          <strong>Creating an account is the beginning, not approval.</strong>
          <p>
            TrustNest reviews the business information and verification details before the business
            becomes eligible to list and sell.
          </p>
        </aside>
      </section>

      {/* ── What it means ───────────────────────────────── */}
      <section className="seller-guide-page__section" aria-labelledby="meaning-title">
        <div className="seller-guide-page__section-heading">
          <p className="seller-guide-page__eyebrow">Before you start</p>
          <h2 id="meaning-title">What registering a business shop means</h2>
          <p>
            You are creating a business workspace for managing a storefront, products, orders,
            customer conversations, and payout details. Seller access is tied to the appropriate
            business account and company identity; buyers will only see a shop as eligible to sell
            after the required verification is complete.
          </p>
        </div>

        <div className="seller-guide-page__grid">
          <article className="seller-guide-page__card seller-guide-page__card--teal">
            <h3>Who can register</h3>
            <p>
              Business owners, authorized representatives, or invited employees who can provide the
              business information and company email required for the Seller Portal.
            </p>
          </article>
          <article className="seller-guide-page__card">
            <h3>What you should prepare</h3>
            <ul>
              <li>Accurate legal and business contact information.</li>
              <li>At least one government, business-registration, or tax identification detail.</li>
              <li>Store identity and location information buyers can understand.</li>
              <li>Bank, GCash, or another supported payout account.</li>
            </ul>
          </article>
        </div>
      </section>

      {/* ── Registration path ────────────────────────────── */}
      <section id="registration-process" className="seller-guide-page__section" aria-labelledby="process-title">
        <div className="seller-guide-page__section-heading">
          <p className="seller-guide-page__eyebrow">Seller registration process</p>
          <h2 id="process-title">Five steps from business details to eligibility</h2>
          <p>
            Complete the information progressively. You can save onboarding progress, but incomplete
            or unverified information does not unlock selling.
          </p>
        </div>

        <ol className="seller-guide-page__steps">
          {REGISTRATION_STEPS.map(([number, title]) => (
            <li key={number} className="seller-guide-page__step">
              <span className="seller-guide-page__step-number" aria-hidden="true">{number}</span>
              <strong>{title}</strong>
            </li>
          ))}
        </ol>

        <div className="seller-guide-page__grid" style={{ marginTop: '1rem' }}>
          <article className="seller-guide-page__card">
            <h3>Business and store information</h3>
            <p>
              Provide the business type, address, city, country, and store or brand name that will
              be displayed to marketplace buyers.
            </p>
          </article>
          <article className="seller-guide-page__card seller-guide-page__card--gold">
            <h3>Identification and payout information</h3>
            <p>
              Submit the available government ID, business registration, or tax ID details, then
              configure the bank or GCash payout information needed for seller operations.
            </p>
          </article>
        </div>

        <div className="seller-guide-page__note">
          <i className="ti ti-info-circle" aria-hidden="true" />
          <span>
            <strong>Verification comes after submission.</strong> TrustNest checks the submitted
            business and identity information. A registered account can continue onboarding, but the
            business becomes eligible to sell only when the required onboarding and verification
            conditions are satisfied.
          </span>
        </div>
      </section>

      {/* ── After registration ───────────────────────────── */}
      <section className="seller-guide-page__section" aria-labelledby="after-title">
        <div className="seller-guide-page__section-heading">
          <p className="seller-guide-page__eyebrow">After registration</p>
          <h2 id="after-title">What happens next</h2>
        </div>
        <div className="seller-guide-page__grid">
          <article className="seller-guide-page__card">
            <h3>Continue in the Seller Portal</h3>
            <p>
              After the account is created, sign in with the company email assigned to you and
              continue the existing seller onboarding workspace.
            </p>
          </article>
          <article className="seller-guide-page__card">
            <h3>Wait for the right status</h3>
            <p>
              TrustNest may keep the business in a pending or incomplete state while information is
              missing or under review. Selling and listing eligibility is not implied by account
              creation alone.
            </p>
          </article>
        </div>
      </section>

      {/* ── Closing CTA ──────────────────────────────────── */}
      <div className="seller-guide-page__bottom-cta">
        <p>Ready to begin the business-shop registration flow?</p>
        <BuyerSellerTransitionGuard destination="/seller/register">
          {(requestTransition) => (
            <Link to="/seller/register" onClick={requestTransition} className="tn-cta tn-cta--gold">
              Register my business shop
              <ArrowIcon />
            </Link>
          )}
        </BuyerSellerTransitionGuard>
      </div>
    </div>
  );
}