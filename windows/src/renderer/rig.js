/**
 * 大肥鱼 Live2D Windows Desktop Pet Thin Shell (`src/renderer/rig.js`)
 *
 * Imports the single canonical core shared with Android WebView:
 * - `../core/engine.js` (Zero-SDK WebGL2 deformable mesh & multi-region Stencil engine)
 * - `../core/physics.js` (2nd-order spring-damper ODE physics & One-Euro gaze filter)
 * - `../core/rig-kernel.js` (27-part mesh/blink/FK/Stencil/expression/4-zone kernel)
 *
 * Owns ONLY Windows Electron v2 platform UI & IPC:
 * - 4-zone touch quotes & reactions, double-click quick pill bar, 4-snack feeding FX
 * - Pet chatter, phone sync, rest and optional walks
 * - Collapsible Live2D Debug Inspector Drawer (`Show Mesh`, `Layer Split`, sliders)
 * - Per-pixel alpha-contour mouse click-through & `window.__PET_API__` diagnostics
 */
import { Live2DEngine } from '../core/engine.js';
import { PetPhysicsSystem, OneEuroFilter, clamp } from '../core/physics.js';
import {
  Live2DRigKernel,
  EXPRESSIONS,
  evaluateChoreography,
  NaturalBlinkController,
  loadManifestAndLayers,
  lerp,
  smoothstep,
} from '../core/rig-kernel.js';
import { PetSfx } from './sfx.js';
import { initLife } from './life.js';

// v2 Zone Quotes, Feed Catalog & Idle Meme / CoT Thought Pools (all <= 35 chars)
const ZONE_QUOTES = {
  head_top: [
    '呆毛都被你摸翘啦，算你手感不错~',
    '呜…再揉头顶，算力都要融化了啦',
    '哼，只准主人这样摸呆毛哦~',
  ],
  cheeks: [
    '别随便戳脸颊！算力都要被戳散了…',
    '哼！鼓腮帮子给你看，不许戳第二下！',
    '脸颊软归软，可不是给你当解压球的！',
  ],
  whale_tail: [
    '呀！尾巴不是给你当手柄拽的！',
    '哇啊！左鲸尾超敏感的，快松手啦！',
    '唔呀！再拽尾巴我就用尾鳍拍你咯！',
  ],
  belly: [
    '摸围裙上的小鲸鱼算你通关~',
    '嘿嘿，肚子不许乱挠，会笑出泡泡的！',
    '小鲸鱼徽章蹭蹭，今天顺顺利利~',
  ],
};

const FEED_META = {
  rice: { id: 'rice', name: '白米饭', emoji: '🍚', quote: '这是补充算力，怎么能叫贪吃！' },
  fish: { id: 'fish', name: '小鱼干', emoji: '🐟', quote: '小鱼干最香了！才、才不是专门等你的~' },
  token: { id: 'token', name: '蓝色 Token', emoji: '💎', quote: '满血蓝色 Token！今天思路直接起飞~' },
  cola: { id: 'cola', name: '冰阔落', emoji: '🥤', quote: '吨吨吨…冰阔落冒泡泡，鼻子好痒！' },
};

const IDLE_MEME_QUOTES = [
  '桌角这块阳光，刚好够我趴下~',
  '我的呆毛是不是又翘起来了？',
  '双击我就能投喂、唠嗑或去小屋玩啦~',
  '要不要比一比，谁先眨眼？',
];

const IDLE_COT_THOUGHTS = [
  '一条、两条……数着数着，怎么都变成小鱼干了？',
  '我想练练甩尾巴，别笑哦。',
  '冰箱里是不是还有一包小鱼干……',
  '我要在桌角给自己画一片海。',
];

const runtimeErrors = [];
window.addEventListener('error', (e) => {
  runtimeErrors.push(String(e.message || e.error || 'Unknown error'));
});
window.addEventListener('unhandledrejection', (e) => {
  runtimeErrors.push(String(e.reason || 'Unhandled rejection'));
});

