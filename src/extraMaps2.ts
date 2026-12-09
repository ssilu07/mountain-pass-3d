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
  makeNearestRoadFn,
  ridgedFBM,
  sampleRoadCurve,
  smoothstep01,
  valueNoise,
  type BoulderHazard,
  type MountainPassWorld
} from './terrainMapEngine';

function createOceanTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.5, '#0369a1');
  grad.addColorStop(1, '#075985');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 280; i++) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.2)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 24, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 12);
  return tex;
}

// ============================================================================
// #7: COASTAL CLIFF OCEAN HIGHWAY (Big Sur / Amalfi Style)
// ============================================================================
export function buildCoastalHighwayWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.75;

  const waypoints = [
    new THREE.Vector3(-26, 0.0, 228),
    new THREE.Vector3(18, 1.8, 190),
    new THREE.Vector3(-22, 3.6, 150),
    new THREE.Vector3(24, 5.4, 110),
    new THREE.Vector3(-18, 7.0, 72),
    new THREE.Vector3(28, 8.2, 30),    // Sea Cove Bridge start
    new THREE.Vector3(28, 8.8, -26),   // Sea Cove Bridge end
    new THREE.Vector3(-20, 10.6, -68),
    new THREE.Vector3(22, 12.8, -110),
    new THREE.Vector3(-22, 15.0, -152),
    new THREE.Vector3(16, 17.2, -194),
    new THREE.Vector3(-26, 19.2, -230)
  ];

  const bridgeRange: [number, number] = [0.43, 0.54];
  const roadSamples = sampleRoadCurve(waypoints, 840, 0.45);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples, bridgeRange);

  const terrainWidth = 360;
  const terrainDepth = 550;
  const segX = 210;
  const segZ = 320;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;

    // Cove indent right under the sea bridge
    const coveMask = 1.0 - smoothstep01((Math.abs(z - 2) - 18) / 28);

    if (d <= roadHalfWidth + 1.05 && !info.onBridge) {
      return { y: roadY - 0.22 - coveMask * 5.0, roadY, distOut: 0, side: 0 };
    }

    const distOut = Math.max(0, d - (roadHalfWidth + 1.05));
    const rimX = smoothstep01((Math.abs(x) - (terrainWidth * 0.5 - 10)) / 10);
    const rimZ = smoothstep01((Math.abs(z) - (terrainDepth * 0.5 - 10)) / 10);
    const rimFade = 1.0 - 0.52 * Math.max(rimX, rimZ);

    if (info.signedOffset < 0) {
      // Coastal green-cliff hillside on the left (-X)
      const ramp = smoothstep01(distOut / 2.0);
      const hill = Math.min(26, Math.pow(distOut, 1.08) * 0.85);
      const crag = ridgedFBM(x * 0.06 + 3.2, z * 0.06 + 7.1) * (4.0 + Math.min(distOut, 20) * 0.35);
      const y = roadY - 0.16 + (hill * ramp + crag * ramp) * (1 - coveMask * 0.65) * rimFade;
      return { y, roadY, distOut, side: -1 };
    } else {
      // Sea cliff dropping sharply into the blue ocean on the right (+X)
      const drop = smoothstep01(distOut / 3.8);
      const rock = valueNoise(x * 0.14, z * 0.14) * 1.4;
      const y = roadY - 0.16 - drop * (roadY + 7.6) + rock * (1 - drop * 0.7);
      return { y, roadY, distOut, side: 1 };
    }
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colSand = new THREE.Color('#d6c19c');
  const colGrass = new THREE.Color('#4d7c3f');
  const colCliff = new THREE.Color('#646873');
  const colShoulder = new THREE.Color('#786c5a');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, distOut } = sampleTerrainProfile(x, z);
    const n = valueNoise(x * 0.12, z * 0.12);

    if (distOut <= 0.001) {
      tmpCol.copy(colShoulder);
    } else if (y < -2.2) {
      tmpCol.copy(colSand).lerp(colCliff, 0.3);
    } else {
      tmpCol.copy(colCliff).lerp(colGrass, smoothstep01((n - 0.25) * 1.5));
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
    roughness: 0.88,
    metalness: 0.03,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(trackRoot, posAttr, terrainWidth, terrainDepth, segX, segZ, -13, 0x1e293b);

  // Sparkling Turquoise Ocean Surface
  const oceanTex = createOceanTexture();
  const matOcean = new THREE.MeshPhysicalMaterial({
    map: oceanTex,
    color: 0x0ea5e9,
    roughness: 0.14,
    metalness: 0.2,
    clearcoat: 0.85,
    transparent: true,
    opacity: 0.92
  });
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(terrainWidth - 4, terrainDepth - 4), matOcean);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(0, -4.4, 0);
  oceanMesh.receiveShadow = true;
  trackRoot.add(oceanMesh);

  const roadTex = createRoadCanvasTexture({
    roadColor: '#313640',
    shoulderColor: '#847864',
    centerLineColor: '#fbbf24',
    edgeLineColor: '#f8fafc'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 115, bridgeRange);
  trackRoot.add(roadMesh);

  // Concrete Sea Cove Bridge Piers & Parapet Rails
  const matConcrete = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 });
  const bStart = Math.floor(bridgeRange[0] * (roadSamples.length - 1));
  const bEnd = Math.floor(bridgeRange[1] * (roadSamples.length - 1));

  for (let i = bStart; i <= bEnd; i += 4) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const yaw = Math.atan2(s.tan.x, s.tan.z);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2.2, 0.34, 2.2), matConcrete);
    deck.position.set(s.pt.x, s.pt.y - 0.16, s.pt.z);
    deck.rotation.y = yaw;
    deck.castShadow = true;
    trackRoot.add(deck);

    if ((i - bStart) % 12 === 0) {
      [-1, 1].forEach((side) => {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 10.0, 10), matConcrete);
        pier.position.set(
          s.pt.x + rx * side * (roadHalfWidth - 0.2),
          s.pt.y - 5.1,
          s.pt.z + rz * side * (roadHalfWidth - 0.2)
        );
        pier.castShadow = true;
        trackRoot.add(pier);
      });
    }
  }

  // Iconic Striped Coastal Lighthouse on a rocky headland overlooking the sea bridge
  const matRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
  const matLightGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 2.8
  });

  const lighthouse = new THREE.Group();
  lighthouse.position.set(66, -3.5, 4);
  const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(4.4, 1), matConcrete);
  rockBase.scale.set(1.3, 0.7, 1.3);
  lighthouse.add(rockBase);

  for (let b = 0; b < 4; b++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1 - b * 0.14, 1.24 - b * 0.14, 2.4, 16),
      b % 2 === 0 ? matConcrete : matRed
    );
    seg.position.y = 2.0 + b * 2.4;
    seg.castShadow = true;
    lighthouse.add(seg);
  }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.2, 12), matLightGlow);
  lantern.position.y = 11.0;
  lighthouse.add(lantern);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.0, 12), matRed);
  cap.position.y = 12.1;
  lighthouse.add(cap);
  trackRoot.add(lighthouse);

  // Coastal Cyprus/Pine trees & Guardrails
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5c3d24, roughness: 0.9 });
  const matCypress = new THREE.MeshStandardMaterial({ color: 0x2b5830, roughness: 0.84 });
  const hazards: BoulderHazard[] = [];

  for (let i = 10; i < roadSamples.length - 10; i += 8) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    const tx = s.pt.x - rx * (roadHalfWidth + 4.8 + (i % 7));
    const tz = s.pt.z - rz * (roadHalfWidth + 4.8 + (i % 7));
    if (Math.abs(tx) < terrainWidth * 0.44 && Math.abs(tz) < terrainDepth * 0.44) {
      const y = sampleTerrainProfile(tx, tz).y;
      if (y > -1.0) {
        const tree = new THREE.Group();
        tree.position.set(tx, y - 0.2, tz);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.6, 6), matTrunk);
        trunk.position.y = 0.7;
        tree.add(trunk);
        const foliage = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.4, 8), matCypress);
        foliage.position.y = 3.2;
        foliage.castShadow = true;
        tree.add(foliage);
        trackRoot.add(tree);
      }
    }
  }

  const guardMats = addContinuousGuardrails(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    (_s, side) => side === 1,
    0xcbd5e1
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
    [0.14, 0.28, 0.39, 0.59, 0.74, 0.88]
  );

  return {
    id: 'coastal',
    name: 'Coastal Cliff Ocean Highway',
    subtitle: 'Long Sea Cove Bridge & Lighthouse',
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
      matOcean,
      matRoad,
      matConcrete,
      matRed,
      matLightGlow,
      matTrunk,
      matCypress,
      ...guardMats,
      ...cpMats,
      ...bumpMats
    ],
    defaultSky: 'coastal',
    orbitCameraPos: new THREE.Vector3(175, 195, 145),
    orbitTarget: new THREE.Vector3(6, 10, 0),
    overlookCameraPos: new THREE.Vector3(96, 68, 128),
    overlookTarget: new THREE.Vector3(4, 10, -16),
    radarBounds: computeRadarBounds(roadSamples, 12),
    particleTheme: 'dust',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      oceanTex.offset.x = elapsed * 0.04;
      oceanTex.offset.y = -elapsed * 0.08;
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}

