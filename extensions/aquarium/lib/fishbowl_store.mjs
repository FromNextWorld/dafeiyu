/**
 * Fishbowl Store — Real-Device Projection, Anti-Impersonation Actor Ledger,
 * Room Mailbox + Echo Wall, and 14-Snapshot Mind Backup Vault.
 * Zero AI on server; zero external dependencies.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const VALID_ACTIVITIES = new Set([
  'playing_game',
  'in_room_free',
  'browsing_social',
  'thinking_diary',
  'eating',
  'resting',
]);

export const VALID_MAILBOX_KINDS = new Set([
  'gomoku_result',
  'hockey_result',
  'rice_feed',
  'game_tip',
  'game_dare',
  'dance_watch',
  'guestbook_note',
  'suggestion_note',
]);

export const VALID_MOODS = new Set(['day', 'sunset', 'night', 'soft']);

const ACTIVITY_PROJECTION = {
  playing_game: {
    pose: 'hold_pad',
    defaultMood: 'day',
    defaultLabel: '在用专属手机打游戏',
  },
  browsing_social: {
    pose: 'hold_pad',
    defaultMood: 'day',
    defaultLabel: '在手机上刷动态看评论',
  },
  thinking_diary: {
    pose: 'think',
    defaultMood: 'day',
    defaultLabel: '发呆写日记中',
  },
  eating: {
    pose: 'hold_eat',
    defaultMood: 'day',
    defaultLabel: '在吃热乎米饭补能量',
  },
  resting: {
    pose: 'sleep',
    defaultMood: 'night',
    defaultLabel: '窝在圆窝旁小憩中',
  },
  in_room_free: {
    pose: 'idle',
    defaultMood: 'day',
    defaultLabel: '在海盐小屋溜达',
  },
};

const OFFLINE_HEADLINE = '希希睡着了（手机没开机），有事塞邮筒，醒了再看';
const MAX_THOUGHTS = 30;
const MAX_MAILBOX = 300;
const MAX_ECHO_WALL = 30;
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_BACKUP_KEEP = 14;

function clampInt(n, min = 0, max = 1000000) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function cleanText(raw, maxLen = 160) {
  return String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeId(raw, maxLen = 64) {
  return String(raw ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, maxLen);
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function timingSafeStrEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b || ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function emptyActorStats(nowIso) {
  return {
    visits: 0,
    gomokuWins: 0,
    gomokuLosses: 0,
    hockeyWins: 0,
    hockeyLosses: 0,
    riceFed: 0,
    tipsSent: 0,
    daresSent: 0,
    dancesWatched: 0,
    xixiRepliesCount: 0,
    lastSeenAt: nowIso || new Date().toISOString(),
  };
}

function normalizeActorStats(raw, fallbackIso) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    visits: clampInt(s.visits, 0),
    gomokuWins: clampInt(s.gomokuWins, 0),
    gomokuLosses: clampInt(s.gomokuLosses, 0),
    hockeyWins: clampInt(s.hockeyWins, 0),
    hockeyLosses: clampInt(s.hockeyLosses, 0),
    riceFed: clampInt(s.riceFed, 0),
    tipsSent: clampInt(s.tipsSent, 0),
    daresSent: clampInt(s.daresSent, 0),
    dancesWatched: clampInt(s.dancesWatched, 0),
    xixiRepliesCount: clampInt(s.xixiRepliesCount, 0),
    lastSeenAt: cleanText(s.lastSeenAt, 40) || fallbackIso || new Date().toISOString(),
  };
}

export function buildActorSummaryText(stats) {
  const s = stats || {};
  return [
    `累计来访 ${s.visits || 0} 次`,
    `五子棋 ${s.gomokuWins || 0} 胜 ${s.gomokuLosses || 0} 负`,
    `冰球 ${s.hockeyWins || 0} 胜 ${s.hockeyLosses || 0} 负`,
    `喂饭 ${s.riceFed || 0} 碗`,
    `锦囊 ${s.tipsSent || 0} 次`,
    `赌约 ${s.daresSent || 0} 次`,
    `希希已回 ${s.xixiRepliesCount || 0} 次`,
  ].join(' · ');
}

function sanitizeGameStatus(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const gameName = cleanText(raw.gameName, 40);
  const streakText = cleanText(raw.streakText, 48);
  const lastMatchSummary = cleanText(raw.lastMatchSummary, 140);
  const winsToday = clampInt(raw.winsToday, 0, 9999);
  const lossesToday = clampInt(raw.lossesToday, 0, 9999);
  const energyLeftPct = raw.energyLeftPct == null ? null : clampInt(raw.energyLeftPct, 0, 100);
  if (!gameName && !streakText && !lastMatchSummary && energyLeftPct === null) return null;
  return {
    gameName,
    streakText,
    winsToday,
    lossesToday,
    energyLeftPct,
    lastMatchSummary,
  };
}

function sanitizeThought(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const text = cleanText(raw.text, 240);
  if (!text) return null;
  const ts = cleanText(raw.ts, 40) || new Date().toISOString();
  const source = cleanText(raw.source, 32) || 'phone_observer';
  const kind = cleanText(raw.kind, 32) || 'diary';
  const id = sanitizeId(raw.id, 64) || ('th_' + sha256Hex(`${ts}|${kind}|${text}|${fallbackIdx}`).slice(0, 12));
  return { id, ts, source, kind, text };
}

function createDefaultState() {
  return {
    version: 1,
    device: {
      deviceLabel: '希希的专属安卓手机',
      lastHeartbeatAt: null,
      activity: 'in_room_free',
      activityLabel: '',
      reportedMood: null,
      gameStatus: null,
      observerThoughts: [],
    },
    actors: {},
    mailbox: [],
    echoWall: [],
    lastBackup: null,
  };
}

export function createFishbowlStore({
  dataDir,
  heartbeatTtlMs = 120000,
  containsSensitiveOrUrl = () => false,
  onSyncOwnerReply = null,
}) {
  const DATA_DIR = path.resolve(dataDir);
  const STATE_PATH = path.join(DATA_DIR, 'fishbowl_state.json');
  const TOKEN_PATH = path.join(DATA_DIR, '.fishbowl_device_token');
  const BACKUP_DIR = path.join(DATA_DIR, 'mind-backups');
  const BACKUP_MANIFEST_PATH = path.join(BACKUP_DIR, 'manifest.json');
  const ttlMs = Math.max(1000, Number(heartbeatTtlMs) || 120000);

  let writeChain = Promise.resolve();

  function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  function resolveDeviceToken() {
    const envTok = String(undefined || '').trim();
    if (envTok) return envTok;
    ensureDir(DATA_DIR);
    if (fs.existsSync(TOKEN_PATH)) {
      const existing = fs.readFileSync(TOKEN_PATH, 'utf8').trim();
      if (existing.length >= 16) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    const tmp = `${TOKEN_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, generated + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, TOKEN_PATH);
    try { fs.chmodSync(TOKEN_PATH, 0o600); } catch {}
    return generated;
  }

  const deviceToken = resolveDeviceToken();

  function verifyDeviceBearer(authHeader) {
    const raw = String(authHeader || '').trim();
    const m = raw.match(/^Bearer\s+(.+)$/i);
    if (!m) return false;
    const provided = m[1].trim();
    if (!provided) return false;
    return timingSafeStrEqual(provided, deviceToken);
  }

  function loadState() {
    ensureDir(DATA_DIR);
    if (!fs.existsSync(STATE_PATH)) {
      const init = createDefaultState();
      fs.writeFileSync(STATE_PATH, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      const def = createDefaultState();
      const dev = parsed.device && typeof parsed.device === 'object' ? parsed.device : {};
      const actors = {};
      if (parsed.actors && typeof parsed.actors === 'object') {
        for (const [k, a] of Object.entries(parsed.actors)) {
          if (!a || typeof a !== 'object') continue;
          const actorId = sanitizeId(a.actorId || k, 48);
          if (!actorId) continue;
          const nickname = cleanText(a.nickname, 16) || '访客';
          actors[actorId] = {
            actorId,
            nickname,
            nicknameLower: nickname.toLowerCase(),
            hasPasscode: Boolean(a.hasPasscode && a.passcodeHash && a.passcodeSalt),
            passcodeSalt: String(a.passcodeSalt || ''),
            passcodeHash: String(a.passcodeHash || ''),
            visitorIds: Array.isArray(a.visitorIds)
              ? [...new Set(a.visitorIds.map((v) => sanitizeId(v, 64)).filter(Boolean))].slice(-30)
              : [],
            createdAt: cleanText(a.createdAt, 40) || new Date().toISOString(),
            stats: normalizeActorStats(a.stats, a.createdAt),
          };
        }
      }
      return {
        version: 1,
        device: {
          deviceLabel: cleanText(dev.deviceLabel, 40) || def.device.deviceLabel,
          lastHeartbeatAt: dev.lastHeartbeatAt || null,
          activity: VALID_ACTIVITIES.has(dev.activity) ? dev.activity : 'in_room_free',
          activityLabel: cleanText(dev.activityLabel, 80),
          reportedMood: VALID_MOODS.has(dev.reportedMood) ? dev.reportedMood : null,
          gameStatus: sanitizeGameStatus(dev.gameStatus),
          observerThoughts: Array.isArray(dev.observerThoughts)
            ? dev.observerThoughts.map((t, i) => sanitizeThought(t, i)).filter(Boolean).slice(0, MAX_THOUGHTS)
            : [],
        },
        actors,
        mailbox: Array.isArray(parsed.mailbox) ? parsed.mailbox.slice(0, MAX_MAILBOX) : [],
        echoWall: Array.isArray(parsed.echoWall) ? parsed.echoWall.slice(0, MAX_ECHO_WALL) : [],
        lastBackup: parsed.lastBackup && typeof parsed.lastBackup === 'object' ? parsed.lastBackup : null,
      };
    } catch {
      return createDefaultState();
    }
  }

  const state = loadState();
  const rateBuckets = new Map();
  let liveCache = { atMs: 0, payload: null, expiresAtMs: 0 };

  function invalidateLiveCache() {
    liveCache = { atMs: 0, payload: null, expiresAtMs: 0 };
  }

  function queueWrite(fn) {
    writeChain = writeChain.then(fn).catch((err) => {
      console.error('[fishbowl-store] persist error:', err);
    });
    return writeChain;
  }

  function persistState() {
    const payload = JSON.stringify(state, null, 2);
    return queueWrite(async () => {
      ensureDir(DATA_DIR);
      const tmp = `${STATE_PATH}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, payload, 'utf8');
      await fsp.rename(tmp, STATE_PATH);
    });
  }

  function signActorToken(actorId) {
    return crypto.createHmac('sha256', deviceToken).update(`actor:${actorId}`).digest('hex').slice(0, 32);
  }

  function verifyActorToken(actorId, token) {
    if (!actorId || !token) return false;
    return timingSafeStrEqual(String(token).trim(), signActorToken(actorId));
  }

  function toPublicActor(actor) {
    return {
      actorId: actor.actorId,
      nickname: actor.nickname,
      hasPasscode: Boolean(actor.hasPasscode),
      stats: { ...actor.stats },
      summaryText: buildActorSummaryText(actor.stats),
    };
  }

  function verifyActorPasscode(passcode, actor) {
    if (!actor || !actor.hasPasscode || !actor.passcodeSalt || !actor.passcodeHash) return false;
    const candidate = sha256Hex(`${actor.passcodeSalt}:${passcode}`);
    return timingSafeStrEqual(candidate, actor.passcodeHash);
  }

  function findActorByVisitorId(visitorId) {
    const vid = sanitizeId(visitorId, 64);
    if (!vid) return null;
    const all = Object.values(state.actors);
    // Prefer passcoded actor linked to this visitorId, else un-passcoded actor linked to visitorId
    let fallback = null;
    for (let i = all.length - 1; i >= 0; i--) {
      const a = all[i];
      if (a.visitorIds.includes(vid)) {
        if (a.hasPasscode) return a;
        if (!fallback) fallback = a;
      }
    }
    return fallback;
  }

  function buildLivePayload(nowMs = Date.now()) {
    const dev = state.device;
    const hbMs = dev.lastHeartbeatAt ? Date.parse(dev.lastHeartbeatAt) : NaN;
    const ageMs = Number.isFinite(hbMs) ? Math.max(0, nowMs - hbMs) : Infinity;
    const isAwake = Boolean(dev.lastHeartbeatAt) && ageMs <= ttlMs;

    const activity = isAwake ? dev.activity : 'sleeping_offline';
    const proj = isAwake
      ? (ACTIVITY_PROJECTION[activity] || ACTIVITY_PROJECTION.in_room_free)
      : { pose: 'sleep', defaultMood: 'night', defaultLabel: OFFLINE_HEADLINE };

    let autoMood = proj.defaultMood;
    if (isAwake && activity !== 'resting' && VALID_MOODS.has(dev.reportedMood)) {
      autoMood = dev.reportedMood;
    }

    const statusHeadline = isAwake
      ? (dev.activityLabel || proj.defaultLabel)
      : OFFLINE_HEADLINE;

    const thoughts = (dev.observerThoughts || []).slice(0, 8);
    const pendingCount = state.mailbox.reduce((n, m) => n + (m.status === 'pending' ? 1 : 0), 0);
    const echoWall = state.echoWall.slice(0, 15).map((e) => ({
      id: e.id,
      mailboxId: e.mailboxId,
      ts: e.ts,
      actorId: e.actorId,
      actorNickname: e.actorNickname,
      kind: e.kind,
      summary: e.summary,
      status: e.status,
      replyText: e.replyText,
      moodTag: e.moodTag || '',
    }));

    const lastBackupAt = state.lastBackup
      ? {
          at: state.lastBackup.at,
          bytes: state.lastBackup.bytes,
          sha256Prefix: String(state.lastBackup.sha256 || '').slice(0, 12),
          keptCount: clampInt(state.lastBackup.keptCount, 0, MAX_BACKUP_KEEP),
        }
      : null;

    return {
      ok: true,
      serverNow: new Date(nowMs).toISOString(),
      heartbeatTtlMs: ttlMs,
      isAwake,
      effectiveState: isAwake ? activity : 'sleeping_offline',
      activity: isAwake ? activity : 'sleeping_offline',
      pose: proj.pose,
      autoMood,
      statusHeadline,
      deviceLabel: dev.deviceLabel,
      lastHeartbeatAt: dev.lastHeartbeatAt,
      heartbeatAgeMs: Number.isFinite(ageMs) ? ageMs : null,
      gameStatus: dev.gameStatus,
      latestThought: thoughts[0] || null,
      observerThoughts: thoughts,
      echoWall,
      pendingMailboxCount: pendingCount,
      lastBackupAt,
    };
  }

  function getLiveSnapshot() {
    const now = Date.now();
    if (liveCache.payload && now < liveCache.expiresAtMs) {
      return liveCache.payload;
    }
    const payload = buildLivePayload(now);
    const devHbMs = state.device.lastHeartbeatAt ? Date.parse(state.device.lastHeartbeatAt) : NaN;
    const ttlExpireAt = Number.isFinite(devHbMs) ? (devHbMs + ttlMs) : Infinity;
    liveCache = {
      atMs: now,
      payload,
      expiresAtMs: Math.min(now + 2000, ttlExpireAt),
    };
    return payload;
  }

  async function recordHeartbeat(body = {}) {
    const activity = String(body.activity || '').trim();
    if (!VALID_ACTIVITIES.has(activity)) {
      throw Object.assign(new Error(`无效 activity，允许值: ${Array.from(VALID_ACTIVITIES).join(', ')}`), { statusCode: 400 });
    }
    const nowIso = new Date().toISOString();
    const dev = state.device;
    dev.lastHeartbeatAt = nowIso;
    dev.activity = activity;
    dev.activityLabel = cleanText(body.activityLabel, 80) || ACTIVITY_PROJECTION[activity].defaultLabel;
    if (body.deviceLabel !== undefined) {
      const lbl = cleanText(body.deviceLabel, 40);
      if (lbl) dev.deviceLabel = lbl;
    }
    if (body.reportedMood !== undefined) {
      const m = String(body.reportedMood || '').trim();
      dev.reportedMood = VALID_MOODS.has(m) ? m : null;
    }
    if (body.gameStatus !== undefined) {
      dev.gameStatus = sanitizeGameStatus(body.gameStatus);
    }

    if (Array.isArray(body.observerThoughts) && body.observerThoughts.length) {
      const merged = [...dev.observerThoughts];
      const byId = new Set(merged.map((t) => t.id));
      const bySig = new Set(merged.map((t) => `${t.kind}|${t.text}`));
      // Accept incoming newest-first or oldest-first; keep newest first sorted by ts desc
      const incoming = body.observerThoughts
        .map((t, i) => sanitizeThought(t, i))
        .filter(Boolean);
      for (const item of incoming) {
        const sig = `${item.kind}|${item.text}`;
        if (byId.has(item.id) || bySig.has(sig)) continue;
        byId.add(item.id);
        bySig.add(sig);
        merged.push(item);
      }
      merged.sort((a, b) => Date.parse(b.ts || 0) - Date.parse(a.ts || 0));
      dev.observerThoughts = merged.slice(0, MAX_THOUGHTS);
    }

    invalidateLiveCache();
    await persistState();
    return getLiveSnapshot();
  }

  async function bindActor(body = {}) {
    const nickname = cleanText(body.nickname, 16);
    if (!nickname) {
      throw Object.assign(new Error('请先填一个 1~16 字的昵称哦～'), { statusCode: 400 });
    }
    if (containsSensitiveOrUrl(nickname)) {
      throw Object.assign(new Error('昵称包含不适宜词汇或网址，请换一个昵称～'), { statusCode: 400 });
    }
    const visitorId = sanitizeId(body.visitorId, 64) || ('v_' + crypto.randomBytes(5).toString('hex'));
    const passcodeRaw = body.passcode == null ? '' : String(body.passcode).trim();
    const hasPasscodeInput = passcodeRaw.length > 0;
    if (hasPasscodeInput && !/^[A-Za-z0-9]{4,6}$/.test(passcodeRaw)) {
      throw Object.assign(new Error('熟人暗号请使用 4~6 位数字或字母（留空则仅绑定本机访客）'), { statusCode: 400 });
    }

    const nickLower = nickname.toLowerCase();
    const nowIso = new Date().toISOString();
    const allActors = Object.values(state.actors);
    const sameNickProtected = allActors.filter((a) => a.nicknameLower === nickLower && a.hasPasscode);

    let actor = null;
    let matchedByPasscode = false;
    let crossDeviceMatched = false;
    let impersonationGuarded = false;

    if (hasPasscodeInput) {
      // 1) Try matching an existing passcoded archive with same nickname + matching passcode
      for (const candidate of sameNickProtected) {
        if (verifyActorPasscode(passcodeRaw, candidate)) {
          actor = candidate;
          matchedByPasscode = true;
          crossDeviceMatched = !candidate.visitorIds.includes(visitorId);
          break;
        }
      }

      if (actor) {
        if (!actor.visitorIds.includes(visitorId)) {
          actor.visitorIds = [...actor.visitorIds, visitorId].slice(-30);
        }
        actor.nickname = nickname;
        actor.stats.lastSeenAt = nowIso;
        if (crossDeviceMatched) actor.stats.visits += 1;
      } else {
        // Did NOT match any protected archive with that passcode!
        if (sameNickProtected.length > 0) {
          impersonationGuarded = true;
        }
        // Check if this visitorId owns an un-passcoded local profile with same nickname and no collision
        const localUnprotected = !impersonationGuarded
          ? allActors.find((a) => !a.hasPasscode && a.nicknameLower === nickLower && a.visitorIds.includes(visitorId))
          : null;

        if (localUnprotected) {
          const salt = crypto.randomBytes(16).toString('hex');
          localUnprotected.hasPasscode = true;
          localUnprotected.passcodeSalt = salt;
          localUnprotected.passcodeHash = sha256Hex(`${salt}:${passcodeRaw}`);
          localUnprotected.nickname = nickname;
          localUnprotected.stats.lastSeenAt = nowIso;
          actor = localUnprotected;
          matchedByPasscode = true;
        } else {
          // Always allocate a brand-new independent actorId when passcode doesn't match an existing protected archive
          const actorId = 'act_' + crypto.randomBytes(5).toString('hex');
          const salt = crypto.randomBytes(16).toString('hex');
          const stats = emptyActorStats(nowIso);
          stats.visits = 1;
          actor = {
            actorId,
            nickname,
            nicknameLower: nickLower,
            hasPasscode: true,
            passcodeSalt: salt,
            passcodeHash: sha256Hex(`${salt}:${passcodeRaw}`),
            visitorIds: [visitorId],
            createdAt: nowIso,
            stats,
          };
          state.actors[actorId] = actor;
        }
      }
    } else {
      // No passcode submitted: NEVER match or reuse any passcoded archive!
      if (sameNickProtected.length > 0) {
        impersonationGuarded = true;
      }
      // Look ONLY for an un-passcoded actor bound to this exact visitorId
      const existingGuest = allActors.find(
        (a) => !a.hasPasscode && a.visitorIds.includes(visitorId) && (a.nicknameLower === nickLower || !impersonationGuarded)
      );
      if (existingGuest && (existingGuest.nicknameLower === nickLower || sameNickProtected.length === 0)) {
        existingGuest.nickname = nickname;
        existingGuest.nicknameLower = nickLower;
        existingGuest.stats.lastSeenAt = nowIso;
        actor = existingGuest;
      } else {
        const actorId = 'act_' + crypto.randomBytes(5).toString('hex');
        const stats = emptyActorStats(nowIso);
        stats.visits = 1;
        actor = {
          actorId,
          nickname,
          nicknameLower: nickLower,
          hasPasscode: false,
          passcodeSalt: '',
          passcodeHash: '',
          visitorIds: [visitorId],
          createdAt: nowIso,
          stats,
        };
        state.actors[actorId] = actor;
      }
    }

    await persistState();
    return {
      ok: true,
      actorId: actor.actorId,
      actorToken: signActorToken(actor.actorId),
      actor: toPublicActor(actor),
      matchedByPasscode,
      crossDeviceMatched,
      impersonationGuarded,
    };
  }

  function getActorProfile(actorId, visitorId) {
    const aid = sanitizeId(actorId, 48);
    if (aid && state.actors[aid]) {
      const a = state.actors[aid];
      const vid = sanitizeId(visitorId, 64);
      if (!vid || a.visitorIds.includes(vid)) {
        return toPublicActor(a);
      }
    }
    if (visitorId) {
      const a = findActorByVisitorId(visitorId);
      if (a) return toPublicActor(a);
    }
    return null;
  }

  async function recordActorVisit({ visitorId, actorId } = {}) {
    const aid = sanitizeId(actorId, 48);
    const vid = sanitizeId(visitorId, 64);
    let actor = (aid && state.actors[aid]) ? state.actors[aid] : null;
    if (actor && vid && !actor.visitorIds.includes(vid)) actor = null;
    if (!actor && vid) actor = findActorByVisitorId(vid);
    if (!actor) return null;
    actor.stats.visits += 1;
    actor.stats.lastSeenAt = new Date().toISOString();
    await persistState();
    return toPublicActor(actor);
  }

  function checkRateLimit(key, limit = 25, windowMs = 60000) {
    const now = Date.now();
    const bucket = rateBuckets.get(key) || [];
    const fresh = bucket.filter((ts) => now - ts < windowMs);
    if (fresh.length >= limit) {
      rateBuckets.set(key, fresh);
      return false;
    }
    fresh.push(now);
    rateBuckets.set(key, fresh);
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (!v.length || now - v[v.length - 1] > windowMs) rateBuckets.delete(k);
      }
    }
    return true;
  }

  function resolveActorForDrop({ actorId, visitorId, actorToken, nickname }) {
    const aid = sanitizeId(actorId, 48);
    const vid = sanitizeId(visitorId, 64);
    if (aid && state.actors[aid]) {
      const a = state.actors[aid];
      if (verifyActorToken(aid, actorToken) || (vid && a.visitorIds.includes(vid))) {
        return a;
      }
      // Reject spoofing attempt claiming someone else's actorId
      throw Object.assign(new Error('熟人档案校验失败，请重新绑定自己的昵称铭牌'), { statusCode: 403 });
    }
    if (vid) {
      const found = findActorByVisitorId(vid);
      if (found) return found;
      const fallbackNick = cleanText(nickname, 16) || '路过访客';
      const nowIso = new Date().toISOString();
      const guestId = 'act_' + sha256Hex(`guest:${vid}`).slice(0, 10);
      if (!state.actors[guestId]) {
        const stats = emptyActorStats(nowIso);
        stats.visits = 1;
        state.actors[guestId] = {
          actorId: guestId,
          nickname: fallbackNick,
          nicknameLower: fallbackNick.toLowerCase(),
          hasPasscode: false,
          passcodeSalt: '',
          passcodeHash: '',
          visitorIds: [vid],
          createdAt: nowIso,
          stats,
        };
      }
      return state.actors[guestId];
    }
    return null;
  }

  async function dropMailboxItem(input = {}, { skipRateLimit = false, rateKey = 'anon' } = {}) {
    const kind = String(input.kind || '').trim();
    if (!VALID_MAILBOX_KINDS.has(kind)) {
      throw Object.assign(new Error('不支持的邮筒投递类型'), { statusCode: 400 });
    }
    if (!skipRateLimit && !checkRateLimit(`mb:${rateKey}`, 30, 60000)) {
      throw Object.assign(new Error('投递太快啦，请稍等几秒再塞进鱼邮筒～'), { statusCode: 429 });
    }

    const summary = cleanText(input.summary, 120);
    const detail = cleanText(input.detail, 300);
    const rawNick = cleanText(input.nickname, 16);
    if (!summary) {
      throw Object.assign(new Error('请填写投递摘要内容'), { statusCode: 400 });
    }
    if (containsSensitiveOrUrl(summary) || containsSensitiveOrUrl(detail) || containsSensitiveOrUrl(rawNick)) {
      throw Object.assign(new Error('投递内容包含不适宜词汇或外部网址，请调整后再塞邮筒～'), { statusCode: 400 });
    }

    const actor = resolveActorForDrop({
      actorId: input.actorId,
      visitorId: input.visitorId,
      actorToken: input.actorToken,
      nickname: rawNick,
    });

    const nowIso = new Date().toISOString();
    const payload = input.payload && typeof input.payload === 'object' ? {
      game: cleanText(input.payload.game, 24) || undefined,
      winner: input.payload.winner == null ? undefined : clampInt(input.payload.winner, 0, 3),
      difficulty: cleanText(input.payload.difficulty, 24) || undefined,
      scoreText: cleanText(input.payload.scoreText, 48) || undefined,
      moves: input.payload.moves == null ? undefined : clampInt(input.payload.moves, 0, 400),
      note: cleanText(input.payload.note, 160) || undefined,
    } : undefined;

    if (actor) {
      const s = actor.stats;
      s.lastSeenAt = nowIso;
      if (kind === 'gomoku_result') {
        if (payload?.winner === 1) s.gomokuWins += 1;
        else if (payload?.winner === 2) s.gomokuLosses += 1;
      } else if (kind === 'hockey_result') {
        if (payload?.winner === 1) s.hockeyWins += 1;
        else if (payload?.winner === 2) s.hockeyLosses += 1;
      } else if (kind === 'rice_feed') {
        s.riceFed += 1;
      } else if (kind === 'game_tip') {
        s.tipsSent += 1;
      } else if (kind === 'game_dare') {
        s.daresSent += 1;
      } else if (kind === 'dance_watch') {
        s.dancesWatched += 1;
      }
    }

    const live = getLiveSnapshot();
    const item = {
      id: 'mb_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex'),
      ts: nowIso,
      actorId: actor ? actor.actorId : 'act_anon',
      actorNickname: actor ? actor.nickname : (rawNick || '路过访客'),
      hasPasscode: Boolean(actor && actor.hasPasscode),
      kind,
      summary,
      detail,
      ...(payload ? { payload } : {}),
      ...(input.sourceRef && typeof input.sourceRef === 'object' ? {
        sourceRef: {
          type: cleanText(input.sourceRef.type, 24),
          id: cleanText(input.sourceRef.id, 64),
        },
      } : {}),
      xixiStateAtDrop: live.effectiveState,
      gameStatusAtDrop: live.gameStatus,
      status: 'pending',
      replyText: '',
      moodTag: '',
      repliedAt: null,
    };

    const nextList = [item, ...state.mailbox];
    // Keep all pending items up to 200 and fill up to MAX_MAILBOX with recent settled items
    const pending = nextList.filter((m) => m.status === 'pending').slice(0, 200);
    const settled = nextList.filter((m) => m.status !== 'pending').slice(0, Math.max(0, MAX_MAILBOX - pending.length));
    state.mailbox = [...pending, ...settled].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));

    invalidateLiveCache();
    await persistState();
    return {
      ok: true,
      item: toPublicMailboxItem(item),
      actor: actor ? toPublicActor(actor) : null,
      live: getLiveSnapshot(),
    };
  }

  function toPublicMailboxItem(item) {
    return {
      id: item.id,
      ts: item.ts,
      actorId: item.actorId,
      actorNickname: item.actorNickname,
      hasPasscode: Boolean(item.hasPasscode),
      kind: item.kind,
      summary: item.summary,
      detail: item.detail,
      ...(item.payload ? { payload: item.payload } : {}),
      xixiStateAtDrop: item.xixiStateAtDrop,
      gameStatusAtDrop: item.gameStatusAtDrop,
      status: item.status,
      replyText: item.replyText || '',
      moodTag: item.moodTag || '',
      repliedAt: item.repliedAt || null,
    };
  }

  function getPublicMailbox(limit = 30) {
    const items = state.mailbox.slice(0, clampInt(limit, 1, 80)).map(toPublicMailboxItem);
    const pendingCount = state.mailbox.reduce((n, m) => n + (m.status === 'pending' ? 1 : 0), 0);
    return {
      ok: true,
      pendingCount,
      items,
      echoWall: state.echoWall.slice(0, 15),
    };
  }

  function getPendingMailboxForDevice() {
    const pending = state.mailbox
      .filter((m) => m.status === 'pending')
      .map((m) => {
        const actor = state.actors[m.actorId];
        const stats = actor ? { ...actor.stats } : emptyActorStats(m.ts);
        return {
          ...toPublicMailboxItem(m),
          actorStats: stats,
          actorSummaryText: buildActorSummaryText(stats),
        };
      });
    return {
      ok: true,
      count: pending.length,
      items: pending,
    };
  }

  async function replyMailboxItem(body = {}) {
    const id = sanitizeId(body.id, 64);
    if (!id) {
      throw Object.assign(new Error('缺少邮筒条目 id'), { statusCode: 400 });
    }
    const item = state.mailbox.find((m) => m.id === id);
    if (!item) {
      throw Object.assign(new Error('未找到对应的邮筒条目'), { statusCode: 404 });
    }
    const status = String(body.status || 'replied').trim();
    if (status !== 'digested' && status !== 'replied') {
      throw Object.assign(new Error('status 仅支持 digested 或 replied'), { statusCode: 400 });
    }
    const replyText = cleanText(body.replyText, 240);
    if (status === 'replied' && !replyText) {
      throw Object.assign(new Error('status=replied 时 replyText 不能为空'), { statusCode: 400 });
    }
    const moodTag = cleanText(body.moodTag, 24);
    const wasPending = item.status === 'pending';
    const nowIso = new Date().toISOString();

    item.status = status;
    item.replyText = replyText;
    item.moodTag = moodTag;
    item.repliedAt = nowIso;

    const actor = state.actors[item.actorId];
    if (actor && wasPending) {
      actor.stats.xixiRepliesCount += 1;
    }

    const echoEntry = {
      id: 'echo_' + item.id,
      mailboxId: item.id,
      ts: nowIso,
      actorId: item.actorId,
      actorNickname: item.actorNickname,
      kind: item.kind,
      summary: item.summary,
      status: item.status,
      replyText: item.replyText,
      moodTag: item.moodTag,
    };
    state.echoWall = [
      echoEntry,
      ...state.echoWall.filter((e) => e.mailboxId !== item.id),
    ].slice(0, MAX_ECHO_WALL);

    if (item.sourceRef && replyText && typeof onSyncOwnerReply === 'function') {
      try {
        await onSyncOwnerReply(item.sourceRef, replyText);
      } catch (err) {
        console.warn('[fishbowl-store] ownerReply sync failed:', err?.message || err);
      }
    }

    invalidateLiveCache();
    await persistState();
    return {
      ok: true,
      item: toPublicMailboxItem(item),
      echo: echoEntry,
      actor: actor ? toPublicActor(actor) : null,
      live: getLiveSnapshot(),
    };
  }

  async function saveBackup(buf, expectedSha256 = '') {
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      throw Object.assign(new Error('备份内容不能为空'), { statusCode: 400 });
    }
    if (buf.length > MAX_BACKUP_BYTES) {
      throw Object.assign(new Error('备份体积超出 25 MB 限制'), { statusCode: 413 });
    }
    const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
    const exp = String(expectedSha256 || '').trim().toLowerCase();
    if (exp && !timingSafeStrEqual(actualSha, exp)) {
      throw Object.assign(new Error(`备份 SHA-256 校验失败: expected=${exp}, actual=${actualSha}`), { statusCode: 400 });
    }

    ensureDir(BACKUP_DIR);
    const nowIso = new Date().toISOString();
    const safeStamp = nowIso.replace(/[:.]/g, '-');
    const filename = `mind-backup-${safeStamp}.bin`;
    const filePath = path.join(BACKUP_DIR, filename);
    const tmpFile = `${filePath}.${process.pid}.tmp`;
    await fsp.writeFile(tmpFile, buf, { mode: 0o600 });
    await fsp.rename(tmpFile, filePath);

    let manifest = { snapshots: [] };
    if (fs.existsSync(BACKUP_MANIFEST_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(BACKUP_MANIFEST_PATH, 'utf8'));
        if (Array.isArray(parsed.snapshots)) manifest.snapshots = parsed.snapshots;
      } catch {}
    }

    const entry = {
      at: nowIso,
      filename,
      bytes: buf.length,
      sha256: actualSha,
    };
    const nextList = [entry, ...manifest.snapshots.filter((s) => s && s.filename !== filename)];
    const kept = nextList.slice(0, MAX_BACKUP_KEEP);
    const pruned = nextList.slice(MAX_BACKUP_KEEP);
    for (const old of pruned) {
      if (old && old.filename) {
        const oldPath = path.resolve(BACKUP_DIR, path.basename(old.filename));
        if (oldPath.startsWith(BACKUP_DIR) && fs.existsSync(oldPath)) {
          await fsp.unlink(oldPath).catch(() => {});
        }
      }
    }

    manifest = { updatedAt: nowIso, keepMax: MAX_BACKUP_KEEP, snapshots: kept };
    const tmpMan = `${BACKUP_MANIFEST_PATH}.${process.pid}.tmp`;
    await fsp.writeFile(tmpMan, JSON.stringify(manifest, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fsp.rename(tmpMan, BACKUP_MANIFEST_PATH);

    state.lastBackup = {
      at: nowIso,
      filename,
      bytes: buf.length,
      sha256: actualSha,
      keptCount: kept.length,
    };
    invalidateLiveCache();
    await persistState();

    return {
      ok: true,
      at: nowIso,
      filename,
      bytes: buf.length,
      sha256: actualSha,
      keptCount: kept.length,
    };
  }

  async function getLatestBackup() {
    if (!fs.existsSync(BACKUP_MANIFEST_PATH)) return null;
    try {
      const manifest = JSON.parse(fs.readFileSync(BACKUP_MANIFEST_PATH, 'utf8'));
      const latest = Array.isArray(manifest.snapshots) ? manifest.snapshots[0] : null;
      if (!latest || !latest.filename) return null;
      const safeName = path.basename(latest.filename);
      const abs = path.resolve(BACKUP_DIR, safeName);
      if (!abs.startsWith(BACKUP_DIR) || !fs.existsSync(abs)) return null;
      const data = await fsp.readFile(abs);
      return {
        ...latest,
        data,
      };
    } catch {
      return null;
    }
  }

  return {
    verifyDeviceBearer,
    getLiveSnapshot,
    recordHeartbeat,
    bindActor,
    getActorProfile,
    recordActorVisit,
    dropMailboxItem,
    getPublicMailbox,
    getPendingMailboxForDevice,
    replyMailboxItem,
    saveBackup,
    getLatestBackup,
    MAX_BACKUP_BYTES,
  };
}
