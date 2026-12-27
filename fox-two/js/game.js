// Match simulation: jets, guns, missiles, countermeasures, AI pilots, scoring and network sync.
import * as THREE from 'three';
import { groundAt, clearLine, sunAt, HALF } from './world.js';
import { inCloud, cloudBetween } from './clouds.js';
import { newFlight, stepFlight, steer, sound, sweepAt } from './flight.js';
import { TYPES } from './jets.js';
import { VERSION } from './net.js';
import { makeJet, makeMissile } from './jet.js';
import { makeCarrier } from './carrier.js';
import { Ribbon, SMOKE, FIRE, GLOW, SPARK, VAPOR, WISP } from './fx.js';
import { audio } from './audio.js';

// Lock cones are half-angles in radians. Each launch requires its own track.
export const WEAPONS = {
  IR: { name: 'AIM-9X', kind: 'Heat seeker', reload: 10, cone: .255, range: 3600, lock: 1.15, burn: 2.4, acc: 285, g: 40, life: 12, dmg: 650, fov: 1.05 },
  RDR: { name: 'AIM-120', kind: 'Radar', reload: 18, cone: .38, range: 8000, lock: 1.8, burn: 4.6, acc: 215, g: 34, life: 20, dmg: 650, fov: 1.0 },
};
export const SLOTS = ['GUN', 'IR', 'RDR'];
export const FLARE_TIME = 4, REGEN = { wait: 12, rate: 10, low: 25, slow: 2 }, STUN = { dmg: 450, time: 2.5 }; // repairs: seconds unhurt, % a second, and the slower rate below a quarter
export const CARRIER = new THREE.Vector3(13300, 20, -9000), LOWALT = 30, EDGE = HALF - 3500;
export const MODES = { ffa: 'Free for all', teams: 'Two teams', coop: 'Everyone vs AI' };
const NAMES = ['Viper', 'Hawk', 'Reaper', 'Ghost', 'Talon', 'Saber', 'Cobra', 'Raptor'], SKILL = [{ g: .62, aim: .030, react: 1.7, flare: .35, lock: 1.9 }, { g: .82, aim: .015, react: 1.0, flare: .75, lock: 1.35 }, { g: 1, aim: .006, react: .5, flare: .95, lock: 1 }];
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), qa = new THREE.Quaternion(), cl = (x, l, h) => x < l ? l : x > h ? h : x, R = (x, k = 100) => Math.round(x * k) / k, DT = 1 / 120;
const PLAYER_CANNON = { hitRadius: 1.02, damage: 1.08 };
const fwd = (e, o) => o.set(0, 0, -1).applyQuaternion(e.fl.q);

