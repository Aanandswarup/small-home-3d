import { MOOD_PRESETS, VIEWPOINTS } from './world/constants.js';
import { createWorldRegistry } from './world/registry.js';
import { createTextureLibrary } from './textures/proceduralTextures.js';
import { buildStructure } from './world/structure.js';
import { buildExterior } from './world/exterior.js';
import { buildLivingRoom } from './world/rooms/livingRoom.js';
import { buildKitchen } from './world/rooms/kitchen.js';
import { buildBedroom } from './world/rooms/bedroom.js';
import { buildBathroom } from './world/rooms/bathroom.js';
import { createRendererSystem } from './engine/renderer.js';
import { createLightingSystem } from './engine/lighting.js';
import { createPlayerController } from './engine/player.js';
import { createInteractionSystem } from './engine/interactions.js';
import { createHUD } from './engine/hud.js';

function hideLoadingOverlay(overlayEl, errorMessage = null) {
  if (!overlayEl) return;
  if (errorMessage) {
    const titleEl = overlayEl.querySelector('.loading-title');
    const subEl = overlayEl.querySelector('.loading-subtitle');
    if (titleEl) titleEl.textContent = 'Unable to launch 3D view';
    if (subEl) subEl.textContent = errorMessage;
    return;
  }
  overlayEl.classList.add('hidden');
}

function bootstrap() {
  const containerEl = document.getElementById('canvas-container');
  const hudRootEl = document.getElementById('hud-root');
  const loadingOverlayEl = document.getElementById('loading-overlay');

  if (!containerEl) {
    throw new Error('Missing #canvas-container mount element');
  }

  const rendererSystem = createRendererSystem(containerEl);
  const { renderer, scene, camera } = rendererSystem;

  const registry = createWorldRegistry();
  const textures = createTextureLibrary();

  buildStructure(scene, registry, textures);
  buildExterior(scene, registry, textures);
  buildLivingRoom(scene, registry, textures);
  buildKitchen(scene, registry, textures);
  buildBedroom(scene, registry, textures);
  buildBathroom(scene, registry, textures);

  const lighting = createLightingSystem(scene, registry);
  const player = createPlayerController(camera, renderer.domElement, registry);
  const interactions = createInteractionSystem(camera, registry, renderer.domElement);
  const hud = createHUD(hudRootEl, { registry, player, lighting, interactions });

  function syncExposure(moodName) {
    const preset = MOOD_PRESETS[moodName] || MOOD_PRESETS.golden_hour;
    renderer.toneMappingExposure = preset.exposure;
  }

  const unsubscribeMood = registry.onMoodChange((moodName) => {
    syncExposure(moodName);
  });

  // Start at Golden Hour overlooking the Front Porch & Exterior approach
  lighting.setMood('golden_hour');
  syncExposure(lighting.getMood());

  const startVp = VIEWPOINTS.porch_exterior;
  player.teleportTo(
    startVp.position.x,
    startVp.position.y,
    startVp.position.z,
    startVp.yaw,
    startVp.pitch
  );

  let elapsed = 0;
  let lastTime = performance.now();
  let rafId = null;

  function renderNow() {
    interactions.update();
    hud.update();
    rendererSystem.render();
  }

  // Initial synchronous frame before dismissing loading overlay
  registry.update(0, 0);
  lighting.update(0, 0);
  renderNow();
  hideLoadingOverlay(loadingOverlayEl);

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const rawDt = (now - lastTime) * 0.001;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.1);
    elapsed += dt;

    player.update(dt);
    interactions.update();
    registry.update(dt, elapsed);
    lighting.update(dt, elapsed);
    hud.update();
    rendererSystem.render();
  }

  rafId = requestAnimationFrame(animate);

  function dispose() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    unsubscribeMood();
    hud.dispose();
    interactions.dispose();
    player.dispose();
    lighting.dispose();
    textures.dispose?.();
    rendererSystem.dispose();
  }

  window.addEventListener('beforeunload', dispose, { once: true });

  window.__HOME_WORLD__ = {
    teleportTo(x, y = null, z = 0, yaw = 0, pitch = 0) {
      player.teleportTo(x, y, z, yaw, pitch);
      renderNow();
      return this.getPlayerState();
    },

    teleportViewpoint(id) {
      const vp = VIEWPOINTS[id];
      if (!vp) return null;
      player.teleportTo(vp.position.x, vp.position.y, vp.position.z, vp.yaw, vp.pitch);
      renderNow();
      return this.getPlayerState();
    },

    getPlayerState() {
      return {
        ...player.getState(),
        mood: lighting.getMood()
      };
    },

    getRooms() {
      return registry.getRooms();
    },

    getViewpoints() {
      return VIEWPOINTS;
    },

    getInteractables() {
      return registry.getInteractables().map(({ id, label, type, state }) => ({
        id,
        label,
        type,
        state: { ...state }
      }));
    },

    interact(id) {
      const res = interactions.interact(id);
      registry.update(0.016, elapsed);
      renderNow();
      return res;
    },

    setMood(mood) {
      const next = lighting.setMood(mood);
      syncExposure(next);
      renderNow();
      return next;
    },

    stepMove(dir, dt = 1 / 60) {
      player.stepMove(dir, dt);
      renderNow();
      return this.getPlayerState();
    },

    walkTo(x, z, opts = {}) {
      const res = player.walkTo(x, z, opts);
      renderNow();
      return {
        arrived: res.arrived,
        distanceRemaining: res.distanceRemaining,
        state: {
          ...res.state,
          mood: lighting.getMood()
        }
      };
    },

    getFocusedInteractable() {
      return interactions.getFocusedTarget();
    },

    getCollidersCount() {
      return registry.getActiveColliders().length;
    },

    getRenderInfo() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures
      };
    }
  };
}

try {
  bootstrap();
} catch (error) {
  console.error('[SmallHome3D] Bootstrap failed:', error);
  hideLoadingOverlay(
    document.getElementById('loading-overlay'),
    error?.message || 'Unexpected initialization error'
  );
}
