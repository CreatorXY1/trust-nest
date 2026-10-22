import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PRODUCT_CATEGORY_GROUPS, PRODUCT_CATEGORY_OPTIONS, normalizeProductCategory } from '../../constants/productCategories';
import { authAPI, sellerAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SellerInventoryPage from './SellerInventoryPage';

/* ──────────────────────────────────────────────────────────────
   Same data layer as before — nothing about your API, validation,
   or state logic changed. Only the visual layer below is new.
   ────────────────────────────────────────────────────────────── */

const DEFAULT_CATEGORY = PRODUCT_CATEGORY_OPTIONS[0] ?? 'Furniture';
const DEFAULT_CURRENCY = 'PHP';
const MAX_PHOTOS = 15;

const EMPTY_FORM = {
  name: '', category: DEFAULT_CATEGORY, description: '', catalogProductId: '',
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
  governmentId: 'Government ID',
};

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
    name: p.name ?? '', category: normalizeProductCategory(p.category ?? DEFAULT_CATEGORY),
    description: p.description ?? '', catalogProductId: p.catalogProductId ?? '', catalogSku: p.sku ?? '',
    originalPrice: p.sellerOriginalPrice == null ? String(p.sellerPrice ?? p.price ?? '') : String(p.sellerOriginalPrice),
    discount: p.discount == null ? '' : String(p.discount),
    stock: String(p.stock ?? ''), escrowFee: String(p.escrowFee ?? 2.5),
    sellerCurrency: DEFAULT_CURRENCY,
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

/* ──────────────────────────────────────────────────────────────
   Design tokens — refined version of your existing palette.
   Keeps the same var NAMES your app already reads elsewhere
   (--sv-*, --md-*) but scopes new values to this page via the
   .tn wrapper, so nothing else in your app is affected. Port
   these values into your global theme file once you're happy
   with them, and this override block can be deleted.
   ────────────────────────────────────────────────────────────── */

const THEME = `
.tn {
  font-family: var(--md-font-body);
  color: var(--sv-text);
}
.tn *{box-sizing:border-box;}
.tn ::placeholder{color:var(--sv-dim);}
.tn input:focus,.tn select:focus,.tn textarea:focus{border-color:var(--sv-accent)!important;box-shadow:0 0 0 3px var(--sv-accent-pale);}
.tn-scroll::-webkit-scrollbar{height:6px;width:6px;}
.tn-scroll::-webkit-scrollbar-thumb{background:var(--sv-border);border-radius:10px;}
@keyframes tn-spin{to{transform:rotate(360deg);}}
`;

/* ── Themed primitives ── */
const T = {
  card: {
    background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)',
    borderRadius: 16, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)',
  },
  cardHeader: {
    padding: '16px 20px', borderBottom: '1px solid var(--sv-border)',
    background: 'var(--sv-surface-soft)', display: 'flex', alignItems: 'center',
    justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
  },
  cardBody: { padding: 20, display: 'flex', flexDirection: 'column', gap: 16 },
  label: { fontSize: 12, fontWeight: 700, color: 'var(--sv-muted)', letterSpacing: '.04em', display: 'block', marginBottom: 5, textTransform: 'uppercase' },
  input: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)',
    fontFamily: 'var(--md-font-body)', outline: 'none', appearance: 'none',
    transition: 'border-color .15s, box-shadow .15s',
  },
  select: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 36px 10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)',
    fontFamily: 'var(--md-font-body)', outline: 'none', appearance: 'none',
    backgroundImage: 'var(--sv-select-arrow)', backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center', cursor: 'pointer',
    transition: 'border-color .15s, box-shadow .15s',
  },
  textarea: {
    width: '100%', background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)',
    borderRadius: 10, padding: '10px 14px', fontSize: 13.5, lineHeight: 1.55,
    color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none',
    resize: 'vertical', minHeight: 80, transition: 'border-color .15s, box-shadow .15s',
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

