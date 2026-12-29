import * as THREE from 'three';
import { solveTwoBoneIK } from './ik';
import { desertNoise } from './perlin';

export interface LimbRig {
  upper: THREE.Mesh;
  lower: THREE.Mesh;
  len1: number;
  len2: number;
}

export interface BikeRig {
  root: THREE.Group;
  leanGroup: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  frontFork: THREE.Group;
  riderBody: THREE.Group;
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseColors: THREE.Color[];
  armL: LimbRig;
  armR: LimbRig;
  legL: LimbRig;
  legR: LimbRig;
}

export interface BikeTextureSet {
  tireMap: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  leatherMap?: THREE.CanvasTexture;
  leatherNormal?: THREE.CanvasTexture;
  leatherRough?: THREE.CanvasTexture;
}

export interface GantryTextureSet {
  steelMap: THREE.CanvasTexture;
  baseMap: THREE.CanvasTexture;
}

/**
 * Helper: appends a non-indexed BufferGeometry's attributes into flat arrays for efficient merging.
 */
function appendGeometry(
  raw: THREE.BufferGeometry,
  positions: number[],
  normals: number[],
  uvs: number[]
): void {
  const nonIdx = raw.index ? raw.toNonIndexed() : raw;
  if (!nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals();
  }
  const p = nonIdx.attributes.position.array as Float32Array;
  const n = nonIdx.attributes.normal.array as Float32Array;
  const uAttr = nonIdx.attributes.uv;
  const count = p.length / 3;
  for (let i = 0; i < p.length; i++) positions.push(p[i]);
  for (let i = 0; i < n.length; i++) normals.push(n[i]);
  if (uAttr) {
    const u = uAttr.array as Float32Array;
    for (let i = 0; i < u.length; i++) uvs.push(u[i]);
  } else {
    for (let i = 0; i < count; i++) {
      uvs.push(0, 0);
    }
  }
  if (nonIdx !== raw) nonIdx.dispose();
  raw.dispose();
}

function finalizeMerged(
  positions: number[],
  normals: number[],
  uvs: number[]
): THREE.BufferGeometry {
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return merged;
}

/**
 * High-detail procedural Rally Motorcycle + articulated rider with trellis frame,
 * knobby tread lugs, slotted brake rotors, rear monoshock, bevel-extruded bodywork,
 * elbow/knee armor pads, boots, gloves, and curved helmet/goggles.
 * Bottom-center grounded at y = 0, facing +Z forward (matches atan2(tx, tz) yaw).
 */
