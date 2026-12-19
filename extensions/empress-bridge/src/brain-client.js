'use strict';

const crypto = require('crypto');
const {
  MAX_TEXT_ESCAPED_UTF8_BYTES,
  MAX_INNER_JSON_UTF8_BYTES,
  getJsonEscapedUtf8Bytes,
  parseOneTimeKeyBytes,
  validateV1InnerPayload,
} = require('./jpeg-contract');
const {
  SCREEN440_DEFAULT_URL,
  SCREEN440_CLIENT_TIMEOUT_MS,
  createReplayGuard,
  sealScreen440Request,
  openScreen440Request,
  sealScreen440Reply,
  verifyScreen440Reply,
  askScreen440,
} = require('./aes-gcm-envelope');
const {
  readFreshMonoNowMs,
  computeEffectiveDeadlineMonoMs,
  validateAndNormalizeChoices,
  parseFormalThreeLineText,
  verifyScreen440ReplyBytes,
  consumeVerifiedReply,
} = require('./screen440-reply-verifier');

const DEFAULT_USB_LOOPBACK_URL = SCREEN440_DEFAULT_URL; // http://127.0.0.1:47440/v1/screen

/**
 * Clamp outgoing question text so its JSON-escaped UTF-8 byte length is strictly <= maxBytes (4,096B).
 */
function clampJsonEscapedUtf8(text, maxBytes = MAX_TEXT_ESCAPED_UTF8_BYTES) {
  let str = String(text || '').trim();
  if (getJsonEscapedUtf8Bytes(str) <= maxBytes) {
    return str;
  }
  const chars = Array.from(str);
  let lo = 1;
  let hi = chars.length;
  let best = '';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = chars.slice(0, mid).join('') + '…';
    if (getJsonEscapedUtf8Bytes(candidate) <= maxBytes) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best || '请结合当前画面吐槽并给出选项。';
}

/**
 * Build single-frame-one-question text for Screen440 v1 inner JSON.
 * Per Screen440 home contract: persona and memory are injected ONLY on the phone side;
 * PC sends strictly current-frame question + current OCR text (zero history/memory stitching).
 */
function buildScreenText({ windowTitle, classified }) {
  const lines = [
    '当前画面为《女王的游戏：盛世天下 女帝篇》单帧实况。',
    '请直接结合图片与下方 OCR，用三行回复：',
    '吐槽：<不超过40字实时吐槽>',
    '选择：【选N】（无选项写【观望】）',
    '首评：<一句抖音/B站/小红书置顶首评备选>',
  ];

  if (windowTitle) {
    lines.push(`窗口：${windowTitle}`);
  }
  if (classified && classified.subtitleText) {
    lines.push(`剧情字幕：${classified.subtitleText}`);
  }
  if (classified && classified.choices && classified.choices.length > 0) {
    lines.push('当前选项：');
    for (const c of classified.choices) {
      lines.push(`${c.choiceIndex}. ${c.text}`);
    }
  } else {
    lines.push('当前选项：无');
  }

  return clampJsonEscapedUtf8(lines.join('\n'), MAX_TEXT_ESCAPED_UTF8_BYTES);
}

/**
 * Strict formal reply parser backed by screen440-reply-verifier.js.
 * ZERO default text synthesis, ZERO silent truncation, ZERO silent choiceIndex fallback to 1.
 */
function parseBrainReplyStrict(rawText, { choices = null, enforceChoiceRange = false } = {}) {
  const check = parseFormalThreeLineText(rawText);
  if (!check.ok) {
    return {
      ok: false,
      verdict: 'reject',
      reason: check.reason,
      allowAction: false,
      logAsReal: false,
    };
  }
  const { liveComment, choiceIndex, choiceTag, firstCommentDraft } = check.parsed;
  if (enforceChoiceRange && choiceIndex !== null) {
    const val = validateAndNormalizeChoices(choices);
    if (!val.ok) {
      return {
        ok: false,
        verdict: 'reject',
        reason: val.reason,
        allowAction: false,
        logAsReal: false,
      };
    }
    const matched = val.choices.find((c) => c.choiceIndex === choiceIndex);
    if (!matched) {
      return {
        ok: false,
        verdict: 'reject',
        reason: 'CHOICE_OUT_OF_RANGE',
        allowAction: false,
        logAsReal: false,
      };
    }
  }
  return {
    ok: true,
    verdict: 'valid-structure-only',
    allowAction: false,
    logAsReal: false,
    liveComment,
    choiceIndex,
    choiceTag,
    firstCommentDraft,
    rawReply: rawText,
  };
}

