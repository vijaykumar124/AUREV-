import {useEffect, useRef, useState} from 'react';
import type * as THREE from 'three';
import {
  buildAureveBot3DRig,
  type AureveBot3DRig,
  type Mascot3DMood,
} from '~/lib/aureveBot3d';

type RocketPhase = 'idle' | 'charging' | 'flying' | 'landing';

interface HudSnapshot {
  phase: RocketPhase;
  pct: number;
  hoveringBag: boolean;
}

interface Mascot3DCanvasProps {
  accentColor: string;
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

/**
 * Computes closed cinematic 3D Superman flight loop centered at (0,0,0),
 * launching straight upward at u=0 and swooping across screen before gliding home at u=1.
 */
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
 * - Full-viewport aerial canvas so Superman rocket flight soars edge-to-edge unclipped
 * - Long-press Raycaster on rear rocket backpack charges radial ring & pre-ignites flames
 * - Releasing hold blasts twin rocket flames and zooms AUREVÉ in Superman pose across viewport
 * - When rocket gas runs empty, gracefully glides back to resting position & dance
 */
export function Mascot3DCanvas({
  accentColor,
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
    phase: 'idle',
    pct: 0,
    hoveringBag: false,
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
    hoveringBag: false,
    chargeHoldActive: false,
    chargeAmount: 0,
    flightTime: 0,
    flightDuration: 4.0,
    landingTime: 0,
    exhaustAccum: 0,
  });

  // Expose live Raycaster check handle populated once WebGL initializes
  const rayCheckRef = useRef<(clientX: number, clientY: number) => boolean>(
    () => false,
  );

  // Queue 360° spin
  const prevSpinTokenRef = useRef(spinToken);
  useEffect(() => {
    if (spinToken === prevSpinTokenRef.current) return;
    prevSpinTokenRef.current = spinToken;
    if (animRef.current.rocketPhase === 'idle') {
      animRef.current.spinRemaining += Math.PI * 2;
      animRef.current.jumpTimer = 0.65;
      animRef.current.jumpStrength = 0.42;
      animRef.current.burstQueue.push({kind: 'spark', count: 7});
    }
  }, [spinToken]);

  // Burst 3D particles on mood switch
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

  // Global mouse parallax look + live bag hover cursor tracking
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

        // Rich Studio Softbox Environment Map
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
        const syncCameraFrustum = (w: number, h: number) => {
          camera.aspect = w / h;
          // Preserve exact hero resting bot pixel scale while giving full-viewport flight space
          const refPx = w <= 480 ? 290 : w <= 768 ? 390 : 560;
          const desiredSpan = 2.904 * (h / refPx);
          const camZ =
            desiredSpan / (2 * Math.tan(THREE.MathUtils.degToRad(34) / 2));
          camera.position.set(0, 0.12, camZ);
          camera.lookAt(0, 0.04, 0);
          camera.updateProjectionMatrix();
        };
        syncCameraFrustum(width, height);

        // Lighting
        const hemi = new THREE.HemisphereLight(0xffffff, 0x3b486b, 1.35);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
        keyLight.position.set(-2.5, 4.0, 4.5);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 16;
        keyLight.shadow.camera.left = -3;
        keyLight.shadow.camera.right = 3;
        keyLight.shadow.camera.top = 3;
        keyLight.shadow.camera.bottom = -3;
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
        // Add exhaust trail group directly to scene so flying flames linger in 3D sky!
        scene.add(rig.exhaustGroup);
        setWebglReady(true);

        // Raycaster specifically checks whether pointer hits the rocket bag BEFORE body front
        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const hitTargets = [
          rig.bodyMesh,
          rig.backPackHitMesh,
          rig.packScreen,
          rig.nozzleL,
          rig.nozzleR,
        ];

        const testBagHit = (clientX: number, clientY: number): boolean => {
          if (!renderer || !rig || clientX < 0 || clientY < 0) return false;
          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(hitTargets, false);
          return hits.length > 0 && hits[0].object !== rig.bodyMesh;
        };
        rayCheckRef.current = testBagHit;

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

        // Reusable vectors & quaternions for zero-GC 60fps flight math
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

          // Update bag hover detection when idle
          if (anim.rocketPhase === 'idle' && !anim.dragging) {
            anim.hoveringBag = testBagHit(anim.rawClientX, anim.rawClientY);
          } else if (anim.rocketPhase !== 'charging') {
            anim.hoveringBag = false;
          }

