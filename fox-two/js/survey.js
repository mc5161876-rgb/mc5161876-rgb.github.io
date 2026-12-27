// Build the cloud fields during startup and stream in full terrain on demand.
import { readWorld, makeSky } from './world.js?v=16';
try {
  const data = location.hash === '#sky' ? makeSky() : await readWorld(true);
  postMessage(data, Object.values(data).map(v => v.buffer));
} catch (e) { postMessage({ error: e.message }); }
