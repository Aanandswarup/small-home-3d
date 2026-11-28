import * as THREE from 'three';

function resolveMat(textures, key, fallbackOpts = {}) {
  const entry = textures?.[key];
  if (entry) {
    if (entry.isMaterial) {
      if (fallbackOpts.forceColor === undefined && fallbackOpts.metalness === undefined) {
        return entry;
      }
      const mat = entry.clone();
      if (fallbackOpts.forceColor !== undefined) mat.color.set(fallbackOpts.forceColor);
      if (fallbackOpts.metalness !== undefined) mat.metalness = fallbackOpts.metalness;
      return mat;
    }
    if (entry.isTexture) {
      return new THREE.MeshStandardMaterial({
        map: entry,
        color: fallbackOpts.forceColor ?? 0xffffff,
        roughness: fallbackOpts.roughness ?? 0.65,
        metalness: fallbackOpts.metalness ?? 0.0
      });
    }
    if (typeof entry === 'object' && (entry.map || entry.bumpMap || entry.roughnessMap)) {
      return new THREE.MeshStandardMaterial({
        map: entry.map ?? null,
        bumpMap: entry.bumpMap ?? null,
        normalMap: entry.normalMap ?? null,
        roughnessMap: entry.roughnessMap ?? null,
        color: fallbackOpts.forceColor ?? 0xffffff,
        roughness: fallbackOpts.roughness ?? 0.65,
        metalness: fallbackOpts.metalness ?? 0.0
      });
    }
  }
  return new THREE.MeshStandardMaterial({
    color: fallbackOpts.color ?? fallbackOpts.forceColor ?? 0xb8966e,
    roughness: fallbackOpts.roughness ?? 0.65,
    metalness: fallbackOpts.metalness ?? 0.0
  });
}

function setShadowFlags(mesh, cast, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * Scales BoxGeometry UVs proportionally to world dimensions so ceramic tile
 * patterns remain uniform square tiles without stretching across panels.
 */
function scaleBoxUVs(geo, w, h, d, tileSize = 0.85) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !norm || !uv) return geo;
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    let uSpan = w;
    let vSpan = h;
    if (nx > 0.5) {
      uSpan = d;
      vSpan = h;
    } else if (ny > 0.5) {
      uSpan = w;
      vSpan = d;
    }
    uv.setXY(i, uv.getX(i) * (uSpan / tileSize), uv.getY(i) * (vSpan / tileSize));
  }
  uv.needsUpdate = true;
  return geo;
}

