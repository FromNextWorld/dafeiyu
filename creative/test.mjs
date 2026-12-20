import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { creativeQueue, pullOnce, validateArtifact } from '../server/xixi457/creative.mjs';
import { createXixiService } from '../server/xixi457/index.mjs';
import { imageProvider } from './providers.mjs';
import { samplePng, sampleClip } from './fixtures.mjs';
import { sandboxPolicy, template, verifyGame } from './h5-game-kit.mjs';

const job = { tool: 'image', requestId: 'one', brief: 'Ball' };
const png = { type: 'image/png', bytes: samplePng(), simulated: true };
test('four asynchronous pulls, local caption process, clear provenance', async () => {
  const q = creativeQueue();
  for (const tool of ['image', 'meme', 'video', 'game']) {
    const input = { ...job, tool, requestId: tool, caption: tool === 'meme' ? 'Hello' : '' };
    const { id, status } = q.submit('a', input);
    assert.equal(status, 'queued');
    assert.equal(q.submit('a', input).id, id);
    assert.throws(() => q.artifact('a', id));
    assert.equal(await pullOnce(q), true);
    assert.equal(q.status('a', id).status, 'completed');
    const result = q.artifact('a', id);
    assert.equal(result.simulated, true);
    if (tool === 'meme') assert(!result.bytes.equals(png.bytes));
    if (tool === 'video') assert.equal(result.bytes.toString('latin1').split('FRAME\n').length, 25);
    assert.throws(() => q.artifact('b', id));
    q.drop('a');
    assert.throws(() => q.status('a', id));
  }
  assert.equal(await pullOnce(q), false);
});

test('single claim, expired lease, stale completion and replay protection', () => {
  let clock = 1;
  const q = creativeQueue({ now: () => clock, leaseMs: 10 });
  const { id } = q.submit('a', job);
  assert.throws(() => q.submit('a', { ...job, brief: 'Different' }));
  assert.throws(() => q.submit('a', { ...job, tool: 'unknown' }));
  const lease = q.claim();
  assert.equal(q.claim(), null);
  assert.throws(() => q.finish({ ...lease, ticket: 'wrong' }, png));
  clock = 11;
  assert.throws(() => q.finish(lease, png));
  assert.equal(q.status('a', id).error, 'timeout');
  assert.equal(q.claim(), null);
});

test('concurrent consumers, lost worker and late reply', async () => {
  const q = creativeQueue();
  const { id } = q.submit('a', job);
  let count = 0;
  const worker = async () => { count++; return png; };
  await Promise.all([pullOnce(q, worker), pullOnce(q, worker)]);
  assert.equal(count, 1);
  assert.equal(q.status('a', id).status, 'completed');
  let done;
  const { id: slow } = q.submit('a', { ...job, requestId: 'slow' });
  await pullOnce(q, () => new Promise(resolve => { done = resolve; }), 15);
  done(png);
  assert.equal(q.status('a', slow).error, 'timeout');
  assert.throws(() => q.artifact('a', slow));
});

test('quota, invalid artifacts and provider exceptions never become successful placeholders', async () => {
  const q = creativeQueue();
  for (const [err, code] of [['quota', 'quota'], ['details', 'provider'], ['', 'invalid']]) {
    const { id } = q.submit('a', { ...job, requestId: code });
    await pullOnce(q, async () => {
      if (err) throw Error(err);
      return { ...png, bytes: Buffer.concat([png.bytes, Buffer.of(0)]) };
    });
    assert.equal(q.status('a', id).error, code);
    assert.equal(q.status('a', id).status, 'failed');
  }
  assert.throws(() => validateArtifact('video', { type: 'video/x-yuv4mpeg', bytes: sampleClip().subarray(1), simulated: true }));
});

