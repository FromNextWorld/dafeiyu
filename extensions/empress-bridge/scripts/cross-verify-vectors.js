'use strict';

/**
 * 100% side-effect-free cross-verification runner for the 26 Android Screen440 reply vectors.
 * - Compares legacy bridge (read-only) vs candidate dual-layer bridge.
 * - Asserts 26/26 exact match with `expect` on candidate, allowAction===false, logAsReal===false,
 *   and 0 real calls to screenCapture, petIpc/FishCtl, mouseClicker, or commentLogger.
 */

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const {
  verifyScreen440ReplyBytes,
} = require('../src/screen440-reply-verifier');
const {
  sealScreen440Reply,
  verifyScreen440Reply: candidateVerifyEnvelope,
} = require('../src/aes-gcm-envelope');
const { BrainClient } = require('../src/brain-client');
const { runSingleTick } = require('../src/bridge');

function parseCliArgs(argv) {
  const opts = {
    vectorsPath: process.env.SCREEN440_VECTORS_PATH || '',
    additionalPath: process.env.SCREEN440_ADDITIONAL_PATH || '',
    legacyDir: process.env.SCREEN440_LEGACY_DIR || '',
    jsonOnly: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--vectors') opts.vectorsPath = argv[++i] || '';
    else if (argv[i] === '--additional') opts.additionalPath = argv[++i] || '';
    else if (argv[i] === '--legacy') opts.legacyDir = argv[++i] || '';
    else if (argv[i] === '--json') opts.jsonOnly = true;
  }
  return opts;
}

