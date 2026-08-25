const SIGNAL_GROUPS = [
  {
    title: 'Before you buy',
    tone: 'seller',
    items: ['Seller verification', 'Ratings and reviews', 'Product details'],
  },
  {
    title: 'At checkout',
    tone: 'payment',
    items: ['Protected payment status', 'Clear order terms', 'Buyer-seller messaging'],
  },
  {
    title: 'After purchase',
    tone: 'support',
    items: ['Delivery confirmation', 'QR handover when applicable', 'Evidence and dispute support'],
  },
];

export default function TrustSignalsSection() {
  return (
    <section className="tn-home-section tn-signals-section" aria-labelledby="trust-signals-title">
      <div className="tn-signals-section__heading">
        <p className="tn-section-eyebrow">Confidence, at the right moment</p>
        <h2 id="trust-signals-title" className="tn-section-title">The details that help you decide.</h2>
      </div>
      <div className="tn-signals-grid">
        {SIGNAL_GROUPS.map((group) => (
          <article key={group.title} className={`tn-signal-group tn-signal-group--${group.tone}`}>
            <div className="tn-signal-group__marker" aria-hidden="true" />
            <h3>{group.title}</h3>
            <ul>
              {group.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
