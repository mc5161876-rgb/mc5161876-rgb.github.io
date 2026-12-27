import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { TYPES } from '../js/jets.js';
import { rng } from '../js/world.js';

// Use the same Three build as the browser, with no DOM or WebGL renderer.
const three = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({ resolve: (name, ctx, next) => next(name === 'three' ? three : name, ctx) });
const { Group, Vector3 } = await import('three');
const { Game, WEAPONS, LOWALT, CARRIER, GATES } = await import('../js/game.js');
beforeEach(t => t.mock.method(Math, 'random', rng(Number(process.env.FOX_SEED ?? 42))));

function match(id = 'a', type = 'raptor') {
  const gfx = { scene: new Group(), camera: { position: new Vector3() } };
  const fx = { rand: () => new Vector3(), hit() {}, explode() {}, splash() {}, put() {} };
  const game = new Game(gfx, fx, {});
  game.paint = e => { e.mesh = { dispose() {} }; e.rib = []; };
  const net = id && { id, status: 'online', send: packet => game.packet = packet };
  if (net) game.cfg.bots = 0;
  game.join(id ?? 'Pilot', net, type);
  return game;
}

// Two local pilots in level flight, above clear water.
function chase(type = 'raptor', range = 1800) {
  const game = match('a', type), pilot = game.me, target = game.addJet('b', 'Bandit', 'b', true, false);
  game.spawn(target);
  for (const e of [pilot, target]) {
    e.prot = 0;
    e.fl.p.set(0, 2000, e === pilot ? 0 : -range);
    e.fl.q.identity();
    e.fl.v.set(0, 0, -200);
  }
  return { game, pilot, target };
}

const rates = [30, 60, 120, 144];
test('all fighters can loop, with distinct turn rates at every frame rate', () => {
  for (const hz of rates) {
    const times = {};
    for (const type of TYPES) {
      const game = match('a', type), p = game.me, f = p.fl;
      f.p.set(0, 2000, 0); f.q.identity(); f.v.set(0, 0, -150);
      Object.assign(p.ctl, { pilot: true, pitch: 1, thr: .42 });
      let rotation = 0;
      while (rotation < 2 * Math.PI && game.t < 20) {
        game.update(1 / hz);
        rotation += f.w.x / hz;
      }
      assert.ok(p.alive && !p.deaths && rotation >= 2 * Math.PI && Math.abs(f.q.w) > .99 && f.ias > 60, type + ' at ' + hz);
      times[type] = game.t;
    }
    const { falcon, felon, raptor, tomcat, warthog } = times;
    assert.ok(Math.max(falcon, felon) < raptor && raptor < Math.min(tomcat, warthog));
  }
});

test('the solo opening gives a pilot flying straight a radar shot', () => {
  const game = match(null), p = game.me;
  p.ctl.pilot = true;
  game.arm(p, 'RDR');
  for (let i = 0; i < 8 * 60 && !p.lock.on; i++) game.update(1 / 60);
  assert.ok(p.lock.on && game.jets.get(p.lock.tgt)?.bot);
});

test('auto-target prioritizes a clear shot but respects a manual selection', () => {
  const { game, pilot, target } = chase();
  const clear = game.addJet('c', 'Clear', 'c', false, false);
  clear.alive = true;
  clear.fl.p.set(450, 2000, -3100);
  game.arm(pilot, 'IR');
  target.jam = 3;
  game.updateLock(pilot, WEAPONS.IR.lock);
  assert.ok(pilot.lock.on && pilot.lock.tgt === clear.id);
  game.cycle(pilot);
  game.updateLock(pilot, WEAPONS.IR.lock);
  assert.ok(!pilot.lock.on && pilot.lock.tgt === target.id);
  target.hid = true;
  game.updateLock(pilot, WEAPONS.IR.lock);
  assert.equal(pilot.lock.tgt, clear.id);
});

for (const [weapon, spec] of Object.entries(WEAPONS)) {
  test(weapon + ' needs a fresh lock, respects cover, and rechecks at launch', () => {
    const { game, pilot, target } = chase('tomcat');
    game.arm(pilot, weapon);
    const time = spec.lock * (weapon === 'RDR' ? pilot.fl.J.lock : 1);
    pilot.fl.p.y = target.fl.p.y = LOWALT - 1;
    assert.equal(game.canLock(pilot, target, spec), false);
    pilot.fl.p.y = target.fl.p.y = 2000;
    game.updateLock(pilot, time - .01);
    assert.equal(game.launch(pilot), false);
    game.updateLock(pilot, .01);
    assert.ok(game.launch(pilot) && !pilot.lock.on && !pilot.lock.p);
    assert.ok(game.popFlares(target));
    assert.equal(game.popFlares(target), false);
    for (let i = 0; i < 360; i++) game.update(1 / 60);
    assert.equal(target.hp, 100);
    assert.ok(pilot.lock.on);
    target.fl.p.z = 100;
    assert.equal(game.launch(pilot), false);
    assert.equal(pilot.ammo[weapon], pilot.fl.J.load[weapon] - 1);
  });

  test(weapon + ' can be dodged with a timed break, but not too early or late', () => {
    for (const hz of rates) for (const seconds of [.2, .85, 1.5]) {
      const { game, pilot, target } = chase();
      game.arm(pilot, weapon);
      game.updateLock(pilot, spec.lock);
      assert.ok(game.launch(pilot));
      const missile = game.missiles.values().next().value;
      target.ctl.pilot = true;
      while (game.missiles.size && game.t < spec.life + 1) {
        const closing = missile.v.length() - target.fl.v.length();
        if (missile.p.distanceTo(target.fl.p) < closing * seconds) target.ctl.pitch = 1;
        game.update(1 / hz);
      }
      assert.equal(target.hp === 100, seconds === .85, hz + ' Hz at ' + seconds + 's');
    }
  });
}

