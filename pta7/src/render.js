// Renderer + post-processing stack (postprocessing + N8AO): AO, bloom, warm grade, vignette, light grain, SMAA.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, SMAAEffect, NoiseEffect, BlendFunction, Effect, HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';

export const QUALITY = {
  lite: { name: 'Chromebook', pr: 0.8, floor: 0.55, shadows: true, shadowSize: 1024, shadowRange: 60, ao: false, bloom: false, pointLights: 3, smaa: false, aniso: 1, crowd: 0.55 },
  low: { name: 'Low', pr: 0.75, shadows: true, shadowSize: 1024, ao: false, bloom: true, pointLights: 4, smaa: false, aniso: 2 },
  medium: { name: 'Medium', pr: 1, shadows: true, shadowSize: 2048, ao: true, aoHalf: true, bloom: true, pointLights: 8, smaa: true, aniso: 4 },
  high: { name: 'High', pr: 1.25, shadows: true, shadowSize: 4096, ao: true, aoHalf: false, bloom: true, pointLights: 12, smaa: true, aniso: 8 },
};

// "Remastered console" grade: filmic S-curve, gentle teal/orange split-tone, richer saturation, slight warm lift in the
// darkest shadows so they read brown rather than grey (the reel's look).
class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', /* glsl */`
      uniform float uNight; uniform float uWarm; uniform float uContrast; uniform float uSat;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 c = max(inputColor.rgb, 0.0);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // split tone: cool-teal shadows, warm highlights (less at night)
        vec3 sh = mix(vec3(1.03, 0.99, 0.95), vec3(0.96, 0.98, 1.04), uNight);
        vec3 hi = mix(vec3(1.06, 1.0, 0.9), vec3(1.0, 0.97, 0.95), uNight);
        float t = smoothstep(0.05, 0.7, l);
        c *= mix(sh, hi, t * uWarm + (1.0 - uWarm) * 0.5);
        c += mix(vec3(0.018, 0.011, 0.006), vec3(0.006, 0.008, 0.018), uNight) * (1.0 - smoothstep(0.0, 0.18, l));
        // contrast around mid grey (in display space), then saturation
        vec3 d = pow(c, vec3(1.0 / 2.2));
        d = clamp((d - 0.5) * uContrast + 0.5, 0.0, 1.0);
        d = d * d * (3.0 - 2.0 * d) * 0.35 + d * 0.65;
        c = pow(d, vec3(2.2));
        float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l2), c, uSat);
        outputColor = vec4(max(c, 0.0), inputColor.a);
      }`, { uniforms: new Map([['uNight', new THREE.Uniform(0)], ['uWarm', new THREE.Uniform(1)], ['uContrast', new THREE.Uniform(1.0)], ['uSat', new THREE.Uniform(1.0)]]) });
  }
}

// exposure applied before tone mapping (ACES needs it lowered so street lamps and neon keep their detail)
class ExposureEffect extends Effect {
  constructor(v = 0.85) { super('ExposureEffect', 'uniform float uExp; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){ outputColor = vec4(inputColor.rgb * uExp, inputColor.a); }', { uniforms: new Map([['uExp', new THREE.Uniform(v)]]) }); }
}

export async function createRenderer(canvas, qualityKey = 'medium') {
  const q = QUALITY[qualityKey];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
  // sharpness of surfaces seen at a shallow angle. The road asked for 16 samples per texture, twice per pixel, over half the screen
  const maxAniso = renderer.capabilities.getMaxAnisotropy(); renderer.capabilities.getMaxAnisotropy = () => Math.min(maxAniso, q.aniso);
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = q.shadows; renderer.shadowMap.type = THREE.PCFShadowMap;
  const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.3, 4000);
  const scene = new THREE.Scene();

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  composer.addPass(new RenderPass(scene, camera));
  let aoPass = null;
  if (q.ao) {
    try {
      const { N8AOPostPass } = await import('n8ao');
      aoPass = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
      Object.assign(aoPass.configuration, { aoRadius: 3.5, distanceFalloff: 1.2, intensity: 2.2, color: new THREE.Color(0x2a1a10), halfRes: !!q.aoHalf, aoSamples: q.aoHalf ? 12 : 16, denoiseSamples: 8, denoiseRadius: 10, screenSpaceRadius: false });
      composer.addPass(aoPass);
    } catch (e) { console.warn('AO unavailable', e); }
  }
  // 11: emissive bloom with a high threshold so only lamps, neon, lit windows and brake lights glow
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.18, intensity: 1.15, radius: 0.75 });
  const grade = new GradeEffect();
  // 12: ACES filmic curve with lowered exposure
  const exposure = new ExposureEffect(0.76);
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  const hue = new HueSaturationEffect({ saturation: 0.08 });
  const bc = new BrightnessContrastEffect({ contrast: 0.06, brightness: 0.0 });
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.42 });
  const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false }); noise.blendMode.opacity.value = 0.035;
  const effects = q.bloom ? [bloom, exposure, tone, grade, vignette, noise] : [exposure, tone, grade, vignette];
  composer.addPass(new EffectPass(camera, ...effects));
  if (q.smaa) composer.addPass(new EffectPass(camera, new SMAAEffect()));

  const api = {
    renderer, camera, scene, composer, q, bloom, grade, vignette, aoPass, tone, exposure,
    setExposure(v) { exposure.uniforms.get('uExp').value = v; },
    // dynamic resolution: k scales the pixel ratio (1 = full quality for this preset)
    resScale: 1,
    setResScale(k) { this.resScale = k; renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr) * k); this.setSize(); },
    setSize() { renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); },
    render(dt) { composer.render(dt); },
  };
  addEventListener('resize', () => api.setSize());
  return api;
}
