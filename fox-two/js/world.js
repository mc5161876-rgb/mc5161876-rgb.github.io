// The battlefield: 65 km of the real Lyngen Alps in northern Norway. Heights come from one file, so every player's
// machine has bit-identical ground. See assets/CREDITS.md for the data sources.
export const N = 4096, CELL = 16, SIZE = N * CELL, HALF = SIZE / 2, HS = .25;
export const SUN = (() => { const v = [0.62, 0.36, 0.56], l = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2); return v.map(a => a / l); })();
export const height = new Int16Array(N * N);  // quarter metres above the sea, negative under water
export const LN = 1024, lit = new Float32Array(LN * LN); // lowest altitude the sun reaches over each point, for shadows in mid-air

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const at = p => new URL('../assets/' + p, import.meta.url).href, wrap = i => { i &= 2 * N - 1; return i < N ? i : 2 * N - 1 - i; }; // the land mirrors itself past the edge
export async function buildWorld(progress) {
  progress(.02, 'Loading the mountains'); const r = await fetch(at('land.bin')); if (!r.ok) throw new Error('land.bin ' + r.status);
  const total = +r.headers.get('content-length') || 5.3e6, rd = r.body.getReader(), parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(.02 + .55 * Math.min(1, got / total), 'Loading the mountains'); }
  const d = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), M = N * N; if (d.length !== 2 * M) throw new Error('land.bin is incomplete');
  progress(.6, 'Raising the mountains'); await new Promise(r => setTimeout(r));
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const z = d[k] | d[k + M] << 8, e = (z >>> 1) ^ -(z & 1); height[k] = e + (i ? height[k - 1] : 0) + (j ? height[k - N] : 0) - (i && j ? height[k - N - 1] : 0); }
  progress(.7, 'Casting shadows'); await new Promise(r => setTimeout(r)); shade();
}
function shade() { // each pass doubles how far towards the sun the shadow height has looked
  const S = N / LN, C = CELL * S, A = lit, h = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / h, sz = SUN[2] / h, tan = SUN[1] / h; let T = new Float32Array(LN * LN);
  for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) { let m = 0; for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) m += height[(j * S + b) * N + i * S + a]; A[j * LN + i] = Math.max(0, m * HS / (S * S)); }
  let a = A, b = T; for (let k = 0; k < 8; k++) { const t = 2 ** k, fx = sx * t, fz = sz * t, drop = t * C * tan; for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) { const x = i + fx, z = j + fz; let v = a[j * LN + i]; if (x >= 0 && z >= 0 && x < LN - 1 && z < LN - 1) { const xi = x | 0, zi = z | 0, u = x - xi, w = z - zi, q = zi * LN + xi, s = (a[q] * (1 - u) + a[q + 1] * u) * (1 - w) + (a[q + LN] * (1 - u) + a[q + LN + 1] * u) * w - drop; if (s > v) v = s; } b[j * LN + i] = v; } [a, b] = [b, a]; }
  if (a !== A) A.set(a);
}
export function groundAt(x, z) { // metres above sea level, never below the water surface
  const u = (x + HALF) / CELL - .5, v = (z + HALF) / CELL - .5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j; if (!(Math.abs(u) < 1e6 && Math.abs(v) < 1e6)) return 0;
  const a = wrap(i), b = wrap(i + 1), c = wrap(j) * N, d = wrap(j + 1) * N, h = ((height[c + a] * (1 - fx) + height[c + b] * fx) * (1 - fy) + (height[d + a] * (1 - fx) + height[d + b] * fx) * fy) * HS;
  return h > 0 ? h : 0;
}
export function sunAt(p) { // 0 in a mountain's shadow, 1 in sunlight
  const k = SIZE / LN, i = wrap(Math.floor((p.x + HALF) / CELL)) / (N / LN) | 0, j = wrap(Math.floor((p.z + HALF) / CELL)) / (N / LN) | 0, d = (p.y - lit[j * LN + i]) / 60 + .5; return d < 0 ? 0 : d > 1 ? 1 : d;
}
export function clearLine(a, b) { // true when no terrain blocks the segment
  const n = Math.min(80, Math.ceil(a.distanceTo(b) / 120));
  for (let i = 1; i < n; i++) { const t = i / n; if (a.y + (b.y - a.y) * t < groundAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
  return true;
}
