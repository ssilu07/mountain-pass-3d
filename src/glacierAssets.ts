import * as THREE from 'three';

/**
 * Procedural cracked basalt/granite stone texture + bump map
 * so every boulder & cliff face has unmistakable realistic stone detail.
 */
export function createRealisticStoneMaterials(): {
  rockMat: THREE.MeshStandardMaterial;
  snowRockMat: THREE.MeshStandardMaterial;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base dark glacial slate / basalt gradient
  cCtx.fillStyle = '#3c4654';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Layered mineral strata & speckled stone grain
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 3 + Math.random() * 14;
    const h = 2 + Math.random() * 8;
    const shade = Math.floor(42 + Math.random() * 68);
    cCtx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 18})`;
    cCtx.fillRect(x, y, w, h);

    const bShade = Math.floor(80 + Math.random() * 120);
    bCtx.fillStyle = `rgb(${bShade}, ${bShade}, ${bShade})`;
    bCtx.fillRect(x, y, w, h);
  }

  // Sharp dark rock fissures / fracture cracks
  cCtx.strokeStyle = 'rgba(16, 22, 30, 0.72)';
  bCtx.strokeStyle = 'rgba(15, 15, 15, 0.9)';
  for (let c = 0; c < 26; c++) {
    let cx = Math.random() * size;
    let cy = Math.random() * size;
    cCtx.lineWidth = 1 + Math.random() * 2;
    bCtx.lineWidth = 2 + Math.random() * 2;
    cCtx.beginPath();
    bCtx.beginPath();
    cCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 44;
      cy += (Math.random() - 0.5) * 44;
      cCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    bCtx.stroke();
  }

  // Subtle frost highlights along upper ridges
  cCtx.fillStyle = 'rgba(220, 236, 250, 0.16)';
  for (let i = 0; i < 65; i++) {
    cCtx.fillRect(Math.random() * size, Math.random() * size, 16 + Math.random() * 24, 3);
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.anisotropy = 4;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;

  const rockMat = new THREE.MeshStandardMaterial({
    map: colorTex,
    bumpMap: bumpTex,
    bumpScale: 0.24,
    roughness: 0.86,
    metalness: 0.08,
    flatShading: true
  });

  const snowRockMat = new THREE.MeshStandardMaterial({
    color: 0xe8f1fa,
    bumpMap: bumpTex,
    bumpScale: 0.08,
    roughness: 0.78,
    metalness: 0.04,
    flatShading: true
  });

  return { rockMat, snowRockMat };
}

/**
 * Procedural wind-carved snow bump texture so the Arctic ground
 * has crisp micro-relief instead of looking flat.
 */
export function createSnowSurfaceBump(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Wind-swept snow ripples (sastrugi)
  for (let y = 0; y < size; y += 6) {
    const shade = Math.floor(110 + Math.sin(y * 0.18) * 28);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.45)`;
    ctx.fillRect(0, y, size, 4);
  }
  for (let i = 0; i < 2400; i++) {
    const v = Math.floor(95 + Math.random() * 80);
    ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  return tex;
}

/**
 * Builds a multi-layered sculpted boulder cluster:
 * - Faceted deformed basalt main rock
 * - Secondary jagged outcrop stone
 * - Snow cap resting on the upper ledge
 * - 3–4 small scree stones around the base
 */
