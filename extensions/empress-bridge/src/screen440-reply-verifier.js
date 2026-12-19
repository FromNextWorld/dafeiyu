'use strict';

/**
 * Zero-external-dependency MIT self-contained Screen440 reply verifier & dual-clock consumption gate.
 * - Uses ONLY Node built-in `crypto`; contains NO keys, NO images, and NO machine-specific absolute paths.
 * - Supports both formal structure (`source: 'screen:session', simulated: false`)
 *   and fixture drill (`source: 'screen:fixture', simulated: true`) branches.
 * - Enforces strict dual-clock separation:
 *     1) Wall-clock receipt skew: |issuedAtDeltaMs| <= 30,000 ms (ONLY at question receipt)
 *     2) Monotonic processing deadline: nowMono < min(questionStartMonoMs + 45,000, permitExpiresMonoMs)
 *        (strict `<` at unseal, consume, and final pre-action; 0 <= ageMs < min(45,000, remainingAtAcceptMs))
 * - Unforgeable cryptographic unseal binding via module-private unexported WeakMap (`AUTHENTICATED_UNSEALS`):
 *     Only `verifyScreen440AuthenticatedEnvelope` writes tickets; pure shape verifiers
 *     (`verifyScreen440ReplyBytes` / `verifyScreen440ReplyObject`) NEVER grant live action/logging.
 * - Compatible with Node v18+ and Node v24+.
 */

const crypto = require('crypto');

const LOWERCASE_UUIDV4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LOWERCASE_HEX32_RE = /^[0-9a-f]{32}$/;
const HEX12_RE = /^[0-9a-f]{12}$/;
const STRICT_INT_LITERAL_RE = /^(?:0|[1-9]\d*)$/;
const FORBIDDEN_LINE_CHAR_RE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\u2028\u2029]/u;
const EDGE_SPACE_RE = /^[\s\p{Z}]|[\s\p{Z}]$/u;
const NON_ASCII_SPACE_RE = /(?!\x20)[\s\p{Z}]/u;
const CHOICE_PICK_RE = /^【选([1-9]\d?)】$/;
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const EXPECTED_REPLY_KEYS = [
  'calls',
  'finish',
  'ok',
  'requestId',
  'simulated',
  'source',
  'text',
  'v',
];

const SCREEN440_REPLY_AAD_PREFIX = 'xixi-screen/1|reply|';
const SCREEN440_ERRORS = new Map([
  ['IMAGE_TOO_LARGE', 413],
  ['TEXT_TOO_LARGE', 413],
  ['FRAME_TOO_LARGE', 413],
  ['INVALID_IMAGE', 422],
  ['BAD_REQUEST', 400],
  ['STALE', 408],
  ['SPENT', 409],
  ['TIMEOUT', 504],
  ['GO_FAILED', 502],
]);

// Hard cap on decoded complete `text` UTF-8 bytes (including all 3 prefixes & 2 LF newlines, NOT outer JSON bytes).
const MAX_FORMAL_TEXT_UTF8_BYTES = 512;
const MAX_COMMENT_CODEPOINTS = 40;
const MAX_FIRST_COMMENT_CODEPOINTS = 80;
const MAX_ISSUED_AT_DELTA_MS = 30000;
const MAX_QUESTION_PROCESSING_MS = 45000;
const MAX_CONTEXT_AGE_MS = 600000;
const MAX_CHOICES_COUNT = 99;

const PREFIX_COMMENT = '吐槽：';
const PREFIX_CHOICE = '选择：';
const PREFIX_FIRST_COMMENT = '首评：';
const CHOICE_HOLD = '【观望】';
const FIXTURE_PREFIX = '隔离图样 ';

/**
 * Module-private unexported WeakMap binding AES-128-GCM authenticated unseals to
 * frozen verification result objects. Plain objects and pure shape-only verifications
 * can NEVER forge an entry here.
 */
const AUTHENTICATED_UNSEALS = new WeakMap();

/**
 * Default monotonic clock in integer milliseconds (immune to wall-clock jumps).
 */
function defaultMonoNowMs() {
  return Number(process.hrtime.bigint() / 1000000n);
}

/**
 * Always read a fresh monotonic timestamp from injected clock or defaultMonoNowMs().
 * Never reads or trusts any frozen `context.monoNowMs`.
 */
function readFreshMonoNowMs(clock) {
  if (clock && typeof clock.monoNowMs === 'function') {
    return clock.monoNowMs();
  }
  return defaultMonoNowMs();
}

/**
 * Node 18 compatible strict UTF-16 well-formedness check (rejects lone surrogates).
 */
function isWellFormedFallback(str) {
  if (typeof str !== 'string') return false;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= str.length) return false;
      const next = str.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

/**
 * Strict UTF-16 well-formedness check: native String.prototype.isWellFormed() on Node 20+/24,
 * strict lone-surrogate fallback on Node 18.
 */
function isWellFormedString(str) {
  if (typeof str !== 'string') return false;
  if (typeof str.isWellFormed === 'function') {
    return str.isWellFormed();
  }
  return isWellFormedFallback(str);
}

function parseKey16Bytes(keyInput) {
  if (Buffer.isBuffer(keyInput)) {
    if (keyInput.length !== 16) {
      throw createStrictJsonError('INVALID_KEY', 'AES-128-GCM key must be 16 bytes');
    }
    return Buffer.from(keyInput);
  }
  if (typeof keyInput === 'string' && LOWERCASE_HEX32_RE.test(keyInput)) {
    return Buffer.from(keyInput, 'hex');
  }
  throw createStrictJsonError('INVALID_KEY', 'AES-128-GCM key must be 16-byte Buffer or 32 lowercase hex');
}

function decodeStrictBase64Bytes(s, expectedByteLength = null) {
  if (typeof s !== 'string' || s.length === 0 || /[\r\n\s]/.test(s)) {
    throw createStrictJsonError('INVALID_BASE64', 'Invalid Base64 string');
  }
  const b = Buffer.from(s, 'base64');
  if (b.toString('base64') !== s) {
    throw createStrictJsonError('INVALID_BASE64', 'Non-canonical Base64 string');
  }
  if (expectedByteLength !== null && b.length !== expectedByteLength) {
    throw createStrictJsonError('INVALID_BASE64_LEN', `Expected ${expectedByteLength} bytes`);
  }
  return b;
}

function isValidNonce12Base64(s) {
  try {
    decodeStrictBase64Bytes(s, 12);
    return true;
  } catch (_) {
    return false;
  }
}

function isValidReplayGuard(guard) {
  return Boolean(
    guard &&
      typeof guard === 'object' &&
      typeof guard.has === 'function' &&
      typeof guard.consume === 'function'
  );
}

/**
 * Strictly validate and normalize an options/choices array:
 * - Must be an Array (0..99 items).
 * - Each item must be a plain object with non-empty well-formed trimmed `text`
 *   and finite numeric `clickPoint: { x, y }` (and valid finite `bbox` if present).
 * - Either ALL items explicitly provide `choiceIndex` OR NONE provide `choiceIndex`
 *   (mixed indexing -> CHOICES_MIXED_INDEXING).
 * - When explicit `choiceIndex` is provided: every index must be positive integer,
 *   no duplicates (CHOICES_DUPLICATE_INDEX), no holes and strictly contiguous 1..N
 *   (CHOICES_NON_CONTIGUOUS_INDEX).
 * - Never falls back to array subscripts when explicit `choiceIndex` is used.
 */
