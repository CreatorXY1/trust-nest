import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerAPI } from '../../services/api';

/* ──────────────────────────────────────────────────────────────
   All state, effects, memoized calculations, and API calls below
   are identical to the original file. Only JSX/className changed.
   ────────────────────────────────────────────────────────────── */

const cardCls = 'bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm';
const cardHeadCls = 'px-5 py-4 bg-slate-50 border-b border-slate-100';
const inputCls = 'w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition-colors focus:border-primary-400 focus:ring-2 focus:ring-primary-100';

function StatCard({ label, value, accentCls }) {
  return (
    <div className={`${cardCls} px-5 py-4`}>
      <p className="text-sm font-bold text-slate-500 mb-1.5">{label}</p>
      <p className={`text-3xl font-black ${accentCls || 'text-slate-800'}`}>{value}</p>
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div className="p-5 rounded-xl border border-dashed border-slate-200 bg-slate-50">
      <p className="text-sm font-extrabold text-slate-800 mb-1.5">{title}</p>
      <p className="text-sm text-slate-500 m-0">{description}</p>
    </div>
  );
}

function StockBadge({ stock, isArchived }) {
  const cls = 'inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border';
  if (isArchived) return <span className={`${cls} text-slate-500 bg-slate-100 border-slate-200`}>Archived</span>;
  const n = Number(stock) || 0;
  if (n <= 2) return <span className={`${cls} text-red-600 bg-red-50 border-red-200`}>{n} left</span>;
  if (n <= 5) return <span className={`${cls} text-amber-600 bg-amber-50 border-amber-200`}>{n} left</span>;
  return <span className={`${cls} text-emerald-600 bg-emerald-50 border-emerald-200`}>{n} in stock</span>;
}

function NavBtn({ to, children, primary }) {
  return (
    <Link to={to} className="no-underline">
      <button
        type="button"
        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition-colors ${primary ? 'bg-primary-600 text-white hover:bg-primary-700' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'}`}
      >
        {children}
      </button>
    </Link>
  );
}

export default function SellerInventoryPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let ignore = false;
    (async () => {
      try { setLoading(true); setError(''); const d = await sellerAPI.listProducts(); if (!ignore) setProducts(d.products ?? []); }
      catch (e) { if (!ignore) setError(e.message ?? 'Failed to load inventory.'); }
      finally { if (!ignore) setLoading(false); }
    })();
    return () => { ignore = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? products.filter((p) => [p.name, p.category].filter(Boolean).some((v) => v.toLowerCase().includes(q))) : products;
  }, [products, search]);

  const lowStock = useMemo(() =>
    filtered.filter((p) => Boolean(p.isActive) && !p.isArchived && Number(p.stock) <= 5)
      .sort((a, b) => Number(a.stock) - Number(b.stock)).slice(0, 10),
    [filtered]
  );

  const counts = useMemo(() => ({
    total: filtered.length,
    active: filtered.filter((p) => Boolean(p.isActive) && !p.isArchived).length,
    low: filtered.filter((p) => Boolean(p.isActive) && !p.isArchived && Number(p.stock) <= 5).length,
  }), [filtered]);

  if (loading) {
    return (
      <div className="flex items-center justify-center" style={{ minHeight: '45vh' }}>
        <i className="ti ti-loader-2 text-3xl text-primary-500 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl p-4 bg-red-50 border border-red-200">
        <p className="text-red-600 text-sm m-0">{error}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Inventory</h1>
          <p className="text-sm text-slate-500 mt-1">Track stock levels and act on low-stock alerts before they impact sales.</p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Search</span>
          <input className={inputCls} style={{ width: 260 }} placeholder="Search by product or category…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      {/* Stats */}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <StatCard label="Total Products" value={counts.total} />
        <StatCard label="Active Products" value={counts.active} accentCls="text-primary-600" />
        <StatCard label="Low Stock Alerts" value={counts.low} accentCls={counts.low > 0 ? 'text-amber-600' : 'text-emerald-600'} />
      </div>

      {/* Main cards */}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {/* Stock Levels */}
        <div className={`${cardCls} flex flex-col`} style={{ minHeight: 420 }}>
          <div className={cardHeadCls}>
            <h2 className="text-base font-extrabold text-slate-800 mb-0.5">Stock Levels</h2>
            <p className="text-xs text-slate-500 m-0">Live product stock across your active listings.</p>
          </div>
          <div className="p-5 flex-1 overflow-auto">
            {filtered.length === 0 ? (
              <EmptyState title="No products found." description="Create your first product to start tracking inventory levels." />
            ) : (
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    {['Product', 'Category', 'Stock', 'Status'].map((h, i) => (
                      <th key={h} className={`text-[11px] font-bold text-slate-400 uppercase tracking-wide py-2 border-b border-slate-100 ${i >= 2 ? 'text-right' : 'text-left'}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 20).map((p) => {
                    const stock = Number(p.stock) || 0;
                    const isLow = Boolean(p.isActive) && !p.isArchived && stock <= 5;
                    return (
                      <tr key={p.id}>
                        <td className="py-2.5 border-b border-slate-100 text-sm font-bold text-slate-800">{p.name}</td>
                        <td className="py-2.5 border-b border-slate-100 text-sm text-slate-500">{p.category || '—'}</td>
                        <td className={`py-2.5 border-b border-slate-100 text-sm font-extrabold text-right ${isLow ? 'text-amber-600' : 'text-slate-800'}`}>{stock}</td>
                        <td className="py-2.5 border-b border-slate-100 text-right">
                          <StockBadge stock={p.stock} isArchived={p.isArchived} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {filtered.length > 20 && (
              <p className="mt-2.5 text-xs text-slate-500">Showing first 20. Refine your search to find more.</p>
            )}
            <div className="mt-4">
              <NavBtn to="/seller/products">Manage Products</NavBtn>
            </div>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className={`${cardCls} flex flex-col`} style={{ minHeight: 420 }}>
          <div className={cardHeadCls}>
            <h2 className="text-base font-extrabold text-slate-800 mb-0.5">Low Stock Alerts</h2>
            <p className="text-xs text-slate-500 m-0">Products with 5 or fewer units remaining.</p>
          </div>
          <div className="p-5 flex-1 overflow-auto">
            {counts.low === 0 ? (
              <EmptyState title="No low stock alerts." description="You'll see alerts here when an active product drops to 5 units or below." />
            ) : (
              <div className="flex flex-col gap-2.5">
                {lowStock.map((p) => {
                  const stock = Number(p.stock) || 0;
                  const isCritical = stock <= 2;
                  return (
                    <div key={p.id} className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border ${isCritical ? 'border-red-200 bg-red-50/50' : 'border-amber-200 bg-amber-50/50'}`}>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-slate-800 mb-0.5 truncate">{p.name}</p>
                        <p className="text-xs text-slate-500 m-0">{p.category || 'Uncategorized'}</p>
                      </div>
                      <StockBadge stock={p.stock} />
                    </div>
                  );
                })}
              </div>
            )}
            <div className="mt-4">
              <NavBtn to="/seller/products" primary>Update Listings</NavBtn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
