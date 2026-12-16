(function () {
  'use strict';

  const LS_AUTH_KEY = 'dfy-demo-island-auth';
  const LS_MAYOR_KEY = 'dfy-demo-island-mayor';

  const PLAZA_PIN_POS = { x: 50.0, y: 58.2 };
  const VILLAGE_HALL_PIN_POS = { x: 65.5, y: 31.5 };
  const POST_OFFICE_POS = { x: 78.6, y: 54.8 };

  const MOOD_LIST = [
    { id: 'day', label: '☀️ 海盐晴昼' },
    { id: 'warm', label: '🕯️ 奶油夕阳' },
    { id: 'night', label: '🌙 海边星夜' },
    { id: 'soft', label: '☁️ 柔光阴天' },
  ];

  const PAPER_THEMES = [
    { id: 'seasalt', label: '🩵 海盐蓝信纸' },
    { id: 'peach', label: '🩷 珊瑚粉手账' },
    { id: 'mint', label: '💚 薄荷气泡信' },
    { id: 'star', label: '💜 星空许愿笺' },
  ];

  const SLOT_OPTIONS = [
    { id: 'sofa_spot', label: '圆窝旁 (sofa_spot)' },
    { id: 'desk_spot', label: '书桌旁 (desk_spot)' },
    { id: 'rug_spot', label: '地毯边 (rug_spot)' },
    { id: 'window_spot', label: '窗边看海 (window_spot)' },
  ];

  const appState = {
    mode: 'panorama',
    currentHouseId: null,
    currentHouseData: null,
    overview: {
      totalHouses: 1,
      maxHouseNum: 1,
      pioneerLimit: 100,
      pioneerRemaining: 99,
      forceModeration: false,
      houses: [],
    },
    filter: 'all',
    rosterSearch: '',
    auth: loadAuth(),
    mayorKey: loadMayorKey(),
    meInfo: null,
    activeModal: null,
    pendingWishRefs: [],
    pendingPhotoSlots: [null, null, null, null],
    pendingStandeeDataUrl: null,
    pendingStandeeRemoveFlag: false,
    pendingPropGlb: null,
    pendingMayorGlb: null,
    activeCardHouseId: null,
    activeMailTabHouseId: '001',
    selectedPaper: 'seasalt',
    stage3dActive: false,
    lightingMode: 'day',
    staticMode: false,
  };

  function loadAuth() {
    try {
      const raw = localStorage.getItem(LS_AUTH_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && obj.houseId && obj.token) return obj;
    } catch {}
    return null;
  }

  function saveAuth(auth) {
    appState.auth = auth;
    try {
      if (auth) localStorage.setItem(LS_AUTH_KEY, JSON.stringify(auth));
      else localStorage.removeItem(LS_AUTH_KEY);
    } catch {}
  }

  function loadMayorKey() {
    try {
      return localStorage.getItem(LS_MAYOR_KEY) || '';
    } catch {
      return '';
    }
  }

  function saveMayorKey(k) {
    appState.mayorKey = String(k || '').trim();
    try {
      if (appState.mayorKey) localStorage.setItem(LS_MAYOR_KEY, appState.mayorKey);
      else localStorage.removeItem(LS_MAYOR_KEY);
    } catch {}
  }

  function h(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') el.className = v;
      else if (k === 'textContent') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = Boolean(v);
      else el.setAttribute(k, String(v));
    }
    const list = Array.isArray(children) ? children : [children];
    for (const c of list) {
      if (c === undefined || c === null || c === false) continue;
      if (typeof c === 'string' || typeof c === 'number') {
        el.appendChild(document.createTextNode(String(c)));
      } else {
        el.appendChild(c);
      }
    }
    return el;
  }

  function showToast(msg, ms = 2400) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hide');
    t.style.zIndex = '95';
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      t.classList.add('hide');
    }, ms);
  }

  function normalizeHouseId(raw) {
    const s = String(raw || '').trim().replace(/^#/, '');
    if (!/^\d{1,4}$/.test(s)) return null;
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 9999) return null;
    return n < 1000 ? String(n).padStart(3, '0') : String(n);
  }

  function validateSocialUrlClient(raw, platform) {
    const str = String(raw || '').trim();
    if (!str) return { ok: true, url: '' };
    let candidate = str;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      candidate = 'https://' + candidate;
    }
    let u;
    try {
      u = new URL(candidate);
    } catch {
      return { ok: false, error: '主页链接格式不正确，请输入合法网址' };
    }
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:') {
      return { ok: false, error: '安全拦截：仅支持 https 协议主页链接' };
    }
    const host = u.hostname.toLowerCase();
    const isDouyin = host === 'douyin.com' || host.endsWith('.douyin.com');
    const isBili = host === 'bilibili.com' || host.endsWith('.bilibili.com') || host === 'b23.tv';
    if (platform === 'douyin' && !isDouyin) {
      return { ok: false, error: '白名单拦截：抖音仅允许 douyin.com 或 *.douyin.com 域名' };
    }
    if (platform === 'bilibili' && !isBili) {
      return { ok: false, error: '白名单拦截：B站仅允许 bilibili.com / *.bilibili.com / b23.tv' };
    }
    if (!isDouyin && !isBili) {
      return { ok: false, error: '安全白名单仅放行抖音或 B站链接' };
    }
    return { ok: true, url: u.toString() };
  }

  function safeExternalHref(rawUrl, platform) {
    const res = validateSocialUrlClient(rawUrl, platform);
    return res.ok && res.url ? res.url : null;
  }

  async function apiFetch(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (appState.auth?.token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${appState.auth.token}`;
    }
    if (appState.mayorKey && url.includes('/mayor/')) {
      headers['X-Mayor-Key'] = appState.mayorKey;
    }
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, Object.assign({}, options, { headers }));
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: res.ok && data?.ok !== false, status: res.status, data };
  }

  // Client image compression (Canvas -> WebP <= maxBytes) + flood-fill white background removal
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('图片读取失败，请确认格式为 PNG/JPG/WebP'));
      };
      img.src = url;
    });
  }

  function removeWhiteBackgroundCanvas(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const w = canvas.width;
    const h0 = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h0);
    const d = imgData.data;
    const visited = new Uint8Array(w * h0);
    const queue = new Int32Array(w * h0);
    let qh = 0;
    let qt = 0;

    function isNearWhite(idx) {
      const p = idx * 4;
      const r = d[p], g = d[p + 1], b = d[p + 2], a = d[p + 3];
      if (a < 16) return true;
      return r >= 232 && g >= 232 && b >= 232 && Math.max(r, g, b) - Math.min(r, g, b) <= 24;
    }

    function push(idx) {
      if (idx < 0 || idx >= w * h0 || visited[idx]) return;
      if (!isNearWhite(idx)) return;
      visited[idx] = 1;
      queue[qt++] = idx;
    }

    for (let x = 0; x < w; x++) {
      push(x);
      push((h0 - 1) * w + x);
    }
    for (let y = 1; y < h0 - 1; y++) {
      push(y * w);
      push(y * w + (w - 1));
    }

    while (qh < qt) {
      const cur = queue[qh++];
      const p = cur * 4;
      d[p + 3] = 0;
      const cx = cur % w;
      const cy = (cur / w) | 0;
      if (cx > 0) push(cur - 1);
      if (cx + 1 < w) push(cur + 1);
      if (cy > 0) push(cur - w);
      if (cy + 1 < h0) push(cur + w);
    }

    // Soften 1px fringe around removed white background
    for (let y = 1; y < h0 - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (visited[idx]) continue;
        const p = idx * 4;
        if (d[p + 3] === 0) continue;
        const touchesBg = visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w];
        if (touchesBg && (d[p] + d[p + 1] + d[p + 2]) > 640) {
          d[p + 3] = Math.round(d[p + 3] * 0.45);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  async function compressImageToWebP(file, { maxSide = 1024, maxBytes = 290 * 1024, removeWhiteBg = false } = {}) {
    const img = await loadImageFromFile(file);
    let scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    let quality = 0.88;
    for (let attempt = 0; attempt < 6; attempt++) {
      const w = Math.max(32, Math.round(img.width * scale));
      const h0 = Math.max(32, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h0;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h0);
      ctx.drawImage(img, 0, 0, w, h0);
      if (removeWhiteBg) removeWhiteBackgroundCanvas(canvas);
      const dataUrl = canvas.toDataURL('image/webp', quality);
      const approxBytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
      if (approxBytes <= maxBytes || attempt === 5) {
        return { dataUrl, bytes: approxBytes, width: w, height: h0 };
      }
      quality = Math.max(0.45, quality - 0.12);
      if (attempt >= 2) scale *= 0.82;
    }
    throw new Error('图片压缩失败');
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.readAsDataURL(file);
    });
  }

  const DEFAULT_THUMB_URL = './assets/stickers/thumbs/cute_02.webp';

  function isDefaultThumb(url) {
    const s = String(url || '');
    return !s || s.includes('/assets/stickers/thumbs/');
  }

  // ==================== 2.5D 3-Layer Parallax & Mobile Drag Roam ====================

  const parallax = {
    vw: window.innerWidth,
    vh: window.innerHeight,
    isPanMode: false,
    stageW: 1600,
    stageH: 900,
    maxPan: 0,
    curNx: 0,
    curNy: 0,
    targetNx: 0,
    targetNy: 0,
    curPan: 0,
    targetPan: 0,
    panReserve: 28,
    rafId: 0,
    dragging: false,
    dragStartX: 0,
    dragStartPan: 0,
    dragTravel: 0,
    suppressPinClickUntil: 0,
  };

  function layoutParallaxStage(resetPanCenter = false) {
    const vp = document.getElementById('islParallaxViewport');
    const stage = document.getElementById('islandParallaxStage');
    if (!vp || !stage) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    parallax.vw = vw;
    parallax.vh = vh;
    const aspect = vw / Math.max(1, vh);
    const prevMode = parallax.isPanMode;
    parallax.isPanMode = vw <= 760 || aspect < 1.15;

    if (!parallax.isPanMode) {
      const stageW = Math.max(vw, vh * (16 / 9));
      const stageH = stageW * (9 / 16);
      parallax.stageW = stageW;
      parallax.stageH = stageH;
      parallax.maxPan = 0;
      vp.style.width = `${stageW.toFixed(1)}px`;
      vp.style.height = `${stageH.toFixed(1)}px`;
      vp.style.left = '50%';
      vp.style.top = '50%';
      vp.style.transform = 'translate(-50%, -50%) scale(1.09)';
    } else {
      const stageH = vh * 1.07;
      const stageW = stageH * (16 / 9);
      const maxPan = Math.max(0, stageW - vw - parallax.panReserve * 2);
      parallax.stageW = stageW;
      parallax.stageH = stageH;
      parallax.maxPan = maxPan;
      vp.style.width = `${stageW.toFixed(1)}px`;
      vp.style.height = `${stageH.toFixed(1)}px`;
      vp.style.left = '0px';
      vp.style.top = '50%';
      vp.style.transform = 'translate3d(0, -50%, 0)';
      if (resetPanCenter || (!prevMode && parallax.isPanMode)) {
        parallax.curPan = parallax.targetPan = maxPan * 0.47;
      } else {
        parallax.curPan = Math.min(maxPan, Math.max(0, parallax.curPan));
        parallax.targetPan = Math.min(maxPan, Math.max(0, parallax.targetPan));
      }
    }
    applyParallaxTransforms();
  }

  function applyParallaxTransforms() {
    const lScene = document.getElementById('islLayerScene');
    const lAtmo = document.getElementById('islLayerAtmosphere');
    const lMid = document.getElementById('islLayerMid');
    const lNear = document.getElementById('islLayerNear');
    if (!lScene || !lMid || !lNear) return;

    if (!parallax.isPanMode) {
      const nx = parallax.curNx;
      const ny = parallax.curNy;
      lScene.style.transform = `translate3d(${(-nx * 10).toFixed(2)}px, ${(-ny * 6).toFixed(2)}px, 0)`;
      if (lAtmo) {
        lAtmo.style.transform = `translate3d(${(-nx * 15).toFixed(2)}px, ${(-ny * 9).toFixed(2)}px, 0)`;
      }
      lMid.style.transform = `translate3d(${(-nx * 24).toFixed(2)}px, ${(-ny * 13).toFixed(2)}px, 0)`;
      lNear.style.transform = `translate3d(${(nx * 36).toFixed(2)}px, ${(ny * 18).toFixed(2)}px, 0)`;
    } else {
      const progress = parallax.maxPan > 1 ? parallax.curPan / parallax.maxPan - 0.5 : 0;
      const baseX = -(parallax.curPan + parallax.panReserve);
      const nx = parallax.curNx;
      const ny = parallax.curNy;
      lScene.style.transform = `translate3d(${baseX.toFixed(2)}px, ${(-ny * 3).toFixed(2)}px, 0)`;
      if (lAtmo) {
        lAtmo.style.transform = `translate3d(${(baseX + progress * 18 - nx * 4).toFixed(2)}px, ${(-ny * 5).toFixed(2)}px, 0)`;
      }
      lMid.style.transform = `translate3d(${(baseX - progress * 24 - nx * 6).toFixed(2)}px, ${(-ny * 7).toFixed(2)}px, 0)`;
      lNear.style.transform = `translate3d(${(baseX - progress * 44 + nx * 10).toFixed(2)}px, ${(ny * 9).toFixed(2)}px, 0)`;
    }
  }

  function startParallaxLoop() {
    if (parallax.rafId) return;
    const step = () => {
      if (appState.mode !== 'panorama') {
        parallax.rafId = 0;
        return;
      }
      parallax.curNx += (parallax.targetNx - parallax.curNx) * 0.14;
      parallax.curNy += (parallax.targetNy - parallax.curNy) * 0.14;
      parallax.curPan += (parallax.targetPan - parallax.curPan) * 0.18;
      applyParallaxTransforms();
      parallax.rafId = requestAnimationFrame(step);
    };
    parallax.rafId = requestAnimationFrame(step);
  }

  function stopParallaxLoop() {
    if (parallax.rafId) {
      cancelAnimationFrame(parallax.rafId);
      parallax.rafId = 0;
    }
  }

  function bindParallaxEvents() {
    const stage = document.getElementById('islandParallaxStage');
    if (!stage || stage.__bound) return;
    stage.__bound = true;

    stage.addEventListener('pointermove', (e) => {
      if (appState.mode !== 'panorama') return;
      const vw = parallax.vw || window.innerWidth;
      const vh = parallax.vh || window.innerHeight;
      parallax.targetNx = Math.max(-1, Math.min(1, (e.clientX / vw - 0.5) * 2));
      parallax.targetNy = Math.max(-1, Math.min(1, (e.clientY / vh - 0.5) * 2));

      if (parallax.dragging && parallax.isPanMode) {
        const dx = e.clientX - parallax.dragStartX;
        parallax.dragTravel = Math.max(parallax.dragTravel, Math.abs(dx));
        parallax.targetPan = Math.max(0, Math.min(parallax.maxPan, parallax.dragStartPan - dx));
        if (parallax.dragTravel > 12) {
          document.getElementById('islDragHint')?.classList.add('faded');
        }
      }
    });

    stage.addEventListener('pointerdown', (e) => {
      if (!parallax.isPanMode || appState.mode !== 'panorama') return;
      if (e.target.closest('#islSkyHud')) return;
      parallax.dragging = true;
      parallax.dragStartX = e.clientX;
      parallax.dragStartPan = parallax.targetPan;
      parallax.dragTravel = 0;
    });

    const endDrag = () => {
      if (!parallax.dragging) return;
      if (parallax.dragTravel > 8) {
        parallax.suppressPinClickUntil = Date.now() + 260;
      }
      parallax.dragging = false;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    stage.addEventListener('mouseleave', () => {
      if (!parallax.isPanMode) {
        parallax.targetNx = 0;
        parallax.targetNy = 0;
      }
    });

    window.addEventListener('resize', () => {
      if (appState.mode === 'panorama' && !appState.stage3dActive) layoutParallaxStage(false);
    });
  }

  function shouldSuppressPinClick() {
    return Date.now() < parallax.suppressPinClickUntil || Boolean(window.__ISLAND_3D_STAGE?.shouldSuppressPinClick?.());
  }

  function getLandmarksSpec() {
    return [
      { id: 'islPinPlaza', u: PLAZA_PIN_POS.x / 100, v: PLAZA_PIN_POS.y / 100, lift: 0.22 },
      { id: 'islPinVillageHall', u: VILLAGE_HALL_PIN_POS.x / 100, v: VILLAGE_HALL_PIN_POS.y / 100, lift: 0.18 },
      { id: 'islPinPostOffice', u: POST_OFFICE_POS.x / 100, v: POST_OFFICE_POS.y / 100, lift: 0.14 },
    ];
  }

  async function tryActivate3dStage() {
    if (appState.stage3dActive) return true;
    if (!appState.overview?.stage3dReady || !window.__ISLAND_3D_STAGE) return false;

    const stageEl = document.getElementById('islandStage');
    const canvasEl = document.getElementById('island3dCanvas');
    const parallaxVp = document.getElementById('islParallaxViewport');
    const pinsLayer = document.getElementById('islMapPins');
    const sceneLayer = document.getElementById('islLayerScene');
    const lightSwitch = document.getElementById('islLightSwitch');
    const dragHint = document.getElementById('islDragHint');
    if (!stageEl || !canvasEl || !pinsLayer) return false;

    try {
      stopParallaxLoop();
      stageEl.classList.remove('hide');
      parallaxVp?.classList.add('hide');
      stageEl.appendChild(pinsLayer);

      await window.__ISLAND_3D_STAGE.init({
        stageEl,
        canvasEl,
        assetVersion: 'v5',
      });
      appState.stage3dActive = true;
      lightSwitch?.classList.remove('hide');
      if (dragHint) {
        dragHint.textContent = '👈 拖拽 3D 环绕海湾 · 移动光标实时打光 · 点地标选房进屋 👉';
      }
      if (appState.mode !== 'panorama' || appState.activeModal) {
        window.__ISLAND_3D_STAGE.pause();
      }
      window.__ISLAND_3D_STAGE.setLandmarks(getLandmarksSpec());
      return true;
    } catch (err) {
      console.warn('[island_app] 3D diorama fallback to V4 parallax:', err);
      appState.stage3dActive = false;
      stageEl.classList.add('hide');
      lightSwitch?.classList.add('hide');
      parallaxVp?.classList.remove('hide');
      if (sceneLayer) sceneLayer.appendChild(pinsLayer);
      if (appState.mode === 'panorama') {
        layoutParallaxStage(false);
        startParallaxLoop();
      }
      return false;
    }
  }

  // ==================== Panorama Rendering (Map Pins + Sky HUD) ====================

  function getHouseByNum(numStr) {
    return appState.overview.houses.find((item) => item.id === numStr) || null;
  }

  function renderPanorama() {
    const { totalHouses, pioneerRemaining, houses } = appState.overview;
    const totalEl = document.getElementById('islTotalText');
    const quotaEl = document.getElementById('islQuotaText');
    if (totalEl) totalEl.textContent = `大肥鱼海盐岛 · 已住 ${totalHouses} 户`;
    if (quotaEl) quotaEl.textContent = `前100定制余 ${pioneerRemaining} 席`;

    const rosterBtn = document.getElementById('islRosterBtn');
    if (rosterBtn) {
      rosterBtn.textContent = `🏘️ 百屋选房 (${totalHouses}户)`;
    }

    const claimBtn = document.getElementById('islClaimBtn');
    const myBadge = document.getElementById('islMyBadge');
    const loginBtn = document.getElementById('islLoginBtn');
    if (appState.auth && appState.meInfo?.house) {
      claimBtn?.classList.add('hide');
      myBadge?.classList.remove('hide');
      if (myBadge) {
        myBadge.replaceChildren(
          document.createTextNode(`🏡 我的 #${appState.meInfo.house.id}`),
          appState.meInfo.unreadMailCount > 0
            ? h('span', { className: 'isl-unread-dot', textContent: appState.meInfo.unreadMailCount })
            : null
        );
      }
      if (loginBtn) loginBtn.textContent = '🔄 切换账号';
    } else {
      claimBtn?.classList.remove('hide');
      myBadge?.classList.add('hide');
      if (loginBtn) loginBtn.textContent = '🔑 口令回家';
    }

    renderMapPins();
  }

  function renderMapPins() {
    const layer = document.getElementById('islMapPins');
    if (!layer) return;
    const nodes = [];

    // 1. Public Center White-Rice Statue Plaza (Random Neighbor Visit)
    nodes.push(h('button', {
      type: 'button',
      id: 'islPinPlaza',
      className: 'isl-map-pin is-plaza',
      style: { left: `${PLAZA_PIN_POS.x}%`, top: `${PLAZA_PIN_POS.y}%` },
      title: '大肥鱼白饭广场 · 随机拜访一位岛上邻居',
      onClick: () => {
        if (shouldSuppressPinClick()) return;
        visitRandomHouse();
      },
    }, [
      h('span', { className: 'isl-pin-card' }, [
        h('span', { textContent: '⛲ 大肥鱼白饭广场 · 随机串门' }),
      ]),
      h('span', { className: 'isl-pin-stem', 'aria-hidden': 'true' }),
      h('span', { className: 'isl-pin-dot', 'aria-hidden': 'true' }),
    ]));

    // 2. Public Equal-Neighbor Terraced Housing District (100+ Single-Page Selection Hall)
    const totalCount = appState.overview.totalHouses || appState.overview.houses.length || 1;
    const capacityTarget = Math.max(100, (appState.overview.maxHouseNum || 1));
    nodes.push(h('button', {
      type: 'button',
      id: 'islPinVillageHall',
      className: 'isl-map-pin is-village',
      style: { left: `${VILLAGE_HALL_PIN_POS.x}%`, top: `${VILLAGE_HALL_PIN_POS.y}%` },
      title: '打开不分页百屋居民选房大厅（查看全部同款海盐住户与 #001~#100+ 门牌）',
      onClick: () => {
        if (shouldSuppressPinClick()) return;
        openRosterModal();
      },
    }, [
      h('span', { className: 'isl-pin-card' }, [
        h('span', { textContent: '🏘️ 百屋居民区 · 选房进屋' }),
        h('span', { className: 'isl-pin-count-pill', textContent: `已住 ${totalCount} / ${capacityTarget}+ 户` }),
      ]),
      h('span', { className: 'isl-pin-stem', 'aria-hidden': 'true' }),
      h('span', { className: 'isl-pin-dot', 'aria-hidden': 'true' }),
    ]));

    // 3. Harbor Blue-Whale Post Office (Island Postcards)
    const unreadHint = appState.auth?.houseId && appState.meInfo?.unreadMailCount > 0
      ? ` (${appState.meInfo.unreadMailCount})`
      : '';
    nodes.push(h('button', {
      type: 'button',
      id: 'islPinPostOffice',
      className: 'isl-map-pin is-post',
      style: { left: `${POST_OFFICE_POS.x}%`, top: `${POST_OFFICE_POS.y}%` },
      title: '蓝鲸鱼邮局 · 给岛民寄明信片或查看公开信架',
      onClick: () => {
        if (shouldSuppressPinClick()) return;
        openPostOffice(appState.auth?.houseId || '001');
      },
    }, [
      h('span', { className: 'isl-pin-card' }, [
        h('span', { textContent: `📮 蓝鲸鱼邮局 · 岛民明信片${unreadHint}` }),
      ]),
      h('span', { className: 'isl-pin-stem', 'aria-hidden': 'true' }),
      h('span', { className: 'isl-pin-dot', 'aria-hidden': 'true' }),
    ]));

    layer.replaceChildren(...nodes);
    if (appState.stage3dActive && window.__ISLAND_3D_STAGE?.setLandmarks) {
      window.__ISLAND_3D_STAGE.setLandmarks(getLandmarksSpec());
    }
  }

  // ==================== Data Sync & Direct Navigation ====================

  async function buildStaticOverviewFallback() {
    let list = [];
    if (!list.length) {
      list = [{
        id: '001',
        num: 1,
        fishName: '大肥鱼',
        greeting: '欢迎来 #001 小屋串门！随时来吃白饭、看跳舞、打双人小游戏～',
        bio: '住在 #001 海盐小屋的大肥鱼，和岛上所有小肥鱼邻居一样住在海盐湾里，随时欢迎推门来玩～',
        defaultMood: 'day',
        avatarType: 'standard_3d',
        avatarThumbUrl: DEFAULT_THUMB_URL,
        photoWall: [],
        customProps: [],
      }];
    }
    let stage3dReady = false;
    try {
      const probe = await fetch('./assets/island/island_3d_color.webp', { method: 'HEAD' });
      stage3dReady = probe.ok;
    } catch {}
    appState.staticMode = true;
    const zeroStats = () => ({ uniqueVisitors: 0, visits: 0, riceBowls: 0, gamePlays: { gomoku: 0, hockey: 0 } });
    return {
      totalHouses: list.length,
      maxHouseNum: list.reduce((mx, item) => Math.max(mx, Number(item.num || item.id || 1)), 1),
      pioneerLimit: 100,
      pioneerRemaining: Math.max(0, 100 - Math.max(0, list.length - 1)),
      forceModeration: false,
      stage3dReady,
      houses: list.map((item) => ({ ...item, stats: item.stats || zeroStats() })),
    };
  }

  function buildStaticHouseDetail(id) {
    const found = getHouseByNum(id) || appState.overview.houses[0];
    if (!found) return null;
    return {
      ok: true,
      house: found,
      stats: found.stats || { uniqueVisitors: 0, visits: 0, riceBowls: 0, gamePlays: { gomoku: 0, hockey: 0 } },
      isOwner: false,
      unreadMailCount: 0,
    };
  }

  async function loadOverview() {
    const res = await apiFetch('./api/island/overview?limit=500');
    if (res.ok && res.data && Array.isArray(res.data.houses)) {
      appState.staticMode = false;
      appState.overview = res.data;
    } else {
      appState.overview = await buildStaticOverviewFallback();
    }
    if (appState.auth?.token && !appState.staticMode) {
      const me = await apiFetch('./api/island/me');
      if (me.ok && me.data) {
        appState.meInfo = me.data;
      } else if (me.status === 401) {
        saveAuth(null);
        appState.meInfo = null;
      }
    } else {
      appState.meInfo = null;
    }
    renderPanorama();
  }

  function applyInHouseIdentityTags(house) {
    const hostTag = document.getElementById('hostTag');
    if (hostTag) {
      hostTag.textContent = house.isMayor
        ? `🏠 #${house.id} · ${house.fishName}`
        : `🏠 #${house.id} · ${house.fishName}`;
    }
    const infoTitle = document.getElementById('infoTitle');
    if (infoTitle) {
      infoTitle.textContent = `#${house.id} ${house.fishName}的海盐小屋 × 来串门的成年大肥鱼`;
    }
  }

  async function enterHouse(rawId) {
    const id = normalizeHouseId(rawId);
    if (!id) {
      showToast('请输入正确的 3 位门牌号，例如 002');
      return;
    }

    closeModal();
    let detailRes = appState.staticMode
      ? { ok: false, data: null }
      : await apiFetch(`./api/island/houses/${encodeURIComponent(id)}`);
    if (!detailRes.ok) {
      const staticDetail = appState.staticMode ? buildStaticHouseDetail(id) : null;
      if (staticDetail) {
        detailRes = { ok: true, data: staticDetail };
      } else {
        showToast('⚠️ ' + (detailRes.data?.error || `未找到 #${id} 小屋`));
        return;
      }
    }

    appState.mode = 'house';
    appState.currentHouseId = id;
    appState.currentHouseData = detailRes.data;
    stopParallaxLoop();
    window.__ISLAND_3D_STAGE?.pause?.();
    document.body.classList.add('in-house');
    document.title = `#${id} ${detailRes.data.house.fishName} · 大肥鱼海盐岛`;

    const curQ = new URLSearchParams(location.search);
    const keepMayor = curQ.get('mayor') === '1' ? '&mayor=1' : '';
    try {
      const pathMatch = location.pathname.match(/\/(\d{3})\/?$/);
      if (!pathMatch) {
        history.replaceState(null, '', `./?house=${id}${keepMayor}`);
      }
    } catch {}

    applyInHouseIdentityTags(detailRes.data.house);

    // Dispose previous house assets BEFORE booting/applying next house
    if (window.__ROAM?.disposeHouseCustomAssets) {
      window.__ROAM.disposeHouseCustomAssets();
    }

    const roam = await window.__BOOT_ROAM_ENGINE();
    roam.resumeRender?.();
    roam.setMood(detailRes.data.house.defaultMood || 'day');
    roam.resetEntryPose?.();
    await roam.applyHouseConfig(detailRes.data.house);
    applyInHouseIdentityTags(detailRes.data.house);

    if (window.__COMPANION_HUB?.setActiveHouse) {
      await window.__COMPANION_HUB.setActiveHouse(id, detailRes.data.stats, detailRes.data.house.fishName);
    }

    if (roam.chibiNpc?.say) {
      roam.chibiNpc.say(detailRes.data.house.greeting || `欢迎来 #${id} 玩～`, 6.2);
    }
    showToast(`🏠 欢迎来到 #${id} ${detailRes.data.house.fishName}的小屋`, 2400);
  }

  function returnToPanorama() {
    closeModal();
    if (window.__COMPANION_HUB?.close) window.__COMPANION_HUB.close();
    if (window.__TV_ARCADE?.isOpen?.()) window.__TV_ARCADE.close();
    if (window.__ROAM) {
      window.__ROAM.disposeHouseCustomAssets?.();
      window.__ROAM.pauseRender?.();
    }
    appState.mode = 'panorama';
    appState.currentHouseId = null;
    appState.currentHouseData = null;
    document.body.classList.remove('in-house');
    document.title = '大肥鱼海盐岛 · 多住户社区';
    const curQ = new URLSearchParams(location.search);
    const nextUrl = curQ.get('mayor') === '1' ? './?mayor=1' : './';
    try { history.replaceState(null, '', nextUrl); } catch {}
    if (appState.stage3dActive && window.__ISLAND_3D_STAGE?.resume) {
      window.__ISLAND_3D_STAGE.resume();
    } else {
      layoutParallaxStage(false);
      startParallaxLoop();
    }
    loadOverview().then(() => {
      if (appState.mode === 'panorama' && !appState.stage3dActive && appState.overview?.stage3dReady) {
        tryActivate3dStage();
      }
    });
  }

  async function visitRandomHouse() {
    if (!appState.overview.houses.length) await loadOverview();
    const exclude = new Set([appState.currentHouseId, appState.auth?.houseId].filter(Boolean));
    let pool = appState.overview.houses.filter((h0) => !exclude.has(h0.id));
    if (!pool.length) pool = appState.overview.houses.filter((h0) => h0.id !== appState.currentHouseId);
    if (!pool.length) pool = appState.overview.houses;
    if (!pool.length) return openHouseCard('001');
    const pick = pool[Math.floor(Math.random() * pool.length)];
    await openHouseCard(pick.id);
  }

  // ==================== On-Island Modal Shell ====================

  let modalBackdrop, modalBoxEl, modalTitleEl, modalBodyEl;

  function ensureModalDom() {
    if (modalBackdrop) return;
    modalTitleEl = h('div', { className: 'isl-modal-title', id: 'islandModalTitle' });
    modalBodyEl = h('div', { className: 'isl-modal-body', id: 'islandModalBody' });
    modalBoxEl = h('div', { id: 'islandModalBox' }, [
      h('div', { className: 'isl-modal-head' }, [
        modalTitleEl,
        h('button', { type: 'button', className: 'isl-modal-close', id: 'islModalCloseBtn', textContent: '✕', onClick: closeModal }),
      ]),
      modalBodyEl,
    ]);
    modalBackdrop = h('div', {
      id: 'islandModalBackdrop',
      onClick: (e) => {
        if (e.target === modalBackdrop) closeModal();
      },
    }, [modalBoxEl]);
    document.body.appendChild(modalBackdrop);
  }

  function openModalShell(name, title, builder, opts = {}) {
    ensureModalDom();
    appState.activeModal = name;
    modalBoxEl.classList.toggle('is-wide', Boolean(opts && opts.wide));
    modalTitleEl.textContent = title;
    modalBodyEl.replaceChildren();
    document.body.classList.add('island-modal-open');
    modalBackdrop.classList.add('open');
    if (appState.stage3dActive) window.__ISLAND_3D_STAGE?.pause?.();
    builder(modalBodyEl);
  }

  function closeModal() {
    appState.activeModal = null;
    if (modalBackdrop) modalBackdrop.classList.remove('open');
    if (modalBodyEl) modalBodyEl.replaceChildren();
    if (modalBoxEl) modalBoxEl.classList.remove('is-wide');
    document.body.classList.remove('island-modal-open');
    if (appState.mode === 'panorama' && appState.stage3dActive) {
      window.__ISLAND_3D_STAGE?.resume?.();
    }
  }

  // ==================== On-Island House Business Card (0 GLB) ====================

  async function openHouseCard(rawId) {
    const id = normalizeHouseId(rawId);
    if (!id) {
      showToast('门牌号无效');
      return;
    }

    openModalShell('houseCard', `🏠 #${id} 木屋门牌名片`, (root) => {
      root.appendChild(h('div', { className: 'isl-hint', textContent: '正在读取海岛门牌档案…' }));
    });

    let res = appState.staticMode
      ? { ok: false, data: null }
      : await apiFetch(`./api/island/houses/${encodeURIComponent(id)}`);
    if (!res.ok && appState.staticMode) {
      const staticDetail = buildStaticHouseDetail(id);
      if (staticDetail) res = { ok: true, data: staticDetail };
    }
    if (!res.ok) {
      modalBodyEl.replaceChildren(h('div', { className: 'isl-err', textContent: res.data?.error || '读取门牌信息失败' }));
      return;
    }

    appState.activeCardHouseId = id;
    const { house, stats, isOwner, unreadMailCount } = res.data;
    modalTitleEl.textContent = `🏠 #${house.id} ${house.fishName}的海盐小屋`;

    const thumb = house.standeeUrl || house.avatarThumbUrl || DEFAULT_THUMB_URL;
    const moodLabel = MOOD_LIST.find((m) => m.id === house.defaultMood)?.label || '☀️ 海盐晴昼';
    const dyHref = safeExternalHref(house.douyinUrl, 'douyin');
    const biliHref = safeExternalHref(house.bilibiliUrl, 'bilibili');

    const shapeLabel = house.avatarType === 'custom_glb'
      ? '✨ 定制 3D 守屋角色'
      : house.avatarType === 'standee_25d'
        ? '🖼️ 2.5D 彩铅呼吸立绘'
        : '🐟 标准 3D 小肥鱼';

    const socialRow = [];
    if (dyHref) {
      socialRow.push(h('a', {
        id: 'islCardDyBtn',
        className: 'isl-social-btn dy',
        href: dyHref,
        target: '_blank',
        rel: 'noopener noreferrer',
        textContent: '🎵 去抖音看TA',
      }));
    }
    if (biliHref) {
      socialRow.push(h('a', {
        id: 'islCardBiliBtn',
        className: 'isl-social-btn bili',
        href: biliHref,
        target: '_blank',
        rel: 'noopener noreferrer',
        textContent: '📺 去B站看TA',
      }));
    }

    const bodyNodes = [
      h('div', { className: 'isl-hcard-hero' }, [
        h('img', { className: 'isl-hcard-avatar', src: thumb, alt: house.fishName }),
        h('div', { className: 'isl-hcard-meta' }, [
          h('div', { className: 'isl-hcard-title' }, [
            h('span', { className: 'isl-door-tag', textContent: `#${house.id}` }),
            h('span', { className: 'isl-hcard-name', textContent: house.fishName }),
          ]),
          h('div', { className: 'isl-hcard-greet', textContent: house.greeting ? `「${house.greeting}」` : '「欢迎推门进我的海盐小屋坐坐～」' }),
          house.bio ? h('div', { className: 'isl-hcard-bio', textContent: house.bio }) : null,
          h('div', { className: 'isl-hint', textContent: `${shapeLabel} · ${moodLabel} · 照片 ${(house.photoWall || []).length}/4 · 3D摆件 ${(house.customProps || []).length}` }),
        ]),
      ]),

      h('div', { className: 'isl-hcard-stats' }, [
        h('div', { className: 'isl-stat-tile' }, [
          h('b', { textContent: String(stats.uniqueVisitors || 0) }),
          h('span', { textContent: '👤 来访人数' }),
        ]),
        h('div', { className: 'isl-stat-tile' }, [
          h('b', { textContent: String(stats.riceBowls || 0) }),
          h('span', { textContent: '🍚 打米饭' }),
        ]),
        h('div', { className: 'isl-stat-tile' }, [
          h('b', { textContent: String(stats.gamePlays?.total || 0) }),
          h('span', { textContent: '🎮 电视对局' }),
        ]),
      ]),

      socialRow.length
        ? h('div', { className: 'isl-box-card' }, [
            h('div', { className: 'isl-hint', textContent: '✅ 岛上社交认证名片（白名单安全外链，仅在海岛展示）' }),
            h('div', { className: 'isl-social-row' }, socialRow),
          ])
        : h('div', { className: 'isl-hint', textContent: '暂无绑定抖音 / B站主页，屋主可在「装修小屋」中添加。' }),

      h('button', {
        type: 'button',
        id: 'islCardEnterBtn',
        className: 'isl-btn primary isl-enter-cta',
        textContent: '🚪 推门进屋玩（按需加载 3D）',
        onClick: () => enterHouse(house.id),
      }),

      h('div', { className: 'isl-row' }, [
        h('button', {
          type: 'button',
          id: 'islCardMailBtn',
          className: 'isl-btn',
          textContent: '📮 给TA寄明信片 / 看公开信架',
          onClick: () => openPostOffice(house.id),
        }),
        isOwner ? h('button', {
          type: 'button',
          id: 'islCardDecorBtn',
          className: 'isl-btn warm',
          textContent: '🎨 装修小屋 & 1/1心愿单',
          onClick: () => openDecorModal(house.id),
        }) : null,
        isOwner ? h('button', {
          type: 'button',
          id: 'islCardInboxBtn',
          className: 'isl-btn',
          textContent: `📬 收信箱${unreadMailCount > 0 ? ` (${unreadMailCount})` : ''}`,
          onClick: () => openPostOffice(house.id),
        }) : null,
      ]),
    ];

    modalBodyEl.replaceChildren(...bodyNodes);
  }

  // ==================== 不分页 · 单页百屋选房大厅 ====================

  function openRosterModal() {
    openModalShell('roster', '🏘️ 大肥鱼海盐岛 · 百屋选房大厅（单页全览免翻页）', (root) => {
      const cardsSection = h('div', { id: 'islRosterCardsSection', style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
      const cardsGrid = h('div', { className: 'isl-resident-grid', id: 'islRosterCards' });
      const doorSection = h('div', { id: 'islDoorGridSection', style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
      const doorGrid = h('div', { className: 'isl-door100-grid', id: 'islDoorGrid100' });

      const searchInput = h('input', {
        type: 'search',
        id: 'islRosterSearch',
        className: 'isl-input',
        value: appState.rosterSearch,
        placeholder: '按门牌号（如 001、002）、大肥鱼昵称或签名实时过滤全岛百席…',
        onInput: (e) => {
          appState.rosterSearch = e.target.value;
          drawHallContent();
        },
      });

      const doorInput = h('input', {
        type: 'text',
        id: 'islDoorInput',
        className: 'isl-input',
        style: { width: '116px' },
        maxlength: '5',
        placeholder: '门牌如 002',
      });

      const tabHost = h('div', { className: 'isl-roster-tabs' });

      function drawTabs() {
        const count = appState.overview.houses.length;
        const filters = [
          { id: 'all', label: `全部 (${count}户)` },
          { id: 'hot', label: '🔥 最热闹' },
          { id: 'new', label: '🆕 最新上岛' },
          { id: 'grid_only', label: '🗺️ 只看百席门牌' },
        ];
        tabHost.replaceChildren(...filters.map((f) => h('button', {
          type: 'button',
          className: `isl-tab-btn ${appState.filter === f.id ? 'active' : ''}`,
          'data-filter': f.id,
          textContent: f.label,
          onClick: () => {
            appState.filter = f.id;
            drawTabs();
            drawHallContent();
          },
        })));
      }

      function drawHallContent() {
        const allHouses = appState.overview.houses || [];
        const houseMap = new Map(allHouses.map((h0) => [Number(h0.num), h0]));
        const maxNum = allHouses.reduce((m, h0) => Math.max(m, Number(h0.num) || 1), 1);
        const totalDoorSlots = Math.max(100, maxNum + 12);

        const q = String(appState.rosterSearch || '').trim().toLowerCase();
        let items = [...allHouses];
        if (appState.filter === 'hot') {
          items.sort((a, b) => {
            const sa = (a.stats?.uniqueVisitors || 0) * 3 + (a.stats?.riceBowls || 0) + (a.stats?.gamePlays?.total || 0) * 2;
            const sb = (b.stats?.uniqueVisitors || 0) * 3 + (b.stats?.riceBowls || 0) + (b.stats?.gamePlays?.total || 0) * 2;
            if (sb !== sa) return sb - sa;
            return Number(a.num) - Number(b.num);
          });
        } else if (appState.filter === 'new') {
          items.sort((a, b) => Number(b.num) - Number(a.num));
        } else {
          items.sort((a, b) => Number(a.num) - Number(b.num));
        }

        if (q) {
          items = items.filter((h0) =>
            h0.id.includes(q)
            || String(h0.fishName || '').toLowerCase().includes(q)
            || String(h0.greeting || '').toLowerCase().includes(q)
            || String(h0.bio || '').toLowerCase().includes(q)
          );
        }

        // 1. Occupied Resident Feature Cards Section
        if (appState.filter === 'grid_only') {
          cardsSection.classList.add('hide');
        } else {
          cardsSection.classList.remove('hide');
          if (!items.length) {
            cardsGrid.replaceChildren(h('div', { className: 'isl-hint', textContent: '暂无匹配该关键词的已入住住户。' }));
          } else {
            cardsGrid.replaceChildren(...items.map((item) => {
              const thumb = item.standeeUrl || item.avatarThumbUrl || DEFAULT_THUMB_URL;
              const dyHref = safeExternalHref(item.douyinUrl, 'douyin');
              const biliHref = safeExternalHref(item.bilibiliUrl, 'bilibili');
              const socials = [];
              if (dyHref) {
                socials.push(h('a', {
                  className: 'isl-social-btn dy',
                  style: { padding: '4px 9px', fontSize: '11px' },
                  href: dyHref,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  textContent: '🎵 抖音',
                }));
              }
              if (biliHref) {
                socials.push(h('a', {
                  className: 'isl-social-btn bili',
                  style: { padding: '4px 9px', fontSize: '11px' },
                  href: biliHref,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  textContent: '📺 B站',
                }));
              }

              return h('div', { className: 'isl-resident-card', 'data-resident-id': item.id }, [
                h('div', { className: 'isl-resident-top' }, [
                  h('img', { className: 'isl-roster-thumb', src: thumb, alt: item.fishName }),
                  h('div', { style: { minWidth: 0, flex: '1' } }, [
                    h('div', { className: 'isl-row', style: { gap: '6px' } }, [
                      h('span', { className: 'isl-door-tag', textContent: `#${item.id}` }),
                      h('strong', { style: { fontSize: '14.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, textContent: item.fishName }),
                    ]),
                    h('div', { className: 'isl-hint', style: { marginTop: '3px' }, textContent: `👤 ${item.stats?.uniqueVisitors || 0} · 🍚 ${item.stats?.riceBowls || 0} · 🎮 ${item.stats?.gamePlays?.total || 0}` }),
                  ]),
                ]),
                h('div', { className: 'isl-resident-greet', textContent: item.greeting || item.bio || '欢迎推门进我的海盐小屋串门做客～' }),
                socials.length ? h('div', { className: 'isl-row', style: { gap: '6px' } }, socials) : null,
                h('div', { className: 'isl-row', style: { justifyContent: 'space-between', marginTop: 'auto' } }, [
                  h('button', {
                    type: 'button',
                    className: 'isl-btn sm',
                    textContent: '🪪 看名片',
                    onClick: () => openHouseCard(item.id),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'isl-btn primary sm',
                    'data-enter-house': item.id,
                    textContent: '🚪 推门进屋',
                    onClick: () => enterHouse(item.id),
                  }),
                ]),
              ]);
            }));
          }
          cardsSection.replaceChildren(
            h('div', { className: 'isl-roster-sec-head' }, [
              h('strong', { textContent: `🐟 已入住海鱼名片卡（共 ${items.length} 户）` }),
              h('span', { className: 'isl-hint', textContent: '点击「🚪 推门进屋」仅按需加载这一家 3D 小屋' }),
            ]),
            cardsGrid
          );
        }

        // 2. Full Single-Page #001 - #100+ Doorplate Grid
        const doorTiles = [];
        for (let n = 1; n <= totalDoorSlots; n++) {
          const numStr = n < 1000 ? String(n).padStart(3, '0') : String(n);
          const resident = houseMap.get(n);
          if (q) {
            const matchNum = numStr.includes(q);
            const matchRes = resident && (
              String(resident.fishName || '').toLowerCase().includes(q)
              || String(resident.greeting || '').toLowerCase().includes(q)
              || String(resident.bio || '').toLowerCase().includes(q)
            );
            if (!matchNum && !matchRes) continue;
          }

          if (resident) {
            doorTiles.push(h('button', {
              type: 'button',
              className: 'isl-door-tile is-occupied',
              'data-door-num': numStr,
              title: `#${numStr} ${resident.fishName}（点击查看名片或推门进屋）`,
              onClick: () => openHouseCard(resident.id),
            }, [
              h('div', { className: 'isl-door-tile-head' }, [
                h('span', { textContent: `#${numStr}` }),
                h('span', { className: 'isl-door-tile-dot', 'aria-hidden': 'true' }),
              ]),
              h('div', { className: 'isl-door-tile-name', textContent: resident.fishName }),
            ]));
          } else {
            doorTiles.push(h('button', {
              type: 'button',
              className: 'isl-door-tile is-empty',
              'data-door-num': numStr,
              title: `#${numStr} 待入住海盐空席（点击 3 秒免费领小屋）`,
              onClick: () => openClaimModal(numStr),
            }, [
              h('div', { className: 'isl-door-tile-head' }, [
                h('span', { textContent: `#${numStr}` }),
              ]),
              h('div', { className: 'isl-door-tile-name', textContent: '➕ 待入住' }),
            ]));
          }
        }

        doorSection.replaceChildren(
          h('div', { className: 'isl-roster-sec-head' }, [
            h('strong', { textContent: `🗺️ 百席门牌全览网格（#001 ~ #${totalDoorSlots} · 同页全览无分页）` }),
            h('span', { className: 'isl-hint', textContent: `已亮灯 ${allHouses.length} 户 · 满百席后自然顺延 #101+ 不设死上限` }),
          ]),
          doorTiles.length
            ? doorGrid
            : h('div', { className: 'isl-hint', textContent: '当前关键词下暂无匹配门牌格。' })
        );
        if (doorTiles.length) doorGrid.replaceChildren(...doorTiles);
      }

      const jumpForm = h('form', {
        className: 'isl-row',
        onSubmit: (e) => {
          e.preventDefault();
          const nid = normalizeHouseId(doorInput.value);
          if (!nid) {
            showToast('请输入合法门牌号，如 001 / 002');
            return;
          }
          if (getHouseByNum(nid)) {
            openHouseCard(nid);
          } else {
            openClaimModal(nid);
          }
        },
      }, [
        doorInput,
        h('button', { type: 'submit', className: 'isl-btn primary sm', textContent: '🚪 跳转门牌' }),
      ]);

      const stickyBar = h('div', { className: 'isl-roster-sticky' }, [
        h('div', { className: 'isl-hint', textContent: `全岛实时已入住 ${appState.overview.totalHouses} 户（前100定制余 ${appState.overview.pioneerRemaining} 席）；选房页单页呈现全部住户与 #001~#100+ 门牌。` }),
        searchInput,
        h('div', { className: 'isl-row', style: { justifyContent: 'space-between' } }, [tabHost, jumpForm]),
      ]);

      drawTabs();
      drawHallContent();
      root.appendChild(stickyBar);
      root.appendChild(cardsSection);
      root.appendChild(doorSection);
    }, { wide: true });
  }

  // ==================== 免费领小屋 & 口令回家 ====================

  function openClaimModal(preferredSlot) {
    openModalShell('claim', '🏠 免费领一栋海盐小屋（3 秒入住月亮湾）', (root) => {
      const errBox = h('div', { className: 'isl-err hide' });
      const nameInput = h('input', { type: 'text', id: 'islClaimName', className: 'isl-input', maxlength: '16', placeholder: '例：海盐蓝鲸 / 岛主的小鱼（1–16字）' });
      const pinInput = h('input', { type: 'password', id: 'islClaimPin', className: 'isl-input', maxlength: '6', inputmode: 'numeric', placeholder: '设 4–6 位回家口令，例如 1234' });
      const greetInput = h('input', { type: 'text', id: 'islClaimGreeting', className: 'isl-input', maxlength: '60', placeholder: '例：海风微咸，欢迎推门来我屋坐坐～' });
      const bioInput = h('textarea', { id: 'islClaimBio', className: 'isl-textarea', maxlength: '160', placeholder: '一句话介绍你自己或小屋风格（可选）' });

      const quotaText = appState.overview.pioneerRemaining > 0
        ? `🎉 当前岛上还有 ${appState.overview.pioneerRemaining} 个【前100户免费 3D 定制名额】！领房即自动送 1 次 3D 心愿单。`
        : '✨ 海盐岛新门牌继续免费领取，超过百户依然顺序顺延发放 #101+ 门牌，并可自传 2.5D 立绘与照片墙！';

      const nextExpectedNum = (appState.overview.houses || []).reduce((m, h0) => Math.max(m, Number(h0.num) || 1), 1) + 1;
      const nextDoorStr = nextExpectedNum < 1000 ? String(nextExpectedNum).padStart(3, '0') : String(nextExpectedNum);
      const slotHint = preferredSlot
        ? `欢迎入住海盐村！你刚才点击了 #${preferredSlot} 空席预览位；提交后系统会按全岛入驻顺序自动分配下一可用门牌（预计为 #${nextDoorStr}）。`
        : '';

      const form = h('form', {
        className: 'isl-box-card',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.classList.add('hide');
          const fishName = nameInput.value.trim();
          const pin = pinInput.value.trim();
          if (!fishName) {
            errBox.textContent = '请填写你的小鱼昵称（1–16字）';
            errBox.classList.remove('hide');
            return;
          }
          if (!/^\d{4,6}$/.test(pin)) {
            errBox.textContent = '回家口令必须为 4–6 位数字';
            errBox.classList.remove('hide');
            return;
          }
          const btn = document.getElementById('islClaimSubmit');
          if (btn) btn.disabled = true;
          const res = await apiFetch('./api/island/claim', {
            method: 'POST',
            body: JSON.stringify({
              fishName,
              pin,
              greeting: greetInput.value.trim(),
              bio: bioInput.value.trim(),
            }),
          });
          if (btn) btn.disabled = false;
          if (!res.ok) {
            errBox.textContent = res.data?.error || '领房失败';
            errBox.classList.remove('hide');
            return;
          }
          saveAuth({
            houseId: res.data.houseId,
            token: res.data.ownerToken,
            fishName: res.data.house.fishName,
          });
          await loadOverview();
          showToast(`🎉 恭喜领到 #${res.data.houseId} 小屋！`, 3000);
          openHouseCard(res.data.houseId);
        },
      }, [
        h('div', { className: 'isl-ok', textContent: quotaText }),
        slotHint ? h('div', { className: 'isl-hint', textContent: slotHint }) : null,
        errBox,
        h('div', { className: 'isl-field' }, [h('label', { textContent: '小鱼名字（必填，1–16 字）' }), nameInput]),
        h('div', { className: 'isl-field' }, [h('label', { textContent: '回家口令（4–6 位数字，仅加盐哈希保管）' }), pinInput]),
        h('div', { className: 'isl-field' }, [h('label', { textContent: '门口问候语（可选）' }), greetInput]),
        h('div', { className: 'isl-field' }, [h('label', { textContent: '简介签名（可选）' }), bioInput]),
        h('div', { className: 'isl-row' }, [
          h('button', { type: 'submit', id: 'islClaimSubmit', className: 'isl-btn primary', textContent: '✨ 立即领房入驻海岛' }),
          h('button', { type: 'button', className: 'isl-btn', textContent: '🔑 已有门牌，点此登录', onClick: openLoginModal }),
        ]),
      ]);
      root.appendChild(form);
    });
  }

  function openLoginModal() {
    openModalShell('login', '🔑 输入门牌号与回家口令', (root) => {
      const errBox = h('div', { className: 'isl-err hide' });
      const houseInput = h('input', { type: 'text', id: 'islLoginHouse', className: 'isl-input', value: appState.auth?.houseId || '', maxlength: '5', placeholder: '门牌号，如 002' });
      const pinInput = h('input', { type: 'password', id: 'islLoginPin', className: 'isl-input', maxlength: '16', placeholder: '4–6 位回家口令' });

      const form = h('form', {
        className: 'isl-box-card',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.classList.add('hide');
          const res = await apiFetch('./api/island/login', {
            method: 'POST',
            body: JSON.stringify({
              houseId: houseInput.value.trim(),
              pin: pinInput.value.trim(),
            }),
          });
          if (!res.ok) {
            errBox.textContent = res.data?.error || '登录失败';
            errBox.classList.remove('hide');
            return;
          }
          saveAuth({
            houseId: res.data.houseId,
            token: res.data.ownerToken,
            fishName: res.data.house.fishName,
          });
          await loadOverview();
          showToast(`🏡 欢迎回到 #${res.data.houseId}！`);
          openHouseCard(res.data.houseId);
        },
      }, [
        errBox,
        h('div', { className: 'isl-field' }, [h('label', { textContent: '门牌号' }), houseInput]),
        h('div', { className: 'isl-field' }, [h('label', { textContent: '回家口令' }), pinInput]),
        h('div', { className: 'isl-row' }, [
          h('button', { type: 'submit', id: 'islLoginSubmit', className: 'isl-btn primary', textContent: '🔑 验证回家' }),
          appState.auth ? h('button', {
            type: 'button',
            className: 'isl-btn danger',
            textContent: '退出当前登录',
            onClick: () => {
              saveAuth(null);
              loadOverview();
              closeModal();
              showToast('已切换为游客串门视角');
            },
          }) : null,
        ]),
      ]);
      root.appendChild(form);
    });
  }

  // ==================== 屋主装修 & 前100户 1/1 心愿单 (在岛上操作) ====================

  async function openDecorModal(targetId) {
    const id = targetId || appState.auth?.houseId;
    if (!id) {
      openLoginModal();
      return;
    }

    openModalShell('decor', `🎨 装修 #${id} 小屋 & 3D 心愿单`, (root) => {
      root.appendChild(h('div', { className: 'isl-hint', textContent: '正在加载装修面板…' }));
    });

    const res = await apiFetch(`./api/island/houses/${encodeURIComponent(id)}`);
    if (!res.ok || !res.data.isOwner) {
      modalBodyEl.replaceChildren(h('div', { className: 'isl-err', textContent: '需要该门牌屋主口令才能装修哦（可点右上角口令回家）' }));
      return;
    }

    const { house, forceModeration, autoModerationPending } = res.data;
    appState.pendingPhotoSlots = [null, null, null, null];
    (house.photoWall || []).forEach((u, idx) => {
      if (idx < 4) appState.pendingPhotoSlots[idx] = u;
    });
    appState.pendingStandeeDataUrl = null;
    appState.pendingStandeeRemoveFlag = false;
    appState.pendingPropGlb = null;
    appState.pendingWishRefs = [];

    const msgBox = h('div', { className: 'hide' });
    const nameInput = h('input', { type: 'text', id: 'islDecName', className: 'isl-input', maxlength: '16', value: house.fishName || '' });
    const greetInput = h('input', { type: 'text', id: 'islDecGreet', className: 'isl-input', maxlength: '60', value: house.greeting || '' });
    const bioInput = h('textarea', { id: 'islDecBio', className: 'isl-textarea', maxlength: '160', value: house.bio || '' });
    const moodSelect = h('select', { id: 'islDecMood', className: 'isl-select' }, MOOD_LIST.map((m) => {
      const opt = h('option', { value: m.id, textContent: m.label });
      if ((house.defaultMood || 'day') === m.id) opt.selected = true;
      return opt;
    }));
    const avatarSelect = h('select', { id: 'islDecAvatarType', className: 'isl-select' }, [
      { id: 'standard_3d', label: '🐟 标准 3D 小肥鱼（推荐默认）' },
      { id: 'standee_25d', label: '🖼️ 我的 2.5D 彩铅呼吸立绘牌' },
      house.customCharacterGlb ? { id: 'custom_glb', label: '✨ 专属定制 3D 角色' } : null,
    ].filter(Boolean).map((o) => {
      const opt = h('option', { value: o.id, textContent: o.label });
      if ((house.avatarType || 'standard_3d') === o.id) opt.selected = true;
      return opt;
    }));

    const dyInput = h('input', { type: 'url', id: 'islDecDouyin', className: 'isl-input', value: house.douyinUrl || '', placeholder: 'https://www.douyin.com/' });
    const biliInput = h('input', { type: 'url', id: 'islDecBili', className: 'isl-input', value: house.bilibiliUrl || '', placeholder: 'https://space.bilibili.com/' });

    const rmBgCheck = h('input', { type: 'checkbox', id: 'islDecRemoveBg', checked: false });
    const standeePreview = h('img', {
      id: 'islDecStandeePreview',
      src: house.standeeUrl || (!isDefaultThumb(house.avatarThumbUrl) ? house.avatarThumbUrl : '') || DEFAULT_THUMB_URL,
      style: { width: '76px', height: '76px', objectFit: 'contain', borderRadius: '12px', background: '#f1f7ff', border: '1px solid #c3dcf7' },
    });
    const standeeFile = h('input', {
      type: 'file',
      id: 'islDecStandeeFile',
      accept: 'image/*',
      onChange: async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const out = await compressImageToWebP(f, {
            maxSide: 1024,
            maxBytes: 340 * 1024,
            removeWhiteBg: rmBgCheck.checked,
          });
          appState.pendingStandeeDataUrl = out.dataUrl;
          appState.pendingStandeeRemoveFlag = false;
          standeePreview.src = out.dataUrl;
          avatarSelect.value = 'standee_25d';
          showToast(`立绘已压成 WebP (${Math.round(out.bytes / 1024)}KB)`);
        } catch (err) {
          showToast(err.message);
        }
      },
    });

    const photoGrid = h('div', { className: 'isl-slot-grid' }, [0, 1, 2, 3].map((idx) => {
      const thumb = h('img', {
        className: 'isl-slot-thumb',
        src: appState.pendingPhotoSlots[idx] || DEFAULT_THUMB_URL,
        style: { opacity: appState.pendingPhotoSlots[idx] ? '1' : '0.35' },
      });
      const fileInput = h('input', {
        type: 'file',
        id: `islDecPhoto${idx}`,
        accept: 'image/*',
        onChange: async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const out = await compressImageToWebP(f, { maxSide: 900, maxBytes: 290 * 1024 });
            appState.pendingPhotoSlots[idx] = out.dataUrl;
            thumb.src = out.dataUrl;
            thumb.style.opacity = '1';
            showToast(`相框 ${idx + 1} 已压成 WebP (${Math.round(out.bytes / 1024)}KB)`);
          } catch (err) {
            showToast(err.message);
          }
        },
      });
      return h('div', { className: 'isl-box-card', style: { padding: '8px' } }, [
        thumb,
        h('div', { className: 'isl-row', style: { justifyContent: 'space-between' } }, [
          h('span', { className: 'isl-hint', textContent: `相框 ${idx + 1}` }),
          h('button', {
            type: 'button',
            className: 'isl-btn sm danger',
            textContent: '清空',
            onClick: () => {
              appState.pendingPhotoSlots[idx] = null;
              thumb.src = DEFAULT_THUMB_URL;
              thumb.style.opacity = '0.35';
            },
          }),
        ]),
        fileInput,
      ]);
    }));

    const propSlotSelect = h('select', { id: 'islDecPropSlot', className: 'isl-select' }, SLOT_OPTIONS.map((s) => h('option', { value: s.id, textContent: s.label })));
    const propFile = h('input', {
      type: 'file',
      id: 'islDecPropFile',
      accept: '.glb,model/gltf-binary',
      onChange: async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) {
          showToast('摆件 .glb 超过 5MB 上限');
          return;
        }
        const b64 = await readFileAsBase64(f);
        appState.pendingPropGlb = { glbBase64: b64, label: f.name.replace(/\.glb$/i, '').slice(0, 20) || '住户摆件' };
        showToast(`已选中 ${f.name}`);
      },
    });

    function showDecMsg(ok, text) {
      msgBox.className = ok ? 'isl-ok' : 'isl-err';
      msgBox.textContent = text;
    }

    const decorBox = h('div', { className: 'isl-box-card' }, [
      h('div', { className: 'isl-hint', textContent: (forceModeration || autoModerationPending) ? '⏳ 当前开启先审后发模式：新提交图件将进审核队列。' : '✅ 前 100 条直发期：保存后立即上岛并在你家 3D 屋内生效！' }),
      msgBox,
      h('div', { className: 'isl-field' }, [h('label', { textContent: '小鱼名字' }), nameInput]),
      h('div', { className: 'isl-field' }, [h('label', { textContent: '门口问候语' }), greetInput]),
      h('div', { className: 'isl-field' }, [h('label', { textContent: '简介签名' }), bioInput]),
      h('div', { className: 'isl-row' }, [
        h('div', { className: 'isl-field', style: { flex: '1', minWidth: '160px' } }, [h('label', { textContent: '进屋默认灯光' }), moodSelect]),
        h('div', { className: 'isl-field', style: { flex: '1', minWidth: '180px' } }, [h('label', { textContent: '守屋角色形态' }), avatarSelect]),
      ]),
      h('div', { className: 'isl-field' }, [h('label', { textContent: '抖音主页链接（白名单严格校验 douyin.com）' }), dyInput]),
      h('div', { className: 'isl-field' }, [h('label', { textContent: 'B站主页链接（白名单严格校验 bilibili.com / b23.tv）' }), biliInput]),
      h('div', { className: 'isl-field' }, [
        h('label', { textContent: '上传我的 2.5D 立绘（自动压成 ≤350KB 透明 WebP）' }),
        h('div', { className: 'isl-row' }, [
          standeePreview,
          h('div', { style: { flex: '1', display: 'flex', flexDirection: 'column', gap: '6px' } }, [
            standeeFile,
            h('label', { className: 'isl-row', style: { fontSize: '12px', cursor: 'pointer' } }, [rmBgCheck, '上传时顺便一键去纯白底']),
            h('button', {
              type: 'button',
              className: 'isl-btn sm danger',
              textContent: '撤回立绘，切回标准 3D 小肥鱼',
              onClick: () => {
                appState.pendingStandeeDataUrl = null;
                appState.pendingStandeeRemoveFlag = true;
                avatarSelect.value = 'standard_3d';
                standeePreview.src = DEFAULT_THUMB_URL;
              },
            }),
          ]),
        ]),
      ]),
      h('div', { className: 'isl-field' }, [
        h('label', { textContent: '屋内相框照片墙（最多 4 张，自动压成 ≤300KB WebP）' }),
        photoGrid,
      ]),
      h('div', { className: 'isl-field' }, [
        h('label', { textContent: '自传轻量 .glb 摆件（≤5MB，可选）' }),
        h('div', { className: 'isl-row' }, [propSlotSelect, propFile]),
      ]),
      h('div', { className: 'isl-row' }, [
        h('button', {
          type: 'button',
          id: 'islDecSaveBtn',
          className: 'isl-btn primary',
          textContent: '💾 保存全部装修',
          onClick: async () => {
            msgBox.className = 'hide';
            const dyV = validateSocialUrlClient(dyInput.value, 'douyin');
            if (!dyV.ok) return showDecMsg(false, dyV.error);
            const biV = validateSocialUrlClient(biliInput.value, 'bilibili');
            if (!biV.ok) return showDecMsg(false, biV.error);

            const payload = {
              fishName: nameInput.value.trim(),
              greeting: greetInput.value.trim(),
              bio: bioInput.value.trim(),
              defaultMood: moodSelect.value,
              avatarType: avatarSelect.value,
              douyinUrl: dyV.url,
              bilibiliUrl: biV.url,
              photoWallSlots: appState.pendingPhotoSlots,
              standeeRemoveBg: Boolean(rmBgCheck.checked),
            };
            if (appState.pendingStandeeRemoveFlag) payload.removeStandee = true;
            else if (appState.pendingStandeeDataUrl) payload.standeeDataUrl = appState.pendingStandeeDataUrl;
            if (appState.pendingPropGlb) {
              payload.propUpload = {
                slot: propSlotSelect.value,
                glbBase64: appState.pendingPropGlb.glbBase64,
                label: appState.pendingPropGlb.label,
              };
            }

            const btn = document.getElementById('islDecSaveBtn');
            if (btn) btn.disabled = true;
            const saveRes = await apiFetch(`./api/island/houses/${encodeURIComponent(id)}/decorate`, {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            if (btn) btn.disabled = false;
            if (!saveRes.ok) return showDecMsg(false, saveRes.data?.error || '保存失败');
            await loadOverview();
            showDecMsg(true, saveRes.data.moderationStatus === 'pending' ? '⏳ 已提交审核，大肥鱼通过后生效' : '✅ 装修已即时上岛生效！');
          },
        }),
        h('button', {
          type: 'button',
          className: 'isl-btn',
          textContent: '↩️ 回门牌名片',
          onClick: () => openHouseCard(id),
        }),
      ]),
    ]);

    // 1/1 Pioneer Wish3D Card
    const wishBox = h('div', { className: 'isl-box-card' });
    const wishQuota = Number(house.pioneerQuota) || 0;
    const wishMsg = h('div', { className: 'hide' });
    wishBox.appendChild(h('strong', { textContent: `🎟️ 大肥鱼 · 岛屿 1/1 免费 3D 定制心愿单（剩余 ${wishQuota}/1 次）` }));
    if (wishQuota > 0) {
      const wType = h('select', { id: 'islWishType', className: 'isl-select' }, [
        h('option', { value: 'character_3d', textContent: '🐟 角色 3D（把我的设定做成小手办）' }),
        h('option', { value: 'furniture_3d', textContent: '🛋️ 家居 3D（给海盐屋添一个专属大件）' }),
        h('option', { value: 'both_3d', textContent: '✨ 角色 + 家居组合' }),
      ]);
      const wDesc = h('textarea', { id: 'islWishDesc', className: 'isl-textarea', maxlength: '400', placeholder: '描述你想要的角色形象或小屋摆件（例：戴小蓝蝴蝶结的布丁抱枕）…' });
      const wRefList = h('div', { className: 'isl-hint', textContent: '可选附带 1–2 张参考图' });
      const wRefFile = h('input', {
        type: 'file',
        id: 'islWishRefFile',
        accept: 'image/*',
        multiple: true,
        onChange: async (e) => {
          const files = Array.from(e.target.files || []).slice(0, 2);
          appState.pendingWishRefs = [];
          for (const f of files) {
            const out = await compressImageToWebP(f, { maxSide: 900, maxBytes: 290 * 1024 });
            appState.pendingWishRefs.push(out.dataUrl);
          }
          wRefList.textContent = `已准备 ${appState.pendingWishRefs.length} 张参考图`;
        },
      });
      wishBox.appendChild(wishMsg);
      wishBox.appendChild(h('div', { className: 'isl-field' }, [h('label', { textContent: '定制类型' }), wType]));
      wishBox.appendChild(h('div', { className: 'isl-field' }, [h('label', { textContent: '心愿描述' }), wDesc]));
      wishBox.appendChild(wRefFile);
      wishBox.appendChild(wRefList);
      wishBox.appendChild(h('button', {
        type: 'button',
        id: 'islWishSubmitBtn',
        className: 'isl-btn warm',
        textContent: '📮 提交 1/1 免费 3D 心愿',
        onClick: async () => {
          wishMsg.className = 'hide';
          const desc = wDesc.value.trim();
          if (!desc) {
            wishMsg.className = 'isl-err';
            wishMsg.textContent = '请先填写你想定制的 3D 内容描述';
            return;
          }
          const r = await apiFetch(`./api/island/houses/${encodeURIComponent(id)}/wish3d`, {
            method: 'POST',
            body: JSON.stringify({
              wishType: wType.value,
              description: desc,
              refs: appState.pendingWishRefs,
            }),
          });
          if (!r.ok) {
            wishMsg.className = 'isl-err';
            wishMsg.textContent = r.data?.error || '提交失败';
            return;
          }
          showToast('🎟️ 3D 心愿单已投递，大肥鱼收到啦！');
          openDecorModal(id);
        },
      }));
    } else {
      const wishes = res.data.myWishes || [];
      const wishTypeLabel = {
        character_3d: '角色3D',
        furniture_3d: '家居3D',
        both_3d: '角色+家居',
      };
      wishBox.appendChild(h('div', {
        className: 'isl-ok',
        textContent: wishes.length
          ? `✅ 已提交心愿（${wishTypeLabel[wishes[0].wishType] || wishes[0].wishType}）：${wishes[0].description} —— 当前状态：${wishes[0].status === 'delivered' ? '🎉 已直传交付进屋！' : '待岛主定制制作中'}`
          : '本次心愿名额已使用。',
      }));
    }

    modalBodyEl.replaceChildren(decorBox, wishBox);
  }

  // ==================== On-Island Blue-Whale Post Office ====================

  async function openPostOffice(defaultTargetId = '001') {
    const targetId = normalizeHouseId(defaultTargetId) || '001';
    appState.activeMailTabHouseId = targetId;

    openModalShell('postOffice', `📮 蓝鲸鱼邮局 · #${targetId} 岛民明信片`, (root) => {
      root.appendChild(h('div', { className: 'isl-hint', textContent: '正在整理邮局信架…' }));
    });

    if (!appState.overview.houses.length) await loadOverview();
    const res = await apiFetch(`./api/island/houses/${encodeURIComponent(targetId)}/mailbox`);
    if (!res.ok) {
      modalBodyEl.replaceChildren(h('div', { className: 'isl-err', textContent: res.data?.error || '读取邮局失败' }));
      return;
    }

    const { isOwner, unreadCount, mails } = res.data;
    if (isOwner && unreadCount > 0) {
      apiFetch(`./api/island/houses/${encodeURIComponent(targetId)}/mailbox/read`, { method: 'POST', body: '{}' })
        .then(() => loadOverview());
    }

    const targetSelect = h('select', {
      id: 'islMailTargetSelect',
      className: 'isl-select',
      onChange: (e) => openPostOffice(e.target.value),
    }, appState.overview.houses.map((h0) => {
      const opt = h('option', {
        value: h0.id,
        textContent: `🏠 #${h0.id} · ${h0.fishName}`,
      });
      if (h0.id === targetId) opt.selected = true;
      return opt;
    }));

    const paperBar = h('div', { className: 'isl-paper-grid' });
    function drawPapers() {
      paperBar.replaceChildren(...PAPER_THEMES.map((p) => h('button', {
        type: 'button',
        id: `islMailPaper_${p.id}`,
        className: `isl-paper-opt ${appState.selectedPaper === p.id ? 'active' : ''}`,
        textContent: p.label,
        onClick: () => {
          appState.selectedPaper = p.id;
          drawPapers();
        },
      })));
    }
    drawPapers();

    const visSelect = h('select', { id: 'islMailVis', className: 'isl-select' }, [
      h('option', { value: 'public', textContent: '📌 公开挂在信架（访客也能看到这份温暖）' }),
      h('option', { value: 'private', textContent: '🔒 仅屋主悄悄可见' }),
    ]);

    const guestNameInput = appState.auth?.houseId
      ? null
      : h('input', { type: 'text', id: 'islMailGuestName', className: 'isl-input', maxlength: '16', placeholder: '你的署名（可选，默认“路过的小肥鱼”）' });

    const msgTextarea = h('textarea', {
      id: 'islMailText',
      className: 'isl-textarea',
      maxlength: '300',
      placeholder: `给 #${targetId} 寄一张海盐明信片（1–300字）…`,
    });

    const composeErr = h('div', { className: 'isl-err hide' });
    const senderBadgeText = appState.auth?.houseId
      ? `✅ 你正以 #${appState.auth.houseId} ${appState.auth.fishName || ''} 身份寄信（系统自动附带「去你家回访」按钮）`
      : '💡 游客可直接投递明信片；若先「免费领小屋」或登录门牌，收件人可一键去你家回访！';

    const composeCard = h('form', {
      className: 'isl-box-card',
      onSubmit: async (e) => {
        e.preventDefault();
        composeErr.classList.add('hide');
        const message = msgTextarea.value.trim();
        if (!message) {
          composeErr.textContent = '写几个字再寄出吧～';
          composeErr.classList.remove('hide');
          return;
        }
        const sendRes = await apiFetch(`./api/island/houses/${encodeURIComponent(targetId)}/mailbox`, {
          method: 'POST',
          body: JSON.stringify({
            message,
            paper: appState.selectedPaper,
            visibility: visSelect.value,
            fromName: guestNameInput ? guestNameInput.value.trim() : undefined,
          }),
        });
        if (!sendRes.ok) {
          composeErr.textContent = sendRes.data?.error || '投递失败';
          composeErr.classList.remove('hide');
          return;
        }
        showToast(`📮 明信片已投入 #${targetId} 邮筒！`);
        openPostOffice(targetId);
      },
    }, [
      h('div', { className: 'isl-field' }, [h('label', { textContent: '收信门牌（支持给岛上任一住户写明信片）' }), targetSelect]),
      h('div', { className: 'isl-hint', textContent: senderBadgeText }),
      composeErr,
      paperBar,
      h('div', { className: 'isl-row' }, [
        h('div', { style: { flex: '1', minWidth: '180px' } }, [visSelect]),
        guestNameInput ? h('div', { style: { flex: '1', minWidth: '160px' } }, [guestNameInput]) : null,
      ]),
      msgTextarea,
      h('div', { className: 'isl-row', style: { justifyContent: 'space-between' } }, [
        h('button', { type: 'submit', id: 'islMailSubmit', className: 'isl-btn primary', textContent: '📮 贴邮票寄出' }),
        h('button', {
          type: 'button',
          className: 'isl-btn',
          textContent: `🏠 去 #${targetId} 门口名片`,
          onClick: () => openHouseCard(targetId),
        }),
      ]),
    ]);

    const mailListHeader = h('div', { className: 'isl-row', style: { justifyContent: 'space-between' } }, [
      h('strong', { textContent: isOwner ? `📬 收信箱全部明信片（共 ${mails.length} 封）` : `📌 #${targetId} 公开挂信架（共 ${mails.length} 封）` }),
    ]);

    const mailNodes = mails.length
      ? mails.map((m) => {
          const fromLabel = m.fromHouseId
            ? `来自 #${m.fromHouseId} ${m.fromName}`
            : `来自 ${m.fromName || '海盐旅人'}`;
          return h('div', { className: `isl-mail-card paper-${m.paper || 'seasalt'}` }, [
            h('div', { className: 'isl-mail-head' }, [
              h('strong', { textContent: fromLabel }),
              h('span', { className: 'isl-hint', textContent: `${m.visibility === 'private' ? '🔒 私密' : '📌 公开'} · ${new Date(m.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}` }),
            ]),
            h('div', { className: 'isl-mail-body', textContent: m.message }),
            h('div', { className: 'isl-row' }, [
              m.fromHouseId ? h('button', {
                type: 'button',
                className: 'isl-btn sm primary',
                textContent: `🏃 去 #${m.fromHouseId} 家回访 / 回信`,
                onClick: () => openHouseCard(m.fromHouseId),
              }) : null,
              isOwner && m.fromHouseId ? h('button', {
                type: 'button',
                className: 'isl-btn sm warm',
                textContent: `↩️ 回信给 #${m.fromHouseId}`,
                onClick: () => openPostOffice(m.fromHouseId),
              }) : null,
              isOwner ? h('button', {
                type: 'button',
                className: 'isl-btn sm',
                textContent: m.visibility === 'public' ? '🔒 转为私密' : '📌 公开挂信架',
                onClick: async () => {
                  await apiFetch(`./api/island/houses/${encodeURIComponent(targetId)}/mailbox/${encodeURIComponent(m.id)}/toggle-visibility`, {
                    method: 'POST',
                    body: '{}',
                  });
                  openPostOffice(targetId);
                },
              }) : null,
              isOwner ? h('button', {
                type: 'button',
                className: 'isl-btn sm danger',
                textContent: '🗑️ 删除',
                onClick: async () => {
                  await apiFetch(`./api/island/houses/${encodeURIComponent(targetId)}/mailbox/${encodeURIComponent(m.id)}/delete`, {
                    method: 'POST',
                    body: '{}',
                  });
                  openPostOffice(targetId);
                },
              }) : null,
            ]),
          ]);
        })
      : [h('div', { className: 'isl-hint', textContent: '邮筒里暂时还没有明信片，来做第一个写信的人吧～' })];

    modalBodyEl.replaceChildren(
      composeCard,
      h('div', { id: 'islMailInboxCard', className: 'isl-box-card' }, [mailListHeader, ...mailNodes])
    );
  }

  // ==================== 🛠️ 村长极简管理台 (/?mayor=1) ====================

  async function openMayorModal() {
    openModalShell('mayor', '🛠️ 村长极简直传后台', (root) => {
      const keyInput = h('input', { type: 'password', id: 'islMayorKeyInput', className: 'isl-input', value: appState.mayorKey, placeholder: '输入 MAYOR_KEY（本地查看 data/island/mayor_key.txt）' });
      const panelHost = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } });

      async function loadDash() {
        saveMayorKey(keyInput.value);
        panelHost.replaceChildren(h('div', { className: 'isl-hint', textContent: '校验密钥并拉取全岛数据…' }));
        const res = await apiFetch('./api/island/mayor/dashboard');
        if (!res.ok) {
          panelHost.replaceChildren(h('div', { className: 'isl-err', textContent: res.data?.error || '村长密钥无效' }));
          return;
        }
        const { config, houses, wishes } = res.data;

        // 1. Moderation mode switch
        const modCard = h('div', { className: 'isl-box-card' }, [
          h('div', { className: 'isl-row', style: { justifyContent: 'space-between' } }, [
            h('strong', { textContent: config.forceModeration ? '🔒 当前：强制先审后发' : '🚀 当前：100 条内自动直发（超出后自动转待审）' }),
            h('button', {
              type: 'button',
              id: 'islMayorModerationBtn',
              className: 'isl-btn sm warm',
              textContent: config.forceModeration ? '切回自动直发' : '开启强制先审',
              onClick: async () => {
                await apiFetch('./api/island/mayor/moderation-mode', {
                  method: 'POST',
                  body: JSON.stringify({ forceModeration: !config.forceModeration }),
                });
                loadDash();
              },
            }),
          ]),
        ]);

        // 2. Direct .glb delivery card
        const houseSel = h('select', { id: 'islMayorDeliverHouse', className: 'isl-select' }, houses.map((h0) => h('option', { value: h0.id, textContent: `#${h0.id} ${h0.fishName}` })));
        const targetSel = h('select', { id: 'islMayorDeliverTarget', className: 'isl-select' }, [
          h('option', { value: 'prop', textContent: '🪑 放进家居槽位 (Custom Prop)' }),
          h('option', { value: 'host', textContent: '🐟 替换守屋角色 (Custom Host)' }),
        ]);
        const slotSel = h('select', { id: 'islMayorDeliverSlot', className: 'isl-select' }, SLOT_OPTIONS.map((s) => h('option', { value: s.id, textContent: s.label })));
        const scaleInput = h('input', { type: 'number', id: 'islMayorDeliverScale', className: 'isl-input', value: '1.0', step: '0.1', min: '0.25', max: '3.0' });
        const rotInput = h('input', { type: 'number', id: 'islMayorDeliverRotY', className: 'isl-input', value: '0', step: '0.2' });
        const labelInput = h('input', { type: 'text', id: 'islMayorDeliverLabel', className: 'isl-input', value: '村长定制摆件', placeholder: '件名' });
        const noteInput = h('input', { type: 'text', id: 'islMayorDeliverNote', className: 'isl-input', placeholder: '随寄送达明信片附言（可选）' });
        const deliverMsg = h('div', { className: 'hide' });
        const glbInput = h('input', {
          type: 'file',
          id: 'islMayorDeliverFile',
          accept: '.glb,model/gltf-binary',
          onChange: async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            appState.pendingMayorGlb = await readFileAsBase64(f);
            showToast(`已选中 ${f.name}`);
          },
        });

        const deliverCard = h('div', { className: 'isl-box-card' }, [
          h('strong', { textContent: '📦 直传粗糙 .glb 至指定门牌（自动同步寄送达明信片）' }),
          deliverMsg,
          h('div', { className: 'isl-row' }, [
            h('div', { style: { flex: '1', minWidth: '140px' } }, [houseSel]),
            h('div', { style: { flex: '1', minWidth: '140px' } }, [targetSel]),
            h('div', { style: { flex: '1', minWidth: '140px' } }, [slotSel]),
          ]),
          h('div', { className: 'isl-row' }, [
            h('div', { className: 'isl-field', style: { flex: '1' } }, [h('label', { textContent: '缩放' }), scaleInput]),
            h('div', { className: 'isl-field', style: { flex: '1' } }, [h('label', { textContent: 'rotY' }), rotInput]),
            h('div', { className: 'isl-field', style: { flex: '2' } }, [h('label', { textContent: '显示名称' }), labelInput]),
          ]),
          noteInput,
          glbInput,
          h('button', {
            type: 'button',
            id: 'islMayorDeliverBtn',
            className: 'isl-btn primary',
            textContent: '🚀 立即直传交付',
            onClick: async () => {
              deliverMsg.className = 'hide';
              if (!appState.pendingMayorGlb) {
                deliverMsg.className = 'isl-err';
                deliverMsg.textContent = '请先选择 .glb 文件';
                return;
              }
              const r = await apiFetch(`./api/island/mayor/houses/${encodeURIComponent(houseSel.value)}/deliver-glb`, {
                method: 'POST',
                body: JSON.stringify({
                  target: targetSel.value,
                  slot: slotSel.value,
                  scale: Number(scaleInput.value) || 1,
                  rotY: Number(rotInput.value) || 0,
                  label: labelInput.value.trim(),
                  note: noteInput.value.trim(),
                  glbBase64: appState.pendingMayorGlb,
                }),
              });
              if (!r.ok) {
                deliverMsg.className = 'isl-err';
                deliverMsg.textContent = r.data?.error || '投递失败';
                return;
              }
              deliverMsg.className = 'isl-ok';
              deliverMsg.textContent = `✅ 已交付到 #${houseSel.value} 并自动往该住户鱼邮筒投递通知明信片！`;
              loadOverview();
            },
          }),
        ]);

        // 3. Resident quick reset & hide controls + wishes list
        const wishCard = h('div', { className: 'isl-box-card' }, [
          h('strong', { textContent: `🎟️ 前 100 户心愿单（${wishes.length} 条）` }),
          ...(wishes.length
            ? wishes.map((w) => h('div', { className: 'isl-hint', textContent: `#${w.houseId} ${w.fishName} [${w.wishType}] (${w.status})：${w.description}` }))
            : [h('div', { className: 'isl-hint', textContent: '暂无 3D 心愿单。' })]),
        ]);

        const houseCtrlCard = h('div', { className: 'isl-box-card' }, [
          h('strong', { textContent: `🏘️ 全岛住户运维（${houses.length} 户）` }),
          ...houses.map((h0) => h('div', { className: 'isl-row', style: { justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid #edf3fc' } }, [
            h('span', { textContent: `#${h0.id} ${h0.fishName}${h0.hidden ? ' [已隐藏]' : ''}` }),
            h('div', { className: 'isl-row' }, [
              h('button', {
                type: 'button',
                className: 'isl-btn sm',
                textContent: '重置回标准版',
                onClick: async () => {
                  await apiFetch(`./api/island/mayor/houses/${h0.id}/reset-standard`, { method: 'POST', body: '{}' });
                  loadDash();
                  loadOverview();
                },
              }),
              h('button', {
                type: 'button',
                className: 'isl-btn sm',
                textContent: h0.hidden ? '恢复显示' : '隐藏房屋',
                onClick: async () => {
                  await apiFetch(`./api/island/mayor/houses/${h0.id}/toggle-hidden`, { method: 'POST', body: '{}' });
                  loadDash();
                  loadOverview();
                },
              }),
              h('button', {
                type: 'button',
                className: 'isl-btn sm warm',
                textContent: '重置回家口令',
                onClick: async () => {
                  const r = await apiFetch(`./api/island/mayor/houses/${h0.id}/reset-pin`, { method: 'POST', body: '{}' });
                  showToast(`#${h0.id} 新口令：${r.data?.newPin || '已重置'}`, 5000);
                },
              }),
            ]),
          ])),
        ]);

        panelHost.replaceChildren(modCard, deliverCard, wishCard, houseCtrlCard);
      }

      root.appendChild(h('div', { className: 'isl-row' }, [
        h('div', { style: { flex: '1' } }, [keyInput]),
        h('button', { type: 'button', id: 'islMayorLoadBtn', className: 'isl-btn primary', textContent: '🔑 载入后台', onClick: loadDash }),
      ]));
      root.appendChild(panelHost);
      if (appState.mayorKey) loadDash();
    });
  }

  // ==================== Boot & Public Bridge ====================

  function bindGlobalUi() {
    document.getElementById('islRandomBtn')?.addEventListener('click', visitRandomHouse);
    document.getElementById('islClaimBtn')?.addEventListener('click', () => openClaimModal(null));
    document.getElementById('islMyBadge')?.addEventListener('click', () => {
      if (appState.auth?.houseId) openHouseCard(appState.auth.houseId);
      else openLoginModal();
    });
    document.getElementById('islLoginBtn')?.addEventListener('click', openLoginModal);
    document.getElementById('islRosterBtn')?.addEventListener('click', openRosterModal);
    document.getElementById('islandExitPill')?.addEventListener('click', returnToPanorama);
    document.querySelectorAll('#islLightSwitch [data-light-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-light-mode') || 'day';
        appState.lightingMode = mode;
        document.querySelectorAll('#islLightSwitch [data-light-mode]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        document.body.classList.toggle('island-night', mode === 'night');
        document.body.classList.toggle('island-sunset', mode === 'sunset');
        window.__ISLAND_3D_STAGE?.setLightingMode?.(mode);
      });
    });
  }

  async function boot() {
    bindGlobalUi();
    bindParallaxEvents();
    layoutParallaxStage(true);
    startParallaxLoop();

    const q = new URLSearchParams(location.search);
    const pathMatch = location.pathname.match(/^\/(\d{3})\/?$/);
    const initialHouse = normalizeHouseId(q.get('house') || (pathMatch ? pathMatch[1] : ''));

    await loadOverview();
    if (!initialHouse) {
      await tryActivate3dStage();
    }

    if (q.get('mayor') === '1' && !initialHouse) {
      openMayorModal();
    }
    if (initialHouse) {
      await enterHouse(initialHouse);
    }
  }

  window.__ISLAND_APP = {
    enterHouse,
    openHouseCard,
    openPostOffice,
    openRosterModal,
    openDecorModal,
    openClaimModal,
    openLoginModal,
    openMayorModal,
    returnToPanorama,
    getState: () => appState,
    onHouseStatsUpdated: (houseId, nextStats) => {
      const target = appState.overview.houses.find((x) => x.id === houseId);
      if (target && nextStats) target.stats = nextStats;
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
