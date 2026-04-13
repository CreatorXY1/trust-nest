import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Input, { Select, Textarea } from '../../components/ui/Input';
import Spinner from '../../components/ui/Spinner';
import { useAuth } from '../../context/AuthContext';
import { CURRENCY_OPTIONS } from '../../constants/countryCurrency';
import { PRODUCT_CATEGORY_GROUPS, PRODUCT_CATEGORY_OPTIONS } from '../../constants/productCategories';
import { resellerAPI } from '../../services/api';
import { currency } from '../../utils/formatters';

const DEFAULT_CATEGORY = PRODUCT_CATEGORY_OPTIONS[0] ?? 'Other > Other';
const DEFAULT_CURRENCY = 'USD';
const RESELLER_CONDITION_OPTIONS = [
  'Like New',
  'Very Good',
  'Good',
  'Fair',
  'For Parts',
];
const EMPTY_FORM = {
  name: '', category: DEFAULT_CATEGORY, description: '',
  price: '', originalPrice: '', discount: '', stock: '', escrowFee: '2.5',
  sellerCurrency: DEFAULT_CURRENCY,
  conditionNote: RESELLER_CONDITION_OPTIONS[2],
  imagesText: '', specsText: '', variantsText: '', isActive: true,
};
const MAX_PRODUCT_IMAGES = 15;

function normalizeCurrencyCode(value) {
  const code = String(value ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : DEFAULT_CURRENCY;
}

function getCurrencySymbol(codeRaw) {
  const code = normalizeCurrencyCode(codeRaw);
  try {
    const parts = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    return parts.find((item) => item.type === 'currency')?.value ?? code;
  } catch {
    return code;
  }
}

function normalizeLines(value = '') {
  return value.split('\n').map((l) => l.trim()).filter(Boolean);
}

function mergeImageUrls(existingUrls = [], nextUrls = []) {
  return Array.from(new Set([...existingUrls, ...nextUrls])).slice(0, MAX_PRODUCT_IMAGES);
}

function toTextAreaValue(value) {
  if (!value) return '';
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') {
          const [key, val] = Object.entries(entry)[0] ?? [];
          if (!key) return '';
          return `${key}: ${String(val ?? '').trim()}`.trim();
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return String(value);
}

function parseTextEntries(raw = '') {
  return normalizeLines(raw).slice(0, 60);
}

function toFormProduct(p) {
  return {
    name: p.name ?? '', category: p.category ?? DEFAULT_CATEGORY,
    description: p.description ?? '',
    price: String(p.sellerPrice ?? p.price ?? ''),
    originalPrice: p.sellerOriginalPrice == null ? '' : String(p.sellerOriginalPrice),
    discount: p.discount == null ? '' : String(p.discount),
    stock: String(p.stock ?? ''), escrowFee: String(p.escrowFee ?? 2.5),
    sellerCurrency: normalizeCurrencyCode(p.sellerCurrency ?? DEFAULT_CURRENCY),
    conditionNote: p.conditionNote ?? RESELLER_CONDITION_OPTIONS[2],
    imagesText: Array.isArray(p.images) ? p.images.join('\n') : '',
    specsText: toTextAreaValue(p.specs),
    variantsText: toTextAreaValue(p.variants),
    isActive: Boolean(p.isActive),
  };
}

function getArchiveDaysLeft(archiveExpiresAt) {
  if (!archiveExpiresAt) return 0;
  const expiresMs = new Date(archiveExpiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return 0;
  const remaining = expiresMs - Date.now();
  if (remaining <= 0) return 0;
  return Math.ceil(remaining / (24 * 60 * 60 * 1000));
}

/* Shared field wrapper */
function FieldLabel({ children, label }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--sv-muted)', letterSpacing: '0.03em' }}>{label}</span>
      {children}
    </label>
  );
}

