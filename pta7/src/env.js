// Sky, sun, time of day, weather. Art-directed presets from the PRD style guide (15.6).
import * as THREE from 'three';
import { SH } from './shading.js';
import { clamp, lerp, smooth } from './util.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { fetchBinary } from './packed.js';
import { LITE } from './lite.js';

// key: hour → palette
const KEYS = [
  { h: 0, top: '#04060e', hor: '#121831', sun: '#8aa0ff', si: 0.25, amb: 0.22, fog: '#0e1226', night: 1 },
  { h: 4.6, top: '#060916', hor: '#1b2040', sun: '#8aa0ff', si: 0.25, amb: 0.22, fog: '#11152e', night: 1 },
  { h: 6.0, top: '#3b5fae', hor: '#f0a679', sun: '#ffb27a', si: 1.8, amb: 0.5, fog: '#c99c86', night: 0.3 },
  { h: 8.0, top: '#2a69d8', hor: '#a9cbee', sun: '#fff0d8', si: 3.2, amb: 0.7, fog: '#a9c4e4', night: 0 },
  { h: 13.0, top: '#2063d6', hor: '#9cc2ec', sun: '#fff4e2', si: 3.5, amb: 0.72, fog: '#a2c0e4', night: 0 },
  { h: 15.6, top: '#2462d0', hor: '#b5cbe2', sun: '#ffe2b8', si: 3.5, amb: 0.68, fog: '#b4c4d8', night: 0 },
  { h: 17.2, top: '#2d5fc4', hor: '#eebf8c', sun: '#ffc888', si: 3.3, amb: 0.62, fog: '#d6b591', night: 0.05 },
  { h: 18.6, top: '#3a56b0', hor: '#ff9e5c', sun: '#ff9a52', si: 2.6, amb: 0.55, fog: '#d49272', night: 0.25 },
  { h: 19.5, top: '#2a2262', hor: '#cc5a86', sun: '#ff7a6a', si: 0.9, amb: 0.42, fog: '#5b3a6c', night: 0.7 },
  { h: 20.4, top: '#100d30', hor: '#45296a', sun: '#8aa0ff', si: 0.3, amb: 0.28, fog: '#221a3e', night: 1 },
  { h: 24, top: '#04060e', hor: '#121831', sun: '#8aa0ff', si: 0.25, amb: 0.22, fog: '#0e1226', night: 1 },
];
const C = (h) => new THREE.Color(h);
for (const k of KEYS) { k.topC = C(k.top); k.horC = C(k.hor); k.sunC = C(k.sun); k.fogC = C(k.fog); }

const skyVert = /* glsl */`
varying vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`;
const skyFrag = /* glsl */`
uniform vec3 uTop, uHor, uSunCol, uSunDir; uniform float uNight, uTime, uCloud, uRain, uStars;
varying vec3 vDir;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n2(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 col = mix(uHor, uTop, pow(y, 0.55));
  col = mix(col, uHor*0.55, smoothstep(0.0, -0.25, d.y)); // below horizon
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  float above = smoothstep(-0.12, 0.05, uSunDir.y);
  col += uSunCol * (pow(sd, 900.0)*7.0 + pow(sd, 18.0)*0.35 + pow(sd, 4.0)*0.18) * above;
  // painterly clouds
  vec2 cp = d.xz / max(d.y, 0.06) * 0.9 + vec2(uTime*0.004, 0.0);
  float cl = smoothstep(0.52 - uCloud*0.25, 0.85, fbm(cp*1.4));
  float cshade = smoothstep(0.45, 0.95, fbm(cp*1.4 + vec2(0.35, 0.2)));
  vec3 cloudCol = mix(uTop * 0.35 + uHor * 0.35 + vec3(0.18), vec3(1.0, 0.97, 0.93) * 0.95 + uSunCol * 0.15 * above, cshade) * (1.0 - uNight * 0.82);
  cloudCol = mix(cloudCol, vec3(0.35,0.36,0.4)*(1.0-uNight*0.8), uRain);
  col = mix(col, cloudCol, cl * smoothstep(0.0, 0.18, d.y) * 0.75);
  // stars
  vec2 sp = floor(d.xz / max(d.y,0.1) * 220.0);
  float st = step(0.9965, h21(sp)) * uNight * uStars * smoothstep(0.1, 0.4, d.y) * (1.0 - cl);
  col += vec3(st);
  // moon
  vec3 md = normalize(vec3(-0.4, 0.55, 0.6));
  col += vec3(1.0,0.95,0.85) * smoothstep(0.9993, 0.9996, dot(d, md)) * uNight * uStars;
  gl_FragColor = vec4(col, 1.0);
}`;

