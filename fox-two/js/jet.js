// A twin-engine stealth fighter built from lofted cross-sections. Forward is -Z, up is +Y, units are metres.
import * as THREE from 'three';
import { COMMON, U, pick } from './gfx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t;
function crease(g, deg = 34) { // smooth shading with hard edges where faces meet sharply
  g = g.toNonIndexed(); const p = g.attributes.position, n = p.count, fn = [], map = new Map(), cs = Math.cos(deg * Math.PI / 180), a = V(), b = V(), c = V();
  for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); fn.push(b.clone().sub(a).cross(c.clone().sub(a))); }
  const key = i => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < n; i++) { const k = key(i); let l = map.get(k); if (!l) map.set(k, l = []); l.push(i / 3 | 0); }
  const un = fn.map(f => f.clone().normalize()), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const f = i / 3 | 0; a.set(0, 0, 0); for (const j of map.get(key(i))) if (un[f].dot(un[j]) > cs) a.add(fn[j]); a.normalize(); a.toArray(out, i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
function build(rings, caps = true) { // rings: arrays of equal-length Vector3 loops
  const pos = [], ix = [], M = rings[0].length; rings.forEach(r => r.forEach(v => pos.push(v.x, v.y, v.z)));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, c = a + M, d = b + M; ix.push(a, c, b, b, c, d); }
  if (caps) for (const [i, f] of [[0, 1], [rings.length - 1, 0]]) { const c = V(); rings[i].forEach(v => c.add(v)); c.divideScalar(M); const k = pos.length / 3; pos.push(c.x, c.y, c.z); for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; f ? ix.push(k, a, b) : ix.push(k, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); return g;
}
function uv(g, ax = 'y') { const p = g.attributes.position, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { u[i * 2] = (ax === 'y' ? p.getX(i) + 10 : p.getY(i) + 14) / 20; u[i * 2 + 1] = 1 - (p.getZ(i) + 10) / 20; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; }
function loft(keys, seg = 28, sub = 7) { // keys: [z, halfWidth, chineY, top, bottom, topExp, botExp, x offset]
  const rings = [], cr = (a, b, c, d, t) => { const m0 = (c[0] - a[0]) ? 1 : 1; return 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); };
  for (let k = 0; k < keys.length - 1; k++) for (let s = 0; s < sub + (k === keys.length - 2 ? 1 : 0); s++) {
    const t = s / sub, A = keys[Math.max(0, k - 1)], B = keys[k], C = keys[k + 1], D = keys[Math.min(keys.length - 1, k + 2)];
    const q = B.map((b, i) => i === 0 ? lerp(b, C[i], t) : lerp(lerp(b, C[i], t), cr(A[i], b, C[i], D[i], t), 0.6)); const [z, w, cy, top, bot, nt, nb, ox = 0] = q, r = [];
    for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), n = sn >= 0 ? nt : nb, sg = v => Math.sign(v) * Math.abs(v) ** (2 / n); r.push(V(ox + w * sg(c), cy + (sn >= 0 ? top - cy : cy - bot) * sg(sn), z)); }
    rings.push(r);
  }
  return build(rings);
}
function foil(rl, rt, tl, tt, th, thT, n = 6) { // lifting surface between root and tip chords
  const rings = [], prof = [0, .02, .08, .2, .4, .65, .85, 1], tk = [0, .32, .62, .9, 1, .74, .36, .04], up = V(0, 1, 0), span = V().subVectors(tl, rl).setZ(0).normalize(), nrm = V(-span.y, span.x, 0); if (nrm.lengthSq() < .1) nrm.copy(up);
  for (let i = 0; i <= n; i++) { const t = i / n, a = rl.clone().lerp(tl, t), b = rt.clone().lerp(tt, t), h = lerp(th, thT, t) / 2, r = []; for (let k = 0; k < 8; k++) r.push(a.clone().lerp(b, prof[k]).addScaledVector(nrm, tk[k] * h)); for (let k = 7; k > 0; k--) r.push(a.clone().lerp(b, prof[k]).addScaledVector(nrm, -tk[k] * h)); rings.push(r); }
  return build(rings);
}
const mirror = g => { const m = g.clone(), p = m.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i)); const ix = m.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } return m; };