function validateAndNormalizeChoices(choices) {
  if (!Array.isArray(choices)) {
    return { ok: false, reason: 'CHOICES_INVALID' };
  }
  if (choices.length > MAX_CHOICES_COUNT) {
    return { ok: false, reason: 'CHOICES_TOO_MANY' };
  }
  if (choices.length === 0) {
    return { ok: true, choices: [] };
  }

  let explicitCount = 0;
  for (let i = 0; i < choices.length; i++) {
    const c = choices[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      return { ok: false, reason: 'CHOICES_INVALID' };
    }
    if (typeof c.text !== 'string' || !isWellFormedString(c.text) || c.text.trim().length === 0) {
      return { ok: false, reason: 'CHOICES_INVALID_TEXT' };
    }
    if (
      !c.clickPoint ||
      typeof c.clickPoint !== 'object' ||
      typeof c.clickPoint.x !== 'number' ||
      typeof c.clickPoint.y !== 'number' ||
      !Number.isFinite(c.clickPoint.x) ||
      !Number.isFinite(c.clickPoint.y)
    ) {
      return { ok: false, reason: 'CHOICES_INVALID_COORDS' };
    }
    if (c.bbox !== undefined && c.bbox !== null) {
      if (
        typeof c.bbox !== 'object' ||
        typeof c.bbox.x !== 'number' ||
        typeof c.bbox.y !== 'number' ||
        typeof c.bbox.width !== 'number' ||
        typeof c.bbox.height !== 'number' ||
        !Number.isFinite(c.bbox.x) ||
        !Number.isFinite(c.bbox.y) ||
        !Number.isFinite(c.bbox.width) ||
        !Number.isFinite(c.bbox.height) ||
        c.bbox.width <= 0 ||
        c.bbox.height <= 0
      ) {
        return { ok: false, reason: 'CHOICES_INVALID_COORDS' };
      }
    }
    const hasExplicit =
      Object.prototype.hasOwnProperty.call(c, 'choiceIndex') && c.choiceIndex !== undefined;
    if (hasExplicit) {
      explicitCount += 1;
    }
  }

  if (explicitCount > 0 && explicitCount < choices.length) {
    return { ok: false, reason: 'CHOICES_MIXED_INDEXING' };
  }

  const normalized = [];
  if (explicitCount === choices.length) {
    const seen = new Set();
    let minIdx = Infinity;
    let maxIdx = -Infinity;
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i];
      if (typeof c.choiceIndex !== 'number' || !Number.isInteger(c.choiceIndex) || c.choiceIndex < 1) {
        return { ok: false, reason: 'CHOICES_INVALID_INDEX' };
      }
      if (seen.has(c.choiceIndex)) {
        return { ok: false, reason: 'CHOICES_DUPLICATE_INDEX' };
      }
      seen.add(c.choiceIndex);
      if (c.choiceIndex < minIdx) minIdx = c.choiceIndex;
      if (c.choiceIndex > maxIdx) maxIdx = c.choiceIndex;
      normalized.push({
        choiceIndex: c.choiceIndex,
        text: c.text.trim(),
        clickPoint: { x: c.clickPoint.x, y: c.clickPoint.y },
        bbox:
          c.bbox !== undefined && c.bbox !== null
            ? { x: c.bbox.x, y: c.bbox.y, width: c.bbox.width, height: c.bbox.height }
            : null,
      });
    }
    if (minIdx !== 1 || maxIdx !== choices.length || seen.size !== choices.length) {
      return { ok: false, reason: 'CHOICES_NON_CONTIGUOUS_INDEX' };
    }
  } else {
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i];
      normalized.push({
        choiceIndex: i + 1,
        text: c.text.trim(),
        clickPoint: { x: c.clickPoint.x, y: c.clickPoint.y },
        bbox:
          c.bbox !== undefined && c.bbox !== null
            ? { x: c.bbox.x, y: c.bbox.y, width: c.bbox.width, height: c.bbox.height }
            : null,
      });
    }
  }

  return { ok: true, choices: normalized };
}

/**
 * Compute deterministic signature of validated choices (exact choiceIndex, text, bbox, clickPoint).
 * Returns null if choices fail strict validation.
 */
function computeChoicesSignature(choices) {
  const res = validateAndNormalizeChoices(choices);
  if (!res.ok) {
    return null;
  }
  if (res.choices.length === 0) {
    return 'choices:none';
  }
  return res.choices
    .map((c) => {
      const bx = c.bbox ? `${c.bbox.x},${c.bbox.y},${c.bbox.width}x${c.bbox.height}` : '-';
      const cp = `${c.clickPoint.x},${c.clickPoint.y}`;
      return `${c.choiceIndex}:${c.text}@${bx}#${cp}`;
    })
    .join('|');
}

/**
 * Compute effective monotonic deadline = min(questionStartMonoMs + 45,000, permitExpiresMonoMs).
 * Strict `<` boundary: reply/consume/action is valid ONLY when nowMono < effectiveDeadlineMonoMs.
 * Never lets the 10-minute (600,000 ms) permit replace the 45-second per-question limit.
 */
function computeEffectiveDeadlineMonoMs({
  questionStartMonoMs,
  permitExpiresMonoMs,
  permitRemainingMs,
} = {}) {
  if (typeof questionStartMonoMs !== 'number' || !Number.isFinite(questionStartMonoMs)) {
    return null;
  }
  const questionDeadlineMonoMs = questionStartMonoMs + MAX_QUESTION_PROCESSING_MS;
  let resolvedPermitExpiresMonoMs = Infinity;

  if (typeof permitExpiresMonoMs === 'number' && Number.isFinite(permitExpiresMonoMs)) {
    resolvedPermitExpiresMonoMs = permitExpiresMonoMs;
  } else if (typeof permitRemainingMs === 'number' && Number.isFinite(permitRemainingMs)) {
    const cappedRemaining = Math.min(permitRemainingMs, MAX_CONTEXT_AGE_MS);
    resolvedPermitExpiresMonoMs = questionStartMonoMs + cappedRemaining;
  }

  return {
    questionStartMonoMs,
    questionDeadlineMonoMs,
    permitExpiresMonoMs: resolvedPermitExpiresMonoMs,
    effectiveDeadlineMonoMs: Math.min(questionDeadlineMonoMs, resolvedPermitExpiresMonoMs),
  };
}

function rejectResult(reason, extra = {}) {
  return Object.freeze({
    ok: false,
    verdict: 'reject',
    reason,
    allowAction: false,
    logAsReal: false,
    ...extra,
  });
}

function createStrictJsonError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

/**
 * Zero-dependency strict RFC 8259 JSON recursive-descent parser that rejects:
 * - Duplicate object keys at ANY nesting depth
 * - Prototype pollution keys (__proto__, constructor, prototype)
 * - Trailing garbage, comments, single quotes, trailing commas, unescaped control chars
 */
