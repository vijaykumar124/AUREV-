import {useEffect, useRef, useState} from 'react';

type Pose = 'center' | 'right' | 'left' | 'turn';

const POSE_SEQUENCE: Pose[] = ['center', 'right', 'center', 'left'];

const POSE_TRANSFORMS: Record<Pose, string> = {
  center: 'translate3d(0, 0, 0) rotate(0deg) scale(1)',
  right: 'translate3d(10px, -10px, 0) rotate(4deg) scale(1.02)',
  left: 'translate3d(-10px, -10px, 0) rotate(-4deg) scale(1.02)',
  turn: 'translate3d(0, -18px, 0) rotate(-9deg) scale(1.08)',
};

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  onShiftColor: (originX: number, originY: number) => void;
}

/**
 * Fixed 4-pose animated cute plush-hoodie mascot with periodic blinks,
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
  const [isBlinking, setIsBlinking] = useState(false);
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
    }, 160);

    let blinkTimeout = 0;
    const blinkInterval = window.setInterval(() => {
      setIsBlinking(true);
      blinkTimeout = window.setTimeout(() => setIsBlinking(false), 140);
    }, 3200);

    return () => {
      window.clearInterval(timer);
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
        <CuteMascotGraphic
          pose={activePose}
          isBlinking={isBlinking}
          accentColor={accentColor}
        />
      </div>

      <div
        aria-hidden="true"
        className="shaky-centerpiece-reflection"
        style={{opacity: reflectionOpacity}}
      >
        <CuteMascotGraphic
          pose={activePose}
          isBlinking={isBlinking}
          accentColor={accentColor}
          isReflection
        />
      </div>
    </div>
  );
}

function CuteMascotGraphic({
  pose,
  isBlinking,
  accentColor,
  isReflection = false,
}: {
  pose: Pose;
  isBlinking: boolean;
  accentColor: string;
  isReflection?: boolean;
}) {
  const sfx = isReflection ? 'Ref' : 'Main';
  const leftArmTransform =
    pose === 'right'
      ? 'rotate(24 128 242)'
      : pose === 'turn'
        ? 'rotate(48 128 242)'
        : 'rotate(0 128 242)';
  const rightArmTransform =
    pose === 'left'
      ? 'rotate(-24 292 242)'
      : pose === 'turn'
        ? 'rotate(-48 292 242)'
        : 'rotate(0 292 242)';
  const leftLegY = pose === 'left' ? -7 : 0;
  const rightLegY = pose === 'right' ? -7 : 0;

  return (
    <svg
      viewBox="0 0 420 420"
      className="w-full h-full drop-shadow-[0_26px_44px_rgba(0,0,0,0.34)]"
      style={{
        transform: POSE_TRANSFORMS[pose],
        transition: 'transform 130ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <defs>
        <radialGradient id={`hoodShell${sfx}`} cx="38%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#f5effb" />
          <stop offset="100%" stopColor="#dfd5ef" />
        </radialGradient>
        <radialGradient id={`faceSkin${sfx}`} cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#fff9f4" />
          <stop offset="75%" stopColor="#ffece0" />
          <stop offset="100%" stopColor="#f8d8c8" />
        </radialGradient>
        <linearGradient
          id={`shoeAccent${sfx}`}
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor="#ff8fdd" />
          <stop offset="50%" stopColor={accentColor} />
          <stop offset="100%" stopColor="#00f0ff" />
        </linearGradient>
      </defs>

      {/* Cute floating sparkles around mascot */}
      <g opacity={isReflection ? 0.3 : 0.95}>
        <path
          d={
            pose === 'right'
              ? 'M78 112 L83 125 L96 130 L83 135 L78 148 L73 135 L60 130 L73 125 Z'
              : 'M74 118 L78 128 L88 132 L78 136 L74 146 L70 136 L60 132 L70 128 Z'
          }
          fill="#ffe600"
        />
        <path
          d={
            pose === 'left'
              ? 'M344 134 C344 126, 354 124, 358 131 C362 124, 372 126, 372 134 C372 144, 358 152, 358 152 C358 152, 344 144, 344 134 Z'
              : 'M340 140 C340 133, 349 131, 353 138 C357 131, 366 133, 366 140 C366 149, 353 156, 353 156 C353 156, 340 149, 340 140 Z'
          }
          fill="#ff8fdd"
        />
        <circle cx="332" cy="96" r="5.5" fill="#00f0ff" />
        <circle cx="94" cy="212" r="4" fill="#ffffff" opacity="0.85" />
      </g>

      {/* Chubby legs + chunky kawaii sneakers */}
      <g transform={`translate(0, ${leftLegY})`}>
        <rect
          x="160"
          y="302"
          width="34"
          height="46"
          rx="17"
          fill="#2b2638"
        />
        {/* Left Sneaker */}
        <path
          d="M148 344 C148 331, 168 328, 194 334 C202 336, 203 356, 194 358 L156 358 C149 358, 148 351, 148 344 Z"
          fill={`url(#shoeAccent${sfx})`}
        />
        <rect x="148" y="352" width="54" height="8" rx="4" fill="#ffffff" />
      </g>

      <g transform={`translate(0, ${rightLegY})`}>
        <rect
          x="226"
          y="302"
          width="34"
          height="46"
          rx="17"
          fill="#2b2638"
        />
        {/* Right Sneaker */}
        <path
          d="M272 344 C272 331, 252 328, 226 334 C218 336, 217 356, 226 358 L264 358 C271 358, 272 351, 272 344 Z"
          fill={`url(#shoeAccent${sfx})`}
        />
        <rect x="218" y="352" width="54" height="8" rx="4" fill="#ffffff" />
      </g>

      {/* Cozy oversized hoodie sleeves / waving paws */}
      <g transform={leftArmTransform}>
        <path
          d="M136 238 C100 242, 86 266, 98 286 C108 300, 134 294, 146 274 Z"
          fill={`url(#hoodShell${sfx})`}
        />
        <circle cx="104" cy="279" r="14" fill={`url(#faceSkin${sfx})`} />
      </g>

      <g transform={rightArmTransform}>
        <path
          d="M284 238 C320 242, 334 266, 322 286 C312 300, 286 294, 274 274 Z"
          fill={`url(#hoodShell${sfx})`}
        />
        <circle cx="316" cy="279" r="14" fill={`url(#faceSkin${sfx})`} />
      </g>

      {/* Plump cozy hoodie body */}
      <path
        d="M138 228 C132 288, 144 322, 210 322 C276 322, 288 288, 282 228 Z"
        fill={`url(#hoodShell${sfx})`}
      />

      {/* Hoodie kangaroo pocket */}
      <path
        d="M168 272 L252 272 C258 294, 248 306, 210 306 C172 306, 162 294, 168 272 Z"
        fill="#ebe3f7"
      />
      <text
        x="210"
        y="293"
        textAnchor="middle"
        fill="#4f4369"
        fontSize="11"
        fontWeight="800"
        letterSpacing="2"
        fontFamily="Comfortaa, sans-serif"
      >
        AUREVÉ
      </text>

      {/* Cute fluffy bear ears on hood */}
      <g>
        <circle cx="128" cy="108" r="36" fill={`url(#hoodShell${sfx})`} />
        <circle cx="129" cy="110" r="20" fill="#ff9ec2" />
        <circle cx="292" cy="108" r="36" fill={`url(#hoodShell${sfx})`} />
        <circle cx="291" cy="110" r="20" fill="#ff9ec2" />
      </g>

      {/* Big round plush hood */}
      <ellipse cx="210" cy="166" rx="112" ry="96" fill={`url(#hoodShell${sfx})`} />

      {/* Hood inner rim shadow */}
      <ellipse cx="210" cy="172" rx="88" ry="74" fill="#e2d7f2" />

      {/* Warm cute kawaii face */}
      <ellipse cx="210" cy="174" rx="82" ry="68" fill={`url(#faceSkin${sfx})`} />

      {/* Hoodie drawstrings */}
      <path
        d="M188 238 C184 252, 184 264, 187 272"
        fill="none"
        stroke="#d3c5eb"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="187" cy="274" r="4.5" fill={`url(#shoeAccent${sfx})`} />
      <path
        d="M232 238 C236 252, 236 264, 233 272"
        fill="none"
        stroke="#d3c5eb"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="233" cy="274" r="4.5" fill={`url(#shoeAccent${sfx})`} />

      {/* Rosy cheeks */}
      <ellipse
        cx="162"
        cy="192"
        rx="14"
        ry="8.5"
        fill="#ff7eb3"
        opacity="0.58"
      />
      <ellipse
        cx="258"
        cy="192"
        rx="14"
        ry="8.5"
        fill="#ff7eb3"
        opacity="0.58"
      />

      {/* Expressive glossy kawaii eyes */}
      {pose === 'turn' ? (
        <>
          <path
            d="M162 166 L180 175 L162 184"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M258 166 L240 175 L258 184"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Cute surprised O mouth */}
          <ellipse cx="210" cy="196" rx="8" ry="10" fill="#ff6b9d" stroke="#2a1f3d" strokeWidth="3.5" />
        </>
      ) : isBlinking ? (
        <>
          <path
            d="M160 174 Q173 182 186 174"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M234 174 Q247 182 260 174"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          {/* Little pink nose + happy :3 mouth */}
          <ellipse cx="210" cy="184" rx="5" ry="3.5" fill="#ff7eb3" />
          <path
            d="M198 193 Q204 201 210 193 Q216 201 222 193"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          {/* Left glossy eye */}
          <ellipse cx="173" cy="173" rx="14.5" ry="17" fill="#231b2e" />
          <ellipse cx="173" cy="182" rx="8" ry="4" fill={accentColor} opacity="0.45" />
          <circle cx="168" cy="166" r="5.5" fill="#ffffff" />
          <circle cx="179" cy="178" r="2.6" fill="#ffffff" />

          {/* Right glossy eye */}
          <ellipse cx="247" cy="173" rx="14.5" ry="17" fill="#231b2e" />
          <ellipse cx="247" cy="182" rx="8" ry="4" fill={accentColor} opacity="0.45" />
          <circle cx="242" cy="166" r="5.5" fill="#ffffff" />
          <circle cx="253" cy="178" r="2.6" fill="#ffffff" />

          {/* Cute tiny nose & kawaii smile */}
          <ellipse cx="210" cy="184" rx="5" ry="3.5" fill="#ff7eb3" />
          <path
            d="M198 193 Q204 201 210 193 Q216 201 222 193"
            fill="none"
            stroke="#2a1f3d"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
