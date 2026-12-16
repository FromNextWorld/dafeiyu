// Dafeiyu desktop, isolated public edition.
const fs = require('fs');
const path = require('path');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  ipcMain,
  screen,
  protocol,
} = require('electron');
const {
  WinDockTracker,
  computeScreenBottomDockPosition,
  computeWindowTopDockPosition,
  physicalRectToDip,
} = require('./win-dock');
const { getChatBackend, publicChatConfig, updateDefaultChatConfig, generateChatReply } = require('./chat-service');
const { CompanionLife } = require('./companion-life');
const { LocalRoom } = require('./local-room');

const APP_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = __dirname;
const RENDERER_DIR = path.join(__dirname, 'renderer');
const ALLOWED_APP_SUBDIRS = [
  path.resolve(SRC_DIR, 'renderer'),
  path.resolve(APP_ROOT, '../shared/live2d/core'),
];
const IS_AUTOMATED_MODE = process.argv.includes('--check-renderer');
const profile = IS_AUTOMATED_MODE ? path.join(APP_ROOT,'build/check-profile') :
    path.join(app.getPath('appData'), 'DafeiyuOpenOffline');
fs.mkdirSync(profile, {recursive:true});
app.commandLine.appendSwitch('disable-background-networking');
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const CONFIG_PATH = path.join(profile, 'preferences.json');
const ICON_PATH = path.join(APP_ROOT, 'assets', 'icon.png');
const ROOM_ROOT = path.join(APP_ROOT, '../cottage');
const localRoom = new LocalRoom(ROOM_ROOT);
let companionLife;

const BASE_W = 360;
const BASE_H = 460;
const STAGE_MIN_W = 288;
const STAGE_SIDE_PAD = 20;
const STAGE_TOP_PAD = 96;
const INSPECTOR_W = 324;
const INSPECTOR_MIN_H = 580;

const DEFAULT_CONFIG = {
  layoutVersion: 2,
  x: null,
  y: null,
  scale: 1.0,
  opacity: 1.0,
  zOrder: 'always-on-top', // 'always-on-top' | 'normal' | 'desktop-bottom'
  locked: false,
  dockMode: 'free', // 'free' | 'screen-bottom' | 'window-top'
  focusMode: false,
  phoneSyncEnabled: false,
  fullClickThrough: false,
  visible: true,
  // v2 interaction & utility settings
  sfxMuted: false,
  todayFeeds: 0,
  todayFeedsDate: '',
  intimacy: 0,
  chatBackend: 'default',
  chatApiBase: '',
  chatApiKey: '',
  chatModel: '',
  autoSleepEnabled: true,
  autoSleepMinutes: 8,
  autoHideFullscreen: false,
  patrolWalkEnabled: false, // STRICTLY OFF by default
  typeBeatEnabled: false,   // STRICTLY OFF by default
};

const FEED_CATALOG = {
  rice: { id: 'rice', name: '白米饭', emoji: '🍚', intimacy: 1 },
  fish: { id: 'fish', name: '小鱼干', emoji: '🐟', intimacy: 2 },
  token: { id: 'token', name: '蓝色 Token', emoji: '💎', intimacy: 2 },
  cola: { id: 'cola', name: '冰阔落', emoji: '🥤', intimacy: 1 },
};

function getLocalDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const CLI = Object.freeze({});

function resolveRigDir() {
  return { dir: path.resolve(APP_ROOT, '../shared/live2d/assets/parts'), isSeed: false };
}

const RIG_INFO = resolveRigDir();

// Register privileged custom protocol for zero-CORS local WebGL2 asset loading
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'pet-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
  {
    scheme: 'pet-room',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

// Enforce single instance in normal mode (skip during automated smoke-test / demo-record / blink-qa / bubble-qa)
if (!IS_AUTOMATED_MODE) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    process.exit(0);
  }
}

let mainWindow = null;
let tray = null;
let winDock = null;
let statusBridge = null;
let petRest = null;
let cursorTimer = null;
let patrolTimer = null;

let config = loadConfig();
let inspectorOpen = false;
let activeOverlay = null; // null | 'quickbar' | 'chat' | 'life'
let activeChat = null;
const chatTasks = new Set();
let lastStageLayout = null;
let lastSentLayoutKey = '';
let hiddenByFullscreen = false;
let fullscreenStreak = 0;
let lastForegroundSample = null;
let manualWakeGraceUntil = 0;
const rendererReloadTimestamps = [];
let patrolState = {
  walking: false,
  dir: 0,
  targetX: null,
  nextStartTs: Date.now() + 18000,
};
let currentIgnoreMouse = false;
let lastRendererIgnore = true;
let isDragging = false;
let dragOffset = { x: 0, y: 0 };
let lastDragPos = { x: 0, y: 0 };
let lastDockTargetX = null;
let lastDockTargetY = null;
let hotkeyRegistered = false;
let activeHotkeyLabel = 'Ctrl+Alt+P';
let isQuitting = false;

// Smoke-test instrumentation
const smokeMetrics = {
  consoleErrors: [],
  pageErrors: [],
  failedRequests: [],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function ensureFeedDateCurrent(cfgObj = config) {
  const today = getLocalDateStr();
  if (cfgObj.todayFeedsDate !== today) {
    cfgObj.todayFeedsDate = today;
    cfgObj.todayFeeds = 0;
  }
}

function computeBaseStageMetrics(scaleVal = 1.0) {
  const s = clamp(Number(scaleVal) || 1.0, 0.15, 2.0);
  const petW = Math.max(54, Math.round(BASE_W * s));
  const petH = Math.max(69, Math.round(BASE_H * s));
  const stageW = Math.max(petW + STAGE_SIDE_PAD * 2, STAGE_MIN_W);
  const stageH = petH + STAGE_TOP_PAD;
  return { petW, petH, stageW, stageH, stageTopPad: STAGE_TOP_PAD };
}

function loadConfig() {
  if (IS_AUTOMATED_MODE) {
    const fresh = { ...DEFAULT_CONFIG, todayFeedsDate: getLocalDateStr() };
    return fresh;
  }
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      const merged = {
        ...DEFAULT_CONFIG,
        ...Object.fromEntries(Object.keys(DEFAULT_CONFIG).filter(k => Object.hasOwn(raw,k)).map(k => [k,raw[k]])),
        scale: clamp(Number(raw.scale) || 1.0, 0.15, 2.0),
        opacity: clamp(Number(raw.opacity) || 1.0, 0.25, 1.0),
        todayFeeds: Math.max(0, Number(raw.todayFeeds) || 0),
        intimacy: Math.max(0, Number(raw.intimacy) || 0),
      };
      ensureFeedDateCurrent(merged);

      // Ensure cold startup never stays invisible from a stale config flag
      let dirty = false;
      if (merged.visible === false) {
        merged.visible = true;
        dirty = true;
      }

      // One-time historical coordinate migration (v1 petW×petH -> v2 decoupled stageW×stageH)
      // Preserves exact on-screen foot position so mini pets never teleport after upgrade.
      if (raw.layoutVersion !== 2) {
        const { petW, stageW } = computeBaseStageMetrics(merged.scale);
        if (
          typeof merged.x === 'number' && Number.isFinite(merged.x) &&
          typeof merged.y === 'number' && Number.isFinite(merged.y)
        ) {
          merged.x = Math.round(merged.x - Math.round((stageW - petW) / 2));
          merged.y = Math.round(merged.y - STAGE_TOP_PAD);
        }
        merged.layoutVersion = 2;
        dirty = true;
      }
      if (dirty) {
        try {
          fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
        } catch {}
      }
      return merged;
    }
  } catch {}
  return { ...DEFAULT_CONFIG, todayFeedsDate: getLocalDateStr() };
}

