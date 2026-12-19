'use strict';

/**
 * Standalone, zero-image, zero-real-key, zero-local-path, 100% side-effect-free self-test
 * paired with `src/screen440-reply-verifier.js` (MIT) for cross-machine offline delivery.
 * Compatible with Node v18+ and Node v24+.
 */

const assert = require('assert');
const crypto = require('crypto');

const verifier = require('../src/screen440-reply-verifier');
const { BrainClient } = require('../src/brain-client');
const { runSingleTick } = require('../src/bridge');

const VALID_3LINE_PICK2 =
  '吐槽：这杯酒看着就不对劲，先留后手！\n选择：【选2】\n首评：这局要是硬喝，怕不是直接领盒饭？';
const VALID_3LINE_HOLD =
  '吐槽：殿内气氛不对，先按兵不动看看风向！\n选择：【观望】\n首评：家人们这局先稳一手没毛病吧？';

function sealEphemeralReply(replyObj, { key, requestNonce, statusCode = 200, rawBytesOverride = null }) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-128-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${verifier.SCREEN440_REPLY_AAD_PREFIX}${requestNonce}|${statusCode}`, 'utf8'));
  const plainBuf = rawBytesOverride !== null ? rawBytesOverride : Buffer.from(JSON.stringify(replyObj), 'utf8');
  const bodyBuf = Buffer.concat([
    cipher.update(plainBuf),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return Buffer.from(
    JSON.stringify({ v: 1, nonce: iv.toString('base64'), body: bodyBuf.toString('base64') }),
    'utf8'
  );
}

function toAsciiEscapedJson(obj) {
  return JSON.stringify(obj).replace(/[^\x00-\x7f]/g, (ch) => {
    return '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0');
  });
}

function makeValidChoices() {
  return [
    {
      choiceIndex: 1,
      text: '1. 当众饮下以示坦荡',
      bbox: { x: 1150, y: 280, width: 280, height: 36 },
      clickPoint: { x: 1290, y: 298 },
    },
    {
      choiceIndex: 2,
      text: '2. 借口身子不适暗中留证',
      bbox: { x: 1150, y: 416, width: 320, height: 36 },
      clickPoint: { x: 1310, y: 434 },
    },
  ];
}

function createAuthenticatedFormalFixture({
  text = VALID_3LINE_PICK2,
  startMono = 2000000,
  unsealOffsetMs = 1000,
  permitWindowMs = 300000,
  issuedAtDeltaMs = 0,
  permitId = 'permit_round_001',
} = {}) {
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
  const outerBuf = sealEphemeralReply(replyObj, { key, requestNonce, statusCode: 200 });
  const baseContext = {
    current: true,
    used: false,
    revoked: false,
    permitId,
    activeRequestId: requestId,
    issuedAtDeltaMs,
    questionStartMonoMs: startMono,
    permitExpiresMonoMs: startMono + permitWindowMs,
  };
  const unsealed = verifier.verifyScreen440AuthenticatedEnvelope({
    statusCode: 200,
    rawBodyBuf: outerBuf,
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
    replyObj,
    unsealed,
    verifiedResult: unsealed.verifiedResult,
  };
}

function testStrictLessThanBoundaries() {
  const startMono = 1000000;
  const reqId = crypto.randomUUID().toLowerCase();
  const rawBytes = Buffer.from(
    JSON.stringify({
      v: 1,
      requestId: reqId,
      ok: true,
      source: 'screen:session',
      simulated: false,
      calls: 1,
      finish: 'stop',
      text: VALID_3LINE_PICK2,
    }),
    'utf8'
  );

  // 1) Question 45,000 ms strict `<`: 44999 pass, 45000 & 45001 reject QUESTION_PROCESSING_TIMEOUT
  const at44999 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 300000 },
    clock: { monoNowMs: () => startMono + 44999 },
  });
  const at45000 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 300000 },
    clock: { monoNowMs: () => startMono + 45000 },
  });
  const at45001 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 300000 },
    clock: { monoNowMs: () => startMono + 45001 },
  });
  assert.strictEqual(at44999.verdict, 'valid-structure-only');
  assert.strictEqual(at45000.verdict, 'reject');
  assert.strictEqual(at45000.reason, 'QUESTION_PROCESSING_TIMEOUT');
  assert.strictEqual(at45001.verdict, 'reject');
  assert.strictEqual(at45001.reason, 'QUESTION_PROCESSING_TIMEOUT');

  // 2) Early permit 12,000 ms strict `<`: 11999 pass, 12000 & 12001 reject PERMIT_EXPIRED
  const p11999 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 12000 },
    clock: { monoNowMs: () => startMono + 11999 },
  });
  const p12000 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 12000 },
    clock: { monoNowMs: () => startMono + 12000 },
  });
  const p12001 = verifier.verifyScreen440ReplyBytes(rawBytes, {
    expectedRequestId: reqId,
    context: { current: true, issuedAtDeltaMs: 0, questionStartMonoMs: startMono, permitExpiresMonoMs: startMono + 12000 },
    clock: { monoNowMs: () => startMono + 12001 },
  });
  assert.strictEqual(p11999.verdict, 'valid-structure-only');
  assert.strictEqual(p12000.verdict, 'reject');
  assert.strictEqual(p12000.reason, 'PERMIT_EXPIRED');
  assert.strictEqual(p12001.verdict, 'reject');
  assert.strictEqual(p12001.reason, 'PERMIT_EXPIRED');

  // 3) Receipt skew +/-30000 pass vs +/-30001 reject STALE_ISSUED_AT_SKEW
  for (const delta of [-30000, 30000]) {
    const r = verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, issuedAtDeltaMs: delta },
    });
    assert.strictEqual(r.verdict, 'valid-structure-only');
  }
  for (const delta of [-30001, 30001]) {
    const r = verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, issuedAtDeltaMs: delta },
    });
    assert.strictEqual(r.verdict, 'reject');
    assert.strictEqual(r.reason, 'STALE_ISSUED_AT_SKEW');
  }

  // 4) Standalone ageMs strict `< 45000` & remainingAtAcceptMs `< min(45000, remainingAtAcceptMs)`
  assert.strictEqual(
    verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, ageMs: 44999 },
    }).verdict,
    'valid-structure-only'
  );
  assert.strictEqual(
    verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, ageMs: 45000 },
    }).reason,
    'QUESTION_PROCESSING_TIMEOUT'
  );
  assert.strictEqual(
    verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, ageMs: 600000 },
    }).reason,
    'QUESTION_PROCESSING_TIMEOUT'
  );
  assert.strictEqual(
    verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, ageMs: 999, remainingAtAcceptMs: 1000 },
    }).verdict,
    'valid-structure-only'
  );
  assert.strictEqual(
    verifier.verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: reqId,
      context: { current: true, ageMs: 1000, remainingAtAcceptMs: 1000 },
    }).reason,
    'PERMIT_EXPIRED'
  );

  return 15;
}

function testMissingFieldAndForgeryRejectionMatrix() {
  const choices = makeValidChoices();

  function buildLiveConsumeOpts(fix, overrides = {}) {
    return {
      expectedRequestId: fix.requestId,
      expectedImageHashPrefix12: fix.imageHashPrefix12,
      expectedRequestNonce: fix.requestNonce,
      expectedPermitId: fix.permitId,
      context: { ...fix.baseContext },
      replayGuard: verifier.createReplayGuard(),
      consumeOnSuccess: true,
      clock: { monoNowMs: () => fix.startMono + 5000 },
      synthetic: false,
      execution: true,
      liveMode: true,
      roundApproved: true,
      autoClick: true,
      dispatchedSceneFingerprint: 'fp_scene_001',
      currentSceneFingerprint: 'fp_scene_001',
      dispatchedChoices: choices,
      currentChoices: choices,
      ...overrides,
    };
  }

  const cases = [
    // Missing/wrong live flags
    {
      name: 'missing-synthetic-false',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const opts = buildLiveConsumeOpts(fix, { synthetic: undefined });
        return verifier.consumeVerifiedReply(fix.verifiedResult, opts);
      },
      expectedReason: 'LIVE_MODE_REQUIREMENTS_NOT_MET',
    },
    {
      name: 'missing-execution-true',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { execution: false }));
      },
      expectedReason: 'LIVE_MODE_REQUIREMENTS_NOT_MET',
    },
    {
      name: 'missing-liveMode-true',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { liveMode: false }));
      },
      expectedReason: 'LIVE_MODE_REQUIREMENTS_NOT_MET',
    },
    {
      name: 'missing-roundApproved-true',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { roundApproved: false }));
      },
      expectedReason: 'LIVE_MODE_REQUIREMENTS_NOT_MET',
    },
    // Missing mandatory live fields
    {
      name: 'missing-permitId',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { expectedPermitId: '' }));
      },
      expectedReason: 'PERMIT_ID_REQUIRED',
    },
    {
      name: 'missing-questionStartMonoMs',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const ctx = { ...fix.baseContext };
        delete ctx.questionStartMonoMs;
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { context: ctx }));
      },
      expectedReason: 'QUESTION_START_MONO_REQUIRED',
    },
    {
      name: 'missing-permitExpiresMonoMs',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const ctx = { ...fix.baseContext };
        delete ctx.permitExpiresMonoMs;
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { context: ctx }));
      },
      expectedReason: 'PERMIT_EXPIRES_MONO_REQUIRED',
    },
    {
      name: 'missing-activeRequestId',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const ctx = { ...fix.baseContext };
        delete ctx.activeRequestId;
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { context: ctx }));
      },
      expectedReason: 'ACTIVE_REQUEST_ID_MISMATCH',
    },
    {
      name: 'missing-requestNonce',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { expectedRequestNonce: '' }));
      },
      expectedReason: 'REQUEST_NONCE_REQUIRED',
    },
    {
      name: 'missing-replayGuard',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { replayGuard: null }));
      },
      expectedReason: 'REPLAY_GUARD_REQUIRED',
    },
    {
      name: 'missing-currentSceneFingerprint',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { currentSceneFingerprint: '' }));
      },
      expectedReason: 'SCENE_SNAPSHOT_REQUIRED',
    },
    {
      name: 'missing-currentChoices',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        return verifier.consumeVerifiedReply(fix.verifiedResult, buildLiveConsumeOpts(fix, { currentChoices: null }));
      },
      expectedReason: 'CHOICES_SNAPSHOT_REQUIRED',
    },
    // Forged plain JS object -> UNAUTHENTICATED_REPLY_BINDING
    {
      name: 'forged-plain-js-object',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const forgedPlain = { ...fix.verifiedResult }; // shallow copy NOT in WeakMap!
        return verifier.consumeVerifiedReply(forgedPlain, buildLiveConsumeOpts(fix));
      },
      expectedReason: 'UNAUTHENTICATED_REPLY_BINDING',
    },
    // Pure shape-only verifyScreen440ReplyBytes result -> UNAUTHENTICATED_REPLY_BINDING
    {
      name: 'pure-shape-only-result-cannot-authorize-live',
      run: () => {
        const fix = createAuthenticatedFormalFixture();
        const shapeOnly = verifier.verifyScreen440ReplyBytes(
          Buffer.from(JSON.stringify(fix.replyObj), 'utf8'),
          {
            expectedRequestId: fix.requestId,
            context: fix.baseContext,
            clock: { monoNowMs: () => fix.startMono + 1000 },
          }
        );
        assert.strictEqual(shapeOnly.verdict, 'valid-structure-only');
        return verifier.consumeVerifiedReply(shapeOnly, buildLiveConsumeOpts(fix));
      },
      expectedReason: 'UNAUTHENTICATED_REPLY_BINDING',
    },
  ];

  for (const tc of cases) {
    const res = tc.run();
    assert.strictEqual(res.ok, false, `${tc.name} must reject`);
    assert.strictEqual(res.verdict, 'reject', `${tc.name} verdict must be reject`);
    assert.strictEqual(res.reason, tc.expectedReason, `${tc.name}: expected ${tc.expectedReason}, got ${res.reason}`);
    assert.strictEqual(res.allowAction, false, `${tc.name}: allowAction must be false`);
    assert.strictEqual(res.logAsReal, false, `${tc.name}: logAsReal must be false`);
  }

  return cases.length;
}

async function testFrozenMonoIgnoredAndPreActionDeadlineGate() {
  const choices = makeValidChoices();

  // 1) Frozen context.monoNowMs is completely ignored; fresh clock catches 45000ms expiry
  const fixFrozen = createAuthenticatedFormalFixture({ startMono: 3000000, unsealOffsetMs: 1000 });
  const resFrozen = verifier.consumeVerifiedReply(fixFrozen.verifiedResult, {
    expectedRequestId: fixFrozen.requestId,
    expectedImageHashPrefix12: fixFrozen.imageHashPrefix12,
    expectedRequestNonce: fixFrozen.requestNonce,
    expectedPermitId: fixFrozen.permitId,
    context: {
      ...fixFrozen.baseContext,
      monoNowMs: fixFrozen.startMono + 500, // FROZEN stale value that MUST be ignored!
    },
    replayGuard: verifier.createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => fixFrozen.startMono + 45000 }, // real clock is at 45000ms (>= 45000)!
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: 'fp_001',
    currentSceneFingerprint: 'fp_001',
    dispatchedChoices: choices,
    currentChoices: choices,
  });
  assert.strictEqual(resFrozen.verdict, 'reject');
  assert.strictEqual(resFrozen.reason, 'QUESTION_PROCESSING_TIMEOUT');
  assert.strictEqual(resFrozen.allowAction, false);
  assert.strictEqual(resFrozen.logAsReal, false);

  // 2) Bridge: consume at 44990ms -> showBubbleFn takes 10ms crossing 45000ms -> pre-action gate blocks click & log!
  let simMono = 4000000;
  const fixBridge = createAuthenticatedFormalFixture({ startMono: 4000000, unsealOffsetMs: 44980 });
  simMono = 4044990; // consume succeeds at 44990ms (< 45000ms)
  let stubBubbleCalls = 0;
  let stubClickCalls = 0;
  let stubLogCalls = 0;
  const stubCapture = {
    capturedAt: new Date().toISOString(),
    elapsedMs: 1,
    sourceMode: 'stub',
    windowTitle: '[Stub]',
    sourceRect: { x: 0, y: 0, width: 1920, height: 1080 },
    visualHash: '0'.repeat(36),
    fingerprint: 'fp_bridge_preaction',
    ocrLanguage: 'zh-Hans-CN',
    classified: { allLines: [], subtitles: [], subtitleText: '字幕', choices, hud: [], hasChoices: true },
    image: { mediaType: 'image/jpeg', width: 512, height: 288, data: '' },
    jpegCheck: { width: 512, height: 288, byteLength: 20480, sofMarker: 'SOF0' },
  };
  const tick = await runSingleTick(
    {
      windowPattern: 'Stub',
      synthetic: false,
      execution: true,
      liveMode: true,
      roundApproved: true,
      autoClick: true,
      dryRun: false,
      showBubble: true,
      expectedPermitId: fixBridge.permitId,
      expectedRequestNonce: fixBridge.requestNonce,
      replayGuard: verifier.createReplayGuard(),
      context: { ...fixBridge.baseContext },
    },
    {
      analyzeScreen: async () => ({
        skipped: false,
        ok: true,
        verdict: 'valid-structure-only',
        mode: 'stub-auth',
        requestId: fixBridge.requestId,
        requestNonce: fixBridge.requestNonce,
        imageHashPrefix12: fixBridge.imageHashPrefix12,
        issuedAt: Date.now(),
        source: 'screen:session',
        simulated: false,
        verifiedResult: fixBridge.verifiedResult,
        context: { ...fixBridge.baseContext },
        callCount: 1,
      }),
    },
    1,
    {
      clock: { monoNowMs: () => simMono },
      captureAndOcr: async () => stubCapture,
      getCurrentSceneSnapshot: async () => ({
        sceneFingerprint: 'fp_bridge_preaction',
        choices,
      }),
      showCommentaryBubble: async () => {
        stubBubbleCalls += 1;
        simMono = 4045000; // bubble elapsed crosses exact 45000ms boundary!
        return { ok: true, mode: 'stub-bubble' };
      },
      performSafeClick: async () => {
        stubClickCalls += 1;
        return { ok: true, clicked: true };
      },
      appendSessionComment: () => {
        stubLogCalls += 1;
        return { logPath: 'stub://log' };
      },
    }
  );
  assert.strictEqual(stubBubbleCalls, 1);
  assert.strictEqual(tick.verdict, 'reject');
  assert.strictEqual(tick.firewall.reason, 'QUESTION_PROCESSING_TIMEOUT');
  assert.strictEqual(tick.allowAction, false);
  assert.strictEqual(tick.logAsReal, false);
  assert.strictEqual(stubClickCalls, 0, 'safeClickFn must be blocked after crossing 45000ms');
  assert.strictEqual(stubLogCalls, 0, 'appendLogFn must be blocked after crossing 45000ms');

  return 2;
}

function testStrictChoicesAnomalies() {
  // 1) Duplicate [1, 1] -> CHOICES_DUPLICATE_INDEX
  const dupChoices = [
    { choiceIndex: 1, text: 'A', clickPoint: { x: 100, y: 100 } },
    { choiceIndex: 1, text: 'B', clickPoint: { x: 100, y: 200 } },
  ];
  assert.strictEqual(verifier.validateAndNormalizeChoices(dupChoices).reason, 'CHOICES_DUPLICATE_INDEX');

  // 2) Hole [1, 3] with 【选2】 -> CHOICES_NON_CONTIGUOUS_INDEX (ZERO subscript fallback!)
  const holeChoices = [
    { choiceIndex: 1, text: 'A', clickPoint: { x: 100, y: 100 } },
    { choiceIndex: 3, text: 'C', clickPoint: { x: 100, y: 200 } },
  ];
  const fixHole = createAuthenticatedFormalFixture({ text: VALID_3LINE_PICK2 });
  const holeRes = verifier.consumeVerifiedReply(fixHole.verifiedResult, {
    expectedRequestId: fixHole.requestId,
    expectedImageHashPrefix12: fixHole.imageHashPrefix12,
    expectedRequestNonce: fixHole.requestNonce,
    expectedPermitId: fixHole.permitId,
    context: fixHole.baseContext,
    replayGuard: verifier.createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => fixHole.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: 'fp_hole',
    currentSceneFingerprint: 'fp_hole',
    dispatchedChoices: holeChoices,
    currentChoices: holeChoices,
  });
  assert.strictEqual(holeRes.verdict, 'reject');
  assert.strictEqual(holeRes.reason, 'CHOICES_NON_CONTIGUOUS_INDEX');
  assert.strictEqual(holeRes.allowAction, false);

  // 3) Mixed explicit & omitted choiceIndex -> CHOICES_MIXED_INDEXING
  const mixedChoices = [
    { choiceIndex: 1, text: 'A', clickPoint: { x: 100, y: 100 } },
    { text: 'B', clickPoint: { x: 100, y: 200 } },
  ];
  assert.strictEqual(verifier.validateAndNormalizeChoices(mixedChoices).reason, 'CHOICES_MIXED_INDEXING');

  // 4) Choices mutated mid-flight -> STALE_SCENE_OR_CHOICES_CHANGED
  const cBefore = makeValidChoices();
  const cAfter = [cBefore[0], { ...cBefore[1], text: '2. 选项已变更' }];
  const fixMut = createAuthenticatedFormalFixture({ text: VALID_3LINE_PICK2 });
  const mutRes = verifier.consumeVerifiedReply(fixMut.verifiedResult, {
    expectedRequestId: fixMut.requestId,
    expectedImageHashPrefix12: fixMut.imageHashPrefix12,
    expectedRequestNonce: fixMut.requestNonce,
    expectedPermitId: fixMut.permitId,
    context: fixMut.baseContext,
    replayGuard: verifier.createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => fixMut.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: 'fp_same',
    currentSceneFingerprint: 'fp_same',
    dispatchedChoices: cBefore,
    currentChoices: cAfter,
  });
  assert.strictEqual(mutRes.verdict, 'reject');
  assert.strictEqual(mutRes.reason, 'STALE_SCENE_OR_CHOICES_CHANGED');

  // 5) Out-of-range 【选5】 with 2 choices -> CHOICE_OUT_OF_RANGE
  const fixOor = createAuthenticatedFormalFixture({
    text: '吐槽：选第5个！\n选择：【选5】\n首评：越界硬拒绝！',
  });
  const oorRes = verifier.consumeVerifiedReply(fixOor.verifiedResult, {
    expectedRequestId: fixOor.requestId,
    expectedImageHashPrefix12: fixOor.imageHashPrefix12,
    expectedRequestNonce: fixOor.requestNonce,
    expectedPermitId: fixOor.permitId,
    context: fixOor.baseContext,
    replayGuard: verifier.createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => fixOor.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: 'fp_oor',
    currentSceneFingerprint: 'fp_oor',
    dispatchedChoices: cBefore,
    currentChoices: cBefore,
  });
  assert.strictEqual(oorRes.verdict, 'reject');
  assert.strictEqual(oorRes.reason, 'CHOICE_OUT_OF_RANGE');

  // 6) 【观望】 -> allowAction=false, logAsReal=true, targetChoice=null
  const fixHold = createAuthenticatedFormalFixture({ text: VALID_3LINE_HOLD });
  const holdRes = verifier.consumeVerifiedReply(fixHold.verifiedResult, {
    expectedRequestId: fixHold.requestId,
    expectedImageHashPrefix12: fixHold.imageHashPrefix12,
    expectedRequestNonce: fixHold.requestNonce,
    expectedPermitId: fixHold.permitId,
    context: fixHold.baseContext,
    replayGuard: verifier.createReplayGuard(),
    consumeOnSuccess: true,
    clock: { monoNowMs: () => fixHold.startMono + 2000 },
    synthetic: false,
    execution: true,
    liveMode: true,
    roundApproved: true,
    autoClick: true,
    dispatchedSceneFingerprint: 'fp_hold',
    currentSceneFingerprint: 'fp_hold',
    dispatchedChoices: cBefore,
    currentChoices: cBefore,
  });
  assert.strictEqual(holdRes.ok, true);
  assert.strictEqual(holdRes.allowAction, false);
  assert.strictEqual(holdRes.logAsReal, true);
  assert.strictEqual(holdRes.targetChoice, null);
  assert.strictEqual(holdRes.gateReason, 'CHOICE_HOLD_NO_CLICK');

  return 6;
}

async function testAtomicConcurrencyDedupeAndReplay() {
  // 1) Concurrent Promise.all on BrainClient.analyzeScreen -> exactly 1 executes, 2nd synchronously blocked!
  const seg = (n, a) => Buffer.from([255, n, (a.length + 2) >> 8, (a.length + 2) & 255, ...a]);
  const jpegBuf = Buffer.concat([
    Buffer.from([255, 216]),
    seg(224, [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    seg(219, [0, ...Array(64).fill(16)]),
    seg(192, [8, 1, 32, 2, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0]),
    ...[0, 16].map((t) => seg(196, [t, 1, ...Array(15).fill(0), 0])),
    seg(218, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]),
    Buffer.alloc(1728),
    Buffer.from([255, 217]),
  ]);
  const capA = {
    windowTitle: '[ConcurrentA]',
    fingerprint: 'fp_concurrent_same',
    classified: { subtitleText: '测试', choices: makeValidChoices() },
    image: { mediaType: 'image/jpeg', width: 512, height: 288, data: jpegBuf.toString('base64') },
    jpegQuality: 72,
  };
  const capB = { ...capA, fingerprint: 'fp_concurrent_other' };

  const client = new BrainClient({ mockBrain: true });
  // Delay buildAndValidateInnerPayload with an async tick so both concurrent calls truly race
  const origBuild = client.buildAndValidateInnerPayload.bind(client);
  client.buildAndValidateInnerPayload = async (args) => {
    await new Promise((r) => setTimeout(r, 25));
    return origBuild(args);
  };

  const [r1, r2, r3] = await Promise.all([
    client.analyzeScreen({ capture: capA }),
    client.analyzeScreen({ capture: capA }), // same fingerprint racing
    client.analyzeScreen({ capture: capB }), // different fingerprint racing inFlight
  ]);
  assert.strictEqual(r1.skipped, false);
  assert.strictEqual(r2.skipped, true);
  assert.strictEqual(r2.reason, 'DUPLICATE_SCENE_FINGERPRINT');
  assert.strictEqual(r3.skipped, true);
  assert.strictEqual(r3.reason, 'REQUEST_IN_FLIGHT');
  assert.strictEqual(client.callCount, 1);

  // 2) Concurrent Promise.all on consumeVerifiedReply -> exactly 1 succeeds, 2nd & 3rd deterministically REQUEST_ID_REPLAY
  const fix = createAuthenticatedFormalFixture({ text: VALID_3LINE_PICK2 });
  const sharedGuard = verifier.createReplayGuard();
  const choices = makeValidChoices();
  const invokeConsume = () =>
    Promise.resolve().then(() =>
      verifier.consumeVerifiedReply(fix.verifiedResult, {
        expectedRequestId: fix.requestId,
        expectedImageHashPrefix12: fix.imageHashPrefix12,
        expectedRequestNonce: fix.requestNonce,
        expectedPermitId: fix.permitId,
        context: fix.baseContext,
        replayGuard: sharedGuard,
        consumeOnSuccess: true,
        clock: { monoNowMs: () => fix.startMono + 10000 },
        synthetic: false,
        execution: true,
        liveMode: true,
        roundApproved: true,
        autoClick: true,
        dispatchedSceneFingerprint: 'fp_race',
        currentSceneFingerprint: 'fp_race',
        dispatchedChoices: choices,
        currentChoices: choices,
      })
    );

  const [c1, c2, c3] = await Promise.all([invokeConsume(), invokeConsume(), invokeConsume()]);
  const oks = [c1, c2, c3].filter((r) => r.ok);
  const replays = [c1, c2, c3].filter((r) => !r.ok && r.reason === 'REQUEST_ID_REPLAY');
  assert.strictEqual(oks.length, 1);
  assert.strictEqual(replays.length, 2);

  return 2;
}

async function testReachablePositivePathWithStubExits() {
  const choices = makeValidChoices();

  async function runStubLive(replyText) {
    const startMono = 5000000;
    const fix = createAuthenticatedFormalFixture({
      text: replyText,
      startMono,
      unsealOffsetMs: 44990,
      permitWindowMs: 300000,
    });
    const stubCounts = { bubble: 0, click: 0, log: 0, clickedChoiceIndex: null };
    const stubCapture = {
      capturedAt: new Date().toISOString(),
      elapsedMs: 1,
      sourceMode: 'stub',
      windowTitle: '[ReachableStub]',
      sourceRect: { x: 0, y: 0, width: 1920, height: 1080 },
      visualHash: '0'.repeat(36),
      fingerprint: 'fp_reachable_positive',
      ocrLanguage: 'zh-Hans-CN',
      classified: { allLines: [], subtitles: [], subtitleText: '字幕', choices, hud: [], hasChoices: true },
      image: { mediaType: 'image/jpeg', width: 512, height: 288, data: '' },
      jpegCheck: { width: 512, height: 288, byteLength: 20480, sofMarker: 'SOF0' },
    };

    const tick = await runSingleTick(
      {
        windowPattern: 'Stub',
        synthetic: false,
        execution: true,
        liveMode: true,
        roundApproved: true,
        autoClick: true,
        dryRun: false,
        showBubble: true,
        expectedPermitId: fix.permitId,
        expectedRequestNonce: fix.requestNonce,
        replayGuard: verifier.createReplayGuard(),
        context: { ...fix.baseContext },
      },
      {
        analyzeScreen: async () => ({
          skipped: false,
          ok: true,
          verdict: 'valid-structure-only',
          mode: 'stub-auth-live',
          requestId: fix.requestId,
          requestNonce: fix.requestNonce,
          imageHashPrefix12: fix.imageHashPrefix12,
          issuedAt: Date.now(),
          source: 'screen:session',
          simulated: false,
          verifiedResult: fix.verifiedResult,
          context: { ...fix.baseContext },
          callCount: 1,
        }),
      },
      1,
      {
        clock: { monoNowMs: () => startMono + 44999 }, // exact 44999ms (< 45000ms)!
        captureAndOcr: async () => stubCapture,
        getCurrentSceneSnapshot: async () => ({
          sceneFingerprint: 'fp_reachable_positive',
          choices,
        }),
        showCommentaryBubble: async () => {
          stubCounts.bubble += 1;
          return { ok: true, mode: 'stub-bubble' };
        },
        performSafeClick: async ({ targetChoice }) => {
          stubCounts.click += 1;
          stubCounts.clickedChoiceIndex = targetChoice ? targetChoice.choiceIndex : null;
          return { ok: true, mode: 'stub-click', clicked: true, target: targetChoice.clickPoint };
        },
        appendSessionComment: () => {
          stubCounts.log += 1;
          return { logPath: 'stub://memory-log' };
        },
      }
    );
    return { tick, stubCounts };
  }

  // Positive 1: 【选2】 at 44999ms -> allowAction=true, logAsReal=true, stubClick=1 (choiceIndex 2)
  const pick2 = await runStubLive(VALID_3LINE_PICK2);
  assert.strictEqual(pick2.tick.verdict, 'valid-structure-only');
  assert.strictEqual(pick2.tick.allowAction, true);
  assert.strictEqual(pick2.tick.logAsReal, true);
  assert.strictEqual(pick2.stubCounts.bubble, 1);
  assert.strictEqual(pick2.stubCounts.click, 1);
  assert.strictEqual(pick2.stubCounts.clickedChoiceIndex, 2);
  assert.strictEqual(pick2.stubCounts.log, 1);

  // Positive 2: 【观望】 at 44999ms -> allowAction=false, logAsReal=true, stubClick=0
  const hold = await runStubLive(VALID_3LINE_HOLD);
  assert.strictEqual(hold.tick.verdict, 'valid-structure-only');
  assert.strictEqual(hold.tick.allowAction, false);
  assert.strictEqual(hold.tick.logAsReal, true);
  assert.strictEqual(hold.stubCounts.bubble, 1);
  assert.strictEqual(hold.stubCounts.click, 0);
  assert.strictEqual(hold.stubCounts.log, 1);

  return 2;
}

function testFormalText512ByteBoundaryAndEscapedJson() {
  const specs = [
    { k: 70, expectedBytes: 511, expectPass: true },
    { k: 71, expectedBytes: 512, expectPass: true },
    { k: 72, expectedBytes: 513, expectPass: false },
    { k: 78, expectedBytes: 519, expectPass: false },
    { k: 79, expectedBytes: 520, expectPass: false },
    { k: 80, expectedBytes: 521, expectPass: false },
  ];

  const table = [];
  for (const sp of specs) {
    const commentBody = '🍎'.repeat(40);
    const firstBody = '🍎'.repeat(sp.k) + '甲'.repeat(80 - sp.k);
    const text = `吐槽：${commentBody}\n选择：【观望】\n首评：${firstBody}`;

    assert.strictEqual(Array.from(commentBody).length, 40);
    assert.strictEqual(Array.from(firstBody).length, 80);
    const actualTextBytes = Buffer.byteLength(text, 'utf8');
    assert.strictEqual(actualTextBytes, sp.expectedBytes, `k=${sp.k} byte length mismatch`);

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

    const rawUtf8Buf = Buffer.from(JSON.stringify(replyObj), 'utf8');
    const escapedAsciiStr = toAsciiEscapedJson(replyObj);
    const escapedAsciiBuf = Buffer.from(escapedAsciiStr, 'utf8');
    assert.ok(escapedAsciiBuf.length > 512, `Expected escaped JSON > 512B, got ${escapedAsciiBuf.length}`);
    assert.strictEqual(/^[\x00-\x7f]+$/.test(escapedAsciiStr), true, 'Escaped JSON must be pure ASCII');

    // Decode equivalence
    const decRaw = verifier.decodeStrictUtf8JsonBytes(rawUtf8Buf);
    const decEsc = verifier.decodeStrictUtf8JsonBytes(escapedAsciiBuf);
    assert.strictEqual(decEsc.value.text, decRaw.value.text);

    // Layer 1 shape-only parity
    const shapeRaw = verifier.verifyScreen440ReplyBytes(rawUtf8Buf, {
      expectedRequestId: reqId,
      context: { current: true },
    });
    const shapeEsc = verifier.verifyScreen440ReplyBytes(escapedAsciiBuf, {
      expectedRequestId: reqId,
      context: { current: true },
    });

    assert.strictEqual(shapeRaw.ok, sp.expectPass);
    assert.strictEqual(shapeEsc.ok, sp.expectPass);
    assert.strictEqual(shapeRaw.verdict, sp.expectPass ? 'valid-structure-only' : 'reject');
    assert.strictEqual(shapeEsc.verdict, shapeRaw.verdict);
    assert.strictEqual(shapeRaw.allowAction, false);
    assert.strictEqual(shapeRaw.logAsReal, false);
    assert.strictEqual(shapeEsc.allowAction, false);
    assert.strictEqual(shapeEsc.logAsReal, false);
    if (sp.expectPass) {
      assert.deepStrictEqual(shapeEsc.parsed, shapeRaw.parsed);
      assert.strictEqual(shapeRaw.textUtf8Bytes, sp.expectedBytes);
      assert.strictEqual(shapeEsc.textUtf8Bytes, sp.expectedBytes);
    } else {
      assert.strictEqual(shapeRaw.reason, 'TEXT_UTF8_BYTE_LIMIT');
      assert.strictEqual(shapeEsc.reason, 'TEXT_UTF8_BYTE_LIMIT');
    }

    // Layer 1 + Layer 2 ephemeral AES-128-GCM unseal/consume parity
    function runEncryptedPair(innerBuf) {
      const key = crypto.randomBytes(16);
      const reqNonce = crypto.randomBytes(12).toString('base64');
      const imgHash = crypto.randomBytes(6).toString('hex');
      const startMono = 6000000;
      const ctx = {
        current: true,
        used: false,
        revoked: false,
        issuedAtDeltaMs: 0,
        questionStartMonoMs: startMono,
        permitExpiresMonoMs: startMono + 300000,
      };
      try {
        const outerBuf = sealEphemeralReply(null, {
          key,
          requestNonce: reqNonce,
          statusCode: 200,
          rawBytesOverride: innerBuf,
        });
        const unsealed = verifier.verifyScreen440AuthenticatedEnvelope({
          statusCode: 200,
          rawBodyBuf: outerBuf,
          key,
          requestNonce: reqNonce,
          expectedRequestId: reqId,
          expectedImageHashPrefix12: imgHash,
          context: ctx,
          clock: { monoNowMs: () => startMono + 1000 },
        });
        const consumed = verifier.consumeVerifiedReply(unsealed.verifiedResult, {
          expectedRequestId: reqId,
          expectedImageHashPrefix12: imgHash,
          expectedRequestNonce: reqNonce,
          context: ctx,
          replayGuard: verifier.createReplayGuard(),
          consumeOnSuccess: true,
          clock: { monoNowMs: () => startMono + 1500 },
          synthetic: true,
          execution: false,
          liveMode: false,
          roundApproved: false,
          autoClick: false,
        });
        return {
          ok: consumed.ok,
          verdict: consumed.verdict,
          reason: consumed.reason || null,
          allowAction: consumed.allowAction,
          logAsReal: consumed.logAsReal,
          parsed: consumed.parsed || null,
        };
      } catch (err) {
        return {
          ok: false,
          verdict: 'reject',
          reason: err.verifyReason || err.message,
          allowAction: false,
          logAsReal: false,
          parsed: null,
        };
      } finally {
        key.fill(0);
      }
    }

    const envRaw = runEncryptedPair(rawUtf8Buf);
    const envEsc = runEncryptedPair(escapedAsciiBuf);
    assert.strictEqual(envRaw.ok, sp.expectPass);
    assert.strictEqual(envEsc.ok, sp.expectPass);
    assert.strictEqual(envRaw.verdict, shapeRaw.verdict);
    assert.strictEqual(envEsc.verdict, shapeEsc.verdict);
    assert.strictEqual(envRaw.reason, sp.expectPass ? null : 'TEXT_UTF8_BYTE_LIMIT');
    assert.strictEqual(envEsc.reason, envRaw.reason);
    assert.strictEqual(envRaw.allowAction, false);
    assert.strictEqual(envRaw.logAsReal, false);
    assert.strictEqual(envEsc.allowAction, false);
    assert.strictEqual(envEsc.logAsReal, false);
    if (sp.expectPass) {
      assert.deepStrictEqual(envRaw.parsed, shapeRaw.parsed);
      assert.deepStrictEqual(envEsc.parsed, shapeEsc.parsed);
    }

    table.push({
      k: sp.k,
      textUtf8Bytes: actualTextBytes,
      rawJsonBytes: rawUtf8Buf.length,
      escapedJsonBytes: escapedAsciiBuf.length,
      shapeRaw: shapeRaw.verdict,
      shapeEscaped: shapeEsc.verdict,
      envelopeRaw: envRaw.verdict,
      envelopeEscaped: envEsc.verdict,
      reason: shapeRaw.reason || null,
      allowAction: false,
      logAsReal: false,
    });
  }

  return { passed: specs.length, total: specs.length, table };
}

async function main() {
  const c1 = testStrictLessThanBoundaries();
  const c2 = testMissingFieldAndForgeryRejectionMatrix();
  const c3 = await testFrozenMonoIgnoredAndPreActionDeadlineGate();
  const c4 = testStrictChoicesAnomalies();
  const c5 = await testAtomicConcurrencyDedupeAndReplay();
  const c6 = await testReachablePositivePathWithStubExits();
  const c7 = testFormalText512ByteBoundaryAndEscapedJson();
  const total = c1 + c2 + c3 + c4 + c5 + c6 + c7.passed;

  console.log(
    JSON.stringify(
      {
        standaloneVerifierSelfTest: 'PASS (zero images, zero real keys, zero local paths, zero side effects)',
        nodeRuntime: process.version,
        nativeIsWellFormedAvailable: typeof ''.isWellFormed === 'function',
        maxFormalTextUtf8Bytes: verifier.MAX_FORMAL_TEXT_UTF8_BYTES,
        strictLessThanBoundaries: `PASS ${c1}/${c1}`,
        missingFieldAndForgeryMatrix: `PASS ${c2}/${c2}`,
        frozenMonoAndPreActionGate: `PASS ${c3}/${c3}`,
        strictChoicesAnomalies: `PASS ${c4}/${c4}`,
        atomicConcurrencyDedupeAndReplay: `PASS ${c5}/${c5}`,
        reachablePositiveStubExits: `PASS ${c6}/${c6}`,
        text512ByteBoundaryAndEscapedJson: `PASS ${c7.passed}/${c7.total}`,
        text512ByteBoundaryTable: c7.table,
        totalPassed: `${total}/${total}`,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[STANDALONE_VERIFIER_SELFTEST_FAILED]', err);
  process.exit(1);
});
