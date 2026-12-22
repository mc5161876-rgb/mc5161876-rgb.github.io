// Three ways to connect, one message format. Every client simulates its own jet and broadcasts absolute state;
// events are repeated for a moment with sequence numbers, so lost packets never lose a hit.
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5); // earliest arrival sorts first and leads the match
export const VERSION = 3; // raise when the map, the damage rules or the packet format change: older copies then get their own rooms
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
export function rtcNet(code) { // direct browser-to-browser links; whoever holds the room code relays, and anyone can take over
  const n = base(); n.kind = 'rtc'; n.code = code; let peer, conns = new Map(), up = null, dead = false, tries = 0;
  const q = new URLSearchParams(location.search), opt = q.get('peer') ? { host: q.get('peer'), port: +(q.get('pp') || 9000), path: '/', secure: false } : { config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }] } };
  const HOST = 'foxtwo-jets-' + VERSION + '-' + code.toLowerCase(), CO = { reliable: false, serialization: 'json' };
  const again = () => { if (dead) return; n.status = 'connecting'; up = null; conns.clear(); try { peer?.destroy(); } catch {} setTimeout(join, Math.min(6000, 300 + Math.random() * 900 + tries++ * 500)); };
  const load = () => window.Peer ? Promise.resolve() : new Promise((r, j) => { const s = document.createElement('script'); s.src = 'vendor/peerjs.min.js'; s.onload = r; s.onerror = j; document.head.append(s); });
  function join() {
    if (dead) return; let settled = false; const p = peer = new window.Peer(opt); const fail = f => { if (settled || p !== peer) return; settled = true; f(); };
    p.on('open', () => { const c = p.connect(HOST, CO), t = setTimeout(() => fail(() => { p.destroy(); host(); }), 7000);
      c.on('open', () => { clearTimeout(t); if (settled) return; settled = true; up = c; tries = 0; n.status = 'online'; n.note = ''; let lost = false, rx = Date.now(); const drop = () => { clearInterval(w); if (!lost && up === c) { lost = true; again(); } }, w = setInterval(() => { if (Date.now() - rx > 5000) drop(); }, 1000); c.on('data', m => { rx = Date.now(); n.on(m); }); c.on('close', drop); c.peerConnection?.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(c.peerConnection.connectionState)) drop(); }); }); });
    p.on('error', e => { if (e.type === 'peer-unavailable') fail(() => { p.destroy(); host(); }); else if (!settled) fail(() => { n.note = 'Cannot reach the matchmaking server, retrying'; again(); }); });
  }
  function host() {
    if (dead) return; const p = peer = new window.Peer(HOST, opt); p.on('open', () => { n.status = 'online'; n.host = true; n.note = ''; tries = 0; });
    p.on('connection', c => { c.on('open', () => conns.set(c.peer, c)); c.on('data', m => { n.on(m); for (const [k, o] of conns) if (k !== c.peer && o.open) o.send(m); }); c.on('close', () => conns.delete(c.peer)); });
    p.on('disconnected', () => { if (!dead && p === peer && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
    p.on('error', e => { if (e.type === 'unavailable-id') { n.host = false; again(); } else if (n.status !== 'online') { n.host = false; n.note = 'Cannot reach the matchmaking server, retrying'; again(); } });
  }
  n.send = m => { if (up?.open) up.send(m); else for (const o of conns.values()) if (o.open && (o.dataChannel?.bufferedAmount || 0) < 60000) o.send(m); };
  n.close = () => { dead = true; try { peer?.destroy(); } catch {} }; n.links = () => conns.size + (up ? 1 : 0); load().then(join, () => { n.status = 'offline'; }); return n;
}
