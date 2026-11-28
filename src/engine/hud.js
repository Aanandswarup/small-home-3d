import { VIEWPOINT_LIST } from '../world/constants.js';

const SHORT_VIEWPOINT_LABELS = {
  porch_exterior: 'Porch',
  living_room: 'Living Room',
  kitchen_dining: 'Kitchen',
  bedroom: 'Bedroom',
  bathroom: 'Bathroom',
  hallway_overview: 'Hallway',
  back_patio: 'Back Patio'
};

function formatInteractPrompt(target) {
  if (!target) return '';
  if (target.type === 'door') {
    const action = target.state?.open ? 'Close' : 'Open';
    return `${action} ${target.label}`;
  }
  if (target.type === 'lamp' || target.type === 'fireplace') {
    const action = target.state?.on ? 'Turn Off' : 'Turn On';
    return `${action} ${target.label}`;
  }
  return target.label || 'Interact';
}

function isInteractiveTextTarget(target) {
  if (!target || typeof target.tagName !== 'string') return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

const HUD_STYLES = `
  .sh-hud {
    position: fixed;
    inset: 0;
    pointer-events: none;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #f6f2eb;
  }

  .sh-glass {
    background: rgba(16, 21, 30, 0.56);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
  }

  .sh-top-left {
    position: absolute;
    top: 16px;
    left: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-radius: 999px;
  }

  .sh-room-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #f5b971;
    box-shadow: 0 0 10px rgba(245, 185, 113, 0.85);
    flex-shrink: 0;
  }

  .sh-room-name {
    font-size: 0.9rem;
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  .sh-look-hint {
    font-size: 0.72rem;
    color: rgba(246, 242, 235, 0.68);
    border-left: 1px solid rgba(255, 255, 255, 0.16);
    padding-left: 10px;
  }

  .sh-top-right {
    position: absolute;
    top: 16px;
    right: 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: auto;
  }

  .sh-btn {
    appearance: none;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(16, 21, 30, 0.56);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    color: #f6f2eb;
    border-radius: 999px;
    padding: 8px 13px;
    font-size: 0.82rem;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    transition: background 0.18s ease, border-color 0.18s ease, transform 0.12s ease;
  }

  .sh-btn:hover {
    background: rgba(28, 36, 50, 0.78);
    border-color: rgba(245, 185, 113, 0.52);
  }

  .sh-btn:active {
    transform: scale(0.97);
  }

  .sh-btn.active {
    background: rgba(245, 185, 113, 0.22);
    border-color: rgba(245, 185, 113, 0.65);
    color: #ffe8c7;
  }

  .sh-kbd {
    font-size: 0.66rem;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.88);
    letter-spacing: 0.02em;
  }

  .sh-help-panel {
    position: absolute;
    top: 62px;
    right: 16px;
    width: 268px;
    padding: 14px 16px;
    border-radius: 14px;
    pointer-events: auto;
    font-size: 0.8rem;
    line-height: 1.5;
    transition: opacity 0.18s ease, transform 0.18s ease;
  }

  .sh-help-panel.hidden {
    opacity: 0;
    pointer-events: none;
    transform: translateY(-6px);
  }

  .sh-help-title {
    font-size: 0.78rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #f5b971;
    margin-bottom: 8px;
  }

  .sh-help-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 3px 0;
    color: rgba(246, 242, 235, 0.86);
  }

  .sh-crosshair {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 7px;
    height: 7px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.88);
    box-shadow: 0 0 0 2px rgba(15, 20, 28, 0.35);
    transition: transform 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
  }

  .sh-crosshair.focused {
    transform: translate(-50%, -50%) scale(1.45);
    background: #f5b971;
    box-shadow: 0 0 0 3px rgba(245, 185, 113, 0.32);
  }

  .sh-interact-pill {
    position: absolute;
    left: 50%;
    top: calc(50% + 22px);
    transform: translateX(-50%) translateY(4px);
    padding: 7px 14px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.82rem;
    font-weight: 500;
    opacity: 0;
    transition: opacity 0.14s ease, transform 0.14s ease;
    white-space: nowrap;
  }

  .sh-interact-pill.visible {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }

  .sh-bottom-bar {
    position: absolute;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    display: flex;
    flex-wrap: nowrap;
    justify-content: center;
    align-items: center;
    gap: 4px;
    padding: 5px 8px;
    border-radius: 999px;
    pointer-events: auto;
    max-width: calc(100vw - 24px);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .sh-bottom-bar::-webkit-scrollbar {
    display: none;
  }

  .sh-vp-btn {
    appearance: none;
    border: 1px solid transparent;
    background: transparent;
    color: rgba(246, 242, 235, 0.82);
    border-radius: 999px;
    padding: 4px 9px;
    font-size: 0.74rem;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
    transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
    white-space: nowrap;
  }

  .sh-vp-btn:hover {
    background: rgba(255, 255, 255, 0.11);
    color: #ffffff;
  }

  .sh-vp-btn.active {
    background: rgba(245, 185, 113, 0.24);
    border-color: rgba(245, 185, 113, 0.55);
    color: #ffe8c7;
  }
`;

/**
 * Renders an unobtrusive glassmorphic HUD for room awareness, contextual interactions,
 * Golden Hour / Cozy Night mood switching, controls guide, and quick viewpoints.
 *
 * @param {HTMLElement} rootEl
 * @param {{ registry: any, player: any, lighting: any, interactions: any }} deps
 */
export function createHUD(rootEl, { registry, player, lighting, interactions }) {
  if (!rootEl) {
    return { update() {}, dispose() {} };
  }

  const styleEl = document.createElement('style');
  styleEl.textContent = HUD_STYLES;
  document.head.appendChild(styleEl);

  const wrapper = document.createElement('div');
  wrapper.className = 'sh-hud';

  wrapper.innerHTML = `
    <div class="sh-top-left sh-glass" data-hud="room-badge">
      <span class="sh-room-dot"></span>
      <span class="sh-room-name">Garden Yard</span>
      <span class="sh-look-hint">Click or drag to look</span>
    </div>

    <div class="sh-top-right">
      <button type="button" class="sh-btn" data-hud="mood-toggle" title="Toggle Golden Hour / Cozy Night">
        <span data-hud="mood-label">Golden Hour</span>
        <span class="sh-kbd">M</span>
      </button>
      <button type="button" class="sh-btn" data-hud="help-toggle" title="Toggle Controls Help">
        <span>Controls</span>
        <span class="sh-kbd">H</span>
      </button>
    </div>

    <div class="sh-help-panel sh-glass hidden" data-hud="help-panel">
      <div class="sh-help-title">Controls</div>
      <div class="sh-help-row"><span>Move</span><span class="sh-kbd">WASD / Arrows</span></div>
      <div class="sh-help-row"><span>Sprint</span><span class="sh-kbd">Shift</span></div>
      <div class="sh-help-row"><span>Look Around</span><span class="sh-kbd">Click / Drag</span></div>
      <div class="sh-help-row"><span>Interact</span><span class="sh-kbd">E / Click</span></div>
      <div class="sh-help-row"><span>Lighting Mood</span><span class="sh-kbd">M</span></div>
      <div class="sh-help-row"><span>Viewpoints</span><span class="sh-kbd">1 – ${VIEWPOINT_LIST.length}</span></div>
    </div>

    <div class="sh-crosshair" data-hud="crosshair"></div>
    <div class="sh-interact-pill sh-glass" data-hud="interact-prompt">
      <span class="sh-kbd">E</span>
      <span data-hud="interact-text"></span>
    </div>

    <div class="sh-bottom-bar sh-glass" data-hud="viewpoints"></div>
  `;

  rootEl.replaceChildren(wrapper);

  const roomNameEl = wrapper.querySelector('.sh-room-name');
  const lookHintEl = wrapper.querySelector('.sh-look-hint');
  const moodBtnEl = wrapper.querySelector('[data-hud="mood-toggle"]');
  const moodLabelEl = wrapper.querySelector('[data-hud="mood-label"]');
  const helpBtnEl = wrapper.querySelector('[data-hud="help-toggle"]');
  const helpPanelEl = wrapper.querySelector('[data-hud="help-panel"]');
  const crosshairEl = wrapper.querySelector('[data-hud="crosshair"]');
  const interactPillEl = wrapper.querySelector('[data-hud="interact-prompt"]');
  const interactTextEl = wrapper.querySelector('[data-hud="interact-text"]');
  const viewpointsBarEl = wrapper.querySelector('[data-hud="viewpoints"]');

  let helpVisible = false;
  let lastRoomId = '';
  let lastRoomName = '';
  let lastPointerLocked = null;
  let lastMood = '';
  let lastPromptVisible = false;
  let lastFocusedId = '';
  let lastPromptText = '';
  let lastActiveVpId = '';

  const vpButtons = new Map();
  VIEWPOINT_LIST.forEach((vp, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sh-vp-btn';
    btn.dataset.viewpointId = vp.id;
    btn.title = vp.description || vp.label;
    btn.innerHTML = `<span class="sh-kbd">${index + 1}</span><span>${SHORT_VIEWPOINT_LABELS[vp.id] || vp.label}</span>`;
    btn.addEventListener('click', () => {
      if (player) {
        player.teleportTo(vp.position.x, vp.position.y, vp.position.z, vp.yaw, vp.pitch);
        update();
      }
    });
    viewpointsBarEl.appendChild(btn);
    vpButtons.set(vp.id, btn);
  });

  function toggleMood() {
    if (!lighting) return;
    const nextMood = lighting.getMood() === 'golden_hour' ? 'cozy_night' : 'golden_hour';
    lighting.setMood(nextMood);
    update();
  }

  function setHelpVisible(next) {
    helpVisible = Boolean(next);
    helpPanelEl.classList.toggle('hidden', !helpVisible);
    helpBtnEl.classList.toggle('active', helpVisible);
  }

  moodBtnEl.addEventListener('click', toggleMood);
  helpBtnEl.addEventListener('click', () => setHelpVisible(!helpVisible));

  function onKeyDown(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isInteractiveTextTarget(e.target)) return;

    if (e.code === 'KeyM') {
      toggleMood();
      return;
    }

    if (e.code === 'KeyH') {
      setHelpVisible(!helpVisible);
      return;
    }

    if (e.code === 'Escape' && helpVisible) {
      setHelpVisible(false);
      return;
    }

    if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      const vp = VIEWPOINT_LIST[idx];
      if (vp && player) {
        player.teleportTo(vp.position.x, vp.position.y, vp.position.z, vp.yaw, vp.pitch);
        update();
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);

  const unsubscribeMood = registry?.onMoodChange ? registry.onMoodChange(() => update()) : null;

  function findClosestViewpointId(pos) {
    let bestId = '';
    let bestDistSq = Infinity;
    for (let i = 0; i < VIEWPOINT_LIST.length; i += 1) {
      const vp = VIEWPOINT_LIST[i];
      const dx = pos.x - vp.position.x;
      const dz = pos.z - vp.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestId = vp.id;
      }
    }
    return bestDistSq <= 4.0 ? bestId : '';
  }

  function update() {
    if (player) {
      const state = player.getState();
      if (state.roomId !== lastRoomId || state.roomName !== lastRoomName) {
        lastRoomId = state.roomId;
        lastRoomName = state.roomName;
        roomNameEl.textContent = state.roomName;
      }

      if (state.pointerLocked !== lastPointerLocked) {
        lastPointerLocked = state.pointerLocked;
        lookHintEl.textContent = state.pointerLocked
          ? 'ESC to release cursor'
          : 'Click or drag to look';
      }

      const activeVpId = findClosestViewpointId(state.position);
      if (activeVpId !== lastActiveVpId) {
        if (lastActiveVpId && vpButtons.has(lastActiveVpId)) {
          vpButtons.get(lastActiveVpId).classList.remove('active');
        }
        if (activeVpId && vpButtons.has(activeVpId)) {
          vpButtons.get(activeVpId).classList.add('active');
        }
        lastActiveVpId = activeVpId;
      }
    }

    if (lighting) {
      const mood = lighting.getMood();
      if (mood !== lastMood) {
        lastMood = mood;
        const isNight = mood === 'cozy_night';
        moodLabelEl.textContent = isNight ? 'Cozy Night' : 'Golden Hour';
        moodBtnEl.classList.toggle('active', isNight);
      }
    }

    if (interactions) {
      const target = interactions.getFocusedTarget();
      const visible = Boolean(target);
      if (visible !== lastPromptVisible) {
        lastPromptVisible = visible;
        interactPillEl.classList.toggle('visible', visible);
        crosshairEl.classList.toggle('focused', visible);
      }
      if (visible) {
        const promptText = formatInteractPrompt(target);
        if (target.id !== lastFocusedId || promptText !== lastPromptText) {
          lastFocusedId = target.id;
          lastPromptText = promptText;
          interactTextEl.textContent = promptText;
        }
      } else if (lastFocusedId !== '' || lastPromptText !== '') {
        lastFocusedId = '';
        lastPromptText = '';
      }
    }
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    if (unsubscribeMood) unsubscribeMood();
    if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    if (wrapper.parentNode === rootEl) rootEl.removeChild(wrapper);
  }

  update();

  return {
    update,
    dispose
  };
}