function saveConfig() {
  if (IS_AUTOMATED_MODE) return true;
  try {
    config.layoutVersion = 2;
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function rendererConfig() {
  const { chatApiKey, ...safe } = config;
  return { ...safe, ...publicChatConfig(config) };
}

function cancelActiveChat() {
  const request = activeChat;
  activeChat = null;
  request?.controller.abort();
}

function saveChatSettings(patch) {
  const previous = config;
  config = { ...config, ...patch };
  if (!saveConfig()) {
    config = previous;
    return { ok: false, error: '无法保存桌宠对话设置，请检查配置文件是否可写。' };
  }
  cancelActiveChat();
  broadcastConfig();
  return { ok: true, ...publicChatConfig(config) };
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js' || ext === '.mjs') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.png') return 'image/png';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

function registerAssetProtocol() {
  protocol.handle('pet-asset', (request) => {
    try {
      const u = new URL(request.url);
      const host = u.hostname;
      let relPath = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      let baseDir = null;
      if (host === 'app') {
        baseDir = relPath.startsWith('core/') ? path.resolve(APP_ROOT,'../shared/live2d') : SRC_DIR;
      } else if (host === 'rig') {
        baseDir = RIG_INFO.dir;
      } else {
        return new Response('Forbidden', { status: 403 });
      }
      const fullPath = path.resolve(baseDir, relPath);
      if (host === 'app') {
        const allowed = ALLOWED_APP_SUBDIRS.some((dir) => fullPath === dir || fullPath.startsWith(dir + path.sep));
        if (!allowed) {
          return new Response('Forbidden', { status: 403 });
        }
      } else if (!fullPath.startsWith(path.resolve(baseDir) + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(fullPath)) {
        return new Response('Not Found', { status: 404 });
      }
      if (fs.realpathSync(fullPath) !== fullPath) return new Response(null, {status:403});
      const data = fs.readFileSync(fullPath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': getMimeType(fullPath),
            'Access-Control-Allow-Origin': 'pet-asset://app',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      return new Response(String(err.message || err), { status: 500 });
    }
  });
}

function computeWindowSize() {
  const base = computeBaseStageMetrics(config.scale);
  if (inspectorOpen) {
    const stageW = Math.max(base.stageW, 300);
    const stageH = Math.max(base.stageH, INSPECTOR_MIN_H);
    return {
      width: stageW + INSPECTOR_W,
      height: stageH,
      petW: base.petW,
      petH: base.petH,
      stageW,
      stageH,
      stageTopPad: STAGE_TOP_PAD,
    };
  }
  if (['chat', 'life'].includes(activeOverlay)) {
    const stageW = Math.max(base.stageW, activeOverlay === 'life' ? 470 : 356);
    const stageH = Math.max(base.stageH, activeOverlay === 'life' ? 550 : 476);
    return {
      width: stageW,
      height: stageH,
      petW: base.petW,
      petH: base.petH,
      stageW,
      stageH,
      stageTopPad: STAGE_TOP_PAD,
    };
  }
  if (activeOverlay === 'quickbar') {
    const stageW = Math.max(base.stageW, STAGE_MIN_W);
    const stageH = Math.max(base.stageH, 211);
    return {
      width: stageW,
      height: stageH,
      petW: base.petW,
      petH: base.petH,
      stageW,
      stageH,
      stageTopPad: STAGE_TOP_PAD,
    };
  }
  return {
    width: base.stageW,
    height: base.stageH,
    petW: base.petW,
    petH: base.petH,
    stageW: base.stageW,
    stageH: base.stageH,
    stageTopPad: STAGE_TOP_PAD,
  };
}

function computeBubbleShiftX(winX, winY, layout = computeWindowSize()) {
  const stageW = layout.stageW;
  const stageH = layout.stageH;
  const disp = screen.getDisplayNearestPoint({
    x: Math.round(winX + stageW / 2),
    y: Math.round(winY + stageH - layout.petH / 2),
  });
  const wa = disp.workArea;
  let shift = 0;
  if (winX < wa.x) {
    shift = (wa.x - winX) + 8;
  } else if (winX + stageW > wa.x + wa.width) {
    shift = -((winX + stageW) - (wa.x + wa.width) + 8);
  }
  // Clamp so the bubble stays within #pet-stage horizontal bounds (renderer also clamps against live bubble width)
  const maxShift = Math.max(0, Math.floor((stageW - 28) / 2) - 44);
  return Math.round(clamp(shift, -maxShift, maxShift));
}

function getLayoutPayload(boundsOverride = null) {
  const layout = computeWindowSize();
  let bubbleShiftX = 0;
  if (boundsOverride && Number.isFinite(boundsOverride.x) && Number.isFinite(boundsOverride.y)) {
    bubbleShiftX = computeBubbleShiftX(boundsOverride.x, boundsOverride.y, layout);
  } else if (mainWindow && !mainWindow.isDestroyed()) {
    const b = mainWindow.getBounds();
    bubbleShiftX = computeBubbleShiftX(b.x, b.y, layout);
  } else if (typeof config.x === 'number' && typeof config.y === 'number') {
    bubbleShiftX = computeBubbleShiftX(config.x, config.y, layout);
  }
  return {
    petW: layout.petW,
    petH: layout.petH,
    stageW: layout.stageW,
    stageH: layout.stageH,
    stageTopPad: layout.stageTopPad,
    bubbleShiftX,
  };
}

function syncLayoutToRenderer(boundsOverride = null, force = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const payload = getLayoutPayload(boundsOverride);
  const key = `${payload.petW},${payload.petH},${payload.stageW},${payload.stageH},${payload.stageTopPad},${payload.bubbleShiftX}`;
  if (!force && key === lastSentLayoutKey) return;
  lastSentLayoutKey = key;
  mainWindow.webContents.send('pet:layout-update', payload);
}

function getDefaultPosition(layout) {
  const wa = screen.getPrimaryDisplay().workArea;
  const petOffsetX = Math.round((layout.stageW - layout.petW) / 2);
  const byPetBody = wa.x + wa.width - layout.petW - petOffsetX - 36;
  const byStageRight = wa.x + wa.width - layout.width - 16;
  return {
    x: Math.round(Math.min(byPetBody, byStageRight)),
    y: Math.round(wa.y + wa.height - layout.height - 8),
  };
}

function clampPositionToWorkArea(x, y, layoutOrW, heightOpt, workAreaOverride = null) {
  const layout = (layoutOrW && typeof layoutOrW === 'object')
    ? layoutOrW
    : { ...computeWindowSize(), width: layoutOrW, height: heightOpt };
  const stageW = layout.stageW;
  const stageH = layout.stageH;
  const petW = layout.petW;
  const petH = layout.petH;
  const petOffsetX = Math.round((stageW - petW) / 2);
  const topPad = Math.max(0, stageH - petH);

  const disp = screen.getDisplayNearestPoint({
    x: Math.round(x + stageW / 2),
    y: Math.round(y + stageH - petH / 2),
  });
  const wa = workAreaOverride || disp.workArea;

  // Keep character body [winX + petOffsetX, winX + petOffsetX + petW] within workArea,
  // allowing transparent stage wings to extend past screen edges so mini pets can sit flush in corners.
  let minX = wa.x - petOffsetX;
  let maxX = wa.x + wa.width - petOffsetX - petW;
  if (minX > maxX) {
    const mid = Math.round(wa.x + (wa.width - stageW) / 2);
    minX = mid;
    maxX = mid;
  }
  // Keep character head-to-feet visible and feet never below taskbar workArea bottom
  let minY = wa.y - topPad;
  let maxY = wa.y + wa.height - stageH;
  if (minY > maxY) {
    minY = wa.y;
    maxY = wa.y;
  }
  return {
    x: Math.round(clamp(x, minX, maxX)),
    y: Math.round(clamp(y, minY, maxY)),
  };
}

function ensureWindowInVisibleWorkArea({ preferPrimary = false, persist = true } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || CLI.demoRecord || CLI.blinkQa) return false;
  const layout = computeWindowSize();
  const b = mainWindow.getBounds();
  const petOffsetX = Math.round((layout.stageW - layout.petW) / 2);
  const topPad = Math.max(0, layout.stageH - layout.petH);
  const bodyLeft = b.x + petOffsetX;
  const bodyTop = b.y + topPad;
  const bodyRight = bodyLeft + layout.petW;
  const bodyBottom = bodyTop + layout.petH;

  const displays = screen.getAllDisplays();
  const isInsideAnyDisplay = displays.some((d) => {
    const w = d && d.workArea;
    if (!w) return false;
    return (
      bodyLeft >= w.x &&
      bodyTop >= w.y &&
      bodyRight <= w.x + w.width &&
      bodyBottom <= w.y + w.height
    );
  });

  if (!preferPrimary && isInsideAnyDisplay && b.width === layout.width && b.height === layout.height) {
    return false;
  }

  const primaryWa = screen.getPrimaryDisplay().workArea;
  const nearestDisp = screen.getDisplayNearestPoint({
    x: Math.round(b.x + layout.stageW / 2),
    y: Math.round(b.y + layout.stageH - layout.petH / 2),
  });
  const targetWa = preferPrimary ? primaryWa : (nearestDisp ? nearestDisp.workArea : primaryWa);

  let targetPos;
  if (inspectorOpen || ['chat', 'life'].includes(activeOverlay)) {
    targetPos = {
      x: Math.round(clamp(b.x, targetWa.x + 8, Math.max(targetWa.x + 8, targetWa.x + targetWa.width - layout.width - 8))),
      y: Math.round(clamp(b.y, targetWa.y + 8, Math.max(targetWa.y + 8, targetWa.y + targetWa.height - layout.height - 8))),
    };
  } else if (config.dockMode === 'screen-bottom') {
    targetPos = computeScreenBottomDockPosition(b.x, targetWa, layout);
  } else {
    targetPos = clampPositionToWorkArea(b.x, b.y, layout, undefined, targetWa);
  }

  if (targetPos.x !== b.x || targetPos.y !== b.y || b.width !== layout.width || b.height !== layout.height) {
    mainWindow.setBounds({ x: targetPos.x, y: targetPos.y, width: layout.width, height: layout.height }, false);
    lastStageLayout = layout;
    if (!inspectorOpen && !activeOverlay) {
      config.x = targetPos.x;
      config.y = targetPos.y;
    }
    syncLayoutToRenderer({ x: targetPos.x, y: targetPos.y }, true);
    if (persist) saveConfig();
    return true;
  }
  return false;
}

function applyWindowZOrder() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (config.zOrder === 'always-on-top') {
    mainWindow.setAlwaysOnTop(true, 'floating');
  } else if (config.zOrder === 'desktop-bottom') {
    mainWindow.setAlwaysOnTop(false);
    // Keep non-intrusive below normal windows when not interacting
    if (!inspectorOpen && typeof mainWindow.blur === 'function') {
      mainWindow.blur();
    }
  } else {
    mainWindow.setAlwaysOnTop(false);
  }
}

function applyIgnoreMouse(ignore) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const effective = config.fullClickThrough ? true : !!ignore;
  if (effective === currentIgnoreMouse) return;
  currentIgnoreMouse = effective;
  mainWindow.setIgnoreMouseEvents(effective, { forward: true });
}

function applyWindowSizeAndKeepAnchor() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (CLI.demoRecord || CLI.blinkQa) return;
  const oldBounds = mainWindow.getBounds();
  const prevStageW = lastStageLayout ? lastStageLayout.stageW : oldBounds.width;
  const prevStageH = lastStageLayout ? lastStageLayout.stageH : oldBounds.height;
  const next = computeWindowSize();
  const { width, height, stageW, stageH } = next;

  if (
    oldBounds.width === width &&
    oldBounds.height === height &&
    lastStageLayout &&
    lastStageLayout.petW === next.petW &&
    lastStageLayout.petH === next.petH
  ) {
    syncLayoutToRenderer(oldBounds, false);
    return;
  }

  // Keep footCenterX = oldX + oldStageW / 2 and footBottomY = oldY + oldStageH invariant
  let nextX = Math.round(oldBounds.x + (prevStageW - stageW) / 2);
  let nextY = Math.round(oldBounds.y + (prevStageH - stageH));

  if (inspectorOpen || activeOverlay === 'chat') {
    // Keep inspector / floating card fully visible inside current display
    const disp = screen.getDisplayMatching(oldBounds);
    const wa = disp.workArea;
    nextX = Math.round(clamp(nextX, wa.x + 8, Math.max(wa.x + 8, wa.x + wa.width - width - 8)));
    nextY = Math.round(clamp(nextY, wa.y + 8, Math.max(wa.y + 8, wa.y + wa.height - height - 8)));
  } else if (config.dockMode === 'screen-bottom') {
    const disp = screen.getDisplayMatching(oldBounds);
    const docked = computeScreenBottomDockPosition(nextX, disp.workArea, next);
    nextX = docked.x;
    nextY = docked.y;
  } else {
    const clamped = clampPositionToWorkArea(nextX, nextY, next);
    nextX = clamped.x;
    nextY = clamped.y;
  }

  mainWindow.setBounds({ x: nextX, y: nextY, width, height }, false);
  lastStageLayout = next;
  if (!inspectorOpen && !activeOverlay) {
    config.x = nextX;
    config.y = nextY;
  }
  syncLayoutToRenderer({ x: nextX, y: nextY }, true);
}

