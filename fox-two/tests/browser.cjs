// Chrome + SwiftShader, with every game request served from this checkout.
const assert = require('node:assert/strict');
const { resolve, sep } = require('node:path');
const { chromium } = require('playwright-core');
const root = resolve(__dirname, '..'), url = 'http://127.0.0.1/fox-two/';

async function smoke(page, gate, fail) {
  page.on('pageerror', fail);
  page.on('crash', () => fail(Error('Chrome crashed')));
  // Lose one module on the first visit. Retry with a slow engine, then fly before it arrives.
  let outage = true;
  await page.context().route('**/*', async route => {
    const href = route.request().url();
    const file = resolve(root, href.slice(url.length).split('?')[0] || 'index.html');
    if (!href.startsWith(url) || !file.startsWith(root + sep)) {
      fail(Error('Non-local game request ' + href));
      return route.abort();
    }
    if (href.startsWith(url + 'js/main.js')) {
      if (outage) return route.fulfill({ status: 503 });
      await gate.promise;
    }
    await route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    localStorage.setItem('foxtwo.opt', '{"vol":0,"full":false}');
    // Reproduce Chrome's intermittent preloaded image body failure after HTTP 200.
    window.mapReads = 0;
    for (const method of ['arrayBuffer', 'blob']) {
      const original = Response.prototype[method];
      Response.prototype[method] = function () {
        if (this.url.endsWith('/approach.webp')) {
          window.mapReads++;
          if (method === 'blob' || window.mapReads === 1) return Promise.reject(TypeError('Failed to fetch'));
        }
        return original.call(this);
      };
    }
  });
  await page.goto(url, { waitUntil: 'commit' });
  await page.locator('#retry').waitFor();
  outage = false;
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|Optional detail unavailable/.test(m.text())) fail(Error(m.text()));
  });
  await Promise.all([page.waitForEvent('framenavigated'), page.locator('#retry').click({ noWaitAfter: true })]);
  const click = sel => page.locator(sel).click();
  await click('body[data-state=menu] #solo');
  await click('#start');
  assert.ok(await page.evaluate(() => !window.fox && document.body.classList.contains('launching')));
  gate.resolve();

  await page.waitForFunction(() => window.fox?.game.me?.alive && fox.gfx.frame >= 2);
  assert.equal(await page.evaluate(() => window.mapReads), 2);
  // Sample the drawing buffer before the compositor clears it. A blank canvas must fail.
  const image = await page.evaluate(() => new Promise(done => requestAnimationFrame(() => {
    const gl = fox.gfx.r.getContext(), strip = new Uint32Array(gl.drawingBufferHeight);
    gl.readPixels(gl.drawingBufferWidth >> 1, 0, 1, strip.length, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(strip.buffer));
    done({ valid: gl instanceof WebGL2RenderingContext && !gl.isContextLost() && gl.getError() === 0,
      software: fox.gfx.software, colors: new Set(strip).size });
  })));
  assert.ok(image.valid && image.software && image.colors > 8, JSON.stringify(image));

  const keys = page.keyboard;
  await keys.press('c');
  await page.waitForFunction(() => fox.opt.cam === 1 && fox.gfx.camera.near < 1);
  await keys.down('Space');
  await page.waitForFunction(() => fox.game.me.ctl.pitch > .9 && fox.game.me.fl.w.x > 0);
  await keys.up('Space');
  await keys.press('4');
  await keys.press('x');
  await page.waitForFunction(() => fox.game.me.wpn === 'RDR' && fox.game.me.flare === 0 && fox.game.flares.length);
  await page.waitForFunction(async () => {
    const world = await import('./js/world.js');
    return world.height.length === world.N ** 2;
  });
  await keys.press('p');
  await page.locator('#restart').waitFor();
  const paused = await page.evaluate(() => ({ t: fox.game.t, round: fox.game.cfg.round }));
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert.equal(await page.evaluate(() => fox.game.t), paused.t);
  await click('#restart');
  await page.waitForFunction(({ t, round }) => fox.game.t > t && fox.game.cfg.round > round && fox.game.me.alive, paused);
  await keys.press('p');
  await click('#leave');
  await page.locator('#solo').waitFor();
  assert.ok(await page.evaluate(() => !fox.game.me && !fox.game.jets.size && !fox.keys.size));
  await click('#inspect');
  assert.equal(await page.locator('#jetstats dd:visible').count(), 4);
  await keys.press('Escape');
  await click('#join-room');
  await page.locator('#code').fill('AB');
  await click('#join');
  assert.ok(await page.locator('#code').evaluate(input => input.validity.customError));
  await click('#back');
  await click('button[data-tab="controls"]');
  await click('#bind-tabs button:last-child');
  await page.locator('#gamepad').waitFor();
  await keys.press('Escape');
  await click('#run');
  await page.waitForFunction(() => fox.game.run && fox.game.me.alive && fox.game.jets.size === 1);
  await keys.press('r');
  await page.waitForFunction(() => fox.game.run && fox.game.cfg.round === 2);
  await keys.press('p');
  await click('#leave');
  await click('#duel');
  await page.waitForFunction(() => fox.game.duel && fox.game.jets.size === 2 && fox.game.me.wpn === 'RDR');
  for (let i = 0; i < 3; i++) {
    await keys.press('p');
    await page.locator('#restart').waitFor();
    const t = await page.evaluate(() => fox.game.t);
    await keys.press('p');
    await page.waitForFunction(t => fox.game.t > t + .1, t);
  }
  await keys.press('p');
  await click('button[data-tab="settings"]');
  await page.locator('#quality').selectOption('high');
  await click('#resume');
  await page.waitForFunction(() => fox.gfx.q === 'high' && fox.gfx.w > 0);
  assert.equal(await page.evaluate(() => fox.gfx.r.getContext().getError()), 0);

  // Launch after boot but before the first hangar draw. Disposing an in-flight
  // hangar shader used to give Chrome GL_INVALID_VALUE.
  await page.addInitScript(() => {
    localStorage.setItem('foxtwo.opt', '{"quality":"low","jet":"tomcat","vol":0,"full":false}');
    Object.defineProperty(window, 'fox', {
      configurable: true,
      set(value) {
        Object.defineProperty(window, 'fox', { value, writable: true });
        queueMicrotask(() => {
          const programs = fox.gfx.r.info.programs.slice();
          window.launchFrame = fox.gfx.frame;
          document.getElementById('duel').click();
          // Software drivers can finish the link before deletion and hide the bug.
          window.keptPrograms = programs.every(p => fox.gfx.r.info.programs.includes(p));
        });
      },
    });
  });
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => window.fox?.game.duel && fox.gfx.frame >= 3);
  assert.deepEqual(await page.evaluate(() => [window.launchFrame, window.keptPrograms, fox.gfx.r.getContext().getError()]), [0, true, 0]);
  console.log('Chrome WebGL 2 passed on SwiftShader. Verified module retry, interrupted image recovery, early and first-frame launches, terrain, cockpit, pitch, weapons, rapid pause, restart, exit, specs, room validation, controls, Fjord run, Quick duel and High graphics.');
}

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const gate = Promise.withResolvers(), failure = Promise.withResolvers();
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    page.setDefaultTimeout(90000);
    await Promise.race([smoke(page, gate, failure.reject), failure.promise]);
  } finally {
    gate.resolve();
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
