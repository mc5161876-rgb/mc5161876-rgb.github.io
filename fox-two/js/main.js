import * as THREE from 'three';
import { readWorld, groundAt, sunAt, makeSky } from './world.js';
import { Gfx, U } from './gfx.js';
import { makeTerrain, loadLand, prepareTerrain } from './terrain.js';
import { Fx, loadFx } from './fx.js';
import { makeJet, loadJets, jetInfo } from './jet.js';
import { Game, WEAPONS, SLOTS, CARRIER } from './game.js';
import { JETS, TYPES } from './jets.js';
import { steer } from './flight.js';
import { Hud } from './hud.js';
import { makeCockpit } from './cockpit.js';
import { letterMesh } from './letters.js';
import { audio } from './audio.js';
import { makeCarrier } from './carrier.js';
import { held as heldBy, actions } from './binds.js';
import { localNet } from './net.js';
import { $, Q, fail, survey, sky, opt, saveOpt, bestTime, game, state, menuOpen, net, turn, progress, ready, painted, startWith,
  lock, locked, openMenu, resume, pickJet, board, status } from './menu.js';

const cl = (x, a, b) => x < a ? a : x > b ? b : x;
let gfx, fx, hud, terrain, demo, sign, swoop = 0, last = performance.now(), T = 40, camQ = new THREE.Quaternion(), look = new THREE.Vector2(), stick = new THREE.Vector2(), zoom = 0, cockpit, dead = null;
const wind = () => { const t = Q.has('manual') ? T : Date.now() / 1000 % 46000; U.uWind.value.set(t * 9, t * 4); }; // clouds drift by the clock so every player hides behind the same ones
const keys = new Set(), held = id => heldBy(id, keys), V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), aim = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
const STEPS = [['high', 1], ['high', .82], ['medium', .95], ['medium', .78], ['low', .9], ['low', .7], ['low', .55]], ad = { fr: [] };

const warnDetail = e => console.warn('Optional detail unavailable', e);
let fullMap, fine = false, scenery = false;
function cleared(map) {
  // Never move a ridge up underneath a jet, including on a low pass.
  for (const e of game.jets.values()) if (e.alive) {
    const { p, v } = e.fl;
    for (let i = 0; i <= 2; i++) {
      const x = p.x + v.x * i, z = p.z + v.z * i;
      const old = groundAt(x, z), next = groundAt(x, z, map.height);
      if (old !== next && p.y + v.y * i < Math.max(old, next) + 160) return false;
    }
  }
  return true;
}
async function refine() {
  const map = await survey().catch(() => readWorld(true)), next = await prepareTerrain(gfx, map, () => game.me && !menuOpen);
  while (game.me && !cleared(map)) await new Promise(r => setTimeout(r, 200));
  terrain.install(next);
  fine = true;
}
function warm() {
  if (fine || fullMap) return;
  fullMap = refine();
  fullMap.catch(e => { fullMap = null; warnDetail(e); });
}
function finishJet(k) { loadJets([k], true, gfx.r).catch(warnDetail); }
function preflight(n) {
  const waits = [];
  if (n && !fine) { warm(); waits.push(fullMap); }
  if (!jetInfo(opt.jet)) waits.push(loadJets([opt.jet], false));
  return waits.length ? Promise.all(waits) : null;
}