test('gun hit, A-10 loadout and carrier resupply', () => {
  for (const [type, damage] of [['raptor', 78], ['warthog', 117]]) {
    const { game, pilot, target } = chase(type, 300);
    assert.equal(game.arm(pilot, 'RDR'), type !== 'warthog');
    game.arm(pilot, 'GUN');
    game.fireGun(pilot, true);
    for (let i = 0; i < 60; i++) game.update(1 / 60);
    assert.equal(target.hp, 100 - 100 * damage / target.fl.J.hp);
    target.fl.p.copy(CARRIER).y = 200;
    target.ammo.IR = 0; target.rel.IR = 10;
    const hp = target.hp;
    game.update(1 / 60);
    assert.ok(target.sup && target.hp > hp && target.ammo.IR > 0);
  }
});

function send(a, b, time = 100) { a.transmit(time); b.receive(a.packet); }

test('repeated damage events and out-of-order packets do not hit twice', () => {
  const a = match('a'), b = match('b');
  b.me.prot = 0;
  send(a, b); send(b, a);
  a.emit('H', 'b', 100, 'gun', 'a');
  for (const time of [200, 300, 200]) send(a, b, time);
  assert.equal(b.me.hp, 90);
});

test('Teams balances simultaneous joins when each guest sees the host first', () => {
  for (const count of [2, 4]) {
    const games = Array.from({ length: count }, (_, i) => match(String(i)));
    games[0].setCfg({ mode: 'teams' });
    for (const time of [100, 200, 300]) for (const a of games) for (const b of games) {
      if (a !== b) send(a, b, time);
    }
    for (const game of games) {
      assert.equal([...game.jets.values()].filter(e => game.hostile(game.me, e)).length, count / 2);
      for (const peer of games) assert.equal(game.jets.get(peer.myId).team, peer.me.team);
    }
  }
});

test('a ninth human can join without causing a bot removal error', () => {
  const game = match();
  for (let i = 0; i < 8; i++) game.addJet('p' + i, 'Pilot', 'B', false, false);
  game.manageBots();
  assert.equal(game.jets.size, 9);
});

test('new leader restarts a finished round after the host leaves', t => {
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const a = match('a'), b = match('b');
  send(a, b);
  a.me.kills = a.cfg.limit;
  a.score(); send(a, b, 200);
  assert.ok(b.cfg.over);
  now += 8000; b.update(.1);
  now += 11000; b.update(.1);
  assert.ok(b.isLeader && !b.cfg.over && b.cfg.round > a.cfg.round);
});

test('new rounds clear previous projectiles and countermeasures', () => {
  const { game, pilot, target } = chase();
  game.arm(pilot, 'IR'); game.updateLock(pilot, WEAPONS.IR.lock);
  assert.ok(game.launch(pilot) && game.popFlares(target));
  game.fireGun(pilot, true);
  game.update(1 / 60);
  assert.ok(game.missiles.size && game.flares.length && game.bullets.length);
  game.newRound();
  assert.equal(game.missiles.size + game.flares.length + game.bullets.length, 0);
});

test('a delayed winning score cannot win the next round', () => {
  const a = match('a'), b = match('b');
  send(a, b); send(b, a);
  b.me.kills = b.cfg.limit;
  send(b, a, 200); a.score();
  assert.ok(a.cfg.over);
  a.newRound();
  send(b, a, 300); a.score();
  assert.ok(!a.cfg.over && a.jets.get('b').kills === 0);
  send(a, b, 400);
  b.me.kills = 1;
  send(b, a, 500);
  assert.equal(a.jets.get('b').kills, 1);
});

test('delayed effects survive pool compaction and disappear on return to hangar', async t => {
  const { Fx, GLOW } = await import('../js/fx.js');
  const { U } = await import('../js/gfx.js');
  const scene = new Group(), fx = new Fx(scene), v = new Vector3();
  const start = U.uTime.value;
  t.after(() => { U.uTime.value = start; });
  fx.put(GLOW, v, v, .05, 1, 2, 1, 1, 1);
  fx.put(GLOW, v, v, .5, 1, 2, 1, 1, 1, 1, 1);
  fx.update([]);
  U.uTime.value = start + .7;
  fx.update([]);
  assert.equal(fx.pool[1].m.geometry.instanceCount, 1);
  U.uTime.value = start + 2;
  fx.update([]);
  assert.ok(scene.children.every(m => !m.visible));
  fx.explode(v, v);
  fx.update([{ p: v, v, tr: true }]);
  assert.ok(scene.children.some(m => m.visible));
  fx.clear();
  assert.ok(scene.children.every(m => !m.visible));
});

