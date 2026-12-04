import * as THREE from 'three';

export interface VolumetricBeamHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export interface EnergyRingHandle {
  group: THREE.Group;
  plasmaMaterial: THREE.ShaderMaterial;
  gyroMaterial: THREE.MeshPhysicalMaterial;
}

export interface ParticleFieldHandle {
  points: THREE.Points;
  material: THREE.ShaderMaterial;
}

export function createVolumetricBeam(
  topRadius = 0.25,
  bottomRadius = 4.2,
  height = 13,
  colorHex = '#FFFFFF',
): VolumetricBeamHandle {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 48, 1, true);
  // Shift cylinder down so apex sits at (0, 0, 0)
  geo.translate(0, -height * 0.5, 0);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float edgeFade = pow(abs(dot(normalize(vNormalView), viewDir)), 1.6);
        float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float shimmer = 0.88 + 0.12 * sin(vUv.x * 18.0 + uTime * 1.4);
        float alpha = edgeFade * verticalFade * shimmer * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  return { mesh, material };
}

export function createEnergyRingAssembly(radius = 2.15): EnergyRingHandle {
  const group = new THREE.Group();

  const plasmaGeo = new THREE.TorusGeometry(radius, 0.044, 24, 160);
  const plasmaMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uArcProgress: { value: 0.0 },
      uIntensity: { value: 0.0 },
      uCoreColor: { value: new THREE.Color('#FFFFFF') },
      uRingColor: { value: new THREE.Color('#E50914') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uArcProgress;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uRingColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        // vUv.x runs 0..1 around torus circumference
        float progress = clamp(uArcProgress, 0.0, 1.0);
        float tailMask = smoothstep(progress, max(0.0, progress - 0.12), vUv.x);
        if (progress >= 0.999) tailMask = 1.0;

        float headGlow = exp(-pow(abs(vUv.x - progress) * 14.0, 2.0)) * step(progress, 0.99);
        float plasma = 0.72 + 0.28 * sin(vUv.x * 36.0 - uTime * 7.0) * cos(vUv.x * 14.0 + uTime * 3.5);

        // Cross-section core intensity (bright white hot inner core -> ONEWALL red aura)
        float radialCore = pow(abs(dot(normalize(vNormalView), vViewDir)), 1.3);
        vec3 col = mix(uRingColor * 1.4, uCoreColor, clamp(radialCore * 0.55 + headGlow * 0.85, 0.0, 1.0));

        float alpha = tailMask * plasma * (0.65 + 0.35 * radialCore) * uIntensity;
        gl_FragColor = vec4(col * (1.2 + radialCore * 0.8), clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMaterial);
  group.add(plasmaMesh);

  // Secondary precision machined dark metallic orbital ring catching spotlights
  const gyroGeo = new THREE.TorusGeometry(radius * 1.055, 0.015, 16, 140);
  const gyroMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D9D9D9'),
    metalness: 0.98,
    roughness: 0.14,
    emissive: new THREE.Color('#E50914'),
    emissiveIntensity: 0.15,
    transparent: true,
    opacity: 0,
  });
  const gyroMesh = new THREE.Mesh(gyroGeo, gyroMaterial);
  gyroMesh.rotation.x = 0.22;
  group.add(gyroMesh);

  return { group, plasmaMaterial, gyroMaterial };
}

export function createStudioDustParticles(count = 220): ParticleFieldHandle {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const i3 = i * 3;
    const angle = Math.random() * Math.PI * 2;
    const rad = 0.4 + Math.random() * 6.5;
    positions[i3] = Math.cos(angle) * rad;
    positions[i3 + 1] = (Math.random() - 0.5) * 6.5;
    positions[i3 + 2] = (Math.random() - 0.3) * 8.5;

    seeds[i3] = Math.random(); // phase
    seeds[i3 + 1] = 0.4 + Math.random() * 1.1; // size scale
    seeds[i3 + 2] = 0.3 + Math.random() * 0.7; // speed
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uPixelRatio: { value: 1.0 },
      uColorSilver: { value: new THREE.Color('#D9D9D9') },
      uColorRed: { value: new THREE.Color('#E50914') },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vTwinkle;
      varying float vRedMix;

      void main() {
        vec3 pos = position;
        pos.y += sin(uTime * aSeed.z + aSeed.x * 6.28) * 0.35;
        pos.x += cos(uTime * aSeed.z * 0.7 + aSeed.x * 6.28) * 0.25;

        vTwinkle = 0.45 + 0.55 * sin(uTime * (1.2 + aSeed.z) + aSeed.x * 12.0);
        vRedMix = step(0.74, aSeed.x);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (24.0 * aSeed.y * uPixelRatio) / max(1.5, -mvPos.z);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColorSilver;
      uniform vec3 uColorRed;
      varying float vTwinkle;
      varying float vRedMix;

      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        if (dist > 0.5) discard;
        float glow = pow(1.0 - dist * 2.0, 2.2);
        vec3 col = mix(uColorSilver, uColorRed, vRedMix);
        gl_FragColor = vec4(col, glow * vTwinkle * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return { points, material };
}

export function createEnergySparksParticles(count = 150, ringRadius = 2.15): ParticleFieldHandle {
  const positions = new Float32Array(count * 3);
  const params = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const i3 = i * 3;
    const theta = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const radialOffset = (Math.random() - 0.5) * 0.22;
    const r = ringRadius + radialOffset;
    positions[i3] = Math.cos(theta) * r;
    positions[i3 + 1] = Math.sin(theta) * r;
    positions[i3 + 2] = (Math.random() - 0.5) * 0.25;

    params[i3] = theta;
    params[i3 + 1] = 0.5 + Math.random() * 1.4; // burst speed
    params[i3 + 2] = Math.random(); // hue bias (white vs red)
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aParam', new THREE.BufferAttribute(params, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uBurst: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uPixelRatio: { value: 1.0 },
      uRedColor: { value: new THREE.Color('#E50914') },
      uWhiteColor: { value: new THREE.Color('#FFFFFF') },
    },
    vertexShader: `
      attribute vec3 aParam;
      uniform float uTime;
      uniform float uBurst;
      uniform float uPixelRatio;
      varying float vSparkBias;

      void main() {
        float angle = aParam.x + uTime * 1.15;
        float outward = uBurst * aParam.y * 0.95;
        vec3 basePos = position;
        float r = length(basePos.xy) + outward;

        vec3 animatedPos = vec3(
          cos(angle) * r,
          sin(angle) * r,
          basePos.z + sin(uTime * 3.0 + aParam.x * 4.0) * 0.14
        );

        vSparkBias = aParam.z;
        vec4 mvPos = modelViewMatrix * vec4(animatedPos, 1.0);
        gl_PointSize = (28.0 * (1.2 - uBurst * 0.35) * uPixelRatio) / max(1.5, -mvPos.z);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uRedColor;
      uniform vec3 uWhiteColor;
      varying float vSparkBias;

      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        if (dist > 0.5) discard;
        float core = pow(1.0 - dist * 2.0, 2.5);
        vec3 col = mix(uRedColor * 1.5, uWhiteColor, step(0.68, vSparkBias));
        gl_FragColor = vec4(col, core * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return { points, material };
}
