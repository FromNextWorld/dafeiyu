'use strict';

const FIXED_WIDTH = 512;
const FIXED_HEIGHT = 288;
const MIN_JPEG_BYTES = 4;
const MAX_JPEG_BYTES = 40960; // Hard Screen440 v1 cap: 40,960 bytes
const TARGET_MIN_BYTES = 20480; // 20 KiB target lower guide
const TARGET_MAX_BYTES = 35840; // 35 KiB target upper guide
const MAX_TEXT_ESCAPED_UTF8_BYTES = 4096;
const MAX_INNER_JSON_UTF8_BYTES = 65536;
const MAX_CLOCK_SKEW_MS = 30000;
const MAX_BASE64_CHARS = Math.ceil(MAX_JPEG_BYTES / 3) * 4; // 54,616 chars

const EXPECTED_IMAGE_KEYS = ['data', 'height', 'mediaType', 'width'];
const EXPECTED_INNER_KEYS = ['image', 'issuedAt', 'kind', 'requestId', 'text', 'v'];
const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const LOWERCASE_UUIDV4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LOWERCASE_HEX32_RE = /^[0-9a-f]{32}$/;
const CONTROL_CHAR_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

/**
 * Node 18 compatible strict UTF-16 well-formedness check matching ES2024 String.prototype.isWellFormed():
 * rejects any lone high surrogate (0xD800..0xDBFF) or lone low surrogate (0xDC00..0xDFFF).
 */
function isWellFormedFallback(str) {
  if (typeof str !== 'string') return false;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= str.length) return false;
      const next = str.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      i += 1; // valid surrogate pair
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false; // lone low surrogate
    }
  }
  return true;
}

/**
 * Uses native String.prototype.isWellFormed() on Node 20+/24,
 * falling back to strict lone-surrogate check on Node 18.
 */
function isWellFormedString(str) {
  if (typeof str !== 'string') return false;
  if (typeof str.isWellFormed === 'function') {
    return str.isWellFormed();
  }
  return isWellFormedFallback(str);
}

/**
 * Parse a Screen440 one-time key:
 * - 16-byte Buffer, OR
 * - 32-char lowercase hex string representing 16 bytes.
 * Always returns a fresh 16-byte Buffer.
 */
function parseOneTimeKeyBytes(keyInput) {
  if (Buffer.isBuffer(keyInput)) {
    if (keyInput.length !== 16) {
      throw new Error(`Screen440 one-time key must be 16 bytes (got ${keyInput.length})`);
    }
    return Buffer.from(keyInput);
  }
  if (typeof keyInput === 'string') {
    if (!LOWERCASE_HEX32_RE.test(keyInput)) {
      throw new Error('Screen440 one-time key hex must be exactly 32 lowercase hex characters');
    }
    return Buffer.from(keyInput, 'hex');
  }
  throw new Error('Screen440 one-time key must be a 16-byte Buffer or 32-char lowercase hex string');
}

/**
 * Parse JPEG SOF header from a Buffer.
 * Finalized Screen440 v1 rule:
 * - ONLY 8-bit 3-channel Baseline DCT SOF0 (0xFFC0) is allowed.
 * - Progressive SOF2 (0xFFC2) and other SOF variants are strictly forbidden.
 */
function parseJpegSof(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) {
    throw new Error('Invalid JPEG buffer: length < 4');
  }
  if (buf[0] !== 0xff || buf[1] !== 0xd8) {
    throw new Error('Invalid JPEG buffer: missing SOI marker (0xFFD8)');
  }

  let offset = 2;
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      throw new Error(`Invalid JPEG stream: expected marker prefix 0xFF at offset ${offset}`);
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) {
      break;
    }

    const marker = buf[offset];
    offset += 1;

    // Standalone markers without length field
    if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) {
      if (marker === 0xd9) break; // EOI
      continue;
    }

    // Start of Scan (0xDA): SOF must appear before SOS
    if (marker === 0xda) {
      break;
    }

    if (offset + 2 > buf.length) {
      throw new Error(`Truncated JPEG segment length at offset ${offset}`);
    }
    const segLen = buf.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buf.length) {
      throw new Error(
        `Invalid JPEG segment length ${segLen} for marker 0xFF${marker.toString(16).toUpperCase()}`
      );
    }

    // Explicitly reject progressive JPEG SOF2 (0xFFC2)
    if (marker === 0xc2) {
      throw new Error('Forbidden progressive JPEG SOF2 (0xFFC2): v1 protocol requires baseline SOF0 (0xFFC0) only');
    }

    // Reject other non-baseline SOF markers (C1, C3, C5..C7, C9..CB, CD..CF)
    if (
      marker >= 0xc1 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      throw new Error(
        `Unsupported JPEG SOF marker 0xFF${marker.toString(16).toUpperCase()}: v1 protocol requires baseline SOF0 (0xFFC0) only`
      );
    }

    // Baseline DCT SOF0 (0xFFC0)
    if (marker === 0xc0) {
      if (segLen < 8) {
        throw new Error(`Truncated JPEG SOF0 segment (len=${segLen})`);
      }
      const precision = buf[offset + 2];
      const sofHeight = buf.readUInt16BE(offset + 3);
      const sofWidth = buf.readUInt16BE(offset + 5);
      const components = buf[offset + 7];
      return {
        marker: 'SOF0',
        markerHex: '0xFFC0',
        precision,
        sofWidth,
        sofHeight,
        components,
        byteLength: buf.length,
      };
    }

    offset += segLen;
  }

  throw new Error('JPEG baseline SOF0 (0xFFC0) header not found');
}

