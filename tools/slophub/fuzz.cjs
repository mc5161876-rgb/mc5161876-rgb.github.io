// Seeded browser checks. Reproduce a failure with SEED=<n> ENGINE=<browser>.
const assert = require('node:assert/strict');
const playwright = require('playwright');
const url = process.env.URL || 'http://127.0.0.1:4387/slophub/';
const engines = process.env.ENGINE ? [process.env.ENGINE] : ['chromium', 'webkit', 'firefox'];
const seeds = process.env.SEED
  ? [Number(process.env.SEED)]
  : Array.from({ length: 10 }, (_, i) => i + 1);
// A route and its close each replace history. WebKit accepts 100 writes per 10 seconds.
const steps = 50;

// Keep the model independent of the app's catalog and router. Dispatch DOM events in
// the page to exercise the router and controls in the same session.
function exercise({ seed, steps }) {
  let rng = seed;
  function pick(items) {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return items[Math.floor((rng / 2 ** 32) * items.length)];
  }
  const find = (selector) => document.querySelector(selector);
  const ids = ['sky', 'drive', 'crypt', 'pond', 'fox-two', 'maw', 'afterlight', 'breakline'];
  const genres = [
    'Arcade',
    'Racing',
    'Action',
    'Casual',
    'Flight',
    'Racing',
    'Adventure',
    'Shooter',
  ];
  const stars = new Set();
  const samples = [
    '🕹️',
    '猫',
    'élan',
    'رحلة',
    '<3',
    ' & ',
    '%',
    '#',
    '/',
    '"',
    '\n',
    'x'.repeat(96),
  ];
  let step, action;
  function check(ok, message) {
    if (!ok) throw Error('seed=' + seed + ' step=' + step + ' action=' + action + ' ' + message);
  }
  function visit(hash, expected) {
    history.replaceState(null, '', '#' + hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    check(find('dialog').open === expected, 'unexpected dialog for ' + hash);
  }

  for (step = 0; step < steps; step++) {
    action = pick(['star', 'filter', 'search', 'list', 'play', 'review', 'invalid']);
    const id = pick(ids);
    const message = 'A' + pick(samples) + pick(samples) + step;
    const search = find('input[type=search]');
    if (action === 'star') {
      find('[data-star="' + id + '"]').click();
      if (!stars.delete(id)) stars.add(id);
    } else if (action === 'filter') {
      find('[data-act=filters]').click();
      const genre = pick(genres);
      const field = find('[name=genre]');
      field.value = genre;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      const shown = [...document.querySelectorAll('article [data-star]')].map(
        (n) => n.dataset.star,
      );
      const expected = ids.filter((_, i) => genres[i] === genre);
      check(String(shown) === String(expected), 'genre ' + genre);
      find('#filters [data-act=reset]').click();
    } else if (action === 'search') {
      search.value = message;
      search.dispatchEvent(new Event('input'));
      check(!find('article') && find('.empty'), 'unexpected search result');
      find('.empty [data-act=reset]').click();
    } else if (action === 'list') {
      visit('list/' + encodeURIComponent(message) + '/' + id + ',unknown,' + id, true);
      check(find('[data-act=accept]') && !find('iframe'), 'invalid list view');
    } else if (action === 'play') {
      visit('play/' + id, true);
      check(find('dialog [data-star]').dataset.star === id, 'wrong game');
    } else if (action === 'review') {
      const game = pick(ids.slice(0, 4)) + pick(['-turbo', '-chill']);
      visit('review/' + game + '/' + encodeURIComponent(message), true);
      check(find('dialog .box p').textContent === message.slice(0, 200), 'changed review text');
    } else {
      visit(pick(['play/no-', 'list/%GG/', 'review/sky-chill/%ZZ', 'other/']) + id, false);
      check(!location.hash, 'invalid link retained');
    }
    if (find('dialog').open) find('dialog .close').click();
    check(!find('iframe,dialog[open]') && !location.hash, 'unclean close');
    const cards = document.querySelectorAll('article [data-star]');
    check(cards.length === ids.length, 'lost cards');
    for (const card of cards)
      check(
        card.getAttribute('aria-pressed') === String(stars.has(card.dataset.star)),
        'star drift',
      );
  }
  return [...stars].sort();
}

async function run(name) {
  const browser = await playwright[name].launch();
  try {
    for (const seed of seeds) {
      const p = await browser.newPage();
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(url);
      const expected = await p.evaluate(exercise, { seed, steps });
      await p.reload();
      const saved = await p
        .locator('article [data-star][aria-pressed=true]')
        .evaluateAll((nodes) => nodes.map((node) => node.dataset.star).sort());
      assert.deepEqual(saved, expected, name + ' seed ' + seed);
      assert.deepEqual(errors, [], name + ' seed ' + seed);
      await p.close();
      console.log('PASS', name, 'seed', seed, steps, 'steps');
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of engines) await run(engine);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