test('two injected provider contracts, no automatic transport', async () => {
  assert.throws(() => imageProvider({ IMAGE_PROVIDER: 'vertex' }));
  assert.throws(() => imageProvider({ IMAGE_PROVIDER: 'openai' }, () => {}));
  for (const provider of ['openai', 'vertex']) {
    const env = { IMAGE_PROVIDER: provider, IMAGE_MODEL: 'mock', IMAGE_ORIGIN: 'https://example.invalid',
      IMAGE_CREDENTIAL_FILE: 'unused', VERTEX_PROJECT: 'demo', VERTEX_LOCATION: 'example' };
    const make = imageProvider(env, async ({ route, body }) => {
      const value = png.bytes.toString('base64');
      if (provider === 'openai') {
        assert.equal(route, '/v1/images/generations');
        assert.equal(body.prompt, job.brief);
        return { status: 200, data: [{ b64_json: value }] };
      }
      assert(route.endsWith('mock:predict'));
      assert.equal(body.instances[0].prompt, job.brief);
      return { status: 200, predictions: [{ bytesBase64Encoded: value }] };
    });
    assert.deepEqual(await make(job.brief), png.bytes);
    await assert.rejects(imageProvider(env, async () => ({ status: 429 }))(job.brief), /quota/);
    await assert.rejects(imageProvider(env, async () => ({ status: 200 }))(job.brief));
  }
});

test('only the reviewed HTML can execute and the policy pins both blocks', async () => {
  for (const extra of ['<iframe>', '<form>', '<style>', '<script>', '<a href="/">']) {
    assert.throws(() => verifyGame(template.replace('<body>', '<body>' + extra)));
  }
  for (const tag of ['style', 'script']) {
    const code = template.split('<' + tag + '>')[1].split('</' + tag + '>')[0];
    assert(sandboxPolicy.includes('sha256-' + createHash('sha256').update(code).digest('base64')));
  }
  assert(sandboxPolicy.includes("connect-src 'none'"));
  assert(!/allow-same-origin|unsafe-inline|allow-popups|allow-forms/.test(sandboxPolicy));
  const ui = await readFile(new URL('../web-xixi/app.js', import.meta.url), 'utf8');
  assert(ui.includes("game.setAttribute('sandbox', 'allow-scripts')"));
  assert(!ui.includes('innerHTML'));
});

test('play through the trusted script in a mock canvas and restart', () => {
  const listeners = {}, score = {};
  const canvas = { getContext: () => new Proxy({}, { get: () => () => {} }),
    addEventListener: (k, handler) => { listeners[k] = handler; } };
  const document = { getElementById: () => score, querySelector: k => k === 'canvas' ? canvas : score };
  const code = template.split('<script>')[1].split('</script>')[0];
  vm.runInNewContext(code, { document }, { timeout: 1000 });
  const key = () => listeners.keydown({ code: 'Space', preventDefault() {} });
  for (let i = 0; i < 5; i++) key();
  assert.match(score.textContent, /重玩/);
  key();
  assert.match(score.textContent, /0 \/ 5/);
});

test('loopback HTTP acknowledgment, protected artifact and public fixed sandbox', async t => {
  const service = createXixiService().listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => { service.close(); service.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + service.address().port;
  const api = async (path, grant, data) => {
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    if (grant) headers.Authorization = ['Bearer', grant].join(' ');
    return fetch(origin + '/api/xixi/v1' + path, { method: data ? 'POST' : 'GET', headers,
      body: JSON.stringify(data), redirect: 'error' });
  };
  const join = async () => (await (await api('/session', null, { demo: true })).json()).grant;
  const a = await join(), b = await join();
  const jobs = '/creative/jobs';
  const response = await api(jobs, a, { ...job, tool: 'game' });
  assert.equal(response.status, 202);
  const { id } = await response.json();
  const path = jobs + '/' + id;
  assert.equal((await api(path, b)).status, 404);
  assert.equal((await api(path)).status, 401);
  const result = await api(path + '/artifact', a);
  assert.equal(result.headers.get('content-security-policy'), sandboxPolicy);
  assert.equal(await result.text(), template);
  const fixed = await fetch(origin + '/xixi/game.html');
  assert.equal(fixed.headers.get('content-security-policy'), sandboxPolicy);
  await api('/devices/revoke', a, {});
  assert.equal((await api(path, a)).status, 401);
});
