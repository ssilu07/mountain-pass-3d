import * as THREE from 'three';
import type { MapId } from './terrainMapEngine';
import type { VehicleId } from './mountainPassProgression';
import { ArcticTruck } from './truck';
import {
  buildMountainTruck,
  type CargoItemState,
  type CargoTelemetry,
  type MountainTruckRig
} from './mountainPassTruck';

interface WheelLayoutSpec {
  width: number;
  halfTrack: number;
  frontZ: number;
  rearZ: number;
  radius: number;
  tireWidth: number;
  spokeCount: number;
  caliperColor?: number;
}

interface RoofSlotSpec {
  id: number;
  labelByMap: Record<MapId, string>;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: number;
  trimColor: number;
}

function cast<T extends THREE.Object3D>(obj: T): T {
  obj.castShadow = true;
  obj.receiveShadow = true;
  return obj;
}

function makeCommonVehicleMaterials(defaultPaintHex: number, roughness = 0.22, clearcoat = 1.0) {
  const matPaint = new THREE.MeshPhysicalMaterial({
    color: defaultPaintHex,
    metalness: 0.35,
    roughness,
    clearcoat,
    clearcoatRoughness: 0.08
  });
  const matTrim = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.12
  });
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.85
  });
  const matChrome = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94
  });
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0
  });
  const matTire = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.04
  });
  const matRim = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.9
  });
  const matHeadLED = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 3.2
  });
  const matBrakeLED = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.0
  });
  const matReverseLED = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.1
  });
  const matStrap = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.45,
    metalness: 0.25,
    emissive: 0xb45309,
    emissiveIntensity: 0.25
  });

  return {
    matPaint,
    matTrim,
    matMetal,
    matChrome,
    matGlass,
    matTire,
    matRim,
    matHeadLED,
    matBrakeLED,
    matReverseLED,
    matStrap
  };
}

function attachAxlesAndWheels(
  root: THREE.Group,
  spec: WheelLayoutSpec,
  matTire: THREE.Material,
  matRim: THREE.Material,
  matMetal: THREE.Material
): { wheelSpins: THREE.Group[]; frontSteerPivots: THREE.Group[] } {
  const wheelSpins: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const matCaliper = spec.caliperColor
    ? new THREE.MeshStandardMaterial({
        color: spec.caliperColor,
        roughness: 0.3,
        metalness: 0.65
      })
    : null;

  [
    { z: spec.frontZ, isFront: true },
    { z: spec.rearZ, isFront: false }
  ].forEach((ax) => {
    [-1, 1].forEach((side) => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(side * spec.halfTrack, spec.radius, ax.z);
      root.add(steerPivot);

      if (matCaliper) {
        const caliper = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, spec.radius * 0.42, spec.radius * 0.28),
          matCaliper
        );
        caliper.position.set(side * -0.02, 0.04, -spec.radius * 0.25);
        steerPivot.add(caliper);
      }

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      const tire = cast(
        new THREE.Mesh(
          new THREE.CylinderGeometry(spec.radius, spec.radius, spec.tireWidth, 28),
          matTire
        )
      );
      tire.rotation.z = Math.PI / 2;
      spinGroup.add(tire);

      const rimR = spec.radius * 0.62;
      const hub = cast(
        new THREE.Mesh(
          new THREE.CylinderGeometry(rimR, rimR, spec.tireWidth + 0.015, 20),
          matRim
        )
      );
      hub.rotation.z = Math.PI / 2;
      spinGroup.add(hub);

      for (let b = 0; b < spec.spokeCount; b++) {
        const ang = (b / spec.spokeCount) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(spec.tireWidth + 0.03, 0.036, rimR * 0.92),
          matMetal
        );
        spoke.position.set(0, Math.cos(ang) * rimR * 0.46, Math.sin(ang) * rimR * 0.46);
        spoke.rotation.x = ang;
        spinGroup.add(spoke);
      }

      wheelSpins.push(spinGroup);
      if (ax.isFront) frontSteerPivots.push(steerPivot);
    });
  });

  return { wheelSpins, frontSteerPivots };
}

function attachLightingAndNitro(
  chassis: THREE.Group,
  headPosZ: number,
  headPosY: number,
  headSpreadX: number,
  exhaustX: number,
  exhaustY: number,
  exhaustZ: number
): {
  spotLights: THREE.SpotLight[];
  tailGlow: THREE.PointLight;
  nitroFlame: THREE.Mesh;
  nitroFlameMat: THREE.MeshBasicMaterial;
} {
  const spotLights: THREE.SpotLight[] = [];
  [-headSpreadX, headSpreadX].forEach((lx) => {
    const spot = new THREE.SpotLight(0xfffbeb, 4.8, 72, Math.PI / 5.4, 0.55, 1.2);
    spot.position.set(lx, headPosY, headPosZ + 0.08);
    spot.target.position.set(lx * 0.55, headPosY - 0.55, headPosZ + 22);
    chassis.add(spot);
    chassis.add(spot.target);
    spotLights.push(spot);
  });

  const tailGlow = new THREE.PointLight(0xef4444, 1.8, 9);
  tailGlow.position.set(0, headPosY + 0.05, exhaustZ - 0.15);
  chassis.add(tailGlow);

  const nitroFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88
  });
  const nitroFlame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.05, 12), nitroFlameMat);
  nitroFlame.rotation.x = -Math.PI / 2;
  nitroFlame.position.set(exhaustX, exhaustY, exhaustZ - 0.56);
  nitroFlame.visible = false;
  chassis.add(nitroFlame);

  return { spotLights, tailGlow, nitroFlame, nitroFlameMat };
}