// ============================================================================
// #10: INDUSTRIAL OPEN-PIT MINE / QUARRY SPIRAL
// ============================================================================
export function buildOpenPitQuarryWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.85;

  // 2.35-turn ascending spiral (~760m) climbing out of a massive open-pit mine bowl
  const waypoints: THREE.Vector3[] = [];
  const totalPts = 36;
  for (let i = 0; i <= totalPts; i++) {
    const t = i / totalPts;
    const ang = -Math.PI * 0.7 + t * Math.PI * 4.65;
    const r = 26 + t * 108; // Expands steadily from R=26m pit floor to R=134m top rim (wide 23m terraced spacing!)
    const y = t * 28.0;
    waypoints.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }

  const roadSamples = sampleRoadCurve(waypoints, 880, 0.45);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples);

  const terrainWidth = 360;
  const terrainDepth = 360;
  const segX = 240;
  const segZ = 240;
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
    const rCenter = Math.hypot(x, z);
    // Natural conical quarry pit bowl terraced in 4m excavation benches
    const bowlIdeal = THREE.MathUtils.clamp((rCenter - 22) * 0.26, -4.5, 30.0);
    const terraced = Math.floor(bowlIdeal / 3.4) * 3.4 + smoothstep01((bowlIdeal % 3.4) / 0.85) * 3.4;
    const rough = ridgedFBM(x * 0.075, z * 0.075) * 1.25;
    const natY = terraced + rough - 1.2;

    const blend = 1.0 - smoothstep01(distOut / 6.5);
    const y = THREE.MathUtils.lerp(natY, roadY - 0.1, blend);
    return { y, roadY, distOut };
  }

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colPitRock = new THREE.Color('#57534e');
  const colOchreDirt = new THREE.Color('#9a7b4f');
  const colGranite = new THREE.Color('#78716c');
  const colBench = new THREE.Color('#44403c');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const { y, distOut } = sampleTerrainProfile(x, z);
    const benchBand = Math.abs(Math.sin(y * 0.95));

    if (distOut <= 0.001) {
      tmpCol.copy(colBench);
    } else {
      tmpCol.copy(colPitRock).lerp(colOchreDirt, benchBand * 0.72);
      if (y > 12) tmpCol.lerp(colGranite, 0.45);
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
    bumpScale: 0.2,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(trackRoot, posAttr, terrainWidth, terrainDepth, segX, segZ, -13, 0x292524);

  // Flooded emerald-teal sump pond at center bottom of quarry pit
  const matSump = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    roughness: 0.16,
    metalness: 0.28,
    transparent: true,
    opacity: 0.9
  });
  const sumpMesh = new THREE.Mesh(new THREE.CircleGeometry(22.5, 32), matSump);
  sumpMesh.rotation.x = -Math.PI / 2;
  sumpMesh.position.set(0, -1.75, 0);
  trackRoot.add(sumpMesh);

  const roadTex = createRoadCanvasTexture({
    roadColor: '#524b42',
    shoulderColor: '#786c5c',
    centerLineColor: '#f59e0b',
    edgeLineColor: 'rgba(245,158,11,0.55)'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 130);
  trackRoot.add(roadMesh);

  // Industrial Quarry Berms, Hazard Cones, Ore Stockpiles & Rim Silos
  const matYellowSteel = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.55 });
  const matOre = new THREE.MeshStandardMaterial({ color: 0x78563c, roughness: 0.94 });
  const matBarrier = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const hazards: BoulderHazard[] = [];

  for (let i = 10; i < roadSamples.length - 10; i += 8) {
    const s = roadSamples[i];
    const rx = -s.tan.z;
    const rz = s.tan.x;
    // Place yellow industrial quarry safety markers on inner pit drop side (-1 = toward center)
    const toCenterDot = -s.pt.x * rx - s.pt.z * rz;
    const pitSide = toCenterDot >= 0 ? 1 : -1;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.78, 8), matBarrier);
    post.position.set(
      s.pt.x + rx * pitSide * (roadHalfWidth - 0.05),
      s.pt.y + 0.38,
      s.pt.z + rz * pitSide * (roadHalfWidth - 0.05)
    );
    post.castShadow = true;
    trackRoot.add(post);

    if (i > 24 && i < roadSamples.length - 30 && i % 40 === 0) {
      const bx = s.pt.x - rx * pitSide * (roadHalfWidth - 0.5);
      const bz = s.pt.z - rz * pitSide * (roadHalfWidth - 0.5);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), matOre);
      rock.scale.set(1.15, 0.76, 1.0);
      rock.position.set(bx, s.pt.y + 0.2, bz);
      rock.castShadow = true;
      trackRoot.add(rock);
      hazards.push({ x: bx, z: bz, r: 0.42 });
    }
  }

  // Industrial Silo Tower & Conveyor Truss at Top Quarry Rim near Finish
  const endSample = roadSamples[Math.floor(0.95 * (roadSamples.length - 1))];
  const siloGroup = new THREE.Group();
  siloGroup.position.set(endSample.pt.x + 8, endSample.pt.y, endSample.pt.z + 5);
  const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 9.5, 16), matYellowSteel);
  silo.position.y = 4.75;
  silo.castShadow = true;
  siloGroup.add(silo);
  const coneTop = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.0, 16), matBarrier);
  coneTop.position.y = 10.5;
  siloGroup.add(coneTop);
  trackRoot.add(siloGroup);

  const { checkpoints, summitBeacon, summitBaseY, materials: cpMats } = addCheckpointsAndSummit(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.25, 0.52, 0.78],
    0.96
  );
  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.14, 0.29, 0.46, 0.62, 0.77, 0.89]
  );

  return {
    id: 'quarry',
    name: 'Open-Pit Quarry Spiral',
    subtitle: '2.35-Turn Terraced Mine Haul Climb',
    trackRoot,
    roadSamples,
    roadHalfWidth,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials: [matTerrain, matSkirt, matSump, matRoad, matYellowSteel, matOre, matBarrier, ...cpMats, ...bumpMats],
    defaultSky: 'alpine',
    orbitCameraPos: new THREE.Vector3(168, 195, 160),
    orbitTarget: new THREE.Vector3(0, 12, 0),
    overlookCameraPos: new THREE.Vector3(-96, 86, 120),
    overlookTarget: new THREE.Vector3(0, 10, 0),
    radarBounds: computeRadarBounds(roadSamples, 12),
    particleTheme: 'sand',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}

