export type ViewMode = 'drive' | 'showcase' | 'exploded' | 'xray';
export type XRayStyle = 'glass' | 'wireframe';
export type CameraPreset = 'profile' | 'chase' | 'cinematic';
export type VehicleId = 'qt08' | 'titan' | 'valkyrie';

export interface UpgradeState {
  motor: number;      // 1..5
  suspension: number; // 1..5
  battery: number;    // 1..5
  boost: number;      // 1..5
}

export interface LiveryOption {
  id: string;
  name: string;
  bodyHex: string;
  chassisHex: string;
  accentHex: string;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  tag: string;
  cost: number;
  speedMult: number;
  torqueMult: number;
  batteryMult: number;
  boostMult: number;
  desc: string;
}

export interface LevelProgress {
  stars: number; // 0..3
  bestTime: number | null;
}

export interface SaveData {
  credits: number;
  bestDistance: number;
  totalDeliveries: number;
  liveryId: string;
  activeVehicle: VehicleId;
  unlockedVehicles: VehicleId[];
  upgrades: UpgradeState;
  levelProgress: Record<number, LevelProgress>;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'qt08',
    name: 'QT-08 Arctic 6×6',
    tag: 'EXPEDITION',
    cost: 0,
    speedMult: 1.0,
    torqueMult: 1.0,
    batteryMult: 1.0,
    boostMult: 1.0,
    desc: 'Balanced 6×6 cargo rig with coilover suspension'
  },
  {
    id: 'titan',
    name: 'Titan Snow-Tank',
    tag: 'HEAVY PLOW',
    cost: 300,
    speedMult: 0.94,
    torqueMult: 1.32,
    batteryMult: 1.28,
    boostMult: 1.05,
    desc: 'Armored polar crawler with front ice-plow & high torque'
  },
  {
    id: 'valkyrie',
    name: 'Valkyrie Hover-Buggy',
    tag: 'HIGH SPEED',
    cost: 550,
    speedMult: 1.34,
    torqueMult: 1.12,
    batteryMult: 0.95,
    boostMult: 1.42,
    desc: 'Ultra-fast aero scout with glowing plasma thrusters'
  }
];

export const LIVERIES: LiveryOption[] = [
  {
    id: 'arctic',
    name: 'QT-08 Arctic White',
    bodyHex: '#eef2f6',
    chassisHex: '#1b6fe5',
    accentHex: '#ff6420'
  },
  {
    id: 'rescue',
    name: 'Glacier Rescue',
    bodyHex: '#ff6824',
    chassisHex: '#1b2430',
    accentHex: '#ffd12e'
  },
  {
    id: 'obsidian',
    name: 'Stealth Obsidian',
    bodyHex: '#252c38',
    chassisHex: '#00a8e8',
    accentHex: '#ff6420'
  },
  {
    id: 'mint',
    name: 'Borealis Mint',
    bodyHex: '#d7f4ee',
    chassisHex: '#0f7b8a',
    accentHex: '#ff7034'
  },
  {
    id: 'mars',
    name: 'Mars Rover Sand',
    bodyHex: '#e6c59c',
    chassisHex: '#9e3824',
    accentHex: '#38e8ff'
  }
];

export const UPGRADE_CONFIG: Array<{
  key: keyof UpgradeState;
  label: string;
  desc: string;
  baseCost: number;
}> = [
  { key: 'motor', label: '6×6 Torque Drive', desc: 'Higher top speed & hill climb power', baseCost: 120 },
  { key: 'suspension', label: 'Coilover Suspension', desc: 'Smoother landings & rocky grip', baseCost: 110 },
  { key: 'battery', label: 'Arctic Cryo-Cell', desc: 'Larger battery & slower drain', baseCost: 130 },
  { key: 'boost', label: 'Plasma Turbo', desc: 'Longer & stronger snow boost', baseCost: 140 }
];
