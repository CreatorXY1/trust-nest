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

  useEffect(() => setSearchDraft(filters.q), [filters.q]);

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

  const activeFilterCount = [
    filters.q,
    filters.category,
    filters.minPrice,
    filters.maxPrice,
  ].filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-display font-bold">Browse Products</h1>
        <p className="text-slate-muted">
          Compare verified listings and check out safely with escrow protection.
        </p>
      </div>

      <section className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5 space-y-4">
        <form onSubmit={handleSearchSubmit} className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <Input
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Search by product name or description"
            wrapClass="w-full"
          />
          <Button type="submit" fullWidth>Search</Button>
        </form>

        <div className="grid gap-3 md:grid-cols-5">
          <Select
            value={filters.category}
            onChange={(event) => updateFilters({ category: event.target.value, page: 1 })}
            label="Category"
          >
            <option value="">All categories</option>
            {PRODUCT_CATEGORY_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>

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

          <Select
            value={filters.sort}
            onChange={(event) => updateFilters({ sort: event.target.value, page: 1 })}
            label="Sort By"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </Select>

          <div className="flex items-end">
            <Button
              type="button"
              variant="ghost"
              fullWidth
              disabled={activeFilterCount === 0}
              onClick={clearFilters}
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-between gap-4">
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
    </div>
  );
}
