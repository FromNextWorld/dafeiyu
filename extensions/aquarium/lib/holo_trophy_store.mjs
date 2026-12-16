/**
 * Holo Trophy Store — Challenge-Only Numbered 3D Commemorative Card Ledger
 * Zero AI, zero external dependencies, atomic temp-file persistence.
 * Integrates read-only with fishbowl_state.json for passcode-verified claims without modifying lib/fishbowl_store.mjs.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const TRIGGER_BADGES = Object.freeze({
  helped_win: '🛡️ 帮希希赢了',
  beat_xixi: '⚔️ 赢了希希',
  grudge_ledger: '📒 把希希坑进记仇本',
});

export const HOLO_CARD_CATALOG = Object.freeze([
  Object.freeze({
    cardId: 'sar_star_rice',
    title: '大肥鱼 · 星海捧饭',
    rarity: 'SAR',
    dropOnly: true,
    isFourLayerBreakout: true,
    tagline: '四层破框流麻典藏主卡 · 仅真挑战战利品掉落',
    assets: Object.freeze({
      thumb: './assets/holo-cards/sar_star_rice_thumb.webp',
      bg: './assets/holo-cards/sar_star_rice_bg.webp',
      mid: './assets/holo-cards/sar_star_rice_mid.webp',
      fg: './assets/holo-cards/sar_star_rice_fg.webp',
      midDepth: './assets/holo-cards/sar_star_rice_mid_depth.webp',
      map: './assets/holo-cards/sar_star_rice_map.webp',
      spec: './assets/holo-cards/sar_star_rice_spec.webp',
      config: './assets/holo-cards/sar_star_rice_config.json',
    }),
  }),
  Object.freeze({
    cardId: 'ur_white_rice',
    title: '香喷喷大米饭',
    rarity: 'UR',
    dropOnly: true,
    isFourLayerBreakout: false,
    tagline: '热气腾腾海盐白米饭 · 希希干饭主食典藏',
    assets: Object.freeze({
      thumb: './assets/holo-cards/ur_white_rice.webp',
      sprite: './assets/holo-cards/ur_white_rice.webp',
    }),
  }),
  Object.freeze({
    cardId: 'ur_gamepad',
    title: '双摇杆游戏手柄',
    rarity: 'UR',
    dropOnly: true,
    isFourLayerBreakout: false,
    tagline: '海盐深蓝双摇杆手柄 · 跨局博弈纪念典藏',
    assets: Object.freeze({
      thumb: './assets/holo-cards/ur_gamepad.webp',
      sprite: './assets/holo-cards/ur_gamepad.webp',
    }),
  }),
  Object.freeze({
    cardId: 'sr_rice_cooker',
    title: '海盐电饭煲',
    rarity: 'SR',
    dropOnly: true,
    isFourLayerBreakout: false,
    tagline: '海盐小屋专属电饭煲 · 粒粒饱满暖心出锅',
    assets: Object.freeze({
      thumb: './assets/holo-cards/sr_rice_cooker.webp',
      sprite: './assets/holo-cards/sr_rice_cooker.webp',
    }),
  }),
  Object.freeze({
    cardId: 'sr_whale_plush',
    title: '小鲸鱼毛绒娃娃',
    rarity: 'SR',
    dropOnly: true,
    isFourLayerBreakout: false,
    tagline: '软乎乎小蓝鲸抱枕娃娃 · 圆窝午睡陪伴周边',
    assets: Object.freeze({
      thumb: './assets/holo-cards/sr_whale_plush.webp',
      sprite: './assets/holo-cards/sr_whale_plush.webp',
    }),
  }),
]);

const CARD_MAP = new Map(HOLO_CARD_CATALOG.map((c) => [c.cardId, c]));
const CLAIM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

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
  return crypto.createHash('sha256').update(String(input || ''), 'utf8').digest('hex');
}

function timingSafeStrEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || ''), 'utf8').digest();
  const hb = crypto.createHash('sha256').update(String(b || ''), 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function formatSerialNumber(serialNo) {
  const n = Math.max(1, Math.floor(Number(serialNo) || 1));
  return n <= 9999 ? `#NO.${String(n).padStart(4, '0')}` : `#NO.${n}`;
}

function generateClaimCode() {
  let raw = '';
  for (let i = 0; i < 6; i++) {
    raw += CLAIM_ALPHABET[crypto.randomInt(0, CLAIM_ALPHABET.length)];
  }
  return {
    raw,
    formatted: `${raw.slice(0, 2)}-${raw.slice(2)}`,
  };
}

function normalizeClaimCode(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .trim();
}

function makeError(statusCode, code, message) {
  return Object.assign(new Error(message), { statusCode, code });
}

function createEmptyLedger() {
  return {
    version: 1,
    nextSerial: 1,
    items: [],
  };
}

export function createHoloTrophyStore({ dataDir, fishbowl = null }) {
  const DATA_DIR = path.resolve(dataDir);
  const TROPHY_PATH = path.join(DATA_DIR, 'holo_trophies.json');
  const FISHBOWL_STATE_PATH = path.join(DATA_DIR, 'fishbowl_state.json');

  let writeChain = Promise.resolve();
  const failBuckets = new Map();

  function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  function loadLedger() {
    ensureDir(DATA_DIR);
    if (!fs.existsSync(TROPHY_PATH)) {
      const init = createEmptyLedger();
      const tmp = `${TROPHY_PATH}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(init, null, 2), 'utf8');
      fs.renameSync(tmp, TROPHY_PATH);
      return init;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(TROPHY_PATH, 'utf8'));
      const items = Array.isArray(parsed?.items) ? parsed.items.filter((x) => x && typeof x === 'object') : [];
      const maxExisting = items.reduce((mx, x) => Math.max(mx, Number(x.serialNo) || 0), 0);
      const nextSerial = Math.max(maxExisting + 1, Number(parsed?.nextSerial) || 1);
      return {
        version: 1,
        nextSerial,
        items,
      };
    } catch {
      return createEmptyLedger();
    }
  }

  const state = loadLedger();

  function persistLedger() {
    const payload = JSON.stringify(state, null, 2);
    writeChain = writeChain.then(async () => {
      ensureDir(DATA_DIR);
      const tmp = `${TROPHY_PATH}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, payload, 'utf8');
      await fsp.rename(tmp, TROPHY_PATH);
    }).catch((err) => {
      console.error('[holo-trophy-store] persist error:', err);
    });
    return writeChain;
  }

  function readFishbowlActors() {
    if (!fs.existsSync(FISHBOWL_STATE_PATH)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(FISHBOWL_STATE_PATH, 'utf8'));
      if (!parsed || !parsed.actors || typeof parsed.actors !== 'object') return [];
      return Object.values(parsed.actors).filter((a) => a && typeof a === 'object');
    } catch {
      return [];
    }
  }

  function toPublicItem(item) {
    const base = {
      serialNo: Number(item.serialNo),
      serialNumber: String(item.serialNumber || formatSerialNumber(item.serialNo)),
      triggerType: String(item.triggerType),
      triggerBadge: String(item.triggerBadge || TRIGGER_BADGES[item.triggerType] || ''),
      episodeTag: String(item.episodeTag || ''),
      winnerNickname: String(item.winnerNickname || ''),
      reasonSummary: String(item.reasonSummary || ''),
      status: item.status === 'claimed' ? 'claimed' : 'pending_claim',
      grantedAt: item.grantedAt || null,
      claimedAt: item.status === 'claimed' ? (item.claimedAt || null) : null,
    };
    if (base.status === 'claimed' && item.cardId) {
      base.cardId = String(item.cardId);
      base.cardTitle = String(item.cardTitle || CARD_MAP.get(item.cardId)?.title || '');
      base.cardRarity = String(item.cardRarity || CARD_MAP.get(item.cardId)?.rarity || '');
    }
    return base;
  }

  function verifyAdminBearer(authHeader) {
    const expected = String(undefined || undefined || '').trim();
    if (!expected) {
      return {
        ok: false,
        statusCode: 403,
        code: 'trophy_admin_disabled',
        error: '管理员授卡令牌未配置（fail-closed）',
      };
    }
    const raw = String(authHeader || '').trim();
    const m = raw.match(/^Bearer\s+(.+)$/i);
    if (!m || !m[1].trim()) {
      return {
        ok: false,
        statusCode: 401,
        code: 'missing_bearer_token',
        error: '缺少管理员 Bearer 鉴权令牌',
      };
    }
    const provided = m[1].trim();
    if (!timingSafeStrEqual(provided, expected)) {
      return {
        ok: false,
        statusCode: 403,
        code: 'invalid_bearer_token',
        error: '管理员 Bearer 令牌无效',
      };
    }
    return { ok: true };
  }

  function isIpRateLimited(ipKey, limit = 8, windowMs = 60000) {
    const now = Date.now();
    const arr = (failBuckets.get(ipKey) || []).filter((ts) => now - ts < windowMs);
    failBuckets.set(ipKey, arr);
    return arr.length >= limit;
  }

  function recordIpFailure(ipKey, windowMs = 60000) {
    const now = Date.now();
    const arr = (failBuckets.get(ipKey) || []).filter((ts) => now - ts < windowMs);
    arr.push(now);
    failBuckets.set(ipKey, arr);
    if (failBuckets.size > 2000) {
      for (const [k, v] of failBuckets.entries()) {
        if (!v.length || now - v[v.length - 1] > windowMs) failBuckets.delete(k);
      }
    }
  }

  function buildOpsGuide(item, formattedCode) {
    return {
      publicReplyHint: `恭喜 ${item.winnerNickname} 解锁挑战战利品 ${item.serialNumber}（${item.triggerBadge}）！若你在海盐小屋鱼邮筒留过个人暗号，可直接回 3D 房间【🏆 闪卡展柜】输暗号拆封；也可私信我领取一次性 6 位领卡口令～`,
      dmReplyHint: formattedCode
        ? `你的挑战战利品 ${item.serialNumber} 一次性领卡口令是：${formattedCode} （仅限本人拆封 1 次，去海盐小屋点右上角【🏆 闪卡展柜】输入即可抽取 5 款 3D 闪卡之一！）`
        : '该编号已完成幂等登记，如先前口令遗失请核对原始发放记录。',
    };
  }

  async function grantTrophy(body = {}) {
    const triggerType = String(body.triggerType || '').trim();
    if (!Object.prototype.hasOwnProperty.call(TRIGGER_BADGES, triggerType)) {
      throw makeError(
        400,
        'invalid_trigger_type',
        `无效战绩类型，仅允许: ${Object.keys(TRIGGER_BADGES).join(', ')}`,
      );
    }

    const winnerNickname = cleanText(body.winnerNickname, 24);
    const episodeTag = cleanText(body.episodeTag, 60);
    const reasonSummary = cleanText(body.reasonSummary, 160);
    const grantKey = cleanText(body.grantKey, 96);
    const boundFriendToken = sanitizeId(body.boundFriendToken, 80);

    if (!winnerNickname) throw makeError(400, 'missing_winner_nickname', 'winnerNickname 不能为空');
    if (!episodeTag) throw makeError(400, 'missing_episode_tag', 'episodeTag 不能为空');
    if (!reasonSummary) throw makeError(400, 'missing_reason_summary', 'reasonSummary 不能为空');

    if (grantKey) {
      const existing = state.items.find((x) => x.grantKey && x.grantKey === grantKey);
      if (existing) {
        return {
          ok: true,
          idempotentReplay: true,
          trophy: toPublicItem(existing),
          claimCode: null,
          opsGuide: buildOpsGuide(existing, null),
        };
      }
    }

    const serialNo = state.nextSerial++;
    const serialNumber = formatSerialNumber(serialNo);
    const codePair = generateClaimCode();
    const claimCodeSalt = crypto.randomBytes(16).toString('hex');
    const claimCodeHash = sha256Hex(`${claimCodeSalt}:${codePair.raw}`);

    const nickLower = winnerNickname.toLowerCase();
    const actors = readFishbowlActors();
    const matchedActors = actors.filter(
      (a) =>
        String(a.nicknameLower || String(a.nickname || '').toLowerCase()) === nickLower &&
        Boolean(a.hasPasscode && a.passcodeSalt && a.passcodeHash),
    );
    const matchedActorIds = matchedActors.map((a) => String(a.actorId)).filter(Boolean);

    const nowIso = new Date().toISOString();
    const item = {
      serialNo,
      serialNumber,
      triggerType,
      triggerBadge: TRIGGER_BADGES[triggerType],
      episodeTag,
      winnerNickname,
      reasonSummary,
      ...(grantKey ? { grantKey } : {}),
      status: 'pending_claim',
      grantedAt: nowIso,
      claimedAt: null,
      claimCodeSalt,
      claimCodeHash,
      claimCodeConsumed: false,
      matchedActorId: matchedActorIds[0] || null,
      matchedActorIds,
      ...(boundFriendToken ? { boundFriendTokenHash: sha256Hex(`ftok:${boundFriendToken}`) } : {}),
      cardId: null,
      cardTitle: null,
      cardRarity: null,
      claimedByTokenHash: null,
    };

    state.items.push(item);
    await persistLedger();

    return {
      ok: true,
      trophy: toPublicItem(item),
      claimCode: codePair.formatted,
      opsGuide: buildOpsGuide(item, codePair.formatted),
    };
  }

  async function finalizeClaim(item, friendTokenRaw) {
    const effectiveFriendToken =
      sanitizeId(friendTokenRaw, 80) || `ftok_${crypto.randomBytes(12).toString('hex')}`;
    const tokenHash = sha256Hex(`ftok:${effectiveFriendToken}`);
    const picked = HOLO_CARD_CATALOG[crypto.randomInt(0, HOLO_CARD_CATALOG.length)];
    const nowIso = new Date().toISOString();

    item.status = 'claimed';
    item.claimCodeConsumed = true;
    item.claimedAt = nowIso;
    item.cardId = picked.cardId;
    item.cardTitle = picked.title;
    item.cardRarity = picked.rarity;
    item.claimedByTokenHash = tokenHash;

    await persistLedger();

    return {
      ok: true,
      friendToken: effectiveFriendToken,
      trophy: toPublicItem(item),
      card: picked,
    };
  }

  async function claimTrophy(body = {}, { clientIp = 'unknown', friendToken = '' } = {}) {
    const ipKey = `claim:${String(clientIp || 'unknown')}`;
    if (isIpRateLimited(ipKey)) {
      throw makeError(429, 'rate_limited', '验证错误次数过多，请稍后再试');
    }

    const mode = String(body.mode || '').trim();
    const reqFriendToken = friendToken || body.friendToken || '';

    if (mode === 'code') {
      const normalized = normalizeClaimCode(body.claimCode);
      if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(normalized)) {
        recordIpFailure(ipKey);
        throw makeError(403, 'invalid_claim_code', '领卡口令格式无效或不存在');
      }

      let matched = null;
      for (const it of state.items) {
        if (!it.claimCodeSalt || !it.claimCodeHash) continue;
        const candidateHash = sha256Hex(`${it.claimCodeSalt}:${normalized}`);
        if (timingSafeStrEqual(candidateHash, it.claimCodeHash)) {
          matched = it;
          break;
        }
      }

      if (!matched) {
        recordIpFailure(ipKey);
        throw makeError(403, 'invalid_claim_code', '领卡口令错误或不存在');
      }

      if (matched.status === 'claimed' || matched.claimCodeConsumed) {
        throw makeError(409, 'already_claimed', `${matched.serialNumber} 已被拆封领取，不可重复使用`);
      }

      return finalizeClaim(matched, reqFriendToken);
    }

    if (mode === 'passcode') {
      const nickname = cleanText(body.nickname, 24);
      const passcode = String(body.passcode ?? '').trim();
      const serialFilter = cleanText(body.serialNumber || '', 24).toUpperCase();

      if (!nickname || !/^[A-Za-z0-9]{4,6}$/.test(passcode)) {
        recordIpFailure(ipKey);
        throw makeError(403, 'passcode_mismatch_or_unset', '昵称或个人暗号未匹配，请改用 6 位领卡口令');
      }

      const nickLower = nickname.toLowerCase();
      const actors = readFishbowlActors();
      const verifiedActorIds = new Set();
      for (const a of actors) {
        if (String(a.nicknameLower || String(a.nickname || '').toLowerCase()) !== nickLower) continue;
        if (!a.hasPasscode || !a.passcodeSalt || !a.passcodeHash) continue;
        const candHash = sha256Hex(`${a.passcodeSalt}:${passcode}`);
        if (timingSafeStrEqual(candHash, a.passcodeHash)) {
          verifiedActorIds.add(String(a.actorId));
        }
      }

      if (verifiedActorIds.size === 0) {
        recordIpFailure(ipKey);
        throw makeError(403, 'passcode_mismatch_or_unset', '该昵称未设置暗号或暗号不匹配，请使用 6 位领卡口令');
      }

      const matchingItems = state.items
        .filter((it) => {
          if (String(it.winnerNickname || '').toLowerCase() !== nickLower) return false;
          if (serialFilter) {
            const sn = String(it.serialNumber || '').toUpperCase();
            if (sn !== serialFilter && String(it.serialNo) !== serialFilter.replace(/^#?NO\.?0*/i, '')) {
              return false;
            }
          }
          const linkedIds = Array.isArray(it.matchedActorIds)
            ? it.matchedActorIds
            : (it.matchedActorId ? [it.matchedActorId] : []);
          return linkedIds.some((id) => verifiedActorIds.has(String(id)));
        })
        .sort((a, b) => Number(a.serialNo) - Number(b.serialNo));

      if (!matchingItems.length) {
        recordIpFailure(ipKey);
        throw makeError(403, 'passcode_mismatch_or_unset', '未找到与该暗号绑定的待领战利品，请确认当时已绑定暗号或使用 6 位口令');
      }

      const pendingItem = matchingItems.find((it) => it.status === 'pending_claim' && !it.claimCodeConsumed);
      if (!pendingItem) {
        throw makeError(409, 'already_claimed', '该暗号名下的挑战战利品已全部拆封领取');
      }

      return finalizeClaim(pendingItem, reqFriendToken);
    }

    throw makeError(400, 'invalid_claim_mode', 'mode 仅支持 code 或 passcode');
  }

  function getPublicTrophies() {
    const items = [...state.items]
      .sort((a, b) => Number(b.serialNo) - Number(a.serialNo))
      .map(toPublicItem);
    const totalMinted = state.items.length;
    const totalClaimed = state.items.reduce((acc, it) => acc + (it.status === 'claimed' ? 1 : 0), 0);
    return {
      ok: true,
      serverNow: new Date().toISOString(),
      totalMinted,
      totalClaimed,
      catalog: HOLO_CARD_CATALOG,
      items,
    };
  }

  function getMineTrophies({ friendToken = '', visitorId = '', actorId = '' } = {}) {
    const ftok = sanitizeId(friendToken, 80);
    const ftokHash = ftok ? sha256Hex(`ftok:${ftok}`) : '';
    const vid = sanitizeId(visitorId, 64);
    const aid = sanitizeId(actorId, 48);

    // Security guard: never resolve actor profile without visitorId ownership proof
    let verifiedActor = null;
    if (fishbowl && typeof fishbowl.getActorProfile === 'function' && vid) {
      verifiedActor = fishbowl.getActorProfile(aid || '', vid);
    }

    const claimedCards = [];
    const pendingDrops = [];

    for (const it of [...state.items].sort((a, b) => Number(b.serialNo) - Number(a.serialNo))) {
      const boundMatch = Boolean(ftokHash && it.boundFriendTokenHash && it.boundFriendTokenHash === ftokHash);
      const claimedMatch = Boolean(ftokHash && it.claimedByTokenHash && it.claimedByTokenHash === ftokHash);

      if (it.status === 'claimed') {
        if (claimedMatch || boundMatch) {
          claimedCards.push(toPublicItem(it));
        }
        continue;
      }

      if (it.status === 'pending_claim') {
        const linkedIds = Array.isArray(it.matchedActorIds)
          ? it.matchedActorIds
          : (it.matchedActorId ? [it.matchedActorId] : []);
        const actorPasscodeMatch = Boolean(
          verifiedActor &&
          verifiedActor.hasPasscode &&
          verifiedActor.actorId &&
          linkedIds.includes(verifiedActor.actorId),
        );
        if (boundMatch || actorPasscodeMatch) {
          pendingDrops.push(toPublicItem(it));
        }
      }
    }

    return {
      ok: true,
      boundNickname: verifiedActor?.nickname || '',
      hasPasscode: Boolean(verifiedActor?.hasPasscode),
      pendingDrops,
      claimedCards,
    };
  }

  return {
    verifyAdminBearer,
    grantTrophy,
    claimTrophy,
    getPublicTrophies,
    getMineTrophies,
    HOLO_CARD_CATALOG,
    TRIGGER_BADGES,
  };
}
