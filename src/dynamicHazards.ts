import * as THREE from 'three';
import { BIOMES, LevelDefinition } from './levels';
import { getTerrainHeight, getTrailCenterX } from './terrain';
import { createGlacialWaterMaterial, createRealisticStoneMaterials } from './glacierAssets';
import { ArcticParticles } from './particles';

interface FallingRock {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  radius: number;
  active: boolean;
  delay: number;
  hitPlayer: boolean;
  dodgedAwarded: boolean;
}

export interface ActiveRockslideZone {
  z: number;
  centerX: number;
  fromSide: -1 | 1;
  triggered: boolean;
  warningRing: THREE.Mesh;
  rocks: FallingRock[];
}

interface IceSlab {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  zStart: number;
  zEnd: number;
  centerX: number;
  width: number;
  deckY: number;
  state: 'intact' | 'cracking' | 'fallen';
  crackTimer: number;
  fallVelY: number;
  fallTiltX: number;
  fallTiltZ: number;
}

export interface ActiveThinIceSpan {
  zStart: number;
  zEnd: number;
  centerX: number;
  width: number;
  deckY: number;
  slabs: IceSlab[];
}

interface WindStreak {
  mesh: THREE.Mesh;
  offset: THREE.Vector3;
  speed: number;
}

function createIceSlabTexture(cracked: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Translucent crystalline glacier ice base
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, cracked ? '#d6f7ff' : '#9ee5f8');
  grad.addColorStop(0.5, cracked ? '#7ad8f5' : '#52bede');
  grad.addColorStop(1, cracked ? '#a4ecff' : '#7ad6f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle frozen frost speckles
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  for (let i = 0; i < 180; i++) {
    ctx.fillRect(Math.random() * size, Math.random() * size, 3 + Math.random() * 8, 2);
  }

  // Border frosted rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  if (cracked) {
    // Dramatic bright white & deep cyan spiderweb fracture cracks!
    const cx = size * 0.5;
    const cy = size * 0.5;
    for (let layer = 0; layer < 2; layer++) {
      ctx.strokeStyle = layer === 0 ? 'rgba(8, 42, 72, 0.85)' : 'rgba(255, 255, 255, 0.98)';
      ctx.lineWidth = layer === 0 ? 5 : 2.5;
      for (let ray = 0; ray < 9; ray++) {
        const baseAngle = (ray / 9) * Math.PI * 2 + 0.2;
        let x = cx;
        let y = cy;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let seg = 1; seg <= 4; seg++) {
          const a = baseAngle + (Math.sin(ray * 7 + seg * 3) * 0.35);
          const dist = seg * 36;
          x = cx + Math.cos(a) * dist;
          y = cy + Math.sin(a) * dist;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // Concentric fracture ring
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface DynamicHazardUpdateResult {
  rockHit: boolean;
  rockPushX: number;
  rockPushZ: number;
  rockImpactPoint: THREE.Vector3 | null;
  rockDodged: boolean;
  rockslideWarning: boolean;
  onCrackingIce: boolean;
  fellThroughIce: boolean;
  crosswindForce: number; // -1..+1 lateral push
  crosswindKmh: number;
  crosswindDir: -1 | 0 | 1;
}

export class DynamicHazards {
  public readonly group = new THREE.Group();
  public rockslides: ActiveRockslideZone[] = [];
  public thinIceSpans: ActiveThinIceSpan[] = [];

  private rockMat: THREE.MeshStandardMaterial;
  private intactIceMat: THREE.MeshPhysicalMaterial;
  private crackedIceMat: THREE.MeshPhysicalMaterial;
  private waterTimeUniform = { value: 0 };
  private riverMat: THREE.ShaderMaterial;
  private chasmMat = new THREE.MeshBasicMaterial({ color: 0x051424 });

  // Mountain Crosswind 3D visual streaks
  private windGroup = new THREE.Group();
  private windStreaks: WindStreak[] = [];
  private windStrengthMultiplier = 0.35;
  private currentWindForce = 0;

  constructor() {
    const mats = createRealisticStoneMaterials();
    this.rockMat = mats.rockMat;
    this.riverMat = createGlacialWaterMaterial(this.waterTimeUniform);

    this.intactIceMat = new THREE.MeshPhysicalMaterial({
      map: createIceSlabTexture(false),
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.9
    });

    this.crackedIceMat = new THREE.MeshPhysicalMaterial({
      map: createIceSlabTexture(true),
      emissive: new THREE.Color(0x5ae8ff),
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.94
    });

    // Build 22 sleek translucent 3D crosswind streak ribbons around the player
    const streakGeo = new THREE.PlaneGeometry(5.5, 0.08);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xe6f6ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(streakGeo, streakMat);
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 34,
        1.2 + Math.random() * 8.5,
        (Math.random() - 0.5) * 32 + 6
      );
      m.position.copy(offset);
      this.windGroup.add(m);
      this.windStreaks.push({ mesh: m, offset, speed: 24 + Math.random() * 18 });
    }
    this.group.add(this.windGroup);
  }

  public clear(): void {
    // Keep windGroup, clear everything else
    for (let i = this.group.children.length - 1; i >= 0; i--) {
      const ch = this.group.children[i];
      if (ch !== this.windGroup) {
        this.group.remove(ch);
      }
    }
    this.rockslides = [];
    this.thinIceSpans = [];
  }

  public loadLevel(level: LevelDefinition | null): void {
    this.clear();
    if (!level) {
      this.windStrengthMultiplier = 0.25;
      return;
    }

    const biomeCfg = BIOMES[level.biome];
    this.riverMat.uniforms.uDeepColor.value.setHex(biomeCfg.waterDeep);
    this.riverMat.uniforms.uShallowColor.value.setHex(biomeCfg.waterShallow);
    this.riverMat.uniforms.uFoamColor.value.setHex(biomeCfg.waterFoam);

    // Stronger gusts on high-altitude mountain peaks!
    this.windStrengthMultiplier =
      level.biome === 'himalaya' || level.biome === 'aurora'
        ? 1.0
        : level.biome === 'volcanic' || level.biome === 'canyon'
        ? 0.72
        : 0.3;

    // 1. Build Cracking & Collapsing Thin Ice Crossings
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.5 });
    const warnMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });

    for (const span of level.thinIceSpans) {
      const zMid = (span.zStart + span.zEnd) * 0.5;
      const len = span.zEnd - span.zStart;
      const cx = getTrailCenterX(zMid);
      const deckY = Math.max(getTerrainHeight(cx, span.zStart), getTerrainHeight(cx, span.zEnd)) + 0.18;

      // Deep glacial water canyon directly beneath the thin ice!
      const chasm = new THREE.Mesh(new THREE.BoxGeometry(68, 12, len - 0.8), this.chasmMat);
      chasm.position.set(cx, deckY - 8.5, zMid);
      this.group.add(chasm);

      const riverGeo = new THREE.PlaneGeometry(68, len - 0.6, 26, 12);
      riverGeo.rotateX(-Math.PI / 2);
      const river = new THREE.Mesh(riverGeo, this.riverMat);
      river.position.set(cx, deckY - 2.1, zMid);
      this.group.add(river);

      // Entry warning signposts
      for (const side of [-1, 1]) {
        const px = cx + side * (span.width * 0.5 + 0.8);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6), steelMat);
        post.position.set(px, deckY + 1.1, span.zStart - 1.2);
        const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), warnMat);
        lamp.position.set(px, deckY + 2.35, span.zStart - 1.2);
        this.group.add(post, lamp);
      }

      // 5 rows × 2 side-by-side interlocking cracking ice slabs (10 slabs per crossing!)
      const rows = 5;
      const slabLen = len / rows;
      const slabWidth = span.width * 0.5 - 0.08;
      const slabs: IceSlab[] = [];

      for (let r = 0; r < rows; r++) {
        const sz0 = span.zStart + r * slabLen;
        const sz1 = sz0 + slabLen;
        const szMid = (sz0 + sz1) * 0.5;

        for (const side of [-1, 1]) {
          const sx = cx + side * (slabWidth * 0.5 + 0.04);
          const geo = new THREE.BoxGeometry(slabWidth, 0.42, slabLen - 0.1);
          const mesh = new THREE.Mesh(geo, this.intactIceMat);
          const basePos = new THREE.Vector3(sx, deckY - 0.21, szMid);
          mesh.position.copy(basePos);
          mesh.receiveShadow = true;
          mesh.castShadow = true;
          this.group.add(mesh);

          slabs.push({
            mesh,
            basePos,
            zStart: sz0,
            zEnd: sz1,
            centerX: sx,
            width: slabWidth,
            deckY,
            state: 'intact',
            crackTimer: 0,
            fallVelY: 0,
            fallTiltX: (Math.random() - 0.5) * 2.2,
            fallTiltZ: side * (0.8 + Math.random() * 1.4)
          });
        }
      }

      this.thinIceSpans.push({
        zStart: span.zStart,
        zEnd: span.zEnd,
        centerX: cx,
        width: span.width,
        deckY,
        slabs
      });
    }

    // 2. Build Live 3D Rockslide Zones
    for (const rs of level.rockslides) {
      const cx = getTrailCenterX(rs.z);
      const cy = getTerrainHeight(cx, rs.z);

      // Pulsing Red-Orange Danger Zone Warning Ring on the road
      const ringGeo = new THREE.RingGeometry(3.4, 4.3, 28);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff4a2b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0
      });
      const warningRing = new THREE.Mesh(ringGeo, ringMat);
      warningRing.position.set(cx, cy + 0.22, rs.z);
      this.group.add(warningRing);

      // Create tumbling sculpted basalt boulders waiting high on the mountain flank!
      const rocks: FallingRock[] = [];
      for (let i = 0; i < rs.rockCount; i++) {
        const radius = 1.05 + (i % 3) * 0.32;
        const geo = new THREE.IcosahedronGeometry(radius, 1);
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        for (let v = 0; v < posAttr.count; v++) {
          const vx = posAttr.getX(v);
          const vy = posAttr.getY(v);
          const vz = posAttr.getZ(v);
          const n = 1 + Math.sin(vx * 3 + i) * Math.cos(vy * 3 - i) * 0.22;
          posAttr.setXYZ(v, vx * n, vy * n, vz * n);
        }
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, this.rockMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.visible = false;
        this.group.add(mesh);

        const spawnX = cx + rs.fromSide * (24 + i * 3.2);
        const spawnZ = rs.z + (i - rs.rockCount * 0.5) * 4.8;
        const spawnY = Math.max(cy + 14, getTerrainHeight(spawnX, spawnZ) + 7 + i * 1.5);

        rocks.push({
          mesh,
          pos: new THREE.Vector3(spawnX, spawnY, spawnZ),
          vel: new THREE.Vector3(-rs.fromSide * (9.5 + (i % 3) * 2.4), -1.5, (i % 2 === 0 ? 1 : -1) * 1.2),
          rotVel: new THREE.Vector3(3.5 + i, 2.2, -rs.fromSide * 5.2),
          radius,
          active: false,
          delay: i * 0.42,
          hitPlayer: false,
          dodgedAwarded: false
        });
      }

      this.rockslides.push({
        z: rs.z,
        centerX: cx,
        fromSide: rs.fromSide,
        triggered: false,
        warningRing,
        rocks
      });
    }
  }

  public resetThinIceSlabs(): void {
    for (const span of this.thinIceSpans) {
      for (const slab of span.slabs) {
        slab.state = 'intact';
        slab.crackTimer = 0;
        slab.fallVelY = 0;
        slab.mesh.material = this.intactIceMat;
        slab.mesh.position.copy(slab.basePos);
        slab.mesh.rotation.set(0, 0, 0);
        slab.mesh.visible = true;
      }
    }
  }

  /**
   * Returns ground height if (x, z) lies inside a Thin Ice Crossing:
   * - intact or cracking slab => holds truck at deckY
   * - fallen slab or off-slab inside span => drops into glacial water!
   * Returns null if outside all Thin Ice Spans.
   */
  public sampleThinIceHeight(x: number, z: number): { height: number; fallen: boolean } | null {
    for (const span of this.thinIceSpans) {
      if (z >= span.zStart - 4.5 && z <= span.zEnd + 4.5) {
        for (const slab of span.slabs) {
          if (
            z >= slab.zStart - 0.5 &&
            z <= slab.zEnd + 0.5 &&
            Math.abs(x - slab.centerX) <= slab.width * 0.5 + 0.8
          ) {
            if (slab.state !== 'fallen') {
              return { height: slab.deckY, fallen: false };
            }
            return { height: slab.deckY - 6.5, fallen: true };
          }
        }
        // Smooth entry/exit snow-to-ice approach ramp
        if (Math.abs(x - span.centerX) <= span.width * 0.5 + 0.9) {
          if (z < span.zStart) {
            const t = THREE.MathUtils.clamp((z - (span.zStart - 4.5)) / 4.5, 0, 1);
            return { height: THREE.MathUtils.lerp(getTerrainHeight(x, z), span.deckY, t), fallen: false };
          }
          if (z > span.zEnd) {
            const t = THREE.MathUtils.clamp((z - span.zEnd) / 4.5, 0, 1);
            return { height: THREE.MathUtils.lerp(span.deckY, getTerrainHeight(x, z), t), fallen: false };
          }
        }
        if (z >= span.zStart && z <= span.zEnd) {
          return { height: span.deckY - 6.5, fallen: true };
        }
      }
    }
    return null;
  }

  public update(
    dt: number,
    time: number,
    truckPos: THREE.Vector3,
    particles: ArcticParticles,
    isDriveMode: boolean,
    onIceCrack: () => void,
    onRockslideStart: () => void
  ): DynamicHazardUpdateResult {
    this.group.visible = isDriveMode;
    this.waterTimeUniform.value = time;

    const result: DynamicHazardUpdateResult = {
      rockHit: false,
      rockPushX: 0,
      rockPushZ: 0,
      rockImpactPoint: null,
      rockDodged: false,
      rockslideWarning: false,
      onCrackingIce: false,
      fellThroughIce: false,
      crosswindForce: 0,
      crosswindKmh: 0,
      crosswindDir: 0
    };

    if (!isDriveMode) return result;

    // 1. Update Cracking & Collapsing Thin Ice Slabs
    for (const span of this.thinIceSpans) {
      for (const slab of span.slabs) {
        const truckOnSlab =
          truckPos.z >= slab.zStart - 1.6 &&
          truckPos.z <= slab.zEnd + 1.6 &&
          Math.abs(truckPos.x - slab.centerX) <= slab.width * 0.5 + 1.15 &&
          Math.abs(truckPos.y - slab.deckY) < 1.6;

        if (slab.state === 'intact' && truckOnSlab) {
          slab.state = 'cracking';
          slab.crackTimer = 1.25; // 1.25s cinematic crack & collapse right behind your rear tires!
          slab.mesh.material = this.crackedIceMat;
          onIceCrack();

          // Spray crystalline ice shards along fracture lines
          for (let s = 0; s < 6; s++) {
            particles.emitPuff(
              slab.basePos.clone().add(new THREE.Vector3((Math.random() - 0.5) * slab.width, 0.35, (Math.random() - 0.5) * 3)),
              new THREE.Vector3((Math.random() - 0.5) * 3, 2.2 + Math.random() * 2, (Math.random() - 0.5) * 3),
              0xbef6ff,
              0.55,
              0.6,
              1.6,
              5.5,
              1.6
            );
          }
        }

        if (slab.state === 'cracking') {
          if (truckOnSlab) result.onCrackingIce = true;
          slab.crackTimer -= dt;
          const frac = 1 - Math.max(0, slab.crackTimer / 1.25);
          const jitter = frac * 0.11;
          slab.mesh.position.set(
            slab.basePos.x + (Math.random() - 0.5) * jitter,
            slab.basePos.y - frac * 0.16,
            slab.basePos.z + (Math.random() - 0.5) * jitter
          );

          if (slab.crackTimer <= 0) {
            slab.state = 'fallen';
            slab.fallVelY = -1.8;
            // Big icy splash plume as the slab breaks free!
            particles.emitPuff(
              slab.basePos.clone().add(new THREE.Vector3(0, -0.4, 0)),
              new THREE.Vector3((Math.random() - 0.5) * 2, 3.8, (Math.random() - 0.5) * 2),
              0xd8f8ff,
              0.9,
              1.4,
              3.8,
              4.0,
              1.5
            );
          }
        } else if (slab.state === 'fallen') {
          if (slab.mesh.position.y > slab.basePos.y - 9.5) {
            slab.fallVelY -= 16 * dt;
            slab.mesh.position.y += slab.fallVelY * dt;
            slab.mesh.rotation.x += slab.fallTiltX * dt;
            slab.mesh.rotation.z += slab.fallTiltZ * dt;
          } else {
            slab.mesh.visible = false;
          }
        }
      }
    }

    // 2. Update Live 3D Rockslides
    for (const rs of this.rockslides) {
      const distZ = rs.z - truckPos.z;
      if (!rs.triggered && distZ < 76 && distZ > -10) {
        rs.triggered = true;
        onRockslideStart();
      }

      if (rs.triggered && distZ > -28 && distZ < 80) {
        result.rockslideWarning = true;
        const ringMat = rs.warningRing.material as THREE.MeshBasicMaterial;
        ringMat.opacity = 0.45 + Math.sin(time * 14) * 0.35;
        const s = 1 + Math.sin(time * 10) * 0.1;
        rs.warningRing.scale.set(s, 1, s);
      } else {
        (rs.warningRing.material as THREE.MeshBasicMaterial).opacity = 0;
      }

      if (!rs.triggered) continue;

      for (const rock of rs.rocks) {
        if (!rock.active) {
          rock.delay -= dt;
          if (rock.delay <= 0) {
            rock.active = true;
            rock.mesh.visible = true;
          }
          continue;
        }

        // Stop simulating once rock rolls far off the opposite side
        if (Math.abs(rock.pos.x - rs.centerX) > 42) {
          rock.mesh.visible = false;
          continue;
        }

        rock.vel.y -= 24 * dt;
        rock.pos.addScaledVector(rock.vel, dt);

        const groundY = getTerrainHeight(rock.pos.x, rock.pos.z) + rock.radius * 0.85;
        if (rock.pos.y <= groundY) {
          rock.pos.y = groundY;
          if (Math.abs(rock.vel.y) > 3.2) {
            rock.vel.y = Math.abs(rock.vel.y) * 0.48; // realistic boulder bounce!
            particles.emitPuff(
              rock.pos.clone().add(new THREE.Vector3(0, -rock.radius * 0.5, 0)),
              new THREE.Vector3((Math.random() - 0.5) * 3, 2.2, (Math.random() - 0.5) * 3),
              0xe8f2fc,
              0.65,
              1.1,
              2.8,
              2.0,
              2.2
            );
          } else {
            rock.vel.y = 0;
          }
        }

        rock.mesh.position.copy(rock.pos);
        rock.mesh.rotation.x += rock.rotVel.x * dt;
        rock.mesh.rotation.y += rock.rotVel.y * dt;
        rock.mesh.rotation.z += rock.rotVel.z * dt;

        // Check truck collision & near-miss dodge!
        const dx = truckPos.x - rock.pos.x;
        const dz = truckPos.z - rock.pos.z;
        const dist2D = Math.hypot(dx, dz);
        const hitDist = 1.7 + rock.radius * 0.9;

        if (!rock.hitPlayer && dist2D < hitDist && Math.abs(truckPos.y + 1.2 - rock.pos.y) < rock.radius + 1.8) {
          rock.hitPlayer = true;
          const nx = dx / Math.max(0.01, dist2D);
          const nz = dz / Math.max(0.01, dist2D);
          result.rockHit = true;
          result.rockPushX = nx * 1.4;
          result.rockPushZ = nz * 1.4;
          result.rockImpactPoint = rock.pos.clone();
          // Deflect boulder slightly
          rock.vel.x *= -0.35;
          rock.vel.y = 4.5;
        } else if (!rock.hitPlayer && !rock.dodgedAwarded && dist2D < 5.8 && dist2D > hitDist + 0.4) {
          rock.dodgedAwarded = true;
          result.rockDodged = true;
        }
      }
    }

    // 3. Mountain Crosswinds (periodic high-altitude lateral gusts + 3D wind streaks!)
    const gustWave = Math.sin(time * 0.38) * Math.sin(time * 0.17 + 1.1);
    const activeGust = Math.abs(gustWave) > 0.32 ? Math.sign(gustWave) * (Math.abs(gustWave) - 0.32) * 1.45 : 0;
    this.currentWindForce = THREE.MathUtils.lerp(
      this.currentWindForce,
      activeGust * this.windStrengthMultiplier,
      Math.min(1, dt * 2.2)
    );

    const absWind = Math.abs(this.currentWindForce);
    if (absWind > 0.18) {
      result.crosswindForce = this.currentWindForce;
      result.crosswindKmh = Math.round(absWind * 58);
      result.crosswindDir = this.currentWindForce > 0 ? 1 : -1;
    }

    // Animate 3D translucent wind streaks zipping sideways across the mountain ridge!
    const streakMat = this.windStreaks[0].mesh.material as THREE.MeshBasicMaterial;
    streakMat.opacity = THREE.MathUtils.clamp((absWind - 0.15) * 0.65, 0, 0.38);
    this.windGroup.visible = streakMat.opacity > 0.02;
    if (this.windGroup.visible) {
      const dir = Math.sign(this.currentWindForce) || 1;
      for (const st of this.windStreaks) {
        st.offset.x += dir * st.speed * dt * (0.6 + absWind);
        if (st.offset.x > 20) st.offset.x -= 40;
        if (st.offset.x < -20) st.offset.x += 40;
        st.mesh.position.set(
          truckPos.x + st.offset.x,
          truckPos.y + st.offset.y,
          truckPos.z + st.offset.z
        );
      }
    }

    return result;
  }
}
