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
  else if (step || invited()) engine.warm();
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
    if (step === 'friends') {
      early = null;
      history.replaceState(null, '', location.pathname + location.search);
      go2('');
    } else if (!step && !pending.n) game.cfg = defaultMatch();
    pending = null;
  }
  unlock();
  if (engine) painted();
  if (state === 'play') { net?.close(); audio.quiet(); }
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
function drawJets() { // the chosen jet's strengths, under the row of jets
  const J = JETS[opt.jet], el = (t, c, s) => { const x = document.createElement(t); if (c) x.className = c; if (s !== undefined) x.textContent = s; return x; };
  if (!$('jets').children.length) for (const k of TYPES) { const l = el('label', 'jet'), r = el('input'); r.type = 'radio'; r.name = 'jet'; r.value = k; r.onchange = () => pickJet(k); const im = el('img'); im.src = `assets/menu/${k}.webp`; im.alt = ''; l.append(r, im, el('b', '', JETS[k].tag), el('span', '', JETS[k].role)); $('jets').append(l); }
  for (const r of $('jets').querySelectorAll('input')) r.checked = r.value === opt.jet; $('jetname').textContent = J.name; $('jetnote').textContent = J.note;
  $('jetstats').replaceChildren(...['Speed', 'Turning', 'Toughness', 'Gun'].flatMap((n, i) => { const m = el('dd'); for (let j = 0; j < 10; j++) m.append(el('i', j < J.bars[i] ? 'on' : '')); m.setAttribute('aria-label', `${J.bars[i]} out of 10`); return [el('dt', '', n), m]; }));
  $('jetswap').hidden = !game.me || game.me.type === opt.jet && game.me.alive;
}
let code = '', step = '', early = null; // step: '' is the first screen, 'friends' and 'solo' are the match set-up that follows it
// each list of match rules becomes a row of buttons, so every choice can be seen without opening anything
for (const k of ['mode', 'bots', 'skill', 'limit']) {
  const s = $(k), f = document.createElement('fieldset'), g = document.createElement('legend'), d = document.createElement('div'); f.className = 'seg'; g.textContent = s.parentElement.firstChild.textContent; s.parentElement.replaceWith(f); s.hidden = true; f.append(g, d, s);
  for (const o of s.options) { const l = document.createElement('label'), r = document.createElement('input'); r.type = 'radio'; r.name = 'rule-' + k; r.value = o.value; r.onchange = () => { s.value = r.value; s.onchange(); rules(); }; l.append(r, o.textContent); d.append(l); }
}

function rules() {
  const { mode, bots, limit } = game.cfg, solo = step === 'solo' || state === 'play' && !net;
  const free = solo && !bots;
  $('rules').textContent = free ? 'Free flight · No opponents' : !bots && mode === 'coop' ? 'Add computer pilots for opponents' :
    `${$('mode').selectedOptions[0].textContent} · ${bots || 'No'} computer pilot${bots === 1 ? '' : 's'} · First to ${limit}`;
  for (const k of ['skill','limit']) $(k).parentElement.hidden = free || k === 'skill' && !bots;
  $('start').firstChild.textContent = free ? 'Free flight' : 'Fly';
}
// the room opens as soon as the link is shown, so whoever made it leads the match even if a friend is flying first
// Keep solo practice and friend matches independent when returning to the menu.
const setups = { solo: defaultMatch(), friends: { ...defaultMatch(), bots: 0 } };
const go2 = s => {
  if (step) setups[step] = { ...game.cfg };
  if (s) {
    game.cfg = { ...setups[s] };
    engine?.warm();
  }
  step = s; if (s === 'friends') { code ||= makeCode(); early ||= rtcNet(code); } else { early?.close(); early = null; } $('match').open = s === 'solo'; refreshMenu(); $('menu').scrollTop = 0; (s ? $('head') : $('name')).focus({ preventScroll: true }); };