          // Sync floor glow & antenna orb
          const tintHex =
            anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying'
              ? '#ff6a00'
              : activeMood === 'love'
                ? '#ff4791'
                : activeMood === 'naughty' || isBackMode
                  ? '#ffe600'
                  : curAccent;
          bounceColor.set(tintHex);
          floorBounce.color.lerp(bounceColor, 0.1);

          const targetOrbCol =
            anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying'
              ? antennaColorFlame
              : activeMood === 'love'
                ? antennaColorPink
                : activeMood === 'naughty' || isBackMode
                  ? antennaColorGold
                  : antennaColorCyan;
          rig.antennaOrbMat.color.lerp(targetOrbCol, 0.14);
          rig.antennaOrbMat.emissive.lerp(targetOrbCol, 0.14);

          while (anim.burstQueue.length > 0) {
            const b = anim.burstQueue.shift()!;
            rig.spawnBurst(b.kind, b.count);
          }

          // Scroll & orbit yaw smoothing
          const backBlend = smoothstep(0.1, 0.24, curScroll);
          const targetScrollYaw = backBlend * Math.PI;
          currentScrollYaw += (targetScrollYaw - currentScrollYaw) * Math.min(1, dt * 8);

          if (Math.abs(anim.spinRemaining) > 0.001 && anim.rocketPhase === 'idle') {
            const dir = Math.sign(anim.spinRemaining);
            const mag = Math.abs(anim.spinRemaining);
            const spinStep = Math.min(
              mag,
              Math.max(mag * Math.min(1, dt * 7.5), dt * 4.4),
            );
            anim.dragYaw += spinStep * dir;
            anim.spinRemaining -= spinStep * dir;
          }

          if (!anim.dragging && anim.rocketPhase === 'idle') {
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
            anim.rocketPhase === 'idle' ? anim.pointerX * 0.28 * parallaxSign : 0;
          const targetLookPitch =
            anim.rocketPhase === 'idle' ? anim.pointerY * 0.16 : 0;
          currentLookYaw += (targetLookYaw - currentLookYaw) * Math.min(1, dt * 7);
          currentLookPitch += (targetLookPitch - currentLookPitch) * Math.min(1, dt * 7);

          const heroScale = 1 - clamp(curScroll, 0, 1) * 0.24;
          rig.root.scale.setScalar(heroScale);

          // OLED Visor Expressions
          const isFlyingOrCharging =
            anim.rocketPhase === 'charging' || anim.rocketPhase === 'flying';
          rig.danceEyesGroup.visible = isFlyingOrCharging || activeMood === 'dance';
          rig.loveEyesGroup.visible = !isFlyingOrCharging && activeMood === 'love';
          rig.naughtyGroup.visible = !isFlyingOrCharging && activeMood === 'naughty';

          const eyeOffX = anim.rocketPhase === 'idle' ? anim.pointerX * 0.022 : 0;
          const eyeOffY =
            anim.rocketPhase === 'charging'
              ? -0.015
              : anim.rocketPhase === 'flying'
                ? 0.022
                : -anim.pointerY * 0.015;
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

          // Ambient particle emissions when idle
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
            ambientTimer >= ambientInterval
          ) {
            ambientTimer = 0;
            if (isBackMode) rig.spawnBurst('star', 2);
            else if (activeMood === 'love') rig.spawnBurst('heart', 2);
            else if (activeMood === 'naughty') rig.spawnBurst('star', 2);
            else rig.spawnBurst('spark', 1);
          }

          // Jump squash & stretch when idle
          let jumpY = 0;
          let jumpSquash = 0;
          if (anim.jumpTimer > 0) {
            anim.jumpTimer = Math.max(0, anim.jumpTimer - dt);
            const p = 1 - anim.jumpTimer / 0.65;
            jumpY = Math.sin(p * Math.PI) * anim.jumpStrength;
            jumpSquash = Math.sin(p * Math.PI) * 0.1;
          }

          // Compute base idle/dance quaternion + limb targets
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
          let legXL = 0;
          let legXR = 0;
          let legZL = -0.02;
          let legZR = 0.02;
          let antennaZ = 0;
          let antennaX = 0;

