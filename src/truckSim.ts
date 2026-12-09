import './truckSim.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArcticTruck } from './truck';
import { LogisticsDepotWorld } from './truckSimWorld';
import { ArcticParticles } from './particles';
import { SimWeather, TRUCK_SIM_LEVELS, TruckSimLevel } from './parkingLevels';
import { SoundEngine } from './audio';
import { LIVERIES, VEHICLES, VehicleId, ViewMode } from './types';

type Gear = 'P' | 'R' | 'N' | 'D';
type SimCam = 'chase' | 'cockpit' | 'reverse' | 'topdown';

const SIM_SAVE_KEY = 'qt08_truck_sim_save_v2';

interface SimSave {
  credits: number;
  liveryId: string;
  vehicleId: VehicleId;
  stars: Record<number, number>;
}

function loadSimSave(): SimSave {
  try {
    const raw = localStorage.getItem(SIM_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SimSave>;
      return {
        credits: p.credits ?? 250,
        liveryId: p.liveryId || 'arctic',
        vehicleId: p.vehicleId || 'qt08',
        stars: p.stars || {}
      };
    }
  } catch {
    // ignore
  }
  return { credits: 250, liveryId: 'arctic', vehicleId: 'qt08', stars: {} };
}

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

class TruckDrivingSimulator {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rearCamera: THREE.PerspectiveCamera;
  private orbit: OrbitControls;

  private truck: ArcticTruck;
  private depot: LogisticsDepotWorld;
  private particles: ArcticParticles;
  private studioGroup = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog = new THREE.FogExp2(0xc4d6e8, 0.004);
  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;
  private sound = new SoundEngine();

  private save: SimSave = loadSimSave();
  private viewMode: ViewMode = 'drive';
  private simCam: SimCam = 'chase';
  private currentLevel: TruckSimLevel = TRUCK_SIM_LEVELS[0];
  private weather: SimWeather = 'day';

  // Realistic Truck Simulator Physics & Controls State
  private gear: Gear = 'D';
  private engineRunning = true;
  private wipersOn = false;
  private handbrake = false;
  private leftSignal = false;
  private rightSignal = false;
  private hazards = false;
  private headlightsOn = true;

  private truckPos = new THREE.Vector3(0, 0, -34);
  private truckYaw = 0;
  private speed = 0;
  private prevSpeed = 0;
  private steerAngle = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private terrainPitch = 0;
  private terrainRoll = 0;
  private wheelCompressions = [0, 0, 0, 0, 0, 0];
  private proxBeepTimer = 0;

  // Mission Tracking
  private jobTimer = 0;
  private jobStarted = false;
  private jobFinished = false;
  private precisionScore = 100;
  private conesHit = 0;
  private impactCooldown = 0;
  private reverseBeepTimer = 0;
  private indicatorTickTimer = 0;
  private bayAligned = false;

  // Input
  private keys: Record<string, boolean> = {};
  private uiInput = { gas: false, brake: false, left: false, right: false };

  // DOM
  private elSpeed = document.getElementById('ts-speed')!;
  private elGearReadout = document.getElementById('ts-gear-readout')!;
  private elRpmBar = document.getElementById('ts-rpm-bar')!;
  private elWheelSvg = document.getElementById('steering-wheel-svg')!;
  private elAlignBanner = document.getElementById('ts-align-banner')!;
  private elDist = document.getElementById('ts-dist')!;
  private elAlt = document.getElementById('ts-alt')!;
  private elTime = document.getElementById('ts-time')!;
  private elPrecision = document.getElementById('ts-precision')!;
  private elCredits = document.getElementById('ts-credits')!;
  private elGpsBox = document.getElementById('gps-box')!;
  private elGpsStage = document.getElementById('gps-stage-lbl')!;
  private elGpsCanvas = document.getElementById('ts-gps-canvas') as HTMLCanvasElement;
  private gpsCtx = this.elGpsCanvas.getContext('2d')!;
  private elToasts = document.getElementById('ts-toasts')!;
  private elIndLeft = document.getElementById('ind-left');
  private elIndRight = document.getElementById('ind-right');
  private elIndBrake = document.getElementById('ind-brake');
  private elHandbrakeBtn = document.getElementById('btn-handbrake')!;
  private elPedalGas = document.getElementById('pedal-gas')!;
  private elPedalBrake = document.getElementById('pedal-brake')!;
  private elRearCamBox = document.getElementById('rearcam-box')!;
  private elRearCamViewport = document.getElementById('rearcam-viewport')!;
  private elProxDistLbl = document.getElementById('prox-dist-lbl')!;
  private elProxBars = Array.from(document.querySelectorAll<HTMLSpanElement>('#prox-bars .pbar'));
  private elCockpitFrame = document.getElementById('cockpit-frame')!;
  private elWiperL = document.getElementById('wiper-left')!;
  private elWiperR = document.getElementById('wiper-right')!;

  private clock = new THREE.Clock();
  private elapsed = 0;
  private gpsRedrawTimer = 0;

  constructor() {
    this.canvas = document.getElementById('ts-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc4d6e8);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.2, 460);
    this.rearCamera = new THREE.PerspectiveCamera(64, 220 / 124, 0.2, 180);
    this.orbit = new OrbitControls(this.camera, this.canvas);
    this.orbit.enableDamping = true;
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.minDistance = 5;
    this.orbit.maxDistance = 24;
    this.orbit.enabled = false;

    this.hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x607082, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8eb, 1.9);
    this.sunLight.position.set(36, 56, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.depot = new LogisticsDepotWorld();
    this.scene.add(this.depot.staticGroup);
    this.scene.add(this.depot.levelGroup);
    this.scene.add(this.depot.guideGroup);

    this.particles = new ArcticParticles();
    this.scene.add(this.particles.group);

    // Studio floor for Showcase / Exploded / X-Ray
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(36, 48),
      new THREE.MeshStandardMaterial({ color: 0xd9e0e8, roughness: 0.72 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.studioGroup.add(floor, new THREE.GridHelper(30, 30, 0x9aa8ba, 0xc3cdd9));
    this.studioGroup.visible = false;
    this.scene.add(this.studioGroup);

    // Snowfall
    const sCount = 700;
    this.snowPositions = new Float32Array(sCount * 3);
    for (let i = 0; i < sCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 95;
      this.snowPositions[i * 3 + 1] = Math.random() * 28;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 95;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowPoints = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, transparent: true, opacity: 0.82 })
    );
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);

    const liv = LIVERIES.find((l) => l.id === this.save.liveryId) || LIVERIES[0];
    this.truck = new ArcticTruck(liv);
    this.truck.setVehicleModel(this.save.vehicleId);
    this.scene.add(this.truck.root);

    this.bindEvents();
    this.renderGarageCustomizers();
    this.loadJob(TRUCK_SIM_LEVELS[0], false);
    this.animate();
  }

  private persist(): void {
    try {
      localStorage.setItem(SIM_SAVE_KEY, JSON.stringify(this.save));
    } catch {
      // ignore
    }
  }