function parseStrictJsonNoDuplicateKeys(jsonText, { meta = null } = {}) {
  if (typeof jsonText !== 'string' || !isWellFormedString(jsonText)) {
    throw createStrictJsonError('INVALID_UTF8', 'JSON text is not a well-formed string');
  }
  if (jsonText.charCodeAt(0) === 0xfeff) {
    throw createStrictJsonError('UTF8_BOM_FORBIDDEN', 'Leading UTF-8 BOM is forbidden');
  }

  let idx = 0;
  const len = jsonText.length;

  function skipWs() {
    while (idx < len) {
      const c = jsonText.charCodeAt(idx);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
        idx += 1;
      } else {
        break;
      }
    }
  }

  function parseString() {
    if (jsonText.charCodeAt(idx) !== 0x22) {
      throw createStrictJsonError('INVALID_JSON', `Expected '"' at position ${idx}`);
    }
    idx += 1;
    let out = '';
    while (idx < len) {
      const c = jsonText.charCodeAt(idx);
      if (c === 0x22) {
        idx += 1;
        // Reject unpaired \uXXXX surrogates in both keys and string values
        if (!isWellFormedString(out)) {
          throw createStrictJsonError('UNPAIRED_SURROGATE_ESCAPE', 'JSON string contains unpaired surrogate');
        }
        return out;
      }
      if (c < 0x20) {
        throw createStrictJsonError('INVALID_JSON', `Unescaped control char in JSON string at ${idx}`);
      }
      if (c === 0x5c) {
        idx += 1;
        if (idx >= len) {
          throw createStrictJsonError('INVALID_JSON', 'Unterminated escape in JSON string');
        }
        const esc = jsonText[idx];
        idx += 1;
        switch (esc) {
          case '"':
            out += '"';
            break;
          case '\\':
            out += '\\';
            break;
          case '/':
            out += '/';
            break;
          case 'b':
            out += '\b';
            break;
          case 'f':
            out += '\f';
            break;
          case 'n':
            out += '\n';
            break;
          case 'r':
            out += '\r';
            break;
          case 't':
            out += '\t';
            break;
          case 'u': {
            if (idx + 4 > len) {
              throw createStrictJsonError('INVALID_JSON', 'Truncated \\u escape');
            }
            const hex = jsonText.slice(idx, idx + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              throw createStrictJsonError('INVALID_JSON', `Invalid \\u escape: ${hex}`);
            }
            out += String.fromCharCode(parseInt(hex, 16));
            idx += 4;
            break;
          }
          default:
            throw createStrictJsonError('INVALID_JSON', `Invalid escape \\${esc}`);
        }
      } else {
        out += jsonText[idx];
        idx += 1;
      }
    }
    throw createStrictJsonError('INVALID_JSON', 'Unterminated JSON string');
  }

  function parseNumber(rootKeyName = null) {
    const start = idx;
    if (jsonText[idx] === '-') idx += 1;
    if (idx >= len) throw createStrictJsonError('INVALID_JSON', 'Invalid JSON number');
    if (jsonText[idx] === '0') {
      idx += 1;
    } else if (jsonText[idx] >= '1' && jsonText[idx] <= '9') {
      while (idx < len && jsonText[idx] >= '0' && jsonText[idx] <= '9') idx += 1;
    } else {
      throw createStrictJsonError('INVALID_JSON', `Invalid JSON number at ${start}`);
    }
    if (idx < len && jsonText[idx] === '.') {
      idx += 1;
      if (idx >= len || jsonText[idx] < '0' || jsonText[idx] > '9') {
        throw createStrictJsonError('INVALID_JSON', `Invalid fraction in JSON number at ${start}`);
      }
      while (idx < len && jsonText[idx] >= '0' && jsonText[idx] <= '9') idx += 1;
    }
    if (idx < len && (jsonText[idx] === 'e' || jsonText[idx] === 'E')) {
      idx += 1;
      if (idx < len && (jsonText[idx] === '+' || jsonText[idx] === '-')) idx += 1;
      if (idx >= len || jsonText[idx] < '0' || jsonText[idx] > '9') {
        throw createStrictJsonError('INVALID_JSON', `Invalid exponent in JSON number at ${start}`);
      }
      while (idx < len && jsonText[idx] >= '0' && jsonText[idx] <= '9') idx += 1;
    }
    const rawNum = jsonText.slice(start, idx);
    const num = Number(rawNum);
    if (!Number.isFinite(num)) {
      throw createStrictJsonError('INVALID_JSON', `Non-finite JSON number: ${rawNum}`);
    }
    if (meta && meta.rootNumberLexemes && rootKeyName !== null) {
      meta.rootNumberLexemes.set(rootKeyName, rawNum);
    }
    return num;
  }

  function parseArray(depth) {
    if (depth > 32) throw createStrictJsonError('INVALID_JSON', 'JSON nesting too deep');
    idx += 1; // '['
    const arr = [];
    skipWs();
    if (idx < len && jsonText[idx] === ']') {
      idx += 1;
      return arr;
    }
    while (idx < len) {
      skipWs();
      arr.push(parseValue(depth + 1, null));
      skipWs();
      if (idx < len && jsonText[idx] === ',') {
        idx += 1;
        continue;
      }
      if (idx < len && jsonText[idx] === ']') {
        idx += 1;
        return arr;
      }
      throw createStrictJsonError('INVALID_JSON', `Expected ',' or ']' at ${idx}`);
    }
    throw createStrictJsonError('INVALID_JSON', 'Unterminated JSON array');
  }

  function parseObject(depth) {
    if (depth > 32) throw createStrictJsonError('INVALID_JSON', 'JSON nesting too deep');
    idx += 1; // '{'
    const obj = {};
    const seen = new Set();
    skipWs();
    if (idx < len && jsonText[idx] === '}') {
      idx += 1;
      return obj;
    }
    while (idx < len) {
      skipWs();
      if (idx >= len || jsonText[idx] !== '"') {
        throw createStrictJsonError('INVALID_JSON', `Expected object key string at ${idx}`);
      }
      const key = parseString();
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        throw createStrictJsonError('PROTO_POLLUTION_KEY', `Forbidden JSON key: ${key}`);
      }
      if (seen.has(key)) {
        throw createStrictJsonError('DUPLICATE_JSON_KEY', `Duplicate JSON key: ${key}`);
      }
      seen.add(key);

      skipWs();
      if (idx >= len || jsonText[idx] !== ':') {
        throw createStrictJsonError('INVALID_JSON', `Expected ':' after key at ${idx}`);
      }
      idx += 1;
      skipWs();
      const val = parseValue(depth + 1, depth === 0 ? key : null);
      Object.defineProperty(obj, key, {
        value: val,
        writable: true,
        enumerable: true,
        configurable: true,
      });

      skipWs();
      if (idx < len && jsonText[idx] === ',') {
        idx += 1;
        continue;
      }
      if (idx < len && jsonText[idx] === '}') {
        idx += 1;
        return obj;
      }
      throw createStrictJsonError('INVALID_JSON', `Expected ',' or '}' at ${idx}`);
    }
    throw createStrictJsonError('INVALID_JSON', 'Unterminated JSON object');
  }

  function parseValue(depth, rootKeyName) {
    skipWs();
    if (idx >= len) throw createStrictJsonError('INVALID_JSON', 'Unexpected end of JSON');
    const ch = jsonText[idx];
    if (ch === '{') return parseObject(depth);
    if (ch === '[') return parseArray(depth);
    if (ch === '"') return parseString();
    if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber(rootKeyName);
    if (jsonText.startsWith('true', idx)) {
      idx += 4;
      return true;
    }
    if (jsonText.startsWith('false', idx)) {
      idx += 5;
      return false;
    }
    if (jsonText.startsWith('null', idx)) {
      idx += 4;
      return null;
    }
    throw createStrictJsonError('INVALID_JSON', `Unexpected token '${ch}' at ${idx}`);
  }

  const root = parseValue(0, null);
  skipWs();
  if (idx !== len) {
    throw createStrictJsonError('INVALID_JSON', `Trailing JSON content at ${idx}`);
  }
  return root;
}

/**
 * Decode raw bytes strictly as UTF-8 (fatal: true, ignoreBOM: true -> rejects leading 0xEF 0xBB 0xBF BOM)
 * and parse JSON without duplicate/proto keys or unpaired surrogate escapes.
 */
function decodeStrictUtf8JsonBytes(rawInput) {
  let jsonText;
  if (rawInput instanceof Uint8Array || Buffer.isBuffer(rawInput)) {
    if (
      rawInput.length >= 3 &&
      rawInput[0] === 0xef &&
      rawInput[1] === 0xbb &&
      rawInput[2] === 0xbf
    ) {
      throw createStrictJsonError('UTF8_BOM_FORBIDDEN', 'Leading UTF-8 BOM (0xEF 0xBB 0xBF) is forbidden');
    }
    try {
      jsonText = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawInput);
    } catch (_) {
      throw createStrictJsonError('INVALID_UTF8', 'Raw bytes contain invalid UTF-8 sequences');
    }
  } else if (typeof rawInput === 'string') {
    if (!isWellFormedString(rawInput)) {
      throw createStrictJsonError('INVALID_UTF8', 'Input string contains lone surrogates');
    }
    if (rawInput.charCodeAt(0) === 0xfeff) {
      throw createStrictJsonError('UTF8_BOM_FORBIDDEN', 'Leading UTF-8 BOM is forbidden');
    }
    jsonText = rawInput;
  } else {
    throw createStrictJsonError('INVALID_INPUT', 'Expected Uint8Array, Buffer, or UTF-8 string');
  }

  const meta = { rootNumberLexemes: new Map() };
  const parsed = parseStrictJsonNoDuplicateKeys(jsonText, { meta });
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createStrictJsonError('INVALID_JSON_OBJECT', 'Root JSON value must be a plain object');
  }
  return { rawText: jsonText, value: parsed, rootNumberLexemes: meta.rootNumberLexemes };
}

