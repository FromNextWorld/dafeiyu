'use strict';

const http = require('http');
const crypto = require('crypto');
const { stdin, stderr } = require('process');
const {
  MAX_JPEG_BYTES,
  MAX_TEXT_ESCAPED_UTF8_BYTES,
  MAX_INNER_JSON_UTF8_BYTES,
  LOWERCASE_UUIDV4_RE,
  isWellFormedString,
  parseOneTimeKeyBytes,
  validateScreenImage,
} = require('./jpeg-contract');
const {
  SCREEN440_REPLY_AAD_PREFIX,
  SCREEN440_ERRORS,
  MAX_QUESTION_PROCESSING_MS,
  defaultMonoNowMs,
  readFreshMonoNowMs,
  computeEffectiveDeadlineMonoMs,
  decodeStrictUtf8JsonBytes,
  createReplayGuard,
  verifyScreen440AuthenticatedEnvelope,
} = require('./screen440-reply-verifier');

const SCREEN440_DEFAULT_HOST = '127.0.0.1';
const SCREEN440_DEFAULT_PORT = 47440;
const SCREEN440_DEFAULT_PATH = '/v1/screen';
const SCREEN440_DEFAULT_URL = `http://${SCREEN440_DEFAULT_HOST}:${SCREEN440_DEFAULT_PORT}${SCREEN440_DEFAULT_PATH}`;
const SCREEN440_FORBIDDEN_PORT = 47364;
const SCREEN440_REQUEST_AAD = Buffer.from('xixi-screen/1|POST|/v1/screen|4148240', 'utf8');
const SCREEN440_MAX_OUTER_BYTES = 98304;
const SCREEN440_MAX_REPLY_BYTES = 8192;
const SCREEN440_CLIENT_TIMEOUT_MS = MAX_QUESTION_PROCESSING_MS;

const CONTROL_CHAR_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function failCode(code) {
  const err = new Error(code);
  err.code = code;
  throw err;
}

function assertVerified(ok) {
  if (!ok) failCode('UNVERIFIED');
}

function decodeCanonicalJson(buf) {
  const { rawText, value } = decodeStrictUtf8JsonBytes(buf);
  assertVerified(JSON.stringify(value) === rawText);
  return value;
}

function decodeStrictBase64(s) {
  assertVerified(typeof s === 'string');
  const b = Buffer.from(s, 'base64');
  assertVerified(b.toString('base64') === s);
  return b;
}

/**
 * Determine whether a verified/mock response is a simulated or fixture response
 * that MUST NOT be treated as real commentary or drive real mouse clicks.
 */
function isSimulatedOrFixtureResponse(response) {
  return Boolean(
    response &&
      typeof response === 'object' &&
      (response.simulated === true ||
        response.source === 'screen:fixture' ||
        response.verdict === 'fixture-only')
  );
}

/**
 * Seal a Screen440 v1 inner JSON payload using AES-128-GCM into the exact outer wire format:
 * {"v":1,"nonce":"<12B Base64>","body":"<ciphertext||16B tag Base64>"}
 * with AAD "xixi-screen/1|POST|/v1/screen|4148240" and <= 98,304 UTF-8 bytes cap.
 */
function sealScreen440Request(innerJsonUtf8, { key, nonce } = {}) {
  const keyBuf = parseOneTimeKeyBytes(key);
  const plaintext = Buffer.isBuffer(innerJsonUtf8)
    ? Buffer.from(innerJsonUtf8)
    : Buffer.from(String(innerJsonUtf8), 'utf8');
  let wire = null;
  try {
    if (plaintext.length > MAX_INNER_JSON_UTF8_BYTES) {
      failCode('FRAME_TOO_LARGE');
    }
    const iv = nonce ? decodeStrictBase64(nonce) : crypto.randomBytes(12);
    if (iv.length !== 12) {
      failCode('BAD_REQUEST');
    }
    const nonceB64 = iv.toString('base64');
    const cipher = crypto.createCipheriv('aes-128-gcm', keyBuf, iv);
    cipher.setAAD(SCREEN440_REQUEST_AAD);
    wire = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

    const outerObj = {
      v: 1,
      nonce: nonceB64,
      body: wire.toString('base64'),
    };
    const outerBuffer = Buffer.from(JSON.stringify(outerObj), 'utf8');
    assertVerified(outerBuffer.length <= SCREEN440_MAX_OUTER_BYTES);

    return {
      alg: 'AES-128-GCM',
      nonce: nonceB64,
      outerObj,
      outerBuffer,
      plaintextBytes: plaintext.length,
    };
  } finally {
    keyBuf.fill(0);
    plaintext.fill(0);
    if (Buffer.isBuffer(wire)) wire.fill(0);
  }
}

