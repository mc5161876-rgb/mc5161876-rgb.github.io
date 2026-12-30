// Run with SEED=<n> to repeat one input sequence across all games and modes.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
const seeds = process.env.SEED
  ? [Number(process.env.SEED)]
  : Array.from({ length: 100 }, (_, i) => i + 1);

// Runs inside each game's page. Step its own simulation independently of the display refresh rate.
function exercise({ id, expectedMode, seeds, saved }) {
  const hold = id === 'sky' || id === 'pond';
  const runner = id === 'sky' || id === 'drive';
  const multiplier = runner ? rate : id === 'crypt' ? speed : aimSpeed;
  let seed = 'scoring',
    step = 0,
    updates = 0,
    events = 0,
    now = 0;
  performance.now = () => now;
  const check = (ok, reason) => {
    if (!ok) throw Error(`${id} ${mode} seed=${seed} step=${step} ${reason}`);
  };
  function input(code, down) {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
    events++;
  }
  function tap(code) {
    input(code, true);
    input(code, false);
  }
  function advance(seconds) {
    for (let i = 0; i < Math.round(seconds * 100); i++) {
      now += 10;
      update(0.01);
    }
  }

  // Guarantee a scoring attempt even for short or unlucky random sequences.
  check(mode === expectedMode && phase === 'ready', 'wrong mode or initial state');
  check(best === 0 || best === saved, 'reused score');
  if (hold) {
    input('Space', true);
    if (id === 'pond') advance(0.51 / multiplier);
    input('Space', false);
  } else tap('ArrowRight');
  if (id === 'crypt') {
    advance(1.55 / multiplier);
    tap('ArrowRight');
  }
  advance(6 / multiplier);
  check(score > 0 && score < 500, 'expected a scoring round');
  check(best === Math.max(score, saved), `best=${best} score=${score} saved=${saved}`);
  check(Number(localStorage.getItem(key)) === best, 'best not persisted');

  let lastBest = best;
  for (seed of seeds) {
    let rng = seed;
    window.gameRandom = () => (rng = (Math.imul(1664525, rng) + 1013904223) >>> 0) / 2 ** 32;
    if (runner) start();
    else reset();
    let held = false;
    for (step = 0; step < 240; step++) {
      const action = Math.random();
      if (action < 0.09) window.dispatchEvent(new Event('blur'));
      else if (action < 0.15) tap('KeyP');
      else if (action < 0.55 && !hold) tap(Math.random() < 0.5 ? 'ArrowLeft' : 'ArrowRight');
      else if (action < 0.55) {
        held = !held;
        input('Space', held);
      }
      const count = 1 + Math.floor(Math.random() * 5);
      for (let j = 0; j < count; j++) {
        const paused = phase === 'paused',
          previous = score;
        const dt = (Math.random() + 0.05) / 100;
        now += dt * 1000;
        update(dt);
        updates++;
        if (paused) check(phase === 'paused' && score === previous, 'advanced while paused');
        check(Number.isSafeInteger(score) && score >= 0, 'invalid score');
        check(Number.isSafeInteger(best) && best >= lastBest, 'best regressed');
        if (id === 'sky') check(y >= 27 && y <= 244, 'altitude');
        if (id === 'drive') check(Math.abs(x) <= 1 && Math.abs(lane) <= 1, 'lane');
        if (id === 'crypt') check(hp >= 0 && hp <= 3 && mobs.every((m) => m.d > 0), 'HP or enemy');
        if (id === 'pond') {
          check(power >= 0 && power <= 1, 'jump power');
          check(
            pads.every((p, i) => p.r > 0 && (!i || p.x > pads[i - 1].x)),
            'pad order',
          );
        }
        lastBest = best;
      }
      if (step % 120 === 0) draw();
    }
    if (held) input('Space', false);
    check(Number(localStorage.getItem(key)) === best, 'save mismatch');
  }
  return { best, multiplier, updates, events };
}

(async () => {
  assert(
    seeds.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32),
    'Invalid SEED',
  );
  const label = seeds.length === 1 ? `seed ${seeds[0]}` : `${seeds.length} seeds`;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      window.requestAnimationFrame = () => 1;
      // Some games capture Math.random at load, so change the generator behind it.
      window.gameRandom = () => 0.5;
      Math.random = () => window.gameRandom();
    });
    const page = await context.newPage(),
      other = await context.newPage();
    const errors = [];
    context.on('weberror', (e) => errors.push(e.error().message));
    for (const id of ['sky', 'drive', 'crypt', 'pond']) {
      let speed = 0;
      for (const expectedMode of ['chill', 'classic', 'turbo']) {
        const link = new URL(`play/${id}.html?mode=${expectedMode}`, url).href;
        await Promise.all([page.goto(link), other.goto(link)]);
        const config = { id, expectedMode };
        const result = await page.evaluate(exercise, { ...config, seeds, saved: 0 });
        assert(result.multiplier > speed, `${id} ${expectedMode} speed`);
        speed = result.multiplier;
        await page.reload();
        assert.equal(await page.evaluate(() => best), result.best, 'save after reload');
        // A game opened earlier must not replace a better score from another tab.
        await page.evaluate(() => localStorage.setItem(key, '500'));
        await other.waitForFunction(() => localStorage.getItem(key) === '500', null, {
          polling: 10,
          timeout: 3000,
        });
        await other.evaluate(exercise, { ...config, seeds: [], saved: 500 });
        assert.deepEqual(errors, []);
        const { updates, events } = result;
        console.log('PASS', id, expectedMode, label, updates, 'updates', events, 'events');
      }
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
