const PROMISES = [
  { title: 'Real product context', body: 'Compare listings with seller, rating, and category details.' },
  { title: 'Protected checkout', body: 'Payment follows the existing Home Essential & Tools Portal transaction process.' },
  { title: 'Open communication', body: 'Message sellers before and after you place an order.' },
  { title: 'Structured support', body: 'Confirmation and evidence tools are available when needed.' },
];

// Kept as a compatibility component for any existing imports. The homepage now
// composes these ideas into dedicated sections instead of showing unsupported
// platform totals or social-proof figures.
export default function SocialProofStrip() {
  return (
    <section aria-label="Marketplace promises" className="grid gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-5 sm:grid-cols-2 lg:grid-cols-4">
      {PROMISES.map((promise) => (
        <div key={promise.title} className="px-2">
          <h2 className="font-display text-sm font-semibold text-navy-950">{promise.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-muted">{promise.body}</p>
        </div>
      ))}
    </section>
  );
}
