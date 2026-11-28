/**
 * Canonical spatial constants, floorplan layout, wall/opening definitions,
 * door hinges, viewpoint presets, mood lighting presets, and pure spatial helpers.
 *
 * Coordinate system:
 * - Right-handed, Y-up, 1 unit = 1 meter.
 * - +X = East (right when facing North), -X = West
 * - +Z = South (Front of house), -Z = North (Back of house)
 * - Yaw = 0, Pitch = 0 faces North (-Z); rotation order = 'YXZ'
 *   Forward XZ = (-Math.sin(yaw), 0, -Math.cos(yaw))
 *   Right XZ   = ( Math.cos(yaw), 0, -Math.sin(yaw))
 */

export const COORDINATE_SYSTEM = {
  up: 'Y',
  units: 'meters',
  forwardYawZero: '-Z',
  rightYawZero: '+X',
  rotationOrder: 'YXZ'
};

export const PLAYER = {
  eyeHeight: 1.65,
  radius: 0.35,
  height: 1.80,
  walkSpeed: 3.4,
  sprintSpeed: 5.2,
  stepHeight: 0.25,
  interactDistance: 2.75
};

export const ELEVATIONS = {
  yard: -0.18,
  porch: 0.0,
  interiorFloor: 0.0,
  ceiling: 3.0,
  roofEave: 3.05,
  roofRidge: 4.9
};

export const HOUSE_BOUNDS = {
  minX: -6.0,
  maxX: 6.0,
  minZ: -5.0,
  maxZ: 5.0,
  width: 12.0,
  depth: 10.0
};

export const EXTERIOR_BOUNDS = {
  minX: -9.0,
  maxX: 9.0,
  minZ: -8.2,
  maxZ: 9.6,
  width: 18.0,
  depth: 17.8
};

export const GROUND_VISUAL_SIZE = {
  width: 44.0,
  depth: 44.0
};

export const WALL_THICKNESS = {
  exterior: 0.20,
  interior: 0.16
};

export const PORCHES = {
  front_porch: {
    id: 'front_porch',
    name: 'Front Porch',
    minX: -4.5,
    maxX: 2.5,
    minZ: 5.0,
    maxZ: 7.2,
    floorY: 0.0,
    roofHeight: 2.85,
    steps: { minX: -2.0, maxX: -0.6, minZ: 7.2, maxZ: 7.9 }
  },
  back_patio: {
    id: 'back_patio',
    name: 'Back Patio',
    minX: -5.5,
    maxX: -0.2,
    minZ: -7.2,
    maxZ: -5.0,
    floorY: 0.0,
    roofHeight: 2.75,
    steps: { minX: -3.5, maxX: -2.1, minZ: -7.9, maxZ: -7.2 }
  }
};

export const ROOMS = [
  {
    id: 'living_room',
    name: 'Living Room',
    category: 'interior',
    bounds: { minX: -6.0, maxX: 2.0, minZ: 0.2, maxZ: 5.0 },
    floorY: 0.0,
    ceilingY: 3.0
  },
  {
    id: 'kitchen_dining',
    name: 'Kitchen & Dining',
    category: 'interior',
    bounds: { minX: -6.0, maxX: 0.2, minZ: -5.0, maxZ: 0.2 },
    floorY: 0.0,
    ceilingY: 3.0
  },
  {
    id: 'hallway',
    name: 'Hallway',
    category: 'interior',
    bounds: { minX: 0.2, maxX: 2.0, minZ: -5.0, maxZ: 0.2 },
    floorY: 0.0,
    ceilingY: 3.0
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    category: 'interior',
    bounds: { minX: 2.0, maxX: 6.0, minZ: -1.4, maxZ: 5.0 },
    floorY: 0.0,
    ceilingY: 3.0
  },
  {
    id: 'bathroom',
    name: 'Bathroom',
    category: 'interior',
    bounds: { minX: 2.0, maxX: 6.0, minZ: -5.0, maxZ: -1.4 },
    floorY: 0.0,
    ceilingY: 3.0
  },
  {
    id: 'front_porch',
    name: 'Front Porch',
    category: 'porch',
    bounds: { minX: -4.5, maxX: 2.5, minZ: 5.0, maxZ: 7.2 },
    floorY: 0.0,
    ceilingY: 2.85
  },
  {
    id: 'back_patio',
    name: 'Back Patio',
    category: 'porch',
    bounds: { minX: -5.5, maxX: -0.2, minZ: -7.2, maxZ: -5.0 },
    floorY: 0.0,
    ceilingY: 2.75
  },
  {
    id: 'yard',
    name: 'Garden Yard',
    category: 'exterior',
    bounds: { ...EXTERIOR_BOUNDS },
    floorY: -0.18,
    ceilingY: null
  }
];

