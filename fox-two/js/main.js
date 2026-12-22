import * as THREE from 'three';
import { buildWorld, groundAt, sunAt } from './world.js';
import { Gfx, U } from './gfx.js';
import { makeTerrain, loadLand } from './terrain.js';
import { Fx, loadFx } from './fx.js';
import { makeJet, loadJets } from './jet.js';
import { Game, WEAPONS, SLOTS } from './game.js';
import { JETS, TYPES } from './jets.js';
import { steer } from './flight.js';
import { Hud } from './hud.js';
import { makeCockpit } from './cockpit.js';
import { audio } from './audio.js';
import { mac, canLock, held as heldBy, actions, codes, bindList, cancelBind, resetBinds } from './binds.js';
import { rtcNet, roomNet, localNet, makeCode } from './net.js';

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), cl = (x, a, b) => x < a ? a : x > b ? b : x;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('foxtwo.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('foxtwo.' + k, JSON.stringify(v)); } catch {} } };
const opt = Object.assign({ name: '', ctl: 'direct', sens: 1, invert: false, quality: 'auto', vol: .7, cam: 0, jet: 'raptor', full: !mac && canLock }, store.get('opt', {})); if (!TYPES.includes(opt.jet)) opt.jet = 'raptor'; if (!opt.bf) { opt.bf = 1; opt.ctl = 'direct'; } /* everyone starts on Battlefield 6's default steering once */ const saveOpt = () => store.set('opt', opt);
const inArtifact = !!window.claude?.use && !Q.has('rtc');

let gfx, fx, game, hud, terrain, demo, state = 'load', last = performance.now(), T = 40, camQ = new THREE.Quaternion(), look = new THREE.Vector2(), stick = new THREE.Vector2(), shake = 0, zoom = 0, cockpit, dead = null, net = null, scaleT = 0;
const wind = () => { const t = Q.has('manual') ? T : Date.now() / 1000 % 46000; U.uWind.value.set(t * 9, t * 4); }; // clouds drift by the clock so every player hides behind the same ones
const keys = new Set(), held = id => heldBy(id, keys), V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), aim = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
const CRUISE = 161; // 313 knots, where Battlefield 6 jets turn tightest
const STEPS = [['high', 1], ['high', .82], ['medium', .95], ['medium', .78], ['low', .9], ['low', .7], ['low', .55]], ad = { i: 0, fr: [], skip: 0, wait: 0, probe: 0, from: 0, ok: 0, ban: 99, now: 0 };
const progress = (p, s) => { $('bar').style.width = Math.round(p * 100) + '%'; $('step').textContent = s; };

async function boot() {
  try {
    await document.fonts?.load('16px B612').catch(() => {}); const files = Promise.all([loadLand(), loadJets(TYPES), loadFx()]); await buildWorld(progress); progress(.88, 'Loading the aircraft'); await files; progress(.96, 'Building the sky'); await new Promise(r => setTimeout(r, 20));
    gfx = new Gfx($('view')); setQuality(); terrain = makeTerrain(gfx); setQuality(); gfx.scene.add(terrain); fx = new Fx(gfx.fx); game = new Game(gfx, fx, hooks); hud = new Hud($('hud'), gfx, game); showDemo(); cockpit = makeCockpit(); gfx.scene.add(cockpit);
    window.fox = { game, gfx, hud, opt, cam: () => camQ, fly: startWith, keys, stepFrames: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) frame(dt); } };
    state = 'menu'; document.body.dataset.state = 'menu'; refreshMenu(); if (Q.has('auto')) startWith(Q.get('name') || 'Test', Q.get('net') ? localNet(Q.get('net')) : null); if (!Q.has('manual')) requestAnimationFrame(loop);
  } catch (e) { console.error(e); $('step').textContent = 'This game needs WebGL 2. Try the latest Chrome, Edge or Safari with hardware acceleration turned on.'; $('bar').style.width = '0'; }
}
function showDemo() { demo?.dispose(); demo = makeJet('#2f7fd0', gfx.fx, opt.jet); if (!demo.userData.type) demo.scale.setScalar(JETS[opt.jet].scale); gfx.scene.add(demo); }
function setQuality() { gfx.auto = opt.quality === 'auto'; ad.i = 0; ad.ban = 99; ad.probe = 0; ad.fr.length = 0; ad.skip = 40; const [q, k] = gfx.auto ? STEPS[0] : [opt.quality, 1]; gfx.scale = k; gfx.setQuality(q); terrain?.detail(gfx.o.grid); }
const hooks = {
  spawned(e) { eul.setFromQuaternion(e.fl.q); eul.z = 0; camQ.setFromEuler(eul); look.set(0, 0); stick.set(0, 0); dead = null; cam3.cut = 1; gfx?.reset(); },
  hurt(d, s, k) { shake = Math.min(1.4, shake + d / 35); gfx.finalU.uHit.value = Math.min(1, gfx.finalU.uHit.value + d / 50); audio.burst('hurt'); }, hitmark(big) { hud.mark = big ? .5 : .14; hud.big = big; },
  forced(e) { hud.msg = `${e.name} used their flares`; hud.msgT = 2; },
  kill(e, k) { hud.msg = `${e.name} is down`; hud.msgT = 3; hud.mark = .6; hud.big = true; if (k !== 'gun') audio.say('Splash one'); }, died(s, k) { dead = { by: s && s !== game.me ? s : null, p: game.me.fl.p.clone(), v: game.me.fl.v.clone().multiplyScalar(.4), t: 0 }; hud.msg = k === 'edge' ? 'You left the battle' : s && s !== game.me ? `${s.name} got you` : 'You crashed'; hud.msgT = 5; shake = 1.5; },
};
function startWith(name, n) { net = n; opt.name = name; saveOpt(); demo.visible = false; demo.anim({ pitch: 0, roll: 0, yaw: 0, ab: 0, thr: 0 }, 1); if (game.me) return; game.join(name, n, opt.jet); state = 'play'; document.body.dataset.state = 'play'; hideMenu(); }

