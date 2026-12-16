import {localFile,allowedRequest,initialCatalog} from '../../cottage/static.mjs';
// Local development only. Stored data is never mounted as static content.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { addPublicOwnerReplies, OWNER_REPLIES_DIR } from './lib/owner_replies.mjs';
import { createIslandStore, containsSensitiveOrUrl, sanitizeVisitorId } from './lib/island_store.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = __dirname;
if (!fs.existsSync(localFile(ROOT,'vendor/three-bundle.js')||'')) throw Error('Build the cottage runtime first: npm run build in cottage/');
const PORT = Number(process.env.DAFEIYU_DEMO_PORT || 42603);
const HOST = '127.0.0.1';

const DATA_DIR = path.join(ROOT, '.local');
const STICKER_DB_PATH = path.join(DATA_DIR, 'sticker_db.json');
const SUGGESTIONS_PATH = path.join(DATA_DIR, 'suggestions.json');

const islandStore = createIslandStore({ dataDir: DATA_DIR });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const COMPRESSIBLE_EXTS = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.svg', '.glb', '.gltf', '.bin',
]);
const COMPRESS_CACHE_MAX_FILE_BYTES = 4 * 1024 * 1024;
const COMPRESS_CACHE_MAX_ENTRIES = 48;
const compressCache = new Map();

function getCompressedStatic(filePath, stat, encoding) {
  const key = `${filePath}|${stat.size}|${Math.trunc(stat.mtimeMs)}|${encoding}`;
  const cached = compressCache.get(key);
  if (cached) return cached;
  const raw = fs.readFileSync(filePath);
  const compressed = encoding === 'br'
    ? zlib.brotliCompressSync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      })
    : zlib.gzipSync(raw, { level: 6 });
  if (compressCache.size >= COMPRESS_CACHE_MAX_ENTRIES) {
    const oldestKey = compressCache.keys().next().value;
    if (oldestKey) compressCache.delete(oldestKey);
  }
  compressCache.set(key, compressed);
  return compressed;
}

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const ROLE_DEFAULTS = {
  whale: { label: '🐳 大肥鱼', defaultAuthor: '路过的大肥鱼' },
  human: { label: '👤 人类', defaultAuthor: '路过的人类' },
  ai: { label: '🤖 其他 AI', defaultAuthor: '串门的 AI' },
};

function normalizeLikedIds(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const x of raw) {
    const v = sanitizeVisitorId(x);
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out.slice(-5000);
}

function normalizeSuggestionStored(item) {
  const role = ROLE_DEFAULTS[item && item.role] ? item.role : 'whale';
  const rawAuthor = String((item && item.author) || '').trim().slice(0, 16);
  const author = rawAuthor || ROLE_DEFAULTS[role].defaultAuthor;
  const likedVisitorIds = normalizeLikedIds(item && item.likedVisitorIds);
  const likes = likedVisitorIds.length > 0 ? likedVisitorIds.length : Math.max(0, Number(item && item.likes) || 0);
  const out = {
    id: (item && item.id) || ('sg_' + crypto.randomBytes(3).toString('hex')),
    category: String((item && item.category) || '💬 其他').trim().slice(0, 28) || '💬 其他',
    content: String((item && item.content) || '').trim(),
    role,
    author,
    likes,
    likedVisitorIds,
    createdAt: (item && item.createdAt) || new Date().toISOString(),
  };
  if (typeof item?.ownerReply === 'string') out.ownerReply = item.ownerReply;
  if (item && item.clientMeta && typeof item.clientMeta === 'object') {
    out.clientMeta = item.clientMeta;
  }
  return out;
}

function toPublicSuggestion(item, viewerId = '') {
  const s = normalizeSuggestionStored(item);
  const vid = sanitizeVisitorId(viewerId);
  return {
    id: s.id,
    category: s.category,
    content: s.content,
    ...(s.ownerReply && { ownerReply: s.ownerReply }),
    role: s.role,
    author: s.author,
    likes: s.likes,
    likedByMe: Boolean(vid && s.likedVisitorIds.includes(vid)),
    createdAt: s.createdAt,
  };
}

