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

function setGroupShadows(group, cast = true, receive = true) {
  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function createArtTexture(palette = ['#d99b66', '#2e4a5b', '#f2e4ce', '#b85c38']) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = palette[2];
  ctx.fillRect(0, 0, 256, 192);

  const grad = ctx.createLinearGradient(0, 0, 0, 140);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(1, palette[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 140);

  ctx.fillStyle = palette[3];
  ctx.beginPath();
  ctx.arc(176, 62, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette[1];
  ctx.beginPath();
  ctx.moveTo(0, 150);
  ctx.quadraticCurveTo(64, 96, 128, 128);
  ctx.quadraticCurveTo(192, 155, 256, 114);
  ctx.lineTo(256, 192);
  ctx.lineTo(0, 192);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurtainPair(width, minY, maxY, fabricMat, brassMat, sharedFinialGeo) {
  const group = new THREE.Group();
  const h = maxY - minY;
  const rodY = maxY + 0.05;
  const rodW = width + 0.42;

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, rodW, 10), brassMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, rodY, 0);
  group.add(rod);

  const pleatGeo = new THREE.CylinderGeometry(0.032, 0.038, h, 8);
  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(sharedFinialGeo, brassMat);
    finial.position.set(side * (rodW * 0.5 + 0.02), rodY, 0);
    group.add(finial);

    const panelCenterX = side * (width * 0.5 + 0.06);
    const panelGroup = new THREE.Group();
    panelGroup.position.set(panelCenterX, minY + h * 0.5, 0.02);
    for (let i = 0; i < 4; i += 1) {
      const pleat = new THREE.Mesh(pleatGeo, fabricMat);
      pleat.position.x = (i - 1.5) * 0.052;
      pleat.position.z = (i % 2) * 0.012;
      panelGroup.add(pleat);
    }
    group.add(panelGroup);
  }
  setGroupShadows(group, false, true);
  return group;
}

function buildFramedArt(width, height, frameMat, matBoardMat, artPalette) {
  const group = new THREE.Group();
  const frameDepth = 0.035;
  const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(width, height, frameDepth), frameMat);
  group.add(frameOuter);

  const matBoard = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, height - 0.06, 0.01), matBoardMat);
  matBoard.position.z = frameDepth * 0.5 - 0.004;
  group.add(matBoard);

  const tex = createArtTexture(artPalette);
  const canvasMat = new THREE.MeshStandardMaterial({
    map: tex,
    color: tex ? 0xffffff : artPalette[0],
    roughness: 0.72
  });
  const painting = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.14, height - 0.14), canvasMat);
  painting.position.z = frameDepth * 0.5 + 0.002;
  group.add(painting);
  setGroupShadows(group, false, true);
  return group;
}

