import * as THREE from 'three';
import {
  ELEVATIONS,
  HOUSE_BOUNDS,
  PORCHES,
  ROOMS,
  WALLS,
  DOORS,
  computeWallVisualBoxes,
  computeWallColliderBoxes
} from './constants.js';

/**
 * Resolves a material from the procedural texture library or creates a clean fallback.
 */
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

/**
 * Applies distortion-free world-space UVs onto a BoxGeometry centered at (cx, cy, cz)
 * so tiled wood, siding, stone, and plaster align seamlessly across adjacent segments.
 */
function applyWorldBoxUVs(geometry, cx, cy, cz, tileW = 1.5, tileH = 1.5) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;

  for (let i = 0; i < pos.count; i += 1) {
    const wx = cx + pos.getX(i);
    const wy = cy + pos.getY(i);
    const wz = cz + pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    let u = 0;
    let v = 0;
    if (Math.abs(nx) > 0.5) {
      u = (nx > 0 ? -wz : wz) / tileW;
      v = wy / tileH;
    } else if (Math.abs(nz) > 0.5) {
      u = (nz > 0 ? wx : -wx) / tileW;
      v = wy / tileH;
    } else {
      u = wx / tileW;
      v = (ny > 0 ? -wz : wz) / tileH;
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

/**
 * Creates a world-positioned box mesh with exact bounds and world-aligned UVs.
 */
function createBoundsBox({
  minX,
  maxX,
  minY,
  maxY,
  minZ,
  maxZ,
  material,
  tileW = 1.5,
  tileH = 1.5,
  castShadow = true,
  receiveShadow = true,
  name = ''
}) {
  const w = Math.max(0.002, maxX - minX);
  const h = Math.max(0.002, maxY - minY);
  const d = Math.max(0.002, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const geo = new THREE.BoxGeometry(w, h, d);
  applyWorldBoxUVs(geo, cx, cy, cz, tileW, tileH);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(cx, cy, cz);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  if (name) mesh.name = name;
  return mesh;
}

/**
 * Collects axis-aligned or Y-rotated boxes into a single InstancedMesh draw call.
 */
function createBoxBatcher(material, { castShadow = false, receiveShadow = true, name = '' } = {}) {
  const entries = [];
  return {
    addBox(cx, cy, cz, w, h, d, rotY = 0) {
      entries.push({ cx, cy, cz, w, h, d, rotY });
    },
    addBounds(minX, maxX, minY, maxY, minZ, maxZ) {
      this.addBox(
        (minX + maxX) * 0.5,
        (minY + maxY) * 0.5,
        (minZ + maxZ) * 0.5,
        Math.max(0.002, maxX - minX),
        Math.max(0.002, maxY - minY),
        Math.max(0.002, maxZ - minZ)
      );
    },
    build(unitBoxGeo) {
      if (entries.length === 0) return null;
      const inst = new THREE.InstancedMesh(unitBoxGeo, material, entries.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      if (name) inst.name = name;
      const mat4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      const euler = new THREE.Euler();
      for (let i = 0; i < entries.length; i += 1) {
        const e = entries[i];
        pos.set(e.cx, e.cy, e.cz);
        euler.set(0, e.rotY, 0);
        quat.setFromEuler(euler);
        scl.set(e.w, e.h, e.d);
        mat4.compose(pos, quat, scl);
        inst.setMatrixAt(i, mat4);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      return inst;
    }
  };
}

/**
 * Builds an exterior wall material array [ +X, -X, +Y, -Y, +Z, -Z ]
 * so outer faces receive clapboard siding and inner faces receive warm plaster.
 */
function getWallBoxMaterials(wall, sidingMat, plasterMat, trimMat) {
  if (wall.kind !== 'exterior') {
    return plasterMat;
  }
  const mats = [trimMat, trimMat, trimMat, trimMat, trimMat, trimMat];
  if (wall.id === 'ext_south') {
    mats[4] = sidingMat; // +Z outside
    mats[5] = plasterMat; // -Z inside
  } else if (wall.id === 'ext_north') {
    mats[5] = sidingMat; // -Z outside
    mats[4] = plasterMat; // +Z inside
  } else if (wall.id === 'ext_west') {
    mats[1] = sidingMat; // -X outside
    mats[0] = plasterMat; // +X inside
  } else if (wall.id === 'ext_east') {
    mats[0] = sidingMat; // +X outside
    mats[1] = plasterMat; // -X inside
  }
  return mats;
}

/**
 * Queues interior baseboards along a pier or sill box into the batched trim detail InstancedMesh.
 */
function queueBaseboardsForBox(wall, box, trimDetailBatch) {
  if (box.part !== 'pier' && box.part !== 'sill') return;
  const baseH = 0.10;
  const baseThick = 0.016;

  if (wall.orientation === 'x') {
    const length = box.maxX - box.minX;
    if (length < 0.05) return;
    if (wall.id !== 'ext_south') {
      trimDetailBatch.addBounds(box.minX, box.maxX, 0, baseH, box.maxZ, box.maxZ + baseThick);
    }
    if (wall.id !== 'ext_north') {
      trimDetailBatch.addBounds(box.minX, box.maxX, 0, baseH, box.minZ - baseThick, box.minZ);
    }
  } else {
    const length = box.maxZ - box.minZ;
    if (length < 0.05) return;
    if (wall.id !== 'ext_east') {
      trimDetailBatch.addBounds(box.maxX, box.maxX + baseThick, 0, baseH, box.minZ, box.maxZ);
    }
    if (wall.id !== 'ext_west') {
      trimDetailBatch.addBounds(box.minX - baseThick, box.minX, 0, baseH, box.minZ, box.maxZ);
    }
  }
}

/**
 * Queues window jambs, casing trim, mullions, and glass panes into batched InstancedMeshes,
 * and adds a textured oak sill mesh.
 */
function buildWindowAssembly(wall, opening, materials, batches) {
  const spanW = opening.end - opening.start;
  const spanH = opening.topY - opening.bottomY;
  const midAlong = (opening.start + opening.end) * 0.5;
  const midY = (opening.bottomY + opening.topY) * 0.5;
  const isX = wall.orientation === 'x';
  const rotY = isX ? 0 : Math.PI / 2;

  const toWorld = (lx, ly, lz) => {
    if (isX) {
      return [midAlong + lx, midY + ly, wall.center + lz];
    }
    return [wall.center + lz, midY + ly, midAlong - lx];
  };

  const addTrimBox = (lx, ly, lz, w, h, d) => {
    const [wx, wy, wz] = toWorld(lx, ly, lz);
    batches.trimDetail.addBox(wx, wy, wz, w, h, d, rotY);
  };

  const wallT = wall.thickness;
  const frameDepth = wallT + 0.04;
  const jambT = 0.042;
  const casingW = 0.075;
  const casingD = 0.022;

  // Perimeter jamb frame
  addTrimBox(0, spanH * 0.5 - jambT * 0.5, 0, spanW, jambT, frameDepth);
  addTrimBox(0, -spanH * 0.5 + jambT * 0.5, 0, spanW, jambT, frameDepth);
  for (const side of [-1, 1]) {
    addTrimBox(side * (spanW * 0.5 - jambT * 0.5), 0, 0, jambT, spanH - jambT * 2, frameDepth);
  }

  // Interior & exterior architrave casing trim
  for (const faceZ of [-wallT * 0.5 - casingD * 0.5, wallT * 0.5 + casingD * 0.5]) {
    addTrimBox(0, spanH * 0.5 + casingW * 0.5 - 0.01, faceZ, spanW + casingW * 2, casingW, casingD);
    for (const side of [-1, 1]) {
      addTrimBox(side * (spanW * 0.5 + casingW * 0.5 - 0.01), 0, faceZ, casingW, spanH, casingD);
    }
  }

  // Inner sash + mullions
  const innerW = spanW - jambT * 2;
  const innerH = spanH - jambT * 2;
  const mullionThick = 0.026;
  const mullionDepth = 0.036;

  addTrimBox(0, innerH * 0.16, 0, innerW, mullionThick, mullionDepth);
  if (spanW >= 1.55) {
    for (const mx of [-innerW / 6, innerW / 6]) {
      addTrimBox(mx, 0, 0, mullionThick, innerH, mullionDepth);
    }
  } else if (spanW >= 1.05) {
    addTrimBox(0, 0, 0, mullionThick, innerH, mullionDepth);
  }

  // Glass pane batched into clear or frosted glass InstancedMesh
  const [gx, gy, gz] = toWorld(0, 0, 0);
  const glassBatch = opening.frosted ? batches.frostedGlass : batches.clearGlass;
  glassBatch.addBox(gx, gy, gz, innerW, innerH, 0.014, rotY);

  // Textured oak window sill
  const sillW = spanW + 0.14;
  const sillH = 0.036;
  const sillD = wallT + 0.095;
  const [sx, sy, sz] = toWorld(0, -spanH * 0.5 - 0.008, 0);
  const sillGeo = new THREE.BoxGeometry(sillW, sillH, sillD);
  applyWorldBoxUVs(sillGeo, 0, 0, 0, 1.2, 1.2);
  const sillMesh = new THREE.Mesh(sillGeo, materials.oak);
  sillMesh.position.set(sx, sy, sz);
  sillMesh.rotation.y = rotY;
  sillMesh.castShadow = false;
  sillMesh.receiveShadow = true;
  return sillMesh;
}

/**
 * Queues trim casing around interior archways without blocking walkable clearance.
 */
function queueArchTrim(wall, opening, trimDetailBatch) {
  const spanW = opening.end - opening.start;
  const spanH = opening.topY - opening.bottomY;
  const midAlong = (opening.start + opening.end) * 0.5;
  const wallT = wall.thickness;
  const linerT = 0.022;
  const casingW = 0.07;
  const casingD = 0.018;
  const isX = wall.orientation === 'x';
  const rotY = isX ? 0 : Math.PI / 2;

  const addTrimBox = (lx, ly, lz, w, h, d) => {
    const wx = isX ? midAlong + lx : wall.center + lz;
    const wy = ly;
    const wz = isX ? wall.center + lz : midAlong - lx;
    trimDetailBatch.addBox(wx, wy, wz, w, h, d, rotY);
  };

  addTrimBox(0, spanH - linerT * 0.5, 0, spanW, linerT, wallT + 0.01);
  for (const side of [-1, 1]) {
    addTrimBox(side * (spanW * 0.5 - linerT * 0.5), spanH * 0.5, 0, linerT, spanH, wallT + 0.01);
  }

  for (const faceZ of [-wallT * 0.5 - casingD * 0.5, wallT * 0.5 + casingD * 0.5]) {
    addTrimBox(0, spanH + casingW * 0.5 - 0.015, faceZ, spanW + casingW * 2, casingW, casingD);
    for (const side of [-1, 1]) {
      addTrimBox(side * (spanW * 0.5 + casingW * 0.5 - 0.015), spanH * 0.5, faceZ, casingW, spanH, casingD);
    }
  }
}

/**
 * Builds a single detailed hinged door assembly (batched static casing, hinged leaf,
 * shared hardware geometries) and registers its collider, interactable, and smooth animation updater.
 */
function buildDoorAssembly(door, wall, materials, sharedDoorGeos, trimDetailBatch, registry) {
  const doorRoot = new THREE.Group();
  doorRoot.name = `group_${door.id}`;

  // Static casing frame aligned to wall opening (batched into trimDetailBatch)
  const opening = wall.openings.find((o) => o.id === door.id);
  if (opening) {
    const spanW = opening.end - opening.start;
    const spanH = opening.topY - opening.bottomY;
    const midAlong = (opening.start + opening.end) * 0.5;
    const wallT = wall.thickness;
    const isX = wall.orientation === 'x';
    const rotY = isX ? 0 : Math.PI / 2;

    const addTrimBox = (lx, ly, lz, w, h, d) => {
      const wx = isX ? midAlong + lx : wall.center + lz;
      const wz = isX ? wall.center + lz : midAlong - lx;
      trimDetailBatch.addBox(wx, ly, wz, w, h, d, rotY);
    };

    const jambT = 0.036;
    const topBarH = Math.max(0.03, opening.topY - door.height);
    addTrimBox(0, opening.topY - topBarH * 0.5, 0, spanW, topBarH, wallT + 0.016);

    for (const side of [-1, 1]) {
      addTrimBox(side * (spanW * 0.5 - jambT * 0.5), spanH * 0.5, 0, jambT, spanH, wallT + 0.016);
      for (const faceZ of [-wallT * 0.5 - 0.009, wallT * 0.5 + 0.009]) {
        addTrimBox(side * (spanW * 0.5 + 0.025), spanH * 0.5, faceZ, 0.07, spanH, 0.018);
      }
    }
    for (const faceZ of [-wallT * 0.5 - 0.009, wallT * 0.5 + 0.009]) {
      addTrimBox(0, opening.topY + 0.026, faceZ, spanW + 0.12, 0.075, 0.018);
    }
  }

  // Hinged door pivot placed precisely at door.hinge, leaf along +X [0..door.width]
  const doorPivot = new THREE.Group();
  doorPivot.name = door.id;
  doorPivot.position.set(door.hinge.x, door.hinge.y, door.hinge.z);

  const w = door.width;
  const h = door.height;
  const t = door.thickness;

  const leafMat =
    door.style === 'entry_glass'
      ? materials.walnut
      : door.style === 'french_glass'
        ? materials.trim
        : materials.oak;

  if (door.style === 'entry_glass' || door.style === 'french_glass') {
    const stileW = 0.13;
    const bottomRailH = door.style === 'entry_glass' ? 0.78 : 0.28;
    const topRailH = 0.14;
    const glassW = w - stileW * 2;
    const glassH = h - bottomRailH - topRailH;
    const glassCenterY = bottomRailH + glassH * 0.5;

    const stileGeo = new THREE.BoxGeometry(stileW, h, t);
    for (const sx of [stileW * 0.5, w - stileW * 0.5]) {
      const stile = new THREE.Mesh(stileGeo, leafMat);
      stile.position.set(sx, h * 0.5, 0);
      stile.castShadow = true;
      stile.receiveShadow = true;
      doorPivot.add(stile);
    }

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(glassW, topRailH, t), leafMat);
    topRail.position.set(w * 0.5, h - topRailH * 0.5, 0);
    topRail.castShadow = true;
    doorPivot.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(glassW, bottomRailH, t), leafMat);
    botRail.position.set(w * 0.5, bottomRailH * 0.5, 0);
    botRail.castShadow = true;
    botRail.receiveShadow = true;
    doorPivot.add(botRail);

    if (door.style === 'entry_glass') {
      const panelInset = new THREE.Mesh(
        new THREE.BoxGeometry(glassW - 0.14, bottomRailH - 0.24, t + 0.012),
        materials.walnut
      );
      panelInset.position.set(w * 0.5, bottomRailH * 0.5 + 0.02, 0);
      doorPivot.add(panelInset);

      const kickPlate = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.08, 0.12, t + 0.008),
        materials.brass
      );
      kickPlate.position.set(w * 0.5, 0.07, 0);
      doorPivot.add(kickPlate);
    }

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(glassW, glassH, 0.014),
      materials.clearGlass
    );
    glass.position.set(w * 0.5, glassCenterY, 0);
    doorPivot.add(glass);

    const vMullion = new THREE.Mesh(new THREE.BoxGeometry(0.024, glassH, t * 0.6), leafMat);
    vMullion.position.set(w * 0.5, glassCenterY, 0);
    doorPivot.add(vMullion);

    const rows = door.style === 'french_glass' ? 3 : 2;
    const hMullionGeo = new THREE.BoxGeometry(glassW, 0.024, t * 0.6);
    for (let r = 1; r < rows; r += 1) {
      const my = bottomRailH + (glassH * r) / rows;
      const hMullion = new THREE.Mesh(hMullionGeo, leafMat);
      hMullion.position.set(w * 0.5, my, 0);
      doorPivot.add(hMullion);
    }
  } else {
    // Solid shaker paneled interior wood door using shared panel geometries
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), leafMat);
    leaf.position.set(w * 0.5, h * 0.5, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorPivot.add(leaf);

    const panelSpecs = [
      { y: 0.45, geoM: sharedDoorGeos.midMold, geoI: sharedDoorGeos.midInset },
      { y: 1.15, geoM: sharedDoorGeos.midMold, geoI: sharedDoorGeos.midInset },
      { y: 1.78, geoM: sharedDoorGeos.topMold, geoI: sharedDoorGeos.topInset }
    ];
    for (const p of panelSpecs) {
      const molding = new THREE.Mesh(p.geoM, materials.walnut);
      molding.position.set(w * 0.5, p.y, 0);
      doorPivot.add(molding);

      const inset = new THREE.Mesh(p.geoI, leafMat);
      inset.position.set(w * 0.5, p.y, 0);
      doorPivot.add(inset);
    }
  }

  // Brushed brass lever handles & escutcheon plates using shared geometries (castShadow = false)
  const handleX = w - 0.11;
  const handleY = 0.98;
  for (const side of [-1, 1]) {
    const plate = new THREE.Mesh(sharedDoorGeos.plate, materials.brass);
    plate.position.set(handleX, handleY, side * (t * 0.5 + 0.006));
    doorPivot.add(plate);

    const spindle = new THREE.Mesh(sharedDoorGeos.spindle, materials.brass);
    spindle.rotation.x = Math.PI / 2;
    spindle.position.set(handleX, handleY + 0.015, side * (t * 0.5 + 0.022));
    doorPivot.add(spindle);

    const lever = new THREE.Mesh(sharedDoorGeos.lever, materials.brass);
    lever.position.set(handleX - 0.045, handleY + 0.015, side * (t * 0.5 + 0.042));
    doorPivot.add(lever);
  }

  for (const hy of [0.32, 1.12, h - 0.28]) {
    const hingePin = new THREE.Mesh(sharedDoorGeos.hingePin, materials.brass);
    hingePin.position.set(0.005, hy, 0);
    doorPivot.add(hingePin);
  }

  let currentAngle = door.baseAngle + (door.initialOpen ? door.openDelta : 0);
  doorPivot.rotation.y = currentAngle;
  doorRoot.add(doorPivot);

  const collider = registry.addCollider({
    ...door.closedCollider,
    id: `col_${door.id}`,
    tag: 'door',
    enabled: !door.initialOpen
  });

  const interactable = registry.addInteractable({
    id: door.id,
    mesh: doorPivot,
    label: door.label,
    type: 'door',
    state: { open: door.initialOpen },
    onInteract: (entry) => {
      entry.state.open = !entry.state.open;
      collider.enabled = !entry.state.open;
    }
  });

  registry.addUpdater((dt) => {
    const target = door.baseAngle + (interactable.state.open ? door.openDelta : 0);
    const diff = target - currentAngle;
    if (Math.abs(diff) < 0.0008) {
      currentAngle = target;
    } else {
      const alpha = 1 - Math.exp(-10.5 * Math.min(dt, 0.05));
      currentAngle += diff * alpha;
    }
    doorPivot.rotation.y = currentAngle;
  }, `door_${door.id}`);

  return {
    root: doorRoot,
    id: door.id,
    pivot: doorPivot,
    collider,
    interactable
  };
}

