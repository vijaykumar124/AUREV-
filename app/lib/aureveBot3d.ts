import type * as THREE from 'three';

export type ThreeModule = typeof import('three');
export type Mascot3DMood = 'dance' | 'love' | 'naughty';

export interface Particle3DItem {
  mesh: THREE.Mesh;
  kind: 'heart' | 'star' | 'spark' | 'flame' | 'smoke';
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  spinSpeed: number;
  baseScale: number;
}

export interface AureveBot3DRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  danceEyesGroup: THREE.Group;
  eyePivotL: THREE.Group;
  eyePivotR: THREE.Group;
  loveEyesGroup: THREE.Group;
  loveEyeL: THREE.Mesh;
  loveEyeR: THREE.Mesh;
  naughtyGroup: THREE.Group;
  tonguePivot: THREE.Group;
  painGroup: THREE.Group;
  painSweat: THREE.Mesh;
  dizzyGroup: THREE.Group;
  dizzyStarsPivot: THREE.Group;
  blushDotsGroup: THREE.Group;
  armPivotL: THREE.Group;
  armPivotR: THREE.Group;
  legPivotL: THREE.Group;
  legPivotR: THREE.Group;
  thrusterMatL: THREE.MeshBasicMaterial;
  thrusterMatR: THREE.MeshBasicMaterial;
  backPackPivot: THREE.Group;
  backPackHitMesh: THREE.Mesh;
  packScreen: THREE.Mesh;
  nozzleL: THREE.Mesh;
  nozzleR: THREE.Mesh;
  chargeRingSegments: THREE.Mesh[];
  chargeRingMatActive: THREE.MeshBasicMaterial;
  coreHeart: THREE.Mesh;
  nozzleGlowMat: THREE.MeshStandardMaterial;
  flamePivotL: THREE.Group;
  flamePivotR: THREE.Group;
  nozzleTipL: THREE.Object3D;
  nozzleTipR: THREE.Object3D;
  flameLight: THREE.PointLight;
  antennaPivot: THREE.Group;
  antennaHitMesh: THREE.Mesh;
  antennaOrbMesh: THREE.Mesh;
  antennaOrbMat: THREE.MeshStandardMaterial;
  shadowDisc: THREE.Mesh;
  particlesGroup: THREE.Group;
  exhaustGroup: THREE.Group;
  spawnBurst: (kind: 'heart' | 'star' | 'spark', count: number) => void;
  spawnExhaustAtWorld: (
    kind: 'flame' | 'smoke',
    worldPos: THREE.Vector3,
    worldDir: THREE.Vector3,
    speed: number,
  ) => void;
  setChargeVisuals: (charge: number, hoveringBag: boolean, elapsed: number) => void;
  setFlamePower: (power: number, elapsed: number) => void;
  setAntennaVisual: (hovered: boolean, grabbed: boolean, elapsed: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

const BODY_CENTER_Y = 0.06;
const BODY_HALF_H = 0.72;
const BODY_RADIUS_X = 0.62;
const BODY_Z_SQUASH = 0.86;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Evaluates the front radius Rx(y) of the pearlescent capsule-egg shell
 * so curved visor, chest badge, and facial overlays sit flush on the body.
 */
function evalBodyRadiusAtY(y: number): number {
  const normY = clamp((y - BODY_CENTER_Y) / BODY_HALF_H, -0.995, 0.995);
  const sinT = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(normY), 2.15)));
  const eggBias = 1.0 - normY * 0.045;
  return BODY_RADIUS_X * sinT * eggBias;
}

function evalFrontSurfaceZ(x: number, y: number): number {
  const rx = Math.max(0.12, evalBodyRadiusAtY(y));
  const nx = clamp(x / rx, -0.96, 0.96);
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx));
  return nz * rx * BODY_Z_SQUASH;
}

function createBotBodyGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI;
    const cosT = Math.cos(theta);
    const yNorm = -cosT;
    const y =
      BODY_CENTER_Y + Math.sign(yNorm) * Math.pow(Math.abs(yNorm), 0.9) * BODY_HALF_H;
    const r = i === 0 || i === steps ? 0 : evalBodyRadiusAtY(y);
    points.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(points, 72);
  geo.scale(1, 1, BODY_Z_SQUASH);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedVisorParts(THREE: ThreeModule) {
  const centerY = 0.28;
  const halfW = 0.355;
  const halfH = 0.205;
  const cornerR = 0.125;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW + cornerR, -halfH);
  shape.lineTo(halfW - cornerR, -halfH);
  shape.absarc(halfW - cornerR, -halfH + cornerR, cornerR, -Math.PI / 2, 0, false);
  shape.lineTo(halfW, halfH - cornerR);
  shape.absarc(halfW - cornerR, halfH - cornerR, cornerR, 0, Math.PI / 2, false);
  shape.lineTo(-halfW + cornerR, halfH);
  shape.absarc(-halfW + cornerR, halfH - cornerR, cornerR, Math.PI / 2, Math.PI, false);
  shape.lineTo(-halfW, -halfH + cornerR);
  shape.absarc(-halfW + cornerR, -halfH + cornerR, cornerR, Math.PI, Math.PI * 1.5, false);

  const segX = 36;
  const segY = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const ty = iy / segY;
    const ly = (ty - 0.5) * 2 * halfH;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const lx = (tx - 0.5) * 2 * halfW;

      const ixBox = clamp(lx, -(halfW - cornerR), halfW - cornerR);
      const iyBox = clamp(ly, -(halfH - cornerR), halfH - cornerR);
      const dx = lx - ixBox;
      const dy = ly - iyBox;
      const dist = Math.hypot(dx, dy);
      let px = lx;
      let py = ly;
      if (dist > cornerR) {
        const s = cornerR / dist;
        px = ixBox + dx * s;
        py = iyBox + dy * s;
      }

      const worldY = centerY + py;
      const frontZ = evalFrontSurfaceZ(px, worldY);
      const edgeDist = clamp(
        1 - Math.max(Math.abs(px) / halfW, Math.abs(py) / halfH),
        0,
        1,
      );
      const domeOut = 0.012 + edgeDist * 0.012;

      positions.push(px, worldY, frontZ + domeOut);
      uvs.push(tx, ty);
    }
  }

  const rowLen = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * rowLen + ix;
      const b = a + 1;
      const c = (iy + 1) * rowLen + ix;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const visorGeo = new THREE.BufferGeometry();
  visorGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  visorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  visorGeo.setIndex(indices);
  visorGeo.computeVertexNormals();

  const rimPoints2D = shape.getSpacedPoints(80);
  const rimPts3D = rimPoints2D.slice(0, -1).map((p) => {
    const wy = centerY + p.y;
    const fz = evalFrontSurfaceZ(p.x, wy);
    return new THREE.Vector3(p.x, wy, fz + 0.016);
  });
  const rimCurve = new THREE.CatmullRomCurve3(rimPts3D, true);
  const rimGeo = new THREE.TubeGeometry(rimCurve, 96, 0.021, 14, true);

  const rPos = rimGeo.attributes.position;
  const colors = new Float32Array(rPos.count * 3);
  const cCyan = new THREE.Color('#00f0ff');
  const cMid = new THREE.Color('#8f6bff');
  const cPink = new THREE.Color('#ff3d8f');
  const temp = new THREE.Color();

  for (let i = 0; i < rPos.count; i++) {
    const t = clamp((rPos.getX(i) / halfW + 1) * 0.5, 0, 1);
    if (t < 0.5) temp.lerpColors(cCyan, cMid, t * 2);
    else temp.lerpColors(cMid, cPink, (t - 0.5) * 2);
    colors[i * 3] = temp.r;
    colors[i * 3 + 1] = temp.g;
    colors[i * 3 + 2] = temp.b;
  }
  rimGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  return {visorGeo, rimGeo};
}

function createChestBadgeTexture(THREE: ThreeModule): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#181c28';
  ctx.font = '800 104px "Comfortaa", "Montserrat", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letters = 'AUREVÉ';
  const spacing = 84;
  const startX = canvas.width / 2 - ((letters.length - 1) * spacing) / 2;
  for (let i = 0; i < letters.length; i++) {
    ctx.fillText(letters[i], startX + i * spacing, 138);
  }

  const barW = 330;
  const barH = 38;
  const barX = (canvas.width - barW) / 2;
  const barY = 250;
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  grad.addColorStop(0, '#00e5ff');
  grad.addColorStop(0.5, '#7c6aff');
  grad.addColorStop(1, '#ff3d8b');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, barH / 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createChestBadgeGeometry(THREE: ThreeModule): THREE.BufferGeometry {
  const segX = 28;
  const segY = 12;
  const halfW = 0.31;
  const centerY = -0.17;
  const halfH = 0.115;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const ty = iy / segY;
    const wy = centerY + (ty - 0.5) * 2 * halfH;
    for (let ix = 0; ix <= segX; ix++) {
      const tx = ix / segX;
      const wx = (tx - 0.5) * 2 * halfW;
      const wz = evalFrontSurfaceZ(wx, wy) + 0.008;
      positions.push(wx, wy, wz);
      uvs.push(tx, ty);
    }
  }

  const rowLen = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * rowLen + ix;
      const b = a + 1;
      const c = (iy + 1) * rowLen + ix;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createToyArmGroup(
  THREE: ThreeModule,
  side: -1 | 1,
  whiteMat: THREE.Material,
  jointMat: THREE.Material,
  track: <T extends {dispose: () => void}>(x: T) => T,
): THREE.Group {
  const armGroup = new THREE.Group();

  const collarGeo = track(new THREE.SphereGeometry(0.095, 20, 16));
  const collar = new THREE.Mesh(collarGeo, jointMat);
  collar.scale.set(0.85, 0.95, 0.95);
  armGroup.add(collar);

  const p0 = new THREE.Vector3(side * 0.03, 0, 0);
  const p1 = new THREE.Vector3(side * 0.19, -0.05, 0.03);
  const p2 = new THREE.Vector3(side * 0.24, -0.22, 0.05);
  const p3 = new THREE.Vector3(side * 0.11, -0.36, 0.02);

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const radius = 0.088;
  const tubeGeo = track(new THREE.TubeGeometry(curve, 28, radius, 18, false));
  const tubeMesh = new THREE.Mesh(tubeGeo, whiteMat);
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  armGroup.add(tubeMesh);

  const capGeo = track(new THREE.SphereGeometry(radius, 18, 16));
  const capStart = new THREE.Mesh(capGeo, whiteMat);
  capStart.position.copy(p0);
  capStart.castShadow = true;
  const capEnd = new THREE.Mesh(capGeo, whiteMat);
  capEnd.position.copy(p3);
  capEnd.castShadow = true;
  armGroup.add(capStart, capEnd);

  return armGroup;
}

