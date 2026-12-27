// All sound is synthesised, so there is nothing to download.
let C, M, noiseB, eng, tone, on = false, vol = .8;
const now = () => C.currentTime;
export const audio = {
  start() {
    if (!vol) return;
    if (C) { on = true; M.gain.value = vol; C.resume(); return; } try { C = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } on = true;
    const cp = C.createDynamicsCompressor(); cp.threshold.value = -14; cp.ratio.value = 6; M = C.createGain(); M.gain.value = vol; M.connect(cp).connect(C.destination);
    noiseB = C.createBuffer(1, C.sampleRate * 3, C.sampleRate); const d = noiseB.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * .97 + w * .03; d[i] = w * .35 + b * 3; }
    const loop = (type, f, q, g) => { const s = C.createBufferSource(); s.buffer = noiseB; s.loop = true; s.start(0, Math.random() * 2); const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const a = C.createGain(); a.gain.value = g; s.connect(fl).connect(a).connect(M); return { s, f: fl.frequency, g: a.gain }; };
    const osc = (type, f, g) => { const o = C.createOscillator(); o.type = type; o.frequency.value = f; const a = C.createGain(); a.gain.value = g; o.connect(a).connect(M); o.start(); return { f: o.frequency, g: a.gain }; };
    eng = { low: loop('lowpass', 160, .6, 0), roar: loop('bandpass', 420, .5, 0), wind: loop('highpass', 1800, .3, 0), wh1: osc('sawtooth', 900, 0), wh2: osc('sine', 2400, 0), fly: loop('bandpass', 300, .4, 0), gun: loop('bandpass', 900, .7, 0), rat: null };
    const lfo = C.createOscillator(), lg = C.createGain(), ga = C.createGain(); lfo.type = 'sawtooth'; lfo.frequency.value = 66; eng.rat = C.createGain(); eng.rat.gain.value = 0; ga.gain.value = .5; const gs = C.createBufferSource(); gs.buffer = noiseB; gs.loop = true; gs.start(); const gf = C.createBiquadFilter(); gf.type = 'lowpass'; gf.frequency.value = 1500; lfo.connect(lg).connect(ga.gain); lg.gain.value = .5; lfo.start(); gs.connect(gf).connect(ga).connect(eng.rat).connect(M);
    tone = { growl: osc('sawtooth', 210, 0), lock: osc('sine', 1450, 0), warn: osc('square', 1050, 0) };
  },
  quiet() {
    if (!on) return;
    M.gain.value = 0;
    this.engine({ thr: 0, ab: 0, speed: 0, fly: 0, flyRate: 1, dead: true });
    this.tones({ seek: 0 });
    on = false;
    window.speechSynthesis?.cancel();
  },
  volume(v) { vol = v; if (on) M.gain.value = v; },
  engine(o) { // {thr, ab, speed, inside, fly, flyRate, gun, dead}
    if (!on) return; const t = now(), s = (p, v, k = .08) => p.setTargetAtTime(v, t, k), a = o.dead ? 0 : 1, k = o.inside ? .55 : 1;
    s(eng.low.g, a * (.22 + o.thr * .25 + o.ab * .5) * (o.inside ? 1 : .9)); s(eng.low.f, 110 + o.thr * 90 + o.ab * 60); s(eng.roar.g, a * k * (.05 + o.thr * .14 + o.ab * .42)); s(eng.roar.f, 300 + o.thr * 260 + o.ab * 120);
    s(eng.wind.g, a * Math.min(.13, (o.speed / 520) ** 2 * .13)); s(eng.wh1.g, a * .0045 * k); s(eng.wh1.f, 520 + o.thr * 620); s(eng.wh2.g, a * .006 * k); s(eng.wh2.f, 1500 + o.thr * 1500); s(eng.fly.g, o.fly, .05); s(eng.fly.f, 320 * o.flyRate, .05); s(eng.rat.gain, o.gun ? .85 : 0, .012);
  },
  tones(o) { // {seek 0..1, locked, warn: 0 none, 1 being locked, 2 missile}
    if (!on) return; const t = now(), s = (p, v, k = .015) => p.setTargetAtTime(v, t, k); s(tone.growl.g, o.seek > 0 && !o.locked ? .018 : 0); s(tone.growl.f, 190 + o.seek * 120); s(tone.lock.g, o.locked ? .035 : 0);
    const ph = t % 1, on2 = o.warn === 2 ? (t * 9 % 1 < .55) : o.warn === 1 ? (ph * 3 % 1 < .35) : 0; s(tone.warn.g, on2 ? (o.warn === 2 ? .035 : .014) : 0, .004); s(tone.warn.f, o.warn === 2 ? 1250 : 800, .004);
  },
  burst(type, d = 0) { // boom, missile, flare, hit, kill, click, beep
    if (!on) return; const t = now() + Math.min(2.2, d / 900), at = 1 / (1 + (d / 420) ** 1.3); if (at < .01) return;
    const n = (f0, f1, len, g, ty = 'lowpass') => { const s = C.createBufferSource(); s.buffer = noiseB; const f = C.createBiquadFilter(); f.type = ty; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); const a = C.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g * at, t + .008); a.gain.exponentialRampToValueAtTime(.0006, t + len); s.connect(f).connect(a).connect(M); s.start(t, Math.random() * 1.5); s.stop(t + len); };
    const o = (f, len, g, ty = 'sine', dl = 0) => { const s = C.createOscillator(), a = C.createGain(); s.type = ty; s.frequency.value = f; a.gain.setValueAtTime(g, t + dl); a.gain.exponentialRampToValueAtTime(.0006, t + dl + len); s.connect(a).connect(M); s.start(t + dl); s.stop(t + dl + len); };
    if (type === 'boom') { n(2600, 60, 2.6, 2.2); n(180, 40, 3.2, 2.4); } else if (type === 'missile') { n(500, 2600, .5, .9, 'bandpass'); n(1600, 260, 2.4, .8); } else if (type === 'flare') n(3200, 700, .35, .6, 'bandpass'); else if (type === 'hurt') { n(2400, 200, .22, 1.3); o(140, .2, .3, 'triangle'); } else if (type === 'hit') o(1900, .05, .09, 'square'); else if (type === 'kill') { o(660, .12, .12, 'triangle'); o(990, .3, .12, 'triangle', .1); } else if (type === 'click') n(3000, 1500, .05, .3, 'bandpass'); else if (type === 'beep') o(880, .12, .07);
  },
  say(text) { try { if (!on || !vol || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(text); u.rate = 1.25; u.pitch = 1.1; u.volume = Math.min(1, vol * .8); speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} },
};
