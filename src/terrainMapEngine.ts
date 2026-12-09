import * as THREE from 'three';

export type MapId =
  | 'hairpin'
  | 'canyon'
  | 'himalayan'
  | 'glacier'
  | 'desert'
  | 'coastal'
  | 'quarry'
  | 'volcano';

export type SkyPreset = 'alpine' | 'golden' | 'sunset' | 'night' | 'mist' | 'desert' | 'arctic' | 'coastal';

export interface RoadSample {
  u: number;
  pt: THREE.Vector3;
  tan: THREE.Vector3;
}

export interface RoadInfo {
  dist: number;
  signedOffset: number;
  u: number;
  pt: THREE.Vector3;
  tan: THREE.Vector3;
  onBridge: boolean;
}

export interface BoulderHazard {
  x: number;
  z: number;
  r: number;
}

export interface SpeedBreaker {
  u: number;
  x: number;
  z: number;
  r: number;
  hit: boolean;
}

export interface CheckpointGate {
  u: number;
  pos: THREE.Vector3;
  ringMesh: THREE.Mesh;
  reached: boolean;
}

export interface MountainPassWorld {
  id: MapId;
  name: string;
  subtitle: string;
  trackRoot: THREE.Group;
  roadSamples: RoadSample[];
  roadHalfWidth: number;
  startSampleIndex: number;
  finishU: number;
  hazards: BoulderHazard[];
  speedBreakers?: SpeedBreaker[];
  checkpoints: CheckpointGate[];
  materials: THREE.Material[];
  defaultSky: SkyPreset;
  orbitCameraPos: THREE.Vector3;
  orbitTarget: THREE.Vector3;
  overlookCameraPos: THREE.Vector3;
  overlookTarget: THREE.Vector3;
  radarBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  particleTheme?: 'dust' | 'snow' | 'sand';
  getNearestRoadInfo: (x: number, z: number) => RoadInfo;
  sampleTerrainY: (x: number, z: number) => number;
  updateAnimatedWorld: (elapsed: number) => void;
}