let writeChain = Promise.resolve();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJsonOrInit(filePath, fallbackObj) {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallbackObj, null, 2), 'utf-8');
    return structuredClone(fallbackObj);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function persistJson(filePath, obj) {
  const payload = JSON.stringify(obj, null, 2);
  writeChain = writeChain.then(async () => {
    const tmp = filePath + '.tmp';
    await fsp.writeFile(tmp, payload, 'utf-8');
    await fsp.rename(tmp, filePath);
  }).catch((err) => {
    console.error('[persist] error:', filePath, err);
  });
  return writeChain;
}

const stickerDb = readJsonOrInit(STICKER_DB_PATH, initialCatalog());
const rawSuggestions = readJsonOrInit(SUGGESTIONS_PATH, { items: [] });
const suggestionsDb = Array.isArray(rawSuggestions)
  ? { items: rawSuggestions }
  : { items: Array.isArray(rawSuggestions && rawSuggestions.items) ? rawSuggestions.items : [] };
suggestionsDb.items = suggestionsDb.items.map(normalizeSuggestionStored);

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf-8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': CSP_HEADER,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('请求内容过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('JSON 格式无效'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// Minimal CRC32 + STORE-method ZIP builder (zero dependencies) for 4-sticker pack download
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf-8');
    const data = e.data;
    const crc = crc32(data);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lh, nameBuf, data);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function sanitizeFileName(name, fallback = 'dafeiyu_sticker') {
  const cleaned = String(name || fallback).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return cleaned || fallback;
}

function safeResolveStatic(urlPathname) {
  const decoded = decodeURIComponent(urlPathname);
  let rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  if (/^\d{3}$/.test(rel)) {
    rel = 'index.html';
  }
  return localFile(ROOT,rel);
}

