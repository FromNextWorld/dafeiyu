import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createXixiService } from './index.mjs';
import { timeline } from './timeline.mjs';
import { createResponder, synthetic } from './llm.mjs';
import { config, disabled } from './config.mjs';
import { reconcileDelta } from './phone_delta_reconcile_457.mjs';
import { fitChat, destination } from '../../windows/src/xixi-cloud-client.mjs';

const sample = { text: '小鱼', clientMsgId: 't1' };
const access = value => 'Bearer ' + value;
const local = 'http://127.0.0.1:4141';
test('disabled origins, explicit local mode and restored chat bounds', () => {
  assert.deepEqual(config(), { site: disabled, cloud: disabled, owner: 'owner@example.com' });
  for (const value of [undefined, local + '/path', local + '@example.invalid', 'missing-scheme']) {
    assert.throws(() => destination({ EXAMPLE_ORIGIN: value }));
  }
  assert.throws(() => destination({ SITE_ORIGIN: local }));
  assert.equal(destination({ EXAMPLE_ORIGIN: local }), local + '/xixi/');
  assert.deepEqual(fitChat({ x: 99, y: -66 }, { x: -600, y: 0, width: 600, height: 700 }),
    { x: -444, y: 0, width: 444, height: 632 });
});

test('two viewers share a serial timeline and duplicate work', async () => {
  let active = 0, calls = 0;
  const store = timeline(async ({ history }) => {
    assert.equal(active++, 0);
    assert.equal(history.length, calls++ * 2);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return { simulated: true, text: '星' };
  });
  const a = store.issue(), b = store.issue();
  const one = store.submit(a, sample);
  assert.equal(one, store.submit(a, sample));
  assert.throws(() => store.submit(a, { ...sample, text: '水' }), { status: 409 });
  assert.throws(() => store.submit(b, sample), { status: 409 });
  const two = store.submit(b, { ...sample, clientMsgId: 't2' });
  assert.deepEqual((await Promise.all([one, two])).map(r => r.seq), [2, 4]);
  assert.equal(store.submit(a, sample), one);
  assert.equal(calls, 2);
  assert.deepEqual(store.read(a), store.read(b));
  assert.deepEqual(store.read(b, 2).map(m => m.seq), [3, 4]);
  assert.throws(() => store.read(a, -1));
});

test('revocation cancels waiting work, disconnects and drops late completion', async () => {
  let finish;
  const store = timeline(() => new Promise(resolve => { finish = resolve; }));
  const a = store.issue(), b = store.issue();
  let closed = false;
  store.subscribe(a, 0, { send() {}, close() { closed = true; } });
  const started = store.submit(a, sample);
  const queued = store.submit(a, { ...sample, clientMsgId: 't2' });
  await new Promise(resolve => setImmediate(resolve));
  store.revoke(a);
  finish({ text: 'late' });
  await Promise.all([started, queued].map(p => assert.rejects(p, { status: 401 })));
  assert(closed);
  assert.throws(() => store.read(a));
  assert.deepEqual(store.read(b).map(m => m.role), ['user', 'system']);
});

test('model identity, finish, timeout and explicit backup are distinct', async () => {
  const bad = { model: 'blue', run: async () => ({ ...await synthetic.run(), finish: 'length' }) };
  for (const change of [{ model: 'other' }, { finish: 'length' }, { text: ' ' }, { simulated: undefined }]) {
    const profile = { ...synthetic, run: async () => ({ ...await synthetic.run(), ...change }) };
    await assert.rejects(createResponder(profile)({}));
  }
  assert.throws(() => createResponder(bad, bad));
  const response = await createResponder(bad, synthetic)({});
  assert.equal(response.simulated, true);
  assert.equal(response.fallback, true);
  await assert.rejects(createResponder({ model: 'slow', run: () => new Promise(() => {}) }, null, 10)({}), /timeout/);
  const store = timeline(createResponder(bad));
  assert.equal((await store.submit(store.issue(), sample)).status, 'failed');
});

test('phone reconciliation requires rows, omits bodies and never commits', () => {
  assert.equal(reconcileDelta().state, 'unknown');
  const a = { role: 'user', text: '星', at: 4 };
  const b = { ...a, role: 'assistant' };
  const result = reconcileDelta({ phone: [null, { ...a, at: 1 }, a, a, b], cutoffMs: 3, cloudMessages: [a] });
  assert.deepEqual(result.counts, { invalid: 1, before: 1, repeated: 1, matched: 1 });
  assert.equal(result.candidates[0].role, 'assistant');
  assert(!JSON.stringify(result).includes('星'));
});

async function localDemo(t) {
  const server = createXixiService();
  assert.equal(server.listening, false);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, key, from = origin) => fetch(origin + '/api/xixi/v1' + path, {
    method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json', Authorization: access(key) },
    body: JSON.stringify(body), redirect: 'error'
  });
  return { origin, post };
}

test('static shell, manifest and strict session boundary on loopback', async t => {
  const { origin, post } = await localDemo(t);
  for (const file of ['', 'icon.svg', 'style.css', 'app.js', 'sw.js', 'manifest.webmanifest']) {
    const response = await fetch(origin + '/xixi/' + file);
    assert.equal(response.status, 200);
    assert(response.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
    if (file.endsWith('manifest')) assert.equal((await response.json()).scope, './');
  }
  assert.equal((await fetch(origin + '/xixi/index.mjs')).status, 404);
  assert.equal((await post('/session', {})).status, 403);
  assert.equal((await post('/session', { demo: true }, null, disabled)).status, 403);
  assert.equal((await post('/fish/xixi/messages', sample)).status, 401);
  assert.equal((await post('/session', { demo: true, extra: 'a'.repeat(5000) })).status, 413);
});

test('live event, cursor catch-up, replayed request and revoke', async t => {
  const { origin, post } = await localDemo(t);
  const { grant } = await (await post('/session', { demo: true })).json();
  const get = name => fetch(origin + '/api/xixi/v1/fish/xixi/' + name, {
    headers: { Authorization: access(grant) }, signal: AbortSignal.timeout(3000)
  });
  const stream = await get('events?afterSeq=0');
  const send = async () => (await post('/fish/xixi/messages', sample, grant)).json();
  assert.equal((await send()).seq, 2);
  assert.equal((await send()).seq, 2);
  const response = await get('messages?afterSeq=1');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).map(m => m.seq), [2]);
  const reconnect = await get('events?afterSeq=1');
  await post('/devices/revoke', {}, grant);
  assert.equal((await get('messages')).status, 401);
  assert.deepEqual((await stream.text()).match(/id: \d/g), ['id: 1', 'id: 2']);
  assert.deepEqual((await reconnect.text()).match(/id: \d/g), ['id: 2']);
});

test('service worker ignores API calls, mutations and cross-origin paths', async () => {
  const events = {};
  const self = { registration: { scope: local + '/xixi/' }, addEventListener(k, cb) { events[k] = cb; } };
  vm.runInNewContext(await readFile(new URL('../../web-xixi/sw.js', import.meta.url), 'utf8'),
    { URL, self, fetch: () => Promise.resolve('static') });
  let handled = 0;
  for (const [url, method] of [[local + '/api/xixi/v1', 'GET'], [disabled + '/xixi/', 'GET'],
    [local + '/xixi/', 'POST'], [local + '/xixi/app.js', 'GET']]) {
    events.fetch({ request: { url, method }, respondWith() { handled++; } });
  }
  assert.equal(handled, 1);
});
