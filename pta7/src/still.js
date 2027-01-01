// Scenery that never moves. three.js walks every object in the scene each frame and works out where it is again: about
// 4,500 of them here, most of it street scenery and people who are out of view. This walks only what can have moved.
const LIVE = 'live'; // set userData.live on anything in the city that an updater moves
export function skipStill(scene) {
  scene.updateMatrixWorld = (force) => {
    for (const o of scene.children) {
      if (o.userData.still) { const l = o.userData.moving; if (l) for (const q of l) q.updateMatrixWorld(true); continue; }
      if (o.visible) o.updateMatrixWorld(force); // hidden ones catch up on the frame they are shown again
    }
  };
}
// everything added to the scene from `from` on stays where it is now, apart from lights and what is marked live
export function markStill(scene, from = 0) {
  for (const o of scene.children.slice(from)) {
    if (o.userData[LIVE] || o.isLight) continue; o.updateMatrixWorld(true); o.userData.still = true;
    const moving = []; o.traverse((q) => { if (q !== o && q.userData[LIVE]) moving.push(q); }); if (moving.length) o.userData.moving = moving;
  }
}

// Small things on walls and pavements are a pixel or less from a few blocks away, and each block of them is its own draw.
const reach = []; let scale = 1; export const setReach = (k) => { scale = k; };
export function drawWithin(group, metres) { group.traverse((m) => { if (m.isMesh) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); reach.push([m, metres]); } }); return group; }
export function updateReach(x, z) { for (const [m, d] of reach) { const s = m.geometry.boundingSphere, r = d * scale + s.radius, dx = s.center.x - x, dz = s.center.z - z; m.visible = dx * dx + dz * dz < r * r; } }