test('a clean exit releases leadership before the lost-connection timeout', () => {
  const a = match('a'), b = match('b');
  send(a, b);
  assert.ok(!b.isLeader && b.jets.has('a'));
  b.receive({ ...a.packet, t: 110, e: [], quit: true });
  assert.ok(b.isLeader && !b.jets.has('a') && !b.peers.size);
});

test('Fjord run scores at the gate plane, adds five seconds per miss and resets', () => {
  const g = match(null);
  Object.assign(g.cfg, { course: true, bots: 0 });
  g.newRound();
  const r = g.run;
  for (const [i, gate] of GATES.entries()) {
    const y = i === 1 ? gate.top + 1 : 50;
    const x = gate.x + gate.half + (i === 2 ? 2 : 0);
    // The jet ends outside the gate but crossed the plane 1 m inside on a good pass.
    r.prev.set(x - 3, y, gate.z + 10);
    g.me.fl.p.set(x + 1, y, gate.z - 10);
    g.t += 2;
    g.checkGate(.1);
    assert.equal(r.pass, i !== 1 && i !== 2);
  }
  assert.equal(r.missed, 2);
  assert.equal(r.time, GATES.length * 2 - .05 + 10);
  g.newRound();
  assert.equal(g.run.i + g.run.missed, 0);
  assert.equal(g.run.start, g.t);
  assert.equal(g.run.time, undefined);
});

test('a fresh quick duel has one opponent and ends at three kills', () => {
  const g = match(null);
  Object.assign(g.cfg, { bots: 1, limit: 3 });
  g.newRound(); g.update(.01);
  assert.equal(g.me.wpn, 'RDR');
  assert.equal(g.jets.size, 2);
  assert.equal([...g.jets.values()].filter(e => g.hostile(g.me, e)).length, 1);
  g.me.kills = 2; g.score();
  assert.ok(!g.cfg.over);
  g.me.kills++; g.score();
  assert.ok(g.cfg.over);
  g.newRound(); g.update(.01);
  assert.equal(g.jets.size, 2);
  assert.ok(!g.cfg.over && !g.me.kills);
  g.me.pick = 'warthog'; g.newRound();
  assert.equal(g.me.wpn, 'IR');
});

test('a head-on pass hits both jets at every frame rate and a tied match needs a lead', () => {
  for (const hz of [10, ...rates]) for (const mode of ['ffa', 'teams']) {
    const { game, pilot, target } = chase('raptor', 20);
    Object.assign(game.cfg, { mode, limit: 3 });
    if (mode === 'teams') { pilot.team = 'A'; target.team = 'B'; }
    target.fl.q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
    target.fl.v.z = 200;
    pilot.kills = target.kills = 2;
    for (let i = 0; i < hz / 10; i++) game.update(1 / hz);
    assert.ok(!pilot.alive && !target.alive);
    assert.deepEqual([pilot.kills, target.kills], [3, 3]);
    assert.ok(game.tied && !game.cfg.over);
    target.kills++; game.score();
    assert.equal(game.cfg.win, mode === 'ffa' ? target.name : 'Red team');
    assert.ok(!game.tied && game.cfg.over);
  }
});

test('flying in formation, spawn protection and remote ownership prevent false ram damage', () => {
  for (const kind of ['formation', 'protected', 'remote', 'friendly']) {
    const { game, pilot, target } = chase('raptor', kind === 'formation' ? 20 : 5);
    if (kind === 'protected') target.prot = 1;
    if (kind === 'remote') target.mine = false;
    if (kind === 'friendly') target.team = pilot.team;
    game.update(.1);
    assert.equal(pilot.alive, kind === 'formation' || kind === 'protected');
    assert.equal(target.alive, kind !== 'friendly');
    assert.equal(pilot.kills + target.kills, 0);
  }
});

test('an AI pilot gets one flare decision per incoming missile', () => {
  const g = match(null);
  g.cfg.bots = 1; g.manageBots();
  const bot = [...g.jets.values()].find(e => e.bot);
  const threat = () => ({ tgt: bot.id, p: bot.fl.p.clone().add(new Vector3(0, 0, 600)), v: new Vector3(0, 0, -700) });
  g.missiles.set('first', threat());
  Math.random.mock.mockImplementation(() => .99);
  g.think(bot, .2);
  Math.random.mock.mockImplementation(() => .01);
  for (let i = 0; i < 15; i++) g.think(bot, .2);
  assert.equal(bot.flare, 1);
  g.missiles.clear();
  g.missiles.set('second', threat());
  g.think(bot, .2);
  assert.equal(bot.flare, 0);
});
