// Third-person on-foot camera, over-the-shoulder aim camera and a low, centered chase camera for driving.
// The camera is a small sphere swept from the look target toward its ideal spot: it stops in front of
// buildings, raised terrain (Art Museum terrace) and other vehicles, so it never ends up inside geometry.
import * as THREE from 'three';
import { clamp, lerp, angDiff, damp } from './util.js';
import { colliders, WATER_Y } from './map.js';
import { heightAt as landAt } from './city.js';
import { spanAt } from './river.js';
// the camera stays above the water, and goes under a bridge when you do (from: the height it looks from)
const CEIL = -0.5, heightAt = (x, z, from = 0) => (from < CEIL && spanAt(x, z) ? WATER_Y + 0.1 : Math.max(landAt(x, z), WATER_Y + 0.1));

const CAM_R = 0.24;          // camera probe radius (covers the near plane's corners at NEAR_CLOSE)
const NEAR_FAR = 0.3, NEAR_CLOSE = 0.1;
const _q = [];

// first blocked distance along a 3D ray, treating the camera as a sphere of radius r
export function sweepSphere(ox, oy, oz, dx, dy, dz, maxD, r, vehicles, self) {
  const step = 0.2, boxes = colliders.query(ox + dx * maxD / 2, oz + dz * maxD / 2, Math.max(Math.abs(dx), Math.abs(dz)) * maxD / 2 + r + 0.1, _q); // everything along the way, looked up once
  const blocked = (x, y, z) => {
    if (heightAt(x, z, oy) > y - r || oy < CEIL && y + r > CEIL && spanAt(x, z)) return true;
    for (const b of boxes) {
      if (b.kind === 'water' || b.kind === 'pole' || b.kind === 'tree') continue;
      if (y - r < (b.h ?? 99) && y + r > (b.y0 ?? -5) && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
    }
    if (vehicles) for (const v of vehicles) {
      if (v === self || v.dead && v.sunk || v.T.bike) continue;
      const ex = x - v.x, ez = z - v.z; if (ex * ex + ez * ez > (v.radius + r + 0.5) ** 2) continue;
      const fx = Math.sin(v.h), fz = Math.cos(v.h); const lf = ex * fx + ez * fz, ls = ex * -fz + ez * fx;
      if (Math.abs(lf) < v.T.L / 2 + r && Math.abs(ls) < v.T.W / 2 + r && y - r < v.y + v.T.H + 0.35) return true;
    }
    return false;
  };
  let free = 0;
  for (let t = step; t <= maxD + 1e-6; t += step) {
    if (blocked(ox + dx * t, oy + dy * t, oz + dz * t)) {
      // refine the contact between the last free sample and this one
      let a = free, b = t;
      for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (blocked(ox + dx * m, oy + dy * m, oz + dz * m)) b = m; else a = m; }
      return a;
    }
    free = t;
  }
  return maxD;
}