/**
 * Decrypt and verify a Screen440 outer request envelope (used in offline tests / loopback simulator).
 */
function openScreen440Request(outerRawBuf, { key }) {
  const keyBuf = parseOneTimeKeyBytes(key);
  let box = null;
  let plain = null;
  try {
    const rawBuf = Buffer.isBuffer(outerRawBuf)
      ? outerRawBuf
      : Buffer.from(String(outerRawBuf), 'utf8');
    assertVerified(rawBuf.length <= SCREEN440_MAX_OUTER_BYTES);
    const env = decodeCanonicalJson(rawBuf);
    assertVerified(Object.keys(env).length === 3 && env.v === 1);
    const iv = decodeStrictBase64(env.nonce);
    box = decodeStrictBase64(env.body);
    assertVerified(iv.length === 12 && box.length > 16);

    const decipher = crypto.createDecipheriv('aes-128-gcm', keyBuf, iv);
    decipher.setAAD(SCREEN440_REQUEST_AAD);
    decipher.setAuthTag(box.subarray(-16));
    plain = Buffer.concat([decipher.update(box.subarray(0, -16)), decipher.final()]);
    const decoded = decodeStrictUtf8JsonBytes(plain);
    assertVerified(JSON.stringify(decoded.value) === decoded.rawText);
    return {
      nonce: env.nonce,
      innerObj: decoded.value,
      innerRaw: decoded.rawText,
    };
  } finally {
    keyBuf.fill(0);
    if (Buffer.isBuffer(box)) box.fill(0);
    if (Buffer.isBuffer(plain)) plain.fill(0);
  }
}

/**
 * Seal a Screen440 authenticated reply envelope (used in offline loopback / mock tests).
 * Reply AAD: "xixi-screen/1|reply|<requestNonce>|<statusCode>"
 */
function sealScreen440Reply(
  replyObj,
  {
    key,
    requestNonce,
    statusCode = 200,
    nonce,
    rawJsonOverride = null,
    rawBytesOverride = null,
    tamperLastByte = false,
  }
) {
  const keyBuf = parseOneTimeKeyBytes(key);
  let seal = null;
  try {
    const iv = nonce ? decodeStrictBase64(nonce) : crypto.randomBytes(12);
    const nonceB64 = iv.toString('base64');
    const cipher = crypto.createCipheriv('aes-128-gcm', keyBuf, iv);
    cipher.setAAD(Buffer.from(`${SCREEN440_REPLY_AAD_PREFIX}${requestNonce}|${statusCode}`, 'utf8'));
    const plainBuf =
      rawBytesOverride != null
        ? Buffer.isBuffer(rawBytesOverride)
          ? rawBytesOverride
          : Buffer.from(rawBytesOverride)
        : Buffer.from(
            rawJsonOverride != null ? rawJsonOverride : JSON.stringify(replyObj),
            'utf8'
          );
    seal = Buffer.concat([cipher.update(plainBuf), cipher.final(), cipher.getAuthTag()]);
    if (tamperLastByte) {
      seal[seal.length - 1] ^= 1;
    }
    const outerObj = {
      v: 1,
      nonce: nonceB64,
      body: seal.toString('base64'),
    };
    const outerBuffer = Buffer.from(JSON.stringify(outerObj), 'utf8');
    return { nonce: nonceB64, outerObj, outerBuffer };
  } finally {
    keyBuf.fill(0);
    if (Buffer.isBuffer(seal)) seal.fill(0);
  }
}