// ---------- input
const lock = () => { try { const p = $('hud').requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { $('hud').requestPointerLock()?.catch?.(() => {}); } catch {} }); } catch { try { $('hud').requestPointerLock(); } catch {} } };
const locked = () => document.pointerLockElement === $('hud');
// full screen lets Chrome and Edge hand the game its keys, so holding Ctrl for nose down can't turn into Ctrl + W and close the tab
const full = () => { const R = document.documentElement; if (!opt.full || document.fullscreenElement || !R.requestFullscreen) return; try { R.requestFullscreen({ navigationUI: 'hide' })?.then(() => navigator.keyboard?.lock?.(codes().filter(c => !/^(Mouse|Wheel|Tab|Alt|Escape)/.test(c)))).catch(() => {}); } catch {} };
addEventListener('beforeunload', e => { if (state === 'play' && !menuOpen && (keys.has('ControlLeft') || keys.has('ControlRight'))) e.preventDefault(); });
const acts = { fire: () => fire(), gun: () => arm('GUN'), ir: () => arm('IR'), rdr: () => arm('RDR'), next: () => swap(1), prev: () => swap(-1), flares: () => flares(), target: () => { game.cycle(game.me); audio.burst('click'); }, cam: () => view(), board: () => { $('board').hidden = false; board(); }, binds: () => openMenu('controls'), menu: () => openMenu() };
const press = c => { keys.add(c); for (const id of actions(c)) acts[id]?.(); }, release = c => { keys.delete(c); for (const id of actions(c)) { if (id === 'board') $('board').hidden = true; if (id === 'look') look.set(0, 0); } };
addEventListener('keydown', e => { if (e.target.matches?.('input,select') || state !== 'play' || e.metaKey) return; if (menuOpen) { if (e.code === 'Escape' && !e.repeat && !locked()) resume(); return; } if (e.ctrlKey || e.altKey || actions(e.code).length) e.preventDefault(); if (e.repeat) return;
  if (e.code === 'Escape') { openMenu(); return; } if (!game.me.alive && /^Digit[1-9]$/.test(e.code)) { const k = TYPES[e.code[5] - 1]; if (k) { pickJet(k); audio.burst('click'); } return; } press(e.code); });
addEventListener('keyup', e => release(e.code)); addEventListener('blur', () => keys.clear());
const view = () => { opt.cam = 1 - opt.cam; saveOpt(); cam3.cut = 1; gfx.reset(); };
const arm = k => { if (!game.arm(game.me, k)) { hud.msg = `The ${game.me.fl.J.tag} carries no ${WEAPONS[k].kind.toLowerCase()} missiles`; hud.msgT = 2; } audio.burst('click'); }, swap = d => { const m = game.me, L = SLOTS.filter(k => k === 'GUN' || m.fl.J.load[k]); arm(L[(L.indexOf(m.wpn) + d + L.length) % L.length]); };
// one trigger for whichever weapon is selected: the cannon fires while it is held, missiles go one per press
const fire = () => { const m = game.me; if (!m?.alive || m.wpn === 'GUN') return; if (!game.launch(m)) audio.burst('click'); }, flares = () => { if (!game.popFlares(game.me)) audio.burst('click'); };
$('hud').addEventListener('mousedown', e => { if (state !== 'play' || menuOpen) return; if (!locked()) { lock(); audio.start(); return; } if (e.button) e.preventDefault(); press('Mouse' + e.button); });
addEventListener('mouseup', e => { if (state === 'play' && !menuOpen && e.button > 2) e.preventDefault(); release('Mouse' + e.button); }); $('hud').addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (state !== 'play' || !locked()) return; const k = .0021 * opt.sens * (zoom > .5 ? .45 : 1), x = cl(e.movementX, -200, 200) * k, y = cl(e.movementY, -200, 200) * k * (opt.invert ? -1 : 1);
  if (held('look') || !game.me.alive) { look.x -= x; look.y = cl(look.y - y, -1.4, 1.4); } else if (opt.ctl === 'assist') { q.setFromEuler(eul.set(-y, -x, 0)); camQ.multiply(q).normalize(); } else { stick.x += x * 4; stick.y -= y * 4; const l = stick.length(); if (l > 1) stick.divideScalar(l); } });