function syncWindowFocusability(focusNow = false) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const shouldFocus = !config.fullClickThrough && (inspectorOpen || ['chat', 'life'].includes(activeOverlay));
  mainWindow.setFocusable(shouldFocus);
  if (shouldFocus) {
    if (focusNow && !IS_AUTOMATED_MODE) {
      mainWindow.focus();
    }
    if (!config.fullClickThrough) {
      applyIgnoreMouse(false);
    }
  } else {
    if (mainWindow.isFocused() && typeof mainWindow.blur === 'function') {
      mainWindow.blur();
    }
    applyIgnoreMouse(lastRendererIgnore);
  }
}

function showPetWindowInactive() {
  if (IS_AUTOMATED_MODE) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) {
    mainWindow.showInactive();
  }
  syncWindowFocusability(false);
  applyWindowZOrder();
}

function getWindowDiagnosticSnapshot(source = 'status') {
  const disp = screen.getPrimaryDisplay();
  const primaryWorkArea = disp ? disp.workArea : null;
  const primaryBounds = disp ? disp.bounds : null;
  if (!mainWindow || mainWindow.isDestroyed()) {
    return {
      ok: false,
      source,
      pid: process.pid,
      exists: false,
      visible: false,
      alwaysOnTop: false,
      focusable: false,
      hiddenByFullscreen,
      fullscreenStreak,
      configVisible: config.visible !== false,
      zOrder: config.zOrder,
      opacity: config.opacity,
      scale: config.scale,
      dockMode: config.dockMode,
      bounds: null,
      primaryWorkArea,
      primaryBounds,
      scaleFactor: disp ? disp.scaleFactor : 1,
      lastForegroundSample,
    };
  }
  const b = mainWindow.getBounds();
  const layout = computeWindowSize();
  const petOffsetX = Math.round((layout.stageW - layout.petW) / 2);
  const topPad = Math.max(0, layout.stageH - layout.petH);
  return {
    ok: true,
    source,
    pid: process.pid, rest: petRest,
    exists: true,
    visible: mainWindow.isVisible(),
    minimized: mainWindow.isMinimized(),
    alwaysOnTop: mainWindow.isAlwaysOnTop(),
    focusable: mainWindow.isFocusable(),
    ignoreMouseEvents: currentIgnoreMouse,
    fullClickThrough: !!config.fullClickThrough,
    hiddenByFullscreen,
    fullscreenStreak,
    configVisible: config.visible !== false,
    zOrder: config.zOrder,
    opacity: mainWindow.getOpacity(),
    scale: config.scale,
    dockMode: config.dockMode,
    bounds: b,
    characterBody: {
      x: b.x + petOffsetX,
      y: b.y + topPad,
      width: layout.petW,
      height: layout.petH,
    },
    primaryWorkArea,
    primaryBounds,
    scaleFactor: disp ? disp.scaleFactor : 1,
    lastForegroundSample,
  };
}