export async function boot() {
  const manual = Q.has('manual');
  fine = manual;
  progress(.24, 'Loading the fjords');
  $('view').addEventListener('webglcontextlost', () => fail(Error('WebGL context lost')), { once: true });
  const [map, color] = await Promise.all([
    readWorld(fine), loadLand(fine), manual && loadFx(), loadJets(manual ? TYPES : [opt.jet], manual),
    sky.then(data => {
      gfx = new Gfx($('view'), data || makeSky());
      setQuality(); progress(.65, 'Preparing the cockpit');
    }),
  ]);
  terrain = makeTerrain(gfx, await prepareTerrain(gfx, map), color); gfx.scene.add(terrain);
  fx = new Fx(gfx.fx);
  const sim = new Game(gfx, fx, hooks);
  hud = new Hud($('hud'), gfx, sim);
  if (!jetInfo(opt.jet)) await loadJets([opt.jet], false);
  showDemo();
  window.fox = { game: sim, gfx, hud, opt, cam: () => camQ, fly: startWith, keys, stepFrames: (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) frame(dt); } };
  ready(sim, { fly, leave, preflight, warm, resetInput, resume: () => { last = performance.now(); gfx.reset(); },
    async select(k) {
      try {
        if (!jetInfo(k)) await loadJets([k], false);
        if (k === opt.jet) finishJet(k);
        if (!game.me && k === opt.jet) { showDemo(); swoop = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1; gfx.reset(); }
      } catch (e) { warnDetail(e); }
    },
    settings(k) {
      if (k === 'quality') setQuality();
      if (k === 'ctl' && game.me?.alive) { stick.set(0, 0); hooks.spawned(game.me); }
    },
  });
  if (Q.has('auto')) startWith(Q.get('name') || 'Test', Q.get('net') ? localNet(Q.get('net')) : null);
  if (manual) { deck(); scenery = true; return; }
  requestAnimationFrame(loop);
  requestAnimationFrame(() => finishJet(opt.jet));
}
function deck() {
  const carrier = makeCarrier(makeJet);
  carrier.position.set(CARRIER.x, 0, CARRIER.z); gfx.scene.add(carrier);
}
// Visiting the hangar alone never downloads the battlefield, other airframes or effects.
function loadScenery() {
  if (scenery) return;
  scenery = true;
  warm();
  loadFx().catch(warnDetail);
  if (!gfx.software) loadLand(true, gfx.r).then(terrain.color, warnDetail);
  loadJets(['tomcat'], true, gfx.r).then(deck, () => deck());
}
function showDemo() { demo?.dispose(); demo = makeJet('#2f7fd0', gfx.fx, opt.jet); gfx.scene.add(demo);
  if (sign) { sign.removeFromParent(); sign.geometry.dispose(); sign.material.dispose(); } sign = letterMesh(JETS[opt.jet].tag, THREE); sign.material.color.setRGB(1, 1, 1).multiplyScalar(1.5); gfx.scene.add(sign); }
function setQuality() {
  gfx.auto = opt.quality === 'auto';
  Object.assign(ad, { i: gfx.software ? 4 : 0, fr: [], skip: 12, stable: 0, wait: 0 });
  const [q, k] = gfx.auto ? STEPS[ad.i] : [opt.quality, 1];
  gfx.scale = k; gfx.setQuality(q); terrain?.detail(gfx.o.grid);
}
const hooks = {
  nearby: finishJet,
  // Preserve the hangar jet's uploaded materials and compiled programs on takeoff.
  takeJet(type) {
    if (demo?.userData.type !== type) return;
    const jet = demo; demo = null;
    return jet;
  },
  spawned(e) { if (game.run) game.run.best = bestTime(e.type); eul.setFromQuaternion(e.fl.q); eul.z = 0; camQ.setFromEuler(eul); look.set(0, 0); stick.set(0, 0); e.ctl.follow = 0; dead = null; hud.resetCombat(); zoom = gload = voiceT = 0; cam3.cut = 1; gfx.finalU.uHit.value = 0; gfx.reset(); },
  gate(r) {
    audio.burst(r.time ? 'kill' : r.pass ? 'beep' : 'click');
    if (r.time && !r.missed) {
      r.record = !r.best || r.time < r.best;
      r.best = bestTime(game.me.type, r.time);
    }
  },
  // Hits flash and sound without moving the camera or disrupting aim.
  hurt(d) { gfx.finalU.uHit.value = Math.min(1, gfx.finalU.uHit.value + d / 50); audio.burst('hurt'); }, hitmark(big) { hud.mark = big ? .5 : .14; hud.big = big; },
  forced(e) { hud.msg = `${e.name} used their flares`; hud.msgT = 2; },
  kill(e, k) {
    hud.confirm(e, k);
    if (k !== 'gun') audio.say('Splash one');
  },
  died(s, k, wreck) {
    const f = game.me.fl;
    dead = { wreck, p: f.p.clone(), heading: Math.atan2(-f.v.x, -f.v.z), t: 0 };
    hud.down(s, k);
    gfx.reset();
  },
};

