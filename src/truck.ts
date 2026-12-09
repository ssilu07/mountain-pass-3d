import * as THREE from 'three';
import { LiveryOption, VehicleId, XRayStyle } from './types';

export interface ExplodablePart {
  group: THREE.Group;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
  staggerDelay: number;
  floatPhase: number;
  label?: string;
}

export interface WheelAssembly {
  pivot: THREE.Group;       // Moves vertically for suspension & steers (front)
  spinGroup: THREE.Group;   // Rotates on X axis as wheel rolls
  springMesh: THREE.Mesh;   // Helical orange coilover spring
  damperRod: THREE.Mesh;
  localOffset: THREE.Vector3; // Rest position relative to truck root
  isFront: boolean;
  isLeft: boolean;
  restY: number;
}

interface EnergyPulse {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  t: number;
  speed: number;
}

interface AntennaRig {
  pivot: THREE.Group;
  phase: number;
}

function createSideDecalTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 256);

  ctx.fillStyle = '#1b6fe5';
  ctx.fillRect(28, 36, 14, 150);
  ctx.fillStyle = accentHex;
  ctx.fillRect(48, 128, 10, 58);

  ctx.fillStyle = '#2c3d52';
  ctx.font = '700 68px "Space Grotesk", sans-serif';
  ctx.fillText('QT-08', 74, 118);

  ctx.fillStyle = '#536880';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('ARCTIC EXPEDITION 6x6', 76, 154);

  ctx.fillStyle = '#253140';
  for (let i = 0; i < 12; i++) {
    const w = i % 3 === 0 ? 8 : 4;
    ctx.fillRect(76 + i * 14, 174, w, 16);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createHazardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#181c22';
  for (let i = -128; i < 256; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 14, 0);
    ctx.lineTo(i - 50, 128);
    ctx.lineTo(i - 64, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(180, 246, 255, 0.42)');
  grad.addColorStop(0.35, 'rgba(130, 232, 255, 0.16)');
  grad.addColorStop(0.75, 'rgba(110, 220, 255, 0.03)');
  grad.addColorStop(1.0, 'rgba(110, 220, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHelixSpringGeometry(radius = 0.13, height = 0.52, turns = 5.5, tubeRadius = 0.028): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, (t - 0.5) * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 64, tubeRadius, 8, false);
}

export class ArcticTruck {
  public readonly root = new THREE.Group();
  public readonly bodyTiltGroup = new THREE.Group();
  public readonly wheels: WheelAssembly[] = [];
  public readonly explodables: ExplodablePart[] = [];

  // Shared materials
  private bodyMat: THREE.MeshStandardMaterial;
  private chassisMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private accentOrangeMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial;
  private tireMat: THREE.MeshStandardMaterial;
  private engineMetalMat: THREE.MeshStandardMaterial;
  private batteryGlowMat: THREE.MeshStandardMaterial;
  private tailLightMat: THREE.MeshStandardMaterial;
  private reverseLightMat: THREE.MeshStandardMaterial;
  private leftSignalMat: THREE.MeshStandardMaterial;
  private rightSignalMat: THREE.MeshStandardMaterial;
  private boostGlowMat: THREE.MeshStandardMaterial;
  private headlightBeamMat: THREE.MeshBasicMaterial;
  private decalMat: THREE.MeshBasicMaterial;
  private pulseMat: THREE.MeshBasicMaterial;

  private outerMeshes: Array<{ mesh: THREE.Mesh; origMat: THREE.Material }> = [];
  private wireframeMat: THREE.MeshBasicMaterial;
  private xrayGlassMat: THREE.MeshPhysicalMaterial;

  private headlightLeft: THREE.SpotLight;
  private headlightRight: THREE.SpotLight;
  private headlightBeams: THREE.Group;
  private turboFlames: THREE.Mesh[] = [];
  private beaconMeshes: THREE.Mesh[] = [];

  // Phase 1 Animated Sub-rigs
  private antennas: AntennaRig[] = [];
  private antennaSwayX = 0;
  private antennaSwayZ = 0;
  private antennaVelX = 0;
  private antennaVelZ = 0;
  private radarDish: THREE.Group | null = null;
  private engineFans: THREE.Group[] = [];
  private energyPulses: EnergyPulse[] = [];
  private cargoStackSlots: THREE.Group[] = [];
  private cargoVisibleCount = 0;

  // Phase 2 Vehicle Variant Kits
  private cargoBodyGroup: THREE.Group | null = null;
  private titanKitGroup = new THREE.Group();
  private valkyrieKitGroup = new THREE.Group();
  private hoverGlowRings: THREE.Mesh[] = [];
  private activeVehicle: VehicleId = 'qt08';

  private currentExplode = 0;
  private targetExplode = 0;
  private isXRay = false;
  private xrayStyle: XRayStyle = 'glass';

  public readonly wheelRadius = 0.72;
  public readonly wheelPositions: Array<{ x: number; z: number; isFront: boolean; isLeft: boolean }> = [
    { x: -1.32, z: 2.02, isFront: true, isLeft: true },
    { x: 1.32, z: 2.02, isFront: true, isLeft: false },
    { x: -1.32, z: 0.0, isFront: false, isLeft: true },
    { x: 1.32, z: 0.0, isFront: false, isLeft: false },
    { x: -1.32, z: -2.02, isFront: false, isLeft: true },
    { x: 1.32, z: -2.02, isFront: false, isLeft: false }
  ];

  constructor(initialLivery: LiveryOption) {
    this.root.add(this.bodyTiltGroup);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialLivery.bodyHex),
      roughness: 0.34,
      metalness: 0.14
    });

    this.chassisMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialLivery.chassisHex),
      roughness: 0.4,
      metalness: 0.36
    });

    this.darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1b212a,
      roughness: 0.62,
      metalness: 0.28
    });

    this.accentOrangeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialLivery.accentHex),
      roughness: 0.35,
      metalness: 0.2,
      emissive: new THREE.Color(initialLivery.accentHex),
      emissiveIntensity: 0.2
    });

    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0x0d1c2b,
      roughness: 0.1,
      metalness: 0.88
    });

    this.tireMat = new THREE.MeshStandardMaterial({
      color: 0x1d2228,
      roughness: 0.88,
      metalness: 0.06
    });

    this.engineMetalMat = new THREE.MeshStandardMaterial({
      color: 0x8997a8,
      roughness: 0.28,
      metalness: 0.82
    });

    this.batteryGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d9ff,
      emissive: 0x14b8ff,
      emissiveIntensity: 1.5,
      roughness: 0.2
    });

    this.tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: 0xff1111,
      emissiveIntensity: 1.4
    });

    this.reverseLightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe6f8ff,
      emissiveIntensity: 0.05
    });

    this.leftSignalMat = new THREE.MeshStandardMaterial({
      color: 0xff9d00,
      emissive: 0xff8800,
      emissiveIntensity: 0.05
    });

    this.rightSignalMat = new THREE.MeshStandardMaterial({
      color: 0xff9d00,
      emissive: 0xff8800,
      emissiveIntensity: 0.05
    });

    this.boostGlowMat = new THREE.MeshStandardMaterial({
      color: 0x56f0ff,
      emissive: 0x1cd4ff,
      emissiveIntensity: 0.1,
      transparent: true,
      opacity: 0.88
    });

    this.headlightBeamMat = new THREE.MeshBasicMaterial({
      map: createHeadlightBeamTexture(),
      color: 0xaef4ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    this.decalMat = new THREE.MeshBasicMaterial({
      map: createSideDecalTexture(initialLivery.accentHex),
      transparent: true,
      depthWrite: false
    });

    this.pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffc86b
    });

    this.wireframeMat = new THREE.MeshBasicMaterial({
      color: 0x2ea8ff,
      wireframe: true,
      transparent: true,
      opacity: 0.48
    });

    this.xrayGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9bd4ff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.12,
      metalness: 0.1,
      depthWrite: false
    });

    this.buildChassis();
    this.buildInternalCore();
    this.buildCargoBody();
    this.buildForwardCab();
    this.buildRoofEquipment();
    this.buildAxlesAndWheels();
    this.buildVehicleVariantKits();

    this.headlightBeams = new THREE.Group();
    this.headlightLeft = this.createHeadlight(-0.72);
    this.headlightRight = this.createHeadlight(0.72);
    this.bodyTiltGroup.add(this.headlightBeams);
  }

  private registerOuter(mesh: THREE.Mesh): THREE.Mesh {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.outerMeshes.push({ mesh, origMat: mesh.material as THREE.Material });
    return mesh;
  }

  private createHeadlight(xOffset: number): THREE.SpotLight {
    const light = new THREE.SpotLight(0xdaf8ff, 38, 48, Math.PI / 4.2, 0.55, 1.25);
    light.position.set(xOffset, 1.42, 3.05);
    const target = new THREE.Object3D();
    target.position.set(xOffset * 1.15, 0.1, 15.5);
    this.bodyTiltGroup.add(target);
    light.target = target;
    this.bodyTiltGroup.add(light);

    const coneGeo = new THREE.ConeGeometry(2.1, 10.5, 28, 1, true);
    coneGeo.translate(0, -5.25, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, this.headlightBeamMat);
    cone.position.set(xOffset, 1.4, 3.08);
    cone.rotation.x = 0.08;
    this.headlightBeams.add(cone);

    return light;
  }

  private buildChassis(): void {
    const group = new THREE.Group();
    const basePos = new THREE.Vector3(0, 0, 0);

    const railGeo = new THREE.BoxGeometry(0.24, 0.28, 6.1);
    for (const sx of [-0.62, 0.62]) {
      const rail = this.registerOuter(new THREE.Mesh(railGeo, this.chassisMat));
      rail.position.set(sx, 0.88, -0.05);
      group.add(rail);
    }

    const crossGeo = new THREE.BoxGeometry(1.5, 0.2, 0.24);
    for (const sz of [-2.8, -1.0, 1.0, 2.75]) {
      const cross = this.registerOuter(new THREE.Mesh(crossGeo, this.chassisMat));
      cross.position.set(0, 0.88, sz);
      group.add(cross);
    }

    const belly = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 5.4), this.darkTrimMat));
    belly.position.set(0, 0.72, -0.05);
    group.add(belly);

    const skirtGeo = new THREE.BoxGeometry(0.22, 0.26, 6.0);
    for (const sx of [-1.14, 1.14]) {
      const skirt = this.registerOuter(new THREE.Mesh(skirtGeo, this.chassisMat));
      skirt.position.set(sx, 1.24, -0.05);
      group.add(skirt);
    }

    const rearBumper = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.34, 0.3), this.darkTrimMat));
    rearBumper.position.set(0, 1.06, -3.12);
    group.add(rearBumper);

    const tailGeo = new THREE.BoxGeometry(0.36, 0.12, 0.06);
    for (const sx of [-0.82, 0.82]) {
      const tl = new THREE.Mesh(tailGeo, this.tailLightMat);
      tl.position.set(sx, 1.14, -3.28);
      group.add(tl);

      // White Reverse Backup Lamps
      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.06), this.reverseLightMat);
      rl.position.set(sx * 0.62, 1.14, -3.28);
      group.add(rl);
    }

    // Left & Right Amber Turn Signal Indicators (Front + Rear!)
    const sigGeo = new THREE.BoxGeometry(0.22, 0.13, 0.08);
    const sigRL = new THREE.Mesh(sigGeo, this.leftSignalMat);
    sigRL.position.set(-1.08, 1.14, -3.28);
    const sigRR = new THREE.Mesh(sigGeo, this.rightSignalMat);
    sigRR.position.set(1.08, 1.14, -3.28);
    const sigFL = new THREE.Mesh(sigGeo, this.leftSignalMat);
    sigFL.position.set(-1.05, 1.44, 2.86);
    const sigFR = new THREE.Mesh(sigGeo, this.rightSignalMat);
    sigFR.position.set(1.05, 1.44, 2.86);
    group.add(sigRL, sigRR, sigFL, sigFR);

    const nozzleGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.32, 12);
    nozzleGeo.rotateX(Math.PI / 2);
    const flameGeo = new THREE.ConeGeometry(0.18, 1.45, 12);
    flameGeo.rotateX(-Math.PI / 2);
    for (const sx of [-0.42, 0.42]) {
      const nozzle = new THREE.Mesh(nozzleGeo, this.engineMetalMat);
      nozzle.position.set(sx, 0.96, -3.26);
      group.add(nozzle);

      const flame = new THREE.Mesh(flameGeo, this.boostGlowMat);
      flame.position.set(sx, 0.96, -4.02);
      flame.scale.set(0.01, 0.01, 0.01);
      group.add(flame);
      this.turboFlames.push(flame);
    }

    this.bodyTiltGroup.add(group);
    this.explodables.push({
      group,
      basePos,
      explodeOffset: new THREE.Vector3(0, -0.55, 0),
      staggerDelay: 0.25,
      floatPhase: 1.2,
      label: 'COBALT CHASSIS FRAME'
    });
  }

  private buildInternalCore(): void {
    const group = new THREE.Group();
    const basePos = new THREE.Vector3(0, 0, 0);

    // Hybrid V8 / Electric Core Engine Block
    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 1.35), this.engineMetalMat);
    engineBlock.position.set(0, 1.38, 1.35);
    engineBlock.castShadow = true;
    group.add(engineBlock);

    for (const sx of [-0.36, 0.36]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.15), this.darkTrimMat);
      head.position.set(sx, 1.8, 1.35);
      group.add(head);
    }

    // Twin Spinning Cooling Fans on top of engine core (visible in X-Ray & Exploded!)
    const bladeGeo = new THREE.BoxGeometry(0.46, 0.03, 0.09);
    for (const fz of [1.05, 1.65]) {
      const fanGroup = new THREE.Group();
      fanGroup.position.set(0, 1.82, fz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10), this.accentOrangeMat);
      fanGroup.add(hub);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(bladeGeo, this.engineMetalMat);
        blade.rotation.y = (b / 4) * Math.PI;
        fanGroup.add(blade);
      }
      group.add(fanGroup);
      this.engineFans.push(fanGroup);
    }

    // Arctic Cryo-Battery Array
    const batteryTray = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 2.3), this.darkTrimMat);
    batteryTray.position.set(0, 1.36, -0.82);
    group.add(batteryTray);

    const cellGeo = new THREE.BoxGeometry(0.22, 0.48, 0.44);
    for (let row = 0; row < 4; row++) {
      for (const sx of [-0.38, 0, 0.38]) {
        const cell = new THREE.Mesh(cellGeo, this.batteryGlowMat);
        cell.position.set(sx, 1.46, -1.65 + row * 0.55);
        group.add(cell);
      }
    }

    // Yellow/Black Hazard Junction Box
    const hazardMat = new THREE.MeshStandardMaterial({
      map: createHazardTexture(),
      roughness: 0.45
    });
    const junctionBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.48), hazardMat);
    junctionBox.position.set(0.55, 1.42, 0.35);
    group.add(junctionBox);

    // High-Visibility Orange Power Cables + Animated Energy Pulses
    const cablePaths = [
      [
        new THREE.Vector3(-0.42, 1.45, -1.8),
        new THREE.Vector3(-0.78, 1.35, -0.6),
        new THREE.Vector3(-0.75, 1.25, 0.8),
        new THREE.Vector3(-0.35, 1.4, 1.6)
      ],
      [
        new THREE.Vector3(0.42, 1.45, -1.8),
        new THREE.Vector3(0.78, 1.35, -0.5),
        new THREE.Vector3(0.76, 1.25, 0.7),
        new THREE.Vector3(0.35, 1.4, 1.6)
      ],
      [
        new THREE.Vector3(0, 1.2, -1.9),
        new THREE.Vector3(0, 1.05, 0),
        new THREE.Vector3(0, 1.05, 1.95)
      ]
    ];

    const pulseGeo = new THREE.SphereGeometry(0.095, 10, 10);
    for (const pts of cablePaths) {
      const curve = new THREE.CatmullRomCurve3(pts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.055, 8, false), this.accentOrangeMat);
      group.add(cable);

      // 2 glowing pulses travelling along each HV cable
      for (let p = 0; p < 2; p++) {
        const pulseMesh = new THREE.Mesh(pulseGeo, this.pulseMat);
        group.add(pulseMesh);
        this.energyPulses.push({
          mesh: pulseMesh,
          curve,
          t: p * 0.5,
          speed: 0.55 + Math.random() * 0.25
        });
      }
    }

    this.bodyTiltGroup.add(group);
    this.explodables.push({
      group,
      basePos,
      explodeOffset: new THREE.Vector3(0, 0.72, 0),
      staggerDelay: 0.18,
      floatPhase: 2.4,
      label: 'HYBRID CORE & HV HARNESS'
    });
  }

  private buildCargoBody(): void {
    const group = new THREE.Group();
    const basePos = new THREE.Vector3(0, 0, 0);

    const mainBox = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.48, 3.85), this.bodyMat));
    mainBox.position.set(0, 2.02, -0.92);
    group.add(mainBox);

    const topCap = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.24, 3.65), this.bodyMat));
    topCap.position.set(0, 2.86, -0.92);
    group.add(topCap);

    const ventGeo = new THREE.BoxGeometry(0.06, 0.32, 0.14);
    for (const sx of [-1.14, 1.14]) {
      const panel = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.02, 1.35), this.bodyMat));
      panel.position.set(sx, 2.02, -0.35);
      group.add(panel);

      for (const vz of [-0.72, -0.52]) {
        const vent = this.registerOuter(new THREE.Mesh(ventGeo, this.darkTrimMat));
        vent.position.set(sx * 1.02, 2.15, vz);
        group.add(vent);
      }

      const orangeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.92), this.accentOrangeMat);
      orangeTrim.position.set(sx * 1.01, 1.36, -2.18);
      group.add(orangeTrim);

      const decalPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.78), this.decalMat);
      decalPlane.position.set(sx * 1.015, 2.04, -1.78);
      decalPlane.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(decalPlane);
    }

    // Rear climbing ladder
    for (const sx of [-0.75, -0.45]) {
      const rail = this.registerOuter(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 8), this.darkTrimMat));
      rail.position.set(sx, 2.04, -2.92);
      group.add(rail);
    }
    for (let i = 0; i < 6; i++) {
      const rung = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.04), this.darkTrimMat));
      rung.position.set(-0.6, 1.42 + i * 0.25, -2.92);
      group.add(rung);
    }

    const rearPod = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.92, 0.36), this.darkTrimMat));
    rearPod.position.set(0.35, 1.98, -2.96);
    group.add(rearPod);

    // Physical Roof Cargo Stack Slots (up to 6 crates visibly stack on roof when collected!)
    const crateWhite = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.35 });
    const crateStrap = new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff5500, emissiveIntensity: 0.45 });
    const slotCoords = [
      [-0.45, 3.24, -1.35],
      [0.45, 3.24, -1.35],
      [-0.45, 3.24, -2.05],
      [0.45, 3.24, -2.05],
      [0.0, 3.74, -1.45],
      [0.0, 3.74, -2.05]
    ];
    for (const [cx, cy, cz] of slotCoords) {
      const slot = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.56), crateWhite);
      box.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.12, 0.59), crateStrap);
      slot.add(box, band);
      slot.position.set(cx, cy, cz);
      slot.scale.setScalar(0.001);
      slot.visible = false;
      group.add(slot);
      this.cargoStackSlots.push(slot);
    }

    this.cargoBodyGroup = group;
    this.bodyTiltGroup.add(group);
    this.explodables.push({
      group,
      basePos,
      explodeOffset: new THREE.Vector3(0, 1.9, -1.45),
      staggerDelay: 0.08,
      floatPhase: 0.7,
      label: 'ARMORED CARGO MODULE'
    });
  }

  private buildForwardCab(): void {
    const group = new THREE.Group();
    const basePos = new THREE.Vector3(0, 0, 0);

    const cabLower = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.88, 1.82), this.bodyMat));
    cabLower.position.set(0, 1.72, 1.92);
    group.add(cabLower);

    const cabUpper = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.66, 1.48), this.bodyMat));
    cabUpper.position.set(0, 2.42, 1.72);
    group.add(cabUpper);

    const windshield = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.52, 0.14), this.glassMat));
    windshield.position.set(0, 2.42, 2.46);
    windshield.rotation.x = -0.22;
    group.add(windshield);

    for (const sx of [-1.0, 1.0]) {
      const sideWin = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.92), this.glassMat));
      sideWin.position.set(sx, 2.42, 1.84);
      group.add(sideWin);
    }

    const frontBumper = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.38, 0.45), this.darkTrimMat));
    frontBumper.position.set(0, 1.18, 2.95);
    group.add(frontBumper);

    for (const sx of [-1.14, 1.14]) {
      const flair = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.62), this.chassisMat));
      flair.position.set(sx, 1.44, 2.02);
      group.add(flair);
    }

    // Signature Twin Curved White Front Ram-Tusks
    for (const sx of [-0.62, 0.62]) {
      const tuskCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 1.16, 3.05),
        new THREE.Vector3(sx * 1.04, 1.24, 3.48),
        new THREE.Vector3(sx * 1.02, 1.56, 3.74)
      ]);
      const tuskGeo = new THREE.TubeGeometry(tuskCurve, 14, 0.075, 8, false);
      const tusk = this.registerOuter(new THREE.Mesh(tuskGeo, this.bodyMat));
      group.add(tusk);
    }

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x9ef4ff,
      emissiveIntensity: 2.8
    });
    for (const sx of [-0.72, 0.72]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), ledMat);
      led.position.set(sx, 1.44, 2.86);
      group.add(led);
    }

    for (const sx of [-0.38, 0.38]) {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 8, 14), this.accentOrangeMat);
      hook.position.set(sx, 1.02, 3.16);
      group.add(hook);
    }

    this.bodyTiltGroup.add(group);
    this.explodables.push({
      group,
      basePos,
      explodeOffset: new THREE.Vector3(0, 1.35, 2.05),
      staggerDelay: 0.12,
      floatPhase: 1.8,
      label: 'ARMORED CAB & ICE TUSKS'
    });
  }

  private buildRoofEquipment(): void {
    const group = new THREE.Group();
    const basePos = new THREE.Vector3(0, 0, 0);

    const frontPod = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 0.72), this.darkTrimMat));
    frontPod.position.set(0, 2.88, 1.52);
    group.add(frontPod);

    const midPod = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.34, 1.12), this.bodyMat));
    midPod.position.set(0, 3.12, -0.32);
    group.add(midPod);

    // Spinning 3D Arctic Radar Scanner on top of midPod!
    const radarGroup = new THREE.Group();
    radarGroup.position.set(0, 3.38, -0.32);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.22, 10), this.darkTrimMat);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.14), this.bodyMat);
    bar.position.y = 0.16;
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.16), this.accentOrangeMat);
    tipL.position.set(-0.46, 0.16, 0);
    const tipR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.16), this.accentOrangeMat);
    tipR.position.set(0.46, 0.16, 0);
    radarGroup.add(mast, bar, tipL, tipR);
    group.add(radarGroup);
    this.radarDish = radarGroup;

    // 4 Physics-Swaying Whip Antennas (pivoted from base!)
    const antGeo = new THREE.CylinderGeometry(0.012, 0.024, 1.38, 6);
    antGeo.translate(0, 0.69, 0); // pivot at bottom
    const tipGeo = new THREE.SphereGeometry(0.048, 8, 8);
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff3b30,
      emissiveIntensity: 2.6
    });

    const antCoords = [
      [-0.86, -2.55, 0.0],
      [0.86, -2.55, 0.7],
      [-0.84, -0.82, 1.4],
      [0.84, -0.82, 2.1]
    ];
    for (const [ax, az, phase] of antCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(ax, 2.94, az);

      const ant = new THREE.Mesh(antGeo, this.darkTrimMat);
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.position.y = 1.4;
      pivot.add(ant, tip);

      group.add(pivot);
      this.antennas.push({ pivot, phase });
      this.beaconMeshes.push(tip);
    }

    this.bodyTiltGroup.add(group);
    this.explodables.push({
      group,
      basePos,
      explodeOffset: new THREE.Vector3(0, 3.2, -0.35),
      staggerDelay: 0.0,
      floatPhase: 0.0,
      label: 'ROOF RADAR & COMMS'
    });
  }

  private buildAxlesAndWheels(): void {
    const axleGroup = new THREE.Group();
    const springGeo = createHelixSpringGeometry(0.14, 0.56, 5.5, 0.032);
    const tireGeo = new THREE.CylinderGeometry(this.wheelRadius, this.wheelRadius, 0.62, 24);
    tireGeo.rotateZ(Math.PI / 2);

    const rimGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.65, 16);
    rimGeo.rotateZ(Math.PI / 2);

    const rimLipGeo = new THREE.TorusGeometry(0.39, 0.032, 8, 20);
    rimLipGeo.rotateY(Math.PI / 2);

    const hubCapGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.69, 10);
    hubCapGeo.rotateZ(Math.PI / 2);

    const lugGeo = new THREE.BoxGeometry(0.64, 0.1, 0.14);
    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.68, 6);
    boltGeo.rotateZ(Math.PI / 2);

    for (const az of [2.02, 0.0, -2.02]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.25, 10), this.darkTrimMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(0, this.wheelRadius, az);
      tube.castShadow = true;
      axleGroup.add(tube);

      const diff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), this.chassisMat);
      diff.position.set(0, this.wheelRadius, az);
      axleGroup.add(diff);
    }

    for (let idx = 0; idx < this.wheelPositions.length; idx++) {
      const wp = this.wheelPositions[idx];
      const wheelGroup = new THREE.Group();
      const basePos = new THREE.Vector3(0, 0, 0);

      const pivot = new THREE.Group();
      pivot.position.set(wp.x, this.wheelRadius, wp.z);

      const spinGroup = new THREE.Group();
      pivot.add(spinGroup);

      const tire = new THREE.Mesh(tireGeo, this.tireMat);
      tire.castShadow = true;
      tire.receiveShadow = true;
      spinGroup.add(tire);

      const lugCount = 16;
      for (let i = 0; i < lugCount; i++) {
        const angle = (i / lugCount) * Math.PI * 2;
        const lug = new THREE.Mesh(lugGeo, this.tireMat);
        lug.position.set(0, Math.cos(angle) * (this.wheelRadius - 0.01), Math.sin(angle) * (this.wheelRadius - 0.01));
        lug.rotation.x = angle;
        spinGroup.add(lug);
      }

      const rim = new THREE.Mesh(rimGeo, this.chassisMat);
      spinGroup.add(rim);

      // Metallic rim lip ring so hubs pop clearly on every livery
      const lip = new THREE.Mesh(rimLipGeo, this.engineMetalMat);
      lip.position.x = wp.isLeft ? -0.32 : 0.32;
      spinGroup.add(lip);

      const hub = new THREE.Mesh(hubCapGeo, this.darkTrimMat);
      spinGroup.add(hub);

      for (let b = 0; b < 6; b++) {
        const a = (b / 6) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, this.engineMetalMat);
        bolt.position.set(0, Math.cos(a) * 0.27, Math.sin(a) * 0.27);
        spinGroup.add(bolt);
      }

      const springX = wp.isLeft ? wp.x + 0.42 : wp.x - 0.42;
      const springMesh = new THREE.Mesh(springGeo, this.accentOrangeMat);
      springMesh.position.set(springX, 1.05, wp.z);
      springMesh.castShadow = true;

      const damperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 8), this.engineMetalMat);
      damperRod.position.set(springX, 1.05, wp.z);

      wheelGroup.add(pivot);
      wheelGroup.add(springMesh);
      wheelGroup.add(damperRod);
      this.root.add(wheelGroup);

      this.wheels.push({
        pivot,
        spinGroup,
        springMesh,
        damperRod,
        localOffset: new THREE.Vector3(wp.x, this.wheelRadius, wp.z),
        isFront: wp.isFront,
        isLeft: wp.isLeft,
        restY: this.wheelRadius
      });

      this.explodables.push({
        group: wheelGroup,
        basePos,
        explodeOffset: new THREE.Vector3(wp.isLeft ? -1.5 : 1.5, -0.78, wp.z * 0.28),
        staggerDelay: 0.3 + idx * 0.025,
        floatPhase: 3.1 + idx * 0.5,
        label: wp.isFront && wp.isLeft ? '6×6 COILOVER SUSPENSION' : undefined
      });
    }

    this.root.add(axleGroup);
    this.explodables.push({
      group: axleGroup,
      basePos: new THREE.Vector3(0, 0, 0),
      explodeOffset: new THREE.Vector3(0, -1.32, 0),
      staggerDelay: 0.34,
      floatPhase: 4.0,
      label: 'TRIPLE LOCKING AXLES'
    });
  }

  private buildVehicleVariantKits(): void {
    // 1. TITAN SNOW-TANK KIT: Massive V-Plow + Armored Side Track Skirts + Heavy Exoskeleton Roll Cage
    const plowLeft = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 0.2), this.accentOrangeMat));
    plowLeft.position.set(-0.75, 1.1, 3.45);
    plowLeft.rotation.y = 0.36;
    plowLeft.rotation.x = -0.18;
    this.titanKitGroup.add(plowLeft);

    const plowRight = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 0.2), this.accentOrangeMat));
    plowRight.position.set(0.75, 1.1, 3.45);
    plowRight.rotation.y = -0.36;
    plowRight.rotation.x = -0.18;
    this.titanKitGroup.add(plowRight);

    const plowEdge = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.98, 0.28), this.darkTrimMat));
    plowEdge.position.set(0, 1.1, 3.76);
    this.titanKitGroup.add(plowEdge);

    // Armored track-guard skirts along both sides
    for (const sx of [-1.42, 1.42]) {
      const armorSkirt = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 5.55), this.darkTrimMat));
      armorSkirt.position.set(sx, 1.38, 0.0);
      this.titanKitGroup.add(armorSkirt);

      // Heavy orange side bumper bar
      const exoBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 5.6, 8), this.accentOrangeMat);
      exoBar.rotation.x = Math.PI / 2;
      exoBar.position.set(sx * 0.9, 2.75, -0.3);
      this.titanKitGroup.add(exoBar);
    }

    this.titanKitGroup.visible = false;
    this.bodyTiltGroup.add(this.titanKitGroup);
    this.explodables.push({
      group: this.titanKitGroup,
      basePos: new THREE.Vector3(0, 0, 0),
      explodeOffset: new THREE.Vector3(0, 0.4, 2.45),
      staggerDelay: 0.14,
      floatPhase: 2.2
    });

    // 2. VALKYRIE HOVER-BUGGY KIT: Sleek Aero Rear Deck, Sport Wing, Glowing Cyan Anti-Grav Thruster Rings
    const aeroDeck = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.68, 3.45), this.bodyMat));
    aeroDeck.position.set(0, 1.62, -0.78);
    this.valkyrieKitGroup.add(aeroDeck);

    // Swept Aero Rear Spoiler Wing
    const wingBlade = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.12, 0.68), this.chassisMat));
    wingBlade.position.set(0, 2.68, -2.55);
    wingBlade.rotation.x = 0.18;
    this.valkyrieKitGroup.add(wingBlade);

    for (const sx of [-0.92, 0.92]) {
      const strut = this.registerOuter(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.35), this.darkTrimMat));
      strut.position.set(sx, 2.22, -2.42);
      strut.rotation.x = -0.25;
      this.valkyrieKitGroup.add(strut);

      const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.78), this.accentOrangeMat);
      wingTip.position.set(sx * 1.48, 2.68, -2.55);
      this.valkyrieKitGroup.add(wingTip);
    }

    // 4 Glowing Cyan Anti-Gravity Hover Pods mounted beneath fenders
    const hoverRingGeo = new THREE.TorusGeometry(0.46, 0.08, 10, 24);
    hoverRingGeo.rotateX(Math.PI / 2);
    const hoverMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x10d8ff,
      emissiveIntensity: 2.8,
      roughness: 0.15
    });
    for (const [hx, hz] of [
      [-1.35, 1.85],
      [1.35, 1.85],
      [-1.35, -1.85],
      [1.35, -1.85]
    ]) {
      const ring = new THREE.Mesh(hoverRingGeo, hoverMat);
      ring.position.set(hx, 0.62, hz);
      this.valkyrieKitGroup.add(ring);
      this.hoverGlowRings.push(ring);
    }

    this.valkyrieKitGroup.visible = false;
    this.bodyTiltGroup.add(this.valkyrieKitGroup);
    this.explodables.push({
      group: this.valkyrieKitGroup,
      basePos: new THREE.Vector3(0, 0, 0),
      explodeOffset: new THREE.Vector3(0, 1.9, -1.6),
      staggerDelay: 0.08,
      floatPhase: 1.1
    });
  }

  public setVehicleModel(id: VehicleId): void {
    this.activeVehicle = id;
    if (this.cargoBodyGroup) {
      this.cargoBodyGroup.visible = id !== 'valkyrie';
    }
    this.titanKitGroup.visible = id === 'titan';
    this.valkyrieKitGroup.visible = id === 'valkyrie';
  }

  public getWinchOriginWorld(out = new THREE.Vector3()): THREE.Vector3 {
    out.set(0, 1.2, 3.25);
    return this.bodyTiltGroup.localToWorld(out);
  }

  public setCargoCount(count: number): void {
    this.cargoVisibleCount = Math.min(count, this.cargoStackSlots.length);
  }

  public applyLivery(livery: LiveryOption): void {
    this.bodyMat.color.set(livery.bodyHex);
    this.chassisMat.color.set(livery.chassisHex);
    this.accentOrangeMat.color.set(livery.accentHex);
    this.accentOrangeMat.emissive.set(livery.accentHex);
    this.decalMat.map?.dispose();
    this.decalMat.map = createSideDecalTexture(livery.accentHex);
    this.decalMat.needsUpdate = true;
  }

  public setExplodeTarget(amount: number): void {
    this.targetExplode = THREE.MathUtils.clamp(amount, 0, 1);
  }

  public setXRayMode(enabled: boolean, style: XRayStyle = 'glass'): void {
    this.isXRay = enabled;
    this.xrayStyle = style;

    for (const item of this.outerMeshes) {
      if (enabled) {
        item.mesh.material = style === 'wireframe' ? this.wireframeMat : this.xrayGlassMat;
        item.mesh.castShadow = false;
      } else {
        item.mesh.material = item.origMat;
        item.mesh.castShadow = true;
      }
    }

    this.accentOrangeMat.emissiveIntensity = enabled ? 1.55 : 0.2;
    this.batteryGlowMat.emissiveIntensity = enabled ? 2.8 : 1.4;
    this.decalMat.opacity = enabled ? 0.12 : 1.0;
  }

  public setSimulatorLights(
    reversing: boolean,
    leftSignal: boolean,
    rightSignal: boolean,
    time: number
  ): void {
    const blinkOn = Math.floor(time * 2.6) % 2 === 0;
    this.reverseLightMat.emissiveIntensity = reversing ? 3.2 : 0.05;
    this.leftSignalMat.emissiveIntensity = leftSignal && blinkOn ? 3.5 : 0.05;
    this.rightSignalMat.emissiveIntensity = rightSignal && blinkOn ? 3.5 : 0.05;
  }

  public setHeadlightsEnabled(enabled: boolean, intensityMultiplier = 1.0): void {
    this.headlightLeft.visible = enabled;
    this.headlightRight.visible = enabled;
    this.headlightBeams.visible = enabled;
    this.headlightLeft.intensity = 38 * intensityMultiplier;
    this.headlightRight.intensity = 38 * intensityMultiplier;
    this.headlightBeamMat.opacity = Math.min(0.85, 0.48 * intensityMultiplier);
  }

  public updateVisuals(
    dt: number,
    wheelCompressions: number[],
    steerAngle: number,
    wheelSpinDelta: number,
    boostActive: boolean,
    braking: boolean,
    time: number,
    accelForce = 0,
    lateralForce = 0
  ): void {
    // 1. Staggered Wave Exploded View + Gentle Floating Bob
    this.currentExplode = THREE.MathUtils.lerp(this.currentExplode, this.targetExplode, Math.min(1, dt * 4.5));
    for (const part of this.explodables) {
      // Map global currentExplode through per-part stagger window
      const localT = THREE.MathUtils.clamp((this.currentExplode - part.staggerDelay * 0.55) / (1 - part.staggerDelay * 0.55), 0, 1);
      // Smoothstep easing for silky mechanical glide
      const eased = localT * localT * (3 - 2 * localT);
      part.group.position.copy(part.basePos).addScaledVector(part.explodeOffset, eased);
      if (eased > 0.05) {
        part.group.position.y += Math.sin(time * 2.1 + part.floatPhase) * 0.065 * eased;
      }
    }

    // 2. 6 Wheels & Orange Coilover Springs
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const comp = wheelCompressions[i] ?? 0;
      w.pivot.position.y = w.restY + comp;

      if (w.isFront) {
        w.pivot.rotation.y = steerAngle;
      }
      w.spinGroup.rotation.x += wheelSpinDelta;

      const springScaleY = THREE.MathUtils.clamp(1.0 - comp * 1.35, 0.48, 1.42);
      w.springMesh.scale.y = springScaleY;
      w.springMesh.position.y = 1.06 + comp * 0.45;
      w.damperRod.position.y = 1.06 + comp * 0.45;
    }

    // 3. Spring-Damper Whip Antennas swaying with acceleration, steering & wind!
    const targetSwayX = THREE.MathUtils.clamp(-accelForce * 0.032, -0.45, 0.45);
    const targetSwayZ = THREE.MathUtils.clamp(lateralForce * 0.045, -0.42, 0.42);
    this.antennaVelX += ((targetSwayX - this.antennaSwayX) * 42 - this.antennaVelX * 4.8) * dt;
    this.antennaVelZ += ((targetSwayZ - this.antennaSwayZ) * 42 - this.antennaVelZ * 4.8) * dt;
    this.antennaSwayX += this.antennaVelX * dt;
    this.antennaSwayZ += this.antennaVelZ * dt;

    for (const ant of this.antennas) {
      const wind = Math.sin(time * 3.8 + ant.phase) * 0.045;
      ant.pivot.rotation.x = this.antennaSwayX + wind;
      ant.pivot.rotation.z = this.antennaSwayZ + Math.cos(time * 3.2 + ant.phase) * 0.035;
    }

    // 4. Spinning Roof Radar & Internal Cooling Fans
    if (this.radarDish) {
      this.radarDish.rotation.y += dt * 2.1;
    }
    const fanSpeed = boostActive ? 22 : 9.5;
    for (const fan of this.engineFans) {
      fan.rotation.y += dt * fanSpeed;
    }

    // 5. Glowing HV Energy Pulses running through internal orange cables
    const showPulses = this.isXRay || this.currentExplode > 0.1;
    for (const pulse of this.energyPulses) {
      pulse.mesh.visible = showPulses;
      if (showPulses) {
        pulse.t = (pulse.t + dt * pulse.speed) % 1;
        pulse.curve.getPointAt(pulse.t, pulse.mesh.position);
      }
    }

    // 6. Animated Roof Cargo Crates pop-in
    for (let i = 0; i < this.cargoStackSlots.length; i++) {
      const slot = this.cargoStackSlots[i];
      const shouldShow = i < this.cargoVisibleCount;
      if (shouldShow) {
        slot.visible = true;
        const s = THREE.MathUtils.lerp(slot.scale.x, 1.0, Math.min(1, dt * 10));
        slot.scale.setScalar(s);
      } else if (slot.visible) {
        const s = THREE.MathUtils.lerp(slot.scale.x, 0.001, Math.min(1, dt * 12));
        slot.scale.setScalar(s);
        if (s < 0.02) slot.visible = false;
      }
    }

    // 7. Tail lights & Turbo Thrusters
    this.tailLightMat.emissiveIntensity = braking ? 3.8 : 1.2;

    const targetFlame = boostActive ? 1.0 + Math.sin(time * 42) * 0.22 : 0.01;
    this.boostGlowMat.emissiveIntensity = boostActive ? 3.2 : 0.05;
    for (const flame of this.turboFlames) {
      flame.scale.lerp(new THREE.Vector3(targetFlame, targetFlame, targetFlame), Math.min(1, dt * 16));
    }

    const blink = Math.sin(time * 4.5) > 0.35 ? 2.8 : 0.4;
    for (const b of this.beaconMeshes) {
      (b.material as THREE.MeshStandardMaterial).emissiveIntensity = blink;
    }
  }

  public getExplodeProgress(): number {
    return this.currentExplode;
  }
}
