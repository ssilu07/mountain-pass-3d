import * as THREE from 'three';
import {
  createGlacialWaterMaterial,
  createRealisticStoneMaterials,
  createSculptedBoulderCluster,
  createSnowSurfaceBump,
  createSnowyPineTree
} from './glacierAssets';
import { BIOMES, BiomeConfig, LevelDefinition } from './levels';

let activeBiome: BiomeConfig = BIOMES.alpine;
let activeRidgeWidth = 22;

export function setActiveTerrainBiome(biome: BiomeConfig, ridgeWidth: number): void {
  activeBiome = biome;
  activeRidgeWidth = ridgeWidth;
}

export function getActiveTerrainBiome(): BiomeConfig {
  return activeBiome;
}

export interface CollectibleItem {
  id: number;
  type: 'energy' | 'cargo';
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
}

export interface OutpostData {
  index: number;
  name: string;
  position: THREE.Vector3;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
  reached: boolean;
}

const OUTPOST_NAMES = [
  'ALPHA STATION',
  'GLACIER RIDGE',
  'BOREALIS LAB',
  'CRYO VAULT',
  'FROST SUMMIT',
  'POLAR RELAY',
  'VORTEX BASE',
  'AURORA CORE'
];

export const OUTPOST_SPACING = 260;

export function getTrailCenterX(z: number): number {
  return Math.sin(z * 0.011) * 26 + Math.cos(z * 0.0045) * 18;
}

export function getTerrainHeight(x: number, z: number): number {
  const trailX = getTrailCenterX(z);
  const distFromTrail = Math.abs(x - trailX);

  // Rolling elevation climb along the mountain pass
  const hills =
    Math.sin(z * 0.032) * 3.4 +
    Math.cos(z * 0.071 + 0.6) * 1.45 +
    Math.sin(x * 0.055 + z * 0.025) * 0.9;

  let sideProfile = 0;
  if (activeBiome.ridgeStyle === 'narrow_peak') {
    // RAZOR-THIN MOUNTAIN PEAK RIDGE: high elevation road with sheer cliff drop-offs on BOTH sides!
    const cliffDrop = THREE.MathUtils.smoothstep(distFromTrail, activeRidgeWidth * 0.85, activeRidgeWidth + 14);
    const farPeaks = THREE.MathUtils.smoothstep(distFromTrail, activeRidgeWidth + 24, activeRidgeWidth + 62);
    const ruggedDistant =
      Math.abs(Math.sin(x * 0.048 + z * 0.03)) * 28 + Math.cos(z * 0.022 - x * 0.035) * 10;
    sideProfile = 14 - cliffDrop * 26 + farPeaks * ruggedDistant;
  } else if (activeBiome.ridgeStyle === 'canyon_gorge') {
    // RED CANYON MESA: Elevated flat-topped sandstone plateau dropping into stepped canyon gorge!
    const gorgeDrop = THREE.MathUtils.smoothstep(distFromTrail, activeRidgeWidth * 0.9, activeRidgeWidth + 10);
    const farMesa = THREE.MathUtils.smoothstep(distFromTrail, activeRidgeWidth + 26, activeRidgeWidth + 46);
    sideProfile = 12 - gorgeDrop * 22 + farMesa * 20;
  } else {
    // ALPINE VALLEY: Wide snow valley flanked by towering rocky mountain peaks
    const flankFactor = THREE.MathUtils.smoothstep(distFromTrail, 14, 72);
    sideProfile =
      flankFactor *
      (16 +
        Math.abs(Math.sin(x * 0.042 + z * 0.028)) * 22 +
        Math.cos(z * 0.019 - x * 0.03) * 8);
  }

  const bumps = Math.sin(x * 0.24) * Math.cos(z * 0.28) * 0.24;

  // Flatten slightly around spawn & outpost pads
  const distToSpawn = Math.hypot(x - getTrailCenterX(0), z);
  const spawnFlat = 1 - THREE.MathUtils.smoothstep(distToSpawn, 6, 18);

  const rawH = hills + sideProfile + bumps * (1 - spawnFlat);
  const baseSpawnH = activeBiome.ridgeStyle === 'valley' ? 0.5 : 14.2;

  if (spawnFlat > 0.01) {
    return THREE.MathUtils.lerp(rawH, baseSpawnH, spawnFlat * 0.85);
  }
  return rawH;
}

