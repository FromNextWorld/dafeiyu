import {localFile,allowedRequest,initialCatalog} from '../../cottage/static.mjs';
// Local development only. Stored data is never mounted as static content.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createFishbowlStore } from './lib/fishbowl_store.mjs';
import { createRiceChallengeStore } from './lib/rice_challenge_store.mjs';
import { createHoloTrophyStore } from './lib/holo_trophy_store.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = __dirname;
if (!fs.existsSync(localFile(ROOT,'vendor/three-bundle.js')||'')) throw Error('Build the cottage runtime first: npm run build in cottage/');
const PORT = Number(process.env.DAFEIYU_DEMO_PORT || 42602);
const HOST = '127.0.0.1';

const DATA_DIR = path.join(ROOT, '.local');
const STICKER_DB_PATH = path.join(DATA_DIR, 'sticker_db.json');
const STATS_PATH = path.join(DATA_DIR, 'room_stats.json');
const GUESTBOOK_PATH = path.join(DATA_DIR, 'guestbook.json');
const SUGGESTIONS_PATH = path.join(DATA_DIR, 'suggestions.json');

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

const BAD_WORDS = [
  '傻逼', '操你', '妈的', '滚蛋', '去死', '草泥马', '法轮', '赌博', '色情', '博彩',
  '办证', '加微', 'vx:', 'v信', '代刷', '外挂', '裸聊', '约炮', '兼职刷单',
];

const ROLE_DEFAULTS = {
  whale: { label: '🐳 大肥鱼', defaultAuthor: '路过的大肥鱼' },
  human: { label: '👤 人类', defaultAuthor: '路过的人类' },
  ai: { label: '🤖 其他 AI', defaultAuthor: '串门的 AI' },
};

function inferRoleFromLegacy(note) {
  if (note.role && ROLE_DEFAULTS[note.role]) return note.role;
  const text = `${note.author || note.nickname || ''} ${note.message || ''}`.toLowerCase();
  if (/\bai\b|agent|claude|codex|gemini|bot|机器人|串门的 ai/i.test(text)) return 'ai';
  if (/大肥鱼|小肥鱼|蓝鲸|干饭人|本鱼/.test(text)) return 'whale';
  return 'human';
}

