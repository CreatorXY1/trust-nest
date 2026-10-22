const STEPS = [
  {
    number: '01',
    title: 'Discover',
    body: 'Search useful products and explore categories built for everyday spaces.',
  },
  {
    number: '02',
    title: 'Compare',
    body: 'Review the listing, seller details, ratings, and the signals that matter to you.',
  },
  {
    number: '03',
    title: 'Checkout',
    body: 'Place your order through a protected payment flow with clear transaction terms.',
  },
  {
    number: '04',
    title: 'Confirm',
    body: 'Communicate, receive your order, and confirm delivery when everything looks right.',
  },
];

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="tn-home-section tn-flow-section" aria-labelledby="how-it-works-title">
      <div className="tn-flow-section__heading">
        <p className="tn-section-eyebrow">How Home Essential & Tools Portal works</p>
        <h2 id="how-it-works-title" className="tn-section-title">Shop with a little more context.</h2>
        <p className="tn-section-description">The flow stays simple: find something useful, understand the listing, then complete the transaction with confidence.</p>
      </div>

      <ol className="tn-flow-grid">
        {STEPS.map((step, index) => (
          <li key={step.number} className="tn-flow-step">
            <div className="tn-flow-step__topline">
              <span className="tn-flow-step__number">{step.number}</span>
              {index < STEPS.length - 1 ? <span className="tn-flow-step__line" aria-hidden="true" /> : null}
            </div>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