export function createBikeRig(
  primaryHex: string,
  accentHex: string,
  shadowTex: THREE.CanvasTexture,
  bikeTextures?: BikeTextureSet
): BikeRig {
  const root = new THREE.Group();
  const leanGroup = new THREE.Group();
  root.add(leanGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    roughness: 0.2,
    metalness: 0.48,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.34,
    metalness: 0.25,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: bikeTextures ? 0xffffff : '#25211f',
    map: bikeTextures?.carbonMap,
    bumpMap: bikeTextures?.carbonMap,
    bumpScale: 0.03,
    roughness: 0.62,
    metalness: 0.45,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#202428',
    roughness: 0.48,
    metalness: 0.82,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d8dde2',
    roughness: 0.16,
    metalness: 0.94,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    roughness: 0.32,
    metalness: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: bikeTextures ? 0xffffff : '#1b1918',
    map: bikeTextures?.tireMap,
    bumpMap: bikeTextures?.tireBump,
    bumpScale: 0.09,
    roughness: 0.92,
    metalness: 0.04,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: bikeTextures?.leatherMap ? 0xffffff : '#4a3d34',
    map: bikeTextures?.leatherMap ?? bikeTextures?.carbonMap,
    normalMap: bikeTextures?.leatherNormal,
    roughnessMap: bikeTextures?.leatherRough,
    ...(!bikeTextures?.leatherMap && bikeTextures?.carbonMap
      ? { bumpMap: bikeTextures.carbonMap, bumpScale: 0.025 }
      : {}),
    roughness: 0.9,
    metalness: 0.05,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: bikeTextures?.leatherMap ? 0xffffff : '#504a44',
    map: bikeTextures?.leatherMap ?? bikeTextures?.carbonMap,
    normalMap: bikeTextures?.leatherNormal,
    roughnessMap: bikeTextures?.leatherRough,
    roughness: 0.85,
    metalness: 0.06,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1c1917',
    roughness: 0.68,
    metalness: 0.16,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    roughness: 0.08,
    metalness: 0.94,
    emissive: '#92400e',
    emissiveIntensity: 0.25,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbe6',
    emissive: '#fff3c4',
    emissiveIntensity: 1.9,
    roughness: 0.1,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: '#ff3b30',
    emissive: '#ff2d20',
    emissiveIntensity: 1.65,
    roughness: 0.2,
  });
  const coilMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.36,
    metalness: 0.35,
  });

  // High-detail knobby spoked rally wheel with tread lugs, brake rotor, caliper & sprocket
  const buildWheel = (radius: number, tube: number, isRear: boolean) => {
    const wheel = new THREE.Group();

    // Smooth high-segment tire carcass
    const tire = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, 34), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    wheel.add(tire);

    // Physical knobby off-road tread blocks ringing the tire circumference
    const lugGeo = new THREE.BoxGeometry(tube * 1.48, 0.028, 0.048);
    const lugCount = 16;
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, tireMat);
      lug.position.set(0, Math.cos(a) * (radius + tube * 0.94), Math.sin(a) * (radius + tube * 0.94));
      lug.rotation.x = a;
      wheel.add(lug);
    }

    // Deep-dish anodized rim hoop + spoke nipple ring
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - tube * 0.58, tube * 0.32, 10, 28), chromeMat);
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);

    // Machined billet hub + axle nut caps
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.25, 16), frameMat);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);

    const capGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.3, 10);
    const axleCap = new THREE.Mesh(capGeo, chromeMat);
    axleCap.rotation.z = Math.PI / 2;
    wheel.add(axleCap);

    // 8 crossed wire-style spokes (front & rear flanges)
    const spokeGeo = new THREE.CylinderGeometry(0.008, 0.008, (radius - tube * 0.55) * 2.02, 5);
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(spokeGeo, chromeMat);
      sp.rotation.x = (i * Math.PI) / 8;
      sp.position.x = i % 2 === 0 ? 0.03 : -0.03;
      wheel.add(sp);
    }

    // Steel slotted brake disc rotor on right side
    const rotorR = radius * 0.52;
    const rotor = new THREE.Mesh(new THREE.RingGeometry(rotorR * 0.56, rotorR, 20), rotorMat);
    rotor.rotation.y = Math.PI / 2;
    rotor.position.x = 0.115;
    rotor.material = rotorMat.clone();
    rotor.material.side = THREE.DoubleSide;
    wheel.add(rotor);

    // Rear drive sprocket gear on left side
    if (isRear) {
      const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.018, 16), darkMetalMat);
      sprocket.rotation.z = Math.PI / 2;
      sprocket.position.x = -0.118;
      wheel.add(sprocket);
    }

    return wheel;
  };

  // 1 & 2. Front & Rear knobby rally wheels
  const rearWheel = buildWheel(0.36, 0.115, true);
  rearWheel.position.set(0, 0.475, -0.78);
  leanGroup.add(rearWheel);

  const frontWheel = buildWheel(0.38, 0.095, false);
  frontWheel.position.set(0, 0.475, 0.86);
  leanGroup.add(frontWheel);

  // 3. Twin-spar aluminum swingarm + chain guard + rear brake caliper
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), chromeMat);
    arm.position.set(side * 0.165, 0.5, -0.46);
    arm.rotation.x = 0.05;
    leanGroup.add(arm);
  }
  const swingCross = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.16), darkMetalMat);
  swingCross.position.set(0, 0.52, -0.16);
  leanGroup.add(swingCross);

  const rearCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.11), accentMat);
  rearCaliper.position.set(0.135, 0.62, -0.72);
  leanGroup.add(rearCaliper);

  // Rear monoshock coil spring visible beneath seat
  const shockGroup = new THREE.Group();
  shockGroup.position.set(0, 0.69, -0.34);
  shockGroup.rotation.x = 0.58;
  const shockShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 8), chromeMat);
  shockGroup.add(shockShaft);
  for (let i = 0; i < 6; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.011, 6, 12), coilMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = -0.11 + i * 0.044;
    shockGroup.add(coil);
  }
  leanGroup.add(shockGroup);

  // Curved beveled rear fender
  const rFenderShape = new THREE.Shape();
  rFenderShape.moveTo(0, 0.04);
  rFenderShape.quadraticCurveTo(-0.34, 0.08, -0.62, -0.06);
  rFenderShape.lineTo(-0.62, -0.12);
  rFenderShape.quadraticCurveTo(-0.32, 0.0, 0, -0.03);
  rFenderShape.closePath();
  const rFenderGeo = new THREE.ExtrudeGeometry(rFenderShape, {
    depth: 0.21,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.016,
    bevelSegments: 2,
  });
  rFenderGeo.center();
  const rearFender = new THREE.Mesh(rFenderGeo, paintMat);
  rearFender.rotation.y = -Math.PI / 2;
  rearFender.position.set(0, 0.96, -0.82);
  rearFender.castShadow = true;
  leanGroup.add(rearFender);

  // 4. Sculpted engine block, cooling fins, header pipes, skid plate & tubular trellis frame
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.52), frameMat);
  engine.position.set(0, 0.61, -0.04);
  engine.castShadow = true;
  leanGroup.add(engine);

  // Side clutch/stator dome covers
  for (const side of [-1, 1]) {
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.075, 14), darkMetalMat);
    cover.rotation.z = Math.PI / 2;
    cover.position.set(side * 0.175, 0.54, -0.04);
    leanGroup.add(cover);
  }
  // Ribbed engine cylinder cooling fins
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.26), rotorMat);
    fin.position.set(0, 0.72 + i * 0.034, 0.09);
    fin.rotation.x = -0.25;
    leanGroup.add(fin);
  }

  // Steel trellis frame tubes connecting steering head to swingarm pivot
  const tubeGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.68, 7);
  for (const side of [-1, 1]) {
    const upperRail = new THREE.Mesh(tubeGeo, accentMat);
    upperRail.position.set(side * 0.17, 0.86, 0.2);
    upperRail.rotation.x = 1.18;
    leanGroup.add(upperRail);

    const lowerRail = new THREE.Mesh(tubeGeo, darkMetalMat);
    lowerRail.position.set(side * 0.165, 0.64, 0.24);
    lowerRail.rotation.x = 0.62;
    leanGroup.add(lowerRail);
  }

  // Angled aluminum rally bash / skid plate
  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.52), chromeMat);
  skidPlate.position.set(0, 0.37, 0.04);
  skidPlate.rotation.x = -0.22;
  leanGroup.add(skidPlate);

  // Radiator louver shrouds
  for (const side of [-1, 1]) {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.22), darkMetalMat);
    rad.position.set(side * 0.21, 0.8, 0.38);
    rad.rotation.x = -0.22;
    leanGroup.add(rad);
  }

  // 5. Sculpted fuel tank & side rally fairings (smooth curved ExtrudeGeometry with bevels)
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-0.46, 0);
  tankShape.quadraticCurveTo(-0.08, -0.02, 0.38, 0.06);
  tankShape.quadraticCurveTo(0.56, 0.2, 0.52, 0.36);
  tankShape.quadraticCurveTo(0.3, 0.56, 0.14, 0.53);
  tankShape.quadraticCurveTo(-0.14, 0.44, -0.34, 0.24);
  tankShape.closePath();
  const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.055,
    bevelSegments: 3,
    curveSegments: 10,
  });
  tankGeo.center();
  const tank = new THREE.Mesh(tankGeo, paintMat);
  tank.rotation.y = Math.PI / 2;
  tank.position.set(0, 0.96, 0.14);
  tank.castShadow = true;
  leanGroup.add(tank);

  // CNC fuel cap atop tank
  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.032, 12), chromeMat);
  fuelCap.position.set(0, 1.25, 0.22);
  fuelCap.rotation.x = 0.22;
  leanGroup.add(fuelCap);

  // Accent livery stripe panels
  const stripeGeo = new THREE.BoxGeometry(0.51, 0.12, 0.58);
  const stripe = new THREE.Mesh(stripeGeo, accentMat);
  stripe.position.set(0, 0.98, 0.22);
  stripe.rotation.x = -0.2;
  leanGroup.add(stripe);

  // 6. Sculpted worn-leather rally saddle seat (rounded beveled profile)
  const seatShape = new THREE.Shape();
  seatShape.moveTo(-0.36, 0.02);
  seatShape.quadraticCurveTo(-0.08, -0.02, 0.32, 0.04);
  seatShape.quadraticCurveTo(0.36, 0.12, 0.26, 0.14);
  seatShape.quadraticCurveTo(-0.06, 0.10, -0.34, 0.15);
  seatShape.closePath();
  const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  seatGeo.center();
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.rotation.y = Math.PI / 2;
  seat.position.set(0, 0.97, -0.32);
  seat.rotation.x = 0.08;
  leanGroup.add(seat);

  // 7. Front Inverted Fork Assembly + Triple Clamps + Rally Nav Tower + Handguards
  const frontFork = new THREE.Group();
  frontFork.position.set(0, 0.88, 0.64);
  leanGroup.add(frontFork);

  const upperForkGeo = new THREE.CylinderGeometry(0.044, 0.042, 0.52, 12);
  const lowerForkGeo = new THREE.CylinderGeometry(0.032, 0.03, 0.48, 12);
  for (const side of [-1, 1]) {
    const uTube = new THREE.Mesh(upperForkGeo, accentMat);
    uTube.position.set(side * 0.145, 0.02, 0.04);
    uTube.rotation.x = -0.36;
    frontFork.add(uTube);

    const lTube = new THREE.Mesh(lowerForkGeo, chromeMat);
    lTube.position.set(side * 0.145, -0.32, 0.16);
    lTube.rotation.x = -0.36;
    frontFork.add(lTube);
  }
  // Machined upper & lower triple clamps
  for (const cy of [0.22, 0.04]) {
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.11), darkMetalMat);
    clamp.position.set(0, cy, -0.02 + (0.22 - cy) * 0.34);
    clamp.rotation.x = -0.36;
    frontFork.add(clamp);
  }

  // Curved high-mount motocross front fender
  const fFenderShape = new THREE.Shape();
  fFenderShape.moveTo(-0.18, 0.02);
  fFenderShape.quadraticCurveTo(0.14, 0.07, 0.36, -0.04);
  fFenderShape.lineTo(0.35, -0.08);
  fFenderShape.quadraticCurveTo(0.12, 0.01, -0.18, -0.03);
  fFenderShape.closePath();
  const fFenderGeo = new THREE.ExtrudeGeometry(fFenderShape, {
    depth: 0.19,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  fFenderGeo.center();
  const highFender = new THREE.Mesh(fFenderGeo, paintMat);
  highFender.rotation.y = -Math.PI / 2;
  highFender.position.set(0, 0.03, 0.25);
  frontFork.add(highFender);

  // Dakar rally headlight tower & curved windscreen
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.26), paintMat);
  tower.position.set(0, 0.32, 0.12);
  tower.rotation.x = -0.18;
  frontFork.add(tower);

  const windshield = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.19, 0.34, 12, 1, true, -0.9, 1.8),
    new THREE.MeshPhysicalMaterial({
      color: '#cbd5e1',
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    })
  );
  windshield.position.set(0, 0.55, 0.06);
  windshield.rotation.x = -0.45;
  frontFork.add(windshield);

  // Twin circular LED projector rally headlights with chrome bezels
  const bezelGeo = new THREE.TorusGeometry(0.056, 0.011, 8, 16);
  const lensGeo = new THREE.CircleGeometry(0.048, 16);
  for (const side of [-1, 1]) {
    const bezel = new THREE.Mesh(bezelGeo, chromeMat);
    bezel.position.set(side * 0.075, 0.31, 0.255);
    bezel.rotation.x = -0.18;
    frontFork.add(bezel);

    const lens = new THREE.Mesh(lensGeo, headlightMat);
    lens.position.set(side * 0.075, 0.31, 0.258);
    lens.rotation.x = -0.18;
    frontFork.add(lens);
  }

  // Tapered handlebars + bar pad + rubber grips + brake/clutch levers + handguards
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 10), darkMetalMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.34, -0.05);
  frontFork.add(bar);

  const barPad = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 10), accentMat);
  barPad.rotation.z = Math.PI / 2;
  barPad.position.set(0, 0.36, -0.04);
  frontFork.add(barPad);

  const gripGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10);
  const guardGeo = new THREE.BoxGeometry(0.16, 0.095, 0.1);
  const leverGeo = new THREE.BoxGeometry(0.12, 0.016, 0.024);
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(gripGeo, bootMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.39, 0.34, -0.05);
    frontFork.add(grip);

    const lever = new THREE.Mesh(leverGeo, chromeMat);
    lever.position.set(side * 0.32, 0.34, 0.015);
    lever.rotation.y = side * -0.18;
    frontFork.add(lever);

    const guard = new THREE.Mesh(guardGeo, accentMat);
    guard.position.set(side * 0.37, 0.34, 0.035);
    frontFork.add(guard);
  }

  // 8. Rear brake taillight bar & license bracket
  const plateBracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.025), darkMetalMat);
  plateBracket.position.set(0, 0.88, -1.1);
  plateBracket.rotation.x = 0.32;
  leanGroup.add(plateBracket);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.048), tailLightMat);
  tailLight.position.set(0, 0.99, -1.09);
  leanGroup.add(tailLight);

  // 9. Twin sculpted exhaust silencers with carbon end-caps & dark recessed bores
  const exhaustGeo = new THREE.CylinderGeometry(0.064, 0.072, 0.64, 14);
  const endCapGeo = new THREE.CylinderGeometry(0.05, 0.065, 0.11, 14);
  const boreGeo = new THREE.CircleGeometry(0.042, 12);
  const boreMat = new THREE.MeshBasicMaterial({ color: '#0b0c0e' });
  const headerGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.68, 10);

  for (const side of [-1, 1]) {
    const header = new THREE.Mesh(headerGeo, chromeMat);
    header.rotation.x = Math.PI / 2 - 0.12;
    header.position.set(side * 0.19, 0.56, -0.22);
    leanGroup.add(header);

    const ex = new THREE.Mesh(exhaustGeo, chromeMat);
    ex.rotation.x = Math.PI / 2 - 0.18;
    ex.position.set(side * 0.22, 0.78, -0.78);
    leanGroup.add(ex);

    const cap = new THREE.Mesh(endCapGeo, darkMetalMat);
    cap.rotation.x = Math.PI / 2 - 0.18;
    cap.position.set(side * 0.22, 0.84, -1.12);
    leanGroup.add(cap);

    const bore = new THREE.Mesh(boreGeo, boreMat);
    bore.rotation.y = Math.PI;
    bore.rotation.x = 0.18;
    bore.position.set(side * 0.22, 0.85, -1.18);
    leanGroup.add(bore);
  }

  const flameGeo = new THREE.ConeGeometry(0.09, 0.95, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.9,
  });
  const flameLeft = new THREE.Mesh(flameGeo, flameMat);
  flameLeft.position.set(-0.22, 0.74, -1.56);
  flameLeft.visible = false;
  leanGroup.add(flameLeft);

  const flameRight = new THREE.Mesh(flameGeo, flameMat);
  flameRight.position.set(0.22, 0.74, -1.56);
  flameRight.visible = false;
  leanGroup.add(flameRight);

  // 10. Sculpted Articulated Rally Rider
  const riderBody = new THREE.Group();
  riderBody.position.set(0, 1.03, -0.22);
  leanGroup.add(riderBody);

  // Smooth rounded leather torso jacket with chest armor plate
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.26, 8, 16), suitMat);
  torso.scale.set(1.18, 1, 0.78);
  torso.position.set(0, 0.34, 0.14);
  torso.rotation.x = 0.42;
  torso.castShadow = true;
  riderBody.add(torso);

  const chestArmor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), paintMat);
  chestArmor.position.set(0, 0.42, 0.28);
  chestArmor.rotation.x = 0.42;
  riderBody.add(chestArmor);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 10), paintMat);
  shoulders.scale.set(1.32, 0.62, 0.74);
  shoulders.position.set(0, 0.54, 0.22);
  shoulders.rotation.x = 0.38;
  riderBody.add(shoulders);

  // Sleek beveled hydration backpack with cap & hose collar
  const packGeo = new THREE.BoxGeometry(0.22, 0.32, 0.11);
  const backpack = new THREE.Mesh(packGeo, frameMat);
  backpack.position.set(0, 0.38, -0.02);
  backpack.rotation.x = 0.42;
  riderBody.add(backpack);

  const packCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10), accentMat);
  packCap.rotation.x = Math.PI / 2 + 0.42;
  packCap.position.set(0, 0.44, -0.068);
  riderBody.add(packCap);

  // High-detail aerodynamic MX helmet + chin bar + peak + curved wrap-around goggles
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.188, 20, 16), paintMat);
  helmet.position.set(0, 0.74, 0.3);
  helmet.scale.set(0.95, 0.98, 1.14);
  helmet.castShadow = true;
  riderBody.add(helmet);

  const chinBar = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.095, 0.12), bootMat);
  chinBar.position.set(0, 0.65, 0.44);
  chinBar.rotation.x = 0.16;
  riderBody.add(chinBar);

  const helmetPeak = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.024, 0.21), accentMat);
  helmetPeak.position.set(0, 0.86, 0.46);
  helmetPeak.rotation.x = 0.14;
  riderBody.add(helmetPeak);

  const goggles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.175, 0.175, 0.095, 16, 1, true, -0.82, 1.64),
    visorMat
  );
  goggles.position.set(0, 0.75, 0.33);
  riderBody.add(goggles);

  // 2-bone IK articulated rider arms & legs with joint armor spheres, gloves & MX boots
  const buildLimb = (
    radiusTop: number,
    radiusBot: number,
    len1: number,
    len2: number,
    mat: THREE.Material,
    isArm: boolean
  ): LimbRig => {
    const g1 = new THREE.CapsuleGeometry(radiusTop, Math.max(0.05, len1 - radiusTop * 1.4), 6, 12);
    const g2 = new THREE.CapsuleGeometry(radiusBot, Math.max(0.05, len2 - radiusBot * 1.4), 6, 12);
    const upper = new THREE.Mesh(g1, mat);
    const lower = new THREE.Mesh(g2, mat);

    // Padded elbow/knee armor cap anchored at upper distal joint
    const pad = new THREE.Mesh(
      new THREE.SphereGeometry(radiusBot * 1.18, 10, 8),
      isArm ? paintMat : accentMat
    );
    pad.position.y = -len1 * 0.45;
    upper.add(pad);

    // Motocross boot cuff or glove cuff at limb end
    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(radiusBot * (isArm ? 1.05 : 1.25), 8, 8),
      bootMat
    );
    tip.position.y = -len2 * 0.46;
    if (!isArm) {
      tip.scale.set(0.95, 0.85, 1.45);
    }
    lower.add(tip);

    leanGroup.add(upper, lower);
    return { upper, lower, len1, len2 };
  };

  const armL = buildLimb(0.056, 0.048, 0.3, 0.31, suitMat, true);
  const armR = buildLimb(0.056, 0.048, 0.3, 0.31, suitMat, true);
  const legL = buildLimb(0.078, 0.062, 0.34, 0.36, suitMat, false);
  const legR = buildLimb(0.078, 0.062, 0.34, 0.36, suitMat, false);

  // Soft radial contact shadow disc directly beneath bike
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 3.2),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  const flashMaterials = [paintMat, accentMat];
  const baseColors = flashMaterials.map((m) => m.color.clone());

  const rig: BikeRig = {
    root,
    leanGroup,
    frontWheel,
    rearWheel,
    frontFork,
    riderBody,
    flameLeft,
    flameRight,
    shadowDisc,
    flashMaterials,
    baseColors,
    armL,
    armR,
    legL,
    legR,
  };
  updateRiderIK(rig, 0, 0, false);
  return rig;
}

