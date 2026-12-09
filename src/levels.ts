import type { AtmospherePreset } from './atmosphere';

export type BiomeId = 'alpine' | 'himalaya' | 'volcanic' | 'canyon' | 'aurora';
export type RidgeStyle = 'valley' | 'narrow_peak' | 'canyon_gorge';
export type MissionType =
  | 'shakedown'
  | 'bridge'
  | 'deep_snow'
  | 'fragile'
  | 'ice'
  | 'rescue'
  | 'relay'
  | 'courier'
  | 'avalanche'
  | 'finale';

export interface BridgeDef {
  zStart: number;
  zEnd: number;
  width: number;
}

export interface ZoneDef {
  zStart: number;
  zEnd: number;
  offsetX: number;
  width: number;
  type: 'deep_snow' | 'black_ice';
}

export interface BoulderDef {
  z: number;
  offsetX: number;
  radius: number;
}

export interface RockslideDef {
  z: number;
  fromSide: -1 | 1;
  rockCount: number;
}

export interface ThinIceSpanDef {
  zStart: number;
  zEnd: number;
  width: number;
}

export interface BiomeConfig {
  id: BiomeId;
  regionNum: number;
  title: string;
  subtitle: string;
  chapterRange: [number, number];
  ridgeStyle: RidgeStyle;
  snowColor: number;
  shadowColor: number;
  cliffColor: number;
  roadColor: number;
  waterDeep: number;
  waterShallow: number;
  waterFoam: number;
  skyBg: number;
  sunColor: number;
  fogDensity: number;
  accentHex: string;
}

export interface LevelDefinition {
  id: number; // 1..50
  region: number; // 1..5
  biome: BiomeId;
  ridgeStyle: RidgeStyle;
  ridgeWidth: number; // Half-width of driveable ridge in narrow_peak mode
  code: string; // CH-01 .. CH-50
  name: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'EXTREME';
  type: MissionType;
  atmosphere: AtmospherePreset;
  goalZ: number;
  parTime: number;
  rewardCredits: number;
  objectiveText: string;
  briefing: string;
  checkpointsZ: number[];
  courierPickupZ?: number;
  hasAvalanche?: boolean;
  fragileCargo?: boolean;
  rescueRoverZ?: number;
  bridges: BridgeDef[];
  zones: ZoneDef[];
  boulders: BoulderDef[];
  rockslides: RockslideDef[];
  thinIceSpans: ThinIceSpanDef[];
}

