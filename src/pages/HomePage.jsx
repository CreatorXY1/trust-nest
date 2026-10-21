import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import CategoryQuickLinks from '../components/home/CategoryQuickLinks';
import HowItWorksSection from '../components/home/HowItWorksSection';
import ProductSection from '../components/home/ProductSection';
import SellerCTASection from '../components/home/SellerCTASection';
import SupportSection from '../components/home/SupportSection';
import LocalShopsSection from '../components/home/LocalShopsSection';
import TrustSignalsSection from '../components/home/TrustSignalsSection';
import WhyTrustNestSection from '../components/home/WhyTrustNestSection';
import { useAuth } from '../context/AuthContext';
import { productsAPI } from '../services/api';
import Modal from '../components/ui/Modal';

/**
 * PortalConflictDialog
 *
 * Displayed when an authenticated customer is bounced away from another
 * portal's routes and is redirected back here:
 *   - `?portal_conflict=seller_login` — from SellerAuthLayout (buyer tried to
 *     open /seller/login or another seller auth route).
 *   - `?portal_conflict=store_hub` — from StoreHubGuestLayout (buyer tried to
 *     open a /store-hub/* route).
 *
 * IMPORTANT: This dialog is a UI NOTIFICATION ONLY.  The authorization
 * decision ("this buyer cannot access that portal") is made exclusively by
 * SellerAuthLayout / StoreHubGuestLayout.  This component must never be used
 * as an authorization gate — it only displays a message after the fact.
 */
function PortalConflictDialog({ conflict, isOpen, onClose }) {
  const isStoreHub = conflict === 'store_hub';
  const title = isStoreHub ? 'Store Hub Access Restricted' : 'Seller Portal Access Restricted';
  const body = isStoreHub
    ? 'You must logout your buyer account first before opening the Store Hub.'
    : 'You must logout your account first before going to the seller login portal page.';
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      className="seller-transition-dialog"
    >
      <div className="seller-transition-dialog__icon" aria-hidden="true">
        <i className="ti ti-building-store" />
      </div>
      <p className="seller-transition-dialog__lead">{title}</p>
      <p className="seller-transition-dialog__body">
        {body}
      </p>
      <div className="seller-transition-dialog__actions">
        <button
          type="button"
          onClick={onClose}
          className="seller-transition-dialog__cancel"
          autoFocus
        >
          Close
        </button>
      </div>
    </Modal>
  );
}

