import * as THREE from 'three';
import { buildWorld, groundAt } from './world.js';
import { Gfx, U } from './gfx.js';
import { makeTerrain } from './terrain.js';
import { Fx } from './fx.js';
import { makeJet } from './jet.js';
import { Game, WEAPONS } from './game.js';
import { JETS, TYPES } from './jets.js';
import { steer } from './flight.js';
import { Hud } from './hud.js';
import { audio } from './audio.js';
import { rtcNet, roomNet, localNet, makeCode } from './net.js';

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), cl = (x, a, b) => x < a ? a : x > b ? b : x;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('foxtwo.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('foxtwo.' + k, JSON.stringify(v)); } catch {} } };
const opt = Object.assign({ name: '', ctl: 'assist', sens: 1, invert: false, quality: 'auto', vol: .7, cam: 0, jet: 'raptor' }, store.get('opt', {})); if (!TYPES.includes(opt.jet)) opt.jet = 'raptor'; const saveOpt = () => store.set('opt', opt);
const inArtifact = !!window.claude?.use && !Q.has('rtc');

let gfx, fx, game, hud, terrain, demo, state = 'load', last = performance.now(), T = 40, camQ = new THREE.Quaternion(), look = new THREE.Vector2(), stick = new THREE.Vector2(), shake = 0, zoom = 0, frames = [], slow = 0, good = 0, tried = 0, cockpit, dead = null, net = null, scaleT = 0;
const keys = new Set(), mouse = { l: false, r: false }, V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), q = new THREE.Quaternion(), aim = V(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
const progress = (p, s) => { $('bar').style.width = Math.round(p * 100) + '%'; $('step').textContent = s; };

async function boot() {
  try {
    await document.fonts?.load('16px B612').catch(() => {}); await buildWorld(progress); progress(.96, 'Building the sky'); await new Promise(r => setTimeout(r, 20));
    gfx = new Gfx($('view')); setQuality(); terrain = makeTerrain(); gfx.scene.add(terrain); fx = new Fx(gfx.fx); game = new Game(gfx, fx, hooks); hud = new Hud($('hud'), gfx, game); showDemo(); cockpit = makeCockpit(); gfx.scene.add(cockpit);
    window.fox = { game, gfx, hud, opt, cam: () => camQ, fly: startWith, keys, stepFrames: n => { for (let i = 0; i < n; i++) frame(1 / 30); } };
    state = 'menu'; document.body.dataset.state = 'menu'; refreshMenu(); if (Q.has('auto')) startWith(Q.get('name') || 'Test', Q.get('net') ? localNet(Q.get('net')) : null); if (!Q.has('manual')) requestAnimationFrame(loop);
  } catch (e) { console.error(e); $('step').textContent = 'This game needs WebGL 2. Try the latest Chrome, Edge or Safari with hardware acceleration turned on.'; $('bar').style.width = '0'; }
}
function showDemo() { demo?.dispose(); demo = makeJet('#2f7fd0', gfx.fx, opt.jet); if (!demo.userData.type) demo.scale.setScalar(JETS[opt.jet].scale); gfx.scene.add(demo); }
function setQuality() { if (opt.quality === 'auto') { gfx.setQuality('medium'); gfx.auto = true; tried = good = 0; } else { gfx.setQuality(opt.quality); gfx.auto = false; } gfx.scale = 1; }
function makeCockpit() { // glare shield and canopy bow around the first-person view
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: .85, envMapIntensity: .6 }); const add = (geo, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const bow = add(new THREE.TorusGeometry(.62, .028, 8, 40, Math.PI), 0, -.16, -.78); bow.scale.set(.96, 1.05, 1); for (const k of [-1, 1]) { const l = add(new THREE.CylinderGeometry(.028, .034, .34, 8), k * .605, -.32, -.76); l.rotation.z = k * .06; } const sh = new THREE.CylinderGeometry(.55, .62, .55, 28, 1, false, 0, Math.PI); sh.rotateY(-Math.PI / 2); sh.rotateX(-Math.PI / 2); const s = add(sh, 0, -.70, -.98); s.scale.set(1.02, .56, 1); for (const k of [-1, 1]) { const r = add(new THREE.BoxGeometry(.06, .07, 1.7), k * .60, -.42, -.1); r.rotation.z = k * .3; const p = add(new THREE.BoxGeometry(.012, .22, .012), k * .15, -.26, -.86); p.rotation.z = k * .06; }
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(.3, .24), new THREE.MeshPhysicalMaterial({ color: 0x9fd8b8, transparent: true, opacity: .05, roughness: .05, metalness: 0 })); gl.position.set(0, -.2, -.86); gl.rotation.x = -.25; gl.renderOrder = 20; g.add(gl); g.visible = false; return g;
}
const hooks = {
  spawned(e) { eul.setFromQuaternion(e.fl.q); eul.z = 0; camQ.setFromEuler(eul); look.set(0, 0); stick.set(0, 0); dead = null; if (gfx) gfx.tempM.uniforms.uReset.value = 1; },
  hurt(d, s, k) { shake = Math.min(1.4, shake + d / 35); gfx.finalU.uHit.value = Math.min(1, gfx.finalU.uHit.value + d / 50); audio.burst('hurt'); }, hitmark(big) { hud.mark = big ? .5 : .14; hud.big = big; },
  kill(e, k) { hud.msg = `${e.name} is down`; hud.msgT = 3; hud.mark = .6; hud.big = true; if (k !== 'gun') audio.say('Splash one'); }, died(s, k) { dead = { by: s && s !== game.me ? s : null, p: game.me.fl.p.clone(), v: game.me.fl.v.clone().multiplyScalar(.4), t: 0 }; hud.msg = k === 'edge' ? 'You left the battle' : s && s !== game.me ? `${s.name} got you` : 'You crashed'; hud.msgT = 5; shake = 1.5; },
};
function startWith(name, n) { net = n; opt.name = name; saveOpt(); demo.visible = false; demo.anim({ pitch: 0, roll: 0, yaw: 0, ab: 0, thr: 0 }, 1); if (game.me) return; game.join(name, n, opt.jet); state = 'play'; document.body.dataset.state = 'play'; hideMenu(); }

