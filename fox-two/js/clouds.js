// The clouds as the game rules see them. As in Battlefield 6, a cloud hides a jet and breaks lock-ons, so this has to agree with what is drawn:
// it repeats dens() and the noise behind it from gfx.js, for one point at a time.
import { U, weather, CLOUD_BASE as B, CLOUD_TOP as T } from './gfx.js';
const cl = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
const K = [1597334673, 3812015801, 2798796415], h = [0, 0, 0], wrap = (i, f) => ((i % f) + f) % f;
const hash = (x, y, z, f) => { const n = Math.imul(wrap(x, f), K[0]) ^ Math.imul(wrap(y, f), K[1]) ^ Math.imul(wrap(z, f), K[2]); for (let k = 0; k < 3; k++) h[k] = (Math.imul(n, K[k]) >>> 0) / 4294967295; };
function gradient(x, y, z, f) {
  x *= f; y *= f; z *= f; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = x - X, v = y - Y, w = z - Z, q = t => t * t * t * (t * (t * 6 - 15) + 10), a = q(u), b = q(v), c = q(w); let s = 0;
  for (let k = 0; k < 8; k++) { const i = k & 1, j = k >> 1 & 1, l = k >> 2 & 1; hash(X + i, Y + j, Z + l, f); s += ((h[0] * 2 - 1) * (u - i) + (h[1] * 2 - 1) * (v - j) + (h[2] * 2 - 1) * (w - l)) * (i ? a : 1 - a) * (j ? b : 1 - b) * (l ? c : 1 - c); } return s;
}
function cells(x, y, z, f) {
  x *= f; y *= f; z *= f; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 1;
  for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { hash(X + i, Y + j, Z + k, f); m = Math.min(m, (X + i + h[0] - x) ** 2 + (Y + j + h[1] - y) ** 2 + (Z + k + h[2] - z) ** 2); } return 1 - Math.sqrt(m);
}
function noise(x, y, z) { let a = 0, q = 1; for (let f = 4; f < 65; f *= 2) { a += gradient(x, y, z, f) * q; q *= .55; } a = cl(a * .62 + .5, 0, 1); const A = cells(x, y, z, 4) * .625 + cells(x, y, z, 8) * .25 + cells(x, y, z, 16) * .125; return cl((a - (A - 1)) / (2 - A), 0, 1) * mix(.75, 1, A); }
export function cloudAt(x, y, z) { // 0 in clear air, up to 1 deep inside
  const e = (y - B) / (T - B); if (!weather || e <= 0 || e >= 1) return 0; const W = U.uWind.value, S = 512, u = (x + W.x) / 46000 * S - .5, v = (z + W.y) / 46000 * S - .5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
  const at = k => { const p = (a, b) => weather[(wrap(j + b, S) * S + wrap(i + a, S)) * 4 + k] / 255; return mix(mix(p(0, 0), p(1, 0), s), mix(p(0, 1), p(1, 1), s), t); }, cov = ss(.44, .68, at(0)); if (cov <= .3) return 0;
  const top = mix(.26, .98, cl(at(1) * 1.5 - .35, 0, 1) * cov), prof = ss(0, .10, e) * (1 - ss(top * .35, top, e)); if (cov * prof < .3) return 0;
  const lo = 1 - cov * .68 * prof; return cl((noise((x + W.x) / 5600, y / 5600, (z + W.y) / 5600) * mix(.55, 1, prof) - lo) / (1 - lo), 0, 1);
}
const THICK = .15; // dense enough to swallow a jet once the fine wisps are carved out of the edges
export const inCloud = p => cloudAt(p.x, p.y, p.z) > THICK;
export function cloudBetween(a, b) { // true when either jet is inside a cloud, or at least 300 m of cloud lies between them
  if (Math.min(a.y, b.y) > T || Math.max(a.y, b.y) < B) return false; if (inCloud(a) || inCloud(b)) return true;
  const D = a.distanceTo(b), n = Math.min(60, Math.floor(D / 150)); let m = 0; for (let i = 1; i < n; i++) { const t = i / n; if (cloudAt(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t)) > THICK && (m += D / n) >= 300) return true; } return false;
}
