import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createCommentBridge, platforms } from '../server/xixi457/comments.mjs';
import { exampleAdapters } from './platform-adapters.mjs';
import { runDaemon, runOnce } from './outbound.mjs';
import { demoServer } from './demo.mjs';

const sample = Object.freeze({ kind: 'public', platform: 'channels', postId: 'shape',
  commentId: 'circle', comment: '练习题 · 几个圆？', draft: '一个圆。' });
function setup() {
  const bridge = createCommentBridge();
  const item = bridge.ingest(sample);
  const observed = [];
  const adapters = exampleAdapters(task => observed.push(task));
  const options = { dryRun: false, adapters };
  const decide = (action, row = item, text = row.draft) =>
    bridge.reviewer.review(action, { id: row.id, revision: row.revision, text });
  return { ...bridge, item, decide, observed, options };
}

test('explicit public targets, four examples and stable identities', () => {
  const { ingest, item, reviewer } = setup();
  assert.equal(platforms.length, 4);
  for (const platform of platforms) ingest({ ...sample, platform });
  assert.equal(reviewer.list().length, 4);
  assert.equal(ingest({ ...sample, draft: '新草稿' }).draft, item.draft);
  for (const changed of [{ kind: 'direct' }, { platform: 'other' }, { commentId: 3 },
    { comment: '改题' }, { draft: ' ' }, { draft: 'x'.repeat(161) }]) {
    assert.throws(() => ingest({ ...sample, ...changed }));
  }
  assert(Object.isFrozen(item));
  assert.throws(() => { item.status = 'approved'; });
});

test('no work before review or after rejection, including with adapters attached', async () => {
  const { item, decide, outbound, observed, options, ingest } = setup();
  assert.equal(outbound.review, undefined);
  assert.throws(() => decide('send'));
  assert.equal(await runOnce(outbound, options), null);
  const rejected = decide('reject');
  assert.equal(ingest(sample).status, 'rejected');
  assert.throws(() => decide('approve', rejected));
  assert.throws(() => decide('send', item));
  assert.equal(await runOnce(outbound, options), null);
  assert.equal(observed.length, 0);
});

test('approval is bound to one draft, editing requires a new decision', async () => {
  const { item, reviewer, decide, outbound, observed, options } = setup();
  assert.throws(() => reviewer.review('approve', [item]));
  assert.throws(() => reviewer.review('approve', { ...item, text: item.draft }));
  assert.throws(() => decide('approve', item, '其他文字'));
  const approved = decide('approve');
  assert.equal(await runOnce(outbound, options), null);
  assert.throws(() => decide('send', approved, '不同'));
  const edited = decide('edit', approved, '正好一个。');
  assert.equal(edited.status, 'pending_approval');
  assert.throws(() => decide('send', approved));
  assert.throws(() => decide('send', edited));
  const second = decide('approve', edited);
  decide('send', second);
  assert.throws(() => decide('send', second));
  assert.equal(await runOnce(outbound, options), 'sent');
  assert.equal(observed.length, 1);
  assert.equal(observed[0].text, edited.draft);
  assert.equal(observed[0].postId, item.postId);
  assert(!('comment' in observed[0]));
});

test('dry-run is the default, including non-boolean switches', async () => {
  for (const value of [undefined, true, null, 0, 'false']) {
    const { decide, observed, options, outbound } = setup();
    decide('send', decide('approve'));
    assert.equal(await runOnce(outbound, { ...options, dryRun: value }), 'dry_run');
    assert.equal(await runOnce(outbound, options), null);
    assert.equal(observed.length, 0);
  }
});

test('one claim under contention and no duplicate after reimport', async () => {
  const { decide, outbound, observed, options, ingest } = setup();
  decide('send', decide('approve'));
  assert.deepEqual(await Promise.all([runOnce(outbound, options), runOnce(outbound, options)]), ['sent', null]);
  assert.equal(ingest(sample).status, 'sent');
  assert.equal(await runOnce(outbound, options), null);
  assert.equal(observed.length, 1);
});

test('receipt needs exact claim, duplicate acknowledgment is idempotent', () => {
  const { decide, outbound } = setup();
  decide('send', decide('approve'));
  const claim = outbound.claim();
  assert.equal(outbound.claim(), null);
  for (const nonce of [undefined, 'wrong']) assert.throws(() => outbound.receipt({ ...claim, nonce }, 'sent'));
  assert.throws(() => outbound.receipt(claim, 'approved'));
  assert.equal(outbound.receipt(claim, 'sent'), 'sent');
  assert.equal(outbound.receipt(claim, 'sent'), 'sent');
  assert.throws(() => outbound.receipt(claim, 'failed'));
});

