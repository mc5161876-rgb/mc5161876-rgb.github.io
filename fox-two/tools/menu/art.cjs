// node art.cjs [thumbs|poster]: draws the jet pictures for the start screen, and the still shown while the game loads, from the game itself.
// Needs Playwright. Set GAME_URL to override the default local server.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), OUT = path.join(__dirname, '../../assets/menu/');
(async () => {
  const what = process.argv[2] || 'thumbs', b = await chromium.launch(what === 'poster' ? { channel: 'chrome' } : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', e => console.log('ERR', e.message)); await p.addInitScript(() => localStorage.setItem('foxtwo.opt', JSON.stringify({ quality: 'high' }))); await p.goto((process.env.GAME_URL || 'http://localhost:8123/') + '?manual&rtc'); await p.waitForFunction('window.fox', null, { timeout: 90000 });
  const save = (n, d) => { fs.writeFileSync(OUT + n + '.webp', Buffer.from(d.split(',')[1], 'base64')); console.log(n, fs.statSync(OUT + n + '.webp').size); };
  if (what === 'poster') {
    // Match the angle and lighting of the first interactive frame.
    save('poster', await p.evaluate(() => {
      fox.stepFrames(4);
      const c = document.createElement('canvas');
      c.width = 1152; c.height = 648;
      c.getContext('2d').drawImage(document.getElementById('view'), 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', .68);
    }));
  }
  else for (const [n, d] of await p.evaluate(async () => {
    const THREE = await import('three'), { makeJet, jetInfo } = await import('./js/jet.js'), { TYPES } = await import('./js/jets.js'), r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), out = []; r.setSize(480, 200); r.setPixelRatio(1);
    for (const t of TYPES) {
      const s = new THREE.Scene(), j = makeJet('#2f7fd0', null, t), I = jetInfo(t), [A, B] = I.box, mat = new THREE.MeshStandardMaterial({ color: '#c3ced3', roughness: .62, metalness: .1, side: THREE.DoubleSide }), glass = new THREE.MeshStandardMaterial({ color: '#0d2230', roughness: .15, metalness: .4 });
      j.anim({ pitch: 0, roll: 0, yaw: 0, ab: 0, thr: 1 }, 1); j.traverse(o => {
        if (!o.isMesh) return;
        // Our preview material replaces the aircraft shader, including its position unpacking.
        if (o.geometry.attributes.ex) { o.scale.setScalar(16); o.updateMatrix(); }
        o.material = o.name === 'glass' ? glass : mat;
      }); s.add(j);
      const key = new THREE.DirectionalLight('#fff', 2.3); key.position.set(4, 9, -3); const rim = new THREE.DirectionalLight('#ffb38f', 1.5); rim.position.set(-2, 1, 8); s.add(key, rim, new THREE.HemisphereLight('#bcd9ea', '#0b2433', .8));
      const L = B[2] - A[2], c = new THREE.PerspectiveCamera(14, 2.4, 1, 500), m = new THREE.Vector3((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2), an = -.42, d = L * 1.86; c.position.set(m.x + Math.cos(an) * d, m.y + d * .16, m.z + Math.sin(an) * d); c.lookAt(m); r.render(s, c); out.push([t, r.domElement.toDataURL('image/webp', .86)]);
      j.dispose(); mat.dispose(); glass.dispose();
    } r.dispose(); return out; })) save(n, d);
  await b.close();
})().catch(e => { console.log(e.message.slice(0, 900)); process.exit(1); });
