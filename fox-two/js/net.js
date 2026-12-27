// Three ways to connect, one message format. Every client simulates its own jet and broadcasts absolute state;
// events are repeated for a moment with sequence numbers, so lost packets never lose a hit.
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5); // earliest arrival sorts first and leads the match
export const VERSION = 4; // raise when the map, the damage rules or the packet format change: older copies then get their own rooms
export const makeCode = () => [...Array(5)].map(() => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join('');
const base = () => ({ id: rid(), kind: '', status: 'connecting', note: '', on: () => {}, send() {}, close() {} });

export function localNet(name) { // several tabs on one computer, used for testing
  const n = base(), c = new BroadcastChannel('foxtwo-' + name); n.kind = 'local'; n.status = 'online'; c.onmessage = e => n.on(e.data); n.send = m => c.postMessage(m); n.close = () => c.close(); return n;
}
export async function roomNet() { // everyone who has the shared page open
  if (!window.claude?.use) return null;
  const room = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(r, 12000, null))]); if (!room) return null;
  const n = base(); n.kind = 'room'; const off = [];
  const err = () => { n.status = 'offline'; n.note = 'Live play is not available on this page for you'; };
  off.push(room.onPeers(c => { for (const p of c.updated.concat(c.joined)) if (!p.sameTab && p.presence?.s) n.on(p.presence.s); }, err));
  off.push(room.onConnection(ok => { n.status = ok ? 'online' : 'connecting'; }, err));
  n.send = m => { room.presence({ s: m }).catch(() => {}); }; n.close = () => { off.forEach(f => f()); room.presence({ s: null }).catch(() => {}); }; return n;
}
let loading;
function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/peerjs.min.js'; s.onload = resolve;
    s.onerror = () => { loading = null; s.remove(); reject(); };
    document.head.append(s);
  });
}

export function rtcNet(code) {
  const n = base(), links = new Set();
  n.kind = 'rtc'; n.code = code; n.links = () => links.size;
  let peer, timer, pulse, last, dead = false, flying = false, tries = 0;
  const q = new URLSearchParams(location.search), opt = q.get('peer') ? { host: q.get('peer'), port: +(q.get('pp') || 9000), path: '/', secure: false } : { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }] } };
  const HOST = 'foxtwo-jets-' + VERSION + '-' + code.toLowerCase(), CO = { reliable: false, serialization: 'json' };
  function clear() {
    clearTimeout(timer); clearInterval(pulse);
    links.clear(); n.host = false;
    const old = peer; peer = null; old?.destroy();
  }
  function retry() {
    if (dead) return;
    clear(); n.status = 'connecting';
    if (tries) n.note = 'Reconnecting to your room';
    timer = setTimeout(start, Math.min(6000, 120 + Math.random() * 380 + tries++ * 500));
  }
  function send(m, except) {
    for (const c of links) if (c !== except && c.open && c.dataChannel.bufferedAmount < 60000) c.send(m);
  }
  // Claim the relay immediately. If it already exists, join it as a guest.
  // The same election runs after a relay leaves, without changing pilot IDs.
  function connect(host) {
    if (dead) return;
    clear();
    const p = peer = new window.Peer(host ? HOST : 'pilot-' + rid(), opt);
    timer = setTimeout(retry, 8000);
    function ready() {
      clearTimeout(timer); clearInterval(pulse);
      n.status = 'online'; n.note = ''; n.host = host; tries = last = 0;
      pulse = setInterval(() => {
        const idle = performance.now() - last;
        if (host && idle > 1500) send(0); // keep a waiting lobby alive even before its pilot flies
        if (!host && last && idle > 6500) retry();
      }, 1500);
    }
    function attach(c) {
      c.on('open', () => {
        if (p !== peer) return;
        links.add(c);
        if (!host) ready();
      });
      c.on('data', m => {
        if (p !== peer) return;
        if (!host) last = performance.now();
        if (m) { n.on(m); if (host) send(m, c); }
      });
      c.on('close', () => { links.delete(c); if (!host && peer === p) retry(); });
    }
    p.on('open', () => {
      if (peer !== p) return;
      if (host) ready(); else attach(p.connect(HOST, CO));
    });
    if (host) p.on('connection', attach);
    p.on('error', e => {
      if (peer !== p) return;
      if (host && e.type === 'unavailable-id') connect(false);
      else if (n.status !== 'online') retry();
    });
    p.on('disconnected', () => {
      if (p !== peer || !host) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (peer === p && p.disconnected && !p.destroyed) p.reconnect(); }, 1200);
    });
  }
  function start() { loadPeer().then(() => connect(true), retry); }
  n.send = m => { flying = true; if (n.host) last = performance.now(); send(m); };
  n.close = e => {
    if (dead || e?.persisted) return;
    removeEventListener('pagehide', n.close);
    dead = true;
    if (flying) send({ b: VERSION, i: n.id, t: Math.ceil(performance.now()) + 1, e: [], quit: true });
    clear(); n.status = 'offline';
  };
  addEventListener('pagehide', n.close);
  start();
  return n;
}
