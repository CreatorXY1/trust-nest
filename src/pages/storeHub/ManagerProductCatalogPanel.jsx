import { useCallback, useEffect, useState } from 'react';
import { authAPI } from '../../services/api';

const EMPTY = { sku: '', name: '', category: '', description: '', barcode: '', gtin: '' };

export default function ManagerProductCatalogPanel() {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const result = await authAPI.storeHubCatalog(true);
    setProducts(result.products ?? []);
  }, []);

  useEffect(() => { refresh().catch((failure) => setError(failure.message || 'Catalog could not be loaded.')); }, [refresh]);

  function edit(product) {
    setEditingId(product.id);
    setForm({ sku: product.sku ?? '', name: product.name ?? '', category: product.category ?? '', description: product.description ?? '', barcode: product.barcode ?? '', gtin: product.gtin ?? '' });
    setError(''); setMessage('');
  }

  function reset() { setEditingId(''); setForm(EMPTY); }

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const payload = { ...form, sku: form.sku.trim(), name: form.name.trim(), category: form.category.trim(), description: form.description.trim(), barcode: form.barcode.trim() || null, gtin: form.gtin.trim() || null };
    try {
      if (editingId) await authAPI.updateStoreHubCatalogProduct(editingId, payload);
      else await authAPI.createStoreHubCatalogProduct(payload);
      reset(); setMessage(editingId ? 'Catalog product updated.' : 'Catalog product created.'); await refresh();
    } catch (failure) { setError(failure.message || 'Catalog product could not be saved.'); }
    finally { setBusy(false); }
  }

  async function toggle(product) {
    setError(''); setMessage('');
    try { await authAPI.setStoreHubCatalogProductStatus(product.id, product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'); await refresh(); }
    catch (failure) { setError(failure.message || 'Catalog status could not be changed.'); }
  }

  const input = 'min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm';
  return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="manager-catalog-title">
    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Manager controls</p>
    <h2 id="manager-catalog-title" className="mt-1 text-xl font-bold text-slate-900">Business product catalog</h2>
    <p className="mt-2 text-sm text-slate-600">Add the products your business recognizes. Sellers can create listings only from active catalog products. SKU is required and unique within this business; barcode and GTIN are optional.</p>
    {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
    {message && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{message}</p>}
    <form className="mt-5 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Business SKU<input className={input} required maxLength={64} disabled={Boolean(editingId)} aria-describedby="catalog-sku-help" value={form.sku} onChange={(event) => setForm((old) => ({ ...old, sku: event.target.value }))} /><span id="catalog-sku-help" className="text-xs text-slate-500">SKU identifies this catalog entry and cannot be changed after creation.</span></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Product name<input className={input} required maxLength={180} value={form.name} onChange={(event) => setForm((old) => ({ ...old, name: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Category<input className={input} required maxLength={80} value={form.category} onChange={(event) => setForm((old) => ({ ...old, category: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">Barcode (optional)<input className={input} maxLength={128} value={form.barcode} onChange={(event) => setForm((old) => ({ ...old, barcode: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">GTIN (optional)<input className={input} inputMode="numeric" maxLength={14} value={form.gtin} onChange={(event) => setForm((old) => ({ ...old, gtin: event.target.value }))} /></label>
      <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">Product description<textarea className={input} rows={3} maxLength={2000} value={form.description} onChange={(event) => setForm((old) => ({ ...old, description: event.target.value }))} /></label>
      <div className="flex gap-2 sm:col-span-2"><button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : editingId ? 'Save catalog product' : 'Add catalog product'}</button>{editingId && <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>}</div>
    </form>
    <ul className="mt-6 divide-y divide-slate-200">
      {products.map((product) => <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div><p className="font-semibold text-slate-900">{product.name} <span className="ml-1 font-mono text-xs text-slate-500">{product.sku}</span></p><p className="text-sm text-slate-600">{product.category} · {product.status}{product.gtin ? ` · GTIN ${product.gtin}` : ''}</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => edit(product)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Edit</button><button type="button" onClick={() => toggle(product)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">{product.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button></div>
      </li>)}
      {!products.length && <li className="py-4 text-sm text-slate-500">No catalog products yet.</li>}
    </ul>
  </section>;
}
