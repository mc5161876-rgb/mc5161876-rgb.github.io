// The lobby works as soon as the small UI modules arrive. WebGL can prepare in parallel.
import { JETS, TYPES, defaultMatch } from './jets.js';
import { logo } from './letters.js';
import { audio } from './audio.js';
import { mac, canLock, codes, bindList, cancelBind, resetBinds } from './binds.js';
import { rtcNet, roomNet, makeCode } from './net.js';

export const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), cl = (x, a, b) => x < a ? a : x > b ? b : x;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('foxtwo.' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('foxtwo.' + k, JSON.stringify(v)); } catch {} } };
const defaults = { name: '', ctl: 'direct', sens: 1, invert: false, quality: 'auto', vol: .7, cam: 0, jet: 'raptor', full: !mac && canLock, bf: 1 };
const saved = store.get('opt', {});
export const opt = { ...defaults };
for (const k in defaults) if (typeof saved[k] === typeof defaults[k]) opt[k] = saved[k];
if (!TYPES.includes(opt.jet)) opt.jet = 'raptor';
if (!saved.bf || opt.ctl !== 'assist') opt.ctl = 'direct';
if (![...$('quality').options].some(o => o.value === opt.quality)) opt.quality = 'auto';
opt.sens = cl(opt.sens, .3, 2.5); opt.vol = cl(opt.vol, 0, 1); opt.cam = +(opt.cam === 1); opt.name = opt.name.slice(0, 16);
export const saveOpt = () => store.set('opt', opt);
export function bestTime(jet, result) {
  const key = 'fjord.' + jet, best = store.get(key, null);
  if (Number.isFinite(best) && best > 0 && !(result < best)) return best;
  if (result) store.set(key, result);
  return result;
}
const inArtifact = !!window.claude?.use && !Q.has('rtc');

export let game = { cfg: defaultMatch() }, state = 'menu', menuOpen = true, net = null;
export const turn = { x: 0, y: 0, on: 0 };
let engine, pending, pausedAt, failed = false;
export const progress = (p, s) => { if (failed) return; $('bar').style.width = Math.round(p * 100) + '%'; $('step').textContent = s; };

for (const e of document.querySelectorAll('[data-logo]')) logo(e, e.dataset.logo);
const invited = () => { const h = location.hash.slice(1).toUpperCase(); return !inArtifact && /^[A-Z]{5}$/.test(h) ? h : ''; };
export const locked = () => document.pointerLockElement === $('hud');
let releasing = false;
export async function lock() {
  if (releasing || failed) return;
  try { await $('hud').requestPointerLock({ unadjustedMovement: true }); }
  catch { try { await $('hud').requestPointerLock(); } catch {} }
}
function unlock() {
  if (!locked() || releasing) return;
  releasing = true;
  document.exitPointerLock();
}
// full screen lets Chrome and Edge hand the game its keys, so holding Ctrl for nose down can't turn into Ctrl + W and close the tab
const full = () => { const R = document.documentElement; if (!opt.full || document.fullscreenElement || !R.requestFullscreen) return; try { R.requestFullscreen({ navigationUI: 'hide' })?.then(() => navigator.keyboard?.lock?.(codes().filter(c => !/^(Mouse|Wheel|Tab|Alt|Escape)/.test(c)))).catch(() => {}); } catch {} };

