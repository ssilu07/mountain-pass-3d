import type { MapId, RoadSample } from './terrainMapEngine';

export type MedalTier = 'gold' | 'silver' | 'bronze';
export type VehicleId = 'truck' | 'qt08' | 'thar' | 'gwagon' | 'porsche';
export type UpgradeKey = 'engine' | 'tires' | 'nitro';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  tag: string;
  unlockStars: number;
  unlockCredits: number;
  baseMaxSpeed: number;
  basePull: number;
  baseGrip: number;
  cargoSlots: number;
  desc: string;
}

export const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'truck',
    name: '6×6 Expedition Truck',
    tag: 'HEAVY CARGO',
    unlockStars: 0,
    unlockCredits: 0,
    baseMaxSpeed: 14.4,
    basePull: 7.6,
    baseGrip: 1.0,
    cargoSlots: 4,
    desc: 'Heavy 6-wheel hauler with 4 cargo slots & stable suspension.'
  },
  {
    id: 'qt08',
    name: 'QT-08 White Arctic 6×6',
    tag: 'ARCTIC 6×6',
    unlockStars: 0,
    unlockCredits: 0,
    baseMaxSpeed: 15.0,
    basePull: 8.2,
    baseGrip: 1.08,
    cargoSlots: 4,
    desc: 'White 6×6 Arctic Expedition rig with roof radar, coilovers & heavy cargo rack.'
  },
  {
    id: 'thar',
    name: 'Mahindra Thar 4×4',
    tag: 'OFF-ROAD KING',
    unlockStars: 3,
    unlockCredits: 220,
    baseMaxSpeed: 15.8,
    basePull: 8.8,
    baseGrip: 1.16,
    cargoSlots: 2,
    desc: 'Lifted 4×4 trail rig — agile on steep hairpins, sand & rocky climbs.'
  },
  {
    id: 'gwagon',
    name: 'Mercedes-AMG G63',
    tag: 'V8 LUXURY SUV',
    unlockStars: 6,
    unlockCredits: 450,
    baseMaxSpeed: 17.4,
    basePull: 9.8,
    baseGrip: 1.14,
    cargoSlots: 2,
    desc: 'Twin-turbo V8 torque monster with commanding road grip.'
  },
  {
    id: 'porsche',
    name: 'Porsche 911 GT3',
    tag: 'APEX ROCKET',
    unlockStars: 9,
    unlockCredits: 750,
    baseMaxSpeed: 19.8,
    basePull: 11.4,
    baseGrip: 1.28,
    cargoSlots: 1,
    desc: 'Track-bred aero coupe with blistering Nitro acceleration.'
  }
];

export const UPGRADE_META: Record<
  UpgradeKey,
  { name: string; desc: string; costs: [number, number] }
> = {
  engine: {
    name: 'Diesel / V8 Engine',
    desc: '+12% torque & +8% top speed per level',
    costs: [120, 260]
  },
  tires: {
    name: 'All-Terrain Grip Tires',
    desc: '+15% cornering & ice/wet traction per level',
    costs: [100, 220]
  },
  nitro: {
    name: 'Twin-Stage Nitro',
    desc: '+20% Nitro thrust & slower fuel burn per level',
    costs: [110, 240]
  }
};

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_summit', title: 'Summit Pioneer', desc: 'Reach the summit on any map', icon: '🏔️' },
  { id: 'gold_rush', title: 'Gold Standard', desc: 'Earn a Gold Medal on any pass', icon: '🥇' },
  { id: 'clean_driver', title: 'Zero-Scrape Master', desc: 'Finish a run with 0 wall scrapes', icon: '✨' },
  { id: 'cargo_guardian', title: 'Cargo Guardian', desc: 'Deliver 100% cargo intact', icon: '📦' },
  { id: 'speed_demon', title: 'Speed Demon', desc: 'Reach 75+ km/h during a climb', icon: '⚡' },
  { id: 'star_collector', title: 'Star Collector', desc: 'Collect 9 or more total Stars', icon: '🌟' }
];

export interface MapRecord {
  bestTimeSec: number;
  bestStars: number;
  bestMedal: MedalTier;
  bestCargoPct: number;
}

export interface CareerStats {
  totalRuns: number;
  totalGold: number;
  totalSilver: number;
  totalBronze: number;
  cleanRuns: number;
  maxSpeedKmh: number;
}

export interface CareerSave {
  records: Partial<Record<MapId, MapRecord>>;
  credits: number;
  activeVehicle: VehicleId;
  unlockedVehicles: VehicleId[];
  upgrades: Record<UpgradeKey, number>;
  stats: CareerStats;
  unlockedAchievements: string[];
}