export const ROOMS_BY_ID = Object.fromEntries(ROOMS.map((room) => [room.id, room]));

/**
 * Canonical exterior and interior walls.
 * - orientation: 'x' runs along X at fixed Z = center; 'z' runs along Z at fixed X = center.
 * - openings: ordered intervals along wall axis.
 */
export const WALLS = [
  {
    id: 'ext_south',
    kind: 'exterior',
    orientation: 'x',
    center: 4.9,
    thickness: WALL_THICKNESS.exterior,
    start: -6.0,
    end: 6.0,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'win_living_front_west', type: 'window', start: -4.8, end: -2.8, bottomY: 0.65, topY: 2.25 },
      { id: 'door_front', type: 'door', start: -2.0, end: -0.8, bottomY: 0.0, topY: 2.25 },
      { id: 'win_living_front_east', type: 'window', start: 0.2, end: 1.4, bottomY: 0.65, topY: 2.25 },
      { id: 'win_bedroom_front', type: 'window', start: 3.0, end: 5.0, bottomY: 0.65, topY: 2.25 }
    ]
  },
  {
    id: 'ext_north',
    kind: 'exterior',
    orientation: 'x',
    center: -4.9,
    thickness: WALL_THICKNESS.exterior,
    start: -6.0,
    end: 6.0,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'win_kitchen_sink', type: 'window', start: -5.2, end: -3.9, bottomY: 1.05, topY: 2.25 },
      { id: 'door_back', type: 'door', start: -3.4, end: -2.2, bottomY: 0.0, topY: 2.25 },
      { id: 'win_dining_back', type: 'window', start: -1.6, end: -0.3, bottomY: 0.70, topY: 2.25 },
      { id: 'win_hall_back', type: 'window', start: 0.6, end: 1.6, bottomY: 0.65, topY: 2.25 },
      { id: 'win_bathroom_back', type: 'window', start: 3.4, end: 4.8, bottomY: 1.15, topY: 2.25, frosted: true }
    ]
  },
  {
    id: 'ext_west',
    kind: 'exterior',
    orientation: 'z',
    center: -5.9,
    thickness: WALL_THICKNESS.exterior,
    start: -4.8,
    end: 4.8,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'win_kitchen_west', type: 'window', start: -3.4, end: -1.6, bottomY: 1.05, topY: 2.25 },
      { id: 'win_living_west', type: 'window', start: 0.4, end: 1.3, bottomY: 0.75, topY: 2.25 }
    ]
  },
  {
    id: 'ext_east',
    kind: 'exterior',
    orientation: 'z',
    center: 5.9,
    thickness: WALL_THICKNESS.exterior,
    start: -4.8,
    end: 4.8,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'win_bathroom_east', type: 'window', start: -4.0, end: -2.6, bottomY: 1.15, topY: 2.25, frosted: true },
      { id: 'win_bedroom_east', type: 'window', start: 0.2, end: 2.0, bottomY: 0.70, topY: 2.25 }
    ]
  },
  {
    id: 'int_living_div',
    kind: 'interior',
    orientation: 'x',
    center: 0.2,
    thickness: WALL_THICKNESS.interior,
    start: -5.8,
    end: 1.92,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'arch_living_kitchen', type: 'arch', start: -5.0, end: -1.6, bottomY: 0.0, topY: 2.50 },
      { id: 'arch_living_hall', type: 'arch', start: 0.28, end: 1.92, bottomY: 0.0, topY: 2.50 }
    ]
  },
  {
    id: 'int_hall_west',
    kind: 'interior',
    orientation: 'z',
    center: 0.2,
    thickness: WALL_THICKNESS.interior,
    start: -4.8,
    end: 0.12,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'arch_kitchen_hall', type: 'arch', start: -3.2, end: -1.9, bottomY: 0.0, topY: 2.35 }
    ]
  },
  {
    id: 'int_hall_east',
    kind: 'interior',
    orientation: 'z',
    center: 2.0,
    thickness: WALL_THICKNESS.interior,
    start: -4.8,
    end: 4.8,
    height: ELEVATIONS.ceiling,
    openings: [
      { id: 'door_bathroom', type: 'door', start: -3.8, end: -2.6, bottomY: 0.0, topY: 2.22 },
      { id: 'door_bedroom', type: 'door', start: -1.2, end: 0.0, bottomY: 0.0, topY: 2.22 }
    ]
  },
  {
    id: 'int_bed_bath',
    kind: 'interior',
    orientation: 'x',
    center: -1.4,
    thickness: WALL_THICKNESS.interior,
    start: 2.08,
    end: 5.8,
    height: ELEVATIONS.ceiling,
    openings: []
  }
];

