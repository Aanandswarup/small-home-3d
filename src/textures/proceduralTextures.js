import * as THREE from 'three';

/**
 * Deterministic seeded PRNG (Mulberry32) so procedural textures remain
 * repeatable across runs without external image assets.
 */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

/**
 * Fast tileable 2D value noise grid for organic mineral/plaster/grass variation.
 */
function createTileableNoise(gridSize, seed) {
  const rng = createRng(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i += 1) {
    grid[i] = rng();
  }
  return (u, v) => {
    const x = ((u % 1) + 1) % 1 * gridSize;
    const y = ((v % 1) + 1) % 1 * gridSize;
    const x0 = Math.floor(x) % gridSize;
    const y0 = Math.floor(y) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = smoothstep(x - Math.floor(x));
    const fy = smoothstep(y - Math.floor(y));
    const a = grid[y0 * gridSize + x0];
    const b = grid[y0 * gridSize + x1];
    const c = grid[y1 * gridSize + x0];
    const d = grid[y1 * gridSize + x1];
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
  };
}

function createFbm(seed, octaves = 3, baseGrid = 8) {
  const layers = [];
  for (let i = 0; i < octaves; i += 1) {
    layers.push({
      noise: createTileableNoise(baseGrid << i, seed + i * 97),
      amp: 0.5 ** i
    });
  }
  let norm = 0;
  for (const l of layers) norm += l.amp;
  return (u, v) => {
    let sum = 0;
    for (const l of layers) {
      sum += l.noise(u, v) * l.amp;
    }
    return sum / norm;
  };
}

function hasDomCanvas() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function createCanvasPair(size) {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  return {
    size,
    colorCanvas,
    bumpCanvas,
    roughCanvas,
    cCtx: colorCanvas.getContext('2d'),
    bCtx: bumpCanvas.getContext('2d'),
    rCtx: roughCanvas.getContext('2d')
  };
}

function configureTexture(tex, isColor) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildFallbackDataTexture(rgba, isColor) {
  const data = new Uint8Array(rgba);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  return configureTexture(tex, isColor);
}

/**
 * Generates seamless wood planks (oak or walnut) with organic cathedral grain,
 * plank-to-plank hue variance, recessed bevel seams, and micro-pore bump/roughness.
 */
