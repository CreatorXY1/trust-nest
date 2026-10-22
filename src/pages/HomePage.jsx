import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, BadgeCheck as VerifiedIcon, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import LocalShopsSection from '../components/home/LocalShopsSection';
import ProductSection from '../components/home/ProductSection';
import SellerCTASection from '../components/home/SellerCTASection';
import {
  BudgetRail,
  BuyerHelpSection,
  DealOfTheDaySection,
  ProtectionFlowSection,
  RoomAndEssentialsSection,
  StarterKitsSection,
} from '../components/home/FigmaHomeSections';
import { useAuth } from '../context/AuthContext';
import { homepageAPI, productsAPI } from '../services/api';
import Modal from '../components/ui/Modal';

function PortalConflictDialog({ conflict, isOpen, onClose }) {
  const isStoreHub = conflict === 'store_hub';
  const title = isStoreHub ? 'Store Hub Access Restricted' : 'Seller Portal Access Restricted';
  const body = isStoreHub
    ? 'You must logout your buyer account first before opening the Store Hub.'
    : 'You must logout your account first before going to the seller login portal page.';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm" className="seller-transition-dialog">
      <div className="seller-transition-dialog__icon" aria-hidden="true"><ShieldCheck /></div>
      <p className="seller-transition-dialog__lead">{title}</p>
      <p className="seller-transition-dialog__body">{body}</p>
      <div className="seller-transition-dialog__actions">
        <button type="button" onClick={onClose} className="seller-transition-dialog__cancel" autoFocus>Close</button>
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
  const [localShopProducts, setLocalShopProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [featuredError, setFeaturedError] = useState('');
  const [newArrivalsError, setNewArrivalsError] = useState('');
  const [homepageContent, setHomepageContent] = useState({ budgetLinks: [], starterKits: [], testimonials: [], faqs: [] });
  const [homepageContentError, setHomepageContentError] = useState('');
  const portalConflict = searchParams.get('portal_conflict');
  const portalConflictKind = portalConflict === 'seller_login' || portalConflict === 'store_hub' ? portalConflict : null;
  const [showPortalConflictDialog, setShowPortalConflictDialog] = useState(() => portalConflictKind !== null);

  useEffect(() => {
    if (portalConflictKind === null) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('portal_conflict');
      window.history.replaceState({}, '', url.pathname + (url.search || ''));
    } catch {
      // The notification remains useful even when history is unavailable in a test shell.
    }
  // The initial query signal is intentionally consumed once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let ignore = false;
    async function loadHomeFeed() {
      setLoading(true);
      const results = await Promise.allSettled([
        productsAPI.list({ limit: 8, sort: 'popular' }),
        // The product rails stay intentionally small, but the seller directory
        // needs the complete active catalog so every business with a listing
        // can appear in the Verified local sellers section.
        productsAPI.list({ limit: 1000, sort: 'newest' }),
        homepageAPI.content(),
      ]);
      if (ignore) return;
      const [featuredResult, arrivalsResult, contentResult] = results;
      if (featuredResult.status === 'fulfilled') {
        setFeaturedProducts(normalizeProducts(featuredResult.value).slice(0, 8));
        setFeaturedError('');
      } else {
        setFeaturedError(featuredResult.reason?.message ?? 'Featured products could not be loaded.');
      }
      if (arrivalsResult.status === 'fulfilled') {
        const newestProducts = normalizeProducts(arrivalsResult.value);
        setNewArrivals(newestProducts.slice(0, 8));
        setLocalShopProducts(newestProducts);
        setNewArrivalsError('');
      } else {
        setLocalShopProducts([]);
        setNewArrivalsError(arrivalsResult.reason?.message ?? 'New arrivals could not be loaded.');
      }
      if (contentResult.status === 'fulfilled') {
        setHomepageContent({
          budgetLinks: Array.isArray(contentResult.value?.budgetLinks) ? contentResult.value.budgetLinks : [],
          starterKits: Array.isArray(contentResult.value?.starterKits) ? contentResult.value.starterKits : [],
          testimonials: Array.isArray(contentResult.value?.testimonials) ? contentResult.value.testimonials : [],
          faqs: Array.isArray(contentResult.value?.faqs) ? contentResult.value.faqs : [],
        });
        setHomepageContentError('');
      } else {
        setHomepageContentError(contentResult.reason?.message ?? 'Homepage content could not be loaded.');
      }
      setLoading(false);
    }
    loadHomeFeed();
    return () => { ignore = true; };
  }, []);

  const heroProduct = featuredProducts[0] ?? newArrivals[0] ?? null;
  const hasNoProducts = !loading && !featuredError && !newArrivalsError
    && featuredProducts.length === 0 && newArrivals.length === 0;

  return (
    <div className="tn-home">
      <PortalConflictDialog
        conflict={portalConflictKind}
        isOpen={showPortalConflictDialog}
        onClose={() => setShowPortalConflictDialog(false)}
      />

      <HeroShowcase heroProduct={heroProduct} />

      <div className="tn-home__trust-strip" aria-label="Home Essential & Tools Portal shopping protections">
        <span><ShieldCheck aria-hidden="true" /><b>Escrow protection</b><small>Funds held until delivery</small></span>
        <span><VerifiedIcon aria-hidden="true" /><b>Verified sellers</b><small>Approved local shops</small></span>
        <span><MessageCircle aria-hidden="true" /><b>QR delivery handover</b><small>Confirm on arrival</small></span>
        <span><Sparkles aria-hidden="true" /><b>Dispute support</b><small>Evidence-based review</small></span>
      </div>

      <RoomAndEssentialsSection products={featuredProducts} />

      <DealOfTheDaySection products={featuredProducts} loading={loading} error={featuredError} />
      <BudgetRail items={homepageContent.budgetLinks} error={homepageContentError} />

      <ProductSection
        id="new-arrivals"
        eyebrow="New arrivals"
        title="Good finds, just arrived."
        products={newArrivals}
        loading={loading}
        error={newArrivalsError}
        tone="default"
        limit={6}
      />

      <StarterKitsSection collections={homepageContent.starterKits} loading={loading} error={homepageContentError} />

      <ProductSection
        id="best-sellers"
        eyebrow="Best sellers"
        title="Best sellers"
        products={featuredProducts.slice(0, 3)}
        loading={loading}
        error={featuredError}
        tone="default"
        limit={3}
        compact
      />

      <LocalShopsSection products={localShopProducts.length > 0 ? localShopProducts : featuredProducts} />

      <ProtectionFlowSection />
      <BuyerHelpSection mode="panels" />
      <BuyerHelpSection mode="quotes" testimonials={homepageContent.testimonials} />
      <SellerCTASection />
      <BuyerHelpSection mode="questions" questions={homepageContent.faqs} />

      {hasNoProducts ? (
        <div className="tn-feed-message tn-feed-message--empty" role="status">
          <strong>The marketplace is getting ready.</strong>
          <span>Check back soon for new home essentials and tools.</span>
          <Link to={isAuthenticated ? '/feedback' : '/login'}>Stay in the loop</Link>
        </div>
      ) : null}
    </div>
  );
}