export function ready(sim, controls) {
  sim.cfg = game.cfg;
  game = sim; engine = controls;
  if (pending) checkLaunch();
  else if (step === 'solo' || step === 'friends' || invited()) engine.warm();
}
export function fail(error) {
  console.error(error);
  if (failed) return;
  failed = true;
  cancelLaunch();
  early?.close(); early = null;
  $('menu').inert = true;
  $('load').hidden = false;
  $('retry').hidden = false;
  $('retry').focus();
  $('step').textContent = /context lost/i.test(error?.message)
    ? 'The graphics connection was lost. Reload to fly again.'
    : /webgl|graphics|float buffer/i.test(error?.message)
    ? 'WebGL 2 is unavailable. Enable graphics acceleration and reload.'
    : 'Flight data didn’t load. Check your connection and retry.';
  $('bar').style.width = 0;
}
function cancelLaunch() {
  if (pending) {
    pending.n?.close();
    if (pending.n && !step && invited()) { history.replaceState(null, '', location.pathname + location.search); go2(''); }
    if (step === 'friends' || step === 'join') {
      early = null;
      history.replaceState(null, '', location.pathname + location.search);
      go2('');
    } else if (!step && !pending.n) game.cfg = defaultMatch();
    pending = null;
  }
  audio.quiet();
  unlock();
  if (engine) painted();
  if (state === 'play') net?.close();
  document.body.classList.remove('launching');
  $('menu').inert = false;
}
export function startWith(name, n) {
  if (game.me || pending || failed) return;
  pending = { name, n };
  if (engine) checkLaunch();
  if (pending) {
    $('sortie').textContent = (game.cfg.course ? 'Fjord run   /   ' : '') + JETS[opt.jet].name;
    $('flight-tip').hidden = !!game.cfg.course;
    $('run-tip').hidden = !game.cfg.course;
    $('menu').inert = true;
    document.body.classList.add('launching');
  }
}
function checkLaunch() {
  const ticket = pending, wait = engine.preflight(ticket.n);
  if (!wait) return launch();
  $('load').hidden = false;
  progress(.86, ticket.n ? 'Synchronizing the terrain' : 'Preparing your jet');
  wait.then(() => { if (ticket === pending) launch(); }, error => { if (ticket === pending) fail(error); });
}
export function painted() {
  if (pending || failed) return;
  $('load').hidden = true;
  document.body.classList.add('rendered');
}
function launch() {
  const { name, n } = pending;
  pending = null;
  net = n; opt.name = name; saveOpt();
  engine.fly(name, n);
  state = document.body.dataset.state = 'play';
  hideMenu();
  document.body.classList.remove('launching');
  $('menu').inert = false;
}
$('cancel').onclick = cancelLaunch;
document.addEventListener('pointerlockchange', () => {
  if (locked()) {
    if (failed || menuOpen && !pending) unlock();
    else full();
  } else if (releasing) {
    // A fast resume can beat the browser's unlock notification. Don't pause twice.
    releasing = false;
    if (pending || !menuOpen) lock();
  } else if (failed) return;
  else if (pending) cancelLaunch();
  else if (state === 'play' && !menuOpen && !Q.has('auto')) openMenu();
});

export function pickJet(k) {
  opt.jet = k; saveOpt();
  if (game.me) game.me.pick = k;
  engine?.select(k);
  drawJets();
}
function drawJets() {
  const jet = JETS[opt.jet];
  if (!$('jets').children.length) for (const k of TYPES) {
    const l = document.createElement('label'), r = document.createElement('input'), im = new Image(), tag = document.createElement('b');
    l.className = 'jet'; r.type = 'radio'; r.name = 'jet'; r.value = k;
    r.setAttribute('aria-label', JETS[k].name);
    r.onchange = () => pickJet(k);
    im.src = 'assets/menu/' + k + '.webp'; im.alt = ''; tag.textContent = JETS[k].tag;
    l.append(r, im, tag); $('jets').append(l);
  }
  for (const r of $('jets').querySelectorAll('input')) r.checked = r.value === opt.jet;
  $('model').textContent = $('jetname').textContent = jet.name;
  $('role').textContent = jet.role;
  $('jetnote').textContent = jet.note;
  const { IR, RDR } = jet.load;
  $('weapons').textContent = `Cannon · ${IR} heat seekers` + (RDR ? ` · ${RDR} radar missile${RDR > 1 ? 's' : ''}` : '');
  $('jetstats').replaceChildren(...['Speed', 'Turning', 'Armor', 'Cannon'].map((n, i) => {
    const row = document.createElement('div'), title = document.createElement('dt'), bar = document.createElement('dd');
    title.textContent = n;
    const track = document.createElement('span'), fill = document.createElement('i'), value = document.createElement('b');
    fill.style.width = jet.bars[i] * 10 + '%'; value.textContent = jet.bars[i] + ' / 10';
    track.append(fill); bar.append(track, value); row.append(title, bar); return row;
  }));
  const best = bestTime(opt.jet);
  $('run-note').textContent = best ? '8 gates · Best ' + best.toFixed(2) + ' s' : 'Race through 8 gates';
  $('jetswap').hidden = !game.me || game.me.type === opt.jet;
  $('jetswap').textContent = game.run ? 'Switches on restart' : 'Switches on respawn';
}
function inspect(show) {
  $('act').hidden = show;
  $('specs').hidden = !show;
  $('menu').classList.toggle('inspecting', show);
  $('inspect').setAttribute('aria-expanded', show);
  $('inspect').querySelector('span').textContent = show ? 'Hide specs' : 'Specs';
}
$('inspect').onclick = () => inspect($('specs').hidden);
$('close-specs').onclick = () => { inspect(false); $('inspect').focus(); };