export type ProgressionStore = Partial<Record<MapId, MapRecord>>;

const V1_KEY = 'mountain_pass_3d_records_v1';
const V2_KEY = 'mountain_pass_3d_career_v2';

function defaultCareer(): CareerSave {
  let migratedRecords: ProgressionStore = {};
  try {
    const rawV1 = localStorage.getItem(V1_KEY);
    if (rawV1) migratedRecords = JSON.parse(rawV1) as ProgressionStore;
  } catch {
    // ignore
  }
  const initialStars = getTotalStars(migratedRecords);
  const unlocked: VehicleId[] = ['truck'];
  VEHICLE_SPECS.forEach((v) => {
    if (v.id !== 'truck' && initialStars >= v.unlockStars) unlocked.push(v.id);
  });

  return {
    records: migratedRecords,
    credits: 120 + initialStars * 40,
    activeVehicle: 'truck',
    unlockedVehicles: unlocked,
    upgrades: { engine: 1, tires: 1, nitro: 1 },
    stats: {
      totalRuns: Object.keys(migratedRecords).length,
      totalGold: Object.values(migratedRecords).filter((r) => r?.bestMedal === 'gold').length,
      totalSilver: Object.values(migratedRecords).filter((r) => r?.bestMedal === 'silver').length,
      totalBronze: Object.values(migratedRecords).filter((r) => r?.bestMedal === 'bronze').length,
      cleanRuns: 0,
      maxSpeedKmh: 0
    },
    unlockedAchievements: initialStars > 0 ? ['first_summit'] : []
  };
}

export function loadCareer(): CareerSave {
  try {
    const raw = localStorage.getItem(V2_KEY);
    if (!raw) return defaultCareer();
    const parsed = JSON.parse(raw) as Partial<CareerSave>;
    const base = defaultCareer();
    return {
      records: parsed.records ?? base.records,
      credits: typeof parsed.credits === 'number' ? parsed.credits : base.credits,
      activeVehicle: parsed.activeVehicle ?? 'truck',
      unlockedVehicles: Array.from(
        new Set<VehicleId>([
          ...(Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
            ? parsed.unlockedVehicles
            : (['truck'] as VehicleId[])),
          'qt08'
        ])
      ),
      upgrades: {
        engine: parsed.upgrades?.engine ?? 1,
        tires: parsed.upgrades?.tires ?? 1,
        nitro: parsed.upgrades?.nitro ?? 1
      },
      stats: {
        totalRuns: parsed.stats?.totalRuns ?? 0,
        totalGold: parsed.stats?.totalGold ?? 0,
        totalSilver: parsed.stats?.totalSilver ?? 0,
        totalBronze: parsed.stats?.totalBronze ?? 0,
        cleanRuns: parsed.stats?.cleanRuns ?? 0,
        maxSpeedKmh: parsed.stats?.maxSpeedKmh ?? 0
      },
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : []
    };
  } catch {
    return defaultCareer();
  }
}

export function saveCareer(career: CareerSave): void {
  try {
    localStorage.setItem(V2_KEY, JSON.stringify(career));
  } catch {
    // ignore storage quota errors
  }
}

export function computeRouteTargets(roadSamples: RoadSample[]): {
  lengthMeters: number;
  goldSec: number;
  silverSec: number;
} {
  let len = 0;
  for (let i = 1; i < roadSamples.length; i++) {
    len += roadSamples[i].pt.distanceTo(roadSamples[i - 1].pt);
  }
  const goldSec = Math.max(24, Math.round(len / 7.2));
  const silverSec = Math.max(goldSec + 12, Math.round(len / 5.0));
  return { lengthMeters: Math.round(len), goldSec, silverSec };
}

export function evaluateRunResult(params: {
  timeSec: number;
  goldSec: number;
  silverSec: number;
  intactCount: number;
  totalCount: number;
  stabilityPct: number;
  scrapes: number;
}): {
  stars: number;
  medal: MedalTier;
} {
  const { timeSec, goldSec, silverSec, intactCount, totalCount, stabilityPct } = params;
  const allCargo = intactCount >= totalCount;
  const mostlyCargo = intactCount >= Math.max(1, totalCount - 1);

  let stars = 1;
  if (allCargo && stabilityPct >= 65) stars += 1;
  else if (mostlyCargo && timeSec <= silverSec) stars += 1;

  if (timeSec <= goldSec && allCargo) {
    stars = 3;
  } else if (timeSec <= silverSec && allCargo && stabilityPct >= 85) {
    stars = Math.max(stars, 3);
  }

  let medal: MedalTier = 'bronze';
  if (timeSec <= goldSec && allCargo) {
    medal = 'gold';
  } else if (timeSec <= silverSec && mostlyCargo) {
    medal = 'silver';
  }

  return { stars, medal };
}

