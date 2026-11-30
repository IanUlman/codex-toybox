import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { apiRequest } from './openai.mjs';

test('request diagnostics classify upstream failures and discard sensitive content', async t => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'sk-test-only';
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  const logs = [];
  t.mock.method(console, 'error', line => logs.push(JSON.parse(line)));
  const transport = t.mock.method(globalThis, 'fetch');
  const payload = { input: 'private message' };
  for (const [status, code, category] of [
    [401, 'invalid_api_key', 'authentication'], [429, 'insufficient_quota', 'billing/quota'],
    [404, 'model_not_found', 'model access or unknown model'], [400, 'invalid_json_schema', 'malformed or unsupported request'],
    [429, 'rate_limit_exceeded', 'rate limit']
  ]) {
    transport.mock.mockImplementation(async () => Response.json({
      error: { code, message: 'sk-test-only private message' }
    }, { status, headers: { 'x-request-id': 'req_probe' } }));
    await assert.rejects(apiRequest('chat', payload));
    assert.equal(logs.at(-1).category, category);
    assert.equal(logs.at(-1).status, status);
    assert.equal(logs.at(-1).requestId, 'req_probe');
  }
  transport.mock.mockImplementation(async () => {
    throw new TypeError('private message', { cause: Object.assign(new Error(), { code: 'ENOTFOUND' }) });
  });
  await assert.rejects(apiRequest('connectivity'));
  assert.deepEqual(logs.at(-1).networkCodes, ['ENOTFOUND']);
  transport.mock.mockImplementation(async (_url, { signal }) => {
    await delay(100, undefined, { signal });
  });
  await assert.rejects(apiRequest('mulligan', payload, 5), /deadline exceeded/);
  assert.equal(logs.at(-1).status, null);
  assert.equal(logs.at(-1).stage, 'awaiting headers');
  assert.doesNotMatch(JSON.stringify(logs), /sk-test-only|private message/);
});