function StatusBadge({ isActive, isArchived, small }) {
  const base = { fontSize: small ? 10.5 : 11, padding: small ? '2px 8px' : '3px 10px', borderRadius: 100, fontWeight: 700, letterSpacing: '.02em' };
  if (isArchived) return <span style={{ ...base, background: 'var(--status-warning-bg)', border: '1px solid var(--status-warning-border)', color: 'var(--status-warning)' }}>ARCHIVED</span>;
  return (
    <span style={{ ...base, background: isActive ? 'var(--status-success-bg)' : 'var(--status-neutral-bg)', border: `1px solid ${isActive ? 'var(--status-success-border)' : 'var(--status-neutral-border)'}`, color: isActive ? 'var(--status-success)' : 'var(--status-neutral)' }}>
      {isActive ? 'LIVE' : 'HIDDEN'}
    </span>
  );
}

function Btn({ children, onClick, loading, disabled, variant = 'secondary', style, full }) {
  const styles = {
    primary: { background: 'var(--sv-btn-primary-bg)', color: 'var(--sv-btn-primary-text)', border: 'none' },
    secondary: { background: 'var(--sv-btn-secondary-bg)', color: 'var(--sv-btn-secondary-text)', border: '1px solid var(--sv-btn-secondary-border)' },
    ghost: { background: 'transparent', color: 'var(--sv-btn-ghost-text)', border: '1px solid var(--sv-border-dim)' },
    danger: { background: 'var(--sv-btn-danger-bg)', color: 'var(--sv-btn-danger-text)', border: '1px solid var(--sv-btn-danger-border)' },
  };
  return (
    <button
      type="button" onClick={onClick} disabled={disabled || loading}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        padding: '9px 16px', borderRadius: 10, fontSize: 12.5, fontWeight: 700,
        fontFamily: 'var(--md-font-display)', cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled || loading ? .5 : 1, transition: 'opacity .15s, transform .1s',
        width: full ? '100%' : undefined, ...styles[variant], ...style,
      }}
    >
      {loading ? <><i className="ti ti-loader-2" style={{ animation: 'tn-spin 1s linear infinite' }} /> Saving…</> : children}
    </button>
  );
}

/* ──────────────────────────────────────────────────────────────
   Signature element: the catalog card.
   This is the ONE component that renders a product both in the
   grid (with seller controls) and inside the edit form as a
   live "what buyers will see" preview — so the admin tool and
   the storefront objective are finally the same visual object.
   ────────────────────────────────────────────────────────────── */

function PriceTag({ price, originalPrice, discount, symbol }) {
  const hasDiscount = Number(discount) > 0 && Number.isFinite(originalPrice) && originalPrice > price;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.15 }}>
      {hasDiscount && (
        <span style={{ fontSize: 11, color: 'var(--sv-dim)', textDecoration: 'line-through' }}>
          {symbol}{Number(originalPrice).toLocaleString()}
        </span>
      )}
      <span style={{ fontSize: 17, fontWeight: 700, fontFamily: 'var(--md-font-display)', color: 'var(--sv-money)' }}>
        {symbol}{Number.isFinite(price) ? price.toLocaleString() : '—'}
      </span>
    </div>
  );
}

