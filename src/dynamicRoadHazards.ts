import * as THREE from 'three';
import type { MapId, MountainPassWorld } from './terrainMapEngine';

export type SurfaceCondition = 'normal' | 'ice' | 'sand' | 'wet';

export interface SurfaceZone {
  uStart: number;
  uEnd: number;
  kind: Exclude<SurfaceCondition, 'normal'>;
}

export interface RollingBoulder {
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  rx: number;
  rz: number;
  halfSpan: number;
  phase: number;
  speed: number;
  radius: number;
  curX: number;
  curY: number;
  curZ: number;
  knocked: boolean;
  knockedAt: number;
  velX: number;
  velY: number;
  velZ: number;
  rotVelX: number;
  rotVelZ: number;
}

export interface SlalomCone {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  knocked: boolean;
  velX: number;
  velY: number;
  velZ: number;
}

export interface RoadPickup {
  mesh: THREE.Group;
  kind: 'nitro' | 'repair';
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface BoulderImpactInfo {
  pushX: number;
  pushZ: number;
  sideSign: number;
  impactSpeed: number;
}

export interface DynamicHazardUpdateResult {
  surface: SurfaceCondition;
  nearRockfall: boolean;
  hitDynamicBoulder: boolean;
  boulderImpact: BoulderImpactInfo | null;
  hitCone: boolean;
  collectedPickup: 'nitro' | 'repair' | null;
}

export class DynamicRoadHazards {
  public readonly root = new THREE.Group();
  private world: MountainPassWorld | null = null;
  private surfaceZones: SurfaceZone[] = [];
  private rollingBoulders: RollingBoulder[] = [];
  private cones: SlalomCone[] = [];
  private pickups: RoadPickup[] = [];
  private materials: THREE.Material[] = [];

  private sampleFloorY(x: number, z: number, radius: number): { y: number; offRoad: boolean } {
    if (!this.world) return { y: 0, offRoad: false };
    const info = this.world.getNearestRoadInfo(x, z);
    const onDeck = Math.abs(info.signedOffset) <= this.world.roadHalfWidth + 0.25;
    if (onDeck) {
      return { y: info.pt.y + radius, offRoad: false };
    }
    return { y: this.world.sampleTerrainY(x, z) + radius, offRoad: true };
  }

  public buildForWorld(world: MountainPassWorld): THREE.Material[] {
    this.clear();
    this.world = world;

    const samples = world.roadSamples;
    const hw = world.roadHalfWidth;
    const id: MapId = world.id;

    // 1. Surface Grip Zones (Ice / Loose Sand / Wet)
    let zoneKind: Exclude<SurfaceCondition, 'normal'> | null = null;
    if (id === 'glacier') zoneKind = 'ice';
    else if (id === 'desert' || id === 'quarry') zoneKind = 'sand';
    else if (id === 'coastal') zoneKind = 'wet';

    if (zoneKind) {
      const matColor = zoneKind === 'ice' ? 0x7dd3fc : zoneKind === 'sand' ? 0xd99b52 : 0x1e293b;
      const matPatch = new THREE.MeshPhysicalMaterial({
        color: matColor,
        roughness: zoneKind === 'sand' ? 0.95 : 0.12,
        clearcoat: zoneKind === 'sand' ? 0.0 : 0.9,
        transparent: true,
        opacity: zoneKind === 'ice' ? 0.72 : zoneKind === 'wet' ? 0.55 : 0.85
      });
      this.materials.push(matPatch);

      const patchUs: Array<[number, number]> = [
        [0.22, 0.28],
        [0.59, 0.65],
        [0.74, 0.8]
      ];
      patchUs.forEach(([u0, u1]) => {
        this.surfaceZones.push({ uStart: u0, uEnd: u1, kind: zoneKind! });
        const i0 = Math.floor(u0 * (samples.length - 1));
        const i1 = Math.floor(u1 * (samples.length - 1));
        for (let i = i0; i <= i1; i += 3) {
          const s = samples[i];
          const strip = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.72, 0.03, 2.2), matPatch);
          strip.position.set(s.pt.x, s.pt.y + 0.075, s.pt.z);
          strip.rotation.y = Math.atan2(s.tan.x, s.tan.z);
          this.root.add(strip);
        }
      });
    }