function hideMenu() { cancelBind(); menuOpen = false; $('menu').hidden = true; document.activeElement?.blur(); }
function tab(n) { cancelBind(); for (const b of $('tabs').children) { const on = b.dataset.tab === n; b.setAttribute('aria-selected', on); $('tab-' + b.dataset.tab).hidden = !on; } $('menu').dataset.tab = n; $('menu').scrollTop = 0; }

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
export function board() { const t = $('rows'); t.replaceChildren(...[...game.jets.values()].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths).map(e => { const r = document.createElement('tr'); if (e === game.me) r.className = 'me'; for (const v of [e.name + (e.bot ? ' (AI)' : ''), e.fl.J.tag, game.cfg.mode === 'ffa' ? '' : e.team === 'A' ? 'Blue' : 'Red', e.kills, e.deaths]) { const d = document.createElement('td'); d.textContent = v; r.append(d); } return r; })); }
export function status() { const n = 1 + game.peers.size; $('net').textContent = !net ? '' : net.status === 'online' ? (n > 1 ? `${n} pilots online` : net.kind === 'rtc' ? `Room ${net.code}: waiting for friends` : 'Waiting for friends') : net.note || 'Connecting'; }
const link = () => { const u = new URL(location.href); u.hash = net?.code || code; return u.href; };
function refreshMenu() {
  const play = state === 'play', home = !play && !step, inv = invited(), show = (o) => { for (const k in o) $(k).hidden = !o[k]; };
  show({ lobby: home, rtc: !inArtifact && !inv, guest: !inArtifact && inv, roomplay: inArtifact, resume: play, leave: play, restart: play && !net, start: !play && step, back: !play && step, who: play || !step || !opt.name, match: play ? game.isLeader && !game.run : step, matchnote: play && !game.isLeader, invite: play ? net?.kind === 'rtc' : step === 'friends', head: play || step || inv });
  $('resume').textContent = game.run ? 'Resume flight' : 'Back to the fight';
  $('restart').textContent = game.run ? 'Restart run' : 'Restart round';
  $('leave').textContent = game.run ? 'Leave course' : 'Leave battle';
  $('head').textContent = play ? net ? 'Battle in progress' : 'Paused' : step === 'friends' ? 'Play with friends' : step ? 'Play alone' : "You're invited"; $('code2').textContent = net?.code || code; $('link').value = link(); $('code3').textContent = inv; $('here').hidden = play; $('mode').parentElement.querySelectorAll('label')[2].lastChild.textContent = step === 'solo' || play && !net ? 'You vs computer' : 'Us vs computer';
  drawJets(); if (document.activeElement !== $('name')) $('name').value = opt.name; for (const k of ['ctl', 'quality']) $(k).value = opt[k]; $('sens').value = opt.sens; $('vol').value = opt.vol; $('invert').checked = opt.invert; $('full').checked = opt.full; for (const k of ['mode', 'bots', 'skill', 'limit']) { $(k).value = game.cfg[k]; for (const r of document.getElementsByName('rule-' + k)) r.checked = r.value === $(k).value; } rules();
}
const nm = () => ($('name').value.trim() || 'Pilot ' + (Math.random() * 90 + 10 | 0)).slice(0, 16), go = n => {
  if (pending || failed || game.me) { n?.close(); return; }
  audio.start(); lock(); startWith(nm(), n);
};
$('duel').onclick = () => { game.cfg = { ...defaultMatch(), bots: 1, limit: 3 }; go(null); };
$('run').onclick = () => { game.cfg = { ...defaultMatch(), bots: 0, course: true }; go(null); };
$('friends').onclick = () => go2('friends'); $('solo').onclick = $('solo2').onclick = () => go2('solo'); $('back').onclick = () => go2('');
const enter = (c, n = rtcNet(c)) => { if (step !== 'friends') Object.assign(game.cfg, { mode: 'ffa', bots: 0 }); try { history.replaceState(null, '', '#' + c); } catch {} early = null; go(n); };
setInterval(() => { if (!early) return; const k = early.links(); $('here').textContent = k ? `${k} ${k > 1 ? 'friends are' : 'friend is'} already flying in your room.` : early.status === 'online' ? 'Your room is open. Friends can join any time, even after you take off.' : early.note || 'Opening your room'; }, 500);
$('start').onclick = () => step === 'friends' ? enter(code, early || undefined) : go(null); $('accept').onclick = () => enter(invited()); $('decline').onclick = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch {} go2(''); }; addEventListener('hashchange', () => { if (state === 'menu' && !pending) go2(''); });
$('name').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && state === 'menu') { e.preventDefault(); for (const k of ['accept', 'start', 'friends', 'fly']) if ($(k).offsetParent) { $(k).click(); break; } } }; $('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && state === 'menu') { if (pending) cancelLaunch(); else if ($('menu').dataset.tab !== 'play') tab('play'); else if (step) go2(''); } });
// drag the sky to look around the jet
$('menu').addEventListener('pointerdown', e => { if (state !== 'menu' || e.button || e.target.closest('button,input,label,a,summary,p,h1,h2,dl,#tab-controls,#tab-settings,#tab-how')) return; turn.on = 1; $('menu').setPointerCapture(e.pointerId); });
$('menu').addEventListener('pointermove', e => { if (turn.on) { turn.x -= e.movementX * .006; turn.y = cl(turn.y + e.movementY * .004, -.6, .95); } }); for (const k of ['pointerup', 'pointercancel']) $('menu').addEventListener(k, () => { turn.on = 0; });
$('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{5}$/.test(c)) { $('code').focus(); $('code').setCustomValidity('Room codes are 5 letters'); $('code').reportValidity(); return; } enter(c); }; $('code').oninput = () => $('code').setCustomValidity('');

$('fly').onclick = async () => {
  $('fly').disabled = true;
  const n = await roomNet().catch(() => null);
  $('fly').disabled = false;
  if (!n) { go2('solo'); $('head').textContent = 'Live play unavailable · Play alone'; return; }
  go(n);
};
$('resume').onclick = resume; $('copy').onclick = async () => { const u = link(); try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Copied'; } catch { $('link').select(); $('copy').textContent = 'Press ' + (mac ? '⌘C' : 'Ctrl + C'); } setTimeout(() => $('copy').textContent = 'Copy link', 4000); };

$('restart').onclick = () => { game.newRound(); resume(); };
$('leave').onclick = () => {
  if (step) {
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
$('name').onchange = () => { opt.name = nm(); saveOpt(); if (game.me) game.me.name = opt.name; }; for (const k of ['ctl', 'quality']) $(k).onchange = () => { opt[k] = $(k).value; saveOpt(); engine?.settings(k); }; $('sens').oninput = () => { opt.sens = +$('sens').value; saveOpt(); }; $('vol').oninput = () => { opt.vol = +$('vol').value; audio.volume(opt.vol); if (state === 'play' && net && opt.vol) audio.start(); saveOpt(); }; $('invert').onchange = () => { opt.invert = $('invert').checked; saveOpt(); }; audio.volume(opt.vol);
$('full').onchange = () => { opt.full = $('full').checked; saveOpt(); if (!opt.full && document.fullscreenElement) document.exitFullscreen(); else if (state === 'play') full(); }; if (!document.documentElement.requestFullscreen) $('full').parentElement.hidden = true;
for (const b of $('tabs').children) b.onclick = () => tab(b.dataset.tab); bindList($('binds'), $('bindsay')); $('unbind').onclick = resetBinds;
$('ctrlnote').textContent = mac ? 'On a Mac, Ctrl with an arrow key can switch desktops, so avoid holding Ctrl while you roll with the arrows.' : canLock ? 'Left Ctrl is safe to hold while the game is full screen. In a window, Ctrl + W closes the tab.' : 'This browser can\'t stop Ctrl + W from closing the tab, so nose down starts on the down arrow here. Chrome and Edge can use Left Ctrl.';
for (const k of ['mode', 'bots', 'skill', 'limit']) $(k).onchange = () => { const x = { [k]: k === 'mode' ? $(k).value : +$(k).value }; if (game.me) game.setCfg(x); else Object.assign(game.cfg, x); };

// Prepare cloud fields and fetch the selected airframe while the renderer downloads.
export function survey(task = '') {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./survey.js?v=14' + task, import.meta.url), { type: 'module' });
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
