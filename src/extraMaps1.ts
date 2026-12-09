import * as THREE from 'three';
import {
  addCheckpointsAndSummit,
  addContinuousGuardrails,
  addDioramaSkirtAndCap,
  addSpeedBreakers,
  buildRoadRibbonMesh,
  computeRadarBounds,
  createRoadCanvasTexture,
  createTerrainDetailTexture,
  hash2,
  makeNearestRoadFn,
  ridgedFBM,
  sampleRoadCurve,
  smoothstep01,
  valueNoise,
  type BoulderHazard,
  type MountainPassWorld
} from './terrainMapEngine';

// ============================================================================
// #2: HIMALAYAN CLIFF-CUT HIGHWAY (Zoji La / Leh Style)
// ============================================================================
export function buildHimalayanCliffWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.65;

  const waypoints = [
    new THREE.Vector3(-24, 0.0, 94),
    new THREE.Vector3(-8, 1.8, 72),
    new THREE.Vector3(6, 3.6, 48),
    new THREE.Vector3(-6, 5.4, 24),
    new THREE.Vector3(10, 7.2, 0),
    new THREE.Vector3(-4, 9.2, -24),
    new THREE.Vector3(12, 11.4, -48),
    new THREE.Vector3(-6, 13.6, -72),
    new THREE.Vector3(-18, 15.6, -96)
  ].map((v) => new THREE.Vector3(v.x * 2.45, v.y * 1.85, v.z * 2.45));

  const roadSamples = sampleRoadCurve(waypoints, 840, 0.45);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples);

  const terrainWidth = 360;
  const terrainDepth = 560;
  const segX = 210;
  const segZ = 320;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    if (d <= roadHalfWidth + 1.05) {
      return { y: roadY - 0.22, roadY, distOut: 0, side: 0 };
    }

    const distOut = d - (roadHalfWidth + 1.05);
    const side = info.signedOffset; // - = left (cliff wall), + = right (deep gorge drop)
    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 10)) / 10);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 10)) / 10);
    const rimFade = 1.0 - 0.55 * Math.max(rimX, rimZ);

    if (side < 0) {
      // Towering Himalayan granite cliff wall rising sharply on the left
      const wallRamp = smoothstep01(distOut / 2.2);
      const climb = Math.min(34, Math.pow(distOut, 1.12) * 1.15);
      const crag = ridgedFBM(x * 0.065 + 4.1, z * 0.065 + 9.2) * (4.5 + Math.min(distOut, 20) * 0.5);
      const y = roadY - 0.16 + (climb * wallRamp + crag * wallRamp) * rimFade;
      return { y, roadY, distOut, side: -1 };
    } else {
      // Sheer Himalayan valley drop on the right, then distant ridge across the gorge
      const dropRamp = smoothstep01(distOut / 4.2);
      const farRise = smoothstep01((distOut - 26) / 28);
      const gorgeDepth = -16.5 * dropRamp + farRise * 24.0;
      const crag = ridgedFBM(x * 0.055 + 1.7, z * 0.055 + 3.4) * (2.5 + farRise * 12.0);
      const y = roadY - 0.18 + (gorgeDepth + crag * dropRamp) * rimFade;
      return { y, roadY, distOut, side: 1 };
    }
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colGravel = new THREE.Color('#6b5f4f');
  const colSlate = new THREE.Color('#4b5563');
  const colOchre = new THREE.Color('#786146');
  const colMoss = new THREE.Color('#3f5434');
  const colSnow = new THREE.Color('#f1f5f9');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, roadY, distOut } = sampleTerrainProfile(x, z);
    const n = valueNoise(x * 0.12, z * 0.12);
    if (distOut <= 0.001) {
      tmpCol.copy(colGravel);
    } else if (y - roadY > 19) {
      tmpCol.copy(colSlate).lerp(colSnow, Math.min(1, (y - roadY - 19) / 7));
    } else {
      tmpCol.copy(colSlate).lerp(colOchre, n * 0.65);
      if (y < roadY - 3 && n > 0.48) tmpCol.lerp(colMoss, 0.45);
    }
    posAttr.setY(i, y);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const matTerrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: createTerrainDetailTexture(26),
    bumpScale: 0.22,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(trackRoot, posAttr, terrainWidth, terrainDepth, segX, segZ, -18, 0x262930);

  // Narrow gorge stream deep below
  const matStream = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.35 });
  const streamMesh = new THREE.Mesh(new THREE.PlaneGeometry(42, terrainDepth - 12), matStream);
  streamMesh.rotation.x = -Math.PI / 2;
  streamMesh.position.set(68, -9.5, 0);
  trackRoot.add(streamMesh);

  const roadTex = createRoadCanvasTexture({
    roadColor: '#363940',
    shoulderColor: '#72624d',
    centerLineColor: '#f59e0b',
    edgeLineColor: 'rgba(248,250,252,0.72)'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 115);
  trackRoot.add(roadMesh);

  // Drop-side Himalayan stone parapet blocks & cliff-cut rock overhangs
  const matParapet = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const matParapetWarn = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const matRock = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.93 });
  const matWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });

  const hazards: BoulderHazard[] = [];

  for (let i = 10; i < roadSamples.length - 12; i += 6) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const yaw = Math.atan2(s.tan.x, s.tan.z);

    // Painted stone safety blocks on the drop edge (+side)
    const bx = s.pt.x + rx * (roadHalfWidth - 0.05);
    const bz = s.pt.z + rz * (roadHalfWidth - 0.05);
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.56, 0.72),
      (i / 6) % 2 === 0 ? matParapet : matParapetWarn
    );
    block.position.set(bx, s.pt.y + 0.28, bz);
    block.rotation.y = yaw;
    block.castShadow = true;
    trackRoot.add(block);

    // Occasional rockfall boulders along inner cliff wall (-side)
    if (i > 24 && i < roadSamples.length - 30 && i % 36 === 0) {
      const rxPos = s.pt.x - rx * (roadHalfWidth - 0.42);
      const rzPos = s.pt.z - rz * (roadHalfWidth - 0.42);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 1), matRock);
      rock.scale.set(1.15, 0.78, 1.0);
      rock.position.set(rxPos, s.pt.y + 0.2, rzPos);
      rock.castShadow = true;
      trackRoot.add(rock);
      hazards.push({ x: rxPos, z: rzPos, r: 0.42 });
    }
  }

  // Rock Overhang Cliff Roofs & Prayer Flags at 2 dramatic cliff sections
  const flagColors = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
  const flagMats = flagColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide }));

  [0.32, 0.66].forEach((uSpot) => {
    const s = roadSamples[Math.floor(uSpot * (roadSamples.length - 1))];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const yaw = Math.atan2(s.tan.x, s.tan.z);

    // Cliff-cut jutting rock shelf over the left half of the road
    const overhang = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 1), matRock);
    overhang.scale.set(1.35, 0.55, 2.2);
    overhang.position.set(s.pt.x - rx * 2.2, s.pt.y + 4.9, s.pt.z - rz * 2.2);
    overhang.rotation.y = yaw;
    overhang.castShadow = true;
    trackRoot.add(overhang);

    // Prayer flag poles + strung flags across the road
    const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6), matWood);
    poleL.position.set(s.pt.x - rx * (roadHalfWidth + 0.2), s.pt.y + 2.2, s.pt.z - rz * (roadHalfWidth + 0.2));
    trackRoot.add(poleL);

    const poleR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6), matWood);
    poleR.position.set(s.pt.x + rx * (roadHalfWidth + 0.2), s.pt.y + 2.2, s.pt.z + rz * (roadHalfWidth + 0.2));
    trackRoot.add(poleR);

    for (let f = 0; f < 9; f++) {
      const t = (f + 1) / 10 - 0.5;
      const sag = Math.cos(t * Math.PI) * 0.35;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52), flagMats[f % flagMats.length]);
      flag.position.set(
        s.pt.x + rx * (t * roadHalfWidth * 1.9),
        s.pt.y + 4.1 - sag,
        s.pt.z + rz * (t * roadHalfWidth * 1.9)
      );
      flag.rotation.y = yaw;
      trackRoot.add(flag);
    }
  });

  // Mountain Waterfall cascading on left cliff around u = 0.50
  const wfSample = roadSamples[Math.floor(0.5 * (roadSamples.length - 1))];
  const wfMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.82
  });
  const wfMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 18, 0.6), wfMat);
  wfMesh.position.set(wfSample.pt.x - 10, wfSample.pt.y + 7.5, wfSample.pt.z);
  trackRoot.add(wfMesh);

  const { checkpoints, summitBeacon, summitBaseY, materials: cpMats } = addCheckpointsAndSummit(
    trackRoot,
    roadSamples,
    roadHalfWidth
  );
  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.14, 0.29, 0.45, 0.61, 0.77, 0.89]
  );

  return {
    id: 'himalayan',
    name: 'Himalayan Cliff-Cut Highway',
    subtitle: 'Long Zoji La Overhangs & Gorge Drop',
    trackRoot,
    roadSamples,
    roadHalfWidth,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials: [matTerrain, matSkirt, matStream, matRoad, matParapet, matParapetWarn, matRock, matWood, wfMat, ...flagMats, ...cpMats, ...bumpMats],
    defaultSky: 'alpine',
    orbitCameraPos: new THREE.Vector3(165, 195, 140),
    orbitTarget: new THREE.Vector3(0, 14, 0),
    overlookCameraPos: new THREE.Vector3(78, 64, 128),
    overlookTarget: new THREE.Vector3(-8, 14, -20),
    radarBounds: computeRadarBounds(roadSamples, 10),
    particleTheme: 'dust',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}