          if (anim.rocketPhase === 'charging') {
            wasLanding = false;
            anim.chargeAmount = clamp(anim.chargeAmount + dt / 1.35, 0, 1);
            const ch = anim.chargeAmount;

            // Launchpad revving crouch & vibration!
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

            rig.root.position.set(0, 0, 0);
            idleEuler.set(
              anim.dragPitch + currentLookPitch + tiltX,
              currentScrollYaw + anim.dragYaw + currentLookYaw,
              tiltZ,
            );
            rig.bodyPivot.quaternion.setFromEuler(idleEuler);
            rig.bodyPivot.position.set(posX, posY, 0);
            rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

            rig.setChargeVisuals(ch, true, elapsed);
            // Pre-ignition sputtering nozzles while holding!
            rig.setFlamePower(0.16 + ch * 0.44, elapsed);

            // Emit little pre-launch heat sparks below nozzles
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

            // Adapt horizontal flight envelope cleanly to desktop vs mobile width
            const maxX = Math.max(0.85, Math.min(2.35, camera.aspect * 1.38));
            const maxY = 1.15;

            evalSupermanFlightPos(u, maxX, maxY, flightPos);
            const uPrev = Math.max(0, u - 0.01);
            const uNext = Math.min(1, u + 0.01);
            evalSupermanFlightPos(uPrev, maxX, maxY, posA);
            evalSupermanFlightPos(uNext, maxX, maxY, posB);
            velDir.subVectors(posB, posA);
            if (velDir.lengthSq() < 1e-6) velDir.set(0, 1, 0);
            velDir.normalize();

            // Superman flight orientation: +Y head leads forward along velocity, +Z belly toward camera/down!
            hintBelly.set(-velDir.x * 0.25, -0.35, 0.92).normalize();
            rightAxis.crossVectors(velDir, hintBelly);
            if (rightAxis.lengthSq() < 1e-5) {
              rightAxis.set(1, 0, 0);
            } else {
              rightAxis.normalize();
            }
            bellyAxis.crossVectors(rightAxis, velDir).normalize();
            basisMat.makeBasis(rightAxis, velDir, bellyAxis);
            flightQuat.setFromRotationMatrix(basisMat);

            // Smooth Superman pose transitions in right after liftoff
            const poseIn = smoothstep(0, 0.14, u);
            const poseOut = smoothstep(1.0, 0.88, u);
            const poseBlend = Math.min(poseIn, poseOut);

            rig.root.position.copy(flightPos);
            // Smooth tilt interpolation: vertical liftoff -> banked Superman flight -> vertical approach
            idleEuler.set(0, currentScrollYaw + anim.dragYaw, 0);
            idleQuat.setFromEuler(idleEuler);
            rig.bodyPivot.quaternion.copy(idleQuat).slerp(flightQuat, poseBlend);
            rig.bodyPivot.position.set(0, 0, 0);
            rig.bodyPivot.scale.set(0.96, 1.04, 0.96);

            // Iconic Superman Pose: Right arm punched overhead forward, Left arm swept sleekly back!
            armZR = THREE.MathUtils.lerp(0.35, 2.86, poseBlend);
            armXR = THREE.MathUtils.lerp(0, 0.28, poseBlend);
            armZL = THREE.MathUtils.lerp(-0.35, -0.34, poseBlend);
            armXL = THREE.MathUtils.lerp(0, 0.72, poseBlend);
            legXL = THREE.MathUtils.lerp(0, -0.44 + Math.sin(elapsed * 22) * 0.12, poseBlend);
            legXR = THREE.MathUtils.lerp(0, -0.28 - Math.sin(elapsed * 22) * 0.12, poseBlend);
            antennaX = -0.62 * poseBlend;
            antennaZ = Math.sin(elapsed * 28) * 0.18;

            // Live fuel drainage + sputtering low gas flame below 20%
            rig.setChargeVisuals(fuelLeft, false, elapsed);
            const flameThrottle =
              fuelLeft > 0.2
                ? 1.15 + Math.sin(elapsed * 30) * 0.14
                : Math.max(
                    0.12,
                    (fuelLeft / 0.2) * (0.4 + Math.abs(Math.sin(elapsed * 55)) * 0.65),
                  );
            rig.setFlamePower(flameThrottle, elapsed);

            // High-speed world-space twin rocket flame & smoke trails shooting backward!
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
              wasLanding = false;
              rig.spawnBurst('spark', 5);
            }
          } else {
            wasLanding = false;
            rig.setFlamePower(0, elapsed);
            rig.setChargeVisuals(0, anim.hoveringBag, elapsed);
            rig.root.position.set(0, 0, 0);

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

          rig.armPivotL.rotation.set(armXL, 0, armZL);
          rig.armPivotR.rotation.set(armXR, 0, armZR);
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

          // Keep ground shadow planted smoothly at floor y = -1.03 beneath hero root
          const altitude = Math.max(0, rig.root.position.y + posY + jumpY);
          const shadowMat = rig.shadowDisc.material as THREE.MeshBasicMaterial;
          shadowMat.opacity = Math.max(0.06, 0.52 * (1 - altitude * 0.38));
          rig.shadowDisc.scale.setScalar(Math.max(0.35, 1 - altitude * 0.24));
          rig.shadowDisc.position.set(
            posX * 0.7,
            -1.03 - rig.root.position.y / Math.max(0.25, heroScale),
            0,
          );

          // Push throttled React HUD updates (~24fps max) during charge/flight/bag-hover
          if (now - lastHudEmit > 42) {
            lastHudEmit = now;
            const nextPct =
              anim.rocketPhase === 'charging'
                ? Math.round(anim.chargeAmount * 100)
                : anim.rocketPhase === 'flying'
                  ? Math.round(
                      Math.max(0, 1 - anim.flightTime / anim.flightDuration) * 100,
                    )
                  : 0;
            setHud((prev) =>
              prev.phase === anim.rocketPhase &&
              prev.pct === nextPct &&
              prev.hoveringBag === anim.hoveringBag
                ? prev
                : {
                    phase: anim.rocketPhase,
                    pct: nextPct,
                    hoveringBag: anim.hoveringBag,
                  },
            );
          }

          rig.updateParticles(dt);
          renderer.render(scene, camera);
        };

        rafId = requestAnimationFrame(animate);
      } catch (err) {
        console.error('Failed to initialize 3D AUREVÉ rocket bot:', err);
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
    hitBag: false,
    holdTimer: 0 as number,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (
      animRef.current.rocketPhase === 'flying' ||
      animRef.current.rocketPhase === 'landing'
    ) {
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    const hitBag = rayCheckRef.current(e.clientX, e.clientY);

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
      hitBag,
      holdTimer: 0,
    };

    animRef.current.dragging = true;
    animRef.current.idleSinceDrag = 0;
    animRef.current.dragVelX = 0;

    if (hitBag) {
      // Short 150ms hold without dragging enters Rocket Bag Charging!
      dragSessionRef.current.holdTimer = window.setTimeout(() => {
        const s = dragSessionRef.current;
        if (s.active && s.hitBag && s.movedPx < 14) {
          animRef.current.rocketPhase = 'charging';
          animRef.current.chargeHoldActive = true;
          animRef.current.chargeAmount = 0.08;
          animRef.current.dragging = false;
        }
      }, 150);
    }

    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    const now = performance.now();

    if (!sess.active || sess.pointerId !== e.pointerId) {
      if (animRef.current.rocketPhase !== 'idle') return;
      const dt = now - animRef.current.lastMoveTime;
      const dx = e.clientX - animRef.current.lastClientX;
      if (
        dt > 0 &&
        dt < 85 &&
        Math.abs(dx) > 64 &&
        now - animRef.current.swipeCooldown > 650
      ) {
        animRef.current.swipeCooldown = now;
        animRef.current.spinRemaining += Math.PI * 2 * Math.sign(dx);
        animRef.current.jumpTimer = 0.58;
        animRef.current.jumpStrength = 0.34;
        animRef.current.burstQueue.push({kind: 'spark', count: 6});
        callbacksRef.current.onFastSwipe(e.clientX, e.clientY);
      }
      animRef.current.lastClientX = e.clientX;
      animRef.current.lastMoveTime = now;
      return;
    }

    const dx = e.clientX - sess.lastX;
    const dy = e.clientY - sess.lastY;
    const dt = Math.max(4, now - sess.lastT) / 1000;

    sess.movedPx += Math.hypot(dx, dy);
    sess.lastX = e.clientX;
    sess.lastY = e.clientY;
    sess.lastT = now;

    // If charging locked in, hold steady without rotating view
    if (animRef.current.rocketPhase === 'charging') {
      return;
    }

    // If user drags intentionally past 14px before hold locks, fall back cleanly to 360° orbit!
    if (sess.hitBag && sess.movedPx >= 14 && sess.holdTimer) {
      window.clearTimeout(sess.holdTimer);
      sess.holdTimer = 0;
    }

    if (!sess.hitBag || sess.movedPx >= 14) {
      animRef.current.dragYaw += dx * 0.013;
      animRef.current.dragPitch = clamp(
        animRef.current.dragPitch + dy * 0.0055,
        -0.38,
        0.42,
      );
      animRef.current.dragVelX = clamp((dx * 0.013) / dt, -14, 14);
      animRef.current.idleSinceDrag = 0;
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const sess = dragSessionRef.current;
    if (!sess.active || sess.pointerId !== e.pointerId) return;
    sess.active = false;
    if (sess.holdTimer) {
      window.clearTimeout(sess.holdTimer);
      sess.holdTimer = 0;
    }
    animRef.current.dragging = false;
    animRef.current.idleSinceDrag = 0;
    setIsDragging(false);

    // Releasing hold while charging triggers Superman Rocket Blast-Off!!
    if (animRef.current.rocketPhase === 'charging') {
      animRef.current.chargeHoldActive = false;
      const charge = clamp(animRef.current.chargeAmount, 0.12, 1);
      animRef.current.flightDuration = 2.8 + charge * 2.8;
      animRef.current.flightTime = 0;
      animRef.current.rocketPhase = 'flying';
      animRef.current.burstQueue.push({kind: 'spark', count: 8});
      return;
    }

    if (cancelled) return;

    if (sess.movedPx < 8) {
      animRef.current.jumpTimer = 0.55;
      animRef.current.jumpStrength = 0.3;
      callbacksRef.current.onTap(e.clientX, e.clientY);
    } else if (Math.abs(animRef.current.dragVelX) > 6.5) {
      callbacksRef.current.onFastSwipe(e.clientX, e.clientY);
    }
  };

  const hitScale = 1 - clamp(scrollProgress, 0, 1) * 0.24;

  const badgeLabel =
    hud.phase === 'charging'
      ? `⚡ CHARGING ROCKET ${hud.pct}% · RELEASE!`
      : hud.phase === 'flying'
        ? hud.pct <= 20
          ? `⚠️ LOW GAS ${hud.pct}% · LANDING...`
          : `🚀 SUPERMAN FLIGHT · GAS ${hud.pct}%`
        : hud.hoveringBag
          ? '🔥 HOLD BAG TO CHARGE ROCKET!'
          : '3D · DRAG TO SPIN · HOLD BAG TO FLY';

  const badgeStateClass =
    hud.phase === 'charging' || hud.phase === 'flying'
      ? 'is-rocket-active'
      : hud.hoveringBag
        ? 'is-bag-hover'
        : '';

  return (
    <div
      className={`muse-3d-stage ${isDragging ? 'is-dragging' : ''} ${webglReady ? 'is-ready' : ''}`}
    >
      <div ref={hostRef} className="muse-3d-canvas-host" />

      <div
        role="button"
        tabIndex={0}
        aria-label="Drag to rotate 3D AUREVÉ bot, tap to change mood, or long-press the backpack to launch Superman rocket flight"
        className={`muse-3d-hit-proxy ${hud.hoveringBag || hud.phase === 'charging' ? 'is-bag-target' : ''}`}
        style={{
          transform: `translate(-50%, -50%) scale(${hitScale.toFixed(3)})`,
        }}
        onPointerEnter={() => onHoverChange(true)}
        onPointerLeave={() => {
          animRef.current.rawClientX = -9999;
          animRef.current.rawClientY = -9999;
          animRef.current.hoveringBag = false;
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

      <div className={`muse-3d-badge ${badgeStateClass}`} aria-hidden="true">
        <span>{badgeLabel}</span>
        {(hud.phase === 'charging' || hud.phase === 'flying') && (
          <div className="muse-3d-fuel-track">
            <div
              className={`muse-3d-fuel-fill ${hud.phase === 'charging' ? 'is-charging' : hud.pct <= 20 ? 'is-low' : 'is-flying'}`}
              style={{width: `${hud.pct}%`}}
            />
          </div>
        )}
      </div>
    </div>
  );
}