// ============================================================================
// #8: VOLCANIC CALDERA PASS (Obsidian Ridge & Lava Gorge)
// ============================================================================
export function buildVolcanicCalderaWorld(): MountainPassWorld {
  const trackRoot = new THREE.Group();
  const roadHalfWidth = 2.75;

  const waypoints = [
    new THREE.Vector3(-34, 0.0, 224),
    new THREE.Vector3(24, 2.2, 184),
    new THREE.Vector3(-28, 4.6, 144),
    new THREE.Vector3(30, 7.2, 102),
    new THREE.Vector3(-20, 9.6, 62),
    new THREE.Vector3(18, 11.4, 24),   // Lava Gorge Bridge start
    new THREE.Vector3(18, 12.0, -24),  // Lava Gorge Bridge end
    new THREE.Vector3(-26, 14.4, -66),
    new THREE.Vector3(28, 17.0, -108),
    new THREE.Vector3(-24, 19.8, -150),
    new THREE.Vector3(20, 22.4, -190),
    new THREE.Vector3(-18, 24.8, -226)
  ];

  const bridgeRange: [number, number] = [0.43, 0.54];
  const roadSamples = sampleRoadCurve(waypoints, 840, 0.48);
  const getNearestRoadInfo = makeNearestRoadFn(roadSamples, bridgeRange);

  const terrainWidth = 360;
  const terrainDepth = 550;
  const segX = 200;
  const segZ = 300;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  function sampleTerrainProfile(x: number, z: number) {
    const info = getNearestRoadInfo(x, z);
    const d = info.dist;
    const roadY = info.pt.y;
    const gorgeMask = 1.0 - smoothstep01((Math.abs(z) - 18) / 28);

    if (d <= roadHalfWidth + 1.05 && !info.onBridge) {
      return { y: roadY - 0.22 - gorgeMask * 6.5, roadY, distOut: 0, side: 0 };
    }

    const distOut = Math.max(0, d - (roadHalfWidth + 1.05));
    const side = info.signedOffset >= 0 ? 1 : -1;
    const n1 = ridgedFBM(x * 0.015 + 7.1, z * 0.015 + 3.4, 4);
    const n2 = valueNoise(x * 0.06, z * 0.06);

    const ridgeRise = smoothstep01((distOut - 2.5) / 38) * (24 + n1 * 42);
    const lavaDrop = gorgeMask * smoothstep01(distOut / 12) * 14.5;
    let y = roadY - 0.35 + ridgeRise - lavaDrop + (n2 - 0.5) * 2.2;

    if (info.onBridge) {
      y = Math.min(y, roadY - 8.5 - gorgeMask * 6.0);
    }

    return { y, roadY, distOut, side };
  }

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cObsidian = new THREE.Color(0x1f242d);
  const cBasalt = new THREE.Color(0x363b45);
  const cAsh = new THREE.Color(0x524844);
  const cEmber = new THREE.Color(0xd9480f);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const prof = sampleTerrainProfile(x, z);
    posAttr.setY(i, prof.y);

    const n = valueNoise(x * 0.08 + 11, z * 0.08 - 4);
    if (prof.y < -3.5) {
      tmpColor.copy(cEmber).lerp(cObsidian, smoothstep01((prof.y + 7.5) / 4.0));
    } else if (prof.y > 28) {
      tmpColor.copy(cBasalt).lerp(cAsh, smoothstep01((prof.y - 28) / 16));
    } else {
      tmpColor.copy(cObsidian).lerp(cBasalt, n);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture(0x323640);
  detailTex.repeat.set(34, 52);
  const matTerrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    roughness: 0.92,
    metalness: 0.08
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, matTerrain);
  terrainMesh.receiveShadow = true;
  trackRoot.add(terrainMesh);

  const matSkirt = addDioramaSkirtAndCap(
    trackRoot,
    posAttr,
    terrainWidth,
    terrainDepth,
    segX,
    segZ,
    -24,
    0x14161b
  );

  // Glowing Molten Lava River inside the Gorge
  const matLava = new THREE.MeshStandardMaterial({
    color: 0xff4500,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.55,
    roughness: 0.35
  });
  const lavaRiver = new THREE.Mesh(new THREE.PlaneGeometry(terrainWidth * 0.92, 46), matLava);
  lavaRiver.rotation.x = -Math.PI / 2;
  lavaRiver.position.set(0, -5.2, 0);
  trackRoot.add(lavaRiver);

  // Road Ribbon
  const roadTex = createRoadCanvasTexture({
    roadColor: '#1c2026',
    shoulderColor: '#363b45',
    centerLineColor: '#f97316',
    edgeLineColor: 'rgba(249,115,22,0.55)'
  });
  const { mesh: roadMesh, material: matRoad } = buildRoadRibbonMesh(roadSamples, roadHalfWidth, roadTex, 110);
  trackRoot.add(roadMesh);

  // Steel Truss Bridge over Lava Gorge
  const matSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
  const bStartIdx = Math.floor(bridgeRange[0] * (roadSamples.length - 1));
  const bEndIdx = Math.floor(bridgeRange[1] * (roadSamples.length - 1));
  for (let i = bStartIdx; i <= bEndIdx; i += 6) {
    const s = roadSamples[i];
    const right = new THREE.Vector3(s.tan.z, 0, -s.tan.x).normalize();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.2, 0.24), matSteel);
      post.position.set(
        s.pt.x + right.x * (roadHalfWidth + 0.2) * side,
        s.pt.y + 1.0,
        s.pt.z + right.z * (roadHalfWidth + 0.2) * side
      );
      post.castShadow = true;
      trackRoot.add(post);
    }
    if (i % 12 === 0) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(roadHalfWidth * 2 + 0.6, 0.22, 0.24), matSteel);
      cross.position.set(s.pt.x, s.pt.y + 2.1, s.pt.z);
      cross.rotation.y = Math.atan2(s.tan.x, s.tan.z);
      trackRoot.add(cross);
    }
  }

  // Guardrails
  const guardMats = addContinuousGuardrails(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    (s) => (s.u < bridgeRange[0] || s.u > bridgeRange[1]) && s.u > 0.04 && s.u < 0.94
  );

  // Basalt Spires & Roadside Boulders
  const matBasaltRock = new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.88, metalness: 0.12 });
  const hazards: BoulderHazard[] = [];
  for (let i = 45; i < roadSamples.length - 35; i += 24) {
    const s = roadSamples[i];
    if (i >= bStartIdx - 10 && i <= bEndIdx + 10) continue;
    const right = new THREE.Vector3(s.tan.z, 0, -s.tan.x).normalize();
    const side = i % 48 === 0 ? 1 : -1;
    const offset = roadHalfWidth + 0.55 + (i % 5) * 0.12;
    const bx = s.pt.x + right.x * offset * side;
    const bz = s.pt.z + right.z * offset * side;
    const r = 0.55 + (i % 3) * 0.14;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), matBasaltRock);
    rock.position.set(bx, s.pt.y + r * 0.45, bz);
    rock.rotation.set(i * 0.3, i * 0.7, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    trackRoot.add(rock);
    hazards.push({ x: bx, z: bz, r: r * 0.85 });
  }

  // Tall Volcanic Basalt Pillars in Background
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2;
    const dist = 62 + (i % 5) * 18;
    const px = Math.cos(ang) * dist;
    const pz = Math.sin(ang) * dist * 1.45;
    const info = getNearestRoadInfo(px, pz);
    if (info.dist < 14) continue;
    const h = 10 + (i % 4) * 6;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.2 + (i % 3), h, 6), matBasaltRock);
    spire.position.set(px, sampleTerrainProfile(px, pz).y + h * 0.42, pz);
    spire.castShadow = true;
    trackRoot.add(spire);
  }

  const { checkpoints, summitBeacon, summitBaseY, materials: cpMats } = addCheckpointsAndSummit(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.25, 0.52, 0.78],
    0.96
  );

  const { speedBreakers, materials: bumpMats } = addSpeedBreakers(
    trackRoot,
    roadSamples,
    roadHalfWidth,
    [0.16, 0.34, 0.64, 0.82]
  );

  return {
    id: 'volcano',
    name: 'Volcanic Caldera Pass',
    subtitle: 'Obsidian Switchbacks & Glowing Lava Gorge',
    trackRoot,
    roadSamples,
    roadHalfWidth,
    startSampleIndex: 6,
    finishU: 0.96,
    hazards,
    speedBreakers,
    checkpoints,
    materials: [matTerrain, matSkirt, matLava, matRoad, matSteel, ...guardMats, matBasaltRock, ...cpMats, ...bumpMats],
    defaultSky: 'sunset',
    orbitCameraPos: new THREE.Vector3(145, 130, 145),
    orbitTarget: new THREE.Vector3(0, 12, 0),
    overlookCameraPos: new THREE.Vector3(-88, 72, 110),
    overlookTarget: new THREE.Vector3(0, 12, 0),
    radarBounds: computeRadarBounds(roadSamples, 12),
    particleTheme: 'dust',
    getNearestRoadInfo,
    sampleTerrainY: (x, z) => sampleTerrainProfile(x, z).y,
    updateAnimatedWorld: (elapsed) => {
      matLava.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.2) * 0.28;
      summitBeacon.rotation.y = elapsed * 1.8;
      summitBeacon.position.y = summitBaseY + Math.sin(elapsed * 2.5) * 0.16;
    }
  };
}