// ============================================================================
// #3: SNOWY GLACIER & ICE BRIDGE PASS
// ============================================================================
export function buildGlacierIceBridgeWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.7;

  const waypoints = [
    new THREE.Vector3(-30, 0.0, 232),
    new THREE.Vector3(28, 1.8, 194),
    new THREE.Vector3(-34, 3.6, 154),
    new THREE.Vector3(32, 5.4, 114),
    new THREE.Vector3(-28, 7.2, 74),
    new THREE.Vector3(12, 8.8, 32),    // Ice bridge approach
    new THREE.Vector3(6, 9.6, -24),    // Ice bridge exit
    new THREE.Vector3(-34, 11.6, -66),
    new THREE.Vector3(34, 14.0, -108),
    new THREE.Vector3(-32, 16.4, -150),
    new THREE.Vector3(28, 18.8, -194),
    new THREE.Vector3(-8, 21.4, -238)
  ];

  const bridgeRange: [number, number] = [0.43, 0.54];
  const roadSamples = sampleRoadCurve(waypoints, 840, 0.46);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples, bridgeRange);

  const terrainWidth = 360;
  const terrainDepth = 560;
  const segX = 210;
  const segZ = 320;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    const lakeDist = Math.abs(z - 2.0);
    const lakeMask = 1.0 - smoothstep01((lakeDist - 18) / 28);

    if (d <= roadHalfWidth + 1.05 && !info.onBridge) {
      return { y: roadY - 0.22 - lakeMask * 5.0, roadY, distOut: 0, lakeMask };
    }

    const distOut = Math.max(0, d - (roadHalfWidth + 1.05));
    const ramp = smoothstep01(distOut / 1.8);
    const ridge = Math.min(32, Math.pow(Math.max(0, distOut - 0.3), 1.15) * 1.02);
    const crag = ridgedFBM(x * 0.058 + 7.4, z * 0.058 + 2.3) * (5.2 + Math.min(distOut, 24) * 0.45);
    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 10)) / 10);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 10)) / 10);
    const rimFade = 1.0 - 0.6 * Math.max(rimX, rimZ);

    let lift = (ridge * 0.7 * ramp + crag * smoothstep01(distOut / 8)) * rimFade;
    lift *= 1.0 - lakeMask * 0.9;
    const y = roadY - 0.18 + ramp * 0.2 - lakeMask * 8.4 + lift;
    return { y, roadY, distOut, lakeMask };
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colSnow = new THREE.Color('#f1f5f9');
  const colIce = new THREE.Color('#bae6fd');
  const colDarkSlate = new THREE.Color('#475569');
  const colRoadBed = new THREE.Color('#64748b');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, roadY, distOut, lakeMask } = sampleTerrainProfile(x, z);
    const n = valueNoise(x * 0.14, z * 0.14);

    if (lakeMask > 0.65 && y < 0) {
      tmpCol.copy(colIce).lerp(colDarkSlate, 0.3);
    } else if (distOut <= 0.001) {
      tmpCol.copy(colRoadBed);
    } else if (y - roadY > 12) {
      tmpCol.copy(colSnow).lerp(colIce, n * 0.25);
    } else {
      tmpCol.copy(colDarkSlate).lerp(colSnow, smoothstep01((n - 0.22) * 1.4));
    }
    posAttr.setY(i, y);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const matTerrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: createTerrainDetailTexture(24),
    bumpScale: 0.15,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(trackRoot, posAttr, terrainWidth, terrainDepth, segX, segZ, -14, 0x1e293b);

  // Frozen turquoise glacial lake under the steel truss bridge
  const matFrozenLake = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.88
  });
  const lakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(terrainWidth - 12, 58), matFrozenLake);
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(0, -2.1, 2.0);
  lakeMesh.receiveShadow = true;
  trackRoot.add(lakeMesh);

  const roadTex = createRoadCanvasTexture({
    roadColor: '#3f4b5b',
    shoulderColor: '#cbd5e1',
    centerLineColor: '#38bdf8',
    edgeLineColor: '#f8fafc'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 115, bridgeRange);
  trackRoot.add(roadMesh);

  // Steel Truss Ice Gorge Bridge
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.75 });
  const matDeck = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 });
  const bStart = Math.floor(bridgeRange[0] * (roadSamples.length - 1));
  const bEnd = Math.floor(bridgeRange[1] * (roadSamples.length - 1));

  for (let i = bStart; i <= bEnd; i += 4) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const yaw = Math.atan2(s.tan.x, s.tan.z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2.2, 0.3, 2.2), matDeck);
    deck.position.set(s.pt.x, s.pt.y - 0.15, s.pt.z);
    deck.rotation.y = yaw;
    deck.castShadow = true;
    trackRoot.add(deck);

    [-1, 1].forEach((side) => {
      const trussPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), matSteel);
      trussPost.position.set(
        s.pt.x + rx * side * (roadHalfWidth + 0.12),
        s.pt.y + 1.25,
        s.pt.z + rz * side * (roadHalfWidth + 0.12)
      );
      trussPost.castShadow = true;
      trackRoot.add(trussPost);
    });

    if ((i - bStart) % 12 === 0) {
      const topArch = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2.3, 0.22, 0.22), matSteel);
      topArch.position.set(s.pt.x, s.pt.y + 2.55, s.pt.z);
      topArch.rotation.y = yaw;
      topArch.castShadow = true;
      trackRoot.add(topArch);
    }
  }

  // Snow-covered pines & glowing cyan glacier ice crystals
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.9 });
  const matSnowPine = new THREE.MeshStandardMaterial({ color: 0x1e3a2f, roughness: 0.85 });
  const matSnowCap = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const matCrystal = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    clearcoat: 1.0
  });

  const hazards: BoulderHazard[] = [];
  for (let i = 10; i < roadSamples.length - 10; i += 8) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const onBridge = s.u >= bridgeRange[0] && s.u <= bridgeRange[1];

    if (!onBridge && i > 20 && i < roadSamples.length - 26 && i % 32 === 0) {
      const side = (i / 32) % 2 === 0 ? 1 : -1;
      const ix = s.pt.x + rx * side * (roadHalfWidth - 0.42);
      const iz = s.pt.z + rz * side * (roadHalfWidth - 0.42);
      const iceBlock = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), matCrystal);
      iceBlock.scale.set(1.0, 1.35, 0.9);
      iceBlock.position.set(ix, s.pt.y + 0.36, iz);
      iceBlock.castShadow = true;
      trackRoot.add(iceBlock);
      hazards.push({ x: ix, z: iz, r: 0.42 });
    }

    [-1, 1].forEach((side) => {
      const td = roadHalfWidth + 5.5 + ((i * 5 + (side > 0 ? 2 : 7)) % 14);
      const tx = s.pt.x + rx * side * td;
      const tz = s.pt.z + rz * side * td;
      if (Math.abs(tx) < terrainWidth * 0.44 && Math.abs(tz) < terrainDepth * 0.44) {
        const prof = sampleTerrainProfile(tx, tz);
        if (prof.lakeMask > 0.4) return;
        const tree = new THREE.Group();
        tree.position.set(tx, prof.y - 0.3, tz);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.0, 6), matTrunk);
        trunk.position.y = 0.7;
        tree.add(trunk);
        [0, 1, 2].forEach((tier) => {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(1.15 - tier * 0.24, 1.85, 7),
            tier === 2 ? matSnowCap : matSnowPine
          );
          cone.position.y = 1.9 + tier * 1.1;
          cone.castShadow = true;
          tree.add(cone);
        });
        trackRoot.add(tree);
      }
    });
  }

  const { checkpoints, summitBeacon, summitBaseY, materials: cpMats } = addCheckpointsAndSummit(
    trackRoot,
    roadSamples,
    roadHalfWidth
  );
  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.14, 0.28, 0.39, 0.59, 0.74, 0.88]
  );

  return {
    id: 'glacier',
    name: 'Snowy Glacier & Ice Bridge',
    subtitle: 'Frozen Lake & Long Steel Truss Crossing',
    trackRoot,
    roadSamples,
    roadHalfWidth,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials: [
      matTerrain,
      matSkirt,
      matFrozenLake,
      matRoad,
      matSteel,
      matDeck,
      matTrunk,
      matSnowPine,
      matSnowCap,
      matCrystal,
      ...cpMats,
      ...bumpMats
    ],
    defaultSky: 'arctic',
    orbitCameraPos: new THREE.Vector3(165, 200, 155),
    orbitTarget: new THREE.Vector3(0, 10, 0),
    overlookCameraPos: new THREE.Vector3(-82, 68, 124),
    overlookTarget: new THREE.Vector3(0, 10, -10),
    radarBounds: computeRadarBounds(roadSamples, 10),
    particleTheme: 'snow',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}