function createSharedCargoRigMethods(
  chassis: THREE.Group,
  rackY: number,
  slots: RoofSlotSpec[],
  matStrap: THREE.MeshStandardMaterial,
  strapMesh: THREE.Mesh
): {
  cargoItems: CargoItemState[];
  setCargoLoadout: MountainTruckRig['setCargoLoadout'];
  repairCargo: MountainTruckRig['repairCargo'];
  resetCargo: MountainTruckRig['resetCargo'];
  joltCargo: MountainTruckRig['joltCargo'];
  updateCargo: MountainTruckRig['updateCargo'];
} {
  const cargoItems: CargoItemState[] = [];
  let activeMap: MapId = 'hairpin';
  let joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };

  function populate(mapId: MapId, scene?: THREE.Scene) {
    cargoItems.forEach((item) => {
      if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
      if (scene) scene.remove(item.mesh);
    });
    cargoItems.length = 0;

    slots.forEach((slot) => {
      const grp = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: slot.color,
        roughness: 0.45,
        metalness: 0.22
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: slot.trimColor,
        roughness: 0.35,
        metalness: 0.55
      });
      grp.add(cast(new THREE.Mesh(new THREE.BoxGeometry(slot.w, slot.h, slot.d), bodyMat)));
      const band = new THREE.Mesh(new THREE.BoxGeometry(slot.w + 0.02, 0.045, slot.d + 0.02), trimMat);
      band.position.y = slot.h * 0.28;
      grp.add(band);

      const homePos = new THREE.Vector3(slot.x, rackY + slot.h / 2, slot.z);
      grp.position.copy(homePos);
      chassis.add(grp);

      cargoItems.push({
        id: slot.id,
        label: slot.labelByMap[mapId],
        mesh: grp,
        homePos,
        offset: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        tiltX: 0,
        tiltZ: 0,
        angVelX: 0,
        angVelZ: 0,
        integrity: 1.0,
        dropped: false,
        worldVel: new THREE.Vector3(),
        worldRotVel: new THREE.Vector3()
      });
    });
    strapMesh.visible = true;
  }

  populate(activeMap);

  return {
    cargoItems,
    setCargoLoadout(mapId: MapId, scene: THREE.Scene) {
      activeMap = mapId;
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };
      populate(mapId, scene);
    },
    repairCargo(amount: number) {
      cargoItems.forEach((item) => {
        if (!item.dropped) item.integrity = Math.min(1.0, item.integrity + amount);
      });
    },
    resetCargo(scene: THREE.Scene) {
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };
      populate(activeMap, scene);
      matStrap.color.setHex(0xf59e0b);
      matStrap.emissive.setHex(0xb45309);
      matStrap.emissiveIntensity = 0.25;
    },
    joltCargo(latForce: number, fwdForce: number, upForce: number, damage: number) {
      joltBuffer.lat += latForce;
      joltBuffer.fwd += fwdForce;
      joltBuffer.up += upForce;
      joltBuffer.dmg += damage;
    },
    updateCargo(dt, latAccel, fwdAccel, bumpAccel, scene, groundSampler): CargoTelemetry {
      const springK = 31.0;
      const damp = 5.8;
      const rotSpring = 34.0;
      const rotDamp = 6.4;

      const jLat = joltBuffer.lat;
      const jFwd = joltBuffer.fwd;
      const jUp = joltBuffer.up;
      const jDmg = joltBuffer.dmg;
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };

      if (jDmg > 0) {
        for (let i = cargoItems.length - 1; i >= 0; i--) {
          if (!cargoItems[i].dropped) {
            cargoItems[i].integrity = Math.max(0, cargoItems[i].integrity - jDmg * 0.88);
            break;
          }
        }
      }

      const gMagnitude = Math.min(1.8, (Math.abs(latAccel) + Math.abs(fwdAccel) * 0.65) / 14.5);
      let justDroppedLabel: string | null = null;
      let intactCount = 0;
      let sumIntegrity = 0;

      cargoItems.forEach((item, idx) => {
        if (item.dropped) {
          item.worldVel.y -= 18.0 * dt;
          item.mesh.position.addScaledVector(item.worldVel, dt);
          item.mesh.rotation.x += item.worldRotVel.x * dt;
          item.mesh.rotation.z += item.worldRotVel.z * dt;
          const floorY = groundSampler(item.mesh.position.x, item.mesh.position.z) + 0.16;
          if (item.mesh.position.y < floorY) {
            item.mesh.position.y = floorY;
            item.worldVel.y = Math.abs(item.worldVel.y) * 0.22;
            item.worldVel.x *= 0.7;
            item.worldVel.z *= 0.7;
          }
          return;
        }

        const phaseScale = 0.88 + idx * 0.14;
        const fx = -latAccel * 0.3 * phaseScale + jLat * phaseScale;
        const fz = -fwdAccel * 0.24 * phaseScale + jFwd * phaseScale;
        const fy = bumpAccel * 0.38 * phaseScale + jUp * phaseScale;

        item.vel.x += (fx - springK * item.offset.x - damp * item.vel.x) * dt;
        item.vel.z += (fz - springK * item.offset.z - damp * item.vel.z) * dt;
        item.vel.y += (fy - 54.0 * item.offset.y - 7.5 * item.vel.y) * dt;
        item.offset.addScaledVector(item.vel, dt);
        item.offset.x = THREE.MathUtils.clamp(item.offset.x, -0.1, 0.1);
        item.offset.z = THREE.MathUtils.clamp(item.offset.z, -0.11, 0.11);
        item.offset.y = THREE.MathUtils.clamp(item.offset.y, -0.015, 0.14);

        const targetTiltZ = -latAccel * 0.034 * phaseScale + jLat * 0.04;
        const targetTiltX = fwdAccel * 0.026 * phaseScale + jFwd * 0.032;
        item.angVelZ += ((targetTiltZ - item.tiltZ) * rotSpring - item.angVelZ * rotDamp) * dt;
        item.angVelX += ((targetTiltX - item.tiltX) * rotSpring - item.angVelX * rotDamp) * dt;
        item.tiltZ = THREE.MathUtils.clamp(item.tiltZ + item.angVelZ * dt, -0.28, 0.28);
        item.tiltX = THREE.MathUtils.clamp(item.tiltX + item.angVelX * dt, -0.24, 0.24);

        if (gMagnitude > 0.84) {
          item.integrity = Math.max(0, item.integrity - (gMagnitude - 0.84) * 0.022 * dt);
        }

        if (item.integrity <= 0.001) {
          item.dropped = true;
          justDroppedLabel = item.label;
          const worldPos = new THREE.Vector3();
          const worldQuat = new THREE.Quaternion();
          item.mesh.getWorldPosition(worldPos);
          item.mesh.getWorldQuaternion(worldQuat);
          chassis.remove(item.mesh);
          scene.add(item.mesh);
          item.mesh.position.copy(worldPos);
          item.mesh.quaternion.copy(worldQuat);
          item.worldVel.set((Math.random() - 0.5) * 4, 3.4, (Math.random() - 0.5) * 4);
          item.worldRotVel.set((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5);
          return;
        }

        intactCount += 1;
        sumIntegrity += item.integrity;
        item.mesh.position.set(
          item.homePos.x + item.offset.x,
          item.homePos.y + item.offset.y,
          item.homePos.z + item.offset.z
        );
        item.mesh.rotation.set(item.tiltX, 0, item.tiltZ);
      });

      const strapStress = Math.min(1, Math.max(gMagnitude * 0.65, 1 - sumIntegrity / cargoItems.length));
      if (strapStress > 0.55) {
        matStrap.color.setHex(0xef4444);
        matStrap.emissive.setHex(0xdc2626);
        matStrap.emissiveIntensity = 0.72 + Math.sin(performance.now() * 0.015) * 0.3;
      } else {
        matStrap.color.setHex(0xf59e0b);
        matStrap.emissive.setHex(0xb45309);
        matStrap.emissiveIntensity = 0.25 + strapStress * 0.4;
      }
      strapMesh.visible = intactCount > 0;

      return {
        intactCount,
        totalCount: cargoItems.length,
        stabilityPct: Math.round((sumIntegrity / cargoItems.length) * 100),
        stressRatio: gMagnitude,
        justDroppedLabel
      };
    }
  };
}