function HeroShowcase({ heroProduct }) {
  const imageSource = heroProduct?.images?.[0] ?? heroProduct?.image ?? null;

  return (
    <section className="tn-home-hero" aria-labelledby="home-hero-title">
      <div className="tn-home-hero__copy">
        <p className="tn-home-hero__eyebrow">Home essentials and tools</p>
        <h1 id="home-hero-title">Everything for your home, from sofa to screwdriver.</h1>
        <p className="tn-home-hero__lede">Shop furniture, appliances, kitchen finds, and tools from approved local sellers. Your payment stays in escrow until your order arrives.</p>
        <div className="tn-home-hero__actions">
          <Link to="/products" className="tn-cta tn-cta--gold">Shop now <ArrowRight aria-hidden="true" /></Link>
          <Link to="#categories" className="tn-cta tn-cta--quiet">Shop by room <ArrowRight aria-hidden="true" /></Link>
        </div>
        <p className="tn-home-hero__caption"><BadgeCheck aria-hidden="true" /> Protection first. People you trust. Products that fit.</p>
      </div>
      <div className="tn-home-hero__visual" aria-label="Featured home collection">
        {imageSource ? <img src={imageSource} alt={heroProduct?.name || 'Featured Home Essential & Tools Portal product'} loading="eager" fetchPriority="high" /> : <div className="tn-home-hero__fallback" aria-label="Production catalog image unavailable" />}
        <div className="tn-home-hero__product-note">
          <span>Featured home find</span>
          <strong>{heroProduct?.name || 'Make yourself at home'}</strong>
          <small>{heroProduct?.price ? `₱${Number(heroProduct.price).toLocaleString('en-PH')}` : 'Curated local essentials'}</small>
        </div>
      </div>
    </section>
  );
}
