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
 * Full-Viewport Fixed WebGL 3D Interactive Mascot Stage:
 * - Renders edge-to-edge for Superman flight & antenna drop anywhere on ground
 * - Syncs floor aura, hit-proxy, and HUD pill dynamically with robot's screen position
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
      <Mascot3DCanvas
        accentColor={accentColor}
        glowColor={glowColor}
        scrollProgress={scrollProgress}
        mood={mood}
        spinToken={spinToken}
        isHovering={isHoverLove}
        onHoverChange={setIsHoverLove}
        onTap={onMascotTap}
        onFastSwipe={onFastSwipe}
      />
    </div>
  );
}