export class Game {
  constructor(gfx, fx, hooks) {
    Object.assign(this, { gfx, fx, hooks, jets: new Map(), bullets: [], missiles: new Map(), flares: [], t: 0, events: [], seq: 1, seen: new Map(), peers: new Map(), net: null, feed: [], cfg: { mode: 'ffa', bots: 3, skill: 1, limit: 15, round: 1, over: 0, win: '' }, sendT: 0, mid: 0, bodies: [] });
    const s = makeCarrier(makeJet); s.position.set(CARRIER.x, 0, CARRIER.z); gfx.scene.add(s); this.me = null; this.myId = 'solo';
  }
  // ---------- roster
  addJet(id, name, team, mine, bot, type = 'raptor') {
    const e = { id, name, team, mine, bot, type, pick: type, fl: newFlight(type), hp: 100, alive: false, kills: 0, deaths: 0, ctl: { pitch: 0, roll: 0, yaw: 0, thr: .8, ab: false }, gun: false, heat: 0, hot: false, gunT: 0, ammo: { IR: 0, RDR: 0 }, rel: { IR: 0, RDR: 0 }, wpn: bot ? 'IR' : 'GUN', calm: 0, stun: 0, hid: false, hidT: 0, lock: { tgt: null, p: 0, on: false }, flare: 0, flareT: 0, flareQ: 0, jam: 0, prot: 0, respawn: 0, snaps: null, err: V(), acc: V(), ai: null, by: null, byT: -99, smoke: 0, rib: null, flags: 0, lk: '', vap: 0, fireT: 0 };
    this.jets.set(id, e); this.paint(e); return e;
  }
  hostile(x, y) { return x !== y && x.team !== y.team; }
  paint(e) { const col = this.me && this.hostile(this.me, e) ? '#c23a28' : '#2f7fd0'; if (e.col === col && e.look === e.type) return; e.col = col; e.look = e.type; e.mesh?.dispose(); e.mesh = makeJet(col, this.gfx.fx, e.type); if (!e.mesh.userData.type) e.mesh.scale.setScalar(e.fl.J.scale); /* one shared model, resized, until each type has its own */ e.mesh.visible = false; this.gfx.scene.add(e.mesh); e.rib ||= [new Ribbon(this.gfx.fx), new Ribbon(this.gfx.fx)]; }
  arm(e, k) { if (k !== 'GUN' && !e.fl.J.load[k]) return false; if (e.wpn !== k) { e.wpn = k; e.lock.p = 0; e.lock.on = false; } return true; }
  drop(id) { const e = this.jets.get(id); if (!e) return; e.mesh.dispose(); e.rib.forEach(r => r.dispose()); this.jets.delete(id); }
  join(name, net, type) {
    this.net = net; this.myId = net?.id || 'solo'; if (net) net.on = m => this.receive(m);
    this.me = this.addJet(this.myId, name, this.cfg.mode === 'coop' ? 'A' : this.myId, true, false, type); this.pickTeam(); this.joined = performance.now(); this.spawn(this.me);
  }
  pickTeam(all) { const m = this.me, M = this.cfg.mode; if (!m) return; if (M === 'ffa') m.team = m.id; else if (M === 'coop') m.team = 'A'; else if (all) m.team = [...this.jets.values()].filter(e => !e.bot).map(e => e.id).sort().indexOf(m.id) % 2 ? 'B' : 'A'; else { const n = { A: 0, B: 0 }; for (const e of this.jets.values()) if (e !== m && !e.bot && n[e.team] !== undefined) n[e.team]++; m.team = n.A <= n.B ? 'A' : 'B'; } for (const e of this.jets.values()) { e.col = null; this.paint(e); } }
  get leader() { let l = this.myId; for (const k of this.peers.keys()) if (k < l) l = k; return l; }
  get isLeader() { return this.leader === this.myId && (!this.net || this.net.status !== 'connecting' || performance.now() - this.joined > 9000); }
  setCfg(x) { if (!this.isLeader) return; const m = this.cfg.mode; Object.assign(this.cfg, x); if (x.mode && x.mode !== m) this.newRound(); }
  newRound() { this.cfg.round++; this.cfg.over = 0; this.cfg.win = ''; this.resetRound(); }
  resetRound() { this.pickTeam(this.cfg.round > 1 && this.jets.size > 1); for (const e of this.jets.values()) if (e.mine) { e.kills = e.deaths = 0; if (e.bot) this.drop(e.id); else this.spawn(e); } }
  manageBots() {
    const bots = [...this.jets.values()].filter(e => e.bot); if (!this.isLeader) { for (const e of bots) if (e.mine) this.drop(e.id); return; }
    const mine = bots.filter(e => e.mine), humans = [...this.jets.values()].filter(e => !e.bot), want = Math.min(this.cfg.bots, 8 - humans.length);
    if (mine.length > want) this.drop(mine.pop().id); else if (mine.length < want) { const used = new Set([...this.jets.values()].map(e => e.name)), nm = NAMES.find(n => !used.has(n)) || 'Bandit', id = 'b' + (this.mid++) + this.myId.slice(-3); let team = id; if (this.cfg.mode === 'coop') team = 'B'; else if (this.cfg.mode === 'teams') { let A = 0, B = 0; for (const e of this.jets.values()) e.team === 'A' ? A++ : B++; team = A <= B ? 'A' : 'B'; } const e = this.addJet(id, nm, team, true, true, TYPES[Math.random() * TYPES.length | 0]); e.ai = { dir: new THREE.Vector3(0, 0, -1), t: 0, tgt: null, off: V(), cd: 4 + Math.random() * 4, fl: 0 }; this.spawn(e); }
  }
  spawn(e) {
    e.type = e.bot ? TYPES[Math.random() * TYPES.length | 0] : e.pick;
    const foes = [...this.jets.values()].filter(o => o.alive && this.hostile(e, o)); let best = null, bs = -1;
    for (let i = 0; i < 14; i++) { const an = Math.random() * 6.283, r = 5000 + Math.random() * 7000, x = Math.cos(an) * r, z = 1500 + Math.sin(an) * r, y = Math.max(1900, groundAt(x, z) + 900) + Math.random() * 700; let m = 6500; for (const f of foes) m = Math.min(m, Math.hypot(f.fl.p.x - x, f.fl.p.z - z)); if (this.cfg.mode !== 'ffa') { const side = e.team === 'A' ? 1 : -1; m += Math.sign(x) === side ? 5000 : 0; } if (m > bs) { bs = m; best = [x, y, z]; } }
    const f = e.fl = newFlight(e.type), J = f.J; this.paint(e); e.wpn = e.bot ? 'IR' : 'GUN'; f.p.set(...best); a.set(-best[0], 0, 1500 - best[2]).normalize(); f.v.copy(a).multiplyScalar(255); f.q.setFromUnitVectors(b.set(0, 0, -1), a); if (a.z > .999) f.q.set(0, 1, 0, 0); { const yw = Math.atan2(-a.x, -a.z); f.q.setFromAxisAngle(b.set(0, 1, 0), yw); }
    Object.assign(e, { hp: 100, alive: true, ammo: { ...J.load }, rel: { IR: 0, RDR: 0 }, flare: 1, flareT: 0, calm: 0, stun: 0, jam: 0, flareQ: 0, heat: 0, hot: false, gun: false, firing: false, gunT: 0, fireT: 0, prot: 4, by: null, byT: -99, vap: 0 }); e.lock = { tgt: null, p: 0, on: false }; e.ctl.thr = .85; e.ctl.ab = false; if (e === this.me) this.hooks.spawned?.(e);
  }
  // ---------- combat
  emit(...x) { this.events.push([this.seq++, performance.now(), x]); this.handle(x, true); }
  hurt(e, dmg, by, kind) { // only the machine that flies the jet decides its damage
    if (!e.mine || !e.alive || e.prot > 0) return; if (dmg >= STUN.dmg && kind !== 'ram') e.stun = STUN.time; dmg *= 100 / e.fl.J.hp; e.hp -= dmg; e.calm = 0; const s = this.jets.get(by); if (s && s !== e) { e.by = by; e.byT = this.t; } if (e === this.me) this.hooks.hurt?.(dmg, s, kind); if (e.hp <= 0) this.die(e, kind);
  }
  die(e, kind) { if (!e.alive) return; const k = this.t - e.byT < 12 ? e.by : null; this.emit('D', e.id, k || '', kind); }
  handle(x, own) {
    const [k, id] = x, e = this.jets.get(id);
    if (k === 'H') { if (e?.mine) this.hurt(e, x[2], x[4], x[3]); if (x[3] === 'gun' && e) this.fx.hit(a.copy(e.fl.p).add(this.fx.rand(2.5)), e.fl.v); }
    else if (k === 'X') { a.set(x[2], x[3], x[4]); this.fx.explode(a, b.set(0, 0, 0), .42); audio.burst('boom', a.distanceTo(this.gfx.camera.position) * 1.6); }
    else if (k === 'F') { if (e) { this.dropFlares(e); } }
    else if (k === 'D' && e) {
      let wreck;
      if (e.alive || !e.mine) { this.fx.explode(e.fl.p, e.fl.v, 1.15); audio.burst('boom', e.fl.p.distanceTo(this.gfx.camera.position)); if (e.fl.p.y - groundAt(e.fl.p.x, e.fl.p.z) > 40) this.bodies.push(wreck = { e, mesh: e.mesh, p: e.fl.p.clone(), v: e.fl.v.clone().multiplyScalar(.75), t: 0, ax: this.fx.rand(1).clone().normalize(), w: 2 + Math.random() * 3 }); }
      e.alive = false; if (e.mine) { e.firing = e.lock.on = false; e.lock.p = 0; e.deaths++; e.respawn = e.bot ? 6 : 5; e.gun = false; } const s = this.jets.get(x[2]); if (s?.mine && s !== e) { s.kills++; if (s === this.me) { audio.burst('kill'); this.hooks.kill?.(e, x[3]); } }
      this.feed.unshift({ down: e === this.me, a: s?.name || '', b: e.name, k: x[3], t: this.t, mine: s === this.me || e === this.me }); this.feed.length = Math.min(5, this.feed.length); if (e === this.me) this.hooks.died?.(s, x[3], wreck);
    }
  }
  popFlares(e) { if (e.flare < 1 || e.flareQ > 0 || !e.alive) return false; e.flare--; this.emit('F', e.id); return true; }
  dropFlares(e) {
    e.flareQ = 8; e.flareQT = 0; e.jam = FLARE_TIME; e.flared = this.t; let forced = false; // flares always work: every missile in the air goes for them and nobody can lock until they burn out
    for (const m of this.missiles.values()) if (m.mine && m.tgt === e.id && !m.decoy) { m.fool = .1 + Math.random() * .15; if (m.own === this.myId) forced = true; } if (forced) this.hooks.forced?.(e);
  }
  fireGun(e, real) {
    const s = e.side = -(e.side || 1); const f = fwd(e, c), p = a.set(...e.fl.J.muzzle).applyQuaternion(e.fl.q).add(e.fl.p); const v = f.clone().multiplyScalar(700).add(e.fl.p).sub(p).normalize().multiplyScalar(1030).add(e.fl.v).add(this.fx.rand(e === this.me ? 2.95 : 3.2)); this.bullets.push({ p: p.clone(), v, t: 0, own: e, real, tr: true });
    this.fx.put(GLOW, p.addScaledVector(f, 1.1), e.fl.v, .035, 1.5, .7, 60, 27, 8); if (s > 0) this.fx.put(SMOKE, p, b.copy(e.fl.v).multiplyScalar(.9), .22, .3, 1.5, .5, .48, .46, .16);
  }
  range(e, o, k) { return WEAPONS[k].range * (k === 'RDR' ? e.fl.J.radar : o.fl.J.ir || 1); }
  low(e) { return e.fl.p.y - groundAt(e.fl.p.x, e.fl.p.z) < LOWALT; }
  canLock(e, o, W) {
    if (!o?.alive || !this.hostile(e, o) || o.jam > 0 || o.prot > 0 || this.low(o)) return false;
    a.subVectors(o.fl.p, e.fl.p);
    const D = a.length();
    if (!D || D > this.range(e, o, e.wpn) || a.dot(fwd(e, b)) < D * Math.cos(W.cone)) return false;
    return clearLine(e.fl.p, o.fl.p) && !cloudBetween(e.fl.p, o.fl.p);
  }
  updateLock(e, dt, mult = 1) {
    const W = WEAPONS[e.wpn], L = e.lock; let o = L.tgt && this.jets.get(L.tgt); if (o && (!o.alive || !this.hostile(e, o))) o = null;
    if (!o || L.p <= 0 && !L.manual) { let bs = 1e9; for (const x of this.jets.values()) if (x.alive && this.hostile(e, x)) { a.subVectors(x.fl.p, e.fl.p); const D = a.length(), an = Math.acos(cl(a.dot(fwd(e, b)) / D, -1, 1)), s = an * 9000 + D * .6; if (D < 24000 && s < bs) { bs = s; o = x; } } }
    if (!o || L.tgt !== o.id) { L.tgt = o?.id ?? null; L.p = 0; L.manual = 0; }
    if (!o || !W || o.jam > 0 || !e.ammo[e.wpn]) { L.p = 0; L.on = false; return; }
    const tracking = this.canLock(e, o, W);
    const time = W.lock * mult * (e.wpn === 'RDR' ? e.fl.J.lock || 1 : 1);
    L.p = cl(L.p + (tracking ? dt / time : -dt * 1.8), 0, 1);
    if (L.p > 1 - 1e-9) L.p = 1;
    L.on = tracking && L.p === 1;
    if (!L.p && !tracking && L.manual && this.t - L.manual > 6) L.manual = 0;
  }
  cycle(e) { const l = [...this.jets.values()].filter(x => x.alive && this.hostile(e, x)).sort((x, y) => { const an = o => { a.subVectors(o.fl.p, e.fl.p).normalize(); return -a.dot(fwd(e, b)); }; return an(x) - an(y); }); if (!l.length) return; const i = l.findIndex(x => x.id === e.lock.tgt); e.lock = { tgt: l[(i + 1) % l.length].id, p: 0, on: false, manual: this.t }; }
  launch(e) {
    const W = WEAPONS[e.wpn], k = e.wpn; if (!W || !e.alive || e.ammo[k] < 1 || !e.lock.on || e.fireT > 0) return false;
    // A flare, turn or weapon change can occur between the last frame and the trigger.
    const valid = this.canLock(e, this.jets.get(e.lock.tgt), W);
    e.lock.on = false; e.lock.p = 0;
    if (!valid) return false;
    e.ammo[k]--; e.fireT = 1; e.prot = 0; e.calm = 0; if (e.rel[k] <= 0) e.rel[k] = W.reload; const sd = (e.ammo[k] % 2 ? 1 : -1), rl = e.fl.J.rail, p = V().set(sd * rl[0], rl[1], rl[2]).applyQuaternion(e.fl.q).add(e.fl.p);
    this.addMissile({ id: e.id + ':' + (this.mid++), type: k, own: e.id, tgt: e.lock.tgt, p, v: e.fl.v.clone().addScaledVector(fwd(e, a), 18), t: 0, mine: true }); if (e === this.me) audio.burst('missile'); return true;
  }
  addMissile(m) { m.mesh = makeMissile(m.type); this.gfx.scene.add(m.mesh); m.lp = m.p.clone(); m.sm = 0; m.err = V(); this.missiles.set(m.id, m); if (!m.mine) audio.burst('missile', m.p.distanceTo(this.gfx.camera.position)); return m; }
  killMissile(m, boom) { m.mesh.removeFromParent(); this.missiles.delete(m.id); if (boom && m.mine) this.emit('X', '', R(m.p.x, 10), R(m.p.y, 10), R(m.p.z, 10)); }
  stepMissile(m, dt) {
    const W = WEAPONS[m.type]; m.t += dt; let T = null, tv = null; const e = this.jets.get(m.tgt); if (e?.alive) { T = e.fl.p; tv = e.fl.v; }
    if (m.fool !== undefined && (m.fool -= dt) <= 0 && !m.decoy) { const f = this.flares.filter(f => f.own === m.tgt).pop(); if (f) { m.decoy = f; } }
    if (m.decoy) { T = m.decoy.p; tv = m.decoy.v; if (m.decoy.t > 3.6) { m.decoy = null; m.tgt = ''; T = null; } }
    const sp = m.v.length(), dir = d.copy(m.v).divideScalar(sp), h = Math.max(0, m.p.y), dn = Math.exp(-h / 9000); let acc = m.t > .25 && m.t < W.burn + .25 ? W.acc : 0; acc -= sp * sp * .000155 * dn;
    if (T && m.t > .3) {
      a.subVectors(T, m.p); const D = a.length(); if (Math.acos(cl(a.dot(dir) / D, -1, 1)) > W.fov) { m.tgt = ''; m.decoy = null; T = null; } else {
        b.subVectors(tv, m.v); const w = c.crossVectors(a, b).divideScalar(D * D), vc = -b.dot(a) / D; const n = w.cross(dir).multiplyScalar(4.2 * Math.max(vc, 200)); n.y += 9.81; const lim = W.g * 9.81 * cl(sp / 520, .15, 1), l = n.length(); if (l > lim) n.multiplyScalar(lim / l);
        // Carry the current arc into the final approach. A late change of direction can beat the fuse.
        if (vc > 0 && D < vc * .85 && m.arc) n.lerp(m.arc, Math.exp(-dt / .46));
        (m.arc ||= V()).copy(n);
        m.v.addScaledVector(n, dt); acc -= n.length() * .10;
        // proximity fuse on the relative path through this step
        if (m.t > .5) { const s = cl(-a.dot(b) / Math.max(1, b.lengthSq()), 0, dt), miss = a.addScaledVector(b, s).length(); if (miss < 11) { if (!m.decoy && e) { this.emit('H', e.id, W.dmg, m.type, m.own); if (this.jets.get(m.own) === this.me) this.hooks.hitmark?.(true); } this.killMissile(m, true); return; } }
      }
    }
    m.v.addScaledVector(dir, acc * dt); if (!T) m.v.y -= 9.81 * dt; m.p.addScaledVector(m.v, dt); m.burn = m.t < W.burn + .25; if (m.t > W.life || (m.t > W.burn && sp < 180) || m.p.y < groundAt(m.p.x, m.p.z)) this.killMissile(m, true);
  }
  // ---------- AI pilots
  think(e, dt) {
    const A = e.ai, S = SKILL[this.cfg.skill], f = e.fl, C = e.ctl; A.t -= dt; A.cd -= dt; A.fl -= dt;
    let inc = null, id = 1e9; for (const m of this.missiles.values()) if (m.tgt === e.id) { const D = m.p.distanceTo(f.p); if (D < id) { id = D; inc = m; } }
    if (A.t <= 0) {
      A.t = .12; let o = A.tgt && this.jets.get(A.tgt); if (!o?.alive || !this.hostile(e, o) || Math.random() < (o.hp < 70 ? .002 : .012)) { o = null; let bs = 1e9; for (const x of this.jets.values()) if (x.alive && this.hostile(e, x)) { const D = x.fl.p.distanceTo(f.p) * (.75 + Math.random() * .5) * (.55 + .0045 * x.hp); if (D < bs) { bs = D; o = x; } } A.tgt = o?.id || null; }
      e.gun = false; C.thr = 1; C.ab = false; const ph = this.t * .7 + e.name.length;
      if (inc && id < 6500 && id / Math.max(200, inc.v.length()) < 7) { a.copy(inc.v).setY(0).normalize(); b.set(-a.z, 0, a.x); if (b.dot(f.v) < 0) b.negate(); A.dir.copy(b).setY(id < 1800 ? .55 : -.18).normalize(); C.ab = id > 2200; if (id / inc.v.length() < 2.6 / Math.max(.6, S.react) && A.fl <= 0) { A.fl = 1.1; if (Math.random() < S.flare) this.popFlares(e); } }
      else if (o) {
        a.subVectors(o.fl.p, f.p); const D = a.length(), tf = D / (1030 + f.v.length() * .2); b.copy(o.fl.p).addScaledVector(b.subVectors(o.fl.v, f.v), D < 1700 ? tf : 0); b.copy(o.fl.p).addScaledVector(c.subVectors(o.fl.v, f.v), D < 1700 ? tf : 0); if (D < 1700) b.y += 4.9 * tf * tf;
        A.off.set(Math.sin(ph * 2.3), Math.sin(ph * 3.1), Math.sin(ph * 1.7)).multiplyScalar(D * S.aim * (D < 1700 ? 1 : .3)); A.dir.copy(b).add(A.off).sub(f.p).normalize(); const an = Math.acos(cl(fwd(e, c).dot(A.dir), -1, 1)); e.gun = D < 950 && an < .028 && !e.hot; const V0 = f.v.length(); C.thr = D < 500 && V0 > o.fl.v.length() + 15 ? .15 : an > .5 && V0 > f.J.corner[1] + 40 ? .35 : 1; C.ab = D > 3000 || V0 < f.J.corner[0] + 30; const w = e.ammo.RDR > 0 && D > (f.J.load.RDR > 2 ? 2800 : 4800) ? 'RDR' : 'IR'; if (w !== e.wpn) this.arm(e, w);
        if (D < 160 && an < .6) { A.dir.y += .6; A.dir.normalize(); }
        if (e.lock.on && e.lock.tgt === o.id && (A.cd <= 0 || this.t - (o.flared ?? -99) < o.fl.J.flareCd && this.t - (A.shot ?? -99) > S.react + 1)) { /* once the flares are spent, press the attack */ let n = 0; for (const m of this.missiles.values()) if (m.tgt === o.id) n++; if (n < 2 && (e.wpn === 'IR' || D < 10500) && this.launch(e)) { A.cd = 5 + Math.random() * 6 * S.react; A.shot = this.t; } }
      } else A.dir.set(-f.p.x - f.p.z, 0, -f.p.z + f.p.x).setY(0).normalize();
      if (Math.max(Math.abs(f.p.x), Math.abs(f.p.z)) > EDGE - 3000) A.dir.set(-f.p.x, 0, -f.p.z).normalize(); if (f.p.y > 8500) A.dir.y = Math.min(A.dir.y, -.15);
      A.pull = false; for (const s of [1.2, 2.5, 4, 6]) { a.copy(f.p).addScaledVector(f.v, s); if (a.y < groundAt(a.x, a.z) + 170) { A.pull = true; A.dir.copy(f.v).setY(0).normalize().setY(s < 3 ? 1.6 : .7).normalize(); C.ab = true; e.gun = false; break; } }
    }
    steer(f, A.dir, C); C.pitch = Math.min(C.pitch, A.pull ? 1 : S.g); this.updateLock(e, dt, S.lock); if (A.tgt && e.lock.tgt !== A.tgt) { e.lock.tgt = A.tgt; e.lock.on = false; e.lock.p = 0; e.lock.manual = this.t; }
  }
  // ---------- main step
  update(dt) {
    dt = Math.min(dt, .25); this.t += dt; const now = performance.now(); this.botT = (this.botT || 0) - dt; if (this.botT <= 0 && this.me) { this.botT = .4; this.manageBots(); for (const [k, p] of this.peers) if (now - p.t > 7000) { this.peers.delete(k); for (const e of [...this.jets.values()]) if (e.peer === k) { this.feed.unshift({ a: '', b: e.name, k: 'left', t: this.t }); this.drop(e.id); } } }
    const n = Math.max(1, Math.ceil(dt / DT)), h = dt / n;
    for (const e of this.jets.values()) {
      e.jam -= dt; e.fireT -= dt; if ((e.hidT -= dt) <= 0) { e.hidT = .2 + Math.random() * .1; e.hid = e.alive && inCloud(e.fl.p); } if (e.flareQ > 0 && (e.flareQT -= dt) <= 0) { e.flareQ--; e.flareQT = .075; const s = e.flareQ % 2 ? 1 : -1; this.flares.push({ own: e.id, p: a.set(s * .8, -.7, 5).applyQuaternion(e.fl.q).add(e.fl.p).clone(), v: b.set(s * (16 + Math.random() * 12), -14 - Math.random() * 10, 6).applyQuaternion(e.fl.q).addScaledVector(e.fl.v, .86).clone(), t: 0 }); if (e.flareQ % 3 === 0) audio.burst('flare', e.fl.p.distanceTo(this.gfx.camera.position)); }
      if (e.mine) {
        if (!e.alive) { if (!this.cfg.over && (e.respawn -= dt) <= 0) this.spawn(e); continue; } const f = e.fl, J = f.J, dm = e.stun > 0 ? .75 : e.hp < REGEN.low ? .3 : 0; e.stun -= dt; e.calm += dt; if (e.calm > REGEN.wait && e.hp < 100) e.hp = Math.min(100, e.hp + (e.hp < REGEN.low ? REGEN.slow : REGEN.rate) * dt); if (e.stun > 0) e.ctl.ab = false;
        for (const k in WEAPONS) if (e.ammo[k] < J.load[k] && (e.rel[k] -= dt) <= 0) { e.ammo[k]++; e.rel[k] = e.ammo[k] < J.load[k] ? WEAPONS[k].reload : 0; } if (e.flare < 1 && (e.flareT += dt) > J.flareCd) { e.flare++; e.flareT = 0; }
        if (Math.hypot(f.p.x - CARRIER.x, f.p.z - CARRIER.z) < 1600 && f.p.y < 700) { e.hp = Math.min(100, e.hp + 22000 / J.hp * dt); e.sup = 1; if (Math.floor(this.t) !== e.supT) { e.supT = Math.floor(this.t); for (const k in WEAPONS) e.ammo[k] = Math.min(J.load[k], e.ammo[k] + 1); if (e.flare < 1) e.flareT += J.flareCd * .4; } } else e.sup = 0;
        if (e.bot) this.think(e, dt); else this.updateLock(e, dt); if (e.gun) e.prot = e.calm = 0; else e.prot -= dt;
        for (let i = 0; i < n; i++) { if (e.bot && i) steer(f, e.ai.dir, e.ctl), e.ctl.pitch = Math.min(e.ctl.pitch, e.ai.pull ? 1 : SKILL[this.cfg.skill].g); stepFlight(f, e.ctl, h, dm); }
        const gr = groundAt(f.p.x, f.p.z); if (f.p.y < gr + 2.5) { f.p.y = gr + 3; this.fx.splash(f.p, gr < 1); this.emit('D', e.id, this.t - e.byT < 12 ? e.by : '', 'crash'); continue; } if (Math.abs(f.p.x - CARRIER.x) < 40 && Math.abs(f.p.z - CARRIER.z) < 168 && f.p.y < 24) { this.die(e, 'crash'); continue; }
        const ed = Math.max(Math.abs(f.p.x), Math.abs(f.p.z)); e.out = ed > EDGE ? (e.out || 0) + dt : 0; if (e.out > 14) { e.by = null; this.die(e, 'edge'); continue; } if (f.p.y > 14000) f.v.y = Math.min(f.v.y, 0);
        for (const o of this.jets.values()) if (o !== e && o.alive && e.prot <= 0 && o.prot <= 0 && o.fl.p.distanceToSquared(f.p) < 90) { this.hurt(e, 2000, o.id, 'ram'); break; } if (!e.alive) continue;
      } else this.dead(e, now, dt);
      if (!e.alive) continue;
      const fire = e.gun && !e.hot; if (e.mine) { e.heat = cl(e.heat + (fire ? dt / e.fl.J.heat : -dt / e.fl.J.cool), 0, 1); if (e.heat >= 1) e.hot = true; if (e.hot && e.heat < .35) e.hot = false; } if (fire) { e.gunT += dt; const gap = 60 / e.fl.J.rpm; while (e.gunT > gap) { e.gunT -= gap; this.fireGun(e, e.mine); } } e.firing = fire;
    }
    for (let i = this.bullets.length; i--;) { const s = this.bullets[i]; s.t += dt; a.copy(s.v).multiplyScalar(dt); let gone = s.t > 1.75;
      if (s.real && !gone) for (const o of this.jets.values()) if (o.alive && this.hostile(s.own, o) && o.fl.p.distanceToSquared(s.p) < 90000) { // segment against the airframe, in the target's frame
        qa.copy(o.fl.q).invert(); b.subVectors(s.p, o.fl.p).applyQuaternion(qa); c.copy(a).addScaledVector(o.fl.v, -dt).applyQuaternion(qa); d.set(...o.fl.J.box);
        const player = s.own === this.me;
        if (player) d.multiplyScalar(PLAYER_CANNON.hitRadius);
        b.divide(d); c.divide(d); const u = cl(-b.dot(c) / Math.max(1e-6, c.lengthSq()), 0, 1);
        if (b.addScaledVector(c, u).lengthSq() < 1) {
          const damage = player ? Math.round(s.own.fl.J.gun * PLAYER_CANNON.damage) : s.own.fl.J.gun;
          gone = true; (s.own.hits ||= new Map()).set(o.id, (s.own.hits.get(o.id) || 0) + damage); this.fx.hit(b.copy(s.p).addScaledVector(a, u), o.fl.v); if (player) { audio.burst('hit'); this.hooks.hitmark?.(false); } break; } }
      s.p.add(a); s.v.y -= 9.81 * dt; s.v.multiplyScalar(1 - .16 * dt); if (!gone && s.p.y < 3100) { const g = groundAt(s.p.x, s.p.z); if (s.p.y < g) { gone = true; if (s.tr) { s.p.y = g; this.fx.put(g < 1 ? VAPOR : SMOKE, s.p, b.set(0, 14, 0), .7, .8, 4, g < 1 ? .8 : .3, g < 1 ? .85 : .26, g < 1 ? .9 : .2, .7); } } } if (gone) { this.bullets[i] = this.bullets.at(-1); this.bullets.pop(); } }
    this.hitT = (this.hitT || 0) - dt; if (this.hitT <= 0) { this.hitT = .1; for (const e of this.jets.values()) if (e.mine && e.hits?.size) { const h = e.hits; e.hits = null; for (const [id, dm] of h) this.emit('H', id, dm, 'gun', e.id); } }
    for (const m of [...this.missiles.values()]) { if (m.mine) { for (let i = 0; i < n && this.missiles.has(m.id); i++) this.stepMissile(m, h); } else { m.t += dt; m.p.addScaledVector(m.v, dt); m.p.addScaledVector(m.err, Math.min(1, dt * 8)); m.err.multiplyScalar(1 - Math.min(1, dt * 8)); if (now - m.rx > 1200) this.killMissile(m); } }
    for (let i = this.flares.length; i--;) { const f = this.flares[i]; f.t += dt; f.v.multiplyScalar(1 - 1.1 * dt); f.v.y -= 9.81 * dt; f.p.addScaledVector(f.v, dt); if (f.t > 4) this.flares.splice(i, 1); }
    this.score(); if (this.net && (this.sendT -= dt) <= 0) { this.sendT = Math.max(.02, this.sendT + 1 / 22); this.transmit(now); } while (this.events.length && now - this.events[0][1] > 1600) this.events.shift();
  }
  score() {
    const c = this.cfg; if (!this.isLeader || !this.me) return; if (c.over) { if (performance.now() > this.overT) this.newRound(); return; } const s = {}; for (const e of this.jets.values()) { const k = c.mode === 'ffa' ? e.id : e.team; s[k] = (s[k] || 0) + e.kills; } for (const k in s) if (s[k] >= c.limit) { c.over = 1; c.win = c.mode === 'ffa' ? this.jets.get(k)?.name || '' : c.mode === 'coop' ? (k === 'A' ? 'Your squad' : 'The AI pilots') : k === 'A' ? 'Blue team' : 'Red team'; this.overT = performance.now() + 10000; }
  }
  // ---------- network
  transmit(now) {
    const E = []; for (const e of this.jets.values()) if (e.mine) { const f = e.fl; E.push([e.id, e.name, e.team, [R(f.p.x, 20), R(f.p.y, 20), R(f.p.z, 20)], [R(f.v.x, 10), R(f.v.y, 10), R(f.v.z, 10)], [R(f.q.x, 1e4), R(f.q.y, 1e4), R(f.q.z, 1e4), R(f.q.w, 1e4)], [R(f.w.x), R(f.w.y), R(f.w.z)], (e.alive ? 1 : 0) | (f.ab > .5 ? 2 : 0) | (e.firing ? 4 : 0) | (e.prot > 0 ? 8 : 0) | (e.bot ? 16 : 0) | (e.lock.on ? 32 : 0), Math.round(e.hp), e.kills, e.deaths, e.lock.p > .15 ? e.lock.tgt : '', R(f.eng), TYPES.indexOf(e.type)]); }
    const M = []; for (const m of this.missiles.values()) if (m.mine) M.push([m.id, m.type, m.decoy ? '' : m.tgt, [R(m.p.x, 5), R(m.p.y, 5), R(m.p.z, 5)], [Math.round(m.v.x), Math.round(m.v.y), Math.round(m.v.z)], m.burn ? 1 : 0]);
    const o = { b: VERSION, i: this.myId, t: Math.round(now), e: E, m: M.slice(-14), v: this.events.slice(-24).map(x => [x[0], ...x[2]]) }; if (this.isLeader) { const c = this.cfg; o.c = [c.mode, c.bots, c.skill, c.limit, c.round, c.over, c.win]; } while (JSON.stringify(o).length > 3900 && o.v.length > 6) o.v.shift(); while (JSON.stringify(o).length > 3950 && o.m.length) o.m.shift(); this.net.send(o);
  }
  receive(m) {
    try { if (!m || typeof m !== 'object' || m.b !== VERSION || typeof m.i !== 'string' || m.i === this.myId || !Array.isArray(m.e) || !this.me) return; const now = performance.now(); let P = this.peers.get(m.i); if (!P) { if (this.peers.size > 11) return; P = { off: -1e15, last: 0, seq: 0, t: now }; this.peers.set(m.i, P); P.fresh = true; }
      if (m.t <= P.last) return; P.last = m.t; P.t = now; P.off = Math.max(P.off - .02, m.t - now); const age = cl((now + P.off - m.t) / 1000, 0, .4), num = (x, n) => Array.isArray(x) && x.length === n && x.every(Number.isFinite);
      if (Array.isArray(m.c) && m.i === this.leader && MODES[m.c[0]]) { const [mode, bots, skill, limit, round, over, win] = m.c, ch = round !== this.cfg.round || mode !== this.cfg.mode; Object.assign(this.cfg, { mode, bots: cl(bots | 0, 0, 7), skill: cl(skill | 0, 0, 2), limit: limit | 0 || 15, round, over, win: String(win).slice(0, 20) }); if (ch) this.resetRound(); }
      const ids = new Set(); for (const x of m.e.slice(0, 8)) { const [id, name, team, p, v, q, w, fl, hp, k, dd, lk, thr, ty] = x, type = TYPES[ty] || 'raptor'; if (typeof id !== 'string' || !num(p, 3) || !num(v, 3) || !num(q, 4) || !num(w, 3)) continue; ids.add(id); let e = this.jets.get(id); if (e?.mine) continue; if (!e) { e = this.addJet(id, String(name).slice(0, 16), String(team), false, !!(fl & 16), type); e.peer = m.i; e.fl.p.set(...p); if (!(fl & 16)) this.feed.unshift({ a: '', b: e.name, k: 'joined', t: this.t }); }
        if (e.team !== team || e.type !== type) { e.team = team; if (e.type !== type) { e.type = type; const o = e.fl; e.fl = Object.assign(newFlight(type), { p: o.p, v: o.v, q: o.q, w: o.w }); } this.paint(e); } e.name = String(name).slice(0, 16); const S = e.snaps, dt = S ? (m.t - S.t) / 1000 : 0; if (S && dt > .01 && dt < .5) { e.acc.set(...v).sub(S.v).divideScalar(dt); if (e.acc.length() > 130) e.acc.setLength(130); } else e.acc.set(0, 0, 0);
        const was = e.alive; e.alive = !!(fl & 1); const old = a.copy(e.fl.p); e.snaps = { t: m.t, p: new THREE.Vector3(...p), v: new THREE.Vector3(...v), q: new THREE.Quaternion(...q).normalize(), w, rx: now - age * 1000 }; e.fl.v.set(...v); this.extra(e, now, b); e.err.subVectors(old, b); if (e.err.length() > 220 || !was) e.err.set(0, 0, 0); e.gun = !!(fl & 4); e.prot = fl & 8 ? 1 : 0; e.lkOn = !!(fl & 32); e.hp = hp; e.kills = k | 0; e.deaths = dd | 0; e.lk = lk; e.ctl.ab = !!(fl & 2); e.ctl.thr = +thr || 0; }
      for (const e of [...this.jets.values()]) if (e.peer === m.i && !ids.has(e.id)) this.drop(e.id);
      if (Array.isArray(m.m)) for (const [id, type, tgt, p, v, burn] of m.m) { if (!WEAPONS[type] || !num(p, 3) || !num(v, 3)) continue; let x = this.missiles.get(id); if (!x) x = this.addMissile({ id, type, own: String(id).split(':')[0], p: new THREE.Vector3(...p), v: new THREE.Vector3(...v), t: 0, mine: false }); x.v.set(...v); a.set(...p).addScaledVector(x.v, age); x.err.subVectors(a, x.p); x.tgt = tgt; x.burn = burn; x.rx = now; }
      if (Array.isArray(m.v)) for (const [s, ...x] of m.v) if (s > P.seq) { P.seq = s; if (!P.fresh) this.handle(x, false); } P.fresh = false;
    } catch (e) { console.warn('bad packet', e.message); }
  }
  extra(e, now, out) { const S = e.snaps, t = cl((now - S.rx) / 1000, 0, .6); return out.copy(S.p).addScaledVector(S.v, t).addScaledVector(e.acc, .5 * t * t); }
  dead(e, now, dt) { if (!e.snaps) return; const S = e.snaps, t = cl((now - S.rx) / 1000, 0, .6), f = e.fl; this.extra(e, now, f.p); e.err.multiplyScalar(Math.exp(-dt * 9)); f.p.add(e.err); f.v.copy(S.v).addScaledVector(e.acc, Math.min(t, .3)); qa.set(S.w[0] * t / 2, S.w[1] * t / 2, S.w[2] * t / 2, 1).normalize(); a.set(0, 0, 0); qa.premultiply(S.q); f.q.slerp(qa, 1 - Math.exp(-dt * 22)); f.w.set(...S.w); f.ab += cl((e.ctl.ab ? 1 : 0) - f.ab, -dt * 3, dt * 2); f.eng = e.ctl.thr; f.mach = f.v.length() / sound(f.p.y); f.sweep = sweepAt(f.J, f.mach); f.g += (cl(e.acc.dot(a.set(0, 1, 0).applyQuaternion(f.q)) / 9.81 + a.y, -3, 10) - f.g) * Math.min(1, dt * 5); f.aoa = .02 * f.g; e.ctl.pitch = cl(f.w.x * 1.6, -1, 1); e.ctl.roll = cl(-f.w.z / 3.5, -1, 1); }
  // ---------- visuals
  draw(dt, first) {
    const cam = this.gfx.camera.position, F = this.fx, off = V(), wreck = new Set(this.bodies.map(w => !w.e.alive && w.e.mesh === w.mesh ? w.mesh : null));
    for (const e of this.jets.values()) { const f = e.fl, m = e.mesh, D = m.userData, B = D.info.box, X = D.exits; m.visible = e.alive || wreck.has(m); if (e.alive) { m.position.copy(f.p); m.quaternion.copy(f.q); } const near = m.position.distanceTo(cam);
      m.anim({ pitch: e.ctl.pitch, roll: e.ctl.roll, yaw: e.ctl.yaw, ab: e.alive ? f.ab : 0, thr: e.alive ? f.eng : 0, sweep: f.sweep }, dt); D.uniforms.uVis.value = e.alive ? sunAt(f.p) : .3; D.armed(e.ammo.IR, e.ammo.RDR);
      const hi = cl((f.g - 4.2) / 4, 0, 1) * cl(1.2 - f.p.y / 9000, .3, 1), tip = e.alive ? hi * .5 : 0; e.rib.forEach((r, i) => { r.push(D.tip(i, a).applyQuaternion(f.q).add(f.p).clone(), tip); r.update(); }); if (!e.alive) continue; const at = (x, y, z) => a.set(x, y, z).applyQuaternion(f.q).add(f.p), W = B[1][0];
      if (near < 1200) { // moisture squeezed out of the air: sheets over the wings when pulling hard, a cone near the speed of sound
        const mc = cl(1 - Math.abs(f.mach - .985) / .035, 0, 1) * cl(1.3 - f.p.y / 5000, 0, 1); e.vap += dt * (150 * hi + 190 * mc);
        while (e.vap > 1) { e.vap--; if (Math.random() * (hi + mc) < hi) { const s = Math.random() < .5 ? 1 : -1, x = Math.random(); at(s * (W * .16 + x * W * .5), .45 + Math.random() * .5, .5 + x * 2 + Math.random() * 2.2); F.put(WISP, a.addScaledVector(f.v, -Math.random() * dt), b.copy(f.v).multiplyScalar(.93), .16, 1.0, 2.2, 1, 1, 1, .46 * hi); } else { const n = Math.random() * 6.283, r = 2.4 + Math.random() * W * .35; at(Math.cos(n) * r, Math.sin(n) * r * .7 + .2, 1.5 + (r - 2.4) * .8); F.put(WISP, a, b.copy(f.v).multiplyScalar(.95), .12, 1.4, 2.8, 1, 1, 1, .55 * mc); } } }
      if (f.ab > .1 && near > 45 && e.type !== 'warthog') for (const x of X) F.put(GLOW, at(x[0], x[1], x[2] + 1.6), f.v, .04, Math.max(1.5, near * .0035) * f.ab, 1.2, 22, 8.5, 2.6); /* keeps distant burners visible */
      if (e.hp < 60) { const x = X[X.length - 1], bad = e.hp < 30; at(x[0] * .9, x[1] + .25, x[2] - 1.2); F.lay(e.tl ||= {}, a, 8, b.copy(f.v).multiplyScalar(.12), bad ? 5.5 : 3, .5, bad ? 5.5 : 3.2, bad ? -.92 : .34); if (bad) { e.smoke += dt * 60; while (e.smoke > 1) { e.smoke--; at(x[0] * .9, x[1] + .25, x[2] - 1.2).addScaledVector(f.v, -Math.random() * dt); F.put(FIRE, a, b.copy(f.v).multiplyScalar(.82), .2 + Math.random() * .14, .45, 1.3, .05, .05, .05, 1.25); if (Math.random() < .25) F.put(SMOKE, a, b.copy(f.v).multiplyScalar(.2), 3 + Math.random() * 3, 1.2, 7, .05, .05, .05, .6); } } } else e.tl = null;
      if (f.p.y > 7200) (e.cl ||= X.map(() => ({}))).forEach((s, i) => { const x = X[i]; at(x[0], x[1], x[2] + 14); F.lay(s, a, 16, b.set(0, 0, 0), 15, 1.0, 7, .55); }); else e.cl = null;
      if (near < 4000 && f.p.y < 320) { const g = groundAt(f.p.x, f.p.z), h = f.p.y - Math.max(0, g); if (h < 38 && f.v.y < 40) { e.wash = (e.wash || 0) + dt * 90 * (1 - h / 38); while (e.wash > 1) { e.wash--; at((Math.random() - .5) * 6, 0, 8 + Math.random() * 14); a.y = Math.max(0, g) + .4; const wet = g < 1; F.put(wet ? VAPOR : SMOKE, a, b.set(f.v.x * .10 + (Math.random() - .5) * 14, 5 + Math.random() * 11, f.v.z * .10 + (Math.random() - .5) * 14), 1.1 + Math.random(), 1.2, 7, wet ? .9 : .42, wet ? .94 : .39, wet ? .97 : .35, .5 * (1 - h / 38)); } } }
    }
    for (const m of this.missiles.values()) { m.mesh.position.copy(m.p); b.copy(m.v).normalize(); m.mesh.quaternion.setFromUnitVectors(a.set(0, 0, -1), b);
      if (m.burn && m.t > .2) { a.copy(m.p).addScaledVector(b, -2.2); F.lay(m.tl ||= {}, a, 7, c.copy(b).multiplyScalar(-10).add(F.rand(1)), 7, .30, 3.0, .95); m.sm += dt * 26; while (m.sm > 1) { m.sm--; F.put(SMOKE, a.copy(m.p).addScaledVector(b, -4).addScaledVector(m.v, -Math.random() * dt), c.copy(b).multiplyScalar(-14).add(F.rand(2.5)), 4.5 + Math.random() * 3, .5, 4.4, .80, .80, .81, .38); } a.copy(m.p).addScaledVector(b, -2.4); F.put(GLOW, a, m.v, .04, 1.5, 1.0, 170, 105, 50); F.put(GLOW, a, m.v, .04, 5.5, 4, 15, 7.5, 2.8); } }
    for (const f of this.flares) { const D = f.p.distanceTo(cam), n = cl(D / 110, .25, 1), k = f.t < 3.4 ? 1 : (4 - f.t) / .6, fl = .8 + Math.random() * .4; F.put(GLOW, f.p, f.v, .04, (.9 + .7 * n) * k * fl, 1.0 * k, 260 * n, 200 * n, 135 * n); F.put(GLOW, f.p, f.v, .04, (1.8 + 4.2 * n) * k * fl, 2 * k, 11 * n, 5.6 * n, 2.3 * n); /* dimmer up close so your own flares never white out the view */
      F.lay(f.tl ||= {}, f.p, 2.6, b.copy(f.v).multiplyScalar(.10), 4.2, .45, 3.6, .92); if (Math.random() < dt * 22) F.put(SPARK, f.p, F.rand(16).add(f.v), .25 + Math.random() * .4, .05, .03, 60, 34, 12); }
    for (let i = this.bodies.length; i--;) { const w = this.bodies[i]; w.t += dt; w.v.y -= 9.81 * dt; w.v.multiplyScalar(1 - .12 * dt); w.p.addScaledVector(w.v, dt); if (!w.e.alive && w.e.mesh === w.mesh) { w.mesh.position.copy(w.p); w.mesh.quaternion.premultiply(qa.setFromAxisAngle(w.ax, w.w * dt)); } // the wreck tumbles down on fire
      F.lay(w.tl ||= {}, w.p, 6, b.copy(w.v).multiplyScalar(.12), 9, 1.8, 9, -.95); w.fr = (w.fr || 0) + dt * 75; while (w.fr > 1) { w.fr--; F.put(FIRE, a.copy(w.p).add(F.rand(1.6)).addScaledVector(w.v, -Math.random() * dt), b.copy(w.v).multiplyScalar(.72), .45 + Math.random() * .4, 2.0, 5.2, .05, .05, .05, 1.45); if (Math.random() < .3) F.put(SMOKE, a, b.copy(w.v).multiplyScalar(.2), 6 + Math.random() * 4, 2.4, 12, .05, .05, .05, .8); }
      const g = groundAt(w.p.x, w.p.z); if (w.p.y < g || w.t > 22) { if (w.p.y < g) { w.p.y = g + 1; F.explode(w.p, b.set(0, 0, 0), 1); F.splash(w.p, g < 1); audio.burst('boom', w.p.distanceTo(cam)); } if (!w.e.alive && w.e.mesh === w.mesh) w.mesh.visible = false; this.bodies.splice(i, 1); } }
    F.update(this.bullets);
  }
}