export function recordCompletedRun(
  career: CareerSave,
  mapId: MapId,
  run: {
    timeSec: number;
    stars: number;
    medal: MedalTier;
    cargoPct: number;
    intactCount: number;
    totalCount: number;
    scrapes: number;
    cleanStreak: number;
    topSpeedKmh: number;
  }
): {
  career: CareerSave;
  isNewBest: boolean;
  creditsEarned: number;
  newlyUnlockedVehicles: VehicleSpec[];
  newlyUnlockedAchievements: AchievementDef[];
} {
  const prev = career.records[mapId];
  const medalRank: Record<MedalTier, number> = { bronze: 1, silver: 2, gold: 3 };

  let isNewBest = false;
  if (!prev) {
    isNewBest = true;
    career.records[mapId] = {
      bestTimeSec: run.timeSec,
      bestStars: run.stars,
      bestMedal: run.medal,
      bestCargoPct: run.cargoPct
    };
  } else {
    if (run.timeSec < prev.bestTimeSec || run.stars > prev.bestStars) {
      isNewBest = true;
    }
    career.records[mapId] = {
      bestTimeSec: Math.min(prev.bestTimeSec, run.timeSec),
      bestStars: Math.max(prev.bestStars, run.stars),
      bestMedal: medalRank[run.medal] >= medalRank[prev.bestMedal] ? run.medal : prev.bestMedal,
      bestCargoPct: Math.max(prev.bestCargoPct, run.cargoPct)
    };
  }

  // Reward credits based on Medal, Clean Sectors, Cargo & New Record
  const baseReward = run.medal === 'gold' ? 180 : run.medal === 'silver' ? 110 : 65;
  const cleanBonus = run.cleanStreak * 25;
  const cargoBonus = run.intactCount === run.totalCount ? 40 : 0;
  const recordBonus = isNewBest ? 50 : 0;
  const creditsEarned = baseReward + cleanBonus + cargoBonus + recordBonus;
  career.credits += creditsEarned;

  // Update Career Stats
  career.stats.totalRuns += 1;
  if (run.medal === 'gold') career.stats.totalGold += 1;
  else if (run.medal === 'silver') career.stats.totalSilver += 1;
  else career.stats.totalBronze += 1;
  if (run.scrapes === 0) career.stats.cleanRuns += 1;
  if (run.topSpeedKmh > career.stats.maxSpeedKmh) career.stats.maxSpeedKmh = run.topSpeedKmh;

  // Auto-unlock vehicles whenever Total Stars hits threshold!
  const totalStars = getTotalStars(career.records);
  const newlyUnlockedVehicles: VehicleSpec[] = [];
  VEHICLE_SPECS.forEach((spec) => {
    if (!career.unlockedVehicles.includes(spec.id) && totalStars >= spec.unlockStars) {
      career.unlockedVehicles.push(spec.id);
      newlyUnlockedVehicles.push(spec);
    }
  });

  // Check Achievements
  const newlyUnlockedAchievements: AchievementDef[] = [];
  const grantAch = (id: string) => {
    if (!career.unlockedAchievements.includes(id)) {
      career.unlockedAchievements.push(id);
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) newlyUnlockedAchievements.push(def);
    }
  };
  grantAch('first_summit');
  if (run.medal === 'gold') grantAch('gold_rush');
  if (run.scrapes === 0) grantAch('clean_driver');
  if (run.intactCount === run.totalCount && run.cargoPct >= 95) grantAch('cargo_guardian');
  if (run.topSpeedKmh >= 75) grantAch('speed_demon');
  if (totalStars >= 9) grantAch('star_collector');

  saveCareer(career);
  return {
    career,
    isNewBest,
    creditsEarned,
    newlyUnlockedVehicles,
    newlyUnlockedAchievements
  };
}

export function getTotalStars(store: ProgressionStore): number {
  return Object.values(store).reduce((sum, rec) => sum + (rec?.bestStars ?? 0), 0);
}

export function getVehicleSpec(id: VehicleId): VehicleSpec {
  return VEHICLE_SPECS.find((v) => v.id === id) ?? VEHICLE_SPECS[0];
}
