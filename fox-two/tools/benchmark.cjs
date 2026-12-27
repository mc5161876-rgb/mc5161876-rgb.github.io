// Compare two checkouts on the same machine. One fresh Chrome process per cold HTTP cache.
const { chromium } = require('playwright-core');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { extname, resolve, sep } = require('node:path');
const { gzipSync } = require('node:zlib');

const [, , path = '.', runs = 7, mbps = 10, latency = 60] = process.argv;
const root = resolve(path), files = new Map();
const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  const f = resolve(root, name), ext = extname(f);
  if (!f.startsWith(root + sep) || !/^((js|assets|vendor)\/|index\.html$)/.test(name)) return res.writeHead(404).end();
  const headers = { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=600' };
  if (['.html', '.js'].includes(ext)) headers['Content-Encoding'] = 'gzip';
  try {
    if (!files.has(f)) {
      const body = readFileSync(f);
      files.set(f, headers['Content-Encoding'] ? gzipSync(body) : body);
    }
    res.writeHead(200, { ...headers, 'Content-Length': files.get(f).length }).end(files.get(f));
  } catch { res.writeHead(404).end(); }
});

async function sample() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
    if (+mbps) await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: +latency, downloadThroughput: +mbps * 125000, uploadThroughput: 1e6
    });
    await page.addInitScript(() => {
      localStorage.setItem('foxtwo.opt', JSON.stringify({ full: false, vol: .7, quality: 'auto', jet: 'raptor' }));
      let seed = 982402, menu;
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
      const observer = new MutationObserver(() => {
        if (document.body?.dataset.state !== 'menu' || !document.getElementById('solo')?.offsetParent) return;
        observer.disconnect();
        menu = Math.round(performance.now());
        document.getElementById('solo').click();
        document.getElementById('start').click();
      });
      observer.observe(document, { attributes: true, childList: true, subtree: true });
      requestAnimationFrame(function check() {
        if (!window.fox?.gfx.frame || !fox.game.t) return requestAnimationFrame(check);
        const r = fox.gfx.r, gl = r.getContext();
        gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        if (gl.isContextLost() || gl.getError()) throw Error('Invalid frame');
        window.result = { menu, flight: Math.round(performance.now()), triangles: r.info.render.triangles, calls: r.info.render.calls };
      });
    });
    await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'commit' });
    return await (await page.waitForFunction(() => window.result, null, { timeout: 120000 })).jsonValue();
  } finally { await browser.close(); }
}

server.listen(0, '127.0.0.1', async () => {
  try {
    const results = [];
    for (let i = 0; i < runs; i++) { const r = await sample(); results.push(r); console.log(r); }
    const median = key => {
      const a = results.map(r => r[key]).sort((x, y) => x - y);
      return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
    };
    console.log('Median milliseconds', { menu: median('menu'), flight: median('flight') });
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { server.close(); }
});
