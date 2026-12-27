import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { groundAt, readAsset, readWorld } from '../js/world.js';

test('asset reads recover once after a server error and stop on permanent failure', async t => {
  const modes = [];
  const get = t.mock.method(globalThis, 'fetch', async (_, { cache }) => {
    modes.push(cache);
    return modes.length === 1 ? new Response(null, { status: 503 }) : new Response('ok');
  });
  assert.equal(new TextDecoder().decode(await readAsset('terrain')), 'ok');
  assert.deepEqual(modes, ['default', 'reload']);
  get.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  await assert.rejects(readAsset('missing'), /404/);
  assert.equal(get.mock.callCount(), 3);
  get.mock.mockImplementation(async () => { throw TypeError('offline'); });
  await assert.rejects(readAsset('offline'), /offline/);
  assert.equal(get.mock.callCount(), 5);
});

// Captured from the original v4 multiplayer map. Every elevation and sunlight sample must agree.
test('compact maps decode and the full grid stays compatible with existing rooms', async t => {
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(url)));
  const first = await readWorld(false), full = await readWorld(true);
  assert.equal(first.height.length, 512 * 512);
  for (const m of [first, full]) {
    assert.equal(m.gpu.length, m.height.length);
    assert.equal(groundAt(14600, 2400, m.height), 0);
    assert.ok(m.lit.every(Number.isFinite));
  }
  const digest = data => createHash('sha256').update(data).digest('hex');
  assert.equal(digest(full.height), '5755b8503b7edeecfa508e9f81ea2e55c486728701737d4b6525cb5755085a87');
  assert.equal(digest(full.lit), '842ba9a360eda3b140d826434b778c49581e9ae4f8f98561dcd575c14a4c52f5');
});