function wakeMainWindow(source = 'wake') {
  const original = JSON.stringify(config);
  fullscreenStreak = 0;
  manualWakeGraceUntil = Date.now() + 5000;
  if (hiddenByFullscreen) {
    hiddenByFullscreen = false;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pet:fullscreen-pause', false);
    }
  }
  config.visible = true;
  if (!Number.isFinite(config.opacity) || config.opacity < 0.25) {
    config.opacity = 1.0;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setOpacity(config.opacity);
    ensureWindowInVisibleWorkArea({ preferPrimary: true, persist: false });
    showPetWindowInactive();
  }
  mainWindow?.webContents.send('pet:wake');
  if (JSON.stringify(config) !== original) saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
  return getWindowDiagnosticSnapshot(source);
}

function setOverlayMode(mode) {
  const valid = ['quickbar', 'chat', 'life'];
  const next = valid.includes(mode) ? mode : null;
  if (activeOverlay === next) {
    syncWindowFocusability(next !== 'quickbar' && Boolean(next));
    return;
  }
  if (activeOverlay === 'chat') cancelActiveChat();
  activeOverlay = next;
  if (activeOverlay) stopPatrol();
  applyWindowSizeAndKeepAnchor();
  syncWindowFocusability(activeOverlay !== 'quickbar' && Boolean(activeOverlay));
}

function broadcastConfig() {
  localRoom.setMuted(Boolean(config.focusMode || config.sfxMuted));
  if (mainWindow && !mainWindow.isDestroyed()) {
    const safeCfg = rendererConfig();
    const layout = getLayoutPayload();
    mainWindow.webContents.send('pet:config-update', {
      ...safeCfg,
      ...layout,
      layout,
      inspectorOpen,
      activeOverlay,
      rigDir: 'assets/parts',
      isSeed: RIG_INFO.isSeed,
    });
  }
}

function sendToast(text) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:toast', text);
  }
}

function setFullClickThrough(enabled, showToastMsg = true) {
  config.fullClickThrough = !!enabled;
  applyIgnoreMouse(config.fullClickThrough ? true : lastRendererIgnore);
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
  if (showToastMsg) {
    sendToast(
      config.fullClickThrough
        ? `已开启一键全穿透 (${activeHotkeyLabel} 恢复互动)`
        : '已关闭全穿透，恢复像素轮廓互动'
    );
  }
}

function setInspectorState(open) {
  const next = !!open;
  if (inspectorOpen === next) return;
  inspectorOpen = next;
  if (inspectorOpen) stopPatrol();
  if (mainWindow && !mainWindow.isDestroyed()) {
    applyWindowSizeAndKeepAnchor();
    syncWindowFocusability(inspectorOpen);
    mainWindow.webContents.send('pet:inspector-toggle', inspectorOpen);
  }
  rebuildTrayMenu();
  broadcastConfig();
}

function updateWinDockLoop() {
  if (!winDock) return;
  if (config.dockMode === 'window-top') {
    winDock.start(130);
  } else if (config.autoHideFullscreen && !IS_AUTOMATED_MODE) {
    winDock.start(1500);
  } else {
    winDock.stop();
    if (hiddenByFullscreen) {
      applyFullscreenState(false);
    }
  }
}

function applyFullscreenState(isFullscreen) {
  const next = !!isFullscreen;
  if (next === hiddenByFullscreen) return;
  hiddenByFullscreen = next;
  if (hiddenByFullscreen) stopPatrol();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:fullscreen-pause', hiddenByFullscreen);
    if (hiddenByFullscreen) {
      if (mainWindow.isVisible()) mainWindow.hide();
    } else if (config.visible !== false) {
      ensureWindowInVisibleWorkArea({ preferPrimary: false, persist: false });
      showPetWindowInactive();
    }
  }
}

function stopPatrol() {
  if (patrolState.walking) {
    patrolState.walking = false;
    patrolState.dir = 0;
    patrolState.targetX = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pet:patrol-step', { walking: false, dir: 0 });
    }
  }
}

function startPatrolLoop() {
  if (patrolTimer) return;
  patrolTimer = setInterval(() => {
    if (!config.patrolWalkEnabled || IS_AUTOMATED_MODE) {
      stopPatrol();
      return;
    }
    if (
      !mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() ||
      config.focusMode || config.locked || isDragging ||
      inspectorOpen || activeOverlay || hiddenByFullscreen ||
      config.dockMode === 'window-top' ||
      (statusBridge && statusBridge.current.state !== 'idle')
    ) {
      stopPatrol();
      return;
    }

    const now = Date.now();
    const b = mainWindow.getBounds();
    const layout = computeWindowSize();
    const petOffsetX = Math.round((layout.stageW - layout.petW) / 2);
    const disp = screen.getDisplayMatching(b);
    const wa = disp.workArea;
    const minPatrolX = wa.x - petOffsetX + 12;
    const maxPatrolX = wa.x + wa.width - petOffsetX - layout.petW - 12;
    const floorY = wa.y + wa.height - layout.stageH;

    if (!patrolState.walking) {
      if (now < patrolState.nextStartTs) return;
      const dist = 72 + Math.floor(Math.random() * 78);
      let dir = Math.random() < 0.5 ? -1 : 1;
      let targetX = b.x + dir * dist;
      if (targetX < minPatrolX || targetX > maxPatrolX) {
        dir = -dir;
        targetX = Math.round(clamp(b.x + dir * dist, minPatrolX, maxPatrolX));
      }
      if (Math.abs(targetX - b.x) < 24) {
        patrolState.nextStartTs = now + 18000;
        return;
      }
      patrolState.walking = true;
      patrolState.dir = dir;
      patrolState.targetX = targetX;
      mainWindow.webContents.send('pet:patrol-step', { walking: true, dir });
    }

    if (patrolState.walking) {
      const stepPx = 2.4;
      const dx = patrolState.targetX - b.x;
      if (Math.abs(dx) <= stepPx) {
        mainWindow.setPosition(patrolState.targetX, floorY, false);
        config.x = patrolState.targetX;
        config.y = floorY;
        syncLayoutToRenderer({ x: config.x, y: config.y });
        stopPatrol();
        patrolState.nextStartTs = now + 20000 + Math.floor(Math.random() * 14000);
        saveConfig();
      } else {
        const nx = Math.round(b.x + Math.sign(dx) * stepPx);
        const ny = Math.round(b.y + (floorY - b.y) * 0.25);
        mainWindow.setPosition(nx, ny, false);
        config.x = nx;
        config.y = ny;
        syncLayoutToRenderer({ x: nx, y: ny });
      }
    }
  }, 50);
}

