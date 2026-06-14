import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CURRENCY_OPTIONS } from '../../constants/countryCurrency';
import { PRODUCT_CATEGORY_GROUPS, PRODUCT_CATEGORY_OPTIONS } from '../../constants/productCategories';
import { sellerAPI } from '../../services/api';
import { currency } from '../../utils/formatters';
import SellerInventoryPage from './SellerInventoryPage';

const DEFAULT_CATEGORY = PRODUCT_CATEGORY_OPTIONS[0] ?? 'Furniture';
const DEFAULT_CURRENCY = 'PHP';
const MAX_PHOTOS = 15;

const EMPTY_FORM = {
  name: '', category: DEFAULT_CATEGORY, description: '',
  originalPrice: '', discount: '', stock: '', escrowFee: '2.5',
  sellerCurrency: DEFAULT_CURRENCY,
  imagesText: '', specsText: '', variantsText: '', isActive: true,
};

const MISSING_LABELS = {
  businessType: 'Business Type',
  storeName: 'Store / Brand Name',
  businessCity: 'Business City',
  businessCountry: 'Business Country',
  governmentIdOrBusinessRegistration: 'Government ID or Business Registration',
  payoutMethod: 'Payout Method',
  payoutAccount: 'Payout Account',
  preferredCurrency: 'Preferred Currency',
  governmentId: 'Government ID',
};

/* ── Helpers ── */
function normCC(v) {
  const c = String(v ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : DEFAULT_CURRENCY;
}

function getCurrencySymbol(codeRaw) {
  const code = normCC(codeRaw);
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code, minimumFractionDigits: 0, maximumFractionDigits: 0 }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? code;
  } catch { return code; }
}

function lines(v = '') { return v.split('\n').map((l) => l.trim()).filter(Boolean); }
function mergeUrls(a = [], b = []) { return Array.from(new Set([...a, ...b])).slice(0, MAX_PHOTOS); }

function toTextarea(value) {
  if (!value) return '';
  if (Array.isArray(value)) {
    return value.map((e) => {
      if (typeof e === 'string') return e.trim();
      if (e && typeof e === 'object') {
        const [k, v] = Object.entries(e)[0] ?? [];
        return k ? `${k}: ${String(v ?? '').trim()}`.trim() : '';
      }
      return '';
    }).filter(Boolean).join('\n');
  }
  return String(value);
}

function calcPrice(originalPrice, discount) {
  const base = parseFloat(originalPrice);
  if (!Number.isFinite(base) || base < 0) return NaN;
  const pct = discount === null || discount === undefined || discount === '' ? 0 : Number(discount);
  if (!Number.isFinite(pct) || !Number.isInteger(pct) || pct < 0 || pct > 100) return NaN;
  return Math.round(base * (100 - pct)) / 100;
}

function getQualError(err) {
  const missing = err?.payload?.onboarding?.missing;
  if (!Array.isArray(missing) || !missing.length) return err?.message ?? 'Failed to save product.';
  return `${err?.message ?? 'Complete seller onboarding before listing.'} Missing: ${missing.map((m) => MISSING_LABELS[m] ?? m).join(', ')}.`;
}

function toFormProduct(p) {
  return {
    name: p.name ?? '', category: p.category ?? DEFAULT_CATEGORY,
    description: p.description ?? '',
    originalPrice: p.sellerOriginalPrice == null ? String(p.sellerPrice ?? p.price ?? '') : String(p.sellerOriginalPrice),
    discount: p.discount == null ? '' : String(p.discount),
    stock: String(p.stock ?? ''), escrowFee: String(p.escrowFee ?? 2.5),
    sellerCurrency: normCC(p.sellerCurrency ?? DEFAULT_CURRENCY),
    imagesText: Array.isArray(p.images) ? p.images.join('\n') : '',
    specsText: toTextarea(p.specs),
    variantsText: toTextarea(p.variants),
    isActive: Boolean(p.isActive),
  };
}

function archiveDaysLeft(expiresAt) {
  if (!expiresAt) return 0;
  const ms = new Date(expiresAt).getTime();
  if (!Number.isFinite(ms)) return 0;
  return Math.max(0, Math.ceil((ms - Date.now()) / 86400000));
}

