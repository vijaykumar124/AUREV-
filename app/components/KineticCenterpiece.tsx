import {useEffect, useRef, useState} from 'react';

type Pose = 'center' | 'right' | 'left' | 'turn';

const POSE_SEQUENCE: Pose[] = ['center', 'right', 'center', 'left'];

const POSE_TRANSFORMS: Record<Pose, string> = {
  center: 'translate3d(0, 0, 0) rotate(0deg) scale(1)',
  right: 'translate3d(10px, -8px, 0) rotate(3.5deg) scale(1.015)',
  left: 'translate3d(-10px, -8px, 0) rotate(-3.5deg) scale(1.015)',
  turn: 'translate3d(0, -16px, 0) rotate(-9deg) scale(1.08)',
};

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  onShiftColor: (originX: number, originY: number) => void;
}

/**
 * Fixed 4-pose animated hero centerpiece with floor reflection, scroll scaling,
 * and cursor-sweep fling physics + color-ripple trigger.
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
    }, 150);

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
  const reflectionOpacity = scrollProgress >= 0.75 ? 0 : 0.34 * (1 - scrollProgress / 0.75);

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
        aria-label="Shift AUREVÉ frequency color"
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
        <TotemGraphic pose={activePose} accentColor={accentColor} />
      </div>

      <div
        aria-hidden="true"
        className="shaky-centerpiece-reflection"
        style={{opacity: reflectionOpacity}}
      >
        <TotemGraphic pose={activePose} accentColor={accentColor} isReflection />
      </div>
    </div>
  );
}

function TotemGraphic({
  pose,
  accentColor,
  isReflection = false,
}: {
  pose: Pose;
  accentColor: string;
  isReflection?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 420 420"
      className="w-full h-full drop-shadow-[0_24px_48px_rgba(0,0,0,0.45)]"
      style={{
        transform: POSE_TRANSFORMS[pose],
        transition: 'transform 120ms ease-out',
      }}
    >
      <defs>
        <linearGradient
          id={isReflection ? 'aureveBodyRef' : 'aureveBody'}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#eae9f4" />
          <stop offset="100%" stopColor="#c7c4de" />
        </linearGradient>
        <linearGradient
          id={isReflection ? 'aureveGlowRef' : 'aureveGlow'}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor="#00f0ff" />
          <stop offset="50%" stopColor={accentColor} />
          <stop offset="100%" stopColor="#ea618e" />
        </linearGradient>
      </defs>

      {/* Halo ring */}
      <circle
        cx="210"
        cy="205"
        r="152"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="2"
        strokeDasharray="10 10"
      />

      {/* Sculptural kinetic figure / capsule mascot */}
      <g>
        {/* Left & Right kinetic arms */}
        <path
          d={
            pose === 'right'
              ? 'M118 205 C78 182, 74 236, 114 246'
              : pose === 'turn'
                ? 'M116 196 C70 154, 72 214, 114 230'
                : 'M122 215 C84 205, 84 252, 120 255'
          }
          fill="none"
          stroke={`url(#${isReflection ? 'aureveBodyRef' : 'aureveBody'})`}
          strokeWidth="20"
          strokeLinecap="round"
        />
        <path
          d={
            pose === 'left'
              ? 'M302 205 C342 182, 346 236, 306 246'
              : pose === 'turn'
                ? 'M304 196 C350 154, 348 214, 306 230'
                : 'M298 215 C336 205, 336 252, 300 255'
          }
          fill="none"
          stroke={`url(#${isReflection ? 'aureveBodyRef' : 'aureveBody'})`}
          strokeWidth="20"
          strokeLinecap="round"
        />

        {/* Core oversized hoodie / capsule silhouette */}
        <rect
          x="122"
          y="108"
          width="176"
          height="196"
          rx="84"
          fill={`url(#${isReflection ? 'aureveBodyRef' : 'aureveBody'})`}
        />

        {/* Chrome visor / face plate */}
        <rect
          x="148"
          y="148"
          width="124"
          height="64"
          rx="32"
          fill="#0b0c12"
          stroke={`url(#${isReflection ? 'aureveGlowRef' : 'aureveGlow'})`}
          strokeWidth="4"
        />

        {/* Expressive eyes */}
        {pose === 'turn' ? (
          <>
            <path
              d="M178 172 L194 180 L178 188"
              fill="none"
              stroke="#ffe600"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M242 172 L226 180 L242 188"
              fill="none"
              stroke="#ffe600"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <ellipse cx="186" cy="180" rx="8" ry="12" fill="#00f0ff" />
            <ellipse cx="234" cy="180" rx="8" ry="12" fill="#00f0ff" />
          </>
        )}

        {/* Chest emblem */}
        <text
          x="210"
          y="252"
          textAnchor="middle"
          fill="#11111a"
          fontSize="18"
          fontWeight="800"
          letterSpacing="3"
          fontFamily="Comfortaa, sans-serif"
        >
          AUREVÉ
        </text>
        <rect
          x="182"
          y="265"
          width="56"
          height="6"
          rx="3"
          fill={`url(#${isReflection ? 'aureveGlowRef' : 'aureveGlow'})`}
        />

        {/* Kinetic legs */}
        <path
          d={
            pose === 'right'
              ? 'M176 296 L166 346'
              : 'M178 296 L174 344'
          }
          stroke="#ffffff"
          strokeWidth="22"
          strokeLinecap="round"
        />
        <path
          d={
            pose === 'left'
              ? 'M244 296 L254 346'
              : 'M242 296 L246 344'
          }
          stroke="#ffffff"
          strokeWidth="22"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