export const BIOMES: Record<BiomeId, BiomeConfig> = {
  alpine: {
    id: 'alpine',
    regionNum: 1,
    title: 'ALPINE FROST VALLEY',
    subtitle: 'Ch. 1–10 • Glacial Rivers & Snow Passes',
    chapterRange: [1, 10],
    ridgeStyle: 'valley',
    snowColor: 0xe6eef6,
    shadowColor: 0x9bb7d0,
    cliffColor: 0x3a4656,
    roadColor: 0xb8c5d4,
    waterDeep: 0x093b5c,
    waterShallow: 0x1cb2d6,
    waterFoam: 0xe6f8ff,
    skyBg: 0xb8cfe6,
    sunColor: 0xfff9f0,
    fogDensity: 0.0064,
    accentHex: '#38e8ff'
  },
  himalaya: {
    id: 'himalaya',
    regionNum: 2,
    title: 'HIMALAYAN CLIFF PEAKS',
    subtitle: 'Ch. 11–20 • Razor-Thin Peak Ridges & Couriers',
    chapterRange: [11, 20],
    ridgeStyle: 'narrow_peak',
    snowColor: 0xf2eee6,
    shadowColor: 0x8b95a6,
    cliffColor: 0x4b443d,
    roadColor: 0x9e8c76,
    waterDeep: 0x0d4f6b,
    waterShallow: 0x35b8d4,
    waterFoam: 0xf2fbff,
    skyBg: 0xc9d7e8,
    sunColor: 0xffe6bd,
    fogDensity: 0.0052,
    accentHex: '#ffb830'
  },
  volcanic: {
    id: 'volcanic',
    regionNum: 3,
    title: 'VOLCANIC ASH PASS',
    subtitle: 'Ch. 21–30 • Obsidian Ridges & Molten Chasms',
    chapterRange: [21, 30],
    ridgeStyle: 'narrow_peak',
    snowColor: 0x454952,
    shadowColor: 0x262930,
    cliffColor: 0x1b1d22,
    roadColor: 0x5c5754,
    waterDeep: 0x991f00,
    waterShallow: 0xff5a14,
    waterFoam: 0xffd24d,
    skyBg: 0x362426,
    sunColor: 0xff8a4c,
    fogDensity: 0.0072,
    accentHex: '#ff5e2b'
  },
  canyon: {
    id: 'canyon',
    regionNum: 4,
    title: 'RED CANYON MESA',
    subtitle: 'Ch. 31–40 • Sandstone Cliffs & Gorge Bridges',
    chapterRange: [31, 40],
    ridgeStyle: 'canyon_gorge',
    snowColor: 0xd99668,
    shadowColor: 0x8c4d32,
    cliffColor: 0x6e311d,
    roadColor: 0xc28a5e,
    waterDeep: 0x1a5e6b,
    waterShallow: 0x3ba8b0,
    waterFoam: 0xf5e6d3,
    skyBg: 0xdba076,
    sunColor: 0xffcf8c,
    fogDensity: 0.0058,
    accentHex: '#ff8a3d'
  },
  aurora: {
    id: 'aurora',
    regionNum: 5,
    title: 'POLAR AURORA SUMMIT',
    subtitle: 'Ch. 41–50 • Extreme Night Peaks & Avalanches',
    chapterRange: [41, 50],
    ridgeStyle: 'narrow_peak',
    snowColor: 0xd5e4f5,
    shadowColor: 0x4b6a8c,
    cliffColor: 0x1d2b3d,
    roadColor: 0x8ea8c4,
    waterDeep: 0x062845,
    waterShallow: 0x14d4c8,
    waterFoam: 0xc2fff8,
    skyBg: 0x0b1628,
    sunColor: 0x70c4ff,
    fogDensity: 0.0085,
    accentHex: '#22e58b'
  }
};

export const BIOME_LIST: BiomeConfig[] = [
  BIOMES.alpine,
  BIOMES.himalaya,
  BIOMES.volcanic,
  BIOMES.canyon,
  BIOMES.aurora
];

