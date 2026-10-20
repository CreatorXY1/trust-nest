import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerAPI } from '../../services/api';

/* ── Shared primitives ── */
const T = {
  card: { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 16, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)', transition: 'background .25s, border-color .25s, transform .2s, box-shadow .2s' },
  cardHead: { padding: '16px 20px', background: 'var(--sv-surface-soft)', borderBottom: '1px solid var(--sv-border-dim)', transition: 'background .25s, border-color .25s', display: 'flex', alignItems: 'center', gap: 10 },
  cardBody: { padding: 20 },
  input: { width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 10, padding: '9px 13px 9px 34px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', transition: 'border-color .18s, background .25s' },
  iconBadge: (color, bg) => ({ width: 30, height: 30, borderRadius: 9, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color, background: bg, fontSize: 15, flexShrink: 0 }),
};

function StatCard({ label, value, accent, icon }) {
  return (
    <div className="sv-stat-card" style={{ ...T.card, padding: '18px 20px', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: accent || 'var(--sv-border)', opacity: 0.7 }} />
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <p style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--sv-muted)', margin: '0 0 8px', letterSpacing: '.03em' }}>{label}</p>
          <p style={{ fontFamily: 'var(--md-font-display)', fontSize: 28, fontWeight: 900, color: accent || 'var(--sv-text)', margin: 0, lineHeight: 1 }}>{value}</p>
        </div>
        {icon && (
          <span style={T.iconBadge(accent || 'var(--sv-muted)', 'color-mix(in srgb, currentColor 12%, transparent)')}>
            <i className={`ti ${icon}`} />
          </span>
        )}
      </div>
    </div>
  );
}

function EmptyState({ title, description, icon }) {
  return (
    <div style={{ padding: '28px 16px', borderRadius: 12, border: '1px dashed var(--sv-border)', background: 'var(--sv-surface-soft)', transition: 'background .25s, border-color .25s', textAlign: 'center' }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--sv-border-dim)', color: 'var(--sv-dim)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, marginBottom: 10 }}>
        <i className={`ti ${icon || 'ti-inbox'}`} />
      </div>
      <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 6px' }}>{title}</p>
      <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: '0 auto', maxWidth: 320 }}>{description}</p>
    </div>
  );
}

function StockBadge({ stock, isArchived }) {
  if (isArchived) return <span style={badgeStyle('var(--status-neutral)', 'var(--status-neutral-bg)', 'var(--status-neutral-border)')}><Dot color="var(--status-neutral)" />Archived</span>;
  const n = Number(stock) || 0;
  if (n <= 2) return <span style={badgeStyle('var(--status-danger)', 'var(--status-danger-bg)', 'var(--status-danger-border)')}><Dot color="var(--status-danger)" />{n} left</span>;
  if (n <= 5) return <span style={badgeStyle('var(--status-warning)', 'var(--status-warning-bg)', 'var(--status-warning-border)')}><Dot color="var(--status-warning)" />{n} left</span>;
  return <span style={badgeStyle('var(--status-success)', 'var(--status-success-bg)', 'var(--status-success-border)')}><Dot color="var(--status-success)" />{n} in stock</span>;
}

function Dot({ color }) {
  return <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, display: 'inline-block' }} />;
}

