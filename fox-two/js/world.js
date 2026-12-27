// Lyngen Alps. The first solo pass uses a compact survey of the same terrain.
// Multiplayer always uses the original quarter-metre elevations at 16 m spacing.
export const N = 4096, CELL = 16, SIZE = N * CELL, HALF = SIZE / 2, HS = .25;
export const SUN = (() => { const v = [0.62, 0.36, 0.56], l = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2); return v.map(a => a / l); })();

export let height = new Int16Array(1), lit = new Float32Array(1);
export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Height bounds for 512 m squares. The renderer can reject whole grid patches
// below or behind the camera before submitting any of their triangles.
const tiles = 128;
function bounds(hm, n) {
  const box = new Int16Array(2 * tiles * tiles), s = n / tiles;
  for (let z = 0, i = 0; z < n; z += s) for (let x = 0; x < n; x += s) {
    let lo = 32767, hi = 0;
    for (let j = z; j < z + s; j++) for (let k = j * n + x, end = k + s; k < end; k++) {
      const v = hm[k]; lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    box[i++] = Math.max(0, lo); box[i++] = hi;
  }
  return box;
}

export function elevationBox(box, map) {
  const { min, max } = box, r = SIZE / Math.sqrt(map.height.length) * 2, cell = SIZE / tiles;
  const x0 = Math.floor((min.x + HALF - r) / cell), x1 = Math.floor((max.x + HALF + r) / cell);
  const z0 = Math.floor((min.z + HALF - r) / cell), z1 = Math.floor((max.z + HALF + r) / cell);
  let lo = 32767, hi = 0;
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    const k = 2 * (wrap(j, tiles) * tiles + wrap(i, tiles));
    lo = Math.min(lo, map.box[k]); hi = Math.max(hi, map.box[k + 1]);
  }
  min.y = lo * HS - 15; max.y = hi * HS + 15;
}

// Read through to the last byte. A preloaded response can fail after its headers
// arrive, so retry a broken transfer or a temporary server error once.
export async function readAsset(url, packed = false) {
  for (const cache of ['default', 'reload']) {
    try {
      const response = await fetch(url, { cache });
      if (!response.ok) {
        if (cache === 'default' && response.status >= 500) continue;
        throw Error(url + ' ' + response.status);
      }
      const data = packed ? new Response(response.body.pipeThrough(new DecompressionStream('deflate'))) : response;
      return await data.arrayBuffer();
    } catch (e) {
      if (cache === 'reload' || !(e instanceof TypeError)) throw e;
    }
  }
}

export async function readWorld(fine) {
  const n = fine ? N : 512, M = n * n, file = fine ? 'heights.bin' : 'approach.bin';
  const d = new Uint8Array(await readAsset(new URL('../assets/' + file, import.meta.url), true));
  const h = new Int16Array(M), unit = fine ? 1 : 8;
  const prev = new Int16Array(2 * n), mask = prev.length - 1;
  // Inverse of tools/terrain/land.py. Two small values per byte. Larger values
  // use a byte from the middle stream, with rare 16-bit overflows at the end.
  let extra = M / 2, tail = d.length;
  if (tail < extra) throw Error(file + ' is incomplete');
  for (let k = 0; k < M;) {
    let diff = 0;
    for (let x = 0; x < n; x++, k++) {
      let z = d[k >> 1] >> ((k & 1) * 4) & 15;
      if (z === 15) {
        let v = d[extra++];
        if (v === 255) { tail -= 2; v = d[tail] | d[tail + 1] << 8; }
        z += v;
      }
      let e = (z >>> 1) ^ -(z & 1);
      if (fine) {
        const j = k - n;
        e += (5 * prev[(k - 1) & mask] + 5 * prev[(j - 1) & mask] + prev[j & mask]
          + 12 * prev[(j + 1) & mask] + 9 * prev[(j + 2) & mask] + 16) >> 5;
        prev[k & mask] = e;
      }
      diff += e * unit;
      h[k] = diff + (k >= n ? h[k - n] : 0);
    }
  }
  if (extra !== tail) throw Error(file + ' is incomplete');

  // R16F lets the GPU interpolate. Keep the integer collision grid unchanged.
  const lut = new Uint16Array(65536);
  for (let i = -32768; i < 32768; i++) if (i) {
    const power = 31 - Math.clz32(Math.abs(i));
    lut[i & 65535] = (i < 0 ? 32768 : 0) + (power + 12) * 1024 + Math.round(Math.abs(i) * 1024 / 2 ** power);
  }
  const gpu = new Uint16Array(M);
  for (let k = 0; k < M; k++) gpu[k] = lut[h[k] & 65535];
  return { height: h, box: bounds(h, n), gpu, lit: shade(h, n, Math.min(n, 1024)) };
}
export function useWorld(map) { height = map.height; lit = map.lit; }