const DEFAULT_CARGO_LABELS: Record<MapId, string> = {
  hairpin: 'Alpine Pelicase',
  canyon: 'Expedition Case',
  himalayan: 'Relief Supply Case',
  glacier: 'Cryo Thermal Pod',
  desert: 'Dakar Tool Case',
  coastal: 'Marine Dry Case',
  quarry: 'Core Sample Case',
  volcano: 'Thermal Sensor Pod'
};

export function buildTharVehicle(): MountainTruckRig {
  const truckRoot = new THREE.Group();
  const truckChassis = new THREE.Group();
  truckRoot.add(truckChassis);

  const m = makeCommonVehicleMaterials(0xc81e1e, 0.22, 1.0);
  const bodyW = 1.66;

  // 2D Thar profile (+X = Front bumper, -X = Rear tailgate)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.76, 0.44);
  bodyShape.lineTo(-1.54, 0.44);
  bodyShape.absarc(-1.14, 0.44, 0.5, Math.PI, 0, true);
  bodyShape.lineTo(0.68, 0.44);
  bodyShape.absarc(1.18, 0.44, 0.5, Math.PI, 0, true);
  bodyShape.lineTo(1.78, 0.44);
  bodyShape.lineTo(1.86, 0.64);
  bodyShape.lineTo(1.84, 1.06);
  bodyShape.lineTo(0.6, 1.12);
  bodyShape.lineTo(0.24, 1.8);
  bodyShape.lineTo(-1.58, 1.8);
  bodyShape.lineTo(-1.74, 1.08);
  bodyShape.lineTo(-1.76, 0.44);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 3
  });
  bodyGeo.translate(0, 0, -bodyW / 2);
  const bodyMesh = cast(new THREE.Mesh(bodyGeo, m.matPaint));
  bodyMesh.rotation.y = -Math.PI / 2;
  truckChassis.add(bodyMesh);

  // Matte black hardtop roof + side window glazing + flared wheel arches
  const hardTop = cast(new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.64, 1.82), m.matTrim));
  hardTop.position.set(0, 1.48, -0.68);
  truckChassis.add(hardTop);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 0.06), m.matGlass);
  windshield.position.set(0, 1.44, 0.44);
  windshield.rotation.x = -0.34;
  truckChassis.add(windshield);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.44, 1.48), m.matGlass);
  sideGlass.position.set(0, 1.46, -0.62);
  truckChassis.add(sideGlass);

  // 7-slot iconic Thar grille & Halo LED round headlights (+Z front)
  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.44, 0.08), m.matTrim);
  frontGrille.position.set(0, 0.88, 1.88);
  truckChassis.add(frontGrille);
  for (let i = -3; i <= 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.1), m.matChrome);
    slat.position.set(i * 0.11, 0.88, 1.9);
    truckChassis.add(slat);
  }
  [-0.58, 0.58].forEach((hx) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18), m.matHeadLED);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(hx, 0.9, 1.9);
    truckChassis.add(ring);
  });

  // Heavy front & rear bumpers + side fender flares
  const frontBumper = cast(new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.24), m.matTrim));
  frontBumper.position.set(0, 0.44, 1.9);
  truckChassis.add(frontBumper);
  const rearBumper = cast(new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.22, 0.22), m.matTrim));
  rearBumper.position.set(0, 0.44, -1.82);
  truckChassis.add(rearBumper);

  [1.18, -1.14].forEach((zAx) => {
    [-0.86, 0.86].forEach((sx) => {
      const flare = cast(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.96), m.matTrim));
      flare.position.set(sx, 0.88, zAx);
      truckChassis.add(flare);
    });
  });

  // Rear tailgate mounted spare tire
  const spareTire = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 22), m.matTire));
  spareTire.rotation.x = Math.PI / 2;
  spareTire.position.set(0, 0.96, -1.94);
  truckChassis.add(spareTire);

  // Rear tail LEDs
  [-0.72, 0.72].forEach((tx) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.08), m.matBrakeLED);
    tail.position.set(tx, 0.82, -1.82);
    truckChassis.add(tail);
  });
  [-0.58, 0.58].forEach((rx) => {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.08), m.matReverseLED);
    rev.position.set(rx, 0.48, -1.9);
    truckChassis.add(rev);
  });

  // Roof expedition rack + cargo cases
  const rack = cast(new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 1.56), m.matMetal));
  rack.position.set(0, 1.84, -0.68);
  truckChassis.add(rack);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.08), m.matStrap);
  strap.position.set(0, 2.18, -0.68);
  truckChassis.add(strap);

  const { wheelSpins, frontSteerPivots } = attachAxlesAndWheels(
    truckRoot,
    { width: bodyW, halfTrack: 0.9, frontZ: 1.18, rearZ: -1.14, radius: 0.42, tireWidth: 0.3, spokeCount: 5, caliperColor: 0xef4444 },
    m.matTire,
    m.matRim,
    m.matMetal
  );
  const { spotLights, tailGlow, nitroFlame, nitroFlameMat } = attachLightingAndNitro(
    truckChassis,
    1.88,
    0.9,
    0.58,
    -0.52,
    0.34,
    -1.88
  );

  const cargoCtrl = createSharedCargoRigMethods(
    truckChassis,
    1.87,
    [
      { id: 0, labelByMap: DEFAULT_CARGO_LABELS, x: -0.32, z: -0.45, w: 0.56, h: 0.34, d: 0.66, color: 0xb45309, trimColor: 0xf59e0b },
      { id: 1, labelByMap: DEFAULT_CARGO_LABELS, x: 0.32, z: -0.95, w: 0.56, h: 0.32, d: 0.62, color: 0x1e293b, trimColor: 0x38bdf8 }
    ],
    m.matStrap,
    strap
  );

  return {
    truckRoot,
    truckChassis,
    wheelSpins,
    frontSteerPivots,
    spotLights,
    tailGlow,
    matPaint: m.matPaint,
    matHeadLED: m.matHeadLED,
    matBrakeLED: m.matBrakeLED,
    matReverseLED: m.matReverseLED,
    materials: Object.values(m),
    cargoItems: cargoCtrl.cargoItems,
    setLightsEnabled(enabled: boolean) {
      m.matHeadLED.emissiveIntensity = enabled ? 3.2 : 0.15;
      spotLights.forEach((s) => (s.intensity = enabled ? 4.8 : 0));
      tailGlow.intensity = enabled ? 1.8 : 0;
    },
    setPaintColor(hex: string) {
      m.matPaint.color.set(hex);
    },
    setNitroActive(active: boolean, elapsed: number) {
      nitroFlame.visible = active;
      if (active) {
        const p = 0.9 + Math.sin(elapsed * 42) * 0.25;
        nitroFlame.scale.set(p, 0.9 + Math.cos(elapsed * 34) * 0.25, p);
        nitroFlameMat.color.setHex(Math.sin(elapsed * 28) > 0 ? 0x38bdf8 : 0xf59e0b);
      }
    },
    setCargoLoadout: cargoCtrl.setCargoLoadout,
    repairCargo: cargoCtrl.repairCargo,
    resetCargo: cargoCtrl.resetCargo,
    joltCargo: cargoCtrl.joltCargo,
    updateCargo: cargoCtrl.updateCargo
  };
}

