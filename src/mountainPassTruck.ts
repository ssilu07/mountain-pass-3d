import * as THREE from 'three';
import type { MapId } from './terrainMapEngine';

export interface CargoItemState {
  id: number;
  label: string;
  mesh: THREE.Group;
  homePos: THREE.Vector3;
  offset: THREE.Vector3;
  vel: THREE.Vector3;
  tiltX: number;
  tiltZ: number;
  angVelX: number;
  angVelZ: number;
  integrity: number;
  dropped: boolean;
  worldVel: THREE.Vector3;
  worldRotVel: THREE.Vector3;
}

export interface CargoTelemetry {
  intactCount: number;
  totalCount: number;
  stabilityPct: number;
  stressRatio: number;
  justDroppedLabel: string | null;
}

export interface MountainTruckRig {
  truckRoot: THREE.Group;
  truckChassis: THREE.Group;
  wheelSpins: THREE.Group[];
  frontSteerPivots: THREE.Group[];
  spotLights: THREE.SpotLight[];
  tailGlow: THREE.PointLight;
  matPaint: THREE.MeshPhysicalMaterial;
  matHeadLED: THREE.MeshStandardMaterial;
  matBrakeLED: THREE.MeshStandardMaterial;
  matReverseLED: THREE.MeshStandardMaterial;
  materials: THREE.Material[];
  cargoItems: CargoItemState[];
  setLightsEnabled: (enabled: boolean) => void;
  setPaintColor: (hex: string) => void;
  setNitroActive: (active: boolean, elapsed: number) => void;
  setCargoLoadout: (mapId: MapId, scene: THREE.Scene) => void;
  repairCargo: (amount: number) => void;
  resetCargo: (scene: THREE.Scene) => void;
  joltCargo: (latForce: number, fwdForce: number, upForce: number, damage: number) => void;
  updateCargo: (
    dt: number,
    latAccel: number,
    fwdAccel: number,
    bumpAccel: number,
    scene: THREE.Scene,
    groundSampler: (x: number, z: number) => number
  ) => CargoTelemetry;
}