/**
 * Builds the interior ceiling slab, exposed oak timber beams, and batched room crown molding.
 */
function buildCeilingAndBeams(materials, trimDetailBatch) {
  const group = new THREE.Group();
  group.name = 'ceiling_group';

  const ceilingY = ELEVATIONS.ceiling;
  group.add(
    createBoundsBox({
      minX: HOUSE_BOUNDS.minX + 0.04,
      maxX: HOUSE_BOUNDS.maxX - 0.04,
      minY: ceilingY,
      maxY: ceilingY + 0.08,
      minZ: HOUSE_BOUNDS.minZ + 0.04,
      maxZ: HOUSE_BOUNDS.maxZ - 0.04,
      material: materials.ceiling,
      tileW: 2.0,
      tileH: 2.0,
      castShadow: true,
      receiveShadow: true,
      name: 'interior_ceiling'
    })
  );

  // Exposed oak timber beams in Living Room and Kitchen/Dining
  const beamXPositions = [-4.2, -2.0, 0.15];
  for (const bx of beamXPositions) {
    group.add(
      createBoundsBox({
        minX: bx - 0.075,
        maxX: bx + 0.075,
        minY: ceilingY - 0.14,
        maxY: ceilingY,
        minZ: -4.85,
        maxZ: 4.85,
        material: materials.oak,
        tileW: 1.5,
        tileH: 1.5,
        castShadow: true,
        receiveShadow: true
      })
    );
  }

  // Bedroom subtle cross-beam
  group.add(
    createBoundsBox({
      minX: 2.08,
      maxX: 5.82,
      minY: ceilingY - 0.11,
      maxY: ceilingY,
      minZ: 1.65,
      maxZ: 1.79,
      material: materials.oak,
      tileW: 1.5,
      tileH: 1.5,
      castShadow: true,
      receiveShadow: true
    })
  );

  // Crown molding batched into trimDetailBatch
  const trimBounds = [
    [-5.8, 5.8, ceilingY - 0.06, ceilingY, 4.74, 4.8],
    [-5.8, 5.8, ceilingY - 0.06, ceilingY, -4.8, -4.74],
    [-5.8, -5.74, ceilingY - 0.06, ceilingY, -4.8, 4.8],
    [5.74, 5.8, ceilingY - 0.06, ceilingY, -4.8, 4.8]
  ];
  for (const tb of trimBounds) {
    trimDetailBatch.addBounds(...tb);
  }

  return group;
}

