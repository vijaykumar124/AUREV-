import {useState} from 'react';
import {Mascot3DCanvas} from '~/components/Mascot3DCanvas';
import type {Mascot3DMood} from '~/lib/aureveBot3d';

export type MascotMood = Mascot3DMood;

interface KineticCenterpieceProps {
  accentColor: string;
  scrollProgress: number;
  visible: boolean;
  mood: MascotMood;
  spinToken: number;
  onMascotTap: (originX: number, originY: number) => void;
  onFastSwipe: (originX: number, originY: number) => void;
}

/**
 * Fixed WebGL 3D Interactive Mascot Stage:
 * - Volumetric Three.js Muse character with plush fur shells and soft studio lighting
 * - Drag 360° free rotation, mouse cursor tracking, Dance / 360° Spin / Love / Naughty moods
 * - Smooth 180° real 3D turn-around back-view dance ("ulta") when scrolling down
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
  const [isHoverLove, setIsHoverLove] = useState(false);

  const isBackView = scrollProgress > 0.12;
  const activeMood: MascotMood =
    isHoverLove && mood === 'dance' ? 'love' : mood;

  const scale = 1 - Math.min(1, Math.max(0, scrollProgress)) * 0.25;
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
        className="shaky-centerpiece-interactive"
        style={{
          transform: `scale(${scale.toFixed(3)})`,
        }}
      >
        <div
          aria-hidden="true"
          className="muse-3d-floor-aura"
          style={{backgroundColor: glowColor}}
        />

        <Mascot3DCanvas
          accentColor={accentColor}
          scrollProgress={scrollProgress}
          mood={mood}
          spinToken={spinToken}
          isHovering={isHoverLove}
          onHoverChange={setIsHoverLove}
          onTap={onMascotTap}
          onFastSwipe={onFastSwipe}
        />
      </div>
    </div>
  );
}
