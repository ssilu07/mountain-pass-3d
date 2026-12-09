import * as THREE from 'three';
import { getTerrainHeight, getTrailCenterX } from './terrain';

export class WinchSystem {
  public readonly group = new THREE.Group();
  public activeAnchor: THREE.Vector3 | null = null;
  public lockedAnchor: THREE.Vector3 | null = null;

  private cableMesh: THREE.Mesh;
  private lockRingMesh: THREE.Mesh;
  private cableMat: THREE.MeshStandardMaterial;

  constructor() {
    // Glowing tensioned steel/cyan winch cable
    const cylGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 8);
    cylGeo.translate(0, 0.5, 0);
    cylGeo.rotateX(Math.PI / 2);
    this.cableMat = new THREE.MeshStandardMaterial({
      color: 0x56f0ff,
      emissive: 0x10d4ff,
      emissiveIntensity: 2.6,
      roughness: 0.2
    });
    this.cableMesh = new THREE.Mesh(cylGeo, this.cableMat);
    this.cableMesh.visible = false;
    this.group.add(this.cableMesh);

    // Pulsing target lock indicator ring on nearest forward anchor pole
    const ringGeo = new THREE.TorusGeometry(0.62, 0.08, 10, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.85
    });
    this.lockRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.lockRingMesh.visible = false;
    this.group.add(this.lockRingMesh);
  }

  public findBestAnchor(
    truckPos: THREE.Vector3,
    truckYaw: number,
    anchors: THREE.Vector3[]
  ): THREE.Vector3 | null {
    const fwdX = Math.sin(truckYaw);
    const fwdZ = Math.cos(truckYaw);
    let best: THREE.Vector3 | null = null;
    let bestScore = Infinity;

    for (const a of anchors) {
      const dx = a.x - truckPos.x;
      const dz = a.z - truckPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 6 || dist > 48) continue;

      const dot = (dx * fwdX + dz * fwdZ) / dist;
      if (dot < 0.35) continue; // must be roughly ahead of truck

      const score = dist * (1.4 - dot * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }

  public update(
    truckOrigin: THREE.Vector3,
    truckPos: THREE.Vector3,
    truckYaw: number,
    anchors: THREE.Vector3[],
    wantPull: boolean,
    time: number,
    visible: boolean
  ): { pulling: boolean; anchor: THREE.Vector3 | null; ready: boolean } {
    this.group.visible = visible;
    if (!visible) {
      this.activeAnchor = null;
      this.lockedAnchor = null;
      return { pulling: false, anchor: null, ready: false };
    }

    // Keep current locked anchor while holding E, unless we passed it or got too far
    if (wantPull && this.lockedAnchor) {
      const d = this.lockedAnchor.distanceTo(truckPos);
      if (d < 4.5 || d > 54) {
        this.lockedAnchor = null;
      }
    }

    const candidate = this.findBestAnchor(truckPos, truckYaw, anchors);
    if (wantPull) {
      if (!this.lockedAnchor && candidate) {
        this.lockedAnchor = candidate;
      }
    } else {
      this.lockedAnchor = null;
    }

    this.activeAnchor = this.lockedAnchor;
    const highlightTarget = this.lockedAnchor || candidate;

    if (highlightTarget) {
      this.lockRingMesh.visible = true;
      this.lockRingMesh.position.copy(highlightTarget);
      this.lockRingMesh.rotation.y = time * 3.2;
      const pulse = 1 + Math.sin(time * 8) * 0.14;
      this.lockRingMesh.scale.setScalar(pulse);
      (this.lockRingMesh.material as THREE.MeshBasicMaterial).color.setHex(
        this.lockedAnchor ? 0xff6b2b : 0x38e8ff
      );
    } else {
      this.lockRingMesh.visible = false;
    }

    if (this.lockedAnchor) {
      this.cableMesh.visible = true;
      this.cableMesh.position.copy(truckOrigin);
      this.cableMesh.lookAt(this.lockedAnchor);
      const len = truckOrigin.distanceTo(this.lockedAnchor);
      this.cableMesh.scale.set(1, 1, len);
      this.cableMat.emissiveIntensity = 2.4 + Math.sin(time * 24) * 0.6;
      return { pulling: true, anchor: this.lockedAnchor, ready: true };
    } else {
      this.cableMesh.visible = false;
      return { pulling: false, anchor: null, ready: Boolean(candidate) };
    }
  }
}