// ---------- input
const lock = () => { try { const p = $('hud').requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { $('hud').requestPointerLock()?.catch?.(() => {}); } catch {} }); } catch { try { $('hud').requestPointerLock(); } catch {} } };
const locked = () => document.pointerLockElement === $('hud');
addEventListener('keydown', e => { if (e.target.matches?.('input,select')) return; if (state !== 'play') return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys.add(e.code); const m = game.me; if (menuOpen) { if (e.code === 'Escape' && !locked()) resume(); return; }
  if (!m.alive && /^Digit[1-9]$/.test(e.code)) { const k = TYPES[e.code[5] - 1]; if (k) { pickJet(k); audio.burst('click'); } return; }
  switch (e.code) { case 'Digit1': arm('IR'); break; case 'Digit2': arm('RDR'); break; case 'KeyF': swap(); break; case 'Digit3': case 'KeyX': flares(); break; case 'KeyT': case 'KeyR': game.cycle(m); audio.burst('click'); break; case 'KeyC': opt.cam = 1 - opt.cam; saveOpt(); gfx.tempM.uniforms.uReset.value = 1; break; case 'Space': fire(); break; case 'Escape': case 'KeyP': openMenu(); break; case 'Tab': $('board').hidden = false; board(); break; } });
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') $('board').hidden = true; if (e.code === 'KeyV') look.set(0, 0); }); addEventListener('blur', () => { keys.clear(); mouse.l = mouse.r = false; });
const arm = k => { if (!game.arm(game.me, k)) { hud.msg = `The ${game.me.fl.J.tag} carries no ${WEAPONS[k].kind.toLowerCase()} missiles`; hud.msgT = 2; } audio.burst('click'); }, swap = () => arm(game.me.wpn === 'IR' ? 'RDR' : 'IR');
const fire = () => { const m = game.me; if (!m?.alive) return; if (!game.launch(m)) audio.burst('click'); }, flares = () => { if (!game.popFlares(game.me)) audio.burst('click'); };
$('hud').addEventListener('mousedown', e => { if (state !== 'play' || menuOpen) return; if (!locked()) { lock(); audio.start(); return; } if (e.button === 0) mouse.l = true; if (e.button === 2) fire(); if (e.button === 1) { e.preventDefault(); game.cycle(game.me); } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; }); $('hud').addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (state !== 'play' || !locked()) return; const k = .0021 * opt.sens * (zoom > .5 ? .45 : 1), x = cl(e.movementX, -200, 200) * k, y = cl(e.movementY, -200, 200) * k * (opt.invert ? -1 : 1);
  if (keys.has('KeyV') || !game.me.alive) { look.x -= x; look.y = cl(look.y - y, -1.4, 1.4); } else if (opt.ctl === 'assist') { q.setFromEuler(eul.set(-y, -x, 0)); camQ.multiply(q).normalize(); } else { stick.x = stick.x + x * 1.5; stick.y -= y * 1.5; const l = stick.length(); if (l > 1) stick.divideScalar(l); } });
