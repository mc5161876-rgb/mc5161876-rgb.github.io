'use strict';
const $ = (selector) => document.querySelector(selector);
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const escapeHTML = (value) =>
  String(value).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const button = (action, label, symbol = '', style = 'btn') =>
  `<button type="button" class="${style}" data-act="${action}">${symbol ? icon(symbol) : ''}${label}</button>`;
const options = (labels, active) =>
  labels.map((x) => `<option ${x === active ? 'selected' : ''}>${escapeHTML(x)}</option>`).join('');
const fields = (title, name, choices, selected) =>
  `<label class="field">${title}<select name="${name}">${options(choices, selected)}</select></label>`;
const main = $('#games'),
  dialog = $('dialog'),
  panel = $('#panel'),
  search = $('.search input');
const exploreHeading = $('#heading').innerHTML;
const dataKey = 'slophub.preview.v1';
const devices = ['Touch + keyboard', 'Keyboard + mouse'];
const tags = {
  Arcade: '#ffda47',
  Racing: '#ffabdb',
  Action: '#c5afff',
  Casual: '#b8f576',
  Flight: '#95e8ff',
  Adventure: '#ffc894',
  Shooter: '#ffb193',
};
const colors = ['#fab3d6', '#c5baff', '#a1e8fc', '#ffe084', '#b4f68e'];
const modes = ['chill', 'classic', 'turbo'];
const originals = [
  [
    'sky',
    'Cat Pilot',
    'Arcade',
    'Mochi',
    128,
    'Hold Space or touch to climb. Let go to dive. Collect stars and dodge storm clouds. Press P to pause.',
  ],
  [
    'drive',
    'Neon Drift',
    'Racing',
    'Nova',
    246,
    'Change lanes with the arrow keys, A and D, or a tap on either side. Dodge traffic for as long as you can. Press P to pause.',
  ],
  [
    'crypt',
    'Skull Knight',
    'Action',
    'Bones',
    97,
    'Tap either side or press ← or → to start. When an arrow appears over a slime, strike on that side. Press P to pause.',
  ],
  [
    'pond',
    'Lily Leap',
    'Casual',
    'Pip',
    153,
    'Hold Space or touch to aim. Release to jump to the next lily pad. Land in the center for a bonus.',
  ],
].map(([id, title, genre, author, stars, description], i) => ({
  id,
  title,
  genre,
  author,
  stars,
  description,
  color: colors[i],
  art: 'art/' + id + '.webp',
  base: id,
  mode: 'classic',
  model: 'Codex',
  device: 'Touch + keyboard',
}));
const featured = [
  [
    'fox-two',
    'Fox Two',
    'Flight',
    212,
    'flares',
    '../fox-two/',
    'Pick a fighter jet and chase rivals over the fjords. Steer with your mouse, press W for speed and X for flares.',
  ],
  [
    'maw',
    'Stillwave',
    'Racing',
    183,
    'maw',
    '../stillwave/?map=maw',
    'Carry speed from ramp to ramp, surf through a dragon’s jaws and race your ghost into a black hole.',
  ],
  [
    'afterlight',
    'Afterlight',
    'Adventure',
    82,
    'afterlight',
    '../games/afterlight/',
    'Fly a moth-shaped ship and wake twelve creatures with pulses of light. Use W to fly and click to send a pulse.',
  ],
  [
    'breakline',
    'Breakline',
    'Shooter',
    164,
    'void-bloom',
    'https://github.com/mc5161876-rgb/breakline/releases/latest',
    'A first-person arena shooter with solo bot practice. Choose a build on the releases page to play on desktop. Online matches depend on server availability.',
  ],
].map(([id, title, genre, stars, art, url, description]) => ({
  id,
  title,
  author: 'Mario',
  color: colors[4],
  genre,
  stars,
  art: '../x/media/' + art + '.webp',
  clip: '../games/video/' + id + '.mp4',
  url,
  description,
  device: id === 'maw' ? 'Touch + keyboard' : id === 'breakline' ? 'Download' : 'Keyboard + mouse',
  model: id === 'breakline' ? 'Astra 6.3' : 'Opus 5.6',
}));
const remixes = originals.flatMap((g) =>
  ['chill', 'turbo'].map((mode) => ({
    ...g,
    id: g.id + '-' + mode,
    title: g.title + ' ' + (mode === 'turbo' ? 'Turbo' : 'Chill'),
    mode,
    stars: 0,
  })),
);
const builtIn = [...originals, ...featured, ...remixes];
const catalogIds = new Set(builtIn.map((g) => g.id));
const newId = () => crypto.randomUUID?.() ?? Date.now().toString(36);
const list = (v) => (Array.isArray(v) ? v : []);
const catalogList = (ids) => [...new Set(list(ids).filter((id) => catalogIds.has(id)))];
const cleanText = (v, length) =>
  typeof v === 'string' ? v.trim().slice(0, length).toWellFormed() : '';
