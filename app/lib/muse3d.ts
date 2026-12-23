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

export const MUSE_EYE_X = 0.142;
export const MUSE_EYE_Y = 0.845;
const FACE_CENTER_Y = 0.83;
const FACE_HALF_W = 0.355;
const FACE_HALF_H = 0.25;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface ProfileSample {
  y: number;
  rx: number;
  rz: number;
}

/**
 * Slim-cute upright Muse silhouette control curve [t from top crown 0 -> pelvis base 1].
 * Keeps a broad rounded plush hood top, sleek chest, and soft pear belly (max rx = 0.62).
 */
const BODY_KNOTS: Array<[number, number, number, number]> = [
  [0.0, 1.28, 0.0, 0.0],
  [0.035, 1.264, 0.23, 0.2],
  [0.09, 1.195, 0.41, 0.355],
  [0.17, 1.035, 0.505, 0.43],
  [0.27, 0.83, 0.515, 0.435],
  [0.39, 0.56, 0.512, 0.43],
  [0.52, 0.28, 0.545, 0.455],
  [0.66, -0.02, 0.59, 0.49],
  [0.78, -0.32, 0.62, 0.51],
  [0.88, -0.54, 0.55, 0.455],
  [0.96, -0.695, 0.34, 0.28],
  [1.0, -0.74, 0.0, 0.0],
];

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evalBodyProfileAt(tNormalized: number): ProfileSample {
  const t = clamp(tNormalized, 0, 1);
  let seg = BODY_KNOTS.length - 2;
  for (let i = 0; i < BODY_KNOTS.length - 1; i++) {
    if (t <= BODY_KNOTS[i + 1][0]) {
      seg = i;
      break;
    }
  }
  const k0 = BODY_KNOTS[Math.max(0, seg - 1)];
  const k1 = BODY_KNOTS[seg];
  const k2 = BODY_KNOTS[seg + 1];
  const k3 = BODY_KNOTS[Math.min(BODY_KNOTS.length - 1, seg + 2)];

  const span = Math.max(0.0001, k2[0] - k1[0]);
  const localT = clamp((t - k1[0]) / span, 0, 1);

  return {
    y: catmullRom1D(k0[1], k1[1], k2[1], k3[1], localT),
    rx: Math.max(0, catmullRom1D(k0[2], k1[2], k2[2], k3[2], localT)),
    rz: Math.max(0, catmullRom1D(k0[3], k1[3], k2[3], k3[3], localT)),
  };
}

// Precompute monotonic Y -> Profile lookup so face pillow & eyes match body surface identically
const Y_LOOKUP: ProfileSample[] = Array.from({length: 161}, (_, idx) =>
  evalBodyProfileAt(idx / 160),
);

function evalFrontSurfaceAt(x: number, y: number): number {
  let closest = Y_LOOKUP[0];
  let bestDist = Infinity;
  for (const s of Y_LOOKUP) {
    const d = Math.abs(s.y - y);
    if (d < bestDist) {
      bestDist = d;
      closest = s;
    }
  }
  const rx = Math.max(0.18, closest.rx);
  const cosPhi = clamp(x / rx, -0.96, 0.96);
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const tummy =
    sinPhi * Math.exp(-Math.pow((y + 0.16) / 0.42, 2)) * 0.045;
  return sinPhi * closest.rz + tummy;
}

/**
 * Computes exact Z coordinate on the cream face cushion dome for a facial point.
 */
export function evalFaceSurfaceZ(fx: number, fy: number): number {
  const dx = Math.abs(fx) / FACE_HALF_W;
  const dy = Math.abs(fy - FACE_CENTER_Y) / FACE_HALF_H;
  const sq = Math.pow(Math.pow(dx, 3.0) + Math.pow(dy, 3.0), 1 / 3.0);
  const baseZ = evalFrontSurfaceAt(fx, fy);
  const pillowDome = 0.046 * Math.max(0, 1 - sq * sq * 0.88);
  return baseZ - 0.056 + pillowDome;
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
 * - shell alpha map (for lightweight outer fuzz layers around silhouette)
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

  return new THREE.CanvasTexture(canvas);
}