export function buildLivingRoom(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'living_room_furniture';

  const stoneMat = resolveMat(textures, 'stoneHearth', { color: 0x7b756d, roughness: 0.88 });
  const oakMat = resolveMat(textures, 'oakWood', { color: 0xb98d5d, roughness: 0.55 });
  const walnutMat = resolveMat(textures, 'walnutWood', { color: 0x5c3c26, roughness: 0.48 });
  const sofaMat = resolveMat(textures, 'fabricSofa', { color: 0xd6cbbd, roughness: 0.86 });
  const rugMat = resolveMat(textures, 'fabricRug', { color: 0xc5b299, roughness: 0.94 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.28, metalness: 0.86 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x262629, roughness: 0.55, metalness: 0.7 });
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: 0.9 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2ebe0, roughness: 0.7 });
  const matBoardMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.85 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xc46949, roughness: 0.82 });
  const sageMat = new THREE.MeshStandardMaterial({ color: 0x6f876f, roughness: 0.82 });
  const ochreMat = new THREE.MeshStandardMaterial({ color: 0xd4a147, roughness: 0.8 });

  // 1. Stone Fireplace Hearth, Recessed Firebox, Oak Mantel & Animated Fire
  const fireplaceGroup = new THREE.Group();
  fireplaceGroup.name = 'fireplace';

  const hearth = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 1.60), stoneMat), true, true);
  hearth.position.set(-5.415, 0.07, 2.45);
  fireplaceGroup.add(hearth);

  const colGeo = new THREE.BoxGeometry(0.56, 0.94, 0.34);
  for (const cz of [1.98, 2.92]) {
    const col = setShadowFlags(new THREE.Mesh(colGeo, stoneMat), true, true);
    col.position.set(-5.51, 0.61, cz);
    fireplaceGroup.add(col);
  }

  const sootMat = new THREE.MeshStandardMaterial({ color: 0x231d1b, roughness: 0.95 });
  const fireboxBack = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.94, 0.62), sootMat), false, true);
  fireboxBack.position.set(-5.72, 0.61, 2.45);
  fireplaceGroup.add(fireboxBack);

  const chimneyBreast = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.92, 1.28), stoneMat), true, true);
  chimneyBreast.position.set(-5.515, 2.04, 2.45);
  fireplaceGroup.add(chimneyBreast);

  const mantel = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.10, 1.44), oakMat), true, true);
  mantel.position.set(-5.455, 1.13, 2.45);
  fireplaceGroup.add(mantel);

  // Mantel detail props (castShadow = false for tiny props)
  const holderGeo = new THREE.CylinderGeometry(0.025, 0.04, 0.12, 10);
  const candleGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.14, 8);
  for (const dz of [-0.50, 0.50]) {
    const holder = setShadowFlags(new THREE.Mesh(holderGeo, brassMat), false, true);
    holder.position.set(-5.25, 1.24, 2.45 + dz);
    fireplaceGroup.add(holder);
    const candle = setShadowFlags(new THREE.Mesh(candleGeo, creamMat), false, true);
    candle.position.set(-5.25, 1.37, 2.45 + dz);
    fireplaceGroup.add(candle);
  }
  const mantelVase = setShadowFlags(
    new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.055, 0.0),
          new THREE.Vector2(0.072, 0.09),
          new THREE.Vector2(0.036, 0.18),
          new THREE.Vector2(0.044, 0.22)
        ],
        14
      ),
      sageMat
    ),
    false,
    true
  );
  mantelVase.position.set(-5.24, 1.18, 2.16);
  fireplaceGroup.add(mantelVase);

  const mantelArt = buildFramedArt(0.66, 0.52, walnutMat, matBoardMat, ['#e6aa68', '#3c5364', '#f2e8dc', '#c45e3e']);
  mantelArt.rotation.y = Math.PI / 2;
  mantelArt.rotation.z = -0.04;
  mantelArt.position.set(-5.22, 1.54, 2.52);
  fireplaceGroup.add(mantelArt);

  // Grate, logs & warm ember bed inside firebox
  const grate = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.46), ironMat), false, true);
  grate.position.set(-5.46, 0.19, 2.45);
  fireplaceGroup.add(grate);

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x3b281e, roughness: 0.92 });
  const baseLogGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.35, 10);
  const logSpecs = [
    { pos: [-5.46, 0.24, 2.36], rotX: 0.1, rotY: 0.15, scaleY: 1.02 },
    { pos: [-5.46, 0.24, 2.54], rotX: -0.1, rotY: -0.1, scaleY: 0.96 },
    { pos: [-5.44, 0.30, 2.45], rotX: 0.35, rotY: 0.2, scaleY: 0.91 }
  ];
  for (const spec of logSpecs) {
    const log = setShadowFlags(new THREE.Mesh(baseLogGeo, barkMat), true, true);
    log.position.set(...spec.pos);
    log.rotation.set(Math.PI / 2 + spec.rotX, spec.rotY, 0);
    log.scale.y = spec.scaleY;
    fireplaceGroup.add(log);
  }

  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x2e0f07,
    emissive: new THREE.Color(0xff520a),
    emissiveIntensity: 2.1,
    roughness: 0.85
  });
  const emberBed = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.042, 0.42), emberMat), false, false);
  emberBed.position.set(-5.46, 0.16, 2.45);
  fireplaceGroup.add(emberBed);

  // Glowing coal chunks atop ember bed for richer fire warmth
  const coalGeo = new THREE.DodecahedronGeometry(0.026, 0);
  const coalOffsets = [
    [-0.04, -0.10],
    [0.03, -0.05],
    [-0.02, 0.02],
    [0.04, 0.08],
    [-0.05, 0.12]
  ];
  const emberMeshes = [emberBed];
  for (const [cx, cz] of coalOffsets) {
    const coal = setShadowFlags(new THREE.Mesh(coalGeo, emberMat), false, false);
    coal.position.set(-5.46 + cx, 0.185, 2.45 + cz);
    coal.scale.set(1.2, 0.65, 1.1);
    fireplaceGroup.add(coal);
    emberMeshes.push(coal);
  }

  // Sculpted flickering flame meshes (shared cone geometry)
  const flameGeo = new THREE.ConeGeometry(1, 1, 9);
  const flameSpecs = [
    { x: -5.47, z: 2.45, r: 0.068, h: 0.28, color: 0xff8c24, phase: 0.0 },
    { x: -5.44, z: 2.37, r: 0.048, h: 0.21, color: 0xffb347, phase: 1.7 },
    { x: -5.45, z: 2.53, r: 0.052, h: 0.22, color: 0xff6e1a, phase: 3.1 },
    { x: -5.43, z: 2.45, r: 0.036, h: 0.16, color: 0xffe082, phase: 4.4 }
  ];
  const flames = [];
  for (const fs of flameSpecs) {
    const fMat = new THREE.MeshStandardMaterial({
      color: fs.color,
      emissive: new THREE.Color(fs.color),
      emissiveIntensity: 2.5,
      transparent: true,
      opacity: 0.9,
      roughness: 0.35
    });
    const flame = setShadowFlags(new THREE.Mesh(flameGeo, fMat), false, false);
    flame.position.set(fs.x, 0.24 + fs.h * 0.45, fs.z);
    flame.userData.baseY = flame.position.y;
    flame.userData.baseR = fs.r;
    flame.userData.baseH = fs.h;
    flame.userData.phase = fs.phase;
    flame.scale.set(fs.r, fs.h, fs.r);
    fireplaceGroup.add(flame);
    flames.push(flame);
  }

  const fireLight = new THREE.PointLight(0xff9444, 2.7, 8.8, 1.5);
  fireLight.position.set(-5.08, 0.62, 2.45);
  fireplaceGroup.add(fireLight);

  rootGroup.add(fireplaceGroup);

  registry.registerLight({
    id: 'lamp_fireplace',
    light: fireLight,
    group: 'fireplace',
    roomId: 'living_room',
    baseIntensity: 2.7,
    emissiveMeshes: [...emberMeshes, ...flames],
    emissiveOn: 2.2,
    initialOn: true
  });

  registry.addInteractable({
    id: 'lamp_fireplace',
    mesh: fireplaceGroup,
    label: 'Fireplace',
    type: 'fireplace',
    state: { on: true },
    onInteract: (entry) => {
      entry.state.on = registry.toggleLight('lamp_fireplace');
    }
  });

  registry.addUpdater((_dt, elapsed) => {
    const lightEntry = registry.getLight('lamp_fireplace');
    const isOn = Boolean(lightEntry?.on);
    for (let i = 0; i < flames.length; i += 1) {
      const flame = flames[i];
      flame.visible = isOn;
      if (isOn) {
        const p = flame.userData.phase;
        const flicker = 0.85 + 0.20 * Math.sin(elapsed * 8.4 + p) + 0.11 * Math.cos(elapsed * 14.7 + p * 1.3);
        const rx = flame.userData.baseR * (0.92 + 0.1 * Math.sin(elapsed * 10 + p));
        const rz = flame.userData.baseR * (0.92 + 0.1 * Math.cos(elapsed * 9 + p));
        flame.scale.set(rx, flame.userData.baseH * flicker, rz);
        flame.position.y = flame.userData.baseY + (flicker - 1.0) * 0.028;
      }
    }
    if (lightEntry) {
      if (isOn) {
        const wave =
          0.91 +
          0.09 * Math.sin(elapsed * 7.1) * Math.cos(elapsed * 11.3) +
          0.05 * Math.sin(elapsed * 17.9);
        fireLight.intensity = lightEntry.baseIntensity * lightEntry.moodScale * wave;
        fireLight.position.z = 2.45 + Math.sin(elapsed * 6.2) * 0.022;
        fireLight.position.y = 0.62 + Math.cos(elapsed * 8.5) * 0.015;
        emberMat.emissiveIntensity = 1.85 + 0.45 * Math.sin(elapsed * 4.5);
      } else {
        fireLight.intensity = 0;
        emberMat.emissiveIntensity = 0;
      }
    }
  }, 'fireplace_flicker');

  registry.addCollider({
    id: 'col_living_fireplace',
    minX: -5.80,
    maxX: -5.03,
    minY: 0,
    maxY: 3.0,
    minZ: 1.65,
    maxZ: 3.25,
    tag: 'furniture'
  });

  // 2. Patterned Area Rug (non-colliding, receiveShadow only)
  const rugGroup = new THREE.Group();
  const rugMain = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.012, 2.24), rugMat), false, true);
  rugMain.position.set(-3.42, 0.006, 2.57);
  rugGroup.add(rugMain);

  const rugBorder = setShadowFlags(
    new THREE.Mesh(
      new THREE.BoxGeometry(2.54, 0.008, 2.32),
      new THREE.MeshStandardMaterial({ color: 0x9c8872, roughness: 0.95 })
    ),
    false,
    true
  );
  rugBorder.position.set(-3.42, 0.004, 2.57);
  rugGroup.add(rugBorder);
  rootGroup.add(rugGroup);

  // 3. Plush Sofa with Shared Cushions & Throw Pillows (X: [-3.10, -2.25], Z: [1.55, 3.45])
  const sofaGroup = new THREE.Group();
  sofaGroup.name = 'living_sofa';

  const plinth = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 1.86), walnutMat), true, true);
  plinth.position.set(-2.675, 0.12, 2.50);
  sofaGroup.add(plinth);

  const legGeo = new THREE.CylinderGeometry(0.022, 0.014, 0.11, 8);
  for (const lx of [-3.03, -2.32]) {
    for (const lz of [1.62, 3.38]) {
      const leg = setShadowFlags(new THREE.Mesh(legGeo, walnutMat), true, true);
      leg.position.set(lx, 0.055, lz);
      sofaGroup.add(leg);
    }
  }

  const baseDeck = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 1.88), sofaMat), true, true);
  baseDeck.position.set(-2.675, 0.22, 2.50);
  sofaGroup.add(baseDeck);

  const seatCushGeo = new THREE.BoxGeometry(0.66, 0.15, 0.53);
  const backCushGeo = new THREE.BoxGeometry(0.18, 0.38, 0.52);
  for (let i = 0; i < 3; i += 1) {
    const cz = 1.94 + i * 0.56;
    const seat = setShadowFlags(new THREE.Mesh(seatCushGeo, sofaMat), false, true);
    seat.position.set(-2.75, 0.365, cz);
    sofaGroup.add(seat);

    const backCush = setShadowFlags(new THREE.Mesh(backCushGeo, sofaMat), false, true);
    backCush.position.set(-2.40, 0.62, cz);
    backCush.rotation.z = -0.14;
    sofaGroup.add(backCush);
  }

  const backFrame = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 1.88), sofaMat), true, true);
  backFrame.position.set(-2.32, 0.52, 2.50);
  sofaGroup.add(backFrame);

  const armGeo = new THREE.BoxGeometry(0.84, 0.36, 0.14);
  for (const az of [1.62, 3.38]) {
    const arm = setShadowFlags(new THREE.Mesh(armGeo, sofaMat), true, true);
    arm.position.set(-2.675, 0.44, az);
    sofaGroup.add(arm);
  }

  const pillowGeo = new THREE.BoxGeometry(0.12, 0.30, 0.32);
  const pillowSpecs = [
    { pos: [-2.56, 0.55, 1.82], rot: [0.22, 0.35, -0.25], mat: terracottaMat },
    { pos: [-2.54, 0.54, 2.52], rot: [-0.08, 0.08, -0.30], mat: ochreMat },
    { pos: [-2.56, 0.55, 3.18], rot: [-0.24, -0.32, -0.25], mat: sageMat }
  ];
  for (const ps of pillowSpecs) {
    const pillow = setShadowFlags(new THREE.Mesh(pillowGeo, ps.mat), false, true);
    pillow.position.set(...ps.pos);
    pillow.rotation.set(...ps.rot);
    sofaGroup.add(pillow);
  }

  rootGroup.add(sofaGroup);
  registry.addCollider({
    id: 'col_living_sofa',
    minX: -3.10,
    maxX: -2.25,
    minY: 0,
    maxY: 0.86,
    minZ: 1.55,
    maxZ: 3.45,
    tag: 'furniture'
  });

  // 4. Walnut Coffee Table + Art Books & Ceramic Mug (X: [-4.05, -3.50], Z: [1.85, 3.05])
  const coffeeGroup = new THREE.Group();
  coffeeGroup.name = 'coffee_table';

  const ctTop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 1.20), walnutMat), true, true);
  ctTop.position.set(-3.775, 0.40, 2.45);
  coffeeGroup.add(ctTop);

  const ctShelf = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 1.02), walnutMat), true, true);
  ctShelf.position.set(-3.775, 0.15, 2.45);
  coffeeGroup.add(ctShelf);

  const ctLegGeo = new THREE.CylinderGeometry(0.018, 0.012, 0.39, 8);
  for (const lx of [-3.99, -3.56]) {
    for (const lz of [1.92, 2.98]) {
      const leg = setShadowFlags(new THREE.Mesh(ctLegGeo, walnutMat), true, true);
      leg.position.set(lx, 0.195, lz);
      coffeeGroup.add(leg);
    }
  }

  // Detail props on coffee table (castShadow = false)
  const book1 = setShadowFlags(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.028, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xeae1d0, roughness: 0.72 })
    ),
    false,
    true
  );
  book1.position.set(-3.76, 0.434, 2.66);
  book1.rotation.y = 0.12;
  coffeeGroup.add(book1);

  const book2 = setShadowFlags(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.20, 0.022, 0.27),
      new THREE.MeshStandardMaterial({ color: 0x3b5868, roughness: 0.65 })
    ),
    false,
    true
  );
  book2.position.set(-3.75, 0.459, 2.65);
  book2.rotation.y = -0.06;
  coffeeGroup.add(book2);

  const coaster = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.008, 14), oakMat), false, true);
  coaster.position.set(-3.72, 0.424, 2.18);
  coffeeGroup.add(coaster);

  const mugMat = new THREE.MeshStandardMaterial({ color: 0xd97d54, roughness: 0.32 });
  const mugBody = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.092, 14), mugMat), false, true);
  mugBody.position.set(-3.72, 0.474, 2.18);
  coffeeGroup.add(mugBody);

  const coffeeDisc = setShadowFlags(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 12),
      new THREE.MeshStandardMaterial({ color: 0x2c180e, roughness: 0.2 })
    ),
    false,
    false
  );
  coffeeDisc.rotation.x = -Math.PI / 2;
  coffeeDisc.position.set(-3.72, 0.521, 2.18);
  coffeeGroup.add(coffeeDisc);

  const mugHandle = setShadowFlags(
    new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 12, Math.PI), mugMat),
    false,
    true
  );
  mugHandle.position.set(-3.68, 0.474, 2.18);
  mugHandle.rotation.z = -Math.PI / 2;
  coffeeGroup.add(mugHandle);

  rootGroup.add(coffeeGroup);
  registry.addCollider({
    id: 'col_living_coffee_table',
    minX: -4.05,
    maxX: -3.50,
    minY: 0,
    maxY: 0.50,
    minZ: 1.85,
    maxZ: 3.05,
    tag: 'furniture'
  });

  // 5. Cozy Accent Armchair (X: [-5.55, -4.75], Z: [3.85, 4.65])
  const chairGroup = new THREE.Group();
  chairGroup.position.set(-5.15, 0, 4.25);
  chairGroup.rotation.y = 0.65;

  const chairFabric = new THREE.MeshStandardMaterial({ color: 0x798f7a, roughness: 0.84 });
  const chairSeat = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.66), chairFabric), true, true);
  chairSeat.position.set(0, 0.34, 0);
  chairGroup.add(chairSeat);

  const chairBack = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.14), chairFabric), true, true);
  chairBack.position.set(0, 0.60, -0.26);
  chairBack.rotation.x = -0.15;
  chairGroup.add(chairBack);

  const cArmGeo = new THREE.BoxGeometry(0.10, 0.24, 0.62);
  for (const sx of [-0.30, 0.30]) {
    const cArm = setShadowFlags(new THREE.Mesh(cArmGeo, chairFabric), true, true);
    cArm.position.set(sx, 0.48, -0.02);
    chairGroup.add(cArm);
  }
  const cLegGeo = new THREE.CylinderGeometry(0.02, 0.013, 0.26, 8);
  for (const lx of [-0.27, 0.27]) {
    for (const lz of [-0.26, 0.26]) {
      const cLeg = setShadowFlags(new THREE.Mesh(cLegGeo, oakMat), true, true);
      cLeg.position.set(lx, 0.13, lz);
      chairGroup.add(cLeg);
    }
  }
  const chairCushion = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.11), creamMat), false, true);
  chairCushion.position.set(0, 0.53, -0.14);
  chairCushion.rotation.x = -0.24;
  chairGroup.add(chairCushion);

  rootGroup.add(chairGroup);
  registry.addCollider({
    id: 'col_living_armchair',
    minX: -5.56,
    maxX: -4.74,
    minY: 0,
    maxY: 0.88,
    minZ: 3.84,
    maxZ: 4.66,
    tag: 'furniture'
  });

  // 6. Interactive Floor Lamp (id: 'lamp_living') at (-2.65, 0, 3.68)
  const floorLampGroup = new THREE.Group();
  floorLampGroup.name = 'lamp_living';
  floorLampGroup.position.set(-2.65, 0, 3.68);

  const lampBase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.03, 18), brassMat), true, true);
  lampBase.position.y = 0.015;
  floorLampGroup.add(lampBase);

  const lampPole = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 1.46, 10), brassMat), true, true);
  lampPole.position.y = 0.75;
  floorLampGroup.add(lampPole);

  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xf7efe0,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 1.4,
    roughness: 0.72,
    side: THREE.DoubleSide
  });
  const lampShade = setShadowFlags(
    new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.30, 20, 1, true), shadeMat),
    false,
    false
  );
  lampShade.position.y = 1.50;
  floorLampGroup.add(lampShade);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: new THREE.Color(0xffdf9e),
    emissiveIntensity: 1.8,
    roughness: 0.3
  });
  const lampBulb = setShadowFlags(new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bulbMat), false, false);
  lampBulb.position.y = 1.48;
  floorLampGroup.add(lampBulb);

  const floorLampLight = new THREE.PointLight(0xffcf8b, 2.1, 7.8, 1.55);
  floorLampLight.position.set(0, 1.46, 0);
  floorLampGroup.add(floorLampLight);

  rootGroup.add(floorLampGroup);
  registry.registerLight({
    id: 'lamp_living',
    light: floorLampLight,
    group: 'interior',
    roomId: 'living_room',
    baseIntensity: 2.1,
    emissiveMeshes: [lampShade, lampBulb],
    emissiveOn: 1.5,
    initialOn: true
  });
  registry.addInteractable({
    id: 'lamp_living',
    mesh: floorLampGroup,
    label: 'Floor Lamp',
    type: 'lamp',
    state: { on: true },
    onInteract: (entry) => {
      entry.state.on = registry.toggleLight('lamp_living');
    }
  });
  registry.addCollider({
    id: 'col_living_floor_lamp',
    minX: -2.85,
    maxX: -2.45,
    minY: 0,
    maxY: 1.70,
    minZ: 3.48,
    maxZ: 3.88,
    tag: 'furniture'
  });

  // 7. Tall Bookshelf along East Wall (X: [1.48, 1.90], Z: [1.35, 3.05])
  const shelfGroup = new THREE.Group();
  shelfGroup.name = 'bookshelf';

  const shelfBack = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.14, 1.68), walnutMat), true, true);
  shelfBack.position.set(1.885, 1.07, 2.20);
  shelfGroup.add(shelfBack);

  const uprightGeo = new THREE.BoxGeometry(0.41, 2.14, 0.035);
  for (const sz of [1.37, 2.20, 3.03]) {
    const upright = setShadowFlags(new THREE.Mesh(uprightGeo, walnutMat), true, true);
    upright.position.set(1.69, 1.07, sz);
    shelfGroup.add(upright);
  }

  const plankGeo = new THREE.BoxGeometry(0.41, 0.03, 1.68);
  for (const sy of [0.04, 0.54, 0.96, 1.38, 1.78, 2.13]) {
    const plank = setShadowFlags(new THREE.Mesh(plankGeo, walnutMat), true, true);
    plank.position.set(1.69, sy, 2.20);
    shelfGroup.add(plank);
  }

  const sDoorGeo = new THREE.BoxGeometry(0.025, 0.46, 0.78);
  const knobGeo = new THREE.SphereGeometry(0.014, 8, 8);
  for (const dz of [1.78, 2.62]) {
    const door = setShadowFlags(new THREE.Mesh(sDoorGeo, oakMat), true, true);
    door.position.set(1.485, 0.29, dz);
    shelfGroup.add(door);
    const knob = setShadowFlags(new THREE.Mesh(knobGeo, brassMat), false, true);
    knob.position.set(1.465, 0.34, dz + (dz < 2.2 ? 0.30 : -0.30));
    shelfGroup.add(knob);
  }

  // Books & decor on shelves (shared unitBox + materials, castShadow = false)
  const bookColors = [0xa84b36, 0x38586f, 0xd4a448, 0x627c62, 0xe4dcc9, 0x7c4f3d, 0x455a64, 0x9b6b5c];
  const bookMats = bookColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 }));
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const bookRows = [
    { y: 0.555, zStart: 1.44, count: 9 },
    { y: 0.975, zStart: 2.26, count: 8 },
    { y: 1.395, zStart: 1.44, count: 8 },
    { y: 1.795, zStart: 2.28, count: 7 }
  ];
  let bIdx = 0;
  for (const row of bookRows) {
    let cursorZ = row.zStart;
    for (let i = 0; i < row.count; i += 1) {
      const thickness = 0.028 + ((bIdx * 7) % 4) * 0.008;
      const height = 0.21 + ((bIdx * 13) % 5) * 0.026;
      const depth = 0.19 + ((bIdx * 5) % 3) * 0.02;
      const book = setShadowFlags(new THREE.Mesh(unitBox, bookMats[bIdx % bookMats.length]), false, true);
      book.scale.set(depth, height, thickness);
      book.position.set(1.66, row.y + height * 0.5, cursorZ + thickness * 0.5);
      if (i === row.count - 1 && bIdx % 2 === 0) {
        book.rotation.x = 0.16;
        book.position.z += 0.03;
      }
      shelfGroup.add(book);
      cursorZ += thickness + 0.006;
      bIdx += 1;
    }
  }

  const decBowl = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.09, 14), creamMat), false, true);
  decBowl.position.set(1.65, 1.02, 1.76);
  shelfGroup.add(decBowl);

  const decOrb = setShadowFlags(new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 1), brassMat), false, true);
  decOrb.position.set(1.65, 1.48, 2.62);
  shelfGroup.add(decOrb);

  const decVase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 12), terracottaMat), false, true);
  decVase.position.set(1.65, 1.91, 1.78);
  shelfGroup.add(decVase);

  rootGroup.add(shelfGroup);
  registry.addCollider({
    id: 'col_living_bookshelf',
    minX: 1.48,
    maxX: 1.91,
    minY: 0,
    maxY: 2.15,
    minZ: 1.35,
    maxZ: 3.05,
    tag: 'furniture'
  });

  // 8. North Pier Console Table & Wall Artwork (X: [-1.35, -0.05], Z: [0.30, 0.65])
  const consoleGroup = new THREE.Group();
  const consoleTop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.04, 0.34), walnutMat), true, true);
  consoleTop.position.set(-0.70, 0.76, 0.47);
  consoleGroup.add(consoleTop);

  const consoleApron = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.11, 0.28), walnutMat), true, true);
  consoleApron.position.set(-0.70, 0.685, 0.47);
  consoleGroup.add(consoleApron);

  const cLegBoxGeo = new THREE.BoxGeometry(0.04, 0.74, 0.04);
  for (const cx of [-1.26, -0.14]) {
    for (const cz of [0.34, 0.60]) {
      const leg = setShadowFlags(new THREE.Mesh(cLegBoxGeo, walnutMat), true, true);
      leg.position.set(cx, 0.37, cz);
      consoleGroup.add(leg);
    }
  }
  const tray = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.16), oakMat), false, true);
  tray.position.set(-0.98, 0.79, 0.48);
  consoleGroup.add(tray);

  const consoleVase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.24, 12), creamMat), false, true);
  consoleVase.position.set(-0.36, 0.90, 0.46);
  consoleGroup.add(consoleVase);

  rootGroup.add(consoleGroup);
  registry.addCollider({
    id: 'col_living_console',
    minX: -1.35,
    maxX: -0.05,
    minY: 0,
    maxY: 0.80,
    minZ: 0.29,
    maxZ: 0.65,
    tag: 'furniture'
  });

  // Wall-mounted framed artwork (non-colliding)
  const mainWallArt = buildFramedArt(1.06, 0.72, oakMat, matBoardMat, ['#e3a871', '#274653', '#f5ede0', '#bd5a3c']);
  mainWallArt.position.set(-0.70, 1.62, 0.305);
  rootGroup.add(mainWallArt);

  const eastWallArt = buildFramedArt(0.62, 0.78, oakMat, matBoardMat, ['#a8bfa5', '#344c3c', '#f3efe6', '#d19c54']);
  eastWallArt.rotation.y = -Math.PI / 2;
  eastWallArt.position.set(1.895, 1.66, 3.85);
  rootGroup.add(eastWallArt);

  // 9. Potted Fiddle-Leaf Fig Plant at (1.55, 0, 4.42)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(1.55, 0, 4.42);

  const pot = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.34, 16), creamMat), true, true);
  pot.position.y = 0.21;
  plantGroup.add(pot);

  const standRing = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 14), oakMat), true, true);
  standRing.position.y = 0.06;
  plantGroup.add(standRing);

  const soil = setShadowFlags(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.155, 14),
      new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.96 })
    ),
    false,
    true
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.375;
  plantGroup.add(soil);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x564332, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3d6b3b, roughness: 0.55, side: THREE.DoubleSide });
  const leafGeo = new THREE.SphereGeometry(0.14, 8, 6);
  leafGeo.scale(0.85, 0.12, 1.35);

  const trunkGeo = new THREE.CylinderGeometry(0.012, 0.018, 1, 7);
  for (const [bx, bz, bh, tilt] of [
    [0.0, 0.0, 0.95, 0.06],
    [-0.04, 0.03, 0.72, -0.18],
    [0.04, -0.02, 0.80, 0.16]
  ]) {
    const trunk = setShadowFlags(new THREE.Mesh(trunkGeo, stemMat), true, true);
    trunk.scale.y = bh;
    trunk.position.set(bx, 0.36 + bh * 0.5, bz);
    trunk.rotation.z = tilt;
    plantGroup.add(trunk);
  }

  for (let i = 0; i < 14; i += 1) {
    const angle = i * 2.399;
    const y = 0.72 + (i / 14) * 0.74;
    const radius = 0.11 + (i % 3) * 0.04;
    const leaf = setShadowFlags(new THREE.Mesh(leafGeo, leafMat), false, true);
    leaf.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    leaf.rotation.set(0.32 + (i % 3) * 0.1, -angle + Math.PI / 2, 0.12);
    plantGroup.add(leaf);
  }

  rootGroup.add(plantGroup);
  registry.addCollider({
    id: 'col_living_plant',
    minX: 1.33,
    maxX: 1.77,
    minY: 0,
    maxY: 1.55,
    minZ: 4.20,
    maxZ: 4.64,
    tag: 'furniture'
  });

  // 10. Window Curtains (non-colliding)
  const sharedFinialGeo = new THREE.SphereGeometry(0.026, 10, 8);
  const frontWestCurtains = createCurtainPair(2.0, 0.35, 2.35, curtainMat, brassMat, sharedFinialGeo);
  frontWestCurtains.position.set(-3.80, 0, 4.72);
  frontWestCurtains.rotation.y = Math.PI;
  rootGroup.add(frontWestCurtains);

  const frontEastCurtains = createCurtainPair(1.2, 0.35, 2.35, curtainMat, brassMat, sharedFinialGeo);
  frontEastCurtains.position.set(0.80, 0, 4.72);
  frontEastCurtains.rotation.y = Math.PI;
  rootGroup.add(frontEastCurtains);

  const westCurtains = createCurtainPair(0.9, 0.45, 2.35, curtainMat, brassMat, sharedFinialGeo);
  westCurtains.position.set(-5.72, 0, 0.85);
  westCurtains.rotation.y = Math.PI / 2;
  rootGroup.add(westCurtains);

  scene.add(rootGroup);
  return { rootGroup };
}
