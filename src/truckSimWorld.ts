import * as THREE from 'three';
import {
  BoomGateDef,
  CheckpointDef,
  HitchTrailerDef,
  MovingTrafficDef,
  ObstacleBox,
  SurfaceZone,
  TruckSimLevel,
  VenueType
} from './parkingLevels';
import { createGlacialWaterMaterial, createSnowyPineTree } from './glacierAssets';

export interface ActiveCone {
  group: THREE.Group;
  pos: THREE.Vector3;
  baseY: number;
  hit: boolean;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
}

export interface ActiveKnockable {
  pivot: THREE.Group;
  tiltGroup: THREE.Group;
  x: number;
  z: number;
  baseY: number;
  radius: number;
  kind: 'streetlamp' | 'signal_post' | 'runway_light';
  knocked: boolean;
  fallAngle: number;
  fallVel: number;
  fallYaw: number;
  bounced: boolean;
}

export interface ActiveObstacle {
  box: ObstacleBox;
  mesh: THREE.Group;
}

export interface ActiveTraffic {
  def: MovingTrafficDef;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  l: number;
  progress: number;
  dir: number;
  yieldTimer: number;
}

export interface ActiveCheckpoint {
  def: CheckpointDef;
  ring: THREE.Mesh;
  sign: THREE.Mesh;
  completed: boolean;
  holdProgress: number;
}

export interface ActiveBoomGate {
  def: BoomGateDef;
  armPivot: THREE.Group;
  lightMat: THREE.MeshBasicMaterial;
  openAmount: number; // 0 = closed, 1 = fully raised
  isOpen: boolean;
}

export interface ActiveHitchTrailer {
  def: HitchTrailerDef;
  group: THREE.Group;
  couplerRing: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  coupled: boolean;
}

function createDepotAsphaltTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#1b2029';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 22 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = 88 + Math.floor(Math.random() * 78);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  for (let p = 0; p < 12; p++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const rad = 18 + Math.random() * 34;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, 'rgba(14, 17, 22, 0.32)');
    g.addColorStop(1, 'rgba(14, 17, 22, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  ctx.strokeStyle = 'rgba(16, 20, 26, 0.38)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(16, 16);

  return { map, bump };
}

function createCorrugatedTexture(baseHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(baseHex);
  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 256, 128);

  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(x, 0, 4, 128);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(x + 4, 0, 3, 128);
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText('QT-FREIGHT 40FT', 18, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function createBaySignTexture(label: string, accentHex = '#ffaa2b'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#101620';
  ctx.fillRect(0, 0, 384, 96);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 376, 88);
  ctx.fillStyle = '#ffffff';
  let fontSize = 30;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  while (fontSize > 14) {
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    if (ctx.measureText(label).width <= 344) break;
    fontSize -= 2;
  }
  ctx.fillText(label, 192, 50);
  return new THREE.CanvasTexture(canvas);
}

export class LogisticsDepotWorld {
  public readonly staticGroup = new THREE.Group();
  public readonly levelGroup = new THREE.Group();
  public readonly guideGroup = new THREE.Group();

  public cones: ActiveCone[] = [];
  public knockables: ActiveKnockable[] = [];
  public obstacles: ActiveObstacle[] = [];
  public surfaces: SurfaceZone[] = [];
  public movingTraffic: ActiveTraffic[] = [];
  public checkpoints: ActiveCheckpoint[] = [];
  public boomGate: ActiveBoomGate | null = null;
  public hitchTrailer: ActiveHitchTrailer | null = null;

  // Dynamic Venue Visual Refs
  private baseYardMesh!: THREE.Mesh;
  private outerGroundMesh!: THREE.Mesh;
  private venueGroup = new THREE.Group();
  private floodLights: THREE.PointLight[] = [];
  private bayOutlineMat: THREE.MeshBasicMaterial;
  private bayFillMat: THREE.MeshBasicMaterial;
  private bayBeacon: THREE.Mesh | null = null;
  private baySignalLightMat: THREE.MeshBasicMaterial | null = null;
  private washBrushes: THREE.Mesh[] = [];
  private washMistGroup: THREE.Group | null = null;
  private trafficRedMat: THREE.MeshBasicMaterial | null = null;
  private trafficGreenMat: THREE.MeshBasicMaterial | null = null;
  public trafficCrossGreen = true;

  private oceanTimeUniform = { value: 0 };
  private oceanMat: THREE.ShaderMaterial;

