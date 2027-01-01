// Extra shading layers on top of three's PBR materials (the "12 techniques" pass):
//  01/03 procedural FBM grime + roughness breakup     06 subsurface wrap for skin, translucency for leaves
//  07 planar river reflections (three's Reflector)     08 animated caustics in fountain pools
//  09 Fresnel rim light on characters and cars         10 exponential haze + ground mist (height fog)
import * as THREE from 'three';
import { LITE, LITE_NOISE } from './lite.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// shared lighting uniforms, refreshed by Environment.update every frame
export const SH = {
  uSunDirW: { value: new THREE.Vector3(0, 1, 0) },   // world-space direction toward the sun (or moon)
  uSunCol: { value: new THREE.Color(1, 1, 1) },      // sun colour * intensity
  uRimCol: { value: new THREE.Color(0.6, 0.7, 0.9) },
  uTime: { value: 0 }, uNight: { value: 0 },
};
// planar reflection texture + projection for the river shader (filled by RiverReflection on high quality)
export const REFL = { uRefl: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflMix: { value: 0 } };

export const NOISE_GLSL = /* glsl */`
  #ifndef SHD_NOISE
  #define SHD_NOISE
  float nzh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(nzh(i), nzh(i + vec2(1.0, 0.0)), f.x), mix(nzh(i + vec2(0.0, 1.0)), nzh(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm3(vec2 p){ return nz(p) * 0.5 + nz(p * 2.03 + 7.1) * 0.3 + nz(p * 4.01 + 3.7) * 0.2; }
  #endif`;

// 08: bright web of refracted light (iterated domain-warped trig field)
export const noiseGlsl = (s) => { if (LITE.on) s.uniforms.uNz = LITE.uNz; return LITE.on ? LITE_NOISE : NOISE_GLSL; };

export const CAUSTIC_GLSL = /* glsl */`
  #ifndef SHD_CAUSTIC
  #define SHD_CAUSTIC
  float caustic(vec2 uv, float t){ vec2 p = mod(uv * 6.2831853, 6.2831853) - 250.0, i = p; float c = 1.0;
    for (int n = 0; n < 4; n++) { float tt = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005))); }
    c = 1.17 - pow(c / 4.0, 1.4); return clamp(pow(abs(c), 8.0), 0.0, 1.0); }
  #endif`;

// uniform declarations that several chained patches may each add: guard so they're declared once
const U_DECL = (...names) => names.map((n) => `#ifndef SHD_${n}\n#define SHD_${n}\nuniform ${n === 'uTime' || n === 'uNight' ? 'float' : 'vec3'} ${n};\n#endif`).join('\n');

// chain an extra onBeforeCompile onto a material (keeps any patch it already has)
function chain(m, fn, key) {
  const prev = m.onBeforeCompile;
  // keep whatever made the old program unique (its own key, or the source of its original patch)
  const own = m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const prevSrc = prev ? prev.toString() : ''; const prevKey = own ? m.customProgramCacheKey.bind(m) : () => prevSrc;
  m.onBeforeCompile = (s, r) => { if (prev) prev.call(m, s, r); fn(s); };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|' + key;
  m.needsUpdate = true; return m;
}
const worldPosVarying = (s) => {
  if (s.vertexShader.includes('vShW')) return;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShW;')
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      { vec4 shw = vec4(transformed, 1.0);
      #ifdef USE_BATCHING
        shw = batchingMatrix * shw;
      #endif
      #ifdef USE_INSTANCING
        shw = instanceMatrix * shw;
      #endif
        vShW = (modelMatrix * shw).xyz; }`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vShW;');
};

// 01 + 03: world-space FBM colour variation, street-level dirt and roughness breakup for untextured props
export function grime(m, { amount = 0.14, rough = 0.22, dirt = 0.12, scale = 0.6 } = {}) {
  return chain(m, (s) => {
    worldPosVarying(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + noiseGlsl(s) + '\nfloat gGrime = 0.5;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 gp = vShW.xz * ${scale.toFixed(3)} + vShW.y * vec2(0.73, -0.41) * ${scale.toFixed(3)};
          gGrime = fbm3(gp);
          diffuseColor.rgb *= mix(1.0 - ${amount.toFixed(3)}, 1.0 + ${(amount * 0.45).toFixed(3)}, gGrime);
          diffuseColor.rgb *= mix(1.0 - ${dirt.toFixed(3)}, 1.0, smoothstep(0.0, 0.9, vShW.y + gGrime * 0.4)); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (gGrime - 0.5) * ${rough.toFixed(3)}, 0.04, 1.0);`);
  }, 'grime' + amount + rough);
}