function buildWoodPlanks(size, {
  seed,
  baseRgb,
  darkRgb,
  plankRows,
  plankCols,
  roughBase,
  roughRange,
  grainFreq,
  ringStrength
}) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const rng = createRng(seed);
  const fbm = createFbm(seed + 11, 3, 8);
  const fineNoise = createTileableNoise(64, seed + 37);

  const rowH = size / plankRows;
  const colW = size / plankCols;

  const plankVariations = [];
  for (let row = 0; row < plankRows; row += 1) {
    const rowArr = [];
    for (let col = 0; col < plankCols; col += 1) {
      rowArr.push({
        tone: (rng() - 0.5) * 26,
        warmth: (rng() - 0.5) * 14,
        phase: rng() * Math.PI * 2,
        knotX: rng(),
        knotY: 0.25 + rng() * 0.5,
        hasKnot: rng() < 0.35
      });
    }
    plankVariations.push(rowArr);
  }

  for (let y = 0; y < size; y += 1) {
    const rowFloat = y / rowH;
    const rowIdx = Math.floor(rowFloat) % plankRows;
    const localY = rowFloat - Math.floor(rowFloat);
    const staggerOffset = (rowIdx % 2) * 0.5 + ((rowIdx % 3) * 0.19);
    const seamDistY = Math.min(localY * rowH, (1 - localY) * rowH);

    for (let x = 0; x < size; x += 1) {
      const colFloat = ((x / colW) + staggerOffset) % plankCols;
      const colIdx = Math.floor(colFloat) % plankCols;
      const localX = colFloat - Math.floor(colFloat);
      const seamDistX = Math.min(localX * colW, (1 - localX) * colW);

      const plank = plankVariations[rowIdx][colIdx];
      const u = x / size;
      const v = y / size;

      const n = fbm(u * 1.5, v * 5.0);
      const pore = fineNoise(u * 4.0, v * 1.0);

      let knotPull = 0;
      if (plank.hasKnot) {
        const dx = (localX - plank.knotX) * 1.6;
        const dy = (localY - plank.knotY) * 0.9;
        const dist = Math.hypot(dx, dy);
        knotPull = Math.exp(-dist * dist * 28) * 1.8;
      }

      const grainWave = Math.sin(
        (localY * grainFreq + n * 4.2 + knotPull) * Math.PI * 2 + plank.phase
      );
      const ring = 0.5 + 0.5 * grainWave;
      const fiber = Math.sin(u * Math.PI * 24 + n * 6.0) * 0.08;
      const grainT = Math.max(0, Math.min(1, ring * ringStrength + pore * 0.28 + fiber));

      // Seam darkening and bevel depth
      const seamDist = Math.min(seamDistY, seamDistX);
      const seamFactor = seamDist < 2.2 ? seamDist / 2.2 : 1.0;
      const seamShade = lerp(0.42, 1.0, seamFactor);

      const r = lerp(baseRgb[0], darkRgb[0], grainT) + plank.tone + plank.warmth * 0.6;
      const g = lerp(baseRgb[1], darkRgb[1], grainT) + plank.tone + plank.warmth * 0.2;
      const b = lerp(baseRgb[2], darkRgb[2], grainT) + plank.tone - plank.warmth * 0.4;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(r * seamShade);
      cImg.data[idx + 1] = clampByte(g * seamShade);
      cImg.data[idx + 2] = clampByte(b * seamShade);
      cImg.data[idx + 3] = 255;

      const bumpVal = clampByte((0.68 - grainT * 0.22 + (pore - 0.5) * 0.14) * seamFactor * 255);
      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;

      const roughVal = clampByte(
        (roughBase + grainT * roughRange + (1 - seamFactor) * 0.35) * 255
      );
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates herringbone oak parquet flooring for living spaces.
 */
function buildHerringboneWood(size, seed = 404) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fineNoise = createTileableNoise(64, seed + 17);
  const grainNoise = createFbm(seed + 53, 3, 12);

  // Use integer grid cells (4x4 macro cells, each divided into 2:1 ratio parquet blocks)
  const unit = size / 8; // 64px per unit width on 512px canvas (block is 2x1 units)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // Integer tiling in rotated-like stepped herringbone coordinates
      const gx = x / unit;
      const gy = y / unit;

      const diag = Math.floor(gx + gy);
      // Alternating diagonal bands of horizontal (2x1) and vertical (1x2) blocks
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const parity = ((ix - iy) % 2 + 2) % 2;

      let plankId = 0;
      let localAlong = 0;
      let localAcross = 0;
      let edgeDist = 1;

      if (parity === 0) {
        // Horizontal 2x1 plank shifted by row
        const bx = Math.floor((gx + (iy % 2)) * 0.5);
        plankId = bx * 31 + iy * 17;
        localAlong = (((gx + (iy % 2)) * 0.5) % 1 + 1) % 1;
        localAcross = gy - iy;
        const dx = Math.min(localAlong * 2 * unit, (1 - localAlong) * 2 * unit);
        const dy = Math.min(localAcross * unit, (1 - localAcross) * unit);
        edgeDist = Math.min(dx, dy);
      } else {
        const by = Math.floor((gy + (ix % 2)) * 0.5);
        plankId = ix * 37 + by * 13 + 7;
        localAlong = (((gy + (ix % 2)) * 0.5) % 1 + 1) % 1;
        localAcross = gx - ix;
        const dx = Math.min(localAcross * unit, (1 - localAcross) * unit);
        const dy = Math.min(localAlong * 2 * unit, (1 - localAlong) * 2 * unit);
        edgeDist = Math.min(dx, dy);
      }

      const hash = Math.abs(Math.sin(plankId * 12.9898) * 43758.5453) % 1;
      const tone = (hash - 0.5) * 22;
      const u = x / size;
      const v = y / size;

      const n = grainNoise(u * 2, v * 2);
      const grainWave = Math.sin((localAcross * 5.5 + n * 2.5 + hash * 4.0) * Math.PI * 2);
      const grainT = Math.max(0, Math.min(1, 0.5 + 0.35 * grainWave + (fineNoise(u * 4, v * 4) - 0.5) * 0.2));

      const seam = edgeDist < 1.8 ? edgeDist / 1.8 : 1.0;
      const seamShade = lerp(0.50, 1.0, seam);

      const base = [194, 152, 102];
      const dark = [148, 108, 66];
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte((lerp(base[0], dark[0], grainT) + tone) * seamShade);
      cImg.data[idx + 1] = clampByte((lerp(base[1], dark[1], grainT) + tone * 0.85) * seamShade);
      cImg.data[idx + 2] = clampByte((lerp(base[2], dark[2], grainT) + tone * 0.65) * seamShade);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte((0.68 - grainT * 0.16) * seam * 255);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.40 + grainT * 0.14 + (1 - seam) * 0.38) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;

      void diag;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates ceramic / limestone tiles with recessed grout lines and subtle mineral veining.
 */
function buildCeramicTile(size, {
  seed,
  cols,
  rows,
  stagger,
  tileRgbA,
  tileRgbB,
  groutRgb,
  groutPx,
  tileRough,
  veinStrength
}) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fbm = createFbm(seed, 3, 8);
  const fine = createTileableNoise(64, seed + 29);
  const rng = createRng(seed + 5);

  const tileVar = [];
  for (let r = 0; r < rows; r += 1) {
    const arr = [];
    for (let c = 0; c < cols; c += 1) {
      arr.push({
        t: rng(),
        shift: (rng() - 0.5) * 10
      });
    }
    tileVar.push(arr);
  }

  const cellW = size / cols;
  const cellH = size / rows;

  for (let y = 0; y < size; y += 1) {
    const rf = y / cellH;
    const row = Math.floor(rf) % rows;
    const ly = rf - Math.floor(rf);
    const dyPx = Math.min(ly * cellH, (1 - ly) * cellH);
    const offset = stagger && (row % 2 === 1) ? 0.5 : 0.0;

    for (let x = 0; x < size; x += 1) {
      const cf = ((x / cellW) + offset) % cols;
      const col = Math.floor(cf) % cols;
      const lx = cf - Math.floor(cf);
      const dxPx = Math.min(lx * cellW, (1 - lx) * cellW);

      const distEdge = Math.min(dxPx, dyPx);
      const groutMask = distEdge < groutPx ? 0 : Math.min(1, (distEdge - groutPx) / 2.0);

      const u = x / size;
      const v = y / size;
      const n = fbm(u * 2.0, v * 2.0);
      const speck = fine(u * 4.0, v * 4.0);
      const tv = tileVar[row][col];

      const vein = Math.sin((u * 3.5 + v * 2.2 + n * 2.6 + tv.t * 4.0) * Math.PI);
      const mixT = Math.max(0, Math.min(1, 0.35 + 0.45 * n + vein * veinStrength));

      const tr = lerp(tileRgbA[0], tileRgbB[0], mixT) + tv.shift + (speck - 0.5) * 8;
      const tg = lerp(tileRgbA[1], tileRgbB[1], mixT) + tv.shift + (speck - 0.5) * 8;
      const tb = lerp(tileRgbA[2], tileRgbB[2], mixT) + tv.shift + (speck - 0.5) * 8;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(lerp(groutRgb[0] + (speck - 0.5) * 10, tr, groutMask));
      cImg.data[idx + 1] = clampByte(lerp(groutRgb[1] + (speck - 0.5) * 10, tg, groutMask));
      cImg.data[idx + 2] = clampByte(lerp(groutRgb[2] + (speck - 0.5) * 10, tb, groutMask));
      cImg.data[idx + 3] = 255;

      const bump = clampByte(lerp(60, 215 + (n - 0.5) * 20, groutMask));
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      const rough = clampByte(lerp(0.92, tileRough + (speck - 0.5) * 0.08, groutMask) * 255);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates warm architectural lime-plaster wall texture with subtle trowel relief.
 */
function buildPlasterWall(size, seed = 109) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fbm = createFbm(seed, 4, 8);
  const fine = createTileableNoise(64, seed + 41);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n = fbm(u * 2.0, v * 2.0);
      const trowel = fbm(u * 3.0 + 0.25, v * 1.5);
      const micro = fine(u * 4.0, v * 4.0);

      const shade = (n - 0.5) * 14 + (trowel - 0.5) * 8 + (micro - 0.5) * 5;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(241 + shade);
      cImg.data[idx + 1] = clampByte(234 + shade * 0.96);
      cImg.data[idx + 2] = clampByte(221 + shade * 0.9);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte(130 + (trowel - 0.5) * 70 + (micro - 0.5) * 35);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.83 + (micro - 0.5) * 0.12) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates painted horizontal timber clapboard siding with crisp lap bevels and wood grain.
 */
function buildExteriorSiding(size, seed = 211) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const boards = 8;
  const boardH = size / boards;
  const fbm = createFbm(seed, 3, 10);
  const fine = createTileableNoise(64, seed + 19);
  const rng = createRng(seed + 7);
  const boardShift = Array.from({ length: boards }, () => (rng() - 0.5) * 8);

  for (let y = 0; y < size; y += 1) {
    const bf = y / boardH;
    const bIdx = Math.floor(bf) % boards;
    const ly = bf - Math.floor(bf); // 0 = top tucked edge, 1 = bottom protruding lip

    // Bottom edge casts crisp shadow under the overlapping lip; subtle highlight at lower reveal
    const bevelTilt = lerp(0.84, 1.07, ly);
    const lipShadow = ly < 0.09 ? lerp(0.42, 0.94, ly / 0.09) : 1.0;
    const bumpSlope = ly < 0.09 ? lerp(40, 112, ly / 0.09) : lerp(122, 240, ly);

    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 2.0, v * 4.0);
      const grain = Math.sin((ly * 11 + n * 2.5 + bIdx * 1.7) * Math.PI) * 0.5 + 0.5;
      const micro = fine(u * 4.0, v * 2.0);

      // Warm sage-oatmeal timber clapboard palette with crisp architectural contrast
      const tone = boardShift[bIdx] + (grain - 0.5) * 11 + (micro - 0.5) * 6;
      const r = (214 + tone) * bevelTilt * lipShadow;
      const g = (207 + tone * 0.96) * bevelTilt * lipShadow;
      const b = (190 + tone * 0.88) * bevelTilt * lipShadow;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(r);
      cImg.data[idx + 1] = clampByte(g);
      cImg.data[idx + 2] = clampByte(b);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte(bumpSlope + (grain - 0.5) * 18);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.68 + (micro - 0.5) * 0.14 + (1 - lipShadow) * 0.25) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates architectural dark charcoal-slate staggered roof shingles.
 */
function buildRoofShingle(size, seed = 313) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  const rng = createRng(seed);
  const fine = createTileableNoise(128, seed + 23);

  const tabs = [];
  for (let r = 0; r < rows; r += 1) {
    const arr = [];
    for (let c = 0; c < cols; c += 1) {
      arr.push({
        tone: (rng() - 0.5) * 20,
        warm: (rng() - 0.5) * 8,
        height: 0.75 + rng() * 0.25
      });
    }
    tabs.push(arr);
  }

  for (let y = 0; y < size; y += 1) {
    const rf = y / rowH;
    const row = Math.floor(rf) % rows;
    const ly = rf - Math.floor(rf);
    const stagger = (row % 2) * 0.5 + ((row % 3) * 0.17);
    const edgeShadeY = ly < 0.10 ? lerp(0.35, 1.0, ly / 0.10) : lerp(0.92, 1.04, ly);

    for (let x = 0; x < size; x += 1) {
      const cf = ((x / colW) + stagger) % cols;
      const col = Math.floor(cf) % cols;
      const lx = cf - Math.floor(cf);
      const slit = Math.min(lx * colW, (1 - lx) * colW);
      const slitMask = slit < 2.0 ? slit / 2.0 : 1.0;

      const tab = tabs[row][col];
      const u = x / size;
      const v = y / size;
      const granule = fine(u * 4.0, v * 4.0);

      const base = [58, 63, 72];
      const shade = edgeShadeY * lerp(0.55, 1.0, slitMask);
      const gDelta = (granule - 0.5) * 18;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte((base[0] + tab.tone + tab.warm + gDelta) * shade);
      cImg.data[idx + 1] = clampByte((base[1] + tab.tone + gDelta) * shade);
      cImg.data[idx + 2] = clampByte((base[2] + tab.tone - tab.warm * 0.5 + gDelta) * shade);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte((tab.height * 180 + granule * 55) * (ly < 0.10 ? 0.35 : 1.0) * slitMask);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.82 + (granule - 0.5) * 0.14) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates stacked dry-laid fieldstone masonry for hearth and exterior chimney.
 */
function buildStoneHearth(size, seed = 521) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const rng = createRng(seed);
  const fbm = createFbm(seed + 13, 3, 12);

  // Fill deep mortar base
  cCtx.fillStyle = '#5f5951';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#262626';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ededed';
  rCtx.fillRect(0, 0, size, size);

  const stonePalette = [
    [146, 138, 126],
    [122, 117, 110],
    [164, 148, 128],
    [110, 108, 106],
    [152, 132, 112],
    [130, 128, 118]
  ];

  const rows = 9;
  const rowH = size / rows;

  for (let r = 0; r < rows; r += 1) {
    let cursor = -(rng() * 35);
    while (cursor < size) {
      const stoneW = 54 + rng() * 68;
      const stoneH = rowH * (0.82 + rng() * 0.14);
      const yPos = r * rowH + (rowH - stoneH) * 0.5;
      const col = stonePalette[Math.floor(rng() * stonePalette.length)];
      const brighten = (rng() - 0.5) * 20;
      const cr = clampByte(col[0] + brighten);
      const cg = clampByte(col[1] + brighten);
      const cb = clampByte(col[2] + brighten);
      const bumpShade = clampByte(165 + rng() * 75);
      const roughShade = clampByte((0.76 + rng() * 0.16) * 255);

      const drawStoneWrapped = (ox) => {
        const pad = 3.5;
        const x0 = ox + pad;
        const y0 = yPos + pad * 0.6;
        const w = Math.max(8, stoneW - pad * 2);
        const h = Math.max(8, stoneH - pad * 1.2);
        const rad = Math.min(7, w * 0.2, h * 0.25);

        const traceRounded = (ctx) => {
          ctx.beginPath();
          ctx.moveTo(x0 + rad, y0);
          ctx.lineTo(x0 + w - rad, y0);
          ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rad);
          ctx.lineTo(x0 + w, y0 + h - rad);
          ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - rad, y0 + h);
          ctx.lineTo(x0 + rad, y0 + h);
          ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - rad);
          ctx.lineTo(x0, y0 + rad);
          ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
          ctx.closePath();
        };

        const grad = cCtx.createLinearGradient(x0, y0, x0, y0 + h);
        grad.addColorStop(0, `rgb(${clampByte(cr + 16)},${clampByte(cg + 16)},${clampByte(cb + 14)})`);
        grad.addColorStop(0.5, `rgb(${cr},${cg},${cb})`);
        grad.addColorStop(1, `rgb(${clampByte(cr - 22)},${clampByte(cg - 22)},${clampByte(cb - 20)})`);
        traceRounded(cCtx);
        cCtx.fillStyle = grad;
        cCtx.fill();

        traceRounded(bCtx);
        bCtx.fillStyle = `rgb(${bumpShade},${bumpShade},${bumpShade})`;
        bCtx.fill();

        traceRounded(rCtx);
        rCtx.fillStyle = `rgb(${roughShade},${roughShade},${roughShade})`;
        rCtx.fill();
      };

      drawStoneWrapped(cursor);
      if (cursor < 0) drawStoneWrapped(cursor + size);
      if (cursor + stoneW > size) drawStoneWrapped(cursor - size);

      cursor += stoneW;
    }
  }

  // Add mineral surface grain over entire stone canvas seamlessly
  const cImg = cCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n = (fbm(u * 4.0, v * 4.0) - 0.5) * 28;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(cImg.data[idx] + n);
      cImg.data[idx + 1] = clampByte(cImg.data[idx + 1] + n);
      cImg.data[idx + 2] = clampByte(cImg.data[idx + 2] + n);
      bImg.data[idx] = clampByte(bImg.data[idx] + n * 1.1);
      bImg.data[idx + 1] = bImg.data[idx];
      bImg.data[idx + 2] = bImg.data[idx];
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates lush botanical garden lawn with layered blades and organic soil/clover mottling.
 */
