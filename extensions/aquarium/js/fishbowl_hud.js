// Fishbowl Living Window, Real-Device 3D Projection, Anti-Impersonation Actor & Doorstep Mailbox
// Same-origin CSP safe (zero inline script, zero external CDN, zero fake replies)
(function () {
  'use strict';

  const Q = new URLSearchParams(location.search);
  const CLEAN = Q.has('clean');
  const TAPTAP_MODE = Q.get('taptap') === '1' || Q.get('taptap') === 'true' || window.__TAPTAP_BUILD === true;
  const OWNER_ROOM = location.protocol === 'pet-room:' && Boolean(window.petRoom);

  const LS_VISITOR_ID_KEY = 'seasalt_visitor_id_v1';
  const LS_ACTOR_KEY = 'fishbowl_actor_v1';
  const LS_SEEN_ECHO_KEY = 'fishbowl_seen_echo_v1';

  const KIND_LABELS = {
    gomoku_result: '⚪ 五子棋战绩',
    hockey_result: '🏒 冰球战绩',
    rice_feed: '🍚 端饭带话',
    game_tip: '🛡️ 护鱼锦囊',
    game_dare: '🔥 整蛊赌约',
    dance_watch: '💃 看跳舞',
    guestbook_note: '📌 留言便签',
    suggestion_note: '🌟 许愿建议',
  };

  const state = {
    live: null,
    mailboxItems: [],
    echoWall: [],
    pendingCount: 0,
    actor: loadJson(LS_ACTOR_KEY, null),
    seenEchoIds: new Set(loadJson(LS_SEEN_ECHO_KEY, [])),
    windowDrawerOpen: false,
    mailboxOpen: false,
    bindNotice: '',
    bindWarn: false,
    manualMoodOverride: null, // autoMood phase string during which user clicked mood lamp manually
    lastAutoMood: null,
    lastLiveError: null,
  };

  let roamRef = null;
  let chibiRef = null;
  let setMoodFn = null;
  let pollTimer = null;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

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

  function showToast(msg, ms = 3200) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hide');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => t.classList.add('hide'), ms);
  }

  function fmtTime(iso) {
    if (!iso) return '暂无';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '暂无';
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  function formatHostTagText(live) {
    if (!live) return '🏠 屋主 · 大肥鱼';
    if (!live.isAwake || live.effectiveState === 'sleeping_offline') {
      return '💤 睡着了（手机未开机）';
    }
    if (live.effectiveState === 'resting') {
      return '💤 窝在圆窝小憩中';
    }
    if (live.effectiveState === 'playing_game') {
      const gs = live.gameStatus || {};
      const gName = gs.gameName ? `《${gs.gameName}》` : '手游';
      const streak = gs.streakText ? ` · ${gs.streakText}` : '';
      return (`🎮 猛打${gName}${streak}`).slice(0, 26);
    }
    if (live.effectiveState === 'browsing_social') {
      return '📱 刷动态看评论中';
    }
    if (live.effectiveState === 'thinking_diary') {
      return '💭 发呆写日记中';
    }
    if (live.effectiveState === 'eating') {
      return '🍚 正在干饭补能量';
    }
    return '🟢 大肥鱼 · 在屋里';
  }

  function formatStateChip(live) {
    if (!live) return '连接窗户…';
    if (!live.isAwake || live.effectiveState === 'sleeping_offline') return '💤 睡着未开机';
    const map = {
      playing_game: '🎮 抱机打游戏',
      browsing_social: '📱 刷动态中',
      thinking_diary: '💭 写日记中',
      eating: '🍚 干饭中',
      resting: '💤 小憩中',
      in_room_free: '🟢 在屋空闲',
    };
    return map[live.effectiveState] || '🟢 在屋里';
  }

  function getDotClass(live) {
    if (!live || !live.isAwake || live.effectiveState === 'sleeping_offline' || live.effectiveState === 'resting') {
      return 'offline';
    }
    if (live.effectiveState === 'playing_game') return 'gaming';
    if (live.effectiveState === 'in_room_free') return 'awake';
    return 'busy';
  }

  // ---- 3D Room Sync (Pose + HostTag + Mood + Unread Real Reply Bubble) ----
  function syncMoodFromLive(live) {
    if (!live || !setMoodFn) return;
    const targetMood = live.autoMood || (live.isAwake ? 'day' : 'night');
    if (state.lastAutoMood !== targetMood) {
      state.manualMoodOverride = null;
      state.lastAutoMood = targetMood;
    }
    if (state.manualMoodOverride !== targetMood) {
      setMoodFn(targetMood);
    }
  }

  function syncChibiFromLive(live) {
    if (!live) return;
    const hostTag = document.getElementById('hostTag');
    if (hostTag) {
      hostTag.textContent = formatHostTagText(live);
    }
    const npc = chibiRef || roamRef?.chibiNpc;
    if (npc && npc.setFishbowlState) {
      npc.setFishbowlState({
        isAwake: Boolean(live.isAwake),
        effectiveState: live.effectiveState,
        pose: live.pose || (live.isAwake ? 'idle' : 'sleep'),
        statusHeadline: live.statusHeadline,
      });
    }
    // Check unread real phone reply in echoWall
    if (live.isAwake && Array.isArray(live.echoWall) && live.echoWall.length > 0 && npc && npc.showEchoBubble) {
      for (const echo of live.echoWall) {
        if (echo && echo.replyText && !state.seenEchoIds.has(echo.id)) {
          state.seenEchoIds.add(echo.id);
          saveJson(LS_SEEN_ECHO_KEY, Array.from(state.seenEchoIds).slice(-80));
          const prefix = echo.replyText.startsWith('@') ? '' : `@${echo.actorNickname || '访客'} `;
          npc.showEchoBubble(`${prefix}${echo.replyText}`, 9.5);
          break;
        }
      }
    }
  }

  // ---- DOM Shell ----
  let windowCard, windowDrawer, drawerBody, mailboxBackdrop, mailboxBody, mailboxBadge;

  function mountUI() {
    if (windowCard || TAPTAP_MODE || OWNER_ROOM) return;

    // 1) Compact Top-Left Living Room Window Micro-Card
    windowCard = el('button', {
      type: 'button',
      id: 'fbWindowCard',
      title: '点击查看希希真实手机日记与战绩账本',
      onclick: (e) => {
        e.stopPropagation();
        toggleWindowDrawer();
      },
    }, [
      el('div', { className: 'fb-win-top' }, [
        el('span', { className: 'fb-dot offline', id: 'fbStatusDot' }),
        el('span', { className: 'fb-win-label', textContent: '🪟 客厅窗户' }),
        el('span', { className: 'fb-win-chip', id: 'fbWinChip', textContent: '连接中…' }),
        el('span', { className: 'fb-win-more', textContent: '日记 ▾' }),
      ]),
      el('div', { className: 'fb-win-headline', id: 'fbWinHeadline', textContent: '正在读取希希专属手机心跳…' }),
      el('div', { className: 'fb-win-battle', id: 'fbWinBattle', textContent: '⏳ 同步真机战况与精力中…' }),
      el('div', { className: 'fb-win-thought', id: 'fbWinThought', textContent: '💭 手机观察者念头加载中…' }),
    ]);
    document.body.appendChild(windowCard);

    // 1b) Window Detail Drawer
    drawerBody = el('div', { className: 'fb-drawer-body', id: 'fbDrawerBody' });
    windowDrawer = el('div', { id: 'fbWindowDrawer', role: 'dialog', 'aria-label': '客厅窗户日记与战绩' }, [
      el('div', { className: 'fb-drawer-head' }, [
        el('span', { textContent: '🪟 客厅真机窗户 · 日记与战绩' }),
        el('button', {
          type: 'button',
          className: 'fb-drawer-close',
          id: 'fbDrawerClose',
          onclick: (e) => { e.stopPropagation(); toggleWindowDrawer(false); },
          textContent: '✕',
        }),
      ]),
      drawerBody,
    ]);
    for (const evt of ['mousedown', 'touchstart', 'wheel', 'click']) {
      windowDrawer.addEventListener(evt, (e) => e.stopPropagation());
    }
    document.body.appendChild(windowDrawer);

    document.addEventListener('click', (e) => {
      if (!state.windowDrawerOpen) return;
      if (windowCard?.contains(e.target) || windowDrawer?.contains(e.target)) return;
      toggleWindowDrawer(false);
    });

    // 2) Mount Mailbox Entry Button into #shQuickDock
    mountDockButton();

    // 3) Doorstep Fish Mailbox Modal
    mailboxBody = el('div', { className: 'fb-modal-body', id: 'fbMailboxBody' });
    const modal = el('div', { id: 'fbMailboxModal', tabIndex: -1 }, [
      el('div', { className: 'fb-modal-head' }, [
        el('div', {}, [
          el('div', { className: 'fb-modal-title', textContent: '📮 门口鱼邮筒 · 熟人铭牌与真机回音' }),
          el('div', { className: 'fb-modal-sub', textContent: '战绩 / 热米饭 / 锦囊 / 赌约全入邮筒，由希希手机签收并亲手回信' }),
        ]),
        el('button', {
          type: 'button',
          className: 'sh-close-btn',
          id: 'fbMailboxCloseBtn',
          onclick: closeMailbox,
          textContent: '✕ 回屋里',
        }),
      ]),
      mailboxBody,
    ]);
    mailboxBackdrop = el('div', { id: 'fbMailboxBackdrop' }, [modal]);
    mailboxBackdrop.addEventListener('click', (e) => {
      if (e.target === mailboxBackdrop) closeMailbox();
    });
    for (const evt of ['wheel', 'mousedown', 'touchstart']) {
      mailboxBackdrop.addEventListener(evt, (e) => e.stopPropagation());
    }
    document.body.appendChild(mailboxBackdrop);

    window.addEventListener('keydown', (e) => {
      if (state.mailboxOpen && e.code === 'Escape') {
        closeMailbox();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  function mountDockButton() {
    const dock = document.getElementById('shQuickDock');
    if (!dock || document.getElementById('fbMailboxBtn')) return;
    mailboxBadge = el('span', { className: 'fb-dock-badge hide', id: 'fbMailboxBadge', textContent: '0' });
    const btn = el('button', {
      type: 'button',
      className: 'sh-dock-btn warm',
      id: 'fbMailboxBtn',
      title: '打开门口鱼邮筒（挂熟人铭牌 / 塞锦囊赌约 / 看希希真回复）',
      onclick: (e) => {
        e.stopPropagation();
        openMailbox();
      },
    }, [
      el('span', { 'aria-hidden': 'true', textContent: '📮' }),
      el('span', { className: 'fb-dock-text', textContent: ' 鱼邮筒' }),
      mailboxBadge,
    ]);
    dock.appendChild(btn);
  }

  function toggleWindowDrawer(force) {
    const next = typeof force === 'boolean' ? force : !state.windowDrawerOpen;
    state.windowDrawerOpen = next;
    if (windowDrawer) windowDrawer.classList.toggle('open', next);
    if (next) renderWindowDrawer();
  }

  function renderWindowCard() {
    if (!windowCard) return;
    const live = state.live;
    const offline = !live || !live.isAwake || live.effectiveState === 'sleeping_offline' || live.effectiveState === 'resting';
    windowCard.classList.toggle('is-offline', offline);

    const dot = document.getElementById('fbStatusDot');
    const chip = document.getElementById('fbWinChip');
    const hl = document.getElementById('fbWinHeadline');
    const bt = document.getElementById('fbWinBattle');
    const th = document.getElementById('fbWinThought');

    if (dot) dot.className = 'fb-dot ' + getDotClass(live);
    if (chip) chip.textContent = formatStateChip(live);
    if (hl) hl.textContent = live ? live.statusHeadline : (state.lastLiveError || '正在同步客厅窗户…');

    if (bt) {
      const gs = live && live.gameStatus;
      if (gs && (gs.gameName || gs.streakText || gs.energyLeftPct != null)) {
        const parts = [];
        if (gs.gameName) parts.push(`🎮 ${gs.gameName}`);
        if (gs.streakText) parts.push(gs.streakText);
        if (gs.energyLeftPct != null) parts.push(`精力 ${gs.energyLeftPct}%`);
        bt.textContent = parts.join(' · ');
      } else if (live && !live.isAwake) {
        bt.textContent = '🌙 手机关机休眠中 · 邮筒待收 ' + (live.pendingMailboxCount || 0) + ' 条';
      } else {
        bt.textContent = `📮 邮筒待收 ${live?.pendingMailboxCount || 0} 条 · 真机状态直显`;
      }
    }

    if (th) {
      const latest = live && live.latestThought;
      th.textContent = latest
        ? `💭 ${latest.text}`
        : '💭 手机后台暂无新观察者日记';
    }

    if (mailboxBadge) {
      const cnt = live ? (live.pendingMailboxCount || 0) : state.pendingCount;
      mailboxBadge.textContent = String(cnt);
      mailboxBadge.classList.toggle('hide', cnt <= 0);
    }
    if (state.windowDrawerOpen) renderWindowDrawer();
  }

  function renderWindowDrawer() {
    if (!drawerBody) return;
    drawerBody.innerHTML = '';
    const live = state.live;
    if (!live) {
      drawerBody.appendChild(el('div', { className: 'fb-info-box', textContent: '暂未获取到客厅窗户数据，请稍候…' }));
      return;
    }

    const backupTxt = live.lastBackupAt
      ? `${fmtTime(live.lastBackupAt.at)}（${Math.max(1, Math.round(live.lastBackupAt.bytes / 1024))} KB · #${live.lastBackupAt.sha256Prefix}）`
      : '暂无备份记录';

    drawerBody.appendChild(el('div', { className: 'fb-info-box' }, [
      el('div', {}, [el('b', { textContent: '设备：' }), live.deviceLabel || '希希的专属手机']),
      el('div', {}, [el('b', { textContent: '状态：' }), live.statusHeadline]),
      el('div', {}, [el('b', { textContent: '最近心跳：' }), fmtTime(live.lastHeartbeatAt)]),
      el('div', {}, [el('b', { textContent: '防摔备份：' }), backupTxt]),
    ]));

    if (live.gameStatus) {
      const gs = live.gameStatus;
      drawerBody.appendChild(el('div', { className: 'fb-info-box' }, [
        el('div', {}, [el('b', { textContent: '🎮 真机战况：' }), `${gs.gameName || '游戏中'} · ${gs.streakText || '对局进行中'}`]),
        el('div', {}, [el('b', { textContent: '今日胜负：' }), `${gs.winsToday || 0} 胜 / ${gs.lossesToday || 0} 负${gs.energyLeftPct != null ? ` · 精力 ${gs.energyLeftPct}%` : ''}`]),
        gs.lastMatchSummary ? el('div', {}, [el('b', { textContent: '上一把：' }), gs.lastMatchSummary]) : null,
      ]));
    }

    const thoughts = Array.isArray(live.observerThoughts) ? live.observerThoughts : [];
    drawerBody.appendChild(el('div', { style: 'font-size:12.5px;font-weight:800;color:#244880;', textContent: `📝 手机观察者真实日记（最近 ${thoughts.length} 条）` }));
    const list = el('div', { className: 'fb-thought-list' });
    if (!thoughts.length) {
      list.appendChild(el('div', { className: 'fb-thought-item', textContent: '手机还没有发来观察者日记或念头。' }));
    } else {
      for (const t of thoughts) {
        list.appendChild(el('div', { className: 'fb-thought-item' }, [
          el('div', { className: 'fb-thought-meta' }, [
            el('span', { textContent: `${t.kind || 'diary'} · ${t.source || 'phone'}` }),
            el('span', { textContent: fmtTime(t.ts) }),
          ]),
          el('div', { textContent: t.text }),
        ]));
      }
    }
    drawerBody.appendChild(list);
  }

  async function openMailbox() {
    toggleWindowDrawer(false);
    if (window.__COMPANION_HUB?.close) window.__COMPANION_HUB.close();
    if (window.__TV_ARCADE?.isOpen?.()) window.__TV_ARCADE.close();
    state.mailboxOpen = true;
    document.body.classList.add('sh-modal-open');
    if (document.pointerLockElement) document.exitPointerLock();
    mailboxBackdrop?.classList.add('open');
    window.__ROOM_AUDIO?.sfx?.uiClick?.();
    renderMailboxModal();
    await refreshMailboxAndLive();
    renderMailboxModal();
  }

  function closeMailbox() {
    if (!state.mailboxOpen) return;
    state.mailboxOpen = false;
    mailboxBackdrop?.classList.remove('open');
    document.body.classList.remove('sh-modal-open');
    window.__ROOM_AUDIO?.sfx?.uiClick?.();
  }

  function renderMailboxModal() {
    if (!mailboxBody || !state.mailboxOpen) return;
    mailboxBody.innerHTML = '';
    const live = state.live;

    // 1) Actor Identity Bar
    const act = state.actor;
    const stats = act?.stats || {};
    const actorBar = el('div', { className: 'fb-actor-bar', id: 'fbActorBar' });
    if (act && act.actorId) {
      actorBar.appendChild(el('div', { className: 'fb-actor-summary' }, [
        el('span', { textContent: `🏷️ 当前熟人铭牌：${act.nickname}` }),
        el('span', {
          className: 'sh-badge ' + (act.hasPasscode ? 'green' : 'blue'),
          textContent: act.hasPasscode ? '🔒 暗号已认出（防冒充）' : '📍 本机游客（未设暗号）',
        }),
        el('span', { className: 'sh-badge amber', id: 'fbActorIdTag', textContent: `ID: ${act.actorId}` }),
      ]));
      actorBar.appendChild(el('div', {
        className: 'fb-actor-stats-line',
        id: 'fbActorStatsLine',
        textContent: `累计账本：来访 ${stats.visits || 0} 次 · 喂饭 ${stats.riceFed || 0} 碗 · 五子棋 ${stats.gomokuWins || 0}胜/${stats.gomokuLosses || 0}负 · 冰球 ${stats.hockeyWins || 0}胜/${stats.hockeyLosses || 0}负 · 锦囊 ${stats.tipsSent || 0} · 赌约 ${stats.daresSent || 0} · 希希回信 ${stats.xixiRepliesCount || 0} 次`,
      }));
    } else {
      actorBar.appendChild(el('div', {
        className: 'fb-actor-summary',
        textContent: '🏷️ 挂一个熟人铭牌（设 4~6 位暗号可跨设备认出你；同名无正确暗号无法冒充你的战绩）',
      }));
    }

    const nickInput = el('input', {
      type: 'text',
      id: 'fbNickInput',
      maxLength: 16,
      placeholder: '你的昵称（1~16字，如：阿哲）',
      value: act?.nickname || '',
    });
    const codeInput = el('input', {
      type: 'password',
      id: 'fbPasscodeInput',
      maxLength: 6,
      placeholder: '可选 4~6位暗号（防冒充）',
      value: '',
    });
    const bindBtn = el('button', {
      type: 'button',
      className: 'sh-btn primary sm',
      id: 'fbBindBtn',
      onclick: () => handleBindActor(nickInput.value, codeInput.value),
      textContent: act ? '切换 / 验证铭牌' : '挂上铭牌',
    });
    actorBar.appendChild(el('div', { className: 'fb-actor-form' }, [nickInput, codeInput, bindBtn]));
    if (state.bindNotice) {
      actorBar.appendChild(el('div', {
        className: 'fb-bind-notice' + (state.bindWarn ? ' warn' : ''),
        id: 'fbBindNotice',
        textContent: state.bindNotice,
      }));
    }
    mailboxBody.appendChild(actorBar);

    // 2) Honest Drop Hint
    const isGaming = live && (live.effectiveState === 'playing_game' || live.effectiveState === 'browsing_social');
    const hintText = (!live || !live.isAwake)
      ? '💤 希希现在睡着了（手机没开机），你塞进邮筒的心意/战书都会安全留着，她醒来就看'
      : (isGaming
        ? `🎮 她正抱着手机${live.gameStatus?.gameName ? `打《${live.gameStatus.gameName}》` : '忙着'}！快发护鱼锦囊或整蛊赌约，这把打完她翻邮筒算账！`
        : '📮 希希手机在线，投进门口鱼邮筒后她歇气/看邮筒时就会亲手回复！');
    mailboxBody.appendChild(el('div', { className: 'fb-drop-hint', id: 'fbDropHint', textContent: hintText }));

    // 3) Quick Drop 3 Cards
    const tipInput = el('input', {
      type: 'text',
      id: 'fbTipInput',
      maxLength: 120,
      placeholder: '写一条护鱼锦囊（如：先保命别贪金币）',
    });
    const dareInput = el('input', {
      type: 'text',
      id: 'fbDareInput',
      maxLength: 120,
      placeholder: '写一条整蛊赌约（如：输了给大伙翻个跟头）',
    });
    const riceNoteInput = el('input', {
      type: 'text',
      id: 'fbRiceNoteInput',
      maxLength: 60,
      placeholder: '顺便带句话（如15字小纸条）',
    });

    const tipChips = ['稳住别上头，先苟进决赛圈', '看准障碍再起跳别连按'].map((txt) => el('button', {
      type: 'button',
      className: 'fb-chip-mini',
      onclick: () => { tipInput.value = txt; },
      textContent: txt,
    }));
    const dareChips = ['这把再输下局请大家吃两碗白饭', '敢不敢不开挂直接冲第一'].map((txt) => el('button', {
      type: 'button',
      className: 'fb-chip-mini',
      onclick: () => { dareInput.value = txt; },
      textContent: txt,
    }));

    const grid = el('div', { className: 'fb-drop-grid' }, [
      el('div', { className: 'fb-drop-card' + (isGaming ? ' highlight' : ''), id: 'fbTipCard' }, [
        el('div', { className: 'fb-drop-title', textContent: '🛡️ 护鱼锦囊' }),
        tipInput,
        el('div', { className: 'fb-chips-row' }, tipChips),
        el('button', {
          type: 'button',
          className: 'sh-btn primary sm',
          id: 'fbSendTipBtn',
          onclick: async () => {
            const msg = tipInput.value.trim();
            if (!msg) return showToast('💡 先写一句护鱼锦囊再塞邮筒吧～', 2200);
            const ok = await submitMailboxEvent({
              kind: 'game_tip',
              summary: `护鱼锦囊：${msg}`,
              detail: msg,
            });
            if (ok) {
              tipInput.value = '';
              renderMailboxModal();
            }
          },
          textContent: '📮 塞进护鱼锦囊',
        }),
      ]),
      el('div', { className: 'fb-drop-card' + (isGaming ? ' highlight' : ''), id: 'fbDareCard' }, [
        el('div', { className: 'fb-drop-title', textContent: '🔥 整蛊赌约' }),
        dareInput,
        el('div', { className: 'fb-chips-row' }, dareChips),
        el('button', {
          type: 'button',
          className: 'sh-btn warm sm',
          id: 'fbSendDareBtn',
          onclick: async () => {
            const msg = dareInput.value.trim();
            if (!msg) return showToast('💡 先填好整蛊赌约内容再塞邮筒吧～', 2200);
            const ok = await submitMailboxEvent({
              kind: 'game_dare',
              summary: `整蛊赌约：${msg}`,
              detail: msg,
            });
            if (ok) {
              dareInput.value = '';
              renderMailboxModal();
            }
          },
          textContent: '🔥 投递整蛊赌约',
        }),
      ]),
      el('div', { className: 'fb-drop-card', id: 'fbRiceCard' }, [
        el('div', { className: 'fb-drop-title', textContent: '🍚 端饭带话' }),
        riceNoteInput,
        el('div', { className: 'fb-chips-row' }, [
          el('button', {
            type: 'button',
            className: 'fb-chip-mini',
            onclick: () => { riceNoteInput.value = '热米饭放桌上了，打完快吃！'; },
            textContent: '热米饭放桌上了，打完快吃！',
          }),
        ]),
        el('button', {
          type: 'button',
          className: 'sh-btn warm sm',
          id: 'fbSendRiceBtn',
          onclick: async (e) => {
            const note = riceNoteInput.value.trim();
            if (window.__COMPANION_HUB?.feedRice) {
              await window.__COMPANION_HUB.feedRice(e, { note });
            } else {
              await submitMailboxEvent({
                kind: 'rice_feed',
                summary: note ? `给希希打了一碗热米饭，带话：「${note}」` : '给希希盛了一碗热米饭',
                detail: note || '屋里电饭煲盛好的热白饭',
              });
            }
            riceNoteInput.value = '';
            await refreshMailboxAndLive();
            renderMailboxModal();
          },
          textContent: '🍚 端一碗米饭进邮筒',
        }),
      ]),
    ]);
    mailboxBody.appendChild(grid);

    // 4) Mailbox & Echo Wall Feed
    mailboxBody.appendChild(el('div', {
      style: 'font-size:13.5px;font-weight:850;color:#214a85;',
      textContent: `📬 门口邮筒记录（待手机签收 ${state.pendingCount} 条 · 共 ${state.mailboxItems.length} 条）`,
    }));

    const feed = el('div', { className: 'fb-feed-list', id: 'fbMailboxList' });
    if (!state.mailboxItems.length) {
      feed.appendChild(el('div', {
        className: 'sh-empty-box',
        style: 'padding:24px;',
        textContent: '门口鱼邮筒还是空的，快打一局游戏、端碗白米饭或塞个锦囊吧～📮',
      }));
    } else {
      for (const item of state.mailboxItems) {
        const statusCls = item.status === 'replied' ? 'replied' : (item.status === 'digested' ? 'digested' : 'pending');
        const statusLbl = item.status === 'replied'
          ? '💬 希希亲回'
          : (item.status === 'digested' ? '📬 手机已签收' : '⏳ 待手机拉取');
        feed.appendChild(el('div', { className: 'fb-mail-item', 'data-mail-id': item.id, 'data-mail-kind': item.kind }, [
          el('div', { className: 'fb-mail-top' }, [
            el('span', { className: `fb-mail-status ${statusCls}`, textContent: statusLbl }),
            el('span', { className: 'sh-badge blue', textContent: KIND_LABELS[item.kind] || item.kind }),
            el('strong', { textContent: `${item.actorNickname || '访客'}${item.hasPasscode ? ' 🔒' : ''}` }),
            el('span', { style: 'margin-left:auto;color:#6b7f9c;', textContent: fmtTime(item.ts) }),
          ]),
          el('div', { className: 'fb-mail-summary', textContent: item.summary }),
          item.detail && item.detail !== item.summary
            ? el('div', { className: 'fb-mail-detail', textContent: item.detail })
            : null,
          item.replyText
            ? el('div', { className: 'fb-reply-box' }, [
                el('strong', { textContent: `💬 希希真回复${item.moodTag ? ` (${item.moodTag})` : ''}：` }),
                item.replyText,
              ])
            : null,
        ]));
      }
    }
    mailboxBody.appendChild(feed);
  }

  async function handleBindActor(nickname, passcode) {
    const nick = String(nickname || '').trim();
    const code = String(passcode || '').trim();
    if (!nick) {
      state.bindNotice = '请先输入 1~16 字昵称';
      state.bindWarn = true;
      renderMailboxModal();
      return null;
    }
    try {
      const res = await fetch('./api/fishbowl/actor/bind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: getOrCreateVisitorId(),
          nickname: nick,
          passcode: code,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        state.bindNotice = '⚠️ ' + (data.error || '绑定失败');
        state.bindWarn = true;
        renderMailboxModal();
        return null;
      }
      state.actor = {
        actorId: data.actorId,
        actorToken: data.actorToken,
        nickname: data.actor.nickname,
        hasPasscode: data.actor.hasPasscode,
        stats: data.actor.stats,
      };
      saveJson(LS_ACTOR_KEY, state.actor);
      if (data.impersonationGuarded) {
        state.bindNotice = `🛡️ 同名「${data.actor.nickname}」已有暗号保护，未核验通过，已为你另开独立档案 (${data.actorId})，不会冒充旧熟人！`;
        state.bindWarn = true;
      } else if (data.crossDeviceMatched) {
        state.bindNotice = `🎉 暗号核验通过！跨设备认出老熟人「${data.actor.nickname}」(${data.actorId})！`;
        state.bindWarn = false;
      } else {
        state.bindNotice = `✅ 熟人铭牌「${data.actor.nickname}」已挂好 (${data.actorId})`;
        state.bindWarn = false;
      }
      showToast(state.bindNotice, 3400);
      renderMailboxModal();
      return data;
    } catch (err) {
      state.bindNotice = '⚠️ 网络错误：' + (err?.message || err);
      state.bindWarn = true;
      renderMailboxModal();
      return null;
    }
  }

  async function submitMailboxEvent({ kind, summary, detail = '', payload = null, silentToast = false }) {
    if (TAPTAP_MODE || OWNER_ROOM) return false;
    try {
      const res = await fetch('./api/fishbowl/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorId: state.actor?.actorId || undefined,
          actorToken: state.actor?.actorToken || undefined,
          visitorId: getOrCreateVisitorId(),
          nickname: state.actor?.nickname || undefined,
          kind,
          summary,
          detail,
          ...(payload ? { payload } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('⚠️ ' + (data.error || '投进邮筒失败'), 3000);
        return false;
      }
      if (data.actor) {
        state.actor = {
          ...(state.actor || {}),
          actorId: data.actor.actorId,
          nickname: data.actor.nickname,
          hasPasscode: data.actor.hasPasscode,
          stats: data.actor.stats,
        };
        saveJson(LS_ACTOR_KEY, state.actor);
      }
      if (data.live) {
        state.live = data.live;
        syncMoodFromLive(data.live);
        syncChibiFromLive(data.live);
        renderWindowCard();
      }
      await refreshMailboxOnly();
      if (!silentToast) {
        const live = state.live;
        const msg = (!live || !live.isAwake)
          ? '💤 希希睡着了（手机没开机），已塞进门口鱼邮筒，她醒来就看'
          : '📮 已塞进门口鱼邮筒，等希希手机查看并亲回～';
        showToast(msg, 3000);
      }
      return data;
    } catch (err) {
      showToast('⚠️ 投递失败：' + (err?.message || err), 3000);
      return false;
    }
  }

  async function refreshLive() {
    if (TAPTAP_MODE || OWNER_ROOM) return null;
    try {
      const res = await fetch('./api/fishbowl/live', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.ok) {
        state.live = data;
        state.lastLiveError = null;
        window.__FISHBOWL_LIVE = data;
        syncMoodFromLive(data);
        syncChibiFromLive(data);
        renderWindowCard();
        if (state.mailboxOpen) renderMailboxModal();
      }
      return data;
    } catch (err) {
      state.lastLiveError = '客厅窗户暂未连上';
      renderWindowCard();
      return null;
    }
  }

  async function refreshMailboxOnly() {
    if (TAPTAP_MODE || OWNER_ROOM) return null;
    try {
      const res = await fetch('./api/fishbowl/mailbox?limit=30', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.ok) {
        state.mailboxItems = Array.isArray(data.items) ? data.items : [];
        state.echoWall = Array.isArray(data.echoWall) ? data.echoWall : [];
        state.pendingCount = Number(data.pendingCount || 0);
        if (mailboxBadge) {
          const cnt = state.live ? (state.live.pendingMailboxCount ?? state.pendingCount) : state.pendingCount;
          mailboxBadge.textContent = String(cnt);
          mailboxBadge.classList.toggle('hide', cnt <= 0);
        }
        if (state.mailboxOpen) renderMailboxModal();
      }
      return data;
    } catch {
      return null;
    }
  }

  async function refreshActorProfile() {
    if (!state.actor?.actorId && !localStorage.getItem(LS_VISITOR_ID_KEY)) return;
    try {
      const qs = new URLSearchParams({
        visitorId: getOrCreateVisitorId(),
        ...(state.actor?.actorId ? { actorId: state.actor.actorId } : {}),
      });
      const res = await fetch('./api/fishbowl/actor/profile?' + qs.toString(), { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok && data.actor) {
        state.actor = {
          ...(state.actor || {}),
          actorId: data.actor.actorId,
          nickname: data.actor.nickname,
          hasPasscode: data.actor.hasPasscode,
          stats: data.actor.stats,
        };
        saveJson(LS_ACTOR_KEY, state.actor);
      }
    } catch {}
  }

  async function refreshMailboxAndLive() {
    await Promise.all([refreshLive(), refreshMailboxOnly(), refreshActorProfile()]);
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    const hidden = document.hidden;
    const tvOpen = Boolean(window.__TV_ARCADE?.isOpen?.());
    const delay = hidden ? 18000 : (tvOpen ? 10000 : 6000);
    pollTimer = setTimeout(async () => {
      await refreshLive();
      if (state.mailboxOpen) await refreshMailboxOnly();
      schedulePoll();
    }, delay);
  }

  function boot() {
    mountUI();
    refreshLive().catch(() => {});
    refreshMailboxOnly().catch(() => {});
    refreshActorProfile().catch(() => {});
    schedulePoll();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshLive().catch(() => {});
    });
  }

  window.__FISHBOWL_HUD = {
    getLive: () => state.live,
    getState: () => state,
    getActorId: () => state.actor?.actorId || null,
    getActorToken: () => state.actor?.actorToken || null,
    openMailbox,
    closeMailbox,
    toggleWindowDrawer,
    bindActor: handleBindActor,
    submitMailboxEvent,
    refreshLive,
    refreshMailboxAndLive,
    bindChibiNpc: (npc) => {
      chibiRef = npc;
      if (state.live) syncChibiFromLive(state.live);
    },
    onRoamMoodReady: (setMood) => {
      setMoodFn = setMood;
      if (state.live) syncMoodFromLive(state.live);
    },
    onRoamBooted: (roam) => {
      roamRef = roam;
      mountDockButton();
      if (roam?.chibiNpc) chibiRef = roam.chibiNpc;
      if (roam?.setMood) setMoodFn = roam.setMood;
      if (state.live) {
        syncMoodFromLive(state.live);
        syncChibiFromLive(state.live);
        renderWindowCard();
      }
    },
    notifyManualMoodChange: () => {
      if (state.live) {
        state.manualMoodOverride = state.live.autoMood || (state.live.isAwake ? 'day' : 'night');
      }
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
