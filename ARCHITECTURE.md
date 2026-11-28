# Small Home 3D — Module & Integration Architecture

This document defines the strict file ownership boundaries, canonical spatial contracts, module export signatures, and runtime verification API so parallel workers can build simultaneously with zero merge conflicts.

## 1. File Ownership Matrix

| Owner | Files |
|---|---|
| **architect** (Phase 1 complete) | `package.json`, `vite.config.js`, `index.html`, `README.md`, `ARCHITECTURE.md`, `src/world/constants.js`, `src/world/registry.js` |
| **structure** | `src/textures/proceduralTextures.js`, `src/world/structure.js`, `src/world/exterior.js` |
| **furnisher** | `src/world/rooms/livingRoom.js`, `src/world/rooms/kitchen.js`, `src/world/rooms/bedroom.js`, `src/world/rooms/bathroom.js` |
| **engine** | `src/engine/renderer.js`, `src/engine/lighting.js`, `src/engine/player.js`, `src/engine/interactions.js`, `src/engine/hud.js`, `src/main.js` (replaces build-smoke placeholder) |
| **verifier** | `tests/**` only (after implementation lands) |

> Workers must ONLY create/edit files they own. Read `src/world/constants.js` and `src/world/registry.js` as the single source of truth.

---

## 2. Coordinate System & Floorplan Rules

- **Coordinate Frame**: Right-handed Y-up, `1 unit = 1 meter`.
  - `+X` = East, `-X` = West, `+Z` = South (Front), `-Z` = North (Back).
  - Interior floor & porch top surface: `y = 0.0`. Yard terrain: `y = -0.18`. Ceiling: `y = 3.0`.
  - Camera rotation order: `'YXZ'`. At `yaw = 0, pitch = 0`, camera looks along `-Z` (North).
- **House Footprint**: `12.0m x 10.0m` (`X: [-6.0, +6.0]`, `Z: [-5.0, +5.0]`).
- **Walkable Exterior Bounds**: `18.0m x 17.8m` (`X: [-9.0, +9.0]`, `Z: [-8.2, +9.6]`).
- **Player Dimensions**: `PLAYER.eyeHeight = 1.65m`, `PLAYER.radius = 0.35m`, `PLAYER.height = 1.80m`.
- **Doorways & Circulation**: Every opening in `WALLS` is `>= 1.2m` wide (`1.2m` doors, `1.3m - 3.4m` archways). Furnisher must keep at least `0.9m` clear path through every doorway and around viewpoint locations in `VIEWPOINTS`.

---

## 3. Module Export Contracts

### Structure Worker

#### `src/textures/proceduralTextures.js`
```js
export function createTextureLibrary()
```
Returns an object containing reusable procedural `THREE.CanvasTexture` PBR materials/textures (with `THREE.RepeatWrapping` and `THREE.SRGBColorSpace` on color maps, plus matching bump/roughness maps where helpful) and a `dispose()` method:
- `oakWood`, `walnutWood`, `tileFloor`, `kitchenTile`, `plasterWall`, `exteriorSiding`, `roofShingle`, `stoneHearth`, `grass`, `gravelPath`, `fabricSofa`, `fabricRug`, `dispose()`

#### `src/world/structure.js`
```js
export function buildStructure(scene, registry, textures)
```
Responsibilities:
- Build interior floor slabs (wood/tile per room bounds in `ROOMS`), baseboards, ceiling, gable roof + overhangs, stone chimney stack, and porch decks/roofs/railings/steps matching `PORCHES` (leaving step approaches open!).
- Build all walls in `WALLS` using `computeWallVisualBoxes(wall)` and register static wall colliders using `computeWallColliderBoxes(wall)` via `registry.addCollider({ ...box, tag: 'wall' })`.
- Build window frames, sills, and semi-transparent glass panes (frosted where `opening.frosted` is true).
- Build all 4 hinged doors in `DOORS` (`door_front`, `door_back`, `door_bedroom`, `door_bathroom`):
  - Pivot group placed at `door.hinge`, leaf extending along `+X` from `0` to `door.width`.
  - Register closed collider via `registry.addCollider({ ...door.closedCollider, id: `col_${door.id}`, tag: 'door', enabled: !door.initialOpen })`.
  - Register interactable via `registry.addInteractable({ id: door.id, mesh: doorPivot, label: door.label, type: 'door', state: { open: door.initialOpen }, onInteract })` that toggles `state.open` and `collider.enabled = !state.open`.
  - Register smooth door-swing interpolation via `registry.addUpdater(...)`.
