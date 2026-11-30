import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('failed model calls preserve the pending chat and turn for retry', async t => {
  const server = spawn(process.execPath, [fileURLToPath(new URL('server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: '0', OPENAI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(() => server.kill());
  const [banner] = await once(server.stdout, 'data');
  const base = banner.toString().trim().split(' ').at(-1);
  const post = (route, data, headers) => fetch(base + '/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
  const initial = await (await post('new', {})).json();
  const session = { id: initial.id, version: initial.version };
  assert.equal(initial.players.claire.hand, undefined);
  const chat = await post('chat', { ...session, chat: 'Hello' });
  assert.equal(chat.status, 400);
  assert.deepEqual((await chat.json()).state, initial);
  const redraw = await (await post('mulligan', { ...session, ids: [] })).json();
  assert.equal((await post('claire', session)).status, 409);
  const turn = await post('claire', { ...session, version: redraw.version });
  assert.equal(turn.status, 400);
  assert.deepEqual((await turn.json()).state, redraw);
  assert.equal((await post('new', {}, { Origin: 'https://unrelated.example' })).status, 403);
});