const _ikA = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikUp = new THREE.Vector3(0, 1, 0);

function placeSegment(
  mesh: THREE.Mesh,
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): void {
  _ikA.set(a.x, a.y, a.z);
  _ikB.set(b.x, b.y, b.z);
  mesh.position.copy(_ikA).add(_ikB).multiplyScalar(0.5);
  _ikDir.subVectors(_ikB, _ikA);
  const len = _ikDir.length();
  if (len > 1e-4) {
    _ikDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(_ikUp, _ikDir);
  }
}

/**
 * Updates both arms and both legs using analytic 3D two-bone inverse kinematics
 * so the rider's hands stay locked onto the rotating handlebar grips and knees
 * shift dynamically with bike lean and boost tuck.
 */
export function updateRiderIK(rig: BikeRig, steerAngle: number, roll: number, boosting: boolean): void {
  const cosS = Math.cos(steerAngle);
  const sinS = Math.sin(steerAngle);
  const leanShift = -roll * 0.14;
  const tuckY = boosting ? -0.07 : 0;

  const forkX = 0;
  const forkY = 1.22;
  const forkZ = 0.64;
  const localGripZ = -0.05;

  for (const side of [-1, 1]) {
    const isLeft = side < 0;
    const arm = isLeft ? rig.armL : rig.armR;
    const leg = isLeft ? rig.legL : rig.legR;

    const shoulder = {
      x: side * 0.24 + leanShift,
      y: 1.54 + tuckY,
      z: -0.04 + (boosting ? 0.06 : 0),
    };
    const gx = side * 0.36;
    const grip = {
      x: forkX + gx * cosS + localGripZ * sinS,
      y: forkY,
      z: forkZ - gx * sinS + localGripZ * cosS,
    };
    const elbowPole = {
      x: side * 0.56 + leanShift,
      y: 1.26,
      z: 0.18,
    };

    const armSol = solveTwoBoneIK(shoulder, grip, arm.len1, arm.len2, elbowPole);
    placeSegment(arm.upper, shoulder, armSol.joint);
    placeSegment(arm.lower, armSol.joint, armSol.end);

    const hip = {
      x: side * 0.17 + leanShift * 0.6,
      y: 1.04 + tuckY * 0.5,
      z: -0.22,
    };
    const footpeg = {
      x: side * 0.24,
      y: 0.48,
      z: -0.1,
    };
    const kneePole = {
      x: side * (0.42 + (isLeft ? Math.max(0, roll) * 0.18 : Math.max(0, -roll) * 0.18)),
      y: 0.86,
      z: 0.38,
    };
    const legSol = solveTwoBoneIK(hip, footpeg, leg.len1, leg.len2, kneePole);
    placeSegment(leg.upper, hip, legSol.joint);
    placeSegment(leg.lower, legSol.joint, legSol.end);
  }
}

/**
 * Detailed open-lattice steel truss Start/Finish rally gantry with X-bracing,
 * stepped anchor-bolted hazard plinths, overhead floodlight pods, and wind-fluttering flags.
 */
export function createStartGantry(
  bannerTex: THREE.CanvasTexture,
  trackHalfWidth: number,
  flagMatOverride?: THREE.Material,
  gantryTextures?: GantryTextureSet
): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: gantryTextures ? 0xffffff : '#2e2723',
    map: gantryTextures?.steelMap,
    bumpMap: gantryTextures?.steelMap,
    bumpScale: 0.04,
    roughness: 0.54,
    metalness: 0.72,
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#202428',
    roughness: 0.45,
    metalness: 0.82,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: gantryTextures ? 0xffffff : '#f59e0b',
    map: gantryTextures?.baseMap,
    bumpMap: gantryTextures?.baseMap,
    bumpScale: 0.05,
    roughness: 0.72,
    metalness: 0.12,
  });
  const floodMat = new THREE.MeshStandardMaterial({
    color: '#fff7d6',
    emissive: '#ffe6a3',
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });
  const flagMat = flagMatOverride ?? amberMat;

  const postX = trackHalfWidth + 1.4;
  const height = 8.4;

  const cornerGeo = new THREE.BoxGeometry(0.16, height + 2.2, 0.16);
  const braceGeo = new THREE.BoxGeometry(0.08, 1.35, 0.08);
  const boltGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.14, 6);

  for (const side of [-1, 1]) {
    const px = side * postX;
    // 4-chord open-lattice steel truss tower
    for (const ox of [-0.42, 0.42]) {
      for (const oz of [-0.42, 0.42]) {
        const chord = new THREE.Mesh(cornerGeo, steelMat);
        chord.position.set(px + ox, height * 0.5 - 1.1, oz);
        chord.castShadow = true;
        group.add(chord);
      }
    }
    // Diagonal X-braces up each tower face
    for (let y = 0.6; y < height; y += 1.45) {
      for (const faceZ of [-0.42, 0.42]) {
        const b1 = new THREE.Mesh(braceGeo, darkSteel);
        b1.position.set(px, y, faceZ);
        b1.rotation.z = 0.68;
        group.add(b1);
        const b2 = new THREE.Mesh(braceGeo, darkSteel);
        b2.position.set(px, y, faceZ);
        b2.rotation.z = -0.68;
        group.add(b2);
      }
    }

    // Stepped hazard concrete base plinth + chamfered collar + 4 anchor bolts
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.05, 2.2, 2.05), amberMat);
    base.position.set(px, -0.45, 0);
    group.add(base);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 1.42), darkSteel);
    collar.position.set(px, 0.78, 0);
    group.add(collar);

    for (const bx of [-0.52, 0.52]) {
      for (const bz of [-0.52, 0.52]) {
        const bolt = new THREE.Mesh(boltGeo, steelMat);
        bolt.position.set(px + bx, 1.02, bz);
        group.add(bolt);
      }
    }

    // Tall rally flag banners flanking the gantry (high subdivision for smooth wave flutter)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 4.4, 10), darkSteel);
    pole.position.set(px, height + 2.0, 0);
    group.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), amberMat);
    finial.position.set(px, height + 4.25, 0);
    group.add(finial);

    const flagGeo = new THREE.PlaneGeometry(1.25, 2.6, 8, 14);
    flagGeo.translate(0.62, 0, 0);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(px, height + 2.6, 0);
    group.add(flag);
  }

  // Overhead truss beam & double-sided banner matched to texture ratio
  const bannerW = postX * 2 - 0.2;
  const bannerH = 2.82;
  const truss = new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 1.2, bannerH, 0.8), steelMat);
  truss.position.set(0, height - 0.9, 0);
  truss.castShadow = true;
  group.add(truss);

  // Overhead cap rail & 4 angled gantry floodlight pods aimed onto the start grid
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 1.6, 0.22, 1.05), darkSteel);
  topRail.position.set(0, height + 0.58, 0);
  group.add(topRail);

  const botRail = new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 1.6, 0.22, 1.05), darkSteel);
  botRail.position.set(0, height - 2.38, 0);
  group.add(botRail);

  for (const fx of [-6.5, -2.2, 2.2, 6.5]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.65), darkSteel);
    arm.position.set(fx, height + 0.72, -0.58);
    group.add(arm);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.42), darkSteel);
    hood.position.set(fx, height + 0.64, -0.92);
    hood.rotation.x = 0.48;
    group.add(hood);
    const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.18), floodMat);
    bulb.position.set(fx, height + 0.56, -1.08);
    bulb.rotation.x = Math.PI / 2 - 0.48;
    group.add(bulb);
  }

  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bannerTex,
    roughness: 0.48,
    metalness: 0.08,
  });
  const frontBanner = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, bannerH), bannerMat);
  frontBanner.position.set(0, height - 0.9, 0.43);
  group.add(frontBanner);

  const backBanner = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, bannerH), bannerMat);
  backBanner.rotation.y = Math.PI;
  backBanner.position.set(0, height - 0.9, -0.43);
  group.add(backBanner);

  return group;
}

