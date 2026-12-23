import type * as THREE from 'three';

export type ThreeModule = typeof import('three');
export type Mascot3DMood = 'dance' | 'love' | 'naughty';

export interface Muse3DRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  faceGroup: THREE.Group;
  normalEyes: THREE.Group;
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  eyeScalePivotL: THREE.Group;
  eyeScalePivotR: THREE.Group;
  loveEyes: THREE.Group;
  naughtyFace: THREE.Group;
  tonguePivot: THREE.Group;
  mouthNormal: THREE.Mesh;
  mouthLove: THREE.Group;
  armPivotL: THREE.Group;
  armPivotR: THREE.Group;
  legPivotL: THREE.Group;
  legPivotR: THREE.Group;
  tailPivot: THREE.Group;
  shadowDisc: THREE.Mesh;
  particlesGroup: THREE.Group;
  particleItems: Particle3DItem[];
  setFaceBlush: (isLove: boolean) => void;
  spawnBurst: (kind: 'heart' | 'star' | 'spark', count: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

export interface Particle3DItem {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  spinSpeed: number;
  baseScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates the front Z coordinate on the Muse plush body before hood carve,
 * used so the face pillow and 3D eyes/mouth sit snugly against curvature.
 */
function evalFrontSurfaceZ(x: number, y: number): number {
  const h = clamp((y - 0.25) / 1.08, -0.98, 0.98);
  const sinT = Math.sqrt(Math.max(0.02, 1 - h * h));
  const bellyT = smoothstep(0.5, -0.45, h);
  const baseScale = 0.725 + 0.235 * bellyT;
  const rx = Math.max(0.18, sinT * baseScale);
  const cosPhi = clamp(x / rx, -0.95, 0.95);
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const tummy =
    sinPhi * Math.exp(-Math.pow((h + 0.28) / 0.42, 2));
  return sinPhi * sinT * baseScale * 0.83 + tummy * 0.08;
}

/**
 * Computes exact Z coordinate on the cream face cushion dome for a facial point.
 */
export function evalFaceSurfaceZ(fx: number, fy: number): number {
  const dx = Math.abs(fx) / 0.405;
  const dy = Math.abs(fy - 0.74) / 0.3;
  const sq = Math.pow(Math.pow(dx, 3.0) + Math.pow(dy, 3.0), 1 / 3.0);
  const baseZ = evalFrontSurfaceZ(fx, fy);
  const pillowDome = 0.052 * Math.max(0, 1 - sq * sq * 0.88);
  return baseZ - 0.065 + pillowDome;
}

function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Builds seamless tiled canvas maps for soft oatmeal-cream plush fur:
 * - albedo map (warm oatmeal fur color + micro strand highlights)
 * - bump map (fluffy directional tuft depth)
 * - shell alpha maps (for lightweight outer fuzz layers around silhouette)
 */
function createPlushFurTextures(THREE: ThreeModule) {
  const size = 512;
  const rand = seededNoise(90421);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  aCtx.fillStyle = '#e7dac6';
  aCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const shellCanvas = document.createElement('canvas');
  shellCanvas.width = size;
  shellCanvas.height = size;
  const sCtx = shellCanvas.getContext('2d')!;
  sCtx.clearRect(0, 0, size, size);

  // Seamless wrapping stroke helper
  const drawWrapped = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dx: number,
    dy: number,
    stroke: string,
    width: number,
  ) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    for (let ox = -size; ox <= size; ox += size) {
      if (
        x + ox < -18 ||
        x + ox > size + 18 ||
        (ox !== 0 && x > 18 && x < size - 18)
      ) {
        continue;
      }
      for (let oy = -size; oy <= size; oy += size) {
        if (
          y + oy < -18 ||
          y + oy > size + 18 ||
          (oy !== 0 && y > 18 && y < size - 18)
        ) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(
          x + ox + dx * 0.5 + 1.1,
          y + oy + dy * 0.5,
          x + ox + dx,
          y + oy + dy,
        );
        ctx.stroke();
      }
    }
  };

  // Pass 1: Soft underlying warm coat variation & tuft shading
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 8;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 0.72;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;

    const shade = rand();
    const albedoCol =
      shade < 0.3
        ? 'rgba(214, 196, 172, 0.55)'
        : shade < 0.72
          ? 'rgba(241, 231, 214, 0.65)'
          : 'rgba(255, 248, 236, 0.62)';
    drawWrapped(aCtx, x, y, dx, dy, albedoCol, 1.8);

    const bVal = Math.round(90 + shade * 150);
    drawWrapped(bCtx, x, y, dx, dy, `rgba(${bVal},${bVal},${bVal},0.55)`, 1.9);
  }

  // Pass 2: Fine fuzzy plush hairs + silhouette fuzz follicle map
  for (let i = 0; i < 9500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3.5 + rand() * 6.5;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 1.1;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const light = rand();

    const tipCol =
      light > 0.5
        ? 'rgba(255, 251, 243, 0.58)'
        : 'rgba(229, 214, 192, 0.52)';
    drawWrapped(aCtx, x, y, dx, dy, tipCol, 1.15);

    const bv = Math.round(140 + light * 112);
    drawWrapped(bCtx, x, y, dx, dy, `rgba(${bv},${bv},${bv},0.6)`, 1.2);

    if (i < 5800) {
      drawWrapped(
        sCtx,
        x,
        y,
        dx * 0.8,
        dy * 0.8,
        'rgba(255, 250, 240, 0.92)',
        1.5,
      );
    }
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(3, 3);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const shellMap = new THREE.CanvasTexture(shellCanvas);
  shellMap.colorSpace = THREE.SRGBColorSpace;
  shellMap.wrapS = THREE.RepeatWrapping;
  shellMap.wrapT = THREE.RepeatWrapping;
  shellMap.repeat.set(4, 4);

  return {albedoMap, bumpMap, shellMap};
}

