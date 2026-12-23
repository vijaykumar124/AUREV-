import {useEffect, useRef, useState} from 'react';
import type * as THREE from 'three';
import {
  buildAureveBot3DRig,
  type AureveBot3DRig,
  type Mascot3DMood,
} from '~/lib/aureveBot3d';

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
 * Interactive WebGL Three.js 3D AUREVÉ Toy Bot canvas:
 * - Client-only dynamic import (`await import('three')`) so Oxygen SSR stays untouched
 * - True 360° drag-to-orbit inspection + smooth cursor eye/visor look tracking
 * - Real 3D scroll turn-around ("ulta" back-view dance showing twin thruster backpack)
 * - Clean studio ceramic & glass lighting for Dance, 360° Spin, Love (♥), and Naughty (:P)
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

  // Queue 360° 3D turntable spin when triggered
  const prevSpinTokenRef = useRef(spinToken);
  useEffect(() => {
    if (spinToken === prevSpinTokenRef.current) return;
    prevSpinTokenRef.current = spinToken;
    animRef.current.spinRemaining += Math.PI * 2;
    animRef.current.jumpTimer = 0.65;
    animRef.current.jumpStrength = 0.42;
    animRef.current.burstQueue.push({kind: 'spark', count: 7});
  }, [spinToken]);

  // Burst 3D particles & bounce on mood change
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

  // Global mouse parallax look tracking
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

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let rig: AureveBot3DRig | null = null;
    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    let resizeObserver: ResizeObserver | null = null;

    const initThree = async () => {
      try {
        const THREE = await import('three');
        if (disposed || !containerRef.current) return;

        const width = Math.max(280, container.clientWidth || 560);
        const height = Math.max(280, container.clientHeight || 560);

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

        // Rich Studio Softbox Environment Map for Apple-like Ceramic & OLED Glass Reflections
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

        const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
        camera.position.set(0, 0.12, 4.75);
        camera.lookAt(0, 0.04, 0);

        // Clean Studio 3-Point + Sky/Ground Fill Lighting
        const hemi = new THREE.HemisphereLight(0xffffff, 0x3b486b, 1.35);
        scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
        keyLight.position.set(-2.5, 4.0, 4.5);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 14;
        keyLight.shadow.camera.left = -2;
        keyLight.shadow.camera.right = 2;
        keyLight.shadow.camera.top = 2;
        keyLight.shadow.camera.bottom = -2;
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
        const antennaColorCyan = new THREE.Color(0x00f5ff);
        const antennaColorPink = new THREE.Color(0xff3d8f);
        const antennaColorGold = new THREE.Color(0xffe600);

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

          const tintHex =
            activeMood === 'love'
              ? '#ff4791'
              : activeMood === 'naughty' || isBackMode
                ? '#ffe600'
                : curAccent;
          bounceColor.set(tintHex);
          floorBounce.color.lerp(bounceColor, 0.08);

          // Antenna orb color shifts cleanly with mood
          const targetOrbCol =
            activeMood === 'love'
              ? antennaColorPink
              : activeMood === 'naughty' || isBackMode
                ? antennaColorGold
                : antennaColorCyan;
          rig.antennaOrbMat.color.lerp(targetOrbCol, 0.12);
          rig.antennaOrbMat.emissive.lerp(targetOrbCol, 0.12);

          while (anim.burstQueue.length > 0) {
            const b = anim.burstQueue.shift()!;
            rig.spawnBurst(b.kind, b.count);
          }

          // Smooth scroll-triggered 180° back turn ("ulta dance")
          const backBlend = smoothstep(0.1, 0.24, curScroll);
          const targetScrollYaw = backBlend * Math.PI;
          currentScrollYaw += (targetScrollYaw - currentScrollYaw) * Math.min(1, dt * 8);

          // 360° turntable spin consumption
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

          // Free drag orbit inertia + gentle return when idle
          if (!anim.dragging) {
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

          // Cursor parallax tracking
          const parallaxSign = backBlend > 0.5 ? -0.45 : 1;
          const targetLookYaw = anim.pointerX * 0.28 * parallaxSign;
          const targetLookPitch = anim.pointerY * 0.16;
          currentLookYaw += (targetLookYaw - currentLookYaw) * Math.min(1, dt * 7);
          currentLookPitch += (targetLookPitch - currentLookPitch) * Math.min(1, dt * 7);

          const heroScale = 1 - clamp(curScroll, 0, 1) * 0.24;
          rig.root.scale.setScalar(heroScale);
          rig.root.rotation.y = currentScrollYaw + anim.dragYaw + currentLookYaw;
          rig.root.rotation.x = anim.dragPitch + currentLookPitch;

          // OLED visor facial expression switching
          rig.danceEyesGroup.visible = activeMood === 'dance';
          rig.loveEyesGroup.visible = activeMood === 'love';
          rig.naughtyGroup.visible = activeMood === 'naughty';

          // Eye shift inside OLED screen + natural blink
          const eyeOffX = anim.pointerX * 0.022;
          const eyeOffY = -anim.pointerY * 0.015;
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

          // Ambient particle emissions
          ambientTimer += dt;
          const ambientInterval = isBackMode
            ? 1.1
            : activeMood === 'love'
              ? 0.68
              : activeMood === 'naughty'
                ? 1.0
                : 3.6;
          if (!prefersReduced && ambientTimer >= ambientInterval) {
            ambientTimer = 0;
            if (isBackMode) rig.spawnBurst('star', 2);
            else if (activeMood === 'love') rig.spawnBurst('heart', 2);
            else if (activeMood === 'naughty') rig.spawnBurst('star', 2);
            else rig.spawnBurst('spark', 1);
          }

          // Jump squash & stretch
          let jumpY = 0;
          let jumpSquash = 0;
          if (anim.jumpTimer > 0) {
            anim.jumpTimer = Math.max(0, anim.jumpTimer - dt);
            const p = 1 - anim.jumpTimer / 0.65;
            jumpY = Math.sin(p * Math.PI) * anim.jumpStrength;
            jumpSquash = Math.sin(p * Math.PI) * 0.1;
          }

          // Choreography per mood (keeping left C-arm <= -0.06 & right >= +0.06 so zero clipping!)
          const isSpinActive = Math.abs(anim.spinRemaining) > 0.15;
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

          if (!prefersReduced) {
            if (isSpinActive) {
              armZL = -1.45;
              armZR = 1.45;
              legXL = 0.24;
              legXR = -0.24;
              antennaZ = Math.sin(elapsed * 18) * 0.22;
            } else if (isBackMode) {
              // Scroll-triggered Back-View ("Ulta") Dance: Arms cheering high + hip wiggle!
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
              // Signature Dance Groove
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
          rig.bodyPivot.rotation.z = tiltZ;
          rig.bodyPivot.rotation.x = tiltX;
          rig.bodyPivot.scale.set(scaleXZ, scaleY, scaleXZ);

          rig.armPivotL.rotation.set(armXL, 0, armZL);
          rig.armPivotR.rotation.set(armXR, 0, armZR);
          rig.legPivotL.rotation.set(legXL, 0, legZL);
          rig.legPivotR.rotation.set(legXR, 0, legZR);
          rig.antennaPivot.rotation.set(antennaX, 0, antennaZ);

          // Pulse hover sole thruster glow with bounce
          const boostOpacity = clamp(0.65 + (posY + jumpY) * 0.9, 0.55, 1);
          rig.thrusterMatL.opacity = boostOpacity;
          rig.thrusterMatR.opacity = boostOpacity;

          const airLift = clamp(posY + jumpY, 0, 0.7);
          const shadowMat = rig.shadowDisc.material as THREE.MeshBasicMaterial;
          shadowMat.opacity = 0.52 * (1 - airLift * 0.45);
          rig.shadowDisc.scale.setScalar(1 - airLift * 0.28);
          rig.shadowDisc.position.x = posX * 0.7;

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
      aria-label="Drag to rotate 3D AUREVÉ Toy Bot 360 degrees, or click to switch Dance, Love, and Naughty expressions"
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
