import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../components/buyer/ProductCard';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { productsAPI } from '../services/api';

const HIGHLIGHTS = [
  {
    title: 'Verified Local Stores',
    body: 'Browse home essentials and tools from registered local sellers with accountable store profiles.',
  },
  {
    title: 'Escrow Protection',
    body: 'Payments stay held until delivery and buyer confirmation protect both sides of the transaction.',
  },
  {
    title: 'Evidence Support',
    body: 'Upload proof when a product issue needs dispute review and admin resolution.',
  },
];

function FeedSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="glass overflow-hidden rounded-xl border border-navy-400/20 animate-pulse">
          <div className="aspect-[4/3] bg-navy-700" />
          <div className="space-y-2 p-3">
            <div className="h-4 w-3/4 rounded bg-navy-600" />
            <div className="h-4 w-1/2 rounded bg-navy-600" />
            <div className="h-10 rounded-lg bg-navy-700/80" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;

    async function loadProducts() {
      try {
        setLoading(true);
        setError('');
        const data = await productsAPI.list({ limit: 8, sort: 'popular' });
        if (!ignore) {
          setProducts((data?.products ?? data ?? []).slice(0, 8));
        }
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load products.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadProducts();
    return () => { ignore = true; };
  }, []);

  return (
    <div className="space-y-12 pb-8">
      <section className="relative overflow-hidden rounded-3xl border border-navy-400/30 bg-[radial-gradient(circle_at_top_left,rgba(251,191,36,0.14),transparent_32%),linear-gradient(135deg,rgba(8,20,38,0.96),rgba(8,20,38,0.78)_52%,rgba(16,37,64,0.92))] p-6 shadow-card md:p-10">
        <div className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold-300">
            Secure Home Essentials
          </p>
          <h1 className="mb-4 text-3xl font-display font-bold leading-tight md:text-5xl">
            Shop home essentials from trusted local stores.
          </h1>
          <p className="max-w-2xl text-base text-slate-muted md:text-lg">
            TrustNest helps buyers compare appliances, furniture, and tools while keeping payments protected through escrow, delivery tracking, and evidence-based dispute support.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/products">
              <Button size="lg">Browse Products</Button>
            </Link>
            <Link to={isAuthenticated ? '/orders' : '/login'}>
              <Button variant="secondary" size="lg">
                {isAuthenticated ? 'My Orders' : 'Sign In'}
              </Button>
            </Link>
          </div>

          <div className="mt-6 max-w-2xl rounded-2xl border border-navy-400/25 bg-navy-900/35 px-4 py-3 text-sm text-slate-muted">
            Payments are held until the buyer confirms the product was received, with dispute tools available when evidence is needed.
          </div>
        </div>

        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 -bottom-24 h-60 w-60 rounded-full bg-cyan-500/15 blur-3xl" />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => (
          <article key={item.title} className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="mb-2 text-lg font-display font-semibold">{item.title}</h2>
            <p className="text-sm text-slate-muted">{item.body}</p>
          </article>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-display font-semibold">Featured Products</h2>
            <p className="text-sm text-slate-muted">Featured verified products available through escrow checkout.</p>
          </div>
          <Link to="/products" className="text-sm text-gold-300 hover:text-gold-200 transition-colors">
            View all products
          </Link>
        </div>

        {loading && <FeedSkeleton />}

        {!loading && error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {!loading && !error && products.length === 0 && (
          <div className="glass rounded-xl p-8 text-center text-slate-muted">
            No products are live yet.
          </div>
        )}

        {!loading && !error && products.length > 0 && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