function resetInput() {
  keys.clear(); stick.set(0, 0); look.set(0, 0); pad = {};
  $('board').hidden = true;
  if (game.me) {
    game.me.gun = game.me.ctl.ab = game.me.ctl.vec = false;
    if (menuOpen) hud.c.clearRect(0, 0, $('hud').width, $('hud').height);
  }
  if (menuOpen && !net) audio.quiet();
}
function fly(name, n) {
  sign.removeFromParent(); sign.geometry.dispose(); sign.material.dispose(); sign = null;
  game.join(name, n, opt.jet);
  demo?.dispose(); demo = null;
  if (!scenery) requestAnimationFrame(loadScenery);
  last = performance.now();
}
function leave() {
  resetInput();
  for (const id of game.jets.keys()) game.drop(id);
  for (const m of game.missiles.values()) game.killMissile(m);
  fx.clear(); hud.resetCombat();
  if (cockpit) cockpit.visible = false;
  hud.c.clearRect(0, 0, $('hud').width, $('hud').height);
  dead = null; gload = voiceT = boardT = 0;
  const u = gfx.finalU;
  u.uG.value = u.uRed.value = u.uHit.value = u.uSpeed.value = 0;
  showDemo(); gfx.reset();
  return window.fox.game = hud.g = new Game(gfx, fx, hooks);
}

// ---------- input
addEventListener('beforeunload', e => { if (state === 'play' && !menuOpen && (keys.has('ControlLeft') || keys.has('ControlRight'))) e.preventDefault(); });
const acts = { retry: () => { if (game.run) game.newRound(); }, fire: () => fire(), gun: () => arm('GUN'), ir: () => arm('IR'), rdr: () => arm('RDR'), next: () => swap(1), prev: () => swap(-1), flares: () => flares(), target: () => { game.cycle(game.me); audio.burst('click'); }, cam: () => view(), board: () => { $('board').hidden = false; board(); }, binds: () => openMenu('controls'), menu: () => openMenu() };
const press = c => { keys.add(c); for (const id of actions(c)) acts[id]?.(); }, release = c => { keys.delete(c); for (const id of actions(c)) { if (id === 'board') $('board').hidden = true; if (id === 'look') look.set(0, 0); } };
addEventListener('keydown', e => {
  if (state !== 'play' || e.metaKey) return;
  if (menuOpen) {
    const toggle = !e.target.matches?.('input,select') && actions(e.code).includes('menu');
    if (!e.repeat && (toggle || e.code === 'Escape' && !locked())) { e.preventDefault(); resume(); }
    return;
  }
  if (e.ctrlKey || e.altKey || actions(e.code).length) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape') { openMenu(); return; }
  if (!game.me.alive && /^Digit[1-9]$/.test(e.code)) {
    const k = TYPES[e.code[5] - 1];
    if (k) { pickJet(k); audio.burst('click'); }
    return;
  }
  press(e.code);
});
addEventListener('keyup', e => release(e.code)); addEventListener('blur', resetInput);
const view = () => { opt.cam = 1 - opt.cam; saveOpt(); cam3.cut = 1; gfx.reset(); };
const arm = k => { if (!game.arm(game.me, k)) { hud.msg = `The ${game.me.fl.J.tag} carries no ${WEAPONS[k].kind.toLowerCase()} missiles`; hud.msgT = 2; } audio.burst('click'); }, swap = d => { const m = game.me, L = SLOTS.filter(k => k === 'GUN' || m.fl.J.load[k]); arm(L[(L.indexOf(m.wpn) + d + L.length) % L.length]); };
// one trigger for whichever weapon is selected: the cannon fires while it is held, missiles go one per press
const fire = () => { const m = game.me; if (!m?.alive || m.wpn === 'GUN') return; if (!game.launch(m)) audio.burst('click'); }, flares = () => { if (!game.popFlares(game.me)) audio.burst('click'); };
$('hud').addEventListener('mousedown', e => { if (state !== 'play' || menuOpen) return; if (!locked()) { lock(); audio.start(); return; } if (e.button) e.preventDefault(); press('Mouse' + e.button); });
addEventListener('mouseup', e => { if (state === 'play' && !menuOpen && e.button > 2) e.preventDefault(); release('Mouse' + e.button); }); $('hud').addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (state !== 'play' || menuOpen || !locked()) return; const k = .0021 * opt.sens * (zoom > .5 ? .45 : 1), x = cl(e.movementX, -200, 200) * k, y = cl(e.movementY, -200, 200) * k * (opt.invert ? -1 : 1);
  if (!x && !y) return;
  if (pad.on) {
    if (pad.look) look.set(0, 0);
    pad.on = pad.look = pad.gun = pad.zoom = false;
  }
  if (held('look') || !game.me.alive) { look.x -= x; look.y = cl(look.y - y, -1.4, 1.4); } else if (opt.ctl === 'assist') { game.me.ctl.follow = 0; q.setFromEuler(eul.set(-y, -x, 0)); camQ.multiply(q).normalize(); } else {
    // A deliberate reversal should take effect without dragging through the previous turn.
    if (x * stick.x < 0) stick.x *= Math.exp(-Math.abs(x) * 12);
    if (y * stick.y > 0) stick.y *= Math.exp(-Math.abs(y) * 12);
    stick.x += x * 4; stick.y -= y * 4; const l = stick.length(); if (l > 1) stick.divideScalar(l); } });
