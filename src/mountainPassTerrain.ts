import * as THREE from 'three';
import {
  addSpeedBreakers,
  type BoulderHazard,
  type CheckpointGate,
  type MountainPassWorld,
  type RoadInfo,
  type RoadSample
} from './terrainMapEngine';

export type {
  BoulderHazard,
  CheckpointGate,
  MountainPassWorld,
  RoadInfo,
  RoadSample
};

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function hash2(x: number, z: number): number {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise(x: number, z: number): number {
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

function ridgedFBM(x: number, z: number): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  for (let o = 0; o < 4; o++) {
    const n = valueNoise(x * freq, z * freq);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

function createTerrainDetailTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 7000; i++) {
    const v = 60 + Math.floor(Math.random() * 135);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  return tex;
}

function createRoadTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, w, h);

  // Gravel shoulder edges (left/right 12%)
  ctx.fillStyle = '#5c5244';
  ctx.fillRect(0, 0, w * 0.12, h);
  ctx.fillRect(w * 0.88, 0, w * 0.12, h);

  // Asphalt and gravel grain
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.095)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 3);
  }

  // Worn tire ruts
  ctx.fillStyle = 'rgba(15,18,22,0.4)';
  ctx.fillRect(w * 0.27, 0, w * 0.13, h);
  ctx.fillRect(w * 0.6, 0, w * 0.13, h);

  // Dashed yellow center line & crisp white edge stripes
  ctx.fillStyle = '#eab308';
  for (let y = 14; y < h; y += 64) {
    ctx.fillRect(w * 0.5 - 4, y, 8, 34);
  }
  ctx.fillStyle = 'rgba(241,245,249,0.7)';
  ctx.fillRect(w * 0.125, 0, 5, h);
  ctx.fillRect(w * 0.875 - 5, 0, 5, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRiverTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#0c4a6e');
  grad.addColorStop(0.5, '#0284c7');
  grad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 14 + Math.random() * 26);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 14);
  return tex;
}

