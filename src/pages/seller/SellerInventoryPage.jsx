import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerAPI } from '../../services/api';

/* ── Shared primitives ── */
const T = {
  card: { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 16, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)', transition: 'background .25s, border-color .25s' },
  cardHead: { padding: '16px 20px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)', transition: 'background .25s, border-color .25s' },
  cardBody: { padding: 20 },
  input: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '9px 13px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', transition: 'border-color .18s, background .25s' },
};

function StatCard({ label, value, accent }) {
  return (
    <div style={{ ...T.card, padding: '18px 20px' }}>
      <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-muted)', margin: '0 0 6px' }}>{label}</p>
      <p style={{ fontFamily: 'var(--md-font-display)', fontSize: 28, fontWeight: 900, color: accent || 'var(--sv-text)', margin: 0 }}>{value}</p>
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div style={{ padding: '20px 16px', borderRadius: 12, border: '1px dashed var(--sv-border)', background: 'var(--sv-surface-soft)', transition: 'background .25s, border-color .25s' }}>
      <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 6px' }}>{title}</p>
      <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: 0 }}>{description}</p>
    </div>
  );
}

function StockBadge({ stock, isArchived }) {
  if (isArchived) return <span style={badgeStyle('var(--sv-dim)', 'rgba(100,116,139,.12)', 'rgba(100,116,139,.25)')}>Archived</span>;
  const n = Number(stock) || 0;
  if (n <= 2) return <span style={badgeStyle('var(--md-secondary)', 'rgba(239,68,68,.10)', 'rgba(239,68,68,.25)')}>{n} left</span>;
  if (n <= 5) return <span style={badgeStyle('var(--md-amber)', 'rgba(245,158,11,.10)', 'rgba(245,158,11,.25)')}>{n} left</span>;
  return <span style={badgeStyle('var(--md-emerald)', 'rgba(16,185,129,.10)', 'rgba(16,185,129,.25)')}>{n} in stock</span>;
}

function badgeStyle(color, bg, border) {
  return { display: 'inline-block', padding: '2px 9px', borderRadius: 9999, fontSize: 11, fontWeight: 700, color, background: bg, border: `1px solid ${border}` };
}

function NavBtn({ to, children, primary }) {
  return (
    <Link to={to} style={{ textDecoration: 'none' }}>
      <button type="button" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: 'pointer', border: primary ? 'none' : '1px solid var(--sv-btn-secondary-border)', background: primary ? 'var(--sv-btn-primary-bg)' : 'var(--sv-btn-secondary-bg)', color: primary ? 'var(--sv-btn-primary-text)' : 'var(--sv-btn-secondary-text)', boxShadow: primary ? 'var(--md-shadow-btn-cyan)' : 'none', transition: 'all .15s' }}>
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
      <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <i className="ti ti-loader-2" style={{ fontSize: 32, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ borderRadius: 12, padding: 16, background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.20)' }}>
        <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14, margin: 0 }}>{error}</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>

      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="seller-portal-page-title">Inventory</h1>
          <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
            Track stock levels and act on low-stock alerts before they impact sales.
          </p>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--sv-dim)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Search</span>
          <input style={{ ...T.input, width: 260 }} placeholder="Search by product or category…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <StatCard label="Total Products" value={counts.total} />
        <StatCard label="Active Products" value={counts.active} accent="var(--sv-money)" />
        <StatCard label="Low Stock Alerts" value={counts.low} accent={counts.low > 0 ? 'var(--sv-warn)' : 'var(--sv-success)'} />
      </div>

      {/* Main cards */}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {/* Stock Levels */}
        <div style={{ ...T.card, minHeight: 420, display: 'flex', flexDirection: 'column' }}>
          <div style={T.cardHead}>
            <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px' }}>Stock Levels</h2>
            <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>Live product stock across your active listings.</p>
          </div>
          <div style={{ ...T.cardBody, flex: 1, overflow: 'auto' }}>
            {filtered.length === 0 ? (
              <EmptyState title="No products found." description="Create your first product to start tracking inventory levels." />
            ) : (
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
                <thead>
                  <tr>
                    {['Product', 'Category', 'Stock', 'Status'].map((h, i) => (
                      <th key={h} style={{ textAlign: i >= 2 ? 'right' : 'left', fontSize: 11, fontWeight: 700, color: 'var(--sv-dim)', letterSpacing: '.08em', textTransform: 'uppercase', padding: '8px 0', borderBottom: '1px solid var(--sv-row-divider)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 20).map((p) => {
                    const stock = Number(p.stock) || 0;
                    const isLow = Boolean(p.isActive) && !p.isArchived && stock <= 5;
                    const status = p.isArchived ? 'Archived' : p.isActive ? 'Active' : 'Hidden';
                    return (
                      <tr key={p.id}>
                        <td style={{ padding: '11px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 13.5, fontWeight: 700, color: 'var(--sv-text)' }}>{p.name}</td>
                        <td style={{ padding: '11px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 13, color: 'var(--sv-muted)' }}>{p.category || '—'}</td>
                        <td style={{ padding: '11px 0', borderBottom: '1px solid var(--sv-row-divider)', fontSize: 13.5, fontWeight: 800, textAlign: 'right', color: isLow ? 'var(--sv-warn)' : 'var(--sv-text)' }}>{stock}</td>
                        <td style={{ padding: '11px 0', borderBottom: '1px solid var(--sv-row-divider)', textAlign: 'right' }}>
                          <StockBadge stock={p.stock} isArchived={p.isArchived} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {filtered.length > 20 && (
              <p style={{ marginTop: 10, fontSize: 12, color: 'var(--sv-muted)' }}>Showing first 20. Refine your search to find more.</p>
            )}
            <div style={{ marginTop: 18 }}>
              <NavBtn to="/seller/products">Manage Products</NavBtn>
            </div>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div style={{ ...T.card, minHeight: 420, display: 'flex', flexDirection: 'column' }}>
          <div style={T.cardHead}>
            <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px' }}>Low Stock Alerts</h2>
            <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>Products with 5 or fewer units remaining.</p>
          </div>
          <div style={{ ...T.cardBody, flex: 1, overflow: 'auto' }}>
            {counts.low === 0 ? (
              <EmptyState title="No low stock alerts." description="You'll see alerts here when an active product drops to 5 units or below." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {lowStock.map((p) => {
                  const stock = Number(p.stock) || 0;
                  const isCritical = stock <= 2;
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, border: `1px solid ${isCritical ? 'rgba(239,68,68,.20)' : 'rgba(245,158,11,.20)'}`, background: isCritical ? 'rgba(239,68,68,.04)' : 'rgba(245,158,11,.04)', transition: 'background .25s, border-color .25s' }}>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</p>
                        <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>{p.category || 'Uncategorized'}</p>
                      </div>
                      <StockBadge stock={p.stock} />
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ marginTop: 18 }}>
              <NavBtn to="/seller/products" primary>Update Listings</NavBtn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}