export class Env {
  constructor(scene, renderer, quality) {
    this.scene = scene; this.renderer = renderer;
    this.hour = 17.4; this.day = 1; this.speed = 1 / 60; // 1 real minute = 1 game hour
    this.rain = 0; this.rainTarget = 0; this.weatherTimer = 240; this.cloud = 0.35;
    const skyGeo = new THREE.SphereGeometry(1, 32, 16);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.35 }, uRain: { value: 0 }, uStars: { value: 1 } },
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat); this.sky.scale.setScalar(5000); this.sky.renderOrder = 2; this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = quality.shadows;
    const sz = quality.shadowSize;
    this.sun.shadow.mapSize.set(sz, sz);
    const sc = this.sun.shadow.camera; const rg0 = this.range = quality.shadowRange || 110; sc.left = -rg0; sc.right = rg0; sc.top = rg0; sc.bottom = -rg0; sc.near = 10; sc.far = 900;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6; this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbdd4ff, 0x6a4a36, 0.8); scene.add(this.hemi);
    this.fill = new THREE.AmbientLight(0xffffff, 0.1); scene.add(this.fill);
    scene.fog = new THREE.Fog(0xb3c6e0, 0.001, 1900);

    // rain streaks
    const N = 4000, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 120, y = Math.random() * 50, z = (Math.random() - 0.5) * 120; pos.set([x, y, z, x + 0.1, y - 0.9, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.0, depthWrite: false }));
    this.rainMesh.frustumCulled = false; scene.add(this.rainMesh);

    this.state = {}; this._envTimer = 0; this.pmrem = new THREE.PMREMGenerator(renderer);
    this._envScene = new THREE.Scene(); this._envSky = new THREE.Mesh(skyGeo, this.skyMat.clone()); this._envSky.scale.setScalar(100); this._envScene.add(this._envSky);
    // Image-based lighting from real HDR panoramas (dawn / day / golden hour / night). Each one is prefiltered once with
    // PMREM and rotated so the sun baked into the panorama lines up with the game's sun.
    this.hdr = {}; this._hdrKey = null; this._sky = {}; this._skyInfo = fetch('assets/hdr/sky.json').then((r) => r.json());
    this.night = 0; this.update(0, new THREE.Vector3(), true);
  }
  // The panorama for one part of the day. Its own sun was already held down by tools/texgen/sky.py: otherwise it shows up as a second sun in every puddle and window.
  loadSky(k = this.hdrKeyFor(this.hour)) {
    return this._sky[k] ||= this._skyInfo.then(async (info) => {
      const I = info[k], d = new HDRLoader().setDataType(THREE.HalfFloatType).parse(await fetchBinary(`assets/hdr/${I.file}_${LITE.on ? '512' : '1k'}.hdr`));
      const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
      t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true; t.needsUpdate = true; t.mapping = THREE.EquirectangularReflectionMapping;
      const rt = this.pmrem.fromEquirectangular(t); t.dispose();
      this.hdr[k] = { tex: rt.texture, sun: new THREE.Vector3(...I.sun), gain: I.gain }; this._envTimer = 0;
    }).catch((e) => { console.warn('sky', k, e); });
  }
  hdrKeyFor(h) { return h >= 5.4 && h < 7.6 ? 'dawn' : h >= 7.6 && h < 15.8 ? 'day' : h >= 15.8 && h < 19.7 ? 'golden' : 'night'; }
  sample(h) {
    let a = KEYS[0], b = KEYS[1];
    for (let i = 0; i < KEYS.length - 1; i++) if (h >= KEYS[i].h && h <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; break; }
    const t = smooth(clamp((h - a.h) / (b.h - a.h), 0, 1));
    const s = this.state;
    s.top = (s.top || new THREE.Color()).copy(a.topC).lerp(b.topC, t);
    s.hor = (s.hor || new THREE.Color()).copy(a.horC).lerp(b.horC, t);
    s.sunC = (s.sunC || new THREE.Color()).copy(a.sunC).lerp(b.sunC, t);
    s.fog = (s.fog || new THREE.Color()).copy(a.fogC).lerp(b.fogC, t);
    s.si = lerp(a.si, b.si, t); s.amb = lerp(a.amb, b.amb, t); s.night = lerp(a.night, b.night, t);
    return s;
  }
  setHour(h) { this.hour = ((h % 24) + 24) % 24; this._envTimer = 0; }
  get timeString() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); const ap = h >= 12 ? 'PM' : 'AM'; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`; }
  update(dt, focus, force = false) {
    this.hour += dt * this.speed; if (this.hour >= 24) { this.hour -= 24; this.day++; }
    // weather changes
    this.weatherTimer -= dt; if (this.weatherTimer < 0) { this.weatherTimer = 200 + Math.random() * 300; this.rainTarget = Math.random() < 0.25 ? 1 : 0; }
    this.rain = lerp(this.rain, this.rainTarget, 1 - Math.exp(-dt * 0.08));
    const s = this.sample(this.hour);
    // sun path: rises east (+x), sets west (-x), slightly south (+z)
    const dayT = (this.hour - 6) / 13.5; // 0 at 6:00, 1 at 19:30
    const ang = dayT * Math.PI;
    const sunDir = new THREE.Vector3(Math.cos(ang), Math.sin(ang) * 0.92 + 0.02, 0.38).normalize();
    const isDay = sunDir.y > -0.02;
    const lightDir = isDay ? sunDir.clone() : new THREE.Vector3(-0.4, 0.75, 0.55).normalize(); // moonlight
    if (isDay && lightDir.y < 0.12) lightDir.y = 0.12, lightDir.normalize();
    const u = this.skyMat.uniforms;
    const rainDim = 1 - this.rain * 0.55;
    u.uTop.value.copy(s.top).multiplyScalar(rainDim).lerp(new THREE.Color(0x59606c).multiplyScalar(1 - s.night * 0.85), this.rain * 0.6);
    u.uHor.value.copy(s.hor).multiplyScalar(rainDim).lerp(new THREE.Color(0x7a808a).multiplyScalar(1 - s.night * 0.85), this.rain * 0.6);
    u.uSunCol.value.copy(s.sunC); u.uSunDir.value.copy(sunDir); u.uNight.value = s.night * (1 - this.rain); u.uTime.value += dt; u.uCloud.value = this.cloud + this.rain; u.uRain.value = this.rain;
    this.sun.color.copy(s.sunC); this.sun.intensity = s.si * (1 - this.rain * 0.7);
    this.sun.position.copy(focus).addScaledVector(lightDir, 400); this.sun.target.position.copy(focus);
    // snap the shadow camera to whole texels in light space, so shadow edges on buildings don't crawl as you move
    { const texel = this.range * 2 / this.sun.shadow.mapSize.x, X = this._sx ||= new THREE.Vector3(), Y = this._sy ||= new THREE.Vector3();
      X.set(0, 1, 0).cross(lightDir).normalize(); Y.copy(lightDir).cross(X); const a = focus.dot(X), b = focus.dot(Y);
      const da = Math.round(a / texel) * texel - a, db = Math.round(b / texel) * texel - b;
      for (const o of [this.sun, this.sun.target]) o.position.addScaledVector(X, da).addScaledVector(Y, db); }
    this.sun.target.updateMatrixWorld();
    this.hemi.color.copy(s.top).lerp(new THREE.Color(0xfff1e0), 0.6); this.hemi.groundColor.set(0x6a4a36).multiplyScalar(0.5 + (1 - s.night) * 0.5);
    this.hemi.intensity = s.amb * (this._hdrKey ? 0.8 : 1.25); this.fill.intensity = 0.06 + s.night * 0.14;
    this.scene.fog.color.copy(s.fog).lerp(new THREE.Color(0x8a9099).multiplyScalar(1 - s.night * 0.8), this.rain * 0.7);
    // height fog (see shading.js): far = haze distance, near = ground-mist density (thicker at dawn, at night and in rain)
    const h = this.hour, dawnMist = Math.exp(-(((h - 6.4) / 1.3) ** 2));
    this.scene.fog.near = 0.0006 + dawnMist * 0.0022 + s.night * 0.0012 + this.rain * 0.006;
    this.scene.fog.far = (2100 - s.night * 500) - this.rain * 1300;
    // shared light uniforms for rim light, skin/leaf scattering and caustics
    SH.uSunDirW.value.copy(lightDir); SH.uNight.value = s.night;
    SH.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    SH.uRimCol.value.copy(s.hor).lerp(s.sunC, 0.35).multiplyScalar((0.55 * (1 - s.night) + 0.3 * s.night) * (1 - this.rain * 0.4));
    SH.uRimCol.value.r += 0.16 * s.night; SH.uRimCol.value.g += 0.19 * s.night; SH.uRimCol.value.b += 0.27 * s.night; // cool edge so people read against dark streets
    this.sky.position.copy(focus);
    this.night = s.night; this.sunDir = sunDir;
    this.rainMesh.material.opacity = this.rain * 0.45; this.rainMesh.visible = this.rain > 0.02;
    if (this.rainMesh.visible) {
      this.rainMesh.position.set(focus.x, focus.y - 5 - ((u.uTime.value * 30) % 10), focus.z);
    }
    // environment lighting: HDR panorama for this time of day (procedural sky until the panoramas have loaded)
    if (this.indoor) { this.sun.intensity = 0; this.fill.intensity = 0; this.hemi.intensity = 0.6; this.hemi.color.set(0xfff0dc); this.hemi.groundColor.set(0x8a7460); this.rainMesh.visible = false; SH.uSunCol.value.setRGB(0, 0, 0); SH.uRimCol.value.setRGB(0.1, 0.09, 0.08); this.scene.fog.near = 1e-6; this.scene.fog.far = 4000; this.scene.environmentIntensity = 0.16; this._envTimer = 0; return; }
    this._envTimer -= dt;
    if (this._envTimer <= 0 || force) {
      this._envTimer = 2;
      let key = this.hdrKeyFor(this.hour); this.loadSky(key); this.loadSky(this.hdrKeyFor((this.hour + 0.8) % 24)); // the next one arrives a little before it's needed
      if (!this.hdr[key] && this._hdrKey) key = this._hdrKey; const H = this.hdr[key];
      if (H) {
        if (this._lastRT) { this._lastRT.dispose(); this._lastRT = null; }
        this.scene.environment = H.tex; this._hdrKey = key;
        // rotate the panorama about Y so its sun sits where ours is (world dir w samples the env at R(-θ)·w)
        const az = (v) => Math.atan2(v.z, v.x);
        const th = az(H.sun) - az(isDay ? sunDir : lightDir);
        this.scene.environmentRotation.set(0, th, 0);
        const ei = key === 'night' ? 1.35 : key === 'dawn' ? 0.8 : key === 'golden' ? 0.95 : 0.85;
        this.scene.environmentIntensity = ei * H.gain * (1 - this.rain * 0.4);
      } else {
        const eu = this._envSky.material.uniforms; for (const k in u) eu[k].value = u[k].value?.clone ? u[k].value.clone() : u[k].value; eu.uStars.value = 0; // no stars/moon in reflections
        const rt = this.pmrem.fromScene(this._envScene, 0.02);
        this._lastRT?.dispose();
        this.scene.environment = rt.texture; this._lastRT = rt;
        this.scene.environmentIntensity = 0.35 + (1 - s.night) * 0.45;
      }
    }
  }
}
