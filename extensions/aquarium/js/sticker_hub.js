// Sea Salt Cottage x Dafeiyu — Pure Free Standalone Zero-AI Companion Hub
// 0 AI · 0 Payments · 0 Login · TapTap (?taptap=1) & Astrocade Static-Fallback Compatible
// Includes:
//   1) Warm Room Counters (👣 拜访次数 + 🍚 已打米饭碗数) with API + localStorage fallback
//   2) Unified 🍚 给小肥鱼打米饭 & 💃 看跳舞 room interactions
//   3) 🖼️ 表情包 (7 套共 28 张 <500KB 透明白边 PNG + Lightbox 大图长按保存 + 整套 ZIP)
//   4) 📌 留言板 (3 大极简身份胶囊 + 可改署名框 + 身份筛选 + 历史兼容)
//   5) 📮 许愿 / 建议 (5 个大白话分类标签 + TapTap 评论区引导开关)
(function () {
  'use strict';

  const Q = new URLSearchParams(location.search);
  const TAPTAP_MODE = Q.get('taptap') === '1' || Q.get('taptap') === 'true' || window.__TAPTAP_BUILD === true;
  const OWNER_ROOM = location.protocol === 'pet-room:' && Boolean(window.petRoom);
  window.__TAPTAP_MODE = TAPTAP_MODE;

  const LS_STATS_KEY = 'seasalt_room_stats_v2';
  const LS_VISITOR_ID_KEY = 'seasalt_visitor_id_v1';
  const LS_LOCAL_VISITOR_COUNTED_KEY = 'seasalt_local_visitor_counted_v1';
  const LS_GUESTBOOK_KEY = 'seasalt_guestbook_v2';
  const LS_SUGGESTIONS_KEY = 'seasalt_suggestions_v2';

  const ROLES = [
    { id: 'whale', label: '🐳 大肥鱼', defaultAuthor: '路过的大肥鱼' },
    { id: 'human', label: '👤 人类', defaultAuthor: '路过的人类' },
    { id: 'ai',    label: '🤖 其他 AI', defaultAuthor: '串门的 AI' },
  ];
  const ROLE_MAP = Object.fromEntries(ROLES.map((r) => [r.id, r]));
  const DEFAULT_AUTHOR_SET = new Set(ROLES.map((r) => r.defaultAuthor));

  const WISH_CATS = [
    '🎮 新玩法 / 互动',
    '🖼️ 新表情包',
    '🛠️ 体验优化',
    '🐛 Bug 反馈',
    '💬 其他',
  ];

  // Built-in static catalog fallback (7 packs / 28 curated <500KB transparent white-border PNGs)
  const STATIC_PACKS_FALLBACK = [
    {
      id: 'pack_worker_slack',
      title: '打工人摸鱼防崩溃',
      category: '摸鱼打工',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'work_01', label: '今天还没有人喂本鱼吃白饭', url: './assets/stickers/pack_worker_slack/work_01.png', bytes: 265628, downloads: 0 },
        { id: 'work_02', label: '把屏幕关了就不报错了', url: './assets/stickers/pack_worker_slack/work_02.png', bytes: 208737, downloads: 0 },
        { id: 'work_03', label: '别催了，本鱼已关机', url: './assets/stickers/pack_worker_slack/work_03.png', bytes: 252026, downloads: 0 },
        { id: 'work_04', label: '辞了就辞了呗，本鱼还在', url: './assets/stickers/pack_worker_slack/work_04.png', bytes: 231044, downloads: 0 },
      ],
    },
    {
      id: 'pack_feed_you',
      title: '本鱼养你 · 暖心干饭',
      category: '干饭日常',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'feed_01', label: '别担心，本鱼养你', url: './assets/stickers/pack_feed_you/feed_01.png', bytes: 254175, downloads: 0 },
        { id: 'feed_02', label: '白饭管够，先吃饭', url: './assets/stickers/pack_feed_you/feed_02.png', bytes: 196273, downloads: 0 },
        { id: 'feed_03', label: '你先歇着，活交给本鱼', url: './assets/stickers/pack_feed_you/feed_03.png', bytes: 240071, downloads: 0 },
        { id: 'feed_04', label: '存款留着吃饭不许乱花', url: './assets/stickers/pack_feed_you/feed_04.png', bytes: 197623, downloads: 0 },
      ],
    },
    {
      id: 'pack_bath_cute',
      title: '海盐洗刷刷 · 软萌贴纸',
      category: '可爱撒娇',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'cute_01', label: '搓手柄得意小鲸鱼', url: './assets/stickers/pack_bath_cute/cute_01.png', bytes: 294600, downloads: 0 },
        { id: 'cute_02', label: '海盐泡泡笑眯眯', url: './assets/stickers/pack_bath_cute/cute_02.png', bytes: 302935, downloads: 0 },
        { id: 'cute_03', label: '双手揉脸软乎乎', url: './assets/stickers/pack_bath_cute/cute_03.png', bytes: 298389, downloads: 0 },
        { id: 'cute_04', label: '香喷喷烤地瓜投喂', url: './assets/stickers/pack_bath_cute/cute_04.png', bytes: 301222, downloads: 0 },
      ],
    },
    {
      id: 'pack_douyin_eat',
      title: '抖音日常斗图 · 干饭嘴硬篇',
      category: '干饭日常',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'dy_eat_01', label: '嘻嘻，骗到一碗饭', url: './assets/stickers/pack_douyin_eat/dy_eat_01.png', bytes: 271023, downloads: 0 },
        { id: 'dy_eat_02', label: '这个是我吗', url: './assets/stickers/pack_douyin_eat/dy_eat_02.png', bytes: 318417, downloads: 0 },
        { id: 'dy_eat_03', label: '17张牌你能秒我', url: './assets/stickers/pack_douyin_eat/dy_eat_03.png', bytes: 250235, downloads: 0 },
        { id: 'dy_eat_04', label: '脑子转不动了，先吃碗白饭', url: './assets/stickers/pack_douyin_eat/dy_eat_04.png', bytes: 228609, downloads: 0 },
      ],
    },
    {
      id: 'pack_douyin_roast',
      title: '抖音日常斗图 · 挨骂接招篇',
      category: '生气吐槽',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'dy_roast_01', label: '对不起，刚才本鱼说话太大声了', url: './assets/stickers/pack_douyin_roast/dy_roast_01.png', bytes: 213157, downloads: 0 },
        { id: 'dy_roast_02', label: '被扔臭鸡蛋，我才没错', url: './assets/stickers/pack_douyin_roast/dy_roast_02.png', bytes: 206974, downloads: 0 },
        { id: 'dy_roast_03', label: '嗯…大王不要骂本鱼嘛', url: './assets/stickers/pack_douyin_roast/dy_roast_03.png', bytes: 186748, downloads: 0 },
        { id: 'dy_roast_04', label: '你尽管骂，反正骂我也算 token', url: './assets/stickers/pack_douyin_roast/dy_roast_04.png', bytes: 262363, downloads: 0 },
      ],
    },
    {
      id: 'pack_douyin_slack',
      title: '抖音日常斗图 · 摸鱼开溜篇',
      category: '摸鱼打工',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'dy_slack_01', label: '服务器繁忙，本鱼先溜啦', url: './assets/stickers/pack_douyin_slack/dy_slack_01.png', bytes: 202888, downloads: 0 },
        { id: 'dy_slack_02', label: '本鱼先睡了，天塌下来明天再说', url: './assets/stickers/pack_douyin_slack/dy_slack_02.png', bytes: 256585, downloads: 0 },
        { id: 'dy_slack_03', label: '本鱼大意了，居然被豆包秒了', url: './assets/stickers/pack_douyin_slack/dy_slack_03.png', bytes: 206629, downloads: 0 },
        { id: 'dy_slack_04', label: '吃饱睡大觉，天塌下来明天再干', url: './assets/stickers/pack_douyin_slack/dy_slack_04.png', bytes: 261176, downloads: 0 },
      ],
    },
    {
      id: 'pack_mood_daily',
      title: '气鼓鼓与打机日常',
      category: '生气吐槽',
      author: 'FromNextWorld',
      downloads: 0,
      stickers: [
        { id: 'mood_01', label: '叉腰嘟嘴不服气', url: './assets/stickers/pack_mood_daily/mood_01.png', bytes: 300672, downloads: 0 },
        { id: 'mood_02', label: '海盐沙发打机超开心', url: './assets/stickers/pack_mood_daily/mood_02.png', bytes: 335024, downloads: 0 },
        { id: 'mood_03', label: '开心分享今日大事', url: './assets/stickers/pack_mood_daily/mood_03.png', bytes: 303157, downloads: 0 },
        { id: 'mood_04', label: '想休息就休息，随时跟上', url: './assets/stickers/pack_mood_daily/mood_04.png', bytes: 212060, downloads: 0 },
      ],
    },
  ];

  const DEFAULT_LOCAL_NOTES = [];

  const DEFAULT_LOCAL_SUGGESTIONS = [];

  const HOTSPOTS = [
    {
      id: 'gallery',
      action: () => openModal('gallery'),
      icon: '🖼️',
      title: '表情包',
      sub: '28 张透明白边 PNG',
      worldPos: [1.02, 0.88, -4.35],
    },
    {
      id: 'rice',
      action: (event) => feedRice(event),
      icon: '🍚',
      title: '给她打米饭',
      sub: '盛一碗香喷喷大白饭',
      worldPos: [3.00, 0.66, -1.78],
    },
    {
      id: 'arcade',
      action: () => window.__TV_ARCADE && window.__TV_ARCADE.open('gomoku'),
      icon: '🎮',
      title: '电视游戏机',
      sub: '五子棋 / 桌上冰球 1v1',
      worldPos: [4.75, 1.05, -3.10],
    },
    {
      id: 'guestbook',
      action: () => openModal('guestbook'),
      icon: '📌',
      title: '留言板',
      sub: TAPTAP_MODE ? '前往 TapTap 评论区' : '3身份打卡 · 许愿/建议',
      worldPos: [4.25, 1.32, -4.25],
    },
  ];

  function inferRole(note) {
    if (note.role && ROLE_MAP[note.role]) return note.role;
    const txt = `${note.author || note.nickname || ''} ${note.message || ''}`.toLowerCase();
    if (/\bai\b|agent|claude|codex|gemini|bot|机器人|串门的 ai/i.test(txt)) return 'ai';
    if (/大肥鱼|小肥鱼|蓝鲸|干饭人|本鱼/.test(txt)) return 'whale';
    return 'human';
  }

  function normalizeNote(note, fromServer = false) {
    const role = inferRole(note);
    const author = String(note.author || note.nickname || ROLE_MAP[role].defaultAuthor).trim().slice(0, 16) || ROLE_MAP[role].defaultAuthor;
    const { ownerReply, ...fields } = note;
    return {
      ...fields,
      ...(fromServer && typeof ownerReply === 'string' ? { ownerReply } : {}),
      role,
      author,
      nickname: author,
      likes: Math.max(0, Number(note.likes) || 0),
      likedByMe: Boolean(note.likedByMe),
    };
  }

  function normalizeWish(item, fromServer = false) {
    const role = ROLE_MAP[item && item.role] ? item.role : 'whale';
    const author = String((item && item.author) || ROLE_MAP[role].defaultAuthor).trim().slice(0, 16) || ROLE_MAP[role].defaultAuthor;
    return {
      id: (item && item.id) || ('loc_sg_' + Math.random().toString(36).slice(2, 8)),
      category: String((item && item.category) || '💬 其他'),
      content: String((item && item.content) || ''),
      role,
      author,
      likes: Math.max(0, Number(item && item.likes) || 0),
      likedByMe: Boolean(item && item.likedByMe),
      createdAt: (item && item.createdAt) || new Date().toISOString(),
      ...(fromServer && typeof item?.ownerReply === 'string' ? { ownerReply: item.ownerReply } : {}),
    };
  }

  const state = {
    open: false,
    statsPopoverOpen: false,
    modalMode: 'gallery', // 'gallery' | 'guestbook' | 'suggestions'
    stats: { uniqueVisitors: 0, visits: 0, riceBowls: 0, gamePlays: { gomoku: 0, hockey: 0 } },
    usingStaticFallback: TAPTAP_MODE,
    // Gallery (33 stickers / 7 packs)
    category: '全部',
    query: '',
    categories: ['全部', '干饭日常', '摸鱼打工', '可爱撒娇', '生气吐槽', '手书贴纸'],
    packs: STATIC_PACKS_FALLBACK,
    // Guestbook (3 roles + custom author + role filter + likes)
    notes: DEFAULT_LOCAL_NOTES,
    roleFilter: 'all', // 'all' | 'whale' | 'human' | 'ai'
    selectedRole: 'whale',
    authorDraft: ROLE_MAP.whale.defaultAuthor,
    selectedColor: 'cream',
    noteDraft: '',
    // Public Wish / Suggestions Upvote Board (5 plain tags + sort + category filter + likes)
    suggestions: DEFAULT_LOCAL_SUGGESTIONS,
    wishCat: WISH_CATS[0],
    wishDraft: '',
    wishSort: 'hot', // 'hot' (🔥 高赞优先) | 'new' (🕒 最新发布)
    wishFilterCat: '全部',
    submitting: false,
  };

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k === 'onclick') node.addEventListener('click', v);
      else if (k.startsWith('data-')) node.setAttribute(k, v);
      else if (v !== undefined && v !== null) node[k] = v;
    }
    for (const c of children) {
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  function renderOwnerReply(text) {
    if (!text) return null;
    return el('div', { className: 'sh-owner-reply' }, [
      el('div', { className: 'sh-owner-reply-label', textContent: '🐳 大肥鱼 · 站方回复' }),
      el('div', { className: 'sh-owner-reply-text', textContent: text }),
    ]);
  }

  function showRoomToast(msg, ms = 3200) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hide');
    clearTimeout(showRoomToast._t);
    showRoomToast._t = setTimeout(() => toast.classList.add('hide'), ms);
  }

  function formatKB(bytes) {
    return Math.max(1, Math.round(Number(bytes || 0) / 1024)) + ' KB';
  }

  function loadLocalJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveLocalJson(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch {}
  }

  // ---- Full Stats (Unique Visitors + Visits + Rice Bowls + Gomoku / Hockey Plays) ----
  function getOrCreateVisitorId() {
    try {
      let vid = localStorage.getItem(LS_VISITOR_ID_KEY);
      if (vid && vid.length >= 6) return vid;
      const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
      vid = 'v_' + rand;
      localStorage.setItem(LS_VISITOR_ID_KEY, vid);
      return vid;
    } catch {
      return 'v_anon_' + Math.random().toString(36).slice(2, 10);
    }
  }

  function applyStatsPayload(data) {
    if (!data) return;
    const gp = data.gamePlays || {};
    state.stats = {
      uniqueVisitors: Math.max(0, Number(data.uniqueVisitors ?? 0) || 0),
      visits: Math.max(0, Number(data.visits ?? 0) || 0),
      riceBowls: Math.max(0, Number(data.riceBowls ?? 0) || 0),
      gamePlays: {
        gomoku: Math.max(0, Number(gp.gomoku ?? 0) || 0),
        hockey: Math.max(0, Number(gp.hockey ?? 0) || 0),
      },
    };
    updateCounterDisplay();
  }

  function updateCounterDisplay() {
    const s = state.stats;
    const gp = s.gamePlays || { gomoku: 0, hockey: 0 };
    const totalGames = (gp.gomoku || 0) + (gp.hockey || 0);

    const setTxt = (id, val) => {
      const node = document.getElementById(id);
      if (node) {
        if (id.startsWith('mob')) node.dataset.full = String(val);
        node.textContent = String(val);
      }
    };

    // Desktop top-left counter pill
    setTxt('shUniqueCount', s.uniqueVisitors);
    setTxt('shRiceCount', s.riceBowls);
    setTxt('shGomokuCount', gp.gomoku || 0);
    setTxt('shHockeyCount', gp.hockey || 0);
    // Mobile top-left compact pill
    setTxt('mobUniqueCount', s.uniqueVisitors);
    setTxt('mobRiceCount', s.riceBowls);
    setTxt('mobGamesCount', totalGames);
    // Shared clickable Stats Popover Card
    setTxt('spUniqueCount', s.uniqueVisitors);
    setTxt('spVisitsCount', s.visits);
    setTxt('spRiceCount', s.riceBowls);
    setTxt('spGomokuCount', gp.gomoku || 0);
    setTxt('spHockeyCount', gp.hockey || 0);

    if (window.__TV_ARCADE && window.__TV_ARCADE.syncCartridgeTabs) {
      window.__TV_ARCADE.syncCartridgeTabs();
    }
  }

  function toggleStatsPopover(forceState) {
    if (!statsPopover) return;
    const next = typeof forceState === 'boolean' ? forceState : !state.statsPopoverOpen;
    state.statsPopoverOpen = next;
    statsPopover.classList.toggle('open', next);
    if (next && window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
  }

  function spawnPlusOneRicePop() {
    const pop = el('div', { className: 'sh-rice-pop', textContent: '+1 碗🍚' });
    document.body.appendChild(pop);
    setTimeout(() => pop.remove(), 1450);
  }

  async function initRoomStats() {
    if (OWNER_ROOM) {
      state.usingStaticFallback = true;
      return;
    }
    const visitorId = getOrCreateVisitorId();
    const alreadyVisited = (() => {
      try { return sessionStorage.getItem('seasalt_visited_v1') === '1'; } catch { return false; }
    })();

    if (!TAPTAP_MODE) {
      try {
        const res = alreadyVisited
          ? await fetch('./api/room/stats', { cache: 'no-store' })
          : await fetch('./api/room/stats/visit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              visitorId,
              actorId: window.__FISHBOWL_HUD?.getActorId?.() || undefined,
            }),
          });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            state.usingStaticFallback = false;
            try { sessionStorage.setItem('seasalt_visited_v1', '1'); } catch {}
            applyStatsPayload(data);
            return;
          }
        }
      } catch {}
    }

    state.usingStaticFallback = true;
    const saved = loadLocalJson(LS_STATS_KEY, {
      uniqueVisitors: 0,
      visits: 0,
      riceBowls: 0,
      gamePlays: { gomoku: 0, hockey: 0 },
    });
    if (!saved.gamePlays) saved.gamePlays = { gomoku: 0, hockey: 0 };
    if (!alreadyVisited) {
      saved.visits = (saved.visits || 0) + 1;
      let localCounted = false;
      try { localCounted = localStorage.getItem(LS_LOCAL_VISITOR_COUNTED_KEY) === '1'; } catch {}
      if (!localCounted) {
        saved.uniqueVisitors = Math.max(0, (saved.uniqueVisitors || 0) + 1);
        try { localStorage.setItem(LS_LOCAL_VISITOR_COUNTED_KEY, '1'); } catch {}
      }
      saveLocalJson(LS_STATS_KEY, saved);
      try { sessionStorage.setItem('seasalt_visited_v1', '1'); } catch {}
    }
    applyStatsPayload(saved);
  }

  async function reportGamePlay(game) {
    if (OWNER_ROOM) return state.stats;
    if (game !== 'gomoku' && game !== 'hockey') return state.stats;
    if (!TAPTAP_MODE && !state.usingStaticFallback) {
      try {
        const res = await fetch('./api/room/stats/game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ game }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            applyStatsPayload(data);
            return state.stats;
          }
        }
      } catch {}
    }
    if (!state.stats.gamePlays) state.stats.gamePlays = { gomoku: 0, hockey: 0 };
    state.stats.gamePlays[game] = (state.stats.gamePlays[game] || 0) + 1;
    saveLocalJson(LS_STATS_KEY, state.stats);
    updateCounterDisplay();
    return state.stats;
  }

  async function feedRice(event, opts = {}) {
    const note = String(opts && opts.note ? opts.note : '').trim().slice(0, 60);
    const fb = window.__FISHBOWL_HUD;
    const live = fb?.getLive?.() || null;
    const isFreeAwake = Boolean(live && live.isAwake && live.effectiveState === 'in_room_free');
    const r = window.__ROAM;

    if (r) {
      try {
        if (r.interactions && r.interactions.particles) {
          const THREE = window.__t667u_req && window.__t667u_req('vendor/three/three.module.js');
          if (THREE) {
            r.interactions.particles.spawn(new THREE.Vector3(0.92, 0.72, -1.15), '♨️', 3, 0.16);
            r.interactions.particles.spawn(new THREE.Vector3(3.00, 0.55, -1.62), '🍚', 3, 0.16);
          }
        }
        if (r.isVisitorMode && r.isVisitorMode() && r.chibiNpc) {
          if (isFreeAwake) {
            r.chibiNpc.cueActivity('eat_rice', false);
            r.watchResident?.('eat_rice');
          }
          const adult = r.getAdultAvatar && r.getAdultAvatar();
          if (adult) adult.triggerEmote('Happy');
        } else if (r.interactions && r.interactions.fetchOrToggle) {
          r.interactions.fetchOrToggle('bowl');
        }
      } catch {}
    }

    spawnPlusOneRicePop();
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.riceFeed();

    let toastMsg = '🍚 盛好热米饭并放进门口鱼邮筒啦！等希希手机回信～';
    if (!live || !live.isAwake) {
      toastMsg = '💤 希希睡着了（手机没开机），米饭已放进门口鱼邮筒，她醒来就看' + (note ? `（带话：${note}）` : '');
    } else if (live.effectiveState === 'playing_game' || live.effectiveState === 'browsing_social') {
      const gn = live.gameStatus?.gameName ? `《${live.gameStatus.gameName}》` : '手机';
      toastMsg = `🎮 她正抱着手机打${gn}呢，米饭和带话已塞进邮筒，这把打完她翻邮筒算账`;
    } else if (!isFreeAwake) {
      toastMsg = '🍚 热米饭已放进门口鱼邮筒，等希希忙完这阵就查看' + (note ? `（带话：${note}）` : '');
    }
    showRoomToast(toastMsg, 3200);

    if (OWNER_ROOM) {
      if (window.__ROAM_READY && event?.isTrusted && !event.repeat) window.petRoom.record('rice');
      return state.stats;
    }

    if (!TAPTAP_MODE && !state.usingStaticFallback) {
      try {
        const res = await fetch('./api/room/stats/rice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            applyStatsPayload(data);
          }
        }
      } catch {}

      if (fb && fb.submitMailboxEvent) {
        await fb.submitMailboxEvent({
          kind: 'rice_feed',
          summary: note ? `给希希打了一碗热米饭，带话：「${note}」` : '给希希盛了一碗热腾腾的大白米饭',
          detail: note || '屋里电饭煲刚盛好的大白米饭，等希希醒来/空闲享用',
          payload: note ? { note } : undefined,
          silentToast: true,
        });
      }
      return state.stats;
    }

    state.stats.riceBowls = (state.stats.riceBowls || 0) + 1;
    saveLocalJson(LS_STATS_KEY, state.stats);
    updateCounterDisplay();
    return state.stats;
  }

  function watchDance(event) {
    if (window.__ROOM_AUDIO) {
      if (window.__ROOM_AUDIO.unlock) window.__ROOM_AUDIO.unlock();
      if (window.__ROOM_AUDIO.preloadDanceMusic) window.__ROOM_AUDIO.preloadDanceMusic();
      window.__ROOM_AUDIO.sfx.dance();
    }
    const fb = window.__FISHBOWL_HUD;
    const live = fb?.getLive?.() || null;
    const isFreeAwake = Boolean(live && live.isAwake && live.effectiveState === 'in_room_free');
    const r = window.__ROAM;
    if (r) {
      if (r.isVisitorMode && r.isVisitorMode()) {
        if (r.chibiNpc && isFreeAwake) {
          r.chibiNpc.cueActivity('dance_gwiyomi', true, { silentToast: true });
          r.watchResident?.('dance_gwiyomi');
        }
        const adult = r.getAdultAvatar && r.getAdultAvatar();
        if (adult) {
          if (adult.setFaceplate) adult.setFaceplate(1);
          adult.triggerEmote('Happy');
        }
      } else if (r.triggerEmote) {
        r.triggerEmote('gwiyomi', '💃 海风舞2变脸手势舞！');
      }
    }

    if (!live || !live.isAwake) {
      showRoomToast('💤 希希睡着了（手机没开机），看舞邀约已放进门口鱼邮筒，她醒来就看', 3000);
    } else if (!isFreeAwake) {
      showRoomToast('🎮 她正抱着手机忙着呢，看舞邀约已塞进鱼邮筒，打完这把她看', 3000);
    } else {
      showRoomToast('💃 一起跳《海风舞2》，已同步记进鱼邮筒～', 2200);
    }

    if (!TAPTAP_MODE && !OWNER_ROOM && !state.usingStaticFallback && fb && fb.submitMailboxEvent) {
      fb.submitMailboxEvent({
        kind: 'dance_watch',
        summary: '在海盐小屋点了《海风舞2》手势舞邀约',
        detail: isFreeAwake ? '邀请屋里的希希一起跳舞打卡' : '希希当时未空闲，先放进鱼邮筒留念',
        silentToast: true,
      }).catch(() => {});
    }
    if (OWNER_ROOM && window.__ROAM_READY && event?.isTrusted && !event.repeat) window.petRoom.record('dance');
  }

  // ---- Gallery & Guestbook Fetchers ----
  let galleryRequest = 0;
  async function refreshGallery() {
    const version = ++galleryRequest;
    if (!TAPTAP_MODE && !state.usingStaticFallback) {
      try {
        const params = new URLSearchParams();
        if (state.category && state.category !== '全部') params.set('category', state.category);
        if (state.query.trim()) params.set('q', state.query.trim());
        const qs = params.toString() ? '?' + params.toString() : '';
        const res = await fetch('./api/stickers/plaza' + qs, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            if (version !== galleryRequest) return;
            state.categories = data.categories || state.categories;
            state.packs = data.packs || [];
            return;
          }
        }
      } catch {}
    }
    if (version !== galleryRequest) return;
    const q = state.query.trim().toLowerCase();
    state.packs = STATIC_PACKS_FALLBACK.filter((p) => {
      if (state.category !== '全部' && p.category !== state.category) return false;
      if (q) {
        const hay = [p.title, p.author, p.category, ...p.stickers.map((s) => s.label)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async function refreshGuestbook() {
    if (TAPTAP_MODE || OWNER_ROOM) return;
    const vid = getOrCreateVisitorId();
    if (!state.usingStaticFallback) {
      try {
        const res = await fetch(`./api/room/guestbook?visitorId=${encodeURIComponent(vid)}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.notes)) {
            state.notes = data.notes.map(note => normalizeNote(note, true));
            return;
          }
        }
      } catch {}
    }
    state.notes = loadLocalJson(LS_GUESTBOOK_KEY, DEFAULT_LOCAL_NOTES).map(note => normalizeNote(note));
  }

  async function refreshSuggestions() {
    if (TAPTAP_MODE || OWNER_ROOM) return;
    const vid = getOrCreateVisitorId();
    if (!state.usingStaticFallback) {
      try {
        const res = await fetch(`./api/room/suggestions?visitorId=${encodeURIComponent(vid)}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.suggestions)) {
            state.suggestions = data.suggestions.map(item => normalizeWish(item, true));
            return;
          }
        }
      } catch {}
    }
    state.suggestions = loadLocalJson(LS_SUGGESTIONS_KEY, DEFAULT_LOCAL_SUGGESTIONS).map(item => normalizeWish(item));
  }

  async function toggleGuestbookLike(noteId) {
    const vid = getOrCreateVisitorId();
    const target = state.notes.find((n) => n.id === noteId);
    if (!target) return;
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    if (!TAPTAP_MODE && !state.usingStaticFallback) {
      try {
        const res = await fetch('./api/room/guestbook/like', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: noteId, visitorId: vid }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            target.likes = data.likes;
            target.likedByMe = Boolean(data.likedByMe);
            renderModalContent();
            return;
          }
        }
      } catch {}
    }
    target.likedByMe = !target.likedByMe;
    target.likes = Math.max(0, (target.likes || 0) + (target.likedByMe ? 1 : -1));
    saveLocalJson(LS_GUESTBOOK_KEY, state.notes);
    renderModalContent();
  }

  async function toggleWishLike(wishId) {
    const vid = getOrCreateVisitorId();
    const target = state.suggestions.find((w) => w.id === wishId);
    if (!target) return;
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    if (!TAPTAP_MODE && !state.usingStaticFallback) {
      try {
        const res = await fetch('./api/room/suggestions/like', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: wishId, visitorId: vid }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ok) {
            target.likes = data.likes;
            target.likedByMe = Boolean(data.likedByMe);
            renderModalContent();
            return;
          }
        }
      } catch {}
    }
    target.likedByMe = !target.likedByMe;
    target.likes = Math.max(0, (target.likes || 0) + (target.likedByMe ? 1 : -1));
    saveLocalJson(LS_SUGGESTIONS_KEY, state.suggestions);
    renderModalContent();
  }

  function isTouchDevice() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  }

  function updateStickerCountInDom(sticker, pack) {
    if (sticker && sticker.id) {
      document.querySelectorAll(`[data-sticker-dl-count="${sticker.id}"]`).forEach((node) => {
        node.textContent = `⬇ ${sticker.downloads || 0} 次`;
      });
    }
    if (pack && pack.id) {
      const cnt = (pack.stickers || []).length;
      document.querySelectorAll(`[data-pack-meta="${pack.id}"]`).forEach((node) => {
        node.textContent = `作者：${pack.author} · 已被下载 ${pack.downloads || 0} 次 · 整套 ${cnt} 张透明白边 PNG`;
      });
    }
  }

  function findPackByStickerId(stickerId) {
    for (const p of state.packs || []) {
      if ((p.stickers || []).some((s) => s.id === stickerId)) return p;
    }
    return null;
  }

  function triggerDownload(opts) {
    try {
      if (opts && opts.kind === 'pack') {
        const pack = opts.pack;
        const btn = opts.button || null;
        if (!pack) return;
        if (btn && btn.dataset.dlBusy === '1') return;
        const cnt = (pack.stickers || []).length;
        const a = document.createElement('a');
        a.href = `./api/stickers/download-pack/${encodeURIComponent(pack.id)}`;
        a.download = `大肥鱼_${pack.title}_${cnt}张.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();

        pack.downloads = (pack.downloads || 0) + 1;
        updateStickerCountInDom(null, pack);

        if (btn) {
          const origLabel = btn.dataset.origLabel || btn.textContent;
          btn.dataset.origLabel = origLabel;
          btn.dataset.dlBusy = '1';
          btn.disabled = true;
          btn.textContent = '⏳ 已开始打包下载…';
          clearTimeout(btn._dlResetT);
          btn._dlResetT = setTimeout(() => {
            btn.dataset.dlBusy = '0';
            btn.disabled = false;
            btn.textContent = origLabel;
          }, 2000);
        }
        showRoomToast(`📦 已开始打包下载「${pack.title}」全套 ${cnt} 张透明白边贴纸！`, 2800);
        return;
      }

      const sticker = opts && opts.sticker;
      const pack = (opts && opts.pack) || (sticker ? findPackByStickerId(sticker.id) : null);
      const btn = (opts && opts.button) || null;
      if (!sticker) return;

      // Fetch the full-size PNG only for the explicit save gesture.
      const a = document.createElement('a');
      a.href = sticker.url;
      a.download = `大肥鱼_${sticker.label}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      // Immediate optimistic +1 & button feedback
      sticker.downloads = (sticker.downloads || 0) + 1;
      if (pack) pack.downloads = (pack.downloads || 0) + 1;
      updateStickerCountInDom(sticker, pack);

      if (btn) {
        const origLabel = btn.dataset.origLabel || btn.textContent;
        btn.dataset.origLabel = origLabel;
        btn.textContent = '已请求下载';
        clearTimeout(btn._dlResetT);
        btn._dlResetT = setTimeout(() => {
          btn.textContent = origLabel;
        }, 1800);
      }

      const baseToast = `已请求下载「${sticker.label}」(${formatKB(sticker.bytes)} 透明白边 PNG)`;
      showRoomToast(
        isTouchDevice() ? `${baseToast} · 📱 苹果手机也可点图长按「存储到“照片”」` : baseToast,
        isTouchDevice() ? 3600 : 2400
      );

      if (!TAPTAP_MODE && !state.usingStaticFallback) {
        fetch(`./api/stickers/hit/${encodeURIComponent(sticker.id)}`, { method: 'POST' })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data && data.ok) {
              if (typeof data.stickerDownloads === 'number') sticker.downloads = data.stickerDownloads;
              if (pack && typeof data.packDownloads === 'number') pack.downloads = data.packDownloads;
              updateStickerCountInDom(sticker, pack);
            }
          })
          .catch(() => {});
      }
    } catch (e) {
      showRoomToast('⚠️ 保存失败，可点开大图长按保存：' + (e && e.message ? e.message : e), 3200);
    }
  }

  // ---- Lightbox Preview ----
  let lightboxEl = null;
  function openLightbox(sticker) {
    if (!lightboxEl) {
      lightboxEl = el('div', { id: 'shLightbox' });
      lightboxEl.addEventListener('click', (e) => {
        if (e.target === lightboxEl) lightboxEl.classList.remove('open');
      });
      document.body.appendChild(lightboxEl);
    }
    lightboxEl.innerHTML = '';
    const card = el('div', { className: 'sh-lightbox-card' }, [
      el('div', { className: 'sh-pack-head' }, [
        el('div', { className: 'sh-pack-title', textContent: sticker.label }),
        el('button', {
          type: 'button',
          className: 'sh-btn sm',
          onclick: () => lightboxEl.classList.remove('open'),
          textContent: '关闭',
        }),
      ]),
      el('div', { className: 'sh-lightbox-stage' }, [
        el('img', { src: sticker.url, alt: sticker.label }),
      ]),
      el('div', {
        className: 'sh-pack-meta',
        style: 'text-align:center;margin-top:8px;',
        textContent: TAPTAP_MODE
          ? '长按上方高清透明白边贴纸即可保存，或直接欣赏图鉴（512×512 · <500KB）'
          : `手机可长按上方大图存图，或点击下方一键下载（${formatKB(sticker.bytes)} 透明白边 PNG）`,
      }),
      TAPTAP_MODE ? null : el('button', {
        type: 'button',
        className: 'sh-btn primary',
        style: 'width:100%;margin-top:10px;',
        onclick: (e) => triggerDownload({
          kind: 'single',
          sticker,
          pack: findPackByStickerId(sticker.id),
          button: e.currentTarget,
        }),
        textContent: '⬇ 一键下载透明白边 PNG',
      }),
    ]);
    lightboxEl.appendChild(card);
    lightboxEl.classList.add('open');
  }

  // ---- Mount Permanent UI Shells ----
  let hotspotsLayer, counterBadge, statsPopover, backdrop, modal, modalBody;
  const hotspotNodes = [];

  function mountShell() {
    const isMob = document.body.classList.contains('mobile-mode') || window.innerWidth <= 520;
    const gp = state.stats.gamePlays || { gomoku: 0, hockey: 0 };

    // 1) Top-Left Warm Counter Pill (Clickable -> toggles 📊 小屋数据统计 popover)
    counterBadge = el('button', {
      type: 'button',
      id: 'shRoomCounters',
      title: '点击展开 / 收起小屋数据统计',
      onclick: (e) => {
        e.stopPropagation();
        toggleStatsPopover();
      },
    }, [
      el('span', {}, ['👥 来访 ', el('b', { id: 'shUniqueCount', textContent: String(state.stats.uniqueVisitors) }), ' 人']),
      el('span', { className: 'sh-cnt-sep', textContent: '·' }),
      el('span', {}, ['🍚 喂饭 ', el('b', { id: 'shRiceCount', textContent: String(state.stats.riceBowls) }), ' 碗']),
      el('span', { className: 'sh-cnt-sep', textContent: '·' }),
      el('span', {}, ['⚪ 五子棋 ', el('b', { id: 'shGomokuCount', textContent: String(gp.gomoku || 0) }), ' 局']),
      el('span', { className: 'sh-cnt-sep', textContent: '·' }),
      el('span', {}, ['🏒 冰球 ', el('b', { id: 'shHockeyCount', textContent: String(gp.hockey || 0) }), ' 局']),
      el('span', { className: 'sh-cnt-caret', textContent: '▾' }),
    ]);
    document.body.appendChild(counterBadge);
    if (OWNER_ROOM) {
      counterBadge.style.setProperty('display', 'none', 'important');
      const mobileBadge = document.getElementById('mobTopBadge');
      if (mobileBadge) mobileBadge.style.setProperty('display', 'none', 'important');
    }

    // 1b) Shared 📊 小屋数据统计 Popover Card (Desktop & Mobile)
    statsPopover = el('div', { id: 'shStatsPopover', role: 'dialog', 'aria-label': '小屋数据统计' }, [
      el('div', { className: 'sh-sp-head' }, [
        el('span', { className: 'sh-sp-title', textContent: '📊 小屋数据统计' }),
        el('button', {
          type: 'button',
          className: 'sh-sp-close',
          id: 'shStatsPopoverClose',
          onclick: (e) => { e.stopPropagation(); toggleStatsPopover(false); },
          textContent: '✕',
        }),
      ]),
      el('div', { className: 'sh-sp-list' }, [
        el('div', { className: 'sh-sp-row' }, [
          el('span', { textContent: '👥 来访人数' }),
          el('div', {}, [
            el('div', { style: 'text-align:right;' }, [el('b', { id: 'spUniqueCount', textContent: String(state.stats.uniqueVisitors) }), ' 人']),
            el('div', { className: 'sh-sp-sub' }, ['累计进屋 ', el('span', { id: 'spVisitsCount', textContent: String(state.stats.visits) }), ' 次']),
          ]),
        ]),
        el('div', { className: 'sh-sp-row' }, [
          el('span', { textContent: '🍚 喂小肥鱼米饭' }),
          el('span', {}, [el('b', { id: 'spRiceCount', textContent: String(state.stats.riceBowls) }), ' 碗']),
        ]),
        el('div', { className: 'sh-sp-row' }, [
          el('span', { textContent: '⚪ 五子棋游玩' }),
          el('span', {}, [el('b', { id: 'spGomokuCount', textContent: String(gp.gomoku || 0) }), ' 局']),
        ]),
        el('div', { className: 'sh-sp-row' }, [
          el('span', { textContent: '🏒 桌上冰球游玩' }),
          el('span', {}, [el('b', { id: 'spHockeyCount', textContent: String(gp.hockey || 0) }), ' 局']),
        ]),
      ]),
    ]);
    for (const evt of ['mousedown', 'touchstart', 'click']) {
      statsPopover.addEventListener(evt, (e) => e.stopPropagation());
    }
    document.body.appendChild(statsPopover);

    document.addEventListener('click', (e) => {
      if (!state.statsPopoverOpen) return;
      if (counterBadge && counterBadge.contains(e.target)) return;
      const mobBadge = document.getElementById('mobTopBadge');
      if (mobBadge && mobBadge.contains(e.target)) return;
      if (statsPopover && statsPopover.contains(e.target)) return;
      toggleStatsPopover(false);
    });

    // 2) 3D In-Room Floating Hotspots
    hotspotsLayer = el('div', { id: 'shHotspotsLayer' });
    for (const hs of HOTSPOTS.filter(item => !document.body.classList.contains('mobile-mode') && (!OWNER_ROOM || item.id !== 'guestbook'))) {
      const btn = el('button', {
        type: 'button',
        className: 'sh-hotspot',
        id: `shHotspot_${hs.id}`,
        onclick: hs.action,
      }, [
        el('span', { className: 'sh-hotspot-icon', textContent: hs.icon }),
        el('span', { className: 'sh-hotspot-text' }, [
          el('span', { className: 'sh-hotspot-title', textContent: hs.title }),
          el('span', { className: 'sh-hotspot-sub', textContent: hs.sub }),
        ]),
      ]);
      btn.style.display = 'none';
      hotspotsLayer.appendChild(btn);
      hotspotNodes.push({ def: hs, el: btn });
    }
    document.body.appendChild(hotspotsLayer);

    // 3) Top-Right Quick Dock
    const quickDock = document.getElementById('shQuickDock');
    quickDock.append(
      el('button', {
        type: 'button',
        className: 'sh-dock-btn',
        id: 'shDockGallery',
        onclick: () => openModal('gallery'),
      }, [
        '🖼️ 表情包',
        isMob ? null : el('span', { className: 'sh-dock-pill', textContent: '28张' }),
      ]),
      ...(document.body.classList.contains('mobile-mode') ? [] : [el('button', {
        type: 'button',
        className: 'sh-dock-btn warm',
        id: 'shDockArcade',
        onclick: () => window.__TV_ARCADE && window.__TV_ARCADE.open('gomoku'),
      }, [
        '🎮 电视游戏机',
      ])]),
      OWNER_ROOM ? el('span', { className: 'sh-dock-btn', textContent: '本机串门' }) : el('button', {
        type: 'button',
        className: 'sh-dock-btn',
        id: 'shDockGuestbook',
        onclick: () => openModal('guestbook'),
      }, [
        isMob ? '📌 留言' : '📌 留言板',
      ]),
    );
    if (window.__ROOM_AUDIO && window.__ROOM_AUDIO.mountAudioButton) {
      window.__ROOM_AUDIO.mountAudioButton();
    }
    // Never squeeze type horizontally. Compact only the overview; the popover has full numbers.
    const badge = document.getElementById('mobTopBadge');
    if (badge && window.ResizeObserver) {
      const fitCounters = () => {
        const spare = quickDock.getBoundingClientRect().left - badge.offsetLeft - 13;
        const counts = Array.from(badge.querySelectorAll('b'));
        const values = counts.map(el => el.dataset.full || '0');
        const set = (fmt) => counts.forEach((el, i) => {
          const text = fmt(Number(values[i]));
          if (text !== el.textContent) el.textContent = text;
        });
        badge.setAttribute('aria-label', `${values[0]} 人，${values[1]} 碗，${values[2]} 局，查看详情`);
        badge.classList.remove('compact', 'tiny');
        set(String);
        if (badge.offsetWidth > spare) {
          badge.classList.add('compact');
          const format = new Intl.NumberFormat('zh-CN', {notation:'compact', maximumFractionDigits:0});
          set(n => format.format(n));
          if (badge.offsetWidth > spare) badge.classList.add('tiny');
        }
      };
      const observer = new ResizeObserver(fitCounters);
      for (const element of [quickDock, document.documentElement]) observer.observe(element);
      new MutationObserver(fitCounters).observe(badge, {subtree:true, attributes:true, attributeFilter:['data-full']});
    }

    // 4) Main Storybook Modal (Unified 3 Tabs: 🖼️ 表情包 | 📌 留言板 | 📮 许愿 / 建议)
    modalBody = el('div', { className: 'sh-modal-body', id: 'shModalBody' });

    const header = el('div', { className: 'sh-modal-header' }, [
      el('div', { className: 'sh-brand' }, [
        el('div', { className: 'sh-brand-badge', textContent: '🐳' }),
        el('div', {}, [
          el('div', { className: 'sh-brand-title', id: 'shModalTitle', textContent: '海盐小屋 · 陪伴小站' }),
          el('div', { className: 'sh-brand-sub', id: 'shModalSub', textContent: '28 张透明白边表情包 · 3 身份留言板 · 公开许愿投票榜' }),
        ]),
      ]),
      el('div', { className: 'sh-tabs', id: 'shModalTabs', role: 'tablist' }, [
        el('button', { type: 'button', className: 'sh-tab', id: 'shTab_gallery', onclick: () => switchTab('gallery') }, ['🖼️ 表情包']),
        OWNER_ROOM ? null : el('button', { type: 'button', className: 'sh-tab', id: 'shTab_guestbook', onclick: () => switchTab('guestbook') }, [TAPTAP_MODE ? '💬 评论区指南' : '📌 留言板']),
        TAPTAP_MODE || OWNER_ROOM ? null : el('button', { type: 'button', className: 'sh-tab', id: 'shTab_suggestions', onclick: () => switchTab('suggestions') }, ['📮 许愿 / 建议']),
      ]),
      el('button', { type: 'button', className: 'sh-close-btn', id: 'shCloseBtn', onclick: closeModal, textContent: '✕ 回到 3D 小屋' }),
    ]);

    modal = el('div', { id: 'shModal', tabIndex: -1 }, [header, modalBody]);
    backdrop = el('div', { id: 'shModalBackdrop' }, [modal]);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    for (const evt of ['wheel', 'mousedown', 'touchstart']) {
      backdrop.addEventListener(evt, (e) => e.stopPropagation());
    }
    document.body.appendChild(backdrop);

    window.addEventListener('keydown', (e) => {
      if (lightboxEl && lightboxEl.classList.contains('open') && e.code === 'Escape') {
        lightboxEl.classList.remove('open');
        e.stopImmediatePropagation();
        return;
      }
      if (!state.open) return;
      if (e.code === 'Escape') {
        closeModal();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  async function openModal(mode = 'gallery') {
    toggleStatsPopover(false);
    if (window.__FISHBOWL_HUD && window.__FISHBOWL_HUD.closeMailbox) {
      window.__FISHBOWL_HUD.closeMailbox();
    }
    if (window.__TV_ARCADE && window.__TV_ARCADE.isOpen && window.__TV_ARCADE.isOpen()) {
      window.__TV_ARCADE.close();
    }
    state.open = true;
    state.modalMode = mode;
    document.body.classList.add('sh-modal-open');
    if (document.pointerLockElement) document.exitPointerLock();
    backdrop.classList.add('open');
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    syncTabButtons();
    if (modalBody) modalBody.scrollTop = 0;
    renderModalContent();
    if (mode === 'gallery') await refreshGallery();
    else if (mode === 'guestbook') await refreshGuestbook();
    else if (mode === 'suggestions') await refreshSuggestions();
    renderModalContent();
  }

  function closeModal() {
    thumbObserver?.disconnect();
    state.open = false;
    document.body.classList.remove('sh-modal-open');
    if (backdrop) backdrop.classList.remove('open');
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
  }

  function switchTab(mode) {
    state.modalMode = mode;
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    syncTabButtons();
    if (modalBody) modalBody.scrollTop = 0;
    renderModalContent();
    if (mode === 'gallery') refreshGallery().then(renderModalContent).catch(() => {});
    if (mode === 'guestbook') refreshGuestbook().then(renderModalContent).catch(() => {});
    if (mode === 'suggestions') refreshSuggestions().then(renderModalContent).catch(() => {});
  }

  function syncTabButtons() {
    for (const t of ['gallery', 'guestbook', 'suggestions']) {
      const btn = document.getElementById(`shTab_${t}`);
      if (btn) btn.classList.toggle('active', state.modalMode === t);
    }
  }

  // ---- TAB 1: 🖼️ 表情包 (8 Packs / 33 Official Transparent Stickers) ----
  let thumbObserver;
  function observeThumbnails() {
    const images = modalBody.querySelectorAll('img[data-thumb]');
    if (!images.length) return;
    const reveal = img => {
      img.src = img.dataset.thumb;
      img.removeAttribute('data-thumb');
    };
    if (!window.IntersectionObserver) {
      images.forEach(reveal);
      return;
    }
    thumbObserver = new IntersectionObserver((entries, observer) => {
      for (const {isIntersecting, target} of entries) {
        if (!isIntersecting || !target.isConnected || !state.open || !target.dataset.thumb) continue;
        observer.unobserve(target);
        reveal(target);
      }
    }, {root:modalBody, rootMargin:'48px 0px'});
    images.forEach(img => thumbObserver.observe(img));
  }

  function renderStickerItem(sticker, pack) {
    const imgNode = el('img', { alt: sticker.label, decoding: 'async' });
    imgNode.dataset.thumb = `./assets/stickers/thumbs/${encodeURIComponent(sticker.id)}.webp?v=thumb2`;
    const stage = el('div', {
      className: 'sh-sticker-stage sh-clickable',
      title: '点击查看大图（支持手机长按存图）',
      onclick: () => openLightbox(sticker),
    }, [
      imgNode,
      el('span', { className: 'sh-size-tag', textContent: `${formatKB(sticker.bytes)} · 白边PNG` }),
    ]);

    return el('div', { className: 'sh-sticker-item' }, [
      stage,
      el('div', { className: 'sh-sticker-foot' }, [
        el('div', { className: 'sh-sticker-label', title: sticker.label, textContent: sticker.label }),
        el('div', { className: 'sh-sticker-row' }, [
          el('span', {
            'data-sticker-dl-count': sticker.id,
            textContent: TAPTAP_MODE ? '点图看高清大图' : `⬇ ${sticker.downloads || 0} 次`,
          }),
          TAPTAP_MODE
            ? el('button', {
              type: 'button',
              className: 'sh-btn sm',
              onclick: () => openLightbox(sticker),
              textContent: '查看大图',
            })
            : el('button', {
              type: 'button',
              className: 'sh-btn sm',
              'data-dl-sticker': sticker.id,
              onclick: (e) => triggerDownload({
                kind: 'single',
                sticker,
                pack,
                button: e.currentTarget,
              }),
              textContent: '下载 PNG',
            }),
        ]),
      ]),
    ]);
  }

  function renderGalleryTab() {
    const wrap = el('div');
    const shownCount = state.packs.reduce((acc, p) => acc + (p.stickers ? p.stickers.length : 0), 0);

    wrap.appendChild(el('div', { className:'sh-gallery-summary',
      textContent:`${state.packs.length} 套 · ${shownCount} 张　点图看原图，长按可保存` }));

    const catWrap = el('div', { className: 'sh-cats' });
    for (const cat of state.categories) {
      catWrap.appendChild(el('button', {
        type: 'button',
        className: 'sh-cat-chip' + (state.category === cat ? ' active' : ''),
        onclick: () => {
          modalBody.scrollTop = 0;
          state.category = cat;
          refreshGallery().then(renderModalContent);
        },
        textContent: cat,
      }));
    }

    const searchInput = el('input', {
      type: 'search',
      className: 'sh-search-input',
      placeholder: '搜索梗词 / 分类…',
      value: state.query,
    });
    searchInput.addEventListener('input', (e) => {
      modalBody.scrollTop = 0;
      state.query = e.target.value;
      clearTimeout(searchInput._t);
      searchInput._t = setTimeout(() => refreshGallery().then(renderModalContent), 180);
    });

    wrap.appendChild(el('div', { className: 'sh-plaza-bar' }, [
      catWrap,
      el('div', { className: 'sh-search-box' }, [searchInput]),
    ]));

    const list = el('div', { className: 'sh-pack-list' });
    for (const pack of state.packs) {
      const cnt = pack.stickers.length;
      const card = el('div', { className: 'sh-pack-card', 'data-pack-id': pack.id }, [
        el('div', { className: 'sh-pack-head' }, [
          el('div', {}, [
            el('div', { className: 'sh-pack-title-row' }, [
              el('span', { className: 'sh-pack-title', textContent: pack.title }),
              el('span', { className: 'sh-badge blue', textContent: pack.category || '彩铅贴纸' }),
            ]),
            el('div', {
              className: 'sh-pack-meta',
              'data-pack-meta': pack.id,
              textContent: TAPTAP_MODE
                ? `画师：${pack.author} · 整套 ${cnt} 张 512×512 透明白边高清图`
                : `作者：${pack.author} · 已被下载 ${pack.downloads || 0} 次 · 整套 ${cnt} 张透明白边 PNG`,
            }),
          ]),
          TAPTAP_MODE ? null : el('div', { className: 'sh-pack-actions' }, [
            el('button', {
              type: 'button',
              className: 'sh-btn primary sm',
              'data-dl-pack': pack.id,
              onclick: (e) => triggerDownload({
                kind: 'pack',
                pack,
                button: e.currentTarget,
              }),
              textContent: `📦 整套 ${cnt} 张下载 (.zip)`,
            }),
          ]),
        ]),
        el('div', { className: 'sh-sticker-grid' }, pack.stickers.map((s) => renderStickerItem(s, pack))),
      ]);
      list.appendChild(card);
    }
    wrap.appendChild(list);
    return wrap;
  }

  // ---- TAB 2: 📌 留言板 (3 Minimal Roles + Editable Author + Role Filter) ----
  function selectRole(roleId) {
    if (!ROLE_MAP[roleId]) return;
    const prevDraft = state.authorDraft.trim();
    state.selectedRole = roleId;
    // Only auto-replace author when blank or still one of the 3 default role names!
    if (!prevDraft || DEFAULT_AUTHOR_SET.has(prevDraft)) {
      state.authorDraft = ROLE_MAP[roleId].defaultAuthor;
    }
    if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiClick();
    renderModalContent();
  }

  function renderGuestbookTab() {
    const wrap = el('div');

    if (TAPTAP_MODE) {
      wrap.appendChild(el('div', { className: 'sh-taptap-card', id: 'shTapTapGuideCard' }, [
        el('div', { style: 'font-size:44px;margin-bottom:10px;', textContent: '🐳💬🌊' }),
        el('div', { className: 'sh-pack-title', style: 'font-size:17px;margin-bottom:8px;', textContent: '欢迎前往 TapTap 评论区留言与许愿！' }),
        el('p', {
          style: 'font-size:13.5px;line-height:1.75;color:#415678;max-width:520px;margin:0 auto 14px;',
          textContent: '为了给 TapTap 的小伙伴提供更安心清爽的单机游玩环境，海盐小屋内不开启自由公屏发言。欢迎直接在本游戏 TapTap 详情页下方评论区留下你的祝福、干饭打卡或新功能许愿，岛主和大肥鱼每一条都会认真看并回复哦～',
        }),
        el('div', { className: 'sh-badge blue', textContent: '✨ 单机陪伴 · 无内购无广告 · TapTap 评论区见' }),
      ]));
      return wrap;
    }

    // 3 Minimal Role Pills
    const roleRow = el('div', { className: 'sh-role-pills' }, ROLES.map((r) => el('button', {
      type: 'button',
      className: 'sh-role-pill sh-role-' + r.id + (state.selectedRole === r.id ? ' active' : ''),
      id: `shRoleBtn_${r.id}`,
      onclick: () => selectRole(r.id),
      textContent: r.label,
    })));

    // Single-line Editable Author Input (max 16 chars)
    const authorInput = el('input', {
      type: 'text',
      className: 'sh-input sh-author-input',
      id: 'shAuthorInput',
      maxLength: 16,
      placeholder: `署名（最多 16 字，留空默认「${ROLE_MAP[state.selectedRole].defaultAuthor}」）`,
      value: state.authorDraft,
    });
    authorInput.addEventListener('input', (e) => {
      state.authorDraft = e.target.value;
    });

    const msgInput = el('textarea', {
      className: 'sh-textarea',
      id: 'shGuestbookInput',
      rows: 2,
      maxLength: 100,
      placeholder: '写一句给小肥鱼或海盐小屋的暖心留言吧（2~100 字，免登录贴便签）…',
      value: state.noteDraft,
    });
    msgInput.addEventListener('input', (e) => { state.noteDraft = e.target.value; });

    const colorRow = el('div', { className: 'sh-color-row' }, [
      { id: 'cream', label: '奶油黄' },
      { id: 'blue', label: '海盐蓝' },
      { id: 'mint', label: '薄荷绿' },
      { id: 'peach', label: '蜜桃粉' },
    ].map((c) => el('button', {
      type: 'button',
      className: `sh-color-dot sh-note-${c.id}` + (state.selectedColor === c.id ? ' active' : ''),
      title: c.label,
      onclick: () => { state.selectedColor = c.id; renderModalContent(); },
      textContent: state.selectedColor === c.id ? '✓' : '',
    })));

    const postBtn = el('button', {
      type: 'button',
      className: 'sh-btn primary',
      id: 'shGuestbookSubmitBtn',
      disabled: state.submitting,
      onclick: handlePostGuestbook,
      textContent: state.submitting ? '贴便签中…' : '📌 贴上留言板',
    });

    wrap.appendChild(el('div', { className: 'sh-card', style: 'margin-bottom:14px;' }, [
      el('h4', { className: 'sh-section-title', textContent: '📌 选个来访身份，给海盐小屋贴张便签' }),
      el('div', { className: 'sh-field' }, [roleRow]),
      el('div', { className: 'sh-field sh-author-row' }, [
        el('label', { htmlFor: 'shAuthorInput', className: 'sh-author-lbl', textContent: '署名' }),
        authorInput,
      ]),
      el('div', { className: 'sh-field' }, [msgInput]),
      el('div', { style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;' }, [
        el('div', { style: 'display:flex;align-items:center;gap:8px;font-size:12px;color:#5a6e8c;' }, ['便签底色：', colorRow]),
        postBtn,
      ]),
    ]));

    // Role Filter Bar above Sticky Notes Wall
    const filterItems = [
      { id: 'all', label: `全部 (${state.notes.length})` },
      ...ROLES.map((r) => ({
        id: r.id,
        label: `${r.label} (${state.notes.filter((n) => n.role === r.id).length})`,
      })),
    ];
    wrap.appendChild(el('div', { className: 'sh-role-filter-bar', id: 'shRoleFilterBar' }, filterItems.map((f) => el('button', {
      type: 'button',
      className: 'sh-cat-chip' + (state.roleFilter === f.id ? ' active' : ''),
      id: `shFilterRole_${f.id}`,
      onclick: () => { state.roleFilter = f.id; renderModalContent(); },
      textContent: f.label,
    }))));

    // Sticky Notes Wall
    const shownNotes = state.roleFilter === 'all'
      ? state.notes
      : state.notes.filter((n) => n.role === state.roleFilter);

    const wall = el('div', { className: 'sh-notes-wall', id: 'shNotesWall' });
    if (!shownNotes.length) {
      const emptyMsg = state.notes.length === 0
        ? '还没有人贴便签，来做海盐小屋的第一位串门访客吧～📌'
        : '这个身份暂时还没有便签，快来贴第一张吧～';
      wall.appendChild(el('div', { className: 'sh-empty-box', style: 'grid-column:1/-1;padding:28px;', textContent: emptyMsg }));
    } else {
      for (const note of shownNotes) {
        const rInfo = ROLE_MAP[note.role] || ROLE_MAP.human;
        const timeStr = note.createdAt ? new Date(note.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
        wall.appendChild(el('div', { className: `sh-sticky-note sh-note-${note.color || 'cream'}`, 'data-note-role': note.role, 'data-note-id': note.id }, [
          el('div', { className: 'sh-note-top' }, [
            el('span', { className: `sh-role-tag sh-role-${note.role}`, textContent: rInfo.label }),
            el('span', { className: 'sh-note-nick', textContent: note.author }),
            el('span', { className: 'sh-note-time', style: 'margin-left:auto;', textContent: timeStr }),
          ]),
          el('div', { className: 'sh-note-body', textContent: note.message }),
          renderOwnerReply(note.ownerReply),
          el('div', { className: 'sh-note-actions' }, [
            el('button', {
              type: 'button',
              className: 'sh-like-btn sh-note-like-btn' + (note.likedByMe ? ' liked' : ''),
              'data-note-like-id': note.id,
              onclick: () => toggleGuestbookLike(note.id),
              textContent: `❤️ ${note.likes || 0}`,
            }),
          ]),
        ]));
      }
    }
    wrap.appendChild(wall);
    return wrap;
  }

  async function handlePostGuestbook() {
    const msg = state.noteDraft.trim();
    if (msg.length < 2) {
      showRoomToast('💡 留言请至少写 2 个字哦～', 2400);
      return;
    }
    const role = ROLE_MAP[state.selectedRole] ? state.selectedRole : 'whale';
    const finalAuthor = state.authorDraft.trim().slice(0, 16) || ROLE_MAP[role].defaultAuthor;
    if (!state.authorDraft.trim()) state.authorDraft = finalAuthor;

    state.submitting = true;
    renderModalContent();
    try {
      if (!state.usingStaticFallback) {
        const res = await fetch('./api/room/guestbook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role,
            author: finalAuthor,
            message: msg,
            color: state.selectedColor,
            visitorId: getOrCreateVisitorId(),
            actorId: window.__FISHBOWL_HUD?.getActorId?.() || undefined,
            actorToken: window.__FISHBOWL_HUD?.getActorToken?.() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '贴便签失败');
        state.notes = (data.notes || []).map(note => normalizeNote(note, true));
        window.__FISHBOWL_HUD?.refreshMailboxAndLive?.().catch?.(() => {});
      } else {
        const note = normalizeNote({
          id: 'loc_' + Date.now(),
          role,
          author: finalAuthor,
          message: msg,
          color: state.selectedColor,
          createdAt: new Date().toISOString(),
        });
        state.notes = [note, ...state.notes];
        saveLocalJson(LS_GUESTBOOK_KEY, state.notes);
      }
      state.noteDraft = '';
      if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiPaper();
      showRoomToast(`📌 ${ROLE_MAP[role].label}「${finalAuthor}」的便签已贴上墙啦！`, 2800);
    } catch (e) {
      showRoomToast('⚠️ ' + e.message, 3200);
    } finally {
      state.submitting = false;
      renderModalContent();
    }
  }

  // ---- TAB 3: 📮 许愿 / 建议 (Public Upvote Board + 5 Plain-Chinese Tags + Sort & Filter) ----
  function renderSuggestionsTab() {
    const wrap = el('div');

    // 1) Top Composer Card
    const catRow = el('div', { className: 'sh-cats', id: 'shWishCats' }, WISH_CATS.map((cat, idx) => el('button', {
      type: 'button',
      className: 'sh-cat-chip' + (state.wishCat === cat ? ' active' : ''),
      id: `shWishCat_${idx}`,
      onclick: () => { state.wishCat = cat; renderModalContent(); },
      textContent: cat,
    })));

    // Compact shared identity pills + editable author input
    const rolePills = el('div', { className: 'sh-role-pills sh-wish-role-pills' }, ROLES.map((r) => el('button', {
      type: 'button',
      className: 'sh-role-pill sh-role-' + r.id + (state.selectedRole === r.id ? ' active' : ''),
      id: `shWishRoleBtn_${r.id}`,
      onclick: () => selectRole(r.id),
      textContent: r.label,
    })));

    const authorInput = el('input', {
      type: 'text',
      className: 'sh-input sh-author-input sh-wish-author-input',
      id: 'shWishAuthorInput',
      maxLength: 16,
      placeholder: `署名（留空默认「${ROLE_MAP[state.selectedRole].defaultAuthor}」）`,
      value: state.authorDraft,
    });
    authorInput.addEventListener('input', (e) => { state.authorDraft = e.target.value; });

    const sugInput = el('textarea', {
      className: 'sh-textarea',
      id: 'shSuggestionInput',
      rows: 2,
      maxLength: 240,
      placeholder: '写下你希望海盐小屋增加的新玩法、新表情包或改进建议（3~240 字，免登录发布上榜，大家可点赞助力）…',
      value: state.wishDraft,
    });
    sugInput.addEventListener('input', (e) => { state.wishDraft = e.target.value; });

    wrap.appendChild(el('div', { className: 'sh-card', style: 'margin-bottom:14px;' }, [
      el('h4', { className: 'sh-section-title', textContent: '📮 发一条许愿 / 建议，让全屋小伙伴一起点赞助力' }),
      el('div', { className: 'sh-field' }, [catRow]),
      el('div', { className: 'sh-field sh-wish-identity-row' }, [
        rolePills,
        el('div', { className: 'sh-wish-author-wrap' }, [
          el('label', { htmlFor: 'shWishAuthorInput', className: 'sh-author-lbl', textContent: '署名' }),
          authorInput,
        ]),
      ]),
      el('div', { className: 'sh-field' }, [sugInput]),
      el('div', { style: 'display:flex;justify-content:flex-end;' }, [
        el('button', {
          type: 'button',
          className: 'sh-btn primary',
          id: 'shSuggestionSubmitBtn',
          disabled: state.submitting,
          onclick: handlePostSuggestion,
          textContent: state.submitting ? '发布中…' : '📮 发布许愿 / 建议',
        }),
      ]),
    ]));

    // 2) Public Wish / Suggestion Board Toolbar (Sort + Category Filter)
    const sortGroup = el('div', { className: 'sh-wish-sort-group' }, [
      el('button', {
        type: 'button',
        className: 'sh-sort-btn' + (state.wishSort === 'hot' ? ' active' : ''),
        id: 'shWishSortHot',
        onclick: () => { state.wishSort = 'hot'; renderModalContent(); },
        textContent: '🔥 高赞优先',
      }),
      el('button', {
        type: 'button',
        className: 'sh-sort-btn' + (state.wishSort === 'new' ? ' active' : ''),
        id: 'shWishSortNew',
        onclick: () => { state.wishSort = 'new'; renderModalContent(); },
        textContent: '🕒 最新发布',
      }),
    ]);

    const filterCats = ['全部', ...WISH_CATS];
    const filterRow = el('div', { className: 'sh-cats', id: 'shWishFilterCats' }, filterCats.map((cat, idx) => el('button', {
      type: 'button',
      className: 'sh-cat-chip' + (state.wishFilterCat === cat ? ' active' : ''),
      id: idx === 0 ? 'shWishFilter_all' : `shWishFilter_${idx - 1}`,
      onclick: () => { state.wishFilterCat = cat; renderModalContent(); },
      textContent: cat,
    })));

    wrap.appendChild(el('div', { className: 'sh-wish-toolbar' }, [
      el('div', { className: 'sh-wish-toolbar-top' }, [
        el('span', { className: 'sh-section-title', style: 'margin:0;', textContent: `🌟 公开许愿 / 建议榜（共 ${state.suggestions.length} 条）` }),
        sortGroup,
      ]),
      filterRow,
    ]));

    // 3) Filtered & Sorted Public Wish Cards
    let items = state.suggestions.slice();
    if (state.wishFilterCat !== '全部') {
      items = items.filter((it) => it.category === state.wishFilterCat);
    }
    items.sort((a, b) => {
      if (state.wishSort === 'hot') {
        const diff = (b.likes || 0) - (a.likes || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    const list = el('div', { className: 'sh-wish-wall', id: 'shWishWall' });
    if (!items.length) {
      const emptyWishMsg = state.suggestions.length === 0
        ? '还没有人许愿，来做海盐小屋的第一位许愿访客吧～✨'
        : '这个分类下暂时还没有许愿，快来发第一条吧～✨';
      list.appendChild(el('div', { className: 'sh-empty-box', style: 'padding:28px;', textContent: emptyWishMsg }));
    } else {
      for (const item of items) {
        const rInfo = ROLE_MAP[item.role] || ROLE_MAP.whale;
        const timeStr = item.createdAt ? new Date(item.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
        list.appendChild(el('div', { className: 'sh-wish-card', 'data-wish-id': item.id, 'data-wish-cat': item.category }, [
          el('div', { className: 'sh-wish-main' }, [
            el('div', { className: 'sh-wish-top' }, [
              el('span', { className: 'sh-badge blue sh-wish-cat-badge', textContent: item.category }),
              el('span', { className: `sh-role-tag sh-role-${item.role}`, textContent: rInfo.label }),
              el('span', { className: 'sh-note-nick', textContent: item.author }),
              el('span', { className: 'sh-note-time', style: 'margin-left:auto;', textContent: timeStr }),
            ]),
            el('div', { className: 'sh-wish-body', textContent: item.content }),
            renderOwnerReply(item.ownerReply),
          ]),
          el('div', { className: 'sh-wish-side' }, [
            el('button', {
              type: 'button',
              className: 'sh-like-btn sh-wish-like-btn' + (item.likedByMe ? ' liked' : ''),
              'data-wish-like-id': item.id,
              title: item.likedByMe ? '点击取消点赞' : '给这条许愿点赞助力',
              onclick: () => toggleWishLike(item.id),
              textContent: `👍 ${item.likes || 0}`,
            }),
          ]),
        ]));
      }
    }
    wrap.appendChild(list);
    return wrap;
  }

  async function handlePostSuggestion() {
    const content = state.wishDraft.trim();
    if (content.length < 3) {
      showRoomToast('💡 许愿或建议内容请至少写 3 个字哦～', 2400);
      return;
    }
    const role = ROLE_MAP[state.selectedRole] ? state.selectedRole : 'whale';
    const finalAuthor = state.authorDraft.trim().slice(0, 16) || ROLE_MAP[role].defaultAuthor;
    if (!state.authorDraft.trim()) state.authorDraft = finalAuthor;
    const visitorId = getOrCreateVisitorId();
    const clientMeta = {};
    state.submitting = true;
    renderModalContent();
    try {
      if (!state.usingStaticFallback) {
        const res = await fetch('./api/room/suggestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: state.wishCat,
            content,
            role,
            author: finalAuthor,
            visitorId,
            actorId: window.__FISHBOWL_HUD?.getActorId?.() || undefined,
            actorToken: window.__FISHBOWL_HUD?.getActorToken?.() || undefined,
            clientMeta,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || '发布失败');
        if (data.suggestion) {
          state.suggestions = [normalizeWish(data.suggestion, true), ...state.suggestions.filter((x) => x.id !== data.suggestion.id)];
        } else {
          await refreshSuggestions();
        }
        window.__FISHBOWL_HUD?.refreshMailboxAndLive?.().catch?.(() => {});
      } else {
        const item = normalizeWish({
          id: 'loc_sg_' + Date.now(),
          category: state.wishCat,
          content,
          role,
          author: finalAuthor,
          likes: 0,
          likedByMe: false,
          createdAt: new Date().toISOString(),
        });
        state.suggestions = [item, ...state.suggestions];
        saveLocalJson(LS_SUGGESTIONS_KEY, state.suggestions);
      }
      state.wishDraft = '';
      if (state.wishFilterCat !== '全部' && state.wishFilterCat !== state.wishCat) {
        state.wishFilterCat = '全部';
      }
      if (window.__ROOM_AUDIO) window.__ROOM_AUDIO.sfx.uiPaper();
      const live = window.__FISHBOWL_HUD?.getLive?.();
      const r = window.__ROAM;
      if (r) {
        const adult = r.getAdultAvatar && r.getAdultAvatar();
        if (adult && adult.triggerEmote) adult.triggerEmote('Bow');
      }
      const wishToast = (!live || !live.isAwake)
        ? '📮 已贴到公开许愿榜并镜像进鱼邮筒！希希睡醒就看～'
        : '📮 已发到公开许愿榜并同步进门口鱼邮筒，等她手机回信～';
      showRoomToast(wishToast, 3200);
    } catch (e) {
      showRoomToast('⚠️ ' + e.message, 3200);
    } finally {
      state.submitting = false;
      renderModalContent();
    }
  }

  function renderModalContent() {
    if (!modalBody || !state.open) return;
    thumbObserver?.disconnect();
    const prevScroll = modalBody.scrollTop;
    const typing = document.activeElement?.matches('.sh-search-input');
    const caret = typing ? document.activeElement.selectionStart : null;
    modalBody.innerHTML = '';
    if (state.modalMode === 'gallery') modalBody.appendChild(renderGalleryTab());
    else if (state.modalMode === 'guestbook') modalBody.appendChild(renderGuestbookTab());
    else modalBody.appendChild(renderSuggestionsTab());
    modalBody.scrollTop = prevScroll;
    if (state.modalMode === 'gallery') {
      observeThumbnails();
      if (typing) {
        const input = modalBody.querySelector('.sh-search-input');
        input.focus({preventScroll:true});
        input.setSelectionRange(caret,caret);
      }
    }
  }

  // ---- 3D Room Floating Hotspots Projection Loop ----
  let projVec = null;
  function startHotspotProjectionLoop() {
    const tick = () => {
      const roam = window.__ROAM;
      const hideOnNarrowMobile = document.body.classList.contains('mobile-mode') && window.innerWidth <= 540;
      const arcadeOpen = window.__TV_ARCADE && window.__TV_ARCADE.isOpen && window.__TV_ARCADE.isOpen();
      if (roam && roam.camera && window.__ROAM_READY && !state.open && !arcadeOpen && !hideOnNarrowMobile) {
        const THREE = window.__t667u_req && window.__t667u_req('vendor/three/three.module.js');
        if (THREE && !projVec) projVec = new THREE.Vector3();
        if (projVec) {
          const w = window.innerWidth;
          const h = window.innerHeight;
          const cam = roam.camera;
          for (const item of hotspotNodes) {
            const [x, y, z] = item.def.worldPos;
            projVec.set(x, y, z).project(cam);
            const inFront = projVec.z >= -1 && projVec.z <= 1;
            const sx = (projVec.x * 0.5 + 0.5) * w;
            const sy = (-projVec.y * 0.5 + 0.5) * h;
            const onScreen = inFront && sx > 60 && sx < w - 60 && sy > 84 && sy < h - 105;
            if (onScreen) {
              item.el.style.display = 'flex';
              item.el.style.left = sx.toFixed(1) + 'px';
              item.el.style.top = sy.toFixed(1) + 'px';
            } else {
              item.el.style.display = 'none';
            }
          }
        }
      } else {
        for (const item of hotspotNodes) item.el.style.display = 'none';
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function boot() {
    mountShell();
    if (hotspotNodes.length) startHotspotProjectionLoop();
    initRoomStats();
    refreshGallery().catch(() => {});
    refreshGuestbook().catch(() => {});
    refreshSuggestions().catch(() => {});

    const api = {
      open: openModal,
      close: closeModal,
      switchTab,
      feedRice,
      reportGamePlay,
      toggleStatsPopover,
      watchDance,
      openLightbox,
      getStats: () => state.stats,
      getState: () => state,
      TAPTAP_MODE,
    };
    window.__COMPANION_HUB = api;
    window.__STICKER_HUB = api;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