/**
 * Offline --mock-brain handler aligned with Screen440 home contract:
 * 1) Strictly validates 6-key v1 inner JSON.
 * 2) Exercises full Screen440 AES-128-GCM request + reply round-trip in memory with an
 *    ephemeral 16-byte (32 lowercase hex chars) one-time key and proper AAD bindings.
 * 3) Returns `verdict: 'fixture-only'`, `simulated: true`, `source: 'screen:fixture'`,
 *    `allowAction: false`, `logAsReal: false` (leaves ticket unconsumed for bridge Layer 2).
 */
function runMockBrain(innerPayload, choices = [], { replayGuard = null, clock = null } = {}) {
  const validation = validateV1InnerPayload(innerPayload, { checkClockSkew: true });
  const jpegBuf = Buffer.from(innerPayload.image.data, 'base64');
  const digest12 = crypto.createHash('sha256').update(jpegBuf).digest('hex').slice(0, 12);
  const ephemeralHexKey = crypto.randomBytes(16).toString('hex');
  const ephemeralKeyBuf = parseOneTimeKeyBytes(ephemeralHexKey);
  const startMono = readFreshMonoNowMs(clock);
  const ctx = {
    current: true,
    used: false,
    revoked: false,
    issuedAtDeltaMs: 0,
    questionStartMonoMs: startMono,
    permitExpiresMonoMs: startMono + 300000,
  };

  let sealedReq;
  let unsealedReply;
  try {
    sealedReq = sealScreen440Request(validation.serializedJson, { key: ephemeralKeyBuf });
    const openedReq = openScreen440Request(sealedReq.outerBuffer, { key: ephemeralKeyBuf });
    if (openedReq.innerRaw !== validation.serializedJson) {
      throw new Error('Screen440 AES-128-GCM request round-trip mismatch');
    }

    const fixtureReplyObj = {
      v: 1,
      requestId: innerPayload.requestId,
      ok: true,
      source: 'screen:fixture',
      simulated: true,
      calls: 1,
      finish: 'stop',
      text: `隔离图样 ${digest12}`,
    };

    const sealedReply = sealScreen440Reply(fixtureReplyObj, {
      key: ephemeralKeyBuf,
      requestNonce: sealedReq.nonce,
      statusCode: 200,
    });

    // Layer 1 (Authenticated AES-128-GCM unseal -> registers private WeakMap ticket)
    unsealedReply = verifyScreen440Reply({
      statusCode: 200,
      rawBodyBuf: sealedReply.outerBuffer,
      key: ephemeralKeyBuf,
      requestNonce: sealedReq.nonce,
      requestId: innerPayload.requestId,
      jpegDigest12: digest12,
      context: ctx,
      replayGuard,
      consumeOnSuccess: false,
      clock,
    });
  } finally {
    jpegBuf.fill(0);
    ephemeralKeyBuf.fill(0);
  }

  return {
    mode: 'mock-brain',
    ok: true,
    verdict: unsealedReply.verdict, // 'fixture-only'
    allowAction: false,
    logAsReal: false,
    v: 1,
    requestId: innerPayload.requestId,
    requestNonce: unsealedReply.requestNonce,
    issuedAt: innerPayload.issuedAt,
    imageHashPrefix12: digest12,
    source: unsealedReply.source, // 'screen:fixture'
    simulated: unsealedReply.simulated, // true
    calls: unsealedReply.calls,
    finish: unsealedReply.finish,
    fixtureText: unsealedReply.fixtureText,
    liveComment: '',
    choiceIndex: null,
    choiceTag: '【观望】',
    firstCommentDraft: '',
    rawReply: unsealedReply.fixtureText,
    verifiedResult: unsealedReply.verifiedResult,
    context: ctx,
    serverValidation: {
      ok: validation.ok,
      v: validation.v,
      kind: validation.kind,
      requestId: validation.requestId,
      issuedAt: validation.issuedAt,
      textEscapedUtf8Bytes: validation.textEscapedUtf8Bytes,
      innerJsonUtf8Bytes: validation.innerJsonUtf8Bytes,
      imageCheck: validation.imageCheck,
    },
    envelopeRoundTrip: {
      ok: true,
      alg: 'AES-128-GCM',
      keyHexLength: ephemeralHexKey.length,
      outerBytes: sealedReq.outerBuffer.length,
      plaintextBytes: sealedReq.plaintextBytes,
      verifiedReplyText: unsealedReply.fixtureText,
    },
  };
}