function buildGrass(size, seed = 617) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fbm = createFbm(seed, 4, 8);
  const fine = createTileableNoise(128, seed + 31);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const patch = fbm(u * 1.5, v * 1.5);
      const meadow = fbm(u * 3.0 + 0.37, v * 3.0 + 0.19);
      const tuft = fine(u * 3.0, v * 3.0);

      const r = lerp(66, 114, patch) + (meadow - 0.5) * 14 + (tuft - 0.5) * 18;
      const g = lerp(108, 156, patch) + (meadow - 0.5) * 16 + (tuft - 0.5) * 24;
      const b = lerp(46, 74, patch) + (meadow - 0.5) * 8 + (tuft - 0.5) * 14;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(r);
      cImg.data[idx + 1] = clampByte(g);
      cImg.data[idx + 2] = clampByte(b);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte(95 + tuft * 110 + patch * 35);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.86 + (1 - tuft) * 0.1) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Overlay crisp tileable grass blades
  const rng = createRng(seed + 88);
  cCtx.lineWidth = 1.4;
  for (let i = 0; i < 1800; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 4 + rng() * 7;
    const lean = (rng() - 0.5) * 4;
    const tone = rng();
    const col = tone > 0.65
      ? 'rgba(138, 174, 84, 0.42)'
      : tone > 0.25
        ? 'rgba(72, 112, 48, 0.40)'
        : 'rgba(54, 86, 38, 0.35)';

    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const px = x + dx;
        const py = y + dy;
        if (px < -10 || px > size + 10 || py < -10 || py > size + 10) continue;
        cCtx.strokeStyle = col;
        cCtx.beginPath();
        cCtx.moveTo(px, py);
        cCtx.lineTo(px + lean, py - len);
        cCtx.stroke();
      }
    }
  }

  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates warm crushed gravel and stone garden pathway texture.
 */