// 09: Fresnel rim light, pow(1 - N.V, 4), tinted by the sky; stronger when the light is behind the subject
// fill: light bounced off streets and walls, so people facing away from the sun keep their colors
export function rimLight(m, strength = 0.5, fill = 0) {
  return chain(m, (s) => {
    Object.assign(s.uniforms, { uRimCol: SH.uRimCol, uSunDirW: SH.uSunDirW });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + U_DECL('uRimCol', 'uSunDirW'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 Vv = normalize(vViewPosition); float fr = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 4.0);
          vec3 Lv = normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz);
          float back = 0.45 + 0.55 * clamp(dot(-Vv, Lv) * 0.5 + 0.5, 0.0, 1.0);
          totalEmissiveRadiance += uRimCol * fr * back * ${strength.toFixed(3)} + diffuseColor.rgb * uRimCol * vec3(1.25, 1.0, 0.8) * ${fill.toFixed(3)}; }`);
  }, 'rim' + strength + '_' + fill);
}

// 06: subsurface scattering approximation for skin: wrap lighting past the terminator, tinted blood-red,
// plus a little back-scatter through thin parts (ears, fingers) when the sun is behind the character
export function skinSSS(m, strength = 0.35) {
  if (LITE.on) return m;
  return chain(m, (s) => {
    Object.assign(s.uniforms, { uSunDirW: SH.uSunDirW, uSunCol: SH.uSunCol });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + U_DECL('uSunDirW', 'uSunCol'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 Lv = normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz); vec3 Vv = normalize(vViewPosition);
          float ndl = dot(normal, Lv);
          float wrap = max(0.0, (ndl + 0.55) / 1.55) - max(0.0, ndl);
          float thru = pow(clamp(dot(-Vv, Lv), 0.0, 1.0), 6.0) * (1.0 - abs(dot(normal, Vv)));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.42, 0.3) * uSunCol * (wrap * ${strength.toFixed(3)} + thru * ${(strength * 0.8).toFixed(3)}); }`);
  }, 'skin' + strength);
}

// 06: leaf translucency: sunlight glows through the canopy when you look toward the sun
export function leafSSS(m, strength = 0.55) {
  return chain(m, (s) => {
    Object.assign(s.uniforms, { uSunDirW: SH.uSunDirW, uSunCol: SH.uSunCol });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + U_DECL('uSunDirW', 'uSunCol'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 Lv = normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz); vec3 Vv = normalize(vViewPosition);
          float thru = pow(clamp(dot(-Vv, Lv), 0.0, 1.0), 3.0);
          float ndl = abs(dot(normal, Lv));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.9, 1.0, 0.55) * uSunCol * (thru * ${strength.toFixed(3)} + (1.0 - ndl) * 0.05); }`);
  }, 'leaf' + strength);
}

// 08: fountain pool with animated caustic light ripples on the floor
export function causticsMaterial(color = '#3d6f86') {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.0 });
  return chain(m, (s) => {
    worldPosVarying(s);
    Object.assign(s.uniforms, { uTime: SH.uTime, uSunCol: SH.uSunCol });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + U_DECL('uTime', 'uSunCol') + '\n' + CAUSTIC_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float web = caustic(vShW.xz * 0.16, uTime * 0.7);
          // the pool floor sits under the surface: offset the web by the refracted view ray for depth
          vec3 vd = normalize(cameraPosition - vShW); web += 0.6 * caustic(vShW.xz * 0.16 - vd.xz * 0.09 / max(vd.y, 0.25) + 0.37, uTime * 0.55);
          diffuseColor.rgb *= 0.8; totalEmissiveRadiance += vec3(0.7, 0.95, 1.0) * web * (0.1 + 0.42 * length(uSunCol)); }`);
  }, 'caustics2');
}

