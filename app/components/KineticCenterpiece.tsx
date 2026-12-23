import {type CSSProperties, useCallback, useEffect, useRef, useState} from 'react';
import mascotArmL from '~/assets/mascot-arm-l.png';
import mascotArmR from '~/assets/mascot-arm-r.png';
import mascotBackTorso from '~/assets/mascot-back-torso.png';
import mascotFaceBlink from '~/assets/mascot-face-blink.png';
import mascotFaceLove from '~/assets/mascot-face-love.png';
import mascotFaceNaughty from '~/assets/mascot-face-naughty.png';
import mascotFaceTurn from '~/assets/mascot-face-turn.png';
import mascotLegL from '~/assets/mascot-leg-l.png';
import mascotLegR from '~/assets/mascot-leg-r.png';
import mascotTorso from '~/assets/mascot-torso.png';

export type MascotMood = 'dance' | 'love' | 'naughty';

interface FloatingParticle {
  id: number;
  kind: 'heart' | 'spark' | 'wink';
  leftPct: number;
  topPct: number;
  driftPx: number;
  color: string;
  size: number;
}

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  mood: MascotMood;
  spinToken: number;
  onMascotTap: (originX: number, originY: number) => void;
  onFastSwipe: (originX: number, originY: number) => void;
}

const PARTICLE_COLORS = ['#ff4791', '#ff8fdd', '#ffe600', '#00f0ff', '#ffffff'];

/**
 * Fixed 60fps articulated plush mascot centerpiece:
 * - Front view at top with Dance, 360° Spin, Love ♥, and Naughty :P moods
 * - Turns around (3D 180° flip to back view) when scrolling down into narrative
 */
