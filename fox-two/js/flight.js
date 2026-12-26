// Flight model: lift, drag, thrust and gravity with fly-by-wire control laws. Each jet's numbers come from jets.js.
import * as THREE from 'three';
import { JETS } from './jets.js';
const G = 9.81;
const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), F = new THREE.Vector3(), dq = new THREE.Quaternion(), qi = new THREE.Quaternion(), L = new THREE.Vector3();
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
export const rho = h => 1.225 * Math.pow(Math.max(.05, 1 - 2.2558e-5 * h), 4.256);
export const sound = h => 340.3 * Math.sqrt(Math.max(.75, 1 - 2.2558e-5 * h));
export const sweepAt = (J, mach) => J.sweep ? cl((mach - .72) / .28, 0, 1) : 0;
const liftC = a => { const s = Math.abs(a), k = s < .42 ? 3.9 * s : Math.max(.5, 1.638 - (s - .42) * 1.5); return Math.sign(a) * k; };

export function newFlight(type = 'raptor') { return { J: JETS[type] || JETS.raptor, sweep: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), thr: .8, eng: .8, ab: 0, g: 1, aoa: 0, mach: .8, ias: 250, stall: 0, fuelAB: 1 }; }
// c: {pitch, roll, yaw: -1..1, thr: 0..1, ab: bool, brk: 0..1 air brake, vec: bool, brakes and afterburner together, which throws the nose past the flight path, pilot: human control}   dmg: 0..1 loss of performance
export function stepFlight(s, c, dt, dmg = 0) {
  const J = s.J, MASS = J.mass, MIL = J.mil, AB = J.ab, V = Math.max(1, s.v.length()), h = s.p.y, R = rho(h), Q = .5 * R * V * V; s.mach = V / sound(h); s.ias = V * Math.sqrt(R / 1.225);
  L.copy(s.v).applyQuaternion(qi.copy(s.q).invert()); const fw = -L.z; s.aoa = Math.atan2(-L.y, Math.max(1, Math.abs(fw))) * (fw < 0 ? 2 : 1); s.beta = Math.atan2(L.x, Math.max(1, fw));
  f.set(0, 0, -1).applyQuaternion(s.q); u.set(0, 1, 0).applyQuaternion(s.q); r.set(1, 0, 0).applyQuaternion(s.q);
  s.sweep = sweepAt(J, s.mach); const S = J.S * (1 - .24 * s.sweep), wv = J.wave * (1 - .45 * s.sweep); // swept wings: less lift, less transonic drag
  // engines
  const vec = c.vec && c.ab, thr = vec ? .6 : c.thr; s.eng += cl(thr - s.eng, -dt * 1.8, dt * 1.2); s.ab += cl((c.ab && s.eng > .5 ? 1 : 0) - s.ab, -dt * 3, dt * 1.6);
  const dr = Math.pow(R / 1.225, .72), th = (MIL * (.06 + .94 * s.eng) + (AB - MIL) * s.ab) * dr * (1 + .22 * cl(s.mach - .3, 0, 1.4)) * (1 - .5 * dmg);
  // aerodynamics
  const CL = liftC(s.aoa), wave = wv * (.021 * cl((s.mach - .88 + .12 * (J.wave > 3)) / .2, 0, 1) - .006 * cl(s.mach - 1.2, 0, 1)), brake = .16 * (vec || c.thr < .03 ? 1 : c.brk || 0);
  const CD = J.cd0 + wave + brake + .02 * dmg + .115 * CL * CL + .9 * Math.max(0, Math.abs(s.aoa) - .44) + 1.1 * s.beta * s.beta;
  const lift = Q * S * CL * (1 - .15 * dmg), drag = Q * S * CD, side = -Q * S * 2.2 * s.beta;
  F.copy(s.v).multiplyScalar(-drag / V).addScaledVector(f, th * Math.cos(.0)); // drag + thrust
  const vd = L.copy(s.v).divideScalar(V), lx = u.clone().addScaledVector(vd, -u.dot(vd)).normalize(); F.addScaledVector(lx, lift).addScaledVector(r, side);
  const nzAero = (lift + th * Math.sin(s.aoa)) / (MASS * G); s.g += (nzAero - s.g) * Math.min(1, dt * 12);
  F.divideScalar(MASS); F.y -= G; s.v.addScaledVector(F, dt); s.p.addScaledVector(s.v, dt);
  // fly-by-wire: stick asks for g, limited by structure and angle of attack
  const auth = cl(Q / 9000, vec ? .6 : .12, 1), nzMax = J.g * (1 - .3 * dmg), amax = vec ? J.post : c.ab && V < 170 ? .62 : .46;
  // Give the pilot more push authority without raising the pull limit or retuning the AI.
  const pushMax = c.pilot ? nzMax * .7 : 3, response = c.pilot ? Math.min(1, Math.abs(c.pitch) * 3) : 0;
  const want = u.y + c.pitch * (c.pitch >= 0 ? nzMax - u.y : pushMax + u.y);
  const aT = vec && c.pitch > .5 ? amax : cl(want * MASS * G / Math.max(Q * S, 1) / 3.9, c.pilot ? -.35 : -.22, amax), path = (nzAero - u.y) * G / V, qF = path + (aT - s.aoa) * cl(2.2 + V / 90, 2, 5.2) * J.rate * (1 + .35 * response) - (vec ? 0 : Math.max(0, nzAero - nzMax) * .5), kP = cl((Math.abs(c.pitch) - .04) / .3, 0, 1), slow = vec ? 1 : cl((V - 85) / 40, 0, 1);
  const qC = (c.pitch * 1.1 * (1 - kP) + qF * kP) * slow + (path + (.3 - Math.max(.3, s.aoa)) * 3) * (1 - slow); // a light touch nudges the nose, a firm pull commands g
  const pMax = 4.1 * J.roll * cl(V / 260, .25, 1) * (1 - .4 * dmg), bT = -c.yaw * (vec ? .34 : .2), rC = (r.y * G / V) + (s.beta - bT) * -2.6;
  s.stall = cl((Math.abs(s.aoa) - .40) / .16, 0, 1) * (V < 210 ? 1 : 0);
  s.w.x += (cl(qC, -1.1, 1.5) - s.w.x) * Math.min(1, dt * (9 + 7 * response) * auth); s.w.z += (-c.roll * pMax - s.w.z) * Math.min(1, dt * 7 * auth); s.w.y += (cl(rC, -.7, .7) - s.w.y) * Math.min(1, dt * 5 * auth);
  dq.set(s.w.x * dt / 2, s.w.y * dt / 2, s.w.z * dt / 2, 1).normalize(); s.q.multiply(dq).normalize();
}
// steer the nose toward a world direction (mouse-aim assist and AI pilots share this)
export function steer(s, dir, out, gain = 1) {
  L.copy(dir).applyQuaternion(qi.copy(s.q).invert()); const off = Math.acos(cl(-L.z, -1, 1)); r.set(1, 0, 0).applyQuaternion(s.q); u.set(0, 1, 0).applyQuaternion(s.q);
  const bank = Math.atan2(L.x, L.y), lev = Math.atan2(r.y, u.y), k = cl((off - .035) / .13, 0, 1);
  // pushing is fine for small downward corrections; roll and pull for anything larger
  let rollErr = bank * k * cl(off * 6, .2, 1) + lev * (1 - k) * .8; if (k < 1) rollErr += L.x * 5 * (1 - k);
  out.roll = cl(rollErr * 1.7 + s.w.z * .22, -1, 1); const al = Math.cos(bank); out.pitch = cl((L.y > 0 || off < .12 ? L.y * 6.5 : al * 1.2) * gain + (k > .5 ? Math.max(0, al) * cl(off * 1.6, 0, .9) : 0), -.6, 1); if (-L.z < 0) out.pitch = Math.max(.6, out.pitch);
  out.yaw = cl(L.x * 3.5 * (1 - k * .7), -1, 1); return off;
}
