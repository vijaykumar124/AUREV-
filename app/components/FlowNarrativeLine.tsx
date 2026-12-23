import {useEffect, useRef, useState} from 'react';

interface FlowNarrativeLineProps {
  children: React.ReactNode;
  direction: 'left' | 'right';
  maxShift?: number;
  className?: string;
}

/**
 * Dynamically offsets a single line horizontally around the centered fixed
 * hero silhouette as it passes through the middle of the viewport.
 */
export function FlowNarrativeLine({
  children,
  direction,
  maxShift = 155,
  className = '',
}: FlowNarrativeLineProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shiftX, setShiftX] = useState(0);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (prefersReduced) return;

    let rafId = 0;

    const update = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const vw = window.innerWidth || 1200;
      const lineCenter = rect.top + rect.height / 2;
      const viewportCenter = vh * 0.5;
      const distance = Math.abs(lineCenter - viewportCenter);
      const zone = vh * 0.36;

      if (distance < zone) {
        const strength = Math.cos((distance / zone) * (Math.PI / 2));
        const responsiveCap = vw < 640 ? Math.min(maxShift, 48) : maxShift;
        const sign = direction === 'left' ? -1 : 1;
        setShiftX(Math.round(sign * strength * responsiveCap));
      } else {
        setShiftX(0);
      }
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onScroll, {passive: true});
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [direction, maxShift]);

  return (
    <span
      ref={ref}
      className={`flow-line ${className}`}
      style={{transform: `translate3d(${shiftX}px, 0, 0)`}}
    >
      {children}
    </span>
  );
}
