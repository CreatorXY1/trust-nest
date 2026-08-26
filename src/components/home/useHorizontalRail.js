import { useCallback, useEffect, useRef, useState } from 'react';

export function useHorizontalRail(enabled = true) {
  const railRef = useRef(null);
  const [canScrollPrevious, setCanScrollPrevious] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;

    setCanScrollPrevious(rail.scrollLeft > 4);
    setCanScrollNext(rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 4);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    const rail = railRef.current;
    if (!rail) return undefined;

    syncScrollState();
    rail.addEventListener('scroll', syncScrollState, { passive: true });
    window.addEventListener('resize', syncScrollState);

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncScrollState);
      resizeObserver.observe(rail);
    }

    return () => {
      rail.removeEventListener('scroll', syncScrollState);
      window.removeEventListener('resize', syncScrollState);
      resizeObserver?.disconnect();
    };
  }, [enabled, syncScrollState]);

  const scrollByPage = useCallback((direction) => {
    const rail = railRef.current;
    if (!rail) return;

    const distance = Math.max(rail.clientWidth * 0.86, 240);
    if (typeof rail.scrollBy === 'function') {
      rail.scrollBy({ left: direction * distance, behavior: 'smooth' });
    } else {
      rail.scrollLeft += direction * distance;
    }
  }, []);

  return {
    railRef,
    canScrollPrevious,
    canScrollNext,
    scrollPrevious: () => scrollByPage(-1),
    scrollNext: () => scrollByPage(1),
  };
}