/**
 * High-detail sculpted mossy granite natural arch with multi-octave strata displacement
 * and subdivided rock buttresses.
 */
export function createCanyonArch(
  span: number,
  height: number,
  sandstoneMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  const halfSpan = span * 0.5;

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-halfSpan, -3, 0),
    new THREE.Vector3(-halfSpan * 0.86, height * 0.58, 0.8),
    new THREE.Vector3(-halfSpan * 0.36, height * 0.96, -0.4),
    new THREE.Vector3(0, height, 0),
    new THREE.Vector3(halfSpan * 0.38, height * 0.94, 0.5),
    new THREE.Vector3(halfSpan * 0.85, height * 0.56, -0.6),
    new THREE.Vector3(halfSpan, -3, 0),
  ]);

  const archGeo = new THREE.TubeGeometry(curve, 44, 3.35, 16, false);
  const pos = archGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const macro = desertNoise.fbm2D(x * 0.14 + y * 0.11, z * 0.18 + 5.1, 4) * 1.9;
    const shelf = Math.sin(y * 1.35 + macro * 0.8) * 0.42;
    const crag = desertNoise.fbm2D(y * 0.32 + z * 0.25, x * 0.28 - 3.4, 3) * 0.95;
    pos.setXYZ(i, x + macro + shelf * 0.5, y + crag * 0.85, z + macro * 0.85 + crag * 0.6);
  }
  archGeo.computeVertexNormals();
  const archMesh = new THREE.Mesh(archGeo, sandstoneMat);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  // Sculpted subdivided mossy granite buttress anchors
  const pillarGeo = createBoulderGeometry(1.0);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, sandstoneMat);
    pillar.position.set(side * (halfSpan + 1.2), height * 0.22 - 1.2, 0);
    pillar.scale.set(5.4, height * 0.44, 5.2);
    pillar.rotation.y = side * 0.9;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);
  }

  return group;
}

export function createSaguaroGroup(cactusMat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 4.4, 9), cactusMat);
  trunk.position.y = 2.1;
  g.add(trunk);
  return g;
}

/**
 * High-detail ridge-eroded mountain peak mesh framing the misty forest horizon.
 */
export function createMesaMesh(
  radius: number,
  height: number,
  sandstoneMat: THREE.MeshStandardMaterial
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius * 0.38, radius, height, 28, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const ridge = desertNoise.fbm2D(Math.cos(angle) * 2.4 + radius * 0.05, Math.sin(angle) * 2.4 + y * 0.05, 4);
    const gully = Math.abs(Math.sin(angle * 7.0 + ridge * 2.2)) * 0.14;
    const ledge = desertNoise.noise2D(angle * 2.2, y * 0.16) * 0.1;
    const jag = 1 + ridge * 0.38 + ledge - gully;
    pos.setXYZ(i, x * jag, y + ridge * 2.4, z * jag);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, sandstoneMat);
  mesh.position.y = height * 0.5 - 3;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Sculpted furrowed tree trunk with flared buttress roots, subtle organic bend,
 * stubbed lower deadwood, and 4 whorls of real woody branches grounded at y = 0.
 */
export function createPineTrunkGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  // 1. Flared, slightly curved main trunk tapering up to the forest crown apex
  const trunk = new THREE.CylinderGeometry(0.14, 0.74, 15.8, 12, 9);
  trunk.translate(0, 7.6, 0);
  const pos = trunk.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const rootMask = Math.max(0, 1 - y / 3.0);
    const rootLobe = 1 + rootMask * rootMask * (0.5 + 0.36 * Math.cos(angle * 5.0));
    const sway = Math.sin(y * 0.28) * 0.16;
    const barkRough = 1 + desertNoise.noise2D(angle * 2.4, y * 0.85) * 0.11;
    x = x * rootLobe * barkRough + sway;
    z = z * rootLobe * barkRough;
    pos.setXYZ(i, x, y, z);
  }
  trunk.computeVertexNormals();
  appendGeometry(trunk, positions, normals, uvs);

  // 2. Lower deadwood stubs beneath the canopy
  const stubs: Array<{ y: number; ang: number; len: number; r: number }> = [
    { y: 3.6, ang: 0.4, len: 1.45, r: 0.085 },
    { y: 4.3, ang: 2.3, len: 1.65, r: 0.085 },
    { y: 4.9, ang: 4.2, len: 1.35, r: 0.075 },
  ];
  for (const s of stubs) {
    const b = new THREE.CylinderGeometry(s.r * 0.3, s.r, s.len, 6, 1);
    b.translate(0, s.len * 0.5, 0);
    b.rotateZ(1.22);
    b.rotateY(s.ang);
    b.translate(0, s.y, 0);
    appendGeometry(b, positions, normals, uvs);
  }

  // 3. Five whorled tiers of real tapering woody branches holding alpha-cut needle tufts
  const whorls: Array<{ y: number; count: number; len: number; r: number; droop: number; rot: number }> = [
    { y: 3.8, count: 6, len: 4.5, r: 0.12, droop: 1.42, rot: 0.2 },
    { y: 6.1, count: 6, len: 4.1, r: 0.11, droop: 1.36, rot: 0.65 },
    { y: 8.5, count: 5, len: 3.45, r: 0.095, droop: 1.28, rot: 0.1 },
    { y: 10.9, count: 5, len: 2.65, r: 0.08, droop: 1.2, rot: 0.78 },
    { y: 13.1, count: 4, len: 1.85, r: 0.065, droop: 1.1, rot: 0.35 },
  ];
  for (const w of whorls) {
    for (let i = 0; i < w.count; i++) {
      const ang = (i / w.count) * Math.PI * 2 + w.rot;
      const b = new THREE.CylinderGeometry(w.r * 0.28, w.r, w.len, 6, 1);
      b.translate(0, w.len * 0.5, 0);
      b.rotateZ(-w.droop);
      b.rotateY(ang);
      b.translate(0, w.y, 0);
      appendGeometry(b, positions, normals, uvs);
    }
  }

  return finalizeMerged(positions, normals, uvs);
}

/**
 * Volumetric 3-card curved alpha-cut pine needle-spray tuft cluster.
 * Every card carries clean 0..1 UVs matching createPineNeedleBranchTexture.
 */
export function createNeedleTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const cardSpecs: Array<{ yaw: number; pitch: number; roll: number; w: number; h: number }> = [
    { yaw: 0.0, pitch: 0.28, roll: 0.0, w: 4.6, h: 4.6 },
    { yaw: 1.05, pitch: -0.24, roll: 0.16, w: 4.3, h: 4.4 },
    { yaw: -1.05, pitch: 0.22, roll: -0.16, w: 4.3, h: 4.4 },
  ];

  for (const c of cardSpecs) {
    const plane = new THREE.PlaneGeometry(c.w, c.h, 1, 2);
    plane.translate(0, c.h * 0.38, 0);
    // Gentle outward arch droop along each bough spray card
    const pos = plane.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / c.h;
      pos.setZ(i, pos.getZ(i) - t * t * 0.65);
    }
    plane.rotateX(c.pitch);
    plane.rotateZ(c.roll);
    plane.rotateY(c.yaw);
    plane.computeVertexNormals();
    appendGeometry(plane, positions, normals, uvs);
  }

  return finalizeMerged(positions, normals, uvs);
}

export interface TuftPlacement {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  s: number;
  shade: number;
}

/**
 * Deterministic 28-tuft placement table clothing every woody branch whorl from y=3.8 to apex.
 * Multiplying ~40 trees/chunk x 28 tufts yields thousands of instanced alpha-cut needle copies.
 */
export function getTreeTuftLocalOffsets(): TuftPlacement[] {
  const out: TuftPlacement[] = [];
  const whorls: Array<{ y: number; count: number; rad: number; scale: number; rot: number; shade: number }> = [
    { y: 3.8, count: 6, rad: 2.55, scale: 1.48, rot: 0.2, shade: 0.7 },
    { y: 6.1, count: 6, rad: 2.25, scale: 1.38, rot: 0.65, shade: 0.82 },
    { y: 8.5, count: 5, rad: 1.85, scale: 1.28, rot: 0.1, shade: 0.94 },
    { y: 10.9, count: 5, rad: 1.38, scale: 1.16, rot: 0.78, shade: 1.04 },
    { y: 13.1, count: 4, rad: 0.92, scale: 1.02, rot: 0.35, shade: 1.14 },
  ];

  for (const w of whorls) {
    for (let i = 0; i < w.count; i++) {
      const ang = (i / w.count) * Math.PI * 2 + w.rot;
      out.push({
        x: Math.cos(ang) * w.rad,
        y: w.y + Math.sin(i * 2.1) * 0.28,
        z: Math.sin(ang) * w.rad,
        rx: 1.18 + ((i % 3) - 1) * 0.08,
        ry: -ang + Math.PI * 0.5,
        rz: ((i % 2) * 2 - 1) * 0.14,
        s: w.scale * (0.94 + (i % 3) * 0.08),
        shade: w.shade * (0.94 + (i % 2) * 0.09),
      });
    }
  }

  // Two lush overlapping crown leader tufts capping the very top of every tree
  out.push(
    { x: 0, y: 14.5, z: 0, rx: 0.12, ry: 0.3, rz: 0.05, s: 1.18, shade: 1.16 },
    { x: 0, y: 15.8, z: 0, rx: -0.1, ry: 1.8, rz: -0.05, s: 0.98, shade: 1.22 }
  );

  return out;
}

