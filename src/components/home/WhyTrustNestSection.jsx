const VALUE_PROPS = [
  {
    tone: 'seller',
    label: 'Seller confidence',
    title: 'Know who is behind the listing.',
    body: 'Verified seller signals, ratings, and store information help you compare with context before you buy.',
    icon: <StoreIcon />,
  },
  {
    tone: 'payment',
    label: 'Transaction clarity',
    title: 'A checkout that explains itself.',
    body: 'Your payment follows a clear protected process, with the next step visible from checkout through receipt.',
    icon: <ShieldIcon />,
  },
  {
    tone: 'support',
    label: 'Buyer support',
    title: 'Keep the conversation open.',
    body: 'Message the seller, confirm delivery, and submit evidence through a structured support path if something needs attention.',
    icon: <ChatIcon />,
  },
];

export default function WhyTrustNestSection() {
  return (
    <section id="why-trustnest" className="tn-home-section tn-value-section" aria-labelledby="why-trustnest-title">
      <div className="tn-value-section__intro">
        <p className="tn-section-eyebrow">Why Home Essential & Tools Portal</p>
        <h2 id="why-trustnest-title" className="tn-section-title">A better way to shop local.</h2>
        <p className="tn-section-description">
          Home Essential & Tools Portal gives product discovery the context it deserves, so you can shop useful things with a clearer sense of who you are buying from and what happens next.
        </p>
      </div>

      <div className="tn-value-grid">
        {VALUE_PROPS.map((item) => (
          <article key={item.label} className={`tn-value-card tn-value-card--${item.tone}`}>
            <div className="tn-value-card__icon" aria-hidden="true">{item.icon}</div>
            <p className="tn-value-card__label">{item.label}</p>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function StoreIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 10v9a1 1 0 001 1h14a1 1 0 001-1v-9M3 10l2-6h14l2 6M3 10a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0M9 20v-5h6v5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ShieldIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 3l7 3v5c0 4.4-2.8 8.2-7 10-4.2-1.8-7-5.6-7-10V6l7-3z" strokeLinecap="round" strokeLinejoin="round" /><path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ChatIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20 11.5a7.5 7.5 0 01-8 7.5 8.6 8.6 0 01-3.7-.8L4 20l1.2-3.6A7.2 7.2 0 014 11.5 7.5 7.5 0 0112 4a7.5 7.5 0 018 7.5z" strokeLinecap="round" strokeLinejoin="round" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