/**
 * Generates warm satin peach-cream face texture with airbrushed rosy cheek blush.
 */
function createFaceBlushTexture(
  THREE: ThreeModule,
  intenseLove: boolean,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm peach-cream skin base with soft inner rim AO vignette
  const baseGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.46,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.54,
  );
  baseGrad.addColorStop(0, '#fff4e3');
  baseGrad.addColorStop(0.68, '#ffe9d1');
  baseGrad.addColorStop(1, '#ecc8ad');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Rosy left & right airbrushed cheeks
  const cheekAlpha = intenseLove ? 0.62 : 0.36;
  const cheekRadius = intenseLove ? size * 0.19 : size * 0.16;
  const cheeks = [
    {cx: size * 0.27, cy: size * 0.58},
    {cx: size * 0.73, cy: size * 0.58},
  ];
  for (const {cx, cy} of cheeks) {
    const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, cheekRadius);
    blush.addColorStop(
      0,
      intenseLove
        ? `rgba(255, 86, 134, ${cheekAlpha})`
        : `rgba(255, 132, 128, ${cheekAlpha})`,
    );
    blush.addColorStop(
      0.55,
      intenseLove
        ? `rgba(255, 118, 152, ${cheekAlpha * 0.48})`
        : `rgba(255, 156, 146, ${cheekAlpha * 0.4})`,
    );
    blush.addColorStop(1, 'rgba(255, 160, 150, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates radial contact shadow texture for grounded 3D lighting.
 */
function createContactShadowTexture(THREE: ThreeModule): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(8, 5, 22, 0.58)');
  grad.addColorStop(0.55, 'rgba(8, 5, 22, 0.24)');
  grad.addColorStop(1, 'rgba(8, 5, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Parametric high-res volumetric pear/hooded-onesie Muse torso + head mesh.
 * Features recessed face pocket and puffy raised fur hood cuff.
 */
function createBodyGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 76, 68);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const h = clamp(uy, -1, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - h * h));
    const phi = Math.atan2(uz, ux);
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    // Overall pear-hooded onesie profile
    const bellyT = smoothstep(0.5, -0.45, h);
    const baseScale = 0.725 + 0.235 * bellyT;

    let x = cosPhi * sinT * baseScale;
    let y = h * 1.08 + 0.25;
    if (h < -0.78) {
      // Soft plush underside cushion
      const bot = smoothstep(-0.78, -1, h);
      y += bot * 0.09;
    }

    const tummy = Math.max(0, sinPhi) * Math.exp(-Math.pow((h + 0.28) / 0.42, 2));
    const backCurve =
      Math.max(0, -sinPhi) * Math.exp(-Math.pow((h + 0.44) / 0.36, 2));
    let z = sinPhi * sinT * baseScale * 0.83 + tummy * 0.08 - backCurve * 0.055;

    // Front recessed face pocket + raised plush hood rim
    if (sinPhi > 0.08) {
      const dx = Math.abs(x) / 0.395;
      const dy = Math.abs(y - 0.74) / 0.295;
      const sq = Math.pow(Math.pow(dx, 3.0) + Math.pow(dy, 3.0), 1 / 3.0);

      if (sq < 1.06) {
        const carve = smoothstep(1.06, 0.76, sq);
        z -= carve * 0.115;
      }
      if (sq > 0.82 && sq < 1.42) {
        const rim = Math.exp(-Math.pow((sq - 1.05) / 0.145, 2));
        z += rim * 0.058;
        // Slightly plump hood ring radially
        if (sq > 0.92) {
          const push = rim * 0.028;
          x += Math.sign(x) * (dx / (dx + dy + 0.01)) * push;
          y += Math.sign(y - 0.74) * (dy / (dx + dy + 0.01)) * push;
        }
      }
    }

    pos.setXYZ(i, x, y, z);

    // Adjust UV scaling for even plush fur density across head and belly
    uv.setXY(i, (phi + Math.PI) / (2 * Math.PI), (h + 1) * 0.5);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Clones a mesh geometry and pushes vertices smoothly outward along vertex normals
 * to render translucent plush fuzz shell layers.
 */
