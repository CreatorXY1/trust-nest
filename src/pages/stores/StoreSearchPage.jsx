import { useEffect, useMemo, useState } from 'react';
import { storesAPI } from '../../services/api';

const DAVAO_CENTER = { latitude: 7.0731, longitude: 125.6128 };

function mapUrl(shop) {
  const hasCoordinates = shop?.latitude != null && shop?.longitude != null;
  const latitude = hasCoordinates ? Number(shop.latitude) : Number.NaN;
  const longitude = hasCoordinates ? Number(shop.longitude) : Number.NaN;
  const center = hasCoordinates ? { latitude, longitude } : DAVAO_CENTER;
  const bounds = [center.longitude - 0.08, center.latitude - 0.06, center.longitude + 0.08, center.latitude + 0.06]
    .map((value) => value.toFixed(5)).join('%2C');
  const marker = hasCoordinates ? `&marker=${center.latitude}%2C${center.longitude}` : '';
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik${marker}`;
}

export default function StoreSearchPage() {
  const [query, setQuery] = useState('');
  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    storesAPI.directory({ signal: controller.signal })
      .then((data) => {
        const directory = Array.isArray(data?.shops) ? data.shops : [];
        setShops(directory);
        setSelectedShopId(directory[0]?.id ?? null);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setLoadError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const filteredShops = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (!normalized) {
      return shops;
    }

    return shops.filter((shop) =>
      [shop.name, shop.district, shop.specialty].join(' ').toLowerCase().includes(normalized)
    );
  }, [query, shops]);

  const spotlight = filteredShops.find((shop) => shop.id === selectedShopId) ?? filteredShops[0] ?? null;

  return (
    <div className="tn-store-page min-h-screen px-4 py-8 md:px-8 lg:px-10">
      <div className="tn-store-shell mx-auto max-w-7xl rounded-[32px] border p-4 shadow-[0_18px_50px_rgba(15,17,17,0.04)] md:p-6 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="tn-store-eyebrow text-xs font-semibold uppercase tracking-[0.24em]">TrustNest store directory</p>
            <h1 className="tn-store-title mt-2 text-3xl font-display font-bold md:text-5xl">Find verified shops in Davao</h1>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
          <aside className="tn-store-panel rounded-[28px] border p-5 md:p-6">
            <label htmlFor="store-search" className="tn-store-label block text-sm font-medium">
              Search a registered shop
            </label>
            <div className="tn-store-search-box mt-3 flex items-center gap-2 rounded-2xl border px-3 py-3 shadow-sm">
              <svg className="h-4 w-4 text-slate-400" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="2" />
                <path d="M16 16L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <input
                id="store-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by shop, district, or specialty"
                className="tn-store-input w-full border-0 bg-transparent text-sm focus:outline-none"
              />
            </div>

            <div className="tn-store-matchbar mt-4 flex items-center justify-between rounded-2xl px-3 py-2 text-xs font-medium">
              <span>Registered shops only</span>
              <span>{loading ? 'Loading…' : `${filteredShops.length} matches`}</span>
            </div>

            {loadError && <div role="alert" className="mt-4 rounded-2xl border border-rose-300/40 bg-rose-950/20 p-4 text-sm text-rose-200">The store directory could not be loaded. Please try again later.</div>}

            <div className="mt-5 space-y-3">
              {loading ? <p className="text-sm text-slate-400" role="status">Loading verified shops…</p> : filteredShops.length > 0 ? (
                filteredShops.map((shop) => (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => setSelectedShopId(shop.id)}
                    className={`w-full rounded-2xl border p-4 text-left transition-all ${spotlight?.id === shop.id
                      ? 'border-slate-900 bg-slate-900 text-white shadow-lg'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-semibold">{shop.name}</p>
                        <p className={`mt-1 text-xs ${spotlight?.id === shop.id ? 'text-slate-300' : 'text-slate-500'}`}>
                          {shop.district} • {shop.specialty}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-emerald-600">Verified</span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm leading-6 text-slate-500">
                  {loadError ? 'The directory is temporarily unavailable.' : 'No verified registered shops match that search.'}
                </div>
              )}
            </div>
          </aside>

          <section className="space-y-6">
            <div className="tn-store-map-shell relative overflow-hidden rounded-[30px] border border-slate-200 bg-[#edf3f7] p-4 md:p-5">
              <div className="tn-store-map-frame relative h-[500px] overflow-hidden rounded-[24px] border border-slate-200 bg-[#eef4f8]">
                <iframe
                  src={mapUrl(spotlight)}
                  title="Interactive map of Davao City, Philippines"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full border-0"
                />

                <div className="tn-store-map-header absolute inset-x-0 top-0 flex items-center justify-between rounded-t-[22px] border-b border-slate-300/80 bg-[#edf5ff] px-5 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.12)] backdrop-blur-sm">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">Davao city</p>
                    <h2 className="text-lg font-display font-bold text-slate-900">Verified shop network</h2>
                  </div>
                  <div className="tn-store-map-badge rounded-full border border-emerald-600/20 bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                    {shops.filter((shop) => shop.latitude != null && shop.longitude != null).length} shops with pins
                  </div>
                </div>

                <div className="tn-store-map-feature absolute bottom-4 left-4 right-4 rounded-2xl border border-slate-200 bg-[#edf5ff]/95 px-4 py-3 shadow-lg backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">Featured</p>
                  <p className="mt-1 text-lg font-display font-bold text-slate-900">
                    {spotlight ? spotlight.name : 'No live shop pins yet'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {spotlight
                      ? (spotlight.latitude != null && spotlight.longitude != null
                        ? `${spotlight.district} • ${spotlight.specialty}`
                        : `${spotlight.district} • Map pin not provided yet`)
                      : 'Choose a verified shop to center its map pin. Shop addresses stay private.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="tn-store-stat-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="tn-store-stat-label text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Total verified shops</p>
                <p className="tn-store-stat-value mt-3 text-3xl font-display font-bold text-slate-900">{shops.length}</p>
              </div>
              <div className="tn-store-stat-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="tn-store-stat-label text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Fastest delivery</p>
                <p className="tn-store-stat-value mt-3 text-3xl font-display font-bold text-slate-900">2 hours</p>
              </div>
              <div className="tn-store-stat-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="tn-store-stat-label text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Most searched</p>
                <p className="tn-store-stat-value mt-3 text-3xl font-display font-bold text-slate-900">Home</p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
