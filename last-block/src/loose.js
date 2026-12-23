// Street props that move: oil drums, bins, crates, chairs... Rigid bodies with mass (kg), tumbling and rolling.
import * as THREE from 'three';
import * as W from './world.js';

const G = 13, v3 = () => new THREE.Vector3(), up = v3(), a = v3(), t = v3(), Y = new THREE.Vector3(0, 1, 0), dq = new THREE.Quaternion(), M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), ax = [new THREE.Vector3(1, 0, 0), Y, new THREE.Vector3(0, 0, 1)];
const list = W.loose, active = new Set(), rnd = (x, y) => x + Math.random() * (y - x);
// Half height of the turned body, so it always rests on the ground.
function half(p) { up.copy(Y).applyQuaternion(p.q); if (p.round) return Math.abs(up.y) * p.h / 2 + Math.sqrt(Math.max(0, 1 - up.y * up.y)) * p.r; let s = 0; for (let i = 0; i < 3; i++) s += Math.abs(t.copy(ax[i]).applyQuaternion(p.q).y) * p.half[i]; return s; }
function place(p) {
  M.compose(p.c, p.q, one).multiply(new THREE.Matrix4().makeTranslation(0, -p.h / 2, 0)); for (const [m, i] of p.at) { m.setMatrixAt(i, M); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
  p.x = p.c.x; p.z = p.c.z; if (p.store) Object.assign(p.store, { x: p.x, z: p.z, x0: p.x - p.r, x1: p.x + p.r, z0: p.z - p.r, z1: p.z + p.r });
  if (p.fire) { a.set(0, p.h / 2, 0).applyQuaternion(p.q).add(p.c); p.fire.x = a.x; p.fire.y = Math.max(0.25, a.y); p.fire.z = a.z; if (p.fire.src) Object.assign(p.fire.src, { x: a.x, y: p.fire.y + 0.7, z: a.z }); }
}
function wake(p) { if (active.has(p)) return; active.add(p); W.liftLoose(p); p.still = 0; }
function rest(p) { active.delete(p); p.v.set(0, 0, 0); p.w.set(0, 0, 0); W.pinLoose(p); }
const pack = p => [list.indexOf(p), ...[...p.c, ...p.v, ...p.w, ...p.q].map(x => Math.round(x * 1000) / 1000), +active.has(p)];

export class Loose {
  // on: { sync(state), sound(p, speed), mine(vehicle), struck(p, zombie, speed), changed() }
  constructor(on) { // after the world is built
    this.on = on; this.list = list; for (const p of list) { p.c = new THREE.Vector3(p.x, p.h / 2, p.z); p.v = v3(); p.w = v3(); p.q = new THREE.Quaternion().setFromAxisAngle(Y, p.ry); p.home = [p.c.clone(), p.q.clone()]; p.hitT = 0; }
  }
  reset() { for (const p of list) { if (!active.has(p) && !p.moved) continue; active.delete(p); W.liftLoose(p); p.c.copy(p.home[0]); p.q.copy(p.home[1]); p.v.set(0, 0, 0); p.w.set(0, 0, 0); p.moved = false; p.fixedWalk = true; place(p); W.pinLoose(p); } }
  near(x, z, r) { return list.filter(p => Math.abs(p.c.x - x) < r && Math.abs(p.c.z - z) < r); }
  // Push along (nx, nz) with a speed change dv; lift throws it up, and off-centre hits set it tumbling.
  kick(p, nx, nz, dv, lift = 0) {
    wake(p); p.moved = true; p.mine = true; p.v.x += nx * dv; p.v.z += nz * dv; p.v.y = Math.max(p.v.y, lift); const s = Math.min(14, dv * 0.75 / Math.max(0.2, p.r)); p.w.x += nz * s + rnd(-0.12, 0.12) * s; p.w.z += -nx * s + rnd(-0.12, 0.12) * s; p.w.y += rnd(-0.35, 0.35) * s; if (dv > 0.8 || !(p.sent > 0)) this.tell(p);
  }
  tell(p) { p.sent = 0.12; this.on.sync(pack(p)); }
  read(s) { if (!Array.isArray(s) || s.length < 15 || !s.every(Number.isFinite)) return; const p = list[s[0]]; if (!p) return; wake(p); p.moved = true; p.mine = false; p.c.fromArray(s, 1); p.v.fromArray(s, 4); p.w.fromArray(s, 7); p.q.fromArray(s, 10).normalize(); if (!s[14]) { place(p); rest(p); } }
  state() { return list.filter(p => p.moved).map(pack); }
  blast(x, y, z, r, power) { if (y > 2) return; for (const p of this.near(x, z, r + 2)) { const dx = p.c.x - x, dz = p.c.z - z, d = Math.hypot(dx, dz) + 0.05; if (d > r + 2) continue; const k = (1 - d / (r + 2)) * power / Math.sqrt(p.m / 20); this.kick(p, dx / d, dz / d, k, k * 0.65); } }
  // Vehicles hand over momentum, and lose the same amount themselves.
  hitBy(v, fleet, dt) {
    if (Math.hypot(v.vx, v.vz) < 0.3) return; const R = v.T.L + 1.2, mass = v.T.ram * 1000, mine = this.on.mine(v);
    for (const p of this.near(v.x, v.z, R)) {
      if (p.c.y - p.r > v.T.h) continue; const h = fleet.hits(v, p.c.x, p.c.z, p.r * 0.95); if (!h) continue; const l = Math.hypot(h[0], h[1]) + 1e-6, nx = h[0] / l, nz = h[1] / l;
      const wx = v.vx - v.w * (p.c.z - v.z), wz = v.vz + v.w * (p.c.x - v.x), rv = (wx - p.v.x) * nx + (wz - p.v.z) * nz; if (!mine) continue; wake(p); p.moved = p.mine = true; p.c.x += h[0]; p.c.z += h[1];
      if (rv > 0.15) { const dv = 1.3 * rv * mass / (mass + p.m), j = dv * p.m / mass; v.vx -= nx * j; v.vz -= nz * j; this.kick(p, nx, nz, dv, rv > 3 ? Math.min(4.8, rv * rnd(0.16, 0.34)) : 0); if (rv > 1.5 && !(p.hitT > 0)) { p.hitT = 0.25; this.on.sound(p, rv, true); } }
      p.squeeze = v;
    }
  }
  // Someone walking or sprinting into a prop; e has x, z, vx, vz.
  brush(e, r) { const sp = Math.hypot(e.vx, e.vz); if (sp < 0.6) return; for (const p of this.near(e.x, e.z, r + 0.8)) { const dx = p.c.x - e.x, dz = p.c.z - e.z, d = Math.hypot(dx, dz) + 1e-3; if (d > r + p.r || p.c.y > 1.6 || p.m > 40) continue; const k = (e.vx * dx + e.vz * dz) / d * Math.min(1, 14 / (p.m + 4)) - (p.v.x * dx + p.v.z * dz) / d; if (k < 0.35) continue; if (p.box && sp < 4 && p.m > 10) continue; this.kick(p, dx / d, dz / d, k, k > 2.5 ? 0.8 : 0); if (k > 1.6 && !(p.hitT > 0)) { p.hitT = 0.3; this.on.sound(p, k); } } }
  update(dt, zs) {
    for (const p of active) {
      p.hitT -= dt; p.sent -= dt; const sp0 = Math.hypot(p.v.x, p.v.z), n = Math.max(1, Math.min(8, Math.ceil(Math.max(sp0 * dt / 0.2, dt / 0.017)))), h = dt / n; let ground = false;
      for (let i = 0; i < n; i++) {
        p.v.y -= G * h; p.c.addScaledVector(p.v, h); const e = { x: p.c.x, z: p.c.z, level: 0 };
        if (p.c.y < 2.6) { W.collide(e, p.r * 0.95, 'loose'); const dx = e.x - p.c.x, dz = e.z - p.c.z, d = Math.hypot(dx, dz); if (d > 1e-4) { const nx = dx / d, nz = dz / d, vn = p.v.x * nx + p.v.z * nz; p.c.x = e.x; p.c.z = e.z; if (vn < 0) { p.v.x -= nx * vn * 1.38; p.v.z -= nz * vn * 1.38; p.w.multiplyScalar(0.7); p.w.y += rnd(-1, 1) * -vn * 0.5; if (vn < -1.5 && !(p.hitT > 0)) { p.hitT = 0.2; this.on.sound(p, -vn); } } if (p.squeeze) { p.v.y = Math.max(p.v.y, 3.6); p.v.x += -nz * rnd(-3, 3) + nx * 1.5; p.v.z += nx * rnd(-3, 3) + nz * 1.5; } } }
        p.squeeze = null; const y = half(p); if (p.c.y <= y) { p.c.y = y; if (p.v.y < -1.4) { if (p.v.y < -2.2 && !(p.hitT > 0)) { p.hitT = 0.15; this.on.sound(p, -p.v.y); } p.v.y *= p.soft ? -0.08 : -0.32; p.w.multiplyScalar(0.75); } else { p.v.y = 0; ground = true; } }
        if (ground) this.ground(p, h); const s = p.w.length(); if (s > 1e-3) p.q.premultiply(dq.setFromAxisAngle(a.copy(p.w).divideScalar(s), s * h)).normalize();
      }
      const sp = p.v.length(); if (p.mine && sp > 4 && p.m > 5 && p.c.y < 1.8) for (const z of zs) if (!z.dead && !z.level && Math.abs(z.x - p.c.x) < p.r + 0.35 && Math.abs(z.z - p.c.z) < p.r + 0.35 && z.propT !== p) { z.propT = p; this.on.struck(p, z, sp); p.v.multiplyScalar(0.6); }
      place(p); p.still = ground && sp < 0.18 && p.w.length() < 0.35 ? (p.still || 0) + dt : 0;
      if (p.still > 0.2) { rest(p); if (p.mine) this.on.sync(pack(p)); this.on.changed(); }
    }
  }
  ground(p, h) {
    up.copy(Y).applyQuaternion(p.q); const drag = (mu, x, z) => { const s = p.v.x * x + p.v.z * z, k = Math.min(Math.abs(s), mu * G * h) * Math.sign(s); p.v.x -= x * k; p.v.z -= z * k; };
    if (p.round && Math.abs(up.y) < 0.4) { // on its side: rolls across its axis, scrapes along it
      const l = Math.hypot(up.x, up.z), x = up.x / l, z = up.z / l; drag(0.55, x, z); drag(0.09, -z, x); const roll = (-z * p.v.x + x * p.v.z) / p.r, sp = Math.hypot(p.v.x, p.v.z);
      const turn = sp > 0.6 ? -(p.v.x * x + p.v.z * z) * (p.v.x * -z + p.v.z * x) / (sp * sp) * -1.5 : 0; // the axis swings square to the motion
      a.set(-x * roll * -1, 0, -z * roll * -1); a.y = turn; t.set(-z, 0, x).multiplyScalar(up.y * -9); a.add(t); p.w.lerp(a, 1 - Math.exp(-14 * h)); return;
    }
    const sp = Math.hypot(p.v.x, p.v.z); if (sp > 1e-4) drag(p.round && Math.abs(up.y) > 0.95 ? 0.4 : 0.6, p.v.x / sp, p.v.z / sp);
    let best = null, by = p.round ? 0.8 : 0; if (p.round) { best = Math.abs(up.y) > (sp > 1.6 ? 0.985 : by) ? up : null; } else for (const k of ax) { t.copy(k).applyQuaternion(p.q); if (Math.abs(t.y) > by) { by = Math.abs(t.y); best = a.copy(t); } }
    if (best) { const s = Math.sign(best.y); t.set(-best.z * s, 0, best.x * s).multiplyScalar(11); t.y = p.w.y * Math.exp(-5 * h); p.w.lerp(t, 1 - Math.exp((sp > 2 ? -4 : -12) * h)); } // settles flat on the nearest face
    else { const l = Math.hypot(up.x, up.z) || 1; t.set(up.z / l, 0, -up.x / l).multiplyScalar(6 * Math.sign(up.y || 1)); p.w.lerp(t, 1 - Math.exp(-6 * h)); } // a drum past its edge falls over
  }
}
