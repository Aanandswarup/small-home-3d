import * as THREE from 'three';
import {
  ELEVATIONS,
  EXTERIOR_BOUNDS,
  GROUND_VISUAL_SIZE,
  PORCHES
} from './constants.js';

function resolveMaterial(textures, key, fallbackColor, roughness = 0.85, metalness = 0.0) {
  const entry = textures?.[key];
  if (entry) {
    if (entry.isMaterial) return entry;
    if (entry.material?.isMaterial) return entry.material;
    if (entry.map?.isTexture) {
      return new THREE.MeshStandardMaterial({
        map: entry.map,
        bumpMap: entry.bumpMap ?? null,
        roughnessMap: entry.roughnessMap ?? null,
        roughness,
        metalness
      });
    }
  }
  return new THREE.MeshStandardMaterial({ color: fallbackColor, roughness, metalness });
}

function scalePlaneUVs(geo, repeatX, repeatY) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
  }
  uv.needsUpdate = true;
}

function applyBoxUVs(geo, w, h, d, tileSize = 1.4) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const nz = Math.abs(norm.getZ(i));
    if (nx > 0.5) {
      uv.setXY(i, (z + d * 0.5) / tileSize, (y + h * 0.5) / tileSize);
    } else if (nz > 0.5) {
      uv.setXY(i, (x + w * 0.5) / tileSize, (y + h * 0.5) / tileSize);
    } else {
      uv.setXY(i, (x + w * 0.5) / tileSize, (z + d * 0.5) / tileSize);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Collects instance transforms (and optional per-instance colors) to emit one InstancedMesh draw call.
 */
function createInstanceCollector({ castShadow = false, receiveShadow = true, name = '' } = {}) {
  const matrices = [];
  const colors = [];
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scl = new THREE.Vector3();
  const _euler = new THREE.Euler();

  return {
    add(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, colorHex = null) {
      _pos.set(x, y, z);
      _euler.set(rx, ry, rz);
      _quat.setFromEuler(_euler);
      _scl.set(sx, sy, sz);
      const m = new THREE.Matrix4().compose(_pos, _quat, _scl);
      matrices.push(m);
      if (colorHex !== null) {
        colors.push(new THREE.Color(colorHex));
      }
    },
    build(geometry, material) {
      if (matrices.length === 0) return null;
      const inst = new THREE.InstancedMesh(geometry, material, matrices.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      if (name) inst.name = name;
      for (let i = 0; i < matrices.length; i += 1) {
        inst.setMatrixAt(i, matrices[i]);
        if (colors.length === matrices.length) {
          inst.setColorAt(i, colors[i]);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      return inst;
    }
  };
}

/**
 * Queues a horizontal fence span into instanced post, post-cap, rail, and picket collectors,
 * and registers a solid fence collider.
 */
function queueFenceSpan({
  registry,
  id,
  x1,
  z1,
  x2,
  z2,
  collectors,
  height = 1.18,
  registerCollider = true
}) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;

  const angle = Math.atan2(dx, dz);
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  const baseY = ELEVATIONS.yard;

  const toWorld = (lx, ly, lz) => [
    x1 + lx * cosA + lz * sinA,
    baseY + ly,
    z1 - lx * sinA + lz * cosA
  ];

  // Posts spaced ~2.1m apart
  const spans = Math.max(1, Math.round(len / 2.1));
  for (let i = 0; i <= spans; i += 1) {
    const pz = (i / spans) * len;
    const [wx, wy, wz] = toWorld(0, (height + 0.10) * 0.5, pz);
    collectors.posts.add(wx, wy, wz, 0, angle, 0, 0.11, height + 0.10, 0.11);

    const [cx, cy, cz] = toWorld(0, height + 0.13, pz);
    collectors.postCaps.add(cx, cy, cz, 0, angle + Math.PI / 4, 0, 1, 1, 1);
  }

  // Upper and lower horizontal rails
  for (const ry of [0.24, height - 0.14]) {
    const [rx, ryW, rz] = toWorld(0, ry, len * 0.5);
    collectors.rails.add(rx, ryW, rz, 0, angle, 0, 0.045, 0.075, len);
  }

  // Vertical pickets with crisp air gaps
  const picketStep = 0.15;
  const picketCount = Math.floor((len - 0.14) / picketStep);
  for (let i = 0; i < picketCount; i += 1) {
    const pz = 0.12 + i * picketStep;
    const [px, py, pzW] = toWorld(0.024, height * 0.5 + 0.03, pz);
    collectors.pickets.add(px, py, pzW, 0, angle, 0, 0.022, height - 0.06, 0.115);
  }

  if (registerCollider) {
    const pad = 0.09;
    registry.addCollider({
      id,
      minX: Math.min(x1, x2) - pad,
      maxX: Math.max(x1, x2) + pad,
      minY: ELEVATIONS.yard,
      maxY: 1.8,
      minZ: Math.min(z1, z2) - pad,
      maxZ: Math.max(z1, z2) + pad,
      tag: 'fence'
    });
  }
}

/**
 * Queues a stylized multi-layered deciduous tree into batched bark and foliage collectors.
 */
function queueStylizedTree({ x, z, scale = 1.0, seed = 1, collectors }) {
  const baseY = ELEVATIONS.yard;
  const trunkH = 2.15 * scale;

  // Main trunk
  collectors.trunks.add(x, baseY + trunkH * 0.5, z, 0, 0, 0, scale, scale, scale);

  // Secondary diverging limbs
  const limbAngles = [0.3, 2.4, 4.5];
  for (let i = 0; i < limbAngles.length; i += 1) {
    const a = limbAngles[i] + seed * 0.7;
    collectors.limbs.add(
      x + Math.cos(a) * 0.34 * scale,
      baseY + trunkH * 0.88,
      z + Math.sin(a) * 0.34 * scale,
      Math.sin(a) * 0.58,
      0,
      -Math.cos(a) * 0.58,
      scale,
      scale,
      scale
    );
  }

  // Organic multi-lobe canopy split across 3 foliage shade batches
  const lobes = [
    { x: 0, y: 2.85, z: 0, r: 1.08, matIdx: 0 },
    { x: 0.72, y: 2.45, z: 0.35, r: 0.78, matIdx: 1 },
    { x: -0.68, y: 2.52, z: -0.25, r: 0.82, matIdx: 2 },
    { x: 0.18, y: 2.42, z: -0.68, r: 0.74, matIdx: 1 },
    { x: -0.15, y: 3.38, z: 0.22, r: 0.72, matIdx: 0 }
  ];
  for (let i = 0; i < lobes.length; i += 1) {
    const l = lobes[i];
    const batch = collectors.foliage[(l.matIdx + seed) % collectors.foliage.length];
    const rs = l.r * scale;
    batch.add(
      x + l.x * scale,
      baseY + l.y * scale,
      z + l.z * scale,
      i * 0.6,
      seed + i * 0.9,
      i * 0.3,
      rs * 1.06,
      rs * 0.88,
      rs * 1.04
    );
  }
}

/**
 * Queues a low ornamental flowering shrub into batched foliage and blossom collectors.
 */
function queueFloweringShrub({ x, y, z, scale = 1.0, matIdx = 0, blossomColor = null, collectors }) {
  const mounds = [
    { ox: 0, oy: 0.20, oz: 0, r: 0.28 },
    { ox: 0.18, oy: 0.15, oz: 0.10, r: 0.21 },
    { ox: -0.17, oy: 0.16, oz: -0.08, r: 0.22 }
  ];
  const batch = collectors.foliage[matIdx % collectors.foliage.length];
  for (const m of mounds) {
    const rs = m.r * scale;
    batch.add(
      x + m.ox * scale,
      y + m.oy * scale,
      z + m.oz * scale,
      0,
      0,
      0,
      rs * 1.1,
      rs * 0.82,
      rs * 1.1
    );
  }

  if (blossomColor) {
    const offsets = [
      [0.08, 0.36, 0.14],
      [-0.12, 0.33, 0.08],
      [0.21, 0.26, -0.05],
      [-0.04, 0.38, -0.11],
      [0.02, 0.31, 0.22]
    ];
    for (const [bx, by, bz] of offsets) {
      collectors.blossoms.add(
        x + bx * scale,
        y + by * scale,
        z + bz * scale,
        0,
        0,
        0,
        scale,
        scale,
        scale,
        blossomColor
      );
    }
  }
}

/**
 * Builds a potted ceramic planter using shared geometries.
 */
function createPottedPlant({ x, y, z, scale = 1.0, sharedGeos, potMat, soilMat, foliageMat }) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.scale.setScalar(scale);

  const potH = 0.34;
  const pot = new THREE.Mesh(sharedGeos.pot, potMat);
  pot.position.y = potH * 0.5;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const rim = new THREE.Mesh(sharedGeos.rim, potMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = potH;
  group.add(rim);

  const soil = new THREE.Mesh(sharedGeos.soil, soilMat);
  soil.position.y = potH - 0.01;
  group.add(soil);

  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(sharedGeos.leaf, foliageMat);
    leaf.position.set(Math.cos(a) * 0.08, potH + 0.12, Math.sin(a) * 0.08);
    leaf.rotation.z = -Math.cos(a) * 0.52;
    leaf.rotation.x = Math.sin(a) * 0.52;
    group.add(leaf);
  }

  const centerCrown = new THREE.Mesh(sharedGeos.crown, foliageMat);
  centerCrown.position.y = potH + 0.22;
  centerCrown.castShadow = true;
  group.add(centerCrown);

  return group;
}

/**
 * Builds an architectural exterior coach lantern using shared geometries & shared emissive bulb material.
 */
function createWallLantern({ x, y, z, facingSignZ, sharedGeos, metalMat, glassMat, bulbMat }) {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const backplate = new THREE.Mesh(sharedGeos.backplate, metalMat);
  backplate.position.set(0, 0, -facingSignZ * 0.01);
  group.add(backplate);

  const arm = new THREE.Mesh(sharedGeos.arm, metalMat);
  arm.position.set(0, 0.07, facingSignZ * 0.065);
  group.add(arm);

  const lanZ = facingSignZ * 0.13;
  const cap = new THREE.Mesh(sharedGeos.cap, metalMat);
  cap.rotation.y = Math.PI / 4;
  cap.position.set(0, 0.10, lanZ);
  cap.castShadow = true;
  group.add(cap);

  const finial = new THREE.Mesh(sharedGeos.finial, metalMat);
  finial.position.set(0, 0.16, lanZ);
  group.add(finial);

  const glass = new THREE.Mesh(sharedGeos.glass, glassMat);
  glass.position.set(0, -0.02, lanZ);
  group.add(glass);

  const bulb = new THREE.Mesh(sharedGeos.bulb, bulbMat);
  bulb.position.set(0, -0.01, lanZ);
  group.add(bulb);

  const base = new THREE.Mesh(sharedGeos.base, metalMat);
  base.position.set(0, -0.13, lanZ);
  group.add(base);

  return { group, bulb };
}

/**
 * Builds catenary string light wire and queues fixed Edison sockets/bulbs into batched collectors.
 */
function buildStringLightSpan({ x1, x2, z, yEnds, sag, bulbCount, metalMat, socketBatch, bulbBatch }) {
  const points = [];
  const segs = 14;
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const x = x1 + (x2 - x1) * t;
    const y = yEnds - Math.sin(t * Math.PI) * sag;
    points.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const wireGeo = new THREE.TubeGeometry(curve, 18, 0.006, 6, false);
  const wireMesh = new THREE.Mesh(wireGeo, metalMat);

  for (let i = 1; i <= bulbCount; i += 1) {
    const t = i / (bulbCount + 1);
    const p = curve.getPoint(t);
    socketBatch.add(p.x, p.y - 0.012, p.z);
    bulbBatch.add(p.x, p.y - 0.042, p.z);
  }

  return wireMesh;
}

/**
 * Builds the complete exterior environment: lawn terrain, stepping stone walkways,
 * batched perimeter garden fence & arched gate, front/back porch furnishings, batched trees
 * & flower beds, mailbox, and interactive porch/patio lanterns + fixed string lights.
 */
export function buildExterior(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'exterior_world';

  const materials = {
    grass: resolveMaterial(textures, 'grass', 0x5c843e, 0.92),
    gravel: resolveMaterial(textures, 'gravelPath', 0xb6ac9a, 0.92),
    stone: resolveMaterial(textures, 'stoneHearth', 0x8a8278, 0.88),
    oak: resolveMaterial(textures, 'oakWood', 0xc29864, 0.58),
    walnut: resolveMaterial(textures, 'walnutWood', 0x5c3e2a, 0.55),
    fabricSofa: resolveMaterial(textures, 'fabricSofa', 0xd0c6b5, 0.9),
    fenceWood: new THREE.MeshStandardMaterial({ color: 0xa98258, roughness: 0.82, metalness: 0.02 }),
    fenceCap: new THREE.MeshStandardMaterial({ color: 0x8c6742, roughness: 0.78 }),
    bark: new THREE.MeshStandardMaterial({ color: 0x5a4332, roughness: 0.92 }),
    foliageMain: new THREE.MeshStandardMaterial({ color: 0x4b7c3e, roughness: 0.86 }),
    foliageWarm: new THREE.MeshStandardMaterial({ color: 0x628f44, roughness: 0.84 }),
    foliageDeep: new THREE.MeshStandardMaterial({ color: 0x386131, roughness: 0.88 }),
    blossomBase: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x423022, roughness: 0.96 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0xb56142, roughness: 0.76 }),
    metalDark: new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.42, metalness: 0.72 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.25 }),
    lanternGlass: new THREE.MeshPhysicalMaterial({
      color: 0xfff5df,
      transparent: true,
      opacity: 0.42,
      roughness: 0.12,
      depthWrite: false
    }),
    bulbEmissive: new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffa844,
      emissiveIntensity: 2.2,
      roughness: 0.22
    })
  };

  // 1. Yard terrain lawn (GROUND_VISUAL_SIZE = 44m x 44m at y = -0.18)
  const groundGeo = new THREE.PlaneGeometry(GROUND_VISUAL_SIZE.width, GROUND_VISUAL_SIZE.depth);
  groundGeo.rotateX(-Math.PI / 2);
  scalePlaneUVs(groundGeo, 20, 20);
  const groundMesh = new THREE.Mesh(groundGeo, materials.grass);
  groundMesh.position.y = ELEVATIONS.yard;
  groundMesh.receiveShadow = true;
  groundMesh.name = 'yard_lawn';
  rootGroup.add(groundMesh);

  // Subtle rolling grassy meadow berms outside fenced yard
  const bermGeo = new THREE.SphereGeometry(1, 14, 9);
  const bermSpecs = [
    { x: -16.5, z: -13.5, rx: 5.5, ry: 0.9, rz: 4.5 },
    { x: 15.5, z: -14.0, rx: 6.2, ry: 1.1, rz: 4.8 },
    { x: 16.5, z: 12.5, rx: 5.0, ry: 0.8, rz: 5.2 },
    { x: -16.0, z: 13.0, rx: 5.8, ry: 0.85, rz: 4.4 }
  ];
  for (const b of bermSpecs) {
    const mound = new THREE.Mesh(bermGeo, materials.grass);
    mound.position.set(b.x, ELEVATIONS.yard - b.ry * 0.35, b.z);
    mound.scale.set(b.rx, b.ry, b.rz);
    mound.receiveShadow = true;
    rootGroup.add(mound);
  }

  // 2. Front gravel & stepping-stone walkway + subtle stone curb borders
  const walkwayGroup = new THREE.Group();
  walkwayGroup.name = 'walkway_group';

  const frontGravelGeo = new THREE.BoxGeometry(1.56, 0.012, 1.85);
  applyBoxUVs(frontGravelGeo, 1.56, 0.012, 1.85, 1.2);
  const frontGravel = new THREE.Mesh(frontGravelGeo, materials.gravel);
  frontGravel.position.set(-1.30, ELEVATIONS.yard + 0.004, 8.78);
  frontGravel.receiveShadow = true;
  walkwayGroup.add(frontGravel);

  const curbGeo = new THREE.BoxGeometry(0.08, 0.036, 1.80);
  applyBoxUVs(curbGeo, 0.08, 0.036, 1.80, 1.2);
  for (const cx of [-2.10, -0.50]) {
    const curb = new THREE.Mesh(curbGeo, materials.stone);
    curb.position.set(cx, ELEVATIONS.yard + 0.018, 8.78);
    curb.receiveShadow = true;
    walkwayGroup.add(curb);
  }

  const paverGeoA = new THREE.BoxGeometry(1.18, 0.024, 0.34);
  applyBoxUVs(paverGeoA, 1.18, 0.024, 0.34, 1.1);
  const paverGeoB = new THREE.BoxGeometry(1.08, 0.024, 0.34);
  applyBoxUVs(paverGeoB, 1.08, 0.024, 0.34, 1.1);

  const stoneCentersZ = [8.14, 8.58, 9.02, 9.46, 10.05, 10.65, 11.28];
  for (let i = 0; i < stoneCentersZ.length; i += 1) {
    const paver = new THREE.Mesh(i % 2 === 0 ? paverGeoA : paverGeoB, materials.stone);
    paver.position.set(-1.30 + ((i % 2 === 0 ? 1 : -1) * 0.03), ELEVATIONS.yard + 0.012, stoneCentersZ[i]);
    paver.receiveShadow = true;
    walkwayGroup.add(paver);
  }

  const backGravelGeo = new THREE.BoxGeometry(1.56, 0.010, 0.50);
  applyBoxUVs(backGravelGeo, 1.56, 0.010, 0.50, 1.2);
  const backPad = new THREE.Mesh(backGravelGeo, materials.gravel);
  backPad.position.set(-2.80, ELEVATIONS.yard + 0.003, -8.10);
  backPad.receiveShadow = true;
  walkwayGroup.add(backPad);

  const backStoneGeo = new THREE.CylinderGeometry(0.28, 0.30, 0.022, 8);
  const backStepping = [
    { x: -1.45, z: -7.90 },
    { x: -0.65, z: -7.75 },
    { x: 0.25, z: -7.50 },
    { x: 1.15, z: -7.25 }
  ];
  for (const sp of backStepping) {
    const stone = new THREE.Mesh(backStoneGeo, materials.stone);
    stone.position.set(sp.x, ELEVATIONS.yard + 0.011, sp.z);
    stone.scale.set(1.25, 1.0, 0.9);
    stone.receiveShadow = true;
    walkwayGroup.add(stone);
  }
  rootGroup.add(walkwayGroup);

  // 3. Instanced Perimeter Wooden Garden Fence at EXTERIOR_BOUNDS + front arbor gate
  const fenceGroup = new THREE.Group();
  fenceGroup.name = 'perimeter_fence';
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const postCapGeo = new THREE.ConeGeometry(0.088, 0.06, 4);

  const fenceCollectors = {
    posts: createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'fence_posts_inst' }),
    postCaps: createInstanceCollector({ castShadow: false, receiveShadow: true, name: 'fence_caps_inst' }),
    rails: createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'fence_rails_inst' }),
    pickets: createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'fence_pickets_inst' })
  };

  const fxMin = EXTERIOR_BOUNDS.minX - 0.08; // -9.08
  const fxMax = EXTERIOR_BOUNDS.maxX + 0.08; // +9.08
  const fzMax = EXTERIOR_BOUNDS.maxZ + 0.08; // +9.68
  const fzMin = EXTERIOR_BOUNDS.minZ - 0.26; // -8.46 (keeps back_patio viewpoint clear)

  queueFenceSpan({ registry, id: 'col_fence_west', x1: fxMin, z1: fzMin, x2: fxMin, z2: fzMax, collectors: fenceCollectors });
  queueFenceSpan({ registry, id: 'col_fence_east', x1: fxMax, z1: fzMin, x2: fxMax, z2: fzMax, collectors: fenceCollectors });
  queueFenceSpan({ registry, id: 'col_fence_north', x1: fxMin, z1: fzMin, x2: fxMax, z2: fzMin, collectors: fenceCollectors });

  const gateMinX = -2.05;
  const gateMaxX = -0.55;
  queueFenceSpan({ registry, id: 'col_fence_south_west', x1: fxMin, z1: fzMax, x2: gateMinX, z2: fzMax, collectors: fenceCollectors });
  queueFenceSpan({ registry, id: 'col_fence_south_east', x1: gateMaxX, z1: fzMax, x2: fxMax, z2: fzMax, collectors: fenceCollectors });

  const fencePostsInst = fenceCollectors.posts.build(unitBoxGeo, materials.fenceWood);
  const fenceCapsInst = fenceCollectors.postCaps.build(postCapGeo, materials.fenceCap);
  const fenceRailsInst = fenceCollectors.rails.build(unitBoxGeo, materials.fenceWood);
  const fencePicketsInst = fenceCollectors.pickets.build(unitBoxGeo, materials.fenceWood);
  if (fencePostsInst) fenceGroup.add(fencePostsInst);
  if (fenceCapsInst) fenceGroup.add(fenceCapsInst);
  if (fenceRailsInst) fenceGroup.add(fenceRailsInst);
  if (fencePicketsInst) fenceGroup.add(fencePicketsInst);

  // Charming arched garden arbor & closed wooden gate keeping player inside yard
  const arborGroup = new THREE.Group();
  arborGroup.position.set((gateMinX + gateMaxX) * 0.5, ELEVATIONS.yard, fzMax);
  const gateWidth = gateMaxX - gateMinX;

  const arborPostGeo = new THREE.BoxGeometry(0.13, 2.38, 0.13);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(arborPostGeo, materials.fenceCap);
    post.position.set(side * (gateWidth * 0.5), 1.19, 0);
    post.castShadow = true;
    arborGroup.add(post);
  }
  const arborBeam = new THREE.Mesh(
    new THREE.BoxGeometry(gateWidth + 0.50, 0.12, 0.24),
    materials.fenceCap
  );
  arborBeam.position.set(0, 2.36, 0);
  arborBeam.castShadow = true;
  arborGroup.add(arborBeam);

  const slatGeo = new THREE.BoxGeometry(gateWidth - 0.14, 0.11, 0.03);
  for (let i = 0; i < 6; i += 1) {
    const slat = new THREE.Mesh(slatGeo, materials.fenceWood);
    slat.position.set(0, 0.22 + i * 0.15, 0);
    slat.castShadow = true;
    arborGroup.add(slat);
  }
  const gateLatch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.05), materials.metalDark);
  gateLatch.position.set(gateWidth * 0.5 - 0.12, 0.92, 0);
  arborGroup.add(gateLatch);
  fenceGroup.add(arborGroup);

  registry.addCollider({
    id: 'col_fence_front_gate',
    minX: gateMinX,
    maxX: gateMaxX,
    minY: ELEVATIONS.yard,
    maxY: 1.8,
    minZ: fzMax - 0.10,
    maxZ: fzMax + 0.10,
    tag: 'fence'
  });

  rootGroup.add(fenceGroup);

  // 4. Mailbox beside front gate walkway
  const mailboxGroup = new THREE.Group();
  mailboxGroup.position.set(-0.22, ELEVATIONS.yard, 9.05);
  const mbPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.08, 0.09), materials.fenceCap);
  mbPost.position.y = 0.54;
  mbPost.castShadow = true;
  mailboxGroup.add(mbPost);

  const mbGreen = new THREE.MeshStandardMaterial({ color: 0x2d4f3c, roughness: 0.45, metalness: 0.35 });
  const mbBox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.20, 0.36), mbGreen);
  mbBox.position.y = 1.14;
  mbBox.castShadow = true;
  mailboxGroup.add(mbBox);

  const mbTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10, 0.10, 0.36, 12, 1, false, 0, Math.PI),
    mbGreen
  );
  mbTop.rotation.x = Math.PI / 2;
  mbTop.rotation.z = -Math.PI / 2;
  mbTop.position.y = 1.24;
  mailboxGroup.add(mbTop);

  const mbFlag = new THREE.Mesh(
    new THREE.BoxGeometry(0.015, 0.14, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xc84232, roughness: 0.5 })
  );
  mbFlag.position.set(0.11, 1.22, 0.04);
  mailboxGroup.add(mbFlag);
  rootGroup.add(mailboxGroup);

  registry.addCollider({
    id: 'col_mailbox',
    minX: -0.40,
    maxX: -0.04,
    minY: ELEVATIONS.yard,
    maxY: 1.5,
    minZ: 8.84,
    maxZ: 9.26,
    tag: 'exterior'
  });

  // 5. Back Patio Bistro Set & Planters + Front Porch Welcome Mat, Planters & Bench
  const patioProps = new THREE.Group();
  patioProps.name = 'patio_furnishings';

  const bistroX = -1.05;
  const bistroZ = -6.05;
  const tableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.032, 20),
    materials.oak
  );
  tableTop.position.set(bistroX, 0.73, bistroZ);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  patioProps.add(tableTop);

  const tableStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.035, 0.72, 10),
    materials.metalDark
  );
  tableStem.position.set(bistroX, 0.36, bistroZ);
  tableStem.castShadow = true;
  patioProps.add(tableStem);

  const tableBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.25, 0.025, 16),
    materials.metalDark
  );
  tableBase.position.set(bistroX, 0.012, bistroZ);
  patioProps.add(tableBase);

  const carafe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.056, 0.16, 12),
    materials.ceramic
  );
  carafe.position.set(bistroX + 0.04, 0.825, bistroZ - 0.03);
  patioProps.add(carafe);

  const mugGeo = new THREE.CylinderGeometry(0.03, 0.026, 0.068, 10);
  for (const mx of [-0.14, 0.14]) {
    const mug = new THREE.Mesh(mugGeo, materials.ceramic);
    mug.position.set(bistroX + mx, 0.78, bistroZ + 0.09);
    patioProps.add(mug);
  }

  const chairSeatGeo = new THREE.BoxGeometry(0.38, 0.03, 0.36);
  const chairBackGeo = new THREE.BoxGeometry(0.38, 0.38, 0.03);
  const chairLegGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8);
  for (const side of [-1, 1]) {
    const cx = bistroX + side * 0.54;
    const chair = new THREE.Group();
    chair.position.set(cx, 0, bistroZ);
    chair.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;

    const seat = new THREE.Mesh(chairSeatGeo, materials.oak);
    seat.position.y = 0.44;
    seat.castShadow = true;
    chair.add(seat);

    const back = new THREE.Mesh(chairBackGeo, materials.oak);
    back.position.set(0, 0.65, -0.17);
    back.castShadow = true;
    chair.add(back);

    for (const lx of [-0.16, 0.16]) {
      for (const lz of [-0.15, 0.15]) {
        const leg = new THREE.Mesh(chairLegGeo, materials.metalDark);
        leg.position.set(lx, 0.22, lz);
        chair.add(leg);
      }
    }
    patioProps.add(chair);
  }

  registry.addCollider({
    id: 'col_back_patio_bistro',
    minX: -1.80,
    maxX: -0.32,
    minY: 0,
    maxY: 1.0,
    minZ: -6.48,
    maxZ: -5.62,
    tag: 'furniture'
  });

  const sharedPlanterGeos = {
    pot: new THREE.CylinderGeometry(0.19, 0.13, 0.34, 14),
    rim: new THREE.TorusGeometry(0.185, 0.022, 8, 16),
    soil: new THREE.CylinderGeometry(0.16, 0.16, 0.02, 10),
    leaf: new THREE.ConeGeometry(0.08, 0.32, 6),
    crown: new THREE.IcosahedronGeometry(0.14, 1)
  };

  for (const [idx, pz] of [[-5.45], [-6.65]].entries()) {
    patioProps.add(
      createPottedPlant({
        x: -4.95,
        y: 0,
        z: pz[0],
        scale: 1.05,
        sharedGeos: sharedPlanterGeos,
        potMat: materials.terracotta,
        soilMat: materials.soil,
        foliageMat: materials.foliageWarm
      })
    );
    registry.addCollider({
      id: `col_back_planter_${idx}`,
      minX: -5.18,
      maxX: -4.72,
      minY: 0,
      maxY: 0.9,
      minZ: pz[0] - 0.23,
      maxZ: pz[0] + 0.23,
      tag: 'furniture'
    });
  }

  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.014, 0.50),
    new THREE.MeshStandardMaterial({ color: 0x9b764e, roughness: 0.96 })
  );
  matMesh.position.set(-1.40, 0.007, 5.36);
  matMesh.receiveShadow = true;
  patioProps.add(matMesh);

  for (const [idx, px] of [[-2.35], [-0.45]].entries()) {
    patioProps.add(
      createPottedPlant({
        x: px[0],
        y: 0,
        z: 5.35,
        scale: 0.95,
        sharedGeos: sharedPlanterGeos,
        potMat: materials.terracotta,
        soilMat: materials.soil,
        foliageMat: materials.foliageMain
      })
    );
    registry.addCollider({
      id: `col_front_planter_${idx}`,
      minX: px[0] - 0.20,
      maxX: px[0] + 0.20,
      minY: 0,
      maxY: 0.85,
      minZ: 5.15,
      maxZ: 5.55,
      tag: 'furniture'
    });
  }

  const benchGroup = new THREE.Group();
  benchGroup.position.set(1.20, 0, 5.42);
  const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.46), materials.oak);
  benchSeat.position.y = 0.42;
  benchSeat.castShadow = true;
  benchGroup.add(benchSeat);

  const benchCushion = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.06, 0.40), materials.fabricSofa);
  benchCushion.position.y = 0.47;
  benchGroup.add(benchCushion);

  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 0.045), materials.oak);
  benchBack.position.set(0, 0.67, -0.21);
  benchBack.castShadow = true;
  benchGroup.add(benchBack);

  const legFrameGeo = new THREE.BoxGeometry(0.06, 0.44, 0.44);
  const armGeo = new THREE.BoxGeometry(0.06, 0.20, 0.46);
  for (const lx of [-0.62, 0.62]) {
    const legFrame = new THREE.Mesh(legFrameGeo, materials.walnut);
    legFrame.position.set(lx, 0.22, 0);
    legFrame.castShadow = true;
    benchGroup.add(legFrame);

    const arm = new THREE.Mesh(armGeo, materials.oak);
    arm.position.set(lx, 0.56, 0);
    benchGroup.add(arm);
  }
  patioProps.add(benchGroup);
  registry.addCollider({
    id: 'col_front_porch_bench',
    minX: 0.45,
    maxX: 1.95,
    minY: 0,
    maxY: 0.95,
    minZ: 5.16,
    maxZ: 5.70,
    tag: 'furniture'
  });

  rootGroup.add(patioProps);

  // 6. Batched Trees, Shrubs, Flower Beds & Birdbath
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'trees_and_garden';
  const foliageMats = [materials.foliageMain, materials.foliageWarm, materials.foliageDeep];

  const foliageCollectors = {
    trunks: createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'tree_trunks_inst' }),
    limbs: createInstanceCollector({ castShadow: true, receiveShadow: false, name: 'tree_limbs_inst' }),
    foliage: [
      createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'foliage_main_inst' }),
      createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'foliage_warm_inst' }),
      createInstanceCollector({ castShadow: true, receiveShadow: true, name: 'foliage_deep_inst' })
    ],
    blossoms: createInstanceCollector({ castShadow: false, receiveShadow: false, name: 'flower_blossoms_inst' })
  };

  const yardTrees = [
    { x: -7.4, z: 7.8, scale: 1.05, seed: 1 },
    { x: 7.3, z: 7.6, scale: 1.12, seed: 2 },
    { x: 7.4, z: -6.7, scale: 1.08, seed: 3 },
    { x: -7.4, z: -6.5, scale: 0.98, seed: 4 }
  ];
  for (let i = 0; i < yardTrees.length; i += 1) {
    const t = yardTrees[i];
    queueStylizedTree({ ...t, collectors: foliageCollectors });
    registry.addCollider({
      id: `col_yard_tree_${i}`,
      minX: t.x - 0.32,
      maxX: t.x + 0.32,
      minY: ELEVATIONS.yard,
      maxY: 2.2,
      minZ: t.z - 0.32,
      maxZ: t.z + 0.32,
      tag: 'exterior'
    });
  }

  const horizonTrees = [
    { x: -13.5, z: -10.5, scale: 1.45, seed: 5 },
    { x: -3.5, z: -14.2, scale: 1.55, seed: 6 },
    { x: 6.5, z: -13.5, scale: 1.38, seed: 7 },
    { x: 14.0, z: -4.0, scale: 1.48, seed: 8 },
    { x: 13.5, z: 9.5, scale: 1.35, seed: 9 },
    { x: -13.8, z: 4.5, scale: 1.42, seed: 10 },
    { x: -12.0, z: 14.0, scale: 1.30, seed: 11 },
    { x: 10.5, z: 14.5, scale: 1.40, seed: 12 }
  ];
  for (const t of horizonTrees) {
    queueStylizedTree({ ...t, collectors: foliageCollectors });
  }

  const bedSpecs = [
    { minX: 2.65, maxX: 5.75, minZ: 5.06, maxZ: 5.72, blossoms: [0xe69f3a, 0xd86b7a, 0x9b72c8] },
    { minX: -5.85, maxX: -4.65, minZ: 5.06, maxZ: 5.72, blossoms: [0x9b72c8, 0xe8b848] },
    { minX: 0.80, maxX: 5.60, minZ: -5.70, maxZ: -5.06, blossoms: [0xd86b7a, 0xe69f3a, 0xf2d15b] }
  ];
  for (let bIdx = 0; bIdx < bedSpecs.length; bIdx += 1) {
    const b = bedSpecs[bIdx];
    const bw = b.maxX - b.minX;
    const bd = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    const border = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.12, 0.14, bd + 0.12), materials.stone);
    border.position.set(cx, ELEVATIONS.yard + 0.07, cz);
    border.receiveShadow = true;
    foliageGroup.add(border);

    const soil = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.15, bd), materials.soil);
    soil.position.set(cx, ELEVATIONS.yard + 0.075, cz);
    foliageGroup.add(soil);

    const shrubCount = Math.max(2, Math.floor(bw / 0.72));
    for (let s = 0; s < shrubCount; s += 1) {
      const sx = b.minX + ((s + 0.5) / shrubCount) * bw;
      queueFloweringShrub({
        x: sx,
        y: ELEVATIONS.yard + 0.14,
        z: cz,
        scale: 0.92,
        matIdx: s + bIdx,
        blossomColor: b.blossoms[s % b.blossoms.length],
        collectors: foliageCollectors
      });
    }

    registry.addCollider({
      id: `col_flower_bed_${bIdx}`,
      minX: b.minX - 0.06,
      maxX: b.maxX + 0.06,
      minY: ELEVATIONS.yard,
      maxY: 0.7,
      minZ: b.minZ - 0.06,
      maxZ: b.maxZ + 0.06,
      tag: 'exterior'
    });
  }

  const accentShrubs = [
    { x: -8.3, z: 8.8, s: 1.15, c: 0xd86b7a },
    { x: 8.3, z: 8.8, s: 1.2, c: 0xe8b848 },
    { x: -8.3, z: -7.5, s: 1.15, c: 0x9b72c8 },
    { x: 8.3, z: -7.5, s: 1.2, c: 0xe69f3a },
    { x: 6.45, z: 3.4, s: 1.0, c: 0x9b72c8 },
    { x: 6.45, z: -1.3, s: 1.0, c: 0xd86b7a },
    { x: -6.45, z: 4.1, s: 0.95, c: 0xe8b848 }
  ];
  for (let i = 0; i < accentShrubs.length; i += 1) {
    const sh = accentShrubs[i];
    queueFloweringShrub({
      x: sh.x,
      y: ELEVATIONS.yard,
      z: sh.z,
      scale: sh.s,
      matIdx: i,
      blossomColor: sh.c,
      collectors: foliageCollectors
    });
  }

  // Build instanced foliage meshes
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.15, 10);
  const limbGeo = new THREE.CylinderGeometry(0.06, 0.11, 1.15, 8);
  const icosaGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const blossomGeo = new THREE.DodecahedronGeometry(0.045, 0);

  const trunksInst = foliageCollectors.trunks.build(trunkGeo, materials.bark);
  const limbsInst = foliageCollectors.limbs.build(limbGeo, materials.bark);
  if (trunksInst) foliageGroup.add(trunksInst);
  if (limbsInst) foliageGroup.add(limbsInst);

  for (let i = 0; i < foliageCollectors.foliage.length; i += 1) {
    const inst = foliageCollectors.foliage[i].build(icosaGeo, foliageMats[i]);
    if (inst) foliageGroup.add(inst);
  }
  const blossomsInst = foliageCollectors.blossoms.build(blossomGeo, materials.blossomBase);
  if (blossomsInst) foliageGroup.add(blossomsInst);

  // Sculpted stone birdbath in the back-east garden lawn
  const bathGroup = new THREE.Group();
  bathGroup.position.set(3.2, ELEVATIONS.yard, -6.85);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.62, 14), materials.stone);
  pedestal.position.y = 0.31;
  pedestal.castShadow = true;
  bathGroup.add(pedestal);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.14, 0.10, 18), materials.stone);
  basin.position.y = 0.64;
  basin.castShadow = true;
  bathGroup.add(basin);
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.015, 16),
    new THREE.MeshStandardMaterial({ color: 0x6ea6bf, roughness: 0.08, metalness: 0.25 })
  );
  water.position.y = 0.69;
  bathGroup.add(water);
  foliageGroup.add(bathGroup);
  registry.addCollider({
    id: 'col_birdbath',
    minX: 2.85,
    maxX: 3.55,
    minY: ELEVATIONS.yard,
    maxY: 1.0,
    minZ: -7.20,
    maxZ: -6.50,
    tag: 'exterior'
  });

  rootGroup.add(foliageGroup);

  // 7. Interactive Porch & Patio Wall Lanterns ('lamp_porch') + Batched Fixed String Lights
  const lanternsInteractGroup = new THREE.Group();
  lanternsInteractGroup.name = 'porch_lanterns';
  const emissiveMeshes = [];

  const sharedLanternGeos = {
    backplate: new THREE.BoxGeometry(0.10, 0.22, 0.025),
    arm: new THREE.BoxGeometry(0.032, 0.032, 0.13),
    cap: new THREE.ConeGeometry(0.125, 0.09, 4),
    finial: new THREE.SphereGeometry(0.02, 8, 8),
    glass: new THREE.CylinderGeometry(0.078, 0.062, 0.18, 6),
    bulb: new THREE.SphereGeometry(0.032, 10, 10),
    base: new THREE.CylinderGeometry(0.07, 0.035, 0.045, 6)
  };

  const lanternSpecs = [
    { x: -2.24, y: 1.92, z: 5.01, facingSignZ: 1 },
    { x: -0.56, y: 1.92, z: 5.01, facingSignZ: 1 },
    { x: -1.96, y: 1.92, z: -5.01, facingSignZ: -1 }
  ];
  for (const spec of lanternSpecs) {
    const built = createWallLantern({
      ...spec,
      sharedGeos: sharedLanternGeos,
      metalMat: materials.metalDark,
      glassMat: materials.lanternGlass,
      bulbMat: materials.bulbEmissive
    });
    lanternsInteractGroup.add(built.group);
    if (emissiveMeshes.length === 0) {
      // All lantern & string bulbs share materials.bulbEmissive
      emissiveMeshes.push(built.bulb);
    }
  }

  // Batched fixed Edison string lights along porch & patio eaves (zero floating particles)
  const socketBatch = createInstanceCollector({ castShadow: false, receiveShadow: false, name: 'string_sockets_inst' });
  const bulbBatch = createInstanceCollector({ castShadow: false, receiveShadow: false, name: 'string_bulbs_inst' });

  const fp = PORCHES.front_porch;
  rootGroup.add(
    buildStringLightSpan({
      x1: fp.minX + 0.22,
      x2: fp.maxX - 0.22,
      z: fp.maxZ - 0.22,
      yEnds: fp.roofHeight - 0.36,
      sag: 0.14,
      bulbCount: 9,
      metalMat: materials.metalDark,
      socketBatch,
      bulbBatch
    })
  );

  const bp = PORCHES.back_patio;
  rootGroup.add(
    buildStringLightSpan({
      x1: bp.minX + 0.22,
      x2: bp.maxX - 0.22,
      z: bp.minZ + 0.22,
      yEnds: bp.roofHeight - 0.34,
      sag: 0.12,
      bulbCount: 7,
      metalMat: materials.metalDark,
      socketBatch,
      bulbBatch
    })
  );

  const socketsInst = socketBatch.build(new THREE.CylinderGeometry(0.011, 0.013, 0.025, 8), materials.metalDark);
  const stringBulbsInst = bulbBatch.build(new THREE.SphereGeometry(0.026, 10, 8), materials.bulbEmissive);
  if (socketsInst) rootGroup.add(socketsInst);
  if (stringBulbsInst) rootGroup.add(stringBulbsInst);

  rootGroup.add(lanternsInteractGroup);

  const frontPorchLight = new THREE.PointLight(0xffb668, 2.3, 12.0, 1.6);
  frontPorchLight.position.set(-1.40, 2.15, 5.75);
  frontPorchLight.castShadow = false;
  rootGroup.add(frontPorchLight);

  const backPatioLight = new THREE.PointLight(0xffb668, 1.85, 10.5, 1.6);
  backPatioLight.position.set(-2.75, 2.10, -5.75);
  backPatioLight.castShadow = false;
  rootGroup.add(backPatioLight);

  const porchLightBase = 2.3;
  const backLightBase = 1.85;

  registry.registerLight({
    id: 'lamp_porch',
    light: frontPorchLight,
    group: 'porch',
    roomId: 'front_porch',
    baseIntensity: porchLightBase,
    emissiveMeshes,
    emissiveOn: 2.2,
    initialOn: true
  });

  registry.addInteractable({
    id: 'lamp_porch',
    mesh: lanternsInteractGroup,
    label: 'Porch Lanterns',
    type: 'lamp',
    state: { on: true },
    onInteract: (entry) => {
      const next = registry.toggleLight('lamp_porch');
      entry.state.on = next;
    }
  });

  registry.addUpdater(() => {
    const ratio = frontPorchLight.intensity / porchLightBase;
    backPatioLight.intensity = backLightBase * ratio;
  }, 'porch_lights_sync');

  scene.add(rootGroup);

  return { rootGroup };
}
