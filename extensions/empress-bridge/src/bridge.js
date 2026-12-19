'use strict';

const path = require('path');
const { captureAndOcr: defaultCaptureAndOcr } = require('./screen-capture');
const { BrainClient } = require('./brain-client');
const { isSimulatedOrFixtureResponse } = require('./aes-gcm-envelope');
const {
  defaultMonoNowMs,
  readFreshMonoNowMs,
  computeChoicesSignature,
  consumeVerifiedReply,
  verifyBeforeFinalAction,
} = require('./screen440-reply-verifier');
const {
  DEFAULT_FISH_CTL_PATH,
  showCommentaryBubble: defaultShowCommentaryBubble,
  forwardToDesktopPet: defaultForwardToDesktopPet,
} = require('./pet-ipc');
const { performSafeClick: defaultPerformSafeClick } = require('./safe-clicker');
const {
  appendSessionComment: defaultAppendSessionComment,
  DEFAULT_LOG_PATH,
} = require('./comment-logger');

const OFFLINE_DRILL_PREFIX = '[离线合成演练] ';

function parseArgs(argv) {
  const opts = {
    mode: 'once', // once | watch
    windowPattern: '盛世天下|Empress',
    sampleImage: '',
    mockBrain: false,
    offlineSyntheticDrill: false,
    // Security defaults: synthetic ALWAYS true unless explicitly set false in code; autoClick=false
    synthetic: true,
    execution: false,
    liveMode: false,
    roundApproved: false,
    autoClick: false,
    dryRun: true,
    showBubble: true,
    waitBubble: false,
    bubbleMs: 4500,
    intervalMs: 1500,
    repeat: 1,
    maxDim: 512,
    jpegQuality: 72,
    fullScreenFallback: false,
    logPath: DEFAULT_LOG_PATH,
    brainUrl: process.env.XIXI_SCREEN_BRAIN_URL || '',
    tailscaleUrl: process.env.XIXI_SCREEN_BRAIN_TAILSCALE_URL || '',
    useTailscale: false,
    petIpcUrl: process.env.XIXI_PET_IPC_URL || '',
    fishCtlPath: process.env.XIXI_FISH_CTL_PATH || DEFAULT_FISH_CTL_PATH,
    jsonOutput: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--once':
        opts.mode = 'once';
        break;
      case '--watch':
        opts.mode = 'watch';
        break;
      case '--window':
        opts.windowPattern = argv[++i] || opts.windowPattern;
        break;
      case '--sample-image':
        opts.sampleImage = argv[++i] || '';
        break;
      case '--mock-brain':
        opts.mockBrain = true;
        break;
      case '--offline-synthetic-drill':
        opts.offlineSyntheticDrill = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        opts.autoClick = false;
        break;
      case '--live-click':
        opts.dryRun = false;
        opts.autoClick = true;
        break;
      case '--show-bubble':
        opts.showBubble = true;
        break;
      case '--no-bubble':
        opts.showBubble = false;
        break;
      case '--wait-bubble':
        opts.waitBubble = true;
        break;
      case '--bubble-ms':
        opts.bubbleMs = Math.max(300, parseInt(argv[++i], 10) || 4500);
        break;
      case '--interval-ms':
        opts.intervalMs = Math.max(300, parseInt(argv[++i], 10) || 1500);
        break;
      case '--repeat':
        opts.repeat = Math.max(1, parseInt(argv[++i], 10) || 1);
        break;
      case '--max-dim':
        opts.maxDim = Math.min(512, Math.max(1, parseInt(argv[++i], 10) || 512));
        break;
      case '--quality':
        opts.jpegQuality = Math.min(100, Math.max(10, parseInt(argv[++i], 10) || 72));
        break;
      case '--fullscreen-fallback':
        opts.fullScreenFallback = true;
        break;
      case '--log-path':
        opts.logPath = path.resolve(argv[++i] || DEFAULT_LOG_PATH);
        break;
      case '--brain-url':
        opts.brainUrl = argv[++i] || '';
        break;
      case '--use-tailscale':
        opts.useTailscale = true;
        break;
      case '--pet-ipc-url':
        opts.petIpcUrl = argv[++i] || '';
        break;
      case '--fish-ctl-path':
        opts.fishCtlPath = argv[++i] || DEFAULT_FISH_CTL_PATH;
        break;
      case '--json':
        opts.jsonOutput = true;
        break;
      case '--help':
      case '-h':
        opts.help = true;
        break;
      default:
        break;
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
Empress Bridge Candidate - 《女王的游戏：盛世天下 女帝篇》纯内存看屏 + 中文 OCR + Screen440 双层校验桥接器 (MIT)

Usage:
  node src/bridge.js [options]

Options:
  --once                     单次抓屏并执行完整流水线（默认）
  --watch                    循环监测画面变化并自动联动
  --repeat <n>               连续执行 n 次（用于验证同帧指纹去重）
  --interval-ms <ms>         循环间隔毫秒数（默认 1500）
  --window <regex>           目标窗口标题正则（默认 盛世天下|Empress）
  --sample-image <path>      离线测试图路径（纯内存读入，0落盘）
  --fullscreen-fallback      未找到目标窗口时回退主屏捕获
  --mock-brain               离线验收模式（执行 Screen440 AES-128-GCM 协议校验并返回模拟回执）
  --offline-synthetic-drill  显式离线合成演练开关（仅允许带 [离线合成演练] 前缀验证输出，绝不驱动真点击、不写正式吐槽）
  --brain-url <url>          覆盖环境变量 XIXI_SCREEN_BRAIN_URL（默认 http://127.0.0.1:47440/v1/screen）
  --use-tailscale            切换到 XIXI_SCREEN_BRAIN_TAILSCALE_URL
  --fish-ctl-path <path>     覆盖环境变量 XIXI_FISH_CTL_PATH（默认相对路径 ../BlueFish/FishCtl.exe）
  --pet-ipc-url <url>        覆盖环境变量 XIXI_PET_IPC_URL（仅 BlueFish 未运行时回退转发）
  --dry-run                  安全模式：仅打印/记录目标坐标不移动鼠标（默认开启，autoClick=false）
  --live-click               请求实点（须同时满足 synthetic===false、本机实况、当轮批准与加密解封绑定，否则硬拒绝）
  --show-bubble / --no-bubble 开启或关闭桌宠主气泡（优先 BlueFish FishCtl.exe，未运行时回退 WPF 气泡）
  --wait-bubble              等待气泡关闭后再返回
  --bubble-ms <ms>           气泡显示时长（默认 4500）
  --quality <10..100>        JPEG 压缩质量（默认 72）
  --log-path <path>          纯文字首评记录路径（默认 logs/session-comments.md）
  --json                     输出完整结构化 JSON 摘要
`.trim());
}

/**
 * Format simulated/fixture output strictly with the mandatory [离线合成演练] prefix.
 */
function formatOfflineDrillText(text) {
  const raw = String(text || '').trim();
  if (!raw) return `${OFFLINE_DRILL_PREFIX}仅离线合成演练`;
  if (raw.startsWith(OFFLINE_DRILL_PREFIX.trim())) return raw;
  return `${OFFLINE_DRILL_PREFIX}${raw}`;
}

function buildRejectedTick({ tickIndex, capture, brainResult, reason }) {
  return {
    tick: tickIndex,
    deduped: false,
    verdict: 'reject',
    allowAction: false,
    logAsReal: false,
    capturedAt: capture.capturedAt,
    elapsedMs: capture.elapsedMs,
    sourceMode: capture.sourceMode,
    windowTitle: capture.windowTitle,
    sourceRect: capture.sourceRect,
    fingerprint: capture.fingerprint,
    visualHash: capture.visualHash,
    ocrLanguage: capture.ocrLanguage,
    jpegCheck: capture.jpegCheck,
    subtitleText: capture.classified.subtitleText,
    choices: capture.classified.choices,
    hud: capture.classified.hud,
    firewall: {
      blocked: true,
      simulated: Boolean(brainResult && brainResult.simulated === true),
      source: (brainResult && brainResult.source) || null,
      reason,
      liveClickForbidden: true,
      officialCommentaryForbidden: true,
      officialLogForbidden: true,
    },
    brainResult: {
      mode: (brainResult && brainResult.mode) || 'rejected',
      ok: false,
      verdict: 'reject',
      reason,
      error: reason,
      requestId: (brainResult && brainResult.requestId) || null,
      issuedAt: (brainResult && brainResult.issuedAt) || null,
      source: (brainResult && brainResult.source) || null,
      simulated: Boolean(brainResult && brainResult.simulated === true),
    },
    brainCallCount: (brainResult && brainResult.callCount) || 0,
    bubbleResult: { ok: false, skipped: true, blocked: true, reason },
    clickResult: {
      ok: false,
      mode: 'blocked-rejected',
      clicked: false,
      aborted: true,
      blocked: true,
      reason,
      target: null,
    },
    logPath: null,
    logBlocked: true,
    logReason: reason,
  };
}

/**
 * Execute a single capture -> OCR -> brain -> Layer 2 consumer gate -> Final pre-action gate -> bubble/click/log cycle.
 * Supports dependency injection (`deps`) for 100% side-effect-free offline verification.
 */
async function runSingleTick(opts, brainClient, tickIndex = 1, deps = {}) {
  const captureFn = deps.captureAndOcr || defaultCaptureAndOcr;
  const showBubbleFn = deps.showCommentaryBubble || defaultShowCommentaryBubble;
  const forwardPetFn = deps.forwardToDesktopPet || defaultForwardToDesktopPet;
  const safeClickFn = deps.performSafeClick || defaultPerformSafeClick;
  const appendLogFn = deps.appendSessionComment || defaultAppendSessionComment;
  const getCurrentSnapshotFn = deps.getCurrentSceneSnapshot || null;
  const getLiveContextFn = deps.getCurrentContext || null;
  const clock = deps.clock || opts.clock || { monoNowMs: defaultMonoNowMs };

  // Strict explicit flags: synthetic defaults to TRUE; NEVER infer synthetic=false from liveMode!
  const syntheticFlag = opts.synthetic === false ? false : true;
  const executionFlag = opts.execution === true;
  const liveMode = opts.liveMode === true;
  const roundApproved = opts.roundApproved === true;
  const autoClickEnabled = opts.autoClick === true && opts.dryRun === false;
  const anyLiveFlag =
    syntheticFlag === false || executionFlag === true || liveMode === true || roundApproved === true;

  const capture = await captureFn({
    windowPattern: opts.windowPattern,
    sampleImage: opts.sampleImage,
    jpegQuality: opts.jpegQuality,
    fullScreenFallback: opts.fullScreenFallback,
  });

  // Record dispatched round snapshot BEFORE awaiting brain reply
  const dispatchedSceneFingerprint = capture.fingerprint;
  const dispatchedChoices = capture.classified && Array.isArray(capture.classified.choices)
    ? capture.classified.choices
    : [];
  const dispatchedChoicesSignature = computeChoicesSignature(dispatchedChoices);
  const questionStartMonoMs =
    opts.context && typeof opts.context.questionStartMonoMs === 'number'
      ? opts.context.questionStartMonoMs
      : readFreshMonoNowMs(clock);
  const baseContext = opts.context ? { ...opts.context } : { current: true };
  const dispatchedContext =
    opts.context && opts.context.questionStartMonoMs === undefined && !deps.clock && !opts.clock
      ? baseContext
      : {
          ...baseContext,
          questionStartMonoMs,
        };

  const brainResult = await brainClient.analyzeScreen({
    capture,
    recompressCapture: (lowerQuality) =>
      captureFn({
        windowPattern: opts.windowPattern,
        sampleImage: opts.sampleImage,
        jpegQuality: lowerQuality,
        fullScreenFallback: opts.fullScreenFallback,
      }),
    context: dispatchedContext,
    clock,
  });

  if (brainResult.skipped) {
    return {
      tick: tickIndex,
      deduped: true,
      skipReason: brainResult.reason,
      fingerprint: capture.fingerprint,
      brainCallCount: brainResult.callCount,
      jpegCheck: capture.jpegCheck,
      ocrCount: capture.classified.allLines.length,
      choiceCount: dispatchedChoices.length,
    };
  }

  // Upstream rejected / unverified / error reply -> hard reject, zero side effects
  if (brainResult.ok === false || brainResult.verdict === 'reject') {
    return buildRejectedTick({
      tickIndex,
      capture,
      brainResult,
      reason: brainResult.reason || brainResult.error || 'NO_VERIFIED_REPLY',
    });
  }

  // Helper to fetch a FRESH snapshot (on live path NEVER reuses dispatched `capture`!)
  async function fetchFreshSnapshot() {
    if (getCurrentSnapshotFn) {
      const snap = await getCurrentSnapshotFn();
      if (!snap || typeof snap !== 'object') {
        return { sceneFingerprint: null, choices: null };
      }
      return {
        sceneFingerprint: snap.sceneFingerprint !== undefined ? snap.sceneFingerprint : null,
        choices: Array.isArray(snap.choices) ? snap.choices : null,
      };
    }
    if (anyLiveFlag) {
      const freshCap = await captureFn({
        windowPattern: opts.windowPattern,
        sampleImage: opts.sampleImage,
        jpegQuality: opts.jpegQuality,
        fullScreenFallback: opts.fullScreenFallback,
      });
      return {
        sceneFingerprint: freshCap && freshCap.fingerprint ? freshCap.fingerprint : null,
        choices:
          freshCap && freshCap.classified && Array.isArray(freshCap.classified.choices)
            ? freshCap.classified.choices
            : null,
      };
    }
    return {
      sceneFingerprint: dispatchedSceneFingerprint,
      choices: dispatchedChoices,
    };
  }

  async function readFreshContext() {
    if (getLiveContextFn) {
      return { ...dispatchedContext, ...(await getLiveContextFn()) };
    }
    if (opts.consumeContext) {
      return { ...dispatchedContext, ...opts.consumeContext };
    }
    return { ...dispatchedContext, ...(brainResult.context || {}) };
  }

  const freshSnapAtConsume = await fetchFreshSnapshot();
  const consumeContext = await readFreshContext();
  const replayGuard = opts.replayGuard || (brainClient && brainClient.replayGuard) || null;
  const expectedPermitId =
    opts.expectedPermitId ||
    (consumeContext && typeof consumeContext.permitId === 'string' ? consumeContext.permitId : '');
  const expectedRequestNonce =
    opts.expectedRequestNonce || brainResult.requestNonce || '';

  // ============================================================================
  // LAYER 2 CONSUMER GATE (consumeVerifiedReply)
  // Always passes replayGuard and consumeOnSuccess=true.
  // Enforces unforgeable WeakMap binding, fresh monotonic clock (< 45s & < permit),
  // non-empty live fields, strict choice indexing, and fresh snapshot match.
  // ============================================================================
  const consumerGate = consumeVerifiedReply(brainResult.verifiedResult, {
    expectedRequestId: brainResult.requestId,
    expectedImageHashPrefix12: brainResult.imageHashPrefix12 || '',
    expectedRequestNonce,
    expectedPermitId,
    context: consumeContext,
    replayGuard,
    consumeOnSuccess: true,
    clock,
    synthetic: syntheticFlag,
    execution: executionFlag,
    liveMode,
    roundApproved,
    autoClick: autoClickEnabled,
    dispatchedSceneFingerprint,
    currentSceneFingerprint: freshSnapAtConsume.sceneFingerprint,
    dispatchedChoices,
    currentChoices: freshSnapAtConsume.choices,
    dispatchedChoicesSignature,
    currentChoicesSignature:
      freshSnapAtConsume.choices !== null
        ? computeChoicesSignature(freshSnapAtConsume.choices)
        : null,
  });

  if (!consumerGate.ok) {
    return buildRejectedTick({
      tickIndex,
      capture,
      brainResult,
      reason: consumerGate.reason || 'CONSUMER_GATE_REJECTED',
    });
  }

  const isSimulated =
    consumerGate.verdict === 'fixture-only' || isSimulatedOrFixtureResponse(brainResult);

  // ============================================================================
  // STRICT SIMULATED / screen:fixture FIREWALL & ANTI-MISCLICK GATE
  // ============================================================================
  if (isSimulated) {
    const liveClickAttempted = autoClickEnabled || !opts.dryRun;
    const clickResult = liveClickAttempted
      ? {
          ok: false,
          mode: 'blocked-simulated-firewall',
          clicked: false,
          aborted: true,
          blocked: true,
          reason: 'SIMULATED_RESPONSE_LIVE_CLICK_FORBIDDEN',
          target: null,
        }
      : {
          ok: true,
          mode: 'dry-run-simulated-blocked',
          clicked: false,
          aborted: false,
          blocked: true,
          reason: 'SIMULATED_RESPONSE_NO_LIVE_CLICK',
          target: null,
        };

    let bubbleResult;
    let drillDisplayText = null;
    if (opts.offlineSyntheticDrill) {
      drillDisplayText = formatOfflineDrillText(
        consumerGate.fixtureText || brainResult.fixtureText || '仅离线合成演练'
      );
      if (opts.showBubble) {
        bubbleResult = await showBubbleFn({
          liveComment: drillDisplayText,
          choiceTag: '',
          choiceIndex: null,
          choiceText: '',
          firstCommentDraft: '',
          title: '[离线合成演练]',
          durationMs: opts.bubbleMs,
          waitForClose: opts.waitBubble,
          petIpcUrl: opts.petIpcUrl,
          fishCtlPath: opts.fishCtlPath,
        });
      } else {
        bubbleResult = {
          ok: true,
          skipped: true,
          mode: 'offline-synthetic-drill-no-bubble',
          text: drillDisplayText,
        };
      }
    } else {
      bubbleResult = {
        ok: false,
        skipped: true,
        blocked: true,
        reason: 'SIMULATED_RESPONSE_REJECTED_AS_REAL_COMMENTARY',
      };
    }

    return {
      tick: tickIndex,
      deduped: false,
      verdict: 'fixture-only',
      allowAction: false,
      logAsReal: false,
      capturedAt: capture.capturedAt,
      elapsedMs: capture.elapsedMs,
      sourceMode: capture.sourceMode,
      windowTitle: capture.windowTitle,
      sourceRect: capture.sourceRect,
      fingerprint: capture.fingerprint,
      visualHash: capture.visualHash,
      ocrLanguage: capture.ocrLanguage,
      jpegCheck: capture.jpegCheck,
      subtitleText: capture.classified.subtitleText,
      choices: dispatchedChoices,
      hud: capture.classified.hud,
      firewall: {
        blocked: true,
        simulated: true,
        source: consumerGate.source,
        offlineSyntheticDrill: Boolean(opts.offlineSyntheticDrill),
        drillDisplayText,
        liveClickAttempted,
        liveClickForbidden: true,
        officialCommentaryForbidden: true,
        officialLogForbidden: true,
        reason: liveClickAttempted
          ? 'SIMULATED_RESPONSE_LIVE_CLICK_FORBIDDEN'
          : opts.offlineSyntheticDrill
            ? 'SIMULATED_RESPONSE_DRILL_PREFIX_ONLY'
            : 'SIMULATED_RESPONSE_REJECTED',
      },
      brainResult: {
        mode: brainResult.mode,
        ok: true,
        verdict: 'fixture-only',
        requestId: brainResult.requestId,
        issuedAt: brainResult.issuedAt,
        source: consumerGate.source,
        simulated: true,
        calls: brainResult.calls,
        finish: brainResult.finish,
        fixtureText: consumerGate.fixtureText,
        liveComment: opts.offlineSyntheticDrill ? drillDisplayText : '',
        choiceIndex: null,
        choiceTag: '【观望】',
        firstCommentDraft: '',
        innerJsonUtf8Bytes: brainResult.innerJsonUtf8Bytes,
        textEscapedUtf8Bytes: brainResult.textEscapedUtf8Bytes,
        serverValidation: brainResult.serverValidation || null,
        envelopeRoundTrip: brainResult.envelopeRoundTrip || null,
      },
      brainCallCount: brainResult.callCount,
      bubbleResult,
      clickResult,
      logPath: null,
      logBlocked: true,
      logReason: 'SIMULATED_RESPONSE_OFFICIAL_LOG_FORBIDDEN',
    };
  }

  // ============================================================================
  // FORMAL STRUCTURE BRANCH (`verdict === 'valid-structure-only'`)
  // Final pre-action verification (`verifyBeforeFinalAction`) runs right before
  // showBubbleFn, right before safeClickFn, AND right before appendLogFn so any
  // clock boundary crossing (e.g. bubble taking time past 45,000 ms), revocation,
  // or scene change immediately blocks clicking & official logging.
  // ============================================================================
  const parsed = consumerGate.parsed;
  const targetChoice = consumerGate.targetChoice || null;

  async function runFinalPreActionCheck() {
    const latestCtx = await readFreshContext();
    const latestSnap = await fetchFreshSnapshot();
    return verifyBeforeFinalAction({
      context: latestCtx,
      expectedRequestId: brainResult.requestId,
      expectedPermitId,
      dispatchedSceneFingerprint,
      currentSceneFingerprint: latestSnap.sceneFingerprint,
      dispatchedChoices,
      currentChoices: latestSnap.choices,
      clock,
    });
  }

  let bubbleResult;
  if (consumerGate.logAsReal) {
    const preBubbleCheck = await runFinalPreActionCheck();
    if (!preBubbleCheck.ok) {
      return buildRejectedTick({
        tickIndex,
        capture,
        brainResult,
        reason: preBubbleCheck.reason,
      });
    }
    if (opts.showBubble) {
      bubbleResult = await showBubbleFn({
        liveComment: parsed.liveComment,
        choiceTag: parsed.choiceTag,
        choiceIndex: parsed.choiceIndex,
        choiceText: targetChoice ? targetChoice.text : '',
        firstCommentDraft: parsed.firstCommentDraft,
        durationMs: opts.bubbleMs,
        waitForClose: opts.waitBubble,
        petIpcUrl: opts.petIpcUrl,
        fishCtlPath: opts.fishCtlPath,
      });
    } else if (opts.petIpcUrl) {
      const ipcEvent = {
        type: 'xixi_bubble',
        timestamp: new Date().toISOString(),
        title: '希希实时吐槽',
        liveComment: parsed.liveComment,
        choiceIndex: parsed.choiceIndex,
        choiceTag: parsed.choiceTag,
        choiceText: targetChoice ? targetChoice.text : '',
        firstCommentDraft: parsed.firstCommentDraft,
        durationMs: opts.bubbleMs,
      };
      const petForward = await forwardPetFn(ipcEvent, opts.petIpcUrl);
      bubbleResult = { ok: true, mode: 'pet-ipc-only', petForward, event: ipcEvent };
    } else {
      bubbleResult = { ok: true, skipped: true, mode: 'no-bubble' };
    }
  } else {
    bubbleResult = {
      ok: false,
      skipped: true,
      blocked: true,
      reason: consumerGate.gateReason,
    };
  }

  // Re-verify fresh monotonic clock (< effectiveDeadlineMonoMs), !revoked, and fresh snapshot
  // AFTER bubble finishes and IMMEDIATELY BEFORE safeClickFn & appendLogFn!
  if (consumerGate.logAsReal || consumerGate.allowAction) {
    const preClickAndLogCheck = await runFinalPreActionCheck();
    if (!preClickAndLogCheck.ok) {
      return buildRejectedTick({
        tickIndex,
        capture,
        brainResult,
        reason: preClickAndLogCheck.reason,
      });
    }
  }

  let clickResult;
  if (consumerGate.allowAction) {
    clickResult = await safeClickFn({
      targetChoice,
      dryRun: false,
    });
  } else {
    clickResult = {
      ok: true,
      mode: 'dry-run-gated',
      clicked: false,
      aborted: false,
      blocked: !consumerGate.logAsReal || autoClickEnabled,
      reason: consumerGate.gateReason,
      choiceIndex: parsed.choiceIndex,
      choiceText: targetChoice ? targetChoice.text : null,
      target: targetChoice ? targetChoice.clickPoint : null,
    };
  }

  let logPath = null;
  let logBlocked = true;
  let logReason = consumerGate.gateReason;
  if (consumerGate.logAsReal) {
    const preLogCheck = await runFinalPreActionCheck();
    if (!preLogCheck.ok) {
      return buildRejectedTick({
        tickIndex,
        capture,
        brainResult,
        reason: preLogCheck.reason,
      });
    }
    const logResult = appendLogFn({
      logPath: opts.logPath,
      timestamp: new Date(),
      windowTitle: capture.windowTitle,
      fingerprint: capture.fingerprint,
      subtitleText: capture.classified.subtitleText,
      choices: dispatchedChoices,
      brainResult: {
        ...brainResult,
        liveComment: parsed.liveComment,
        choiceIndex: parsed.choiceIndex,
        choiceTag: parsed.choiceTag,
        firstCommentDraft: parsed.firstCommentDraft,
      },
      clickResult,
      jpegSummary: capture.jpegCheck,
    });
    logPath = logResult.logPath;
    logBlocked = false;
    logReason = null;
  }

  return {
    tick: tickIndex,
    deduped: false,
    verdict: consumerGate.verdict,
    allowAction: consumerGate.allowAction,
    logAsReal: consumerGate.logAsReal,
    capturedAt: capture.capturedAt,
    elapsedMs: capture.elapsedMs,
    sourceMode: capture.sourceMode,
    windowTitle: capture.windowTitle,
    sourceRect: capture.sourceRect,
    fingerprint: capture.fingerprint,
    visualHash: capture.visualHash,
    ocrLanguage: capture.ocrLanguage,
    jpegCheck: capture.jpegCheck,
    subtitleText: capture.classified.subtitleText,
    choices: dispatchedChoices,
    hud: capture.classified.hud,
    firewall: {
      blocked: !consumerGate.logAsReal,
      simulated: false,
      source: consumerGate.source,
      liveClickForbidden: !consumerGate.allowAction,
      officialCommentaryForbidden: !consumerGate.logAsReal,
      officialLogForbidden: !consumerGate.logAsReal,
      reason: consumerGate.gateReason,
    },
    brainResult: {
      mode: brainResult.mode,
      ok: true,
      verdict: consumerGate.verdict,
      requestId: brainResult.requestId,
      issuedAt: brainResult.issuedAt,
      source: consumerGate.source,
      simulated: false,
      liveComment: parsed.liveComment,
      choiceIndex: parsed.choiceIndex,
      choiceTag: parsed.choiceTag,
      firstCommentDraft: parsed.firstCommentDraft,
      innerJsonUtf8Bytes: brainResult.innerJsonUtf8Bytes,
      textEscapedUtf8Bytes: brainResult.textEscapedUtf8Bytes,
      serverValidation: brainResult.serverValidation || null,
      envelopeRoundTrip: brainResult.envelopeRoundTrip || null,
    },
    brainCallCount: brainResult.callCount,
    bubbleResult,
    clickResult,
    logPath,
    logBlocked,
    logReason,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const brainClient = new BrainClient({
    url: opts.brainUrl,
    tailscaleUrl: opts.tailscaleUrl,
    useTailscale: opts.useTailscale,
    mockBrain: opts.mockBrain,
  });

  const results = [];
  if (opts.mode === 'watch') {
    let tick = 0;
    console.log(
      `[empress-bridge-candidate] Watch started | window="${opts.windowPattern}" | brain=${
        opts.mockBrain ? 'mock-brain' : brainClient.url
      } | autoClick=${opts.autoClick}`
    );
    while (true) {
      tick += 1;
      try {
        const res = await runSingleTick(opts, brainClient, tick);
        if (res.deduped) {
          console.log(`[tick ${tick}] SKIP (${res.skipReason}) fingerprint=${res.fingerprint}`);
        } else {
          console.log(
            `[tick ${tick}] verdict=${res.verdict} allowAction=${res.allowAction} logAsReal=${res.logAsReal} reason=${res.firewall.reason}`
          );
        }
      } catch (err) {
        if (err && err.code === 'ABORT_FAILSAFE_TOPLEFT') {
          console.error(`[empress-bridge-candidate] EMERGENCY STOP: ${err.message}`);
          process.exit(42);
        }
        console.error(`[tick ${tick}] ERROR: ${err.message}`);
      }
      await sleep(opts.intervalMs);
    }
  } else {
    for (let i = 1; i <= opts.repeat; i++) {
      const res = await runSingleTick(opts, brainClient, i);
      results.push(res);
      if (!opts.jsonOutput) {
        if (res.deduped) {
          console.log(
            `[tick ${i}] 去重拦截 (${res.skipReason}) | fingerprint=${res.fingerprint} | totalBrainCalls=${res.brainCallCount}`
          );
        } else {
          console.log(
            `[tick ${i}] verdict=${res.verdict} | allowAction=${res.allowAction} | logAsReal=${res.logAsReal} | reason=${res.firewall.reason}`
          );
        }
      }
      if (i < opts.repeat) {
        await sleep(250);
      }
    }

    if (opts.jsonOutput) {
      console.log(JSON.stringify(opts.repeat === 1 ? results[0] : results, null, 2));
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    if (err && err.code === 'ABORT_FAILSAFE_TOPLEFT') {
      console.error(`[empress-bridge-candidate] EMERGENCY STOP: ${err.message}`);
      process.exit(42);
    }
    console.error(`[empress-bridge-candidate] FATAL: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  OFFLINE_DRILL_PREFIX,
  formatOfflineDrillText,
  parseArgs,
  runSingleTick,
};