export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function hash2(x: number, z: number): number {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function ridgedFBM(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(x * freq, z * freq);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

export function createTerrainDetailTexture(repeat = 26): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const v = 65 + Math.floor(Math.random() * 125);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

export interface RoadTexOptions {
  roadColor: string;
  shoulderColor: string;
  centerLineColor: string;
  edgeLineColor: string;
  dashedCenter?: boolean;
}

export function createRoadCanvasTexture(opts: RoadTexOptions): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = opts.roadColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = opts.shoulderColor;
  ctx.fillRect(0, 0, w * 0.11, h);
  ctx.fillRect(w * 0.89, 0, w * 0.11, h);

  for (let i = 0; i < 4800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 3);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(w * 0.27, 0, w * 0.13, h);
  ctx.fillRect(w * 0.6, 0, w * 0.13, h);

  ctx.fillStyle = opts.edgeLineColor;
  ctx.fillRect(w * 0.12, 0, 5, h);
  ctx.fillRect(w * 0.88 - 5, 0, 5, h);

  ctx.fillStyle = opts.centerLineColor;
  if (opts.dashedCenter !== false) {
    for (let y = 14; y < h; y += 64) {
      ctx.fillRect(w * 0.5 - 3.5, y, 7, 32);
    }
  } else {
    ctx.fillRect(w * 0.5 - 3, 0, 6, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function sampleRoadCurve(
  waypoints: THREE.Vector3[],
  sampleCount = 420,
  tension = 0.45
): RoadSample[] {
  const curve = new THREE.CatmullRomCurve3(waypoints, false, 'catmullrom', tension);
  const samples: RoadSample[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    samples.push({
      u,
      pt: curve.getPointAt(u),
      tan: curve.getTangentAt(u).normalize()
    });
  }
  return samples;
}

export function makeNearestRoadFn(
  roadSamples: RoadSample[],
  bridgeRange?: [number, number]
): (x: number, z: number) => RoadInfo {
  const cellSize = 14;
  const grid = new Map<number, number[]>();
  const keyFor = (cx: number, cz: number) => ((cx + 2048) << 12) | (cz + 2048);

  for (let i = 0; i < roadSamples.length; i++) {
    const p = roadSamples[i].pt;
    const k = keyFor(Math.floor(p.x / cellSize), Math.floor(p.z / cellSize));
    let bucket = grid.get(k);
    if (!bucket) {
      bucket = [];
      grid.set(k, bucket);
    }
    bucket.push(i);
  }

  return (x: number, z: number): RoadInfo => {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    let bestDistSq = Infinity;
    let bestIdx = 0;
    let foundLocal = false;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = grid.get(keyFor(cx + ox, cz + oz));
        if (!bucket) continue;
        foundLocal = true;
        for (let b = 0; b < bucket.length; b++) {
          const idx = bucket[b];
          const s = roadSamples[idx].pt;
          const dx = x - s.x;
          const dz = z - s.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = idx;
          }
        }
      }
    }

    if (!foundLocal) {
      for (let i = 0; i < roadSamples.length; i++) {
        const s = roadSamples[i].pt;
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const samp = roadSamples[bestIdx];
    const dist = Math.sqrt(bestDistSq);
    const rightX = -samp.tan.z;
    const rightZ = samp.tan.x;
    const signedOffset = (x - samp.pt.x) * rightX + (z - samp.pt.z) * rightZ;
    const onBridge = bridgeRange ? samp.u >= bridgeRange[0] && samp.u <= bridgeRange[1] : false;
    return { dist, signedOffset, u: samp.u, pt: samp.pt, tan: samp.tan, onBridge };
  };
}

export function computeRadarBounds(roadSamples: RoadSample[], pad = 8): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of roadSamples) {
    if (s.pt.x < minX) minX = s.pt.x;
    if (s.pt.x > maxX) maxX = s.pt.x;
    if (s.pt.z < minZ) minZ = s.pt.z;
    if (s.pt.z > maxZ) maxZ = s.pt.z;
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad
  };
}

export function buildRoadRibbonMesh(
  roadSamples: RoadSample[],
  roadHalfWidth: number,
  roadTex: THREE.CanvasTexture,
  uvRepeat = 42,
  bridgeRange?: [number, number]
): { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial } {
  const ribbonVerts: number[] = [];
  const ribbonUVs: number[] = [];
  const ribbonIndices: number[] = [];
  const skirtOutW = roadHalfWidth + 1.18;

  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const vCoord = s.u * uvRepeat;
    const isBridge = bridgeRange ? s.u >= bridgeRange[0] && s.u <= bridgeRange[1] : false;
    const skirtDrop = isBridge ? 0.02 : -0.24;

    ribbonVerts.push(s.pt.x - rx * skirtOutW, s.pt.y + skirtDrop, s.pt.z - rz * skirtOutW);
    ribbonVerts.push(s.pt.x - rx * roadHalfWidth, s.pt.y + 0.06, s.pt.z - rz * roadHalfWidth);
    ribbonVerts.push(s.pt.x + rx * roadHalfWidth, s.pt.y + 0.06, s.pt.z + rz * roadHalfWidth);
    ribbonVerts.push(s.pt.x + rx * skirtOutW, s.pt.y + skirtDrop, s.pt.z + rz * skirtOutW);

    ribbonUVs.push(0.0, vCoord, 0.11, vCoord, 0.89, vCoord, 1.0, vCoord);

    if (i < roadSamples.length - 1) {
      const row = i * 4;
      const next = (i + 1) * 4;
      for (let seg = 0; seg < 3; seg++) {
        const a = row + seg;
        const b = row + seg + 1;
        const c = next + seg;
        const d = next + seg + 1;
        ribbonIndices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonVerts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(ribbonUVs, 2));
  geo.setIndex(ribbonIndices);
  geo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return { mesh, material };
}

export function addDioramaSkirtAndCap(
  trackRoot: THREE.Group,
  posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  terrainWidth: number,
  terrainDepth: number,
  segX: number,
  segZ: number,
  baseY: number,
  skirtColor = 0x262a34
): THREE.MeshStandardMaterial {
  const skirtVerts: number[] = [];
  const colsPerRow = segX + 1;

  function addSkirtQuad(idxA: number, idxB: number, flip: boolean) {
    const ax = posAttr.getX(idxA);
    const ay = posAttr.getY(idxA);
    const az = posAttr.getZ(idxA);
    const bx = posAttr.getX(idxB);
    const by = posAttr.getY(idxB);
    const bz = posAttr.getZ(idxB);
    if (!flip) {
      skirtVerts.push(ax, ay, az, bx, by, bz, ax, baseY, az);
      skirtVerts.push(bx, by, bz, bx, baseY, bz, ax, baseY, az);
    } else {
      skirtVerts.push(bx, by, bz, ax, ay, az, ax, baseY, az);
      skirtVerts.push(bx, by, bz, ax, baseY, az, bx, baseY, bz);
    }
  }

  for (let ix = 0; ix < segX; ix++) {
    addSkirtQuad(ix, ix + 1, false);
    const botStart = segZ * colsPerRow;
    addSkirtQuad(botStart + ix, botStart + ix + 1, true);
  }
  for (let iz = 0; iz < segZ; iz++) {
    addSkirtQuad(iz * colsPerRow, (iz + 1) * colsPerRow, true);
    addSkirtQuad(iz * colsPerRow + segX, (iz + 1) * colsPerRow + segX, false);
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
  skirtGeo.computeVertexNormals();
  const matSkirt = new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 0.95, side: THREE.DoubleSide });
  trackRoot.add(new THREE.Mesh(skirtGeo, matSkirt));

  const baseCapGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth);
  baseCapGeo.rotateX(Math.PI / 2);
  const baseCapMesh = new THREE.Mesh(baseCapGeo, matSkirt);
  baseCapMesh.position.y = baseY;
  trackRoot.add(baseCapMesh);

  return matSkirt;
}