function sanitizeVisitorId(raw, fallback = '') {
  const cleaned = String(raw || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return cleaned || fallback;
}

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

function normalizeGuestbookNote(note, viewerId = '') {
  const role = inferRoleFromLegacy(note);
  const author = String(note.author || note.nickname || ROLE_DEFAULTS[role].defaultAuthor).trim().slice(0, 16) || ROLE_DEFAULTS[role].defaultAuthor;
  const likedIds = normalizeLikedIds(note.likedVisitorIds);
  const likes = Math.max(likedIds.length, Number(note.likes) || 0);
  const vid = sanitizeVisitorId(viewerId);
  return {
    id: note.id || ('gb_' + crypto.randomBytes(3).toString('hex')),
    role,
    author,
    nickname: author,
    message: String(note.message || ''),
    ...(typeof note.ownerReply === 'string' && { ownerReply: note.ownerReply }),
    color: note.color || 'cream',
    likes,
    likedByMe: Boolean(vid && likedIds.includes(vid)),
    createdAt: note.createdAt || new Date().toISOString(),
  };
}

const DEFAULT_SEED_SUGGESTIONS = [];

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
  // This field is read only from the local store. Public writes whitelist visitor fields.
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

const DEFAULT_GUESTBOOK = [];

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

const MAX_VISITOR_IDS = 10000;

function normalizeRoomStats(raw) {
  const visits = Math.max(0, Number(raw && raw.visits != null ? raw.visits : 0) || 0);
  const riceBowls = Math.max(0, Number(raw && raw.riceBowls != null ? raw.riceBowls : 0) || 0);
  const visitorIds = Array.isArray(raw && raw.visitorIds)
    ? raw.visitorIds.filter((s) => typeof s === 'string' && s.length >= 4 && s.length <= 64).slice(-MAX_VISITOR_IDS)
    : [];
  const uniqueVisitors = Math.max(0, Number(raw && raw.uniqueVisitors != null ? raw.uniqueVisitors : 0) || 0, visitorIds.length);
  const gp = (raw && raw.gamePlays) || {};
  return {
    uniqueVisitors,
    visitorIds,
    visits,
    riceBowls,
    gamePlays: {
      gomoku: Math.max(0, Number(gp.gomoku ?? 0) || 0),
      hockey: Math.max(0, Number(gp.hockey ?? 0) || 0),
    },
    updatedAt: (raw && raw.updatedAt) || new Date().toISOString(),
  };
}

const stickerDb = readJsonOrInit(STICKER_DB_PATH, initialCatalog());
const roomStats = normalizeRoomStats(readJsonOrInit(STATS_PATH, {
  uniqueVisitors: 0,
  visitorIds: [],
  visits: 0,
  riceBowls: 0,
  gamePlays: { gomoku: 0, hockey: 0 },
  updatedAt: new Date().toISOString(),
}));
const visitorIdSet = new Set(roomStats.visitorIds);

function publicStatsPayload() {
  return {
    ok: true,
    uniqueVisitors: roomStats.uniqueVisitors,
    visits: roomStats.visits,
    riceBowls: roomStats.riceBowls,
    gamePlays: {
      gomoku: roomStats.gamePlays.gomoku,
      hockey: roomStats.gamePlays.hockey,
    },
    updatedAt: roomStats.updatedAt,
  };
}

function recordVisitorVisit(rawVisitorId) {
  roomStats.visits = (roomStats.visits || 0) + 1;
  const vid = String(rawVisitorId || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (vid.length >= 4 && !visitorIdSet.has(vid)) {
    roomStats.uniqueVisitors = (roomStats.uniqueVisitors || 0) + 1;
    visitorIdSet.add(vid);
    roomStats.visitorIds.push(vid);
    while (roomStats.visitorIds.length > MAX_VISITOR_IDS) {
      const oldest = roomStats.visitorIds.shift();
      if (oldest) visitorIdSet.delete(oldest);
    }
  }
}

const rawGuestbook = readJsonOrInit(GUESTBOOK_PATH, { notes: [] });
const guestbookDb = Array.isArray(rawGuestbook)
  ? { notes: rawGuestbook }
  : { notes: Array.isArray(rawGuestbook && rawGuestbook.notes) ? rawGuestbook.notes : [] };
const rawSuggestions = readJsonOrInit(SUGGESTIONS_PATH, { items: [] });
const suggestionsDb = Array.isArray(rawSuggestions)
  ? { items: rawSuggestions }
  : { items: Array.isArray(rawSuggestions && rawSuggestions.items) ? rawSuggestions.items : [] };
suggestionsDb.items = suggestionsDb.items.map(normalizeSuggestionStored);

function containsSensitiveOrUrl(text) {
  const low = String(text || '').toLowerCase();
  if (/https?:\/\/|www\.|\.com|\.cn|\.top|\.xyz/i.test(low)) return true;
  return BAD_WORDS.some((w) => low.includes(w));
}

const fishbowl = createFishbowlStore({
  dataDir: DATA_DIR,
  heartbeatTtlMs: undefined,
  containsSensitiveOrUrl,
  onSyncOwnerReply: async (sourceRef, replyText) => {
    if (!sourceRef || !replyText) return;
    if (sourceRef.type === 'guestbook') {
      const target = (guestbookDb.notes || []).find((n) => n.id === sourceRef.id);
      if (target) {
        target.ownerReply = replyText;
        await persistJson(GUESTBOOK_PATH, guestbookDb);
      }
    } else if (sourceRef.type === 'suggestion') {
      const target = (suggestionsDb.items || []).find((s) => s.id === sourceRef.id);
      if (target) {
        target.ownerReply = replyText;
        await persistJson(SUGGESTIONS_PATH, suggestionsDb);
      }
    }
  },
});

const riceChallenge = createRiceChallengeStore({
  dataDir: DATA_DIR,
  verifyDeviceBearer: fishbowl.verifyDeviceBearer,
});

const holoTrophies = createHoloTrophyStore({
  dataDir: DATA_DIR,
  fishbowl,
});

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf-8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': CSP_HEADER,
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

function readRawBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('请求体超出体积限制'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function isForbiddenStaticPath(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname || '/');
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return false;
  const segs = normalized.split('/').filter(Boolean);
  if (!segs.length) return false;
  if (segs.some((s) => s === '..' || s.startsWith('.'))) return true;
  if (['data', 'lib', 'tools', 'deploy', 'server.mjs', 'serve.py'].includes(segs[0])) return true;
  const full = path.resolve(ROOT, normalized);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return true;
  return false;
}

function safeResolveStatic(urlPathname) {
  const decoded = decodeURIComponent(urlPathname);
  let rel;
  if (decoded === '/') rel = 'index.html';
  else if (decoded === '/rice-vote' || decoded === '/rice-vote/') rel = 'rice-vote.html';
  else if (decoded === '/rice-stage' || decoded === '/rice-stage/') rel = 'rice-stage.html';
  else if (decoded === '/live2d-rig' || decoded === '/live2d-rig/') rel = 'live2d-rig/index.html';
  else rel = decoded.replace(/^\/+/, '');
  return localFile(ROOT,rel);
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

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  // Health endpoint (0 AI, 0 paid API)
  if (req.method === 'GET' && (pathname === '/api/stickers/health' || pathname === '/api/room/health')) {
    return sendJson(res, 200, {
      ok: true,
      port: PORT,
      edition: 'standalone_zero_ai_free',
      apiSpendUsd: 0.0,
      packsCount: (stickerDb.packs || []).filter((p) => p.isPreset !== false).length,
      uniqueVisitors: roomStats.uniqueVisitors,
      visits: roomStats.visits,
      riceBowls: roomStats.riceBowls,
      gamePlays: { ...roomStats.gamePlays },
    });
  }

  // Room Stats (Unique Visitors + Visits + Rice Bowls + Per-Game Plays)
  if (req.method === 'GET' && pathname === '/api/room/stats') {
    return sendJson(res, 200, publicStatsPayload());
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/visit') {
    const body = await readJsonBody(req);
    recordVisitorVisit(body.visitorId);
    roomStats.updatedAt = new Date().toISOString();
    await persistJson(STATS_PATH, roomStats);
    await fishbowl.recordActorVisit({ visitorId: body.visitorId, actorId: body.actorId });
    return sendJson(res, 200, publicStatsPayload());
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/rice') {
    roomStats.riceBowls = (roomStats.riceBowls || 0) + 1;
    roomStats.updatedAt = new Date().toISOString();
    await persistJson(STATS_PATH, roomStats);
    return sendJson(res, 200, publicStatsPayload());
  }

  if (req.method === 'POST' && pathname === '/api/room/stats/game') {
    const body = await readJsonBody(req);
    const game = String(body.game || '').trim();
    if (game !== 'gomoku' && game !== 'hockey') {
      return sendJson(res, 400, { ok: false, error: '仅支持统计 gomoku 或 hockey 游玩次数' });
    }
    roomStats.gamePlays[game] = (roomStats.gamePlays[game] || 0) + 1;
    roomStats.updatedAt = new Date().toISOString();
    await persistJson(STATS_PATH, roomStats);
    return sendJson(res, 200, publicStatsPayload());
  }

  // Legacy-compatible stats POST routes
  if (req.method === 'POST' && (pathname === '/api/room/stats' || pathname === '/api/room/visit' || pathname === '/api/room/feed')) {
    const body = await readJsonBody(req);
    let action = body.action;
    if (pathname === '/api/room/visit') action = 'visit';
    if (pathname === '/api/room/feed') action = 'feed';

    if (action === 'visit') {
      recordVisitorVisit(body.visitorId);
      await fishbowl.recordActorVisit({ visitorId: body.visitorId, actorId: body.actorId });
    } else if (action === 'feed' || action === 'rice') {
      roomStats.riceBowls = (roomStats.riceBowls || 0) + 1;
    } else if (action === 'game') {
      const game = String(body.game || '').trim();
      if (game !== 'gomoku' && game !== 'hockey') {
        return sendJson(res, 400, { ok: false, error: '无效游戏类型' });
      }
      roomStats.gamePlays[game] = (roomStats.gamePlays[game] || 0) + 1;
    } else {
      return sendJson(res, 400, { ok: false, error: '无效统计动作' });
    }
    roomStats.updatedAt = new Date().toISOString();
    await persistJson(STATS_PATH, roomStats);
    return sendJson(res, 200, publicStatsPayload());
  }

  // Anonymous Guestbook Wall (3 roles: whale / human / ai + custom author + legacy inference + likes)
  if (req.method === 'GET' && pathname === '/api/room/guestbook') {
    const filterRole = urlObj.searchParams.get('role');
    const viewerId = sanitizeVisitorId(urlObj.searchParams.get('visitorId'));
    let notes = (guestbookDb.notes || []).slice(0, 80).map((n) => normalizeGuestbookNote(n, viewerId));
    if (filterRole && ROLE_DEFAULTS[filterRole]) {
      notes = notes.filter((n) => n.role === filterRole);
    }
    return sendJson(res, 200, {
      ok: true,
      notes,
    });
  }

  if (req.method === 'POST' && pathname === '/api/room/guestbook') {
    const body = await readJsonBody(req);
    const role = ROLE_DEFAULTS[body.role] ? body.role : inferRoleFromLegacy(body);
    const rawAuthor = String(body.author ?? body.nickname ?? '').trim().slice(0, 16);
    const author = rawAuthor || ROLE_DEFAULTS[role].defaultAuthor;
    const message = String(body.message || '').trim().replace(/\s+/g, ' ');
    const viewerId = sanitizeVisitorId(body.visitorId);
    const allowedColors = ['cream', 'blue', 'mint', 'peach'];
    const color = allowedColors.includes(body.color) ? body.color : allowedColors[Math.floor(Math.random() * allowedColors.length)];

    if (message.length < 2 || message.length > 100) {
      return sendJson(res, 400, { ok: false, error: '留言字数请保持在 2 ~ 100 字之间哦～' });
    }
    if (containsSensitiveOrUrl(message) || containsSensitiveOrUrl(author)) {
      return sendJson(res, 400, { ok: false, error: '留言包含不适宜词汇或网址链接，请换一句暖心的话吧～' });
    }

    const note = {
      id: 'gb_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      role,
      author,
      nickname: author,
      message,
      color,
      likes: 0,
      likedVisitorIds: [],
      createdAt: new Date().toISOString(),
    };
    guestbookDb.notes = [note, ...(guestbookDb.notes || [])].slice(0, 120);
    await persistJson(GUESTBOOK_PATH, guestbookDb);
    if (body.actorId || viewerId) {
      try {
        await fishbowl.dropMailboxItem({
          actorId: body.actorId,
          actorToken: body.actorToken,
          visitorId: viewerId,
          nickname: author,
          kind: 'guestbook_note',
          summary: `留言墙新便签：${message.slice(0, 60)}`,
          detail: `[${ROLE_DEFAULTS[role].label}] ${author}: ${message}`,
          sourceRef: { type: 'guestbook', id: note.id },
        }, { skipRateLimit: true });
      } catch (err) {
        console.warn('[guestbook->mailbox mirror skipped]:', err?.message || err);
      }
    }
    return sendJson(res, 200, {
      ok: true,
      note: normalizeGuestbookNote(note, viewerId),
      notes: guestbookDb.notes.slice(0, 80).map((n) => normalizeGuestbookNote(n, viewerId)),
    });
  }

  if (req.method === 'POST' && pathname === '/api/room/guestbook/like') {
    const body = await readJsonBody(req);
    const id = String(body.id || '').trim();
    const vid = sanitizeVisitorId(body.visitorId, 'anon_default');
    const note = (guestbookDb.notes || []).find((n) => n.id === id);
    if (!note) {
      return sendJson(res, 404, { ok: false, error: '未找到该条留言便签' });
    }
    note.likedVisitorIds = normalizeLikedIds(note.likedVisitorIds);
    const idx = note.likedVisitorIds.indexOf(vid);
    let likedByMe;
    if (idx === -1) {
      note.likedVisitorIds.push(vid);
      likedByMe = true;
    } else {
      note.likedVisitorIds.splice(idx, 1);
      likedByMe = false;
    }
    note.likes = note.likedVisitorIds.length;
    await persistJson(GUESTBOOK_PATH, guestbookDb);
    return sendJson(res, 200, {
      ok: true,
      id: note.id,
      likes: note.likes,
      likedByMe,
    });
  }

  // Public Wish / Suggestion Upvote Board (sanitized: NEVER exposes clientMeta or likedVisitorIds!)
  if (req.method === 'GET' && pathname === '/api/room/suggestions') {
    const viewerId = sanitizeVisitorId(urlObj.searchParams.get('visitorId'));
    const suggestions = (suggestionsDb.items || []).slice(0, 200).map((it) => toPublicSuggestion(it, viewerId));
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
    if (body.actorId || viewerId) {
      try {
        await fishbowl.dropMailboxItem({
          actorId: body.actorId,
          actorToken: body.actorToken,
          visitorId: viewerId,
          nickname: author,
          kind: 'suggestion_note',
          summary: `许愿[${category}]：${content.slice(0, 56)}`,
          detail: `[${ROLE_DEFAULTS[role].label}] ${author}: ${content}`,
          sourceRef: { type: 'suggestion', id: item.id },
        }, { skipRateLimit: true });
      } catch (err) {
        console.warn('[suggestion->mailbox mirror skipped]:', err?.message || err);
      }
    }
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

  // Pure Free Sticker Gallery (28 curated <500KB transparent white-border PNGs across 7 packs)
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

  // Lightweight Single Sticker Download Hit Counter (for instant client-side PNG save)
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

  // Single Sticker Download (real PNG stream + increments download counter)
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

  // Whole 4-Sticker Pack Download (.zip + increments download counter)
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

  // ---- Fishbowl Living Window, Actor Identity, Mailbox & Device Vault ----
  if (req.method === 'GET' && pathname === '/api/fishbowl/live') {
    return sendJson(res, 200, fishbowl.getLiveSnapshot());
  }

  if (req.method === 'POST' && pathname === '/api/fishbowl/actor/bind') {
    const body = await readJsonBody(req);
    const result = await fishbowl.bindActor(body);
    return sendJson(res, 200, result);
  }

  if (req.method === 'GET' && pathname === '/api/fishbowl/actor/profile') {
    const actorId = urlObj.searchParams.get('actorId');
    const visitorId = urlObj.searchParams.get('visitorId');
    const actor = fishbowl.getActorProfile(actorId, visitorId);
    return sendJson(res, 200, { ok: true, actor });
  }

  if (req.method === 'GET' && pathname === '/api/fishbowl/mailbox') {
    const limit = Number(urlObj.searchParams.get('limit') || 30);
    return sendJson(res, 200, fishbowl.getPublicMailbox(limit));
  }

  if (req.method === 'POST' && pathname === '/api/fishbowl/mailbox') {
    const body = await readJsonBody(req);
    const rateKey = sanitizeVisitorId(body.visitorId) || String(req.socket?.remoteAddress || 'anon');
    const result = await fishbowl.dropMailboxItem(body, { rateKey });
    return sendJson(res, 200, result);
  }

  if (pathname.startsWith('/api/fishbowl/device/')) {
    if (!fishbowl.verifyDeviceBearer(req.headers['authorization'])) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing device bearer token' });
    }
    if (req.method === 'POST' && pathname === '/api/fishbowl/device/heartbeat') {
      const body = await readJsonBody(req, 256 * 1024);
      const live = await fishbowl.recordHeartbeat(body);
      return sendJson(res, 200, live);
    }
    if (req.method === 'GET' && pathname === '/api/fishbowl/device/mailbox/pending') {
      return sendJson(res, 200, fishbowl.getPendingMailboxForDevice());
    }
    if (req.method === 'POST' && pathname === '/api/fishbowl/device/mailbox/reply') {
      const body = await readJsonBody(req);
      const result = await fishbowl.replyMailboxItem(body);
      return sendJson(res, 200, result);
    }
    if (req.method === 'PUT' && pathname === '/api/fishbowl/device/backup') {
      const buf = await readRawBody(req, fishbowl.MAX_BACKUP_BYTES);
      const expectedSha = req.headers['x-backup-sha256'] || '';
      const result = await fishbowl.saveBackup(buf, expectedSha);
      return sendJson(res, 200, result);
    }
    if (req.method === 'GET' && pathname === '/api/fishbowl/device/backup/latest') {
      const latest = await fishbowl.getLatestBackup();
      if (!latest) {
        return sendJson(res, 404, { ok: false, error: '暂无记忆账本备份' });
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': latest.data.length,
        'X-Backup-Sha256': latest.sha256,
        'X-Backup-At': latest.at,
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP_HEADER,
      });
      return res.end(latest.data);
    }
  }

  // ---- Rice Challenge ("Three Bowls of White Rice: Two Chicken Legs, One Wasabi") ----
  if (pathname.startsWith('/api/rice-challenge/')) {
    const isXixiSafeRoute =
      pathname.startsWith('/api/rice-challenge/xixi/') ||
      pathname.startsWith('/api/rice-challenge/stage/') ||
      pathname === '/api/rice-challenge/audit-403';

    if (!isXixiSafeRoute) {
      const xixi = riceChallenge.detectXixiCaller(req, urlObj);
      if (xixi.isXixi) {
        const blocked = await riceChallenge.recordForbiddenXixiPeek(req, urlObj, xixi.identity);
        return sendJson(res, 403, blocked);
      }
    }

    if (req.method === 'GET' && pathname === '/api/rice-challenge/public/status') {
      const vt = urlObj.searchParams.get('voterToken') || '';
      return sendJson(res, 200, riceChallenge.getPublicStatus(req, vt));
    }

    if (req.method === 'POST' && pathname === '/api/rice-challenge/public/vote') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await riceChallenge.castVote(req, body));
    }

    if (req.method === 'POST' && (pathname === '/api/rice-challenge/lock' || pathname === '/api/rice-challenge/admin/lock')) {
      return sendJson(res, 200, await riceChallenge.lockRound(req));
    }

    if (req.method === 'POST' && (pathname === '/api/rice-challenge/new-round' || pathname === '/api/rice-challenge/admin/new-round')) {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await riceChallenge.startNewRound(req, body));
    }

    if (req.method === 'GET' && pathname === '/api/rice-challenge/audit-403') {
      const limit = Number(urlObj.searchParams.get('limit') || 100);
      return sendJson(res, 200, riceChallenge.getAudit403Logs(limit));
    }

    if (req.method === 'GET' && pathname === '/api/rice-challenge/xixi/table') {
      const bearer = riceChallenge.matchBearerToken(req.headers['authorization']);
      if (!bearer.valid) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized: missing or invalid Xixi agent bearer token' });
      }
      return sendJson(res, 200, riceChallenge.getXixiTable());
    }

    if (req.method === 'POST' && pathname === '/api/rice-challenge/xixi/notebook') {
      const bearer = riceChallenge.matchBearerToken(req.headers['authorization']);
      if (bearer.present && !bearer.valid) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid Xixi agent bearer token' });
      }
      const body = await readJsonBody(req);
      return sendJson(res, 200, await riceChallenge.updateNotebook(body));
    }

    if (req.method === 'POST' && pathname === '/api/rice-challenge/xixi/grudge') {
      const bearer = riceChallenge.matchBearerToken(req.headers['authorization']);
      if (bearer.present && !bearer.valid) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid Xixi agent bearer token' });
      }
      const body = await readJsonBody(req);
      return sendJson(res, 200, await riceChallenge.stampGrudge(body));
    }

    if (req.method === 'POST' && pathname === '/api/rice-challenge/xixi/eat') {
      const bearer = riceChallenge.matchBearerToken(req.headers['authorization']);
      if (bearer.present && !bearer.valid) {
        return sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid Xixi agent bearer token' });
      }
      const body = await readJsonBody(req);
      return sendJson(res, 200, await riceChallenge.eatBowl(body));
    }

    if (req.method === 'GET' && pathname === '/api/rice-challenge/stage/state') {
      return sendJson(res, 200, riceChallenge.buildStageState());
    }

    if (req.method === 'GET' && pathname === '/api/rice-challenge/stage/stream') {
      riceChallenge.addSseClient(req, res);
      return;
    }

    return sendJson(res, 404, { ok: false, error: 'Unknown Rice Challenge API endpoint' });
  }

  // ---- Holo Trophy 3D Commemorative Card Drops (Challenge-Only) ----
  if (req.method === 'POST' && pathname === '/api/trophies/grant') {
    const auth = holoTrophies.verifyAdminBearer(req.headers['authorization']);
    if (!auth.ok) {
      return sendJson(res, auth.statusCode, { ok: false, code: auth.code, error: auth.error });
    }
    const body = await readJsonBody(req);
    const result = await holoTrophies.grantTrophy(body);
    return sendJson(res, 200, result);
  }

  if (req.method === 'POST' && pathname === '/api/trophies/claim') {
    const body = await readJsonBody(req);
    const rawRemote = String(req.socket?.remoteAddress || 'local').trim();
    const forwardedIps = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    const clientIp = (undefined === '1' && forwardedIps.length)
      ? forwardedIps[forwardedIps.length - 1]
      : rawRemote;
    const friendToken = req.headers['x-friend-token'] || '';
    const result = await holoTrophies.claimTrophy(body, { clientIp, friendToken });
    return sendJson(res, 200, result);
  }

  if (req.method === 'GET' && pathname === '/api/trophies/public') {
    return sendJson(res, 200, holoTrophies.getPublicTrophies());
  }

  if (req.method === 'GET' && pathname === '/api/trophies/mine') {
    const friendToken = req.headers['x-friend-token'] || urlObj.searchParams.get('friendToken') || '';
    const visitorId = req.headers['x-visitor-id'] || urlObj.searchParams.get('visitorId') || '';
    const actorId = req.headers['x-actor-id'] || urlObj.searchParams.get('actorId') || '';
    return sendJson(res, 200, holoTrophies.getMineTrophies({ friendToken, visitorId, actorId }));
  }

  return sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
}

