import { ChevronLeft, ChevronRight } from 'lucide-react';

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
        <ChevronLeft aria-hidden="true" />
      </button>
      <button
        type="button"
        className="tn-rail-control"
        aria-label={`Next ${label}`}
        aria-controls={railId}
        disabled={!canScrollNext}
        onClick={onNext}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