class BrainClient {
  constructor(options = {}) {
    const useTailscale = Boolean(options.useTailscale);
    const loopbackUrl =
      options.url || process.env.XIXI_SCREEN_BRAIN_URL || DEFAULT_USB_LOOPBACK_URL;
    const tailscaleUrl =
      options.tailscaleUrl || process.env.XIXI_SCREEN_BRAIN_TAILSCALE_URL || '';
    this.url = useTailscale ? tailscaleUrl || loopbackUrl : loopbackUrl;
    this.transportProfile = useTailscale && tailscaleUrl ? 'tailscale' : 'usb-loopback';

    // Screen440 client wait cap: strictly aligned to < 45,000 ms (and <= permit remaining)
    this.timeoutMs =
      Number(options.timeoutMs || process.env.XIXI_SCREEN_BRAIN_TIMEOUT_MS) ||
      SCREEN440_CLIENT_TIMEOUT_MS;
    this.mockBrain = Boolean(options.mockBrain);

    // Dedicated memory key provider (never read one-time key from env/argv/file/clipboard)
    this.oneTimeKey = options.oneTimeKey || null;
    this.readKey = typeof options.readKey === 'function' ? options.readKey : null;

    // One-time requestId replay protection across this client instance
    this.replayGuard = options.replayGuard || createReplayGuard();

    this.inFlight = false;
    this.inFlightFingerprints = new Set();
    this.lastFingerprint = null;
    this.callCount = 0;
  }

  assertSafeEndpointUrl(urlStr) {
    const parsed = new URL(urlStr);
    if (parsed.port === '47364') {
      throw new Error(
        'Refusing direct connection to internal Go port 47364. Use Screen440 loopback (http://127.0.0.1:47440/v1/screen) or configured endpoint.'
      );
    }
    return parsed;
  }

  isDuplicate(fingerprint) {
    if (!fingerprint) return false;
    return this.inFlightFingerprints.has(fingerprint) || this.lastFingerprint === fingerprint;
  }

  resetDedupe() {
    this.lastFingerprint = null;
    this.inFlightFingerprints.clear();
  }

  /**
   * Build Screen440 v1 inner JSON with issuedAt Unix ms; if total UTF-8 JSON exceeds 65,536B,
   * invoke recompressCapture() at a lower JPEG quality in memory (never truncate or drop image).
   */
  async buildAndValidateInnerPayload({ capture, recompressCapture, requestId = null }) {
    const reqId = requestId || crypto.randomUUID().toLowerCase();
    const text = buildScreenText({
      windowTitle: capture.windowTitle,
      classified: capture.classified,
    });

    let activeCapture = capture;
    let currentQuality = activeCapture.jpegQuality || 72;

    for (let attempt = 0; attempt < 5; attempt++) {
      const innerPayload = {
        v: 1,
        requestId: reqId,
        issuedAt: Date.now(),
        kind: 'screen',
        text,
        image: {
          mediaType: activeCapture.image.mediaType,
          width: activeCapture.image.width,
          height: activeCapture.image.height,
          data: activeCapture.image.data,
        },
      };

      const totalBytes = Buffer.byteLength(JSON.stringify(innerPayload), 'utf8');
      if (totalBytes <= MAX_INNER_JSON_UTF8_BYTES) {
        const check = validateV1InnerPayload(innerPayload, { checkClockSkew: true });
        return { innerPayload, check, activeCapture };
      }

      if (typeof recompressCapture !== 'function' || currentQuality <= 16) {
        throw new Error(
          `Inner JSON UTF-8 size (${totalBytes}B) exceeds ${MAX_INNER_JSON_UTF8_BYTES}B and cannot recompress further`
        );
      }

      currentQuality = Math.max(14, currentQuality - 12);
      activeCapture = await recompressCapture(currentQuality);
    }

    throw new Error('Exhausted in-memory recompression attempts for 65,536B inner JSON cap');
  }

