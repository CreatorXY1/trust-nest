// ─────────────────────────────────────────────────────────────────────────
// SocialProofStrip
//
// TODO(trust-metrics): The values below are PLACEHOLDERS, not real figures.
// This project treats unearned trust signals as worse than no signal at all
// (see TrustBadge.jsx, which returns null rather than render a hollow pill),
// so these numbers must be wired to a real source — an analytics/stats
// endpoint, or a computed aggregate from the orders/sellers tables — before
// this ships to production. Do not let this strip go live with the numbers
// below still in place.
// ─────────────────────────────────────────────────────────────────────────

const STATS = [
  { value: '500+', label: 'Verified local sellers' },
  { value: '12,000+', label: 'Orders escrow-protected' },
  { value: '4.7★', label: 'Average buyer rating' },
  { value: '₱18M+', label: 'Held in escrow to date' },
];

export default function SocialProofStrip() {
  return (
    <section
      aria-label="Platform stats"
      className="rounded-2xl border border-gray-200 bg-gray-50 px-4 py-5 md:px-8"
    >
      <div className="grid grid-cols-2 gap-y-5 gap-x-4 md:grid-cols-4 md:gap-x-8 md:divide-x md:divide-gray-200">
        {STATS.map((stat) => (
          <div key={stat.label} className="text-center md:px-4 md:first:pl-0">
            <div className="text-2xl font-display font-bold text-navy-950 md:text-3xl">
              {stat.value}
            </div>
            <div className="mt-1 text-xs text-slate-muted md:text-sm">{stat.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