function createFurShellGeometry(
  baseGeo: THREE.BufferGeometry,
  offset: number,
): THREE.BufferGeometry {
  const shell = baseGeo.clone();
  const pos = shell.attributes.position;
  const norm = shell.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * offset,
      pos.getY(i) + norm.getY(i) * offset,
      pos.getZ(i) + norm.getZ(i) * offset,
    );
  }
  return shell;
}

/**
 * Curved cream squircle face cushion nestled inside the sculpted plush hood cavity.
 */
function createFaceGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const radialSegs = 22;
  const angSegs = 68;
  const rx = 0.408;
  const ry = 0.305;
  const cy = 0.74;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= radialSegs; r++) {
    const rt = r / radialSegs;
    for (let a = 0; a <= angSegs; a++) {
      const th = (a / angSegs) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      // Superellipse mapping so rim fills rounded squircle hood cleanly
      const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.72);
      const sy = Math.sign(s) * Math.pow(Math.abs(s), 0.72);

      const x = sx * rx * rt;
      const y = cy + sy * ry * rt;
      const z = evalFaceSurfaceZ(x, y);

      positions.push(x, y, z);
      uvs.push(0.5 + (x / (rx * 2)) * 0.94, 0.5 + ((y - cy) / (ry * 2)) * 0.94);
    }
  }

  const rowLen = angSegs + 1;
  for (let r = 0; r < radialSegs; r++) {
    for (let a = 0; a < angSegs; a++) {
      const i0 = r * rowLen + a;
      const i1 = i0 + 1;
      const i2 = (r + 1) * rowLen + a;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1);
      indices.push(i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Soft plush arm tapering slightly into a rounded mitten paw with subtle inward thumb curve.
 */
function createArmGeometry(
  THREE: ThreeModule,
  side: -1 | 1,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 34, 34);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Map uy in [-1, 1] -> t in [0 (shoulder root), 1 (paw tip)]
    const t = clamp((1 - uy) * 0.5, 0, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - uy * uy));

    // Tapering radius profile
    const radius =
      t < 0.25
        ? 0.162
        : t < 0.72
          ? 0.162 + (t - 0.25) * 0.015
          : 0.169 - (t - 0.72) * 0.14;

    const lengthY = -t * 0.68 + 0.08;
    // Slight thumb puff on inner-front near paw tip
    const pawBump =
      t > 0.68 && t < 0.94 && Math.cos(Math.atan2(uz, ux)) * side < -0.15
        ? 0.032 * Math.sin(((t - 0.68) / 0.26) * Math.PI)
        : 0;

    const x = (ux / Math.max(0.001, sinT)) * sinT * (radius + pawBump);
    const y = lengthY;
    const z =
      (uz / Math.max(0.001, sinT)) * sinT * radius * 0.92 +
      Math.sin(t * Math.PI * 0.85) * 0.038;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Stubby rounded plush leg with flat cushioned paw bottom.
 */
function createLegGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 32, 30);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const t = clamp((1 - uy) * 0.5, 0, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - uy * uy));
    const radius = 0.205 - t * 0.032;

    let y = -t * 0.44 + 0.08;
    // Flatten sole gently so feet ground solidly
    if (t > 0.86) {
      const f = smoothstep(0.86, 1.0, t);
      y += f * 0.032;
    }

    const toeForward = t > 0.55 ? smoothstep(0.55, 0.95, t) * 0.045 : 0;
    const x = (ux / Math.max(0.001, sinT)) * sinT * radius;
    const z = (uz / Math.max(0.001, sinT)) * sinT * radius * 1.05 + toeForward;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates beveled 3D extruded heart mesh (used both for Love eyes and floating particles).
 */