function buildGravelPath(size, seed = 719) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const rng = createRng(seed);

  cCtx.fillStyle = '#b4aa98';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  const colors = [
    [196, 186, 168],
    [172, 162, 148],
    [212, 200, 180],
    [146, 138, 128],
    [186, 168, 144]
  ];

  for (let i = 0; i < 2200; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 2.0 + rng() * 4.5;
    const ry = 1.6 + rng() * 3.5;
    const rot = rng() * Math.PI;
    const c = colors[Math.floor(rng() * colors.length)];
    const bump = clampByte(115 + rng() * 125);
    const rough = clampByte((0.8 + rng() * 0.16) * 255);

    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const px = x + dx;
        const py = y + dy;
        if (px < -10 || px > size + 10 || py < -10 || py > size + 10) continue;
        cCtx.save();
        cCtx.translate(px, py);
        cCtx.rotate(rot);
        cCtx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        cCtx.beginPath();
        cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.restore();

        bCtx.save();
        bCtx.translate(px, py);
        bCtx.rotate(rot);
        bCtx.fillStyle = `rgb(${bump},${bump},${bump})`;
        bCtx.beginPath();
        bCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.restore();

        rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
        rCtx.fillRect(px - rx, py - ry, rx * 2, ry * 2);
      }
    }
  }

  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates tactile woven linen/boucle upholstery fabric.
 */