addEventListener('wheel', e => { if (state === 'play' && game.me) game.me.ctl.thr = cl(game.me.ctl.thr - Math.sign(e.deltaY) * .06, 0, 1); }, { passive: true });
document.addEventListener('pointerlockchange', () => { if (!locked() && state === 'play' && !menuOpen && !Q.has('auto')) openMenu(); });
let pad = {}; function gamepad(C) { const p = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected && p.mapping === 'standard'); if (!p) return false; const dz = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, B = i => p.buttons[i]?.pressed, E = (i, f) => { if (B(i) && !pad[i]) f(); pad[i] = B(i); }; const x = dz(p.axes[0]), y = dz(p.axes[1]); if (x || y || B(7) || B(6)) pad.on = true; if (!pad.on) return false; C.roll = x * Math.abs(x) ** .5; C.pitch = y * (opt.invert ? -1 : 1); C.yaw = (B(5) ? 1 : 0) - (B(4) ? 1 : 0); game.me.ctl.thr = cl(game.me.ctl.thr - dz(p.axes[3]) * .02, 0, 1); C.ab = B(10) || B(12); game.me.gun = B(7) || mouse.l; E(6, fire); E(1, flares); E(3, () => game.cycle(game.me)); E(2, swap); E(11, () => { opt.cam = 1 - opt.cam; }); return true; }
function control(dt) {
  const m = game.me, C = m.ctl, k = x => keys.has(x) ? 1 : 0; if (!m.alive) return; if (menuOpen && !Q.has('auto')) { m.gun = false; aim.copy(m.fl.v).setY(0).normalize(); if (m.fl.p.y < groundAt(m.fl.p.x, m.fl.p.z) + 700) aim.y = .4; steer(m.fl, aim.normalize(), C); return; }
  C.thr = cl(C.thr + (k('KeyW') - k('KeyS')) * dt * .9, 0, 1); C.ab = !!(k('ShiftLeft') || k('ShiftRight')); if (C.ab) C.thr = 1; m.gun = mouse.l || !!k('KeyG'); const kr = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft'), kp = k('ArrowDown') - k('ArrowUp'), ky = k('KeyE') - k('KeyQ');
  const pd = gamepad(C); if (!pd) { if (opt.ctl === 'assist') { aim.set(0, 0, -1).applyQuaternion(camQ); steer(m.fl, aim, C); if (kr) C.roll = kr; if (kp) C.pitch = kp > 0 ? 1 : -.6; if (ky) C.yaw = ky; if (kp || (kr && kp)) { eul.setFromQuaternion(m.fl.q); eul.z = 0; camQ.slerp(q.setFromEuler(eul), Math.min(1, dt * 4)); } }
    else { const s = v => v * (.35 + .65 * Math.abs(v)); C.roll = kr || s(stick.x); C.pitch = kp || s(stick.y); C.yaw = ky; if (C.pitch < 0) C.pitch *= .7; stick.multiplyScalar(Math.exp(-dt * .5)); } } else if (opt.ctl === 'assist') { eul.setFromQuaternion(m.fl.q); eul.z = 0; camQ.slerp(q.setFromEuler(eul), Math.min(1, dt * 6)); }
}