export function addCheckpointsAndSummit(
  trackRoot: THREE.Group,
  roadSamples: RoadSample[],
  roadHalfWidth: number,
  checkpointUs = [0.28, 0.56, 0.8],
  finishU = 0.96
): {
  checkpoints: CheckpointGate[];
  summitBeacon: THREE.Mesh;
  summitBaseY: number;
  materials: THREE.Material[];
} {
  const matBeacon = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.85
  });

  const checkpoints: CheckpointGate[] = [];
  checkpointUs.forEach((uTarget) => {
    const idx = Math.floor(uTarget * (roadSamples.length - 1));
    const s = roadSamples[idx];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(roadHalfWidth, 0.085, 10, 28, Math.PI), matBeacon.clone());
    ring.position.set(s.pt.x, s.pt.y + 0.08, s.pt.z);
    ring.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    trackRoot.add(ring);
    checkpoints.push({ u: uTarget, pos: s.pt.clone(), ringMesh: ring, reached: false });
  });

  const endIdx = Math.floor(finishU * (roadSamples.length - 1));
  const endSample = roadSamples[endIdx];
  const padMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.2 });
  const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.24, 24), padMat);
  padMesh.position.set(endSample.pt.x, endSample.pt.y + 0.02, endSample.pt.z);
  padMesh.receiveShadow = true;
  trackRoot.add(padMesh);

  const ringYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.75
  });
  const helipadRing = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.45, 32), ringYellowMat);
  helipadRing.rotation.x = -Math.PI / 2;
  helipadRing.position.set(endSample.pt.x, endSample.pt.y + 0.15, endSample.pt.z);
  trackRoot.add(helipadRing);

  const summitBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ringYellowMat);
  summitBeacon.position.set(endSample.pt.x, endSample.pt.y + 4.3, endSample.pt.z);
  trackRoot.add(summitBeacon);

  return {
    checkpoints,
    summitBeacon,
    summitBaseY: endSample.pt.y + 4.3,
    materials: [padMat, ringYellowMat]
  };
}