function buildFabricSofa(size, seed = 823) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fbm = createFbm(seed, 3, 8);
  const fine = createTileableNoise(64, seed + 13);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const warp = Math.sin(x * Math.PI * 0.5);
      const weft = Math.sin(y * Math.PI * 0.5);
      const cell = ((Math.floor(x / 2) + Math.floor(y / 2)) & 1) === 0;
      const weave = cell ? warp : weft;
      const slub = fbm(u * 2, v * 2);
      const fuzz = fine(u * 4, v * 4);

      const shade = weave * 10 + (slub - 0.5) * 16 + (fuzz - 0.5) * 8;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(208 + shade);
      cImg.data[idx + 1] = clampByte(198 + shade * 0.95);
      cImg.data[idx + 2] = clampByte(181 + shade * 0.88);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte(128 + weave * 56 + (fuzz - 0.5) * 28);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.88 + (1 - weave * 0.5) * 0.06) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

/**
 * Generates warm patterned kilim/geometric area rug fabric with woven pile relief.
 */
function buildFabricRug(size, seed = 929) {
  const { colorCanvas, bumpCanvas, roughCanvas, cCtx, bCtx, rCtx } = createCanvasPair(size);
  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const fine = createTileableNoise(64, seed);
  const fbm = createFbm(seed + 7, 3, 8);

  const cream = [226, 215, 195];
  const terracotta = [166, 86, 64];
  const slate = [64, 84, 98];
  const ochre = [194, 152, 82];

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const borderX = Math.min(u, 1 - u);
      const borderY = Math.min(v, 1 - v);
      const border = Math.min(borderX, borderY);

      const dx = Math.abs(u - 0.5);
      const dy = Math.abs(v - 0.5);
      const diamond = dx + dy;
      const chevron = Math.abs((((u * 6) % 1) - 0.5) * 2) * 0.25 + ((v * 6) % 1);

      let col = cream;
      if (border < 0.06) {
        col = slate;
      } else if (border < 0.085) {
        col = ochre;
      } else if (border < 0.12) {
        col = terracotta;
      } else if (diamond < 0.24) {
        col = diamond < 0.12 ? ochre : terracotta;
      } else if (Math.abs(diamond - 0.34) < 0.03) {
        col = slate;
      } else if (chevron > 0.55 && chevron < 0.72) {
        col = (Math.floor(u * 6) + Math.floor(v * 6)) % 2 === 0 ? slate : terracotta;
      }

      const weave = ((x & 1) ^ (y & 1)) ? 6 : -6;
      const n = (fbm(u * 3, v * 3) - 0.5) * 14 + (fine(u * 6, v * 6) - 0.5) * 10;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = clampByte(col[0] + weave + n);
      cImg.data[idx + 1] = clampByte(col[1] + weave + n);
      cImg.data[idx + 2] = clampByte(col[2] + weave + n);
      cImg.data[idx + 3] = 255;

      const bVal = clampByte(132 + weave * 6 + n * 2);
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;

      const rVal = clampByte((0.91 + (fine(u * 4, v * 4) - 0.5) * 0.08) * 255);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { colorCanvas, bumpCanvas, roughCanvas };
}