// 08: caustics thrown onto quay walls, bridge piers and docks around the waterline
export function waterlineCaustics(m) {
  if (LITE.on) return m;
  return chain(m, (s) => {
    worldPosVarying(s); Object.assign(s.uniforms, { uTime: SH.uTime, uSunCol: SH.uSunCol });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + U_DECL('uTime', 'uSunCol') + '\n' + CAUSTIC_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vShW.y < -0.05) { float w = caustic(vec2(vShW.x + vShW.z, vShW.y * 1.6 + vShW.x * 0.4) * 0.14, uTime * 0.7);
          totalEmissiveRadiance += vec3(0.85, 0.95, 0.9) * w * smoothstep(-0.05, -0.9, vShW.y) * (0.05 + 0.3 * length(uSunCol)); }`);
  }, 'wline');
}

// 01 + 02 + 03: planked wood in world space. Height function = plank gaps + stretched grain; the normal is bumped from
// its screen-space gradient; planks vary in tone, dry wood is matte and worn patches near the water are damp and glossy
export function planks(m, width = 0.26) {
  return chain(m, (s) => {
    worldPosVarying(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + noiseGlsl(s) + `
      float gPlankH = 0.0, gDamp = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 fn = abs(normalize(cross(dFdx(vShW), dFdy(vShW))));
          float across = fn.y > 0.6 ? vShW.z : vShW.y, along = fn.y > 0.6 ? vShW.x : vShW.x + vShW.z;
          float id = floor(across / ${width.toFixed(3)}), f = fract(across / ${width.toFixed(3)});
          float joint = abs(fract((along + nzh(vec2(id, 3.0)) * 4.0) / 3.6) - 0.5) * 3.6;
          float px = fwidth(across) / ${width.toFixed(3)}, fade = 1.0 - smoothstep(0.25, 0.8, px);
          float gap = (1.0 - smoothstep(0.02, 0.06 + px, min(f, 1.0 - f))) + (1.0 - smoothstep(0.006, 0.02 + px * 0.2, joint));
          float grain = fbm3(vec2(along * 1.7 + id * 13.0, across * 46.0)), knot = smoothstep(0.78, 0.9, nz(vec2(along * 1.3 + id * 7.0, across * 9.0)));
          gPlankH = (grain * 0.0025 - clamp(gap, 0.0, 1.0) * 0.014) * fade;
          gDamp = smoothstep(0.58, 0.74, nz(vShW.xz * 0.35 + 4.0));
          diffuseColor.rgb *= mix(1.0, mix(0.72, 1.2, nzh(vec2(id, 11.0))) * mix(0.68, 1.18, grain) * (1.0 - 0.35 * knot) * (1.0 - 0.8 * clamp(gap, 0.0, 1.0)), fade) * (1.0 - 0.3 * gDamp); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.88, 0.16, gDamp);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          float flatK = 1.0 - 0.9 * gDamp; normal = normalize(abs(det) * normal - flatK * sign(det) * (dFdx(gPlankH) * r1 + dFdy(gPlankH) * r2)); }`);
  }, 'planks' + width);
}

// 06: paper lanterns. Light from the bulb inside scatters through the paper: brightest where the paper faces you (thinnest
// path), deeper and redder toward the rim, with darker bamboo ribs. In daylight the sun side bleeds through instead.
export function paperLantern(color = '#d8261c') {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, side: THREE.DoubleSide });
  return chain(m, (s) => {
    Object.assign(s.uniforms, { uSunDirW: SH.uSunDirW, uSunCol: SH.uSunCol, uNight: SH.uNight, uTime: SH.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRib; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRib = position.y;
        #ifdef USE_INSTANCING
          transformed.xz += vec2(sin(uTime * 1.3 + instanceMatrix[3].x), cos(uTime * 1.1 + instanceMatrix[3].z)) * 0.05 * (0.6 - position.y);
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRib;\n' + U_DECL('uSunDirW', 'uSunCol', 'uNight'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 Vv = normalize(vViewPosition), Lv = normalize((viewMatrix * vec4(uSunDirW, 0.0)).xyz); float ndv = abs(dot(normal, Vv));
          float rib = 0.72 + 0.28 * smoothstep(0.0, 0.25, abs(fract(vRib * 13.0) - 0.5) * 2.0);
          vec3 thin = mix(diffuseColor.rgb * vec3(1.0, 0.35, 0.3), diffuseColor.rgb * vec3(1.35, 2.6, 1.8) + vec3(0.12, 0.03, 0.0), pow(ndv, 1.8));
          float wrap = clamp((dot(normal, -Lv) + 0.7) / 1.7, 0.0, 1.0);
          totalEmissiveRadiance += thin * rib * (uNight * 1.9 * (1.0 - 0.35 * abs(vRib)) + 0.12) + thin * uSunCol * wrap * 0.4 * rib; }`);
  }, 'paper');
}

