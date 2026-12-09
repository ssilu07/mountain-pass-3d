import { TRUCK_SIM_LEVELS } from '../src/parkingLevels.ts';

const VALID_VENUES = new Set([
  'roundabout_plaza',
  'rooftop_garage',
  'toll_customs',
  'ferry_ship',
  'alley_3point',
  'city_avenue',
  'service_wash',
  'indoor_warehouse',
  'quarry_hill',
  'airport_apron',
  'license_track',
  'port_trailer_hub',
  'overpass_bridge',
  'oil_refinery',
  'container_maze',
  'stadium_delivery',
  'mega_depot'
]);

const VALID_WEATHER = new Set(['day', 'sunset', 'night', 'snow']);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getGroundInfo(surfaces, x, z, currentY) {
  let bestY = 0;
  let onSurface = false;
  for (const s of surfaces || []) {
    const yaw = s.yaw ?? 0;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dx = x - s.x;
    const dz = z - s.z;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= s.w * 0.5 + 0.35 && Math.abs(lz) <= s.l * 0.5 + 0.45) {
      const t = clamp((lz + s.l * 0.5) / s.l, 0, 1);
      const surfY = s.yStart + (s.yEnd - s.yStart) * t;
      if (surfY <= currentY + 1.85 && surfY >= bestY - 0.01) {
        bestY = surfY;
        onSurface = true;
      }
    }
  }
  return { y: bestY, onSurface };
}

function circleHitsObb(cx, cz, radius, ox, oz, ow, ol, oyaw = 0) {
  const cos = Math.cos(oyaw);
  const sin = Math.sin(oyaw);
  const dx = cx - ox;
  const dz = cz - oz;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const clampedX = clamp(lx, -ow * 0.5, ow * 0.5);
  const clampedZ = clamp(lz, -ol * 0.5, ol * 0.5);
  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  return diffX * diffX + diffZ * diffZ < radius * radius;
}

function circleHitsObstacle(cx, cz, cy, radius, ob) {
  if (Math.abs((ob.y ?? 0) - cy) > 2.8) return false;
  if (ob.kind === 'fountain') {
    const fRad = ob.w * 0.52;
    return Math.hypot(cx - ob.x, cz - ob.z) < fRad + radius;
  }
  return circleHitsObb(cx, cz, radius, ob.x, ob.z, ob.w, ob.l, ob.yaw ?? 0);
}

function truckHullHitsAny(x, y, z, yaw, obstacles, boomGate, gateOpen) {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const offsets = [-1.7, 0, 1.7];
  const r = 1.15;
  for (const off of offsets) {
    const cx = x + fwdX * off;
    const cz = z + fwdZ * off;
    for (const ob of obstacles) {
      if (circleHitsObstacle(cx, cz, y, r, ob)) {
        return `obstacle (${ob.kind} at ${ob.x},${ob.z})`;
      }
    }
    if (boomGate && !gateOpen) {
      if (circleHitsObb(cx, cz, r, boomGate.x, boomGate.z, boomGate.w, 0.8, boomGate.yaw ?? 0)) {
        return `closed boomGate at (${boomGate.x},${boomGate.z})`;
      }
    }
  }
  return null;
}

function canReachBFS(level, start, goal, gateOpen) {
  const STEP = 1.5;
  const MIN = -44;
  const MAX = 44;
  const N = Math.floor((MAX - MIN) / STEP) + 1;
  const toGrid = (v) => clamp(Math.round((v - MIN) / STEP), 0, N - 1);
  const toWorld = (i) => MIN + i * STEP;
  const key = (ix, iz, iy) => `${ix},${iz},${iy}`;

  const syBucket = Math.round(start.y * 2);
  const sx = toGrid(start.x);
  const sz = toGrid(start.z);

  const visited = new Set([key(sx, sz, syBucket)]);
  const queue = [{ ix: sx, iz: sz, y: start.y }];

  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1]
  ];

  while (queue.length > 0) {
    const cur = queue.shift();
    const wx = toWorld(cur.ix);
    const wz = toWorld(cur.iz);
    if (Math.hypot(wx - goal.x, wz - goal.z) <= Math.max(2.6, goal.radius ?? 2.6) && Math.abs(cur.y - goal.y) <= 1.5) {
      return true;
    }

    for (const [dx, dz] of dirs) {
      const nix = cur.ix + dx;
      const niz = cur.iz + dz;
      if (nix < 0 || nix >= N || niz < 0 || niz >= N) continue;

      const nwx = toWorld(nix);
      const nwz = toWorld(niz);
      const g = getGroundInfo(level.surfaces, nwx, nwz, cur.y);
      if (level.venue === 'ferry_ship' && nwx > -1.2 && !g.onSurface) continue;
      if (cur.y > 1.2 && g.y < cur.y - 1.25) continue;

      const nyBucket = Math.round(g.y * 2);
      const k = key(nix, niz, nyBucket);
      if (visited.has(k)) continue;

      let blocked = false;
      for (const ob of level.obstacles) {
        if (circleHitsObstacle(nwx, nwz, g.y, 1.2, ob)) {
          blocked = true;
          break;
        }
      }
      if (!blocked && level.boomGate && !gateOpen) {
        const bg = level.boomGate;
        if (circleHitsObb(nwx, nwz, 1.2, bg.x, bg.z, bg.w, 0.8, bg.yaw ?? 0)) {
          blocked = true;
        }
      }
      if (blocked) continue;

      visited.add(k);
      queue.push({ ix: nix, iz: niz, y: g.y });
    }
  }
  return false;
}

