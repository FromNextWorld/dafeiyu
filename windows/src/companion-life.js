const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
function clean(value, limit = 3000) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

const ROOM_ORIGIN = 'pet-room://cottage/';
const ROOM_FEEDS = {
  guestbook: { label: '便签留言', array: 'notes', field: 'message' },
  suggestions: { label: '许愿与建议', array: 'suggestions', field: 'content' },
};
const ROOM_ACTIONS = {
  rice: {
    fact: '你在海盐小屋给我打了一碗热饭',
    bubble: '刚盛的那碗还冒热气呢，嘿嘿。',
    interest: '在小屋一起吃热饭', thought: '碗还放在小屋呢。下次一起趁热吃？',
    expression: 'completed', motion: 'belly_happy',
  },
  dance: {
    fact: '你在海盐小屋点了我的可爱颂变脸舞',
    bubble: '最后那个比耶，你看清了吗？',
    interest: '可爱颂变脸舞', thought: '我突然想练练最后那个比耶。下次你来看呀？',
    expression: 'surprised', motion: 'tailwag',
  },
};
const DAY = 86_400_000;
const MAX_COMMENTS = 5000;

function readStore(directory, filename, initial) {
  const file = path.join(directory, filename);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('本机记录读不出来，已保留原文件。', { cause: error });
    data = initial;
  }
  return {
    get data() { return data; },
    write(next) {
      fs.mkdirSync(directory, { recursive: true });
      const temporary = file + '.tmp';
      fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temporary, file);
      data = next;
    },
  };
}

// External public feeds are disconnected in the local edition.
async function readRoomFeed() { return []; }

function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

function privateText(value) {
  return /https?:|\S+@\S+\.\S+|\d{6,}|api[_ -]?key|token|cookie|凭证|密码|验证码|身份证|银行卡|手机号|住址|电话|密钥/i.test(value)
    ? '' : clean(value, 80);
}

function chatFacts(raw) {
  if (typeof raw !== 'string' || !privateText(raw)) return [];
  const patterns = [
    ['称呼', /^(?:以后)?(?:请)?叫我([^，。！；\n]{1,16})/u],
    ['偏好', /^(?:我最近|我一直|我)(?:很)?(?:喜欢|更喜欢|爱玩|爱看|在学)([^，。！；\n]{2,30})/u],
    ['近况', /^(?:我最近|最近我)(?:在|忙着|打算)([^，。！；\n]{2,34})/u],
    ['约定', /^(?:说好(?:了)?[，、 ]*|我们约好[，、 ]*|下次(?:我们)?一起)([^。！；\n]{2,40})/u],
  ];
  const facts = [];
  for (const [kind, pattern] of patterns) {
    const match = pattern.exec(raw.trim());
    const text = privateText(match?.[1]?.replace(/[!？?！。…～~]+$/u, ''));
    if (text && !/[？?]|是不是|还是|或者|的话|吗$/u.test(text)) facts.push({ kind, text, origin: '唠嗑' });
  }
  return facts;
}

function memorySummary(items, now) {
  const publicItems = items.slice().reverse().map(({ original, ...entry }) => entry);
  const room = items.filter(item => item.kind === '小屋' && item.action && now - item.at <= 10 * DAY).slice(-8);
  const signals = new Map();
  for (const [index, item] of room.entries()) {
    const weight = 0.77 ** (room.length - index - 1) * 0.5 ** (Math.max(0, now - item.at) / (2 * DAY));
    const previous = signals.get(item.action) || { count: 0, score: 0, action: item.action };
    previous.count++;
    previous.score += weight;
    signals.set(item.action, previous);
  }
  const trend = [...signals.values()].filter(entry => entry.count >= 2 && entry.score >= 0.85)
    .sort((a, b) => b.score - a.score)[0];
  const interest = trend ? ROOM_ACTIONS[trend.action] : null;
  return {
    items: publicItems, interest: interest?.interest || '', thought: interest?.thought || '',
    cue: interest ? { expression: interest.expression, motion: interest.motion } : null,
  };
}

class CompanionLife {
  constructor(directory, { now = Date.now, fetchFeed = readRoomFeed } = {}) {
    this.now = now;
    this.fetchFeed = fetchFeed;
    this.inbox = readStore(directory, 'public-inbox.json', { rows: [], coverage: [], feeds: {}, removed: [] });
    this.memory = readStore(directory, 'owner-memory.json', { items: [], forgotten: [] });
    this.feedErrors = new Set();
    this.refreshing = null;
  }

  snapshot() {
    const { rows, feeds } = this.inbox.data;
    // Project public room fields only. Never revive earlier imports or drafts.
    return {
      rows: rows.filter(row => row.platform === '海盐小屋' && Object.hasOwn(ROOM_FEEDS, row.kind)).reverse()
        .map(({key, kind, title, author, original, reply, replyCached, source, publishedAt}) =>
          ({key, kind, title, author, original, reply, replyCached, source, publishedAt})),
      feeds: Object.entries(ROOM_FEEDS).map(([kind, feed]) => ({
        kind, title: feed.label, url: ROOM_ORIGIN + 'api/room/' + kind,
        ...(feeds[kind] || { state: 'uncovered' }),
        ...(this.feedErrors.has(kind) ? { state: 'failed' } : {}),
      })),
      memory: memorySummary(this.memory.data.items, this.now()),
    };
  }