/**
 * Strictly validate an image object against the finalized Screen440 v1 protocol:
 * - Exact 4 keys: { mediaType, width, height, data }
 * - mediaType === "image/jpeg"
 * - Fixed resolution 512x288
 * - 8-bit 3-channel baseline JPEG (SOF0 0xFFC0 only, SOF2 forbidden)
 * - Raw JPEG byte length <= 40,960 bytes
 * - Standard padded Base64, no whitespace/newlines, no data: URL prefix, canonical round-trip equal
 */
function validateScreenImage(image) {
  if (!image || typeof image !== 'object' || Array.isArray(image)) {
    throw new Error('image must be a plain object');
  }

  const keys = Object.keys(image).sort();
  if (
    keys.length !== EXPECTED_IMAGE_KEYS.length ||
    keys.some((k, idx) => k !== EXPECTED_IMAGE_KEYS[idx])
  ) {
    throw new Error(
      `image must contain exactly 4 keys (${EXPECTED_IMAGE_KEYS.join(', ')}), got: [${keys.join(', ')}]`
    );
  }

  if (image.mediaType !== 'image/jpeg') {
    throw new Error(`image.mediaType must be "image/jpeg", got "${image.mediaType}"`);
  }

  if (image.width !== FIXED_WIDTH || image.height !== FIXED_HEIGHT) {
    throw new Error(
      `v1 image dimensions must be fixed ${FIXED_WIDTH}x${FIXED_HEIGHT}, got ${image.width}x${image.height}`
    );
  }

  if (typeof image.data !== 'string' || image.data.length === 0) {
    throw new Error('image.data must be a non-empty Base64 string');
  }
  if (/^data:/i.test(image.data)) {
    throw new Error('image.data must not contain a data: URL prefix');
  }
  if (/[\r\n\s]/.test(image.data)) {
    throw new Error('image.data must be single-line standard Base64 with no whitespace or newlines');
  }
  if (image.data.length > MAX_BASE64_CHARS) {
    throw new Error(`image.data exceeds max Base64 length ${MAX_BASE64_CHARS} (got ${image.data.length})`);
  }
  if (image.data.length % 4 !== 0 || !STRICT_BASE64_RE.test(image.data)) {
    throw new Error('image.data is not valid padded standard Base64');
  }

  const buf = Buffer.from(image.data, 'base64');
  if (buf.length < MIN_JPEG_BYTES || buf.length > MAX_JPEG_BYTES) {
    throw new Error(
      `Decoded JPEG byte size must be in [${MIN_JPEG_BYTES}, ${MAX_JPEG_BYTES}], got ${buf.length}`
    );
  }

  if (buf.toString('base64') !== image.data) {
    throw new Error('image.data failed canonical padded Base64 round-trip equality check');
  }

  const sof = parseJpegSof(buf);
  if (sof.precision !== 8) {
    throw new Error(`JPEG must be 8-bit precision (precision=8), got ${sof.precision}`);
  }
  if (sof.components !== 3) {
    throw new Error(`JPEG must be 3-channel (components=3), got ${sof.components}`);
  }
  if (sof.sofWidth !== image.width || sof.sofHeight !== image.height) {
    throw new Error(
      `JPEG ${sof.marker} dimensions (${sof.sofWidth}x${sof.sofHeight}) do not match declared (${image.width}x${image.height})`
    );
  }

  return {
    ok: true,
    mediaType: image.mediaType,
    width: image.width,
    height: image.height,
    sofMarker: sof.marker,
    sofMarkerHex: sof.markerHex,
    precision: sof.precision,
    sofWidth: sof.sofWidth,
    sofHeight: sof.sofHeight,
    channels: sof.components,
    byteLength: buf.length,
    base64Length: image.data.length,
    inTargetRange20to35KiB: buf.length >= TARGET_MIN_BYTES && buf.length <= TARGET_MAX_BYTES,
  };
}

/**
 * Measure JSON-escaped UTF-8 byte length (conservative upper bound matching Screen440 screen.mjs
 * as well as standard JSON.stringify escaping).
 */
