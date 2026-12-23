import {useEffect, useRef, useState} from 'react';
import type * as THREE from 'three';
import {
  buildMuse3DRig,
  MUSE_EYE_X,
  MUSE_EYE_Y,
  type Mascot3DMood,
  type Muse3DRig,
} from '~/lib/muse3d';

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
 * Interactive WebGL Three.js 3D Muse plush mascot canvas:
 * - Client-only dynamic import (`await import('three')`) so Oxygen SSR stays untouched
 * - True 360° drag-to-orbit inspection + smooth cursor look tracking
 * - Real 3D scroll turn-around ("ulta" back-view dance showing plush back & wagging tail)
 * - Volumetric 3D Dance, 360° Spin, Love (3D heart eyes), and Naughty (:P tongue) modes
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Latest reactive props read inside the 60fps animation loop without tearing down WebGL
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
    lastClientX: 0,
    lastMoveTime: 0,
    swipeCooldown: 0,
    burstQueue: [] as Array<{kind: 'heart' | 'star' | 'spark'; count: number}>,
  });

  // Queue 360° 3D spin when button clicked
  const prevSpinTokenRef = useRef(spinToken);
  useEffect(() => {
    if (spinToken === prevSpinTokenRef.current) return;
    prevSpinTokenRef.current = spinToken;
    animRef.current.spinRemaining += Math.PI * 2;
    animRef.current.jumpTimer = 0.65;
    animRef.current.jumpStrength = 0.42;
    animRef.current.burstQueue.push({kind: 'spark', count: 7});
  }, [spinToken]);

  // Burst 3D particles when mood switches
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

  // Global mouse parallax & swipe velocity tracking
  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      animRef.current.pointerX = clamp((e.clientX / vw) * 2 - 1, -1, 1);
      animRef.current.pointerY = clamp((e.clientY / vh) * 2 - 1, -1, 1);
    };
    window.addEventListener('pointermove', onWindowMove, {passive: true});
    return () => window.removeEventListener('pointermove', onWindowMove);
  }, []);

  // Main Three.js WebGL lifecycle
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let rig: Muse3DRig | null = null;
    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const initThree = async () => {
      try {
        const THREE = await import('three');
        if (disposed || !containerRef.current) return;

        const width = Math.max(280, container.clientWidth || 540);
        const height = Math.max(280, container.clientHeight || 540);

        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        container.replaceChildren(renderer.domElement);

        const scene = new THREE.Scene();

        // Crisp procedural softbox studio reflection map (no external assets)
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x1f1928);
        const softBoxMat1 = new THREE.MeshBasicMaterial({color: 0xfff8ee});
        const softBoxMat2 = new THREE.MeshBasicMaterial({color: 0xd0e8ff});
        const softBox1 = new THREE.Mesh(
          new THREE.PlaneGeometry(6, 4),
          softBoxMat1,
        );
        softBox1.position.set(-2.5, 3.8, 3.8);
        softBox1.lookAt(0, 0, 0);
        const softBox2 = new THREE.Mesh(
          new THREE.PlaneGeometry(5, 3.5),
          softBoxMat2,
        );
        softBox2.position.set(3.2, 2.0, -3.2);
        softBox2.lookAt(0, 0, 0);
        envScene.add(softBox1, softBox2);
        pmremTarget = pmrem.fromScene(envScene, 0.04);
        scene.environment = pmremTarget.texture;
        scene.environmentIntensity = 0.45;
        softBox1.geometry.dispose();
        softBox2.geometry.dispose();
        softBoxMat1.dispose();
        softBoxMat2.dispose();
        pmrem.dispose();

        const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
        camera.position.set(0, 0.15, 5.15);
        camera.lookAt(0, 0.14, 0);

        // 3-Point Plush Studio Lighting + Floor Accent Bounce
        const hemi = new THREE.HemisphereLight(0xfff9f0, 0x6f557a, 1.35);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xfff7ea, 2.15);
        keyLight.position.set(-2.4, 3.9, 4.4);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 14;
        keyLight.shadow.camera.left = -2;
        keyLight.shadow.camera.right = 2;
        keyLight.shadow.camera.top = 2.4;
        keyLight.shadow.camera.bottom = -2;
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0xd9edff, 1.45);
        rimLight.position.set(2.9, 2.4, -3.6);
        scene.add(rimLight);

        const fillLight = new THREE.DirectionalLight(0xffdee8, 0.65);
        fillLight.position.set(2.6, 0.4, 3.2);
        scene.add(fillLight);

        const floorBounce = new THREE.PointLight(0xff4791, 1.5, 9);
        floorBounce.position.set(0, -1.75, 1.2);
        scene.add(floorBounce);

        rig = buildMuse3DRig(THREE);
        scene.add(rig.root);
        setWebglReady(true);

        const handleResize = () => {
          if (!renderer || !container) return;
          const w = Math.max(240, container.clientWidth);
          const h = Math.max(240, container.clientHeight);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleResize);
          resizeObserver.observe(container);
        }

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
        const bounceColor = new THREE.Color();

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

          // Sync underglow tint smoothly with current background frequency or mood
          const tintHex =
            curMood === 'love'
              ? '#ff4791'
              : curMood === 'naughty'
                ? '#ffe600'
                : curAccent;
          bounceColor.set(tintHex);
          floorBounce.color.lerp(bounceColor, 0.08);

          // Drain queued 3D particle bursts
          while (anim.burstQueue.length > 0) {
            const b = anim.burstQueue.shift()!;
            rig.spawnBurst(b.kind, b.count);
          }

          // Smooth scroll-driven 180° back turn ("ulta dance")
          const backBlend = smoothstep(0.1, 0.24, curScroll);
          const targetScrollYaw = backBlend * Math.PI;
          currentScrollYaw += (targetScrollYaw - currentScrollYaw) * Math.min(1, dt * 8);

          // 360° turntable spin consumption (supports clockwise & counter-clockwise flings)
          if (Math.abs(anim.spinRemaining) > 0.001) {
            const dir = Math.sign(anim.spinRemaining);
            const mag = Math.abs(anim.spinRemaining);
            const spinStep = Math.min(
              mag,
              Math.max(mag * Math.min(1, dt * 7.5), dt * 4.4),
            );
            anim.dragYaw += spinStep * dir;
            anim.spinRemaining -= spinStep * dir;
          }

          // Drag orbit inertia + gentle easing back when left idle
          if (!anim.dragging) {
            anim.dragYaw += anim.dragVelX * dt;
            anim.dragVelX *= Math.pow(0.04, dt);
            anim.idleSinceDrag += dt;
            if (anim.idleSinceDrag > 2.2 && Math.abs(anim.spinRemaining) <= 0.001) {
              // Keep turns within [-PI, PI] before easing home cleanly
              while (anim.dragYaw > Math.PI) anim.dragYaw -= Math.PI * 2;
              while (anim.dragYaw < -Math.PI) anim.dragYaw += Math.PI * 2;
              anim.dragYaw += (0 - anim.dragYaw) * Math.min(1, dt * 2.2);
              anim.dragPitch += (0 - anim.dragPitch) * Math.min(1, dt * 3.0);
            }
          }

          // Mouse parallax (inverted subtly when back-facing so it tracks naturally)
          const parallaxSign = backBlend > 0.5 ? -0.45 : 1;
          const targetLookYaw = anim.pointerX * 0.28 * parallaxSign;
          const targetLookPitch = anim.pointerY * 0.16;
          currentLookYaw += (targetLookYaw - currentLookYaw) * Math.min(1, dt * 7);
          currentLookPitch += (targetLookPitch - currentLookPitch) * Math.min(1, dt * 7);

          // Subtle scale shrink on scroll down hero
          const heroScale = 1 - clamp(curScroll, 0, 1) * 0.22;
          rig.root.scale.setScalar(heroScale);
          rig.root.rotation.y = currentScrollYaw + anim.dragYaw + currentLookYaw;
          rig.root.rotation.x = anim.dragPitch + currentLookPitch;

          // Expression switching
          const isBackMode = backBlend > 0.55;
          const activeMood: Mascot3DMood =
            hovering && curMood === 'dance' && !isBackMode ? 'love' : curMood;

          rig.setFaceBlush(activeMood === 'love');
          rig.normalEyes.visible = activeMood === 'dance';
          rig.loveEyes.visible = activeMood === 'love';
          rig.naughtyFace.visible = activeMood === 'naughty';
          rig.mouthNormal.visible = activeMood !== 'love';
          rig.mouthLove.visible = activeMood === 'love';

          // Eye cursor tracking + natural blink
          const eyeOffX = anim.pointerX * 0.01;
          const eyeOffY = -anim.pointerY * 0.007;
          rig.eyeScalePivotL.position.x = -MUSE_EYE_X + eyeOffX;
          rig.eyeScalePivotR.position.x = MUSE_EYE_X + eyeOffX;
          rig.eyeScalePivotL.position.y = MUSE_EYE_Y + eyeOffY;
          rig.eyeScalePivotR.position.y = MUSE_EYE_Y + eyeOffY;

          if (!prefersReduced) {
            nextBlinkAt -= dt;
            if (nextBlinkAt <= 0 && blinkProgress === 0) {
              blinkProgress = 0.18;
              nextBlinkAt = 2.6 + Math.random() * 2.2;
            }
            let blinkScaleY = 1;
            if (blinkProgress > 0) {
              blinkProgress = Math.max(0, blinkProgress - dt);
              const phase = Math.sin((blinkProgress / 0.18) * Math.PI);
              blinkScaleY = 1 - phase * 0.9;
            }
            rig.eyeScalePivotL.scale.y = blinkScaleY;
            rig.eyeScalePivotR.scale.y = blinkScaleY;
          }

          // Ambient particle emissions per mood
          ambientTimer += dt;
          const ambientInterval = isBackMode
            ? 1.15
            : activeMood === 'love'
              ? 0.7
              : activeMood === 'naughty'
                ? 1.05
                : 3.8;
          if (!prefersReduced && ambientTimer >= ambientInterval) {
            ambientTimer = 0;
            if (isBackMode) rig.spawnBurst('star', 2);
            else if (activeMood === 'love') rig.spawnBurst('heart', 2);
            else if (activeMood === 'naughty') rig.spawnBurst('star', 2);
            else rig.spawnBurst('spark', 1);
          }

          // Tap/Spin Jump squash-and-stretch impulse
          let jumpY = 0;
          let jumpSquash = 0;
          if (anim.jumpTimer > 0) {
            anim.jumpTimer = Math.max(0, anim.jumpTimer - dt);
            const p = 1 - anim.jumpTimer / 0.65;
            jumpY = Math.sin(p * Math.PI) * anim.jumpStrength;
            jumpSquash = Math.sin(p * Math.PI) * 0.12;
          }

          // Articulated 3D Choreography per Mode
          const isSpinActive = Math.abs(anim.spinRemaining) > 0.15;
          let posX = 0;
          let posY = 0;
          let tiltZ = 0;
          let tiltX = 0;
          let scaleY = 1 + jumpSquash;
          let scaleXZ = 1 - jumpSquash * 0.5;
          let armZL = -0.34;
          let armZR = 0.34;
          let armXL = 0;
          let armXR = 0;
          let legXL = 0;
          let legXR = 0;
          let legZL = -0.04;
          let legZR = 0.04;
          let tailY = 0;
          let tailX = 0;

          if (!prefersReduced) {
            if (isSpinActive) {
              // Arms spread joyfully outward in 360° pirouette
              armZL = -1.48;
              armZR = 1.48;
              armXL = -0.15;
              armXR = -0.15;
              legXL = 0.24;
              legXR = -0.24;
              tailY = Math.sin(elapsed * 16) * 0.35;
            } else if (isBackMode) {
              // Scroll-Triggered Back-View ("Ulta") Cheeky Hip-Wiggle & Arm Wave Dance
              const b = elapsed * 7.8;
              const s = Math.sin(b);
              const c = Math.cos(b);
              posX = s * 0.14;
              posY = Math.abs(c) * 0.15;
              tiltZ = s * 0.17;
              tiltX = -0.06 + Math.sin(b * 2) * 0.06;
              scaleY = 1 + c * 0.045;
              scaleXZ = 1 - c * 0.025;
              // Wave both arms cheerfully high in air
              armZL = -2.05 + Math.sin(elapsed * 9.5) * 0.42;
              armZR = 2.05 + Math.cos(elapsed * 9.5) * 0.42;
              armXL = -0.18;
              armXR = -0.18;
              // Alternate bouncy back footsteps
              legXL = Math.max(0, s) * 0.34;
              legXR = Math.max(0, -s) * 0.34;
              legZL = -0.1 - Math.max(0, s) * 0.08;
              legZR = 0.1 + Math.max(0, -s) * 0.08;
              // Excited rapid tail wag!
              tailY = Math.sin(elapsed * 15.5) * 0.52;
              tailX = Math.abs(Math.cos(elapsed * 15.5)) * 0.26;
            } else if (activeMood === 'love') {
              const t = elapsed * 5.2;
              const s = Math.sin(t);
              posY = Math.abs(s) * 0.11;
              tiltZ = s * 0.1;
              tiltX = 0.04;
              scaleY = 1 + Math.cos(t * 2) * 0.035;
              scaleXZ = 1 - Math.cos(t * 2) * 0.018;
              armZL = -1.15 - Math.sin(t * 2) * 0.2;
              armZR = 1.15 + Math.sin(t * 2) * 0.2;
              armXL = -0.42;
              armXR = -0.42;
              legXL = Math.sin(t) * 0.12;
              legXR = -Math.sin(t) * 0.12;
              tailY = Math.sin(elapsed * 9) * 0.3;
              // Pulse 3D heart eyes
              const hPulse = 1 + Math.sin(elapsed * 8) * 0.12;
              rig.loveEyes.scale.setScalar(hPulse);
            } else if (activeMood === 'naughty') {
              const t = elapsed * 9.5;
              const s = Math.sin(t);
              posX = s * 0.11;
              posY = Math.abs(Math.cos(t)) * 0.12;
              tiltZ = s * 0.15;
              tiltX = 0.07;
              armZL = -1.52 + s * 0.32;
              armZR = 0.55 - s * 0.24;
              armXL = -0.25;
              armXR = 0.22;
              legXL = Math.max(0, s) * 0.26;
              legXR = Math.max(0, -s) * 0.26;
              tailY = Math.sin(elapsed * 12) * 0.4;
              // Wiggle naughty pink tongue
              rig.tonguePivot.rotation.z = Math.sin(elapsed * 12) * 0.28;
              rig.tonguePivot.rotation.x = 0.15 + Math.sin(elapsed * 8) * 0.12;
            } else {
              // Happy Signature Dance Groove
              const t = elapsed * 5.6;
              const s = Math.sin(t);
              const bounce = Math.abs(s);
              posX = s * 0.09;
              posY = bounce * 0.14;
              tiltZ = s * 0.085;
              scaleY = 0.985 + bounce * 0.045;
              scaleXZ = 1.012 - bounce * 0.022;
              armZL = -0.52 - Math.max(-0.2, s) * 0.85;
              armZR = 0.52 + Math.max(-0.2, -s) * 0.85;
              armXL = Math.cos(t) * 0.28;
              armXR = -Math.cos(t) * 0.28;
              legXL = Math.max(0, s) * 0.28;
              legXR = Math.max(0, -s) * 0.28;
              tailY = Math.sin(elapsed * 7) * 0.24;
            }
          }

          rig.bodyPivot.position.set(posX, posY + jumpY, 0);
          rig.bodyPivot.rotation.z = tiltZ;
          rig.bodyPivot.rotation.x = tiltX;
          rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

          rig.armPivotL.rotation.set(armXL, 0, armZL);
          rig.armPivotR.rotation.set(armXR, 0, armZR);
          rig.legPivotL.rotation.set(legXL, 0, legZL);
          rig.legPivotR.rotation.set(legXR, 0, legZR);
          rig.tailPivot.rotation.set(tailX, tailY, 0);

          // Ground contact shadow dims & shrinks slightly as mascot jumps
          const airLift = clamp(posY + jumpY, 0, 0.7);
          const shadowMat = rig.shadowDisc.material as THREE.MeshBasicMaterial;
          shadowMat.opacity = 0.54 * (1 - airLift * 0.45);
          rig.shadowDisc.scale.setScalar(1 - airLift * 0.28);
          rig.shadowDisc.position.x = posX * 0.7;

          rig.updateParticles(dt);
          renderer.render(scene, camera);
        };

        rafId = requestAnimationFrame(animate);
      } catch (err) {
        console.error('Failed to initialize 3D Muse mascot:', err);
      }
    };

    void initThree();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      rig?.dispose();
      pmremTarget?.dispose();
      renderer?.dispose();
    };
  }, []);

  // Pointer drag-to-orbit 360° & tap/fast-swipe handlers
  const dragSessionRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastT: number;
    movedPx: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    movedPx: 0,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragSessionRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: now,
      movedPx: 0,
    };
    animRef.current.dragging = true;
    animRef.current.idleSinceDrag = 0;
    animRef.current.dragVelX = 0;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = dragSessionRef.current;
    const now = performance.now();

    if (!sess.active || sess.pointerId !== e.pointerId) {
      // Hover fast-swipe detection (desktop cursor sweep across mascot)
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

    animRef.current.dragYaw += dx * 0.013;
    animRef.current.dragPitch = clamp(
      animRef.current.dragPitch + dy * 0.0055,
      -0.38,
      0.42,
    );
    animRef.current.dragVelX = clamp((dx * 0.013) / dt, -14, 14);
    animRef.current.idleSinceDrag = 0;
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const sess = dragSessionRef.current;
    if (!sess.active || sess.pointerId !== e.pointerId) return;
    sess.active = false;
    animRef.current.dragging = false;
    animRef.current.idleSinceDrag = 0;
    setIsDragging(false);

    if (cancelled) return;

    if (sess.movedPx < 8) {
      // Short click/tap -> happy bounce + mood cycle
      animRef.current.jumpTimer = 0.55;
      animRef.current.jumpStrength = 0.3;
      callbacksRef.current.onTap(e.clientX, e.clientY);
    } else if (Math.abs(animRef.current.dragVelX) > 6.5) {
      callbacksRef.current.onFastSwipe(e.clientX, e.clientY);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Drag to rotate 3D AUREVÉ mascot 360 degrees, or click to switch Dance, Love, and Naughty expressions"
      className={`muse-3d-stage ${isDragging ? 'is-dragging' : ''} ${webglReady ? 'is-ready' : ''}`}
      onPointerEnter={() => onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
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
    >
      <div ref={containerRef} className="muse-3d-canvas-host" />
      <span className="muse-3d-badge" aria-hidden="true">
        3D · DRAG TO SPIN 360°
      </span>
    </div>
  );
}
