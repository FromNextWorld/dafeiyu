'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { parse, listen, say, sizes } = require('../BlueFish/channel.cjs');
const bridge = require('../../extensions/empress-bridge/src/pet-ipc.js');
const art = import('../BlueFish/bubble-art.mjs');
const core = import('../../shared/live2d/core/rig-kernel.js');

test('one line, strict byte decoding, bounded fields', () => {
  assert.throws(() => parse(Buffer.from([255])));
  const check = p => parse(Buffer.from(JSON.stringify({ text: '星', ...p })));
  for (const p of [{ text: '星'.repeat(161) }, { text: '\n' }, { text: '\u202e' },
    { gazeX: 1.1 }, { gazeY: null }, { scalePreset: 'large' }, { durationMs: 0 },
    { badge: 'word'.repeat(2) }, { state: 'bad' }, { facing: 0 }, { mood: 'unknown' },
    { highlight: Array(7).fill('a') }, { extra: true }, { text: '\ud800' }]) {
    assert.throws(() => check(p));
  }
  assert.equal(Array.from(check({ text: '🐳'.repeat(160) }).text).length, 160);
  assert.throws(() => parse(Buffer.alloc(2049, 32)));
  assert.deepEqual(sizes.stream, [512, 728]);
  assert.deepEqual(sizes.compact, [408, 576]);
});

test('longest phrase, explicit emphasis and text nodes only', async () => {
  const { parseHighlightSegments, computeBubbleDuration } = await art;
  const parts = parseHighlightSegments('**小鱼**看海星<em>', ['海', '海星']);
  assert.deepEqual(parts.filter(p => p.hl).map(p => p.text), ['小鱼', '海星']);
  assert.equal(parts.at(-1).text, '<em>');
  assert.equal(computeBubbleDuration('a'), 4600);
  assert.equal(computeBubbleDuration('a', 1500), 1500);
  assert.equal(computeBubbleDuration('a'.repeat(160)), 18000);
});

test('all six vector themes draw at high pixel density', async t => {
  const { drawBubbleFrame, drawBadgeIcon, MOOD_THEME } = await art;
  global.window = { devicePixelRatio: 3 };
  t.after(() => { delete global.window; });
  const commands = [];
  const ctx = new Proxy({}, { get: (_, key) => (...args) => {
    assert(args.every(a => typeof a !== 'number' || Number.isFinite(a)));
    commands.push(key);
    return { addColorStop() {} };
  } });
  const canvas = { style: {}, getContext: () => ctx };
  assert.equal(Object.keys(MOOD_THEME).length, 6);
  for (const mood of Object.keys(MOOD_THEME)) {
    drawBubbleFrame(canvas, 300, 110, mood, 140);
    assert.equal(canvas.width, 830);
    drawBadgeIcon(canvas, mood);
  }
  assert(commands.includes('stroke') && commands.includes('fill'));
});

test('fixed width under yaw, centered gaze and radial easing', async () => {
  const { socketGaze, Live2DRigKernel } = await core;
  const rig = new Live2DRigKernel({ engine: { layerMap: new Map() }, manifest: { canvasW: 3, canvasH: 4 } });
  for (const yaw of [-35, 0, 35]) {
    const k = rig.buildKinematics({ headX: yaw, eyeBalance: true }, { hop: 0, dragSway: 0 });
    const project = x => k.transformHead(...k.faceSurfaceOffset(x, .2), .19)[0];
    for (const x of [-.2, .2]) assert(Math.abs(project(x + .1) - project(x) - .1) < 1e-8);
  }
  assert.deepEqual(socketGaze(0, 0, 1, 1), [0, 0]);
  const [x, y] = socketGaze(1, 1, 1, 1);
  assert(Math.hypot(x / .1635, y / .081) <= 1);
  assert.equal(socketGaze(-1, -1, 1, 1)[0], -x);
});

test('Windows local channel, Say.ps1 and game bridge', { skip: process.platform !== 'win32' }, async t => {
  const channel = randomUUID().replaceAll('-', '');
  const messages = [];
  const server = listen(channel, p => messages.push(p));
  const previous = process.env.BLUEFISH_CHANNEL;
  t.after(() => {
    server.close();
    if (previous === undefined) delete process.env.BLUEFISH_CHANNEL;
    else process.env.BLUEFISH_CHANNEL = previous;
  });
  await once(server, 'listening');
  process.env.BLUEFISH_CHANNEL = channel;
  await say(channel, { text: '小鱼' });
  await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
    path.resolve(__dirname, '../BlueFish/Say.ps1'), '海星', '-Mood', 'calm', '-GazeX', '-0.6',
    '-Highlight', '星', '-ScalePreset', 'stream'], { windowsHide: true, timeout: 8000 });
  assert.deepEqual(messages[1], { text: '海星', mood: 'CALM', gazeX: -.6, highlight: ['星'], scalePreset: 'stream' });
  assert.equal((await bridge.showCommentaryBubble({ liveComment: '看海' })).transport, 'pipe');
  assert.equal(messages[2].text, '看海');
  await assert.rejects(say(channel, { text: 'a\nb' }));
  assert.equal(messages.length, 3);
});