  private toast(msg: string, warn = false): void {
    this.elToasts.innerHTML = '';
    const el = document.createElement('div');
    el.className = `ts-toast ${warn ? 'warn' : ''}`;
    el.textContent = msg;
    this.elToasts.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 2000);
  }

  private setWeather(w: SimWeather): void {
    this.weather = w;
    const allowSnow = w === 'snow' && this.currentLevel.venue !== 'indoor_warehouse';
    this.snowPoints.visible = allowSnow;
    this.particles.setSnowVisible(allowSnow);
    if (w === 'day') {
      this.scene.background = new THREE.Color(0xb8d1e8);
      this.fog.color.setHex(0xb8d1e8);
      this.fog.density = 0.0036;
      this.sunLight.color.setHex(0xfff9ee);
      this.sunLight.intensity = 1.95;
      this.hemiLight.intensity = 1.15;
      this.depot.setNightFloodlights(0);
    } else if (w === 'sunset') {
      this.scene.background = new THREE.Color(0xc9886e);
      this.fog.color.setHex(0xc9886e);
      this.fog.density = 0.0044;
      this.sunLight.color.setHex(0xff9c54);
      this.sunLight.intensity = 2.05;
      this.hemiLight.intensity = 0.92;
      this.depot.setNightFloodlights(14);
    } else if (w === 'night') {
      this.scene.background = new THREE.Color(0x0c1424);
      this.fog.color.setHex(0x0c1424);
      this.fog.density = 0.0056;
      this.sunLight.color.setHex(0x6ea8ff);
      this.sunLight.intensity = 0.58;
      this.hemiLight.intensity = 0.52;
      this.depot.setNightFloodlights(48);
    } else {
      this.scene.background = new THREE.Color(0xc7d6e4);
      this.fog.color.setHex(0xc7d6e4);
      this.fog.density = 0.0076;
      this.sunLight.color.setHex(0xeaf4ff);
      this.sunLight.intensity = 1.48;
      this.hemiLight.intensity = 1.05;
      this.depot.setNightFloodlights(16);
    }
    this.truck.setHeadlightsEnabled(this.viewMode === 'drive' && this.headlightsOn, w === 'night' ? 1.85 : 0.95);
  }

  private setGear(next: Gear): void {
    if (this.gear === next) return;
    this.gear = next;
    this.sound.playGearShift();

    document.querySelectorAll<HTMLButtonElement>('.gear-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.gear === next);
    });

    this.elGearReadout.className = `cluster-gear ${next === 'R' ? 'rev' : next === 'P' ? 'park' : ''}`;
    // Auto-switch the single Top-Right Smart Monitor: Rear-View Cam in [R], GPS Radar in [D/N/P]!
    const isRev = next === 'R';
    if (this.viewMode === 'drive') {
      this.elRearCamBox.classList.toggle('hidden', !isRev);
      this.elGpsBox.classList.toggle('hidden', isRev);
    }
    if (next === 'P') {
      this.elGearReadout.textContent = 'P';
      this.checkParkingCompletion();
    } else if (next === 'R') {
      this.elGearReadout.textContent = 'R';
    } else if (next === 'N') {
      this.elGearReadout.textContent = 'N';
    } else {
      this.elGearReadout.textContent = 'D1';
    }
  }

  private shiftGearStep(delta: 1 | -1): void {
    const order: Gear[] = ['P', 'R', 'N', 'D'];
    const idx = THREE.MathUtils.clamp(order.indexOf(this.gear) + delta, 0, order.length - 1);
    this.setGear(order[idx]);
  }

  private loadJob(level: TruckSimLevel, announce = true): void {
    this.currentLevel = level;
    this.jobFinished = false;
    this.jobStarted = false;
    this.jobTimer = 0;
    this.precisionScore = 100;
    this.conesHit = 0;
    this.bayAligned = false;
    this.handbrake = false;
    this.terrainPitch = 0;
    this.terrainRoll = 0;
    this.gpsRedrawTimer = 1;
    this.elHandbrakeBtn.classList.remove('active');
    document.getElementById('ts-win-modal')!.classList.add('hidden');

    this.depot.loadLevel(level);
    this.setWeather(level.weather);

    this.truckPos.set(level.startPos[0], level.startY ?? 0, level.startPos[1]);
    this.truckYaw = level.startYaw;
    this.speed = 0;
    this.steerAngle = 0;
    this.truck.setCargoCount(level.hitchTrailer ? 0 : 2);
    this.truck.root.position.copy(this.truckPos);
    this.truck.root.rotation.set(0, this.truckYaw, 0);

    // Start in Reverse for JOB-12 Hitch Boss so player immediately sees the coupler behind them, otherwise D!
    this.setGear(level.hitchTrailer ? 'R' : 'D');
    this.elRearCamBox.classList.toggle('hidden', this.gear !== 'R');
    this.elGpsBox.classList.toggle('hidden', this.gear === 'R');

    // Immediately snap chase camera cleanly behind the truck's new spawn orientation!
    const fwdX = Math.sin(this.truckYaw);
    const fwdZ = Math.cos(this.truckYaw);
    const camBack = level.hitchTrailer ? 19.5 : 12.2;
    const camHeight = level.hitchTrailer ? 9.6 : 5.6;
    this.camera.position.set(this.truckPos.x - fwdX * camBack, this.truckPos.y + camHeight, this.truckPos.z - fwdZ * camBack);
    this.camera.lookAt(this.truckPos.x + fwdX * 4, this.truckPos.y + 1.8, this.truckPos.z + fwdZ * 4);

    document.getElementById('ts-job-code')!.textContent = level.code;
    document.getElementById('ts-job-name')!.textContent = level.name;
    document.getElementById('ts-job-inst')!.textContent = level.instruction;
    this.elPrecision.textContent = '100%';
    this.elCredits.textContent = String(this.save.credits);

    if (this.viewMode !== 'drive') this.setViewMode('drive');
    if (announce) this.toast(`${level.code}: ${level.name}`);
  }

  private setViewMode(m: ViewMode): void {
    this.viewMode = m;
    document.querySelectorAll<HTMLButtonElement>('.ts-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === m);
    });

    const isDrive = m === 'drive';
    document.getElementById('ts-cockpit-hud')!.classList.toggle('hidden', !isDrive);
    document.getElementById('ts-job-card')!.classList.toggle('hidden', !isDrive);
    this.elRearCamBox.classList.toggle('hidden', !isDrive || this.gear !== 'R');
    this.elGpsBox.classList.toggle('hidden', !isDrive || this.gear === 'R');
    this.elCockpitFrame.classList.toggle('hidden', !isDrive || this.simCam !== 'cockpit');
    document.getElementById('ts-showcase-panel')?.classList.toggle('hidden', m !== 'showcase');
    document.getElementById('ts-explode-card')?.classList.toggle('hidden', m !== 'exploded');

    this.depot.staticGroup.visible = isDrive;
    this.depot.levelGroup.visible = isDrive;
    this.depot.guideGroup.visible = isDrive && this.gear === 'R';
    this.studioGroup.visible = !isDrive;
    this.scene.fog = isDrive ? this.fog : null;
    this.orbit.enabled = !isDrive;

    const explodeSlider = document.getElementById('ts-explode-slider') as HTMLInputElement | null;
    this.truck.setExplodeTarget(m === 'exploded' && explodeSlider ? Number(explodeSlider.value) / 100 : 0);
    this.truck.setXRayMode(m === 'xray', 'glass');
    this.truck.setHeadlightsEnabled(isDrive && this.headlightsOn, this.weather === 'night' ? 1.85 : 0.95);

    if (!isDrive) {
      this.scene.background = new THREE.Color(0xdce3ec);
      this.sunLight.color.setHex(0xffffff);
      this.sunLight.intensity = 1.8;
      this.truck.root.position.set(0, 0, 0);
      this.truck.root.rotation.set(0, Math.PI * 0.2, 0);
      this.truck.bodyTiltGroup.rotation.set(0, 0, 0);
      this.orbit.target.set(0, 1.5, 0);
      this.camera.position.set(8.6, 4.2, 7.6);
      this.orbit.update();
    } else {
      this.setWeather(this.weather);
      this.truck.root.position.copy(this.truckPos);
      this.truck.root.rotation.set(0, this.truckYaw, 0);
    }
  }

  private renderGarageCustomizers(): void {
    const sw = document.getElementById('ts-swatches');
    if (sw) {
      sw.innerHTML = '';
      for (const liv of LIVERIES) {
        const btn = document.createElement('button');
        btn.className = `sw-btn ${this.save.liveryId === liv.id ? 'active' : ''}`;
        btn.style.background = `linear-gradient(135deg, ${liv.bodyHex} 50%, ${liv.chassisHex} 50%)`;
        btn.title = liv.name;
        btn.addEventListener('click', () => {
          this.save.liveryId = liv.id;
          this.truck.applyLivery(liv);
          this.persist();
          this.renderGarageCustomizers();
        });
        sw.appendChild(btn);
      }
    }

    const kits = document.getElementById('ts-kits');
    if (kits) {
      kits.innerHTML = '';
      for (const v of VEHICLES) {
        const btn = document.createElement('button');
        btn.className = `kit-btn ${this.save.vehicleId === v.id ? 'active' : ''}`;
        btn.textContent = `${v.name} (${v.tag})`;
        btn.addEventListener('click', () => {
          this.save.vehicleId = v.id;
          this.truck.setVehicleModel(v.id);
          this.persist();
          this.renderGarageCustomizers();
        });
        kits.appendChild(btn);
      }
    }
  }

  private openJobsModal(): void {
    const total = Object.values(this.save.stars).reduce((a, b) => a + b, 0);
    document.getElementById('ts-total-stars')!.textContent = `★ ${total}/${TRUCK_SIM_LEVELS.length * 3}`;

    const list = document.getElementById('ts-jobs-list')!;
    list.innerHTML = '';
    for (const lvl of TRUCK_SIM_LEVELS) {
      const st = this.save.stars[lvl.id] || 0;
      const row = document.createElement('div');
      row.className = `job-row ${lvl.id === this.currentLevel.id ? 'active' : ''}`;
      row.innerHTML = `
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:3px">
            <span class="job-code">${lvl.code}</span>
            <strong>${lvl.name}</strong>
            <span style="font-family:var(--mono);font-size:9px;color:#38e8ff">${lvl.difficulty}</span>
            <span style="font-family:var(--mono);font-size:9px;color:#ffb830">• ${lvl.venueLabel}</span>
          </div>
          <div style="font-size:11px;color:#99abc0;margin-bottom:3px">${lvl.briefing}</div>
          <div style="color:#ffd12e;letter-spacing:2px;font-size:12px">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</div>
        </div>
        <button class="ts-pill-btn primary" data-job-id="${lvl.id}">${lvl.id === this.currentLevel.id ? 'RESTART' : 'START'}</button>
      `;
      row.querySelector('button')!.addEventListener('click', () => {
        this.sound.init();
        this.sound.playClick();
        document.getElementById('ts-jobs-modal')!.classList.add('hidden');
        this.loadJob(lvl, true);
      });
      list.appendChild(row);
    }
    document.getElementById('ts-jobs-modal')!.classList.remove('hidden');
  }

  private checkParkingCompletion(): void {
    if (this.jobFinished) return;
    const nextCp = this.depot.getActiveCheckpoint();
    if (nextCp) {
      this.toast(`COMPLETE "${nextCp.def.label}" FIRST!`, true);
      return;
    }
    if (this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled) {
      this.toast('REVERSE & HITCH THE 40FT TRAILER FIRST!', true);
      return;
    }
    if (!this.bayAligned) return;

    this.jobFinished = true;
    this.sound.playDeliveryFanfare();
    this.particles.emitCelebrationBurst(this.truckPos);

    const underPar = this.jobTimer <= this.currentLevel.parTime;
    const cleanRun = this.precisionScore >= 85;
    const stars = 1 + (underPar ? 1 : 0) + (cleanRun ? 1 : 0);
    const reward = this.currentLevel.reward + (stars === 3 ? 60 : 0);

    this.save.credits += reward;
    this.save.stars[this.currentLevel.id] = Math.max(this.save.stars[this.currentLevel.id] || 0, stars);
    this.persist();
    this.elCredits.textContent = String(this.save.credits);

    document.getElementById('win-title')!.textContent = `${this.currentLevel.code}: ${this.currentLevel.name.toUpperCase()}`;
    document.getElementById('win-stars')!.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('win-details')!.innerHTML = `
      ⏱ Time: <b>${this.jobTimer.toFixed(1)}s</b> (Par ${this.currentLevel.parTime}s)<br/>
      🎯 Precision: <b>${Math.round(this.precisionScore)}%</b> (Cones Hit: ${this.conesHit})<br/>
      💰 Payout: <b style="color:#38e8ff">+${reward} ₡</b>
    `;
    document.getElementById('ts-win-modal')!.classList.remove('hidden');
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      this.sound.init();
      this.keys[e.code] = true;
      if (e.code === 'KeyE') this.shiftGearStep(1);
      else if (e.code === 'KeyQ') this.shiftGearStep(-1);
      else if (e.code === 'Space') {
        e.preventDefault();
        this.handbrake = !this.handbrake;
        this.elHandbrakeBtn.classList.toggle('active', this.handbrake);
        this.sound.playGearShift();
        if (this.handbrake && this.bayAligned) this.checkParkingCompletion();
      } else if (e.code === 'KeyB') {
        this.sound.playAirHorn();
        this.depot.yieldNearbyTraffic(this.truckPos);
        this.toast('📯 HONK! NEARBY TRAFFIC YIELDING');
      } else if (e.code === 'KeyH') {
        this.toggleHeadlights();
      } else if (e.code === 'KeyI') {
        this.toggleEngine();
      } else if (e.code === 'KeyU') {
        this.toggleWipers();
      } else if (e.code === 'KeyZ') {
        this.leftSignal = !this.leftSignal;
        if (this.leftSignal) { this.rightSignal = false; this.hazards = false; }
        this.syncSwitchButtons();
      } else if (e.code === 'KeyV') {
        this.rightSignal = !this.rightSignal;
        if (this.rightSignal) { this.leftSignal = false; this.hazards = false; }
        this.syncSwitchButtons();
      } else if (e.code === 'KeyX') {
        this.hazards = !this.hazards;
        this.leftSignal = false;
        this.rightSignal = false;
        this.syncSwitchButtons();
      } else if (e.code === 'KeyC') {
        this.cycleCamera();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    document.querySelectorAll<HTMLButtonElement>('.ts-mode-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.sound.init();
        this.sound.playClick();
        this.setViewMode(b.dataset.mode as ViewMode);
      });
    });

    document.querySelectorAll<HTMLButtonElement>('.gear-btn').forEach((b) => {
      b.addEventListener('click', () => {
        this.sound.init();
        this.setGear(b.dataset.gear as Gear);
      });
    });

    document.getElementById('sw-engine')?.addEventListener('click', () => { this.sound.init(); this.toggleEngine(); });
    document.getElementById('sw-wipers')?.addEventListener('click', () => { this.sound.init(); this.toggleWipers(); });
    document.getElementById('sw-left')?.addEventListener('click', () => {
      this.sound.init();
      this.leftSignal = !this.leftSignal;
      if (this.leftSignal) { this.rightSignal = false; this.hazards = false; }
      this.syncSwitchButtons();
    });
    document.getElementById('sw-right')?.addEventListener('click', () => {
      this.sound.init();
      this.rightSignal = !this.rightSignal;
      if (this.rightSignal) { this.leftSignal = false; this.hazards = false; }
      this.syncSwitchButtons();
    });
    document.getElementById('sw-hazard')?.addEventListener('click', () => {
      this.sound.init();
      this.hazards = !this.hazards;
      this.leftSignal = false;
      this.rightSignal = false;
      this.syncSwitchButtons();
    });
    document.getElementById('sw-lights')?.addEventListener('click', () => { this.sound.init(); this.toggleHeadlights(); });
    document.getElementById('sw-horn')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playAirHorn();
      this.depot.yieldNearbyTraffic(this.truckPos);
      this.toast('📯 HONK • TRAFFIC YIELDING');
    });

    this.elHandbrakeBtn.addEventListener('click', () => {
      this.sound.init();
      this.handbrake = !this.handbrake;
      this.elHandbrakeBtn.classList.toggle('active', this.handbrake);
      this.sound.playGearShift();
      if (this.handbrake && this.bayAligned) this.checkParkingCompletion();
    });

    document.getElementById('ts-btn-jobs')!.addEventListener('click', () => { this.sound.init(); this.openJobsModal(); });
    document.getElementById('ts-prev-job')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      const idx = TRUCK_SIM_LEVELS.findIndex((l) => l.id === this.currentLevel.id);
      const prev = TRUCK_SIM_LEVELS[(idx - 1 + TRUCK_SIM_LEVELS.length) % TRUCK_SIM_LEVELS.length];
      this.loadJob(prev, true);
    });
    document.getElementById('ts-next-job')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      const idx = TRUCK_SIM_LEVELS.findIndex((l) => l.id === this.currentLevel.id);
      const next = TRUCK_SIM_LEVELS[(idx + 1) % TRUCK_SIM_LEVELS.length];
      this.loadJob(next, true);
    });
    document.getElementById('ts-restart-job')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.loadJob(this.currentLevel, true);
    });
    document.getElementById('ts-close-jobs')!.addEventListener('click', () => {
      document.getElementById('ts-jobs-modal')!.classList.add('hidden');
    });
    document.getElementById('ts-btn-cam')!.addEventListener('click', () => { this.sound.init(); this.cycleCamera(); });

    const tsSettings = document.getElementById('ts-settings-modal') as HTMLDialogElement | null;
    const openTsSettings = () => {
      if (!tsSettings) return;
      if (typeof tsSettings.showModal === 'function') {
        if (!tsSettings.open) tsSettings.showModal();
      } else {
        tsSettings.setAttribute('open', '');
      }
    };
    const closeTsSettings = () => {
      if (!tsSettings) return;
      if (typeof tsSettings.close === 'function') {
        if (tsSettings.open) tsSettings.close();
      } else {
        tsSettings.removeAttribute('open');
      }
    };
    document.getElementById('ts-btn-settings')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      openTsSettings();
    });
    document.getElementById('ts-close-settings')?.addEventListener('click', () => {
      this.sound.playClick();
      closeTsSettings();
    });
    if (tsSettings && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e: PointerEvent) => {
        const r = tsSettings.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      tsSettings.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      tsSettings.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) closeTsSettings(); });
    }
    document.getElementById('ts-btn-weather')!.addEventListener('click', () => {
      this.sound.init();
      const order: SimWeather[] = ['day', 'sunset', 'night', 'snow'];
      const next = order[(order.indexOf(this.weather) + 1) % order.length];
      this.setWeather(next);
      this.toast(`WEATHER: ${next.toUpperCase()}`);
    });

    document.getElementById('btn-next-job')!.addEventListener('click', () => {
      const idx = TRUCK_SIM_LEVELS.findIndex((l) => l.id === this.currentLevel.id);
      const next = TRUCK_SIM_LEVELS[(idx + 1) % TRUCK_SIM_LEVELS.length];
      this.loadJob(next, true);
    });
    document.getElementById('btn-replay-job')!.addEventListener('click', () => {
      this.loadJob(this.currentLevel, true);
    });

    const slider = document.getElementById('ts-explode-slider') as HTMLInputElement | null;
    slider?.addEventListener('input', () => {
      const pct = document.getElementById('ts-explode-pct');
      if (pct) pct.textContent = `${slider.value}%`;
      if (this.viewMode === 'exploded') this.truck.setExplodeTarget(Number(slider.value) / 100);
    });

    const bindHold = (id: string, key: keyof typeof this.uiInput) => {
      const el = document.getElementById(id)!;
      const on = (e: Event) => { e.preventDefault(); this.sound.init(); this.uiInput[key] = true; };
      const off = (e: Event) => { e.preventDefault(); this.uiInput[key] = false; };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindHold('pedal-gas', 'gas');
    bindHold('pedal-brake', 'brake');
    bindHold('btn-steer-l', 'left');
    bindHold('btn-steer-r', 'right');
  }

  private toggleEngine(): void {
    this.engineRunning = !this.engineRunning;
    document.getElementById('sw-engine')?.classList.toggle('active', this.engineRunning);
    if (this.engineRunning) {
      this.sound.playEngineStart();
      this.toast('⏻ DIESEL ENGINE STARTED');
    } else {
      this.toast('⏻ ENGINE SHUT OFF', true);
    }
  }

  private toggleWipers(): void {
    this.wipersOn = !this.wipersOn;
    document.getElementById('sw-wipers')?.classList.toggle('active', this.wipersOn);
    this.toast(this.wipersOn ? 'WINDSHIELD WIPERS: ON' : 'WINDSHIELD WIPERS: OFF');
  }

  private toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    document.getElementById('sw-lights')?.classList.toggle('active', this.headlightsOn);
    this.truck.setHeadlightsEnabled(this.viewMode === 'drive' && this.headlightsOn, this.weather === 'night' ? 1.85 : 0.95);
    this.toast(this.headlightsOn ? 'HEADLIGHTS: ON' : 'HEADLIGHTS: OFF');
  }

  private syncSwitchButtons(): void {
    document.getElementById('sw-left')?.classList.toggle('active', this.leftSignal);
    document.getElementById('sw-right')?.classList.toggle('active', this.rightSignal);
    document.getElementById('sw-hazard')?.classList.toggle('active', this.hazards);
  }

  private cycleCamera(): void {
    const order: SimCam[] = ['chase', 'cockpit', 'reverse', 'topdown'];
    this.simCam = order[(order.indexOf(this.simCam) + 1) % order.length];
    const labels: Record<SimCam, string> = {
      chase: 'CHASE',
      cockpit: 'COCKPIT',
      reverse: 'REVERSE',
      topdown: 'PARKING'
    };
    document.getElementById('ts-cam-lbl')!.textContent = labels[this.simCam];
    this.elCockpitFrame.classList.toggle('hidden', this.viewMode !== 'drive' || this.simCam !== 'cockpit');
    this.toast(`CAMERA: ${labels[this.simCam]}`);
  }

  private toLocalBox(dx: number, dz: number, yaw: number): [number, number] {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return [dx * cos - dz * sin, dx * sin + dz * cos];
  }

  /**
   * Exact Circle-vs-Oriented-Box Minimum Translation Vector (MTV) solver.
   * Returns outward world-space push vector so the truck glides smoothly along walls/obstacles
   * and can NEVER get stuck inside any barrier, vehicle, or curb!
   */
  private resolveCircleVsObb(
    cx: number,
    cz: number,
    radius: number,
    ox: number,
    oz: number,
    ow: number,
    ol: number,
    oyaw: number
  ): { hit: boolean; pushX: number; pushZ: number; nx: number; nz: number } {
    const cos = Math.cos(oyaw);
    const sin = Math.sin(oyaw);
    const dx = cx - ox;
    const dz = cz - oz;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    const hw = ow * 0.5;
    const hl = ol * 0.5;
    const clampedX = THREE.MathUtils.clamp(lx, -hw, hw);
    const clampedZ = THREE.MathUtils.clamp(lz, -hl, hl);
    const diffX = lx - clampedX;
    const diffZ = lz - clampedZ;
    const distSq = diffX * diffX + diffZ * diffZ;

    if (distSq >= radius * radius) {
      return { hit: false, pushX: 0, pushZ: 0, nx: 0, nz: 0 };
    }

    let lnx = 0;
    let lnz = 0;
    let pen = 0;
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      lnx = diffX / dist;
      lnz = diffZ / dist;
      pen = radius - dist;
    } else {
      // Circle center is inside the box — push out through nearest face
      const penX = hw - Math.abs(lx);
      const penZ = hl - Math.abs(lz);
      if (penX < penZ) {
        lnx = lx >= 0 ? 1 : -1;
        pen = penX + radius;
      } else {
        lnz = lz >= 0 ? 1 : -1;
        pen = penZ + radius;
      }
    }

    // Rotate local normal back to world space (inverse of toLocalBox)
    const wnx = lnx * cos + lnz * sin;
    const wnz = -lnx * sin + lnz * cos;
    return {
      hit: true,
      pushX: wnx * (pen + 0.008),
      pushZ: wnz * (pen + 0.008),
      nx: wnx,
      nz: wnz
    };
  }

  private updateSimulator(dt: number): void {
    if (this.impactCooldown > 0) this.impactCooldown -= dt;

    const gas = Boolean(this.keys['KeyW'] || this.keys['ArrowUp'] || this.uiInput.gas);
    const brake = Boolean(this.keys['KeyS'] || this.keys['ArrowDown'] || this.uiInput.brake);
    const left = Boolean(this.keys['KeyA'] || this.keys['ArrowLeft'] || this.uiInput.left);
    const right = Boolean(this.keys['KeyD'] || this.keys['ArrowRight'] || this.uiInput.right);

    this.elPedalGas.classList.toggle('pressed', gas);
    this.elPedalBrake.classList.toggle('pressed', brake);

    if ((gas || brake) && !this.jobFinished) this.jobStarted = true;
    if (this.jobStarted && !this.jobFinished) this.jobTimer += dt;

    // Silky-Smooth Speed-Sensitive Hydraulic 6×6 Steering (responsive & effortless!)
    const steerIn = (left ? 1 : 0) - (right ? 1 : 0);
    const maxSteer = 0.62;
    if (steerIn !== 0) {
      this.steerAngle = THREE.MathUtils.clamp(this.steerAngle + steerIn * dt * 2.45, -maxSteer, maxSteer);
    } else {
      const centerAlpha = 1 - Math.exp(-5.8 * dt);
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, centerAlpha);
      if (Math.abs(this.steerAngle) < 0.004) this.steerAngle = 0;
    }
    this.elWheelSvg.style.transform = `rotate(${-(this.steerAngle / maxSteer) * 420}deg)`;

    const snowSlip = this.weather === 'snow' ? 0.72 : 1.0;
    const brakeForce = (this.handbrake || this.gear === 'P' ? 28 : brake ? 20 : 0) * snowSlip;

    this.prevSpeed = this.speed;
    if (this.handbrake || this.gear === 'P' || !this.engineRunning) {
      const stopAlpha = 1 - Math.exp(-(this.engineRunning ? 11 : 2.8) * snowSlip * dt);
      this.speed = THREE.MathUtils.lerp(this.speed, 0, stopAlpha);
      if (Math.abs(this.speed) < 0.04) this.speed = 0;
    } else if (brake) {
      if (Math.abs(this.speed) > 0.12) {
        this.speed -= Math.sign(this.speed) * brakeForce * dt;
        if (Math.abs(this.speed) < 0.22) this.speed = 0;
      } else {
        this.speed = 0;
      }
    } else if (gas) {
      if (this.gear === 'D') {
        const accelRate = 8.4 * (1 - Math.max(0, this.speed / 22) * 0.35);
        this.speed = Math.min(15.0, this.speed + accelRate * dt);
      } else if (this.gear === 'R') {
        this.speed = Math.max(-7.6, this.speed - 6.8 * dt);
      }
    } else {
      const coastDecay = Math.exp(-1.35 * snowSlip * dt);
      this.speed *= coastDecay;
      if (Math.abs(this.speed) < 0.03) this.speed = 0;
    }

    const accel = (this.speed - this.prevSpeed) / Math.max(0.016, dt);
    const targetPitch = THREE.MathUtils.clamp(-accel * 0.0075, -0.065, 0.065);
    const targetRoll = THREE.MathUtils.clamp(this.steerAngle * this.speed * 0.012, -0.075, 0.075);
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, targetPitch, 1 - Math.exp(-8.5 * dt));
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, targetRoll, 1 - Math.exp(-7.5 * dt));

    this.wheelCompressions[0] = THREE.MathUtils.clamp(-this.bodyPitch * 1.8, -0.18, 0.18);
    this.wheelCompressions[1] = this.wheelCompressions[0];
    this.wheelCompressions[4] = THREE.MathUtils.clamp(this.bodyPitch * 1.8, -0.18, 0.18);
    this.wheelCompressions[5] = this.wheelCompressions[4];

    const wheelbase = 4.0;
    if (Math.abs(this.speed) > 0.03) {
      const angularVel = (this.speed / wheelbase) * Math.tan(this.steerAngle);
      this.truckYaw += angularVel * dt;
    }

    const fwdX = Math.sin(this.truckYaw);
    const fwdZ = Math.cos(this.truckYaw);
    const rightX = Math.cos(this.truckYaw);
    const rightZ = -Math.sin(this.truckYaw);

    let nextX = THREE.MathUtils.clamp(this.truckPos.x + fwdX * this.speed * dt, -45, 45);
    let nextZ = THREE.MathUtils.clamp(this.truckPos.z + fwdZ * this.speed * dt, -45, 45);

    // 1. Smooth Axis-Sliding Deck Guardrail Check (prevents falling off ramps/ferry WITHOUT ever locking!)
    let groundInfo = this.depot.getGroundInfo(nextX, nextZ, this.truckPos.y);
    let collided = false;
    let collisionMsg = '⚠ SCRAPED OBSTACLE (-10% PRECISION)';

    const isInvalidEdge = (x: number, z: number, g: { y: number; onSurface: boolean }): boolean => {
      if (this.currentLevel.venue === 'ferry_ship' && x > -1.2 && !g.onSurface) return true;
      if (this.truckPos.y > 1.2 && g.y < this.truckPos.y - 1.25) return true;
      return false;
    };

    if (isInvalidEdge(nextX, nextZ, groundInfo)) {
      // Try sliding cleanly along X-only or Z-only so grazing a ramp railing NEVER freezes the truck!
      const gxOnly = this.depot.getGroundInfo(nextX, this.truckPos.z, this.truckPos.y);
      const gzOnly = this.depot.getGroundInfo(this.truckPos.x, nextZ, this.truckPos.y);
      if (!isInvalidEdge(nextX, this.truckPos.z, gxOnly)) {
        nextZ = this.truckPos.z;
        groundInfo = gxOnly;
      } else if (!isInvalidEdge(this.truckPos.x, nextZ, gzOnly)) {
        nextX = this.truckPos.x;
        groundInfo = gzOnly;
      } else {
        nextX = this.truckPos.x;
        nextZ = this.truckPos.z;
        groundInfo = this.depot.getGroundInfo(nextX, nextZ, this.truckPos.y);
        this.speed *= 0.4;
      }
      collided = true;
      collisionMsg = '⚠ GUARDRAIL • STAY ON RAMP / DECK';
    }

    // 2. Smooth 3-Circle Rotating Truck Hull vs All Solid Boxes (MTV Sliding Resolution — ZERO Sticking!)
    const hullOffsets = [-1.7, 0, 1.7];
    const hullRadius = 1.15;
    let totalPushX = 0;
    let totalPushZ = 0;
    let hitNormalX = 0;
    let hitNormalZ = 0;

    const testObb = (ox: number, oz: number, ow: number, ol: number, oyaw: number, msg: string) => {
      for (const off of hullOffsets) {
        const cx = nextX + totalPushX + fwdX * off;
        const cz = nextZ + totalPushZ + fwdZ * off;
        const res = this.resolveCircleVsObb(cx, cz, hullRadius, ox, oz, ow, ol, oyaw);
        if (res.hit) {
          totalPushX += res.pushX;
          totalPushZ += res.pushZ;
          hitNormalX += res.nx;
          hitNormalZ += res.nz;
          collided = true;
          collisionMsg = msg;
        }
      }
    };

    // Static obstacles (height-aware! Uses true smooth Circle-vs-Circle for Roundabout Fountain!)
    for (const ob of this.depot.obstacles) {
      if (Math.abs((ob.box.y ?? 0) - groundInfo.y) > 2.8) continue;
      if (ob.box.kind === 'fountain') {
        const fRad = ob.box.w * 0.52;
        for (const off of hullOffsets) {
          const cx = nextX + totalPushX + fwdX * off;
          const cz = nextZ + totalPushZ + fwdZ * off;
          const dx = cx - ob.box.x;
          const dz = cz - ob.box.z;
          const dist = Math.hypot(dx, dz);
          const minDist = fRad + hullRadius;
          if (dist < minDist) {
            const inv = dist > 1e-4 ? 1 / dist : 1;
            const nx = dist > 1e-4 ? dx * inv : 1;
            const nz = dist > 1e-4 ? dz * inv : 0;
            const pen = minDist - dist + 0.01;
            totalPushX += nx * pen;
            totalPushZ += nz * pen;
            hitNormalX += nx;
            hitNormalZ += nz;
            collided = true;
            collisionMsg = '⚠ SCRAPED ROUNDABOUT CURB (-10%)';
          }
        }
      } else {
        testObb(ob.box.x, ob.box.z, ob.box.w, ob.box.l, ob.box.yaw ?? 0, '⚠ SCRAPED OBSTACLE (-10% PRECISION)');
      }
    }

    // Closed Automated Boom Gate (JOB-03)
    if (this.depot.boomGate && this.depot.boomGate.openAmount < 0.65) {
      const bg = this.depot.boomGate.def;
      testObb(bg.x, bg.z, bg.w, 0.8, bg.yaw ?? 0, '🚧 GATE CLOSED! STOP ON WEIGHBRIDGE FIRST');
    }

    // Live Moving Traffic Vehicles
    for (const tr of this.depot.movingTraffic) {
      if (Math.abs(tr.y - groundInfo.y) > 2.8) continue;
      testObb(tr.x, tr.z, tr.w, tr.l, tr.yaw, '🚨 GRAZED TRAFFIC • USE HORN [B]!');
    }

    // Uncoupled Hitchable Trailer Body (rear section only so coupler pin stays freely reachable!)
    if (this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled) {
      const ht = this.depot.hitchTrailer;
      // Shift collision box slightly back by 0.8m away from front coupler pin
      const backX = ht.x - Math.sin(ht.yaw) * 0.8;
      const backZ = ht.z - Math.cos(ht.yaw) * 0.8;
      testObb(backX, backZ, ht.def.width, ht.def.length - 1.4, ht.yaw, '⚠ BACK UP SLOWLY TO CYAN COUPLER');
    }

    // Apply smooth outward sliding resolution!
    nextX = THREE.MathUtils.clamp(nextX + totalPushX, -45, 45);
    nextZ = THREE.MathUtils.clamp(nextZ + totalPushZ, -45, 45);
    this.truckPos.x = nextX;
    this.truckPos.z = nextZ;

    // Smooth elevation & slope pitch/roll following
    const finalGround = this.depot.getGroundInfo(this.truckPos.x, this.truckPos.z, this.truckPos.y);
    this.truckPos.y = THREE.MathUtils.lerp(this.truckPos.y, finalGround.y, 1 - Math.exp(-15 * dt));
    const desiredTerrPitch = -(finalGround.slopeX * fwdX + finalGround.slopeZ * fwdZ);
    const desiredTerrRoll = finalGround.slopeX * rightX + finalGround.slopeZ * rightZ;
    this.terrainPitch = THREE.MathUtils.lerp(this.terrainPitch, desiredTerrPitch, 1 - Math.exp(-9 * dt));
    this.terrainRoll = THREE.MathUtils.lerp(this.terrainRoll, desiredTerrRoll, 1 - Math.exp(-9 * dt));

    if (collided) {
      // True Tangential Sliding Physics: keep speed along the wall tangent and gently deflect nose
      // so the truck smoothly glides along barriers/curbs and NEVER gets pinned at 1 km/h!
      const nLen = Math.hypot(hitNormalX, hitNormalZ);
      if (nLen > 1e-4) {
        const wnx = hitNormalX / nLen;
        const wnz = hitNormalZ / nLen;
        const signSpd = this.speed >= 0 ? 1 : -1;
        const dirX = fwdX * signSpd;
        const dirZ = fwdZ * signSpd;
        const intoCos = -(dirX * wnx + dirZ * wnz); // 0 = parallel graze, 1 = dead head-on

        if (intoCos > 0) {
          // Only damp the head-on component gently (frame-rate independent!), preserving tangential glide!
          const dampRate = 1.8 + intoCos * 4.2;
          const tangentFloor = gas ? Math.max(3.6, Math.abs(this.speed) * (1 - intoCos * 0.45)) : 0;
          const damped = Math.abs(this.speed) * Math.exp(-dampRate * dt);
          this.speed = signSpd * Math.max(damped, Math.min(Math.abs(this.speed), tangentFloor));

          // Subtle bumper deflection along wall tangent + full steering authority to peel off cleanly!
          const cross = dirX * wnz - dirZ * wnx; // determines which side wall is on
          const deflectDir = cross >= 0 ? 1 : -1;
          this.truckYaw += deflectDir * signSpd * intoCos * 1.15 * dt;
        }
        // Always guarantee responsive peel-off steering when holding Gas + Left/Right against a barrier!
        if (gas && steerIn !== 0 && Math.abs(this.speed) < 5.5) {
          const gearSign = this.gear === 'R' ? -1 : 1;
          this.truckYaw += steerIn * gearSign * 1.55 * dt;
          if (Math.abs(this.speed) < 3.5) {
            this.speed = gearSign * 3.5;
          }
        }
      }
      if (this.impactCooldown <= 0 && Math.abs(this.prevSpeed) > 1.8) {
        this.impactCooldown = 0.9;
        this.precisionScore = Math.max(0, this.precisionScore - 10);
        this.sound.playImpact();
        this.toast(collisionMsg, true);
      }
    }

    // 6. Articulated Hitchable 40ft Trailer Coupling & Towing Physics (JOB-12 BOSS!)
    if (this.depot.hitchTrailer) {
      const ht = this.depot.hitchTrailer;
      const hitchDist = ht.def.length * 0.5 + 1.55;
      const rearX = this.truckPos.x - fwdX * 3.15;
      const rearZ = this.truckPos.z - fwdZ * 3.15;

      if (!ht.coupled) {
        const pinX = ht.x + Math.sin(ht.yaw) * hitchDist;
        const pinZ = ht.z + Math.cos(ht.yaw) * hitchDist;
        const distToPin = Math.hypot(rearX - pinX, rearZ - pinZ);
        const yawDiff = Math.abs(wrapAngle(this.truckYaw - ht.yaw));
        if (distToPin < 2.6 && yawDiff < 0.7) {
          ht.coupled = true;
          this.sound.playDeliveryFanfare();
          this.toast('🔗 40FT TRAILER COUPLED! SHIFT TO [D] & HAUL TO MASTER DOCK!');
        }
      } else {
        const dx = rearX - ht.x;
        const dz = rearZ - ht.z;
        if (Math.hypot(dx, dz) > 0.05) {
          const rawYaw = Math.atan2(dx, dz);
          const rel = THREE.MathUtils.clamp(wrapAngle(rawYaw - this.truckYaw), -1.15, 1.15);
          ht.yaw = this.truckYaw + rel;
          ht.x = rearX - Math.sin(ht.yaw) * hitchDist;
          ht.z = rearZ - Math.cos(ht.yaw) * hitchDist;
          const trailerGround = this.depot.getGroundInfo(ht.x, ht.z, this.truckPos.y + 1.0);
          const trailerY = trailerGround.onSurface ? trailerGround.y : this.truckPos.y;
          ht.group.position.set(ht.x, trailerY, ht.z);
          ht.group.rotation.y = ht.yaw;
        }
      }
    }

    // 7. Realistic Knockable Poles (Streetlamps, Signal Posts, Runway Lights topple cleanly when hit!)
    for (const kp of this.depot.knockables) {
      if (kp.knocked) continue;
      if (Math.abs(kp.baseY - this.truckPos.y) > 2.2) continue;
      for (const off of hullOffsets) {
        const cx = this.truckPos.x + fwdX * off;
        const cz = this.truckPos.z + fwdZ * off;
        const dist = Math.hypot(kp.x - cx, kp.z - cz);
        if (dist < hullRadius + kp.radius + 0.1) {
          kp.knocked = true;
          kp.fallYaw = Math.atan2(kp.x - cx, kp.z - cz);
          kp.fallVel = Math.max(2.8, Math.abs(this.speed) * 0.72);
          this.speed *= 0.92; // Subtle realistic heavy-truck bump, zero sticking!
          this.precisionScore = Math.max(0, this.precisionScore - 8);
          this.sound.playImpact();
          // Metallic spark burst at snapped pole base!
          for (let s = 0; s < 6; s++) {
            this.particles.emitPuff(
              new THREE.Vector3(kp.x, kp.baseY + 0.65, kp.z),
              new THREE.Vector3((Math.random() - 0.5) * 5, 2.2 + Math.random() * 2.5, (Math.random() - 0.5) * 5),
              0xffb830,
              0.42,
              0.22,
              0.55,
              8.0,
              1.0
            );
          }
          this.toast('💥 KNOCKED OVER POLE (-8% PRECISION)', true);
          break;
        }
      }
    }

    // 8. Realistic Tumble-Away Traffic Cones (0% truck speed loss — NEVER blocks or sticks!)
    for (const cone of this.depot.cones) {
      if (cone.hit) continue;
      if (Math.abs(cone.baseY - this.truckPos.y) > 2.0) continue;
      for (const off of hullOffsets) {
        const cx = this.truckPos.x + fwdX * off;
        const cz = this.truckPos.z + fwdZ * off;
        const dx = cone.pos.x - cx;
        const dz = cone.pos.z - cz;
        const dist = Math.hypot(dx, dz);
        if (dist < hullRadius + 0.35) {
          cone.hit = true;
          const inv = dist > 0.01 ? 1 / dist : 1;
          const kickSpd = 5.5 + Math.abs(this.speed) * 0.75;
          cone.vel.set(dx * inv * kickSpd + fwdX * this.speed * 0.45, 3.8 + Math.random() * 1.4, dz * inv * kickSpd + fwdZ * this.speed * 0.45);
          cone.rotVel.set(9 + Math.random() * 4, 3, 9 + Math.random() * 4);
          this.conesHit += 1;
          this.precisionScore = Math.max(0, this.precisionScore - 5);
          this.sound.playImpact();
          this.toast('⚠ CONE KNOCKED (-5%)', true);
          break;
        }
      }
    }

    // 8. Ordered Interactive Checkpoints (Weighbridge / Fuel / Truck Wash / Loading / Waypoints!)
    const needsTrailerFirst = Boolean(this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled);
    const activeCp = needsTrailerFirst ? null : this.depot.getActiveCheckpoint();
    let activeHoldLabel = '';
    if (activeCp) {
      const cp = activeCp.def;
      const d = Math.hypot(this.truckPos.x - cp.x, this.truckPos.z - cp.z);
      const dy = Math.abs((cp.y ?? 0) - this.truckPos.y);
      const holdReq = cp.holdSeconds ?? 0;

      if (d < cp.radius && dy < 2.2) {
        const maxSpd = cp.kind === 'waypoint' ? 99 : cp.kind === 'wash' ? 5.5 : 2.2;
        if (Math.abs(this.speed) <= maxSpd) {
          activeCp.holdProgress += dt;
          if (cp.kind === 'wash' && Math.random() < 0.7) {
            // Sparkling foam water mist puffs in Truck Wash!
            this.particles.emitPuff(
              new THREE.Vector3(this.truckPos.x + (Math.random() - 0.5) * 3.2, 1.8 + Math.random() * 1.4, this.truckPos.z),
              new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.4, (Math.random() - 0.5) * 1.5),
              0xbef4ff,
              0.7,
              0.4,
              1.1,
              -0.5,
              1.8
            );
          }
          if (holdReq > 0) {
            const pct = Math.min(100, Math.round((activeCp.holdProgress / holdReq) * 100));
            activeHoldLabel =
              cp.kind === 'weighbridge'
                ? `⚖ WEIGHING 18.4 TONS... ${pct}%`
                : cp.kind === 'fuel'
                ? `⛽ REFUELING DIESEL... ${pct}%`
                : cp.kind === 'loading'
                ? `📦 LOADING CARGO... ${pct}%`
                : `🚿 WASHING TRUCK... ${pct}%`;
          }
          if (activeCp.holdProgress >= holdReq) {
            const idx = this.depot.checkpoints.indexOf(activeCp);
            activeCp.completed = true;
            this.sound.playDeliveryFanfare();
            if (this.depot.boomGate && this.depot.boomGate.def.opensAfterCheckpointIndex === idx) {
              this.depot.boomGate.isOpen = true;
              this.toast('✅ CLEARED • BOOM GATE OPENING!');
            } else if (cp.kind === 'fuel') {
              this.toast('⛽ FUEL 100% FULL • PROCEED TO NEXT STAGE!');
            } else if (cp.kind === 'loading') {
              this.toast('📦 CARGO LOADED • PROCEED TO DUMP BAY!');
            } else if (cp.kind === 'wash') {
              this.toast('🚿 TRUCK SPARKLING CLEAN • REVERSE INTO NIGHT BERTH!');
            } else {
              this.toast(`✅ ${cp.label} CLEARED!`);
            }
          }
        } else if (holdReq > 0) {
          activeHoldLabel = `SLOW DOWN INSIDE ${cp.label}`;
        }
      }
    }

    // 9. Precision Target Bay Alignment (supports elevation y & Articulated Trailer!)
    const bay = this.currentLevel.targetBay;
    const bayY = bay.y ?? 0;
    const allCheckpointsDone = this.depot.areAllCheckpointsDone();
    const trailerReady = !this.depot.hitchTrailer || this.depot.hitchTrailer.coupled;

    let checkX = this.truckPos.x;
    let checkZ = this.truckPos.z;
    let tolZ = 1.75;
    if (this.depot.hitchTrailer && this.depot.hitchTrailer.coupled) {
      checkX = (this.truckPos.x + this.depot.hitchTrailer.x) * 0.5;
      checkZ = (this.truckPos.z + this.depot.hitchTrailer.z) * 0.5;
      tolZ = 3.2;
    }

    const [relX, relZ] = this.toLocalBox(checkX - bay.x, checkZ - bay.z, bay.yaw);
    const yawErr = Math.abs(wrapAngle(this.truckYaw - bay.yaw));
    const alignedAngle = bay.requireReverse ? yawErr < 0.28 : yawErr < 0.28 || Math.abs(yawErr - Math.PI) < 0.28;
    const insideBay =
      Math.abs(relX) < 1.3 && Math.abs(relZ) < tolZ && Math.abs(this.truckPos.y - bayY) < 1.2 && alignedAngle;
    this.bayAligned = insideBay && allCheckpointsDone && trailerReady;
    this.depot.setBayAlignedVisual(this.bayAligned);

    // Update Align Banner & Distance
    const nextGoal = this.depot.getActiveCheckpoint();
    let goalX = bay.x;
    let goalZ = bay.z;
    if (this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled) {
      const ht = this.depot.hitchTrailer;
      goalX = ht.x + Math.sin(ht.yaw) * (ht.def.length * 0.5 + 1.55);
      goalZ = ht.z + Math.cos(ht.yaw) * (ht.def.length * 0.5 + 1.55);
    } else if (nextGoal) {
      goalX = nextGoal.def.x;
      goalZ = nextGoal.def.z;
    }
    const dist = Math.round(Math.hypot(this.truckPos.x - goalX, this.truckPos.z - goalZ));
    this.elDist.textContent = `${dist}m`;
    this.elAlt.textContent = `${this.truckPos.y.toFixed(1)}m`;
    this.elTime.textContent = `${this.jobTimer.toFixed(1)}s`;
    this.elPrecision.textContent = `${Math.round(this.precisionScore)}%`;
    this.depot.updateRouteArrow(this.truckPos, goalX, goalZ, this.bayAligned, this.elapsed);
    this.gpsRedrawTimer += dt;
    if (this.gpsRedrawTimer >= 0.05 && this.gear !== 'R') {
      this.gpsRedrawTimer = 0;
      this.renderGpsRadar(goalX, goalZ);
    }

    this.elAlignBanner.classList.toggle('aligned', this.bayAligned);
    if (activeHoldLabel) {
      this.elAlignBanner.textContent = activeHoldLabel;
    } else if (this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled) {
      this.elAlignBanner.textContent = `REVERSE TO CYAN TRAILER COUPLER (${dist}m)`;
    } else if (nextGoal) {
      this.elAlignBanner.textContent = `NEXT: ${nextGoal.def.label} (${dist}m)`;
    } else if (this.bayAligned) {
      this.elAlignBanner.textContent = '✅ ALIGNED! SHIFT TO [P] PARK OR PRESS [SPACE]!';
    } else if (Math.abs(relX) < 2.6 && Math.abs(relZ) < tolZ + 2.0 && Math.abs(this.truckPos.y - bayY) < 1.2) {
      this.elAlignBanner.textContent = 'ALMOST THERE — STRAIGHTEN WHEELS INSIDE BAY';
    } else {
      this.elAlignBanner.textContent = bay.requireReverse ? `REVERSE INTO ${bay.label}` : `DRIVE INTO ${bay.label}`;
    }

    // Reverse Beep & Indicators
    if (this.gear === 'R' && !this.jobFinished) {
      this.reverseBeepTimer -= dt;
      if (this.reverseBeepTimer <= 0) {
        this.reverseBeepTimer = 0.72;
        this.sound.playReverseBeep();
      }
    }
    const leftOn = this.leftSignal || this.hazards;
    const rightOn = this.rightSignal || this.hazards;
    const blinkPhase = Math.floor(this.elapsed * 2.6) % 2 === 0;
    this.elIndLeft?.classList.toggle('on', leftOn && blinkPhase);
    this.elIndRight?.classList.toggle('on', rightOn && blinkPhase);
    this.elIndBrake?.classList.toggle('on', this.handbrake || this.gear === 'P');
    if (leftOn || rightOn) {
      this.indicatorTickTimer -= dt;
      if (this.indicatorTickTimer <= 0) {
        this.indicatorTickTimer = 0.38;
        this.sound.playIndicatorTick();
      }
    }

    // Ultrasonic Proximity Radar Sensor (Static Obstacles + Moving Traffic + Cones!)
    let minClearance = 99;
    for (const ob of this.depot.obstacles) {
      if (Math.abs((ob.box.y ?? 0) - this.truckPos.y) > 2.8) continue;
      const [localX, localZ] = this.toLocalBox(this.truckPos.x - ob.box.x, this.truckPos.z - ob.box.z, ob.box.yaw ?? 0);
      const lx = Math.abs(localX) - (ob.box.w * 0.5 + 1.35);
      const lz = Math.abs(localZ) - (ob.box.l * 0.5 + 2.5);
      const d = Math.hypot(Math.max(0, lx), Math.max(0, lz));
      if (d < minClearance) minClearance = d;
    }
    for (const tr of this.depot.movingTraffic) {
      if (Math.abs(tr.y - this.truckPos.y) > 2.8) continue;
      const [localX, localZ] = this.toLocalBox(this.truckPos.x - tr.x, this.truckPos.z - tr.z, tr.yaw);
      const lx = Math.abs(localX) - (tr.w * 0.5 + 1.35);
      const lz = Math.abs(localZ) - (tr.l * 0.5 + 2.4);
      const d = Math.hypot(Math.max(0, lx), Math.max(0, lz));
      if (d < minClearance) minClearance = d;
    }
    for (const c of this.depot.cones) {
      if (c.hit || Math.abs(c.baseY - this.truckPos.y) > 2.0) continue;
      const d = Math.max(0, Math.hypot(c.pos.x - this.truckPos.x, c.pos.z - this.truckPos.z) - 2.3);
      if (d < minClearance) minClearance = d;
    }

    this.elRearCamBox.classList.toggle('reverse-active', this.gear === 'R');
    const activeBars = minClearance < 0.9 ? 4 : minClearance < 1.8 ? 3 : minClearance < 3.0 ? 2 : minClearance < 4.5 ? 1 : 0;
    const barClass = activeBars >= 4 ? 'red' : activeBars >= 2 ? 'amber' : 'green';
    this.elProxBars.forEach((b, idx) => {
      b.className = `pbar ${idx < activeBars ? barClass : ''}`;
    });
    this.elProxDistLbl.textContent = minClearance < 5.0 ? `${minClearance.toFixed(1)}m` : 'CLEAR';
    this.elProxDistLbl.style.color = activeBars >= 4 ? '#ff4a32' : activeBars >= 2 ? '#ffb830' : '#22e58b';

    if (activeBars >= 2 && (Math.abs(this.speed) > 0.2 || this.gear === 'R')) {
      this.proxBeepTimer -= dt;
      if (this.proxBeepTimer <= 0) {
        this.proxBeepTimer = Math.max(0.14, 0.55 - activeBars * 0.1);
        this.sound.playProximityBeep(activeBars / 4);
      }
    }

    // Apply Transform, 3D Slope Pitch/Roll, Idle Tremor & Exhaust Puffs!
    const idleVib = this.engineRunning && Math.abs(this.speed) < 0.4 ? Math.sin(this.elapsed * 38) * 0.009 : 0;
    this.truck.root.position.set(this.truckPos.x, this.truckPos.y + idleVib, this.truckPos.z);
    this.truck.root.rotation.set(0, this.truckYaw, 0);
    this.truck.bodyTiltGroup.rotation.set(this.bodyPitch + this.terrainPitch, 0, this.bodyRoll + this.terrainRoll);
    this.truck.setSimulatorLights(this.gear === 'R', leftOn, rightOn, this.elapsed);
    this.truck.updateVisuals(
      dt,
      this.wheelCompressions,
      this.steerAngle,
      (this.speed * dt) / this.truck.wheelRadius,
      false,
      brake || this.handbrake,
      this.elapsed,
      accel,
      this.steerAngle * this.speed * 0.3
    );
    this.depot.updateReverseGuidanceArcs(this.truckPos, this.truckYaw, this.steerAngle, this.gear === 'R');
    this.depot.updateAnimations(dt, this.elapsed, this.truckPos, this.camera.position);

    if (this.engineRunning && Math.random() < (gas ? 0.42 : 0.14)) {
      const exSide = Math.random() < 0.5 ? -0.42 : 0.42;
      this.particles.emitPuff(
        new THREE.Vector3(
          this.truckPos.x + rightX * exSide - fwdX * 3.35,
          this.truckPos.y + 0.95,
          this.truckPos.z + rightZ * exSide - fwdZ * 3.35
        ),
        new THREE.Vector3(-fwdX * 1.4 + (Math.random() - 0.5) * 0.4, 1.15, -fwdZ * 1.4 + (Math.random() - 0.5) * 0.4),
        gas ? 0x6b7582 : 0xcbd6e2,
        0.75,
        0.35,
        1.25,
        -0.9,
        2.2
      );
    }
    this.particles.update(dt, this.truckPos, true);

    if (this.simCam === 'cockpit') {
      const sweep = this.wipersOn || this.weather === 'snow' ? Math.sin(this.elapsed * 4.5) * 48 - 10 : -58;
      this.elWiperL.style.transform = `rotate(${sweep}deg)`;
      this.elWiperR.style.transform = `rotate(${sweep}deg)`;
    }

    // Elevation-aware Rear-View Backup Camera!
    this.rearCamera.position.set(this.truckPos.x - fwdX * 3.35, this.truckPos.y + 1.7, this.truckPos.z - fwdZ * 3.35);
    this.rearCamera.lookAt(this.truckPos.x - fwdX * 16, this.truckPos.y + 0.55, this.truckPos.z - fwdZ * 16);

    // Audio & Cluster
    this.sound.updateEngine(this.speed / 14, gas && this.gear !== 'P' && this.gear !== 'N', false, this.engineRunning);
    const kmh = Math.round(Math.abs(this.speed) * 3.6);
    this.elSpeed.textContent = String(kmh);
    if (this.gear === 'D') {
      const autoGear = Math.min(6, 1 + Math.floor(kmh / 9));
      this.elGearReadout.textContent = `D${autoGear}`;
    }
    const rpmPct = Math.min(100, 14 + (kmh % 14) * 5.2 + (gas ? 24 : 0));
    this.elRpmBar.style.width = `${rpmPct}%`;

    if (this.snowPoints.visible) {
      for (let i = 0; i < this.snowPositions.length; i += 3) {
        this.snowPositions[i + 1] -= dt * 3.2;
        if (this.snowPositions[i + 1] < 0) this.snowPositions[i + 1] = 28;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 4 Elevation-Aware & Indoor-Safe Simulator Cameras!
    const desiredCam = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const ty = this.truckPos.y;
    if (this.simCam === 'chase') {
      const hasTrailer = Boolean(this.depot.hitchTrailer);
      const backDist = hasTrailer ? 19.5 : 12.2;
      const heightOff = hasTrailer ? 9.6 : 5.6;
      desiredCam.set(this.truckPos.x - fwdX * backDist, ty + heightOff, this.truckPos.z - fwdZ * backDist);
      lookTarget.set(this.truckPos.x + fwdX * (hasTrailer ? 1.5 : 4), ty + 1.8, this.truckPos.z + fwdZ * (hasTrailer ? 1.5 : 4));
    } else if (this.simCam === 'cockpit') {
      desiredCam.set(this.truckPos.x + fwdX * 2.15, ty + 2.55, this.truckPos.z + fwdZ * 2.15);
      lookTarget.set(this.truckPos.x + fwdX * 16, ty + 1.7, this.truckPos.z + fwdZ * 16);
    } else if (this.simCam === 'reverse') {
      desiredCam.set(this.truckPos.x + fwdX * 9.8, ty + 6.0, this.truckPos.z + fwdZ * 9.8);
      lookTarget.set(this.truckPos.x - fwdX * 6, ty + 0.8, this.truckPos.z - fwdZ * 6);
    } else {
      const topH = this.currentLevel.venue === 'indoor_warehouse' ? 13.4 : 27;
      desiredCam.set(this.truckPos.x, ty + topH, this.truckPos.z - 7.5);
      lookTarget.copy(this.truckPos);
    }
    const camSmooth = 1 - Math.exp(-(this.simCam === 'cockpit' ? 18 : 7.5) * dt);
    this.camera.position.lerp(desiredCam, camSmooth);
    this.camera.lookAt(lookTarget);
  }

  private renderGpsRadar(goalX: number, goalZ: number): void {
    const ctx = this.gpsCtx;
    const w = this.elGpsCanvas.width;
    const h = this.elGpsCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = 1.28; // maps [-46..+46] cleanly into compact 196x126 radar!

    // Coordinate mapper: +Z is UP on radar, +X is LEFT (matching 3D camera when facing +Z!)
    const toPx = (wx: number, wz: number): [number, number] => [cx - wx * scale, cy - wz * scale];

    // Background & Ocean water zone (if Ferry / Port)
    ctx.fillStyle = '#0d1520';
    ctx.fillRect(0, 0, w, h);

    if (this.currentLevel.venue === 'ferry_ship') {
      ctx.fillStyle = 'rgba(18, 92, 148, 0.52)';
      const [shoreX] = toPx(-1, 0);
      ctx.fillRect(0, 0, shoreX, h);
    }

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = -40; gx <= 40; gx += 20) {
      const [px] = toPx(gx, 0);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
    for (let gz = -40; gz <= 40; gz += 20) {
      const [, py] = toPx(0, gz);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    // Draw 3D Elevated Surfaces (Ramps, Rooftop Deck, Ferry Gangway & Ship Deck!)
    for (const s of this.depot.surfaces) {
      const [sx, sy] = toPx(s.x, s.z);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-(s.yaw ?? 0));
      ctx.fillStyle =
        s.kind.includes('ramp') || s.kind === 'steel_gangway'
          ? 'rgba(56, 232, 255, 0.25)'
          : 'rgba(130, 152, 178, 0.28)';
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.fillRect((-s.w * scale) / 2, (-s.l * scale) / 2, s.w * scale, s.l * scale);
      ctx.strokeRect((-s.w * scale) / 2, (-s.l * scale) / 2, s.w * scale, s.l * scale);
      ctx.restore();
    }

    // Draw Obstacles
    for (const ob of this.depot.obstacles) {
      const [ox, oy] = toPx(ob.box.x, ob.box.z);
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(-(ob.box.yaw ?? 0));
      ctx.fillStyle =
        ob.box.kind === 'fountain'
          ? '#22b8e5'
          : ob.box.kind === 'invisible_collider'
          ? 'rgba(220, 235, 250, 0.55)'
          : 'rgba(154, 172, 194, 0.45)';
      if (ob.box.kind === 'fountain') {
        ctx.beginPath();
        ctx.arc(0, 0, ob.box.w * 0.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect((-ob.box.w * scale) / 2, (-ob.box.l * scale) / 2, ob.box.w * scale, ob.box.l * scale);
      }
      ctx.restore();
    }

    // Draw Target Parking Bay
    const bay = this.currentLevel.targetBay;
    const [bx, by] = toPx(bay.x, bay.z);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-bay.yaw);
    ctx.fillStyle = this.bayAligned ? 'rgba(34, 229, 139, 0.48)' : 'rgba(255, 184, 48, 0.34)';
    ctx.strokeStyle = this.bayAligned ? '#22e58b' : '#ffb830';
    ctx.lineWidth = 1.6;
    ctx.fillRect((-bay.width * scale) / 2, (-bay.length * scale) / 2, bay.width * scale, bay.length * scale);
    ctx.strokeRect((-bay.width * scale) / 2, (-bay.length * scale) / 2, bay.width * scale, bay.length * scale);
    ctx.restore();

    // Draw Checkpoints
    const activeCp = this.depot.getActiveCheckpoint();
    for (const cp of this.depot.checkpoints) {
      const [px, py] = toPx(cp.def.x, cp.def.z);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(4, cp.def.radius * scale * 0.55), 0, Math.PI * 2);
      ctx.strokeStyle = cp.completed ? 'rgba(34, 229, 139, 0.45)' : cp === activeCp ? '#38e8ff' : 'rgba(56, 232, 255, 0.28)';
      ctx.lineWidth = cp === activeCp ? 2 : 1;
      ctx.stroke();
    }

    // Draw Dashed GPS Route Line from Truck to Current Active Goal!
    const [tx, ty] = toPx(this.truckPos.x, this.truckPos.z);
    const [gx, gy] = toPx(goalX, goalZ);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = this.bayAligned ? '#22e58b' : '#38e8ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(gx, gy);
    ctx.stroke();
    ctx.restore();

    // Draw Live Moving AI Traffic Dots!
    for (const tr of this.depot.movingTraffic) {
      const [rx, ry] = toPx(tr.x, tr.z);
      ctx.fillStyle = '#ff4b3a';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Hitchable Articulated Trailer (JOB-12)
    if (this.depot.hitchTrailer) {
      const ht = this.depot.hitchTrailer;
      const [hx, hy] = toPx(ht.x, ht.z);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(-ht.yaw);
      ctx.fillStyle = ht.coupled ? '#ff8a4c' : '#38e8ff';
      ctx.fillRect((-ht.def.width * scale) / 2, (-ht.def.length * scale) / 2, ht.def.width * scale, ht.def.length * scale);
      ctx.restore();
    }

    // Draw Player QT-08 Truck Orientation Arrow
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(-this.truckYaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(-4.4, 5.2);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(4.4, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Update GPS Header Status Badge
    if (this.currentLevel.hasTrafficLight) {
      this.elGpsStage.textContent = this.depot.trafficCrossGreen ? 'TRAFFIC: CROSSING' : 'SIGNAL: GREEN GO';
      this.elGpsStage.style.color = this.depot.trafficCrossGreen ? '#ff5a4a' : '#22e58b';
    } else if (activeCp) {
      this.elGpsStage.textContent = activeCp.def.kind.toUpperCase();
      this.elGpsStage.style.color = '#38e8ff';
    } else if (this.depot.hitchTrailer && !this.depot.hitchTrailer.coupled) {
      this.elGpsStage.textContent = 'HITCH TRAILER';
      this.elGpsStage.style.color = '#38e8ff';
    } else {
      this.elGpsStage.textContent = this.bayAligned ? 'PARKED OK' : 'TARGET BAY';
      this.elGpsStage.style.color = this.bayAligned ? '#22e58b' : '#ffb830';
    }
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.033);
    this.elapsed += dt;

    if (this.viewMode === 'drive') {
      this.updateSimulator(dt);
    } else {
      this.sound.updateEngine(0, false, false, false);
      this.truck.updateVisuals(dt, this.wheelCompressions, 0.14, 0, false, false, this.elapsed);
      this.orbit.update();
    }

    const fullW = window.innerWidth;
    const fullH = window.innerHeight;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, fullW, fullH);
    this.renderer.render(this.scene, this.camera);

    if (this.viewMode === 'drive' && this.gear === 'R') {
      const rect = this.elRearCamViewport.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        const yBottom = fullH - rect.bottom;
        this.rearCamera.aspect = rect.width / rect.height;
        this.rearCamera.updateProjectionMatrix();
        this.renderer.setScissorTest(true);
        this.renderer.setViewport(rect.left, yBottom, rect.width, rect.height);
        this.renderer.setScissor(rect.left, yBottom, rect.width, rect.height);
        this.renderer.render(this.scene, this.rearCamera);
        this.renderer.setScissorTest(false);
      }
    }
  };
}

new TruckDrivingSimulator();
