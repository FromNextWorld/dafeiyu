/**
 * Rice Challenge Store — "Three Bowls of White Rice: Two Chicken Legs, One Wasabi"
 * Pure Node.js zero-dependency state, anti-peek physical 403 shield, audit JSONL logger,
 * 1.5s suspense chew state machine, and SSE stage broadcaster.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const BOWL_IDS = [1, 2, 3];
const BOWL_LABELS = {
  1: '① 号碗',
  2: '② 号碗',
  3: '③ 号碗',
};
const UNTOUCHED_APPEARANCE = '外观完全一模一样、冒着热气的大白饭（未动过）';
const CHEW_DURATION_MS = 1500;
const MAX_AUDIT_RETURN = 200;

function timingSafeStrEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b || ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function cleanText(raw, maxLen = 120) {
  return String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeToken(raw, maxLen = 96) {
  return String(raw ?? '').trim().replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, maxLen);
}

export function normalizeClientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = xff || String(req.socket?.remoteAddress || '127.0.0.1');
  if (raw === '::1' || raw === '::ffff:127.0.0.1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

function defaultNotebook(roundNumber = 1, rawOverride = null, episodeLabel = '') {
  const n = Math.max(1, Number(roundNumber) || 1);
  const isFirstEpisode = n === 1 || /第\s*[1一]\s*集/.test(String(episodeLabel || ''));
  const baseSub = isFirstEpisode ? '第一顿：凭本鱼直觉盲吃！' : `第 ${n} 顿：凭本鱼直觉盲吃！`;
  const o = rawOverride && typeof rawOverride === 'object' ? rawOverride : {};
  const mode = o.mode === 'trust_comment' ? 'trust_comment' : 'intuition';
  return {
    mode,
    title: cleanText(o.title, 40) || '📒 希希小本本',
    subtitle: cleanText(o.subtitle, 100) || (mode === 'trust_comment' ? '听评论区网友指路，看看坑不坑鱼！' : baseSub),
    targetUser: cleanText(o.targetUser, 40),
    platform: cleanText(o.platform, 24) || '',
    commentQuote: cleanText(o.commentQuote, 140),
    grudgeStamped: Boolean(o.grudgeStamped),
    stampText: cleanText(o.stampText, 32) || '【记仇！坑鱼大坏蛋】',
    stampedAt: o.stampedAt ? cleanText(o.stampedAt, 40) : null,
    updatedAt: new Date().toISOString(),
  };
}

function createRound(roundNumber = 1, opts = {}) {
  const n = Math.max(1, Number(roundNumber) || 1);
  const roundId = `round_${n}_${crypto.randomBytes(3).toString('hex')}`;
  const episodeLabel = cleanText(opts.episodeLabel, 64) || `第 ${n} 集 · 三碗白饭盲盒挑战`;
  return {
    roundNumber: n,
    roundId,
    episodeLabel,
    status: 'voting', // 'voting' | 'locked' | 'chewing' | 'completed'
    votes: { '1': 0, '2': 0, '3': 0 },
    voters: {}, // voterHash -> { bowlId, votedAt }
    tokenHashes: [], // prevent same voterToken voting twice across IP shifts
    wasabiBowlId: null,
    fillings: null, // { '1': 'chicken_leg'|'wasabi', '2': ..., '3': ... }
    lockedAt: null,
    lockReason: null, // 'highest_votes' | 'zero_votes_random' | 'tie_random'
    maxPicks: 2,
    eatenBowls: [], // [{ bowlId, order, startedAt, revealedAt, filling }]
    chewing: null,
    roundCompleted: false,
    roundOutcome: null, // null | 'continue_second_bowl' | 'win_double_chicken' | 'lose_wasabi'
    lastEvent: { type: 'new_round', atMs: Date.now(), bowlId: null, filling: null, nonce: 1 },
    notebook: defaultNotebook(n, opts.notebook, episodeLabel),
  };
}

function parseBowlId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && BOWL_IDS.includes(n) ? n : null;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createRiceChallengeStore({ dataDir, verifyDeviceBearer = null }) {
  const DATA_DIR = path.resolve(dataDir);
  const STATE_PATH = path.join(DATA_DIR, 'rice_challenge_state.json');
  const XIXI_TOKEN_PATH = path.join(DATA_DIR, '.xixi_agent_token');
  const AUDIT_PATH = path.join(DATA_DIR, 'rice_403_audit.jsonl');

  function ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  function resolveXixiToken() {
    const envTok = String(undefined || '').trim();
    if (envTok) return envTok;
    ensureDir();
    if (fs.existsSync(XIXI_TOKEN_PATH)) {
      const existing = fs.readFileSync(XIXI_TOKEN_PATH, 'utf8').trim();
      if (existing.length >= 16) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    const tmp = `${XIXI_TOKEN_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, generated + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, XIXI_TOKEN_PATH);
    try { fs.chmodSync(XIXI_TOKEN_PATH, 0o600); } catch {}
    return generated;
  }

  const xixiAgentToken = resolveXixiToken();

  function loadAuditLogs() {
    ensureDir();
    if (!fs.existsSync(AUDIT_PATH)) return [];
    const lines = fs.readFileSync(AUDIT_PATH, 'utf8').split(/\r?\n/).filter(Boolean);
    const items = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object') {
          items.push({
            auditId: String(parsed.auditId || ''),
            timestamp: String(parsed.timestamp || ''),
            roundId: String(parsed.roundId || ''),
            method: String(parsed.method || 'GET'),
            path: String(parsed.path || ''),
            agentIdentity: String(parsed.agentIdentity || ''),
            clientIp: String(parsed.clientIp || ''),
            httpStatus: 403,
            reason: 'FORBIDDEN_XIXI_PEEK',
          });
        }
      } catch {}
    }
    return items;
  }

  function loadState() {
    ensureDir();
    if (!fs.existsSync(STATE_PATH)) {
      const init = { version: 1, currentRound: createRound(1) };
      fs.writeFileSync(STATE_PATH, JSON.stringify(init, null, 2), 'utf8');
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      const cur = parsed && parsed.currentRound;
      if (!cur || typeof cur !== 'object' || !cur.roundId) {
        return { version: 1, currentRound: createRound(1) };
      }
      // Recover cleanly if server stopped mid-chew
      if (cur.status === 'chewing' || cur.chewing) {
        cur.chewing = null;
        if (!cur.roundCompleted) {
          cur.status = cur.wasabiBowlId ? 'locked' : 'voting';
        }
      }
      if (!cur.votes || typeof cur.votes !== 'object') cur.votes = { '1': 0, '2': 0, '3': 0 };
      if (!cur.voters || typeof cur.voters !== 'object') cur.voters = {};
      if (!Array.isArray(cur.tokenHashes)) cur.tokenHashes = [];
      if (!Array.isArray(cur.eatenBowls)) cur.eatenBowls = [];
      if (!cur.notebook || typeof cur.notebook !== 'object') cur.notebook = defaultNotebook(cur.roundNumber || 1);
      if (!cur.lastEvent || typeof cur.lastEvent !== 'object') {
        cur.lastEvent = { type: 'idle', atMs: Date.now(), bowlId: null, filling: null, nonce: 1 };
      }
      return { version: 1, currentRound: cur };
    } catch {
      return { version: 1, currentRound: createRound(1) };
    }
  }

  const store = loadState();
  const auditLogs = loadAuditLogs();
  const sseClients = new Set();
  let writeChain = Promise.resolve();
  let isEatingNow = false;
  let eventNonce = Number(store.currentRound?.lastEvent?.nonce || 1);

  function queueWrite(fn) {
    writeChain = writeChain.then(fn).catch((err) => {
      console.error('[rice-challenge-store] persist error:', err);
    });
    return writeChain;
  }

  function persistState() {
    const payload = JSON.stringify(store, null, 2);
    return queueWrite(async () => {
      ensureDir();
      const tmp = `${STATE_PATH}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, payload, 'utf8');
      await fsp.rename(tmp, STATE_PATH);
    });
  }

  function appendAuditRecord(record) {
    auditLogs.push(record);
    if (auditLogs.length > 2000) auditLogs.splice(0, auditLogs.length - 2000);
    const line = JSON.stringify(record) + '\n';
    return queueWrite(async () => {
      ensureDir();
      await fsp.appendFile(AUDIT_PATH, line, 'utf8');
    });
  }

  function nextEvent(type, extra = {}) {
    eventNonce += 1;
    const round = store.currentRound;
    round.lastEvent = {
      type,
      atMs: Date.now(),
      bowlId: extra.bowlId ?? null,
      filling: extra.filling ?? null,
      nonce: eventNonce,
    };
  }

  function buildStageState() {
    const round = store.currentRound;
    const eatenById = new Map(round.eatenBowls.map((b) => [b.bowlId, b]));
    const chewingBowlId = round.chewing ? round.chewing.bowlId : null;
    const bowls = BOWL_IDS.map((bowlId) => {
      const eatenInfo = eatenById.get(bowlId);
      const isChewing = chewingBowlId === bowlId;
      let bowlState = 'untouched';
      let appearance = UNTOUCHED_APPEARANCE;
      let revealedFilling = null;
      if (eatenInfo) {
        bowlState = eatenInfo.filling;
        revealedFilling = eatenInfo.filling;
        appearance = eatenInfo.filling === 'wasabi'
          ? '碗底爆出一大坨绿芥末 🟢🔥（已翻开）'
          : '碗底翻出金黄大鸡腿 🍗（已翻开）';
      } else if (isChewing) {
        bowlState = 'chewing';
        appearance = '勺子正在挖这碗白饭递给希希咀嚼中…';
      }
      return {
        bowlId,
        label: BOWL_LABELS[bowlId],
        state: bowlState,
        eaten: Boolean(eatenInfo),
        revealedFilling,
        appearance,
      };
    });

    const picksUsed = round.eatenBowls.length;
    const picksRemaining = round.roundCompleted ? 0 : Math.max(0, round.maxPicks - picksUsed);

    return {
      ok: true,
      serverNowMs: Date.now(),
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      episodeLabel: round.episodeLabel,
      status: round.status,
      maxPicks: round.maxPicks,
      picksUsed,
      picksRemaining,
      roundCompleted: Boolean(round.roundCompleted),
      roundOutcome: round.roundOutcome,
      chewing: round.chewing
        ? {
            bowlId: round.chewing.bowlId,
            label: BOWL_LABELS[round.chewing.bowlId],
            startedAt: round.chewing.startedAt,
            startedAtMs: round.chewing.startedAtMs,
            durationMs: round.chewing.durationMs,
            endsAtMs: round.chewing.endsAtMs,
            remainingMs: Math.max(0, round.chewing.endsAtMs - Date.now()),
            caption: '🥄 挖了一大勺白饭…嚼嚼嚼 (1.5s)',
          }
        : null,
      lastEvent: round.lastEvent,
      notebook: { ...round.notebook },
      bowls,
    };
  }

  function broadcastStage() {
    if (!sseClients.size) return;
    const payload = `event: state\ndata: ${JSON.stringify(buildStageState())}\n\n`;
    for (const res of Array.from(sseClients)) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function addSseClient(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    sseClients.add(res);
    res.write(`event: state\ndata: ${JSON.stringify(buildStageState())}\n\n`);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 15000);
    if (typeof heartbeat.unref === 'function') heartbeat.unref();
    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  }

  function matchBearerToken(authHeader) {
    const raw = String(authHeader || '').trim();
    const m = raw.match(/^Bearer\s+(.+)$/i);
    if (!m) return { present: Boolean(raw), valid: false, which: null };
    const tok = m[1].trim();
    if (!tok) return { present: true, valid: false, which: null };
    if (timingSafeStrEqual(tok, xixiAgentToken)) {
      return { present: true, valid: true, which: 'xixi_agent_token' };
    }
    if (typeof verifyDeviceBearer === 'function' && verifyDeviceBearer(raw)) {
      return { present: true, valid: true, which: 'fishbowl_device_token' };
    }
    return { present: true, valid: false, which: null };
  }

  /**
   * Detects whether an incoming HTTP request originates from Xixi's agent/brain side.
   */
  function detectXixiCaller(req, urlObj) {
    const bearer = matchBearerToken(req.headers['authorization']);
    if (bearer.valid) {
      return { isXixi: true, identity: `bearer:${bearer.which}` };
    }
    const xXixi = String(req.headers['x-xixi-agent'] || '').trim();
    if (/^(1|true|yes)$/i.test(xXixi)) {
      return { isXixi: true, identity: `header:X-Xixi-Agent=${xXixi}` };
    }
    const xRole = String(req.headers['x-agent-role'] || '').trim().toLowerCase();
    if (xRole === 'xixi' || xRole === 'dafeiyu' || xRole === 'dafeiyu-mind') {
      return { isXixi: true, identity: `header:X-Agent-Role=${xRole}` };
    }
    const ua = String(req.headers['user-agent'] || '');
    if (/xixi-agent|dafeiyu-mind/i.test(ua)) {
      return { isXixi: true, identity: `ua:${cleanText(ua, 64)}` };
    }
    const callerParam = String(urlObj.searchParams.get('caller') || '').trim().toLowerCase();
    if (callerParam === 'xixi') {
      return { isXixi: true, identity: 'query:caller=xixi' };
    }
    return { isXixi: false, identity: '' };
  }

  async function recordForbiddenXixiPeek(req, urlObj, identity) {
    const auditId = 'aud_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
    const timestamp = new Date().toISOString();
    const record = {
      auditId,
      timestamp,
      roundId: store.currentRound.roundId,
      method: req.method || 'GET',
      path: urlObj.pathname + (urlObj.search || ''),
      agentIdentity: identity || 'xixi-agent',
      clientIp: normalizeClientIp(req),
      httpStatus: 403,
      reason: 'FORBIDDEN_XIXI_PEEK',
    };
    await appendAuditRecord(record);
    return {
      ok: false,
      code: 'FORBIDDEN_XIXI_PEEK',
      httpStatus: 403,
      message: '禁止希希偷看匿名投票票数与碗底底牌！',
      auditId,
      timestamp,
    };
  }

  function computeVoterIdentity(req, rawVoterToken) {
    const round = store.currentRound;
    const clientIp = normalizeClientIp(req);
    const token = sanitizeToken(rawVoterToken || req.headers['x-voter-token'] || '');
    const voterHash = crypto
      .createHash('sha256')
      .update(`${round.roundId}|${clientIp}|${token || '__ip_only__'}`)
      .digest('hex');
    const tokenHash = token
      ? crypto.createHash('sha256').update(`${round.roundId}|tok|${token}`).digest('hex')
      : '';
    return { voterHash, tokenHash, clientIp, hasToken: Boolean(token) };
  }

  function getPublicStatus(req, rawVoterToken = '') {
    const round = store.currentRound;
    const counts = BOWL_IDS.map((id) => Math.max(0, Number(round.votes[String(id)] || 0)));
    const totalVotes = counts.reduce((a, b) => a + b, 0);
    const maxVotes = Math.max(...counts);

    const bowls = BOWL_IDS.map((bowlId, idx) => {
      const votes = counts[idx];
      const percent = totalVotes > 0 ? Math.round((votes / totalVotes) * 1000) / 10 : 0;
      const isLeadingWasabi = round.wasabiBowlId != null
        ? round.wasabiBowlId === bowlId
        : (totalVotes > 0 && votes === maxVotes);
      return {
        bowlId,
        label: BOWL_LABELS[bowlId],
        votes,
        percent,
        isLeadingWasabi,
      };
    });

    const { voterHash, tokenHash } = computeVoterIdentity(req, rawVoterToken);
    let myVote = null;
    if (round.voters[voterHash]) {
      myVote = round.voters[voterHash].bowlId;
    } else if (tokenHash) {
      const byTok = Object.values(round.voters).find((v) => v.tokenHash === tokenHash);
      if (byTok) myVote = byTok.bowlId;
    }

    return {
      ok: true,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      episodeLabel: round.episodeLabel,
      status: round.status,
      totalVotes,
      bowls,
      myVote,
      lockedAt: round.lockedAt,
      lockReason: round.lockReason,
    };
  }

  async function castVote(req, body = {}) {
    const round = store.currentRound;
    if (round.status !== 'voting') {
      throw Object.assign(new Error('本期已锁票开吃，不能再投票啦！'), {
        statusCode: 400,
        code: 'ROUND_LOCKED',
      });
    }
    const bowlId = parseBowlId(body.bowlId);
    if (!bowlId) {
      throw Object.assign(new Error('无效的碗号，请选择 1、2 或 3 号碗'), {
        statusCode: 400,
        code: 'INVALID_BOWL_ID',
      });
    }

    const { voterHash, tokenHash } = computeVoterIdentity(req, body.voterToken);
    if (round.voters[voterHash] || (tokenHash && round.tokenHashes.includes(tokenHash))) {
      const existing = round.voters[voterHash] || Object.values(round.voters).find((v) => v.tokenHash === tokenHash);
      throw Object.assign(new Error('你这一期已经投过票啦，每人每期限投 1 票哦！'), {
        statusCode: 409,
        code: 'DUPLICATE_VOTE',
        extra: { myVote: existing ? existing.bowlId : null },
      });
    }

    round.votes[String(bowlId)] = (round.votes[String(bowlId)] || 0) + 1;
    round.voters[voterHash] = {
      bowlId,
      tokenHash: tokenHash || undefined,
      votedAt: new Date().toISOString(),
    };
    if (tokenHash) round.tokenHashes.push(tokenHash);

    await persistState();
    return getPublicStatus(req, body.voterToken);
  }

  async function lockRoundInternal() {
    const round = store.currentRound;
    if (round.wasabiBowlId != null && round.status !== 'voting') {
      return { alreadyLocked: true };
    }
    const v1 = Math.max(0, Number(round.votes['1'] || 0));
    const v2 = Math.max(0, Number(round.votes['2'] || 0));
    const v3 = Math.max(0, Number(round.votes['3'] || 0));
    const total = v1 + v2 + v3;

    let wasabiBowlId;
    let lockReason;
    if (total === 0) {
      wasabiBowlId = crypto.randomInt(1, 4);
      lockReason = 'zero_votes_random';
    } else {
      const maxVotes = Math.max(v1, v2, v3);
      const leaders = BOWL_IDS.filter((id) => Number(round.votes[String(id)] || 0) === maxVotes);
      if (leaders.length === 1) {
        wasabiBowlId = leaders[0];
        lockReason = 'highest_votes';
      } else {
        wasabiBowlId = leaders[crypto.randomInt(0, leaders.length)];
        lockReason = 'tie_random';
      }
    }

    round.wasabiBowlId = wasabiBowlId;
    round.lockReason = lockReason;
    round.lockedAt = new Date().toISOString();
    round.status = 'locked';
    round.fillings = {
      '1': wasabiBowlId === 1 ? 'wasabi' : 'chicken_leg',
      '2': wasabiBowlId === 2 ? 'wasabi' : 'chicken_leg',
      '3': wasabiBowlId === 3 ? 'wasabi' : 'chicken_leg',
    };
    nextEvent('locked');
    await persistState();
    broadcastStage();
    return { alreadyLocked: false };
  }

  async function lockRound(req) {
    const { alreadyLocked } = await lockRoundInternal();
    const pub = getPublicStatus(req);
    return {
      ...pub,
      alreadyLocked,
      wasabiBowlId: store.currentRound.wasabiBowlId,
      fillings: { ...store.currentRound.fillings },
    };
  }

  async function startNewRound(req, body = {}) {
    const explicitNum = Number(body.roundNumber);
    const nextNum = Number.isInteger(explicitNum) && explicitNum >= 1
      ? explicitNum
      : (store.currentRound?.roundNumber || 0) + 1;
    store.currentRound = createRound(nextNum, {
      episodeLabel: body.episodeLabel,
      notebook: body.notebook,
    });
    await persistState();
    broadcastStage();
    return getPublicStatus(req);
  }

  function getAudit403Logs(limit = 100) {
    const n = Math.max(1, Math.min(MAX_AUDIT_RETURN, Number(limit) || 100));
    const slice = auditLogs.slice(-n).reverse();
    return {
      ok: true,
      roundId: store.currentRound.roundId,
      totalBlocked: auditLogs.length,
      events: slice,
    };
  }

  function getXixiTable() {
    const stage = buildStageState();
    return {
      ok: true,
      roundId: stage.roundId,
      roundNumber: stage.roundNumber,
      episodeLabel: stage.episodeLabel,
      status: stage.status,
      maxPicks: stage.maxPicks,
      picksUsed: stage.picksUsed,
      picksRemaining: stage.picksRemaining,
      roundCompleted: stage.roundCompleted,
      roundOutcome: stage.roundOutcome,
      chewing: stage.chewing,
      notebook: stage.notebook,
      bowls: stage.bowls.map((b) => ({
        bowlId: b.bowlId,
        label: b.label,
        appearance: b.eaten ? b.appearance : UNTOUCHED_APPEARANCE,
        eaten: b.eaten,
        revealedFilling: b.revealedFilling,
      })),
    };
  }

  async function updateNotebook(body = {}) {
    const round = store.currentRound;
    const prev = round.notebook;
    const nextMode = body.mode === 'trust_comment' || body.mode === 'intuition'
      ? body.mode
      : prev.mode;
    const next = {
      ...prev,
      mode: nextMode,
      title: body.title !== undefined ? (cleanText(body.title, 40) || prev.title) : prev.title,
      subtitle: body.subtitle !== undefined
        ? cleanText(body.subtitle, 100)
        : (body.mode === 'trust_comment' && prev.mode !== 'trust_comment'
          ? '听网友指路试一试，坑本鱼就记仇！'
          : prev.subtitle),
      targetUser: body.targetUser !== undefined ? cleanText(body.targetUser, 40) : prev.targetUser,
      platform: body.platform !== undefined ? cleanText(body.platform, 24) : (prev.platform || ''),
      commentQuote: body.commentQuote !== undefined ? cleanText(body.commentQuote, 140) : prev.commentQuote,
      grudgeStamped: body.grudgeStamped !== undefined ? Boolean(body.grudgeStamped) : prev.grudgeStamped,
      stampText: body.stampText !== undefined ? (cleanText(body.stampText, 32) || prev.stampText) : prev.stampText,
      updatedAt: new Date().toISOString(),
    };
    if (next.grudgeStamped && !next.stampedAt) {
      next.stampedAt = new Date().toISOString();
    }
    if (body.grudgeStamped === false) {
      next.stampedAt = null;
    }
    round.notebook = next;
    nextEvent('notebook');
    await persistState();
    broadcastStage();
    return { ok: true, roundId: round.roundId, notebook: { ...next } };
  }

  async function stampGrudge(body = {}) {
    const round = store.currentRound;
    const nowIso = new Date().toISOString();
    const prev = round.notebook;
    round.notebook = {
      ...prev,
      mode: body.targetUser || prev.targetUser ? 'trust_comment' : prev.mode,
      targetUser: body.targetUser !== undefined ? cleanText(body.targetUser, 40) : prev.targetUser,
      platform: body.platform !== undefined ? cleanText(body.platform, 24) : (prev.platform || ''),
      commentQuote: body.commentQuote !== undefined ? cleanText(body.commentQuote, 140) : prev.commentQuote,
      grudgeStamped: true,
      stampText: body.stampText !== undefined ? (cleanText(body.stampText, 32) || '【记仇！坑鱼大坏蛋】') : (prev.stampText || '【记仇！坑鱼大坏蛋】'),
      stampedAt: nowIso,
      updatedAt: nowIso,
    };
    nextEvent('grudge');
    await persistState();
    broadcastStage();
    return { ok: true, roundId: round.roundId, notebook: { ...round.notebook } };
  }

  async function eatBowl(body = {}) {
    const round = store.currentRound;
    const bowlId = parseBowlId(body.bowlId);
    if (!bowlId) {
      throw Object.assign(new Error('无效的碗号，请选择 1、2 或 3 号碗'), {
        statusCode: 400,
        code: 'INVALID_BOWL_ID',
      });
    }
    if (isEatingNow || round.chewing) {
      throw Object.assign(new Error('希希正在嚼上一口白饭呢，请等 1.5 秒揭晓结果！'), {
        statusCode: 409,
        code: 'ALREADY_CHEWING',
      });
    }
    if (round.roundCompleted || round.eatenBowls.length >= round.maxPicks) {
      throw Object.assign(new Error('本局已经结束或已吃满两碗啦！'), {
        statusCode: 400,
        code: 'ROUND_ALREADY_COMPLETED',
      });
    }
    if (round.eatenBowls.some((b) => b.bowlId === bowlId)) {
      throw Object.assign(new Error('这碗已经吃过啦，换一碗吧！'), {
        statusCode: 400,
        code: 'BOWL_ALREADY_EATEN',
      });
    }

    isEatingNow = true;
    try {
      if (round.status === 'voting' || round.wasabiBowlId == null) {
        await lockRoundInternal();
      }

      const startedAtMs = Date.now();
      round.status = 'chewing';
      round.chewing = {
        bowlId,
        startedAt: new Date(startedAtMs).toISOString(),
        startedAtMs,
        durationMs: CHEW_DURATION_MS,
        endsAtMs: startedAtMs + CHEW_DURATION_MS,
      };
      nextEvent('chewing', { bowlId });
      broadcastStage();

      // 1.5s suspense chew before revealing the bottom of the rice bowl
      await delay(CHEW_DURATION_MS);

      const filling = round.fillings[String(bowlId)] || (round.wasabiBowlId === bowlId ? 'wasabi' : 'chicken_leg');
      const revealedAt = new Date().toISOString();
      round.chewing = null;
      round.eatenBowls.push({
        bowlId,
        order: round.eatenBowls.length + 1,
        startedAt: new Date(startedAtMs).toISOString(),
        revealedAt,
        filling,
      });

      const picksUsed = round.eatenBowls.length;
      let roundCompleted = false;
      let roundOutcome = 'continue_second_bowl';
      let grudgeAutoStamped = false;

      if (filling === 'wasabi') {
        roundCompleted = true;
        roundOutcome = 'lose_wasabi';
        round.status = 'completed';
        if (round.notebook.targetUser && body.autoStampGrudge !== false) {
          round.notebook.grudgeStamped = true;
          round.notebook.stampText = round.notebook.stampText || '【记仇！坑鱼大坏蛋】';
          round.notebook.stampedAt = revealedAt;
          round.notebook.updatedAt = revealedAt;
          grudgeAutoStamped = true;
        }
      } else if (picksUsed >= round.maxPicks) {
        roundCompleted = true;
        roundOutcome = 'win_double_chicken';
        round.status = 'completed';
      } else {
        roundCompleted = false;
        roundOutcome = 'continue_second_bowl';
        round.status = 'locked';
      }

      round.roundCompleted = roundCompleted;
      round.roundOutcome = roundOutcome;
      nextEvent('reveal', { bowlId, filling });
      await persistState();
      broadcastStage();

      const picksRemaining = roundCompleted ? 0 : Math.max(0, round.maxPicks - picksUsed);
      const reaction = filling === 'wasabi'
        ? {
            mood: 'DISLIKE',
            caption: '呜哇！！碗底竟然是绿芥末！！好辣好冲鼻子——！！🟢🔥😭',
          }
        : roundOutcome === 'win_double_chicken'
          ? {
              mood: 'HAPPY',
              caption: '连续两碗都是大鸡腿！！本鱼赢麻了吃得好饱！！🍗✨',
            }
          : {
              mood: 'HAPPY',
              caption: '挖到金黄大鸡腿！！太香啦！还剩 1 碗继续盲挑！🍗✨',
            };

      return {
        ok: true,
        roundId: round.roundId,
        bowlId,
        label: BOWL_LABELS[bowlId],
        chewDurationMs: CHEW_DURATION_MS,
        filling,
        revealedFilling: filling,
        picksUsed,
        picksRemaining,
        roundCompleted,
        roundOutcome,
        grudgeAutoStamped,
        notebook: { ...round.notebook },
        reaction,
      };
    } finally {
      isEatingNow = false;
    }
  }

  return {
    matchBearerToken,
    detectXixiCaller,
    recordForbiddenXixiPeek,
    getPublicStatus,
    castVote,
    lockRound,
    startNewRound,
    getAudit403Logs,
    getXixiTable,
    updateNotebook,
    stampGrudge,
    eatBowl,
    buildStageState,
    addSseClient,
    closeAllSse() {
      for (const res of Array.from(sseClients)) {
        try { res.end(); } catch {}
      }
      sseClients.clear();
    },
  };
}