  /**
   * Offline shape-only helper (no AES-128-GCM envelope, always synthetic=true/allowAction=false).
   */
  verifyRawReplyForConsumer(rawBytes, options = {}) {
    const layer1 = verifyScreen440ReplyBytes(rawBytes, {
      expectedRequestId: options.expectedRequestId,
      expectedImageHashPrefix12: options.expectedImageHashPrefix12 || '',
      context: options.context,
      replayGuard: options.replayGuard || this.replayGuard,
      consumeOnSuccess: false,
      clock: options.clock || null,
    });
    if (!layer1.ok) {
      return layer1;
    }
    return consumeVerifiedReply(layer1, {
      expectedRequestId: options.expectedRequestId,
      expectedImageHashPrefix12: options.expectedImageHashPrefix12 || '',
      context: options.consumeContext || options.context,
      replayGuard: options.replayGuard || this.replayGuard,
      consumeOnSuccess: Boolean(options.consumeOnSuccess),
      clock: options.consumeClock || options.clock || null,
      synthetic: options.synthetic === false ? false : true,
      execution: Boolean(options.execution),
      liveMode: Boolean(options.liveMode),
      roundApproved: Boolean(options.roundApproved),
      autoClick: Boolean(options.autoClick),
      availableChoices: options.availableChoices || null,
      dispatchedSceneFingerprint: options.dispatchedSceneFingerprint || null,
      currentSceneFingerprint: options.currentSceneFingerprint || null,
      dispatchedChoices: options.dispatchedChoices || null,
      currentChoices: options.currentChoices || null,
      dispatchedChoicesSignature: options.dispatchedChoicesSignature || null,
      currentChoicesSignature: options.currentChoicesSignature || null,
    });
  }