export function getTerrainNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.6;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  out.set(hL - hR, 2 * eps, hD - hU).normalize();
  return out;
}

export class ArcticWorld {
  public readonly group = new THREE.Group();
  public readonly collectibles: CollectibleItem[] = [];
  public readonly outposts: OutpostData[] = [];
  public readonly winchAnchors: THREE.Vector3[] = [];

  private terrainMesh: THREE.Mesh;
  private terrainGeo: THREE.PlaneGeometry;
  private terrainSize = 260;
  private terrainSegs = 96;
  private lastSnapX = Number.NaN;
  private lastSnapZ = Number.NaN;

  private propsGroup = new THREE.Group();
  private spawnedUntilZ = 20;
  private nextCollectibleId = 1;
  private activeLevel: LevelDefinition | null = null;

  // Reusable realistic materials
  private rockMat: THREE.MeshStandardMaterial;
  private snowCapMat: THREE.MeshStandardMaterial;
  private waterTimeUniform = { value: 0 };
  private waterMat: THREE.ShaderMaterial;
  private poleMat = new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.5 });
  private poleGlowMat = new THREE.MeshStandardMaterial({ color: 0xff9f38, emissive: 0xff7b1c, emissiveIntensity: 2.2 });
  private energyMat = new THREE.MeshStandardMaterial({ color: 0x38e8ff, emissive: 0x10c8ff, emissiveIntensity: 2.2, roughness: 0.15 });
  private cargoWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
  private cargoOrangeMat = new THREE.MeshStandardMaterial({ color: 0xff6820, emissive: 0xff5500, emissiveIntensity: 0.5 });

  constructor() {
    const stoneMats = createRealisticStoneMaterials();
    this.rockMat = stoneMats.rockMat;
    this.snowCapMat = stoneMats.snowRockMat;
    this.waterMat = createGlacialWaterMaterial(this.waterTimeUniform);

    this.terrainGeo = new THREE.PlaneGeometry(this.terrainSize, this.terrainSize, this.terrainSegs, this.terrainSegs);
    this.terrainGeo.rotateX(-Math.PI / 2);

    const vertCount = this.terrainGeo.attributes.position.count;
    const colors = new Float32Array(vertCount * 3);
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: createSnowSurfaceBump(),
      bumpScale: 0.16,
      roughness: 0.84,
      metalness: 0.05
    });

    this.terrainMesh = new THREE.Mesh(this.terrainGeo, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);
    this.group.add(this.propsGroup);

    this.updateTerrainCenter(getTrailCenterX(0), 0);
    this.ensureWorldAhead(0);
  }

  public updateTerrainCenter(worldX: number, worldZ: number): void {
    const step = this.terrainSize / this.terrainSegs;
    const snapX = Math.round(worldX / step) * step;
    const snapZ = Math.round(worldZ / step) * step;

    if (snapX === this.lastSnapX && snapZ === this.lastSnapZ) return;
    this.lastSnapX = snapX;
    this.lastSnapZ = snapZ;

    this.terrainMesh.position.set(snapX, 0, snapZ);

    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    const cSnow = new THREE.Color(activeBiome.snowColor);
    const cIceBlue = new THREE.Color(activeBiome.shadowColor);
    const cCliffRock = new THREE.Color(activeBiome.cliffColor);
    const cRoad = new THREE.Color(activeBiome.roadColor);
    const tmp = new THREE.Color();

    // Sync water shader colors to active biome (Glacial Turquoise / Volcanic Lava / Canyon River)
    this.waterMat.uniforms.uDeepColor.value.setHex(activeBiome.waterDeep);
    this.waterMat.uniforms.uShallowColor.value.setHex(activeBiome.waterShallow);
    this.waterMat.uniforms.uFoamColor.value.setHex(activeBiome.waterFoam);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = lx + snapX;
      const wz = lz + snapZ;
      const h = getTerrainHeight(wx, wz);
      pos.setY(i, h);

      const hDx = getTerrainHeight(wx + 1.4, wz) - h;
      const hDz = getTerrainHeight(wx, wz + 1.4) - h;
      const slope = Math.hypot(hDx, hDz) / 1.4;

      const distTrail = Math.abs(wx - getTrailCenterX(wz));
      const roadW = activeBiome.ridgeStyle === 'valley' ? 8.2 : Math.min(6.4, activeRidgeWidth * 0.85);
      const roadBlend = 1 - THREE.MathUtils.smoothstep(distTrail, 2.4, roadW);
      const heightShade = THREE.MathUtils.clamp((h + 6) / 28, 0, 1);

      tmp.copy(cIceBlue).lerp(cSnow, heightShade);

      const rockMask = THREE.MathUtils.smoothstep(slope, 0.32, 0.72);
      if (rockMask > 0.01) {
        tmp.lerp(cCliffRock, rockMask * 0.88);
      }

      if (roadBlend > 0.01) {
        tmp.lerp(cRoad, roadBlend * 0.72);
      }
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
  }

  public setActiveLevel(level: LevelDefinition | null): void {
    this.activeLevel = level;
  }

  private isInsideWaterCrossing(z: number, pad = 7): boolean {
    if (!this.activeLevel) return false;
    if (this.activeLevel.bridges.some((b) => z >= b.zStart - pad && z <= b.zEnd + pad)) return true;
    if (this.activeLevel.thinIceSpans.some((ic) => z >= ic.zStart - pad && z <= ic.zEnd + pad)) return true;
    return false;
  }

  private isTooCloseToBoulder(wx: number, wz: number): { blocked: boolean; blockerOffsetX: number } {
    if (!this.activeLevel) return { blocked: false, blockerOffsetX: 0 };
    for (const b of this.activeLevel.boulders) {
      const bx = getTrailCenterX(b.z) + b.offsetX;
      const dist = Math.hypot(wx - bx, wz - b.z);
      // Generous clearance: boulder radius + truck width + safe driving margin
      if (dist < b.radius + 4.8) {
        return { blocked: true, blockerOffsetX: b.offsetX };
      }
    }
    return { blocked: false, blockerOffsetX: 0 };
  }

  public ensureWorldAhead(truckZ: number): void {
    const targetZ = truckZ + 380;

    // Spawn trail markers, rocks & collectibles in 22m slices
    while (this.spawnedUntilZ < targetZ) {
      const z = this.spawnedUntilZ;
      const cx = getTrailCenterX(z);
      const inCrossing = this.isInsideWaterCrossing(z, 9);

      // Trail guide beacon poles (never spawn inside bridges or thin ice river chasms!)
      if (!inCrossing && Math.floor(z / 22) % 2 === 0) {
        const edgeX = activeBiome.ridgeStyle === 'valley' ? 10.5 : Math.max(5.5, activeRidgeWidth - 0.6);
        for (const side of [-1, 1]) {
          const px = cx + side * edgeX;
          const py = getTerrainHeight(px, z);
          const pole = new THREE.Group();
          const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 6), this.poleMat);
          shaft.position.y = 1.2;
          const tip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), this.poleGlowMat);
          tip.position.y = 2.45;
          pole.add(shaft, tip);
          pole.position.set(px, py - 0.1, z);
          this.propsGroup.add(pole);
          this.winchAnchors.push(new THREE.Vector3(px, py + 2.3, z));
        }
      }

      // Scenic sculpted basalt rock clusters & snowy Arctic pines along valley flanks (never inside river crossings!)
      if (!inCrossing) {
        const minFlankDist = activeBiome.ridgeStyle === 'valley' ? 13.5 : activeRidgeWidth + 16;
        for (const side of [-1, 1]) {
          const seed = Math.sin(z * 12.9898 + side * 78.233) * 43758.5453;
          const rand = seed - Math.floor(seed);
          if (rand > 0.3) {
            const rx = cx + side * (minFlankDist + rand * 18);
            const rz = z + (rand - 0.5) * 12;
            if (!this.isInsideWaterCrossing(rz, 10)) {
              const ry = getTerrainHeight(rx, rz);
              const scale = 1.2 + rand * 2.1;
              const cluster = createSculptedBoulderCluster(scale, z * 0.1 + side, this.rockMat, this.snowCapMat);
              cluster.position.set(rx, ry - 0.15, rz);
              this.propsGroup.add(cluster);
            }
          }

          if (rand < 0.62 && activeBiome.id !== 'volcanic' && activeBiome.id !== 'canyon') {
            const tx = cx + side * (minFlankDist + 2 + (1 - rand) * 16);
            const tz = z + (rand - 0.3) * 10;
            if (!this.isInsideWaterCrossing(tz, 10)) {
              const ty = getTerrainHeight(tx, tz);
              const pine = createSnowyPineTree(0.85 + rand * 0.65);
              pine.position.set(tx, ty - 0.15, tz);
              pine.rotation.y = rand * Math.PI * 2;
              this.propsGroup.add(pine);
            }
          }
        }
      }

      // Scenic Glacial Meltwater Pond (only in wide valleys & clear of crossings!)
      if (!inCrossing && activeBiome.ridgeStyle === 'valley' && z > 30 && Math.floor(z / 22) % 4 === 1) {
        const side = Math.floor(z / 88) % 2 === 0 ? 1 : -1;
        const px = cx + side * 17.5;
        const py = getTerrainHeight(px, z) + 0.18;
        const pondGroup = new THREE.Group();
        pondGroup.position.set(px, py, z);

        const waterGeo = new THREE.PlaneGeometry(13, 18, 16, 20);
        waterGeo.rotateX(-Math.PI / 2);
        const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
        pondGroup.add(waterMesh);

        const floe = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.28, 7), this.snowCapMat);
        floe.position.set(1.2, 0.08, -1.5);
        pondGroup.add(floe);

        for (let r = 0; r < 5; r++) {
          const a = (r / 5) * Math.PI * 2;
          const sr = createSculptedBoulderCluster(0.75 + (r % 2) * 0.35, z + r, this.rockMat, this.snowCapMat);
          sr.position.set(Math.cos(a) * 6.2, -0.1, Math.sin(a) * 8.4);
          pondGroup.add(sr);
        }

        this.propsGroup.add(pondGroup);
      }

      // Spawn Collectible Energy Cell or Supply Crate strictly clear of Boulders, Bridges, Rivers & Special Pads!
      const pastCampaignGoal = this.activeLevel ? z > this.activeLevel.goalZ - 16 : false;
      const nearSpecialPad =
        this.activeLevel
          ? (this.activeLevel.courierPickupZ ? Math.abs(z - this.activeLevel.courierPickupZ) < 12 : false) ||
            (this.activeLevel.rescueRoverZ ? Math.abs(z - this.activeLevel.rescueRoverZ) < 12 : false)
          : false;
      const distToFreeOutpost = Math.abs((z % OUTPOST_SPACING) - OUTPOST_SPACING);
      const nearFreeOutpost = !this.activeLevel && (distToFreeOutpost <= 16 || z % OUTPOST_SPACING <= 16);

      if (z > 30 && !inCrossing && !pastCampaignGoal && !nearSpecialPad && !nearFreeOutpost) {
        const itemSeed = Math.sin(z * 4.13) * 1000;
        const frac = itemSeed - Math.floor(itemSeed);
        const maxLaneOffset = Math.min(3.4, activeRidgeWidth * 0.44);
        let offsetX = (frac - 0.5) * 2 * maxLaneOffset;

        let ix = cx + offsetX;
        const check1 = this.isTooCloseToBoulder(ix, z);
        if (check1.blocked) {
          // Relocate cleanly to the opposite clear side of the trail!
          offsetX = check1.blockerOffsetX >= 0 ? -maxLaneOffset : maxLaneOffset;
          ix = cx + offsetX;
        }
        const check2 = this.isTooCloseToBoulder(ix, z);
        if (!check2.blocked) {
          const iy = getTerrainHeight(ix, z) + 1.25;
          const isEnergy = Math.floor(z / 22) % 2 === 0;
          this.spawnCollectible(isEnergy ? 'energy' : 'cargo', new THREE.Vector3(ix, iy, z));
        }
      }

      this.spawnedUntilZ += 22;
    }

    // Only spawn Endless Free Roam Outposts when NOT in a Campaign Level (prevents duplicate outposts!)
    if (!this.activeLevel) {
      const neededOutposts = Math.max(2, Math.floor(truckZ / OUTPOST_SPACING) + 2);
      while (this.outposts.length < neededOutposts) {
        this.spawnOutpost(this.outposts.length + 1);
      }
    }
  }

  private spawnCollectible(type: 'energy' | 'cargo', pos: THREE.Vector3): void {
    const g = new THREE.Group();
    if (type === 'energy') {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), this.energyMat);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.06, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x8ef5ff, transparent: true, opacity: 0.7 })
      );
      g.add(core, ring);
    } else {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 1.05), this.cargoWhiteMat);
      crate.castShadow = true;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 1.12), this.cargoOrangeMat);
      g.add(crate, strap);
    }
    g.position.copy(pos);
    this.propsGroup.add(g);
    this.collectibles.push({
      id: this.nextCollectibleId++,
      type,
      mesh: g,
      position: pos.clone(),
      collected: false
    });
  }

  private spawnOutpost(index: number): void {
    const z = index * OUTPOST_SPACING;
    const x = getTrailCenterX(z);
    const y = getTerrainHeight(x, z);
    const name = `${OUTPOST_NAMES[(index - 1) % OUTPOST_NAMES.length]} ${index > OUTPOST_NAMES.length ? index : ''}`.trim();

    const g = new THREE.Group();
    g.position.set(x, y, z);

    // Glowing Delivery Zone Pad Ring
    const ringGeo = new THREE.RingGeometry(6.8, 7.8, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.22;
    g.add(ringMesh);

    // Tall Volumetric Sky Beacon Beam (visible from far away through Arctic fog!)
    const beamGeo = new THREE.CylinderGeometry(0.7, 2.2, 65, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = 32.5;
    g.add(beamMesh);

    // Arctic Research Dome next to pad
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(5.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xe8eef5, roughness: 0.35 })
    );
    dome.position.set(11.5, -0.4, 2);
    dome.castShadow = true;
    dome.receiveShadow = true;
    g.add(dome);

    const domeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(5.25, 5.25, 0.7, 16),
      new THREE.MeshStandardMaterial({ color: 0x1b6fe5, roughness: 0.4 })
    );
    domeBand.position.set(11.5, 0.3, 2);
    g.add(domeBand);

    // Radio Mast Tower
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 16, 8), this.poleMat);
    mast.position.set(-10.5, 8, -2);
    g.add(mast);

    const beaconOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff6b2b, emissiveIntensity: 3.0 })
    );
    beaconOrb.position.set(-10.5, 16.2, -2);
    g.add(beaconOrb);

    this.propsGroup.add(g);
    this.outposts.push({
      index,
      name,
      position: new THREE.Vector3(x, y, z),
      group: g,
      ringMesh,
      beamMesh,
      reached: false
    });
  }

  public updateAnimations(dt: number, time: number): void {
    this.waterTimeUniform.value = time;
    for (const item of this.collectibles) {
      if (item.collected) continue;
      item.mesh.rotation.y += dt * (item.type === 'energy' ? 2.2 : 1.1);
      item.mesh.position.y = item.position.y + Math.sin(time * 3 + item.id) * 0.22;
    }

    for (const op of this.outposts) {
      const pulse = 1 + Math.sin(time * 3.5) * 0.05;
      op.ringMesh.scale.set(pulse, 1, pulse);
      if (op.reached) {
        (op.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0x22e58b);
        (op.beamMesh.material as THREE.MeshBasicMaterial).color.setHex(0x22e58b);
        (op.beamMesh.material as THREE.MeshBasicMaterial).opacity = 0.08;
      }
    }
  }

  public reset(): void {
    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }
    this.collectibles.length = 0;
    this.outposts.length = 0;
    this.winchAnchors.length = 0;
    this.spawnedUntilZ = 20;
    this.nextCollectibleId = 1;
    this.lastSnapX = Number.NaN;
    this.lastSnapZ = Number.NaN;
    this.updateTerrainCenter(getTrailCenterX(0), 0);
    this.ensureWorldAhead(0);
  }
}
