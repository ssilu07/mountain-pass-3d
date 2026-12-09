import * as THREE from 'three';

function createFabricTex(baseHex: string, accentHex: string | null): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < size; y += 6) ctx.fillRect(0, y, size, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let x = 0; x < size; x += 6) ctx.fillRect(x, 0, 2, size);
  if (accentHex) {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(size * 0.48, 0, 8, size);
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkinTex(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#e5b28c');
  grad.addColorStop(1, '#d49a73');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface YoungManRiderRig {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  materials: THREE.Material[];
  updateMotion: (tiltX: number, tiltZ: number, speedRatio: number, elapsed: number, holding: boolean) => void;
}

export function buildSeatedYoungManRider(
  jacketHex = '#2563eb',
  pantsHex = '#1e293b',
  teeHex = '#f8fafc'
): YoungManRiderRig {
  const root = new THREE.Group();

  const matSkin = new THREE.MeshStandardMaterial({ map: createSkinTex(), roughness: 0.56 });
  const matHair = new THREE.MeshStandardMaterial({ color: 0x1f1916, roughness: 0.58 });
  const matJacket = new THREE.MeshStandardMaterial({
    map: createFabricTex(jacketHex, '#0f172a'),
    roughness: 0.72
  });
  const matTee = new THREE.MeshStandardMaterial({ color: teeHex, roughness: 0.85 });
  const matPants = new THREE.MeshStandardMaterial({
    map: createFabricTex(pantsHex, null),
    roughness: 0.82
  });
  const matShoe = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const matBelt = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.5 });
  const matEye = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });

  const cast = <T extends THREE.Object3D>(m: T): T => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // Seated Pelvis (rests on bench seat at local y = 0)
  const pelvis = cast(new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), matPants));
  pelvis.scale.set(1.08, 0.72, 0.82);
  pelvis.position.set(0, 0.08, 0);
  root.add(pelvis);

  const belt = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.185, 0.04, 18), matBelt));
  belt.scale.set(1.06, 1, 0.8);
  belt.position.set(0, 0.16, 0);
  root.add(belt);

  // Seated Bent Legs (thighs extending forward +Z, shins hanging down)
  [-1, 1].forEach((side) => {
    const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 8, 12), matPants));
    thigh.rotation.x = Math.PI / 2 - 0.12;
    thigh.position.set(side * 0.11, 0.07, 0.18);
    root.add(thigh);

    const shin = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.28, 8, 12), matPants));
    shin.rotation.x = 0.15;
    shin.position.set(side * 0.11, -0.09, 0.34);
    root.add(shin);

    const shoe = cast(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.19), matShoe));
    shoe.position.set(side * 0.11, -0.24, 0.38);
    root.add(shoe);
  });

  // Articulated Torso (Bomber Jacket + Crew Tee + Collar)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.17, 0);
  root.add(torsoPivot);

  const jacketPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.175, 0.02),
    new THREE.Vector2(0.205, 0.18),
    new THREE.Vector2(0.228, 0.34),
    new THREE.Vector2(0.236, 0.44),
    new THREE.Vector2(0.11, 0.52),
    new THREE.Vector2(0.001, 0.53)
  ];
  const jacketGeo = new THREE.LatheGeometry(jacketPts, 22);
  jacketGeo.scale(1.08, 1.0, 0.74);
  const jacketMesh = cast(new THREE.Mesh(jacketGeo, matJacket));
  torsoPivot.add(jacketMesh);

  const teeMesh = cast(
    new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.44, 14, 1, false, -Math.PI * 0.34, Math.PI * 0.68), matTee)
  );
  teeMesh.scale.set(1.18, 1, 0.62);
  teeMesh.position.set(0, 0.26, 0.125);
  torsoPivot.add(teeMesh);

  const collar = cast(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.024, 10, 20), matJacket));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.51, 0);
  torsoPivot.add(collar);

  // Neck, Sculpted Head, Eyes, Nose, Ears & Modern Quiff Hair
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0.01);
  torsoPivot.add(headPivot);

  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.074, 0.14, 14), matSkin));
  neck.position.set(0, 0.04, 0);
  headPivot.add(neck);

  const headPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.062, 0.015),
    new THREE.Vector2(0.115, 0.068),
    new THREE.Vector2(0.142, 0.145),
    new THREE.Vector2(0.148, 0.228),
    new THREE.Vector2(0.132, 0.295),
    new THREE.Vector2(0.001, 0.34)
  ];
  const headGeo = new THREE.LatheGeometry(headPts, 22);
  headGeo.scale(0.96, 1, 1.04);
  const headMesh = cast(new THREE.Mesh(headGeo, matSkin));
  headMesh.position.y = 0.07;
  headPivot.add(headMesh);

  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.03, 6, 8), matSkin);
  nose.position.set(0, 0.21, 0.148);
  nose.rotation.x = -0.18;
  headPivot.add(nose);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), matSkin);
    ear.scale.set(0.42, 1.1, 0.75);
    ear.position.set(side * 0.138, 0.22, -0.005);
    headPivot.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), matEye);
    eye.position.set(side * 0.05, 0.24, 0.132);
    headPivot.add(eye);
  });

  // Cohesive Quiff Hair
  const hairCap = cast(
    new THREE.Mesh(new THREE.SphereGeometry(0.152, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair)
  );
  hairCap.scale.set(0.99, 1.02, 1.07);
  hairCap.position.set(0, 0.27, -0.014);
  hairCap.rotation.x = -0.32;
  headPivot.add(hairCap);

  const quiff = cast(new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), matHair));
  quiff.scale.set(1.2, 0.72, 1.35);
  quiff.position.set(0.005, 0.395, 0.042);
  quiff.rotation.x = 0.24;
  headPivot.add(quiff);

  // Articulated Arms Outstretched Left & Right to Grip Both Truck Bed Side Rails!
  function buildGrabbingArm(side: -1 | 1): THREE.Group {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.23, 0.42, 0.01);
    torsoPivot.add(shoulder);

    const shoulderCap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), matJacket));
    shoulder.add(shoulderCap);

    const upper = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.32, 8, 12), matJacket));
    upper.rotation.z = side * (Math.PI * 0.56);
    upper.position.set(side * 0.17, -0.09, 0.02);
    shoulder.add(upper);

    const elbowCap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), matJacket));
    elbowCap.position.set(side * 0.33, -0.14, 0.03);
    shoulder.add(elbowCap);

    const forearm = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.3, 8, 12), matJacket));
    forearm.rotation.z = side * (Math.PI * 0.42);
    forearm.position.set(side * 0.47, -0.19, 0.04);
    shoulder.add(forearm);

    const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), matSkin));
    hand.scale.set(1.1, 0.85, 0.9);
    hand.position.set(side * 0.66, -0.25, 0.05);
    shoulder.add(hand);

    return shoulder;
  }

  const leftArm = buildGrabbingArm(-1);
  const rightArm = buildGrabbingArm(1);

  // Scale slightly so he fits realistically inside the 1.62m wide truck bed gripping both rails!
  root.scale.setScalar(0.92);

  return {
    root,
    torsoPivot,
    headPivot,
    leftArm,
    rightArm,
    materials: [matSkin, matHair, matJacket, matTee, matPants, matShoe, matBelt, matEye],
    updateMotion(tiltX, tiltZ, speedRatio, elapsed, holding) {
      if (holding) {
        // Lean body & head dynamically with turns and bumps while keeping arms braced on rails
        torsoPivot.rotation.z = THREE.MathUtils.clamp(tiltZ * 1.15, -0.26, 0.26);
        torsoPivot.rotation.x = THREE.MathUtils.clamp(tiltX * 0.9, -0.2, 0.2);
        headPivot.rotation.z = -torsoPivot.rotation.z * 0.35;
        headPivot.rotation.y = Math.sin(elapsed * 1.4) * 0.14;
        headPivot.rotation.x = Math.sin(elapsed * 6.5) * 0.04 * Math.min(1, speedRatio);
        leftArm.rotation.z = -torsoPivot.rotation.z * 0.65;
        rightArm.rotation.z = -torsoPivot.rotation.z * 0.65;
      } else {
        // Flail arms when thrown off!
        leftArm.rotation.z = 0.7 + Math.sin(elapsed * 18) * 0.4;
        rightArm.rotation.z = -0.7 - Math.sin(elapsed * 18) * 0.4;
      }
    }
  };
}