/**
 * High-detail 5-tier sculpted Douglas fir / spruce evergreen canopy (fallback/legacy).
 */
export function createPineCanopyGeometry(): THREE.BufferGeometry {
  const tiers: Array<{ r: number; h: number; y: number; segs: number; rot: number }> = [
    { r: 5.1, h: 5.8, y: 6.4, segs: 16, rot: 0.0 },
    { r: 4.35, h: 5.4, y: 9.0, segs: 16, rot: 0.38 },
    { r: 3.55, h: 4.9, y: 11.4, segs: 14, rot: 0.72 },
    { r: 2.65, h: 4.4, y: 13.7, segs: 12, rot: 1.08 },
    { r: 1.65, h: 3.8, y: 15.8, segs: 10, rot: 0.45 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (let ti = 0; ti < tiers.length; ti++) {
    const t = tiers[ti];
    const cone = new THREE.ConeGeometry(t.r, t.h, t.segs, 3, false);
    const pos = cone.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r > 0.05) {
        const ang = Math.atan2(z, x);
        const lobe = 0.8 + 0.28 * Math.sin(ang * (t.segs * 0.5) + ti * 1.3);
        const jitter = 1 + desertNoise.noise2D(x * 0.8 + ti * 3.1, z * 0.8) * 0.14;
        const rimFactor = Math.min(1, r / t.r);
        x *= lobe * jitter;
        z *= lobe * jitter;
        y -= rimFactor * rimFactor * (0.48 + 0.25 * Math.cos(ang * (t.segs * 0.5)));
      }
      pos.setXYZ(i, x, y, z);
    }
    cone.rotateY(t.rot);
    cone.translate(0, t.y, 0);
    cone.computeVertexNormals();
    appendGeometry(cone, positions, normals, uvs);
  }

  return finalizeMerged(positions, normals, uvs);
}

/**
 * Multi-frond arched woodland fern rosette shaped cleanly for alpha-cut serrated fern textures.
 */
export function createFernGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const frondCount = 9;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.16;
    const len = 1.65 + (f % 3) * 0.26;
    const w = 0.86;
    const blade = new THREE.PlaneGeometry(w, len, 2, 4);
    blade.translate(0, len * 0.5, 0);
    const pos = blade.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = y / len;
      const zCurve = t * len * 0.84;
      const yCurve = Math.sin(t * Math.PI * 0.82) * (0.72 + (f % 2) * 0.24) - t * t * 0.3;
      const vFold = Math.abs(x) * 0.22;
      pos.setXYZ(i, x, yCurve + vFold, zCurve);
    }
    blade.rotateY(yaw);
    blade.computeVertexNormals();
    appendGeometry(blade, positions, normals, uvs);
  }

  return finalizeMerged(positions, normals, uvs);
}

/**
 * High-detail organic displaced boulder geometry with flat settled base.
 */
export function createBoulderGeometry(radius = 1.45): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = desertNoise.fbm2D(x * 0.9 + y * 0.6, z * 0.9 - y * 0.35, 3);
    const n2 = desertNoise.noise2D(z * 1.9 + 4.2, x * 1.7 + y * 1.4) * 0.14;
    const disp = 0.86 + n1 * 0.32 + n2;
    let py = y * disp;
    if (py < -radius * 0.55) {
      py = -radius * 0.55 + (py + radius * 0.55) * 0.25;
    }
    pos.setXYZ(i, x * disp, py, z * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender curving Silver Birch / Aspen trunk with forked ascending woody limbs.
 */
export function createBirchTrunkGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const trunk = new THREE.CylinderGeometry(0.11, 0.34, 11.4, 9, 8);
  trunk.translate(0, 5.4, 0);
  const pos = trunk.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const sway = Math.sin(y * 0.34) * 0.24;
    const zCurve = Math.cos(y * 0.22) * 0.14;
    const rootFlare = 1 + Math.max(0, 1 - y / 1.8) * 0.42;
    pos.setXYZ(i, x * rootFlare + sway, y, z * rootFlare + zCurve);
  }
  trunk.computeVertexNormals();
  appendGeometry(trunk, positions, normals, uvs);

  // Forked ascending secondary silver birch limbs
  const limbs: Array<{ y: number; ang: number; len: number; r: number; tilt: number }> = [
    { y: 4.5, ang: 0.3, len: 3.6, r: 0.11, tilt: 0.56 },
    { y: 5.2, ang: 2.3, len: 3.8, r: 0.1, tilt: 0.62 },
    { y: 6.1, ang: 4.2, len: 3.4, r: 0.095, tilt: 0.58 },
    { y: 7.4, ang: 1.1, len: 3.1, r: 0.085, tilt: 0.52 },
    { y: 8.2, ang: 3.5, len: 2.9, r: 0.075, tilt: 0.5 },
    { y: 9.2, ang: 5.3, len: 2.4, r: 0.065, tilt: 0.44 },
  ];
  for (const l of limbs) {
    const b = new THREE.CylinderGeometry(l.r * 0.32, l.r, l.len, 6, 1);
    b.translate(0, l.len * 0.5, 0);
    b.rotateZ(-l.tilt);
    b.rotateY(l.ang);
    b.translate(Math.sin(l.y * 0.34) * 0.24, l.y, Math.cos(l.y * 0.22) * 0.14);
    appendGeometry(b, positions, normals, uvs);
  }

  return finalizeMerged(positions, normals, uvs);
}

/**
 * Broadleaf golden birch crown cluster placements.
 */
export function getBirchTuftLocalOffsets(): TuftPlacement[] {
  return [
    { x: 1.85, y: 7.4, z: 0.55, rx: 0.18, ry: 0.4, rz: -0.1, s: 1.12, shade: 0.96 },
    { x: -1.45, y: 8.1, z: 1.65, rx: -0.14, ry: 1.9, rz: 0.12, s: 1.16, shade: 1.02 },
    { x: -0.85, y: 8.9, z: -1.9, rx: 0.12, ry: 3.8, rz: -0.1, s: 1.08, shade: 0.92 },
    { x: 1.15, y: 9.6, z: 1.45, rx: -0.12, ry: 0.9, rz: 0.08, s: 1.04, shade: 1.06 },
    { x: -1.35, y: 10.2, z: -0.45, rx: 0.16, ry: 2.7, rz: 0.14, s: 1.02, shade: 1.08 },
    { x: 0.8, y: 10.8, z: -1.2, rx: -0.1, ry: 4.9, rz: -0.06, s: 0.95, shade: 1.12 },
    { x: 0.0, y: 11.4, z: 0.1, rx: 0.08, ry: 1.2, rz: 0.06, s: 1.14, shade: 1.14 },
    { x: 0.25, y: 12.2, z: -0.15, rx: -0.06, ry: 2.8, rz: -0.05, s: 0.92, shade: 1.18 },
    { x: 0.1, y: 6.7, z: -0.8, rx: 0.24, ry: 0.8, rz: 0.14, s: 1.06, shade: 0.86 },
  ];
}

/**
 * Thick gnarled sprawling Ancient Oak / Maple trunk with spreading heavy limbs & buttress roots.
 */
export function createOakTrunkGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const trunk = new THREE.CylinderGeometry(0.42, 1.02, 7.6, 12, 7);
  trunk.translate(0, 3.6, 0);
  const pos = trunk.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rootMask = Math.max(0, 1 - y / 2.6);
    const flare = 1 + rootMask * rootMask * (0.58 + 0.34 * Math.cos(ang * 4.0 + 0.5));
    const twist = desertNoise.noise2D(ang * 2.1, y * 0.7) * 0.14;
    pos.setXYZ(i, x * flare * (1 + twist) + Math.sin(y * 0.32) * 0.18, y, z * flare * (1 + twist));
  }
  trunk.computeVertexNormals();
  appendGeometry(trunk, positions, normals, uvs);

  // Spreading muscular oak boughs forming a wide picturesque woodland crown
  const boughs: Array<{ y: number; ang: number; len: number; r: number; tilt: number }> = [
    { y: 4.8, ang: 0.15, len: 4.8, r: 0.28, tilt: 1.05 },
    { y: 5.1, ang: 1.65, len: 4.5, r: 0.25, tilt: 0.96 },
    { y: 5.3, ang: 3.15, len: 4.9, r: 0.27, tilt: 1.08 },
    { y: 5.0, ang: 4.65, len: 4.3, r: 0.24, tilt: 0.98 },
    { y: 6.2, ang: 0.85, len: 3.8, r: 0.2, tilt: 0.68 },
    { y: 6.3, ang: 2.55, len: 3.7, r: 0.19, tilt: 0.62 },
    { y: 6.4, ang: 4.2, len: 3.9, r: 0.2, tilt: 0.66 },
    { y: 6.6, ang: 5.6, len: 3.2, r: 0.17, tilt: 0.45 },
  ];
  for (const l of boughs) {
    const b = new THREE.CylinderGeometry(l.r * 0.34, l.r, l.len, 7, 1);
    b.translate(0, l.len * 0.5, 0);
    b.rotateZ(-l.tilt);
    b.rotateY(l.ang);
    b.translate(0, l.y, 0);
    appendGeometry(b, positions, normals, uvs);
  }

  return finalizeMerged(positions, normals, uvs);
}

/**
 * Wide layered dome oak leaf spray cluster placements.
 */
export function getOakTuftLocalOffsets(): TuftPlacement[] {
  return [
    { x: 3.6, y: 7.2, z: 0.55, rx: 0.25, ry: 0.2, rz: -0.15, s: 1.48, shade: 0.88 },
    { x: -0.35, y: 7.6, z: 3.55, rx: -0.18, ry: 1.6, rz: 0.14, s: 1.44, shade: 0.92 },
    { x: -3.75, y: 7.1, z: -0.4, rx: 0.2, ry: 3.1, rz: 0.18, s: 1.5, shade: 0.84 },
    { x: 0.2, y: 7.4, z: -3.45, rx: -0.22, ry: 4.6, rz: -0.12, s: 1.42, shade: 0.86 },
    { x: 2.3, y: 8.9, z: 2.2, rx: 0.14, ry: 0.9, rz: 0.1, s: 1.48, shade: 1.0 },
    { x: -2.4, y: 9.1, z: 1.9, rx: -0.12, ry: 2.3, rz: -0.14, s: 1.46, shade: 1.04 },
    { x: -2.1, y: 8.8, z: -2.2, rx: 0.18, ry: 3.7, rz: 0.1, s: 1.42, shade: 0.96 },
    { x: 2.1, y: 9.0, z: -2.1, rx: -0.15, ry: 5.1, rz: -0.08, s: 1.44, shade: 0.98 },
    { x: 0.0, y: 10.1, z: 0.0, rx: 0.08, ry: 0.4, rz: 0.05, s: 1.62, shade: 1.1 },
    { x: 1.1, y: 10.5, z: 0.6, rx: -0.1, ry: 2.1, rz: -0.08, s: 1.38, shade: 1.14 },
    { x: -1.0, y: 10.4, z: -0.5, rx: 0.1, ry: 4.2, rz: 0.08, s: 1.36, shade: 1.12 },
  ];
}