let wheelT = 0; addEventListener('wheel', e => { if (state !== 'play' || menuOpen || !game.me) return; e.preventDefault(); /* no page zoom with Ctrl held */ const t = performance.now(), c = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'; if (!e.deltaY || t - wheelT < 160) return; wheelT = t; press(c); release(c); }, { passive: false });
document.addEventListener('pointerlockchange', () => { if (locked()) full(); /* only now: asking for full screen first uses up the click that the mouse lock needs */ else if (state === 'play' && !menuOpen && !Q.has('auto')) openMenu(); });
// Battlefield 6's pad layout: left stick throttle and yaw, right stick pitch and roll. Returns the throttle stick, or null without a pad.
let pad = {}; function gamepad(C) {
  const p = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected && p.mapping === 'standard'); if (!p) { pad = {}; return null; } const dz = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, B = i => !!p.buttons[i]?.pressed, E = (i, f) => { if (B(i) && !pad[i]) f(); pad[i] = B(i); }, [lx, ly, rx, ry] = [0, 1, 2, 3].map(i => dz(p.axes[i] || 0)), curve = v => v * (.4 + .6 * Math.abs(v)), m = game.me;
  if (lx || ly || rx || ry || p.buttons.some(b => b.pressed)) pad.on = true; if (!pad.on) return null;
  if (B(13)) { look.x = -rx * 2.6; look.y = -ry * 1.2; C.roll = C.pitch = 0; } else { if (pad.look) look.set(0, 0); C.roll = curve(rx); C.pitch = curve(ry) * (opt.invert ? -1 : 1); } pad.look = B(13); C.yaw = lx; pad.zoom = B(6); pad.gun = B(7);
  E(7, fire); E(3, () => swap(1)); E(14, flares); E(15, () => arm(m.wpn === 'RDR' ? 'GUN' : 'RDR')); E(11, view); C.ab = B(10) || C.ab && ly < -.5; return -ly;
}
function control(dt) {
  const m = game.me, C = m.ctl, k = x => held(x) ? 1 : 0; if (!m.alive) return; if (menuOpen && !Q.has('auto')) { m.gun = false; C.ab = C.vec = false; C.thr = .7; aim.copy(m.fl.v).setY(0).normalize(); if (m.fl.p.y < groundAt(m.fl.p.x, m.fl.p.z) + 700) aim.y = .4; steer(m.fl, aim.normalize(), C); return; }
  // keys and mouse pitch and roll, A and D swing the nose, and the throttle is something you hold: let go and the jet settles near its best turning speed
  const kr = cl(k('rollR') - k('rollL'), -1, 1), kp = k('up') - k('down'), ky = k('yawR') - k('yawL'), ts = gamepad(C), pd = ts !== null; if (!pd) { C.yaw = 0; C.ab = false; } const push = k('faster') - k('slower') || (pd ? ts : 0); C.ab = C.ab || !!k('ab');
  C.brk = push || C.ab ? 0 : cl((m.fl.ias - CRUISE - 4) / 60, 0, .8); const ease = cl(.32 + (CRUISE - m.fl.ias) * .012, .12, .8); C.vec = C.ab && push < -.3; C.thr = C.ab && !C.vec ? 1 : push > 0 ? ease + (1 - ease) * push : push < 0 ? ease * Math.max(0, 1 + push * 1.05) : ease; m.gun = m.wpn === 'GUN' && (!!k('fire') || !!pad.gun);
  if (!pd) { if (opt.ctl === 'assist') { aim.set(0, 0, -1).applyQuaternion(camQ); steer(m.fl, aim, C); if (C.vec) C.pitch = Math.max(C.pitch, cl(C.pitch * 3, -1, 1)); if (kr) C.roll = kr; if (kp) C.pitch = kp > 0 ? 1 : -.6; if (ky) C.yaw = ky; if (kp || (kr && kp)) { eul.setFromQuaternion(m.fl.q); eul.z = 0; camQ.slerp(q.setFromEuler(eul), Math.min(1, dt * 4)); } }
    else { const s = v => v * (.45 + .55 * Math.abs(v)); C.roll = kr || s(stick.x); C.pitch = kp || s(stick.y); C.yaw = ky; if (C.pitch < 0) C.pitch *= .7; stick.multiplyScalar(Math.exp(-dt * 3)); } } // the mouse acts while it moves and centres itself when it stops
  else { if (kr) C.roll = kr; if (kp) C.pitch = kp; if (ky) C.yaw = ky; if (opt.ctl === 'assist') { eul.setFromQuaternion(m.fl.q); eul.z = 0; camQ.slerp(q.setFromEuler(eul), Math.min(1, dt * 6)); } }
}

// ---------- camera
const cp = V(), cq = new THREE.Quaternion(), up = V(), cam3 = { v: V(), acc: V(), off: V(), bank: 0, back: 0, cut: 1, g: 1 };
function camera(dt) {
  const C = gfx.camera, m = game?.me; C.near = 1; gfx.near = 0; for (const h of gfx.finalU.uHeat.value) h.w = 0;
  if (!m) { // menu flypast
    const t = T * .05; demo.visible = true; const S = menuPath(T); a.copy(S.p); demo.position.copy(a); demo.rotation.set(S.pitch, S.yaw, S.bank, 'YXZ'); demo.userData.uniforms.uVis.value = sunAt(a); demo.anim({ pitch: .12, roll: Math.sin(t * 2.2) * .2, yaw: 0, ab: .55 + .45 * Math.sin(t * 1.7), thr: 1 }, dt);
    const L = demo.userData.info.box, len = L[1][2] - L[0][2], an = S.yaw + .62 + Math.sin(t * .9) * .55, d = len * .98; C.position.set(a.x + Math.sin(an) * d, a.y + d * (.10 + Math.sin(t * .7) * .12), a.z + Math.cos(an) * d); C.up.set(0, 1, 0); C.lookAt(b.copy(a)); C.updateMatrixWorld(); if (innerWidth > 900) C.rotateY(.30); C.fov = 50; gfx.near = d + len * .6; if (S.cut) gfx.reset(); heat(demo, demo.userData.uniforms.uFire.value.x); sun(a); return;
  }
  const f = m.fl, I = m.mesh.userData.info, inside = opt.cam === 1;
  if (!m.alive && dead) { dead.t += dt; dead.p.addScaledVector(dead.v, dt); dead.v.multiplyScalar(1 - dt * .8); dead.p.y = Math.max(dead.p.y, groundAt(dead.p.x, dead.p.z) + 8); a.set(Math.sin(dead.t * .25 + 1) * 70, 22, Math.cos(dead.t * .25 + 1) * 70).add(dead.p); a.y = Math.max(a.y, groundAt(a.x, a.z) + 12); C.position.lerp(a, 1 - Math.exp(-dt * 2.5)); C.up.set(0, 1, 0); b.copy(dead.p); if (dead.t > 2 && dead.by?.alive) { b.copy(dead.by.fl.p); } q.copy(C.quaternion); C.lookAt(b); cq.copy(C.quaternion); C.quaternion.copy(q).slerp(cq, 1 - Math.exp(-dt * 4)); C.fov += (44 - C.fov) * Math.min(1, dt * 2); cockpit.visible = false; m.mesh.userData.inside(false); cam3.cut = 1; sun(C.position); return; }
  const back = held('back'), assist = opt.ctl === 'assist'; m.mesh.userData.inside(inside);
  if (assist) { // keep the horizon level except when looking nearly straight up or down
    a.set(1, 0, 0).applyQuaternion(camQ); b.set(0, 1, 0).applyQuaternion(camQ); c.set(0, 0, -1).applyQuaternion(camQ); const lv = Math.atan2(a.y, b.y); q.setFromAxisAngle(up.set(0, 0, 1), -lv * Math.min(1, dt * 3.2 * Math.max(0, 1 - Math.abs(c.y) * 1.02))); camQ.multiply(q).normalize(); cq.copy(inside ? q.copy(f.q).slerp(camQ, .55) : camQ); }
  else cq.copy(inside ? f.q : q.copy(C.userData.q || f.q).slerp(f.q, 1 - Math.exp(-dt * 7.5))); C.userData.q = (C.userData.q || new THREE.Quaternion()).copy(cq);
  // weight: the camera hangs back when the jet surges and trails the turn when it pulls
  const V0 = f.v.length(), k3 = cam3; if (k3.cut) { k3.v.copy(f.v); k3.acc.set(0, 0, 0); k3.off.set(0, 0, 0); k3.bank = k3.back = 0; } a.subVectors(f.v, k3.v).divideScalar(Math.max(dt, .004)); k3.v.copy(f.v); if (a.lengthSq() < 9e4) k3.acc.lerp(a, 1 - Math.exp(-dt * 7));
  if (!inside && assist) { a.set(1, 0, 0).applyQuaternion(f.q).applyQuaternion(q.copy(cq).invert()); b.set(0, 1, 0).applyQuaternion(f.q).applyQuaternion(q); const bk = Math.atan2(a.y, Math.hypot(a.x, a.z)) * (b.y < 0 ? .4 : 1); k3.bank += (cl(bk, -1.3, 1.3) * .20 - k3.bank) * (1 - Math.exp(-dt * 3.2)); cq.multiply(q.setFromAxisAngle(up.set(0, 0, 1), k3.bank)); } else k3.bank = 0;
  if (look.lengthSq() > 0) { q.setFromEuler(eul.set(look.y, look.x, 0)); cq.multiply(q); } if (back) { q.setFromAxisAngle(up.set(0, 1, 0), Math.PI); cq.multiply(q); } if (back !== !!k3.wasBack) { k3.wasBack = back; gfx.reset(); }
  zoom += ((pad.zoom || held('zoom') ? 1 : 0) - zoom) * Math.min(1, dt * 9); shake = Math.max(0, shake - dt * 1.7); const agl = f.p.y - Math.max(0, groundAt(f.p.x, f.p.z)), low = cl(1 - agl / 220, 0, 1) * cl((V0 - 120) / 200, 0, 1), buf = cl((f.g - 6) / 3, 0, 1) * .14 + (m.firing ? .15 : 0) + f.stall * .5 + f.ab * .05 + low * .10 + cl((V0 - 300) / 250, 0, 1) * .05 + cl((f.mach - .94) * 8, 0, 1) * cl((1.06 - f.mach) * 8, 0, 1) * .25, sh = (shake + buf) * .012, n = k => Math.sin(T * (61 + k * 17)) * .6 + Math.sin(T * (97 + k * 29)) * .4;
  if (inside) { C.near = .12; const e = I.pilot[0]; cp.set(e[0], e[1] + .06, e[2] - .04).applyQuaternion(f.q).add(f.p); C.position.copy(cp); cockpit.visible = true; cockpit.position.copy(cp); cockpit.quaternion.copy(f.q); cockpit.look(m.type); cockpit.draw(T, m, game, f.J.tag); gfx.near = 14; }
  else { cockpit.visible = false; const L = I.box[1][2] - I.box[0][2], W = (I.box[1][0] - I.box[0][0]) * (I.name === 'tomcat' ? 1 - f.sweep * .3 : 1), D = .62 * L + .58 * W; a.copy(k3.acc).applyQuaternion(q.copy(cq).invert()); k3.off.x += (cl(-a.x * .020, -2.2, 2.2) - k3.off.x) * (1 - Math.exp(-dt * 5)); k3.off.y += (cl(-(a.y) * .017, -1.7, 1.7) - k3.off.y) * (1 - Math.exp(-dt * 5)); k3.back += (cl(-a.z * .085, -1.6, 3.4) + f.ab * D * .07 + (V0 - 250) * .006 - k3.back) * (1 - Math.exp(-dt * 3));
    const s = back ? 0 : 1, d = D + k3.back * s; C.position.set(k3.off.x * s, D * .205 + k3.off.y * s, d).applyQuaternion(cq).add(f.p); const g = groundAt(C.position.x, C.position.z) + 3; if (C.position.y < g) C.position.y = g; gfx.near = d + L * .62; }
  C.quaternion.copy(cq); q.setFromEuler(eul.set(n(0) * sh, n(1) * sh, n(2) * sh * 1.4)); C.quaternion.multiply(q); if (!inside && !back && !look.lengthSq()) C.rotateX(-.055); const fv = (inside ? 72 : 60) + cl((V0 - 200) / 320, 0, 1) * 9 + f.ab * 5; C.fov = k3.cut ? fv : C.fov + (THREE.MathUtils.lerp(fv, 24, zoom) - C.fov) * Math.min(1, dt * (zoom > .02 ? 9 : 3.2)); k3.cut = 0;
  fx.vel.value.copy(f.v); fx.dustK.value = cl((V0 - 90) / 260, 0, 1) * (.05 + .10 * low); if (!inside && !back) heat(m.mesh, f.ab * .8 + .2 * f.eng); sun(f.p);
}
function heat(j, k) { // hot air shimmering behind the nozzles, placed on screen for the final pass
  const C = gfx.camera, X = j.userData.exits; C.updateMatrixWorld(); gfx.finalU.uHeat.value.forEach((h, i) => { const x = X[i]; if (!x) return; a.set(x[0], x[1], x[2] + 4.5).applyQuaternion(j.quaternion).add(j.position); const D = a.distanceTo(C.position); a.project(C); if (a.z > 1 || D > 200) return; h.set(a.x * .5 + .5, a.y * .5 + .5, 1.7 / (D * 2 * Math.tan(C.fov * .00873)), cl(k, 0, 1)); });
}
const mp = { p: V(), yaw: 0, pitch: 0, bank: 0, cut: 0, k: -1 };
function menuPath(t) { // a slow run down the fjord
  const D = 9000, s = t * 46, k = Math.floor(s / D), u = s % D; mp.cut = k !== mp.k; mp.k = k; mp.yaw = .10 + Math.sin(t * .11) * .10; mp.bank = Math.sin(t * .11 + .6) * .34; mp.pitch = .03; mp.p.set(12600 + Math.sin(u / 2600) * 500, 640 + Math.sin(u / 1500) * 90, 6000 - u); mp.p.y = Math.max(mp.p.y, groundAt(mp.p.x, mp.p.z) + 350); return mp;
}
function sun(p) { terrain.shadow(game?.me ? game.me.alive && game.me.mesh : demo); gfx.sun.target.position.copy(p); gfx.sun.position.copy(p).addScaledVector(U.uSun.value, 60); gfx.sun.target.updateMatrixWorld(); }

// ---------- frame
let gload = 0, voiceT = 0, boardT = 0;
function frame(dt) {
  T += dt; U.uTime.value = T; wind(); if (state === 'play') { control(dt); game.update(dt); } camera(dt); terrain.update(gfx.camera); if (state === 'play') game.draw(dt); else fx.update([]);
  const F = gfx.finalU, m = game.me; F.uHit.value *= Math.exp(-dt * 3); if (m) { const g = m.alive ? m.fl.g : 1; gload += ((g > 7.2 ? (g - 7.2) * .28 : 0) - gload) * Math.min(1, dt * (g > 7.2 ? .28 : 1.4)); F.uG.value = cl(gload * .75, 0, .42); F.uRed.value += ((g < -1.8 ? cl((-1.8 - g) * .5, 0, .7) : 0) - F.uRed.value) * Math.min(1, dt); F.uSpeed.value = m.alive ? cl((m.fl.v.length() - 330) / 200, 0, 1) * .7 + m.fl.ab * .1 : 0;
    let fly = 0, rate = 1; for (const e of game.jets.values()) if (e !== m && e.alive) { a.subVectors(e.fl.p, gfx.camera.position); const D = a.length(), r = b.subVectors(e.fl.v, m.fl.v).dot(a) / Math.max(1, D), g = 1.1 / (1 + (D / 130) ** 1.6); if (g > fly) { fly = g; rate = 340 / cl(340 + r, 90, 900); } }
    audio.engine({ thr: m.fl.eng, ab: m.fl.ab, speed: m.fl.v.length(), inside: opt.cam === 1, fly, flyRate: rate, gun: m.firing, dead: !m.alive || menuOpen && !net }); audio.tones({ seek: m.alive && !menuOpen ? m.lock.p : 0, locked: m.alive && m.lock.on && !menuOpen, warn: m.alive ? hud.warn : 0 }); voiceT -= dt; if (m.alive && voiceT <= 0) { if (hud.pull) { audio.say('Pull up'); voiceT = 2; } else if (hud.inc) { audio.say('Missile, missile'); voiceT = 2.6; } else if (m.hp < 25 && !m.said) { audio.say('Warning, damage critical'); m.said = 1; voiceT = 3; } } if (m.hp > 60) m.said = 0; }
  gfx.render(dt); if (state === 'play') { if (menuOpen) hud.c.clearRect(0, 0, 1e4, 1e4); else { if (!locked() && !pad.on) { hud.hint = 1; } else hud.hint = 0; hud.draw(dt, { aim, stick, assist: opt.ctl === 'assist' && !pad.on, look: held('look'), t: T }); } boardT -= dt; if (boardT < 0) { boardT = .4; if (!$('board').hidden) board(); status(); } }
}
// Automatic quality: start high, step down only while it is slow, and undo any step that did not make frames arrive faster.
function adapt(ms) {
  if (!gfx.auto || document.hidden) return; if (ad.skip > 0) { ad.skip--; return; } if (ms > 250) return; ad.fr.push(ms); if (ad.fr.length < 50) return; const l = ad.fr.slice().sort((x, y) => x - y), s = l.slice(5, 45).reduce((x, y) => x + y) / 40; ad.fr.length = 0; ad.now = s;
  const go = i => { ad.i = i; const [q, k] = STEPS[i]; gfx.scale = k; if (gfx.q !== q) { gfx.setQuality(q); terrain.detail(gfx.o.grid); ad.skip = 30; } else ad.skip = 6; };
  if (ad.probe) { const was = ad.probe; ad.probe = 0; if (s > was * .93) { ad.wait = 24; go(ad.from); return; } } if (ad.wait > 0) { ad.wait--; return; }
  if (s > 20.5 && ad.i < STEPS.length - 1) { ad.probe = s; ad.from = ad.i; ad.ok = 0; go(ad.i + (s > 34 && ad.i < STEPS.length - 2 ? 2 : 1)); } else if (s < 13.5 && ad.i > 0 && ad.i - 1 < ad.ban && ++ad.ok > 5) { ad.ok = 0; ad.ban = ad.i - 1; go(ad.i - 1); }
}
function loop(t) { requestAnimationFrame(loop); const n = performance.now(), dt = (n - last) / 1000; last = n; if (dt > 0) { adapt(dt * 1000); window.fps = (window.fps || 60) * .95 + .05 / dt; frame(Math.min(dt, .1)); } }
setInterval(() => { if (document.hidden && state === 'play') { const n = performance.now(); let dt = Math.min(1.2, (n - last) / 1000); last = n; keys.clear(); wind(); while (dt > 0) { const s = Math.min(.1, dt); control(s); game.update(s); dt -= s; } } }, 100);

// ---------- menus
function pickJet(k) { opt.jet = k; saveOpt(); if (game.me) game.me.pick = k; else showDemo(); drawJets(); }
function drawJets() { // the chosen jet's strengths, under the row of jets
  const J = JETS[opt.jet], el = (t, c, s) => { const x = document.createElement(t); if (c) x.className = c; if (s !== undefined) x.textContent = s; return x; };
  if (!$('jets').children.length) for (const k of TYPES) { const l = el('label', 'jet'), r = el('input'); r.type = 'radio'; r.name = 'jet'; r.value = k; r.onchange = () => pickJet(k); l.append(r, el('b', '', JETS[k].tag), el('span', '', JETS[k].role)); $('jets').append(l); }
  for (const r of $('jets').querySelectorAll('input')) r.checked = r.value === opt.jet; $('jetnote').textContent = J.note;
  $('jetstats').replaceChildren(...['Speed', 'Turning', 'Toughness', 'Gun'].flatMap((n, i) => { const m = el('dd'), b = el('i'); b.style.width = J.bars[i] * 10 + '%'; m.append(b); m.setAttribute('aria-label', `${J.bars[i]} out of 10`); return [el('dt', '', n), m]; }));
  const kt = v => Math.round(v * 1.944 / 10) * 10; $('jetload').textContent = `Carries ${J.load.IR} heat seekers, ${J.load.RDR || 'no'} radar missile${J.load.RDR === 1 ? '' : 's'}. ${J.hp.toLocaleString('en-US')} health, flares every ${J.flareCd} seconds. Turns hardest around ${kt((J.corner[0] + J.corner[1]) / 2)} knots.`; $('jetswap').hidden = !game.me || game.me.type === opt.jet && game.me.alive;
}
let menuOpen = true, code = '';
function hideMenu() { cancelBind(); menuOpen = false; $('menu').hidden = true; document.activeElement?.blur(); }
function tab(n) { cancelBind(); for (const b of $('tabs').children) { const on = b.dataset.tab === n; b.setAttribute('aria-selected', on); $('tab-' + b.dataset.tab).hidden = !on; } $('menu').scrollTop = 0; }
function openMenu(t = 'play') { menuOpen = true; keys.clear(); $('board').hidden = true; $('menu').hidden = false; tab(t); if (locked()) document.exitPointerLock(); refreshMenu(); }
function resume() { hideMenu(); audio.start(); lock(); }
function board() { const t = $('rows'); t.replaceChildren(...[...game.jets.values()].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths).map(e => { const r = document.createElement('tr'); if (e === game.me) r.className = 'me'; for (const v of [e.name + (e.bot ? ' (AI)' : ''), e.fl.J.tag, game.cfg.mode === 'ffa' ? '' : e.team === 'A' ? 'Blue' : 'Red', e.kills, e.deaths]) { const d = document.createElement('td'); d.textContent = v; r.append(d); } return r; })); }
function status() { const n = 1 + game.peers.size; $('net').textContent = !net ? '' : net.status === 'online' ? (n > 1 ? `${n} pilots online` : net.kind === 'rtc' ? `Room ${net.code}: waiting for friends` : 'Waiting for friends') : net.note || 'Connecting'; }
const link = () => { const u = new URL(location.href); u.hash = net?.code || code; return u.href; };
function refreshMenu() {
  const play = state === 'play'; $('lobby').hidden = play; $('ingame').hidden = $('resume').hidden = !play; $('match').hidden = play && !game.isLeader; $('matchnote').hidden = !(play && !game.isLeader); $('rtc').hidden = inArtifact; $('roomplay').hidden = !inArtifact; $('invite').hidden = !(play && net?.kind === 'rtc'); if (play && net?.code) $('code2').textContent = net.code;
  drawJets(); $('name').value = opt.name; for (const k of ['ctl', 'quality']) $(k).value = opt[k]; $('sens').value = opt.sens; $('vol').value = opt.vol; $('invert').checked = opt.invert; $('full').checked = opt.full; for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).value = game.cfg[k]; const h = location.hash.slice(1).toUpperCase(); if (/^[A-Z]{5}$/.test(h)) { $('code').value = h; $('join').textContent = 'Join ' + h; }
}
const nm = () => ($('name').value.trim() || 'Pilot ' + (Math.random() * 90 + 10 | 0)).slice(0, 16), go = n => { audio.start(); startWith(nm(), n); lock(); };
$('solo').onclick = $('solo2').onclick = () => go(null); $('create').onclick = () => { code = makeCode(); try { history.replaceState(null, '', '#' + code); } catch {} go(rtcNet(code)); setTimeout(() => { hud.msg = `Room ${code}. Press Esc to copy the invite link`; hud.msgT = 7; }, 400); };
$('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{5}$/.test(c)) { $('code').focus(); $('code').setCustomValidity('Room codes are 5 letters'); $('code').reportValidity(); return; } try { history.replaceState(null, '', '#' + c); } catch {} go(rtcNet(c)); }; $('code').oninput = () => { $('code').setCustomValidity(''); $('join').textContent = 'Join'; };
let roomP = null; $('fly').onclick = async () => { roomP ||= roomNet(); audio.start(); lock(); $('fly').disabled = true; $('fly').textContent = 'Connecting'; const n = await roomP.catch(() => null); $('fly').disabled = false; $('fly').textContent = 'Fly'; startWith(nm(), n); if (!n) { hud.msg = 'Live play is unavailable here, flying against AI'; hud.msgT = 6; } };
$('resume').onclick = resume; $('copy').onclick = async () => { const u = link(); try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = u; } setTimeout(() => $('copy').textContent = 'Copy invite link', 4000); };
$('leave').onclick = () => { net?.close(); try { history.replaceState(null, '', location.pathname + location.search); } catch {} location.reload(); };
$('name').onchange = () => { opt.name = nm(); saveOpt(); if (game.me) game.me.name = opt.name; }; for (const k of ['ctl', 'quality']) $(k).onchange = () => { opt[k] = $(k).value; saveOpt(); if (k === 'quality') setQuality(); if (k === 'ctl' && game.me) { stick.set(0, 0); hooks.spawned(game.me); } }; $('sens').oninput = () => { opt.sens = +$('sens').value; saveOpt(); }; $('vol').oninput = () => { opt.vol = +$('vol').value; audio.volume(opt.vol); saveOpt(); }; $('invert').onchange = () => { opt.invert = $('invert').checked; saveOpt(); }; audio.volume(opt.vol);
$('full').onchange = () => { opt.full = $('full').checked; saveOpt(); if (!opt.full && document.fullscreenElement) document.exitFullscreen(); else if (state === 'play') full(); }; if (!document.documentElement.requestFullscreen) $('full').parentElement.hidden = true;
for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.tab); bindList($('binds'), $('bindsay')); $('unbind').onclick = resetBinds;
$('ctrlnote').textContent = mac ? 'On a Mac, Ctrl with an arrow key can switch desktops, so avoid holding Ctrl while you roll with the arrows.' : canLock ? 'Left Ctrl is safe to hold while the game is full screen. In a window, Ctrl + W closes the tab.' : 'This browser can\'t stop Ctrl + W from closing the tab, so nose down starts on the down arrow here. Chrome and Edge can use Left Ctrl.';
for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).onchange = () => { const x = { [k]: k === 'mode' ? $(k).value : +$(k).value }; if (game.me) game.setCfg(x); else Object.assign(game.cfg, x); };
boot();