- Returns `{ rootGroup, doors, wallsGroup }`.

#### `src/world/exterior.js`
```js
export function buildExterior(scene, registry, textures)
```
Responsibilities:
- Build visual yard lawn (`GROUND_VISUAL_SIZE`), front stone walkway from `z = 9.6` to front porch steps (`z = 7.9`), stepping stones, back patio outdoor table/chairs & planters.
- Build perimeter garden fence at `EXTERIOR_BOUNDS` with solid colliders (`tag: 'fence'`) so player stays safely inside the yard, plus trees, hedges, flower beds, mailbox.
- Build interactive porch/patio wall lanterns (`lamp_porch`) registered with `registry.registerLight({ id: 'lamp_porch', group: 'porch', ... })` and `registry.addInteractable({ id: 'lamp_porch', type: 'lamp', label: 'Porch Lanterns', state: { on: true }, ... })`.
- Returns `{ rootGroup }`.

---

### Furnisher Worker

Each room module exports a single builder function and places all furniture strictly within its `ROOMS_BY_ID[...].bounds` (staying clear of `WALLS` thickness, door swing arcs, and `VIEWPOINTS` positions):

- `src/world/rooms/livingRoom.js`: `export function buildLivingRoom(scene, registry, textures)` -> `{ rootGroup }`
  - Must include: fireplace hearth + mantel + animated flickering fire (`light_fireplace` + `lamp_fireplace` / `fireplace` interactable), sofa, armchair, coffee table with props, area rug, TV/bookshelf credenza, framed art, window curtains, indoor plant, floating dust motes (`registry.addUpdater`), and interactive floor lamp (`id: 'lamp_living'`, `type: 'lamp'`, `group: 'interior'`). Register furniture colliders (`tag: 'furniture'`).
- `src/world/rooms/kitchen.js`: `export function buildKitchen(scene, registry, textures)` -> `{ rootGroup }`
  - Must include: L-shaped base cabinets & countertops along West (`x: -5.8..-5.0`) and North-West (`z: -4.8..-4.0`), sink/faucet under `win_kitchen_sink`, stove/oven + range hood, refrigerator, upper cabinets, dining table + 4 chairs in East dining zone, interactive dining pendant lamp (`id: 'lamp_kitchen'`, `type: 'lamp'`, `group: 'interior'`). Register furniture colliders.
- `src/world/rooms/bedroom.js`: `export function buildBedroom(scene, registry, textures)` -> `{ rootGroup }`
  - Must include: queen bed (headboard along East wall `x = 5.8`, clear of `win_bedroom_east` / `door_bedroom`), nightstands, interactive bedside lamp (`id: 'lamp_bedroom'`, `type: 'lamp'`, `group: 'interior'`), dresser/wardrobe along West wall (`z > 0.4`), sunny reading chair + small side table near front window, rug, curtains, wall art. Register furniture colliders.
- `src/world/rooms/bathroom.js`: `export function buildBathroom(scene, registry, textures)` -> `{ rootGroup }`
  - Must include: vanity cabinet with basin & mirror + interactive vanity light (`id: 'lamp_bathroom'`, `type: 'lamp'`, `group: 'interior'`), soaking tub with faucet, glass walk-in shower enclosure, toilet, towel rack, bath mat, plant. Register furniture colliders.

> Note for furnisher: Every major floor-standing piece (sofa, bed, table, counter, tub, wardrobe) must register an accurate `registry.addCollider` or `registry.addBox3Collider` (`tag: 'furniture'`) while keeping all doorways, `VIEWPOINTS` positions, and walking lanes (`>= 0.9m`) clear!

---

### Engine Worker

#### `src/engine/renderer.js`
```js
export function createRendererSystem(containerEl)
```
- Mounts `THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })` inside `containerEl` (`#canvas-container`), sets `SRGBColorSpace`, `ACESFilmicToneMapping`, soft `PCFSoftShadowMap`, pixel ratio capped at `Math.min(window.devicePixelRatio, 2)`.
- Creates `scene = new THREE.Scene()` and `camera = new THREE.PerspectiveCamera(65, w / h, 0.08, 120)` with `camera.rotation.order = 'YXZ'`.
- Handles window resize cleanly.
- Returns `{ renderer, scene, camera, resize, render, dispose }`.