// ---------- camera
const cp = V(), cq = new THREE.Quaternion(), up = V();
function camera(dt) {
  const C = gfx.camera, m = game?.me; C.near = 1;
  if (!m) { // menu flypast
    const t = T * .05; demo.visible = true; a.set(3500 + Math.sin(t * .25) * 3500, 2500, 15000 - T * 22 % 9000); demo.position.copy(a); demo.rotation.set(.04, .12, Math.sin(t * 2.2) * .22); demo.anim({ pitch: .12, roll: Math.sin(t * 2.2) * .2, yaw: 0, ab: .75, thr: 1 }, dt); const an = 2.45 + Math.sin(t) * .75; C.position.set(a.x + Math.sin(an) * 17, a.y + 2.2 + Math.sin(t * .7) * 3.2, a.z + Math.cos(an) * 17); up.set(0, 1, 0); C.up.copy(up); C.lookAt(b.copy(a)); C.updateMatrixWorld(); if (innerWidth > 900) { C.rotateY(.24); } C.fov = 52; sun(a); return;
  }
  const f = m.fl; if (!m.alive && dead) { dead.t += dt; dead.p.addScaledVector(dead.v, dt); dead.v.multiplyScalar(1 - dt * .8); dead.p.y = Math.max(dead.p.y, groundAt(dead.p.x, dead.p.z) + 8); a.set(Math.sin(dead.t * .25 + 1) * 70, 22, Math.cos(dead.t * .25 + 1) * 70).add(dead.p); a.y = Math.max(a.y, groundAt(a.x, a.z) + 12); C.position.lerp(a, 1 - Math.exp(-dt * 2.5)); C.up.set(0, 1, 0); b.copy(dead.p); if (dead.t > 2 && dead.by?.alive) { b.copy(dead.by.fl.p); } q.copy(C.quaternion); C.lookAt(b); cq.copy(C.quaternion); C.quaternion.copy(q).slerp(cq, 1 - Math.exp(-dt * 4)); C.fov += (44 - C.fov) * Math.min(1, dt * 2); cockpit.visible = false; sun(C.position); return; }
  const inside = opt.cam === 1, back = keys.has('KeyB'), assist = opt.ctl === 'assist'; m.mesh.children[3].visible = !inside;
  if (assist) { // keep the horizon level except when looking nearly straight up or down
    a.set(1, 0, 0).applyQuaternion(camQ); b.set(0, 1, 0).applyQuaternion(camQ); c.set(0, 0, -1).applyQuaternion(camQ); const lv = Math.atan2(a.y, b.y); q.setFromAxisAngle(up.set(0, 0, 1), -lv * Math.min(1, dt * 3.2 * Math.max(0, 1 - Math.abs(c.y) * 1.02))); camQ.multiply(q).normalize(); cq.copy(inside ? q.copy(f.q).slerp(camQ, .55) : camQ); }
  else cq.copy(inside ? f.q : q.copy(C.userData.q || f.q).slerp(f.q, 1 - Math.exp(-dt * 7.5))); C.userData.q = (C.userData.q || new THREE.Quaternion()).copy(cq);
  if (look.lengthSq() > 0) { q.setFromEuler(eul.set(look.y, look.x, 0)); cq.multiply(q); } if (back) { q.setFromAxisAngle(up.set(0, 1, 0), Math.PI); cq.multiply(q); }
  zoom += ((keys.has('KeyZ') ? 1 : 0) - zoom) * Math.min(1, dt * 9); const V0 = f.v.length(); shake = Math.max(0, shake - dt * 1.7); const buf = cl((f.g - 6) / 3, 0, 1) * .14 + (m.firing ? .13 : 0) + f.stall * .5 + f.ab * .035 + cl((f.mach - .94) * 8, 0, 1) * cl((1.06 - f.mach) * 8, 0, 1) * .25, sh = (shake + buf) * .012, n = k => Math.sin(T * (61 + k * 17)) * .6 + Math.sin(T * (97 + k * 29)) * .4;
  if (inside) { C.near = .22; cp.set(0, 1.03, -5.0).applyQuaternion(f.q).add(f.p); C.position.copy(cp); cockpit.visible = true; cockpit.position.copy(cp); cockpit.quaternion.copy(f.q); }
  else { cockpit.visible = false; const d = 19.5 + f.ab * 3 + (V0 - 250) * .008; C.position.set(0, 4.3, d).applyQuaternion(cq).add(f.p); const g = groundAt(C.position.x, C.position.z) + 3; if (C.position.y < g) C.position.y = g; }
  C.quaternion.copy(cq); q.setFromEuler(eul.set(n(0) * sh, n(1) * sh, n(2) * sh * 1.4)); C.quaternion.multiply(q); if (!inside && !back && !look.lengthSq()) C.rotateX(-.05); const fv = (inside ? 74 : 64) + cl((V0 - 220) / 300, 0, 1) * 9 + f.ab * 5; C.fov += (THREE.MathUtils.lerp(fv, 24, zoom) - C.fov) * Math.min(1, dt * 8); sun(f.p);
}
function sun(p) { gfx.sun.target.position.copy(p); gfx.sun.position.copy(p).addScaledVector(U.uSun.value, 60); gfx.sun.target.updateMatrixWorld(); }