/* ── Themed primitives ── */
const T = {
  card: {
    background: 'var(--sv-bg-card)',
    border: '1px solid var(--sv-border)',
    borderRadius: 18,
    overflow: 'hidden',
    boxShadow: 'var(--md-shadow-card)',
    transition: 'background .25s, border-color .25s',
  },
  cardHeader: {
    padding: '16px 22px',
    borderBottom: '1px solid var(--sv-border-dim)',
    background: 'var(--sv-surface-soft)',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    transition: 'background .25s, border-color .25s',
  },
  cardBody: { padding: '22px', display: 'flex', flexDirection: 'column', gap: 16 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--sv-label-color)', letterSpacing: '.04em', display: 'block', marginBottom: 5 },
  input: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 14px', fontSize: 13.5,
    color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)',
    outline: 'none', appearance: 'none', WebkitAppearance: 'none',
    transition: 'border-color .18s, box-shadow .18s, background .25s',
  },
  select: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 36px 10px 14px', fontSize: 13.5,
    color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)',
    outline: 'none', appearance: 'none', WebkitAppearance: 'none',
    backgroundImage: 'var(--sv-select-arrow)',
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center',
    cursor: 'pointer',
    transition: 'border-color .18s, box-shadow .18s, background .25s',
  },
  textarea: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 14px', fontSize: 13.5, lineHeight: 1.55,
    color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)',
    outline: 'none', resize: 'vertical', minHeight: 80,
    transition: 'border-color .18s, box-shadow .18s, background .25s',
  },
};

function Field({ label, children, style }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, ...style }}>
      <span style={T.label}>{label}</span>
      {children}
    </label>
  );
}

