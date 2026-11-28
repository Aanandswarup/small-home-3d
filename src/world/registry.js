import { ROOMS, getRoomAt } from './constants.js';

/**
 * Creates the shared runtime registry coordinating geometry colliders,
 * raycast interactables, toggleable/mood lights, frame updaters, and room lookups.
 */
export function createWorldRegistry() {
  const colliders = [];
  const interactables = new Map();
  const lights = new Map();
  const updaters = [];
  const moodListeners = new Set();
  const meta = new Map();
  let currentMood = 'golden_hour';

  function tagInteractableHierarchy(object3d, id) {
    if (!object3d) return;
    if (object3d.userData) {
      object3d.userData.interactableId = id;
    }
    if (typeof object3d.traverse === 'function') {
      object3d.traverse((child) => {
        if (child && child.userData) {
          child.userData.interactableId = id;
        }
      });
    }
  }

  return {
    /**
     * Registers an axis-aligned bounding box collider.
     * Returns the mutable collider record so doors can toggle `collider.enabled`.
     */
    addCollider({ minX, maxX, minY = 0, maxY = 3.0, minZ, maxZ, tag = 'solid', enabled = true, id = null }) {
      const entry = {
        id: id ?? `collider_${colliders.length + 1}`,
        minX: Math.min(minX, maxX),
        maxX: Math.max(minX, maxX),
        minY: Math.min(minY, maxY),
        maxY: Math.max(minY, maxY),
        minZ: Math.min(minZ, maxZ),
        maxZ: Math.max(minZ, maxZ),
        tag,
        enabled: Boolean(enabled)
      };
      colliders.push(entry);
      return entry;
    },

    /**
     * Registers a collider from a THREE.Box3-compatible { min, max } bounds object.
     */
    addBox3Collider(box3, { tag = 'furniture', enabled = true, id = null, pad = 0 } = {}) {
      return this.addCollider({
        id,
        minX: box3.min.x - pad,
        maxX: box3.max.x + pad,
        minY: box3.min.y,
        maxY: box3.max.y,
        minZ: box3.min.z - pad,
        maxZ: box3.max.z + pad,
        tag,
        enabled
      });
    },

    getColliders() {
      return colliders;
    },

    getActiveColliders() {
      return colliders.filter((c) => c.enabled);
    },

    getCollidersByTag(tag) {
      return colliders.filter((c) => c.tag === tag);
    },

    /**
     * Registers a raycastable interactable object (door, lamp, fireplace, etc.).
     */
    addInteractable({ id, mesh, label, type = 'generic', state = {}, onInteract, range = null }) {
      if (!id) throw new Error('Interactable requires a unique id');
      const entry = {
        id,
        mesh,
        label,
        type,
        state: { ...state },
        onInteract,
        range
      };
      tagInteractableHierarchy(mesh, id);
      interactables.set(id, entry);
      return entry;
    },

    getInteractable(id) {
      return interactables.get(id) ?? null;
    },

    getInteractables() {
      return Array.from(interactables.values());
    },

    /**
     * Executes an interactable's callback by id and returns a serializable snapshot.
     */
    triggerInteract(id, context = {}) {
      const entry = interactables.get(id);
      if (!entry) return null;
      if (typeof entry.onInteract === 'function') {
        entry.onInteract(entry, context, this);
      }
      return {
        id: entry.id,
        label: entry.label,
        type: entry.type,
        state: { ...entry.state }
      };
    },

    /**
     * Registers a light for centralized toggling and Golden Hour / Cozy Night mood scaling.
     */
    registerLight({
      id,
      light,
      group = 'interior',
      roomId = null,
      baseIntensity = null,
      emissiveMeshes = [],
      emissiveOn = 1.6,
      initialOn = true
    }) {
      if (!id || !light) throw new Error('registerLight requires id and light');
      const base = baseIntensity ?? light.intensity ?? 1.0;
      const entry = {
        id,
        light,
        group,
        roomId,
        baseIntensity: base,
        emissiveMeshes: Array.isArray(emissiveMeshes) ? emissiveMeshes : [emissiveMeshes],
        emissiveOn,
        on: Boolean(initialOn),
        moodScale: 1.0
      };
      lights.set(id, entry);
      this._syncLightEntry(entry);
      return entry;
    },

    _syncLightEntry(entry) {
      const targetIntensity = entry.on ? entry.baseIntensity * entry.moodScale : 0;
      entry.light.intensity = targetIntensity;
      for (const mesh of entry.emissiveMeshes) {
        const mats = Array.isArray(mesh?.material) ? mesh.material : [mesh?.material];
        for (const mat of mats) {
          if (mat && 'emissiveIntensity' in mat) {
            mat.emissiveIntensity = entry.on ? entry.emissiveOn : 0;
          }
        }
      }
    },

    setLightState(id, on) {
      const entry = lights.get(id);
      if (!entry) return false;
      entry.on = Boolean(on);
      this._syncLightEntry(entry);
      return entry.on;
    },

    toggleLight(id) {
      const entry = lights.get(id);
      if (!entry) return false;
      return this.setLightState(id, !entry.on);
    },

    getLight(id) {
      return lights.get(id) ?? null;
    },

    getLights() {
      return Array.from(lights.values());
    },

    setLightMoodScales(scales = {}) {
      for (const entry of lights.values()) {
        if (entry.group === 'interior' && typeof scales.interiorLampScale === 'number') {
          entry.moodScale = scales.interiorLampScale;
        } else if (entry.group === 'porch' && typeof scales.porchLampScale === 'number') {
          entry.moodScale = scales.porchLampScale;
        } else if (entry.group === 'fireplace' && typeof scales.fireplaceScale === 'number') {
          entry.moodScale = scales.fireplaceScale;
        }
        this._syncLightEntry(entry);
      }
    },

    applyMood(moodName) {
      currentMood = moodName;
      for (const listener of moodListeners) {
        listener(moodName);
      }
      return currentMood;
    },

    getMood() {
      return currentMood;
    },

    onMoodChange(listener) {
      moodListeners.add(listener);
      return () => moodListeners.delete(listener);
    },

    /**
     * Registers a per-frame animation callback `(dt, elapsed, registry)`.
     */
    addUpdater(fn, tag = 'anim') {
      if (typeof fn !== 'function') return () => {};
      const item = { fn, tag };
      updaters.push(item);
      return () => {
        const idx = updaters.indexOf(item);
        if (idx >= 0) updaters.splice(idx, 1);
      };
    },

    update(dt, elapsed) {
      for (let i = 0; i < updaters.length; i += 1) {
        updaters[i].fn(dt, elapsed, this);
      }
    },

    getRooms() {
      return ROOMS.map((r) => ({ ...r, bounds: { ...r.bounds } }));
    },

    getRoomAt(x, z) {
      return getRoomAt(x, z);
    },

    setMeta(key, value) {
      meta.set(key, value);
    },

    getMeta(key) {
      return meta.get(key);
    }
  };
}
