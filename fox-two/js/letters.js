// The game's own lettering: block letters with corners cut at 45 degrees, the way squadron codes are painted on real jets.
// Each glyph is a width and its strokes on a 7-high grid. The same strokes make the logo in the page and the giant number behind the jet.
import * as THREE from 'three';
const S = 1.3, h = S / 2, GAP = 1.05, RING = [1, 0, 3, 0, 4, 1, 4, 6, 3, 7, 1, 7, 0, 6, 0, 1, 1, 0, 3, 0];
const G = {
  F: [3.7, [0, 7 + h, 0, 0, 3.7 + h, 0], [0, 3.4, 3.2, 3.4]], O: [4, RING], 0: [4, RING], X: [4, [-.35, -1, 4.35, 8], [4.35, -1, -.35, 8]], T: [4, [-h, 0, 4 + h, 0], [2, 0, 2, 7 + h]],
  W: [6, [0, -h, 0, 7, .9, 7, 3, 4.6, 5.1, 7, 6, 7, 6, -h]], A: [4, [0, 7 + h, 0, 1.2, 1.2, 0, 2.8, 0, 4, 1.2, 4, 7 + h], [0, 4.3, 4, 4.3]], U: [4, [0, -h, 0, 6, 1, 7, 3, 7, 4, 6, 4, -h]], S: [4, [4, 2, 4, 1, 3, 0, 1, 0, 0, 1, 0, 2.5, 1, 3.5, 3, 3.5, 4, 4.5, 4, 6, 3, 7, 1, 7, 0, 6, 0, 5]],
  1: [1.3, [0, 1, 1.3, 0, 1.3, 7 + h]], 2: [4, [0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.7, 0, 5.7, 0, 7, 4 + h, 7]], 4: [4, [0, -h, 0, 4.4, 4 + h, 4.4], [3.2, -h, 3.2, 7 + h]], 5: [4, [4 + h, 0, 0, 0, 0, 3, 3, 3, 4, 4, 4, 6, 3, 7, 1, 7, 0, 6, 0, 5.2]],
  6: [4, [4, 1.9, 4, 1, 3, 0, 1, 0, 0, 1, 0, 6, 1, 7, 3, 7, 4, 6, 4, 4.1, 3, 3.1, 0, 3.1]], 7: [4, [-h, 0, 4, 0, 4, 1.2, 1.5, 7 + h]], '-': [1.5, [-.2, 3.5, 1.7, 3.5]], ' ': [1.2],
};
function lay(text) { let x = h; const L = []; for (const c of text.toUpperCase()) { const [w, ...P] = G[c]; for (const p of P) L.push(p.map((v, i) => i % 2 ? v + h : v + x)); x += w + S + GAP; } return { L, w: x - GAP - h, h: 7 + S }; }

export function logo(el, text) { // fill an element with the word as a drawing that takes the text colour
  const { L, w, h: H } = lay(text); el.innerHTML = `<svg viewBox="0 0 ${w.toFixed(2)} ${H}" role="img" fill="none" stroke="currentColor" stroke-width="${S}" stroke-miterlimit="4"><path d="${L.map(p => 'M' + p.map(v => +v.toFixed(2)).join(' ')).join('')}"/></svg>`; el.firstChild.setAttribute('aria-label', text);
}
export function letterMesh(text) { // the same word as flat geometry, one unit high and centred
  const { L, w, h: H } = lay(text), v = [], tri = (...p) => { for (let i = 0; i < 6; i += 2) v.push((p[i] - w / 2) / H, .5 - p[i + 1] / H, 0); };
  for (const p of L) for (let i = 0; i + 3 < p.length; i += 2) {
    const [x0, y0, x1, y1] = p.slice(i, i + 4), l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l * h, ny = (x1 - x0) / l * h; tri(x0 + nx, y0 + ny, x0 - nx, y0 - ny, x1 + nx, y1 + ny); tri(x1 + nx, y1 + ny, x0 - nx, y0 - ny, x1 - nx, y1 - ny);
    if (i + 5 < p.length) { // mitred corner
      const x2 = p[i + 4], y2 = p[i + 5], m = Math.hypot(x2 - x1, y2 - y1), mx = -(y2 - y1) / m * h, my = (x2 - x1) / m * h, s = nx * (x2 - x1) + ny * (y2 - y1) > 0 ? -1 : 1, ax = (nx + mx) * s, ay = (ny + my) * s, k = 2 * h * h / Math.max(.05, ax * ax + ay * ay); tri(x1, y1, x1 + nx * s, y1 + ny * s, x1 + ax * k, y1 + ay * k); tri(x1, y1, x1 + ax * k, y1 + ay * k, x1 + mx * s, y1 + my * s); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.frustumCulled = false; m.userData.w = w / H; return m;
}