function makePBRMaterial({
  canvases,
  fallbackRgba,
  roughness = 0.8,
  metalness = 0.0,
  bumpScale = 0.015,
  disposables
}) {
  let map;
  let bumpMap = null;
  let roughnessMap = null;

  if (canvases) {
    map = configureTexture(new THREE.CanvasTexture(canvases.colorCanvas), true);
    bumpMap = configureTexture(new THREE.CanvasTexture(canvases.bumpCanvas), false);
    roughnessMap = configureTexture(new THREE.CanvasTexture(canvases.roughCanvas), false);
    disposables.textures.push(map, bumpMap, roughnessMap);
  } else {
    map = buildFallbackDataTexture(fallbackRgba, true);
    disposables.textures.push(map);
  }

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    roughnessMap,
    bumpScale: bumpMap ? bumpScale : 0,
    roughness,
    metalness
  });

  // Expose convenient non-enumerable aliases so callers can treat entries
  // either as THREE.Material or as { map, bumpMap, roughnessMap, material }.
  Object.defineProperty(mat, 'material', { value: mat, enumerable: false });
  Object.defineProperty(mat, 'colorMap', { value: map, enumerable: false });

  disposables.materials.push(mat);
  return mat;
}

/**
 * Creates the full reusable procedural CanvasTexture PBR material library.
 */