export function buildGWagonVehicle(): MountainTruckRig {
  const truckRoot = new THREE.Group();
  const truckChassis = new THREE.Group();
  truckRoot.add(truckChassis);

  const m = makeCommonVehicleMaterials(0x1f2937, 0.14, 1.0);
  const bodyW = 1.82;

  // Mercedes-AMG G63 profile (+X = front, -X = rear)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.02, 0.36);
  bodyShape.lineTo(-1.78, 0.36);
  bodyShape.absarc(-1.3, 0.4, 0.48, Math.PI, 0, true);
  bodyShape.lineTo(0.84, 0.36);
  bodyShape.absarc(1.34, 0.4, 0.48, Math.PI, 0, true);
  bodyShape.lineTo(1.98, 0.36);
  bodyShape.lineTo(2.04, 0.62);
  bodyShape.lineTo(2.0, 1.24);
  bodyShape.lineTo(0.64, 1.28);
  bodyShape.lineTo(0.32, 1.94);
  bodyShape.lineTo(-1.9, 1.94);
  bodyShape.lineTo(-2.02, 1.22);
  bodyShape.lineTo(-2.02, 0.36);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.035,
    bevelSegments: 3
  });
  bodyGeo.translate(0, 0, -bodyW / 2);
  const bodyMesh = cast(new THREE.Mesh(bodyGeo, m.matPaint));
  bodyMesh.rotation.y = -Math.PI / 2;
  truckChassis.add(bodyMesh);

  // Dark tinted panoramic cabin glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.56, 0.06), m.matGlass);
  windshield.position.set(0, 1.6, 0.48);
  windshield.rotation.x = -0.3;
  truckChassis.add(windshield);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.48, 2.02), m.matGlass);
  sideGlass.position.set(0, 1.6, -0.78);
  truckChassis.add(sideGlass);

  // Panamericana vertical chrome grille + circular DRLs
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.44, 0.08), m.matTrim);
  grille.position.set(0, 0.94, 2.03);
  truckChassis.add(grille);
  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.1), m.matChrome);
    slat.position.set(i * 0.095, 0.94, 2.05);
    truckChassis.add(slat);
  }
  const star = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 16), m.matChrome);
  star.rotation.x = Math.PI / 2;
  star.position.set(0, 0.94, 2.07);
  truckChassis.add(star);

  [-0.72, 0.72].forEach((hx) => {
    const drl = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 8, 20), m.matHeadLED);
    drl.position.set(hx, 0.94, 2.06);
    truckChassis.add(drl);
  });

  // Side AMG twin exhaust steps + rear spare tire cover
  [-0.96, 0.96].forEach((sx) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 1.56), m.matChrome);
    step.position.set(sx, 0.34, 0.02);
    truckChassis.add(step);
  });

  const spareCover = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 24), m.matPaint));
  spareCover.rotation.x = Math.PI / 2;
  spareCover.position.set(0, 1.06, -2.14);
  truckChassis.add(spareCover);
  const spareRing = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 24), m.matChrome);
  spareRing.rotation.x = Math.PI / 2;
  spareRing.position.set(0, 1.06, -2.14);
  truckChassis.add(spareRing);

  [-0.76, 0.76].forEach((tx) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), m.matBrakeLED);
    tail.position.set(tx, 0.74, -2.04);
    truckChassis.add(tail);
  });
  [-0.56, 0.56].forEach((rx) => {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.08), m.matReverseLED);
    rev.position.set(rx, 0.52, -2.04);
    truckChassis.add(rev);
  });

  // AMG Roof Expedition Rack + Cargo
  const rack = cast(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.85), m.matMetal));
  rack.position.set(0, 1.98, -0.78);
  truckChassis.add(rack);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.04, 0.08), m.matStrap);
  strap.position.set(0, 2.32, -0.78);
  truckChassis.add(strap);

  const { wheelSpins, frontSteerPivots } = attachAxlesAndWheels(
    truckRoot,
    { width: bodyW, halfTrack: 0.96, frontZ: 1.34, rearZ: -1.3, radius: 0.4, tireWidth: 0.3, spokeCount: 7, caliperColor: 0xdc2626 },
    m.matTire,
    m.matRim,
    m.matMetal
  );
  const { spotLights, tailGlow, nitroFlame, nitroFlameMat } = attachLightingAndNitro(
    truckChassis,
    2.04,
    0.94,
    0.72,
    0.0,
    0.36,
    -2.08
  );

  const cargoCtrl = createSharedCargoRigMethods(
    truckChassis,
    2.01,
    [
      { id: 0, labelByMap: DEFAULT_CARGO_LABELS, x: -0.38, z: -0.38, w: 0.62, h: 0.32, d: 0.72, color: 0x0f172a, trimColor: 0xf59e0b },
      { id: 1, labelByMap: DEFAULT_CARGO_LABELS, x: 0.38, z: -0.46, w: 0.58, h: 0.3, d: 0.68, color: 0x334155, trimColor: 0x38bdf8 },
      { id: 2, labelByMap: DEFAULT_CARGO_LABELS, x: 0, z: -1.24, w: 1.12, h: 0.28, d: 0.58, color: 0xb45309, trimColor: 0xe2e8f0 }
    ],
    m.matStrap,
    strap
  );

  return {
    truckRoot,
    truckChassis,
    wheelSpins,
    frontSteerPivots,
    spotLights,
    tailGlow,
    matPaint: m.matPaint,
    matHeadLED: m.matHeadLED,
    matBrakeLED: m.matBrakeLED,
    matReverseLED: m.matReverseLED,
    materials: Object.values(m),
    cargoItems: cargoCtrl.cargoItems,
    setLightsEnabled(enabled: boolean) {
      m.matHeadLED.emissiveIntensity = enabled ? 3.2 : 0.15;
      spotLights.forEach((s) => (s.intensity = enabled ? 4.8 : 0));
      tailGlow.intensity = enabled ? 1.8 : 0;
    },
    setPaintColor(hex: string) {
      m.matPaint.color.set(hex);
    },
    setNitroActive(active: boolean, elapsed: number) {
      nitroFlame.visible = active;
      if (active) {
        const p = 0.95 + Math.sin(elapsed * 44) * 0.25;
        nitroFlame.scale.set(p, 0.95 + Math.cos(elapsed * 38) * 0.25, p);
        nitroFlameMat.color.setHex(Math.sin(elapsed * 30) > 0 ? 0x38bdf8 : 0xf59e0b);
      }
    },
    setCargoLoadout: cargoCtrl.setCargoLoadout,
    repairCargo: cargoCtrl.repairCargo,
    resetCargo: cargoCtrl.resetCargo,
    joltCargo: cargoCtrl.joltCargo,
    updateCargo: cargoCtrl.updateCargo
  };
}