export function buildMountainTruck(): MountainTruckRig {
  const truckRoot = new THREE.Group();
  const truckChassis = new THREE.Group();
  truckRoot.add(truckChassis);

  const matPaint = new THREE.MeshPhysicalMaterial({
    color: 0xd97706,
    metalness: 0.45,
    roughness: 0.26,
    clearcoat: 0.8
  });
  const matMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.65 });
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84
  });
  const matWood = new THREE.MeshStandardMaterial({ color: 0x784b2a, roughness: 0.85 });
  const matCrate = new THREE.MeshStandardMaterial({ color: 0x8b6f47, roughness: 0.82 });
  const matDrum = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.45, metalness: 0.4 });
  const matTire = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.88 });
  const matRim = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.85 });
  const matHeadLED = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbeb, emissiveIntensity: 3.0 });
  const matBrakeLED = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xff1111, emissiveIntensity: 1.6 });
  const matReverseLED = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffffff, emissiveIntensity: 0.2 });

  function cast<T extends THREE.Object3D>(m: T): T {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Heavy Ladder Chassis Frame
  const frameBeam = cast(new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 4.18), matMetal));
  frameBeam.position.set(0, 0.48, 0);
  truckChassis.add(frameBeam);

  // Front Cab, Hood & Bull-Bar (+Z is forward)
  const engineHood = cast(new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 0.94), matPaint));
  engineHood.position.set(0, 0.84, 1.48);
  truckChassis.add(engineHood);

  const grille = cast(new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.44, 0.08), matMetal));
  grille.position.set(0, 0.82, 1.95);
  truckChassis.add(grille);

  const bumper = cast(new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.26), matMetal));
  bumper.position.set(0, 0.48, 2.02);
  truckChassis.add(bumper);

  // Steel Winch Bull-Bar
  const bullBar = cast(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.08), matMetal));
  bullBar.position.set(0, 0.72, 2.12);
  truckChassis.add(bullBar);

  const cabBody = cast(new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.98, 1.14), matPaint));
  cabBody.position.set(0, 1.08, 0.58);
  truckChassis.add(cabBody);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.46, 0.06), matGlass);
  windshield.position.set(0, 1.32, 1.15);
  windshield.rotation.x = -0.18;
  truckChassis.add(windshield);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 0.72), matGlass);
  sideWin.position.set(0, 1.32, 0.58);
  truckChassis.add(sideWin);

  // Roof Rack + 4 Floodlight Pods + Marker Lights + Mirrors + Snorkel + Exhaust Stack
  const roofRack = cast(new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.96), matMetal));
  roofRack.position.set(0, 1.6, 0.56);
  truckChassis.add(roofRack);

  [-0.5, -0.18, 0.18, 0.5].forEach((lx) => {
    const pod = cast(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.12), matMetal));
    pod.position.set(lx, 1.68, 0.98);
    truckChassis.add(pod);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.03), matHeadLED);
    lens.position.set(lx, 1.68, 1.045);
    truckChassis.add(lens);
  });

  [-0.88, 0.88].forEach((sx) => {
    const mirror = cast(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.06), matMetal));
    mirror.position.set(sx, 1.24, 1.02);
    truckChassis.add(mirror);
  });

  const exhaustPipe = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.22, 10), matRim));
  exhaustPipe.position.set(-0.84, 1.25, 0.04);
  truckChassis.add(exhaustPipe);

  const nitroFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9
  });
  const nitroFlame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.42, 10), nitroFlameMat);
  nitroFlame.position.set(-0.84, 2.05, 0.04);
  nitroFlame.visible = false;
  truckChassis.add(nitroFlame);

  const snorkel = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.04, 10), matMetal));
  snorkel.position.set(0.84, 1.18, 0.92);
  truckChassis.add(snorkel);

  // Headlights, Taillights, Reverse Lights & Real SpotLights
  const spotLights: THREE.SpotLight[] = [];
  const tailGlow = new THREE.PointLight(0xff2222, 1.8, 8.0, 2.0);
  tailGlow.position.set(0, 0.72, -2.35);
  truckChassis.add(tailGlow);

  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), matHeadLED);
    hl.position.set(hx, 0.76, 1.96);
    truckChassis.add(hl);

    const spot = new THREE.SpotLight(0xfffbeb, 4.8, 46, Math.PI * 0.24, 0.45, 1.25);
    spot.position.set(hx, 0.8, 2.02);
    const targetObj = new THREE.Object3D();
    targetObj.position.set(hx * 0.5, 0.1, 14.5);
    truckChassis.add(targetObj);
    spot.target = targetObj;
    truckChassis.add(spot);
    spotLights.push(spot);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.06), matBrakeLED);
    tl.position.set(hx, 0.58, -2.09);
    truckChassis.add(tl);

    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.06), matReverseLED);
    rl.position.set(hx * 0.62, 0.58, -2.09);
    truckChassis.add(rl);
  });

  // Rear Cargo Bed + Strapped Expedition Crates & Fuel Drum
  const bedFloor = cast(new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 2.16), matWood));
  bedFloor.position.set(0, 0.62, -1.04);
  truckChassis.add(bedFloor);

  [-0.81, 0.81].forEach((wx) => {
    const sideWall = cast(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 2.16), matWood));
    sideWall.position.set(wx, 0.89, -1.04);
    truckChassis.add(sideWall);
  });
  const backGate = cast(new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.44, 0.06), matWood));
  backGate.position.set(0, 0.89, -2.1);
  truckChassis.add(backGate);

  const matStrap = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xb45309,
    emissiveIntensity: 0.25,
    roughness: 0.6
  });

  // Custom Cargo Materials for Different Level Loadouts
  const matSteelCase = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const matTarp = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.86 });
  const matCryo = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.18,
    clearcoat: 0.9
  });
  const matSilver = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.78 });
  const matRedCan = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.25 });
  const matHazmat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5, metalness: 0.35 });
  const matMarine = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.15 });

  // Two tension ratchet straps spanning across the cargo bed
  const strap1 = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.035, 0.07), matStrap);
  strap1.position.set(0, 1.24, -0.74);
  truckChassis.add(strap1);

  const strap2 = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.035, 0.07), matStrap);
  strap2.position.set(0, 1.15, -1.56);
  truckChassis.add(strap2);

  const cargoItems: CargoItemState[] = [];

  function makeBoxItem(
    id: number,
    label: string,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bodyMat: THREE.Material,
    trimMat: THREE.Material
  ): CargoItemState {
    const grp = new THREE.Group();
    grp.add(cast(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat)));
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.025, 0.07, d + 0.025), trimMat);
    trim.position.y = h * 0.32;
    grp.add(trim);
    const homePos = new THREE.Vector3(x, 0.68 + h / 2, z);
    grp.position.copy(homePos);
    truckChassis.add(grp);
    return {
      id,
      label,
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
    };
  }

  function makeDrumItem(
    id: number,
    label: string,
    x: number,
    z: number,
    r: number,
    h: number,
    bodyMat: THREE.Material,
    ribMat: THREE.Material
  ): CargoItemState {
    const grp = new THREE.Group();
    grp.add(cast(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), bodyMat)));
    [-h * 0.24, h * 0.24].forEach((ry) => {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(r + 0.005, 0.018, 6, 18), ribMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.y = ry;
      grp.add(rib);
    });
    const homePos = new THREE.Vector3(x, 0.68 + h / 2, z);
    grp.position.copy(homePos);
    truckChassis.add(grp);
    return {
      id,
      label,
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
    };
  }

  function populateCargoLoadout(mapId: MapId, scene?: THREE.Scene): void {
    cargoItems.forEach((item) => {
      if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
      if (scene) scene.remove(item.mesh);
    });
    cargoItems.length = 0;

    if (mapId === 'hairpin') {
      cargoItems.push(
        makeBoxItem(0, 'Expedition Crate A', -0.34, -0.66, 0.74, 0.54, 0.74, matCrate, matWood),
        makeBoxItem(1, 'Expedition Crate B', 0.36, -0.82, 0.64, 0.46, 0.66, matCrate, matStrap),
        makeBoxItem(2, 'Alpine Gear Chest', -0.26, -1.56, 0.8, 0.44, 0.6, matWood, matStrap),
        makeDrumItem(3, 'Fuel Drum', 0.4, -1.58, 0.24, 0.62, matDrum, matMetal)
      );
    } else if (mapId === 'canyon') {
      cargoItems.push(
        makeBoxItem(0, 'Steel Case A', -0.34, -0.68, 0.74, 0.48, 0.74, matSteelCase, matRim),
        makeBoxItem(1, 'Steel Case B', 0.38, -0.76, 0.64, 0.56, 0.68, matSteelCase, matStrap),
        makeBoxItem(2, 'Ammo Chest', -0.22, -1.56, 0.78, 0.44, 0.58, matTarp, matMetal),
        makeDrumItem(3, 'Red Jerrycan', 0.44, -1.56, 0.22, 0.58, matRedCan, matMetal)
      );
    } else if (mapId === 'himalayan') {
      cargoItems.push(
        makeBoxItem(0, 'Relief Tarp Pack A', -0.34, -0.68, 0.76, 0.5, 0.72, matTarp, matCrate),
        makeDrumItem(1, 'Oxygen Tank A', 0.4, -0.72, 0.2, 0.68, matHazmat, matMetal),
        makeBoxItem(2, 'Medical Supply Box', -0.24, -1.56, 0.78, 0.44, 0.58, matSilver, matRedCan),
        makeDrumItem(3, 'Oxygen Tank B', 0.42, -1.58, 0.2, 0.66, matHazmat, matMetal)
      );
    } else if (mapId === 'glacier') {
      cargoItems.push(
        makeBoxItem(0, 'Cryo Ice Pod A', -0.34, -0.68, 0.72, 0.56, 0.72, matCryo, matSilver),
        makeBoxItem(1, 'Cryo Ice Pod B', 0.36, -0.78, 0.66, 0.52, 0.68, matCryo, matSilver),
        makeBoxItem(2, 'Thermal Battery', -0.24, -1.56, 0.76, 0.46, 0.6, matSilver, matCryo),
        makeBoxItem(3, 'Rescue Beacon Box', 0.4, -1.56, 0.48, 0.44, 0.52, matRedCan, matSilver)
      );
    } else if (mapId === 'desert') {
      cargoItems.push(
        makeBoxItem(0, 'Safari Crate A', -0.34, -0.66, 0.74, 0.5, 0.7, matCrate, matWood),
        makeDrumItem(1, 'Water Barrel', 0.4, -0.72, 0.24, 0.6, matMarine, matWood),
        makeBoxItem(2, 'Desert Ration Box', -0.26, -1.56, 0.78, 0.44, 0.6, matWood, matStrap),
        makeDrumItem(3, 'Spare Fuel Can', 0.4, -1.58, 0.22, 0.58, matRedCan, matMetal)
      );
    } else if (mapId === 'coastal') {
      cargoItems.push(
        makeBoxItem(0, 'Marine Cooler A', -0.34, -0.68, 0.74, 0.48, 0.72, matMarine, matSilver),
        makeBoxItem(1, 'Marine Cooler B', 0.38, -0.76, 0.64, 0.44, 0.66, matSilver, matMarine),
        makeBoxItem(2, 'Lifebuoy Crate', -0.24, -1.56, 0.76, 0.42, 0.58, matRedCan, matSilver),
        makeDrumItem(3, 'Buoyancy Drum', 0.42, -1.58, 0.23, 0.6, matMarine, matSilver)
      );
    } else {
      // 'quarry'
      cargoItems.push(
        makeDrumItem(0, 'Hazmat Ore Drum A', -0.38, -0.7, 0.26, 0.66, matHazmat, matMetal),
        makeDrumItem(1, 'Hazmat Ore Drum B', 0.36, -0.7, 0.26, 0.66, matHazmat, matMetal),
        makeBoxItem(2, 'Rock Core Vault', -0.26, -1.56, 0.82, 0.54, 0.66, matSteelCase, matHazmat),
        makeDrumItem(3, 'Core Sample Can', 0.42, -1.56, 0.22, 0.6, matRedCan, matMetal)
      );
    }

    strap1.visible = true;
    strap2.visible = true;
  }

  let activeLoadoutMap: MapId = 'hairpin';
  populateCargoLoadout(activeLoadoutMap);

  // 6 Off-Road Wheels (Steerable Front Axle + Dual Rear Axles)
  const wheelSpins: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  [
    { z: 1.36, isFront: true },
    { z: -0.84, isFront: false },
    { z: -1.68, isFront: false }
  ].forEach((ax) => {
    [-1, 1].forEach((side) => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(side * 0.85, 0.38, ax.z);
      truckRoot.add(steerPivot);

      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);

      const tire = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.29, 24), matTire));
      tire.rotation.z = Math.PI / 2;
      spinGroup.add(tire);

      const hub = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.31, 14), matRim));
      hub.rotation.z = Math.PI / 2;
      spinGroup.add(hub);

      for (let b = 0; b < 6; b++) {
        const ang = (b / 6) * Math.PI * 2;
        const lug = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.042, 0.042), matMetal);
        lug.position.set(0, Math.cos(ang) * 0.125, Math.sin(ang) * 0.125);
        spinGroup.add(lug);
      }

      wheelSpins.push(spinGroup);
      if (ax.isFront) frontSteerPivots.push(steerPivot);
    });
  });

  const materials: THREE.Material[] = [
    matPaint,
    matMetal,
    matGlass,
    matWood,
    matCrate,
    matDrum,
    matStrap,
    matTire,
    matRim,
    matHeadLED,
    matBrakeLED,
    matReverseLED
  ];

  let joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };

  return {
    truckRoot,
    truckChassis,
    wheelSpins,
    frontSteerPivots,
    spotLights,
    tailGlow,
    matPaint,
    matHeadLED,
    matBrakeLED,
    matReverseLED,
    materials,
    cargoItems,
    setLightsEnabled(enabled: boolean) {
      matHeadLED.emissiveIntensity = enabled ? 3.2 : 0.15;
      spotLights.forEach((s) => {
        s.intensity = enabled ? 4.8 : 0;
      });
      tailGlow.intensity = enabled ? 1.8 : 0;
    },
    setPaintColor(hex: string) {
      matPaint.color.set(hex);
    },
    setNitroActive(active: boolean, elapsed: number) {
      nitroFlame.visible = active;
      if (active) {
        const pulse = 0.85 + Math.sin(elapsed * 42) * 0.25;
        nitroFlame.scale.set(pulse, 0.85 + Math.cos(elapsed * 36) * 0.3, pulse);
        nitroFlameMat.color.setHex(Math.sin(elapsed * 30) > 0 ? 0x38bdf8 : 0xf59e0b);
      }
    },
    setCargoLoadout(mapId: MapId, scene: THREE.Scene) {
      activeLoadoutMap = mapId;
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };
      populateCargoLoadout(mapId, scene);
    },
    repairCargo(amount: number) {
      cargoItems.forEach((item) => {
        if (!item.dropped) {
          item.integrity = Math.min(1.0, item.integrity + amount);
        }
      });
    },
    resetCargo(scene: THREE.Scene) {
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };
      populateCargoLoadout(activeLoadoutMap, scene);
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
    updateCargo(dt, latAccel, fwdAccel, bumpAccel, scene, groundSampler) {
      const springK = 28.0;
      const damp = 5.6;
      const rotSpring = 32.0;
      const rotDamp = 6.2;

      const jLat = joltBuffer.lat;
      const jFwd = joltBuffer.fwd;
      const jUp = joltBuffer.up;
      const jDmg = joltBuffer.dmg;
      joltBuffer = { lat: 0, fwd: 0, up: 0, dmg: 0 };

      let justDroppedLabel: string | null = null;
      let totalStress = 0;
      let intactCount = 0;
      let sumIntegrity = 0;

      // Apply impact damage to the most stressed/rear-most intact item first
      if (jDmg > 0) {
        for (let i = cargoItems.length - 1; i >= 0; i--) {
          const cand = cargoItems[i];
          if (!cand.dropped) {
            cand.integrity = Math.max(0, cand.integrity - jDmg);
            break;
          }
        }
      }

      const gMagnitude = Math.min(1.8, (Math.abs(latAccel) + Math.abs(fwdAccel) * 0.65) / 14.0);
      totalStress = gMagnitude;

      cargoItems.forEach((item, idx) => {
        if (item.dropped) {
          // Physics fall & settle on terrain once dislodged from truck bed
          item.worldVel.y -= 18.0 * dt;
          item.mesh.position.addScaledVector(item.worldVel, dt);
          item.mesh.rotation.x += item.worldRotVel.x * dt;
          item.mesh.rotation.z += item.worldRotVel.z * dt;
          const floorY = groundSampler(item.mesh.position.x, item.mesh.position.z) + 0.25;
          if (item.mesh.position.y < floorY) {
            item.mesh.position.y = floorY;
            item.worldVel.y = Math.abs(item.worldVel.y) * 0.25;
            item.worldVel.x *= 0.7;
            item.worldVel.z *= 0.7;
            item.worldRotVel.multiplyScalar(0.6);
          }
          return;
        }

        // Individual phase variation so crates + drum rock organically & independently!
        const phaseScale = 0.86 + idx * 0.14;
        const fx = -latAccel * 0.36 * phaseScale + jLat * phaseScale;
        const fz = -fwdAccel * 0.28 * phaseScale + jFwd * phaseScale;
        const fy = bumpAccel * 0.45 * phaseScale + jUp * phaseScale;

        // Spring-damper translation inside bed bounds
        item.vel.x += (fx - springK * item.offset.x - damp * item.vel.x) * dt;
        item.vel.z += (fz - springK * item.offset.z - damp * item.vel.z) * dt;
        item.vel.y += (fy - 52.0 * item.offset.y - 7.5 * item.vel.y) * dt;

        item.offset.addScaledVector(item.vel, dt);
        item.offset.x = THREE.MathUtils.clamp(item.offset.x, -0.14, 0.14);
        item.offset.z = THREE.MathUtils.clamp(item.offset.z, -0.14, 0.14);
        item.offset.y = THREE.MathUtils.clamp(item.offset.y, -0.02, 0.18);

        // Live angular rocking / tilt (crates visibly lean into corners and rock on braking!)
        const targetTiltZ = -latAccel * 0.042 * phaseScale + jLat * 0.05;
        const targetTiltX = fwdAccel * 0.032 * phaseScale + jFwd * 0.04;
        item.angVelZ += ((targetTiltZ - item.tiltZ) * rotSpring - item.angVelZ * rotDamp) * dt;
        item.angVelX += ((targetTiltX - item.tiltX) * rotSpring - item.angVelX * rotDamp) * dt;
        item.tiltZ = THREE.MathUtils.clamp(item.tiltZ + item.angVelZ * dt, -0.34, 0.34);
        item.tiltX = THREE.MathUtils.clamp(item.tiltX + item.angVelX * dt, -0.28, 0.28);

        // Sustained high lateral G wears down strap tension slowly
        if (gMagnitude > 0.8) {
          item.integrity = Math.max(0, item.integrity - (gMagnitude - 0.8) * 0.025 * dt);
        }

        // Check if item breaks loose & tumbles out!
        if (item.integrity <= 0.001) {
          item.dropped = true;
          justDroppedLabel = item.label;
          const worldPos = new THREE.Vector3();
          const worldQuat = new THREE.Quaternion();
          item.mesh.getWorldPosition(worldPos);
          item.mesh.getWorldQuaternion(worldQuat);
          truckChassis.remove(item.mesh);
          scene.add(item.mesh);
          item.mesh.position.copy(worldPos);
          item.mesh.quaternion.copy(worldQuat);
          item.worldVel.set((Math.random() - 0.5) * 4.5, 3.8 + Math.random() * 1.5, (Math.random() - 0.5) * 4.5);
          item.worldRotVel.set((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);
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

      // Tension strap visual stress glow + position tracking
      const strapStress = Math.min(1, Math.max(gMagnitude * 0.7, 1 - sumIntegrity / cargoItems.length));
      if (strapStress > 0.55) {
        matStrap.color.setHex(0xef4444);
        matStrap.emissive.setHex(0xdc2626);
        matStrap.emissiveIntensity = 0.7 + Math.sin(performance.now() * 0.015) * 0.35;
      } else {
        matStrap.color.setHex(0xf59e0b);
        matStrap.emissive.setHex(0xb45309);
        matStrap.emissiveIntensity = 0.25 + strapStress * 0.4;
      }
      strap1.visible = !cargoItems[0]?.dropped || !cargoItems[1]?.dropped;
      strap2.visible = !cargoItems[2]?.dropped || !cargoItems[3]?.dropped;

      const stabilityPct = Math.round((sumIntegrity / cargoItems.length) * 100);
      return {
        intactCount,
        totalCount: cargoItems.length,
        stabilityPct,
        stressRatio: totalStress,
        justDroppedLabel
      };
    }
  };
}
