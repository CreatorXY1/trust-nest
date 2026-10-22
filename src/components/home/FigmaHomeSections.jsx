import { createElement } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleHelp,
  Hammer,
  House,
  LampDesk,
  LockKeyhole,
  PackageCheck,
  Paintbrush,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';

const ROOMS = [
  ['Living room', 'Furniture'],
  ['Kitchen', 'Kitchen & Dining'],
  ['Bedroom', 'Bedding & Sleep'],
  ['Bathroom', 'Home Decor'],
  ['Garage and workshop', 'Electrical Tools'],
  ['Garden and outdoor', 'Home Decor'],
];

const ESSENTIALS = [
  ['Furniture', 'Furniture', House],
  ['Appliances', 'Large Appliances', ShoppingBag],
  ['Hand tools', 'Electrical Tools', Hammer],
  ['Power tools', 'Electrical Tools', Wrench],
  ['Lighting', 'Home Decor', LampDesk],
  ['Storage', 'Home Decor', PackageCheck],
  ['Cleaning', 'Home Decor', Sparkles],
  ['Electrical', 'Electrical Tools', LockKeyhole],
];

function productImage(product) {
  return product?.images?.[0] || product?.image || '';
}

function ProductMedia({ product, className = '', alt = '' }) {
  const src = productImage(product);
  return src
    ? <img className={className} src={src} alt={alt} loading="lazy" />
    : <span className={`${className} tn-product-media-empty`} aria-hidden="true"><ShoppingBag /></span>;
}

function StarterKitMedia({ collection }) {
  if (collection?.image) {
    return <img className="tn-kit-card__image" src={collection.image} alt={collection.imageAlt || collection.title} loading="lazy" />;
  }
  return <ProductMedia product={collection?.items?.[0]} alt={collection?.title || 'Starter kit'} />;
}

function productPrice(product) {
  if (!product) return 'Price on listing';
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: product.sellerCurrency || 'PHP', maximumFractionDigits: 2 }).format(product.sellerPrice ?? product.price ?? 0);
}

function ProductLink({ product, children, className = '' }) {
  if (!product?.id) return <span className={className}>{children}</span>;
  return <Link className={className} to={`/products/${product.id}`}>{children}</Link>;
}