    // 2. Rolling Landslide Boulders (on steep mountain/quarry passes)
    if (id === 'hairpin' || id === 'canyon' || id === 'himalayan' || id === 'quarry') {
      const matBoulder = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });
      const matWarnStrip = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.7
      });
      this.materials.push(matBoulder, matWarnStrip);

      [0.24, 0.54, 0.78].forEach((uSpot, idx) => {
        const s = samples[Math.floor(uSpot * (samples.length - 1))];
        const rx = -s.tan.z;
        const rz = s.tan.x;
        const yaw = Math.atan2(s.tan.x, s.tan.z);

        // Amber ground rockfall warning band
        const warn = new THREE.Mesh(new THREE.BoxGeometry(hw * 1.85, 0.025, 1.3), matWarnStrip);
        warn.position.set(s.pt.x, s.pt.y + 0.072, s.pt.z);
        warn.rotation.y = yaw;
        this.root.add(warn);

        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 1), matBoulder);
        rock.castShadow = true;
        rock.position.set(s.pt.x, s.pt.y + 0.52, s.pt.z);
        this.root.add(rock);

        this.rollingBoulders.push({
          mesh: rock,
          center: s.pt.clone(),
          rx,
          rz,
          halfSpan: hw - 0.55,
          phase: idx * 2.1,
          speed: 1.55 + idx * 0.25,
          radius: 0.52,
          curX: s.pt.x,
          curY: s.pt.y + 0.52,
          curZ: s.pt.z,
          knocked: false,
          knockedAt: 0,
          velX: 0,
          velY: 0,
          velZ: 0,
          rotVelX: 0,
          rotVelZ: 0
        });
      });
    }

    // 3. Orange & White Slalom Roadwork Cones (skip bridges!)
    const matCone = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const matConeBase = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const matConeStripe = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xffffff, emissiveIntensity: 0.25 });
    this.materials.push(matCone, matConeBase, matConeStripe);

    [0.18, 0.31, 0.43, 0.62, 0.75, 0.87].forEach((uSpot, idx) => {
      const s = samples[Math.floor(uSpot * (samples.length - 1))];
      const rx = -s.tan.z;
      const rz = s.tan.x;
      const laneSide = idx % 2 === 0 ? 1 : -1;
      const cx = s.pt.x + rx * laneSide * (hw * 0.42);
      const cz = s.pt.z + rz * laneSide * (hw * 0.42);

      const coneGrp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), matConeBase);
      base.position.y = 0.03;
      coneGrp.add(base);
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.58, 12), matCone);
      body.position.y = 0.34;
      body.castShadow = true;
      coneGrp.add(body);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.14, 12), matConeStripe);
      stripe.position.y = 0.38;
      coneGrp.add(stripe);

      coneGrp.position.set(cx, s.pt.y + 0.06, cz);
      this.root.add(coneGrp);
      this.cones.push({
        mesh: coneGrp,
        x: cx,
        y: s.pt.y + 0.06,
        z: cz,
        knocked: false,
        velX: 0,
        velY: 0,
        velZ: 0
      });
    });

    // 4. Collectible Nitro & Strap Repair Pickups
    const matNitro = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.4,
      roughness: 0.2
    });
    const matRepair = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 1.3,
      roughness: 0.25
    });
    this.materials.push(matNitro, matRepair);

    [
      { u: 0.16, kind: 'nitro' as const, side: -0.35 },
      { u: 0.33, kind: 'repair' as const, side: 0.3 },
      { u: 0.50, kind: 'nitro' as const, side: 0.35 },
      { u: 0.66, kind: 'repair' as const, side: -0.25 },
      { u: 0.80, kind: 'nitro' as const, side: -0.3 },
      { u: 0.90, kind: 'repair' as const, side: 0.25 }
    ].forEach((p) => {
      const s = samples[Math.floor(p.u * (samples.length - 1))];
      const rx = -s.tan.z;
      const rz = s.tan.x;
      const px = s.pt.x + rx * p.side * hw;
      const pz = s.pt.z + rz * p.side * hw;

      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        p.kind === 'nitro' ? new THREE.OctahedronGeometry(0.42, 0) : new THREE.BoxGeometry(0.54, 0.54, 0.54),
        p.kind === 'nitro' ? matNitro : matRepair
      );
      grp.add(core);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.045, 8, 20),
        p.kind === 'nitro' ? matNitro : matRepair
      );
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);

      grp.position.set(px, s.pt.y + 0.95, pz);
      this.root.add(grp);
      this.pickups.push({
        mesh: grp,
        kind: p.kind,
        x: px,
        y: s.pt.y + 0.95,
        z: pz,
        collected: false
      });
    });

    return this.materials;
  }

  public resetState(): void {
    this.rollingBoulders.forEach((b) => {
      b.knocked = false;
      b.velX = 0;
      b.velY = 0;
      b.velZ = 0;
      b.curY = b.center.y + 0.52;
      b.mesh.visible = true;
    });
    this.cones.forEach((c) => {
      c.knocked = false;
      c.velX = 0;
      c.velY = 0;
      c.velZ = 0;
      c.mesh.visible = true;
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.set(0, 0, 0);
    });
    this.pickups.forEach((p) => {
      p.collected = false;
      p.mesh.visible = true;
    });
  }

  public update(
    dt: number,
    elapsed: number,
    truckX: number,
    truckZ: number,
    truckYaw: number,
    truckSpeed: number,
    roadU: number
  ): DynamicHazardUpdateResult {
    let surface: SurfaceCondition = 'normal';
    for (const z of this.surfaceZones) {
      if (roadU >= z.uStart && roadU <= z.uEnd) {
        surface = z.kind;
        break;
      }
    }

    const fwdX = Math.sin(truckYaw);
    const fwdZ = Math.cos(truckYaw);
    const noseX = truckX + fwdX * 1.25;
    const noseZ = truckZ + fwdZ * 1.25;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    let nearRockfall = false;
    let hitDynamicBoulder = false;
    let boulderImpact: BoulderImpactInfo | null = null;

    for (const b of this.rollingBoulders) {
      if (b.knocked) {
        b.velY -= 21.0 * dt;
        b.curX += b.velX * dt;
        b.curY += b.velY * dt;
        b.curZ += b.velZ * dt;
        b.mesh.rotation.x += b.rotVelX * dt;
        b.mesh.rotation.z += b.rotVelZ * dt;

        const floor = this.sampleFloorY(b.curX, b.curZ, b.radius);
        if (b.curY < floor.y) {
          b.curY = floor.y;
          b.velY = Math.abs(b.velY) > 1.8 ? Math.abs(b.velY) * 0.36 : 0;
          b.velX *= 0.84;
          b.velZ *= 0.84;

          // Downhill gravity slide when rolling off a cliff / mountainside slope
          if (floor.offRoad && this.world) {
            const hPlusX = this.world.sampleTerrainY(b.curX + 0.8, b.curZ);
            const hMinusX = this.world.sampleTerrainY(b.curX - 0.8, b.curZ);
            const hPlusZ = this.world.sampleTerrainY(b.curX, b.curZ + 0.8);
            const hMinusZ = this.world.sampleTerrainY(b.curX, b.curZ - 0.8);
            b.velX -= ((hPlusX - hMinusX) / 1.6) * 14.0 * dt;
            b.velZ -= ((hPlusZ - hMinusZ) / 1.6) * 14.0 * dt;
          }
        }
        b.mesh.position.set(b.curX, b.curY, b.curZ);
        if (b.center.y - b.curY > 36) {
          b.mesh.visible = false;
        }
        if (elapsed - b.knockedAt > 7.5) {
          b.knocked = false;
          b.mesh.visible = true;
          b.velX = 0;
          b.velY = 0;
          b.velZ = 0;
        }
        continue;
      }

      const sway = Math.sin(elapsed * b.speed + b.phase);
      const lat = sway * b.halfSpan;
      b.curX = b.center.x + b.rx * lat;
      b.curY = b.center.y + 0.52;
      b.curZ = b.center.z + b.rz * lat;
      b.mesh.position.set(b.curX, b.curY, b.curZ);
      b.mesh.rotation.z = -sway * 2.8;
      b.mesh.rotation.x += 0.03;

      const distToCenter = Math.hypot(truckX - b.center.x, truckZ - b.center.z);
      if (distToCenter < 11.5) nearRockfall = true;

      const dCenter = Math.hypot(truckX - b.curX, truckZ - b.curZ);
      const dNose = Math.hypot(noseX - b.curX, noseZ - b.curZ);
      if (dCenter < b.radius + 1.05 || dNose < b.radius + 0.92) {
        hitDynamicBoulder = true;
        b.knocked = true;
        b.knockedAt = elapsed;

        const refX = dNose < dCenter ? noseX : truckX;
        const refZ = dNose < dCenter ? noseZ : truckZ;
        let outX = b.curX - refX;
        let outZ = b.curZ - refZ;
        const len = Math.max(0.05, Math.hypot(outX, outZ));
        outX /= len;
        outZ /= len;

        const sideProj = outX * rightX + outZ * rightZ;
        const sideSign = sideProj >= 0 ? 1 : -1;
        const impactSpeed = Math.max(4.5, Math.abs(truckSpeed));

        // Deflect the rock violently away so it NEVER passes through the vehicle!
        b.velX = outX * (6.8 + impactSpeed * 0.65) + fwdX * truckSpeed * 0.72;
        b.velY = 5.4 + impactSpeed * 0.28;
        b.velZ = outZ * (6.8 + impactSpeed * 0.65) + fwdZ * truckSpeed * 0.72;
        b.rotVelX = (Math.random() - 0.5) * 14;
        b.rotVelZ = -sideSign * (8 + Math.random() * 6);

        // Equal & opposite pushback on the vehicle
        const overlap = Math.max(0.45, b.radius + 1.05 - Math.min(dCenter, dNose));
        boulderImpact = {
          pushX: -outX * overlap,
          pushZ: -outZ * overlap,
          sideSign,
          impactSpeed
        };
      }
    }

    let hitCone = false;
    for (const c of this.cones) {
      if (c.knocked) {
        const cFloor = this.sampleFloorY(c.mesh.position.x, c.mesh.position.z, 0.14);
        if (c.mesh.position.y > cFloor.y || c.velY > 0.1 || Math.abs(c.velX) + Math.abs(c.velZ) > 0.2) {
          c.velY -= 19.0 * dt;
          c.mesh.position.x += c.velX * dt;
          c.mesh.position.y += c.velY * dt;
          c.mesh.position.z += c.velZ * dt;
          if (c.mesh.position.y < cFloor.y) {
            c.mesh.position.y = cFloor.y;
            c.velY = Math.abs(c.velY) > 1.4 ? Math.abs(c.velY) * 0.28 : 0;
            c.velX *= 0.72;
            c.velZ *= 0.72;
          }
          c.mesh.rotation.x += 7 * dt;
          c.mesh.rotation.z += 5 * dt;
        }
        continue;
      }
      const dCenter = Math.hypot(truckX - c.x, truckZ - c.z);
      const dNose = Math.hypot(noseX - c.x, noseZ - c.z);
      if (dCenter < 1.05 || dNose < 0.95) {
        c.knocked = true;
        hitCone = true;
        let ox = c.x - truckX;
        let oz = c.z - truckZ;
        const l = Math.max(0.1, Math.hypot(ox, oz));
        ox /= l;
        oz /= l;
        c.velX = ox * 5.2 + fwdX * truckSpeed * 0.5;
        c.velY = 4.2;
        c.velZ = oz * 5.2 + fwdZ * truckSpeed * 0.5;
      }
    }

    let collectedPickup: 'nitro' | 'repair' | null = null;
    for (const p of this.pickups) {
      if (p.collected) continue;
      p.mesh.rotation.y = elapsed * 2.2;
      p.mesh.position.y = p.y + Math.sin(elapsed * 3.0 + p.x) * 0.16;
      if (Math.hypot(truckX - p.x, truckZ - p.z) < 1.55 || Math.hypot(noseX - p.x, noseZ - p.z) < 1.45) {
        p.collected = true;
        p.mesh.visible = false;
        collectedPickup = p.kind;
      }
    }

    return { surface, nearRockfall, hitDynamicBoulder, boulderImpact, hitCone, collectedPickup };
  }

  public clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.surfaceZones = [];
    this.rollingBoulders = [];
    this.cones = [];
    this.pickups = [];
    this.materials = [];
  }
}