/**
 * Builds a triangular gable wall prism spanning Z: [-5.0, +5.0], Y: [3.0, 4.9], thickness 0.2m.
 */
function createGableEndWall(xCenter, isWest, sidingMat, trimMat, ventGeos, ventDarkMat) {
  const halfDepth = 5.0;
  const baseY = ELEVATIONS.ceiling;
  const peakY = ELEVATIONS.roofRidge;
  const thick = 0.2;

  const shape = new THREE.Shape();
  shape.moveTo(-halfDepth, 0);
  shape.lineTo(halfDepth, 0);
  shape.lineTo(0, peakY - baseY);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
    steps: 1
  });
  geo.rotateY(Math.PI / 2);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const wz = pos.getZ(i);
    const wy = baseY + pos.getY(i);
    uv.setXY(i, wz / 1.4, wy / 1.4);
  }
  uv.needsUpdate = true;

  const group = new THREE.Group();
  const gableMesh = new THREE.Mesh(geo, sidingMat);
  gableMesh.position.set(xCenter - thick * 0.5, baseY, 0);
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  group.add(gableMesh);

  const ventX = isWest ? xCenter - thick * 0.5 - 0.015 : xCenter + thick * 0.5 + 0.015;
  const ventFrame = new THREE.Mesh(ventGeos.frame, trimMat);
  ventFrame.rotation.z = Math.PI / 2;
  ventFrame.position.set(ventX, baseY + 0.88, 0);
  group.add(ventFrame);

  const ventInner = new THREE.Mesh(ventGeos.inner, ventDarkMat);
  ventInner.rotation.z = Math.PI / 2;
  ventInner.position.set(ventX, baseY + 0.88, 0);
  group.add(ventInner);

  return group;
}