function CatalogCard({ product, preview, onEdit, onToggle, onArchive, toggleLoading, archiveLoading }) {
  const symbol = getCurrencySymbol(product.sellerCurrency);
  const specsCount = Array.isArray(product.specs) ? product.specs.length : 0;
  const hasDiscount = Number(product.discount) > 0;

  return (
    <div style={{
      background: 'var(--sv-bg-card)', border: `1px solid ${preview ? 'var(--sv-border-bright)' : 'var(--sv-border)'}`,
      borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      boxShadow: 'var(--md-shadow-card)',
    }}>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: 'var(--sv-surface-soft)' }}>
        {product.images?.[0] ? (
          <img src={product.images[0]} alt={product.name || 'Product photo'} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--sv-dim)' }}>
            <i className="ti ti-photo" style={{ fontSize: 26 }} />
            <span style={{ fontSize: 11 }}>No photo yet</span>
          </div>
        )}

        <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="seller-product-category-badge" style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 100 }}>
            {product.category || 'Uncategorized'}
          </span>
          {hasDiscount && (
            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 100, background: 'var(--status-warning-bg)', border: '1px solid var(--status-warning-border)', color: 'var(--status-warning)' }}>
              -{product.discount}%
            </span>
          )}
        </div>

        <div style={{ position: 'absolute', top: 10, right: 10 }}>
          <StatusBadge isActive={product.isActive} isArchived={product.isArchived} small />
        </div>

        {!!product.stock && product.stock <= 5 && !product.isArchived && (
          <div style={{ position: 'absolute', bottom: 10, left: 10, fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 100, background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)', color: 'var(--status-danger)' }}>
            Only {product.stock} left
          </div>
        )}
      </div>

      <div style={{ padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <p style={{ fontSize: 14.5, fontWeight: 700, fontFamily: 'var(--md-font-display)', color: 'var(--sv-text)', margin: 0, lineHeight: 1.3 }}>
            {product.name || 'Untitled product'}
          </p>
          <PriceTag price={product.price} originalPrice={product.originalPrice} discount={product.discount} symbol={symbol} />
        </div>

        {product.description && (
          <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {product.description}
          </p>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--sv-accent)', background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', borderRadius: 8, padding: '6px 10px', width: 'fit-content' }}>
          <i className="ti ti-shield-check" style={{ fontSize: 14 }} />
          Escrow protected · {Number(product.escrowFee || 0)}% fee
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--sv-dim)', paddingTop: 2, borderTop: '1px solid var(--sv-border-dim)', marginTop: 2 }}>
          <span>Stock: {product.stock ?? '—'}</span>
          <span>Sales: {product.salesCount ?? 0}</span>
          <span>{specsCount} spec{specsCount === 1 ? '' : 's'}</span>
        </div>

        {!preview && (
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <Btn onClick={() => onEdit(product)} variant="secondary" style={{ flex: 1 }}>
              <i className="ti ti-pencil" style={{ fontSize: 14 }} /> Edit
            </Btn>
            <Btn onClick={() => onToggle(product)} loading={toggleLoading} variant={product.isActive ? 'ghost' : 'secondary'} style={{ flex: 1 }}>
              {product.isActive ? 'Hide' : 'Publish'}
            </Btn>
            <Btn onClick={() => onArchive(product)} loading={archiveLoading} variant="danger" style={{ width: 40, padding: 0 }}>
              <i className="ti ti-trash" style={{ fontSize: 14 }} />
            </Btn>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SellerProductsPage() {
  const { storeHubContext } = useAuth();
  const isStoreHubSeller = storeHubContext?.interface === 'seller';
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get('tab') || 'listings';
  const [products, setProducts] = useState([]);
  const [storeHubCatalog, setStoreHubCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [toggleId, setToggleId] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [archiveId, setArchiveId] = useState('');
  const [restoreId, setRestoreId] = useState('');

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true); setError('');
      const d = await sellerAPI.listProducts();
      setProducts(d.products ?? []);
    } catch (e) { setError(e.message ?? 'Failed to load products.'); }
    finally { setLoading(false); }
  }, []);

  const loadCatalog = useCallback(async () => {
    if (!isStoreHubSeller) return;
    try {
      const result = await authAPI.storeHubCatalog();
      setStoreHubCatalog(result.products ?? []);
    } catch (e) { setError(e.message ?? 'Business catalog could not be loaded.'); }
  }, [isStoreHubSeller]);

  useEffect(() => { loadProducts(); loadCatalog(); }, [loadCatalog, loadProducts]);

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (editId && products.length) {
      const p = products.find((x) => x.id === editId);
      if (p) {
        setEditingId(p.id); setForm(toFormProduct(p));
        setError(''); setSuccess('');
        setSearchParams({ tab: 'form' }, { replace: true });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [searchParams, products, setSearchParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? products.filter((p) => [p.name, p.category].filter(Boolean).some((v) => v.toLowerCase().includes(q))) : products;
  }, [products, search]);
  const active = useMemo(() => filtered.filter((p) => !p.isArchived), [filtered]);
  const archived = useMemo(() => filtered.filter((p) => p.isArchived), [filtered]);
  const lowStockCount = useMemo(() => active.filter((p) => (p.stock ?? 0) <= 5).length, [active]);

  const imgUrls = useMemo(() => lines(form.imagesText), [form.imagesText]);
  const sym = useMemo(() => getCurrencySymbol(form.sellerCurrency), [form.sellerCurrency]);
  const origNum = useMemo(() => { const n = parseFloat(form.originalPrice); return Number.isFinite(n) ? n : null; }, [form.originalPrice]);
  const discNum = useMemo(() => { if (form.discount === '' || form.discount == null) return null; const n = Number(form.discount); return Number.isInteger(n) ? n : null; }, [form.discount]);
  const calcedPrice = useMemo(() => origNum !== null ? calcPrice(origNum, discNum ?? 0) : NaN, [origNum, discNum]);
  const calcedPriceText = Number.isFinite(calcedPrice) ? String(calcedPrice) : '';
  const hasCustomCat = Boolean(form.category && !PRODUCT_CATEGORY_OPTIONS.includes(form.category));

  const previewProduct = useMemo(() => ({
    name: form.name, category: form.category, description: form.description,
    price: calcedPrice, originalPrice: origNum, discount: discNum,
    sellerCurrency: form.sellerCurrency, stock: Number(form.stock) || 0,
    escrowFee: form.escrowFee, images: imgUrls, specs: lines(form.specsText),
    isActive: form.isActive, isArchived: false, salesCount: 0,
  }), [form, calcedPrice, origNum, discNum, imgUrls]);

  function setF(patch) { setForm((p) => ({ ...p, ...patch })); }

  function resetForm() { setEditingId(''); setForm(EMPTY_FORM); }

  function handleEditProduct(p) {
    setEditingId(p.id); setForm(toFormProduct(p));
    setError(''); setSuccess('');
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
      description: form.description.trim(), price, originalPrice: origPrice, discount,
      stock, escrowFee, sellerCurrency: DEFAULT_CURRENCY, images: imgUrls,
      specs: lines(form.specsText).slice(0, 60), variants: lines(form.variantsText).slice(0, 60),
      isActive: form.isActive,
    };
    if (isStoreHubSeller && !editingId && !form.catalogProductId) { setError('Choose an active product from your business catalog. Ask your Manager to add it if it is missing.'); return; }
    if (isStoreHubSeller && form.catalogProductId) payload.catalogProductId = form.catalogProductId;
    try {
      setSaving(true); setError(''); setSuccess('');
      if (editingId) {
        const d = await sellerAPI.updateProduct(editingId, payload);
        setProducts((prev) => prev.map((x) => x.id === editingId ? d.product : x));
        setSuccess('Product updated.');
      } else {
        const d = await sellerAPI.createProduct(payload);
        setProducts((prev) => [d.product, ...prev]);
        setSuccess('Product created.');
      }
      resetForm();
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
    { id: 'listings', label: 'Listings', icon: 'ti-layout-grid', count: active.length },
    { id: 'form', label: editingId ? 'Edit product' : 'Add product', icon: editingId ? 'ti-pencil' : 'ti-plus' },
    { id: 'inventory', label: 'Inventory', icon: 'ti-box-seam' },
  ];

  return (
    <div className="tn" style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>
      <style>{THEME}</style>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--md-font-display)', fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--sv-text)' }}>Products</h1>
          <p style={{ fontSize: 13.5, color: 'var(--sv-muted)', margin: '4px 0 0' }}>
            Publish listings, keep stock accurate, and see exactly what buyers see before it goes live.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 12, padding: '8px 14px', minWidth: 84, textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--md-emerald)', fontFamily: 'var(--md-font-display)' }}>{active.length}</p>
            <p style={{ margin: 0, fontSize: 10.5, color: 'var(--sv-dim)' }}>LIVE</p>
          </div>
          <div style={{ background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 12, padding: '8px 14px', minWidth: 84, textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--md-amber)', fontFamily: 'var(--md-font-display)' }}>{lowStockCount}</p>
            <p style={{ margin: 0, fontSize: 10.5, color: 'var(--sv-dim)' }}>LOW STOCK</p>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 12, padding: 5, width: 'fit-content', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button
            key={t.id} type="button"
            onClick={() => { if (t.id === 'form' && !editingId) resetForm(); setSearchParams({ tab: t.id }); setError(''); setSuccess(''); }}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px', borderRadius: 9,
              fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--md-font-display)', border: 'none', cursor: 'pointer',
              background: activeTab === t.id ? 'var(--sv-accent-pale)' : 'transparent',
              color: activeTab === t.id ? 'var(--sv-accent)' : 'var(--sv-muted)',
            }}
          >
            <i className={`ti ${t.icon}`} style={{ fontSize: 15 }} /> {t.label}
            {typeof t.count === 'number' && (
              <span style={{ fontSize: 10.5, background: 'var(--sv-surface-soft)', padding: '1px 6px', borderRadius: 100 }}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8,
          background: error ? 'var(--status-danger-bg)' : 'var(--status-success-bg)',
          border: `1px solid ${error ? 'var(--status-danger-border)' : 'var(--status-success-border)'}`,
          color: error ? 'var(--status-danger)' : 'var(--status-success)',
        }}>
          <i className={`ti ${error ? 'ti-alert-circle' : 'ti-circle-check'}`} style={{ fontSize: 16 }} />
          {error || success}
        </div>
      )}

      {activeTab === 'listings' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ width: '100%', maxWidth: 320 }}>
            <div style={{ position: 'relative' }}>
              <i className="ti ti-search" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', fontSize: 15, color: 'var(--sv-dim)' }} />
              <input placeholder="Search your listings…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...T.input, paddingLeft: 36 }} />
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
              <i className="ti ti-loader-2" style={{ fontSize: 28, color: 'var(--sv-accent)', animation: 'tn-spin 1s linear infinite' }} />
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ ...T.card, padding: '48px 24px', textAlign: 'center' }}>
              <i className="ti ti-package" style={{ fontSize: 32, color: 'var(--sv-dim)' }} />
              <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--sv-text)', margin: '12px 0 4px', fontFamily: 'var(--md-font-display)' }}>
                {search ? 'No listings match your search' : 'Your storefront is empty'}
              </p>
              <p style={{ fontSize: 13, color: 'var(--sv-muted)', margin: '0 0 16px' }}>
                {search ? 'Try a different name or category.' : 'Add your first product and see exactly how buyers will find it.'}
              </p>
              {!search && (
                <Btn variant="primary" onClick={() => { resetForm(); setSearchParams({ tab: 'form' }); }} style={{ margin: '0 auto' }}>
                  <i className="ti ti-plus" style={{ fontSize: 14 }} /> Add product
                </Btn>
              )}
            </div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
                {active.map((p) => (
                  <CatalogCard
                    key={p.id} product={{ ...p, price: p.sellerPrice ?? p.price, originalPrice: p.sellerOriginalPrice }}
                    onEdit={handleEditProduct} onToggle={handleToggleActive} onArchive={handleArchive}
                    toggleLoading={toggleId === p.id} archiveLoading={archiveId === p.id}
                  />
                ))}
              </div>

              {archived.length > 0 && (
                <div style={{ ...T.card, marginTop: 6 }}>
                  <div style={{ padding: '12px 20px', fontSize: 12.5, fontWeight: 700, color: 'var(--status-warning)', background: 'var(--status-warning-bg)', borderBottom: '1px solid var(--sv-border-dim)', letterSpacing: '.03em' }}>
                    ARCHIVED — RESTORABLE WITHIN 30 DAYS
                  </div>
                  {archived.map((p, idx) => {
                    const days = archiveDaysLeft(p.archiveExpiresAt);
                    return (
                      <div key={p.id} style={{ padding: '14px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14, borderBottom: idx < archived.length - 1 ? '1px solid var(--sv-border-dim)' : 'none' }}>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 2px' }}>{p.name}</p>
                          <p style={{ fontSize: 12, color: days > 0 ? 'var(--md-amber)' : 'var(--sv-dim)', margin: 0 }}>
                            {days > 0 ? `${days} day(s) left` : 'Restore window expired'}
                          </p>
                        </div>
                        <Btn onClick={() => handleRestore(p)} loading={restoreId === p.id} variant="secondary" disabled={!p.canRestore}>
                          {p.canRestore ? 'Restore' : 'Expired'}
                        </Btn>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {activeTab === 'form' && (
        <section style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(260px, 1fr)', gap: 18, alignItems: 'flex-start' }}>
          <div style={T.card}>
            <div style={T.cardHeader}>
              <h2 style={{ fontFamily: 'var(--md-font-display)', fontSize: 15.5, fontWeight: 700, color: 'var(--sv-text)', margin: 0 }}>
                {editingId ? 'Edit product details' : 'New product listing'}
              </h2>
              {editingId && (
                <button type="button" onClick={resetForm} style={{ fontSize: 12, color: 'var(--sv-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
                  Cancel edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} style={T.cardBody}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                {isStoreHubSeller && !editingId ? <Field label="Business catalog product *">
                  <select required style={T.select} value={form.catalogProductId} onChange={(e) => {
                    const item = storeHubCatalog.find((catalogItem) => catalogItem.id === e.target.value);
                    setF({
                      catalogProductId: e.target.value, name: item?.name ?? '', category: item?.category ?? '',
                      description: item?.description ?? '', originalPrice: item?.original_price ?? '',
                      discount: item?.discount_percent ?? 0, stock: item?.stock_quantity ?? 0,
                      escrowFee: item?.escrow_fee_percent ?? 0, imagesText: (item?.images ?? []).join('\n'),
                      specsText: (item?.specifications ?? []).join('\n'), variantsText: (item?.variants ?? []).join('\n'),
                    });
                  }}>
                    <option value="">Choose an active catalog product</option>
                    {[...new Set(storeHubCatalog.map((item) => item.category))].sort().map((category) => (
                      <optgroup key={category} label={`${category} (${storeHubCatalog.filter((item) => item.category === category).length})`}>
                        {storeHubCatalog.filter((item) => item.category === category).map((item) => (
                          <option key={item.id} value={item.id}>{item.sku} · {item.name} · Stock {item.stock_quantity}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {!storeHubCatalog.length && <span style={{ fontSize: 11, color: 'var(--sv-muted)' }}>No active products are available. Ask your Manager to add one to the business catalog.</span>}
                </Field> : isStoreHubSeller ? <Field label="Business catalog product">
                  <div style={{ ...T.input, minHeight: 40, display: 'flex', alignItems: 'center', opacity: .8 }}>
                    {form.catalogSku ? `${form.catalogSku} · ` : ''}{form.name}
                  </div>
                </Field> : <Field label="Product name *">
                  <input required style={T.input} placeholder="e.g. Oak dining chair" value={form.name} onChange={(e) => setF({ name: e.target.value })} />
                </Field>}
                {!isStoreHubSeller && <Field label="Category">
                  <select style={T.select} value={form.category} onChange={(e) => setF({ category: e.target.value })}>
                    {hasCustomCat && <option value={form.category}>{form.category}</option>}
                    {PRODUCT_CATEGORY_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.options.map((c) => <option key={c} value={c}>{c}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </Field>}
              </div>

              {!isStoreHubSeller && <Field label="Description">
                <textarea style={{ ...T.textarea, minHeight: 90 }} placeholder="What makes this worth buying?" value={form.description} onChange={(e) => setF({ description: e.target.value })} />
              </Field>}
              {isStoreHubSeller && (form.name || editingId) && <p style={{ margin: 0, fontSize: 12, color: 'var(--sv-muted)' }}>Catalog identity: <strong>{form.name}</strong>{form.category ? ` · ${form.category}` : ''}. Product identity is controlled by your business catalog.</p>}

              {!isStoreHubSeller && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
                <Field label="Marketplace currency">
                  <input id="seller-marketplace-currency" style={{ ...T.input, opacity: .7, cursor: 'not-allowed' }} value="PHP" readOnly aria-describedby="seller-marketplace-currency-help" />
                  <span id="seller-marketplace-currency-help" style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'var(--sv-dim)' }}>Home Essential & Tools Portal uses PHP for this Davao City marketplace.</span>
                </Field>
                <Field label={`Original price (${sym})`}>
                  <input type="number" min="0" step="0.01" style={T.input} value={form.originalPrice} onChange={(e) => setF({ originalPrice: e.target.value })} />
                </Field>
                <Field label="Discount %">
                  <input type="number" min="0" max="100" step="1" style={T.input} value={form.discount} onChange={(e) => setF({ discount: e.target.value })} />
                </Field>
                <Field label={`Final price (${sym})`}>
                  <input type="number" style={{ ...T.input, opacity: .7, cursor: 'not-allowed' }} value={calcedPriceText} readOnly />
                </Field>
                <Field label="Stock">
                  <input type="number" min="0" step="1" style={T.input} value={form.stock} onChange={(e) => setF({ stock: e.target.value })} />
                </Field>
                <Field label="Escrow fee %">
                  <input type="number" min="0" step="0.01" style={T.input} value={form.escrowFee} onChange={(e) => setF({ escrowFee: e.target.value })} />
                </Field>
              </div>}

              {!isStoreHubSeller && <div style={{ border: '1px solid var(--sv-border-dim)', borderRadius: 12, background: 'var(--sv-surface-soft)', padding: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--sv-text)', margin: '0 0 2px' }}>Photos</p>
                    <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>{imgUrls.length} / {MAX_PHOTOS} attached</p>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 13px', borderRadius: 9, background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', color: 'var(--sv-accent)', fontSize: 12.5, fontWeight: 700, cursor: uploadingImages ? 'not-allowed' : 'pointer', opacity: uploadingImages ? .7 : 1 }}>
                    <input type="file" accept="image/*" multiple disabled={uploadingImages || imgUrls.length >= MAX_PHOTOS} onChange={handleUploadPhotos} style={{ display: 'none' }} />
                    {uploadingImages ? 'Uploading…' : 'Add photos'}
                  </label>
                </div>

                {imgUrls.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))', gap: 8, marginBottom: 12 }}>
                    {imgUrls.map((url, i) => (
                      <div key={`${url}-${i}`} style={{ position: 'relative', border: '1px solid var(--sv-border-dim)', borderRadius: 8, overflow: 'hidden', background: 'var(--sv-surface)' }}>
                        <img src={url} alt={`Product ${i + 1}`} style={{ width: '100%', height: 72, objectFit: 'cover', display: 'block' }} />
                        <button type="button" onClick={() => setF({ imagesText: imgUrls.filter((u) => u !== url).join('\n') })} aria-label="Remove photo" style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', border: 'none', background: 'rgba(10,15,13,.75)', color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <i className="ti ti-x" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', marginBottom: 12 }}>No photos yet — listings with photos sell faster.</p>
                )}

                <Field label="Image URLs (optional, one per line)">
                  <textarea style={{ ...T.textarea, minHeight: 60 }} value={form.imagesText} onChange={(e) => setF({ imagesText: e.target.value })} />
                </Field>
              </div>}

              {!isStoreHubSeller && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <Field label="Specifications (one per line)">
                  <textarea style={{ ...T.textarea, minHeight: 100 }} placeholder={'Material: Aluminum\nColor: Black\nWeight: 1.2 kg'} value={form.specsText} onChange={(e) => setF({ specsText: e.target.value })} />
                </Field>
                <Field label="Variants (one per line)">
                  <textarea style={{ ...T.textarea, minHeight: 100 }} placeholder={'Black / 128GB\nSilver / 256GB'} value={form.variantsText} onChange={(e) => setF({ variantsText: e.target.value })} />
                </Field>
              </div>}

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '11px 15px', borderRadius: 10, background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)', width: 'fit-content' }}>
                <input type="checkbox" checked={form.isActive} onChange={(e) => setF({ isActive: e.target.checked })} style={{ accentColor: 'var(--sv-accent)', width: 15, height: 15 }} />
                <span style={{ fontSize: 13, color: 'var(--sv-muted)' }}>Publish as active listing</span>
                <StatusBadge isActive={form.isActive} />
              </label>

              <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
                <Btn onClick={handleSubmit} loading={saving} variant="primary">
                  {editingId ? 'Update product' : 'Create product'}
                </Btn>
                {editingId && <Btn onClick={resetForm} variant="ghost">Cancel</Btn>}
              </div>
            </form>
          </div>

          <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--sv-label-color)', letterSpacing: '.05em', textTransform: 'uppercase', margin: '0 2px' }}>
              <i className="ti ti-eye" style={{ fontSize: 13, verticalAlign: -2, marginRight: 5 }} />
              What buyers will see
            </p>
            <CatalogCard product={previewProduct} preview />
          </div>
        </section>
      )}

      {activeTab === 'inventory' && <SellerInventoryPage />}
    </div>
  );
}
