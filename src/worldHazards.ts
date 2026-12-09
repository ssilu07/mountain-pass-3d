import * as THREE from 'three';
import { BIOMES, BridgeDef, LevelDefinition, ZoneDef } from './levels';
import { getTerrainHeight, getTrailCenterX } from './terrain';
import {
  createGlacialWaterMaterial,
  createRealisticStoneMaterials,
  createSculptedBoulderCluster
} from './glacierAssets';

export type SurfaceType = 'snow' | 'bridge' | 'deep_snow' | 'black_ice' | 'crevasse';

export interface ActiveBoulder {
  pos: THREE.Vector3;
  radius: number;
  mesh: THREE.Object3D;
}

export interface ActiveBridge {
  def: BridgeDef;
  centerX: number;
  deckY: number;
}

export interface ActiveZone {
  def: ZoneDef;
  centerX: number;
}

export interface ActiveCheckpoint {
  index: number;
  pos: THREE.Vector3;
  reached: boolean;
  beaconMat: THREE.MeshBasicMaterial;
}

export class LevelHazards {
  public readonly group = new THREE.Group();
  public boulders: ActiveBoulder[] = [];
  public bridges: ActiveBridge[] = [];
  public zones: ActiveZone[] = [];
  public checkpoints: ActiveCheckpoint[] = [];

  // Mission Goal Outpost (when in campaign level)
  public goalPosition: THREE.Vector3 | null = null;
  private goalRing: THREE.Mesh | null = null;

  // Stranded Rover Rescue
  public roverPos: THREE.Vector3 | null = null;
  public roverYaw = 0;
  public roverHooked = false;
  private roverGroup: THREE.Group | null = null;
  private roverBeacon: THREE.Mesh | null = null;
  private towCableMesh: THREE.Mesh | null = null;

  // Mountain Peak Courier Pickup Depot
  public courierPos: THREE.Vector3 | null = null;
  public courierPickedUp = false;
  private courierRing: THREE.Mesh | null = null;