export class CameraRig {
  constructor(camera) {
    this.cam = camera; this.yaw = Math.PI; this.pitch = 0.18; this.dist = 4.6; this.idle = 0; this.mode = 0; // 0 normal, 1 far, 2 close
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.fov = 58; this.aimBlend = 0; this.shake = 0;
    this.blocked = false; this.vehicles = null;
  }
  // recoil: snaps up, then settles most of the way back
  kick(k) { this.recoil = Math.min(0.16, (this.recoil || 0) + k); this.pitch -= k; this.yaw += (Math.random() - 0.5) * k * 0.9; }
  update(dt, input, player, fx, opts = {}) {
    if (this.recoil > 0) { const b = Math.min(this.recoil, this.recoil * dt * 7 + dt * 0.02); this.recoil -= b; this.pitch += b * 0.8; }
    const m = input.mouse; const sens = 0.0024 * (input.sens || 1);
    if (Math.abs(m.dx) + Math.abs(m.dy) > 0) this.idle = 0; else this.idle += dt;
    this.yaw -= m.dx * sens; this.pitch += m.dy * sens * (input.invertY ? -1 : 1);
    this.pitch = clamp(this.pitch, -0.6, 1.2);
    if (input.hit('KeyV')) this.mode = (this.mode + 1) % 3;
    const v = player.vehicle;
    let tx, ty, tz, dist, fovT = 58;
    this.aimBlend = damp(this.aimBlend, player.aiming ? 1 : 0, 14, dt);
    if (v) {
      const sp = v.speed, fwdYaw = v.h + (v.forwardSpeed < -2 ? 0 : Math.PI);
      // auto-center behind the car when the mouse is idle and we're moving
      if (this.idle > 1.2 && sp > 3 && !player.aiming) { this.yaw += angDiff(this.yaw, fwdYaw) * Math.min(1, dt * 2.2); this.pitch = lerp(this.pitch, 0.12, Math.min(1, dt * 1.5)); }
      const L = v.T.L; dist = (L * 0.95 + 3.4) * [1, 1.45, 0.75][this.mode];
      // the camera trails acceleration and slides a touch wide in corners
      const acc = v.ax || 0, lat = v.ay || 0; this.lagF = damp(this.lagF || 0, clamp(acc * 0.055, -0.45, 0.6), 4, dt); this.lagS = damp(this.lagS || 0, clamp(lat * 0.016, -0.3, 0.3), 4, dt); dist += this.lagF;
      tx = v.x + v.vx * 0.06 - Math.cos(v.h) * this.lagS; ty = v.y + v.T.H * 0.9 + 0.6; tz = v.z + v.vz * 0.06 + Math.sin(v.h) * this.lagS;
      fovT = 58 + clamp(sp - 10, 0, 40) * 0.32;
    } else {
      const p = player.pos; dist = (player.aiming ? 2.4 : opts.indoor ? 3.1 : 4.4) * [1, 1.4, 0.75][this.mode];
      const inAir = player.onGround === false || player.control; this.eye = this.eye === undefined || Math.abs(this.eye - p.y) > 3 ? p.y : damp(this.eye, p.y, inAir ? 5 : 14, dt);
      tx = p.x; ty = this.eye + 1.62 - (player.landT > 0 ? 0.05 : 0); tz = p.z;
      const st = player.g?.features?.stealth, cv = st?.view(dt, this.yaw); if (cv) { ty -= cv.drop; tx += cv.x; tz += cv.z; } // lower when crouched, out on the open side in cover
      if (cv?.off) { const s = Math.sign(cv.off), rx = Math.cos(this.yaw) * s, rz = -Math.sin(this.yaw) * s, off = sweepSphere(tx, ty, tz, rx, 0, rz, Math.abs(cv.off), CAM_R, this.vehicles, null); tx += rx * off; tz += rz * off; }
      else if (this.aimBlend > 0.01) {
        // shoulder offset, shortened if the player's right side is against a wall
        const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), want = 0.62 * this.aimBlend;
        const off = sweepSphere(tx, ty, tz, rx, 0, rz, want, CAM_R, null, null);
        tx += rx * off; tz += rz * off; ty += 0.05 * this.aimBlend;
      }
      fovT = player.sprinting ? 62 : player.aiming ? 50 : 58;
    }
    if (player.eyeY !== undefined) ty = player.eyeY; // swimming, or ducking under a bridge
    this.look.set(tx, ty, tz);
    // spherical offset from the target toward the camera
    const pitch = lerp(this.pitch, 0.03, player.low || 0), cp = Math.cos(pitch), sx = Math.sin(this.yaw) * cp, sz = Math.cos(this.yaw) * cp, sy = Math.sin(pitch);
    const nearCars = this._near || (this._near = []); nearCars.length = 0;
    if (this.vehicles) for (const o of this.vehicles) if (o !== v && Math.abs(o.x - tx) < dist + o.radius + 1 && Math.abs(o.z - tz) < dist + o.radius + 1) nearCars.push(o);
    const free = sweepSphere(tx, ty, tz, sx, sy, sz, dist, CAM_R, nearCars, v);
    this.blocked = free < dist - 0.05;
    const d = Math.max(0.2, free);
    // snap in instantly when something gets between us and the target, ease back out when it clears
    this.dist = d < this.dist ? d : Math.min(d, damp(this.dist, d, 4, dt));
    let px = tx + sx * this.dist, py = ty + sy * this.dist, pz = tz + sz * this.dist;
    py = Math.max(py, (ty < CEIL ? heightAt(px, pz, ty) : Math.max(opts.groundY ?? heightAt(px, pz), WATER_Y + 0.1)) + 0.3);
    this.pos.set(px, py, pz);
    // a closer near plane only while hugging geometry (keeps depth precision for the far city otherwise)
    const nearT = this.blocked || this.dist < 1.5 ? NEAR_CLOSE : NEAR_FAR;
    if (this.cam.near !== nearT) { this.cam.near = nearT; this.cam.updateProjectionMatrix(); }
    // hide the player's own body when the camera is squeezed against them
    if (!v && player.ped?.char) player.ped.char.root.visible = this.dist > 0.75;
    const shake = (fx?.shake || 0) * 0.35 + (opts.speedShake || 0);
    this.cam.position.set(px + (Math.random() - 0.5) * shake, py + (Math.random() - 0.5) * shake, pz + (Math.random() - 0.5) * shake);
    this.cam.lookAt(tx, ty + (v ? 0.2 : 0), tz);
    this.fov = damp(this.fov, fovT, 4, dt); if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
    player.g?.features?.arsenal?.view(this, player); // through a scope
  }
  // forward direction on the ground plane (where the camera looks)
  forward() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
}
