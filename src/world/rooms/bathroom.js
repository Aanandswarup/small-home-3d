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
        roughness: fallbackOpts.roughness ?? 0.5,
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
        roughness: fallbackOpts.roughness ?? 0.5,
        metalness: fallbackOpts.metalness ?? 0.0
      });
    }
  }
  return new THREE.MeshStandardMaterial({
    color: fallbackOpts.color ?? fallbackOpts.forceColor ?? 0xe8e4dc,
    roughness: fallbackOpts.roughness ?? 0.5,
    metalness: fallbackOpts.metalness ?? 0.0
  });
}

function setShadowFlags(mesh, cast, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/**
 * Scales BoxGeometry UVs proportionally to real-world meter spans so ceramic wall
 * tiles stay uniform square tiles across every panel size without stretching.
 */
function scaleBoxUVs(geo, w, h, d, tileSize = 0.90) {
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

export function buildBathroom(scene, registry, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'bathroom_furniture';

  const oakMat = resolveMat(textures, 'oakWood', { color: 0xb98d5c, roughness: 0.5 });
  const tileWallMat = resolveMat(textures, 'kitchenTile', { color: 0xe6e3dc, roughness: 0.34 });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.22, metalness: 0.04 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.26, metalness: 0.04 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe3e7ea, roughness: 0.14, metalness: 0.94 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a35d, roughness: 0.26, metalness: 0.86 });
  const sageMat = new THREE.MeshStandardMaterial({ color: 0x738c76, roughness: 0.86 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.88 });
  const showerGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff0f4,
    transparent: true,
    opacity: 0.26,
    roughness: 0.06,
    metalness: 0.05,
    transmission: 0.45,
    depthWrite: false
  });

  // 1. Tiled Accent & Vanity Wall Panels (world-scaled UVs, avoiding windows, receiveShadow only)
  const tileGroup = new THREE.Group();
  tileGroup.name = 'bathroom_tile_walls';

  const northPanels = [
    { w: 1.32, h: 2.42, x: 2.74, y: 1.21, z: -4.79 },
    { w: 1.40, h: 1.15, x: 4.10, y: 0.575, z: -4.79 },
    { w: 1.40, h: 0.22, x: 4.10, y: 2.36, z: -4.79 },
    { w: 1.00, h: 2.55, x: 5.30, y: 1.275, z: -4.79 }
  ];
  for (const p of northPanels) {
    const geo = scaleBoxUVs(new THREE.BoxGeometry(p.w, p.h, 0.015), p.w, p.h, 0.015, 0.90);
    const mesh = setShadowFlags(new THREE.Mesh(geo, tileWallMat), false, true);
    mesh.position.set(p.x, p.y, p.z);
    tileGroup.add(mesh);
  }

  const eastPanels = [
    { d: 0.80, h: 2.55, x: 5.79, y: 1.275, z: -4.40 },
    { d: 1.40, h: 1.15, x: 5.79, y: 0.575, z: -3.30 },
    { d: 1.12, h: 2.45, x: 5.79, y: 1.225, z: -2.04 }
  ];
  for (const p of eastPanels) {
    const geo = scaleBoxUVs(new THREE.BoxGeometry(0.015, p.h, p.d), 0.015, p.h, p.d, 0.90);
    const mesh = setShadowFlags(new THREE.Mesh(geo, tileWallMat), false, true);
    mesh.position.set(p.x, p.y, p.z);
    tileGroup.add(mesh);
  }
  rootGroup.add(tileGroup);

  // 2. Oak Vanity Cabinet, Vessel Basin, Backlit Mirror & Interactive Vanity Sconce (id: 'lamp_bathroom')
  const vanityGroup = new THREE.Group();
  vanityGroup.name = 'bathroom_vanity';

  const vanX = 5.51;
  const vanZ = -2.04;
  const vanBody = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.68, 1.02), oakMat), true, true);
  vanBody.position.set(vanX, 0.48, vanZ);
  vanityGroup.add(vanBody);

  const vLegGeo = new THREE.CylinderGeometry(0.016, 0.012, 0.14, 8);
  for (const lx of [5.28, 5.74]) {
    for (const lz of [-2.48, -1.60]) {
      const leg = setShadowFlags(new THREE.Mesh(vLegGeo, brassMat), true, true);
      leg.position.set(lx, 0.07, lz);
      vanityGroup.add(leg);
    }
  }

  const vDoorGeo = new THREE.BoxGeometry(0.022, 0.60, 0.46);
  const vPullGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.14, 8);
  for (const dz of [-2.29, -1.79]) {
    const door = setShadowFlags(new THREE.Mesh(vDoorGeo, oakMat), false, true);
    door.position.set(5.23, 0.48, dz);
    vanityGroup.add(door);
    const pull = setShadowFlags(new THREE.Mesh(vPullGeo, brassMat), false, true);
    pull.position.set(5.21, 0.62, dz + (dz < vanZ ? 0.16 : -0.16));
    vanityGroup.add(pull);
  }

  const vanTop = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.57, 0.04, 1.04), marbleMat), true, true);
  vanTop.position.set(5.50, 0.84, vanZ);
  vanityGroup.add(vanTop);

  const basinOuter = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.15, 0.14, 20), porcelainMat), true, true);
  basinOuter.position.set(5.46, 0.93, vanZ);
  vanityGroup.add(basinOuter);
  const basinDrain = setShadowFlags(new THREE.Mesh(new THREE.CircleGeometry(0.025, 10), chromeMat), false, true);
  basinDrain.rotation.x = -Math.PI / 2;
  basinDrain.position.set(5.46, 1.001, vanZ);
  vanityGroup.add(basinDrain);

  const vFaucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(5.68, 0.86, vanZ),
    new THREE.Vector3(5.68, 1.08, vanZ),
    new THREE.Vector3(5.58, 1.12, vanZ),
    new THREE.Vector3(5.51, 1.05, vanZ)
  ]);
  vanityGroup.add(setShadowFlags(new THREE.Mesh(new THREE.TubeGeometry(vFaucetCurve, 12, 0.011, 8, false), chromeMat), false, true));

  const soap = setShadowFlags(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.034, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.25 })
    ),
    false,
    true
  );
  soap.position.set(5.55, 0.93, -2.35);
  vanityGroup.add(soap);

  const budVase = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.14, 10), porcelainMat), false, true);
  budVase.position.set(5.52, 0.93, -1.72);
  vanityGroup.add(budVase);
  const sprigGeo = new THREE.CylinderGeometry(0.005, 0.006, 0.18, 6);
  for (let i = 0; i < 3; i += 1) {
    const sprig = setShadowFlags(new THREE.Mesh(sprigGeo, sageMat), false, false);
    sprig.position.set(5.52 + (i - 1) * 0.015, 1.06, -1.72 + (i % 2) * 0.02);
    sprig.rotation.z = (i - 1) * 0.18;
    vanityGroup.add(sprig);
  }

  rootGroup.add(vanityGroup);
  registry.addCollider({
    id: 'col_bathroom_vanity',
    minX: 5.22,
    maxX: 5.80,
    minY: 0,
    maxY: 1.02,
    minZ: -2.56,
    maxZ: -1.52,
    tag: 'furniture'
  });

  // Backlit Mirror + Interactive Vanity Sconce (id: 'lamp_bathroom', castShadow = false)
  const mirrorLightGroup = new THREE.Group();
  mirrorLightGroup.name = 'lamp_bathroom';

  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xffe9c2,
    emissive: new THREE.Color(0xffd796),
    emissiveIntensity: 1.4,
    roughness: 0.4
  });
  const mirrorHalo = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.96, 0.80), haloMat), false, false);
  mirrorHalo.position.set(5.775, 1.50, vanZ);
  mirrorLightGroup.add(mirrorHalo);

  const mirrorTrim = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.90, 0.74), brassMat), false, true);
  mirrorTrim.position.set(5.762, 1.50, vanZ);
  mirrorLightGroup.add(mirrorTrim);

  const mirrorGlass = setShadowFlags(
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.84),
      new THREE.MeshStandardMaterial({ color: 0xdbe3e8, roughness: 0.05, metalness: 0.94 })
    ),
    false,
    false
  );
  mirrorGlass.rotation.y = -Math.PI / 2;
  mirrorGlass.position.set(5.75, 1.50, vanZ);
  mirrorLightGroup.add(mirrorGlass);

  const sconceBack = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 12), brassMat), false, true);
  sconceBack.rotation.z = Math.PI / 2;
  sconceBack.position.set(5.77, 2.08, vanZ);
  mirrorLightGroup.add(sconceBack);

  const sconceBar = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.48, 8), brassMat), false, true);
  sconceBar.rotation.x = Math.PI / 2;
  sconceBar.position.set(5.70, 2.08, vanZ);
  mirrorLightGroup.add(sconceBar);

  const sconceGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfff4df,
    emissive: new THREE.Color(0xffdca3),
    emissiveIntensity: 1.7,
    roughness: 0.32
  });
  const globeGeo = new THREE.SphereGeometry(0.068, 12, 10);
  const globeL = setShadowFlags(new THREE.Mesh(globeGeo, sconceGlobeMat), false, false);
  globeL.position.set(5.68, 2.08, vanZ - 0.22);
  mirrorLightGroup.add(globeL);

  const globeR = setShadowFlags(new THREE.Mesh(globeGeo, sconceGlobeMat), false, false);
  globeR.position.set(5.68, 2.08, vanZ + 0.22);
  mirrorLightGroup.add(globeR);

  const bathroomLight = new THREE.PointLight(0xffdfb8, 2.1, 7.6, 1.55);
  bathroomLight.position.set(5.28, 1.94, vanZ);
  mirrorLightGroup.add(bathroomLight);

  rootGroup.add(mirrorLightGroup);
  registry.registerLight({
    id: 'lamp_bathroom',
    light: bathroomLight,
    group: 'interior',
    roomId: 'bathroom',
    baseIntensity: 2.1,
    emissiveMeshes: [mirrorHalo, globeL, globeR],
    emissiveOn: 1.5,
    initialOn: true
  });
  registry.addInteractable({
    id: 'lamp_bathroom',
    mesh: mirrorLightGroup,
    label: 'Vanity Sconce',
    type: 'lamp',
    state: { on: true },
    onInteract: (entry) => {
      entry.state.on = registry.toggleLight('lamp_bathroom');
    }
  });

  // 3. Freestanding Soaking Tub + Floor Faucet (X: [2.75, 4.30], Z: [-4.74, -3.95])
  const tubGroup = new THREE.Group();
  tubGroup.name = 'soaking_tub';

  const tubShape = new THREE.Shape();
  const halfLen = 0.42;
  const r = 0.36;
  tubShape.absarc(halfLen, 0, r, -Math.PI / 2, Math.PI / 2, false);
  tubShape.absarc(-halfLen, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  tubShape.closePath();

  const tubOuterGeo = new THREE.ExtrudeGeometry(tubShape, {
    depth: 0.54,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025
  });
  tubOuterGeo.rotateX(-Math.PI / 2);
  const tubMesh = setShadowFlags(new THREE.Mesh(tubOuterGeo, porcelainMat), true, true);
  tubMesh.position.set(3.52, 0.02, -4.34);
  tubGroup.add(tubMesh);

  const waterShape = new THREE.Shape();
  waterShape.absarc(halfLen - 0.03, 0, r - 0.07, -Math.PI / 2, Math.PI / 2, false);
  waterShape.absarc(-halfLen + 0.03, 0, r - 0.07, Math.PI / 2, (Math.PI * 3) / 2, false);
  waterShape.closePath();
  const waterGeo = new THREE.ShapeGeometry(waterShape, 18);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = setShadowFlags(
    new THREE.Mesh(
      waterGeo,
      new THREE.MeshStandardMaterial({ color: 0xb7dce3, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85 })
    ),
    false,
    true
  );
  waterMesh.position.set(3.52, 0.52, -4.34);
  tubGroup.add(waterMesh);

  const caddy = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.78), oakMat), false, true);
  caddy.position.set(3.52, 0.585, -4.34);
  tubGroup.add(caddy);
  const bathCandle = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.065, 10), creamMat), false, true);
  bathCandle.position.set(3.52, 0.625, -4.22);
  tubGroup.add(bathCandle);

  const fillerStem = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.86, 10), chromeMat), false, true);
  fillerStem.position.set(4.36, 0.43, -4.20);
  tubGroup.add(fillerStem);
  const fillerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.36, 0.86, -4.20),
    new THREE.Vector3(4.32, 0.94, -4.24),
    new THREE.Vector3(4.20, 0.92, -4.29),
    new THREE.Vector3(4.15, 0.83, -4.32)
  ]);
  tubGroup.add(setShadowFlags(new THREE.Mesh(new THREE.TubeGeometry(fillerCurve, 12, 0.013, 8, false), chromeMat), false, true));

  rootGroup.add(tubGroup);
  registry.addCollider({
    id: 'col_bathroom_tub',
    minX: 2.75,
    maxX: 4.42,
    minY: 0,
    maxY: 0.95,
    minZ: -4.74,
    maxZ: -3.95,
    tag: 'furniture'
  });

  // 4. Walk-In Glass Shower Enclosure (X: [4.50, 5.79], Z: [-4.79, -3.62])
  const showerGroup = new THREE.Group();
  showerGroup.name = 'walk_in_shower';

  const showerTray = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.07, 1.16), marbleMat), false, true);
  showerTray.position.set(5.145, 0.035, -4.205);
  showerGroup.add(showerTray);

  const showerCurbW = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 1.17), marbleMat), false, true);
  showerCurbW.position.set(4.52, 0.045, -4.205);
  showerGroup.add(showerCurbW);

  const drainGrate = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.008, 0.06), chromeMat), false, true);
  drainGrate.position.set(5.18, 0.074, -4.64);
  showerGroup.add(drainGrate);

  const glassWall = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.018, 2.12, 1.14), showerGlassMat), false, false);
  glassWall.position.set(4.52, 1.14, -4.21);
  showerGroup.add(glassWall);

  const frameBottom = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 1.16), chromeMat), false, true);
  frameBottom.position.set(4.52, 0.095, -4.21);
  showerGroup.add(frameBottom);
  const framePost = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.032, 2.13, 0.032), chromeMat), false, true);
  framePost.position.set(4.52, 1.145, -3.63);
  showerGroup.add(framePost);
  const stabBar = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.26, 8), chromeMat), false, false);
  stabBar.rotation.z = Math.PI / 2;
  stabBar.position.set(5.15, 2.16, -3.63);
  showerGroup.add(stabBar);

  const showerArm = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), chromeMat), false, true);
  showerArm.rotation.x = Math.PI / 2;
  showerArm.position.set(5.26, 2.18, -4.58);
  showerGroup.add(showerArm);
  const rainHead = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.018, 18), chromeMat), false, true);
  rainHead.position.set(5.26, 2.16, -4.38);
  showerGroup.add(rainHead);

  const mixerPlate = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 14), chromeMat), false, true);
  mixerPlate.rotation.x = Math.PI / 2;
  mixerPlate.position.set(5.26, 1.18, -4.78);
  showerGroup.add(mixerPlate);

  const caddyShelf = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.18), chromeMat), false, true);
  caddyShelf.position.set(5.62, 1.15, -4.68);
  showerGroup.add(caddyShelf);
  const bottleGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.14, 10);
  for (const [bx, c] of [
    [5.56, 0xe8ded0],
    [5.66, 0x708b74]
  ]) {
    const bottle = setShadowFlags(
      new THREE.Mesh(bottleGeo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 })),
      false,
      true
    );
    bottle.position.set(bx, 1.23, -4.68);
    showerGroup.add(bottle);
  }

  rootGroup.add(showerGroup);
  registry.addCollider({
    id: 'col_bathroom_shower_glass',
    minX: 4.47,
    maxX: 4.56,
    minY: 0,
    maxY: 2.25,
    minZ: -4.79,
    maxZ: -3.60,
    tag: 'furniture'
  });

  // 5. Ceramic Toilet (X: [3.60, 4.08], Z: [-2.22, -1.50], facing North -Z)
  const toiletGroup = new THREE.Group();
  toiletGroup.name = 'toilet';
  toiletGroup.position.set(3.84, 0, -1.84);

  const pedestal = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.32, 14), porcelainMat), true, true);
  pedestal.position.set(0, 0.16, -0.04);
  toiletGroup.add(pedestal);

  const bowl = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.15, 16), porcelainMat), true, true);
  bowl.scale.set(0.92, 1.0, 1.15);
  bowl.position.set(0, 0.35, -0.06);
  toiletGroup.add(bowl);

  const lid = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.025, 16), porcelainMat), false, true);
  lid.scale.set(0.90, 1.0, 1.12);
  lid.position.set(0, 0.435, -0.06);
  toiletGroup.add(lid);

  const tank = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.18), porcelainMat), true, true);
  tank.position.set(0, 0.59, 0.22);
  toiletGroup.add(tank);

  const flushBtn = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.015, 10), chromeMat), false, true);
  flushBtn.position.set(0, 0.808, 0.22);
  toiletGroup.add(flushBtn);

  // Subtle brass toilet roll holder on South wall nearby
  const rollHolder = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 12), creamMat), false, true);
  rollHolder.rotation.z = Math.PI / 2;
  rollHolder.position.set(-0.36, 0.68, 0.28);
  toiletGroup.add(rollHolder);

  rootGroup.add(toiletGroup);
  registry.addCollider({
    id: 'col_bathroom_toilet',
    minX: 3.60,
    maxX: 4.08,
    minY: 0,
    maxY: 0.84,
    minZ: -2.22,
    maxZ: -1.49,
    tag: 'furniture'
  });

  // 6. Wall Towel Rack with Folded Towels (South Wall X: [2.45, 3.15], Z = -1.50, Y = 1.25)
  const towelGroup = new THREE.Group();
  const rackBar = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.68, 8), brassMat), false, true);
  rackBar.rotation.z = Math.PI / 2;
  rackBar.position.set(2.80, 1.25, -1.56);
  towelGroup.add(rackBar);

  const bracketGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8);
  for (const bx of [2.48, 3.12]) {
    const bracket = setShadowFlags(new THREE.Mesh(bracketGeo, brassMat), false, true);
    bracket.rotation.x = Math.PI / 2;
    bracket.position.set(bx, 1.25, -1.52);
    towelGroup.add(bracket);
  }

  const towelGeo = new THREE.BoxGeometry(0.24, 0.42, 0.055);
  for (const [tx, mat] of [
    [2.65, sageMat],
    [2.95, creamMat]
  ]) {
    const towel = setShadowFlags(new THREE.Mesh(towelGeo, mat), false, true);
    towel.position.set(tx, 1.07, -1.56);
    towelGroup.add(towel);
  }
  rootGroup.add(towelGroup);

  // 7. Bath Mats (non-colliding, receiveShadow only)
  const tubMat = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.014, 0.56), creamMat), false, true);
  tubMat.position.set(3.62, 0.007, -3.54);
  rootGroup.add(tubMat);

  const vanMat = setShadowFlags(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.014, 0.76), sageMat), false, true);
  vanMat.position.set(4.88, 0.007, -2.04);
  rootGroup.add(vanMat);

  // 8. Small Potted Fern in NW Corner (2.35, 0, -4.52)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(2.35, 0, -4.52);
  const pot = setShadowFlags(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 14), porcelainMat), true, true);
  pot.position.y = 0.12;
  plantGroup.add(pot);

  const frondGeo = new THREE.ConeGeometry(0.045, 0.34, 5);
  frondGeo.scale(1.2, 1.0, 0.25);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x4b7b48, roughness: 0.6 });
  for (let i = 0; i < 11; i += 1) {
    const a = (i / 11) * Math.PI * 2;
    const frond = setShadowFlags(new THREE.Mesh(frondGeo, frondMat), false, true);
    frond.position.set(Math.cos(a) * 0.06, 0.32 + (i % 3) * 0.04, Math.sin(a) * 0.06);
    frond.rotation.set(Math.sin(a) * 0.55, -a, -Math.cos(a) * 0.55);
    plantGroup.add(frond);
  }
  rootGroup.add(plantGroup);
  registry.addCollider({
    id: 'col_bathroom_plant',
    minX: 2.16,
    maxX: 2.54,
    minY: 0,
    maxY: 0.70,
    minZ: -4.71,
    maxZ: -4.33,
    tag: 'furniture'
  });

  scene.add(rootGroup);
  return { rootGroup };
}
