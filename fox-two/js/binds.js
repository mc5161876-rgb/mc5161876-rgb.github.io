// Keybinds: which key or mouse button does what, the names shown on screen, and the list in the Controls tab where players change them.
export const mac = /Mac|iP(hone|ad)/.test(navigator.platform || ''), canLock = !!navigator.keyboard?.lock;
// Outside a Mac, Ctrl + W closes the tab unless the browser can hand the game the keyboard in full screen, so Left Ctrl is only a default where that is covered.
const DOWN = mac || canLock ? 'ControlLeft' : null;
// [id, name, default keys, 1 = held down rather than pressed]
const GROUPS = [
  ['Flying', [['up', 'Nose up', ['Space', 'ArrowUp'], 1], ['down', 'Nose down', [DOWN, 'ArrowDown'], 1], ['rollL', 'Roll left', ['ArrowLeft', 'KeyQ'], 1], ['rollR', 'Roll right', ['ArrowRight', 'KeyE'], 1], ['yawL', 'Steer left', ['KeyA', null], 1], ['yawR', 'Steer right', ['KeyD', null], 1], ['faster', 'Throttle up', ['KeyW', null], 1], ['slower', 'Brake', ['KeyS', null], 1], ['ab', 'Afterburner', ['ShiftLeft', 'ShiftRight'], 1]]],
  ['Weapons', [['fire', 'Fire', ['Mouse0', null], 1], ['zoom', 'Zoom', ['Mouse2', 'KeyZ'], 1], ['gun', 'Cannon', ['Digit1', null]], ['ir', 'Heat seekers', ['Digit2', null]], ['rdr', 'Radar missiles', ['Digit4', null]], ['next', 'Next weapon', ['KeyF', 'WheelUp']], ['prev', 'Previous weapon', ['WheelDown', null]], ['flares', 'Flares', ['Digit3', 'KeyX']], ['target', 'Next target', ['KeyT', 'Mouse1']]]],
  ['View and menus', [['cam', 'Switch camera', ['KeyC', null]], ['look', 'Look around', ['KeyV', null], 1], ['back', 'Look behind', ['KeyB', null], 1], ['board', 'Scores', ['Tab', null], 1], ['binds', 'Show controls', ['KeyK', null]], ['menu', 'Menu', ['KeyP', null]], ['retry', 'Retry Fjord run', ['KeyR', null]]]],
];
const ALL = GROUPS.flatMap(g => g[1]), NAME = Object.fromEntries(ALL.map(a => [a[0], a[1]])), HOLD = new Set(ALL.filter(a => a[3]).map(a => a[0])), DEF = Object.fromEntries(ALL.map(a => [a[0], a[2]]));
const load = () => { try { return JSON.parse(localStorage.getItem('foxtwo.binds')) || {}; } catch { return {}; } };
const ok = x => Array.isArray(x) && x.length === 2 && x.every(c => c === null || typeof c === 'string');
let map = {}, own = load(), byCode = new Map(), layout = null;
function build() { map = {}; byCode = new Map(); for (const id in DEF) { map[id] = ok(own[id]) ? own[id] : DEF[id]; for (const c of map[id]) if (c) byCode.set(c, [...(byCode.get(c) || []), id]); } }
build(); navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; paint(); }).catch(() => {});
function save() { try { Object.keys(own).length ? localStorage.setItem('foxtwo.binds', JSON.stringify(own)) : localStorage.removeItem('foxtwo.binds'); } catch {} build(); paint(); }

