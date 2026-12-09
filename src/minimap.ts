import * as THREE from 'three';
import { getTrailCenterX } from './terrain';
import { LevelHazards } from './worldHazards';
import { DynamicHazards } from './dynamicHazards';

export class TacticalMinimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvasId: string) {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
  }

  public render(
    truckPos: THREE.Vector3,
    truckYaw: number,
    hazards: LevelHazards,
    dynamicHazards: DynamicHazards,
    goalPos: THREE.Vector3 | null,
    avalancheEnabled: boolean,
    avalancheZ: number
  ): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.65;
    const scale = 1.05; // pixels per meter

    ctx.clearRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(130, 175, 220, 0.12)';
    ctx.lineWidth = 1;
    for (let r = 24; r < w; r += 26) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    const toScreen = (wx: number, wz: number): [number, number] => {
      const dx = wx - truckPos.x;
      const dz = wz - truckPos.z;
      return [cx - dx * scale, cy - dz * scale];
    };

    // Draw winding expedition trail centerline
    ctx.strokeStyle = 'rgba(200, 225, 250, 0.28)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let dz = -55; dz <= 120; dz += 6) {
      const wz = truckPos.z + dz;
      const wx = getTrailCenterX(wz);
      const [sx, sy] = toScreen(wx, wz);
      if (dz === -55) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Draw Hazard Zones (Deep Snow / Black Ice)
    for (const z of hazards.zones) {
      const [x1, y1] = toScreen(z.centerX, z.def.zStart);
      const [, y2] = toScreen(z.centerX, z.def.zEnd);
      const pw = z.def.width * scale;
      ctx.fillStyle = z.def.type === 'black_ice' ? 'rgba(56, 232, 255, 0.42)' : 'rgba(255, 130, 60, 0.34)';
      ctx.fillRect(x1 - pw * 0.5, Math.min(y1, y2), pw, Math.abs(y2 - y1));
    }

    // Draw Bridges & Crevasses
    for (const b of hazards.bridges) {
      const [bx, y1] = toScreen(b.centerX, b.def.zStart);
      const [, y2] = toScreen(b.centerX, b.def.zEnd);
      const topY = Math.min(y1, y2);
      const hRect = Math.abs(y2 - y1);

      // Crevasse trench
      ctx.fillStyle = 'rgba(10, 20, 36, 0.85)';
      ctx.fillRect(0, topY, w, hRect);

      // Steel Bridge
      ctx.fillStyle = '#ffd12e';
      ctx.fillRect(bx - (b.def.width * scale) * 0.5, topY - 2, b.def.width * scale, hRect + 4);
    }

    // Draw Checkpoint Gates
    for (const cp of hazards.checkpoints) {
      const [cpx, cpy] = toScreen(cp.pos.x, cp.pos.z);
      if (cpy < -8 || cpy > h + 8) continue;
      ctx.fillStyle = cp.reached ? '#22e58b' : '#38e8ff';
      ctx.fillRect(cpx - 8, cpy - 2, 16, 4);
    }

    // Draw Cracking Thin Ice Crossings
    for (const span of dynamicHazards.thinIceSpans) {
      const [ix, y1] = toScreen(span.centerX, span.zStart);
      const [, y2] = toScreen(span.centerX, span.zEnd);
      const topY = Math.min(y1, y2);
      const hRect = Math.abs(y2 - y1);
      ctx.fillStyle = 'rgba(110, 238, 255, 0.55)';
      ctx.fillRect(ix - (span.width * scale) * 0.5, topY, span.width * scale, hRect);
    }

    // Draw Active Rockslide Danger Zones
    for (const rs of dynamicHazards.rockslides) {
      const [rx, ry] = toScreen(rs.centerX, rs.z);
      if (ry < -12 || ry > h + 12) continue;
      ctx.strokeStyle = rs.triggered ? '#ff4a2b' : 'rgba(255, 92, 54, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw Collidable Boulders
    ctx.fillStyle = '#ff6b2b';
    for (const rock of hazards.boulders) {
      const [rx, ry] = toScreen(rock.pos.x, rock.pos.z);
      if (ry < -10 || ry > h + 10) continue;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.max(2.6, rock.radius * scale * 0.85), 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Stranded Rover (Level 3)
    if (hazards.roverPos) {
      const [rx, ry] = toScreen(hazards.roverPos.x, hazards.roverPos.z);
      ctx.fillStyle = hazards.roverHooked ? '#22e58b' : '#ffd12e';
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Outpost Goal Beacon
    if (goalPos) {
      const [gx, gy] = toScreen(goalPos.x, goalPos.z);
      const clampedY = Math.max(10, Math.min(h - 10, gy));
      const clampedX = Math.max(10, Math.min(w - 10, gx));
      ctx.fillStyle = '#22e58b';
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 229, 139, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw Avalanche Wall
    if (avalancheEnabled) {
      const [, ay] = toScreen(truckPos.x, avalancheZ);
      if (ay < h + 12) {
        ctx.fillStyle = 'rgba(255, 65, 45, 0.55)';
        ctx.fillRect(0, ay, w, h - ay);
        ctx.strokeStyle = '#ff4a32';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, ay);
        ctx.lineTo(w, ay);
        ctx.stroke();
      }
    }

    // Draw Player Truck Directional Triangle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-truckYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