/**
 * Create a lightweight one-time requestId replay guard.
 */
function createReplayGuard() {
  const consumed = new Set();
  return {
    has(requestId) {
      return typeof requestId === 'string' && consumed.has(requestId);
    },
    consume(requestId) {
      if (typeof requestId !== 'string' || !LOWERCASE_UUIDV4_RE.test(requestId)) {
        return false;
      }
      if (consumed.has(requestId)) {
        return false;
      }
      consumed.add(requestId);
      return true;
    },
    size() {
      return consumed.size;
    },
  };
}

/**
 * Validate reply context at unseal / consume / pre-action layers:
 * 1) Revoked / already used / superseded activeRequestId / replayGuard
 * 2) Receipt-time wall-clock skew: |issuedAtDeltaMs| <= 30,000 ms (ONLY receipt skew)
 * 3) Standalone permit ageMs: 0 <= ageMs < 600,000 (strict `<`)
 * 4) Monotonic processing deadline: freshly read nowMono < min(questionStartMonoMs + 45,000, permitExpiresMonoMs)
 *    (strict `<`; NEVER trusts or reuses any frozen `context.monoNowMs`)
 * 5) Current round flag: context.current === true
 */
function validateReplyContext(
  context,
  {
    expectedRequestId,
    expectedPermitId = null,
    requireLiveContextFields = false,
    replayGuard = null,
    clock = null,
  } = {}
) {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    return { ok: false, reason: 'CONTEXT_MISSING' };
  }

  // Strict boolean checks for optional/mandatory boolean flags
  if (Object.prototype.hasOwnProperty.call(context, 'revoked') && context.revoked !== undefined) {
    if (typeof context.revoked !== 'boolean') {
      return { ok: false, reason: 'INVALID_REVOKED_FLAG' };
    }
    if (context.revoked === true) {
      return { ok: false, reason: 'REVOKED' };
    }
  }
  if (Object.prototype.hasOwnProperty.call(context, 'used') && context.used !== undefined) {
    if (typeof context.used !== 'boolean') {
      return { ok: false, reason: 'INVALID_USED_FLAG' };
    }
    if (context.used === true) {
      return { ok: false, reason: 'CONTEXT_ALREADY_USED' };
    }
  }
  if (Object.prototype.hasOwnProperty.call(context, 'current') && context.current !== undefined) {
    if (typeof context.current !== 'boolean') {
      return { ok: false, reason: 'INVALID_CURRENT_FLAG' };
    }
    if (context.current === false) {
      return { ok: false, reason: 'CONTEXT_NOT_CURRENT' };
    }
  }
  if (Object.prototype.hasOwnProperty.call(context, 'sameFrame') && context.sameFrame !== undefined) {
    if (typeof context.sameFrame !== 'boolean') {
      return { ok: false, reason: 'INVALID_SAME_FRAME_FLAG' };
    }
    if (context.sameFrame === false) {
      return { ok: false, reason: 'STALE_SCENE_OR_CHOICES_CHANGED' };
    }
  }
  if (Object.prototype.hasOwnProperty.call(context, 'authorized') && context.authorized !== undefined) {
    if (typeof context.authorized !== 'boolean') {
      return { ok: false, reason: 'INVALID_AUTHORIZED_FLAG' };
    }
    if (context.authorized === false) {
      return { ok: false, reason: 'UNAUTHORIZED_CONTEXT' };
    }
  }

  if (requireLiveContextFields) {
    if (context.current !== true) {
      return { ok: false, reason: 'CONTEXT_NOT_CURRENT' };
    }
    if (context.revoked !== false) {
      return { ok: false, reason: 'CONTEXT_REVOKED_FLAG_REQUIRED' };
    }
    if (context.used !== false) {
      return { ok: false, reason: 'CONTEXT_USED_FLAG_REQUIRED' };
    }
    if (typeof expectedPermitId !== 'string' || expectedPermitId.trim().length === 0) {
      return { ok: false, reason: 'PERMIT_ID_REQUIRED' };
    }
    if (
      typeof context.permitId !== 'string' ||
      context.permitId.trim().length === 0 ||
      context.permitId !== expectedPermitId
    ) {
      return { ok: false, reason: 'PERMIT_ID_MISMATCH' };
    }
    if (typeof context.activeRequestId !== 'string' || context.activeRequestId !== expectedRequestId) {
      return { ok: false, reason: 'ACTIVE_REQUEST_ID_MISMATCH' };
    }
  } else if (
    typeof context.activeRequestId === 'string' &&
    expectedRequestId &&
    context.activeRequestId !== expectedRequestId
  ) {
    return { ok: false, reason: 'REQUEST_SUPERSEDED' };
  }

  if (Object.prototype.hasOwnProperty.call(context, 'issuedAtDeltaMs') && context.issuedAtDeltaMs !== undefined) {
    if (
      typeof context.issuedAtDeltaMs !== 'number' ||
      !Number.isSafeInteger(context.issuedAtDeltaMs) ||
      Math.abs(context.issuedAtDeltaMs) > MAX_ISSUED_AT_DELTA_MS
    ) {
      return { ok: false, reason: 'STALE_ISSUED_AT_SKEW' };
    }
  }

  const hasRemainingAtAccept =
    Object.prototype.hasOwnProperty.call(context, 'remainingAtAcceptMs') &&
    context.remainingAtAcceptMs !== undefined;
  if (hasRemainingAtAccept) {
    if (
      typeof context.remainingAtAcceptMs !== 'number' ||
      !Number.isSafeInteger(context.remainingAtAcceptMs) ||
      context.remainingAtAcceptMs <= 0 ||
      context.remainingAtAcceptMs > MAX_CONTEXT_AGE_MS
    ) {
      return { ok: false, reason: 'PERMIT_WINDOW_INVALID' };
    }
  }

  if (Object.prototype.hasOwnProperty.call(context, 'ageMs') && context.ageMs !== undefined) {
    if (
      typeof context.ageMs !== 'number' ||
      !Number.isSafeInteger(context.ageMs) ||
      context.ageMs < 0
    ) {
      return { ok: false, reason: 'INVALID_AGE_MS' };
    }
    const effectiveAgeLimit = hasRemainingAtAccept
      ? Math.min(MAX_QUESTION_PROCESSING_MS, context.remainingAtAcceptMs)
      : MAX_QUESTION_PROCESSING_MS;
    if (context.ageMs >= effectiveAgeLimit) {
      if (hasRemainingAtAccept && context.remainingAtAcceptMs <= MAX_QUESTION_PROCESSING_MS) {
        return { ok: false, reason: 'PERMIT_EXPIRED' };
      }
      return { ok: false, reason: 'QUESTION_PROCESSING_TIMEOUT' };
    }
  }

  if (Object.prototype.hasOwnProperty.call(context, 'options') && context.options !== undefined) {
    if (
      typeof context.options !== 'number' ||
      !Number.isSafeInteger(context.options) ||
      context.options < 0 ||
      context.options > MAX_CHOICES_COUNT
    ) {
      return { ok: false, reason: 'CHOICES_INVALID' };
    }
  }

  // Strict monotonic deadline check: ALWAYS read fresh monotonic time from clock / defaultMonoNowMs()
  const hasMonoStart =
    Object.prototype.hasOwnProperty.call(context, 'questionStartMonoMs') &&
    context.questionStartMonoMs !== undefined;

  if (requireLiveContextFields) {
    if (typeof context.questionStartMonoMs !== 'number' || !Number.isFinite(context.questionStartMonoMs)) {
      return { ok: false, reason: 'QUESTION_START_MONO_REQUIRED' };
    }
    if (typeof context.permitExpiresMonoMs !== 'number' || !Number.isFinite(context.permitExpiresMonoMs)) {
      return { ok: false, reason: 'PERMIT_EXPIRES_MONO_REQUIRED' };
    }
    const permitWindowMs = context.permitExpiresMonoMs - context.questionStartMonoMs;
    if (!(permitWindowMs > 0 && permitWindowMs <= MAX_CONTEXT_AGE_MS)) {
      return { ok: false, reason: 'PERMIT_WINDOW_INVALID' };
    }
  }

  if (hasMonoStart) {
    const deadlineInfo = computeEffectiveDeadlineMonoMs({
      questionStartMonoMs: context.questionStartMonoMs,
      permitExpiresMonoMs: context.permitExpiresMonoMs,
      permitRemainingMs: context.permitRemainingMs,
    });
    if (!deadlineInfo) {
      return { ok: false, reason: 'INVALID_MONOTONIC_START' };
    }

    const nowMono = readFreshMonoNowMs(clock);
    if (typeof nowMono !== 'number' || !Number.isFinite(nowMono) || nowMono < deadlineInfo.questionStartMonoMs) {
      return { ok: false, reason: 'INVALID_MONOTONIC_CLOCK' };
    }

    // Strict `<`: nowMono >= effectiveDeadlineMonoMs is rejected!
    if (nowMono >= deadlineInfo.effectiveDeadlineMonoMs) {
      if (
        deadlineInfo.permitExpiresMonoMs <= deadlineInfo.questionDeadlineMonoMs &&
        nowMono >= deadlineInfo.permitExpiresMonoMs
      ) {
        return { ok: false, reason: 'PERMIT_EXPIRED' };
      }
      return { ok: false, reason: 'QUESTION_PROCESSING_TIMEOUT' };
    }
  }

  if (replayGuard && typeof replayGuard.has === 'function' && expectedRequestId) {
    if (replayGuard.has(expectedRequestId)) {
      return { ok: false, reason: 'REQUEST_ID_REPLAY' };
    }
  }

  return { ok: true };
}