function StatusBadge({ isActive, isArchived }) {
  if (isArchived) return <span style={{ fontSize: 11, padding: '2px 9px', borderRadius: 100, fontWeight: 700, background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.28)', color: 'var(--md-amber)' }}>ARCHIVED</span>;
  return <span style={{ fontSize: 11, padding: '2px 9px', borderRadius: 100, fontWeight: 700, background: isActive ? 'rgba(16,185,129,.10)' : 'rgba(100,116,139,.12)', border: `1px solid ${isActive ? 'rgba(16,185,129,.25)' : 'var(--sv-border-dim)'}`, color: isActive ? 'var(--md-emerald)' : 'var(--sv-muted)' }}>{isActive ? 'LIVE' : 'HIDDEN'}</span>;
}

/* ── Action button ── */
function Btn({ children, onClick, loading, disabled, variant = 'secondary', style }) {
  const styles = {
    primary: { background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', border: 'none', boxShadow: 'var(--md-shadow-btn-cyan)' },
    secondary: { background: 'var(--sv-btn-secondary-bg)', color: 'var(--sv-btn-secondary-text)', border: '1px solid var(--sv-btn-secondary-border)' },
    ghost: { background: 'transparent', color: 'var(--sv-btn-ghost-text)', border: '1px solid var(--sv-border-dim)' },
    danger: { background: 'var(--sv-btn-danger-bg)', color: 'var(--sv-btn-danger-text)', border: '1px solid var(--sv-btn-danger-border)' },
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700,
        fontFamily: 'var(--md-font-display)', cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled || loading ? .55 : 1, transition: 'all .15s',
        ...styles[variant],
        ...style,
      }}
    >
      {loading ? <><i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite' }} /> Saving…</> : children}
    </button>
  );
}

export default function SellerProductsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  
  // Tab handling: 'listings', 'form', 'inventory'
  const activeTab = searchParams.get('tab') || 'listings';

  const preferredCurrency = normCC(user?.preferred_currency ?? DEFAULT_CURRENCY);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, sellerCurrency: preferredCurrency }));
  const [saving, setSaving] = useState(false);
  const [toggleId, setToggleId] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [archiveId, setArchiveId] = useState('');
  const [restoreId, setRestoreId] = useState('');

  /* load products */
  const loadProducts = async () => {
    try {
      setLoading(true);
      setError('');
      const d = await sellerAPI.listProducts();
      setProducts(d.products ?? []);
    } catch (e) {
      setError(e.message ?? 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  /* deep-link edit or tab updates */
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (editId && products.length) {
      const p = products.find((x) => x.id === editId);
      if (p) {
        setEditingId(p.id);
        setForm(toFormProduct(p));
        setError('');
        setSuccess('');
        setSearchParams({ tab: 'form' }, { replace: true });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [searchParams, products, setSearchParams]);

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); return q ? products.filter((p) => [p.name, p.category].filter(Boolean).some((v) => v.toLowerCase().includes(q))) : products; }, [products, search]);
  const active = useMemo(() => filtered.filter((p) => !p.isArchived), [filtered]);
  const archived = useMemo(() => filtered.filter((p) => p.isArchived), [filtered]);
  const imgUrls = useMemo(() => lines(form.imagesText), [form.imagesText]);
  const sym = useMemo(() => getCurrencySymbol(form.sellerCurrency), [form.sellerCurrency]);
  const origNum = useMemo(() => { const n = parseFloat(form.originalPrice); return Number.isFinite(n) ? n : null; }, [form.originalPrice]);
  const discNum = useMemo(() => { if (form.discount === '' || form.discount == null) return null; const n = Number(form.discount); return Number.isInteger(n) ? n : null; }, [form.discount]);
  const calcedPrice = useMemo(() => origNum !== null ? calcPrice(origNum, discNum ?? 0) : NaN, [origNum, discNum]);
  const calcedPriceText = Number.isFinite(calcedPrice) ? String(calcedPrice) : '';
  const hasCustomCat = Boolean(form.category && !PRODUCT_CATEGORY_OPTIONS.includes(form.category));

  function setF(patch) { setForm((p) => ({ ...p, ...patch })); }

  function resetForm() {
    setEditingId('');
    setForm({ ...EMPTY_FORM, sellerCurrency: preferredCurrency });
  }

  function handleEditProduct(p) {
    setEditingId(p.id);
    setForm(toFormProduct(p));
    setError('');
    setSuccess('');
    setSearchParams({ tab: 'form' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleUploadPhotos(e) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    const remaining = MAX_PHOTOS - imgUrls.length;
    if (remaining <= 0) { setError(`Max ${MAX_PHOTOS} photos per listing.`); return; }
    if (files.length > remaining) { setError(`Only ${remaining} more photo(s) allowed.`); return; }
    if (files.find((f) => !f.type.startsWith('image/'))) { setError('Only image files are allowed.'); return; }
    try {
      setUploadingImages(true); setError(''); setSuccess('');
      const data = await sellerAPI.uploadProductPhotos(files);
      const urls = Array.isArray(data?.urls) ? data.urls : [];
      if (!urls.length) { setError('No photos uploaded.'); return; }
      setF({ imagesText: mergeUrls(imgUrls, urls).join('\n') });
      setSuccess(`${urls.length} photo(s) uploaded.`);
    } catch (e) { setError(e.message ?? 'Upload failed.'); }
    finally { setUploadingImages(false); }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) { setError('Product name is required.'); return; }
    const origPrice = origNum;
    const discount = discNum;
    const price = origPrice !== null ? calcPrice(origPrice, discount ?? 0) : NaN;
    if (!Number.isFinite(origPrice) || origPrice < 0) { setError('Original price must be a non-negative number.'); return; }
    if (discount !== null && (discount < 0 || discount > 100)) { setError('Discount must be 0–100.'); return; }
    if (!Number.isFinite(price) || price < 0 || price > origPrice) { setError('Calculated price is invalid.'); return; }
    const stock = Number(form.stock);
    if (!Number.isInteger(stock) || stock < 0) { setError('Stock must be a non-negative integer.'); return; }
    const escrowFee = Number(form.escrowFee);
    if (!Number.isFinite(escrowFee) || escrowFee < 0) { setError('Escrow fee must be non-negative.'); return; }
    if (imgUrls.length > MAX_PHOTOS) { setError(`Max ${MAX_PHOTOS} photos.`); return; }
    const payload = {
      name: form.name.trim(), category: form.category.trim() || DEFAULT_CATEGORY,
      description: form.description.trim(),
      price, originalPrice: origPrice, discount,
      stock, escrowFee,
      sellerCurrency: normCC(form.sellerCurrency),
      images: imgUrls,
      specs: lines(form.specsText).slice(0, 60),
      variants: lines(form.variantsText).slice(0, 60),
      isActive: form.isActive,
    };
    try {
      setSaving(true); setError(''); setSuccess('');
      if (editingId) {
        const d = await sellerAPI.updateProduct(editingId, payload);
        setProducts((prev) => prev.map((x) => x.id === editingId ? d.product : x));
        setSuccess('Product updated successfully.');
      } else {
        const d = await sellerAPI.createProduct(payload);
        setProducts((prev) => [d.product, ...prev]);
        setSuccess('Product created successfully.');
      }
      resetForm();
      // Go back to listings tab after submission
      setSearchParams({ tab: 'listings' });
    } catch (e) { setError(getQualError(e)); }
    finally { setSaving(false); }
  }

  async function handleToggleActive(p) {
    try { setToggleId(p.id); const d = await sellerAPI.setProductActive(p.id, !p.isActive); setProducts((prev) => prev.map((x) => x.id === p.id ? d.product : x)); }
    catch (e) { setError(e.message ?? 'Failed to update visibility.'); }
    finally { setToggleId(''); }
  }

  async function handleArchive(p) {
    if (!window.confirm('Archive this product? You can restore it within 30 days.')) return;
    try {
      setArchiveId(p.id); setError(''); setSuccess('');
      const d = await sellerAPI.archiveProduct(p.id);
      setProducts((prev) => prev.map((x) => x.id === p.id ? d.product : x));
      if (editingId === p.id) resetForm();
      setSuccess(d.message ?? 'Product archived.');
    } catch (e) { setError(e.message ?? 'Failed to archive.'); }
    finally { setArchiveId(''); }
  }

  async function handleRestore(p) {
    try {
      setRestoreId(p.id); setError(''); setSuccess('');
      const d = await sellerAPI.restoreProduct(p.id);
      setProducts((prev) => prev.map((x) => x.id === p.id ? d.product : x));
      setSuccess(d.message ?? 'Product restored.');
    } catch (e) { setError(e.message ?? 'Failed to restore.'); }
    finally { setRestoreId(''); }
  }

  const tabs = [
    { id: 'listings', label: 'Active Listings', icon: 'ti-list' },
    { id: 'form', label: editingId ? 'Edit Product' : 'Add New Product', icon: editingId ? 'ti-pencil' : 'ti-plus' },
    { id: 'inventory', label: 'Inventory & Stock', icon: 'ti-box-seam' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      
      {/* Page Header */}
      <div>
        <h1 className="seller-portal-page-title">Products Management</h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>
          Publish new products, adjust inventory levels, and organize your store catalog.
        </p>
      </div>

      {/* Tabs Header */}
      <div className="flex gap-2 border-b pb-4 mb-2" style={{ borderColor: 'var(--sv-border-dim)', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`seller-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => {
              if (t.id === 'form' && !editingId) {
                resetForm();
              }
              setSearchParams({ tab: t.id });
              setError('');
              setSuccess('');
            }}
          >
            <i className={`ti ${t.icon}`} style={{ marginRight: 6 }} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Alerts */}
      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: error ? 'rgba(239,68,68,.08)' : 'rgba(34,197,94,.08)',
          border: `1px solid ${error ? 'rgba(239,68,68,.25)' : 'rgba(34,197,94,.25)'}`,
          color: error ? 'var(--sv-danger-text-color)' : 'var(--sv-success-text-color)',
        }}>
          {error || success}
        </div>
      )}

      {/* Tab Panel contents */}
      {activeTab === 'listings' && (
        <section style={T.card}>
          <div style={{ ...T.cardHeader, flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 9, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-accent)' }}>
                <i className="ti ti-list" style={{ fontSize: 16 }} />
              </div>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 700, color: 'var(--sv-text)', margin: 0 }}>Active Store Listings</h2>
              {!loading && <span style={{ fontSize: 12, padding: '2px 9px', borderRadius: 100, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', color: 'var(--sv-accent)', fontWeight: 700 }}>{active.length} live</span>}
            </div>
            <div style={{ width: '100%', maxWidth: 240 }}>
              <input placeholder="Search listings…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...T.input }} />
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}>
              <i className="ti ti-loader-2" style={{ fontSize: 28, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: '28px 22px', textAlign: 'center', fontSize: 14, color: 'var(--sv-muted)' }}>
              {search ? 'No products match your search.' : 'No listings found. Click "Add New Product" to list your first item.'}
            </div>
          ) : (
            <div>
              {active.map((p, idx) => (
                <div key={p.id}
                  style={{ padding: '16px 22px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, borderBottom: idx < active.length - 1 ? '1px solid var(--sv-border-dim)' : 'none', transition: 'background .15s' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--sv-surface-soft)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <div style={{ width: 64, height: 64, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', flexShrink: 0 }}>
                    {p.images?.[0]
                      ? <img src={p.images[0]} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: 'var(--sv-dim)' }}>No Photo</div>
                    }
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--sv-text)', fontFamily: 'var(--md-font-display)', margin: 0 }}>{p.name}</p>
                      <StatusBadge isActive={p.isActive} />
                      {p.stock <= 5 && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 100, background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.28)', color: 'var(--md-amber)', fontWeight: 700 }}>LOW STOCK</span>}
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--sv-dim)', margin: '0 0 3px' }}>{p.category}</p>
                    <p style={{ fontSize: 13, color: 'var(--sv-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 380, margin: 0 }}>{p.description || 'No description.'}</p>
                  </div>

                  <div style={{ textAlign: 'right', minWidth: 110 }}>
                    <p style={{ fontSize: 17, color: 'var(--sv-money)', fontWeight: 700, fontFamily: 'var(--md-font-display)', margin: '0 0 2px' }}>
                      {currency(p.sellerPrice ?? p.price, p.sellerCurrency ?? DEFAULT_CURRENCY)}
                    </p>
                    <p style={{ fontSize: 12, color: 'var(--sv-dim)', margin: '0 0 1px' }}>Stock: {p.stock}</p>
                    <p style={{ fontSize: 12, color: 'var(--sv-dim)', margin: 0 }}>Sales: {p.salesCount ?? 0}</p>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', justifyContent: 'flex-end' }}>
                    <Btn onClick={() => handleEditProduct(p)} variant="secondary">Edit</Btn>
                    <Btn onClick={() => handleToggleActive(p)} loading={toggleId === p.id} variant={p.isActive ? 'ghost' : 'secondary'}>
                      {p.isActive ? 'Hide' : 'Publish'}
                    </Btn>
                    <Btn onClick={() => handleArchive(p)} loading={archiveId === p.id} variant="danger">Delete</Btn>
                  </div>
                </div>
              ))}

              {archived.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(245,158,11,.20)' }}>
                  <div style={{ padding: '12px 22px', fontSize: 13, color: 'var(--md-amber)', background: 'rgba(245,158,11,.06)', borderBottom: '1px solid rgba(245,158,11,.15)', fontWeight: 700 }}>
                    Archived Listings — restorable within 30 days
                  </div>
                  {archived.map((p, idx) => {
                    const days = archiveDaysLeft(p.archiveExpiresAt);
                    return (
                      <div key={p.id} style={{ padding: '16px 22px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, borderBottom: idx < archived.length - 1 ? '1px solid rgba(245,158,11,.10)' : 'none', background: 'rgba(245,158,11,.03)' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--sv-text)', fontFamily: 'var(--md-font-display)', margin: '0 0 3px' }}>{p.name}</p>
                          <p style={{ fontSize: 12, color: 'var(--sv-dim)', margin: '0 0 3px' }}>{p.category}</p>
                          <p style={{ fontSize: 12.5, color: days > 0 ? 'var(--md-amber)' : 'var(--md-secondary)', margin: 0 }}>
                            {days > 0 ? `${days} day(s) left before permanent deletion` : 'Restore window expired'}
                          </p>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <Btn onClick={() => handleRestore(p)} loading={restoreId === p.id} variant="secondary" disabled={!p.canRestore}>
                            {p.canRestore ? 'Restore' : 'Expired'}
                          </Btn>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === 'form' && (
        <section style={T.card}>
          <div style={T.cardHeader}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 9, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-accent)' }}>
                <i className={`ti ${editingId ? 'ti-pencil' : 'ti-plus'}`} style={{ fontSize: 16 }} />
              </div>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 17, fontWeight: 700, color: 'var(--sv-text)', margin: 0 }}>
                {editingId ? 'Edit Product Details' : 'Add New Product Listing'}
              </h2>
            </div>
            {editingId && (
              <button type="button" onClick={resetForm} style={{ fontSize: 12.5, color: 'var(--sv-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
                Cancel edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} style={T.cardBody}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <Field label="Product Name *">
                <input required style={T.input} value={form.name} onChange={(e) => setF({ name: e.target.value })} />
              </Field>
              <Field label="Category">
                <select style={T.select} value={form.category} onChange={(e) => setF({ category: e.target.value })}>
                  {hasCustomCat && <option value={form.category}>{form.category}</option>}
                  {PRODUCT_CATEGORY_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.options.map((c) => <option key={c} value={c}>{c}</option>)}
                    </optgroup>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Description">
              <textarea style={{ ...T.textarea, minHeight: 90 }} value={form.description} onChange={(e) => setF({ description: e.target.value })} />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
              <Field label="Listing Currency">
                <select style={T.select} value={form.sellerCurrency} onChange={(e) => setF({ sellerCurrency: e.target.value })}>
                  {CURRENCY_OPTIONS.map((entry) => (
                    <option key={entry.code} value={entry.code}>{entry.code} — {entry.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={`Original Price (${sym})`}>
                <input type="number" min="0" step="0.01" style={T.input} value={form.originalPrice} onChange={(e) => setF({ originalPrice: e.target.value })} />
              </Field>
              <Field label="Discount %">
                <input type="number" min="0" max="100" step="1" style={T.input} value={form.discount} onChange={(e) => setF({ discount: e.target.value })} />
              </Field>
              <Field label={`Price (${sym})`}>
                <input type="number" style={{ ...T.input, opacity: .75, cursor: 'not-allowed' }} value={calcedPriceText} readOnly />
              </Field>
              <Field label="Stock">
                <input type="number" min="0" step="1" style={T.input} value={form.stock} onChange={(e) => setF({ stock: e.target.value })} />
              </Field>
              <Field label="Escrow Fee %">
                <input type="number" min="0" step="0.01" style={T.input} value={form.escrowFee} onChange={(e) => setF({ escrowFee: e.target.value })} />
              </Field>
            </div>

            <div style={{ border: '1px solid var(--sv-border-dim)', borderRadius: 12, background: 'var(--sv-surface-soft)', padding: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 2px' }}>Product Photos</p>
                  <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>{imgUrls.length} / {MAX_PHOTOS} photos attached</p>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 13px', borderRadius: 9, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', color: 'var(--sv-accent)', fontSize: 12.5, fontWeight: 700, cursor: uploadingImages ? 'not-allowed' : 'pointer', opacity: uploadingImages ? .7 : 1 }}>
                  <input type="file" accept="image/*" multiple disabled={uploadingImages || imgUrls.length >= MAX_PHOTOS} onChange={handleUploadPhotos} style={{ display: 'none' }} />
                  {uploadingImages ? 'Uploading…' : 'Add Photo Files'}
                </label>
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--sv-dim)', margin: '0 0 10px' }}>Upload JPG, PNG, WEBP, or GIF. Max 15 photos per listing.</p>

              {imgUrls.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10, marginBottom: 12 }}>
                  {imgUrls.map((url, i) => (
                    <div key={`${url}-${i}`} style={{ border: '1px solid var(--sv-border-dim)', borderRadius: 10, overflow: 'hidden', background: 'var(--sv-surface)' }}>
                      <img src={url} alt={`Product ${i + 1}`} style={{ width: '100%', height: 88, objectFit: 'cover', display: 'block' }} />
                      <button type="button" onClick={() => setF({ imagesText: imgUrls.filter((u) => u !== url).join('\n') })} style={{ width: '100%', border: 'none', borderTop: '1px solid var(--sv-border-dim)', background: 'rgba(185,28,28,.08)', color: 'var(--sv-danger)', fontSize: 11.5, padding: '6px 0', cursor: 'pointer' }}>Remove</button>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', marginBottom: 12 }}>No photos uploaded yet.</p>
              )}

              <Field label="Image URLs (optional, one per line)">
                <textarea style={{ ...T.textarea, minHeight: 70 }} value={form.imagesText} onChange={(e) => setF({ imagesText: e.target.value })} />
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <Field label="Specifications (one per line)">
                <textarea style={{ ...T.textarea, minHeight: 120 }} placeholder={'Material: Aluminum\nColor: Black\nWeight: 1.2 kg'} value={form.specsText} onChange={(e) => setF({ specsText: e.target.value })} />
              </Field>
              <Field label="Variants (one per line)">
                <textarea style={{ ...T.textarea, minHeight: 120 }} placeholder={'Black / 128GB\nSilver / 256GB'} value={form.variantsText} onChange={(e) => setF({ variantsText: e.target.value })} />
              </Field>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '11px 15px', borderRadius: 10, background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)', width: 'fit-content' }}>
              <input type="checkbox" checked={form.isActive} onChange={(e) => setF({ isActive: e.target.checked })} style={{ accentColor: 'var(--sv-accent)', width: 15, height: 15 }} />
              <span style={{ fontSize: 13.5, color: 'var(--sv-muted)' }}>Publish as active listing</span>
              <StatusBadge isActive={form.isActive} />
            </label>

            <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
              <Btn onClick={handleSubmit} loading={saving} variant="primary">
                {editingId ? 'Update Product' : 'Create Product'}
              </Btn>
              {editingId && <Btn onClick={resetForm} variant="ghost">Cancel</Btn>}
            </div>
          </form>
        </section>
      )}

      {activeTab === 'inventory' && (
        <SellerInventoryPage />
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}