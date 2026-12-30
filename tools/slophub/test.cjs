const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { AxeBuilder } = require('@axe-core/playwright');
(async () => {
  const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
  for (const engine of [chromium, webkit]) {
    const b = await engine.launch(),
      c = await b.newContext({ viewport: { width: 1366, height: 850 } }),
      p = await c.newPage();
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push([r.status(), r.url()]);
    });
    const click = (s) => p.locator(s).first().click();
    const act = (s) => click('[data-act="' + s + '"]');
    const count = (n) =>
      p.waitForFunction((expected) => document.querySelectorAll('article').length === expected, n);
    const heading = async (name) => assert.equal((await p.locator('#heading').innerText()).trim(), name);
    const home = async () => {
      await p.locator('.hero').waitFor();
      assert.equal(new URL(p.url()).pathname, new URL(url).pathname);
      await heading('Explore games');
      assert.equal(await p.locator('input[type=search]').inputValue(), '');
      await count(8);
    };
    const testAxe = async () => {
      if (engine === chromium) {
        let { violations } = await new AxeBuilder({ page: p }).analyze();
        assert.deepEqual(
          violations.map((x) => [x.id, x.nodes.map((n) => n.target).slice(0, 3)]),
          [],
        );
      }
    };
    await p.goto(url);
    await home();
    await p.evaluate(() => document.fonts.ready);
    await testAxe();
    for (const width of [
      320, 355, 375, 386, 390, 428, 560, 570, 680, 695, 768, 881, 903, 1024, 1031, 1080, 1250, 1440,
      1920,
    ]) {
      await p.setViewportSize({ width, height: 810 });
      const overflow = await p.evaluate(() => [
        document.documentElement.scrollWidth,
        ...[...document.querySelectorAll('.top,.info,.controls,#heading')]
          .filter((n) => n.scrollWidth > n.clientWidth + 1)
          .map((n) => n.innerText),
      ]);
      assert.deepEqual(overflow, [width]);
    }
    await p.setViewportSize({ width: 390, height: 840 });
    await p.fill('input[type=search]', 'cat pilot');
    await heading('Search results');
    await count(1);
    await testAxe();
    await p.fill('input[type=search]', '');
    await home();
    await p.fill('input[type=search]', 'no matching games');
    await count(0);
    await click('.empty [data-act=reset]');
    await home();
    await act('filters');
    await p.selectOption('[name=genre]', 'Racing');
    await count(2);
    await act('reset');
    await count(8);
    await click('[data-sort=stars]');
    assert.equal(await p.locator('h3 a').first().innerText(), 'Neon Drift');
    await click('[data-star=pond]');
    await click('[data-view=stars]');
    await heading('Starred');
    await count(1);
    await testAxe();
    await click('header .logo');
    await home();
    await p.reload();
    await click('[data-view=stars]');
    await count(1);
    await click('[data-view=friends]');
    await act('picks');
    assert((await p.locator('dialog').innerText()).includes('Lily Leap'));
    await act('close');
    await act('import');
    await p.fill('#import input', url + '#list/Jo/sky,crypt');
    await click('#import button');
    await act('accept');
    await count(2);
    await heading('Friends');
    await testAxe();
    await click('header .logo');
    await home();
    await click('h3 a');
    await act('launch');
    await p.frameLocator('iframe').locator('canvas').waitFor();
    await act('remix');
    await act('try-sky-turbo');
    await act('launch');
    await p.frameLocator('iframe').locator('canvas').waitFor();
    await act('remix');
    await act('publish');
    await count(9);
    await act('profile');
    await p.fill('#profile input', 'Ada');
    await click('#profile button');
    await act('post');
    await p.fill('#post [name=title]', 'Sky Ride');
    await p.fill('#post [name=link]', 'https://example.com/');
    await p.fill('textarea', 'Test & play');
    await act('prompt');
    await click('dialog [data-act=post]');
    assert.equal(await p.inputValue('#post [name=title]'), 'Sky Ride');
    assert.equal(await p.inputValue('#post [name=link]'), 'https://example.com/');
    assert.equal(await p.inputValue('#post textarea'), 'Test & play');
    await click('#post button');
    await act('edit');
    await click('#post button');
    await act('confirm');
    await count(10);
    await click('h3 a');
    await act('remove');
    await count(9);
    await act('surprise');
    await p.frameLocator('iframe').locator('canvas').waitFor();
    await act('close');
    await p.setViewportSize({ width: 1280, height: 850 });
    const sky = p.locator('a[href="#play/sky"]');
    await sky.focus();
    await p.keyboard.press('Enter');
    await p.waitForSelector('dialog[open]');
    await testAxe();
    await click('dialog [data-star=sky]');
    await p.waitForSelector('dialog [data-star=sky][aria-pressed=true]');
    await click('dialog summary');
    await click('dialog a[href="#play/sky-turbo"]');
    await p.waitForSelector('dialog [data-star=sky-turbo]');
    await p.keyboard.press('Escape');
    await p.locator('dialog').waitFor({ state: 'hidden' });
    assert(await sky.evaluate((link) => document.activeElement === link));
    await p.goBack();
    assert.equal(await p.locator('dialog[open]').count(), 0);
    await click('a[href="#play/fox-two"]');
    await act('clip');
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0.1, null, {
      timeout: 10000,
    });
    await act('close');
    await p.goto(url + '#play/drive-chill');
    await act('launch');
    await p.frameLocator('iframe').locator('canvas').waitFor();
    await p.goto(url + '#list/Mar/drive,pond');
    await act('accept');
    await count(2);
    assert.deepEqual(errors, []);
    console.log('PASS', engine.name(), url);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