function normalizeProducts(data) {
  return Array.isArray(data?.products) ? data.products : Array.isArray(data) ? data : [];
}

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [newArrivals, setNewArrivals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [featuredError, setFeaturedError] = useState('');
  const [newArrivalsError, setNewArrivalsError] = useState('');

  // Portal conflict dialog state.
  // The param is a UI signal from SellerAuthLayout (seller_login) or
  // StoreHubGuestLayout (store_hub) meaning: "an authenticated customer tried
  // to visit that portal's route and was redirected here".
  // We read it once, then remove it from the URL so it does not persist
  // across refreshes, bookmarks, or sharing of the URL.
  const portalConflict = searchParams.get('portal_conflict');
  const portalConflictKind = portalConflict === 'seller_login' || portalConflict === 'store_hub'
    ? portalConflict
    : null;
  const [showPortalConflictDialog, setShowPortalConflictDialog] = useState(
    () => portalConflictKind !== null
  );

  useEffect(() => {
    if (portalConflictKind !== null) {
      // Remove the param from the URL without a navigation/re-render.
      // replaceState keeps history clean; the dialog is already open.
      // Use a try/catch: in test environments window.location.href may be
      // empty or a relative path that new URL() cannot parse.
      try {
        const base = window.location.href || (window.location.origin + window.location.pathname + window.location.search);
        const url = new URL(base);
        url.searchParams.delete('portal_conflict');
        window.history.replaceState({}, '', url.pathname + (url.search || ''));
      } catch {
        // Fallback: remove the param from just the search string
        try {
          const params = new URLSearchParams(window.location.search);
          params.delete('portal_conflict');
          const newSearch = params.toString() ? `?${params.toString()}` : '';
          window.history.replaceState({}, '', window.location.pathname + newSearch);
        } catch {
          // Last resort: no-op — the dialog showed but the URL wasn't cleaned
        }
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function closePortalConflictDialog() {
    setShowPortalConflictDialog(false);
  }

  useEffect(() => {
    let ignore = false;

    async function loadHomeFeed() {
      setLoading(true);
      const results = await Promise.allSettled([
        productsAPI.list({ limit: 8, sort: 'popular' }),
        productsAPI.list({ limit: 8, sort: 'newest' }),
      ]);

      if (ignore) return;

      const [featuredResult, arrivalsResult] = results;
      if (featuredResult.status === 'fulfilled') {
        setFeaturedProducts(normalizeProducts(featuredResult.value).slice(0, 8));
        setFeaturedError('');
      } else {
        setFeaturedError(featuredResult.reason?.message ?? 'Featured products could not be loaded.');
      }

      if (arrivalsResult.status === 'fulfilled') {
        setNewArrivals(normalizeProducts(arrivalsResult.value).slice(0, 8));
        setNewArrivalsError('');
      } else {
        setNewArrivalsError(arrivalsResult.reason?.message ?? 'New arrivals could not be loaded.');
      }

      setLoading(false);
    }

    loadHomeFeed();
    return () => { ignore = true; };
  }, []);

  const heroProduct = featuredProducts[0] ?? newArrivals[0] ?? null;
  const heroImage = '/trustnest-family-kitchen-hero.jpg';
  const heroFallbackImage = heroProduct?.images?.[1] ?? heroProduct?.image ?? null;

  return (
    <div className="tn-home">
      {/* Portal conflict notification dialog (UI signal only — NOT an auth gate) */}
      <PortalConflictDialog
        conflict={portalConflictKind}
        isOpen={showPortalConflictDialog}
        onClose={closePortalConflictDialog}
      />

      <section className="tn-home-hero" aria-labelledby="home-hero-title">
        <HeroShowcase heroImage={heroImage} fallbackImage={heroFallbackImage} />
      </section>

      <CategoryQuickLinks products={[...featuredProducts, ...newArrivals]} />

      <ProductSection
        id="new-arrivals"
        eyebrow="Fresh from local shops"
        title="Good finds, just arrived."
        description="New products for the spaces you use every day."
        products={newArrivals}
        loading={loading}
        error={newArrivalsError}
        tone="white"
      />

      <ProductSection
        id="featured-products"
        eyebrow="Picked by the community"
        title="Popular picks."
        description="Popular finds from the catalog, selected by real buyer activity."
        products={featuredProducts}
        loading={loading}
        error={featuredError}
        tone="soft"
        maxProducts={3}
      />

      <LocalShopsSection products={[...featuredProducts, ...newArrivals]} />

      <WhyTrustNestSection />

      <HowItWorksSection />

      <TrustSignalsSection />
      <SellerCTASection />
      <SupportSection />

      {!loading && !featuredError && !newArrivalsError && featuredProducts.length === 0 && newArrivals.length === 0 ? (
        <div className="tn-feed-message tn-feed-message--empty" role="status">
          <strong>The marketplace is getting ready.</strong>
          <span>Check back soon for new home essentials and tools.</span>
          <Link to={isAuthenticated ? '/feedback' : '/login'}>Stay in the loop</Link>
        </div>
      ) : null}
    </div>
  );
}

function HeroShowcase({ heroImage, fallbackImage }) {
  const [imageSource, setImageSource] = useState(heroImage);

  useEffect(() => {
    setImageSource(heroImage);
  }, [heroImage]);

  function handleImageError() {
    setImageSource((currentSource) => (
      fallbackImage && currentSource !== fallbackImage ? fallbackImage : null
    ));
  }

  return (
    <div className="tn-home-hero__frame">
      <div className="tn-home-hero__media" aria-hidden="true">
        {imageSource ? (
          <img src={imageSource} alt="" loading="eager" fetchPriority="high" onError={handleImageError} />
        ) : (
          <div className="tn-home-hero__fallback" />
        )}
      </div>
      <div className="tn-home-hero__scrim" aria-hidden="true" />
      <div className="tn-home-hero__copy">
        <p className="tn-home-hero__eyebrow">TRUSTNEST · HOME &amp; LIVING</p>
        <h1 id="home-hero-title">Everything for home, in one place.</h1>
        <p className="tn-home-hero__lede">
          Find thoughtful home essentials, useful tools, and trusted local shops in one place.
        </p>
        <div className="tn-home-hero__actions">
          <Link to="/products" className="tn-cta tn-cta--gold">Shop the collection <ArrowIcon /></Link>
          <a href="#categories" className="tn-cta tn-cta--quiet">Explore categories</a>
        </div>
        <div className="tn-home-hero__trust" aria-label="Marketplace benefits">
          <span><VerifiedIcon /> Verified sellers</span>
          <span><ShieldIcon /> Protected checkout</span>
          <span><ChatIcon /> Buyer support</span>
        </div>
      </div>
    </div>
  );
}

function ArrowIcon() {
  return <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function VerifiedIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ShieldIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3l7 3v5c0 4.4-2.8 8.2-7 10-4.2-1.8-7-5.6-7-10V6l7-3z" strokeLinecap="round" strokeLinejoin="round" /><path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ChatIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 11.5a7.5 7.5 0 01-8 7.5 8.6 8.6 0 01-3.7-.8L4 20l1.2-3.6A7.2 7.2 0 014 11.5 7.5 7.5 0 0112 4a7.5 7.5 0 018 7.5z" strokeLinecap="round" strokeLinejoin="round" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
