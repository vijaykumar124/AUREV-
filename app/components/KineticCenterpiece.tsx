import {useEffect, useRef, useState} from 'react';
import mascotImg from '~/assets/aureve-mascot.png';

type Pose = 'center' | 'right' | 'left' | 'turn';

const POSE_SEQUENCE: Pose[] = ['center', 'right', 'center', 'left'];

const POSE_TRANSFORMS: Record<Pose, string> = {
  center: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)',
  right: 'translate3d(10px, -12px, 0) rotate(4.5deg) scale(0.985, 1.025)',
  left: 'translate3d(-10px, -12px, 0) rotate(-4.5deg) scale(0.985, 1.025)',
  turn: 'translate3d(0, -24px, 0) rotate(-10deg) scale(1.06, 1.08)',
};

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  onShiftColor: (originX: number, originY: number) => void;
}

/**
 * Fixed 4-pose animated hero centerpiece using the plush AUREVÉ mascot PNG,
 * floor reflection, scroll scaling, and cursor-sweep color-ripple physics.
 */
export function KineticCenterpiece({
  accentColor,
  scrollProgress,
  visible,
  onShiftColor,
}: KineticCenterpieceProps) {
  const [poseIdx, setPoseIdx] = useState(0);
  const [isTurned, setIsTurned] = useState(false);
  const [flingOffset, setFlingOffset] = useState(0);
  const lastMouseRef = useRef<{x: number; time: number}>({x: 0, time: 0});
  const cooldownRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setPoseIdx((prev) => (prev + 1) % POSE_SEQUENCE.length);
    }, 220);

    return () => window.clearInterval(timer);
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
    }, 480);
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

  const activePose: Pose = isTurned ? 'turn' : POSE_SEQUENCE[poseIdx];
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
        <img
          src={mascotImg}
          alt="AUREVÉ cute plush mascot"
          draggable={false}
          className="w-[74%] h-[74%] object-contain select-none drop-shadow-[0_24px_38px_rgba(0,0,0,0.4)]"
          style={{
            transform: POSE_TRANSFORMS[activePose],
            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </div>

      <div
        aria-hidden="true"
        className="shaky-centerpiece-reflection flex items-end justify-center"
        style={{opacity: reflectionOpacity}}
      >
        <img
          src={mascotImg}
          alt=""
          draggable={false}
          className="w-[250px] h-[270px] shrink-0 object-contain object-bottom select-none"
          style={{
            transform: POSE_TRANSFORMS[activePose],
            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </div>
    </div>
  );
}
