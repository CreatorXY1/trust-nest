import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCurrency } from '../../context/CurrencyContext';
import ProductCard from '../../components/buyer/ProductCard';
import Button from '../../components/ui/Button';
import Input, { Select } from '../../components/ui/Input';
import { CardLoader } from '../../components/ui/Spinner';
import { PRODUCT_CATEGORY_GROUPS } from '../../constants/productCategories';
import { productsAPI } from '../../services/api';

const PAGE_SIZE = 12;

const SORT_OPTIONS = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top Rated' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

function readFilters(params) {
  return {
    q: params.get('q') ?? '',
    category: params.get('category') ?? '',
    minPrice: params.get('minPrice') ?? '',
    maxPrice: params.get('maxPrice') ?? '',
    sort: params.get('sort') ?? 'popular',
    page: Math.max(parseInt(params.get('page') ?? '1', 10), 1),
  };
}

function findCategoryGroup(category) {
  if (!category) return '';
  const group = PRODUCT_CATEGORY_GROUPS.find((entry) => entry.options.includes(category));
  return group?.label ?? '';
}

function toSubcategoryLabel(value) {
  const chunks = String(value).split('>');
  if (chunks.length < 2) return value;
  return chunks.slice(1).join('>').trim();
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
      minPrice:
        filters.minPrice !== '' && Number.isFinite(minPriceValue) && minPriceValue >= 0
          ? convertToUsd(minPriceValue)
          : '',
      maxPrice:
        filters.maxPrice !== '' && Number.isFinite(maxPriceValue) && maxPriceValue >= 0
          ? convertToUsd(maxPriceValue)
          : '',
    };
  }, [convertToUsd, filters]);

  const [searchDraft, setSearchDraft] = useState(filters.q);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(() =>
    Object.fromEntries(PRODUCT_CATEGORY_GROUPS.map((group) => [group.label, false]))
  );

  useEffect(() => setSearchDraft(filters.q), [filters.q]);

  useEffect(() => {
    const groupLabel = findCategoryGroup(filters.category);
    if (!groupLabel) return;
    setExpandedGroups((prev) => ({ ...prev, [groupLabel]: true }));
  }, [filters.category]);

  useEffect(() => {
    let ignore = false;

    async function loadProducts() {
      try {
        setLoading(true);
        setError('');
        const data = await productsAPI.list({
          ...apiFilters,
          limit: PAGE_SIZE,
        });
        if (ignore) return;
        setProducts(data.products ?? []);
        setTotal(data.total ?? 0);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load products.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadProducts();
    return () => { ignore = true; };
  }, [apiFilters]);

  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const categoryKnown = PRODUCT_CATEGORY_GROUPS.some((group) => group.options.includes(filters.category));
  const activeFilterCount = [
    filters.q,
    filters.category,
    filters.minPrice,
    filters.maxPrice,
  ].filter(Boolean).length;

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

  function handleSearchSubmit(event) {
    event.preventDefault();
    updateFilters({ q: searchDraft.trim(), page: 1 });
  }

  function clearFilters() {
    setSearchDraft('');
    setSearchParams(new URLSearchParams());
  }

  function toggleGroup(label) {
    setExpandedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  }

  function selectCategory(category) {
    updateFilters({ category, page: 1 });
    setMobileFiltersOpen(false);
  }

  return (
    <div className="space-y-6 w-full min-w-0">
      <div className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5 flex flex-col gap-2 w-full min-w-0">
        <h1 className="text-3xl font-display font-bold">Browse Products</h1>
        <p className="text-slate-muted">
          Compare verified listings and check out safely with escrow protection.
        </p>
      </div>

      <div className="lg:hidden">
        <Button
          type="button"
          variant="secondary"
          fullWidth
          onClick={() => setMobileFiltersOpen((prev) => !prev)}
        >
          {mobileFiltersOpen ? 'Hide Categories & Filters' : 'Show Categories & Filters'}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[280px_1fr] w-full min-w-0">
        <aside className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block min-w-0`}>
          <div className="glass rounded-2xl border border-navy-400/30 p-4 lg:sticky lg:top-20 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-text">All Categories</h2>
              <button
                type="button"
                onClick={() => selectCategory('')}
                className={`text-xs transition-colors ${
                  !filters.category ? 'text-gold-300' : 'text-slate-dim hover:text-slate-text'
                }`}
              >
                Clear
              </button>
            </div>

            <button
              type="button"
              onClick={() => selectCategory('')}
              className={`w-full text-left rounded-lg px-3 py-2 text-sm border transition-colors ${
                !filters.category
                  ? 'bg-gold-400/10 border-gold-400/40 text-gold-300'
                  : 'bg-navy-700/50 border-navy-400/30 text-slate-muted hover:text-slate-text'
              }`}
            >
              All Categories
            </button>

            {filters.category && !categoryKnown && (
              <button
                type="button"
                onClick={() => selectCategory(filters.category)}
                className="w-full text-left rounded-lg px-3 py-2 text-sm border bg-gold-400/10 border-gold-400/40 text-gold-300"
              >
                {filters.category}
              </button>
            )}

            <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-1">
              {PRODUCT_CATEGORY_GROUPS.map((group) => {
                const open = expandedGroups[group.label];
                return (
                  <div key={group.label} className="rounded-lg border border-navy-400/20 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.label)}
                      className="w-full px-3 py-2 flex items-center justify-between text-sm bg-navy-800/50 hover:bg-navy-700/60 transition-colors"
                    >
                      <span className="font-medium text-slate-text">{group.label}</span>
                      <span className="text-slate-dim">{open ? '−' : '+'}</span>
                    </button>
                    {open && (
                      <div className="px-2 py-2 space-y-1 bg-navy-900/40">
                        {group.options.map((category) => {
                          const selected = filters.category === category;
                          return (
                            <button
                              key={category}
                              type="button"
                              onClick={() => selectCategory(category)}
                              className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                                selected
                                  ? 'bg-gold-400/15 text-gold-300'
                                  : 'text-slate-muted hover:bg-navy-700/60 hover:text-slate-text'
                              }`}
                            >
                              {toSubcategoryLabel(category)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-1 border-t border-navy-400/20 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-dim">Search Filter</p>
              <Input
                type="number"
                min="0"
                label="Min Price"
                value={filters.minPrice}
                onChange={(event) => updateFilters({ minPrice: event.target.value, page: 1 })}
                prefix={currencySymbol}
              />
              <Input
                type="number"
                min="0"
                label="Max Price"
                value={filters.maxPrice}
                onChange={(event) => updateFilters({ maxPrice: event.target.value, page: 1 })}
                prefix={currencySymbol}
              />
              <Button
                type="button"
                variant="ghost"
                fullWidth
                disabled={activeFilterCount === 0}
                onClick={clearFilters}
              >
                Reset All Filters
              </Button>
            </div>
          </div>
        </aside>

        <main className="space-y-4 w-full min-w-0">
          <section className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5 space-y-3 w-full min-w-0">
            <form onSubmit={handleSearchSubmit} className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Input
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Search by product name or description"
                wrapClass="w-full"
              />
              <Button type="submit">Search</Button>
            </form>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Select
                value={filters.sort}
                onChange={(event) => updateFilters({ sort: event.target.value, page: 1 })}
                label="Sort by"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </Select>

              {filters.category && (
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => selectCategory('')}
                    className="text-xs text-gold-300 hover:text-gold-200 transition-colors"
                  >
                    Category: {toSubcategoryLabel(filters.category)} (Clear)
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 w-full min-w-0">
            <p className="text-sm text-slate-muted">
              {loading ? 'Loading products...' : `${total} result${total === 1 ? '' : 's'} found`}
            </p>
            <p className="text-xs text-slate-dim">Escrow protection applies to all listings.</p>
          </section>

          {loading && <CardLoader count={8} />}

          {!loading && error && (
            <div className="glass rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
              {error}
            </div>
          )}

          {!loading && !error && products.length === 0 && (
            <div className="glass rounded-xl p-10 text-center">
              <h2 className="text-xl font-display font-semibold mb-2">No products match your filters</h2>
              <p className="text-slate-muted mb-5">Try broadening your search or resetting filters.</p>
              <Button onClick={clearFilters}>Show All Products</Button>
            </div>
          )}

          {!loading && !error && products.length > 0 && (
            <>
              <div className="product-grid">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={filters.page <= 1}
                    onClick={() => updateFilters({ page: filters.page - 1 })}
                  >
                    Previous
                  </Button>

                  <span className="text-sm text-slate-muted px-3 py-1.5 bg-navy-600/60 rounded-lg">
                    Page {filters.page} of {totalPages}
                  </span>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={filters.page >= totalPages}
                    onClick={() => updateFilters({ page: filters.page + 1 })}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