export function buildKitchen(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'kitchen_furniture';

  const oakMat = resolveMat(textures, 'oakWood', { color: 0xba8f60, roughness: 0.52 });
  const tileMat = resolveMat(textures, 'kitchenTile', { color: 0xeae5dc, roughness: 0.35 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x7c8f81, roughness: 0.62 });
  const cabinetDarkMat = new THREE.MeshStandardMaterial({ color: 0x67786c, roughness: 0.68 });
  const quartzMat = new THREE.MeshStandardMaterial({ color: 0xf4f1eb, roughness: 0.28, metalness: 0.04 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xbec6cc, roughness: 0.28, metalness: 0.85 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x89929a, roughness: 0.34, metalness: 0.82 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe3e7ea, roughness: 0.14, metalness: 0.94 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.28, metalness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x252629, roughness: 0.62, metalness: 0.55 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf1ebe0, roughness: 0.42 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xe3dacb, roughness: 0.88 });
  const sageNapkinMat = new THREE.MeshStandardMaterial({ color: 0x7c937e, roughness: 0.85 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff1f5,
    transparent: true,
    opacity: 0.45,
    roughness: 0.08,
    metalness: 0.05
  });

  // 1. North-West Base Cabinets & Recessed Under-Window Sink (X: [-5.79, -3.55], Z: [-4.79, -4.14])
  const nwCabGroup = new THREE.Group();
  nwCabGroup.name = 'kitchen_nw_cabinets';

  const nwToeKick = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.09, 0.58), cabinetDarkMat), false, true);
  nwToeKick.position.set(-4.67, 0.045, -4.49);
  nwCabGroup.add(nwToeKick);

  const nwBaseBody = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.78, 0.64), cabinetMat), true, true);
  nwBaseBody.position.set(-4.67, 0.48, -4.47);
  nwCabGroup.add(nwBaseBody);

  const nwDoorGeo = new THREE.BoxGeometry(0.49, 0.70, 0.024);
  const nwHandleGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.12, 8);
  for (let i = 0; i < 4; i += 1) {
    const dx = -5.50 + i * 0.54;
    const door = setShadowFlags(new THREE.Mesh(nwDoorGeo, cabinetMat), false, true);
    door.position.set(dx, 0.48, -4.14);
    nwCabGroup.add(door);
    const handle = setShadowFlags(new THREE.Mesh(nwHandleGeo, brassMat), false, true);
    handle.position.set(dx + (i % 2 === 0 ? 0.18 : -0.18), 0.70, -4.12);
    nwCabGroup.add(handle);
  }

  // Quartz countertop surrounding recessed sink cutout at X: [-4.90, -4.20], Z: [-4.68, -4.24]
  const topY = 0.89;
  const topLeft = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.89, 0.04, 0.67), quartzMat), true, true);
  topLeft.position.set(-5.345, topY, -4.455);
  nwCabGroup.add(topLeft);

  const topRight = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.67), quartzMat), true, true);
  topRight.position.set(-3.88, topY, -4.455);
  nwCabGroup.add(topRight);

  const topBack = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.04, 0.12), quartzMat), true, true);
  topBack.position.set(-4.55, topY, -4.73);
  nwCabGroup.add(topBack);

  const topFront = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.04, 0.13), quartzMat), true, true);
  topFront.position.set(-4.55, topY, -4.185);
  nwCabGroup.add(topFront);

  // Recessed stainless sink basin under win_kitchen_sink
  const sinkBottom = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.02, 0.44), steelMat), false, true);
  sinkBottom.position.set(-4.55, 0.72, -4.46);
  nwCabGroup.add(sinkBottom);

  const sinkWallFBGeo = new THREE.BoxGeometry(0.70, 0.18, 0.02);
  for (const sz of [-4.25, -4.67]) {
    const sw = setShadowFlags(new THREE.Mesh(sinkWallFBGeo, steelMat), false, true);
    sw.position.set(-4.55, 0.81, sz);
    nwCabGroup.add(sw);
  }
  const sinkSideGeo = new THREE.BoxGeometry(0.02, 0.18, 0.44);
  for (const sx of [-4.89, -4.21]) {
    const sw = setShadowFlags(new THREE.Mesh(sinkSideGeo, steelMat), false, true);
    sw.position.set(sx, 0.81, -4.46);
    nwCabGroup.add(sw);
  }

  // Curved gooseneck chrome faucet (castShadow = false)
  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.55, 0.91, -4.71),
    new THREE.Vector3(-4.55, 1.15, -4.71),
    new THREE.Vector3(-4.55, 1.21, -4.62),
    new THREE.Vector3(-4.55, 1.13, -4.53)
  ]);
  nwCabGroup.add(setShadowFlags(new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 16, 0.014, 10, false), chromeMat), false, true));

  const faucetBase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.03, 12), chromeMat), false, true);
  faucetBase.position.set(-4.55, 0.925, -4.71);
  nwCabGroup.add(faucetBase);

  const faucetLever = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.07, 0.015), chromeMat), false, true);
  faucetLever.position.set(-4.48, 0.96, -4.71);
  faucetLever.rotation.z = -0.3;
  nwCabGroup.add(faucetLever);

  const soapBottle = setShadowFlags(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.034, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.25 })
    ),
    false,
    true
  );
  soapBottle.position.set(-4.15, 0.98, -4.66);
  nwCabGroup.add(soapBottle);

  rootGroup.add(nwCabGroup);
  registry.addCollider({
    id: 'col_kitchen_nw_counter',
    minX: -5.80,
    maxX: -3.55,
    minY: 0,
    maxY: 0.92,
    minZ: -4.80,
    maxZ: -4.12,
    tag: 'furniture'
  });

  // 2. West Base Cabinets & Prep Counter (X: [-5.79, -5.12], Z: [-4.14, -1.65])
  const westCabGroup = new THREE.Group();
  westCabGroup.name = 'kitchen_west_cabinets';

  const wToe = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 2.48), cabinetDarkMat), false, true);
  wToe.position.set(-5.49, 0.045, -2.895);
  westCabGroup.add(wToe);

  const wBody = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.78, 2.50), cabinetMat), true, true);
  wBody.position.set(-5.47, 0.48, -2.895);
  westCabGroup.add(wBody);

  const wTop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.04, 2.50), quartzMat), true, true);
  wTop.position.set(-5.455, 0.89, -2.895);
  westCabGroup.add(wTop);

  const wDrawerGeo = new THREE.BoxGeometry(0.022, 0.18, 0.56);
  const wDoorGeo = new THREE.BoxGeometry(0.022, 0.50, 0.56);
  const wPullGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.13, 8);
  for (let i = 0; i < 4; i += 1) {
    const cz = -3.82 + i * 0.61;
    const upperDrawer = setShadowFlags(new THREE.Mesh(wDrawerGeo, cabinetMat), false, true);
    upperDrawer.position.set(-5.14, 0.76, cz);
    westCabGroup.add(upperDrawer);
    const lowerDoor = setShadowFlags(new THREE.Mesh(wDoorGeo, cabinetMat), false, true);
    lowerDoor.position.set(-5.14, 0.38, cz);
    westCabGroup.add(lowerDoor);

    const pull = setShadowFlags(new THREE.Mesh(wPullGeo, brassMat), false, true);
    pull.rotation.x = Math.PI / 2;
    pull.position.set(-5.12, 0.76, cz);
    westCabGroup.add(pull);
  }

  // Props on West countertop (castShadow = false on detail props)
  const cutBoard = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.024, 0.46), oakMat), false, true);
  cutBoard.position.set(-5.42, 0.922, -3.55);
  cutBoard.rotation.y = 0.06;
  westCabGroup.add(cutBoard);

  const copperMat = new THREE.MeshStandardMaterial({ color: 0xc87447, roughness: 0.24, metalness: 0.84 });
  const kettleBody = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.095, 0.14, 14), copperMat), false, true);
  kettleBody.position.set(-5.42, 0.98, -2.02);
  westCabGroup.add(kettleBody);
  const kettleLid = setShadowFlags(
    new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), copperMat),
    false,
    true
  );
  kettleLid.position.set(-5.42, 1.05, -2.02);
  westCabGroup.add(kettleLid);
  const kettleHandle = setShadowFlags(new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.009, 8, 14, Math.PI), ironMat), false, true);
  kettleHandle.position.set(-5.42, 1.06, -2.02);
  kettleHandle.rotation.y = Math.PI / 2;
  westCabGroup.add(kettleHandle);

  const fruitBowl = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.075, 0.08, 16), creamMat), false, true);
  fruitBowl.position.set(-5.44, 0.95, -2.72);
  westCabGroup.add(fruitBowl);
  const fruitGeo = new THREE.SphereGeometry(0.036, 10, 8);
  const fruitSpecs = [
    { pos: [-5.46, 1.00, -2.75], color: 0xc93b2b },
    { pos: [-5.40, 1.00, -2.68], color: 0xdf8225 },
    { pos: [-5.48, 1.01, -2.67], color: 0xe6c835 },
    { pos: [-5.42, 1.03, -2.73], color: 0x7ba042 }
  ];
  for (const fs of fruitSpecs) {
    const fruit = setShadowFlags(
      new THREE.Mesh(fruitGeo, new THREE.MeshStandardMaterial({ color: fs.color, roughness: 0.42 })),
      false,
      true
    );
    fruit.position.set(...fs.pos);
    westCabGroup.add(fruit);
  }

  rootGroup.add(westCabGroup);

  // 3. Range Stove, Burners, Knobs & Stainless Chimney Hood (X: [-5.79, -5.08], Z: [-1.65, -0.80])
  const stoveGroup = new THREE.Group();
  stoveGroup.name = 'range_stove';

  const stoveBody = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.89, 0.84), steelMat), true, true);
  stoveBody.position.set(-5.45, 0.445, -1.225);
  stoveGroup.add(stoveBody);

  const cooktop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.84), ironMat), false, true);
  cooktop.position.set(-5.45, 0.902, -1.225);
  stoveGroup.add(cooktop);

  const ovenDoor = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.52, 0.74), steelDarkMat), false, true);
  ovenDoor.position.set(-5.10, 0.42, -1.225);
  stoveGroup.add(ovenDoor);

  const ovenGlass = setShadowFlags(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.28, 0.54),
      new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.12, metalness: 0.5 })
    ),
    false,
    false
  );
  ovenGlass.position.set(-5.085, 0.44, -1.225);
  stoveGroup.add(ovenGlass);

  const ovenHandle = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 10), chromeMat), false, true);
  ovenHandle.rotation.x = Math.PI / 2;
  ovenHandle.position.set(-5.06, 0.63, -1.225);
  stoveGroup.add(ovenHandle);

  const knobGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.026, 10);
  for (let k = 0; k < 5; k += 1) {
    const knob = setShadowFlags(new THREE.Mesh(knobGeo, chromeMat), false, true);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(-5.095, 0.82, -1.52 + k * 0.145);
    stoveGroup.add(knob);
  }

  const burnerGeo = new THREE.CylinderGeometry(0.085, 0.092, 0.018, 14);
  for (const bx of [-5.60, -5.28]) {
    for (const bz of [-1.42, -1.03]) {
      const burner = setShadowFlags(new THREE.Mesh(burnerGeo, ironMat), false, true);
      burner.position.set(bx, 0.922, bz);
      stoveGroup.add(burner);
    }
  }
  const potMesh = setShadowFlags(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.105, 0.13, 16),
      new THREE.MeshStandardMaterial({ color: 0xb84735, roughness: 0.3 })
    ),
    false,
    true
  );
  potMesh.position.set(-5.28, 0.995, -1.03);
  stoveGroup.add(potMesh);
  const potLid = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.02, 16), steelMat), false, true);
  potLid.position.set(-5.28, 1.065, -1.03);
  stoveGroup.add(potLid);

  const panMesh = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.045, 14), ironMat), false, true);
  panMesh.position.set(-5.60, 0.955, -1.42);
  stoveGroup.add(panMesh);
  const panHandle = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.022), ironMat), false, true);
  panHandle.position.set(-5.42, 0.97, -1.42);
  stoveGroup.add(panHandle);

  const hoodCanopy = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.30, 4), steelMat), true, true);
  hoodCanopy.rotation.y = Math.PI / 4;
  hoodCanopy.scale.set(0.86, 1.0, 1.24);
  hoodCanopy.position.set(-5.48, 1.82, -1.225);
  stoveGroup.add(hoodCanopy);

  const hoodFlue = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.08, 0.34), steelMat), true, true);
  hoodFlue.position.set(-5.64, 2.46, -1.225);
  stoveGroup.add(hoodFlue);

  rootGroup.add(stoveGroup);

  registry.addCollider({
    id: 'col_kitchen_west_run',
    minX: -5.80,
    maxX: -5.08,
    minY: 0,
    maxY: 0.92,
    minZ: -4.14,
    maxZ: -0.78,
    tag: 'furniture'
  });

  // 4. Stainless French-Door Refrigerator (X: [-5.79, -5.05], Z: [-0.76, +0.06], Y: [0, 2.02])
  const fridgeGroup = new THREE.Group();
  fridgeGroup.name = 'refrigerator';

  const fridgeBody = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.02, 0.80), steelDarkMat), true, true);
  fridgeBody.position.set(-5.43, 1.01, -0.35);
  fridgeGroup.add(fridgeBody);

  const fDoorGeo = new THREE.BoxGeometry(0.03, 1.32, 0.38);
  const fHandleGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.62, 10);
  for (const dz of [-0.55, -0.15]) {
    const fDoor = setShadowFlags(new THREE.Mesh(fDoorGeo, steelMat), false, true);
    fDoor.position.set(-5.06, 1.33, dz);
    fridgeGroup.add(fDoor);
    const fHandle = setShadowFlags(new THREE.Mesh(fHandleGeo, chromeMat), false, true);
    fHandle.position.set(-5.025, 1.33, dz + (dz < -0.35 ? 0.14 : -0.14));
    fridgeGroup.add(fHandle);
  }
  const freezerDrawer = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.58, 0.78), steelMat), false, true);
  freezerDrawer.position.set(-5.06, 0.32, -0.35);
  fridgeGroup.add(freezerDrawer);
  const freezerHandle = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.56, 10), chromeMat), false, true);
  freezerHandle.rotation.x = Math.PI / 2;
  freezerHandle.position.set(-5.025, 0.55, -0.35);
  fridgeGroup.add(freezerHandle);

  rootGroup.add(fridgeGroup);
  registry.addCollider({
    id: 'col_kitchen_fridge',
    minX: -5.80,
    maxX: -5.04,
    minY: 0,
    maxY: 2.04,
    minZ: -0.78,
    maxZ: 0.08,
    tag: 'furniture'
  });

  // 5. Upper Wall Cabinets, Open Shelves & UV-Normalized Tile Backsplash
  const upperGroup = new THREE.Group();
  const westUpper = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.88, 1.24), cabinetMat), true, true);
  westUpper.position.set(-5.61, 1.94, -4.16);
  upperGroup.add(westUpper);

  const nwUpper = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.88, 0.36), cabinetMat), true, true);
  nwUpper.position.set(-5.50, 1.94, -4.61);
  upperGroup.add(nwUpper);

  const shelfGeo = new THREE.BoxGeometry(0.42, 0.028, 0.24);
  const shelfPlateGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.018, 12);
  for (const sy of [1.48, 1.84]) {
    const shelf = setShadowFlags(new THREE.Mesh(shelfGeo, oakMat), true, true);
    shelf.position.set(-3.66, sy, -4.66);
    upperGroup.add(shelf);
    for (let p = 0; p < 3; p += 1) {
      const plate = setShadowFlags(new THREE.Mesh(shelfPlateGeo, creamMat), false, true);
      plate.position.set(-3.72, sy + 0.022 + p * 0.02, -4.66);
      upperGroup.add(plate);
    }
  }

  // UV-scaled backsplash tile panels (uniform square tiles, castShadow = false)
  const splashPanels = [
    { w: 2.24, h: 0.14, d: 0.015, x: -4.67, y: 0.98, z: -4.79 },
    { w: 0.015, h: 0.14, d: 2.00, x: -5.79, y: 0.98, z: -2.50 },
    { w: 0.015, h: 0.76, d: 1.05, x: -5.79, y: 1.29, z: -1.22 }
  ];
  for (const sp of splashPanels) {
    const geo = scaleBoxUVs(new THREE.BoxGeometry(sp.w, sp.h, sp.d), sp.w, sp.h, sp.d, 0.72);
    const panel = setShadowFlags(new THREE.Mesh(geo, tileMat), false, true);
    panel.position.set(sp.x, sp.y, sp.z);
    upperGroup.add(panel);
  }
  rootGroup.add(upperGroup);

  // 6. East Dining Zone: Oak Table + 4 Aligned Place Settings + 4 Shared Chairs
  const diningGroup = new THREE.Group();
  diningGroup.name = 'dining_set';

  const tableCenterX = -1.62;
  const tableCenterZ = -2.72;
  const tableTop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 1.30), oakMat), true, true);
  tableTop.position.set(tableCenterX, 0.74, tableCenterZ);
  diningGroup.add(tableTop);

  const tableApron = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 1.18), oakMat), true, true);
  tableApron.position.set(tableCenterX, 0.685, tableCenterZ);
  diningGroup.add(tableApron);

  const tLegGeo = new THREE.CylinderGeometry(0.026, 0.018, 0.72, 10);
  for (const lx of [-1.97, -1.27]) {
    for (const lz of [-3.30, -2.14]) {
      const leg = setShadowFlags(new THREE.Mesh(tLegGeo, oakMat), true, true);
      leg.position.set(lx, 0.36, lz);
      diningGroup.add(leg);
    }
  }

  // Table runner & centerpiece vase
  const runner = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.005, 1.16), linenMat), false, true);
  runner.position.set(tableCenterX, 0.7625, tableCenterZ);
  diningGroup.add(runner);

  const centerVase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 14), creamMat), false, true);
  centerVase.position.set(tableCenterX, 0.875, tableCenterZ);
  diningGroup.add(centerVase);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c7758, roughness: 0.75 });
  const stemGeo = new THREE.CylinderGeometry(0.004, 0.005, 0.24, 6);
  for (let s = 0; s < 5; s += 1) {
    const a = (s / 5) * Math.PI * 2;
    const stem = setShadowFlags(new THREE.Mesh(stemGeo, stemMat), false, false);
    stem.position.set(tableCenterX + Math.cos(a) * 0.03, 1.03, tableCenterZ + Math.sin(a) * 0.03);
    stem.rotation.set(Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24);
    diningGroup.add(stem);
  }

  // 4 Crisp Aligned Place Settings (shared geometries/materials, castShadow = false)
  const placematGeo = new THREE.BoxGeometry(0.25, 0.004, 0.36);
  const plateGeo = new THREE.CylinderGeometry(0.105, 0.09, 0.012, 16);
  const napkinGeo = new THREE.BoxGeometry(0.09, 0.009, 0.16);
  const forkGeo = new THREE.BoxGeometry(0.13, 0.004, 0.012);
  const tumblerGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.085, 12);

  for (const [px, facingSign] of [
    [-1.87, +1],
    [-1.37, -1]
  ]) {
    for (const pz of [-3.02, -2.42]) {
      const setting = new THREE.Group();
      setting.position.set(px, 0.761, pz);
      setting.rotation.y = facingSign > 0 ? 0 : Math.PI;

      const mat = setShadowFlags(new THREE.Mesh(placematGeo, linenMat), false, true);
      mat.position.y = 0.002;
      setting.add(mat);

      const plate = setShadowFlags(new THREE.Mesh(plateGeo, creamMat), false, true);
      plate.position.set(0, 0.010, 0);
      setting.add(plate);

      const napkin = setShadowFlags(new THREE.Mesh(napkinGeo, sageNapkinMat), false, true);
      napkin.position.set(0, 0.019, 0);
      setting.add(napkin);

      const fork = setShadowFlags(new THREE.Mesh(forkGeo, chromeMat), false, true);
      fork.position.set(0, 0.006, -0.135);
      setting.add(fork);

      const knife = setShadowFlags(new THREE.Mesh(forkGeo, chromeMat), false, true);
      knife.position.set(0, 0.006, 0.135);
      setting.add(knife);

      const tumbler = setShadowFlags(new THREE.Mesh(tumblerGeo, glassMat), false, false);
      tumbler.position.set(0.075, 0.046, 0.12);
      setting.add(tumbler);

      diningGroup.add(setting);
    }
  }

  // 4 Tailored Dining Chairs (shared geometries/materials)
  const chairSeatMat = new THREE.MeshStandardMaterial({ color: 0xc2b5a3, roughness: 0.82 });
  const chairSeatGeo = new THREE.BoxGeometry(0.38, 0.05, 0.36);
  const chairBackGeo = new THREE.BoxGeometry(0.38, 0.36, 0.045);
  const chLegGeo = new THREE.CylinderGeometry(0.016, 0.012, 0.44, 8);

  function makeDiningChair(x, z, facingSign) {
    const ch = new THREE.Group();
    ch.position.set(x, 0, z);
    ch.rotation.y = facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;

    const seat = setShadowFlags(new THREE.Mesh(chairSeatGeo, chairSeatMat), true, true);
    seat.position.y = 0.45;
    ch.add(seat);

    const back = setShadowFlags(new THREE.Mesh(chairBackGeo, oakMat), true, true);
    back.position.set(0, 0.67, -0.17);
    back.rotation.x = -0.08;
    ch.add(back);

    for (const lx of [-0.15, 0.15]) {
      for (const lz of [-0.14, 0.14]) {
        const leg = setShadowFlags(new THREE.Mesh(chLegGeo, oakMat), true, true);
        leg.position.set(lx, 0.22, lz);
        ch.add(leg);
      }
    }
    return ch;
  }

  for (const cz of [-3.02, -2.42]) {
    diningGroup.add(makeDiningChair(-2.14, cz, +1));
    diningGroup.add(makeDiningChair(-1.10, cz, -1));
  }

  rootGroup.add(diningGroup);

  registry.addCollider({
    id: 'col_kitchen_dining_table',
    minX: -2.05,
    maxX: -1.19,
    minY: 0,
    maxY: 0.80,
    minZ: -3.38,
    maxZ: -2.06,
    tag: 'furniture'
  });
  registry.addCollider({
    id: 'col_kitchen_chairs_west',
    minX: -2.34,
    maxX: -1.94,
    minY: 0,
    maxY: 0.86,
    minZ: -3.25,
    maxZ: -2.19,
    tag: 'furniture'
  });
  registry.addCollider({
    id: 'col_kitchen_chairs_east',
    minX: -1.30,
    maxX: -0.90,
    minY: 0,
    maxY: 0.86,
    minZ: -3.25,
    maxZ: -2.19,
    tag: 'furniture'
  });

  // 7. Sculptural Dining Pendant Light (id: 'lamp_kitchen')
  const pendantGroup = new THREE.Group();
  pendantGroup.name = 'lamp_kitchen';
  pendantGroup.position.set(tableCenterX, 0, tableCenterZ);

  const canopy = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 14), brassMat), false, false);
  canopy.position.y = 2.985;
  pendantGroup.add(canopy);

  const cord = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.84, 8), ironMat), false, false);
  cord.position.y = 2.55;
  pendantGroup.add(cord);

  const shadeOuter = setShadowFlags(
    new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.16, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.28, metalness: 0.78, side: THREE.DoubleSide })
    ),
    false,
    false
  );
  shadeOuter.position.y = 2.06;
  pendantGroup.add(shadeOuter);

  const shadeDiffuser = setShadowFlags(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfff3d8,
        emissive: new THREE.Color(0xffd28d),
        emissiveIntensity: 1.7,
        roughness: 0.3
      })
    ),
    false,
    false
  );
  shadeDiffuser.position.y = 2.00;
  pendantGroup.add(shadeDiffuser);

  const kitchenLight = new THREE.PointLight(0xffd296, 2.3, 8.8, 1.5);
  kitchenLight.position.set(0, 1.92, 0);
  pendantGroup.add(kitchenLight);

  rootGroup.add(pendantGroup);

  registry.registerLight({
    id: 'lamp_kitchen',
    light: kitchenLight,
    group: 'interior',
    roomId: 'kitchen_dining',
    baseIntensity: 2.3,
    emissiveMeshes: [shadeDiffuser],
    emissiveOn: 1.7,
    initialOn: true
  });
  registry.addInteractable({
    id: 'lamp_kitchen',
    mesh: pendantGroup,
    label: 'Dining Pendant Lamp',
    type: 'lamp',
    state: { on: true },
    onInteract: (entry) => {
      entry.state.on = registry.toggleLight('lamp_kitchen');
    }
  });

  // 8. Curtains flanking win_dining_back (X: [-1.6, -0.3], Z = -4.73), non-colliding
  const curtainGroup = new THREE.Group();
  const rod = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.66, 8), brassMat), false, true);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-0.95, 2.38, -4.72);
  curtainGroup.add(rod);

  const pleatGeo = new THREE.CylinderGeometry(0.028, 0.032, 1.95, 8);
  for (const side of [-1, 1]) {
    for (let p = 0; p < 3; p += 1) {
      const pleat = setShadowFlags(new THREE.Mesh(pleatGeo, linenMat), false, true);
      pleat.position.set(-0.95 + side * (0.72 + p * 0.048), 1.38, -4.70 + (p % 2) * 0.01);
      curtainGroup.add(pleat);
    }
  }
  rootGroup.add(curtainGroup);

  scene.add(rootGroup);
  return { rootGroup };
}
