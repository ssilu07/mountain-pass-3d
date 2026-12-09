import * as THREE from 'three';

export type AtmospherePreset = 'morning' | 'sunset' | 'aurora';

interface MoodConfig {
  label: string;
  bg: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  headlightMult: number;
  auroraOpacity: number;
  starsOpacity: number;
}

const MOODS: Record<AtmospherePreset, MoodConfig> = {
  morning: {
    label: 'ARCTIC MORNING',
    bg: new THREE.Color(0xb8cfe6),
    fogDensity: 0.0068,
    sunColor: new THREE.Color(0xfff9f0),
    sunIntensity: 1.95,
    hemiSky: new THREE.Color(0xe6f3ff),
    hemiGround: new THREE.Color(0x6c8299),
    hemiIntensity: 1.12,
    headlightMult: 0.72,
    auroraOpacity: 0.0,
    starsOpacity: 0.0
  },
  sunset: {
    label: 'GLACIER SUNSET',
    bg: new THREE.Color(0xc98b78),
    fogDensity: 0.0105,
    sunColor: new THREE.Color(0xff9d5c),
    sunIntensity: 2.05,
    hemiSky: new THREE.Color(0xffbfa3),
    hemiGround: new THREE.Color(0x4c5875),
    hemiIntensity: 0.95,
    headlightMult: 1.35,
    auroraOpacity: 0.18,
    starsOpacity: 0.25
  },
  aurora: {
    label: 'POLAR AURORA NIGHT',
    bg: new THREE.Color(0x0b1628),
    fogDensity: 0.0125,
    sunColor: new THREE.Color(0x6eb8ff),
    sunIntensity: 0.85,
    hemiSky: new THREE.Color(0x285a7a),
    hemiGround: new THREE.Color(0x101c2e),
    hemiIntensity: 0.72,
    headlightMult: 1.95,
    auroraOpacity: 0.92,
    starsOpacity: 0.95
  }
};

export class ArcticAtmosphere {
  public readonly group = new THREE.Group();
  public currentPreset: AtmospherePreset = 'morning';

  private auroraUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 }
  };
  private auroraMesh: THREE.Mesh;
  private starsMat: THREE.PointsMaterial;
  private starsPoints: THREE.Points;

  // Live interpolated state
  public readonly currentBg = new THREE.Color(0xc4d0dc);
  public currentFogDensity = 0.011;
  public currentHeadlightMult = 0.9;

  constructor() {
    // 1. Custom GLSL 3D Aurora Borealis Curtain Ribbon across the sky
    const ribbonGeo = new THREE.PlaneGeometry(280, 56, 72, 16);
    // Curve the ribbon into a sweeping arc overhead
    const pos = ribbonGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const curveZ = -Math.cos((x / 140) * Math.PI * 0.5) * 32 + Math.sin(x * 0.04) * 14;
      pos.setZ(i, curveZ);
      pos.setY(i, y + 48);
    }
    ribbonGeo.computeVertexNormals();

    const auroraMat = new THREE.ShaderMaterial({
      uniforms: this.auroraUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.z += sin(p.x * 0.055 + uTime * 0.7) * 5.5 + cos(p.x * 0.11 - uTime * 0.45) * 2.8;
          p.y += sin(p.x * 0.04 + uTime * 0.5) * 2.2;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        void main() {
          // Vertical soft curtain fade
          float vFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
          // Horizontal edge fade
          float hFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);

          // Shimmering vertical curtains
          float rays = 0.55 + 0.45 * sin(vUv.x * 42.0 + uTime * 1.4 + sin(vUv.x * 13.0 - uTime * 0.8) * 2.2);
          float fine = 0.7 + 0.3 * sin(vUv.x * 95.0 - uTime * 2.1);

          vec3 colGreen = vec3(0.12, 0.96, 0.58);
          vec3 colCyan  = vec3(0.18, 0.82, 1.0);
          vec3 colViolet = vec3(0.56, 0.25, 0.98);

          vec3 col = mix(colGreen, colCyan, smoothstep(0.15, 0.6, vUv.y));
          col = mix(col, colViolet, smoothstep(0.58, 0.95, vUv.y));

          float alpha = vFade * hFade * rays * fine * uOpacity * 0.72;
          gl_FragColor = vec4(col * 1.4, alpha);
        }
      `
    });

    this.auroraMesh = new THREE.Mesh(ribbonGeo, auroraMat);
    this.auroraMesh.frustumCulled = false;
    this.group.add(this.auroraMesh);

    // 2. Twinkling Arctic Starfield Dome
    const starCount = 450;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 175;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r * 0.75 + 15;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xdff4ff,
      size: 1.15,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    this.starsPoints = new THREE.Points(starGeo, this.starsMat);
    this.starsPoints.frustumCulled = false;
    this.group.add(this.starsPoints);
  }

  private biomeSkyOverride: THREE.Color | null = null;
  private biomeSunOverride: THREE.Color | null = null;
  private biomeFogOverride: number | null = null;

  public setBiomePalette(skyHex: number, sunHex: number, fogDensity: number): void {
    this.biomeSkyOverride = new THREE.Color(skyHex);
    this.biomeSunOverride = new THREE.Color(sunHex);
    this.biomeFogOverride = fogDensity;
  }

  public setPreset(preset: AtmospherePreset): string {
    this.currentPreset = preset;
    return MOODS[preset].label;
  }

  public cyclePreset(): string {
    const order: AtmospherePreset[] = ['morning', 'sunset', 'aurora'];
    const next = order[(order.indexOf(this.currentPreset) + 1) % order.length];
    return this.setPreset(next);
  }

  public update(
    dt: number,
    time: number,
    truckPos: THREE.Vector3,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fog: THREE.FogExp2,
    isDriveMode: boolean
  ): void {
    this.group.visible = isDriveMode;
    if (!isDriveMode) return;

    const target = MOODS[this.currentPreset];
    const k = Math.min(1, dt * 1.8);

    const targetBg = this.biomeSkyOverride ?? target.bg;
    const targetSun = this.biomeSunOverride ?? target.sunColor;
    const targetFog = this.biomeFogOverride ?? target.fogDensity;

    this.currentBg.lerp(targetBg, k);
    this.currentFogDensity = THREE.MathUtils.lerp(this.currentFogDensity, targetFog, k);
    this.currentHeadlightMult = THREE.MathUtils.lerp(this.currentHeadlightMult, target.headlightMult, k);

    fog.color.copy(this.currentBg);
    fog.density = this.currentFogDensity;

    sunLight.color.lerp(targetSun, k);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, target.sunIntensity, k);

    hemiLight.color.lerp(target.hemiSky, k);
    hemiLight.groundColor.lerp(target.hemiGround, k);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, target.hemiIntensity, k);

    // Follow truck horizontally so Aurora & Stars always crown the horizon
    this.auroraMesh.position.set(truckPos.x, 0, truckPos.z + 115);
    this.starsPoints.position.set(truckPos.x, 0, truckPos.z);

    this.auroraUniforms.uTime.value = time;
    this.auroraUniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.auroraUniforms.uOpacity.value,
      target.auroraOpacity,
      k
    );
    this.starsMat.opacity = THREE.MathUtils.lerp(this.starsMat.opacity, target.starsOpacity, k);
  }
}
