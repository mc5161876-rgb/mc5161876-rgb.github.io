// The battlefield: one deterministic island heightmap, built the same way on every player's machine.
// Only + - * / sqrt and integer hashing are used, so every browser gets bit-identical terrain.
export const N = 1024, CELL = 64, SIZE = N * CELL, HALF = SIZE / 2;
export const SUN = (() => { const v = [0.62, 0.40, 0.56], l = Math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2); return v.map(a => a / l); })();
export const height = new Float32Array(N * N);
export const bake = new Uint8Array(N * N * 4); // r: sun shadow, g: ambient occlusion, b: water flow, a: forest

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = new Uint8Array(512);
{ const r = rng(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const GX = [1, -1, 1, -1, 1.41421356, -1.41421356, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1.41421356, -1.41421356];
export function noise(x, y) { // gradient noise, about -1..1
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (h, a, b) => GX[h & 7] * a + GY[h & 7] * b;
  const a = g(P[P[X] + Y], fx, fy), b = g(P[P[X + 1] + Y], fx - 1, fy), c = g(P[P[X] + Y + 1], fx, fy - 1), d = g(P[P[X + 1] + Y + 1], fx - 1, fy - 1);
  return (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v);
}
export function fbm(x, y, o) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; } return s; }
function ridged(x, y, o) { let s = 0, a = 0.55, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise(x, y)) * 1.25; if (n < 0) n = 0; n *= n * w; w = Math.min(1, n * 1.9); s += n * a; x = x * 2.07 + 5.3; y = y * 2.07 + 11.9; a *= 0.5; } return s; }
const ss = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

export async function buildWorld(progress) {
  const tick = () => new Promise(r => setTimeout(r));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1;
      const wx = fbm(u * 2.1 + 3, v * 2.1, 4), wy = fbm(u * 2.1 - 7, v * 2.1 + 9, 4);
      const r = Math.sqrt(u * u + v * v);
      const isl = 0.55 + fbm(u * 1.7 + wx * 0.7 + 1.3, v * 1.7 + wy * 0.7 + 4.1, 5) * 1.5 - ss(0.35, 1.0, r) * 1.15;
      const land = ss(0.02, 0.42, isl);
      const mm = ss(0.22, 0.72, isl + fbm(u * 3 + 20, v * 3 + 2, 3) * 0.55);
      const m = ridged(u * 3.4 + wx * 0.8, v * 3.4 + wy * 0.8, 7);
      const hills = 0.5 + fbm(u * 11, v * 11, 5);
      let h = -260 + ss(-0.35, 0.05, isl) * 262 + land * (40 + hills * 260) + mm * m * 2750;
      height[j * N + i] = h;
    }
    if (j % 64 === 63) { progress(0.4 * j / N, 'Raising mountains'); await tick(); }
  }
  await erode(progress, tick);
  bakeLight(); progress(0.95, 'Casting shadows'); await tick();
}

async function erode(progress, tick) {
  // Particle erosion: raindrops carve gullies and fill valley floors.
  const S = 1 / 2600, H = height; for (let i = 0; i < H.length; i++) H[i] *= S;
  const r = rng(4477), R = 3, bo = [], bw = []; let sum = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.sqrt(x * x + y * y); if (d < R) { bo.push(y * N + x); bw.push(1 - d / R); sum += 1 - d / R; } }
  for (let i = 0; i < bw.length; i++) bw[i] /= sum;
  const flow = new Float32Array(N * N), DROPS = 210000;
  for (let n = 0; n < DROPS; n++) {
    let x = 5 + r() * (N - 11), y = 5 + r() * (N - 11), dx = 0, dy = 0, sp = 1, w = 1, sed = 0;
    if (H[(y | 0) * N + (x | 0)] < 0.004) continue;
    for (let s = 0; s < 48; s++) {
      const xi = x | 0, yi = y | 0, k = yi * N + xi, fx = x - xi, fy = y - yi;
      const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
      const gx = (b - a) * (1 - fy) + (d - c) * fy, gy = (c - a) * (1 - fx) + (d - b) * fx;
      const h0 = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
      dx = dx * 0.06 - gx * 0.94; dy = dy * 0.06 - gy * 0.94;
      const l = Math.sqrt(dx * dx + dy * dy); if (l < 1e-9) break; dx /= l; dy /= l; x += dx; y += dy;
      if (x < 5 || y < 5 || x > N - 6 || y > N - 6) break;
      const xj = x | 0, yj = y | 0, q = yj * N + xj, ex = x - xj, ey = y - yj;
      const h1 = H[q] * (1 - ex) * (1 - ey) + H[q + 1] * ex * (1 - ey) + H[q + N] * (1 - ex) * ey + H[q + N + 1] * ex * ey;
      const dh = h1 - h0, cap = Math.max(-dh * sp * w * 3.4, 0.004);
      flow[k] += w;
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= dep;
        H[k] += dep * (1 - fx) * (1 - fy); H[k + 1] += dep * fx * (1 - fy); H[k + N] += dep * (1 - fx) * fy; H[k + N + 1] += dep * fx * fy;
      } else {
        const er = Math.min((cap - sed) * 0.3, -dh);
        for (let i = 0; i < bo.length; i++) { const m = k + bo[i], e = er * bw[i]; H[m] -= e; } sed += er;
      }
      sp = Math.sqrt(Math.max(0, sp * sp - dh * 4)); w *= 0.985; if (h1 < 0) break;
    }
    if (n % 15000 === 0) { progress(0.4 + 0.5 * n / DROPS, 'Carving valleys'); await tick(); }
  }
  for (let i = 0; i < H.length; i++) { H[i] /= S; bake[i * 4 + 2] = Math.min(255, Math.sqrt(flow[i]) * 26); }
}

