const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium, webkit } = require('playwright');

const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
const phaseOf = (canvas) => canvas.evaluate(() => phase);

async function launch(page, hash) {
  await page.goto(url + hash);
  await page.click(hash ? '[data-act=launch]' : '[data-act=surprise]');
  const canvas = page.frameLocator('iframe').locator('canvas');
  await canvas.waitFor();
  return canvas;
}

async function checkFit(page) {
  // A visible iframe can still be clipped by its scrolling dialog.
  await page.waitForFunction(() => {
    const box = document.querySelector('iframe').getBoundingClientRect();
    const clip = document.querySelector('dialog').getBoundingClientRect();
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.top >= Math.max(0, clip.top) - 1 &&
      box.bottom <= Math.min(innerHeight, clip.bottom) + 1 &&
      box.left >= Math.max(0, clip.left) - 1 &&
      box.right <= Math.min(innerWidth, clip.right) + 1
    );
  });
}

for (const engine of [chromium, webkit]) {
  test(engine.name(), async (suite) => {
    const browser = await engine.launch();
    suite.after(() => browser.close());
    const check = (name, run, options) =>
      suite.test(name, async (t) => {
        const page = await browser.newPage(options);
        t.after(() => page.close());
        page.setDefaultTimeout(6000);
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text());
        });
        page.on('response', (r) => {
          if (r.status() >= 400) errors.push([r.status(), r.url()]);
        });
        await run(page, t);
        assert.deepEqual(errors, []);
      });

    for (const [width, height, hash] of [
      [844, 390, ''],
      [568, 320, '#play/drive'],
      [390, 844, '#review/sky-turbo/' + 'W'.repeat(200)],
    ]) {
      const title = hash.startsWith('#review') ? 'long review' : hash || 'Surprise me';
      await check(
        `${title} at ${width}×${height} and rotated`,
        async (page) => {
          await launch(page, hash);
          await checkFit(page);
          await page.setViewportSize({ width: height, height: width });
          await checkFit(page);
        },
        { viewport: { width, height }, isMobile: true, hasTouch: true },
      );
    }

    for (const id of ['sky', 'drive', 'crypt', 'pond']) {
      await check(id + ' keyboard after Fullscreen', async (page, t) => {
        const canvas = await launch(page, '#play/' + id);
        const supported = await page.evaluate(
          () => document.fullscreenEnabled && !!document.querySelector('iframe').requestFullscreen,
        );
        if (supported) {
          // Chromium can expose fullscreenElement a frame before dispatching fullscreenchange.
          await page.evaluate(() => {
            document.addEventListener('fullscreenchange', () => (window.entered = true), {
              once: true,
            });
          });
          await page.click('[data-act=expand]');
          await page.waitForFunction(
            () => window.entered && document.fullscreenElement === document.querySelector('iframe'),
          );
        } else t.diagnostic('Fullscreen unavailable, checking embedded keyboard controls.');
        // Sending to the page instead of the canvas catches lost focus on fullscreen entry.
        const key = id === 'sky' || id === 'pond' ? 'Space' : 'ArrowRight';
        await page.keyboard.down(key);
        assert.equal(await phaseOf(canvas), id === 'pond' ? 'aim' : 'play');
        await page.keyboard.up(key);
        if (id === 'pond') assert.equal(await phaseOf(canvas), 'fly');
      });
    }

    await check('Skull Knight pauses on blur and resumes on input', async (page) => {
      const canvas = await launch(page, '#play/crypt');
      await page.waitForFunction(() => document.activeElement === document.querySelector('iframe'));
      await page.keyboard.press('ArrowRight');
      assert.equal(await phaseOf(canvas), 'play');
      await page.locator('dialog .close').focus();
      assert.equal(await phaseOf(canvas), 'paused');
      await canvas.focus();
      assert.equal(await phaseOf(canvas), 'paused');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await phaseOf(canvas), 'play');
      await page.keyboard.press('p');
      assert.equal(await phaseOf(canvas), 'paused');
      await page.keyboard.press('p');
      assert.equal(await phaseOf(canvas), 'play');
    });
  });
}
