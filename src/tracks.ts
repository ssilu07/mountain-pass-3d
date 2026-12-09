import * as THREE from 'three';
import { getTerrainNormal } from './terrain';

function createTreadMarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 128);

  // Soft recessed rut base
  ctx.fillStyle = 'rgba(72, 95, 122, 0.34)';
  ctx.fillRect(6, 0, 52, 128);

  // Knobby off-road chevron lugs
  ctx.fillStyle = 'rgba(42, 62, 86, 0.52)';
  for (let y = 8; y < 124; y += 22) {
    ctx.fillRect(8, y, 20, 10);
    ctx.fillRect(36, y + 6, 20, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class SnowTireTracks {
  public readonly mesh: THREE.InstancedMesh;
  private readonly maxMarks = 420;
  private cursor = 0;
  private dummy = new THREE.Object3D();
  private upVec = new THREE.Vector3(0, 1, 0);
  private normalVec = new THREE.Vector3();
  private alignQuat = new THREE.Quaternion();
  private yawQuat = new THREE.Quaternion();
  private lastEmitPos = new THREE.Vector3(9999, 0, 9999);

  constructor() {
    const geo = new THREE.PlaneGeometry(0.68, 1.05);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      map: createTreadMarkTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxMarks);
    this.mesh.frustumCulled = false;
    this.clear();
  }

  public clear(): void {
    this.dummy.position.set(0, -9999, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.maxMarks; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cursor = 0;
    this.lastEmitPos.set(9999, 0, 9999);
  }

  public stampIfMoved(
    truckPos: THREE.Vector3,
    truckYaw: number,
    grounded: boolean,
    getGroundY: (x: number, z: number) => number
  ): void {
    if (!grounded) return;
    if (truckPos.distanceTo(this.lastEmitPos) < 0.85) return;
    this.lastEmitPos.copy(truckPos);

    const rightX = Math.cos(truckYaw);
    const rightZ = -Math.sin(truckYaw);
    const fwdX = Math.sin(truckYaw);
    const fwdZ = Math.cos(truckYaw);

    // Stamp left & right rear-mid tire tracks
    for (const sideX of [-1.32, 1.32]) {
      const wx = truckPos.x + rightX * sideX - fwdX * 1.4;
      const wz = truckPos.z + rightZ * sideX - fwdZ * 1.4;
      const wy = getGroundY(wx, wz) + 0.055;

      getTerrainNormal(wx, wz, this.normalVec);
      this.alignQuat.setFromUnitVectors(this.upVec, this.normalVec);
      this.yawQuat.setFromAxisAngle(this.upVec, truckYaw);

      this.dummy.position.set(wx, wy, wz);
      this.dummy.quaternion.copy(this.alignQuat).multiply(this.yawQuat);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();

      this.mesh.setMatrixAt(this.cursor, this.dummy.matrix);
      this.cursor = (this.cursor + 1) % this.maxMarks;
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