export interface HouseMaterials {
  wallMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  stoneMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  shadowMat: THREE.MeshBasicMaterial;
}

/**
 * Detailed multi-part procedural Wooden Forest Cabin / Ranger Lodge (THREE.Group, grounded at y = 0).
 * Includes stone foundation plinth, log-walled cabin body, corner log notches, steep gabled cedar roof,
 * overhanging eaves, covered front porch with railing & steps, paneled door, glowing mullioned windows,
 * cobblestone chimney, and firewood stack. Front porch faces +Z.
 */
export function createWoodenHouse(
  mats: HouseMaterials,
  variant: 'cabin' | 'lodge' = 'cabin'
): { group: THREE.Group; chimneyTop: THREE.Vector3 } {
  const group = new THREE.Group();
  const isLodge = variant === 'lodge';
  const w = isLodge ? 10.2 : 7.6;
  const d = isLodge ? 7.8 : 6.2;
  const wallH = isLodge ? 4.4 : 3.6;
  const baseH = 2.4; // Deep stone plinth anchors cleanly into hillside slopes without floating

  // 1. Stone foundation plinth extending deep underground for steep woodland terrain
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, baseH, d + 2.4), mats.stoneMat);
  plinth.position.set(0, -baseH * 0.5 + 0.55, 0.9);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // 2. Main timber log-walled cabin body
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), mats.wallMat);
  body.position.set(0, 0.55 + wallH * 0.5, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 3. Interlocking log corner posts extending slightly past corners
  const cornerGeo = new THREE.CylinderGeometry(0.24, 0.24, wallH + 0.12, 8);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(cornerGeo, mats.trimMat);
      post.position.set(sx * (w * 0.5), 0.55 + wallH * 0.5, sz * (d * 0.5));
      post.castShadow = true;
      group.add(post);
    }
  }

  // 4. Steep gabled A-frame timber wall triangles (front & back)
  const roofPeak = isLodge ? 4.1 : 3.3;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-w * 0.5, 0);
  gableShape.lineTo(w * 0.5, 0);
  gableShape.lineTo(0, roofPeak);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: d, bevelEnabled: false });
  gableGeo.translate(0, 0, -d * 0.5);
  const gable = new THREE.Mesh(gableGeo, mats.wallMat);
  gable.position.set(0, 0.55 + wallH, 0);
  gable.castShadow = true;
  group.add(gable);

  // 5. Overhanging pitched cedar-shingle roof slabs + ridge beam cap
  const overhangX = 1.05;
  const overhangZ = 2.4; // Deep front porch overhang!
  const halfSpan = w * 0.5 + overhangX;
  const slopeRise = roofPeak + (overhangX / (w * 0.5)) * roofPeak;
  const slopeLen = Math.hypot(halfSpan, slopeRise);
  const roofAngle = Math.atan2(slopeRise, halfSpan);
  const roofLenZ = d + overhangZ + 0.7;

  const roofSlabGeo = new THREE.BoxGeometry(slopeLen, 0.24, roofLenZ);
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(roofSlabGeo, mats.roofMat);
    slab.position.set(
      side * (halfSpan * 0.5),
      0.55 + wallH + roofPeak - slopeRise * 0.5,
      (overhangZ - 0.7) * 0.5
    );
    slab.rotation.z = -side * roofAngle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);
  }
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, roofLenZ + 0.14), mats.trimMat);
  ridgeCap.position.set(0, 0.55 + wallH + roofPeak + 0.14, (overhangZ - 0.7) * 0.5);
  group.add(ridgeCap);

  // 6. Covered front timber porch deck, support posts, railings & steps
  const porchD = 2.05;
  const porchZ = d * 0.5 + porchD * 0.5;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.26, porchD + 0.15), mats.trimMat);
  deck.position.set(0, 0.55, porchZ);
  deck.receiveShadow = true;
  group.add(deck);

  const postCount = isLodge ? 4 : 3;
  const porchPostH = wallH * 0.72;
  const porchPostGeo = new THREE.BoxGeometry(0.24, porchPostH, 0.24);
  for (let i = 0; i < postCount; i++) {
    const px = -w * 0.46 + (i / (postCount - 1)) * (w * 0.92);
    const pp = new THREE.Mesh(porchPostGeo, mats.trimMat);
    pp.position.set(px, 0.55 + porchPostH * 0.5, d * 0.5 + porchD - 0.2);
    pp.castShadow = true;
    group.add(pp);
  }
  // Horizontal porch railings flanking the center entry
  for (const side of [-1, 1]) {
    const railW = w * 0.33;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(railW, 0.12, 0.14), mats.trimMat);
    rail.position.set(side * (w * 0.3), 1.55, d * 0.5 + porchD - 0.2);
    group.add(rail);
    const baluster = new THREE.Mesh(new THREE.BoxGeometry(railW, 0.72, 0.08), mats.wallMat);
    baluster.position.set(side * (w * 0.3), 1.1, d * 0.5 + porchD - 0.2);
    group.add(baluster);
  }
  // Front entry steps leading onto grass meadow
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.34, 0.72), mats.trimMat);
  step1.position.set(0, 0.24, d * 0.5 + porchD + 0.34);
  group.add(step1);

  // 7. Solid plank front door with surround trim & brass handle
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.55, 0.16), mats.trimMat);
  doorFrame.position.set(0, 0.55 + 1.28, d * 0.5 + 0.04);
  group.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.24, 2.34, 0.2), mats.doorMat);
  door.position.set(0, 0.55 + 1.2, d * 0.5 + 0.06);
  group.add(door);

  // Helper: warm glowing mullioned cabin window
  const addWindow = (wx: number, wy: number, wz: number, rotY: number, ww = 1.28, wh = 1.24) => {
    const wg = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.24, wh + 0.24, 0.16), mats.trimMat);
    wg.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), mats.windowMat);
    glass.position.z = 0.095;
    wg.add(glass);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.04, 0.08, 0.2), mats.trimMat);
    wg.add(hBar);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, wh + 0.04, 0.2), mats.trimMat);
    wg.add(vBar);
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    group.add(wg);
  };

  // Front windows + cozy loft gable window
  addWindow(-w * 0.3, 2.35, d * 0.5 + 0.04, 0);
  addWindow(w * 0.3, 2.35, d * 0.5 + 0.04, 0);
  addWindow(0, 0.55 + wallH + roofPeak * 0.38, d * 0.5 + 0.04, 0, isLodge ? 1.8 : 1.2, isLodge ? 1.5 : 1.1);
  // Side windows so passing riders see warm light from every angle
  addWindow(w * 0.5 + 0.04, 2.35, 0, Math.PI / 2, 1.5, 1.2);
  addWindow(-w * 0.5 - 0.04, 2.35, 0, -Math.PI / 2, 1.5, 1.2);
  // Rear window
  addWindow(0, 2.35, -d * 0.5 - 0.04, Math.PI, 1.6, 1.2);

  // 8. Tall cobblestone fireplace chimney + cap
  const chimX = -w * 0.32;
  const chimZ = -d * 0.14;
  const chimH = wallH + roofPeak + 1.85;
  const chim = new THREE.Mesh(new THREE.BoxGeometry(1.15, chimH, 1.15), mats.stoneMat);
  chim.position.set(chimX, 0.55 + chimH * 0.5, chimZ);
  chim.castShadow = true;
  group.add(chim);
  const chimCap = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 1.48), mats.stoneMat);
  chimCap.position.set(chimX, 0.55 + chimH + 0.12, chimZ);
  group.add(chimCap);

  // 9. Stacked firewood pile tucked beside the cabin wall
  const logGeo = new THREE.CylinderGeometry(0.14, 0.14, 1.1, 6);
  logGeo.rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4 - row; col++) {
      const log = new THREE.Mesh(logGeo, mats.trimMat);
      log.position.set(
        w * 0.5 + 0.42,
        0.72 + row * 0.23,
        -d * 0.32 + col * 0.28 + row * 0.14
      );
      group.add(log);
    }
  }

  // Soft warm porch lantern light glow bulb under the eaves
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 8),
    mats.windowMat
  );
  lantern.position.set(1.15, 2.85, d * 0.5 + porchD - 0.25);
  group.add(lantern);

  // Soft ground shadow mat underneath footprint
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(w + 4.8, d + 6.4), mats.shadowMat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.set(0.6, 0.08, 0.7);
  group.add(sh);

  return {
    group,
    chimneyTop: new THREE.Vector3(chimX, 0.55 + chimH + 0.35, chimZ),
  };
}

/**
 * Sleek soaring woodland bird silhouette (body + swept tapered wings) with UV/position
 * laid out cleanly along X so the bird vertex shader flaps both wings seamlessly.
 * Facing +Z forward.
 */
export function createBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Body spine wedge (beak tip -> tail fan)
    0, 0, 0.65,     -0.14, 0.04, -0.15,   0.14, 0.04, -0.15,
    0, 0, -0.78,    0.14, 0.04, -0.15,    -0.14, 0.04, -0.15,
    // Tail V-fan
    0, 0.02, -0.45, -0.26, 0.04, -0.92,   0.26, 0.04, -0.92,
    // Left inner wing
    -0.1, 0.03, 0.24,  -0.78, 0.14, 0.08,  -0.12, 0.02, -0.32,
    // Left outer swept primary wingtip
    -0.78, 0.14, 0.08, -1.55, 0.26, -0.34, -0.58, 0.06, -0.26,
    // Right inner wing
    0.1, 0.03, 0.24,   0.12, 0.02, -0.32,  0.78, 0.14, 0.08,
    // Right outer swept primary wingtip
    0.78, 0.14, 0.08,  0.58, 0.06, -0.26,  1.55, 0.26, -0.34,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export interface CastleMaterials {
  stoneMat: THREE.MeshStandardMaterial;
  darkStoneMat: THREE.MeshStandardMaterial;
  slateRoofMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  windowMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  bannerMat: THREE.MeshStandardMaterial;
}