/**
 * Builds the pitched gable roof, overhangs, fascia/rake trim, gutters, and stone chimney stack.
 */
function buildRoofAndChimney(materials, trimShadowBatch, registry) {
  const group = new THREE.Group();
  group.name = 'roof_chimney_group';

  const eaveOverhangX = 0.55;
  const eaveOverhangZ = 0.55;
  const roofWidthX = HOUSE_BOUNDS.width + eaveOverhangX * 2; // 13.1m
  const halfRunZ = HOUSE_BOUNDS.depth * 0.5; // 5.0m
  const riseY = ELEVATIONS.roofRidge - ELEVATIONS.roofEave; // 1.85m
  const slopeAngle = Math.atan2(riseY, halfRunZ);
  const slopeRun = halfRunZ + eaveOverhangZ; // 5.55m
  const slopeLength = slopeRun / Math.cos(slopeAngle);
  const roofThick = 0.16;

  const rakeGeo = new THREE.BoxGeometry(0.05, 0.16, slopeLength);
  const gutterGeo = new THREE.CylinderGeometry(0.048, 0.048, roofWidthX, 10, 1, false, 0, Math.PI);
  const downspoutGeo = new THREE.CylinderGeometry(0.032, 0.032, 3.05, 10);

  for (const side of [1, -1]) {
    const slopeGeo = new THREE.BoxGeometry(roofWidthX, roofThick, slopeLength);
    const pos = slopeGeo.attributes.position;
    const norm = slopeGeo.attributes.normal;
    const uv = slopeGeo.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const ny = norm.getY(i);
      if (Math.abs(ny) > 0.5) {
        const upZ = side > 0 ? -lz : lz;
        uv.setXY(i, lx / 1.5, upZ / 1.5);
      } else {
        uv.setXY(i, lx / 1.5, lz / 1.5);
      }
    }
    uv.needsUpdate = true;

    const slopeMats = [
      materials.trim,
      materials.trim,
      materials.roofShingle,
      materials.trim,
      materials.trim,
      materials.trim
    ];
    const slopeMesh = new THREE.Mesh(slopeGeo, slopeMats);
    const midRun = slopeRun * 0.5;
    const midY = ELEVATIONS.roofRidge - (midRun / halfRunZ) * riseY + roofThick * 0.5;
    slopeMesh.position.set(0, midY, side * midRun);
    slopeMesh.rotation.x = side * slopeAngle;
    slopeMesh.castShadow = true;
    slopeMesh.receiveShadow = true;
    group.add(slopeMesh);

    const eaveZ = side * slopeRun;
    const eaveY = ELEVATIONS.roofRidge - (slopeRun / halfRunZ) * riseY;
    trimShadowBatch.addBox(0, eaveY - 0.01, eaveZ, roofWidthX, 0.14, 0.045);

    const gutter = new THREE.Mesh(gutterGeo, materials.metalDark);
    gutter.rotation.z = Math.PI / 2;
    gutter.rotation.x = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    gutter.position.set(0, eaveY - 0.05, eaveZ + side * 0.055);
    group.add(gutter);

    for (const endX of [-roofWidthX * 0.5 + 0.025, roofWidthX * 0.5 - 0.025]) {
      const rake = new THREE.Mesh(rakeGeo, materials.trim);
      rake.position.set(endX, midY - 0.02, side * midRun);
      rake.rotation.x = side * slopeAngle;
      rake.castShadow = true;
      group.add(rake);
    }
  }

  const ridgeCap = new THREE.Mesh(
    new THREE.BoxGeometry(roofWidthX + 0.04, 0.09, 0.24),
    materials.metalDark
  );
  ridgeCap.position.set(0, ELEVATIONS.roofRidge + 0.10, 0);
  ridgeCap.castShadow = true;
  group.add(ridgeCap);

  for (const sx of [-5.96, 5.96]) {
    for (const sz of [-5.04, 5.04]) {
      const pipe = new THREE.Mesh(downspoutGeo, materials.metalDark);
      pipe.position.set(sx, 1.38, sz);
      pipe.castShadow = true;
      group.add(pipe);
    }
  }

  const ventGeos = {
    frame: new THREE.CylinderGeometry(0.32, 0.32, 0.04, 20),
    inner: new THREE.CylinderGeometry(0.24, 0.24, 0.05, 20)
  };
  const ventDarkMat = new THREE.MeshStandardMaterial({ color: 0x363b42, roughness: 0.85 });
  group.add(createGableEndWall(-5.9, true, materials.exteriorSiding, materials.trim, ventGeos, ventDarkMat));
  group.add(createGableEndWall(5.9, false, materials.exteriorSiding, materials.trim, ventGeos, ventDarkMat));

  // Exterior stacked stone chimney stack along West wall (aligned with living room fireplace at z = 2.45)
  const chimMinX = -6.36;
  const chimMaxX = -5.85;
  const chimMinZ = 1.81;
  const chimMaxZ = 3.09;

  group.add(
    createBoundsBox({
      minX: chimMinX - 0.05,
      maxX: chimMaxX,
      minY: -0.22,
      maxY: 1.65,
      minZ: chimMinZ - 0.05,
      maxZ: chimMaxZ + 0.05,
      material: materials.stone,
      tileW: 1.3,
      tileH: 1.3,
      name: 'chimney_base'
    })
  );
  group.add(
    createBoundsBox({
      minX: chimMinX,
      maxX: chimMaxX,
      minY: 1.65,
      maxY: 5.42,
      minZ: chimMinZ,
      maxZ: chimMaxZ,
      material: materials.stone,
      tileW: 1.3,
      tileH: 1.3,
      name: 'chimney_shaft'
    })
  );
  group.add(
    createBoundsBox({
      minX: chimMinX - 0.06,
      maxX: chimMaxX + 0.04,
      minY: 5.40,
      maxY: 5.52,
      minZ: chimMinZ - 0.06,
      maxZ: chimMaxZ + 0.06,
      material: materials.stone,
      tileW: 1.3,
      tileH: 1.3
    })
  );

  const flueGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.28, 14);
  for (const fz of [2.23, 2.67]) {
    const flue = new THREE.Mesh(flueGeo, materials.terracotta);
    flue.position.set(-6.10, 5.65, fz);
    flue.castShadow = true;
    group.add(flue);
  }
  const sparkCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.04, 0.90),
    materials.metalDark
  );
  sparkCap.position.set(-6.10, 5.83, 2.45);
  sparkCap.castShadow = true;
  group.add(sparkCap);

  registry.addCollider({
    id: 'col_chimney_ext',
    minX: chimMinX - 0.05,
    maxX: chimMaxX,
    minY: 0,
    maxY: 3.0,
    minZ: chimMinZ - 0.05,
    maxZ: chimMaxZ + 0.05,
    tag: 'wall'
  });

  return group;
}