let skinCache = {}, shared;
function skin(team) { // painted panels, rivets, weathering and markings
  if (skinCache[team]) return skinCache[team];
  const S = 2048, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; }, C = mk(), R = mk(), B = mk(), c = C.getContext('2d'), r = R.getContext('2d'), b = B.getContext('2d');
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, X = m => (m + 10) / 20 * S, Z = m => (m + 10) / 20 * S;
  c.fillStyle = '#8d969c'; c.fillRect(0, 0, S, S); r.fillStyle = 'rgb(0,118,120)'; r.fillRect(0, 0, S, S); b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  const sym = f => { f(1); f(-1); };
  c.fillStyle = '#6b747b'; for (const [x, z, w, h] of [[0, -5, 1.3, 4], [3.2, 2.6, 2.2, 1.7], [1.5, 5.6, 1.6, 1.8], [5.7, 3.6, 1.2, 1], [1.4, -1, 1, 2.6], [3.6, 7.6, 1.5, 1]]) sym(q => { c.filter = 'blur(10px)'; c.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, k = .75 + rnd() * .5; c.lineTo(X(q * x + Math.cos(a) * w * k * .8), Z(z + Math.sin(a) * h * k * .7)); } c.fill(); c.filter = 'none'; });
  for (let i = 0; i < 2600; i++) { const x = rnd() * S, y = rnd() * S, w = 4 + rnd() * 40, l = 20 + rnd() * 160; c.fillStyle = rnd() < .5 ? `rgba(20,24,28,${rnd() * .05})` : `rgba(210,220,228,${rnd() * .035})`; c.fillRect(x, y, w * .3, l); r.fillStyle = `rgba(0,${rnd() < .5 ? 70 : 175},120,${rnd() * .12})`; r.fillRect(x, y, w, l * .6); }
  const line = (pts, w = 2) => { for (const [g, col] of [[c, 'rgba(24,28,32,.55)'], [b, '#4a4a4a'], [r, 'rgba(0,190,60,.6)']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.stroke(); }
    for (let i = 0; i < pts.length - 1; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], n = Math.hypot(x1 - x0, z1 - z0) / .13; for (let k = 1; k < n; k++) { const px = X(lerp(x0, x1, k / n)) + 6, pz = Z(lerp(z0, z1, k / n)) + 6; c.fillStyle = 'rgba(30,34,38,.28)'; c.fillRect(px, pz, 2, 2); b.fillStyle = '#9a9a9a'; b.fillRect(px, pz, 2, 2); } } };
  const saw = (x0, x1, z, n = 5, d = .16) => { const p = []; for (let i = 0; i <= n * 2; i++) p.push([lerp(x0, x1, i / (n * 2)), z + (i % 2 ? d : 0)]); line(p); };
  for (const z of [-7.6, -6.9, -3.0, -1.6, .3, 1.9, 3.4, 4.9, 6.2, 7.4]) saw(-2.2, 2.2, z, 8);
  sym(q => { for (const x of [.55, 1.15, 1.75]) line([[q * x, -3.4], [q * x * 1.04, 2], [q * x, 7.8]]); line([[q * 2.1, .2], [q * 6.7, 3.9]]); line([[q * 2.1, 1.5], [q * 6.6, 4.05]]); line([[q * 3.1, 0], [q * 3.1, 5]]); line([[q * 4.3, 1], [q * 4.3, 4.7]]); line([[q * 5.5, 2], [q * 5.5, 4.5]]); line([[q * 2.2, 2.9], [q * 6.4, 4.1]]); saw(q * 2.6, q * 3.6, 2.2, 3); line([[q * 2.4, 6.5], [q * 4.1, 8.4]]); line([[q * 3, 6], [q * 3, 9]]);
    c.fillStyle = 'rgba(38,43,48,.75)'; c.lineWidth = 1; c.beginPath(); for (const [x, z] of [[2, -1.2], [6.9, 3.2], [6.9, 3.5], [2, -.8]]) c.lineTo(X(q * x), Z(z)); c.fill();
    c.fillStyle = team; c.globalAlpha = .85; c.beginPath(); for (const [x, z] of [[6.15, 2.4], [7, 3.2], [7, 5], [6.15, 5]]) c.lineTo(X(q * x), Z(z)); c.fill(); c.globalAlpha = 1; });
  // muted star roundel and tail number
  c.save(); c.translate(X(-4.5), Z(2.7)); c.fillStyle = 'rgba(40,45,50,.8)'; c.beginPath(); c.arc(0, 0, 42, 0, 7); c.fill(); c.fillStyle = '#8b9298'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 16 : 40; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.fill(); c.restore();
  c.fillStyle = 'rgba(20,16,14,.35)'; for (const x of [-.9, .9]) { const g = c.createLinearGradient(0, Z(6), 0, Z(9.5)); g.addColorStop(0, 'rgba(20,16,14,0)'); g.addColorStop(1, 'rgba(20,16,14,.6)'); c.fillStyle = g; c.fillRect(X(x - .8), Z(6), X(.8) - X(-.8), Z(9.5) - Z(6)); }
  const tx = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return skinCache[team] = new THREE.MeshStandardMaterial({ map: tx(C, 1), roughnessMap: tx(R), bumpMap: tx(B), bumpScale: 1.2, roughness: 1, metalness: .3, envMapIntensity: 1.5 });
}
function geo() {
  if (shared) return shared; const G = {};
  const J = (...g) => { let n = 0; for (const x of g) n += x.attributes.position.count; const o = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * s); let f = 0; for (const x of g) { a.set(x.attributes[k].array, f); f += x.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, s)); } return o; }, F = (g, a) => uv(crease(g), a);
  const body = F(loft([[-9.45, .02, -.02, 0, -.04, 1.7, 1.7], [-8.8, .27, -.02, .15, -.2, 1.6, 1.7], [-7.8, .53, .0, .36, -.38, 1.55, 1.8], [-6.4, .82, .05, .6, -.56, 1.6, 1.9], [-5, 1.0, .1, .76, -.7, 1.7, 2.2], [-3.6, 1.12, .16, .88, -.78, 1.9, 2.8], [-1.6, 1.5, .2, .98, -.84, 2.1, 4], [.4, 1.95, .2, .97, -.86, 2.3, 5], [2.6, 2.15, .18, .88, -.8, 2.5, 5], [5, 2.05, .14, .74, -.64, 2.8, 5], [6.8, 1.82, .1, .56, -.48, 3.4, 5], [8.1, 1.62, .06, .42, -.32, 4.5, 6]], 36));
  const inl = loft([[-3.95, .52, .1, .62, -.66, 6, 6, 1.62], [-2.4, .56, .1, .68, -.74, 6, 6, 1.62], [-.4, .62, .1, .74, -.8, 5, 6, 1.62], [2.5, .62, .1, .62, -.74, 5, 6, 1.62], [5.5, .45, .1, .4, -.5, 4, 5, 1.55]], 24, 5); { const p = inl.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.max(0, 1 - (p.getZ(i) + 3.95) / 1.6); p.setZ(i, p.getZ(i) + k * ((p.getX(i) - 1.1) * .75 - p.getY(i) * .3)); } } inl.index.array.fill(0, inl.index.count - 48, inl.index.count - 24);
  const mouth = loft([[-3.9, .47, .1, .57, -.61, 6, 6, 1.62], [-2.6, .45, .1, .5, -.56, 6, 6, 1.62]], 24, 2); { const p = mouth.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + (p.getX(i) - 1.1) * .75 - p.getY(i) * .3 + .22); }
  const strake = foil(V(1.0, .16, -4.6), V(1.0, .16, 1), V(2.3, .14, -1.15), V(2.3, .14, 1), .1, .12, 3);
  const wing = foil(V(1.9, .14, -1.5), V(1.9, .14, 3.85), V(6.75, .02, 3.05), V(6.75, .02, 3.95), .34, .07, 8);
  G.dark = J(F(mouth), F(mirror(mouth)));
  G.body = J(body, F(inl), F(mirror(inl)), F(strake), F(mirror(strake)), F(wing), F(mirror(wing)));
  G.flap = F(foil(V(0, 0, 0), V(0, 0, 1.15), V(4.55, -.12, .12), V(4.55, -.12, .75), .16, .05, 4));
  G.stab = F(foil(V(0, 0, -1.7), V(0, 0, 1.7), V(2.75, -.05, 1.15), V(2.75, -.05, 2.0), .16, .04, 4));
  const tl = 28 * Math.PI / 180, tp = (h, z) => V(1.62 + Math.sin(tl) * h, .55 + Math.cos(tl) * h, z);
  const tail = foil(tp(-.2, 2.9), tp(-.2, 6.3), tp(3.15, 5.15), tp(3.15, 6.35), .26, .07, 6); G.tail = J(F(tail, 'x'), F(mirror(tail), 'x'));
  G.rud = F(foil(V(0, 0, 0), V(0, 0, .95), V(Math.sin(tl) * 3, Math.cos(tl) * 3, .05), V(Math.sin(tl) * 3, Math.cos(tl) * 3, .5), .13, .05, 3), 'x'); G.rudPos = tp(0, 6.3);
  G.canopy = crease(loft([[-7.35, .05, .33, .4, .3, 2, 2], [-6.8, .34, .42, .8, .36, 2, 2], [-6.0, .47, .5, 1.13, .42, 2, 2], [-5.1, .52, .56, 1.27, .5, 2, 2], [-4.1, .46, .64, 1.2, .6, 2, 2], [-3.1, .27, .78, 1.03, .7, 2, 2], [-2.5, .04, .9, .95, .86, 2, 2]], 24, 5), 60);
  const nz = []; for (const [z, w, h] of [[7.7, .66, .5], [8.5, .62, .36], [9.35, .56, .2]]) nz.push([z, w, 0.02, h + .02, .02 - h, 9, 9]); G.noz = F(loft(nz, 24, 3)); G.nozIn = crease(loft([[8.6, .5, .02, .24, -.2, 9, 9], [9.37, .5, .02, .19, -.15, 9, 9]], 20, 2));
  return shared = G;
}
const PLUME_V = `varying vec3 vL; varying vec3 vN,vV; uniform float uLen; void main(){ vL=position; vec3 p=position; p.z*=uLen; vec4 m=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-m.xyz); gl_Position=projectionMatrix*viewMatrix*m; }`;
const PLUME_F = COMMON + `uniform sampler2D tDepth; uniform vec2 uNF,uRes; varying vec3 vL,vN,vV; uniform float uP,uIR; void main(){ float dz=texture2D(tDepth,gl_FragCoord.xy/uRes).r; if(dz<gl_FragCoord.z) discard; float z=vL.z, f=.22+pow(abs(dot(normalize(vN),vV)),1.6); float n=.88+.12*sin(z*60.-uTime*170.)*sin(uTime*90.); float dm=pow(.5+.5*cos(z*44.),6.)*exp(-z*2.6); vec3 c=mix(vec3(1.,.42,.12),vec3(.36,.45,1.),smoothstep(.0,.5,z))*(1.-z)*(1.-z)*2.4+vec3(1.,.72,.45)*dm*5.; gl_FragColor=vec4(c*f*n*uP*1.9,0.); }`;

