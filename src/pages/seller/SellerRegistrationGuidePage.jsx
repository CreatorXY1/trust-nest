import { Link } from 'react-router-dom';
import BuyerSellerTransitionGuard from '../../components/auth/BuyerSellerTransitionGuard';

const REGISTRATION_STEPS = [
  ['1', 'Account Setup', 'account'],
  ['2', 'Business Identity', 'business'],
  ['3', 'Ownership & Authorization', 'ownership'],
  ['4', 'Verification & Compliance', 'verification'],
  ['5', 'Payout Setup', 'payout'],
];

function ArrowIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StepIcon({ type }) {
  const paths = {
    account: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /><path d="M19 5v5M16.5 7.5h5" /></>,
    business: <><path d="M4 10h16v10H4z" /><path d="M3 10l2-5h14l2 5" /><path d="M8 14h8M8 18h8" /></>,
    ownership: <><path d="M12 3l8 3v5c0 5-3.3 8.7-8 10-4.7-1.3-8-5-8-10V6l8-3z" /><path d="m8 12 2.5 2.5L16 9" /></>,
    verification: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v5h5M9 14l2 2 4-4" /></>,
    payout: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  };

  return (
    <svg aria-hidden="true" className="seller-guide-page__step-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[type]}
    </svg>
  );
}

export default function SellerRegistrationGuidePage() {
  return (
    <div className="seller-guide-page">
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className="seller-guide-page__hero" aria-labelledby="seller-guide-title">
        <div>
          <p className="seller-guide-page__eyebrow">Home Essential & Tools Portal for business sellers</p>
          <h1 id="seller-guide-title">Register your business shop with context.</h1>
          <p className="seller-guide-page__hero-copy">
            A business shop is the verified storefront buyers see on Home Essential & Tools Portal. This guide explains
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

        <div className="seller-guide-page__hero-aside">
          <figure className="seller-guide-page__hero-visual">
            <img src="/images/auth/seller-storefront-team.png" alt="Local business owners and service professionals standing in front of storefronts" />
            <figcaption>One workspace for the details buyers rely on.</figcaption>
          </figure>
          <aside className="seller-guide-page__hero-card" aria-label="Seller approval reminder">
            <span className="seller-guide-page__hero-card-label">Important distinction</span>
            <strong>Creating an account is the beginning, not approval.</strong>
            <p>
              Home Essential & Tools Portal reviews the business information and verification details before the business
              becomes eligible to list and sell.
            </p>
          </aside>
        </div>
      </section>

      <section className="seller-guide-page__visual-story" aria-labelledby="seller-guide-visual-title">
        <div className="seller-guide-page__visual-story-intro">
          <p className="seller-guide-page__eyebrow">A storefront buyers can trust</p>
          <h2 id="seller-guide-visual-title">Make your business easy to understand before checkout.</h2>
          <p>
            Clear product details, a recognizable storefront, and a careful handover help buyers feel
            confident choosing a local business.
          </p>
        </div>
        <div className="seller-guide-page__visual-grid">
          <figure className="seller-guide-page__visual-card seller-guide-page__visual-card--large">
            <img src="/images/auth/store-hub-business-interior.png" alt="A photographer documenting a bright business interior" loading="lazy" />
            <figcaption><strong>Show the business behind every listing.</strong><span>Give buyers context they can recognize.</span></figcaption>
          </figure>
          <figure className="seller-guide-page__visual-card">
            <img src="/images/auth/store-hub-handshake.png" alt="Business partners shaking hands over a documented agreement" loading="lazy" />
            <figcaption><strong>Build confidence into the transaction.</strong><span>Verification and escrow-style protection stay visible.</span></figcaption>
          </figure>
        </div>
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
              Business owners or authorized representatives who can provide the business information,
              ownership evidence, and documents required for the Seller Portal. Existing employees join
              through a server-validated business invitation.
            </p>
          </article>
          <article className="seller-guide-page__card">
            <h3>What you should prepare</h3>
            <ul>
              <li>Accurate legal and business contact information.</li>
              <li>Separate legal business and public store identities for a Davao City address.</li>
              <li>Government ID, registration, tax, and proof-of-address evidence as applicable.</li>
              <li>A bank payout account for review; Home Essential & Tools Portal seller payouts are fixed to PHP.</li>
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
          {REGISTRATION_STEPS.map(([number, title, icon]) => (
            <li key={number} className="seller-guide-page__step">
              <span className="seller-guide-page__step-number" aria-hidden="true">
                <span>{number}</span>
                <StepIcon type={icon} />
              </span>
              <strong>{title}</strong>
            </li>
          ))}
        </ol>

        <div className="seller-guide-page__grid" style={{ marginTop: '1rem' }}>
          <article className="seller-guide-page__card">
            <h3>Account, business, and authority</h3>
            <p>
              Create your account, verify your email, identify the legal business separately from its
              store name, and confirm whether you are the owner or an authorized representative.
            </p>
          </article>
          <article className="seller-guide-page__card seller-guide-page__card--gold">
            <h3>Evidence, review, and payout</h3>
            <p>
              Upload evidence through private storage, respond to any review or resubmission request,
              and configure a bank payout method in PHP. Registration submission is not selling approval.
            </p>
          </article>
        </div>

        <div className="seller-guide-page__note">
          <i className="ti ti-info-circle" aria-hidden="true" />
          <span>
            <strong>Verification comes after submission.</strong> Home Essential & Tools Portal checks the submitted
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
              After the account is created, verify your email and continue the five-step Seller Portal
              onboarding workspace. Your valid progress is saved server-side for secure resume.
            </p>
          </article>
          <article className="seller-guide-page__card">
            <h3>Wait for the right status</h3>
            <p>
              Home Essential & Tools Portal may keep the business in a pending or incomplete state while information is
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