  /**
   * Analyze a single captured frame (single-frame-one-question, no auto-retry).
   * Atomically reserves `this.inFlight` and `this.inFlightFingerprints` synchronously BEFORE
   * the first `await` so concurrent Promise.all invocations never double-send.
   */
  async analyzeScreen({
    capture,
    force = false,
    recompressCapture = null,
    oneTimeKey = null,
    requestId = null,
    context = { current: true },
    clock = null,
  }) {
    const fingerprint = capture && capture.fingerprint ? capture.fingerprint : null;

    // Synchronous atomic pre-flight checks BEFORE any await!
    if (!force && this.isDuplicate(fingerprint)) {
      return {
        skipped: true,
        reason: 'DUPLICATE_SCENE_FINGERPRINT',
        fingerprint,
        callCount: this.callCount,
      };
    }

    if (this.inFlight) {
      return {
        skipped: true,
        reason: 'REQUEST_IN_FLIGHT',
        fingerprint,
        callCount: this.callCount,
      };
    }

    // Reserve synchronously before first await
    this.inFlight = true;
    if (fingerprint) this.inFlightFingerprints.add(fingerprint);

    try {
      const { innerPayload, check, activeCapture } = await this.buildAndValidateInnerPayload({
        capture,
        recompressCapture,
        requestId,
      });

      let result;
      if (this.mockBrain) {
        result = runMockBrain(innerPayload, activeCapture.classified.choices || [], {
          replayGuard: this.replayGuard,
          clock,
        });
      } else {
        const parsedUrl = this.assertSafeEndpointUrl(this.url);
        if (parsedUrl.protocol !== 'http:') {
          throw new Error(`Screen440 loopback requires http:// URL, got ${parsedUrl.protocol}`);
        }

        const keySource = oneTimeKey || this.oneTimeKey || (this.readKey ? await this.readKey() : null);
        this.oneTimeKey = null;
        if (!keySource) {
          const err = new Error(
            'Refusing plaintext send: Screen440 requires an in-memory 16-byte (32 lowercase hex) AES-128-GCM one-time key via dedicated memory/TTY, or run offline with --mock-brain.'
          );
          err.code = 'ONE_TIME_KEY_REQUIRED_REFUSING_PLAINTEXT';
          throw err;
        }

        const keyBuf = parseOneTimeKeyBytes(keySource);
        if (Buffer.isBuffer(keySource)) keySource.fill(0);
        const jpegBuf = Buffer.from(innerPayload.image.data, 'base64');
        const digest12 = crypto.createHash('sha256').update(jpegBuf).digest('hex').slice(0, 12);

        const questionStartMonoMs =
          context && typeof context.questionStartMonoMs === 'number'
            ? context.questionStartMonoMs
            : readFreshMonoNowMs(clock);
        const deadlineInfo = computeEffectiveDeadlineMonoMs({
          questionStartMonoMs,
          permitExpiresMonoMs: context && context.permitExpiresMonoMs,
          permitRemainingMs: context && context.permitRemainingMs,
        });
        const effectiveContext =
          context && typeof context === 'object'
            ? {
                ...context,
                questionStartMonoMs,
                permitExpiresMonoMs:
                  deadlineInfo && Number.isFinite(deadlineInfo.permitExpiresMonoMs)
                    ? deadlineInfo.permitExpiresMonoMs
                    : context.permitExpiresMonoMs,
              }
            : context;

        // Layer 1 (Authenticated AES-128-GCM unseal -> registers unconsumed WeakMap ticket for Layer 2)
        const reply = await askScreen440({
          text: innerPayload.text,
          jpeg: jpegBuf,
          key: keyBuf,
          requestId: innerPayload.requestId,
          hostname: parsedUrl.hostname,
          port: parsedUrl.port ? Number(parsedUrl.port) : 47440,
          pathName: parsedUrl.pathname || '/v1/screen',
          timeoutMs: this.timeoutMs,
          validateJpegSof: true,
          context: effectiveContext,
          replayGuard: this.replayGuard,
          consumeOnSuccess: false,
          clock,
        });

        if (!reply.ok) {
          result = {
            mode: 'screen440-error',
            endpoint: this.url,
            ok: false,
            verdict: 'reject',
            allowAction: false,
            logAsReal: false,
            error: reply.error || 'NO_REPLY',
            requestId: innerPayload.requestId,
            requestNonce: null,
            issuedAt: innerPayload.issuedAt,
            imageHashPrefix12: digest12,
            simulated: false,
            source: null,
            liveComment: '',
            choiceIndex: null,
            choiceTag: '【观望】',
            firstCommentDraft: '',
            rawReply: '',
            context: effectiveContext,
          };
        } else {
          const parsed = reply.parsed;
          result = {
            mode: reply.verdict === 'fixture-only' ? 'screen440-fixture' : 'screen440-session',
            endpoint: this.url,
            ok: true,
            verdict: reply.verdict,
            allowAction: false,
            logAsReal: false,
            v: reply.v,
            requestId: reply.requestId,
            requestNonce: reply.requestNonce,
            issuedAt: innerPayload.issuedAt,
            imageHashPrefix12: digest12,
            source: reply.source,
            simulated: reply.simulated,
            calls: reply.calls,
            finish: reply.finish,
            fixtureText: reply.fixtureText || null,
            liveComment: parsed ? parsed.liveComment : '',
            choiceIndex: parsed ? parsed.choiceIndex : null,
            choiceTag: parsed ? parsed.choiceTag : '【观望】',
            firstCommentDraft: parsed ? parsed.firstCommentDraft : '',
            rawReply: reply.text,
            verifiedResult: reply.verifiedResult,
            context: effectiveContext,
          };
        }
      }

      this.callCount += 1;
      this.lastFingerprint = fingerprint;
      return {
        skipped: false,
        fingerprint,
        callCount: this.callCount,
        innerJsonUtf8Bytes: check.innerJsonUtf8Bytes,
        textEscapedUtf8Bytes: check.textEscapedUtf8Bytes,
        ...result,
      };
    } finally {
      this.inFlight = false;
      if (fingerprint) this.inFlightFingerprints.delete(fingerprint);
    }
  }
}

module.exports = {
  DEFAULT_USB_LOOPBACK_URL,
  BrainClient,
  buildScreenText,
  clampJsonEscapedUtf8,
  parseBrainReplyStrict,
  runMockBrain,
};
