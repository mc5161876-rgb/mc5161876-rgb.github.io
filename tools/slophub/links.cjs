const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
  const b = await chromium.launch(),
    c = await b.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage();
  p.setDefaultTimeout(12000);
  const act = (page, s) =>
    page
      .locator('[data-act="' + s + '"]')
      .first()
      .click();
  await p.goto(url + '#play/pond');
  await act(p, 'remix');
  await p.selectOption('#version', 'pond-turbo');
  await p.click('summary');
  await p.fill('#note', 'Try this / faster & fun <3');
  await act(p, 'review');
  const read = () => p.evaluate(() => navigator.clipboard.readText());
  const review = await read();
  assert(review.includes('#review/pond-turbo/'));
  const q = await b.newPage();
  q.setDefaultTimeout(12000);
  await q.goto(review);
  assert.equal(await q.locator('.box p').textContent(), 'Try this / faster & fun <3');
  await act(q, 'launch');
  await q.frameLocator('iframe').locator('canvas').waitFor();
  await act(q, 'adopt');
  assert.equal(await q.locator('h3').first().innerText(), 'Lily Leap Turbo');
  await q.reload();
  assert.equal(await q.locator('article').count(), 9);
  await p.bringToFront();
  await act(p, 'close');
  await p.click('[data-star=sky]');
  await p.click('[data-star=drive]');
  await p.click('[data-view=friends]');
  await act(p, 'picks');
  await act(p, 'copylist');
  await p.waitForSelector('#toast:not(:empty)');
  const link = await read();
  assert(link.includes('#list/Player/drive,sky'));
  await q.goto(link);
  await act(q, 'accept');
  assert.equal(await q.locator('article').count(), 2);
  await q.goto(url);
  for (const id of ['sky', 'drive', 'crypt', 'pond']) {
    await q.click('a[href="#play/' + id + '"]');
    await act(q, 'launch');
    await q.frameLocator('iframe').locator('canvas').waitFor();
    await q.keyboard.press('Space');
    await q.keyboard.press('Escape');
    await q.waitForSelector('dialog', { state: 'hidden' });
  }
  console.log(
    'PASS independent browsers • review, play, save, reload, list sharing, keyboard, all four games',
    url,
  );
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
