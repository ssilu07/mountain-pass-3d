import './mountainPass.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildMountainPassWorld } from './mountainPassTerrain';
import { buildSwitchbackHairpinWorld } from './mountainHairpinTerrain';
import {
  buildDesertCanyonWorld,
  buildGlacierIceBridgeWorld,
  buildHimalayanCliffWorld
} from './extraMaps1';
import {
  buildCoastalHighwayWorld,
  buildOpenPitQuarryWorld,
  buildVolcanicCalderaWorld
} from './extraMaps2';
import type { MapId, MountainPassWorld, SkyPreset } from './terrainMapEngine';
import type { MountainTruckRig } from './mountainPassTruck';
import { createVehicleRig } from './garageVehicles';
import { MountainPassAudio } from './mountainPassAudio';
import { DynamicRoadHazards } from './dynamicRoadHazards';
import {
  ACHIEVEMENTS,
  UPGRADE_META,
  VEHICLE_SPECS,
  computeRouteTargets,
  evaluateRunResult,
  getTotalStars,
  getVehicleSpec,
  loadCareer,
  recordCompletedRun,
  saveCareer,
  type CareerSave,
  type MedalTier,
  type UpgradeKey,
  type VehicleId
} from './mountainPassProgression';

type CameraMode = 'chase' | 'overlook' | 'orbit' | 'hood' | 'drone';

const MAP_ORDER: MapId[] = [
  'hairpin',
  'canyon',
  'himalayan',
  'glacier',
  'desert',
  'coastal',
  'quarry',
  'volcano'
];

const MAP_LABELS: Record<MapId, string> = {
  hairpin: '01 Hairpin Switchbacks',
  canyon: '02 Canyon Gorge',
  himalayan: '03 Himalayan Cliff-Cut',
  glacier: '04 Snowy Glacier',
  desert: '05 Desert Canyon',
  coastal: '06 Coastal Highway',
  quarry: '07 Quarry Spiral',
  volcano: '08 Volcanic Caldera'
};

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  grow: number;
}

