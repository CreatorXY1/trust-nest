import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ProductCard from '../components/buyer/ProductCard';
import EscrowBadge, { TrustRow } from '../components/buyer/EscrowBardge';
import Button from '../components/ui/Button';
import { CardLoader } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { productsAPI } from '../services/api';

const CATEGORIES = [
  { label: 'Smartphones', query: 'Electronics > Smartphones', icon: 'EL' },
  { label: 'Fashion', query: 'Fashion > Women Clothing', icon: 'FS' },
  { label: 'Home Decor', query: 'Home & Living > Home Decor', icon: 'HM' },
  { label: 'Collectibles', query: 'Hobbies & Collectibles > Collectibles', icon: 'CL' },
];

const HIGHLIGHTS = [
  {
    title: 'Escrow-First Checkout',
    body: 'Your payment is held until you verify the item is exactly as described.',
  },
  {
    title: 'Verified Sellers',
    body: 'Seller identity and history are checked so you can buy with confidence.',
  },
  {
    title: 'Evidence-Based Disputes',
    body: 'Upload proof and let admins mediate with transparent decision logs.',
  },
];

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [featured, setFeatured] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let ignore = false;

    async function loadFeatured() {
      try {
        setLoading(true);
        const data = await productsAPI.list({ sort: 'popular', limit: 8 });
        if (!ignore) setFeatured(data.products ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load featured products.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadFeatured();
    return () => { ignore = true; };
  }, []);

  function handleSearchSubmit(e) {
    e.preventDefault();
    const q = (search || '').trim();
    if (!q) return navigate('/products');
    navigate(`/products?q=${encodeURIComponent(q)}`);
  }

  return (
    <div className="space-y-12 pb-8">
      <section className="relative overflow-hidden rounded-3xl border border-navy-400/30 bg-gradient-to-br from-navy-800/70 via-navy-700/40 to-navy-900/80 p-6 md:p-10 shadow-card">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold-300 bg-gold-400/10 border border-gold-400/30 rounded-full px-3 py-1 mb-4">
            Buyer Portal
          </p>
          <h1 className="text-3xl md:text-5xl font-display font-bold leading-tight mb-4">
            Find trusted sellers, great deals, and secure payments — all in one place.
          </h1>
          <p className="text-slate-muted text-base md:text-lg mb-6 max-w-2xl">
            Browse verified listings, pay into escrow for protection, and inspect on delivery before releasing funds. Shop with confidence and get support when you need it.
          </p>

          <form className="flex gap-3 items-center" onSubmit={handleSearchSubmit}>
            <input
              aria-label="Search products"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products, brands, or categories"
              className="w-full rounded-lg bg-navy-900/50 border border-navy-500 p-3 text-sm placeholder:text-slate-muted"
            />
            <Button size="lg" type="submit">Search</Button>
          </form>

          <div className="flex flex-wrap gap-3 mt-4">
            <Link to="/products">
              <Button size="lg">Shop Now</Button>
            </Link>
            <Link to="/help">
              <Button variant="outline" size="lg">Learn About Escrow</Button>
            </Link>
            <Link to="/orders" className="">
              <Button variant="secondary" size="lg">Track Orders</Button>
            </Link>
          </div>

          <TrustRow className="mt-6" />
        </div>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 -bottom-24 h-60 w-60 rounded-full bg-indigo-500/20 blur-3xl" />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => (
          <article key={item.title} className="glass rounded-2xl p-5 border border-navy-400/30">
            <h2 className="text-lg font-display font-semibold mb-2">{item.title}</h2>
            <p className="text-sm text-slate-muted">{item.body}</p>
          </article>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl font-display font-semibold">Shop By Category</h2>
          <Link to="/products" className="text-sm text-gold-300 hover:text-gold-200 transition-colors">
            View all
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {CATEGORIES.map((cat) => (
            <Link
              key={cat.query}
              to={`/products?category=${encodeURIComponent(cat.query)}`}
              className="glass rounded-xl p-4 border border-navy-400/20 hover:border-gold-400/40 hover:-translate-y-0.5 transition-all"
            >
              <p className="text-sm font-semibold tracking-wide text-gold-300 mb-2">{cat.icon}</p>
              <p className="text-sm font-medium">{cat.label}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl font-display font-semibold">Featured Products</h2>
          <EscrowBadge />
        </div>

        {loading && <CardLoader count={8} />}

        {!loading && error && (
          <div className="glass rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {!loading && !error && featured.length === 0 && (
          <div className="glass rounded-xl p-8 text-center text-slate-muted">
            No products available yet.
          </div>
        )}

        {!loading && !error && featured.length > 0 && (
          <div className="product-grid">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