/**
 * Queues a railing section (oak handrail, batched bottom rail & balusters) and registers its collider.
 */
function addRailingSegment({
  parent,
  registry,
  id,
  minX,
  maxX,
  minZ,
  maxZ,
  oakMat,
  trimDetailBatch,
  trimShadowBatch
}) {
  const isXSpan = (maxX - minX) >= (maxZ - minZ);
  const length = isXSpan ? maxX - minX : maxZ - minZ;
  if (length < 0.15) return;

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const railH = 0.88;

  const topW = isXSpan ? length : 0.075;
  const topD = isXSpan ? 0.075 : length;
  parent.add(
    createBoundsBox({
      minX: cx - topW * 0.5,
      maxX: cx + topW * 0.5,
      minY: railH - 0.05,
      maxY: railH,
      minZ: cz - topD * 0.5,
      maxZ: cz + topD * 0.5,
      material: oakMat,
      tileW: 1.2,
      tileH: 1.2
    })
  );

  // Bottom rail casts clean horizontal shadow line; balusters batched without shadow casts
  trimShadowBatch.addBounds(
    cx - (isXSpan ? length * 0.5 : 0.03),
    cx + (isXSpan ? length * 0.5 : 0.03),
    0.08,
    0.13,
    cz - (isXSpan ? 0.03 : length * 0.5),
    cz + (isXSpan ? 0.03 : length * 0.5)
  );

  const count = Math.max(2, Math.floor(length / 0.16));
  const balH = railH - 0.18;
  const balCy = 0.13 + balH * 0.5;
  for (let i = 1; i < count; i += 1) {
    const t = i / count;
    const bx = isXSpan ? minX + t * length : cx;
    const bz = isXSpan ? cz : minZ + t * length;
    trimDetailBatch.addBox(bx, balCy, bz, 0.034, balH, 0.034);
  }

  registry.addCollider({
    id,
    minX: cx - (isXSpan ? length * 0.5 : 0.05),
    maxX: cx + (isXSpan ? length * 0.5 : 0.05),
    minY: 0,
    maxY: 1.2,
    minZ: cz - (isXSpan ? 0.05 : length * 0.5),
    maxZ: cz + (isXSpan ? 0.05 : length * 0.5),
    tag: 'wall'
  });
}