function setDockMode(mode) {
  if (!['free', 'screen-bottom', 'window-top'].includes(mode)) return;
  config.dockMode = mode;
  if (mode === 'window-top') {
    stopPatrol();
    sendToast('停靠：落到活动窗口顶边随窗口移动');
  } else {
    if (mode === 'screen-bottom' && mainWindow && !mainWindow.isDestroyed()) {
      const b = mainWindow.getBounds();
      const layout = computeWindowSize();
      const disp = screen.getDisplayMatching(b);
      const docked = computeScreenBottomDockPosition(b.x, disp.workArea, layout);
      mainWindow.setPosition(docked.x, docked.y, false);
      config.x = docked.x;
      config.y = docked.y;
      syncLayoutToRenderer({ x: docked.x, y: docked.y });
      sendToast('停靠：贴屏幕底边');
    } else {
      sendToast('停靠：自由悬浮');
    }
  }
  updateWinDockLoop();
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
}

function setScale(newScale) {
  config.scale = clamp(Math.round(newScale * 100) / 100, 0.15, 2.0);
  applyWindowSizeAndKeepAnchor();
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
}

function setOpacity(newOpacity) {
  config.opacity = clamp(newOpacity, 0.25, 1.0);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setOpacity(config.opacity);
  }
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
}

function setZOrder(zOrder) {
  if (!['always-on-top', 'normal', 'desktop-bottom'].includes(zOrder)) return;
  config.zOrder = zOrder;
  applyWindowZOrder();
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
}

function setFocusMode(enabled) {
  config.focusMode = !!enabled;
  if (config.focusMode) stopPatrol();
  if (statusBridge) statusBridge.setFocusMode(config.focusMode);
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
  sendToast(config.focusMode ? '专注静音陪伴：已关闭气泡与自动提示' : '已恢复灵动气泡提示');
}

function updateV2Toggle(key, val, toastMsg) {
  config[key] = !!val;
  if (key === 'autoHideFullscreen') {
    updateWinDockLoop();
  } else if (key === 'patrolWalkEnabled') {
    if (!config.patrolWalkEnabled) {
      stopPatrol();
    } else {
      patrolState.nextStartTs = Date.now() + 5000;
    }
  }
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
  if (toastMsg) sendToast(toastMsg);
}

function triggerFeedFromMenu(itemId) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) {
    config.visible = true;
    ensureWindowInVisibleWorkArea({ preferPrimary: false, persist: false });
    showPetWindowInactive();
    saveConfig();
    rebuildTrayMenu();
  }
  mainWindow.webContents.send('pet:feed-request', itemId);
}

function openOverlayFromMenu(mode) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) {
    config.visible = true;
    ensureWindowInVisibleWorkArea({ preferPrimary: false, persist: false });
    showPetWindowInactive();
    saveConfig();
    rebuildTrayMenu();
  }
  mainWindow.webContents.send('pet:overlay-command', { mode });
}


function toggleVisible() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
    config.visible = false;
    saveConfig();
    rebuildTrayMenu();
  } else {
    wakeMainWindow('tray-toggle');
  }
}

function resetPositionAndSize() {
  config.scale = 1.0;
  config.opacity = 1.0;
  config.locked = false;
  config.dockMode = 'free';
  config.visible = true;
  hiddenByFullscreen = false;
  fullscreenStreak = 0;
  stopPatrol();
  activeOverlay = null;
  inspectorOpen = false;
  updateWinDockLoop();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setFocusable(false);
    mainWindow.setOpacity(1.0);
    const layout = computeWindowSize();
    const pos = getDefaultPosition(layout);
    mainWindow.setBounds({ x: pos.x, y: pos.y, width: layout.width, height: layout.height }, false);
    lastStageLayout = layout;
    config.x = pos.x;
    config.y = pos.y;
    syncLayoutToRenderer({ x: pos.x, y: pos.y }, true);
    mainWindow.webContents.send('pet:inspector-toggle', false);
    mainWindow.webContents.send('pet:overlay-command', { mode: null });
    mainWindow.webContents.send('pet:fullscreen-pause', false);
    showPetWindowInactive();
  }
  saveConfig();
  rebuildTrayMenu();
  broadcastConfig();
  sendToast('已重置桌宠位置与大小');
}

