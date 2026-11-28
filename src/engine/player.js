import * as THREE from 'three';
import {
  EXTERIOR_BOUNDS,
  PLAYER,
  getFloorHeightAt
} from '../world/constants.js';

const MAX_SUBSTEP_DT = 0.025;
const MIN_PITCH = -1.35;
const MAX_PITCH = 1.35;
const LOOK_SENSITIVITY = 0.0022;
const DRAG_SENSITIVITY = 0.0032;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isInteractiveTextTarget(target) {
  if (!target || typeof target.tagName !== 'string') return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * First-person free-roam player controller with Pointer Lock + drag-look fallback,
 * WASD/Arrow + Shift movement, sub-stepped circle-vs-AABB sliding collision,
 * smooth elevation stepping, and programmatic navigation helpers.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {HTMLElement} domElement
 * @param {ReturnType<import('../world/registry.js').createWorldRegistry>} registry
 */
export function createPlayerController(camera, domElement, registry) {
  const position = new THREE.Vector3(0, getFloorHeightAt(0, 0), 0);
  const _camPos = new THREE.Vector3();
  const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _collisionOut = { x: 0, z: 0 };

  let yaw = 0;
  let pitch = 0;
  let bobTimer = 0;
  let bobOffsetY = 0;

  const keys = new Set();
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragDistance = 0;

  camera.rotation.order = 'YXZ';

  function syncCameraTransform() {
    _camPos.set(position.x, position.y + PLAYER.eyeHeight + bobOffsetY, position.z);
    _camEuler.set(pitch, yaw, 0, 'YXZ');
    camera.position.copy(_camPos);
    camera.rotation.copy(_camEuler);
    camera.updateMatrixWorld(true);
  }

  function resolveCollisions(px, pz, feetY, out) {
    const r = PLAYER.radius;
    const minBoundX = EXTERIOR_BOUNDS.minX + r;
    const maxBoundX = EXTERIOR_BOUNDS.maxX - r;
    const minBoundZ = EXTERIOR_BOUNDS.minZ + r;
    const maxBoundZ = EXTERIOR_BOUNDS.maxZ - r;

    const colliders = registry ? registry.getColliders() : [];
    const playerTop = feetY + PLAYER.height;
    const playerStepBase = feetY + PLAYER.stepHeight;

    let x = clamp(px, minBoundX, maxBoundX);
    let z = clamp(pz, minBoundZ, maxBoundZ);

    for (let iter = 0; iter < 3; iter += 1) {
      for (let i = 0; i < colliders.length; i += 1) {
        const c = colliders[i];
        // Ignore disabled colliders, headers above head height, and floor slabs below step height
        if (!c.enabled || c.minY >= playerTop || c.maxY <= playerStepBase) {
          continue;
        }

        const closestX = clamp(x, c.minX, c.maxX);
        const closestZ = clamp(z, c.minZ, c.maxZ);
        const dx = x - closestX;
        const dz = z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq > 1e-10) {
          if (distSq < r * r) {
            const dist = Math.sqrt(distSq);
            const push = r - dist;
            x += (dx / dist) * push;
            z += (dz / dist) * push;
          }
        } else {
          // Circle center fell inside AABB: push out along nearest face
          const dLeft = x - c.minX;
          const dRight = c.maxX - x;
          const dTop = z - c.minZ;
          const dBottom = c.maxZ - z;
          const minFace = Math.min(dLeft, dRight, dTop, dBottom);

          if (minFace === dLeft) {
            x = c.minX - r;
          } else if (minFace === dRight) {
            x = c.maxX + r;
          } else if (minFace === dTop) {
            z = c.minZ - r;
          } else {
            z = c.maxZ + r;
          }
        }
      }

      x = clamp(x, minBoundX, maxBoundX);
      z = clamp(z, minBoundZ, maxBoundZ);
    }

    out.x = x;
    out.z = z;
    return out;
  }

  function advanceXZ(worldMoveX, worldMoveZ, subDt, allowHeadBob, movingSpeed) {
    const nextX = position.x + worldMoveX * subDt;
    const nextZ = position.z + worldMoveZ * subDt;

    resolveCollisions(nextX, nextZ, position.y, _collisionOut);
    position.x = _collisionOut.x;
    position.z = _collisionOut.z;

    const targetFloorY = getFloorHeightAt(position.x, position.z);
    const blend = 1 - Math.exp(-16 * subDt);
    position.y += (targetFloorY - position.y) * blend;
    if (Math.abs(targetFloorY - position.y) < 0.0005) {
      position.y = targetFloorY;
    }

    if (allowHeadBob && movingSpeed > 0.1) {
      bobTimer += subDt * (movingSpeed > PLAYER.walkSpeed + 0.4 ? 11.5 : 8.5);
      bobOffsetY = Math.sin(bobTimer) * 0.016;
    } else {
      bobOffsetY *= Math.exp(-12 * subDt);
      if (Math.abs(bobOffsetY) < 0.0004) bobOffsetY = 0;
    }
  }

  function moveLocalSubstepped(forwardAxis, rightAxis, sprint, totalDt, allowHeadBob) {
    if (totalDt <= 0) return;

    let f = forwardAxis;
    let r = rightAxis;
    const mag = Math.hypot(f, r);
    if (mag > 1) {
      f /= mag;
      r /= mag;
    }

    const speed = sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    // Canonical basis from constants.js:
    // Forward XZ = (-sin(yaw), -cos(yaw)), Right XZ = (cos(yaw), -sin(yaw))
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const dirX = -sinY * f + cosY * r;
    const dirZ = -cosY * f - sinY * r;
    const vx = dirX * speed;
    const vz = dirZ * speed;
    const movingSpeed = mag > 1e-4 ? speed : 0;

    const steps = Math.max(1, Math.ceil(totalDt / MAX_SUBSTEP_DT));
    const subDt = totalDt / steps;
    for (let s = 0; s < steps; s += 1) {
      advanceXZ(vx, vz, subDt, allowHeadBob, movingSpeed);
    }
    syncCameraTransform();
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isInteractiveTextTarget(e.target)) return;
    keys.add(e.code);
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onWindowBlur() {
    keys.clear();
    isDragging = false;
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    if (document.pointerLockElement === domElement) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragDistance = 0;
  }

  function onPointerMove(e) {
    if (document.pointerLockElement === domElement) {
      // Guard against occasional pointer-lock spike on initial lock acquisition
      const mx = clamp(e.movementX || 0, -140, 140);
      const my = clamp(e.movementY || 0, -140, 140);
      yaw -= mx * LOOK_SENSITIVITY;
      pitch = clamp(pitch - my * LOOK_SENSITIVITY, MIN_PITCH, MAX_PITCH);
      syncCameraTransform();
      return;
    }

    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    dragDistance += Math.hypot(dx, dy);

    yaw -= dx * DRAG_SENSITIVITY;
    pitch = clamp(pitch - dy * DRAG_SENSITIVITY, MIN_PITCH, MAX_PITCH);
    syncCameraTransform();
  }

  function onPointerUp(e) {
    if (e.button !== 0) return;
    const wasTap = isDragging && dragDistance < 5;
    isDragging = false;

    if (wasTap && document.pointerLockElement !== domElement && e.target === domElement) {
      try {
        const maybePromise = domElement.requestPointerLock?.();
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Pointer lock may be unavailable in headless or embedded contexts; drag-look remains active.
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }

  function update(dt) {
    const frameDt = clamp(dt || 0, 0, 0.1);
    if (frameDt <= 0) return;

    let forward = 0;
    let right = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) right += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) right -= 1;

    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

    if (forward !== 0 || right !== 0) {
      moveLocalSubstepped(forward, right, sprint, frameDt, true);
    } else if (bobOffsetY !== 0 || Math.abs(position.y - getFloorHeightAt(position.x, position.z)) > 0.0005) {
      advanceXZ(0, 0, frameDt, false, 0);
      syncCameraTransform();
    }
  }

  function teleportTo(x, y = null, z = 0, nextYaw = 0, nextPitch = 0) {
    let tx = x;
    let ty = y;
    let tz = z;
    let tyaw = nextYaw;
    let tpitch = nextPitch;

    if (typeof x === 'object' && x !== null) {
      tx = x.x ?? 0;
      ty = x.y ?? null;
      tz = x.z ?? 0;
      tyaw = x.yaw ?? 0;
      tpitch = x.pitch ?? 0;
    }

    const clampedX = clamp(tx, EXTERIOR_BOUNDS.minX, EXTERIOR_BOUNDS.maxX);
    const clampedZ = clamp(tz, EXTERIOR_BOUNDS.minZ, EXTERIOR_BOUNDS.maxZ);
    const resolvedY = ty == null ? getFloorHeightAt(clampedX, clampedZ) : ty;

    position.set(clampedX, resolvedY, clampedZ);
    yaw = Number.isFinite(tyaw) ? tyaw : 0;
    pitch = clamp(Number.isFinite(tpitch) ? tpitch : 0, MIN_PITCH, MAX_PITCH);
    bobTimer = 0;
    bobOffsetY = 0;
    syncCameraTransform();
    return getState();
  }

  function stepMove(dir, dt = 1 / 60) {
    let forward = 0;
    let right = 0;
    let sprint = false;

    if (typeof dir === 'string') {
      const normalized = dir.toLowerCase();
      if (normalized === 'forward' || normalized === 'w') forward = 1;
      else if (normalized === 'backward' || normalized === 'back' || normalized === 's') forward = -1;
      else if (normalized === 'right' || normalized === 'd') right = 1;
      else if (normalized === 'left' || normalized === 'a') right = -1;
    } else if (dir && typeof dir === 'object') {
      forward = Number(dir.forward) || 0;
      right = Number(dir.right) || 0;
      sprint = Boolean(dir.sprint);
    }

    bobOffsetY = 0;
    moveLocalSubstepped(forward, right, sprint, Math.max(0, dt), false);
    return getState();
  }

  function walkTo(targetX, targetZ, opts = {}) {
    const {
      maxSteps = 500,
      stepDt = opts.dt ?? MAX_SUBSTEP_DT,
      tolerance = 0.25,
      sprint = false,
      faceTarget = false
    } = opts;

    const clampedTargetX = clamp(targetX, EXTERIOR_BOUNDS.minX + PLAYER.radius, EXTERIOR_BOUNDS.maxX - PLAYER.radius);
    const clampedTargetZ = clamp(targetZ, EXTERIOR_BOUNDS.minZ + PLAYER.radius, EXTERIOR_BOUNDS.maxZ - PLAYER.radius);
    const speed = sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const effectiveStepDt = Math.min(MAX_SUBSTEP_DT, Math.max(0.005, stepDt));

    bobOffsetY = 0;
    let stalledSteps = 0;

    for (let step = 0; step < maxSteps; step += 1) {
      const dx = clampedTargetX - position.x;
      const dz = clampedTargetZ - position.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= tolerance) {
        syncCameraTransform();
        return {
          arrived: true,
          distanceRemaining: dist,
          state: getState()
        };
      }

      if (faceTarget) {
        yaw = Math.atan2(-dx, -dz);
      }

      const moveSpeed = Math.min(speed, dist / effectiveStepDt);
      const vx = (dx / dist) * moveSpeed;
      const vz = (dz / dist) * moveSpeed;

      const prevX = position.x;
      const prevZ = position.z;
      advanceXZ(vx, vz, effectiveStepDt, false, moveSpeed);

      const moved = Math.hypot(position.x - prevX, position.z - prevZ);
      if (moved < 0.001) {
        stalledSteps += 1;
        if (stalledSteps >= 12) {
          break;
        }
      } else {
        stalledSteps = 0;
      }
    }

    syncCameraTransform();
    const distanceRemaining = Math.hypot(clampedTargetX - position.x, clampedTargetZ - position.z);
    return {
      arrived: distanceRemaining <= tolerance,
      distanceRemaining,
      state: getState()
    };
  }

  function getState() {
    const room = registry ? registry.getRoomAt(position.x, position.z) : null;
    return {
      position: { x: position.x, y: position.y, z: position.z },
      eyePosition: {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z
      },
      yaw,
      pitch,
      roomId: room?.id ?? 'yard',
      roomName: room?.name ?? 'Garden Yard',
      pointerLocked: document.pointerLockElement === domElement
    };
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    }
    keys.clear();
  }

  syncCameraTransform();

  return {
    update,
    teleportTo,
    stepMove,
    walkTo,
    getState,
    dispose
  };
}