function bakeLight() {
  const H = height, sl = Math.sqrt(SUN[0] ** 2 + SUN[2] ** 2), sx = SUN[0] / sl, sz = SUN[2] / sl, tan = SUN[1] / sl;
  // box-blurred copy for ambient occlusion
  const t = new Float32Array(N * N), B = new Float32Array(N * N), R = 7, W = 2 * R + 1, cl = a => a < 0 ? 0 : a >= N ? N - 1 : a;
  for (let j = 0; j < N; j++) { let s = 0; for (let i = -R; i <= R; i++) s += H[j * N + cl(i)]; for (let i = 0; i < N; i++) { t[j * N + i] = s / W; s += H[j * N + cl(i + R + 1)] - H[j * N + cl(i - R)]; } }
  for (let i = 0; i < N; i++) { let s = 0; for (let j = -R; j <= R; j++) s += t[cl(j) * N + i]; for (let j = 0; j < N; j++) { B[j * N + i] = s / W; s += t[cl(j + R + 1) * N + i] - t[cl(j - R) * N + i]; } }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h = Math.max(H[k], 0); let sh = 1;
    for (let s = 1.5; s < 100; s += 1 + s * 0.05) {
      const x = i + sx * s, z = j + sz * s; if (x < 0 || z < 0 || x >= N - 1 || z >= N - 1) break;
      const ray = h + s * CELL * tan; if (ray > 3300) break;
      const c = (ray - H[(z | 0) * N + (x | 0)]) / (s * CELL * 0.05) * 0.5 + 0.5; if (c < sh) { sh = c; if (sh <= 0) { sh = 0; break; } }
    }
    const ao = 1 - (B[k] - H[k]) / 260;
    const sx2 = H[k + (i < N - 1 ? 1 : 0)] - H[k - (i > 0 ? 1 : 0)], sz2 = H[k + (j < N - 1 ? N : 0)] - H[k - (j > 0 ? N : 0)];
    const slope = Math.sqrt(sx2 * sx2 + sz2 * sz2) / (2 * CELL);
    const f = ss(-0.25, 0.12, fbm(i * 0.021, j * 0.021, 5)) * (1 - ss(0.45, 0.8, slope)) * (1 - ss(1050, 1500, H[k])) * ss(14, 40, H[k]);
    bake[k * 4] = sh * 255; bake[k * 4 + 1] = Math.max(70, Math.min(255, ao * 215)); bake[k * 4 + 3] = f * 255;
  }
}

export function groundAt(x, z) { // metres above sea level, never below the water surface
  const u = (x + HALF) / CELL - 0.5, v = (z + HALF) / CELL - 0.5; if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return 0;
  const i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * N + i;
  const h = (height[k] * (1 - fx) + height[k + 1] * fx) * (1 - fy) + (height[k + N] * (1 - fx) + height[k + N + 1] * fx) * fy;
  return h > 0 ? h : 0;
}
export function clearLine(a, b) { // true when no terrain blocks the segment
  const n = Math.min(60, Math.ceil(a.distanceTo(b) / 150));
  for (let i = 1; i < n; i++) { const t = i / n; if (a.y + (b.y - a.y) * t < groundAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
  return true;
}