/**
 * Monumental Alpine Medieval Castle (`THREE.Group`, anchored deep below y = 0 for steep hillsides).
 * Features deep bastion foundation, thick curtain walls with crenelated battlements,
 * 4 corner watchtowers with corbels & tall conical slate spires, twin-tower portcullis gatehouse
 * facing +Z toward the racing road, soaring central Royal Keep with glowing mullioned windows,
 * side buttresses, and fluttering royal banners.
 */
export function createLargeCastle(mats: CastleMaterials): THREE.Group {
  const group = new THREE.Group();
  const baseW = 42;
  const baseD = 38;
  const wallH = 15.5;
  const wallThick = 2.6;

  // 1. Deep stepped stone cliff plinth grounding castle cleanly into hillside terrain
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(baseW + 6, 18, baseD + 6), mats.darkStoneMat);
  plinth.position.y = -7.2;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Inner paved courtyard floor
  const yard = new THREE.Mesh(new THREE.BoxGeometry(baseW - 2, 0.8, baseD - 2), mats.darkStoneMat);
  yard.position.y = 1.9;
  yard.receiveShadow = true;
  group.add(yard);

  // Helper: crenelated merlon battlements along a horizontal run
  const addBattlements = (cx: number, y: number, cz: number, length: number, alongX: boolean) => {
    const count = Math.max(3, Math.floor(length / 3.4));
    const merlonGeo = alongX
      ? new THREE.BoxGeometry(1.75, 2.0, 1.15)
      : new THREE.BoxGeometry(1.15, 2.0, 1.75);
    for (let i = 0; i < count; i++) {
      const t = -length * 0.44 + (i / (count - 1)) * length * 0.88;
      const m = new THREE.Mesh(merlonGeo, mats.stoneMat);
      m.position.set(alongX ? cx + t : cx, y + 1.0, alongX ? cz : cz + t);
      m.castShadow = true;
      group.add(m);
    }
  };

  // Helper: glowing arched castle window
  const addWindow = (wx: number, wy: number, wz: number, rotY: number, ww = 1.7, wh = 3.2) => {
    const wg = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.45, wh + 0.45, 0.35), mats.darkStoneMat);
    wg.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), mats.windowMat);
    glass.position.z = 0.2;
    wg.add(glass);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.14, wh, 0.26), mats.trimMat);
    wg.add(mullionV);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.14, 0.26), mats.trimMat);
    mullionH.position.y = wh * 0.12;
    wg.add(mullionH);
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    group.add(wg);
  };

  // Helper: royal fluttering vertical castle banner
  const addBanner = (bx: number, by: number, bz: number, rotY: number, bw = 2.0, bh = 5.4) => {
    const bg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, bh + 3.2, 6), mats.goldMat);
    pole.position.y = bh * 0.5;
    bg.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mats.bannerMat);
    cloth.position.set(bw * 0.5 + 0.12, bh * 0.4, 0);
    bg.add(cloth);
    bg.position.set(bx, by, bz);
    bg.rotation.y = rotY;
    group.add(bg);
  };

  // 2. Four thick curtain walls with wall-walk ledges & merlon battlements
  const frontWallLeft = new THREE.Mesh(new THREE.BoxGeometry(13.5, wallH, wallThick), mats.stoneMat);
  frontWallLeft.position.set(-14.2, wallH * 0.5 + 1.4, baseD * 0.5);
  frontWallLeft.castShadow = true;
  frontWallLeft.receiveShadow = true;
  group.add(frontWallLeft);

  const frontWallRight = new THREE.Mesh(new THREE.BoxGeometry(13.5, wallH, wallThick), mats.stoneMat);
  frontWallRight.position.set(14.2, wallH * 0.5 + 1.4, baseD * 0.5);
  frontWallRight.castShadow = true;
  frontWallRight.receiveShadow = true;
  group.add(frontWallRight);

  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(baseW, wallH, wallThick), mats.stoneMat);
  rearWall.position.set(0, wallH * 0.5 + 1.4, -baseD * 0.5);
  rearWall.castShadow = true;
  group.add(rearWall);

  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, baseD), mats.stoneMat);
    sideWall.position.set(side * (baseW * 0.5), wallH * 0.5 + 1.4, 0);
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    group.add(sideWall);
    addBattlements(side * (baseW * 0.5), wallH + 1.4, 0, baseD - 4, false);
  }
  addBattlements(-14.2, wallH + 1.4, baseD * 0.5, 11, true);
  addBattlements(14.2, wallH + 1.4, baseD * 0.5, 11, true);
  addBattlements(0, wallH + 1.4, -baseD * 0.5, baseW - 4, true);

  // 3. Four monumental corner cylindrical watchtowers with corbel tops & blue-slate conical spires
  const buildTower = (tx: number, tz: number, radius: number, towerH: number, spireH: number) => {
    const tGroup = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.12, towerH + 12, 14), mats.stoneMat);
    shaft.position.y = towerH * 0.5 - 5.0;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    tGroup.add(shaft);

    const corbel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.24, radius * 1.0, 2.2, 14), mats.darkStoneMat);
    corbel.position.y = towerH + 1.4;
    corbel.castShadow = true;
    tGroup.add(corbel);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.26, radius * 1.26, 1.35, 14), mats.stoneMat);
    ring.position.y = towerH + 3.0;
    tGroup.add(ring);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.38, spireH, 14), mats.slateRoofMat);
    roof.position.y = towerH + 3.6 + spireH * 0.5;
    roof.castShadow = true;
    tGroup.add(roof);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.6, 8), mats.goldMat);
    finial.position.y = towerH + 3.6 + spireH + 1.1;
    tGroup.add(finial);

    // Warm arrow-slit glowing windows around watchtower
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + 0.35;
      addWindow(
        tx + Math.sin(ang) * (radius + 0.08),
        towerH * 0.68,
        tz + Math.cos(ang) * (radius + 0.08),
        ang,
        1.1,
        2.4
      );
    }

    tGroup.position.set(tx, 0, tz);
    group.add(tGroup);
  };

  buildTower(-baseW * 0.5, baseD * 0.5, 4.9, 21.5, 12.5);
  buildTower(baseW * 0.5, baseD * 0.5, 4.9, 21.5, 12.5);
  buildTower(-baseW * 0.5, -baseD * 0.5, 5.2, 24.0, 14.0);
  buildTower(baseW * 0.5, -baseD * 0.5, 5.2, 24.0, 14.0);

  // 4. Grand Twin-Tower Portcullis Gatehouse facing +Z toward the racing road
  const gateW = 14;
  const gateH = 19.5;
  const gateBlock = new THREE.Mesh(new THREE.BoxGeometry(gateW, gateH, 7.6), mats.stoneMat);
  gateBlock.position.set(0, gateH * 0.5 + 1.2, baseD * 0.5 + 1.4);
  gateBlock.castShadow = true;
  gateBlock.receiveShadow = true;
  group.add(gateBlock);

  const gateRoof = new THREE.Mesh(new THREE.ConeGeometry(9.6, 8.8, 4), mats.slateRoofMat);
  gateRoof.position.set(0, gateH + 5.6, baseD * 0.5 + 1.4);
  gateRoof.rotation.y = Math.PI * 0.25;
  gateRoof.scale.set(1.18, 1, 0.72);
  gateRoof.castShadow = true;
  group.add(gateRoof);

  // Recessed dark timber/iron portcullis doorway arch
  const portalBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 8.8, 0.8), mats.trimMat);
  portalBack.position.set(0, 5.6, baseD * 0.5 + 5.15);
  group.add(portalBack);
  for (let i = -2; i <= 2; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 8.6, 0.35), mats.darkStoneMat);
    bar.position.set(i * 1.2, 5.6, baseD * 0.5 + 5.45);
    group.add(bar);
  }
  const archFrame = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.1, 0.9), mats.darkStoneMat);
  archFrame.position.set(0, 10.1, baseD * 0.5 + 5.35);
  group.add(archFrame);

  // Twin glowing gatehouse sconce lanterns + banners
  for (const s of [-1, 1]) {
    const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), mats.windowMat);
    sconce.position.set(s * 5.0, 8.2, baseD * 0.5 + 5.6);
    group.add(sconce);
    addBanner(s * 6.4, gateH + 1.2, baseD * 0.5 + 4.8, 0, 2.2, 6.2);
  }
  addWindow(0, 15.2, baseD * 0.5 + 5.35, 0, 2.4, 3.6);

  // 5. Towering Central Royal Keep / Citadel rising dramatically above the curtain walls
  const keepW = 20;
  const keepD = 18;
  const keepH = 31;
  const keep = new THREE.Mesh(new THREE.BoxGeometry(keepW, keepH, keepD), mats.stoneMat);
  keep.position.set(0, keepH * 0.5 + 2.0, -3.0);
  keep.castShadow = true;
  keep.receiveShadow = true;
  group.add(keep);

  // Buttress pilasters anchoring corners of the central keep
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const but = new THREE.Mesh(new THREE.BoxGeometry(3.2, keepH + 2.0, 3.2), mats.darkStoneMat);
      but.position.set(sx * (keepW * 0.5), keepH * 0.5 + 1.0, -3.0 + sz * (keepD * 0.5));
      but.castShadow = true;
      group.add(but);
    }
  }

  // Soaring steeply pitched slate Keep roof + crowning central spire + royal banner
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(16.2, 16.5, 4), mats.slateRoofMat);
  keepRoof.position.set(0, keepH + 10.1, -3.0);
  keepRoof.rotation.y = Math.PI * 0.25;
  keepRoof.scale.set(1.06, 1, 0.96);
  keepRoof.castShadow = true;
  group.add(keepRoof);

  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 10.5, 10), mats.stoneMat);
  spireBase.position.set(0, keepH + 17.5, -3.0);
  spireBase.castShadow = true;
  group.add(spireBase);
  const spireTop = new THREE.Mesh(new THREE.ConeGeometry(4.2, 13.5, 10), mats.slateRoofMat);
  spireTop.position.set(0, keepH + 28.5, -3.0);
  spireTop.castShadow = true;
  group.add(spireTop);
  const spireTip = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4.2, 8), mats.goldMat);
  spireTip.position.set(0, keepH + 36.8, -3.0);
  group.add(spireTip);

  addBanner(0, keepH + 34.0, -2.5, Math.PI * 0.12, 3.8, 7.6);

  // Warm illuminated royal stained/mullioned keep windows visible on all sides
  addWindow(-5.0, 24.5, keepD * 0.5 - 2.9, 0, 2.2, 4.4);
  addWindow(5.0, 24.5, keepD * 0.5 - 2.9, 0, 2.2, 4.4);
  addWindow(0, 17.5, keepD * 0.5 - 2.9, 0, 2.4, 4.0);
  addWindow(-keepW * 0.5 - 0.1, 24.5, -3.0, -Math.PI * 0.5, 2.4, 4.6);
  addWindow(keepW * 0.5 + 0.1, 24.5, -3.0, Math.PI * 0.5, 2.4, 4.6);
  addWindow(0, 24.5, -keepD * 0.5 - 3.1, Math.PI, 2.4, 4.6);

  // Small decorative corner turrets hugging the upper keep roof
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.0, 9.5, 10), mats.stoneMat);
      st.position.set(sx * (keepW * 0.5), keepH + 2.5, -3.0 + sz * (keepD * 0.5));
      group.add(st);
      const sr = new THREE.Mesh(new THREE.ConeGeometry(2.7, 7.8, 10), mats.slateRoofMat);
      sr.position.set(sx * (keepW * 0.5), keepH + 11.0, -3.0 + sz * (keepD * 0.5));
      sr.castShadow = true;
      group.add(sr);
    }
  }

  return group;
}

