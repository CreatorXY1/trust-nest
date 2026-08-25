import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function SupportSection() {
  const { isAuthenticated } = useAuth();

  return (
    <section id="support" className="tn-home-section tn-support-section" aria-labelledby="support-title">
      <div>
        <p className="tn-section-eyebrow">Need a hand?</p>
        <h2 id="support-title" className="tn-section-title">Questions before you bring it home?</h2>
        <p className="tn-section-description">Start with the catalog, message a seller about a listing, or send our team feedback when you need a little more help.</p>
      </div>
      <div className="tn-support-section__actions">
        <Link to="/products" className="tn-cta tn-cta--dark">Browse products <ArrowIcon /></Link>
        <Link to={isAuthenticated ? '/feedback' : '/login'} className="tn-cta tn-cta--outline">Contact support <ArrowIcon /></Link>
      </div>
    </section>
  );
}

function ArrowIcon() {
  return <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
