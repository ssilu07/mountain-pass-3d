import * as THREE from 'three';

interface PuffParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startSize: number;
  endSize: number;
  gravity: number;
  drag: number;
  color: THREE.Color;
}

function createSoftPuffTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(242, 249, 255, 0.65)');
  grad.addColorStop(0.7, 'rgba(225, 240, 255, 0.2)');
  grad.addColorStop(1.0, 'rgba(225, 240, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class ArcticParticles {
  public readonly group = new THREE.Group();

  // Falling atmospheric snow / ash
  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;
  private snowMat: THREE.PointsMaterial;
  private readonly snowCount = 900;

  // Volumetric Tire Snow/Dust Plumes + Exhaust Vapor (Custom Shader Points with per-particle size & alpha!)
  private puffPoints: THREE.Points;
  private puffPositions: Float32Array;
  private puffColors: Float32Array;
  private puffSizes: Float32Array;
  private puffAlphas: Float32Array;
  private puffPool: PuffParticle[] = [];
  private readonly maxPuffs = 480;
  private puffCursor = 0;

  // Crisp 3D Flying Snow Clumps / Ice Shards / Sparks (InstancedMesh!)
  private clumpMesh: THREE.InstancedMesh;
  private clumpPool: Array<{ pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; life: number; maxLife: number; scale: number }> = [];
  private readonly maxClumps = 120;
  private clumpCursor = 0;
  private dummy = new THREE.Object3D();

  constructor() {
    const puffTex = createSoftPuffTexture();

    // 1. Atmospheric Snowfall
    this.snowPositions = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 80;
      this.snowPositions[i * 3 + 1] = Math.random() * 34;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      map: puffTex,
      color: 0xffffff,
      size: 0.42,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.group.add(this.snowPoints);

    // 2. Soft Expanding Volumetric Snow / Dust / Exhaust Plumes
    this.puffPositions = new Float32Array(this.maxPuffs * 3);
    this.puffColors = new Float32Array(this.maxPuffs * 3);
    this.puffSizes = new Float32Array(this.maxPuffs);
    this.puffAlphas = new Float32Array(this.maxPuffs);

    for (let i = 0; i < this.maxPuffs; i++) {
      this.puffPool.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        startSize: 0.8,
        endSize: 2.2,
        gravity: 3.5,
        drag: 2.0,
        color: new THREE.Color(0xffffff)
      });
      this.puffPositions[i * 3 + 1] = -999;
      this.puffAlphas[i] = 0;
    }

    const puffGeo = new THREE.BufferGeometry();
    puffGeo.setAttribute('position', new THREE.BufferAttribute(this.puffPositions, 3));
    puffGeo.setAttribute('aColor', new THREE.BufferAttribute(this.puffColors, 3));
    puffGeo.setAttribute('aSize', new THREE.BufferAttribute(this.puffSizes, 1));
    puffGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.puffAlphas, 1));

    const puffMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: puffTex }
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (280.0 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a * vAlpha < 0.01) discard;
          gl_FragColor = vec4(vColor, tex.a * vAlpha);
        }
      `
    });
    this.puffPoints = new THREE.Points(puffGeo, puffMat);
    this.puffPoints.frustumCulled = false;
    this.group.add(this.puffPoints);

    // 3. Flying 3D Snow Clumps & Ice Shards kicked up from tires
    const clumpGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const clumpMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      roughness: 0.78,
      flatShading: true
    });
    this.clumpMesh = new THREE.InstancedMesh(clumpGeo, clumpMat, this.maxClumps);
    this.clumpMesh.frustumCulled = false;
    for (let i = 0; i < this.maxClumps; i++) {
      this.clumpPool.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        life: 0,
        maxLife: 0.6,
        scale: 1
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.clumpMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.clumpMesh);
  }

  public setBiomeTheme(biomeId: string): void {
    const clumpMat = this.clumpMesh.material as THREE.MeshStandardMaterial;
    if (biomeId === 'volcanic') {
      this.snowMat.color.setHex(0xb8a89e); // falling ash
      clumpMat.color.setHex(0x4a4542);
    } else if (biomeId === 'canyon') {
      this.snowMat.color.setHex(0xf2cfb0); // desert dust motes
      clumpMat.color.setHex(0xc97b4b);
    } else {
      this.snowMat.color.setHex(0xffffff); // crisp snow
      clumpMat.color.setHex(0xeef6ff);
    }
  }

  public emitPuff(
    worldPos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex = 0xf2f8ff,
    maxLife = 0.75,
    startSize = 0.9,
    endSize = 2.6,
    gravity = 2.4,
    drag = 2.2
  ): void {
    const p = this.puffPool[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % this.maxPuffs;
    p.pos.copy(worldPos);
    p.vel.copy(vel);
    p.life = maxLife;
    p.maxLife = maxLife;
    p.startSize = startSize;
    p.endSize = endSize;
    p.gravity = gravity;
    p.drag = drag;
    p.color.setHex(colorHex);
  }

  public emitClump(worldPos: THREE.Vector3, vel: THREE.Vector3, scale = 1.0): void {
    const c = this.clumpPool[this.clumpCursor];
    this.clumpCursor = (this.clumpCursor + 1) % this.maxClumps;
    c.pos.copy(worldPos);
    c.vel.copy(vel);
    c.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    c.life = 0.55 + Math.random() * 0.35;
    c.maxLife = c.life;
    c.scale = scale;
  }

  // Backward-compatible spray helper for sparks & impacts
  public emitSpray(worldPos: THREE.Vector3, vel: THREE.Vector3, colorHex = 0xe8f3ff, maxLife = 0.65): void {
    this.emitPuff(worldPos, vel, colorHex, maxLife, 0.75, 2.0, 4.5, 1.8);
  }

  public emitLandingShockwave(center: THREE.Vector3, colorHex = 0xf0f8ff): void {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const spd = 3.5 + Math.random() * 3.8;
      this.emitPuff(
        center.clone().add(new THREE.Vector3(Math.cos(a) * 1.4, 0.25, Math.sin(a) * 2.2)),
        new THREE.Vector3(Math.cos(a) * spd, 1.1 + Math.random() * 1.4, Math.sin(a) * spd),
        colorHex,
        0.85,
        1.1,
        3.2,
        1.2,
        2.8
      );
    }
  }

  public setSnowVisible(visible: boolean): void {
    this.snowPoints.visible = visible;
  }

  public emitCelebrationBurst(center: THREE.Vector3): void {
    const palette = [0x38e8ff, 0xff6b2b, 0x22e58b, 0xffffff, 0xffd12e];
    for (let i = 0; i < 48; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 10;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        6 + Math.random() * 9,
        Math.sin(angle) * speed
      );
      const col = palette[i % palette.length];
      this.emitPuff(center.clone().add(new THREE.Vector3(0, 1.5, 0)), vel, col, 1.25, 0.9, 1.8, 9.5, 0.8);
    }
  }

  public update(dt: number, centerPos: THREE.Vector3, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) return;

    // 1. Update falling snow / ash around truck (only when snow is actually visible!)
    if (this.snowPoints.visible) {
      for (let i = 0; i < this.snowCount; i++) {
        let x = this.snowPositions[i * 3];
        let y = this.snowPositions[i * 3 + 1];
        let z = this.snowPositions[i * 3 + 2];

        x += dt * 1.8;
        y -= dt * 3.6;
        z -= dt * 1.2;

        if (y < centerPos.y - 4) y = centerPos.y + 28;
        if (x - centerPos.x > 40) x -= 80;
        if (x - centerPos.x < -40) x += 80;
        if (z - centerPos.z > 40) z -= 80;
        if (z - centerPos.z < -40) z += 80;

        this.snowPositions[i * 3] = x;
        this.snowPositions[i * 3 + 1] = y;
        this.snowPositions[i * 3 + 2] = z;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 2. Update Soft Volumetric Puffs (expanding size + smooth fade out!)
    for (let i = 0; i < this.maxPuffs; i++) {
      const p = this.puffPool[i];
      if (p.life > 0) {
        p.life -= dt;
        const t = 1 - Math.max(0, p.life / p.maxLife);
        p.vel.y -= p.gravity * dt;
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vel.x *= damp;
        p.vel.z *= damp;
        p.pos.addScaledVector(p.vel, dt);

        this.puffPositions[i * 3] = p.pos.x;
        this.puffPositions[i * 3 + 1] = p.pos.y;
        this.puffPositions[i * 3 + 2] = p.pos.z;

        this.puffColors[i * 3] = p.color.r;
        this.puffColors[i * 3 + 1] = p.color.g;
        this.puffColors[i * 3 + 2] = p.color.b;

        this.puffSizes[i] = THREE.MathUtils.lerp(p.startSize, p.endSize, t);
        // Smooth fade in then fade out
        const fadeIn = Math.min(1, t * 6);
        const fadeOut = 1 - t * t;
        this.puffAlphas[i] = fadeIn * fadeOut * 0.68;
      } else {
        this.puffPositions[i * 3 + 1] = -999;
        this.puffAlphas[i] = 0;
      }
    }
    this.puffPoints.geometry.attributes.position.needsUpdate = true;
    this.puffPoints.geometry.attributes.aColor.needsUpdate = true;
    this.puffPoints.geometry.attributes.aSize.needsUpdate = true;
    this.puffPoints.geometry.attributes.aAlpha.needsUpdate = true;

    // 3. Update Flying 3D Snow Clumps / Ice Shards
    for (let i = 0; i < this.maxClumps; i++) {
      const c = this.clumpPool[i];
      if (c.life > 0) {
        c.life -= dt;
        c.vel.y -= 16.5 * dt;
        c.pos.addScaledVector(c.vel, dt);
        c.rot.x += dt * 8;
        c.rot.y += dt * 6;
        const s = c.scale * Math.max(0.01, c.life / c.maxLife);
        this.dummy.position.copy(c.pos);
        this.dummy.rotation.copy(c.rot);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        this.clumpMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.clumpMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.clumpMesh.instanceMatrix.needsUpdate = true;
  }
}
