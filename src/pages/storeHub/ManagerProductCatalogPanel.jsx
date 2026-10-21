import { useCallback, useEffect, useState } from 'react';
import { authAPI } from '../../services/api';
import { PRODUCT_CATEGORY_OPTIONS, normalizeProductCategory } from '../../constants/productCategories';

const EMPTY = { sku: '', name: '', category: '', description: '', barcode: '', gtin: '', stockQuantity: 0, originalPrice: '', discountPercent: 0, finalPrice: '', specificationsText: '', variantsText: '' };

function calculateFinalPrice(originalPrice, discountPercent) {
  if (originalPrice === '' || originalPrice == null) return '';
  const original = Number(originalPrice);
  const discount = discountPercent === '' || discountPercent == null ? 0 : Number(discountPercent);
  if (!Number.isFinite(original) || original < 0 || !Number.isInteger(discount) || discount < 0 || discount > 100) return '';
  return String(Math.round(original * (100 - discount)) / 100);
}

export default function ManagerProductCatalogPanel() {
  const [products, setProducts] = useState([]);
  const [escrowFeePercent, setEscrowFeePercent] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [imageFiles, setImageFiles] = useState([]);
  const [editingId, setEditingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const [result, feePolicy] = await Promise.all([authAPI.storeHubCatalog(true), authAPI.storeHubCatalogFeePolicy()]);
    setProducts(result.products ?? []);
    setEscrowFeePercent(Number(feePolicy.policy.fee_percent));
  }, []);

  useEffect(() => { refresh().catch((failure) => setError(failure.message || 'Catalog could not be loaded.')); }, [refresh]);

  function edit(product) {
    setEditingId(product.id);
    setForm({ ...EMPTY, sku: product.sku ?? '', name: product.name ?? '', category: normalizeProductCategory(product.category), description: product.description ?? '', barcode: product.barcode ?? '', gtin: product.gtin ?? '', stockQuantity: product.stock_quantity ?? 0, originalPrice: product.original_price ?? '', discountPercent: product.discount_percent ?? 0, finalPrice: product.final_price ?? '', specificationsText: (product.specifications ?? []).join('\n'), variantsText: (product.variants ?? []).join('\n') });
    setError(''); setMessage('');
  }

  function reset() { setEditingId(''); setForm(EMPTY); setImageFiles([]); }

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const payload = { ...form, sku: form.sku.trim(), name: form.name.trim(), category: form.category.trim(), description: form.description.trim(), barcode: form.barcode.trim() || null, gtin: form.gtin.trim() || null, stockQuantity: Number(form.stockQuantity), originalPrice: form.originalPrice === '' ? null : Number(form.originalPrice), discountPercent: Number(form.discountPercent), finalPrice: calculateFinalPrice(form.originalPrice, form.discountPercent) === '' ? null : Number(calculateFinalPrice(form.originalPrice, form.discountPercent)), specifications: form.specificationsText.split('\n').map((value) => value.trim()).filter(Boolean), variants: form.variantsText.split('\n').map((value) => value.trim()).filter(Boolean) };
    try {
      if (editingId) await authAPI.updateStoreHubCatalogProduct(editingId, payload);
      else {
        const body = new FormData();
        body.append('product', JSON.stringify(payload));
        imageFiles.forEach((file) => body.append('images', file));
        await authAPI.createStoreHubCatalogProduct(body);
      }
      reset(); setMessage(editingId ? 'Catalog product updated.' : 'Catalog product created.'); await refresh();
    } catch (failure) { setError(failure.message || 'Catalog product could not be saved.'); }
    finally { setBusy(false); }
  }

  async function toggle(product) {
    setError(''); setMessage('');
    try { await authAPI.setStoreHubCatalogProductStatus(product.id, product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'); await refresh(); }
    catch (failure) { setError(failure.message || 'Catalog status could not be changed.'); }
  }

  async function uploadImages(productId, files) {
    if (!files?.length) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const body = new FormData();
      [...files].slice(0, 15).forEach((file) => body.append('images', file));
      await authAPI.uploadStoreHubCatalogImages(productId, body);
      setMessage('Catalog images uploaded.'); await refresh();
    } catch (failure) { setError(failure.message || 'Catalog images could not be uploaded.'); }
    finally { setBusy(false); }
  }

  const input = 'min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm';
  return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="manager-catalog-title">
    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Manager controls</p>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="manager-catalog-title" className="mt-1 text-xl font-bold text-slate-900">Business product catalog</h2>
      <button type="button" onClick={() => refresh().catch((failure) => setError(failure.message || 'Catalog could not be refreshed.'))} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">Refresh catalog and fee</button>
    </div>
    <p className="mt-2 text-sm text-slate-600">Add the products your business recognizes. Sellers can create listings only from active catalog products. SKU is required and unique within this business; barcode and GTIN are optional.</p>
    {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {message && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{message}</p>}
    <form className="mt-5 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Business SKU<input className={input} required maxLength={64} disabled={Boolean(editingId)} aria-describedby="catalog-sku-help" placeholder="e.g. FNB-JDI-COF250" value={form.sku} onChange={(event) => setForm((old) => ({ ...old, sku: event.target.value }))} /><span id="catalog-sku-help" className="text-xs text-slate-500">SKU identifies this catalog entry and cannot be changed after creation. Example: FNB-JDI-COF250.</span></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Product name<input className={input} required maxLength={180} value={form.name} onChange={(event) => setForm((old) => ({ ...old, name: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Category<select className={input} required value={form.category} onChange={(event) => setForm((old) => ({ ...old, category: event.target.value }))}><option value="">Select category</option>{PRODUCT_CATEGORY_OPTIONS.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Barcode (optional)<input className={input} maxLength={128} placeholder="e.g. 012345678901" value={form.barcode} onChange={(event) => setForm((old) => ({ ...old, barcode: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">GTIN (optional)<input className={input} inputMode="numeric" maxLength={14} placeholder="e.g. 4801234567897" value={form.gtin} onChange={(event) => setForm((old) => ({ ...old, gtin: event.target.value }))} /><span className="text-xs text-slate-500">Enter a valid 8, 12, 13, or 14 digit GTIN. Example shown is a format sample.</span></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Product description<textarea className={input} rows={3} maxLength={2000} value={form.description} onChange={(event) => setForm((old) => ({ ...old, description: event.target.value }))} /></label>
      {!editingId && <div className="grid gap-2 sm:col-span-2">
        <span className="text-sm font-medium text-slate-700">Product photos (optional, up to 15)</span>
        <label className="w-fit cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 focus-within:outline focus-within:outline-2 focus-within:outline-emerald-700">
          Attach product photos
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" disabled={busy} onChange={(event) => {
            const selected = Array.from(event.target.files ?? []);
            if (selected.length > 15) { setError('Choose no more than 15 product photos.'); }
            else if (selected.some((file) => file.size > 10 * 1024 * 1024)) { setError('Each product photo must be 10 MB or smaller.'); }
            else { setImageFiles(selected); setError(''); }
            event.target.value = '';
          }} />
        </label>
        {imageFiles.length > 0 && <p className="text-xs text-slate-600" aria-live="polite">{imageFiles.length} photo{imageFiles.length === 1 ? '' : 's'} selected: {imageFiles.map((file) => file.name).join(', ')}</p>}
        <span className="text-xs text-slate-500">JPEG, PNG, WebP, or GIF. Maximum 10 MB per photo. Photos are uploaded with the catalog product when you select Add catalog product.</span>
      </div>}
      <label className="grid gap-1 text-sm font-medium text-slate-700">Total available stock<input className={input} type="number" min="0" step="1" value={form.stockQuantity} onChange={(event) => setForm((old) => ({ ...old, stockQuantity: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Original price<input className={input} type="number" min="0" step="0.01" value={form.originalPrice} onChange={(event) => setForm((old) => ({ ...old, originalPrice: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Discount %<input className={input} type="number" min="0" max="100" step="1" value={form.discountPercent} onChange={(event) => setForm((old) => ({ ...old, discountPercent: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Final selling price (calculated)<input className={input} type="number" min="0" step="0.01" value={calculateFinalPrice(form.originalPrice, form.discountPercent)} readOnly aria-readonly="true" /><span className="text-xs text-slate-500">Calculated from the original price and discount percentage.</span></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Escrow fee %<input className={input} type="number" value={escrowFeePercent ?? ''} readOnly aria-readonly="true" aria-describedby="catalog-escrow-fee-help" /><span id="catalog-escrow-fee-help" className="text-xs text-slate-500">Set by the Admin Finance &amp; Escrow team. Managers cannot change this rate.</span></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Specifications (one per line)<textarea className={input} rows={3} value={form.specificationsText} onChange={(event) => setForm((old) => ({ ...old, specificationsText: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Variants (one per line)<textarea className={input} rows={3} value={form.variantsText} onChange={(event) => setForm((old) => ({ ...old, variantsText: event.target.value }))} /></label>
      <div className="flex gap-2 sm:col-span-2"><button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : editingId ? 'Save catalog product' : 'Add catalog product'}</button>{editingId && <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>}</div>
    </form>
    <ul className="mt-6 divide-y divide-slate-200">
      {products.map((product) => <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div><p className="font-semibold text-slate-900">{product.name} <span className="ml-1 font-mono text-xs text-slate-500">{product.sku}</span></p><p className="text-sm text-slate-600">{product.category} · {product.status}{product.gtin ? ` · GTIN ${product.gtin}` : ''}</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => edit(product)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Edit</button><label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Images<input type="file" accept="image/*" multiple className="hidden" disabled={busy} onChange={(event) => { uploadImages(product.id, event.target.files); event.target.value = ''; }} /></label><button type="button" onClick={() => toggle(product)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">{product.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button></div>
      </li>)}
      {!products.length && <li className="py-4 text-sm text-slate-500">No catalog products yet.</li>}
    </ul>
  </section>;
}
