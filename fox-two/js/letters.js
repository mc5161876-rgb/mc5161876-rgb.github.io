// The game's own lettering: block letters with corners cut at 45 degrees, the way squadron codes are painted on real jets.
// Each glyph is a width and its strokes on a 7-high grid.
const S = 1.3, h = S / 2, GAP = 1.05, RING = [1, 0, 3, 0, 4, 1, 4, 6, 3, 7, 1, 7, 0, 6, 0, 1, 1, 0, 3, 0];
const G = {
  F: [3.7, [0, 7 + h, 0, 0, 3.7 + h, 0], [0, 3.4, 3.2, 3.4]], O: [4, RING], X: [4, [-.35, -1, 4.35, 8], [4.35, -1, -.35, 8]], T: [4, [-h, 0, 4 + h, 0], [2, 0, 2, 7 + h]],
  W: [6, [0, -h, 0, 7, .9, 7, 3, 4.6, 5.1, 7, 6, 7, 6, -h]], ' ': [1.2],
};
function lay(text) { let x = h; const L = []; for (const c of text.toUpperCase()) { const [w, ...P] = G[c]; for (const p of P) L.push(p.map((v, i) => i % 2 ? v + h : v + x)); x += w + S + GAP; } return { L, w: x - GAP - h, h: 7 + S }; }

export function logo(el, text) { // fill an element with the word as a drawing that takes the text colour
  const { L, w, h: H } = lay(text); el.innerHTML = `<svg viewBox="0 0 ${w.toFixed(2)} ${H}" role="img" fill="none" stroke="currentColor" stroke-width="${S}" stroke-miterlimit="4"><path d="${L.map(p => 'M' + p.map(v => +v.toFixed(2)).join(' ')).join('')}"/></svg>`; el.firstChild.setAttribute('aria-label', text);
}