/**
 * Check for any of the 66 Unicode noncharacters across Plane 0 and Planes 1..16.
 */
function hasUnicodeNoncharacter(str) {
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if ((cp & 0xffff) === 0xfffe || (cp & 0xffff) === 0xffff || (cp >= 0xfdd0 && cp <= 0xfdef)) {
      return true;
    }
  }
  return false;
}

/**
 * Strictly validate formal 3-line text for `source === 'screen:session' && simulated === false`.
 * Zero default synthesis, zero silent truncation.
 */
function parseFormalThreeLineText(text) {
  if (typeof text !== 'string' || !isWellFormedString(text)) {
    return { ok: false, reason: 'TEXT_NOT_WELL_FORMED' };
  }
  const utf8Bytes = Buffer.byteLength(text, 'utf8');
  if (utf8Bytes < 1 || utf8Bytes > MAX_FORMAL_TEXT_UTF8_BYTES) {
    return { ok: false, reason: 'TEXT_UTF8_BYTE_LIMIT' };
  }
  if (text.includes('\r')) {
    return { ok: false, reason: 'TEXT_CR_FORBIDDEN' };
  }

  const lines = text.split('\n');
  if (lines.length !== 3) {
    return { ok: false, reason: 'TEXT_LINE_COUNT_INVALID' };
  }

  for (let i = 0; i < 3; i++) {
    const line = lines[i];
    if (!isWellFormedString(line)) {
      return { ok: false, reason: `LINE_${i + 1}_NOT_WELL_FORMED` };
    }
    if (hasUnicodeNoncharacter(line) || FORBIDDEN_LINE_CHAR_RE.test(line)) {
      return { ok: false, reason: `LINE_${i + 1}_FORBIDDEN_CHAR` };
    }
    if (EDGE_SPACE_RE.test(line) || NON_ASCII_SPACE_RE.test(line)) {
      return { ok: false, reason: `LINE_${i + 1}_EDGE_WHITESPACE` };
    }
  }

  // Line 1: 吐槽： (1..40 Unicode code points, no leading/trailing space after prefix)
  if (!lines[0].startsWith(PREFIX_COMMENT)) {
    return { ok: false, reason: 'LINE_1_PREFIX_INVALID' };
  }
  const liveComment = lines[0].slice(PREFIX_COMMENT.length);
  if (EDGE_SPACE_RE.test(liveComment)) {
    return { ok: false, reason: 'LINE_1_BODY_EDGE_WHITESPACE' };
  }
  const commentLen = Array.from(liveComment).length;
  if (commentLen < 1 || commentLen > MAX_COMMENT_CODEPOINTS) {
    return { ok: false, reason: 'LINE_1_LENGTH_OUT_OF_RANGE' };
  }

  // Line 2: 选择： (【观望】 or 【选1】..【选99】)
  if (!lines[1].startsWith(PREFIX_CHOICE)) {
    return { ok: false, reason: 'LINE_2_PREFIX_INVALID' };
  }
  const choiceBody = lines[1].slice(PREFIX_CHOICE.length);
  let choiceIndex = null;
  let choiceTag = '';
  if (choiceBody === CHOICE_HOLD) {
    choiceIndex = null;
    choiceTag = CHOICE_HOLD;
  } else {
    const m = CHOICE_PICK_RE.exec(choiceBody);
    if (!m) {
      return { ok: false, reason: 'LINE_2_CHOICE_INVALID' };
    }
    choiceIndex = Number(m[1]);
    choiceTag = choiceBody;
  }

  // Line 3: 首评： (1..80 Unicode code points, no leading/trailing space after prefix)
  if (!lines[2].startsWith(PREFIX_FIRST_COMMENT)) {
    return { ok: false, reason: 'LINE_3_PREFIX_INVALID' };
  }
  const firstCommentDraft = lines[2].slice(PREFIX_FIRST_COMMENT.length);
  if (EDGE_SPACE_RE.test(firstCommentDraft)) {
    return { ok: false, reason: 'LINE_3_BODY_EDGE_WHITESPACE' };
  }
  const firstLen = Array.from(firstCommentDraft).length;
  if (firstLen < 1 || firstLen > MAX_FIRST_COMMENT_CODEPOINTS) {
    return { ok: false, reason: 'LINE_3_LENGTH_OUT_OF_RANGE' };
  }

  return {
    ok: true,
    utf8Bytes,
    parsed: {
      liveComment,
      choiceIndex,
      choiceTag,
      firstCommentDraft,
    },
  };
}

/**
 * Pure shape-only validation of an already-parsed 8-key Screen440 HTTP 200 reply object + context.
 * NEVER writes to AUTHENTICATED_UNSEALS and can NEVER authorize live actions or real logging.
 */
