import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ArcticTruck } from './truck';
import { ArcticWorld, getTerrainHeight, getTrailCenterX, OUTPOST_SPACING, setActiveTerrainBiome } from './terrain';
import { ArcticParticles } from './particles';
import { SnowTireTracks } from './tracks';
import { ArcticAtmosphere } from './atmosphere';
import { AvalancheStorm, WinchSystem } from './phase2';
import { BIOME_LIST, BIOMES, LEVELS, LevelDefinition } from './levels';
import { LevelHazards, SurfaceType } from './worldHazards';
import { DynamicHazards } from './dynamicHazards';
import { TacticalMinimap } from './minimap';
import { SoundEngine } from './audio';
import {
  CameraPreset,
  LIVERIES,
  SaveData,
  UPGRADE_CONFIG,
  UpgradeState,
  VEHICLES,
  VehicleId,
  VehicleSpec,
  ViewMode,
  XRayStyle
} from './types';

const STORAGE_KEY = 'qt08_arctic_runner_save_v2';

function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        credits: typeof parsed.credits === 'number' ? parsed.credits : 250,
        bestDistance: typeof parsed.bestDistance === 'number' ? parsed.bestDistance : 0,
        totalDeliveries: typeof parsed.totalDeliveries === 'number' ? parsed.totalDeliveries : 0,
        liveryId: parsed.liveryId || 'arctic',
        activeVehicle: parsed.activeVehicle || 'qt08',
        unlockedVehicles:
          Array.isArray(parsed.unlockedVehicles) && parsed.unlockedVehicles.length > 0
            ? parsed.unlockedVehicles
            : ['qt08'],
        upgrades: {
          motor: parsed.upgrades?.motor ?? 1,
          suspension: parsed.upgrades?.suspension ?? 1,
          battery: parsed.upgrades?.battery ?? 1,
          boost: parsed.upgrades?.boost ?? 1
        },
        levelProgress: parsed.levelProgress || {}
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    credits: 250,
    bestDistance: 0,
    totalDeliveries: 0,
    liveryId: 'arctic',
    activeVehicle: 'qt08',
    unlockedVehicles: ['qt08'],
    upgrades: { motor: 1, suspension: 1, battery: 1, boost: 1 },
    levelProgress: {}
  };
}

function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

class ArcticCargoGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;

  private truck: ArcticTruck;
  private world: ArcticWorld;
  private hazards: LevelHazards;
  private dynamicHazards: DynamicHazards;
  private minimap: TacticalMinimap;
  private particles: ArcticParticles;
  private tracks: SnowTireTracks;
  private atmosphere: ArcticAtmosphere;
  private winch: WinchSystem;
  private avalanche: AvalancheStorm;
  private sound = new SoundEngine();

  private studioGroup = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private arcticFog = new THREE.FogExp2(0xc4d0dc, 0.011);
  private studioBg = new THREE.Color(0xdce2e9);

  // State
  private save: SaveData = loadSave();
  private mode: ViewMode = 'drive';
  private xrayStyle: XRayStyle = 'glass';
  private cameraPreset: CameraPreset = 'profile';
  private explodeSliderValue = 1.0;

  // Campaign Level State (null = Endless Free Roam)
  private currentLevel: LevelDefinition | null = LEVELS[0];
  private selectedRegion = 1;
  private unlockAllChapters = false;
  private lastCheckpointPos: THREE.Vector3 | null = null;
  private missionTimer = 0;
  private missionStarted = false;
  private hullIntegrity = 100;
  private impactCooldown = 0;

  // Smooth cinematic camera swoop
  private camSwoopActive = false;
  private camSwoopTargetPos = new THREE.Vector3();
  private camSwoopTargetLook = new THREE.Vector3();
  private cameraShake = 0;

  // Vehicle physics state
  private truckPos = new THREE.Vector3(getTrailCenterX(0), 0.5, 0);
  private truckVelY = 0;
  private truckYaw = 0;
  private speed = 0;
  private prevSpeed = 0;
  private lateralSlideVel = 0; // Black Ice drift!
  private steerAngle = 0;
  private pitch = 0;
  private roll = 0;
  private pitchVel = 0;
  private rollVel = 0;
  private weightPitch = 0;
  private weightRoll = 0;
  private grounded = true;
  private airTime = 0;
  private wheelCompressions = [0, 0, 0, 0, 0, 0];

  // Run Gameplay state
  private battery = 100;
  private boostEnergy = 100;
  private cargoCount = 0;
  private runDeliveries = 0;
  private runCredits = 0;
  private maxDistance = 0;
  private nextOutpostIndex = 0;
  private isGameOver = false;
  private diffLock = false;

  // Input state
  private keys: Record<string, boolean> = {};
  private touchInput = { left: false, right: false, gas: false, brake: false, boost: false, winch: false };
  private winchOriginTmp = new THREE.Vector3();

  // DOM References
  private elDriveHud = document.getElementById('drive-hud')!;
  private elShowcasePanel = document.getElementById('showcase-panel')!;
  private elExplodedControls = document.getElementById('exploded-controls')!;
  private elXRayControls = document.getElementById('xray-controls')!;
  private elCalloutLayer = document.getElementById('callout-layer')!;
  private elToastContainer = document.getElementById('toast-container')!;
  private elDeliveryBanner = document.getElementById('delivery-banner')!;
  private elGameOverModal = document.getElementById('gameover-modal')!;
  private elMissionsModal = document.getElementById('missions-modal')!;
  private elVictoryModal = document.getElementById('victory-modal')!;

  private elHudCredits = document.getElementById('hud-credits')!;
  private elHudSpeed = document.getElementById('hud-speed')!;
  private elHudBatteryPct = document.getElementById('hud-battery-pct')!;
  private elHudBatteryBar = document.getElementById('hud-battery-bar')!;
  private elHudIntegrityLabel = document.getElementById('hud-integrity-label')!;
  private elHudIntegrityPct = document.getElementById('hud-integrity-pct')!;
  private elHudIntegrityBar = document.getElementById('hud-integrity-bar')!;
  private elHudBoostPct = document.getElementById('hud-boost-pct')!;
  private elHudBoostBar = document.getElementById('hud-boost-bar')!;
  private elHudDistance = document.getElementById('hud-distance')!;
  private elHudAltitude = document.getElementById('hud-altitude')!;
  private elHudGrade = document.getElementById('hud-grade')!;
  private elHudDiffLock = document.getElementById('hud-difflock')!;
  private elHudMissionCode = document.getElementById('hud-mission-code')!;
  private elHudOutpostName = document.getElementById('hud-outpost-name')!;
  private elHudObjectiveLine = document.getElementById('hud-objective-line')!;
  private elHudOutpostDist = document.getElementById('hud-outpost-dist')!;
  private elHudOutpostArrow = document.getElementById('hud-outpost-arrow')!;
  private elHudOutpostProgress = document.getElementById('hud-outpost-progress')!;
  private elHudTimer = document.getElementById('hud-timer')!;
  private elHudCargo = document.getElementById('hud-cargo')!;
  private elSurfacePill = document.getElementById('surface-pill')!;
  private elHazardAlertPill = document.getElementById('hazard-alert-pill')!;
  private elWinchPill = document.getElementById('winch-pill')!;
  private elBtnFieldRepair = document.getElementById('btn-field-repair')!;
  private elBtnXRayRepair = document.getElementById('btn-xray-repair')!;
  private elXRayStatusText = document.getElementById('xray-status-text')!;
  private elAvalancheHud = document.getElementById('avalanche-hud')!;
  private elAvalancheDist = document.getElementById('hud-avalanche-dist')!;
  private elBtnAvalanche = document.getElementById('btn-avalanche')!;

  private calloutElements: Array<{ el: HTMLDivElement; partIdx: number }> = [];
  private clock = new THREE.Clock();
  private elapsed = 0;

  constructor() {
    this.canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = this.studioBg;
    this.scene.fog = this.arcticFog;

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.2, 460);
    this.camera.position.set(11, 5.5, -6);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,
      0.52,
      0.82
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.orbitControls = new OrbitControls(this.camera, this.canvas);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.06;
    this.orbitControls.maxPolarAngle = Math.PI * 0.49;
    this.orbitControls.minDistance = 4.5;
    this.orbitControls.maxDistance = 24;
    this.orbitControls.enabled = false;
    this.orbitControls.addEventListener('start', () => {
      this.camSwoopActive = false;
    });

    this.hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x7b8ea3, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.85);
    this.sunLight.position.set(24, 38, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x88ccff, 0.65);
    rimLight.position.set(-20, 14, -18);
    this.scene.add(rimLight);

    this.buildStudioFloor();
    this.scene.add(this.studioGroup);

    this.world = new ArcticWorld();
    this.scene.add(this.world.group);

    this.hazards = new LevelHazards();
    this.scene.add(this.hazards.group);

    this.dynamicHazards = new DynamicHazards();
    this.scene.add(this.dynamicHazards.group);

    this.minimap = new TacticalMinimap('minimap-canvas');

    this.tracks = new SnowTireTracks();
    this.scene.add(this.tracks.mesh);

    this.particles = new ArcticParticles();
    this.scene.add(this.particles.group);

    this.atmosphere = new ArcticAtmosphere();
    this.scene.add(this.atmosphere.group);

    this.winch = new WinchSystem();
    this.scene.add(this.winch.group);

    this.avalanche = new AvalancheStorm();
    this.scene.add(this.avalanche.group);

    const initialLivery = LIVERIES.find((l) => l.id === this.save.liveryId) || LIVERIES[0];
    this.truck = new ArcticTruck(initialLivery);
    this.truck.setVehicleModel(this.save.activeVehicle);
    this.scene.add(this.truck.root);

    this.initExplodedCallouts();
    this.bindEvents();
    this.renderGarageUI();
    this.startLevel(LEVELS[0], false);
    this.setMode('drive', false);

    this.animate();
  }

  private buildStudioFloor(): void {
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 48),
      new THREE.MeshStandardMaterial({ color: 0xd8dfe8, roughness: 0.72, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.studioGroup.add(floor);

    const grid = new THREE.GridHelper(32, 32, 0x9aa9bc, 0xc3cdd9);
    grid.position.y = 0.015;
    this.studioGroup.add(grid);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 4.55, 64),
      new THREE.MeshBasicMaterial({ color: 0x1b6fe5, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.studioGroup.add(ring);

    this.studioGroup.visible = false;
  }

  private initExplodedCallouts(): void {
    this.elCalloutLayer.innerHTML = '';
    this.calloutElements = [];
    this.truck.explodables.forEach((part, idx) => {
      if (!part.label) return;
      const div = document.createElement('div');
      div.className = 'callout-tag';
      div.innerHTML = `<span class="callout-dot"></span><span>${part.label}</span>`;
      this.elCalloutLayer.appendChild(div);
      this.calloutElements.push({ el: div, partIdx: idx });
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(w, h);
    });

    window.addEventListener('keydown', (e) => {
      this.sound.init();
      const code = e.code;
      this.keys[code] = true;

      if (code === 'Space' && this.mode === 'drive') {
        e.preventDefault();
        this.diffLock = !this.diffLock;
        this.sound.playClick();
        this.showToast(this.diffLock ? '6×6 DIFF-LOCK ENGAGED' : '6×6 AUTO TRACTION', this.diffLock);
      } else if (code === 'KeyE' && this.mode === 'drive') {
        this.tryToggleRoverHook();
      } else if (code === 'KeyF' && this.hullIntegrity < 99) {
        this.openXRayFieldRepair();
      } else if (code === 'KeyL') {
        this.openMissionsModal();
      } else if (code === 'KeyC' && this.mode === 'drive') {
        this.cycleCamera();
      } else if (code === 'KeyT' && this.mode === 'drive') {
        this.cycleAtmosphere();
      } else if (code === 'KeyV') {
        this.toggleAvalancheMode();
      } else if (code === 'KeyR' && this.mode === 'drive' && !this.isGameOver) {
        this.recoverTruck();
      } else if (code === 'KeyM') {
        this.toggleMute();
      } else if (code === 'Digit1') {
        this.setMode('drive');
      } else if (code === 'Digit2') {
        this.setMode('showcase');
      } else if (code === 'Digit3') {
        this.setMode('exploded');
      } else if (code === 'Digit4') {
        this.setMode('xray');
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    const settingsModal = document.getElementById('settings-modal') as HTMLDialogElement | null;
    const openSettings = () => {
      if (!settingsModal) return;
      if (typeof settingsModal.showModal === 'function') {
        if (!settingsModal.open) settingsModal.showModal();
      } else {
        settingsModal.setAttribute('open', '');
      }
    };
    const closeSettings = () => {
      if (!settingsModal) return;
      if (typeof settingsModal.close === 'function') {
        if (settingsModal.open) settingsModal.close();
      } else {
        settingsModal.removeAttribute('open');
      }
    };

    document.getElementById('btn-settings')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      openSettings();
    });
    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      this.sound.playClick();
      closeSettings();
    });
    if (settingsModal && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e: PointerEvent) => {
        const r = settingsModal.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      settingsModal.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      settingsModal.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) closeSettings(); });
    }

    document.getElementById('btn-back-drive')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.setMode('drive');
    });

    document.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.init();
        this.sound.playClick();
        const m = btn.dataset.mode as ViewMode;
        if (m) {
          this.setMode(m);
          closeSettings();
        }
      });
    });

    document.getElementById('btn-missions')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.openMissionsModal();
    });

    document.getElementById('btn-close-missions')!.addEventListener('click', () => {
      this.sound.playClick();
      this.elMissionsModal.classList.add('hidden');
    });

    document.getElementById('btn-unlock-all')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.unlockAllChapters = !this.unlockAllChapters;
      const btn = document.getElementById('btn-unlock-all')!;
      btn.classList.toggle('active', this.unlockAllChapters);
      btn.textContent = this.unlockAllChapters ? '🔓 All 50 Open' : '🔓 Unlock All 50';
      this.renderMissionsModal();
      this.showToast(this.unlockAllChapters ? 'ALL 50 CHAPTERS UNLOCKED!' : 'SEQUENTIAL MODE RESTORED');
    });

    document.getElementById('btn-free-roam')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.elMissionsModal.classList.add('hidden');
      this.startLevel(null, true);
    });

    this.elBtnFieldRepair.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.openXRayFieldRepair();
    });

    this.elBtnXRayRepair.addEventListener('click', () => {
      this.sound.init();
      if (this.hullIntegrity >= 100) return;
      const cost = this.save.credits >= 25 ? 25 : 0;
      this.save.credits -= cost;
      persistSave(this.save);
      this.hullIntegrity = 100;
      this.sound.playRepair();
      this.updateXRayRepairUI();
      this.elHudCredits.textContent = String(this.save.credits);
      this.showToast('HULL & SUSPENSION RESTORED 100%!');
      setTimeout(() => {
        if (this.mode === 'xray') this.setMode('drive', false);
      }, 650);
    });

    this.elBtnAvalanche.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.toggleAvalancheMode();
    });

    document.getElementById('btn-weather')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      if (this.mode !== 'drive') this.setMode('drive', false);
      this.cycleAtmosphere();
    });

    document.getElementById('btn-camera')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.cycleCamera();
    });

    document.getElementById('btn-snapshot')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.captureShareCard();
    });

    document.getElementById('btn-mute')!.addEventListener('click', () => {
      this.sound.init();
      this.toggleMute();
    });

    document.getElementById('btn-difflock-toggle')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.diffLock = !this.diffLock;
      this.elHudDiffLock.textContent = this.diffLock ? 'DIFF-LOCK ON' : '6×6 AUTO';
      this.elHudDiffLock.classList.toggle('locked', this.diffLock);
      this.showToast(this.diffLock ? '6×6 DIFF-LOCK ENGAGED' : 'DIFF-LOCK DISENGAGED');
    });

    const touchModeKey = 'qt08_touch_mode';
    const applyTouchMode = (mode: 'auto' | 'on' | 'off') => {
      document.body.classList.toggle('force-touch', mode === 'on');
      document.body.classList.toggle('hide-touch', mode === 'off');
      const lbl = document.getElementById('label-touch-mode');
      if (lbl) lbl.textContent = `Touch: ${mode === 'auto' ? 'Auto' : mode === 'on' ? 'On' : 'Off'}`;
    };
    const savedTouchMode = (localStorage.getItem(touchModeKey) as 'auto' | 'on' | 'off' | null) || 'auto';
    applyTouchMode(savedTouchMode);
    document.getElementById('btn-touch-toggle')?.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      const cur = (localStorage.getItem(touchModeKey) as 'auto' | 'on' | 'off' | null) || 'auto';
      const next = cur === 'auto' ? 'on' : cur === 'on' ? 'off' : 'auto';
      localStorage.setItem(touchModeKey, next);
      applyTouchMode(next);
    });

    const slider = document.getElementById('explode-slider') as HTMLInputElement;
    const pct = document.getElementById('explode-pct')!;
    slider.addEventListener('input', () => {
      const val = Number(slider.value);
      this.explodeSliderValue = val / 100;
      pct.textContent = `${val}%`;
      if (this.mode === 'exploded') {
        this.truck.setExplodeTarget(this.explodeSliderValue);
      }
    });

    const btnGlass = document.getElementById('btn-xray-glass')!;
    const btnWire = document.getElementById('btn-xray-wire')!;
    btnGlass.addEventListener('click', () => {
      this.sound.playClick();
      this.xrayStyle = 'glass';
      btnGlass.classList.add('active');
      btnWire.classList.remove('active');
      if (this.mode === 'xray') this.truck.setXRayMode(true, 'glass');
    });
    btnWire.addEventListener('click', () => {
      this.sound.playClick();
      this.xrayStyle = 'wireframe';
      btnWire.classList.add('active');
      btnGlass.classList.remove('active');
      if (this.mode === 'xray') this.truck.setXRayMode(true, 'wireframe');
    });

    // Victory Modal buttons
    document.getElementById('btn-next-mission')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.elVictoryModal.classList.add('hidden');
      const idx = this.currentLevel ? LEVELS.findIndex((l) => l.id === this.currentLevel!.id) : -1;
      const next = LEVELS[idx + 1] || LEVELS[0];
      this.startLevel(next, true);
    });
    document.getElementById('btn-replay-mission')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.elVictoryModal.classList.add('hidden');
      this.startLevel(this.currentLevel, true);
    });

    // Game Over Modal buttons
    document.getElementById('btn-retry')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.startLevel(this.currentLevel, true);
    });
    document.getElementById('btn-open-garage')!.addEventListener('click', () => {
      this.sound.init();
      this.sound.playClick();
      this.elGameOverModal.classList.add('hidden');
      this.setMode('showcase');
    });

    const bindTouch = (id: string, key: keyof typeof this.touchInput) => {
      const el = document.getElementById(id)!;
      const on = (e: Event) => {
        e.preventDefault();
        this.sound.init();
        this.touchInput[key] = true;
        if (key === 'winch') this.tryToggleRoverHook();
      };
      const off = (e: Event) => {
        e.preventDefault();
        this.touchInput[key] = false;
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindTouch('touch-left', 'left');
    bindTouch('touch-right', 'right');
    bindTouch('touch-gas', 'gas');
    bindTouch('touch-brake', 'brake');
    bindTouch('touch-boost', 'boost');
    bindTouch('touch-winch', 'winch');
  }

  private isLevelUnlocked(levelId: number): boolean {
    if (this.unlockAllChapters || levelId <= 1) return true;
    return (this.save.levelProgress[levelId - 1]?.stars ?? 0) > 0;
  }

  private openMissionsModal(): void {
    if (this.currentLevel) {
      this.selectedRegion = this.currentLevel.region;
    }
    this.renderMissionsModal();
    this.elMissionsModal.classList.remove('hidden');
  }

  private renderMissionsModal(): void {
    const totalStars = Object.values(this.save.levelProgress).reduce((acc, p) => acc + (p.stars || 0), 0);
    const totalEl = document.getElementById('campaign-stars-total');
    if (totalEl) totalEl.textContent = `★ ${totalStars}/${LEVELS.length * 3}`;

    const tabs = document.getElementById('chapter-tabs')!;
    tabs.innerHTML = '';
    const shortLabels = ['R1 ALPINE', 'R2 HIMALAYA', 'R3 VOLCANIC', 'R4 CANYON', 'R5 AURORA'];
    BIOME_LIST.forEach((b, idx) => {
      const btn = document.createElement('button');
      btn.className = `chapter-tab ${this.selectedRegion === b.regionNum ? 'active' : ''}`;
      btn.textContent = shortLabels[idx];
      btn.title = `${b.title} (${b.subtitle})`;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.selectedRegion = b.regionNum;
        this.renderMissionsModal();
      });
      tabs.appendChild(btn);
    });

    const list = document.getElementById('missions-list')!;
    list.innerHTML = '';
    const regionLevels = LEVELS.filter((l) => l.region === this.selectedRegion);

    for (const lvl of regionLevels) {
      const unlocked = this.isLevelUnlocked(lvl.id);
      const prog = this.save.levelProgress[lvl.id];
      const stars = prog?.stars ?? 0;
      const starStr = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      const isActive = this.currentLevel?.id === lvl.id;

      const row = document.createElement('div');
      row.className = `mission-row ${isActive ? 'active' : ''} ${!unlocked ? 'locked' : ''}`;
      row.innerHTML = `
        <div class="mission-row-left">
          <div class="mission-row-head">
            <span class="mission-tag">${lvl.code}</span>
            <strong>${lvl.name}</strong>
            <span class="diff-badge ${lvl.difficulty}">${lvl.difficulty}</span>
          </div>
          <p class="mission-row-brief">${lvl.briefing}</p>
          <div class="mission-row-stars">${unlocked ? starStr : '🔒 COMPLETE PREVIOUS CHAPTER'} ${
            prog?.bestTime
              ? `<span style="font-size:10px;color:#98a8bc;letter-spacing:0">• BEST ${prog.bestTime.toFixed(1)}s</span>`
              : ''
          }</div>
        </div>
        <button class="mission-play-btn" ${!unlocked ? 'disabled' : ''}>
          ${!unlocked ? 'LOCKED' : isActive ? 'RESTART' : 'LAUNCH'}
        </button>
      `;
      row.querySelector('button')!.addEventListener('click', () => {
        if (!unlocked) return;
        this.sound.init();
        this.sound.playClick();
        this.elMissionsModal.classList.add('hidden');
        this.startLevel(lvl, true);
      });
      list.appendChild(row);
    }
  }

  private openXRayFieldRepair(): void {
    this.setMode('xray', false);
    this.updateXRayRepairUI();
    this.showToast('X-RAY DIAGNOSTICS • CLICK REPAIR BELOW', true);
  }

  private updateXRayRepairUI(): void {
    const damaged = this.hullIntegrity < 99;
    this.elBtnXRayRepair.classList.toggle('hidden', !damaged);
    if (damaged) {
      this.elXRayStatusText.textContent = `HULL ${Math.round(this.hullIntegrity)}% • REPAIR NEEDED`;
      this.elXRayStatusText.style.color = '#ff4a32';
      const costText = this.save.credits >= 25 ? '25 ₡' : 'FREE';
      this.elBtnXRayRepair.textContent = `🔧 EXECUTE FIELD REPAIR (RESTORE 100% HULL • ${costText})`;
    } else {
      this.elXRayStatusText.textContent = 'HV SYSTEMS 100% NOMINAL';
      this.elXRayStatusText.style.color = '#22e58b';
    }
  }

  private tryToggleRoverHook(): void {
    if (!this.hazards.roverPos || this.hazards.roverHooked) return;
    const dist = this.hazards.roverPos.distanceTo(this.truckPos);
    if (dist < 15) {
      this.hazards.roverHooked = true;
      this.sound.playRepair();
      this.showToast('SCOUT ROVER R-04 HOOKED! TOW IT TO BASE!', true);
      this.elHudObjectiveLine.textContent = 'TOW SCOUT ROVER R-04 SAFELY TO EXTRACTION BASE';
    }
  }

  private startLevel(level: LevelDefinition | null, notify: boolean): void {
    this.currentLevel = level;
    this.isGameOver = false;
    this.elGameOverModal.classList.add('hidden');
    this.elVictoryModal.classList.add('hidden');

    // Apply Biome Terrain Profile, Sky Palette & Dynamic Region HUD Theme!
    const biomeCfg = level ? BIOMES[level.biome] : BIOMES.alpine;
    setActiveTerrainBiome(biomeCfg, level ? level.ridgeWidth : 22);
    this.atmosphere.setBiomePalette(biomeCfg.skyBg, biomeCfg.sunColor, biomeCfg.fogDensity);
    this.particles.setBiomeTheme(biomeCfg.id);
    document.getElementById('app')!.setAttribute('data-biome', biomeCfg.id);

    this.world.setActiveLevel(level);
    this.world.reset();
    this.hazards.loadLevel(level);
    this.dynamicHazards.loadLevel(level);
    this.tracks.clear();

    const startX = getTrailCenterX(0);
    const startY = getTerrainHeight(startX, 0);
    this.truckPos.set(startX, startY, 0);
    this.truckVelY = 0;
    this.truckYaw = 0;
    this.speed = 0;
    this.prevSpeed = 0;
    this.lateralSlideVel = 0;
    this.steerAngle = 0;
    this.pitch = 0;
    this.roll = 0;
    this.pitchVel = 0;
    this.rollVel = 0;
    this.weightPitch = 0;
    this.weightRoll = 0;
    this.grounded = true;
    this.airTime = 0;

    this.battery = 100;
    this.boostEnergy = 100;
    this.hullIntegrity = 100;
    this.lastCheckpointPos = null;
    this.missionTimer = 0;
    this.missionStarted = false;
    this.cargoCount = level?.fragileCargo ? 2 : 0;
    this.truck.setCargoCount(this.cargoCount);
    this.runDeliveries = 0;
    this.runCredits = 0;
    this.maxDistance = 0;
    this.nextOutpostIndex = 0;

    if (level) {
      this.atmosphere.setPreset(level.atmosphere);
      this.avalanche.enabled = Boolean(level.hasAvalanche);
      this.elBtnAvalanche.classList.toggle('active', this.avalanche.enabled);
      this.elAvalancheHud.classList.toggle('hidden', !this.avalanche.enabled);
      this.avalanche.reset(0);

      this.elHudMissionCode.textContent = level.code;
      this.elHudOutpostName.textContent = level.name.toUpperCase();
      this.elHudObjectiveLine.textContent = level.objectiveText;
      this.elHudIntegrityLabel.textContent = level.fragileCargo ? 'CRYO-CORE' : 'HULL';
    } else {
      this.elHudMissionCode.textContent = 'FREE ROAM';
      this.elHudObjectiveLine.textContent = 'ENDLESS ARCTIC EXPEDITION • DELIVER TO OUTPOSTS';
      this.elHudIntegrityLabel.textContent = 'HULL';
      this.avalanche.reset(0);
    }

    this.world.updateTerrainCenter(startX, 0);
    if (this.mode !== 'drive') {
      this.setMode('drive', false);
    }
    this.updateHUD();
    if (notify) {
      this.showToast(level ? `${level.code}: ${level.name.toUpperCase()}` : 'ENDLESS FREE ROAM LAUNCHED');
    }
  }

  private getActiveVehicleSpec(): VehicleSpec {
    return VEHICLES.find((v) => v.id === this.save.activeVehicle) || VEHICLES[0];
  }

  private toggleAvalancheMode(): void {
    this.avalanche.enabled = !this.avalanche.enabled;
    this.elBtnAvalanche.classList.toggle('active', this.avalanche.enabled);
    this.elAvalancheHud.classList.toggle('hidden', !this.avalanche.enabled);
    if (this.avalanche.enabled) {
      this.avalanche.reset(this.truckPos.z);
      if (this.mode !== 'drive') this.setMode('drive', false);
      this.showToast('AVALANCHE CHASE ACTIVE • 2× CREDITS!', true);
    } else {
      this.showToast('AVALANCHE CHASE DISABLED');
    }
  }

  private cycleAtmosphere(): void {
    const label = this.atmosphere.cyclePreset();
    this.showToast(`SKY: ${label}`, this.atmosphere.currentPreset === 'sunset');
  }

  private setMode(nextMode: ViewMode, showHint = true): void {
    const prevWasDrive = this.mode === 'drive';
    this.mode = nextMode;

    document.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === nextMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const isDrive = nextMode === 'drive';
    document.getElementById('btn-back-drive')?.classList.toggle('hidden', isDrive);
    this.elDriveHud.classList.toggle('hidden', !isDrive);
    this.elShowcasePanel.classList.toggle('hidden', nextMode !== 'showcase');
    this.elExplodedControls.classList.toggle('hidden', nextMode !== 'exploded');
    this.elXRayControls.classList.toggle('hidden', nextMode !== 'xray');
    this.elCalloutLayer.classList.toggle('hidden', nextMode !== 'exploded');

    this.world.group.visible = isDrive;
    this.hazards.group.visible = isDrive;
    this.dynamicHazards.group.visible = isDrive;
    this.tracks.mesh.visible = isDrive;
    this.studioGroup.visible = !isDrive;
    this.scene.fog = isDrive ? this.arcticFog : null;
    this.truck.setHeadlightsEnabled(isDrive, this.atmosphere.currentHeadlightMult);

    this.truck.setExplodeTarget(nextMode === 'exploded' ? this.explodeSliderValue : 0);
    this.truck.setXRayMode(nextMode === 'xray', this.xrayStyle);
    if (nextMode === 'xray') this.updateXRayRepairUI();

    this.bloomPass.strength = nextMode === 'xray' ? 0.58 : isDrive ? 0.42 : 0.24;

    this.orbitControls.enabled = !isDrive;
    if (!isDrive) {
      this.scene.background = this.studioBg;
      this.sunLight.color.setHex(0xffffff);
      this.sunLight.intensity = 1.8;
      this.hemiLight.color.setHex(0xeef6ff);
      this.hemiLight.groundColor.setHex(0x8fa1b5);
      this.hemiLight.intensity = 1.15;

      this.truck.root.position.set(0, 0, 0);
      this.truck.root.rotation.set(0, Math.PI * 0.18, 0);
      this.truck.bodyTiltGroup.rotation.set(0, 0, 0);
      this.wheelCompressions.fill(0);

      if (prevWasDrive) {
        this.camera.position.set(-7, 6.5, 11);
      }
      this.camSwoopTargetLook.set(0, 1.55, 0);
      if (nextMode === 'exploded') {
        this.camSwoopTargetPos.set(9.8, 5.4, 8.8);
      } else if (nextMode === 'xray') {
        this.camSwoopTargetPos.set(7.8, 3.2, 6.2);
      } else {
        this.camSwoopTargetPos.set(8.2, 3.6, 6.4);
      }
      this.camSwoopActive = true;

      this.renderGarageUI();
      if (showHint && nextMode === 'exploded') {
        this.showToast('DRAG TO ORBIT • STAGGERED ASSEMBLY WAVE');
      }
    } else {
      this.camSwoopActive = false;
      this.scene.background = this.atmosphere.currentBg;
      if (this.isGameOver) {
        this.startLevel(this.currentLevel, false);
      }
      this.truck.root.position.copy(this.truckPos);
      this.truck.root.rotation.set(0, this.truckYaw, 0);
    }
  }

  private cycleCamera(): void {
    const order: CameraPreset[] = ['profile', 'chase', 'cinematic'];
    const nextIdx = (order.indexOf(this.cameraPreset) + 1) % order.length;
    this.cameraPreset = order[nextIdx];
    const labels: Record<CameraPreset, string> = {
      profile: 'CAMERA: 3/4 EXPEDITION',
      chase: 'CAMERA: REAR CHASE',
      cinematic: 'CAMERA: LOW SNOW ANGLE'
    };
    this.showToast(labels[this.cameraPreset]);
  }

  private toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    document.getElementById('icon-sound-on')!.classList.toggle('hidden', next);
    document.getElementById('icon-sound-off')!.classList.toggle('hidden', !next);
    const lbl = document.getElementById('label-mute-state');
    if (lbl) lbl.textContent = next ? 'Sound: Off' : 'Sound: On';
    this.showToast(next ? 'AUDIO MUTED' : 'AUDIO ENABLED');
  }

  private sampleWorldGroundHeight(x: number, z: number): number {
    const ice = this.dynamicHazards.sampleThinIceHeight(x, z);
    if (ice !== null) return ice.height;
    return this.hazards.sampleGroundHeight(x, z);
  }

  private recoverTruck(): void {
    this.dynamicHazards.resetThinIceSlabs();
    if (this.lastCheckpointPos) {
      this.truckPos.set(this.lastCheckpointPos.x, this.lastCheckpointPos.y + 0.6, this.lastCheckpointPos.z);
      this.showToast('RESPAWNED AT LAST CHECKPOINT', true);
    } else {
      const safeZ = Math.max(0, this.truckPos.z - 10);
      const cx = getTrailCenterX(safeZ);
      const groundY = this.sampleWorldGroundHeight(cx, safeZ);
      this.truckPos.set(cx, groundY + 0.6, safeZ);
      this.showToast('RECOVERED TO TRAIL', true);
    }
    this.truckVelY = 0;
    this.speed = 0;
    this.lateralSlideVel = 0;
    this.pitch = 0;
    this.roll = 0;
    this.truckYaw = 0;
  }

  private renderGarageUI(): void {
    const activeSpec = this.getActiveVehicleSpec();
    document.getElementById('garage-vehicle-title')!.textContent = activeSpec.name.toUpperCase();
    document.getElementById('garage-vehicle-tag')!.textContent = activeSpec.tag;

    this.elHudCredits.textContent = String(this.save.credits);
    document.getElementById('stat-best-dist')!.textContent = `${Math.round(this.save.bestDistance)}m`;
    document.getElementById('stat-total-deliveries')!.textContent = String(this.save.totalDeliveries);

    const vehicleList = document.getElementById('vehicle-list')!;
    vehicleList.innerHTML = '';
    for (const v of VEHICLES) {
      const unlocked = this.save.unlockedVehicles.includes(v.id);
      const equipped = this.save.activeVehicle === v.id;
      const card = document.createElement('div');
      card.className = `vehicle-card ${equipped ? 'active' : ''}`;
      card.innerHTML = `
        <div class="vehicle-info">
          <span class="vehicle-name">${v.name}</span>
          <span class="vehicle-meta">${v.tag} • SPD ${Math.round(v.speedMult * 100)}% • TRQ ${Math.round(v.torqueMult * 100)}%</span>
        </div>
        <button class="vehicle-btn ${equipped ? 'equipped' : ''}" ${!unlocked && this.save.credits < v.cost ? 'disabled' : ''}>
          ${equipped ? 'EQUIPPED' : unlocked ? 'SELECT' : `UNLOCK ${v.cost} ₡`}
        </button>
      `;
      const btn = card.querySelector('button')!;
      btn.addEventListener('click', () => {
        if (equipped) return;
        this.sound.init();
        if (unlocked) {
          this.sound.playClick();
          this.save.activeVehicle = v.id as VehicleId;
          this.truck.setVehicleModel(v.id);
          persistSave(this.save);
          this.renderGarageUI();
          this.showToast(`EQUIPPED: ${v.name.toUpperCase()}`);
        } else if (this.save.credits >= v.cost) {
          this.sound.playDeliveryFanfare();
          this.save.credits -= v.cost;
          this.save.unlockedVehicles.push(v.id);
          this.save.activeVehicle = v.id;
          this.truck.setVehicleModel(v.id);
          persistSave(this.save);
          this.renderGarageUI();
          this.showToast(`UNLOCKED ${v.name.toUpperCase()}!`, true);
        }
      });
      vehicleList.appendChild(card);
    }

    const swatchRow = document.getElementById('livery-swatches')!;
    swatchRow.innerHTML = '';
    for (const liv of LIVERIES) {
      const btn = document.createElement('button');
      btn.className = `swatch-btn ${this.save.liveryId === liv.id ? 'active' : ''}`;
      btn.title = liv.name;
      btn.style.background = `linear-gradient(135deg, ${liv.bodyHex} 50%, ${liv.chassisHex} 50%)`;
      btn.addEventListener('click', () => {
        this.sound.init();
        this.sound.playClick();
        this.save.liveryId = liv.id;
        this.truck.applyLivery(liv);
        persistSave(this.save);
        this.renderGarageUI();
        this.showToast(`LIVERY: ${liv.name.toUpperCase()}`);
      });
      swatchRow.appendChild(btn);
    }

    const list = document.getElementById('upgrade-list')!;
    list.innerHTML = '';
    for (const cfg of UPGRADE_CONFIG) {
      const lvl = this.save.upgrades[cfg.key];
      const isMax = lvl >= 5;
      const cost = Math.round(cfg.baseCost * Math.pow(1.55, lvl - 1));

      const item = document.createElement('div');
      item.className = 'upgrade-item';
      const pips = Array.from({ length: 5 }, (_, i) => `<span class="pip ${i < lvl ? 'filled' : ''}"></span>`).join('');

      item.innerHTML = `
        <div class="upgrade-top">
          <span class="upgrade-name">${cfg.label}</span>
          <span class="upgrade-lvl">LVL ${lvl}/5</span>
        </div>
        <div class="upgrade-pips">${pips}</div>
        <button class="upgrade-buy-btn" ${isMax || this.save.credits < cost ? 'disabled' : ''}>
          ${isMax ? 'MAXED OUT' : `UPGRADE • ${cost} ₡`}
        </button>
      `;

      const buyBtn = item.querySelector('button')!;
      buyBtn.addEventListener('click', () => {
        if (isMax || this.save.credits < cost) return;
        this.sound.init();
        this.sound.playDeliveryFanfare();
        this.save.credits -= cost;
        this.save.upgrades[cfg.key] = (lvl + 1) as UpgradeState[typeof cfg.key];
        persistSave(this.save);
        this.renderGarageUI();
        this.showToast(`${cfg.label.toUpperCase()} → LVL ${lvl + 1}`);
      });

      list.appendChild(item);
    }
  }

  private showToast(message: string, orange = false): void {
    const el = document.createElement('div');
    el.className = `toast ${orange ? 'orange' : ''}`;
    el.textContent = message;
    this.elToastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2100);
  }

  private showDeliveryBanner(stationName: string, rewardText: string): void {
    document.getElementById('delivery-title')!.textContent = stationName;
    document.getElementById('delivery-reward')!.textContent = rewardText;
    this.elDeliveryBanner.classList.remove('hidden');
    setTimeout(() => {
      this.elDeliveryBanner.classList.add('hidden');
    }, 2800);
  }

  private captureShareCard(): void {
    this.composer.render();
    const w = this.canvas.width;
    const h = this.canvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(this.canvas, 0, 0);

    const barH = Math.max(68, Math.round(h * 0.11));
    const grad = ctx.createLinearGradient(0, h - barH * 1.4, 0, h);
    grad.addColorStop(0, 'rgba(14, 19, 27, 0)');
    grad.addColorStop(1, 'rgba(14, 19, 27, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - barH * 1.4, w, barH * 1.4);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(barH * 0.34)}px "Space Grotesk", sans-serif`;
    ctx.fillText('QT-08 ARCTIC CARGO RUNNER', 28, h - barH * 0.48);

    ctx.fillStyle = '#38e8ff';
    ctx.font = `700 ${Math.round(barH * 0.24)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${this.currentLevel ? this.currentLevel.code + ' ' + this.currentLevel.name.toUpperCase() : 'FREE ROAM'}  •  BEST: ${Math.round(this.save.bestDistance)}m`,
      28,
      h - barH * 0.18
    );

    const link = document.createElement('a');
    link.download = `qt08-arctic-runner-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    this.showToast('SHARE CARD SAVED!');
  }

  private applyHullDamage(amount: number, point?: THREE.Vector3): void {
    if (this.impactCooldown > 0 || this.isGameOver) return;
    this.impactCooldown = 0.55;
    const mult = this.currentLevel?.fragileCargo ? 1.55 : 1.0;
    this.hullIntegrity = Math.max(0, this.hullIntegrity - amount * mult);
    this.sound.playImpact();
    this.cameraShake = Math.max(this.cameraShake, 0.28);

    if (point) {
      for (let i = 0; i < 16; i++) {
        this.particles.emitSpray(
          point,
          new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 5, (Math.random() - 0.5) * 8),
          0xff8833,
          0.5
        );
      }
    }

    if (this.hullIntegrity <= 0) {
      const title = this.currentLevel?.fragileCargo ? 'CRYO-CORE SHATTERED' : 'CHASSIS CRITICAL FAILURE';
      this.triggerGameOver(title, 'Too much impact damage! Avoid boulders or use [F] X-Ray Field Repair mid-run.');
    }
  }

  private updateDrivePhysics(dt: number): void {
    if (this.isGameOver) {
      this.sound.updateEngine(0, false, false, false);
      return;
    }

    if (this.impactCooldown > 0) this.impactCooldown -= dt;

    const gas = Boolean(this.keys['KeyW'] || this.keys['ArrowUp'] || this.touchInput.gas);
    const brake = Boolean(this.keys['KeyS'] || this.keys['ArrowDown'] || this.touchInput.brake);
    const left = Boolean(this.keys['KeyA'] || this.keys['ArrowLeft'] || this.touchInput.left);
    const right = Boolean(this.keys['KeyD'] || this.keys['ArrowRight'] || this.touchInput.right);
    const wantBoost = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchInput.boost);
    const wantWinch = Boolean(this.keys['KeyE'] || this.touchInput.winch);

    if (gas || brake || wantWinch) {
      this.missionStarted = true;
    }
    if (this.missionStarted) {
      this.missionTimer += dt;
    }

    const vSpec = this.getActiveVehicleSpec();
    const damagePenalty = this.hullIntegrity < 50 ? 0.78 : 1.0;
    const towPenalty = this.hazards.roverHooked ? 0.84 : 1.0;

    const motorBonus = (1 + (this.save.upgrades.motor - 1) * 0.14) * vSpec.torqueMult * damagePenalty * towPenalty;
    const speedBonus = (1 + (this.save.upgrades.motor - 1) * 0.12) * vSpec.speedMult * damagePenalty * towPenalty;
    const suspBonus = 1 + (this.save.upgrades.suspension - 1) * 0.14;
    const batteryDrainScale = 1 / ((1 + (this.save.upgrades.battery - 1) * 0.18) * vSpec.batteryMult);
    const boostPower = (1 + (this.save.upgrades.boost - 1) * 0.16) * vSpec.boostMult;

    // Check surface type (Snow / Bridge / Deep Snow / Black Ice / Crevasse)
    const surface: SurfaceType = this.hazards.getSurfaceType(this.truckPos.x, this.truckPos.z);
    if (surface === 'deep_snow') {
      this.elSurfacePill.classList.remove('hidden', 'ice');
      this.elSurfacePill.textContent = this.diffLock
        ? 'DEEP SNOW • 6×6 DIFF-LOCK ACTIVE'
        : '⚠ DEEP SNOW BOG • PRESS [SPACE] DIFF-LOCK!';
    } else if (surface === 'black_ice') {
      this.elSurfacePill.classList.remove('hidden');
      this.elSurfacePill.classList.add('ice');
      this.elSurfacePill.textContent = '❄ BLACK ICE • LOW GRIP DRIFT ZONE';
    } else if (surface === 'bridge') {
      this.elSurfacePill.classList.remove('hidden');
      this.elSurfacePill.classList.add('ice');
      this.elSurfacePill.textContent = 'BRIDGE DECK • KEEP STRAIGHT!';
    } else {
      this.elSurfacePill.classList.add('hidden');
    }

    // Check Stranded Rover proximity prompt (Level 3)
    const nearUnhookedRover =
      this.hazards.roverPos && !this.hazards.roverHooked && this.hazards.roverPos.distanceTo(this.truckPos) < 15;

    // SnowRunner Winch Grappling Cable
    const winchOrigin = this.truck.getWinchOriginWorld(this.winchOriginTmp);
    const winchState = this.winch.update(
      winchOrigin,
      this.truckPos,
      this.truckYaw,
      this.world.winchAnchors,
      wantWinch && !nearUnhookedRover,
      this.elapsed,
      true
    );

    if (nearUnhookedRover) {
      this.elWinchPill.classList.remove('hidden');
      this.elWinchPill.classList.add('pulling');
      this.elWinchPill.innerHTML = '🚜 PRESS <kbd>E</kbd> TO HOOK ROVER R-04!';
    } else {
      this.elWinchPill.classList.toggle('hidden', !winchState.ready);
      this.elWinchPill.classList.toggle('pulling', winchState.pulling);
      if (winchState.pulling) {
        this.elWinchPill.innerHTML = '⚡ WINCH PULLING';
      } else if (winchState.ready) {
        this.elWinchPill.innerHTML = '🪝 WINCH READY <kbd>E</kbd>';
      }
    }

    const boosting = wantBoost && gas && this.boostEnergy > 2 && this.battery > 0;
    if (boosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * (28 / boostPower));
      this.cameraShake = Math.max(this.cameraShake, 0.08);
    } else {
      this.boostEnergy = Math.min(100, this.boostEnergy + dt * 11 * boostPower);
    }

    const targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
    const maxSteer = 0.44;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer * maxSteer, Math.min(1, dt * 8));

    const fwdX = Math.sin(this.truckYaw);
    const fwdZ = Math.cos(this.truckYaw);
    const hFront = this.sampleWorldGroundHeight(this.truckPos.x + fwdX * 2.1, this.truckPos.z + fwdZ * 2.1);
    const hBack = this.sampleWorldGroundHeight(this.truckPos.x - fwdX * 2.1, this.truckPos.z - fwdZ * 2.1);
    const slopeSin = THREE.MathUtils.clamp((hFront - hBack) / 4.2, -0.75, 0.75);

    // Update Living Dynamic Hazards: Rockslides, Cracking Thin Ice & Mountain Crosswinds!
    const dynState = this.dynamicHazards.update(
      dt,
      this.elapsed,
      this.truckPos,
      this.particles,
      true,
      () => this.sound.playIceCrack(),
      () => {
        this.sound.playRockslideRumble();
        this.cameraShake = Math.max(this.cameraShake, 0.16);
      }
    );

    if (dynState.rockHit) {
      this.truckPos.x += dynState.rockPushX;
      this.truckPos.z += dynState.rockPushZ;
      this.speed *= 0.45;
      this.applyHullDamage(18, dynState.rockImpactPoint || this.truckPos);
      this.showToast('⚠ HIT BY FALLING ROCKSLIDE!', true);
    } else if (dynState.rockDodged) {
      this.addCredits(25);
      this.sound.playPickup(true);
      this.showToast('🔥 ROCKSLIDE DODGE! +25 ₡');
    }

    // Dynamic Hazard Alert Pill priority: Cracking Ice > Rockslide > Crosswind
    if (dynState.onCrackingIce) {
      this.elHazardAlertPill.className = 'hazard-alert-pill ice';
      this.elHazardAlertPill.textContent = '❄ THIN ICE CRACKING — KEEP MOVING!';
    } else if (dynState.rockslideWarning) {
      this.elHazardAlertPill.className = 'hazard-alert-pill';
      this.elHazardAlertPill.textContent = '⚠ ROCKSLIDE AHEAD — DODGE BOULDERS!';
    } else if (dynState.crosswindDir !== 0) {
      this.elHazardAlertPill.className = 'hazard-alert-pill wind';
      const arrow = dynState.crosswindDir > 0 ? '▶' : '◀';
      this.elHazardAlertPill.textContent = `💨 CROSSWIND ${arrow} ${dynState.crosswindKmh} KM/H`;
    } else {
      this.elHazardAlertPill.classList.add('hidden');
    }

    // Deep Snow significantly bogs down speed unless Diff-Lock is ON!
    const deepSnowMult = surface === 'deep_snow' ? (this.diffLock ? 0.85 : 0.42) : 1.0;
    const maxSpeed = (this.diffLock ? 15.5 : 22.5) * speedBonus * deepSnowMult * (boosting ? 1.38 : 1.0);
    const accel = (this.diffLock ? 21 : 16.5) * motorBonus * deepSnowMult * (boosting ? 1.65 : 1.0);
    const gravitySlope = -slopeSin * (this.diffLock ? 7.5 : 13.5);

    this.prevSpeed = this.speed;
    if (winchState.pulling && winchState.anchor) {
      this.speed += 22 * dt;
      const toAnchorAngle = Math.atan2(winchState.anchor.x - this.truckPos.x, winchState.anchor.z - this.truckPos.z);
      let angleDiff = toAnchorAngle - this.truckYaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.truckYaw += THREE.MathUtils.clamp(angleDiff, -0.6, 0.6) * dt * 2.2;
    } else if (gas) {
      this.speed += (accel + gravitySlope) * dt;
    } else if (brake) {
      if (this.speed > 1.2) {
        this.speed -= (surface === 'black_ice' ? 11 : 24) * dt;
      } else {
        this.speed -= 10.5 * motorBonus * dt;
      }
    } else {
      this.speed += gravitySlope * dt;
      const drag = surface === 'black_ice' ? 0.35 : surface === 'deep_snow' ? 3.2 : 1.4;
      this.speed *= Math.max(0, 1 - dt * drag);
    }

    this.speed = THREE.MathUtils.clamp(this.speed, -9.5, maxSpeed);
    const longitudinalAccel = (this.speed - this.prevSpeed) / Math.max(0.016, dt);

    const turnFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 4.5, 0, 1);
    const dirSign = this.speed >= 0 ? 1 : -1;
    this.truckYaw += this.steerAngle * 1.75 * turnFactor * dirSign * dt;

    // Black Ice Lateral Drift!
    if (surface === 'black_ice') {
      this.lateralSlideVel = THREE.MathUtils.lerp(
        this.lateralSlideVel,
        -this.steerAngle * this.speed * 0.45,
        Math.min(1, dt * 2.2)
      );
    } else {
      this.lateralSlideVel = THREE.MathUtils.lerp(this.lateralSlideVel, 0, Math.min(1, dt * 6.5));
    }

    const targetWeightPitch = THREE.MathUtils.clamp(-longitudinalAccel * 0.0042 - (boosting ? 0.045 : 0), -0.095, 0.095);
    const lateralG = this.steerAngle * this.speed * 0.18;
    const targetWeightRoll = THREE.MathUtils.clamp(lateralG * 0.038, -0.11, 0.11);
    this.weightPitch = THREE.MathUtils.lerp(this.weightPitch, targetWeightPitch, Math.min(1, dt * 8));
    this.weightRoll = THREE.MathUtils.lerp(this.weightRoll, targetWeightRoll, Math.min(1, dt * 7));

    const nextFwdX = Math.sin(this.truckYaw);
    const nextFwdZ = Math.cos(this.truckYaw);
    const rightX = Math.cos(this.truckYaw);
    const rightZ = -Math.sin(this.truckYaw);

    // Apply Mountain Crosswind lateral push when gusting!
    this.truckPos.x += (nextFwdX * this.speed + rightX * this.lateralSlideVel + dynState.crosswindForce * 2.6) * dt;
    this.truckPos.z += (nextFwdZ * this.speed + rightZ * this.lateralSlideVel) * dt;

    // Real Collidable 3D Boulder Resolution!
    const col = this.hazards.resolveBoulderCollisions(this.truckPos);
    if (col.hit) {
      this.truckPos.x += col.pushX;
      this.truckPos.z += col.pushZ;
      const impactSpeed = Math.abs(this.speed);
      this.speed *= -0.25;
      if (impactSpeed > 3.5) {
        this.applyHullDamage(Math.min(28, impactSpeed * 1.55), col.impactPoint);
      }
    }

    const trailCenter = getTrailCenterX(this.truckPos.z);
    const lateralDelta = this.truckPos.x - trailCenter;
    if (Math.abs(lateralDelta) > 36) {
      this.truckPos.x = trailCenter + Math.sign(lateralDelta) * 36;
      this.speed *= 0.92;
    }

    let avgGroundY = 0;
    const wheelGrounds: number[] = [];
    for (let i = 0; i < this.truck.wheelPositions.length; i++) {
      const wp = this.truck.wheelPositions[i];
      const wx = this.truckPos.x + rightX * wp.x + nextFwdX * wp.z;
      const wz = this.truckPos.z + rightZ * wp.x + nextFwdZ * wp.z;
      const gy = this.sampleWorldGroundHeight(wx, wz);
      wheelGrounds.push(gy);
      avgGroundY += gy;
    }
    avgGroundY /= 6;

    // Check Crevasse Fall, Thin Ice Collapse Fall, OR Mountain Cliff Drop-Off!
    const centerIce = this.dynamicHazards.sampleThinIceHeight(this.truckPos.x, this.truckPos.z);
    const fellThroughIce = Boolean(centerIce?.fallen && this.truckPos.y < centerIce.height + 4.5);

    const offMountainCliff =
      this.currentLevel &&
      this.currentLevel.ridgeStyle !== 'valley' &&
      Math.abs(lateralDelta) > this.currentLevel.ridgeWidth + 4.5 &&
      this.truckPos.y < 5.5;

    if (
      (surface === 'crevasse' && this.truckPos.y < getTerrainHeight(this.truckPos.x, this.truckPos.z) - 4.2) ||
      fellThroughIce ||
      offMountainCliff
    ) {
      if (this.lastCheckpointPos && this.hullIntegrity > 25) {
        this.applyHullDamage(22, this.truckPos);
        this.recoverTruck();
      } else {
        this.triggerGameOver(
          fellThroughIce
            ? 'FELL THROUGH CRACKED ICE'
            : offMountainCliff
            ? 'FELL OFF MOUNTAIN CLIFF'
            : 'FELL INTO GLACIER RIVER',
          fellThroughIce
            ? 'The thin glacier ice collapsed beneath your tires! Never slow down on cracking ice.'
            : offMountainCliff
            ? 'You slid off the razor-thin mountain ridge! Stay centered between the cliff beacons.'
            : 'You slipped off the timber bridge! Use the tactical radar to align with the bridge entry.'
        );
      }
      return;
    }

    if (this.truckPos.y > avgGroundY + 0.14 || this.truckVelY > 0.2) {
      this.truckVelY -= 24 * dt;
      this.truckPos.y += this.truckVelY * dt;
      if (this.truckPos.y <= avgGroundY) {
        this.truckPos.y = avgGroundY;
        const impactVel = Math.abs(this.truckVelY);
        this.cameraShake = Math.max(this.cameraShake, Math.min(0.32, impactVel * 0.025));
        if (impactVel > 4.5) {
          const landCol =
            this.currentLevel?.biome === 'volcanic'
              ? 0x5c534e
              : this.currentLevel?.biome === 'canyon'
              ? 0xd6966b
              : 0xf2f8ff;
          this.particles.emitLandingShockwave(this.truckPos, landCol);
        }
        if (this.currentLevel?.fragileCargo && impactVel > 9.5) {
          this.applyHullDamage(impactVel * 1.1, this.truckPos);
          this.showToast('HARD LANDING • CRYO-CORE DAMAGED!', true);
        } else if (this.airTime > 0.55) {
          const bonus = Math.round(this.airTime * 30);
          this.addCredits(bonus);
          this.showToast(`AIR TIME ${this.airTime.toFixed(1)}s  +${bonus} ₡`);
        }
        this.truckVelY = 0;
        this.grounded = true;
        this.airTime = 0;
      } else {
        this.grounded = false;
        this.airTime += dt;
      }
    } else {
      const verticalDelta = (avgGroundY - this.truckPos.y) / Math.max(0.016, dt);
      if (this.speed > 14 && verticalDelta < -4.2) {
        this.truckVelY = 3.2;
        this.grounded = false;
      } else {
        this.truckPos.y = THREE.MathUtils.lerp(this.truckPos.y, avgGroundY, Math.min(1, dt * 16));
        this.truckVelY = 0;
        this.grounded = true;
      }
    }

    const frontAvg = (wheelGrounds[0] + wheelGrounds[1]) * 0.5;
    const rearAvg = (wheelGrounds[4] + wheelGrounds[5]) * 0.5;
    const leftAvg = (wheelGrounds[0] + wheelGrounds[2] + wheelGrounds[4]) / 3;
    const rightAvg = (wheelGrounds[1] + wheelGrounds[3] + wheelGrounds[5]) / 3;

    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(frontAvg - rearAvg, 4.04), -0.45, 0.45);
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(leftAvg - rightAvg, 2.64), -0.42, 0.42);

    const springK = 34 * suspBonus;
    const damp = 8.5 * Math.sqrt(suspBonus);
    this.pitchVel += ((targetPitch - this.pitch) * springK - this.pitchVel * damp) * dt;
    this.rollVel += ((targetRoll - this.roll) * springK - this.rollVel * damp) * dt;
    this.pitch += this.pitchVel * dt;
    this.roll += this.rollVel * dt;

    // Biome-aware soft fluffy tire snow/ash/dust plumes + flying 3D snow clumps!
    const biomeId = this.currentLevel?.biome || 'alpine';
    const basePlumeHex =
      surface === 'black_ice'
        ? 0xbff6ff
        : biomeId === 'volcanic'
        ? 0x544b48
        : biomeId === 'canyon'
        ? 0xd99262
        : 0xf4faff;

    const absSpeed = Math.abs(this.speed);
    const speedFactor = THREE.MathUtils.clamp(absSpeed / 18, 0, 1.35);
    const isSkidding = brake && absSpeed > 4;
    const isDrifting = Math.abs(this.lateralSlideVel) > 1.8 || (Math.abs(this.steerAngle) > 0.2 && absSpeed > 8);

    for (let i = 0; i < 6; i++) {
      const diff = wheelGrounds[i] - this.truckPos.y;
      const targetComp = this.grounded ? THREE.MathUtils.clamp(diff * 0.55, -0.32, 0.34) : -0.26;
      this.wheelCompressions[i] = THREE.MathUtils.lerp(this.wheelCompressions[i], targetComp, Math.min(1, dt * 18));

      if (this.grounded && absSpeed > 1.4 && surface !== 'bridge') {
        const emitProb =
          (surface === 'deep_snow' ? 0.72 : boosting ? 0.65 : isSkidding || isDrifting ? 0.58 : 0.34) *
          Math.max(0.35, speedFactor);

        if (Math.random() < emitProb) {
          const wp = this.truck.wheelPositions[i];
          // Spawn right behind bottom-rear contact patch of each tire!
          const wx = this.truckPos.x + rightX * wp.x + nextFwdX * (wp.z - 0.52);
          const wz = this.truckPos.z + rightZ * wp.x + nextFwdZ * (wp.z - 0.52);
          const wy = wheelGrounds[i] + 0.22;

          const sideKick = (wp.isLeft ? -1 : 1) * (0.7 + Math.random() * 1.1);
          const puffColor = boosting ? 0xb5f5ff : biomeId === 'volcanic' && Math.random() < 0.25 ? 0xff7833 : basePlumeHex;
          const puffScale = surface === 'deep_snow' ? 1.45 : isSkidding ? 1.25 : 1.0;

          this.particles.emitPuff(
            new THREE.Vector3(wx, wy, wz),
            new THREE.Vector3(
              -nextFwdX * this.speed * 0.22 + rightX * sideKick + (Math.random() - 0.5) * 1.4,
              1.1 + speedFactor * 1.7 + Math.random() * 1.2,
              -nextFwdZ * this.speed * 0.22 + rightZ * sideKick + (Math.random() - 0.5) * 1.4
            ),
            puffColor,
            0.65 + Math.random() * 0.45,
            0.85 * puffScale,
            (2.4 + speedFactor * 1.1) * puffScale,
            1.4,
            2.4
          );

          // Kick up crisp 3D snow/dirt clumps from the mid & rear knobby tires!
          if (!wp.isFront && Math.random() < 0.42) {
            this.particles.emitClump(
              new THREE.Vector3(wx, wy + 0.1, wz),
              new THREE.Vector3(
                -nextFwdX * this.speed * 0.32 + rightX * sideKick * 1.3 + (Math.random() - 0.5) * 2.2,
                2.8 + speedFactor * 3.2 + Math.random() * 1.8,
                -nextFwdZ * this.speed * 0.32 + rightZ * sideKick * 1.3 + (Math.random() - 0.5) * 2.2
              ),
              0.75 + Math.random() * 0.75
            );
          }
        }
      }
    }

    // Subtle cold-air frost vapor rising gently from rear twin exhaust nozzles!
    if (Math.random() < (gas ? 0.35 : 0.14)) {
      const exSide = Math.random() < 0.5 ? -0.42 : 0.42;
      const exX = this.truckPos.x + rightX * exSide - nextFwdX * 3.35;
      const exZ = this.truckPos.z + rightZ * exSide - nextFwdZ * 3.35;
      this.particles.emitPuff(
        new THREE.Vector3(exX, this.truckPos.y + 0.98, exZ),
        new THREE.Vector3(
          -nextFwdX * (1.8 + absSpeed * 0.15) + (Math.random() - 0.5) * 0.5,
          0.95 + Math.random() * 0.5,
          -nextFwdZ * (1.8 + absSpeed * 0.15) + (Math.random() - 0.5) * 0.5
        ),
        boosting ? 0x62f2ff : 0xe0ecf8,
        0.55,
        0.45,
        1.45,
        -0.8, // warm vapor rises gently!
        2.5
      );
    }

    if (surface !== 'bridge') {
      this.tracks.stampIfMoved(this.truckPos, this.truckYaw, this.grounded, getTerrainHeight);
    }

    // Subtle engine idle tremor when stationary for tactile realism
    const idleTremor = absSpeed < 0.8 ? Math.sin(this.elapsed * 34) * 0.008 : 0;
    this.truck.root.position.set(this.truckPos.x, this.truckPos.y + idleTremor, this.truckPos.z);
    this.truck.root.rotation.set(0, this.truckYaw, 0);
    this.truck.bodyTiltGroup.rotation.set(this.pitch + this.weightPitch, 0, this.roll + this.weightRoll);

    const spinDelta = (this.speed * dt) / this.truck.wheelRadius;
    this.truck.updateVisuals(
      dt,
      this.wheelCompressions,
      this.steerAngle,
      spinDelta,
      boosting,
      brake,
      this.elapsed,
      longitudinalAccel,
      lateralG + dynState.crosswindForce * 5.2
    );
    this.truck.setHeadlightsEnabled(true, this.atmosphere.currentHeadlightMult);
    this.hazards.update(dt, this.elapsed, this.truckPos, this.truckYaw);

    this.sound.updateEngine(this.speed / 22, gas, boosting, true);

    const baseDrain = (gas ? 1.45 : 0.25) + (boosting ? 2.0 : 0);
    this.battery = Math.max(0, this.battery - baseDrain * batteryDrainScale * dt);
    if (this.battery <= 0 && Math.abs(this.speed) < 0.8) {
      this.triggerGameOver();
    }

    if (this.truckPos.z > this.maxDistance) {
      this.maxDistance = this.truckPos.z;
      if (this.maxDistance > this.save.bestDistance) {
        this.save.bestDistance = this.maxDistance;
      }
    }
    this.world.updateTerrainCenter(this.truckPos.x, this.truckPos.z);
    this.world.ensureWorldAhead(this.truckPos.z);

    // Collectibles (wider 4.9m pickup radius + guaranteed clear of boulders!)
    for (const item of this.world.collectibles) {
      if (item.collected) continue;
      if (item.position.distanceTo(this.truckPos) < 4.9) {
        item.collected = true;
        item.mesh.visible = false;
        if (item.type === 'energy') {
          this.battery = Math.min(100, this.battery + 24);
          this.boostEnergy = Math.min(100, this.boostEnergy + 35);
          this.addCredits(15);
          this.sound.playPickup(true);
          this.showToast('+24% BATTERY  •  +15 ₡');
        } else {
          this.cargoCount += 1;
          this.truck.setCargoCount(this.cargoCount);
          this.addCredits(35);
          this.sound.playPickup(false);
          this.showToast(`CARGO STACKED ON ROOF (×${this.cargoCount})  •  +35 ₡`, true);
        }
        this.particles.emitCelebrationBurst(item.position);
      }
    }

    // Check 3D Checkpoint / Relay Gates!
    for (const cp of this.hazards.checkpoints) {
      if (cp.reached) continue;
      const d = Math.hypot(cp.pos.x - this.truckPos.x, cp.pos.z - this.truckPos.z);
      if (d < 8.5) {
        cp.reached = true;
        cp.beaconMat.color.setHex(0x22e58b);
        this.lastCheckpointPos = cp.pos.clone();
        this.battery = Math.min(100, this.battery + 35);
        this.sound.playPickup(true);
        this.particles.emitCelebrationBurst(cp.pos);
        const total = this.hazards.checkpoints.length;
        const done = this.hazards.checkpoints.filter((c) => c.reached).length;
        this.showToast(`CHECKPOINT ${done}/${total} • +35% BATTERY • SAVED!`);
      }
    }

    // Check Mountain Courier Pickup Depot!
    if (this.hazards.courierPos && !this.hazards.courierPickedUp) {
      const dc = Math.hypot(this.hazards.courierPos.x - this.truckPos.x, this.hazards.courierPos.z - this.truckPos.z);
      if (dc < 6.8) {
        this.hazards.courierPickedUp = true;
        this.cargoCount += 2;
        this.truck.setCargoCount(this.cargoCount);
        this.sound.playDeliveryFanfare();
        this.particles.emitCelebrationBurst(this.hazards.courierPos);
        this.elHudObjectiveLine.textContent = 'COURIER PARCEL LOADED! DELIVER SAFELY TO SUMMIT OUTPOST';
        this.showToast('📦 COURIER PARCEL LOADED ON ROOF!', true);
      }
    }

    // Campaign Mission Goal Check vs Endless Free Roam Outposts
    if (this.currentLevel && this.hazards.goalPosition) {
      const distGoal = Math.hypot(
        this.hazards.goalPosition.x - this.truckPos.x,
        this.hazards.goalPosition.z - this.truckPos.z
      );
      if (distGoal < 9.5) {
        const missedRelays =
          this.currentLevel.type === 'relay' && this.hazards.checkpoints.some((c) => !c.reached);
        if (this.currentLevel.rescueRoverZ && !this.hazards.roverHooked) {
          this.showToast('YOU LEFT ROVER R-04 BEHIND! GO BACK & HOOK IT [E]!', true);
        } else if (this.currentLevel.courierPickupZ && !this.hazards.courierPickedUp) {
          this.showToast('PICK UP THE COURIER PARCEL AT THE MOUNTAIN DEPOT FIRST!', true);
        } else if (missedRelays) {
          this.showToast('ACTIVATE ALL RELAY GATES TO COMPLETE CIRCUIT!', true);
        } else {
          this.completeCampaignMission();
          return;
        }
      }
    } else {
      const targetOutpost = this.world.outposts[this.nextOutpostIndex];
      if (targetOutpost && !targetOutpost.reached) {
        const dist2D = Math.hypot(
          targetOutpost.position.x - this.truckPos.x,
          targetOutpost.position.z - this.truckPos.z
        );
        if (dist2D < 9.5) {
          targetOutpost.reached = true;
          this.nextOutpostIndex += 1;
          this.runDeliveries += 1;
          this.save.totalDeliveries += 1;
          const reward = 120 + this.cargoCount * 45;
          this.addCredits(reward);
          this.battery = 100;
          this.boostEnergy = 100;
          this.cargoCount = 0;
          this.truck.setCargoCount(0);
          persistSave(this.save);

          const nextSky = this.atmosphere.cyclePreset();
          this.sound.playDeliveryFanfare();
          this.particles.emitCelebrationBurst(targetOutpost.position);
          this.showDeliveryBanner(targetOutpost.name, `+${reward} ₡  •  ENTERING ${nextSky}`);
        }
      }
    }

    // Rolling Avalanche Storm Wall
    const avState = this.avalanche.update(dt, this.elapsed, this.truckPos, true);
    if (this.avalanche.enabled) {
      const distInt = Math.max(0, Math.round(avState.distanceBehind));
      this.elAvalancheDist.textContent = `${distInt}m`;
      this.elAvalancheHud.classList.toggle('danger', avState.distanceBehind < 24);
      if (avState.distanceBehind < 26) {
        this.cameraShake = Math.max(this.cameraShake, (1 - avState.distanceBehind / 26) * 0.16);
      }
      if (avState.caught) {
        this.triggerGameOver(
          'BURIED BY AVALANCHE',
          'The Arctic snowstorm overtook your rig! Use Turbo Boost or Winch to outrun it.'
        );
      }
    }

    this.sunLight.position.set(this.truckPos.x + 24, this.truckPos.y + 38, this.truckPos.z + 18);
    this.sunLight.target.position.copy(this.truckPos);

    this.updateDriveCamera(dt, boosting);
    this.updateHUD(slopeSin);

    // Render Live Tactical Minimap
    const activeGoal = this.currentLevel
      ? this.hazards.goalPosition
      : this.world.outposts[this.nextOutpostIndex]?.position || null;
    this.minimap.render(
      this.truckPos,
      this.truckYaw,
      this.hazards,
      this.dynamicHazards,
      activeGoal,
      this.avalanche.enabled,
      this.avalanche.wallZ
    );
  }

  private completeCampaignMission(): void {
    if (!this.currentLevel) return;
    this.isGameOver = true;
    this.sound.updateEngine(0, false, false, false);
    this.sound.playDeliveryFanfare();
    if (this.hazards.goalPosition) {
      this.particles.emitCelebrationBurst(this.hazards.goalPosition);
    }

    const lvl = this.currentLevel;
    const underPar = this.missionTimer <= lvl.parTime;
    const highIntegrity = this.hullIntegrity >= 80;
    const stars = 1 + (underPar ? 1 : 0) + (highIntegrity ? 1 : 0);
    const reward = lvl.rewardCredits + this.cargoCount * 35 + (stars === 3 ? 60 : 0);

    const prev = this.save.levelProgress[lvl.id];

    this.save.credits += reward;
    this.save.totalDeliveries += 1;
    this.save.levelProgress[lvl.id] = {
      stars: Math.max(prev?.stars ?? 0, stars),
      bestTime: prev?.bestTime ? Math.min(prev.bestTime, this.missionTimer) : this.missionTimer
    };
    persistSave(this.save);
    this.elHudCredits.textContent = String(this.save.credits);

    document.getElementById('vic-title')!.textContent = `${lvl.code}: ${lvl.name.toUpperCase()}`;
    document.getElementById('vic-stars')!.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    document.getElementById('vic-criteria')!.innerHTML = `
      <span>✅ Mission Complete</span>
      <span>${underPar ? '✅' : '⬜'} Under Par Time (${lvl.parTime}s)</span>
      <span>${highIntegrity ? '✅' : '⬜'} Integrity ≥ 80%</span>
    `;
    document.getElementById('vic-time')!.textContent = `${this.missionTimer.toFixed(1)}s`;
    document.getElementById('vic-integrity')!.textContent = `${Math.round(this.hullIntegrity)}%`;
    document.getElementById('vic-reward')!.textContent = `+${reward} ₡`;

    const isLast = lvl.id === LEVELS[LEVELS.length - 1].id;
    document.getElementById('btn-next-mission')!.textContent = isLast ? 'Replay Campaign →' : 'Next Mission →';
    this.elVictoryModal.classList.remove('hidden');
  }

  private addCredits(amount: number): void {
    const finalAmt = this.avalanche.enabled ? amount * 2 : amount;
    this.save.credits += finalAmt;
    this.runCredits += finalAmt;
    this.elHudCredits.textContent = String(this.save.credits);
    persistSave(this.save);
  }

  private triggerGameOver(
    title = 'EXPEDITION HALTED',
    subtitle = 'Your battery ran dry in the Arctic tundra. Upgrade in Showcase or launch a fresh run!'
  ): void {
    this.isGameOver = true;
    this.sound.updateEngine(0, false, false, false);
    persistSave(this.save);
    this.elGameOverModal.querySelector('.modal-title')!.textContent = title;
    this.elGameOverModal.querySelector('.modal-sub')!.textContent = subtitle;
    document.getElementById('go-dist')!.textContent = `${Math.round(this.maxDistance)}m`;
    document.getElementById('go-deliveries')!.textContent = String(this.runDeliveries);
    document.getElementById('go-credits')!.textContent = `+${this.runCredits} ₡`;
    this.elGameOverModal.classList.remove('hidden');
  }

  private updateDriveCamera(dt: number, boosting: boolean): void {
    const fwdX = Math.sin(this.truckYaw);
    const fwdZ = Math.cos(this.truckYaw);
    const rightX = Math.cos(this.truckYaw);
    const rightZ = -Math.sin(this.truckYaw);

    const desiredPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    if (this.cameraPreset === 'profile') {
      desiredPos.set(
        this.truckPos.x + rightX * 8.6 - fwdX * 7.8,
        this.truckPos.y + 4.4,
        this.truckPos.z + rightZ * 8.6 - fwdZ * 7.8
      );
      lookTarget.set(this.truckPos.x + fwdX * 3.5, this.truckPos.y + 1.6, this.truckPos.z + fwdZ * 3.5);
    } else if (this.cameraPreset === 'chase') {
      desiredPos.set(
        this.truckPos.x - fwdX * 11.2,
        this.truckPos.y + 5.0,
        this.truckPos.z - fwdZ * 11.2
      );
      lookTarget.set(this.truckPos.x + fwdX * 6, this.truckPos.y + 1.8, this.truckPos.z + fwdZ * 6);
    } else {
      desiredPos.set(
        this.truckPos.x - rightX * 7.4 - fwdX * 5.2,
        this.truckPos.y + 2.4,
        this.truckPos.z - rightZ * 7.4 - fwdZ * 5.2
      );
      lookTarget.set(this.truckPos.x + fwdX * 4, this.truckPos.y + 1.7, this.truckPos.z + fwdZ * 4);
    }

    const camGround = getTerrainHeight(desiredPos.x, desiredPos.z);
    if (desiredPos.y < camGround + 1.4) {
      desiredPos.y = camGround + 1.4;
    }

    this.camera.position.lerp(desiredPos, Math.min(1, dt * 5.2));

    if (this.cameraShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake = THREE.MathUtils.lerp(this.cameraShake, 0, Math.min(1, dt * 10));
    }

    this.camera.lookAt(lookTarget);

    const targetFov = boosting ? 56 : 48;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }
  }

  private updateHUD(slopeSin = 0): void {
    const kmh = Math.round(Math.abs(this.speed) * 3.6);
    this.elHudSpeed.textContent = String(kmh);

    const bat = Math.round(this.battery);
    this.elHudBatteryPct.textContent = `${bat}%`;
    this.elHudBatteryBar.style.width = `${bat}%`;
    this.elHudBatteryBar.classList.toggle('low', bat < 25);

    const hull = Math.round(this.hullIntegrity);
    this.elHudIntegrityPct.textContent = `${hull}%`;
    this.elHudIntegrityBar.style.width = `${hull}%`;
    this.elBtnFieldRepair.classList.toggle('hidden', hull >= 80);

    const bst = Math.round(this.boostEnergy);
    this.elHudBoostPct.textContent = `${bst}%`;
    this.elHudBoostBar.style.width = `${bst}%`;

    this.elHudDistance.textContent = `${Math.round(this.maxDistance)}m`;
    const baseAlt = this.currentLevel ? 1200 + (this.currentLevel.region - 1) * 950 : 1200;
    const altM = Math.round(baseAlt + this.truckPos.y * 12 + this.truckPos.z * 1.4);
    this.elHudAltitude.textContent = `${altM.toLocaleString()}m`;
    const deg = Math.round(Math.asin(THREE.MathUtils.clamp(slopeSin, -1, 1)) * (180 / Math.PI));
    this.elHudGrade.textContent = `${deg >= 0 ? '+' : ''}${deg}°`;

    this.elHudDiffLock.textContent = this.diffLock ? 'DIFF LOCK' : '6×6 AUTO';
    this.elHudDiffLock.classList.toggle('locked', this.diffLock);

    this.elHudTimer.textContent = `${this.missionTimer.toFixed(1)}s`;
    this.elHudCargo.textContent = String(this.cargoCount);
    this.elHudCredits.textContent = String(this.save.credits);

    if (this.currentLevel && this.hazards.goalPosition) {
      const targetPos =
        this.currentLevel.rescueRoverZ && !this.hazards.roverHooked && this.hazards.roverPos
          ? this.hazards.roverPos
          : this.currentLevel.courierPickupZ && !this.hazards.courierPickedUp && this.hazards.courierPos
          ? this.hazards.courierPos
          : this.hazards.goalPosition;
      const dx = targetPos.x - this.truckPos.x;
      const dz = targetPos.z - this.truckPos.z;
      const dist = Math.round(Math.hypot(dx, dz));
      this.elHudOutpostDist.textContent = `${dist}m`;
      const relAngle = Math.atan2(dx, dz) - this.truckYaw;
      this.elHudOutpostArrow.style.transform = `rotate(${-relAngle}rad)`;

      const progress = THREE.MathUtils.clamp((this.truckPos.z / this.currentLevel.goalZ) * 100, 0, 100);
      this.elHudOutpostProgress.style.width = `${progress}%`;
    } else {
      const op = this.world.outposts[this.nextOutpostIndex];
      if (op) {
        this.elHudOutpostName.textContent = op.name;
        const dx = op.position.x - this.truckPos.x;
        const dz = op.position.z - this.truckPos.z;
        const dist = Math.round(Math.hypot(dx, dz));
        this.elHudOutpostDist.textContent = `${dist}m`;
        const relAngle = Math.atan2(dx, dz) - this.truckYaw;
        this.elHudOutpostArrow.style.transform = `rotate(${-relAngle}rad)`;

        const prevZ = this.nextOutpostIndex * OUTPOST_SPACING;
        const progress = THREE.MathUtils.clamp(((this.truckPos.z - prevZ) / OUTPOST_SPACING) * 100, 0, 100);
        this.elHudOutpostProgress.style.width = `${progress}%`;
      }
    }
  }

  private updateExplodedCallouts(): void {
    if (this.mode !== 'exploded') return;
    const progress = this.truck.getExplodeProgress();
    const tmp = new THREE.Vector3();
    const box = new THREE.Box3();

    for (const item of this.calloutElements) {
      const part = this.truck.explodables[item.partIdx];
      box.setFromObject(part.group);
      box.getCenter(tmp);
      tmp.project(this.camera);

      const visible = tmp.z < 1 && progress > 0.15;
      item.el.style.display = visible ? 'flex' : 'none';
      if (visible) {
        const x = (tmp.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
        item.el.style.left = `${x}px`;
        item.el.style.top = `${y}px`;
        item.el.style.opacity = String(THREE.MathUtils.clamp(progress * 1.4, 0, 1));
      }
    }
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (this.mode === 'drive') {
      this.updateDrivePhysics(dt);
      this.world.updateAnimations(dt, this.elapsed);
      this.particles.update(dt, this.truckPos, true);
      this.atmosphere.update(
        dt,
        this.elapsed,
        this.truckPos,
        this.sunLight,
        this.hemiLight,
        this.arcticFog,
        true
      );
      this.scene.background = this.atmosphere.currentBg;
    } else {
      this.sound.updateEngine(0, false, false, false);
      this.truck.updateVisuals(dt, this.wheelCompressions, 0.12, 0, false, false, this.elapsed, 0, 0);

      if (this.camSwoopActive) {
        this.camera.position.lerp(this.camSwoopTargetPos, Math.min(1, dt * 4.5));
        this.orbitControls.target.lerp(this.camSwoopTargetLook, Math.min(1, dt * 5.0));
        if (this.camera.position.distanceTo(this.camSwoopTargetPos) < 0.08) {
          this.camSwoopActive = false;
        }
      }

      this.orbitControls.update();
      this.particles.update(dt, this.truckPos, false);
      this.atmosphere.update(dt, this.elapsed, this.truckPos, this.sunLight, this.hemiLight, this.arcticFog, false);
      this.winch.group.visible = false;
      this.avalanche.group.visible = false;
      this.sunLight.position.set(16, 26, 14);
      this.sunLight.target.position.set(0, 1, 0);
      this.updateExplodedCallouts();
    }

    this.composer.render();
  };
}

new ArcticCargoGame();