export default function ResellerProductsPage({ viewMode = 'form' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const preferredCurrency = normalizeCurrencyCode(user?.preferred_currency ?? DEFAULT_CURRENCY);
  const isListingsMode = viewMode === 'listings';
  const editProductIdFromQuery = searchParams.get('edit') ?? '';
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, sellerCurrency: preferredCurrency }));
  const [saving, setSaving] = useState(false);
  const [toggleLoadingId, setToggleLoadingId] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [archiveLoadingId, setArchiveLoadingId] = useState('');
  const [restoreLoadingId, setRestoreLoadingId] = useState('');

  useEffect(() => {
    let ignore = false;
    async function loadProducts() {
      try {
        setLoading(true); setError('');
        const data = await resellerAPI.listProducts();
        if (ignore) return;
        setProducts(data.products ?? []);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load reseller products.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    loadProducts();
    return () => { ignore = true; };
  }, []);

  useEffect(() => {
    if (isListingsMode) return;
    if (!editProductIdFromQuery) return;
    if (!products.length) return;
    const target = products.find((item) => item.id === editProductIdFromQuery);
    if (!target) return;

    setEditingId(target.id);
    setForm(toFormProduct(target));
    setError('');
    setSuccess('');
    const nextParams = new URLSearchParams(window.location.search);
    nextParams.delete('edit');
    setSearchParams(nextParams, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [editProductIdFromQuery, isListingsMode, products, setSearchParams]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => [p.name, p.category].filter(Boolean).some((v) => v.toLowerCase().includes(q)));
  }, [products, search]);
  const activeProducts = useMemo(
    () => filteredProducts.filter((product) => !product.isArchived),
    [filteredProducts]
  );
  const archivedProducts = useMemo(
    () => filteredProducts.filter((product) => product.isArchived),
    [filteredProducts]
  );

  const imageUrls = useMemo(() => normalizeLines(form.imagesText), [form.imagesText]);
  const hasCustomCategory = Boolean(form.category && !PRODUCT_CATEGORY_OPTIONS.includes(form.category));
  const currencySymbol = useMemo(() => getCurrencySymbol(form.sellerCurrency), [form.sellerCurrency]);

  function handleEditProduct(product) {
    if (isListingsMode) {
      navigate(`/reseller/products?edit=${encodeURIComponent(product.id)}`);
      return;
    }
    setEditingId(product.id);
    setForm(toFormProduct(product));
    setError(''); setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setEditingId('');
    setForm({ ...EMPTY_FORM, sellerCurrency: preferredCurrency });
  }

  function setImageUrls(nextUrls) {
    setForm((prev) => ({ ...prev, imagesText: nextUrls.join('\n') }));
  }

  function handleRemoveImage(url) {
    setError('');
    setSuccess('');
    setImageUrls(imageUrls.filter((item) => item !== url));
  }

  async function handleUploadPhotos(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;

    const remainingSlots = MAX_PRODUCT_IMAGES - imageUrls.length;
    if (remainingSlots <= 0) {
      setError(`You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.`);
      return;
    }
    if (files.length > remainingSlots) {
      setError(`You can add ${remainingSlots} more photo(s) only.`);
      return;
    }

    const invalid = files.find((file) => !String(file.type).startsWith('image/'));
    if (invalid) {
      setError('Only image files are allowed for listing photos.');
      return;
    }

    try {
      setUploadingImages(true);
      setError('');
      setSuccess('');
      const data = await resellerAPI.uploadProductPhotos(files);
      const uploadedUrls = Array.isArray(data?.urls) ? data.urls : [];
      if (!uploadedUrls.length) {
        setError('No photos were uploaded.');
        return;
      }
      setForm((prev) => {
        const existing = normalizeLines(prev.imagesText);
        const merged = mergeImageUrls(existing, uploadedUrls);
        return { ...prev, imagesText: merged.join('\n') };
      });
      setSuccess(`${uploadedUrls.length} photo(s) uploaded.`);
    } catch (err) {
      setError(err.message ?? 'Failed to upload photos.');
    } finally {
      setUploadingImages(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.name.trim()) { setError('Product name is required.'); return; }
    const specs = parseTextEntries(form.specsText);
    const variants = parseTextEntries(form.variantsText);

    const payload = {
      name: form.name.trim(), category: form.category.trim() || DEFAULT_CATEGORY,
      description: form.description.trim(),
      price: Number(form.price),
      originalPrice: form.originalPrice === '' ? null : Number(form.originalPrice),
      discount: form.discount === '' ? null : Number(form.discount),
      stock: Number(form.stock), escrowFee: Number(form.escrowFee),
      sellerCurrency: normalizeCurrencyCode(form.sellerCurrency),
      conditionNote: String(form.conditionNote ?? '').trim(),
      images: imageUrls, specs, variants,
      isActive: form.isActive,
    };

    if (!payload.sellerCurrency) { setError('Listing currency is required.'); return; }
    if (!payload.conditionNote) { setError('Condition is required for reseller listings.'); return; }
    if (!Number.isFinite(payload.price) || payload.price < 0) { setError('Price must be a non-negative number.'); return; }
    if (!Number.isInteger(payload.stock) || payload.stock < 0) { setError('Stock must be a non-negative integer.'); return; }
    if (payload.images.length > MAX_PRODUCT_IMAGES) {
      setError(`You can upload up to ${MAX_PRODUCT_IMAGES} photos per listing.`);
      return;
    }

    try {
      setSaving(true); setError(''); setSuccess('');
      if (editingId) {
        const data = await resellerAPI.updateProduct(editingId, payload);
        setProducts((prev) => prev.map((item) => item.id === editingId ? data.product : item));
        setSuccess('Product updated successfully.');
      } else {
        const data = await resellerAPI.createProduct(payload);
        setProducts((prev) => [data.product, ...prev]);
        setSuccess('Product created successfully.');
      }
      resetForm();
    } catch (err) {
      setError(err.message ?? 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(product) {
    try {
      setToggleLoadingId(product.id);
      const data = await resellerAPI.setProductActive(product.id, !product.isActive);
      setProducts((prev) => prev.map((item) => item.id === product.id ? data.product : item));
    } catch (err) {
      setError(err.message ?? 'Failed to update product visibility.');
    } finally {
      setToggleLoadingId('');
    }
  }

  async function handleArchiveProduct(product) {
    const confirmed = window.confirm(
      'Archive this product now? You can restore it within 30 days before it is deleted permanently.'
    );
    if (!confirmed) return;

    try {
      setArchiveLoadingId(product.id);
      setError('');
      setSuccess('');
      const data = await resellerAPI.archiveProduct(product.id);
      setProducts((prev) => prev.map((item) => (item.id === product.id ? data.product : item)));
      if (editingId === product.id) {
        resetForm();
      }
      setSuccess(data.message ?? 'Product archived successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to archive product.');
    } finally {
      setArchiveLoadingId('');
    }
  }

  async function handleRestoreProduct(product) {
    try {
      setRestoreLoadingId(product.id);
      setError('');
      setSuccess('');
      const data = await resellerAPI.restoreProduct(product.id);
      setProducts((prev) => prev.map((item) => (item.id === product.id ? data.product : item)));
      setSuccess(data.message ?? 'Product restored successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to restore product.');
    } finally {
      setRestoreLoadingId('');
    }
  }

  const sectionStyle = {
    borderRadius: 18,
    background: 'var(--sv-surface)',
    border: '1px solid var(--sv-border)',
    overflow: 'hidden',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 32 }}>

      {/* Header */}
      <div>
        <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: 'clamp(1.35rem, 5.5vw, 1.75rem)', fontWeight: 800, color: 'var(--sv-text)', letterSpacing: '-0.02em', marginBottom: 4 }}>
          {isListingsMode ? 'Reseller Listings' : 'Add Reseller Product'}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)' }}>
          {isListingsMode
            ? 'Manage, edit, hide, archive, and restore your used-item listings.'
            : 'Create and publish a used-item listing for your shop.'}
        </p>
      </div>

      {/* Alert */}
      {(error || success) && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, fontSize: 13.5,
          background: error ? 'rgba(239,68,68,0.08)' : 'rgba(34,197,94,0.08)',
          border: `1px solid ${error ? 'rgba(239,68,68,0.25)' : 'rgba(34,197,94,0.25)'}`,
          color: error ? '#b91c1c' : '#15803d',
        }}>
          {error || success}
        </div>
      )}

      {/* -- Product Form -- */}
      {!isListingsMode && (
        <section style={sectionStyle}>
          {/* Form header */}
          <div style={{
            padding: '16px 22px',
            borderBottom: '1px solid var(--sv-border-dim)',
            background: 'var(--sv-surface-soft)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 9,
                background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-accent)',
              }}>
                {editingId ? <EditIcon /> : <PlusIcon />}
              </div>
              <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: 17, fontWeight: 700, color: 'var(--sv-text)' }}>
                {editingId ? 'Edit Product' : 'Add New Product'}
              </h2>
            </div>
            {editingId && (
              <button
                type="button" onClick={resetForm}
                style={{ fontSize: 12.5, color: 'var(--sv-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                Cancel edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <Input label="Product Name" required value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
              <Select
                label="Category"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
              >
                {hasCustomCategory && (
                  <option value={form.category}>{form.category}</option>
                )}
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
            </div>

            <Textarea label="Description" value={form.description} rows={3}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
              <Select
                label="Listing Currency"
                value={form.sellerCurrency}
                onChange={(e) => setForm((p) => ({ ...p, sellerCurrency: e.target.value }))}
              >
                {CURRENCY_OPTIONS.map((entry) => (
                  <option key={entry.code} value={entry.code}>
                    {entry.code} - {entry.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Item Condition"
                value={form.conditionNote}
                onChange={(e) => setForm((p) => ({ ...p, conditionNote: e.target.value }))}
              >
                {RESELLER_CONDITION_OPTIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </Select>
              <Input type="number" min="0" step="0.01" label="Price" prefix={currencySymbol} value={form.price}
                onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))} />
              <Input type="number" min="0" step="0.01" label="Original Price" prefix={currencySymbol} value={form.originalPrice}
                onChange={(e) => setForm((p) => ({ ...p, originalPrice: e.target.value }))} />
              <Input type="number" min="0" max="100" step="1" label="Discount %" value={form.discount}
                onChange={(e) => setForm((p) => ({ ...p, discount: e.target.value }))} />
              <Input type="number" min="0" step="1" label="Stock" value={form.stock}
                onChange={(e) => setForm((p) => ({ ...p, stock: e.target.value }))} />
              <Input type="number" min="0" step="0.01" label="Escrow Fee %" value={form.escrowFee}
                onChange={(e) => setForm((p) => ({ ...p, escrowFee: e.target.value }))} />
            </div>

            <div style={{
              border: '1px solid var(--sv-border-dim)',
              borderRadius: 12,
              background: 'var(--sv-surface-soft)',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <p style={{ fontSize: 13, color: 'var(--sv-text)', fontWeight: 600, marginBottom: 2 }}>Product Photos</p>
                  <p style={{ fontSize: 12, color: 'var(--sv-muted)' }}>
                    {imageUrls.length} / {MAX_PRODUCT_IMAGES} photos attached
                  </p>
                </div>
                <label style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--sv-accent-pale)',
                  border: '1px solid var(--sv-border-bright)',
                  color: 'var(--sv-accent)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: uploadingImages ? 'not-allowed' : 'pointer',
                  opacity: uploadingImages ? 0.7 : 1,
                }}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingImages || imageUrls.length >= MAX_PRODUCT_IMAGES}
                    onChange={handleUploadPhotos}
                    style={{ display: 'none' }}
                  />
                  {uploadingImages ? 'Uploading...' : 'Add Photo Files'}
                </label>
              </div>

              <p style={{ fontSize: 11.5, color: 'var(--sv-dim)' }}>
                Upload JPG, PNG, WEBP, or GIF. Max 15 photos per listing.
              </p>

              {imageUrls.length > 0 ? (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                  gap: 10,
                }}>
                  {imageUrls.map((imageUrl, index) => (
                    <div
                      key={`${imageUrl}-${index}`}
                      style={{
                        border: '1px solid var(--sv-border-dim)',
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: 'var(--sv-surface)',
                      }}
                    >
                      <img
                        src={imageUrl}
                        alt={`Product ${index + 1}`}
                        style={{ width: '100%', height: 90, objectFit: 'cover', display: 'block' }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(imageUrl)}
                        style={{
                          width: '100%',
                          border: 'none',
                          borderTop: '1px solid var(--sv-border-dim)',
                          background: 'rgba(185,28,28,0.08)',
                          color: 'var(--sv-danger)',
                          fontSize: 11.5,
                          padding: '6px 0',
                          cursor: 'pointer',
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: 12.5, color: 'var(--sv-muted)' }}>
                  No photos uploaded yet.
                </p>
              )}

              <Textarea
                label="Image URLs (optional, one per line)"
                value={form.imagesText}
                rows={3}
                onChange={(e) => setForm((p) => ({ ...p, imagesText: e.target.value }))}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              <Textarea
                label="Specifications (text, one per line)"
                value={form.specsText}
                rows={6}
                placeholder={'Usage Time: 8 months\nBattery Health: 91%\nIssue: Minor scratches'}
                onChange={(e) => setForm((p) => ({ ...p, specsText: e.target.value }))}
              />
              <Textarea
                label="Variants (text, one per line)"
                value={form.variantsText}
                rows={6}
                placeholder={'With original box\nWith charger\nNo earphones included'}
                onChange={(e) => setForm((p) => ({ ...p, variantsText: e.target.value }))}
              />
            </div>

            {/* Active toggle */}
            <label style={{
              display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
              padding: '12px 16px', borderRadius: 10,
              background: 'var(--sv-surface-soft)', border: '1px solid var(--sv-border-dim)',
              width: 'fit-content',
            }}>
              <input
                type="checkbox" checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                style={{ accentColor: 'var(--sv-accent)', width: 15, height: 15 }}
              />
              <span style={{ fontSize: 13.5, color: 'var(--sv-muted)' }}>
                Publish as active listing
              </span>
              <span style={{
                fontSize: 11, padding: '2px 8px', borderRadius: 100, fontWeight: 600,
                background: form.isActive ? 'rgba(34,197,94,0.1)' : 'rgba(100,116,139,0.12)',
                color: form.isActive ? '#4ade80' : 'var(--sv-muted)',
                border: `1px solid ${form.isActive ? 'rgba(34,197,94,0.25)' : 'var(--sv-border-dim)'}`,
              }}>
                {form.isActive ? 'LIVE' : 'HIDDEN'}
              </span>
            </label>

            <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
              <Button type="submit" loading={saving} className="seller-btn-primary">
                {editingId ? 'Update Product' : 'Create Product'}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" className="seller-btn-ghost" onClick={resetForm}>
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* -- Product Listings -- */}
      {isListingsMode && (
        <section style={sectionStyle}>
          {/* Listing header */}
          <div style={{
            padding: '16px 22px',
            borderBottom: '1px solid var(--sv-border-dim)',
            background: 'var(--sv-surface-soft)',
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 9,
                background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-accent)',
              }}>
                <ListIcon />
              </div>
              <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: 17, fontWeight: 700, color: 'var(--sv-text)' }}>
                Your Listings
              </h2>
              {!loading && (
                <span style={{
                  fontSize: 12, padding: '2px 9px', borderRadius: 100,
                  background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)',
                  color: 'var(--sv-accent)', fontWeight: 600,
                }}>
                  {activeProducts.length} live
                </span>
              )}
              {!loading && archivedProducts.length > 0 && (
                <span style={{
                  fontSize: 12, padding: '2px 9px', borderRadius: 100,
                  background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.28)',
                  color: '#fbbf24', fontWeight: 600,
                }}>
                  {archivedProducts.length} archived
                </span>
              )}
            </div>
            <div style={{ width: '100%', maxWidth: 240 }}>
              <Input
                placeholder="Search by name or category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 32, display: 'flex', justifyContent: 'center' }}>
              <Spinner />
            </div>
          ) : filteredProducts.length === 0 ? (
            <div style={{ padding: '28px 22px', textAlign: 'center', fontSize: 14, color: 'var(--sv-muted)' }}>
              {search
                ? 'No products match your search.'
                : (isListingsMode
                  ? 'No listings yet. Add your first product from the Add Product tab.'
                  : 'No products yet. Create your first listing above.')}
            </div>
          ) : (
            <div>
              {activeProducts.length === 0 ? (
                <div style={{ padding: '18px 22px', fontSize: 13, color: 'var(--sv-muted)' }}>
                  No active listings match your search.
                </div>
              ) : (
                activeProducts.map((product, idx) => (
                  <div
                    key={product.id}
                    style={{
                      padding: '16px 22px',
                      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16,
                      borderBottom: idx < activeProducts.length - 1 ? '1px solid var(--sv-border-dim)' : 'none',
                      transition: 'background 0.15s',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--sv-surface-soft)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <div style={{ width: 64, height: 64, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)' }}>
                      {product.images?.[0] ? (
                        <img src={product.images[0]} alt={product.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10.5, color: 'var(--sv-dim)' }}>
                          No Photo
                        </div>
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                        <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--sv-text)', fontFamily: 'Syne, sans-serif' }}>
                          {product.name}
                        </p>
                        <Badge color={product.isActive ? 'green' : 'gray'}>
                          {product.isActive ? 'Active' : 'Hidden'}
                        </Badge>
                        {product.stock <= 5 && (
                          <span style={{
                            fontSize: 11, padding: '2px 8px', borderRadius: 100,
                            background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.28)',
                            color: '#fbbf24', fontWeight: 600,
                          }}>
                            LOW STOCK
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)', marginBottom: 3 }}>{product.category}</p>
                      {product.conditionNote && (
                        <p style={{ fontSize: 12, color: 'var(--sv-accent)', marginBottom: 3 }}>
                          Condition: {product.conditionNote}
                        </p>
                      )}
                      <p style={{ fontSize: 13, color: 'var(--sv-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 380 }}>
                        {product.description || 'No description provided.'}
                      </p>
                    </div>

                    <div style={{ textAlign: 'right', minWidth: 120 }}>
                      <p style={{ fontSize: 17, color: 'var(--sv-money)', fontWeight: 700, fontFamily: 'Syne, sans-serif', letterSpacing: '-0.01em' }}>
                        {currency(product.sellerPrice ?? product.price, product.sellerCurrency ?? DEFAULT_CURRENCY)}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)', marginTop: 2 }}>Stock: {product.stock}</p>
                      <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>Sales: {product.salesCount ?? 0}</p>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', justifyContent: 'flex-end' }}>
                      <Button type="button" size="sm" variant="secondary" className="seller-btn-secondary w-full sm:w-auto" onClick={() => handleEditProduct(product)}>
                        Edit
                      </Button>
                      <Button
                        type="button" size="sm"
                        className={`${product.isActive ? 'seller-btn-ghost' : 'seller-btn-secondary'} w-full sm:w-auto`}
                        loading={toggleLoadingId === product.id}
                        onClick={() => handleToggleActive(product)}
                      >
                        {product.isActive ? 'Hide' : 'Publish'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        className="w-full sm:w-auto"
                        loading={archiveLoadingId === product.id}
                        onClick={() => handleArchiveProduct(product)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}

              {archivedProducts.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(245,158,11,0.2)', marginTop: 2 }}>
                  <div style={{
                    padding: '14px 22px',
                    fontSize: 13,
                    color: '#fbbf24',
                    background: 'rgba(245,158,11,0.08)',
                    borderBottom: '1px solid rgba(245,158,11,0.18)',
                    fontWeight: 600,
                  }}>
                    Archived Listings (restorable within 30 days)
                  </div>
                  {archivedProducts.map((product, idx) => {
                    const daysLeft = getArchiveDaysLeft(product.archiveExpiresAt);
                    return (
                      <div
                        key={product.id}
                        style={{
                          padding: '16px 22px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 16,
                          borderBottom: idx < archivedProducts.length - 1 ? '1px solid rgba(245,158,11,0.12)' : 'none',
                          background: 'rgba(245,158,11,0.03)',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--sv-text)', fontFamily: 'Syne, sans-serif', marginBottom: 4 }}>
                            {product.name}
                          </p>
                          <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>{product.category}</p>
                          <p style={{ fontSize: 12.5, color: daysLeft > 0 ? '#fbbf24' : '#f87171', marginTop: 4 }}>
                            {daysLeft > 0
                              ? `${daysLeft} day(s) left before permanent deletion`
                              : 'Restore window expired'}
                          </p>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="seller-btn-secondary w-full sm:w-auto"
                            loading={restoreLoadingId === product.id}
                            onClick={() => handleRestoreProduct(product)}
                            disabled={!product.canRestore}
                          >
                            {product.canRestore ? 'Restore' : 'Expired'}
                          </Button>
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
    </div>
  );
}

/* Icons */
function PlusIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>; }
function EditIcon() { return <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>; }
function ListIcon() { return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>; }