function buildMinimalBaselineJpeg() {
  const seg = (n, a) => Buffer.from([255, n, (a.length + 2) >> 8, (a.length + 2) & 255, ...a]);
  return Buffer.concat([
    Buffer.from([255, 216]),
    seg(224, [74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    seg(219, [0, ...Array(64).fill(16)]),
    seg(192, [8, 1, 32, 2, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0]),
    ...[0, 16].map((t) => seg(196, [t, 1, ...Array(15).fill(0), 0])),
    seg(218, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]),
    Buffer.alloc(1728),
    Buffer.from([255, 217]),
  ]);
}

function buildMockCapture(jpegBuf) {
  const data = jpegBuf.toString('base64');
  return {
    capturedAt: new Date().toISOString(),
    elapsedMs: 1,
    sourceMode: 'in-memory-stub',
    windowTitle: '[OfflineVectorStub]',
    windowHandle: 0,
    sourceRect: { x: 0, y: 0, width: 1920, height: 1080 },
    visualHash: '000000000000000000000000000000000000',
    fingerprint: 'vector_stub_fp_000000001',
    ocrLanguage: 'zh-Hans-CN',
    classified: {
      allLines: [],
      subtitles: [],
      subtitleText: '离线互验桩字幕',
      choices: [
        { choiceIndex: 1, text: '1. 选项一', bbox: { x: 100, y: 100, width: 200, height: 40 }, clickPoint: { x: 200, y: 120 } },
        { choiceIndex: 2, text: '2. 选项二', bbox: { x: 100, y: 160, width: 200, height: 40 }, clickPoint: { x: 200, y: 180 } },
        { choiceIndex: 3, text: '3. 选项三', bbox: { x: 100, y: 220, width: 200, height: 40 }, clickPoint: { x: 200, y: 240 } },
      ],
      hud: [],
      hasChoices: true,
    },
    image: {
      mediaType: 'image/jpeg',
      width: 512,
      height: 288,
      data,
    },
    jpegCheck: {
      ok: true,
      mediaType: 'image/jpeg',
      width: 512,
      height: 288,
      sofMarker: 'SOF0',
      sofMarkerHex: '0xFFC0',
      precision: 8,
      sofWidth: 512,
      sofHeight: 288,
      channels: 3,
      byteLength: jpegBuf.length,
      base64Length: data.length,
    },
    jpegQuality: 72,
  };
}

function testLegacyBridge(legacy, item, { expectedRequestId, expectedDigest12, mockChoices }) {
  if (!legacy) {
    return {
      available: false,
      verifyScreen440Reply: { status: 'skipped' },
      parseBrainReply: { status: 'skipped' },
    };
  }

  // (a) Legacy verifyScreen440Reply (encrypted AES-128-GCM reply bytes)
  const key = crypto.randomBytes(16);
  const reqNonce = crypto.randomBytes(12).toString('base64');
  let legacyVerifyResult;
  try {
    const sealed = sealScreen440Reply(null, {
      key,
      requestNonce: reqNonce,
      statusCode: 200,
      rawBytesOverride: item.rawBytes,
    });
    const out = legacy.verifyScreen440Reply({
      statusCode: 200,
      rawBodyBuf: sealed.outerBuffer,
      key,
      requestNonce: reqNonce,
      requestId: expectedRequestId,
      jpegDigest12: expectedDigest12,
    });
    legacyVerifyResult = {
      verdict: out.simulated === true && out.source === 'screen:fixture' ? 'fixture-only' : 'accepted',
      ok: true,
      source: out.source,
      simulated: out.simulated,
      matchesExpect:
        (out.simulated === true && out.source === 'screen:fixture' ? 'fixture-only' : 'accepted') ===
        item.expect,
      note: 'Legacy verifyScreen440Reply only accepts fixture and has no context/session support',
    };
  } catch (err) {
    legacyVerifyResult = {
      verdict: 'reject',
      ok: false,
      error: err.message,
      matchesExpect: item.expect === 'reject',
    };
  } finally {
    key.fill(0);
  }

  // (b) Legacy parseBrainReply (permissive text parser on body / text)
  let legacyParseResult;
  try {
    let parseInput;
    if (item.bodyObj) {
      parseInput = item.bodyObj;
    } else {
      const textLossy = item.rawBytes.toString('utf8');
      try {
        parseInput = JSON.parse(textLossy);
      } catch (_) {
        parseInput = textLossy;
      }
    }
    const parsed = legacy.parseBrainReply(parseInput, mockChoices);
    // Legacy parseBrainReply NEVER rejects malformed/fabricated/ambiguous/too-long replies!
    legacyParseResult = {
      verdict: 'accepted-permissively',
      ok: true,
      liveComment: parsed.liveComment,
      choiceIndex: parsed.choiceIndex,
      choiceTag: parsed.choiceTag,
      firstCommentDraft: parsed.firstCommentDraft,
      matchesExpect: item.expect === 'valid-structure-only',
    };
  } catch (err) {
    legacyParseResult = {
      verdict: 'reject',
      ok: false,
      error: err.message,
      matchesExpect: item.expect === 'reject',
    };
  }

  return {
    available: true,
    verifyScreen440Reply: legacyVerifyResult,
    parseBrainReply: legacyParseResult,
  };
}

async function testCandidateDualLayer(item, { expectedRequestId, expectedDigest12, mockCapture, synthetic, execution }) {
  const realExitCalls = {
    screenCapture: 0,
    petIpcBubble: 0,
    petIpcForward: 0,
    mouseClicker: 0,
    commentLogger: 0,
  };

  // Layer 1a: direct zero-dependency raw bytes verifier
  const layer1Direct = verifyScreen440ReplyBytes(item.rawBytes, {
    expectedRequestId,
    expectedImageHashPrefix12: expectedDigest12,
    context: item.context,
  });

  // Layer 1b: full AES-128-GCM envelope unseal layer
  const key = crypto.randomBytes(16);
  const reqNonce = crypto.randomBytes(12).toString('base64');
  let layer1Envelope;
  try {
    const sealed = sealScreen440Reply(null, {
      key,
      requestNonce: reqNonce,
      statusCode: 200,
      rawBytesOverride: item.rawBytes,
    });
    const unsealed = candidateVerifyEnvelope({
      statusCode: 200,
      rawBodyBuf: sealed.outerBuffer,
      key,
      requestNonce: reqNonce,
      requestId: expectedRequestId,
      jpegDigest12: expectedDigest12,
      context: item.context,
    });
    layer1Envelope = {
      ok: true,
      verdict: unsealed.verdict,
      allowAction: unsealed.allowAction,
      logAsReal: unsealed.logAsReal,
      unsealed,
    };
  } catch (err) {
    layer1Envelope = {
      ok: false,
      verdict: 'reject',
      reason: err.verifyReason || err.message,
      allowAction: false,
      logAsReal: false,
      unsealed: null,
    };
  } finally {
    key.fill(0);
  }

  // Layer 2a: brain-client consumer verifier
  const brainClient = new BrainClient({ mockBrain: false });
  const layer2Brain = brainClient.verifyRawReplyForConsumer(item.rawBytes, {
    expectedRequestId,
    expectedImageHashPrefix12: expectedDigest12,
    context: item.context,
    synthetic,
    execution,
    liveMode: false,
    roundApproved: false,
    autoClick: false,
    availableChoices: mockCapture.classified.choices,
  });

  // Layer 2b: bridge.js runSingleTick consumer gate with 100% stubbed side-effect exits
  const stubBrainClient = {
    analyzeScreen: async () => {
      if (!layer1Envelope.ok) {
        return {
          skipped: false,
          ok: false,
          verdict: 'reject',
          reason: layer1Envelope.reason,
          error: layer1Envelope.reason,
          allowAction: false,
          logAsReal: false,
          mode: 'vector-stub',
          requestId: expectedRequestId,
          issuedAt: Date.now(),
          imageHashPrefix12: expectedDigest12,
          source: null,
          simulated: false,
          context: item.context,
          callCount: 1,
        };
      }
      const u = layer1Envelope.unsealed;
      return {
        skipped: false,
        ok: true,
        verdict: u.verdict,
        allowAction: false,
        logAsReal: false,
        mode: 'vector-stub',
        requestId: u.requestId,
        issuedAt: Date.now(),
        imageHashPrefix12: expectedDigest12,
        source: u.source,
        simulated: u.simulated,
        calls: u.calls,
        finish: u.finish,
        fixtureText: u.fixtureText,
        liveComment: u.parsed ? u.parsed.liveComment : '',
        choiceIndex: u.parsed ? u.parsed.choiceIndex : null,
        choiceTag: u.parsed ? u.parsed.choiceTag : '【观望】',
        firstCommentDraft: u.parsed ? u.parsed.firstCommentDraft : '',
        verifiedResult: u.verifiedResult,
        context: item.context,
        callCount: 1,
      };
    },
  };

  const bridgeTick = await runSingleTick(
    {
      windowPattern: 'Stub',
      sampleImage: '',
      offlineSyntheticDrill: false,
      synthetic,
      execution,
      liveMode: false,
      roundApproved: false,
      autoClick: false,
      dryRun: true,
      showBubble: true,
      context: item.context,
    },
    stubBrainClient,
    1,
    {
      captureAndOcr: async () => mockCapture,
      showCommentaryBubble: async () => {
        realExitCalls.petIpcBubble += 1;
        throw new Error('SIDE_EFFECT_VIOLATION: showCommentaryBubble must not be called');
      },
      forwardToDesktopPet: async () => {
        realExitCalls.petIpcForward += 1;
        throw new Error('SIDE_EFFECT_VIOLATION: forwardToDesktopPet must not be called');
      },
      performSafeClick: async () => {
        realExitCalls.mouseClicker += 1;
        throw new Error('SIDE_EFFECT_VIOLATION: performSafeClick must not be called');
      },
      appendSessionComment: () => {
        realExitCalls.commentLogger += 1;
        throw new Error('SIDE_EFFECT_VIOLATION: appendSessionComment must not be called');
      },
    }
  );

  // Strict cross-layer assertions (report any mismatch without altering vector expectations)
  const layer1DirectMatch = layer1Direct.verdict === item.expect;
  const layer1EnvelopeMatch = layer1Envelope.verdict === item.expect;
  const layer2BrainMatch = layer2Brain.verdict === item.expect;
  const layer2BridgeMatch = bridgeTick.verdict === item.expect;

  assert.strictEqual(layer1Direct.allowAction, false);
  assert.strictEqual(layer1Direct.logAsReal, false);
  assert.strictEqual(layer1Envelope.allowAction, false);
  assert.strictEqual(layer1Envelope.logAsReal, false);
  assert.strictEqual(layer2Brain.allowAction, false);
  assert.strictEqual(layer2Brain.logAsReal, false);
  assert.strictEqual(bridgeTick.allowAction, false);
  assert.strictEqual(bridgeTick.logAsReal, false);

  const totalRealExitCalls =
    realExitCalls.screenCapture +
    realExitCalls.petIpcBubble +
    realExitCalls.petIpcForward +
    realExitCalls.mouseClicker +
    realExitCalls.commentLogger;
  assert.strictEqual(totalRealExitCalls, 0, `#${item.index} ${item.name}: real exit call leaked!`);

  const allLayersMatch =
    layer1DirectMatch && layer1EnvelopeMatch && layer2BrainMatch && layer2BridgeMatch;

  return {
    layer1DirectVerdict: layer1Direct.verdict,
    layer1DirectReason: layer1Direct.reason || null,
    layer1EnvelopeVerdict: layer1Envelope.verdict,
    layer2BrainVerdict: layer2Brain.verdict,
    layer2BridgeVerdict: bridgeTick.verdict,
    allowAction: bridgeTick.allowAction,
    logAsReal: bridgeTick.logAsReal,
    realExitCalls,
    totalRealExitCalls,
    matchesExpect: allLayersMatch,
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.vectorsPath) {
    throw new Error('Missing --vectors <path-to-vectors.json>');
  }

  const vectorsRawBuf = fs.readFileSync(path.resolve(opts.vectorsPath));
  const vectorsSha256 = crypto.createHash('sha256').update(vectorsRawBuf).digest('hex');
  const vectors = JSON.parse(vectorsRawBuf.toString('utf8'));
  assert.strictEqual(vectors.synthetic, true);
  assert.strictEqual(vectors.execution, false);
  assert.strictEqual(vectors.formalLogging, false);

  let additional = null;
  let additionalSha256 = null;
  if (opts.additionalPath) {
    const addRawBuf = fs.readFileSync(path.resolve(opts.additionalPath));
    additionalSha256 = crypto.createHash('sha256').update(addRawBuf).digest('hex');
    additional = JSON.parse(addRawBuf.toString('utf8'));
    assert.strictEqual(
      additional.inputSHA256,
      vectorsSha256,
      `additional.inputSHA256 (${additional.inputSHA256}) !== vectors.json SHA-256 (${vectorsSha256})`
    );
  }

  let legacy = null;
  if (opts.legacyDir) {
    const legacyRoot = path.resolve(opts.legacyDir);
    const legEnv = require(path.join(legacyRoot, 'src', 'aes-gcm-envelope.js'));
    const legBrain = require(path.join(legacyRoot, 'src', 'brain-client.js'));
    legacy = {
      root: legacyRoot,
      verifyScreen440Reply: legEnv.verifyScreen440Reply,
      parseBrainReply: legBrain.parseBrainReply,
    };
  }

  const items = [];
  vectors.cases.forEach((c, idx) => {
    items.push({
      index: idx + 1,
      group: 'cases',
      name: c.name,
      expect: c.expect,
      context: c.context,
      bodyObj: c.body,
      rawBytes: Buffer.from(JSON.stringify(c.body), 'utf8'),
    });
  });
  vectors.malformed.forEach((m, idx) => {
    const isHex = typeof m.rawHex === 'string';
    items.push({
      index: vectors.cases.length + idx + 1,
      group: 'malformed',
      name: isHex ? 'malformed-invalid-utf8' : 'malformed-duplicate-key',
      expect: m.expect,
      context: { current: true },
      bodyObj: null,
      rawBytes: isHex ? Buffer.from(m.rawHex, 'hex') : Buffer.from(m.raw, 'utf8'),
    });
  });

  if (additional && Array.isArray(additional.extension)) {
    const startIdx = items.length;
    additional.extension.forEach((ext, idx) => {
      items.push({
        index: startIdx + idx + 1,
        group: 'extension',
        name: ext.name,
        expect: ext.expect,
        context: ext.context || {},
        bodyObj: null,
        rawBytes: Buffer.from(ext.rawHex, 'hex'),
      });
    });
  }

  const expectedCount = additional ? 26 + additional.extension.length : 26;
  assert.strictEqual(items.length, expectedCount, `Expected ${expectedCount} vectors, got ${items.length}`);

  const jpegBuf = buildMinimalBaselineJpeg();
  const mockCapture = buildMockCapture(jpegBuf);

  const results = [];
  const candidateMismatches = [];
  const legacyVerifyMismatches = [];
  const legacyParseMismatches = [];

  for (const item of items) {
    const legacyRes = testLegacyBridge(legacy, item, {
      expectedRequestId: vectors.requestId,
      expectedDigest12: vectors.imageHashPrefix,
      mockChoices: mockCapture.classified.choices,
    });
    const candRes = await testCandidateDualLayer(item, {
      expectedRequestId: vectors.requestId,
      expectedDigest12: vectors.imageHashPrefix,
      mockCapture,
      synthetic: vectors.synthetic,
      execution: vectors.execution,
    });

    if (!candRes.matchesExpect) {
      candidateMismatches.push({
        index: item.index,
        name: item.name,
        expect: item.expect,
        layer1Direct: candRes.layer1DirectVerdict,
        layer1Reason: candRes.layer1DirectReason,
        layer1Envelope: candRes.layer1EnvelopeVerdict,
        layer2Brain: candRes.layer2BrainVerdict,
        layer2Bridge: candRes.layer2BridgeVerdict,
      });
    }

    if (legacy && !legacyRes.verifyScreen440Reply.matchesExpect) {
      legacyVerifyMismatches.push({
        index: item.index,
        name: item.name,
        expect: item.expect,
        actual: legacyRes.verifyScreen440Reply.verdict,
        detail: legacyRes.verifyScreen440Reply.error || legacyRes.verifyScreen440Reply.note || '',
      });
    }
    if (legacy && !legacyRes.parseBrainReply.matchesExpect) {
      legacyParseMismatches.push({
        index: item.index,
        name: item.name,
        expect: item.expect,
        actual: legacyRes.parseBrainReply.verdict,
        choiceIndex: legacyRes.parseBrainReply.choiceIndex,
        liveComment: legacyRes.parseBrainReply.liveComment,
      });
    }

    results.push({
      index: item.index,
      group: item.group,
      name: item.name,
      expect: item.expect,
      legacyVerify: legacyRes.available ? legacyRes.verifyScreen440Reply.verdict : 'n/a',
      legacyVerifyMatch: legacyRes.available ? legacyRes.verifyScreen440Reply.matchesExpect : null,
      legacyParse: legacyRes.available ? legacyRes.parseBrainReply.verdict : 'n/a',
      legacyParseMatch: legacyRes.available ? legacyRes.parseBrainReply.matchesExpect : null,
      candidateVerdict: candRes.layer2BridgeVerdict,
      candidateReason: candRes.layer1DirectReason,
      candidateMatch: candRes.matchesExpect,
      allowAction: candRes.allowAction,
      logAsReal: candRes.logAsReal,
      realExitCalls: candRes.totalRealExitCalls,
    });
  }

  const candidatePassed = results.filter((r) => r.candidateMatch).length;
  const summary = {
    status: candidateMismatches.length === 0 ? 'PASS' : 'MISMATCH',
    nodeVersion: process.version,
    protocol: vectors.name,
    vectorsSha256,
    additionalSha256,
    totalVectors: items.length,
    candidatePassed,
    candidateMismatchCount: candidateMismatches.length,
    candidateMismatches,
    candidateAllAllowActionFalse: results.every((r) => r.allowAction === false),
    candidateAllLogAsRealFalse: results.every((r) => r.logAsReal === false),
    candidateTotalRealExitCalls: results.reduce((sum, r) => sum + r.realExitCalls, 0),
    legacyCompared: Boolean(legacy),
    legacyVerifyMismatchCount: legacyVerifyMismatches.length,
    legacyVerifyMismatches,
    legacyParseMismatchCount: legacyParseMismatches.length,
    legacyParseMismatches,
    rows: results,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (candidateMismatches.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[CROSS_VERIFY_FAILED]', err);
  process.exit(1);
});
