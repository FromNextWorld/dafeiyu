import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addPublicOwnerReplies } from './owner_replies.mjs';

const VALID_MOODS = new Set(['day', 'sunset', 'night', 'soft']);
const VALID_SLOTS = new Set(['sofa_spot', 'desk_spot', 'rug_spot', 'window_spot']);
const VALID_PAPERS = new Set(['seasalt', 'cream', 'sunset', 'starlight']);
const VALID_WISH_TYPES = new Set(['character_3d', 'furniture_3d', 'both_3d']);
const VALID_AVATAR_TYPES = new Set(['standard_3d', 'standee_25d', 'custom_glb']);
const PRESET_THUMBS = [
  './assets/stickers/thumbs/cute_02.webp',
  './assets/stickers/thumbs/feed_01.webp',
  './assets/stickers/thumbs/mood_02.webp',
  './assets/stickers/thumbs/cute_01.webp',
  './assets/stickers/thumbs/feed_02.webp',
  './assets/stickers/thumbs/hjm_04.webp',
  './assets/stickers/thumbs/cute_03.webp',
  './assets/stickers/thumbs/mood_03.webp',
];

const BAD_WORDS = [
  '傻逼', '操你', '妈的', '滚蛋', '去死', '草泥马', '法轮', '赌博', '色情', '博彩',
  '办证', '加微', 'vx:', 'v信', '代刷', '外挂', '裸聊', '约炮', '兼职刷单',
];

const ROLE_DEFAULTS = {
  whale: { label: '🐳 大肥鱼', defaultAuthor: '路过的大肥鱼' },
  human: { label: '👤 人类', defaultAuthor: '路过的人类' },
  ai: { label: '🤖 其他 AI', defaultAuthor: '串门的 AI' },
};

export function containsSensitiveOrUrl(text) {
  const low = String(text || '').toLowerCase();
  if (/https?:\/\/|www\.|\.com|\.cn|\.top|\.xyz/i.test(low)) return true;
  return BAD_WORDS.some((w) => low.includes(w));
}

export function containsBadWordsOnly(text) {
  const low = String(text || '').toLowerCase();
  return BAD_WORDS.some((w) => low.includes(w));
}

export function normalizeHouseId(raw) {
  const s = String(raw || '').trim().replace(/^#/, '');
  if (!/^\d{1,4}$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > 9999) return null;
  return String(n).padStart(3, '0');
}

export function sanitizeVisitorId(raw, fallback = '') {
  const cleaned = String(raw || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return cleaned || fallback;
}

export function validateSocialUrl(raw, platform = 'any', label = '主页链接') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: true, url: '' };
  if (trimmed.length > 300) {
    return { ok: false, error: `${label}长度不能超过 300 个字符` };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: `${label}格式无效，请输入完整网址（例如 https://space.bilibili.com/）` };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: `${label}仅支持 https:// 或 http:// 协议，已拦截：${parsed.protocol}` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: `${label}不允许包含账号密码信息` };
  }
  if (parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
  }
  const host = parsed.hostname.toLowerCase();
  const isDouyin = host === 'douyin.com' || host.endsWith('.douyin.com');
  const isBilibili = host === 'bilibili.com' || host.endsWith('.bilibili.com') || host === 'b23.tv';
  if (!isDouyin && !isBilibili) {
    return {
      ok: false,
      error: `${label}仅允许绑定抖音（douyin.com）或 B站（bilibili.com / b23.tv）域名，已拦截：${host}`,
    };
  }
  if (platform === 'douyin' && !isDouyin) {
    return { ok: false, error: '抖音主页链接仅允许 douyin.com 或 *.douyin.com 域名' };
  }
  if (platform === 'bilibili' && !isBilibili) {
    return { ok: false, error: 'B站主页链接仅允许 bilibili.com、*.bilibili.com 或 b23.tv 域名' };
  }
  return { ok: true, url: parsed.toString() };
}

function decodeBase64Payload(raw, expectedPrefix = null) {
  let str = String(raw || '').trim();
  if (!str) return null;
  if (str.startsWith('data:')) {
    const comma = str.indexOf(',');
    if (comma < 0) return null;
    const meta = str.slice(5, comma).toLowerCase();
    if (expectedPrefix && !meta.startsWith(expectedPrefix)) return null;
    str = str.slice(comma + 1);
  }
  try {
    return Buffer.from(str, 'base64');
  } catch {
    return null;
  }
}

export function validateWebpBuffer(buf, maxBytes, label = '图片') {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    return { ok: false, error: `${label}内容为空或格式无效` };
  }
  if (buf.length > maxBytes) {
    const kb = Math.round(maxBytes / 1024);
    return { ok: false, error: `${label}超过 ${kb}KB 上限（当前 ${Math.ceil(buf.length / 1024)}KB）` };
  }
  const riff = buf.toString('ascii', 0, 4);
  const webp = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || webp !== 'WEBP') {
    return { ok: false, error: `${label}必须是 WebP 格式` };
  }
  return { ok: true };
}

export function validateGlbBuffer(buf, maxBytes, label = '3D 模型 (.glb)') {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { ok: false, error: `${label}文件过小或已损坏` };
  }
  if (buf.length > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return { ok: false, error: `${label}超过 ${mb}MB 大小限制` };
  }
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) {
    return { ok: false, error: `${label}魔数校验失败（仅支持标准二进制 glTF .glb 文件）` };
  }
  const version = buf.readUInt32LE(4);
  if (version !== 2) {
    return { ok: false, error: `${label}仅支持 glTF 2.0 二进制格式` };
  }
  return { ok: true };
}

export function sanitizeSafeSegment(raw, fallback = 'asset') {
  const cleaned = String(raw || '')
    .replace(/\.{2,}/g, '_')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function hashPin(pin, saltHex = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(pin), saltHex, 64).toString('hex');
  return { salt: saltHex, hash: derived };
}

