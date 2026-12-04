import * as THREE from 'three';

export interface WordmarkSweepUniforms {
  uSweepX: { value: number };
  uSweepIntensity: { value: number };
  uRevealGlow: { value: number };
  uSweepColor: { value: THREE.Color };
}

export interface OnewallWordmarkAssembly {
  group: THREE.Group;
  letterMeshes: THREE.Mesh[];
  silverMaterial: THREE.MeshPhysicalMaterial;
  redMaterial: THREE.MeshPhysicalMaterial;
  silverSweepUniforms: WordmarkSweepUniforms;
  redSweepUniforms: WordmarkSweepUniforms;
}

function createShapeO(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.absellipse(0.43, 0.5, 0.43, 0.5, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0.43, 0.5, 0.22, 0.3, 0, Math.PI * 2, true, 0);
  shape.holes.push(hole);
  return shape;
}

function createShapeN(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.19, 0);
  shape.lineTo(0.19, 0.64);
  shape.lineTo(0.59, 0);
  shape.lineTo(0.78, 0);
  shape.lineTo(0.78, 1);
  shape.lineTo(0.59, 1);
  shape.lineTo(0.59, 0.36);
  shape.lineTo(0.19, 1);
  shape.lineTo(0, 1);
  shape.closePath();
  return shape;
}

function createShapeE(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.68, 0);
  shape.lineTo(0.68, 0.19);
  shape.lineTo(0.2, 0.19);
  shape.lineTo(0.2, 0.41);
  shape.lineTo(0.58, 0.41);
  shape.lineTo(0.58, 0.59);
  shape.lineTo(0.2, 0.59);
  shape.lineTo(0.2, 0.81);
  shape.lineTo(0.68, 0.81);
  shape.lineTo(0.68, 1);
  shape.lineTo(0, 1);
  shape.closePath();
  return shape;
}

function createShapeW(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0.18, 0);
  shape.lineTo(0.36, 0);
  shape.lineTo(0.53, 0.44);
  shape.lineTo(0.7, 0);
  shape.lineTo(0.88, 0);
  shape.lineTo(1.06, 1);
  shape.lineTo(0.86, 1);
  shape.lineTo(0.76, 0.33);
  shape.lineTo(0.61, 0.78);
  shape.lineTo(0.45, 0.78);
  shape.lineTo(0.3, 0.33);
  shape.lineTo(0.2, 1);
  shape.lineTo(0, 1);
  shape.closePath();
  return shape;
}

function createShapeA(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.2, 0);
  shape.lineTo(0.27, 0.22);
  shape.lineTo(0.59, 0.22);
  shape.lineTo(0.66, 0);
  shape.lineTo(0.86, 0);
  shape.lineTo(0.53, 1);
  shape.lineTo(0.33, 1);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(0.325, 0.38);
  hole.lineTo(0.43, 0.73);
  hole.lineTo(0.535, 0.38);
  hole.closePath();
  shape.holes.push(hole);
  return shape;
}

function createShapeL(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.64, 0);
  shape.lineTo(0.64, 0.19);
  shape.lineTo(0.2, 0.19);
  shape.lineTo(0.2, 1);
  shape.lineTo(0, 1);
  shape.closePath();
  return shape;
}