/**
 * Grand Multi-Arch Stone & Timber Bridge spanning the rushing river gorge cleanly under the road deck.
 * Origin `(0, 0, 0)` sits at the road deck center (`y = deckY`), spanning along local Z.
 */
export function createRiverBridge(
  halfWidth: number,
  length: number,
  stoneMat: THREE.MeshStandardMaterial,
  darkStoneMat: THREE.MeshStandardMaterial,
  timberMat: THREE.MeshStandardMaterial,
  lanternMat: THREE.MeshBasicMaterial
): THREE.Group {
  const group = new THREE.Group();
  const deckW = halfWidth * 2 + 3.8;
  const wallX = halfWidth + 1.15;

  // Heavy masonry structural slab right beneath the paved road deck
  const underDeck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 1.5, length), darkStoneMat);
  underDeck.position.y = -0.82;
  underDeck.receiveShadow = true;
  underDeck.castShadow = true;
  group.add(underDeck);

  // 4 thick stone piers plunging deep into the riverbed (`y = -11.5`)
  const pierCount = 4;
  for (let i = 0; i < pierCount; i++) {
    const pz = -length * 0.44 + (i / (pierCount - 1)) * (length * 0.88);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(deckW + 1.4, 12.2, 3.6), stoneMat);
    pier.position.set(0, -6.9, pz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    // Pointed triangular cutwaters splitting the river flow on upstream & downstream faces
    for (const sx of [-1, 1]) {
      const cut = new THREE.Mesh(new THREE.ConeGeometry(2.1, 10.5, 4), darkStoneMat);
      cut.position.set(sx * (deckW * 0.5 + 0.8), -7.2, pz);
      cut.rotation.y = Math.PI * 0.25;
      group.add(cut);
    }
  }

  // Curved stone vault arch spandrels bridging each pair of piers
  const spanLen = (length * 0.88) / (pierCount - 1);
  for (let i = 0; i < pierCount - 1; i++) {
    const az = -length * 0.44 + (i + 0.5) * spanLen;
    for (const sx of [-1, 1]) {
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(spanLen * 0.44, 0.72, 8, 18, Math.PI),
        stoneMat
      );
      archRing.rotation.y = Math.PI * 0.5;
      archRing.position.set(sx * (deckW * 0.5 - 0.3), -4.6, az);
      group.add(archRing);
    }
  }

  // Low dressed stone parapets + heavy timber top handrails flanking both sides of the road
  const parapetH = 1.65;
  for (const sx of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(1.15, parapetH, length + 2.0), stoneMat);
    parapet.position.set(sx * wallX, parapetH * 0.5 - 0.1, 0);
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    group.add(parapet);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, length + 2.6), timberMat);
    rail.position.set(sx * wallX, parapetH + 0.02, 0);
    group.add(rail);

    // Ornate masonry bridge bollards & warm glowing medieval lantern posts
    const postCount = 5;
    for (let p = 0; p < postCount; p++) {
      const pz = -length * 0.46 + (p / (postCount - 1)) * (length * 0.92);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.8, 1.55), darkStoneMat);
      pillar.position.set(sx * wallX, 1.35, pz);
      pillar.castShadow = true;
      group.add(pillar);

      if (p % 2 === 0) {
        const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 2.2, 6), timberMat);
        lampPost.position.set(sx * wallX, 3.6, pz);
        group.add(lampPost);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), lanternMat);
        bulb.position.set(sx * wallX, 4.85, pz);
        group.add(bulb);
      }
    }
  }

  return group;
}

/**
 * Towering mossy cliffside Waterfall assembly with flanking stepped boulders,
 * roaring dual-layer cascade curtain, side ribbon fall, and plunge-pool mist puffs.
 * Local front faces +Z.
 */
export function createWaterfallCliff(
  width: number,
  height: number,
  rockMat: THREE.MeshStandardMaterial,
  waterfallMat: THREE.ShaderMaterial,
  mistMat: THREE.MeshBasicMaterial
): THREE.Group {
  const group = new THREE.Group();

  // Main sheer cliff backing behind the cascading water
  const cliffBack = new THREE.Mesh(new THREE.BoxGeometry(width + 24, height + 12, 22), rockMat);
  cliffBack.position.set(0, height * 0.44, -12.5);
  cliffBack.castShadow = true;
  cliffBack.receiveShadow = true;
  group.add(cliffBack);

  // Flanking sculpted granite crags framing the torrent naturally
  const crags: Array<[number, number, number, number, number]> = [
    [-width * 0.62, height * 0.48, -3.5, 9.5, height * 0.72],
    [width * 0.62, height * 0.44, -4.0, 9.0, height * 0.68],
    [-width * 0.92, height * 0.36, 0.5, 11.0, height * 0.54],
    [width * 0.9, height * 0.34, 1.0, 10.5, height * 0.52],
    [0, height + 1.2, -9.5, width * 0.65, 5.5],
  ];
  for (const [cx, cy, cz, cr, ch] of crags) {
    const crag = new THREE.Mesh(createBoulderGeometry(1.0), rockMat);
    crag.scale.set(cr * 0.85, ch * 0.52, cr * 0.75);
    crag.position.set(cx, cy, cz);
    crag.castShadow = true;
    crag.receiveShadow = true;
    group.add(crag);
  }

  // Primary wide roaring waterfall curtain curving smoothly down into the plunge pool
  const sheetGeo = new THREE.PlaneGeometry(width, height + 3.0, 14, 18);
  const pos = sheetGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (height * 0.5 + 1.5 - y) / (height + 3.0); // 0 at lip -> 1 at plunge pool
    const curveZ = Math.pow(Math.max(0, t), 0.72) * 5.8;
    const archX = Math.sin((x / width) * Math.PI) * 0.8;
    pos.setXYZ(i, x, y, curveZ + archX * 0.4);
  }
  sheetGeo.computeVertexNormals();
  const mainSheet = new THREE.Mesh(sheetGeo, waterfallMat);
  mainSheet.position.set(0, height * 0.5 - 0.6, -2.5);
  mainSheet.renderOrder = 3;
  group.add(mainSheet);

  // Secondary narrower wispy side cascade adding organic multi-tier depth
  const sideSheet = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.32, height * 0.78, 6, 10), waterfallMat);
  sideSheet.position.set(width * 0.38, height * 0.36, -0.4);
  sideSheet.rotation.y = -0.18;
  sideSheet.renderOrder = 4;
  group.add(sideSheet);

  // Frothy billowing plunge-pool mist spheres hugging the base impact zone
  for (let i = 0; i < 9; i++) {
    const mx = -width * 0.48 + (i / 8) * width * 0.96;
    const mz = 2.6 + (i % 3) * 1.8;
    const mist = new THREE.Mesh(new THREE.SphereGeometry(2.8 + (i % 3) * 1.1, 10, 8), mistMat);
    mist.position.set(mx, 0.9 + (i % 2) * 0.9, mz);
    mist.scale.set(1.45, 0.65, 1.15);
    group.add(mist);
  }

  // Wet mossy plunge boulders breaking the churning foam
  for (let i = 0; i < 7; i++) {
    const bx = -width * 0.56 + (i / 6) * width * 1.12;
    const boulder = new THREE.Mesh(createBoulderGeometry(1.9 + (i % 2) * 0.7), rockMat);
    boulder.position.set(bx, 0.25, 4.4 + (i % 3) * 2.2);
    boulder.castShadow = true;
    group.add(boulder);
  }

  return group;
}

/**
 * Generates a continuous smooth river surface ribbon following river centerline nodes
 * with arc-length `(u = downstream, v = 0..1 bank-to-bank)` UVs for flow map shaders.
 */
export function buildRiverRibbonGeometry(
  nodes: ReadonlyArray<{ x: number; y: number; z: number; width: number }>,
  subdivisions = 48
): THREE.BufferGeometry {
  const curvePts = nodes.map((n) => new THREE.Vector3(n.x, n.y, n.z));
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal');
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= subdivisions; i++) {
    const u = i / subdivisions;
    const p = curve.getPoint(u);
    const t = curve.getTangent(u).normalize();
    const rx = -t.z;
    const rz = t.x;
    const nIdx = u * (nodes.length - 1);
    const i0 = Math.floor(nIdx);
    const i1 = Math.min(nodes.length - 1, i0 + 1);
    const halfW = (nodes[i0].width + (nodes[i1].width - nodes[i0].width) * (nIdx - i0)) * 0.56;

    // Left bank vertex (v = 0) & right bank vertex (v = 1)
    positions.push(p.x - rx * halfW, p.y, p.z - rz * halfW);
    uvs.push(u, 0);
    positions.push(p.x + rx * halfW, p.y, p.z + rz * halfW);
    uvs.push(u, 1);

    if (i < subdivisions) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}


