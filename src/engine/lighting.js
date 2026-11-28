import * as THREE from 'three';
import { MOOD_PRESETS } from '../world/constants.js';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uFogColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uNightMix;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * valueNoise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;

    // Base sky dome gradient blended cleanly into the horizon fog color
    float skyT = pow(clamp(h, 0.0, 1.0), mix(0.56, 0.48, uNightMix));
    vec3 nightTop = uTopColor * 0.72;
    vec3 nightHorizon = uHorizonColor * 0.85;
    vec3 topCol = mix(uTopColor, nightTop, uNightMix);
    vec3 horizCol = mix(uHorizonColor, nightHorizon, uNightMix);
    vec3 upperSky = mix(horizCol, topCol, skyT);
    float fogBand = exp(-abs(h) * mix(12.0, 9.0, uNightMix));
    vec3 baseSky = mix(upperSky, uFogColor, fogBand * mix(0.42, 0.58, uNightMix));

    float groundT = clamp(-h * 4.5, 0.0, 1.0);
    vec3 col = h >= 0.0 ? baseSky : mix(uFogColor, uGroundColor, groundT);

    // Sun / moon glow & atmospheric scatter
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float horizonGlow = pow(clamp(1.0 - abs(h), 0.0, 1.0), 5.0);
    float sunAzimuthGlow = pow(sunDot, 5.0);

    // Warm golden-hour solar bloom and soft sunset wisps
    float goldenFactor = 1.0 - uNightMix;
    col += uSunColor * (0.30 * sunAzimuthGlow + 0.18 * horizonGlow * sunAzimuthGlow) * goldenFactor;

    if (h > 0.015) {
      vec2 cloudUV = dir.xz / (h + 0.16) * 1.15 + vec2(uTime * 0.004, uTime * 0.0015);
      float cloud = smoothstep(0.46, 0.80, fbm(cloudUV));
      float cloudFade = smoothstep(0.015, 0.18, h) * (1.0 - smoothstep(0.55, 0.95, h));
      vec3 goldenCloudTint = mix(vec3(0.98, 0.80, 0.68), uSunColor * 1.18, pow(sunDot, 2.0));
      vec3 nightCloudTint = vec3(0.10, 0.15, 0.28);
      vec3 cloudColor = mix(goldenCloudTint, nightCloudTint, uNightMix);
      float cloudAlpha = cloud * cloudFade * mix(0.30, 0.14, uNightMix);
      col = mix(col, cloudColor, cloudAlpha);
    }

    // Crisp sun / moon disc
    float discThreshold = mix(0.9965, 0.9980, uNightMix);
    float disc = smoothstep(discThreshold, discThreshold + 0.0018, sunDot);
    float halo = pow(sunDot, mix(42.0, 82.0, uNightMix)) * mix(0.55, 0.42, uNightMix);
    vec3 discColor = mix(vec3(1.0, 0.94, 0.80) * 2.15, vec3(0.88, 0.94, 1.0) * 1.65, uNightMix);
    col += discColor * disc + uSunColor * halo;

    // Crisp twinkling starfield during Cozy Night
    if (uNightMix > 0.05 && h > 0.05) {
      vec2 starUV = (dir.xz / (dir.y + 0.35)) * 120.0;
      vec2 starGrid = floor(starUV);
      float rnd = hash21(starGrid);
      if (rnd > 0.9895) {
        vec2 cellUV = fract(starUV) - 0.5;
        float dist = length(cellUV);
        float starShape = smoothstep(0.30, 0.015, dist);
        float twinkle = 0.68 + 0.32 * sin(uTime * (1.5 + rnd * 3.0) + rnd * 62.0);
        float horizonMask = smoothstep(0.05, 0.26, h);
        float magBoost = smoothstep(0.9895, 0.999, rnd) * 0.7 + 0.75;
        col += vec3(0.88, 0.93, 1.0) * starShape * twinkle * horizonMask * uNightMix * magBoost * 1.25;
      }
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Creates the atmospheric sky dome, exponential fog, directional sun/moon shadow light,
 * hemisphere sky/ground bounce, ambient fill, and Golden Hour / Cozy Night presets.
 *
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('../world/registry.js').createWorldRegistry>} registry
 */