function spanToBox(wall, spanStart, spanEnd, minY, maxY, part, opening = null) {
  const halfT = wall.thickness * 0.5;
  if (wall.orientation === 'x') {
    return {
      minX: spanStart,
      maxX: spanEnd,
      minY,
      maxY,
      minZ: wall.center - halfT,
      maxZ: wall.center + halfT,
      wallId: wall.id,
      kind: wall.kind,
      part,
      openingId: opening?.id ?? null
    };
  }
  return {
    minX: wall.center - halfT,
    maxX: wall.center + halfT,
    minY,
    maxY,
    minZ: spanStart,
    maxZ: spanEnd,
    wallId: wall.id,
    kind: wall.kind,
    part,
    openingId: opening?.id ?? null
  };
}

/**
 * Returns exact solid wall visual slabs (piers, window sills, lintel headers)
 * leaving door, arch, and window glass apertures accurately open.
 */
export function computeWallVisualBoxes(wall) {
  const boxes = [];
  const openings = [...(wall.openings || [])].sort((a, b) => a.start - b.start);
  let cursor = wall.start;

  for (const opening of openings) {
    if (opening.start > cursor + 1e-4) {
      boxes.push(spanToBox(wall, cursor, opening.start, 0.0, wall.height, 'pier'));
    }
    if (opening.bottomY > 1e-4) {
      boxes.push(spanToBox(wall, opening.start, opening.end, 0.0, opening.bottomY, 'sill', opening));
    }
    if (opening.topY < wall.height - 1e-4) {
      boxes.push(spanToBox(wall, opening.start, opening.end, opening.topY, wall.height, 'header', opening));
    }
    cursor = Math.max(cursor, opening.end);
  }

  if (wall.end > cursor + 1e-4) {
    boxes.push(spanToBox(wall, cursor, wall.end, 0.0, wall.height, 'pier'));
  }

  return boxes;
}

/**
 * Returns exact static collision AABBs for a wall:
 * - Piers and windows collide full height [0, wall.height].
 * - Doorways and arches only collide above opening.topY so the player walks cleanly underneath.
 */
export function computeWallColliderBoxes(wall) {
  const boxes = [];
  const openings = [...(wall.openings || [])].sort((a, b) => a.start - b.start);
  let cursor = wall.start;

  for (const opening of openings) {
    if (opening.start > cursor + 1e-4) {
      boxes.push(spanToBox(wall, cursor, opening.start, 0.0, wall.height, 'pier'));
    }
    if (opening.type === 'window') {
      boxes.push(spanToBox(wall, opening.start, opening.end, 0.0, wall.height, 'window_solid', opening));
    } else if (opening.topY < wall.height - 1e-4) {
      boxes.push(spanToBox(wall, opening.start, opening.end, opening.topY, wall.height, 'header', opening));
    }
    cursor = Math.max(cursor, opening.end);
  }

  if (wall.end > cursor + 1e-4) {
    boxes.push(spanToBox(wall, cursor, wall.end, 0.0, wall.height, 'pier'));
  }

  return boxes;
}

/**
 * Hinged doors specification.
 * Leaf mesh extends from local X = 0 to +width.
 * rotation.y = baseAngle when closed; baseAngle + openDelta when open.
 */