export function addContinuousGuardrails(
  trackRoot: THREE.Group,
  roadSamples: RoadSample[],
  roadHalfWidth: number,
  shouldPlaceSide: (s: RoadSample, side: -1 | 1, idx: number) => boolean,
  railColor = 0xa1acb8
): THREE.Material[] {
  const matRail = new THREE.MeshStandardMaterial({
    color: railColor,
    roughness: 0.42,
    metalness: 0.7,
    side: THREE.DoubleSide
  });
  const matPost = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
  const postGeo = new THREE.BoxGeometry(0.085, 0.64, 0.085);

  ([-1, 1] as const).forEach((side) => {
    let segChain: THREE.Vector3[] = [];

    const flushChain = () => {
      if (segChain.length < 3) {
        segChain = [];
        return;
      }
      const railVerts: number[] = [];
      const railIdx: number[] = [];
      for (let k = 0; k < segChain.length; k++) {
        const p = segChain[k];
        railVerts.push(p.x, p.y - 0.11, p.z);
        railVerts.push(p.x, p.y + 0.11, p.z);
        if (k < segChain.length - 1) {
          const a = k * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          railIdx.push(a, c, b, b, c, d);
        }
      }
      const railGeo = new THREE.BufferGeometry();
      railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVerts, 3));
      railGeo.setIndex(railIdx);
      railGeo.computeVertexNormals();
      const railMesh = new THREE.Mesh(railGeo, matRail);
      railMesh.castShadow = true;
      trackRoot.add(railMesh);
      segChain = [];
    };

    for (let i = 4; i < roadSamples.length - 4; i++) {
      const s = roadSamples[i];
      if (shouldPlaceSide(s, side, i)) {
        const rx = -s.tan.z;
        const rz = s.tan.x;
        const gx = s.pt.x + rx * side * (roadHalfWidth - 0.04);
        const gz = s.pt.z + rz * side * (roadHalfWidth - 0.04);
        const gy = s.pt.y + 0.05;
        const pt = new THREE.Vector3(gx, gy + 0.46, gz);

        if (segChain.length > 0) {
          const prev = segChain[segChain.length - 1];
          const dx = pt.x - prev.x;
          const dz = pt.z - prev.z;
          const stepLen = Math.hypot(dx, dz);
          const fwdDot = dx * s.tan.x + dz * s.tan.z;
          if (fwdDot <= 0.05 || stepLen > 1.8) flushChain();
        }
        segChain.push(pt);

        if (i % 4 === 0) {
          const post = new THREE.Mesh(postGeo, matPost);
          post.position.set(gx, gy + 0.28, gz);
          post.castShadow = true;
          trackRoot.add(post);
        }
      } else {
        flushChain();
      }
    }
    flushChain();
  });

  return [matRail, matPost];
}

function createBreakerTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#18181b';
  for (let x = -h; x < w + h; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 16 + h, h);
    ctx.lineTo(x + h, h);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function addSpeedBreakers(
  trackRoot: THREE.Group,
  roadSamples: RoadSample[],
  roadHalfWidth: number,
  uPositions = [0.18, 0.39, 0.64, 0.85]
): { speedBreakers: SpeedBreaker[]; materials: THREE.Material[] } {
  const matBump = new THREE.MeshStandardMaterial({
    map: createBreakerTexture(),
    roughness: 0.6,
    metalness: 0.1
  });
  const matPost = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  const matSign = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
    roughness: 0.4
  });

  const speedBreakers: SpeedBreaker[] = [];

  uPositions.forEach((uTarget) => {
    const idx = Math.floor(uTarget * (roadSamples.length - 1));
    const s = roadSamples[idx];
    const yaw = Math.atan2(s.tan.x, s.tan.z);
    const rx = -s.tan.z;
    const rz = s.tan.x;

    // Rounded raised rumble speed-breaker hump spanning road width
    const hump = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, roadHalfWidth * 1.92, 12, 1, false, 0, Math.PI),
      matBump
    );
    hump.rotation.z = Math.PI / 2;
    hump.rotation.order = 'YXZ';
    hump.rotation.y = yaw;
    hump.scale.set(1.0, 1.0, 0.45);
    hump.position.set(s.pt.x, s.pt.y + 0.06, s.pt.z);
    hump.castShadow = true;
    hump.receiveShadow = true;
    trackRoot.add(hump);

    // Roadside warning diamond sign
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.35, 6), matPost);
    signPost.position.set(
      s.pt.x + rx * (roadHalfWidth + 0.32),
      s.pt.y + 0.67,
      s.pt.z + rz * (roadHalfWidth + 0.32)
    );
    trackRoot.add(signPost);

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.05), matSign);
    signBoard.position.set(
      s.pt.x + rx * (roadHalfWidth + 0.32),
      s.pt.y + 1.35,
      s.pt.z + rz * (roadHalfWidth + 0.32)
    );
    signBoard.rotation.y = yaw;
    signBoard.rotation.z = Math.PI / 4;
    trackRoot.add(signBoard);

    speedBreakers.push({ u: uTarget, x: s.pt.x, z: s.pt.z, r: 1.5, hit: false });
  });

  return { speedBreakers, materials: [matBump, matPost, matSign] };
}