function localPost({ id, title, description, model, genre, device, url }) {
  if (typeof id !== 'string' || !/^local-[a-z0-9-]+$/.test(id)) return null;
  if (typeof url !== 'string' || typeof genre !== 'string') return null;
  let link;
  try {
    link = new URL(url);
  } catch {
    return null;
  }
  if (link.protocol !== 'https:' || link.username || link.password) return null;
  title = cleanText(title, 42);
  description = cleanText(description, 300);
  if (!title || !description || !Object.hasOwn(tags, genre) || !devices.includes(device))
    return null;
  return {
    id,
    title,
    description,
    genre,
    device,
    model: cleanText(model, 40),
    local: true,
    url: link.href,
    color: colors[0],
    art: 'art/arcade.webp',
    stars: 0,
  };
}
// Recover valid entries individually when a save is incomplete or a game has retired.
function library(raw) {
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {}
  const posts = list(saved?.posts).filter(Boolean).map(localPost).filter(Boolean);
  const friends = [];
  for (const f of list(saved?.friends)) {
    const name = cleanText(f?.name, 22);
    const ids = catalogList(f?.ids);
    if (name && ids.length && typeof f.id === 'string' && /^[a-z0-9-]+$/.test(f.id))
      friends.push({ id: f.id, name, ids });
  }
  const available = new Set([...catalogIds, ...posts.map((g) => g.id)]);
  return {
    revision: Number.isSafeInteger(saved?.revision) ? saved.revision : 0,
    name: cleanText(saved?.name, 22) || 'Player',
    posts,
    friends,
    stars: [...new Set(list(saved?.stars).filter((id) => available.has(id)))],
    remixes: catalogList(saved?.remixes).filter((id) => remixes.some((g) => g.id === id)),
  };
}
let stored = null;
let state = library(null);
let lastBase;
// WebKit can deliver a storage event after the next tab's write. If both
// started at the same revision, keep additions and removals from each.
function reconcile(base, local, incoming) {
  if (incoming.name === base.name) incoming.name = local.name;
  const id = (item) => item.id ?? item;
  for (const field of ['stars', 'remixes', 'posts', 'friends']) {
    const before = new Set(base[field].map(id));
    const here = new Set(local[field].map(id));
    const there = new Set(incoming[field].map(id));
    incoming[field] = [
      ...local[field].filter((item) => !before.has(id(item)) && !there.has(id(item))),
      ...incoming[field].filter((item) => !before.has(id(item)) || here.has(id(item))),
    ];
  }
}
function readLibrary() {
  let raw;
  try {
    raw = localStorage.getItem(dataKey);
  } catch {
    return false;
  }
  if (raw === stored) return false;
  const incoming = library(raw);
  const conflict = lastBase !== undefined && raw && incoming.revision === state.revision;
  if (conflict) reconcile(library(lastBase), state, incoming);
  lastBase = undefined;
  state = incoming;
  stored = raw;
  if (conflict) writeLibrary();
  return true;
}
readLibrary();
const game = (id) => builtIn.find((g) => g.id === id) || state.posts.find((g) => g.id === id);
const stars = (g) => g.stars + Number(state.stars.includes(g.id));
const author = (g) => (g.local ? state.name : g.author);
const face = (g) =>
  `<span class="face" aria-hidden="true" style="--bg:${g.color}">${escapeHTML(Array.from(author(g))[0].toUpperCase())}</span>`;