const CHAPTER_TITLES: Record<BiomeId, string[]> = {
  alpine: [
    'Base Camp Shakedown',
    'Glacier River Crossing',
    'Deep Snow Supply Run',
    'Pine Valley Courier',
    'Fragile Cryo-Core',
    'Frozen Lake Drift',
    'Stranded Rover Rescue',
    'Twin Bridge Relay',
    'Alpine Storm Run',
    'Frost Valley Finale'
  ],
  himalaya: [
    'Knife-Edge Peak Ascent',
    'Sherpa Courier Express',
    'Skybridge Over Abyss',
    'Cliff-Edge Cryo Haul',
    'Wind-Swept Ridge Pass',
    'High-Altitude Rover Tow',
    'Prayer Flag Relay',
    'Razor Spine Crossing',
    'Himalayan Avalanche Run',
    'Everest Base Extraction'
  ],
  volcanic: [
    'Obsidian Ridge Entry',
    'Magma Chasm Bridge',
    'Ash Drift Courier',
    'Caldera Core Delivery',
    'Basalt Slalom Pass',
    'Thermal Rover Rescue',
    'Ember Spire Relay',
    'Molten Gorge Crossing',
    'Pyroclastic Storm Escape',
    'Volcano Rim Finale'
  ],
  canyon: [
    'Mesa Ridge Trail',
    'Red Gorge Skybridge',
    'Canyon Express Courier',
    'Sandstone Fragile Haul',
    'Dust Bowl Drift Pass',
    'Canyon Floor Rover Tow',
    'Sunburst Relay Circuit',
    'Twin Mesa Bridges',
    'Canyon Storm Chase',
    'Grand Gorge Extraction'
  ],
  aurora: [
    'Polar Night Ridge',
    'Emerald Ice Crossing',
    'Cryo-Express Courier',
    'Sub-Zero Core Delivery',
    'Glacier Mirror Drift',
    'Midnight Rover Rescue',
    'Aurora Crown Relay',
    'Triple Crevasse Gauntlet',
    'Blizzard Avalanche Chase',
    'Polar Summit Grand Finale'
  ]
};

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function build50Chapters(): LevelDefinition[] {
  const out: LevelDefinition[] = [];
  const biomeOrder: BiomeId[] = ['alpine', 'himalaya', 'volcanic', 'canyon', 'aurora'];

  for (let i = 0; i < 50; i++) {
    const id = i + 1;
    const regionIdx = Math.floor(i / 10); // 0..4
    const subIdx = i % 10; // 0..9 within region
    const biomeId = biomeOrder[regionIdx];
    const biome = BIOMES[biomeId];

    const code = `CH-${String(id).padStart(2, '0')}`;
    const name = CHAPTER_TITLES[biomeId][subIdx];

    // Escalating distance & difficulty curve across all 50 chapters
    const goalZ = 280 + regionIdx * 45 + subIdx * 32;
    const difficulty: LevelDefinition['difficulty'] =
      id <= 10 ? (subIdx < 5 ? 'EASY' : 'MEDIUM') :
      id <= 25 ? (subIdx < 6 ? 'MEDIUM' : 'HARD') :
      id <= 40 ? (subIdx < 5 ? 'HARD' : 'EXTREME') :
      'EXTREME';

    // Narrow mountain peak ridge width tightens as you climb regions!
    const ridgeWidth =
      biome.ridgeStyle === 'valley'
        ? 22
        : Math.max(6.2, 8.6 - regionIdx * 0.45 - subIdx * 0.12);

    // Distinct mission archetype per sub-index (0..9) so no two consecutive chapters feel identical!
    const typeMap: MissionType[] = [
      'shakedown',
      'bridge',
      'courier',
      'fragile',
      'ice',
      'rescue',
      'relay',
      'bridge',
      'avalanche',
      'finale'
    ];
    const type = id === 3 ? 'deep_snow' : typeMap[subIdx];

    const atmosphere: AtmospherePreset =
      biomeId === 'aurora'
        ? 'aurora'
        : biomeId === 'volcanic' || biomeId === 'canyon'
        ? 'sunset'
        : subIdx % 3 === 2
        ? 'sunset'
        : 'morning';

    const hasAvalanche = type === 'avalanche' || type === 'finale';
    const fragileCargo = type === 'fragile' || type === 'finale';
    const courierPickupZ = type === 'courier' ? Math.round(goalZ * 0.36) : undefined;
    const rescueRoverZ = type === 'rescue' ? Math.round(goalZ * 0.34) : undefined;

    // 2 to 3 Checkpoints evenly spaced
    const cpCount = goalZ > 480 ? 3 : 2;
    const checkpointsZ: number[] = [];
    for (let c = 1; c <= cpCount; c++) {
      checkpointsZ.push(Math.round((goalZ * c) / (cpCount + 1)));
    }

    // Bridges placed cleanly away from checkpoints, pickup depots, and start/end
    const bridges: BridgeDef[] = [];
    const bridgeCount = type === 'shakedown' && id === 1 ? 0 : subIdx >= 7 || type === 'finale' ? 2 : 1;
    for (let b = 0; b < bridgeCount; b++) {
      const zStart = Math.round(goalZ * (bridgeCount === 1 ? 0.56 : b === 0 ? 0.28 : 0.68));
      const zEnd = zStart + 32;
      const width = Math.max(4.8, 7.0 - regionIdx * 0.35 - (b * 0.2));
      bridges.push({ zStart, zEnd, width });
    }

    // Hazard Zones (Deep Snow / Black Ice)
    const zones: ZoneDef[] = [];
    if (type === 'deep_snow' || type === 'rescue' || type === 'finale' || (regionIdx >= 2 && subIdx % 2 === 1)) {
      const zs = Math.round(goalZ * 0.44);
      if (!bridges.some((br) => zs < br.zEnd + 10 && zs + 38 > br.zStart - 10)) {
        zones.push({ zStart: zs, zEnd: zs + 38, offsetX: 0, width: Math.min(16, ridgeWidth * 1.8), type: 'deep_snow' });
      }
    }
    if (type === 'ice' || type === 'relay' || type === 'avalanche' || type === 'finale') {
      const zs = Math.round(goalZ * 0.22);
      if (!bridges.some((br) => zs < br.zEnd + 10 && zs + 42 > br.zStart - 10)) {
        zones.push({ zStart: zs, zEnd: zs + 42, offsetX: 0, width: Math.min(16, ridgeWidth * 1.8), type: 'black_ice' });
      }
    }

    // Sculpted Boulders placed safely inside ridge & away from bridges/checkpoints/goal
    const boulders: BoulderDef[] = [];
    const boulderCount = 4 + Math.min(6, Math.floor(id / 7) + (subIdx % 3));
    const maxOffset = Math.max(2.2, Math.min(4.2, ridgeWidth * 0.48));

    // Cracking Thin Ice Crossings (1 in Ch.1-20, up to 2 in higher chapters, placed away from bridges & checkpoints!)
    const thinIceSpans: ThinIceSpanDef[] = [];
    const iceCandidates = id === 1 ? [0.5] : subIdx >= 5 || regionIdx >= 2 ? [0.39, 0.78] : [0.42];
    for (const frac of iceCandidates) {
      const izStart = Math.round(goalZ * frac);
      const izEnd = izStart + 28;
      const overlapsBridge = bridges.some((br) => izStart < br.zEnd + 16 && izEnd > br.zStart - 16);
      const overlapsCp = checkpointsZ.some((cz) => cz >= izStart - 10 && cz <= izEnd + 10);
      const overlapsSpecial =
        (courierPickupZ ? courierPickupZ >= izStart - 12 && courierPickupZ <= izEnd + 12 : false) ||
        (rescueRoverZ ? rescueRoverZ >= izStart - 12 && rescueRoverZ <= izEnd + 12 : false);
      if (!overlapsBridge && !overlapsCp && !overlapsSpecial && izEnd < goalZ - 32) {
        thinIceSpans.push({
          zStart: izStart,
          zEnd: izEnd,
          width: Math.max(6.2, Math.min(9.0, ridgeWidth * 0.92))
        });
      }
    }

    // Live Rockslide Zones (1–3 active landslide corridors per chapter!)
    const rockslides: RockslideDef[] = [];
    const slideFracs = regionIdx === 0 && subIdx < 4 ? [0.26] : regionIdx <= 2 ? [0.24, 0.64] : [0.2, 0.52, 0.8];
    slideFracs.forEach((frac, sIdx) => {
      const rz = Math.round(goalZ * frac);
      const nearBridge = bridges.some((br) => rz >= br.zStart - 14 && rz <= br.zEnd + 14);
      const nearIce = thinIceSpans.some((ic) => rz >= ic.zStart - 12 && rz <= ic.zEnd + 12);
      if (!nearBridge && !nearIce && rz > 45 && rz < goalZ - 40) {
        rockslides.push({
          z: rz,
          fromSide: (id + sIdx) % 2 === 0 ? 1 : -1,
          rockCount: Math.min(5, 3 + Math.floor(regionIdx / 2) + (subIdx >= 6 ? 1 : 0))
        });
      }
    });

    for (let k = 0; k < boulderCount; k++) {
      const bz = Math.round(48 + ((goalZ - 90) * (k + 0.5)) / boulderCount);
      const nearBridge = bridges.some((br) => bz >= br.zStart - 14 && bz <= br.zEnd + 14);
      const nearIce = thinIceSpans.some((ic) => bz >= ic.zStart - 12 && bz <= ic.zEnd + 12);
      const nearCp = checkpointsZ.some((cz) => Math.abs(bz - cz) < 12);
      const nearCourier = courierPickupZ ? Math.abs(bz - courierPickupZ) < 14 : false;
      const nearRover = rescueRoverZ ? Math.abs(bz - rescueRoverZ) < 14 : false;
      if (nearBridge || nearIce || nearCp || nearCourier || nearRover) continue;

      const r = seededRand(id * 100 + k * 13);
      const side = k % 2 === 0 ? -1 : 1;
      const offsetX = side * (1.8 + r * (maxOffset - 1.5));
      boulders.push({ z: bz, offsetX, radius: 1.45 + r * 0.4 });
    }

    // Clear objective & briefing copy
    let objectiveText = 'REACH THE SUMMIT OUTPOST VIA CHECKPOINTS';
    let briefing = `Navigate the ${biome.title.toLowerCase()} mountain pass and deliver supplies to the summit station.`;
    if (type === 'courier') {
      objectiveText = `PICK UP COURIER CARGO AT ${courierPickupZ}m & DELIVER TO SUMMIT`;
      briefing = `Drive carefully along the narrow mountain peak to the Courier Depot at ${courierPickupZ}m, load the urgent parcel, and haul it to the summit!`;
    } else if (type === 'rescue') {
      objectiveText = `HOOK STRANDED ROVER [E] AT ${rescueRoverZ}m & TOW TO BASE`;
      briefing = `Scout Rover R-04 is stranded on the peak at ${rescueRoverZ}m. Hook it with [E] and tow it safely to the summit base!`;
    } else if (type === 'fragile') {
      objectiveText = 'DELIVER FRAGILE CRYO-CORE (KEEP INTEGRITY > 0%)';
      briefing = `Haul an unstable Cryo-Core across ${biome.title.toLowerCase()}. Avoid boulders and rough landings to protect integrity!`;
    } else if (type === 'avalanche') {
      objectiveText = 'OUTRUN THE ROLLING AVALANCHE TO SUMMIT SHELTER!';
      briefing = `A massive storm wall is closing fast behind you! Use Boost [Shift] and Winch [E] to escape!`;
    } else if (type === 'finale') {
      objectiveText = `REGION ${regionIdx + 1} BOSS: FRAGILE CORE + AVALANCHE + BRIDGES!`;
      briefing = `Master every hazard of ${biome.title} in this extreme summit extraction finale!`;
    } else if (type === 'bridge') {
      objectiveText = 'CROSS THE NARROW CLIFF BRIDGES TO SUMMIT OUTPOST';
      briefing = `Align early on the radar minimap to cross the narrow timber-steel skybridges spanning the canyon chasm.`;
    } else if (type === 'deep_snow') {
      objectiveText = 'ENGAGE DIFF-LOCK [SPACE] THROUGH DEEP SNOW BOGS';
      briefing = `Thick mountain drifts will stall standard drive. Use 6×6 Diff-Lock [Space] or Winch [E] to power through.`;
    } else if (type === 'ice') {
      objectiveText = 'CONTROL YOUR DRIFT ACROSS SLIPPERY BLACK ICE';
      briefing = `Glazed ice sheets coat the ridge. Feather throttle and counter-steer cleanly to stay on the mountain road!`;
    } else if (type === 'relay') {
      objectiveText = `ACTIVATE ALL ${checkpointsZ.length} PEAK RELAY GATES`;
      briefing = `Pass through every glowing mountain relay gate along the ridge to restore summit communications.`;
    }

    const parTime = Math.round(goalZ / 6.8 + (hasAvalanche ? -4 : 6) + (type === 'rescue' ? 10 : 0));
    const rewardCredits = 140 + regionIdx * 65 + subIdx * 28 + (type === 'finale' ? 160 : 0);

    out.push({
      id,
      region: regionIdx + 1,
      biome: biomeId,
      ridgeStyle: biome.ridgeStyle,
      ridgeWidth,
      code,
      name,
      difficulty,
      type,
      atmosphere,
      goalZ,
      parTime,
      rewardCredits,
      objectiveText,
      briefing,
      checkpointsZ,
      courierPickupZ,
      hasAvalanche,
      fragileCargo,
      rescueRoverZ,
      bridges,
      zones,
      boulders,
      rockslides,
      thinIceSpans
    });
  }

  return out;
}

export const LEVELS: LevelDefinition[] = build50Chapters();