  private guideLeftLine: THREE.Line;
  private guideRightLine: THREE.Line;
  public readonly routeArrow = new THREE.Group();
  private routeArrowMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });

  private coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a14, roughness: 0.4 });
  private coneStripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private concreteMat = new THREE.MeshStandardMaterial({ color: 0x8a929e, roughness: 0.88 });

  constructor() {
    this.bayOutlineMat = new THREE.MeshBasicMaterial({ color: 0xffb830, side: THREE.DoubleSide });
    this.bayFillMat = new THREE.MeshBasicMaterial({
      color: 0xffb830,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    this.oceanMat = createGlacialWaterMaterial(this.oceanTimeUniform);
    this.oceanMat.uniforms.uDeepColor.value.setHex(0x093152);
    this.oceanMat.uniforms.uShallowColor.value.setHex(0x1a7fa8);
    this.oceanMat.uniforms.uFoamColor.value.setHex(0xdcf4ff);

    this.buildSharedBaseTerrain();

    const arcMat = new THREE.LineBasicMaterial({ color: 0x22e58b, transparent: true, opacity: 0.88 });
    const leftGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new THREE.Vector3()));
    const rightGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new THREE.Vector3()));
    this.guideLeftLine = new THREE.Line(leftGeo, arcMat);
    this.guideRightLine = new THREE.Line(rightGeo, arcMat);
    this.guideLeftLine.frustumCulled = false;
    this.guideRightLine.frustumCulled = false;
    this.guideGroup.add(this.guideLeftLine, this.guideRightLine);
    this.guideGroup.visible = false;

    // 3D Floating GPS Waypoint Pointer Arrow hovering cleanly above the QT-08 roof!
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.95), this.routeArrowMat);
    shaft.position.z = -0.25;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 4), this.routeArrowMat);
    head.rotation.x = Math.PI / 2;
    head.rotation.z = Math.PI / 4;
    head.position.z = 0.55;
    this.routeArrow.add(shaft, head);
    this.staticGroup.add(this.routeArrow);
  }

  private buildSharedBaseTerrain(): void {
    const asphalt = createDepotAsphaltTexture();
    this.baseYardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        map: asphalt.map,
        bumpMap: asphalt.bump,
        bumpScale: 0.1,
        roughness: 0.88,
        metalness: 0.05
      })
    );
    this.baseYardMesh.rotation.x = -Math.PI / 2;
    this.baseYardMesh.receiveShadow = true;
    this.staticGroup.add(this.baseYardMesh);

    this.outerGroundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({ color: 0x627362, roughness: 0.94 })
    );
    this.outerGroundMesh.rotation.x = -Math.PI / 2;
    this.outerGroundMesh.position.y = -0.07;
    this.outerGroundMesh.receiveShadow = true;
    this.staticGroup.add(this.outerGroundMesh);

    // 4 Corner Tall Floodlight Towers (lights illuminate Night levels!)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, metalness: 0.6 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
    for (const [fx, fz] of [[-46, -46], [46, -46], [-46, 46], [46, 46]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 17, 8), poleMat);
      pole.position.set(fx, 8.5, fz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.75), bulbMat);
      lamp.position.set(fx, 17, fz);
      this.staticGroup.add(pole, lamp);

      const pl = new THREE.PointLight(0xffe7bd, 0, 95, 1.15);
      pl.position.set(fx * 0.82, 16, fz * 0.82);
      this.staticGroup.add(pl);
      this.floodLights.push(pl);
    }

    // Distant scenic horizon mountains
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x738ba3, roughness: 0.88, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 185 + (i % 2) * 30;
      const h = 44 + (i % 4) * 18;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(46, h, 7), mtnMat);
      peak.position.set(Math.cos(a) * r, h * 0.45, Math.sin(a) * r);
      this.staticGroup.add(peak);
    }
  }

  public setNightFloodlights(intensity: number): void {
    for (const fl of this.floodLights) {
      fl.intensity = intensity;
    }
  }

  public clearLevel(): void {
    while (this.levelGroup.children.length > 0) {
      this.levelGroup.remove(this.levelGroup.children[0]);
    }
    while (this.venueGroup.children.length > 0) {
      this.venueGroup.remove(this.venueGroup.children[0]);
    }
    this.cones = [];
    this.knockables = [];
    this.obstacles = [];
    this.surfaces = [];
    this.movingTraffic = [];
    this.checkpoints = [];
    this.boomGate = null;
    this.hitchTrailer = null;
    this.bayBeacon = null;
    this.baySignalLightMat = null;
    this.washBrushes = [];
    this.washMistGroup = null;
    this.trafficRedMat = null;
    this.trafficGreenMat = null;
  }

  public getActiveCheckpoint(): ActiveCheckpoint | null {
    return this.checkpoints.find((c) => !c.completed) ?? null;
  }

  public areAllCheckpointsDone(): boolean {
    return this.checkpoints.every((c) => c.completed);
  }

  public getGroundInfo(
    x: number,
    z: number,
    currentY: number
  ): { y: number; slopeX: number; slopeZ: number; onSurface: boolean } {
    let bestY = 0;
    let bestSlopeX = 0;
    let bestSlopeZ = 0;
    let onSurface = false;

    for (const s of this.surfaces) {
      const yaw = s.yaw ?? 0;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const dx = x - s.x;
      const dz = z - s.z;
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;

      if (Math.abs(localX) <= s.w * 0.5 + 0.35 && Math.abs(localZ) <= s.l * 0.5 + 0.45) {
        const t = THREE.MathUtils.clamp((localZ + s.l * 0.5) / s.l, 0, 1);
        const surfY = THREE.MathUtils.lerp(s.yStart, s.yEnd, t);
        // Prevent teleporting onto a high deck directly from ground below
        if (surfY <= currentY + 1.85 && surfY >= bestY - 0.01) {
          bestY = surfY;
          onSurface = true;
          const dYdLocalZ = (s.yEnd - s.yStart) / Math.max(0.1, s.l);
          bestSlopeX = dYdLocalZ * sin;
          bestSlopeZ = dYdLocalZ * cos;
        }
      }
    }
    return { y: bestY, slopeX: bestSlopeX, slopeZ: bestSlopeZ, onSurface };
  }

  private addKnockablePole(
    x: number,
    z: number,
    baseY: number,
    kind: 'streetlamp' | 'signal_post' | 'runway_light',
    content: THREE.Object3D[],
    radius = 0.35
  ): ActiveKnockable {
    const pivot = new THREE.Group();
    pivot.position.set(x, baseY, z);
    const tiltGroup = new THREE.Group();
    for (const c of content) tiltGroup.add(c);
    pivot.add(tiltGroup);
    this.venueGroup.add(pivot);

    const k: ActiveKnockable = {
      pivot,
      tiltGroup,
      x,
      z,
      baseY,
      radius,
      kind,
      knocked: false,
      fallAngle: 0,
      fallVel: 0,
      fallYaw: 0,
      bounced: false
    };
    this.knockables.push(k);
    return k;
  }

  private addBuildingBlock(x: number, z: number, w: number, h: number, l: number, color: number): void {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, l),
      new THREE.MeshStandardMaterial({ color, roughness: 0.72 })
    );
    body.position.set(x, h * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.venueGroup.add(body);

    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9a,
      emissive: 0xffa833,
      emissiveIntensity: 0.85
    });
    const rows = Math.max(1, Math.floor((h - 2) / 3.2));
    for (let r = 0; r < rows; r++) {
      const wy = 2.6 + r * 3.1;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 1.0, l * 0.72), winMat);
      strip.position.set(x, wy, z);
      const strip2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 1.0, l + 0.14), winMat);
      strip2.position.set(x, wy, z);
      this.venueGroup.add(strip, strip2);
    }
  }

  private buildSurfaces(surfaces: SurfaceZone[]): void {
    for (const s of surfaces) {
      const sg = new THREE.Group();
      const dy = s.yEnd - s.yStart;
      const horizLen = s.l;
      const slopeLen = Math.hypot(horizLen, dy);
      const pitch = Math.atan2(dy, horizLen);
      const midY = (s.yStart + s.yEnd) * 0.5;

      const matColor =
        s.kind === 'steel_gangway'
          ? 0x4b5c6e
          : s.kind === 'ship_deck'
          ? 0x394b5e
          : s.kind === 'dirt_ramp' || s.kind === 'dirt_deck'
          ? 0x8d7253
          : 0x737d8a;

      const deckMat = new THREE.MeshStandardMaterial({
        color: matColor,
        roughness: s.kind.startsWith('dirt') ? 0.95 : 0.72,
        metalness: s.kind.startsWith('steel') ? 0.55 : 0.12
      });

      const thickness = s.kind === 'ship_deck' ? 2.6 : 0.55;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(s.w, thickness, slopeLen), deckMat);
      slab.position.set(0, -thickness * 0.5, 0);
      slab.rotation.x = -pitch;
      slab.castShadow = true;
      slab.receiveShadow = true;
      sg.add(slab);

      // Solid foundation beneath elevated concrete/dirt ramps & decks so nothing floats!
      if ((s.kind === 'concrete_deck' || s.kind === 'dirt_deck') && s.yStart > 0.5) {
        if (s.kind === 'concrete_deck') {
          const colMat = new THREE.MeshStandardMaterial({ color: 0x677280, roughness: 0.85 });
          for (const cx of [-s.w * 0.42, 0, s.w * 0.42]) {
            for (const cz of [-s.l * 0.4, s.l * 0.4]) {
              const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, s.yStart, 1.1), colMat);
              col.position.set(cx, -s.yStart * 0.5, cz);
              col.castShadow = true;
              sg.add(col);
            }
          }
        } else {
          // Earth embankment under quarry hilltop
          const mound = new THREE.Mesh(
            new THREE.BoxGeometry(s.w - 0.5, s.yStart, s.l - 0.5),
            new THREE.MeshStandardMaterial({ color: 0x765d42, roughness: 0.96 })
          );
          mound.position.set(0, -s.yStart * 0.5 - 0.25, 0);
          sg.add(mound);
        }
      }

      // Ramp directional chevron arrows painted on ramps!
      if (Math.abs(dy) > 0.2) {
        const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffc830, side: THREE.DoubleSide });
        for (let k = -1; k <= 1; k++) {
          const ch = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.2), arrowMat);
          ch.rotation.x = -Math.PI / 2 - pitch;
          ch.position.set(0, k * (dy * 0.28) + 0.06, k * (horizLen * 0.28));
          sg.add(ch);
        }
      }

      // Guardrails along ramp edges
      if (s.guardrails) {
        const railMat = new THREE.MeshStandardMaterial({
          color: s.kind === 'steel_gangway' ? 0xf2b729 : 0xd0d8e2,
          roughness: 0.5,
          metalness: 0.35
        });
        for (const side of [-1, 1]) {
          if (Math.abs(dy) > 0.15) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, slopeLen), railMat);
            rail.position.set(side * (s.w * 0.5 - 0.2), 0.45, 0);
            rail.rotation.x = -pitch;
            sg.add(rail);
          } else {
            // Deck outer yellow curb strip
            const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.35, s.l), railMat);
            curb.position.set(side * (s.w * 0.5 - 0.2), 0.18, 0);
            sg.add(curb);
          }
        }
      }

      sg.position.set(s.x, midY, s.z);
      sg.rotation.y = s.yaw ?? 0;
      this.venueGroup.add(sg);
    }
  }

  private buildVenueScenery(level: TruckSimLevel): void {
    const venue: VenueType = level.venue;
    this.levelGroup.add(this.venueGroup);

    // Customize ground colors per venue so every single level feels like a brand-new world!
    const outerMat = this.outerGroundMesh.material as THREE.MeshStandardMaterial;
    this.baseYardMesh.visible = true;
    this.baseYardMesh.position.set(0, 0, 0);
    this.baseYardMesh.scale.set(1, 1, 1);

    if (venue === 'quarry_hill') {
      outerMat.color.setHex(0xd6e2ec);
    } else if (venue === 'ferry_ship' || venue === 'port_trailer_hub' || venue === 'container_maze') {
      outerMat.color.setHex(0x134a6e);
    } else if (venue === 'airport_apron' || venue === 'stadium_delivery') {
      outerMat.color.setHex(0x4f684e);
    } else if (venue === 'oil_refinery') {
      outerMat.color.setHex(0x5a564d);
    } else {
      outerMat.color.setHex(0x556858);
    }

    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xeaf0f6 });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xf4be2a });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x162b40, roughness: 0.12, metalness: 0.88 });

    // =========================================================================
    // 1. CITY ROUNDABOUT CHOWK
    // =========================================================================
    if (venue === 'roundabout_plaza') {
      // Wide Rotary Asphalt Ring & White Lane Circles
      const innerRing = new THREE.Mesh(new THREE.RingGeometry(10.8, 11.2, 48), yellowMat);
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.y = 0.03;
      const midRing = new THREE.Mesh(new THREE.RingGeometry(16.8, 17.1, 48), whiteMat);
      midRing.rotation.x = -Math.PI / 2;
      midRing.position.y = 0.03;
      const outerRing = new THREE.Mesh(new THREE.RingGeometry(23.2, 23.6, 48), yellowMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.y = 0.03;
      this.venueGroup.add(innerRing, midRing, outerRing);

      // 4 Zebra Crosswalks on North/South/East/West avenues
      for (const [cx, cz, horiz] of [
        [0, -28, true],
        [0, 28, true],
        [-28, 0, false],
        [28, 0, false]
      ] as Array<[number, number, boolean]>) {
        for (let i = -3; i <= 3; i++) {
          const bar = new THREE.Mesh(
            new THREE.PlaneGeometry(horiz ? 1.1 : 3.2, horiz ? 3.2 : 1.1),
            whiteMat
          );
          bar.rotation.x = -Math.PI / 2;
          bar.position.set(cx + (horiz ? i * 2.1 : 0), 0.03, cz + (horiz ? 0 : i * 2.1));
          this.venueGroup.add(bar);
        }
      }

      // Surrounding City Buildings framing the 4 corners of the Chowk!
      this.addBuildingBlock(-46, -44, 22, 14, 22, 0xb8c5d4);
      this.addBuildingBlock(46, -44, 22, 18, 22, 0xc9b59d);
      this.addBuildingBlock(-46, 44, 22, 16, 22, 0xa8b8c8);
      this.addBuildingBlock(46, 44, 22, 20, 22, 0xd4c7b4);
      for (const [tx, tz] of [[-32, -32], [32, -32], [-32, 32], [32, 32]]) {
        const tree = createSnowyPineTree(1.0);
        tree.position.set(tx, 0, tz);
        this.venueGroup.add(tree);
      }
      // Knockable Physics Streetlamps ringing the City Roundabout Plaza!
      const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.6 });
      const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe9b5 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const px = Math.cos(a) * 25.5;
        const pz = Math.sin(a) * 25.5;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), lampPoleMat);
        pole.position.y = 3.1;
        pole.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.0), lampPoleMat);
        arm.position.set(0, 6.0, 0.45);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), lampGlowMat);
        bulb.position.set(0, 5.9, 0.9);
        this.addKnockablePole(px, pz, 0, 'streetlamp', [pole, arm, bulb], 0.35);
      }
    }

    // =========================================================================
    // 2. 2-FLOOR ROOFTOP PARKING DECK
    // =========================================================================
    else if (venue === 'rooftop_garage') {
      // Painted parking stripes on Rooftop Wing + Skyline Buildings surrounding!
      for (const sx of [4.2, 10.6, 17.4, 23.6]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 9.5), whiteMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(sx, 4.24, -8);
        this.venueGroup.add(line);
      }
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(9.0, 2.0),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('LEVEL 2 ROOFTOP RAMP ↑', '#38e8ff'), side: THREE.DoubleSide })
      );
      sign.position.set(-22, 6.8, -16);
      sign.rotation.y = Math.PI;
      this.venueGroup.add(sign);

      this.addBuildingBlock(-54, 10, 18, 28, 36, 0x8ea2b8);
      this.addBuildingBlock(54, 10, 18, 32, 36, 0x9aa8ba);
      this.addBuildingBlock(0, 62, 54, 24, 18, 0x7c8ea3);
    }

    // =========================================================================
    // 3. WEIGHBRIDGE & BOOM GATE TOLL PLAZA
    // =========================================================================
    else if (venue === 'toll_customs') {
      // Overhead Highway Toll Canopy Spanning All 3 Lanes at z = -6!
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(58, 1.8, 11),
        new THREE.MeshStandardMaterial({ color: 0x1a5fb4, roughness: 0.4, metalness: 0.25 })
      );
      canopy.position.set(0, 6.8, -6);
      canopy.castShadow = true;
      const gantrySign = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 2.4),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('CUSTOMS • WEIGHBRIDGE LANE 1', '#22e58b'), side: THREE.DoubleSide })
      );
      gantrySign.position.set(-14, 6.8, -11.6);
      gantrySign.rotation.y = Math.PI;
      this.venueGroup.add(canopy, gantrySign);

      // Steel Digital Weighbridge Platform flush on Lane 1 at (-14, -12)
      const scalePlate = new THREE.Mesh(
        new THREE.BoxGeometry(6.2, 0.14, 11.5),
        new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.45, metalness: 0.65 })
      );
      scalePlate.position.set(-14, 0.07, -12);
      const scaleBorder = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.08, 11.9),
        new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.5 })
      );
      scaleBorder.position.set(-14, 0.04, -12);
      this.venueGroup.add(scalePlate, scaleBorder);

      // Highway dashed lane lines
      for (const lx of [-20, -8, 4, 16]) {
        for (let lz = -42; lz <= 42; lz += 7) {
          const d = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 3.0), whiteMat);
          d.rotation.x = -Math.PI / 2;
          d.position.set(lx, 0.03, lz);
          this.venueGroup.add(d);
        }
      }
    }

    // =========================================================================
    // 4. OCEAN FERRY SHIP BOARDING!
    // =========================================================================
    else if (venue === 'ferry_ship') {
      // Shift asphalt pier to West side (x = -55..0) so East side (x > 0) is open shimmering Ocean!
      this.baseYardMesh.scale.set(0.54, 1, 1);
      this.baseYardMesh.position.set(-29.7, 0, 0);

      const quayWall = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.2, 112),
        new THREE.MeshStandardMaterial({ color: 0x7a8594, roughness: 0.85 })
      );
      quayWall.position.set(-1.2, -0.4, 0);
      this.venueGroup.add(quayWall);

      const ocean = new THREE.Mesh(new THREE.PlaneGeometry(180, 260, 28, 28), this.oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(88, 0.02, 0);
      this.venueGroup.add(ocean);

      // Ro-Ro Ferry Ship Hull, Superstructure Bridge & Smokestack surrounding the playable Deck at x=26, y=2.6!
      const hullMat = new THREE.MeshStandardMaterial({ color: 0x183454, roughness: 0.55 });
      const redHull = new THREE.MeshStandardMaterial({ color: 0xb8352a, roughness: 0.65 });
      const whiteHull = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.4 });

      const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(26.5, 2.2, 62), redHull);
      lowerHull.position.set(26, 0.4, 0);
      const upperHull = new THREE.Mesh(new THREE.BoxGeometry(26.8, 2.4, 62), hullMat);
      upperHull.position.set(26, 2.4, 0);
      // Tall East outer ship bulwark + Bow & Stern walls
      const eastRail = new THREE.Mesh(new THREE.BoxGeometry(1.0, 3.2, 58), whiteHull);
      eastRail.position.set(38.6, 4.2, 0);
      const bow = new THREE.Mesh(new THREE.BoxGeometry(25.5, 4.2, 4.0), whiteHull);
      bow.position.set(26, 4.5, 29);
      // Ferry Passenger Bridge Tower rising on the Stern (z = -31)
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(24, 11, 9), whiteHull);
      bridge.position.set(26, 8.2, -30);
      bridge.castShadow = true;
      const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(21, 2.2, 0.3), glassMat);
      bridgeWin.position.set(26, 11.4, -25.4);
      const funnel = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.9, 5.2, 12),
        new THREE.MeshStandardMaterial({ color: 0xe68a2e, roughness: 0.45 })
      );
      funnel.position.set(26, 15.8, -31);
      const shipSign = new THREE.Mesh(
        new THREE.PlaneGeometry(11, 2.0),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('PACIFIC RO-RO FERRY', '#38e8ff'), side: THREE.DoubleSide })
      );
      shipSign.position.set(26, 9.2, -25.3);
      this.venueGroup.add(lowerHull, upperHull, eastRail, bow, bridge, bridgeWin, funnel, shipSign);
    }

    // =========================================================================
    // 5. OLD CITY DEAD-END SERVICE ALLEY
    // =========================================================================
    else if (venue === 'alley_3point') {
      // Tall urban brick/plaster facades rising behind the alley walls
      this.addBuildingBlock(-38, -4, 22, 18, 76, 0x9c6b5a);
      this.addBuildingBlock(38, 12, 22, 20, 48, 0x8f9cae);
      this.addBuildingBlock(-12, 46, 36, 16, 18, 0xb59b82);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(7.2, 1.8),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('DEAD END • ROAD CLOSED', '#ff5a14'), side: THREE.DoubleSide })
      );
      sign.position.set(-12, 3.6, 25.5);
      sign.rotation.y = Math.PI;
      this.venueGroup.add(sign);
    }

    // =========================================================================
    // 6. BUSY 4-LANE CITY AVENUE + WORKING TRAFFIC SIGNAL
    // =========================================================================
    else if (venue === 'city_avenue') {
      // Crossroad yellow double center lines & zebra crosswalks
      const hLine = new THREE.Mesh(new THREE.PlaneGeometry(96, 0.35), yellowMat);
      hLine.rotation.x = -Math.PI / 2;
      hLine.position.set(0, 0.03, 0);
      this.venueGroup.add(hLine);

      for (const zx of [-34, -22, -10, 2, 14, 26, 38]) {
        const dash1 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.24), whiteMat);
        dash1.rotation.x = -Math.PI / 2;
        dash1.position.set(zx, 0.03, -10);
        const dash2 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.24), whiteMat);
        dash2.rotation.x = -Math.PI / 2;
        dash2.position.set(zx, 0.03, 10);
        this.venueGroup.add(dash1, dash2);
      }

      // Overhead Traffic Signal Gantry at z = -12
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, metalness: 0.6 });
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.6, 8), poleMat);
      p1.position.set(-34, 3.8, -12);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 7.6, 8), poleMat);
      p2.position.set(34, 3.8, -12);
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(68, 0.45, 0.45), poleMat);
      crossBeam.position.set(0, 7.3, -12);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 0.7), poleMat);
      housing.position.set(-14, 7.1, -12);
      this.trafficRedMat = new THREE.MeshBasicMaterial({ color: 0x441111 });
      this.trafficGreenMat = new THREE.MeshBasicMaterial({ color: 0x22e58b });
      const redBulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), this.trafficRedMat);
      redBulb.position.set(-14.5, 7.1, -12.4);
      const greenBulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), this.trafficGreenMat);
      greenBulb.position.set(-13.5, 7.1, -12.4);
      this.venueGroup.add(p1, p2, crossBeam, housing, redBulb, greenBulb);

      // City buildings along far North & South sidewalks + Knockable Avenue Streetlamps
      this.addBuildingBlock(-38, 48, 28, 18, 16, 0x9fb0c4);
      this.addBuildingBlock(34, 48, 28, 22, 16, 0xc7b299);
      this.addBuildingBlock(46, -42, 22, 16, 20, 0x899bb0);
      const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe9b5 });
      for (const [lx, lz] of [[-12, -16], [12, -16], [-12, 16], [24, 16]]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 5.8, 8), poleMat);
        p.position.y = 2.9;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), lampGlowMat);
        b.position.y = 5.9;
        this.addKnockablePole(lx, lz, 0, 'streetlamp', [p, b], 0.35);
      }
    }

    // =========================================================================
    // 7. SERVICE COMPLEX + AUTOMATED SPINNING-BRUSH TRUCK WASH TUNNEL
    // =========================================================================
    else if (venue === 'service_wash') {
      // Wash Tunnel Roof + Illuminated Neon Arch + 3 Spinning Cyan Foam Roller Brushes at (0, 12)!
      const archMat = new THREE.MeshStandardMaterial({ color: 0x1b6fe5, roughness: 0.35, metalness: 0.3 });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.9, 15), archMat);
      roof.position.set(0, 5.1, 12);
      roof.castShadow = true;
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 1.8),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('EXPRESS TRUCK WASH', '#38e8ff'), side: THREE.DoubleSide })
      );
      sign.position.set(0, 6.4, 4.4);
      sign.rotation.y = Math.PI;
      this.venueGroup.add(roof, sign);

      const brushMat = new THREE.MeshStandardMaterial({
        color: 0x22c8ff,
        roughness: 0.5,
        emissive: 0x0a5a88,
        emissiveIntensity: 0.45
      });
      // Left & Right vertical spinning roller brushes + Overhead horizontal brush!
      for (const bx of [-3.4, 3.4]) {
        const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.8, 10), brushMat);
        brush.position.set(bx, 2.1, 12);
        this.venueGroup.add(brush);
        this.washBrushes.push(brush);
      }
      const topBrush = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 6.2, 10), brushMat);
      topBrush.rotation.z = Math.PI / 2;
      topBrush.position.set(0, 4.0, 14.5);
      this.venueGroup.add(topBrush);
      this.washBrushes.push(topBrush);

      // Animated water mist droplets inside tunnel
      const mistG = new THREE.Group();
      const dropMat = new THREE.MeshBasicMaterial({ color: 0xbef4ff, transparent: true, opacity: 0.55 });
      for (let i = 0; i < 26; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), dropMat);
        drop.position.set((Math.random() - 0.5) * 7.5, 0.6 + Math.random() * 3.8, 7 + Math.random() * 10);
        mistG.add(drop);
      }
      this.venueGroup.add(mistG);
      this.washMistGroup = mistG;
    }

    // =========================================================================
    // 8. INDOOR LOGISTICS WAREHOUSE HANGAR (ROOF TRUSSES + WALLS + LIGHTS)
    // =========================================================================
    else if (venue === 'indoor_warehouse') {
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xcbd4df, roughness: 0.72 });
      const beamMat = new THREE.MeshStandardMaterial({ color: 0x314054, roughness: 0.55, metalness: 0.4 });
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });

      // 4 Tall Hangar Perimeter Walls enclosing the yard
      for (const [wx, wz, w, l] of [
        [0, 48, 98, 1.5],
        [0, -48, 98, 1.5],
        [-48, 0, 1.5, 98],
        [48, 0, 1.5, 98]
      ]) {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(w, 15, l), wallMat);
        wMesh.position.set(wx, 7.5, wz);
        wMesh.receiveShadow = true;
        this.venueGroup.add(wMesh);
      }

      // Steel Roof Trusses + Glowing Hangar Strip Lights overhead at y = 14.8m!
      for (let tz = -36; tz <= 36; tz += 18) {
        const truss = new THREE.Mesh(new THREE.BoxGeometry(96, 0.7, 0.9), beamMat);
        truss.position.set(0, 14.8, tz);
        const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(58, 0.25, 0.5), lampMat);
        lightStrip.position.set(0, 14.3, tz);
        this.venueGroup.add(truss, lightStrip);
      }

      // Numbered Roll-Up Shutter Doors on North Indoor Wall
      const doorMat = new THREE.MeshStandardMaterial({ color: 0x45566b, roughness: 0.5, metalness: 0.4 });
      for (let i = 0; i < 4; i++) {
        const dx = -28 + i * 16;
        const door = new THREE.Mesh(new THREE.BoxGeometry(6.0, 5.4, 0.4), doorMat);
        door.position.set(dx, 2.7, 47.1);
        const s = new THREE.Mesh(
          new THREE.PlaneGeometry(4.6, 1.4),
          new THREE.MeshBasicMaterial({ map: createBaySignTexture(`SHUTTER 0${i + 1}`) })
        );
        s.position.set(dx, 6.4, 47.0);
        s.rotation.y = Math.PI;
        this.venueGroup.add(door, s);
      }
    }

    // =========================================================================
    // 9. ALPINE CONSTRUCTION QUARRY HILL
    // =========================================================================
    else if (venue === 'quarry_hill') {
      const dirtMat = new THREE.MeshStandardMaterial({ color: 0x8b6f50, roughness: 0.96 });
      const groundDirt = new THREE.Mesh(new THREE.PlaneGeometry(108, 108), dirtMat);
      groundDirt.rotation.x = -Math.PI / 2;
      groundDirt.position.y = 0.02;
      groundDirt.receiveShadow = true;
      this.venueGroup.add(groundDirt);

      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const pine = createSnowyPineTree(1.25 + (i % 3) * 0.35);
        pine.position.set(Math.cos(a) * 60, 0, Math.sin(a) * 60);
        this.venueGroup.add(pine);
      }
    }

    // =========================================================================
    // 10. INTERNATIONAL AIRPORT CARGO APRON & GIANT 3D CARGO JET!
    // =========================================================================
    else if (venue === 'airport_apron') {
      // Yellow Taxiway Centerline & Glowing Blue Runway Edge Lights
      const taxiLine = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 96), yellowMat);
      taxiLine.rotation.x = -Math.PI / 2;
      taxiLine.position.set(-28, 0.03, 0);
      this.venueGroup.add(taxiLine);

      const blueLightMat = new THREE.MeshBasicMaterial({ color: 0x38a8ff });
      const stemMat = new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.45 });
      for (let lz = -42; lz <= 42; lz += 12) {
        for (const lx of [-42, 42]) {
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.1, 8), stemMat);
          stem.position.y = 0.55;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), blueLightMat);
          bulb.position.y = 1.15;
          this.addKnockablePole(lx, lz, 0, 'runway_light', [stem, bulb], 0.3);
        }
      }

      // Giant Detailed 3D Cargo Airplane parked at (0, 0, -2) with Lowered Rear Cargo Ramp facing +Z!
      const plane = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5fa, roughness: 0.32, metalness: 0.25 });
      const blueTrim = new THREE.MeshStandardMaterial({ color: 0x1858a8, roughness: 0.38 });
      const engineMat = new THREE.MeshStandardMaterial({ color: 0x3a4654, roughness: 0.4, metalness: 0.7 });

      const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 22, 18), bodyMat);
      fuselage.rotation.x = Math.PI / 2;
      fuselage.position.set(0, 3.6, 0);
      fuselage.castShadow = true;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 16), bodyMat);
      nose.scale.set(1, 1, 1.5);
      nose.position.set(0, 3.6, -11);
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 2.2), glassMat);
      cockpit.position.set(0, 4.7, -11.4);

      // Massive Swept Wings (Span = 42m!)
      const leftWing = new THREE.Mesh(new THREE.BoxGeometry(19, 0.45, 5.2), bodyMat);
      leftWing.position.set(-11, 3.2, -1);
      leftWing.rotation.y = 0.16;
      leftWing.castShadow = true;
      const rightWing = new THREE.Mesh(new THREE.BoxGeometry(19, 0.45, 5.2), bodyMat);
      rightWing.position.set(11, 3.2, -1);
      rightWing.rotation.y = -0.16;
      rightWing.castShadow = true;

      // 4 Underwing Jet Engines
      for (const ex of [-14.5, -7.5, 7.5, 14.5]) {
        const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.8, 3.4, 14), engineMat);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(ex, 2.1, -2.0);
        eng.castShadow = true;
        plane.add(eng);
      }

      // Tall Vertical Tail Fin & Horizontal Stabilizers
      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.5, 4.8), blueTrim);
      tailFin.position.set(0, 8.2, 9.6);
      const hStab = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.35, 2.8), blueTrim);
      hStab.position.set(0, 4.8, 10.2);

      // Lowered Rear Cargo Loading Ramp facing +Z right toward the Target Parking Bay!
      const rearRamp = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 5.4), engineMat);
      rearRamp.position.set(0, 1.1, 13.0);
      rearRamp.rotation.x = 0.24;

      plane.add(fuselage, nose, cockpit, leftWing, rightWing, tailFin, hStab, rearRamp);
      plane.position.set(0, 0, -2);
      this.venueGroup.add(plane);

      // Airport ATC Control Tower in the background!
      const towerStem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 26, 10), bodyMat);
      towerStem.position.set(-48, 13, 44);
      const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 3.6, 4.5, 10), glassMat);
      towerCab.position.set(-48, 27.5, 44);
      const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.8, 10), blueTrim);
      towerCap.position.set(-48, 30, 44);
      this.venueGroup.add(towerStem, towerCab, towerCap);
    }

    // =========================================================================
    // 11. PRO TRUCK DRIVING ACADEMY (DOUBLE-U & S-CURVE CIRCUIT)
    // =========================================================================
    else if (venue === 'license_track') {
      // Painted bright white track guidelines & red/white apex curbs around both 180° Hairpin Loops!
      const redMat = new THREE.MeshBasicMaterial({ color: 0xe63946 });
      for (const lx of [-34, -18, -8, 8, 18, 34]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 62), whiteMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(lx, 0.03, 0);
        this.venueGroup.add(line);
      }
      // Red/white checkered hairpin apex markers
      for (let i = 0; i < 8; i++) {
        const m = i % 2 === 0 ? redMat : whiteMat;
        const c1 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), m);
        c1.rotation.x = -Math.PI / 2;
        c1.position.set(-22 + i * 2.4, 0.04, 32);
        const c2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), m);
        c2.rotation.x = -Math.PI / 2;
        c2.position.set(4 + i * 2.4, 0.04, -32);
        this.venueGroup.add(c1, c2);
      }
      const archSign = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 2.2),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('HEAVY LICENSE EXAM CIRCUIT', '#ffd12e'), side: THREE.DoubleSide })
      );
      archSign.position.set(0, 6.8, -38);
      archSign.rotation.y = Math.PI;
      this.venueGroup.add(archSign);
    }

    // =========================================================================
    // 12. GRAND NIGHT PORT HUB (BOSS ARTICULATED TRAILER LEVEL)
    // =========================================================================
    else if (venue === 'port_trailer_hub') {
      const ocean = new THREE.Mesh(new THREE.PlaneGeometry(140, 240, 20, 20), this.oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(125, 0.02, 0);
      this.venueGroup.add(ocean);

      // Huge Yellow Port Gantry Crane towering over the East Quay
      const craneMat = new THREE.MeshStandardMaterial({ color: 0xf0ad24, roughness: 0.45, metalness: 0.35 });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(18, 1.6, 2.6), craneMat);
      beam.position.set(46, 16, 0);
      this.venueGroup.add(beam);
      for (const [lx, lz] of [[38, -1.2], [54, -1.2], [38, 1.2], [54, 1.2]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 16, 0.8), craneMat);
        leg.position.set(lx, 8, lz);
        this.venueGroup.add(leg);
      }
    }

    // =========================================================================
    // 13. HIGHWAY OVERPASS & FLYOVER INTERCHANGE
    // =========================================================================
    else if (venue === 'overpass_bridge') {
      // Highway dashed lines underneath the overpass
      for (let hx = -14; hx <= 14; hx += 6) {
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.24), yellowMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(hx, 0.03, 0);
        this.venueGroup.add(dash);
      }
      // Overhead Highway Interstate Gantry Sign at North Deck Edge
      const gantryMat = new THREE.MeshStandardMaterial({ color: 0x3b4859, metalness: 0.55, roughness: 0.4 });
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 12, 8), gantryMat);
      pL.position.set(-34, 6, 36);
      const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 12, 8), gantryMat);
      pR.position.set(34, 6, 36);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(68, 0.6, 0.6), gantryMat);
      bar.position.set(0, 11.5, 36);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 2.4),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('INTERSTATE FLYOVER • MAX 40T', '#22e58b'), side: THREE.DoubleSide })
      );
      sign.position.set(0, 11.5, 35.6);
      sign.rotation.y = Math.PI;
      this.venueGroup.add(pL, pR, bar, sign);

      this.addBuildingBlock(-56, -24, 18, 22, 28, 0x8ea2b8);
      this.addBuildingBlock(56, 24, 18, 26, 28, 0x9aa8ba);
      this.addBuildingBlock(56, -24, 18, 18, 26, 0x7c8ea3);
    }

    // =========================================================================
    // 14. INDUSTRIAL OIL REFINERY & TANK FARM
    // =========================================================================
    else if (venue === 'oil_refinery') {
      const tankMat = new THREE.MeshStandardMaterial({ color: 0xd6dde6, roughness: 0.35, metalness: 0.45 });
      const pipeMat = new THREE.MeshStandardMaterial({ color: 0xc97b28, roughness: 0.45, metalness: 0.55 });
      const hazardMat = new THREE.MeshBasicMaterial({ color: 0xff5a14 });

      // Giant Cylindrical Oil Storage Tanks outside the yard perimeter
      for (const [tx, tz, r, h] of [
        [-52, 28, 9, 14],
        [-52, -16, 8, 12],
        [52, 24, 9.5, 15],
        [52, -24, 8.5, 13],
        [0, 56, 11, 14]
      ]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), tankMat);
        tank.position.set(tx, h * 0.5, tz);
        tank.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.08, r + 0.08, 1.1, 24), hazardMat);
        stripe.position.set(tx, h * 0.72, tz);
        this.venueGroup.add(tank, stripe);
      }

      // Overhead Steel Pipe Rack spanning West-East at y = 7.4m (clears all trucks cleanly!)
      const pipe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 92, 10), pipeMat);
      pipe1.rotation.z = Math.PI / 2;
      pipe1.position.set(0, 7.6, 16);
      const pipe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 92, 10), tankMat);
      pipe2.rotation.z = Math.PI / 2;
      pipe2.position.set(0, 8.4, 17.2);
      const refinerySign = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 2.2),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('HAZMAT REFINERY • NO SMOKING', '#ff5a14'), side: THREE.DoubleSide })
      );
      refinerySign.position.set(-28, 7.2, 4);
      refinerySign.rotation.y = Math.PI;
      this.venueGroup.add(pipe1, pipe2, refinerySign);
    }

    // =========================================================================
    // 15. DEEP-SEA CONTAINER TERMINAL MAZE
    // =========================================================================
    else if (venue === 'container_maze') {
      const ocean = new THREE.Mesh(new THREE.PlaneGeometry(140, 240, 20, 20), this.oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(125, 0.02, 0);
      this.venueGroup.add(ocean);

      // Painted Container Yard Safety Lanes
      for (const lx of [-24, 0, 24]) {
        const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 76), yellowMat);
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(lx, 0.03, 0);
        this.venueGroup.add(lane);
      }

      // Twin Red/White STS Port Cranes towering on East Pier Edge
      const craneRed = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.45, metalness: 0.35 });
      for (const cz of [-22, 22]) {
        const boom = new THREE.Mesh(new THREE.BoxGeometry(26, 1.5, 2.4), craneRed);
        boom.position.set(52, 18, cz);
        const leg1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 18, 1.0), craneRed);
        leg1.position.set(48, 9, cz - 2.5);
        const leg2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 18, 1.0), craneRed);
        leg2.position.set(48, 9, cz + 2.5);
        this.venueGroup.add(boom, leg1, leg2);
      }
    }

    // =========================================================================
    // 16. GRAND STADIUM CONCERT & LOGISTICS PLAZA
    // =========================================================================
    else if (venue === 'stadium_delivery') {
      const facadeMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.4, metalness: 0.25 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0x2e4a70, roughness: 0.45, metalness: 0.5 });
      const darkSteel = new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.6, roughness: 0.4 });

      // Grand Stadium Arena Wall & Steel Trim rising along the North Backdrop (z = +54)
      const arenaWall = new THREE.Mesh(new THREE.BoxGeometry(88, 18, 14), facadeMat);
      arenaWall.position.set(0, 9, 55);
      arenaWall.castShadow = true;
      const trimBand = new THREE.Mesh(new THREE.BoxGeometry(89, 1.1, 14.2), trimMat);
      trimBand.position.set(0, 15.5, 55);
      const stageSign = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 2.6),
        new THREE.MeshBasicMaterial({ map: createBaySignTexture('GRAND ARENA • BACKSTAGE LOADING', '#e8f1ff'), side: THREE.DoubleSide })
      );
      stageSign.position.set(0, 11.5, 47.8);
      stageSign.rotation.y = Math.PI;
      this.venueGroup.add(arenaWall, trimBand, stageSign);

      // 4 Tall Stadium Light Stanchions on corners
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff7dd });
      for (const [sx, sz] of [[-42, 46], [42, 46]]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 24, 10), darkSteel);
        pole.position.set(sx, 12, sz);
        const bank = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.6, 1.0), bulbMat);
        bank.position.set(sx, 24, sz);
        this.venueGroup.add(pole, bank);
      }
    }

    // =========================================================================
    // 17. GRAND INTERMODAL RAIL-PORT MEGA DEPOT (JOB-25 FINALE)
    // =========================================================================
    else if (venue === 'mega_depot') {
      const ocean = new THREE.Mesh(new THREE.PlaneGeometry(140, 240, 20, 20), this.oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(125, 0.02, 0);
      this.venueGroup.add(ocean);

      // Freight Railway Tracks & Parked Cargo Railcars along far North Border (z = +46)
      const railMat = new THREE.MeshStandardMaterial({ color: 0x485464, metalness: 0.75, roughness: 0.35 });
      for (const rz of [44.5, 46.2]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 0.16), railMat);
        rail.position.set(0, 0.07, rz);
        this.venueGroup.add(rail);
      }
      const carColors = [0x1b6fe5, 0xd94b38, 0x2a8a5e, 0xe68a2e];
      for (let i = 0; i < 4; i++) {
        const rcar = new THREE.Mesh(
          new THREE.BoxGeometry(16, 3.8, 3.2),
          new THREE.MeshStandardMaterial({ color: carColors[i], roughness: 0.55 })
        );
        rcar.position.set(-30 + i * 20, 2.2, 45.3);
        rcar.castShadow = true;
        this.venueGroup.add(rcar);
      }

      // Steel Weighbridge Plate at (-28, 12) for JOB-25 Boss Scale!
      const scalePlate = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 0.14, 12.5),
        new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.45, metalness: 0.65 })
      );
      scalePlate.position.set(-28, 0.07, 12);
      const scaleBorder = new THREE.Mesh(
        new THREE.BoxGeometry(7.0, 0.08, 12.9),
        new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.5 })
      );
      scaleBorder.position.set(-28, 0.04, 12);
      this.venueGroup.add(scalePlate, scaleBorder);

      // Dual Yellow Gantry Cranes framing the East Quay
      const craneMat = new THREE.MeshStandardMaterial({ color: 0xf0ad24, roughness: 0.45, metalness: 0.35 });
      for (const cz of [-18, 18]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(18, 1.6, 2.6), craneMat);
        beam.position.set(48, 17, cz);
        this.venueGroup.add(beam);
        for (const [lx, lz] of [[42, cz - 1.2], [54, cz - 1.2], [42, cz + 1.2], [54, cz + 1.2]]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 17, 0.85), craneMat);
          leg.position.set(lx, 8.5, lz);
          this.venueGroup.add(leg);
        }
      }
    }
  }

  private buildObstacleMesh(ob: ObstacleBox): THREE.Group {
    const og = new THREE.Group();
    if (ob.kind === 'invisible_collider') {
      og.position.set(ob.x, ob.y ?? 0, ob.z);
      og.rotation.y = ob.yaw ?? 0;
      return og;
    }

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c212b, roughness: 0.75, metalness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x102030, roughness: 0.12, metalness: 0.88 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xa2b0c2, roughness: 0.28, metalness: 0.82 });
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3d1 });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff9d00 });

    if (ob.kind === 'fountain') {
      // Sculpted City Roundabout Plaza Fountain Monument!
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb7c0cb, roughness: 0.8 });
      const grassMat = new THREE.MeshStandardMaterial({ color: 0x3b8a4e, roughness: 0.92 });
      const waterMat = new THREE.MeshStandardMaterial({ color: 0x29a8df, roughness: 0.15, metalness: 0.3 });

      const curb = new THREE.Mesh(new THREE.CylinderGeometry(ob.w * 0.52, ob.w * 0.55, 0.48, 28), stoneMat);
      curb.position.y = 0.24;
      const lawn = new THREE.Mesh(new THREE.CylinderGeometry(ob.w * 0.48, ob.w * 0.48, 0.52, 28), grassMat);
      lawn.position.y = 0.28;
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.85, 22), stoneMat);
      pool.position.y = 0.75;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.9, 20), waterMat);
      water.position.y = 0.78;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.95, 5.2, 12), stoneMat);
      spire.position.y = 3.2;
      spire.castShadow = true;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 14), new THREE.MeshStandardMaterial({ color: 0xffb830, metalness: 0.7, roughness: 0.25 }));
      crown.position.y = 6.1;
      og.add(curb, lawn, pool, water, spire, crown);
    } else if (ob.kind === 'pillar') {
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x455366, roughness: 0.45, metalness: 0.65 });
      const warnMat = new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.5 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 1.8, ob.l), warnMat);
      base.position.y = 0.9;
      base.castShadow = true;
      const col = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.72, ob.h, ob.l * 0.72), steelMat);
      col.position.y = ob.h * 0.5;
      col.castShadow = true;
      og.add(base, col);
    } else if (ob.kind === 'booth') {
      const boothMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.55 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.l), boothMat);
      body.position.y = ob.h * 0.5;
      body.castShadow = true;
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(ob.w + 0.12, 1.15, ob.l * 0.55),
        new THREE.MeshStandardMaterial({ color: 0xffe49c, emissive: 0xffaa33, emissiveIntensity: 1.1 })
      );
      win.position.y = 2.15;
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.24, 0.7, ob.l + 0.4), new THREE.MeshStandardMaterial({ color: 0xf2b729 }));
      bumper.position.y = 0.35;
      og.add(body, win, bumper);
    } else if (ob.kind === 'wall') {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(ob.w, ob.h, ob.l),
        new THREE.MeshStandardMaterial({ color: 0x7b8594, roughness: 0.85 })
      );
      wall.position.y = ob.h * 0.5;
      wall.castShadow = true;
      wall.receiveShadow = true;
      og.add(wall);
    } else if (ob.kind === 'boulder') {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(ob.w * 0.52, 0),
        new THREE.MeshStandardMaterial({ color: 0x787e87, roughness: 0.94, flatShading: true })
      );
      rock.scale.set(1, ob.h / ob.w, ob.l / ob.w);
      rock.position.y = ob.h * 0.45;
      rock.castShadow = true;
      og.add(rock);
    } else if (ob.kind === 'container') {
      const mat = new THREE.MeshStandardMaterial({
        map: createCorrugatedTexture(ob.color ?? 0x1b6fe5),
        roughness: 0.55,
        metalness: 0.35
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.l), mat);
      box.position.y = ob.h * 0.5;
      box.castShadow = true;
      box.receiveShadow = true;
      og.add(box);
    } else if (ob.kind === 'trailer') {
      const mat = new THREE.MeshStandardMaterial({
        map: createCorrugatedTexture(ob.color ?? 0xd9532f),
        roughness: 0.5
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h * 0.72, ob.l), mat);
      box.position.y = ob.h * 0.36 + 0.9;
      box.castShadow = true;
      og.add(box);
      const wGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.4, 12);
      wGeo.rotateZ(Math.PI / 2);
      for (const wz of [-ob.l * 0.35, -ob.l * 0.22, ob.l * 0.32]) {
        for (const wx of [-ob.w * 0.45, ob.w * 0.45]) {
          const w = new THREE.Mesh(wGeo, darkMat);
          w.position.set(wx, 0.45, wz);
          og.add(w);
        }
      }
    } else if (ob.kind === 'parked_truck') {
      const cabMat = new THREE.MeshStandardMaterial({ color: ob.color ?? 0xd94b38, roughness: 0.35, metalness: 0.2 });
      const cargoMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f6, roughness: 0.45 });
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.85, 0.36, ob.l * 0.94), darkMat);
      chassis.position.y = 0.72;
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.96, ob.h * 0.68, ob.l * 0.62), cargoMat);
      cargo.position.set(0, ob.h * 0.34 + 0.88, -ob.l * 0.16);
      cargo.castShadow = true;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.9, ob.h * 0.62, ob.l * 0.3), cabMat);
      cab.position.set(0, ob.h * 0.31 + 0.84, ob.l * 0.32);
      cab.castShadow = true;
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.78, 0.65, 0.12), glassMat);
      windshield.position.set(0, ob.h * 0.52 + 0.84, ob.l * 0.47);
      og.add(chassis, cargo, cab, windshield);

      for (const sx of [-ob.w * 0.34, ob.w * 0.34]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headLightMat);
        hl.position.set(sx, 1.1, ob.l * 0.475);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), tailLightMat);
        tl.position.set(sx, 0.92, -ob.l * 0.475);
        og.add(hl, tl);
      }

      const tGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.4, 14);
      tGeo.rotateZ(Math.PI / 2);
      const rGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.43, 10);
      rGeo.rotateZ(Math.PI / 2);
      for (const wz of [ob.l * 0.32, -ob.l * 0.08, -ob.l * 0.34]) {
        for (const wx of [-ob.w * 0.45, ob.w * 0.45]) {
          const tire = new THREE.Mesh(tGeo, darkMat);
          tire.position.set(wx, 0.54, wz);
          const rim = new THREE.Mesh(rGeo, rimMat);
          rim.position.copy(tire.position);
          og.add(tire, rim);
        }
      }
    } else if (ob.kind === 'parked_car') {
      const bodyMat = new THREE.MeshStandardMaterial({ color: ob.color ?? 0x457b9d, roughness: 0.25, metalness: 0.45 });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.94, 0.62, ob.l * 0.94), bodyMat);
      lower.position.y = 0.62;
      lower.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.78, 0.56, ob.l * 0.48), bodyMat);
      cabin.position.set(0, 1.18, -ob.l * 0.05);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.8, 0.44, ob.l * 0.44), glassMat);
      glass.position.set(0, 1.18, -ob.l * 0.05);
      og.add(lower, cabin, glass);
      for (const sx of [-ob.w * 0.34, ob.w * 0.34]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.06), headLightMat);
        hl.position.set(sx, 0.68, ob.l * 0.475);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.06), tailLightMat);
        tl.position.set(sx, 0.72, -ob.l * 0.475);
        og.add(hl, tl);
      }
      const tGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
      tGeo.rotateZ(Math.PI / 2);
      for (const wz of [ob.l * 0.3, -ob.l * 0.3]) {
        for (const wx of [-ob.w * 0.44, ob.w * 0.44]) {
          const tire = new THREE.Mesh(tGeo, darkMat);
          tire.position.set(wx, 0.36, wz);
          og.add(tire);
        }
      }
    } else if (ob.kind === 'bus') {
      const busMat = new THREE.MeshStandardMaterial({ color: ob.color ?? 0x1b6fe5, roughness: 0.32, metalness: 0.25 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.4 });
      const shell = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.96, ob.h * 0.78, ob.l * 0.96), busMat);
      shell.position.y = ob.h * 0.39 + 0.58;
      shell.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.98, 0.32, ob.l * 0.97), stripeMat);
      stripe.position.y = 1.35;
      const sideWindows = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.98, 0.95, ob.l * 0.84), glassMat);
      sideWindows.position.set(0, ob.h * 0.58 + 0.45, -0.1);
      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.86, 1.25, 0.14), glassMat);
      frontGlass.position.set(0, ob.h * 0.52 + 0.48, ob.l * 0.48);
      og.add(shell, stripe, sideWindows, frontGlass);
      for (const sx of [-ob.w * 0.35, ob.w * 0.35]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.08), headLightMat);
        hl.position.set(sx, 0.92, ob.l * 0.485);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.08), tailLightMat);
        tl.position.set(sx, 1.1, -ob.l * 0.485);
        og.add(hl, tl);
      }
      const tGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.38, 12);
      tGeo.rotateZ(Math.PI / 2);
      for (const wz of [ob.l * 0.32, -ob.l * 0.32]) {
        for (const wx of [-ob.w * 0.45, ob.w * 0.45]) {
          const tire = new THREE.Mesh(tGeo, darkMat);
          tire.position.set(wx, 0.54, wz);
          og.add(tire);
        }
      }
    } else if (ob.kind === 'fuel_pump') {
      const curbMat = new THREE.MeshStandardMaterial({ color: 0xaab4c2, roughness: 0.85 });
      const blueMat = new THREE.MeshStandardMaterial({ color: 0x1b6fe5, roughness: 0.35 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.35 });
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
      const island = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.28, ob.l), curbMat);
      island.position.y = 0.14;
      og.add(island);
      for (const fz of [-ob.l * 0.24, ob.l * 0.24]) {
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.72), whiteMat);
        pump.position.set(0, 1.2, fz);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.32, 0.78), blueMat);
        cap.position.set(0, 2.15, fz);
        const lcd = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.45), screenMat);
        lcd.position.set(0, 1.55, fz);
        og.add(pump, cap, lcd);
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 2.0, 0.55, ob.l + 1.2), blueMat);
      canopy.position.y = 4.4;
      og.add(canopy);
      for (const cz of [-ob.l * 0.4, ob.l * 0.4]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.2, 8), whiteMat);
        col.position.set(0, 2.2, cz);
        og.add(col);
      }
    } else if (ob.kind === 'excavator') {
      const catMat = new THREE.MeshStandardMaterial({ color: 0xf2b01e, roughness: 0.4, metalness: 0.2 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6675, roughness: 0.45, metalness: 0.7 });
      for (const tx of [-ob.w * 0.36, ob.w * 0.36]) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.74, ob.l * 0.72), darkMat);
        track.position.set(tx, 0.37, -ob.l * 0.08);
        og.add(track);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.78, 0.95, ob.l * 0.56), catMat);
      deck.position.set(0, 1.25, -ob.l * 0.14);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.28, 1.45), darkMat);
      cab.position.set(-0.48, 2.25, -ob.l * 0.05);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beaconMat);
      beacon.position.set(-0.48, 3.0, -ob.l * 0.05);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.45, 2.45), catMat);
      boom.position.set(0.38, 2.15, ob.l * 0.16);
      boom.rotation.x = -0.58;
      const stick = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.75), catMat);
      stick.position.set(0.38, 1.95, ob.l * 0.4);
      stick.rotation.x = 0.85;
      const bucket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.85), steelMat);
      bucket.position.set(0.38, 0.88, ob.l * 0.44);
      og.add(deck, cab, beacon, boom, stick, bucket);
    } else {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.l), this.concreteMat);
      bar.position.y = ob.h * 0.5;
      bar.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.04, 0.22, ob.l + 0.04), this.coneMat);
      cap.position.y = ob.h - 0.14;
      og.add(bar, cap);
    }

    og.position.set(ob.x, ob.y ?? 0, ob.z);
    og.rotation.y = ob.yaw ?? 0;
    return og;
  }

  private buildTrafficMesh(def: MovingTrafficDef): { mesh: THREE.Group; w: number; l: number } {
    if (def.kind === 'forklift') {
      const fl = new THREE.Group();
      const yellow = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.45 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.6 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 2.5), yellow);
      body.position.y = 0.75;
      body.castShadow = true;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), dark);
      cab.position.set(0, 1.7, -0.2);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 0.22), dark);
      mast.position.set(0, 1.4, 1.3);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffaa00 }));
      beacon.position.set(0, 2.4, -0.2);
      fl.add(body, cab, mast, beacon);
      return { mesh: fl, w: 1.8, l: 3.0 };
    }
    const kind = def.kind === 'bus' ? 'bus' : def.kind === 'truck' ? 'parked_truck' : 'parked_car';
    const w = def.kind === 'bus' ? 2.7 : def.kind === 'truck' ? 2.6 : 2.1;
    const l = def.kind === 'bus' ? 9.8 : def.kind === 'truck' ? 7.2 : 4.5;
    const h = def.kind === 'bus' ? 3.2 : def.kind === 'truck' ? 3.1 : 1.6;
    const mesh = this.buildObstacleMesh({ x: 0, z: 0, w, l, h, kind, color: def.color });
    return { mesh, w, l };
  }

  public loadLevel(level: TruckSimLevel): void {
    this.clearLevel();
    this.surfaces = level.surfaces ?? [];

    this.buildVenueScenery(level);
    if (this.surfaces.length > 0) {
      this.buildSurfaces(this.surfaces);
    }

    // 1. Target Parking Bay (supports elevation y!)
    const bay = level.targetBay;
    const bayY = bay.y ?? 0;
    const bayGroup = new THREE.Group();
    bayGroup.position.set(bay.x, bayY + 0.04, bay.z);
    bayGroup.rotation.y = bay.yaw;

    const fill = new THREE.Mesh(new THREE.PlaneGeometry(bay.width, bay.length), this.bayFillMat);
    fill.rotation.x = -Math.PI / 2;
    bayGroup.add(fill);

    const bw = bay.width;
    const bl = bay.length;
    const t = 0.28;
    for (const [ex, ez, w, l] of [
      [0, bl / 2, bw + t, t],
      [0, -bl / 2, bw + t, t],
      [-bw / 2, 0, t, bl],
      [bw / 2, 0, t, bl]
    ] as Array<[number, number, number, number]>) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), this.bayOutlineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(ex, 0.02, ez);
      bayGroup.add(m);
    }

    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 1.5);
    arrowShape.lineTo(-0.95, 0.2);
    arrowShape.lineTo(-0.38, 0.2);
    arrowShape.lineTo(-0.38, -1.2);
    arrowShape.lineTo(0.38, -1.2);
    arrowShape.lineTo(0.38, 0.2);
    arrowShape.lineTo(0.95, 0.2);
    arrowShape.closePath();
    const arrowMesh = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), this.bayOutlineMat);
    arrowMesh.rotation.x = -Math.PI / 2;
    arrowMesh.position.y = 0.03;
    bayGroup.add(arrowMesh);

    const wheelStop = new THREE.Mesh(
      new THREE.BoxGeometry(bay.width - 0.6, 0.26, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.65 })
    );
    wheelStop.position.set(0, 0.13, bay.requireReverse ? -bl * 0.45 : bl * 0.45);
    bayGroup.add(wheelStop);

    // Knockable Physical Bay Dock Signal Post! (Topples realistically if clipped while parking!)
    const postLocalX = bw * 0.5 + 0.65;
    const postLocalZ = bay.requireReverse ? -bl * 0.45 : bl * 0.45;
    const cosB = Math.cos(bay.yaw);
    const sinB = Math.sin(bay.yaw);
    const postWorldX = bay.x + postLocalX * cosB + postLocalZ * sinB;
    const postWorldZ = bay.z - postLocalX * sinB + postLocalZ * cosB;

    const sigPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.6 })
    );
    sigPost.position.y = 1.6;
    const sigBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 0.35), new THREE.MeshStandardMaterial({ color: 0x161b24 }));
    sigBox.position.y = 3.1;
    this.baySignalLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const sigBulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), this.baySignalLightMat);
    sigBulb.position.set(0, 3.1, bay.requireReverse ? 0.2 : -0.2);
    const kp = this.addKnockablePole(postWorldX, postWorldZ, bayY, 'signal_post', [sigPost, sigBox, sigBulb], 0.32);
    kp.pivot.rotation.y = bay.yaw;

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 1.4),
      new THREE.MeshBasicMaterial({ map: createBaySignTexture(bay.label), side: THREE.DoubleSide })
    );
    sign.position.set(0, 5.2, 0);
    bayGroup.add(sign);
    this.bayBeacon = sign;
    this.levelGroup.add(bayGroup);

    // 2. Ordered Multi-Stage Checkpoints (Weighbridge, Fuel, Truck Wash, Waypoints)
    for (const cp of level.checkpoints ?? []) {
      const cy = cp.y ?? 0;
      const ringGeo = new THREE.RingGeometry(cp.radius - 0.55, cp.radius, 36);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: cp.kind === 'wash' ? 0x22c8ff : cp.kind === 'weighbridge' ? 0xffd12e : 0x38e8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(cp.x, cy + 0.08, cp.z);
      this.levelGroup.add(ring);

      const cpSign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.2, 1.35),
        new THREE.MeshBasicMaterial({
          map: createBaySignTexture(cp.label, '#38e8ff'),
          side: THREE.DoubleSide
        })
      );
      cpSign.position.set(cp.x, cy + 4.9, cp.z);
      this.levelGroup.add(cpSign);

      this.checkpoints.push({
        def: cp,
        ring,
        sign: cpSign,
        completed: false,
        holdProgress: 0
      });
    }

    // 3. Automated Security Boom Gate (JOB-03)
    if (level.boomGate) {
      const bg = level.boomGate;
      const gateGroup = new THREE.Group();
      gateGroup.position.set(bg.x, 0, bg.z);
      gateGroup.rotation.y = bg.yaw ?? 0;

      const pedestal = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 1.45, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xf2b729, roughness: 0.4 })
      );
      pedestal.position.set(-bg.w * 0.5, 0.72, 0);
      pedestal.castShadow = true;

      const lightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), lightMat);
      beacon.position.set(-bg.w * 0.5, 1.62, 0);

      const armPivot = new THREE.Group();
      armPivot.position.set(-bg.w * 0.5, 1.15, 0);
      const redMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.4 });
      const segs = 8;
      const segLen = bg.w / segs;
      for (let i = 0; i < segs; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.22, 0.16), i % 2 === 0 ? redMat : whiteMat);
        seg.position.set(segLen * (i + 0.5), 0, 0);
        armPivot.add(seg);
      }

      gateGroup.add(pedestal, beacon, armPivot);
      this.levelGroup.add(gateGroup);
      this.boomGate = {
        def: bg,
        armPivot,
        lightMat,
        openAmount: 0,
        isOpen: false
      };
    }

    // 4. Hitchable Articulated 40ft Cargo Trailer (JOB-12 BOSS!)
    if (level.hitchTrailer) {
      const ht = level.hitchTrailer;
      const tg = new THREE.Group();

      const bodyMat = new THREE.MeshStandardMaterial({
        map: createCorrugatedTexture(ht.color),
        roughness: 0.48,
        metalness: 0.28
      });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b212b, roughness: 0.7 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(ht.width, 2.7, ht.length), bodyMat);
      box.position.set(0, 2.25, 0);
      box.castShadow = true;
      box.receiveShadow = true;

      // Front drawbar tongue + kingpin extending along local +Z!
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 1.8), darkMat);
      tongue.position.set(0, 0.92, ht.length * 0.5 + 0.8);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.5, 10), new THREE.MeshBasicMaterial({ color: 0x38e8ff }));
      pin.position.set(0, 0.95, ht.length * 0.5 + 1.55);

      // Glowing Coupler Ring on asphalt under front hitch pin
      const cGeo = new THREE.RingGeometry(1.5, 2.0, 28);
      cGeo.rotateX(-Math.PI / 2);
      const couplerRing = new THREE.Mesh(
        cGeo,
        new THREE.MeshBasicMaterial({ color: 0x38e8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
      );
      couplerRing.position.set(0, 0.08, ht.length * 0.5 + 1.55);

      const wGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 14);
      wGeo.rotateZ(Math.PI / 2);
      for (const wz of [-ht.length * 0.36, -ht.length * 0.2, ht.length * 0.3]) {
        for (const wx of [-ht.width * 0.46, ht.width * 0.46]) {
          const w = new THREE.Mesh(wGeo, darkMat);
          w.position.set(wx, 0.52, wz);
          tg.add(w);
        }
      }

      tg.add(box, tongue, pin, couplerRing);
      tg.position.set(ht.x, 0, ht.z);
      tg.rotation.y = ht.yaw;
      this.levelGroup.add(tg);

      this.hitchTrailer = {
        def: ht,
        group: tg,
        couplerRing,
        x: ht.x,
        z: ht.z,
        yaw: ht.yaw,
        coupled: false
      };
    }

    // 5. Live Moving AI Traffic Vehicles!
    for (const mt of level.movingTraffic ?? []) {
      const built = this.buildTrafficMesh(mt);
      this.levelGroup.add(built.mesh);
      this.movingTraffic.push({
        def: mt,
        mesh: built.mesh,
        x: mt.x1 ?? mt.cx ?? 0,
        y: mt.y ?? 0,
        z: mt.z1 ?? mt.cz ?? 0,
        yaw: 0,
        w: built.w,
        l: built.l,
        progress: mt.phase ?? 0,
        dir: 1,
        yieldTimer: 0
      });
    }

    // 6. Toppling Traffic Cones (supports elevation y!)
    const coneBaseGeo = new THREE.BoxGeometry(0.56, 0.08, 0.56);
    const coneBodyGeo = new THREE.ConeGeometry(0.22, 0.82, 10);
    const stripeGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.18, 10);
    for (const c of level.cones) {
      const cy = c.y ?? 0;
      const cg = new THREE.Group();
      const base = new THREE.Mesh(coneBaseGeo, this.concreteMat);
      base.position.y = 0.04;
      const cone = new THREE.Mesh(coneBodyGeo, this.coneMat);
      cone.position.y = 0.45;
      cone.castShadow = true;
      const stripe = new THREE.Mesh(stripeGeo, this.coneStripeMat);
      stripe.position.y = 0.54;
      cg.add(base, cone, stripe);
      cg.position.set(c.x, cy, c.z);
      this.levelGroup.add(cg);

      this.cones.push({
        group: cg,
        pos: new THREE.Vector3(c.x, cy, c.z),
        baseY: cy,
        hit: false,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3()
      });
    }

    // 7. Solid Obstacles
    for (const ob of level.obstacles) {
      const og = this.buildObstacleMesh(ob);
      this.levelGroup.add(og);
      this.obstacles.push({ box: ob, mesh: og });
    }
  }

  public yieldNearbyTraffic(truckPos: THREE.Vector3): void {
    for (const tr of this.movingTraffic) {
      if (Math.hypot(tr.x - truckPos.x, tr.z - truckPos.z) < 22) {
        tr.yieldTimer = 2.6;
      }
    }
  }

  public updateRouteArrow(
    truckPos: THREE.Vector3,
    goalX: number,
    goalZ: number,
    aligned: boolean,
    time: number
  ): void {
    const dx = goalX - truckPos.x;
    const dz = goalZ - truckPos.z;
    const dist = Math.hypot(dx, dz);
    this.routeArrow.visible = dist > 2.2;
    if (!this.routeArrow.visible) return;
    this.routeArrow.position.set(truckPos.x, truckPos.y + 4.35 + Math.sin(time * 4.5) * 0.16, truckPos.z);
    this.routeArrow.rotation.y = Math.atan2(dx, dz);
    this.routeArrowMat.color.setHex(aligned ? 0x22e58b : 0x38e8ff);
  }

  public setBayAlignedVisual(aligned: boolean): void {
    const col = aligned ? 0x22e58b : 0xffb830;
    this.bayOutlineMat.color.setHex(col);
    this.bayFillMat.color.setHex(col);
    this.bayFillMat.opacity = aligned ? 0.34 : 0.18;
    if (this.baySignalLightMat) {
      this.baySignalLightMat.color.setHex(aligned ? 0x22e58b : 0xff3b30);
    }
  }

  public updateReverseGuidanceArcs(
    truckPos: THREE.Vector3,
    truckYaw: number,
    steerAngle: number,
    visible: boolean
  ): void {
    this.guideGroup.visible = visible;
    if (!visible) return;

    const leftAttr = this.guideLeftLine.geometry.attributes.position as THREE.BufferAttribute;
    const rightAttr = this.guideRightLine.geometry.attributes.position as THREE.BufferAttribute;

    let simX = truckPos.x;
    let simZ = truckPos.z;
    let simYaw = truckYaw;

    for (let i = 0; i < 16; i++) {
      const rightX = Math.cos(simYaw);
      const rightZ = -Math.sin(simYaw);
      const fwdX = Math.sin(simYaw);
      const fwdZ = Math.cos(simYaw);

      const baseRearX = simX - fwdX * 3.2;
      const baseRearZ = simZ - fwdZ * 3.2;

      leftAttr.setXYZ(i, baseRearX - rightX * 1.35, truckPos.y + 0.1, baseRearZ - rightZ * 1.35);
      rightAttr.setXYZ(i, baseRearX + rightX * 1.35, truckPos.y + 0.1, baseRearZ + rightZ * 1.35);

      const stepDist = 0.72;
      simX -= fwdX * stepDist;
      simZ -= fwdZ * stepDist;
      simYaw -= steerAngle * 0.19;
    }

    leftAttr.needsUpdate = true;
    rightAttr.needsUpdate = true;
  }

  public updateAnimations(dt: number, time: number, truckPos: THREE.Vector3, camPos?: THREE.Vector3): void {
    this.oceanTimeUniform.value = time;

    // 1. Working Traffic Light Cycle (JOB-06: 6s cross-traffic flowing, 5s cross-traffic stopped so player crosses safely!)
    if (this.trafficRedMat && this.trafficGreenMat) {
      const cycle = time % 11;
      this.trafficCrossGreen = cycle < 6.0;
      // Show GREEN to the player when cross-traffic is STOPPED!
      this.trafficGreenMat.color.setHex(!this.trafficCrossGreen ? 0x22e58b : 0x103824);
      this.trafficRedMat.color.setHex(this.trafficCrossGreen ? 0xff3b30 : 0x3b1210);
    }

    // 2. Live Moving AI Traffic (Circle Roundabout & Line Crossings)
    for (const tr of this.movingTraffic) {
      if (tr.yieldTimer > 0) tr.yieldTimer -= dt;
      const distToTruck = Math.hypot(tr.x - truckPos.x, tr.z - truckPos.z);
      const blockedByTruck = distToTruck < 9.5;
      const stoppedAtRed = Boolean(tr.def.yieldToTrafficLight && !this.trafficCrossGreen && Math.abs(tr.x) > 12);

      const speedMult = tr.yieldTimer > 0 || blockedByTruck || stoppedAtRed ? 0 : 1;

      if (tr.def.mode === 'circle') {
        const cx = tr.def.cx ?? 0;
        const cz = tr.def.cz ?? 0;
        const rad = tr.def.radius ?? 15;
        const angSpd = tr.def.angularSpeed ?? 0.35;
        tr.progress += angSpd * dt * speedMult;
        tr.x = cx + Math.cos(tr.progress) * rad;
        tr.z = cz + Math.sin(tr.progress) * rad;
        // Tangent heading along circle
        const vx = -Math.sin(tr.progress) * Math.sign(angSpd);
        const vz = Math.cos(tr.progress) * Math.sign(angSpd);
        tr.yaw = Math.atan2(vx, vz);
      } else {
        const x1 = tr.def.x1 ?? -30;
        const z1 = tr.def.z1 ?? 0;
        const x2 = tr.def.x2 ?? 30;
        const z2 = tr.def.z2 ?? 0;
        const totalDist = Math.max(1, Math.hypot(x2 - x1, z2 - z1));
        const spd = tr.def.speed ?? 6;
        tr.progress += (spd / totalDist) * dt * tr.dir * speedMult;

        if (tr.def.kind === 'forklift') {
          if (tr.progress >= 1) { tr.progress = 1; tr.dir = -1; }
          if (tr.progress <= 0) { tr.progress = 0; tr.dir = 1; }
        } else {
          if (tr.progress > 1) tr.progress -= 1;
          if (tr.progress < 0) tr.progress += 1;
        }
        tr.x = THREE.MathUtils.lerp(x1, x2, tr.progress);
        tr.z = THREE.MathUtils.lerp(z1, z2, tr.progress);
        tr.yaw = Math.atan2((x2 - x1) * tr.dir, (z2 - z1) * tr.dir);
      }

      tr.mesh.position.set(tr.x, tr.y, tr.z);
      tr.mesh.rotation.y = tr.yaw;
    }

    // 3. Animated Security Boom Gate raising smoothly!
    if (this.boomGate) {
      const target = this.boomGate.isOpen ? 1 : 0;
      this.boomGate.openAmount = THREE.MathUtils.lerp(this.boomGate.openAmount, target, Math.min(1, dt * 3.8));
      this.boomGate.armPivot.rotation.z = this.boomGate.openAmount * 1.38;
      this.boomGate.lightMat.color.setHex(this.boomGate.isOpen ? 0x22e58b : 0xff3b30);
    }

    // 4. Spinning Automated Truck Wash Brushes & Falling Water Spray (JOB-07)
    for (let i = 0; i < this.washBrushes.length; i++) {
      if (i < 2) {
        this.washBrushes[i].rotation.y += dt * (i === 0 ? 7.5 : -7.5);
      } else {
        this.washBrushes[i].rotation.x += dt * 7.0;
      }
    }
    if (this.washMistGroup) {
      for (const child of this.washMistGroup.children) {
        child.position.y -= dt * 3.4;
        if (child.position.y < 0.3) child.position.y = 4.2;
      }
    }

    // 5. Checkpoints pulse & completion glow
    const activeCp = this.getActiveCheckpoint();
    for (const cp of this.checkpoints) {
      const isCurrent = cp === activeCp;
      const mat = cp.ring.material as THREE.MeshBasicMaterial;
      if (cp.completed) {
        mat.color.setHex(0x22e58b);
        mat.opacity = 0.25;
        cp.sign.visible = false;
      } else if (isCurrent) {
        const s = 1 + Math.sin(time * 4.2) * 0.06;
        cp.ring.scale.set(s, 1, s);
        mat.opacity = 0.92;
        cp.sign.visible = true;
        cp.sign.position.y = (cp.def.y ?? 0) + 4.9 + Math.sin(time * 2.5) * 0.22;
        if (camPos) {
          cp.sign.lookAt(camPos.x, cp.sign.position.y, camPos.z);
        }
      } else {
        mat.opacity = 0.32;
        cp.sign.visible = false;
      }
    }

    // 6. Floating Bay Beacon (always faces camera so text is never mirrored!)
    if (this.bayBeacon) {
      this.bayBeacon.position.y = 5.2 + Math.sin(time * 2.8) * 0.24;
      if (camPos) {
        this.bayBeacon.lookAt(camPos.x, this.bayBeacon.getWorldPosition(new THREE.Vector3()).y, camPos.z);
      }
    }

    // 7. Coupler Ring Pulse on Hitchable Trailer (JOB-12)
    if (this.hitchTrailer) {
      this.hitchTrailer.couplerRing.visible = !this.hitchTrailer.coupled;
      if (!this.hitchTrailer.coupled) {
        const s = 1 + Math.sin(time * 5) * 0.1;
        this.hitchTrailer.couplerRing.scale.set(s, 1, s);
      }
    }

    // 8. Toppled Traffic Cones physics
    for (const c of this.cones) {
      if (!c.hit) continue;
      if (c.pos.y > c.baseY + 0.25 || c.vel.lengthSq() > 0.05) {
        c.vel.y -= 18 * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (c.pos.y < c.baseY + 0.22) {
          c.pos.y = c.baseY + 0.22;
          c.vel.y *= -0.35;
          c.vel.x *= 0.86;
          c.vel.z *= 0.86;
        }
        c.group.position.copy(c.pos);
        c.group.rotation.x += c.rotVel.x * dt;
        c.group.rotation.z += c.rotVel.z * dt;
        c.rotVel.multiplyScalar(0.95);
      }
    }

    // 9. Realistic Knocked Poles Toppling with Gravity & Ground Bounce!
    for (const kp of this.knockables) {
      if (!kp.knocked) continue;
      if (kp.fallAngle < 1.5 || Math.abs(kp.fallVel) > 0.08) {
        kp.fallVel += 12.5 * dt;
        kp.fallAngle += kp.fallVel * dt;
        if (kp.fallAngle >= 1.52) {
          kp.fallAngle = 1.52;
          if (!kp.bounced) {
            kp.bounced = true;
            kp.fallVel = -kp.fallVel * 0.28;
          } else {
            kp.fallVel = 0;
          }
        }
        kp.pivot.rotation.y = kp.fallYaw;
        kp.tiltGroup.rotation.x = kp.fallAngle;
      }
    }
  }
}
