const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium, webkit, firefox } = require('playwright');

const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
const key = 'slophub.preview.v1';
for (const engine of [chromium, webkit, firefox]) {
  test(engine.name() + ' library', async (suite) => {
    const browser = await engine.launch();
    suite.after(() => browser.close());
    const check = (name, run) =>
      suite.test(name, async (t) => {
        const context = await browser.newContext();
        t.after(() => context.close());
        context.setDefaultTimeout(8000);
        const errors = [];
        context.on('weberror', (e) => errors.push(e.error().message));
        await run(await context.newPage(), context);
        assert.deepEqual(errors, []);
      });

    await check('two layouts save concurrently without losing stars', async (a, context) => {
      const b = await context.newPage();
      await Promise.all([a.goto(url), b.goto(new URL('pixel.html', url).href)]);
      for (let i = 0; i < 5; i++) {
        const toggle = (page, id) =>
          page.evaluate((id) => document.querySelector('[data-star=' + id + ']').click(), id);
        await Promise.all([toggle(a, 'sky'), toggle(b, 'drive')]);
        const expected = i % 2 ? 0 : 2;
        await Promise.all(
          [a, b].map((page) =>
            page.waitForFunction(
              (count) => document.querySelectorAll('article [aria-pressed=true]').length === count,
              expected,
              { polling: 25 },
            ),
          ),
        );
      }
      await a.reload();
      await a.click('[data-view=stars]');
      assert.deepEqual((await a.locator('article h3').allTextContents()).sort(), [
        'Cat Pilot',
        'Neon Drift',
      ]);
    });

    await check('damaged records leave valid entries usable', async (page) => {
      await page.goto(url);
      const partial = {
        name: null,
        stars: ['sky', 'sky', 'unknown', null],
        remixes: ['drive-turbo', 'retired', 'sky'],
        friends: [null, { name: 'Jo', ids: 'lost' }],
        posts: [null, {}, { id: 'local-old', url: 'invalid' }],
      };
      for (const raw of [
        '{',
        '{"stars":null,"posts":42,"friends":{},"remixes":"lost"}',
        JSON.stringify(partial),
      ]) {
        await page.evaluate(([k, value]) => localStorage.setItem(k, value), [key, raw]);
        await page.reload();
        assert.equal(await page.locator('article').count(), raw.includes('drive-turbo') ? 9 : 8);
        await page.click('[data-act=profile]');
        await page.waitForSelector('#profile');
        await page.keyboard.press('Escape');
      }
      await page.click('[data-view=stars]');
      assert.deepEqual(await page.locator('article h3').allTextContents(), ['Cat Pilot']);
    });

    await check('unavailable storage keeps changes in memory with a warning', async (page) => {
      await page.addInitScript(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('Full', 'QuotaExceededError');
        };
      });
      await page.goto(url);
      await page.click('[data-star=pond]');
      await page.locator('#toast').filter({ hasText: 'Storage unavailable' }).waitFor();
      await page.click('[data-view=stars]');
      assert.deepEqual(await page.locator('article h3').allTextContents(), ['Lily Leap']);
    });

    await check('same-name lists have distinct labels and a selected state', async (page) => {
      for (const ids of ['sky,sky,unknown', 'pond']) {
        await page.goto(url + '#list/Ada/' + ids);
        await page.click('[data-act=accept]');
        await page.waitForSelector('[data-act=unlist]');
        await page.waitForSelector('article [data-star=' + ids.split(',')[0] + ']');
      }
      const lists = page.locator('[data-act^="list-"]');
      assert.equal(new Set(await lists.allTextContents()).size, 2);
      await lists.last().click();
      assert.equal(await lists.last().getAttribute('aria-pressed'), 'true');
      assert.equal(await lists.first().getAttribute('aria-pressed'), 'false');
      assert.deepEqual(await page.locator('article h3').allTextContents(), ['Cat Pilot']);
    });

    await check('an interrupted game load offers a working retry', async (page) => {
      await page.route('**/play/sky.html*', (r) => r.fulfill({ status: 503, body: 'Offline' }), {
        times: 1,
      });
      await page.goto(url + '#play/sky');
      await page.click('[data-act=launch]');
      await page.getByRole('button', { name: 'Retry game' }).click();
      await page.frameLocator('iframe').locator('canvas').waitFor();
    });
  });
}