function verifyScreen440ReplyObject(
  obj,
  {
    expectedRequestId,
    expectedImageHashPrefix12 = '',
    context,
    replayGuard = null,
    consumeOnSuccess = false,
    clock = null,
    rootNumberLexemes = null,
  } = {}
) {
  if (typeof expectedRequestId !== 'string' || !LOWERCASE_UUIDV4_RE.test(expectedRequestId)) {
    return rejectResult('EXPECTED_REQUEST_ID_INVALID');
  }
  const ctxCheck = validateReplyContext(context, { expectedRequestId, replayGuard, clock });
  if (!ctxCheck.ok) {
    return rejectResult(ctxCheck.reason);
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return rejectResult('REPLY_NOT_OBJECT');
  }
  const keys = Object.keys(obj).sort();
  if (
    keys.length !== EXPECTED_REPLY_KEYS.length ||
    keys.some((k, i) => k !== EXPECTED_REPLY_KEYS[i])
  ) {
    return rejectResult('REPLY_KEYS_MISMATCH');
  }
  for (const k of keys) {
    if (FORBIDDEN_JSON_KEYS.has(k)) {
      return rejectResult('PROTO_POLLUTION_KEY');
    }
  }

  if (typeof obj.v !== 'number' || !Number.isInteger(obj.v) || obj.v !== 1) {
    return rejectResult('INVALID_VERSION');
  }
  if (
    rootNumberLexemes &&
    rootNumberLexemes.has('v') &&
    !STRICT_INT_LITERAL_RE.test(rootNumberLexemes.get('v'))
  ) {
    return rejectResult('INVALID_VERSION');
  }
  if (typeof obj.requestId !== 'string' || obj.requestId !== expectedRequestId) {
    return rejectResult('REQUEST_ID_MISMATCH');
  }
  if (obj.ok !== true) {
    return rejectResult('OK_NOT_TRUE');
  }
  if (typeof obj.calls !== 'number' || !Number.isInteger(obj.calls) || obj.calls !== 1) {
    return rejectResult('INVALID_CALLS');
  }
  if (
    rootNumberLexemes &&
    rootNumberLexemes.has('calls') &&
    !STRICT_INT_LITERAL_RE.test(rootNumberLexemes.get('calls'))
  ) {
    return rejectResult('INVALID_CALLS');
  }
  if (obj.finish !== 'stop') {
    return rejectResult('INVALID_FINISH');
  }
  if (typeof obj.simulated !== 'boolean') {
    return rejectResult('INVALID_SIMULATED_TYPE');
  }
  if (typeof obj.source !== 'string' || typeof obj.text !== 'string') {
    return rejectResult('INVALID_SOURCE_OR_TEXT_TYPE');
  }

  // Branch A: Formal structure (`screen:session` + `simulated: false`)
  if (obj.source === 'screen:session' && obj.simulated === false) {
    const textCheck = parseFormalThreeLineText(obj.text);
    if (!textCheck.ok) {
      return rejectResult(textCheck.reason);
    }
    // Optional context.options range check (shape-only / context validation)
    if (
      context &&
      Object.prototype.hasOwnProperty.call(context, 'options') &&
      context.options !== undefined &&
      textCheck.parsed.choiceIndex !== null
    ) {
      if (context.options < 1 || textCheck.parsed.choiceIndex > context.options) {
        return rejectResult('CHOICE_OUT_OF_RANGE', {
          choiceIndex: textCheck.parsed.choiceIndex,
          availableChoiceCount: context.options,
        });
      }
    }
    if (consumeOnSuccess && isValidReplayGuard(replayGuard)) {
      if (!replayGuard.consume(expectedRequestId)) {
        return rejectResult('REQUEST_ID_REPLAY');
      }
    }
    return Object.freeze({
      ok: true,
      verdict: 'valid-structure-only',
      allowAction: false,
      logAsReal: false,
      source: 'screen:session',
      simulated: false,
      requestId: obj.requestId,
      textUtf8Bytes: textCheck.utf8Bytes,
      parsed: Object.freeze({ ...textCheck.parsed }),
      reply: Object.freeze({ ...obj }),
    });
  }

  // Branch B: Fixture drill (`screen:fixture` + `simulated: true`)
  if (obj.source === 'screen:fixture' && obj.simulated === true) {
    if (typeof expectedImageHashPrefix12 !== 'string' || !HEX12_RE.test(expectedImageHashPrefix12)) {
      return rejectResult('INVALID_EXPECTED_IMAGE_HASH');
    }
    if (!isWellFormedString(obj.text) || obj.text !== `${FIXTURE_PREFIX}${expectedImageHashPrefix12}`) {
      return rejectResult('FIXTURE_TEXT_MISMATCH');
    }
    if (consumeOnSuccess && isValidReplayGuard(replayGuard)) {
      if (!replayGuard.consume(expectedRequestId)) {
        return rejectResult('REQUEST_ID_REPLAY');
      }
    }
    return Object.freeze({
      ok: true,
      verdict: 'fixture-only',
      allowAction: false,
      logAsReal: false,
      source: 'screen:fixture',
      simulated: true,
      requestId: obj.requestId,
      fixtureText: obj.text,
      parsed: null,
      reply: Object.freeze({ ...obj }),
    });
  }

  return rejectResult('SOURCE_SIMULATED_MISMATCH');
}

/**
 * Pure shape-only raw bytes verifier (for offline 94-vector shape checks).
 * NEVER writes to AUTHENTICATED_UNSEALS and NEVER grants live execution or logging.
 */
function verifyScreen440ReplyBytes(rawInput, options = {}) {
  let decoded;
  try {
    decoded = decodeStrictUtf8JsonBytes(rawInput);
  } catch (err) {
    return rejectResult((err && err.code) || 'INVALID_JSON');
  }
  return verifyScreen440ReplyObject(decoded.value, {
    ...options,
    rootNumberLexemes: decoded.rootNumberLexemes,
  });
}

/**
 * Layer 1 Cryptographic Unseal:
 * - Decrypts AES-128-GCM outer envelope `{ v: 1, nonce, body }` with
 *   AAD `xixi-screen/1|reply|<requestNonce>|<statusCode>`, verifying `env.nonce !== requestNonce`,
 *   12B IV, 16B tag, canonical UTF-8 JSON.
 * - On authenticated HTTP 200 verification success, registers an unforgeable ticket in
 *   module-private `AUTHENTICATED_UNSEALS` WeakMap.
 * - On post-decryption failure (e.g. timeout/expired/malformed), burns `replayGuard` for
 *   `expectedRequestId` so an authenticated failed reply cannot be replayed.
 */
function verifyScreen440AuthenticatedEnvelope({
  statusCode,
  rawBodyBuf,
  key,
  requestNonce,
  expectedRequestId,
  expectedImageHashPrefix12 = '',
  context = { current: true },
  replayGuard = null,
  consumeOnSuccess = false,
  clock = null,
}) {
  let keyBuf = null;
  let box = null;
  let tmp = null;

  function failUnverified(reason) {
    const err = new Error('UNVERIFIED');
    err.code = 'UNVERIFIED';
    err.verifyReason = reason || 'UNVERIFIED';
    throw err;
  }

  try {
    if (!Number.isInteger(statusCode) || !isValidNonce12Base64(requestNonce)) {
      failUnverified('INVALID_ENVELOPE_PARAMS');
    }
    keyBuf = parseKey16Bytes(key);

    const decodedEnv = decodeStrictUtf8JsonBytes(rawBodyBuf);
    if (JSON.stringify(decodedEnv.value) !== decodedEnv.rawText) {
      failUnverified('NON_CANONICAL_OUTER_JSON');
    }
    const env = decodedEnv.value;
    if (Object.keys(env).length !== 3 || env.v !== 1 || env.nonce === requestNonce) {
      failUnverified('INVALID_OUTER_ENVELOPE');
    }

    const iv = decodeStrictBase64Bytes(env.nonce, 12);
    box = decodeStrictBase64Bytes(env.body);
    if (box.length <= 16) {
      failUnverified('INVALID_CIPHERTEXT_LEN');
    }

    const decipher = crypto.createDecipheriv('aes-128-gcm', keyBuf, iv);
    decipher.setAAD(Buffer.from(`${SCREEN440_REPLY_AAD_PREFIX}${requestNonce}|${statusCode}`, 'utf8'));
    decipher.setAuthTag(box.subarray(-16));
    tmp = decipher.update(box.subarray(0, -16));
    const last = decipher.final();
    if (last.length !== 0) {
      failUnverified('UNEXPECTED_GCM_TAIL');
    }

    // Authenticated HTTP != 200 error response (never enters AUTHENTICATED_UNSEALS)
    if (statusCode !== 200) {
      const errDecoded = decodeStrictUtf8JsonBytes(tmp);
      if (JSON.stringify(errDecoded.value) !== errDecoded.rawText) {
        failUnverified('NON_CANONICAL_ERROR_JSON');
      }
      const response = errDecoded.value;
      if (
        Object.keys(response).length !== 3 ||
        response.v !== 1 ||
        response.ok !== false ||
        SCREEN440_ERRORS.get(response.error) !== statusCode
      ) {
        failUnverified('INVALID_ERROR_BODY');
      }
      if (isValidReplayGuard(replayGuard) && LOWERCASE_UUIDV4_RE.test(String(expectedRequestId || ''))) {
        replayGuard.consume(expectedRequestId);
      }
      return Object.freeze({
        ...response,
        verdict: 'error',
        allowAction: false,
        logAsReal: false,
      });
    }

    // Authenticated HTTP 200 reply
    const unsealedAtMonoMs = readFreshMonoNowMs(clock);
    const verified = verifyScreen440ReplyBytes(tmp, {
      expectedRequestId,
      expectedImageHashPrefix12,
      context,
      replayGuard,
      consumeOnSuccess,
      clock,
    });

    if (!verified.ok) {
      // Burn replayGuard on post-decryption failure so authenticated reply cannot be replayed
      if (isValidReplayGuard(replayGuard) && LOWERCASE_UUIDV4_RE.test(String(expectedRequestId || ''))) {
        replayGuard.consume(expectedRequestId);
      }
      failUnverified(verified.reason);
    }

    // Register unforgeable private WeakMap ticket bound to the returned frozen object
    const verifiedResult = Object.freeze({ ...verified });
    const ticket = {
      requestId: verified.requestId,
      requestNonce,
      imageHashPrefix12: expectedImageHashPrefix12,
      unsealedAtMonoMs,
      consumed: false,
    };
    AUTHENTICATED_UNSEALS.set(verifiedResult, ticket);

    return Object.freeze({
      ...verified.reply,
      verdict: verified.verdict,
      allowAction: false,
      logAsReal: false,
      parsed: verified.parsed || null,
      fixtureText: verified.fixtureText || null,
      requestNonce,
      imageHashPrefix12: expectedImageHashPrefix12,
      verifiedResult,
    });
  } catch (err) {
    if (err && err.code === 'UNVERIFIED') {
      throw err;
    }
    failUnverified((err && err.code) || 'UNVERIFIED');
  } finally {
    if (Buffer.isBuffer(keyBuf)) keyBuf.fill(0);
    if (Buffer.isBuffer(tmp)) tmp.fill(0);
    if (Buffer.isBuffer(box)) box.fill(0);
  }
}