const server = http.createServer(async (req, res) => {
  if (!allowedRequest(req,res,server.address().port))return;
  try {
    const rawUrlObj = new URL(req.url, `http://${HOST}:${PORT}`);
    if ((req.method === 'GET' || req.method === 'HEAD') && rawUrlObj.pathname === '/room') {
      res.writeHead(308, {
        Location: `/room/${rawUrlObj.search || ''}`,
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP_HEADER,
      });
      res.end();
      return;
    }
    const strippedPathname = rawUrlObj.pathname === '/room/'
      ? '/'
      : (rawUrlObj.pathname.startsWith('/room/') ? rawUrlObj.pathname.slice(5) : rawUrlObj.pathname);
    const urlObj = new URL(strippedPathname + (rawUrlObj.search || ''), `http://${HOST}:${PORT}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    if (urlObj.pathname === '/rice-vote' || urlObj.pathname === '/rice-vote/' || urlObj.pathname === '/rice-vote.html') {
      const xixi = riceChallenge.detectXixiCaller(req, urlObj);
      if (xixi.isXixi) {
        const blocked = await riceChallenge.recordForbiddenXixiPeek(req, urlObj, xixi.identity);
        return sendJson(res, 403, blocked);
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    if (isForbiddenStaticPath(urlObj.pathname)) {
      res.writeHead(403, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': CSP_HEADER,
        'X-Content-Type-Options': 'nosniff',
      });
      res.end('403 Forbidden');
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
    const isStaticAsset = /^\/(assets|vendor|js|css|live2d-rig)\//.test(reqPath);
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
      sendJson(res, status, {
        ok: false,
        ...(err.code ? { code: err.code } : {}),
        ...(err.extra || {}),
        error: err.message || 'Internal Server Error',
      });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log("Local demo http://127.0.0.1:"+server.address().port+"/");
});