function buildContextMenu() {
  const isVis = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  const scalePresets = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
  const opacityPresets = [1.0, 0.85, 0.7, 0.5];

  return Menu.buildFromTemplate([
    {
      label: '🍽️ 投喂大肥鱼',
      submenu: [
        { label: '🍚 白米饭（补充算力）', click: () => triggerFeedFromMenu('rice') },
        { label: '🐟 小鱼干（最爱 +2 亲密）', click: () => triggerFeedFromMenu('fish') },
        { label: '💎 蓝色 Token（思路起飞 +2 亲密）', click: () => triggerFeedFromMenu('token') },
        { label: '🥤 冰阔落（气泡咕嘟嘟）', click: () => triggerFeedFromMenu('cola') },
        { type: 'separator' },
        { label: `今日投喂 ${config.todayFeeds || 0} 次 · 亲密度 ${config.intimacy || 0}`, enabled: false },
      ],
    },
    {
      label: '💬 跟大肥鱼唠两句',
      click: () => openOverlayFromMenu('chat'),
    },
    {
      label: '🐳 串门 · 小屋 / 小本子',
      click: () => openOverlayFromMenu('life'),
    },
    { type: 'separator' },
    {
      label: isVis ? '隐藏桌宠' : '显示桌宠',
      click: () => toggleVisible(),
    },
    {
      label: `一键鼠标全穿透 (${activeHotkeyLabel})`,
      type: 'checkbox',
      checked: !!config.fullClickThrough,
      click: (item) => setFullClickThrough(item.checked),
    },
    {
      label: '锁定位置（防误拖）',
      type: 'checkbox',
      checked: !!config.locked,
      click: (item) => {
        config.locked = item.checked;
        saveConfig();
        rebuildTrayMenu();
        broadcastConfig();
      },
    },
    { type: 'separator' },
    {
      label: '停靠方式',
      submenu: [
        {
          label: '自由悬浮',
          type: 'radio',
          checked: config.dockMode === 'free',
          click: () => setDockMode('free'),
        },
        {
          label: '贴屏幕底边',
          type: 'radio',
          checked: config.dockMode === 'screen-bottom',
          click: () => setDockMode('screen-bottom'),
        },
        {
          label: '落到活动窗口顶边随窗口移动',
          type: 'radio',
          checked: config.dockMode === 'window-top',
          click: () => setDockMode('window-top'),
        },
      ],
    },
    {
      label: `大小缩放 (当前 ${Math.round(config.scale * 100)}%)`,
      submenu: [
        ...scalePresets.map((s) => ({
          label: `${Math.round(s * 100)}%`,
          type: 'radio',
          checked: Math.abs(config.scale - s) < 0.02,
          click: () => setScale(s),
        })),
        { type: 'separator' },
        { label: '提示：按住 Ctrl + 滚轮可 15%~200% 微调', enabled: false },
      ],
    },
    {
      label: `透明度 (当前 ${Math.round(config.opacity * 100)}%)`,
      submenu: opacityPresets.map((o) => ({
        label: `${Math.round(o * 100)}%`,
        type: 'radio',
        checked: Math.abs(config.opacity - o) < 0.02,
        click: () => setOpacity(o),
      })),
    },
    {
      label: '窗口层级',
      submenu: [
        {
          label: '始终置顶',
          type: 'radio',
          checked: config.zOrder === 'always-on-top',
          click: () => setZOrder('always-on-top'),
        },
        {
          label: '普通层级',
          type: 'radio',
          checked: config.zOrder === 'normal',
          click: () => setZOrder('normal'),
        },
        {
          label: '桌面置底',
          type: 'radio',
          checked: config.zOrder === 'desktop-bottom',
          click: () => setZOrder('desktop-bottom'),
        },
      ],
    },
    { type: 'separator' },
    {
      label: '✨ 灵动状态开关',
      submenu: [
        {
          label: '按作息自动打盹 (Zzz)',
          type: 'checkbox',
          checked: config.autoSleepEnabled !== false,
          click: (item) => updateV2Toggle('autoSleepEnabled', item.checked, item.checked ? '已开启闲置自动打盹' : '已关闭闲置自动打盹'),
        },
        {
          label: '全屏应用自动隐身并暂停渲染',
          type: 'checkbox',
          checked: config.autoHideFullscreen !== false,
          click: (item) => updateV2Toggle('autoHideFullscreen', item.checked, item.checked ? '已开启全屏自动隐身' : '已关闭全屏自动隐身'),
        },
        {
          label: '贴底边偶尔踱两步（默认关闭）',
          type: 'checkbox',
          checked: !!config.patrolWalkEnabled,
          click: (item) => updateV2Toggle('patrolWalkEnabled', item.checked, item.checked ? '已开启底边偶尔踱步' : '已关闭底边踱步，安静待机'),
        },
        {
          label: '轻韵律微伴奏（默认关闭）',
          type: 'checkbox',
          checked: !!config.typeBeatEnabled,
          click: (item) => updateV2Toggle('typeBeatEnabled', item.checked, item.checked ? '已开启轻韵律微伴奏' : '已关闭轻韵律微伴奏'),
        },
        { type: 'separator' },
        {
          label: '静音交互轻音效',
          type: 'checkbox',
          checked: !!config.sfxMuted,
          click: (item) => updateV2Toggle('sfxMuted', item.checked, item.checked ? '已静音交互轻音效' : '已恢复柔和轻音效'),
        },
      ],
    },
    {
      label: '专注静音陪伴模式（关闭气泡与自动提示）',
      type: 'checkbox',
      checked: !!config.focusMode,
      click: (item) => setFocusMode(item.checked),
    },
    {
      label: inspectorOpen ? '关闭 Live2D 骨骼与网格调试面板' : '打开 Live2D 骨骼与网格调试面板',
      type: 'checkbox',
      checked: inspectorOpen,
      click: (item) => setInspectorState(item.checked),
    },
    { type: 'separator' },
    {
      label: '重置位置与大小',
      click: () => resetPositionAndSize(),
    },
    {
      label: '退出桌宠',
      click: () => shutdownAndQuit(0),
    },
  ]);
}

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildContextMenu());
  const modeTag = config.fullClickThrough ? ' [全穿透]' : (config.focusMode ? ' [专注静音]' : '');
  tray.setToolTip(`大肥鱼 Live2D 桌宠${modeTag}`);
}

function createTray() {
  let img = nativeImage.createFromPath(ICON_PATH);
  if (img.isEmpty()) throw new Error('Missing pet icon');
  tray = new Tray(img);
  tray.on('double-click', () => toggleVisible());
  rebuildTrayMenu();
}

