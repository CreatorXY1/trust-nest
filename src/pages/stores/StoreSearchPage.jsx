import { useMemo, useState } from 'react';

const VERIFIED_SHOPS = [];
const DAVAO_MAP_URL = 'https://staticmap.openstreetmap.de/staticmap.php?center=7.0731,125.6128&zoom=12&size=1200x700&maptype=mapnik';

export default function StoreSearchPage() {
  const [query, setQuery] = useState('');

  const filteredShops = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (!normalized) {
      return VERIFIED_SHOPS;
    }

    return VERIFIED_SHOPS.filter((shop) =>
      [shop.name, shop.district, shop.specialty, ...shop.tags].join(' ').toLowerCase().includes(normalized)
    );
  }, [query]);

  const spotlight = filteredShops[0] ?? null;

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
              <span>{filteredShops.length} matches</span>
            </div>

            <div className="mt-5 space-y-3">
              {filteredShops.length > 0 ? (
                filteredShops.map((shop) => (
                  <button
                    key={shop.id}
                    type="button"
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
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${spotlight?.id === shop.id ? 'bg-white/10 text-white' : 'bg-emerald-50 text-emerald-700'
                          }`}
                      >
                        ★ {shop.rating}
                      </span>
                    </div>
                    <div className={`mt-3 flex flex-wrap gap-2 text-[10px] font-medium ${spotlight?.id === shop.id ? 'text-slate-300' : 'text-slate-500'
                      }`}>
                      <span className="rounded-full border px-2 py-1">{shop.delivery}</span>
                      {shop.tags.map((tag) => (
                        <span key={tag} className="rounded-full border px-2 py-1">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm leading-6 text-slate-500">
                  No registered shop matches that search yet. TrustNest is keeping this directory limited to verified sellers only until their addresses are confirmed.
                </div>
              )}
            </div>
          </aside>

          <section className="space-y-6">
            <div className="tn-store-map-shell relative overflow-hidden rounded-[30px] border border-slate-200 bg-[#edf3f7] p-4 md:p-5">
              <div className="tn-store-map-frame relative h-[500px] overflow-hidden rounded-[24px] border border-slate-200 bg-[#eef4f8]">
                <img
                  src={DAVAO_MAP_URL}
                  alt="Map of Davao City, Philippines"
                  className="absolute inset-0 h-full w-full object-cover"
                />

                <div className="tn-store-map-header absolute inset-x-0 top-0 flex items-center justify-between rounded-t-[22px] border-b border-slate-300/80 bg-[#edf5ff] px-5 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.12)] backdrop-blur-sm">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">Davao city</p>
                    <h2 className="text-lg font-display font-bold text-slate-900">Verified shop network</h2>
                  </div>
                  <div className="tn-store-map-badge rounded-full border border-emerald-600/20 bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                    {VERIFIED_SHOPS.length} live picks
                  </div>
                </div>

                <div className="tn-store-map-feature absolute bottom-4 left-4 right-4 rounded-2xl border border-slate-200 bg-[#edf5ff]/95 px-4 py-3 shadow-lg backdrop-blur-sm">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-600">Featured</p>
                  <p className="mt-1 text-lg font-display font-bold text-slate-900">
                    {spotlight ? spotlight.name : 'No live shop pins yet'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {spotlight
                      ? `${spotlight.district} • ${spotlight.specialty}`
                      : 'Shop addresses are being verified before public map pins are published.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="tn-store-stat-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="tn-store-stat-label text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Total verified shops</p>
                <p className="tn-store-stat-value mt-3 text-3xl font-display font-bold text-slate-900">{VERIFIED_SHOPS.length}</p>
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
