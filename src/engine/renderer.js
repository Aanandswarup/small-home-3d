import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Creates and manages the WebGLRenderer, main Scene, PerspectiveCamera,
 * procedural PMREM environment probe, and responsive resize lifecycle.
 *
 * @param {HTMLElement} containerEl
 */
export function createRendererSystem(containerEl) {
  if (!containerEl) {
    throw new Error('createRendererSystem requires a valid container element');
  }

  const getSize = () => ({
    width: Math.max(1, containerEl.clientWidth || window.innerWidth || 1280),
    height: Math.max(1, containerEl.clientHeight || window.innerHeight || 720)
  });

  const { width, height } = getSize();

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(width, height, false);

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.style.outline = 'none';

  containerEl.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();

  // Procedural PMREM environment probe gives realistic specular reflections on
  // glass windows, chrome faucets, ceramic fixtures, stainless steel, and waxed wood.
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const roomEnvironment = new RoomEnvironment();
  const envRenderTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.42;
  roomEnvironment.dispose();
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(65, width / height, 0.08, 120);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  function resize() {
    const next = getSize();
    camera.aspect = next.width / next.height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(next.width, next.height, false);
  }

  window.addEventListener('resize', resize);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(containerEl);
  }

  function render() {
    renderer.render(scene, camera);
  }

  function dispose() {
    window.removeEventListener('resize', resize);
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    scene.environment = null;
    envRenderTarget.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === containerEl) {
      containerEl.removeChild(renderer.domElement);
    }
  }

  return {
    renderer,
    scene,
    camera,
    resize,
    render,
    dispose
  };
}