let code = '', step = '', early = null; // step: '' is the first screen, 'friends' and 'solo' are the match set-up that follows it
// each list of match rules becomes a row of buttons, so every choice can be seen without opening anything
for (const k of ['mode', 'bots', 'skill', 'limit']) {
  const s = $(k), f = document.createElement('fieldset'), g = document.createElement('legend'), d = document.createElement('div'); f.className = 'seg'; g.textContent = s.parentElement.firstChild.textContent; s.parentElement.replaceWith(f); s.hidden = true; f.append(g, d, s);
  for (const o of s.options) { const l = document.createElement('label'), r = document.createElement('input'); r.type = 'radio'; r.name = 'rule-' + k; r.value = o.value; r.onchange = () => { s.value = r.value; s.onchange(); rules(); }; l.append(r, o.textContent); d.append(l); }
}

function rules() {
  const { mode, bots, limit } = game.cfg, solo = step === 'solo' || state === 'play' && !net;
  const free = solo && !bots;
  const type = solo && mode === 'coop' ? 'You vs AI' : $('mode').selectedOptions[0].textContent;
  $('mode').parentElement.hidden = free;
  $('rules').textContent = free ? 'Free flight · No opponents' : !bots && mode === 'coop' ? 'Add computer pilots for opponents' :
    `${type} · ${bots || 'No'} AI pilot${bots === 1 ? '' : 's'} · First to ${limit}`;
  for (const k of ['skill','limit']) $(k).parentElement.hidden = free || k === 'skill' && !bots;
  $('start').firstChild.textContent = free ? 'Start free flight' : 'Start flight';
}
// the room opens as soon as the link is shown, so whoever made it leads the match even if a friend is flying first
// Keep solo practice and friend matches independent when returning to the menu.
const setups = { solo: defaultMatch(), friends: { ...defaultMatch(), bots: 0 } };
const go2 = s => {
  if (step === 'friends' || step === 'solo') setups[step] = { ...game.cfg };
  if (s === 'friends' || s === 'solo') {
    game.cfg = { ...setups[s] };
    engine?.warm();
  }
  step = s;
  if (s === 'friends') { code ||= makeCode(); early ||= rtcNet(code); }
  else { early?.close(); early = null; }
  $('match').open = s === 'solo';
  $('link').classList.remove('manual');
  $('copy').textContent = 'Copy link';
  $('code').setCustomValidity('');
  inspect(false);
  refreshMenu();
  $('menu').scrollTop = 0;
  if (s === 'join') $('code').focus();
  else if (s) $('head').focus({ preventScroll: true });
};
function hideMenu() {
  cancelBind(); menuOpen = false; $('menu').hidden = true; document.activeElement?.blur();
}
const tabs = [...$('tabs').children];
function tab(n) {
  cancelBind();
  inspect(false);
  for (const b of tabs) {
    const on = b.dataset.tab === n;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
    $('tab-' + b.dataset.tab).hidden = !on;
  }
  // Keep Resume next to the current screen, including when Controls opens in flight.
  if (n === 'play') $('context').after($('resume'));
  else $('tab-' + n).querySelector('.pane-head').lastElementChild.before($('resume'));
  $('menu').dataset.tab = n;
  $('menu').scrollTop = 0;
}
$('tabs').onkeydown = e => {
  const i = tabs.indexOf(e.target);
  const index = { ArrowLeft:i - 1, ArrowRight:i + 1, Home:0, End:tabs.length - 1 }[e.key];
  if (index === undefined) return;
  e.preventDefault();
  const b = tabs[(index + tabs.length) % tabs.length]; tab(b.dataset.tab); b.focus();
};
for (const b of document.querySelectorAll('.pane-head .plain')) b.onclick = () => {
  tab('play'); $('play-tab').focus();
};
$('home').onclick = () => {
  tab('play');
  if (state === 'menu' && step) go2('');
};

