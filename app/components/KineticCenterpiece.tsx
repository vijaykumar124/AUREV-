import {useEffect, useRef, useState} from 'react';
import mascotArmL from '~/assets/mascot-arm-l.png';
import mascotArmR from '~/assets/mascot-arm-r.png';
import mascotFaceBlink from '~/assets/mascot-face-blink.png';
import mascotFaceTurn from '~/assets/mascot-face-turn.png';
import mascotLegL from '~/assets/mascot-leg-l.png';
import mascotLegR from '~/assets/mascot-leg-r.png';
import mascotTorso from '~/assets/mascot-torso.png';

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  onShiftColor: (originX: number, originY: number) => void;
}

/**
 * Fixed 60fps articulated plush mascot centerpiece with waving arms, kicking legs,
 * natural eye blinks, synced floor reflection, scroll scaling, and cursor-fling physics.
 */
export function KineticCenterpiece({
  accentColor,
  scrollProgress,
  visible,
  onShiftColor,
}: KineticCenterpieceProps) {
  const [isTurned, setIsTurned] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);
  const [flingOffset, setFlingOffset] = useState(0);
  const lastMouseRef = useRef<{x: number; time: number}>({x: 0, time: 0});
  const cooldownRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let blinkTimeout = 0;
    const blinkInterval = window.setInterval(() => {
      setIsBlinking(true);
      blinkTimeout = window.setTimeout(() => setIsBlinking(false), 150);
    }, 3100);

    return () => {
      window.clearInterval(blinkInterval);
      if (blinkTimeout) window.clearTimeout(blinkTimeout);
    };
  }, []);

  const triggerFling = (
    clientX: number,
    clientY: number,
    direction: number,
  ) => {
    const now = Date.now();
    if (now - cooldownRef.current < 520) return;
    cooldownRef.current = now;

    setIsTurned(true);
    setFlingOffset(direction * 42);
    onShiftColor(clientX, clientY);

    window.setTimeout(() => {
      setFlingOffset(0);
    }, 240);
    window.setTimeout(() => {
      setIsTurned(false);
    }, 520);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = performance.now();
    const dt = now - lastMouseRef.current.time;
    const dx = e.clientX - lastMouseRef.current.x;

    if (dt > 0 && dt < 90 && Math.abs(dx) > 54) {
      triggerFling(e.clientX, e.clientY, dx > 0 ? 1 : -1);
    }

    lastMouseRef.current = {x: e.clientX, time: now};
  };

  const scale = 1 - Math.min(1, Math.max(0, scrollProgress)) * 0.364;
  const reflectionOpacity =
    scrollProgress >= 0.75 ? 0 : 0.34 * (1 - scrollProgress / 0.75);

  return (
    <div
      className="shaky-centerpiece-fixed"
      style={{
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? undefined : 'none',
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Tap cute AUREVÉ mascot to shift frequency color"
        className="shaky-centerpiece-interactive"
        onMouseMove={handleMouseMove}
        onClick={(e) => triggerFling(e.clientX, e.clientY, 1)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerFling(window.innerWidth / 2, window.innerHeight / 2, 1);
          }
        }}
        style={{
          transform: `translate3d(${flingOffset}px, 0, 0) scale(${scale.toFixed(3)})`,
        }}
      >
        <div
          aria-hidden="true"
          className="absolute bottom-14 w-56 h-10 rounded-full blur-2xl opacity-45 pointer-events-none"
          style={{backgroundColor: accentColor}}
        />
        <div className="relative w-[92%] aspect-[481/499] drop-shadow-[0_24px_38px_rgba(0,0,0,0.42)]">
          <MascotRig isTurned={isTurned} isBlinking={isBlinking} />
        </div>
      </div>

      <div
        aria-hidden="true"
        className="shaky-centerpiece-reflection flex items-end justify-center"
        style={{opacity: reflectionOpacity}}
      >
        <div className="w-[330px] aspect-[481/499] shrink-0 -mb-[54px]">
          <MascotRig isTurned={isTurned} isBlinking={isBlinking} decorative />
        </div>
      </div>
    </div>
  );
}

function MascotRig({
  isTurned,
  isBlinking,
  decorative = false,
}: {
  isTurned: boolean;
  isBlinking: boolean;
  decorative?: boolean;
}) {
  return (
    <div className={`mascot-rig-stage ${isTurned ? 'is-turned' : ''}`}>
      <img
        src={mascotLegL}
        alt=""
        draggable={false}
        className="mascot-part mascot-leg-l"
      />
      <img
        src={mascotLegR}
        alt=""
        draggable={false}
        className="mascot-part mascot-leg-r"
      />
      <img
        src={mascotArmL}
        alt=""
        draggable={false}
        className="mascot-part mascot-arm-l"
      />
      <img
        src={mascotArmR}
        alt=""
        draggable={false}
        className="mascot-part mascot-arm-r"
      />
      <img
        src={mascotTorso}
        alt={decorative ? '' : 'AUREVÉ dancing plush mascot'}
        draggable={false}
        className="mascot-part"
      />
      {!isTurned && isBlinking && (
        <img
          src={mascotFaceBlink}
          alt=""
          draggable={false}
          className="mascot-part"
        />
      )}
      {isTurned && (
        <img
          src={mascotFaceTurn}
          alt=""
          draggable={false}
          className="mascot-part"
        />
      )}
    </div>
  );
}
