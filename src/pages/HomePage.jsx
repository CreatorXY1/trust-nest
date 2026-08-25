import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import CategoryQuickLinks from '../components/home/CategoryQuickLinks';
import HowItWorksSection from '../components/home/HowItWorksSection';
import ProductSection from '../components/home/ProductSection';
import SellerCTASection from '../components/home/SellerCTASection';
import SupportSection from '../components/home/SupportSection';
import TrustSignalsSection from '../components/home/TrustSignalsSection';
import WhyTrustNestSection from '../components/home/WhyTrustNestSection';
import { useAuth } from '../context/AuthContext';
import { productsAPI } from '../services/api';

function normalizeProducts(data) {
  return Array.isArray(data?.products) ? data.products : Array.isArray(data) ? data : [];
}

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [newArrivals, setNewArrivals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [featuredError, setFeaturedError] = useState('');
  const [newArrivalsError, setNewArrivalsError] = useState('');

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

  const categoryProducts = useMemo(() => {
    const seen = new Set();
    return [...featuredProducts, ...newArrivals].filter((product) => {
      if (!product?.id || seen.has(product.id)) return false;
      seen.add(product.id);
      return true;
    });
  }, [featuredProducts, newArrivals]);

  const heroProduct = featuredProducts[0] ?? newArrivals[0] ?? null;
  const heroSupportingProducts = featuredProducts.slice(1, 3);

  return (
    <div className="tn-home">
      <section className="tn-home-hero" aria-labelledby="home-hero-title">
        <div className="tn-home-hero__copy">
          <p className="tn-section-eyebrow">Home essentials, thoughtfully sourced</p>
          <h1 id="home-hero-title">Find the pieces that make home feel like yours.</h1>
          <p className="tn-home-hero__lede">
            Explore furniture, appliances, kitchen finds, and tools from approved local sellers — all in one considered marketplace.
          </p>
          <div className="tn-home-hero__actions">
            <Link to="/products" className="tn-cta tn-cta--gold">Shop products <ArrowIcon /></Link>
            <a href="#categories" className="tn-cta tn-cta--quiet">Browse categories</a>
          </div>
          <div className="tn-home-hero__trust" aria-label="Marketplace benefits">
            <span><VerifiedIcon /> Verified sellers</span>
            <span><ShieldIcon /> Protected checkout</span>
            <span><ChatIcon /> Buyer support</span>
          </div>
        </div>

        <HeroShowcase product={heroProduct} supportingProducts={heroSupportingProducts} />
      </section>

      <CategoryQuickLinks products={categoryProducts} />

      <ProductSection
        id="featured-products"
        eyebrow="Curated for the everyday"
        title="Featured products"
        description="Popular finds from the catalog, selected by real buyer activity."
        products={featuredProducts}
        loading={loading}
        error={featuredError}
        tone="white"
      />

      <WhyTrustNestSection />

      <ProductSection
        id="new-arrivals"
        eyebrow="Fresh to the marketplace"
        title="New arrivals"
        description="Recently listed products worth a closer look."
        products={newArrivals}
        loading={loading}
        error={newArrivalsError}
        tone="soft"
      />

      <HowItWorksSection />

      <ProductSection
        id="trending-products"
        eyebrow="What shoppers are exploring"
        title="Trending now"
        description="A quick pulse on products getting attention across the marketplace."
        products={featuredProducts.slice(4, 8).length > 0 ? featuredProducts.slice(4, 8) : featuredProducts.slice(0, 4)}
        loading={loading}
        error={featuredError}
        tone="white"
      />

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

function HeroShowcase({ product, supportingProducts }) {
  return (
    <div className="tn-home-hero__visual" aria-label="Featured marketplace products">
      <div className="tn-home-hero__visual-glow" />
      <div className="tn-home-hero__visual-grid" aria-hidden="true" />

      <div className="tn-hero-product-frame">
        {product?.image ? (
          <img src={product.image} alt={product.name} loading="eager" />
        ) : (
          <div className="tn-hero-product-frame__placeholder" aria-hidden="true">
            <span>TN</span>
            <i />
            <i />
          </div>
        )}
        <div className="tn-hero-product-frame__caption">
          <span>{product?.category ?? 'Home edit'}</span>
          <strong>{product?.name ?? 'Useful things for the way you live'}</strong>
        </div>
      </div>

      {supportingProducts.map((supportingProduct, index) => (
        <div key={supportingProduct.id} className={`tn-hero-mini-card tn-hero-mini-card--${index + 1}`}>
          {supportingProduct.image ? <img src={supportingProduct.image} alt="" loading="lazy" /> : <span aria-hidden="true">{supportingProduct.name?.[0] ?? 'T'}</span>}
          <div>
            <small>{supportingProduct.category ?? 'Marketplace find'}</small>
            <strong>{supportingProduct.name}</strong>
          </div>
        </div>
      ))}

      <span className="tn-hero-stamp"><ShieldIcon /> Protected by process</span>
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