function initMountainPassApp(): void {
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    const polyfillUrl = 'https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js';
    import(/* @vite-ignore */ polyfillUrl).catch(() => {});
  }

  const container = document.getElementById('canvas-container') as HTMLDivElement;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x88b3d6);
  scene.fog = new THREE.FogExp2(0x9abedb, 0.0068);

  const isCoarseOrSmall = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;
  const renderer = new THREE.WebGLRenderer({
    antialias: !isCoarseOrSmall,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarseOrSmall ? 1.2 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 980);
  const orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.enabled = false;
  orbitControls.minDistance = 8;
  orbitControls.maxDistance = 420;
  orbitControls.minPolarAngle = 0.14;
  orbitControls.maxPolarAngle = Math.PI * 0.43;

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b352f, 0.95);
  scene.add(hemiLight);

  const sunOffset = new THREE.Vector3(42, 68, 34);
  const sunLight = new THREE.DirectionalLight(0xfff7ed, 2.3);
  sunLight.position.copy(sunOffset);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 220;
  const sd = 54;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const bounceLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
  bounceLight.position.set(-45, 24, -35);
  scene.add(bounceLight);

  // Build Worlds (lazy-cached) & Truck
  const worldCache: Partial<Record<MapId, MountainPassWorld>> = {};
  function getOrBuildWorld(id: MapId): MountainPassWorld {
    if (!worldCache[id]) {
      switch (id) {
        case 'hairpin':
          worldCache[id] = buildSwitchbackHairpinWorld();
          break;
        case 'canyon':
          worldCache[id] = buildMountainPassWorld();
          break;
        case 'himalayan':
          worldCache[id] = buildHimalayanCliffWorld();
          break;
        case 'glacier':
          worldCache[id] = buildGlacierIceBridgeWorld();
          break;
        case 'desert':
          worldCache[id] = buildDesertCanyonWorld();
          break;
        case 'coastal':
          worldCache[id] = buildCoastalHighwayWorld();
          break;
        case 'quarry':
          worldCache[id] = buildOpenPitQuarryWorld();
          break;
        case 'volcano':
          worldCache[id] = buildVolcanicCalderaWorld();
          break;
      }
    }
    return worldCache[id]!;
  }

  let world: MountainPassWorld = getOrBuildWorld('hairpin');
  scene.add(world.trackRoot);

  const dynamicHazards = new DynamicRoadHazards();
  scene.add(dynamicHazards.root);
  let dynMaterials = dynamicHazards.buildForWorld(world);

  let career: CareerSave = loadCareer();
  let activePaintHex: string | null = null;
  let truck: MountainTruckRig = createVehicleRig(career.activeVehicle);
  truck.setCargoLoadout(world.id, scene);
  scene.add(truck.truckRoot);

  let allSceneMaterials: THREE.Material[] = [...world.materials, ...dynMaterials, ...truck.materials];
  const audio = new MountainPassAudio();

  // Lightweight Particle Pool (Dust, Exhaust & Summit Confetti)
  const dustGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.34 });
  const sandMat = new THREE.MeshBasicMaterial({ color: 0xd99b52, transparent: true, opacity: 0.36 });
  const snowMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.72 });
  const exhaustMat = new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.2 });
  const confettiPalette = [0xf59e0b, 0x22c55e, 0x38bdf8, 0xf43f5e, 0xfacc15];
  const activeParticles: ParticleItem[] = [];

  function spawnParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    maxLife: number,
    mat: THREE.Material,
    scale: number,
    grow: number
  ): void {
    if (activeParticles.length > 140) return;
    const mesh = new THREE.Mesh(dustGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale);
    scene.add(mesh);
    activeParticles.push({ mesh, vel, life: maxLife, maxLife, grow });
  }

  function spawnSummitConfetti(origin: THREE.Vector3): void {
    for (let i = 0; i < 42; i++) {
      const color = confettiPalette[i % confettiPalette.length];
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
      const pos = origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, 1.5, (Math.random() - 0.5) * 2.5));
      const vel = new THREE.Vector3((Math.random() - 0.5) * 7, 5 + Math.random() * 6, (Math.random() - 0.5) * 7);
      spawnParticle(pos, vel, 1.6 + Math.random() * 0.8, mat, 0.85, -0.35);
    }
  }

  // Toast Notification Helper (popover="manual" + live announcer)
  const toastRegion = document.getElementById('toast-region') as HTMLDivElement;
  const announcer = document.getElementById('aria-announcer') as HTMLDivElement;

  function showToast(msg: string): void {
    const toastEl = document.createElement('div');
    toastEl.className = 'mp-toast';
    toastEl.setAttribute('popover', 'manual');

    const textSpan = document.createElement('span');
    textSpan.textContent = msg;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '✕';

    toastEl.append(textSpan, closeBtn);
    toastRegion.appendChild(toastEl);

    const dismiss = () => {
      try {
        if (toastEl.matches(':popover-open')) {
          (toastEl as unknown as { hidePopover: () => void }).hidePopover();
        }
      } catch {
        // fallback if popover API unavailable
      }
      setTimeout(() => toastEl.remove(), 240);
    };

    closeBtn.addEventListener('click', dismiss);

    try {
      (toastEl as unknown as { showPopover: () => void }).showPopover();
    } catch {
      toastEl.style.display = 'flex';
      toastEl.style.opacity = '1';
    }

    announcer.textContent = msg;
    const nav = navigator as unknown as { ariaNotify?: (text: string) => void };
    if (typeof nav.ariaNotify === 'function') {
      nav.ariaNotify(msg);
    }

    let timer = window.setTimeout(() => {
      if (!toastEl.contains(document.activeElement)) {
        dismiss();
      }
    }, 2600);

    toastEl.addEventListener('focusout', () => {
      clearTimeout(timer);
      timer = window.setTimeout(dismiss, 1400);
    });
  }

  // Driving State & Physics
  const keys = { gas: false, brake: false, left: false, right: false, handbrake: false, nitro: false };
  let camMode: CameraMode = 'chase';
  let lightsOn = true;
  let isWireframe = false;
  let autoDrive = false;

  let routeTargets = computeRouteTargets(world.roadSamples);

  const startSample = world.roadSamples[world.startSampleIndex];
  const truckState = {
    x: startSample.pt.x,
    z: startSample.pt.z,
    yaw: Math.atan2(startSample.tan.x, startSample.tan.z),
    speed: 0,
    steer: 0,
    throttleRamp: 0,
    nitroFuel: 100,
    topSpeedKmh: 0,
    scrapes: 0,
    scrapesSinceCheckpoint: 0,
    cleanStreak: 0,
    elapsed: 0,
    startedRun: false,
    summitReached: false,
    lastScrapeTime: 0,
    lastDynamicHitAt: 0
  };

  function refreshMapRecordsUI(): void {
    const totalStars = getTotalStars(career.records);
    const totalEl = document.getElementById('total-stars-lbl');
    if (totalEl) totalEl.textContent = `★ ${totalStars}/${MAP_ORDER.length * 3}`;

    const hudStars = document.getElementById('hud-stars');
    if (hudStars) hudStars.textContent = `★ ${totalStars}/${MAP_ORDER.length * 3}`;
    const hudCredits = document.getElementById('hud-credits');
    if (hudCredits) hudCredits.textContent = `₡ ${career.credits}`;
    const hudVehicle = document.getElementById('hud-vehicle');
    if (hudVehicle) hudVehicle.textContent = getVehicleSpec(career.activeVehicle).name;

    const dashStars = document.getElementById('dash-stars');
    if (dashStars) dashStars.textContent = `★ ${totalStars}/${MAP_ORDER.length * 3}`;
    const dashCredits = document.getElementById('dash-credits');
    if (dashCredits) dashCredits.textContent = `₡ ${career.credits}`;
    const dashVehicle = document.getElementById('dash-active-vehicle');
    if (dashVehicle) dashVehicle.textContent = getVehicleSpec(career.activeVehicle).name;

    const gStars = document.getElementById('garage-stars-lbl');
    if (gStars) gStars.textContent = `★ ${totalStars}/${MAP_ORDER.length * 3}`;
    const gCredits = document.getElementById('garage-credits-lbl');
    if (gCredits) gCredits.textContent = `₡ ${career.credits}`;

    const medalIcon: Record<MedalTier, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
    document.querySelectorAll<HTMLElement>('[data-rec]').forEach((el) => {
      const id = el.dataset.rec as MapId;
      const rec = career.records[id];
      if (!rec) {
        el.textContent = '☆☆☆';
        return;
      }
      const starsStr = '★'.repeat(rec.bestStars) + '☆'.repeat(3 - rec.bestStars);
      el.textContent = `${starsStr} ${medalIcon[rec.bestMedal]} ${rec.bestTimeSec.toFixed(1)}s`;
    });
  }
  refreshMapRecordsUI();

  function snapChaseCamera(): void {
    const fwdX = Math.sin(truckState.yaw);
    const fwdZ = Math.cos(truckState.yaw);
    camera.position.set(
      truck.truckRoot.position.x - fwdX * 7.6,
      truck.truckRoot.position.y + 3.55,
      truck.truckRoot.position.z - fwdZ * 7.6
    );
    camera.lookAt(
      truck.truckRoot.position.x + fwdX * 4.8,
      truck.truckRoot.position.y + 1.25,
      truck.truckRoot.position.z + fwdZ * 4.8
    );
  }

  function resetTruck(): void {
    const s = world.roadSamples[world.startSampleIndex];
    truckState.x = s.pt.x;
    truckState.z = s.pt.z;
    truckState.yaw = Math.atan2(s.tan.x, s.tan.z);
    truckState.speed = 0;
    truckState.steer = 0;
    truckState.throttleRamp = 0;
    truckState.nitroFuel = 100;
    truckState.topSpeedKmh = 0;
    truckState.scrapes = 0;
    truckState.scrapesSinceCheckpoint = 0;
    truckState.cleanStreak = 0;
    truckState.elapsed = 0;
    truckState.startedRun = false;
    truckState.summitReached = false;
    truckState.lastDynamicHitAt = 0;
    routeTargets = computeRouteTargets(world.roadSamples);
    truck.resetCargo(scene);
    truck.setNitroActive(false, 0);
    dynamicHazards.resetState();
    document.getElementById('combo-pill')?.classList.add('hidden');
    world.checkpoints.forEach((cp) => {
      cp.reached = false;
      (cp.ringMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
      (cp.ringMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
    });
    world.speedBreakers?.forEach((sb) => {
      sb.hit = false;
    });
    bumpHop = 0;
    bumpVel = 0;
    impactRoll = 0;
    impactRollVel = 0;
    impactPitch = 0;
    cameraShake = 0;
    syncTruckTransform(0.016, 0);
    if (camMode === 'chase') snapChaseCamera();
  }

  let bodyRoll = 0;
  let bodyPitch = 0;
  let bumpHop = 0;
  let bumpVel = 0;
  let impactRoll = 0;
  let impactRollVel = 0;
  let impactPitch = 0;
  let cameraShake = 0;

  function syncTruckTransform(dt: number, accelVisual: number): void {
    const info = world.getNearestRoadInfo(truckState.x, truckState.z);
    if (bumpHop > 0 || bumpVel !== 0) {
      bumpVel -= 26.0 * dt;
      bumpHop += bumpVel * dt;
      if (bumpHop <= 0) {
        bumpHop = 0;
        bumpVel = 0;
      }
    }

    // Spring-damper impact tilt/flip recovery & camera shake decay
    impactRollVel += (-38.0 * impactRoll - 5.2 * impactRollVel) * dt;
    impactRoll = THREE.MathUtils.clamp(impactRoll + impactRollVel * dt, -0.78, 0.78);
    impactPitch = THREE.MathUtils.lerp(impactPitch, 0, 1 - Math.exp(-8.5 * dt));
    cameraShake = Math.max(0, cameraShake - dt * 1.45);

    const targetY = info.pt.y + 0.055 + bumpHop + Math.abs(impactRoll) * 0.42;
    truck.truckRoot.position.set(truckState.x, targetY, truckState.z);
    truck.truckRoot.rotation.y = truckState.yaw;

    const fwdDot = Math.sin(truckState.yaw) * info.tan.x + Math.cos(truckState.yaw) * info.tan.z;
    const gradePitch = -info.tan.y * fwdDot * 1.18;
    const squatPitch = -accelVisual * 0.004 - bumpVel * 0.032;
    const roadRipple = Math.sin(truckState.x * 2.1 + truckState.z * 2.1) * Math.min(0.014, Math.abs(truckState.speed) * 0.0014);
    bodyPitch = THREE.MathUtils.lerp(bodyPitch, gradePitch + squatPitch + roadRipple, 0.2);

    const cornerRoll = -truckState.steer * (truckState.speed / 12) * 0.065;
    bodyRoll = THREE.MathUtils.lerp(bodyRoll, cornerRoll, 0.16);

    truck.truckChassis.rotation.x = bodyPitch + impactPitch;
    truck.truckChassis.rotation.z = bodyRoll + impactRoll;

    const wheelSpinDelta = (truckState.speed * dt) / 0.38;
    truck.wheelSpins.forEach((w) => {
      w.rotation.x += wheelSpinDelta;
    });
    truck.frontSteerPivots.forEach((p) => {
      p.rotation.y = truckState.steer;
    });
  }

  syncTruckTransform(0.016, 0);

  // Camera & Map Switchers
  const camButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));
  const mapCards = Array.from(document.querySelectorAll<HTMLButtonElement>('.map-card[data-map]'));
  const btnOpenMaps = document.getElementById('btn-open-maps') as HTMLButtonElement;
  const mapDialog = document.getElementById('map-dialog') as HTMLDialogElement;
  const camLabel = document.getElementById('cam-label') as HTMLElement;

  function updateCamLabel(): void {
    const names: Record<CameraMode, string> = {
      chase: 'Chase Cam',
      overlook: 'Scenic Overlook',
      orbit: '3D Diagram / Orbit',
      hood: 'Driver View',
      drone: 'Drone Flyby'
    };
    camLabel.textContent = `${world.name} · ${names[camMode]}`;
  }

  function setCameraMode(mode: CameraMode): void {
    camMode = mode;
    camButtons.forEach((b) => {
      const active = b.dataset.cam === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    orbitControls.enabled = mode === 'orbit' || mode === 'overlook';
    if (mode === 'orbit') {
      camera.position.copy(world.orbitCameraPos);
      orbitControls.target.copy(world.orbitTarget);
      orbitControls.update();
    } else if (mode === 'overlook') {
      camera.position.copy(world.overlookCameraPos);
      orbitControls.target.copy(world.overlookTarget);
      orbitControls.update();
    } else if (mode === 'chase') {
      snapChaseCamera();
    }
    updateCamLabel();
  }

  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.init();
      setCameraMode((btn.dataset.cam as CameraMode) || 'chase');
    });
  });

  const camOrder: CameraMode[] = ['chase', 'hood', 'overlook', 'drone', 'orbit'];
  document.getElementById('btn-quick-cam')?.addEventListener('click', () => {
    audio.init();
    const next = camOrder[(camOrder.indexOf(camMode) + 1) % camOrder.length];
    setCameraMode(next);
    showToast(`Camera: ${next.toUpperCase()}`);
  });

  const mpSettingsDialog = document.getElementById('mp-settings-dialog') as HTMLDialogElement | null;
  const openMpSettings = () => {
    if (!mpSettingsDialog) return;
    if (typeof mpSettingsDialog.showModal === 'function') {
      if (!mpSettingsDialog.open) mpSettingsDialog.showModal();
    } else {
      mpSettingsDialog.setAttribute('open', '');
    }
  };
  const closeMpSettings = () => {
    if (!mpSettingsDialog) return;
    if (typeof mpSettingsDialog.close === 'function') {
      if (mpSettingsDialog.open) mpSettingsDialog.close();
    } else {
      mpSettingsDialog.removeAttribute('open');
    }
  };
  document.getElementById('btn-mp-settings')?.addEventListener('click', () => {
    audio.init();
    openMpSettings();
  });
  document.getElementById('btn-close-mp-settings')?.addEventListener('click', () => closeMpSettings());
  if (mpSettingsDialog && !('closedBy' in HTMLDialogElement.prototype)) {
    let pressedOutside = false;
    const outside = (e: PointerEvent) => {
      const r = mpSettingsDialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    mpSettingsDialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
    mpSettingsDialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) closeMpSettings(); });
  }

  const radarKey = 'mp_radar_mode';
  const applyRadarMode = (mode: 'auto' | 'on' | 'off') => {
    document.body.classList.toggle('mp-radar-on', mode === 'on');
    document.body.classList.toggle('mp-radar-off', mode === 'off');
    const btn = document.getElementById('btn-mp-radar-toggle');
    if (btn) {
      btn.textContent = `Radar: ${mode === 'auto' ? 'Auto' : mode === 'on' ? 'On' : 'Off'}`;
      btn.classList.toggle('active', mode === 'on');
    }
  };
  const savedRadar = (localStorage.getItem(radarKey) as 'auto' | 'on' | 'off' | null) || 'auto';
  applyRadarMode(savedRadar);
  document.getElementById('btn-mp-radar-toggle')?.addEventListener('click', () => {
    audio.init();
    const cur = (localStorage.getItem(radarKey) as 'auto' | 'on' | 'off' | null) || 'auto';
    const next = cur === 'auto' ? 'on' : cur === 'on' ? 'off' : 'auto';
    localStorage.setItem(radarKey, next);
    applyRadarMode(next);
  });

  // Dashboard <-> Gameplay Flow
  let isOnDashboard = true;
  let selectedDashMap: MapId = world.id;
  const dashEl = document.getElementById('mp-dashboard');
  const hudTopEl = document.getElementById('mp-hud-top');
  const padLeftEl = document.getElementById('mp-drive-pad-left');
  const padRightEl = document.getElementById('mp-drive-pad-right');
  const dashMapCards = Array.from(document.querySelectorAll<HTMLButtonElement>('.dash-map-card[data-dash-map]'));

  function syncDashMapSelection(mapId: MapId): void {
    selectedDashMap = mapId;
    dashMapCards.forEach((c) => {
      const active = c.dataset.dashMap === mapId;
      c.classList.toggle('active', active);
      c.setAttribute('aria-pressed', String(active));
    });
  }

  function enterGameplay(mapId: MapId): void {
    isOnDashboard = false;
    dashEl?.classList.add('hidden');
    hudTopEl?.classList.remove('hidden');
    padLeftEl?.classList.remove('hidden');
    padRightEl?.classList.remove('hidden');
    if (world.id !== mapId) {
      switchWorld(mapId);
    } else {
      resetTruck();
    }
    setCameraMode('chase');
  }

  function returnToDashboard(): void {
    isOnDashboard = true;
    dashEl?.classList.remove('hidden');
    hudTopEl?.classList.add('hidden');
    padLeftEl?.classList.add('hidden');
    padRightEl?.classList.add('hidden');
    syncDashMapSelection(world.id);
    refreshMapRecordsUI();
  }

  dashMapCards.forEach((card) => {
    card.addEventListener('click', () => {
      audio.init();
      const id = card.dataset.dashMap as MapId | undefined;
      if (id) syncDashMapSelection(id);
    });
    card.addEventListener('dblclick', () => {
      audio.init();
      const id = card.dataset.dashMap as MapId | undefined;
      if (id) enterGameplay(id);
    });
  });

  document.getElementById('btn-dash-play')?.addEventListener('click', () => {
    audio.init();
    enterGameplay(selectedDashMap);
  });
  document.getElementById('btn-dash-settings')?.addEventListener('click', () => {
    audio.init();
    openMpSettings();
  });
  document.getElementById('btn-home-dashboard')?.addEventListener('click', () => {
    audio.init();
    returnToDashboard();
  });
  document.getElementById('btn-settings-home')?.addEventListener('click', () => {
    audio.init();
    closeMpSettings();
    returnToDashboard();
  });

  function switchWorld(nextId: MapId): void {
    if (world.id === nextId) return;
    scene.remove(world.trackRoot);
    world = getOrBuildWorld(nextId);
    scene.add(world.trackRoot);
    dynMaterials = dynamicHazards.buildForWorld(world);
    truck.setCargoLoadout(nextId, scene);
    allSceneMaterials = [...world.materials, ...dynMaterials, ...truck.materials];
    allSceneMaterials.forEach((m) => {
      (m as THREE.MeshStandardMaterial).wireframe = isWireframe;
    });

    mapCards.forEach((b) => {
      const active = b.dataset.map === nextId;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (btnOpenMaps) {
      btnOpenMaps.textContent = `🗺️ ${MAP_LABELS[nextId]} ▾`;
    }

    setSkyPreset(world.defaultSky);
    resetTruck();
    if (camMode === 'orbit') {
      camera.position.copy(world.orbitCameraPos);
      orbitControls.target.copy(world.orbitTarget);
      orbitControls.update();
    } else if (camMode === 'overlook') {
      camera.position.copy(world.overlookCameraPos);
      orbitControls.target.copy(world.overlookTarget);
      orbitControls.update();
    } else {
      setCameraMode('chase');
    }
    updateCamLabel();
    showToast(`Loaded ${world.name} (${world.subtitle})`);
  }

  btnOpenMaps?.addEventListener('click', () => {
    audio.init();
    if (!mapDialog.open) mapDialog.showModal();
  });
  document.getElementById('btn-close-maps')?.addEventListener('click', () => {
    mapDialog.close();
  });
  mapDialog?.addEventListener('click', (e) => {
    if (e.target === mapDialog) mapDialog.close();
  });

  document.getElementById('btn-prev-map')?.addEventListener('click', () => {
    audio.init();
    const idx = MAP_ORDER.indexOf(world.id);
    const prevId = MAP_ORDER[(idx - 1 + MAP_ORDER.length) % MAP_ORDER.length];
    switchWorld(prevId);
  });

  document.getElementById('btn-next-map')?.addEventListener('click', () => {
    audio.init();
    const idx = MAP_ORDER.indexOf(world.id);
    const nextId = MAP_ORDER[(idx + 1) % MAP_ORDER.length];
    switchWorld(nextId);
  });

  mapCards.forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.init();
      mapDialog.close();
      switchWorld((btn.dataset.map as MapId) || 'hairpin');
    });
  });

  // Sky Presets
  const skyButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-sky]'));
  function setSkyPreset(sky: SkyPreset): void {
    skyButtons.forEach((b) => {
      const active = b.dataset.sky === sky;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (sky === 'golden') {
      (scene.background as THREE.Color).set(0xcbd9e6);
      (scene.fog as THREE.FogExp2).color.set(0xd8cbb8);
      (scene.fog as THREE.FogExp2).density = 0.0026;
      sunLight.color.set(0xffdfb0);
      sunLight.intensity = 2.55;
      sunOffset.set(26, 62, -92);
      hemiLight.intensity = 0.92;
      bounceLight.intensity = 0.58;
      scene.environmentIntensity = 0.52;
    } else if (sky === 'desert') {
      (scene.background as THREE.Color).set(0xe9c79b);
      (scene.fog as THREE.FogExp2).color.set(0xe3b883);
      (scene.fog as THREE.FogExp2).density = 0.003;
      sunLight.color.set(0xffd79c);
      sunLight.intensity = 2.75;
      sunOffset.set(58, 72, 34);
      hemiLight.intensity = 0.96;
      bounceLight.intensity = 0.62;
      scene.environmentIntensity = 0.52;
    } else if (sky === 'arctic') {
      (scene.background as THREE.Color).set(0xcbe5f8);
      (scene.fog as THREE.FogExp2).color.set(0xdbeafe);
      (scene.fog as THREE.FogExp2).density = 0.0036;
      sunLight.color.set(0xf8fafc);
      sunLight.intensity = 2.35;
      sunOffset.set(42, 68, 48);
      hemiLight.intensity = 1.05;
      bounceLight.intensity = 0.72;
      scene.environmentIntensity = 0.62;
    } else if (sky === 'coastal') {
      (scene.background as THREE.Color).set(0x7dd3fc);
      (scene.fog as THREE.FogExp2).color.set(0xbae6fd);
      (scene.fog as THREE.FogExp2).density = 0.0025;
      sunLight.color.set(0xfffbeb);
      sunLight.intensity = 2.5;
      sunOffset.set(52, 74, 36);
      hemiLight.intensity = 1.0;
      bounceLight.intensity = 0.7;
      scene.environmentIntensity = 0.58;
    } else if (sky === 'sunset') {
      (scene.background as THREE.Color).set(0xc26d4a);
      (scene.fog as THREE.FogExp2).color.set(0xd47d58);
      (scene.fog as THREE.FogExp2).density = 0.0042;
      sunLight.color.set(0xffb36b);
      sunLight.intensity = 2.45;
      sunOffset.set(-54, 44, -38);
      hemiLight.intensity = 0.68;
      bounceLight.intensity = 0.55;
      scene.environmentIntensity = 0.48;
    } else if (sky === 'night') {
      (scene.background as THREE.Color).set(0x040712);
      (scene.fog as THREE.FogExp2).color.set(0x060b18);
      (scene.fog as THREE.FogExp2).density = 0.0058;
      sunLight.color.set(0x64748b);
      sunLight.intensity = 0.28;
      sunOffset.set(32, 62, 32);
      hemiLight.intensity = 0.18;
      bounceLight.intensity = 0.16;
      scene.environmentIntensity = 0.2;
    } else if (sky === 'mist') {
      (scene.background as THREE.Color).set(0xb8c9d9);
      (scene.fog as THREE.FogExp2).color.set(0xc7d6e4);
      (scene.fog as THREE.FogExp2).density = 0.0068;
      sunLight.color.set(0xfef3c7);
      sunLight.intensity = 1.65;
      sunOffset.set(40, 52, 54);
      hemiLight.intensity = 0.92;
      bounceLight.intensity = 0.6;
      scene.environmentIntensity = 0.52;
    } else {
      (scene.background as THREE.Color).set(0x88b3d6);
      (scene.fog as THREE.FogExp2).color.set(0x9abedb);
      (scene.fog as THREE.FogExp2).density = 0.0036;
      sunLight.color.set(0xfff7ed);
      sunLight.intensity = 2.3;
      sunOffset.set(48, 72, 38);
      hemiLight.intensity = 0.95;
      bounceLight.intensity = 0.65;
      scene.environmentIntensity = 0.55;
    }
    sunLight.position.copy(truck.truckRoot.position).add(sunOffset);
    sunLight.target.position.copy(truck.truckRoot.position);
  }

  skyButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.init();
      setSkyPreset((btn.dataset.sky as SkyPreset) || 'alpine');
    });
  });

  // Apply default world sky (Golden Hour for Hairpin Switchbacks)
  setSkyPreset(world.defaultSky);

  // Auto-Drive Cruise Toggle
  const btnAutoDrive = document.getElementById('btn-autodrive') as HTMLButtonElement;
  function setAutoDrive(enabled: boolean, silent = false): void {
    autoDrive = enabled;
    if (btnAutoDrive) {
      btnAutoDrive.classList.toggle('active', autoDrive);
      btnAutoDrive.setAttribute('aria-pressed', String(autoDrive));
      btnAutoDrive.textContent = autoDrive ? 'Auto-Drive On' : 'Auto-Drive';
    }
    if (!silent) {
      showToast(autoDrive ? 'Auto-Drive enabled — press W/A/S/D anytime to take over' : 'Manual driving');
    }
  }
  btnAutoDrive?.addEventListener('click', () => {
    audio.init();
    if (truckState.summitReached) resetTruck();
    setAutoDrive(!autoDrive);
  });

  // Paint Swatches
  const swatchButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-paint]'));
  swatchButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.dataset.paint || '#d97706';
      activePaintHex = hex;
      truck.setPaintColor(hex);
      swatchButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      showToast('Vehicle livery updated');
    });
  });

  // Lights, Wireframe, Audio, Reset, Snapshot, GLB Export
  const btnLights = document.getElementById('btn-lights') as HTMLButtonElement;
  function toggleLights(): void {
    lightsOn = !lightsOn;
    truck.setLightsEnabled(lightsOn);
    btnLights.classList.toggle('active', lightsOn);
    btnLights.setAttribute('aria-pressed', String(lightsOn));
    btnLights.textContent = lightsOn ? 'Lights On' : 'Lights Off';
  }
  btnLights.addEventListener('click', () => {
    audio.init();
    toggleLights();
  });

  const btnWireframe = document.getElementById('btn-wireframe') as HTMLButtonElement;
  btnWireframe.addEventListener('click', () => {
    isWireframe = !isWireframe;
    allSceneMaterials.forEach((m) => {
      (m as THREE.MeshStandardMaterial).wireframe = isWireframe;
    });
    btnWireframe.classList.toggle('active', isWireframe);
    btnWireframe.setAttribute('aria-pressed', String(isWireframe));
  });

  const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
  btnAudio.addEventListener('click', () => {
    audio.init();
    const muted = !audio.isMuted();
    audio.setMuted(muted);
    btnAudio.classList.toggle('active', !muted);
    btnAudio.setAttribute('aria-pressed', String(!muted));
    btnAudio.textContent = muted ? 'Sound Off' : 'Sound On';
  });

  document.getElementById('btn-reset-truck')?.addEventListener('click', () => {
    resetTruck();
    closeMpSettings();
    showToast('Truck reset to start of mountain pass');
  });

  function captureSnapshot(filename = 'mountain-pass-truck-scene.png'): void {
    renderer.render(scene, camera);
    const link = document.createElement('a');
    link.download = filename;
    link.href = renderer.domElement.toDataURL('image/png');
    link.click();
    showToast('PNG Snapshot saved');
  }

  document.getElementById('btn-snapshot')?.addEventListener('click', () => captureSnapshot());

  function exportGLB(rootObj: THREE.Object3D, filename: string): void {
    showToast(`Exporting ${filename}...`);
    const exporter = new GLTFExporter();
    exporter.parse(
      rootObj,
      (result) => {
        const blob = new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast(`${filename} exported!`);
      },
      () => {
        showToast('GLB export failed');
      },
      { binary: true }
    );
  }

  document.getElementById('btn-export-track')?.addEventListener('click', () => {
    exportGLB(world.trackRoot, `mountain-map-${world.id}.glb`);
  });
  document.getElementById('btn-export-truck')?.addEventListener('click', () => exportGLB(truck.truckRoot, 'offroad-cargo-truck.glb'));

  // Summit Dialog Controls
  const summitDialog = document.getElementById('summit-dialog') as HTMLDialogElement;
  const btnNextStage = document.getElementById('btn-next-stage') as HTMLButtonElement;
  btnNextStage?.addEventListener('click', () => {
    summitDialog.close();
    const idx = MAP_ORDER.indexOf(world.id);
    switchWorld(MAP_ORDER[(idx + 1) % MAP_ORDER.length]);
  });
  document.getElementById('btn-drive-again')?.addEventListener('click', () => {
    summitDialog.close();
    resetTruck();
  });
  document.getElementById('btn-summit-snap')?.addEventListener('click', () => {
    captureSnapshot('mountain-pass-summit-victory.png');
  });
  document.getElementById('btn-close-summit')?.addEventListener('click', () => {
    summitDialog.close();
    setCameraMode('orbit');
  });

  // Phase 3: Garage, Upgrades & Career Progression UI
  const garageDialog = document.getElementById('garage-dialog') as HTMLDialogElement;
  const garageTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-garage-tab]'));
  const garageVehiclesGrid = document.getElementById('garage-vehicles-grid') as HTMLElement;
  const garageUpgradesGrid = document.getElementById('garage-upgrades-grid') as HTMLElement;
  const careerStatsGrid = document.getElementById('career-stats-grid') as HTMLElement;
  const careerAchievementsGrid = document.getElementById('career-achievements-grid') as HTMLElement;
  const careerRecordsList = document.getElementById('career-records-list') as HTMLElement;

  function swapActiveVehicle(vehicleId: VehicleId, useCustomPaint = false): void {
    truck.cargoItems.forEach((item) => {
      if (item.mesh.parent === scene) scene.remove(item.mesh);
    });
    scene.remove(truck.truckRoot);

    truck = createVehicleRig(vehicleId);
    truck.setCargoLoadout(world.id, scene);
    truck.setLightsEnabled(lightsOn);
    if (useCustomPaint && activePaintHex) {
      truck.setPaintColor(activePaintHex);
    } else {
      activePaintHex = null;
    }
    scene.add(truck.truckRoot);

    allSceneMaterials = [...world.materials, ...dynMaterials, ...truck.materials];
    allSceneMaterials.forEach((m) => {
      (m as THREE.MeshStandardMaterial).wireframe = isWireframe;
    });

    career.activeVehicle = vehicleId;
    saveCareer(career);
    syncTruckTransform(0.016, 0);
    refreshMapRecordsUI();
  }

  function renderGarageDialog(): void {
    refreshMapRecordsUI();
    const totalStars = getTotalStars(career.records);

    // 1. Vehicles Tab
    if (garageVehiclesGrid) {
      garageVehiclesGrid.innerHTML = VEHICLE_SPECS.map((spec) => {
        const unlocked = career.unlockedVehicles.includes(spec.id);
        const active = career.activeVehicle === spec.id;
        const speedPct = Math.round((spec.baseMaxSpeed / 20.5) * 100);
        const pullPct = Math.round((spec.basePull / 12.0) * 100);
        const gripPct = Math.round((spec.baseGrip / 1.35) * 100);

        let tagHtml = `<span class="v-tag">${spec.tag}</span>`;
        if (active) tagHtml = `<span class="v-tag active-tag">ACTIVE</span>`;
        else if (!unlocked) tagHtml = `<span class="v-tag lock-tag">🔒 ${spec.unlockStars}★ or ₡${spec.unlockCredits}</span>`;

        let actionHtml = '';
        if (active) {
          actionHtml = `<button type="button" class="v-btn primary" disabled>Currently Driving</button>`;
        } else if (unlocked) {
          actionHtml = `<button type="button" class="v-btn primary" data-select-vehicle="${spec.id}">Select &amp; Drive</button>`;
        } else {
          const canBuy = career.credits >= spec.unlockCredits;
          actionHtml = `<button type="button" class="v-btn cred-buy" data-buy-vehicle="${spec.id}" ${
            canBuy ? '' : 'disabled'
          }>Unlock Early · ₡ ${spec.unlockCredits}</button>`;
        }

        return `
          <article class="vehicle-card ${active ? 'selected' : ''} ${unlocked ? '' : 'locked'}">
            <div class="v-card-head">
              <span class="v-card-title">${spec.name}</span>
              ${tagHtml}
            </div>
            <p class="v-card-desc">${spec.desc}</p>
            <div class="v-bars">
              <div class="v-bar-row"><span>Speed</span><div class="v-bar-track"><div class="v-bar-fill" style="width:${speedPct}%"></div></div><span>${Math.round(spec.baseMaxSpeed * 3.6)}</span></div>
              <div class="v-bar-row"><span>Torque</span><div class="v-bar-track"><div class="v-bar-fill" style="width:${pullPct}%"></div></div><span>${spec.basePull.toFixed(1)}</span></div>
              <div class="v-bar-row"><span>Grip</span><div class="v-bar-track"><div class="v-bar-fill" style="width:${gripPct}%"></div></div><span>${Math.round(spec.baseGrip * 100)}%</span></div>
            </div>
            <div class="v-card-actions">${actionHtml}</div>
          </article>
        `;
      }).join('');
    }

    // 2. Upgrades Tab
    if (garageUpgradesGrid) {
      const maxLevel = 3;
      const keysOrder: UpgradeKey[] = ['engine', 'tires', 'nitro'];
      garageUpgradesGrid.innerHTML = keysOrder
        .map((key) => {
          const meta = UPGRADE_META[key];
          const lv = career.upgrades[key];
          const isMax = lv >= maxLevel;
          const nextCost = isMax ? 0 : meta.costs[lv - 1];
          const canAfford = !isMax && career.credits >= nextCost;
          const pips = Array.from({ length: maxLevel }, (_, i) =>
            `<span class="upgrade-pip ${i < lv ? 'filled' : ''}"></span>`
          ).join('');

          return `
            <article class="upgrade-card">
              <div class="v-card-head">
                <span class="v-card-title">${meta.name}</span>
                <span class="v-tag ${isMax ? 'active-tag' : ''}">Lv ${lv}/${maxLevel}</span>
              </div>
              <p class="v-card-desc">${meta.desc}</p>
              <div class="upgrade-pips" aria-label="Level ${lv} of ${maxLevel}">${pips}</div>
              <div class="v-card-actions">
                <button type="button" class="v-btn cred-buy" data-buy-upgrade="${key}" ${
                  isMax || !canAfford ? 'disabled' : ''
                }>
                  ${isMax ? 'MAXED OUT' : `Upgrade Lv ${lv + 1} · ₡ ${nextCost}`}
                </button>
              </div>
            </article>
          `;
        })
        .join('');
    }

    // 3. Career & Records Tab
    if (careerStatsGrid) {
      const statsItems = [
        { val: `★ ${totalStars}/${MAP_ORDER.length * 3}`, lbl: 'Total Stars' },
        { val: `₡ ${career.credits}`, lbl: 'Credits Balance' },
        { val: String(career.stats.totalRuns), lbl: 'Summits Finished' },
        { val: String(career.stats.totalGold), lbl: 'Gold Medals' },
        { val: String(career.stats.cleanRuns), lbl: 'Zero-Scrape Runs' },
        { val: `${career.stats.maxSpeedKmh} km/h`, lbl: 'All-Time Top Speed' }
      ];
      careerStatsGrid.innerHTML = statsItems
        .map((s) => `<div class="c-stat-box"><strong>${s.val}</strong><small>${s.lbl}</small></div>`)
        .join('');
    }

    if (careerAchievementsGrid) {
      careerAchievementsGrid.innerHTML = ACHIEVEMENTS.map((a) => {
        const earned = career.unlockedAchievements.includes(a.id);
        return `
          <div class="ach-card ${earned ? 'earned' : ''}">
            <span class="ach-icon" aria-hidden="true">${a.icon}</span>
            <div class="ach-info">
              <strong>${a.title}</strong>
              <small>${a.desc}</small>
            </div>
          </div>
        `;
      }).join('');
    }

    if (careerRecordsList) {
      const medalIcon: Record<MedalTier, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
      careerRecordsList.innerHTML = MAP_ORDER.map((id) => {
        const rec = career.records[id];
        const status = rec
          ? `${'★'.repeat(rec.bestStars)} ${medalIcon[rec.bestMedal]} ${rec.bestTimeSec.toFixed(1)}s · ${rec.bestCargoPct}%`
          : 'Not driven yet';
        return `<div class="rec-row"><strong>${MAP_LABELS[id]}</strong><span>${status}</span></div>`;
      }).join('');
    }
  }

  function setGarageTab(tab: string): void {
    garageTabs.forEach((btn) => {
      const active = btn.dataset.garageTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    ['vehicles', 'upgrades', 'career'].forEach((id) => {
      document.getElementById(`panel-${id}`)?.classList.toggle('hidden', id !== tab);
    });
  }

  function openGarage(tab = 'vehicles'): void {
    audio.init();
    setGarageTab(tab);
    renderGarageDialog();
    if (!garageDialog.open) garageDialog.showModal();
  }

  document.getElementById('btn-garage')?.addEventListener('click', () => {
    closeMpSettings();
    openGarage('vehicles');
  });
  document.getElementById('btn-dash-garage')?.addEventListener('click', () => openGarage('vehicles'));
  document.getElementById('btn-dash-change-truck')?.addEventListener('click', () => openGarage('vehicles'));
  document.getElementById('btn-hud-garage')?.addEventListener('click', () => openGarage('vehicles'));
  document.getElementById('btn-open-garage-summit')?.addEventListener('click', () => {
    summitDialog.close();
    openGarage('vehicles');
  });
  document.getElementById('btn-close-garage')?.addEventListener('click', () => garageDialog.close());
  garageDialog?.addEventListener('click', (e) => {
    if (e.target === garageDialog) garageDialog.close();
  });
  garageTabs.forEach((btn) => {
    btn.addEventListener('click', () => setGarageTab(btn.dataset.garageTab || 'vehicles'));
  });

  garageDialog?.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest('button');
    if (!target) return;

    const selectId = target.dataset.selectVehicle as VehicleId | undefined;
    if (selectId && career.unlockedVehicles.includes(selectId)) {
      audio.playCheckpoint();
      swapActiveVehicle(selectId);
      renderGarageDialog();
      showToast(`Now driving ${getVehicleSpec(selectId).name}!`);
      return;
    }

    const buyVehicleId = target.dataset.buyVehicle as VehicleId | undefined;
    if (buyVehicleId) {
      const spec = getVehicleSpec(buyVehicleId);
      if (!career.unlockedVehicles.includes(buyVehicleId) && career.credits >= spec.unlockCredits) {
        career.credits -= spec.unlockCredits;
        career.unlockedVehicles.push(buyVehicleId);
        audio.playSummitFanfare();
        swapActiveVehicle(buyVehicleId);
        renderGarageDialog();
        showToast(`Unlocked & equipped ${spec.name}!`);
      }
      return;
    }

    const upgradeKey = target.dataset.buyUpgrade as UpgradeKey | undefined;
    if (upgradeKey) {
      const meta = UPGRADE_META[upgradeKey];
      const lv = career.upgrades[upgradeKey];
      if (lv < 3) {
        const cost = meta.costs[lv - 1];
        if (career.credits >= cost) {
          career.credits -= cost;
          career.upgrades[upgradeKey] = lv + 1;
          saveCareer(career);
          audio.playCheckpoint();
          renderGarageDialog();
          showToast(`${meta.name} upgraded to Lv ${lv + 1}!`);
        }
      }
    }
  });

  // Auto-unlock Web Audio smoothly on first user gesture anywhere
  window.addEventListener('pointerdown', () => audio.init(), { passive: true });

  // Keyboard & Pointer Drive Controls
  window.addEventListener('keydown', (e) => {
    audio.init();
    if (summitDialog.open || garageDialog.open || mapDialog.open) return;
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') {
      audio.init();
      if (autoDrive) setAutoDrive(false, true);
      keys.gas = true;
    }
    if (k === 's' || e.key === 'ArrowDown') {
      audio.init();
      if (autoDrive) setAutoDrive(false, true);
      keys.brake = true;
    }
    if (k === 'a' || e.key === 'ArrowLeft') {
      if (autoDrive) setAutoDrive(false, true);
      keys.left = true;
    }
    if (k === 'd' || e.key === 'ArrowRight') {
      if (autoDrive) setAutoDrive(false, true);
      keys.right = true;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (autoDrive) setAutoDrive(false, true);
      keys.handbrake = true;
    }
    if (e.key === 'Shift') {
      audio.init();
      keys.nitro = true;
    }
    if (k === 'p') {
      audio.init();
      if (truckState.summitReached) resetTruck();
      setAutoDrive(!autoDrive);
    }
    if (k === 'c') {
      const order: CameraMode[] = ['chase', 'overlook', 'orbit', 'hood', 'drone'];
      setCameraMode(order[(order.indexOf(camMode) + 1) % order.length]);
    }
    if (k === 'l') toggleLights();
    if (k === 'h') audio.playHorn();
    if (k === 'r') {
      resetTruck();
      showToast('Truck reset to start');
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || e.key === 'ArrowUp') keys.gas = false;
    if (k === 's' || e.key === 'ArrowDown') keys.brake = false;
    if (k === 'a' || e.key === 'ArrowLeft') keys.left = false;
    if (k === 'd' || e.key === 'ArrowRight') keys.right = false;
    if (e.code === 'Space') keys.handbrake = false;
    if (e.key === 'Shift') keys.nitro = false;
  });

  function bindHoldButton(id: string, keyName: keyof typeof keys): void {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (!btn) return;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      audio.init();
      if (autoDrive) setAutoDrive(false, true);
      keys[keyName] = true;
      btn.classList.add('pressed');
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      keys[keyName] = false;
      btn.classList.remove('pressed');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('pointercancel', up);
  }

  bindHoldButton('btn-gas', 'gas');
  bindHoldButton('btn-brake', 'brake');
  bindHoldButton('btn-left', 'left');
  bindHoldButton('btn-right', 'right');
  bindHoldButton('btn-nitro', 'nitro');
  document.getElementById('btn-horn')?.addEventListener('click', () => audio.playHorn());

  // Pass Radar Minimap Renderer
  const radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
  const radarCtx = radarCanvas.getContext('2d');
  const altEl = document.getElementById('alt-val') as HTMLElement;

  function drawRadar(): void {
    if (!radarCtx || radarCanvas.offsetParent === null) return;
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    radarCtx.clearRect(0, 0, w, h);

    const b = world.radarBounds;
    const pad = 12;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const mapX = (wx: number) => w * 0.5 + (wx - cx) * scale;
    const mapY = (wz: number) => h * 0.5 + (wz - cz) * scale;

    // Road spline path
    radarCtx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    radarCtx.lineWidth = 4;
    radarCtx.lineCap = 'round';
    radarCtx.beginPath();
    world.roadSamples.forEach((s, idx) => {
      const px = mapX(s.pt.x);
      const py = mapY(s.pt.z);
      if (idx === 0) radarCtx.moveTo(px, py);
      else radarCtx.lineTo(px, py);
    });
    radarCtx.stroke();

    // Checkpoints
    world.checkpoints.forEach((cp) => {
      radarCtx.fillStyle = cp.reached ? '#22c55e' : '#38bdf8';
      radarCtx.beginPath();
      radarCtx.arc(mapX(cp.pos.x), mapY(cp.pos.z), 3.2, 0, Math.PI * 2);
      radarCtx.fill();
    });

    // Summit marker
    const endPt = world.roadSamples[world.roadSamples.length - 12].pt;
    radarCtx.fillStyle = '#fbbf24';
    radarCtx.beginPath();
    radarCtx.arc(mapX(endPt.x), mapY(endPt.z), 4.2, 0, Math.PI * 2);
    radarCtx.fill();

    // Truck marker & heading
    const tx = mapX(truckState.x);
    const ty = mapY(truckState.z);
    radarCtx.save();
    radarCtx.translate(tx, ty);
    radarCtx.rotate(-truckState.yaw);
    radarCtx.fillStyle = '#fb923c';
    radarCtx.beginPath();
    radarCtx.moveTo(0, 6);
    radarCtx.lineTo(-4.5, -5);
    radarCtx.lineTo(4.5, -5);
    radarCtx.closePath();
    radarCtx.fill();
    radarCtx.restore();
  }

  // Main Simulation Loop
  const clock = new THREE.Clock();
  const camTargetPos = new THREE.Vector3();
  const camLookTarget = new THREE.Vector3();
  let exhaustTimer = 0;
  let dustTimer = 0;

  const speedEl = document.getElementById('speed-val') as HTMLElement;
  const gradeEl = document.getElementById('grade-val') as HTMLElement;
  const progEl = document.getElementById('progress-val') as HTMLElement;
  const progFillEl = document.getElementById('pass-progress-fill') as HTMLElement;
  const edgeEl = document.getElementById('clearance-val') as HTMLElement;
  const timerEl = document.getElementById('timer-val') as HTMLElement;
  const dangerEl = document.getElementById('danger-banner') as HTMLElement;
  const statusDot = document.getElementById('status-dot') as HTMLElement;

  function animate(): void {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    world.updateAnimatedWorld(elapsed);

    if (isOnDashboard) {
      const orbitAng = elapsed * 0.25;
      camTargetPos.set(
        truck.truckRoot.position.x + Math.cos(orbitAng) * 10.5,
        truck.truckRoot.position.y + 4.8,
        truck.truckRoot.position.z + Math.sin(orbitAng) * 10.5
      );
      camera.position.lerp(camTargetPos, 1 - Math.exp(-3.0 * dt));
      camLookTarget.set(truck.truckRoot.position.x, truck.truckRoot.position.y + 1.2, truck.truckRoot.position.z);
      camera.lookAt(camLookTarget);
      renderer.render(scene, camera);
      return;
    }

    // 1. Realistic Heavy 6x6 Truck Driving Physics + Dynamic Hazards
    const curInfo = world.getNearestRoadInfo(truckState.x, truckState.z);
    const dyn = dynamicHazards.update(
      dt,
      elapsed,
      truckState.x,
      truckState.z,
      truckState.yaw,
      truckState.speed,
      curInfo.u
    );

    const fwdDot = Math.sin(truckState.yaw) * curInfo.tan.x + Math.cos(truckState.yaw) * curInfo.tan.z;
    const slopeSin = curInfo.tan.y * fwdDot;
    const gradePct = Math.round(slopeSin * 100);

    const vSpec = getVehicleSpec(career.activeVehicle);
    const engineSpeedMult = 1 + (career.upgrades.engine - 1) * 0.08;
    const enginePullMult = 1 + (career.upgrades.engine - 1) * 0.12;
    const tireGripMult = 1 + (career.upgrades.tires - 1) * 0.15;
    const nitroBurnScale = Math.max(0.62, 1 - (career.upgrades.nitro - 1) * 0.18);
    const nitroBoostMult = 1.28 + (career.upgrades.nitro - 1) * 0.1;

    const usingNitro =
      keys.nitro && (keys.gas || truckState.speed > 1.0) && !keys.handbrake && truckState.nitroFuel > 1.0;
    if (usingNitro) {
      truckState.nitroFuel = Math.max(0, truckState.nitroFuel - 26.0 * nitroBurnScale * dt);
    } else {
      truckState.nitroFuel = Math.min(100, truckState.nitroFuel + 4.5 * (1 + (career.upgrades.nitro - 1) * 0.2) * dt);
    }
    truck.setNitroActive(usingNitro, elapsed);

    const sandFactor = dyn.surface === 'sand' && !usingNitro ? 0.72 : 1.0;
    const maxFwdBase = vSpec.baseMaxSpeed * sandFactor * engineSpeedMult;
    const maxFwd = usingNitro ? maxFwdBase * nitroBoostMult : maxFwdBase;
    const maxRev = -5.5;
    const brakeForce = dyn.surface === 'ice' ? 9.5 : 16.5;
    const surfaceDrag = dyn.surface === 'sand' && !usingNitro ? 6.8 : dyn.surface === 'ice' ? 1.8 : 3.4;
    const drag = keys.handbrake ? 22.0 : surfaceDrag;
    const prevSpeed = truckState.speed;

    let autoGas = false;
    let autoBrake = false;
    let autoSteerTarget = 0;

    if (autoDrive && !truckState.summitReached) {
      const curIdx = Math.round(curInfo.u * (world.roadSamples.length - 1));
      const lookIdx = Math.min(world.roadSamples.length - 1, curIdx + 7);
      const lookSamp = world.roadSamples[lookIdx];
      let targetX = lookSamp.pt.x;
      let targetZ = lookSamp.pt.z;
      for (let h = 0; h < world.hazards.length; h++) {
        const hz = world.hazards[h];
        const hd = Math.hypot(hz.x - truckState.x, hz.z - truckState.z);
        if (hd < 11.0) {
          const rx = -lookSamp.tan.z;
          const rz = lookSamp.tan.x;
          const hzSide = (hz.x - lookSamp.pt.x) * rx + (hz.z - lookSamp.pt.z) * rz;
          const dodge = hzSide >= 0 ? -0.95 : 0.95;
          targetX += rx * dodge;
          targetZ += rz * dodge;
          break;
        }
      }
      const desiredYaw = Math.atan2(targetX - truckState.x, targetZ - truckState.z);
      let yawErr = desiredYaw - truckState.yaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;

      const centerPull = THREE.MathUtils.clamp(-curInfo.signedOffset * 0.14, -0.18, 0.18);
      autoSteerTarget = THREE.MathUtils.clamp(yawErr * 1.65 + centerPull, -0.48, 0.48);
      const cornerSharpness = Math.min(1, Math.abs(yawErr) / 0.55);
      let targetCruise = THREE.MathUtils.lerp(12.6, 6.2, cornerSharpness);
      if (world.speedBreakers?.some((sb) => sb.u > curInfo.u - 0.006 && sb.u - curInfo.u < 0.032)) {
        targetCruise = Math.min(targetCruise, 5.4);
      }

      if (truckState.speed < targetCruise - 0.35) {
        autoGas = true;
      } else if (truckState.speed > targetCruise + 1.2) {
        autoBrake = true;
      }
      truckState.startedRun = true;
    }

    const activeGas = (keys.gas || autoGas || usingNitro) && !keys.handbrake;
    const activeBrake = (keys.brake || autoBrake) && !keys.handbrake;

    // Progressive Heavy Diesel Torque Curve (gradual spool-up from standstill!)
    if (activeGas) {
      truckState.throttleRamp = Math.min(1.0, truckState.throttleRamp + dt * 0.9);
      const speedRatioFwd = Math.max(0, truckState.speed / maxFwd);
      const torqueCurve = (0.36 + 0.64 * truckState.throttleRamp) * (1.0 - 0.32 * speedRatioFwd);
      const nitroPullMult = usingNitro ? 1.48 + (career.upgrades.nitro - 1) * 0.16 : 1.0;
      const basePull = vSpec.basePull * enginePullMult * nitroPullMult;
      const surfacePenalty = dyn.surface === 'sand' && !usingNitro ? 2.2 : 0;
      const netAccel = Math.max(1.1, basePull * torqueCurve - slopeSin * 3.4 - surfacePenalty);
      truckState.speed = Math.min(maxFwd, truckState.speed + netAccel * dt);
      truckState.startedRun = true;
    } else if (activeBrake) {
      truckState.throttleRamp = Math.max(0, truckState.throttleRamp - dt * 2.4);
      truckState.speed = Math.max(maxRev, truckState.speed - brakeForce * dt);
      truckState.startedRun = true;
    } else {
      truckState.throttleRamp = Math.max(0, truckState.throttleRamp - dt * 1.8);
      if (Math.abs(truckState.speed) < 0.14) truckState.speed = 0;
      else truckState.speed -= Math.sign(truckState.speed) * drag * dt;
    }

    if (truckState.startedRun && !truckState.summitReached) {
      truckState.elapsed += dt;
    }

    const accelVisual = (truckState.speed - prevSpeed) / Math.max(dt, 0.001);

    truck.matBrakeLED.emissiveIntensity = activeBrake || keys.handbrake ? 4.8 : lightsOn ? 2.1 : 0.15;
    truck.tailGlow.intensity = activeBrake || keys.handbrake ? 3.6 : lightsOn ? 1.8 : 0;
    truck.matReverseLED.emissiveIntensity = truckState.speed < -0.25 ? 4.0 : 0.15;

    const targetSteer = autoDrive
      ? autoSteerTarget
      : (keys.left ? 0.46 : 0) + (keys.right ? -0.46 : 0);
    const steerResponsiveness =
      (dyn.surface === 'ice' ? 4.8 : dyn.surface === 'wet' ? 7.8 : 11.0) * tireGripMult;
    truckState.steer = THREE.MathUtils.lerp(truckState.steer, targetSteer, 1 - Math.exp(-steerResponsiveness * dt));

    if (Math.abs(truckState.speed) > 0.2) {
      const gripMult = Math.min(
        1.5,
        (dyn.surface === 'ice' ? 0.72 : dyn.surface === 'wet' ? 0.88 : 1.0) * vSpec.baseGrip * tireGripMult
      );
      const turnFactor = (truckState.speed / 5.2) * truckState.steer * gripMult;
      const iceDrift =
        dyn.surface === 'ice' && Math.abs(truckState.speed) > 6.5
          ? Math.sin(elapsed * 4.2) * 0.26 * Math.sign(truckState.steer || 1)
          : 0;
      truckState.yaw += (turnFactor * 1.55 + iceDrift) * dt;
    }

    const nextX = truckState.x + Math.sin(truckState.yaw) * truckState.speed * dt;
    const nextZ = truckState.z + Math.cos(truckState.yaw) * truckState.speed * dt;

    const info = world.getNearestRoadInfo(nextX, nextZ);
    const maxSafeOffset = world.roadHalfWidth - 1.0;
    const noseX = nextX + Math.sin(truckState.yaw) * 1.82;
    const noseZ = nextZ + Math.cos(truckState.yaw) * 1.82;
    const noseInfo = world.getNearestRoadInfo(noseX, noseZ);
    let isEdgeDanger = false;

    if (Math.abs(info.signedOffset) > maxSafeOffset || Math.abs(noseInfo.signedOffset) > world.roadHalfWidth - 0.54) {
      isEdgeDanger = true;
      const clampedOffset =
        Math.sign(info.signedOffset) * Math.min(Math.abs(info.signedOffset), maxSafeOffset - 0.06);
      const rightX = -info.tan.z;
      const rightZ = info.tan.x;
      truckState.x = info.pt.x + rightX * clampedOffset;
      truckState.z = info.pt.z + rightZ * clampedOffset;
      truckState.speed *= 0.9;

      const roadYaw = Math.atan2(info.tan.x, info.tan.z);
      let diff = roadYaw - truckState.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      truckState.yaw += diff * 0.22;

      if (Math.abs(truckState.speed) > 1.8 && elapsed - truckState.lastScrapeTime > 0.65) {
        truckState.scrapes += 1;
        truckState.scrapesSinceCheckpoint += 1;
        truckState.cleanStreak = 0;
        truckState.lastScrapeTime = elapsed;
        document.getElementById('combo-pill')?.classList.add('hidden');
        const impactStrength = Math.min(1.0, Math.abs(truckState.speed) / 14.0);
        truck.joltCargo(
          -Math.sign(info.signedOffset) * (4.5 + impactStrength * 6.0),
          -3.2,
          2.6 + impactStrength * 3.2,
          0.11 + impactStrength * 0.14
        );
        audio.playScrape();
      }
    } else {
      truckState.x = nextX;
      truckState.z = nextZ;
    }

    // Boulder obstacle solid collision (checks both chassis center & front bumper)
    const collFwdX = Math.sin(truckState.yaw);
    const collFwdZ = Math.cos(truckState.yaw);
    const collNoseX = truckState.x + collFwdX * 1.3;
    const collNoseZ = truckState.z + collFwdZ * 1.3;
    for (let h = 0; h < world.hazards.length; h++) {
      const hz = world.hazards[h];
      const dxC = truckState.x - hz.x;
      const dzC = truckState.z - hz.z;
      const distC = Math.hypot(dxC, dzC);
      const dxN = collNoseX - hz.x;
      const dzN = collNoseZ - hz.z;
      const distN = Math.hypot(dxN, dzN);
      const minR = hz.r + 1.02;

      if (distC < minR || distN < minR * 0.92) {
        isEdgeDanger = true;
        const useNose = distN < distC;
        const dx = useNose ? dxN : dxC;
        const dz = useNose ? dzN : dzC;
        const d = Math.max(0.01, useNose ? distN : distC);
        const push = (useNose ? minR * 0.92 : minR) - d + 0.06;
        truckState.x += (dx / d) * push;
        truckState.z += (dz / d) * push;

        if (elapsed - truckState.lastDynamicHitAt > 0.35) {
          truckState.lastDynamicHitAt = elapsed;
          const impactSpd = Math.abs(truckState.speed);
          const rightSide = (dx / d) * -collFwdZ + (dz / d) * collFwdX >= 0 ? 1 : -1;
          truckState.speed = impactSpd > 7.5 ? -truckState.speed * 0.28 : truckState.speed * 0.35;
          bumpVel = Math.max(bumpVel, 2.3 + Math.min(1.6, impactSpd * 0.14));
          impactRoll += rightSide * (0.28 + Math.min(0.32, impactSpd * 0.025));
          impactPitch = -0.16;
          cameraShake = Math.max(cameraShake, 0.42);
          truckState.scrapesSinceCheckpoint += 1;
          truckState.cleanStreak = 0;
          document.getElementById('combo-pill')?.classList.add('hidden');
          truck.joltCargo(rightSide * 7.5, -5.5, 4.8, 0.22);
          audio.playCrash(Math.max(0.65, impactSpd / 12));
          showToast('🪨 Rock Obstacle Impact!');
        }
      }
    }

    // Speed Breaker Bump Physics (hit fast = big bounce & cargo jolt!)
    if (world.speedBreakers) {
      for (let b = 0; b < world.speedBreakers.length; b++) {
        const sb = world.speedBreakers[b];
        if (!sb.hit && Math.hypot(truckState.x - sb.x, truckState.z - sb.z) < sb.r) {
          sb.hit = true;
          const speedKmhNow = Math.abs(truckState.speed) * 4.4;
          if (speedKmhNow >= 32) {
            const severity = Math.min(1.0, (speedKmhNow - 30) / 34);
            bumpVel = 2.6 + severity * 2.8;
            impactPitch = -0.16 - severity * 0.12;
            cameraShake = Math.max(cameraShake, 0.25 + severity * 0.2);
            truck.joltCargo(
              (Math.random() - 0.5) * 6.5,
              -4.2 - severity * 4.0,
              6.5 + severity * 8.5,
              0.22 + severity * 0.42
            );
            audio.playBump(0.65 + severity * 0.45);
            showToast('💥 Speed Breaker Hit! Slow down (< 30 km/h)!');
          } else {
            bumpVel = 1.25;
            audio.playBump(0.38);
            truck.joltCargo(0, -1.2, 2.2, 0);
          }
        }
      }
    }

    // Dynamic Landslide Boulder Solid Hit, Deflection Bounce, Cone Knock & Pickups
    if (dyn.hitDynamicBoulder && dyn.boulderImpact) {
      truckState.lastDynamicHitAt = elapsed;
      truckState.x += dyn.boulderImpact.pushX;
      truckState.z += dyn.boulderImpact.pushZ;
      const spd = Math.abs(truckState.speed);
      truckState.speed = spd > 8.5 ? -1.8 : truckState.speed * 0.3;
      truckState.yaw += dyn.boulderImpact.sideSign * 0.14;
      bumpVel = 3.4;
      impactRoll = THREE.MathUtils.clamp(
        impactRoll + dyn.boulderImpact.sideSign * (0.44 + Math.min(0.3, spd * 0.024)),
        -0.76,
        0.76
      );
      impactRollVel += dyn.boulderImpact.sideSign * 2.2;
      impactPitch = -0.24;
      cameraShake = 0.62;
      truckState.scrapesSinceCheckpoint += 1;
      truckState.cleanStreak = 0;
      document.getElementById('combo-pill')?.classList.add('hidden');
      truck.joltCargo(dyn.boulderImpact.sideSign * 9.5, -7.2, 6.8, 0.26);
      audio.playCrash(Math.min(1.4, Math.max(0.75, dyn.boulderImpact.impactSpeed / 10)));
      showToast('🪨 Boulder Smashed & Deflected!');
    }
    if (dyn.hitCone) {
      truckState.speed *= 0.9;
      bumpVel = Math.max(bumpVel, 0.55);
      truck.joltCargo((Math.random() - 0.5) * 3.0, -1.5, 1.5, 0.04);
      audio.playConeHit();
    }
    if (dyn.collectedPickup === 'nitro') {
      truckState.nitroFuel = Math.min(100, truckState.nitroFuel + 38);
      audio.playPickup('nitro');
      showToast('⚡ +38% Nitro Fuel Collected!');
    } else if (dyn.collectedPickup === 'repair') {
      truck.repairCargo(0.28);
      audio.playPickup('repair');
      showToast('🔧 +28% Cargo Straps Tightened!');
    }

    // Checkpoints
    world.checkpoints.forEach((cp, idx) => {
      if (!cp.reached && info.u >= cp.u) {
        cp.reached = true;
        (cp.ringMesh.material as THREE.MeshStandardMaterial).color.setHex(0xfbbf24);
        (cp.ringMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xf59e0b);
        audio.playCheckpoint();
        if (truckState.scrapesSinceCheckpoint === 0) {
          truckState.cleanStreak += 1;
          const comboEl = document.getElementById('combo-pill');
          if (comboEl) {
            comboEl.textContent = `✨ CLEAN ×${truckState.cleanStreak}`;
            comboEl.classList.remove('hidden');
          }
          showToast(`Checkpoint ${idx + 1}/3 · Clean Sector ×${truckState.cleanStreak}!`);
        } else {
          showToast(`Checkpoint ${idx + 1}/3 cleared!`);
        }
        truckState.scrapesSinceCheckpoint = 0;
      }
    });

    // Live 3D Cargo Physics (scaled by vehicle suspension stability)
    const latAccel = (truckState.speed * truckState.steer * 1.95) / Math.max(1.0, vSpec.baseGrip);
    const bumpAccel =
      Math.sin(truckState.x * 2.4 + truckState.z * 2.4) * Math.min(2.2, Math.abs(truckState.speed) * 0.16) +
      Math.max(0, bumpVel) * 1.6;
    const cargoTel = truck.updateCargo(
      dt,
      latAccel,
      accelVisual,
      bumpAccel,
      scene,
      world.sampleTerrainY
    );
    if (cargoTel.justDroppedLabel) {
      audio.playCargoDrop();
      showToast(`⚠️ ${cargoTel.justDroppedLabel} fell off the vehicle!`);
    }

    // Summit Finish Detection
    if (info.u >= world.finishU && !truckState.summitReached) {
      truckState.summitReached = true;
      truckState.speed = 0;
      if (autoDrive) setAutoDrive(false, true);
      audio.playSummitFanfare();
      spawnSummitConfetti(truck.truckRoot.position);
      const nextIdx = (MAP_ORDER.indexOf(world.id) + 1) % MAP_ORDER.length;
      const nextMapLabel = MAP_LABELS[MAP_ORDER[nextIdx]];
      const evalRes = evaluateRunResult({
        timeSec: truckState.elapsed,
        goldSec: routeTargets.goldSec,
        silverSec: routeTargets.silverSec,
        intactCount: cargoTel.intactCount,
        totalCount: cargoTel.totalCount,
        stabilityPct: cargoTel.stabilityPct,
        scrapes: truckState.scrapes
      });
      const saved = recordCompletedRun(career, world.id, {
        timeSec: truckState.elapsed,
        stars: evalRes.stars,
        medal: evalRes.medal,
        cargoPct: cargoTel.stabilityPct,
        intactCount: cargoTel.intactCount,
        totalCount: cargoTel.totalCount,
        scrapes: truckState.scrapes,
        cleanStreak: truckState.cleanStreak,
        topSpeedKmh: truckState.topSpeedKmh
      });
      career = saved.career;
      refreshMapRecordsUI();

      const sumCredEl = document.getElementById('sum-credits-earned');
      if (sumCredEl) sumCredEl.textContent = `+₡ ${saved.creditsEarned} Earned`;

      const sumUnlockEl = document.getElementById('sum-unlocks');
      if (sumUnlockEl) {
        const unlockParts: string[] = [];
        saved.newlyUnlockedVehicles.forEach((v) => unlockParts.push(`🚗 ${v.name} Unlocked!`));
        saved.newlyUnlockedAchievements.forEach((a) => unlockParts.push(`${a.icon} ${a.title}`));
        if (unlockParts.length > 0) {
          sumUnlockEl.textContent = unlockParts.join(' · ');
          sumUnlockEl.classList.remove('hidden');
        } else {
          sumUnlockEl.classList.add('hidden');
        }
      }

      const medalLabels: Record<MedalTier, string> = {
        gold: '🥇 GOLD MEDAL',
        silver: '🥈 SILVER MEDAL',
        bronze: '🥉 BRONZE MEDAL'
      };
      const medalBadge = document.getElementById('summit-medal-badge') as HTMLElement;
      const starsEl = document.getElementById('summit-stars') as HTMLElement;
      const recEl = document.getElementById('summit-record') as HTMLElement;
      if (medalBadge) medalBadge.textContent = medalLabels[evalRes.medal];
      if (starsEl) {
        starsEl.textContent = '★'.repeat(evalRes.stars) + '☆'.repeat(3 - evalRes.stars);
        starsEl.setAttribute('aria-label', `${evalRes.stars} of 3 stars`);
      }
      if (recEl) recEl.classList.toggle('hidden', !saved.isNewBest);

      (document.getElementById('summit-title') as HTMLElement).textContent = `${world.name} Conquered!`;
      (document.getElementById('summit-sub') as HTMLElement).textContent =
        cargoTel.intactCount === cargoTel.totalCount
          ? 'All expedition cargo delivered safely to the summit outpost.'
          : `${cargoTel.intactCount}/${cargoTel.totalCount} cargo delivered — drive smoother next run for 3★!`;
      if (btnNextStage) {
        btnNextStage.textContent = `Next Stage: ${nextMapLabel} ▶`;
      }
      (document.getElementById('sum-time') as HTMLElement).textContent = `${truckState.elapsed.toFixed(1)}s`;
      (document.getElementById('sum-target') as HTMLElement).textContent = `Gold < ${routeTargets.goldSec}s`;
      (document.getElementById('sum-cargo') as HTMLElement).textContent = `${cargoTel.intactCount}/${cargoTel.totalCount} · ${cargoTel.stabilityPct}%`;
      (document.getElementById('sum-top-speed') as HTMLElement).textContent = `${truckState.topSpeedKmh} km/h`;
      (document.getElementById('sum-scrapes') as HTMLElement).textContent = String(truckState.scrapes);
      if (!summitDialog.open) {
        summitDialog.showModal();
      }
    } else if (info.u >= 0.985 && truckState.speed > 0) {
      truckState.speed = 0;
    } else if (info.u <= 0.01 && truckState.speed < 0) {
      truckState.speed = 0;
    }

    syncTruckTransform(dt, accelVisual);
    sunLight.position.copy(truck.truckRoot.position).add(sunOffset);
    sunLight.target.position.copy(truck.truckRoot.position);
    const skidAmount =
      (keys.handbrake && Math.abs(truckState.speed) > 2.0 ? 1.0 : 0) +
      (dyn.surface === 'ice' && Math.abs(truckState.speed) > 4.0 ? 0.65 : 0) +
      Math.max(0, (Math.abs(truckState.steer) * Math.abs(truckState.speed)) / 6.5 - 0.35);
    audio.updateEngine(
      truckState.speed / maxFwd,
      activeGas,
      activeBrake || keys.handbrake,
      usingNitro,
      skidAmount
    );

    // Exhaust & Tire Dust Particles
    exhaustTimer += dt;
    if (exhaustTimer > 0.18) {
      exhaustTimer = 0;
      const exPos = new THREE.Vector3(-0.84, 1.92, 0.04).applyMatrix4(truck.truckRoot.matrixWorld);
      spawnParticle(
        exPos,
        new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.95, (Math.random() - 0.5) * 0.45),
        0.55,
        exhaustMat,
        0.34,
        0.65
      );
    }

    dustTimer += dt;
    if (Math.abs(truckState.speed) > 2.2 && !info.onBridge && dustTimer > 0.07) {
      dustTimer = 0;
      const kickMat =
        world.particleTheme === 'sand' ? sandMat : world.particleTheme === 'snow' ? snowMat : dustMat;
      [-0.82, 0.82].forEach((side) => {
        const dustPos = new THREE.Vector3(side, 0.16, -1.75).applyMatrix4(truck.truckRoot.matrixWorld);
        spawnParticle(
          dustPos,
          new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 1.1),
          0.55,
          kickMat,
          0.7,
          1.2
        );
      });
    }

    if (world.particleTheme === 'snow' && Math.random() < 0.45) {
      const flakePos = new THREE.Vector3(
        truck.truckRoot.position.x + (Math.random() - 0.5) * 28,
        truck.truckRoot.position.y + 8 + Math.random() * 6,
        truck.truckRoot.position.z + (Math.random() - 0.5) * 28
      );
      spawnParticle(
        flakePos,
        new THREE.Vector3((Math.random() - 0.5) * 0.8, -2.6, (Math.random() - 0.5) * 0.8),
        2.2,
        snowMat,
        0.35,
        0
      );
    }

    for (let i = activeParticles.length - 1; i >= 0; i--) {
      const p = activeParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        activeParticles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.addScalar(p.grow * dt);
    }

    // Update Telemetry HUD
    const speedKmh = Math.round(Math.abs(truckState.speed) * 4.4);
    if (speedKmh > truckState.topSpeedKmh) truckState.topSpeedKmh = speedKmh;
    const pct = Math.min(100, Math.max(0, Math.round((info.u / 0.96) * 100)));

    speedEl.textContent = `${speedKmh} km/h`;
    gradeEl.textContent = `${gradePct >= 0 ? '+' : ''}${gradePct}%`;
    progEl.textContent = `${pct}%`;
    progFillEl.style.width = `${pct}%`;
    timerEl.textContent = `${truckState.elapsed.toFixed(1)}s`;
    altEl.textContent = `ALT ${Math.round(info.pt.y * 12)}m`;

    const warnClose = isEdgeDanger || Math.abs(info.signedOffset) > maxSafeOffset - 0.45;
    edgeEl.textContent = warnClose ? 'TIGHT!' : info.onBridge ? 'BRIDGE' : 'SAFE';
    edgeEl.style.color = warnClose ? '#ef4444' : info.onBridge ? '#38bdf8' : '#22c55e';
    statusDot.style.background = warnClose ? '#ef4444' : '#22c55e';
    statusDot.style.boxShadow = warnClose ? '0 0 8px #ef4444' : '0 0 8px #22c55e';
    dangerEl.classList.toggle('show', warnClose);

    // Nitro Gauge + Dynamic Hazard Alert Banner
    const nitroBarEl = document.getElementById('nitro-bar-fill') as HTMLElement | null;
    const nitroPctEl = document.getElementById('nitro-pct') as HTMLElement | null;
    const hazardBannerEl = document.getElementById('hazard-banner') as HTMLElement | null;
    if (nitroBarEl) nitroBarEl.style.width = `${Math.round(truckState.nitroFuel)}%`;
    if (nitroPctEl) nitroPctEl.textContent = `${Math.round(truckState.nitroFuel)}%`;
    if (hazardBannerEl) {
      let msg = '';
      if (dyn.nearRockfall) msg = '🪨 LANDSLIDE ROCKFALL ZONE — WATCH BOULDERS!';
      else if (dyn.surface === 'ice') msg = '❄️ BLACK ICE PATCH — STEER SMOOTHLY!';
      else if (dyn.surface === 'sand') msg = '🏜️ DEEP SAND — USE NITRO (SHIFT)!';
      else if (dyn.surface === 'wet') msg = '🌊 WET COASTAL SPRAY — REDUCED GRIP!';
      hazardBannerEl.textContent = msg;
      hazardBannerEl.classList.toggle('show', msg.length > 0);
    }

    // Dynamic FOV boost on Nitro
    const targetFov = usingNitro ? 61 : 54;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8 * dt));
      camera.updateProjectionMatrix();
    }

    // Live Cargo Stability + Medal Pace HUD
    const cargoCountEl = document.getElementById('cargo-count');
    const cargoBarEl = document.getElementById('cargo-bar-fill') as HTMLElement | null;
    const cargoPctEl = document.getElementById('cargo-pct') as HTMLElement | null;
    const swayDotEl = document.getElementById('cargo-sway-dot') as HTMLElement | null;
    const paceMedalEl = document.getElementById('pace-medal');
    const paceTextEl = document.getElementById('pace-text');

    if (cargoCountEl) cargoCountEl.textContent = `${cargoTel.intactCount}/${cargoTel.totalCount}`;
    if (cargoPctEl) {
      cargoPctEl.textContent = `${cargoTel.stabilityPct}%`;
      cargoPctEl.style.color =
        cargoTel.stabilityPct > 70 ? '#4ade80' : cargoTel.stabilityPct > 35 ? '#fbbf24' : '#f87171';
    }
    if (cargoBarEl) {
      cargoBarEl.style.width = `${cargoTel.stabilityPct}%`;
      cargoBarEl.style.background =
        cargoTel.stabilityPct > 70 ? '#22c55e' : cargoTel.stabilityPct > 35 ? '#f59e0b' : '#ef4444';
    }
    if (swayDotEl) {
      const swayPx = THREE.MathUtils.clamp(-latAccel * 0.8, -6, 6);
      swayDotEl.style.transform = `translateX(${swayPx.toFixed(1)}px)`;
      swayDotEl.style.background = cargoTel.stressRatio > 0.72 ? '#ef4444' : '#38bdf8';
    }
    if (paceMedalEl && paceTextEl) {
      if (truckState.elapsed <= routeTargets.goldSec) {
        paceMedalEl.textContent = '🥇';
        paceTextEl.textContent = `GOLD < ${routeTargets.goldSec}s`;
      } else if (truckState.elapsed <= routeTargets.silverSec) {
        paceMedalEl.textContent = '🥈';
        paceTextEl.textContent = `SILVER < ${routeTargets.silverSec}s`;
      } else {
        paceMedalEl.textContent = '🥉';
        paceTextEl.textContent = 'BRONZE PACE';
      }
    }

    drawRadar();

    // 2. Camera Positioning
    const fwdX = Math.sin(truckState.yaw);
    const fwdZ = Math.cos(truckState.yaw);

    if (camMode === 'chase') {
      const zoomOut = Math.min(1.8, Math.abs(truckState.speed) * 0.1);
      const shakeX = (Math.random() - 0.5) * cameraShake * 0.65;
      const shakeY = (Math.random() - 0.5) * cameraShake * 0.45;
      camTargetPos.set(
        truck.truckRoot.position.x - fwdX * (7.6 + zoomOut) + shakeX,
        truck.truckRoot.position.y + 3.55 + shakeY,
        truck.truckRoot.position.z - fwdZ * (7.6 + zoomOut)
      );
      camera.position.lerp(camTargetPos, 1 - Math.exp(-6.5 * dt));
      camLookTarget.set(
        truck.truckRoot.position.x + fwdX * 4.8,
        truck.truckRoot.position.y + 1.25 + shakeY * 0.5,
        truck.truckRoot.position.z + fwdZ * 4.8
      );
      camera.lookAt(camLookTarget);
    } else if (camMode === 'hood') {
      const shakeY = (Math.random() - 0.5) * cameraShake * 0.35;
      const isQt = career.activeVehicle === 'qt08';
      const hoodFwd = isQt ? 1.78 : 1.3;
      const hoodY = isQt ? 2.15 : 1.92;
      camera.position.set(
        truck.truckRoot.position.x + fwdX * hoodFwd,
        truck.truckRoot.position.y + hoodY + shakeY,
        truck.truckRoot.position.z + fwdZ * hoodFwd
      );
      camLookTarget.set(
        truck.truckRoot.position.x + fwdX * 15.0,
        truck.truckRoot.position.y + 1.45,
        truck.truckRoot.position.z + fwdZ * 15.0
      );
      camera.lookAt(camLookTarget);
    } else if (camMode === 'drone') {
      const orbitAng = elapsed * 0.35;
      camTargetPos.set(
        truck.truckRoot.position.x + Math.cos(orbitAng) * 14.5,
        truck.truckRoot.position.y + 8.5 + Math.sin(elapsed * 0.7) * 1.4,
        truck.truckRoot.position.z + Math.sin(orbitAng) * 14.5
      );
      camera.position.lerp(camTargetPos, 1 - Math.exp(-3.5 * dt));
      camLookTarget.set(
        truck.truckRoot.position.x,
        truck.truckRoot.position.y + 1.1,
        truck.truckRoot.position.z
      );
      camera.lookAt(camLookTarget);
    } else {
      orbitControls.update();
    }

    renderer.render(scene, camera);
  }

  // Snap camera immediately on frame 0
  const initFwdX = Math.sin(truckState.yaw);
  const initFwdZ = Math.cos(truckState.yaw);
  camera.position.set(
    truck.truckRoot.position.x - initFwdX * 7.6,
    truck.truckRoot.position.y + 3.55,
    truck.truckRoot.position.z - initFwdZ * 7.6
  );
  camera.lookAt(
    truck.truckRoot.position.x + initFwdX * 4.8,
    truck.truckRoot.position.y + 1.25,
    truck.truckRoot.position.z + initFwdZ * 4.8
  );

  animate();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

initMountainPassApp();
