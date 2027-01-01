// Keyboard, mouse (pointer lock) and gamepad input.
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.keys = new Set(); this.pressed = new Set(); this.mouse = { dx: 0, dy: 0, l: false, r: false, lP: false, rP: false, wheel: 0 };
    this.locked = false; this.enabled = true; this.sens = 1; this.invertY = false;
    addEventListener('keydown', (e) => {
      if (this.menu) return; // a menu is open: let the page use Tab, Space and the arrows
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.l = this.mouse.r = false; });
    addEventListener('mousemove', (e) => { if (this.locked || e.buttons) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.wantLock) this.lock();
      if (e.button === 0) { this.mouse.l = true; this.mouse.lP = true; } if (e.button === 2) { this.mouse.r = true; this.mouse.rP = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    this.pad = null;
    addEventListener('gamepadconnected', (e) => { this.pad = e.gamepad.index; });
    addEventListener('gamepaddisconnected', (e) => { if (this.pad === e.gamepad.index) { this.pad = null; for (const c of this.padKeys) this.keys.delete(c); this.padKeys.clear(); this.padFire(false); } });
    this.padKeys = new Set(); this.padB = [];
  }
  padFire(on) { if (on && !this.padL) this.mouse.lP = true; if (on || this.padL) this.mouse.l = on; this.padL = on; }
  // once per frame: controller buttons act as the matching keys, and the right stick looks around at the same speed at any frame rate
  poll(dt, driving) {
    const p = this.gp(); if (!p) return; const was = this.padB, now = this.padB = p.b.map((v) => v > 0.5);
    this.mouse.dx += p.rx * Math.abs(p.rx) * 1100 * dt; this.mouse.dy += p.ry * Math.abs(p.ry) * 750 * dt;
    // A jump or handbrake, B phone back, X interact, Y car, LB weapon, RB horn, L3 sprint, R3 camera, d-pad: up phone, down cab, left and right radio
    const map = { 0: 'Space', 1: 'Backspace', 2: 'KeyE', 3: 'KeyF', 5: 'KeyH', 8: 'KeyM', 9: 'Escape', 10: 'ShiftLeft', 11: 'KeyV', 12: 'KeyC', 13: 'KeyT', 14: 'Tab', 15: 'KeyR' };
    if (this.phone || this.phoneOpen?.()) Object.assign(map, { 0: 'Enter', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight', 1: 'KeyC' });
    this.padQ = now[4] || was[4]; if (now[4]) this.keys.add('KeyQ'); else if (was[4]) this.keys.delete('KeyQ'); if (now[4] && !was[4]) this.pressed.add('KeyQ');
    for (const i in map) if (now[i] && !was[i]) { this.sendKey('keydown', map[i]); this.padKeys.add(map[i]); } else if (!now[i] && was[i]) for (const c of [...this.padKeys]) if (c === map[i] || !now.some(Boolean)) { this.sendKey('keyup', c); this.padKeys.delete(c); }
    if (!now[4] && was[4] && !this.wheelOpen) this.mouse.wheel = 1; // a tap cycles, holding opens the wheel
    this.padFire(!driving && now[7]);
  }
  sendKey(type, code) { dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true })); }
  lock() { try { const p = this.canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* sandbox may refuse */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  down(...codes) { return this.enabled && codes.some(c => this.keys.has(c)); }
  hit(...codes) { return this.enabled && codes.some(c => this.pressed.has(c)); }
  gp() {
    if (this.pad == null) return null;
    const g = navigator.getGamepads?.()[this.pad]; if (!g) return null;
    const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
    return { lx: dz(g.axes[0]), ly: dz(g.axes[1]), rx: dz(g.axes[2]), ry: dz(g.axes[3]), b: g.buttons.map(b => b.value) };
  }
  // movement axes for walking/driving combined from keys + pad
  axes() {
    const p = this.gp(), ar = !this.phone; // the arrow keys belong to the phone while it's open
    let x = (this.down('KeyD') || ar && this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || ar && this.down('ArrowLeft') ? 1 : 0);
    let y = (this.down('KeyW') || ar && this.down('ArrowUp') ? 1 : 0) - (this.down('KeyS') || ar && this.down('ArrowDown') ? 1 : 0);
    let throttle = this.down('KeyW') || ar && this.down('ArrowUp') ? 1 : 0, brake = this.down('KeyS') || ar && this.down('ArrowDown') ? 1 : 0;
    if (p) { x += p.lx; y -= p.ly; throttle = Math.max(throttle, p.b[7] || 0); brake = Math.max(brake, p.b[6] || 0); }
    return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), throttle, brake };
  }
  endFrame() { this.pressed.clear(); this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.lP = false; this.mouse.rP = false; this.mouse.wheel = 0; }
}