export function buildPorscheVehicle(): MountainTruckRig {
  const truckRoot = new THREE.Group();
  const truckChassis = new THREE.Group();
  truckRoot.add(truckChassis);

  const m = makeCommonVehicleMaterials(0x0284c7, 0.1, 1.0);
  const bodyW = 1.82;

  // Porsche 911 GT3 fastback aerodynamic silhouette (+X = front nose, -X = rear engine deck)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.0, 0.24);
  bodyShape.lineTo(-1.7, 0.24);
  bodyShape.absarc(-1.26, 0.34, 0.4, Math.PI, 0, true);
  bodyShape.lineTo(0.84, 0.24);
  bodyShape.absarc(1.28, 0.34, 0.4, Math.PI, 0, true);
  bodyShape.lineTo(1.96, 0.22);
  bodyShape.lineTo(2.04, 0.4);
  bodyShape.quadraticCurveTo(1.56, 0.72, 0.7, 0.78);
  bodyShape.quadraticCurveTo(0.18, 1.24, -0.34, 1.24);
  bodyShape.quadraticCurveTo(-1.12, 1.18, -1.86, 0.86);
  bodyShape.lineTo(-2.0, 0.56);
  bodyShape.lineTo(-2.0, 0.24);

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 4
  });
  bodyGeo.translate(0, 0, -bodyW / 2);
  const bodyMesh = cast(new THREE.Mesh(bodyGeo, m.matPaint));
  bodyMesh.rotation.y = -Math.PI / 2;
  truckChassis.add(bodyMesh);

  // Front carbon splitter + side skirts
  const splitter = cast(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.3), m.matTrim));
  splitter.position.set(0, 0.2, 1.98);
  truckChassis.add(splitter);

  // Tinted canopy glass
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 1.48), m.matGlass);
  canopy.position.set(0, 1.02, -0.18);
  truckChassis.add(canopy);

  // Swan-neck carbon GT3 rear wing (-Z)
  [-0.48, 0.48].forEach((px) => {
    const pylon = cast(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.22), m.matTrim));
    pylon.position.set(px, 1.04, -1.78);
    truckChassis.add(pylon);
  });
  const wingBlade = cast(new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.05, 0.34), m.matTrim));
  wingBlade.position.set(0, 1.24, -1.84);
  wingBlade.rotation.x = 0.08;
  truckChassis.add(wingBlade);

  // Quad-LED Porsche headlights + full-width rear LED lightbar
  [-0.7, 0.7].forEach((hx) => {
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), m.matHeadLED);
    pod.scale.set(1.0, 0.72, 1.4);
    pod.position.set(hx, 0.56, 1.78);
    truckChassis.add(pod);
  });
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.065, 0.08), m.matBrakeLED);
  lightBar.position.set(0, 0.72, -2.02);
  truckChassis.add(lightBar);

  [-0.36, 0.36].forEach((rx) => {
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.08), m.matReverseLED);
    rev.position.set(rx, 0.44, -2.02);
    truckChassis.add(rev);
  });

  // Roof aero rack bar + sleek roof cargo pod
  const aeroRack = cast(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.04, 0.86), m.matMetal));
  aeroRack.position.set(0, 1.27, -0.34);
  truckChassis.add(aeroRack);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.035, 0.06), m.matStrap);
  strap.position.set(0, 1.52, -0.34);
  truckChassis.add(strap);

  const { wheelSpins, frontSteerPivots } = attachAxlesAndWheels(
    truckRoot,
    { width: bodyW, halfTrack: 0.94, frontZ: 1.28, rearZ: -1.26, radius: 0.34, tireWidth: 0.32, spokeCount: 10, caliperColor: 0xfacc15 },
    m.matTire,
    m.matRim,
    m.matMetal
  );
  const { spotLights, tailGlow, nitroFlame, nitroFlameMat } = attachLightingAndNitro(
    truckChassis,
    1.86,
    0.58,
    0.7,
    0.0,
    0.3,
    -2.04
  );

  const cargoCtrl = createSharedCargoRigMethods(
    truckChassis,
    1.29,
    [
      { id: 0, labelByMap: DEFAULT_CARGO_LABELS, x: -0.26, z: -0.34, w: 0.48, h: 0.22, d: 0.78, color: 0x0f172a, trimColor: 0x38bdf8 },
      { id: 1, labelByMap: DEFAULT_CARGO_LABELS, x: 0.28, z: -0.34, w: 0.46, h: 0.22, d: 0.74, color: 0x334155, trimColor: 0xfacc15 }
    ],
    m.matStrap,
    strap
  );

  return {
    truckRoot,
    truckChassis,
    wheelSpins,
    frontSteerPivots,
    spotLights,
    tailGlow,
    matPaint: m.matPaint,
    matHeadLED: m.matHeadLED,
    matBrakeLED: m.matBrakeLED,
    matReverseLED: m.matReverseLED,
    materials: Object.values(m),
    cargoItems: cargoCtrl.cargoItems,
    setLightsEnabled(enabled: boolean) {
      m.matHeadLED.emissiveIntensity = enabled ? 3.2 : 0.15;
      spotLights.forEach((s) => (s.intensity = enabled ? 5.2 : 0));
      tailGlow.intensity = enabled ? 2.0 : 0;
    },
    setPaintColor(hex: string) {
      m.matPaint.color.set(hex);
    },
    setNitroActive(active: boolean, elapsed: number) {
      nitroFlame.visible = active;
      if (active) {
        const p = 1.0 + Math.sin(elapsed * 48) * 0.28;
        nitroFlame.scale.set(p, 1.15 + Math.cos(elapsed * 40) * 0.28, p);
        nitroFlameMat.color.setHex(Math.sin(elapsed * 32) > 0 ? 0x38bdf8 : 0xa855f7);
      }
    },
    setCargoLoadout: cargoCtrl.setCargoLoadout,
    repairCargo: cargoCtrl.repairCargo,
    resetCargo: cargoCtrl.resetCargo,
    joltCargo: cargoCtrl.joltCargo,
    updateCargo: cargoCtrl.updateCargo
  };
}