function shade(hm, n, LN) {
  const S = n / LN, C = SIZE / LN, A = new Float32Array(LN * LN), h = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / h, sz = SUN[2] / h, tan = SUN[1] / h;
  for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) {
    let m = 0;
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) m += hm[(j * S + b) * n + i * S + a];
    A[j * LN + i] = Math.max(0, m * HS / (S * S));
  }
  // Each pass doubles the distance to the next sample along the sun vector.
  let a = A, b = new Float32Array(A.length);
  for (let k = 0; k < 8; k++) {
    const t = 2 ** k, fx = sx * t, fz = sz * t, drop = t * C * tan, dx = fx | 0, dz = fz | 0, u = fx - dx, v = fz - dz;
    b.set(a);
    for (let j = 0; j < LN - 1 - dz; j++) for (let i = 0; i < LN - 1 - dx; i++) {
      const p = j * LN + i, q = p + dz * LN + dx;
      const s = (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + LN] * (1 - u) + a[q + LN + 1] * u) * v - drop;
      if (s > a[p]) b[p] = s;
    }
    [a, b] = [b, a];
  }
  return a;
}

const wrap = (i, n) => { i &= 2 * n - 1; return i < n ? i : 2 * n - 1 - i; };
export function groundAt(x, z, map = height) {
  const n = Math.sqrt(map.length), u = (x + HALF) * n / SIZE - .5, v = (z + HALF) * n / SIZE - .5;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
  const a = wrap(i, n), b = wrap(i + 1, n), c = wrap(j, n) * n, d = wrap(j + 1, n) * n;
  const h = ((map[c + a] * (1 - fx) + map[c + b] * fx) * (1 - fy) + (map[d + a] * (1 - fx) + map[d + b] * fx) * fy) * HS;
  return h > 0 ? h : 0;
}
export function sunAt(p) {
  const n = Math.sqrt(lit.length), i = wrap(Math.floor((p.x + HALF) * n / SIZE), n), j = wrap(Math.floor((p.z + HALF) * n / SIZE), n);
  const d = (p.y - lit[j * n + i]) / 60 + .5;
  return d < 0 ? 0 : d > 1 ? 1 : d;
}
export function clearLine(a, b) { // true when no terrain blocks the segment
  const n = Math.min(80, Math.ceil(a.distanceTo(b) / 120));
  for (let i = 1; i < n; i++) { const t = i / n; if (a.y + (b.y - a.y) * t < groundAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
  return true;
}

// Repeatable wind and cloud fields, shared by the GPU and the missile seeker.
function periodicFbm(size, base, oct, seed) { // tiling value from periodic gradient noise
  const r = rng(seed), out = new Float32Array(size * size);
  let amp = 0.5, f = base;
  for (let o = 0; o < oct && f <= size / 2; o++, f *= 2, amp *= 0.5) {
    const g = new Float32Array(f * f * 2); for (let i = 0; i < f * f; i++) { const a = r() * 6.2831853; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
    // Reuse interpolation weights and gradient indices across each row.
    const ix = new Int32Array(size), next = new Int32Array(size), frac = new Float64Array(size), weight = new Float64Array(size);
    for (let x = 0; x < size; x++) {
      const u = x * f / size, i = u | 0, t = u - i;
      ix[x] = i * 2; next[x] = (i + 1) % f * 2; frac[x] = t; weight[x] = t * t * (3 - 2 * t);
    }
    for (let y = 0; y < size; y++) {
      const top = ix[y] * f, bottom = next[y] * f, fy = frac[y], sy = weight[y];
      for (let x = 0; x < size; x++) {
        const fx = frac[x], sx = weight[x], p = top + ix[x], q = top + next[x], r = bottom + ix[x], s = bottom + next[x];
        const a = g[p]*fx + g[p+1]*fy, b = g[q]*(fx-1) + g[q+1]*fy;
        const c = g[r]*fx + g[r+1]*(fy-1), d = g[s]*(fx-1) + g[s+1]*(fy-1);
        out[y * size + x] += amp * 1.5 * (a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy);
      }
    }
  }
  return out;
}
function makeDetail() { // r: height, g/b: slope, a: second noise
  const S = 512, a = periodicFbm(S, 6, 7, 11), b = periodicFbm(S, 9, 6, 77), d = new Uint8Array(S * S * 4), c = v => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = y * S + x, dx = a[y * S + (x + 1) % S] - a[y * S + (x + S - 1) % S], dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x];
    d[k * 4] = c(a[k] * 0.9 + 0.5); d[k * 4 + 1] = c(dx * 5 + 0.5); d[k * 4 + 2] = c(dy * 5 + 0.5); d[k * 4 + 3] = c(b[k] * 0.9 + 0.5); }
  return d;
}
function makeWeather() { // r: cloud cover, g: how tall the clouds grow, b: valley mist, a: high overcast
  const S = 512, a = periodicFbm(S, 7, 6, 5), b = periodicFbm(S, 2, 3, 8), c = periodicFbm(S, 5, 4, 21), e = periodicFbm(S, 3, 6, 34), d = new Uint8Array(S * S * 4), q = v => Math.max(0, Math.min(255, v * 255));
  for (let i = 0; i < S * S; i++) { d[i * 4] = q(.50 + a[i] * .72 + b[i] * .50); d[i * 4 + 1] = q(.5 + b[i] * .9 + a[i] * .6); d[i * 4 + 2] = q(.5 + c[i] * 1.1); d[i * 4 + 3] = q(.52 + e[i] * 1.05); }
  return d;
}
export const makeSky = () => ({ weather: makeWeather(), detail: makeDetail() });