/**
 * Layer 2 (Consumer) verification & execution gate:
 * - Enforces strict `<` monotonic deadline using freshly read clock (NEVER context.monoNowMs).
 * - Requires explicit `synthetic === false && execution === true && liveMode === true && roundApproved === true`
 *   AND an unforgeable, unconsumed `AUTHENTICATED_UNSEALS` ticket bound to
 *   `(expectedRequestId, expectedRequestNonce, expectedImageHashPrefix12)` for any live execution/logging.
 * - On live path, requires ALL non-empty context/snapshot fields (permitId, questionStartMonoMs,
 *   permitExpiresMonoMs, activeRequestId, current===true, used===false, revoked===false, replayGuard,
 *   dispatched/current sceneFingerprint & validated choices).
 * - Atomically consumes ticket and replayGuard; burns authenticated ticket on failure too.
 * - Strict choice indexing via validateAndNormalizeChoices; ZERO array subscript fallback.
 * - `【观望】` (`choiceIndex === null`) NEVER triggers action (`allowAction: false`).
 */
function consumeVerifiedReply(
  verifiedResult,
  {
    expectedRequestId,
    expectedImageHashPrefix12 = '',
    expectedRequestNonce = '',
    expectedPermitId = '',
    context,
    replayGuard = null,
    consumeOnSuccess = false,
    clock = null,
    synthetic = true,
    execution = false,
    liveMode = false,
    roundApproved = false,
    autoClick = false,
    availableChoices = null,
    dispatchedSceneFingerprint = null,
    currentSceneFingerprint = null,
    dispatchedChoices = null,
    currentChoices = null,
    dispatchedChoicesSignature = null,
    currentChoicesSignature = null,
  } = {}
) {
  const anyLiveFlag =
    synthetic === false || execution === true || liveMode === true || roundApproved === true;
  const ticket =
    verifiedResult && typeof verifiedResult === 'object'
      ? AUTHENTICATED_UNSEALS.get(verifiedResult) || null
      : null;

  function burnReplayAndTicket() {
    if (ticket) {
      ticket.consumed = true;
    }
    if (isValidReplayGuard(replayGuard) && LOWERCASE_UUIDV4_RE.test(String(expectedRequestId || ''))) {
      replayGuard.consume(expectedRequestId);
    }
  }

  if (!verifiedResult || typeof verifiedResult !== 'object' || verifiedResult.ok !== true) {
    if (ticket) burnReplayAndTicket();
    return rejectResult((verifiedResult && verifiedResult.reason) || 'UPSTREAM_REJECTED');
  }

  // If ANY live flag is requested, enforce cryptographic unseal binding + mandatory live fields
  if (anyLiveFlag) {
    // 1. All four live flags must be explicitly satisfied
    if (!(synthetic === false && execution === true && liveMode === true && roundApproved === true)) {
      if (ticket) burnReplayAndTicket();
      return rejectResult('LIVE_MODE_REQUIREMENTS_NOT_MET');
    }

    // 2. Mandatory replayGuard
    if (!isValidReplayGuard(replayGuard)) {
      if (ticket) ticket.consumed = true;
      return rejectResult('REPLAY_GUARD_REQUIRED');
    }

    // 3. Mandatory requestId, requestNonce (12B Base64), imageHashPrefix12 (12 hex), permitId
    if (typeof expectedRequestId !== 'string' || !LOWERCASE_UUIDV4_RE.test(expectedRequestId)) {
      burnReplayAndTicket();
      return rejectResult('EXPECTED_REQUEST_ID_INVALID');
    }
    if (!isValidNonce12Base64(expectedRequestNonce)) {
      burnReplayAndTicket();
      return rejectResult('REQUEST_NONCE_REQUIRED');
    }
    if (typeof expectedImageHashPrefix12 !== 'string' || !HEX12_RE.test(expectedImageHashPrefix12)) {
      burnReplayAndTicket();
      return rejectResult('IMAGE_HASH_PREFIX_REQUIRED');
    }
    if (typeof expectedPermitId !== 'string' || expectedPermitId.trim().length === 0) {
      burnReplayAndTicket();
      return rejectResult('PERMIT_ID_REQUIRED');
    }

    // 4. Unforgeable WeakMap ticket binding check (rejects plain objects & pure shape-only results!)
    if (!ticket) {
      return rejectResult('UNAUTHENTICATED_REPLY_BINDING');
    }
    if (ticket.consumed === true || replayGuard.has(expectedRequestId)) {
      burnReplayAndTicket();
      return rejectResult('REQUEST_ID_REPLAY');
    }
    if (
      ticket.requestId !== expectedRequestId ||
      ticket.requestNonce !== expectedRequestNonce ||
      ticket.imageHashPrefix12 !== expectedImageHashPrefix12
    ) {
      burnReplayAndTicket();
      return rejectResult('UNAUTHENTICATED_REPLY_BINDING');
    }

    // Atomically claim the one-time ticket & replayGuard NOW so concurrent/repeated calls always fail
    ticket.consumed = true;
    if (!replayGuard.consume(expectedRequestId)) {
      return rejectResult('REQUEST_ID_REPLAY');
    }

    // 5. Re-verify strict live context (permitId, mono window, fresh clock < deadline, activeRequestId, used===false, revoked===false)
    const liveCtxCheck = validateReplyContext(context, {
      expectedRequestId,
      expectedPermitId,
      requireLiveContextFields: true,
      replayGuard: null, // already atomically claimed above
      clock,
    });
    if (!liveCtxCheck.ok) {
      return rejectResult(liveCtxCheck.reason);
    }

    // 6. Re-verify 8-key reply structure & branch
    const recheck = verifyScreen440ReplyObject(verifiedResult.reply, {
      expectedRequestId,
      expectedImageHashPrefix12,
      context,
      replayGuard: null,
      consumeOnSuccess: false,
      clock,
    });
    if (!recheck.ok) {
      return recheck;
    }
    if (recheck.verdict !== 'valid-structure-only') {
      return Object.freeze({
        ...recheck,
        allowAction: false,
        logAsReal: false,
        targetChoice: null,
        gateReason: 'FIXTURE_ONLY_NO_ACTION',
      });
    }

    // 7. Mandatory non-empty matching scene snapshots
    if (
      typeof dispatchedSceneFingerprint !== 'string' ||
      dispatchedSceneFingerprint.trim().length === 0 ||
      typeof currentSceneFingerprint !== 'string' ||
      currentSceneFingerprint.trim().length === 0
    ) {
      return rejectResult('SCENE_SNAPSHOT_REQUIRED');
    }
    if (currentSceneFingerprint !== dispatchedSceneFingerprint) {
      return rejectResult('STALE_SCENE_OR_CHOICES_CHANGED', { sceneChanged: true, choicesChanged: false });
    }

    // 8. Mandatory validated & matching choices snapshots (NO fallback to array subscript!)
    const effDispatchedChoices = dispatchedChoices !== null ? dispatchedChoices : availableChoices;
    const effCurrentChoices = currentChoices !== null ? currentChoices : null;
    if (!Array.isArray(effDispatchedChoices) || !Array.isArray(effCurrentChoices)) {
      return rejectResult('CHOICES_SNAPSHOT_REQUIRED');
    }

    const dispValidated = validateAndNormalizeChoices(effDispatchedChoices);
    if (!dispValidated.ok) {
      return rejectResult(dispValidated.reason);
    }
    const currValidated = validateAndNormalizeChoices(effCurrentChoices);
    if (!currValidated.ok) {
      return rejectResult(currValidated.reason);
    }

    const dispSig = computeChoicesSignature(dispValidated.choices);
    const currSig = computeChoicesSignature(currValidated.choices);
    if (dispSig !== currSig) {
      return rejectResult('STALE_SCENE_OR_CHOICES_CHANGED', { sceneChanged: false, choicesChanged: true });
    }

    // 9. Exact choice resolution (【观望】 never clicks; 【选N】 exact choiceIndex match only!)
    const choiceIndex = recheck.parsed.choiceIndex;
    if (choiceIndex === null) {
      return Object.freeze({
        ...recheck,
        allowAction: false,
        logAsReal: true,
        targetChoice: null,
        gateReason: 'CHOICE_HOLD_NO_CLICK',
      });
    }

    if (
      currValidated.choices.length === 0 ||
      choiceIndex < 1 ||
      choiceIndex > currValidated.choices.length
    ) {
      return rejectResult('CHOICE_OUT_OF_RANGE', {
        choiceIndex,
        availableChoiceCount: currValidated.choices.length,
      });
    }

    const targetChoice = currValidated.choices.find((c) => c.choiceIndex === choiceIndex) || null;
    if (!targetChoice) {
      return rejectResult('CHOICE_OUT_OF_RANGE', {
        choiceIndex,
        availableChoiceCount: currValidated.choices.length,
      });
    }

    const allowAction = autoClick === true;
    return Object.freeze({
      ...recheck,
      allowAction,
      logAsReal: true,
      targetChoice: Object.freeze({ ...targetChoice }),
      gateReason: allowAction ? 'LIVE_APPROVED_ACTION' : 'AUTO_CLICK_DISABLED_BY_DEFAULT',
    });
  }

  // Non-live / synthetic / offline verification path: allowAction & logAsReal are ALWAYS false
  if (ticket && ticket.consumed === true) {
    return rejectResult('REQUEST_ID_REPLAY');
  }

  const recheck = verifyScreen440ReplyObject(verifiedResult.reply, {
    expectedRequestId,
    expectedImageHashPrefix12,
    context,
    replayGuard,
    consumeOnSuccess: false,
    clock,
  });
  if (!recheck.ok) {
    if (ticket) burnReplayAndTicket();
    return recheck;
  }

  if (consumeOnSuccess) {
    if (ticket) ticket.consumed = true;
    if (isValidReplayGuard(replayGuard)) {
      if (!replayGuard.consume(expectedRequestId)) {
        return rejectResult('REQUEST_ID_REPLAY');
      }
    }
  }

  // Optional stale scene check even in non-live mode if caller passed both fingerprints/signatures
  const sceneChanged =
    dispatchedSceneFingerprint != null &&
    currentSceneFingerprint != null &&
    currentSceneFingerprint !== dispatchedSceneFingerprint;
  const choicesChanged =
    dispatchedChoicesSignature != null &&
    currentChoicesSignature != null &&
    currentChoicesSignature !== dispatchedChoicesSignature;
  if (sceneChanged || choicesChanged) {
    return rejectResult('STALE_SCENE_OR_CHOICES_CHANGED', { sceneChanged, choicesChanged });
  }

  return Object.freeze({
    ...recheck,
    allowAction: false,
    logAsReal: false,
    targetChoice: null,
    gateReason:
      recheck.verdict === 'fixture-only'
        ? 'FIXTURE_ONLY_NO_ACTION'
        : 'SYNTHETIC_OR_UNAPPROVED_NO_EXECUTION',
  });
}