function createMainWindow() {
  const layout = computeWindowSize();
  const { width, height } = layout;
  const defPos = getDefaultPosition(layout);
  let startX = typeof config.x === 'number' ? config.x : defPos.x;
  let startY = typeof config.y === 'number' ? config.y : defPos.y;
  const clamped = clampPositionToWorkArea(startX, startY, layout);
  startX = clamped.x;
  startY = clamped.y;
  lastStageLayout = layout;

  mainWindow = new BrowserWindow({
    x: startX,
    y: startY,
    width,
    height,
    transparent: true,
    frame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false, // Zero focus-stealing in passive pet mode!
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  mainWindow.webContents.on('did-start-loading', () => { petRest = null; });

  mainWindow.setOpacity(config.opacity);
  applyWindowZOrder();

  // Start with click-through enabled for transparent background; renderer updates dynamically
  currentIgnoreMouse = false;
  applyIgnoreMouse(config.fullClickThrough);

  // Instrument errors for smoke testing
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    if (level >= 3) {
      smokeMetrics.consoleErrors.push({ level, message, line, sourceId });
    }
  });
  mainWindow.webContents.on('render-process-gone', (_, details) => {
    cancelActiveChat();
    smokeMetrics.pageErrors.push(`render-process-gone: ${details.reason}`);
    if (IS_AUTOMATED_MODE || isQuitting || details.reason === 'clean-exit') return;
    const now = Date.now();
    while (rendererReloadTimestamps.length && now - rendererReloadTimestamps[0] > 60000) {
      rendererReloadTimestamps.shift();
    }
    if (rendererReloadTimestamps.length >= 3) return;
    rendererReloadTimestamps.push(now);
    setTimeout(() => {
      if (isQuitting || !mainWindow || mainWindow.isDestroyed()) return;
      try {
        mainWindow.webContents.reload();
        if (config.visible !== false && !hiddenByFullscreen) {
          showPetWindowInactive();
        }
      } catch {}
    }, 500);
  });
  mainWindow.webContents.session.webRequest.onErrorOccurred((details) => {
    if (details.url.startsWith('pet-asset://')) {
      smokeMetrics.failedRequests.push({ url: details.url, error: details.error });
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (config.visible !== false || CLI.smokeTest || CLI.bubbleQa) {
      showPetWindowInactive();
    }
  });

  mainWindow.on('blur', () => {
    if (IS_AUTOMATED_MODE) return;
    if (activeOverlay === 'chat' || activeOverlay === 'quickbar') {
      cancelActiveChat();
      activeOverlay = null;
      applyWindowSizeAndKeepAnchor();
      syncWindowFocusability(false);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pet:overlay-command', { mode: null });
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  mainWindow.webContents.on('will-navigate', e=>e.preventDefault());
  mainWindow.loadURL('pet-asset://app/renderer/index.html');
}

function startCursorPoller() {
  if (cursorTimer) return;
  cursorTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || isDragging) return;
    try {
      const pt = screen.getCursorScreenPoint();
      const b = mainWindow.getBounds();
      const localX = pt.x - b.x;
      const localY = pt.y - b.y;
      const inside = localX >= 0 && localY >= 0 && localX <= b.width && localY <= b.height;
      mainWindow.webContents.send('pet:cursor-poll', {
        localX,
        localY,
        inside,
        screenX: pt.x,
        screenY: pt.y,
        bounds: b,
      });
    } catch {}
  }, 65);
}

function setupWinDock() {
  winDock = new WinDockTracker(process.pid);
  winDock.on('sample', (rect) => {
    if (!rect) return;
    lastForegroundSample = rect;

    // Module 4.2: Auto-hide & pause rendering when an external fullscreen app covers the monitor
    if (config.autoHideFullscreen && !IS_AUTOMATED_MODE) {
      if (Date.now() < manualWakeGraceUntil) {
        fullscreenStreak = 0;
      } else if (rect.valid && rect.fullscreen === true) {
        fullscreenStreak++;
        if (fullscreenStreak >= 2 && !hiddenByFullscreen) {
          applyFullscreenState(true);
        }
      } else if (rect.reason !== 'self') {
        fullscreenStreak = 0;
        if (hiddenByFullscreen) {
          applyFullscreenState(false);
        }
      }
    }

    if (!rect.valid) return;
    if (config.dockMode !== 'window-top' || isDragging || inspectorOpen || hiddenByFullscreen) return;
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;

    const dipRect = physicalRectToDip(rect, screen);
    const b = mainWindow.getBounds();
    const layout = computeWindowSize();
    const disp = screen.getDisplayNearestPoint({
      x: Math.round((dipRect.left + dipRect.right) / 2),
      y: Math.max(0, dipRect.top),
    });
    const docked = computeWindowTopDockPosition(dipRect, disp.workArea, layout);
    const targetX = docked.x;
    const targetY = docked.y;

    if (lastDockTargetX === null || Math.abs(targetX - lastDockTargetX) > 2 || Math.abs(targetY - lastDockTargetY) > 2) {
      lastDockTargetX = targetX;
      lastDockTargetY = targetY;
      const nextX = Math.round(b.x + (targetX - b.x) * 0.38);
      const nextY = Math.round(b.y + (targetY - b.y) * 0.38);
      if (Math.abs(nextX - b.x) >= 1 || Math.abs(nextY - b.y) >= 1) {
        mainWindow.setPosition(nextX, nextY, false);
        config.x = nextX;
        config.y = nextY;
        syncLayoutToRenderer({ x: nextX, y: nextY });
      }
    }
  });

  updateWinDockLoop();
}

function registerIPC() {
  function fromPet(event) {
    const frame = event.senderFrame;
    return frame && event.sender === mainWindow?.webContents && frame === event.sender.mainFrame &&
      frame.url === 'pet-asset://app/renderer/index.html';
  }
  ipcMain.on('pet:touch', event => {
    if (fromPet(event)) statusBridge?.touch();
  });
  ipcMain.on('pet:rest', (event, sleeping, zzz) => {
    if (fromPet(event)) petRest = { sleeping: !!sleeping, zzz: !!zzz, at: Date.now() };
  });

  function lifeRequest(channel, operation) {
    ipcMain.handle('pet:life-' + channel, async (event, ...args) => {
      if (!fromPet(event) || isQuitting) return { ok: false, error: '这个入口只在桌宠小窗内可用。' };
      try {
        if (!companionLife && !IS_AUTOMATED_MODE) {
          companionLife = new CompanionLife(path.join(app.getPath('userData'), 'companion-life'));
        }
        if (!companionLife) return { ok: false, error: '此运行模式未启用串门记录。' };
        return { ok: true, value: await operation(...args) };
      } catch (error) {
        return { ok: false, error: error.message || '本机互动操作失败。' };
      }
    });
  }

  lifeRequest('snapshot', () => companionLife.snapshot());
  lifeRequest('refresh', async () => {
    await companionLife.refreshRoom();
    return companionLife.snapshot();
  });
  lifeRequest('memory', (id, action, text) => companionLife.editMemory(id, action, text));
  lifeRequest('room', () => localRoom.open(Boolean(config.focusMode || config.sfxMuted)));
  ipcMain.on('pet:room-action', (event, action, id) => {
    if (!companionLife || !localRoom.accepts(event, action)) return;
    try {
      const reaction = companionLife.rememberRoom(action, id);
      if (reaction && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pet:life-reaction', reaction);
    } catch {
      sendToast('小屋动作已发生，本机记忆暂时写不进去。');
    }
  });

  ipcMain.handle('pet:get-boot-info', () => {
    const layout = getLayoutPayload();
    return {
      config: rendererConfig(),
      ...layout,
      layout,
      inspectorOpen,
      rigBaseUrl: 'pet-asset://rig/',
      rigDir: 'assets/parts',
      isSeed: RIG_INFO.isSeed,
      smokeTest: IS_AUTOMATED_MODE,
      status: statusBridge ? statusBridge.getSnapshot() : null,
    };
  });

  ipcMain.on('pet:set-ignore-mouse', (_, ignore) => {
    lastRendererIgnore = !!ignore;
    if (isDragging) return;
    applyIgnoreMouse(lastRendererIgnore);
  });

  ipcMain.on('pet:set-focusable', (_, focusable) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setFocusable(!!focusable);
  });

  ipcMain.on('pet:set-inspector-open', (_, open) => {
    setInspectorState(open);
  });

  ipcMain.on('pet:set-overlay-mode', (_, mode) => {
    setOverlayMode(mode);
  });

  ipcMain.handle('pet:record-feed', (_, itemId) => {
    ensureFeedDateCurrent(config);
    const item = FEED_CATALOG[itemId] || FEED_CATALOG.fish;
    config.todayFeeds = (Number(config.todayFeeds) || 0) + 1;
    config.intimacy = (Number(config.intimacy) || 0) + item.intimacy;
    saveConfig();
    rebuildTrayMenu();
    broadcastConfig();
    return {
      ok: true,
      item,
      todayFeeds: config.todayFeeds,
      todayFeedsDate: config.todayFeedsDate,
      intimacy: config.intimacy,
    };
  });

  ipcMain.handle('pet:chat-send', async ({ sender }, { text, id, backend } = {}) => {
    const cancelled = { ok: false, code: 'cancelled', error: '已取消本轮对话。' };
    if (isQuitting || sender !== mainWindow?.webContents || backend !== getChatBackend(config)) return cancelled;
    cancelActiveChat();
    const request = { id, controller: new AbortController() };
    activeChat = request;
    ensureFeedDateCurrent(config);
    let memoryReply;
    try {
      companionLife?.rememberChat(text);
      memoryReply = companionLife?.recall(text);
    } catch {}
    const ctx = {
      todayFeeds: config.todayFeeds,
      intimacy: config.intimacy,
    };
    const task = memoryReply ? Promise.resolve(memoryReply) :
      generateChatReply(text, config, ctx, { signal: request.controller.signal });
    chatTasks.add(task);
    try {
      const result = await task;
      return activeChat === request ? result : cancelled;
    } finally {
      chatTasks.delete(task);
      if (activeChat === request) activeChat = null;
    }
  });

  ipcMain.handle('pet:chat-cancel', ({ sender }, id) => {
    if (sender === mainWindow?.webContents && activeChat?.id === id) cancelActiveChat();
  });

  ipcMain.handle('pet:chat-set-backend', ({ sender }, backend) => {
    if (sender !== mainWindow?.webContents || !['default'].includes(backend)) {
      return { ok: false, error: '无法切换到该对话后端。' };
    }
    return saveChatSettings({ chatBackend: backend });
  });

  ipcMain.handle('pet:chat-save-config', (_, payload = {}) => {
    const update = updateDefaultChatConfig(config, payload);
    return update.ok ? saveChatSettings(update.patch) : update;
  });

  ipcMain.handle('pet:update-setting', (_, patch = {}) => {
    const allowedBoolKeys = [
      'sfxMuted',
      'autoSleepEnabled',
      'autoHideFullscreen',
      'patrolWalkEnabled',
      'typeBeatEnabled',
      'focusMode',
    ];
    for (const k of allowedBoolKeys) {
      if (typeof patch[k] === 'boolean') {
        if (k === 'focusMode') {
          setFocusMode(patch[k]);
        } else {
          updateV2Toggle(k, patch[k]);
        }
      }
    }
    if (typeof patch.autoSleepMinutes === 'number' && Number.isFinite(patch.autoSleepMinutes)) {
      config.autoSleepMinutes = clamp(patch.autoSleepMinutes, 1, 60);
      saveConfig();
      broadcastConfig();
    }
    return { ok: true, config: rendererConfig() };
  });

  ipcMain.on('pet:drag-start', (_, pt) => {
    if (config.locked || config.fullClickThrough || !mainWindow || mainWindow.isDestroyed()) return;
    stopPatrol();
    const b = mainWindow.getBounds();
    isDragging = true;
    dragOffset = { x: pt.screenX - b.x, y: pt.screenY - b.y };
    lastDragPos = { x: b.x, y: b.y };
    applyIgnoreMouse(false);
  });

  ipcMain.on('pet:drag-move', (_, pt) => {
    if (!isDragging || config.locked || !mainWindow || mainWindow.isDestroyed()) return;
    const layout = computeWindowSize();
    const nx = Math.round(pt.screenX - dragOffset.x);
    const ny = Math.round(pt.screenY - dragOffset.y);
    const clamped = clampPositionToWorkArea(nx, ny, layout);
    const dx = clamped.x - lastDragPos.x;
    const dy = clamped.y - lastDragPos.y;
    lastDragPos = { x: clamped.x, y: clamped.y };
    mainWindow.setPosition(clamped.x, clamped.y, false);
    config.x = clamped.x;
    config.y = clamped.y;
    syncLayoutToRenderer({ x: clamped.x, y: clamped.y });
    mainWindow.webContents.send('pet:drag-motion', { dx, dy, dropped: false });
  });

  ipcMain.on('pet:drag-end', () => {
    if (!isDragging || !mainWindow || mainWindow.isDestroyed()) return;
    isDragging = false;
    if (config.dockMode === 'screen-bottom') {
      const b = mainWindow.getBounds();
      const layout = computeWindowSize();
      const disp = screen.getDisplayMatching(b);
      const docked = computeScreenBottomDockPosition(b.x, disp.workArea, layout);
      mainWindow.setPosition(docked.x, docked.y, false);
      config.x = docked.x;
      config.y = docked.y;
      syncLayoutToRenderer({ x: docked.x, y: docked.y }, true);
    } else {
      const b = mainWindow.getBounds();
      syncLayoutToRenderer({ x: b.x, y: b.y }, true);
    }
    mainWindow.webContents.send('pet:drag-motion', { dx: 0, dy: 0, dropped: true });
    saveConfig();
  });

  ipcMain.on('pet:adjust-scale', (_, deltaSteps) => {
    const step = 0.05 * (Number(deltaSteps) || 0);
    if (step !== 0) {
      setScale(config.scale + step);
    }
  });

  ipcMain.on('pet:show-context-menu', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const menu = buildContextMenu();
    menu.popup({ window: mainWindow });
  });

}
async function shutdownAndQuit(exitCode = 0) {
  if (isQuitting) return;
  isQuitting = true;
  cancelActiveChat();
  if (chatTasks.size) await Promise.allSettled(chatTasks);
  if (cursorTimer) {
    clearInterval(cursorTimer);
    cursorTimer = null;
  }
  if (patrolTimer) {
    clearInterval(patrolTimer);
    patrolTimer = null;
  }
  try { globalShortcut.unregisterAll(); } catch {}
  if (winDock) {
    winDock.dispose();
    winDock = null;
  }
  if (statusBridge) {
    statusBridge.dispose();
    statusBridge = null;
  }
  if (tray && !tray.isDestroyed()) {
    try { tray.destroy(); } catch {}
    tray = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.destroy(); } catch {}
    mainWindow = null;
  }
  app.exit(exitCode);
}