function createHeartGeometry(
  THREE: ThreeModule,
  scale = 1,
  depth = 0.22,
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
    bevelSize: 0.08,
    bevelThickness: 0.08,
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
  grad.addColorStop(0, 'rgba(6, 8, 22, 0.55)');
  grad.addColorStop(0.55, 'rgba(6, 8, 22, 0.22)');
  grad.addColorStop(1, 'rgba(6, 8, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Builds a single 3-layer volumetric 3D rocket flame plume pointing down (-Y) from nozzle tip.
 */
function createRocketFlamePlume(
  THREE: ThreeModule,
  outerMat: THREE.MeshBasicMaterial,
  midMat: THREE.MeshBasicMaterial,
  coreMat: THREE.MeshBasicMaterial,
  track: <T extends {dispose: () => void}>(x: T) => T,
): THREE.Group {
  const group = new THREE.Group();

  // Outer roaring orange-red flame cone (apex pointing down -Y, base at y=0)
  const outerGeo = track(new THREE.ConeGeometry(0.105, 0.64, 18));
  outerGeo.rotateX(Math.PI);
  outerGeo.translate(0, -0.32, 0);
  const outerCone = new THREE.Mesh(outerGeo, outerMat);

  const midGeo = track(new THREE.ConeGeometry(0.072, 0.44, 16));
  midGeo.rotateX(Math.PI);
  midGeo.translate(0, -0.22, 0);
  const midCone = new THREE.Mesh(midGeo, midMat);

  const coreGeo = track(new THREE.ConeGeometry(0.044, 0.27, 14));
  coreGeo.rotateX(Math.PI);
  coreGeo.translate(0, -0.135, 0);
  const coreCone = new THREE.Mesh(coreGeo, coreMat);

  group.add(outerCone, midCone, coreCone);
  group.visible = false;
  return group;
}

/**
 * Builds the sleek collectible-grade 3D AUREVÉ Toy Bot rig:
 * - Pearlescent ceramic pill body, curved black OLED visor, cyan/heart/naughty eyes
 * - Rear booster rocket backpack with interactive collider, radial 3D charge gauge,
 *   twin volumetric 3D rocket flame plumes, and fiery exhaust particle simulation
 */
export function buildAureveBot3DRig(THREE: ThreeModule): AureveBot3DRig {
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const whiteCeramicMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7f9fd,
      roughness: 0.2,
      metalness: 0.03,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
      sheen: 0.22,
      sheenColor: new THREE.Color('#e6f4ff'),
    }),
  );

  const jointGraphiteMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x202636,
      roughness: 0.34,
      metalness: 0.55,
      clearcoat: 0.35,
    }),
  );

  const visorGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x070a12,
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.95,
    }),
  );

  const rimMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    }),
  );

  const cyanLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x00f7ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.35,
      roughness: 0.15,
    }),
  );

  const nozzleGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x00f7ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.35,
      roughness: 0.15,
    }),
  );

  const pinkHeartMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff4097,
      emissive: 0xff1f7d,
      emissiveIntensity: 1.25,
      roughness: 0.16,
    }),
  );

  const tongueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xff548c,
      emissive: 0xe62068,
      emissiveIntensity: 0.4,
      roughness: 0.18,
      clearcoat: 0.85,
    }),
  );

  const badgeTex = track(createChestBadgeTexture(THREE));
  const badgeMat = track(
    new THREE.MeshStandardMaterial({
      map: badgeTex,
      transparent: true,
      roughness: 0.22,
      metalness: 0.05,
      depthWrite: false,
    }),
  );

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // 1. Pearlescent Ceramic Pill Body
  const bodyGeo = track(createBotBodyGeometry(THREE));
  const bodyMesh = new THREE.Mesh(bodyGeo, whiteCeramicMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyPivot.add(bodyMesh);

  // 2. Curved Black OLED Visor + Cyan-Pink Glowing Rim
  const {visorGeo, rimGeo} = createCurvedVisorParts(THREE);
  track(visorGeo);
  track(rimGeo);

  const visorMesh = new THREE.Mesh(visorGeo, visorGlassMat);
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  bodyPivot.add(visorMesh, rimMesh);

  const eyeX = 0.138;
  const eyeY = 0.285;
  const eyeZ = evalFrontSurfaceZ(eyeX, eyeY) + 0.026;

  // Dance Mode Eyes
  const danceEyesGroup = new THREE.Group();
  const eyeCapGeo = track(new THREE.CapsuleGeometry(0.044, 0.048, 12, 20));

  const eyePivotL = new THREE.Group();
  eyePivotL.position.set(-eyeX, eyeY, eyeZ);
  const eyeMeshL = new THREE.Mesh(eyeCapGeo, cyanLedMat);
  eyeMeshL.scale.set(1, 1, 0.55);
  eyePivotL.add(eyeMeshL);

  const eyePivotR = new THREE.Group();
  eyePivotR.position.set(eyeX, eyeY, eyeZ);
  const eyeMeshR = new THREE.Mesh(eyeCapGeo, cyanLedMat);
  eyeMeshR.scale.set(1, 1, 0.55);
  eyePivotR.add(eyeMeshR);

  danceEyesGroup.add(eyePivotL, eyePivotR);
  bodyPivot.add(danceEyesGroup);

  // Love Mode Eyes
  const loveEyesGroup = new THREE.Group();
  const heartEyeGeo = track(createHeartGeometry(THREE, 0.125, 0.22));
  const loveEyeL = new THREE.Mesh(heartEyeGeo, pinkHeartMat);
  loveEyeL.position.set(-eyeX, eyeY, eyeZ + 0.008);
  loveEyeL.rotation.z = 0.12;
  const loveEyeR = new THREE.Mesh(heartEyeGeo, pinkHeartMat);
  loveEyeR.position.set(eyeX, eyeY, eyeZ + 0.008);
  loveEyeR.rotation.z = -0.12;

  const blushDotsGroup = new THREE.Group();
  const blushBarGeo = track(new THREE.CapsuleGeometry(0.018, 0.036, 8, 12));
  const blushL = new THREE.Mesh(blushBarGeo, pinkHeartMat);
  blushL.rotation.z = Math.PI / 2;
  blushL.position.set(-0.23, 0.195, evalFrontSurfaceZ(-0.23, 0.195) + 0.025);
  const blushR = new THREE.Mesh(blushBarGeo, pinkHeartMat);
  blushR.rotation.z = Math.PI / 2;
  blushR.position.set(0.23, 0.195, evalFrontSurfaceZ(0.23, 0.195) + 0.025);
  blushDotsGroup.add(blushL, blushR);

  loveEyesGroup.add(loveEyeL, loveEyeR, blushDotsGroup);
  loveEyesGroup.visible = false;
  bodyPivot.add(loveEyesGroup);

  // Naughty Mode Face
  const naughtyGroup = new THREE.Group();
  const winkCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.044, -0.028, 0),
    new THREE.Vector3(0.022, 0.0, 0.01),
    new THREE.Vector3(-0.044, 0.028, 0),
  );
  const winkGeo = track(new THREE.TubeGeometry(winkCurve, 12, 0.015, 10, false));
  const winkL = new THREE.Mesh(winkGeo, cyanLedMat);
  winkL.position.set(-eyeX + 0.012, eyeY + 0.005, eyeZ + 0.004);

  const slyEyeR = new THREE.Mesh(eyeCapGeo, cyanLedMat);
  slyEyeR.scale.set(1.08, 0.72, 0.55);
  slyEyeR.position.set(eyeX, eyeY - 0.004, eyeZ + 0.002);

  const smirkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.055, 0.195, evalFrontSurfaceZ(-0.055, 0.195) + 0.026),
    new THREE.Vector3(0, 0.175, evalFrontSurfaceZ(0, 0.175) + 0.028),
    new THREE.Vector3(0.06, 0.205, evalFrontSurfaceZ(0.06, 0.205) + 0.026),
  ]);
  const smirkGeo = track(new THREE.TubeGeometry(smirkCurve, 16, 0.012, 10, false));
  const smirkMesh = new THREE.Mesh(smirkGeo, cyanLedMat);

  const tonguePivot = new THREE.Group();
  tonguePivot.position.set(0.025, 0.172, evalFrontSurfaceZ(0.025, 0.172) + 0.028);
  const tongueGeo = track(new THREE.SphereGeometry(0.036, 18, 16));
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.scale.set(0.86, 1.32, 0.52);
  tongueMesh.position.set(0, -0.024, 0.022);
  tongueMesh.rotation.x = 0.28;
  tonguePivot.add(tongueMesh);

  naughtyGroup.add(winkL, slyEyeR, smirkMesh, tonguePivot);
  naughtyGroup.visible = false;
  bodyPivot.add(naughtyGroup);

  // Pain / Distressed Face (> < squeezed eyes + worried wavy mouth + sweat bead)
  const painLedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffc2d6,
      emissive: 0xff2968,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    }),
  );
  const painGroup = new THREE.Group();

  const painCurveL = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.044, -0.032, 0),
    new THREE.Vector3(0.025, 0.0, 0.01),
    new THREE.Vector3(-0.044, 0.032, 0),
  );
  const painEyeL = new THREE.Mesh(
    track(new THREE.TubeGeometry(painCurveL, 12, 0.016, 10, false)),
    painLedMat,
  );
  painEyeL.position.set(-eyeX + 0.01, eyeY + 0.004, eyeZ + 0.005);

  const painCurveR = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.044, -0.032, 0),
    new THREE.Vector3(-0.025, 0.0, 0.01),
    new THREE.Vector3(0.044, 0.032, 0),
  );
  const painEyeR = new THREE.Mesh(
    track(new THREE.TubeGeometry(painCurveR, 12, 0.016, 10, false)),
    painLedMat,
  );
  painEyeR.position.set(eyeX - 0.01, eyeY + 0.004, eyeZ + 0.005);

  const wavyMouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.082, 0.184, evalFrontSurfaceZ(-0.082, 0.184) + 0.027),
    new THREE.Vector3(-0.042, 0.205, evalFrontSurfaceZ(-0.042, 0.205) + 0.028),
    new THREE.Vector3(0.0, 0.178, evalFrontSurfaceZ(0.0, 0.178) + 0.029),
    new THREE.Vector3(0.042, 0.205, evalFrontSurfaceZ(0.042, 0.205) + 0.028),
    new THREE.Vector3(0.082, 0.184, evalFrontSurfaceZ(0.082, 0.184) + 0.027),
  ]);
  const wavyMouth = new THREE.Mesh(
    track(new THREE.TubeGeometry(wavyMouthCurve, 24, 0.014, 10, false)),
    painLedMat,
  );

  const sweatGeo = track(new THREE.CapsuleGeometry(0.016, 0.026, 8, 12));
  const painSweat = new THREE.Mesh(sweatGeo, cyanLedMat);
  painSweat.position.set(0.24, 0.34, evalFrontSurfaceZ(0.24, 0.34) + 0.026);
  painGroup.add(painEyeL, painEyeR, wavyMouth, painSweat);
  painGroup.visible = false;
  bodyPivot.add(painGroup);

  // Dizzy / Ground-Crash Face (X X eyes + shocked "o" mouth) + Orbiting Crash Stars
  const dizzyGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe952,
      emissive: 0xffb800,
      emissiveIntensity: 1.35,
      roughness: 0.16,
    }),
  );
  const dizzyGroup = new THREE.Group();
  const makeCrossEye = (cx: number) => {
    const g = new THREE.Group();
    const s1 = new THREE.LineCurve3(
      new THREE.Vector3(-0.032, -0.032, 0),
      new THREE.Vector3(0.032, 0.032, 0),
    );
    const s2 = new THREE.LineCurve3(
      new THREE.Vector3(-0.032, 0.032, 0),
      new THREE.Vector3(0.032, -0.032, 0),
    );
    g.add(
      new THREE.Mesh(
        track(new THREE.TubeGeometry(s1, 6, 0.013, 8, false)),
        dizzyGoldMat,
      ),
      new THREE.Mesh(
        track(new THREE.TubeGeometry(s2, 6, 0.013, 8, false)),
        dizzyGoldMat,
      ),
    );
    g.position.set(cx, eyeY + 0.005, eyeZ + 0.006);
    return g;
  };
  const dizzyMouth = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.032, 0.011, 10, 20)),
    dizzyGoldMat,
  );
  dizzyMouth.position.set(0, 0.186, evalFrontSurfaceZ(0, 0.186) + 0.028);
  dizzyGroup.add(makeCrossEye(-eyeX), makeCrossEye(eyeX), dizzyMouth);
  dizzyGroup.visible = false;
  bodyPivot.add(dizzyGroup);

  const dizzyStarsPivot = new THREE.Group();
  dizzyStarsPivot.position.set(0, 0.96, 0);
  const dizzyStarGeo = track(createSparkStarGeometry(THREE, 0.16));
  const dStarL = new THREE.Mesh(dizzyStarGeo, dizzyGoldMat);
  dStarL.position.set(-0.34, 0.04, 0);
  const dStarR = new THREE.Mesh(dizzyStarGeo, dizzyGoldMat);
  dStarR.position.set(0.34, -0.04, 0);
  dizzyStarsPivot.add(dStarL, dStarR);
  dizzyStarsPivot.visible = false;
  bodyPivot.add(dizzyStarsPivot);

  // 3. Curved Front "AUREVÉ" Badge & Neon Power Bar
  const badgeGeo = track(createChestBadgeGeometry(THREE));
  const badgeMesh = new THREE.Mesh(badgeGeo, badgeMat);
  badgeMesh.renderOrder = 2;
  bodyPivot.add(badgeMesh);

  // 4. Curved C-Shape Toy Arms
  const armPivotL = new THREE.Group();
  armPivotL.position.set(-0.62, -0.02, 0.02);
  armPivotL.add(
    createToyArmGroup(THREE, -1, whiteCeramicMat, jointGraphiteMat, track),
  );
  bodyPivot.add(armPivotL);

  const armPivotR = new THREE.Group();
  armPivotR.position.set(0.62, -0.02, 0.02);
  armPivotR.add(
    createToyArmGroup(THREE, 1, whiteCeramicMat, jointGraphiteMat, track),
  );
  bodyPivot.add(armPivotR);

  // 5. Capsule Pill Legs + Hover Thruster Pads
  const hipSocketGeo = track(new THREE.SphereGeometry(0.092, 18, 16));
  const legCapGeo = track(new THREE.CapsuleGeometry(0.104, 0.22, 14, 24));
  const thrusterGeo = track(new THREE.CylinderGeometry(0.082, 0.095, 0.022, 24));

  const thrusterMatL = track(
    new THREE.MeshBasicMaterial({color: 0x00f0ff, transparent: true, opacity: 0.78}),
  );
  const thrusterMatR = track(
    new THREE.MeshBasicMaterial({color: 0x00f0ff, transparent: true, opacity: 0.78}),
  );

  const legPivotL = new THREE.Group();
  legPivotL.position.set(-0.21, -0.58, 0.02);
  const hipL = new THREE.Mesh(hipSocketGeo, jointGraphiteMat);
  const legMeshL = new THREE.Mesh(legCapGeo, whiteCeramicMat);
  legMeshL.position.set(0, -0.17, 0);
  legMeshL.castShadow = true;
  const thrustL = new THREE.Mesh(thrusterGeo, thrusterMatL);
  thrustL.position.set(0, -0.37, 0);
  legPivotL.add(hipL, legMeshL, thrustL);
  bodyPivot.add(legPivotL);

  const legPivotR = new THREE.Group();
  legPivotR.position.set(0.21, -0.58, 0.02);
  const hipR = new THREE.Mesh(hipSocketGeo, jointGraphiteMat);
  const legMeshR = new THREE.Mesh(legCapGeo, whiteCeramicMat);
  legMeshR.position.set(0, -0.17, 0);
  legMeshR.castShadow = true;
  const thrustR = new THREE.Mesh(thrusterGeo, thrusterMatR);
  thrustR.position.set(0, -0.37, 0);
  legPivotR.add(hipR, legMeshR, thrustR);
  bodyPivot.add(legPivotR);

  // 6. Top Head Bobbing Antenna + Glowing Orb + Invisible Grab Collider
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0, 0.76, -0.02);
  const stemGeo = track(new THREE.CylinderGeometry(0.018, 0.028, 0.17, 14));
  const stemMesh = new THREE.Mesh(stemGeo, jointGraphiteMat);
  stemMesh.position.set(0, 0.08, 0);
  const orbGeo = track(new THREE.SphereGeometry(0.056, 20, 16));
  const antennaOrbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x00f5ff,
      emissive: 0x00d9ff,
      emissiveIntensity: 1.2,
      roughness: 0.12,
    }),
  );
  const antennaOrbMesh = new THREE.Mesh(orbGeo, antennaOrbMat);
  antennaOrbMesh.position.set(0, 0.18, 0);

  const antHitGeo = track(new THREE.SphereGeometry(0.26, 14, 12));
  const antHitMat = track(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const antennaHitMesh = new THREE.Mesh(antHitGeo, antHitMat);
  antennaHitMesh.position.set(0, 0.17, 0);

  antennaPivot.add(stemMesh, antennaOrbMesh, antennaHitMesh);
  bodyPivot.add(antennaPivot);

  // 7. Rear Booster Rocket Backpack + Hit Collider + Radial Charge Ring + Fire Plumes
  const backPackPivot = new THREE.Group();
  const backZ = -evalFrontSurfaceZ(0, 0.05);
  backPackPivot.position.set(0, 0.06, backZ + 0.04);

  const packCapGeo = track(new THREE.CapsuleGeometry(0.21, 0.18, 12, 24));
  const packCap = new THREE.Mesh(packCapGeo, whiteCeramicMat);
  packCap.scale.set(1.08, 1, 0.46);
  packCap.position.set(0, 0, -0.08);
  packCap.castShadow = true;

  const packVisorGeo = track(new THREE.CapsuleGeometry(0.11, 0.14, 10, 18));
  const packScreen = new THREE.Mesh(packVisorGeo, visorGlassMat);
  packScreen.scale.set(1.25, 0.9, 0.4);
  packScreen.position.set(0, 0.04, -0.145);

  const coreHeartGeo = track(createHeartGeometry(THREE, 0.12, 0.16));
  const coreHeart = new THREE.Mesh(coreHeartGeo, pinkHeartMat);
  coreHeart.position.set(0, 0.04, -0.175);
  coreHeart.rotation.y = Math.PI;

  // Generous invisible collider box covering backpack & twin nozzles for smooth Raycaster hold
  const hitBoxGeo = track(new THREE.BoxGeometry(0.68, 0.78, 0.42));
  const hitBoxMat = track(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const backPackHitMesh = new THREE.Mesh(hitBoxGeo, hitBoxMat);
  backPackHitMesh.position.set(0, -0.04, -0.14);

  // 12-segment glowing 3D charge gauge ring framing the rocket backpack screen
  const chargeSegCount = 12;
  const chargeRingSegments: THREE.Mesh[] = [];
  const segGeo = track(new THREE.CapsuleGeometry(0.015, 0.035, 6, 10));
  const chargeRingMatDim = track(
    new THREE.MeshBasicMaterial({
      color: 0x394561,
      transparent: true,
      opacity: 0.45,
    }),
  );
  const chargeRingMatActive = track(
    new THREE.MeshBasicMaterial({
      color: 0xffb700,
    }),
  );

  for (let i = 0; i < chargeSegCount; i++) {
    const ang = Math.PI / 2 - (i / chargeSegCount) * Math.PI * 2;
    const rX = 0.21;
    const rY = 0.24;
    const seg = new THREE.Mesh(segGeo, chargeRingMatDim);
    seg.position.set(Math.cos(ang) * rX, 0.03 + Math.sin(ang) * rY, -0.165);
    seg.rotation.z = ang;
    seg.visible = false;
    chargeRingSegments.push(seg);
    backPackPivot.add(seg);
  }

  // Twin side thruster nozzles with glowing lips
  const nozzleGeo = track(new THREE.CylinderGeometry(0.055, 0.072, 0.14, 18));
  const glowRingGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 18));
  const nozzleL = new THREE.Mesh(nozzleGeo, jointGraphiteMat);
  nozzleL.position.set(-0.14, -0.22, -0.08);
  nozzleL.rotation.x = 0.25;
  const nozzleGlowL = new THREE.Mesh(glowRingGeo, nozzleGlowMat);
  nozzleGlowL.position.set(-0.14, -0.29, -0.1);
  nozzleGlowL.rotation.x = 0.25;

  const nozzleR = new THREE.Mesh(nozzleGeo, jointGraphiteMat);
  nozzleR.position.set(0.14, -0.22, -0.08);
  nozzleR.rotation.x = 0.25;
  const nozzleGlowR = new THREE.Mesh(glowRingGeo, nozzleGlowMat);
  nozzleGlowR.position.set(0.14, -0.29, -0.1);
  nozzleGlowR.rotation.x = 0.25;

  // Volumetric 3D Fire Plumes attached at nozzle mouths!
  const flameOuterMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff3b00,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const flameMidMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff9d00,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const flameCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xfff8b5,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const flamePivotL = createRocketFlamePlume(
    THREE,
    flameOuterMat,
    flameMidMat,
    flameCoreMat,
    track,
  );
  flamePivotL.position.set(-0.14, -0.295, -0.105);
  flamePivotL.rotation.x = 0.25;

  const flamePivotR = createRocketFlamePlume(
    THREE,
    flameOuterMat,
    flameMidMat,
    flameCoreMat,
    track,
  );
  flamePivotR.position.set(0.14, -0.295, -0.105);
  flamePivotR.rotation.x = 0.25;

  const nozzleTipL = new THREE.Object3D();
  nozzleTipL.position.set(-0.14, -0.34, -0.12);
  const nozzleTipR = new THREE.Object3D();
  nozzleTipR.position.set(0.14, -0.34, -0.12);

  const flameLight = new THREE.PointLight(0xff7300, 0, 6);
  flameLight.position.set(0, -0.45, -0.22);

  backPackPivot.add(
    packCap,
    packScreen,
    coreHeart,
    backPackHitMesh,
    nozzleL,
    nozzleGlowL,
    nozzleR,
    nozzleGlowR,
    flamePivotL,
    flamePivotR,
    nozzleTipL,
    nozzleTipR,
    flameLight,
  );
  bodyPivot.add(backPackPivot);

  // 8. Ground Contact Shadow Disc
  const shadowTex = track(createContactShadowTexture(THREE));
  const shadowGeo = track(new THREE.PlaneGeometry(1.75, 1.75));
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
  shadowDisc.position.set(0, -1.03, 0);
  root.add(shadowDisc);

  // 9. Real 3D Particle Pool (Hearts, Stars, Sparkles + Roaring Fire & Smoke Exhaust!)
  const particlesGroup = new THREE.Group();
  root.add(particlesGroup);

  const heartPartGeo = track(createHeartGeometry(THREE, 0.14, 0.2));
  const starPartGeo = track(createSparkStarGeometry(THREE, 0.15));
  const sparkPartGeo = track(new THREE.OctahedronGeometry(0.075, 0));
  const emberGeo = track(new THREE.IcosahedronGeometry(0.075, 1));
  const smokeGeo = track(new THREE.DodecahedronGeometry(0.095, 1));

  const particleMaterials = {
    heart: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xff4791,
        emissive: 0xff1f7a,
        emissiveIntensity: 0.45,
        roughness: 0.16,
        clearcoat: 0.9,
      }),
    ),
    star: track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffe600,
        emissive: 0xffae00,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        clearcoat: 0.85,
      }),
    ),
    spark: track(
      new THREE.MeshPhysicalMaterial({
        color: 0x00f0ff,
        emissive: 0x00c2ff,
        emissiveIntensity: 0.5,
        roughness: 0.16,
        clearcoat: 0.9,
      }),
    ),
    flame: track(
      new THREE.MeshBasicMaterial({
        color: 0xff8a00,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    ),
    smoke: track(
      new THREE.MeshBasicMaterial({
        color: 0xffdfad,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    ),
  };

  const particleItems: Particle3DItem[] = [];
  // First 18 slots for interactive hearts/stars/sparks inside root space
  for (let i = 0; i < 18; i++) {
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
      kind,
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

  // Next 44 slots for independent world-space rocket exhaust fire embers & smoke puffs
  const exhaustGroup = new THREE.Group();
  for (let i = 0; i < 44; i++) {
    const kind = i % 4 === 0 ? 'smoke' : 'flame';
    const mesh = new THREE.Mesh(
      kind === 'smoke' ? smokeGeo : emberGeo,
      particleMaterials[kind],
    );
    mesh.visible = false;
    exhaustGroup.add(mesh);
    particleItems.push({
      mesh,
      kind,
      active: false,
      age: 0,
      maxAge: 0.55,
      vx: 0,
      vy: 0,
      vz: 0,
      spinSpeed: 4,
      baseScale: 1,
    });
  }

  let nextMoodSlot = 0;
  const spawnBurst = (kind: 'heart' | 'star' | 'spark', count: number) => {
    const startIdx = kind === 'heart' ? 0 : kind === 'star' ? 1 : 2;
    let spawned = 0;
    for (let step = 0; step < 18 && spawned < count; step++) {
      const idx = (nextMoodSlot + step) % 18;
      if (idx % 3 !== startIdx) continue;
      const item = particleItems[idx];
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 0.45;
      item.active = true;
      item.age = 0;
      item.maxAge = 1.15 + Math.random() * 0.55;
      item.mesh.position.set(
        Math.cos(ang) * rad,
        -0.05 + Math.random() * 0.78,
        Math.sin(ang) * rad * 0.85,
      );
      item.vx = Math.cos(ang) * (0.28 + Math.random() * 0.35);
      item.vy = 0.85 + Math.random() * 0.72;
      item.vz = Math.sin(ang) * (0.2 + Math.random() * 0.28);
      item.spinSpeed =
        (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 2.5);
      item.baseScale = 0.72 + Math.random() * 0.5;
      item.mesh.visible = true;
      spawned++;
    }
    nextMoodSlot = (nextMoodSlot + 5) % 18;
  };

  let nextExhaustSlot = 18;
  const spawnExhaustAtWorld = (
    kind: 'flame' | 'smoke',
    worldPos: THREE.Vector3,
    worldDir: THREE.Vector3,
    speed: number,
  ) => {
    for (let tries = 0; tries < 44; tries++) {
      const idx = 18 + ((nextExhaustSlot - 18 + tries) % 44);
      const item = particleItems[idx];
      if (item.kind !== kind) continue;
      nextExhaustSlot = 18 + ((idx - 18 + 1) % 44);

      const spread = kind === 'smoke' ? 0.52 : 0.36;
      item.active = true;
      item.age = 0;
      item.maxAge = kind === 'smoke' ? 0.65 + Math.random() * 0.3 : 0.3 + Math.random() * 0.22;
      item.mesh.position.copy(worldPos);
      item.vx = worldDir.x * speed + (Math.random() - 0.5) * spread;
      item.vy = worldDir.y * speed + (Math.random() - 0.5) * spread;
      item.vz = worldDir.z * speed + (Math.random() - 0.5) * spread;
      item.spinSpeed = (Math.random() - 0.5) * 10;
      item.baseScale =
        kind === 'smoke'
          ? 0.58 + Math.random() * 0.48
          : 0.78 + Math.random() * 0.68;
      item.mesh.visible = true;
      break;
    }
  };

  const colorGold = new THREE.Color(0xffbf00);
  const colorFlame = new THREE.Color(0xff5900);
  const colorCyan = new THREE.Color(0x00e5ff);
  const tempColor = new THREE.Color();

  const setChargeVisuals = (
    charge: number,
    hoveringBag: boolean,
    elapsed: number,
  ) => {
    const showGauge = charge > 0.01;
    const filledCount = Math.round(charge * chargeSegCount);
    tempColor.lerpColors(colorCyan, colorFlame, charge);

    chargeRingMatActive.color.copy(charge > 0.75 ? colorGold : tempColor);

    for (let i = 0; i < chargeSegCount; i++) {
      const seg = chargeRingSegments[i];
      seg.visible = showGauge;
      if (showGauge) {
        seg.material = i < filledCount ? chargeRingMatActive : chargeRingMatDim;
        const pulse = i < filledCount ? 1 + Math.sin(elapsed * 20 + i) * 0.14 : 0.85;
        seg.scale.setScalar(pulse);
      }
    }

    if (charge > 0.01) {
      nozzleGlowMat.color.lerpColors(colorCyan, colorFlame, charge);
      nozzleGlowMat.emissive.lerpColors(colorCyan, colorFlame, charge);
      nozzleGlowMat.emissiveIntensity = 1.4 + charge * 1.4;
      coreHeart.scale.setScalar(1 + charge * 0.28 + Math.sin(elapsed * 18) * 0.1);
    } else if (hoveringBag) {
      nozzleGlowMat.color.copy(colorGold);
      nozzleGlowMat.emissive.copy(colorGold);
      nozzleGlowMat.emissiveIntensity = 1.85;
      coreHeart.scale.setScalar(1.12 + Math.sin(elapsed * 7) * 0.06);
    } else {
      nozzleGlowMat.color.copy(colorCyan);
      nozzleGlowMat.emissive.copy(colorCyan);
      nozzleGlowMat.emissiveIntensity = 1.35;
      coreHeart.scale.setScalar(1);
    }
  };

  const setFlamePower = (power: number, elapsed: number) => {
    const active = power > 0.02;
    flamePivotL.visible = active;
    flamePivotR.visible = active;
    flameLight.intensity = active ? power * 4.2 + Math.sin(elapsed * 45) * 0.45 : 0;

    if (!active) return;

    const flickerL =
      0.85 + Math.sin(elapsed * 42) * 0.16 + Math.cos(elapsed * 67) * 0.1;
    const flickerR =
      0.85 + Math.cos(elapsed * 46) * 0.16 + Math.sin(elapsed * 61) * 0.1;

    const lenL = clamp(power * 1.25 * flickerL, 0.12, 1.55);
    const lenR = clamp(power * 1.25 * flickerR, 0.12, 1.55);
    const rad = clamp(0.62 + power * 0.48, 0.45, 1.2);

    flamePivotL.scale.set(rad, lenL, rad);
    flamePivotR.scale.set(rad, lenR, rad);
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

      if (item.kind === 'flame') {
        const s = (1 - p * 0.85) * item.baseScale;
        item.mesh.scale.setScalar(Math.max(0.01, s));
      } else if (item.kind === 'smoke') {
        const s = (0.5 + p * 1.35) * item.baseScale;
        item.mesh.scale.setScalar(Math.max(0.01, s));
      } else {
        const s =
          p < 0.22
            ? (p / 0.22) * item.baseScale
            : (1 - (p - 0.22) / 0.78) * item.baseScale;
        item.mesh.scale.setScalar(Math.max(0.01, s));
      }
    }
  };

  const colorPainRed = new THREE.Color(0xff295d);
  const colorHoverPink = new THREE.Color(0xff52b1);

  const setAntennaVisual = (
    hovered: boolean,
    grabbed: boolean,
    elapsed: number,
  ) => {
    if (grabbed) {
      const stretchY = 1.46 + Math.sin(elapsed * 26) * 0.06;
      antennaPivot.scale.set(0.86, stretchY, 0.86);
      antennaOrbMesh.scale.setScalar(1.28);
      antennaOrbMat.color.copy(colorPainRed);
      antennaOrbMat.emissive.copy(colorPainRed);
      antennaOrbMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 28) * 0.45;
    } else if (hovered) {
      antennaPivot.scale.setScalar(1);
      antennaOrbMesh.scale.setScalar(1.26 + Math.sin(elapsed * 10) * 0.08);
      antennaOrbMat.color.copy(colorHoverPink);
      antennaOrbMat.emissive.copy(colorHoverPink);
      antennaOrbMat.emissiveIntensity = 1.75;
    } else {
      antennaPivot.scale.setScalar(1);
      antennaOrbMesh.scale.setScalar(1);
      antennaOrbMat.emissiveIntensity = 1.2;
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
    bodyMesh,
    danceEyesGroup,
    eyePivotL,
    eyePivotR,
    loveEyesGroup,
    loveEyeL,
    loveEyeR,
    naughtyGroup,
    tonguePivot,
    painGroup,
    painSweat,
    dizzyGroup,
    dizzyStarsPivot,
    blushDotsGroup,
    armPivotL,
    armPivotR,
    legPivotL,
    legPivotR,
    thrusterMatL,
    thrusterMatR,
    backPackPivot,
    backPackHitMesh,
    packScreen,
    nozzleL,
    nozzleR,
    chargeRingSegments,
    chargeRingMatActive,
    coreHeart,
    nozzleGlowMat,
    flamePivotL,
    flamePivotR,
    nozzleTipL,
    nozzleTipR,
    flameLight,
    antennaPivot,
    antennaHitMesh,
    antennaOrbMesh,
    antennaOrbMat,
    shadowDisc,
    particlesGroup,
    exhaustGroup,
    spawnBurst,
    spawnExhaustAtWorld,
    setChargeVisuals,
    setFlamePower,
    setAntennaVisual,
    updateParticles,
    dispose,
  };
}