export const DOORS = [
  {
    id: 'door_front',
    label: 'Front Door',
    wallId: 'ext_south',
    hinge: { x: -1.96, y: 0.0, z: 4.84 },
    width: 1.12,
    height: 2.22,
    thickness: 0.05,
    baseAngle: 0,
    openDelta: 1.48,
    initialOpen: false,
    style: 'entry_glass',
    closedCollider: { minX: -2.0, maxX: -0.8, minY: 0.0, maxY: 2.25, minZ: 4.80, maxZ: 5.00 }
  },
  {
    id: 'door_back',
    label: 'Back Patio Door',
    wallId: 'ext_north',
    hinge: { x: -3.36, y: 0.0, z: -4.84 },
    width: 1.12,
    height: 2.22,
    thickness: 0.05,
    baseAngle: 0,
    openDelta: -1.48,
    initialOpen: false,
    style: 'french_glass',
    closedCollider: { minX: -3.4, maxX: -2.2, minY: 0.0, maxY: 2.25, minZ: -5.00, maxZ: -4.80 }
  },
  {
    id: 'door_bedroom',
    label: 'Bedroom Door',
    wallId: 'int_hall_east',
    hinge: { x: 2.04, y: 0.0, z: -1.16 },
    width: 1.12,
    height: 2.18,
    thickness: 0.045,
    baseAngle: -Math.PI / 2,
    openDelta: 1.45,
    initialOpen: true,
    style: 'interior_wood',
    closedCollider: { minX: 1.92, maxX: 2.08, minY: 0.0, maxY: 2.22, minZ: -1.2, maxZ: 0.0 }
  },
  {
    id: 'door_bathroom',
    label: 'Bathroom Door',
    wallId: 'int_hall_east',
    hinge: { x: 2.04, y: 0.0, z: -2.64 },
    width: 1.12,
    height: 2.18,
    thickness: 0.045,
    baseAngle: Math.PI / 2,
    openDelta: -1.45,
    initialOpen: false,
    style: 'interior_wood',
    closedCollider: { minX: 1.92, maxX: 2.08, minY: 0.0, maxY: 2.22, minZ: -3.8, maxZ: -2.6 }
  }
];

/**
 * Computes YXZ yaw and pitch from eye position `from` toward look target `to`.
 */
export function yawPitchToTarget(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const horiz = Math.hypot(dx, dz) || 1e-6;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.max(-1.35, Math.min(1.35, Math.atan2(dy, horiz)));
  return { yaw, pitch };
}

function makeViewpoint(id, label, feetPos, lookTarget, description) {
  const eyePos = { x: feetPos.x, y: feetPos.y + PLAYER.eyeHeight, z: feetPos.z };
  const { yaw, pitch } = yawPitchToTarget(eyePos, lookTarget);
  return {
    id,
    label,
    description,
    position: { ...feetPos },
    eyePosition: eyePos,
    yaw,
    pitch
  };
}

export const VIEWPOINTS = {
  porch_exterior: makeViewpoint(
    'porch_exterior',
    'Front Porch & Exterior',
    { x: -2.5, y: ELEVATIONS.yard, z: 9.0 },
    { x: -0.2, y: 1.8, z: 4.5 },
    'Front garden approach framing the porch, front door, gable roof, and windows'
  ),
  living_room: makeViewpoint(
    'living_room',
    'Living Room',
    { x: 0.9, y: ELEVATIONS.interiorFloor, z: 3.9 },
    { x: -4.6, y: 1.2, z: 2.2 },
    'Warm living room seating area facing the stone fireplace and kitchen archway'
  ),
  kitchen_dining: makeViewpoint(
    'kitchen_dining',
    'Kitchen & Dining',
    { x: -1.1, y: ELEVATIONS.interiorFloor, z: -0.6 },
    { x: -4.5, y: 1.1, z: -3.6 },
    'Dining table, L-shaped kitchen cabinetry, sink window, and back patio door'
  ),
  bedroom: makeViewpoint(
    'bedroom',
    'Bedroom',
    { x: 2.7, y: ELEVATIONS.interiorFloor, z: -0.5 },
    { x: 4.8, y: 1.1, z: 1.8 },
    'Cozy bedroom looking across the queen bed, bedside lamps, and sunny reading nook'
  ),
  bathroom: makeViewpoint(
    'bathroom',
    'Bathroom',
    { x: 2.7, y: ELEVATIONS.interiorFloor, z: -3.2 },
    { x: 5.0, y: 1.1, z: -3.6 },
    'Spa bathroom featuring vanity mirror, soaking tub, and glass walk-in shower'
  ),
  hallway_overview: makeViewpoint(
    'hallway_overview',
    'Hallway Overview',
    { x: 1.1, y: ELEVATIONS.interiorFloor, z: -4.1 },
    { x: 0.8, y: 1.2, z: 2.5 },
    'Central hallway spine linking Kitchen, Bathroom, Bedroom, and Living Room'
  ),
  back_patio: makeViewpoint(
    'back_patio',
    'Back Patio & Yard',
    { x: -2.8, y: ELEVATIONS.yard, z: -8.0 },
    { x: -2.8, y: 1.5, z: -4.5 },
    'Backyard garden approach looking at the patio deck and French kitchen door'
  )
};