test('failure and uncertain delivery never retry automatically', async () => {
  for (const [adapter, expected] of [[null, 'failed'], [async () => 'failed', 'failed'],
    [async () => { throw Error(); }, 'needs_manual_verify'], [() => new Promise(() => {}), 'needs_manual_verify']]) {
    const { decide, outbound, reviewer } = setup();
    decide('send', decide('approve'));
    assert.equal(await runOnce(outbound, { dryRun: false, adapters: { channels: adapter }, timeoutMs: 10 }), expected);
    assert.equal(outbound.claim(), null);
    assert.throws(() => decide('send', reviewer.list()[0]));
  }
});

test('daemon stops cleanly and skips adjacent pending rows', async () => {
  const { decide, outbound, reviewer, ingest } = setup();
  const signal = new AbortController();
  ingest({ ...sample, commentId: 'square' });
  decide('send', decide('approve'));
  const loop = runDaemon(outbound, signal.signal);
  await delay(15);
  signal.abort();
  await loop;
  assert.deepEqual(reviewer.list().map(row => row.status), ['dry_run', 'pending_approval']);
});

test('web boundary rejects forged origins, stale edits, batch and worker routes', async t => {
  const srv = demoServer().listen(0, '127.0.0.1');
  await once(srv, 'listening');
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const get = async () => (await fetch(origin + '/comments/list')).json();
  const { session, items, dryRun } = await get();
  assert(dryRun);
  const item = items[0];
  const post = (action, row, from = origin, key = session) => fetch(origin + '/comments/' + action, {
    method: 'POST', headers: { Origin: from, 'X-Review-Session': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: row.id, revision: row.revision, text: row.draft })
  });
  assert.equal((await post('approve', item, 'https://example.invalid')).status, 403);
  assert.equal((await post('approve', item, origin, '')).status, 403);
  for (const action of ['batch-approve', 'worker/claim', 'worker/receipt']) {
    assert.equal((await post(action, item)).status, 404);
  }
  assert.equal((await post('send', item)).status, 409);
  const accepted = await (await post('approve', item)).json();
  assert.equal(accepted.status, 'approved');
  assert.equal((await post('send', item)).status, 409);
  assert.equal((await post('send', accepted)).status, 200);
  assert.equal((await post('send', accepted)).status, 409);
  await post('reject', items[1]);
  let rows;
  for (let i = 0; i < 20; i++) {
    rows = (await get()).items;
    if (rows[0].status === 'dry_run') break;
    await delay(50);
  }
  assert.deepEqual(rows.map(r => r.status), ['dry_run', 'rejected', 'pending_approval', 'pending_approval']);
});

test('simulated web clicks approve one draft, then queue only that row', async () => {
  const { reviewer, ingest, observed } = setup();
  ingest({ ...sample, commentId: 'square' });
  class Element {
    children = [];
    setAttribute() {}
    append(...children) {
      this.children.push(...children);
      for (const c of children) c.parent = this;
    }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    replaceWith(next) {
      this.parent.children[this.parent.children.indexOf(this)] = next;
      next.parent = this.parent;
    }
  }
  const section = new Element();
  const document = { querySelector: () => section, getElementById: () => new Element(), createElement: () => new Element() };
  const fetch = async (url, init) => ({ ok: true, json: async () => init.body
    ? reviewer.review(url.split('/').at(-1), JSON.parse(init.body))
    : { dryRun: true, items: reviewer.list(), session: 'demo' } });
  const ui = await readFile(new URL('./review.js', import.meta.url), 'utf8');
  await vm.runInNewContext(ui, { document, fetch }, { timeout: 1000 });
  const primary = () => section.children[0].children[3].children[2];
  assert.equal(primary().textContent, '批准此稿');
  await primary().onclick();
  assert.equal(primary().textContent, '模拟发送');
  assert.equal(reviewer.list()[0].status, 'approved');
  await primary().onclick();
  assert.deepEqual(reviewer.list().map(r => r.status), ['approved_queued', 'pending_approval']);
  assert.equal(observed.length, 0);
});