/**
 * Final pre-action verification gate invoked immediately before showBubbleFn / safeClickFn / appendLogFn.
 * Re-reads fresh monotonic clock (< effectiveDeadlineMonoMs), re-checks !revoked / permit / activeRequestId,
 * and re-verifies fresh sceneFingerprint & choicesSignature match.
 */
function verifyBeforeFinalAction({
  context,
  expectedRequestId,
  expectedPermitId,
  dispatchedSceneFingerprint,
  currentSceneFingerprint,
  dispatchedChoices,
  currentChoices,
  clock = null,
} = {}) {
  const ctxCheck = validateReplyContext(context, {
    expectedRequestId,
    expectedPermitId,
    requireLiveContextFields: true,
    replayGuard: null, // requestId was already legitimately consumed by consumeVerifiedReply
    clock,
  });
  if (!ctxCheck.ok) {
    return rejectResult(ctxCheck.reason);
  }

  if (
    typeof dispatchedSceneFingerprint !== 'string' ||
    dispatchedSceneFingerprint.trim().length === 0 ||
    typeof currentSceneFingerprint !== 'string' ||
    currentSceneFingerprint.trim().length === 0
  ) {
    return rejectResult('SCENE_SNAPSHOT_REQUIRED');
  }
  if (currentSceneFingerprint !== dispatchedSceneFingerprint) {
    return rejectResult('STALE_SCENE_OR_CHOICES_CHANGED', { sceneChanged: true, choicesChanged: false });
  }

  const dispVal = validateAndNormalizeChoices(dispatchedChoices);
  if (!dispVal.ok) {
    return rejectResult(dispVal.reason);
  }
  const currVal = validateAndNormalizeChoices(currentChoices);
  if (!currVal.ok) {
    return rejectResult(currVal.reason);
  }
  if (computeChoicesSignature(dispVal.choices) !== computeChoicesSignature(currVal.choices)) {
    return rejectResult('STALE_SCENE_OR_CHOICES_CHANGED', { sceneChanged: false, choicesChanged: true });
  }

  return Object.freeze({ ok: true, verdict: 'final-action-cleared' });
}

module.exports = {
  LOWERCASE_UUIDV4_RE,
  HEX12_RE,
  FORBIDDEN_LINE_CHAR_RE,
  EDGE_SPACE_RE,
  CHOICE_PICK_RE,
  EXPECTED_REPLY_KEYS,
  SCREEN440_REPLY_AAD_PREFIX,
  SCREEN440_ERRORS,
  MAX_FORMAL_TEXT_UTF8_BYTES,
  MAX_COMMENT_CODEPOINTS,
  MAX_FIRST_COMMENT_CODEPOINTS,
  MAX_ISSUED_AT_DELTA_MS,
  MAX_QUESTION_PROCESSING_MS,
  MAX_CONTEXT_AGE_MS,
  defaultMonoNowMs,
  readFreshMonoNowMs,
  validateAndNormalizeChoices,
  computeChoicesSignature,
  computeEffectiveDeadlineMonoMs,
  isWellFormedFallback,
  isWellFormedString,
  parseStrictJsonNoDuplicateKeys,
  decodeStrictUtf8JsonBytes,
  createReplayGuard,
  validateReplyContext,
  parseFormalThreeLineText,
  verifyScreen440ReplyObject,
  verifyScreen440ReplyBytes,
  verifyScreen440AuthenticatedEnvelope,
  consumeVerifiedReply,
  verifyBeforeFinalAction,
};