/**
 * Slim-cute upright pear-hooded Muse torso + rounded plush head mesh.
 * Built directly from BODY_KNOTS spline for exact plush proportions without ballooning.
 */
function createBodyGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const segU = 76;
  const segV = 72;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let v = 0; v <= segV; v++) {
    const tv = v / segV;
    const {y: baseY, rx, rz} = evalBodyProfileAt(tv);

    for (let u = 0; u <= segU; u++) {
      const tu = u / segU;
      const phi = tu * Math.PI * 2;
      const cosPhi = Math.cos(phi);
      const sinPhi = Math.sin(phi);

      let x = cosPhi * rx;
      let y = baseY;
      const tummy =
        Math.max(0, sinPhi) * Math.exp(-Math.pow((baseY + 0.16) / 0.42, 2)) * 0.045;
      const backCurve =
        Math.max(0, -sinPhi) *
        Math.exp(-Math.pow((baseY + 0.36) / 0.34, 2)) *
        0.04;
      let z = sinPhi * rz + tummy - backCurve;

      // Sculpt recessed squircle face pocket + rolled fur hood lip on front head
      if (sinPhi > 0.08 && baseY > 0.42) {
        const dx = Math.abs(x) / FACE_HALF_W;
        const dy = Math.abs(y - FACE_CENTER_Y) / FACE_HALF_H;
        const sq = Math.pow(Math.pow(dx, 3.0) + Math.pow(dy, 3.0), 1 / 3.0);

        if (sq < 1.06) {
          const carve = smoothstep(1.06, 0.76, sq);
          z -= carve * 0.095;
        }
        if (sq > 0.82 && sq < 1.4) {
          const rim = Math.exp(-Math.pow((sq - 1.04) / 0.14, 2));
          z += rim * 0.048;
          if (sq > 0.92) {
            const push = rim * 0.022;
            x += Math.sign(x) * (dx / (dx + dy + 0.01)) * push;
            y += Math.sign(y - FACE_CENTER_Y) * (dy / (dx + dy + 0.01)) * push;
          }
        }
      }

      positions.push(x, y, z);
      uvs.push(tu, 1 - tv);
    }
  }

  const rowLen = segU + 1;
  for (let v = 0; v < segV; v++) {
    for (let u = 0; u < segU; u++) {
      const i0 = v * rowLen + u;
      const i1 = i0 + 1;
      const i2 = (v + 1) * rowLen + u;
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

function createFaceGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const radialSegs = 22;
  const angSegs = 68;
  const rx = FACE_HALF_W + 0.012;
  const ry = FACE_HALF_H + 0.01;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= radialSegs; r++) {
    const rt = r / radialSegs;
    for (let a = 0; a <= angSegs; a++) {
      const th = (a / angSegs) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.72);
      const sy = Math.sign(s) * Math.pow(Math.abs(s), 0.72);

      const x = sx * rx * rt;
      const y = FACE_CENTER_Y + sy * ry * rt;
      const z = evalFaceSurfaceZ(x, y);

      positions.push(x, y, z);
      uvs.push(
        0.5 + (x / (rx * 2)) * 0.94,
        0.5 + ((y - FACE_CENTER_Y) / (ry * 2)) * 0.94,
      );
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
 * Graceful tapered plush arm with subtle elbow drape and tiny mitten thumb paw.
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

    const t = clamp((1 - uy) * 0.5, 0, 1);
    const sinT = Math.sqrt(Math.max(0, 1 - uy * uy));

    const radius =
      t < 0.25
        ? 0.138
        : t < 0.72
          ? 0.138 + (t - 0.25) * 0.012
          : 0.144 - (t - 0.72) * 0.135;

    const lengthY = -t * 0.72 + 0.07;
    const pawBump =
      t > 0.7 && t < 0.94 && Math.cos(Math.atan2(uz, ux)) * side < -0.15
        ? 0.028 * Math.sin(((t - 0.7) / 0.24) * Math.PI)
        : 0;

    const x = (ux / Math.max(0.001, sinT)) * sinT * (radius + pawBump);
    const y = lengthY;
    const z =
      (uz / Math.max(0.001, sinT)) * sinT * radius * 0.92 +
      Math.sin(t * Math.PI * 0.85) * 0.032;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Clean stubby plush leg with flat cushioned paw bottom.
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
    const radius = 0.172 - t * 0.022;

    let y = -t * 0.45 + 0.07;
    if (t > 0.86) {
      const f = smoothstep(0.86, 1.0, t);
      y += f * 0.03;
    }

    const toeForward = t > 0.55 ? smoothstep(0.55, 0.95, t) * 0.04 : 0;
    const x = (ux / Math.max(0.001, sinT)) * sinT * radius;
    const z = (uz / Math.max(0.001, sinT)) * sinT * radius * 1.05 + toeForward;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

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
 * Builds the slimmed-down true 3D volumetric Muse plush rig with fur shell layers,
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
      bumpScale: 0.036,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color('#fffaf0'),
    }),
  );

  const shellOffsets = [0.008, 0.017, 0.026];
  const shellMats = shellOffsets.map((_, idx) =>
    track(
      new THREE.MeshStandardMaterial({
        color: idx === 2 ? '#fff8ec' : '#f3eadb',
        map: shellMap,
        alphaMap: shellMap,
        transparent: true,
        opacity: [0.52, 0.34, 0.18][idx],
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

  // 1. Slim-Cute Torso & Hood
  const bodyGeo = createBodyGeometry(THREE);
  bodyPivot.add(createPlushMeshGroup(bodyGeo, true, true));

  // 2. Sculpted Cream Face Cushion + 3D Facial Expressions
  const faceGroup = new THREE.Group();
  const faceGeo = track(createFaceGeometry(THREE));
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.receiveShadow = false;
  faceGroup.add(faceMesh);
  bodyPivot.add(faceGroup);

  const eyeZ = evalFaceSurfaceZ(MUSE_EYE_X, MUSE_EYE_Y);

  // Normal 3D Glossy Button Eyes + Catchlights
  const normalEyes = new THREE.Group();
  const eyeSphereGeo = track(new THREE.SphereGeometry(0.036, 24, 20));
  const catchGeo = track(new THREE.SphereGeometry(0.0095, 12, 10));

  const eyeScalePivotL = new THREE.Group();
  eyeScalePivotL.position.set(-MUSE_EYE_X, MUSE_EYE_Y, eyeZ + 0.004);
  const eyeL = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  eyeL.scale.set(1, 1.06, 0.72);
  const catchL = new THREE.Mesh(catchGeo, catchlightMat);
  catchL.position.set(-0.011, 0.012, 0.023);
  eyeL.add(catchL);
  eyeScalePivotL.add(eyeL);

  const eyeScalePivotR = new THREE.Group();
  eyeScalePivotR.position.set(MUSE_EYE_X, MUSE_EYE_Y, eyeZ + 0.004);
  const eyeR = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  eyeR.scale.set(1, 1.06, 0.72);
  const catchR = new THREE.Mesh(catchGeo, catchlightMat);
  catchR.position.set(-0.011, 0.012, 0.023);
  eyeR.add(catchR);
  eyeScalePivotR.add(eyeR);

  normalEyes.add(eyeScalePivotL, eyeScalePivotR);
  faceGroup.add(normalEyes);

  // Love Mode: 3D Extruded Glossy Pink Heart Eyes
  const loveEyes = new THREE.Group();
  const heartEyeGeo = track(createHeartGeometry(THREE, 0.095, 0.24));
  const heartEyeL = new THREE.Mesh(heartEyeGeo, lovePinkMat);
  heartEyeL.position.set(-MUSE_EYE_X, MUSE_EYE_Y + 0.003, eyeZ + 0.018);
  heartEyeL.rotation.z = 0.14;
  const heartEyeR = new THREE.Mesh(heartEyeGeo, lovePinkMat);
  heartEyeR.position.set(MUSE_EYE_X, MUSE_EYE_Y + 0.003, eyeZ + 0.018);
  heartEyeR.rotation.z = -0.14;
  loveEyes.add(heartEyeL, heartEyeR);
  loveEyes.visible = false;
  faceGroup.add(loveEyes);

  // Naughty Mode: Winking Left Eye + Sly Right Eye + Brow + 3D Pink Tongue
  const naughtyFace = new THREE.Group();
  const winkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.036, -0.011, 0.012),
    new THREE.Vector3(0.014, 0.008, 0.02),
    new THREE.Vector3(-0.036, 0.022, 0.012),
  );
  const winkGeo = track(new THREE.TubeGeometry(winkCurve, 14, 0.0095, 10, false));
  const winkMesh = new THREE.Mesh(winkGeo, mouthDarkMat);
  winkMesh.position.set(-MUSE_EYE_X + 0.008, MUSE_EYE_Y, eyeZ + 0.007);
  naughtyFace.add(winkMesh);

  const slyEye = new THREE.Mesh(eyeSphereGeo, glossyBlackMat);
  slyEye.scale.set(1.06, 0.94, 0.72);
  slyEye.position.set(MUSE_EYE_X, MUSE_EYE_Y - 0.003, eyeZ + 0.004);
  const slyCatch = new THREE.Mesh(catchGeo, catchlightMat);
  slyCatch.position.set(0.01, 0.01, 0.023);
  slyEye.add(slyCatch);
  naughtyFace.add(slyEye);

  const browCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.033, 0.01, 0),
    new THREE.Vector3(0, 0.024, 0.005),
    new THREE.Vector3(0.033, 0.002, 0),
  );
  const browGeo = track(new THREE.TubeGeometry(browCurve, 12, 0.0078, 8, false));
  const browMesh = new THREE.Mesh(browGeo, mouthDarkMat);
  browMesh.position.set(
    MUSE_EYE_X,
    MUSE_EYE_Y + 0.048,
    evalFaceSurfaceZ(MUSE_EYE_X, MUSE_EYE_Y + 0.048) + 0.009,
  );
  naughtyFace.add(browMesh);

  const tonguePivot = new THREE.Group();
  const mouthCenterZ = evalFaceSurfaceZ(0.016, 0.774);
  tonguePivot.position.set(0.016, 0.774, mouthCenterZ + 0.01);
  const tongueGeo = track(new THREE.SphereGeometry(0.026, 18, 16));
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.scale.set(0.88, 1.32, 0.56);
  tongueMesh.position.set(0, -0.018, 0.012);
  tongueMesh.rotation.x = 0.28;
  tonguePivot.add(tongueMesh);
  naughtyFace.add(tonguePivot);

  naughtyFace.visible = false;
  faceGroup.add(naughtyFace);

  // Mouths: Normal cute curve & Love ":3" double-cat smile
  const mouthPoints = [
    new THREE.Vector3(-0.042, 0.795, evalFaceSurfaceZ(-0.042, 0.795) + 0.01),
    new THREE.Vector3(0, 0.776, evalFaceSurfaceZ(0, 0.776) + 0.01),
    new THREE.Vector3(0.042, 0.795, evalFaceSurfaceZ(0.042, 0.795) + 0.01),
  ];
  const mouthNormalGeo = track(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(mouthPoints),
      20,
      0.0082,
      10,
      false,
    ),
  );
  const mouthNormal = new THREE.Mesh(mouthNormalGeo, mouthDarkMat);
  faceGroup.add(mouthNormal);

  const mouthLove = new THREE.Group();
  const catCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.048, 0.792, evalFaceSurfaceZ(-0.048, 0.792) + 0.01),
    new THREE.Vector3(-0.023, 0.776, evalFaceSurfaceZ(-0.023, 0.776) + 0.01),
    new THREE.Vector3(0, 0.79, evalFaceSurfaceZ(0, 0.79) + 0.01),
  ]);
  const catCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.79, evalFaceSurfaceZ(0, 0.79) + 0.01),
    new THREE.Vector3(0.023, 0.776, evalFaceSurfaceZ(0.023, 0.776) + 0.01),
    new THREE.Vector3(0.048, 0.792, evalFaceSurfaceZ(0.048, 0.792) + 0.01),
  ]);
  mouthLove.add(
    new THREE.Mesh(
      track(new THREE.TubeGeometry(catCurveL, 14, 0.0082, 10, false)),
      mouthDarkMat,
    ),
    new THREE.Mesh(
      track(new THREE.TubeGeometry(catCurveR, 14, 0.0082, 10, false)),
      mouthDarkMat,
    ),
  );
  mouthLove.visible = false;
  faceGroup.add(mouthLove);

  // 3. Articulated Plush Arms Anchored Cleanly in Slim Shoulders
  const armPivotL = new THREE.Group();
  armPivotL.position.set(-0.46, 0.34, 0.02);
  armPivotL.add(createPlushMeshGroup(createArmGeometry(THREE, -1), true, true));
  bodyPivot.add(armPivotL);

  const armPivotR = new THREE.Group();
  armPivotR.position.set(0.46, 0.34, 0.02);
  armPivotR.add(createPlushMeshGroup(createArmGeometry(THREE, 1), true, true));
  bodyPivot.add(armPivotR);

  // 4. Articulated Plush Legs Anchored Cleanly in Slim Hips
  const legGeo = createLegGeometry(THREE);
  const legPivotL = new THREE.Group();
  legPivotL.position.set(-0.215, -0.58, 0.02);
  legPivotL.add(createPlushMeshGroup(legGeo, true, true));
  bodyPivot.add(legPivotL);

  const legPivotR = new THREE.Group();
  legPivotR.position.set(0.215, -0.58, 0.02);
  legPivotR.add(createPlushMeshGroup(legGeo.clone(), true, true));
  bodyPivot.add(legPivotR);

  // 5. Fluffy 3D Pom-Pom Bunny Tail on Lower Back
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.4, -0.44);
  const tailGeo = new THREE.SphereGeometry(0.148, 28, 24);
  const tailPlush = createPlushMeshGroup(tailGeo, true, true);
  tailPlush.position.set(0, 0, -0.075);
  tailPivot.add(tailPlush);
  bodyPivot.add(tailPivot);

  // 6. Ground Contact Shadow Disc
  const shadowGeo = track(new THREE.PlaneGeometry(1.68, 1.68));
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
  shadowDisc.position.set(0, -1.06, 0);
  root.add(shadowDisc);

  // 7. Real 3D Particle Pool
  const particlesGroup = new THREE.Group();
  root.add(particlesGroup);

  const heartPartGeo = track(createHeartGeometry(THREE, 0.13, 0.2));
  const starPartGeo = track(createSparkStarGeometry(THREE, 0.14));
  const sparkPartGeo = track(new THREE.OctahedronGeometry(0.07, 0));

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
      const rad = 0.48 + Math.random() * 0.48;
      item.active = true;
      item.age = 0;
      item.maxAge = 1.15 + Math.random() * 0.55;
      item.mesh.position.set(
        Math.cos(ang) * rad,
        -0.05 + Math.random() * 0.85,
        Math.sin(ang) * rad * 0.85,
      );
      item.vx = Math.cos(ang) * (0.25 + Math.random() * 0.32);
      item.vy = 0.85 + Math.random() * 0.72;
      item.vz = Math.sin(ang) * (0.2 + Math.random() * 0.28);
      item.spinSpeed =
        (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 2.5);
      item.baseScale = 0.7 + Math.random() * 0.5;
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
