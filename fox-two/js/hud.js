// Head-up display drawn on a 2D canvas over the world.
import * as THREE from 'three';
import { groundAt } from './world.js';
import { WEAPONS, CARRIER, LOWALT, MODES, GATES } from './game.js';
import { JETS, TYPES } from './jets.js';
import { label, first } from './binds.js';
const v = new THREE.Vector3(), w = new THREE.Vector3(), f = new THREE.Vector3(), format = new Intl.NumberFormat('en-US').format, G = '#8dffb0', RED = '#ff6b57', AMB = '#ffc44d', BLU = '#7cc4ff';
const cl = (x, a, b) => x < a ? a : x > b ? b : x;
const cause = k => WEAPONS[k]?.name || ({ gun: 'Cannon', crash: 'Impact', edge: 'Out of bounds', ram: 'Collision' })[k] || 'Combat';
const GOLD = '#ffcd68', ICE = '#92eaff', CORAL = '#ff9678';
const padKeys = { gun: 'B', ir: 'A', rdr: '→', flares: '←' };
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const distance = d => d < 1000 ? Math.ceil(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km';
export class Hud {
  constructor(cv, gfx, game) { this.cv = cv; this.c = cv.getContext('2d'); this.gfx = gfx; this.g = game; this.resetCombat(); }
  resetCombat() {
    this.ranks = [];
    this.mark = this.msgT = this.streak = this.warn = this.inc = 0;
    this.pull = this.big = false; this.msg = ''; this.banner = null;
  }
  confirm(e, k) {
    if (!this.g.me.alive) return;
    this.streak++;
    this.mark = .48; this.big = true;
    const title = this.streak > 1 ? `AIR KILL   /   ${this.streak} STREAK` : 'AIR KILL';
    this.banner = { t: this.g.t, title, detail: `${e.name}   /   ${e.fl.J.tag}   /   ${cause(k)}` };
  }
  down(s, k) {
    const by = s && s !== this.g.me;
    this.ranks = [];
    this.mark = this.msgT = 0;
    const title = k === 'edge' ? 'OUT OF BOUNDS' : k === 'crash' ? 'CRASHED' : k === 'ram' ? 'COLLISION' : 'SHOT DOWN';
    const detail = by ? `${s.name}   /   ${s.fl.J.tag}   /   ${cause(k)}` : this.g.me.fl.J.name;
    this.banner = { t: this.g.t, title, detail, down: true };
  }
  combatBanner(cx, H) {
    const b = this.banner;
    if (!b) return;
    const t = this.g.t - b.t, fade = b.down ? 1 : cl((2.35 - t) * 3, 0, 1);
    if (!fade) return;
    const c = this.c, accent = b.down ? CORAL : GOLD, enter = 1 - Math.pow(1 - cl(t / .19, 0, 1), 3);
    c.save(); c.globalAlpha = fade * (.5 + .5 * enter);
    c.translate(cx, (b.down ? H * .235 : H * .84) + (1 - enter) * 12);
    const scale = Math.min(1, (this.W - 28) / 370, H / 600, b.down ? 1 : Math.max(.65, (this.W - 550) / 365));
    c.scale(scale, scale);
    const grad = c.createLinearGradient(-184, 0, 184, 0);
    for (const [x, a] of [[0,0],[.19,.76],[.5,.92],[.81,.76],[1,0]]) grad.addColorStop(x, `rgba(4,17,29,${a})`);
    c.fillStyle = grad; c.fillRect(-184, -33, 368, 66);
    c.fillStyle = accent;
    c.font = '700 25px "Saira Condensed", "Arial Narrow", sans-serif';
    c.textAlign = 'center'; c.fillText(b.title, 0, -3, 205);
    const len = Math.min(105, c.measureText(b.title).width * .5) + 14;
    for (const s of [-1, 1]) {
      c.save(); c.scale(s, b.down ? -1 : 1); c.translate(len + (1 - enter) * 21, b.down ? 12 : -12);
      c.beginPath(); c.moveTo(0, 4); c.lineTo(10, -4); c.lineTo(42, -4); c.lineTo(10, 0); c.fill();
      c.fillRect(10, 3, 16, 2); c.restore();
    }
    c.font = 'bold 14px B612, "Segoe UI", sans-serif';
    c.fillStyle = '#fff'; c.fillText(b.detail, 0, 19, 292);
    c.fillStyle = accent;
    const bar = 108 * enter * (b.down ? cl(this.g.me.respawn / 5, 0, 1) : 1);
    c.fillRect(-bar, -33, 2 * bar, 2); c.restore();
  }
  respawn(cx, H, me) {
    this.combatBanner(cx, H);
    const c = this.c, y = H - Math.min(93, H * .18), gap = Math.min(154, this.W / (TYPES.length + .4));
    this.text(`Back in the air in ${Math.ceil(me.respawn)}`, cx, y - 10, 18, 'center', '#fff', 'bold');
    TYPES.forEach((k, i) => {
      const on = me.pick === k, x = cx + (i - (TYPES.length - 1) / 2) * gap;
      c.fillStyle = on ? 'rgba(7,32,50,.95)' : 'rgba(4,15,28,.66)';
      c.fillRect(x - gap * .5 + 2, y + 6, gap - 4, 51);
      if (on) { c.fillStyle = ICE; c.fillRect(x - gap * .5 + 2, y + 6, gap - 4, 3); }
      this.text(`${i + 1}  ${JETS[k].tag}`, x, y + 29, gap < 100 ? 13 : 17, 'center', on ? ICE : '#fff', 'bold');
      if (on || gap > 124) this.text(on ? 'SELECTED' : JETS[k].role, x, y + 47, 10, 'center', on ? ICE : '#d4e0e9');
    });
  }
  P(p) {
    const C = this.gfx.camera;
    v.copy(p).applyMatrix4(C.matrixWorldInverse);
    const front = v.z < 0, dx = v.x, dy = -v.y;
    v.applyMatrix4(C.projectionMatrix);
    const ok = front && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
    return { x: (v.x + 1) * this.W / 2, y: (1 - v.y) * this.H / 2, ok, front, angle: ok ? 0 : Math.atan2(dy, dx) };
  }
  cue(me, target, D, pad) {
    const L = me.lock, k = me.wpn, gun = k === 'GUN';
    if (L.on) return 'LOCKED · ' + (pad ? 'Tap RT' : first('fire') || 'Fire');
    if (!gun && me.ammo[k]) {
      if (L.reason === 'Too low') return 'Target below 100 ft';
      if (L.reason === 'Protected') return 'Target protected';
      if (L.reason === 'Flares') return 'Target flaring';
      if (L.reason === 'Range') return 'Close to ' + distance(this.g.range(me, target, k));
      return L.reason || `Tracking ${Math.floor(L.p * 100)}%`;
    }
    if (target.prot > 0) return 'Protected';
    const hint = (id, name) => {
      const key = pad ? padKeys[id] : first(id);
      return key ? `[${key}] ${name}` : name;
    };
    if (D < 1800) return gun ? L.reason : hint('gun', 'Cannon');
    const ir = me.ammo.IR && (!me.ammo.RDR || D <= this.g.range(me, target, 'IR'));
    if (!ir && !me.ammo.RDR) return gun ? '' : `Reloading ${Math.ceil(me.rel[k])}s`;
    const range = this.g.range(me, target, ir ? 'IR' : 'RDR');
    return hint(ir ? 'ir' : 'rdr', ir ? 'Heat seeker' : 'Radar') + (D > range ? ' at ' + distance(range) : '');
  }
  text(s, x, y, size = 14, al = 'left', col = G, wt = '') { const c = this.c; c.font = `${wt} ${size}px B612, "Segoe UI", sans-serif`; c.textAlign = al; c.shadowBlur = 0; c.lineJoin = 'round'; const lw = c.lineWidth, ss = c.strokeStyle; c.lineWidth = 3; c.strokeStyle = 'rgba(2,14,22,.62)'; c.strokeText(s, x, y); c.lineWidth = lw; c.strokeStyle = ss; c.fillStyle = col; c.fillText(s, x, y); }
  line(...p) { const c = this.c, l = c.lineWidth, s = c.strokeStyle; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.lineWidth = l + 2; c.strokeStyle = 'rgba(2,14,22,.32)'; c.stroke(); c.lineWidth = l; c.strokeStyle = s; c.stroke(); }
  arrow(x, y, a, s) { const c = this.c; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * .7, s * .7); c.lineTo(-s * .3, 0); c.lineTo(-s * .7, -s * .7); c.fill(); c.restore(); }
  draw(dt, o) { // o: {aim, assist, zoom, inside, t}
    const dpr = Math.min(2, devicePixelRatio || 1), W = this.W = innerWidth, H = this.H = innerHeight, cv = this.cv, c = this.c, g = this.g, me = g.me; const width = Math.round(W * dpr), height = Math.round(H * dpr);
    if (cv.width !== width || cv.height !== height) { cv.width = width; cv.height = height; } c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!me) return;
    const cx = W / 2, cy = H / 2, F = me.fl, alive = me.alive, blink = o.t % .5 < .3; c.lineWidth = 1.6; c.lineCap = 'round'; c.lineJoin = 'round';
    if (!g.run) { this.feed(W); this.score(); }
    if (g.cfg.over) { this.warn = this.inc = 0; this.pull = false; this.over(cx, cy); return; }
    if (!alive) { this.respawn(cx, H, me); return; }
    const spd = F.v.length(), kt = Math.round(F.ias * 1.944), alt = F.p.y, agl = alt - groundAt(F.p.x, F.p.z), nose = this.P(v.set(0, 0, -1).applyQuaternion(F.q).multiplyScalar(4000).add(F.p)), vel = this.P(w.copy(F.v).normalize().multiplyScalar(4000).add(F.p)), px = H / (2 * Math.tan(this.gfx.camera.fov * Math.PI / 360));
    c.strokeStyle = G; c.fillStyle = G; 
    // pitch ladder around the flight path
    if (vel.front) { const pit = Math.asin(cl(F.v.y / spd, -1, 1)) * 57.3; const hr = -Math.atan2(w.set(1, 0, 0).applyQuaternion(this.gfx.camera.quaternion).y, w.set(0, 1, 0).applyQuaternion(this.gfx.camera.quaternion).y); c.save(); c.translate(vel.x, vel.y); c.rotate(hr); c.globalAlpha = .55; for (let k = -90; k <= 90; k += 10) { const y = (pit - k) * px / 57.3; if (Math.abs(y) > H * .21) continue; const L = k === 0 ? 150 : 74; if (k < 0) c.setLineDash([7, 6]); this.line(-L, y, -34, y); this.line(34, y, L, y); c.setLineDash([]); if (k) this.text(Math.abs(k), L + 8, y + 4, 11); } c.restore();
      c.beginPath(); c.arc(vel.x, vel.y, 7, 0, 7); c.stroke(); this.line(vel.x - 17, vel.y, vel.x - 7, vel.y); this.line(vel.x + 7, vel.y, vel.x + 17, vel.y); this.line(vel.x, vel.y - 7, vel.x, vel.y - 14); }
    if (nose.front) { c.globalAlpha = .95; c.lineWidth = 2; this.line(nose.x - 13, nose.y, nose.x - 5, nose.y); this.line(nose.x + 5, nose.y, nose.x + 13, nose.y); this.line(nose.x, nose.y + 5, nose.x, nose.y + 12); this.line(nose.x, nose.y - 12, nose.x, nose.y - 5); c.lineWidth = 1.6; }
    if (o.assist && !o.look) { const a = this.P(w.copy(o.aim).multiplyScalar(4000).add(F.p)); if (a.front) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(a.x, a.y, 15, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(a.x, a.y, 1.6, 0, 7); c.fill(); } }
    else if (!o.assist) { c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(cx, cy, 90, 0, 7); c.stroke(); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(cx + o.stick.x * 90, cy - o.stick.y * 90, 4, 0, 7); c.fill(); }
    // tapes
    c.strokeStyle = G; const bx = cx - Math.min(330, W * .29), rx = cx + Math.min(330, W * .29); this.gauge(bx, cy, F.ias, kt, F.J.corner); this.text(`M ${F.mach.toFixed(2)}`, bx - 8, cy + 34, 12, 'right'); this.text(`${F.g.toFixed(1)} g`, bx - 8, cy + 55, 15, 'right', F.g > F.J.g - 1.5 ? AMB : G); c.strokeStyle = G; c.strokeRect(rx, cy - 15, 86, 30); this.text(format(Math.round(alt * 3.281)), rx + 78, cy + 6, 17, 'right'); this.text('ALT FT', rx, cy - 22, 11); const vs = Math.round(F.v.y * 196.85 / 100) * 100; this.text(`${vs > 0 ? '+' : ''}${format(vs)} ft/min`, rx, cy + 34, 12); if (agl < 460) this.text(`${Math.round(agl * 3.281)} above ground`, rx, cy + 54, 12, 'left', agl < 150 ? AMB : G); if (me.hid) this.text('In cloud', rx, cy + 74, 13, 'left', BLU, 'bold'); else if (agl < LOWALT) this.text('Below radar', rx, cy + 74, 13, 'left', BLU, 'bold');
    const hd = (Math.atan2(F.v.x, -F.v.z) * 57.3 + 360) % 360; c.save(); c.beginPath(); c.rect(cx - 170, 14, 340, 40); c.clip(); for (let k = -8; k <= 8; k++) { const h = Math.round(hd / 5) * 5 + k * 5, x = cx + (h - hd) * 4.2; if (Math.abs(x - cx) > 172) continue; const n = ((h % 360) + 360) % 360; this.line(x, 46, x, n % 15 ? 50 : 54); if (n % 15 === 0) this.text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] || String(n).padStart(3, '0'), x, 38, 12, 'center'); } c.restore(); c.fillStyle = G; c.beginPath(); c.moveTo(cx, 58); c.lineTo(cx - 6, 66); c.lineTo(cx + 6, 66); c.fill();
    // other aircraft
    const L = me.lock, tg = L.tgt && g.jets.get(L.tgt), ring = Math.min(W, H) * .33;
    const seeker = WEAPONS[me.wpn], active = tg && this.P(tg.fl.p);
    if (!g.run && seeker && me.ammo[me.wpn] && nose.front && !o.look) {
      // Four short arcs mark the usable seeker cone without obscuring the flight path.
      c.save(); c.strokeStyle = L.on ? GOLD : '#fff'; c.globalAlpha = L.p ? .78 : .46; c.lineWidth = 2;
      const radius = px * Math.tan(seeker.cone);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * (.25 + i * .5);
        c.beginPath(); c.arc(nose.x, nose.y, radius, a - .16, a + .16); c.stroke();
      }
      c.restore();
    }
    for (const e of g.jets.values()) if (e !== me && e.alive) {
      const D = e.fl.p.distanceTo(F.p), foe = g.hostile(me, e);
      if (D > 24000 || (foe && e.hid && D > 250)) continue;
      const col = foe ? RED : BLU, cur = e === tg, s = cur ? active : this.P(e.fl.p);
      if (s.ok) {
        c.strokeStyle = c.fillStyle = col;
        const b = cl(px * 17 / D, 11, 90), k = b + 4;
        if (cur) {
          c.lineWidth = 2;
          for (const [i, j] of corners) this.line(s.x + i * k, s.y + j * k * .5, s.x + i * k, s.y + j * k, s.x + i * k * .5, s.y + j * k);
          if (L.p > 0) {
            const r = L.on ? k * 1.02 : k * (2.6 - 1.5 * L.p);
            c.strokeStyle = L.on ? RED : AMB; c.lineWidth = L.on ? 3 : 2;
            c.save(); c.translate(s.x, s.y); c.rotate(L.on ? Math.PI / 4 : L.p * 1.2);
            c.strokeRect(-r * .72, -r * .72, r * 1.44, r * 1.44); c.restore();
          }
          c.lineWidth = 1.6;
          const cue = this.cue(me, e, D, o.pad);
          if (cue) this.text(cue, s.x, s.y - k - 36, 14, 'center', L.on ? GOLD : '#fff', 'bold');
          const cv = -w.subVectors(e.fl.p, F.p).normalize().dot(v.subVectors(e.fl.v, F.v));
          this.text(distance(D), s.x, s.y + k + 16, 12, 'center', col);
          this.text(`${cv > 0 ? 'closing' : 'opening'} ${Math.abs(Math.round(cv * 1.944))} kt`, s.x, s.y + k + 31, 11, 'center', col);
          c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(s.x - 22, s.y - k - 9, 44, 4);
          c.fillStyle = col; c.fillRect(s.x - 22, s.y - k - 9, .44 * cl(e.hp, 0, 100), 4);
        } else {
          c.globalAlpha = D > 9000 ? .6 : .95;
          if (foe) this.arrow(s.x, s.y - 7 - b * .4, Math.PI / 2, 7);
          else c.strokeRect(s.x - 5, s.y - 11 - b * .4, 10, 6);
          c.globalAlpha = 1;
        }
        if (cur || D < 9000 && !(active?.ok && Math.abs(active.x - s.x) < 135 && Math.abs(active.y - s.y) < 68))
          this.text(`${foe ? '' : 'ALLY  '}${e.name}  ${e.fl.J.tag}`, s.x, s.y - b - 19, 12, 'center', col);
      } else if (cur || (foe && D < 5000)) {
        const a = s.angle;
        c.fillStyle = col; c.globalAlpha = cur ? 1 : .5;
        this.arrow(cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, a, cur ? 13 : 9);
        c.globalAlpha = 1;
        if (cur) this.text(distance(D), cx + Math.cos(a) * (ring + 32), cy + Math.sin(a) * (ring + 32) + 4, 12, 'center', col);
      }
      if (!seeker && cur && D < 1800 && nose.front && e.prot <= 0 && !L.reason) this.lead(F, e, s, nose, D, px);
    }
    // incoming threats
    let inc = 0, near = 1e9; for (const m of g.missiles.values()) if (!m.decoy && m.tgt === me.id) { inc++; const D = m.p.distanceTo(F.p); near = Math.min(near, D); const s = this.P(m.p); c.fillStyle = c.strokeStyle = RED; if (s.ok) { c.lineWidth = 2; const r = 9 + 3 * Math.sin(o.t * 22); this.line(s.x, s.y - r, s.x + r, s.y, s.x, s.y + r, s.x - r, s.y, s.x, s.y - r); this.text(`${(D / 1000).toFixed(1)}`, s.x + 15, s.y + 4, 12, 'left', RED); c.lineWidth = 1.6; } else { const a = s.angle; this.arrow(cx + Math.cos(a) * ring * .8, cy + Math.sin(a) * ring * .8, a, 17); } }
    let locked = false, held = false, aimed = null; for (const e of g.jets.values()) if (e.alive && e !== me && g.hostile(me, e)) { if (e.mine ? e.lock.tgt === me.id && e.lock.p > .15 : e.lk === me.id) { locked = true; if (e.mine ? e.lock.on : e.lkOn) held = true; } w.subVectors(F.p, e.fl.p); const D = w.length(); if (D < 1400 && w.dot(f.set(0, 0, -1).applyQuaternion(e.fl.q)) > D * .992) aimed = e; } this.warn = inc ? 2 : locked ? 1 : 0; this.inc = inc;
    c.shadowBlur = 0; const wy = H * .27; let line = 0; const W1 = (s, col, sz = 22) => { this.text(s, cx, wy + line * 28, sz, 'center', col, 'bold'); line++; };
    if (inc) { W1(`INCOMING   ${distance(near)}`, blink ? RED : '#fff', 24); if (me.jam > 0) W1('Flares out', BLU, 15); else if (me.flare >= 1) W1(`Drop flares · ${o.pad ? 'D-pad left' : label('flares')}`, '#fff', 15); else W1('No flares, break hard or find cover', '#fff', 15); } else if (held) W1('ENEMY LOCK', RED, 24); else if (locked) W1('ENEMY TRACKING', AMB, 22); if (aimed && !inc) W1(`${aimed.name} is aiming at you`, AMB, 15);
    if (me.stun > 0 && blink) W1('SYSTEMS HIT', RED, 20);
    // Look along the actual flight path so level flight into a ridge also triggers a warning.
    this.pull = false;
    for (let i = 1; i <= 8; i++) {
      w.copy(F.p).addScaledVector(F.v, i * .45);
      if (w.y < groundAt(w.x, w.z) + 2.5) { this.pull = true; break; }
    }
    if (this.pull) W1('PULL UP', blink ? RED : '#fff', 28); if (F.stall > .5) W1('STALL   /   Ease off and add power', AMB, 17); else if (F.ias < F.J.corner[0] * .8 && !me.ctl.vec && !this.pull) W1('LOW SPEED', AMB, 16); if (me.out) W1(`Turn back · ${Math.ceil(14 - me.out)}s left`, AMB, 20); if (!g.run && me.sup) W1('Repairing and rearming', BLU, 16); if (!g.run && me.prot > 0) this.text(`Protected · ${Math.ceil(me.prot)}s`, cx, H * .80, 14, 'center', BLU);
    this.combatBanner(cx, H);
    if (this.msgT > 0) { this.msgT -= dt; c.globalAlpha = cl(this.msgT, 0, 1); this.text(this.msg, cx, H * .70, 21, 'center', '#fff', 'bold'); c.globalAlpha = 1; } this.mark -= dt; if (this.mark > 0) { const kill = this.banner && g.t - this.banner.t < .48; c.strokeStyle = kill ? GOLD : this.big ? RED : '#fff'; c.lineWidth = kill ? 3.4 : 2.4; const r = kill ? 14 + this.mark * 27 : this.big ? 16 : 10, x = nose.front ? nose.x : cx, y = nose.front ? nose.y : cy; for (const [i, j] of corners) this.line(x + i * r, y + j * r, x + i * (r + 8), y + j * (r + 8)); c.lineWidth = 1.6; }
    if (this.hint) this.text('Click to take the controls', cx, H * .62, 20, 'center', '#fff', 'bold'); if (g.run) return this.course(cx, H, F.p, o.pad);
    this.stores(W, H, me, blink, o.pad); if (o.pad) this.text('Start  Menu', 204, H - 10, 12, 'left', '#cfe3da'); else if (first('binds')) this.text(`${first('binds')}  Keybinds`, 204, H - 10, 12, 'left', '#cfe3da'); this.radar(me, tg);
  }
  course(cx, H, p, pad) {
    const { run: r, t } = this.g, c = this.c, count = GATES.length;
    const elapsed = r.time || t - r.start + r.missed * 5;
    this.text(`FJORD RUN   /   ${r.i - r.missed} of ${count} clear`, 22, 32, 14, 'left', ICE, 'bold');
    this.text(elapsed.toFixed(2) + ' s', 22, 62, 23, 'left', '#fff', 'bold');
    if (r.best) this.text('Clean best   ' + r.best.toFixed(2) + ' s', 22, 84, 14, 'left', '#fff');
    this.text(`${pad ? 'A / ×' : first('retry') || 'Esc'}   Retry`, this.W - 22, H - 24, 14, 'right', '#fff');
    if (r.time) {
      this.text(r.record ? 'PERSONAL BEST' : 'RUN COMPLETE', cx, H * .75, 24, 'center', GOLD, 'bold');
      this.text(`${r.time.toFixed(2)} s   /   ${r.missed ? '+' + 5 * r.missed + ' s in penalties' : 'Clean run'}`, cx, H * .75 + 25, 16, 'center', '#fff');
      if (r.missed) this.text('Clear all eight for a personal best', cx, H * .75 + 48, 14, 'center', '#fff');
      return;
    }
    // Project both ends of each gate so a roll or cockpit switch keeps it in the same place.
    for (let i = Math.min(count - 1, r.i + 1); i >= r.i; i--) {
      const { x, z, half, top } = GATES[i], near = i === r.i;
      const q = this.P(w.set(x, top * .5, z));
      if (!q.ok && near) {
        c.fillStyle = GOLD;
        this.arrow(cx + Math.cos(q.angle) * cx * .7, H * (.5 + Math.sin(q.angle) * .33), q.angle, 14);
      }
      if (!q.front) continue;
      const a = this.P(w.set(x - half, 1, z)), b = this.P(w.set(x - half, top, z));
      const d = this.P(w.set(x + half, 1, z)), e = this.P(w.set(x + half, top, z));
      if (a.front && b.front && d.front && e.front) {
        c.save(); c.strokeStyle = near ? GOLD : '#fff'; c.lineWidth = near ? 3 : 1.5;
        if (!near) { c.setLineDash([6, 5]); c.globalAlpha = .75; }
        this.line(a.x, a.y, b.x, b.y, e.x, e.y, d.x, d.y);
        c.restore();
      }
      if (near && q.ok) this.text(`Gate ${i + 1}   /   ${distance(Math.hypot(x - p.x, z - p.z))}`, q.x, Math.max(86, q.y - 45), 15, 'center', GOLD, 'bold');
    }
    const recent = t - r.last < 1.6;
    const steer = pad ? 'Left stick' : [first('yawL'), first('yawR')].filter(Boolean).join(' / ');
    const tip = !r.i && steer ? steer + ' to steer   ·   Stay below 300 ft' : 'Fly through each gate below 300 ft';
    const note = recent ? r.pass ? 'GATE CLEAR' : 'MISSED   +5 s' : tip;
    this.text(note, cx, H * .86, recent ? 21 : 16, 'center', recent ? r.pass ? ICE : CORAL : '#fff', 'bold');
  }
  lead(F, e, s, nose, D, px) {
    // Bullets inherit aircraft speed, then lose both that speed and muzzle speed to drag.
    const c = this.c, offset = f.set(...F.J.muzzle).applyQuaternion(F.q);
    let t = D / 1030;
    for (let i = 0; i < 3; i++) {
      const drag = Math.exp(-.16 * t), travel = (1 - drag) / .16;
      w.subVectors(e.fl.p, F.p).sub(offset).addScaledVector(e.fl.v, t).addScaledVector(F.v, -travel).addScaledVector(e.acc, .5 * t * t);
      w.y += 9.81 * (t - travel) / .16;
      // Newton step on remaining distance, including target motion along the shot.
      v.copy(e.fl.v).addScaledVector(e.acc, t).addScaledVector(F.v, -drag);
      v.y += 9.81 * travel;
      const d = w.length();
      t += (d - 1030 * travel) / (1030 * drag - w.dot(v) / d);
      if (!(t > 0 && t < 1.75)) return;
    }
    // Correct for the 700 m cannon convergence, then project on the same plane as the crosshair.
    const p = this.P(w.setLength(700).add(offset).setLength(4000).add(F.p));
    if (!p.ok) return;
    const hot = Math.hypot(p.x - nose.x, p.y - nose.y) < cl(px * 4 / D, 3, 14);
    c.strokeStyle = hot ? RED : AMB; c.lineWidth = hot ? 3 : 2;
    c.beginPath(); c.arc(p.x, p.y, 13, 0, 7); c.stroke();
    c.beginPath(); c.arc(p.x, p.y, 18, -Math.PI / 2, -Math.PI / 2 + 6.283 * (1 - D / 1800)); c.stroke();
    c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(p.x, p.y, hot ? 4 : 2, 0, 7); c.fill(); c.lineWidth = 1.6;
    if (s.ok) { c.globalAlpha = .4; this.line(s.x, s.y, p.x, p.y); c.globalAlpha = 1; }
  }
  gauge(x, cy, spd, kt, CORNER) { // speed tape with the best-turn band marked
    const c = this.c, top = cy - 96, h = 192, X = s => top + h - cl((s - 60) / 380, 0, 1) * h; c.fillStyle = 'rgba(141,255,176,.32)'; c.fillRect(x + 6, X(CORNER[1]), 7, X(CORNER[0]) - X(CORNER[1])); c.globalAlpha = .7; this.line(x + 4, top, x + 4, top + h); c.globalAlpha = 1; const inb = spd > CORNER[0] && spd < CORNER[1], y = X(spd); c.strokeStyle = inb ? '#fff' : G; c.strokeRect(x - 84, cy - 15, 78, 30); this.text(kt, x - 14, cy + 6, 17, 'right', inb ? '#fff' : G); this.text('KNOTS', x - 84, cy - 22, 11); c.fillStyle = inb ? '#fff' : G; c.beginPath(); c.moveTo(x + 5, y); c.lineTo(x + 17, y - 6); c.lineTo(x + 17, y + 6); c.fill(); if (inb) this.text('best turn', x + 22, y + 4, 11, 'left', '#fff'); }
  stores(W, H, me, blink, pad) {
    const c = this.c, x = W - 236, y = H - 150, J = me.fl.J, row = (i, k, n, on, bad) => { const yy = y + 4 + i * 29; if (on) { c.fillStyle = 'rgba(141,255,176,.17)'; c.fillRect(x - 14, yy - 19, 232, 28); c.fillStyle = '#fff'; this.arrow(x - 8, yy - 5, 0, 5); } const col = bad ? RED : on ? '#fff' : G; const key = k && (pad ? padKeys[k] : first(k).slice(0, 7)); this.text(key, x, yy, key.length > 2 ? 10 : 13, 'left', bad ? RED : '#cfe3da'); this.text(n, x + (key.length > 2 ? 8 + c.measureText(key).width : 17), yy, 15, 'left', col, on ? 'bold' : ''); return yy; }, bar = (yy, w, k, col) => { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x + 118, yy - 9, w, 7); c.fillStyle = col; c.fillRect(x + 118, yy - 9, w * cl(k, 0, 1), 7); };
    this.text(J.name, x - 14, y - 26, 13, 'left', '#fff'); c.fillStyle = 'rgba(4,14,20,.46)'; c.fillRect(x - 14, y - 18, 232, 150);
    let yy = row(0, 'gun', me.hot ? 'Overheated' : 'Cannon', me.wpn === 'GUN', me.hot); bar(yy, 83, me.heat, me.hot ? (blink ? RED : '#7a231c') : me.heat > .7 ? AMB : G);
    for (const [i, k] of [[1, 'IR'], [2, 'RDR']]) { const w = WEAPONS[k], max = J.load[k], on = me.wpn === k; yy = row(i, max ? k === 'IR' ? 'ir' : 'rdr' : '', w.name, on); if (!max) this.text('None', x + 118, yy, 12, 'left', '#cfe3da'); else if (!me.ammo[k]) this.text(`Reload ${Math.ceil(me.rel[k])}s`, x + 118, yy, 12, 'left', AMB); else for (let n = 0; n < max; n++) { c.globalAlpha = n < me.ammo[k] ? 1 : .22; c.fillStyle = on ? '#fff' : G; c.fillRect(x + 118 + n * 22, yy - 9, 17, 5); } c.globalAlpha = max ? 1 : .6; if (!max) this.text('not carried', x + 118, yy, 12); c.globalAlpha = 1; if (me.ammo[k] < max) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x + 118, yy + 1, (max * 22 - 5) * (1 - me.rel[k] / w.reload), 2); } }
    { const go = me.flare >= 1, out = me.jam > 0; yy = row(3, 'flares', 'Flares', false, !go && !out); if (go) this.text('ready', x + 118, yy, 14, 'left', AMB, 'bold'); else { bar(yy, 62, me.flareT / J.flareCd, AMB); this.text(Math.ceil(J.flareCd - me.flareT), x + 206, yy, 13, 'right', AMB); } }
    { const low = me.hp < 25; yy = row(4, '', 'Health', false, low); bar(yy, 50, me.hp / 100, low ? RED : me.hp < 65 ? AMB : '#fff'); this.text(Math.ceil(me.hp * J.hp / 100), x + 212, yy, 13, 'right', low ? RED : '#fff'); }
    const tx = W - 270, th = me.fl.eng; c.fillStyle = 'rgba(4,14,20,.46)'; c.fillRect(tx, y - 18, 14, 150); c.fillStyle = me.fl.ab > .4 ? AMB : G; const hh = 150 * (th * .8 + me.fl.ab * .2); c.fillRect(tx, y + 132 - hh, 14, hh); this.text(me.fl.ab > .4 ? 'AB' : `${Math.round(th * 100)}`, tx + 7, y - 24, 12, 'center', me.fl.ab > .4 ? AMB : G);
  }
  radar(me, tg) {
    const c = this.c, R = 82, x = 104, y = this.H - 108, rg = 14000, h = Math.atan2(me.fl.v.x, -me.fl.v.z); c.fillStyle = 'rgba(4,14,20,.5)'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); c.strokeStyle = 'rgba(141,255,176,.4)'; c.lineWidth = 1; for (const k of [1, .5]) { c.beginPath(); c.arc(x, y, R * k, 0, 7); c.stroke(); } this.line(x, y, x - R * .6, y - R * .8); this.line(x, y, x + R * .6, y - R * .8); this.text('14 km', x, y + R + 16, 11, 'center');
    const co = Math.cos(-h), si = Math.sin(-h), pt = p => { let dx = (p.x - me.fl.p.x) / rg, dz = (p.z - me.fl.p.z) / rg, a = dx * co - dz * si, b = dx * si + dz * co; const l = Math.hypot(a, b); if (l > .96) { a *= .96 / l; b *= .96 / l; } return [x + a * R, y + b * R, l > .96]; };
    { const [a, b] = pt(CARRIER); c.strokeStyle = '#fff'; c.lineWidth = 1.5; this.line(a - 4, b, a + 4, b); this.line(a, b - 4, a, b + 4); } for (const e of this.g.jets.values()) if (e !== me && e.alive) { const foe = this.g.hostile(me, e); if (foe && (e.hid || this.g.low(e))) continue; const [a, b, far] = pt(e.fl.p), dy = e.fl.p.y - me.fl.p.y; c.globalAlpha = far ? .45 : 1; c.strokeStyle = c.fillStyle = foe ? RED : BLU; const s = e === tg ? 6 : 4.5; c.beginPath(); if (dy > 500) { c.moveTo(a, b - s); c.lineTo(a + s, b + s * .8); c.lineTo(a - s, b + s * .8); } else if (dy < -500) { c.moveTo(a, b + s); c.lineTo(a + s, b - s * .8); c.lineTo(a - s, b - s * .8); } else c.rect(a - s * .7, b - s * .7, s * 1.4, s * 1.4); c.closePath(); foe ? c.fill() : c.stroke(); if (e === tg) { c.strokeStyle = '#fff'; c.beginPath(); c.arc(a, b, 9, 0, 7); c.stroke(); } } c.globalAlpha = 1; for (const m of this.g.missiles.values()) { const [a, b] = pt(m.p); if (m.tgt === me.id && !m.decoy) { c.strokeStyle = RED; c.beginPath(); c.arc(a, b, 3, 0, 7); c.stroke(); } else { c.fillStyle = '#fff'; c.fillRect(a - 1.5, b - 1.5, 3, 3); } }
    c.fillStyle = G; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 4, y + 5); c.lineTo(x - 4, y + 5); c.fill();
  }
  feed(W) {
    const c = this.c, g = this.g, width = Math.min(365, W * (g.me.alive ? .33 : .26));
    let y = W < 1060 && g.me.alive ? 85 : 34;
    c.save(); c.font = 'bold 13px B612, "Segoe UI", sans-serif';
    for (const k of g.feed) {
      const age = g.t - k.t;
      if (age > 7 || y > this.H * .34) break;
      const accent = k.down ? CORAL : k.mine ? GOLD : ICE;
      const join = k.k === 'left' || k.k === 'joined';
      const text = join ? `${k.b} ${k.k}` : [k.a, cause(k.k).toUpperCase(), k.b].filter(Boolean).join('   /   ');
      const len = Math.min(width, c.measureText(text).width + 28), right = W - 20 + Math.max(0, 1 - age * 6) ** 2 * 27;
      c.globalAlpha = Math.min(1, 7 - age);
      c.fillStyle = 'rgba(3,16,29,.72)'; c.fillRect(right - len, y - 17, len, 24);
      c.fillStyle = accent; c.fillRect(right - 3, y - 17, 3, 24);
      c.textAlign = 'right'; c.fillStyle = k.mine ? accent : '#f2f8ff'; c.fillText(text, right - 13, y, len - 22);
      y += 27;
    }
    c.restore();
  }
  score() {
    const g = this.g, m = g.cfg;
    if (!m.bots && (m.mode === 'coop' || g.jets.size < 2)) {
      this.text(g.net && m.mode !== 'coop' ? 'Waiting for opponents' : 'Free flight', 22, 32, 14, 'left', '#fff');
      return;
    }
    this.text(g.tied ? 'OVERTIME  ·  Take the lead' : `${g.duel ? 'Quick duel' : MODES[m.mode]}  ·  First to ${m.limit}`, 22, 32, 14, 'left', '#fff');
    let y = 56;
    const row = (name, kills, col) => {
      this.text(kills, 40, y, 14, 'right', col, 'bold');
      this.text(name, 50, y, 14, 'left', col);
      y += 20;
    };
    if (m.mode === 'ffa') {
      const list = this.ranks;
      list.length = 0;
      for (const e of g.jets.values()) list.push(e);
      list.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e === g.me) row(e.name + ' (you)', e.kills, '#fff');
        else if (i < 4) row(e.name, e.kills, '#cfe3da');
      }
    } else {
      let a = 0, b = 0;
      for (const e of g.jets.values()) if (e.team === 'A') a += e.kills; else b += e.kills;
      row(m.mode === 'coop' ? 'Your squad' : g.me.team === 'A' ? 'Blue (you)' : 'Blue', a, BLU);
      row(m.mode === 'coop' ? 'AI pilots' : g.me.team === 'B' ? 'Red (you)' : 'Red', b, RED);
    }
  }
  over(cx, cy) { const m = this.g.cfg; this.c.fillStyle = 'rgba(3,12,18,.6)'; this.c.fillRect(0, cy - 90, this.W, 130); this.text(`${m.win} ${m.mode === 'coop' && m.win === 'The AI pilots' ? 'win' : 'wins'}`, cx, cy - 26, 44, 'center', '#fff', 'bold'); this.text(`Next round in ${Math.max(1, Math.ceil((this.g.overT - performance.now()) / 1000))}s`, cx, cy + 12, 16, 'center', '#cfe3da'); }
}