async function main() {
  const boot = window.petBridge
    ? await window.petBridge.getBootInfo()
    : {
        config: { scale: 1, opacity: 1, focusMode: false, fullClickThrough: false, locked: false },
        inspectorOpen: false,
        rigBaseUrl: '../../assets/parts/',
        rigDir: 'assets/parts',
        isSeed: false,
        smokeTest: false,
      };

  const canvas = document.getElementById('gl-canvas');
  const canvasWrap = document.getElementById('canvas-wrap');
  const petStage = document.getElementById('pet-stage');
  const inspectorDrawer = document.getElementById('inspector-drawer');
  const cloudBubble = document.getElementById('cloud-bubble');
  const bubbleTextEl = document.getElementById('bubble-text');
  const sleepZzzEl = document.getElementById('sleep-zzz');
  const foodFxLayer = document.getElementById('food-fx-layer');
  const quickPillBar = document.getElementById('quick-pill-bar');
  const feedTray = document.getElementById('feed-tray');
  const chatPopover = document.getElementById('chat-popover');
  const lifeCard = document.getElementById('life-card');
  const chatReplyText = document.getElementById('chat-reply-text');
  const chatReplyNote = document.getElementById('chat-reply-note');
  const chatModeTag = document.getElementById('chat-mode-tag');
  const chatBackendSelect = document.getElementById('chat-backend');
  const chatSend = document.getElementById('btn-chat-send');
  const chatCancel = document.getElementById('btn-chat-cancel');
  const chatSettingsButton = document.getElementById('btn-chat-settings');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const chatSettingsPanel = document.getElementById('chat-settings-panel');
  const cfgApiBase = document.getElementById('cfg-api-base');
  const cfgApiKey = document.getElementById('cfg-api-key');
  const cfgApiModel = document.getElementById('cfg-api-model');
  const chatSettingsMsg = document.getElementById('chat-settings-msg');
  let pendingChat = null;
  let chatRequestId = 0;
  let switchingChatBackend = false;
  const toastPill = document.getElementById('toast-pill');
  const fpsBadge = document.getElementById('fps-badge');
  const rigMetaLine = document.getElementById('rig-meta-line');
  const partsCountEl = document.getElementById('parts-count');
  const layerListEl = document.getElementById('layer-list');

  const engine = new Live2DEngine(canvas);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (boot.smokeTest) return;
    try {
      const key = 'dafeiyu_webgl_lost_reload_ts';
      const now = Date.now();
      const prev = Number(sessionStorage.getItem(key) || 0);
      if (!prev || now - prev > 15000) {
        sessionStorage.setItem(key, String(now));
        setTimeout(() => window.location.reload(), 600);
      }
    } catch {
      setTimeout(() => window.location.reload(), 600);
    }
  });
  const physics = new PetPhysicsSystem();
  const blinkCtrl = new NaturalBlinkController(8.4);
  const sfx = new PetSfx();

  // Stage <-> Pet Canvas decoupled layout state (CSS variables on #pet-stage)
  let rigInitialized = false;
  const initScale = clamp(Number(boot.config && boot.config.scale) || 1.0, 0.15, 2.0);
  const defaultPetW = Math.max(54, Math.round(360 * initScale));
  const defaultPetH = Math.max(69, Math.round(460 * initScale));
  let currentLayout = {
    petW: boot.petW ?? (boot.layout && boot.layout.petW) ?? defaultPetW,
    petH: boot.petH ?? (boot.layout && boot.layout.petH) ?? defaultPetH,
    stageW: boot.stageW ?? (boot.layout && boot.layout.stageW) ?? Math.max(defaultPetW + 40, 288),
    stageH: boot.stageH ?? (boot.layout && boot.layout.stageH) ?? (defaultPetH + 96),
    stageTopPad: boot.stageTopPad ?? (boot.layout && boot.layout.stageTopPad) ?? 96,
    bubbleShiftX: boot.bubbleShiftX ?? (boot.layout && boot.layout.bubbleShiftX) ?? 0,
  };

  function applyBubbleClampedShift() {
    const stageW = petStage.clientWidth || currentLayout.stageW || 288;
    const rawShift = Number(currentLayout.bubbleShiftX) || 0;
    const measuredW = cloudBubble.offsetWidth || Math.min(244, Math.max(120, stageW - 28));
    const maxShift = Math.max(0, Math.floor((stageW - measuredW) / 2) - 14);
    const applied = clamp(rawShift, -maxShift, maxShift);
    petStage.style.setProperty('--bubble-shift-x-applied', `${Math.round(applied)}px`);
    const tailLimit = Math.max(0, Math.floor(measuredW / 2) - 20);
    const tailOffset = clamp(-applied, -tailLimit, tailLimit);
    petStage.style.setProperty('--bubble-tail-offset', `${Math.round(tailOffset)}px`);
  }

  function applyStageLayout(nextLayout) {
    if (!nextLayout) return;
    const prevPetW = currentLayout.petW;
    const prevPetH = currentLayout.petH;
    if (typeof nextLayout.petW === 'number' && Number.isFinite(nextLayout.petW)) currentLayout.petW = nextLayout.petW;
    if (typeof nextLayout.petH === 'number' && Number.isFinite(nextLayout.petH)) currentLayout.petH = nextLayout.petH;
    if (typeof nextLayout.stageW === 'number' && Number.isFinite(nextLayout.stageW)) currentLayout.stageW = nextLayout.stageW;
    if (typeof nextLayout.stageH === 'number' && Number.isFinite(nextLayout.stageH)) currentLayout.stageH = nextLayout.stageH;
    if (typeof nextLayout.stageTopPad === 'number' && Number.isFinite(nextLayout.stageTopPad)) currentLayout.stageTopPad = nextLayout.stageTopPad;
    if (typeof nextLayout.bubbleShiftX === 'number' && Number.isFinite(nextLayout.bubbleShiftX)) currentLayout.bubbleShiftX = nextLayout.bubbleShiftX;

    petStage.style.setProperty('--pet-w', `${currentLayout.petW}px`);
    petStage.style.setProperty('--pet-h', `${currentLayout.petH}px`);
    petStage.style.setProperty('--stage-w', `${currentLayout.stageW}px`);
    petStage.style.setProperty('--stage-h', `${currentLayout.stageH}px`);
    petStage.style.setProperty('--stage-top-pad', `${currentLayout.stageTopPad}px`);
    petStage.style.setProperty('--bubble-shift-x', `${currentLayout.bubbleShiftX}px`);
    petStage.classList.toggle('compact-stage', currentLayout.stageW <= 310);

    engine.resize();
    applyBubbleClampedShift();
    if (rigInitialized && (prevPetW !== currentLayout.petW || prevPetH !== currentLayout.petH)) {
      stepSimulation(0.001, 0);
      refreshAlphaMask();
    }
  }

  applyStageLayout(currentLayout);

  // One-Euro filters for butter-smooth, restrained cursor gaze tracking
  const gazeFilterX = new OneEuroFilter(1.4, 0.035, 1.0);
  const gazeFilterY = new OneEuroFilter(1.4, 0.035, 1.0);

  // Load canonical rig_manifest.json + all 27 RGBA layers via shared kernel loader
  const loaded = await loadManifestAndLayers(engine, boot.rigBaseUrl);
  const { manifest, loadedLayers, aliasMap, missingTextures, getLayer } = loaded;
  if (loaded.errors.length) {
    runtimeErrors.push(...loaded.errors);
  }

  const rigKernel = new Live2DRigKernel({ engine, manifest, loadedLayers, aliasMap });
  const { aspect, raw: A } = rigKernel.anchors;

  partsCountEl.textContent = String(loadedLayers.length);
  rigMetaLine.textContent = `大肥鱼正式件 (统一内核) · ${loadedLayers.length} 层 · WebGL2 Stencil ${engine.stencilBits}bit`;

  // Populate layer toggle list in Inspector Drawer
  const uiLayers = [...loadedLayers].filter((x) => !x.def.hideInList).reverse();
  for (const { def, layer } of uiLayers) {
    const row = document.createElement('label');
    row.className = 'layer-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = layer.visible;
    cb.addEventListener('change', () => {
      layer.visible = cb.checked;
      if (def.linkedIds) {
        for (const lid of def.linkedIds) {
          const linked = getLayer(lid);
          if (linked) linked.visible = cb.checked;
        }
      }
    });
    const nameSpan = document.createElement('span');
    nameSpan.className = 'layer-name';
    nameSpan.textContent = def.label || def.id;
    const gridSpan = document.createElement('span');
    gridSpan.className = 'layer-grid';
    gridSpan.textContent = `${def.cols || 20}×${def.rows || 20}`;
    row.append(cb, nameSpan, gridSpan);
    layerListEl.appendChild(row);
  }

  // Live rig parameter state
  const state = {
    headX: 0, headY: 0, headZ: 0,
    eyeL: 1, eyeR: 1,
    gazeX: 0, gazeY: 0,
    browY: 0, browAng: 0, browForm: 0, browAsym: 0,
    mouthOpen: 0, mouthPout: 0, mouthSurp: 0,
    blush: 0.14, pupilScale: 1.0, smileSquint: 0.0,
    bodyX: 0, bodyZ: 0,
    breath: 0.5,
    physicsStrength: 1.0,
    earDrop: 0.0,
    wind: 0.0,
    explodeTarget: 0.0,
  };
  const target = { ...state };

  let petConfig = { ...boot.config };
  sfx.setMuted(!!petConfig.sfxMuted);
  sfx.setFocusMode(!!petConfig.focusMode);

  let isInspectorOpen = !!boot.inspectorOpen;
  let activeOverlay = null; // null | 'quickbar' | 'chat' | 'life'
  let statusState = boot.status?.expression || 'idle';
  let phone = boot.status?.companion;
  let napUntil = 0;
  let lastRhythmCheck = 0;
  let activeExpr = 'idle';
  let activeMotion = null;
  let motionTime = 0;
  let manualOverride = false;
  let simTime = 0;

  // v2 Alive States: Chew, Talk Lip-Sync, Auto-Sleep, Fullscreen Pause, Patrol Walk, Idle Chatter
  let chewTimer = 0;
  let talkTimer = 0;
  let isSleeping = false;
  let fullscreenPaused = false;
  let patrolWalking = false;
  let patrolDir = 0;
  let lastUserInteractTs = performance.now();
  let reactionResetTimer = null;
  let idleChatterCooldown = 48.0; // Strictly >= 45s
  let idleChatterCount = 0;
  let lastZoneTriggered = null;
  let lastFeedResult = null;
  let lastChatResult = null;
  let activeFoodFx = []; // { el, t, dur, x0, y0, x1, y1 }

  // Restrained cursor gaze state (decays gently toward center when mouse is idle)
  let rawGazeTarget = { x: 0, y: 0 };
  let gazeOverride = null;
  let loopPaused = false;
  let lastCursorMoveTs = performance.now();
  let lastScreenCursor = { x: -1, y: -1 };

  // Cloud bubble & toast state
  let bubbleHideTimer = null;
  let toastHideTimer = null;
  let bubbleVisible = false;
  let bubbleText = '';
  let bubbleIsCot = false;
  let lastPhoneEvent = null;

  function hideBubble() {
    if (bubbleHideTimer) {
      clearTimeout(bubbleHideTimer);
      bubbleHideTimer = null;
    }
    bubbleVisible = false;
    bubbleText = '';
    bubbleIsCot = false;
    cloudBubble.classList.remove('visible', 'cot-thought');
    cloudBubble.setAttribute('aria-hidden', 'true');
  }

  function showBubble(text, durationMs = 6000, opts = {}) {
    if (petConfig.focusMode || !text) {
      hideBubble();
      return;
    }
    if (bubbleHideTimer) {
      clearTimeout(bubbleHideTimer);
      bubbleHideTimer = null;
    }
    bubbleText = text;
    bubbleIsCot = !!opts.isCot;

    bubbleTextEl.textContent = text;
    cloudBubble.classList.toggle('cot-thought', bubbleIsCot);

    bubbleVisible = true;
    cloudBubble.classList.add('visible');
    cloudBubble.setAttribute('aria-hidden', 'false');
    applyBubbleClampedShift();
    if (durationMs > 0 && !loopPaused) {
      bubbleHideTimer = setTimeout(() => hideBubble(), durationMs);
    }
  }

  function showToast(msg) {
    if (!msg) return;
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastPill.textContent = msg;
    toastPill.classList.add('visible');
    toastPill.setAttribute('aria-hidden', 'false');
    toastHideTimer = setTimeout(() => {
      toastPill.classList.remove('visible');
      toastPill.setAttribute('aria-hidden', 'true');
    }, 2400);
  }

  function setExpression(name) {
    if (!EXPRESSIONS[name]) return;
    activeExpr = name;
    manualOverride = false;
    const preset = EXPRESSIONS[name];
    for (const [k, v] of Object.entries(preset)) {
      target[k] = v;
    }
    physics.impulseExpression(name);
    document.querySelectorAll('#expr-buttons .chip-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.expr === name);
    });
  }

  function scheduleReactionRevert(delayMs = 2800) {
    if (reactionResetTimer) clearTimeout(reactionResetTimer);
    if (loopPaused) return;
    reactionResetTimer = setTimeout(() => {
      reactionResetTimer = null;
      if (!isSleeping && !manualOverride) {
        const baseExpr = EXPRESSIONS[statusState] ? statusState : 'idle';
        setExpression(baseExpr);
      }
    }, delayMs);
  }

  let vignette = null;
  function triggerMotion(name) {
    if (['scratch','giggle','peek','tap','greet','existential','wake'].includes(name)) {
      vignette = { name, time: 0 };
      activeMotion = null;
      return;
    }
    vignette = null;
    if (activeMotion === name && (name === 'breeze' || name === 'tailwag')) {
      activeMotion = null;
      document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => b.classList.remove('active'));
      return;
    }
    activeMotion = name;
    motionTime = 0;
    if (name === 'pat') {
      physics.impulsePat();
    }
    document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.motion === name);
    });
  }

  // ---------------------------------------------------------------------------
  // Auto-Sleep (Module 4.1)
  // ---------------------------------------------------------------------------
  const btnDebugSleep = document.getElementById('btn-debug-sleep');
  const btnDebugFeed = document.getElementById('btn-debug-feed');

  function setIdleSleep(sleeping, opts = {}) {
    const next = !!sleeping;
    if (isSleeping === next) return;
    isSleeping = next;
    vignette = null;
    sleepZzzEl.classList.toggle('hidden', !isSleeping);
    if (btnDebugSleep) btnDebugSleep.classList.toggle('active', isSleeping);
    if (isSleeping) {
      if (reactionResetTimer) {
        clearTimeout(reactionResetTimer);
        reactionResetTimer = null;
      }
      activeMotion = null;
      setExpression('sleepy');
      if (!opts.keepBubble) hideBubble();
    } else {
      lastUserInteractTs = performance.now();
      const baseExpr = EXPRESSIONS[statusState] ? statusState : 'idle';
      setExpression(baseExpr);
      triggerMotion('nod');
      if (!opts.silent) {
        sfx.play('wake');
        if (opts.wakeText) {
          showBubble(opts.wakeText, 3200);
        }
      }
    }
    window.petBridge?.rest?.(isSleeping, !sleepZzzEl.classList.contains('hidden'));
  }

  function markUserInteract(wakeText = '') {
    window.petBridge?.touch?.();
    vignette = null;
    if (phone?.activity === 'sleep') phone = null;
    lastUserInteractTs = performance.now();
    if (isSleeping) {
      setIdleSleep(false, { wakeText });
    }
  }

  // ---------------------------------------------------------------------------
  // Exact Manifest UV <-> Canvas Projection & 4-Zone Hitbox Classification
  // ---------------------------------------------------------------------------
  function manifestUVToCanvasPoint(u, v) {
    const cr = canvas.getBoundingClientRect();
    const mx = (u * 2.0 - 1.0) * aspect;
    const my = 1.0 - v * 2.0;
    const [nu, nv] = engine.projectPoint(mx, my, 0, engine.computeMVP());
    return {
      x: cr.left + nu * cr.width,
      y: cr.top + nv * cr.height,
    };
  }

  function canvasPointToManifestUV(clientX, clientY) {
    const cr = canvas.getBoundingClientRect();
    if (cr.width <= 0 || cr.height <= 0) return { u: 0.5, v: 0.5 };
    const nx = (clientX - cr.left) / cr.width;
    const ny = (clientY - cr.top) / cr.height;
    const [mx, my] = engine.unprojectViewportPoint(nx, ny, engine.computeMVP());
    return {
      u: (mx / aspect + 1.0) * 0.5,
      v: (1.0 - my) * 0.5,
    };
  }

  function classifyHitZone(u, v) {
    return rigKernel.classifyZone(u, v);
  }

  function getZoneScreenPoint(zone) {
    const [u, v] = rigKernel.getZoneAnchorUV(zone);
    const pt = manifestUVToCanvasPoint(u, v);
    return { x: Math.round(pt.x), y: Math.round(pt.y), u, v };
  }

  function pickQuote(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function triggerZoneReaction(zone) {
    markUserInteract();
    const validZone = ZONE_QUOTES[zone] ? zone : 'head_top';
    const quote = pickQuote(ZONE_QUOTES[validZone]);
    lastZoneTriggered = { zone: validZone, quote, ts: Date.now() };

    if (validZone === 'head_top') {
      physics.impulseHeadPat();
      triggerMotion('pat');
      sfx.play('pat');
      showBubble(quote, 3600);
      scheduleReactionRevert(2400);
    } else if (validZone === 'cheeks') {
      physics.impulsePokeCheek();
      activeMotion = null;
      setExpression('pout');
      sfx.play('poke');
      showBubble(quote, 3800);
      scheduleReactionRevert(3000);
    } else if (validZone === 'whale_tail') {
      physics.impulseTailPull();
      setExpression('surprised');
      triggerMotion('tail_startle');
      sfx.play('startle');
      showBubble(quote, 3800);
      scheduleReactionRevert(2800);
    } else {
      physics.impulseBellyHop();
      triggerMotion('belly_happy');
      sfx.play('giggle');
      showBubble(quote, 3600);
      scheduleReactionRevert(2600);
    }
    return { zone: validZone, quote, expression: activeExpr, motion: activeMotion };
  }

  // ---------------------------------------------------------------------------
  // Quick Feeding (Module 1.2)
  // ---------------------------------------------------------------------------
  function spawnFoodArc(emoji) {
    const mouthU = A.mouth ? A.mouth[0] : 0.523;
    const mouthV = A.mouth ? A.mouth[1] : 0.453;
    const dst = manifestUVToCanvasPoint(mouthU, mouthV);
    const stageRect = petStage.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    const scaleFactor = clamp((cr.height || currentLayout.petH) / 460, 0.36, 1.3);
    const x1 = dst.x - stageRect.left;
    const y1 = dst.y - stageRect.top;
    const x0 = Math.min(stageRect.width - 18, x1 + Math.round(88 * scaleFactor));
    const y0 = Math.min(stageRect.height - 14, y1 + Math.round(108 * scaleFactor));
    const arcH = Math.round(58 * scaleFactor);

    const el = document.createElement('div');
    el.className = 'food-arc-item';
    el.textContent = emoji;
    el.style.fontSize = `${Math.round(26 * clamp((cr.height || currentLayout.petH) / 460, 0.58, 1.2))}px`;
    el.style.left = `${x0}px`;
    el.style.top = `${y0}px`;
    foodFxLayer.appendChild(el);
    activeFoodFx.push({ el, t: 0, dur: 0.72, x0, y0, x1, y1, arcH });
  }

  function stepFoodFx(dt) {
    if (activeFoodFx.length === 0) return;
    const next = [];
    for (const fx of activeFoodFx) {
      fx.t += dt;
      const p = clamp(fx.t / fx.dur, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2);
      const x = lerp(fx.x0, fx.x1, ease);
      const arcY = Math.sin(p * Math.PI) * (fx.arcH || 58);
      const y = lerp(fx.y0, fx.y1, ease) - arcY;
      const scale = p < 0.72 ? lerp(1.15, 0.95, p / 0.72) : lerp(0.95, 0.25, (p - 0.72) / 0.28);
      const opacity = p < 0.78 ? 1.0 : lerp(1.0, 0.0, (p - 0.78) / 0.22);
      fx.el.style.left = `${x.toFixed(1)}px`;
      fx.el.style.top = `${y.toFixed(1)}px`;
      fx.el.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(2)})`;
      fx.el.style.opacity = opacity.toFixed(2);
      if (p >= 1) {
        fx.el.remove();
      } else {
        next.push(fx);
      }
    }
    activeFoodFx = next;
  }

  async function feedPet(itemId = 'fish') {
    markUserInteract();
    const meta = FEED_META[itemId] || FEED_META.fish;
    if (activeOverlay === 'quickbar') openOverlay(null);

    spawnFoodArc(meta.emoji);
    chewTimer = 2.2;
    physics.impulseFeedBounce();
    sfx.play('feed');
    showBubble(meta.quote, 4200);

    let persisted = { todayFeeds: (petConfig.todayFeeds || 0) + 1, intimacy: (petConfig.intimacy || 0) + 1 };
    if (window.petBridge && typeof window.petBridge.recordFeed === 'function') {
      try {
        const res = await window.petBridge.recordFeed(meta.id);
        if (res && res.ok) {
          persisted = res;
          petConfig.todayFeeds = res.todayFeeds;
          petConfig.intimacy = res.intimacy;
        }
      } catch {}
    }
    lastFeedResult = { itemId: meta.id, quote: meta.quote, ...persisted, ts: Date.now() };
    return lastFeedResult;
  }

  // ---------------------------------------------------------------------------
  // v2 Overlays: Double-Click Quick Pill Bar, Quick-Chat Popover, Room
  // ---------------------------------------------------------------------------
  function openOverlay(mode) {
    const valid = ['quickbar', 'chat', 'life'];
    const next = valid.includes(mode) ? mode : null;
    if (activeOverlay === 'chat' && next !== 'chat') cancelPendingChat();
    activeOverlay = next;

    quickPillBar.classList.toggle('hidden', next !== 'quickbar');
    if (next !== 'quickbar') {
      feedTray.classList.add('hidden');
      document.getElementById('pill-feed').classList.remove('active');
    }
    chatPopover.classList.toggle('hidden', next !== 'chat');
    lifeCard.classList.toggle('hidden', next !== 'life');

    if (window.petBridge && typeof window.petBridge.setOverlayMode === 'function') {
      window.petBridge.setOverlayMode(next);
    }

    if (next === 'chat') {
      markUserInteract();
      syncChatConfigInputs();
      setTimeout(() => {
        try { chatInput.focus(); } catch {}
      }, 40);
    } else if (next === 'life') {
      markUserInteract();
      lifePanel.refresh();
    }
  }

  const lifePanel = initLife({ openOverlay });
  if (!boot.smokeTest) lifePanel.refresh();
  document.getElementById('pill-life').addEventListener('click', (e) => {
    e.stopPropagation();
    openOverlay('life');
  });
  document.getElementById('btn-chat-life').addEventListener('click', () => openOverlay('life'));

  document.getElementById('pill-feed').addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = feedTray.classList.toggle('hidden');
    e.currentTarget.classList.toggle('active', !isHidden);
    sfx.play('bubble');
  });

  document.querySelectorAll('#feed-tray .food-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      feedPet(btn.dataset.feed);
    });
  });

  document.getElementById('pill-chat').addEventListener('click', (e) => {
    e.stopPropagation();
    openOverlay('chat');
  });

  // Quick-Chat Popover bindings
  function paintChatReply(text, source = '', note = '') {
    chatReplyText.textContent = text;
    chatModeTag.textContent = source;
    chatModeTag.classList.toggle('hidden', !source);
    chatReplyNote.textContent = note;
    chatReplyNote.classList.toggle('hidden', !note);
  }

  function syncChatControls() {
    chatSend.disabled = Boolean(pendingChat) || switchingChatBackend;
    chatCancel.classList.toggle('hidden', !pendingChat);
    chatBackendSelect.disabled = switchingChatBackend || !window.petBridge;
  }

  function syncChatConfigInputs() {
    const dshSelected = petConfig.chatBackend === 'dsh';
    chatBackendSelect.value = dshSelected ? 'dsh' : 'default';
    chatSettingsButton.classList.toggle('hidden', dshSelected);
    if (dshSelected) chatSettingsPanel.classList.add('hidden');
    cfgApiBase.value = petConfig.chatApiBase || '';
    cfgApiModel.value = petConfig.chatModel || '';
    cfgApiKey.value = '';
    cfgApiKey.placeholder = petConfig.hasChatApiKey
      ? '已保存 Key（地址不变时可留空）'
      : 'API Key（留空则纯本地零消耗）';
    syncChatControls();
  }

  function showChatSettingsMsg(text, isErr) {
    chatSettingsMsg.textContent = text;
    chatSettingsMsg.classList.remove('hidden', 'ok', 'err');
    chatSettingsMsg.classList.add(isErr ? 'err' : 'ok');
  }

  chatSettingsButton.addEventListener('click', (e) => {
    e.stopPropagation();
    chatSettingsPanel.classList.toggle('hidden');
    chatSettingsMsg.classList.add('hidden');
    syncChatConfigInputs();
  });

  function cancelPendingChat() {
    if (!pendingChat) return;
    const { id } = pendingChat;
    pendingChat = null;
    syncChatControls();
    paintChatReply('已取消本轮对话。');
    window.petBridge?.cancelChat(id).catch(() => {});
  }

  chatCancel.addEventListener('click', cancelPendingChat);
  chatBackendSelect.addEventListener('change', async () => {
    const backend = chatBackendSelect.value;
    cancelPendingChat();
    switchingChatBackend = true;
    syncChatControls();
    try {
      const result = await window.petBridge.setChatBackend(backend);
      if (!result.ok) paintChatReply(result.error);
      else {
        petConfig = { ...petConfig, ...result };
        lastChatResult = null;
        paintChatReply(backend === 'dsh' ? '已选中本机 Harness。输入一句话开始对话。' : '已切回默认。');
      }
    } catch {
      paintChatReply('切换对话后端失败，请重试。');
    } finally {
      switchingChatBackend = false;
      syncChatConfigInputs();
    }
  });

  document.getElementById('btn-chat-close').addEventListener('click', (e) => {
    e.stopPropagation();
    openOverlay(null);
  });

  document.getElementById('btn-save-api').addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!window.petBridge) return;
    const payload = {
      chatApiBase: cfgApiBase.value.trim(),
      chatModel: cfgApiModel.value.trim(),
    };
    if (cfgApiKey.value.trim()) {
      payload.chatApiKey = cfgApiKey.value.trim();
    }
    const res = await window.petBridge.saveChatConfig(payload);
    if (!res || !res.ok) {
      showChatSettingsMsg((res && res.error) || '保存失败', true);
    } else {
      petConfig.chatApiBase = res.chatApiBase;
      petConfig.hasChatApiKey = res.hasChatApiKey;
      petConfig.chatModel = res.chatModel;
      syncChatConfigInputs();
      showChatSettingsMsg('已保存到本地（绝不上传仓库）', false);
    }
  });

  document.getElementById('btn-clear-api').addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!window.petBridge) return;
    const res = await window.petBridge.saveChatConfig({ chatApiBase: '', chatApiKey: '', chatModel: '' });
    if (res && res.ok) {
      petConfig.chatApiBase = '';
      petConfig.hasChatApiKey = false;
      petConfig.chatModel = '';
      syncChatConfigInputs();
      showChatSettingsMsg('已切回纯本地大肥鱼人设（$0.00）', false);
    }
  });

  async function submitChatMessage(rawText) {
    const text = String(rawText || '').trim().slice(0, 120);
    if (!text || pendingChat || switchingChatBackend) return null;
    markUserInteract();
    const backend = petConfig.chatBackend === 'dsh' ? 'dsh' : 'default';
    const request = { id: ++chatRequestId };
    pendingChat = request;
    lastChatResult = null;
    syncChatControls();
    paintChatReply(backend === 'dsh' ? '正在等待本机 DeepSeek Harness…' : '嗯…让我动动鱼脑瓜…');
    let res;
    try {
      res = window.petBridge
        ? await window.petBridge.sendChat(text, request.id, backend)
        : { ok: true, reply: '哼，本地大肥鱼收到啦~', mode: 'local', expression: 'waiting', motion: 'nod' };
    } catch {
      res = { ok: false, error: '桌宠对话服务暂时不可用，请重试。' };
    }
    if (pendingChat !== request) return null;
    pendingChat = null;
    syncChatControls();
    if (res && res.ok) {
      lastChatResult = res;
      const source = { dsh: '本机 DeepSeek Harness', api: '兼容接口', local: '本地人设', memory: '本机小本子' };
      paintChatReply(res.reply, source[res.mode], res.warning);
      talkTimer = clamp(1.3 + res.reply.length * 0.045, 1.4, 2.6);
      if (res.expression && EXPRESSIONS[res.expression]) {
        setExpression(res.expression);
        scheduleReactionRevert(3200);
      }
      if (res.motion) triggerMotion(res.motion);
      sfx.play('bubble');
      showBubble(res.reply, 4200);
      if (window.petBridge?.getLife && !boot.smokeTest) lifePanel.refresh();
    } else if (res && res.error) {
      paintChatReply(res.error);
    }
    return res;
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val || pendingChat || switchingChatBackend) return;
    chatInput.value = '';
    await submitChatMessage(val);
  });

  // Escape closes any active overlay cleanly (restoring focusable=false)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeOverlay) {
      openOverlay(null);
    }
  });

  // Bind Debug Inspector Controls
  const btnShowMesh = document.getElementById('btn-show-mesh');
  const btnLayerSplit = document.getElementById('btn-layer-split');
  const btnCloseInspector = document.getElementById('btn-close-inspector');
  const btnResetParams = document.getElementById('btn-reset-params');

  function setShowMesh(on) {
    engine.showMesh = !!on;
    btnShowMesh.classList.toggle('active', engine.showMesh);
  }

  function setLayerSplit(on) {
    state.explodeTarget = on ? 1.0 : 0.0;
    btnLayerSplit.classList.toggle('active', !!on);
  }

  btnShowMesh.addEventListener('click', () => setShowMesh(!engine.showMesh));
  btnLayerSplit.addEventListener('click', () => setLayerSplit(state.explodeTarget < 0.5));
  btnCloseInspector.addEventListener('click', () => {
    if (window.petBridge) window.petBridge.setInspectorOpen(false);
  });
  if (btnDebugSleep) {
    btnDebugSleep.addEventListener('click', () => setIdleSleep(!isSleeping));
  }
  if (btnDebugFeed) {
    btnDebugFeed.addEventListener('click', () => { feedPet('fish'); });
  }

  document.querySelectorAll('#expr-buttons .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => setExpression(btn.dataset.expr));
  });
  document.querySelectorAll('#motion-buttons .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => triggerMotion(btn.dataset.motion));
  });

  const sliderKeys = [
    'headX', 'headY', 'headZ',
    'eyeL', 'eyeR', 'gazeX', 'gazeY',
    'browForm', 'mouthOpen',
    'bodyX', 'bodyZ', 'breath', 'physicsStrength',
  ];
  const sliders = {};
  const valEls = {};
  for (const k of sliderKeys) {
    sliders[k] = document.getElementById('s-' + k);
    valEls[k] = document.getElementById('v-' + k);
    sliders[k].addEventListener('input', () => {
      const v = parseFloat(sliders[k].value);
      target[k] = v;
      state[k] = v;
      if (k === 'browForm') {
        target.browY = v * 0.45;
        target.browAng = v < 0 ? v * 0.65 : v * 0.25;
        state.browY = target.browY;
        state.browAng = target.browAng;
      }
      if (k !== 'physicsStrength') {
        manualOverride = true;
      }
    });
  }

  btnResetParams.addEventListener('click', () => {
    activeMotion = null;
    if (isSleeping) setIdleSleep(false, { silent: true });
    document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => b.classList.remove('active'));
    manualOverride = false;
    target.bodyX = 0;
    target.bodyZ = 0;
    target.physicsStrength = 1.0;
    state.physicsStrength = 1.0;
    setExpression('idle');
  });

  function syncSlidersUI() {
    if (!isInspectorOpen) return;
    for (const k of sliderKeys) {
      const v = state[k];
      if (document.activeElement !== sliders[k]) {
        sliders[k].value = v;
      }
      const dec = (k === 'headX' || k === 'headY' || k === 'headZ' || k === 'bodyX' || k === 'bodyZ') ? 1 : 2;
      valEls[k].textContent = v.toFixed(dec);
    }
  }

  function applyInspectorVisibility(open) {
    isInspectorOpen = !!open;
    inspectorDrawer.classList.toggle('hidden', !isInspectorOpen);
    if (isInspectorOpen) syncSlidersUI();
  }
  applyInspectorVisibility(isInspectorOpen);

  // ---------------------------------------------------------------------------
  // Per-Pixel Alpha-Contour Mouse Click-Through Buffer (incl. v2 interactive UI)
  // ---------------------------------------------------------------------------
  const MASK_W = 128;
  const MASK_H = 164;
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = MASK_W;
  alphaCanvas.height = MASK_H;
  const alphaCtx = alphaCanvas.getContext('2d', { willReadFrequently: true });
  let alphaPixels = new Uint8ClampedArray(MASK_W * MASK_H * 4);
  let lastAlphaRefreshTs = 0;
  let lastSentIgnore = null;

  function refreshAlphaMask() {
    if (canvas.width < 2 || canvas.height < 2) return;
    alphaCtx.clearRect(0, 0, MASK_W, MASK_H);
    alphaCtx.drawImage(canvas, 0, 0, MASK_W, MASK_H);
    alphaPixels = alphaCtx.getImageData(0, 0, MASK_W, MASK_H).data;
    lastAlphaRefreshTs = performance.now();
  }

  function pointInEl(el, clientX, clientY) {
    if (!el || el.classList.contains('hidden')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  function hitTestAt(clientX, clientY) {
    if (petConfig.fullClickThrough) {
      return { hit: false, alpha: 0, inInspector: false, inBubble: false, inOverlay: false, ignoreMouseEvents: true };
    }

    if (isInspectorOpen && pointInEl(inspectorDrawer, clientX, clientY)) {
      return { hit: true, alpha: 255, inInspector: true, inBubble: false, inOverlay: false, ignoreMouseEvents: false };
    }

    if (
      (activeOverlay === 'chat' && pointInEl(chatPopover, clientX, clientY)) ||
      (activeOverlay === 'life' && pointInEl(lifeCard, clientX, clientY)) ||
      (activeOverlay === 'quickbar' && pointInEl(quickPillBar, clientX, clientY))
    ) {
      return { hit: true, alpha: 255, inInspector: false, inBubble: false, inOverlay: true, ignoreMouseEvents: false };
    }

    const cr = canvas.getBoundingClientRect();
    if (cr.width <= 0 || cr.height <= 0) {
      return { hit: false, alpha: 0, inInspector: false, inBubble: false, inOverlay: false, ignoreMouseEvents: true };
    }
    const nx = (clientX - cr.left) / cr.width;
    const ny = (clientY - cr.top) / cr.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
      return { hit: false, alpha: 0, inInspector: false, inBubble: false, inOverlay: false, ignoreMouseEvents: true };
    }

    const sx = clamp(Math.floor(nx * MASK_W), 0, MASK_W - 1);
    const sy = clamp(Math.floor(ny * MASK_H), 0, MASK_H - 1);
    let maxA = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = clamp(sy + dy, 0, MASK_H - 1);
      for (let dx = -1; dx <= 1; dx++) {
        const xx = clamp(sx + dx, 0, MASK_W - 1);
        const a = alphaPixels[(yy * MASK_W + xx) * 4 + 3];
        if (a > maxA) maxA = a;
      }
    }
    const hit = maxA >= 20;
    return { hit, alpha: maxA, inInspector: false, inBubble: false, inOverlay: false, ignoreMouseEvents: !hit };
  }

  function findOpaqueSamplePoint() {
    refreshAlphaMask();
    const cr = canvas.getBoundingClientRect();
    let bestA = 0;
    let bestX = Math.round(cr.left + cr.width / 2);
    let bestY = Math.round(cr.top + cr.height / 2);
    for (let y = Math.floor(MASK_H * 0.15); y < Math.floor(MASK_H * 0.85); y++) {
      for (let x = Math.floor(MASK_W * 0.2); x < Math.floor(MASK_W * 0.8); x++) {
        const a = alphaPixels[(y * MASK_W + x) * 4 + 3];
        if (a > bestA) {
          bestA = a;
          bestX = Math.round(cr.left + ((x + 0.5) / MASK_W) * cr.width);
          bestY = Math.round(cr.top + ((y + 0.5) / MASK_H) * cr.height);
          if (bestA >= 245) return { x: bestX, y: bestY, alpha: bestA };
        }
      }
    }
    return bestA >= 20 ? { x: bestX, y: bestY, alpha: bestA } : null;
  }

  function updateClickThroughForPoint(clientX, clientY) {
    if (!window.petBridge) return;
    const res = hitTestAt(clientX, clientY);
    const ignore = !res.hit;
    if (ignore !== lastSentIgnore) {
      lastSentIgnore = ignore;
      window.petBridge.setIgnoreMouse(ignore);
    }
  }

  // Pointer interaction: left-drag moves window, 4-zone click reacts, double-click opens Quick Pill Bar, right-click opens context menu, Ctrl+Wheel scales
  let pointerDown = false;
  let draggingPet = false;
  let downPos = { x: 0, y: 0 };
  let downClientPos = { x: 0, y: 0 };
  let lastClickTs = 0;

  petStage.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const hit = hitTestAt(e.clientX, e.clientY);
    if (!hit.hit) return;
    if (window.petBridge) window.petBridge.showContextMenu();
  });

  petStage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || petConfig.fullClickThrough) return;
    if (
      e.target.closest('#quick-pill-bar') ||
      e.target.closest('#chat-popover') ||
      e.target.closest('#life-card')
    ) {
      return;
    }
    const hit = hitTestAt(e.clientX, e.clientY);
    if (!hit.hit) {
      if (activeOverlay) openOverlay(null);
      return;
    }
    if (activeOverlay === 'quickbar') {
      openOverlay(null);
    }
    markUserInteract();
    pointerDown = true;
    draggingPet = false;
    downPos = { x: e.screenX, y: e.screenY };
    downClientPos = { x: e.clientX, y: e.clientY };
    petStage.setPointerCapture(e.pointerId);
    if (!petConfig.locked && window.petBridge) {
      window.petBridge.startDrag(e.screenX, e.screenY);
    }
  });

  petStage.addEventListener('pointermove', (e) => {
    if (pointerDown) {
      const dist = Math.hypot(e.screenX - downPos.x, e.screenY - downPos.y);
      if (dist > 4) draggingPet = true;
      if (draggingPet && !petConfig.locked && window.petBridge) {
        window.petBridge.moveDrag(e.screenX, e.screenY);
      }
    } else {
      updateClickThroughForPoint(e.clientX, e.clientY);
    }
  });

  petStage.addEventListener('pointerup', (e) => {
    if (!pointerDown) return;
    const wasDragging = draggingPet;
    pointerDown = false;
    draggingPet = false;
    try { petStage.releasePointerCapture(e.pointerId); } catch {}
    if (!petConfig.locked && window.petBridge) {
      window.petBridge.endDrag();
    }
    if (!wasDragging) {
      const now = performance.now();
      if (now - lastClickTs < 320) {
        lastClickTs = 0;
        openOverlay(activeOverlay === 'quickbar' ? null : 'quickbar');
        sfx.play('bubble');
      } else {
        lastClickTs = now;
        const { u, v } = canvasPointToManifestUV(downClientPos.x, downClientPos.y);
        const zone = classifyHitZone(u, v);
        triggerZoneReaction(zone);
      }
    }
  });

  petStage.addEventListener('wheel', (e) => {
    if (e.ctrlKey && window.petBridge) {
      e.preventDefault();
      window.petBridge.adjustScale(e.deltaY < 0 ? 1 : -1);
    }
  }, { passive: false });

  window.addEventListener('resize', () => {
    engine.resize();
    applyBubbleClampedShift();
    if (rigInitialized) {
      stepSimulation(0.001, 0);
      refreshAlphaMask();
    }
  });

  // IPC Listeners from Main Process
  if (window.petBridge) {
    window.petBridge.onConfigUpdate((cfg) => {
      if (cfg.chatBackend && cfg.chatBackend !== (petConfig.chatBackend || 'default')) {
        cancelPendingChat();
        chatBackendSelect.value = cfg.chatBackend;
      }
      petConfig = { ...petConfig, ...cfg };
      sfx.setMuted(!!petConfig.sfxMuted);
      sfx.setFocusMode(!!petConfig.focusMode);
      if (petConfig.focusMode) { vignette = null; hideBubble(); }
      if (typeof cfg.inspectorOpen === 'boolean') {
        applyInspectorVisibility(cfg.inspectorOpen);
      }
      if (cfg.layout || typeof cfg.petW === 'number') {
        applyStageLayout(cfg.layout || cfg);
      }
    });

    if (typeof window.petBridge.onLayoutUpdate === 'function') {
      window.petBridge.onLayoutUpdate((layout) => {
        applyStageLayout(layout);
      });
    }

    window.petBridge.onInspectorToggle((open) => {
      applyInspectorVisibility(open);
    });

    window.petBridge.onToast((msg) => showToast(msg));

    window.petBridge.onWake?.(() => markUserInteract());
    window.petBridge.onCompanion?.(next => {
      const changed = phone?.activity !== next?.activity;
      phone = next;
      if (!phone || boot.smokeTest || activeOverlay || isInspectorOpen || pointerDown) return;
      if (phone.activity === 'sleep') {
        if (petConfig.autoSleepEnabled !== false) setIdleSleep(true, { silent: true });
        return;
      }
      if (isSleeping) setIdleSleep(false, { silent: true });
      if (petConfig.focusMode) return;
      const activities = {watch:'手机那边，咱俩一起看。', play:'我试试这一格。', design:'我改了避障规则，过关啦！', stretch:'一起伸个懒腰~', rest:'歇会儿，甩甩尾巴。'};
      if (changed && activities[phone.activity] && !bubbleVisible) {
        triggerMotion(({watch:'peek', play:'tap', design:'greet', rest:'scratch', stretch:'wake'})[phone.activity] || 'nod');
        showBubble(activities[phone.activity], 3500);
      }
    });
    window.petBridge.onStatusUpdate((st) => {
      if (!st) return;
      statusState = st.expression || 'idle';
      if (statusState !== 'idle' && isSleeping) {
        setIdleSleep(false, { silent: true });
      }
      if (!isSleeping && st.expression && EXPRESSIONS[st.expression]) {
        setExpression(st.expression);
      }
      if (st.state === 'idle' || st.focusMode || !st.showBubble) {
        hideBubble();
      } else if (st.text) {
        showBubble(st.text, st.bubbleDurationMs ?? 6000);
      }
    });

    window.petBridge.onDragMotion(({ dx, dy, dropped }) => {
      physics.impulseDrag(dx || 0, dy || 0, !!dropped);
    });

    if (typeof window.petBridge.onPhoneEvent === 'function') {
      window.petBridge.onPhoneEvent((evt) => {
        if (!evt) return;
        lastPhoneEvent = evt;
        if (!evt.applied || petConfig.focusMode) return;
        if (isSleeping) setIdleSleep(false, { silent: true });
        const evType = evt.normalizedType || evt.event;
        if (evType === 'wake_phone') {
          triggerMotion('nod');
        } else if (evt.mood === 'HAPPY' || evt.mood === 'EXCITED') {
          triggerMotion('giggle');
        } else if (evt.mood === 'DISLIKE') {
          triggerMotion('existential');
        } else if (evt.mood === 'CURIOUS') {
          triggerMotion('peek');
        } else if (evt.mood === 'SURPRISED') {
          triggerMotion('tail_startle');
        }
      });
    }

    if (typeof window.petBridge.onFeedRequest === 'function') {
      window.petBridge.onFeedRequest((itemId) => {
        feedPet(itemId).catch(() => {});
      });
    }

    if (typeof window.petBridge.onOverlayCommand === 'function') {
      window.petBridge.onOverlayCommand((cmd) => {
        openOverlay(cmd ? cmd.mode : null);
      });
    }

    window.petBridge.onLifeReaction?.(reaction => {
      lifePanel.refresh();
      if (petConfig.focusMode || petConfig.sfxMuted || petConfig.fullClickThrough || fullscreenPaused || isSleeping) return;
      setExpression(reaction.expression);
      triggerMotion(reaction.motion);
      showBubble(reaction.text, 5000);
      scheduleReactionRevert(4200);
    });

    if (typeof window.petBridge.onFullscreenPause === 'function') {
      window.petBridge.onFullscreenPause((paused) => {
        fullscreenPaused = !!paused;
      });
    }

    if (typeof window.petBridge.onPatrolStep === 'function') {
      window.petBridge.onPatrolStep((step) => {
        patrolWalking = !!(step && step.walking);
        patrolDir = (step && step.dir) || 0;
      });
    }

    window.petBridge.onCursorPoll((pt) => {
      if (!pt) return;
      if (pt.screenX !== lastScreenCursor.x || pt.screenY !== lastScreenCursor.y) {
        lastScreenCursor = { x: pt.screenX, y: pt.screenY };
        lastCursorMoveTs = performance.now();

        const cr = canvas.getBoundingClientRect();
        const centerX = pt.bounds.x + cr.left + cr.width * 0.5;
        const centerY = pt.bounds.y + cr.top + cr.height * 0.36;
        const dx = clamp((pt.screenX - centerX) / 520, -1, 1);
        const dy = clamp((centerY - pt.screenY) / 420, -1, 1);
        rawGazeTarget = { x: dx, y: dy };
      }
      if (!pointerDown && pt.inside) {
        updateClickThroughForPoint(pt.localX, pt.localY);
      } else if (!pointerDown && !pt.inside && !isInspectorOpen && !activeOverlay) {
        if (lastSentIgnore !== true) {
          lastSentIgnore = true;
          window.petBridge.setIgnoreMouse(true);
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Frame Step -> Delegates 100% of Deformation & WebGL2 Rendering to `src/core/`
  // ---------------------------------------------------------------------------
  function stepSimulation(dt, physicsDt = dt) {
    simTime += dt;
    stepFoodFx(dt);

    // Phone leads while its heartbeat is fresh. Offline days have longer play and short naps.
    const now = performance.now();
    if (phone && Date.now() - phone.at >= 16000) {
      phone = null;
      if (!isSleeping) lastUserInteractTs = now;
    }
    if (now - lastRhythmCheck >= 500 && !phone && !boot.smokeTest && !loopPaused) {
      lastRhythmCheck = now;
      const hour = (Math.floor(Date.now()/3600000) + 8) % 24;
      const daytime = hour >= 7 && hour < 23;
      if (isSleeping && (petConfig.autoSleepEnabled === false || (daytime && now >= napUntil))) {
        setIdleSleep(false, { silent: true });
      }
      if (
        petConfig.autoSleepEnabled !== false &&
        statusState === 'idle' &&
        !isSleeping &&
        !activeOverlay &&
        !isInspectorOpen &&
        !pointerDown
      ) {
        const idleThresholdMs = Math.max(1, Number(petConfig.autoSleepMinutes) || 8) * 60000 * (daytime ? 3 : 1);
        if (performance.now() - lastUserInteractTs >= idleThresholdMs) {
          napUntil = now + 180000;
          setIdleSleep(true);
        }
      }
    }
    // Module 1.3: Idle Meme & (思维链心声…) chatter (strictly >= 45s cooldown)
    if (
      !boot.smokeTest &&
      !loopPaused &&
      !phone && statusState === 'idle' &&
      !petConfig.focusMode &&
      !isSleeping &&
      !bubbleVisible &&
      !activeOverlay &&
      !isInspectorOpen
    ) {
      idleChatterCooldown -= dt;
      if (idleChatterCooldown <= 0) {
        idleChatterCooldown = 48.0 + Math.random() * 24.0;
        idleChatterCount++;
        const memory = lifePanel.memory;
        const sayInterest = memory?.thought && idleChatterCount % 3 === 1;
        const isCot = !sayInterest && idleChatterCount % 2 === 0;
        const msg = sayInterest ? memory.thought : isCot ? pickQuote(IDLE_COT_THOUGHTS) : pickQuote(IDLE_MEME_QUOTES);
        if (!petConfig.sfxMuted) triggerMotion(sayInterest && memory.cue ? memory.cue.motion :
          ['peek', 'scratch', 'giggle'][idleChatterCount % 3]);
        showBubble(msg, 5400, { isCot });
        lifePanel.refresh();
      }
    }

    engine.explodeT = lerp(engine.explodeT, state.explodeTarget, 1 - Math.exp(-dt * 5.4));
    if (Math.abs(engine.explodeT - state.explodeTarget) < 0.001) {
      engine.explodeT = state.explodeTarget;
    }

    // Calm Office Companionship Breathing (~5.2s awake; ~7.2s slow serene sleep breathing)
    const breathPeriod = isSleeping ? 7.2 : 5.2;
    const breathOmega = (2.0 * Math.PI) / breathPeriod;
    if (!manualOverride) {
      state.breath = 0.5 + 0.5 * Math.sin(simTime * breathOmega);
    }

    const driftScale = isSleeping ? 0.35 : 1.0;
    const idleHeadX = Math.sin(simTime * 0.42) * 1.1 * driftScale;
    const idleHeadY = Math.sin(simTime * 0.31 + 0.9) * 0.65 * driftScale;
    const idleHeadZ = Math.sin(simTime * 0.37 + 0.4) * 0.75 * driftScale;

    let filteredGazeX, filteredGazeY;
    if (gazeOverride) {
      filteredGazeX = gazeFilterX.filter(gazeOverride.x, dt);
      filteredGazeY = gazeFilterY.filter(gazeOverride.y, dt);
    } else {
      const cursorIdleSec = (performance.now() - lastCursorMoveTs) / 1000;
      const gazeDecay = cursorIdleSec > 2.6 ? Math.exp(-(cursorIdleSec - 2.6) * 0.85) : 1.0;
      filteredGazeX = gazeFilterX.filter(rawGazeTarget.x * gazeDecay, dt);
      filteredGazeY = gazeFilterY.filter(rawGazeTarget.y * gazeDecay, dt);
    }

    // Motion overrides (v1 5 triggers + v2 tail_startle / belly_happy)
    let mHeadX = 0, mHeadY = 0, mHeadZ = 0, mBodyX = 0, mBodyZ = 0, mWind = 0, mTailBoost = 0;
    let mPatSmile = 0, mEarBoost = 0, mBellyMouth = 0, mBellyBlush = 0, mBellySquint = 0;
    if (activeMotion) {
      motionTime += dt;
      if (activeMotion === 'nod') {
        const env = smoothstep(0, 0.14, motionTime) * (1 - smoothstep(1.25, 1.75, motionTime));
        mHeadY = -Math.sin(motionTime * 8.2) * 11.5 * env;
        if (motionTime > 1.8) {
          activeMotion = null;
          document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => b.classList.remove('active'));
        }
      } else if (activeMotion === 'tilt') {
        const env = smoothstep(0, 0.25, motionTime) * (1 - smoothstep(1.85, 2.35, motionTime));
        mHeadZ = 13.5 * env;
        mHeadX = -4.5 * env;
        mHeadY = 2.8 * env;
        mBodyZ = 3.2 * env;
        if (motionTime > 2.45) {
          activeMotion = null;
          document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => b.classList.remove('active'));
        }
      } else if (activeMotion === 'pat') {
        const env = smoothstep(0, 0.14, motionTime) * (1 - smoothstep(0.95, 1.45, motionTime));
        mPatSmile = env;
        mHeadZ = 7.2 * env;
        mHeadY = 3.2 * env;
        mEarBoost = 0.45 * env;
        if (motionTime > 1.5) {
          activeMotion = null;
          document.querySelectorAll('#motion-buttons .chip-btn').forEach((b) => b.classList.remove('active'));
        }
      } else if (activeMotion === 'breeze') {
        mWind = 0.72 + 0.26 * Math.sin(motionTime * 2.2);
        mHeadZ = Math.sin(motionTime * 1.5) * 1.8;
      } else if (activeMotion === 'tailwag') {
        mTailBoost = 1.0;
        mBodyZ = Math.sin(motionTime * 4.6) * 2.0;
        mHeadZ = -Math.sin(motionTime * 4.6) * 2.4;
      } else if (activeMotion === 'tail_startle') {
        const env = smoothstep(0, 0.08, motionTime) * (1 - smoothstep(1.8, 2.35, motionTime));
        mTailBoost = 1.45 * env;
        mHeadZ = -6.8 * env + Math.sin(motionTime * 12.0) * 2.2 * env;
        mBodyZ = Math.sin(motionTime * 8.5) * 3.0 * env;
        mEarBoost = 0.55 * env;
        if (motionTime > 2.4) {
          activeMotion = null;
        }
      } else if (activeMotion === 'belly_happy') {
        const env = smoothstep(0, 0.12, motionTime) * (1 - smoothstep(1.65, 2.2, motionTime));
        mBellyMouth = 0.84 * env;
        mBellyBlush = 0.34 * env;
        mBellySquint = 0.38 * env;
        mHeadZ = Math.sin(motionTime * 6.5) * 5.2 * env;
        mHeadY = 3.6 * env;
        mTailBoost = 0.85 * env;
        if (motionTime > 2.25) {
          activeMotion = null;
        }
      }
    }

    // Optional Module 4.3: Smooth bottom-edge patrol walk sway (OFF by default)
    let walkBobY = 0;
    if (patrolWalking && !isSleeping) {
      const wSin = Math.sin(simTime * 7.2);
      mBodyX += patrolDir * 4.8;
      mHeadX += patrolDir * 6.2;
      mBodyZ += wSin * 3.4;
      mHeadZ -= wSin * 2.2;
      mTailBoost = Math.max(mTailBoost, 0.9);
      walkBobY = Math.abs(wSin) * 0.015;
    }

    // Optional Module 4.3: Gentle rhythm micro-nod accompaniment (OFF by default)
    if (petConfig.typeBeatEnabled && !petConfig.focusMode && !isSleeping && statusState !== 'sleepy') {
      const beat = Math.sin(simTime * 5.8);
      mHeadY += beat * 1.1;
      mEarBoost += Math.max(0, beat) * 0.12;
    }

    // Feeding chewing animation (2.2s rhythmic mouth open/close + happy cheek blush)
    let chewMouth = 0;
    let chewBlush = 0;
    let chewSquint = 0;
    if (chewTimer > 0) {
      chewTimer = Math.max(0, chewTimer - dt);
      const env = smoothstep(0, 0.25, chewTimer);
      const nom = Math.abs(Math.sin(simTime * 9.8));
      chewMouth = (0.12 + 0.64 * nom) * env;
      chewBlush = 0.44 * env;
      chewSquint = 0.42 * env;
      mHeadY += Math.sin(simTime * 9.8) * 1.8 * env;
      mTailBoost = Math.max(mTailBoost, 0.75 * env);
    }

    // Quick-Chat lip-sync talking animation
    let talkMouth = 0;
    if (talkTimer > 0) {
      talkTimer = Math.max(0, talkTimer - dt);
      const env = smoothstep(0, 0.22, talkTimer);
      const syll = 0.5 + 0.5 * Math.sin(simTime * 15.5) * Math.cos(simTime * 6.3);
      talkMouth = clamp(0.18 + syll * 0.58, 0, 0.85) * env;
    }

    const blinkValue = blinkCtrl.step(dt, activeExpr !== 'sleepy' && !manualOverride);

    const rate = 1 - Math.exp(-dt * 8.0);
    if (!manualOverride) {
      const gazeWeight = activeExpr === 'sleepy' ? 0.0 : 1.0;
      const dstHeadX = target.headX + idleHeadX + mHeadX + filteredGazeX * 7.5 * gazeWeight;
      const dstHeadY = target.headY + idleHeadY + mHeadY + filteredGazeY * 5.2 * gazeWeight;
      const dstHeadZ = target.headZ + idleHeadZ + mHeadZ - filteredGazeX * 2.6 * gazeWeight;
      const dstGazeX = target.gazeX + filteredGazeX * 0.56 * gazeWeight;
      const dstGazeY = target.gazeY + filteredGazeY * 0.44 * gazeWeight;
      const dstBodyX = target.bodyX + mBodyX + dstHeadX * 0.14;
      const dstBodyZ = target.bodyZ + mBodyZ + dstHeadZ * 0.18;

      state.headX = lerp(state.headX, clamp(dstHeadX, -20, 20), rate);
      state.headY = lerp(state.headY, clamp(dstHeadY, -15, 15), rate);
      state.headZ = lerp(state.headZ, clamp(dstHeadZ, -14, 14), rate);
      state.gazeX = lerp(state.gazeX, clamp(dstGazeX, -1, 1), 1 - Math.exp(-dt * 12));
      state.gazeY = lerp(state.gazeY, clamp(dstGazeY, -1, 1), 1 - Math.exp(-dt * 12));
      state.bodyX = lerp(state.bodyX, clamp(dstBodyX, -12, 12), rate * 0.65);
      state.bodyZ = lerp(state.bodyZ, clamp(dstBodyZ, -10, 10), rate * 0.65);

      state.browY = lerp(state.browY, target.browY + mPatSmile * 0.25, rate);
      state.browAng = lerp(state.browAng, target.browAng, rate);
      state.browForm = lerp(state.browForm, target.browForm + mPatSmile * 0.35, rate);
      state.browAsym = lerp(state.browAsym, target.browAsym, rate);
      state.blush = lerp(state.blush, clamp(target.blush + mPatSmile * 0.48 + chewBlush + mBellyBlush, 0, 1), rate);
      const desiredMouth = Math.max(target.mouthOpen, mPatSmile * 0.45, mBellyMouth, chewMouth, talkMouth);
      state.mouthOpen = lerp(state.mouthOpen, desiredMouth, 1 - Math.exp(-dt * 18));
      const suppressPout = Math.max(mPatSmile, chewMouth > 0.05 ? 1 : 0, talkMouth > 0.05 ? 1 : 0, mBellyMouth > 0.05 ? 1 : 0);
      state.mouthPout = lerp(state.mouthPout, target.mouthPout * (1 - suppressPout), rate * 1.3);
      state.mouthSurp = lerp(state.mouthSurp, target.mouthSurp * (1 - (chewMouth > 0.05 ? 1 : 0)), rate * 1.3);
      state.earDrop = lerp(state.earDrop, target.earDrop + mEarBoost, rate);
      state.pupilScale = lerp(state.pupilScale, target.pupilScale, rate);
      state.smileSquint = lerp(state.smileSquint, Math.max(target.smileSquint, mPatSmile, chewSquint, mBellySquint), rate);

      const eyeTrack = 1 - Math.exp(-dt * (blinkCtrl.phase > 0 ? 44 : 18));
      const patClose = 1.0 - mPatSmile * 0.94;
      const chewEye = 1.0 - chewSquint * 0.35;
      state.eyeL = lerp(state.eyeL, target.eyeL * blinkValue * patClose * chewEye, eyeTrack);
      state.eyeR = lerp(
        state.eyeR,
        target.eyeR * (activeExpr === 'completed' ? 1.0 : blinkValue) * patClose * chewEye,
        eyeTrack
      );
    }

    // Step canonical Physics3 spring-damper chains
    const effWind = clamp(state.wind + mWind, -1.2, 1.2);
    const thinkAhoge = activeExpr === 'thinking' ? Math.sin(simTime * 7.2) * 0.18 : 0;
    const phys = physics.step(physicsDt, {
      simTime,
      headX: state.headX,
      headY: state.headY,
      headZ: state.headZ,
      bodyX: state.bodyX,
      gazeX: state.gazeX,
      gazeY: state.gazeY,
      earDrop: state.earDrop,
      wind: effWind,
      tailBoost: mTailBoost,
      thinkAhoge,
      physicsStrength: state.physicsStrength,
      petWidth: currentLayout.petW,
    });

    // Deform all 27 layers & render via shared canonical `Live2DRigKernel`
    const pose = { ...state, bodyOffsetY: walkBobY };
    if (vignette && !isSleeping && !manualOverride) {
      const t = clamp((vignette.time += dt) / 1.85, 0, 1);
      const ch = evaluateChoreography(vignette.name, t, 1, activeExpr, {phaseLocked:true,simTime});
      const mix = smoothstep(0,.13,t)*(1-smoothstep(.85,1,t));
      for (const [key,value] of Object.entries(ch)) {
        if (typeof value === 'number') pose[key] = lerp(pose[key] ?? (key==='torsoScaleY'?1:0), value, mix);
      }
      if (t >= 1) vignette = null;
    }
    rigKernel.renderPose(pose, phys, {simTime,effWind});
    syncSlidersUI();

    if (now - lastAlphaRefreshTs > 110) {
      refreshAlphaMask();
    }
  }

  // Expose deterministic diagnostics & QA API
  window.__PET_API__ = {
    getDiagnostics: () => ({
      isWebGL2: engine.gl instanceof WebGL2RenderingContext,
      webglVersion: engine.webglVersion,
      stencilBits: engine.stencilBits,
      loadedPartsCount: loadedLayers.length,
      manifestPartsCount: (manifest.layers || []).length,
      missingTextures,
      showMesh: engine.showMesh,
      explodeT: engine.explodeT,
      glError: engine.gl.getError(),
      activeExpr,
    }),
    getUiState: () => ({
      expression: activeExpr,
      bubbleVisible,
      bubbleText,
      bubbleIsCot,
      inspectorOpen: isInspectorOpen,
      activeOverlay,
      isSleeping,
      sleepZzzVisible: !sleepZzzEl.classList.contains('hidden'),
      fullscreenPaused,
      patrolWalking,
      chewTimer,
      talkTimer,
      mouthOpen: state.mouthOpen,
      focusMode: !!petConfig.focusMode,
      sfxMuted: !!petConfig.sfxMuted,
      patrolWalkEnabled: !!petConfig.patrolWalkEnabled,
      typeBeatEnabled: !!petConfig.typeBeatEnabled,
      autoSleepEnabled: petConfig.autoSleepEnabled !== false,
      autoHideFullscreen: petConfig.autoHideFullscreen !== false,
      todayFeeds: petConfig.todayFeeds || 0,
      intimacy: petConfig.intimacy || 0,
      phoneSyncEnabled: petConfig.phoneSyncEnabled !== false,
      lastPhoneEvent,
      lastZoneTriggered,
      lastFeedResult,
      lastChatResult,
    }),
    getGlError: () => engine.gl.getError(),
    getErrors: () => [...runtimeErrors],
    setExpression,
    triggerMotion,
    setShowMesh,
    setLayerSplit,
    // v2 Interaction & Verification API
    classifyHitZone,
    canvasPointToManifestUV,
    manifestUVToCanvasPoint,
    getZoneScreenPoint,
    triggerZoneReaction,
    feedPet,
    openOverlay,
    openFeedTray: () => {
      openOverlay('quickbar');
      feedTray.classList.remove('hidden');
      document.getElementById('pill-feed').classList.add('active');
    },
    submitChatMessage,
    setIdleSleep,
    showCotThought: (text) => showBubble(text || IDLE_COT_THOUGHTS[0], 5400, { isCot: true }),
    showBubble,
    hideBubble,
    getBubbleRect: () => {
      const r = cloudBubble.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    },
    getBubbleTextRect: () => {
      const r = bubbleTextEl.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        scrollWidth: bubbleTextEl.scrollWidth,
        clientWidth: bubbleTextEl.clientWidth,
        scrollHeight: bubbleTextEl.scrollHeight,
        clientHeight: bubbleTextEl.clientHeight,
      };
    },
    getCanvasRect: () => {
      const r = canvas.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        wrapWidth: canvasWrap ? canvasWrap.clientWidth : r.width,
        wrapHeight: canvasWrap ? canvasWrap.clientHeight : r.height,
      };
    },
    getQuickBarRect: () => {
      const r = quickPillBar.getBoundingClientRect();
      const fr = feedTray.getBoundingClientRect();
      return {
        bar: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
        feedTray: {
          hidden: feedTray.classList.contains('hidden'),
          left: fr.left,
          top: fr.top,
          right: fr.right,
          bottom: fr.bottom,
          width: fr.width,
          height: fr.height,
        },
      };
    },
    getSleepZzzRect: () => {
      const r = sleepZzzEl.getBoundingClientRect();
      return {
        hidden: sleepZzzEl.classList.contains('hidden'),
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    },
    getLayout: () => ({
      ...currentLayout,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      stageClientWidth: petStage.clientWidth,
      stageClientHeight: petStage.clientHeight,
    }),
    applyStageLayout,
    clickAt: (clientX, clientY) => {
      const hit = hitTestAt(clientX, clientY);
      if (!hit.hit) return { hit: false, zone: null, reaction: null };
      const uv = canvasPointToManifestUV(clientX, clientY);
      const zone = classifyHitZone(uv.u, uv.v);
      const reaction = triggerZoneReaction(zone);
      return { hit: true, uv, zone, reaction };
    },
    pauseLoop: (p) => { loopPaused = !!p; },
    setGazeOverride: (x, y) => {
      gazeOverride = (x === null || x === undefined) ? null : { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
    },
    triggerBlink: () => { blinkCtrl.trigger(); },
    setDemoBackdrop: (enabled, caption = '') => {
      document.body.classList.toggle('demo-backdrop', !!enabled);
      let capEl = document.getElementById('demo-caption');
      if (enabled && !capEl) {
        capEl = document.createElement('div');
        capEl.id = 'demo-caption';
        document.getElementById('pet-stage').appendChild(capEl);
      }
      if (capEl) {
        capEl.textContent = caption;
        capEl.style.display = enabled && caption ? 'block' : 'none';
      }
    },
    stepFixed: (dt) => stepSimulation(dt),
    setCamera: ({ zoom, panX, panY } = {}) => {
      if (typeof zoom === 'number') engine.zoom = zoom;
      if (typeof panX === 'number') engine.panX = panX;
      if (typeof panY === 'number') engine.panY = panY;
    },
    setManualState: (overrides = {}) => {
      manualOverride = true;
      for (const [k, v] of Object.entries(overrides)) {
        if (k in state && typeof v === 'number') {
          state[k] = v;
          target[k] = v;
        }
      }
      stepSimulation(0.001);
    },
    clearManualState: () => {
      manualOverride = false;
    },
    refreshAlphaMask,
    hitTestAt,
    findOpaqueSamplePoint,
  };
  window.__petDebug = window.__PET_API__;

  // Render initial frame and populate alpha mask immediately
  rigInitialized = true;
  window.petBridge?.rest?.(isSleeping, false);
  applyStageLayout(currentLayout);
  stepSimulation(0.016);
  refreshAlphaMask();

  if (window.petBridge && boot.smokeTest) {
    window.petBridge.notifySmokeReady({
      loadedPartsCount: loadedLayers.length,
      stencilBits: engine.stencilBits,
    });
  }

  // Main real-time RAF loop
  let lastTs = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;

  function frame(ts) {
    requestAnimationFrame(frame);
    const elapsed = (ts - lastTs) / 1000;
    lastTs = ts;
    if (loopPaused || fullscreenPaused) return;
    const dt = clamp(elapsed, 0.001, 0.05);
    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.4) {
      fpsBadge.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
      fpsAccum = 0;
      fpsFrames = 0;
    }
    stepSimulation(dt, clamp(elapsed, 0.001, 0.1));
  }
  requestAnimationFrame(frame);
}

main().catch((err) => {
  runtimeErrors.push(String((err && err.stack) || err));
  console.error(err);
});