export function openMenu(t = 'play') {
  if (!menuOpen) pausedAt = performance.now();
  menuOpen = true;
  engine.resetInput();
  $('board').hidden = true; $('menu').hidden = false; tab(t);
  unlock();
  refreshMenu();
}
export function resume() {
  if (!net && game.cfg.over) game.overT += performance.now() - pausedAt;
  hideMenu(); engine.resume(); audio.start(); lock();
}
export function board() {
  const teams = game.cfg.mode !== 'ffa';
  $('team-column').hidden = !teams;
  const jets = [...game.jets.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  $('rows').replaceChildren(...jets.map(e => {
    const row = document.createElement('tr');
    if (e === game.me) row.className = 'me';
    row.insertCell().textContent = e.name + (e.bot ? ' (AI)' : e === game.me ? ' (you)' : '');
    row.insertCell().textContent = e.fl.J.tag;
    if (teams) row.insertCell().textContent = e.team === 'A' ? 'Blue' : 'Red';
    row.insertCell().textContent = e.kills;
    row.insertCell().textContent = e.deaths;
    return row;
  }));
}
export function status() { const n = 1 + game.peers.size; $('net').textContent = !net ? '' : net.status === 'online' ? (n > 1 ? `${n} pilots online` : net.kind === 'rtc' ? `Room ${net.code}: waiting for friends` : 'Waiting for friends') : net.note || 'Connecting'; }
const link = () => { const u = new URL(location.href); u.hash = net?.code || code; return u.href; };
function refreshMenu() {
  const play = state === 'play', home = !play && !step, inv = invited();
  const setup = !play && (step === 'friends' || step === 'solo');
  $('menu').dataset.screen = play ? 'pause' : inv ? 'invite' : step || 'home';
  const visible = {
    lobby: home, rtc: !inArtifact && !inv, guest: !inArtifact && inv, roomplay: inArtifact,
    resume: play, leave: play, restart: play && !net, start: setup, back: !play && step,
    'join-form': !play && step === 'join', practice: !play && !step && !inv,
    match: play ? game.isLeader && !game.run : setup, matchnote: play && !game.isLeader,
    invite: play ? net?.kind === 'rtc' : step === 'friends', head: play || step || inv, context: play
  };
  for (const k in visible) $(k).hidden = !visible[k];
  $('play-tab').textContent = play ? net ? 'Match' : 'Paused' : 'Play';
  $('resume').textContent = net ? 'Return to flight' : 'Resume';
  $('restart').textContent = game.run ? 'Restart run' : 'Restart round';
  $('leave').textContent = 'Return to hangar';
  $('head').textContent = play ? net ? 'Live match' : 'Paused' : step === 'friends' ? 'Play with friends' :
    step === 'solo' ? 'Custom flight' : step === 'join' ? 'Join a room' : 'Flight invitation';
  $('context').textContent = net ? 'Your jet is still flying.' : game.run ? 'Fjord run · ' + game.run.i + ' of 8 gates' :
    game.duel ? 'Quick duel · First to 3' : game.cfg.bots ? 'Custom flight' : 'Free flight';
  $('code2').textContent = net?.code || code;
  $('link').value = link(); $('code3').textContent = inv;
  $('here').hidden = play;
  $('mode').parentElement.querySelectorAll('label')[2].lastChild.textContent = step === 'solo' || play && !net ? 'You vs AI' : 'Co-op';
  drawJets();
  if (document.activeElement !== $('name')) $('name').value = opt.name;
  for (const k of ['ctl','quality','sens','vol']) $(k).value = opt[k];
  for (const k of ['invert','full']) $(k).checked = opt[k];
  for (const k of ['mode', 'bots', 'skill', 'limit']) {
    $(k).value = game.cfg[k];
    for (const r of document.getElementsByName('rule-' + k)) r.checked = r.value === $(k).value;
  }
  readouts();
  rules();
}
function readouts() {
  $('sens-value').value = opt.sens.toFixed(2) + '×';
  $('vol-value').value = Math.round(opt.vol * 100) + '%';
  $('steer-note').textContent = opt.ctl === 'assist' ? 'Move the mouse to aim. The jet banks and turns for you.' : 'Move the mouse sideways to roll. Pull back to turn.';
}
const nm = () => ($('name').value.trim() || 'Pilot ' + (Math.random() * 90 + 10 | 0)).slice(0, 16), go = n => {
  if (pending || failed || game.me) { n?.close(); return; }
  audio.start(); lock(); startWith(nm(), n);
};
$('duel').onclick = () => { game.cfg = { ...defaultMatch(), bots: 1, limit: 3 }; go(null); };
$('run').onclick = () => { game.cfg = { ...defaultMatch(), bots: 0, course: true }; go(null); };
$('friends').onclick = () => go2('friends'); $('solo').onclick = $('solo2').onclick = () => go2('solo'); $('back').onclick = () => go2('');
const enter = (c, n = rtcNet(c)) => { if (step !== 'friends') Object.assign(game.cfg, { mode: 'ffa', bots: 0 }); try { history.replaceState(null, '', '#' + c); } catch {} early = null; go(n); };
setInterval(() => { if (!early) return; const k = early.links(); $('here').textContent = k ? `${k} ${k > 1 ? 'friends are' : 'friend is'} already flying in your room.` : early.status === 'online' ? 'Room open. Share the code or link with friends.' : early.note || 'Opening your room'; }, 500);
$('start').onclick = () => step === 'friends' ? enter(code, early || undefined) : go(null); $('accept').onclick = () => enter(invited()); $('decline').onclick = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch {} go2(''); }; addEventListener('hashchange', () => { if (state === 'menu' && !pending) go2(''); });
$('name').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('name').blur(); } };
$('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
$('join-room').onclick = () => go2('join');
$('practice').onclick = () => {
  tab('play');
  game.cfg = { ...defaultMatch(), bots: 0 };
  go(null);
};
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !menuOpen || e.repeat) return;
  if (pending) cancelLaunch();
  else if (!$('specs').hidden) inspect(false);
  else if ($('menu').dataset.tab !== 'play') tab('play');
  else if (state === 'menu' && step) {
    const previousStep = step;
    go2('');
    $(previousStep === 'join' ? 'join-room' : previousStep).focus();
  } else return;
  e.preventDefault(); e.stopImmediatePropagation();
});
// Drag the live preview without stealing clicks on controls.
$('orbit').onpointerdown = e => {
  if (state !== 'menu' || e.button || !e.isPrimary || e.target === $('reset-view')) return;
  turn.on = 1;
  $('orbit').setPointerCapture(e.pointerId);
};
$('orbit').onpointermove = e => {
  if (!turn.on || !e.isPrimary) return;
  $('orbit').firstElementChild.hidden = true;
  $('reset-view').hidden = false;
  turn.x -= e.movementX * .006;
  turn.y = cl(turn.y + e.movementY * .004, -.6, .95);
};
$('reset-view').onclick = () => {
  turn.x = turn.y = 0;
  $('orbit').firstElementChild.hidden = false;
  $('reset-view').hidden = true;
};
$('orbit').onlostpointercapture = () => { turn.on = 0; };
$('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{5}$/.test(c)) { $('code').focus(); $('code').setCustomValidity('Room codes are 5 letters'); $('code').reportValidity(); return; } enter(c); }; $('code').oninput = () => $('code').setCustomValidity('');

$('fly').onclick = async () => {
  $('fly').disabled = true;
  const n = await roomNet().catch(() => null);
  $('fly').disabled = false;
  if (!n) { go2('solo'); $('head').textContent = 'Live play unavailable · Custom flight'; return; }
  go(n);
};
$('resume').onclick = resume; $('copy').onclick = async () => { const u = link(); try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Copied'; } catch { $('link').classList.add('manual'); $('link').select(); $('copy').textContent = 'Press ' + (mac ? '⌘C' : 'Ctrl + C'); } setTimeout(() => $('copy').textContent = 'Copy link', 4000); };

$('restart').onclick = () => { game.newRound(); resume(); };
$('leave').onclick = () => {
  if (step === 'friends' || step === 'solo') {
    const { mode, bots, skill, limit } = game.cfg;
    setups[step] = { ...defaultMatch(), mode, bots, skill, limit };
  }
  net?.close(); net = null; early = null; code = step = '';
  history.replaceState(null, '', location.pathname + location.search);
  game = engine.leave();
  state = document.body.dataset.state = 'menu';
  $('net').textContent = '';
  $('match').open = false;
  refreshMenu();
};
$('name').onchange = () => { opt.name = nm(); saveOpt(); if (game.me) game.me.name = opt.name; }; for (const k of ['ctl', 'quality']) $(k).onchange = () => { opt[k] = $(k).value; saveOpt(); engine?.settings(k); readouts(); }; $('sens').oninput = () => { opt.sens = +$('sens').value; readouts(); saveOpt(); }; $('vol').oninput = () => { opt.vol = +$('vol').value; readouts(); audio.volume(opt.vol); if (state === 'play' && net && opt.vol) audio.start(); saveOpt(); }; $('invert').onchange = () => { opt.invert = $('invert').checked; saveOpt(); }; audio.volume(opt.vol);
$('full').onchange = () => { opt.full = $('full').checked; saveOpt(); if (!opt.full && document.fullscreenElement) document.exitFullscreen(); else if (state === 'play') full(); }; if (!document.documentElement.requestFullscreen) $('full').parentElement.hidden = true;
for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.tab); bindList($('binds'), $('bindsay')); $('unbind').onclick = resetBinds;
$('ctrlnote').textContent = mac ? 'On a Mac, Ctrl with an arrow key can switch desktops, so avoid holding Ctrl while you roll with the arrows.' : canLock ? 'Left Ctrl is safe to hold while the game is full screen. In a window, Ctrl + W closes the tab.' : 'This browser can\'t stop Ctrl + W from closing the tab, so nose down starts on the down arrow here. Chrome and Edge can use Left Ctrl.';
const groups = [...$('bind-tabs').children];
function bindings(i) {
  cancelBind();
  groups.forEach((b, n) => b.setAttribute('aria-pressed', n === i));
  [...$('binds').children].forEach((el, n) => { el.hidden = i !== n; });
  $('gamepad').hidden = i !== 3;
  $('bindsay').hidden = $('unbind').hidden = $('ctrlnote').hidden = i === 3;
  $('bindsay').textContent = 'Select a key to change it. Each action has two slots.';
}
groups.forEach((b, i) => { b.onclick = () => bindings(i); });
bindings(0);
tab('play');
for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).onchange = () => { const x = { [k]: k === 'mode' ? $(k).value : +$(k).value }; if (game.me) game.setCfg(x); else Object.assign(game.cfg, x); };

// Prepare cloud fields and fetch the selected airframe while the renderer downloads.
export function survey(task = '') {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./survey.js?v=17' + task, import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); data.error ? reject(Error(data.error)) : resolve(data); };
    worker.onerror = () => { worker.terminate(); reject(Error('Survey worker unavailable')); };
  });
}
export const sky = survey('#sky').catch(() => null);
const plane = document.createElement('link');
plane.rel = 'preload'; plane.as = 'fetch'; plane.fetchPriority = 'high'; plane.crossOrigin = 'anonymous';
plane.href = 'assets/jets/' + opt.jet + '.bin'; document.head.append(plane);
refreshMenu();
document.body.dataset.state = 'menu';