function verifyPin(pin, record) {
  if (!record || !record.salt || !record.hash) return false;
  try {
    const derived = crypto.scryptSync(String(pin), record.salt, 64);
    const expected = Buffer.from(record.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function hashIp(ip) {
  return crypto.createHash('sha256').update('island-ip:' + String(ip || '127.0.0.1')).digest('hex').slice(0, 24);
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

function inferRoleFromLegacy(note) {
  if (note.role && ROLE_DEFAULTS[note.role]) return note.role;
  const text = `${note.author || note.nickname || ''} ${note.message || ''}`.toLowerCase();
  if (/\bai\b|agent|claude|codex|gemini|bot|机器人|串门的 ai/i.test(text)) return 'ai';
  if (/大肥鱼|小肥鱼|蓝鲸|干饭人|本鱼/.test(text)) return 'whale';
  return 'human';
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

function normalizeRoomStats(raw) {
  const visits = Math.max(0, Number(raw && raw.visits != null ? raw.visits : 0) || 0);
  const riceBowls = Math.max(0, Number(raw && raw.riceBowls != null ? raw.riceBowls : 0) || 0);
  const visitorIds = Array.isArray(raw && raw.visitorIds)
    ? raw.visitorIds.filter((s) => typeof s === 'string' && s.length >= 4 && s.length <= 64).slice(-10000)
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
    lastVisitAt: raw?.lastVisitAt || null,
    lastFeedAt: raw?.lastFeedAt || null,
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

function publicStatsFromRecord(s) {
  return {
    uniqueVisitors: s.uniqueVisitors,
    visits: s.visits,
    riceBowls: s.riceBowls,
    gamePlays: {
      gomoku: s.gamePlays?.gomoku || 0,
      hockey: s.gamePlays?.hockey || 0,
    },
    lastVisitAt: s.lastVisitAt || null,
    lastFeedAt: s.lastFeedAt || null,
    updatedAt: s.updatedAt || new Date().toISOString(),
  };
}

export function createIslandStore({ dataDir }) {
  const DATA_DIR = path.resolve(dataDir);
  const ISLAND_DIR = path.join(DATA_DIR, 'island');
  const STATS_DIR = path.join(ISLAND_DIR, 'stats');
  const GUESTBOOKS_DIR = path.join(ISLAND_DIR, 'guestbooks');
  const MAILBOXES_DIR = path.join(ISLAND_DIR, 'mailboxes');
  const UPLOADS_DIR = path.join(ISLAND_DIR, 'uploads');

  const CONFIG_PATH = path.join(ISLAND_DIR, 'config.json');
  const HOUSES_PATH = path.join(ISLAND_DIR, 'houses.json');
  const SECRETS_PATH = path.join(ISLAND_DIR, 'secrets.json');
  const WISHES_PATH = path.join(ISLAND_DIR, 'wishes3d.json');
  const MAYOR_KEY_PATH = path.join(ISLAND_DIR, 'mayor_key.txt');
  const ROOT_STATS_PATH = path.join(DATA_DIR, 'room_stats.json');
  const ROOT_GUESTBOOK_PATH = path.join(DATA_DIR, 'guestbook.json');

  for (const dir of [DATA_DIR, ISLAND_DIR, STATS_DIR, GUESTBOOKS_DIR, MAILBOXES_DIR, UPLOADS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  let writeChain = Promise.resolve();
  function readJsonSync(filePath, fallback) {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2) + '\n', 'utf-8');
      return structuredClone(fallback);
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }

  function persistJson(filePath, obj) {
    const payload = JSON.stringify(obj, null, 2) + '\n';
    writeChain = writeChain.then(async () => {
      await fsp.mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmp, payload, 'utf-8');
      await fsp.rename(tmp, filePath);
    }).catch((err) => {
      console.error('[island-store] persist error:', filePath, err);
    });
    return writeChain;
  }

  function ensureMayorKey() {

    if (!fs.existsSync(MAYOR_KEY_PATH)) {
      const generated = 'dfy-mayor-' + crypto.randomBytes(12).toString('hex');
      fs.writeFileSync(MAYOR_KEY_PATH, generated + '\n', {mode:0o600});
      return generated;
    }
    const existing = fs.readFileSync(MAYOR_KEY_PATH, 'utf-8').trim();
    if (existing) return existing;
    const generated = 'dfy-mayor-' + crypto.randomBytes(12).toString('hex');
    fs.writeFileSync(MAYOR_KEY_PATH, generated + '\n', {mode:0o600});
    return generated;
  }

  const MAYOR_KEY = ensureMayorKey();

  const config = readJsonSync(CONFIG_PATH, {
    version: 1,
    nextHouseNum: 2,
    forceModeration: false,
  });

  const DEFAULT_MAYOR_HOUSE = {
    id: '001',
    num: 1,
    isMayor: true,
    fishName: '大肥鱼',
    greeting: '欢迎来 #001 小屋串门！随时来吃白饭、看跳舞、打双人小游戏～',
    bio: '住在 #001 海盐小屋的大肥鱼，和岛上所有小肥鱼邻居一样住在海盐湾里，随时欢迎推门来玩～',
    defaultMood: 'day',
    douyinUrl: '',
    bilibiliUrl: '',
    avatarType: 'standard_3d',
    avatarThumbUrl: PRESET_THUMBS[0],
    standeeUrl: '',
    standeeRemoveBg: false,
    customAvatar: null,
    photoWall: [],
    customProps: [],
    pioneerQuota: 0,
    hidden: false,
    moderationStatus: 'live',
    pendingDecor: null,
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
  };

  const housesDb = readJsonSync(HOUSES_PATH, { houses: [DEFAULT_MAYOR_HOUSE] });
  if (!Array.isArray(housesDb.houses) || !housesDb.houses.some((h) => h.id === '001')) {
    housesDb.houses = [DEFAULT_MAYOR_HOUSE, ...(Array.isArray(housesDb.houses) ? housesDb.houses : [])];
    fs.writeFileSync(HOUSES_PATH, JSON.stringify(housesDb, null, 2) + '\n', 'utf-8');
  } else {
    const h001 = housesDb.houses.find((h) => h.id === '001');
    if (h001 && h001.fishName === '村长 · 大肥鱼') {
      h001.fishName = '大肥鱼';
      h001.greeting = DEFAULT_MAYOR_HOUSE.greeting;
      h001.bio = DEFAULT_MAYOR_HOUSE.bio;
      fs.writeFileSync(HOUSES_PATH, JSON.stringify(housesDb, null, 2) + '\n', 'utf-8');
    }
  }

  const secretsDb = readJsonSync(SECRETS_PATH, {
    pins: {},
    tokens: {},
    rateLimits: { claims: {}, mail: {} },
  });
  if (!secretsDb.pins) secretsDb.pins = {};
  if (!secretsDb.tokens) secretsDb.tokens = {};
  if (!secretsDb.rateLimits) secretsDb.rateLimits = { claims: {}, mail: {} };
  if (!secretsDb.rateLimits.claims) secretsDb.rateLimits.claims = {};
  if (!secretsDb.rateLimits.mail) secretsDb.rateLimits.mail = {};

  const wishesDb = readJsonSync(WISHES_PATH, { wishes: [] });
  if (!Array.isArray(wishesDb.wishes)) wishesDb.wishes = [];

  const statsCache = new Map();
  function getStatsFilePath(houseId) {
    return houseId === '001' ? ROOT_STATS_PATH : path.join(STATS_DIR, `${houseId}.json`);
  }

  function loadHouseStats(houseId) {
    if (statsCache.has(houseId)) return statsCache.get(houseId);
    const fp = getStatsFilePath(houseId);
    const raw = readJsonSync(fp, {
      uniqueVisitors: 0,
      visitorIds: [],
      visits: 0,
      riceBowls: 0,
      gamePlays: { gomoku: 0, hockey: 0 },
      lastVisitAt: null,
      lastFeedAt: null,
      updatedAt: new Date().toISOString(),
    });
    const norm = normalizeRoomStats(raw);
    statsCache.set(houseId, norm);
    return norm;
  }

  function getMailboxFilePath(houseId) {
    return path.join(MAILBOXES_DIR, `${houseId}.json`);
  }

  function loadMailbox(houseId) {
    const raw = readJsonSync(getMailboxFilePath(houseId), { mails: [] });
    return { mails: Array.isArray(raw.mails) ? raw.mails : [] };
  }

  function getGuestbookFilePath(houseId) {
    return houseId === '001' ? ROOT_GUESTBOOK_PATH : path.join(GUESTBOOKS_DIR, `${houseId}.json`);
  }

  function loadGuestbook(houseId) {
    const raw = readJsonSync(getGuestbookFilePath(houseId), { notes: [] });
    return Array.isArray(raw) ? { notes: raw } : { notes: Array.isArray(raw?.notes) ? raw.notes : [] };
  }

  function findHouse(rawId) {
    const id = normalizeHouseId(rawId);
    if (!id) return null;
    return housesDb.houses.find((h) => h.id === id) || null;
  }

  function isMayorRequest(req) {
    const k = String(req.headers['x-mayor-key'] || '').trim();
    if (!k || k.length !== MAYOR_KEY.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(k, 'utf-8'), Buffer.from(MAYOR_KEY, 'utf-8'));
    } catch {
      return false;
    }
  }

  function extractOwnerToken(req) {
    const h = String(req.headers['x-owner-token'] || '').trim();
    if (h) return h;
    const auth = String(req.headers['authorization'] || '').trim();
    if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
    return '';
  }

  function resolveAuthenticatedHouse(req) {
    const token = extractOwnerToken(req);
    if (!token) return null;
    const hashed = hashToken(token);
    const entry = secretsDb.tokens[hashed];
    if (!entry || !entry.houseId) return null;
    return findHouse(entry.houseId);
  }

  function issueOwnerToken(houseId) {
    const token = 'dfy_tok_' + crypto.randomBytes(24).toString('hex');
    const hashed = hashToken(token);
    secretsDb.tokens[hashed] = {
      houseId,
      createdAt: new Date().toISOString(),
    };
    return token;
  }

  function invalidateHouseTokens(houseId) {
    for (const [k, v] of Object.entries(secretsDb.tokens)) {
      if (v && v.houseId === houseId) delete secretsDb.tokens[k];
    }
  }

  function getUnreadMailCount(houseId) {
    const mb = loadMailbox(houseId);
    return mb.mails.filter((m) => !m.read).length;
  }

  function getClientIp(req) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return xff || req.socket?.remoteAddress || '127.0.0.1';
  }

  function getMaxClaimsPerIpDay() {
    const v = Number(5 || 5);
    return Number.isFinite(v) && v >= 1 ? Math.floor(v) : 5;
  }

  function checkAndRecordIpQuota(bucketName, ip, maxPerWindow, windowMs) {
    const now = Date.now();
    const key = hashIp(ip);
    const bucket = secretsDb.rateLimits[bucketName] || (secretsDb.rateLimits[bucketName] = {});
    const list = (Array.isArray(bucket[key]) ? bucket[key] : []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxPerWindow) {
      bucket[key] = list;
      return false;
    }
    list.push(now);
    bucket[key] = list;
    return true;
  }

  function countActiveCustomUnits() {
    let customCount = 0;
    for (const h of housesDb.houses) {
      if (h.avatarType !== 'standard_3d') customCount += 1;
      if (Array.isArray(h.photoWall) && h.photoWall.length > 0) customCount += 1;
      if (Array.isArray(h.customProps) && h.customProps.length > 0) customCount += 1;
    }
    return Math.max(housesDb.houses.length, customCount);
  }

  function shouldModerateNewUpload() {
    if (config.forceModeration) return true;
    return housesDb.houses.length > 100 || countActiveCustomUnits() > 100;
  }

  function toPublicHouse(h, includePending = false) {
    const out = {
      id: h.id,
      num: h.num,
      isMayor: Boolean(h.isMayor),
      fishName: h.fishName,
      greeting: h.greeting || '',
      bio: h.bio || '',
      defaultMood: VALID_MOODS.has(h.defaultMood) ? h.defaultMood : 'day',
      douyinUrl: h.douyinUrl || '',
      bilibiliUrl: h.bilibiliUrl || '',
      avatarType: VALID_AVATAR_TYPES.has(h.avatarType) ? h.avatarType : 'standard_3d',
      avatarThumbUrl: h.avatarThumbUrl || PRESET_THUMBS[0],
      standeeUrl: h.standeeUrl || '',
      standeeRemoveBg: Boolean(h.standeeRemoveBg),
      customAvatar: h.customAvatar || null,
      photoWall: Array.isArray(h.photoWall) ? h.photoWall.slice(0, 4) : [],
      customProps: Array.isArray(h.customProps) ? h.customProps : [],
      pioneerQuota: Math.max(0, Number(h.pioneerQuota) || 0),
      hidden: Boolean(h.hidden),
      moderationStatus: h.moderationStatus || 'live',
      hasPendingDecor: Boolean(h.pendingDecor),
      createdAt: h.createdAt,
      updatedAt: h.updatedAt,
    };
    if (includePending && h.pendingDecor) {
      out.pendingDecor = h.pendingDecor;
    }
    return out;
  }

  function isRecentTimestamp(iso, windowMs) {
    if (!iso) return false;
    const t = Date.parse(iso);
    return Number.isFinite(t) && (Date.now() - t) <= windowMs;
  }

  function toOverviewCard(h) {
    const st = loadHouseStats(h.id);
    const recentlyFed = isRecentTimestamp(st.lastFeedAt, 5 * 60 * 1000);
    const recentlyActive = Boolean(
      h.isMayor ||
      recentlyFed ||
      isRecentTimestamp(st.lastVisitAt, 15 * 60 * 1000) ||
      isRecentTimestamp(h.updatedAt, 15 * 60 * 1000)
    );
    return {
      id: h.id,
      num: h.num,
      isMayor: Boolean(h.isMayor),
      fishName: h.fishName,
      greeting: h.greeting || '',
      bio: h.bio || '',
      defaultMood: VALID_MOODS.has(h.defaultMood) ? h.defaultMood : 'day',
      avatarType: h.avatarType || 'standard_3d',
      avatarThumbUrl: h.avatarThumbUrl || PRESET_THUMBS[0],
      standeeUrl: h.standeeUrl || '',
      douyinUrl: h.douyinUrl || '',
      bilibiliUrl: h.bilibiliUrl || '',
      photoCount: Array.isArray(h.photoWall) ? h.photoWall.length : 0,
      propCount: Array.isArray(h.customProps) ? h.customProps.length : 0,
      hasCustom3d: h.avatarType === 'custom_glb' || (Array.isArray(h.customProps) && h.customProps.length > 0),
      hasStandee: h.avatarType === 'standee_25d',
      hasSocial: Boolean(h.douyinUrl || h.bilibiliUrl),
      pioneerQuota: Math.max(0, Number(h.pioneerQuota) || 0),
      stats: publicStatsFromRecord(st),
      isRecentlyActive: recentlyActive,
      isRecentlyFed: recentlyFed,
      createdAt: h.createdAt,
      updatedAt: h.updatedAt,
    };
  }

  function getOverviewPayload(opts = {}) {
    const visibleHouses = housesDb.houses.filter((h) => !h.hidden);
    const maxHouseNum = visibleHouses.reduce((m, h) => Math.max(m, Number(h.num) || 1), 1);
    const parsedLimit = Number(opts?.limit);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(5000, Math.max(1, Math.floor(parsedLimit)))
      : 2000;
    const pioneerRemaining = Math.max(0, 101 - config.nextHouseNum);
    return {
      ok: true,
      totalHouses: visibleHouses.length,
      maxHouseNum,
      pioneerLimit: 100,
      pioneerRemaining,
      forceModeration: Boolean(config.forceModeration),
      houses: visibleHouses.slice(0, limit).map(toOverviewCard),
    };
  }

  async function claimHouse(body, req) {
    const fishName = String(body?.fishName || '').trim().replace(/\s+/g, ' ');
    const pin = String(body?.pin || '').trim();
    const greeting = String(body?.greeting || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const bio = String(body?.bio || '').trim().slice(0, 160);

    if (fishName.length < 1 || fishName.length > 16) {
      return { status: 400, payload: { ok: false, error: '鱼名请控制在 1 ~ 16 个字之间' } };
    }
    if (containsSensitiveOrUrl(fishName) || containsSensitiveOrUrl(greeting) || containsSensitiveOrUrl(bio)) {
      return { status: 400, payload: { ok: false, error: '名称或简介包含不适宜词汇或网址，请修改后再试' } };
    }
    if (pin.length < 4 || pin.length > 6 || /\s/.test(pin)) {
      return { status: 400, payload: { ok: false, error: '回家口令需为 4 ~ 6 位非空格字符（如 1234）' } };
    }

    const ip = getClientIp(req);
    const maxClaims = getMaxClaimsPerIpDay();
    if (!checkAndRecordIpQuota('claims', ip, maxClaims, 24 * 60 * 60 * 1000)) {
      return {
        status: 429,
        payload: { ok: false, error: `同一个网络 24 小时内最多免费领 ${maxClaims} 间小屋，请明天再来或用口令登录已有小屋～` },
      };
    }

    const num = Number(config.nextHouseNum || 2);
    const id = String(num).padStart(3, '0');
    config.nextHouseNum = num + 1;
    const now = new Date().toISOString();
    const pioneerQuota = num <= 100 ? 1 : 0;

    const house = {
      id,
      num,
      isMayor: false,
      fishName,
      greeting: greeting || `欢迎来到 #${id} ${fishName} 的海盐小屋！`,
      bio: bio || `刚上岛的新邻居 #${id}，欢迎随时来串门喂饭～`,
      defaultMood: 'day',
      douyinUrl: '',
      bilibiliUrl: '',
      avatarType: 'standard_3d',
      avatarThumbUrl: PRESET_THUMBS[num % PRESET_THUMBS.length],
      standeeUrl: '',
      standeeRemoveBg: false,
      customAvatar: null,
      photoWall: [],
      customProps: [],
      pioneerQuota,
      hidden: false,
      moderationStatus: 'live',
      pendingDecor: null,
      createdAt: now,
      updatedAt: now,
    };

    housesDb.houses.push(house);
    secretsDb.pins[id] = hashPin(pin);
    const ownerToken = issueOwnerToken(id);

    await Promise.all([
      persistJson(CONFIG_PATH, config),
      persistJson(HOUSES_PATH, housesDb),
      persistJson(SECRETS_PATH, secretsDb),
      persistJson(getStatsFilePath(id), normalizeRoomStats({})),
      persistJson(getGuestbookFilePath(id), { notes: [] }),
      persistJson(getMailboxFilePath(id), { mails: [] }),
    ]);

    return {
      status: 200,
      payload: {
        ok: true,
        houseId: id,
        ownerToken,
        pioneerQuota,
        house: toPublicHouse(house, true),
      },
    };
  }

  async function loginHouse(body) {
    const houseId = normalizeHouseId(body?.houseId);
    const pin = String(body?.pin || '').trim();
    if (!houseId) {
      return { status: 400, payload: { ok: false, error: '请输入正确的 3 位门牌号（例如 002）' } };
    }
    const house = findHouse(houseId);
    if (!house) {
      return { status: 404, payload: { ok: false, error: `未找到 #${houseId} 号小屋` } };
    }
    if (!verifyPin(pin, secretsDb.pins[houseId])) {
      return { status: 401, payload: { ok: false, error: '门牌号或回家口令不正确' } };
    }
    const ownerToken = issueOwnerToken(houseId);
    await persistJson(SECRETS_PATH, secretsDb);
    return {
      status: 200,
      payload: {
        ok: true,
        houseId,
        ownerToken,
        unreadMailCount: getUnreadMailCount(houseId),
        house: toPublicHouse(house, true),
      },
    };
  }

  function getMe(req) {
    const house = resolveAuthenticatedHouse(req);
    if (!house) {
      return { status: 200, payload: { ok: true, houseId: null, house: null, unreadMailCount: 0 } };
    }
    return {
      status: 200,
      payload: {
        ok: true,
        houseId: house.id,
        unreadMailCount: getUnreadMailCount(house.id),
        house: toPublicHouse(house, true),
      },
    };
  }

  function getHouseDetail(rawId, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const authHouse = resolveAuthenticatedHouse(req);
    const isMayor = isMayorRequest(req);
    const isOwner = Boolean((authHouse && authHouse.id === house.id) || (house.id === '001' && isMayor));
    if (house.hidden && !isOwner && !isMayor) {
      return { status: 404, payload: { ok: false, error: '该小屋暂时隐藏中' } };
    }
    const stats = publicStatsFromRecord(loadHouseStats(house.id));
    return {
      status: 200,
      payload: {
        ok: true,
        isOwner,
        isMayor,
        unreadMailCount: isOwner ? getUnreadMailCount(house.id) : 0,
        forceModeration: Boolean(config.forceModeration),
        autoModerationPending: shouldModerateNewUpload(),
        myWishes: isOwner ? wishesDb.wishes.filter((w) => w.houseId === house.id) : [],
        house: toPublicHouse(house, isOwner || isMayor),
        stats,
      },
    };
  }

  async function saveUploadFile(houseId, prefix, ext, buffer) {
    const safePrefix = sanitizeSafeSegment(prefix, 'asset');
    const fileName = `${safePrefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
    const houseDir = path.join(UPLOADS_DIR, houseId);
    await fsp.mkdir(houseDir, { recursive: true });
    await fsp.writeFile(path.join(houseDir, fileName), buffer);
    return `./api/island/uploads/${houseId}/${fileName}`;
  }

  function checkOwnerAccess(house, req) {
    const authHouse = resolveAuthenticatedHouse(req);
    const isMayor = isMayorRequest(req);
    return Boolean((authHouse && authHouse.id === house.id) || (house.id === '001' && isMayor));
  }

  function applyDecorPatchToHouse(house, patch) {
    if (patch.fishName !== undefined) house.fishName = patch.fishName;
    if (patch.greeting !== undefined) house.greeting = patch.greeting;
    if (patch.bio !== undefined) house.bio = patch.bio;
    if (patch.defaultMood !== undefined) house.defaultMood = patch.defaultMood;
    if (patch.douyinUrl !== undefined) house.douyinUrl = patch.douyinUrl;
    if (patch.bilibiliUrl !== undefined) house.bilibiliUrl = patch.bilibiliUrl;
    if (patch.avatarType !== undefined) house.avatarType = patch.avatarType;
    if (patch.standeeUrl !== undefined) {
      house.standeeUrl = patch.standeeUrl;
      if (patch.standeeUrl) {
        house.avatarThumbUrl = patch.standeeUrl;
      } else if (!house.customAvatar) {
        house.avatarThumbUrl = PRESET_THUMBS[house.num % PRESET_THUMBS.length];
      }
    }
    if (patch.standeeRemoveBg !== undefined) house.standeeRemoveBg = patch.standeeRemoveBg;
    if (patch.photoWall !== undefined) house.photoWall = patch.photoWall.slice(0, 4);
    if (patch.customProps !== undefined) house.customProps = patch.customProps;
    house.updatedAt = new Date().toISOString();
  }

  async function decorateHouse(rawId, body, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '请先输入本屋回家口令后再装修～' } };
    }

    const patch = {};
    if (body?.fishName !== undefined) {
      const fishName = String(body.fishName || '').trim().replace(/\s+/g, ' ');
      if (fishName.length < 1 || fishName.length > 16) {
        return { status: 400, payload: { ok: false, error: '鱼名请保持在 1 ~ 16 个字' } };
      }
      if (containsSensitiveOrUrl(fishName)) {
        return { status: 400, payload: { ok: false, error: '鱼名包含不适宜词汇或链接' } };
      }
      patch.fishName = fishName;
    }

    if (body?.greeting !== undefined) {
      const greeting = String(body.greeting || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (containsSensitiveOrUrl(greeting)) {
        return { status: 400, payload: { ok: false, error: '欢迎语包含不适宜词汇或外链，请修改～' } };
      }
      patch.greeting = greeting;
    }

    if (body?.bio !== undefined) {
      const bio = String(body.bio || '').trim().slice(0, 160);
      if (containsSensitiveOrUrl(bio)) {
        return { status: 400, payload: { ok: false, error: '简介包含不适宜词汇或外链，请修改～' } };
      }
      patch.bio = bio;
    }

    if (body?.defaultMood !== undefined) {
      const mood = String(body.defaultMood || '').trim();
      if (!VALID_MOODS.has(mood)) {
        return { status: 400, payload: { ok: false, error: '无效的默认灯光预设' } };
      }
      patch.defaultMood = mood;
    }

    if (body?.douyinUrl !== undefined) {
      const check = validateSocialUrl(body.douyinUrl, 'douyin', '抖音主页链接');
      if (!check.ok) return { status: 400, payload: { ok: false, error: check.error } };
      patch.douyinUrl = check.url;
    }

    if (body?.bilibiliUrl !== undefined) {
      const check = validateSocialUrl(body.bilibiliUrl, 'bilibili', 'B站主页链接');
      if (!check.ok) return { status: 400, payload: { ok: false, error: check.error } };
      patch.bilibiliUrl = check.url;
    }

    if (body?.standeeRemoveBg !== undefined) {
      patch.standeeRemoveBg = Boolean(body.standeeRemoveBg);
    }

    if (body?.removeStandee) {
      patch.standeeUrl = '';
      if (body.avatarType !== 'custom_glb') patch.avatarType = 'standard_3d';
    } else if (body?.standeeDataUrl) {
      const buf = decodeBase64Payload(body.standeeDataUrl, 'image/webp');
      const v = validateWebpBuffer(buf, 350 * 1024, '人物立绘');
      if (!v.ok) return { status: 400, payload: { ok: false, error: v.error } };
      patch.standeeUrl = await saveUploadFile(house.id, 'standee', 'webp', buf);
      patch.avatarType = 'standee_25d';
    }

    if (body?.avatarType !== undefined && patch.avatarType === undefined) {
      const at = String(body.avatarType || '').trim();
      if (!VALID_AVATAR_TYPES.has(at)) {
        return { status: 400, payload: { ok: false, error: '无效的角色形态' } };
      }
      if (at === 'standee_25d' && !(patch.standeeUrl || house.standeeUrl)) {
        return { status: 400, payload: { ok: false, error: '请先上传 2.5D 立绘图片再切换为立绘牌形态' } };
      }
      if (at === 'custom_glb' && !house.customAvatar?.url) {
        return { status: 400, payload: { ok: false, error: '当前还没有已交付的 3D 定制角色模型' } };
      }
      patch.avatarType = at;
    }

    if (Array.isArray(body?.photoWallSlots)) {
      const nextWall = [];
      for (let i = 0; i < Math.min(4, body.photoWallSlots.length); i++) {
        const entry = body.photoWallSlots[i];
        if (!entry) continue;
        if (typeof entry === 'string' && entry.startsWith(`./api/island/uploads/${house.id}/`)) {
          if (/^[A-Za-z0-9_.-]+\.webp$/.test(path.basename(entry))) {
            nextWall.push(entry);
          }
          continue;
        }
        const rawData = typeof entry === 'object' ? (entry.dataUrl || entry.base64) : entry;
        if (typeof rawData === 'string' && rawData.startsWith('data:')) {
          const buf = decodeBase64Payload(rawData, 'image/webp');
          const v = validateWebpBuffer(buf, 300 * 1024, `照片墙第 ${i + 1} 张`);
          if (!v.ok) return { status: 400, payload: { ok: false, error: v.error } };
          const url = await saveUploadFile(house.id, `photo_${i}`, 'webp', buf);
          nextWall.push(url);
        }
      }
      patch.photoWall = nextWall.slice(0, 4);
    }

    if (body?.removeCustomPropSlot) {
      const slotToRemove = String(body.removeCustomPropSlot);
      patch.customProps = (house.customProps || []).filter((p) => p.slot !== slotToRemove);
    }

    if (body?.propUpload && typeof body.propUpload === 'object') {
      const pu = body.propUpload;
      const slot = VALID_SLOTS.has(pu.slot) ? pu.slot : 'rug_spot';
      const buf = decodeBase64Payload(pu.glbBase64 || pu.dataUrl);
      const v = validateGlbBuffer(buf, 5 * 1024 * 1024, '自传摆件 .glb');
      if (!v.ok) return { status: 400, payload: { ok: false, error: v.error } };
      const url = await saveUploadFile(house.id, `prop_${slot}`, 'glb', buf);
      const scale = Math.max(0.25, Math.min(2.5, Number(pu.scale) || 1.0));
      const rotY = Number.isFinite(Number(pu.rotY)) ? Number(pu.rotY) : 0;
      const baseProps = (patch.customProps ?? house.customProps ?? []).filter((p) => p.slot !== slot);
      baseProps.push({
        slot,
        url,
        scale,
        rotY,
        label: String(pu.label || '住户摆件').slice(0, 24),
        fromMayor: false,
        updatedAt: new Date().toISOString(),
      });
      patch.customProps = baseProps;
    }

    const needsModeration = shouldModerateNewUpload() && !isMayorRequest(req);
    if (needsModeration) {
      house.pendingDecor = {
        ...patch,
        submittedAt: new Date().toISOString(),
      };
      house.moderationStatus = 'pending';
      house.updatedAt = new Date().toISOString();
      await persistJson(HOUSES_PATH, housesDb);
      return {
        status: 200,
        payload: {
          ok: true,
          status: 'pending',
          message: '装修内容已提交待审队列，大肥鱼审核通过后立即全岛可见～',
          house: toPublicHouse(house, true),
        },
      };
    }

    applyDecorPatchToHouse(house, patch);
    house.pendingDecor = null;
    house.moderationStatus = 'live';
    await persistJson(HOUSES_PATH, housesDb);
    return {
      status: 200,
      payload: {
        ok: true,
        status: 'live',
        message: '装修已保存并即时生效！',
        house: toPublicHouse(house, true),
      },
    };
  }

  async function submitWish3d(rawId, body, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '请先验证回家口令再提交 3D 定制心愿单' } };
    }
    if ((Number(house.pioneerQuota) || 0) < 1) {
      return { status: 400, payload: { ok: false, error: '前 100 户专享 1/1 免费 3D 定制心愿单已使用或当前房屋无名额' } };
    }
    const wishType = String(body?.wishType || '').trim();
    if (!VALID_WISH_TYPES.has(wishType)) {
      return { status: 400, payload: { ok: false, error: '请选择定制类型（角色3D / 家居3D / 角色+家居）' } };
    }
    const description = String(body?.description || '').trim();
    if (description.length < 4 || description.length > 300) {
      return { status: 400, payload: { ok: false, error: '期待描述请保持在 4 ~ 300 字之间' } };
    }
    if (containsSensitiveOrUrl(description)) {
      return { status: 400, payload: { ok: false, error: '描述中包含不适宜词汇或网址链接' } };
    }

    const rawRefs = Array.isArray(body?.refs) ? body.refs.slice(0, 2) : [];
    const refUrls = [];
    for (let i = 0; i < rawRefs.length; i++) {
      const r = rawRefs[i];
      if (!r) continue;
      const buf = decodeBase64Payload(typeof r === 'object' ? (r.dataUrl || r.base64) : r, 'image/webp');
      const v = validateWebpBuffer(buf, 300 * 1024, `参考图 ${i + 1}`);
      if (!v.ok) return { status: 400, payload: { ok: false, error: v.error } };
      refUrls.push(await saveUploadFile(house.id, `wish_ref_${i}`, 'webp', buf));
    }

    const wish = {
      id: 'w3d_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      houseId: house.id,
      fishName: house.fishName,
      wishType,
      description,
      refs: refUrls,
      status: 'pending',
      createdAt: new Date().toISOString(),
      deliveredAt: null,
    };
    wishesDb.wishes.unshift(wish);
    house.pioneerQuota = 0;
    house.updatedAt = new Date().toISOString();

    await Promise.all([
      persistJson(WISHES_PATH, wishesDb),
      persistJson(HOUSES_PATH, housesDb),
    ]);

    return {
      status: 200,
      payload: {
        ok: true,
        wish,
        pioneerQuota: house.pioneerQuota,
        house: toPublicHouse(house, true),
        message: '🎟️ 已提交前 100 户 1/1 免费 3D 定制心愿单！大肥鱼做好后会自动投递进你的小屋与邮筒～',
      },
    };
  }

  async function recordHouseStats(rawId, action, body) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const st = loadHouseStats(house.id);
    const now = new Date().toISOString();

    if (action === 'visit') {
      st.visits = (st.visits || 0) + 1;
      st.lastVisitAt = now;
      const vid = sanitizeVisitorId(body?.visitorId);
      if (vid.length >= 4 && !st.visitorIds.includes(vid)) {
        st.visitorIds.push(vid);
        if (st.visitorIds.length > 10000) st.visitorIds.shift();
        st.uniqueVisitors = Math.max((st.uniqueVisitors || 0) + 1, st.visitorIds.length);
      }
    } else if (action === 'rice') {
      st.riceBowls = (st.riceBowls || 0) + 1;
      st.lastFeedAt = now;
    } else if (action === 'game') {
      const game = String(body?.game || '').trim();
      if (game !== 'gomoku' && game !== 'hockey') {
        return { status: 400, payload: { ok: false, error: '仅支持统计 gomoku 或 hockey 游玩次数' } };
      }
      st.gamePlays[game] = (st.gamePlays[game] || 0) + 1;
    } else if (action !== 'read') {
      return { status: 400, payload: { ok: false, error: '无效统计动作' } };
    }

    if (action !== 'read') {
      st.updatedAt = now;
      await persistJson(getStatsFilePath(house.id), st);
    }

    return {
      status: 200,
      payload: {
        ok: true,
        houseId: house.id,
        ...publicStatsFromRecord(st),
      },
    };
  }

  async function getHouseGuestbook(rawId, filterRole, viewerIdRaw) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const gb = loadGuestbook(house.id);
    const viewerId = sanitizeVisitorId(viewerIdRaw);
    let notes = (gb.notes || []).slice(0, 80).map((n) => normalizeGuestbookNote(n, viewerId));
    if (filterRole && ROLE_DEFAULTS[filterRole]) {
      notes = notes.filter((n) => n.role === filterRole);
    }
    if (house.id === '001') {
      notes = await addPublicOwnerReplies(DATA_DIR, 'guestbook', notes);
    }
    return { status: 200, payload: { ok: true, houseId: house.id, notes } };
  }

  async function postHouseGuestbook(rawId, body) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const role = ROLE_DEFAULTS[body?.role] ? body.role : inferRoleFromLegacy(body || {});
    const rawAuthor = String(body?.author ?? body?.nickname ?? '').trim().slice(0, 16);
    const author = rawAuthor || ROLE_DEFAULTS[role].defaultAuthor;
    const message = String(body?.message || '').trim().replace(/\s+/g, ' ');
    const viewerId = sanitizeVisitorId(body?.visitorId);
    const allowedColors = ['cream', 'blue', 'mint', 'peach'];
    const color = allowedColors.includes(body?.color) ? body.color : allowedColors[Math.floor(Math.random() * allowedColors.length)];

    if (message.length < 2 || message.length > 100) {
      return { status: 400, payload: { ok: false, error: '留言字数请保持在 2 ~ 100 字之间哦～' } };
    }
    if (containsSensitiveOrUrl(message) || containsSensitiveOrUrl(author)) {
      return { status: 400, payload: { ok: false, error: '留言包含不适宜词汇或网址链接，请换一句暖心的话吧～' } };
    }

    const gb = loadGuestbook(house.id);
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
    gb.notes = [note, ...(gb.notes || [])].slice(0, 120);
    await persistJson(getGuestbookFilePath(house.id), gb);

    let notes = gb.notes.slice(0, 80).map((n) => normalizeGuestbookNote(n, viewerId));
    if (house.id === '001') {
      notes = await addPublicOwnerReplies(DATA_DIR, 'guestbook', notes);
    }
    return {
      status: 200,
      payload: {
        ok: true,
        houseId: house.id,
        note: normalizeGuestbookNote(note, viewerId),
        notes,
      },
    };
  }

  async function likeHouseGuestbook(rawId, body) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const id = String(body?.id || '').trim();
    const vid = sanitizeVisitorId(body?.visitorId, 'anon_default');
    const gb = loadGuestbook(house.id);
    const note = (gb.notes || []).find((n) => n.id === id);
    if (!note) return { status: 404, payload: { ok: false, error: '未找到该条留言便签' } };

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
    await persistJson(getGuestbookFilePath(house.id), gb);
    return { status: 200, payload: { ok: true, id: note.id, likes: note.likes, likedByMe } };
  }

  function sanitizePublicMail(m, isOwner) {
    return {
      id: m.id,
      fromHouseId: m.fromHouseId || null,
      fromName: m.fromName || '串门小鱼',
      paper: VALID_PAPERS.has(m.paper) ? m.paper : 'seasalt',
      visibility: m.visibility === 'public' ? 'public' : 'private',
      message: String(m.message || ''),
      isMayorNotice: Boolean(m.isMayorNotice),
      replyToMailId: m.replyToMailId || null,
      repliedByOwner: Boolean(m.repliedByOwner),
      ...(isOwner ? { read: Boolean(m.read) } : {}),
      createdAt: m.createdAt,
    };
  }

  function getHouseMailbox(rawId, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const isOwner = checkOwnerAccess(house, req);
    const mb = loadMailbox(house.id);
    const visible = isOwner ? mb.mails : mb.mails.filter((m) => m.visibility === 'public');
    return {
      status: 200,
      payload: {
        ok: true,
        houseId: house.id,
        isOwner,
        unreadCount: isOwner ? mb.mails.filter((m) => !m.read).length : 0,
        mails: visible.map((m) => sanitizePublicMail(m, isOwner)),
      },
    };
  }

  async function sendHouseMail(rawId, body, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const ip = getClientIp(req);
    if (!checkAndRecordIpQuota('mail', ip, 40, 60 * 60 * 1000)) {
      return { status: 429, payload: { ok: false, error: '寄信太快啦，请稍等几分钟再投递明信片～' } };
    }

    const message = String(body?.message || '').trim().replace(/\s+/g, ' ');
    if (message.length < 1 || message.length > 300) {
      return { status: 400, payload: { ok: false, error: '明信片内容请控制在 1 ~ 300 字之间' } };
    }
    if (containsSensitiveOrUrl(message)) {
      return { status: 400, payload: { ok: false, error: '明信片包含不适宜词汇或网址链接，请修改后投递～' } };
    }

    const paper = VALID_PAPERS.has(body?.paper) ? body.paper : 'seasalt';
    const visibility = body?.visibility === 'public' ? 'public' : 'private';

    const senderHouse = resolveAuthenticatedHouse(req);
    let fromHouseId = null;
    let fromName = '';
    if (senderHouse) {
      fromHouseId = senderHouse.id;
      fromName = senderHouse.fishName;
    } else {
      const guestName = String(body?.fromName || '').trim().slice(0, 16);
      if (guestName && containsSensitiveOrUrl(guestName)) {
        return { status: 400, payload: { ok: false, error: '署名包含不适宜词汇或链接' } };
      }
      fromName = guestName || '串门小鱼';
    }

    const mail = {
      id: 'ml_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      fromHouseId,
      fromName,
      paper,
      visibility,
      message,
      isMayorNotice: false,
      replyToMailId: null,
      repliedByOwner: false,
      read: false,
      createdAt: new Date().toISOString(),
    };

    const mb = loadMailbox(house.id);
    mb.mails = [mail, ...mb.mails].slice(0, 200);
    await Promise.all([
      persistJson(getMailboxFilePath(house.id), mb),
      persistJson(SECRETS_PATH, secretsDb),
    ]);

    return {
      status: 200,
      payload: {
        ok: true,
        mail: sanitizePublicMail(mail, true),
        message: `📮 明信片已投递进 #${house.id} 的鱼邮筒！`,
      },
    };
  }

  async function markMailboxRead(rawId, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '需要屋主权限' } };
    }
    const mb = loadMailbox(house.id);
    let changed = false;
    for (const m of mb.mails) {
      if (!m.read) {
        m.read = true;
        changed = true;
      }
    }
    if (changed) await persistJson(getMailboxFilePath(house.id), mb);
    return { status: 200, payload: { ok: true, unreadCount: 0 } };
  }

  async function toggleMailVisibility(rawId, mailId, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '需要屋主权限' } };
    }
    const mb = loadMailbox(house.id);
    const mail = mb.mails.find((m) => m.id === mailId);
    if (!mail) return { status: 404, payload: { ok: false, error: '明信片不存在' } };
    mail.visibility = mail.visibility === 'public' ? 'private' : 'public';
    mail.read = true;
    await persistJson(getMailboxFilePath(house.id), mb);
    return { status: 200, payload: { ok: true, mail: sanitizePublicMail(mail, true) } };
  }

  async function deleteMail(rawId, mailId, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '需要屋主权限' } };
    }
    const mb = loadMailbox(house.id);
    const before = mb.mails.length;
    mb.mails = mb.mails.filter((m) => m.id !== mailId);
    if (mb.mails.length === before) return { status: 404, payload: { ok: false, error: '明信片不存在' } };
    await persistJson(getMailboxFilePath(house.id), mb);
    return { status: 200, payload: { ok: true, unreadCount: mb.mails.filter((m) => !m.read).length } };
  }

  async function replyToMail(rawId, mailId, body, req) {
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!checkOwnerAccess(house, req)) {
      return { status: 401, payload: { ok: false, error: '需要屋主权限才能一键回信' } };
    }
    const mb = loadMailbox(house.id);
    const mail = mb.mails.find((m) => m.id === mailId);
    if (!mail) return { status: 404, payload: { ok: false, error: '未找到原明信片' } };
    if (!mail.fromHouseId) {
      return { status: 400, payload: { ok: false, error: '该明信片为未登录门牌访客投递，无法投递回信' } };
    }
    const targetHouse = findHouse(mail.fromHouseId);
    if (!targetHouse) return { status: 404, payload: { ok: false, error: '发件人门牌已不存在' } };

    const message = String(body?.message || '').trim().replace(/\s+/g, ' ');
    if (message.length < 1 || message.length > 300) {
      return { status: 400, payload: { ok: false, error: '回信内容请保持在 1 ~ 300 字之间' } };
    }
    if (containsSensitiveOrUrl(message)) {
      return { status: 400, payload: { ok: false, error: '回信包含不适宜词汇或网址链接' } };
    }

    const paper = VALID_PAPERS.has(body?.paper) ? body.paper : (mail.paper || 'seasalt');
    const targetMb = loadMailbox(targetHouse.id);
    const replyMail = {
      id: 'ml_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      fromHouseId: house.id,
      fromName: house.fishName,
      paper,
      visibility: 'private',
      message,
      isMayorNotice: false,
      replyToMailId: mail.id,
      repliedByOwner: false,
      read: false,
      createdAt: new Date().toISOString(),
    };
    targetMb.mails = [replyMail, ...targetMb.mails].slice(0, 200);
    mail.read = true;
    mail.repliedByOwner = true;

    await Promise.all([
      persistJson(getMailboxFilePath(house.id), mb),
      persistJson(getMailboxFilePath(targetHouse.id), targetMb),
    ]);

    return {
      status: 200,
      payload: {
        ok: true,
        sentToHouseId: targetHouse.id,
        replyMail: sanitizePublicMail(replyMail, true),
        message: `📮 已把回信投递到 #${targetHouse.id} ${targetHouse.fishName} 的鱼邮筒！`,
      },
    };
  }

  function getMayorDashboard(req) {
    if (!isMayorRequest(req)) {
      return { status: 401, payload: { ok: false, error: '村长密钥（X-Mayor-Key）校验失败' } };
    }
    const pendingList = housesDb.houses
      .filter((h) => Boolean(h.pendingDecor))
      .map((h) => ({
        houseId: h.id,
        fishName: h.fishName,
        pendingDecor: h.pendingDecor,
      }));
    return {
      status: 200,
      payload: {
        ok: true,
        config: {
          nextHouseNum: config.nextHouseNum,
          forceModeration: Boolean(config.forceModeration),
          totalHouses: housesDb.houses.length,
          autoModerationActive: shouldModerateNewUpload(),
          pioneerRemaining: Math.max(0, 101 - config.nextHouseNum),
        },
        houses: housesDb.houses.map((h) => ({
          ...toPublicHouse(h, true),
          stats: publicStatsFromRecord(loadHouseStats(h.id)),
          unreadMailCount: getUnreadMailCount(h.id),
        })),
        wishes: wishesDb.wishes,
        pendingList,
      },
    };
  }

  async function mayorDeliverGlb(rawId, body, req) {
    if (!isMayorRequest(req)) {
      return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    }
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '目标门牌不存在' } };

    const target = body?.target === 'host' ? 'host' : 'prop';
    const slot = VALID_SLOTS.has(body?.slot) ? body.slot : 'rug_spot';
    const scale = Math.max(0.25, Math.min(3.0, Number(body?.scale) || 1.0));
    const rotY = Number.isFinite(Number(body?.rotY)) ? Number(body.rotY) : 0;
    const label = String(body?.label || (target === 'host' ? '定制守屋角色' : '定制家居摆件')).trim().slice(0, 28);
    const note = String(body?.note || '').trim().slice(0, 220);

    const buf = decodeBase64Payload(body?.glbBase64 || body?.dataUrl);
    const v = validateGlbBuffer(buf, 10 * 1024 * 1024, '交付 .glb');
    if (!v.ok) return { status: 400, payload: { ok: false, error: v.error } };

    const url = await saveUploadFile(house.id, target === 'host' ? 'mayor_host' : `mayor_${slot}`, 'glb', buf);
    const now = new Date().toISOString();

    if (target === 'host') {
      house.avatarType = 'custom_glb';
      house.customAvatar = { url, scale, rotY, label, updatedAt: now };
    } else {
      const rest = (house.customProps || []).filter((p) => p.slot !== slot);
      rest.push({ slot, url, scale, rotY, label, fromMayor: true, updatedAt: now });
      house.customProps = rest;
    }
    house.updatedAt = now;

    if (body?.wishId) {
      const w = wishesDb.wishes.find((item) => item.id === body.wishId);
      if (w) {
        w.status = 'delivered';
        w.deliveredAt = now;
      }
    } else {
      const pendingWishes = wishesDb.wishes.filter((w) => w.houseId === house.id && w.status === 'pending');
      if (pendingWishes.length === 1) {
        pendingWishes[0].status = 'delivered';
        pendingWishes[0].deliveredAt = now;
      }
    }

    const slotLabels = {
      sofa_spot: '圆窝旁',
      desk_spot: '书桌旁',
      rug_spot: '地毯边',
      window_spot: '窗边看海处',
    };
    const mailMessage = note || (target === 'host'
      ? `🎉 大肥鱼已为你送达专属 3D 守屋角色「${label}」，快回 #${house.id} 小屋看看吧！`
      : `🎁 大肥鱼已把专属 3D 家居摆件「${label}」放在你的 ${slotLabels[slot] || slot}，快回 #${house.id} 小屋欣赏吧！`);

    const mb = loadMailbox(house.id);
    const noticeMail = {
      id: 'ml_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex'),
      fromHouseId: '001',
      fromName: '大肥鱼',
      paper: 'seasalt',
      visibility: 'private',
      message: mailMessage,
      isMayorNotice: true,
      replyToMailId: null,
      repliedByOwner: false,
      read: false,
      createdAt: now,
    };
    mb.mails = [noticeMail, ...mb.mails].slice(0, 200);

    await Promise.all([
      persistJson(HOUSES_PATH, housesDb),
      persistJson(WISHES_PATH, wishesDb),
      persistJson(getMailboxFilePath(house.id), mb),
    ]);

    return {
      status: 200,
      payload: {
        ok: true,
        house: toPublicHouse(house, true),
        noticeMail: sanitizePublicMail(noticeMail, true),
        message: `✅ 已直传投递到 #${house.id} 并发送邮筒送达明信片！`,
      },
    };
  }

  async function mayorResetStandard(rawId, req) {
    if (!isMayorRequest(req)) return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    house.avatarType = 'standard_3d';
    house.standeeUrl = '';
    house.standeeRemoveBg = false;
    house.customAvatar = null;
    house.photoWall = [];
    house.customProps = [];
    house.pendingDecor = null;
    house.moderationStatus = 'live';
    house.avatarThumbUrl = PRESET_THUMBS[house.num % PRESET_THUMBS.length];
    house.updatedAt = new Date().toISOString();
    await persistJson(HOUSES_PATH, housesDb);
    return { status: 200, payload: { ok: true, house: toPublicHouse(house, true), message: `已将 #${house.id} 重置为标准版` } };
  }

  async function mayorResetPin(rawId, body, req) {
    if (!isMayorRequest(req)) return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    const customPin = String(body?.pin || '').trim();
    const newPin = (customPin.length >= 4 && customPin.length <= 6 && !/\s/.test(customPin))
      ? customPin
      : String(1000 + crypto.randomInt(9000));
    secretsDb.pins[house.id] = hashPin(newPin);
    invalidateHouseTokens(house.id);
    await persistJson(SECRETS_PATH, secretsDb);
    return { status: 200, payload: { ok: true, houseId: house.id, newPin, message: `#${house.id} 回家口令已重置为 ${newPin}` } };
  }

  async function mayorToggleHidden(rawId, req) {
    if (!isMayorRequest(req)) return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (house.id === '001') return { status: 400, payload: { ok: false, error: '1 号海盐小屋不可隐藏' } };
    house.hidden = !house.hidden;
    house.updatedAt = new Date().toISOString();
    await persistJson(HOUSES_PATH, housesDb);
    return { status: 200, payload: { ok: true, houseId: house.id, hidden: house.hidden, house: toPublicHouse(house, true) } };
  }

  async function mayorModerationDecision(rawId, approve, req) {
    if (!isMayorRequest(req)) return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    const house = findHouse(rawId);
    if (!house) return { status: 404, payload: { ok: false, error: '小屋不存在' } };
    if (!house.pendingDecor) return { status: 400, payload: { ok: false, error: '该房屋没有待审核内容' } };
    if (approve) {
      applyDecorPatchToHouse(house, house.pendingDecor);
      house.pendingDecor = null;
      house.moderationStatus = 'live';
    } else {
      house.pendingDecor = null;
      house.moderationStatus = 'live';
      house.updatedAt = new Date().toISOString();
    }
    await persistJson(HOUSES_PATH, housesDb);
    return { status: 200, payload: { ok: true, house: toPublicHouse(house, true) } };
  }

  async function mayorSetModerationMode(body, req) {
    if (!isMayorRequest(req)) return { status: 401, payload: { ok: false, error: '村长密钥校验失败' } };
    config.forceModeration = Boolean(body?.forceModeration);
    await persistJson(CONFIG_PATH, config);
    return {
      status: 200,
      payload: {
        ok: true,
        forceModeration: config.forceModeration,
        autoModerationActive: shouldModerateNewUpload(),
      },
    };
  }

  function resolveUploadPath(rawId, rawFile) {
    const houseId = normalizeHouseId(rawId);
    if (!houseId) return null;
    const file = String(rawFile || '');
    if (!/^[A-Za-z0-9_.-]+\.(webp|glb)$/.test(file) || file.includes('..')) return null;
    const houseDir = path.resolve(UPLOADS_DIR, houseId);
    const full = path.resolve(houseDir, file);
    if (!full.startsWith(houseDir + path.sep)) return null;
    return full;
  }

  return {
    getOverviewPayload,
    claimHouse,
    loginHouse,
    getMe,
    getHouseDetail,
    decorateHouse,
    submitWish3d,
    recordHouseStats,
    getHouseGuestbook,
    postHouseGuestbook,
    likeHouseGuestbook,
    getHouseMailbox,
    sendHouseMail,
    markMailboxRead,
    toggleMailVisibility,
    deleteMail,
    replyToMail,
    getMayorDashboard,
    mayorDeliverGlb,
    mayorResetStandard,
    mayorResetPin,
    mayorToggleHidden,
    mayorModerationDecision,
    mayorSetModerationMode,
    resolveUploadPath,
  };
}
