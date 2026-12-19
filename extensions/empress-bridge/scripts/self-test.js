'use strict';

/**
 * 100% side-effect-free offline self-test suite for empress-bridge-candidate (MIT).
 * - ZERO real screen capture, ZERO FishCtl.exe / WPF bubble popups, ZERO mouse clicks,
 *   ZERO disk log/image writes, ZERO adb/phone/Steam touches.
 * - Compatible with Node v18.20.4 and Node v24.11.0.
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const { once } = require('events');
const path = require('path');

const {
  MAX_JPEG_BYTES,
  MAX_TEXT_ESCAPED_UTF8_BYTES,
  MAX_INNER_JSON_UTF8_BYTES,
  LOWERCASE_UUIDV4_RE,
  isWellFormedFallback,
  isWellFormedString,
  parseOneTimeKeyBytes,
  validateScreenImage,
  validateV1InnerPayload,
} = require('../src/jpeg-contract');
const {
  MAX_FORMAL_TEXT_UTF8_BYTES,
  computeChoicesSignature,
  decodeStrictUtf8JsonBytes,
  parseStrictJsonNoDuplicateKeys,
  createReplayGuard,
  parseFormalThreeLineText,
  verifyScreen440ReplyBytes,
  verifyScreen440AuthenticatedEnvelope,
  consumeVerifiedReply,
} = require('../src/screen440-reply-verifier');
const {
  SCREEN440_REQUEST_AAD,
  SCREEN440_MAX_OUTER_BYTES,
  askScreen440,
  sealScreen440Reply,
  openScreen440Request,
} = require('../src/aes-gcm-envelope');
const { BrainClient, DEFAULT_USB_LOOPBACK_URL, parseBrainReplyStrict } = require('../src/brain-client');
const { runSingleTick } = require('../src/bridge');
const { formatBlueFishLine } = require('../src/pet-ipc');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.gif', '.tif', '.tiff']);

function countImageFilesRecursive(dir) {
  const found = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (IMAGE_EXTS.has(ext)) {
          found.push(full);
        }
      }
    }
  }
  walk(dir);
  return found;
}

/**
 * Construct a valid 512x288 8-bit 3-channel baseline SOF0 JPEG purely in memory.
 */