app.on('second-instance', () => {
  wakeMainWindow('second-instance');
});

app.on('will-quit', () => {
  try { globalShortcut.unregisterAll(); } catch {}
  if (patrolTimer) clearInterval(patrolTimer);
  if (winDock) winDock.dispose();
  if (statusBridge) statusBridge.dispose();
});

app.on('before-quit', event => {
  if (!chatTasks.size) return;
  event.preventDefault();
  void shutdownAndQuit();
});

app.whenReady().then(async () => {
  if (!IS_AUTOMATED_MODE) {
    try { companionLife = new CompanionLife(path.join(app.getPath('userData'), 'companion-life')); } catch {}
  }
  const ses = require('electron').session.defaultSession;
  ses.setPermissionRequestHandler((_w,_p,answer)=>answer(false));
  ses.setPermissionCheckHandler(()=>false);
  ses.webRequest.onBeforeRequest((r,answer)=>answer({cancel:!r.url.startsWith('pet-asset:')&&!r.url.startsWith('data:')}));
  registerAssetProtocol();
  registerIPC();
  if (IS_AUTOMATED_MODE) {
    const deadline=setTimeout(()=>{console.error('No WebGL2 response');app.exit(1)},30000);
    ipcMain.once('pet:smoke-ready', async event => {
      try {
        if (event.sender!==mainWindow.webContents) throw Error();
        const diagnostics=await event.sender.executeJavaScript('window.__PET_API__.getDiagnostics()');
        const answer=await event.sender.executeJavaScript("window.petBridge.sendChat('你好','demo','default')");
        const {loadedPartsCount,isWebGL2,stencilBits,glError,missingTextures}=diagnostics;
        const ok=Boolean(loadedPartsCount===27 && isWebGL2 && stencilBits>=8 && !glError &&
          !missingTextures?.length && answer?.ok && answer?.mode==='local');
        console.log(JSON.stringify({ok,loadedPartsCount,isWebGL2,stencilBits,glError,reply:answer?.mode}));
        if(ok && process.argv.includes('--preview')){
          await new Promise(resolve=>setTimeout(resolve,550));
          const preview=await event.sender.capturePage();
          if (preview.isEmpty()) throw Error();
          fs.writeFileSync(path.join(APP_ROOT,'build/preview.png'),preview.toPNG());
        }
        clearTimeout(deadline);
        app.exit(ok?0:1);
      } catch {console.error('Renderer check failed');app.exit(1);}
    });
    createMainWindow();
    return;
  }

  createTray();
  setupWinDock();
  createMainWindow();
  startCursorPoller();
  startPatrolLoop();

  const handleDisplayChange = () => {
    if (!IS_AUTOMATED_MODE && !isQuitting && !hiddenByFullscreen && config.visible !== false) {
      ensureWindowInVisibleWorkArea({ preferPrimary: false, persist: true });
      applyWindowZOrder();
    }
  };
  screen.on('display-metrics-changed', handleDisplayChange);
  screen.on('display-added', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);

  // Register global Ctrl+Alt+P full click-through lock (with graceful fallbacks if occupied by a live instance)
  try {
    const candidates = [
      ['CommandOrControl+Alt+P', 'Ctrl+Alt+P'],
      ['CommandOrControl+Alt+Shift+P', 'Ctrl+Alt+Shift+P'],
      ...(CLI.smokeTest ? [['CommandOrControl+Alt+F11', 'Ctrl+Alt+F11']] : []),
    ];
    for (const [accel, label] of candidates) {
      if (globalShortcut.register(accel, () => setFullClickThrough(!config.fullClickThrough, true))) {
        hotkeyRegistered = true;
        activeHotkeyLabel = label;
        break;
      }
    }
    rebuildTrayMenu();
  } catch {
    hotkeyRegistered = false;
  }
});
