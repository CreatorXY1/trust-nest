import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  BadgeCheck,
  Check,
  ChefHat,
  ChevronDown,
  ChevronUp,
  CircleEllipsis,
  ListFilter,
  Mail,
  Search,
  Shapes,
  Shirt,
  ShieldCheck,
  Sofa,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  X,
} from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import ProductCard from '../../components/buyer/ProductCard';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import { CardLoader } from '../../components/ui/Spinner';
import { PRODUCT_CATEGORY_GROUPS, normalizeProductCategory } from '../../constants/productCategories';
import { productsAPI } from '../../services/api';
import RailControls from '../../components/home/RailControls';
import { useHorizontalRail } from '../../components/home/useHorizontalRail';

const PAGE_SIZE = 12;
const SHOWCASE_IMAGE = '/images/products/new-collection-melamine-tableware.png';
const SORT_OPTIONS = [
  { value: 'popular', label: 'Most popular' },
  { value: 'newest', label: 'Newest arrivals' },
  { value: 'rating', label: 'Top rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
];

const SHOPPING_GUIDE = [
  {
    step: '01',
    title: 'Start with a need',
    text: 'Use the filters to narrow the catalog by category, search terms, or budget.',
  },
  {
    step: '02',
    title: 'Compare with context',
    text: 'Check the seller identity, verification badge, rating, stock, and delivery details.',
  },
  {
    step: '03',
    title: 'Buy with protection',
    text: 'Home Essential & Tools Portal escrow keeps payment protected until your order arrives and is confirmed.',
  },
];

const CATEGORY_ICONS = {
  Furniture: Sofa,
  'Kitchen & Dining': ChefHat,
  'Shoe & Apparel': Shirt,
  'Consumer Electronics': Smartphone,
  'Home Storage': Archive,
  Other: Shapes,
};

function getProductImage(product) {
  return (Array.isArray(product?.images) ? product.images.find(Boolean) : null) || product?.image;
}

function CategoryIcon({ category, ...props }) {
  const Icon = CATEGORY_ICONS[category] ?? CircleEllipsis;
  return <Icon {...props} aria-hidden="true" />;
}

function readFilters(params) {
  const rawCategory = params.get('category') ?? '';
  return {
    q: params.get('q') ?? '',
    category: rawCategory ? normalizeProductCategory(rawCategory) : '',
    minPrice: params.get('minPrice') ?? '',
    maxPrice: params.get('maxPrice') ?? '',
    sort: params.get('sort') ?? 'popular',
    page: Math.max(parseInt(params.get('page') ?? '1', 10), 1),
  };
}

function toSubcategoryLabel(value) {
  const chunks = String(value).split('>');
  return chunks.length < 2 ? value : chunks.slice(1).join('>').trim();
}

export default function ProductListPage() {
  const { currencySymbol, convertToUsd } = useCurrency();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const apiFilters = useMemo(() => {
    const minPriceValue = Number(filters.minPrice);
    const maxPriceValue = Number(filters.maxPrice);
    return {
      ...filters,
      minPrice: filters.minPrice !== '' && Number.isFinite(minPriceValue) && minPriceValue >= 0 ? convertToUsd(minPriceValue) : '',
      maxPrice: filters.maxPrice !== '' && Number.isFinite(maxPriceValue) && maxPriceValue >= 0 ? convertToUsd(maxPriceValue) : '',
    };
  }, [convertToUsd, filters]);
  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recommendations, setRecommendations] = useState([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(true);
  const [recommendationsError, setRecommendationsError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(() => Object.fromEntries(PRODUCT_CATEGORY_GROUPS.map((group) => [group.label, false])));
  const filterTriggerRef = useRef(null);
  const filterDialogRef = useRef(null);
  const wasMobileFiltersOpen = useRef(false);

  useEffect(() => setSearchDraft(filters.q), [filters.q]);
  useEffect(() => {
    if (!mobileFiltersOpen) {
      if (wasMobileFiltersOpen.current) filterTriggerRef.current?.focus();
      wasMobileFiltersOpen.current = false;
      return undefined;
    }
    wasMobileFiltersOpen.current = true;
    filterDialogRef.current?.focus();
    function handleKeyDown(event) { if (event.key === 'Escape') setMobileFiltersOpen(false); }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileFiltersOpen]);
  useEffect(() => {
    const group = PRODUCT_CATEGORY_GROUPS.find((entry) => entry.options.includes(filters.category));
    if (group) setExpandedGroups((prev) => ({ ...prev, [group.label]: true }));
  }, [filters.category]);
  useEffect(() => {
    let ignore = false;
    async function loadProducts() {
      try {
        setLoading(true); setError('');
        const data = await productsAPI.list({ ...apiFilters, limit: PAGE_SIZE });
        if (ignore) return;
        setProducts(data.products ?? []); setTotal(data.total ?? 0);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load products.');
      } finally { if (!ignore) setLoading(false); }
    }
    loadProducts();
    return () => { ignore = true; };
  }, [apiFilters]);

  useEffect(() => {
    let ignore = false;
    async function loadRecommendations() {
      try {
        setRecommendationsLoading(true);
        setRecommendationsError('');
        const data = await productsAPI.list({ sort: 'popular', limit: 20 });
        if (!ignore) setRecommendations(data.products ?? []);
      } catch (err) {
        if (!ignore) setRecommendationsError(err.message ?? 'Failed to load recommendations.');
      } finally {
        if (!ignore) setRecommendationsLoading(false);
      }
    }
    loadRecommendations();
    return () => { ignore = true; };
  }, []);

  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const activeFilterCount = [filters.q, filters.category, filters.minPrice, filters.maxPrice].filter(Boolean).length;
  const visibleProductIds = useMemo(() => new Set(products.map((product) => product.id)), [products]);
  const recommendedProducts = useMemo(
    () => recommendations.filter((product) => !visibleProductIds.has(product.id)).slice(0, 8),
    [recommendations, visibleProductIds],
  );
  const recommendationRail = useHorizontalRail(!recommendationsLoading && !recommendationsError && recommendedProducts.length > 0);
  const showcaseProduct = products.find((product) => getProductImage(product)) ?? products[0];
  const showcaseImage = SHOWCASE_IMAGE;
  const showcaseSeller = showcaseProduct?.businessName || 'Home Essential & Tools Portal marketplace';
  const showcaseCategory = showcaseProduct?.category ? normalizeProductCategory(showcaseProduct.category) : 'Home essentials';

  function updateFilters(next) {
    const merged = { ...filters, ...next };
    const params = new URLSearchParams();
    if (merged.q) params.set('q', merged.q);
    if (merged.category) params.set('category', merged.category);
    if (merged.minPrice) params.set('minPrice', merged.minPrice);
    if (merged.maxPrice) params.set('maxPrice', merged.maxPrice);
    if (merged.sort && merged.sort !== 'popular') params.set('sort', merged.sort);
    if (merged.page > 1) params.set('page', String(merged.page));
    setSearchParams(params);
  }
  function clearFilters() { setSearchDraft(''); setSearchParams(new URLSearchParams()); }
  function selectCategory(category) { updateFilters({ category, page: 1 }); setMobileFiltersOpen(false); }
  function toggleGroup(label) { setExpandedGroups((prev) => ({ ...prev, [label]: !prev[label] })); }

  const filterPanel = (
    <div className="products-filter-panel">
      <div className="products-filter-panel__heading"><div><p className="tn-section-eyebrow">Refine your search</p><h2>Categories</h2></div><button type="button" onClick={clearFilters} disabled={!activeFilterCount} className="products-filter-panel__clear">Clear all</button></div>
      <button type="button" onClick={() => selectCategory('')} className={`products-category-option${!filters.category ? ' is-selected' : ''}`}><span className="products-category-option__label"><ListFilter size={15} aria-hidden="true" />All products</span>{!filters.category ? <Check size={15} aria-hidden="true" /> : null}</button>
      <div className="products-filter-panel__groups">
        {PRODUCT_CATEGORY_GROUPS.map((group) => {
          const open = expandedGroups[group.label];
          const category = group.options[0];
          return <div key={group.label} className="products-filter-group"><button type="button" onClick={() => toggleGroup(group.label)} aria-expanded={open} className="products-filter-group__toggle"><span className="products-filter-group__label"><CategoryIcon category={group.label} size={15} />{group.label}</span>{open ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}</button>{open && <div className="products-filter-group__options"><button type="button" onClick={() => selectCategory(category)} className={`products-category-option${filters.category === category ? ' is-selected' : ''}`}><span className="products-category-option__label"><CategoryIcon category={category} size={15} />{toSubcategoryLabel(category)}</span>{filters.category === category ? <Check size={15} aria-hidden="true" /> : null}</button></div>}</div>;
        })}
      </div>
      <div className="products-filter-panel__price"><p className="products-filter-panel__label">Price range</p><Input type="number" min="0" label="Minimum" value={filters.minPrice} onChange={(event) => updateFilters({ minPrice: event.target.value, page: 1 })} prefix={currencySymbol} /><Input type="number" min="0" label="Maximum" value={filters.maxPrice} onChange={(event) => updateFilters({ maxPrice: event.target.value, page: 1 })} prefix={currencySymbol} /></div>
    </div>
  );

  return (
    <div className="products-page">
      <header className="products-page__showcase">
        <div className={`products-page__showcase-panel${showcaseImage ? '' : ' products-page__showcase--empty'}`}>
          {showcaseImage ? <img className="products-page__showcase-media" src={showcaseImage} alt="" aria-hidden="true" /> : null}
          <div className="products-page__showcase-scrim" aria-hidden="true" />
          <div className="products-page__showcase-content">
          <div className="products-page__hero-copy">
            <p className="tn-section-eyebrow">Curated local essentials</p>
            <h1>Find what fits your home.</h1>
            <p>Browse products from verified local sellers, compare with confidence, and pay securely through Home Essential & Tools Portal escrow.</p>
          </div>
          <div className="products-page__showcase-meta" aria-label="Featured listing details">
            <span><Store size={15} aria-hidden="true" />{showcaseSeller}</span>
            <span>{showcaseProduct?.sellerVerified ? <BadgeCheck size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}{showcaseProduct?.sellerVerified ? 'Verified seller' : 'Buyer protected'}</span>
            <span><Tag size={15} aria-hidden="true" />{showcaseCategory}</span>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); updateFilters({ q: searchDraft.trim(), page: 1 }); }} className="products-page__search">
            <div className="products-page__search-input"><Search size={17} aria-hidden="true" /><Input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Search products, categories, or sellers" aria-label="Search products" wrapClass="w-full" /></div>
            <Button type="submit">Search <ArrowRight size={16} aria-hidden="true" /></Button>
          </form>
          <div className="products-page__hero-note"><ShieldCheck size={15} aria-hidden="true" /> Verified sellers · Escrow protection · Buyer support</div>
          </div>
        </div>
      </header>
      <section className="products-discovery-strip" aria-labelledby="product-discovery-title">
        <div className="products-discovery-strip__intro">
          <p className="tn-section-eyebrow">Shop with context</p>
          <h2 id="product-discovery-title">A clearer way to find what fits.</h2>
          <p>Every listing brings the seller, product, and protection details together so you can make a confident choice.</p>
          <button type="button" className="products-discovery-strip__action" onClick={() => setMobileFiltersOpen(true)}>
            Open filters <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
        <div className="products-discovery-strip__steps">
          {SHOPPING_GUIDE.map((item) => (
            <article key={item.step} className="products-discovery-step">
              <span className="products-discovery-step__number">{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>
      <div className="products-page__mobile-controls"><button ref={filterTriggerRef} type="button" onClick={() => setMobileFiltersOpen(true)} className="products-page__filter-trigger" aria-haspopup="dialog" aria-expanded={mobileFiltersOpen}><span><ListFilter size={16} aria-hidden="true" />Filters {activeFilterCount ? `(${activeFilterCount})` : ''}</span><ChevronDown size={16} aria-hidden="true" /></button><Select value={filters.sort} onChange={(event) => updateFilters({ sort: event.target.value, page: 1 })} label="Sort by">{SORT_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</Select></div>
      {mobileFiltersOpen && <div className="products-filter-sheet" role="dialog" aria-modal="true" aria-labelledby="mobile-filter-title"><button type="button" className="products-filter-sheet__backdrop" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)} /><div ref={filterDialogRef} tabIndex="-1" className="products-filter-sheet__panel"><div className="products-filter-sheet__header"><div><p className="tn-section-eyebrow">Refine your search</p><h2 id="mobile-filter-title">Filters</h2></div><button type="button" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters"><X size={18} aria-hidden="true" /></button></div>{filterPanel}<Button type="button" fullWidth onClick={() => setMobileFiltersOpen(false)}>Show {total} results</Button></div></div>}
      <div className="products-page__layout">
        <aside className="products-page__desktop-filters" aria-label="Product filters">{filterPanel}</aside>
        <main className="products-page__results">
          <div className="products-results-toolbar"><div><p className="products-results-toolbar__count">{loading ? 'Loading products…' : `${total} result${total === 1 ? '' : 's'}`}</p><p className="products-results-toolbar__hint">Every listing includes Home Essential & Tools Portal buyer protection.</p></div><div className="products-results-toolbar__sort"><Select value={filters.sort} onChange={(event) => updateFilters({ sort: event.target.value, page: 1 })} label="Sort by">{SORT_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</Select></div></div>
          {activeFilterCount > 0 && <div className="products-active-filters" aria-label="Active filters"><span>Active filters</span>{filters.q && <button type="button" onClick={() => updateFilters({ q: '', page: 1 })}>Search: {filters.q} <X size={12} aria-hidden="true" /></button>}{filters.category && <button type="button" onClick={() => selectCategory('')}>Category: {filters.category} <X size={12} aria-hidden="true" /></button>}{(filters.minPrice || filters.maxPrice) && <button type="button" onClick={() => updateFilters({ minPrice: '', maxPrice: '', page: 1 })}>Price range <X size={12} aria-hidden="true" /></button>}</div>}
          {loading && <CardLoader count={8} />}
          {!loading && error && <div className="tn-feed-message tn-feed-message--error" role="alert"><span>{error}</span><button type="button" onClick={() => window.location.reload()}>Try again</button></div>}
          {!loading && !error && products.length === 0 && <div className="tn-feed-message tn-feed-message--empty"><strong>No products match these filters.</strong><span>Try a broader search or explore another category.</span><Button onClick={clearFilters}>Show all products</Button></div>}
          {!loading && !error && products.length > 0 && <><div className="products-page__grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>{totalPages > 1 && <nav className="products-pagination" aria-label="Product pages"><Button type="button" variant="secondary" size="sm" disabled={filters.page <= 1} onClick={() => updateFilters({ page: filters.page - 1 })}>Previous</Button><span>Page {filters.page} of {totalPages}</span><Button type="button" variant="secondary" size="sm" disabled={filters.page >= totalPages} onClick={() => updateFilters({ page: filters.page + 1 })}>Next</Button></nav>}</>}
        </main>
      </div>
      <section className="products-recommendations" aria-labelledby="recommendations-title">
        <div className="products-recommendations__heading"><div><p className="tn-section-eyebrow">Picked for your next find</p><h2 id="recommendations-title">Explore our recommendations</h2></div><RailControls railId="product-recommendations-rail" label="recommendations" canScrollPrevious={recommendationRail.canScrollPrevious} canScrollNext={recommendationRail.canScrollNext} onPrevious={recommendationRail.scrollPrevious} onNext={recommendationRail.scrollNext} /></div>
        {recommendationsLoading ? <CardLoader count={4} /> : null}
        {!recommendationsLoading && recommendationsError ? <div className="tn-feed-message tn-feed-message--error" role="alert"><span>{recommendationsError}</span><Link to="/products">Browse the catalog</Link></div> : null}
        {!recommendationsLoading && !recommendationsError && recommendedProducts.length === 0 ? <div className="tn-feed-message"><span>More recommendations will appear as the catalog grows.</span><Link to="/products?sort=newest">Explore new arrivals</Link></div> : null}
        {!recommendationsLoading && !recommendationsError && recommendedProducts.length > 0 ? <div id="product-recommendations-rail" ref={recommendationRail.railRef} className="products-recommendations__rail" tabIndex="0" role="region" aria-label="Recommended products">{recommendedProducts.map((product) => <ProductCard key={product.id} product={product} />)}</div> : null}
      </section>
      <section className="products-page__cta" aria-labelledby="products-cta-title">
        <div><p className="tn-section-eyebrow"><Sparkles size={15} aria-hidden="true" /> New finds, with context</p><h2 id="products-cta-title">Ready to get our new stuff?</h2><p>Explore fresh listings from accountable local sellers, with clear details and protected checkout at every step.</p></div>
        <a className="products-page__cta-link" href="mailto:support@trustnest.com?subject=Home%20Essential%20%26%20Tools%20Portal%20new%20finds"><Mail size={17} aria-hidden="true" />Email Home Essential & Tools Portal</a>
      </section>
    </div>
  );
}