// ---------- frame
let gload = 0, voiceT = 0, boardT = 0;
function frame(dt) {
  T += dt; U.uTime.value = T; if (state === 'play') { control(dt); game.update(dt); } camera(dt); terrain.update(gfx.camera.position); if (state === 'play') game.draw(dt); else fx.update([]);
  const F = gfx.finalU, m = game.me; F.uHit.value *= Math.exp(-dt * 3); if (m) { const g = m.alive ? m.fl.g : 1; gload += ((g > 7.2 ? (g - 7.2) * .28 : 0) - gload) * Math.min(1, dt * (g > 7.2 ? .28 : 1.4)); F.uG.value = cl(gload * 1.25, 0, .8); F.uRed.value += ((g < -1.8 ? cl((-1.8 - g) * .5, 0, .7) : 0) - F.uRed.value) * Math.min(1, dt); F.uSpeed.value = m.alive ? cl((m.fl.v.length() - 330) / 200, 0, 1) * .7 + m.fl.ab * .1 : 0;
    let fly = 0, rate = 1; for (const e of game.jets.values()) if (e !== m && e.alive) { a.subVectors(e.fl.p, gfx.camera.position); const D = a.length(), r = b.subVectors(e.fl.v, m.fl.v).dot(a) / Math.max(1, D), g = 1.1 / (1 + (D / 130) ** 1.6); if (g > fly) { fly = g; rate = 340 / cl(340 + r, 90, 900); } }
    audio.engine({ thr: m.fl.eng, ab: m.fl.ab, speed: m.fl.v.length(), inside: opt.cam === 1, fly, flyRate: rate, gun: m.firing, dead: !m.alive || menuOpen && !net }); audio.tones({ seek: m.alive && !menuOpen ? m.lock.p : 0, locked: m.alive && m.lock.on && !menuOpen, warn: m.alive ? hud.warn : 0 }); voiceT -= dt; if (m.alive && voiceT <= 0) { if (hud.pull) { audio.say('Pull up'); voiceT = 2; } else if (hud.inc) { audio.say('Missile, missile'); voiceT = 2.6; } else if (m.hp < 30 && !m.said) { audio.say('Warning, damage critical'); m.said = 1; voiceT = 3; } } if (m.hp > 60) m.said = 0; }
  gfx.render(); if (state === 'play') { if (menuOpen) hud.c.clearRect(0, 0, 1e4, 1e4); else { if (!locked() && !pad.on) { hud.hint = 1; } else hud.hint = 0; hud.draw(dt, { aim, stick, assist: opt.ctl === 'assist' && !pad.on, look: keys.has('KeyV'), t: T }); } boardT -= dt; if (boardT < 0) { boardT = .4; if (!$('board').hidden) board(); status(); } }
}
function adapt(ms) { // keep the frame rate up by trading resolution, then effects
  if (!gfx.auto || document.hidden) return; frames.push(ms); if (frames.length < 45) return; const s = frames.sort((x, y) => x - y)[30]; frames = []; if (s > 21 && gfx.q === 'high') { gfx.setQuality('medium'); gfx.scale = 1; good = 0; } else if (s > 21 && gfx.scale > .62) gfx.scale = Math.max(.6, gfx.scale * (s > 32 ? .8 : .9)); else if (s > 21) { if (++slow > 1) { slow = 0; if (gfx.q === 'medium') { gfx.setQuality('low'); gfx.scale = .8; } } } else { slow = 0; if (s < 12.5 && gfx.scale < 1) gfx.scale = Math.min(1, gfx.scale * 1.06); if (gfx.q === 'medium' && gfx.scale === 1 && s < 18 && !tried && ++good > 4) { tried = 1; gfx.setQuality('high'); } }
}
function loop(t) { requestAnimationFrame(loop); const n = performance.now(), dt = (n - last) / 1000; last = n; if (dt > 0) { adapt(dt * 1000); window.fps = (window.fps || 60) * .95 + .05 / dt; frame(Math.min(dt, .1)); } }
setInterval(() => { if (document.hidden && state === 'play') { const n = performance.now(); let dt = Math.min(1.2, (n - last) / 1000); last = n; keys.clear(); mouse.l = false; while (dt > 0) { const s = Math.min(.1, dt); control(s); game.update(s); dt -= s; } } }, 100);