export function makeJet(team = '#c8452f', fxScene = null) {
  const G = geo(), g = new THREE.Group(), mat = skin(team), add = (geom, m, p = g) => { const x = new THREE.Mesh(geom, m); x.castShadow = x.receiveShadow = true; p.add(x); return x; };
  const steel = new THREE.MeshStandardMaterial({ color: 0x5a5550, metalness: .95, roughness: .42 }), dark = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: .9 });
  add(G.body, mat); add(G.tail, mat); add(G.dark, dark);
  add(G.canopy, new THREE.MeshPhysicalMaterial({ color: 0x3a2a12, metalness: .85, roughness: .06, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.35 }));
  const part = (geom, x, y, z, m = mat) => { const o = new THREE.Group(); o.position.set(x, y, z); add(geom, m, o); g.add(o); return o; };
  const fl = [part(G.flap, 1.98, .135, 3.8), part(G.flap, -1.98, .135, 3.8)]; fl[1].scale.x = -1; const st = [part(G.stab, 1.75, .06, 7.4), part(G.stab, -1.75, .06, 7.4)]; st[1].scale.x = -1;
  const ru = [part(G.rud, G.rudPos.x, G.rudPos.y, G.rudPos.z), part(G.rud, -G.rudPos.x, G.rudPos.y, G.rudPos.z)]; ru[1].scale.x = -1;
  const plumes = new THREE.Group(); plumes.matrixAutoUpdate = false; if (fxScene) fxScene.add(plumes);
  const nz = [], pl = [], glow = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const pg = new THREE.CylinderGeometry(.13, .5, 1, 20, 12, true); pg.rotateX(Math.PI / 2); pg.translate(0, 0, .5); pg.scale(1.0, .5, 1);
  const pm = new THREE.ShaderMaterial({ vertexShader: PLUME_V, fragmentShader: PLUME_F, uniforms: { ...pick('uTime', 'uSun', 'uSunCol', 'uCam', 'tSky', 'tWeather', 'tDepth', 'uNF', 'uRes'), uLen: { value: 5 }, uP: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  for (const x of [.78, -.78]) { const n = part(G.noz, x, .03, 0, steel); add(G.nozIn, glow, n).castShadow = false; const p = new THREE.Mesh(pg, pm); p.position.set(x, .05, 9.3); p.frustumCulled = false; plumes.add(p); nz.push(n); pl.push(p); }
  // navigation lights
  const lm = c => new THREE.MeshBasicMaterial({ color: c }), sph = new THREE.SphereGeometry(.07, 8, 6); for (const [c, x, y, z] of [[new THREE.Color(9, .4, .2), -6.78, .02, 3.5], [new THREE.Color(.3, 8, 1.4), 6.78, .02, 3.5]]) { const l = new THREE.Mesh(sph, lm(c)); l.position.set(x, y, z); g.add(l); }
  g.anim = (o, dt) => { // o: pitch, roll, yaw stick -1..1, ab 0..1, thr 0..1
    const k = Math.min(1, dt * 14), s = g.st ||= { p: 0, r: 0, y: 0, ab: 0, t: 0 }; s.p += (o.pitch - s.p) * k; s.r += (o.roll - s.r) * k; s.y += (o.yaw - s.y) * k; s.ab += (o.ab - s.ab) * Math.min(1, dt * 6); s.t += (o.thr - s.t) * Math.min(1, dt * 4);
    fl[0].rotation.x = s.r * .4 + s.p * .16; fl[1].rotation.x = -s.r * .4 + s.p * .16; st[0].rotation.x = -s.p * .42 + s.r * .15; st[1].rotation.x = -s.p * .42 - s.r * .15; ru.forEach(q => q.rotation.y = -s.y * .4); nz.forEach(q => q.position.y = .03 + s.p * .05);
    glow.color.setRGB(.25 + s.t * 1.6 + s.ab * 16, .05 + s.t * .45 + s.ab * 6.5, .02 + s.t * .1 + s.ab * 2.4); pm.uniforms.uP.value = s.ab + s.t * .05; pm.uniforms.uLen.value = 2.4 + s.ab * 5.2; pl.forEach(q => q.visible = g.visible && s.ab > .02); g.updateMatrixWorld(); plumes.matrix.copy(g.matrixWorld); plumes.matrixWorldNeedsUpdate = true;
  };
  g.dispose = () => { g.removeFromParent(); plumes.removeFromParent(); };
  return g;
}
let mg; // air-to-air missile
export function makeMissile() {
  if (!mg) { const rings = [[-1.75, .012], [-1.6, .05], [-1.45, .078], [-1.2, .09], [1.5, .09], [1.55, .07]].map(([z, r]) => [...Array(14)].map((_, i) => V(Math.cos(i / 14 * 6.283) * r, Math.sin(i / 14 * 6.283) * r, z))); mg = { b: crease(build(rings), 40), f: [] }; for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; for (const [z, l, s] of [[1.05, .5, .34], [-.7, .22, .2]]) { const p = foil(V(.07, 0, z), V(.07, 0, z + l), V(.07 + s, 0, z + l * .6), V(.07 + s, 0, z + l), .016, .01, 1); p.rotateZ(a); mg.f.push(crease(p)); } }
    mg.m = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: .45, metalness: .3 }); }
  const g = new THREE.Group(); for (const x of [mg.b, ...mg.f]) g.add(new THREE.Mesh(x, mg.m)); return g;
}
export function makeCarrier() { // resupply ship
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x5d656b, roughness: .75, metalness: .3 }), dk = document.createElement('canvas'); dk.width = 512; dk.height = 2048; const c = dk.getContext('2d'); c.fillStyle = '#34383b'; c.fillRect(0, 0, 512, 2048); for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${i % 2 ? '0,0,0' : '150,150,150'},.05)`; c.fillRect(Math.random() * 512, Math.random() * 2048, 8 + Math.random() * 20, 60 + Math.random() * 300); } c.strokeStyle = '#c9ccc8'; c.lineWidth = 5; for (const [a, b, d, e] of [[150, 2000, 60, 700], [300, 2000, 210, 700], [300, 900, 300, 60], [400, 900, 420, 60]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } c.setLineDash([40, 30]); c.strokeStyle = '#d8b23c'; c.beginPath(); c.moveTo(225, 2000); c.lineTo(135, 700); c.stroke();
  const t = new THREE.CanvasTexture(dk); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const top = new THREE.MeshStandardMaterial({ map: t, roughness: .9 });
  const hull = (w0, w1, y0, y1, l) => { const s = (w, y) => [V(-w, y, l / 2), V(w, y, l / 2), V(w, y, -l * .3), V(w * .55, y, -l * .44), V(0, y, -l / 2), V(-w * .55, y, -l * .44), V(-w, y, -l * .3)]; return crease(build([s(w0, y0), s(w1, y1)].reverse()), 20); };
  const add = (geo, mt, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, mt); q.position.set(x, y, z); g.add(q); return q; };
  add(hull(14, 20, -4, 16, 320), m); add(hull(36, 38, 15, 19.4, 330), m); const p = new THREE.PlaneGeometry(70, 285); p.rotateX(-Math.PI / 2); add(p, top, 0, 19.7, 20);
  const B = (w, h, d, x, y, z) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z); B(10, 14, 34, 30, 26, 20); B(8, 8, 20, 30, 36, 16); B(6, 5, 12, 30, 42, 14); B(1, 22, 1, 30, 52, 14); B(9, 1, 1, 30, 56, 14); B(3, 4, 5, 30, 46, 22);
  return g;
}