/**
 * Builds both the Front Porch and Back Patio decks, steps, columns, railings, and porch roofs.
 */
function buildPorches(materials, batches, registry) {
  const group = new THREE.Group();
  group.name = 'porches_group';

  const plinthGeo = new THREE.BoxGeometry(0.18, 0.24, 0.18);
  applyWorldBoxUVs(plinthGeo, 0, 0.12, 0, 1.0, 1.0);
  const plinthTransforms = [];

  for (const porch of [PORCHES.front_porch, PORCHES.back_patio]) {
    const isFront = porch.id === 'front_porch';
    const porchGroup = new THREE.Group();
    porchGroup.name = porch.id;

    porchGroup.add(
      createBoundsBox({
        minX: porch.minX,
        maxX: porch.maxX,
        minY: -0.20,
        maxY: porch.floorY,
        minZ: porch.minZ,
        maxZ: porch.maxZ,
        material: materials.oak,
        tileW: 1.4,
        tileH: 1.4,
        castShadow: true,
        receiveShadow: true,
        name: `${porch.id}_deck`
      })
    );

    const st = porch.steps;
    const stepMidZ = (st.minZ + st.maxZ) * 0.5;
    if (isFront) {
      porchGroup.add(
        createBoundsBox({
          minX: st.minX,
          maxX: st.maxX,
          minY: -0.20,
          maxY: -0.06,
          minZ: st.minZ,
          maxZ: stepMidZ,
          material: materials.oak,
          tileW: 1.2,
          tileH: 1.2
        })
      );
      porchGroup.add(
        createBoundsBox({
          minX: st.minX,
          maxX: st.maxX,
          minY: -0.20,
          maxY: -0.12,
          minZ: stepMidZ,
          maxZ: st.maxZ,
          material: materials.oak,
          tileW: 1.2,
          tileH: 1.2
        })
      );
    } else {
      porchGroup.add(
        createBoundsBox({
          minX: st.minX,
          maxX: st.maxX,
          minY: -0.20,
          maxY: -0.06,
          minZ: stepMidZ,
          maxZ: st.maxZ,
          material: materials.oak,
          tileW: 1.2,
          tileH: 1.2
        })
      );
      porchGroup.add(
        createBoundsBox({
          minX: st.minX,
          maxX: st.maxX,
          minY: -0.20,
          maxY: -0.12,
          minZ: st.minZ,
          maxZ: stepMidZ,
          material: materials.oak,
          tileW: 1.2,
          tileH: 1.2
        })
      );
    }

    const outerZ = isFront ? porch.maxZ - 0.10 : porch.minZ + 0.10;
    const wallEdgeZ = isFront ? porch.minZ : porch.maxZ;
    const roofBottom = porch.roofHeight - 0.22;
    const postPositionsX = [
      porch.minX + 0.10,
      st.minX - 0.06,
      st.maxX + 0.06,
      porch.maxX - 0.10
    ];

    for (let i = 0; i < postPositionsX.length; i += 1) {
      const px = postPositionsX[i];
      plinthTransforms.push({ x: px, y: 0.12, z: outerZ });

      // Timber post + craftsman capital collar batched into trimShadowBatch
      batches.trimShadow.addBounds(px - 0.06, px + 0.06, 0.24, roofBottom, outerZ - 0.06, outerZ + 0.06);
      batches.trimDetail.addBounds(px - 0.08, px + 0.08, roofBottom - 0.18, roofBottom - 0.13, outerZ - 0.08, outerZ + 0.08);

      registry.addCollider({
        id: `col_${porch.id}_post_${i}`,
        minX: px - 0.09,
        maxX: px + 0.09,
        minY: 0,
        maxY: 2.2,
        minZ: outerZ - 0.09,
        maxZ: outerZ + 0.09,
        tag: 'wall'
      });
    }

    // Header beam across columns
    batches.trimShadow.addBounds(
      porch.minX + 0.02,
      porch.maxX - 0.02,
      roofBottom - 0.14,
      roofBottom + 0.02,
      outerZ - 0.08,
      outerZ + 0.08
    );

    // Railings along left, right, and side segments (step openings clear!)
    addRailingSegment({
      parent: porchGroup,
      registry,
      id: `col_${porch.id}_rail_left_front`,
      minX: porch.minX + 0.16,
      maxX: st.minX - 0.12,
      minZ: outerZ - 0.03,
      maxZ: outerZ + 0.03,
      oakMat: materials.oak,
      trimDetailBatch: batches.trimDetail,
      trimShadowBatch: batches.trimShadow
    });
    addRailingSegment({
      parent: porchGroup,
      registry,
      id: `col_${porch.id}_rail_right_front`,
      minX: st.maxX + 0.12,
      maxX: porch.maxX - 0.16,
      minZ: outerZ - 0.03,
      maxZ: outerZ + 0.03,
      oakMat: materials.oak,
      trimDetailBatch: batches.trimDetail,
      trimShadowBatch: batches.trimShadow
    });
    addRailingSegment({
      parent: porchGroup,
      registry,
      id: `col_${porch.id}_rail_west`,
      minX: porch.minX + 0.07,
      maxX: porch.minX + 0.13,
      minZ: Math.min(wallEdgeZ, outerZ) + 0.08,
      maxZ: Math.max(wallEdgeZ, outerZ) - 0.08,
      oakMat: materials.oak,
      trimDetailBatch: batches.trimDetail,
      trimShadowBatch: batches.trimShadow
    });
    addRailingSegment({
      parent: porchGroup,
      registry,
      id: `col_${porch.id}_rail_east`,
      minX: porch.maxX - 0.13,
      maxX: porch.maxX - 0.07,
      minZ: Math.min(wallEdgeZ, outerZ) + 0.08,
      maxZ: Math.max(wallEdgeZ, outerZ) - 0.08,
      oakMat: materials.oak,
      trimDetailBatch: batches.trimDetail,
      trimShadowBatch: batches.trimShadow
    });

    // Porch sloped shed roof
    const porchW = porch.maxX - porch.minX + 0.36;
    const porchCenterX = (porch.minX + porch.maxX) * 0.5;
    const porchRun = Math.abs(outerZ - wallEdgeZ) + 0.28;
    const drop = 0.22;
    const porchSlopeAngle = Math.atan2(drop, porchRun);
    const porchSlopeLen = Math.hypot(porchRun, drop);

    const roofGeo = new THREE.BoxGeometry(porchW, 0.10, porchSlopeLen);
    const rPos = roofGeo.attributes.position;
    const rUv = roofGeo.attributes.uv;
    for (let i = 0; i < rPos.count; i += 1) {
      const lx = rPos.getX(i);
      const lz = rPos.getZ(i);
      const upZ = isFront ? -lz : lz;
      rUv.setXY(i, lx / 1.4, upZ / 1.4);
    }
    rUv.needsUpdate = true;

    const porchRoofMats = [
      materials.trim,
      materials.trim,
      materials.roofShingle,
      materials.oak,
      materials.trim,
      materials.trim
    ];
    const porchRoof = new THREE.Mesh(roofGeo, porchRoofMats);
    const roofMidZ = isFront
      ? wallEdgeZ + porchRun * 0.5
      : wallEdgeZ - porchRun * 0.5;
    porchRoof.position.set(porchCenterX, porch.roofHeight - drop * 0.5, roofMidZ);
    porchRoof.rotation.x = isFront ? porchSlopeAngle : -porchSlopeAngle;
    porchRoof.castShadow = true;
    porchRoof.receiveShadow = true;
    porchGroup.add(porchRoof);

    batches.trimShadow.addBox(
      porchCenterX,
      porch.roofHeight - drop - 0.01,
      isFront ? wallEdgeZ + porchRun : wallEdgeZ - porchRun,
      porchW,
      0.11,
      0.04
    );

    group.add(porchGroup);
  }

  // Batch all 8 stone column plinths into 1 InstancedMesh
  const plinthInst = new THREE.InstancedMesh(plinthGeo, materials.stone, plinthTransforms.length);
  plinthInst.castShadow = true;
  plinthInst.receiveShadow = true;
  plinthInst.name = 'porch_stone_plinths';
  const mat4 = new THREE.Matrix4();
  for (let i = 0; i < plinthTransforms.length; i += 1) {
    const p = plinthTransforms[i];
    mat4.makeTranslation(p.x, p.y, p.z);
    plinthInst.setMatrixAt(i, mat4);
  }
  plinthInst.instanceMatrix.needsUpdate = true;
  plinthInst.computeBoundingBox();
  plinthInst.computeBoundingSphere();
  group.add(plinthInst);

  return group;
}