function getJsonEscapedUtf8Bytes(str) {
  const s = String(str);
  const stdEscaped = JSON.stringify(s).slice(1, -1);
  const stdBytes = Buffer.byteLength(stdEscaped, 'utf8');
  const screen440Bytes = Buffer.byteLength(
    s.replace(/["\\]/g, 'XX').replace(/[\r\n\t]/g, 'XXXXXX'),
    'utf8'
  );
  return Math.max(stdBytes, screen440Bytes);
}

/**
 * Validate Screen440 prompt text strictly:
 * - well-formed UTF-16/UTF-8 (rejects lone surrogates on Node 18 and Node 24)
 * - non-whitespace
 * - no ASCII control chars (other than \t, \n, \r)
 * - JSON-escaped UTF-8 byte length <= 4,096B
 */
function validateScreenText(text) {
  if (typeof text !== 'string' || !isWellFormedString(text)) {
    throw new Error('v1 inner payload.text must be a well-formed UTF-8 string (no lone surrogates)');
  }
  if (!/[\S]/u.test(text)) {
    throw new Error('v1 inner payload.text must be a non-empty string');
  }
  if (CONTROL_CHAR_RE.test(text)) {
    throw new Error('v1 inner payload.text contains forbidden ASCII control characters');
  }
  const escapedBytes = getJsonEscapedUtf8Bytes(text);
  if (escapedBytes > MAX_TEXT_ESCAPED_UTF8_BYTES) {
    throw new Error(
      `v1 inner payload.text JSON-escaped UTF-8 size (${escapedBytes}B) exceeds limit ${MAX_TEXT_ESCAPED_UTF8_BYTES}B`
    );
  }
  return escapedBytes;
}

/**
 * Validate complete Screen440 v1 inner JSON object (pre-encryption structure):
 * {"v":1,"requestId":"<lowercase UUIDv4>","issuedAt":<unix ms>,"kind":"screen","text":"...","image":{...}}
 */
function validateV1InnerPayload(payload, { checkClockSkew = false, nowMs = Date.now() } = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('v1 inner payload must be a plain object');
  }

  const keys = Object.keys(payload).sort();
  if (
    keys.length !== EXPECTED_INNER_KEYS.length ||
    keys.some((k, idx) => k !== EXPECTED_INNER_KEYS[idx])
  ) {
    throw new Error(
      `v1 inner payload must contain exact keys (${EXPECTED_INNER_KEYS.join(', ')}), got: [${keys.join(', ')}]`
    );
  }

  if (payload.v !== 1) {
    throw new Error(`v1 inner payload.v must be 1, got ${payload.v}`);
  }
  if (typeof payload.requestId !== 'string' || !LOWERCASE_UUIDV4_RE.test(payload.requestId)) {
    throw new Error(
      `v1 inner payload.requestId must be a lowercase UUIDv4, got "${payload.requestId}"`
    );
  }
  if (!Number.isSafeInteger(payload.issuedAt) || payload.issuedAt <= 0) {
    throw new Error(
      `v1 inner payload.issuedAt must be a positive integer Unix ms timestamp, got ${payload.issuedAt}`
    );
  }
  if (checkClockSkew && Math.abs(payload.issuedAt - nowMs) > MAX_CLOCK_SKEW_MS) {
    throw new Error(
      `v1 inner payload.issuedAt skew (${Math.abs(payload.issuedAt - nowMs)}ms) exceeds ${MAX_CLOCK_SKEW_MS}ms`
    );
  }
  if (payload.kind !== 'screen') {
    throw new Error(`v1 inner payload.kind must be "screen", got "${payload.kind}"`);
  }

  const textEscapedUtf8Bytes = validateScreenText(payload.text);
  const imageCheck = validateScreenImage(payload.image);

  const serializedJson = JSON.stringify(payload);
  const innerJsonUtf8Bytes = Buffer.byteLength(serializedJson, 'utf8');
  if (innerJsonUtf8Bytes > MAX_INNER_JSON_UTF8_BYTES) {
    throw new Error(
      `v1 inner JSON UTF-8 size (${innerJsonUtf8Bytes}B) exceeds hard limit ${MAX_INNER_JSON_UTF8_BYTES}B`
    );
  }

  return {
    ok: true,
    v: payload.v,
    requestId: payload.requestId,
    issuedAt: payload.issuedAt,
    kind: payload.kind,
    textEscapedUtf8Bytes,
    innerJsonUtf8Bytes,
    imageCheck,
    serializedJson,
  };
}

module.exports = {
  FIXED_WIDTH,
  FIXED_HEIGHT,
  MIN_JPEG_BYTES,
  MAX_JPEG_BYTES,
  TARGET_MIN_BYTES,
  TARGET_MAX_BYTES,
  MAX_TEXT_ESCAPED_UTF8_BYTES,
  MAX_INNER_JSON_UTF8_BYTES,
  MAX_CLOCK_SKEW_MS,
  MAX_BASE64_CHARS,
  EXPECTED_IMAGE_KEYS,
  EXPECTED_INNER_KEYS,
  LOWERCASE_UUIDV4_RE,
  LOWERCASE_HEX32_RE,
  isWellFormedFallback,
  isWellFormedString,
  parseOneTimeKeyBytes,
  parseJpegSof,
  getJsonEscapedUtf8Bytes,
  validateScreenText,
  validateScreenImage,
  validateV1InnerPayload,
};
