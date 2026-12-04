import * as THREE from 'three';

export interface OnewallEmblemAssembly {
  group: THREE.Group;
  ringGroup: THREE.Group;
  oneGroup: THREE.Group;
  chromeTrimMesh: THREE.Mesh;
  materials: THREE.MeshPhysicalMaterial[];
}

function createOpenRingShape(
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number,
): THREE.Shape {
  const shape = new THREE.Shape();
  const rMid = (rInner + rOuter) * 0.5;
  const halfWidth = (rOuter - rInner) * 0.5;

  shape.moveTo(Math.cos(startAngle) * rOuter, Math.sin(startAngle) * rOuter);
  shape.absarc(0, 0, rOuter, startAngle, endAngle, true);

  const capEndX = Math.cos(endAngle) * rMid;
  const capEndY = Math.sin(endAngle) * rMid;
  shape.absarc(capEndX, capEndY, halfWidth, endAngle, endAngle + Math.PI, true);

  shape.absarc(0, 0, rInner, endAngle, startAngle, false);

  const capStartX = Math.cos(startAngle) * rMid;
  const capStartY = Math.sin(startAngle) * rMid;
  shape.absarc(capStartX, capStartY, halfWidth, startAngle + Math.PI, startAngle, true);

  shape.closePath();
  return shape;
}

function createGeometricOneShape(scale: number, inset = 0): THREE.Shape {
  // Exact ONEWALL '1' coordinates from /public/favicon.svg (512x512, centered at 256,256)
  // Ordered counter-clockwise in 3D XY space for clean outward normals
  const pts: Array<[number, number]> = [
    [-62 + inset * 1.4, 32 + inset * 0.5],
    [-24 + inset, 32 + inset * 0.5],
    [-24 + inset, -112 + inset],
    [24 - inset, -112 + inset],
    [24 - inset, 112 - inset * 1.4],
    [-38 + inset * 0.6, 58 - inset * 0.2],
  ];

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0] * scale, pts[0][1] * scale);
  for (let i = 1; i < pts.length; i += 1) {
    shape.lineTo(pts[i][0] * scale, pts[i][1] * scale);
  }
  shape.closePath();
  return shape;
}