export function KineticCenterpiece({
  accentColor,
  scrollProgress,
  visible,
  mood,
  spinToken,
  onMascotTap,
  onFastSwipe,
}: KineticCenterpieceProps) {
  const [isTurned, setIsTurned] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [isHoverLove, setIsHoverLove] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);
  const [flingOffset, setFlingOffset] = useState(0);
  const [particles, setParticles] = useState<FloatingParticle[]>([]);

  const lastMouseRef = useRef<{x: number; time: number}>({x: 0, time: 0});
  const cooldownRef = useRef(0);
  const particleIdRef = useRef(0);

  // Turns around to back-view ("ulta") when user scrolls down past hero top
  const isBackView = scrollProgress > 0.12;

  const spawnParticles = useCallback(
    (kind: FloatingParticle['kind'], count: number) => {
      const batch: FloatingParticle[] = [];
      for (let i = 0; i < count; i++) {
        const id = ++particleIdRef.current;
        const spread = ((id % 7) - 3) * 18;
        batch.push({
          id,
          kind,
          leftPct: 24 + ((id * 17) % 52),
          topPct: 22 + ((id * 13) % 36),
          driftPx: spread,
          color: PARTICLE_COLORS[id % PARTICLE_COLORS.length],
          size: 16 + (id % 4) * 5,
        });
      }
      setParticles((prev) => [...prev.slice(-14), ...batch]);
      window.setTimeout(() => {
        const ids = new Set(batch.map((b) => b.id));
        setParticles((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 1400);
    },
    [],
  );

  // Periodic natural eye blinks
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

  // Periodic automatic 360° twirl & ambient particles based on active mood
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(
      () => {
        if (isBackView) {
          spawnParticles('wink', 2);
        } else if (mood === 'love' || isHoverLove) {
          spawnParticles('heart', 3);
        } else if (mood === 'naughty') {
          spawnParticles('wink', 2);
        } else {
          setIsSpinning(true);
          spawnParticles('spark', 4);
          window.setTimeout(() => setIsSpinning(false), 900);
        }
      },
      isBackView
        ? 1500
        : mood === 'love'
          ? 950
          : mood === 'naughty'
            ? 1400
            : 7500,
    );

    return () => window.clearInterval(timer);
  }, [mood, isHoverLove, isBackView, spawnParticles]);

  // Replay 360° spin whenever Spin button / token triggers
  useEffect(() => {
    if (spinToken === 0) return;
    setIsSpinning(false);
    const raf = requestAnimationFrame(() => {
      setIsSpinning(true);
      spawnParticles('spark', 7);
    });
    const t = window.setTimeout(() => setIsSpinning(false), 900);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [spinToken, spawnParticles]);

  // Burst hearts or cheeky sparks when mood changes
  useEffect(() => {
    if (mood === 'love') {
      spawnParticles('heart', 6);
    } else if (mood === 'naughty') {
      spawnParticles('wink', 5);
    }
  }, [mood, spawnParticles]);

  const triggerFling = (
    clientX: number,
    clientY: number,
    direction: number,
  ) => {
    const now = Date.now();
    if (now - cooldownRef.current < 520) return;
    cooldownRef.current = now;

    setIsTurned(true);
    setIsSpinning(true);
    setFlingOffset(direction * 42);
    spawnParticles('spark', 6);
    onFastSwipe(clientX, clientY);

    window.setTimeout(() => setFlingOffset(0), 260);
    window.setTimeout(() => {
      setIsTurned(false);
      setIsSpinning(false);
    }, 880);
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

  const activeMood: MascotMood =
    isHoverLove && mood === 'dance' ? 'love' : mood;
  const scale = 1 - Math.min(1, Math.max(0, scrollProgress)) * 0.364;
  const reflectionOpacity =
    scrollProgress >= 0.75 ? 0 : 0.34 * (1 - scrollProgress / 0.75);

  const glowColor =
    activeMood === 'love'
      ? '#ff4791'
      : activeMood === 'naughty' || isBackView
        ? '#ffe600'
        : accentColor;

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
        aria-label="Tap cute AUREVÉ mascot to trigger spin, love, or naughty expression"
        className="shaky-centerpiece-interactive"
        onMouseEnter={() => {
          setIsHoverLove(true);
          spawnParticles('heart', 4);
        }}
        onMouseLeave={() => setIsHoverLove(false)}
        onMouseMove={handleMouseMove}
        onClick={(e) => {
          spawnParticles(activeMood === 'naughty' ? 'wink' : 'heart', 5);
          onMascotTap(e.clientX, e.clientY);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            spawnParticles('heart', 5);
            onMascotTap(window.innerWidth / 2, window.innerHeight / 2);
          }
        }}
        style={{
          transform: `translate3d(${flingOffset}px, 0, 0) scale(${scale.toFixed(3)})`,
        }}
      >
        <div
          aria-hidden="true"
          className="absolute bottom-14 w-60 h-11 rounded-full blur-2xl opacity-55 pointer-events-none transition-colors duration-300"
          style={{backgroundColor: glowColor}}
        />

        {/* Floating Love Hearts / Stars / Cheeky Sparkles */}
        {particles.map((p) => (
          <div
            key={p.id}
            aria-hidden="true"
            className="mascot-float-particle"
            style={
              {
                left: `${p.leftPct}%`,
                top: `${p.topPct}%`,
                '--drift': `${p.driftPx}px`,
                width: `${p.size}px`,
                height: `${p.size}px`,
              } as CSSProperties
            }
          >
            <ParticleIcon kind={p.kind} color={p.color} />
          </div>
        ))}

        <div className="mascot-flip-wrap relative w-[92%] aspect-[481/499] drop-shadow-[0_24px_38px_rgba(0,0,0,0.42)]">
          <div className={`mascot-flipper ${isBackView ? 'is-back-view' : ''}`}>
            <div className="mascot-flip-face">
              <MascotRig
                mood={activeMood}
                isTurned={isTurned}
                isSpinning={isSpinning}
                isBlinking={isBlinking}
              />
            </div>
            <div className="mascot-flip-face mascot-flip-back">
              <MascotRig
                mood={activeMood}
                isTurned={isTurned}
                isSpinning={isSpinning}
                isBlinking={false}
                isBack
              />
            </div>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="shaky-centerpiece-reflection flex items-end justify-center"
        style={{opacity: reflectionOpacity}}
      >
        <div className="mascot-flip-wrap w-[330px] aspect-[481/499] shrink-0 -mb-[54px]">
          <div className={`mascot-flipper ${isBackView ? 'is-back-view' : ''}`}>
            <div className="mascot-flip-face">
              <MascotRig
                mood={activeMood}
                isTurned={isTurned}
                isSpinning={isSpinning}
                isBlinking={isBlinking}
                decorative
              />
            </div>
            <div className="mascot-flip-face mascot-flip-back">
              <MascotRig
                mood={activeMood}
                isTurned={isTurned}
                isSpinning={isSpinning}
                isBlinking={false}
                isBack
                decorative
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MascotRig({
  mood,
  isTurned,
  isSpinning,
  isBlinking,
  isBack = false,
  decorative = false,
}: {
  mood: MascotMood;
  isTurned: boolean;
  isSpinning: boolean;
  isBlinking: boolean;
  isBack?: boolean;
  decorative?: boolean;
}) {
  const modeClass = isSpinning
    ? 'is-spinning'
    : isTurned
      ? 'is-turned'
      : isBack
        ? 'is-back-dance'
        : mood === 'love'
          ? 'is-love'
          : mood === 'naughty'
            ? 'is-naughty'
            : '';

  return (
    <div className={`mascot-rig-stage ${modeClass}`}>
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
        src={isBack ? mascotBackTorso : mascotTorso}
        alt={decorative ? '' : 'AUREVÉ interactive plush mascot'}
        draggable={false}
        className="mascot-part"
      />

      {!isBack &&
        (isTurned ? (
          <img
            src={mascotFaceTurn}
            alt=""
            draggable={false}
            className="mascot-part"
          />
        ) : mood === 'love' ? (
          <img
            src={mascotFaceLove}
            alt=""
            draggable={false}
            className="mascot-part"
          />
        ) : mood === 'naughty' ? (
          <img
            src={mascotFaceNaughty}
            alt=""
            draggable={false}
            className="mascot-part"
          />
        ) : (
          isBlinking && (
            <img
              src={mascotFaceBlink}
              alt=""
              draggable={false}
              className="mascot-part"
            />
          )
        ))}
    </div>
  );
}

function ParticleIcon({
  kind,
  color,
}: {
  kind: FloatingParticle['kind'];
  color: string;
}) {
  if (kind === 'heart') {
    return (
      <svg viewBox="0 0 24 24" className="w-full h-full drop-shadow">
        <path
          d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
          fill={color}
        />
      </svg>
    );
  }
  if (kind === 'wink') {
    return (
      <svg viewBox="0 0 24 24" className="w-full h-full drop-shadow">
        <path
          d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z"
          fill="#ffe600"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-full h-full drop-shadow">
      <path
        d="M12 1l2.8 7.5L22 11l-7.2 2.5L12 21l-2.8-7.5L2 11l7.2-2.5z"
        fill={color}
      />
    </svg>
  );
}
