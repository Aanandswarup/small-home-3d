import * as THREE from 'three';
import { PLAYER } from '../world/constants.js';

function isObjectVisible(obj) {
  let curr = obj;
  while (curr) {
    if (curr.visible === false) return false;
    curr = curr.parent;
  }
  return true;
}

function findInteractableId(obj) {
  let curr = obj;
  while (curr) {
    if (curr.userData && curr.userData.interactableId) {
      return curr.userData.interactableId;
    }
    curr = curr.parent;
  }
  return null;
}

function isInteractiveTextTarget(target) {
  if (!target || typeof target.tagName !== 'string') return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Center-screen and click raycast interaction controller for doors, lamps, and fireplace.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {ReturnType<import('../world/registry.js').createWorldRegistry>} registry
 * @param {HTMLElement} domElement
 */
export function createInteractionSystem(camera, registry, domElement) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(0, 0);
  const raycastTargets = [];
  const raycastHits = [];
  let focusedTarget = null;

  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownMoved = false;

  function getSceneRoot() {
    let root = camera;
    while (root && root.parent) {
      root = root.parent;
    }
    return root && root.isScene ? root : null;
  }

  function raycastAt(ndcX, ndcY) {
    if (!registry) return null;
    camera.updateMatrixWorld(true);
    ndc.set(ndcX, ndcY);
    raycaster.setFromCamera(ndc, camera);
    raycaster.near = 0.05;
    raycaster.far = PLAYER.interactDistance + 1.5;

    raycastTargets.length = 0;
    const sceneRoot = getSceneRoot();
    if (sceneRoot) {
      const children = sceneRoot.children;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child !== camera && child.visible && !child.isLight && !child.userData?.ignoreRaycast) {
          raycastTargets.push(child);
        }
      }
    } else {
      const items = registry.getInteractables();
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].mesh) raycastTargets.push(items[i].mesh);
      }
    }

    if (raycastTargets.length === 0) return null;

    raycastHits.length = 0;
    raycaster.intersectObjects(raycastTargets, true, raycastHits);
    for (let i = 0; i < raycastHits.length; i += 1) {
      const hit = raycastHits[i];
      const obj = hit.object;
      if (!obj || !obj.isMesh || obj.userData?.ignoreRaycast || !isObjectVisible(obj)) {
        continue;
      }

      const id = findInteractableId(obj);
      if (id) {
        const entry = registry.getInteractable(id);
        if (!entry) return null;
        const maxDist = entry.range ?? PLAYER.interactDistance;
        if (hit.distance <= maxDist) {
          return {
            id: entry.id,
            label: entry.label,
            type: entry.type,
            state: { ...entry.state },
            distance: hit.distance
          };
        }
        return null;
      }

      // Solid opaque geometry occludes any interactables behind it
      const mat = obj.material;
      const isTransparentGlass =
        mat &&
        !Array.isArray(mat) &&
        ((mat.transparent === true && mat.opacity < 0.5) || (mat.transmission ?? 0) > 0.5);
      if (!isTransparentGlass) {
        return null;
      }
    }

    return null;
  }

  function update() {
    focusedTarget = raycastAt(0, 0);
    return focusedTarget;
  }

  function getFocusedTarget() {
    if (!focusedTarget) return null;
    const live = registry?.getInteractable(focusedTarget.id);
    if (!live) return null;
    return {
      id: live.id,
      label: live.label,
      type: live.type,
      state: { ...live.state },
      distance: focusedTarget.distance
    };
  }

  function interact(id) {
    if (!registry || !id) return null;
    return registry.triggerInteract(id, { source: 'api' });
  }

  function interactFocused() {
    const current = update();
    if (!current) return null;
    return registry.triggerInteract(current.id, { source: 'user' });
  }

  function onKeyDown(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isInteractiveTextTarget(e.target)) return;
    if (e.code === 'KeyE') {
      interactFocused();
    }
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    pointerDownMoved = false;
  }

  function onPointerMove(e) {
    if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) >= 5) {
      pointerDownMoved = true;
    }
  }

  function onClick(e) {
    if (e.button !== 0) return;

    if (domElement && document.pointerLockElement === domElement) {
      interactFocused();
      return;
    }

    if (pointerDownMoved || !domElement || e.target !== domElement) {
      return;
    }

    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const clickX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const clickY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const hit = raycastAt(clickX, clickY);
    if (hit) {
      registry.triggerInteract(hit.id, { source: 'click' });
    }
  }

  window.addEventListener('keydown', onKeyDown);
  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('click', onClick);
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('click', onClick);
    }
  }

  return {
    update,
    getFocusedTarget,
    interact,
    interactFocused,
    dispose
  };
}