async function handleIslandApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  // Serve house uploads safely
  const uploadMatch = pathname.match(/^\/api\/island\/uploads\/([^/]+)\/([^/]+)$/);
  if (req.method === 'GET' && uploadMatch) {
    const filePath = islandStore.resolveUploadPath(
      decodeURIComponent(uploadMatch[1]),
      decodeURIComponent(uploadMatch[2]),
    );
    if (!filePath || !fs.existsSync(filePath)) {
      return sendJson(res, 404, { ok: false, error: '上传资源不存在' });
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': CSP_HEADER,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/island/overview') {
    const limitParam = urlObj.searchParams.get('limit');
    const payload = islandStore.getOverviewPayload({ limit: limitParam || 500 });
    const stage3dDir = path.join(ROOT, 'assets', 'island');
    payload.stage3dReady = (
      fs.existsSync(path.join(stage3dDir, 'island_3d_color.webp'))
      && fs.existsSync(path.join(stage3dDir, 'island_3d_depth.webp'))
      && fs.existsSync(path.join(stage3dDir, 'island_3d_normal.webp'))
    );
    return sendJson(res, 200, payload);
  }

  if (req.method === 'POST' && pathname === '/api/island/claim') {
    const body = await readJsonBody(req);
    const out = await islandStore.claimHouse(body, req);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/island/login') {
    const body = await readJsonBody(req);
    const out = await islandStore.loginHouse(body);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'GET' && pathname === '/api/island/me') {
    const out = islandStore.getMe(req);
    return sendJson(res, out.status, out.payload);
  }

  // Mayor Admin APIs
  if (req.method === 'GET' && pathname === '/api/island/mayor/dashboard') {
    const out = islandStore.getMayorDashboard(req);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/island/mayor/moderation-mode') {
    const body = await readJsonBody(req);
    const out = await islandStore.mayorSetModerationMode(body, req);
    return sendJson(res, out.status, out.payload);
  }

  const mayorHouseMatch = pathname.match(/^\/api\/island\/mayor\/houses\/([^/]+)\/(deliver-glb|reset-standard|reset-pin|toggle-hidden|approve|reject)$/);
  if (req.method === 'POST' && mayorHouseMatch) {
    const rawId = decodeURIComponent(mayorHouseMatch[1]);
    const action = mayorHouseMatch[2];
    const maxBytes = action === 'deliver-glb' ? 15 * 1024 * 1024 : 64 * 1024;
    const body = await readJsonBody(req, maxBytes);
    let out;
    if (action === 'deliver-glb') out = await islandStore.mayorDeliverGlb(rawId, body, req);
    else if (action === 'reset-standard') out = await islandStore.mayorResetStandard(rawId, req);
    else if (action === 'reset-pin') out = await islandStore.mayorResetPin(rawId, body, req);
    else if (action === 'toggle-hidden') out = await islandStore.mayorToggleHidden(rawId, req);
    else if (action === 'approve') out = await islandStore.mayorModerationDecision(rawId, true, req);
    else out = await islandStore.mayorModerationDecision(rawId, false, req);
    return sendJson(res, out.status, out.payload);
  }

  // Per-house routes
  const houseDetailMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)$/);
  if (req.method === 'GET' && houseDetailMatch) {
    const out = islandStore.getHouseDetail(decodeURIComponent(houseDetailMatch[1]), req);
    return sendJson(res, out.status, out.payload);
  }

  const decorateMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/decorate$/);
  if (req.method === 'POST' && decorateMatch) {
    const body = await readJsonBody(req, 12 * 1024 * 1024);
    const out = await islandStore.decorateHouse(decodeURIComponent(decorateMatch[1]), body, req);
    return sendJson(res, out.status, out.payload);
  }

  const wishMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/wish3d$/);
  if (req.method === 'POST' && wishMatch) {
    const body = await readJsonBody(req, 4 * 1024 * 1024);
    const out = await islandStore.submitWish3d(decodeURIComponent(wishMatch[1]), body, req);
    return sendJson(res, out.status, out.payload);
  }

  const statsMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/stats(?:\/(visit|rice|game))?$/);
  if (statsMatch) {
    const rawId = decodeURIComponent(statsMatch[1]);
    const sub = statsMatch[2];
    if (req.method === 'GET' && !sub) {
      const out = await islandStore.recordHouseStats(rawId, 'read', {});
      return sendJson(res, out.status, out.payload);
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const out = await islandStore.recordHouseStats(rawId, sub || body.action || 'read', body);
      return sendJson(res, out.status, out.payload);
    }
  }

  const gbMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/guestbook(?:\/(like))?$/);
  if (gbMatch) {
    const rawId = decodeURIComponent(gbMatch[1]);
    const sub = gbMatch[2];
    if (req.method === 'GET' && !sub) {
      const out = await islandStore.getHouseGuestbook(
        rawId,
        urlObj.searchParams.get('role'),
        urlObj.searchParams.get('visitorId'),
      );
      return sendJson(res, out.status, out.payload);
    }
    if (req.method === 'POST' && !sub) {
      const body = await readJsonBody(req);
      const out = await islandStore.postHouseGuestbook(rawId, body);
      return sendJson(res, out.status, out.payload);
    }
    if (req.method === 'POST' && sub === 'like') {
      const body = await readJsonBody(req);
      const out = await islandStore.likeHouseGuestbook(rawId, body);
      return sendJson(res, out.status, out.payload);
    }
  }

  const mailRootMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/mailbox$/);
  if (mailRootMatch) {
    const rawId = decodeURIComponent(mailRootMatch[1]);
    if (req.method === 'GET') {
      const out = islandStore.getHouseMailbox(rawId, req);
      return sendJson(res, out.status, out.payload);
    }
    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const out = await islandStore.sendHouseMail(rawId, body, req);
      return sendJson(res, out.status, out.payload);
    }
  }

  const mailReadMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/mailbox\/read$/);
  if (req.method === 'POST' && mailReadMatch) {
    const out = await islandStore.markMailboxRead(decodeURIComponent(mailReadMatch[1]), req);
    return sendJson(res, out.status, out.payload);
  }

  const mailActionMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/mailbox\/([^/]+)\/(toggle-visibility|delete|reply)$/);
  if (req.method === 'POST' && mailActionMatch) {
    const rawId = decodeURIComponent(mailActionMatch[1]);
    const mailId = decodeURIComponent(mailActionMatch[2]);
    const action = mailActionMatch[3];
    let out;
    if (action === 'toggle-visibility') out = await islandStore.toggleMailVisibility(rawId, mailId, req);
    else if (action === 'delete') out = await islandStore.deleteMail(rawId, mailId, req);
    else {
      const body = await readJsonBody(req);
      out = await islandStore.replyToMail(rawId, mailId, body, req);
    }
    return sendJson(res, out.status, out.payload);
  }

  const mailDeleteMatch = pathname.match(/^\/api\/island\/houses\/([^/]+)\/mailbox\/([^/]+)$/);
  if (req.method === 'DELETE' && mailDeleteMatch) {
    const out = await islandStore.deleteMail(
      decodeURIComponent(mailDeleteMatch[1]),
      decodeURIComponent(mailDeleteMatch[2]),
      req,
    );
    return sendJson(res, out.status, out.payload);
  }

  return false;
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (pathname.startsWith('/api/island/')) {
    const handled = await handleIslandApi(req, res, urlObj);
    if (handled !== false) return;
  }

  // Health endpoint (0 AI, 0 paid API)
  if (req.method === 'GET' && (pathname === '/api/stickers/health' || pathname === '/api/room/health')) {
    const s1 = (await islandStore.recordHouseStats('001', 'read', {})).payload;
    return sendJson(res, 200, {
      ok: true,
      port: PORT,
      edition: 'dafeiyu_island_v1_zero_ai',
      apiSpendUsd: 0.0,
      packsCount: (stickerDb.packs || []).filter((p) => p.isPreset !== false).length,
      uniqueVisitors: s1.uniqueVisitors,
      visits: s1.visits,
      riceBowls: s1.riceBowls,
      gamePlays: { ...s1.gamePlays },
    });
  }

  // Legacy-compatible #001 Room Stats
  if (req.method === 'GET' && pathname === '/api/room/stats') {
    const out = await islandStore.recordHouseStats('001', 'read', {});
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/visit') {
    const body = await readJsonBody(req);
    const out = await islandStore.recordHouseStats('001', 'visit', body);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/rice') {
    const body = await readJsonBody(req);
    const out = await islandStore.recordHouseStats('001', 'rice', body);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/game') {
    const body = await readJsonBody(req);
    const out = await islandStore.recordHouseStats('001', 'game', body);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && (pathname === '/api/room/stats' || pathname === '/api/room/visit' || pathname === '/api/room/feed')) {
    const body = await readJsonBody(req);
    let action = body.action;
    if (pathname === '/api/room/visit') action = 'visit';
    if (pathname === '/api/room/feed') action = 'feed';
    if (action === 'feed') action = 'rice';
    const out = await islandStore.recordHouseStats('001', action, body);
    return sendJson(res, out.status, out.payload);
  }

  // Legacy-compatible #001 Guestbook (with ownerReply merge)
  if (req.method === 'GET' && pathname === '/api/room/guestbook') {
    const out = await islandStore.getHouseGuestbook(
      '001',
      urlObj.searchParams.get('role'),
      urlObj.searchParams.get('visitorId'),
    );
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/room/guestbook') {
    const body = await readJsonBody(req);
    const out = await islandStore.postHouseGuestbook('001', body);
    return sendJson(res, out.status, out.payload);
  }

  if (req.method === 'POST' && pathname === '/api/room/guestbook/like') {
    const body = await readJsonBody(req);
    const out = await islandStore.likeHouseGuestbook('001', body);
    return sendJson(res, out.status, out.payload);
  }

  // Public Wish / Suggestion Upvote Board (sanitized: NEVER exposes clientMeta or likedVisitorIds)
  if (req.method === 'GET' && pathname === '/api/room/suggestions') {
    const viewerId = sanitizeVisitorId(urlObj.searchParams.get('visitorId'));
    const items = (suggestionsDb.items || []).slice(0, 200).map((it) => toPublicSuggestion(it, viewerId));
    const suggestions = await addPublicOwnerReplies(DATA_DIR, 'suggestions', items);
    return sendJson(res, 200, {
      ok: true,
      suggestions,
    });
  }

  if (req.method === 'POST' && pathname === '/api/room/suggestions') {
    const body = await readJsonBody(req);
    const category = String(body.category || '💬 其他').trim().slice(0, 28) || '💬 其他';
    const content = String(body.content || '').trim();
    const role = ROLE_DEFAULTS[body.role] ? body.role : 'whale';
    const rawAuthor = String(body.author || '').trim().slice(0, 16);
    const author = rawAuthor || ROLE_DEFAULTS[role].defaultAuthor;
    const viewerId = sanitizeVisitorId(body.visitorId);

    if (content.length < 3 || content.length > 240) {
      return sendJson(res, 400, { ok: false, error: '许愿或建议内容请保持在 3 ~ 240 字之间哦～' });
    }
    if (containsSensitiveOrUrl(content) || containsSensitiveOrUrl(author)) {
      return sendJson(res, 400, { ok: false, error: '内容包含不适宜词汇或链接，请调整后再发布～' });
    }

    const rawMeta = body.clientMeta && typeof body.clientMeta === 'object' ? body.clientMeta : null;
    const clientMeta = rawMeta ? {
      isMobile: Boolean(rawMeta.isMobile),
      viewportW: Number(rawMeta.viewportW) || 0,
      viewportH: Number(rawMeta.viewportH) || 0,
    } : undefined;

    const item = {
      id: 'sg_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      category,
      content,
      role,
      author,
      likes: 0,
      likedVisitorIds: [],
      ...(clientMeta ? { clientMeta } : {}),
      createdAt: new Date().toISOString(),
    };
    suggestionsDb.items = [item, ...(suggestionsDb.items || [])].slice(0, 500);
    await persistJson(SUGGESTIONS_PATH, suggestionsDb);
    return sendJson(res, 200, {
      ok: true,
      id: item.id,
      suggestion: toPublicSuggestion(item, viewerId),
      message: '已发到公开许愿榜！大家都能看见并点赞啦～',
    });
  }

  if (req.method === 'POST' && pathname === '/api/room/suggestions/like') {
    const body = await readJsonBody(req);
    const id = String(body.id || '').trim();
    const vid = sanitizeVisitorId(body.visitorId, 'anon_default');
    const item = (suggestionsDb.items || []).find((it) => it.id === id);
    if (!item) {
      return sendJson(res, 404, { ok: false, error: '未找到该条许愿/建议' });
    }
    item.likedVisitorIds = normalizeLikedIds(item.likedVisitorIds);
    const idx = item.likedVisitorIds.indexOf(vid);
    let likedByMe;
    if (idx === -1) {
      item.likedVisitorIds.push(vid);
      likedByMe = true;
    } else {
      item.likedVisitorIds.splice(idx, 1);
      likedByMe = false;
    }
    item.likes = item.likedVisitorIds.length;
    await persistJson(SUGGESTIONS_PATH, suggestionsDb);
    return sendJson(res, 200, {
      ok: true,
      id: item.id,
      likes: item.likes,
      likedByMe,
    });
  }

  // Pure Free Sticker Gallery
  if (req.method === 'GET' && pathname === '/api/stickers/plaza') {
    const category = urlObj.searchParams.get('category') || '全部';
    const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();

    const presetPacks = (stickerDb.packs || []).filter((p) => p.isPreset !== false && p.visibility === 'public');
    const categoriesSet = new Set(['全部', '干饭日常', '摸鱼打工', '可爱撒娇', '生气吐槽', '手书贴纸']);
    for (const p of presetPacks) {
      if (p.category) categoriesSet.add(p.category);
    }

    const filtered = presetPacks.filter((p) => {
      if (category && category !== '全部' && p.category !== category) return false;
      if (q) {
        const hay = [p.title, p.author, p.category, ...p.stickers.map((s) => s.label)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (b.downloads || 0) - (a.downloads || 0));

    return sendJson(res, 200, {
      ok: true,
      categories: Array.from(categoriesSet),
      packs: filtered,
      totalDownloads: presetPacks.reduce((acc, p) => acc + (p.downloads || 0), 0),
    });
  }

  const hitSingleMatch = pathname.match(/^\/api\/stickers\/hit\/([^/]+)$/);
  if (req.method === 'POST' && hitSingleMatch) {
    const stickerId = decodeURIComponent(hitSingleMatch[1]);
    let foundPack = null;
    let foundSticker = null;
    for (const p of stickerDb.packs || []) {
      const s = (p.stickers || []).find((x) => x.id === stickerId);
      if (s) {
        foundPack = p;
        foundSticker = s;
        break;
      }
    }
    if (!foundSticker) return sendJson(res, 404, { ok: false, error: '贴纸不存在' });

    foundSticker.downloads = (foundSticker.downloads || 0) + 1;
    foundPack.downloads = (foundPack.downloads || 0) + 1;
    await persistJson(STICKER_DB_PATH, stickerDb);

    return sendJson(res, 200, {
      ok: true,
      id: foundSticker.id,
      packId: foundPack.id,
      stickerDownloads: foundSticker.downloads,
      packDownloads: foundPack.downloads,
    });
  }

  const dlSingleMatch = pathname.match(/^\/api\/stickers\/download\/([^/]+)$/);
  if (req.method === 'GET' && dlSingleMatch) {
    const stickerId = decodeURIComponent(dlSingleMatch[1]);
    let foundPack = null;
    let foundSticker = null;
    for (const p of stickerDb.packs || []) {
      const s = (p.stickers || []).find((x) => x.id === stickerId);
      if (s) {
        foundPack = p;
        foundSticker = s;
        break;
      }
    }
    if (!foundSticker) return sendJson(res, 404, { ok: false, error: '贴纸不存在' });

    const absFile = localFile(ROOT, foundSticker.filePath);
    if (!absFile || !fs.existsSync(absFile)) {
      return sendJson(res, 404, { ok: false, error: '贴纸文件缺失' });
    }

    foundSticker.downloads = (foundSticker.downloads || 0) + 1;
    foundPack.downloads = (foundPack.downloads || 0) + 1;
    await persistJson(STICKER_DB_PATH, stickerDb);

    const buf = await fsp.readFile(absFile);
    const fname = sanitizeFileName(`大肥鱼_${foundSticker.label}`) + '.png';
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': buf.length,
      'Content-Disposition': `attachment; filename="dafeiyu_${foundSticker.id}.png"; filename*=UTF-8''${encodeURIComponent(fname)}`,
      'X-Sticker-Downloads': String(foundSticker.downloads),
      'X-Pack-Downloads': String(foundPack.downloads),
      'Cache-Control': 'no-store',
    });
    return res.end(buf);
  }

  const dlPackMatch = pathname.match(/^\/api\/stickers\/download-pack\/([^/]+)$/);
  if (req.method === 'GET' && dlPackMatch) {
    const packId = decodeURIComponent(dlPackMatch[1]);
    const foundPack = (stickerDb.packs || []).find((p) => p.id === packId);
    if (!foundPack) return sendJson(res, 404, { ok: false, error: '套图不存在' });

    const entries = [];
    for (let i = 0; i < foundPack.stickers.length; i++) {
      const s = foundPack.stickers[i];
      const absFile = localFile(ROOT, s.filePath);
      if (absFile && fs.existsSync(absFile)) {
        const data = await fsp.readFile(absFile);
        const entryName = `${String(i + 1).padStart(2, '0')}_${sanitizeFileName(s.label)}.png`;
        entries.push({ name: entryName, data });
        s.downloads = (s.downloads || 0) + 1;
      }
    }
    if (!entries.length) return sendJson(res, 404, { ok: false, error: '套图文件为空' });

    foundPack.downloads = (foundPack.downloads || 0) + 1;
    await persistJson(STICKER_DB_PATH, stickerDb);

    const zipBuf = buildZipBuffer(entries);
    const zipName = sanitizeFileName(`大肥鱼表情包_${foundPack.title}_${entries.length}张透明白边`) + '.zip';
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Length': zipBuf.length,
      'Content-Disposition': `attachment; filename="dafeiyu_${foundPack.id}.zip"; filename*=UTF-8''${encodeURIComponent(zipName)}`,
      'X-Pack-Downloads': String(foundPack.downloads),
      'Cache-Control': 'no-store',
    });
    return res.end(zipBuf);
  }

  return sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
}