export function createTextureLibrary() {
  const domReady = hasDomCanvas();
  const disposables = { textures: [], materials: [] };

  const oakWood = makePBRMaterial({
    canvases: domReady
      ? buildWoodPlanks(512, {
          seed: 101,
          baseRgb: [204, 159, 102],
          darkRgb: [138, 94, 48],
          plankRows: 6,
          plankCols: 2,
          roughBase: 0.40,
          roughRange: 0.18,
          grainFreq: 4.8,
          ringStrength: 0.74
        })
      : null,
    fallbackRgba: [182, 138, 86, 255],
    roughness: 0.85,
    bumpScale: 0.015,
    disposables
  });

  const walnutWood = makePBRMaterial({
    canvases: domReady
      ? buildWoodPlanks(512, {
          seed: 202,
          baseRgb: [104, 70, 46],
          darkRgb: [64, 40, 26],
          plankRows: 5,
          plankCols: 2,
          roughBase: 0.34,
          roughRange: 0.14,
          grainFreq: 5.5,
          ringStrength: 0.72
        })
      : null,
    fallbackRgba: [88, 56, 36, 255],
    roughness: 0.82,
    bumpScale: 0.01,
    disposables
  });

  const herringboneWood = makePBRMaterial({
    canvases: domReady ? buildHerringboneWood(512, 404) : null,
    fallbackRgba: [184, 142, 92, 255],
    roughness: 0.84,
    bumpScale: 0.012,
    disposables
  });

  const tileFloor = makePBRMaterial({
    canvases: domReady
      ? buildCeramicTile(512, {
          seed: 303,
          cols: 4,
          rows: 4,
          stagger: true,
          tileRgbA: [224, 219, 210],
          tileRgbB: [198, 192, 182],
          groutRgb: [132, 128, 122],
          groutPx: 2.2,
          tileRough: 0.30,
          veinStrength: 0.22
        })
      : null,
    fallbackRgba: [212, 206, 196, 255],
    roughness: 0.85,
    bumpScale: 0.014,
    disposables
  });

  const kitchenTile = makePBRMaterial({
    canvases: domReady
      ? buildCeramicTile(512, {
          seed: 309,
          cols: 4,
          rows: 4,
          stagger: false,
          tileRgbA: [232, 224, 208],
          tileRgbB: [214, 204, 184],
          groutRgb: [120, 112, 102],
          groutPx: 2.4,
          tileRough: 0.28,
          veinStrength: 0.12
        })
      : null,
    fallbackRgba: [224, 214, 196, 255],
    roughness: 0.85,
    bumpScale: 0.014,
    disposables
  });

  const plasterWall = makePBRMaterial({
    canvases: domReady ? buildPlasterWall(256, 109) : null,
    fallbackRgba: [241, 234, 221, 255],
    roughness: 0.96,
    bumpScale: 0.008,
    disposables
  });

  const exteriorSiding = makePBRMaterial({
    canvases: domReady ? buildExteriorSiding(512, 211) : null,
    fallbackRgba: [206, 198, 180, 255],
    roughness: 0.92,
    bumpScale: 0.025,
    disposables
  });

  const roofShingle = makePBRMaterial({
    canvases: domReady ? buildRoofShingle(256, 313) : null,
    fallbackRgba: [58, 63, 72, 255],
    roughness: 0.95,
    bumpScale: 0.028,
    disposables
  });

  const stoneHearth = makePBRMaterial({
    canvases: domReady ? buildStoneHearth(512, 521) : null,
    fallbackRgba: [138, 130, 120, 255],
    roughness: 0.95,
    bumpScale: 0.036,
    disposables
  });

  const grass = makePBRMaterial({
    canvases: domReady ? buildGrass(512, 617) : null,
    fallbackRgba: [92, 132, 62, 255],
    roughness: 0.96,
    bumpScale: 0.018,
    disposables
  });

  const gravelPath = makePBRMaterial({
    canvases: domReady ? buildGravelPath(256, 719) : null,
    fallbackRgba: [182, 172, 154, 255],
    roughness: 0.95,
    bumpScale: 0.024,
    disposables
  });

  const fabricSofa = makePBRMaterial({
    canvases: domReady ? buildFabricSofa(256, 823) : null,
    fallbackRgba: [208, 198, 181, 255],
    roughness: 0.96,
    bumpScale: 0.012,
    disposables
  });

  const fabricRug = makePBRMaterial({
    canvases: domReady ? buildFabricRug(512, 929) : null,
    fallbackRgba: [188, 132, 102, 255],
    roughness: 0.98,
    bumpScale: 0.014,
    disposables
  });

  return {
    oakWood,
    walnutWood,
    herringboneWood,
    tileFloor,
    kitchenTile,
    plasterWall,
    exteriorSiding,
    roofShingle,
    stoneHearth,
    grass,
    gravelPath,
    fabricSofa,
    fabricRug,
    dispose() {
      for (const tex of disposables.textures) {
        tex.dispose();
      }
      for (const mat of disposables.materials) {
        mat.dispose();
      }
      disposables.textures.length = 0;
      disposables.materials.length = 0;
    }
  };
}