export function buildQT08MountainVehicle(): MountainTruckRig {
  const truckRoot = new THREE.Group();
  const truckChassis = new THREE.Group();
  truckRoot.add(truckChassis);

  const qt = new ArcticTruck({
    id: 'arctic-white',
    name: 'Arctic White',
    bodyHex: '#f4f7fb',
    chassisHex: '#1b6fe5',
    accentHex: '#ff6b2b'
  });
  qt.root.scale.setScalar(0.68);
  truckChassis.add(qt.root);

  const m = makeCommonVehicleMaterials(0xf4f7fb, 0.28, 0.6);
  const wheelSpins = qt.wheels.map((w) => w.spinGroup);
  const frontSteerPivots = qt.wheels.filter((w) => w.isFront).map((w) => w.pivot);

  const spotLights: THREE.SpotLight[] = [];
  const tailGlow = new THREE.PointLight(0xff2222, 2.0, 9);
  tailGlow.position.set(0, 0.85, -2.05);
  truckChassis.add(tailGlow);

  const strap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.04, 0.08), m.matStrap);
  strap.position.set(0, 1.56, -1.04);
  truckChassis.add(strap);

  const cargoCtrl = createSharedCargoRigMethods(
    truckChassis,
    1.46,
    [
      { id: 0, labelByMap: { hairpin: 'Arctic Fuel Cell', canyon: 'Survey Pod', himalayan: 'Oxygen Pack', glacier: 'Ice Core', desert: 'Coolant Drum', coastal: 'Beacon Battery', quarry: 'Sensor Crate', volcano: 'Thermal Pod' }, x: -0.34, z: -0.75, w: 0.42, h: 0.28, d: 0.48, color: 0x0284c7, trimColor: 0xe2e8f0 },
      { id: 1, labelByMap: { hairpin: 'Supply Crate', canyon: 'Timber Kit', himalayan: 'Relief Box', glacier: 'Thermal Case', desert: 'Water Tank', coastal: 'Buoy Gear', quarry: 'Core Box', volcano: 'Basalt Case' }, x: 0.34, z: -0.75, w: 0.42, h: 0.28, d: 0.48, color: 0x1e293b, trimColor: 0xff6b2b },
      { id: 2, labelByMap: { hairpin: 'Spare Tire', canyon: 'Cable Reel', himalayan: 'Med Kit', glacier: 'Heater Unit', desert: 'Filter Pack', coastal: 'Radar Unit', quarry: 'Tool Chest', volcano: 'Coolant Unit' }, x: -0.34, z: -1.32, w: 0.42, h: 0.26, d: 0.44, color: 0x334155, trimColor: 0x38bdf8 },
      { id: 3, labelByMap: { hairpin: 'Tool Case', canyon: 'Winch Box', himalayan: 'Ration Crate', glacier: 'Solar Cell', desert: 'Parts Box', coastal: 'Anchor Kit', quarry: 'Drill Head', volcano: 'Lava Probe' }, x: 0.34, z: -1.32, w: 0.42, h: 0.26, d: 0.44, color: 0x475569, trimColor: 0xfbbf24 }
    ],
    m.matStrap,
    strap
  );

  const collectedMaterials: THREE.Material[] = [...Object.values(m)];
  qt.root.traverse((obj: THREE.Object3D) => {
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (mat && !collectedMaterials.includes(mat)) collectedMaterials.push(mat);
      });
    }
  });

  return {
    truckRoot,
    truckChassis,
    wheelSpins,
    frontSteerPivots,
    spotLights,
    tailGlow,
    matPaint: m.matPaint,
    matHeadLED: m.matHeadLED,
    matBrakeLED: m.matBrakeLED,
    matReverseLED: m.matReverseLED,
    materials: collectedMaterials,
    cargoItems: cargoCtrl.cargoItems,
    setLightsEnabled(enabled: boolean) {
      qt.setHeadlightsEnabled(enabled, enabled ? 1.0 : 0.15);
      tailGlow.intensity = enabled ? 2.0 : 0;
    },
    setPaintColor(hex: string) {
      m.matPaint.color.set(hex);
      qt.root.traverse((obj: THREE.Object3D) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          if (obj.material.color.getHex() === 0xf4f7fb || obj.userData.isQtBody) {
            obj.userData.isQtBody = true;
            obj.material.color.set(hex);
          }
        }
      });
    },
    setNitroActive(active: boolean, elapsed: number) {
      qt.updateVisuals(0.016, [0, 0, 0, 0, 0, 0], 0, 0, active, false, elapsed);
    },
    setCargoLoadout: cargoCtrl.setCargoLoadout,
    repairCargo: cargoCtrl.repairCargo,
    resetCargo: cargoCtrl.resetCargo,
    joltCargo: cargoCtrl.joltCargo,
    updateCargo: cargoCtrl.updateCargo
  };
}

export function createVehicleRig(vehicleId: VehicleId): MountainTruckRig {
  switch (vehicleId) {
    case 'qt08':
      return buildQT08MountainVehicle();
    case 'thar':
      return buildTharVehicle();
    case 'gwagon':
      return buildGWagonVehicle();
    case 'porsche':
      return buildPorscheVehicle();
    case 'truck':
    default:
      return buildMountainTruck();
  }
}