export function buildMountainPassWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const ROAD_HALF_WIDTH = 2.75; // Narrow mountain pass (truck width ~1.8m)

  // Dramatic ~620m winding S-curve canyon climb with gorge bridge & summit plateau
  const roadWaypoints = [
    new THREE.Vector3(-14, 0.0, 240),
    new THREE.Vector3(32, 1.8, 206),
    new THREE.Vector3(-34, 3.6, 170),
    new THREE.Vector3(34, 5.4, 134),
    new THREE.Vector3(-30, 7.2, 98),
    new THREE.Vector3(32, 9.0, 62),
    new THREE.Vector3(8, 10.6, 26),   // Gorge bridge approach
    new THREE.Vector3(-10, 11.4, -22), // Gorge bridge exit
    new THREE.Vector3(-32, 13.4, -60),
    new THREE.Vector3(36, 15.6, -98),
    new THREE.Vector3(-34, 17.8, -136),
    new THREE.Vector3(34, 20.0, -174),
    new THREE.Vector3(-28, 22.2, -210),
    new THREE.Vector3(18, 24.4, -240),
    new THREE.Vector3(-4, 25.8, -264) // Summit plateau
  ];
  const roadCurve = new THREE.CatmullRomCurve3(roadWaypoints, false, 'catmullrom', 0.5);

  const SAMPLE_COUNT = 840;
  const roadSamples: RoadSample[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const u = i / SAMPLE_COUNT;
    roadSamples.push({
      u,
      pt: roadCurve.getPointAt(u),
      tan: roadCurve.getTangentAt(u).normalize()
    });
  }

  const BRIDGE_U_MIN = 0.45;
  const BRIDGE_U_MAX = 0.53;
  const GORGE_Z = 2.0;

  function getNearestRoadInfo(x: number, z: number): RoadInfo {
    let bestDistSq = Infinity;
    let bestIdx = 0;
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
    const samp = roadSamples[bestIdx];
    const dist = Math.sqrt(bestDistSq);
    const rightX = -samp.tan.z;
    const rightZ = samp.tan.x;
    const signedOffset = (x - samp.pt.x) * rightX + (z - samp.pt.z) * rightZ;
    const onBridge = samp.u >= BRIDGE_U_MIN && samp.u <= BRIDGE_U_MAX;
    return { dist, signedOffset, u: samp.u, pt: samp.pt, tan: samp.tan, onBridge };
  }

  const terrainWidth = 340;
  const terrainDepth = 580;
  const segX = 210;
  const segZ = 340;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    // Carved canyon river gorge running east-west under the timber bridge
    const gorgeCenterZ = GORGE_Z + Math.sin(x * 0.045) * 5.0;
    const gorgeDist = Math.abs(z - gorgeCenterZ);
    const gorgeMask = 1.0 - smoothstep01((gorgeDist - 4.0) / 11.0);

    // Recessed roadbed trench strictly below road ribbon (except across the gorge bridge!)
    if (d <= ROAD_HALF_WIDTH + 1.05 && !info.onBridge) {
      const y = roadY - 0.22 - gorgeMask * 4.5;
      return { y, roadY, distOut: 0, gorgeMask };
    }

    const distOut = Math.max(0, d - (ROAD_HALF_WIDTH + 1.05));
    const shoulderRamp = smoothstep01(distOut / 1.5);
    const slopeRamp = smoothstep01(distOut / 9.0);
    const ridgeProfile = Math.min(30.0, Math.pow(Math.max(0, distOut - 0.35), 1.15) * 0.96);
    const outerTaper = 1.0 - 0.72 * smoothstep01((distOut - 28.0) / 36.0);
    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 12.0)) / 12.0);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 12.0)) / 12.0);
    const rimFade = 1.0 - 0.65 * Math.max(rimX, rimZ);

    const crag = ridgedFBM(x * 0.062 + 11.3, z * 0.062 + 4.7) * (5.6 + Math.min(distOut, 28.0) * 0.44);
    const strata = Math.sin(roadY * 1.35 + crag * 0.65) * 0.4 * slopeRamp;

    // Flatten summit plateau slightly around end of pass
    const summitFlatten = info.u > 0.92 && d < 13.0 ? 1.0 - smoothstep01((13.0 - d) / 7.0) : 1.0;

    let mountainLift = (ridgeProfile * 0.72 * shoulderRamp + crag * slopeRamp + strata) * outerTaper * rimFade * summitFlatten;
    // Carve river gorge straight through mountains under the bridge!
    mountainLift *= 1.0 - gorgeMask * 0.92;
    const gorgeCut = gorgeMask * 7.8;

    const y = roadY - 0.16 + shoulderRamp * 0.2 - gorgeCut + mountainLift;
    return { y, roadY, distOut, gorgeMask };
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colRoad = new THREE.Color('#2d3138');
  const colShoulder = new THREE.Color('#6b5e4c');
  const colGrass = new THREE.Color('#3f5a36');
  const colCliff = new THREE.Color('#52525b');
  const colDarkRock = new THREE.Color('#353842');
  const colSnow = new THREE.Color('#e2e8f0');
  const colRiverbed = new THREE.Color('#27323f');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, roadY, distOut, gorgeMask } = sampleTerrainProfile(x, z);

    if (gorgeMask > 0.72 && y < 0.5) {
      tmpCol.copy(colRiverbed);
    } else if (distOut <= 0.001) {
      tmpCol.copy(colRoad).lerp(colShoulder, 0.55);
    } else {
      const heightAboveRoad = y - roadY;
      if (distOut < 1.4) {
        tmpCol.copy(colShoulder).lerp(colCliff, distOut / 1.4);
      } else if (heightAboveRoad > 16.0) {
        tmpCol.copy(colCliff).lerp(colSnow, Math.min(1, (heightAboveRoad - 16.0) / 6.5));
      } else {
        const rockMix = valueNoise(x * 0.14, z * 0.14);
        tmpCol.copy(colDarkRock).lerp(colCliff, rockMix);
        if (heightAboveRoad > 2.0 && heightAboveRoad < 11.5 && rockMix > 0.49) {
          tmpCol.lerp(colGrass, 0.48);
        }
      }
    }

    posAttr.setY(i, y);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainBump = createTerrainDetailTexture();
  const matTerrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: terrainBump,
    bumpScale: 0.2,
    roughness: 0.9,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  trackRoot.add(terrainMesh);

  // Solid Diorama Rock Base Skirt + Underside Slab (clean museum diorama in Orbit view)
  const skirtVerts: number[] = [];
  const colsPerRow = segX + 1;
  const baseY = -12.0;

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
  const matSkirt = new THREE.MeshStandardMaterial({ color: 0x262a34, roughness: 0.95, side: THREE.DoubleSide });
  trackRoot.add(new THREE.Mesh(skirtGeo, matSkirt));

  const baseCapGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth);
  baseCapGeo.rotateX(Math.PI / 2);
  const baseCapMesh = new THREE.Mesh(baseCapGeo, matSkirt);
  baseCapMesh.position.y = baseY;
  trackRoot.add(baseCapMesh);

  // --- Shimmering Canyon River under the Bridge ---
  const riverTex = createRiverTexture();
  const matRiver = new THREE.MeshStandardMaterial({
    map: riverTex,
    color: 0x38bdf8,
    roughness: 0.16,
    metalness: 0.35,
    transparent: true,
    opacity: 0.92
  });
  const riverGeo = new THREE.PlaneGeometry(terrainWidth - 8, 28, 32, 2);
  riverGeo.rotateX(-Math.PI / 2);
  const riverPos = riverGeo.attributes.position;
  for (let i = 0; i < riverPos.count; i++) {
    const rx = riverPos.getX(i);
    riverPos.setZ(i, riverPos.getZ(i) + Math.sin(rx * 0.045) * 5.0);
  }
  riverGeo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(riverGeo, matRiver);
  riverMesh.position.set(0, -1.6, GORGE_Z);
  riverMesh.receiveShadow = true;
  trackRoot.add(riverMesh);

  // --- Carved Road Ribbon + Integrated Shoulder Skirts ---
  const ribbonVerts: number[] = [];
  const ribbonUVs: number[] = [];
  const ribbonIndices: number[] = [];
  const roadEdgeW = ROAD_HALF_WIDTH;
  const skirtOutW = ROAD_HALF_WIDTH + 1.28;

  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const vCoord = s.u * 116;
    const isBridge = s.u >= BRIDGE_U_MIN && s.u <= BRIDGE_U_MAX;
    const skirtDrop = isBridge ? 0.02 : -0.26;

    ribbonVerts.push(s.pt.x - rx * skirtOutW, s.pt.y + skirtDrop, s.pt.z - rz * skirtOutW);
    ribbonVerts.push(s.pt.x - rx * roadEdgeW, s.pt.y + 0.065, s.pt.z - rz * roadEdgeW);
    ribbonVerts.push(s.pt.x + rx * roadEdgeW, s.pt.y + 0.065, s.pt.z + rz * roadEdgeW);
    ribbonVerts.push(s.pt.x + rx * skirtOutW, s.pt.y + skirtDrop, s.pt.z + rz * skirtOutW);

    ribbonUVs.push(0.0, vCoord, 0.12, vCoord, 0.88, vCoord, 1.0, vCoord);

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

  const roadRibbonGeo = new THREE.BufferGeometry();
  roadRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonVerts, 3));
  roadRibbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ribbonUVs, 2));
  roadRibbonGeo.setIndex(ribbonIndices);
  roadRibbonGeo.computeVertexNormals();

  const matRoad = new THREE.MeshStandardMaterial({
    map: createRoadTexture(),
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
  const roadMesh = new THREE.Mesh(roadRibbonGeo, matRoad);
  roadMesh.receiveShadow = true;
  trackRoot.add(roadMesh);

  // --- Materials for Props ---
  const matBoulder = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
  const matPost = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
  const matReflector = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.7
  });
  const matBridgeWood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.86 });
  const matBridgeSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.52, metalness: 0.68 });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.9 });
  const matPine = new THREE.MeshStandardMaterial({ color: 0x1e4620, roughness: 0.85 });
  const matArchRock = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 });
  const matBeacon = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.85
  });

  // --- Timber & Steel Gorge Suspension Bridge ---
  const bridgeStartIdx = Math.floor(BRIDGE_U_MIN * SAMPLE_COUNT);
  const bridgeEndIdx = Math.floor(BRIDGE_U_MAX * SAMPLE_COUNT);
  for (let i = bridgeStartIdx; i <= bridgeEndIdx; i += 3) {
    const s = roadSamples[i];
    const yaw = Math.atan2(s.tan.x, s.tan.z);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2.24, 0.28, 1.55), matBridgeWood);
    deck.position.set(s.pt.x, s.pt.y - 0.14, s.pt.z);
    deck.rotation.y = yaw;
    deck.castShadow = true;
    deck.receiveShadow = true;
    trackRoot.add(deck);

    // Side safety rails
    const rx = -s.tan.z;
    const rz = s.tan.x;
    [-1, 1].forEach((side) => {
      const railPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), matBridgeSteel);
      railPost.position.set(s.pt.x + rx * side * (ROAD_HALF_WIDTH + 0.12), s.pt.y + 0.42, s.pt.z + rz * side * (ROAD_HALF_WIDTH + 0.12));
      railPost.rotation.y = yaw;
      railPost.castShadow = true;
      trackRoot.add(railPost);

      const railBeam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.65), matBridgeWood);
      railBeam.position.set(s.pt.x + rx * side * (ROAD_HALF_WIDTH + 0.12), s.pt.y + 0.78, s.pt.z + rz * side * (ROAD_HALF_WIDTH + 0.12));
      railBeam.rotation.y = yaw;
      railBeam.castShadow = true;
      trackRoot.add(railBeam);
    });

    // Bridge concrete/steel support piers reaching down into the river gorge
    if ((i - bridgeStartIdx) % 12 === 0) {
      [-1, 1].forEach((side) => {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 9.5, 10), matBridgeSteel);
        pier.position.set(
          s.pt.x + rx * side * (ROAD_HALF_WIDTH - 0.15),
          s.pt.y - 4.85,
          s.pt.z + rz * side * (ROAD_HALF_WIDTH - 0.15)
        );
        pier.castShadow = true;
        trackRoot.add(pier);
      });
    }
  }

  // --- Stone Rock Overhang Arch around u = 0.72 ---
  const archSample = roadSamples[Math.floor(0.72 * SAMPLE_COUNT)];
  const archGroup = new THREE.Group();
  archGroup.position.copy(archSample.pt);
  archGroup.rotation.y = Math.atan2(archSample.tan.x, archSample.tan.z);
  const leftPillar = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 1), matArchRock);
  leftPillar.scale.set(0.85, 2.5, 1.4);
  leftPillar.position.set(-ROAD_HALF_WIDTH - 1.4, 2.2, 0);
  leftPillar.castShadow = true;
  archGroup.add(leftPillar);

  const rightPillar = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 1), matArchRock);
  rightPillar.scale.set(0.85, 2.5, 1.4);
  rightPillar.position.set(ROAD_HALF_WIDTH + 1.4, 2.2, 0);
  rightPillar.castShadow = true;
  archGroup.add(rightPillar);

  const archSpan = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 1), matArchRock);
  archSpan.scale.set(2.1, 0.72, 1.35);
  archSpan.position.set(0, 5.2, 0);
  archSpan.castShadow = true;
  archGroup.add(archSpan);
  trackRoot.add(archGroup);

  // --- Roadside Bollards, Guardrails, Boulders & Alpine Pines ---
  const hazards: BoulderHazard[] = [];

  for (let i = 10; i < roadSamples.length - 12; i += 10) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const onBridge = s.u >= BRIDGE_U_MIN && s.u <= BRIDGE_U_MAX;

    if (!onBridge) {
      [-1, 1].forEach((side) => {
        if ((i + (side > 0 ? 0 : 5)) % 2 === 0) {
          const offset = side * (ROAD_HALF_WIDTH - 0.02);
          const bx = s.pt.x + rx * offset;
          const bz = s.pt.z + rz * offset;
          const baseH = s.pt.y + 0.04;

          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.72, 8), matPost);
          post.position.set(bx, baseH + 0.34, bz);
          post.castShadow = true;
          trackRoot.add(post);

          const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.14, 8), matReflector);
          strip.position.set(bx, baseH + 0.54, bz);
          trackRoot.add(strip);
        }
      });
    }

    // Fallen boulders to steer around (kept clear of bridge & start/summit)
    if (!onBridge && i > 40 && i < roadSamples.length - 45 && i % 50 === 0) {
      const bSide = (i / 28) % 2 === 0 ? 1 : -1;
      const bOff = bSide * (ROAD_HALF_WIDTH - 0.42);
      const bx = s.pt.x + rx * bOff;
      const bz = s.pt.z + rz * bOff;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), matBoulder);
      rock.scale.set(1.1, 0.78, 1.0);
      rock.position.set(bx, s.pt.y + 0.18, bz);
      rock.rotation.set(i, i * 0.5, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      trackRoot.add(rock);
      hazards.push({ x: bx, z: bz, r: 0.42 });
    }

    // Alpine pine trees rooted on terrain outside the gorge river
    [-1, 1].forEach((side) => {
      const treeDist = ROAD_HALF_WIDTH + 5.2 + ((i * 7 + (side > 0 ? 3 : 1)) % 12);
      const tx = s.pt.x + rx * side * treeDist;
      const tz = s.pt.z + rz * side * treeDist;
      if (Math.abs(tx) < terrainWidth * 0.44 && Math.abs(tz) < terrainDepth * 0.44) {
        const prof = sampleTerrainProfile(tx, tz);
        if (prof.gorgeMask > 0.45) return; // Keep river bed clear

        const tree = new THREE.Group();
        tree.position.set(tx, prof.y - 0.3, tz);
        const tScale = 0.88 + (i % 5) * 0.15;
        tree.scale.setScalar(tScale);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.2, 7), matTrunk);
        trunk.position.y = 0.75;
        tree.add(trunk);

        [0, 1, 2].forEach((tier) => {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2 - tier * 0.25, 1.95, 8), matPine);
          cone.position.y = 2.0 + tier * 1.15;
          cone.castShadow = true;
          tree.add(cone);
        });
        trackRoot.add(tree);
      }
    });
  }

  // --- Checkpoints & Summit Helipad Finish Zone ---
  const checkpoints: CheckpointGate[] = [];
  [0.28, 0.55, 0.78].forEach((uTarget) => {
    const s = roadSamples[Math.floor(uTarget * SAMPLE_COUNT)];
    const ringMat = matBeacon.clone();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.09, 10, 28, Math.PI), ringMat);
    ring.position.set(s.pt.x, s.pt.y + 0.08, s.pt.z);
    ring.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    trackRoot.add(ring);
    checkpoints.push({ u: uTarget, pos: s.pt.clone(), ringMesh: ring, reached: false });
  });

  // Summit Helipad Plateau at u = 0.96
  const endSample = roadSamples[Math.floor(0.965 * SAMPLE_COUNT)];
  const padMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.2 });
  const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.24, 24), padMat);
  padMesh.position.set(endSample.pt.x, endSample.pt.y + 0.02, endSample.pt.z);
  padMesh.receiveShadow = true;
  trackRoot.add(padMesh);

  const ringYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.75
  });
  const helipadRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 32), ringYellowMat);
  helipadRing.rotation.x = -Math.PI / 2;
  helipadRing.position.set(endSample.pt.x, endSample.pt.y + 0.15, endSample.pt.z);
  trackRoot.add(helipadRing);

  const beaconPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.4, 8), matBridgeSteel);
  beaconPole.position.set(endSample.pt.x + 4.4, endSample.pt.y + 2.2, endSample.pt.z);
  beaconPole.castShadow = true;
  trackRoot.add(beaconPole);

  const summitBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ringYellowMat);
  summitBeacon.position.set(endSample.pt.x + 4.4, endSample.pt.y + 4.7, endSample.pt.z);
  trackRoot.add(summitBeacon);

  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    ROAD_HALF_WIDTH,
    [0.14, 0.28, 0.41, 0.58, 0.74, 0.88]
  );

  const materials: THREE.Material[] = [
    matTerrain,
    matSkirt,
    matRiver,
    matRoad,
    matBoulder,
    matPost,
    matReflector,
    matBridgeWood,
    matBridgeSteel,
    matTrunk,
    matPine,
    matArchRock,
    padMat,
    ringYellowMat,
    ...bumpMats
  ];

  return {
    id: 'canyon',
    name: 'Canyon Gorge Pass',
    subtitle: 'Long Timber Bridge & Rock Arch Climb',
    trackRoot,
    roadSamples,
    roadHalfWidth: ROAD_HALF_WIDTH,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials,
    defaultSky: 'alpine',
    orbitCameraPos: new THREE.Vector3(165, 225, 175),
    orbitTarget: new THREE.Vector3(0, 12, -10),
    overlookCameraPos: new THREE.Vector3(-74, 72, 138),
    overlookTarget: new THREE.Vector3(0, 12, 0),
    radarBounds: { minX: -50, maxX: 50, minZ: -275, maxZ: 250 },
    getNearestRoadInfo,
    sampleTerrainY: (x: number, z: number) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed: number) => {
      riverTex.offset.y = -elapsed * 0.28;
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = endSample.pt.y + 4.7 + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}
