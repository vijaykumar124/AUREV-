import {useEffect, useRef, useState} from 'react';
import type * as THREE from 'three';
import {
  buildAureveBot3DRig,
  type AureveBot3DRig,
  type Mascot3DMood,
} from '~/lib/aureveBot3d';

type RocketPhase = 'idle' | 'charging' | 'flying' | 'landing';
type GrabPhase =
  | 'none'
  | 'grabbed'
  | 'falling'
  | 'crashed'
  | 'walking'
  | 'teasing';
type HitTarget = 'antenna' | 'bag' | 'body' | 'none';

interface HudSnapshot {
  rocketPhase: RocketPhase;
  grabPhase: GrabPhase;
  pct: number;
  hoverTarget: HitTarget;
  screenX: number;
  screenY: number;
}

interface Mascot3DCanvasProps {
  accentColor: string;
  glowColor: string;
  scrollProgress: number;
  mood: Mascot3DMood;
  spinToken: number;
  isHovering: boolean;
  onHoverChange: (hovering: boolean) => void;
  onTap: (clientX: number, clientY: number) => void;
  onFastSwipe: (clientX: number, clientY: number) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function evalSupermanFlightPos(
  u: number,
  maxX: number,
  maxY: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const env = Math.sin(u * Math.PI);
  const px = Math.sin(u * Math.PI * 2.0) * maxX * env;
  const py = env * (maxY * 0.72 + Math.cos(u * Math.PI * 3.0) * (maxY * 0.36));
  const pz = Math.sin(u * Math.PI * 3.0) * 0.75 * env;
  return out.set(px, py, pz);
}

/**
 * Interactive WebGL Three.js 3D AUREVÉ Toy Bot Canvas:
 * - Pinch & drag the top antenna orb to lift AUREVÉ anywhere across the screen in pain
 * - Releasing drops AUREVÉ under real gravity, crashing dazed onto the ground wherever dropped
 * - Hold rear backpack to charge twin-thruster Superman flight across the viewport
 * - Supports 360° body drag, scroll-driven back-view ulta dance, and Dance/Love/Naughty moods
 */
export function Mascot3DCanvas({
  accentColor,
  glowColor,
  scrollProgress,
  mood,
  spinToken,
  isHovering,
  onHoverChange,
  onTap,
  onFastSwipe,
}: Mascot3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>({
    rocketPhase: 'idle',
    grabPhase: 'none',
    pct: 0,
    hoverTarget: 'none',
    screenX: 0,
    screenY: 0,
  });

  const stateRef = useRef({
    accentColor,
    scrollProgress,
    mood,
    isHovering,
  });
  stateRef.current = {
    accentColor,
    scrollProgress,
    mood,
    isHovering,
  };

  const callbacksRef = useRef({onTap, onFastSwipe});
  callbacksRef.current = {onTap, onFastSwipe};

  const animRef = useRef({
    spinRemaining: 0,
    jumpTimer: 0,
    jumpStrength: 0,
    dragYaw: 0,
    dragPitch: 0,
    dragVelX: 0,
    idleSinceDrag: 0,
    dragging: false,
    pointerX: 0,
    pointerY: 0,
    rawClientX: -9999,
    rawClientY: -9999,
    lastClientX: 0,
    lastMoveTime: 0,
    swipeCooldown: 0,
    burstQueue: [] as Array<{kind: 'heart' | 'star' | 'spark'; count: number}>,

    // Rocket Pack State Machine
    rocketPhase: 'idle' as RocketPhase,
    hoverTarget: 'none' as HitTarget,
    chargeHoldActive: false,
    chargeAmount: 0,
    flightTime: 0,
    flightDuration: 4.0,
    landingTime: 0,
    exhaustAccum: 0,

    // Antenna Lift / Gravity Fall / Floor Crash State Machine
    grabPhase: 'none' as GrabPhase,
    restingX: 0,
    botX: 0,
    botY: 0,
    velX: 0,
    velY: 0,
    targetGrabX: 0,
    targetGrabY: 0,
    prevGrabTargetX: 0,
    swingZ: 0,
    swingVelZ: 0,
    crashTime: 0,
    crashSide: 1,
    crashImpact: 1,
    painBurstTimer: 0,
    walkYaw: 0,
    teaseTime: 0,
  });

  const hitClassifyRef = useRef<(clientX: number, clientY: number) => HitTarget>(
    () => 'none',
  );
  const unprojectAntennaTargetRef = useRef<
    (clientX: number, clientY: number, heroScale: number) => {x: number; y: number}
  >(() => ({x: 0, y: 0}));

  const prevSpinTokenRef = useRef(spinToken);
  useEffect(() => {
    if (spinToken === prevSpinTokenRef.current) return;
    prevSpinTokenRef.current = spinToken;
    const anim = animRef.current;
    if (anim.rocketPhase === 'idle' && anim.grabPhase === 'none') {
      anim.spinRemaining += Math.PI * 2;
      anim.jumpTimer = 0.65;
      anim.jumpStrength = 0.42;
      anim.burstQueue.push({kind: 'spark', count: 7});
    }
  }, [spinToken]);

  const prevMoodRef = useRef<Mascot3DMood>(mood);
  useEffect(() => {
    if (mood === prevMoodRef.current) return;
    prevMoodRef.current = mood;
    if (mood === 'love') {
      animRef.current.burstQueue.push({kind: 'heart', count: 7});
      animRef.current.jumpTimer = 0.52;
      animRef.current.jumpStrength = 0.28;
    } else if (mood === 'naughty') {
      animRef.current.burstQueue.push({kind: 'star', count: 6});
      animRef.current.jumpTimer = 0.46;
      animRef.current.jumpStrength = 0.24;
    }
  }, [mood]);

  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      animRef.current.pointerX = clamp((e.clientX / vw) * 2 - 1, -1, 1);
      animRef.current.pointerY = clamp((e.clientY / vh) * 2 - 1, -1, 1);
      animRef.current.rawClientX = e.clientX;
      animRef.current.rawClientY = e.clientY;
    };
    window.addEventListener('pointermove', onWindowMove, {passive: true});
    return () => window.removeEventListener('pointermove', onWindowMove);
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let rig: AureveBot3DRig | null = null;
    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let removeWindowResize: (() => void) | null = null;