#### `src/engine/lighting.js`
```js
export function createLightingSystem(scene, registry)
```
- Creates directional sun/moon light with shadow camera covering `[-14, 14]` around the house, `HemisphereLight`, `AmbientLight`, procedural gradient sky dome mesh, and `FogExp2`.
- Applies `MOOD_PRESETS.golden_hour` or `MOOD_PRESETS.cozy_night`, syncing `registry.setLightMoodScales(preset)` and `registry.applyMood(mood)`.
- Returns `{ setMood(mood), getMood(), update(dt, elapsed), sunLight, hemiLight }`.

#### `src/engine/player.js`
```js
export function createPlayerController(camera, domElement, registry)
```
- Pointer Lock mouse look + click-drag fallback when pointer lock is inactive (essential for automated browsers and trackpads).
- WASD / Arrow movement + Shift sprint, sub-stepped (`maxStepDt = 0.025s`) circle-vs-AABB sliding collision against `registry.getActiveColliders()` using `PLAYER.radius`, clamped strictly within `EXTERIOR_BOUNDS` inset by `PLAYER.radius`.
- Smoothly adjusts player feet `y` toward `getFloorHeightAt(x, z)`.
- Methods:
  - `update(dt)`
  - `teleportTo(x, y, z, yaw = 0, pitch = 0)` (if `y == null`, uses `getFloorHeightAt(x, z)`)
  - `stepMove(dir, dt)` (`dir` may be `{ forward, right, sprint }` or `'forward'|'backward'|'left'|'right'`)
  - `walkTo(x, z, opts)` (steps incrementally with collision checks toward `(x, z)`, returns `{ arrived, distanceRemaining, state }`)
  - `getState()` -> `{ position: { x, y, z }, eyePosition: { x, y, z }, yaw, pitch, roomId, roomName, pointerLocked }`

#### `src/engine/interactions.js`
```js
export function createInteractionSystem(camera, registry, domElement)
```
- Center-screen raycaster (`maxDistance = PLAYER.interactDistance`), traverses up `.parent` or reads `object.userData.interactableId`.
- Listens for `E` key and canvas click (when pointer locked, or direct raycast click) to invoke `registry.triggerInteract(id)`.
- Returns `{ update(), getFocusedTarget(), interact(id), interactFocused() }`.

#### `src/engine/hud.js`
```js
export function createHUD(rootEl, { registry, player, lighting, interactions })
```
- Renders unobtrusive glassmorphic HUD inside `#hud-root`:
  - Center crosshair + contextual `[E] <label>` interact prompt
  - Top-left current room badge (`Living Room`, etc.)
  - Top-right mood toggle button (`Golden Hour` / `Cozy Night`, also hotkey `M`) + controls help toggle (`H`)
  - Bottom viewpoint quick-teleport bar matching `VIEWPOINT_LIST` (`1`-`7` keys + clickable buttons)
- Returns `{ update(), dispose() }`.

#### `src/main.js`
- Boots `createRendererSystem`, `createWorldRegistry`, `createTextureLibrary`, `buildStructure`, `buildExterior`, `buildLivingRoom`, `buildKitchen`, `buildBedroom`, `buildBathroom`, `createLightingSystem`, `createPlayerController`, `createInteractionSystem`, `createHUD`.
- Initializes player at `VIEWPOINTS.porch_exterior` and mood at `'golden_hour'`.
- Runs `requestAnimationFrame` loop calling `player.update(dt)`, `interactions.update()`, `registry.update(dt, elapsed)`, `lighting.update(dt, elapsed)`, `hud.update()`, `rendererSystem.render()`.
- Hides `#loading-overlay` once initial frame is ready.
- Exposes `window.__HOME_WORLD__`:
  - `teleportTo(x, y, z, yaw, pitch)`
  - `teleportViewpoint(id)`
  - `getPlayerState()` (includes `mood` alongside player state)
  - `getRooms()`
  - `getViewpoints()`
  - `getInteractables()`
  - `interact(id)`
  - `setMood(mood)`
  - `stepMove(dir, dt)`
  - `walkTo(x, z, opts)`
