// Sea Salt Cottage x Dafeiyu — Challenge-Only 3D Numbered Commemorative Holo Trophy System
// Strict 'self' CSP safe: 0 inline scripts, 0 inline handlers, 0 eval/Function, 0 external CDN.
// Lazy-loads /assets/holo-cards/* ONLY when user opens the Trophy Showcase or 3D Card Inspector.
(function () {
  'use strict';

  const Q = new URLSearchParams(location.search);
  const TAPTAP_MODE = Q.get('taptap') === '1' || Q.get('taptap') === 'true' || window.__TAPTAP_BUILD === true;
  const OWNER_ROOM = location.protocol === 'pet-room:' && Boolean(window.petRoom);

  const LS_FRIEND_TOKEN_KEY = 'dafeiyu_trophy_friend_token_v1';
  const LS_VISITOR_ID_KEY = 'seasalt_visitor_id_v1';
  const LS_ACTOR_KEY = 'fishbowl_actor_v1';

  const DEFAULT_CATALOG = [
    {
      cardId: 'sar_star_rice',
      title: '大肥鱼 · 星海捧饭',
      rarity: 'SAR',
      dropOnly: true,
      isFourLayerBreakout: true,
      tagline: '四层破框流麻典藏主卡 · 仅真挑战战利品掉落',
      assets: {
        thumb: './assets/holo-cards/sar_star_rice_thumb.webp',
        bg: './assets/holo-cards/sar_star_rice_bg.webp',
        mid: './assets/holo-cards/sar_star_rice_mid.webp',
        fg: './assets/holo-cards/sar_star_rice_fg.webp',
        midDepth: './assets/holo-cards/sar_star_rice_mid_depth.webp',
        map: './assets/holo-cards/sar_star_rice_map.webp',
        spec: './assets/holo-cards/sar_star_rice_spec.webp',
        config: './assets/holo-cards/sar_star_rice_config.json',
      },
    },
    {
      cardId: 'ur_white_rice',
      title: '香喷喷大米饭',
      rarity: 'UR',
      dropOnly: true,
      isFourLayerBreakout: false,
      tagline: '热气腾腾海盐白米饭 · 希希干饭主食典藏',
      assets: { thumb: './assets/holo-cards/ur_white_rice.webp', sprite: './assets/holo-cards/ur_white_rice.webp' },
    },
    {
      cardId: 'ur_gamepad',
      title: '双摇杆游戏手柄',
      rarity: 'UR',
      dropOnly: true,
      isFourLayerBreakout: false,
      tagline: '海盐深蓝双摇杆手柄 · 跨局博弈纪念典藏',
      assets: { thumb: './assets/holo-cards/ur_gamepad.webp', sprite: './assets/holo-cards/ur_gamepad.webp' },
    },
    {
      cardId: 'sr_rice_cooker',
      title: '海盐电饭煲',
      rarity: 'SR',
      dropOnly: true,
      isFourLayerBreakout: false,
      tagline: '海盐小屋专属电饭煲 · 粒粒饱满暖心出锅',
      assets: { thumb: './assets/holo-cards/sr_rice_cooker.webp', sprite: './assets/holo-cards/sr_rice_cooker.webp' },
    },
    {
      cardId: 'sr_whale_plush',
      title: '小鲸鱼毛绒娃娃',
      rarity: 'SR',
      dropOnly: true,
      isFourLayerBreakout: false,
      tagline: '软乎乎小蓝鲸抱枕娃娃 · 圆窝午睡陪伴周边',
      assets: { thumb: './assets/holo-cards/sr_whale_plush.webp', sprite: './assets/holo-cards/sr_whale_plush.webp' },
    },
  ];

  const state = {
    showcaseOpen: false,
    inspectorOpen: false,
    claimMode: 'code', // 'code' | 'passcode'
    activeTab: 'wall', // 'wall' | 'mine' | 'catalog'
    claimMsg: '',
    claimMsgType: '', // '' | 'ok' | 'error'
    claiming: false,
    publicData: {
      totalMinted: 0,
      totalClaimed: 0,
      catalog: DEFAULT_CATALOG,
      items: [],
    },
    mineData: {
      boundNickname: '',
      hasPasscode: false,
      pendingDrops: [],
      claimedCards: [],
    },
    sarConfigCache: null,
    inspectSession: null, // { card, trophy, flipped, revealMode }
  };

  let showcaseBackdrop = null;
  let showcaseBody = null;
  let inspectorBackdrop = null;
  let inspectorModal = null;
  let activeInspectCleanup = null;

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

  function readStorage(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  function writeStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch {}
  }

  function getOrCreateFriendToken() {
    let tok = readStorage(LS_FRIEND_TOKEN_KEY).trim();
    if (tok && tok.length >= 8) return tok;
    const bytes = new Uint8Array(12);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
      tok = 'ftok_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } else {
      tok = 'ftok_' + Math.random().toString(36).slice(2, 14);
    }
    writeStorage(LS_FRIEND_TOKEN_KEY, tok);
    return tok;
  }

  function getStoredActor() {
    try {
      const raw = readStorage(LS_ACTOR_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function buildAuthHeaders() {
    const hdrs = {
      'X-Friend-Token': getOrCreateFriendToken(),
    };
    const vid = readStorage(LS_VISITOR_ID_KEY).trim();
    if (vid) hdrs['X-Visitor-Id'] = vid;
    const act = getStoredActor();
    if (act && act.actorId) hdrs['X-Actor-Id'] = String(act.actorId);
    return hdrs;
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  function findCatalogCard(cardId) {
    const list = state.publicData.catalog && state.publicData.catalog.length
      ? state.publicData.catalog
      : DEFAULT_CATALOG;
    return list.find((c) => c.cardId === cardId) || list[0];
  }

  function syncBodyModalFlag() {
    const otherOpen =
      Boolean(document.getElementById('shModalBackdrop')?.classList.contains('open')) ||
      Boolean(document.getElementById('fbMailboxBackdrop')?.classList.contains('open')) ||
      Boolean(document.getElementById('tvBackdrop')?.classList.contains('open'));
    const anyOpen = state.showcaseOpen || state.inspectorOpen || otherOpen;
    document.body.classList.toggle('sh-modal-open', anyOpen);
  }

  function updateDockBadge() {
    const badge = document.getElementById('holoTrophyBadge');
    if (!badge) return;
    const pendingCnt = Array.isArray(state.mineData?.pendingDrops) ? state.mineData.pendingDrops.length : 0;
    badge.textContent = String(pendingCnt);
    badge.classList.toggle('hide', pendingCnt <= 0);
  }

  async function refreshMineOnly() {
    if (TAPTAP_MODE || OWNER_ROOM) return null;
    try {
      const res = await fetch('./api/trophies/mine', {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.ok) {
        state.mineData = data;
        updateDockBadge();
        if (state.showcaseOpen) renderShowcase();
      }
      return data;
    } catch {
      return null;
    }
  }

  async function refreshPublicOnly() {
    if (TAPTAP_MODE || OWNER_ROOM) return null;
    try {
      const res = await fetch('./api/trophies/public', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.ok) {
        state.publicData = {
          totalMinted: Number(data.totalMinted || 0),
          totalClaimed: Number(data.totalClaimed || 0),
          catalog: Array.isArray(data.catalog) && data.catalog.length ? data.catalog : DEFAULT_CATALOG,
          items: Array.isArray(data.items) ? data.items : [],
        };
        if (state.showcaseOpen) renderShowcase();
      }
      return data;
    } catch {
      return null;
    }
  }

  async function refreshAll() {
    await Promise.all([refreshPublicOnly(), refreshMineOnly()]);
  }

  async function submitClaim(payload) {
    if (state.claiming) return;
    state.claiming = true;
    state.claimMsg = '正在核验身份并拆封 3D 编号纪念闪卡…';
    state.claimMsgType = '';
    renderShowcase();

    try {
      const res = await fetch('./api/trophies/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        state.claimMsg = '⚠️ ' + (data.error || `核验失败 (${res.status})`);
        state.claimMsgType = 'error';
        state.claiming = false;
        renderShowcase();
        return;
      }

      if (data.friendToken) {
        writeStorage(LS_FRIEND_TOKEN_KEY, data.friendToken);
      }
      state.claimMsg = `🎉 拆封成功！${data.trophy.serialNumber} 抽出【${data.card.rarity}】${data.card.title}`;
      state.claimMsgType = 'ok';
      state.claiming = false;
      await refreshAll();
      openInspector(data.card, data.trophy, { revealMode: true });
    } catch (err) {
      state.claimMsg = '⚠️ 网络异常：' + (err?.message || err);
      state.claimMsgType = 'error';
      state.claiming = false;
      renderShowcase();
    }
  }

  // =========================================================================
  // SHOWCASE MODAL DOM
  // =========================================================================
  function mountShowcaseModal() {
    if (showcaseBackdrop) return;

    showcaseBody = el('div', { className: 'ht-modal-body', id: 'htShowcaseBody' });
    const modal = el('div', { id: 'htShowcaseModal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '3D 挑战战利品闪卡展柜', tabIndex: -1 }, [
      el('div', { className: 'ht-modal-head' }, [
        el('div', { className: 'ht-head-left' }, [
          el('div', { className: 'ht-head-icon', 'aria-hidden': 'true', textContent: '🏆' }),
          el('div', {}, [
            el('div', { className: 'ht-modal-title', textContent: '3D 挑战战利品闪卡展柜' }),
            el('div', { className: 'ht-modal-sub', textContent: '一卡一编号 · 仅真挑战战绩铸造 · 5 款 3D 全息典藏随机拆封' }),
          ]),
        ]),
        el('button', {
          type: 'button',
          className: 'ht-close-btn',
          id: 'htShowcaseCloseBtn',
          onclick: closeShowcase,
          textContent: '✕ 回小屋',
        }),
      ]),
      showcaseBody,
    ]);

    showcaseBackdrop = el('div', { id: 'htShowcaseBackdrop' }, [modal]);
    showcaseBackdrop.addEventListener('click', (e) => {
      if (e.target === showcaseBackdrop) closeShowcase();
    });
    for (const evt of ['mousedown', 'touchstart', 'pointerdown', 'wheel', 'keydown']) {
      showcaseBackdrop.addEventListener(evt, (e) => {
        if (evt === 'keydown' && e.code === 'Escape') return;
        e.stopPropagation();
      });
    }
    document.body.appendChild(showcaseBackdrop);
  }

  function renderShowcase() {
    if (!showcaseBody) return;
    showcaseBody.innerHTML = '';

    // 1) Rule Banner
    const ruleBanner = el('div', { className: 'ht-rule-banner', id: 'htRuleBanner' }, [
      el('strong', { textContent: '挑战战利品 · 平时不开放白抽' }),
      '｜仅在真挑战结算中「🛡️ 帮希希赢了 / ⚔️ 赢了希希 / 📒 把希希坑进记仇本」才铸造唯一编号闪卡，拆封随机掉 1 张（5 款现成 3D 闪卡）',
    ]);
    showcaseBody.appendChild(ruleBanner);

    // 1b) Pending passcode reminder banner (if user bound passcode in mailbox and has pending drops)
    const pendingDrops = Array.isArray(state.mineData?.pendingDrops) ? state.mineData.pendingDrops : [];
    if (pendingDrops.length > 0) {
      const serialList = pendingDrops.map((d) => d.serialNumber).join('、');
      showcaseBody.appendChild(el('div', { className: 'ht-pending-alert', id: 'htPendingAlert' }, [
        el('span', { textContent: `🎁 检测到你的加密熟人名下有 ${pendingDrops.length} 份待拆封战利品（${serialList}），输入你的个人暗号即可免私信拆封！` }),
        el('button', {
          type: 'button',
          className: 'ht-pending-go-btn',
          id: 'htJumpPasscodeBtn',
          onclick: () => {
            state.claimMode = 'passcode';
            renderShowcase();
            setTimeout(() => document.getElementById('htPassCodeInput')?.focus(), 20);
          },
          textContent: '去输暗号拆封',
        }),
      ]));
    }

    // 2) Dual-Channel Claim Panel
    const claimPanel = el('section', { className: 'ht-claim-panel', 'aria-label': '拆封领卡通道' });
    claimPanel.appendChild(el('div', { className: 'ht-claim-tabs' }, [
      el('button', {
        type: 'button',
        className: 'ht-claim-tab' + (state.claimMode === 'code' ? ' active' : ''),
        id: 'htClaimTabCode',
        onclick: () => {
          state.claimMode = 'code';
          state.claimMsg = '';
          renderShowcase();
        },
        textContent: '🎟️ 输入 6 位领卡口令',
      }),
      el('button', {
        type: 'button',
        className: 'ht-claim-tab' + (state.claimMode === 'passcode' ? ' active' : ''),
        id: 'htClaimTabPasscode',
        onclick: () => {
          state.claimMode = 'passcode';
          state.claimMsg = '';
          renderShowcase();
        },
        textContent: '🔐 留过个人暗号免私信直领',
      }),
    ]));

    if (state.claimMode === 'code') {
      const codeInput = el('input', {
        type: 'text',
        className: 'ht-input ht-input-code',
        id: 'htClaimCodeInput',
        maxLength: 12,
        placeholder: '输入 6 位口令，如 FX-8K3M',
        autocomplete: 'off',
      });
      const claimBtn = el('button', {
        type: 'button',
        className: 'ht-btn-gold',
        id: 'htClaimCodeBtn',
        disabled: state.claiming,
        onclick: () => submitClaim({ mode: 'code', claimCode: codeInput.value }),
        textContent: state.claiming ? '拆封中…' : '✨ 立即拆封编号闪卡',
      });
      codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') claimBtn.click();
      });
      claimPanel.append(
        el('div', { className: 'ht-claim-form' }, [codeInput, claimBtn]),
        el('div', { className: 'ht-claim-hint', textContent: '私信收到的 6 位纯口令支持大小写与省略横杠，拆封瞬间从 5 款 3D 闪卡中真随机抽取 1 张并永久绑定该编号。' }),
      );
    } else {
      const storedActor = getStoredActor();
      const nickInput = el('input', {
        type: 'text',
        className: 'ht-input ht-input-nick',
        id: 'htPassNickInput',
        maxLength: 24,
        placeholder: '评论区 / 鱼邮筒昵称',
        value: storedActor?.nickname || state.mineData?.boundNickname || '',
        autocomplete: 'off',
      });
      const passInput = el('input', {
        type: 'password',
        className: 'ht-input ht-input-pass',
        id: 'htPassCodeInput',
        maxLength: 6,
        placeholder: '4~6 位个人暗号',
        autocomplete: 'off',
      });
      const serialInput = el('input', {
        type: 'text',
        className: 'ht-input ht-input-serial',
        id: 'htPassSerialInput',
        maxLength: 16,
        placeholder: '可选编号 #NO.0001',
        autocomplete: 'off',
      });
      const claimPassBtn = el('button', {
        type: 'button',
        className: 'ht-btn-gold',
        id: 'htClaimPassBtn',
        disabled: state.claiming,
        onclick: () => submitClaim({
          mode: 'passcode',
          nickname: nickInput.value,
          passcode: passInput.value,
          ...(serialInput.value.trim() ? { serialNumber: serialInput.value.trim() } : {}),
        }),
        textContent: state.claiming ? '核验中…' : '🔓 核验暗号直接拆封',
      });
      passInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') claimPassBtn.click();
      });
      claimPanel.append(
        el('div', { className: 'ht-claim-form' }, [nickInput, passInput, serialInput, claimPassBtn]),
        el('div', { className: 'ht-claim-hint', textContent: '填写与评论区同名的昵称 + 当初在海盐小屋【门口鱼邮筒】留下的 4~6 位个人暗号；未设暗号的纯同名昵称无法免口令领取。' }),
      );
    }

    if (state.claimMsg) {
      claimPanel.appendChild(el('div', {
        className: 'ht-claim-msg' + (state.claimMsgType ? ' ' + state.claimMsgType : ''),
        id: 'htClaimMsg',
        textContent: state.claimMsg,
      }));
    }
    showcaseBody.appendChild(claimPanel);

    // 3) 3 View Tabs + Summary Stats
    showcaseBody.appendChild(el('div', { className: 'ht-view-tabs', role: 'tablist' }, [
      el('button', {
        type: 'button',
        className: 'ht-view-tab' + (state.activeTab === 'wall' ? ' active' : ''),
        id: 'htViewTabWall',
        onclick: () => { state.activeTab = 'wall'; renderShowcase(); },
        textContent: `🏛️ 全服编号荣誉墙 (${state.publicData.totalMinted})`,
      }),
      el('button', {
        type: 'button',
        className: 'ht-view-tab' + (state.activeTab === 'mine' ? ' active' : ''),
        id: 'htViewTabMine',
        onclick: () => { state.activeTab = 'mine'; renderShowcase(); },
        textContent: `🎒 我的战利品卡册 (${(state.mineData?.claimedCards || []).length})`,
      }),
      el('button', {
        type: 'button',
        className: 'ht-view-tab' + (state.activeTab === 'catalog' ? ' active' : ''),
        id: 'htViewTabCatalog',
        onclick: () => { state.activeTab = 'catalog'; renderShowcase(); },
        textContent: '📖 5款战利品图鉴（仅挑战掉落）',
      }),
    ]));

    showcaseBody.appendChild(el('div', { className: 'ht-stats-bar' }, [
      el('span', { className: 'ht-pill gold', textContent: `已铸造编号：${state.publicData.totalMinted} 枚` }),
      el('span', { className: 'ht-pill', textContent: `已拆封落定：${state.publicData.totalClaimed} 枚` }),
      el('span', { className: 'ht-pill', textContent: '卡池规模：5 款 3D 典藏闪卡' }),
    ]));

    // 4) Tab Content
    if (state.activeTab === 'wall') {
      renderTrophyList(state.publicData.items, '还没有人拿到挑战编号闪卡哦，在真实挑战中帮希希出谋划策或把她坑进记仇本就有机会上榜！');
    } else if (state.activeTab === 'mine') {
      const myClaimed = Array.isArray(state.mineData?.claimedCards) ? state.mineData.claimedCards : [];
      renderTrophyList(myClaimed, '你的随身卡册还是空的～ 拿到 6 位领卡口令或留过个人暗号后，在上方核验拆封即可收入囊中！');
    } else {
      renderCatalogGrid();
    }
  }

  function renderTrophyList(items, emptyText) {
    const list = el('div', { className: 'ht-wall-list', id: 'htWallList' });
    if (!items || !items.length) {
      list.appendChild(el('div', { className: 'ht-empty-box', textContent: emptyText }));
      showcaseBody.appendChild(list);
      return;
    }

    for (const item of items) {
      const main = el('div', { className: 'ht-trophy-main' }, [
        el('div', { className: 'ht-trophy-topline' }, [
          el('span', { className: 'ht-serial-chip', textContent: item.serialNumber }),
          el('span', { className: 'ht-badge-chip', textContent: item.triggerBadge }),
          el('span', { className: 'ht-ep-tag', textContent: item.episodeTag }),
        ]),
        el('div', { className: 'ht-winner-line', textContent: `获奖观众：${item.winnerNickname}` }),
        el('div', { className: 'ht-reason-line', textContent: `入选理由：${item.reasonSummary}` }),
        el('div', {
          className: 'ht-time-line',
          textContent: item.status === 'claimed'
            ? `铸造于 ${fmtTime(item.grantedAt)} · 拆封于 ${fmtTime(item.claimedAt)}`
            : `铸造于 ${fmtTime(item.grantedAt)} · 待本人拆封`,
        }),
      ]);

      const side = el('div', { className: 'ht-trophy-side' });
      if (item.status === 'claimed' && item.cardId) {
        const card = findCatalogCard(item.cardId);
        side.append(
          el('img', {
            className: 'ht-mini-thumb',
            src: card.assets.thumb,
            alt: item.cardTitle || card.title,
            loading: 'lazy',
          }),
          el('div', { className: 'ht-claimed-card-info' }, [
            el('span', { className: `ht-rarity-tag ${card.rarity}`, textContent: `${card.rarity} · ${card.title}` }),
            el('button', {
              type: 'button',
              className: 'ht-btn-ghost ht-inspect-trophy-btn',
              'data-serial': item.serialNumber,
              onclick: () => openInspector(card, item, { revealMode: false }),
              textContent: '✨ 3D 查验正反面',
            }),
          ]),
        );
      } else {
        side.appendChild(el('span', {
          className: 'ht-sealed-pill',
          textContent: '🎁 待拆封（抽中前卡面保密）',
        }));
      }

      list.appendChild(el('article', {
        className: 'ht-trophy-row',
        'data-serial': item.serialNumber,
        'data-status': item.status,
      }, [main, side]));
    }
    showcaseBody.appendChild(list);
  }

  function renderCatalogGrid() {
    const grid = el('div', { className: 'ht-catalog-grid', id: 'htCatalogGrid' });
    const list = state.publicData.catalog && state.publicData.catalog.length
      ? state.publicData.catalog
      : DEFAULT_CATALOG;

    for (const card of list) {
      const box = el('article', {
        className: 'ht-catalog-card' + (card.rarity === 'SAR' ? ' is-sar' : ''),
        'data-card-id': card.cardId,
      }, [
        el('div', { className: 'ht-catalog-img-wrap' }, [
          el('img', {
            className: 'ht-catalog-img',
            src: card.assets.thumb,
            alt: card.title,
            loading: 'lazy',
          }),
        ]),
        el('span', { className: `ht-rarity-tag ${card.rarity}`, textContent: card.rarity }),
        el('div', { className: 'ht-catalog-title', textContent: card.title }),
        el('div', { className: 'ht-catalog-sub', textContent: card.tagline }),
        el('span', { className: 'ht-drop-only-tag', textContent: '仅真挑战掉落，不可白抽' }),
        el('button', {
          type: 'button',
          className: 'ht-btn-ghost ht-preview-card-btn',
          'data-card-id': card.cardId,
          onclick: () => openInspector(card, null, { revealMode: false }),
          textContent: card.isFourLayerBreakout ? '✨ 3D 破框试看' : '🔍 3D 试看',
        }),
      ]);
      grid.appendChild(box);
    }
    showcaseBody.appendChild(grid);
  }

  // =========================================================================
  // 3D INSPECTOR MODAL + 4-LAYER BREAKOUT WEBGL1 SHADER (SAR) + PROP 3D VIEW
  // =========================================================================
  function mountInspectorModal() {
    if (inspectorBackdrop) return;
    inspectorModal = el('div', {
      id: 'htInspectorModal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '3D 闪卡全息查验器',
      tabIndex: -1,
    });
    inspectorBackdrop = el('div', { id: 'htInspectorBackdrop' }, [inspectorModal]);
    inspectorBackdrop.addEventListener('click', (e) => {
      if (e.target === inspectorBackdrop) closeInspector();
    });
    for (const evt of ['mousedown', 'touchstart', 'pointerdown', 'wheel', 'keydown']) {
      inspectorBackdrop.addEventListener(evt, (e) => {
        if (evt === 'keydown' && e.code === 'Escape') return;
        e.stopPropagation();
      });
    }
    document.body.appendChild(inspectorBackdrop);
  }

  async function ensureSarConfig() {
    if (state.sarConfigCache) return state.sarConfigCache;
    try {
      const res = await fetch('./assets/holo-cards/sar_star_rice_config.json', { cache: 'force-cache' });
      if (res.ok) {
        state.sarConfigCache = await res.json();
        return state.sarConfigCache;
      }
    } catch {}
    state.sarConfigCache = {
      face_box: [0.353, 0.3208, 0.7293, 0.5089],
      breakout: { enabled: true, mode: 'top', until_v: 0.68, feather: 0.05 },
      shader: {},
    };
    return state.sarConfigCache;
  }

  function openInspector(card, trophy = null, { revealMode = false } = {}) {
    mountInspectorModal();
    if (activeInspectCleanup) {
      activeInspectCleanup();
      activeInspectCleanup = null;
    }

    state.inspectorOpen = true;
    state.inspectSession = { card, trophy, flipped: false, revealMode };
    inspectorBackdrop.classList.add('open');
    syncBodyModalFlag();

    inspectorModal.innerHTML = '';
    inspectorModal.dataset.cardId = card.cardId;
    inspectorModal.dataset.flipped = '0';

    const serialText = trophy ? trophy.serialNumber : '图鉴预览';
    const flipBtn = el('button', {
      type: 'button',
      className: 'ht-btn-gold',
      id: 'btnFlipCardBack',
      textContent: '🔄 翻看卡背钢印',
    });

    const head = el('div', { className: 'ht-insp-head' }, [
      el('div', { className: 'ht-insp-meta' }, [
        el('span', { className: `ht-rarity-tag ${card.rarity}`, textContent: card.rarity }),
        el('span', { className: 'ht-insp-title', textContent: card.title }),
        el('span', { className: 'ht-serial-chip', id: 'htInspSerialChip', textContent: serialText }),
      ]),
      el('div', { className: 'ht-insp-actions' }, [
        flipBtn,
        el('button', {
          type: 'button',
          className: 'ht-close-btn',
          id: 'htInspectorCloseBtn',
          onclick: closeInspector,
          textContent: '✕ 返回展柜',
        }),
      ]),
    ]);
    inspectorModal.appendChild(head);

    if (revealMode && trophy) {
      inspectorModal.appendChild(el('div', {
        className: 'ht-reveal-banner',
        id: 'htRevealBanner',
        textContent: `🎉 拆封成功！${trophy.serialNumber} 抽出【${card.rarity}】${card.title}（${trophy.triggerBadge}）`,
      }));
    }

    const stageWrap = el('div', {
      className: 'ht-insp-stage-wrap' + (revealMode ? ' reveal-burst' : ''),
    });

    const cardStage = el('div', {
      className: 'ht-card-3d-stage' + (card.isFourLayerBreakout ? ' is-sar-stage' : ''),
      id: 'htCard3DStage',
    });

    const flipper = el('div', { className: 'ht-card-flipper', id: 'htCardFlipper' });
    const frontFace = el('div', { className: 'ht-card-face ht-card-face-front', id: 'htCardFront' });
    const backFace = buildEngravedCardBack(card, trophy);

    flipper.append(frontFace, backFace);
    cardStage.appendChild(flipper);
    stageWrap.appendChild(cardStage);
    inspectorModal.appendChild(stageWrap);

    const frontHint = card.isFourLayerBreakout
      ? '✨ 鼠标轻移或按住拖拽可 3D 倾斜与拉出顶部破框立体层 · 点击右上「🔄 翻看卡背钢印」查看唯一编号'
      : '✨ 鼠标轻移或按住滑屏可感受立体全息彩虹折光 · 点击右上「🔄 翻看卡背钢印」查看纪念编号';
    const hintEl = el('div', {
      className: 'ht-insp-hint',
      textContent: frontHint,
    });
    inspectorModal.appendChild(hintEl);

    flipBtn.addEventListener('click', () => {
      if (!state.inspectSession) return;
      state.inspectSession.flipped = !state.inspectSession.flipped;
      const isFlipped = state.inspectSession.flipped;
      flipper.classList.toggle('is-flipped', isFlipped);
      inspectorModal.dataset.flipped = isFlipped ? '1' : '0';
      flipBtn.textContent = isFlipped ? '🔄 翻回闪卡正面' : '🔄 翻看卡背钢印';
      hintEl.textContent = isFlipped
        ? '🏷️ 当前为金属纪念钢印卡背 · 点击右上「🔄 翻回闪卡正面」即可返回立体正面'
        : frontHint;
    });

    if (card.isFourLayerBreakout) {
      mountSarInspectorFront(frontFace, card);
    } else {
      mountPropInspectorFront(frontFace, card, trophy);
    }
  }

  function buildEngravedCardBack(card, trophy) {
    const isReal = Boolean(trophy && trophy.serialNumber);
    const serial = isReal ? trophy.serialNumber : '#PREVIEW';
    const badge = isReal ? trophy.triggerBadge : '🏆 挑战战利品示例钢印';
    const episode = isReal ? trophy.episodeTag : '仅真挑战战绩结算铸造';
    const reason = isReal ? trophy.reasonSummary : '在真实挑战中帮希希获胜、赢下希希或把希希坑进记仇本后，由官方战利品账本铸造唯一编号。';
    const winner = isReal ? `@${trophy.winnerNickname}` : '图鉴预览（不可白抽）';
    const timeText = isReal ? `铸造：${fmtTime(trophy.grantedAt)}` : '海盐小屋典藏';

    return el('div', { className: 'ht-card-face ht-card-face-back', id: 'htCardBack' }, [
      el('div', { className: 'ht-back-top' }, [
        el('span', { className: 'ht-back-brand', textContent: 'SEA SALT COTTAGE · 纪念钢印' }),
        el('span', { className: 'ht-back-serial', id: 'htBackSerialText', textContent: serial }),
      ]),
      el('div', { className: 'ht-back-center' }, [
        el('div', { className: 'ht-back-badge', id: 'htBackBadgeText', textContent: badge }),
        el('div', {}, [
          el('div', { className: 'ht-back-field-lbl', textContent: '所属期数' }),
          el('div', { className: 'ht-back-field-val', id: 'htBackEpisodeText', textContent: episode }),
        ]),
        el('div', {}, [
          el('div', { className: 'ht-back-field-lbl', textContent: '入选理由' }),
          el('div', { className: 'ht-back-field-val', id: 'htBackReasonText', textContent: reason }),
        ]),
        el('div', {}, [
          el('div', { className: 'ht-back-field-lbl', textContent: '卡面藏品' }),
          el('div', { className: 'ht-back-field-val', textContent: `【${card.rarity}】${card.title}` }),
        ]),
      ]),
      el('div', { className: 'ht-back-bottom' }, [
        el('span', { id: 'htBackWinnerText', textContent: `归属：${winner}` }),
        el('span', { id: 'htBackTimeText', textContent: timeText }),
      ]),
    ]);
  }

  function mountPropInspectorFront(container, card, trophy) {
    const card3d = el('div', {
      className: `ht-prop-card-3d ${card.rarity}`,
      id: 'htPropCard3D',
      'data-textures-ready': '0',
    });
    const img = el('img', {
      className: 'ht-prop-art-img',
      src: card.assets.sprite || card.assets.thumb,
      alt: card.title,
      draggable: false,
    });

    const markReady = () => {
      card3d.dataset.texturesReady = '1';
    };
    if (img.complete && img.naturalWidth > 0) markReady();
    else {
      img.addEventListener('load', markReady, { once: true });
      img.addEventListener('error', markReady, { once: true });
    }

    const inner = el('div', { className: 'ht-prop-frame-inner' }, [
      el('div', { className: 'ht-prop-top' }, [
        el('span', { className: `ht-rarity-tag ${card.rarity}`, textContent: `${card.rarity} · 战利品` }),
        el('span', { className: 'ht-prop-serial-pill', textContent: trophy ? trophy.serialNumber : '挑战掉落' }),
      ]),
      el('div', { className: 'ht-prop-art-box' }, [img]),
      el('div', { className: 'ht-prop-footer' }, [
        el('div', { className: 'ht-prop-name', textContent: card.title }),
        el('div', { className: 'ht-prop-tag', textContent: card.tagline }),
      ]),
    ]);

    const foil = el('div', { className: 'ht-prop-holo-foil' });
    card3d.append(inner, foil);
    container.appendChild(card3d);

    let dragging = false;
    let targetRx = 0;
    let targetRy = 0;
    let curRx = 0;
    let curRy = 0;
    let hx = 50;
    let hy = 40;
    let rafId = 0;
    let alive = true;
    let lastMoveTs = 0;

    function updatePointer(e) {
      const rect = card3d.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      targetRy = nx * 20;
      targetRx = -ny * 16;
      hx = Math.round((nx * 0.5 + 0.5) * 100);
      hy = Math.round((ny * 0.5 + 0.5) * 100);
      lastMoveTs = Date.now();
    }

    const onDown = (e) => {
      dragging = true;
      try { card3d.setPointerCapture(e.pointerId); } catch {}
      updatePointer(e);
    };
    const onMove = (e) => {
      if (!dragging && e.pointerType === 'touch') return;
      updatePointer(e);
    };
    const onUp = () => {
      dragging = false;
      targetRx = 0;
      targetRy = 0;
    };

    card3d.addEventListener('pointerdown', onDown);
    card3d.addEventListener('pointermove', onMove);
    card3d.addEventListener('pointerup', onUp);
    card3d.addEventListener('pointercancel', onUp);
    card3d.addEventListener('pointerleave', onUp);

    const tick = (now) => {
      if (!alive) return;
      const idle = !dragging && (Date.now() - lastMoveTs > 1500);
      const gx = idle ? Math.cos(now * 0.0014) * 5.5 : targetRx;
      const gy = idle ? Math.sin(now * 0.0018) * 9.5 : targetRy;
      curRx += (gx - curRx) * 0.16;
      curRy += (gy - curRy) * 0.16;
      if (idle) {
        hx = Math.round(50 + Math.sin(now * 0.0018) * 22);
        hy = Math.round(42 + Math.cos(now * 0.0014) * 18);
      }
      card3d.style.transform = `rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
      card3d.style.setProperty('--hx', `${hx}%`);
      card3d.style.setProperty('--hy', `${hy}%`);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    activeInspectCleanup = () => {
      alive = false;
      if (rafId) cancelAnimationFrame(rafId);
      card3d.removeEventListener('pointerdown', onDown);
      card3d.removeEventListener('pointermove', onMove);
      card3d.removeEventListener('pointerup', onUp);
      card3d.removeEventListener('pointercancel', onUp);
      card3d.removeEventListener('pointerleave', onUp);
    };
  }

  // Faithful port of holo-card-3d 4-layer breakout WebGL1 quicksand shader (zero external deps, strict CSP safe)
  const SAR_VS_SRC = [
    'attribute vec2 a_pos;',
    'void main() {',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}',
  ].join('\n');

  const SAR_FS_SRC = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 u_res;',
    'uniform vec2 u_cardSize;',
    'uniform float u_dCam;',
    'uniform float u_time;',
    'uniform float u_yaw;',
    'uniform float u_pitch;',
    'uniform float u_hoverY;',
    'uniform float u_fade;',
    'uniform float u_popAmt;',
    'uniform float u_popPull;',
    'uniform vec2 u_charPull;',
    'uniform float u_cardScale;',
    'uniform int u_breakoutOn;',
    'uniform vec3 u_studioCol;',
    'uniform vec2 u_astroCenter;',
    'uniform mat3 u_R;',
    'uniform mat3 u_RT;',
    'uniform vec4 u_glints[15];',
    'uniform int u_glintCount;',
    'uniform vec3 u_edgeBase;',
    'uniform vec3 u_edgeSpec;',
    'uniform vec3 u_metalTint;',
    'uniform vec3 u_auraCol;',
    'uniform vec3 u_sandCol1;',
    'uniform vec3 u_sandCol2;',
    'uniform vec3 u_seqCol0;',
    'uniform vec3 u_seqCol1;',
    'uniform vec3 u_seqCol2;',
    'uniform vec3 u_seqCol3;',
    'uniform int u_propEnabled;',
    'uniform vec2 u_propTip;',
    'uniform vec3 u_propTint;',
    'uniform float u_propGain;',
    'uniform vec4 u_faceLock;',
    'uniform sampler2D u_bg;',
    'uniform sampler2D u_mid;',
    'uniform sampler2D u_fg;',
    'uniform sampler2D u_map;',
    'uniform sampler2D u_spec;',
    'const float PI = 3.14159265;',
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'vec3 hash32(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));',
    '  p3 += dot(p3, p3.yxz + 33.33);',
    '  return fract((p3.xxy + p3.yzz) * p3.zyx);',
    '}',
    'float sdRoundedBox(vec2 p, vec2 b, float r) {',
    '  vec2 q = abs(p) - b + r;',
    '  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;',
    '}',
    'vec3 spectral(float phase) {',
    '  float p = phase * 2.0 * PI;',
    '  return 0.5 + 0.5 * cos(p + vec3(0.0, 2.0944, 4.1888));',
    '}',
    'vec2 planeUV(float zPlane, vec3 oLoc, vec3 dLoc, float cw, float ch) {',
    '  float dz = abs(dLoc.z) < 1e-4 ? -1e-4 : dLoc.z;',
    '  float tp = (zPlane - oLoc.z) / dz;',
    '  vec2 p = oLoc.xy + tp * dLoc.xy;',
    '  float comp = u_dCam / (u_dCam - zPlane);',
    '  return vec2(0.5) + (p * comp) / vec2(cw, ch);',
    '}',
    'vec2 applyCharPullUV(vec2 uv) {',
    '  float sc = 1.0 + 0.085 * max(0.0, u_popPull);',
    '  vec2 anchor = vec2(0.5, 0.86);',
    '  return anchor + (uv - anchor - u_charPull) / sc;',
    '}',
    'vec3 evalStarburst(vec2 uv, float tiltShift, float aspect) {',
    '  vec2 dAstro = (uv - u_astroCenter) * vec2(1.0, aspect);',
    '  float safeAtanX = (abs(dAstro.x) + abs(dAstro.y) < 1e-4) ? 1.0 : dAstro.x;',
    '  float angA = atan(dAstro.y, safeAtanX);',
    '  float radA = length(dAstro);',
    '  float rays = pow(0.5 + 0.5 * cos(angA * 24.0 + u_yaw * 0.14), 2.4);',
    '  float micro = 0.76 + 0.24 * sin((uv.x * 110.0 + uv.y * 145.0) * PI + u_yaw * 0.14);',
    '  vec3 col = spectral(angA / (2.0 * PI) + radA * 1.35 + tiltShift * 1.6);',
    '  return col * (0.10 + 0.95 * rays * micro);',
    '}',
    'vec3 pickSeqCol(float sel) {',
    '  if (sel < 0.35) return u_seqCol0;',
    '  if (sel < 0.68) return u_seqCol1;',
    '  if (sel < 0.85) return u_seqCol2;',
    '  return u_seqCol3;',
    '}',
    'vec3 evalQuicksandSequins(vec2 uv, vec2 grid, vec3 lightDir, vec3 halfVec, float ang, vec2 extraGrav) {',
    '  vec2 grav = vec2(0.026 * sin(radians(u_yaw)), 0.020 * sin(radians(u_pitch))) + extraGrav;',
    '  vec2 guv = (uv + grav) * grid;',
    '  vec2 baseCell = floor(guv - 0.5);',
    '  vec3 acc = vec3(0.0);',
    '  for (int dy = 0; dy <= 1; dy++) {',
    '    for (int dx = 0; dx <= 1; dx++) {',
    '      vec2 nc = baseCell + vec2(float(dx), float(dy));',
    '      if (nc.x < 0.0 || nc.x >= grid.x || nc.y < 0.0 || nc.y >= grid.y) continue;',
    '      vec3 r3 = hash32(nc + 17.3);',
    '      if (r3.x < 0.08) continue;',
    '      float speed = r3.y > 0.65 ? 2.0 : 1.0;',
    '      float ph = r3.z * 2.0 * PI;',
    '      float zShift = (r3.x - 0.5) * 0.35;',
    '      vec2 center = nc + vec2(0.24 + 0.52 * r3.y, 0.24 + 0.52 * r3.z) + grav * zShift * grid + vec2(0.14 * sin(ang * speed + ph), 0.14 * cos(ang * speed + ph));',
    '      vec2 delta = center - guv;',
    '      float dist2 = dot(delta, delta);',
    '      float rad = 0.09 + 0.07 * hash12(nc + 9.1);',
    '      if (dist2 > rad * rad * 8.0) continue;',
    '      float spot = exp(-dist2 / (2.0 * rad * rad));',
    '      vec3 rn = hash32(nc * 3.17 + 41.0) * 2.0 - 1.0;',
    '      rn.z = abs(rn.z) + 0.35;',
    '      vec3 nWorld = normalize(u_R * normalize(rn));',
    '      float spec = pow(clamp(abs(dot(nWorld, halfVec)), 0.0, 1.0), 34.0);',
    '      float diff = 0.22 + 0.78 * clamp(abs(dot(nWorld, lightDir)), 0.0, 1.0);',
    '      float br = diff * 0.36 + spec * 1.80;',
    '      acc += spot * pickSeqCol(r3.y) * br * 1.15;',
    '    }',
    '  }',
    '  return acc;',
    '}',
    'void main() {',
    '  float cw = u_cardSize.x * u_cardScale;',
    '  float ch = u_cardSize.y * u_cardScale;',
    '  float cornerR = 0.045 * cw;',
    '  float tNorm = u_time / (2.0 * PI);',
    '  float cyc = fract(tNorm);',
    '  float pullLift = max(0.0, u_popPull);',
    '  vec2 pxBase = vec2(gl_FragCoord.x - 0.5 * u_res.x, (u_res.y - gl_FragCoord.y) - 0.5 * u_res.y);',
    '  vec2 radNorm = pxBase / (u_res * 0.62);',
    '  float vig = clamp(1.0 - 0.62 * pow(length(radNorm), 1.55), 0.08, 1.0);',
    '  vec2 spotUV = vec2(pxBase.x / max(u_res.x * 0.44, 1.0), (pxBase.y + u_res.y * 0.30) / max(u_res.y * 0.72, 1.0));',
    '  float overheadCone = exp(-dot(spotUV, spotUV) * 1.55);',
    '  vec3 studioNeutral = mix(vec3(0.026, 0.028, 0.036), vec3(0.072, 0.078, 0.092), clamp(0.42 * vig + 0.58 * overheadCone, 0.0, 1.0));',
    '  vec3 backdrop = clamp(studioNeutral + u_studioCol * (0.14 + 0.24 * overheadCone) + u_auraCol * (0.03 * overheadCone), 0.0, 1.0);',
    '  vec2 auraDelta = vec2(pxBase.x / (cw * 0.60), (pxBase.y - u_hoverY) / (ch * 0.56));',
    '  float aura = exp(-dot(auraDelta, auraDelta) / 0.62) * (0.14 + 0.08 * pullLift) * (0.82 + 0.18 * sin(2.0 * u_time));',
    '  vec3 canvasCol = backdrop + u_auraCol * aura;',
    '  bool insideBox = abs(pxBase.x) <= cw * 0.80 && abs(pxBase.y - u_hoverY) <= ch * 0.80;',
    '  if (insideBox) {',
    '    vec3 lightDir = normalize(vec3(0.36 * cos(u_time) - 0.25 * sin(u_time) + 0.28 * sin(radians(u_yaw)), -0.42 + 0.14 * sin(2.0 * u_time) - 0.20 * sin(radians(u_pitch)), 0.84));',
    '    vec3 lightLoc = normalize(u_RT * lightDir);',
    '    vec3 halfCam = normalize(lightDir + vec3(0.0, 0.0, 1.0));',
    '    vec3 dCam = normalize(vec3(pxBase.x, pxBase.y, -u_dCam));',
    '    vec3 oLoc = u_RT * vec3(0.0, -u_hoverY, u_dCam);',
    '    vec3 dLoc = u_RT * dCam;',
    '    float invDlz = 1.0 / (abs(dLoc.z) < 1e-4 ? -1e-4 : dLoc.z);',
    '    float t0 = -oLoc.z * invDlz;',
    '    vec2 p0 = oLoc.xy + t0 * dLoc.xy;',
    '    float sd0 = sdRoundedBox(p0, vec2(0.5 * cw, 0.5 * ch), cornerR);',
    '    float aaW = max(1.1, cw / 450.0);',
    '    float frontMask = 1.0 - smoothstep(-aaW, aaW, sd0);',
    '    float edgeAlpha = 0.0;',
    '    vec3 edgeCol = vec3(0.0);',
    '    if (frontMask < 0.995) {',
    '      float thickness = 0.036 * cw;',
    '      float tb = (-thickness - oLoc.z) * invDlz;',
    '      float sdb = sdRoundedBox(oLoc.xy + tb * dLoc.xy, vec2(0.5 * cw, 0.5 * ch), cornerR);',
    '      if (sdb <= aaW || sd0 <= aaW + thickness * 0.65) {',
    '        vec2 edgeHitXY = vec2(0.0);',
    '        float edgeHitS = 0.0;',
    '        for (int s = 1; s <= 6; s++) {',
    '          float fs = float(s) / 6.0;',
    '          float sz = -thickness * fs;',
    '          float ts = (sz - oLoc.z) * invDlz;',
    '          vec2 ps = oLoc.xy + ts * dLoc.xy;',
    '          float sds = sdRoundedBox(ps, vec2(0.5 * cw, 0.5 * ch), cornerR);',
    '          float sm = 1.0 - smoothstep(-aaW, aaW, sds);',
    '          float w = clamp(sm * (1.0 - edgeAlpha), 0.0, 1.0);',
    '          edgeHitXY += ps * w;',
    '          edgeHitS += fs * w;',
    '          edgeAlpha = clamp(edgeAlpha + w, 0.0, 1.0);',
    '        }',
    '        if (edgeAlpha > 0.005) {',
    '          vec2 nXY = sign(edgeHitXY) * smoothstep(vec2(cw * 0.42, ch * 0.42), vec2(cw * 0.5, ch * 0.5), abs(edgeHitXY));',
    '          vec3 nEdge = normalize(vec3(nXY, 0.25 + 0.35 * (1.0 - edgeHitS)));',
    '          vec3 hLocEdge = normalize(lightLoc - vec3(0.0, 0.0, -1.0));',
    '          float ndotlE = clamp(dot(nEdge, lightLoc), 0.0, 1.0);',
    '          float ndothE = clamp(dot(nEdge, hLocEdge), 0.0, 1.0);',
    '          float grain = 0.88 + 0.12 * sin((edgeHitXY.x + edgeHitXY.y) * 0.55 + edgeHitS * 14.0);',
    '          edgeCol = (u_edgeBase * (0.45 + 0.65 * ndotlE) + u_edgeSpec * 0.85 * pow(ndothE, 18.0)) * grain * (1.0 - 0.28 * edgeHitS);',
    '        }',
    '      }',
    '    }',
    '    vec3 cardCol = vec3(0.0);',
    '    if (frontMask > 0.004) {',
    '      vec3 vLoc = -dLoc;',
    '      vec3 hLoc = normalize(vLoc + lightLoc);',
    '      vec2 ug = planeUV(0.0, oLoc, dLoc, cw, ch);',
    '      float tiltShift = 0.016 * u_yaw + 0.012 * u_pitch;',
    '      vec3 fgAccCol = vec3(0.0);',
    '      float fgAccA = 0.0;',
    '      for (int fi = 0; fi < 2; fi++) {',
    '        float zf = (fi == 0 ? 0.006 : 0.012) * cw;',
    '        vec2 uf = planeUV(zf, oLoc, dLoc, cw, ch);',
    '        float inFg = step(0.0, uf.x) * step(uf.x, 1.0) * step(0.0, uf.y) * step(uf.y, 1.0);',
    '        vec2 ufc = clamp(uf, 0.0, 1.0);',
    '        vec4 fgS = texture2D(u_fg, ufc);',
    '        float fa = fgS.a * inFg;',
    '        if (fa > 0.005) {',
    '          vec3 fBev = texture2D(u_spec, ufc).rgb;',
    '          if (fi == 1) fa *= smoothstep(0.18, 0.45, fBev.r);',
    '          vec2 fNxy = fBev.gb * 2.0 - 1.0;',
    '          vec3 fn = normalize(vec3(fNxy, sqrt(max(0.08, 1.0 - dot(fNxy, fNxy)))));',
    '          float fNdotL = clamp(dot(fn, lightLoc), 0.0, 1.0);',
    '          float fNdotH = clamp(dot(fn, hLoc), 0.0, 1.0);',
    '          vec3 iridFg = spectral(uf.x * 0.8 + uf.y * 1.1 + 0.022 * u_yaw + 0.015 * u_pitch);',
    '          vec3 sheenTint = 0.62 * u_metalTint + 0.22 * u_edgeSpec + 0.16 * iridFg;',
    '          vec3 fCol = fgS.rgb * (0.76 + 0.24 * fNdotL) + sheenTint * 0.48 * pow(fNdotH, 16.0);',
    '          if (fi == 0) fCol *= 0.86;',
    '          fgAccCol = mix(fgAccCol, clamp(fCol, 0.0, 1.0), fa);',
    '          fgAccA = clamp(fgAccA + fa * (1.0 - fgAccA), 0.0, 1.0);',
    '        }',
    '      }',
    '      vec3 mLit = vec3(0.0);',
    '      float mA = 0.0;',
    '      float boM = 0.0;',
    '      float pullBreak = 0.0;',
    '      if (fgAccA < 0.99 || u_breakoutOn == 1 || pullLift > 0.03) {',
    '        float liveBreath = 0.004 * cw * sin(u_time * 1.4);',
    '        float zMidBase = mix(-0.022, -0.004, u_popAmt) * cw + 0.038 * pullLift * cw + liveBreath;',
    '        float zMidAmp = mix(0.036, 0.070, u_popAmt) * cw + 0.024 * pullLift * cw;',
    '        vec2 um = applyCharPullUV(ug);',
    '        bool hitFound = false;',
    '        if (abs(u_yaw) + abs(u_pitch) < 0.15) {',
    '          float inMid = step(0.0, um.x) * step(um.x, 1.0) * step(0.0, um.y) * step(um.y, 1.0);',
    '          hitFound = (texture2D(u_mid, clamp(um, 0.0, 1.0)).a * inMid) > 0.02;',
    '        } else {',
    '          float zStart = zMidBase + zMidAmp;',
    '          float zEnd = zMidBase;',
    '          float dzStep = (zEnd - zStart) / 10.0;',
    '          float zLo = zEnd;',
    '          float zHi = zStart;',
    '          for (int i = 0; i <= 10; i++) {',
    '            float zTest = zStart + float(i) * dzStep;',
    '            vec2 ut = applyCharPullUV(planeUV(zTest, oLoc, dLoc, cw, ch));',
    '            float inUV = step(0.0, ut.x) * step(ut.x, 1.0) * step(0.0, ut.y) * step(ut.y, 1.0);',
    '            vec2 utc = clamp(ut, 0.0, 1.0);',
    '            float zSurf = zMidBase + texture2D(u_map, utc).r * zMidAmp;',
    '            if (!hitFound && zTest <= zSurf && (texture2D(u_mid, utc).a * inUV) > 0.14) {',
    '              hitFound = true; zLo = zTest; zHi = zTest - dzStep;',
    '            }',
    '          }',
    '          if (hitFound) {',
    '            for (int b = 0; b < 3; b++) {',
    '              float zMidB = 0.5 * (zLo + zHi);',
    '              vec2 ut = applyCharPullUV(planeUV(zMidB, oLoc, dLoc, cw, ch));',
    '              float inUV = step(0.0, ut.x) * step(ut.x, 1.0) * step(0.0, ut.y) * step(ut.y, 1.0);',
    '              vec2 utc = clamp(ut, 0.0, 1.0);',
    '              float zSurf = zMidBase + texture2D(u_map, utc).r * zMidAmp;',
    '              if (zMidB <= zSurf && (texture2D(u_mid, utc).a * inUV) > 0.14) zLo = zMidB;',
    '              else zHi = zMidB;',
    '            }',
    '            um = applyCharPullUV(planeUV(0.5 * (zLo + zHi), oLoc, dLoc, cw, ch));',
    '          }',
    '        }',
    '        if (hitFound) {',
    '          float inMid = step(0.0, um.x) * step(um.x, 1.0) * step(0.0, um.y) * step(um.y, 1.0);',
    '          vec2 umc = clamp(um, 0.0, 1.0);',
    '          vec4 midTex = texture2D(u_mid, umc);',
    '          mA = midTex.a * inMid;',
    '          if (mA > 0.005) {',
    '            vec2 dEps = vec2(1.0 / 192.0, 1.0 / 256.0);',
    '            float dC = texture2D(u_map, umc).r;',
    '            float dX = texture2D(u_map, clamp(umc + vec2(dEps.x, 0.0), 0.0, 1.0)).r;',
    '            float dY = texture2D(u_map, clamp(umc + vec2(0.0, dEps.y), 0.0, 1.0)).r;',
    '            vec2 mNxy = clamp(vec2((dC - dX) * 4.5, (dC - dY) * 4.5), -0.84, 0.84);',
    '            vec3 mNorm = normalize(vec3(mNxy, sqrt(max(0.08, 1.0 - dot(mNxy, mNxy)))));',
    '            float mMetal = texture2D(u_spec, umc).a;',
    '            float halfLambert = clamp(0.5 * dot(mNorm, lightLoc) + 0.5, 0.0, 1.0);',
    '            float ndoth = clamp(dot(mNorm, hLoc), 0.0, 1.0);',
    '            float ndotv = clamp(dot(mNorm, vLoc), 0.0, 1.0);',
    '            float fresnel = pow(1.0 - ndotv, 3.2);',
    '            mLit = midTex.rgb * (0.90 + 0.16 * halfLambert) + u_metalTint * (pow(ndoth, 28.0) * mMetal * 0.78) + u_auraCol * (fresnel * (0.14 + 0.22 * pullLift));',
    '            if (u_breakoutOn == 1) boM = texture2D(u_map, umc).g;',
    '            pullBreak = smoothstep(0.84, 0.66, umc.y) * smoothstep(0.06, 0.42, pullLift);',
    '          }',
    '        }',
    '      }',
    '      vec3 bgWithSand = vec3(0.0);',
    '      if (fgAccA < 0.99 && mA < 0.985) {',
    '        vec2 ub = planeUV(-0.082 * cw, oLoc, dLoc, cw, ch);',
    '        vec2 ubOs = clamp(vec2(0.5) + (ub - 0.5) / 1.07, 0.0, 1.0);',
    '        vec3 bgCol = texture2D(u_bg, ubOs).rgb;',
    '        float rHoloMask = max(0.30, texture2D(u_map, ubOs).b);',
    '        vec3 bgLit = bgCol + evalStarburst(ubOs, tiltShift, ch / cw) * (rHoloMask * 0.52);',
    '        vec2 us1 = planeUV(-0.058 * cw, oLoc, dLoc, cw, ch);',
    '        vec2 us2 = planeUV(-0.036 * cw, oLoc, dLoc, cw, ch);',
    '        vec2 grav = vec2(0.028 * sin(radians(u_yaw)), 0.022 * sin(radians(u_pitch))) + u_charPull * 0.45;',
    '        float silk1 = pow(clamp(0.5 + 0.5 * sin((us1.x + grav.x) * 18.0 + us1.y * 9.0 + u_time) * cos((us1.y + grav.y) * 14.0 - us1.x * 7.0 - u_time), 0.0, 1.0), 3.2) * (0.4 + 0.6 * rHoloMask);',
    '        float silk2 = pow(clamp(0.5 + 0.5 * sin((us2.x - grav.x * 1.3) * 24.0 - us2.y * 13.0 - 2.0 * u_time) * cos((us2.y + grav.y * 1.2) * 19.0 + us2.x * 11.0 + u_time), 0.0, 1.0), 3.6) * (0.35 + 0.65 * rHoloMask);',
    '        vec3 seq = evalQuicksandSequins(us1, vec2(14.0, 18.0), lightDir, halfCam, u_time, u_charPull * 0.35) * 0.85;',
    '        bgWithSand = bgLit + silk1 * u_sandCol1 * 0.24 + silk2 * u_sandCol2 * 0.22 + seq;',
    '        vec2 shBase = applyCharPullUV(us1) + lightLoc.xy * (0.042 + 0.036 * pullLift) * vec2(1.0, cw / ch);',
    '        float inSh = step(0.0, shBase.x) * step(shBase.x, 1.0) * step(0.0, shBase.y) * step(shBase.y, 1.0);',
    '        bgWithSand *= (1.0 - 0.44 * texture2D(u_map, clamp(shBase, 0.0, 1.0)).a * inSh);',
    '      }',
    '      cardCol = mix(bgWithSand, clamp(mLit, 0.0, 1.0), mA);',
    '      cardCol = mix(cardCol, fgAccCol, fgAccA);',
    '      float effBo = max(boM, pullBreak);',
    '      if (u_breakoutOn == 1 || pullLift > 0.03) {',
    '        vec2 ubo = clamp(applyCharPullUV(ug) + lightLoc.xy * (0.014 + 0.018 * pullLift), 0.0, 1.0);',
    '        float boSh = texture2D(u_map, ubo).a * max(texture2D(u_map, ubo).g, smoothstep(0.06, 0.45, pullLift));',
    '        cardCol *= 1.0 - 0.38 * boSh * fgAccA * (1.0 - mA * effBo);',
    '        cardCol = mix(cardCol, clamp(mLit, 0.0, 1.0), mA * effBo);',
    '      }',
    '      vec2 ugC = clamp(ug, 0.0, 1.0);',
    '      vec2 fCenC = 0.5 * (u_faceLock.xy + u_faceLock.zw);',
    '      vec2 fRadC = max(0.5 * (u_faceLock.zw - u_faceLock.xy), vec2(0.08));',
    '      float faceProtect = smoothstep(0.66, 1.38, length((ugC - fCenC) / fRadC));',
    '      float sweepU = 0.62 + 0.78 * sin(u_time);',
    '      float bandD = (ug.x * 0.72 + ug.y * 0.52) - sweepU;',
    '      float broadSweep = 0.28 + 0.72 * exp(-(bandD * bandD) / 0.14);',
    '      cardCol += evalStarburst(ugC, tiltShift, ch / cw) * (0.28 * faceProtect * broadSweep) * (1.0 - 0.52 * cardCol);',
    '      float glassBand = exp(-(bandD * bandD) / 0.0085) * 0.11 + exp(-(bandD * bandD) / 0.0009) * 0.13;',
    '      float bevelRim = smoothstep(-4.5, -0.5, sd0) * (0.09 + 0.20 * max(0.0, sin(u_time) * (ug.x - 0.5) * 2.0 + 0.5));',
    '      cardCol = clamp(cardCol + vec3(0.92, 0.96, 1.0) * (glassBand + bevelRim) * (1.0 - 0.72 * cardCol), 0.0, 1.0);',
    '    }',
    '    float totalCardA = clamp(frontMask + edgeAlpha * (1.0 - frontMask), 0.0, 1.0);',
    '    vec3 totalCardCol = mix(edgeCol, cardCol, frontMask);',
    '    if (totalCardA > 0.005) {',
    '      float sweepU = 0.62 + 0.78 * sin(u_time);',
    '      for (int i = 0; i < 15; i++) {',
    '        if (i >= u_glintCount) break;',
    '        vec4 g = u_glints[i];',
    '        float zg = g.w < 0.0 ? -0.082 * cw : (g.w > 0.5 ? 0.012 * cw : 0.016 * cw);',
    '        float compG = (u_dCam - zg) / u_dCam;',
    '        vec3 gCam = u_R * vec3((g.x - 0.5) * cw * compG, (g.y - 0.5) * ch * compG, zg);',
    '        vec2 gPx = vec2(gCam.x, gCam.y + u_hoverY) * (u_dCam / (u_dCam - gCam.z));',
    '        float arm = g.z * cw;',
    '        vec2 d = pxBase - gPx;',
    '        if (abs(d.x) < arm * 1.4 && abs(d.y) < arm * 1.4) {',
    '          float distBand = abs((g.x * 0.72 + g.y * 0.52) - sweepU);',
    '          float sweepTrig = exp(-(distBand * distBand) / 0.018);',
    '          float twinkle = 0.25 + 0.75 * (0.5 + 0.5 * sin(2.0 * u_time + abs(g.w) * 6.283));',
    '          float inten = min(0.92, 0.20 * twinkle + 0.68 * sweepTrig);',
    '          float curArm = arm * (0.65 + 0.55 * sweepTrig);',
    '          float sig = max(1.1, curArm * 0.045);',
    '          float ah = exp(-(d.y * d.y) / (2.0 * sig * sig)) * exp(-abs(d.x) / (curArm * 0.36));',
    '          float av = exp(-(d.x * d.x) / (2.0 * sig * sig)) * exp(-abs(d.y) / (curArm * 0.36));',
    '          float core = exp(-dot(d, d) / (2.0 * pow(curArm * 0.14, 2.0)));',
    '          vec3 tint = g.w < 0.0 ? vec3(0.82, 0.95, 1.0) : vec3(1.0, 0.96, 0.86);',
    '          totalCardCol += clamp((ah + av + core * 1.1) * inten, 0.0, 0.92) * tint * totalCardA;',
    '        }',
    '      }',
    '      canvasCol = mix(canvasCol, clamp(totalCardCol, 0.0, 1.0), totalCardA * u_fade);',
    '      if (u_propEnabled == 1) {',
    '        float fLife = (cyc - 0.43) / 0.22;',
    '        if (fLife > 0.0 && fLife < 1.0) {',
    '          float zf = 0.018 * cw;',
    '          float compF = (u_dCam - zf) / u_dCam;',
    '          vec3 fCam = u_R * vec3((u_propTip.x - 0.5) * cw * compF, (u_propTip.y - 0.5) * ch * compF, zf);',
    '          vec2 fPx = vec2(fCam.x, fCam.y + u_hoverY) * (u_dCam / (u_dCam - fCam.z));',
    '          vec2 df = pxBase - fPx;',
    '          float distF = length(df);',
    '          if (distF < 0.16 * cw) {',
    '            float fadeIn = smoothstep(0.0, 0.10, fLife);',
    '            float ringStr = fadeIn * pow(1.0 - fLife, 1.75) * u_propGain;',
    '            float curR = (0.014 + 0.105 * pow(fLife, 0.58)) * cw;',
    '            float ringW = max(1.1, cw * 0.0018);',
    '            float ring = exp(-pow((distF - curR) / ringW, 2.0)) * ringStr * 0.62;',
    '            float cArm = (0.052 + 0.075 * (1.0 - fLife)) * cw;',
    '            float cSig = max(0.85, cArm * 0.022);',
    '            float needleH = exp(-(df.y * df.y) / (2.0 * cSig * cSig)) * exp(-abs(df.x) / (cArm * 0.44));',
    '            float needleV = exp(-(df.x * df.x) / (2.0 * cSig * cSig)) * exp(-abs(df.y) / (cArm * 0.44));',
    '            vec3 flareTint = mix(u_propTint, vec3(1.0, 0.99, 0.96), 0.55);',
    '            canvasCol += (ring * u_propTint + clamp(needleH + needleV, 0.0, 0.92) * flareTint * fadeIn * pow(1.0 - fLife, 2.05) * u_propGain * 0.94) * u_fade;',
    '          }',
    '        }',
    '      }',
    '    }',
    '    if (frontMask < 0.995 && pullLift > 0.03) {',
    '      vec2 uOut = applyCharPullUV(planeUV((0.028 + 0.038 * pullLift) * cw, oLoc, dLoc, cw, ch));',
    '      if (uOut.x > 0.004 && uOut.x < 0.996 && uOut.y > 0.004 && uOut.y < 0.84) {',
    '        vec4 outTex = texture2D(u_mid, uOut);',
    '        float outMask = outTex.a * smoothstep(0.84, 0.68, uOut.y) * smoothstep(0.03, 0.24, pullLift);',
    '        if (outMask > 0.01) {',
    '          canvasCol = mix(canvasCol, clamp(outTex.rgb * 1.04, 0.0, 1.0), outMask * (1.0 - frontMask) * u_fade);',
    '        }',
    '      }',
    '    }',
    '  }',
    '  float dither = (hash12(gl_FragCoord.xy) - 0.5) * (1.2 / 255.0);',
    '  gl_FragColor = vec4(clamp(canvasCol + dither, 0.0, 1.0), 1.0);',
    '}',
  ].join('\n');

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('SAR shader compile error: ' + err);
    }
    return sh;
  }

  function makeRotMats(matR, matRT, yawDeg, pitchDeg, rollDeg) {
    const rad = Math.PI / 180;
    const ry = yawDeg * rad;
    const rx = pitchDeg * rad;
    const rz = rollDeg * rad;
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    const r00 = cz * cy - sz * sx * sy, r01 = -sz * cx, r02 = cz * sy + sz * sx * cy;
    const r10 = sz * cy + cz * sx * sy, r11 = cz * cx, r12 = sz * sy - cz * sx * cy;
    const r20 = -cx * sy, r21 = sx, r22 = cx * cy;
    matR[0] = r00; matR[1] = r10; matR[2] = r20;
    matR[3] = r01; matR[4] = r11; matR[5] = r21;
    matR[6] = r02; matR[7] = r12; matR[8] = r22;
    matRT[0] = r00; matRT[1] = r01; matRT[2] = r02;
    matRT[3] = r10; matRT[4] = r11; matRT[5] = r12;
    matRT[6] = r20; matRT[7] = r21; matRT[8] = r22;
  }

  function createPlaceholderTex(gl, rgba) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    return tex;
  }

  async function mountSarInspectorFront(container, card) {
    const host = el('div', {
      className: 'ht-sar-webgl-host',
      id: 'htSarWebglHost',
      'data-textures-ready': '0',
      'data-render-mode': 'pending',
    });
    container.appendChild(host);

    const cfg = await ensureSarConfig();
    if (!state.inspectorOpen || !container.isConnected) return;

    const canvas = el('canvas', { className: 'ht-sar-webgl-canvas' });
    let gl = null;
    try {
      const opts = { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch {}

    if (!gl) {
      mountSarCssFallback(host, card);
      return;
    }

    let vs = null, fs = null, prog = null, vbo = null;
    try {
      vs = compileShader(gl, gl.VERTEX_SHADER, SAR_VS_SRC);
      fs = compileShader(gl, gl.FRAGMENT_SHADER, SAR_FS_SRC);
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog));
      }
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    } catch {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (prog) gl.deleteProgram(prog);
      if (vbo) gl.deleteBuffer(vbo);
      mountSarCssFallback(host, card);
      return;
    }

    host.dataset.renderMode = 'webgl1-4layer';
    host.appendChild(canvas);
    gl.useProgram(prog);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uNames = [
      'u_res', 'u_cardSize', 'u_dCam', 'u_time', 'u_yaw', 'u_pitch', 'u_hoverY', 'u_fade',
      'u_popAmt', 'u_popPull', 'u_charPull', 'u_cardScale', 'u_breakoutOn',
      'u_studioCol', 'u_astroCenter', 'u_R', 'u_RT', 'u_glintCount',
      'u_edgeBase', 'u_edgeSpec', 'u_metalTint', 'u_auraCol',
      'u_sandCol1', 'u_sandCol2', 'u_seqCol0', 'u_seqCol1', 'u_seqCol2', 'u_seqCol3',
      'u_propEnabled', 'u_propTip', 'u_propTint', 'u_propGain', 'u_faceLock',
      'u_bg', 'u_mid', 'u_fg', 'u_map', 'u_spec',
    ];
    const loc = {};
    for (const u of uNames) loc[u] = gl.getUniformLocation(prog, u);
    loc.u_glints = gl.getUniformLocation(prog, 'u_glints[0]') || gl.getUniformLocation(prog, 'u_glints');

    const sh = cfg.shader || {};
    const seqs = sh.sequins || [[1.0, 0.86, 0.45], [0.62, 0.94, 1.0], [0.86, 0.92, 1.0], [0.78, 0.68, 1.0]];
    const studioCol = sh.studioCol || [0.0275, 0.0275, 0.0627];
    const astroCenter = sh.astroCenter || [0.2725, 0.2394];
    const faceBox = cfg.face_box || sh.faceBox || [0.353, 0.3208, 0.7293, 0.5089];
    const edgeBase = sh.edgeBase || [0.52, 0.43, 0.28];
    const edgeSpec = sh.edgeSpec || [1.0, 0.92, 0.72];
    const metalTint = sh.metalTint || [1.0, 0.89, 0.62];
    const auraCol = sh.aura || [0.24, 0.55, 0.95];
    const sand1 = sh.sand1 || [1.0, 0.85, 0.48];
    const sand2 = sh.sand2 || [0.55, 0.90, 1.0];
    const propCfg = sh.prop || { enabled: true, tip: [0.7712, 0.5978], tint: [1.0, 0.92, 0.68], gain: 0.92 };
    const glintsList = sh.glints || [];
    const glintsArr = new Float32Array(60);
    const glintCount = Math.min(15, glintsList.length);
    for (let gi = 0; gi < glintCount; gi++) {
      const g = glintsList[gi];
      glintsArr[gi * 4] = Number(g[0]) || 0.5;
      glintsArr[gi * 4 + 1] = Number(g[1]) || 0.5;
      glintsArr[gi * 4 + 2] = Number(g[2]) || 0.03;
      glintsArr[gi * 4 + 3] = Number(g[3]) || 0.0;
    }

    gl.uniform1i(loc.u_breakoutOn, cfg.breakout?.enabled !== false ? 1 : 0);
    gl.uniform3f(loc.u_studioCol, studioCol[0], studioCol[1], studioCol[2]);
    gl.uniform2f(loc.u_astroCenter, astroCenter[0], astroCenter[1]);
    gl.uniform3f(loc.u_edgeBase, edgeBase[0], edgeBase[1], edgeBase[2]);
    gl.uniform3f(loc.u_edgeSpec, edgeSpec[0], edgeSpec[1], edgeSpec[2]);
    gl.uniform3f(loc.u_metalTint, metalTint[0], metalTint[1], metalTint[2]);
    gl.uniform3f(loc.u_auraCol, auraCol[0], auraCol[1], auraCol[2]);
    gl.uniform3f(loc.u_sandCol1, sand1[0], sand1[1], sand1[2]);
    gl.uniform3f(loc.u_sandCol2, sand2[0], sand2[1], sand2[2]);
    gl.uniform3f(loc.u_seqCol0, seqs[0][0], seqs[0][1], seqs[0][2]);
    gl.uniform3f(loc.u_seqCol1, seqs[1][0], seqs[1][1], seqs[1][2]);
    gl.uniform3f(loc.u_seqCol2, seqs[2][0], seqs[2][1], seqs[2][2]);
    gl.uniform3f(loc.u_seqCol3, seqs[3][0], seqs[3][1], seqs[3][2]);
    gl.uniform1i(loc.u_propEnabled, propCfg.enabled ? 1 : 0);
    gl.uniform2f(loc.u_propTip, propCfg.tip?.[0] || 0.7712, propCfg.tip?.[1] || 0.5978);
    gl.uniform3f(loc.u_propTint, propCfg.tint?.[0] || 1, propCfg.tint?.[1] || 0.92, propCfg.tint?.[2] || 0.68);
    gl.uniform1f(loc.u_propGain, Number(propCfg.gain) || 0.92);
    gl.uniform4f(loc.u_faceLock, faceBox[0], faceBox[1], faceBox[2], faceBox[3]);
    gl.uniform1i(loc.u_glintCount, glintCount);
    if (loc.u_glints) gl.uniform4fv(loc.u_glints, glintsArr);
    gl.uniform1i(loc.u_bg, 0);
    gl.uniform1i(loc.u_mid, 1);
    gl.uniform1i(loc.u_fg, 2);
    gl.uniform1i(loc.u_map, 3);
    gl.uniform1i(loc.u_spec, 4);

    const texSlots = [
      { unit: 0, url: card.assets.bg, tex: createPlaceholderTex(gl, [0, 0, 0, 255]) },
      { unit: 1, url: card.assets.mid, tex: createPlaceholderTex(gl, [0, 0, 0, 0]) },
      { unit: 2, url: card.assets.fg, tex: createPlaceholderTex(gl, [0, 0, 0, 0]) },
      { unit: 3, url: card.assets.map, tex: createPlaceholderTex(gl, [128, 0, 128, 0]) },
      { unit: 4, url: card.assets.spec, tex: createPlaceholderTex(gl, [128, 128, 128, 0]) },
    ];

    let destroyed = false;
    let loadedCount = 0;
    let fadeVal = 0;
    let popProgress = 0;

    for (const slot of texSlots) {
      const img = new Image();
      img.onload = () => {
        if (destroyed) return;
        gl.activeTexture(gl.TEXTURE0 + slot.unit);
        gl.bindTexture(gl.TEXTURE_2D, slot.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        loadedCount++;
        if (loadedCount >= texSlots.length) {
          host.dataset.texturesReady = '1';
        }
      };
      img.onerror = () => {
        if (destroyed) return;
        loadedCount++;
        if (loadedCount >= texSlots.length) {
          host.dataset.texturesReady = '1';
        }
      };
      img.src = slot.url;
    }

    function resize() {
      if (destroyed) return;
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      let w = Math.max(240, Math.round((rect.width || 360) * dpr));
      let h = Math.max(300, Math.round((rect.height || 480) * dpr));
      const maxDim = 1400;
      if (w > maxDim || h > maxDim) {
        const s = maxDim / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    resize();

    const matR = new Float32Array(9);
    const matRT = new Float32Array(9);
    let curYaw = 0, vYaw = 0, targetYaw = 0;
    let curPitch = 0, vPitch = 0, targetPitch = 0;
    let curPull = 0, vPull = 0, targetPull = 0;
    let curPullX = 0, vPullX = 0, targetPullX = 0;
    let curPullY = 0, vPullY = 0, targetPullY = 0;
    let curScale = 1, vScale = 0, targetScale = 1;
    let timeAcc = 0;
    let dragging = false;
    let lastTouchTs = 0;
    let rafId = 0;
    let lastTs = performance.now();

    function onPointerDown(e) {
      dragging = true;
      lastTouchTs = Date.now();
      targetPull = 0.92;
      targetScale = 1.04;
      try { host.setPointerCapture(e.pointerId); } catch {}
      onPointerMove(e);
    }

    function onPointerMove(e) {
      if (!dragging && e.pointerType === 'touch') return;
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      targetYaw = nx * 28;
      targetPitch = -ny * 20;
      lastTouchTs = Date.now();
      if (dragging) {
        const mag = Math.min(1.2, Math.hypot(nx, ny));
        targetPull = Math.min(1.18, 0.90 + mag * 0.26);
        targetPullX = nx * 0.068;
        targetPullY = ny * 0.052;
        targetScale = 1.045;
      } else {
        targetPull = 0.24 * Math.hypot(nx, ny);
        targetPullX = nx * 0.022;
        targetPullY = ny * 0.016;
        targetScale = 1.015;
      }
    }

    function onPointerUp() {
      dragging = false;
      targetPull = 0;
      targetPullX = 0;
      targetPullY = 0;
      targetScale = 1.0;
      targetYaw = 0;
      targetPitch = 0;
    }

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);
    host.addEventListener('pointerleave', onPointerUp);
    window.addEventListener('resize', resize);

    function renderFrame(now) {
      if (destroyed) return;
      const dt = Math.min(0.038, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      timeAcc += dt * 1.15;

      let popAmt = 1.0;
      if (loadedCount >= texSlots.length) {
        if (fadeVal < 1) fadeVal = Math.min(1, fadeVal + dt * 5.2);
        if (popProgress < 1) popProgress = Math.min(1, popProgress + dt * 1.45);
        if (popProgress < 1) {
          const tP = popProgress;
          popAmt = 1.0 - Math.exp(-5.8 * tP) * (Math.cos(8.5 * tP) + 0.12 * Math.sin(8.5 * tP));
        }
      }

      const idlePose = !dragging && (Date.now() - lastTouchTs > 1800);
      const goalYaw = idlePose ? (13.5 * Math.sin(timeAcc * 0.92)) : targetYaw;
      const goalPitch = idlePose ? (7.5 * Math.cos(timeAcc * 0.72)) : targetPitch;

      const kAng = 195, cAng = 17;
      vYaw += ((goalYaw - curYaw) * kAng - vYaw * cAng) * dt;
      vPitch += ((goalPitch - curPitch) * kAng - vPitch * cAng) * dt;
      curYaw += vYaw * dt;
      curPitch += vPitch * dt;

      const kPull = 225, cPull = 16;
      vPull += ((targetPull - curPull) * kPull - vPull * cPull) * dt;
      vPullX += ((targetPullX - curPullX) * kPull - vPullX * cPull) * dt;
      vPullY += ((targetPullY - curPullY) * kPull - vPullY * cPull) * dt;
      curPull += vPull * dt;
      curPullX += vPullX * dt;
      curPullY += vPullY * dt;

      vScale += ((targetScale - curScale) * 210 - vScale * 18) * dt;
      curScale += vScale * dt;

      const w = canvas.width;
      const h = canvas.height;
      const cw = Math.min(w * 0.76, h * 0.86 * 0.75);
      const ch = cw * (4.0 / 3.0);
      const dCam = 3.8 * cw;
      const yawNorm = Math.max(-1, Math.min(1, curYaw / 24.0));
      const roll = 1.6 * yawNorm;
      const hoverY = -0.011 * h * yawNorm;
      makeRotMats(matR, matRT, curYaw, curPitch, roll);

      for (const slot of texSlots) {
        gl.activeTexture(gl.TEXTURE0 + slot.unit);
        gl.bindTexture(gl.TEXTURE_2D, slot.tex);
      }

      gl.uniform2f(loc.u_res, w, h);
      gl.uniform2f(loc.u_cardSize, cw, ch);
      gl.uniform1f(loc.u_dCam, dCam);
      gl.uniform1f(loc.u_time, timeAcc);
      gl.uniform1f(loc.u_yaw, curYaw);
      gl.uniform1f(loc.u_pitch, curPitch);
      gl.uniform1f(loc.u_hoverY, hoverY);
      gl.uniform1f(loc.u_fade, fadeVal);
      gl.uniform1f(loc.u_popAmt, popAmt);
      gl.uniform1f(loc.u_popPull, curPull);
      gl.uniform2f(loc.u_charPull, curPullX, curPullY);
      gl.uniform1f(loc.u_cardScale, curScale);
      gl.uniformMatrix3fv(loc.u_R, false, matR);
      gl.uniformMatrix3fv(loc.u_RT, false, matRT);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(renderFrame);
    }

    rafId = requestAnimationFrame(renderFrame);

    activeInspectCleanup = () => {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      host.removeEventListener('pointerleave', onPointerUp);
      window.removeEventListener('resize', resize);
      try {
        for (const slot of texSlots) gl.deleteTexture(slot.tex);
        if (vbo) gl.deleteBuffer(vbo);
        if (prog) gl.deleteProgram(prog);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
    };
  }

  function mountSarCssFallback(host, card) {
    host.dataset.renderMode = 'css-4layer-fallback';
    const wrap = el('div', { className: 'ht-sar-fallback-4layer' });
    const bgImg = el('img', { className: 'ht-sar-fallback-bg', src: card.assets.bg, alt: '' });
    const fgImg = el('img', { className: 'ht-sar-fallback-fg', src: card.assets.fg, alt: '' });
    const midImg = el('img', { className: 'ht-sar-fallback-mid', src: card.assets.mid, alt: card.title });
    let loaded = 0;
    for (const im of [bgImg, fgImg, midImg]) {
      const done = () => {
        loaded++;
        if (loaded >= 3) host.dataset.texturesReady = '1';
      };
      if (im.complete) done();
      else {
        im.addEventListener('load', done, { once: true });
        im.addEventListener('error', done, { once: true });
      }
    }
    wrap.append(bgImg, fgImg, midImg);
    host.appendChild(wrap);
  }

  function openShowcase(initialTab) {
    if (TAPTAP_MODE || OWNER_ROOM) return;
    mountShowcaseModal();
    if (initialTab) state.activeTab = initialTab;
    state.showcaseOpen = true;
    showcaseBackdrop.classList.add('open');
    syncBodyModalFlag();
    renderShowcase();
    refreshAll();
  }

  function closeShowcase() {
    state.showcaseOpen = false;
    showcaseBackdrop?.classList.remove('open');
    syncBodyModalFlag();
  }

  function closeInspector() {
    state.inspectorOpen = false;
    state.inspectSession = null;
    inspectorBackdrop?.classList.remove('open');
    if (activeInspectCleanup) {
      activeInspectCleanup();
      activeInspectCleanup = null;
    }
    if (inspectorModal) inspectorModal.innerHTML = '';
    syncBodyModalFlag();
  }

  function bindEntryButton() {
    const btn = document.getElementById('btnHoloTrophy');
    if (!btn) return;
    if (TAPTAP_MODE || OWNER_ROOM) {
      btn.classList.add('ht-hidden');
      return;
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openShowcase();
    });
  }

  function boot() {
    bindEntryButton();
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      if (state.inspectorOpen) {
        closeInspector();
        e.stopImmediatePropagation();
      } else if (state.showcaseOpen) {
        closeShowcase();
        e.stopImmediatePropagation();
      }
    }, true);

    if (!TAPTAP_MODE && !OWNER_ROOM) {
      refreshMineOnly().catch(() => {});
    }
  }

  window.__HOLO_TROPHY = {
    openShowcase,
    closeShowcase,
    openInspector,
    closeInspector,
    refreshAll,
    refreshMineOnly,
    getState: () => state,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