    const initThree = async () => {
      try {
        const THREE = await import('three');
        if (disposed || !hostRef.current) return;

        const width = Math.max(300, window.innerWidth || container.clientWidth);
        const height = Math.max(300, window.innerHeight || container.clientHeight);

        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        container.replaceChildren(renderer.domElement);

        const scene = new THREE.Scene();

        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x141928);

        const makePanel = (
          w: number,
          h: number,
          color: number,
          pos: [number, number, number],
        ) => {
          const geo = new THREE.PlaneGeometry(w, h);
          const mat = new THREE.MeshBasicMaterial({color});
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(...pos);
          mesh.lookAt(0, 0, 0);
          envScene.add(mesh);
          return () => {
            geo.dispose();
            mat.dispose();
          };
        };

        const cleanupPanels = [
          makePanel(7, 4, 0xffffff, [-2.8, 4.2, 4.0]),
          makePanel(4, 6, 0xb8f3ff, [4.2, 1.4, 2.5]),
          makePanel(4, 6, 0xffd0e6, [-4.0, 1.0, -3.2]),
          makePanel(6, 3, 0xe8f0ff, [0, 5.2, -1.5]),
        ];

        pmremTarget = pmrem.fromScene(envScene, 0.04);
        scene.environment = pmremTarget.texture;
        scene.environmentIntensity = 0.65;
        for (const fn of cleanupPanels) fn();
        pmrem.dispose();

        const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
        let currentDesiredSpan = 2.904;
        let currentPxPerUnit = 192.84;

        const syncCameraFrustum = (w: number, h: number) => {
          camera.aspect = w / h;
          const refPx = w <= 480 ? 290 : w <= 768 ? 390 : 560;
          currentPxPerUnit = refPx / 2.904;
          currentDesiredSpan = 2.904 * (h / refPx);
          const camZ =
            currentDesiredSpan / (2 * Math.tan(THREE.MathUtils.degToRad(34) / 2));
          camera.position.set(0, 0.12, camZ);
          camera.lookAt(0, 0.04, 0);
          camera.updateProjectionMatrix();
        };
        syncCameraFrustum(width, height);

        const hemi = new THREE.HemisphereLight(0xffffff, 0x3b486b, 1.35);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
        keyLight.position.set(-2.5, 4.0, 4.5);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 16;
        keyLight.shadow.camera.left = -4;
        keyLight.shadow.camera.right = 4;
        keyLight.shadow.camera.top = 4;
        keyLight.shadow.camera.bottom = -4;
        scene.add(keyLight);

        const rimCyan = new THREE.DirectionalLight(0x8beeff, 1.35);
        rimCyan.position.set(3.2, 2.2, -3.4);
        scene.add(rimCyan);

        const rimPink = new THREE.DirectionalLight(0xff92c8, 1.05);
        rimPink.position.set(-3.2, 1.8, -3.0);
        scene.add(rimPink);

        const floorBounce = new THREE.PointLight(0x00e5ff, 1.45, 9);
        floorBounce.position.set(0, -1.7, 1.1);
        scene.add(floorBounce);

        rig = buildAureveBot3DRig(THREE);
        scene.add(rig.root);
        scene.add(rig.exhaustGroup);
        setWebglReady(true);

        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const mainHitTargets = [
          rig.bodyMesh,
          rig.backPackHitMesh,
          rig.packScreen,
          rig.nozzleL,
          rig.nozzleR,
        ];

        const classifyHit = (clientX: number, clientY: number): HitTarget => {
          if (!renderer || !rig || clientX < 0 || clientY < 0) return 'none';
          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return 'none';
          ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);

          const antHits = raycaster.intersectObject(rig.antennaHitMesh, false);
          if (antHits.length > 0) return 'antenna';

          const hits = raycaster.intersectObjects(mainHitTargets, false);
          if (hits.length > 0) {
            return hits[0].object === rig.bodyMesh ? 'body' : 'bag';
          }
          return 'none';
        };
        hitClassifyRef.current = classifyHit;

        const unprojectAntennaTarget = (
          clientX: number,
          clientY: number,
          heroScale: number,
        ) => {
          if (!renderer) return {x: 0, y: 0};
          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return {x: 0, y: 0};
          ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);
          const tPlane = -raycaster.ray.origin.z / (raycaster.ray.direction.z || -1);
          const wx = raycaster.ray.origin.x + raycaster.ray.direction.x * tPlane;
          const wy = raycaster.ray.origin.y + raycaster.ray.direction.y * tPlane;

