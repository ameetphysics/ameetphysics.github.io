// Chromebook mode: the same city with a much shorter list of work per pixel, picked by itself on weak computers.
// Nothing here changes how the game plays.
import * as THREE from 'three';

export const LITE = { on: false, uNz: { value: null } };

// what a random value per grid point costs to work out in the shader (four hashes and a blend), as one texture read
export const LITE_NOISE = /* glsl */`
  #ifndef SHD_NOISE
  #define SHD_NOISE
  uniform sampler2D uNz;
  float nzh(vec2 p){ return texture2D(uNz, (floor(p) + 0.5) / 256.0).r; }
  float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(uNz, (i + f + 0.5) / 256.0).r; }
  float fbm3(vec2 p){ return nz(p) * 0.62 + nz(p * 2.7 + 7.1) * 0.38; }
  #endif`;

export function startLite() {
  LITE.on = true;
  const N = 256, d = new Uint8Array(N * N); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 48271) % 2147483647; d[i] = (s >> 8) & 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; LITE.uNz.value = t;
  // rough walls and roads don't mirror the sky: skip looking it up for them
  const C = THREE.ShaderChunk, k = 'vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {';
  if (C.envmap_physical_pars_fragment.includes(k)) C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replace(k, k + '\n if (roughness > 0.6) return vec3(0.0);');
}

// half the width and height: a quarter of the memory
export function halve(img, k = 0.5) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); img.close?.(); return c;
}
export function halveTexture(t, max = 512) { const i = t?.image; if (!i || !(i.width > max) || t.userData.half) return; t.userData.half = true; t.source = new THREE.TextureSource(halve(i, max / i.width)); t.needsUpdate = true; }

export function liteGround(f) {
  const cut = (a, b) => { if (!f.includes(a)) throw new Error('lite ground: ' + a.slice(0, 40)); f = f.replace(a, b); };
  cut('float gh(vec2 p)', LITE_NOISE + '\n      float gh(vec2 p)');
  cut(/float gn\(vec2 p\)\{.*\}/.exec(f)?.[0] || 'gn', 'float gn(vec2 p){ return nz(p); }');
  cut('vec3 n = textureGrad(uGN, uv, gx, gy).rgb * 2.0 - 1.0; n.xy *= ns; gTN = normalize(n);', '');
  // smaller pictures bleed into their neighbours sooner, so stay further from the edge of each one with distance
  cut('clamp(f, 0.0015, 0.9985)', 'clamp(f, gE, 1.0 - gE)'); cut('vec2 u = w / scale;', 'float gE = clamp(max(length(gdx), length(gdy)) / scale, 0.003, 0.3); vec2 u = w / scale;');
  cut('length(gdx) + length(gdy) < 0.35', 'length(gdx) + length(gdy) < 0.0'); // tar seams and cracks
  return f;
}
export function liteFacade(f) {
  const cut = (a, b) => { if (!f.includes(a)) throw new Error('lite wall: ' + a.slice(0, 40)); f = f.replace(a, b); };
  cut('vec3 wn = textureGrad(uWallN, wuv, gx, gy).rgb * 2.0 - 1.0; wn.xy *= 1.4;', 'vec3 wn = vec3(0.0, 0.0, 1.0);');
  cut('float streak = fbm3(vec2(m.x * 2.4 + sd, m.y * 0.11));', 'float streak = nz(vec2(m.x * 2.4 + sd, m.y * 0.11));');
  cut('rough = clamp(rough + (fbm3(m * 1.3 + 5.0) - 0.5) * 0.24 * base * detail, 0.04, 1.0);', '');
  return f;
}

// Which settings suit this computer. `known` is what the browser says about the graphics card.
export function graphicsCard() {
  try { const gl = document.createElement('canvas').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return n; } catch { return ''; }
}
export function suits({ card = graphicsCard(), agent = navigator.userAgent, cores = navigator.hardwareConcurrency || 8, memory = navigator.deviceMemory || 8, narrow = matchMedia('(max-width: 800px)').matches } = {}) {
  const software = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(card), strong = /geforce|rtx|gtx|quadro|radeon (rx|pro)|arc\b.*a\d{3}|apple m\d|apple gpu/i.test(card);
  const weak = /mali|adreno|powervr|videocore|\bhd graphics|uhd graphics|intel.*(gen\d|jasper|gemini|apollo|alder lake-n)|radeon.*r[2-7] graphics|vivante|tegra/i.test(card);
  if (software || (/CrOS/.test(agent) && !strong && !(/iris|xe/i.test(card) && cores >= 8 && memory >= 8))) return 'lite';
  if (weak) return cores <= 4 || memory <= 4 ? 'lite' : 'low';
  return narrow || (!strong && (cores <= 4 || memory <= 4)) ? 'low' : 'medium';
}

// matte surfaces: plain diffuse shading in Chromebook mode, full PBR otherwise
export function matte(o) {
  if (!LITE.on) return new THREE.MeshStandardMaterial(o);
  const { roughness, metalness, envMapIntensity, normalMap, normalScale, roughnessMap, metalnessMap, ...rest } = o; return new THREE.MeshLambertMaterial(rest);
}