  private steelMat = new THREE.MeshStandardMaterial({ color: 0x2c394a, roughness: 0.48, metalness: 0.65 });
  private bridgePlankMat = new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 0.78, metalness: 0.15 });
  private orangeMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff5500, emissiveIntensity: 0.45 });
  private crevasseMat = new THREE.MeshBasicMaterial({ color: 0x051424 });
  private rockMat: THREE.MeshStandardMaterial;
  private snowRockMat: THREE.MeshStandardMaterial;
  private waterTimeUniform = { value: 0 };
  private glacialRiverMat: THREE.ShaderMaterial;
  private blackIceMat = new THREE.MeshPhysicalMaterial({
    color: 0x1678a8,
    roughness: 0.04,
    metalness: 0.28,
    transparent: true,
    opacity: 0.84
  });
  private deepSnowMat = new THREE.MeshStandardMaterial({
    color: 0xc2d5e8,
    roughness: 0.98,
    transparent: true,
    opacity: 0.88
  });

  constructor() {
    const mats = createRealisticStoneMaterials();
    this.rockMat = mats.rockMat;
    this.snowRockMat = mats.snowRockMat;
    this.glacialRiverMat = createGlacialWaterMaterial(this.waterTimeUniform);
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.boulders = [];
    this.bridges = [];
    this.zones = [];
    this.checkpoints = [];
    this.goalPosition = null;
    this.goalRing = null;
    this.roverPos = null;
    this.roverHooked = false;
    this.roverGroup = null;
    this.roverBeacon = null;
    this.towCableMesh = null;
    this.courierPos = null;
    this.courierPickedUp = false;
    this.courierRing = null;
  }

  public loadLevel(level: LevelDefinition | null): void {
    this.clear();
    if (!level) return;

    // Sync river/chasm liquid colors to active biome (e.g. molten lava in Volcanic Ash Pass!)
    const biomeCfg = BIOMES[level.biome];
    this.glacialRiverMat.uniforms.uDeepColor.value.setHex(biomeCfg.waterDeep);
    this.glacialRiverMat.uniforms.uShallowColor.value.setHex(biomeCfg.waterShallow);
    this.glacialRiverMat.uniforms.uFoamColor.value.setHex(biomeCfg.waterFoam);

    // 1. Build 3D Glacier Crevasses & Narrow Steel Bridges
    for (const b of level.bridges) {
      const zMid = (b.zStart + b.zEnd) * 0.5;
      const len = b.zEnd - b.zStart;
      const cx = getTrailCenterX(zMid);
      const yStart = getTerrainHeight(cx, b.zStart);
      const yEnd = getTerrainHeight(cx, b.zEnd);
      const deckY = Math.max(yStart, yEnd) + 0.35;

      this.bridges.push({ def: b, centerX: cx, deckY });

      // Deep dark glacier crevasse chasm + Shimmering Turquoise Glacial River flowing underneath!
      const chasm = new THREE.Mesh(new THREE.BoxGeometry(78, 14, len - 1.5), this.crevasseMat);
      chasm.position.set(cx, deckY - 10.2, zMid);
      this.group.add(chasm);

      const riverGeo = new THREE.PlaneGeometry(78, len - 1.2, 32, 16);
      riverGeo.rotateX(-Math.PI / 2);
      const riverMesh = new THREE.Mesh(riverGeo, this.glacialRiverMat);
      riverMesh.position.set(cx, deckY - 2.35, zMid);
      this.group.add(riverMesh);

      // Floating icebergs & sculpted shoreline stones inside the glacial river
      for (const ix of [-16, -9, 9.5, 18]) {
        const floe = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 0.5, 7), this.snowRockMat);
        floe.position.set(cx + ix, deckY - 2.2, zMid + (ix % 3) * 2.2);
        this.group.add(floe);
      }

      // Layered icy-blue glacier cliff walls framing the river canyon
      const lipMat = new THREE.MeshStandardMaterial({
        color: 0x72c8f0,
        emissive: 0x124b73,
        emissiveIntensity: 0.42,
        roughness: 0.35
      });
      for (const lz of [b.zStart + 0.6, b.zEnd - 0.6]) {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(78, 2.6, 1.3), lipMat);
        lip.position.set(cx, deckY - 1.35, lz);
        this.group.add(lip);
      }

      // Detailed Timber & Steel Suspension Bridge Deck + Flared Approach Ramps
      const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.38, len + 7), this.bridgePlankMat);
      deck.position.set(cx, deckY - 0.19, zMid);
      deck.receiveShadow = true;
      deck.castShadow = true;
      this.group.add(deck);

      // Flared Approach Entry & Exit Ramps so driving onto bridges feels super smooth!
      for (const [rz, tilt] of [
        [b.zStart - 4.8, -0.09],
        [b.zEnd + 4.8, 0.09]
      ]) {
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(b.width + 2.4, 0.34, 4.5), this.bridgePlankMat);
        ramp.position.set(cx, deckY - 0.36, rz);
        ramp.rotation.x = tilt;
        ramp.receiveShadow = true;
        this.group.add(ramp);
      }

      // Cross-planks & steel girders
      for (let pz = b.zStart - 2; pz <= b.zEnd + 2; pz += 2.2) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(b.width - 0.2, 0.08, 0.65), this.steelMat);
        plank.position.set(cx, deckY + 0.02, pz);
        this.group.add(plank);
      }

      // Side Truss Rails & Warm Amber Lantern Posts
      for (const side of [-1, 1]) {
        const rx = cx + side * (b.width * 0.5 + 0.14);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, len + 3.5), this.steelMat);
        rail.position.set(rx, deckY + 0.36, zMid);
        this.group.add(rail);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, len + 3.5), this.orangeMat);
        stripe.position.set(rx, deckY + 0.68, zMid);
        this.group.add(stripe);

        for (const pz of [b.zStart - 1.5, zMid, b.zEnd + 1.5]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.35, 8), this.steelMat);
          post.position.set(rx, deckY + 1.15, pz);
          this.group.add(post);

          const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xffc86b })
          );
          lamp.position.set(rx, deckY + 2.38, pz);
          this.group.add(lamp);
        }
      }
    }

    // 2. Build Deep Snow & Glossy Black Ice Zones
    for (const z of level.zones) {
      const zMid = (z.zStart + z.zEnd) * 0.5;
      const len = z.zEnd - z.zStart;
      const cx = getTrailCenterX(zMid) + z.offsetX;
      this.zones.push({ def: z, centerX: cx });

      // Sample terrain surface mesh for the hazard zone
      const patchGeo = new THREE.PlaneGeometry(z.width, len, 14, 24);
      patchGeo.rotateX(-Math.PI / 2);
      const pos = patchGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + cx;
        const wz = pos.getZ(i) + zMid;
        pos.setY(i, getTerrainHeight(wx, wz) + (z.type === 'black_ice' ? 0.12 : 0.16));
      }
      patchGeo.computeVertexNormals();

      const patch = new THREE.Mesh(patchGeo, z.type === 'black_ice' ? this.blackIceMat : this.deepSnowMat);
      patch.position.set(cx, 0, zMid);
      patch.receiveShadow = true;
      this.group.add(patch);

      // Edge hazard flags so player can read the terrain ahead!
      const flagColor = z.type === 'black_ice' ? 0x38e8ff : 0xff6b2b;
      const flagMat = new THREE.MeshBasicMaterial({ color: flagColor });
      for (let fz = z.zStart; fz <= z.zEnd; fz += 12) {
        for (const side of [-1, 1]) {
          const fx = cx + side * (z.width * 0.5);
          const fy = getTerrainHeight(fx, fz);
          const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), this.steelMat);
          stake.position.set(fx, fy + 0.75, fz);
          const flag = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.06), flagMat);
          flag.position.set(fx, fy + 1.4, fz);
          this.group.add(stake, flag);
        }
      }
    }

    // 3. Build Sculpted Multi-Layered Collidable 3D Trail Boulders
    for (const b of level.boulders) {
      const wx = getTrailCenterX(b.z) + b.offsetX;
      const wy = getTerrainHeight(wx, b.z);
      const cluster = createSculptedBoulderCluster(b.radius, b.z * 0.17 + b.offsetX, this.rockMat, this.snowRockMat);
      cluster.position.set(wx, wy - 0.12, b.z);
      this.group.add(cluster);

      this.boulders.push({
        pos: new THREE.Vector3(wx, wy, b.z),
        radius: b.radius,
        mesh: cluster
      });
    }

    // 3.5. Build Glowing 3D Checkpoint / Relay Archway Gates!
    level.checkpointsZ.forEach((cz, idx) => {
      const cx = getTrailCenterX(cz);
      const cy = getTerrainHeight(cx, cz);
      const gateGroup = new THREE.Group();
      gateGroup.position.set(cx, cy, cz);

      const beaconMat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.9
      });

      // Twin tall industrial gate pylons + overhead crossbar
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.2, 0.55), this.steelMat);
        pillar.position.set(side * 5.6, 3.1, 0);
        pillar.castShadow = true;
        gateGroup.add(pillar);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.4, 0.62), beaconMat);
        strip.position.set(side * 5.6, 3.1, 0);
        gateGroup.add(strip);
      }

      const arch = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.52, 0.65), this.steelMat);
      arch.position.set(0, 6.1, 0);
      gateGroup.add(arch);

      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.22, 0.72), beaconMat);
      lightBar.position.set(0, 5.85, 0);
      gateGroup.add(lightBar);

      this.group.add(gateGroup);
      this.checkpoints.push({
        index: idx + 1,
        pos: new THREE.Vector3(cx, cy, cz),
        reached: false,
        beaconMat
      });
    });

    // 4. Build Stranded 3D Scout Rover (Level 6 Towing Rescue!)
    if (typeof level.rescueRoverZ === 'number') {
      const rx = getTrailCenterX(level.rescueRoverZ) + 2.2;
      const ry = getTerrainHeight(rx, level.rescueRoverZ);
      this.roverPos = new THREE.Vector3(rx, ry, level.rescueRoverZ);
      this.roverYaw = 0.25;
      this.roverHooked = false;

      const rg = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.9, 2.5),
        new THREE.MeshStandardMaterial({ color: 0xf4b400, roughness: 0.4 })
      );
      body.position.y = 0.95;
      body.castShadow = true;
      rg.add(body);

      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.55, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.2 })
      );
      cab.position.set(0, 1.55, 0.3);
      rg.add(cab);

      const wGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.38, 14);
      wGeo.rotateZ(Math.PI / 2);
      const wMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.85 });
      for (const [wx, wz] of [
        [-0.95, 0.85],
        [0.95, 0.85],
        [-0.95, -0.85],
        [0.95, -0.85]
      ]) {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(wx, 0.45, wz);
        rg.add(w);
      }

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xff4500, emissive: 0xff4500, emissiveIntensity: 3.0 })
      );
      beacon.position.set(0, 2.05, 0.3);
      rg.add(beacon);

      rg.position.copy(this.roverPos);
      rg.rotation.y = this.roverYaw;
      this.group.add(rg);
      this.roverGroup = rg;
      this.roverBeacon = beacon;

      // Taut Glowing Tow Cable (hidden until hooked!)
      const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
      cableGeo.translate(0, 0.5, 0);
      cableGeo.rotateX(Math.PI / 2);
      const cable = new THREE.Mesh(
        cableGeo,
        new THREE.MeshStandardMaterial({ color: 0xffb830, emissive: 0xff8800, emissiveIntensity: 2.2 })
      );
      cable.visible = false;
      this.group.add(cable);
      this.towCableMesh = cable;
    }

    // 4.5. Build Mountain Peak Courier Pickup Depot (on Courier chapters!)
    if (typeof level.courierPickupZ === 'number') {
      const cx = getTrailCenterX(level.courierPickupZ);
      const cy = getTerrainHeight(cx, level.courierPickupZ);
      this.courierPos = new THREE.Vector3(cx, cy, level.courierPickupZ);
      this.courierPickedUp = false;

      const cg = new THREE.Group();
      cg.position.copy(this.courierPos);

      const ringGeo = new THREE.RingGeometry(4.4, 5.2, 32);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffb830, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      ringMesh.position.y = 0.24;
      cg.add(ringMesh);
      this.courierRing = ringMesh;

      // Cozy Mountain Courier Outpost Shed beside the pickup pad
      const shed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.8), this.bridgePlankMat);
      shed.position.set(5.4, 1.1, 0);
      shed.castShadow = true;
      cg.add(shed);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 4), this.snowRockMat);
      roof.position.set(5.4, 2.8, 0);
      roof.rotation.y = Math.PI / 4;
      cg.add(roof);

      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.75, 1.4),
        new THREE.MeshStandardMaterial({ color: 0xffd685, emissive: 0xffaa33, emissiveIntensity: 2.4 })
      );
      win.position.set(3.75, 1.2, 0);
      cg.add(win);

      this.group.add(cg);
    }

    // 5. Build Mission Goal Outpost at level.goalZ
    const gx = getTrailCenterX(level.goalZ);
    const gy = getTerrainHeight(gx, level.goalZ);
    this.goalPosition = new THREE.Vector3(gx, gy, level.goalZ);

    const goalGroup = new THREE.Group();
    goalGroup.position.copy(this.goalPosition);

    const ringGeo = new THREE.RingGeometry(7.2, 8.4, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x22e58b, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    ringMesh.position.y = 0.25;
    goalGroup.add(ringMesh);
    this.goalRing = ringMesh;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.5, 70, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x22e58b,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      })
    );
    beam.position.y = 35;
    goalGroup.add(beam);

    // Warm-Lit Research Station Cabin + Dome (cozy amber windows glowing against the snow!)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.32 })
    );
    dome.position.set(11.5, -0.4, 1);
    goalGroup.add(dome);

    const warmWinMat = new THREE.MeshStandardMaterial({
      color: 0xffd685,
      emissive: 0xffaa33,
      emissiveIntensity: 2.2
    });
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.2, 4.2), this.bridgePlankMat);
    cabin.position.set(-11.2, 1.6, 0);
    cabin.castShadow = true;
    goalGroup.add(cabin);

    const cabinRoof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 1.8, 4), this.snowRockMat);
    cabinRoof.position.set(-11.2, 4.1, 0);
    cabinRoof.rotation.y = Math.PI / 4;
    goalGroup.add(cabinRoof);

    const cabinWin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 2.2), warmWinMat);
    cabinWin.position.set(-8.45, 1.7, 0);
    goalGroup.add(cabinWin);

    const warmGlow = new THREE.PointLight(0xffb44c, 18, 22);
    warmGlow.position.set(-7.5, 2.5, 0);
    goalGroup.add(warmGlow);

    this.group.add(goalGroup);
  }

  public getSurfaceType(x: number, z: number): SurfaceType {
    for (const b of this.bridges) {
      if (z >= b.def.zStart && z <= b.def.zEnd) {
        const halfW = b.def.width * 0.5 + 0.55;
        if (Math.abs(x - b.centerX) <= halfW) {
          return 'bridge';
        }
        return 'crevasse';
      }
    }
    for (const zObj of this.zones) {
      if (z >= zObj.def.zStart && z <= zObj.def.zEnd) {
        if (Math.abs(x - zObj.centerX) <= zObj.def.width * 0.5) {
          return zObj.def.type;
        }
      }
    }
    return 'snow';
  }

  public sampleGroundHeight(x: number, z: number): number {
    for (const b of this.bridges) {
      if (z >= b.def.zStart - 6.5 && z <= b.def.zEnd + 6.5) {
        const halfW = b.def.width * 0.5 + 0.95;
        if (Math.abs(x - b.centerX) <= halfW) {
          // Smooth ramp blend at entry & exit
          if (z < b.def.zStart) {
            const t = THREE.MathUtils.clamp((z - (b.def.zStart - 6.5)) / 6.5, 0, 1);
            return THREE.MathUtils.lerp(getTerrainHeight(x, z), b.deckY, t);
          }
          if (z > b.def.zEnd) {
            const t = THREE.MathUtils.clamp((z - b.def.zEnd) / 6.5, 0, 1);
            return THREE.MathUtils.lerp(b.deckY, getTerrainHeight(x, z), t);
          }
          return b.deckY;
        }
        if (z >= b.def.zStart && z <= b.def.zEnd) {
          return b.deckY - 12.0; // Deep crevasse drop!
        }
      }
    }
    return getTerrainHeight(x, z);
  }

  public resolveBoulderCollisions(truckPos: THREE.Vector3): {
    hit: boolean;
    pushX: number;
    pushZ: number;
    impactPoint: THREE.Vector3;
  } {
    const truckRadius = 1.65;
    for (const b of this.boulders) {
      const dx = truckPos.x - b.pos.x;
      const dz = truckPos.z - b.pos.z;
      const dist = Math.hypot(dx, dz);
      const minDist = truckRadius + b.radius * 0.88;
      if (dist < minDist && dist > 0.001) {
        const overlap = minDist - dist;
        const nx = dx / dist;
        const nz = dz / dist;
        return {
          hit: true,
          pushX: nx * (overlap + 0.25),
          pushZ: nz * (overlap + 0.25),
          impactPoint: b.pos.clone().add(new THREE.Vector3(nx * b.radius, 1.1, nz * b.radius))
        };
      }
    }
    return { hit: false, pushX: 0, pushZ: 0, impactPoint: truckPos };
  }

  public update(dt: number, time: number, truckPos: THREE.Vector3, truckYaw: number): void {
    this.waterTimeUniform.value = time;
    if (this.goalRing) {
      const s = 1 + Math.sin(time * 4) * 0.05;
      this.goalRing.scale.set(s, 1, s);
    }

    if (this.courierRing) {
      const s = 1 + Math.sin(time * 5.5) * 0.07;
      this.courierRing.scale.set(s, 1, s);
      if (this.courierPickedUp) {
        (this.courierRing.material as THREE.MeshBasicMaterial).color.setHex(0x22e58b);
      }
    }

    if (this.roverBeacon) {
      (this.roverBeacon.material as THREE.MeshStandardMaterial).emissiveIntensity =
        Math.sin(time * 8) > 0 ? 3.5 : 0.4;
    }

    // Physically tow Stranded Rover behind the truck once hooked!
    if (this.roverPos && this.roverGroup && this.towCableMesh) {
      if (this.roverHooked) {
        const rearX = truckPos.x - Math.sin(truckYaw) * 3.3;
        const rearZ = truckPos.z - Math.cos(truckYaw) * 3.3;
        const rearPoint = new THREE.Vector3(rearX, truckPos.y + 1.05, rearZ);

        const dx = rearX - this.roverPos.x;
        const dz = rearZ - this.roverPos.z;
        const dist = Math.hypot(dx, dz);
        const towLength = 5.4;

        if (dist > towLength) {
          const pull = dist - towLength;
          this.roverPos.x += (dx / dist) * pull * Math.min(1, dt * 8.5);
          this.roverPos.z += (dz / dist) * pull * Math.min(1, dt * 8.5);
          this.roverYaw = Math.atan2(dx, dz);
        }
        this.roverPos.y = this.sampleGroundHeight(this.roverPos.x, this.roverPos.z);
        this.roverGroup.position.copy(this.roverPos);
        this.roverGroup.rotation.y = this.roverYaw;

        // Render taut glowing tow cable
        const roverFront = new THREE.Vector3(
          this.roverPos.x + Math.sin(this.roverYaw) * 1.2,
          this.roverPos.y + 0.9,
          this.roverPos.z + Math.cos(this.roverYaw) * 1.2
        );
        this.towCableMesh.visible = true;
        this.towCableMesh.position.copy(rearPoint);
        this.towCableMesh.lookAt(roverFront);
        this.towCableMesh.scale.set(1, 1, rearPoint.distanceTo(roverFront));
      } else {
        this.towCableMesh.visible = false;
      }
    }
  }
}