function badgeStyle(color, bg, border) {
  return { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px', borderRadius: 9999, fontSize: 11, fontWeight: 700, color, background: bg, border: `1px solid ${border}` };
}

function NavBtn({ to, children, primary, icon }) {
  return (
    <Link to={to} style={{ textDecoration: 'none' }}>
      <button type="button" className="sv-nav-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--md-font-display)', cursor: 'pointer', border: primary ? 'none' : '1px solid var(--sv-btn-secondary-border)', background: primary ? 'var(--sv-btn-primary-bg)' : 'var(--sv-btn-secondary-bg)', color: primary ? 'var(--sv-btn-primary-text)' : 'var(--sv-btn-secondary-text)', boxShadow: primary ? 'var(--md-shadow-btn-cyan)' : 'none', transition: 'all .15s' }}>
        {icon && <i className={`ti ${icon}`} style={{ fontSize: 15 }} />}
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
      <div style={{ minHeight: '45vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <i className="ti ti-loader-2" style={{ fontSize: 30, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
        <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', fontWeight: 600 }}>Loading inventory…</p>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ borderRadius: 12, padding: 16, background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <i className="ti ti-alert-triangle" style={{ fontSize: 18, color: 'var(--sv-danger-text-color)' }} />
        <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14, margin: 0 }}>{error}</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>
      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes svFadeUp{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        .sv-stat-card, .sv-panel{animation:svFadeUp .35s ease both}
        .sv-panel:nth-of-type(2){animation-delay:.05s}
        .sv-stat-card:nth-of-type(2){animation-delay:.05s}
        .sv-stat-card:nth-of-type(3){animation-delay:.1s}
        .sv-nav-btn:hover{filter:brightness(1.06);transform:translateY(-1px)}
        .sv-search-wrap{position:relative}
        .sv-search-wrap i{position:absolute;left:11px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--sv-dim);pointer-events:none}
        .sv-search-wrap input:focus{border-color:var(--sv-accent, var(--sv-input-border))}
        .sv-row{transition:background .12s}
        .sv-row:hover{background:var(--sv-surface-soft)}
        .sv-alert-item{transition:transform .15s, box-shadow .15s}
        .sv-alert-item:hover{transform:translateX(2px)}
      `}</style>

      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="seller-portal-page-title">Inventory</h1>
          <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
            Track stock levels and act on low-stock alerts before they impact sales.
          </p>
        </div>
        <label className="sv-search-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--sv-dim)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Search</span>
          <span style={{ position: 'relative' }}>
            <i className="ti ti-search" />
            <input style={{ ...T.input, width: 260 }} placeholder="Search by product or category…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </span>
        </label>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <StatCard label="Total Products" value={counts.total} icon="ti-box" />
        <StatCard label="Active Products" value={counts.active} accent="var(--sv-money)" icon="ti-circle-check" />
        <StatCard label="Low Stock Alerts" value={counts.low} accent={counts.low > 0 ? 'var(--sv-warn)' : 'var(--sv-success)'} icon="ti-alert-triangle" />
      </div>

      {/* Main cards */}
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {/* Stock Levels */}
        <div className="sv-panel" style={{ ...T.card, minHeight: 420, display: 'flex', flexDirection: 'column' }}>
          <div style={T.cardHead}>
            <span style={T.iconBadge('var(--sv-accent, var(--sv-text))', 'var(--sv-border-dim)')}><i className="ti ti-clipboard-list" /></span>
            <div>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px' }}>Stock Levels</h2>
              <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>Live product stock across your active listings.</p>
            </div>
          </div>
          <div style={{ ...T.cardBody, flex: 1, overflow: 'auto' }}>
            {filtered.length === 0 ? (
              <EmptyState icon="ti-package" title="No products found." description="Create your first product to start tracking inventory levels." />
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
                    return (
                      <tr key={p.id} className="sv-row">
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
              <NavBtn to="/seller/products" icon="ti-list-details">Manage Products</NavBtn>
            </div>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="sv-panel" style={{ ...T.card, minHeight: 420, display: 'flex', flexDirection: 'column' }}>
          <div style={T.cardHead}>
            <span style={T.iconBadge('var(--status-warning)', 'var(--status-warning-bg)')}><i className="ti ti-bell-ringing" /></span>
            <div>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px' }}>Low Stock Alerts</h2>
              <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>Products with 5 or fewer units remaining.</p>
            </div>
          </div>
          <div style={{ ...T.cardBody, flex: 1, overflow: 'auto' }}>
            {counts.low === 0 ? (
              <EmptyState icon="ti-shield-check" title="No low stock alerts." description="You'll see alerts here when an active product drops to 5 units or below." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {lowStock.map((p) => {
                  const stock = Number(p.stock) || 0;
                  const isCritical = stock <= 2;
                  return (
                    <div key={p.id} className="sv-alert-item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, border: `1px solid ${isCritical ? 'var(--status-danger-border)' : 'var(--status-warning-border)'}`, borderLeft: `3px solid ${isCritical ? 'var(--status-danger)' : 'var(--status-warning)'}`, background: isCritical ? 'var(--status-danger-bg)' : 'var(--status-warning-bg)' }}>
                      <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                        <i className={`ti ${isCritical ? 'ti-flame' : 'ti-alert-triangle'}`} style={{ fontSize: 15, color: isCritical ? 'var(--md-secondary)' : 'var(--md-amber)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--sv-text)', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</p>
                          <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0 }}>{p.category || 'Uncategorized'}</p>
                        </div>
                      </div>
                      <StockBadge stock={p.stock} />
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ marginTop: 18 }}>
              <NavBtn to="/seller/products" primary icon="ti-edit">Update Listings</NavBtn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
