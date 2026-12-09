import * as THREE from 'three';
import {
  addSpeedBreakers,
  type BoulderHazard,
  type CheckpointGate,
  type MountainPassWorld,
  type RoadInfo,
  type RoadSample
} from './terrainMapEngine';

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
  let amp = 0.55;
  let freq = 1.0;
  for (let o = 0; o < 4; o++) {
    const n = valueNoise(x * freq, z * freq);
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += ridge * ridge * amp;
    freq *= 2.05;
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
  for (let i = 0; i < 6500; i++) {
    const v = 65 + Math.floor(Math.random() * 125);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  return tex;
}

function createSwitchbackRoadTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b4048';
  ctx.fillRect(0, 0, w, h);

  // Gravel shoulder borders
  ctx.fillStyle = '#6b5e4c';
  ctx.fillRect(0, 0, w * 0.1, h);
  ctx.fillRect(w * 0.9, 0, w * 0.1, h);

  for (let i = 0; i < 4800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 3);
  }

  // European alpine white edge lines & dashed white centerline
  ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
  ctx.fillRect(w * 0.115, 0, 5, h);
  ctx.fillRect(w * 0.885 - 5, 0, 5, h);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.75)';
  for (let y = 14; y < h; y += 64) {
    ctx.fillRect(w * 0.5 - 3, y, 6, 30);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildSwitchbackHairpinWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const ROAD_HALF_WIDTH = 2.65; // Crisp narrow 5.3m alpine hairpin lane

  // Stacked 180-degree hairpin switchbacks climbing 21.2m from misty valley to scenic summit
  const roadWaypoints = [
    new THREE.Vector3(-48, 0.0, -45),
    new THREE.Vector3(-18, 1.2, -42),
    new THREE.Vector3(12, 2.4, -39),
    new THREE.Vector3(28, 3.3, -36),
    // Hairpin 1 (Right 180 loop)
    new THREE.Vector3(39, 4.2, -30),
    new THREE.Vector3(43, 4.9, -23),
    new THREE.Vector3(38, 5.6, -16),
    new THREE.Vector3(26, 6.3, -12),
    // Tier 2
    new THREE.Vector3(-2, 7.6, -11),
    new THREE.Vector3(-25, 8.8, -10),
    // Hairpin 2 (Left 180 loop)
    new THREE.Vector3(-38, 9.7, -5),
    new THREE.Vector3(-43, 10.4, 2),
    new THREE.Vector3(-38, 11.1, 9),
    new THREE.Vector3(-25, 11.8, 13),
    // Tier 3
    new THREE.Vector3(3, 13.2, 14),
    new THREE.Vector3(27, 14.4, 15),
    // Hairpin 3 (Right 180 loop)
    new THREE.Vector3(40, 15.3, 20),
    new THREE.Vector3(44, 16.0, 27),
    new THREE.Vector3(38, 16.7, 34),
    new THREE.Vector3(25, 17.4, 38),
    // Tier 4 Summit approach
    new THREE.Vector3(-4, 18.8, 39),
    new THREE.Vector3(-30, 20.0, 44),
    new THREE.Vector3(-50, 21.2, 52)
  ].map((v) => new THREE.Vector3(v.x * 2.45, v.y * 1.85, v.z * 2.45));

  const roadCurve = new THREE.CatmullRomCurve3(roadWaypoints, false, 'catmullrom', 0.42);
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
    return { dist, signedOffset, u: samp.u, pt: samp.pt, tan: samp.tan, onBridge: false };
  }

  const terrainWidth = 400;
  const terrainDepth = 430;
  const segX = 240;
  const segZ = 260;

  function naturalHillsideY(x: number, z: number): number {
    const slopeRise = THREE.MathUtils.clamp((z + 108) * 0.22, -6.5, 44.0);
    const valleyDip = Math.exp(-Math.pow((z + 124) / 32.0, 2)) * -14.0;
    const farAlpsRamp = smoothstep01((-z - 128) / 56.0);
    const farPeaks = farAlpsRamp * (44.0 + ridgedFBM(x * 0.02 + 3.1, z * 0.02 + 8.4) * 52.0);

    const flank = smoothstep01((Math.abs(x) - 86.0) / 48.0) * smoothstep01((z + 96) / 72.0);
    const sideWalls = flank * (18.0 + ridgedFBM(x * 0.028 + 7.2, z * 0.028 + 1.9) * 24.0);

    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 12.0)) / 12.0);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 12.0)) / 12.0);
    const rimFade = 1.0 - 0.52 * Math.max(rimX, rimZ);

    const microCrag = ridgedFBM(x * 0.045 + 2.4, z * 0.045 + 6.1) * 3.2;
    return (slopeRise + valleyDip + farPeaks + sideWalls + microCrag) * rimFade;
  }

  function sampleSwitchbackTerrain(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    if (d <= ROAD_HALF_WIDTH + 0.92) {
      return { y: roadY - 0.2, roadY, distOut: 0 };
    }

    const distOut = d - (ROAD_HALF_WIDTH + 0.92);
    const roadInfluence = 1.0 - smoothstep01(distOut / 6.2);
    const natY = naturalHillsideY(x, z);
    const edgeY = roadY - 0.04;
    const y = THREE.MathUtils.lerp(natY, edgeY, roadInfluence);
    return { y, roadY, distOut };
  }

  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const colGravel = new THREE.Color('#6f6350');
  const colLushGrass = new THREE.Color('#5a7538');
  const colAutumnGold = new THREE.Color('#9e8834');
  const colForestMoss = new THREE.Color('#2f4a2a');
  const colCliffRock = new THREE.Color('#555963');
  const colDistantAlp = new THREE.Color('#475569');
  const colSnowPeak = new THREE.Color('#eef2f6');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, distOut } = sampleSwitchbackTerrain(x, z);

    const patchNoise = valueNoise(x * 0.12 + 4.1, z * 0.12 + 2.8);
    const goldMix = valueNoise(x * 0.07 + 9.4, z * 0.07 + 1.2);

    if (distOut <= 0.001) {
      tmpCol.copy(colGravel);
    } else if (distOut < 1.1) {
      tmpCol.copy(colGravel).lerp(colLushGrass, distOut / 1.1);
    } else if (z < -56 && y > 22.0) {
      tmpCol.copy(colDistantAlp).lerp(colSnowPeak, smoothstep01((y - 26.0) / 14.0));
    } else if (y > 26.5) {
      tmpCol.copy(colCliffRock).lerp(colSnowPeak, smoothstep01((y - 28.0) / 10.0));
    } else {
      tmpCol.copy(colForestMoss).lerp(colLushGrass, patchNoise);
      if (goldMix > 0.56) tmpCol.lerp(colAutumnGold, 0.55);
      if (distOut > 1.0 && distOut < 3.4 && patchNoise < 0.36) {
        tmpCol.lerp(colCliffRock, 0.65);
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
    bumpScale: 0.16,
    roughness: 0.9,
    metalness: 0.03,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  trackRoot.add(terrainMesh);

  // Solid Diorama Rock Perimeter Skirt + Bottom Slab
  const skirtVerts: number[] = [];
  const colsPerRow = segX + 1;
  const baseY = -14.0;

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
  const matSkirt = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.96, side: THREE.DoubleSide });
  trackRoot.add(new THREE.Mesh(skirtGeo, matSkirt));

  const baseCapGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth);
  baseCapGeo.rotateX(Math.PI / 2);
  const baseCapMesh = new THREE.Mesh(baseCapGeo, matSkirt);
  baseCapMesh.position.y = baseY;
  trackRoot.add(baseCapMesh);

  // Golden-hour sun disc in valley horizon
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6, fog: false });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(7.5, 24, 18), sunDiscMat);
  sunDisc.position.set(22, 68, -165);
  trackRoot.add(sunDisc);

  // --- Road Ribbon (with upward +Y winding!) ---
  const ribbonVerts: number[] = [];
  const ribbonUVs: number[] = [];
  const ribbonIndices: number[] = [];
  const roadEdgeW = ROAD_HALF_WIDTH;
  const skirtOutW = ROAD_HALF_WIDTH + 1.15;

  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const vCoord = s.u * 116;

    ribbonVerts.push(s.pt.x - rx * skirtOutW, s.pt.y - 0.24, s.pt.z - rz * skirtOutW);
    ribbonVerts.push(s.pt.x - rx * roadEdgeW, s.pt.y + 0.06, s.pt.z - rz * roadEdgeW);
    ribbonVerts.push(s.pt.x + rx * roadEdgeW, s.pt.y + 0.06, s.pt.z + rz * roadEdgeW);
    ribbonVerts.push(s.pt.x + rx * skirtOutW, s.pt.y - 0.24, s.pt.z + rz * skirtOutW);

    ribbonUVs.push(0.0, vCoord, 0.1, vCoord, 0.9, vCoord, 1.0, vCoord);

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
    map: createSwitchbackRoadTexture(),
    roughness: 0.84,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const roadMesh = new THREE.Mesh(roadRibbonGeo, matRoad);
  roadMesh.receiveShadow = true;
  trackRoot.add(roadMesh);

  // --- Continuous Cliff-Edge Steel Guardrails ---
  const matRail = new THREE.MeshStandardMaterial({
    color: 0xa1acb8,
    roughness: 0.4,
    metalness: 0.72,
    side: THREE.DoubleSide
  });
  const matPost = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
  const postGeo = new THREE.BoxGeometry(0.085, 0.62, 0.085);

  [-1, 1].forEach((side) => {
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
      const rx = -s.tan.z;
      const rz = s.tan.x;
      const probeX = s.pt.x + rx * side * 4.5;
      const probeZ = s.pt.z + rz * side * 4.5;
      const oppX = s.pt.x - rx * side * 4.5;
      const oppZ = s.pt.z - rz * side * 4.5;

      const sideH = naturalHillsideY(probeX, probeZ);
      const oppH = naturalHillsideY(oppX, oppZ);
      const isCliffEdge = sideH < oppH - 0.45 || (sideH <= s.pt.y + 0.1 && oppH > s.pt.y - 0.15);

      if (isCliffEdge) {
        const gx = s.pt.x + rx * side * (ROAD_HALF_WIDTH - 0.04);
        const gz = s.pt.z + rz * side * (ROAD_HALF_WIDTH - 0.04);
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

  // --- Sunlit Alpine Pines & Golden Autumn Larch Trees ---
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x452d1a, roughness: 0.92 });
  const matPineDark = new THREE.MeshStandardMaterial({ color: 0x244a24, roughness: 0.86 });
  const matPineGold = new THREE.MeshStandardMaterial({ color: 0x9c8224, roughness: 0.84 });

  function addAlpineTree(tx: number, tz: number, scale: number, isGolden: boolean) {
    if (Math.abs(tx) > terrainWidth * 0.44 || Math.abs(tz) > terrainDepth * 0.44) return;
    const info = getNearestRoadInfo(tx, tz);
    if (info.dist < ROAD_HALF_WIDTH + 4.4) return;

    const hC = sampleSwitchbackTerrain(tx, tz).y;
    const h1 = sampleSwitchbackTerrain(tx + 1.0, tz).y;
    const h2 = sampleSwitchbackTerrain(tx - 1.0, tz).y;
    const h3 = sampleSwitchbackTerrain(tx, tz + 1.0).y;
    const h4 = sampleSwitchbackTerrain(tx, tz - 1.0).y;
    const minH = Math.min(hC, h1, h2, h3, h4);
    const maxH = Math.max(hC, h1, h2, h3, h4);
    if (maxH - minH > 2.3) return;

    const tree = new THREE.Group();
    tree.position.set(tx, minH - 0.55, tz);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.28, 4.8, 7), matTrunk);
    trunk.position.y = 0.5;
    trunk.castShadow = true;
    tree.add(trunk);

    const foliageMat = isGolden ? matPineGold : matPineDark;
    [0, 1, 2, 3].forEach((tier) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.12 - tier * 0.19, 1.85, 8), foliageMat);
      cone.position.y = 1.45 + tier * 1.12;
      cone.castShadow = true;
      cone.receiveShadow = true;
      tree.add(cone);
    });
    trackRoot.add(tree);
  }

  [
    { x: 24, z: -24 },
    { x: 18, z: -25 },
    { x: -25, z: 2 },
    { x: -18, z: 2 },
    { x: 26, z: 26 },
    { x: 19, z: 27 }
  ].forEach((p, idx) => {
    addAlpineTree(p.x, p.z, 1.45 + (idx % 2) * 0.28, true);
  });

  for (let gx = -175; gx <= 175; gx += 12.0) {
    for (let gz = -155; gz <= 175; gz += 12.0) {
      const h1 = hash2(gx * 0.37, gz * 0.61);
      if (h1 < 0.45) continue;
      const jx = gx + (hash2(gx + 5, gz) - 0.5) * 7.5;
      const jz = gz + (hash2(gx, gz + 9) - 0.5) * 7.5;
      const scale = 1.05 + hash2(gx + 2, gz + 3) * 0.95;
      const isGold = hash2(gx * 0.9, gz * 0.4) > 0.62;
      addAlpineTree(jx, jz, scale, isGold);
    }
  }

  // --- Hairpin Checkpoints (Top of each 180° Hairpin!), Occasional Boulders & Summit Pad ---
  const hazards: BoulderHazard[] = [];
  const matBoulder = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
  [120, 240, 380, 510, 640, 745].forEach((idx) => {
    const s = roadSamples[idx];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const side = idx % 2 === 0 ? 1 : -1;
    const bx = s.pt.x + rx * side * (ROAD_HALF_WIDTH - 0.45);
    const bz = s.pt.z + rz * side * (ROAD_HALF_WIDTH - 0.45);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), matBoulder);
    rock.scale.set(1.1, 0.78, 1.0);
    rock.position.set(bx, s.pt.y + 0.18, bz);
    rock.rotation.set(idx, idx * 0.4, 0);
    rock.castShadow = true;
    trackRoot.add(rock);
    hazards.push({ x: bx, z: bz, r: 0.4 });
  });

  const checkpoints: CheckpointGate[] = [];
  const matBeacon = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.85
  });
  [0.25, 0.52, 0.78].forEach((uTarget) => {
    const s = roadSamples[Math.floor(uTarget * SAMPLE_COUNT)];
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.085, 10, 28, Math.PI), matBeacon.clone());
    ring.position.set(s.pt.x, s.pt.y + 0.08, s.pt.z);
    ring.rotation.y = Math.atan2(s.tan.x, s.tan.z);
    trackRoot.add(ring);
    checkpoints.push({ u: uTarget, pos: s.pt.clone(), ringMesh: ring, reached: false });
  });

  // Summit Finish Platform at u = 0.965
  const endSample = roadSamples[Math.floor(0.965 * SAMPLE_COUNT)];
  const padMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.2 });
  const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.24, 24), padMat);
  padMesh.position.set(endSample.pt.x, endSample.pt.y + 0.02, endSample.pt.z);
  padMesh.receiveShadow = true;
  trackRoot.add(padMesh);

  const ringYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.75
  });
  const helipadRing = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.4, 32), ringYellowMat);
  helipadRing.rotation.x = -Math.PI / 2;
  helipadRing.position.set(endSample.pt.x, endSample.pt.y + 0.15, endSample.pt.z);
  trackRoot.add(helipadRing);

  const summitBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), ringYellowMat);
  summitBeacon.position.set(endSample.pt.x, endSample.pt.y + 4.2, endSample.pt.z);
  trackRoot.add(summitBeacon);

  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    ROAD_HALF_WIDTH,
    [0.14, 0.29, 0.46, 0.62, 0.77, 0.89]
  );

  const materials: THREE.Material[] = [
    matTerrain,
    matSkirt,
    matRoad,
    matRail,
    matPost,
    matTrunk,
    matPineDark,
    matPineGold,
    matBoulder,
    padMat,
    ringYellowMat,
    ...bumpMats
  ];

  return {
    id: 'hairpin',
    name: 'Alpine Hairpin Switchbacks',
    subtitle: '3 Stacked 180° Loops · 39m Long Alpine Climb',
    trackRoot,
    roadSamples,
    roadHalfWidth: ROAD_HALF_WIDTH,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials,
    defaultSky: 'golden',
    orbitCameraPos: new THREE.Vector3(132, 195, 118),
    orbitTarget: new THREE.Vector3(0, 18, -10),
    overlookCameraPos: new THREE.Vector3(-62, 78, 138),
    overlookTarget: new THREE.Vector3(4, 18, -18),
    radarBounds: { minX: -130, maxX: 120, minZ: -125, maxZ: 138 },
    getNearestRoadInfo,
    sampleTerrainY: (x: number, z: number) => sampleSwitchbackTerrain(x, z).y,
    updateAnimatedWorld: (elapsed: number) => {
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = endSample.pt.y + 4.2 + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}
