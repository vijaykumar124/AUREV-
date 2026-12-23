import {useEffect, useRef, useState} from 'react';

const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, label, [role="button"], .recshaky-card';

/**
 * Global dual-contrast custom cursor (for fine pointers) and right-click context
 * menu blocker across the entire storefront.
 */
export function CustomCursor() {
  const [enabled, setEnabled] = useState(false);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (!finePointer) {
      return () => {
        document.removeEventListener('contextmenu', onContextMenu);
      };
    }

    setEnabled(true);
    document.documentElement.classList.add('has-custom-cursor');

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let rafId = 0;

    const setCursorVisible = (visible: boolean) => {
      const opacity = visible ? '1' : '0';
      if (dotRef.current) dotRef.current.style.opacity = opacity;
      if (ringRef.current) ringRef.current.style.opacity = opacity;
    };

    const onMouseMove = (e: MouseEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      setCursorVisible(true);

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%)`;
      }

      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(target?.closest(INTERACTIVE_SELECTOR));
      if (ringRef.current) {
        ringRef.current.classList.toggle('is-hovering', isInteractive);
      }
      if (dotRef.current) {
        dotRef.current.classList.toggle('is-hovering', isInteractive);
      }
    };

    const onMouseDown = () => {
      ringRef.current?.classList.add('is-pressed');
      dotRef.current?.classList.add('is-pressed');
    };

    const onMouseUp = () => {
      ringRef.current?.classList.remove('is-pressed');
      dotRef.current?.classList.remove('is-pressed');
    };

    const onMouseLeave = () => {
      setCursorVisible(false);
    };

    const animateRing = () => {
      ringX += (targetX - ringX) * 0.22;
      ringY += (targetY - ringY) * 0.22;

      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
      rafId = requestAnimationFrame(animateRing);
    };

    rafId = requestAnimationFrame(animateRing);
    window.addEventListener('mousemove', onMouseMove, {passive: true});
    window.addEventListener('mousedown', onMouseDown, {passive: true});
    window.addEventListener('mouseup', onMouseUp, {passive: true});
    document.addEventListener('mouseleave', onMouseLeave);

    return () => {
      cancelAnimationFrame(rafId);
      document.documentElement.classList.remove('has-custom-cursor');
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, []);

  if (!enabled) return null;

  return (
    <>
      <div
        ref={ringRef}
        aria-hidden="true"
        className="aureve-cursor-ring"
        style={{opacity: 0}}
      />
      <div
        ref={dotRef}
        aria-hidden="true"
        className="aureve-cursor-dot"
        style={{opacity: 0}}
      />
    </>
  );
}