// 10: height fog. Exponential-squared haze over distance plus a ground mist whose density falls off with height,
// integrated analytically along each view ray. Fog.far = haze distance, Fog.near = ground-mist density.
export function installHeightFog() {
  const C = THREE.ShaderChunk;
  if (C.fog_fragment.includes('vFogRel')) return;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogRel;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogRel = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogRel;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fg_d = length(vFogRel);
      float fg_h = 1.6 / max(fogFar, 1.0);
      float fg_ry = vFogRel.y / max(fg_d, 1e-3);
      float fg_t = fg_d * fg_ry * 0.05;
      float fg_path = abs(fg_t) < 1e-3 ? fg_d : (1.0 - exp(-fg_t)) / (fg_ry * 0.05);
      float fg_mist = fogNear * exp(-max(cameraPosition.y, 0.0) * 0.05) * max(fg_path, 0.0);
      float fogFactor = clamp(1.0 - exp(-(fg_h * fg_h * fg_d * fg_d + fg_mist)), 0.0, 1.0);
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif`;
}

// 07: planar reflections for the rivers. A Reflector renders the mirrored city into a half-res target only when the
// camera is near a river; the river shader blends it in by Fresnel (and falls back to the HDR sky otherwise).
export class RiverReflection {
  constructor(renderer, scene, camera, y, { scale = 0.5 } = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.scale = scale;
    const w = Math.max(64, Math.round(innerWidth * renderer.getPixelRatio() * scale)), h = Math.max(64, Math.round(innerHeight * renderer.getPixelRatio() * scale));
    this.mirror = new Reflector(new THREE.PlaneGeometry(10, 10), { textureWidth: w, textureHeight: h, clipBias: 0.02, color: 0xffffff });
    this.mirror.rotation.x = -Math.PI / 2; this.mirror.position.y = y; this.mirror.updateMatrixWorld(true);
    this.inv = new THREE.Matrix4().copy(this.mirror.matrixWorld).invert();
    this.uniforms = REFL; REFL.uRefl.value = this.mirror.getRenderTarget().texture;
    this.hide = []; this.enabled = true; this.mix = 0;
    addEventListener('resize', () => this.mirror.getRenderTarget().setSize(Math.round(innerWidth * renderer.getPixelRatio() * scale), Math.round(innerHeight * renderer.getPixelRatio() * scale)));
  }
  // call once per frame before the main render; near = how close the camera is to open water (0..1)
  update(near, dt) {
    this.mix += ((this.enabled && near > 0 ? 1 : 0) - this.mix) * Math.min(1, dt * 3);
    this.uniforms.uReflMix.value = this.mix * near;
    if (!this.enabled || near <= 0) return;
    const vis = this.hide.map((o) => o.visible); this.hide.forEach((o) => { o.visible = false; });
    // follow the camera in x/z so the mirror plane always faces it (only its plane matters)
    this.mirror.position.x = this.camera.position.x; this.mirror.position.z = this.camera.position.z; this.mirror.updateMatrixWorld(true);
    // reflect only the nearer city (the far bank and skyline beyond ~750 m are lost in haze anyway): far fewer draws
    const far = this.camera.far; this.camera.far = 750; this.camera.updateProjectionMatrix();
    this.mirror.onBeforeRender(this.renderer, this.scene, this.camera);
    this.camera.far = far; this.camera.updateProjectionMatrix();
    this.hide.forEach((o, i) => { o.visible = vis[i]; });
    this.inv.copy(this.mirror.matrixWorld).invert();
    this.uniforms.uReflMat.value.copy(this.mirror.material.uniforms.textureMatrix.value).multiply(this.inv);
  }
}