const urlRoot = location.href.split(/[?#]/)[0];
let view = 'explore',
  sort = 'new',
  genre = '',
  platform = '',
  notifyTimer,
  current,
  currentList;
function toast(message, value) {
  const node = $('#toast');
  (dialog.open ? dialog : document.body).append(node);
  node.textContent = message;
  if (value) {
    const input = document.createElement('input');
    input.className = 'copy';
    input.value = value;
    input.readOnly = true;
    node.append(input);
    input.select();
  }
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => (node.textContent = ''), value ? 15000 : 2400);
}
function writeLibrary() {
  try {
    state.revision++;
    const raw = JSON.stringify(state);
    localStorage.setItem(dataKey, raw);
    lastBase = stored;
    stored = raw;
    return true;
  } catch {
    toast('Storage unavailable. Changes last until you reload or close this tab.');
    return false;
  }
}
function updateLibrary(change) {
  readLibrary();
  const message = change();
  if (writeLibrary() && message) toast(message);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch {
    toast('Select and copy this text', text);
  }
}
function starButton(g) {
  const on = state.stars.includes(g.id);
  return `<button class="star" aria-pressed="${on}" aria-label="Star ${escapeHTML(g.title)}, ${stars(g)} stars" data-star="${g.id}">${icon('star')}${stars(g)}</button>`;
}
function card(g) {
  return `<article class="card">
    <div class="cover"><img src="${g.art}" alt=""><span class="tag" style="--tag:${tags[g.genre]}">${g.genre}</span><span class="play">${icon(g.device === 'Download' ? 'out' : 'play')}</span></div>
    <div class="info"><div><h3><a href="#play/${g.id}" aria-haspopup="dialog">${escapeHTML(g.title)}</a></h3>
    <div class="by">${face(g)}${escapeHTML(author(g))}</div></div>${starButton(g)}</div>
  </article>`;
}
function friendButton(friend, selected) {
  const sameName = state.friends.filter((f) => f.name === friend.name);
  const number = sameName.length > 1 ? ' · ' + (sameName.length - sameName.indexOf(friend)) : '';
  return `<button class="btn small${selected ? ' yellow' : ''}" data-act="list-${friend.id}" aria-pressed="${selected}">${escapeHTML(friend.name)}${number}</button>`;
}
function resetFilters() {
  genre = platform = search.value = '';
  $('#filters').hidden = true;
  $('[data-act=filters]').setAttribute('aria-expanded', false);
  $('#filters').innerHTML =
    fields('Genre', 'genre', ['All genres', ...Object.keys(tags)]) +
    fields('Play on', 'device', ['All devices', ...devices, 'Download']) +
    button('reset', 'Clear filters', '', 'btn small');
}
function render() {
  const query = search.value.trim().toLowerCase();
  const searching = !!query;
  const friends = view === 'friends';
  const starred = view === 'stars';
  const picks = state.friends.find((f) => f.id === currentList);
  $('.hero').hidden = view !== 'explore' || searching;
  $('#heading').setAttribute('aria-level', $('.hero').hidden ? '1' : '2');
  $('#heading').innerHTML = searching
    ? 'Search results'
    : starred
      ? icon('star') + 'Starred'
      : friends
        ? icon('people') + 'Friends'
        : exploreHeading;
  document.querySelectorAll('[data-view]').forEach((b) => {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document
    .querySelectorAll('[data-sort]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.sort === sort));
  const filter = $('[data-act=filters]');
  filter.innerHTML =
    icon('filter') +
    'Filters' +
    (genre || platform ? ' (' + (Number(!!genre) + Number(!!platform)) + ')' : '');
  const extra = $('#extra');
  extra.innerHTML = '';
  if (friends) {
    extra.innerHTML = `<div class="box"><h3>Swap favorites</h3><p>Star a few arcade games and copy your list as a link. Open a friend’s link to add their picks here.</p>
    <div class="row">${button('picks', 'Share my stars', 'share', 'btn purple')}${button('import', 'Add a list', 'add')}</div>
    ${state.friends.length ? `<div class="row">${state.friends.map((f) => friendButton(f, f === picks)).join('')}${picks ? button('unlist', 'Remove list', '', 'text') : ''}</div>` : ''}</div>`;
  }
  const source = starred
    ? state.stars.map(game)
    : friends
      ? (picks?.ids || []).map(game)
      : [...state.posts, ...state.remixes.map(game), ...originals, ...featured];
  const games = source.filter(
    (g) =>
      g &&
      (!genre || g.genre === genre) &&
      (!platform || g.device === platform) &&
      [g.title, g.genre, author(g), g.model, g.description].join(' ').toLowerCase().includes(query),
  );
  if (sort === 'stars') games.sort((a, b) => stars(b) - stars(a));
  $('#count').textContent = games.length + (games.length === 1 ? ' game' : ' games');
  const filtered = genre || platform || query;
  main.innerHTML =
    games.map(card).join('') ||
    (friends && !picks
      ? ''
      : `<div class="empty"><h3>${filtered ? 'No games match that search.' : 'Your favorites go here.'}</h3>
    <p>${filtered ? 'Try another title or clear your filters.' : 'Tap the star on a game to save it on this device.'}</p>
    ${filtered ? button('reset', 'Clear search and filters') : button('explore', 'Explore games', 'gamepad', 'btn yellow')}</div>`);
  if ($('.hero').hidden)
    document.querySelectorAll('#shelf h3').forEach((h) => h.setAttribute('aria-level', '2'));
}
function navigate(next) {
  view = next;
  currentList = state.friends[0]?.id;
  resetFilters();
  render();
  window.scrollTo(0, 0);
}
function syncLibrary() {
  if (!readLibrary()) return;
  if (!state.friends.some((f) => f.id === currentList)) currentList = state.friends[0]?.id;
  render();
  // Updating the star in place keeps the active game and unsaved forms intact.
  const star = panel.querySelector('[data-star]');
  if (!star) return;
  const g = game(star.dataset.star);
  if (!g) return hidePanel();
  const focused = star === document.activeElement;
  star.outerHTML = starButton(g);
  if (focused) panel.querySelector('[data-star]').focus({ preventScroll: true });
}
window.addEventListener('storage', (e) => {
  if (e.key === dataKey || e.key === null) syncLibrary();
});
window.addEventListener('pageshow', syncLibrary);
let opener;
function openPanel(title, body, wide = false) {
  if (!dialog.open)
    opener = main.contains(document.activeElement) ? document.activeElement.hash : null;
  $('#toast').textContent = '';
  dialog.classList.toggle('wide', wide);
  panel.innerHTML =
    `<div class="row"><h2 id="dialog-title">${escapeHTML(title)}</h2><button aria-label="Close" class="close" data-act="close">${icon('close')}</button></div>` +
    body;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('.close').focus({ preventScroll: true });
}
function hidePanel() {
  dialog.close();
  // Starring inside the dialog can replace or remove the original card.
  if (opener) {
    const link = main.querySelector(`a[href="${opener}"]`);
    (link || $('nav [aria-current]')).focus({ preventScroll: true });
    opener = null;
  }
  $('#toast').textContent = '';
  panel.replaceChildren();
  current = null;
  review = null;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}
let review;
function openGame(g) {
  if (review?.id !== g.id) review = null;
  current = g;
  const variants = g.base ? [game(g.base), ...remixes.filter((r) => r.base === g.base)] : [];
  const launch = g.base
    ? button('launch', 'Play now', 'play', 'btn yellow')
    : `<a class="btn yellow" href="${escapeHTML(g.url)}" target="_blank" rel="noopener noreferrer">${icon('out')}${g.device === 'Download' ? 'Get Breakline' : g.local ? 'Open game' : 'Play now'}</a>`;
  const metadata = [g.genre, g.device, g.model ? 'Made with ' + escapeHTML(g.model) : ''].filter(
    Boolean,
  );
  openPanel(
    g.title,
    `
    <div class="meta"><div class="row">${face(g)}${escapeHTML(author(g))}</div>${starButton(g)}<span class="subtitle">${metadata.join(' · ')}</span></div>
    ${review ? `<div class="box"><h3>Review a remix</h3><p>${escapeHTML(review.note)}</p><div class="row">${button('adopt', 'Add to my arcade', 'add', 'btn yellow')}${button('close', 'Skip', '', 'text')}</div></div>` : ''}
    ${g.local ? `<p>External site · ${escapeHTML(new URL(g.url).host)}</p>` : ''}
    <div class="stage"><img src="${g.art}" alt="">${launch}</div>
    <p>${escapeHTML(g.description)}</p>
    <div class="row" id="actions">
      ${g.base ? button('remix', 'Remix', 'remix', 'btn purple') : ''}
      ${g.mode && g.mode !== 'classic' && !review && !state.remixes.includes(g.id) ? button('adopt', 'Add to my arcade', 'add') : ''}
      ${g.clip ? button('clip', 'Watch clip', 'play') : ''}
      ${g.local ? button('remove', 'Remove from device') : button('copy', 'Copy link', 'share')}
    </div>
    ${
      g.base
        ? `<details ${g.id !== g.base ? 'open' : ''}><summary>Remix tree</summary><div class="row">${variants
            .sort((a, b) => modes.indexOf(a.mode) - modes.indexOf(b.mode))
            .map((v) =>
              v.id === g.id
                ? `<strong>${v.mode} (current)</strong>`
                : `<a href="#play/${v.id}">${v.mode}</a>`,
            )
            .join(' / ')}</div>
      <p class="subtitle">Chill and Turbo both branch from the original game. Copy a link to share a version for review.</p></details>`
        : ''
    }
    ${g.local ? '' : `<p class="subtitle">Preview · Star counts are examples. Your stars are saved on this device.</p>`}
  `,
    true,
  );
}
function fitPlayer() {
  if (document.fullscreenElement) return;
  const player = panel.querySelector('.stage :is(iframe, video)');
  if (!player) return;
  const box = player.getBoundingClientRect();
  const bounds = dialog.getBoundingClientRect();
  if (box.top < bounds.top + 8 || box.bottom > bounds.bottom - 8)
    dialog.scrollTop += (box.top + box.bottom - bounds.top - bounds.bottom) / 2;
}
window.addEventListener('resize', fitPlayer);
function focusGame(frame) {
  frame.focus({ preventScroll: true });
  frame.contentDocument?.querySelector('canvas')?.focus({ preventScroll: true });
}
document.addEventListener('fullscreenchange', () => {
  const frame = panel.querySelector('iframe');
  if (frame) focusGame(frame);
  fitPlayer();
});
function launch() {
  const g = current;
  $('.stage').innerHTML =
    `<iframe title="${g.title}" src="play/${g.base}.html?mode=${g.mode}" allow="fullscreen"></iframe>`;
  const frame = $('iframe');
  frame.addEventListener('load', () => {
    if (!frame.isConnected) return;
    if (!frame.contentDocument?.querySelector('canvas')) {
      frame.parentElement.innerHTML = button('launch', 'Retry game', 'play', 'btn yellow');
      $('[data-act=expand]')?.remove();
      toast('The game couldn’t load. Try again.');
      return;
    }
    focusGame(frame);
    fitPlayer();
    frame.contentDocument.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) hidePanel();
    });
  });
  if (frame.requestFullscreen && document.fullscreenEnabled)
    $('#actions').insertAdjacentHTML('afterbegin', button('expand', 'Fullscreen', 'expand'));
}
function remix(base) {
  const g = game(base);
  openPanel(
    'Remix ' + g.title,
    `<p>Try a different speed. Chill slows things down and Turbo speeds them up. Your high score stays separate in each version.</p>
  <div class="row">${button('try-' + base + '-chill', 'Play Chill', 'play', 'btn yellow')}${button('try-' + base + '-turbo', 'Play Turbo', 'play', 'btn yellow')}</div>
  <div class="box"><h3>Make it yours</h3><p>Pick a version to post to your arcade on this device, or copy its link for a friend to try.</p>
  <div class="row"><select aria-label="Version" id="version"><option value="${base}-chill">Chill</option><option value="${base}-turbo" ${current?.mode === 'turbo' ? 'selected' : ''}>Turbo</option></select>
  ${button('publish', 'Post to my arcade', 'add', 'btn purple')}${button('proposal', 'Copy link', 'share')}</div></div>
  <details><summary>Request a review</summary>
  <p>Write a note about the selected speed. Anyone with the link can read it, play the remix and save their own copy.</p>
  <label class="field">Review note<textarea id="note" rows="2" maxlength="200" placeholder="Can you beat my score at this speed?"></textarea></label>
  ${button('review', 'Copy review link', 'share')}</details>
  ${button('try-' + base, 'Back to original', '', 'text')}`,
  );
}
let postFields = {};
dialog.addEventListener('input', (e) => {
  if (e.target.form?.id === 'post') postFields = Object.fromEntries(new FormData(e.target.form));
});
function post() {
  openPanel(
    'Post a game',
    `<p>Add your own game link or start with a remix. Posts in this preview are visible only in this browser.</p>
  <div class="row">${button('choose', 'Remix a game', 'remix', 'btn yellow')}${button('prompt', 'Start with AI', 'spark')}</div>
  <form id="post"><label class="field">Game title<input name="title" maxlength="42" required pattern=".*\\S.*" placeholder="My game"></label>
  <label class="field">Game URL<input name="link" type="url" required maxlength="600" placeholder="https://…" pattern="https://.+"></label>
  <label class="field">How to play<textarea name="description" required maxlength="300" rows="2"></textarea></label>
  ${fields('Genre', 'genre', Object.keys(tags))}
  ${fields('Controls', 'device', devices)}
  <label class="field">AI used<input name="model" maxlength="40" placeholder="Claude, ChatGPT, …"></label>
  <button class="btn purple">Preview post</button></form>`,
  );
  for (const [name, value] of Object.entries(postFields))
    $('#post').elements.namedItem(name).value = value;
}
function friendLink(link) {
  try {
    const url = new URL(link);
    if (
      url.origin !== location.origin ||
      !['./', 'index.html', 'drip.html', 'pixel.html', 'mix.html'].some(
        (path) => new URL(path, location.href).pathname === url.pathname,
      ) ||
      !url.hash.startsWith('#list/')
    )
      return null;
    const [, who, selection] = url.hash.split('/');
    const name = cleanText(decodeURIComponent(who), 22);
    const ids = catalogList(selection.split(','));
    return name && ids.length ? { name, ids } : null;
  } catch {
    return null;
  }
}
let pendingList, draft;
function reviewList(list) {
  pendingList = list;
  openPanel(
    list.name + '’s picks',
    `<p>Shared list · ${list.ids.map((id) => game(id).title).join(', ')}</p><p>Save this snapshot under Friends on this device.</p>${button('accept', 'Save list', 'people', 'btn purple')}`,
  );
}
function route() {
  const hash = location.hash;
  if (hash.startsWith('#review/')) {
    const [, id, encoded] = hash.split('/');
    const g = remixes.find((item) => item.id === id);
    if (g && encoded) {
      try {
        const note = decodeURIComponent(encoded).slice(0, 200).toWellFormed();
        review = { id, note };
        return openGame(g);
      } catch {
        /* Show the unavailable-link message below. */
      }
    }
  }
  if (hash.startsWith('#play/')) {
    const g = game(hash.slice(6));
    if (g) return openGame(g);
  }
  if (hash.startsWith('#list/')) {
    const list = friendLink(location.href);
    if (list) return reviewList(list);
  }
  hidePanel();
  if (hash) toast('That arcade link is unavailable.');
}
function showGame(id) {
  history.replaceState(null, '', '#play/' + id);
  openGame(game(id));
}
function act(action) {
  if (action.startsWith('try-')) return showGame(action.slice(4));
  if (action.startsWith('mix-')) return remix(action.slice(4));
  if (action.startsWith('list-')) {
    currentList = action.slice(5);
    render();
    $(`[data-act="${action}"]`)?.focus({ preventScroll: true });
    return;
  }
  switch (action) {
    case 'explore':
      hidePanel();
      navigate('explore');
      break;
    case 'close':
      hidePanel();
      break;
    case 'filters':
      $('#filters').hidden = !$('#filters').hidden;
      $('[data-act=filters]').setAttribute('aria-expanded', !$('#filters').hidden);
      break;
    case 'reset':
      resetFilters();
      render();
      $('[data-act=filters]').focus();
      break;
    case 'surprise': {
      const pool = originals.filter((g) => g.base !== current?.base);
      showGame(pool[Math.floor(Math.random() * pool.length)].id);
      launch();
      break;
    }
    case 'launch':
      launch();
      break;
    case 'expand': {
      const frame = $('iframe');
      focusGame(frame);
      frame.requestFullscreen().catch(() => toast('Fullscreen isn’t available here.'));
      break;
    }
    case 'clip':
      $('.stage').innerHTML =
        `<video controls autoplay playsinline muted src="${current.clip}"></video>`;
      fitPlayer();
      $('[data-act=clip]').outerHTML = button('try-' + current.id, 'Back to game', 'gamepad');
      break;
    case 'copy':
      copy(urlRoot + '#play/' + current.id);
      break;
    case 'remix':
      remix(current.base);
      break;
    case 'proposal':
      copy(urlRoot + '#play/' + $('#version').value);
      break;
    case 'review': {
      const note = $('#note').value.trim() || 'Try this speed and see how far you can get.';
      copy(urlRoot + '#review/' + $('#version').value + '/' + encodeURIComponent(note));
      break;
    }
    case 'adopt':
    case 'publish': {
      const id = action === 'adopt' ? current.id : $('#version').value;
      hidePanel();
      updateLibrary(() => {
        state.remixes = [id, ...state.remixes.filter((x) => x !== id)];
        sort = 'new';
        navigate('explore');
        return 'Remix posted on this device';
      });
      break;
    }
    case 'post':
      post();
      break;
    case 'choose':
      openPanel(
        'Choose a game',
        `<p>Pick a starting point for your remix.</p>` +
          originals.map((g) => button('mix-' + g.id, g.title, 'remix')).join(''),
      );
      break;
    case 'prompt':
      openPanel(
        'Make your first game',
        `<p>Copy this starter prompt into your AI app. Change the idea, test the game, then ask the app to help put it online.</p>
      <label class="field">Your prompt<textarea id="idea" rows="6" maxlength="1200">Build an original arcade game where a tiny astronaut collects lost satellites. Make it one HTML file with keyboard and touch controls, a score, and a restart button.</textarea></label>
      <div class="row">${button('copyidea', 'Copy prompt', 'share', 'btn purple')}${button('post', 'I have a link')}</div>`,
      );
      break;
    case 'copyidea':
      copy($('#idea').value);
      break;
    case 'edit':
      post();
      break;
    case 'confirm': {
      const post = draft;
      draft = null;
      postFields = {};
      hidePanel();
      updateLibrary(() => {
        state.posts.unshift(post);
        sort = 'new';
        navigate('explore');
        return 'Posted to your arcade on this device';
      });
      break;
    }
    case 'remove': {
      const removed = current.id;
      hidePanel();
      updateLibrary(() => {
        state.posts = state.posts.filter((p) => p.id !== removed);
        state.stars = state.stars.filter((id) => id !== removed);
        render();
      });
      break;
    }
    case 'profile':
      openPanel(
        'Your profile',
        `<p>${state.stars.length} starred · ${state.posts.length} game links · ${state.remixes.length} remixes</p>
        <form id="profile"><label class="field">Display name<input name="name" value="${escapeHTML(state.name)}" maxlength="22" required></label>
        <p class="subtitle">This name appears on your local posts and in links to your starred list. Use a nickname.</p>
        <button class="btn purple">Save name</button></form>
        ${state.remixes.length ? `<div class="box"><h3>My remixes</h3>${state.remixes.map((id) => `<div class="row end"><a href="#play/${id}">${game(id).title}</a>${button('forget-' + id, 'Unpost', '', 'text')}</div>`).join('')}</div>` : ''}
        ${button('about', 'About this preview', '', 'text')}`,
      );
      break;
    case 'about':
      openPanel(
        'About SlopHub',
        `<p>SlopHub is a playable preview of an arcade for games people make with AI.</p>
        <p>Try a game, star it, or use Remix to change its speed. Share a version with a link. Your friend can play it and add it to their own arcade.</p>
        <p>The four arcade profiles and star counts are examples. Your stars, nickname, lists and posts live in this browser. No account is needed.</p>
        <p>Friends links include your display name and starred catalog games. They don’t include your own external game links.</p>${button('surprise', 'Surprise me', 'dice', 'btn yellow')}`,
      );
      break;
    case 'picks': {
      const ids = catalogList(state.stars);
      if (!ids.length)
        return openPanel(
          'Star a game first',
          `<p>Tap a star on a catalog game. Personal game links stay on your device.</p>${button('explore', 'Explore games', 'gamepad', 'btn yellow')}`,
        );
      openPanel(
        'Share my stars',
        `<p>Your link includes the name <strong>${escapeHTML(state.name)}</strong> and these games. Personal game links stay private.</p>
        <div class="box">${ids.map((id) => game(id).title).join(', ')}</div>
        <div class="row">${button('copylist', 'Copy list link', 'share', 'btn purple')}${button('profile', 'Edit name')}</div>`,
      );
      break;
    }
    case 'copylist':
      copy(
        urlRoot +
          '#list/' +
          encodeURIComponent(state.name) +
          '/' +
          catalogList(state.stars).join(','),
      );
      break;
    case 'import':
      openPanel(
        'Add a friend’s list',
        `<form id="import"><label class="field">Paste their SlopHub link<input type="url" name="link" required maxlength="1200"></label><button class="btn purple">View list</button></form>`,
      );
      break;
    case 'accept': {
      const picks = pendingList;
      hidePanel();
      updateLibrary(() => {
        state.friends = [
          { ...picks, id: newId() },
          ...state.friends.filter(
            (f) => f.name !== picks.name || String(f.ids) !== String(picks.ids),
          ),
        ];
        navigate('friends');
      });
      break;
    }
    case 'unlist': {
      const removed = currentList;
      updateLibrary(() => {
        state.friends = state.friends.filter((f) => f.id !== removed);
        navigate('friends');
      });
      break;
    }
    default:
      if (action.startsWith('forget-')) {
        updateLibrary(() => {
          state.remixes = state.remixes.filter((id) => id !== action.slice(7));
          render();
          if ($('#profile')) act('profile');
        });
      }
  }
}
document.addEventListener('click', (e) => {
  // Changing the speed within a dialog shouldn't stack another game on Back.
  const variant = e.target.closest('dialog details a[href^="#play/"]');
  if (variant && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    return showGame(variant.hash.slice(6));
  }
  const b = e.target.closest('button');
  if (!b) return;
  const { view: next, act: action, sort: order, star } = b.dataset;
  if (next) navigate(next);
  if (action) act(action);
  if (order) {
    sort = order;
    render();
  }
  if (star) {
    const inDialog = dialog.contains(b);
    const adding = b.getAttribute('aria-pressed') === 'false';
    updateLibrary(() => {
      const g = game(star);
      if (!g) return hidePanel();
      state.stars = state.stars.filter((id) => id !== star);
      if (adding) state.stars.unshift(star);
      const selector = '[data-star="' + star + '"]';
      const active = panel.querySelector(selector);
      if (active) active.outerHTML = starButton(g);
      render();
      const focus = (inDialog ? panel : main).querySelector(selector);
      (focus || $('[data-view=stars]')).focus({ preventScroll: true });
      return adding ? 'Saved to Starred' : 'Removed from Starred';
    });
  }
});
dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  hidePanel();
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) hidePanel();
});
dialog.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
  if (form.id === 'profile') {
    if (!values.name) return toast('Enter a nickname.');
    hidePanel();
    updateLibrary(() => {
      state.name = values.name;
      render();
      return 'Profile saved';
    });
  }
  if (form.id === 'import') {
    const list = friendLink(values.link);
    if (list) reviewList(list);
    else toast('Paste a SlopHub list link from this site.');
  }
  if (form.id === 'post') {
    if (!values.title || !values.description) return toast('Add a title and instructions.');
    postFields = Object.fromEntries(new FormData(form));
    draft = localPost({ ...values, id: 'local-' + newId(), url: values.link });
    if (!draft) return toast('Use an HTTPS link without login details.');
    openPanel(
      'Review your post',
      `<h3>${escapeHTML(draft.title)}</h3><p>${escapeHTML(draft.description)}</p>
    <p>${draft.genre} · ${draft.device}</p>
    <a class="btn yellow" href="${escapeHTML(draft.url)}" target="_blank" rel="noopener noreferrer">Test on ${escapeHTML(new URL(draft.url).host)} ${icon('out')}</a>
    <p>This adds a link to your arcade on this device only.</p>
    <div class="row">${button('edit', 'Edit')}${button('confirm', 'Post to my arcade', 'add', 'btn purple')}</div>`,
    );
  }
});
$('#filters').addEventListener('change', (e) => {
  const value = e.target.selectedIndex ? e.target.value : '';
  if (e.target.name === 'genre') genre = value;
  else platform = value;
  render();
});
search.addEventListener('input', render);
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !dialog.open && e.target !== search && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    search.focus();
  }
});
window.addEventListener('hashchange', route);
resetFilters();
render();
route();