const failures = [];
let passed = 0;

if (TRUCK_SIM_LEVELS.length !== 25) {
  failures.push(`Expected 25 levels, got ${TRUCK_SIM_LEVELS.length}`);
}

const seenIds = new Set();
const seenCodes = new Set();

for (let idx = 0; idx < TRUCK_SIM_LEVELS.length; idx++) {
  const lvl = TRUCK_SIM_LEVELS[idx];
  const errs = [];
  const expectedId = idx + 1;
  const expectedCode = `JOB-${String(expectedId).padStart(2, '0')}`;

  if (lvl.id !== expectedId) errs.push(`Expected id ${expectedId}, got ${lvl.id}`);
  if (lvl.code !== expectedCode) errs.push(`Expected code ${expectedCode}, got ${lvl.code}`);
  if (seenIds.has(lvl.id)) errs.push(`Duplicate id ${lvl.id}`);
  if (seenCodes.has(lvl.code)) errs.push(`Duplicate code ${lvl.code}`);
  seenIds.add(lvl.id);
  seenCodes.add(lvl.code);

  if (!VALID_VENUES.has(lvl.venue)) errs.push(`Invalid venue: ${lvl.venue}`);
  if (!VALID_WEATHER.has(lvl.weather)) errs.push(`Invalid weather: ${lvl.weather}`);
  if (!lvl.name || !lvl.instruction || !lvl.briefing) errs.push(`Missing text metadata`);
  if (lvl.parTime < 30 || lvl.reward < 100) errs.push(`Invalid parTime/reward`);

  // Bounds check
  const checkBounds = (label, x, z) => {
    if (Math.abs(x) > 44.5 || Math.abs(z) > 44.5) errs.push(`${label} (${x},${z}) out of playable bounds`);
  };
  const startY = lvl.startY ?? 0;
  checkBounds('startPos', lvl.startPos[0], lvl.startPos[1]);
  checkBounds('targetBay', lvl.targetBay.x, lvl.targetBay.z);

  // Start elevation check
  const startGround = getGroundInfo(lvl.surfaces, lvl.startPos[0], lvl.startPos[1], startY);
  if (Math.abs(startGround.y - startY) > 0.35) {
    errs.push(`startPos elevation mismatch: startY=${startY}, ground=${startGround.y.toFixed(2)}`);
  }

  // Start collision check
  const startHit = truckHullHitsAny(lvl.startPos[0], startY, lvl.startPos[1], lvl.startYaw, lvl.obstacles, lvl.boomGate, false);
  if (startHit) errs.push(`startPos collides with ${startHit}`);

  // Target bay elevation & clearance check
  const bayY = lvl.targetBay.y ?? 0;
  const bayGround = getGroundInfo(lvl.surfaces, lvl.targetBay.x, lvl.targetBay.z, bayY);
  if (Math.abs(bayGround.y - bayY) > 0.35) {
    errs.push(`targetBay elevation mismatch: bayY=${bayY}, ground=${bayGround.y.toFixed(2)}`);
  }

  if (lvl.hitchTrailer) {
    if (lvl.targetBay.length < 16) errs.push(`hitchTrailer level targetBay.length (${lvl.targetBay.length}) < 16`);
    const ht = lvl.hitchTrailer;
    checkBounds('hitchTrailer', ht.x, ht.z);
    const hitchDist = ht.length * 0.5 + 1.55;
    const pinX = ht.x + Math.sin(ht.yaw) * hitchDist;
    const pinZ = ht.z + Math.cos(ht.yaw) * hitchDist;
    checkBounds('hitchTrailer pin', pinX, pinZ);
    // Check tractor + trailer inside target bay
    const tractorX = lvl.targetBay.x + Math.sin(lvl.targetBay.yaw) * 4.5;
    const tractorZ = lvl.targetBay.z + Math.cos(lvl.targetBay.yaw) * 4.5;
    const bayHit = truckHullHitsAny(tractorX, bayY, tractorZ, lvl.targetBay.yaw, lvl.obstacles, null, true);
    if (bayHit) errs.push(`targetBay tractor position collides with ${bayHit}`);
  } else {
    const bayHit = truckHullHitsAny(lvl.targetBay.x, bayY, lvl.targetBay.z, lvl.targetBay.yaw, lvl.obstacles, null, true);
    if (bayHit) errs.push(`targetBay collides with ${bayHit}`);
  }

  // Boom gate check
  if (lvl.boomGate) {
    const cps = lvl.checkpoints || [];
    if (lvl.boomGate.opensAfterCheckpointIndex < 0 || lvl.boomGate.opensAfterCheckpointIndex >= cps.length) {
      errs.push(`boomGate opensAfterCheckpointIndex ${lvl.boomGate.opensAfterCheckpointIndex} out of range`);
    }
  }

  // Checkpoint elevation & bounds check
  for (let i = 0; i < (lvl.checkpoints || []).length; i++) {
    const cp = lvl.checkpoints[i];
    checkBounds(`checkpoint[${i}]`, cp.x, cp.z);
    const cy = cp.y ?? 0;
    const cg = getGroundInfo(lvl.surfaces, cp.x, cp.z, cy);
    if (Math.abs(cg.y - cy) > 0.35) {
      errs.push(`checkpoint[${i}] (${cp.label}) elevation mismatch: y=${cy}, ground=${cg.y.toFixed(2)}`);
    }
  }

  // Full sequential BFS reachability check!
  let curPos = { x: lvl.startPos[0], y: startY, z: lvl.startPos[1] };
  let gateOpen = !lvl.boomGate;

  if (lvl.hitchTrailer) {
    const ht = lvl.hitchTrailer;
    const hitchDist = ht.length * 0.5 + 1.55;
    const pinGoal = {
      x: ht.x + Math.sin(ht.yaw) * hitchDist,
      y: 0,
      z: ht.z + Math.cos(ht.yaw) * hitchDist,
      radius: 2.6
    };
    if (!canReachBFS(lvl, curPos, pinGoal, gateOpen)) {
      errs.push(`BFS cannot reach hitchTrailer coupler pin at (${pinGoal.x.toFixed(1)},${pinGoal.z.toFixed(1)})`);
    }
    curPos = { x: pinGoal.x, y: 0, z: pinGoal.z };
  }

  const cps = lvl.checkpoints || [];
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    const goal = { x: cp.x, y: cp.y ?? 0, z: cp.z, radius: Math.max(2.5, cp.radius * 0.8) };
    if (!canReachBFS(lvl, curPos, goal, gateOpen)) {
      errs.push(`BFS cannot reach checkpoint[${i}] "${cp.label}" at (${cp.x},${cp.z},y=${goal.y})`);
    }
    curPos = { x: cp.x, y: goal.y, z: cp.z };
    if (lvl.boomGate && lvl.boomGate.opensAfterCheckpointIndex === i) {
      gateOpen = true;
    }
  }

  const bayGoal = { x: lvl.targetBay.x, y: bayY, z: lvl.targetBay.z, radius: 2.6 };
  if (!canReachBFS(lvl, curPos, bayGoal, gateOpen)) {
    errs.push(`BFS cannot reach targetBay "${lvl.targetBay.label}" at (${bayGoal.x},${bayGoal.z},y=${bayY})`);
  }

  if (errs.length > 0) {
    failures.push(`${lvl.code} (${lvl.name}):\n  - ${errs.join('\n  - ')}`);
  } else {
    passed++;
  }
}

console.log(`VERIFIED ${passed}/${TRUCK_SIM_LEVELS.length} TRUCK SIMULATOR LEVELS (GEOMETRY + ELEVATION + CLEARANCE + BFS PATHFINDING).`);
if (failures.length > 0) {
  console.error('\nFAILURES:\n' + failures.join('\n\n'));
  process.exit(1);
}