export const VIEWPOINT_LIST = Object.values(VIEWPOINTS);

export const MOOD_PRESETS = {
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    skyTop: 0x3b6fa6,
    skyHorizon: 0xf4a86e,
    skyGround: 0x4b5842,
    fogColor: 0xe6b58f,
    fogDensity: 0.011,
    sunColor: 0xffc17d,
    sunIntensity: 2.6,
    sunPosition: { x: -14, y: 9.5, z: 13 },
    hemiSky: 0xffd7b0,
    hemiGround: 0x4d5a42,
    hemiIntensity: 0.85,
    ambientIntensity: 0.25,
    exposure: 1.05,
    interiorLampScale: 0.65,
    porchLampScale: 0.45,
    fireplaceScale: 0.9
  },
  cozy_night: {
    id: 'cozy_night',
    label: 'Cozy Night',
    skyTop: 0x0a1228,
    skyHorizon: 0x1e2c4f,
    skyGround: 0x0d121a,
    fogColor: 0x15203b,
    fogDensity: 0.014,
    sunColor: 0x8fb0ff,
    sunIntensity: 0.55,
    sunPosition: { x: 12, y: 15, z: -10 },
    hemiSky: 0x2b3e6b,
    hemiGround: 0x181c24,
    hemiIntensity: 0.42,
    ambientIntensity: 0.14,
    exposure: 1.12,
    interiorLampScale: 1.25,
    porchLampScale: 1.35,
    fireplaceScale: 1.25
  }
};

/**
 * Returns the canonical walkable floor elevation (feet Y) at world (x, z).
 * Smoothly ramps along front porch steps and back patio steps.
 */
export function getFloorHeightAt(x, z) {
  if (
    x >= HOUSE_BOUNDS.minX &&
    x <= HOUSE_BOUNDS.maxX &&
    z >= HOUSE_BOUNDS.minZ &&
    z <= HOUSE_BOUNDS.maxZ
  ) {
    return ELEVATIONS.interiorFloor;
  }

  const fp = PORCHES.front_porch;
  if (x >= fp.minX && x <= fp.maxX && z >= fp.minZ && z <= fp.maxZ) {
    return fp.floorY;
  }
  if (x >= fp.steps.minX && x <= fp.steps.maxX && z > fp.steps.minZ && z <= fp.steps.maxZ) {
    const t = (z - fp.steps.minZ) / (fp.steps.maxZ - fp.steps.minZ);
    return fp.floorY + t * (ELEVATIONS.yard - fp.floorY);
  }

  const bp = PORCHES.back_patio;
  if (x >= bp.minX && x <= bp.maxX && z >= bp.minZ && z <= bp.maxZ) {
    return bp.floorY;
  }
  if (x >= bp.steps.minX && x <= bp.steps.maxX && z >= bp.steps.minZ && z < bp.steps.maxZ) {
    const t = (bp.steps.maxZ - z) / (bp.steps.maxZ - bp.steps.minZ);
    return bp.floorY + t * (ELEVATIONS.yard - bp.floorY);
  }

  return ELEVATIONS.yard;
}

/**
 * Resolves the room/zone object containing (x, z), prioritizing interior & porch zones over yard.
 */
export function getRoomAt(x, z) {
  for (const room of ROOMS) {
    if (room.id === 'yard') continue;
    const b = room.bounds;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return room;
    }
  }
  return ROOMS_BY_ID.yard;
}