/**
 * Layer 1 (Unseal) strict verification delegated directly to
 * `screen440-reply-verifier.js#verifyScreen440AuthenticatedEnvelope`,
 * binding authenticated HTTP 200 unseals into the private WeakMap.
 */
function verifyScreen440Reply({
  statusCode,
  rawBodyBuf,
  key,
  requestNonce,
  requestId,
  jpegDigest12,
  context = { current: true },
  replayGuard = null,
  consumeOnSuccess = false,
  clock = null,
}) {
  return verifyScreen440AuthenticatedEnvelope({
    statusCode,
    rawBodyBuf,
    key,
    requestNonce,
    expectedRequestId: requestId,
    expectedImageHashPrefix12: jpegDigest12,
    context,
    replayGuard,
    consumeOnSuccess,
    clock,
  });
}

/**
 * Single-shot HTTP POST matching Screen440 strict transport rules:
 * - application/json, explicit UTF-8 Content-Length, Connection: close, Cache-Control: no-store
 * - agent: false (no keep-alive pooling / no proxy), no redirects, no chunked transfer-encoding, no retries
 * - max response body 8,192B, timeout aligned strictly to < min(45,000 ms, permitRemainingMs)
 */
function postScreen440Raw({
  hostname = SCREEN440_DEFAULT_HOST,
  port = SCREEN440_DEFAULT_PORT,
  pathName = SCREEN440_DEFAULT_PATH,
  body,
  timeoutMs = SCREEN440_CLIENT_TIMEOUT_MS,
}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const stop = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        req.destroy();
        reject(new Error('NO_REPLY'));
      }
    };

    const req = http.request(
      {
        hostname,
        port,
        method: 'POST',
        path: pathName,
        agent: false,
        headers: {
          Host: `${hostname}:${port}`,
          'Content-Type': 'application/json',
          'Content-Length': body.length,
          Connection: 'close',
          'Cache-Control': 'no-store',
        },
      },
      (res) => {
        const list = [];
        let n = 0;
        if (
          res.headers['content-type'] !== 'application/json' ||
          res.headers['cache-control'] !== 'no-store' ||
          res.headers['transfer-encoding']
        ) {
          return stop();
        }
        res
          .on('aborted', stop)
          .on('error', stop)
          .on('data', (chunk) => {
            n += chunk.length;
            if (n > SCREEN440_MAX_REPLY_BYTES) stop();
            else list.push(chunk);
          })
          .on('end', () => {
            if (settled) return;
            if (!res.complete || !n || String(n) !== res.headers['content-length']) return stop();
            clearTimeout(timer);
            settled = true;
            resolve([res.statusCode, Buffer.concat(list)]);
          });
      }
    );

    const timer = setTimeout(stop, timeoutMs);
    req.on('error', stop);
    req.end(body);
  });
}

/**
 * Screen440 single-frame client (dual-branch formal/fixture verifier, Node 18/24 compat).
 * Strict `<` deadline: nowMono < min(questionStartMonoMs + 45,000, permitExpiresMonoMs).
 * Consumes and zeroes supplied `key` and `jpeg` Buffers in finally, even on refusal.
 */