// ---------- menus
function pickJet(k) { opt.jet = k; saveOpt(); if (game.me) game.me.pick = k; else showDemo(); drawJets(); }
function drawJets() { // the chosen jet's strengths, under the row of jets
  const J = JETS[opt.jet], el = (t, c, s) => { const x = document.createElement(t); if (c) x.className = c; if (s !== undefined) x.textContent = s; return x; };
  if (!$('jets').children.length) for (const k of TYPES) { const l = el('label', 'jet'), r = el('input'); r.type = 'radio'; r.name = 'jet'; r.value = k; r.onchange = () => pickJet(k); l.append(r, el('b', '', JETS[k].tag), el('span', '', JETS[k].role)); $('jets').append(l); }
  for (const r of $('jets').querySelectorAll('input')) r.checked = r.value === opt.jet; $('jetnote').textContent = J.note;
  $('jetstats').replaceChildren(...['Speed', 'Turning', 'Toughness', 'Gun'].flatMap((n, i) => { const m = el('dd'), b = el('i'); b.style.width = J.bars[i] * 10 + '%'; m.append(b); m.setAttribute('aria-label', `${J.bars[i]} out of 10`); return [el('dt', '', n), m]; }));
  const kt = v => Math.round(v * 1.944 / 10) * 10; $('jetload').textContent = `Carries ${J.load.IR} heat seekers, ${J.load.RDR || 'no'} radar missile${J.load.RDR === 1 ? '' : 's'} and ${J.flares} flares. Turns hardest at ${kt(J.corner[0])} to ${kt(J.corner[1])} knots.`; $('jetswap').hidden = !game.me || game.me.type === opt.jet && game.me.alive;
}
let menuOpen = true, code = '';
function hideMenu() { menuOpen = false; $('menu').hidden = true; document.activeElement?.blur(); }
function openMenu() { menuOpen = true; keys.clear(); mouse.l = false; $('menu').hidden = false; if (locked()) document.exitPointerLock(); refreshMenu(); }
function resume() { hideMenu(); audio.start(); lock(); }
function board() { const t = $('rows'); t.replaceChildren(...[...game.jets.values()].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths).map(e => { const r = document.createElement('tr'); if (e === game.me) r.className = 'me'; for (const v of [e.name + (e.bot ? ' (AI)' : ''), e.fl.J.tag, game.cfg.mode === 'ffa' ? '' : e.team === 'A' ? 'Blue' : 'Red', e.kills, e.deaths]) { const d = document.createElement('td'); d.textContent = v; r.append(d); } return r; })); }
function status() { const n = 1 + game.peers.size; $('net').textContent = !net ? '' : net.status === 'online' ? (n > 1 ? `${n} pilots online` : net.kind === 'rtc' ? `Room ${net.code}: waiting for friends` : 'Waiting for friends') : net.note || 'Connecting'; }
const link = () => { const u = new URL(location.href); u.hash = net?.code || code; return u.href; };
function refreshMenu() {
  const play = state === 'play'; $('lobby').hidden = play; $('ingame').hidden = !play; $('match').hidden = play && !game.isLeader; $('matchnote').hidden = !(play && !game.isLeader); $('rtc').hidden = inArtifact; $('roomplay').hidden = !inArtifact; $('invite').hidden = !(play && net?.kind === 'rtc'); if (play && net?.code) $('code2').textContent = net.code;
  drawJets(); $('name').value = opt.name; for (const k of ['ctl', 'quality']) $(k).value = opt[k]; $('sens').value = opt.sens; $('vol').value = opt.vol; $('invert').checked = opt.invert; for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).value = game.cfg[k]; const h = location.hash.slice(1).toUpperCase(); if (/^[A-Z]{5}$/.test(h)) { $('code').value = h; $('join').textContent = 'Join ' + h; }
}
const nm = () => ($('name').value.trim() || 'Pilot ' + (Math.random() * 90 + 10 | 0)).slice(0, 16), go = n => { audio.start(); startWith(nm(), n); lock(); };
$('solo').onclick = $('solo2').onclick = () => go(null); $('create').onclick = () => { code = makeCode(); try { history.replaceState(null, '', '#' + code); } catch {} go(rtcNet(code)); setTimeout(() => { hud.msg = `Room ${code}. Press Esc to copy the invite link`; hud.msgT = 7; }, 400); };
$('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{5}$/.test(c)) { $('code').focus(); $('code').setCustomValidity('Room codes are 5 letters'); $('code').reportValidity(); return; } try { history.replaceState(null, '', '#' + c); } catch {} go(rtcNet(c)); }; $('code').oninput = () => { $('code').setCustomValidity(''); $('join').textContent = 'Join'; };
let roomP = null; $('fly').onclick = async () => { roomP ||= roomNet(); audio.start(); lock(); $('fly').disabled = true; $('fly').textContent = 'Connecting'; const n = await roomP.catch(() => null); $('fly').disabled = false; $('fly').textContent = 'Fly'; startWith(nm(), n); if (!n) { hud.msg = 'Live play is unavailable here, flying against AI'; hud.msgT = 6; } };
$('resume').onclick = resume; $('copy').onclick = async () => { const u = link(); try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = u; } setTimeout(() => $('copy').textContent = 'Copy invite link', 4000); };
$('leave').onclick = () => { net?.close(); try { history.replaceState(null, '', location.pathname + location.search); } catch {} location.reload(); };
$('name').onchange = () => { opt.name = nm(); saveOpt(); if (game.me) game.me.name = opt.name; }; for (const k of ['ctl', 'quality']) $(k).onchange = () => { opt[k] = $(k).value; saveOpt(); if (k === 'quality') setQuality(); if (k === 'ctl' && game.me) { stick.set(0, 0); hooks.spawned(game.me); } }; $('sens').oninput = () => { opt.sens = +$('sens').value; saveOpt(); }; $('vol').oninput = () => { opt.vol = +$('vol').value; audio.volume(opt.vol); saveOpt(); }; $('invert').onchange = () => { opt.invert = $('invert').checked; saveOpt(); }; audio.volume(opt.vol);
for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).onchange = () => { const x = { [k]: k === 'mode' ? $(k).value : +$(k).value }; if (game.me) game.setCfg(x); else Object.assign(game.cfg, x); };
boot();
