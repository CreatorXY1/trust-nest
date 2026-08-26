export default function RailControls({
  railId,
  label = 'products',
  canScrollPrevious,
  canScrollNext,
  onPrevious,
  onNext,
}) {
  return (
    <div className="tn-rail-controls" aria-label={`${label} carousel controls`}>
      <button
        type="button"
        className="tn-rail-control"
        aria-label={`Previous ${label}`}
        aria-controls={railId}
        disabled={!canScrollPrevious}
        onClick={onPrevious}
      >
        <ArrowIcon direction="previous" />
      </button>
      <button
        type="button"
        className="tn-rail-control"
        aria-label={`Next ${label}`}
        aria-controls={railId}
        disabled={!canScrollNext}
        onClick={onNext}
      >
        <ArrowIcon direction="next" />
      </button>
    </div>
  );
}

function ArrowIcon({ direction }) {
  const isPrevious = direction === 'previous';
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path
        d={isPrevious ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