const WORDS = { Space: 'Space', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', AltLeft: mac ? 'Left Option' : 'Left Alt', AltRight: mac ? 'Right Option' : 'Right Alt', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', WheelUp: 'Wheel up', WheelDown: 'Wheel down', PageUp: 'Page up', PageDown: 'Page down' };
export const keyName = c => WORDS[c] || (/^Mouse/.test(c) ? 'Mouse ' + (+c.slice(5) + 1) : layout?.get(c)?.toUpperCase() || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '));
export const label = id => map[id].filter(Boolean).map(keyName).join(' or ') || 'not set'; // "3 or X"
export const first = id => { const c = map[id].find(Boolean); return c ? keyName(c) : ''; };
export const actions = c => byCode.get(c) || [];
export const held = (id, keys) => map[id].some(c => c && keys.has(c));
export const codes = () => [...byCode.keys()];

// ---------- the list in the menu
let box, say, wait = null, up = ''; const spots = [];
function paint() {
  for (const s of document.querySelectorAll('[data-bind]')) s.textContent = label(s.dataset.bind); if (!box) return;
  for (const s of spots) { const c = map[s.id][s.i], on = wait === s; s.b.textContent = on ? 'Press a key' : c ? keyName(c) : s.i ? '' : 'Not set'; s.b.className = 'key' + (on ? ' wait' : c ? '' : s.i || map[s.id][1] ? ' none' : ' none bad'); s.b.setAttribute('aria-label', `${NAME[s.id]}, ${s.i ? 'second' : 'first'} key: ${on ? 'press a key' : c ? keyName(c) : 'not set'}`); }
}
const stop = t => { wait = null; if (t !== undefined) say.textContent = t; paint(); };
function put(c) { // give this key to the waiting action, taking it from whichever action had it
  const { id, i } = wait; if (/^Wheel/.test(c) && HOLD.has(id)) { say.textContent = `${NAME[id]} is held down, so it can't go on the wheel.`; return; } if (/^(Meta|OS|CapsLock|Fn|ContextMenu)/.test(c)) { say.textContent = "Your computer uses that key, so the game can't."; return; }
  const lost = []; for (const o in map) if (map[o].includes(c)) { if (o !== id) lost.push(NAME[o]); own[o] = map[o].map(x => x === c ? null : x); } const v = [...(own[id] || map[id])]; v[i] = c; own[id] = v; save(); stop(`${NAME[id]} is now ${keyName(c)}.` + (lost.length ? ` ${lost.join(' and ')} no longer uses it.` : ''));
}
export function bindList(el, note) {
  box = el; say = note; const mk = (t, c, s) => { const x = document.createElement(t); if (c) x.className = c; if (s) x.textContent = s; return x; };
  for (const [g, L] of GROUPS) { const group = mk('div'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', g); box.append(group); for (const [id, n] of L) { const r = mk('div', 'bind'); r.append(mk('span', '', n)); for (const i of [0, 1]) { const b = mk('button'); b.type = 'button'; const s = { id, i, b }; b.onclick = () => { if (wait === s) return; wait = s; say.textContent = `${NAME[id]}: press a key or mouse button. Esc cancels, Backspace clears.`; paint(); }; spots.push(s); r.append(b); } group.append(r); } }
  const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  addEventListener('keydown', e => { if (!wait) return; eat(e); if (e.repeat || !e.code) return; up = e.code; if (e.code === 'Escape') stop('No change.'); else if (e.code === 'Backspace' || e.code === 'Delete') { const { id, i } = wait, v = [...map[id]]; v[i] = null; own[id] = v; save(); stop(`Cleared. ${NAME[id]} is ${label(id)}.`); } else put(e.code); }, true);
  addEventListener('keyup', e => { if (wait || e.code === up) { eat(e); up = ''; } }, true); // so Space doesn't press the button it was just set on
  // a left click counts only on the waiting key itself; anywhere else it cancels and works as usual
  addEventListener('mousedown', e => { if (!wait) return; if (e.button === 0 && e.target !== wait.b) { stop('No change.'); return; } eat(e); const b = e.button; if (b === 0) { const s = wait; s.b.addEventListener('click', eat, { once: true, capture: true }); } put('Mouse' + b); }, true);
  addEventListener('mouseup', e => { if (e.button > 2 && box.offsetParent) e.preventDefault(); }, true);
  addEventListener('contextmenu', e => { if (box.contains(e.target)) e.preventDefault(); });
  addEventListener('wheel', e => { if (wait && e.target === wait.b && e.deltaY) { eat(e); put(e.deltaY < 0 ? 'WheelUp' : 'WheelDown'); } }, { capture: true, passive: false });
  paint();
}
export const cancelBind = () => { if (wait) stop(''); };
export function resetBinds() { own = {}; save(); stop('Every key is back to its default.'); }
