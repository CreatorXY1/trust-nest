export default function AnnouncementBar() {
  return (
    <div className="tn-announcement" role="region" aria-label="Home Essential & Tools Portal marketplace benefits">
      <div className="page-container tn-announcement__inner">
        <p className="tn-announcement__message">
          <span className="tn-announcement__dot" aria-hidden="true" />
          <span>Shop from verified sellers with protected checkout and buyer support.</span>
        </p>
        <a className="tn-announcement__link" href="/#how-it-works">
          See how it works
          <ArrowIcon />
        </a>
      </div>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