function buildSyntheticMinimalBaselineJpeg() {
  const seg = (n, a) => Buffer.from([255, n, (a.length + 2) >> 8, (a.length + 2) & 255, ...a]);
  return Buffer.concat([
    Buffer.from([255, 216]),
    seg(224, [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    seg(219, [0, ...Array(64).fill(1 + (crypto.randomBytes(1)[0] % 63))]),
    seg(192, [8, 1, 32, 2, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0]),
    ...[0, 16].map((t) => seg(196, [t, 1, ...Array(15).fill(0), 0])),
    seg(218, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]),
    Buffer.alloc(1728),
    Buffer.from([255, 217]),
  ]);
}

function buildStubCapture(jpegBuf, choicesOverride = null) {
  const data = jpegBuf.toString('base64');
  const choices =
    choicesOverride !== null
      ? choicesOverride
      : [
          { choiceIndex: 1, text: '1. 当众饮下以示坦荡', bbox: { x: 1156, y: 279, width: 275, height: 34 }, clickPoint: { x: 1294, y: 296 } },
          { choiceIndex: 2, text: '2. 借口身子不适暗中留证', bbox: { x: 1158, y: 415, width: 336, height: 34 }, clickPoint: { x: 1326, y: 432 } },
          { choiceIndex: 3, text: '3. 反将一军请贵妃同饮', bbox: { x: 1162, y: 550, width: 305, height: 35 }, clickPoint: { x: 1314, y: 568 } },
        ];
  return {
    capturedAt: new Date().toISOString(),
    elapsedMs: 1,
    sourceMode: 'in-memory-stub',
    windowTitle: '[InMemoryStub]',
    windowHandle: 0,
    sourceRect: { x: 0, y: 0, width: 1920, height: 1080 },
    visualHash: 'abcdef0123456789abcdef0123456789abcd',
    fingerprint: 'stub_fp_1234567890abcdef',
    ocrLanguage: 'zh-Hans-CN',
    classified: {
      allLines: [],
      subtitles: [],
      subtitleText: '韦贵妃：妹妹刚入掖庭，这杯桂花酿可敢当众饮下？',
      choices,
      hud: [],
      hasChoices: choices.length > 0,
    },
    image: {
      mediaType: 'image/jpeg',
      width: 512,
      height: 288,
      data,
    },
    jpegCheck: validateScreenImage({
      mediaType: 'image/jpeg',
      width: 512,
      height: 288,
      data,
    }),
    jpegQuality: 72,
  };
}

/**
 * Run all 14 official Screen440 modes + 4 formal/tamper/UTF-8/replay modes = 18 AES-128-GCM loopback tests.
 */
async function runScreen440LoopbackSuite() {
  const text = '《盛世天下 女帝篇》画面右边有什么？';
  const formalReplyText =
    '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？';
  const modes = [
    'fixture',
    'error',
    'tag',
    'nonce',
    'status',
    'id',
    'simulated',
    'source',
    'calls',
    'finish',
    'image',
    'extra',
    'duplicate',
    'noReply',
    'formalSession',
    'ciphertextTamper',
    'invalidUtf8Raw',
    'replyReplay',
  ];

  const sharedReplayGuard = createReplayGuard();

  async function runOneMode(mode) {
    const jpeg = buildSyntheticMinimalBaselineJpeg();
    const jpegForReplay = mode === 'replyReplay' ? Buffer.from(jpeg) : null;
    const id = crypto.randomUUID().toLowerCase();
    const secret = crypto.randomBytes(16);
    const key = Buffer.from(secret);
    const digest = crypto.createHash('sha256').update(jpeg).digest('hex');
    let requests = 0;
    let verified = false;

    const srv = http.createServer(async (req, res) => {
      try {
        assert.strictEqual(++requests <= 2, true);
        assert.strictEqual(req.method, 'POST');
        assert.strictEqual(req.url, '/v1/screen');
        assert.strictEqual(req.headers.host, '127.0.0.1:' + srv.address().port);
        const chunks = [];
        for await (const part of req) chunks.push(part);
        const raw = Buffer.concat(chunks);
        assert.strictEqual(raw.length, Number(req.headers['content-length']));
        assert.ok(raw.length <= SCREEN440_MAX_OUTER_BYTES);

        const e = JSON.parse(raw.toString('utf8'));
        const box = Buffer.from(e.body, 'base64');
        const dec = crypto.createDecipheriv('aes-128-gcm', secret, Buffer.from(e.nonce, 'base64'));
        dec.setAAD(SCREEN440_REQUEST_AAD);
        dec.setAuthTag(box.subarray(-16));
        const b = Buffer.concat([dec.update(box.subarray(0, -16)), dec.final()]);
        const q = JSON.parse(b.toString('utf8'));
        b.fill(0);

        const bytes = Buffer.from(q.image.data, 'base64');
        assert.strictEqual(q.v, 1);
        assert.strictEqual(q.kind, 'screen');
        assert.strictEqual(q.requestId, id);
        assert.ok(Math.abs(q.issuedAt - Date.now()) < 30000);
        assert.strictEqual(q.text, text);
        assert.strictEqual(Object.keys(q).length, 6);
        assert.strictEqual(Object.keys(q.image).length, 4);
        assert.strictEqual(q.image.width, 512);
        assert.strictEqual(q.image.height, 288);
        assert.strictEqual(q.image.mediaType, 'image/jpeg');
        assert.strictEqual(crypto.createHash('sha256').update(bytes).digest('hex'), digest);
        bytes.fill(0);
        verified = true;

        if (mode === 'noReply') {
          res.destroy();
          return;
        }

        const status = mode === 'error' ? 422 : 200;
        let out;
        if (mode === 'error') {
          out = { v: 1, ok: false, error: 'INVALID_IMAGE' };
        } else if (mode === 'formalSession' || mode === 'replyReplay') {
          out = {
            v: 1,
            requestId: id,
            ok: true,
            source: 'screen:session',
            simulated: false,
            calls: 1,
            finish: 'stop',
            text: formalReplyText,
          };
        } else {
          out = {
            v: 1,
            requestId: id,
            ok: true,
            source: 'screen:fixture',
            simulated: true,
            calls: 1,
            finish: 'stop',
            text: '隔离图样 ' + digest.slice(0, 12),
          };
        }

        if (mode === 'id') out.requestId = crypto.randomUUID().toLowerCase();
        if (mode === 'simulated') out.simulated = false;
        if (mode === 'source') out.source = 'other';
        if (mode === 'calls') out.calls = 2;
        if (mode === 'finish') out.finish = 'length';
        if (mode === 'image') out.text = 'unexpected';
        if (mode === 'extra') out.extra = true;

        let rawJsonOverride = null;
        let rawBytesOverride = null;
        if (mode === 'duplicate') {
          rawJsonOverride = '{"v":1,' + JSON.stringify(out).slice(1);
        } else if (mode === 'invalidUtf8Raw') {
          const base = Buffer.from(JSON.stringify(out), 'utf8');
          const markerIdx = base.indexOf(Buffer.from('"text":"', 'utf8')) + 8;
          rawBytesOverride = Buffer.concat([
            base.subarray(0, markerIdx),
            Buffer.from([0xff]),
            base.subarray(markerIdx),
          ]);
        }

        const sealed = sealScreen440Reply(out, {
          key: secret,
          requestNonce: mode === 'nonce' ? 'changed' : e.nonce,
          statusCode: status,
          rawJsonOverride,
          rawBytesOverride,
          tamperLastByte: mode === 'tag',
        });

        let wireBuf = sealed.outerBuffer;
        if (mode === 'ciphertextTamper') {
          const parsedOuter = JSON.parse(wireBuf.toString('utf8'));
          const bodyBytes = Buffer.from(parsedOuter.body, 'base64');
          bodyBytes[0] ^= 0x80; // flip first ciphertext byte
          parsedOuter.body = bodyBytes.toString('base64');
          wireBuf = Buffer.from(JSON.stringify(parsedOuter), 'utf8');
        }

        res.writeHead(mode === 'status' ? 409 : status, {
          'Content-Type': 'application/json',
          'Content-Length': wireBuf.length,
          'Cache-Control': 'no-store',
          Connection: 'close',
        });
        res.end(wireBuf);
      } catch (_) {
        res.destroy();
      }
    });

    srv.listen(0, '127.0.0.1');
    await once(srv, 'listening');
    try {
      const a = await askScreen440({
        text,
        jpeg,
        key,
        requestId: id,
        port: srv.address().port,
        replayGuard: mode === 'replyReplay' ? sharedReplayGuard : null,
        consumeOnSuccess: mode === 'replyReplay',
      }).catch((err) => err.message);

      assert.strictEqual(verified, true, `Mode ${mode}: server did not verify request`);
      assert.strictEqual(key.some(Boolean), false, `Mode ${mode}: key buffer not zeroed`);
      assert.strictEqual(jpeg.some(Boolean), false, `Mode ${mode}: jpeg buffer not zeroed`);

      if (mode === 'fixture') {
        assert.ok(
          a &&
            a.ok === true &&
            a.verdict === 'fixture-only' &&
            a.simulated === true &&
            a.allowAction === false &&
            a.logAsReal === false &&
            a.requestId === id
        );
      } else if (mode === 'formalSession') {
        assert.ok(
          a &&
            a.ok === true &&
            a.verdict === 'valid-structure-only' &&
            a.simulated === false &&
            a.source === 'screen:session' &&
            a.allowAction === false &&
            a.logAsReal === false &&
            a.parsed.choiceIndex === 2 &&
            a.parsed.choiceTag === '【选2】'
        );
      } else if (mode === 'replyReplay') {
        assert.ok(a && a.ok === true && a.verdict === 'valid-structure-only');
        // Second call reusing the exact same consumed requestId MUST be rejected by replayGuard -> UNVERIFIED
        const jpeg2 = jpegForReplay;
        const key2 = Buffer.from(secret);
        const replayRes = await askScreen440({
          text,
          jpeg: jpeg2,
          key: key2,
          requestId: id,
          port: srv.address().port,
          replayGuard: sharedReplayGuard,
          consumeOnSuccess: true,
        }).catch((err) => err.message);
        assert.strictEqual(replayRes, 'UNVERIFIED', 'Replayed requestId must be rejected');
        assert.strictEqual(key2.some(Boolean), false);
        assert.strictEqual(jpeg2.some(Boolean), false);
      } else if (mode === 'error') {
        assert.ok(a && a.ok === false && a.error === 'INVALID_IMAGE');
      } else if (mode === 'noReply') {
        assert.strictEqual(a, 'NO_REPLY');
      } else {
        assert.strictEqual(a, 'UNVERIFIED', `Mode ${mode}: expected UNVERIFIED, got ${JSON.stringify(a)}`);
      }
    } finally {
      secret.fill(0);
      srv.close();
      await once(srv, 'close');
    }
  }

  for (const mode of modes) {
    await runOneMode(mode);
  }
  return { passed: modes.length, total: modes.length, modes };
}

function runStrictVerifierAndParserUnitTests() {
  // 1. UTF-8 / lone surrogate checks (Node 24 native + Node 18 fallback)
  for (const s of ['盛世天下女帝篇', '测试emoji🐋正常代理对', 'ASCII + 中文 123']) {
    assert.strictEqual(isWellFormedString(s), true);
    assert.strictEqual(isWellFormedFallback(s), true);
  }
  for (const s of ['前置\uD800后置', '前置\uDC00后置', '\uDC00\uD800', '结尾\uD83D']) {
    assert.strictEqual(isWellFormedString(s), false);
    assert.strictEqual(isWellFormedFallback(s), false);
  }

  // 2. Nested duplicate key & prototype pollution key rejection
  assert.throws(() => parseStrictJsonNoDuplicateKeys('{"a":1,"a":2}'), /Duplicate JSON key/);
  assert.throws(() => parseStrictJsonNoDuplicateKeys('{"outer":{"k":1,"k":2}}'), /Duplicate JSON key/);
  assert.throws(() => parseStrictJsonNoDuplicateKeys('{"__proto__":{"polluted":true}}'), /Forbidden JSON key/);
  assert.throws(() => parseStrictJsonNoDuplicateKeys('{"constructor":{}}'), /Forbidden JSON key/);
  assert.throws(() => parseStrictJsonNoDuplicateKeys('{"prototype":{}}'), /Forbidden JSON key/);

  // 3. Formal 3-line boundary checks (zero silent truncation, zero default fabrication)
  const c40 = '字'.repeat(40);
  const c41 = '字'.repeat(41);
  const f80 = '评'.repeat(80);
  const f81 = '评'.repeat(81);

  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【观望】\n首评：${f80}`).ok, true);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【观望】\n首评：${f80}`).parsed.choiceIndex, null);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选1】\n首评：${f80}`).parsed.choiceIndex, 1);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选99】\n首评：${f80}`).parsed.choiceIndex, 99);

  // Rejections
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c41}\n选择：【选1】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选1】\n首评：${f81}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选0】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选02】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选100】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\r\n选择：【选1】\r\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(` 吐槽：${c40}\n选择：【选1】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\u3000\n选择：【选1】\n首评：${f80}`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选1】\n首评：含\uFEFF隐藏符`).ok, false);
  assert.strictEqual(parseFormalThreeLineText(`吐槽：${c40}\n选择：【选1】\n首评：含\t制表符`).ok, false);
  assert.strictEqual(parseBrainReplyStrict('随意文字').ok, false);

  // 4. Context time/age/revoked/used/current checks
  const reqId = crypto.randomUUID().toLowerCase();
  const baseBody = Buffer.from(
    JSON.stringify({
      v: 1,
      requestId: reqId,
      ok: true,
      source: 'screen:session',
      simulated: false,
      calls: 1,
      finish: 'stop',
      text: '吐槽：先稳住看看！\n选择：【选2】\n首评：大家怎么看？',
    }),
    'utf8'
  );
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, issuedAtDeltaMs: -30000, ageMs: 44999 } }).ok, true);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, issuedAtDeltaMs: -30001 } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, issuedAtDeltaMs: 30001 } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, ageMs: 45000 } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, ageMs: 600000 } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, ageMs: -1 } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: false } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, used: true } }).ok, false);
  assert.strictEqual(verifyScreen440ReplyBytes(baseBody, { expectedRequestId: reqId, context: { current: true, revoked: true } }).ok, false);

  // 5. BlueFish line sanitizer unit check (pure string function, zero process launch)
  assert.strictEqual(formatBlueFishLine('[离线合成演练] 第一行\r\n第二行'), '【离线合成演练】 第一行 第二行');

  return { passed: 27, total: 27 };
}

function makeAuthenticatedFormalBundle({
  text,
  startMono = 2000000,
  unsealOffsetMs = 1000,
  permitWindowMs = 300000,
  permitId = 'permit_selftest_001',
}) {
  const key = crypto.randomBytes(16);
  const requestId = crypto.randomUUID().toLowerCase();
  const requestNonce = crypto.randomBytes(12).toString('base64');
  const imageHashPrefix12 = crypto.randomBytes(6).toString('hex');
  const replyObj = {
    v: 1,
    requestId,
    ok: true,
    source: 'screen:session',
    simulated: false,
    calls: 1,
    finish: 'stop',
    text,
  };
  const sealed = sealScreen440Reply(replyObj, { key, requestNonce, statusCode: 200 });
  const baseContext = {
    current: true,
    used: false,
    revoked: false,
    permitId,
    activeRequestId: requestId,
    issuedAtDeltaMs: 0,
    questionStartMonoMs: startMono,
    permitExpiresMonoMs: startMono + permitWindowMs,
  };
  const unsealed = verifyScreen440AuthenticatedEnvelope({
    statusCode: 200,
    rawBodyBuf: sealed.outerBuffer,
    key,
    requestNonce,
    expectedRequestId: requestId,
    expectedImageHashPrefix12: imageHashPrefix12,
    context: baseContext,
    clock: { monoNowMs: () => startMono + unsealOffsetMs },
  });
  key.fill(0);
  return {
    requestId,
    requestNonce,
    imageHashPrefix12,
    permitId,
    startMono,
    baseContext,
    unsealed,
    verifiedResult: unsealed.verifiedResult,
  };
}

async function runConsumerGateAndBridgeTests() {
  const jpegBuf = buildSyntheticMinimalBaselineJpeg();
  const stubCapture = buildStubCapture(jpegBuf);
  const exitCalls = { bubble: 0, forward: 0, click: 0, log: 0 };

  const strictNoSideEffectDeps = {
    captureAndOcr: async () => stubCapture,
    getCurrentSceneSnapshot: async () => ({
      sceneFingerprint: stubCapture.fingerprint,
      choices: stubCapture.classified.choices,
    }),
    showCommentaryBubble: async () => {
      exitCalls.bubble += 1;
      return { ok: true, mode: 'mock-bubble' };
    },
    forwardToDesktopPet: async () => {
      exitCalls.forward += 1;
      return { forwarded: true };
    },
    performSafeClick: async () => {
      exitCalls.click += 1;
      return { ok: true, mode: 'mock-click', clicked: true };
    },
    appendSessionComment: () => {
      exitCalls.log += 1;
      return { logPath: 'mock://memory' };
    },
  };

  // Case 1: CHOICE_OUT_OF_RANGE hard reject with authenticated envelope (NEVER rewrite to 1!)
  const oor1 = makeAuthenticatedFormalBundle({
    text: '吐槽：选第5个试试？\n选择：【选5】\n首评：越界选项必须硬拒绝！',
  });
  const oorGate = consumeVerifiedReply(oor1.verifiedResult, {
    expectedRequestId: oor1.requestId,
    expectedImageHashPrefix12: oor1.imageHashPrefix12,
    expectedRequestNonce: oor1.requestNonce,
    expectedPermitId: oor1.permitId,
    context: oor1.baseContext,
    replayGuard: createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => oor1.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: stubCapture.fingerprint,
    currentSceneFingerprint: stubCapture.fingerprint,
    dispatchedChoices: stubCapture.classified.choices,
    currentChoices: stubCapture.classified.choices,
  });
  assert.strictEqual(oorGate.ok, false);
  assert.strictEqual(oorGate.verdict, 'reject');
  assert.strictEqual(oorGate.reason, 'CHOICE_OUT_OF_RANGE');
  assert.strictEqual(oorGate.allowAction, false);
  assert.strictEqual(oorGate.logAsReal, false);

  // Also test CHOICE_OUT_OF_RANGE when currentChoices is empty []
  const oorEmpty = makeAuthenticatedFormalBundle({
    text: '吐槽：空列表选第1个？\n选择：【选1】\n首评：空选项列表必须硬拒绝！',
  });
  const oorEmptyGate = consumeVerifiedReply(oorEmpty.verifiedResult, {
    expectedRequestId: oorEmpty.requestId,
    expectedImageHashPrefix12: oorEmpty.imageHashPrefix12,
    expectedRequestNonce: oorEmpty.requestNonce,
    expectedPermitId: oorEmpty.permitId,
    context: oorEmpty.baseContext,
    replayGuard: createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => oorEmpty.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: stubCapture.fingerprint,
    currentSceneFingerprint: stubCapture.fingerprint,
    dispatchedChoices: [],
    currentChoices: [],
  });
  assert.strictEqual(oorEmptyGate.ok, false);
  assert.strictEqual(oorEmptyGate.reason, 'CHOICE_OUT_OF_RANGE');

  // Case 2: Bridge runSingleTick with CHOICE_OUT_OF_RANGE -> hard reject, 0 side effects
  const oorBridge = makeAuthenticatedFormalBundle({
    text: '吐槽：选第5个试试？\n选择：【选5】\n首评：越界选项必须硬拒绝！',
  });
  const oorTick = await runSingleTick(
    {
      windowPattern: 'Stub',
      synthetic: false,
      execution: true,
      liveMode: true,
      roundApproved: true,
      autoClick: true,
      dryRun: false,
      showBubble: true,
      expectedPermitId: oorBridge.permitId,
      expectedRequestNonce: oorBridge.requestNonce,
      replayGuard: createReplayGuard(),
      context: oorBridge.baseContext,
    },
    {
      analyzeScreen: async () => ({
        skipped: false,
        ok: true,
        verdict: oorBridge.unsealed.verdict,
        mode: 'stub-formal',
        requestId: oorBridge.requestId,
        requestNonce: oorBridge.requestNonce,
        imageHashPrefix12: oorBridge.imageHashPrefix12,
        issuedAt: Date.now(),
        source: 'screen:session',
        simulated: false,
        verifiedResult: oorBridge.verifiedResult,
        context: oorBridge.baseContext,
        callCount: 1,
      }),
    },
    1,
    {
      ...strictNoSideEffectDeps,
      clock: { monoNowMs: () => oorBridge.startMono + 2000 },
    }
  );
  assert.strictEqual(oorTick.verdict, 'reject');
  assert.strictEqual(oorTick.firewall.reason, 'CHOICE_OUT_OF_RANGE');
  assert.strictEqual(oorTick.allowAction, false);
  assert.strictEqual(oorTick.logAsReal, false);
  assert.strictEqual(exitCalls.click, 0);
  assert.strictEqual(exitCalls.bubble, 0);
  assert.strictEqual(exitCalls.log, 0);

  // Case 3: Default autoClick=false with authenticated choice #2 in approved liveMode -> logAsReal=true, allowAction=false
  const okBundle = makeAuthenticatedFormalBundle({
    text: '吐槽：这杯酒有蹊跷，先留证！\n选择：【选2】\n首评：你们这局敢直接喝吗？',
  });
  const defaultNoClickGate = consumeVerifiedReply(okBundle.verifiedResult, {
    expectedRequestId: okBundle.requestId,
    expectedImageHashPrefix12: okBundle.imageHashPrefix12,
    expectedRequestNonce: okBundle.requestNonce,
    expectedPermitId: okBundle.permitId,
    context: okBundle.baseContext,
    replayGuard: createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => okBundle.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    // autoClick omitted -> defaults to false!
    dispatchedSceneFingerprint: stubCapture.fingerprint,
    currentSceneFingerprint: stubCapture.fingerprint,
    dispatchedChoices: stubCapture.classified.choices,
    currentChoices: stubCapture.classified.choices,
  });
  assert.strictEqual(defaultNoClickGate.ok, true);
  assert.strictEqual(defaultNoClickGate.verdict, 'valid-structure-only');
  assert.strictEqual(defaultNoClickGate.logAsReal, true);
  assert.strictEqual(defaultNoClickGate.allowAction, false);
  assert.strictEqual(defaultNoClickGate.gateReason, 'AUTO_CLICK_DISABLED_BY_DEFAULT');

  // Case 4: Mock-brain fixture + attempted --live-click -> hard blocked, 0 side effects
  const mockClient = new BrainClient({ mockBrain: true });
  const mockTick1 = await runSingleTick(
    {
      windowPattern: 'Stub',
      mockBrain: true,
      offlineSyntheticDrill: false,
      synthetic: true,
      execution: false,
      liveMode: false,
      roundApproved: false,
      autoClick: true,
      dryRun: false, // attempt --live-click
      showBubble: true,
      context: { current: true },
    },
    mockClient,
    1,
    strictNoSideEffectDeps
  );
  assert.strictEqual(mockTick1.verdict, 'fixture-only');
  assert.strictEqual(mockTick1.allowAction, false);
  assert.strictEqual(mockTick1.logAsReal, false);
  assert.strictEqual(mockTick1.clickResult.clicked, false);
  assert.strictEqual(mockTick1.clickResult.reason, 'SIMULATED_RESPONSE_LIVE_CLICK_FORBIDDEN');
  assert.strictEqual(mockTick1.bubbleResult.blocked, true);
  assert.strictEqual(mockTick1.logBlocked, true);
  assert.strictEqual(exitCalls.click, 0);
  assert.strictEqual(exitCalls.bubble, 0);
  assert.strictEqual(exitCalls.log, 0);

  // Case 5: Deduplication check on identical frame fingerprint
  const mockTick2 = await runSingleTick(
    {
      windowPattern: 'Stub',
      mockBrain: true,
      dryRun: true,
      showBubble: false,
      context: { current: true },
    },
    mockClient,
    2,
    strictNoSideEffectDeps
  );
  assert.strictEqual(mockTick2.deduped, true);
  assert.strictEqual(mockTick2.skipReason, 'DUPLICATE_SCENE_FINGERPRINT');
  assert.strictEqual(mockTick2.brainCallCount, 1);

  return {
    passed: 6,
    total: 6,
    choiceOutOfRangeRejected: true,
    defaultAutoClickDisabled: true,
    simulatedLiveClickBlocked: true,
    dedupeVerified: true,
    realExitCalls: exitCalls,
  };
}

async function runNegativeContractTests() {
  const jpegBuf = buildSyntheticMinimalBaselineJpeg();
  const validCapture = buildStubCapture(jpegBuf);
  const validImage = validCapture.image;

  // 1. Extra 5th key on image must fail
  assert.throws(() => validateScreenImage({ ...validImage, extraKey: 123 }), /exactly 4 keys/);
  // 2. Non-512x288 dimensions must fail
  assert.throws(() => validateScreenImage({ ...validImage, width: 512, height: 300 }), /fixed 512x288/);
  // 3. Wrong mediaType must fail
  assert.throws(() => validateScreenImage({ ...validImage, mediaType: 'image/png' }), /image\/jpeg/);
  // 4. data: URL prefix must fail
  assert.throws(() => validateScreenImage({ ...validImage, data: 'data:image/jpeg;base64,' + validImage.data }), /data: URL prefix/);
  // 5. Newline inside Base64 must fail
  assert.throws(() => validateScreenImage({ ...validImage, data: validImage.data.slice(0, 16) + '\n' + validImage.data.slice(16) }), /no whitespace or newlines/);
  // 6. Progressive JPEG SOF2 (0xFFC2) must be rejected
  const sof2Buf = Buffer.from(validImage.data, 'base64');
  let patched = false;
  for (let i = 2; i < sof2Buf.length - 1; i++) {
    if (sof2Buf[i] === 0xff && sof2Buf[i + 1] === 0xc0) {
      sof2Buf[i + 1] = 0xc2;
      patched = true;
      break;
    }
  }
  assert.ok(patched);
  assert.throws(() => validateScreenImage({ ...validImage, data: sof2Buf.toString('base64') }), /SOF2/);
  // 7. Raw JPEG > 40,960 bytes must fail
  const oversizedBuf = Buffer.concat([Buffer.from(validImage.data, 'base64'), Buffer.alloc(41000, 0)]);
  assert.throws(() => validateScreenImage({ ...validImage, data: oversizedBuf.toString('base64') }), /exceeds max Base64 length|byte size/);
  // 8. Uppercase UUIDv4 must fail
  assert.throws(() => validateV1InnerPayload({ v: 1, requestId: crypto.randomUUID().toUpperCase(), issuedAt: Date.now(), kind: 'screen', text: '测试', image: validImage }), /lowercase UUIDv4/);
  // 9. Missing issuedAt must fail
  assert.throws(() => validateV1InnerPayload({ v: 1, requestId: crypto.randomUUID().toLowerCase(), kind: 'screen', text: '测试', image: validImage }), /exact keys/);
  // 10. text > 4,096 JSON-escaped UTF-8 bytes must fail
  assert.throws(() => validateV1InnerPayload({ v: 1, requestId: crypto.randomUUID().toLowerCase(), issuedAt: Date.now(), kind: 'screen', text: '字'.repeat(1400), image: validImage }), /4096B/);
  // 11. Lone surrogate in text must fail
  assert.throws(() => validateV1InnerPayload({ v: 1, requestId: crypto.randomUUID().toLowerCase(), issuedAt: Date.now(), kind: 'screen', text: '非法\uD800代理', image: validImage }), /well-formed UTF-8/);
  // 12. Direct Go internal port 47364 must be refused
  const guardClient = new BrainClient({ url: 'http://127.0.0.1:47364/v1/screen' });
  assert.throws(() => guardClient.assertSafeEndpointUrl('http://127.0.0.1:47364/v1/screen'), /47364/);
  // 13. Plaintext live-send without 16-byte one-time key must be refused
  const liveNoKeyClient = new BrainClient({ url: DEFAULT_USB_LOOPBACK_URL, mockBrain: false });
  await assert.rejects(
    async () => {
      await liveNoKeyClient.analyzeScreen({ capture: validCapture, force: true });
    },
    (err) => err && err.code === 'ONE_TIME_KEY_REQUIRED_REFUSING_PLAINTEXT'
  );
  // 14. Invalid 32-char hex key must fail
  assert.throws(() => parseOneTimeKeyBytes('A'.repeat(32)), /32 lowercase hex/);
  assert.throws(() => parseOneTimeKeyBytes('a'.repeat(30)), /32 lowercase hex/);

  return { passed: 14, total: 14 };
}

/**
 * Rule C: 8-group synthetic dual-clock & stale-scene/revocation matrix (100% side-effect-free).
 */
async function runDualClockAndStaleSceneMatrix() {
  const jpegBuf = buildSyntheticMinimalBaselineJpeg();
  const stubCapture = buildStubCapture(jpegBuf);
  const reqId = crypto.randomUUID().toLowerCase();
  const validFormalBytes = Buffer.from(
    JSON.stringify({
      v: 1,
      requestId: reqId,
      ok: true,
      source: 'screen:session',
      simulated: false,
      calls: 1,
      finish: 'stop',
      text: '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？',
    }),
    'utf8'
  );

  const startMono = 1000000;
  const matrixResults = [];

  // Group 1: issuedAtDeltaMs = +/-30000 pass; +/-30001 and -31000 (vector #22) reject with STALE_ISSUED_AT_SKEW
  const g1PassPos = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 30000 },
  });
  const g1PassNeg = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: -30000 },
  });
  const g1RejPos = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 30001 },
  });
  const g1RejNeg = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: -30001 },
  });
  const g1RejVec22 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: -31000 },
  });
  assert.strictEqual(g1PassPos.verdict, 'valid-structure-only');
  assert.strictEqual(g1PassNeg.verdict, 'valid-structure-only');
  assert.strictEqual(g1RejPos.verdict, 'reject');
  assert.strictEqual(g1RejPos.reason, 'STALE_ISSUED_AT_SKEW');
  assert.strictEqual(g1RejNeg.verdict, 'reject');
  assert.strictEqual(g1RejNeg.reason, 'STALE_ISSUED_AT_SKEW');
  assert.strictEqual(g1RejVec22.verdict, 'reject');
  assert.strictEqual(g1RejVec22.reason, 'STALE_ISSUED_AT_SKEW');
  matrixResults.push({
    group: 1,
    name: 'receipt-issuedAtDeltaMs-30s-boundary',
    status: 'PASS',
    detail: '+/-30000 valid-structure-only; +/-30001 & -31000 reject(STALE_ISSUED_AT_SKEW)',
  });

  // Group 2: issuedAtDeltaMs=0, monotonic elapsed 35000ms (>30s, <45s) & 44999ms exact (<45s) -> valid-structure-only; 45000ms -> reject
  const g2At35s = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitRemainingMs: 300000,
    },
    clock: { monoNowMs: () => startMono + 35000 },
  });
  const g2At44999 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitRemainingMs: 300000,
    },
    clock: { monoNowMs: () => startMono + 44999 },
  });
  const g2At45000 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitRemainingMs: 300000,
    },
    clock: { monoNowMs: () => startMono + 45000 },
  });
  assert.strictEqual(g2At35s.verdict, 'valid-structure-only');
  assert.strictEqual(g2At44999.verdict, 'valid-structure-only');
  assert.strictEqual(g2At45000.verdict, 'reject');
  assert.strictEqual(g2At45000.reason, 'QUESTION_PROCESSING_TIMEOUT');
  matrixResults.push({
    group: 2,
    name: 'monotonic-35s-and-strict-lt-45s-boundary',
    status: 'PASS',
    detail: '35000ms & 44999ms valid-structure-only; 45000ms reject(QUESTION_PROCESSING_TIMEOUT)',
  });

  // Group 3: permit remaining 540000ms (10-min permit alive), monotonic elapsed 45000ms & 45001ms -> reject QUESTION_PROCESSING_TIMEOUT
  const g3Over45s = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitRemainingMs: 540000,
    },
    clock: { monoNowMs: () => startMono + 45001 },
  });
  assert.strictEqual(g3Over45s.verdict, 'reject');
  assert.strictEqual(g3Over45s.reason, 'QUESTION_PROCESSING_TIMEOUT');
  matrixResults.push({
    group: 3,
    name: '45001ms-rejected-despite-540s-permit',
    status: 'PASS',
    detail: '45001ms reject(QUESTION_PROCESSING_TIMEOUT) even with 540000ms permit remaining',
  });

  // Group 4: permit only 12000ms remaining -> 11999ms pass, 12000ms & 12001ms (<45s) reject PERMIT_EXPIRED
  const g4At11999 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitExpiresMonoMs: startMono + 12000,
    },
    clock: { monoNowMs: () => startMono + 11999 },
  });
  const g4At12000 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitExpiresMonoMs: startMono + 12000,
    },
    clock: { monoNowMs: () => startMono + 12000 },
  });
  const g4At12001 = verifyScreen440ReplyBytes(validFormalBytes, {
    expectedRequestId: reqId,
    context: {
      current: true,
      issuedAtDeltaMs: 0,
      questionStartMonoMs: startMono,
      permitExpiresMonoMs: startMono + 12000,
    },
    clock: { monoNowMs: () => startMono + 12001 },
  });
  assert.strictEqual(g4At11999.verdict, 'valid-structure-only');
  assert.strictEqual(g4At12000.verdict, 'reject');
  assert.strictEqual(g4At12000.reason, 'PERMIT_EXPIRED');
  assert.strictEqual(g4At12001.verdict, 'reject');
  assert.strictEqual(g4At12001.reason, 'PERMIT_EXPIRED');
  matrixResults.push({
    group: 4,
    name: 'earlier-of-45s-and-12s-permit-strict-lt',
    status: 'PASS',
    detail: '11999ms valid-structure-only; 12000ms & 12001ms reject(PERMIT_EXPIRED)',
  });

  // Group 5: mid-flight wall-clock jump -60000ms / +60000ms -> monotonic 45001ms still rejects, 25000ms still passes
  const origDateNow = Date.now;
  try {
    for (const wallJumpMs of [-60000, 60000]) {
      const baseWall = origDateNow();
      Date.now = () => baseWall + wallJumpMs;

      const jumpOver = verifyScreen440ReplyBytes(validFormalBytes, {
        expectedRequestId: reqId,
        context: {
          current: true,
          issuedAtDeltaMs: 0,
          questionStartMonoMs: startMono,
          permitRemainingMs: 540000,
        },
        clock: { monoNowMs: () => startMono + 45001 },
      });
      const jumpWithin = verifyScreen440ReplyBytes(validFormalBytes, {
        expectedRequestId: reqId,
        context: {
          current: true,
          issuedAtDeltaMs: 0,
          questionStartMonoMs: startMono,
          permitRemainingMs: 540000,
        },
        clock: { monoNowMs: () => startMono + 25000 },
      });
      assert.strictEqual(jumpOver.verdict, 'reject');
      assert.strictEqual(jumpOver.reason, 'QUESTION_PROCESSING_TIMEOUT');
      assert.strictEqual(jumpWithin.verdict, 'valid-structure-only');
    }
  } finally {
    Date.now = origDateNow;
  }
  matrixResults.push({
    group: 5,
    name: 'wall-clock-jump-minus-plus-60s-immunity',
    status: 'PASS',
    detail: 'Date.now() +/-60000ms jump: mono 45001ms reject(QUESTION_PROCESSING_TIMEOUT), mono 25000ms valid-structure-only',
  });

  // Group 6: authenticated unseal succeeds at 44800ms, consume happens at 45050ms -> Layer 2 rejects & blocks click
  let simMono = startMono + 44800;
  const g6Bundle = makeAuthenticatedFormalBundle({
    text: '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？',
    startMono,
    unsealOffsetMs: 44800,
    permitWindowMs: 300000,
  });
  let g6ClickCalls = 0;
  const g6Tick = await runSingleTick(
    {
      windowPattern: 'Stub',
      synthetic: false,
      execution: true,
      liveMode: true,
      roundApproved: true,
      autoClick: true,
      dryRun: false,
      showBubble: false,
      expectedPermitId: g6Bundle.permitId,
      expectedRequestNonce: g6Bundle.requestNonce,
      replayGuard: createReplayGuard(),
      context: g6Bundle.baseContext,
    },
    {
      analyzeScreen: async () => {
        simMono = startMono + 45050; // advance clock past 45000ms before Layer 2 consume
        return {
          skipped: false,
          ok: true,
          verdict: g6Bundle.unsealed.verdict,
          mode: 'stub-clock',
          requestId: g6Bundle.requestId,
          requestNonce: g6Bundle.requestNonce,
          imageHashPrefix12: g6Bundle.imageHashPrefix12,
          issuedAt: Date.now(),
          source: 'screen:session',
          simulated: false,
          verifiedResult: g6Bundle.verifiedResult,
          context: g6Bundle.baseContext,
          callCount: 1,
        };
      },
    },
    1,
    {
      clock: { monoNowMs: () => simMono },
      captureAndOcr: async () => stubCapture,
      getCurrentSceneSnapshot: async () => ({
        sceneFingerprint: stubCapture.fingerprint,
        choices: stubCapture.classified.choices,
      }),
      performSafeClick: async () => {
        g6ClickCalls += 1;
        return { ok: true, clicked: true };
      },
      showCommentaryBubble: async () => ({ ok: true }),
      appendSessionComment: () => ({ logPath: 'mock://none' }),
    }
  );
  assert.strictEqual(g6Tick.verdict, 'reject');
  assert.strictEqual(g6Tick.firewall.reason, 'QUESTION_PROCESSING_TIMEOUT');
  assert.strictEqual(g6Tick.allowAction, false);
  assert.strictEqual(g6ClickCalls, 0);
  matrixResults.push({
    group: 6,
    name: 'unseal-44800ms-consume-45050ms-blocked',
    status: 'PASS',
    detail: 'authenticated unseal ok at 44800ms -> consume rejected at 45050ms(QUESTION_PROCESSING_TIMEOUT), allowAction=false, clickCalls=0',
  });

  // Group 7: 15000ms arrival (<45s) + authenticated liveMode, but sceneFingerprint OR choicesSignature changed -> STALE_SCENE_OR_CHOICES_CHANGED
  let g7ClickCalls = 0;
  const mutatedChoices = [
    ...stubCapture.classified.choices.slice(0, 2),
    { ...stubCapture.classified.choices[2], text: '3. 已切换新剧情选项' },
  ];
  for (const mutation of [
    { label: 'sceneFingerprint-changed', snap: { sceneFingerprint: 'different_scene_fp_9999', choices: stubCapture.classified.choices } },
    { label: 'choicesSignature-changed', snap: { sceneFingerprint: stubCapture.fingerprint, choices: mutatedChoices } },
  ]) {
    const g7Bundle = makeAuthenticatedFormalBundle({
      text: '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？',
      startMono,
      unsealOffsetMs: 15000,
      permitWindowMs: 300000,
    });
    const tick = await runSingleTick(
      {
        windowPattern: 'Stub',
        synthetic: false,
        execution: true,
        liveMode: true,
        roundApproved: true,
        autoClick: true,
        dryRun: false,
        showBubble: false,
        expectedPermitId: g7Bundle.permitId,
        expectedRequestNonce: g7Bundle.requestNonce,
        replayGuard: createReplayGuard(),
        context: g7Bundle.baseContext,
      },
      {
        analyzeScreen: async () => ({
          skipped: false,
          ok: true,
          verdict: g7Bundle.unsealed.verdict,
          mode: 'stub-stale-scene',
          requestId: g7Bundle.requestId,
          requestNonce: g7Bundle.requestNonce,
          imageHashPrefix12: g7Bundle.imageHashPrefix12,
          issuedAt: Date.now(),
          source: 'screen:session',
          simulated: false,
          verifiedResult: g7Bundle.verifiedResult,
          context: g7Bundle.baseContext,
          callCount: 1,
        }),
      },
      1,
      {
        clock: { monoNowMs: () => startMono + 15000 },
        captureAndOcr: async () => stubCapture,
        getCurrentSceneSnapshot: async () => mutation.snap,
        performSafeClick: async () => {
          g7ClickCalls += 1;
          return { ok: true, clicked: true };
        },
        showCommentaryBubble: async () => ({ ok: true }),
        appendSessionComment: () => ({ logPath: 'mock://none' }),
      }
    );
    assert.strictEqual(tick.verdict, 'reject', `${mutation.label} must reject`);
    assert.strictEqual(tick.firewall.reason, 'STALE_SCENE_OR_CHOICES_CHANGED');
    assert.strictEqual(tick.allowAction, false);
  }
  assert.strictEqual(g7ClickCalls, 0);
  matrixResults.push({
    group: 7,
    name: 'scene-or-choices-changed-midflight-blocked',
    status: 'PASS',
    detail: '15000ms arrival with changed sceneFingerprint or choicesSignature -> reject(STALE_SCENE_OR_CHOICES_CHANGED), allowAction=false, clickCalls=0',
  });

  // Group 8: 10000ms arrival (<45s), but mid-flight revoked=true -> REVOKED, blocks click & official log
  let g8ClickCalls = 0;
  let g8LogCalls = 0;
  const g8Bundle = makeAuthenticatedFormalBundle({
    text: '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？',
    startMono,
    unsealOffsetMs: 10000,
    permitWindowMs: 300000,
  });
  const g8Tick = await runSingleTick(
    {
      windowPattern: 'Stub',
      synthetic: false,
      execution: true,
      liveMode: true,
      roundApproved: true,
      autoClick: true,
      dryRun: false,
      showBubble: false,
      expectedPermitId: g8Bundle.permitId,
      expectedRequestNonce: g8Bundle.requestNonce,
      replayGuard: createReplayGuard(),
      context: g8Bundle.baseContext,
    },
    {
      analyzeScreen: async () => ({
        skipped: false,
        ok: true,
        verdict: g8Bundle.unsealed.verdict,
        mode: 'stub-revoked',
        requestId: g8Bundle.requestId,
        requestNonce: g8Bundle.requestNonce,
        imageHashPrefix12: g8Bundle.imageHashPrefix12,
        issuedAt: Date.now(),
        source: 'screen:session',
        simulated: false,
        verifiedResult: g8Bundle.verifiedResult,
        context: g8Bundle.baseContext,
        callCount: 1,
      }),
    },
    1,
    {
      clock: { monoNowMs: () => startMono + 10000 },
      captureAndOcr: async () => stubCapture,
      getCurrentSceneSnapshot: async () => ({
        sceneFingerprint: stubCapture.fingerprint,
        choices: stubCapture.classified.choices,
      }),
      getCurrentContext: async () => ({ revoked: true }),
      performSafeClick: async () => {
        g8ClickCalls += 1;
        return { ok: true, clicked: true };
      },
      showCommentaryBubble: async () => ({ ok: true }),
      appendSessionComment: () => {
        g8LogCalls += 1;
        return { logPath: 'mock://none' };
      },
    }
  );
  assert.strictEqual(g8Tick.verdict, 'reject');
  assert.strictEqual(g8Tick.firewall.reason, 'REVOKED');
  assert.strictEqual(g8Tick.allowAction, false);
  assert.strictEqual(g8Tick.logAsReal, false);
  assert.strictEqual(g8ClickCalls, 0);
  assert.strictEqual(g8LogCalls, 0);
  matrixResults.push({
    group: 8,
    name: 'midflight-revoked-blocks-click-and-log',
    status: 'PASS',
    detail: '10000ms arrival with revoked=true -> reject(REVOKED), allowAction=false, logAsReal=false, clickCalls=0, logCalls=0',
  });

  return {
    passed: matrixResults.length,
    total: matrixResults.length,
    matrix: matrixResults,
  };
}

function runText512ByteBoundaryAndEscapedJsonSuite() {
  assert.strictEqual(MAX_FORMAL_TEXT_UTF8_BYTES, 512);
  const toAsciiEscapedJson = (obj) =>
    JSON.stringify(obj).replace(/[^\x00-\x7f]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  const specs = [
    { k: 70, expectedBytes: 511, expectPass: true },
    { k: 71, expectedBytes: 512, expectPass: true },
    { k: 72, expectedBytes: 513, expectPass: false },
    { k: 78, expectedBytes: 519, expectPass: false },
    { k: 79, expectedBytes: 520, expectPass: false },
    { k: 80, expectedBytes: 521, expectPass: false },
  ];

  for (const sp of specs) {
    const commentBody = '🍎'.repeat(40);
    const firstBody = '🍎'.repeat(sp.k) + '甲'.repeat(80 - sp.k);
    const text = `吐槽：${commentBody}\n选择：【观望】\n首评：${firstBody}`;
    assert.strictEqual(Array.from(commentBody).length, 40);
    assert.strictEqual(Array.from(firstBody).length, 80);
    assert.strictEqual(Buffer.byteLength(text, 'utf8'), sp.expectedBytes);

    const reqId = crypto.randomUUID().toLowerCase();
    const replyObj = {
      v: 1,
      requestId: reqId,
      ok: true,
      source: 'screen:session',
      simulated: false,
      calls: 1,
      finish: 'stop',
      text,
    };
    const rawBuf = Buffer.from(JSON.stringify(replyObj), 'utf8');
    const escBuf = Buffer.from(toAsciiEscapedJson(replyObj), 'utf8');
    assert.ok(escBuf.length > 512);
    assert.strictEqual(decodeStrictUtf8JsonBytes(escBuf).value.text, decodeStrictUtf8JsonBytes(rawBuf).value.text);

    for (const candidateBuf of [rawBuf, escBuf]) {
      const shapeRes = verifyScreen440ReplyBytes(candidateBuf, {
        expectedRequestId: reqId,
        context: { current: true },
      });
      assert.strictEqual(shapeRes.ok, sp.expectPass);
      assert.strictEqual(shapeRes.verdict, sp.expectPass ? 'valid-structure-only' : 'reject');
      assert.strictEqual(shapeRes.allowAction, false);
      assert.strictEqual(shapeRes.logAsReal, false);
      if (!sp.expectPass) {
        assert.strictEqual(shapeRes.reason, 'TEXT_UTF8_BYTE_LIMIT');
      }

      const key = crypto.randomBytes(16);
      const reqNonce = crypto.randomBytes(12).toString('base64');
      const imgHash = crypto.randomBytes(6).toString('hex');
      const startMono = 7000000;
      const ctx = {
        current: true,
        used: false,
        revoked: false,
        issuedAtDeltaMs: 0,
        questionStartMonoMs: startMono,
        permitExpiresMonoMs: startMono + 300000,
      };
      try {
        const sealed = sealScreen440Reply(null, {
          key,
          requestNonce: reqNonce,
          statusCode: 200,
          rawBytesOverride: candidateBuf,
        });
        if (sp.expectPass) {
          const unsealed = verifyScreen440AuthenticatedEnvelope({
            statusCode: 200,
            rawBodyBuf: sealed.outerBuffer,
            key,
            requestNonce: reqNonce,
            expectedRequestId: reqId,
            expectedImageHashPrefix12: imgHash,
            context: ctx,
            clock: { monoNowMs: () => startMono + 1000 },
          });
          const consumed = consumeVerifiedReply(unsealed.verifiedResult, {
            expectedRequestId: reqId,
            expectedImageHashPrefix12: imgHash,
            expectedRequestNonce: reqNonce,
            context: ctx,
            replayGuard: createReplayGuard(),
            consumeOnSuccess: true,
            clock: { monoNowMs: () => startMono + 1500 },
            synthetic: true,
            execution: false,
            liveMode: false,
            roundApproved: false,
            autoClick: false,
          });
          assert.strictEqual(consumed.ok, true);
          assert.strictEqual(consumed.verdict, 'valid-structure-only');
          assert.strictEqual(consumed.allowAction, false);
          assert.strictEqual(consumed.logAsReal, false);
          assert.deepStrictEqual(consumed.parsed, shapeRes.parsed);
        } else {
          let errCaught = null;
          try {
            verifyScreen440AuthenticatedEnvelope({
              statusCode: 200,
              rawBodyBuf: sealed.outerBuffer,
              key,
              requestNonce: reqNonce,
              expectedRequestId: reqId,
              expectedImageHashPrefix12: imgHash,
              context: ctx,
              clock: { monoNowMs: () => startMono + 1000 },
            });
          } catch (e) {
            errCaught = e;
          }
          assert.ok(errCaught && errCaught.code === 'UNVERIFIED' && errCaught.verifyReason === 'TEXT_UTF8_BYTE_LIMIT');
        }
      } finally {
        key.fill(0);
      }
    }
  }

  return { passed: specs.length, total: specs.length };
}

async function main() {
  const loopbackSuite = await runScreen440LoopbackSuite();
  const unitSuite = runStrictVerifierAndParserUnitTests();
  const gateSuite = await runConsumerGateAndBridgeTests();
  const dualClockSuite = await runDualClockAndStaleSceneMatrix();
  const byte512Suite = runText512ByteBoundaryAndEscapedJsonSuite();
  const negativeSuite = await runNegativeContractTests();
  const leakedImages = countImageFilesRecursive(PROJECT_ROOT);
  assert.strictEqual(leakedImages.length, 0, `Unexpected images in candidate: ${leakedImages.join(', ')}`);

  const totalPassed =
    loopbackSuite.passed +
    unitSuite.passed +
    gateSuite.passed +
    dualClockSuite.passed +
    byte512Suite.passed +
    negativeSuite.passed;
  const totalChecks =
    loopbackSuite.total +
    unitSuite.total +
    gateSuite.total +
    dualClockSuite.total +
    byte512Suite.total +
    negativeSuite.total;

  console.log(
    JSON.stringify(
      {
        selfTest: 'PASS (100% side-effect-free offline candidate verification)',
        nodeRuntime: process.version,
        nativeIsWellFormedAvailable: typeof ''.isWellFormed === 'function',
        defaultEndpoint: DEFAULT_USB_LOOPBACK_URL,
        maxFormalTextUtf8Bytes: MAX_FORMAL_TEXT_UTF8_BYTES,
        aes128GcmLoopbackSuite: `PASS ${loopbackSuite.passed}/${loopbackSuite.total}`,
        strictVerifierUnitSuite: `PASS ${unitSuite.passed}/${unitSuite.total}`,
        consumerGateAndFirewallSuite: `PASS ${gateSuite.passed}/${gateSuite.total}`,
        dualClockAndStaleSceneMatrix: `PASS ${dualClockSuite.passed}/${dualClockSuite.total}`,
        dualClockMatrixDetails: dualClockSuite.matrix,
        text512ByteBoundarySuite: `PASS ${byte512Suite.passed}/${byte512Suite.total}`,
        negativeContractSuite: `PASS ${negativeSuite.passed}/${negativeSuite.total}`,
        totalPassed: `${totalPassed}/${totalChecks}`,
        choiceOutOfRangeHardRejected: gateSuite.choiceOutOfRangeRejected,
        defaultAutoClickDisabled: gateSuite.defaultAutoClickDisabled,
        simulatedLiveClickBlocked: gateSuite.simulatedLiveClickBlocked,
        realExitCalls: gateSuite.realExitCalls,
        candidateImageCount: leakedImages.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[CANDIDATE_SELF_TEST_FAILED]', err);
  process.exit(1);
});