function createHeartGeometry(
  THREE: ThreeModule,
  scale = 1,
  depth = 0.35,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.25);
  shape.bezierCurveTo(0, 0.55, -0.5, 0.55, -0.5, 0.15);
  shape.bezierCurveTo(-0.5, -0.18, -0.1, -0.4, 0, -0.55);
  shape.bezierCurveTo(0.1, -0.4, 0.5, -0.18, 0.5, 0.15);
  shape.bezierCurveTo(0.5, 0.55, 0, 0.55, 0, 0.25);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.09,
    bevelThickness: 0.09,
  });
  geo.center();
  geo.scale(scale, scale, scale);
  return geo;
}

/**
 * Creates beveled 3D 4-point sparkle/star mesh for Naughty and Spin particles.
 */
function createSparkStarGeometry(THREE: ThreeModule, scale = 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 4;
  const outer = 0.52;
  const inner = 0.18;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const ang = (i / (points * 2)) * Math.PI * 2;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  geo.center();
  geo.scale(scale, scale, scale);
  return geo;
}

/**
 * Builds the entire interactive 3D volumetric Muse plush rig with fur shell layers,
 * articulated shoulder/hip joints, wagging back pom-pom tail, and multi-mood 3D faces.
 */
export function buildMuse3DRig(THREE: ThreeModule): Muse3DRig {
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const {albedoMap, bumpMap, shellMap} = createPlushFurTextures(THREE);
  track(albedoMap);
  track(bumpMap);
  track(shellMap);

  const faceTexNormal = track(createFaceBlushTexture(THREE, false));
  const faceTexLove = track(createFaceBlushTexture(THREE, true));
  const shadowTex = track(createContactShadowTexture(THREE));

  const plushMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: albedoMap,
      bumpMap,
      bumpScale: 0.038,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color('#fffaf0'),
    }),
  );

  // Soft outer fur shell materials creating real fuzzy edges in 3D silhouette
  const shellOffsets = [0.009, 0.019, 0.03];
  const shellMats = shellOffsets.map((_, idx) =>
    track(
      new THREE.MeshStandardMaterial({
        color: idx === 2 ? '#fff8ec' : '#f3eadb',
        map: shellMap,
        alphaMap: shellMap,
        transparent: true,
        opacity: [0.54, 0.36, 0.2][idx],
        alphaTest: 0.14,
        depthWrite: false,
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
  );

  const faceMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: faceTexNormal,
      roughness: 0.56,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#ffd9cc'),
      clearcoat: 0.06,
      clearcoatRoughness: 0.7,
    }),
  );

  const glossyBlackMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x110c0e,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );

  const catchlightMat = track(
    new THREE.MeshBasicMaterial({color: 0xffffff}),
  );

  const lovePinkMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xff2d83,
      emissive: 0xff166b,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );

  const mouthDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x261513,
      roughness: 0.38,
      metalness: 0.0,
    }),
  );

  const tongueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xff6293,
      emissive: 0xd93068,
      emissiveIntensity: 0.12,
      roughness: 0.24,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18,
    }),
  );

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Helper to mount opaque plush core + fuzzy silhouette fur shells cleanly
  const createPlushMeshGroup = (
    baseGeo: THREE.BufferGeometry,
    castShadow = true,
    includeShells = true,
  ) => {
    track(baseGeo);
    const group = new THREE.Group();
    const core = new THREE.Mesh(baseGeo, plushMat);
    core.castShadow = castShadow;
    core.receiveShadow = true;
    group.add(core);

    if (includeShells) {
      shellOffsets.forEach((offset, idx) => {
        const sGeo = track(createFurShellGeometry(baseGeo, offset));
        const shellMesh = new THREE.Mesh(sGeo, shellMats[idx]);
        shellMesh.renderOrder = idx + 1;
        group.add(shellMesh);
      });
    }
    return group;
  };

  // 1. Torso & Hood Body
  const bodyGeo = createBodyGeometry(THREE);
  const bodyPlush = createPlushMeshGroup(bodyGeo, true, true);
  bodyPivot.add(bodyPlush);

  // 2. Sculpted Cream Face Cushion + 3D Facial Expressions
  const faceGroup = new THREE.Group();
  const faceGeo = track(createFaceGeometry(THREE));
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.receiveShadow = true;
  faceGroup.add(faceMesh);
  bodyPivot.add(faceGroup);

  const eyeX = 0.165;
  const eyeY = 0.755;
  const eyeZ = evalFaceSurfaceZ(eyeX, eyeY);

  // Normal 3D Glossy Button Eyes + Catchlights
  const normalEyes = new THREE.Group();
  const eyeSphereGeo = track(new THREE.SphereGeometry(0.044, 24, 20));
  const catchGeo = track(new THREE.SphereGeometry(0.011, 12, 10));

  const eyeScalePivotL = new THREE.Group();
  eyeScalePivotL.position.set(-eyeX, eyeY, eyeZ + 0.004);
  const eyeL = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  eyeL.scale.set(1, 1.06, 0.72);
  const catchL = new THREE.Mesh(catchGeo, catchlightMat);
  catchL.position.set(-0.013, 0.015, 0.028);
  eyeL.add(catchL);
  eyeScalePivotL.add(eyeL);

  const eyeScalePivotR = new THREE.Group();
  eyeScalePivotR.position.set(eyeX, eyeY, eyeZ + 0.004);
  const eyeR = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  eyeR.scale.set(1, 1.06, 0.72);
  const catchR = new THREE.Mesh(catchGeo, catchlightMat);
  catchR.position.set(-0.013, 0.015, 0.028);
  eyeR.add(catchR);
  eyeScalePivotR.add(eyeR);

  normalEyes.add(eyeScalePivotL, eyeScalePivotR);
  faceGroup.add(normalEyes);

  // Love Mode: 3D Extruded Glossy Pink Heart Eyes
  const loveEyes = new THREE.Group();
  const heartEyeGeo = track(createHeartGeometry(THREE, 0.118, 0.25));
  const heartEyeL = new THREE.Mesh(heartEyeGeo, lovePinkMat);
  heartEyeL.position.set(-eyeX, eyeY + 0.004, eyeZ + 0.022);
  heartEyeL.rotation.z = 0.14;
  const heartEyeR = new THREE.Mesh(heartEyeGeo, lovePinkMat);
  heartEyeR.position.set(eyeX, eyeY + 0.004, eyeZ + 0.022);
  heartEyeR.rotation.z = -0.14;
  loveEyes.add(heartEyeL, heartEyeR);
  loveEyes.visible = false;
  faceGroup.add(loveEyes);

  // Naughty Mode: Winking Left Eye + Sly Right Eye + Cheeky Brow + 3D Pink Tongue
  const naughtyFace = new THREE.Group();
  const winkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.042, -0.012, 0.014),
    new THREE.Vector3(0.015, 0.01, 0.022),
    new THREE.Vector3(-0.042, 0.026, 0.014),
  );
  const winkGeo = track(new THREE.TubeGeometry(winkCurve, 14, 0.011, 10, false));
  const winkMesh = new THREE.Mesh(winkGeo, mouthDarkMat);
  winkMesh.position.set(-eyeX + 0.01, eyeY, eyeZ + 0.008);
  naughtyFace.add(winkMesh);

  const slyEye = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  slyEye.scale.set(1.06, 0.94, 0.72);
  slyEye.position.set(eyeX, eyeY - 0.004, eyeZ + 0.005);
  const slyCatch = new THREE.Mesh(catchGeo, catchlightMat);
  slyCatch.position.set(0.012, 0.012, 0.028);
  slyEye.add(slyCatch);
  naughtyFace.add(slyEye);

  const browCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.038, 0.012, 0),
    new THREE.Vector3(0, 0.028, 0.006),
    new THREE.Vector3(0.038, 0.002, 0),
  );
  const browGeo = track(new THREE.TubeGeometry(browCurve, 12, 0.009, 8, false));
  const browMesh = new THREE.Mesh(browGeo, mouthDarkMat);
  browMesh.position.set(
    eyeX,
    eyeY + 0.056,
    evalFaceSurfaceZ(eyeX, eyeY + 0.056) + 0.01,
  );
  naughtyFace.add(browMesh);

  const tonguePivot = new THREE.Group();
  const mouthCenterZ = evalFaceSurfaceZ(0.018, 0.682);
  tonguePivot.position.set(0.018, 0.682, mouthCenterZ + 0.012);
  const tongueGeo = track(new THREE.SphereGeometry(0.031, 18, 16));
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.scale.set(0.88, 1.32, 0.56);
  tongueMesh.position.set(0, -0.02, 0.014);
  tongueMesh.rotation.x = 0.28;
  tonguePivot.add(tongueMesh);
  naughtyFace.add(tonguePivot);

  naughtyFace.visible = false;
  faceGroup.add(naughtyFace);

  // Mouths: Normal cute curve & Love ":3" double-cat smile
  const mouthPoints = [
    new THREE.Vector3(-0.05, 0.706, evalFaceSurfaceZ(-0.05, 0.706) + 0.012),
    new THREE.Vector3(0, 0.684, evalFaceSurfaceZ(0, 0.684) + 0.012),
    new THREE.Vector3(0.05, 0.706, evalFaceSurfaceZ(0.05, 0.706) + 0.012),
  ];
  const mouthNormalGeo = track(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(mouthPoints),
      20,
      0.0095,
      10,
      false,
    ),
  );
  const mouthNormal = new THREE.Mesh(mouthNormalGeo, mouthDarkMat);
  faceGroup.add(mouthNormal);

  const mouthLove = new THREE.Group();
  const catCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.058, 0.702, evalFaceSurfaceZ(-0.058, 0.702) + 0.012),
    new THREE.Vector3(-0.028, 0.684, evalFaceSurfaceZ(-0.028, 0.684) + 0.012),
    new THREE.Vector3(0, 0.701, evalFaceSurfaceZ(0, 0.701) + 0.012),
  ]);
  const catCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.701, evalFaceSurfaceZ(0, 0.701) + 0.012),
    new THREE.Vector3(0.028, 0.684, evalFaceSurfaceZ(0.028, 0.684) + 0.012),
    new THREE.Vector3(0.058, 0.702, evalFaceSurfaceZ(0.058, 0.702) + 0.012),
  ]);
  mouthLove.add(
    new THREE.Mesh(
      track(new THREE.TubeGeometry(catCurveL, 14, 0.0095, 10, false)),
      mouthDarkMat,
    ),
    new THREE.Mesh(
      track(new THREE.TubeGeometry(catCurveR, 14, 0.0095, 10, false)),
      mouthDarkMat,
    ),
  );
  mouthLove.visible = false;
  faceGroup.add(mouthLove);

  // 3. Articulated Plush Arms Anchored Deep in Shoulders (Zero Gap!)
  const armPivotL = new THREE.Group();
  armPivotL.position.set(-0.58, 0.27, 0.03);
  armPivotL.add(createPlushMeshGroup(createArmGeometry(THREE, -1), true, true));
  bodyPivot.add(armPivotL);

  const armPivotR = new THREE.Group();
  armPivotR.position.set(0.58, 0.27, 0.03);
  armPivotR.add(createPlushMeshGroup(createArmGeometry(THREE, 1), true, true));
  bodyPivot.add(armPivotR);

  // 4. Articulated Plush Legs Anchored Deep in Hips
  const legGeo = createLegGeometry(THREE);
  const legPivotL = new THREE.Group();
  legPivotL.position.set(-0.27, -0.68, 0.02);
  legPivotL.add(createPlushMeshGroup(legGeo, true, true));
  bodyPivot.add(legPivotL);

  const legPivotR = new THREE.Group();
  legPivotR.position.set(0.27, -0.68, 0.02);
  legPivotR.add(createPlushMeshGroup(legGeo.clone(), true, true));
  bodyPivot.add(legPivotR);

  // 5. Fluffy 3D Pom-Pom Bunny Tail on Lower Back (for 360° & Back-View Scroll Dance!)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.44, -0.58);
  const tailGeo = new THREE.SphereGeometry(0.18, 28, 24);
  const tailPlush = createPlushMeshGroup(tailGeo, true, true);
  tailPlush.position.set(0, 0, -0.09);
  tailPivot.add(tailPlush);
  bodyPivot.add(tailPivot);

  // 6. Ground Contact Shadow Disc
  const shadowGeo = track(new THREE.PlaneGeometry(2.15, 2.15));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(0, -1.16, 0);
  root.add(shadowDisc);

  // 7. Real 3D Particle Pool (Hearts & Sparkle Stars orbiting in 3D depth)
  const particlesGroup = new THREE.Group();
  root.add(particlesGroup);

  const heartPartGeo = track(createHeartGeometry(THREE, 0.14, 0.2));
  const starPartGeo = track(createSparkStarGeometry(THREE, 0.15));
  const sparkPartGeo = track(new THREE.OctahedronGeometry(0.075, 0));

  const particleMaterials = {
    heart: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xff4791,
        emissive: 0xff1f7a,
        emissiveIntensity: 0.35,
        roughness: 0.18,
        clearcoat: 0.9,
      }),
    ),
    star: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffe600,
        emissive: 0xffae00,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        clearcoat: 0.85,
      }),
    ),
    spark: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x00f0ff,
        emissive: 0x00c2ff,
        emissiveIntensity: 0.4,
        roughness: 0.18,
        clearcoat: 0.9,
      }),
    ),
  };

  const particleItems: Particle3DItem[] = [];
  for (let i = 0; i < 24; i++) {
    const kind = i % 3 === 0 ? 'heart' : i % 3 === 1 ? 'star' : 'spark';
    const mesh = new THREE.Mesh(
      kind === 'heart'
        ? heartPartGeo
        : kind === 'star'
          ? starPartGeo
          : sparkPartGeo,
      particleMaterials[kind],
    );
    mesh.visible = false;
    particlesGroup.add(mesh);
    particleItems.push({
      mesh,
      active: false,
      age: 0,
      maxAge: 1.4,
      vx: 0,
      vy: 0,
      vz: 0,
      spinSpeed: 2,
      baseScale: 1,
    });
  }

  let currentLoveBlush = false;
  const setFaceBlush = (isLove: boolean) => {
    if (isLove === currentLoveBlush) return;
    currentLoveBlush = isLove;
    faceMat.map = isLove ? faceTexLove : faceTexNormal;
    faceMat.needsUpdate = true;
  };

  let nextSlot = 0;
  const spawnBurst = (kind: 'heart' | 'star' | 'spark', count: number) => {
    const startIdx = kind === 'heart' ? 0 : kind === 'star' ? 1 : 2;
    let spawned = 0;
    for (let step = 0; step < particleItems.length && spawned < count; step++) {
      const idx = (nextSlot + step) % particleItems.length;
      if (idx % 3 !== startIdx) continue;
      const item = particleItems[idx];
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 0.55;
      item.active = true;
      item.age = 0;
      item.maxAge = 1.15 + Math.random() * 0.55;
      item.mesh.position.set(
        Math.cos(ang) * rad,
        -0.1 + Math.random() * 0.85,
        Math.sin(ang) * rad * 0.85,
      );
      item.vx = Math.cos(ang) * (0.28 + Math.random() * 0.35);
      item.vy = 0.85 + Math.random() * 0.75;
      item.vz = Math.sin(ang) * (0.22 + Math.random() * 0.3);
      item.spinSpeed = (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 2.5);
      item.baseScale = 0.7 + Math.random() * 0.55;
      item.mesh.visible = true;
      spawned++;
    }
    nextSlot = (nextSlot + 5) % particleItems.length;
  };

  const updateParticles = (dt: number) => {
    for (const item of particleItems) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.maxAge) {
        item.active = false;
        item.mesh.visible = false;
        continue;
      }
      const p = item.age / item.maxAge;
      item.mesh.position.x += item.vx * dt;
      item.mesh.position.y += item.vy * dt;
      item.mesh.position.z += item.vz * dt;
      item.mesh.rotation.y += item.spinSpeed * dt;
      item.mesh.rotation.z = Math.sin(item.age * 5) * 0.22;

      const s =
        p < 0.22
          ? (p / 0.22) * item.baseScale
          : (1 - (p - 0.22) / 0.78) * item.baseScale;
      item.mesh.scale.setScalar(Math.max(0.01, s));
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    root,
    bodyPivot,
    faceGroup,
    normalEyes,
    eyeL,
    eyeR,
    eyeScalePivotL,
    eyeScalePivotR,
    loveEyes,
    naughtyFace,
    tonguePivot,
    mouthNormal,
    mouthLove,
    armPivotL,
    armPivotR,
    legPivotL,
    legPivotR,
    tailPivot,
    shadowDisc,
    particlesGroup,
    particleItems,
    setFaceBlush,
    spawnBurst,
    updateParticles,
    dispose,
  };
}