function attachSweepShader(
  material: THREE.MeshPhysicalMaterial,
  uniforms: WordmarkSweepUniforms,
  cacheKey: string,
) {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSweepX = uniforms.uSweepX;
    shader.uniforms.uSweepIntensity = uniforms.uSweepIntensity;
    shader.uniforms.uRevealGlow = uniforms.uRevealGlow;
    shader.uniforms.uSweepColor = uniforms.uSweepColor;

    shader.vertexShader =
      'varying float vSweepWorldX;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 sweepWorldPos = modelMatrix * vec4(transformed, 1.0);
         vSweepWorldX = sweepWorldPos.x;`,
      );

    shader.fragmentShader =
      `uniform float uSweepX;
       uniform float uSweepIntensity;
       uniform float uRevealGlow;
       uniform vec3 uSweepColor;
       varying float vSweepWorldX;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float sweepDist = abs(vSweepWorldX - uSweepX);
         float sweepBand = exp(-pow(sweepDist / 0.38, 2.0));
         totalEmissiveRadiance += uSweepColor * sweepBand * uSweepIntensity;
         totalEmissiveRadiance += diffuseColor.rgb * uRevealGlow;`,
      );
  };
}

export function createOnewallWordmarkAssembly(): OnewallWordmarkAssembly {
  const group = new THREE.Group();
  const letterMeshes: THREE.Mesh[] = [];

  const silverSweepUniforms: WordmarkSweepUniforms = {
    uSweepX: { value: -5.0 },
    uSweepIntensity: { value: 0.0 },
    uRevealGlow: { value: 0.0 },
    uSweepColor: { value: new THREE.Color('#FFFFFF') },
  };

  const redSweepUniforms: WordmarkSweepUniforms = {
    uSweepX: { value: -5.0 },
    uSweepIntensity: { value: 0.0 },
    uRevealGlow: { value: 0.0 },
    uSweepColor: { value: new THREE.Color('#FFCCD0') },
  };

  const silverMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D9D9D9'),
    metalness: 0.96,
    roughness: 0.15,
    anisotropy: 0.8,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.65,
    transparent: true,
    opacity: 0,
  });
  attachSweepShader(silverMaterial, silverSweepUniforms, 'onewall-wordmark-silver');

  const redMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E50914'),
    metalness: 0.88,
    roughness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: new THREE.Color('#380205'),
    emissiveIntensity: 0.35,
    envMapIntensity: 1.5,
    transparent: true,
    opacity: 0,
  });
  attachSweepShader(redMaterial, redSweepUniforms, 'onewall-wordmark-red');

  const glyphs: Array<{
    char: string;
    shape: THREE.Shape;
    width: number;
    material: THREE.MeshPhysicalMaterial;
  }> = [
    { char: 'O', shape: createShapeO(), width: 0.86, material: silverMaterial },
    { char: 'N', shape: createShapeN(), width: 0.78, material: silverMaterial },
    { char: 'E', shape: createShapeE(), width: 0.68, material: silverMaterial },
    { char: 'W', shape: createShapeW(), width: 1.06, material: redMaterial },
    { char: 'A', shape: createShapeA(), width: 0.86, material: redMaterial },
    { char: 'L', shape: createShapeL(), width: 0.64, material: redMaterial },
    { char: 'L', shape: createShapeL(), width: 0.64, material: redMaterial },
  ];

  const letterScale = 0.62;
  const letterGap = 0.115;

  let totalRawWidth = 0;
  for (let i = 0; i < glyphs.length; i += 1) {
    totalRawWidth += glyphs[i].width * letterScale;
    if (i < glyphs.length - 1) totalRawWidth += letterGap;
  }

  let cursorX = -totalRawWidth * 0.5;
  for (let i = 0; i < glyphs.length; i += 1) {
    const g = glyphs[i];
    const scaledWidth = g.width * letterScale;

    const geo = new THREE.ExtrudeGeometry(g.shape, {
      depth: 0.15,
      curveSegments: 28,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.018,
      bevelSegments: 4,
    });

    geo.scale(letterScale, letterScale, 1);
    // Center each letter around its local midpoint so scaling/rotating letters animates cleanly in place
    geo.translate(-scaledWidth * 0.5, -0.5 * letterScale, -0.075);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, g.material);
    mesh.position.set(cursorX + scaledWidth * 0.5, 0, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    letterMeshes.push(mesh);

    cursorX += scaledWidth + letterGap;
  }

  return {
    group,
    letterMeshes,
    silverMaterial,
    redMaterial,
    silverSweepUniforms,
    redSweepUniforms,
  };
}
