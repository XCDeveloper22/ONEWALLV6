import * as THREE from 'three';

export type MascotMood = 'idle' | 'thinking' | 'talking';

export interface MascotRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  ringGroup: THREE.Group;
  oneGroup: THREE.Group;
  faceGroup: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  happyLeftEye: THREE.Mesh;
  happyRightEye: THREE.Mesh;
  mouthSmile: THREE.Mesh;
  mouthTalk: THREE.Mesh;
  mouthThink: THREE.Mesh;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
  sparkles: Array<{
    mesh: THREE.Mesh;
    baseAngle: number;
    radius: number;
    yOffset: number;
    speed: number;
    phase: number;
  }>;
  shadowPlane: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.06,
      size / 2,
      size / 2,
      size * 0.48,
    );
    gradient.addColorStop(0, 'rgba(34, 8, 18, 0.44)');
    gradient.addColorStop(0.55, 'rgba(34, 8, 18, 0.16)');
    gradient.addColorStop(1, 'rgba(34, 8, 18, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the extruded ONEWALL "1" silhouette matching /public/onewallnewlogo.png
 * with generous rounded bevels so it feels sculpted, plump, and toy-like.
 */
function createOneSilhouetteShape(): THREE.Shape {
  const s = new THREE.Shape();
  // Centered around (0, 0), height roughly 1.24 units
  s.moveTo(-0.18, -0.60);
  s.lineTo(0.18, -0.60);
  s.lineTo(0.18, 0.62);
  s.lineTo(0.08, 0.62);
  s.lineTo(-0.37, 0.14);
  s.lineTo(-0.37, 0.04);
  s.lineTo(-0.18, 0.04);
  s.closePath();
  return s;
}

export function buildOnewallMascotRig(maxAnisotropy: number): MascotRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- PBR Material Palette (distinct roughness/metalness contrast) ---
  // Glossy cherry-crimson vinyl for the signature ONEWALL open ring
  const ringMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xa20935,
      emissive: 0x26020c,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.95,
      clearcoatRoughness: 0.10,
      reflectivity: 0.9,
    }),
  );

  // Slightly brighter satin crimson for the inner "1" character body
  const oneFrontMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb61040,
      emissive: 0x2d0310,
      emissiveIntensity: 0.35,
      roughness: 0.26,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
    }),
  );

  // Deeper ruby rim for the "1" bevel edges (echoes the dark outline in the mark)
  const oneTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f0724,
      emissive: 0x160108,
      emissiveIntensity: 0.25,
      roughness: 0.42,
      metalness: 0.12,
    }),
  );

  // Soft matte warm-pearl cushion backing so the face pops on light & dark UIs
  const pearlMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfff8f9,
      emissive: 0x2c1b20,
      emissiveIntensity: 0.16,
      roughness: 0.72,
      metalness: 0.0,
      sheen: 0.5,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xffe1e8),
    }),
  );

  // High-gloss espresso eyes with crisp catchlights
  const eyeDarkMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a0b12,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    }),
  );

  const catchlightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }),
  );

  // Soft matte blush cheeks
  const blushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff85a1,
      emissive: 0xff5c8a,
      emissiveIntensity: 0.28,
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.92,
    }),
  );

  // Cheerful dark-berry mouth material
  const mouthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b0713,
      roughness: 0.48,
      metalness: 0.04,
    }),
  );

  // Tiny warm tongue highlight inside talking mouth
  const tongueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff6b8b,
      emissive: 0xd93860,
      emissiveIntensity: 0.22,
      roughness: 0.55,
      metalness: 0.0,
    }),
  );

  // Cute deep-ruby pill shoes / feet
  const footMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7c0829,
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
    }),
  );

  // Metallic champagne-gold sparkles for orbiting charm & thinking feedback
  const goldSparkleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.42,
      roughness: 0.18,
      metalness: 0.92,
    }),
  );

  const blushSparkleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb3c6,
      emissive: 0xfb7185,
      emissiveIntensity: 0.36,
      roughness: 0.24,
      metalness: 0.45,
    }),
  );

  // --- Scene Hierarchy ---
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Grounding contact shadow directly beneath feet
  const shadowTex = createContactShadowTexture();
  shadowTex.anisotropy = Math.max(1, maxAnisotropy);
  textures.push(shadowTex);
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(2.35, 2.35));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.32,
    }),
  );
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.set(0, -1.18, 0);
  root.add(shadowPlane);

  // --- 1. Primary Silhouette: Open ONEWALL Crimson Ring ---
  const ringGroup = new THREE.Group();
  bodyPivot.add(ringGroup);

  const ringRadius = 0.88;
  const ringTube = 0.185;
  // Opening gap on the lower-right (~3:30 to ~4:45 o'clock) matching onewallnewlogo.png
  const startAngle = -0.14;
  const gapAngle = 0.72;
  const arcAngle = Math.PI * 2 - gapAngle;

  const torusGeo = trackGeo(new THREE.TorusGeometry(ringRadius, ringTube, 28, 84, arcAngle));
  const torusMesh = new THREE.Mesh(torusGeo, ringMat);
  torusMesh.rotation.z = startAngle;
  torusMesh.castShadow = true;
  torusMesh.receiveShadow = true;
  ringGroup.add(torusMesh);

  // Smooth rounded pill end caps seamlessly terminating the open C-ring
  const capGeo = trackGeo(new THREE.SphereGeometry(ringTube, 24, 24));
  const capStart = new THREE.Mesh(capGeo, ringMat);
  capStart.position.set(
    Math.cos(startAngle) * ringRadius,
    Math.sin(startAngle) * ringRadius,
    0,
  );
  capStart.castShadow = true;
  ringGroup.add(capStart);

  const endAngle = startAngle + arcAngle;
  const capEnd = new THREE.Mesh(capGeo, ringMat);
  capEnd.position.set(
    Math.cos(endAngle) * ringRadius,
    Math.sin(endAngle) * ringRadius,
    0,
  );
  capEnd.castShadow = true;
  ringGroup.add(capEnd);

  // --- 2. Inner Soft Pearl Medallion Cushion (anchors the "1" figure cleanly) ---
  const cushionGeo = trackGeo(new THREE.CylinderGeometry(0.73, 0.73, 0.16, 48));
  cushionGeo.rotateX(Math.PI / 2);
  const cushionMesh = new THREE.Mesh(cushionGeo, pearlMat);
  cushionMesh.position.set(0, 0, -0.055);
  cushionMesh.receiveShadow = true;
  ringGroup.add(cushionMesh);

  // Subtle plump white dome on the very back so turning tilts look sculpted from behind too
  const backCapGeo = trackGeo(new THREE.SphereGeometry(0.71, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  backCapGeo.rotateX(-Math.PI / 2);
  backCapGeo.scale(1, 1, 0.22);
  const backCapMesh = new THREE.Mesh(backCapGeo, pearlMat);
  backCapMesh.position.set(0, 0, -0.11);
  ringGroup.add(backCapMesh);

  // --- 3. Hero "1" Character Inside the Ring ---
  const oneGroup = new THREE.Group();
  oneGroup.position.set(0.03, -0.02, 0.0);
  bodyPivot.add(oneGroup);

  const oneShape = createOneSilhouetteShape();
  const oneGeo = trackGeo(
    new THREE.ExtrudeGeometry(oneShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.055,
      bevelSegments: 5,
      curveSegments: 12,
    }),
  );
  oneGeo.center();
  const oneMesh = new THREE.Mesh(oneGeo, [oneFrontMat, oneTrimMat]);
  oneMesh.position.set(0, 0, 0.02);
  oneMesh.castShadow = true;
  oneMesh.receiveShadow = true;
  oneGroup.add(oneMesh);

  // --- 4. Adorable Expressive Face (mounted cleanly ahead of the "1" front face) ---
  const faceGroup = new THREE.Group();
  faceGroup.position.set(0.0, -0.04, 0.25);
  bodyPivot.add(faceGroup);

  const buildEye = (): THREE.Group => {
    const g = new THREE.Group();
    // Slight oval pill eye
    const scleraGeo = trackGeo(new THREE.SphereGeometry(0.118, 24, 24));
    scleraGeo.scale(0.92, 1.12, 0.55);
    const pupil = new THREE.Mesh(scleraGeo, eyeDarkMat);
    g.add(pupil);

    // Primary upper-left twinkle catchlight
    const shineBigGeo = trackGeo(new THREE.SphereGeometry(0.042, 16, 16));
    const shineBig = new THREE.Mesh(shineBigGeo, catchlightMat);
    shineBig.position.set(-0.032, 0.048, 0.056);
    g.add(shineBig);

    // Secondary lower-right micro twinkle
    const shineSmallGeo = trackGeo(new THREE.SphereGeometry(0.02, 12, 12));
    const shineSmall = new THREE.Mesh(shineSmallGeo, catchlightMat);
    shineSmall.position.set(0.034, -0.04, 0.056);
    g.add(shineSmall);

    return g;
  };

  const leftEye = buildEye();
  leftEye.position.set(-0.27, 0.06, 0.02);
  faceGroup.add(leftEye);

  const rightEye = buildEye();
  rightEye.position.set(0.27, 0.06, 0.02);
  faceGroup.add(rightEye);

  // Happy curved squint eyes (shown momentarily during joyful jump / wave / talk accent)
  const happyArcGeo = trackGeo(new THREE.TorusGeometry(0.092, 0.026, 12, 24, Math.PI));
  const happyLeftEye = new THREE.Mesh(happyArcGeo, eyeDarkMat);
  happyLeftEye.position.set(-0.27, 0.035, 0.032);
  happyLeftEye.visible = false;
  faceGroup.add(happyLeftEye);

  const happyRightEye = new THREE.Mesh(happyArcGeo, eyeDarkMat);
  happyRightEye.position.set(0.27, 0.035, 0.032);
  happyRightEye.visible = false;
  faceGroup.add(happyRightEye);

  // Rosy blushing cheeks
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.088, 20, 16));
  cheekGeo.scale(1.25, 0.72, 0.32);
  const leftCheek = new THREE.Mesh(cheekGeo, blushMat);
  leftCheek.position.set(-0.40, -0.10, 0.008);
  faceGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, blushMat);
  rightCheek.position.set(0.40, -0.10, 0.008);
  faceGroup.add(rightCheek);

  // Smile mouth (idle happy arc)
  const smileGeo = trackGeo(new THREE.TorusGeometry(0.095, 0.024, 12, 24, Math.PI));
  smileGeo.rotateZ(Math.PI);
  const mouthSmile = new THREE.Mesh(smileGeo, mouthMat);
  mouthSmile.position.set(0, -0.135, 0.035);
  faceGroup.add(mouthSmile);

  // Talking mouth (cute open cheerful oval with tiny pink tongue)
  const talkGeo = trackGeo(new THREE.SphereGeometry(0.08, 20, 16));
  talkGeo.scale(1.05, 0.85, 0.45);
  const mouthTalk = new THREE.Mesh(talkGeo, mouthMat);
  mouthTalk.position.set(0, -0.165, 0.022);
  const tongueGeo = trackGeo(new THREE.SphereGeometry(0.048, 16, 12));
  tongueGeo.scale(1.05, 0.58, 0.4);
  const tongue = new THREE.Mesh(tongueGeo, tongueMat);
  tongue.position.set(0, -0.036, 0.024);
  mouthTalk.add(tongue);
  mouthTalk.visible = false;
  faceGroup.add(mouthTalk);

  // Thinking mouth (tiny cute curious "o")
  const thinkMouthGeo = trackGeo(new THREE.SphereGeometry(0.042, 16, 16));
  thinkMouthGeo.scale(1.0, 0.92, 0.48);
  const mouthThink = new THREE.Mesh(thinkMouthGeo, mouthMat);
  mouthThink.position.set(0.055, -0.16, 0.028);
  mouthThink.visible = false;
  faceGroup.add(mouthThink);

  // --- 5. Cute Plump Mitten Hands (left & right of the ring) ---
  const buildHand = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.06, -0.12, 0.08);

    const armGeo = trackGeo(new THREE.CapsuleGeometry(0.085, 0.14, 10, 16));
    armGeo.rotateZ(side * -0.55);
    const arm = new THREE.Mesh(armGeo, ringMat);
    arm.position.set(side * 0.05, 0.04, 0);
    pivot.add(arm);

    const palmGeo = trackGeo(new THREE.SphereGeometry(0.155, 22, 22));
    palmGeo.scale(1.02, 1.08, 0.85);
    const palm = new THREE.Mesh(palmGeo, pearlMat);
    palm.position.set(side * 0.16, 0.15, 0.05);
    palm.castShadow = true;
    pivot.add(palm);

    // Cute tiny rounded thumb
    const thumbGeo = trackGeo(new THREE.SphereGeometry(0.072, 16, 16));
    const thumb = new THREE.Mesh(thumbGeo, pearlMat);
    thumb.position.set(side * 0.04, 0.21, 0.10);
    pivot.add(thumb);

    return pivot;
  };

  const leftHand = buildHand(-1);
  bodyPivot.add(leftHand);

  const rightHand = buildHand(1);
  bodyPivot.add(rightHand);

  // --- 6. Cute Little Pill Shoes / Feet ---
  const buildFoot = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.34, -1.03, 0.08);

    const shoeGeo = trackGeo(new THREE.CapsuleGeometry(0.125, 0.16, 10, 18));
    shoeGeo.rotateX(Math.PI / 2);
    shoeGeo.scale(1.08, 0.78, 1.0);
    const shoe = new THREE.Mesh(shoeGeo, footMat);
    shoe.castShadow = true;
    g.add(shoe);

    // Subtle pearl sole trim
    const soleGeo = trackGeo(new THREE.CapsuleGeometry(0.085, 0.15, 8, 14));
    soleGeo.rotateX(Math.PI / 2);
    soleGeo.scale(1.08, 0.42, 0.96);
    const sole = new THREE.Mesh(soleGeo, pearlMat);
    sole.position.set(0, -0.078, 0.01);
    g.add(sole);

    return g;
  };

  const leftFoot = buildFoot(-1);
  bodyPivot.add(leftFoot);

  const rightFoot = buildFoot(1);
  bodyPivot.add(rightFoot);

  // --- 7. Orbiting Joy / Idea Sparkles ---
  const sparkleGeo = trackGeo(new THREE.OctahedronGeometry(0.095, 0));
  sparkleGeo.scale(0.8, 1.35, 0.8);

  const sparkleDefs = [
    { baseAngle: 0.55, radius: 1.24, yOffset: 0.62, speed: 0.9, phase: 0, mat: goldSparkleMat, scale: 1.0 },
    { baseAngle: 2.35, radius: 1.22, yOffset: 0.76, speed: 1.15, phase: 2.1, mat: blushSparkleMat, scale: 0.78 },
    { baseAngle: -0.45, radius: 1.26, yOffset: -0.18, speed: 1.0, phase: 4.0, mat: goldSparkleMat, scale: 0.68 },
  ];

  const sparkles = sparkleDefs.map((def) => {
    const mesh = new THREE.Mesh(sparkleGeo, def.mat);
    mesh.scale.setScalar(def.scale);
    root.add(mesh);
    return {
      mesh,
      baseAngle: def.baseAngle,
      radius: def.radius,
      yOffset: def.yOffset,
      speed: def.speed,
      phase: def.phase,
    };
  });

  // Subtle upward lift so feet sit flush right above the contact shadow plane
  bodyPivot.position.set(0, 0.04, 0);

  return {
    root,
    bodyPivot,
    ringGroup,
    oneGroup,
    faceGroup,
    leftEye,
    rightEye,
    happyLeftEye,
    happyRightEye,
    mouthSmile,
    mouthTalk,
    mouthThink,
    leftHand,
    rightHand,
    leftFoot,
    rightFoot,
    sparkles,
    shadowPlane,
    shadowMat,
    disposables: {
      geometries,
      materials,
      textures,
    },
  };
}