// ============================================================================
// #6: DESERT CANYON & RED ROCK DUNES (Grand Canyon / Thar Style)
// ============================================================================
export function buildDesertCanyonWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.8;

  const waypoints = [
    new THREE.Vector3(-28, 0.0, 92),
    new THREE.Vector3(10, 0.8, 70),
    new THREE.Vector3(30, 1.8, 44),
    new THREE.Vector3(-8, 2.8, 22),
    new THREE.Vector3(-32, 3.8, -4),
    new THREE.Vector3(12, 5.2, -28),
    new THREE.Vector3(30, 6.8, -56),
    new THREE.Vector3(-8, 8.6, -84),
    new THREE.Vector3(-22, 9.8, -104)
  ].map((v) => new THREE.Vector3(v.x * 2.45, v.y * 1.85, v.z * 2.45));

  const roadSamples = sampleRoadCurve(waypoints, 840, 0.48);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples);

  const terrainWidth = 380;
  const terrainDepth = 560;
  const segX = 210;
  const segZ = 320;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    if (d <= roadHalfWidth + 1.05) {
      return { y: roadY - 0.2, roadY, distOut: 0 };
    }

    const distOut = d - (roadHalfWidth + 1.05);
    const ramp = smoothstep01(distOut / 2.2);
    // Terraced stepped red-rock mesas & smooth wind-swept dunes
    const mesaRaw = Math.min(26, Math.pow(Math.max(0, distOut - 1.5), 1.08) * 0.92);
    const mesaSteps = Math.floor(mesaRaw / 5.5) * 5.5 + smoothstep01((mesaRaw % 5.5) / 1.4) * 1.4;
    const dunes = Math.sin(x * 0.09 + Math.cos(z * 0.07) * 1.4) * 2.4 * smoothstep01(distOut / 6.0);
    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 10)) / 10);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 10)) / 10);
    const rimFade = 1.0 - 0.58 * Math.max(rimX, rimZ);

    const y = roadY - 0.16 + (mesaSteps * 0.72 * ramp + dunes) * rimFade;
    return { y, roadY, distOut };
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colSand = new THREE.Color('#d99b52');
  const colTerracotta = new THREE.Color('#b45332');
  const colRedMesa = new THREE.Color('#8f3422');
  const colOchre = new THREE.Color('#c97a3d');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, roadY, distOut } = sampleTerrainProfile(x, z);
    const hRel = y - roadY;

    if (distOut <= 0.001) {
      tmpCol.copy(colSand);
    } else if (hRel < 4.0) {
      tmpCol.copy(colSand).lerp(colOchre, valueNoise(x * 0.1, z * 0.1));
    } else {
      const strataBand = Math.sin(y * 1.1) * 0.5 + 0.5;
      tmpCol.copy(colTerracotta).lerp(colRedMesa, strataBand);
    }
    posAttr.setY(i, y);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const matTerrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: createTerrainDetailTexture(24),
    bumpScale: 0.16,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(trackRoot, posAttr, terrainWidth, terrainDepth, segX, segZ, -12, 0x5c2b1d);

  const roadTex = createRoadCanvasTexture({
    roadColor: '#925e38',
    shoulderColor: '#c78c52',
    centerLineColor: 'rgba(254,243,199,0.45)',
    edgeLineColor: 'rgba(254,243,199,0.35)'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 115);
  trackRoot.add(roadMesh);

  const matCactus = new THREE.MeshStandardMaterial({ color: 0x3f6e34, roughness: 0.85 });
  const matBoulder = new THREE.MeshStandardMaterial({ color: 0x9a432b, roughness: 0.92 });
  const matWoodPost = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.88 });

  const hazards: BoulderHazard[] = [];
  for (let i = 10; i < roadSamples.length - 10; i += 8) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;

    // Wooden desert trail posts
    if (i % 16 === 0) {
      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.72, 6), matWoodPost);
        post.position.set(
          s.pt.x + rx * side * (roadHalfWidth + 0.05),
          s.pt.y + 0.34,
          s.pt.z + rz * side * (roadHalfWidth + 0.05)
        );
        post.castShadow = true;
        trackRoot.add(post);
      });
    }

    // Desert sandstone boulders to dodge
    if (i > 24 && i < roadSamples.length - 28 && i % 32 === 0) {
      const side = (i / 32) % 2 === 0 ? 1 : -1;
      const bx = s.pt.x + rx * side * (roadHalfWidth - 0.48);
      const bz = s.pt.z + rz * side * (roadHalfWidth - 0.48);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), matBoulder);
      rock.scale.set(1.15, 0.74, 1.0);
      rock.position.set(bx, s.pt.y + 0.2, bz);
      rock.castShadow = true;
      trackRoot.add(rock);
      hazards.push({ x: bx, z: bz, r: 0.42 });
    }

    // Saguaro cacti along desert floor & lower dunes
    [-1, 1].forEach((side) => {
      if (hash2(i, side * 13) < 0.35) return;
      const td = roadHalfWidth + 4.8 + ((i * 3 + (side > 0 ? 4 : 9)) % 10);
      const cx = s.pt.x + rx * side * td;
      const cz = s.pt.z + rz * side * td;
      if (Math.abs(cx) < terrainWidth * 0.44 && Math.abs(cz) < terrainDepth * 0.44) {
        const y = sampleTerrainProfile(cx, cz).y;
        const cactus = new THREE.Group();
        cactus.position.set(cx, y - 0.15, cz);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.4, 8), matCactus);
        stem.position.y = 1.2;
        stem.castShadow = true;
        cactus.add(stem);

        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.95, 7), matCactus);
        arm.position.set(0.32, 1.55, 0);
        arm.rotation.z = -0.35;
        cactus.add(arm);
        trackRoot.add(cactus);
      }
    });
  }

  // Timber ramp planks across canyon wash at u = 0.48
  const guardMats = addContinuousGuardrails(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    (s, side) => {
      const rx = -s.tan.z;
      const rz = s.tan.x;
      const probeY = sampleTerrainProfile(s.pt.x + rx * side * 4.5, s.pt.z + rz * side * 4.5).y;
      return probeY < s.pt.y - 0.25;
    },
    0x92400e
  );

  const { checkpoints, summitBeacon, summitBaseY, materials: cpMats } = addCheckpointsAndSummit(
    trackRoot,
    roadSamples,
    roadHalfWidth
  );
  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.14, 0.29, 0.46, 0.62, 0.77, 0.89]
  );

  return {
    id: 'desert',
    name: 'Desert Canyon & Red Rock Dunes',
    subtitle: 'Long Terracotta Mesas & Sand Rally',
    trackRoot,
    roadSamples,
    roadHalfWidth,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials: [matTerrain, matSkirt, matRoad, matCactus, matBoulder, matWoodPost, ...guardMats, ...cpMats, ...bumpMats],
    defaultSky: 'desert',
    orbitCameraPos: new THREE.Vector3(180, 200, 150),
    orbitTarget: new THREE.Vector3(0, 10, 0),
    overlookCameraPos: new THREE.Vector3(-84, 66, 132),
    overlookTarget: new THREE.Vector3(0, 10, -14),
    radarBounds: computeRadarBounds(roadSamples, 10),
    particleTheme: 'sand',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}