export class AvalancheStorm {
  public readonly group = new THREE.Group();
  public enabled = false;
  public wallZ = -55;

  private boulders: Array<{ mesh: THREE.Mesh; offsetX: number; phase: number; speed: number }> = [];
  private wallClouds: THREE.Mesh[] = [];

  constructor() {
    // Towering rolling blizzard curtain wall
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2ff,
      emissive: 0x3a648c,
      emissiveIntensity: 0.35,
      roughness: 0.92,
      transparent: true,
      opacity: 0.88
    });

    for (let i = 0; i < 16; i++) {
      const r = 7 + (i % 4) * 2.5;
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat);
      puff.position.set((i - 7.5) * 6.2, r * 0.75 + (i % 3) * 3.5, (i % 2) * 3.5);
      this.group.add(puff);
      this.wallClouds.push(puff);
    }

    // Tumbling 3D snow/ice boulders rolling at the leading edge
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0xd5e4f5,
      roughness: 0.8,
      flatShading: true
    });
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.65, 0), boulderMat);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.boulders.push({
        mesh,
        offsetX: (i - 6.5) * 5.8,
        phase: i * 1.1,
        speed: 3.5 + (i % 4) * 0.9
      });
    }

    this.group.visible = false;
  }

  public reset(truckZ = 0): void {
    this.wallZ = truckZ - 58;
  }

  public update(
    dt: number,
    time: number,
    truckPos: THREE.Vector3,
    isDriveMode: boolean
  ): { distanceBehind: number; caught: boolean } {
    this.group.visible = this.enabled && isDriveMode;
    if (!this.enabled || !isDriveMode) {
      return { distanceBehind: 999, caught: false };
    }

    // Rubber-band slightly if super far behind so the chase stays thrilling, but fair!
    const dist = truckPos.z - this.wallZ;
    const baseSpeed = 12.2 + Math.min(5.5, truckPos.z * 0.005);
    const catchup = dist > 75 ? (dist - 75) * 0.35 : 0;
    this.wallZ += (baseSpeed + catchup) * dt;

    const cx = getTrailCenterX(this.wallZ);
    const cy = getTerrainHeight(cx, this.wallZ);
    this.group.position.set(cx, cy - 1.0, this.wallZ);

    // Churn the snow wall clouds
    for (let i = 0; i < this.wallClouds.length; i++) {
      const c = this.wallClouds[i];
      c.rotation.x += dt * 1.4;
      c.rotation.z += dt * (i % 2 === 0 ? 0.6 : -0.6);
      c.position.y = 6.5 + (i % 3) * 3.2 + Math.sin(time * 2.5 + i) * 1.2;
    }

    // Tumble snow boulders at the front edge
    for (const b of this.boulders) {
      const bx = b.offsetX;
      const bz = 5.5 + Math.sin(time * 2 + b.phase) * 2.4;
      const worldY = getTerrainHeight(cx + bx, this.wallZ + bz) - cy;
      b.mesh.position.set(bx, worldY + 1.4 + Math.abs(Math.sin(time * b.speed + b.phase)) * 2.2, bz);
      b.mesh.rotation.x += dt * b.speed * 1.6;
      b.mesh.rotation.z += dt * 1.2;
    }

    const distanceBehind = truckPos.z - this.wallZ;
    return {
      distanceBehind,
      caught: distanceBehind < 4.5
    };
  }
}