          const maxX = Math.max(0.85, (currentDesiredSpan * camera.aspect) * 0.43);
          const maxY = Math.max(0.6, currentDesiredSpan * 0.43 - 1.05 * heroScale);
          return {
            x: clamp(wx, -maxX, maxX),
            y: clamp(wy - 0.94 * heroScale, 0, maxY),
          };
        };
        unprojectAntennaTargetRef.current = unprojectAntennaTarget;

        const handleResize = () => {
          if (!renderer || !container) return;
          const w = Math.max(240, window.innerWidth || container.clientWidth);
          const h = Math.max(240, window.innerHeight || container.clientHeight);
          syncCameraFrustum(w, h);
          renderer.setSize(w, h);
        };

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleResize);
          resizeObserver.observe(container);
        }
        window.addEventListener('resize', handleResize, {passive: true});
        removeWindowResize = () => window.removeEventListener('resize', handleResize);

        const prefersReduced = window.matchMedia(
          '(prefers-reduced-motion: reduce)',
        ).matches;

        let lastTime = performance.now();
        let elapsed = 0;
        let currentScrollYaw = 0;
        let currentLookYaw = 0;
        let currentLookPitch = 0;
        let ambientTimer = 0;
        let nextBlinkAt = 2.6;
        let blinkProgress = 0;
        let lastHudEmit = 0;

        const bounceColor = new THREE.Color();
        const antennaColorCyan = new THREE.Color(0x00f5ff);
        const antennaColorPink = new THREE.Color(0xff3d8f);
        const antennaColorGold = new THREE.Color(0xffe600);
        const antennaColorFlame = new THREE.Color(0xff6b00);

        const idleEuler = new THREE.Euler(0, 0, 0, 'YXZ');
        const idleQuat = new THREE.Quaternion();
        const flightPos = new THREE.Vector3();
        const posA = new THREE.Vector3();
        const posB = new THREE.Vector3();
        const velDir = new THREE.Vector3();
        const hintBelly = new THREE.Vector3();
        const rightAxis = new THREE.Vector3();
        const bellyAxis = new THREE.Vector3();
        const basisMat = new THREE.Matrix4();
        const flightQuat = new THREE.Quaternion();
        const worldTipL = new THREE.Vector3();
        const worldTipR = new THREE.Vector3();
        const worldTailDir = new THREE.Vector3();
        const landingStartPos = new THREE.Vector3();
        const landingStartQuat = new THREE.Quaternion();

        let wasLanding = false;

        const animate = (now: number) => {
          if (disposed || !renderer || !rig) return;
          rafId = requestAnimationFrame(animate);

          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;
          elapsed += prefersReduced ? 0 : dt;

          const {
            accentColor: curAccent,
            scrollProgress: curScroll,
            mood: curMood,
            isHovering: hovering,
          } = stateRef.current;
          const anim = animRef.current;

          const isBackMode = smoothstep(0.1, 0.24, curScroll) > 0.55;
          const activeMood: Mascot3DMood =
            hovering && curMood === 'dance' && !isBackMode ? 'love' : curMood;

          // When scrolling into narrative columns, glide back horizontally to X = 0 so text stays clear
          if (curScroll > 0.08 && anim.grabPhase === 'none') {
            anim.restingX += (0 - anim.restingX) * Math.min(1, dt * 4);
            anim.botX = anim.restingX;
          }

          // Hover hit-target detection (bag vs top antenna orb)
          if (
            anim.rocketPhase === 'idle' &&
            (anim.grabPhase === 'none' ||
              anim.grabPhase === 'walking' ||
              anim.grabPhase === 'teasing') &&
            !anim.dragging
          ) {
            anim.hoverTarget = classifyHit(anim.rawClientX, anim.rawClientY);
          } else if (anim.rocketPhase !== 'charging') {
            anim.hoverTarget = 'none';
          }

          const tintHex =
            anim.grabPhase === 'grabbed' || anim.grabPhase === 'falling'
              ? '#ff295d'
              : anim.grabPhase === 'crashed'
                ? '#ffe600'
                : anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying'
                  ? '#ff6a00'
                  : activeMood === 'love'
                    ? '#ff4791'
                    : activeMood === 'naughty' || isBackMode
                      ? '#ffe600'
                      : curAccent;
          bounceColor.set(tintHex);
          floorBounce.color.lerp(bounceColor, 0.12);
          floorBounce.position.x = rig.root.position.x;

          const targetOrbCol =
            anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying'
              ? antennaColorFlame
              : activeMood === 'love'
                ? antennaColorPink
                : activeMood === 'naughty' || isBackMode
                  ? antennaColorGold
                  : antennaColorCyan;
          if (anim.grabPhase !== 'grabbed' && anim.hoverTarget !== 'antenna') {
            rig.antennaOrbMat.color.lerp(targetOrbCol, 0.14);
            rig.antennaOrbMat.emissive.lerp(targetOrbCol, 0.14);
          }
          rig.setAntennaVisual(
            anim.hoverTarget === 'antenna',
            anim.grabPhase === 'grabbed',
            elapsed,
          );

          while (anim.burstQueue.length > 0) {
            const b = anim.burstQueue.shift()!;
            rig.spawnBurst(b.kind, b.count);
          }

          const backBlend = smoothstep(0.1, 0.24, curScroll);
          const targetScrollYaw = backBlend * Math.PI;
          currentScrollYaw += (targetScrollYaw - currentScrollYaw) * Math.min(1, dt * 8);

          if (
            Math.abs(anim.spinRemaining) > 0.001 &&
            anim.rocketPhase === 'idle' &&
            anim.grabPhase === 'none'
          ) {
            const dir = Math.sign(anim.spinRemaining);
            const mag = Math.abs(anim.spinRemaining);
            const spinStep = Math.min(
              mag,
              Math.max(mag * Math.min(1, dt * 7.5), dt * 4.4),
            );
            anim.dragYaw += spinStep * dir;
            anim.spinRemaining -= spinStep * dir;
          }

          if (!anim.dragging && anim.rocketPhase === 'idle' && anim.grabPhase === 'none') {
            anim.dragYaw += anim.dragVelX * dt;
            anim.dragVelX *= Math.pow(0.04, dt);
            anim.idleSinceDrag += dt;
            if (anim.idleSinceDrag > 2.2 && Math.abs(anim.spinRemaining) <= 0.001) {
              while (anim.dragYaw > Math.PI) anim.dragYaw -= Math.PI * 2;
              while (anim.dragYaw < -Math.PI) anim.dragYaw += Math.PI * 2;
              anim.dragYaw += (0 - anim.dragYaw) * Math.min(1, dt * 2.2);
              anim.dragPitch += (0 - anim.dragPitch) * Math.min(1, dt * 3.0);
            }
          }

          const parallaxSign = backBlend > 0.5 ? -0.45 : 1;
          const targetLookYaw =
            anim.rocketPhase === 'idle' && anim.grabPhase === 'none'
              ? anim.pointerX * 0.28 * parallaxSign
              : 0;
          const targetLookPitch =
            anim.rocketPhase === 'idle' && anim.grabPhase === 'none'
              ? anim.pointerY * 0.16
              : 0;
          currentLookYaw += (targetLookYaw - currentLookYaw) * Math.min(1, dt * 7);
          currentLookPitch += (targetLookPitch - currentLookPitch) * Math.min(1, dt * 7);

          const heroScale = 1 - clamp(curScroll, 0, 1) * 0.24;
          rig.root.scale.setScalar(heroScale);

          // Switch active OLED face & crash stars
          const isGrabPain =
            anim.grabPhase === 'grabbed' || anim.grabPhase === 'falling';
          const isCrashDizzy = anim.grabPhase === 'crashed';
          const isTeaseNaughty = anim.grabPhase === 'teasing';
          const isRocketActive =
            anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying';

          rig.painGroup.visible = isGrabPain;
          rig.dizzyGroup.visible = isCrashDizzy;
          rig.dizzyStarsPivot.visible = isCrashDizzy;
          rig.danceEyesGroup.visible =
            !isGrabPain &&
            !isCrashDizzy &&
            !isTeaseNaughty &&
            (isRocketActive || activeMood === 'dance');
          rig.loveEyesGroup.visible =
            !isGrabPain &&
            !isCrashDizzy &&
            !isTeaseNaughty &&
            !isRocketActive &&
            activeMood === 'love';
          rig.naughtyGroup.visible =
            isTeaseNaughty ||
            (!isGrabPain &&
              !isCrashDizzy &&
              !isRocketActive &&
              activeMood === 'naughty');

          if (isTeaseNaughty) {
            rig.tonguePivot.scale.setScalar(1.32);
            rig.tonguePivot.rotation.z = Math.sin(anim.teaseTime * 8.5) * 0.36;
            rig.tonguePivot.rotation.x =
              0.2 + Math.sin(anim.teaseTime * 5.2) * 0.12;
          } else {
            rig.tonguePivot.scale.setScalar(1);
          }

          if (isGrabPain) {
            // Animate sliding sweat droplet on pained cheek
            const sweatDrop = (elapsed * 1.8) % 1;
            rig.painSweat.position.y = 0.35 - sweatDrop * 0.085;
            rig.painSweat.scale.setScalar(1 - sweatDrop * 0.35);
          }

          if (isCrashDizzy) {
            rig.dizzyStarsPivot.rotation.y = elapsed * 6.5;
            rig.dizzyStarsPivot.position.y = 0.96 + Math.sin(elapsed * 8) * 0.04;
          }

          const eyeOffX =
            anim.grabPhase === 'walking'
              ? -Math.sign(anim.restingX) * 0.024
              : anim.rocketPhase === 'idle' && anim.grabPhase === 'none'
                ? anim.pointerX * 0.022
                : 0;
          const eyeOffY =
            anim.rocketPhase === 'charging'
              ? -0.015
              : anim.rocketPhase === 'flying'
                ? 0.022
                : anim.grabPhase === 'none'
                  ? -anim.pointerY * 0.015
                  : 0;
          rig.eyePivotL.position.x = -0.138 + eyeOffX;
          rig.eyePivotR.position.x = 0.138 + eyeOffX;
          rig.eyePivotL.position.y = 0.285 + eyeOffY;
          rig.eyePivotR.position.y = 0.285 + eyeOffY;

          if (!prefersReduced) {
            nextBlinkAt -= dt;
            if (nextBlinkAt <= 0 && blinkProgress === 0) {
              blinkProgress = 0.16;
              nextBlinkAt = 2.6 + Math.random() * 2.2;
            }
            let blinkScaleY = 1;
            if (blinkProgress > 0) {
              blinkProgress = Math.max(0, blinkProgress - dt);
              const phase = Math.sin((blinkProgress / 0.16) * Math.PI);
              blinkScaleY = 1 - phase * 0.88;
            }
            rig.eyePivotL.scale.y = blinkScaleY;
            rig.eyePivotR.scale.y = blinkScaleY;
          }

          // Ambient particle emissions when resting
          ambientTimer += dt;
          const ambientInterval = isBackMode
            ? 1.1
            : activeMood === 'love'
              ? 0.68
              : activeMood === 'naughty'
                ? 1.0
                : 3.6;
          if (
            !prefersReduced &&
            anim.rocketPhase === 'idle' &&
            anim.grabPhase === 'none' &&
            ambientTimer >= ambientInterval
          ) {
            ambientTimer = 0;
            if (isBackMode) rig.spawnBurst('star', 2);
            else if (activeMood === 'love') rig.spawnBurst('heart', 2);
            else if (activeMood === 'naughty') rig.spawnBurst('star', 2);
            else rig.spawnBurst('spark', 1);
          }

          let jumpY = 0;
          let jumpSquash = 0;
          if (anim.jumpTimer > 0) {
            anim.jumpTimer = Math.max(0, anim.jumpTimer - dt);
            const p = 1 - anim.jumpTimer / 0.65;
            jumpY = Math.sin(p * Math.PI) * anim.jumpStrength;
            jumpSquash = Math.sin(p * Math.PI) * 0.1;
          }

          let posX = 0;
          let posY = 0;
          let tiltZ = 0;
          let tiltX = 0;
          let scaleY = 1 + jumpSquash;
          let scaleXZ = 1 - jumpSquash * 0.5;
          let armZL = -0.14;
          let armZR = 0.14;
          let armXL = 0;
          let armXR = 0;
          let armYL = 0;
          let armYR = 0;
          let shoulderX = 0.62;
          let shoulderY = -0.02;
          let shoulderZ = 0.02;
          let legXL = 0;
          let legXR = 0;
          let legZL = -0.02;
          let legZR = 0.02;
          let antennaZ = 0;
          let antennaX = 0;

          if (anim.grabPhase === 'grabbed') {
            // Smooth follow cursor + pendulum lag + painful trembling + frantic limb kicking!
            const safeDt = Math.max(0.008, dt);
            const nextX =
              anim.botX + (anim.targetGrabX - anim.botX) * Math.min(1, safeDt * 20);
            const nextY =
              anim.botY + (anim.targetGrabY - anim.botY) * Math.min(1, safeDt * 20);
            anim.velX = clamp((nextX - anim.botX) / safeDt, -5.5, 5.5);
            anim.velY = clamp((nextY - anim.botY) / safeDt, -5.5, 5.5);
            anim.botX = nextX;
            anim.botY = nextY;

            const handAccelX = (anim.targetGrabX - anim.prevGrabTargetX) / safeDt;
            anim.prevGrabTargetX = anim.targetGrabX;
            anim.swingVelZ +=
              (-handAccelX * 0.28 - anim.swingZ * 30 - anim.swingVelZ * 4.5) * safeDt;
            anim.swingZ = clamp(anim.swingZ + anim.swingVelZ * safeDt, -0.68, 0.68);

            // Painful body shiver + slight elongation under gravity pull
            const shiver = Math.sin(elapsed * 32) * 0.045;
            tiltZ = anim.swingZ + shiver;
            tiltX = 0.1 + Math.sin(elapsed * 20) * 0.06;
            scaleY = 1.05;
            scaleXZ = 0.965;

            // Flailing arms reaching helplessly near head/antenna + frantic kicking legs
            armZL = -2.25 + Math.sin(elapsed * 20) * 0.45;
            armZR = 2.25 + Math.cos(elapsed * 20) * 0.45;
            armXL = 0.42 + Math.sin(elapsed * 16) * 0.25;
            armXR = 0.42 - Math.sin(elapsed * 16) * 0.25;
            legXL = Math.sin(elapsed * 24) * 0.62;
            legXR = -Math.sin(elapsed * 24) * 0.62;
            legZL = -0.14;
            legZR = 0.14;
            antennaZ = -tiltZ * 0.55;

            // Periodic hurt sweat/sparkle puffs while lifted
            anim.painBurstTimer += safeDt;
            if (anim.painBurstTimer >= 0.35) {
              anim.painBurstTimer = 0;
              rig.spawnBurst('star', 1);
            }

            rig.root.position.set(anim.botX, anim.botY, 0);
            idleEuler.set(tiltX, anim.dragYaw * 0.4, tiltZ);
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(0, 0, 0);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);
          } else if (anim.grabPhase === 'falling') {
            // Freefall under gravity wherever dropped, bouncing cleanly off screen side walls!
            const maxX = Math.max(0.85, (currentDesiredSpan * camera.aspect) * 0.43);
            anim.velY -= 13.5 * dt;
            anim.botX += anim.velX * dt;
            anim.botY += anim.velY * dt;

            if (anim.botX > maxX) {
              anim.botX = maxX;
              anim.velX *= -0.45;
            } else if (anim.botX < -maxX) {
              anim.botX = -maxX;
              anim.velX *= -0.45;
            }

            tiltZ = clamp(-anim.velX * 0.14 + Math.sin(elapsed * 16) * 0.18, -0.8, 0.8);
            tiltX = 0.22;
            armZL = -2.45 + Math.sin(elapsed * 24) * 0.35;
            armZR = 2.45 + Math.cos(elapsed * 24) * 0.35;
            legXL = Math.sin(elapsed * 26) * 0.55;
            legXR = -Math.sin(elapsed * 26) * 0.55;
            antennaX = -0.35;

            if (anim.botY <= 0) {
              // Hit ground right where dropped -> SPLAT / crash onto floor!
              anim.crashImpact = clamp(Math.abs(anim.velY) / 7, 0.45, 1.35);
              anim.crashSide = anim.velX !== 0 ? -Math.sign(anim.velX) : 1;
              anim.botY = 0;
              anim.velX *= 0.25;
              anim.velY = 0;
              anim.restingX = anim.botX;
              anim.grabPhase = 'crashed';
              anim.crashTime = 0;
              rig.spawnBurst('star', 6);
            }

            rig.root.position.set(anim.botX, Math.max(0, anim.botY), 0);
            idleEuler.set(tiltX, currentScrollYaw + anim.dragYaw * 0.35, tiltZ);
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(0, 0, 0);
            rig.bodyPivot.scale.set(0.95, 1.06, 0.95);
          } else if (anim.grabPhase === 'crashed') {
            // Crashed flat on the ground at dropped spot (small bounce -> knocked flat -> dizzy recovery -> stand up!)
            anim.crashTime += dt;
            const totalCrash = 1.65;
            const p = clamp(anim.crashTime / totalCrash, 0, 1);

            // Brief impact squash bounce in first 0.28s, then lying dazed until 0.72, then standing up by 1.0
            const fallT =
              p < 0.72 ? smoothstep(0, 0.14, p) : 1 - smoothstep(0.72, 1.0, p);
            const bounceY = p < 0.28 ? Math.sin((p / 0.28) * Math.PI) * 0.16 * anim.crashImpact : 0;
            const squashHit =
              p < 0.14 ? Math.sin((p / 0.14) * Math.PI) * 0.18 : 0;

            posY = bounceY - fallT * 0.42;
            tiltZ = fallT * 1.18 * anim.crashSide + Math.sin(elapsed * 12) * 0.04 * fallT;
            tiltX = fallT * 0.35;
            scaleY = 1 - squashHit;
            scaleXZ = 1 + squashHit * 0.55;

            // Arms splayed flat on the floor during splat, slowly pulling in on get-up
            armZL = THREE.MathUtils.lerp(-0.35, -1.65, fallT);
            armZR = THREE.MathUtils.lerp(0.35, 1.65, fallT);
            legXL = -0.25 * fallT;
            legXR = 0.2 * fallT;
            antennaZ = Math.sin(elapsed * 14) * 0.22;

            rig.root.position.set(anim.restingX, 0, 0);
            idleEuler.set(
              tiltX + anim.dragPitch,
              currentScrollYaw + anim.dragYaw,
              tiltZ,
            );
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(0, posY, 0);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

            if (p >= 1) {
              anim.botX = anim.restingX;
              anim.botY = 0;
              anim.swingZ = 0;
              anim.swingVelZ = 0;
              anim.walkYaw = 0;
              anim.grabPhase = Math.abs(anim.restingX) > 0.04 ? 'walking' : 'none';
              if (anim.grabPhase === 'none') {
                anim.restingX = 0;
              }
            }
          } else if (anim.grabPhase === 'walking') {
            // Walk step-by-step back home (x = 0) after recovering from floor crash!
            const distToHome = -anim.restingX;
            const walkDir = Math.sign(distToHome);
            const absDist = Math.abs(distToHome);

            if (absDist <= 0.025) {
              anim.restingX = 0;
              anim.botX = 0;
              anim.walkYaw = 0;
              anim.grabPhase = 'teasing';
              anim.teaseTime = 0;
              rig.spawnBurst('heart', 4);
              rig.spawnBurst('star', 4);
            } else {
              const stepDist = Math.min(absDist, 0.95 * dt);
              anim.restingX += walkDir * stepDist;
              anim.botX = anim.restingX;

              const arriveBlend = clamp(absDist / 0.3, 0, 1);
              const desiredWalkYaw = walkDir * 0.92 * arriveBlend;
              anim.walkYaw += (desiredWalkYaw - anim.walkYaw) * Math.min(1, dt * 7);

              const stride = elapsed * 12.5;
              const s = Math.sin(stride);
              const stepLift = Math.abs(s);

              posY = stepLift * 0.09;
              tiltZ = s * 0.11;
              tiltX = 0.06;
              legXL = s * 0.62;
              legXR = -s * 0.62;
              armXL = -s * 0.45;
              armXR = s * 0.45;
              armZL = -0.32;
              armZR = 0.32;
              antennaZ = -s * 0.18;
              antennaX = -0.14;
            }

            rig.root.position.set(anim.restingX, 0, 0);
            idleEuler.set(tiltX, currentScrollYaw + anim.walkYaw + anim.dragYaw, tiltZ);
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(0, posY, 0);
            rig.bodyPivot.scale.setScalar(1);
          } else if (anim.grabPhase === 'teasing') {
            // Reached home -> puts both hands up on head, sticks tongue out (:P), and jumps teasingly!
            anim.teaseTime += dt;
            const p = clamp(anim.teaseTime / 3.6, 0, 1);
            const poseBlend = Math.min(
              smoothstep(0, 0.12, p),
              smoothstep(1.0, 0.88, p),
            );

            shoulderX = THREE.MathUtils.lerp(0.62, 0.56, poseBlend);
            shoulderY = THREE.MathUtils.lerp(-0.02, 0.34, poseBlend);
            shoulderZ = THREE.MathUtils.lerp(0.02, 0.06, poseBlend);
            armXL = 0.18 * poseBlend;
            armXR = 0.18 * poseBlend;
            armYL = 2.9 * poseBlend;
            armYR = -2.9 * poseBlend;
            armZL =
              -2.45 * poseBlend +
              Math.sin(anim.teaseTime * 7.0) * 0.14 * poseBlend;
            armZR =
              2.45 * poseBlend -
              Math.cos(anim.teaseTime * 7.0) * 0.14 * poseBlend;

            const hop = Math.abs(Math.sin(anim.teaseTime * 5.8));
            posY = hop * 0.4;
            scaleY = 0.93 + hop * 0.13;
            scaleXZ = 1.04 - hop * 0.055;
            tiltZ = Math.sin(anim.teaseTime * 3.8) * 0.14;
            legXL = hop * 0.42;
            legXR = hop * 0.42;
            antennaZ = Math.sin(anim.teaseTime * 6.5) * 0.22;

            rig.root.position.set(0, 0, 0);
            idleEuler.set(0, currentScrollYaw + anim.dragYaw, tiltZ);
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(0, posY, 0);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

            if (p >= 1) {
              anim.grabPhase = 'none';
              anim.teaseTime = 0;
            }
          } else if (anim.rocketPhase === 'charging') {
            wasLanding = false;
            anim.chargeAmount = clamp(anim.chargeAmount + dt / 1.35, 0, 1);
            const ch = anim.chargeAmount;

            const shakeX = (Math.random() - 0.5) * 0.032 * ch;
            const shakeY = (Math.random() - 0.5) * 0.026 * ch;
            posX = shakeX;
            posY = -0.08 * ch + shakeY;
            tiltX = 0.14 * ch;
            scaleY = 1 - 0.075 * ch;
            scaleXZ = 1 + 0.045 * ch;
            armZL = -0.25 - ch * 0.35;
            armZR = 0.25 + ch * 0.35;
            armXL = 0.25 * ch;
            armXR = 0.25 * ch;
            legXL = -0.18 * ch;
            legXR = -0.18 * ch;
            antennaX = -0.3 * ch;
            antennaZ = Math.sin(elapsed * 32) * 0.14 * ch;

            rig.root.position.set(anim.restingX, 0, 0);
            idleEuler.set(
              anim.dragPitch + currentLookPitch + tiltX,
              currentScrollYaw + anim.dragYaw + currentLookYaw,
              tiltZ,
            );
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(posX, posY, 0);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

            rig.setChargeVisuals(ch, true, elapsed);
            rig.setFlamePower(0.16 + ch * 0.44, elapsed);

            anim.exhaustAccum += dt * (14 + ch * 24);
            while (anim.exhaustAccum >= 1) {
              anim.exhaustAccum -= 1;
              rig.nozzleTipL.getWorldPosition(worldTipL);
              rig.nozzleTipR.getWorldPosition(worldTipR);
              worldTailDir.set(0, -1, -0.35).normalize();
              rig.spawnExhaustAtWorld('flame', worldTipL, worldTailDir, 1.4);
              rig.spawnExhaustAtWorld('smoke', worldTipR, worldTailDir, 0.9);
            }
          } else if (anim.rocketPhase === 'flying') {
            wasLanding = false;
            anim.flightTime += dt;
            const u = clamp(anim.flightTime / anim.flightDuration, 0, 1);
            const fuelLeft = Math.max(0, 1 - u);

            const maxX = Math.max(0.85, Math.min(2.35, camera.aspect * 1.38));
            const maxY = 1.15;

            evalSupermanFlightPos(u, maxX, maxY, flightPos);
            // Smoothly blend launch offset back to center during takeoff
            flightPos.x += anim.restingX * (1 - smoothstep(0, 0.25, u));

            const uPrev = Math.max(0, u - 0.01);
            const uNext = Math.min(1, u + 0.01);
            evalSupermanFlightPos(uPrev, maxX, maxY, posA);
            evalSupermanFlightPos(uNext, maxX, maxY, posB);
            velDir.subVectors(posB, posA);
            if (velDir.lengthSq() < 1e-6) velDir.set(0, 1, 0);
            velDir.normalize();

            hintBelly.set(-velDir.x * 0.25, -0.35, 0.92).normalize();
            rightAxis.crossVectors(velDir, hintBelly);
            if (rightAxis.lengthSq() < 1e-5) rightAxis.set(1, 0, 0);
            else rightAxis.normalize();
            bellyAxis.crossVectors(rightAxis, velDir).normalize();
            basisMat.makeBasis(rightAxis, velDir, bellyAxis);
            flightQuat.setFromRotationMatrix(basisMat);

            const poseIn = smoothstep(0, 0.14, u);
            const poseOut = smoothstep(1.0, 0.88, u);
            const poseBlend = Math.min(poseIn, poseOut);

            rig.root.position.copy(flightPos);
            idleEuler.set(0, currentScrollYaw + anim.dragYaw, 0);
            idleQuat.setFromEuler(idleEuler);
            rig.bodyPivot.quaternion.copy(idleQuat).slerp(flightQuat, poseBlend);
            rig.bodyPivot.position.set(0, 0, 0);
            rig.bodyPivot.scale.set(0.96, 1.04, 0.96);

            armZR = THREE.MathUtils.lerp(0.35, 2.86, poseBlend);
            armXR = THREE.MathUtils.lerp(0, 0.28, poseBlend);
            armZL = THREE.MathUtils.lerp(-0.35, -0.34, poseBlend);
            armXL = THREE.MathUtils.lerp(0, 0.72, poseBlend);
            legXL = THREE.MathUtils.lerp(0, -0.44 + Math.sin(elapsed * 22) * 0.12, poseBlend);
            legXR = THREE.MathUtils.lerp(0, -0.28 - Math.sin(elapsed * 22) * 0.12, poseBlend);
            antennaX = -0.62 * poseBlend;
            antennaZ = Math.sin(elapsed * 28) * 0.18;

            rig.setChargeVisuals(fuelLeft, false, elapsed);
            const flameThrottle =
              fuelLeft > 0.2
                ? 1.15 + Math.sin(elapsed * 30) * 0.14
                : Math.max(
                    0.12,
                    (fuelLeft / 0.2) * (0.4 + Math.abs(Math.sin(elapsed * 55)) * 0.65),
                  );
            rig.setFlamePower(flameThrottle, elapsed);

            worldTailDir.copy(velDir).multiplyScalar(-1);
            anim.exhaustAccum += dt * (fuelLeft > 0.2 ? 56 : 24);
            while (anim.exhaustAccum >= 1) {
              anim.exhaustAccum -= 1;
              rig.nozzleTipL.getWorldPosition(worldTipL);
              rig.nozzleTipR.getWorldPosition(worldTipR);
              rig.spawnExhaustAtWorld(
                'flame',
                worldTipL,
                worldTailDir,
                2.5 + fuelLeft * 1.4,
              );
              rig.spawnExhaustAtWorld(
                'flame',
                worldTipR,
                worldTailDir,
                2.5 + fuelLeft * 1.4,
              );
              if (Math.random() < 0.45) {
                rig.spawnExhaustAtWorld('smoke', worldTipL, worldTailDir, 1.5);
              }
            }

            if (u >= 1) {
              anim.rocketPhase = 'landing';
              anim.landingTime = 0;
              anim.restingX = 0;
              rig.setFlamePower(0, elapsed);
              rig.setChargeVisuals(0, false, elapsed);
            }
          } else if (anim.rocketPhase === 'landing') {
            if (!wasLanding) {
              wasLanding = true;
              landingStartPos.copy(rig.root.position);
              landingStartQuat.copy(rig.bodyPivot.quaternion);
            }
            anim.landingTime += dt;
            const tLand = clamp(anim.landingTime / 0.65, 0, 1);
            const eased = tLand * tLand * (3 - 2 * tLand);

            rig.root.position.lerpVectors(landingStartPos, posA.set(0, 0, 0), eased);
            idleEuler.set(
              anim.dragPitch + currentLookPitch,
              currentScrollYaw + anim.dragYaw + currentLookYaw,
              0,
            );
            idleQuat.setFromEuler(idleEuler);
            rig.bodyPivot.quaternion
              .copy(landingStartQuat)
              .slerp(idleQuat, eased);

            rig.bodyPivot.position.set(0, Math.sin(eased * Math.PI) * 0.1, 0);
            rig.bodyPivot.scale.setScalar(1);
            rig.setFlamePower(0, elapsed);
            rig.setChargeVisuals(0, false, elapsed);

            if (tLand >= 1) {
              anim.rocketPhase = 'idle';
              anim.chargeAmount = 0;
              anim.restingX = 0;
              anim.botX = 0;
              wasLanding = false;
              rig.spawnBurst('spark', 5);
            }
          } else {
            wasLanding = false;
            rig.setFlamePower(0, elapsed);
            rig.setChargeVisuals(0, anim.hoverTarget === 'bag', elapsed);
            rig.root.position.set(anim.restingX, 0, 0);
            anim.botX = anim.restingX;
            anim.botY = 0;

            if (!prefersReduced) {
              const isSpinActive = Math.abs(anim.spinRemaining) > 0.15;
              if (isSpinActive) {
                armZL = -1.45;
                armZR = 1.45;
                legXL = 0.24;
                legXR = -0.24;
                antennaZ = Math.sin(elapsed * 18) * 0.22;
              } else if (isBackMode) {
                const b = elapsed * 8.0;
                const s = Math.sin(b);
                const c = Math.cos(b);
                posX = s * 0.14;
                posY = Math.abs(c) * 0.15;
                tiltZ = s * 0.17;
                tiltX = -0.05 + Math.sin(b * 2) * 0.05;
                scaleY = 1 + c * 0.04;
                scaleXZ = 1 - c * 0.02;
                armZL = -2.15 + Math.sin(elapsed * 9.5) * 0.32;
                armZR = 2.15 + Math.cos(elapsed * 9.5) * 0.32;
                armXL = -0.12;
                armXR = -0.12;
                legXL = Math.max(0, s) * 0.36;
                legXR = Math.max(0, -s) * 0.36;
                legZL = -0.08 - Math.max(0, s) * 0.08;
                legZR = 0.08 + Math.max(0, -s) * 0.08;
                antennaZ = s * 0.24;
              } else if (activeMood === 'love') {
                const t = elapsed * 5.2;
                const s = Math.sin(t);
                posY = Math.abs(s) * 0.11;
                tiltZ = s * 0.1;
                tiltX = 0.04;
                scaleY = 1 + Math.cos(t * 2) * 0.032;
                scaleXZ = 1 - Math.cos(t * 2) * 0.016;
                armZL = -0.95 - Math.sin(t * 2) * 0.18;
                armZR = 0.95 + Math.sin(t * 2) * 0.18;
                armXL = -0.35;
                armXR = -0.35;
                legXL = Math.sin(t) * 0.12;
                legXR = -Math.sin(t) * 0.12;
                const hPulse = 1 + Math.sin(elapsed * 8) * 0.11;
                rig.loveEyeL.scale.setScalar(hPulse);
                rig.loveEyeR.scale.setScalar(hPulse);
                antennaZ = -s * 0.16;
              } else if (activeMood === 'naughty') {
                const t = elapsed * 9.5;
                const s = Math.sin(t);
                posX = s * 0.11;
                posY = Math.abs(Math.cos(t)) * 0.12;
                tiltZ = s * 0.14;
                tiltX = 0.06;
                armZL = -1.25 + s * 0.28;
                armZR = 0.42 - s * 0.22;
                armXL = -0.22;
                armXR = 0.18;
                legXL = Math.max(0, s) * 0.28;
                legXR = Math.max(0, -s) * 0.28;
                rig.tonguePivot.rotation.z = Math.sin(elapsed * 12) * 0.28;
                rig.tonguePivot.rotation.x = 0.15 + Math.sin(elapsed * 8) * 0.12;
                antennaZ = -s * 0.22;
              } else {
                const t = elapsed * 5.6;
                const s = Math.sin(t);
                const bounce = Math.abs(s);
                posX = s * 0.085;
                posY = bounce * 0.13;
                tiltZ = s * 0.08;
                scaleY = 0.985 + bounce * 0.04;
                scaleXZ = 1.012 - bounce * 0.02;
                armZL = -0.35 - Math.max(-0.2, s) * 0.72;
                armZR = 0.35 + Math.max(-0.2, -s) * 0.72;
                armXL = Math.cos(t) * 0.24;
                armXR = -Math.cos(t) * 0.24;
                legXL = Math.max(0, s) * 0.26;
                legXR = Math.max(0, -s) * 0.26;
                antennaZ = -s * 0.14;
                antennaX = Math.cos(t) * 0.08;
              }
            }

            rig.bodyPivot.position.set(posX, posY + jumpY, 0);
            idleEuler.set(
              anim.dragPitch + currentLookPitch + tiltX,
              currentScrollYaw + anim.dragYaw + currentLookYaw,
              tiltZ,
            );
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);
          }

          rig.armPivotL.position.set(-shoulderX, shoulderY, shoulderZ);
          rig.armPivotR.position.set(shoulderX, shoulderY, shoulderZ);
          rig.armPivotL.rotation.set(armXL, armYL, armZL);
          rig.armPivotR.rotation.set(armXR, armYR, armZR);
          rig.legPivotL.rotation.set(legXL, 0, legZL);
          rig.legPivotR.rotation.set(legXR, 0, legZR);
          rig.antennaPivot.rotation.set(antennaX, 0, antennaZ);

          const boostOpacity = clamp(
            anim.rocketPhase === 'flying'
              ? 1
              : 0.65 + (posY + jumpY) * 0.9,
            0.55,
            1,
          );
          rig.thrusterMatL.opacity = boostOpacity;
          rig.thrusterMatR.opacity = boostOpacity;

          const altitude = Math.max(0, rig.root.position.y + posY + jumpY);
          const shadowMat = rig.shadowDisc.material as THREE.MeshBasicMaterial;
          shadowMat.opacity =
            anim.grabPhase === 'crashed'
              ? 0.68
              : Math.max(0.06, 0.52 * (1 - altitude * 0.36));
          rig.shadowDisc.scale.setScalar(
            anim.grabPhase === 'crashed'
              ? 1.25
              : Math.max(0.35, 1 - altitude * 0.22),
          );
          rig.shadowDisc.position.set(
            posX * 0.7,
            -1.03 - rig.root.position.y / Math.max(0.25, heroScale),
            0,
          );

          // Sync UI hit-proxy, glow aura & HUD pill cleanly (~28fps)
          if (now - lastHudEmit > 35) {
            lastHudEmit = now;
            const nextPct =
              anim.rocketPhase === 'charging'
                ? Math.round(anim.chargeAmount * 100)
                : anim.rocketPhase === 'flying'
                  ? Math.round(
                      Math.max(0, 1 - anim.flightTime / anim.flightDuration) * 100,
                    )
                  : 0;
            const nextScreenX = Math.round(rig.root.position.x * currentPxPerUnit);
            const nextScreenY = Math.round(-rig.root.position.y * currentPxPerUnit);

            setHud((prev) =>
              prev.rocketPhase === anim.rocketPhase &&
              prev.grabPhase === anim.grabPhase &&
              prev.pct === nextPct &&
              prev.hoverTarget === anim.hoverTarget &&
              Math.abs(prev.screenX - nextScreenX) < 2 &&
              Math.abs(prev.screenY - nextScreenY) < 2
                ? prev
                : {
                    rocketPhase: anim.rocketPhase,
                    grabPhase: anim.grabPhase,
                    pct: nextPct,
                    hoverTarget: anim.hoverTarget,
                    screenX: nextScreenX,
                    screenY: nextScreenY,
                  },
            );
          }

          rig.updateParticles(dt);
          renderer.render(scene, camera);
        };

        rafId = requestAnimationFrame(animate);
      } catch (err) {
        console.error('Failed to initialize 3D AUREVÉ bot:', err);
      }
    };

    void initThree();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      removeWindowResize?.();
      resizeObserver?.disconnect();
      rig?.dispose();
      pmremTarget?.dispose();
      renderer?.dispose();
    };
  }, []);

  const dragSessionRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    movedPx: 0,
    hitTarget: 'none' as HitTarget,
    holdTimer: 0 as number,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const anim = animRef.current;
    if (
      anim.rocketPhase === 'flying' ||
      anim.rocketPhase === 'landing' ||
      anim.grabPhase === 'falling'
    ) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    const hitTarget = hitClassifyRef.current(e.clientX, e.clientY);

    if (dragSessionRef.current.holdTimer) {
      window.clearTimeout(dragSessionRef.current.holdTimer);
    }

    dragSessionRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: now,
      movedPx: 0,
      hitTarget,
      holdTimer: 0,
    };

    anim.dragging = true;
    anim.idleSinceDrag = 0;
    anim.dragVelX = 0;

    if (hitTarget === 'antenna') {
      // Grabbed top antenna orb! Lift immediately & enter pained dangle mode!
      const hScale = 1 - clamp(stateRef.current.scrollProgress, 0, 1) * 0.24;
      const target = unprojectAntennaTargetRef.current(
        e.clientX,
        e.clientY,
        hScale,
      );
      anim.grabPhase = 'grabbed';
      anim.botX = anim.restingX;
      anim.botY = 0;
      anim.targetGrabX = target.x;
      anim.targetGrabY = Math.max(0.18, target.y);
      anim.prevGrabTargetX = target.x;
      anim.swingZ = 0;
      anim.swingVelZ = 0;
      anim.velX = 0;
      anim.velY = 0;
      anim.dragging = false;
      anim.burstQueue.push({kind: 'star', count: 3});
    } else if (hitTarget === 'bag') {
      dragSessionRef.current.holdTimer = window.setTimeout(() => {
        const s = dragSessionRef.current;
        if (s.active && s.hitTarget === 'bag' && s.movedPx < 14) {
          anim.grabPhase = 'none';
          anim.rocketPhase = 'charging';
          anim.chargeHoldActive = true;
          anim.chargeAmount = 0.08;
          anim.dragging = false;
        }
      }, 150);
    }

    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    const anim = animRef.current;
    const now = performance.now();

    if (!sess.active || sess.pointerId !== e.pointerId) {
      if (anim.rocketPhase !== 'idle' || anim.grabPhase !== 'none') return;
      const dt = now - anim.lastMoveTime;
      const dx = e.clientX - anim.lastClientX;
      if (
        dt > 0 &&
        dt < 85 &&
        Math.abs(dx) > 64 &&
        now - anim.swipeCooldown > 650
      ) {
        anim.swipeCooldown = now;
        anim.spinRemaining += Math.PI * 2 * Math.sign(dx);
        anim.jumpTimer = 0.58;
        anim.jumpStrength = 0.34;
        anim.burstQueue.push({kind: 'spark', count: 6});
        callbacksRef.current.onFastSwipe(e.clientX, e.clientY);
      }
      anim.lastClientX = e.clientX;
      anim.lastMoveTime = now;
      return;
    }

    const dx = e.clientX - sess.lastX;
    const dy = e.clientY - sess.lastY;
    const dt = Math.max(4, now - sess.lastT) / 1000;

    sess.movedPx += Math.hypot(dx, dy);
    sess.lastX = e.clientX;
    sess.lastY = e.clientY;
    sess.lastT = now;

    if (anim.grabPhase === 'grabbed') {
      const hScale = 1 - clamp(stateRef.current.scrollProgress, 0, 1) * 0.24;
      const target = unprojectAntennaTargetRef.current(
        e.clientX,
        e.clientY,
        hScale,
      );
      anim.targetGrabX = target.x;
      anim.targetGrabY = Math.max(0.15, target.y);
      return;
    }

    if (anim.rocketPhase === 'charging') {
      return;
    }

    if (sess.hitTarget === 'bag' && sess.movedPx >= 14 && sess.holdTimer) {
      window.clearTimeout(sess.holdTimer);
      sess.holdTimer = 0;
    }

    if (sess.hitTarget !== 'bag' || sess.movedPx >= 14) {
      anim.dragYaw += dx * 0.013;
      anim.dragPitch = clamp(anim.dragPitch + dy * 0.0055, -0.38, 0.42);
      anim.dragVelX = clamp((dx * 0.013) / dt, -14, 14);
      anim.idleSinceDrag = 0;
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const sess = dragSessionRef.current;
    const anim = animRef.current;
    if (!sess.active || sess.pointerId !== e.pointerId) return;
    sess.active = false;
    if (sess.holdTimer) {
      window.clearTimeout(sess.holdTimer);
      sess.holdTimer = 0;
    }
    anim.dragging = false;
    anim.idleSinceDrag = 0;
    setIsDragging(false);

    // Released while lifting by antenna -> plummet under gravity to hit ground at drop spot!
    if (anim.grabPhase === 'grabbed') {
      if (sess.movedPx < 8 && anim.botY < 0.22) {
        // Tiny quick tap directly on orb with almost zero drag cancels grab cleanly
        anim.grabPhase = 'none';
        anim.botY = 0;
      } else {
        anim.grabPhase = 'falling';
        anim.velY = Math.min(2.8, Math.max(-4.0, anim.velY * 0.65));
      }
      return;
    }

    // Releasing hold while charging bag activates Superman Rocket Flight!
    if (anim.rocketPhase === 'charging') {
      anim.chargeHoldActive = false;
      const charge = clamp(anim.chargeAmount, 0.12, 1);
      anim.flightDuration = 2.8 + charge * 2.8;
      anim.flightTime = 0;
      anim.rocketPhase = 'flying';
      anim.burstQueue.push({kind: 'spark', count: 8});
      return;
    }

    if (cancelled) return;

    if (sess.movedPx < 8) {
      anim.jumpTimer = 0.55;
      anim.jumpStrength = 0.3;
      callbacksRef.current.onTap(e.clientX, e.clientY);
    } else if (Math.abs(anim.dragVelX) > 6.5) {
      callbacksRef.current.onFastSwipe(e.clientX, e.clientY);
    }
  };

  const hitScale = 1 - clamp(scrollProgress, 0, 1) * 0.24;

  const badgeLabel =
    hud.grabPhase === 'grabbed'
      ? '😣 OWW! LET GO OF MY ANTENNA!'
      : hud.grabPhase === 'falling'
        ? '😵 WHOAA— WATCH OUT BELOW!!'
        : hud.grabPhase === 'crashed'
          ? '💫 SPLAT! *DIZZY ON GROUND*'
          : hud.grabPhase === 'walking'
            ? '🚶 WALKING BACK HOME...'
            : hud.grabPhase === 'teasing'
              ? '😜 BLEEEH! CATCH ME IF U CAN!'
              : hud.rocketPhase === 'charging'
              ? `⚡ CHARGING ROCKET ${hud.pct}% · RELEASE!`
              : hud.rocketPhase === 'flying'
                ? hud.pct <= 20
                  ? `⚠️ LOW GAS ${hud.pct}% · LANDING...`
                  : `🚀 SUPERMAN FLIGHT · GAS ${hud.pct}%`
                : hud.hoverTarget === 'antenna'
                  ? '🤏 DRAG ANTENNA TO PICK UP!'
                  : hud.hoverTarget === 'bag'
                    ? '🔥 HOLD BAG TO CHARGE ROCKET!'
                    : '3D · DRAG ORB TO LIFT · HOLD BAG TO FLY';

  const badgeStateClass =
    hud.grabPhase === 'grabbed' || hud.grabPhase === 'falling'
      ? 'is-pain-active'
      : hud.grabPhase === 'teasing' ||
          hud.grabPhase === 'crashed' ||
          hud.hoverTarget === 'bag'
        ? 'is-bag-hover'
        : hud.grabPhase === 'walking' || hud.hoverTarget === 'antenna'
          ? 'is-antenna-hover'
          : hud.rocketPhase === 'charging' || hud.rocketPhase === 'flying'
            ? 'is-rocket-active'
            : '';

  return (
    <div
      className={`muse-3d-stage ${isDragging ? 'is-dragging' : ''} ${webglReady ? 'is-ready' : ''}`}
    >
      <div
        aria-hidden="true"
        className="muse-3d-floor-aura"
        style={{
          backgroundColor: glowColor,
          transform: `translate(calc(-50% + ${hud.screenX}px), 0) scale(${hitScale.toFixed(3)})`,
        }}
      />

      <div ref={hostRef} className="muse-3d-canvas-host" />

      <div
        role="button"
        tabIndex={0}
        aria-label="Drag top antenna orb to lift 3D AUREVÉ bot, drag body to rotate 360 degrees, tap to switch mood, or hold rear backpack for Superman rocket flight"
        className={`muse-3d-hit-proxy ${hud.hoverTarget === 'bag' || hud.rocketPhase === 'charging' ? 'is-bag-target' : ''} ${hud.hoverTarget === 'antenna' || hud.grabPhase === 'grabbed' ? 'is-antenna-target' : ''}`}
        style={{
          transform: `translate(calc(-50% + ${hud.screenX}px), calc(-50% + ${hud.screenY}px)) scale(${hitScale.toFixed(3)})`,
        }}
        onPointerEnter={() => onHoverChange(true)}
        onPointerLeave={() => {
          animRef.current.rawClientX = -9999;
          animRef.current.rawClientY = -9999;
          animRef.current.hoverTarget = 'none';
          onHoverChange(false);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            animRef.current.jumpTimer = 0.55;
            animRef.current.jumpStrength = 0.3;
            callbacksRef.current.onTap(
              window.innerWidth / 2,
              window.innerHeight / 2,
            );
          }
        }}
      />

      <div
        className={`muse-3d-badge ${badgeStateClass}`}
        aria-hidden="true"
        style={{
          left: `clamp(150px, calc(50% + ${hud.screenX}px), calc(100vw - 150px))`,
          top: `clamp(76px, calc(50% - 255px + ${hud.screenY}px), calc(100vh - 90px))`,
          transform: 'translateX(-50%)',
        }}
      >
        <span>{badgeLabel}</span>
        {(hud.rocketPhase === 'charging' || hud.rocketPhase === 'flying') && (
          <div className="muse-3d-fuel-track">
            <div
              className={`muse-3d-fuel-fill ${hud.rocketPhase === 'charging' ? 'is-charging' : hud.pct <= 20 ? 'is-low' : 'is-flying'}`}
              style={{width: `${hud.pct}%`}}
            />
          </div>
        )}
      </div>
    </div>
  );
}