async function askScreen440({
  text,
  jpeg,
  key,
  requestId = crypto.randomUUID().toLowerCase(),
  hostname = SCREEN440_DEFAULT_HOST,
  port = SCREEN440_DEFAULT_PORT,
  pathName = SCREEN440_DEFAULT_PATH,
  timeoutMs = SCREEN440_CLIENT_TIMEOUT_MS,
  validateJpegSof = false,
  context = { current: true },
  replayGuard = null,
  consumeOnSuccess = false,
  clock = null,
  permitExpiresMonoMs = undefined,
  permitRemainingMs = undefined,
}) {
  let raw = null;
  let body = null;
  let wire = null;
  let reply = null;
  let keyBuf = Buffer.isBuffer(key) ? key : null;
  const questionStartMonoMs =
    context && typeof context.questionStartMonoMs === 'number'
      ? context.questionStartMonoMs
      : readFreshMonoNowMs(clock);
  const deadlineInfo = computeEffectiveDeadlineMonoMs({
    questionStartMonoMs,
    permitExpiresMonoMs:
      permitExpiresMonoMs !== undefined
        ? permitExpiresMonoMs
        : context && context.permitExpiresMonoMs,
    permitRemainingMs:
      permitRemainingMs !== undefined
        ? permitRemainingMs
        : context && context.permitRemainingMs,
  });

  try {
    if (process.env.NODE_DEBUG || process.env.NODE_DEBUG_NATIVE || process.env.NODE_V8_COVERAGE) {
      failCode('DEBUG_DISABLED');
    }

    if (typeof key === 'string') {
      try {
        keyBuf = parseOneTimeKeyBytes(key);
      } catch (_) {
        failCode('BAD_REQUEST');
      }
    }

    if (
      !Buffer.isBuffer(keyBuf) ||
      keyBuf.length !== 16 ||
      !Buffer.isBuffer(jpeg) ||
      !jpeg.length ||
      typeof text !== 'string' ||
      !isWellFormedString(text) ||
      !/[\S]/u.test(text) ||
      CONTROL_CHAR_RE.test(text) ||
      typeof requestId !== 'string' ||
      !LOWERCASE_UUIDV4_RE.test(requestId) ||
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      port === SCREEN440_FORBIDDEN_PORT
    ) {
      failCode('BAD_REQUEST');
    }

    if (jpeg.length > MAX_JPEG_BYTES) {
      failCode('IMAGE_TOO_LARGE');
    }

    if (
      Buffer.byteLength(text.replace(/["\\]/g, 'XX').replace(/[\r\n\t]/g, 'XXXXXX'), 'utf8') >
      MAX_TEXT_ESCAPED_UTF8_BYTES
    ) {
      failCode('TEXT_TOO_LARGE');
    }

    const imageDataB64 = jpeg.toString('base64');
    if (validateJpegSof) {
      try {
        validateScreenImage({
          mediaType: 'image/jpeg',
          width: 512,
          height: 288,
          data: imageDataB64,
        });
      } catch (_) {
        failCode('INVALID_IMAGE');
      }
    }

    const digest12 = crypto.createHash('sha256').update(jpeg).digest('hex').slice(0, 12);
    const issuedAt = Date.now();
    const innerObj = {
      v: 1,
      requestId,
      issuedAt,
      kind: 'screen',
      text,
      image: {
        mediaType: 'image/jpeg',
        width: 512,
        height: 288,
        data: imageDataB64,
      },
    };
    raw = Buffer.from(JSON.stringify(innerObj), 'utf8');
    if (raw.length > MAX_INNER_JSON_UTF8_BYTES) {
      failCode('FRAME_TOO_LARGE');
    }

    const iv = crypto.randomBytes(12);
    const nonce = iv.toString('base64');
    const cipher = crypto.createCipheriv('aes-128-gcm', keyBuf, iv);
    cipher.setAAD(SCREEN440_REQUEST_AAD);
    wire = Buffer.concat([cipher.update(raw), cipher.final(), cipher.getAuthTag()]);
    raw.fill(0);
    jpeg.fill(0);

    body = Buffer.from(JSON.stringify({ v: 1, nonce, body: wire.toString('base64') }), 'utf8');
    assertVerified(body.length <= SCREEN440_MAX_OUTER_BYTES);

    const remainingMonoMs = deadlineInfo
      ? Math.floor(deadlineInfo.effectiveDeadlineMonoMs - readFreshMonoNowMs(clock))
      : timeoutMs;
    if (remainingMonoMs <= 0) {
      failCode('NO_REPLY');
    }
    const alignedHttpTimeoutMs = Math.max(
      1,
      Math.min(timeoutMs, MAX_QUESTION_PROCESSING_MS, remainingMonoMs)
    );

    let statusCode;
    try {
      [statusCode, reply] = await postScreen440Raw({
        hostname,
        port,
        pathName,
        body,
        timeoutMs: alignedHttpTimeoutMs,
      });
    } catch (_) {
      failCode('NO_REPLY');
    }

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

    try {
      return verifyScreen440Reply({
        statusCode,
        rawBodyBuf: reply,
        key: keyBuf,
        requestNonce: nonce,
        requestId,
        jpegDigest12: digest12,
        context: effectiveContext,
        replayGuard,
        consumeOnSuccess,
        clock,
      });
    } catch (_) {
      failCode('UNVERIFIED');
    }
  } catch (e) {
    const allowed = [
      'NO_REPLY',
      'UNVERIFIED',
      'BAD_REQUEST',
      'IMAGE_TOO_LARGE',
      'TEXT_TOO_LARGE',
      'FRAME_TOO_LARGE',
      'INVALID_IMAGE',
      'DEBUG_DISABLED',
    ];
    failCode(allowed.includes(e && e.message) ? e.message : 'UNVERIFIED');
  } finally {
    for (const buf of [raw, wire, body, reply, keyBuf, jpeg]) {
      if (Buffer.isBuffer(buf)) buf.fill(0);
    }
    if (Buffer.isBuffer(key)) key.fill(0);
  }
}

/**
 * Interactive no-echo TTY reader for 32-char lowercase hex (16-byte) Screen440 one-time key.
 * Never uses clipboard, command-line args, env vars, or files.
 */
async function readOneTimeKey() {
  if (!stdin.isTTY || stdin.isRaw || stdin.listenerCount('data') || stdin.readableEncoding) {
    failCode('TTY_REQUIRED');
  }
  const secret = Buffer.alloc(16);
  let n = 0;
  stderr.write('请逐位输入手机上的 32 位小写十六进制演练密钥，回车确认。输入不回显。\n');
  try {
    stdin.setRawMode(true);
    stdin.resume();
    return await new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        stdin.off('data', onData);
        stdin.off('end', abort);
        stdin.off('error', abort);
      };
      function abort() {
        cleanup();
        secret.fill(0);
        reject(new Error('INPUT_CANCELLED'));
      }
      function onData(chunk) {
        if (!Buffer.isBuffer(chunk)) return abort();
        try {
          for (const b of chunk) {
            if (b === 13 || b === 10) {
              if (n !== 32) return abort();
              cleanup();
              resolve(secret);
              return;
            }
            if (b === 8 || b === 127) {
              if (n) {
                --n;
                secret[n >> 1] &= n % 2 ? 240 : 0;
              }
              continue;
            }
            const value =
              b >= 48 && b <= 57
                ? b - 48
                : b >= 97 && b <= 102
                  ? b - 87
                  : b >= 65 && b <= 70
                    ? b - 55
                    : -1;
            if (value < 0 || n === 32) return abort();
            secret[n >> 1] |= value << (n % 2 ? 0 : 4);
            n += 1;
          }
        } finally {
          chunk.fill(0);
        }
      }
      const timer = setTimeout(abort, 90000);
      stdin.on('data', onData).once('end', abort).once('error', abort);
    });
  } finally {
    stdin.pause();
    stdin.setRawMode(false);
  }
}

module.exports = {
  SCREEN440_DEFAULT_HOST,
  SCREEN440_DEFAULT_PORT,
  SCREEN440_DEFAULT_PATH,
  SCREEN440_DEFAULT_URL,
  SCREEN440_FORBIDDEN_PORT,
  SCREEN440_REQUEST_AAD,
  SCREEN440_REPLY_AAD_PREFIX,
  SCREEN440_MAX_OUTER_BYTES,
  SCREEN440_MAX_REPLY_BYTES,
  SCREEN440_CLIENT_TIMEOUT_MS,
  SCREEN440_ERRORS,
  defaultMonoNowMs,
  createReplayGuard,
  decodeCanonicalJson,
  decodeStrictBase64,
  isSimulatedOrFixtureResponse,
  sealScreen440Request,
  openScreen440Request,
  sealScreen440Reply,
  verifyScreen440Reply,
  postScreen440Raw,
  askScreen440,
  readOneTimeKey,
};
