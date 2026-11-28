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
        roughness: fallbackOpts.roughness ?? 0.7,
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
        roughness: fallbackOpts.roughness ?? 0.7,
        metalness: fallbackOpts.metalness ?? 0.0
      });
    }
  }
  return new THREE.MeshStandardMaterial({
    color: fallbackOpts.color ?? fallbackOpts.forceColor ?? 0xb8966e,
    roughness: fallbackOpts.roughness ?? 0.7,
    metalness: fallbackOpts.metalness ?? 0.0
  });
}

function setShadowFlags(mesh, cast, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function createBotanicalTexture(accent = '#4a6b52') {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f5efe3';
  ctx.fillRect(0, 0, 192, 256);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(96, 226);
  ctx.quadraticCurveTo(92, 130, 102, 42);
  ctx.stroke();

  ctx.fillStyle = accent;
  for (let i = 0; i < 6; i += 1) {
    const y = 65 + i * 26;
    const dir = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.ellipse(96 + dir * 24, y, 22, 10, dir * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFramedPrint(width, height, frameMat, frameGeo, planeGeo, accent) {
  const group = new THREE.Group();
  const frame = setShadowFlags(new THREE.Mesh(frameGeo, frameMat), false, true);
  group.add(frame);
  const tex = createBotanicalTexture(accent);
  const print = setShadowFlags(
    new THREE.Mesh(
      planeGeo,
      new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0xf4eee2, roughness: 0.75 })
    ),
    false,
    true
  );
  print.position.z = 0.017;
  group.add(print);
  return group;
}

export function buildBedroom(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'bedroom_furniture';

  const oakMat = resolveMat(textures, 'oakWood', { color: 0xb98d5c, roughness: 0.52 });
  const walnutMat = resolveMat(textures, 'walnutWood', { color: 0x5c3c26, roughness: 0.48 });
  const rugMat = resolveMat(textures, 'fabricRug', { color: 0xd1c4b2, roughness: 0.94 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.28, metalness: 0.85 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.84 });
  const duvetMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd2, roughness: 0.88 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xc26a4a, roughness: 0.86 });
  const sageMat = new THREE.MeshStandardMaterial({ color: 0x6f876f, roughness: 0.84 });
  const headboardMat = new THREE.MeshStandardMaterial({ color: 0x8f8273, roughness: 0.86 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.42 });

  // 1. Woven Bedroom Area Rug under bed (non-colliding, receiveShadow only)
  const rug = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.012, 2.34), rugMat), false, true);
  rug.position.set(4.48, 0.006, 2.91);
  rootGroup.add(rug);

  // 2. Queen Platform Bed along East Wall (X: [3.78, 5.78], Z: [2.10, 3.72])
  const bedGroup = new THREE.Group();
  bedGroup.name = 'queen_bed';

  const bedFrame = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.20, 1.62), oakMat), true, true);
  bedFrame.position.set(4.78, 0.18, 2.91);
  bedGroup.add(bedFrame);

  const bedLegGeo = new THREE.CylinderGeometry(0.025, 0.018, 0.10, 8);
  for (const lx of [3.86, 5.66]) {
    for (const lz of [2.18, 3.64]) {
      const leg = setShadowFlags(new THREE.Mesh(bedLegGeo, oakMat), true, true);
      leg.position.set(lx, 0.05, lz);
      bedGroup.add(leg);
    }
  }

  const headboardFrame = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.16, 1.68), oakMat), true, true);
  headboardFrame.position.set(5.725, 0.58, 2.91);
  bedGroup.add(headboardFrame);

  const headboardPanel = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 1.56), headboardMat), true, true);
  headboardPanel.position.set(5.65, 0.74, 2.91);
  bedGroup.add(headboardPanel);

  const mattress = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.22, 1.52), linenMat), true, true);
  mattress.position.set(4.74, 0.39, 2.91);
  bedGroup.add(mattress);

  const duvet = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 1.58), duvetMat), false, true);
  duvet.position.set(4.50, 0.47, 2.91);
  bedGroup.add(duvet);

  const throwBlanket = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.155, 1.61), terracottaMat), false, true);
  throwBlanket.position.set(4.05, 0.482, 2.91);
  bedGroup.add(throwBlanket);

  const pillowGeo = new THREE.BoxGeometry(0.36, 0.12, 0.62);
  const shamGeo = new THREE.BoxGeometry(0.22, 0.16, 0.48);
  for (const pz of [2.52, 3.30]) {
    const pillow = setShadowFlags(new THREE.Mesh(pillowGeo, linenMat), false, true);
    pillow.position.set(5.40, 0.55, pz);
    pillow.rotation.z = 0.18;
    bedGroup.add(pillow);

    const sham = setShadowFlags(new THREE.Mesh(shamGeo, sageMat), false, true);
    sham.position.set(5.24, 0.57, pz);
    sham.rotation.z = 0.36;
    bedGroup.add(sham);
  }

  rootGroup.add(bedGroup);
  registry.addCollider({
    id: 'col_bedroom_bed',
    minX: 3.78,
    maxX: 5.79,
    minY: 0,
    maxY: 1.18,
    minZ: 2.08,
    maxZ: 3.74,
    tag: 'furniture'
  });

  // 3. Dual Nightstands + Interactive Matched Bedside Lamps (id: 'lamp_bedroom')
  const lampsGroup = new THREE.Group();
  lampsGroup.name = 'lamp_bedroom';

  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xf7efe1,
    emissive: new THREE.Color(0xffc876),
    emissiveIntensity: 1.45,
    roughness: 0.75,
    side: THREE.DoubleSide
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: new THREE.Color(0xffdf99),
    emissiveIntensity: 1.8,
    roughness: 0.3
  });
  const emissiveMeshes = [];

  // Shared nightstand & lamp geometries
  const standBodyGeo = new THREE.BoxGeometry(0.44, 0.44, 0.46);
  const standDrawerGeo = new THREE.BoxGeometry(0.02, 0.17, 0.40);
  const standKnobGeo = new THREE.SphereGeometry(0.013, 8, 8);
  const standLegGeo = new THREE.CylinderGeometry(0.015, 0.011, 0.12, 8);
  const lampBaseGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.18, 14);
  const lampNeckGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.08, 8);
  const lampShadeGeo = new THREE.CylinderGeometry(0.11, 0.145, 0.20, 18, 1, true);
  const lampBulbGeo = new THREE.SphereGeometry(0.032, 8, 8);

  for (const [idx, nz] of [1.78, 4.04].entries()) {
    const stand = new THREE.Group();
    stand.position.set(5.55, 0, nz);

    const body = setShadowFlags(new THREE.Mesh(standBodyGeo, oakMat), true, true);
    body.position.y = 0.34;
    stand.add(body);

    for (const dy of [0.24, 0.44]) {
      const drawer = setShadowFlags(new THREE.Mesh(standDrawerGeo, oakMat), false, true);
      drawer.position.set(-0.225, dy, 0);
      stand.add(drawer);
      const knob = setShadowFlags(new THREE.Mesh(standKnobGeo, brassMat), false, true);
      knob.position.set(-0.24, dy, 0);
      stand.add(knob);
    }

    for (const lx of [-0.17, 0.17]) {
      for (const lz of [-0.18, 0.18]) {
        const leg = setShadowFlags(new THREE.Mesh(standLegGeo, oakMat), true, true);
        leg.position.set(lx, 0.06, lz);
        stand.add(leg);
      }
    }

    if (idx === 1) {
      const book = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.24), sageMat), false, true);
      book.position.set(-0.04, 0.575, -0.10);
      book.rotation.y = 0.25;
      stand.add(book);
    }

    rootGroup.add(stand);

    const lamp = new THREE.Group();
    lamp.position.set(5.56, 0.56, nz);

    const base = setShadowFlags(new THREE.Mesh(lampBaseGeo, ceramicMat), false, true);
    base.position.y = 0.09;
    lamp.add(base);

    const neck = setShadowFlags(new THREE.Mesh(lampNeckGeo, brassMat), false, false);
    neck.position.y = 0.22;
    lamp.add(neck);

    const shade = setShadowFlags(new THREE.Mesh(lampShadeGeo, lampShadeMat), false, false);
    shade.position.y = 0.32;
    lamp.add(shade);

    const bulb = setShadowFlags(new THREE.Mesh(lampBulbGeo, bulbMat), false, false);
    bulb.position.y = 0.30;
    lamp.add(bulb);

    emissiveMeshes.push(shade, bulb);
    lampsGroup.add(lamp);
  }

  const bedroomLight = new THREE.PointLight(0xffcb88, 2.1, 8.2, 1.55);
  bedroomLight.position.set(5.05, 1.32, 2.91);
  lampsGroup.add(bedroomLight);

  rootGroup.add(lampsGroup);
  registry.registerLight({
    id: 'lamp_bedroom',
    light: bedroomLight,
    group: 'interior',
    roomId: 'bedroom',
    baseIntensity: 2.1,
    emissiveMeshes,
    emissiveOn: 1.5,
    initialOn: true
  });
  registry.addInteractable({
    id: 'lamp_bedroom',
    mesh: lampsGroup,
    label: 'Bedside Lamps',
    type: 'lamp',
    state: { on: true },
    onInteract: (entry) => {
      entry.state.on = registry.toggleLight('lamp_bedroom');
    }
  });

  registry.addCollider({
    id: 'col_bedroom_nightstand_n',
    minX: 5.33,
    maxX: 5.79,
    minY: 0,
    maxY: 0.98,
    minZ: 1.55,
    maxZ: 2.02,
    tag: 'furniture'
  });
  registry.addCollider({
    id: 'col_bedroom_nightstand_s',
    minX: 5.33,
    maxX: 5.79,
    minY: 0,
    maxY: 0.98,
    minZ: 3.80,
    maxZ: 4.27,
    tag: 'furniture'
  });

  // 4. Wardrobe & Dresser Combo along West Wall (z > 0.4 -> X: [2.09, 2.62], Z: [0.55, 2.30])
  const storageGroup = new THREE.Group();
  storageGroup.name = 'wardrobe_dresser';

  const wardrobe = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.52, 2.12, 0.88), oakMat), true, true);
  wardrobe.position.set(2.35, 1.07, 1.00);
  storageGroup.add(wardrobe);

  const wDoorGeo = new THREE.BoxGeometry(0.024, 1.98, 0.41);
  const wPullGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.22, 8);
  for (const dz of [0.79, 1.21]) {
    const wDoor = setShadowFlags(new THREE.Mesh(wDoorGeo, oakMat), false, true);
    wDoor.position.set(2.615, 1.09, dz);
    storageGroup.add(wDoor);
    const wPull = setShadowFlags(new THREE.Mesh(wPullGeo, brassMat), false, true);
    wPull.position.set(2.635, 1.12, dz + (dz < 1.0 ? 0.14 : -0.14));
    storageGroup.add(wPull);
  }

  const dresser = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.84, 0.84), oakMat), true, true);
  dresser.position.set(2.34, 0.44, 1.88);
  storageGroup.add(dresser);

  const dFaceGeo = new THREE.BoxGeometry(0.022, 0.20, 0.78);
  const dPullGeo = new THREE.SphereGeometry(0.014, 8, 8);
  for (let r = 0; r < 3; r += 1) {
    const dy = 0.20 + r * 0.24;
    const dFace = setShadowFlags(new THREE.Mesh(dFaceGeo, oakMat), false, true);
    dFace.position.set(2.595, dy, 1.88);
    storageGroup.add(dFace);
    for (const pz of [1.70, 2.06]) {
      const pull = setShadowFlags(new THREE.Mesh(dPullGeo, brassMat), false, true);
      pull.position.set(2.615, dy, pz);
      storageGroup.add(pull);
    }
  }

  const mirrorFrame = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.74, 0.56), brassMat), false, true);
  mirrorFrame.position.set(2.12, 1.38, 1.88);
  storageGroup.add(mirrorFrame);
  const mirrorGlass = setShadowFlags(
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.50, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xdbe2e6, roughness: 0.06, metalness: 0.92 })
    ),
    false,
    false
  );
  mirrorGlass.rotation.y = Math.PI / 2;
  mirrorGlass.position.set(2.138, 1.38, 1.88);
  storageGroup.add(mirrorGlass);

  const dresserTray = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.02, 0.28), ceramicMat), false, true);
  dresserTray.position.set(2.38, 0.87, 1.88);
  storageGroup.add(dresserTray);

  rootGroup.add(storageGroup);
  registry.addCollider({
    id: 'col_bedroom_wardrobe',
    minX: 2.08,
    maxX: 2.62,
    minY: 0,
    maxY: 2.15,
    minZ: 0.55,
    maxZ: 2.30,
    tag: 'furniture'
  });

  // 5. Cozy Reading Chair & Small Round Side Table near front window
  const readingChair = new THREE.Group();
  readingChair.position.set(2.46, 0, 4.30);
  readingChair.rotation.y = 2.45;

  const rFabric = new THREE.MeshStandardMaterial({ color: 0xd6cbb8, roughness: 0.86 });
  const rSeat = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.56), rFabric), true, true);
  rSeat.position.y = 0.34;
  readingChair.add(rSeat);

  const rBack = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.11), rFabric), true, true);
  rBack.position.set(0, 0.58, -0.22);
  rBack.rotation.x = -0.14;
  readingChair.add(rBack);

  const rArmGeo = new THREE.BoxGeometry(0.08, 0.22, 0.52);
  for (const sx of [-0.24, 0.24]) {
    const rArm = setShadowFlags(new THREE.Mesh(rArmGeo, rFabric), true, true);
    rArm.position.set(sx, 0.46, -0.02);
    readingChair.add(rArm);
  }
  const rLegGeo = new THREE.CylinderGeometry(0.018, 0.012, 0.26, 8);
  for (const lx of [-0.21, 0.21]) {
    for (const lz of [-0.20, 0.20]) {
      const leg = setShadowFlags(new THREE.Mesh(rLegGeo, oakMat), true, true);
      leg.position.set(lx, 0.13, lz);
      readingChair.add(leg);
    }
  }
  const rPillow = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.21, 0.09), terracottaMat), false, true);
  rPillow.position.set(0, 0.51, -0.11);
  rPillow.rotation.x = -0.22;
  readingChair.add(rPillow);

  rootGroup.add(readingChair);
  registry.addCollider({
    id: 'col_bedroom_reading_chair',
    minX: 2.13,
    maxX: 2.79,
    minY: 0,
    maxY: 0.86,
    minZ: 3.96,
    maxZ: 4.64,
    tag: 'furniture'
  });

  // Small round side table at (2.40, 0, 3.55)
  const sideTable = new THREE.Group();
  sideTable.position.set(2.40, 0, 3.55);
  const stTop = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 18), oakMat), true, true);
  stTop.position.y = 0.54;
  sideTable.add(stTop);
  const stStem = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.52, 10), walnutMat), true, true);
  stStem.position.y = 0.27;
  sideTable.add(stStem);
  const stBase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.025, 14), walnutMat), true, true);
  stBase.position.y = 0.0125;
  sideTable.add(stBase);

  const cup = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.075, 10), ceramicMat), false, true);
  cup.position.set(0.05, 0.59, 0.04);
  sideTable.add(cup);
  const sideBook = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.21), sageMat), false, true);
  sideBook.position.set(-0.04, 0.567, -0.04);
  sideBook.rotation.y = 0.4;
  sideTable.add(sideBook);

  rootGroup.add(sideTable);
  registry.addCollider({
    id: 'col_bedroom_side_table',
    minX: 2.21,
    maxX: 2.59,
    minY: 0,
    maxY: 0.62,
    minZ: 3.36,
    maxZ: 3.74,
    tag: 'furniture'
  });

  // 6. Potted Snake Plant in North-East Corner (5.42, 0, -0.92)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(5.42, 0, -0.92);

  const pot = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.30, 14), ceramicMat), true, true);
  pot.position.y = 0.17;
  plantGroup.add(pot);

  const soil = setShadowFlags(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.135, 12),
      new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.95 })
    ),
    false,
    true
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.315;
  plantGroup.add(soil);

  const bladeMatA = new THREE.MeshStandardMaterial({ color: 0x457342, roughness: 0.58 });
  const bladeMatB = new THREE.MeshStandardMaterial({ color: 0x628c56, roughness: 0.58 });
  const bladeGeo = new THREE.ConeGeometry(0.032, 1, 4);
  bladeGeo.scale(1.2, 1.0, 0.25);
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const r = 0.04 + (i % 3) * 0.026;
    const h = 0.46 + (i % 4) * 0.09;
    const blade = setShadowFlags(new THREE.Mesh(bladeGeo, i % 2 === 0 ? bladeMatA : bladeMatB), false, true);
    blade.scale.y = h;
    blade.position.set(Math.cos(a) * r, 0.30 + h * 0.46, Math.sin(a) * r);
    blade.rotation.set(Math.sin(a) * 0.14, -a, -Math.cos(a) * 0.14);
    plantGroup.add(blade);
  }

  rootGroup.add(plantGroup);
  registry.addCollider({
    id: 'col_bedroom_plant',
    minX: 5.20,
    maxX: 5.64,
    minY: 0,
    maxY: 1.02,
    minZ: -1.14,
    maxZ: -0.70,
    tag: 'furniture'
  });

  // 7. Framed Artwork above Headboard + Window Curtains (non-colliding, castShadow = false)
  const artFrameGeo = new THREE.BoxGeometry(0.50, 0.64, 0.03);
  const artPlaneGeo = new THREE.PlaneGeometry(0.43, 0.57);
  for (const [idx, az] of [2.56, 3.26].entries()) {
    const art = createFramedPrint(0.50, 0.64, oakMat, artFrameGeo, artPlaneGeo, idx === 0 ? '#496e54' : '#b36544');
    art.rotation.y = -Math.PI / 2;
    art.position.set(5.78, 1.72, az);
    rootGroup.add(art);
  }

  const curtainMat = new THREE.MeshStandardMaterial({ color: 0xefe9de, roughness: 0.9 });
  const sharedPleatGeo = new THREE.CylinderGeometry(0.03, 0.034, 2.0, 8);
  function addCurtains(x, z, width, rotY) {
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    cg.rotation.y = rotY;
    const rod = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, width + 0.38, 8), brassMat), false, true);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = 2.38;
    cg.add(rod);
    for (const side of [-1, 1]) {
      for (let p = 0; p < 3; p += 1) {
        const pleat = setShadowFlags(new THREE.Mesh(sharedPleatGeo, curtainMat), false, true);
        pleat.position.set(side * (width * 0.5 + 0.06 + p * 0.048), 1.38, 0.02 + (p % 2) * 0.01);
        cg.add(pleat);
      }
    }
    rootGroup.add(cg);
  }

  addCurtains(5.72, 1.10, 1.8, -Math.PI / 2);
  addCurtains(4.00, 4.72, 2.0, Math.PI);

  scene.add(rootGroup);
  return { rootGroup };
}