const server = http.createServer(async (req, res) => {
  if (!allowedRequest(req,res,server.address().port))return;
  try {
    const urlObj = new URL(req.url, `http://${HOST}:${PORT}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    // Direct 3-digit house URL support: /002/ -> relative ../?house=002, /002 -> index.html
    const slashDoor = urlObj.pathname.match(/^\/(\d{3})\/$/);
    if (slashDoor) {
      res.writeHead(302, {
        Location: `../?house=${slashDoor[1]}`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    const filePath = safeResolveStatic(urlObj.pathname);
    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const reqPath = urlObj.pathname || '/';
    const isStaticAsset = /^\/(assets|vendor|js|css)\//.test(reqPath);
    const hasVersionQuery = Boolean(urlObj.searchParams.get('v'));
    const cacheControl = isStaticAsset
      ? (hasVersionQuery ? 'public, max-age=31536000, immutable' : 'public, max-age=86400')
      : 'no-store, no-cache, must-revalidate';

    const ae = String(req.headers['accept-encoding'] || '');
    const canCompress = COMPRESSIBLE_EXTS.has(ext) && stat.size >= 1024 && stat.size <= COMPRESS_CACHE_MAX_FILE_BYTES;
    const encoding = canCompress
      ? (/\bbr\b/i.test(ae) ? 'br' : (/\bgzip\b/i.test(ae) ? 'gzip' : ''))
      : '';
    const etag = `"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}${encoding ? '-' + encoding : ''}"`;

    if (isStaticAsset) {
      const inm = req.headers['if-none-match'];
      if (inm) {
        const candidates = String(inm).split(',').map((s) => s.trim().replace(/^W\//, ''));
        if (candidates.includes(etag) || candidates.includes('*')) {
          const h304 = {
            'ETag': etag,
            'Cache-Control': cacheControl,
            'Content-Security-Policy': CSP_HEADER,
            'X-Content-Type-Options': 'nosniff',
          };
          if (canCompress) h304['Vary'] = 'Accept-Encoding';
          res.writeHead(304, h304);
          res.end();
          return;
        }
      }
    }

    if (encoding) {
      const payload = getCompressedStatic(filePath, stat, encoding);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Encoding': encoding,
        'Content-Length': payload.length,
        'Vary': 'Accept-Encoding',
        'ETag': etag,
        'Cache-Control': cacheControl,
        'Content-Security-Policy': CSP_HEADER,
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(payload);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'ETag': etag,
      'Cache-Control': cacheControl,
      'Content-Security-Policy': CSP_HEADER,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('[server] request error:', err);
    const status = err.statusCode || 500;
    if (!res.headersSent) {
      sendJson(res, status, { ok: false, error: err.message || 'Internal Server Error' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log("Local demo http://127.0.0.1:"+server.address().port+"/");
});