export function createOnewallEmblemAssembly(): OnewallEmblemAssembly {
  const group = new THREE.Group();
  const ringGroup = new THREE.Group();
  const oneGroup = new THREE.Group();

  // Preserve original ONEWALL 512x512 SVG proportions (radius 144 -> 1.42 units)
  const scale = 1.42 / 144;
  const rMid = 144 * scale;
  const halfStroke = 24 * scale;
  const rOuter = rMid + halfStroke;
  const rInner = rMid - halfStroke;

  // Gap angles matching SVG path: M 358 358 ... A 144 144 0 0 1 398 278
  const startAngle = Math.atan2(-102, 102); // -45 deg
  const endAngle = Math.atan2(-22, 142); // -8.8 deg

  // Studio PBR Materials (Deep Titanium Silver #D9D9D9, ONEWALL Red #E50914, White Specular Chrome)
  const silverMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D9D9D9'),
    metalness: 0.96,
    roughness: 0.16,
    anisotropy: 0.85,
    anisotropyRotation: Math.PI / 6,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.55,
  });

  const redMetallicMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#E50914'),
    metalness: 0.86,
    roughness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: new THREE.Color('#380205'),
    emissiveIntensity: 0.45,
    envMapIntensity: 1.45,
  });

  const whiteChromeMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#F5F5F7'),
    metalness: 1.0,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
  });

  const gunmetalBackingMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#141418'),
    metalness: 0.92,
    roughness: 0.34,
    envMapIntensity: 1.2,
  });

  // 1. Open Ring - Outer Brushed Metallic Silver Structural Chassis
  const ringChassisShape = createOpenRingShape(rInner, rOuter, startAngle, endAngle);
  const ringChassisGeo = new THREE.ExtrudeGeometry(ringChassisShape, {
    depth: 0.24,
    curveSegments: 56,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 5,
  });
  ringChassisGeo.translate(0, 0, -0.12);
  ringChassisGeo.computeVertexNormals();
  const ringChassisMesh = new THREE.Mesh(ringChassisGeo, silverMaterial);
  ringChassisMesh.castShadow = true;
  ringChassisMesh.receiveShadow = true;
  ringGroup.add(ringChassisMesh);

  // 2. Open Ring - Vivid ONEWALL Red Metallic Face Inlay
  const ringInlayShape = createOpenRingShape(
    rInner + 0.048,
    rOuter - 0.048,
    startAngle - 0.02,
    endAngle + 0.02,
  );
  const ringInlayGeo = new THREE.ExtrudeGeometry(ringInlayShape, {
    depth: 0.09,
    curveSegments: 56,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.018,
    bevelSegments: 4,
  });
  ringInlayGeo.translate(0, 0, 0.13);
  ringInlayGeo.computeVertexNormals();
  const ringInlayMesh = new THREE.Mesh(ringInlayGeo, redMetallicMaterial);
  ringInlayMesh.castShadow = true;
  ringInlayMesh.receiveShadow = true;
  ringGroup.add(ringInlayMesh);

  // 3. Open Ring - Precision White Chrome Inner Rim Trim
  const chromeTrimShape = createOpenRingShape(
    rInner + 0.008,
    rInner + 0.034,
    startAngle - 0.01,
    endAngle + 0.01,
  );
  const chromeTrimGeo = new THREE.ExtrudeGeometry(chromeTrimShape, {
    depth: 0.04,
    curveSegments: 56,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  chromeTrimGeo.translate(0, 0, 0.155);
  const chromeTrimMesh = new THREE.Mesh(chromeTrimGeo, whiteChromeMaterial);
  ringGroup.add(chromeTrimMesh);

  // 4. Open Ring - Recessed Gunmetal Rear Spine
  const rearSpineShape = createOpenRingShape(rInner + 0.03, rOuter - 0.03, startAngle, endAngle);
  const rearSpineGeo = new THREE.ExtrudeGeometry(rearSpineShape, {
    depth: 0.05,
    curveSegments: 40,
    bevelEnabled: false,
  });
  rearSpineGeo.translate(0, 0, -0.185);
  const rearSpineMesh = new THREE.Mesh(rearSpineGeo, gunmetalBackingMaterial);
  ringGroup.add(rearSpineMesh);

  // 5. Machined Terminal Cap Accents at both open ends of the C-arc
  const capGeo = new THREE.CylinderGeometry(halfStroke * 0.42, halfStroke * 0.42, 0.28, 24);
  capGeo.rotateX(Math.PI / 2);
  const capStartMesh = new THREE.Mesh(capGeo, whiteChromeMaterial);
  capStartMesh.position.set(Math.cos(startAngle) * rMid, Math.sin(startAngle) * rMid, 0.04);
  const capEndMesh = new THREE.Mesh(capGeo, whiteChromeMaterial);
  capEndMesh.position.set(Math.cos(endAngle) * rMid, Math.sin(endAngle) * rMid, 0.04);
  ringGroup.add(capStartMesh, capEndMesh);

  // 6. Central Geometric '1' - Brushed Metallic Silver Core
  const oneChassisShape = createGeometricOneShape(scale, 0);
  const oneChassisGeo = new THREE.ExtrudeGeometry(oneChassisShape, {
    depth: 0.28,
    curveSegments: 8,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.042,
    bevelSegments: 5,
  });
  oneChassisGeo.translate(0, 0, -0.14);
  oneChassisGeo.computeVertexNormals();
  const oneChassisMesh = new THREE.Mesh(oneChassisGeo, silverMaterial);
  oneChassisMesh.castShadow = true;
  oneChassisMesh.receiveShadow = true;
  oneGroup.add(oneChassisMesh);

  // 7. Central Geometric '1' - Vivid ONEWALL Red Metallic Front Plate
  const oneFaceShape = createGeometricOneShape(scale, 6.2);
  const oneFaceGeo = new THREE.ExtrudeGeometry(oneFaceShape, {
    depth: 0.08,
    curveSegments: 8,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.016,
    bevelSegments: 4,
  });
  oneFaceGeo.translate(0, 0, 0.16);
  oneFaceGeo.computeVertexNormals();
  const oneFaceMesh = new THREE.Mesh(oneFaceGeo, redMetallicMaterial);
  oneFaceMesh.castShadow = true;
  oneFaceMesh.receiveShadow = true;
  oneGroup.add(oneFaceMesh);

  // 8. Central Geometric '1' - Specular Chrome Highlight Spine
  const spineGeo = new THREE.BoxGeometry(0.05, 1.85, 0.05);
  const spineMesh = new THREE.Mesh(spineGeo, whiteChromeMaterial);
  spineMesh.position.set(0.01, -0.04, 0.24);
  oneGroup.add(spineMesh);

  group.add(ringGroup);
  group.add(oneGroup);

  return {
    group,
    ringGroup,
    oneGroup,
    chromeTrimMesh,
    materials: [silverMaterial, redMetallicMaterial, whiteChromeMaterial, gunmetalBackingMaterial],
  };
}