export function createLightingSystem(scene, registry) {
  let currentMood = 'golden_hour';
  let currentPreset = MOOD_PRESETS.golden_hour;

  const skyUniforms = {
    uTopColor: { value: new THREE.Color(currentPreset.skyTop) },
    uHorizonColor: { value: new THREE.Color(currentPreset.skyHorizon) },
    uGroundColor: { value: new THREE.Color(currentPreset.skyGround) },
    uFogColor: { value: new THREE.Color(currentPreset.fogColor) },
    uSunDir: { value: new THREE.Vector3(-14, 9.5, 13).normalize() },
    uSunColor: { value: new THREE.Color(currentPreset.sunColor) },
    uNightMix: { value: 0.0 },
    uTime: { value: 0.0 }
  };

  const skyGeo = new THREE.SphereGeometry(85, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'SkyDome';
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  skyDome.userData.ignoreRaycast = true;
  scene.add(skyDome);

  const fog = new THREE.FogExp2(currentPreset.fogColor, currentPreset.fogDensity);
  scene.fog = fog;
  scene.background = new THREE.Color(currentPreset.fogColor);

  const sunLight = new THREE.DirectionalLight(currentPreset.sunColor, currentPreset.sunIntensity);
  sunLight.name = 'SunMoonLight';
  sunLight.position.set(
    currentPreset.sunPosition.x,
    currentPreset.sunPosition.y,
    currentPreset.sunPosition.z
  );
  sunLight.target.position.set(0, 1.0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1.0;
  sunLight.shadow.camera.far = 48.0;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 15;
  sunLight.shadow.camera.bottom = -15;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.0;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    currentPreset.hemiSky,
    currentPreset.hemiGround,
    currentPreset.hemiIntensity
  );
  hemiLight.name = 'SkyHemisphereLight';
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xfff5e8, currentPreset.ambientIntensity);
  ambientLight.name = 'AmbientFillLight';
  scene.add(ambientLight);

  function setMood(moodName) {
    const resolved = MOOD_PRESETS[moodName] ? moodName : 'golden_hour';
    const preset = MOOD_PRESETS[resolved];
    currentMood = resolved;
    currentPreset = preset;

    const isNight = resolved === 'cozy_night';

    skyUniforms.uTopColor.value.setHex(preset.skyTop);
    skyUniforms.uHorizonColor.value.setHex(preset.skyHorizon);
    skyUniforms.uGroundColor.value.setHex(preset.skyGround);
    skyUniforms.uFogColor.value.setHex(preset.fogColor);
    skyUniforms.uSunColor.value.setHex(preset.sunColor);
    skyUniforms.uSunDir.value
      .set(preset.sunPosition.x, preset.sunPosition.y, preset.sunPosition.z)
      .normalize();
    skyUniforms.uNightMix.value = isNight ? 1.0 : 0.0;

    fog.color.setHex(preset.fogColor);
    fog.density = isNight ? preset.fogDensity : preset.fogDensity * 0.82;
    if (scene.background && scene.background.isColor) {
      scene.background.setHex(preset.fogColor);
    }

    sunLight.color.setHex(preset.sunColor);
    sunLight.intensity = preset.sunIntensity;
    sunLight.position.set(preset.sunPosition.x, preset.sunPosition.y, preset.sunPosition.z);

    // Keep Cozy Night hemisphere/ambient restrained so warm interior lamps and fireplace pop cleanly
    hemiLight.color.setHex(preset.hemiSky);
    hemiLight.groundColor.setHex(preset.hemiGround);
    hemiLight.intensity = isNight ? preset.hemiIntensity * 0.68 : preset.hemiIntensity;

    ambientLight.color.setHex(isNight ? 0x7d95cc : 0xfff3e2);
    ambientLight.intensity = isNight ? preset.ambientIntensity * 0.45 : preset.ambientIntensity * 0.92;

    // Lower neutral PMREM environment fill at night so warm interior lamps and fire shine.
    scene.environmentIntensity = isNight ? 0.11 : 0.42;

    if (registry) {
      registry.setLightMoodScales(preset);
      registry.applyMood(resolved);
    }

    return resolved;
  }

  function getMood() {
    return currentMood;
  }

  function getPreset() {
    return currentPreset;
  }

  function update(dt, elapsed) {
    skyUniforms.uTime.value = elapsed ?? skyUniforms.uTime.value + (dt || 0);
  }

  function dispose() {
    scene.remove(skyDome);
    scene.remove(sunLight);
    scene.remove(sunLight.target);
    scene.remove(hemiLight);
    scene.remove(ambientLight);
    skyGeo.dispose();
    skyMat.dispose();
  }

  setMood(currentMood);

  return {
    setMood,
    getMood,
    getPreset,
    update,
    dispose,
    sunLight,
    hemiLight,
    ambientLight
  };
}