export function createSculptedBoulderCluster(
  radius: number,
  seed: number,
  rockMat: THREE.MeshStandardMaterial,
  snowMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();

  const distortGeo = (geo: THREE.BufferGeometry, amp: number, s: number) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n =
        Math.sin(x * 2.1 + s) * Math.cos(y * 2.5 - s) * 0.5 +
        Math.sin(z * 3.1 + x * 1.7 + s * 1.3) * 0.5;
      const scale = 1 + n * amp;
      pos.setXYZ(i, x * scale, y * scale * 0.82, z * scale);
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Main jagged basalt boulder
  const mainGeo = distortGeo(new THREE.IcosahedronGeometry(radius, 1), 0.24, seed);
  const mainRock = new THREE.Mesh(mainGeo, rockMat);
  mainRock.position.y = radius * 0.44;
  mainRock.rotation.set(seed * 0.4, seed * 1.1, seed * 0.2);
  mainRock.castShadow = true;
  mainRock.receiveShadow = true;
  g.add(mainRock);

  // Secondary interlocking stone slab
  const subGeo = distortGeo(new THREE.DodecahedronGeometry(radius * 0.62, 0), 0.22, seed + 2.3);
  const subRock = new THREE.Mesh(subGeo, rockMat);
  subRock.position.set(Math.cos(seed) * radius * 0.68, radius * 0.28, Math.sin(seed) * radius * 0.55);
  subRock.rotation.set(seed, seed * 0.7, 0.3);
  subRock.castShadow = true;
  subRock.receiveShadow = true;
  g.add(subRock);

  // Crisp snow cap sitting on top of the main boulder
  const capGeo = new THREE.SphereGeometry(radius * 0.78, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.44);
  const cap = new THREE.Mesh(capGeo, snowMat);
  cap.position.set(0, radius * 0.66, 0);
  cap.scale.set(1.05, 0.55, 0.95);
  cap.receiveShadow = true;
  g.add(cap);

  // Small scree pebbles around the base for natural realism
  const pebbleGeo = new THREE.DodecahedronGeometry(radius * 0.22, 0);
  for (let i = 0; i < 4; i++) {
    const a = seed + i * 1.55;
    const d = radius * (0.95 + (i % 2) * 0.25);
    const p = new THREE.Mesh(pebbleGeo, rockMat);
    p.position.set(Math.cos(a) * d, radius * 0.12, Math.sin(a) * d);
    p.rotation.set(i, a, i * 0.5);
    p.scale.set(1.1, 0.65, 0.9);
    g.add(p);
  }

  return g;
}

/**
 * Builds a realistic snowy Arctic spruce/pine tree.
 */
export function createSnowyPineTree(scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.9 });
  const needleMat = new THREE.MeshStandardMaterial({ color: 0x1c3a32, roughness: 0.85, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.8, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.4, 7), trunkMat);
  trunk.position.y = 0.7;
  g.add(trunk);

  const tiers = [
    { y: 1.8, r: 1.35, h: 1.8 },
    { y: 2.95, r: 1.05, h: 1.65 },
    { y: 3.95, r: 0.72, h: 1.4 }
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 8), needleMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    g.add(cone);

    // Snow-laden upper edge on each branch tier
    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.86, t.h * 0.55, 8), snowMat);
    snowCap.position.y = t.y + t.h * 0.24;
    g.add(snowCap);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Custom animated GLSL Glacial Water Shader:
 * Deep teal-turquoise glacial water with shimmering ripples,
 * bright specular sun glints, and icy white shoreline foam!
 */
export function createGlacialWaterMaterial(timeUniform: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uDeepColor: { value: new THREE.Color(0x093b5c) },
      uShallowColor: { value: new THREE.Color(0x1cb2d6) },
      uFoamColor: { value: new THREE.Color(0xe6f8ff) }
    },
    transparent: true,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(p.x * 0.65 + uTime * 2.1) * 0.09 + cos(p.y * 0.85 - uTime * 1.7) * 0.07;
        p.z += wave;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;

      void main() {
        // Animated dual-layer water ripples
        float r1 = sin(vWorldPos.x * 1.3 + uTime * 2.2 + sin(vWorldPos.z * 0.9) * 1.5);
        float r2 = cos(vWorldPos.z * 1.7 - uTime * 1.9 + cos(vWorldPos.x * 1.1) * 1.2);
        float ripple = (r1 + r2) * 0.25 + 0.5;

        // Edge shoreline foam mask
        float edgeX = min(vUv.x, 1.0 - vUv.x);
        float edgeY = min(vUv.y, 1.0 - vUv.y);
        float edgeDist = min(edgeX, edgeY);
        float foam = smoothstep(0.14, 0.02, edgeDist + (ripple - 0.5) * 0.06);

        // Specular sunlight glints on wave crests
        float glint = pow(smoothstep(0.55, 0.98, ripple), 4.0) * 0.65;

        vec3 col = mix(uDeepColor, uShallowColor, smoothstep(0.0, 0.45, edgeDist) * 0.55 + ripple * 0.35);
        col = mix(col, uFoamColor, foam * 0.82);
        col += vec3(0.75, 0.96, 1.0) * glint;

        gl_FragColor = vec4(col, 0.9);
      }
    `
  });
}