  refreshRoom() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.updateRoom().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async updateRoom() {
    const kinds = Object.keys(ROOM_FEEDS);
    const results = await Promise.allSettled(kinds.map(kind => this.fetchFeed(kind)));
    const next = structuredClone(this.inbox.data);
    const entries = new Map(next.rows.map(row => [row.key, row]));
    for (const [index, kind] of kinds.entries()) {
      const result = results[index];
      if (result.status === 'rejected') {
        this.feedErrors.add(kind);
        continue;
      }
      const ids = new Set(result.value.map(row => row.key));
      for (const old of entries.values()) {
        if (old.kind === kind && !ids.has(old.key)) old.notPresent = true;
      }
      for (const row of result.value) {
        if (next.removed.includes(hash(row.key))) continue;
        const old = entries.get(row.key);
        entries.set(row.key, {
          ...old, ...row,
          reply: row.reply || old?.reply || '',
          replyCached: !row.reply && Boolean(old?.reply),
        });
      }
      next.feeds[kind] = { state: result.value.length ? 'live' : 'empty', verifiedAt: this.now(), count: result.value.length };
      this.feedErrors.delete(kind);
    }
    next.rows = [...entries.values()];
    if (next.rows.length > MAX_COMMENTS) throw new Error('本机来信空间已满。');
    this.inbox.write(next);
  }

  rememberChat(input) {
    for (const fact of chatFacts(input)) {
      const textKey = hash(fact.kind + ':' + fact.text.toLowerCase());
      this.addMemory({ ...fact, id: textKey, original: textKey });
    }
  }

  rememberRoom(action, eventId) {
    const event = ROOM_ACTIONS[action];
    if (!event || typeof eventId !== 'string' || !/^[a-f\d-]{36}$/i.test(eventId)) return null;
    const id = hash('room:' + eventId);
    const saved = this.addMemory({ kind: '小屋', origin: '本机小屋', text: event.fact, action, id, original: id });
    return saved ? { text: event.bubble, expression: event.expression, motion: event.motion } : null;
  }

  addMemory(entry) {
    const data = this.memory.data;
    if (data.forgotten.includes(entry.id) || data.items.some(item => item.id === entry.id)) return false;
    const replaced = entry.kind === '称呼' ? data.items.filter(item => item.kind === '称呼') : [];
    const items = data.items.filter(item => !replaced.includes(item));
    this.memory.write({
      items: [...items, { ...entry, at: this.now() }].slice(-180),
      forgotten: [...new Set([...data.forgotten, ...replaced.flatMap(item => [item.id, item.original, hash(item.kind + ':' + item.text.toLowerCase())])])],
    });
    return true;
  }

  editMemory(id, action, raw) {
    const next = structuredClone(this.memory.data);
    const idx = next.items.findIndex(entry => entry.id === id);
    if (idx === -1) throw new Error('找不到这条记忆。');
    const item = next.items[idx];
    if (!['forget', 'correct'].includes(action)) throw new Error('无法执行该操作。');
    if (action === 'forget') next.items.splice(idx, 1);
    else {
      const text = privateText(raw);
      if (!text) throw new Error('请用不含凭证或联系方式的简短内容。');
      if (text === item.text) return;
      next.items[idx] = { ...item, text, action: undefined };
    }
    next.forgotten = [...new Set([...next.forgotten, item.original, hash(item.kind + ':' + item.text.toLowerCase())])];
    this.memory.write(next);
  }

  recall(input) {
    if (typeof input !== 'string') return null;
    const memory = memorySummary(this.memory.data.items, this.now());
    const find = kind => memory.items.find(item => item.kind === kind);
    let reply;
    if (/叫我什么|我叫什么|我的称呼|你怎么称呼我/.test(input)) {
      reply = find('称呼') ? `我记得你让我叫你${find('称呼').text}。` : '这会儿我的小本子上还没有你的称呼。';
    } else if (/你的梦想|有什么梦想|你想做什么|你最近(?:喜欢|想玩|想做)|你的兴趣/.test(input)) {
      reply = memory.thought || '还没想定呢，今天先看看有什么好玩的。';
    } else if (/上次.*小屋|小屋.*(?:上次|做过|记得)|刚才.*小屋/.test(input)) {
      const item = find('小屋');
      reply = item ? `我记得，${item.text}。` : '我这会儿翻不到咱俩在小屋的那一页。';
    } else if (/我喜欢什么|我的爱好|我们约好|上次说好|你记得我|还记得我|记得什么/.test(input)) {
      const kind = /喜欢|爱好/.test(input) ? '偏好' : /约好|说好/.test(input) ? '约定' : null;
      const item = kind ? find(kind) : memory.items.find(entry => entry.origin === '唠嗑');
      reply = item ? `我记得一条${item.kind}，${item.text}。` : '这条我在小本子上没找到。';
    }
    return reply ? { ok: true, mode: 'memory', reply, expression: 'completed', motion: 'nod' } : null;
  }
}

module.exports = { CompanionLife, readRoomFeed };