let wheelT = 0; addEventListener('wheel', e => { if (state !== 'play' || menuOpen || !game.me) return; e.preventDefault(); /* no page zoom with Ctrl held */ const t = performance.now(), c = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'; if (!e.deltaY || t - wheelT < 160) return; wheelT = t; press(c); release(c); }, { passive: false });
// Battlefield 6's pad layout: left stick throttle and yaw, right stick pitch and roll. Returns the throttle stick, or null without a pad.
// Keep a light touch near centre, reaching full pitch sooner on a deliberate push or pull.
const pitchCurve = v => v * (.65 + .35 * Math.abs(v));
let pad = {}, currentPad, pauseHeld = false, retryHeld = false;
function readPad() {
  try { return navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard'); }
  catch { return null; } // Embedded pages can disable the Gamepad API.
}
// Poll Start even when solo simulation is paused. Keep edges across input resets.
function padMenu() {
  currentPad = readPad() || null;
  const pause = !!currentPad?.buttons[9]?.pressed, retry = !!currentPad?.buttons[0]?.pressed;
  if (pause && !pauseHeld) {
    if (menuOpen) { resume(); pad.on = true; }
    else openMenu();
  } else if (retry && !retryHeld && game.run && !menuOpen) game.newRound();
  pauseHeld = pause; retryHeld = retry;
}
function gamepad(C) {
  const p = currentPad === undefined ? readPad() : currentPad;
  if (!p) {
    if (pad.look) look.set(0, 0);
    if (pad.on) pad = {};
    return null;
  }
  const dz = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, B = i => !!p.buttons[i]?.pressed, E = (i, f) => { if (B(i) && !pad[i]) f(); pad[i] = B(i); }, [lx, ly, rx, ry] = [0, 1, 2, 3].map(i => dz(p.axes[i] || 0)), curve = v => v * (.4 + .6 * Math.abs(v)), m = game.me;
  if (lx || ly || rx || ry || p.buttons.some(b => b.pressed)) {
    if (!pad.on) stick.set(0, 0);
    pad.on = true;
  }
  if (!pad.on) return null;
  if (B(13)) { look.x = -rx * 2.6; look.y = -ry * 1.2; C.roll = C.pitch = 0; } else { if (pad.look) look.set(0, 0); C.roll = curve(rx); C.pitch = pitchCurve(ry) * (opt.invert ? -1 : 1); } pad.look = B(13); C.yaw = lx; pad.zoom = B(6); pad.gun = B(7);
  if (!game.run) {
    E(0, () => arm('IR')); E(1, () => arm('GUN')); E(3, () => swap(1)); E(7, fire);
    E(12, () => game.cycle(m)); E(14, flares); E(15, () => arm(m.wpn === 'RDR' ? 'GUN' : 'RDR'));
  }
  E(11, view); C.ab = B(10) || C.ab && ly < -.5; return -ly;
}
function control(dt) {
  const m = game.me, C = m.ctl, k = x => held(x) ? 1 : 0; if (!m.alive) return; C.pilot = C.manualPitch = false; if (menuOpen && !Q.has('auto')) { m.gun = false; C.ab = C.vec = false; C.brk = 0; C.thr = .7; aim.copy(m.fl.v).setY(0).normalize(); if (m.fl.p.y < groundAt(m.fl.p.x, m.fl.p.z) + 700) aim.y = .4; steer(m.fl, aim.normalize(), C); return; }
  C.pilot = true;
  // keys and mouse pitch and roll, A and D swing the nose, and the throttle is something you hold: let go and the jet settles near its best turning speed
  const kr = cl(k('rollR') - k('rollL'), -1, 1), kp = k('up') - k('down'), ky = k('yawR') - k('yawL'), ts = gamepad(C), pd = ts !== null; if (!pd) { C.yaw = 0; C.ab = false; } const push = k('faster') - k('slower') || (pd ? ts : 0); C.ab = C.ab || !!k('ab');
  // Each aircraft has its own best-turn band on the speed tape.
  const cruise = (m.fl.J.corner[0] + m.fl.J.corner[1]) * .5;
  C.brk = push || C.ab ? 0 : cl((m.fl.ias - cruise - 4) / 60, 0, .8); const ease = cl(.32 + (cruise - m.fl.ias) * .012, .12, .8); C.vec = C.ab && push < -.3; C.thr = C.ab && !C.vec ? 1 : push > 0 ? ease + (1 - ease) * push : push < 0 ? ease * Math.max(0, 1 + push * 1.05) : ease; m.gun = m.wpn === 'GUN' && (!!k('fire') || !!pad.gun);
  // While the pilot holds pitch, mouse assist must not bank the jet back upright.
  // Stay in aircraft coordinates through both vertical crossings of a loop.
  const assist = opt.ctl === 'assist';
  // Let the camera follow the last few degrees of inertia on release. Mouse aim takes over immediately.
  // On the course, let the yaw keys set a new heading until the mouse moves.
  if (assist && game.run && ky) C.follow = Infinity;
  else C.follow = assist && (kp || pd) ? .32 : Math.max(0, (C.follow || 0) - dt);
  C.manualPitch = assist && C.follow > 0;
  if (assist && !C.manualPitch) {
    aim.set(0, 0, -1).applyQuaternion(camQ);
    steer(m.fl, aim, C);
    if (C.vec) C.pitch = Math.max(C.pitch, cl(C.pitch * 3, -1, 1));
  } else if (!pd) {
    const rollCurve = v => v * (.45 + .55 * Math.abs(v));
    C.roll = assist ? 0 : rollCurve(stick.x);
    C.pitch = pitchCurve(cl(stick.y * 1.25, -1, 1));
    C.yaw = 0;
    stick.multiplyScalar(Math.exp(-dt * 3.8));
  }
  if (kr) C.roll = kr;
  if (kp) C.pitch = kp;
  if (ky) C.yaw = ky;
}

// ---------- camera
const cp = V(), cq = new THREE.Quaternion(), up = V(), cam3 = { v: V(), acc: V(), off: V(), bank: 0, back: 0, cut: 1, g: 1 };
function camera(dt) {
  const C = gfx.camera, m = game?.me; C.near = 1; gfx.near = 0; for (const h of gfx.finalU.uHeat.value) h.w = 0;
  if (!m) { // menu flypast
    const t = T * .05; demo.visible = true; const S = menuPath(T); a.copy(S.p); demo.position.copy(a); demo.rotation.set(S.pitch, S.yaw, S.bank, 'YXZ'); demo.userData.uniforms.uVis.value = sunAt(a); demo.anim({ pitch: .12, roll: Math.sin(t * 2.2) * .2, yaw: 0, ab: .55 + .45 * Math.sin(t * 1.7), thr: 1 }, dt);
    // the jet sits in the space the menu leaves free, with its number painted huge on the sky behind it
    const L = demo.userData.info.box, len = Math.max(L[1][2] - L[0][2], (L[1][0] - L[0][0]) * 1.22) * demo.scale.x, wide = innerWidth > 960, W = C.aspect, tf = .325, d = len * .5 / (tf * Math.min(wide ? W * .60 : W * .9, 1.05)), an = S.yaw + .80 + Math.sin(t * .8) * .16 + turn.x, el = cl(.13 + Math.sin(t * .6) * .05 + turn.y, -.5, 1.1);
    C.position.set(a.x + Math.sin(an) * Math.cos(el) * d, a.y + Math.sin(el) * d, a.z + Math.cos(an) * Math.cos(el) * d); C.up.set(0, 1, 0); C.lookAt(b.copy(a)); C.updateMatrixWorld(); C.fov = 36;
    b.setFromMatrixColumn(C.matrixWorld, 2); sign.quaternion.copy(C.quaternion); const back = d + len * .8, sh = 2 * back * tf, sz = Math.min(sh * .38, sh * W * (wide ? .56 : .85) / sign.userData.w); sign.scale.setScalar(sz); sign.position.copy(C.position).addScaledVector(b, -back).addScaledVector(c.setFromMatrixColumn(C.matrixWorld, 1), sh * .135); sign.visible = wide && $('menu').dataset.tab === 'play';
    C.rotateY(Math.atan(tf * W * (wide ? .27 : 0))); C.rotateX(-Math.atan(tf * (wide ? .15 : -.35)));
    swoop = Math.max(0, swoop - dt * 1.5); if (swoop) { b.set(0, 0, 1).applyQuaternion(demo.quaternion); demo.position.addScaledVector(b, swoop ** 3 * len * 2.2); } // a newly picked jet flies into place
    gfx.near = back + len; if (S.cut) gfx.reset(); heat(demo, demo.userData.uniforms.uFire.value.x); sun(a); return;
  }
  const f = m.fl, I = m.mesh.userData.info, inside = opt.cam === 1;
  if (!m.alive && dead) {
    // Follow the actual tumbling airframe. If it hits the ground, orbit the impact site.
    dead.t += dt;
    const w = dead.wreck, t = dead.t, angle = dead.heading + .53 + .34 * t;
    if (w) {
      dead.p.copy(w.p);
      if (game.bodies.includes(w)) dead.p.addScaledVector(w.v, dt);
    }
    const radius = 39 + 36 * (1 - Math.exp(-t * 1.3));
    C.position.set(Math.sin(angle) * radius, 12 + 3 * t, Math.cos(angle) * radius).add(dead.p);
    C.position.y = Math.max(C.position.y, groundAt(C.position.x, C.position.z) + 8);
    C.up.set(0, 1, 0);
    C.lookAt(dead.p);
    C.fov = 43 + 19 * Math.exp(-t * 2);
    fx.dustK.value = 0;
    if (cockpit) cockpit.visible = false; m.mesh.userData.inside(false); cam3.cut = 1; sun(C.position); return;
  }
  const back = held('back'), assist = opt.ctl === 'assist'; m.mesh.userData.inside(inside);
  if (m.ctl.manualPitch) camQ.copy(f.q);
  if (assist && !m.ctl.manualPitch) { // keep the horizon level except when looking nearly straight up or down
    a.set(1, 0, 0).applyQuaternion(camQ); b.set(0, 1, 0).applyQuaternion(camQ); c.set(0, 0, -1).applyQuaternion(camQ); const lv = Math.atan2(a.y, b.y); q.setFromAxisAngle(up.set(0, 0, 1), -lv * Math.min(1, dt * 3.2 * Math.max(0, 1 - Math.abs(c.y) * 1.02))); camQ.multiply(q).normalize(); cq.copy(inside ? q.copy(f.q).slerp(camQ, .55) : camQ); }
  else cq.copy(inside || cam3.cut ? f.q : q.copy(C.userData.q || f.q).slerp(f.q, 1 - Math.exp(-dt * (m.ctl.manualPitch && m.ctl.follow < .32 ? 16 : 7.5)))); C.userData.q = (C.userData.q || new THREE.Quaternion()).copy(cq);
  // weight: the camera hangs back when the jet surges and trails the turn when it pulls
  const V0 = f.v.length(), k3 = cam3; if (k3.cut) { k3.v.copy(f.v); k3.acc.set(0, 0, 0); k3.off.set(0, 0, 0); k3.bank = k3.back = 0; } a.subVectors(f.v, k3.v).divideScalar(Math.max(dt, .004)); k3.v.copy(f.v); if (a.lengthSq() < 9e4) k3.acc.lerp(a, 1 - Math.exp(-dt * 7));
  if (!inside && assist && !m.ctl.manualPitch) { a.set(1, 0, 0).applyQuaternion(f.q).applyQuaternion(q.copy(cq).invert()); b.set(0, 1, 0).applyQuaternion(f.q).applyQuaternion(q); const bk = Math.atan2(a.y, Math.hypot(a.x, a.z)) * (b.y < 0 ? .4 : 1); k3.bank += (cl(bk, -1.3, 1.3) * .20 - k3.bank) * (1 - Math.exp(-dt * 3.2)); cq.multiply(q.setFromAxisAngle(up.set(0, 0, 1), k3.bank)); } else k3.bank = 0;
  if (look.lengthSq() > 0) { q.setFromEuler(eul.set(look.y, look.x, 0)); cq.multiply(q); } if (back) { q.setFromAxisAngle(up.set(0, 1, 0), Math.PI); cq.multiply(q); } if (back !== !!k3.wasBack) { k3.wasBack = back; gfx.reset(); }
  zoom += ((pad.zoom || held('zoom') ? 1 : 0) - zoom) * Math.min(1, dt * 9); const agl = f.p.y - Math.max(0, groundAt(f.p.x, f.p.z)), low = cl(1 - agl / 220, 0, 1) * cl((V0 - 120) / 200, 0, 1), buf = cl((f.g - 6) / 3, 0, 1) * .14 + (m.firing ? .15 : 0) + f.stall * .5 + f.ab * .05 + low * .10 + cl((V0 - 300) / 250, 0, 1) * .05 + cl((f.mach - .94) * 8, 0, 1) * cl((1.06 - f.mach) * 8, 0, 1) * .25, sh = buf * .012, n = k => Math.sin(T * (61 + k * 17)) * .6 + Math.sin(T * (97 + k * 29)) * .4;
  if (inside) { if (!cockpit) { cockpit = makeCockpit(); gfx.scene.add(cockpit); } C.near = .12; const e = I.pilot[0]; cp.set(e[0], e[1] + .06, e[2] - .04).applyQuaternion(f.q).add(f.p); C.position.copy(cp); cockpit.visible = true; cockpit.position.copy(cp); cockpit.quaternion.copy(f.q); cockpit.look(m.type); cockpit.draw(T, m, game, f.J.tag); gfx.near = 14; }
  else { if (cockpit) cockpit.visible = false; const L = I.box[1][2] - I.box[0][2], W = (I.box[1][0] - I.box[0][0]) * (I.name === 'tomcat' ? 1 - f.sweep * .3 : 1), D = .62 * L + .58 * W; a.copy(k3.acc).applyQuaternion(q.copy(cq).invert()); k3.off.x += (cl(-a.x * .020, -2.2, 2.2) - k3.off.x) * (1 - Math.exp(-dt * 5)); k3.off.y += (cl(-(a.y) * .017, -1.7, 1.7) - k3.off.y) * (1 - Math.exp(-dt * 5)); k3.back += (cl(-a.z * .085, -1.6, 3.4) + f.ab * D * .07 + (V0 - 250) * .006 - k3.back) * (1 - Math.exp(-dt * 3));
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
  T += dt; U.uTime.value = T; wind(); if (state === 'play') { control(dt); game.update(dt); } gfx.resize(); camera(dt); gfx.camera.updateProjectionMatrix(); terrain.update(gfx.camera); if (state === 'play') game.draw(dt); else fx.update([]);
  const F = gfx.finalU, m = game.me; F.uHit.value *= Math.exp(-dt * 3); if (m) { const g = m.alive ? m.fl.g : 1; gload += ((g > 7.2 ? (g - 7.2) * .28 : 0) - gload) * Math.min(1, dt * (g > 7.2 ? .28 : 1.4)); F.uG.value = cl(gload * .75, 0, .42); F.uRed.value += ((g < -1.8 ? cl((-1.8 - g) * .5, 0, .7) : 0) - F.uRed.value) * Math.min(1, dt); F.uSpeed.value = m.alive ? cl((m.fl.v.length() - 330) / 200, 0, 1) * .7 + m.fl.ab * .1 : 0;
    let fly = 0, rate = 1; for (const e of game.jets.values()) if (e !== m && e.alive) { a.subVectors(e.fl.p, gfx.camera.position); const D = a.length(), r = b.subVectors(e.fl.v, m.fl.v).dot(a) / Math.max(1, D), g = 1.1 / (1 + (D / 130) ** 1.6); if (g > fly) { fly = g; rate = 340 / cl(340 + r, 90, 900); } }
    audio.engine({ thr: m.fl.eng, ab: m.fl.ab, speed: m.fl.v.length(), inside: opt.cam === 1, fly, flyRate: rate, gun: m.firing, dead: !m.alive || menuOpen && !net }); audio.tones({ seek: m.alive && !menuOpen ? m.lock.p : 0, locked: m.alive && m.lock.on && !menuOpen, warn: m.alive ? hud.warn : 0 }); voiceT -= dt; if (m.alive && voiceT <= 0) { if (hud.pull) { audio.say('Pull up'); voiceT = 2; } else if (hud.inc) { audio.say('Missile, missile'); voiceT = 2.6; } else if (m.hp < 25 && !m.said) { audio.say('Warning, damage critical'); m.said = 1; voiceT = 3; } } if (m.hp > 60) m.said = 0; }
  gfx.render(dt);
  if (!$('load').hidden) painted();
  if (state === 'play') { if (menuOpen) hud.c.clearRect(0, 0, 1e4, 1e4); else { if (!locked() && !pad.on) { hud.hint = 1; } else hud.hint = 0; hud.draw(dt, { aim, stick, pad: pad.on, assist: opt.ctl === 'assist' && !pad.on && !m.ctl.manualPitch, look: held('look'), t: T }); } boardT -= dt; if (boardT < 0) { boardT = .4; if (!$('board').hidden) board(); status(); } }
}
// Automatic quality: start high, step down only while it is slow, and undo any step that did not make frames arrive faster.
function adapt(ms) {
  if (!gfx.auto || document.hidden) return;
  if (ad.skip > 0) { ad.skip--; return; }
  // Ignore isolated upload hitches. Drop promptly under sustained load, try
  // one step up after a stable stretch at the display's usual 60 Hz cap.
  ad.fr.push(ms);
  if (ad.fr.length < 36) return;
  const s = ad.fr.sort((x, y) => x - y)[24]; ad.fr.length = 0;
  const down = s > 21;
  ad.stable = s < 18 ? ad.stable + 1 : 0;
  if (ad.wait > 0) ad.wait--;
  const i = down ? Math.min(STEPS.length - 1, ad.i + (s > 36 ? 2 : 1))
    : ad.stable >= 12 && !ad.wait ? Math.max(gfx.software ? 4 : 0, ad.i - 1) : ad.i;
  if (i === ad.i) return;
  ad.i = i; ad.stable = 0; ad.wait = down ? 45 : 12;
  const [q, k] = STEPS[i]; gfx.scale = k; ad.skip = 8;
  if (gfx.q !== q) { gfx.setQuality(q); terrain.detail(gfx.o.grid); }
}
function loop() {
  if (gfx.r.getContext().isContextLost()) return;
  requestAnimationFrame(loop);
  if (document.hidden) return;
  if (state === 'play') {
    padMenu();
    if (menuOpen && !net) return;
  }
  const n = performance.now(), dt = (n - last) / 1000;
  if (dt <= 0 || state === 'menu' && gfx.frame && !turn.on && dt < .031) return;
  last = n;
  // Batch shader builds in the same turn as the first draw. A quick launch
  // can otherwise dispose of the hangar sign while Chrome is linking it.
  if (!gfx.frame) gfx.r.compile(gfx.scene, gfx.camera);
  if (state === 'play') adapt(dt * 1000);
  window.fps = (window.fps || 60) * .95 + .05 / dt;
  frame(Math.min(dt, .1));
}
// Keep a background room in sync without retaining wrecks or replaying stale effects.
function clearEffects() {
  game.bodies.length = 0;
  fx.clear();
}
setInterval(() => {
  if (!document.hidden || state !== 'play' || !net) return;
  const n = performance.now();
  let dt = Math.min(1.2, (n - last) / 1000);
  last = n; keys.clear(); wind();
  while (dt > 0) { const s = Math.min(.1, dt); control(s); game.update(s); dt -= s; }
  clearEffects();
}, 100);

document.addEventListener('visibilitychange', () => {
  if (state === 'play') {
    if (document.hidden && !menuOpen && !Q.has('auto')) openMenu();
    if (net) {
      clearEffects();
      if (document.hidden) audio.quiet();
      else { gfx.reset(); audio.start(); }
    }
  }
  last = performance.now();
});