/**
 * Builds the complete architectural house structure: floors, foundation, walls & colliders,
 * windows, archways, hinged doors, ceiling & beams, pitched gable roof, chimney, and porches.
 */
export function buildStructure(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'house_structure';

  const materials = {
    oak: resolveMaterial(textures, 'oakWood', 0xc29864, 0.55),
    walnut: resolveMaterial(textures, 'walnutWood', 0x5c3e2a, 0.45),
    herringbone: resolveMaterial(textures, 'herringboneWood', 0xb88b56, 0.55),
    tileFloor: resolveMaterial(textures, 'tileFloor', 0xd8d2c8, 0.45),
    kitchenTile: resolveMaterial(textures, 'kitchenTile', 0xe2d8c4, 0.42),
    plasterWall: resolveMaterial(textures, 'plasterWall', 0xf1eadc, 0.88),
    exteriorSiding: resolveMaterial(textures, 'exteriorSiding', 0xd2cab8, 0.82),
    roofShingle: resolveMaterial(textures, 'roofShingle', 0x3b4049, 0.88),
    stone: resolveMaterial(textures, 'stoneHearth', 0x8a8278, 0.90),
    trim: new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.52, metalness: 0.02 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.90, metalness: 0.0 }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd2ac5e,
      roughness: 0.25,
      metalness: 0.88,
      envMapIntensity: 1.15
    }),
    metalDark: new THREE.MeshStandardMaterial({ color: 0x32363d, roughness: 0.45, metalness: 0.72 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0xb46244, roughness: 0.78, metalness: 0.02 }),
    clearGlass: new THREE.MeshPhysicalMaterial({
      color: 0xdff2ff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.06,
      metalness: 0.04,
      ior: 1.5,
      reflectivity: 0.9,
      envMapIntensity: 1.15,
      depthWrite: false
    }),
    frostedGlass: new THREE.MeshPhysicalMaterial({
      color: 0xeef5f7,
      transparent: true,
      opacity: 0.74,
      roughness: 0.65,
      metalness: 0.02,
      depthWrite: false
    })
  };

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const batches = {
    trimDetail: createBoxBatcher(materials.trim, { castShadow: false, receiveShadow: true, name: 'trim_detail_batch' }),
    trimShadow: createBoxBatcher(materials.trim, { castShadow: true, receiveShadow: true, name: 'trim_shadow_batch' }),
    clearGlass: createBoxBatcher(materials.clearGlass, { castShadow: false, receiveShadow: false, name: 'clear_glass_batch' }),
    frostedGlass: createBoxBatcher(materials.frostedGlass, { castShadow: false, receiveShadow: false, name: 'frosted_glass_batch' })
  };

  // 1. Foundation plinth grounding the house to the -0.18m yard
  rootGroup.add(
    createBoundsBox({
      minX: HOUSE_BOUNDS.minX - 0.03,
      maxX: HOUSE_BOUNDS.maxX + 0.03,
      minY: ELEVATIONS.yard - 0.04,
      maxY: -0.022,
      minZ: HOUSE_BOUNDS.minZ - 0.03,
      maxZ: HOUSE_BOUNDS.maxZ + 0.03,
      material: materials.stone,
      tileW: 1.4,
      tileH: 1.4,
      castShadow: true,
      receiveShadow: true,
      name: 'foundation_plinth'
    })
  );

  // 2. Interior room floor slabs strictly matching ROOMS bounds at y = 0.0
  const floorsGroup = new THREE.Group();
  floorsGroup.name = 'interior_floors';
  const roomFloorMaterials = {
    living_room: materials.herringbone,
    kitchen_dining: materials.kitchenTile,
    hallway: materials.oak,
    bedroom: materials.oak,
    bathroom: materials.tileFloor
  };

  for (const room of ROOMS) {
    if (room.category !== 'interior') continue;
    const b = room.bounds;
    const mat = roomFloorMaterials[room.id] || materials.oak;
    floorsGroup.add(
      createBoundsBox({
        minX: b.minX,
        maxX: b.maxX,
        minY: -0.02,
        maxY: room.floorY,
        minZ: b.minZ,
        maxZ: b.maxZ,
        material: mat,
        tileW: 1.35,
        tileH: 1.35,
        castShadow: false,
        receiveShadow: true,
        name: `floor_${room.id}`
      })
    );
  }
  rootGroup.add(floorsGroup);

  // 3. Exterior & interior walls + colliders + baseboards + corner trim + windows + arches
  const wallsGroup = new THREE.Group();
  wallsGroup.name = 'walls_group';
  const openingsGroup = new THREE.Group();
  openingsGroup.name = 'openings_group';

  const wallsById = new Map();
  for (const wall of WALLS) {
    wallsById.set(wall.id, wall);

    const wallMat = getWallBoxMaterials(
      wall,
      materials.exteriorSiding,
      materials.plasterWall,
      materials.trim
    );
    const visualBoxes = computeWallVisualBoxes(wall);
    for (const box of visualBoxes) {
      wallsGroup.add(
        createBoundsBox({
          minX: box.minX,
          maxX: box.maxX,
          minY: box.minY,
          maxY: box.maxY,
          minZ: box.minZ,
          maxZ: box.maxZ,
          material: wallMat,
          tileW: wall.kind === 'exterior' ? 1.4 : 1.8,
          tileH: wall.kind === 'exterior' ? 1.4 : 1.8,
          castShadow: true,
          receiveShadow: true,
          name: `${wall.id}_${box.part}`
        })
      );
      queueBaseboardsForBox(wall, box, batches.trimDetail);
    }

    const colliderBoxes = computeWallColliderBoxes(wall);
    for (const box of colliderBoxes) {
      registry.addCollider({
        ...box,
        tag: 'wall'
      });
    }

    for (const opening of wall.openings || []) {
      if (opening.type === 'window') {
        openingsGroup.add(buildWindowAssembly(wall, opening, materials, batches));
      } else if (opening.type === 'arch') {
        queueArchTrim(wall, opening, batches.trimDetail);
      }
      if (opening.type === 'door' || opening.type === 'arch') {
        const spanMid = (opening.start + opening.end) * 0.5;
        const spanHalf = (opening.end - opening.start) * 0.5;
        const threshDepth = wall.thickness * 0.5;
        openingsGroup.add(
          createBoundsBox({
            minX: wall.orientation === 'x' ? spanMid - spanHalf : wall.center - threshDepth,
            maxX: wall.orientation === 'x' ? spanMid + spanHalf : wall.center + threshDepth,
            minY: 0.0,
            maxY: 0.004,
            minZ: wall.orientation === 'x' ? wall.center - threshDepth : spanMid - spanHalf,
            maxZ: wall.orientation === 'x' ? wall.center + threshDepth : spanMid + spanHalf,
            material: materials.oak,
            castShadow: false,
            receiveShadow: true
          })
        );
      }
    }
  }

  // Painted exterior corner boards covering clapboard corner joints
  for (const cx of [-5.96, 5.96]) {
    for (const cz of [-4.96, 4.96]) {
      batches.trimShadow.addBounds(cx - 0.06, cx + 0.06, 0.0, ELEVATIONS.ceiling + 0.02, cz - 0.06, cz + 0.06);
    }
  }

  rootGroup.add(wallsGroup);
  rootGroup.add(openingsGroup);

  // 4. All 4 hinged doors with shared hardware geometries
  const doorsGroup = new THREE.Group();
  doorsGroup.name = 'doors_group';
  const sharedDoorGeos = {
    plate: new THREE.BoxGeometry(0.044, 0.15, 0.012),
    spindle: new THREE.CylinderGeometry(0.011, 0.011, 0.036, 10),
    lever: new THREE.BoxGeometry(0.11, 0.018, 0.018),
    hingePin: new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8),
    midMold: new THREE.BoxGeometry(0.88, 0.54, 0.057),
    midInset: new THREE.BoxGeometry(0.83, 0.49, 0.061),
    topMold: new THREE.BoxGeometry(0.88, 0.42, 0.057),
    topInset: new THREE.BoxGeometry(0.83, 0.37, 0.061)
  };
  const doors = [];
  for (const door of DOORS) {
    const wall = wallsById.get(door.wallId);
    const built = buildDoorAssembly(door, wall, materials, sharedDoorGeos, batches.trimDetail, registry);
    doors.push(built);
    doorsGroup.add(built.root);
  }
  rootGroup.add(doorsGroup);

  // 5. Interior ceiling & exposed timber beams
  rootGroup.add(buildCeilingAndBeams(materials, batches.trimDetail));

  // 6. Pitched gable roof, gable end walls, gutters, and stone chimney
  rootGroup.add(buildRoofAndChimney(materials, batches.trimShadow, registry));

  // 7. Front porch & back patio decks, steps, columns, railings, and porch roofs
  rootGroup.add(buildPorches(materials, batches, registry));

  // 8. Finalize all batched InstancedMeshes
  for (const batch of [batches.trimShadow, batches.trimDetail, batches.clearGlass, batches.frostedGlass]) {
    const inst = batch.build(unitBoxGeo);
    if (inst) rootGroup.add(inst);
  }

  scene.add(rootGroup);

  return {
    rootGroup,
    doors,
    wallsGroup
  };
}