export function RoomAndEssentialsSection({ products = [] }) {
  return (
    <section id="categories" className="tn-home-section tn-discovery-section" aria-labelledby="rooms-title">
      <div className="tn-section-heading">
        <div>
          <p className="tn-section-eyebrow">Shop by room</p>
          <h2 id="rooms-title" className="tn-section-title">Make yourself at home.</h2>
        </div>
        <Link className="tn-section-link" to="/products">See all rooms <ArrowRight aria-hidden="true" /></Link>
      </div>

      <div className="tn-room-grid">
        {ROOMS.map(([label, category], index) => {
          const product = products.find((entry) => entry.category === category) || products[index % Math.max(products.length, 1)];
          return (
            <Link key={label} className="tn-room-card" to={`/products?category=${encodeURIComponent(category)}`}>
              <span className="tn-room-card__media">
                <ProductMedia product={product} />
              </span>
              <span className="tn-room-card__label">{label}</span>
              <ChevronRight aria-hidden="true" />
            </Link>
          );
        })}
      </div>

      <div className="tn-section-heading tn-essentials-heading">
        <div><h2 className="tn-section-title">Essentials and tools</h2></div>
        <Link className="tn-section-link" to="/products">All categories <ArrowRight aria-hidden="true" /></Link>
      </div>
      <div className="tn-essentials-grid" aria-label="Essential product categories">
        {ESSENTIALS.map(([label, category, Icon]) => (
          <Link key={label} className="tn-essential-card" to={`/products?category=${encodeURIComponent(category)}`}>
            {createElement(Icon, { 'aria-hidden': true })}
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function DealOfTheDaySection({ products = [], loading = false, error = '' }) {
  const deals = products.filter((product) => Number(product?.discount) > 0).slice(0, 3);
  const maxDiscount = deals.reduce((max, product) => Math.max(max, Number(product.discount) || 0), 0);
  return (
    <section className="tn-home-section tn-deal-section" aria-labelledby="deal-title">
      <div className="tn-deal-intro">
        <p className="tn-section-eyebrow">Deal of the day</p>
        <h2 id="deal-title" className="tn-section-title">{maxDiscount ? `Up to ${maxDiscount}% off` : 'Current local shop offers'}<br />home essentials</h2>
        <p className="tn-deal-status">Live pricing from the Home Essential & Tools Portal production catalog.</p>
        <Link className="tn-cta tn-cta--gold" to="/products">Browse current listings <ArrowRight aria-hidden="true" /></Link>
      </div>
      <div className="tn-deal-products">
        {loading ? <DealSkeleton /> : null}
        {!loading && error ? <p className="tn-feed-message tn-feed-message--error" role="alert">{error}</p> : null}
        {!loading && !error && deals.length === 0 ? <p className="tn-feed-message">Discounted products will appear when a production listing is on offer.</p> : null}
        {!loading && !error ? deals.map((product, index) => (
          <ProductLink key={product.id || index} product={product} className="tn-deal-card">
            <span className="tn-deal-card__media"><ProductMedia product={product} /></span>
            <span className="tn-deal-card__body"><small>{product.category || 'Home essential'}</small><strong>{product.name || 'Featured home essential'}</strong><b>{productPrice(product)}</b>{Number(product.discount) > 0 ? <em>Save {product.discount}%</em> : null}</span>
          </ProductLink>
        )) : null}
      </div>
    </section>
  );
}

function DealSkeleton() {
  return Array.from({ length: 3 }).map((_, index) => <div className="tn-deal-card tn-deal-card--skeleton" key={index} aria-hidden="true"><span /><div /></div>);
}

export function BudgetRail({ items = [], error = '' }) {
  if (error) return <p className="tn-feed-message tn-feed-message--error" role="alert">{error}</p>;
  if (!items.length) return null;
  return <div className="tn-budget-rail" aria-label="Shop by budget">{items.map(({ label, filters = {} }) => <Link key={label} to={`/products?${new URLSearchParams(filters).toString()}`} className="tn-budget-pill">{label}</Link>)}</div>;
}

export function StarterKitsSection({ collections = [], loading = false, error = '' }) {
  return (
    <section className="tn-home-section tn-kit-section" aria-labelledby="kits-title">
      <div className="tn-section-heading"><div><p className="tn-section-eyebrow">Starter kits</p><h2 id="kits-title" className="tn-section-title">A fresh start, all in one.</h2></div><Link className="tn-section-link" to="/products">Browse listings <ArrowRight aria-hidden="true" /></Link></div>
      {loading ? <p className="tn-feed-message">Loading production starter collections…</p> : null}
      {!loading && error ? <p className="tn-feed-message tn-feed-message--error" role="alert">{error}</p> : null}
      {!loading && !error && collections.length ? <div className="tn-kit-grid">
        {collections.map((collection) => {
          const items = collection.items || [];
          return <article key={collection.slug} className="tn-kit-card"><span className="tn-kit-card__media"><StarterKitMedia collection={collection} /></span><span className="tn-kit-card__body"><strong>{collection.title}</strong><small>{collection.description || 'Production catalog selections'}</small><b>{collection.total != null ? productPrice({ price: collection.total }) : 'Listings coming soon'}</b><span className="tn-kit-card__items">{items.length ? items.map((product) => <ProductLink key={product.id} product={product}>{product.name}</ProductLink>) : <span className="tn-kit-card__empty">No matching live listings yet</span>}</span></span></article>;
        })}
      </div> : null}
      {!loading && !error && !collections.length ? <p className="tn-feed-message">Starter collections will appear when production listings are available.</p> : null}
    </section>
  );
}

export function BuyerHelpSection({ mode = 'all', testimonials = [], questions = [] }) {
  return (
    <>
      {(mode === 'all' || mode === 'panels') ? <section id="support" className="tn-home-section tn-help-grid-section" aria-label="Shopping help">
        <article className="tn-help-card"><CircleHelp aria-hidden="true" /><h2>A little help getting settled.</h2><p>Installation and assembly? AC installation? Wall mounting, or furniture assembly? Ask for help when you need it.</p><div className="tn-help-tags"><span>AC install</span><span>Furniture assembly</span><span>TV mounting</span></div></article>
        <article className="tn-help-card"><ShoppingBag aria-hidden="true" /><h2>Buy with confidence.</h2><ul><li>Every seller is verified before listing. <ChevronRight aria-hidden="true" /></li><li>Keep payment protected until delivery. <ChevronRight aria-hidden="true" /></li><li>Start today with everyday home needs. <ChevronRight aria-hidden="true" /></li></ul></article>
      </section> : null}
      {(mode === 'all' || mode === 'quotes') ? <section className="tn-home-section tn-testimonials-section" aria-labelledby="buyers-title">
        <div className="tn-section-heading"><h2 id="buyers-title" className="tn-section-title">What buyers say</h2><Link className="tn-section-link" to="/feedback">Send feedback <ArrowRight aria-hidden="true" /></Link></div>
        {testimonials.length ? <div className="tn-testimonials-grid">{testimonials.map((testimonial) => <Quote key={testimonial.id} testimonial={testimonial} />)}</div> : <p className="tn-feed-message">Verified buyer reviews will appear here as completed production orders are reviewed. <Link to="/products">Browse current listings <ArrowRight aria-hidden="true" /></Link></p>}
      </section> : null}
      {(mode === 'all' || mode === 'questions') ? <section className="tn-home-section tn-faq-section" aria-labelledby="questions-title">
        <div className="tn-section-heading"><h2 id="questions-title" className="tn-section-title">Common questions</h2><Link className="tn-section-link" to="/feedback">Contact support <ArrowRight aria-hidden="true" /></Link></div>
        {questions.length ? <div className="tn-faq-grid">{questions.map((question) => <details key={question.id} className="tn-faq-item tn-faq-item--disclosure"><summary>{question.question}<span aria-hidden="true">+</span></summary><p>{question.answer}</p></details>)}</div> : <div className="tn-faq-grid"><article className="tn-faq-item tn-faq-item--message"><CircleHelp aria-hidden="true" /><p>Start with the catalog, message a seller about a listing, or send our team feedback when you need more help.</p><Link to="/feedback">Contact support <ArrowRight aria-hidden="true" /></Link></article></div>}
      </section> : null}
    </>
  );
}

function Quote({ testimonial }) {
  return <blockquote className="tn-quote"><p>“{testimonial.quote}”</p><footer>{testimonial.buyerName}{testimonial.productName ? ` · ${testimonial.productName}` : ''}</footer></blockquote>;
}

export function ProtectionFlowSection() {
  const steps = [['1. You pay', 'GCash, Maya, or card', LockKeyhole], ['2. Held in escrow', 'Seller cannot access yet', ShieldCheck], ['3. Seller ships', 'Track your delivery', Truck], ['4. You confirm', 'Scan QR on arrival', PackageCheck], ['5. Seller is paid', 'Funds are released', BadgeCheck]];
  return <section id="how-it-works" className="tn-home-section tn-protection-section" aria-labelledby="protection-title"><div className="tn-protection-heading"><p className="tn-section-eyebrow">How escrow works</p><h2 id="protection-title" className="tn-section-title">Your money stays safe until your order arrives.</h2><ShieldCheck aria-hidden="true" /></div><ol className="tn-protection-steps">{steps.map(([title, body, Icon]) => <li key={title}><span>{createElement(Icon, { 'aria-hidden': true })}</span><strong>{title}</strong><small>{body}</small></li>)}</ol><p className="tn-protection-note"><Check aria-hidden="true" /> Something wrong? Open a dispute with photos before funds are released.</p></section>;
}

